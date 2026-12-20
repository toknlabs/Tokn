// Runs src/worker.ts's activate(orca) over Orca's mock host, with the network stubbed: every
// request the worker makes goes to `routes` below instead of a tokn server.
import { afterEach, assert, mockHost, mountWorker, test, type TestWorker } from 'orca/testing'
import { profileFixture } from './fixtures.ts'
import type { JsonValue } from 'orca/worker'
import type { PanelState } from './protocol.ts'
import { toSummary } from './summary.ts'
import * as main from './worker.ts'
import { statusBarFor } from './worker.ts'

const HOST = 'https://toknhq.com'
const realFetch = globalThis.fetch

type Route = (init: RequestInit) => Response | Promise<Response>
let requests: { url: string; init: RequestInit }[] = []

function serve(routes: Record<string, Route>): void {
  requests = []
  globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input)
    requests.push({ url, init })
    const route = routes[new URL(url).pathname]
    if (!route) return new Response('{"error":"not found"}', { status: 404 })
    return route(init)
  }) as typeof fetch
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const offline: Route = () => {
  throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } })
}

let worker: TestWorker | undefined
afterEach(async () => {
  await worker?.deactivate()
  worker = undefined
  globalThis.fetch = realFetch
})

const SETTINGS = { host: HOST, statusBar: 'month', refreshMinutes: 15 }
const storedTokens = (tokens: Record<string, string>) => ({ tokens: JSON.stringify(tokens) })

test('with no token it is signed out and touches no network', async () => {
  serve({})
  worker = await mountWorker(main, { host: mockHost({ settings: SETTINGS }) })
  const state = await worker.request('tokn.state')
  assert.equal(state.status, 'signed-out')
  assert.equal(state.host, HOST)
  assert.equal(requests.length, 0)
})

test('a link code becomes a token in secrets, and the profile is read with it', async () => {
  serve({
    '/api/cli/link': () => json({ token: 'tok_live', user: { id: 'u1', handle: 'river' } }),
    '/api/cli/profile': (init) => {
      assert.equal((init.headers as Record<string, string>).authorization, 'Bearer tok_live')
      return json(profileFixture())
    }
  })
  const host = mockHost({ settings: SETTINGS })
  worker = await mountWorker(main, { host })
  await worker.request('tokn.state')

  const bad = await worker.request('tokn.link', { code: 'nope' })
  assert.deepEqual(bad, {
    ok: false,
    message: 'That does not look like a link code.',
    hint: 'Codes are eight characters, like A1B2-C3D4.'
  })
  assert.equal(requests.length, 0, 'a malformed code never reaches the server')

  const result = await worker.request('tokn.link', { code: 'a1b2 c3d4' })
  assert.equal(result.ok, true)
  assert.ok(result.ok && result.state.status === 'ready')
  if (result.ok && result.state.status === 'ready') {
    assert.equal(result.state.summary.handle, 'river')
    assert.equal(result.state.summary.totals.cost, 44.75)
  }
  const linkCall = requests.find((r) => r.url.endsWith('/api/cli/link'))
  assert.equal(JSON.parse(String(linkCall?.init.body)).code, 'A1B2-C3D4')

  const data = host.data()
  assert.deepEqual(JSON.parse(String(data.secrets.tokens)), { [HOST]: 'tok_live' })
  assert.ok(!JSON.stringify(data.storage).includes('tok_live'), 'the token never lands in plain storage')
  assert.ok(!JSON.stringify(worker.posts).includes('tok_live'), 'nor in anything posted to panels')
  assert.equal((data.storage.last as { host?: string } | undefined)?.host, HOST)

  const ready = worker.posts.filter((p) => p.event === 'tokn.state' && (p.payload as PanelState).status === 'ready')
  assert.ok(ready.length >= 1, 'open panels hear the new state')
  assert.ok(
    host.calls.some(
      (c) => c.method === 'statusBar.update' && (c.params as { id?: string; text?: string }).text === 'tokn $39.75'
    ),
    'the status bar shows this month'
  )
  assert.deepEqual(worker.refusals, [])
})

test('linking again replaces the token and revokes the one it replaced', async () => {
  serve({
    '/api/cli/link': () => json({ token: 'tok_new', user: { id: 'u1', handle: 'river' } }),
    '/api/cli/profile': () => json(profileFixture()),
    '/api/oauth/revoke': () => json({})
  })
  const host = mockHost({ settings: SETTINGS, secrets: storedTokens({ [HOST]: 'tok_old' }) })
  worker = await mountWorker(main, { host })
  const result = await worker.request('tokn.link', { code: 'A1B2-C3D4' })
  assert.equal(result.ok, true)
  assert.deepEqual(JSON.parse(String(host.data().secrets.tokens)), { [HOST]: 'tok_new' })
  const revoked = requests.filter((r) => r.url.endsWith('/api/oauth/revoke')).map((r) => String(r.init.body))
  assert.deepEqual(revoked, ['token=tok_old'])
})

test('a server that refuses the code keeps the panel on the form, with its reason', async () => {
  serve({ '/api/cli/link': () => json({ error: 'that code was already used', hint: 'Generate a fresh code on your dashboard.' }, 404) })
  const host = mockHost({ settings: SETTINGS })
  worker = await mountWorker(main, { host })
  const result = await worker.request('tokn.link', { code: 'A1B2-C3D4' })
  assert.deepEqual(result, { ok: false, message: 'that code was already used', hint: 'Generate a fresh code on your dashboard.' })
  assert.equal(host.data().secrets.tokens, undefined)
})

test('offline with figures from before: shows them, marked stale', async () => {
  serve({ '/api/cli/profile': offline })
  const cached = {
    v: 1,
    host: HOST,
    fetchedAt: Date.now() - 3_600_000,
    summary: toSummary(profileFixture(), HOST)
  } as unknown as JsonValue
  worker = await mountWorker(main, {
    host: mockHost({ settings: SETTINGS, secrets: storedTokens({ [HOST]: 'tok' }), storage: { last: cached } })
  })
  const state = await worker.request('tokn.refresh')
  assert.equal(state.status, 'ready')
  if (state.status === 'ready') {
    assert.equal(state.stale?.kind, 'network')
    assert.equal(state.stale?.message, 'could not reach toknhq.com')
    assert.equal(state.fetchedAt, (cached as { fetchedAt: number }).fetchedAt)
    assert.equal(state.summary.handle, 'river')
  }
})

test('a cached summary from another plugin version is ignored, not drawn', async () => {
  serve({ '/api/cli/profile': offline })
  worker = await mountWorker(main, {
    host: mockHost({
      settings: SETTINGS,
      secrets: storedTokens({ [HOST]: 'tok' }),
      storage: { last: { host: HOST, fetchedAt: 1, summary: { handle: 'river' } } }
    })
  })
  const state = await worker.request('tokn.state')
  assert.equal(state.status, 'error', 'nothing usable was cached, so the network error shows')
})

test('offline with nothing cached: an error the panel can retry', async () => {
  serve({ '/api/cli/profile': offline })
  worker = await mountWorker(main, { host: mockHost({ settings: SETTINGS, secrets: storedTokens({ [HOST]: 'tok' }) }) })
  const state = await worker.request('tokn.state')
  assert.equal(state.status, 'error')
  if (state.status === 'error') assert.equal(state.error.kind, 'network')
})

test('a token revoked on the account page is forgotten, with the figures it bought', async () => {
  serve({ '/api/cli/profile': () => json({ error: 'this machine is no longer linked' }, 401) })
  const host = mockHost({
    settings: SETTINGS,
    secrets: storedTokens({ [HOST]: 'tok_old', 'http://localhost:3000': 'tok_local' }),
    storage: { last: { v: 1, host: HOST, fetchedAt: 1, summary: toSummary(profileFixture(), HOST) } as unknown as JsonValue }
  })
  worker = await mountWorker(main, { host })
  const state = await worker.request('tokn.refresh')
  assert.deepEqual(state, { status: 'signed-out', host: HOST, revoked: true })
  assert.deepEqual(JSON.parse(String(host.data().secrets.tokens)), { 'http://localhost:3000': 'tok_local' })
  assert.equal(host.data().storage.last, undefined)
})

test('signing out revokes the token on tokn and removes it here', async () => {
  serve({
    '/api/cli/profile': () => json(profileFixture()),
    '/api/oauth/revoke': () => json({})
  })
  const host = mockHost({ settings: SETTINGS, secrets: storedTokens({ [HOST]: 'tok_bye' }) })
  worker = await mountWorker(main, { host })
  assert.equal((await worker.request('tokn.state')).status, 'ready')
  const state = await worker.request('tokn.signOut')
  assert.deepEqual(state, { status: 'signed-out', host: HOST })
  const revoke = requests.find((r) => r.url === `${HOST}/api/oauth/revoke`)
  assert.equal(String(revoke?.init.body), 'token=tok_bye')
  assert.equal(host.data().secrets.tokens, undefined)
  assert.equal(host.data().storage.last, undefined)
})

test('tokens are kept per host: a local tokn does not use the production token', async () => {
  serve({})
  worker = await mountWorker(main, {
    host: mockHost({ settings: { ...SETTINGS, host: 'http://localhost:3000/' }, secrets: storedTokens({ [HOST]: 'tok' }) })
  })
  const state = await worker.request('tokn.state')
  assert.deepEqual(state, { status: 'signed-out', host: 'http://localhost:3000' })
  assert.equal(requests.length, 0)
})

test('a host that is not an address is an error that points at Settings', async () => {
  serve({})
  worker = await mountWorker(main, { host: mockHost({ settings: { ...SETTINGS, host: 'http://tokn.example.com' } }) })
  const state = await worker.request('tokn.state')
  assert.equal(state.status, 'error')
  if (state.status === 'error') {
    assert.equal(state.error.kind, 'invalid')
    assert.match(state.error.hint ?? '', /Settings/)
  }
})

test('the refresh command answers in words', async () => {
  serve({ '/api/cli/profile': () => json(profileFixture()) })
  worker = await mountWorker(main, { host: mockHost({ settings: SETTINGS, secrets: storedTokens({ [HOST]: 'tok' }) }) })
  assert.equal(await worker.command('tokn.refresh'), '@river: $39.75 this month, $44.75 all time.')
})

test('the status bar follows the chosen window and says when it is stale', () => {
  const summary = {
    handle: 'river',
    totals: { cost: 44.75 },
    burn: { monthToDate: 39.75, projected: 66.4 },
    lately: { week: { cost: 12.5 } }
  } as unknown as Extract<PanelState, { status: 'ready' }>['summary']
  const ready: PanelState = { status: 'ready', host: HOST, summary, fetchedAt: 0 }
  assert.equal(statusBarFor(ready, 'month').text, 'tokn $39.75')
  assert.equal(statusBarFor(ready, 'week').text, 'tokn $12.50')
  assert.equal(statusBarFor(ready, 'all').text, 'tokn $44.75')
  assert.equal(statusBarFor(ready, 'off').visible, false)
  assert.match(statusBarFor(ready, 'month').tooltip, /on pace for \$66\.40 this month/)
  const stale = statusBarFor({ ...ready, stale: { kind: 'network', message: 'could not reach toknhq.com' } }, 'month')
  assert.equal(stale.tone, 'warning')
  assert.match(stale.tooltip, /last refresh failed/)
  // An older server without `lately` falls back to the month rather than showing nothing.
  const old = statusBarFor({ ...ready, summary: { ...summary, lately: null } }, 'week')
  assert.equal(old.text, 'tokn $39.75')
  assert.equal(statusBarFor({ status: 'signed-out', host: HOST, revoked: true }, 'month').tone, 'warning')
})
