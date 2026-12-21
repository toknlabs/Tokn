// The panel's markup, as a pure function of what the worker reported and what the person is
// doing in the form. No DOM here, so `orca plugin test` can render every state in Node.
//
// Laid out the way toknhq.com is: no cards, no shadows, structure from alignment and space,
// everything monospace, and the accent only on the thing you are looking at.
import type { ErrorInfo, PanelState, Share, Summary } from '../protocol.ts'
import { hostLabel } from '../tokn-api.ts'
import { compact, count, money, niceDay, percent, relative, shortDay } from '../vendor/format.ts'

export interface Ui {
  /** The link code as typed so far. */
  code: string
  busy: null | 'link' | 'refresh' | 'signout'
  linkError: { message: string; hint?: string } | null
}

export const EMPTY_UI: Ui = { code: '', busy: null, linkError: null }

export function render(state: PanelState | null, ui: Ui = EMPTY_UI): string {
  if (!state || state.status === 'loading') return loading(state?.host)
  switch (state.status) {
    case 'signed-out':
      return signedOut(state.host, ui, state.revoked === true)
    case 'error':
      return failed(state.host, state.error, ui)
    case 'ready':
      return state.summary.hasUsage ? usage(state, ui) : empty(state, ui)
  }
}

/* --------------------------------------------------------------- states */

function loading(host?: string): string {
  return `
    ${header()}
    <section class="state" role="status">
      <p class="lead">reading your usage${host ? ` from ${esc(hostLabel(host))}` : ''}…</p>
      <div class="skeleton" aria-hidden="true"><span></span><span></span><span></span></div>
    </section>`
}

function signedOut(host: string, ui: Ui, revoked: boolean): string {
  const busy = ui.busy === 'link'
  return `
    ${header()}
    <section class="state connect">
      <h1 class="title">connect tokn</h1>
      ${
        revoked
          ? `<p class="note warn" role="alert">This token was revoked on your account, so the plugin forgot it. Connect again to keep reading your usage.</p>`
          : ''
      }
      <p class="lead">See what your AI coding costs, from your tokn account, without leaving Orca.</p>
      <ol class="steps">
        <li><span class="n">1</span><span>get a link code on ${esc(hostLabel(host))}</span></li>
        <li><span class="n">2</span><span>paste it here</span></li>
      </ol>
      <button type="button" class="btn" data-action="open-link">get a link code ↗</button>
      <form class="link-form" data-action="link" novalidate>
        <label for="code" class="k">link code</label>
        <div class="field">
          <input id="code" name="code" autocomplete="off" autocapitalize="characters" spellcheck="false"
            inputmode="text" maxlength="12" placeholder="A1B2-C3D4" value="${esc(ui.code)}"
            ${ui.linkError ? 'aria-invalid="true" aria-describedby="code-error"' : ''} ${busy ? 'disabled' : ''} />
          <button type="submit" class="btn primary" ${busy ? 'disabled aria-busy="true"' : ''}>${busy ? 'connecting…' : 'connect'}</button>
        </div>
        ${
          ui.linkError
            ? `<p id="code-error" class="note warn" role="alert">${esc(ui.linkError.message)}${
                ui.linkError.hint ? `<span class="sub"> ${esc(ui.linkError.hint)}</span>` : ''
              }</p>`
            : ''
        }
      </form>
      <p class="micro">The token is kept in Orca's encrypted plugin secrets and only ever sent to ${esc(
        hostLabel(host)
      )}. The plugin reads your totals; it never uploads anything.</p>
      <p class="micro">No account yet? <a href="#" data-action="open-site">Sign up on ${esc(hostLabel(host))}</a>, then run <code>npm install -g toknhq</code> and <code>tokn</code> on a machine you code on.</p>
    </section>`
}

function failed(host: string, error: ErrorInfo, ui: Ui): string {
  return `
    ${header(ui)}
    <section class="state" role="alert">
      <h1 class="title">${error.kind === 'invalid' ? 'check the tokn host' : `can't reach ${esc(hostLabel(host) || 'tokn')}`}</h1>
      <p class="lead">${esc(error.message)}</p>
      ${error.hint ? `<p class="micro">${esc(error.hint)}</p>` : ''}
      ${
        error.kind === 'invalid'
          ? `<p class="micro">Settings → Plugins → tokn → tokn host</p>`
          : `<button type="button" class="btn" data-action="refresh" ${ui.busy === 'refresh' ? 'disabled aria-busy="true"' : ''}>${
              ui.busy === 'refresh' ? 'trying…' : 'try again'
            }</button>`
      }
    </section>
    ${error.kind === 'invalid' ? '' : footer(null, ui)}`
}

function empty(state: Extract<PanelState, { status: 'ready' }>, ui: Ui): string {
  const s = state.summary
  return `
    ${header(ui)}
    ${identity(s)}
    ${staleNote(state)}
    <section class="state">
      <h1 class="title">nothing reported yet</h1>
      <p class="lead">Your account is connected. Usage shows here once a machine syncs.</p>
      <pre class="term"><code><span class="sub">$</span> npm install -g toknhq
<span class="sub">$</span> tokn</code></pre>
      <p class="micro">tokn reads the logs Claude Code, Codex, Copilot CLI and opencode already write, and uploads daily totals. Never prompts or code.</p>
    </section>
    ${footer(state, ui)}`
}

function usage(state: Extract<PanelState, { status: 'ready' }>, ui: Ui): string {
  const s = state.summary
  return `
    ${header(ui)}
    ${identity(s)}
    ${staleNote(state)}
    ${figures(s)}
    ${lately(s)}
    ${chart(s)}
    ${shares('models', 'by spend', s.models, s.otherModels)}
    ${shares('tools', '', s.tools, null)}
    ${tokens(s)}
    ${records(s)}
    ${footer(state, ui)}`
}

/* -------------------------------------------------------------- pieces */

function header(ui?: Ui): string {
  const refreshing = ui?.busy === 'refresh'
  return `
    <header class="top">
      <span class="brand">${MARK}<span class="word">tokn</span></span>
      ${
        ui
          ? `<button type="button" class="icon-btn" data-action="refresh" aria-label="Refresh" title="Refresh" ${
              refreshing ? 'disabled aria-busy="true"' : ''
            }>${REFRESH}</button>`
          : ''
      }
    </header>`
}

function identity(s: Summary): string {
  const tags: string[] = []
  if (s.rank !== null) tags.push(`<span class="tag on">#${count(s.rank)}</span>`)
  if (!s.isPublic) tags.push('<span class="tag">private</span>')
  else if (!s.listed) tags.push('<span class="tag">unlisted</span>')
  return `
    <section class="who">
      <div class="who-line">
        <a href="#" class="handle" data-action="open-profile" title="Open your profile on tokn">@${esc(s.handle)} ↗</a>
        ${tags.join('')}
      </div>
      ${s.name && s.name !== s.handle ? `<p class="micro">${esc(s.name)}</p>` : ''}
    </section>`
}

function staleNote(state: Extract<PanelState, { status: 'ready' }>): string {
  if (!state.stale) return ''
  return `<p class="note warn" role="status">${esc(capitalize(state.stale.message))}. Showing what was read ${esc(
    relative(iso(state.fetchedAt))
  )}.</p>`
}

function figures(s: Summary): string {
  const range = s.firstDay ? `all time · since ${niceDay(s.firstDay)}` : 'all time'
  return `
    <section aria-label="All-time totals">
      <p class="block-label">${esc(range)}</p>
      <div class="cells">
        ${cell('spend', money(s.totals.cost, 2))}
        ${cell('tokens', compact(s.totals.tokens), `${count(s.totals.tokens)} tokens`)}
        ${cell('requests', count(s.totals.requests))}
        ${cell('active days', count(s.totals.days))}
      </div>
    </section>`
}

function lately(s: Summary): string {
  const rows: string[] = []
  if (s.lately) {
    rows.push(line('last 7 days', money(s.lately.week.cost, 2), change(s.lately.week.change, 'the week before')))
    rows.push(line('last 30 days', money(s.lately.month.cost, 2), change(s.lately.month.change, 'the 30 before')))
  }
  rows.push(
    line(
      'this month',
      money(s.burn.monthToDate, 2),
      s.burn.projected === null ? undefined : `on pace for ${money(s.burn.projected)}`
    )
  )
  return `
    <section aria-label="Lately">
      <p class="block-label">lately</p>
      <dl class="lines">${rows.join('')}</dl>
    </section>`
}

function chart(s: Summary): string {
  const days = s.recent
  const peak = Math.max(...days.map((d) => d.cost), 0)
  const total = days.reduce((sum, d) => sum + d.cost, 0)
  const W = 300
  const H = 44
  const gap = 2
  const bar = (W - gap * (days.length - 1)) / days.length
  const rects = days
    .map((d, i) => {
      const h = peak > 0 ? Math.max(d.cost > 0 ? 2 : 1, (d.cost / peak) * H) : 1
      const today = i === days.length - 1
      const x = (i * (bar + gap)).toFixed(2)
      return `<rect x="${x}" y="${(H - h).toFixed(2)}" width="${bar.toFixed(2)}" height="${h.toFixed(2)}" rx="1" class="${
        today ? 'bar today' : d.cost > 0 ? 'bar' : 'bar idle'
      }"><title>${esc(shortDay(d.day))} · ${esc(money(d.cost, 2))}</title></rect>`
    })
    .join('')
  const first = days[0]?.day
  return `
    <section aria-label="Daily spend, last 30 days">
      <p class="block-label">last 30 days <span class="sub">· ${esc(money(total, 2))}</span></p>
      <svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img"
        aria-label="Daily spend over the last 30 days, ${esc(money(total, 2))} in all, peak ${esc(money(peak, 2))}">${rects}</svg>
      <div class="axis micro" aria-hidden="true"><span>${first ? esc(shortDay(first)) : ''}</span><span>today</span></div>
    </section>`
}

function shares(
  title: string,
  note: string,
  items: Share[],
  others: { count: number; cost: number; tokens: number; share: number } | null
): string {
  if (items.length === 0) return ''
  const rows = items.map((item, i) => shareRow(item.label, item, i === 0, item.key))
  if (others) {
    rows.push(shareRow(`others (${others.count})`, { ...others, requests: 0 }, false, `${others.count} more models`))
  }
  return `
    <section aria-label="${esc(title)}">
      <p class="block-label">${esc(title)}${note ? ` <span class="sub">· ${esc(note)}</span>` : ''}</p>
      <ul class="shares">${rows.join('')}</ul>
    </section>`
}

function shareRow(
  label: string,
  item: { cost: number; tokens: number; share: number; requests: number },
  lead: boolean,
  title: string
): string {
  const width = Math.max(0, Math.min(100, item.share * 100))
  const value = item.cost > 0 ? money(item.cost, 2) : `${compact(item.tokens)} tok`
  return `
    <li title="${esc(title)}">
      <div class="share-line">
        <span class="name">${esc(label)}</span>
        <span class="v">${esc(value)}</span>
        <span class="pct sub">${esc(percent(item.share, 1))}</span>
      </div>
      <svg class="track" viewBox="0 0 100 3" preserveAspectRatio="none" aria-hidden="true" focusable="false"><rect class="rail" width="100" height="3" rx="1.5"/><rect class="fill${lead ? ' lead' : ''}" width="${width.toFixed(2)}" height="3" rx="1.5"/></svg>
    </li>`
}

function tokens(s: Summary): string {
  const t = s.tokens
  const parts = [
    { k: 'input', v: t.input, c: 'input' },
    { k: 'output', v: t.output, c: 'output' },
    { k: 'cache write', v: t.cacheWrite, c: 'cwrite' },
    { k: 'cache read', v: t.cacheRead, c: 'cread' }
  ]
  const sum = parts.reduce((acc, p) => acc + p.v, 0)
  if (sum <= 0) return ''
  let x = 0
  const segments = parts
    .filter((p) => p.v > 0)
    .map((p) => {
      const w = (p.v / sum) * 100
      const rect = `<rect class="seg ${p.c}" x="${x.toFixed(2)}" width="${w.toFixed(2)}" height="6"><title>${esc(p.k)} ${esc(
        percent(p.v, sum)
      )}</title></rect>`
      x += w
      return rect
    })
    .join('')
  return `
    <section aria-label="Tokens by kind">
      <p class="block-label">tokens${s.reuseRatio !== null ? ` <span class="sub">· cache reuse ${esc(ratio(s.reuseRatio))}</span>` : ''}</p>
      <svg class="split" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true" focusable="false">${segments}</svg>
      <dl class="legend">${parts
        .map(
          (p) =>
            `<div><dt><i class="dot ${p.c}"></i>${esc(p.k)}</dt><dd>${esc(compact(p.v))} <span class="sub">${esc(
              percent(p.v, sum)
            )}</span></dd></div>`
        )
        .join('')}</dl>
    </section>`
}

function records(s: Summary): string {
  const bits = [`streak ${count(s.streak.current)}d`, `longest ${count(s.streak.longest)}d`]
  if (s.lastDay) bits.push(`last active ${niceDay(s.lastDay)}`)
  return `<p class="micro records">${bits.map(esc).join(' · ')}</p>`
}

function footer(state: Extract<PanelState, { status: 'ready' }> | null, ui: Ui): string {
  const signingOut = ui.busy === 'signout'
  return `
    <footer class="foot micro">
      <span>${state ? `updated <span data-relative="${state.fetchedAt}">${esc(relative(iso(state.fetchedAt)))}</span>` : ''}</span>
      <span class="foot-actions">
        <span class="sub">estimates at API rates</span>
        <button type="button" class="link-btn" data-action="sign-out" ${signingOut ? 'disabled aria-busy="true"' : ''}>${
          signingOut ? 'signing out…' : 'sign out'
        }</button>
      </span>
    </footer>`
}

function cell(k: string, v: string, title?: string): string {
  return `<div class="cell"${title ? ` title="${esc(title)}"` : ''}><span class="k">${esc(k)}</span><span class="v">${esc(v)}</span></div>`
}

function line(k: string, v: string, note?: string): string {
  return `<div class="line"><dt>${esc(k)}</dt><dd><span class="v">${esc(v)}</span>${
    note ? `<span class="n">${esc(note)}</span>` : ''
  }</dd></div>`
}

/** The site's wording for a change against the window before (ProfileView `change`). */
export function change(value: number | null, against: string): string | undefined {
  if (value === null) return undefined
  const rounded = Math.round(value)
  if (rounded === 0) return `flat on ${against}`
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded)}% on ${against}`
}

function ratio(value: number): string {
  return `${value >= 10 ? Math.round(value) : value.toFixed(1)}:1`
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function iso(ms: number): string {
  return new Date(ms).toISOString()
}

/** Text and attribute values both: every string from the server goes through here. */
export function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/* ---------------------------------------------------------------- icons */

/** The tokn mark: a token, bracketed (web/src/components/Mark.tsx). */
const MARK = `<svg class="mark" viewBox="0 0 32 32" width="16" height="16" fill="none" aria-hidden="true" focusable="false"><path d="M12 5H7a2.5 2.5 0 0 0-2.5 2.5v17A2.5 2.5 0 0 0 7 27h5" stroke="currentColor" stroke-width="4.5" stroke-linecap="round"/><path d="M20 5h5a2.5 2.5 0 0 1 2.5 2.5v17A2.5 2.5 0 0 1 25 27h-5" stroke="currentColor" stroke-width="4.5" stroke-linecap="round"/><rect x="13" y="13" width="6" height="6" rx="2" fill="currentColor"/></svg>`

const REFRESH = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 21v-5h5"/><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5"/></svg>`
