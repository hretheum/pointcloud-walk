// Knobs of the generative-form prototypes and their place in the address, the same pattern as params.ts and
// swamp-params.ts: the query string carries only the values that differ from the defaults.

export type FormId = 'contour' | 'flow' | 'voxel' | 'growth'

export interface Knob { key: string; label: string; def: number; min: number; max: number; step: number; rebuild?: boolean
  /** a live lower limit from the other knobs (e.g. tilt vs eye height): the track below it is greyed, the thumb clamped */
  minOf?: (p: Record<string, number>) => number }

/** panel sections of the growth knobs (other forms show one section) */
export const GROUPS: Record<string, string> = {
  loop: 'Cykl i kamera', push: 'Cykl i kamera', light: 'Cykl i kamera',
  lamp: 'Światło', moon: 'Światło', ambient: 'Światło', shadow: 'Światło', haze: 'Światło',
  origin: 'Grzybnia', veins: 'Grzybnia', reach: 'Grzybnia', seg: 'Grzybnia', wobble: 'Grzybnia', detail: 'Grzybnia', fine: 'Grzybnia', curl: 'Grzybnia', fuse: 'Grzybnia', seed: 'Grzybnia', mat: 'Grzybnia', under: 'Grzybnia',
  crown: 'Rośliny', flora: 'Rośliny', species: 'Rośliny', plantHue: 'Rośliny', wind: 'Rośliny',
  thick: 'Rysunek', glow: 'Rysunek', bloom: 'Rysunek', dof: 'Rysunek',
}

const COMMON: Knob[] = [
  { key: 'loop', label: 'Długość pętli (s)', def: 10, min: 8, max: 12, step: 0.5 },
  { key: 'light', label: 'Jasność', def: 1, min: 0.3, max: 2.5, step: 0.05 },
]

export const FORM_KNOBS: Record<FormId, Knob[]> = {
  contour: [...COMMON,
    { key: 'spacing', label: 'Odstęp poziomic (m)', def: 0.14, min: 0.05, max: 0.4, step: 0.01 },
    { key: 'sweep', label: 'Siła skanu', def: 1, min: 0, max: 2, step: 0.05 }],
  flow: [...COMMON,
    { key: 'threads', label: 'Gęstość nici', def: 1, min: 0.3, max: 2, step: 0.1, rebuild: true },
    { key: 'pulse', label: 'Fale na pętlę', def: 3, min: 1, max: 6, step: 1 },
    { key: 'base', label: 'Widoczność całych nici', def: 0.22, min: 0, max: 1, step: 0.02 }],
  voxel: [...COMMON,
    { key: 'size', label: 'Rozmiar wokseli (m)', def: 0.22, min: 0.12, max: 0.5, step: 0.02, rebuild: true },
    { key: 'gap', label: 'Szczelina', def: 0.08, min: 0, max: 0.4, step: 0.02 }],
  growth: [
    { key: 'loop', label: 'Cykl: wzrost, chwila, powrót (s)', def: 12, min: 6, max: 30, step: 0.5 },
    { key: 'light', label: 'Jasność', def: 1, min: 0.3, max: 2.5, step: 0.05 },
    { key: 'origin', label: 'Źródło: 0 latarnia, 1 pęknięcie w ścieżce', def: 0, min: 0, max: 1, step: 1, rebuild: true },
    { key: 'veins', label: 'Grzybnia na ziemi (gęstość)', def: 1, min: 0.2, max: 3, step: 0.1, rebuild: true },
    { key: 'crown', label: 'Korony (punkty przyciągania)', def: 1, min: 0.2, max: 3, step: 0.1, rebuild: true },
    { key: 'reach', label: 'Zasięg przyciągania gałęzi (m)', def: 1.0, min: 0.4, max: 3, step: 0.05, rebuild: true },
    { key: 'seg', label: 'Długość odcinka żył (m)', def: 0.08, min: 0.04, max: 0.4, step: 0.01, rebuild: true },
    { key: 'wobble', label: 'Krętość gałęzi', def: 0.15, min: 0, max: 1, step: 0.05, rebuild: true },
    { key: 'detail', label: 'Jakość: ilość cienkich strzępek', def: 0.7, min: 0.1, max: 3, step: 0.05, rebuild: true },
    { key: 'mat', label: 'Kożuch grzybni na ziemi (wachlarze, owocniki, ściółka)', def: 1, min: 0, max: 3, step: 0.05, rebuild: true },
    { key: 'under', label: 'Sieć pod ziemią (korzenie, ryzomorfy)', def: 1, min: 0, max: 3, step: 0.05, rebuild: true },
    { key: 'flora', label: 'Roślinność (gęstość)', def: 1, min: 0, max: 3, step: 0.05, rebuild: true },
    { key: 'species', label: 'Mieszanka gatunków (0 trawy i paprocie, 1 wszystkie)', def: 1, min: 0, max: 1, step: 0.05, rebuild: true },
    { key: 'plantHue', label: 'Odcień roślin (stopnie)', def: 110, min: 0, max: 360, step: 1 },
    { key: 'lamp', label: 'Światło latarni', def: 1, min: 0, max: 3, step: 0.05 },
    { key: 'moon', label: 'Księżyc (chłodny kontur)', def: 1, min: 0, max: 2, step: 0.05 },
    { key: 'ambient', label: 'Światło rozproszone', def: 0.16, min: 0, max: 1, step: 0.01 },
    { key: 'shadow', label: 'Cienie (pnie, korony)', def: 0.8, min: 0, max: 1, step: 0.05 },
    { key: 'haze', label: 'Mgiełka i snopy światła', def: 1, min: 0, max: 3, step: 0.05 },
    { key: 'wind', label: 'Wiatr (kołysanie, nasiona)', def: 1, min: 0, max: 3, step: 0.05 },
    { key: 'fine', label: 'Długość strzępek', def: 1, min: 0.3, max: 3, step: 0.05, rebuild: true },
    { key: 'curl', label: 'Skręt strzępek (szum)', def: 0.7, min: 0, max: 4, step: 0.05, rebuild: true },
    { key: 'fuse', label: 'Zrastanie w pętle (m)', def: 0.04, min: 0, max: 0.15, step: 0.005, rebuild: true },
    { key: 'seed', label: 'Ziarno', def: 23, min: 1, max: 99, step: 1, rebuild: true },
    { key: 'thick', label: 'Grubość nici', def: 0.9, min: 0.2, max: 3, step: 0.05 },
    { key: 'glow', label: 'Poświata nici', def: 1, min: 0, max: 3, step: 0.05 },
    { key: 'bloom', label: 'Węzły na końcach (rozmiar)', def: 1, min: 0, max: 3, step: 0.05 },
    { key: 'dof', label: 'Głębia ostrości (rozmycie)', def: 1, min: 0, max: 3, step: 0.05 },
    { key: 'push', label: 'Najazd kamery (m)', def: 4.2, min: 0, max: 10, step: 0.1 },
  ],
}

export function snap(raw: string | null, k: Knob): number {
  if (raw === null || raw.trim() === '') return k.def
  const n = Number(raw)
  if (!Number.isFinite(n)) return k.def
  const c = Math.min(k.max, Math.max(k.min, n))
  return Math.round((k.min + Math.round((c - k.min) / k.step) * k.step) * 1000) / 1000
}

export function parseKnobs(knobs: Knob[], q: URLSearchParams): Record<string, number> {
  const p: Record<string, number> = {}
  for (const k of knobs) p[k.key] = snap(q.get(k.key), k)
  return p
}

export function knobsQuery(knobs: Knob[], p: Record<string, number>, base: URLSearchParams): string {
  const out = new URLSearchParams(base)
  for (const k of knobs) {
    if (p[k.key] !== k.def) out.set(k.key, String(p[k.key]))
    else out.delete(k.key)
  }
  return out.toString()
}

export const parseForm = (form: FormId, q: URLSearchParams) => parseKnobs(FORM_KNOBS[form], q)
export const formQuery = (form: FormId, p: Record<string, number>, base: URLSearchParams) => knobsQuery(FORM_KNOBS[form], p, base)
