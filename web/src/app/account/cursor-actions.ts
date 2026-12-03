"use server";

import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import {
  compareScreenshot,
  fetchCursorProfile,
  findProfileById,
  linkCursor,
  linkCursorProfile,
  parseCursorHandle,
  syncCursor,
  unlinkCursor,
  type CursorOutcome,
} from "@/lib/backend";
import { MAX_SCREENSHOT_BYTES, isScreenshotType, readCursorScreenshot } from "@/lib/cursor-screenshot";

/**
 * The Cursor panel on /account. Plain form posts, each acting on the
 * signed-in person's own account; there is no account id in a form to change.
 * Every one lands back on the panel with what happened in the query string,
 * which `CursorPanel` turns into a sentence.
 */

function back(params: Record<string, string>): never {
  redirect(`/account?${new URLSearchParams(params)}#cursor`);
}

function outcomeParams(outcome: CursorOutcome): Record<string, string> {
  return outcome.ok
    ? { cursor: "linked", days: String(outcome.days), refused: String(outcome.refused.length) }
    : { cursor: outcome.problem };
}

async function ownProfile() {
  const user = await currentUser();
  if (!user) redirect("/login?next=/account");
  const profile = await findProfileById(user.id);
  if (!profile) redirect("/login?next=/account");
  return profile;
}

export async function linkCursorAction(formData: FormData) {
  const profile = await ownProfile();
  back(outcomeParams(await linkCursor(profile, String(formData.get("cursor") ?? ""))));
}

export async function cursorScreenshotAction(formData: FormData) {
  const profile = await ownProfile();

  const file = formData.get("screenshot");
  if (!(file instanceof File) || file.size === 0) back({ cursor: "no-screenshot" });
  if (!isScreenshotType(file.type)) back({ cursor: "screenshot-type" });
  if (file.size > MAX_SCREENSHOT_BYTES) back({ cursor: "screenshot-size" });

  const reading = await readCursorScreenshot({
    data: Buffer.from(await file.arrayBuffer()),
    mediaType: file.type,
  });
  if ("error" in reading) {
    back({ cursor: reading.error === "unavailable" ? "agent-off" : "screenshot-unreadable" });
  }

  const handle = reading.isCursorProfile && reading.handle ? parseCursorHandle(reading.handle) : null;
  if (!handle) back({ cursor: "not-cursor" });

  // From here on the numbers are cursor.com's. The picture only said whose
  // profile to read, and is compared with it so the person can see the agent
  // read it right.
  const cursor = await fetchCursorProfile(handle);
  if ("error" in cursor) back({ cursor: cursor.error, seen: handle });

  const checks = compareScreenshot(reading, cursor);
  back({
    ...outcomeParams(await linkCursorProfile(profile, cursor)),
    seen: cursor.handle,
    checked: String(checks.length),
    matched: String(checks.filter((check) => check.matches).length),
  });
}

export async function refreshCursorAction() {
  const profile = await ownProfile();
  back(outcomeParams(await syncCursor(profile)));
}

export async function unlinkCursorAction() {
  const profile = await ownProfile();
  await unlinkCursor(profile.$id);
  back({ cursor: "unlinked" });
}
