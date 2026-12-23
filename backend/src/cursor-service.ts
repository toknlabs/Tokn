import { db, DB_ID, Query, isConflict } from "./client.ts";
import { ENV } from "./env.ts";
import { cursorLinkRowId, usageRowId } from "./ids.ts";
import {
  cursorRows,
  fetchCursorProfile,
  getCursorLink,
  listCursorLinks,
  ownershipProof,
  parseCursorHandle,
  type CursorLink,
  type CursorProfile,
} from "./repo/cursor.ts";
import { refreshTotals } from "./repo/leaderboard.ts";
import { findProfileById, type Profile } from "./repo/profiles.ts";
import { CURSOR_TOOL, clearUsageCache, listUsage, upsertUsage } from "./repo/usage.ts";

/**
 * Linking, refreshing and unlinking a Cursor profile. See repo/cursor.ts for
 * where the numbers come from and why they can be trusted.
 */

/** A manual refresh at most this often; cursor.com is someone else's server. */
const REFRESH_FLOOR_MS = 5 * 60_000;
const BATCH = 100;

export type CursorProblem =
  | "bad-handle"
  | "not-found"
  | "private"
  | "unreachable"
  | "unreadable"
  | "not-yours"
  | "taken"
  | "too-soon"
  | "not-linked";

export type CursorOutcome =
  | {
      ok: true;
      handle: string;
      verifiedBy: "github" | "profile-link";
      days: number;
      tokens: number;
      /** Days left out because they would carry the account past a day ceiling. */
      refused: string[];
    }
  | { ok: false; problem: CursorProblem; detail?: string };

const problem = (code: CursorProblem, detail?: string): CursorOutcome => ({ ok: false, problem: code, detail });

/**
 * Link the Cursor profile someone pasted, and import it.
 *
 * Nothing is written until the profile has been read and shown to be theirs,
 * so a typo or someone else's handle leaves the account as it was. Linking a
 * different profile replaces the old one and its rows.
 */
export async function linkCursor(profile: Profile, input: string): Promise<CursorOutcome> {
  const handle = parseCursorHandle(input);
  if (!handle) return problem("bad-handle");

  const cursor = await fetchCursorProfile(handle);
  if ("error" in cursor) return problem(cursor.error, "detail" in cursor ? cursor.detail : undefined);

  return linkCursorProfile(profile, cursor);
}

/** Link a profile already read from cursor.com, as the screenshot path has. */
export async function linkCursorProfile(profile: Profile, cursor: CursorProfile): Promise<CursorOutcome> {
  const proof = ownershipProof(cursor, profile, ENV.publicUrl);
  if (!proof) return problem("not-yours");

  const now = new Date().toISOString();
  const fields = {
    userId: profile.$id,
    cursorHandle: cursor.handle,
    handleLower: cursor.handle.toLowerCase(),
    verifiedBy: proof,
    lastError: null,
  };

  try {
    const existing = await getCursorLink(profile.$id);
    if (existing) {
      await db().updateDocument(DB_ID, "cursor_links", existing.$id, fields);
    } else {
      await db().createDocument(DB_ID, "cursor_links", cursorLinkRowId(profile.$id), {
        ...fields,
        linkedAt: now,
        days: 0,
        tokens: 0,
      });
    }
  } catch (error) {
    // The unique handle index: another account already has this profile.
    if (isConflict(error)) return problem("taken");
    throw error;
  }

  return importCursor(profile.$id, cursor, proof);
}

/**
 * Read the linked profile again and bring the account up to date.
 *
 * The proof is checked every time, not only when linking: a handle can change
 * hands, and the rows should follow whoever owns the profile now. A failed
 * check leaves what was imported and records why, for the account page.
 */
export async function syncCursor(
  profile: Profile,
  options: { force?: boolean } = {},
): Promise<CursorOutcome> {
  const link = await getCursorLink(profile.$id);
  if (!link) return problem("not-linked");

  if (!options.force && link.lastSyncAt && Date.now() - Date.parse(link.lastSyncAt) < REFRESH_FLOOR_MS) {
    return problem("too-soon");
  }

  const cursor = await fetchCursorProfile(link.cursorHandle);
  if ("error" in cursor) {
    await recordError(link, cursor.error);
    return problem(cursor.error, "detail" in cursor ? cursor.detail : undefined);
  }

  const proof = ownershipProof(cursor, profile, ENV.publicUrl);
  if (!proof) {
    await recordError(link, "not-yours");
    return problem("not-yours");
  }

  return importCursor(profile.$id, cursor, proof);
}

/** Forget the linked profile and every row it brought in. */
export async function unlinkCursor(userId: string): Promise<void> {
  const rows = (await listUsage(userId)).filter((row) => row.tool === CURSOR_TOOL);
  await deleteRows(rows.map((row) => row.$id));
  const link = await getCursorLink(userId);
  if (link) await db().deleteDocument(DB_ID, "cursor_links", link.$id);
  clearUsageCache(userId);
  await refreshTotals(userId);
}

/**
 * The daily refresh, for every linked profile, one at a time. A failure is
 * recorded on that link and the run moves on.
 */
export async function refreshCursorLinks(): Promise<{ checked: number; synced: number; failed: number }> {
  let synced = 0;
  let failed = 0;
  // Longest unread first: if the run is cut off at its time limit, the ones it
  // missed are at the front tomorrow instead of being missed every day.
  const links = (await listCursorLinks()).sort((a, b) => (a.lastSyncAt ?? "").localeCompare(b.lastSyncAt ?? ""));
  for (const link of links) {
    const profile = await findProfileById(link.userId);
    if (!profile) continue;
    try {
      const outcome = await syncCursor(profile, { force: true });
      if (outcome.ok) synced++;
      else failed++;
    } catch (error) {
      failed++;
      console.error(`[cursor] refresh failed for ${link.cursorHandle}:`, error);
    }
  }
  return { checked: links.length, synced, failed };
}

async function importCursor(
  userId: string,
  cursor: CursorProfile,
  proof: "github" | "profile-link",
): Promise<CursorOutcome> {
  const stored = await listUsage(userId);
  const { rows, refused } = cursorRows(cursor.days, stored);
  await upsertUsage(userId, rows);

  // Rows Cursor no longer reports, or that a ceiling now refuses, go: the
  // import mirrors the profile rather than adding to it.
  const keep = new Set(rows.map((row) => usageRowId(userId, row.day, row.tool, row.model, row.fast)));
  await deleteRows(stored.filter((row) => row.tool === CURSOR_TOOL && !keep.has(row.$id)).map((row) => row.$id));
  clearUsageCache(userId);

  const tokens = rows.reduce((sum, row) => sum + row.input, 0);
  await db().updateDocument(DB_ID, "cursor_links", cursorLinkRowId(userId), {
    cursorHandle: cursor.handle,
    lastSyncAt: new Date().toISOString(),
    lastError: null,
    days: rows.length,
    tokens,
  });

  if (refused.length > 0) {
    console.warn(`[cursor] ${cursor.handle}: ${refused.length} day(s) over a ceiling: ${refused.join(", ")}`);
  }

  await refreshTotals(userId);
  return { ok: true, handle: cursor.handle, verifiedBy: proof, days: rows.length, tokens, refused };
}

async function recordError(link: CursorLink, code: CursorProblem): Promise<void> {
  await db()
    .updateDocument(DB_ID, "cursor_links", link.$id, { lastError: code })
    .catch(() => {});
}

async function deleteRows(ids: string[]): Promise<void> {
  for (let i = 0; i < ids.length; i += BATCH) {
    await db().deleteDocuments(DB_ID, "usage_daily", [Query.equal("$id", ids.slice(i, i + BATCH))]);
  }
}
