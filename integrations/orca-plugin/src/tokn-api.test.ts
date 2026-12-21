import { readFileSync } from 'node:fs'
import { assert, test } from 'orca/testing'
import { profileFixture } from './fixtures.ts'
import { CLIENT_VERSION, ToknError, link, normalizeCode, normalizeHost, profile, revoke, type Fetch } from './tokn-api.ts'

const HOST = 'https://toknhq.com'

type Call = { url: string; init: RequestInit }

function fakeFetch(answer: (call: Call) => Response | Promise<Response>): Fetch & { calls: Call[] } {
  const calls: Call[] = []
  const f = (async (url: string, init: RequestInit = {}) => {
    const call = { url, init }
    calls.push(call)
    return answer(call)
  }) as Fetch & { calls: Call[] }
  f.calls = calls
  return f
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

async function rejects(promise: Promise<unknown>): Promise<ToknError> {
  try {
    await promise
  } catch (error) {
    assert.ok(error instanceof ToknError, `expected a ToknError, got ${String(error)}`)
    return error
  }
  assert.fail('expected a rejection')
}

test('links with the code and device the CLI sends, tagged as this plugin', async () => {
  const fetch = fakeFetch(() => json({ token: 'tok_1', user: { id: 'u1', handle: 'river' } }))
  const answer = await link(HOST, 'A1B2-C3D4', { hostname: 'mac', platform: 'darwin' }, { fetch })
  assert.equal(answer.token, 'tok_1')
  assert.equal(fetch.calls.length, 1)
  const [call] = fetch.calls
  assert.equal(call!.url, 'https://toknhq.com/api/cli/link')
  assert.equal(call!.init.method, 'POST')
  assert.deepEqual(JSON.parse(String(call!.init.body)), {
    code: 'A1B2-C3D4',
    device: { hostname: 'mac', platform: 'darwin', cliVersion: CLIENT_VERSION }
  })
  const headers = call!.init.headers as Record<string, string>
  assert.equal(headers.authorization, undefined, 'the code is the credential; no bearer token')
  assert.ok(CLIENT_VERSION.length <= 32, 'the server keeps at most 32 characters of a version')
})

test('an expired or used code reads as the server says, with a hint', async () => {
  const fetch = fakeFetch(() =>
    json({ error: 'that code has expired', hint: 'Generate a fresh code on your dashboard.' }, 404)
  )
  const error = await rejects(link(HOST, 'A1B2-C3D4', {}, { fetch }))
  assert.equal(error.kind, 'not-found')
  assert.equal(error.message, 'that code has expired')
  assert.equal(error.hint, 'Generate a fresh code on your dashboard.')
})

test('reads the profile with the bearer token', async () => {
  const data = profileFixture()
  const fetch = fakeFetch(() => json(data))
  const answer = await profile(HOST, 'tok_1', { fetch })
  assert.deepEqual(answer, data)
  const [call] = fetch.calls
  assert.equal(call!.url, 'https://toknhq.com/api/cli/profile')
  assert.equal((call!.init.headers as Record<string, string>).authorization, 'Bearer tok_1')
  assert.equal(call!.init.redirect, 'error', 'a redirect must not carry the token somewhere else')
})

test('a revoked token is unauthorized, so the worker can forget it', async () => {
  const fetch = fakeFetch(() => json({ error: 'this machine is no longer linked' }, 401))
  const error = await rejects(profile(HOST, 'tok_1', { fetch }))
  assert.equal(error.kind, 'unauthorized')
  assert.equal(error.status, 401)
})

test('network failures, timeouts, server errors and HTML pages each say what happened', async () => {
  const offline = fakeFetch(() => {
    throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } })
  })
  const down = await rejects(profile(HOST, 't', { fetch: offline }))
  assert.equal(down.kind, 'network')
  assert.equal(down.message, 'could not reach toknhq.com')
  assert.match(down.hint ?? '', /ENOTFOUND/)

  const hang = fakeFetch(
    ({ init }) =>
      new Promise<Response>((_, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
      })
  )
  const slow = await rejects(profile(HOST, 't', { fetch: hang, timeoutMs: 20 }))
  assert.equal(slow.kind, 'timeout')

  const broken = await rejects(profile(HOST, 't', { fetch: fakeFetch(() => new Response('<html>oops</html>', { status: 502 })) }))
  assert.equal(broken.kind, 'server')
  assert.equal(broken.message, 'toknhq.com is having trouble right now')

  const html = await rejects(profile(HOST, 't', { fetch: fakeFetch(() => new Response('<html></html>', { status: 200 })) }))
  assert.equal(html.kind, 'server')
  assert.match(html.message, /malformed/)

  const busy = await rejects(profile(HOST, 't', { fetch: fakeFetch(() => json({}, 429)) }))
  assert.equal(busy.kind, 'rate-limited')
})

test('a 200 that is not a profile is refused rather than drawn', async () => {
  const error = await rejects(profile(HOST, 't', { fetch: fakeFetch(() => json({ ok: true })) }))
  assert.equal(error.kind, 'server')
})

test('revoke posts the token as a form and never throws', async () => {
  const fetch = fakeFetch(() => json({}))
  await revoke(HOST, 'tok_1', { fetch })
  const [call] = fetch.calls
  assert.equal(call!.url, 'https://toknhq.com/api/oauth/revoke')
  assert.equal(String(call!.init.body), 'token=tok_1')
  assert.equal((call!.init.headers as Record<string, string>)['content-type'], 'application/x-www-form-urlencoded')

  await revoke(HOST, 'tok_1', {
    fetch: fakeFetch(() => {
      throw new TypeError('offline')
    })
  })
})

test('hosts: https anywhere, plain http only on this machine, nothing with a path or userinfo', () => {
  assert.equal(normalizeHost('https://toknhq.com/'), 'https://toknhq.com')
  assert.equal(normalizeHost('  https://toknhq.com  '), 'https://toknhq.com')
  assert.equal(normalizeHost('http://localhost:3000'), 'http://localhost:3000')
  assert.equal(normalizeHost('http://127.0.0.1:3000/'), 'http://127.0.0.1:3000')
  assert.equal(normalizeHost('http://toknhq.com'), null, 'a token must not cross the network in the clear')
  assert.equal(normalizeHost('https://user:pw@toknhq.com'), null)
  assert.equal(normalizeHost('https://toknhq.com/api'), null)
  assert.equal(normalizeHost('https://toknhq.com/?x=1'), null)
  assert.equal(normalizeHost('ftp://toknhq.com'), null)
  assert.equal(normalizeHost('toknhq.com'), null)
  assert.equal(normalizeHost(''), null)
  assert.equal(normalizeHost(42), null)
})

test('the version the account page shows is the plugin version', () => {
  const manifest = JSON.parse(readFileSync(new URL('../orca-plugin.json', import.meta.url), 'utf8')) as { version: string }
  assert.equal(CLIENT_VERSION, `tokn-orca/${manifest.version}`, 'bump CLIENT_VERSION with the manifest version')
})

test('codes are read the way the server reads them', () => {
  assert.equal(normalizeCode('a1b2-c3d4'), 'A1B2-C3D4')
  assert.equal(normalizeCode(' A1B2 C3D4 '), 'A1B2-C3D4')
  assert.equal(normalizeCode('A1B2C3D4'), 'A1B2-C3D4')
  assert.equal(normalizeCode('A1B2-C3D'), null)
  assert.equal(normalizeCode('A1B2-C3D4-E5'), null)
  assert.equal(normalizeCode(''), null)
})
