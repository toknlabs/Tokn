// Builds the listing cover (cover.png, 1600×1000): the real panel markup (src/panel/view.ts) and
// CSS, drawn from a made-up account, beside the plugin's name. Never point it at real usage: the
// cover is public on orca.dev. Needs Node 22 (for --experimental-transform-types) and Chrome.
//
//   node --experimental-transform-types scripts/make-cover.mts . /tmp/cover
//   "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --hide-scrollbars \
//     --force-device-scale-factor=1 --window-size=1600,1000 --screenshot=cover.png file:///tmp/cover/cover.html
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const [pluginDir, outDir] = process.argv.slice(2)
const load = (rel: string) => import(pathToFileURL(path.join(pluginDir, rel)).href)
const { profileFixture } = await load('src/fixtures.ts')
const { toSummary } = await load('src/summary.ts')
const { render } = await load('src/panel/view.ts')

// A made-up account with a believable month: deterministic, so the cover is reproducible.
const today = new Date('2026-12-20T12:00:00Z')
let seed = 7
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
const byDay = Array.from({ length: 34 }, (_, i) => {
  const d = new Date(today)
  d.setUTCDate(d.getUTCDate() - (33 - i))
  const day = d.toISOString().slice(0, 10)
  const weekend = [0, 6].includes(d.getUTCDay())
  const cost = weekend ? rand() * 6 : 8 + rand() * 30
  const tokens = Math.round(cost * 1_150_000)
  return {
    day,
    cost: Math.round(cost * 100) / 100,
    tokens,
    requests: Math.round(cost * 22),
    input: Math.round(tokens * 0.04),
    output: Math.round(tokens * 0.015),
    cacheWrite: Math.round(tokens * 0.07),
    cacheRead: tokens - Math.round(tokens * 0.04) - Math.round(tokens * 0.015) - Math.round(tokens * 0.07)
  }
}).filter((p) => p.cost > 0.5)
byDay[byDay.length - 1]!.cost = 23.84 // today, so the marked bar is visible
const from = new Date(today)
from.setUTCDate(from.getUTCDate() - 29)
const last30 = byDay.filter((p) => p.day >= from.toISOString().slice(0, 10))
const sum = (k: 'cost' | 'tokens' | 'requests') => last30.reduce((a, p) => a + p[k], 0)
const total = { cost: 1842.37, tokens: 2_118_000_000, requests: 41_260, days: 143 }
const m = (model: string, cost: number, tokens: number, requests: number) => ({
  model, day: '', cost, tokens, requests, input: 0, output: 0, cacheWrite: 0, cacheRead: 0
})
const data = profileFixture({}, '2026-12-20')
data.user.handle = 'river'
data.user.name = 'River'
data.rank = 42
data.stats = {
  totals: total,
  tokens: { input: 84_700_000, output: 31_800_000, cacheWrite: 148_300_000, cacheRead: 1_853_200_000 },
  byDay,
  byModel: [
    m('claude-opus-4-8', 1106.4, 980_000_000, 14_200),
    m('claude-sonnet-4-6', 512.9, 890_000_000, 19_100),
    m('gpt-5.5', 141.2, 160_000_000, 4_300),
    m('claude-haiku-4-5', 52.6, 61_000_000, 2_900),
    m('deepseek-v4-flash', 18.3, 17_000_000, 500),
    m('qwen3-coder', 10.97, 10_000_000, 260)
  ],
  byTool: [
    { tool: 'claude-code', cost: 1388.1, tokens: 1_610_000_000, requests: 30_400 },
    { tool: 'codex', cost: 301.5, tokens: 342_000_000, requests: 7_100 },
    { tool: 'opencode', cost: 152.77, tokens: 166_000_000, requests: 3_760 }
  ],
  firstDay: '2026-07-11',
  lastDay: '2026-12-20',
  streak: 12,
  longestStreak: 31,
  best: byDay[0]
}
data.anatomy.reuse.ratio = 12.5
const month = sum('cost')
data.burn = { perDay: 21.4, monthToDate: 412.06, projected: 663.4, daysRemaining: 11 }
data.lately = {
  week: { cost: 138.42, previous: 121.9, change: 13.55 },
  month: { cost: Math.round(month * 100) / 100, previous: 488.1, change: ((month - 488.1) / 488.1) * 100 }
}

const state = { status: 'ready', host: 'https://toknhq.com', summary: toSummary(data, 'https://toknhq.com', today), fetchedAt: Date.now() - 4 * 60_000 }
const css = readFileSync(path.join(pluginDir, 'src/panel/panel.css'), 'utf8')
const mark = `<svg viewBox="0 0 32 32" width="88" height="88" fill="none" aria-hidden="true"><path d="M12 5H7a2.5 2.5 0 0 0-2.5 2.5v17A2.5 2.5 0 0 0 7 27h5" stroke="#ccff33" stroke-width="4.5" stroke-linecap="round"/><path d="M20 5h5a2.5 2.5 0 0 1 2.5 2.5v17A2.5 2.5 0 0 1 25 27h-5" stroke="#ccff33" stroke-width="4.5" stroke-linecap="round"/><rect x="13" y="13" width="6" height="6" rx="2" fill="#ccff33"/></svg>`

// Orca's dark theme values, so the panel sits on the surface it has in the app.
const orca = `--orca-background:#0a0a0b;--orca-foreground:#e4e4e2;--orca-muted-foreground:#7b7b83;--orca-border:#232326;--orca-muted:#18181b;--orca-input:#2a2a2e;--orca-font-mono:ui-monospace,SFMono-Regular,Menlo,monospace;`

writeFileSync(
  path.join(outDir, 'cover.html'),
  `<!doctype html><html class="dark"><head><meta charset="utf-8"><style>
${css}
html,body{margin:0;width:1600px;height:1000px;overflow:hidden}
body{${orca}background:#121214;display:flex;align-items:center;gap:96px;padding:0 120px;box-sizing:border-box}
.pitch{flex:1;color:#d9d9d6;font-family:"Geist Mono",ui-monospace,SFMono-Regular,Menlo,monospace}
.pitch h1{font-size:76px;font-weight:500;letter-spacing:-0.05em;margin:36px 0 20px;line-height:1}
.pitch h1 span{color:#73737b}
.pitch p{font-size:26px;line-height:1.45;color:#a3a3a8;margin:0;max-width:640px}
.pitch .pill{margin-top:44px;display:inline-flex;gap:10px;align-items:center;font-size:20px;color:#d9d9d6;background:#1b1b1e;border-radius:8px;padding:10px 16px}
.pitch .pill b{color:#ccff33;font-weight:500}
.frame{width:380px;height:1000px;overflow:hidden;background:var(--orca-background);border-left:1px solid #232326;border-right:1px solid #232326;box-shadow:0 0 0 1px #000}
.frame main{padding-top:28px}
</style></head><body>
<div class="pitch">${mark}<h1>tokn <span>for Orca</span></h1><p>What your AI coding costs, by model and tool, from your tokn account, in Orca's sidebar.</p><div class="pill">status bar <b>tokn $412.06</b> this month</div></div>
<div class="frame"><main>${render(state)}</main></div>
</body></html>`
)
console.log('wrote', path.join(outDir, 'cover.html'))
