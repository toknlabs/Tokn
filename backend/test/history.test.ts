import assert from "node:assert/strict";
import test from "node:test";
import { keepFullerHistory, readComplete, type SyncRow } from "../src/repo/usage.ts";

const TODAY = "2026-12-03";

function row(day: string, tokens: number, overrides: Partial<SyncRow> = {}): SyncRow {
  return {
    day,
    tool: "claude-code",
    model: "claude-opus-5-5",
    fast: false,
    requests: 10,
    input: 0,
    output: 0,
    cacheWrite5m: 0,
    cacheWrite1h: 0,
    cacheRead: tokens,
    costUsd: 1,
    ...overrides,
  };
}

test("an old day that arrives smaller than the stored one keeps the stored copy", () => {
  const stored = [row("2026-09-29", 1_000_000_000)];
  const upload = [row("2026-09-29", 14_000_000)];
  assert.deepEqual(keepFullerHistory(upload, stored, { "claude-code": "2026-11-04" }, TODAY), []);
});

test("an old day that arrives larger replaces the stored one", () => {
  const stored = [row("2026-09-29", 14_000_000)];
  const upload = [row("2026-09-29", 15_000_000)];
  assert.equal(keepFullerHistory(upload, stored, { "claude-code": "2026-11-04" }, TODAY).length, 1);
});

test("a day the machine still holds whole replaces the stored one, even downwards", () => {
  // A corrected scan has to be able to lower a day, or a bug could never be undone.
  const stored = [row("2026-11-20", 900_000_000)];
  const upload = [row("2026-11-20", 300_000_000)];
  assert.equal(keepFullerHistory(upload, stored, { "claude-code": "2026-11-04" }, TODAY).length, 1);
});

test("an old day the server has never seen is stored", () => {
  const upload = [row("2026-08-01", 5_000_000)];
  assert.equal(keepFullerHistory(upload, [], { "claude-code": "2026-11-04" }, TODAY).length, 1);
});

test("a CLI that sends no `complete` gets Claude Code's 30-day default", () => {
  const stored = [row("2026-11-03", 900_000_000), row("2026-11-04", 900_000_000)];
  const upload = [row("2026-11-03", 1), row("2026-11-04", 1)];
  // 2026-11-04 is the 30th day counting today, so it is whole and replaces.
  assert.deepEqual(
    keepFullerHistory(upload, stored, {}, TODAY).map((r) => r.day),
    ["2026-11-04"],
  );
});

test("tools that keep their history always replace", () => {
  const stored = [row("2026-01-01", 900_000_000, { tool: "codex", model: "gpt-6-sol" })];
  const upload = [row("2026-01-01", 1, { tool: "codex", model: "gpt-6-sol" })];
  assert.equal(keepFullerHistory(upload, stored, {}, TODAY).length, 1);
});

test("a machine that keeps every transcript can still correct old days", () => {
  const stored = [row("2026-08-01", 900_000_000)];
  const upload = [row("2026-08-01", 1)];
  assert.equal(keepFullerHistory(upload, stored, { "claude-code": "2026-01-01" }, TODAY).length, 1);
});

test("rows are matched on model and fast as well as day", () => {
  const stored = [row("2026-09-29", 900_000_000, { model: "claude-sonnet-5-5" })];
  const upload = [row("2026-09-29", 1), row("2026-09-29", 1, { model: "claude-sonnet-5-5", fast: true })];
  assert.equal(keepFullerHistory(upload, stored, {}, TODAY).length, 2);
});

test("readComplete keeps only tool-to-day pairs", () => {
  assert.deepEqual(readComplete(null), {});
  assert.deepEqual(readComplete(["2026-11-04"]), {});
  assert.deepEqual(
    readComplete({ "claude-code": "2026-11-04", codex: 7, x: "yesterday", "claude-desktop": "2026-11-04" }),
    { "claude-code": "2026-11-04", "claude-desktop": "2026-11-04" },
  );
});
