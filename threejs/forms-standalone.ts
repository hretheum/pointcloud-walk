// The page of a generative-form prototype: a 9:16 stage, the knobs panel (every value in the address), and the capture
// hooks: ?bare=1 shows only the stage, ?capture=1 stops the clock and exposes window.__forms.renderAt(t).
import { FORM_KNOBS, parseForm, formQuery, type FormId } from './forms-params'
import type { FormEngine, Props } from './forms-common'

type Mount = (canvas: HTMLCanvasElement, getProps: () => Props, opts: { capture?: boolean }) => FormEngine | null

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...kids)
  return e
}

export function startForm(form: FormId, mount: Mount): void {
  const q = new URLSearchParams(location.search)
  const capture = q.get('capture') === '1'
  if (q.get('bare') === '1') document.body.classList.add('bare')
  const stage = document.getElementById('stage') as HTMLDivElement
  const panel = document.getElementById('panel') as HTMLDivElement
  const p = parseForm(form, q)
  let canvas: HTMLCanvasElement
  let engine: FormEngine | null = null
  const remount = () => {
    engine?.dispose()
    canvas?.remove()
    canvas = el('canvas')
    canvas.setAttribute('role', 'img')
    canvas.setAttribute('aria-label', 'Nocna aleja w parku jako forma generatywna')
    stage.append(canvas)
    engine = mount(canvas, () => p, { capture })
    if (!engine) stage.append(el('p', { className: 'nogl', textContent: 'Ta przeglądarka nie ma WebGL, więc scena się tu nie narysuje.' }))
    ;(window as unknown as { __forms: unknown }).__forms = { renderAt: (t: number) => engine?.renderAt(t), loop: () => p.loop, ready: !!engine }
  }
  remount()
  if (!capture && matchMedia('(prefers-reduced-motion: reduce)').matches) engine?.setPaused(true)

  const write = () => history.replaceState(null, '', '?' + formQuery(form, p, new URLSearchParams(location.search)))
  let rebuildT = 0
  for (const k of FORM_KNOBS[form]) {
    const out = el('output', { textContent: String(p[k.key]) })
    const input = el('input', { type: 'range', min: String(k.min), max: String(k.max), step: String(k.step), value: String(p[k.key]) })
    input.setAttribute('aria-label', k.label)
    input.addEventListener('input', () => {
      p[k.key] = Number(input.value)
      out.textContent = input.value
      write()
      if (k.rebuild) { clearTimeout(rebuildT); rebuildT = window.setTimeout(remount, 250) }
    })
    panel.append(el('label', { className: 'knob' }, el('span', { textContent: k.label }), out, input))
  }
  let paused = false
  const pause = el('button', { type: 'button', textContent: 'Pauza' })
  pause.setAttribute('aria-pressed', 'false')
  pause.addEventListener('click', () => { paused = !paused; engine?.setPaused(paused); pause.setAttribute('aria-pressed', String(paused)) })
  const reset = el('button', { type: 'button', textContent: 'Domyślne' })
  reset.addEventListener('click', () => { location.search = '' })
  panel.append(el('div', { className: 'actions' }, pause, reset))
}
