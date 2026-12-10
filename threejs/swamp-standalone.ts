// Page of the single-file swamp prototype: the scene under the whole window, a caption (dots drawn by the engine,
// or plain text), and the knobs (Polish or English labels from <html lang>, values in the address). ?bare=1 shows only the stage (for frame
// capture); ?capture=1 does not run the clock and exposes window.__swamp.renderAt(t) for deterministic frames.
import { mountSwamp, CAPTIONS } from './swamp'
import { DEFAULT_PLACE, SWAMP_DEFAULTS, SWAMP_RANGES, parseSwamp, swampQuery, type SwampParams } from './swamp-params'

type Lang = 'pl' | 'en'
const WORDS = {
  pl: {
    labels: {
      tempo: 'Tempo pętli', streak: 'Smugi', light: 'Światło', mist: 'Mgła', ripple: 'Zmarszczki na wodzie', twist: 'Wir w odbiciu',
      spirit: 'Jasność leszego', heat: 'Żar oczu', life: 'Życie leszego', wind: 'Wiatr', veg: 'Grążele (ilość)', leaf: 'Wielkość liści',
      bloom: 'Kwiaty grzybienia', duckweed: 'Rzęsa wodna', strands: 'Pasma roślin na wodzie', sway: 'Falowanie roślin', seed: 'Wariant roślinności',
    } as Record<string, string>,
    groups: ['Ruch i światło', 'Woda i mgła', 'Leszy', 'Roślinność'], other: 'Inne',
    canvas: 'Nocne bagno z punktów; leszy stoi na kładce tylko w odbiciu w wodzie',
    noGl: 'Ta przeglądarka nie ma WebGL, więc scena się tu nie narysuje.',
    show: 'Pokaż suwaki', hide: 'Ukryj suwaki',
    captions: 'Napisy', caption: 'Napis (caption)', capModes: ['z kropek', 'zwykły tekst', 'bez napisów'],
    play: 'Odtwórz', pause: 'Pauza', frame: 'Ramka 9:16', defaults: 'Domyślne', playback: 'Odtwarzanie i kadr',
    another: 'Inne miejsce', journey: 'Podróż wzdłuż kładki', place: 'Miejsce na kładce', placeNo: 'Numer miejsca (place)',
    placeNote: 'Każde załadowanie strony to inne miejsce tej samej kładki; numer jest w adresie, więc link otwiera to samo miejsce. W podróży kamera przenosi się w nowe miejsce w każdym przelocie.',
  },
  en: {
    labels: {
      tempo: 'Loop speed', streak: 'Streaks', light: 'Light', mist: 'Mist', ripple: 'Ripples on the water', twist: 'Vortex in the reflection',
      spirit: 'Leshy brightness', heat: 'Ember eyes', life: 'Leshy life', wind: 'Wind', veg: 'Lily pads (amount)', leaf: 'Leaf size',
      bloom: 'Water lily flowers', duckweed: 'Duckweed', strands: 'Pondweed strands', sway: 'Plant sway', seed: 'Plant variant',
    } as Record<string, string>,
    groups: ['Motion and light', 'Water and mist', 'Leshy', 'Plants'], other: 'Other',
    canvas: 'A night swamp made of dots; the leshy stands on the boardwalk only in its reflection in the water',
    noGl: 'This browser has no WebGL, so the scene cannot be drawn here.',
    show: 'Show knobs', hide: 'Hide knobs',
    captions: 'Captions', caption: 'Caption', capModes: ['dots', 'plain text', 'none'],
    play: 'Play', pause: 'Pause', frame: '9:16 frame', defaults: 'Defaults', playback: 'Playback and frame',
    another: 'Another place', journey: 'Journey along the boardwalk', place: 'Place on the boardwalk', placeNo: 'Place number (place)',
    placeNote: 'Every load is a different place on the same boardwalk; the number is in the address, so a link opens the same place. On the journey the camera moves to a new place in every rush.',
  },
}

/** the knobs in sections (collapsible, open by default); titles come from WORDS[lang].groups */
const GROUPS: (keyof typeof SWAMP_RANGES)[][] = [
  ['tempo', 'streak', 'light', 'wind'],
  ['mist', 'ripple', 'twist'],
  ['spirit', 'heat', 'life'],
  ['veg', 'leaf', 'bloom', 'duckweed', 'strands', 'sway', 'seed'],
]

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...kids)
  return e
}

export function startSwamp(): void {
  const q = new URLSearchParams(location.search)
  const W = WORDS[(document.documentElement.lang === 'en' ? 'en' : 'pl') as Lang]
  const bare = q.get('bare') === '1'
  const manual = q.get('capture') === '1'
  if (bare) document.body.classList.add('bare')
  // ?safe=reels moves the captions into the safe zone of vertical video (Reels, Shorts, TikTok); web is the default
  const safe = q.get('safe') === 'reels' ? 'reels' : 'web'
  if (safe === 'reels') document.body.classList.add('safe-reels')
  const stage = document.getElementById('stage') as HTMLDivElement
  const panel = document.getElementById('panel') as HTMLDivElement
  const canvas = el('canvas')
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', W.canvas)
  stage.append(canvas)
  // the 9:16 frame in the middle of the window: what goes to the MP4; the plain caption lives inside it
  const frame = (document.getElementById('frame') as HTMLDivElement | null) ?? stage
  const plain = el('div', { className: 'plaincap' })
  plain.setAttribute('aria-live', 'off')
  frame.append(plain)
  // the 9:16 frame starts hidden when the page says so (<body class="noframe">); ?frame=1 shows it, ?frame=0 hides it
  const frameHiddenByDefault = document.body.classList.contains('noframe')
  if (q.get('frame') === '0') document.body.classList.add('noframe')
  if (q.get('frame') === '1') document.body.classList.remove('noframe')

  let p: SwampParams = parseSwamp(q)
  // the place along the boardwalk: from the address, otherwise the default place (also for capture, so the MP4 is
  // the same place); "another place" and the journey still move on from there
  const qp = q.get('place')
  const startPlace = qp !== null && /^\d+$/.test(qp) ? Number(qp) : DEFAULT_PLACE
  let travel = !manual && q.get('travel') !== '0'
  const placeOut = el('output')
  const setAddr = (key: string, value: string | null) => {
    const u = new URLSearchParams(location.search)
    if (value === null) u.delete(key); else u.set(key, value)
    const qs = u.toString()
    history.replaceState(null, '', location.pathname + (qs ? `?${qs}` : ''))
  }
  const showPlace = (pl: number) => { placeOut.textContent = String(pl); if (!manual) setAddr('place', String(pl)) }
  const workerSource = document.getElementById('swamp-worker')?.textContent ?? undefined
  const engine = mountSwamp(canvas, () => p, { manual, place: startPlace, travel, workerSource, onPlace: showPlace, safe })
  if (!engine) {
    stage.append(el('p', { className: 'nogl', textContent: W.noGl }))
    return
  }
  ;(window as unknown as { __swamp: unknown }).__swamp = engine
  showPlace(engine.place)
  // the plain caption follows the same timing as the dots
  ;(engine as unknown as { onCaption(f: (form: number[]) => void): void }).onCaption((form) => {
    if (p.caption !== 'plain') { plain.style.opacity = '0'; return }
    let best = -1, v = 0
    form.forEach((f, i) => { if (f > v) { v = f; best = i } })
    if (best >= 0) plain.textContent = CAPTIONS[best][0]
    plain.style.opacity = String(v)
  })
  if (manual) return

  // hide or show the knobs panel; the choice is kept in the address (?knobs=0 / ?knobs=1). A page can start with the
  // panel hidden (<body data-knobs="hidden">, the Experiments post); the lab page starts with it shown.
  const knobs = document.getElementById('knobs')
  if (knobs) {
    const hiddenByDefault = document.body.dataset.knobs === 'hidden'
    const kq = q.get('knobs')
    if (kq === '0' || (kq !== '1' && hiddenByDefault)) document.body.classList.add('noknobs')
    const toggle = el('button', { type: 'button', id: 'knobsToggle' })
    toggle.setAttribute('aria-controls', 'knobs')
    const paintKnobs = () => {
      const hidden = document.body.classList.contains('noknobs')
      toggle.textContent = hidden ? W.show : W.hide
      toggle.setAttribute('aria-expanded', String(!hidden))
    }
    toggle.addEventListener('click', () => {
      document.body.classList.toggle('noknobs')
      const u = new URLSearchParams(location.search)
      // only a choice that differs from the page's default goes into the address
      const hidden = document.body.classList.contains('noknobs')
      if (hidden === hiddenByDefault) u.delete('knobs'); else u.set('knobs', hidden ? '0' : '1')
      const qs = u.toString()
      history.replaceState(null, '', location.pathname + (qs ? `?${qs}` : ''))
      paintKnobs()
    })
    paintKnobs()
    document.body.append(toggle)
  }
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches
  engine.setPaused(paused)
  const controls: (() => void)[] = []
  const sync = () => controls.forEach((f) => f())
  const change = () => {
    const s = swampQuery(p, new URLSearchParams(location.search))
    history.replaceState(null, '', location.pathname + (s ? `?${s}` : ''))
    sync()
  }
  const section = (title: string) => {
    const body = el('div')
    const d = el('details', { open: true }, el('summary', { textContent: title }), body)
    panel.append(d)
    return body
  }
  const placed = new Set(GROUPS.flat())
  const extra = (Object.keys(SWAMP_RANGES) as (keyof typeof SWAMP_RANGES)[]).filter((k) => !placed.has(k))
  const groups: [string, (keyof typeof SWAMP_RANGES)[]][] = GROUPS.map((ks, i) => [W.groups[i], ks])
  if (extra.length) groups.push([W.other, extra])
  for (const [title, keys] of groups) {
    const box = section(title)
    for (const k of keys) {
      const r = SWAMP_RANGES[k]
      const id = `k-${k}`
      const out = el('output')
      const input = el('input', { id, type: 'range', min: String(r.min), max: String(r.max), step: String(r.step) })
      input.addEventListener('input', () => { p = { ...p, [k]: Number(input.value) }; change() })
      controls.push(() => { input.value = String(p[k]); out.textContent = String(p[k]) })
      box.append(el('div', { className: 'knob' }, el('label', { htmlFor: id, textContent: `${W.labels[k]} (${k})` }), out, input))
    }
  }
  const sel = el('select', { id: 'k-caption' })
  for (const [v, t] of [['dots', W.capModes[0]], ['plain', W.capModes[1]], ['off', W.capModes[2]]]) sel.append(el('option', { value: v, textContent: t }))
  sel.addEventListener('change', () => { p = { ...p, caption: sel.value as SwampParams['caption'] }; change() })
  controls.push(() => (sel.value = p.caption))
  section(W.captions).append(el('div', { className: 'knob' }, el('label', { htmlFor: 'k-caption', textContent: W.caption }), sel))
  const pause = el('button', { type: 'button' })
  const paint = () => { pause.textContent = paused ? W.play : W.pause; pause.setAttribute('aria-pressed', String(paused)) }
  pause.addEventListener('click', () => { paused = !paused; engine.setPaused(paused); paint() })
  const frameBtn = el('button', { type: 'button', textContent: W.frame })
  const paintFrame = () => frameBtn.setAttribute('aria-pressed', String(!document.body.classList.contains('noframe')))
  frameBtn.addEventListener('click', () => {
    document.body.classList.toggle('noframe')
    const u = new URLSearchParams(location.search)
    const hidden = document.body.classList.contains('noframe')
    if (hidden === frameHiddenByDefault) u.delete('frame'); else u.set('frame', hidden ? '0' : '1')
    const s = u.toString()
    history.replaceState(null, '', location.pathname + (s ? `?${s}` : ''))
    paintFrame()
  })
  paintFrame()
  const reset = el('button', { type: 'button', textContent: W.defaults })
  reset.addEventListener('click', () => { p = { ...SWAMP_DEFAULTS }; change() })
  section(W.playback).append(el('div', { className: 'actions' }, pause, frameBtn, reset))
  // the place along the boardwalk: another one now, or a journey (a new place in every rush)
  const other = el('button', { type: 'button', textContent: W.another })
  other.addEventListener('click', () => engine.setPlace(1 + Math.floor(Math.random() * 9999)))
  const journey = el('button', { type: 'button', textContent: W.journey })
  const paintJourney = () => journey.setAttribute('aria-pressed', String(travel))
  journey.addEventListener('click', () => { travel = !travel; engine.setTravel(travel); setAddr('travel', travel ? null : '0'); paintJourney() })
  paintJourney()
  const placeBox = section(W.place)
  placeBox.append(
    el('div', { className: 'knob' }, el('span', { textContent: W.placeNo }), placeOut),
    el('p', {}, el('small', { textContent: W.placeNote })),
    el('div', { className: 'actions' }, other, journey),
  )
  paint()
  sync()
}
