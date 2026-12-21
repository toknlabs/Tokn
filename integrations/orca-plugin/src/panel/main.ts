// The panel page's glue: asks the worker for state, draws it with `render`, and turns presses
// into worker requests. It never sees the tokn token; only the worker holds it.
import type { LinkResult, PanelState } from '../protocol.ts'
import { relative } from '../vendor/format.ts'
import { EMPTY_UI, render, type Ui } from './view.ts'

const root = document.getElementById('root') as HTMLElement
let state: PanelState | null = null
let ui: Ui = { ...EMPTY_UI }

function paint(): void {
  // The link code input is redrawn with the rest; keep its focus and caret across a redraw.
  const active = document.activeElement as HTMLInputElement | null
  const focusedId = active && root.contains(active) ? active.id : ''
  const caret = active?.selectionStart ?? null
  root.innerHTML = render(state, ui)
  if (focusedId) {
    const again = document.getElementById(focusedId) as HTMLInputElement | null
    if (again && !again.disabled) {
      again.focus()
      if (caret !== null && typeof again.setSelectionRange === 'function') again.setSelectionRange(caret, caret)
    }
  }
}

function show(next: PanelState): void {
  state = next
  if (next.status !== 'signed-out') ui = { ...ui, linkError: null, code: '' }
  paint()
}

async function ask<T>(work: () => Promise<T>, busy: Ui['busy']): Promise<T | undefined> {
  ui = { ...ui, busy }
  paint()
  try {
    return await work()
  } catch (error) {
    const code = (error as { code?: string }).code
    show({
      status: 'error',
      host: state?.host ?? '',
      error: {
        kind: code === 'timeout' ? 'timeout' : 'network',
        message: `the tokn worker did not answer (${code ?? (error as Error).message})`,
        hint: 'Check `orca plugin logs` for the tokn plugin.'
      }
    })
    return undefined
  } finally {
    ui = { ...ui, busy: null }
    paint()
  }
}

function hostOf(): string {
  return state?.host || 'https://toknhq.com'
}

/** Needs the press it is called from: Orca opens external links only on a gesture. */
function openExternal(url: string): void {
  if (!orca.shell) return
  void orca.shell.openExternal(url).catch(() => {})
}

root.addEventListener('click', (event) => {
  const target = (event.target as HTMLElement).closest<HTMLElement>('[data-action]')
  if (!target || target.tagName === 'FORM') return
  const action = target.dataset.action
  if (target.tagName === 'A') event.preventDefault()
  switch (action) {
    case 'refresh':
      void ask(() => orca.plugin.request('tokn.refresh', undefined, { timeoutMs: 45_000 }), 'refresh').then(
        (next) => next && show(next)
      )
      break
    case 'sign-out':
      void ask(() => orca.plugin.request('tokn.signOut', undefined, { timeoutMs: 15_000 }), 'signout').then(
        (next) => next && show(next)
      )
      break
    case 'open-link':
      openExternal(`${hostOf()}/link`)
      break
    case 'open-site':
      openExternal(hostOf())
      break
    case 'open-profile':
      if (state?.status === 'ready') openExternal(state.summary.profileUrl)
      break
  }
})

root.addEventListener('input', (event) => {
  const input = event.target as HTMLInputElement
  if (input.id === 'code') ui = { ...ui, code: input.value }
})

root.addEventListener('submit', (event) => {
  event.preventDefault()
  const form = event.target as HTMLFormElement
  if (form.dataset.action !== 'link' || ui.busy) return
  const code = (form.elements.namedItem('code') as HTMLInputElement | null)?.value ?? ui.code
  ui = { ...ui, code, linkError: null }
  void ask<LinkResult>(() => orca.plugin.request('tokn.link', { code }, { timeoutMs: 60_000 }), 'link').then((result) => {
    if (!result) return
    if (result.ok) show(result.state)
    else {
      ui = { ...ui, linkError: { message: result.message, ...(result.hint ? { hint: result.hint } : {}) } }
      paint()
    }
  })
})

// The worker posts every change, background refreshes included.
orca.plugin.on('tokn.state', (next) => {
  if (!ui.busy) show(next)
  else state = next
})

// "updated 3m ago" keeps itself current without a redraw that would steal focus.
setInterval(() => {
  root.querySelectorAll<HTMLElement>('[data-relative]').forEach((el) => {
    const at = Number(el.dataset.relative)
    if (Number.isFinite(at)) el.textContent = relative(new Date(at).toISOString())
  })
}, 30_000)

paint()
void orca.plugin
  .request('tokn.state', undefined, { timeoutMs: 45_000 })
  .then(show)
  .catch((error: { code?: string; message?: string }) =>
    show({
      status: 'error',
      host: '',
      error: {
        kind: 'network',
        message: `the tokn worker did not start (${error.code ?? error.message})`,
        hint: 'Check `orca plugin logs` for the tokn plugin.'
      }
    })
  )
