// The page of a generative-form prototype: a 9:16 stage, the knobs panel (every value in the address), and the capture
// hooks: ?bare=1 shows only the stage, ?capture=1 stops the clock and exposes window.__forms.renderAt(t).
import { FORM_KNOBS, GROUPS, parseKnobs, knobsQuery, type FormId, type Knob } from './forms-params'
import type { FormEngine, Props } from './forms-common'

type Mount = (canvas: HTMLCanvasElement, getProps: () => Props, opts: { capture?: boolean }) => FormEngine | null

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...kids)
  return e
}

/** `cfg` lets other pages (the growth directions) bring their own knobs, panel sections and canvas label */
export function startForm(form: FormId | string, mount: Mount, cfg: { knobs?: Knob[]; groups?: Record<string, string>; label?: string; lang?: 'pl' | 'en' } = {}): void {
  const EN = cfg.lang === 'en'
  const T = { nogl: EN ? 'This browser has no WebGL, so the scene cannot be drawn here.' : 'Ta przeglądarka nie ma WebGL, więc scena się tu nie narysuje.', knobs: EN ? 'Knobs' : 'Pokrętła', reset: EN ? 'Defaults' : 'Domyślne', close: EN ? 'Close' : 'Zamknij' }
  const knobs = cfg.knobs ?? FORM_KNOBS[form as FormId]
  const groups = cfg.groups ?? (form === 'growth' ? GROUPS : {})
  const q = new URLSearchParams(location.search)
  const capture = q.get('capture') === '1'
  if (q.get('bare') === '1') document.body.classList.add('bare')
  if (q.get('frame') === '1') document.body.classList.add('frame')
  if (q.get('knobs') === '1') document.body.classList.remove('noknobs')
  const stage = document.getElementById('stage') as HTMLDivElement
  const panel = document.getElementById('panel') as HTMLDivElement
  const p = parseKnobs(knobs, q)
  let canvas: HTMLCanvasElement
  let engine: FormEngine | null = null
  const remount = () => {
    engine?.dispose()
    canvas?.remove()
    canvas = el('canvas')
    canvas.setAttribute('role', 'img')
    canvas.setAttribute('aria-label', cfg.label ?? 'Nocna aleja w parku jako forma generatywna')
    stage.append(canvas)
    engine = mount(canvas, () => p, { capture })
    if (!engine) stage.append(el('p', { className: 'nogl', textContent: T.nogl }))
    ;(window as unknown as { __forms: unknown }).__forms = { renderAt: (t: number) => engine?.renderAt(t), loop: () => p.loop, ready: !!engine }
  }
  remount()
  if (!capture && matchMedia('(prefers-reduced-motion: reduce)').matches) engine?.setPaused(true)

  const write = () => history.replaceState(null, '', '?' + knobsQuery(knobs, p, new URLSearchParams(location.search)))
  let rebuildT = 0
  const sections = new Map<string, HTMLDivElement>()
  const sectionOf = (name: string) => {
    let d = sections.get(name)
    if (!d) {
      d = el('div')
      const det = el('details', {}, el('summary', { textContent: name }), d)
      const key = 'knobs-open:' + location.pathname + ':' + name
      const saved = (() => { try { return localStorage.getItem(key) } catch { return null } })()
      det.open = saved !== null ? saved === '1' : sections.size === 0
      det.addEventListener('toggle', () => { try { localStorage.setItem(key, det.open ? '1' : '0') } catch { /* private mode */ } })
      panel.append(det)
      sections.set(name, d)
    }
    return d
  }
  // knobs with a live lower limit (minOf): a greyed band over the track below the limit, the value clamped to it
  const limits: (() => void)[] = []
  const relimit = () => { for (const f of limits) f() }
  for (const k of knobs) {
    const out = el('output', { textContent: String(p[k.key]) })
    const input = el('input', { type: 'range', min: String(k.min), max: String(k.max), step: String(k.step), value: String(p[k.key]) })
    input.setAttribute('aria-label', k.label)
    let field: HTMLElement = input
    if (k.minOf) {
      const band = el('span', { className: 'limit' })
      Object.assign(band.style, { position: 'absolute', left: '0', top: '50%', height: '10px', transform: 'translateY(-50%)', pointerEvents: 'none', borderRadius: '3px', background: 'repeating-linear-gradient(135deg, rgba(120,120,128,.75) 0 4px, rgba(40,40,44,.75) 4px 8px)' })
      field = el('span', { className: 'limited' }, input, band)
      Object.assign(field.style, { position: 'relative', display: 'block', gridColumn: '1 / -1' })
      limits.push(() => {
        const lim = Math.min(k.max, Math.max(k.min, k.minOf!(p))), frac = (lim - k.min) / (k.max - k.min)
        band.style.width = `calc(${(frac * 100).toFixed(2)}% )`; band.style.display = frac > 0.001 ? 'block' : 'none'
        band.title = `limit ${Math.round(lim)}°`
        if (p[k.key] < lim) { p[k.key] = Math.ceil(lim / k.step) * k.step; input.value = String(p[k.key]); out.textContent = input.value }
      })
    }
    input.addEventListener('input', () => {
      p[k.key] = Number(input.value)
      relimit()
      input.value = String(p[k.key])
      out.textContent = input.value
      write()
      if (k.rebuild) { clearTimeout(rebuildT); rebuildT = window.setTimeout(remount, 250) }
    })
    sectionOf(groups[k.key] ?? T.knobs).append(el('label', { className: 'knob' }, el('span', { textContent: k.label }), out, field))
  }
  relimit()
  let paused = false
  const pause = el('button', { type: 'button', textContent: 'Pauza' })
  pause.setAttribute('aria-pressed', 'false')
  pause.addEventListener('click', () => { paused = !paused; engine?.setPaused(paused); pause.setAttribute('aria-pressed', String(paused)) })
  const reset = el('button', { type: 'button', textContent: T.reset })
  reset.addEventListener('click', () => { location.search = '' })
  const frameB = el('button', { type: 'button', textContent: 'Ramka 9:16' })
  frameB.setAttribute('aria-pressed', String(document.body.classList.contains('frame')))
  frameB.addEventListener('click', () => { const on = document.body.classList.toggle('frame'); frameB.setAttribute('aria-pressed', String(on)) })
  panel.append(el('div', { className: 'actions' }, pause, frameB, reset))
  const toggle = el('button', { type: 'button', id: 'knobsToggle', textContent: T.knobs })
  const sync = () => {
    const open = !document.body.classList.contains('noknobs')
    toggle.setAttribute('aria-expanded', String(open))
    toggle.textContent = open ? T.close : T.knobs
  }
  toggle.addEventListener('click', () => { document.body.classList.toggle('noknobs'); sync() })
  sync()
  document.body.append(toggle)
}
