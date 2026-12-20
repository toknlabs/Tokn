// ProfileData (what /api/cli/profile returns) -> Summary (what the panel draws).
//
// Every figure here is the server's: totals, the token split, models and tools, streaks, burn
// rate and the 7- and 30-day windows all arrive computed, and this only picks, orders and folds
// them for a narrow sidebar. The one thing it derives is `recent`, the last 30 days made dense
// for the chart, cut on the UTC day as the site's own chart does (ProfileView `Lately`).
import type { ProfileData } from '../../../cli/src/tui/types.ts'
import type { Share, Summary } from './protocol.ts'
import { modelLabel } from './vendor/pricing.ts'

/** Models listed by name; the rest share one "others" line. */
export const TOP_MODELS = 5
/** Tools listed by name. There are only a handful, so none are folded. */
export const TOP_TOOLS = 6
export const RECENT_DAYS = 30

export function toSummary(data: ProfileData, host: string, now: Date = new Date()): Summary {
  const { user, stats } = data
  const totals = stats.totals
  // Shares are of spend, the profile's own measure, unless nothing was priced: a Cursor-only
  // account has tokens and no cost, and every share of $0 would read 0%.
  const byCost = totals.cost > 0
  const shareOf = (cost: number, tokens: number): number =>
    byCost ? cost / totals.cost : totals.tokens > 0 ? tokens / totals.tokens : 0

  const models = [...(stats.byModel ?? [])].sort((a, b) => b.cost - a.cost || b.tokens - a.tokens)
  const listed = models.slice(0, TOP_MODELS).map(
    (m): Share => ({
      key: m.model,
      label: modelLabel(m.model),
      cost: m.cost,
      tokens: m.tokens,
      requests: m.requests,
      share: shareOf(m.cost, m.tokens)
    })
  )
  const rest = models.slice(TOP_MODELS)
  const otherCost = rest.reduce((sum, m) => sum + m.cost, 0)
  const otherTokens = rest.reduce((sum, m) => sum + m.tokens, 0)

  const tools = [...(stats.byTool ?? [])]
    .sort((a, b) => b.cost - a.cost || b.tokens - a.tokens)
    .slice(0, TOP_TOOLS)
    .map(
      (t): Share => ({
        // The site shows tool ids as they are stored (`claude-code`), so this does too.
        key: t.tool,
        label: t.tool,
        cost: t.cost,
        tokens: t.tokens,
        requests: t.requests,
        share: shareOf(t.cost, t.tokens)
      })
    )

  const burn = data.burn ?? { perDay: 0, monthToDate: 0, projected: null, daysRemaining: 0 }
  const hasUsage = totals.requests > 0 || totals.tokens > 0

  return {
    handle: user.handle,
    name: user.name?.trim() || null,
    // Every account is listed from sign-up, so one with nothing reported still gets a place. The
    // sync route withholds that rank ("not a rank worth printing"), and so does this.
    rank: hasUsage ? (data.rank ?? null) : null,
    isPublic: user.isPublic,
    listed: user.listed,
    profileUrl: `${host}/profile/${encodeURIComponent(user.handle)}`,
    hasUsage,
    totals: { cost: totals.cost, tokens: totals.tokens, requests: totals.requests, days: totals.days },
    tokens: {
      input: stats.tokens?.input ?? 0,
      output: stats.tokens?.output ?? 0,
      cacheWrite: stats.tokens?.cacheWrite ?? 0,
      cacheRead: stats.tokens?.cacheRead ?? 0
    },
    reuseRatio: data.anatomy?.reuse?.ratio ?? null,
    models: listed,
    otherModels:
      rest.length > 0
        ? { count: rest.length, cost: otherCost, tokens: otherTokens, share: shareOf(otherCost, otherTokens) }
        : null,
    tools,
    lately: data.lately ? { week: data.lately.week, month: data.lately.month } : null,
    burn: {
      perDay: burn.perDay,
      monthToDate: burn.monthToDate,
      projected: burn.projected,
      daysRemaining: burn.daysRemaining
    },
    streak: { current: stats.streak ?? 0, longest: stats.longestStreak ?? 0 },
    firstDay: stats.firstDay ?? null,
    lastDay: stats.lastDay ?? null,
    recent: recentDays(stats.byDay ?? [], now)
  }
}

/** The last `RECENT_DAYS` days ending today, oldest first; a day with no usage is a real zero. */
export function recentDays(
  byDay: readonly { day: string; cost: number; tokens: number }[],
  now: Date
): Summary['recent'] {
  const index = new Map(byDay.map((point) => [point.day, point]))
  const today = utcDay(now)
  return Array.from({ length: RECENT_DAYS }, (_, i) => {
    const day = shiftDay(today, i - (RECENT_DAYS - 1))
    const point = index.get(day)
    return { day, cost: point?.cost ?? 0, tokens: point?.tokens ?? 0 }
  })
}

function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function shiftDay(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return utcDay(date)
}
