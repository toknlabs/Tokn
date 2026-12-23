import type { DayPoint, UserStats } from "@/lib/stats";
import { AI_EVENTS, matchModel, type AiEventKind } from "@/lib/ai-events";
import { resolveStaticModelLogo } from "@/lib/logos";
import { modelLabel } from "@/lib/pricing";

/**
 * One person's year, as the /2026 page tells it.
 *
 * Pure arithmetic over a `UserStats` already cut to the year, so it can be
 * checked without a database and handed straight to a client component: every
 * field is plain data.
 *
 * What it cannot say: the hour of day. The CLI uploads one row per day, per
 * tool, per model, so "you code at 4pm" would be made up. Weekdays and months
 * are as fine as it goes.
 */

export const WRAPPED_YEAR = 2026;

/* ------------------------------------------------------------- providers */

/**
 * The labs behind the models, each with the colour it keeps on every screen of
 * the year: Anthropic copper, OpenAI white, Google lavender, xAI grey. Ids
 * match the lab logo ids, so a provider's logo is `ModelLogo` with that id.
 */
export const PROVIDERS: Record<string, { name: string; color: string }> = {
  anthropic: { name: "Anthropic", color: "#cf8a62" },
  openai: { name: "OpenAI", color: "#ececec" },
  google: { name: "Google", color: "#8f86ea" },
  xai: { name: "xAI", color: "#8d8d93" },
  deepseek: { name: "DeepSeek", color: "#5f8ff0" },
  mistral: { name: "Mistral", color: "#e39a4c" },
  meta: { name: "Meta", color: "#56a6e6" },
  alibaba: { name: "Qwen", color: "#d8708f" },
  moonshotai: { name: "Moonshot", color: "#6cc3ad" },
  zhipuai: { name: "Z.ai", color: "#c9c25c" },
  minimax: { name: "MiniMax", color: "#e2685a" },
  stepfun: { name: "StepFun", color: "#7ea7cc" },
  other: { name: "Other", color: "#5b5b61" },
};

const PROVIDER_PATTERNS: [RegExp, string][] = [
  [/^(claude|anthropic)/, "anthropic"],
  [/^(gpt|chatgpt|codex|openai|o\d)/, "openai"],
  [/^(gemini|gemma|google)/, "google"],
  [/^(grok|xai)/, "xai"],
  [/^deepseek/, "deepseek"],
  [/^(mistral|codestral|devstral|magistral|ministral)/, "mistral"],
  [/^(llama|meta)/, "meta"],
  [/^(qwen|qwq)/, "alibaba"],
  [/^(kimi|moonshot)/, "moonshotai"],
  [/^(glm|zai|zhipu)/, "zhipuai"],
  [/^minimax/, "minimax"],
  [/^step/, "stepfun"],
];

/** Which lab a model id belongs to, `other` when it can't be told. */
export function providerOf(model: string): string {
  const id = (model.toLowerCase().split("/").pop() ?? "").trim();
  for (const [pattern, provider] of PROVIDER_PATTERNS) {
    if (pattern.test(id)) return provider;
  }
  const lab = resolveStaticModelLogo(model)?.id;
  return lab && lab in PROVIDERS ? lab : "other";
}

export interface WrappedProvider {
  id: string;
  name: string;
  color: string;
  tokens: number;
  cost: number;
  requests: number;
  /** Share of the year's cost. */
  share: number;
  /** How many distinct models from this lab ran. */
  models: number;
}

export interface WrappedModel {
  model: string;
  label: string;
  provider: string;
  tokens: number;
  cost: number;
  requests: number;
  /** Share of the year's tokens that carried a model name. */
  share: number;
}

export interface WrappedTool {
  tool: string;
  label: string;
  tokens: number;
  cost: number;
  share: number;
}

export interface WrappedWeek {
  /** 1 for the first seven days of January, and so on. */
  index: number;
  start: string;
  tokens: number;
  cost: number;
  /** The model with the most tokens that week; null with none named. */
  goTo: string | null;
}

export interface WrappedPeriod {
  tokens: number;
  cost: number;
  days: number;
}

/** Something that happened in AI this year, from `AI_EVENTS`. */
export interface WrappedWorldEvent {
  day: string;
  kind: AiEventKind;
  lab: string;
  title: string;
  note: string;
  source: string;
  /**
   * The person's model from this launch, if they ran one: when they first did,
   * and how many days that was after the launch (below zero for early access).
   */
  yours: { model: string; label: string; first: string; pickup: number } | null;
}

/** One of the person's models, week by week, for the timeline. */
export interface WrappedLane {
  model: string;
  label: string;
  provider: string;
  /** The first day it ran this year. */
  first: string;
  /** Tokens in each seven-day week from 1 January, the year's last day or two in a short last week. */
  weeks: number[];
  /** Its launch in `world.events`, or -1 when it came out before the year. */
  launch: number;
}

export interface Wrapped {
  year: number;
  handle: string;
  name: string | null;
  /** The last day counted: today, or 31 December once the year is over. */
  asOf: string;
  /** Whether `asOf` is before the year's end, so the copy can say "so far". */
  inProgress: boolean;
  /** When the account was made. */
  joined: string;
  /** The first day with usage this year. */
  firstDay: string | null;
  /** Whether that day was also the first usage on record at all. */
  firstEver: boolean;
  totals: { tokens: number; cost: number; requests: number; days: number };
  /** Every lab that ran anything, most cost first. */
  providers: WrappedProvider[];
  /**
   * Every day of the year up to `asOf`, active or not, with its tokens. `split`
   * is the day's cost per provider, in `providers` order; `lead` is the index
   * of the provider with the most tokens that day, or -1.
   */
  calendar: { day: string; tokens: number; cost: number; split: number[]; lead: number }[];
  /** The most expensive days, biggest first, at most three. */
  topDays: { day: string; tokens: number; cost: number; lead: number }[];
  /**
   * The most used models' running token totals at the end of each month up
   * to `asOf`, for the month-by-month race.
   */
  race: { months: number; rows: { model: string; label: string; provider: string; values: number[] }[] };
  weeks: WrappedWeek[];
  months: WrappedPeriod[];
  /** Monday first. */
  weekdays: WrappedPeriod[];
  models: WrappedModel[];
  /** How many times the week's most used model changed hands. */
  goToChanges: number;
  tools: WrappedTool[];
  longestStreak: { length: number; start: string; end: string } | null;
  biggestDay: { day: string; tokens: number; cost: number } | null;
  /** Cache reads as a share of the tokens that were split by kind. */
  cacheShare: number | null;
  /** The year's tokens by kind, for the ones that were split. */
  kinds: { input: number; output: number; cacheWrite: number; cacheRead: number };
  agents: { runs: number; totalMs: number; longestMs: number; days: number } | null;
  /** Agent runs per day, for the days that had any. */
  agentDays: { day: string; runs: number }[];
  /**
   * The year in AI up to `asOf`, set against the person's own models: what
   * launched and when, and each of their most used models week by week.
   */
  world: { days: number; events: WrappedWorldEvent[]; lanes: WrappedLane[] };
}

export const MONTH_NAMES = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
] as const;

export const WEEKDAY_NAMES = [
  "mondays",
  "tuesdays",
  "wednesdays",
  "thursdays",
  "fridays",
  "saturdays",
  "sundays",
] as const;

/**
 * Tool ids as the CLI reports them, named the way people say them. Anything
 * unknown keeps its id with the separators turned into spaces.
 */
const TOOL_NAMES: Record<string, string> = {
  "claude-code": "claude code",
  claude_code: "claude code",
  "claude-desktop": "claude desktop",
  codex: "codex",
  copilot: "copilot cli",
  "copilot-cli": "copilot cli",
  opencode: "opencode",
  cursor: "cursor",
  eaon: "eaon desktop",
  orca: "orca",
  "gemini-cli": "gemini cli",
  aider: "aider",
};

export function toolName(tool: string): string {
  return TOOL_NAMES[tool] ?? tool.replace(/[-_]+/g, " ");
}


/** Share of the busiest week a week needs before its go-to model counts. */
const GO_TO_FLOOR = 0.02;

export function buildWrapped(input: {
  year: number;
  handle: string;
  name: string | null;
  joined: string;
  stats: UserStats;
  /** The first usage day on record across every year, to tell a debut apart. */
  firstEverDay: string | null;
  agents: {
    runs: number;
    totalMs: number;
    longestMs: number;
    activeDays: number;
    byDay: { day: string; runs: number }[];
  } | null;
  today?: string;
}): Wrapped {
  const { year, stats } = input;
  const yearEnd = `${year}-12-31`;
  const now = input.today ?? new Date().toISOString().slice(0, 10);
  // The CLI reports local days, so someone east of Greenwich can already have
  // usage on a day UTC hasn't reached. Counting up to their last day keeps the
  // day totals in step with the model and tool totals, which include it.
  const lastDay = stats.byDay.reduce((last, point) => (point.day > last ? point.day : last), now);
  const asOf = lastDay < yearEnd ? lastDay : yearEnd;

  const byDay = stats.byDay.filter((point) => point.day.startsWith(`${year}-`) && point.day <= asOf);
  const dayMap = new Map(byDay.map((point) => [point.day, point]));

  const totals = byDay.reduce(
    (acc, point) => ({
      tokens: acc.tokens + point.tokens,
      cost: acc.cost + point.cost,
      requests: acc.requests + point.requests,
      days: acc.days + 1,
    }),
    { tokens: 0, cost: 0, requests: 0, days: 0 },
  );

  const providers = buildProviders(stats, totals);
  const providerIndex = new Map(providers.map((provider, index) => [provider.id, index]));
  const otherIndex = providerIndex.get("other") ?? -1;

  // Every day from 1 January to `asOf`, so the calendar and the strip have
  // their gaps in the right places.
  const calendar: Wrapped["calendar"] = [];
  for (let day = `${year}-01-01`; day <= asOf; day = shiftDay(day, 1)) {
    const point = dayMap.get(day);
    const split = providers.map(() => 0);
    const tokensBy = providers.map(() => 0);
    let named = 0;
    for (const model of point?.models ?? []) {
      const at = providerIndex.get(providerOf(model.model)) ?? otherIndex;
      if (at < 0) continue;
      split[at]! += model.cost;
      tokensBy[at]! += model.tokens;
      named += model.cost;
    }
    // A day can carry usage with no model on it (a Cursor total). It still
    // belongs in the bar, under "other".
    if (point && otherIndex >= 0 && point.cost - named > 1e-9) split[otherIndex]! += point.cost - named;
    let lead = -1;
    tokensBy.forEach((tokens, index) => {
      if (tokens > 0 && (lead < 0 || tokens > tokensBy[lead]!)) lead = index;
    });
    if (lead < 0 && point && point.tokens > 0 && otherIndex >= 0) lead = otherIndex;
    calendar.push({ day, tokens: point?.tokens ?? 0, cost: point?.cost ?? 0, split, lead });
  }

  const topDays = calendar
    .filter((day) => day.cost > 0)
    .sort((a, b) => b.cost - a.cost)
    .slice(0, 3)
    .map(({ day, tokens, cost, lead }) => ({ day, tokens, cost, lead }));

  const weeks = buildWeeks(year, calendar.length, byDay);

  let goToChanges = 0;
  let previous: string | null = null;
  for (const week of weeks) {
    if (!week.goTo) continue;
    if (previous && week.goTo !== previous) goToChanges++;
    previous = week.goTo;
  }

  const months = Array.from({ length: 12 }, () => ({ tokens: 0, cost: 0, days: 0 }));
  const weekdays = Array.from({ length: 7 }, () => ({ tokens: 0, cost: 0, days: 0 }));
  for (const point of byDay) {
    const month = months[Number(point.day.slice(5, 7)) - 1]!;
    month.tokens += point.tokens;
    month.cost += point.cost;
    month.days += 1;
    const weekday = weekdays[weekdayIndex(point.day)]!;
    weekday.tokens += point.tokens;
    weekday.cost += point.cost;
    weekday.days += 1;
  }

  const namedTokens = stats.byModel.reduce((sum, model) => sum + model.tokens, 0);
  const models = [...stats.byModel]
    .sort((a, b) => b.tokens - a.tokens)
    .map((model) => ({
      model: model.model,
      label: modelLabel(model.model),
      provider: providerOf(model.model),
      tokens: model.tokens,
      cost: model.cost,
      requests: model.requests,
      share: namedTokens > 0 ? model.tokens / namedTokens : 0,
    }));

  const toolTokens = stats.byTool.reduce((sum, tool) => sum + tool.tokens, 0);
  const tools = [...stats.byTool]
    .sort((a, b) => b.tokens - a.tokens)
    .map((tool) => ({
      tool: tool.tool,
      label: toolName(tool.tool),
      tokens: tool.tokens,
      cost: tool.cost,
      share: toolTokens > 0 ? tool.tokens / toolTokens : 0,
    }));

  const biggest = byDay.reduce<DayPoint | null>(
    (top, point) => (top === null || point.tokens > top.tokens ? point : top),
    null,
  );

  const kinded = stats.tokens.input + stats.tokens.output + stats.tokens.cacheRead + stats.tokens.cacheWrite;
  const firstDay = byDay[0]?.day ?? null;

  return {
    year,
    handle: input.handle,
    name: input.name,
    asOf,
    inProgress: asOf < yearEnd,
    joined: input.joined,
    firstDay,
    firstEver: firstDay !== null && input.firstEverDay === firstDay,
    totals,
    providers,
    calendar,
    topDays,
    race: buildRace(models, byDay, asOf),
    weeks,
    months,
    weekdays,
    models,
    goToChanges,
    tools,
    longestStreak: longestRun(byDay.map((point) => point.day)),
    biggestDay: biggest ? { day: biggest.day, tokens: biggest.tokens, cost: biggest.cost } : null,
    cacheShare: kinded > 0 ? stats.tokens.cacheRead / kinded : null,
    kinds: { ...stats.tokens },
    agents:
      input.agents && input.agents.runs > 0
        ? {
            runs: input.agents.runs,
            totalMs: input.agents.totalMs,
            longestMs: input.agents.longestMs,
            days: input.agents.activeDays,
          }
        : null,
    agentDays: (input.agents?.byDay ?? [])
      .filter((point) => point.day.startsWith(`${year}-`) && point.day <= asOf && point.runs > 0)
      .map((point) => ({ day: point.day, runs: point.runs })),
    world: buildWorld(year, models, byDay, asOf),
  };
}

/** How many of the person's models get a lane on the timeline, and how many of those go to the most used. */
const WORLD_LANES = 10;
const WORLD_LANES_ALWAYS = 3;

function buildWorld(year: number, models: WrappedModel[], byDay: DayPoint[], asOf: string): Wrapped["world"] {
  const days = dayOfYear(`${year}-12-31`) + 1;
  const weekCount = Math.ceil(days / 7);

  // When each model first ran this year, and its tokens week by week.
  const first = new Map<string, string>();
  const weekly = new Map<string, number[]>();
  for (const point of byDay) {
    const week = Math.floor(dayOfYear(point.day) / 7);
    for (const model of point.models ?? []) {
      if (model.tokens <= 0) continue;
      if (!first.has(model.model)) first.set(model.model, point.day);
      let weeks = weekly.get(model.model);
      if (!weeks) weekly.set(model.model, (weeks = Array.from({ length: weekCount }, () => 0)));
      weeks[week]! += model.tokens;
    }
  }

  const happened = (AI_EVENTS[year] ?? []).filter((event) => event.day <= asOf);
  const events: WrappedWorldEvent[] = happened.map((event) => {
    // Of the person's models from this launch, the one they reached first.
    let yours: WrappedWorldEvent["yours"] = null;
    for (const model of models) {
      const day = first.get(model.model);
      if (!day || !matchModel(event, model.model)) continue;
      if (!yours || day < yours.first) {
        yours = { model: model.model, label: model.label, first: day, pickup: dayOfYear(day) - dayOfYear(event.day) };
      }
    }
    return {
      day: event.day,
      kind: event.kind,
      lab: event.lab,
      title: event.title,
      note: event.note,
      source: event.source,
      yours,
    };
  });

  // The few most used models always get a lane. The rest go to models that
  // launched this year, which are what the timeline is about, and only then
  // to older ones.
  const ran = models
    .filter((model) => first.has(model.model))
    .map((model) => ({ model, launch: happened.findIndex((event) => matchModel(event, model.model)) }));
  const picked = ran.slice(0, WORLD_LANES_ALWAYS);
  for (const pass of [true, false]) {
    for (const entry of ran) {
      if (picked.length >= WORLD_LANES) break;
      if (picked.includes(entry) || (entry.launch >= 0) !== pass) continue;
      picked.push(entry);
    }
  }
  const lanes: WrappedLane[] = picked
    .map(({ model, launch }) => ({
      model: model.model,
      label: model.label,
      provider: model.provider,
      first: first.get(model.model)!,
      weeks: weekly.get(model.model)!,
      launch,
    }))
    // In the order they arrived, so the lanes step down the year.
    .sort((a, b) => a.first.localeCompare(b.first));

  return { days, events, lanes };
}

/** Seven-day weeks counted from 1 January, the last one cut at `asOf`. */
function buildWeeks(year: number, dayCount: number, byDay: DayPoint[]): WrappedWeek[] {
  const count = Math.max(1, Math.ceil(dayCount / 7));
  const weeks: WrappedWeek[] = Array.from({ length: count }, (_, index) => ({
    index: index + 1,
    start: shiftDay(`${year}-01-01`, index * 7),
    tokens: 0,
    cost: 0,
    goTo: null,
  }));
  const perModel = weeks.map(() => new Map<string, number>());

  for (const point of byDay) {
    const index = Math.floor(dayOfYear(point.day) / 7);
    const week = weeks[index];
    if (!week) continue;
    week.tokens += point.tokens;
    week.cost += point.cost;
    for (const model of point.models ?? []) {
      const ran = perModel[index]!;
      ran.set(model.model, (ran.get(model.model) ?? 0) + model.tokens);
    }
  }

  // A week with next to nothing in it (the first few hours of this one, say)
  // has no go-to worth naming: one stray request would read as a switch.
  const busiest = Math.max(0, ...weeks.map((week) => week.tokens));
  weeks.forEach((week, index) => {
    if (week.tokens < busiest * GO_TO_FLOOR) return;
    let top: string | null = null;
    let most = 0;
    for (const [model, tokens] of perModel[index]!) {
      if (tokens > most) {
        most = tokens;
        top = model;
      }
    }
    week.goTo = top;
  });

  return weeks;
}

/**
 * The year's cost and tokens by lab. Usage that names no model (a Cursor day
 * total) is still part of the year, so it lands under "other" rather than
 * making the providers add up to less than the headline.
 */
function buildProviders(
  stats: UserStats,
  totals: { tokens: number; cost: number; requests: number },
): WrappedProvider[] {
  const byId = new Map<string, { entry: WrappedProvider; seen: Set<string> }>();
  const add = (id: string, tokens: number, cost: number, requests: number, model: string | null) => {
    let slot = byId.get(id);
    if (!slot) {
      const meta = PROVIDERS[id] ?? PROVIDERS.other!;
      slot = {
        entry: { id, name: meta.name, color: meta.color, tokens: 0, cost: 0, requests: 0, share: 0, models: 0 },
        seen: new Set(),
      };
      byId.set(id, slot);
    }
    slot.entry.tokens += tokens;
    slot.entry.cost += cost;
    slot.entry.requests += requests;
    if (model) slot.seen.add(model);
  };

  let namedCost = 0;
  let namedTokens = 0;
  let namedRequests = 0;
  for (const model of stats.byModel) {
    add(providerOf(model.model), model.tokens, model.cost, model.requests, model.model);
    namedCost += model.cost;
    namedTokens += model.tokens;
    namedRequests += model.requests;
  }
  const restCost = totals.cost - namedCost;
  const restTokens = totals.tokens - namedTokens;
  if (restCost > totals.cost * 0.001 || restTokens > totals.tokens * 0.001) {
    add("other", Math.max(0, restTokens), Math.max(0, restCost), Math.max(0, totals.requests - namedRequests), null);
  }

  return [...byId.values()]
    .map(({ entry, seen }) => ({
      ...entry,
      models: seen.size,
      share: totals.cost > 0 ? entry.cost / totals.cost : 0,
    }))
    .filter((entry) => entry.cost > 0 || entry.tokens > 0)
    .sort((a, b) => b.cost - a.cost || b.tokens - a.tokens);
}

/** How many models run in the month-by-month race. */
const RACE_ROWS = 6;

function buildRace(models: WrappedModel[], byDay: DayPoint[], asOf: string): Wrapped["race"] {
  const months = Number(asOf.slice(5, 7));
  const rows = models.slice(0, RACE_ROWS).map((model) => ({
    model: model.model,
    label: model.label,
    provider: model.provider,
    values: Array.from({ length: months }, () => 0),
  }));
  const at = new Map(rows.map((row, index) => [row.model, index]));
  for (const point of byDay) {
    const month = Number(point.day.slice(5, 7)) - 1;
    for (const model of point.models ?? []) {
      const index = at.get(model.model);
      if (index === undefined || month >= months) continue;
      rows[index]!.values[month]! += model.tokens;
    }
  }
  for (const row of rows) {
    for (let month = 1; month < months; month++) row.values[month]! += row.values[month - 1]!;
  }
  return { months, rows };
}

function longestRun(days: string[]): Wrapped["longestStreak"] {
  if (days.length === 0) return null;
  let best = { length: 1, start: days[0]!, end: days[0]! };
  let start = days[0]!;
  let length = 1;
  for (let index = 1; index < days.length; index++) {
    if (days[index] === shiftDay(days[index - 1]!, 1)) {
      length++;
    } else {
      length = 1;
      start = days[index]!;
    }
    if (length > best.length) best = { length, start, end: days[index]! };
  }
  return best;
}

/* ---------------------------------------------------------------- dates */

function shiftDay(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** 0 for 1 January. */
function dayOfYear(day: string): number {
  return Math.round(
    (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${day.slice(0, 4)}-01-01T00:00:00Z`)) / 86_400_000,
  );
}

/** 0 for Monday through 6 for Sunday. */
export function weekdayIndex(day: string): number {
  return (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
}
