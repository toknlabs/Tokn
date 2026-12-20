// The panel <-> worker contract, declared once: src/panel/main.ts and src/worker.ts both read it.
//
// The worker holds the tokn token and talks to the tokn API; the panel only ever sees the
// `PanelState` below, which carries no credential.
import type { Window } from '../../../cli/src/tui/types.ts'

/** What the panel draws from: the profile the API returned, cut down to what the panel shows. */
export interface Summary {
  handle: string
  name: string | null
  /** Rank on the all-time cost board; null when unlisted or not yet ranked. */
  rank: number | null
  isPublic: boolean
  listed: boolean
  /** Where the profile lives on the site, for the "open profile" link. */
  profileUrl: string
  /** Anything reported at all. A Cursor-only account has tokens and no requests. */
  hasUsage: boolean
  totals: { cost: number; tokens: number; requests: number; days: number }
  tokens: { input: number; output: number; cacheWrite: number; cacheRead: number }
  /** Cache reads per cache write, as the profile's cost anatomy reports it. */
  reuseRatio: number | null
  /** Most expensive first, at most `TOP_MODELS`; the rest folded into `otherModels`. */
  models: Share[]
  otherModels: { count: number; cost: number; tokens: number; share: number } | null
  tools: Share[]
  /** Last 7 and 30 days against the same span before; null on servers that predate it. */
  lately: { week: Window; month: Window } | null
  burn: { perDay: number; monthToDate: number; projected: number | null; daysRemaining: number }
  streak: { current: number; longest: number }
  firstDay: string | null
  lastDay: string | null
  /** The last 30 days ending today (UTC, as the site cuts them), quiet days as zeros. */
  recent: { day: string; cost: number; tokens: number }[]
}

export interface Share {
  key: string
  label: string
  cost: number
  tokens: number
  requests: number
  /** Of all-time spend, or of tokens when nothing was priced (Cursor). 0..1. */
  share: number
}

export type ErrorKind = 'network' | 'timeout' | 'server' | 'rate-limited' | 'invalid' | 'storage'

export interface ErrorInfo {
  kind: ErrorKind
  message: string
  hint?: string
}

export type PanelState =
  | { status: 'loading'; host: string }
  /** `revoked`: a token was stored but tokn no longer accepts it. */
  | { status: 'signed-out'; host: string; revoked?: boolean }
  | {
      status: 'ready'
      host: string
      summary: Summary
      /** When `summary` was read, ms since the epoch. */
      fetchedAt: number
      /** The last refresh failed; `summary` is the previous good read. */
      stale?: ErrorInfo
    }
  | { status: 'error'; host: string; error: ErrorInfo }

/** A link attempt the server or the form refused; the panel keeps the form and shows why. */
export type LinkResult = { ok: true; state: PanelState } | { ok: false; message: string; hint?: string }

declare module 'orca' {
  interface PluginRequests {
    /** The current state; starts a read when there is none yet or it is old. */
    'tokn.state': { output: PanelState }
    /** Read the profile again now. */
    'tokn.refresh': { output: PanelState }
    /** Trade a code from `<host>/link` for a token, kept in the plugin's encrypted secrets. */
    'tokn.link': { input: { code: string }; output: LinkResult }
    /** Revoke this plugin's token on tokn and forget it. */
    'tokn.signOut': { output: PanelState }
  }
  interface PluginPanelEvents {
    /** Posted to every open panel whenever the state changes, including background refreshes. */
    'tokn.state': PanelState
  }
}
