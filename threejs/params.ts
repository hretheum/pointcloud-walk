// The settings of /play/pointcloud and their place in the address. Every knob of the two scenes has a default, a
// range and a step; the query string carries only the values that differ from the defaults, so the plain address
// opens the scenes as Eryk tuned them and a shared link opens exactly the version someone set. Pure functions only:
// the drawing is in alley.ts and ember.ts, the controls in app/components/play/PointcloudLab.tsx.

export const SCENES = ['alley', 'ember'] as const
export type Scene = (typeof SCENES)[number]

export const EMBER_STATES = ['cycle', 'sphere', 'twin', 'plume', 'torn', 'burst'] as const
export type EmberState = (typeof EMBER_STATES)[number]

/** the ember colours offered as swatches; any other value in the address falls back to the default */
export const EMBER_COLORS = ['#cc1723', '#ff4a12', '#ff8a1f', '#3d7bff', '#b84dff'] as const

export interface AlleyParams {
  /** how far the far end of the alley coils into the vortex at the peak of a cycle */
  twist: number
  /** length of the motion streaks */
  streak: number
  /** walking speed, m/s */
  speed: number
  /** brightness of the points */
  glow: number
}

export interface EmberParams {
  /** brightness of the ember light */
  glow: number
  /** ember colour, one of EMBER_COLORS */
  ember: string
  /** how much the ash flows */
  turbulence: number
  /** tempo of the synthetic beat */
  bpm: number
  /** one shape held, or all of them in turn */
  state: EmberState
  /** speed of the changes between shapes */
  morph: number
}

export interface LabParams {
  scene: Scene
  alley: AlleyParams
  ember: EmberParams
}

/** the values Eryk set on the Claude Design canvas (8 Dec 2026) */
export const ALLEY_DEFAULTS: AlleyParams = { twist: 0.15, streak: 1.9, speed: 1.7, glow: 1.15 }
export const EMBER_DEFAULTS: EmberParams = { glow: 1.7, ember: '#cc1723', turbulence: 2.5, bpm: 150, state: 'twin', morph: 3 }

export interface Range {
  min: number
  max: number
  step: number
}

export const ALLEY_RANGES: Record<keyof AlleyParams, Range> = {
  twist: { min: 0, max: 2, step: 0.05 },
  streak: { min: 0, max: 3, step: 0.05 },
  speed: { min: 0, max: 6, step: 0.1 },
  glow: { min: 0.3, max: 2.5, step: 0.05 },
}

export const EMBER_RANGES: Record<'glow' | 'turbulence' | 'bpm' | 'morph', Range> = {
  glow: { min: 0.2, max: 2.5, step: 0.05 },
  turbulence: { min: 0, max: 2.5, step: 0.05 },
  // 40–160 bpm keeps the peaks of the light under 3 a second (WCAG 2.3.1)
  bpm: { min: 40, max: 160, step: 1 },
  morph: { min: 0.25, max: 3, step: 0.05 },
}

/** query keys: short, readable, unique across both scenes */
export const KEYS = {
  scene: 'scene',
  alley: { twist: 'twist', streak: 'streak', speed: 'speed', glow: 'light' },
  ember: { glow: 'heat', ember: 'color', turbulence: 'turb', bpm: 'bpm', state: 'shape', morph: 'morph' },
} as const

export const DEFAULTS: LabParams = { scene: 'alley', alley: ALLEY_DEFAULTS, ember: EMBER_DEFAULTS }

type Query = URLSearchParams | Record<string, string | string[] | undefined>

function get(q: Query, key: string): string | undefined {
  if (q instanceof URLSearchParams) return q.get(key) ?? undefined
  const v = q[key]
  return Array.isArray(v) ? v[0] : v
}

/** a number inside the range, snapped to its step; anything else gives the fallback */
export function snap(raw: string | undefined, r: Range, fallback: number): number {
  if (raw === undefined || raw.trim() === '') return fallback
  const n = Number(raw)
  if (!Number.isFinite(n)) return fallback
  const clamped = Math.min(r.max, Math.max(r.min, n))
  const steps = Math.round((clamped - r.min) / r.step)
  return round(r.min + steps * r.step)
}

/** rounding that keeps 0.15 as 0.15 after the step arithmetic */
function round(n: number): number {
  return Math.round(n * 1000) / 1000
}

function color(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback
  const hex = (raw.startsWith('#') ? raw : `#${raw}`).toLowerCase()
  return (EMBER_COLORS as readonly string[]).includes(hex) ? hex : fallback
}

export function parseParams(q: Query): LabParams {
  const sceneRaw = get(q, KEYS.scene)
  const scene: Scene = (SCENES as readonly string[]).includes(sceneRaw ?? '') ? (sceneRaw as Scene) : DEFAULTS.scene
  const alley = { ...ALLEY_DEFAULTS }
  for (const k of Object.keys(ALLEY_RANGES) as (keyof typeof ALLEY_RANGES)[]) {
    alley[k] = snap(get(q, KEYS.alley[k]), ALLEY_RANGES[k], ALLEY_DEFAULTS[k])
  }
  const stateRaw = get(q, KEYS.ember.state)
  const ember: EmberParams = {
    glow: snap(get(q, KEYS.ember.glow), EMBER_RANGES.glow, EMBER_DEFAULTS.glow),
    ember: color(get(q, KEYS.ember.ember), EMBER_DEFAULTS.ember),
    turbulence: snap(get(q, KEYS.ember.turbulence), EMBER_RANGES.turbulence, EMBER_DEFAULTS.turbulence),
    bpm: snap(get(q, KEYS.ember.bpm), EMBER_RANGES.bpm, EMBER_DEFAULTS.bpm),
    state: (EMBER_STATES as readonly string[]).includes(stateRaw ?? '') ? (stateRaw as EmberState) : EMBER_DEFAULTS.state,
    morph: snap(get(q, KEYS.ember.morph), EMBER_RANGES.morph, EMBER_DEFAULTS.morph),
  }
  return { scene, alley, ember }
}

/** the query string (without "?") of the values that differ from the defaults; empty for the defaults */
export function toQuery(p: LabParams): string {
  const out = new URLSearchParams()
  if (p.scene !== DEFAULTS.scene) out.set(KEYS.scene, p.scene)
  for (const k of Object.keys(ALLEY_RANGES) as (keyof typeof ALLEY_RANGES)[]) {
    if (p.alley[k] !== ALLEY_DEFAULTS[k]) out.set(KEYS.alley[k], String(p.alley[k]))
  }
  for (const k of Object.keys(KEYS.ember) as (keyof EmberParams)[]) {
    const v = p.ember[k]
    if (v === EMBER_DEFAULTS[k]) continue
    out.set(KEYS.ember[k], k === 'ember' ? String(v).replace('#', '') : String(v))
  }
  return out.toString()
}

function pickIn(r: Range, rand: () => number): number {
  return snap(String(r.min + rand() * (r.max - r.min)), r, r.min)
}

/** new random settings for the scene on screen; the other scene keeps its values */
export function randomize(p: LabParams, rand: () => number = Math.random): LabParams {
  if (p.scene === 'alley') {
    const alley = { ...p.alley }
    for (const k of Object.keys(ALLEY_RANGES) as (keyof typeof ALLEY_RANGES)[]) alley[k] = pickIn(ALLEY_RANGES[k], rand)
    // a walk that stands still is not much of a walk
    alley.speed = Math.max(alley.speed, 0.8)
    alley.glow = Math.max(alley.glow, 0.8)
    return { ...p, alley }
  }
  return {
    ...p,
    ember: {
      glow: Math.max(pickIn(EMBER_RANGES.glow, rand), 0.6),
      ember: EMBER_COLORS[Math.floor(rand() * EMBER_COLORS.length)] ?? EMBER_DEFAULTS.ember,
      turbulence: pickIn(EMBER_RANGES.turbulence, rand),
      bpm: pickIn(EMBER_RANGES.bpm, rand),
      state: EMBER_STATES[Math.floor(rand() * EMBER_STATES.length)] ?? EMBER_DEFAULTS.state,
      morph: pickIn(EMBER_RANGES.morph, rand),
    },
  }
}
