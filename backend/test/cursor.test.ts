import assert from "node:assert/strict";
import test from "node:test";
import {
  compareScreenshot,
  cursorRows,
  fetchCursorProfile,
  ownershipProof,
  parseCompactTokens,
  parseCursorHandle,
  parseCursorProfile,
} from "../src/repo/cursor.ts";
import { CURSOR_TOOL, type SyncRow } from "../src/repo/usage.ts";

/*
 * The Cursor import, without cursor.com or a database. The payloads below
 * follow the shape cursor.com served on 2026-12-03: a React Server Components
 * stream whose profile object holds `activityCounts`, one `{date, count}` per
 * day with a token total.
 */

const PROFILE = {
  handle: "Ada",
  displayName: "Ada Lovelace",
  joinedDate: "2025-08-03T02:31:29.314Z",
  links: [{ url: "" }, { url: "https://github.com/ada" }, { url: "x.com/ada" }],
  visibility: "PUBLIC",
  viewedAs: "external",
  stats: {
    mostActiveDay: "Apr 28",
    longestStreak: 39,
    currentStreak: 0,
    agentsLocal: 2,
    agentsCloud: 1,
    longestAgentSeconds: 120,
  },
  activityCounts: [
    { date: "2026-04-28", count: 134921242 },
    { date: "2026-04-27", count: 5715576 },
    { date: "not-a-day", count: 5 },
    { date: "2026-04-26", count: 0 },
  ],
};

/** As served with `RSC: 1`: plain flight rows. */
const RSC = `0:{"P":null}\n44:["$","$Lbb",null,{"profile":${JSON.stringify(PROFILE)}}]\n45:"$Sreact.suspense"\n`;

/** As embedded in the HTML page: the same rows as escaped string chunks. */
function asHtml(flight: string): string {
  const half = Math.floor(flight.length / 2);
  const push = (chunk: string) => `<script>self.__next_f.push([1,${JSON.stringify(chunk)}])</script>`;
  return `<!doctype html><html><body>${push(flight.slice(0, half))}${push(flight.slice(half))}</body></html>`;
}

test("a handle comes out of a link, an @handle or a bare handle", () => {
  assert.equal(parseCursorHandle("https://cursor.com/@sanscreates"), "sanscreates");
  assert.equal(parseCursorHandle("cursor.com/@sanscreates/"), "sanscreates");
  assert.equal(parseCursorHandle("www.cursor.com/@ada?tab=x"), "ada");
  assert.equal(parseCursorHandle("  @ada  "), "ada");
  assert.equal(parseCursorHandle("ada.l_99"), "ada.l_99");
});

test("anything that is not a Cursor profile is refused", () => {
  assert.equal(parseCursorHandle("cursor.com/pricing"), null);
  assert.equal(parseCursorHandle("https://github.com/@ada"), null);
  assert.equal(parseCursorHandle("evil.com/@ada"), null);
  assert.equal(parseCursorHandle(""), null);
  assert.equal(parseCursorHandle("@"), null);
  assert.equal(parseCursorHandle("a b"), null);
});

test("the profile reads the same from the RSC stream and from the HTML page", () => {
  const fromRsc = parseCursorProfile(RSC, "ada");
  const fromHtml = parseCursorProfile(asHtml(RSC), "ADA");
  assert.deepEqual(fromHtml, fromRsc);

  assert.ok(fromRsc);
  assert.equal(fromRsc.handle, "Ada");
  assert.equal(fromRsc.visibility, "PUBLIC");
  assert.deepEqual(fromRsc.links, ["https://github.com/ada", "x.com/ada"]);
  assert.equal(fromRsc.stats.longestStreak, 39);
  assert.equal(fromRsc.stats.agents, 3);
  // Malformed and empty days are dropped, the rest sorted by day.
  assert.deepEqual(fromRsc.days, [
    { day: "2026-04-27", tokens: 5715576 },
    { day: "2026-04-28", tokens: 134921242 },
  ]);
});

test("a page for another handle, or with no profile, has nothing to import", () => {
  assert.equal(parseCursorProfile(RSC, "someone-else"), null);
  assert.equal(parseCursorProfile('0:{"P":null}\n', "ada"), null);
  // A string that merely contains the marker must not be parsed as the object.
  assert.equal(parseCursorProfile('1:"\\"profile\\":{\\"handle\\":\\"ada\\""', "ada"), null);
});

test("fetching tells a private profile and a missing one apart", async () => {
  const serve = (body: string, status = 200): typeof fetch =>
    (async () => new Response(body, { status })) as typeof fetch;

  const hidden = RSC.replace('"visibility":"PUBLIC"', '"visibility":"PRIVATE"');
  assert.deepEqual(await fetchCursorProfile("ada", serve(hidden)), { error: "private" });
  assert.deepEqual(await fetchCursorProfile("ada", serve("<html>no one here</html>")), { error: "not-found" });
  assert.deepEqual(await fetchCursorProfile("ada", serve("", 404)), { error: "not-found" });

  const down = await fetchCursorProfile("ada", serve("", 503));
  assert.equal("error" in down && down.error, "unreachable");

  const ok = await fetchCursorProfile("ada", serve(RSC));
  assert.ok(!("error" in ok));
  assert.equal(ok.days.length, 2);
});

test("only a link to the account's own GitHub or tokn profile proves ownership", () => {
  const owner = { handle: "ada", githubLogin: "Ada" };
  const url = "https://toknhq.com";

  assert.equal(ownershipProof({ links: ["https://www.GitHub.com/ADA/"] }, owner, url), "github");
  assert.equal(ownershipProof({ links: ["toknhq.com/profile/Ada"] }, { handle: "ada" }, url), "profile-link");
  assert.equal(
    ownershipProof({ links: ["http://localhost:3000/profile/ada"] }, { handle: "ada" }, "http://localhost:3000"),
    "profile-link",
  );

  // Someone else's GitHub, a deeper GitHub path, or a different tokn handle.
  assert.equal(ownershipProof({ links: ["github.com/ada-fan"] }, owner, url), null);
  assert.equal(ownershipProof({ links: ["github.com/ada/repo"] }, owner, url), null);
  assert.equal(ownershipProof({ links: ["toknhq.com/profile/bob"] }, owner, url), null);
  // No GitHub on the account means a GitHub link proves nothing.
  assert.equal(ownershipProof({ links: ["github.com/ada"] }, { handle: "ada" }, url), null);
});

test("compact token figures parse with the tolerance their rounding allows", () => {
  assert.deepEqual(parseCompactTokens("134.9M"), { value: 134_900_000, tolerance: 50_000 });
  assert.deepEqual(parseCompactTokens("2.5B tokens"), { value: 2_500_000_000, tolerance: 50_000_000 });
  assert.deepEqual(parseCompactTokens("812K"), { value: 812_000, tolerance: 500 });
  assert.deepEqual(parseCompactTokens("1,204"), { value: 1204, tolerance: 0.5 });
  assert.equal(parseCompactTokens("lots"), null);
});

test("a screenshot is checked against what cursor.com says", () => {
  const cursor = parseCursorProfile(RSC, "ada")!;
  const reading = {
    isCursorProfile: true,
    handle: "ada",
    longestStreakDays: 39,
    currentStreakDays: 4,
    agents: null,
    tooltip: { date: "2026-04-28", tokens: "134.9M" },
  };
  assert.deepEqual(compareScreenshot(reading, cursor), [
    { label: "longest streak", matches: true },
    // The streak has moved on since the picture, or the agent misread it.
    { label: "current streak", matches: false },
    { label: "134.9M on 2026-04-28", matches: true },
  ]);

  const wrongDay = { ...reading, tooltip: { date: "2026-04-28", tokens: "135.2M" } };
  assert.equal(compareScreenshot(wrongDay, cursor).at(-1)?.matches, false);
});

function stored(day: string, tool: string, input: number): SyncRow {
  return {
    day,
    tool,
    model: "claude-opus-5-5",
    fast: false,
    requests: 10,
    input,
    output: 0,
    cacheWrite5m: 0,
    cacheWrite1h: 0,
    cacheRead: 0,
    costUsd: 1,
  };
}

test("each day becomes one row of tokens with no cost and no requests", () => {
  const now = new Date("2026-12-03T12:00:00Z");
  const { rows, refused } = cursorRows([{ day: "2026-11-30", tokens: 1_000 }], [], now);
  assert.deepEqual(refused, []);
  assert.deepEqual(rows, [
    {
      day: "2026-11-30",
      tool: CURSOR_TOOL,
      model: "cursor",
      fast: false,
      requests: 0,
      input: 1_000,
      output: 0,
      cacheWrite5m: 0,
      cacheWrite1h: 0,
      cacheRead: 0,
      costUsd: 0,
    },
  ]);
});

test("old and future days are left out, and the day ceiling counts other tools", () => {
  const now = new Date("2026-12-03T12:00:00Z");
  const { rows, refused } = cursorRows(
    [
      { day: "2024-01-01", tokens: 5 },
      { day: "2026-12-10", tokens: 5 },
      { day: "2026-12-01", tokens: 15_000_000_000 },
      { day: "2026-12-02", tokens: 15_000_000_000 },
    ],
    [
      stored("2026-12-01", "claude-code", 6_000_000_000),
      // An earlier import of the same day is replaced, not added to.
      stored("2026-12-02", CURSOR_TOOL, 15_000_000_000),
    ],
    now,
  );
  assert.deepEqual(refused, ["2026-12-01"]);
  assert.deepEqual(
    rows.map((row) => row.day),
    ["2026-12-02"],
  );
});
