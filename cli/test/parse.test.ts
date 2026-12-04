import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { parseUsageLine, type SeenRequests } from "../src/core/parse.js";
import { codexSource } from "../src/core/sources/codex.js";

const context = { source: "claude-code" as const, mtimeMs: Date.parse("2026-12-01T12:00:00Z") };

function line(output: number, block: string, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    type: "assistant",
    requestId: "req_1",
    timestamp: "2026-12-01T12:00:00Z",
    message: {
      id: "msg_1",
      model: "claude-opus-5-5",
      content: [{ type: block }],
      usage: {
        input_tokens: 2,
        output_tokens: output,
        cache_read_input_tokens: 230_000,
        cache_creation_input_tokens: 1_400,
        ...extra,
      },
    },
  });
}

test("a streamed response counts once, at its final output figure", () => {
  // Claude Code writes one line per content block; only the last carries the
  // full output count. These figures are from a real transcript.
  const seen: SeenRequests = new Map();
  const first = parseUsageLine(line(8, "thinking"), context, seen);
  const middle = parseUsageLine(line(8, "text"), context, seen);
  const last = parseUsageLine(line(260, "tool_use"), context, seen);

  assert.ok(first.event);
  assert.equal(middle.skip, "duplicate");
  assert.equal(last.skip, "duplicate");
  assert.equal(first.event.tokens.output, 260);
  assert.equal(first.event.tokens.cacheRead, 230_000);
});

test("a later, less complete copy does not replace the counted one", () => {
  // Subagent transcripts copy the parent's request with a partial output count.
  const seen: SeenRequests = new Map();
  const counted = parseUsageLine(line(5011, "tool_use"), context, seen);
  parseUsageLine(line(3, "tool_use"), context, seen);
  assert.equal(counted.event?.tokens.output, 5011);
});

test("a copy is taken whole, so cache writes are never split two ways", () => {
  const seen: SeenRequests = new Map();
  const counted = parseUsageLine(line(8, "text"), context, seen);
  parseUsageLine(
    line(260, "tool_use", { cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 1_400 } }),
    context,
    seen,
  );
  const tokens = counted.event?.tokens;
  assert.equal(tokens?.cacheWrite1h, 1_400);
  assert.equal(tokens?.cacheWrite5m, 0);
});

test("a request before `since` stays uncounted when it repeats", () => {
  const seen: SeenRequests = new Map();
  assert.equal(parseUsageLine(line(8, "text"), context, seen, "2026-12-02").skip, "before-since");
  assert.equal(parseUsageLine(line(260, "tool_use"), context, seen, "2026-12-02").skip, "duplicate");
});

test("codex: a reading that repeats the running total adds nothing", async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "tokn-codex-"));
  const dir = path.join(home, "sessions", "2026", "12", "01");
  await fs.mkdir(dir, { recursive: true });

  const reading = (last: number, total: number) =>
    JSON.stringify({
      type: "event_msg",
      timestamp: "2026-12-01T12:00:00Z",
      payload: {
        type: "token_count",
        info: {
          last_token_usage: { input_tokens: last, cached_input_tokens: 0, output_tokens: 0 },
          total_token_usage: { input_tokens: total, cached_input_tokens: 0, output_tokens: 0 },
        },
      },
    });
  const lines = [
    JSON.stringify({ type: "turn_context", payload: { model: "gpt-6-sol" } }),
    reading(100, 100),
    reading(50, 150),
    reading(50, 150), // the repeat
    reading(25, 175),
  ];
  await fs.writeFile(path.join(dir, "rollout-1.jsonl"), lines.join("\n") + "\n");

  const before = process.env.CODEX_HOME;
  process.env.CODEX_HOME = home;
  try {
    const { events } = await codexSource.collect({});
    assert.equal(events.length, 3);
    assert.equal(
      events.reduce((sum, e) => sum + e.tokens.input, 0),
      175,
    );
  } finally {
    if (before === undefined) delete process.env.CODEX_HOME;
    else process.env.CODEX_HOME = before;
    await fs.rm(home, { recursive: true, force: true });
  }
});
