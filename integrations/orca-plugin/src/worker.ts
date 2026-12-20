// The plugin's worker: the only part that holds the tokn token or talks to the network.
//
// - The token lives in the plugin's encrypted secrets (`secrets:own`), one per tokn host, so
//   pointing Settings at a local tokn and back never mixes accounts up.
// - The last good summary is kept in plugin storage (`storage:own`), so the panel opens with
//   numbers at once and still has them when the network is down.
// - The status bar item keeps the worker running while the plugin is enabled, so it refreshes on
//   a clock without the panel being open.
import { hostname } from 'node:os'
import type { JsonValue, OrcaWorkerApi } from 'orca/worker'
import type { ErrorInfo, LinkResult, PanelState, Summary } from './protocol.ts'
import { toSummary } from './summary.ts'
import { PRODUCTION_HOST, ToknError, hostLabel, link, normalizeCode, normalizeHost, profile, revoke } from './tokn-api.ts'
import { money } from './vendor/format.ts'

const TOKENS = 'tokens'
const LAST = 'last'
const STATUS_ITEM = 'usage'
/** A panel opening re-reads when the figures are older than this. */
const STALE_MS = 2 * 60_000
const TICK_MS = 60_000

type StatusWindow = 'month' | 'week' | 'all' | 'off'
/** Bump when `Summary` changes shape: an older cache is then dropped rather than drawn. */
const LAST_VERSION = 1
interface Last {
  v: typeof LAST_VERSION
  host: string
  summary: Summary
  fetchedAt: number
}

let timer: ReturnType<typeof setInterval> | undefined

export default function activate(orca: OrcaWorkerApi): void {
  let state: PanelState = { status: 'loading', host: PRODUCTION_HOST }
  let last: Last | null = null
  let ready: Promise<void> | null = null
  let inflight: Promise<void> | null = null
  let inflightGeneration = -1
  /** Bumped on every host change and sign-out, so a read started before it is dropped. */
  let generation = 0

  const settings = async () => {
    const all = await orca.settings.get()
    const host = normalizeHost(all.host ?? PRODUCTION_HOST)
    const window = (['month', 'week', 'all', 'off'] as const).includes(all.statusBar as StatusWindow)
      ? (all.statusBar as StatusWindow)
      : 'month'
    const minutes = typeof all.refreshMinutes === 'number' && all.refreshMinutes >= 5 ? all.refreshMinutes : 15
    return { host, rawHost: String(all.host ?? ''), window, refreshMs: minutes * 60_000 }
  }

  const readTokens = async (): Promise<Record<string, string>> => {
    try {
      const raw = await orca.secrets.get(TOKENS)
      const parsed: unknown = raw ? JSON.parse(raw) : {}
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {}
    } catch {
      return {}
    }
  }
  const tokenFor = async (host: string) => (await readTokens())[host] ?? null
  const writeToken = async (host: string, token: string | null) => {
    const tokens = await readTokens()
    if (token) tokens[host] = token
    else delete tokens[host]
    if (Object.keys(tokens).length > 0) await orca.secrets.set(TOKENS, JSON.stringify(tokens))
    else await orca.secrets.delete(TOKENS)
  }

  const setState = (next: PanelState) => {
    state = next
    orca.panels.post('tokn.state', next)
    void paintStatusBar()
  }

  const paintStatusBar = async () => {
    try {
      const { window } = await settings()
      await orca.host.call('statusBar.update', { id: STATUS_ITEM, ...statusBarFor(state, window) })
    } catch (error) {
      // Not on the desktop app, or the item is gone: the panel still works.
      orca.log(`status bar: ${(error as Error).message}`)
    }
  }

  /** Read settings, the token and the cached summary; decide what to show before any network. */
  const init = async () => {
    const generationAtStart = ++generation
    const { host, rawHost } = await settings()
    if (!host) {
      setState({
        status: 'error',
        host: rawHost,
        error: {
          kind: 'invalid',
          message: `"${rawHost}" is not an address the plugin can use`,
          hint: 'Set the tokn host in Settings to https://toknhq.com, or http://localhost:3000 for a local tokn.'
        }
      })
      return
    }
    const stored = await orca.storage.get(LAST)
    last = isLast(stored) && stored.host === host ? stored : null
    const token = await tokenFor(host)
    if (generationAtStart !== generation) return
    if (!token) {
      setState({ status: 'signed-out', host })
      return
    }
    setState(last ? { status: 'ready', host, summary: last.summary, fetchedAt: last.fetchedAt } : { status: 'loading', host })
    void refresh()
  }
  /** `init` once; if it throws (settings or storage refused), show why and let the next call retry. */
  const ensureReady = () =>
    (ready ??= init().catch((error: Error) => {
      ready = null
      orca.log(`could not start: ${error.message}`)
      setState({ status: 'error', host: state.host, error: { kind: 'storage', message: error.message } })
    }))

  /**
   * One read at a time per generation: callers in the same generation share it. A read from an
   * earlier generation (before a sign-in, sign-out or host change) is waited out and its answer
   * dropped, and a fresh one starts.
   */
  const refresh = (): Promise<void> => {
    if (inflight && inflightGeneration === generation) return inflight
    const previous = inflight
    const generationAtStart = generation
    const run = (async () => {
      if (previous) await previous
      try {
        const { host } = await settings()
        if (!host || generationAtStart !== generation) return
        const token = await tokenFor(host)
        if (!token) {
          setState({ status: 'signed-out', host })
          return
        }
        try {
          const data = await profile(host, token)
          if (generationAtStart !== generation) return
          last = { v: LAST_VERSION, host, summary: toSummary(data, host), fetchedAt: Date.now() }
          // The cache only saves a wait next time; a refused write must not cost this read.
          await orca.storage.set(LAST, last as unknown as JsonValue).catch((error: Error) => orca.log(`cache: ${error.message}`))
          setState({ status: 'ready', host, summary: last.summary, fetchedAt: last.fetchedAt })
        } catch (error) {
          if (generationAtStart !== generation) return
          if (error instanceof ToknError && error.kind === 'unauthorized') {
            // Revoked on the account page, or the account is gone. Forget the token and the
            // figures it bought; they are someone's private usage.
            await writeToken(host, null).catch(() => {})
            await orca.storage.delete(LAST).catch(() => {})
            last = null
            setState({ status: 'signed-out', host, revoked: true })
            return
          }
          const info = errorInfo(error)
          orca.log(`refresh failed: ${info.kind}: ${info.message}`)
          setState(
            last && last.host === host
              ? { status: 'ready', host, summary: last.summary, fetchedAt: last.fetchedAt, stale: info }
              : { status: 'error', host, error: info }
          )
        }
      } catch (error) {
        // Settings, secrets or storage refused: nothing to show but the reason.
        orca.log(`refresh could not start: ${(error as Error).message}`)
        if (generationAtStart === generation) {
          setState({ status: 'error', host: state.host, error: { kind: 'storage', message: (error as Error).message } })
        }
      }
    })()
    inflight = run
    inflightGeneration = generationAtStart
    const clear = () => {
      if (inflight === run) inflight = null
    }
    run.then(clear, clear)
    return run
  }

  orca.panels.handle('tokn.state', async () => {
    await ensureReady()
    if (state.status === 'loading') await (inflight ?? refresh())
    else if (state.status === 'ready' && (state.stale || Date.now() - state.fetchedAt > STALE_MS)) void refresh()
    return state
  })

  orca.panels.handle('tokn.refresh', async () => {
    await ensureReady()
    await refresh()
    return state
  })

  orca.panels.handle('tokn.link', async ({ code }): Promise<LinkResult> => {
    await ensureReady()
    const normalized = normalizeCode(typeof code === 'string' ? code : '')
    if (!normalized) {
      return { ok: false, message: 'That does not look like a link code.', hint: 'Codes are eight characters, like A1B2-C3D4.' }
    }
    const { host } = await settings()
    if (!host) return { ok: false, message: 'The tokn host in Settings is not a valid address.' }

    const previous = await tokenFor(host)
    let token: string
    try {
      ;({ token } = await link(host, normalized, { hostname: hostname(), platform: process.platform }))
    } catch (error) {
      const info = errorInfo(error)
      return { ok: false, message: info.message, hint: info.hint }
    }

    try {
      await writeToken(host, token)
    } catch (error) {
      // No OS keychain (or Linux basic_text): refuse to keep the token at all rather than
      // store it in the clear, and give it back so it does not linger on the account.
      void revoke(host, token)
      orca.log(`could not store token: ${(error as Error).message}`)
      return {
        ok: false,
        message: 'Orca cannot keep the token safe on this machine, so it was not stored.',
        hint: 'Secrets need the system keychain. The plugin never writes the token in plain text.'
      }
    }

    // A token this one replaces would otherwise stay live on the account with nothing using it.
    if (previous && previous !== token) void revoke(host, previous)

    generation++
    last = null
    setState({ status: 'loading', host })
    await refresh()
    return { ok: true, state }
  })

  orca.panels.handle('tokn.signOut', async () => {
    await ensureReady()
    const { host } = await settings()
    if (!host) return state
    generation++
    const token = await tokenFor(host)
    await writeToken(host, null).catch((error) => orca.log(`could not clear token: ${(error as Error).message}`))
    await orca.storage.delete(LAST).catch(() => {})
    last = null
    setState({ status: 'signed-out', host })
    // Revoke on tokn too, so it leaves the account's connected machines. Not awaited past the
    // local sign-out: being offline must not keep anyone signed in.
    if (token) await revoke(host, token, { timeoutMs: 5_000 })
    return state
  })

  orca.commands.register('tokn.refresh', async () => {
    await ensureReady()
    if (state.status === 'signed-out') return 'Open the tokn panel in the right sidebar to connect your account.'
    await refresh()
    return statusLine(state)
  })

  orca.settings.onDidChange(({ key }) => {
    if (key === 'host') {
      ready = null
      void ensureReady()
    } else if (key === 'statusBar') {
      void paintStatusBar()
    }
  })

  // A minute's tick rather than one long interval, so a new refresh setting applies at once.
  if (timer) clearInterval(timer)
  timer = setInterval(() => {
    void (async () => {
      if (state.status !== 'ready' && state.status !== 'error') return
      const { refreshMs } = await settings()
      const age = state.status === 'ready' ? Date.now() - state.fetchedAt : Infinity
      if (age >= refreshMs || (state.status === 'ready' && state.stale)) await refresh()
    })()
  }, TICK_MS)

  void ensureReady()
}

export function deactivate(): void {
  if (timer) clearInterval(timer)
  timer = undefined
}

/* -------------------------------------------------------------- helpers */

function isLast(value: unknown): value is Last {
  const v = value as Partial<Last> | null
  const s = v?.summary as Partial<Summary> | undefined
  return (
    !!v &&
    v.v === LAST_VERSION &&
    typeof v.host === 'string' &&
    typeof v.fetchedAt === 'number' &&
    !!s &&
    typeof s.handle === 'string' &&
    typeof s.totals?.cost === 'number' &&
    typeof s.burn?.monthToDate === 'number' &&
    Array.isArray(s.recent)
  )
}

export function errorInfo(error: unknown): ErrorInfo {
  if (error instanceof ToknError) {
    const kind = error.kind === 'unauthorized' || error.kind === 'not-found' ? 'invalid' : error.kind
    return { kind, message: error.message, ...(error.hint ? { hint: error.hint } : {}) }
  }
  return { kind: 'network', message: error instanceof Error ? error.message : String(error) }
}

/** What the status bar item says for a state, given which window the person picked. */
export function statusBarFor(
  state: PanelState,
  window: StatusWindow
): { text: string; tooltip: string; tone: 'neutral' | 'warning'; visible: boolean } {
  if (window === 'off') return { text: 'tokn', tooltip: 'tokn', tone: 'neutral', visible: false }
  switch (state.status) {
    case 'loading':
      return { text: 'tokn …', tooltip: 'tokn · reading your usage', tone: 'neutral', visible: true }
    case 'signed-out':
      return {
        text: 'tokn',
        tooltip: state.revoked
          ? 'tokn · this token was revoked. Open the tokn panel to connect again.'
          : 'tokn · not connected. Open the tokn panel in the right sidebar to connect.',
        tone: state.revoked ? 'warning' : 'neutral',
        visible: true
      }
    case 'error':
      return { text: 'tokn', tooltip: `tokn · ${state.error.message}`, tone: 'warning', visible: true }
    case 'ready': {
      const { value, label } = figureFor(state.summary, window)
      const tooltip = [
        `tokn · @${state.summary.handle}`,
        `${label}: ${money(value, 2)}`,
        state.summary.burn.projected !== null ? `on pace for ${money(state.summary.burn.projected)} this month` : null,
        state.stale ? `last refresh failed: ${state.stale.message}` : null,
        'click to refresh'
      ]
        .filter(Boolean)
        .join('\n')
      return { text: `tokn ${money(value, 2)}`, tooltip, tone: state.stale ? 'warning' : 'neutral', visible: true }
    }
  }
}

function figureFor(summary: Summary, window: StatusWindow): { value: number; label: string } {
  if (window === 'all') return { value: summary.totals.cost, label: 'all time' }
  if (window === 'week' && summary.lately) return { value: summary.lately.week.cost, label: 'last 7 days' }
  return { value: summary.burn.monthToDate, label: 'this month' }
}

function statusLine(state: PanelState): string {
  if (state.status === 'ready') {
    const s = state.summary
    const prefix = state.stale ? `Showing earlier figures (${state.stale.message}). ` : ''
    return `${prefix}@${s.handle}: ${money(s.burn.monthToDate, 2)} this month, ${money(s.totals.cost, 2)} all time.`
  }
  if (state.status === 'error') return `tokn: ${state.error.message}`
  if (state.status === 'signed-out') return 'Open the tokn panel in the right sidebar to connect your account.'
  return `tokn: reading ${hostLabel(state.host)}…`
}
