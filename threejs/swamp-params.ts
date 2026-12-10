// Knobs of the swamp scene and their place in the address, the same pattern as params.ts: the query string carries
// only the values that differ from the defaults, so a copied link opens exactly the version someone set.

export const CAPTION_MODES = ['dots', 'plain', 'off'] as const
export type CaptionMode = (typeof CAPTION_MODES)[number]

export interface SwampParams {
  /** loop speed (1 = 24 s loop) */
  tempo: number
  /** length of the motion streaks */
  streak: number
  /** brightness of the points */
  light: number
  /** density of the low mist */
  mist: number
  /** strength of the ripples on the water */
  ripple: number
  /** how far the far end of the reflection coils into a vortex near the end of the loop */
  twist: number
  /** brightness of the leshy's body */
  spirit: number
  /** heat of the ember eyes */
  heat: number
  /** how alive the leshy is: breath, weight, head, blinks, fingers, roots (0 = still) */
  life: number
  /** wind over the swamp: reeds, the leshy's antlers, arms, lichen and spores */
  wind: number
  /** how many lily pad clusters (0 = none) */
  veg: number
  /** size of the lily pad leaves */
  leaf: number
  /** share of lily pads with a flower */
  bloom: number
  /** duckweed mats */
  duckweed: number
  /** floating strands of pondweed */
  strands: number
  /** how much the plants move with the water */
  sway: number
  /** variant of the plants (random seed) */
  seed: number
  /** caption made of dots, plain text, or none */
  caption: CaptionMode
}

export const SWAMP_DEFAULTS: SwampParams = { tempo: 1, streak: 1.2, light: 1.1, mist: 1, ripple: 1, twist: 0.3, spirit: 1, heat: 1, life: 1, wind: 1, veg: 1, leaf: 1, bloom: 0.25, duckweed: 0.5, strands: 1, sway: 1, seed: 1, caption: 'dots' }

export interface Range { min: number; max: number; step: number }

export const SWAMP_RANGES: Record<Exclude<keyof SwampParams, 'caption'>, Range> = {
  tempo: { min: 0.25, max: 2, step: 0.05 },
  streak: { min: 0, max: 3, step: 0.05 },
  light: { min: 0.3, max: 2.5, step: 0.05 },
  mist: { min: 0, max: 2.5, step: 0.05 },
  ripple: { min: 0, max: 2, step: 0.05 },
  twist: { min: 0, max: 1.5, step: 0.05 },
  spirit: { min: 0.2, max: 2.5, step: 0.05 },
  heat: { min: 0.2, max: 2, step: 0.05 },
  life: { min: 0, max: 2, step: 0.05 },
  wind: { min: 0, max: 2.5, step: 0.05 },
  veg: { min: 0, max: 3, step: 0.05 },
  leaf: { min: 0.5, max: 2, step: 0.05 },
  bloom: { min: 0, max: 1, step: 0.05 },
  duckweed: { min: 0, max: 1, step: 0.05 },
  strands: { min: 0, max: 3, step: 0.05 },
  sway: { min: 0, max: 2.5, step: 0.05 },
  seed: { min: 1, max: 99, step: 1 },
}

const round = (n: number) => Math.round(n * 1000) / 1000

export function snap(raw: string | null, r: Range, fallback: number): number {
  if (raw === null || raw.trim() === '') return fallback
  const n = Number(raw)
  if (!Number.isFinite(n)) return fallback
  const c = Math.min(r.max, Math.max(r.min, n))
  return round(r.min + Math.round((c - r.min) / r.step) * r.step)
}

export function parseSwamp(q: URLSearchParams): SwampParams {
  const p = { ...SWAMP_DEFAULTS }
  for (const k of Object.keys(SWAMP_RANGES) as (keyof typeof SWAMP_RANGES)[]) p[k] = snap(q.get(k), SWAMP_RANGES[k], SWAMP_DEFAULTS[k])
  const c = q.get('caption')
  if (c === '0' || c === 'no') p.caption = 'off'
  else if ((CAPTION_MODES as readonly string[]).includes(c ?? '')) p.caption = c as CaptionMode
  return p
}

/** query string of the values that differ from the defaults (other keys in the address are kept by the caller) */
export function swampQuery(p: SwampParams, base: URLSearchParams): string {
  const out = new URLSearchParams(base)
  for (const k of Object.keys(SWAMP_DEFAULTS) as (keyof SwampParams)[]) {
    if (p[k] !== SWAMP_DEFAULTS[k]) out.set(k, String(p[k]))
    else out.delete(k)
  }
  return out.toString()
}
