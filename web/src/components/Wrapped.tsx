"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { compact, count, duration, money, shortDay } from "@/lib/format";
import type { LogoMap } from "@/lib/logos";
import type { AvatarStyle } from "@/lib/prefs";
import { MONTH_NAMES, WEEKDAY_NAMES, type Wrapped as WrappedData } from "@/lib/wrapped";
import { GateContext, reducedMotion, Words } from "@/components/wrapped/motion";
import {
  Agents,
  Awards,
  Cache,
  Cover,
  Days,
  Guess,
  Icon,
  ModelRace,
  Rhythm,
  ShareCard,
  Spend,
  TINT,
  World,
  pct,
  plural,
  type IconName,
} from "@/components/wrapped/scenes";

/**
 * toknhq.com/2026: a year told one screen at a time, in the look of the
 * usage dashboard. Each step has a small coloured label, a headline that
 * rises in a word at a time, and one picture of the numbers.
 *
 * Patterns borrowed from the year-in-review pages people already know: a
 * story bar across the top (Spotify, Instagram), guess before the answer
 * (Spotify, Ente Rewind), a month-by-month race (Spotify's artist sprint), a
 * year grid (Cursor's 2025 page, GitHub), and a card to keep at the end.
 *
 * Space, return, an arrow, the wheel, a swipe or a tap moves on; a tap on
 * the left edge goes back. Reduced motion shows every step in its end state.
 */

interface Step {
  key: string;
  eyebrow: string;
  icon: IconName;
  tint: string;
  title: string;
  sub?: string;
  /** The picture is wide: the stage gives it the full width. */
  wide?: boolean;
  body: ReactNode;
}

const LEAVE_MS = 240;
const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function Wrapped({
  data,
  own,
  logoMap,
  avatar,
}: {
  data: WrappedData;
  own: boolean;
  logoMap: LogoMap;
  avatar: { style: AvatarStyle; url: string | null };
}) {
  const [index, setIndex] = useState(0);
  const [leaving, setLeaving] = useState(false);
  // Bumped by "watch again", so the first step plays again even at index 0.
  const [round, setRound] = useState(0);
  const target = useRef(0);
  const gate = useRef<(() => boolean) | null>(null);
  const setGate = useCallback((next: (() => boolean) | null) => {
    gate.current = next;
  }, []);

  const moveTo = useCallback((next: number, replay = false) => {
    target.current = next;
    if (reducedMotion()) {
      setIndex(next);
      if (replay) setRound((value) => value + 1);
      return;
    }
    setLeaving(true);
    window.setTimeout(() => {
      setIndex(target.current);
      if (replay) setRound((value) => value + 1);
      setLeaving(false);
    }, LEAVE_MS);
  }, []);

  const restart = useCallback(() => moveTo(0, true), [moveTo]);

  const steps = useMemo(() => buildSteps(data, own, logoMap, avatar, restart, () => moveTo(1)), [
    data,
    own,
    logoMap,
    avatar,
    restart,
    moveTo,
  ]);
  const last = steps.length - 1;

  // A step leaves before the next arrives. Presses during the hand-over queue
  // up rather than being lost, so holding the arrow still skips ahead. A step
  // with a reveal gets the first "next" for itself.
  const go = useCallback(
    (by: number) => {
      if (by > 0 && gate.current?.()) return;
      const next = Math.min(last, Math.max(0, target.current + by));
      if (next === target.current) return;
      moveTo(next);
    },
    [last, moveTo],
  );

  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before;
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const element = event.target instanceof Element ? event.target : null;
      if (element?.closest("input, textarea, select, [contenteditable]")) return;
      const onControl = element?.closest("a, button");
      if (["ArrowDown", "ArrowRight", "PageDown", "j"].includes(event.key) || (!onControl && (event.key === " " || event.key === "Enter"))) {
        event.preventDefault();
        go(1);
      } else if (["ArrowUp", "ArrowLeft", "PageUp", "k"].includes(event.key)) {
        event.preventDefault();
        go(-1);
      } else if (event.key === "Home") {
        go(-last);
      } else if (event.key === "End") {
        go(last);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, last]);

  // A step can be taller than a phone. Its own scroll comes first; the wheel
  // or a swipe only changes step at the edge.
  const stage = useRef<HTMLElement>(null);
  const canScroll = (down: boolean) => {
    const element = stage.current;
    if (!element) return false;
    return down ? element.scrollTop + element.clientHeight < element.scrollHeight - 2 : element.scrollTop > 2;
  };
  useEffect(() => {
    stage.current?.scrollTo(0, 0);
  }, [index]);

  // One wheel gesture is one step; a trackpad keeps firing after the fingers
  // lift, so a gesture only ends after a pause.
  const wheel = useRef({ last: 0, total: 0, locked: false });
  const onWheel = (event: React.WheelEvent) => {
    // A trackpad pinch arrives as ctrl + wheel: that is a zoom, not a step.
    if (event.ctrlKey) return;
    const state = wheel.current;
    const now = performance.now();
    const gap = now - state.last;
    state.last = now;
    if (canScroll(event.deltaY > 0)) {
      state.total = 0;
      state.locked = true;
      return;
    }
    if (state.locked && gap < 320) return;
    state.locked = false;
    state.total += event.deltaY;
    if (Math.abs(state.total) > 36) {
      go(state.total > 0 ? 1 : -1);
      state.total = 0;
      state.locked = true;
    }
  };

  const touch = useRef<{ x: number; y: number; down: boolean; up: boolean } | null>(null);
  const onTouchStart = (event: React.TouchEvent) => {
    // A second finger makes it a pinch, which must not end as a swipe.
    const point = event.touches.length === 1 ? event.touches[0] : undefined;
    touch.current = point ? { x: point.clientX, y: point.clientY, down: canScroll(true), up: canScroll(false) } : null;
  };
  const onTouchEnd = (event: React.TouchEvent) => {
    const start = touch.current;
    const point = event.changedTouches[0];
    touch.current = null;
    if (!start || !point) return;
    const dx = point.clientX - start.x;
    const dy = point.clientY - start.y;
    const vertical = Math.abs(dy) > Math.abs(dx);
    const distance = vertical ? dy : dx;
    if (Math.abs(distance) <= 40) return;
    if (vertical && (distance < 0 ? start.down : start.up)) return;
    go(distance < 0 ? 1 : -1);
  };

  // Like a story: a tap moves on, a tap on the left edge goes back.
  const onClick = (event: React.MouseEvent) => {
    if ((event.target as Element).closest("a, button, .pb, .share-card, .wo-track")) return;
    if (window.getSelection()?.toString()) return;
    if (event.clientX < window.innerWidth * 0.18) go(-1);
    else if (index < last) go(1);
  };

  const step = steps[index]!;

  return (
    <div className="wr" onWheel={onWheel} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <header className="wr-top">
        <div className="wr-progress" aria-hidden="true">
          {steps.map((item, at) => (
            <span key={item.key} className={at < index ? "is-done" : at === index ? "is-now" : undefined} />
          ))}
        </div>
        <nav className="wr-nav">
          <Link href="/" className="wr-mark">
            tokn
          </Link>
          <span className="wr-badge">{data.year} wrapped</span>
          <span className="wr-spacer" />
          <Link href={own ? "/account" : `/profile/${data.handle}`} className="wr-close" aria-label="Close">
            <Icon name="cross" size={16} />
          </Link>
        </nav>
      </header>

      <main
        ref={stage}
        className={`wr-stage${leaving ? " is-leaving" : ""}`}
        onClick={onClick}
        aria-live="polite"
      >
        <GateContext.Provider value={setGate}>
          <section
            key={`${round}-${step.key}`}
            className={`wr-step${step.wide ? " is-wide" : ""}${step.key === "cover" ? " is-cover" : ""}`}
            style={{ "--tint": step.tint } as CSSProperties}
          >
            <header className="wr-head">
              <p className="wr-eyebrow rise">
                <Icon name={step.icon} size={16} />
                <span>{step.eyebrow}</span>
              </p>
              <h1 className="wr-title">
                <Words text={step.title} delay={60} />
              </h1>
              {step.sub ? (
                <p className="wr-sub rise" style={{ "--d": "260ms" } as CSSProperties}>
                  {step.sub}
                </p>
              ) : null}
            </header>
            <div className="wr-body">{step.body}</div>
          </section>
        </GateContext.Provider>
      </main>

      <footer className="wr-bottom">
        <div className="wr-arrows">
          <button type="button" className="wr-round" onClick={() => go(-1)} disabled={index === 0} aria-label="Previous">
            <Chevron left />
          </button>
          <button type="button" className="wr-round" onClick={() => go(1)} disabled={index === last} aria-label="Next">
            <Chevron />
          </button>
        </div>
        <p className="wr-hint" aria-hidden="true">
          {index < last ? (
            <>
              <kbd>Space</kbd> or <kbd>→</kbd> to continue
            </>
          ) : null}
        </p>
        <p className="wr-count">
          {String(index + 1).padStart(2, "0")} / {String(steps.length).padStart(2, "0")}
        </p>
      </footer>
    </div>
  );
}

function Chevron({ left }: { left?: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d={left ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/* ------------------------------------------------------------- the steps */

function buildSteps(
  data: WrappedData,
  own: boolean,
  logoMap: LogoMap,
  avatar: { style: AvatarStyle; url: string | null },
  restart: () => void,
  start: () => void,
): Step[] {
  const who = data.name ?? data.handle;
  const first = data.name?.split(" ")[0] ?? data.handle;
  const You = own ? "You" : who;
  const your = own ? "your" : `${who}'s`;
  const Your = own ? "Your" : `${who}'s`;
  const { totals } = data;

  if (totals.days === 0) {
    return [
      {
        key: "empty",
        eyebrow: `${data.year} wrapped`,
        icon: "gift",
        tint: TINT.white,
        title: own ? `Nothing logged in ${data.year} yet.` : `${who} hasn't logged anything in ${data.year} yet.`,
        sub: own ? "Connect the CLI and your year fills in from the session logs already on your machine." : undefined,
        body: (
          <div className="share-actions">
            {own ? (
              <Link className="btn btn-main" href="/link">
                Connect the CLI
              </Link>
            ) : null}
            <Link className="btn" href="/">
              The board
            </Link>
          </div>
        ),
      },
    ];
  }

  const steps: Step[] = [];
  const named = data.models.length;
  const top = data.models[0];
  const tools = data.tools.length;

  steps.push({
    key: "cover",
    eyebrow: `tokn · ${data.year} wrapped`,
    icon: "gift",
    tint: TINT.white,
    title: own
      ? data.inProgress
        ? `${first}, here's your ${data.year} so far.`
        : `${first}, here's your ${data.year}.`
      : `This is ${who}'s ${data.year}.`,
    sub: [
      `${compact(totals.tokens)} tokens`,
      named > 0 ? `${named} ${plural(named, "model")}` : null,
      tools > 0 ? `${tools} ${plural(tools, "tool")}` : null,
      `${totals.days} ${plural(totals.days, "day")}`,
    ]
      .filter(Boolean)
      .join(" · "),
    body: <Cover data={data} onStart={start} />,
  });

  steps.push({
    key: "tokens",
    eyebrow: "Tokens",
    icon: "tokens",
    tint: TINT.purple,
    title: own ? "Agents run on tokens. How many did you go through?" : `Agents run on tokens. How many did ${who} go through?`,
    body: <Guess data={data} own={own} />,
  });

  const lab = data.providers[0];
  // Cursor reports tokens and no price, so a Cursor-only year has nothing to show here.
  if (totals.cost > 0) {
    steps.push({
      key: "spend",
      eyebrow: "API estimate",
      icon: "dollar",
      tint: TINT.copper,
      title: `At API prices, that's ${money(totals.cost, 0)}.`,
      sub:
        data.providers.length > 1
          ? `Spread across ${data.providers.length} providers. ${lab!.name} took the biggest share, ${pct(lab!.share)}.`
          : lab
            ? `All of it with ${lab.name}.`
            : undefined,
      wide: true,
      body: <Spend data={data} />,
    });
  }

  if (data.race.rows.length > 1 && data.race.months > 1) {
    steps.push({
      key: "race",
      eyebrow: "Models",
      icon: "race",
      tint: TINT.purple,
      title: `${You} tried ${named} ${plural(named, "model")}.`,
      sub:
        data.goToChanges > 0
          ? `The go-to changed ${data.goToChanges} ${plural(data.goToChanges, "time")}. Here's how they stacked up, month by month.`
          : `${top!.label} led from start to finish. Here's how the rest stacked up.`,
      body: <ModelRace data={data} logoMap={logoMap} />,
    });
  }

  // The year in AI against this one: only with a few things to show and a
  // model to set them against.
  const world = data.world;
  if (world.events.length >= 3 && world.lanes.length > 0) {
    const launches = world.events.filter((event) => event.kind === "model");
    const tried = launches.filter((event) => event.yours);
    // Worth leading with only when it was quick: a newcomer's first model
    // months after its launch says nothing about them.
    const quickest = tried
      .filter((event) => event.yours!.pickup >= 0 && event.yours!.pickup <= 14)
      .sort((a, b) => a.yours!.pickup - b.yours!.pickup)[0]?.yours;
    const after = !quickest
      ? null
      : quickest.pickup === 0
        ? "the day it came out"
        : quickest.pickup === 1
          ? "a day after it came out"
          : `${quickest.pickup} days after it came out`;
    steps.push({
      key: "world",
      eyebrow: "Meanwhile",
      icon: "globe",
      tint: TINT.sky,
      title: own ? "While you were building, the AI world kept shipping." : `While ${who} was building, the AI world kept shipping.`,
      sub: quickest
        ? `${You} ${own ? "were" : "was"} on ${quickest.label} ${after}, and tried ${tried.length} of the year's ${launches.length} big launches.`
        : tried.length > 0
          ? `${You} tried ${tried.length} of the year's ${launches.length} big launches.`
          : `${launches.length} big launches, and how ${your} year lined up with them.`,
      wide: true,
      body: <World data={data} logoMap={logoMap} own={own} />,
    });
  }

  if (top) {
    steps.push({
      key: "awards",
      eyebrow: `Best of ${data.year}`,
      icon: "medal",
      tint: TINT.gold,
      title: own ? "Your standouts." : `${who}'s standouts.`,
      sub: [
        `${named} ${plural(named, "model")} scored`,
        `${totals.days} active ${plural(totals.days, "day")}`,
        "priced at API rates",
      ].join(" · "),
      wide: true,
      body: <Awards data={data} logoMap={logoMap} own={own} />,
    });
  }

  const streak = data.longestStreak;
  steps.push({
    key: "days",
    eyebrow: "Consistency",
    icon: "calendar",
    tint: TINT.green,
    title: `${You} showed up ${totals.days} ${plural(totals.days, "day")}.`,
    sub:
      !streak || streak.length < 3
        ? "A day here, a day there."
        : `The longest run was ${streak.length} days straight, ${shortDay(streak.start)} to ${shortDay(streak.end)}.`,
    wide: true,
    body: <Days data={data} />,
  });

  const weekdayTokens = data.weekdays.map((day) => day.tokens);
  const monthTokens = data.months.map((month) => month.tokens);
  const topWeekday = weekdayTokens.indexOf(Math.max(...weekdayTokens));
  const topMonth = monthTokens.indexOf(Math.max(...monthTokens));
  steps.push({
    key: "rhythm",
    eyebrow: "Rhythm",
    icon: "clock",
    tint: TINT.gold,
    title: `${upperFirst(WEEKDAY_NAMES[topWeekday]!)} were ${your} day.`,
    sub: `${upperFirst(MONTH_NAMES[topMonth]!)} was the busiest month: ${compact(monthTokens[topMonth]!)} tokens over ${
      data.months[topMonth]!.days
    } ${plural(data.months[topMonth]!.days, "day")}.`,
    body: <Rhythm data={data} />,
  });

  if (data.cacheShare !== null && data.cacheShare > 0) {
    steps.push({
      key: "cache",
      eyebrow: "Cache",
      icon: "layers",
      tint: TINT.green,
      title: `${pct(data.cacheShare)} of ${your} tokens were cache reads.`,
      sub: "Agents re-read the same context on every turn. A cache read costs a fraction of fresh input, which is what keeps the bill down.",
      body: <Cache data={data} />,
    });
  }

  if (data.agents) {
    steps.push({
      key: "agents",
      eyebrow: "Agents",
      icon: "bot",
      tint: TINT.slate,
      title: `${Your} agents ran ${count(data.agents.runs)} ${plural(data.agents.runs, "time")}.`,
      sub: `About ${duration(data.agents.totalMs / data.agents.runs)} a run, on average.`,
      body: <Agents data={data} />,
    });
  }

  steps.push({
    key: "card",
    eyebrow: "Wrapped",
    icon: "gift",
    tint: TINT.copper,
    title: own ? `That's your ${data.year}.` : `That's ${who}'s ${data.year}.`,
    sub: own ? "Keep the card, or send someone the link." : undefined,
    body: <ShareCard data={data} logoMap={logoMap} avatar={avatar} own={own} onReplay={restart} />,
  });

  return steps;
}
