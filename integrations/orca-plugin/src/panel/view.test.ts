import { assert, test } from 'orca/testing'
import { profileFixture } from '../fixtures.ts'
import type { PanelState } from '../protocol.ts'
import { toSummary } from '../summary.ts'
import { EMPTY_UI, change, esc, render } from './view.ts'

const HOST = 'https://toknhq.com'
const NOW = new Date('2026-12-20T15:00:00Z')
const ready = (overrides = {}): PanelState => ({
  status: 'ready',
  host: HOST,
  summary: toSummary(profileFixture(overrides), HOST, NOW),
  fetchedAt: Date.now() - 5 * 60_000
})

/** The text a person reads, without tags, collapsed. */
const text = (html: string) => html.replace(/<title>[^<]*<\/title>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const absent = (value: string, pattern: RegExp) => assert.ok(!pattern.test(value), `unexpected ${pattern} in output`)

test('loading says where it is reading from', () => {
  const html = render({ status: 'loading', host: HOST })
  assert.match(text(html), /reading your usage from toknhq\.com/)
  assert.match(html, /role="status"/)
})

test('signed out: the link-code form, pointed at the configured host', () => {
  const html = render({ status: 'signed-out', host: 'http://localhost:3000' })
  assert.match(text(html), /connect tokn/)
  assert.match(text(html), /get a link code on localhost:3000/)
  assert.match(html, /data-action="open-link"/)
  assert.match(html, /<label for="code"/)
  assert.match(html, /<button type="submit" class="btn primary"\s*>connect<\/button>/)
  absent(html, /revoked/)
})

test('signed out after a revoke, and with a refused code', () => {
  const html = render(
    { status: 'signed-out', host: HOST, revoked: true },
    { ...EMPTY_UI, code: 'A1B2', linkError: { message: 'that code was already used', hint: 'Generate a fresh code.' } }
  )
  assert.match(text(html), /This token was revoked/)
  assert.match(html, /aria-invalid="true"/)
  assert.match(html, /value="A1B2"/)
  assert.match(text(html), /that code was already used Generate a fresh code\./)
})

test('while linking, the form cannot be sent twice', () => {
  const html = render({ status: 'signed-out', host: HOST }, { ...EMPTY_UI, busy: 'link' })
  assert.match(html, /disabled aria-busy="true">connecting…/)
})

test('usage: headline figures, lately, models, tools and tokens', () => {
  const t = text(render(ready()))
  assert.match(t, /@river/)
  assert.match(t, /#7/)
  assert.match(t, /all time · since 10 Nov 2026/)
  assert.match(t, /spend \$44\.75/)
  assert.match(t, /tokens 34\.0M/)
  assert.match(t, /requests 980/)
  assert.match(t, /active days 4/)
  assert.match(t, /last 7 days \$39\.75/)
  assert.match(t, /last 30 days \$39\.75 \+695% on the 30 before/)
  assert.match(t, /this month \$39\.75 on pace for \$66\.40/)
  assert.match(t, /Opus 4\.8 \$30\.00 67%/)
  assert.match(t, /others \(2\) \$0\.50 1%/)
  assert.match(t, /claude-code \$40\.75 91%/)
  assert.match(t, /cache reuse 11:1/)
  assert.match(t, /streak 2d · longest 9d · last active 20 Dec 2026/)
  assert.match(t, /updated 5m ago/)
  assert.match(t, /sign out/)
})

test('an older server without the 7/30-day windows still draws the month', () => {
  const t = text(render(ready({ lately: undefined })))
  absent(t, /last 7 days/)
  assert.match(t, /this month \$39\.75/)
})

test('the chart has one bar per day and marks today', () => {
  const html = render(ready())
  assert.equal((html.match(/class="bar[ "]/g) ?? []).length, 30)
  assert.equal((html.match(/class="bar today"/g) ?? []).length, 1)
  assert.match(html, /<title>Dec 20 · \$7\.25<\/title>/)
})

test('a connected account with nothing synced gets the CLI steps', () => {
  const state = ready()
  if (state.status !== 'ready') throw new Error('fixture')
  state.summary = { ...state.summary, hasUsage: false }
  const t = text(render(state))
  assert.match(t, /nothing reported yet/)
  assert.match(t, /npm install -g toknhq/)
})

test('stale figures say so, and errors offer a retry', () => {
  const state = ready()
  if (state.status !== 'ready') throw new Error('fixture')
  const stale = text(render({ ...state, stale: { kind: 'network', message: 'could not reach toknhq.com' } }))
  assert.match(stale, /Could not reach toknhq\.com\. Showing what was read 5m ago\./)

  const error = render({ status: 'error', host: HOST, error: { kind: 'network', message: 'could not reach toknhq.com', hint: 'ECONNREFUSED' } })
  assert.match(text(error), /can't reach toknhq\.com/)
  assert.match(error, /data-action="refresh"[^>]*>try again/)

  const invalid = text(render({ status: 'error', host: 'nope', error: { kind: 'invalid', message: 'bad host' } }))
  assert.match(invalid, /check the tokn host/)
  assert.match(invalid, /Settings → Plugins → tokn/)
})

test('everything from the server is escaped', () => {
  const state = ready()
  if (state.status !== 'ready') throw new Error('fixture')
  state.summary = {
    ...state.summary,
    handle: '<img src=x onerror=alert(1)>',
    name: '"><script>alert(1)</script>',
    models: [{ ...state.summary.models[0]!, label: '<b>evil</b>', key: '"x' }]
  }
  const html = render(state)
  absent(html, /<img src=x/)
  absent(html, /<script>/)
  absent(html, /<b>evil/)
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/)
  assert.equal(esc(`<a href="x" title='y'>&</a>`), '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;')
})

test('change notes read as the site writes them', () => {
  assert.equal(change(null, 'the week before'), undefined)
  assert.equal(change(0.4, 'the week before'), 'flat on the week before')
  assert.equal(change(12.6, 'the week before'), '+13% on the week before')
  assert.equal(change(-5, 'the 30 before'), '−5% on the 30 before')
})
