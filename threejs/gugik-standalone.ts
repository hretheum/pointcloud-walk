// The page of one GUGiK place. Progressive: a tiny first chunk (~450 KB: 30 000 evenly thinned points and coarse
// grids) is fetched first and the scene starts on it at once (camera, sound, knobs); the full cloud for the device
// tier loads behind it and replaces it by a cross-fade on a second canvas, the walk clock carrying over. Capture mode
// (?capture=1) loads the full cloud directly, so a recording is deterministic. The data credit stays on screen.
import { startForm } from './forms-standalone'
import { mountGugik, parseGGK, detectProfile, isDesktop, knobs, groups, type PlaceData } from './gugik-place'
import { PLACES } from './gugik-places'
import type { Streets } from './gugik-route'
import type { Props, FormEngine } from './forms-common'

export function startGugik(id: string) {
  const T0 = performance.now()
  const cfg = PLACES[id], prof = detectProfile(), capture = new URLSearchParams(location.search).get('capture') === '1'
  const credit = document.createElement('div'); credit.className = 'credit'
  credit.innerHTML = `<b>${cfg.name}</b><br>${cfg.source ?? 'Źródło danych: GUGiK · ' + cfg.credit.replace(/^GUGiK, /, '')}`
  document.body.append(credit)
  const stage = document.getElementById('stage') as HTMLDivElement
  const wait = document.createElement('p'); wait.className = 'nogl'; wait.textContent = 'Loading the point cloud…'; stage.append(wait)
  const full = `./data/${id}${prof === 'desktop' || prof === 'desktop-mid' ? '' : '-phone'}.bin`
  const get = (f: string) => fetch(f).then((r) => { if (!r.ok) throw new Error(f + ' ' + r.status); return r.arrayBuffer() })
  const streets: Promise<Streets | null> = fetch(`./data/${id}-streets.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
  const timing = { firstDots: 0, full: 0, firstKB: 0, fullKB: 0 }
  ;(window as unknown as { __gugikLoad: unknown }).__gugikLoad = timing
  const fullP = get(full)
  Promise.all([capture ? fullP : get(`./data/${id}-first.bin`).catch(() => fullP), streets]).then(([buf, S]) => {
    if (S) credit.innerHTML += cfg.source ? '<br>Streets: © OpenStreetMap (ODbL)' : '<br>Ulice: © OpenStreetMap (ODbL)'
    wait.remove()
    let data: PlaceData = parseGGK(buf)
    const isFull = capture || data.hdr.lod !== 'first'
    timing.firstKB = Math.round(buf.byteLength / 1024)
    ;(window as unknown as { __gugik: unknown }).__gugik = { id, profile: prof, points: data.n, header: data.hdr }
    const d = (isDesktop(prof) ? cfg.defaults?.desktop : cfg.defaults?.phone) ?? {}
    const placeKnobs = knobs.map((k) => (k.key in d ? { ...k, def: d[k.key] } : k))
    // a proxy engine: the current scene, swapped for the full one when it arrives
    const mount = (canvas: HTMLCanvasElement, getProps: () => Props, opts: { capture?: boolean }): FormEngine | null => {
      let eng = mountGugik(cfg, data, prof, S)(canvas, getProps, opts)
      if (!eng) return null
      if (!timing.firstDots) requestAnimationFrame(() => { timing.firstDots = Math.round(performance.now() - T0) })
      let swapped = isFull || data.hdr.lod !== 'first'
      if (!swapped) fullP.then((fb) => {
        if (swapped) return
        swapped = true
        data = parseGGK(fb); timing.fullKB = Math.round(fb.byteLength / 1024)
        const c2 = document.createElement('canvas'); c2.setAttribute('role', 'img'); c2.setAttribute('aria-label', cfg.label)
        Object.assign(c2.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', opacity: '0', transition: 'opacity 1.4s ease' })
        canvas.after(c2)
        const e2 = mountGugik(cfg, data, prof, S)(c2, getProps, opts)
        if (!e2) { c2.remove(); return }
        requestAnimationFrame(() => requestAnimationFrame(() => { c2.style.opacity = '1'; timing.full = Math.round(performance.now() - T0) }))
        const old = eng; eng = e2
        setTimeout(() => { old.dispose(); canvas.remove(); c2.style.position = ''; c2.style.inset = '' }, 1600)
        ;(window as unknown as { __gugik: { points: number } }).__gugik.points = data.n
      }).catch(() => { /* keep the first chunk */ })
      else if (!timing.full) timing.full = Math.round(performance.now() - T0)
      return { setPaused: (p) => eng.setPaused(p), dispose: () => eng.dispose(), renderAt: (t) => eng.renderAt(t), loop: () => eng.loop() }
    }
    startForm(id, mount, { knobs: placeKnobs, groups, label: cfg.label, lang: 'en' })
  }).catch((e) => { wait.textContent = 'Could not load the data (' + String(e) + ').' })
}
