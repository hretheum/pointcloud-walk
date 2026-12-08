// The panel of the downloadable single-file versions (public/pointcloud-files/alley.html, ember.html), built by
// scripts/build-pointcloud-html.mjs together with the engines and params.ts. Plain DOM, no framework: the settings
// are read from and written to the address exactly as on /play/pointcloud, so a link from the page opens the same
// version in the downloaded file too.

import {
  ALLEY_RANGES,
  EMBER_COLORS,
  EMBER_RANGES,
  EMBER_STATES,
  KEYS,
  parseParams,
  randomize,
  toQuery,
  DEFAULTS,
  type LabParams,
  type Range,
  type Scene,
} from './params'

const LABELS: Record<string, string> = {
  twist: 'Twist',
  streak: 'Streaks',
  speed: 'Walking speed',
  glow: 'Light',
  turbulence: 'Turbulence',
  bpm: 'Beat',
  morph: 'Change speed',
  state: 'Shape',
  ember: 'Ember colour',
}
const STATE_LABELS: Record<string, string> = { cycle: 'All in turn', sphere: 'Sphere', twin: 'Twin', plume: 'Plume', torn: 'Torn', burst: 'Burst' }

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...kids)
  return e
}

type Mount = (canvas: HTMLCanvasElement, getProps: () => never) => { setPaused(p: boolean): void; dispose(): void } | null

/** `mount` is mountAlley or mountEmber, passed in by the build so a file carries only its own engine */
export function start(scene: Scene, mount: (canvas: HTMLCanvasElement, getProps: () => never) => ReturnType<Mount>): void {
  const stage = document.getElementById('stage') as HTMLDivElement
  const panel = document.getElementById('panel') as HTMLDivElement
  const canvas = el('canvas')
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', scene === 'alley' ? 'A night walk through a park as a point cloud' : 'A sphere of ash lit from inside')
  stage.append(canvas)

  let p: LabParams = { ...parseParams(new URLSearchParams(location.search)), scene }
  let paused = false
  const engine = mount(canvas, (() => (scene === 'alley' ? p.alley : p.ember)) as () => never)
  if (!engine) {
    stage.append(el('p', { className: 'nogl', textContent: 'This browser has no WebGL, so the scene cannot be drawn here.' }))
    return
  }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) paused = true
  engine.setPaused(paused)

  const controls: (() => void)[] = []
  const sync = () => controls.forEach((f) => f())
  const save = () => {
    const q = new URLSearchParams(toQuery(p))
    q.delete(KEYS.scene)
    history.replaceState(null, '', location.pathname + (q.toString() ? `?${q}` : ''))
  }
  const change = () => {
    save()
    sync()
  }

  const slider = (key: string, r: Range, get: () => number, set: (v: number) => void) => {
    const id = `k-${key}`
    const out = el('output')
    const input = el('input', { id, type: 'range', min: String(r.min), max: String(r.max), step: String(r.step) })
    input.addEventListener('input', () => {
      set(Number(input.value))
      change()
    })
    controls.push(() => {
      input.value = String(get())
      out.textContent = String(get())
    })
    panel.append(el('div', { className: 'knob' }, el('label', { htmlFor: id, textContent: LABELS[key] }), out, input))
  }

  if (scene === 'alley') {
    for (const k of Object.keys(ALLEY_RANGES) as (keyof typeof ALLEY_RANGES)[]) slider(k, ALLEY_RANGES[k], () => p.alley[k], (v) => (p = { ...p, alley: { ...p.alley, [k]: v } }))
  } else {
    for (const k of Object.keys(EMBER_RANGES) as (keyof typeof EMBER_RANGES)[]) slider(k, EMBER_RANGES[k], () => p.ember[k], (v) => (p = { ...p, ember: { ...p.ember, [k]: v } }))
    const sel = el('select', { id: 'k-state' })
    for (const s of EMBER_STATES) sel.append(el('option', { value: s, textContent: STATE_LABELS[s] }))
    sel.addEventListener('change', () => {
      p = { ...p, ember: { ...p.ember, state: sel.value as (typeof EMBER_STATES)[number] } }
      change()
    })
    controls.push(() => (sel.value = p.ember.state))
    panel.append(el('div', { className: 'knob' }, el('label', { htmlFor: 'k-state', textContent: LABELS.state }), sel))
    const sw = el('div', { className: 'swatches', role: 'radiogroup' })
    sw.setAttribute('aria-label', LABELS.ember)
    for (const c of EMBER_COLORS) {
      const r = el('input', { type: 'radio', name: 'color', value: c })
      r.setAttribute('aria-label', c)
      r.addEventListener('change', () => {
        p = { ...p, ember: { ...p.ember, ember: c } }
        change()
      })
      controls.push(() => (r.checked = p.ember.ember === c))
      const l = el('label', { className: 'swatch' }, r)
      l.style.background = c
      sw.append(l)
    }
    panel.append(sw)
  }

  const pause = el('button', { type: 'button' })
  const paintPause = () => {
    pause.textContent = paused ? 'Play' : 'Pause'
    pause.setAttribute('aria-pressed', String(paused))
  }
  pause.addEventListener('click', () => {
    paused = !paused
    engine.setPaused(paused)
    paintPause()
  })
  const random = el('button', { type: 'button', textContent: 'Randomise' })
  random.addEventListener('click', () => {
    p = randomize(p)
    change()
  })
  const reset = el('button', { type: 'button', textContent: 'Defaults' })
  reset.addEventListener('click', () => {
    p = scene === 'alley' ? { ...p, alley: DEFAULTS.alley } : { ...p, ember: DEFAULTS.ember }
    change()
  })
  panel.append(el('div', { className: 'actions' }, pause, random, reset))
  paintPause()
  sync()
}
