// The page of one GUGiK place: picks the device profile, loads the place's GGK1 file (phones get the lighter one),
// shows the data credit on screen, then starts the scene with the knobs panel of the growth pages.
import { startForm } from './forms-standalone'
import { mountGugik, parseGGK, detectProfile, knobs, groups } from './gugik-place'
import { PLACES } from './gugik-places'
import type { Streets } from './gugik-route'

export function startGugik(id: string) {
  const cfg = PLACES[id], prof = detectProfile()
  const credit = document.createElement('div'); credit.className = 'credit'
  credit.innerHTML = `<b>${cfg.name}</b><br>Źródło danych: GUGiK · ${cfg.credit.replace(/^GUGiK, /, '')}`
  document.body.append(credit)
  const stage = document.getElementById('stage') as HTMLDivElement
  const wait = document.createElement('p'); wait.className = 'nogl'; wait.textContent = 'Wczytuję chmurę punktów…'; stage.append(wait)
  const file = `./data/${id}${prof === 'desktop' ? '' : '-phone'}.bin`
  const streets: Promise<Streets | null> = fetch(`./data/${id}-streets.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
  Promise.all([fetch(file).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer() }), streets]).then(([buf, S]) => {
    if (S) credit.innerHTML += '<br>Ulice: © OpenStreetMap (ODbL)'
    wait.remove()
    const data = parseGGK(buf)
    ;(window as unknown as { __gugik: unknown }).__gugik = { id, profile: prof, points: data.n, header: data.hdr }
    const d = (prof === 'desktop' ? cfg.defaults?.desktop : cfg.defaults?.phone) ?? {}
    const placeKnobs = knobs.map((k) => (k.key in d ? { ...k, def: d[k.key] } : k))
    startForm(id, mountGugik(cfg, data, prof, S), { knobs: placeKnobs, groups, label: cfg.label })
  }).catch((e) => { wait.textContent = 'Nie udało się wczytać danych (' + String(e) + ').' })
}
