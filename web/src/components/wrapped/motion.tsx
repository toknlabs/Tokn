"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";

/**
 * The few moving parts every step of /2026 is built from.
 *
 *   Words     a headline that rises into place a word at a time.
 *   Odometer  a figure whose digits roll into place, each column spinning past
 *             zero twice before it lands.
 *   useGate   lets a step hold the next press for itself, for a reveal: the
 *             first press shows the answer, the second moves on.
 *
 * Reduced motion turns all of them into their end state.
 */

export function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/* ----------------------------------------------------------------- words */

/** `text`, each word rising out of its own line box, left to right. */
export function Words({ text, delay = 0, step = 34 }: { text: string; delay?: number; step?: number }) {
  const words = text.split(" ");
  return (
    <span className="wd" aria-label={text}>
      {words.map((word, index) => (
        <span key={index}>
          <span className="wd-w" aria-hidden="true">
            <span style={{ animationDelay: `${delay + index * step}ms` }}>{word}</span>
          </span>
          {index < words.length - 1 ? " " : null}
        </span>
      ))}
    </span>
  );
}

/* ------------------------------------------------------------------ gate */

type Gate = (() => boolean) | null;

/** Set by the page; a step registers a handler that may swallow "next". */
export const GateContext = createContext<(gate: Gate) => void>(() => undefined);

/**
 * While the step is on screen, every "next" asks `handler` first. Returning
 * true keeps the step where it is (the press was spent on a reveal).
 */
export function useGate(handler: () => boolean) {
  const set = useContext(GateContext);
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    set(() => latest.current());
    return () => set(null);
  }, [set]);
}

/* -------------------------------------------------------------- odometer */

const DIGITS = "0123456789".repeat(3);

/** `text` with its digits rolling into place. Anything else stays still. */
export function Odometer({ text, delay = 0 }: { text: string; delay?: number }) {
  const [rolled, setRolled] = useState(false);

  useEffect(() => {
    if (reducedMotion()) {
      setRolled(true);
      return;
    }
    // Two frames, so the strips paint at zero before they move.
    let frame = 0;
    const timer = window.setTimeout(() => {
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => setRolled(true));
      });
    }, delay);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [delay]);

  const chars = [...text];
  const digitCount = chars.filter((char) => /\d/.test(char)).length;
  let digitIndex = 0;

  return (
    <span className="od" aria-label={text}>
      {chars.map((char, index) => {
        if (!/\d/.test(char)) {
          return (
            <span key={index} className="od-char" aria-hidden="true">
              {char}
            </span>
          );
        }
        const order = digitIndex++;
        const target = 20 + Number(char);
        return (
          <span key={index} className="od-col" aria-hidden="true">
            <span
              className="od-strip"
              style={{
                transform: `translateY(-${rolled ? target : 0}em)`,
                // The right-hand digits settle last, like a counter.
                transitionDuration: `${1200 + (digitCount - order) * 60}ms`,
              }}
            >
              {[...DIGITS].map((digit, at) => (
                <span key={at}>{digit}</span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/* ---------------------------------------------------------------- easing */

export const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/** A tiny seeded generator, so a person's pixels land the same on every visit. */
export function seeded(seed: string): () => number {
  let h = 2166136261;
  for (let index = 0; index < seed.length; index++) h = Math.imul(h ^ seed.charCodeAt(index), 16777619);
  let state = h >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
