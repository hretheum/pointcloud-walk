// Knobs of the generative-form prototypes and their place in the address, the same pattern as params.ts and
// swamp-params.ts: the query string carries only the values that differ from the defaults.

export type FormId = 'contour' | 'flow' | 'voxel' | 'growth'

export interface Knob { key: string; label: string; def: number; min: number; max: number; step: number; rebuild?: boolean }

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
  growth: [...COMMON,
    { key: 'reach', label: 'Zasięg wzrostu (m)', def: 19, min: 12, max: 30, step: 1 },
    { key: 'density', label: 'Gęstość grzybni', def: 1, min: 0.3, max: 2, step: 0.1, rebuild: true }],
}

export function snap(raw: string | null, k: Knob): number {
  if (raw === null || raw.trim() === '') return k.def
  const n = Number(raw)
  if (!Number.isFinite(n)) return k.def
  const c = Math.min(k.max, Math.max(k.min, n))
  return Math.round((k.min + Math.round((c - k.min) / k.step) * k.step) * 1000) / 1000
}

export function parseForm(form: FormId, q: URLSearchParams): Record<string, number> {
  const p: Record<string, number> = {}
  for (const k of FORM_KNOBS[form]) p[k.key] = snap(q.get(k.key), k)
  return p
}

export function formQuery(form: FormId, p: Record<string, number>, base: URLSearchParams): string {
  const out = new URLSearchParams(base)
  for (const k of FORM_KNOBS[form]) {
    if (p[k.key] !== k.def) out.set(k.key, String(p[k.key]))
    else out.delete(k.key)
  }
  return out.toString()
}
