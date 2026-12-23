"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { money, shortDay } from "@/lib/format";
import { weekdayIndex, type Wrapped } from "@/lib/wrapped";
import { easeOut, reducedMotion, seeded } from "./motion";

/**
 * The pixel pictures of /2026. Everything here is drawn from squares: a day's
 * cost is a column of them, a card's corner is a dithered patch of them, the
 * year is a grid of them. Colours come from the providers (Anthropic copper,
 * OpenAI white, Google lavender, xAI grey), and each square is shaded a
 * little lighter or darker than its neighbour so a column reads as texture
 * rather than a flat bar.
 */

/* ---------------------------------------------------------------- colour */

function rgb(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** Darkening steps a square can take. Most squares take the lighter ones. */
const SHADES = [0, 0.07, 0.14, 0.24, 0.36];

function shades(hex: string): string[] {
  const [r, g, b] = rgb(hex);
  return SHADES.map((amount) => {
    const keep = 1 - amount;
    return `rgb(${Math.round(r * keep)},${Math.round(g * keep)},${Math.round(b * keep)})`;
  });
}

const pickShade = (rand: () => number) => Math.floor(Math.pow(rand(), 1.7) * SHADES.length);

/** `n` whole squares shared out in proportion to `values`, largest remainder first. */
export function allocate(values: number[], n: number): number[] {
  const total = values.reduce((sum, value) => sum + value, 0);
  if (total <= 0 || n <= 0) return values.map(() => 0);
  const exact = values.map((value) => (value / total) * n);
  const counts = exact.map(Math.floor);
  let left = n - counts.reduce((sum, value) => sum + value, 0);
  const order = exact.map((value, index) => [value - Math.floor(value), index] as const).sort((a, b) => b[0] - a[0]);
  for (const [, index] of order) {
    if (left <= 0) break;
    counts[index]!++;
    left--;
  }
  return counts;
}

/** Round axis steps: 1, 2, 2.5 or 5 of a power of ten, about four of them. */
function niceScale(peak: number): { max: number; step: number } {
  const rough = Math.max(peak, 1e-6) / 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rough)));
  const norm = rough / magnitude;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * magnitude;
  return { step, max: Math.max(step, Math.ceil(peak / step) * step) };
}

const axisMoney = (value: number) =>
  value >= 10 || value === 0 ? money(value, 0) : `$${value.toFixed(value < 1 ? 2 : 1)}`;
const upperDay = (day: string) => shortDay(day).toUpperCase();

/* ------------------------------------------------------------ segmented */

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}) {
  return (
    <div className="seg" role="tablist">
      {options.map(([key, label]) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={value === key}
          className={value === key ? "is-on" : undefined}
          onClick={() => onChange(key)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------ daily cost */

type Mode = "provider" | "total";

const AXIS_W = 54;
const AXIS_H = 28;
/** Room above the tallest column for its label. */
const TOP = 32;
/** Narrowest a column may get before days are pooled into one column. */
const MIN_PITCH = 5.5;
/** Fewest days the chart shows, so a new account doesn't get three fat bars. */
const MIN_DAYS = 60;
const TOTAL_COLOR = "#dedede";

interface Column {
  start: string;
  end: string;
  /** Average cost per day across the column's days, per provider. */
  values: number[];
  total: number;
}

/**
 * Cost per day as columns of squares, stacked by provider: the right half of
 * the year's spend card. The columns build up left to right; hovering one
 * dims the rest and says what the day was.
 */
export function DailyCost({ data, seed }: { data: Wrapped; seed: string }) {
  const [mode, setMode] = useState<Mode>("provider");
  return (
    <div className="dc">
      <div className="dc-head">
        <span className="dc-title">Daily cost</span>
        {data.providers.length > 1 ? (
          <Segmented
            value={mode}
            onChange={setMode}
            options={[
              ["provider", "By provider"],
              ["total", "Total"],
            ]}
          />
        ) : null}
      </div>
      <PixelBars data={data} mode={mode} seed={seed} />
    </div>
  );
}

function PixelBars({ data, mode, seed }: { data: Wrapped; mode: Mode; seed: string }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  const progress = useRef(0);
  const firstRun = useRef(true);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      setSize((now) =>
        now && Math.abs(now.w - width) < 1 && Math.abs(now.h - height) < 1 ? now : { w: width, h: height },
      );
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const days = useMemo(() => {
    const firstIndex = data.firstDay ? data.calendar.findIndex((day) => day.day >= data.firstDay!) : 0;
    const from = Math.max(0, Math.min(firstIndex, data.calendar.length - MIN_DAYS));
    return data.calendar.slice(from);
  }, [data]);

  const palettes = useMemo(() => data.providers.map((provider) => shades(provider.color)), [data.providers]);
  const totalPalette = useMemo(() => shades(TOTAL_COLOR), []);

  const geo = useMemo(() => {
    if (!size || days.length === 0) return null;
    const plotW = size.w - AXIS_W;
    const plotH = size.h - AXIS_H - TOP;
    if (plotW < 40 || plotH < 40) return null;

    const per = Math.max(1, Math.ceil(days.length / Math.floor(plotW / MIN_PITCH)));
    const cols: Column[] = [];
    for (let at = 0; at < days.length; at += per) {
      const slice = days.slice(at, at + per);
      const values = data.providers.map(
        (_, index) => slice.reduce((sum, day) => sum + (day.split[index] ?? 0), 0) / slice.length,
      );
      cols.push({
        start: slice[0]!.day,
        end: slice[slice.length - 1]!.day,
        values,
        total: values.reduce((sum, value) => sum + value, 0),
      });
    }

    const pitch = plotW / cols.length;
    const rows = Math.max(8, Math.floor(plotH / pitch));
    const pitchY = plotH / rows;
    const gap = pitch >= 7 ? 1.5 : 1;
    const cell = Math.max(1.5, Math.min(pitch, pitchY) - gap);
    const peakIndex = cols.reduce((best, col, index) => (col.total > cols[best]!.total ? index : best), 0);
    const { max, step } = niceScale(cols[peakIndex]!.total);

    const rand = seeded(`${seed}:${per}:${cols.length}`);
    const stacks = cols.map((col) => {
      let n = Math.min(rows, Math.round((col.total / max) * rows));
      if (n === 0 && col.total > 0) n = 1;
      const colors: number[] = [];
      allocate(col.values, n).forEach((count, provider) => {
        for (let k = 0; k < count; k++) colors.push(provider);
      });
      // Squares trade places across a boundary now and then, so two
      // providers meet in a ragged edge, the way a dithered image does.
      for (let k = 1; k < colors.length; k++) {
        if (colors[k] !== colors[k - 1] && rand() < 0.65) {
          const reach = 1 + Math.floor(rand() * 2);
          const other = Math.min(colors.length - 1, k + reach - 1);
          [colors[k - 1], colors[other]] = [colors[other]!, colors[k - 1]!];
        }
      }
      return { colors, tones: colors.map(() => pickShade(rand)) };
    });

    const ticks: number[] = [];
    for (let value = 0; value <= max + step / 2; value += step) ticks.push(value);

    return { cols, pitch, pitchY, rows, cell, gap, max, ticks, stacks, plotW, plotH, peakIndex };
  }, [size, days, data.providers, seed]);

  const draw = (t: number, highlight: number | null) => {
    const element = canvas.current;
    if (!element || !geo || !size) return;
    const ratio = window.devicePixelRatio || 1;
    if (element.width !== Math.round(size.w * ratio) || element.height !== Math.round(size.h * ratio)) {
      element.width = Math.round(size.w * ratio);
      element.height = Math.round(size.h * ratio);
    }
    const ctx = element.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);

    const bottom = TOP + geo.plotH;
    ctx.globalAlpha = 1;
    ctx.fillStyle = "rgba(255,255,255,0.075)";
    for (const value of geo.ticks) {
      const y = Math.round(bottom - (value / geo.max) * geo.plotH);
      ctx.fillRect(AXIS_W, y, geo.plotW, 1 / ratio);
    }

    const snap = (value: number) => Math.round(value * ratio) / ratio;
    const count = geo.cols.length;
    geo.stacks.forEach((stack, c) => {
      // Columns start in turn, left to right, and each climbs a square at a time.
      const local = Math.max(0, Math.min(1, (t - (c / count) * 0.55) / 0.45));
      const shown = Math.ceil(easeOut(local) * stack.colors.length);
      if (shown === 0) return;
      ctx.globalAlpha = highlight !== null && highlight !== c ? 0.25 : 1;
      const x = snap(AXIS_W + c * geo.pitch + (geo.pitch - geo.cell) / 2);
      for (let k = 0; k < shown; k++) {
        const palette = mode === "total" ? totalPalette : palettes[stack.colors[k]!]!;
        ctx.fillStyle = palette[stack.tones[k]!]!;
        const y = snap(bottom - (k + 1) * geo.pitchY + (geo.pitchY - geo.cell));
        ctx.fillRect(x, y, geo.cell, geo.cell);
      }
    });
    ctx.globalAlpha = 1;
  };

  // Build the columns: the long climb the first time, a quicker one when the
  // mode changes underneath.
  useEffect(() => {
    if (!geo) return;
    if (reducedMotion()) {
      progress.current = 1;
      draw(1, null);
      setDone(true);
      return;
    }
    const duration = firstRun.current ? 1700 : 800;
    const delay = firstRun.current ? 350 : 0;
    firstRun.current = false;
    setDone(false);
    let frame = 0;
    let start = 0;
    const tick = (now: number) => {
      if (!start) start = now;
      const t = Math.min(1, (now - start) / duration);
      progress.current = t;
      draw(t, null);
      if (t < 1) frame = requestAnimationFrame(tick);
      else setDone(true);
    };
    draw(0, null);
    const timer = window.setTimeout(() => {
      frame = requestAnimationFrame(tick);
    }, delay);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
    // `draw` reads the same inputs listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo, mode]);

  // A resize can pool the days into fewer columns than the one hovered.
  const over = geo && hover !== null && hover < geo.cols.length ? hover : null;
  useEffect(() => {
    if (done) draw(1, over);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over, done]);

  const onMove = (event: React.PointerEvent) => {
    if (!geo || !done || event.pointerType !== "mouse") return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left - AXIS_W;
    const index = Math.floor(x / geo.pitch);
    setHover(index >= 0 && index < geo.cols.length && geo.cols[index]!.total > 0 ? index : null);
  };

  const tip = geo && over !== null ? geo.cols[over]! : null;
  const tipX = geo && over !== null ? AXIS_W + (over + 0.5) * geo.pitch : 0;
  const tipTop = geo && over !== null ? TOP + geo.plotH - geo.stacks[over]!.colors.length * geo.pitchY : 0;
  const peak = geo ? geo.cols[geo.peakIndex]! : null;
  const peakX = geo ? AXIS_W + (geo.peakIndex + 0.5) * geo.pitch : 0;
  const peakTop = geo ? TOP + geo.plotH - geo.stacks[geo.peakIndex]!.colors.length * geo.pitchY : 0;
  const edge = (x: number) => (size ? (x < size.w * 0.2 ? " is-left" : x > size.w * 0.8 ? " is-right" : "") : "");
  const span = (col: Column) => (col.start === col.end ? shortDay(col.start) : `${shortDay(col.start)} – ${shortDay(col.end)}`);

  return (
    <div ref={box} className="pb" onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
      <canvas ref={canvas} className="pb-canvas" aria-hidden="true" />
      {geo ? (
        <>
          {geo.ticks.map((value) => (
            <span
              key={value}
              className="pb-y"
              style={{ top: TOP + geo.plotH - (value / geo.max) * geo.plotH, width: AXIS_W - 12 }}
            >
              {axisMoney(value)}
            </span>
          ))}
          <span className="pb-x" style={{ left: AXIS_W }}>
            {upperDay(geo.cols[0]!.start)}
          </span>
          <span className="pb-x is-mid" style={{ left: AXIS_W + geo.plotW / 2 }}>
            {upperDay(geo.cols[Math.floor(geo.cols.length / 2)]!.start)}
          </span>
          <span className="pb-x is-end" style={{ right: 0 }}>
            {upperDay(geo.cols[geo.cols.length - 1]!.end)}
          </span>
          {peak && done && over === null && peak.total > 0 ? (
            <span className={`pb-peak${edge(peakX)}`} style={{ left: peakX, top: peakTop }}>
              <strong>{money(peak.total, 0)}</strong> {span(peak)}
            </span>
          ) : null}
          {tip ? (
            <div className={`pb-tip${edge(tipX)}`} style={{ left: tipX, top: tipTop }}>
              <p className="pb-tip-day">
                {span(tip)}
                {tip.start !== tip.end ? <span> · per day</span> : null}
              </p>
              <p className="pb-tip-total">{money(tip.total)}</p>
              {mode === "provider"
                ? data.providers
                    .map((provider, index) => ({ provider, value: tip.values[index] ?? 0 }))
                    .filter((row) => row.value > 0)
                    .sort((a, b) => b.value - a.value)
                    .slice(0, 4)
                    .map(({ provider, value }) => (
                      <p key={provider.id} className="pb-tip-row">
                        <i style={{ background: provider.color }} />
                        <span>{provider.name}</span>
                        <span>{money(value)}</span>
                      </p>
                    ))
                : null}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/* --------------------------------------------------------- dither corner */

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

/**
 * A patch of squares in a card's top right corner, densest at the corner and
 * thinning out to the left and down through an ordered dither. The squares
 * fade in from the corner outwards.
 */
export function DitherCorner({
  color,
  seed,
  cols = 26,
  rows = 8,
  cell = 8,
}: {
  color: string;
  seed: string;
  cols?: number;
  rows?: number;
  cell?: number;
}) {
  const cells = useMemo(() => {
    const rand = seeded(seed);
    const out: { x: number; y: number; opacity: number; delay: number }[] = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const fromRight = (cols - 1 - col) / (cols - 1);
        const fromTop = row / (rows - 1);
        const strength = Math.pow(1 - fromRight, 1.6) * Math.pow(1 - fromTop, 1.2);
        const threshold = (BAYER[row % 4]![col % 4]! + 0.5) / 16;
        if (strength * 1.25 + (rand() - 0.5) * 0.12 <= threshold) continue;
        out.push({
          x: col * cell,
          y: row * cell,
          opacity: 0.16 + strength * 0.62 * (0.55 + rand() * 0.45),
          delay: Math.round((1 - strength) * 650 + rand() * 260),
        });
      }
    }
    return out;
  }, [seed, cols, rows, cell]);

  return (
    <svg
      className="dither"
      width={cols * cell}
      height={rows * cell}
      viewBox={`0 0 ${cols * cell} ${rows * cell}`}
      aria-hidden="true"
    >
      {cells.map((square, index) => (
        <rect
          key={index}
          x={square.x}
          y={square.y}
          width={cell - 1}
          height={cell - 1}
          fill={color}
          opacity={square.opacity}
          style={{ animationDelay: `${square.delay}ms` }}
        />
      ))}
    </svg>
  );
}

/* -------------------------------------------------------------- calendar */

const MONTH_LETTERS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * The whole year as a grid of squares, a column per week, Monday on top. A
 * square takes the colour of the provider that did most of that day's work
 * and gets brighter with its tokens. The longest streak gets a ring once the
 * grid has filled in.
 */
export function PixelCalendar({ data, compact }: { data: Wrapped; compact?: boolean }) {
  const jan1 = `${data.year}-01-01`;
  const lead = weekdayIndex(jan1);
  const length = data.year % 4 === 0 && (data.year % 100 !== 0 || data.year % 400 === 0) ? 366 : 365;
  const weeks = Math.ceil((lead + length) / 7);
  const byDay = new Map(data.calendar.map((day) => [day.day, day]));
  const max = Math.max(1, ...data.calendar.map((day) => day.tokens));
  const streak = data.longestStreak && data.longestStreak.length >= 2 ? data.longestStreak : null;

  const cells = [];
  for (let at = 0; at < lead; at++) cells.push(<i key={`pad-${at}`} className="is-pad" />);
  let streakIndex = 0;
  for (let index = 0; index < length; index++) {
    const day = addDays(jan1, index);
    const week = Math.floor((lead + index) / 7);
    const point = byDay.get(day);
    const later = day > data.asOf;
    const on = point && point.tokens > 0;
    const inStreak = on && streak && day >= streak.start && day <= streak.end;
    const level = on ? Math.max(0.28, Math.sqrt(point.tokens / max)) : 0;
    const provider = on && point.lead >= 0 ? data.providers[point.lead] : null;
    cells.push(
      <i
        key={day}
        title={on ? `${shortDay(day)}` : undefined}
        className={later ? "is-later" : on ? `is-on${inStreak ? " is-streak" : ""}` : undefined}
        style={
          {
            "--w": week,
            "--c": provider?.color ?? "#dcdcdc",
            "--o": level.toFixed(2),
            "--s": inStreak ? streakIndex++ : 0,
          } as CSSProperties
        }
      />,
    );
  }

  return (
    <div className={`cal${compact ? " is-compact" : ""}`} style={{ "--weeks": weeks } as CSSProperties}>
      {compact ? null : (
        <div className="cal-months" aria-hidden="true">
          {MONTH_LETTERS.map((month, index) => {
            const first = `${data.year}-${String(index + 1).padStart(2, "0")}-01`;
            const dayIndex = Math.round((Date.parse(`${first}T00:00:00Z`) - Date.parse(`${jan1}T00:00:00Z`)) / 86_400_000);
            return (
              <span key={month} style={{ gridColumnStart: Math.floor((lead + dayIndex) / 7) + 1 }}>
                {month}
              </span>
            );
          })}
        </div>
      )}
      <div className="cal-grid" aria-hidden="true">
        {cells}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------- pixel columns */

/** A small column chart made of squares, one column lit. */
export function PixelColumns({
  values,
  labels,
  highlight,
  color,
  rows = 12,
  title,
}: {
  values: number[];
  labels: string[];
  highlight: number;
  color: string;
  rows?: number;
  title: (index: number) => string;
}) {
  const max = Math.max(1e-9, ...values);
  return (
    <div className="pc" style={{ "--cols": values.length, "--hi": color } as CSSProperties}>
      {values.map((value, col) => {
        const n = value > 0 ? Math.max(1, Math.round((value / max) * rows)) : 0;
        return (
          <div key={col} className={`pc-col${col === highlight ? " is-hi" : ""}`} title={title(col)}>
            <div className="pc-cells">
              {Array.from({ length: rows }, (_, row) => (
                <i
                  key={row}
                  className={row < n ? "is-on" : undefined}
                  style={{ "--r": row, "--c": col } as CSSProperties}
                />
              ))}
            </div>
            <span className="pc-label">{labels[col]}</span>
          </div>
        );
      })}
    </div>
  );
}

/* ----------------------------------------------------------------- waffle */

/** A hundred-and-something squares split by share, filled in on a diagonal. */
export function Waffle({
  parts,
  cols = 25,
  rows = 8,
}: {
  parts: { key: string; value: number; color: string }[];
  cols?: number;
  rows?: number;
}) {
  const counts = allocate(
    parts.map((part) => part.value),
    cols * rows,
  );
  // A part that exists gets at least one square, taken from the biggest.
  parts.forEach((part, index) => {
    if (part.value > 0 && counts[index] === 0) {
      const biggest = counts.indexOf(Math.max(...counts));
      counts[biggest]!--;
      counts[index] = 1;
    }
  });
  const colors: string[] = [];
  counts.forEach((count, index) => {
    for (let k = 0; k < count; k++) colors.push(parts[index]!.color);
  });
  return (
    <div className="wf" style={{ "--cols": cols } as CSSProperties} aria-hidden="true">
      {colors.map((color, index) => {
        const row = index % rows;
        const col = Math.floor(index / rows);
        return <i key={index} style={{ "--c": color, "--d": row + col, gridRow: row + 1, gridColumn: col + 1 } as CSSProperties} />;
      })}
    </div>
  );
}

/* ------------------------------------------------------------ pixel year */

const GLYPHS: Record<string, string[]> = {
  "0": [".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."],
  "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
  "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
  "3": ["####.", "....#", "....#", ".###.", "....#", "....#", "####."],
  "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  "6": ["..##.", ".#...", "#....", "####.", "#...#", "#...#", ".###."],
  "7": ["#####", "....#", "...#.", "..#..", ".#...", ".#...", ".#..."],
  "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  "9": [".###.", "#...#", "#...#", ".####", "....#", "...#.", ".##.."],
};

/**
 * The year in a 5×7 pixel face. Each lit square takes a provider's colour,
 * picked in proportion to what that provider cost, so the number is painted
 * in the person's own mix. Squares arrive in a random order.
 */
export function PixelYear({
  year,
  mix,
  seed,
}: {
  year: number;
  /** Colours and how much of the number each should paint. */
  mix: { color: string; share: number }[];
  seed: string;
}) {
  const text = String(year);
  const width = text.length * 6 - 1;
  const cells = useMemo(() => {
    const rand = seeded(seed);
    const weights = mix.length > 0 ? mix.map((part) => Math.max(part.share, 0.02)) : [1];
    const colors = mix.length > 0 ? mix.map((part) => part.color) : ["#ececec"];
    const sum = weights.reduce((total, value) => total + value, 0);
    const pick = () => {
      let roll = rand() * sum;
      for (let index = 0; index < weights.length; index++) {
        roll -= weights[index]!;
        if (roll <= 0) return colors[index]!;
      }
      return colors[colors.length - 1]!;
    };
    const out: { on: boolean; color: string; tone: number; delay: number }[] = [];
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < width; col++) {
        const glyph = GLYPHS[text[Math.floor(col / 6)] ?? ""];
        const inGlyph = col % 6;
        const on = inGlyph < 5 && glyph?.[row]?.[inGlyph] === "#";
        out.push({ on, color: on ? pick() : "", tone: 0.72 + rand() * 0.28, delay: Math.round(rand() * 1100) });
      }
    }
    return out;
  }, [mix, seed, text, width]);

  return (
    <div className="py" style={{ "--cols": width } as CSSProperties} aria-label={text} role="img">
      {cells.map((cell, index) => (
        <i
          key={index}
          className={cell.on ? "is-on" : undefined}
          style={cell.on ? ({ "--c": cell.color, "--o": cell.tone.toFixed(2), "--d": `${cell.delay}ms` } as CSSProperties) : undefined}
        />
      ))}
    </div>
  );
}
