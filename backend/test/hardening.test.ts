import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";

process.env.SUPABASE_URL = "https://db.test";
process.env.SUPABASE_SECRET_KEY = "test-key";

const { assess } = await import("../src/repo/integrity.ts");
const { isDay, normalizeRow, onePerBucket, clearUsageCache } = await import("../src/repo/usage.ts");
const { normalizeAgentRow } = await import("../src/repo/agents.ts");
const { fetchCursorProfile } = await import("../src/repo/cursor.ts");
const { redeemLinkCode } = await import("../src/repo/devices.ts");
const { deleteAccount } = await import("../src/repo/profiles.ts");
const { disconnectGithub } = await import("../src/repo/github.ts");
const { friendsLeaderboard } = await import("../src/repo/friends.ts");
const { cliSync } = await import("../src/service.ts");
const { hashToken } = await import("../src/crypto.ts");
const { usageRowId } = await import("../src/ids.ts");
const { clearPricingCache } = await import("../src/repo/pricing.ts");
const { oauthKey } = await import("../src/oauth/code.ts");

/*
 * A stand-in for PostgREST, holding rows in memory: enough of its filter
 * language for the queries these paths make. An unknown table answers 404, as
 * one that was never provisioned does.
 */

type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {};
const realFetch = globalThis.fetch;

function splitTop(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quoted = false;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '"') quoted = !quoted;
    if (quoted) continue;
    if (text[i] === "(") depth++;
    if (text[i] === ")") depth--;
    if (text[i] === "," && depth === 0) {
      parts.push(text.slice(from, i));
      from = i + 1;
    }
  }
  return [...parts, text.slice(from)].filter(Boolean);
}

const bare = (text: string) => text.replace(/^"|"$/g, "");

function matches(row: Row, filter: string): boolean {
  if (filter.startsWith("or(")) return splitTop(filter.slice(3, -1)).some((part) => matches(row, part));
  const [, column, op, value] = /^("?[$\w]+"?)\.(not\.is|is|eq|in|gt|gte|lte)\.(.*)$/s.exec(filter) ?? [];
  if (!column) throw new Error(`fake database cannot read ${filter}`);
  const held = row[bare(column)];
  if (op === "is") return held === null || held === undefined;
  if (op === "eq") return String(held) === bare(value!);
  if (op === "in") return splitTop(value!.slice(1, -1)).map(bare).includes(String(held));
  if (op === "gt") return String(held) > bare(value!);
  if (op === "gte") return String(held) >= bare(value!);
  throw new Error(`fake database has no ${op}`);
}

beforeEach(() => {
  clearUsageCache();
  clearPricingCache();
  tables = {};
  globalThis.fetch = (async (input: string, init: RequestInit) => {
    const url = new URL(input);
    const name = url.pathname.split("/").pop()!;
    const held = tables[name];
    if (!held) return Response.json({ message: `no table ${name}` }, { status: 404 });

    const and = url.searchParams.get("and");
    const id = url.searchParams.get("id");
    const filters = [...(and ? splitTop(and.slice(1, -1)) : []), ...(id ? [`id.${id}`] : [])];
    const hits = held.filter((row) => filters.every((filter) => matches(row, filter)));
    const body = init.body ? (JSON.parse(String(init.body)) as Row | Row[]) : null;

    if (init.method === "GET") {
      return Response.json(hits, { headers: { "content-range": `0-0/${hits.length}` } });
    }
    if (init.method === "PATCH") {
      for (const row of hits) Object.assign(row, body);
      return Response.json(hits);
    }
    if (init.method === "DELETE") {
      tables[name] = held.filter((row) => !hits.includes(row));
      return Response.json(hits);
    }
    const rows = Array.isArray(body) ? body : [body!];
    if (new Set(rows.map((row) => row.id)).size < rows.length) {
      return Response.json({ code: "21000", message: "cannot affect row a second time" }, { status: 500 });
    }
    for (const row of rows) {
      const at = held.findIndex((other) => other.id === row.id);
      if (at >= 0 && !url.searchParams.has("on_conflict")) {
        return Response.json({ code: "23505", message: "duplicate key" }, { status: 409 });
      }
      if (at >= 0) held[at] = { ...held[at], ...row };
      else held.push(row);
    }
    return Response.json(rows);
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

const usage = (day: string, model: string, over: Row = {}) => ({
  day,
  tool: "claude-code",
  model,
  fast: false,
  requests: 100_000,
  input: 0,
  output: 0,
  cacheWrite5m: 0,
  cacheWrite1h: 0,
  cacheRead: 0,
  costUsd: 0,
  ...over,
});

const stored = (userId: string, row: ReturnType<typeof usage>) => ({
  id: usageRowId(userId, row.day, row.tool, row.model, row.fast),
  userId,
  ...row,
});

const profile = (id: string) => ({ id, handle: id, handleLower: id, isPublic: true, listed: true, createdAt: "2026-01-01" });

test("a day has to exist, not just look like one", () => {
  assert.equal(isDay("2026-02-28"), true);
  assert.equal(isDay("2024-02-29"), true);
  for (const day of ["2026-02-29", "2026-02-31", "2025-11-99", "2026-00-10", "2026-1-1"]) {
    assert.equal(isDay(day), false, day);
    assert.equal(normalizeRow({ day, model: "m", requests: 1, input: 1 }), null, day);
  }
  assert.equal(normalizeAgentRow({ day: "2026-02-31", runs: 1 }), "bad-day");
});

test("a model named after an Object.prototype member has no price", async () => {
  const day = daysAgo(1);
  for (const model of ["constructor", "__proto__", "tostring"]) {
    const result = await assess([{ ...usage(day, model), input: 1 }], { prices: { real: { input: 1, output: 1 } } });
    assert.equal(result.rejected[0]?.reason, "unpriceable-model", model);
  }
});

test("two spellings of one bucket become one row", () => {
  const day = daysAgo(1);
  const rows = onePerBucket([
    { ...usage(day, "claude-x"), input: 1 },
    { ...usage(day, "claude-x"), input: 2 },
  ]);
  assert.deepEqual(rows.map((row) => row.input), [2]);
});

test("a stored row the sync will not replace still counts towards the day's ceiling", async () => {
  const day = daysAgo(60);
  const price = { provider: null, input: 0.001, output: 0.001, updatedAt: new Date().toISOString() };
  tables = {
    profiles: [profile("ada")],
    devices: [{ id: "dev1", userId: "ada", tokenHash: hashToken("tok"), revokedAt: null, lastSyncAt: null }],
    pricing: [{ id: "a", modelId: "a", ...price }, { id: "b", modelId: "b", ...price }],
    usage_daily: [stored("ada", usage(day, "a", { cacheRead: 19e9 }))],
    user_totals: [],
  };

  const result = await cliSync(
    "Bearer tok",
    { rows: [usage(day, "a", { cacheRead: 1 }), usage(day, "b", { cacheRead: 19e9 })] },
    { rankOf: async () => 1 },
  );

  assert.ok(!("status" in result));
  assert.deepEqual(result.rejected?.map((row) => [row.model, row.reason]), [["b", "tokens-per-day"]]);
  // The thinner copy of `a` is accepted and not written, so it isn't reported as skipped.
  assert.equal(result.accepted, 1);
  assert.equal(result.skipped, 1);
  assert.deepEqual(tables.usage_daily!.map((row) => [row.model, row.cacheRead]), [["a", 19e9]]);
});

test("a Cursor page with no activity list is unreadable, not an empty year", async () => {
  const page = (extra: Row) => async () =>
    new Response(`1:{"profile":${JSON.stringify({ handle: "Ada", visibility: "PUBLIC", ...extra })}}`);
  assert.deepEqual(await fetchCursorProfile("ada", page({}) as typeof fetch), { error: "unreadable" });
  const empty = await fetchCursorProfile("ada", page({ activityCounts: [] }) as typeof fetch);
  assert.ok(!("error" in empty) && empty.days.length === 0);
  // A private profile may well hide the list; it is still "private".
  assert.deepEqual(await fetchCursorProfile("ada", page({ visibility: "PRIVATE" }) as typeof fetch), {
    error: "private",
  });
});

test("a link code raced by two machines links one of them", async () => {
  for (let round = 0; round < 25; round++) {
    tables = {
      profiles: [profile("ada")],
      devices: [],
      link_codes: [
        { id: `lc${round}`, code: "ABCD-EFGH", userId: "ada", expiresAt: "2999-01-01T00:00:00Z", consumedAt: null },
      ],
    };
    const results = await Promise.all([redeemLinkCode("ABCD-EFGH", {}), redeemLinkCode("ABCD-EFGH", {})]);
    assert.equal(results.filter((result) => result.ok).length, 1);
    assert.equal(tables.devices!.length, 1);
  }
});

test("deleting an account leaves nothing of it, and nobody else's rows go", async () => {
  const own = (id: string, userId: string) => ({ id, userId });
  tables = Object.fromEntries(
    ["usage_daily", "cursor_links", "passkeys", "devices", "link_codes", "sessions"].map((name) => [
      name,
      [own("1", "ada"), own("2", "bob")],
    ]),
  );
  tables.friendships = [
    { id: "f1", userA: "ada", userB: "bob" },
    { id: "f2", userA: "aaa", userB: "ada" },
    { id: "f3", userA: "bob", userB: "cy" },
  ];
  tables.user_totals = [];
  tables.profiles = [profile("ada"), profile("bob")];
  // `agent_daily` is left out: an install that never provisioned it.

  await deleteAccount("ada");
  const left = JSON.stringify(tables);
  assert.ok(!left.includes('"ada"'), left);
  assert.equal(tables.friendships!.length, 1);
  assert.equal(tables.passkeys!.length, 1);
  assert.equal(tables.profiles!.length, 1);
});

test("a delete that fails stops before the profile goes", async () => {
  tables = { profiles: [profile("ada")] }; // no usage_daily: every delete there errors
  await assert.rejects(deleteAccount("ada"));
  assert.equal(tables.profiles!.length, 1);
});

test("a windowed friends board counts the window, not all time", async () => {
  const total = { costUsd: 500, costUsd7d: 500, costUsd30d: 500, tokens: 9e9, requests: 9, activeDays: 9 };
  tables = {
    profiles: [profile("ada"), profile("bob")],
    friendships: [{ id: "f", userA: "ada", userB: "bob", status: "accepted" }],
    user_totals: [
      { id: "ada", userId: "ada", handle: "ada", ...total },
      { id: "bob", userId: "bob", handle: "bob", ...total },
    ],
    usage_daily: [
      stored("ada", usage(daysAgo(2), "m", { input: 5, costUsd: 3, requests: 2 })),
      stored("ada", usage(daysAgo(20), "m", { input: 7, costUsd: 4, requests: 2 })),
      stored("bob", usage(daysAgo(200), "m", { input: 9e9, costUsd: 500, requests: 9 })),
    ],
  };
  const read = async (window: "all" | "30d" | "7d", metric: "cost" | "tokens") =>
    (await friendsLeaderboard("ada", { window, metric })).map((row) => [row.handle, row.value]);

  assert.deepEqual(await read("7d", "cost"), [["ada", 3], ["bob", 0]]);
  assert.deepEqual(await read("30d", "tokens"), [["ada", 12], ["bob", 0]]);
  assert.deepEqual(await read("all", "tokens"), [["ada", 9e9], ["bob", 9e9]]);
});

test("GitHub stays connected while it is the only way in", async () => {
  const account = (passwordHash: string) => ({ ...profile("ada"), passwordHash, githubId: "7", githubLogin: "ada" });
  tables = { profiles: [account("github$x")], passkeys: [] };
  assert.equal(await disconnectGithub("ada"), false);
  assert.equal(tables.profiles![0]!.githubId, "7");

  tables.passkeys = [{ id: "pk", userId: "ada", createdAt: "2026-01-01" }];
  assert.equal(await disconnectGithub("ada"), true);
  assert.equal(tables.profiles![0]!.githubId, null);

  tables = { profiles: [account("scrypt$a$b")], passkeys: [] };
  assert.equal(await disconnectGithub("ada"), true);
});

test("OAuth codes can be signed once the Appwrite key is gone", () => {
  assert.equal(oauthKey({ SUPABASE_SECRET_KEY: "k" }).length, 32);
  // Where the old key is still set it keeps winning, so nothing in flight breaks.
  assert.deepEqual(oauthKey({ APPWRITE_API_KEY: "a", SUPABASE_SECRET_KEY: "k" }), oauthKey({ APPWRITE_API_KEY: "a" }));
});
