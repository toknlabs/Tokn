import { scanLines } from "../lines.js";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { emptyTokens } from "../pricing.js";
import { localDay, newestMtime, num, type CollectOptions, type Source, type SourceAvailability, type UsageEvent } from "./types.js";

/**
 * OpenAI Codex CLI.
 *
 * Codex writes rollout transcripts to `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`,
 * and moves archived ones to `~/.codex/archived_sessions`.
 * Token accounting arrives as an `event_msg` whose payload type is `token_count`,
 * carrying a cumulative `total_token_usage` and a per-turn `last_token_usage`.
 *
 * We read `last_token_usage` and sum it, because the cumulative figure restarts
 * per session and would double-count if added across turns. Where only the
 * cumulative total is present we take the final value per session instead.
 *
 * The model is not on the usage event itself; it comes from the session's
 * `turn_context` (or `session_meta`), so we track the most recent one seen.
 */

/** Archiving a session in Codex moves its transcript to the second folder. */
async function transcripts(): Promise<string[]> {
  const home = process.env.CODEX_HOME ?? path.join(os.homedir(), ".codex");
  const live = await listTranscripts(path.join(home, "sessions"));
  const names = new Set(live.map((file) => path.basename(file)));
  const archived = await listTranscripts(path.join(home, "archived_sessions"));
  return [...live, ...archived.filter((file) => !names.has(path.basename(file)))];
}

async function listTranscripts(dir: string, depth = 0): Promise<string[]> {
  if (depth > 6) return [];
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  const out: string[] = [];
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      // Not `push(...children)`. Spreading passes every element as a separate
      // argument and V8 throws RangeError somewhere past ~100k of them, which
      // on a deep transcript tree turns a slow scan into a crash. The same
      // trap is documented at the merge in run-scan.ts.
      for (const child of await listTranscripts(full, depth + 1)) out.push(child);
    }
    else if (entry.isFile() && entry.name.endsWith(".jsonl")) out.push(full);
  }
  return out;
}

interface CodexRecord {
  type?: string;
  timestamp?: string;
  payload?: {
    type?: string;
    model?: string;
    info?: {
      last_token_usage?: TokenUsage;
      total_token_usage?: TokenUsage;
      model_context_window?: number;
    };
    // turn_context carries the model for the turns that follow
    [key: string]: unknown;
  };
}

interface TokenUsage {
  input_tokens?: number;
  cached_input_tokens?: number;
  output_tokens?: number;
  reasoning_output_tokens?: number;
  total_tokens?: number;
}

export const codexSource: Source = {
  id: "codex",
  name: "Codex CLI",

  async detect(): Promise<SourceAvailability> {
    const files = await transcripts();
    return files.length > 0 ? { state: "ready" } : { state: "absent" };
  },

  async lastActivity(): Promise<number> {
    return newestMtime(await transcripts());
  },

  async collect(options: CollectOptions) {
    const events: UsageEvent[] = [];
    const stats = { events: 0, duplicates: 0, failures: 0, detail: undefined as string | undefined };

    const files = await transcripts();
    if (files.length === 0) return { events, stats };

    const seen = new Set<string>();
    for (const file of files) {
      try {
        stats.duplicates += await readTranscript(file, events, options, seen);
      } catch {
        stats.failures++;
      }
    }

    stats.events = events.length;
    stats.detail = `${files.length} ${files.length === 1 ? "transcript" : "transcripts"}`;
    return { events, stats };
  },
};

/** Codex records that matter name a model or carry a token count. */
const CODEX_MARKERS = [Buffer.from("token"), Buffer.from("model")];

async function readTranscript(
  file: string,
  events: UsageEvent[],
  options: CollectOptions,
  /** Readings already counted, so a transcript that copies another adds nothing. */
  seen: Set<string>,
): Promise<number> {
  let duplicates = 0;
  let model = "";
  let fallbackTotal: { usage: TokenUsage; timestamp: string } | null = null;
  let sawPerTurn = false;
  // The previous cumulative reading. Codex sometimes sends a token_count again
  // with nothing new (6 of 949 readings on one machine), and the repeat still
  // carries the last turn's `last_token_usage`; adding it would count that
  // turn twice. A reading whose running total has not moved adds nothing.
  let previousTotal: string | null = null;

  // Only lines that could mention a token count or a model are worth decoding;
  // the rest of a Codex transcript is conversation.
  await scanLines(file, CODEX_MARKERS, (line) => {
    let record: CodexRecord;
    try {
      record = JSON.parse(line) as CodexRecord;
    } catch {
      return;
    }

    const payload = record.payload;
    if (!payload) return;

    // Any record that names a model updates the current model.
    const named = typeof payload.model === "string" ? payload.model : undefined;
    if (named) model = named;

    if (record.type !== "event_msg" || payload.type !== "token_count") return;

    const info = payload.info;
    if (!info) return;

    const total = info.total_token_usage ? JSON.stringify(info.total_token_usage) : null;
    const repeat = total !== null && total === previousTotal;
    if (total !== null) previousTotal = total;
    if (repeat) return;

    const timestamp = record.timestamp ?? new Date().toISOString();
    const day = localDay(timestamp);
    if (day === "unknown") return;

    const perTurn = info.last_token_usage;
    if (perTurn && (num(perTurn.input_tokens) > 0 || num(perTurn.output_tokens) > 0)) {
      sawPerTurn = true;
      if (total !== null && record.timestamp) {
        const reading = `${record.timestamp}|${total}`;
        if (seen.has(reading)) {
          duplicates++;
          return;
        }
        seen.add(reading);
      }
      if (!options.since || day >= options.since) {
        events.push(toEvent(model, perTurn, day, timestamp));
      }
    } else if (info.total_token_usage) {
      // Keep the last cumulative reading as a fallback for transcripts that
      // never report per-turn figures.
      fallbackTotal = { usage: info.total_token_usage, timestamp };
    }
  });

  // Runs once the whole file has been read, not per line: a transcript that
  // never reported per-turn figures contributes its final cumulative reading
  // instead, and that is only known at the end.
  if (!sawPerTurn && fallbackTotal) {
    const total: { usage: TokenUsage; timestamp: string } = fallbackTotal;
    const day = localDay(total.timestamp);
    if (day !== "unknown" && (!options.since || day >= options.since)) {
      events.push(toEvent(model, total.usage, day, total.timestamp));
    }
  }
  return duplicates;
}

function toEvent(model: string, usage: TokenUsage, day: string, timestamp: string): UsageEvent {
  const tokens = emptyTokens();
  const cached = num(usage.cached_input_tokens);
  // Codex reports total input including the cached portion; split them so the
  // cached share is priced at the cache-read rate.
  tokens.input = Math.max(0, num(usage.input_tokens) - cached);
  tokens.cacheRead = cached;
  tokens.output = num(usage.output_tokens);
  // reasoning_output_tokens is a subset of output_tokens — not added.

  return { tool: "codex", model: model || "unknown", day, timestamp, tokens };
}
