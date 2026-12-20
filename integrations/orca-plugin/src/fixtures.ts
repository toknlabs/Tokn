// A /api/cli/profile answer for tests, shaped like the server's (web/src/app/api/cli/profile).
// Made-up account and numbers.
import type { ProfileData } from '../../../cli/src/tui/types.ts'

export function profileFixture(overrides: Partial<ProfileData> = {}, today = '2026-12-20'): ProfileData {
  const day = (offset: number) => {
    const d = new Date(`${today}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() + offset)
    return d.toISOString().slice(0, 10)
  }
  const point = (offset: number, cost: number, tokens: number, requests: number) => ({
    day: day(offset),
    cost,
    tokens,
    requests,
    input: Math.round(tokens * 0.05),
    output: Math.round(tokens * 0.02),
    cacheWrite: Math.round(tokens * 0.08),
    cacheRead: tokens - Math.round(tokens * 0.05) - Math.round(tokens * 0.02) - Math.round(tokens * 0.08)
  })
  const byDay = [point(-40, 5, 4_000_000, 120), point(-3, 12.5, 9_000_000, 300), point(-1, 20, 15_000_000, 410), point(0, 7.25, 6_000_000, 150)]
  const sum = (key: 'cost' | 'tokens' | 'requests') => byDay.reduce((acc, p) => acc + p[key], 0)

  const model = (name: string, cost: number, tokens: number, requests: number) => ({
    model: name,
    day: '',
    cost,
    tokens,
    requests,
    input: 0,
    output: 0,
    cacheWrite: 0,
    cacheRead: 0
  })

  return {
    user: {
      handle: 'river',
      name: 'River Test',
      bio: null,
      createdAt: '2026-10-01T09:00:00.000Z',
      billing: 'api',
      links: [],
      plans: [],
      isPublic: true,
      listed: true,
      own: true,
      friend: false
    },
    rank: 7,
    stats: {
      totals: { cost: sum('cost'), tokens: sum('tokens'), requests: sum('requests'), days: byDay.length },
      tokens: { input: 1_700_000, output: 680_000, cacheWrite: 2_720_000, cacheRead: 28_900_000 },
      byDay,
      byModel: [
        model('claude-sonnet-4-6', 9.75, 12_000_000, 380),
        model('claude-opus-4-8', 30, 15_000_000, 400),
        model('gpt-5.5', 3, 4_000_000, 100),
        model('claude-haiku-4-5', 1, 2_000_000, 60),
        model('deepseek-v4-flash', 0.5, 500_000, 20),
        model('qwen3-coder', 0.4, 400_000, 15),
        model('glm-5', 0.1, 100_000, 5)
      ],
      byTool: [
        { tool: 'codex', cost: 4, tokens: 5_000_000, requests: 130 },
        { tool: 'claude-code', cost: 40.75, tokens: 29_000_000, requests: 850 }
      ],
      firstDay: byDay[0]!.day,
      lastDay: byDay[byDay.length - 1]!.day,
      streak: 2,
      longestStreak: 9,
      best: byDay[2]!
    },
    anatomy: {
      cost: { input: 5, output: 20, cacheWrite: 10, cacheRead: 9.75, total: 44.75 },
      tokens: { input: 1_700_000, output: 680_000, cacheWrite5m: 2_000_000, cacheWrite1h: 720_000, cacheRead: 28_900_000, total: 34_000_000 },
      reuse: { ratio: 10.625, cacheRead: 28_900_000, cacheWrite: 2_720_000, cacheShareOfCost: 0.44 }
    },
    benchmark: { ratio: 10.6, median: 8, percentile: 62, cohort: 40, headroomUsd: null },
    burn: { perDay: 2.15, monthToDate: 39.75, projected: 66.4, daysRemaining: 11 },
    lately: {
      week: { cost: 39.75, previous: 0, change: null },
      month: { cost: 39.75, previous: 5, change: 695 }
    },
    whatIf: { actualUsd: 44.75, actualModels: ['claude-opus-4-8'], tokens: 34_000_000, actualBlendedRate: 1.3, rows: [] },
    ...overrides
  }
}
