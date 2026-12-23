import { db, DB_ID, Query, isNotFound } from "../client.ts";
import { cursorLinkRowId } from "../ids.ts";
import { INTEGRITY_LIMITS, overDay } from "./integrity.ts";
import { CURSOR_MODEL, CURSOR_TOOL, isDay, type SyncRow } from "./usage.ts";

/**
 * Usage from a public Cursor profile.
 *
 * Cursor writes no per-request token counts to disk, so the CLI can only
 * report it as untrackable. What Cursor does publish is a profile page,
 * `cursor.com/@handle`, whose activity grid carries an exact token total for
 * every day of the past year. The server reads that page itself, so the
 * numbers come from Cursor and never from the person claiming them.
 *
 * Two things make that safe to put on the board:
 *
 * - **Ownership.** Anyone can type anyone's handle. The Cursor profile has to
 *   link to the account's own GitHub (the one it signed in with) or to its
 *   tokn profile, and only the owner of the Cursor profile can add either.
 * - **One account per profile.** The `cursor_links` handle index is unique, so
 *   a profile linked to one account cannot be claimed by a second.
 *
 * The page is a Next.js app. Its data arrives as a React Server Components
 * payload, which the page serves on its own when asked with `RSC: 1` and which
 * is also embedded, as escaped strings, in the HTML. Both are handled, so a
 * change to how Cursor serves one does not break the import.
 */

export const CURSOR_ORIGIN = "https://cursor.com";

export interface CursorDay {
  day: string;
  tokens: number;
}

export interface CursorProfile {
  handle: string;
  displayName: string | null;
  visibility: string;
  links: string[];
  stats: {
    longestStreak: number | null;
    currentStreak: number | null;
    agents: number | null;
    longestAgentSeconds: number | null;
    mostActiveDay: string | null;
  };
  days: CursorDay[];
  /** Whether the page carried an activity list at all, however empty. */
  hasActivity: boolean;
}

export type CursorFetchError =
  | { error: "not-found" }
  | { error: "private" }
  | { error: "unreachable"; detail: string }
  | { error: "unreadable" };

export interface CursorLink {
  $id: string;
  userId: string;
  cursorHandle: string;
  handleLower: string;
  verifiedBy: "github" | "profile-link";
  linkedAt: string;
  lastSyncAt?: string | null;
  lastError?: string | null;
  days?: number;
  tokens?: number;
}

/* ---------------------------------------------------------------- handles */

const HANDLE_RE = /^[a-z0-9][a-z0-9_.-]{0,38}$/i;

/**
 * The Cursor handle in whatever someone pasted: `cursor.com/@ada`, the same
 * with `https://` or `www.`, `@ada`, or `ada`. A link to another site, or a
 * cursor.com path that is not a profile (`cursor.com/pricing`), is null.
 */
export function parseCursorHandle(input: string): string | null {
  let text = input.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "");
  const onCursor = /^cursor\.com\//i.test(text);
  if (onCursor) {
    text = text.slice("cursor.com/".length);
    if (!text.startsWith("@")) return null;
  } else if (text.includes("/")) {
    return null;
  }
  text = text.replace(/^@/, "").replace(/[/?#].*$/, "");
  return HANDLE_RE.test(text) ? text : null;
}

export function cursorProfileUrl(handle: string): string {
  return `${CURSOR_ORIGIN}/@${handle}`;
}

/* ---------------------------------------------------------------- reading */

/**
 * The flight payload, wherever it is. A raw `text/x-component` response is
 * already it. An HTML page carries it as `self.__next_f.push([1,"…"])` calls,
 * each a JSON string literal; decoding and joining them gives the same text.
 */
export function flightPayload(body: string): string {
  if (!body.includes("self.__next_f.push(")) return body;
  const chunks: string[] = [];
  for (const match of body.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
    try {
      chunks.push(JSON.parse(match[1]!) as string);
    } catch {
      // One undecodable chunk should not hide the others.
    }
  }
  return chunks.join("");
}

/** The JSON object that starts at `start`, found by balancing braces outside strings. */
function objectAt(text: string, start: number): unknown {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const char = text[i];
    if (inString) {
      if (char === "\\") i++;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "{") depth++;
    else if (char === "}" && --depth === 0) {
      try {
        return JSON.parse(text.slice(start, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

const num = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

/**
 * The profile for `handle` in a page body, or null when the page has none: a
 * handle Cursor does not know still answers 200, with a page that carries no
 * profile.
 */
export function parseCursorProfile(body: string, handle: string): CursorProfile | null {
  const payload = flightPayload(body);
  const wanted = handle.toLowerCase();

  for (const match of payload.matchAll(/"profile":\{"handle":/g)) {
    const raw = objectAt(payload, match.index! + '"profile":'.length);
    if (typeof raw !== "object" || raw === null) continue;
    const profile = raw as Record<string, unknown>;
    if (typeof profile.handle !== "string" || profile.handle.toLowerCase() !== wanted) continue;

    const stats = (typeof profile.stats === "object" && profile.stats !== null ? profile.stats : {}) as Record<
      string,
      unknown
    >;
    const agentsLocal = num(stats.agentsLocal);
    const agentsCloud = num(stats.agentsCloud);

    const days: CursorDay[] = [];
    for (const entry of Array.isArray(profile.activityCounts) ? profile.activityCounts : []) {
      if (typeof entry !== "object" || entry === null) continue;
      const { date, count } = entry as { date?: unknown; count?: unknown };
      if (typeof date !== "string" || !isDay(date)) continue;
      const tokens = num(count);
      if (tokens === null || tokens <= 0) continue;
      days.push({ day: date, tokens: Math.round(tokens) });
    }

    const links = (Array.isArray(profile.links) ? profile.links : [])
      .map((link) => (typeof link === "object" && link !== null ? (link as { url?: unknown }).url : null))
      .filter((url): url is string => typeof url === "string" && url.trim().length > 0);

    return {
      handle: profile.handle,
      displayName: typeof profile.displayName === "string" ? profile.displayName : null,
      visibility: typeof profile.visibility === "string" ? profile.visibility : "UNKNOWN",
      links,
      stats: {
        longestStreak: num(stats.longestStreak),
        currentStreak: num(stats.currentStreak),
        agents: agentsLocal === null && agentsCloud === null ? null : (agentsLocal ?? 0) + (agentsCloud ?? 0),
        longestAgentSeconds: num(stats.longestAgentSeconds),
        mostActiveDay: typeof stats.mostActiveDay === "string" ? stats.mostActiveDay : null,
      },
      days: days.sort((a, b) => a.day.localeCompare(b.day)),
      hasActivity: Array.isArray(profile.activityCounts),
    };
  }
  return null;
}

/**
 * Read a Cursor profile from cursor.com.
 *
 * Ten seconds, then give up: this runs inside a request someone is waiting on,
 * and in the daily refresh, where one slow profile must not hold up the rest.
 */
export async function fetchCursorProfile(
  handle: string,
  fetchImpl: typeof fetch = fetch,
): Promise<CursorProfile | CursorFetchError> {
  let body: string;
  try {
    const response = await fetchImpl(cursorProfileUrl(handle), {
      headers: { RSC: "1", "User-Agent": "toknhq.com (+https://toknhq.com/about)" },
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 404) return { error: "not-found" };
    if (!response.ok) return { error: "unreachable", detail: `cursor.com answered ${response.status}` };
    body = await response.text();
  } catch (error) {
    return { error: "unreachable", detail: error instanceof Error ? error.message : "request failed" };
  }

  const profile = parseCursorProfile(body, handle);
  if (!profile) {
    // A page with a profile we could not parse looks different from one with
    // no profile at all, and is worth telling apart in the logs.
    return body.includes("activityCounts") ? { error: "unreadable" } : { error: "not-found" };
  }
  if (profile.visibility !== "PUBLIC") return { error: "private" };
  // The import mirrors the page, deleting days it no longer lists. No list is
  // Cursor changing its page, not someone with no usage, and reading it as
  // "no days" would erase everything imported so far.
  if (!profile.hasActivity) return { error: "unreadable" };
  return profile;
}

/* -------------------------------------------------------------- ownership */

/** `https://www.GitHub.com/Ada/` and `github.com/ada` compare equal. */
function normalizeLink(url: string): string {
  return url
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "");
}

/**
 * What on the Cursor profile shows it belongs to this account, or null.
 *
 * Either a link to the GitHub account the person signed in to tokn with, or
 * a link to their tokn profile. Both can only be put there by whoever owns
 * the Cursor profile, which is the whole point.
 */
export function ownershipProof(
  cursor: Pick<CursorProfile, "links">,
  owner: { handle: string; githubLogin?: string | null },
  publicUrl: string,
): "github" | "profile-link" | null {
  const links = new Set(cursor.links.map(normalizeLink));

  if (owner.githubLogin && links.has(`github.com/${owner.githubLogin.toLowerCase()}`)) return "github";

  const hosts = new Set(["toknhq.com", normalizeLink(publicUrl)]);
  const handle = owner.handle.toLowerCase();
  for (const host of hosts) {
    if (links.has(`${host}/profile/${handle}`)) return "profile-link";
  }
  return null;
}

/* ------------------------------------------------------------ screenshots */

/**
 * What the screenshot agent read off a picture of a Cursor profile (see
 * web/src/lib/cursor-screenshot.ts). Every field is null when the picture
 * does not show it.
 */
export interface ScreenshotReading {
  isCursorProfile: boolean;
  handle: string | null;
  longestStreakDays: number | null;
  currentStreakDays: number | null;
  agents: number | null;
  tooltip: { date: string; tokens: string } | null;
}

export interface ScreenshotCheck {
  label: string;
  matches: boolean;
}

/**
 * `134.9M` as a number, with how far off the rounding to that last digit
 * allows it to be: `134.9M` covers 134.85M up to 134.95M.
 */
export function parseCompactTokens(text: string): { value: number; tolerance: number } | null {
  const match = /^\s*([\d,]+(?:\.(\d+))?)\s*([kmb])?\s*(?:tokens?)?\s*$/i.exec(text);
  if (!match) return null;
  const scale = { k: 1e3, m: 1e6, b: 1e9 }[(match[3] ?? "").toLowerCase() as "k" | "m" | "b"] ?? 1;
  const value = Number(match[1]!.replace(/,/g, "")) * scale;
  if (!Number.isFinite(value)) return null;
  const decimals = match[2]?.length ?? 0;
  return { value, tolerance: (scale / 10 ** decimals) / 2 };
}

/**
 * Compare what the screenshot showed with what cursor.com says now.
 *
 * None of this decides what gets imported: the numbers always come from
 * cursor.com, and ownership is the link on the profile. It tells the person
 * whether the agent read their picture right. A streak can have moved on
 * since the screenshot was taken, so a mismatch is reported, not refused.
 */
export function compareScreenshot(reading: ScreenshotReading, cursor: CursorProfile): ScreenshotCheck[] {
  const checks: ScreenshotCheck[] = [];
  const same = (label: string, seen: number | null, actual: number | null) => {
    if (seen !== null && actual !== null) checks.push({ label, matches: seen === actual });
  };
  same("longest streak", reading.longestStreakDays, cursor.stats.longestStreak);
  same("current streak", reading.currentStreakDays, cursor.stats.currentStreak);
  same("agents", reading.agents, cursor.stats.agents);

  if (reading.tooltip) {
    const shown = parseCompactTokens(reading.tooltip.tokens);
    const day = cursor.days.find((entry) => entry.day === reading.tooltip!.date);
    if (shown) {
      checks.push({
        label: `${reading.tooltip.tokens} on ${reading.tooltip.date}`,
        matches: day !== undefined && Math.abs(day.tokens - shown.value) <= shown.tolerance,
      });
    }
  }
  return checks;
}

/* ------------------------------------------------------------------- rows */

export interface CursorImport {
  rows: SyncRow[];
  /** Days left out because, with what is already stored, they break a ceiling. */
  refused: string[];
}

/**
 * Turn Cursor's daily totals into usage rows.
 *
 * Each day is one row under the Cursor tool and model, the total in `input`,
 * no cost and no requests: Cursor says nothing about which models ran or how
 * often. The day ceilings still apply, counted together with whatever the
 * account's other tools stored for that day, so linking Cursor cannot carry a
 * day past what one account can do. Days older than the board keeps, or in
 * the future, are left out like any other upload's.
 */
export function cursorRows(
  days: CursorDay[],
  stored: SyncRow[],
  now: Date = new Date(),
): CursorImport {
  const oldest = new Date(now.getTime() - INTEGRITY_LIMITS.maxAgeDays * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const latest = new Date(now.getTime() + 86_400_000).toISOString().slice(0, 10);

  const others = new Map<string, SyncRow[]>();
  for (const row of stored) {
    if (row.tool === CURSOR_TOOL) continue;
    const list = others.get(row.day);
    if (list) list.push(row);
    else others.set(row.day, [row]);
  }

  const rows: SyncRow[] = [];
  const refused: string[] = [];
  for (const { day, tokens } of days) {
    if (day < oldest || day > latest || tokens <= 0) continue;
    const row: SyncRow = {
      day,
      tool: CURSOR_TOOL,
      model: CURSOR_MODEL,
      fast: false,
      requests: 0,
      input: tokens,
      output: 0,
      cacheWrite5m: 0,
      cacheWrite1h: 0,
      cacheRead: 0,
      costUsd: 0,
    };
    if (overDay([...(others.get(day) ?? []), row])) refused.push(day);
    else rows.push(row);
  }
  return { rows, refused };
}

/* ---------------------------------------------------------------- storage */

export async function getCursorLink(userId: string): Promise<CursorLink | null> {
  try {
    return (await db().getDocument(DB_ID, "cursor_links", cursorLinkRowId(userId))) as unknown as CursorLink;
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

export async function listCursorLinks(): Promise<CursorLink[]> {
  const out: CursorLink[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page = await db().listDocuments(DB_ID, "cursor_links", [
      Query.limit(500),
      // The cursor filters on id, so the pages have to be in id order.
      Query.orderAsc("$id"),
      ...(cursor ? [Query.cursorAfter(cursor)] : []),
    ]);
    out.push(...(page.documents as unknown as CursorLink[]));
    if (page.documents.length < 500) return out;
    cursor = page.documents[page.documents.length - 1]!.$id;
  }
}
