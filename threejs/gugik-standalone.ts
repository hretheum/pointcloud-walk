// The page of one GUGiK place: picks the device profile, loads the place's GGK1 file (phones get the lighter one),
// shows the data credit on screen, then starts the scene with the knobs panel of the growth pages.
import { startForm } from './forms-standalone'
import { mountGugik, parseGGK, detectProfile, isDesktop, knobs, groups } from './gugik-place'
import { PLACES } from './gugik-places'
import type { Streets } from './gugik-route'

export function startGugik(id: string) {
  const cfg = PLACES[id], prof = detectProfile()
  const credit = document.createElement('div'); credit.className = 'credit'
  credit.innerHTML = `<b>${cfg.name}</b><br>${cfg.source ?? 'Źródło danych: GUGiK · ' + cfg.credit.replace(/^GUGiK, /, '')}`
  document.body.append(credit)
  const stage = document.getElementById('stage') as HTMLDivElement
  const wait = document.createElement('p'); wait.className = 'nogl'; wait.textContent = 'Loading the point cloud…'; stage.append(wait)
  const file = `./data/${id}${prof === 'desktop' || prof === 'desktop-mid' ? '' : '-phone'}.bin`
  const streets: Promise<Streets | null> = fetch(`./data/${id}-streets.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
  Promise.all([fetch(file).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer() }), streets]).then(([buf, S]) => {
    if (S) credit.innerHTML += cfg.source ? '<br>Streets: © OpenStreetMap (ODbL)' : '<br>Ulice: © OpenStreetMap (ODbL)'
    wait.remove()
    const data = parseGGK(buf)
    ;(window as unknown as { __gugik: unknown }).__gugik = { id, profile: prof, points: data.n, header: data.hdr }
    const d = (isDesktop(prof) ? cfg.defaults?.desktop : cfg.defaults?.phone) ?? {}
    const placeKnobs = knobs.map((k) => (k.key in d ? { ...k, def: d[k.key] } : k))
    startForm(id, mountGugik(cfg, data, prof, S), { knobs: placeKnobs, groups, label: cfg.label, lang: 'en' })
  }).catch((e) => { wait.textContent = 'Could not load the data (' + String(e) + ').' })
}
