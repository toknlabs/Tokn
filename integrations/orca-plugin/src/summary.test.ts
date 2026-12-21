import { assert, test } from 'orca/testing'
import { profileFixture } from './fixtures.ts'
import { RECENT_DAYS, TOP_MODELS, recentDays, toSummary } from './summary.ts'

const HOST = 'https://toknhq.com'
const NOW = new Date('2026-12-20T15:00:00Z')

test('keeps the server totals, rank and windows as they arrived', () => {
  const data = profileFixture()
  const s = toSummary(data, HOST, NOW)
  assert.deepEqual(s.totals, data.stats.totals)
  assert.equal(s.rank, 7)
  assert.equal(s.handle, 'river')
  assert.equal(s.name, 'River Test')
  assert.equal(s.profileUrl, 'https://toknhq.com/profile/river')
  assert.equal(s.hasUsage, true)
  assert.deepEqual(s.lately, data.lately)
  assert.deepEqual(s.burn, data.burn)
  assert.equal(s.reuseRatio, 10.625)
  assert.deepEqual(s.streak, { current: 2, longest: 9 })
  assert.equal(s.firstDay, '2026-11-10')
  assert.equal(s.lastDay, '2026-12-20')
})

test('lists the most expensive models by the site label and folds the rest', () => {
  const s = toSummary(profileFixture(), HOST, NOW)
  assert.equal(s.models.length, TOP_MODELS)
  assert.deepEqual(
    s.models.map((m) => [m.key, m.label]),
    [
      ['claude-opus-4-8', 'Opus 4.8'],
      ['claude-sonnet-4-6', 'Sonnet 4.6'],
      ['gpt-5.5', 'GPT 5.5'],
      ['claude-haiku-4-5', 'Haiku 4.5'],
      ['deepseek-v4-flash', 'DeepSeek v4 Flash']
    ]
  )
  assert.ok(Math.abs(s.models[0]!.share - 30 / 44.75) < 1e-9)
  assert.ok(s.otherModels)
  assert.equal(s.otherModels.count, 2)
  assert.ok(Math.abs(s.otherModels.cost - 0.5) < 1e-9)
  assert.equal(s.otherModels.tokens, 500_000)
})

test('orders tools by spend and shows their ids as the site does', () => {
  const s = toSummary(profileFixture(), HOST, NOW)
  assert.deepEqual(
    s.tools.map((t) => t.label),
    ['claude-code', 'codex']
  )
})

test('shares fall back to tokens when nothing was priced (a Cursor-only account)', () => {
  const data = profileFixture()
  data.stats.totals = { cost: 0, tokens: 1_000, requests: 0, days: 1 }
  data.stats.byModel = []
  data.stats.byTool = [{ tool: 'cursor', cost: 0, tokens: 1_000, requests: 0 }]
  const s = toSummary(data, HOST, NOW)
  assert.equal(s.hasUsage, true, 'tokens without requests still count as usage')
  assert.equal(s.tools[0]!.share, 1)
  assert.equal(s.otherModels, null)
})

test('an account that never synced has no usage, and nothing divides by zero', () => {
  // The server still ranks a listed account with nothing reported; that rank is not shown.
  const data = profileFixture({ rank: 2, lately: undefined })
  data.stats = {
    totals: { cost: 0, tokens: 0, requests: 0, days: 0 },
    tokens: { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 },
    byDay: [],
    byModel: [],
    byTool: [],
    firstDay: null,
    lastDay: null,
    streak: 0,
    longestStreak: 0,
    best: null
  }
  const s = toSummary(data, HOST, NOW)
  assert.equal(s.hasUsage, false)
  assert.equal(s.rank, null)
  assert.equal(s.lately, null, 'an older server sends no lately; the panel leaves those lines out')
  assert.deepEqual(s.models, [])
  assert.equal(s.recent.length, RECENT_DAYS)
  assert.ok(s.recent.every((d) => d.cost === 0 && d.tokens === 0))
})

test('the 30-day series is dense, ends today (UTC) and keeps quiet days as zeros', () => {
  const series = recentDays(
    [
      { day: '2026-11-15', cost: 99, tokens: 1 },
      { day: '2026-11-21', cost: 1, tokens: 10 },
      { day: '2026-12-20', cost: 3, tokens: 30 }
    ],
    // Late evening west of UTC is already the next UTC day; the site cuts on UTC too.
    new Date('2026-12-20T23:30:00Z')
  )
  assert.equal(series.length, 30)
  assert.equal(series[0]!.day, '2026-11-21')
  assert.equal(series[0]!.cost, 1)
  assert.equal(series[29]!.day, '2026-12-20')
  assert.equal(series[29]!.cost, 3)
  assert.equal(series[10]!.cost, 0)
  assert.ok(!series.some((d) => d.day === '2026-11-15'), 'older days are outside the window')
})

test('handles are escaped into the profile link', () => {
  const data = profileFixture()
  data.user.handle = 'a b/c'
  assert.equal(toSummary(data, 'http://localhost:3000', NOW).profileUrl, 'http://localhost:3000/profile/a%20b%2Fc')
})
