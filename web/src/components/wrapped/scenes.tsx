"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Avatar } from "@/components/Avatar";
import { ModelLogo, ToolLogo } from "@/components/BrandLogo";
import { compact, count, duration, money, shortDay } from "@/lib/format";
import type { LogoMap } from "@/lib/logos";
import type { AvatarStyle } from "@/lib/prefs";
import { MONTH_NAMES, PROVIDERS, WEEKDAY_NAMES, type Wrapped } from "@/lib/wrapped";
import { Odometer, reducedMotion, seeded, useGate } from "./motion";
import { DailyCost, DitherCorner, PixelCalendar, PixelColumns, PixelYear, Waffle } from "./pixels";

/**
 * The pictures under each headline of /2026, in the language of the usage
 * dashboard: dark cards, provider colours, figures set large, and squares for
 * everything that is counted.
 */

export const TINT = {
  white: "#ececec",
  purple: "#8f84f2",
  green: "#6fb08c",
  gold: "#d9ad4f",
  slate: "#8098bd",
  copper: "#cf8a62",
  sky: "#7fb3dc",
};

export const pct = (share: number) => (share > 0 && share < 0.005 ? "<1%" : `${Math.round(share * 100)}%`);
const pct1 = (share: number) => (share > 0 && share < 0.0005 ? "<0.1%" : `${(share * 100).toFixed(1)}%`);
export const plural = (n: number, word: string, many = `${word}s`) => (n === 1 ? word : many);
const MONTH_SHORT = MONTH_NAMES.map((name) => name.slice(0, 3));
const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const titleCase = (text: string) =>
  text
    .split(" ")
    .map((word) => (word === "cli" ? "CLI" : upperFirst(word)))
    .join(" ");

/* ------------------------------------------------------------------ icons */

const ICONS = {
  spark: "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6",
  tokens:
    "M4 7c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 7v5c0 1.7 3.6 3 8 3s8-1.3 8-3V7M4 12v5c0 1.7 3.6 3 8 3s8-1.3 8-3v-5",
  dollar:
    "M12 3v18M16.5 7.5c-.8-1.2-2.5-2-4.5-2-2.5 0-4.5 1.3-4.5 3.2 0 4.3 9 2.2 9 6.4 0 1.9-2 3.4-4.5 3.4-2.1 0-3.9-.9-4.7-2.3",
  race: "M4 6h10M4 12h16M4 18h7",
  medal: "M8.5 3h7l-2 6.2M8.5 3l2 6.2M12 21a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11z",
  scale: "M12 4v16M8 20h8M5 8h14M5 8l-2.6 6a2.8 2.8 0 0 0 5.2 0L5 8zM19 8l-2.6 6a2.8 2.8 0 0 0 5.2 0L19 8z",
  bolt: "M13 2.5L4.5 13.5h6.5l-1 8 8.5-11h-6.5l1-8z",
  terminal: "M4 5h16v14H4zM8 10l2.5 2L8 14M13 14h3.5",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  layers: "M12 3.5l9 5-9 5-9-5 9-5zM3 13l9 5 9-5",
  bot: "M5 9h14v10H5zM12 5v4M9.5 14v.5M14.5 14v.5M2.5 13v2.5M21.5 13v2.5",
  gift: "M4 11h16v9H4zM3 7.5h18V11H3zM12 7.5V20M12 7.5c-1.4-3.2-5.2-3.4-5.2-1.4 0 1.4 2.8 1.4 5.2 1.4zm0 0c1.4-3.2 5.2-3.4 5.2-1.4 0 1.4-2.8 1.4-5.2 1.4z",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 7.8v.4",
  check: "M5 12.5l4.2 4.2L19 7",
  cross: "M6.5 6.5l11 11M17.5 6.5l-11 11",
  download: "M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  replay: "M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v3.8h3.8",
  arrow: "M5 12h14M13 6l6 6-6 6",
  chevron: "M9 6l6 6-6 6",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3.5 12h17M12 3c2.4 2.6 3.6 5.6 3.6 9s-1.2 6.4-3.6 9c-2.4-2.6-3.6-5.6-3.6-9S9.6 5.6 12 3z",
  external: "M14 4h6v6M20 4l-8.5 8.5M18 14v5H5V6h5",
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="ic">
      <path d={ICONS[name]} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** A lab's logo in the lab's own colour. */
function ProviderLogo({ id, size = 18 }: { id: string; size?: number }) {
  const color = (PROVIDERS[id] ?? PROVIDERS.other!).color;
  return (
    <span className="plogo" style={{ color }}>
      <ModelLogo model={id} logo={id === "other" ? null : { id }} size={size} />
    </span>
  );
}

function Figure({ label, children, delay = 0 }: { label: string; children: ReactNode; delay?: number }) {
  return (
    <div className="fig rise" style={{ "--d": `${delay}ms` } as CSSProperties}>
      <span className="fig-value">{children}</span>
      <span className="fig-label">{label}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ cover */

export function Cover({ data, onStart }: { data: Wrapped; onStart: () => void }) {
  return (
    <div className="cover">
      <PixelYear year={data.year} mix={data.providers} seed={`${data.handle}:${data.year}`} />
      <div className="cover-actions rise" style={{ "--d": "700ms" } as CSSProperties}>
        <button type="button" className="btn btn-main" onClick={onStart}>
          Start <Icon name="arrow" size={15} />
        </button>
        <span className="cover-hint">or press space</span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ guess */

/** About how many tokens a novel the length of War and Peace comes to. */
const WAR_AND_PEACE = 780_000;

function roundish(value: number): number {
  const magnitude = Math.pow(10, Math.floor(Math.log10(Math.max(1, value))) - 1);
  return Math.max(1, Math.round(value / magnitude) * magnitude);
}

/**
 * Guess first, then the answer: three figures, one of them right. The first
 * "next" without a pick reveals it anyway; the second moves on.
 */
export function Guess({ data, own }: { data: Wrapped; own: boolean }) {
  const total = data.totals.tokens;
  const options = useMemo(() => {
    const rand = seeded(`${data.handle}:guess`);
    const low = roundish(total * (0.16 + rand() * 0.1));
    const high = roundish(total * (3.2 + rand() * 1.6));
    const list = [
      { value: total, right: true },
      { value: low, right: false },
      { value: high, right: false },
    ];
    // Same order on every visit for the same person, but not always the middle.
    const shift = Math.floor(rand() * 3);
    return [...list.slice(shift), ...list.slice(0, shift)];
  }, [data.handle, total]);

  const [picked, setPicked] = useState<number | null>(null);
  const [shown, setShown] = useState(false);
  useGate(() => {
    if (shown) return false;
    setShown(true);
    return true;
  });

  const choose = (index: number) => {
    if (shown) return;
    setPicked(index);
    setShown(true);
  };

  const right = picked !== null && options[picked]!.right;
  const books = total / WAR_AND_PEACE;

  return (
    <div className="guess">
      <div className={`guess-options${shown ? " is-shown" : ""}`}>
        {options.map((option, index) => (
          <button
            key={index}
            type="button"
            className={`guess-option rise${shown && option.right ? " is-right" : ""}${
              shown && picked === index && !option.right ? " is-wrong" : ""
            }`}
            style={{ "--d": `${120 + index * 70}ms` } as CSSProperties}
            onClick={() => choose(index)}
            disabled={shown}
          >
            <span className="guess-value">{compact(option.value)}</span>
            <span className="guess-mark">
              {shown && option.right ? <Icon name="check" size={16} /> : null}
              {shown && picked === index && !option.right ? <Icon name="cross" size={16} /> : null}
            </span>
          </button>
        ))}
      </div>

      {shown ? (
        <div className="guess-answer">
          <p className="guess-verdict rise">
            {picked === null ? "Here it is." : right ? "Spot on." : "Not quite."}
          </p>
          <p className="guess-figure rise" style={{ "--d": "80ms" } as CSSProperties}>
            <Odometer text={count(total)} delay={120} />
            <span className="guess-unit">tokens</span>
          </p>
          <div className="figs">
            <Figure label="requests" delay={260}>
              {count(data.totals.requests)}
            </Figure>
            <Figure label={`per active day`} delay={330}>
              {compact(total / Math.max(1, data.totals.days))}
            </Figure>
            {books >= 2 ? (
              <Figure label="times the length of War and Peace" delay={400}>
                {books >= 10_000 ? compact(books) : count(books)}×
              </Figure>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="guess-prompt rise" style={{ "--d": "360ms" } as CSSProperties}>
          {own ? "Pick one." : "Take a guess."}
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ spend */

/**
 * The year's API-price total and where it went, next to the cost of every
 * day stacked by provider. The left half lists providers the way a billing
 * page would: colour, logo, name, the money, and its share underneath.
 */
export function Spend({ data }: { data: Wrapped }) {
  const [open, setOpen] = useState(false);
  const first = data.providers.slice(0, 4);
  const rest = data.providers.slice(4);
  const listed = open ? data.providers : first;
  const restShare = rest.reduce((sum, provider) => sum + provider.share, 0);

  return (
    <div className="card sp">
      <div className="sp-side">
        <p className="sp-total">
          <Odometer text={money(data.totals.cost, 2)} delay={100} />
        </p>
        <p className="sp-meta">
          {count(data.totals.requests)} requests · API estimate
          <span className="sp-info" title="Every token priced at the provider's public API rates, whatever plan actually paid for it.">
            <Icon name="info" size={14} />
          </span>
        </p>
        <ul className="sp-list">
          {listed.map((provider, index) => (
            <li key={provider.id} className="rise" style={{ "--d": `${200 + index * 70}ms` } as CSSProperties}>
              <div className="sp-row">
                <i className="sp-dot" style={{ background: provider.color }} />
                <ProviderLogo id={provider.id} />
                <span className="sp-name">{provider.name}</span>
                <span className="sp-count">
                  {provider.models > 0 ? `${provider.models} ${plural(provider.models, "model")}` : `${compact(provider.requests)} requests`}
                </span>
                <span className="sp-cost">{money(provider.cost, 2)}</span>
              </div>
              <p className="sp-sub">
                {pct1(provider.share)} of cost · {compact(provider.tokens)} tokens
              </p>
            </li>
          ))}
        </ul>
        {rest.length > 0 && !open ? (
          <button type="button" className="sp-more rise" style={{ "--d": "600ms" } as CSSProperties} onClick={() => setOpen(true)}>
            <Icon name="chevron" size={13} />
            <span>
              {rest.length} smaller {plural(rest.length, "provider")}
            </span>
            <span className="sp-more-share">{pct1(restShare)} of cost</span>
          </button>
        ) : null}
      </div>
      <DailyCost data={data} seed={data.handle} />
    </div>
  );
}

/* ------------------------------------------------------------------- race */

const RACE_ROW = 48;
const RACE_STEP_MS = 640;

/**
 * The most used models, month by month: each bar is the running total of
 * tokens up to the end of that month, and the rows trade places as the lead
 * changes. The month ticks along underneath.
 */
export function ModelRace({ data, logoMap }: { data: Wrapped; logoMap: LogoMap }) {
  const { months, rows } = data.race;
  const [month, setMonth] = useState(0);
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (reducedMotion()) {
      setMonth(months - 1);
      return;
    }
    setMonth(0);
    let at = 0;
    let timer = 0;
    const start = window.setTimeout(() => {
      timer = window.setInterval(() => {
        at += 1;
        if (at >= months) {
          window.clearInterval(timer);
          return;
        }
        setMonth(at);
      }, RACE_STEP_MS);
    }, 500);
    return () => {
      window.clearTimeout(start);
      window.clearInterval(timer);
    };
  }, [months, run]);

  const values = rows.map((row) => row.values[month] ?? 0);
  const max = Math.max(1, ...values);
  const order = rows.map((_, index) => index).sort((a, b) => values[b]! - values[a]! || a - b);
  const rank = new Map(order.map((index, place) => [index, place]));
  const finished = month >= months - 1;

  return (
    <div className="card race">
      <div className="race-rows" style={{ height: rows.length * RACE_ROW }}>
        {rows.map((row, index) => {
          const place = rank.get(index)!;
          const color = (PROVIDERS[row.provider] ?? PROVIDERS.other!).color;
          return (
            <div
              key={row.model}
              className={`race-row${place === 0 && values[index]! > 0 ? " is-lead" : ""}`}
              style={{ transform: `translateY(${place * RACE_ROW}px)` }}
            >
              <span className="race-rank">{place + 1}</span>
              <span className="race-name">
                <span className="plogo" style={{ color }}>
                  <ModelLogo model={row.model} logoMap={logoMap} size={16} />
                </span>
                <span>{row.label}</span>
              </span>
              <span className="race-track">
                <span className="race-bar" style={{ width: `${(values[index]! / max) * 100}%`, "--c": color } as CSSProperties} />
              </span>
              <span className="race-value">{compact(values[index]!)}</span>
            </div>
          );
        })}
      </div>
      <div className="race-foot">
        <div className="race-months" aria-hidden="true">
          {MONTH_SHORT.slice(0, months).map((name, index) => (
            <span key={name} className={index <= month ? "is-on" : undefined}>
              <i />
              {upperFirst(name)}
            </span>
          ))}
        </div>
        <span className="race-now">
          {finished
            ? `${data.inProgress ? "So far in" : "End of"} ${upperFirst(MONTH_NAMES[month]!)}`
            : upperFirst(MONTH_NAMES[month]!)}
        </span>
        <button type="button" className={`link-btn${finished ? "" : " is-quiet"}`} onClick={() => setRun((value) => value + 1)}>
          <Icon name="replay" size={14} /> Replay
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ world */

/** Days of the year the playhead crosses per millisecond: the year in about six seconds. */
const WORLD_PACE = 365 / 6200;
/** How long the playhead waits on a launch the person picked up. */
const WORLD_HOLD_MS = 700;
/** Pixels a launch's dot needs before the next one stands on a taller stem. */
const PIN_ROOM = 11;
const MAX_TIERS = 3;
/** The share of its row the quietest ridge still reaches, so a small model is a shape, not a line. */
const RIDGE_FLOOR = 0.45;

const KIND_LABEL = { model: "Model launch", app: "New app", moment: "Moment" } as const;
const NEUTRAL = "#f4f4f2";

type WorldEvent = Wrapped["world"]["events"][number];

interface Ridge {
  line: string;
  area: string;
  startX: number;
  endX: number;
  endY: number;
  /** Still in use in the last week counted, so the ridge runs on to the playhead's end. */
  live: boolean;
  launchX: number | null;
}

interface Stat {
  label: string;
  figure: string;
  sub: string;
  color: string | null;
}

function daysFrom(start: string, day: string): number {
  return Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000);
}

function dayAfter(start: string, offset: number): string {
  return new Date(Date.parse(`${start}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
}

/** The stem each launch stands on: a dot too close to the last one on a row goes up a row. */
function stackPins(at: number[], gap: number): number[] {
  const last: number[] = [];
  return at.map((day) => {
    let tier = last.findIndex((end) => day - end >= gap);
    if (tier < 0) tier = last.length < MAX_TIERS ? last.length : last.indexOf(Math.min(...last));
    last[tier] = day;
    return tier;
  });
}

const fix = (value: number) => Math.round(value * 100) / 100;

/**
 * A smooth line through the points that never overshoots them, so a quiet week
 * never dips under the baseline: the monotone cubic d3 draws as curveMonotoneX.
 */
function monotone(points: [number, number][]): string {
  const n = points.length;
  if (n === 0) return "";
  const [x0, y0] = points[0]!;
  if (n === 1) return `M${fix(x0)},${fix(y0)}`;
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = points[i + 1]![0] - points[i]![0];
    slope.push(dx ? (points[i + 1]![1] - points[i]![1]) / dx : 0);
  }
  const tangent = points.map((point, i) => {
    if (i === 0 || i === n - 1) return 0;
    const s0 = slope[i - 1]!;
    const s1 = slope[i]!;
    const h0 = point[0] - points[i - 1]![0];
    const h1 = points[i + 1]![0] - point[0];
    const p = (s0 * h1 + s1 * h0) / (h0 + h1);
    return (Math.sign(s0) + Math.sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(p)) || 0;
  });
  tangent[0] = n > 2 ? (3 * slope[0]! - tangent[1]!) / 2 : slope[0]!;
  tangent[n - 1] = n > 2 ? (3 * slope[n - 2]! - tangent[n - 2]!) / 2 : slope[n - 2]!;
  let path = `M${fix(x0)},${fix(y0)}`;
  for (let i = 0; i < n - 1; i++) {
    const [ax, ay] = points[i]!;
    const [bx, by] = points[i + 1]!;
    const third = (bx - ax) / 3;
    path += `C${fix(ax + third)},${fix(ay + tangent[i]! * third)} ${fix(bx - third)},${fix(by - tangent[i + 1]! * third)} ${fix(bx)},${fix(by)}`;
  }
  return path;
}

/**
 * The year in AI against the person's own: what launched, standing on stems
 * along the top, and their most used models underneath as ridges of weekly
 * tokens, each tied to its launch by a line.
 *
 * A playhead plays the year through, stopping on each launch they picked up.
 * Afterwards, hovering or dragging along the year moves it back and forth, and
 * the panel above says what happened and what the person was doing that week.
 */
export function World({ data, logoMap, own }: { data: Wrapped; logoMap: LogoMap; own: boolean }) {
  const { days, events, lanes } = data.world;
  const start = `${data.year}-01-01`;
  // The playhead ends at the close of the last day counted.
  const end = Math.min(days, daysFrom(start, data.asOf) + 1);
  const who = data.name ?? data.handle;
  const firstName = who.split(" ")[0] || who;
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");

  const at = useMemo(() => events.map((event) => daysFrom(start, event.day) + 0.5), [events, start]);

  const track = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  useEffect(() => {
    const element = track.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth((now) => (Math.abs(now - entry.contentRect.width) < 1 ? now : entry.contentRect.width));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const tiers = useMemo(() => stackPins(at, Math.max(2, PIN_ROOM / (width / days))), [at, width, days]);
  const tierCount = Math.max(1, ...tiers.map((tier) => tier + 1));

  const [head, setHead] = useState(0);
  const [focus, setFocus] = useState(-1);
  const [run, setRun] = useState(0);
  const [playing, setPlaying] = useState(true);
  const playingRef = useRef(true);
  const frame = useRef(0);

  const latest = useCallback(
    (position: number) => {
      let found = -1;
      at.forEach((day, index) => {
        if (day <= position) found = index;
      });
      return found;
    },
    [at],
  );

  const settle = useCallback(() => {
    cancelAnimationFrame(frame.current);
    playingRef.current = false;
    setPlaying(false);
    setHead(end);
    setFocus(latest(end));
  }, [end, latest]);

  useEffect(() => {
    if (reducedMotion()) {
      settle();
      return;
    }
    // The route: across the year to each launch the person picked up, a beat
    // there, then on to the end.
    const stops = [...new Set(at.filter((day, index) => events[index]!.yours && day < end))];
    const legs: { from: number; to: number; begin: number; move: number }[] = [];
    let position = 0;
    let clock = 500;
    for (const stop of [...stops, end]) {
      const move = (stop - position) / WORLD_PACE;
      legs.push({ from: position, to: stop, begin: clock, move });
      clock += move + (stop === end ? 0 : WORLD_HOLD_MS);
      position = stop;
    }

    playingRef.current = true;
    setPlaying(true);
    setHead(0);
    setFocus(-1);
    const began = performance.now();
    const tick = (now: number) => {
      const elapsed = now - began;
      if (elapsed >= clock) {
        settle();
        return;
      }
      let spot = end;
      for (const leg of legs) {
        if (elapsed < leg.begin) {
          spot = leg.from;
          break;
        }
        if (elapsed < leg.begin + leg.move) {
          spot = leg.from + (leg.to - leg.from) * ((elapsed - leg.begin) / leg.move);
          break;
        }
        spot = leg.to;
      }
      setHead(spot);
      setFocus(latest(spot));
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [run, at, events, end, latest, settle]);

  // While it plays, the first press finishes it rather than moving on.
  useGate(() => {
    if (!playingRef.current) return false;
    settle();
    return true;
  });

  const scrub = (clientX: number) => {
    const box = track.current?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    const position = Math.min(end, Math.max(0, ((clientX - box.left) / box.width) * days));
    setHead(position);
    let nearest = -1;
    let gap = Infinity;
    at.forEach((day, index) => {
      if (Math.abs(day - position) < gap) {
        gap = Math.abs(day - position);
        nearest = index;
      }
    });
    if (nearest >= 0) setFocus(nearest);
  };

  const show = (index: number) => {
    if (playingRef.current) settle();
    setFocus(index);
    setHead(Math.min(end, at[index]!));
  };

  const ridges = useMemo((): (Ridge | null)[] => {
    const xOf = (day: number) => (Math.min(Math.max(day, 0), days) / days) * width;
    const shapes = lanes.map((lane) => {
      const weeks = lane.weeks.map((tokens, week) => (week * 7 < end ? tokens : 0));
      const first = weeks.findIndex((tokens) => tokens > 0);
      if (first < 0) return null;
      let last = first;
      weeks.forEach((tokens, week) => {
        if (tokens > 0) last = week;
      });
      // A light blur of a week either side, inside the weeks it was used, so
      // the ridge reads as a shape rather than as noise.
      const level = weeks.map((tokens, week) => {
        if (week < first || week > last) return 0;
        const before = week > first ? weeks[week - 1]! : tokens;
        const after = week < last ? weeks[week + 1]! : tokens;
        return (before + 2 * tokens + after) / 4;
      });
      return { first, last, level, peak: Math.max(...level) };
    });
    const top = Math.max(1, ...shapes.map((shape) => shape?.peak ?? 0));

    return lanes.map((lane, index) => {
      const shape = shapes[index];
      if (!shape || shape.peak <= 0) return null;
      const { first, last, level, peak } = shape;
      // Every ridge fills most of its row, and the busiest models reach the top of it.
      const reach = RIDGE_FLOOR + (1 - RIDGE_FLOOR) * Math.sqrt(peak / top);
      const y = (tokens: number) => 100 - 100 * reach * Math.sqrt(tokens / peak);
      const startX = xOf(Math.max(0, daysFrom(start, lane.first)));
      const points: [number, number][] = [[startX, 100]];
      for (let week = first; week <= last; week++) {
        const previous = points[points.length - 1]![0];
        if (previous >= xOf(end) - 0.5) break;
        // The first week rises over a few days at least, so a model taken up at full tilt still curves up.
        const step = points.length === 1 ? Math.max(1.5, xOf(3)) : 1.5;
        points.push([Math.max(xOf(Math.min(week * 7 + 3.5, end)), previous + step), y(level[week]!)]);
      }
      const live = (last + 1) * 7 >= end;
      const tail = points[points.length - 1]!;
      if (live) {
        if (xOf(end) > tail[0] + 0.5) points.push([xOf(end), tail[1]]);
      } else {
        points.push([Math.max(xOf(Math.min((last + 1) * 7 + 3.5, end)), tail[0] + 1.5), 100]);
      }
      const line = monotone(points);
      const close = points[points.length - 1]!;
      return {
        line,
        area: `${line}L${fix(close[0])},100L${fix(startX)},100Z`,
        startX,
        endX: close[0],
        endY: close[1],
        live,
        launchX: lane.launch >= 0 ? xOf(at[lane.launch]!) : null,
      };
    });
  }, [lanes, width, days, end, start, at]);

  const x = (day: number) => `${(day / days) * 100}%`;
  const colorOf = (provider: string) => (PROVIDERS[provider] ?? PROVIDERS.other!).color;
  // The day chip rides the playhead but stays inside the chart.
  const chipX = Math.min(width - 30, Math.max(30, (head / days) * width));
  const headDay = dayAfter(start, Math.max(0, Math.min(Math.floor(head), end - 1)));

  const event: WorldEvent | null = focus >= 0 ? events[focus]! : null;

  const statFor = (item: WorldEvent): Stat => {
    if (item.yours) {
      const { pickup, first, model } = item.yours;
      const lane = lanes.find((row) => row.model === model);
      const color = lane ? colorOf(lane.provider) : (PROVIDERS[item.lab]?.color ?? null);
      const label = own ? "You picked it up" : `${firstName} picked it up`;
      if (pickup < 0) return { label, figure: "Early", sub: `first session ${shortDay(first)}`, color };
      if (pickup === 0) return { label, figure: "Same day", sub: `first session ${shortDay(first)}`, color };
      return { label, figure: `${pickup} ${plural(pickup, "day")}`, sub: `later, on ${shortDay(first)}`, color };
    }
    const label = own ? "Your week" : `${firstName}'s week`;
    if (!data.firstDay || item.day < data.firstDay) {
      return {
        label,
        figure: "Not yet",
        sub: data.firstDay ? `${own ? "your" : "their"} year began ${shortDay(data.firstDay)}` : "no sessions yet",
        color: null,
      };
    }
    const week = data.weeks[Math.floor(daysFrom(start, item.day) / 7)];
    if (!week || week.tokens === 0) return { label, figure: "Quiet", sub: "no sessions that week", color: null };
    const goTo = week.goTo ? data.models.find((model) => model.model === week.goTo) : undefined;
    return {
      label,
      figure: compact(week.tokens),
      sub: goTo ? `tokens, mostly ${goTo.label}` : "tokens",
      color: goTo ? colorOf(goTo.provider) : null,
    };
  };
  const stat = event ? statFor(event) : null;

  return (
    <div
      className="card wo"
      style={
        {
          "--tiers": tierCount,
          "--lanes": lanes.length,
        } as CSSProperties
      }
    >
      <div className="wo-controls">
        <span className="wo-hint">
          <span className="for-mouse">Hover the year to look back</span>
          <span className="for-touch">Drag along the year to look back</span>
        </span>
        <button
          type="button"
          className={`link-btn${playing ? " is-quiet" : ""}`}
          onClick={() => setRun((value) => value + 1)}
        >
          <Icon name="replay" size={14} /> Replay
        </button>
      </div>

      <div className="wo-tick" aria-live="polite">
        {event ? (
          <div key={focus} className="wo-tick-in">
            <p className="wo-when">
              <span className="wo-date">{shortDay(event.day)}</span>
              <span
                className={`wo-kind is-${event.kind}`}
                style={{ "--c": event.yours ? (stat?.color ?? NEUTRAL) : NEUTRAL } as CSSProperties}
              >
                <i />
                {KIND_LABEL[event.kind]}
              </span>
            </p>
            <div className="wo-what">
              <span className="wo-mark">
                {event.lab !== "other" ? <ProviderLogo id={event.lab} size={20} /> : <Icon name="spark" size={20} />}
              </span>
              <div className="wo-copy">
                <h2>{event.title}</h2>
                <p className="wo-note">
                  {event.note}{" "}
                  <a href={event.source} target="_blank" rel="noopener noreferrer" className="wo-source">
                    Source
                    <Icon name="external" size={11} />
                  </a>
                </p>
              </div>
            </div>
            {stat ? (
              <div className={`wo-stat${event.yours ? " is-yours" : ""}`} style={{ "--c": stat.color ?? "var(--w-dim)" } as CSSProperties}>
                <span className="wo-stat-label">
                  <i />
                  {stat.label}
                </span>
                <strong>{stat.figure}</strong>
                <span className="wo-stat-sub">{stat.sub}</span>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="wo-tick-in is-empty">
            <p className="wo-when">
              <span className="wo-date">{shortDay(start)}</span>
            </p>
            <div className="wo-what">
              <div className="wo-copy">
                <h2>{data.year} begins.</h2>
                <p className="wo-note">Launches light up as the year plays.</p>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="wo-chart">
        <div className="wo-labels">
          <span className="wo-label-rail">In AI</span>
          {lanes.map((lane, index) => {
            const launch = lane.launch >= 0 ? events[lane.launch]! : null;
            const pickup = launch ? daysFrom(launch.day, lane.first) : null;
            const content = (
              <>
                <span className="plogo" style={{ color: colorOf(lane.provider) }}>
                  <ModelLogo model={lane.model} logoMap={logoMap} size={14} />
                </span>
                <span className="wo-label-name">{lane.label}</span>
                {pickup !== null ? <em>{pickup < 0 ? "early" : `+${pickup}d`}</em> : null}
              </>
            );
            const style = { "--i": index, "--c": colorOf(lane.provider) } as CSSProperties;
            const className = `wo-label${launch && lane.launch === focus ? " is-focus" : ""}`;
            return launch ? (
              <button
                key={lane.model}
                type="button"
                className={className}
                style={style}
                onClick={() => show(lane.launch)}
                title={`${launch.title} came out ${shortDay(launch.day)}`}
              >
                {content}
              </button>
            ) : (
              <span key={lane.model} className={className} style={style}>
                {content}
              </span>
            );
          })}
        </div>

        <div
          ref={track}
          className={`wo-track${playing ? " is-playing" : ""}`}
          style={{ "--head": x(head) } as CSSProperties}
          onPointerMove={(pointer) => {
            if (!playingRef.current && pointer.pointerType === "mouse") scrub(pointer.clientX);
          }}
          onPointerDown={(pointer) => {
            if (playingRef.current) settle();
            if (pointer.pointerType !== "mouse") pointer.currentTarget.setPointerCapture(pointer.pointerId);
            scrub(pointer.clientX);
          }}
          onPointerUp={(pointer) => {
            if (pointer.pointerType !== "mouse") setHead(end);
          }}
          onPointerLeave={(pointer) => {
            if (!playingRef.current && pointer.pointerType === "mouse") setHead(end);
          }}
          onPointerCancel={() => setHead(end)}
          onTouchStart={(touch) => touch.stopPropagation()}
          onTouchEnd={(touch) => touch.stopPropagation()}
        >
          <div className="wo-months" aria-hidden="true">
            {MONTH_SHORT.map((name, month) => {
              const day = daysFrom(start, `${data.year}-${String(month + 1).padStart(2, "0")}-01`);
              // A month name the day chip is passing over steps aside for it.
              const under = Math.abs((day / days) * width + 14 - chipX) < 50;
              return (
                <span key={name} className={under ? "is-under" : undefined} style={{ left: x(day) }}>
                  <b>{upperFirst(name)}</b>
                </span>
              );
            })}
          </div>

          <div className="wo-lanes is-ghost" aria-hidden="true">
            {lanes.map((lane, index) => (
              <svg
                key={lane.model}
                className="wo-ridge"
                style={{ "--i": index, "--c": colorOf(lane.provider) } as CSSProperties}
                viewBox={`0 0 ${fix(width)} 100`}
                preserveAspectRatio="none"
              >
                <line x1="0" y1="100" x2={fix(width)} y2="100" className="wo-base" />
                {ridges[index] ? <path d={ridges[index]!.line} className="wo-shadow" /> : null}
              </svg>
            ))}
          </div>

          <div className="wo-lanes is-lit" aria-hidden="true">
            {lanes.map((lane, index) => {
              const ridge = ridges[index];
              if (!ridge) return null;
              const color = colorOf(lane.provider);
              const fill = `${uid}-fill-${index}`;
              return (
                <div
                  key={lane.model}
                  className={`wo-ridge${lane.launch >= 0 && lane.launch === focus ? " is-focus" : ""}`}
                  style={{ "--i": index, "--c": color } as CSSProperties}
                >
                  <svg viewBox={`0 0 ${fix(width)} 100`} preserveAspectRatio="none">
                    <defs>
                      <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stopColor={color} stopOpacity="0.32" />
                        <stop offset="1" stopColor={color} stopOpacity="0.02" />
                      </linearGradient>
                    </defs>
                    <path d={ridge.area} fill={`url(#${fill})`} />
                    <path d={ridge.line} className="wo-line" />
                  </svg>
                  {ridge.launchX !== null && ridge.startX - ridge.launchX > 4 ? (
                    <span className="wo-wait" style={{ left: ridge.launchX, width: ridge.startX - ridge.launchX }} />
                  ) : null}
                  {ridge.live ? <span className="wo-end" style={{ left: ridge.endX, top: `${ridge.endY}%` }} /> : null}
                </div>
              );
            })}
          </div>

          {lanes.map((lane, index) =>
            lane.launch >= 0 ? (
              <span
                key={lane.model}
                className={`wo-link${at[lane.launch]! <= head ? " is-on" : ""}${lane.launch === focus ? " is-focus" : ""}`}
                style={{ left: x(at[lane.launch]!), "--i": index, "--c": colorOf(lane.provider) } as CSSProperties}
                aria-hidden="true"
              />
            ) : null,
          )}

          <div className="wo-rail">
            {events.map((item, index) => {
              const color = item.yours ? (PROVIDERS[item.lab]?.color ?? NEUTRAL) : NEUTRAL;
              return (
                <button
                  key={`${item.day}-${item.title}`}
                  type="button"
                  className={[
                    "wo-pin",
                    `is-${item.kind}`,
                    item.yours ? "is-yours" : "",
                    at[index]! <= head ? "is-on" : "",
                    index === focus ? "is-focus" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  style={{ left: x(at[index]!), "--t": tiers[index], "--c": color } as CSSProperties}
                  onClick={() => show(index)}
                  onFocus={() => show(index)}
                  aria-label={`${shortDay(item.day)}: ${item.title}`}
                />
              );
            })}
          </div>

          <div className="wo-head" aria-hidden="true" />
          <span className="wo-chip" style={{ left: chipX }} aria-hidden="true">
            {shortDay(headDay)}
          </span>
        </div>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- awards */

interface Award {
  key: string;
  label: string;
  icon: IconName;
  tint: string;
  badge?: string;
  name: ReactNode;
  sub: string;
  figure: string;
  desc: string;
  runners: { name: string; note: string; ratio: number }[];
  alone: string;
}

/**
 * Four standouts, as cards: the most used model, the best value per token,
 * the peak day and the favourite tool. Each card has its colour, a dithered
 * corner in it, one big figure, and the next two below it with bars.
 */
export function Awards({ data, logoMap, own }: { data: Wrapped; logoMap: LogoMap; own: boolean }) {
  const awards: Award[] = [];
  const your = own ? "your" : "their";
  const top = data.models[0];

  if (top) {
    awards.push({
      key: "used",
      label: "Most used",
      icon: "medal",
      tint: TINT.purple,
      name: (
        <>
          <ModelLogo model={top.model} logoMap={logoMap} size={20} />
          {top.label}
        </>
      ),
      sub: (PROVIDERS[top.provider] ?? PROVIDERS.other!).name,
      figure: pct(top.share),
      desc: `of ${your} model tokens, ${compact(top.tokens)} in all`,
      runners: data.models.slice(1, 3).map((model) => ({
        name: model.label,
        note: pct(model.share),
        ratio: model.share / Math.max(1e-9, top.share),
      })),
      alone: "The only model in the running",
    });
  }

  const priced = data.models
    .filter((model) => model.tokens > 0 && model.cost > 0 && model.share >= 0.02)
    .map((model) => ({ model, rate: (model.cost / model.tokens) * 1_000_000 }))
    .sort((a, b) => a.rate - b.rate);
  // With one model there's nothing to compare it against.
  const best = priced.length > 1 ? priced[0] : undefined;
  if (best) {
    awards.push({
      key: "value",
      label: "Best value",
      icon: "scale",
      tint: TINT.green,
      name: (
        <>
          <ModelLogo model={best.model.model} logoMap={logoMap} size={20} />
          {best.model.label}
        </>
      ),
      sub: (PROVIDERS[best.model.provider] ?? PROVIDERS.other!).name,
      figure: money(best.rate),
      desc: "per 1M tokens, blended across input, output and cache",
      runners: priced.slice(1, 3).map((entry) => ({
        name: entry.model.label,
        note: `${(entry.rate / best.rate).toFixed(1)}× the price`,
        ratio: best.rate / entry.rate,
      })),
      alone: "Nothing else ran enough to compare",
    });
  }

  const peak = data.topDays[0];
  if (peak) {
    const average = data.totals.cost / Math.max(1, data.totals.days);
    const times = peak.cost / Math.max(1e-9, average);
    const weekday = new Date(`${peak.day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
    awards.push({
      key: "peak",
      label: "Peak day",
      icon: "bolt",
      tint: TINT.gold,
      badge: times >= 2 ? `${times >= 10 ? Math.round(times) : times.toFixed(1)}× average` : undefined,
      name: shortDay(peak.day),
      sub: `${weekday} · ${compact(peak.tokens)} tokens`,
      figure: money(peak.cost, peak.cost >= 100 ? 0 : undefined),
      desc: `in one day, at API prices`,
      runners: data.topDays.slice(1, 3).map((day) => ({
        name: shortDay(day.day),
        note: money(day.cost, day.cost >= 100 ? 0 : undefined),
        ratio: day.cost / Math.max(1e-9, peak.cost),
      })),
      alone: "Only one day on record",
    });
  }

  const tool = data.tools[0];
  if (tool) {
    awards.push({
      key: "tool",
      label: "Favorite tool",
      icon: "terminal",
      tint: TINT.slate,
      name: (
        <>
          <ToolLogo tool={tool.tool} size={20} />
          {titleCase(tool.label)}
        </>
      ),
      sub: `${compact(tool.tokens)} tokens · ${money(tool.cost, 0)}`,
      figure: pct(tool.share),
      desc: `of ${your} tokens ran through it`,
      runners: data.tools.slice(1, 3).map((entry) => ({
        name: titleCase(entry.label),
        note: pct(entry.share),
        ratio: entry.share / Math.max(1e-9, tool.share),
      })),
      alone: "One tool, all year",
    });
  }

  return (
    <div className="awards">
      {awards.map((award, index) => (
        <article
          key={award.key}
          className="card aw rise"
          style={{ "--t": award.tint, "--d": `${index * 110}ms` } as CSSProperties}
        >
          <DitherCorner color={award.tint} seed={`${data.handle}:${award.key}`} />
          <header className="aw-head">
            <Icon name={award.icon} size={17} />
            <span>{award.label}</span>
            {award.badge ? <span className="aw-badge">{award.badge}</span> : null}
          </header>
          <h3 className="aw-name">{award.name}</h3>
          <p className="aw-sub">{award.sub}</p>
          <p className="aw-figure">{award.figure}</p>
          <p className="aw-desc">{award.desc}</p>
          <ol className="aw-runners">
            {award.runners.length > 0 ? (
              award.runners.map((runner, at) => (
                <li key={runner.name + at}>
                  <span className="aw-runner-name">
                    {at + 2}. {runner.name}
                  </span>
                  <span className="aw-runner-note">{runner.note}</span>
                  <i style={{ "--r": Math.max(0.03, Math.min(1, runner.ratio)), "--d": `${500 + index * 110 + at * 90}ms` } as CSSProperties} />
                </li>
              ))
            ) : (
              <li className="is-alone">
                <span className="aw-runner-name">{award.alone}</span>
              </li>
            )}
          </ol>
        </article>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------- days */

export function Days({ data }: { data: Wrapped }) {
  const streak = data.longestStreak;
  const elapsed = data.calendar.length;
  const leads = new Set(data.calendar.map((day) => day.lead).filter((lead) => lead >= 0));
  const legend = data.providers.filter((_, index) => leads.has(index)).slice(0, 5);

  return (
    <div className="card days">
      <PixelCalendar data={data} />
      <div className="days-foot">
        <div className="figs">
          <Figure label="active days" delay={300}>
            <Odometer text={String(data.totals.days)} delay={300} />
          </Figure>
          <Figure label={data.inProgress ? "of the year so far" : "of the year"} delay={380}>
            {pct(data.totals.days / Math.max(1, elapsed))}
          </Figure>
          {streak ? (
            <Figure label={`longest streak, ${shortDay(streak.start)} – ${shortDay(streak.end)}`} delay={460}>
              {streak.length} {plural(streak.length, "day")}
            </Figure>
          ) : null}
        </div>
        <ul className="legend">
          {legend.map((provider) => (
            <li key={provider.id}>
              <i style={{ background: provider.color }} />
              {provider.name}
            </li>
          ))}
          {streak && streak.length >= 2 ? (
            <li>
              <i className="is-ring" />
              Longest streak
            </li>
          ) : null}
        </ul>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- rhythm */

export function Rhythm({ data }: { data: Wrapped }) {
  const weekdayTokens = data.weekdays.map((day) => day.tokens);
  const monthTokens = data.months.map((month) => month.tokens);
  const topWeekday = weekdayTokens.indexOf(Math.max(...weekdayTokens));
  const topMonth = monthTokens.indexOf(Math.max(...monthTokens));
  return (
    <div className="rhythm">
      <div className="card rise" style={{ "--d": "0ms" } as CSSProperties}>
        <p className="card-title">By weekday</p>
        <PixelColumns
          values={weekdayTokens}
          labels={["M", "T", "W", "T", "F", "S", "S"]}
          highlight={topWeekday}
          color={TINT.gold}
          title={(index) => `${upperFirst(WEEKDAY_NAMES[index]!)}: ${compact(weekdayTokens[index]!)} tokens`}
        />
      </div>
      <div className="card rise" style={{ "--d": "120ms" } as CSSProperties}>
        <p className="card-title">By month</p>
        <PixelColumns
          values={monthTokens}
          labels={MONTH_SHORT.map((name) => name.charAt(0).toUpperCase())}
          highlight={topMonth}
          color={TINT.gold}
          title={(index) => `${upperFirst(MONTH_NAMES[index]!)}: ${compact(monthTokens[index]!)} tokens`}
        />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ cache */

export function Cache({ data }: { data: Wrapped }) {
  const { kinds } = data;
  const parts = [
    { key: "Cache reads", value: kinds.cacheRead, color: TINT.green },
    { key: "Cache writes", value: kinds.cacheWrite, color: "#3c6b52" },
    { key: "Input", value: kinds.input, color: "#bdbdc2" },
    { key: "Output", value: kinds.output, color: "#f4f4f2" },
  ];
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  return (
    <div className="card cache">
      <Waffle parts={parts} />
      <ul className="cache-legend">
        {parts.map((part, index) => (
          <li key={part.key} className="rise" style={{ "--d": `${500 + index * 80}ms` } as CSSProperties}>
            <i style={{ background: part.color }} />
            <span className="cache-name">{part.key}</span>
            <span className="cache-share">{pct(part.value / Math.max(1, total))}</span>
            <span className="cache-tokens">{compact(part.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ----------------------------------------------------------------- agents */

export function Agents({ data }: { data: Wrapped }) {
  const agents = data.agents!;
  const perMonth = Array.from({ length: 12 }, () => 0);
  for (const day of data.agentDays) perMonth[Number(day.day.slice(5, 7)) - 1]! += day.runs;
  const busiest = perMonth.indexOf(Math.max(...perMonth));
  return (
    <div className="card agents">
      <div className="figs">
        <Figure label="runs">
          <Odometer text={count(agents.runs)} delay={150} />
        </Figure>
        <Figure label="of agent time" delay={80}>
          {duration(agents.totalMs)}
        </Figure>
        <Figure label="longest single run" delay={160}>
          {duration(agents.longestMs)}
        </Figure>
        <Figure label={`${plural(agents.days, "day")} with agents`} delay={240}>
          {count(agents.days)}
        </Figure>
      </div>
      <PixelColumns
        values={perMonth}
        labels={MONTH_SHORT.map((name) => name.charAt(0).toUpperCase())}
        highlight={busiest}
        color={TINT.slate}
        rows={10}
        title={(index) => `${upperFirst(MONTH_NAMES[index]!)}: ${count(perMonth[index]!)} runs`}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ share */

export function ShareCard({
  data,
  logoMap,
  avatar,
  own,
  onReplay,
}: {
  data: Wrapped;
  logoMap: LogoMap;
  avatar: { style: AvatarStyle; url: string | null };
  own: boolean;
  onReplay: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const card = useRef<HTMLElement>(null);
  const path = `/${data.year}/${data.handle}`;
  const streak = data.longestStreak;
  const top = data.models[0];

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      setCopied(true);
    } catch {
      // Insecure origin or a denied permission; the address bar still works.
    }
  };

  const onMove = (event: React.PointerEvent) => {
    const element = card.current;
    if (!element || event.pointerType !== "mouse" || reducedMotion()) return;
    const rect = element.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    element.style.setProperty("--rx", `${(-y * 6).toFixed(2)}deg`);
    element.style.setProperty("--ry", `${(x * 8).toFixed(2)}deg`);
    element.style.setProperty("--gx", `${((x + 0.5) * 100).toFixed(1)}%`);
    element.style.setProperty("--gy", `${((y + 0.5) * 100).toFixed(1)}%`);
  };
  const onLeave = () => {
    card.current?.style.setProperty("--rx", "0deg");
    card.current?.style.setProperty("--ry", "0deg");
  };

  return (
    <div className="share" onPointerMove={onMove} onPointerLeave={onLeave}>
      <article ref={card} className="card share-card">
        <DitherCorner color={TINT.copper} seed={`${data.handle}:card`} cols={30} rows={8} />
        <header className="share-top">
          <Avatar handle={data.handle} size={40} style={avatar.style} url={avatar.url} />
          <div className="share-who">
            <strong>{data.name ?? data.handle}</strong>
            <span>@{data.handle}</span>
          </div>
          <span className="share-year">tokn · {data.year}</span>
        </header>

        {/* A Cursor-only year has tokens but no price: lead with what there is. */}
        <p className="share-total">
          {data.totals.cost > 0 ? money(data.totals.cost, 2) : `${compact(data.totals.tokens)} tokens`}
        </p>
        <p className="share-meta">
          {data.totals.cost > 0 ? `${compact(data.totals.tokens)} tokens · ` : null}
          {data.totals.days} {plural(data.totals.days, "day")}
          {data.totals.cost > 0 ? " · API estimate" : null}
        </p>

        {data.providers.length > 0 ? (
          <div className="share-split" aria-hidden="true">
            {data.providers.map((provider) => (
              <i key={provider.id} style={{ flexGrow: Math.max(provider.share, 0.004), background: provider.color }} />
            ))}
          </div>
        ) : null}

        <dl className="share-stats">
          {top ? (
            <div>
              <dt>Top model</dt>
              <dd>
                <ModelLogo model={top.model} logoMap={logoMap} size={15} />
                {top.label}
              </dd>
            </div>
          ) : null}
          <div>
            <dt>Longest streak</dt>
            <dd>
              {streak?.length ?? 0} {plural(streak?.length ?? 0, "day")}
            </dd>
          </div>
          {data.tools[0] ? (
            <div>
              <dt>Tool</dt>
              <dd>
                <ToolLogo tool={data.tools[0].tool} size={15} />
                {titleCase(data.tools[0].label)}
              </dd>
            </div>
          ) : null}
        </dl>

        <PixelCalendar data={data} compact />
        <p className="share-url">toknhq.com{path}</p>
      </article>

      <div className="share-actions">
        <a className="btn btn-main" href={`${path}/opengraph-image`} download={`tokn-${data.year}-${data.handle}.png`}>
          <Icon name="download" size={15} /> Download
        </a>
        <button type="button" className="btn" onClick={copy}>
          <Icon name={copied ? "check" : "link"} size={15} /> {copied ? "Copied" : "Copy link"}
        </button>
        <button type="button" className="btn" onClick={onReplay}>
          <Icon name="replay" size={15} /> Watch again
        </button>
        <Link className="btn" href={`/profile/${data.handle}`}>
          {own ? "Your profile" : "Profile"}
        </Link>
      </div>
    </div>
  );
}
