import { scanLines } from "./lines.js";
import type { SessionFile } from "./discover.js";
import { emptyTokens, totalTokens, type TokenCounts } from "./pricing.js";
import { localDay, num, type UsageEvent } from "./sources/types.js";

/**
 * Streaming reader for Claude transcript files (Claude Code and Claude Desktop
 * share this format).
 *
 * Transcripts are append-only JSONL and can reach tens of megabytes, so every
 * file is read line by line and never buffered whole.
 *
 * The critical correctness concern is duplication. Claude Code re-writes
 * assistant records into a new transcript whenever a session is resumed or
 * forked, and subagent turns are copied into the parent transcript too. On a
 * real machine roughly half of all usage records are repeats — a scanner that
 * trusts the raw records reports about twice the true spend. Every record is
 * therefore keyed on the API's own identifiers, `message.id` paired with
 * `requestId`, and counted at most once per scan.
 *
 * Which copy counts matters too. A response is written one line per content
 * block as it streams (thinking, then text, then each tool call), and every
 * line repeats the usage so far: the output count only reaches its final
 * figure on the last line. Keeping the first copy lost about one output token
 * in seven. A request keeps its most complete copy instead (see `fuller`).
 */

/**
 * Requests already counted in a scan, by `message.id:requestId`, each with the
 * event it became, or null when it fell before `since` and was not counted.
 */
export type SeenRequests = Map<string, UsageEvent | null>;

export interface ScanStats {
  filesRead: number;
  filesFailed: number;
  linesRead: number;
  usageRecords: number;
  duplicatesSkipped: number;
  syntheticSkipped: number;
  unkeyedRecords: number;
}

export function emptyStats(): ScanStats {
  return {
    filesRead: 0,
    filesFailed: 0,
    linesRead: 0,
    usageRecords: 0,
    duplicatesSkipped: 0,
    syntheticSkipped: 0,
    unkeyedRecords: 0,
  };
}

interface RawRecord {
  type?: string;
  timestamp?: string;
  requestId?: string;
  /** Present on every usage-carrying record Claude Code writes. */
  cwd?: string;
  gitBranch?: string;
  sessionId?: string;
  message?: {
    id?: string;
    model?: string;
    usage?: {
      input_tokens?: number;
      output_tokens?: number;
      cache_creation_input_tokens?: number;
      cache_read_input_tokens?: number;
      cache_creation?: {
        ephemeral_5m_input_tokens?: number;
        ephemeral_1h_input_tokens?: number;
      };
      speed?: string;
    };
  };
}

/**
 * Records with `model: "<synthetic>"` are produced locally by the client (an
 * interrupt notice, for example). They were never sent to the API.
 */
/** Any record carrying token counts contains this. Matched on bytes. */
const USAGE_MARKER = Buffer.from('"usage"');

const SYNTHETIC_MODEL = "<synthetic>";

export interface ParseOptions {
  since?: string;
  onProgress?: (filesDone: number, total: number) => void;
}

export async function parseSessions(
  files: SessionFile[],
  options: ParseOptions = {},
): Promise<{ events: UsageEvent[]; stats: ScanStats }> {
  const stats = emptyStats();
  const events: UsageEvent[] = [];
  const seen: SeenRequests = new Map();

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    if (!file) continue;

    try {
      await parseOneFile(file, events, seen, stats, options);
      stats.filesRead++;
    } catch {
      stats.filesFailed++;
    }

    options.onProgress?.(i + 1, files.length);
  }

  events.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return { events, stats };
}

/** Why a candidate line produced no event. Counted by the caller. */
export type LineSkip =
  | "unparseable"
  | "not-assistant"
  | "no-usage"
  | "synthetic"
  | "duplicate"
  | "before-since";

export interface LineResult {
  event?: UsageEvent;
  skip?: LineSkip;
  /** False when the record carried neither a message id nor a request id. */
  keyed?: boolean;
}

/**
 * Turn one candidate line into an event, or explain why it is not one.
 *
 * Extracted from the scan loop so `tokn watch` can follow a live transcript
 * without a second copy of these rules. There are six of them and every one is
 * load-bearing — the synthetic-model skip, the message/request dedupe key, the
 * fallback to file mtime when a record has no timestamp — and two
 * implementations would have disagreed about somebody's bill within a month.
 *
 * `seen` belongs to the caller: a full scan dedupes across every file at once,
 * while a tail dedupes across the life of the process. A repeat that is more
 * complete than the copy already counted updates that event in place, so a
 * caller holding the event sees the final figures without doing anything.
 */
export function parseUsageLine(
  line: string,
  context: { source: SessionFile["source"]; mtimeMs: number },
  seen: SeenRequests,
  since?: string,
): LineResult {
  let record: RawRecord;
  try {
    record = JSON.parse(line) as RawRecord;
  } catch {
    // A torn final line while a session is being written.
    return { skip: "unparseable" };
  }

  if (record.type !== "assistant") return { skip: "not-assistant" };

  const message = record.message;
  const usage = message?.usage;
  if (!message || !usage) return { skip: "no-usage" };

  const model = message.model;
  if (!model) return { skip: "no-usage" };
  if (model === SYNTHETIC_MODEL) return { skip: "synthetic" };

  const messageId = message.id;
  const requestId = record.requestId;
  const tokens = splitTokens(usage);

  let keyed = false;
  let key: string | null = null;
  if (messageId || requestId) {
    keyed = true;
    key = `${messageId ?? ""}:${requestId ?? ""}`;
    if (seen.has(key)) {
      const counted = seen.get(key);
      if (counted && fuller(tokens, counted.tokens)) counted.tokens = tokens;
      return { skip: "duplicate", keyed };
    }
  }

  const timestamp = record.timestamp ?? new Date(context.mtimeMs).toISOString();
  const day = localDay(timestamp);
  if (since && day < since) {
    if (key) seen.set(key, null);
    return { skip: "before-since", keyed };
  }

  const event: UsageEvent = {
    tool: context.source,
    model,
    day,
    timestamp,
    fast: usage.speed === "fast",
    tokens,
    // Kept for the local views and stripped by `aggregate` before any
    // upload. Undefined for tools that record none of them.
    project: record.cwd,
    branch: record.gitBranch,
    session: record.sessionId,
  };
  if (key) seen.set(key, event);
  return { keyed, event };
}

/**
 * Whether `candidate` is a more complete copy of a request than `counted`.
 *
 * Output is what grows as a response streams, so it decides; the total breaks
 * a tie. The copy is taken whole rather than field by field: two copies can
 * split cache writes differently (one with the 5m/1h breakdown, one without),
 * and mixing them would count the same tokens twice.
 */
export function fuller(candidate: TokenCounts, counted: TokenCounts): boolean {
  if (candidate.output !== counted.output) return candidate.output > counted.output;
  return totalTokens(candidate) > totalTokens(counted);
}

async function parseOneFile(
  file: SessionFile,
  events: UsageEvent[],
  seen: SeenRequests,
  stats: ScanStats,
  options: ParseOptions,
): Promise<void> {
  // The marker test happens on raw bytes inside `scanLines`, which is what
  // keeps roughly 90% of these files from ever becoming JavaScript strings.
  // Only lines that could carry usage reach this callback.
  const scan = await scanLines(file.path, USAGE_MARKER, (line) => {
    const result = parseUsageLine(line, file, seen, options.since);

    if (result.skip === "synthetic") stats.syntheticSkipped++;
    // Anything that reached the dedupe stage was a real usage record.
    if (result.event || result.skip === "duplicate" || result.skip === "before-since") {
      stats.usageRecords++;
      if (result.keyed === false) stats.unkeyedRecords++;
    }
    if (result.skip === "duplicate") stats.duplicatesSkipped++;
    if (result.event) events.push(result.event);
  });

  // `linesRead` still counts every line in the file, decoded or not, so the
  // figure the scan reports means what it always meant.
  stats.linesRead += scan.linesRead;
}

function splitTokens(usage: NonNullable<NonNullable<RawRecord["message"]>["usage"]>): TokenCounts {
  const tokens = emptyTokens();
  tokens.input = num(usage.input_tokens);
  tokens.output = num(usage.output_tokens);
  tokens.cacheRead = num(usage.cache_read_input_tokens);

  const breakdown = usage.cache_creation;
  const w5 = num(breakdown?.ephemeral_5m_input_tokens);
  const w1h = num(breakdown?.ephemeral_1h_input_tokens);

  if (w5 > 0 || w1h > 0) {
    tokens.cacheWrite5m = w5;
    tokens.cacheWrite1h = w1h;
  } else {
    tokens.cacheWrite5m = num(usage.cache_creation_input_tokens);
  }

  return tokens;
}
