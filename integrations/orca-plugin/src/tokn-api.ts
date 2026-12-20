// The tokn API, as the plugin's worker uses it. Three existing routes and nothing new:
//
//   POST /api/cli/link      { code, device }   -> { token, user }   (cli/src/core/api.ts `link`)
//   GET  /api/cli/profile   Bearer             -> ProfileData       (cli/src/tui/types.ts)
//   POST /api/oauth/revoke  token=…            -> {}                (RFC 7009, any device token)
//
// The token a link code buys is an ordinary device token, the same kind `tokn link` stores. It
// is listed on the account page with this plugin's version, and revoking it there signs the
// plugin out. The plugin never uploads anything; it only reads the account's own profile.
import type { ProfileData } from '../../../cli/src/tui/types.ts'
import type { ErrorKind } from './protocol.ts'

export const PRODUCTION_HOST = 'https://toknhq.com'

/** Sent as the device's version, so the account page says what this token is. */
export const CLIENT_VERSION = 'tokn-orca/0.1.0'

const TIMEOUT_MS = 20_000

/** A failure the panel can show as it is. `unauthorized` means the token is no good any more. */
export class ToknError extends Error {
  constructor(
    message: string,
    readonly kind: ErrorKind | 'unauthorized' | 'not-found',
    readonly status?: number,
    readonly hint?: string
  ) {
    super(message)
    this.name = 'ToknError'
  }
}

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>

export interface ApiOptions {
  fetch?: Fetch
  timeoutMs?: number
}

/**
 * The host from settings, cleaned: an http(s) origin without a trailing slash, or null when it is
 * not one. Plain http is allowed only for this machine, so a token never crosses a network in the
 * clear.
 */
export function normalizeHost(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim().replace(/\/+$/, '')
  if (!trimmed) return null
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return null
  }
  if (url.username || url.password || url.search || url.hash) return null
  if (url.pathname !== '/' && url.pathname !== '') return null
  if (url.protocol === 'https:') return url.origin
  if (url.protocol === 'http:' && isLoopback(url.hostname)) return url.origin
  return null
}

function isLoopback(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]'
}

/** `a1b2-c3d4`, `A1B2C3D4`, ` a1b2 c3d4 ` -> `A1B2-C3D4`; null when it is not eight letters and digits. */
export function normalizeCode(raw: string): string | null {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
  return cleaned.length === 8 ? `${cleaned.slice(0, 4)}-${cleaned.slice(4)}` : null
}

export interface Device {
  hostname?: string
  platform?: string
}

export interface LinkResponse {
  token: string
  user: { id: string; handle: string; name?: string }
}

/** Exchange a code from `<host>/link` for a device token. */
export async function link(
  host: string,
  code: string,
  device: Device,
  options: ApiOptions = {}
): Promise<LinkResponse> {
  const body = await request<LinkResponse>(host, '/api/cli/link', options, {
    method: 'POST',
    body: { code, device: { ...device, cliVersion: CLIENT_VERSION } }
  })
  if (typeof body?.token !== 'string' || typeof body.user?.handle !== 'string') {
    throw new ToknError(`${host} answered the link without a token`, 'server')
  }
  return body
}

/** The account's own profile: the same figures its page on the site shows. */
export async function profile(host: string, token: string, options: ApiOptions = {}): Promise<ProfileData> {
  const body = await request<ProfileData>(host, '/api/cli/profile', options, { token })
  if (!body || typeof body !== 'object' || !body.user || !body.stats?.totals) {
    throw new ToknError(`${host} returned a profile this plugin cannot read`, 'server')
  }
  return body
}

/** Revoke a token on tokn. Best effort: signing out locally must not wait on the network. */
export async function revoke(host: string, token: string, options: ApiOptions = {}): Promise<void> {
  await request(host, '/api/oauth/revoke', options, { method: 'POST', form: { token } }).catch(() => {})
}

async function request<T>(
  host: string,
  path: string,
  options: ApiOptions,
  init: { method?: 'GET' | 'POST'; token?: string; body?: unknown; form?: Record<string, string> }
): Promise<T> {
  const doFetch = options.fetch ?? globalThis.fetch
  const headers: Record<string, string> = { accept: 'application/json', 'user-agent': CLIENT_VERSION }
  let payload: string | undefined
  if (init.body !== undefined) {
    headers['content-type'] = 'application/json'
    payload = JSON.stringify(init.body)
  } else if (init.form) {
    headers['content-type'] = 'application/x-www-form-urlencoded'
    payload = new URLSearchParams(init.form).toString()
  }
  if (init.token) headers.authorization = `Bearer ${init.token}`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? TIMEOUT_MS)
  const place = hostLabel(host)
  try {
    let response: Response
    try {
      response = await doFetch(`${host}${path}`, {
        method: init.method ?? 'GET',
        headers,
        body: payload,
        signal: controller.signal,
        redirect: 'error'
      })
    } catch (error) {
      if (controller.signal.aborted) throw new ToknError(`${place} took too long to answer`, 'timeout')
      throw new ToknError(
        `could not reach ${place}`,
        'network',
        undefined,
        `${errorText(error)}. Check your connection, or the tokn host in Settings.`
      )
    }

    // The timer stays armed through the body, as in the CLI: a server that sends headers and
    // then stalls must not hang the worker.
    const text = await response.text()
    if (!response.ok) throw toError(response.status, text, place)
    if (text.length === 0) return {} as T
    try {
      return JSON.parse(text) as T
    } catch {
      throw new ToknError(`${place} returned a malformed response`, 'server', response.status, 'Is the tokn host in Settings right?')
    }
  } catch (error) {
    if (error instanceof ToknError) throw error
    if (controller.signal.aborted) throw new ToknError(`${place} took too long to answer`, 'timeout')
    throw new ToknError(`could not read the answer from ${place}`, 'network', undefined, errorText(error))
  } finally {
    clearTimeout(timer)
  }
}

/** HTTP failures in the words `cli/src/core/api.ts` uses, so the CLI and the plugin agree. */
function toError(status: number, text: string, place: string): ToknError {
  let detail = ''
  let hint: string | undefined
  try {
    const parsed = JSON.parse(text) as { error?: unknown; message?: unknown; hint?: unknown }
    detail = typeof parsed.error === 'string' ? parsed.error : typeof parsed.message === 'string' ? parsed.message : ''
    if (typeof parsed.hint === 'string') hint = parsed.hint
  } catch {
    // An HTML error page, most likely.
  }

  if (status === 400) return new ToknError(detail || 'that code is not valid', 'invalid', status, hint)
  if (status === 401) return new ToknError(detail || 'this token is no longer linked', 'unauthorized', status)
  if (status === 404) {
    return new ToknError(
      detail || 'that code has expired or was already used',
      'not-found',
      status,
      hint ?? 'Get a fresh code and try again.'
    )
  }
  if (status === 429) return new ToknError(detail || 'too many requests, try again shortly', 'rate-limited', status)
  if (status >= 500) {
    return new ToknError(detail || `${place} is having trouble right now`, 'server', status, hint ?? 'Try again in a minute.')
  }
  return new ToknError(detail || `request failed (HTTP ${status})`, 'server', status, hint)
}

/** `https://toknhq.com` -> `toknhq.com`, for messages. */
export function hostLabel(host: string): string {
  return host.replace(/^https?:\/\//, '')
}

function errorText(error: unknown): string {
  const cause = (error as { cause?: { code?: unknown; message?: unknown } })?.cause
  if (cause && typeof cause.code === 'string') return cause.code
  if (error instanceof Error && error.message) return error.message
  return String(error)
}
