// GUGiK lab: real Polish places from the open LIDAR point clouds of GUGiK (the Head Office of Geodesy and Cartography),
// drawn in the language of the zone (a07-v3): the measured points are the place, the rest is our layer on top.
// Buildings (class 6) are the scanned roofs plus facades raised from the roof outline (airborne scans see roofs, not
// walls), with windows by the place's own rhythm and uneven decay; vegetation (classes 3–5) is a faint layer of dots
// under the glowing succession flora grown where the scan found trees and shrubs; the ground (class 2) is cracked
// asphalt dots. Mycelium spreads over the ground and up the near facades, a few windows smoulder, mutants with ember
// eyes look out of dark windows and stand in the street, and the night soundscape of the zone plays on a tap. The
// camera walks a real street of the place in a closed loop. Data: GGK1 binaries made by gugik/tools/gugik_proc.py.
import { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, type Object3D } from 'three'
import type { Knob } from './forms-params'
import type { Props } from './forms-common'
import { mountKit, Sketch, colonize, cords, hyphae, smoothTree, meander, strandMesh, fillMesh, dotPoints, backdrop, storyAt, setLight, makeRand, vnoise, TAU, type Node, type V3, type RGB } from './growth-kit'
import { cloudObjects, type Cloud, type CloudU } from './growth-district'
import { districtAudio, rms, unlockAudio, releaseAudio, type DistrictAudio } from './growth-district-audio'
import { Flora } from './growth-district-flora'
import { districtMutants, type Spot } from './growth-district-mutants'
import { buildRoute, seeded, type Streets } from './gugik-route'
import { groundTiles, type GroundStyle } from './gugik-ground'
import { PlaceSoundscape, type PlaceSound } from './gugik-audio'

// ---------------------------------------------------------------------------------------------------- the data file
export interface PlaceData {
  hdr: { count: number; centre: [number, number]; crs: string; sheets: string[]; attribution: string; grid: { n: number; cell: number; origin: [number, number] }; [k: string]: unknown }
  n: number; G: number; cell: number; ox: number; oy: number
  ground: Float32Array; roof: Float32Array
  /** local metres: x east, y north, z up (z = 0 at the median ground) */
  x: Float32Array; y: Float32Array; z: Float32Array; cls: Uint8Array; rgb: Uint8Array
}
export function parseGGK(buf: ArrayBuffer): PlaceData {
  const dv = new DataView(buf)
  if (String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)) !== 'GGK1') throw new Error('not a GGK1 file')
  const hl = dv.getUint32(4, true)
  const hdr = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl)))
  let off = 8 + hl
  const G = hdr.grid.n, gg = new Int16Array(buf.slice(off, off + G * G * 4)); off += G * G * 4
  const ground = new Float32Array(G * G), roof = new Float32Array(G * G)
  for (let i = 0; i < G * G; i++) { ground[i] = gg[i] * 0.1; roof[i] = gg[G * G + i] * 0.1 }
  const n = hdr.count, col = (k: number) => new Int16Array(buf.slice(off + k * n * 2, off + (k + 1) * n * 2))
  const qx = col(0), qy = col(1), qz = col(2); off += n * 6
  const cls = new Uint8Array(buf.slice(off, off + n)); off += n
  const rgb = new Uint8Array(buf.slice(off, off + n * 3))
  const x = new Float32Array(n), y = new Float32Array(n), z = new Float32Array(n), [sx, sy, sz] = hdr.scale, [ox, oy, oz] = hdr.offset
  for (let i = 0; i < n; i++) { x[i] = qx[i] * sx + ox; y[i] = qy[i] * sy + oy; z[i] = qz[i] * sz + oz }
  return { hdr, n, G, cell: hdr.grid.cell, ox: hdr.grid.origin[0], oy: hdr.grid.origin[1], ground, roof, x, y, z, cls, rgb }
}

// ---------------------------------------------------------------------------------------------------- places
export interface PlaceCfg {
  id: string; name: string; label: string
  /** wall, roof and ground base colours (linear-ish display values, the shaders add the light) */
  wall: RGB; roofC: RGB; groundC: RGB; vegC: RGB
  /** how much of the scanned photo colour shows through (0..1) */
  rgbMix: number
  /** facade rhythm: storey height, window pitch along the wall, window width and height, sill, plinth; arched tops */
  storey: number; pitch: number; winW: number; winH: number; sill: number; plinth: number; arch: number
  /** the walk: a closed loop of local x,y (east, north) metres along real streets; eye height; look ahead (m) */
  path?: [number, number][]; eye: number; ahead: number
  /** or: walk the street ring round the block nearest to `seed` (its oriented bounding box pushed out by `offset` m) */
  ring?: { seed: [number, number]; offset: number; reverse?: boolean; reach?: number }
  /** a small lean of the gaze toward the facades (+ left, − right) and a portrait override of the eye height */
  lean: number; tallEye: number
  /** surface pattern: brick courses (mortar line every `courses` m) or large-panel joints (`joints` = [panel width, panel height]) */
  courses?: number; joints?: [number, number]
  /** the main square the walk comes back to (wander < 0.5) and the ground surfaces */
  square?: [number, number]; ground?: GroundStyle
  /** the walk stays within routeR metres of routeC (the estate itself, not the roads round it) */
  routeC?: [number, number]; routeR?: number
  /** no walls raised from the roof outline within r metres of c: shells that are the roof down to the ground
   *  (hyperbolic paraboloids) keep only their scanned surface */
  noWalls?: { c: [number, number]; r: number }
  /** walk footpaths too (courtyards, terraces); the data credit line (default: GUGiK) */
  foot?: boolean; source?: string
  /** knob defaults of this place per device class (Eryk's tuning on desktop; phones adapted for readability) */
  defaults?: { desktop?: Record<string, number>; phone?: Record<string, number> }
  /** sheet ids and the scan year for the on-screen credit */
  credit: string
}

// ---------------------------------------------------------------------------------------------------- device profiles
type Profile = 'phone-low' | 'phone-high' | 'desktop-low' | 'desktop-mid' | 'desktop'
const PROFILES: Profile[] = ['phone-low', 'phone-high', 'desktop-low', 'desktop-mid', 'desktop']
export const isDesktop = (p: Profile) => p.startsWith('desktop')
/** ?tier= (or the older ?profile=) forces a tier for testing; otherwise the stored tier, else the device class */
export function detectProfile(): Profile {
  const sp = new URLSearchParams(location.search), q = (sp.get('tier') ?? sp.get('profile')) as Profile | null
  if (q && PROFILES.includes(q)) return q
  try { const s = localStorage.getItem('gugik-profile') as Profile | null; if (s && PROFILES.includes(s)) return s } catch { /* private mode */ }
  const w = Math.min(screen.width, screen.height), coarse = matchMedia('(pointer: coarse)').matches
  const mobileUA = /iPhone|iPad|Android|Mobile/i.test(navigator.userAgent) || (navigator as unknown as { userAgentData?: { mobile?: boolean } }).userAgentData?.mobile === true
  if (!(mobileUA || (coarse && w < 600))) return 'desktop'
  const cores = navigator.hardwareConcurrency || 4, mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 4, dpr = devicePixelRatio || 1
  return cores >= 6 && mem >= 4 && dpr >= 2.5 ? 'phone-high' : 'phone-low'
}
/**
 * What each tier changes. Desktop tiers cut in this order: pixel ratio (maxPr, mpx), then the point budget (k) and
 * the far distance (far: fog grows), then mycelium and plant density (flora) and window smoulder (smoulder).
 * Composition, camera and the viewer's knobs never change.
 */
const PROF = {
  desktop: { bright: 1, floor: 0, facade: 1, k: 1, far: 1, ptK: 1, thick: 1, gain: 1, smoulder: 1, maxPr: undefined as number | undefined, mpx: undefined as number | undefined, hfov: 50, eyeK: 1, maxWin: 45, flora: 1 },
  'desktop-mid': { bright: 1, floor: 0, facade: 0.85, k: 0.85, far: 1.2, ptK: 1.1, thick: 1, gain: 1.05, smoulder: 1, maxPr: 1.25, mpx: 2.0e6, hfov: 50, eyeK: 1, maxWin: 45, flora: 0.9 },
  'desktop-low': { bright: 1, floor: 0, facade: 0.55, k: 0.6, far: 1.6, ptK: 1.3, thick: 1.1, gain: 1.12, smoulder: 0.8, maxPr: 1, mpx: 1.3e6, hfov: 50, eyeK: 1.1, maxWin: 40, flora: 0.6 },
  'phone-high': { bright: 1.7, floor: 0.45, facade: 0.55, k: 0.7, far: 1, ptK: 1.7, thick: 1.4, gain: 1.15, smoulder: 1.25, maxPr: 2, mpx: 1.9e6, hfov: 40, eyeK: 1.35, maxWin: 32, flora: 0.6 },
  'phone-low': { bright: 1.7, floor: 0.45, facade: 0.4, k: 0.5, far: 1, ptK: 1.8, thick: 1.4, gain: 1.2, smoulder: 1.25, maxPr: 1.5, mpx: 1.1e6, hfov: 40, eyeK: 1.35, maxWin: 30, flora: 0.45 },
}
/** the next tier down or up (the whole ladder, phones included); remembered for the next visit */
function nextTier(id: Profile, dir: -1 | 1): Profile | null {
  const i = PROFILES.indexOf(id) + dir
  if (i < 0 || i >= PROFILES.length) return null
  if (dir > 0) { try { if (sessionStorage.getItem('gugik-stepped-up')) return null; sessionStorage.setItem('gugik-stepped-up', '1') } catch { return null } }
  try { localStorage.setItem('gugik-profile', PROFILES[i]) } catch { /* private mode */ }
  return PROFILES[i]
}

// ---------------------------------------------------------------------------------------------------- knobs
export const knobs: Knob[] = [
  { key: 'loop', label: 'Mycelium and recording cycle (s)', def: 110, min: 40, max: 300, step: 5 },
  { key: 'speed', label: 'Walking speed (m/s)', def: 3.2, min: 0.5, max: 12, step: 0.1, rebuild: true },
  { key: 'turnRate', label: 'Turns: sharpness (low = gentle arcs)', def: 1, min: 0.2, max: 3, step: 0.05, rebuild: true },
  { key: 'wander', label: 'Wander: 0 keeps returning to the square, 1 explores', def: 0.55, min: 0, max: 1, step: 0.05, rebuild: true },
  { key: 'cutStyle', label: 'Cut at reversals: 0 hard, 1 with a scan flash', def: 1, min: 0, max: 1, step: 1 },
  { key: 'route', label: 'Route (seed; 0 = random on load)', def: 0, min: 0, max: 99999, step: 1, rebuild: true },
  { key: 'grain', label: 'Ground detail (setts, slabs, kerbs)', def: 1, min: 0, max: 2, step: 0.05, rebuild: true },
  { key: 'eye', label: 'Camera height above the street (m, 0 = the place default)', def: 0, min: 0, max: 40, step: 0.5 },
  { key: 'tilt', label: 'Camera tilt (°): 0 level, −35 down … +15 up', def: -6, min: -35, max: 15, step: 1 },
  { key: 'camFov', label: 'Field of view (°, 0 = auto)', def: 0, min: 0, max: 110, step: 1 },
  { key: 'streak', label: 'Motion streaks', def: 0.15, min: 0, max: 3, step: 0.05 },
  { key: 'scan', label: 'Scan wave', def: 1.6, min: 0, max: 2, step: 0.05 },
  { key: 'gain', label: 'Point brightness', def: 0.8, min: 0.2, max: 3, step: 0.05 },
  { key: 'bright', label: 'Exposure (0 = auto: brighter on phones)', def: 0, min: 0, max: 3, step: 0.05 },
  { key: 'light', label: 'Strand brightness (mycelium, plants)', def: 1.9, min: 0.3, max: 2.5, step: 0.05 },
  { key: 'embers', label: 'Smouldering windows', def: 6, min: 0, max: 14, step: 1, rebuild: true },
  { key: 'smoulder', label: 'Smoulder strength', def: 1.9, min: 0, max: 3, step: 0.05 },
  { key: 'decay', label: 'Decay (marks of time)', def: 1.6, min: 0, max: 2, step: 0.05, rebuild: true },
  { key: 'seed', label: 'World seed', def: 7, min: 1, max: 99, step: 1, rebuild: true },
  { key: 'plants', label: 'Plants (succession)', def: 2, min: 0, max: 2.5, step: 0.05, rebuild: true },
  { key: 'veg', label: 'Scanned vegetation points', def: 0.5, min: 0, max: 1, step: 0.05 },
  { key: 'veins', label: 'Mycelium (density)', def: 2, min: 0.3, max: 2.5, step: 0.05, rebuild: true },
  { key: 'thick', label: 'Strand thickness', def: 0.5, min: 0.4, max: 3, step: 0.05 },
  { key: 'mutants', label: 'Mutants: presence and frequency (0 = none)', def: 1, min: 0, max: 3, step: 0.1 },
  { key: 'mutplan', label: 'Mutants on a fixed schedule along the walk (1: the same windows at the same places on every visit)', def: 0, min: 0, max: 1, step: 1, rebuild: true },
  { key: 'eyes', label: 'Eye glow', def: 3, min: 0, max: 3, step: 0.05 },
  { key: 'ambient', label: 'Volume: night soundscape (bed, sounds, mutations)', def: 0.35, min: 0, max: 1.5, step: 0.05 },
  { key: 'facade', label: 'Facade density (raised from the roof outline)', def: 1, min: 0.2, max: 2, step: 0.05, rebuild: true },
  { key: 'detail', label: 'Scanned cloud density', def: 1, min: 0.1, max: 1, step: 0.05, rebuild: true },
]
export const groups: Record<string, string> = {
  loop: 'Walk and camera', speed: 'Walk and camera', turnRate: 'Walk and camera', wander: 'Walk and camera', cutStyle: 'Walk and camera', route: 'Walk and camera', grain: 'Quality', eye: 'Walk and camera', tilt: 'Walk and camera', camFov: 'Walk and camera', streak: 'Walk and camera', scan: 'Walk and camera',
  gain: 'Light', bright: 'Light', light: 'Light', embers: 'Light', smoulder: 'Light',
  decay: 'Buildings and decay', seed: 'Buildings and decay', facade: 'Buildings and decay',
  plants: 'Vegetation and mycelium', veg: 'Vegetation and mycelium', veins: 'Vegetation and mycelium', thick: 'Vegetation and mycelium',
  mutants: 'Mutants', eyes: 'Mutants', ambient: 'Sound', detail: 'Quality',
}

const soundState = { on: false }
// camera tilt: 0° = level horizon, negative looks down, positive looks up (the old camTilt had exactly this meaning, so
// an old address maps 1:1: ?camTilt=-13 becomes ?tilt=-13, before the knobs are read)
if (typeof location !== 'undefined') { const q = new URLSearchParams(location.search), old = q.get('camTilt'); if (old !== null) { q.delete('camTilt'); if (!q.has('tilt')) q.set('tilt', old); history.replaceState(null, '', '?' + q.toString()) } }
/** the lowest tilt (°) at an eye height: the centre of the view meets the ground no nearer than 6 m ahead */
export const minTilt = (eye: number) => -Math.atan2(eye, 6) * 180 / Math.PI
/** progressive loading: the walk clock survives the swap from the first chunk to the full cloud */
export const resume = { walkT: -1 }
const MOON = [-0.45, 0.75, 0.48]

/** the scene for one place (data already loaded); returns a Mount for startForm */
export function mountGugik(cfg: PlaceCfg, D: PlaceData, profId0: Profile, S: Streets | null = null) {
  return (canvas: HTMLCanvasElement, getProps: () => Props, opts: { capture?: boolean } = {}) => mountKit(canvas, getProps, { ...opts, background: 0x010204 }, (st) => {
    let profId = profId0
    const T0 = performance.now()
    let PR = PROF[profId]
    const P = getProps(), rand = makeRand(P.seed), PR0 = PROF[profId], small = !isDesktop(profId), lite = D.hdr.lod === 'first' ? 0.2 : 1
    st.setBudget(PR.maxPr, PR.mpx)
    const cam = st.persp(55, PR.hfov)
    const U = st.U
    st.scene.add(backdrop(small
      ? 'vec2 c = floor(uv * uRes / 3.0); float s = step(0.998, h21(c)) * h21(c + 5.0); col = mix(vec3(0.07, 0.08, 0.11), vec3(0.006, 0.008, 0.016), smoothstep(0.3, 0.95, uv.y)) + vec3(0.6, 0.65, 0.8) * s * smoothstep(0.55, 0.9, uv.y) * 0.6;'
      : 'vec2 c = floor(uv * uRes / 3.0); float s = step(0.998, h21(c)) * h21(c + 5.0); col = mix(vec3(0.03, 0.035, 0.05), vec3(0.004, 0.005, 0.012), smoothstep(0.35, 0.9, uv.y)) + vec3(0.6, 0.65, 0.8) * s * smoothstep(0.55, 0.9, uv.y) * 0.6;', U))
    const DB = P.decay
    // world: x east, y up, z south (three.js), from data x east, y north, z up
    const W = (x: number, y: number, z: number): V3 => [x, z, -y]
    const { G, cell, ox, oy } = D
    const gIdx = (x: number, y: number) => { const i = Math.max(0, Math.min(G - 1, Math.floor((x - ox) / cell))), j = Math.max(0, Math.min(G - 1, Math.floor((y - oy) / cell))); return j * G + i }
    const groundAt = (x: number, y: number) => D.ground[gIdx(x, y)]
    // the camera's ground: the ground grid blurred over ~4.5 m and read bilinearly, so the eye height glides; reading
    // the raw 0.5 m cells made the camera jump ~10 cm at every cell edge (a vertical judder along the whole walk)
    const gBlur = (() => { const R = Math.max(1, Math.round(2.25 / cell)), A = new Float32Array(G * G), B = new Float32Array(G * G)
      for (let j = 0; j < G; j++) { let s2 = 0; for (let i = -R; i <= R; i++) s2 += D.ground[j * G + Math.max(0, Math.min(G - 1, i))]; for (let i = 0; i < G; i++) { A[j * G + i] = s2 / (2 * R + 1); s2 += D.ground[j * G + Math.min(G - 1, i + R + 1)] - D.ground[j * G + Math.max(0, i - R)] } }
      for (let i = 0; i < G; i++) { let s2 = 0; for (let j = -R; j <= R; j++) s2 += A[Math.max(0, Math.min(G - 1, j)) * G + i]; for (let j = 0; j < G; j++) { B[j * G + i] = s2 / (2 * R + 1); s2 += A[Math.min(G - 1, j + R + 1) * G + i] - A[Math.max(0, j - R) * G + i] } }
      return B })()
    const camGround = (x: number, y: number) => { const fx = Math.max(0, Math.min(G - 1.001, (x - ox) / cell - 0.5)), fy = Math.max(0, Math.min(G - 1.001, (y - oy) / cell - 0.5)), i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j; const g = (a: number, b: number) => gBlur[b * G + a]; return g(i, j) * (1 - u) * (1 - v) + g(i + 1, j) * u * (1 - v) + g(i, j + 1) * (1 - u) * v + g(i + 1, j + 1) * u * v }
    const isB = (i: number, j: number) => i >= 0 && j >= 0 && i < G && j < G && D.roof[j * G + i] > 0
    const lam = (nx: number, ny: number, nz: number) => Math.max(0, nx * MOON[0] + ny * MOON[1] + nz * MOON[2])

    // ---- the walk: arc length along the closed loop (a given path, or the street ring round a block)
    const ringPath = (): [number, number][] => {
      const r = cfg.ring!
      let si = -1, sj = -1, bd = 1e9
      const ci = Math.floor((r.seed[0] - ox) / cell), cj = Math.floor((r.seed[1] - oy) / cell), R = Math.round(30 / cell)
      for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) if (isB(ci + di, cj + dj) && di * di + dj * dj < bd) { bd = di * di + dj * dj; si = ci + di; sj = cj + dj }
      if (si < 0) return [[-40, -40], [40, -40], [40, 40], [-40, 40]]
      const seen = new Uint8Array(G * G), st2 = [sj * G + si], cx: number[] = [], cy: number[] = []
      seen[sj * G + si] = 1
      while (st2.length) { const k = st2.pop()!, i = k % G, j = (k - i) / G; cx.push(ox + (i + 0.5) * cell); cy.push(oy + (j + 0.5) * cell); for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (isB(a, b) && !seen[b * G + a] && Math.hypot(ox + (a + 0.5) * cell - r.seed[0], oy + (b + 0.5) * cell - r.seed[1]) < (r.reach ?? 70)) { seen[b * G + a] = 1; st2.push(b * G + a) } } }
      const n = cx.length, mx = cx.reduce((a, b) => a + b, 0) / n, my = cy.reduce((a, b) => a + b, 0) / n
      let sxx = 0, syy = 0, sxy = 0
      for (let k = 0; k < n; k++) { const dx = cx[k] - mx, dy = cy[k] - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy }
      const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), ax = [Math.cos(th), Math.sin(th)], ay = [-Math.sin(th), Math.cos(th)]
      const pa = cx.map((x, k) => (x - mx) * ax[0] + (cy[k] - my) * ax[1]).sort((a, b) => a - b), pb = cx.map((x, k) => (x - mx) * ay[0] + (cy[k] - my) * ay[1]).sort((a, b) => a - b)
      const q = (arr: number[], f: number) => arr[Math.floor(f * (arr.length - 1))]
      const a0 = q(pa, 0.005) - r.offset, a1 = q(pa, 0.995) + r.offset, b0 = q(pb, 0.005) - r.offset, b1 = q(pb, 0.995) + r.offset
      const pt = (a: number, b: number): [number, number] => [mx + ax[0] * a + ay[0] * b, my + ax[1] * a + ay[1] * b]
      const loop = [pt(a0, b0), pt(a1, b0), pt(a1, b1), pt(a0, b1)]
      return r.reverse ? loop.reverse() : loop
    }
    // street snapping: distance (cells) to the nearest building cell, then every 2 m of the drawn loop slides sideways
    // (up to 9 m) to the middle of the street, and the result is smoothed
    const dist = new Int32Array(G * G).fill(1 << 20)
    {
      const q = new Int32Array(G * G); let h = 0, t = 0
      for (let k = 0; k < G * G; k++) if (D.roof[k] > 0) { dist[k] = 0; q[t++] = k }
      while (h < t) { const k = q[h++], i = k % G, j = (k - i) / G, d = dist[k] + 1; for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) if (a >= 0 && b >= 0 && a < G && b < G && dist[b * G + a] > d) { dist[b * G + a] = d; q[t++] = b * G + a } }
    }
    const clear = (x: number, y: number) => dist[gIdx(x, y)] * cell
    const snap = (raw: [number, number][]): [number, number][] => {
      const out: [number, number][] = []
      for (let i = 0; i < raw.length; i++) {
        const a = raw[i], b = raw[(i + 1) % raw.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 2)), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L
        for (let k = 0; k < n; k++) {
          const x = a[0] + (b[0] - a[0]) * (k / n), y = a[1] + (b[1] - a[1]) * (k / n)
          let best = clear(x, y), bo = 0
          for (let o = -9; o <= 9; o += 0.5) { const c = clear(x - uy * o, y + ux * o) - Math.abs(o) * 0.05; if (c > best + 0.01) { best = c; bo = o } }
          out.push([x - uy * bo, y + ux * bo])
        }
      }
      for (let it = 0; it < 6; it++) { const c = out.map((p) => [...p] as [number, number]); for (let i = 0; i < out.length; i++) { const p = c[(i - 1 + c.length) % c.length], q = c[(i + 1) % c.length]; out[i] = [(p[0] + 2 * c[i][0] + q[0]) / 4, (p[1] + 2 * c[i][1] + q[1]) / 4] } }
      return out
    }
    // OSM vs the scan: find the small shift (±12 m) that puts the drivable streets furthest from the buildings, apply it
    if (S && !(S as unknown as { shifted?: boolean }).shifted) {
      const smp: [number, number][] = []
      for (const e of S.edges) if (e.hw !== 'footway' && e.hw !== 'path') for (let i = 1; i < e.pts.length; i++) { const [ax, ay] = e.pts[i - 1], [bx, by] = e.pts[i], n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 3)); for (let k = 0; k < n; k++) { const x = ax + (bx - ax) * (k / n), y = ay + (by - ay) * (k / n); if (Math.abs(x) < -ox - 15 && Math.abs(y) < -oy - 15) smp.push([x, y]) } }
      let bx2 = 0, by2 = 0, bsc = -1
      for (let sx = -12; sx <= 12; sx += 0.5) for (let sy = -12; sy <= 12; sy += 0.5) { let sc = 0; for (const [x, y] of smp) sc += Math.min(6, dist[gIdx(x + sx, y + sy)] * cell); sc -= smp.length * 0.004 * Math.hypot(sx, sy); if (sc > bsc) { bsc = sc; bx2 = sx; by2 = sy } }
      for (const e of S.edges) e.pts = e.pts.map(([x, y]) => [x + bx2, y + by2])
      S.nodes = S.nodes.map(([x, y]) => [x + bx2, y + by2])
      ;(S as unknown as { shifted?: boolean; shift?: number[] }).shifted = true; (S as unknown as { shift?: number[] }).shift = [bx2, by2]
    }
    const path = S ? [[0, 0], [1, 0]] as [number, number][] : snap(cfg.ring ? ringPath() : cfg.path!), segL: number[] = []
    // the street graph walk (seeded, endless): ?route=N repeats a route; 0 = a fresh one written into the address
    let routeSeed = P.route
    if (S && !routeSeed) { routeSeed = 1 + Math.floor(Math.random() * 99998); if (!opts.capture) { const q = new URLSearchParams(location.search); q.set('route', String(routeSeed)); history.replaceState(null, '', '?' + q.toString()) } P.route = routeSeed }
    const half = -ox
    const route = S ? buildRoute(S, { foot: cfg.foot, seed: routeSeed, speed: P.speed, turnRate: P.turnRate, wander: P.wander, square: cfg.square ?? [0, 0], solid: (x, y) => isB(Math.floor((x - ox) / cell), Math.floor((y - oy) / cell)), inside: (x, y) => Math.abs(x) < half - 12 && Math.abs(y) < half - 12 && Math.hypot(x - (cfg.routeC ?? [0, 0])[0], y - (cfg.routeC ?? [0, 0])[1]) < (cfg.routeR ?? 1e9) }) : null
    // capture only: the grids, the (shifted) street graph and the walk, for offline checks of the path against the scan
    if (opts.capture) (window as unknown as { __gugikGrid: unknown }).__gugikGrid = { G, cell, ox, oy, roof: Array.from(D.roof), edges: S ? S.edges.map((e) => ({ hw: e.hw, pts: e.pts })) : [], route: route ? { x: Array.from(route.x), y: Array.from(route.y), t: Array.from(route.t), cut: Array.from(route.cut) } : null }
    // distance to the streets (or the drawn path) on the grid, for densities and placement
    const sdist = new Float32Array(G * G).fill(1e6)
    {
      const lines: [number, number][][] = S ? S.edges.map((e) => e.pts) : [[...path, path[0]]]
      const q: number[] = []
      for (const L of lines) for (let i = 1; i < L.length; i++) { const [ax, ay] = L[i - 1], [bx, by] = L[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (cell * 0.7))); for (let k = 0; k <= n; k++) { const x = ax + (bx - ax) * (k / n), y = ay + (by - ay) * (k / n); if (x < ox || y < oy || x >= -ox || y >= -oy) continue; const g = gIdx(x, y); if (sdist[g] > 0) { sdist[g] = 0; q.push(g) } } }
      for (let h2 = 0; h2 < q.length; h2++) { const k = q[h2], i = k % G, j = (k - i) / G, d = sdist[k] + cell; for (const [a2, b2] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) if (a2 >= 0 && b2 >= 0 && a2 < G && b2 < G && sdist[b2 * G + a2] > d) { sdist[b2 * G + a2] = d; q.push(b2 * G + a2) } }
    }
    const SP: [number, number][] = []
    if (S) for (const e of S.edges) for (let i = 1; i < e.pts.length; i++) { const [ax, ay] = e.pts[i - 1], [bx, by] = e.pts[i], n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 2)); for (let k = 0; k < n; k++) { const x = ax + (bx - ax) * (k / n), y = ay + (by - ay) * (k / n); if (Math.abs(x) < half && Math.abs(y) < half) SP.push([x, y]) } }
    let Ltot = 0
    for (let i = 0; i < path.length; i++) { const a = path[i], b = path[(i + 1) % path.length]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); segL.push(l); Ltot += l }
    const along = (s: number): [number, number] => { s = ((s % Ltot) + Ltot) % Ltot; for (let i = 0; i < path.length; i++) { if (s <= segL[i]) { const a = path[i], b = path[(i + 1) % path.length], t = s / segL[i]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] } s -= segL[i] } return path[0] }
    const pathD0 = (x: number, y: number) => { let d = 1e9; for (let i = 0; i < path.length; i++) { const a = path[i], b = path[(i + 1) % path.length], vx = b[0] - a[0], vy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy || 1))); d = Math.min(d, Math.hypot(x - a[0] - vx * t, y - a[1] - vy * t)) } return d }

    const pathD = (x: number, y: number) => (x < ox || y < oy || x >= -ox || y >= -oy ? 1e6 : sdist[gIdx(x, y)])
    const alongR = (): [number, number] => (S && SP.length ? SP[Math.floor(rand() * SP.length)] : along(rand() * Ltot))
    void pathD0
    // ---- scanned points by class
    const sP: number[] = [], sC: number[] = [], vP: number[] = [], vC: number[] = []
    const take = Math.max(1, Math.round(1 / Math.max(0.05, P.detail * (small ? 1 : PR.k))))
    const mix = cfg.rgbMix
    /** colours one scanned point into the scan layer (s) or the vegetation layer (v); the same rule for streamed tiles */
    const colourPoint = (c: number, x: number, y: number, z: number, r: number, g: number, b: number, s1: number[], s2: number[], v1: number[], v2: number[]) => {
      const lum = 0.3 * r + 0.59 * g + 0.11 * b
      if (c === 6) {
        // roofs: decay opens holes where the roof has fallen in; the rest is the roof colour with the photo showing through
        if (vnoise(x * 0.35 + 3, y * 0.35, 21) > 0.93 - 0.05 * DB) return
        const k = 2.2 * (0.45 + 0.55 * Math.min(1, lum * 1.6)) * (0.8 + 0.4 * vnoise(x * 0.8, y * 0.8, 4))
        s1.push(x, z, -y); s2.push((cfg.roofC[0] * (1 - mix) + r * 0.25 * mix) * k, (cfg.roofC[1] * (1 - mix) + g * 0.25 * mix) * k, (cfg.roofC[2] * (1 - mix) + b * 0.25 * mix) * k)
      } else if (c === 2) {
        // cracked asphalt: dark dots, the cracks darker still (a net of ridges), lifted slabs a little lighter
        const n1 = vnoise(x * 0.55, y * 0.55, 31), n2 = vnoise(x * 1.7 + 9, y * 1.7, 32)
        const crack = Math.abs(n1 - 0.5) < 0.022 + 0.02 * DB * n2 || Math.abs(n2 - 0.5) < 0.012 * DB
        if (crack && rand() < 0.6) return
        const k = 2.0 * (0.5 + 0.5 * Math.min(1, lum * 1.8)) * (crack ? 0.35 : 0.8 + 0.4 * vnoise(x * 0.25, y * 0.25, 33))
        s1.push(x, z, -y); s2.push(cfg.groundC[0] * k, cfg.groundC[1] * k, cfg.groundC[2] * k)
      } else if (c >= 3 && c <= 5) {
        const k = (0.4 + 0.6 * Math.min(1, z / 14)) * (0.7 + 0.6 * rand())
        v1.push(x, z, -y); v2.push(cfg.vegC[0] * k + g * 0.04 * mix, cfg.vegC[1] * k + g * 0.06 * mix, cfg.vegC[2] * k)
      }
    }
    for (let i = 0; i < D.n; i += take) colourPoint(D.cls[i], D.x[i], D.y[i], D.z[i], D.rgb[i * 3] / 255, D.rgb[i * 3 + 1] / 255, D.rgb[i * 3 + 2] / 255, sP, sC, vP, vC)

    // ---- facades raised from the roof outline: boundary cells of the roof grid, an outward normal from the 5×5 mask
    interface Wall { x: number; y: number; nx: number; ny: number; h0: number; h1: number }
    const walls: Wall[] = []
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      if (!isB(i, j) || (isB(i - 1, j) && isB(i + 1, j) && isB(i, j - 1) && isB(i, j + 1))) continue
      let nx = 0, ny = 0
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) if ((di || dj) && !isB(i + di, j + dj)) { const l = Math.hypot(di, dj); nx += di / l; ny += dj / l }
      const nl = Math.hypot(nx, ny); if (nl < 0.5) continue
      nx /= nl; ny /= nl
      const x = ox + (i + 0.5) * cell + nx * cell * 0.5, y = oy + (j + 0.5) * cell + ny * cell * 0.5
      const h1 = D.roof[j * G + i], h0 = groundAt(x + nx * 1.5, y + ny * 1.5)
      if (h1 - h0 < 2.2) continue
      if (cfg.noWalls && Math.hypot(x - cfg.noWalls.c[0], y - cfg.noWalls.c[1]) < cfg.noWalls.r) continue
      walls.push({ x, y, nx, ny, h0, h1 })
    }
    // straighten the staircase of the 0.5 m grid: each wall sample moves along its normal onto the mean wall line of its
    // neighbours (within 2.5 m, similar normal), so facades read as flat planes instead of zigzag columns
    {
      const hash = new Map<number, Wall[]>(), hk = (x: number, y: number) => Math.floor(x / 3) * 100003 + Math.floor(y / 3)
      for (const w of walls) { const k = hk(w.x, w.y); (hash.get(k) ?? hash.set(k, []).get(k)!).push(w) }
      const moved = walls.map((w) => {
        let sd = 0, sn = 0, nx = 0, ny = 0
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of hash.get(hk(w.x + a * 3, w.y + b * 3)) ?? []) {
          if (o.nx * w.nx + o.ny * w.ny < 0.85 || Math.hypot(o.x - w.x, o.y - w.y) > 2.5) continue
          nx += o.nx; ny += o.ny; sn++
        }
        const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of hash.get(hk(w.x + a * 3, w.y + b * 3)) ?? []) {
          if (o.nx * w.nx + o.ny * w.ny < 0.85 || Math.hypot(o.x - w.x, o.y - w.y) > 2.5) continue
          sd += o.x * nx + o.y * ny
        }
        const d = sd / Math.max(1, sn) - (w.x * nx + w.y * ny)
        return { ...w, x: w.x + nx * d, y: w.y + ny * d, nx, ny }
      })
      walls.splice(0, walls.length, ...moved)
    }
    // window rhythm along each straight wall: the coordinate along the wall is the projection on its tangent
    const fP: number[] = [], fC: number[] = []
    interface Win { c: V3; u: V3; n: V3; w: number; h: number; d: number }
    const winMap = new Map<string, Win>()
    const dens = 40 * PR.facade * P.facade
    // facade budget: dense where a street passes close, thinner elsewhere, scaled to the device's point budget
    const wallN = new Map<Wall, number>(); let wallSum = 0
    for (const w of walls) { const wd = pathD(w.x, w.y), n = cell * (w.h1 - w.h0) * dens * (wd < 70 ? 0.4 + 5 * Math.exp(-wd / 10) : 0.3); wallN.set(w, n); wallSum += n }
    const wallK = Math.min(1, (small ? 0.7e6 : 2.6e6) * lite * Math.min(1.6, P.facade) / Math.max(1, wallSum))
    for (const w of walls) {
      const tx = -w.ny, ty = w.nx, H = w.h1 - w.h0
      const fs = (Math.round(w.x * w.nx + w.y * w.ny) * 7.13) % 100
      const Db = DB * (0.6 + 0.8 * vnoise(w.x * 0.02, w.y * 0.02, 5))
      const N = Math.round(wallN.get(w)! * wallK)
      const l = lam(w.nx, 0, -w.ny)
      const shade = 0.55 + 0.45 * l
      const burnt = (cu: number, k: number) => vnoise(cu * 1.7 + fs, k * 1.3, 11) > 0.82 - 0.12 * Db
      for (let k = 0; k < N; k++) {
        const s = (rand() - 0.5) * cell, v = rand() * H, x = w.x + tx * s, y = w.y + ty * s
        const u = x * tx + y * ty, vv = v - cfg.plinth
        const cu = Math.floor(u / cfg.pitch), du = u - (cu + 0.5) * cfg.pitch, fl = Math.floor(vv / cfg.storey), vk = vv - fl * cfg.storey
        const topOK = vv >= 0 && v < H - 0.9
        let inWin = topOK && Math.abs(du) < cfg.winW / 2 && vk > cfg.sill && vk < cfg.sill + cfg.winH
        if (inWin && cfg.arch > 0) { const r = Math.abs(du) / (cfg.winW / 2); inWin = vk < cfg.sill + cfg.winH - cfg.arch * (1 - Math.sqrt(Math.max(0, 1 - r * r))) }
        // holes where the wall has broken open
        if (vnoise(u * 0.4 + fs, v * 0.4, 6) > 0.93 - 0.05 * Db) continue
        let c: RGB
        if (inWin) {
          if (rand() < 0.9) continue // dark openings: only a few points of frame and glass
          c = [0.05, 0.08, 0.09]
          const key = `${Math.round((w.x * w.nx + w.y * w.ny) / 2)}|${Math.round(Math.atan2(w.ny, w.nx) * 4)}|${cu}|${fl}`
          if (!winMap.has(key)) {
            const wc = (cu + 0.5) * cfg.pitch, sx = x + tx * (wc - u), sy = y + ty * (wc - u)
            winMap.set(key, { c: W(sx, sy, w.h0 + cfg.plinth + fl * cfg.storey + cfg.sill + cfg.winH / 2), u: [tx, 0, -ty], n: [w.nx, 0, -w.ny], w: cfg.winW, h: cfg.winH, d: pathD(sx, sy) })
          }
        } else {
          const stain = 0.75 + 0.35 * vnoise(u * 0.9, v * 0.08, 3), foot = 0.6 + 0.4 * Math.min(1, v / 3)
          let kk = 4 * shade * stain * foot
          if (vnoise(u * 1.3 + fs, 0.5, 8) > 0.6 && v > H * (1 - 0.8 * Db * vnoise(u * 0.7 + fs, 1, 9))) kk *= 0.45 // water streaks from the roof
          if (vk > cfg.sill + cfg.winH && vk < cfg.sill + cfg.winH + 2 && burnt(cu, fl) && Math.abs(du) < cfg.winW * 0.5 * (1 + (vk - cfg.sill - cfg.winH) * 0.7)) kk *= 0.12 // soot above burnt windows
          // window surrounds: a lighter band just outside each opening (lintel, sill, jambs) so the rhythm reads
          const ou = Math.abs(du) - cfg.winW / 2, ov = Math.max(cfg.sill - vk, vk - cfg.sill - cfg.winH)
          if (v > H - 1.0 && v < H - 0.45) kk *= 1.9 // the eaves / cornice line
          if (cfg.courses && (v / cfg.courses) % 1 < 0.16) kk *= 0.5 // brick courses (mortar lines)
          if (cfg.joints && ((u / cfg.joints[0]) % 1 < 0.035 || (vv / cfg.joints[1]) % 1 < 0.04)) kk *= 0.35 // panel joints
          if (topOK && ((ou > 0 && ou < 0.14 && vk > cfg.sill - 0.14 && vk < cfg.sill + cfg.winH + 0.14) || (Math.abs(du) < cfg.winW / 2 + 0.14 && ov > 0 && ov < 0.16))) kk *= 1.7
          c = [cfg.wall[0] * kk, cfg.wall[1] * kk, cfg.wall[2] * kk]
          if (v < (0.5 + 2 * vnoise(u * 0.4 + fs, 0, 3)) * Db) c = [0.05 + c[0] * 0.3, 0.1 + c[1] * 0.4, 0.04 + c[2] * 0.2] // moss at the foot
          else if (vnoise(u * 0.55 + fs, v * 0.55, 6) > 0.74 - 0.1 * Db) c = [c[0] * 0.55 + 0.05, c[1] * 0.55 + 0.045, c[2] * 0.55 + 0.035] // peeling render
        }
        const j = (rand() - 0.5) * 0.08
        fP.push(...W(x + w.nx * j, y + w.ny * j, w.h0 + v)); fC.push(...c)
      }
    }
    const wins = [...winMap.values()]

    // ---- occluders: the roof grid eroded by one cell (so raised facades stay in front) over the ground grid
    {
      const pos = new Float32Array(G * G * 3), idx: number[] = []
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
        const k = j * G + i, inner = isB(i, j) && isB(i - 1, j) && isB(i + 1, j) && isB(i, j - 1) && isB(i, j + 1)
        const h = inner ? D.roof[k] - 0.5 : D.ground[k] - 0.12
        const p = W(ox + (i + 0.5) * cell, oy + (j + 0.5) * cell, h); pos[k * 3] = p[0]; pos[k * 3 + 1] = p[1]; pos[k * 3 + 2] = p[2]
        if (i < G - 1 && j < G - 1) idx.push(k, k + 1, k + G, k + 1, k + G + 1, k + G)
      }
      const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setIndex(idx)
      const m = new Mesh(g, new MeshBasicMaterial({ color: new URLSearchParams(location.search).get("occ") ? 0x802020 : 0x000000, side: 2 })); m.frustumCulled = false; st.scene.add(m)
    }

    // ---- vegetation: trees found as local maxima of the high vegetation, shrubs and grass from the low classes
    const plants = new Sketch(), flora = new Flora(plants, rand)
    const pk = P.plants * PR.flora * (lite < 1 ? 0.35 : 1)
    const TC = 3, TG = Math.ceil((G * cell) / TC), tH = new Float32Array(TG * TG), tX = new Float32Array(TG * TG), tY = new Float32Array(TG * TG)
    const low: [number, number, number][] = []
    for (let i = 0; i < D.n; i++) {
      const c = D.cls[i]
      if (c === 5 || c === 4) { const a = Math.floor((D.x[i] - ox) / TC), b = Math.floor((D.y[i] - oy) / TC); if (a < 0 || b < 0 || a >= TG || b >= TG) continue; const k = b * TG + a, h = D.z[i] - groundAt(D.x[i], D.y[i]); if (h > tH[k]) { tH[k] = h; tX[k] = D.x[i]; tY[k] = D.y[i] } }
      else if (c === 3 && rand() < 0.02) low.push([D.x[i], D.y[i], D.z[i]])
    }
    const trees: { x: number; y: number; h: number; d: number }[] = []
    for (let b = 1; b < TG - 1; b++) for (let a = 1; a < TG - 1; a++) {
      const k = b * TG + a, h = tH[k]; if (h < 3.5) continue
      let top = true; for (let db = -1; db <= 1 && top; db++) for (let da = -1; da <= 1; da++) if ((da || db) && tH[k + db * TG + da] > h) { top = false; break }
      if (top) trees.push({ x: tX[k], y: tY[k], h, d: pathD(tX[k], tY[k]) })
    }
    trees.sort((p, q) => p.d - q.d)
    const owlSpots: V3[] = [], grassSpots: V3[] = []
    const nT = Math.round(Math.min(trees.length, 150 * pk))
    for (const t of trees.slice(0, nT)) {
      const g0 = groundAt(t.x, t.y), base = W(t.x, t.y, g0), r = rand(), h = Math.min(22, t.h * 0.85)
      if (h > 13) flora.mature(base, h); else if (r < 0.4) flora.birch(base, h); else if (r < 0.6) flora.maple(base, h * 0.8); else if (r < 0.75) flora.locust(base, h * 0.75); else if (r < 0.88) flora.aspen(base, h); else flora.pine(base, h)
      if (rand() < 0.4) owlSpots.push(W(t.x, t.y, g0 + h * 0.8))
    }
    const pioneers: ((q: V3) => void)[] = [(q) => flora.grass(q, 0.2 + rand() * 0.35), (q) => flora.moss(q, 0.15 + rand() * 0.2), (q) => flora.dandelion(q), (q) => flora.plantain(q), (q) => flora.mugwort(q), (q) => flora.tansy(q), (q) => flora.goldenrod(q), (q) => flora.nettle(q, 3), (q) => flora.fireweed(q), (q) => flora.burdock(q), (q) => flora.elder(q, 2 + rand() * 2)]
    low.sort((p, q) => pathD(p[0], p[1]) - pathD(q[0], q[1]))
    for (const l of low.slice(0, Math.round(260 * pk))) { const q = W(l[0], l[1], groundAt(l[0], l[1])); pioneers[Math.floor(rand() * pioneers.length)](q); if (rand() < 0.15) grassSpots.push(q) }
    // pioneers in the asphalt cracks along the walk, creepers up the near walls
    for (let i = 0; i < 220 * pk; i++) { const [px, py] = alongR(), a = rand() * TAU, r = 2 + rand() * 9, x = px + Math.cos(a) * r, y = py + Math.sin(a) * r; if (isB(Math.floor((x - ox) / cell), Math.floor((y - oy) / cell))) continue; pioneers[Math.floor(rand() * 4)](W(x, y, groundAt(x, y))) }
    const nearWalls = walls.filter((w) => pathD(w.x, w.y) < 30)
    for (let i = 0; i < 26 * pk && nearWalls.length; i++) { const w = nearWalls[Math.floor(rand() * nearWalls.length)]; flora.creeper(W(w.x, w.y, w.h0), [-w.ny, 0, -w.nx], [w.nx, 0, -w.ny], 3 + rand() * Math.min(9, w.h1 - w.h0), 5) }

    // ---- mycelium: from three tree bases over the ground near the walk, then up the nearest facades
    const net = new Sketch()
    const myc = (y: number): RGB => { const t = Math.min(1, Math.max(0, y / 25)); return [0.92 - 0.3 * t, 0.8 + 0.1 * t, 0.55 + 0.3 * t] }
    const gn: Node[] = []
    const seeds = trees.slice(0, 3).length ? trees.slice(0, 3) : [{ x: path[0][0], y: path[0][1] }]
    for (const t of seeds) gn.push({ p: W(t.x, t.y, groundAt(t.x, t.y) + 0.05), parent: -1, d: 0, kids: 0 })
    const flatG = (p: V3): V3 => [p[0], groundAt(p[0], -p[2]) + 0.05, p[2]]
    const ga: V3[] = []
    for (let i = 0; i < 1800 * P.veins * PR.flora * (lite < 1 ? 0.3 : 1); i++) { const [px, py] = alongR(), a = rand() * TAU, r = Math.sqrt(rand()) * 40, x = px + Math.cos(a) * r, y = py + Math.sin(a) * r; if (x < ox || y < oy || x > -ox || y > -oy || isB(Math.floor((x - ox) / cell), Math.floor((y - oy) / cell))) continue; ga.push(W(x, y, groundAt(x, y) + 0.05)) }
    colonize(gn, 0, ga, { infl: 7, kill: 1.0, step: 0.8, iters: 420, wobble: 0.5, rand, flat: flatG })
    smoothTree(gn, 2, flatG)
    const gnM = meander(gn, { amp: 0.55, freq: 0.6, sub: 2, kink: 0.05, rand, keep: flatG, seed: 3 })
    const arrive = (p: V3) => { let bd = Infinity, g = 0; for (let i = 0; i < gn.length; i += 2) { const d = Math.hypot(gn[i].p[0] - p[0], gn[i].p[2] - p[2]); if (d < bd) { bd = d; g = gn[i].d } } return g + bd }
    const sets: Node[][] = [gnM]
    // facade patches: a 10 m stretch of a near wall as a plane
    const used: Wall[] = []
    for (const w of nearWalls.sort(() => rand() - 0.5)) {
      if (used.length >= Math.round(10 * P.veins * PR.flora)) break
      if (used.some((u) => Math.hypot(u.x - w.x, u.y - w.y) < 14)) continue
      used.push(w)
      const tx = -w.ny, ty = w.nx, off = 0.3, Hh = w.h1 - w.h0
      const at = (s: number, v: number): V3 => W(w.x + tx * s + w.nx * off, w.y + ty * s + w.ny * off, w.h0 + v)
      const fn: Node[] = [{ p: at((rand() - 0.5) * 6, 0.05), parent: -1, d: 0, kids: 0 }]; fn[0].d = arrive(fn[0].p)
      const fa: V3[] = []; for (let i = 0; i < Math.min(300, 10 * Hh * P.veins); i++) fa.push(at((rand() - 0.5) * 10, Math.pow(rand(), 0.8) * Hh))
      const flat = (p: V3): V3 => { const dx = p[0] - w.x, dy = -p[2] - w.y, s = Math.max(-5, Math.min(5, dx * tx + dy * ty)); return at(s, Math.max(0.05, Math.min(Hh, p[1] - w.h0))) }
      colonize(fn, 0, fa, { infl: 3.5, kill: 0.6, step: 0.4, iters: 200, wobble: 0.6, rand, flat })
      smoothTree(fn, 2, flat)
      sets.push(meander(fn, { amp: 0.4, freq: 0.8, sub: 2, kink: 0.06, rand, keep: flat, seed: w.x }))
    }
    const dMax = Math.max(1e-6, ...sets.flatMap((s) => s.map((n) => n.d)))
    const hy = hyphae(net, rand, { curl: 1.8, step: 0.07 })
    for (const s of sets) {
      for (const n of s) n.d /= dMax
      cords(net, s, { col: (n) => myc(n.p[1]), emit: () => 0.8, radius: 4, maxK: 2, w: 0.8 })
      for (const n of s) if (rand() < 0.06 * P.veins) { const a = rand() * TAU; hy.grow(n.p, [Math.cos(a), (rand() - 0.5) * (s === gnM ? 0 : 1.5), Math.sin(a)], n.d, 0.4 + rand() * 1.0, 0.5, myc(n.p[1]), s === gnM ? flatG : (p) => p, 2, 0.45, 0.004) }
    }

    // ---- smouldering windows near the walk, and the mutants' windows
    const nearWins = wins.filter((w) => w.d < 45 && w.c[1] > 2)
    const ember = new Sketch(), lit: Win[] = [], lights: V3[] = []
    for (let i = 0; i < P.embers * 30 && lit.length < P.embers && nearWins.length; i++) { const w = nearWins[Math.floor(rand() * nearWins.length)]; if (!lit.includes(w)) lit.push(w) }
    const wat = (w: Win, a: number, b: number, d: number): V3 => [w.c[0] + w.u[0] * a + w.n[0] * d, w.c[1] + b, w.c[2] + w.u[2] * a + w.n[2] * d]
    for (const w of lit) {
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => wat(w, (a * w.w) / 2, (b * w.h) / 2, -0.19))
      const c: [number, number, number, number] = [1, 0.45, 0.16, 0.13]
      ember.tri(q[0], q[1], q[2], -1, c, q[0]); ember.tri(q[0], q[2], q[3], -1, c, q[0])
      const lo = [[-1, -1], [1, -1], [1, -0.2], [-1, -0.2]].map(([a, b]) => wat(w, (a * w.w) / 2, (b * w.h) / 2, -0.18))
      ember.tri(lo[0], lo[1], lo[2], -1, [1, 0.35, 0.1, 0.16], lo[0]); ember.tri(lo[0], lo[2], lo[3], -1, [1, 0.35, 0.1, 0.16], lo[0])
      lights.push(wat(w, 0, 0, 1.0))
    }
    const winSpots: Spot[] = nearWins.filter((w) => !lit.includes(w)).map((w) => ({ c: w.c, u: w.u, n: w.n, hw: w.w / 2, hh: w.h / 2, kind: 0 as const }))
    const M = districtMutants(winSpots, rand, U.uPx, { maxWin: PR.maxWin, eyeK: PR.eyeK })
    // ?mutplan=1: a fixed schedule tied to the walk, not to chance: every 45 m of the route (one leg, no cut in the next
    // 20 m) one figure appears in a dark window that faces the street ahead, 14–30 m in front and not hidden by a
    // block (checked on the roof grid), for 4.5 s of walk time, 2.5x larger with 1.8x hotter eyes so it reads on a phone (>= 120 px from 30 m in a 1080x1920 frame). It
    // is a pure function of the route and the scan, so a shared ?route=&start=&mutplan=1 shows the same figures live.
    type Planned = ReturnType<typeof M.plan>[number] & { t0: number; scale: number; heatK: number; idx: number }
    const mutPlan: Planned[] = []
    if (route && P.mutplan > 0) {
      const eyeP = P.eye > 0 ? P.eye : cfg.eye
      const hidden = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => { const L = Math.hypot(bx - ax, by - ay), n = Math.ceil(L / (cell * 0.8)); for (let k = 2; k < n - 2; k++) { const f = k / n, x = ax + (bx - ax) * f, y = ay + (by - ay) * f, z = az + (bz - az) * f, g = gIdx(x, y); if (D.roof[g] > 0 && D.roof[g] > z) return true } return false }
      for (let i = 30; i + 25 < route.n; i += 45) {
        let cutSoon = false; for (let k = i; k <= i + 20; k++) if (route.cut[k]) cutSoon = true
        if (cutSoon) continue
        const x = route.x[i], y = route.y[i], hx = route.x[i + 8] - x, hy = route.y[i + 8] - y, hl = Math.hypot(hx, hy) || 1, ux = hx / hl, uy = hy / hl
        const mx = route.x[i + 6], my = route.y[i + 6], mz = groundAt(mx, my) + eyeP
        let best: Spot | null = null, bs = 1e9
        // candidate windows from the wall geometry itself (the same window grid as the facades: column of the pitch,
        // first floor), not from the sampled facade points, so phones and desktops plan the same windows
        const cands: Spot[] = []
        for (const w of walls) { const ddx = w.x - x, ddy = w.y - y, al = ddx * ux + ddy * uy; if (al < 13 || al > 31 || Math.abs(ddx * uy - ddy * ux) > 17 || w.h1 - w.h0 < 7) continue
          const tx = -w.ny, ty = w.nx, u = w.x * tx + w.y * ty, cu = Math.floor(u / cfg.pitch), du = (cu + 0.5) * cfg.pitch - u
          if (Math.abs(du) > cell * 0.5) continue
          cands.push({ c: W(w.x + tx * du, w.y + ty * du, w.h0 + cfg.plinth + cfg.storey + cfg.sill + cfg.winH / 2), u: [tx, 0, -ty], n: [w.nx, 0, -w.ny], hw: cfg.winW / 2, hh: cfg.winH / 2, kind: 0 }) }
        for (const w of cands) {
          const wx = w.c[0], wy = -w.c[2], dx = wx - x, dy = wy - y, along = dx * ux + dy * uy, side = Math.abs(dx * uy - dy * ux)
          if (along < 14 || along > 30 || side > 16) continue
          const facing = (-(dx) * w.n[0] + dy * w.n[2]) / Math.hypot(dx, dy); if (facing < 0.35) continue
          if (hidden(mx, my, mz, wx, wy, w.c[1])) continue
          const sc = Math.abs(along - 20) + side * 0.6
          if (sc < bs) { bs = sc; best = w }
        }
        if (!best) continue
        mutPlan.push({ spot: best, slot: 0, start: 0, dur: 4.5, seed: (i * 7.31) % 50, warm: i % 3 === 0 ? 1 : 0, label: 'route ' + i, x: 0, y: 0, dist: 0, t0: route.t[i], scale: 2.5, heatK: 1.8, idx: i })
      }
    }
    ;(window as unknown as { __gugikMutPlan: unknown }).__gugikMutPlan = mutPlan.map((m) => ({ idx: m.idx, t0: +m.t0.toFixed(2), at: [+m.spot.c[0].toFixed(1), +m.spot.c[1].toFixed(1), +m.spot.c[2].toFixed(1)] }))

    // ---- assemble
    U.uAmb.value = 0.1; U.uFillW.value = 0.05
    const CU: CloudU = { uFloor: { value: 0 }, uDenseD: { value: 14 }, uPtK: { value: 1 }, uGain: { value: 1 }, uScanO: { value: [0, 0, 0] }, uScanR: { value: 0 }, uVel: { value: [0, 0, 0] }, uFogK: { value: 0.014 }, uPx: U.uPx }
    const CV: CloudU = { ...CU, uGain: { value: 1 } }
    const asCloud = (p: number[], c: number[]) => ({ P: new Float32Array(p), C: new Float32Array(c), T: null }) as unknown as Cloud
    const Ue = { ...U, uLight: { value: 1 } }
    let scanObjs: Object3D[] = [], facObjs: Object3D[] = [], vegObjs: Object3D[] = []
    const objs: Object3D[] = [
      ...(scanObjs = cloudObjects(asCloud(sP, sC), U, CU, small ? 0 : 3)), ...(facObjs = cloudObjects(asCloud(fP, fC), U, CU, small ? 0 : 4)), ...(vegObjs = cloudObjects(asCloud(vP, vC), U, CV, 0)),
      fillMesh(ember, Ue, { mode: 'add', pop: 0, depth: true }), strandMesh(net, U, { lit: 0.4, fog: 0.013, depth: true }), dotPoints(net, U, { size: 1.5, depth: true, fog: 0.02 }),
      strandMesh(plants, U, { lit: 0.4, fog: 0.013, depth: true }), ...M.objs,
    ]
    if (new URLSearchParams(location.search).get('top')) { const pk2 = new Sketch(); if (S) { for (const e of S.edges) pk2.line(e.pts.map(([x, y]) => W(x, y, 30)), -1, -1, 2, 2, e.hw === 'footway' || e.hw === 'path' ? [0, 0.6, 1] : [1, 0.9, 0], 1) } else pk2.line([...path, path[0]].map(([x, y]) => W(x, y, groundAt(x, y) + 1)), -1, -1, 3, 3, [1, 0.9, 0], 1)
      // debug: ?top=1&start=S&topn=N also draws the walk from sample S for N metres (magenta), a dot every 10 m
      const q0 = new URLSearchParams(location.search), s0 = Number(q0.get('start') ?? -1), nn = Number(q0.get('topn') ?? 0)
      if (route && s0 >= 0 && nn > 0) { const pts: V3[] = []; for (let k = s0; k < Math.min(route.n, s0 + nn); k++) pts.push(W(route.x[k], route.y[k], 31)); pk2.line(pts, -1, -1, 4, 4, [1, 0.1, 0.9], 1); for (let k = 0; k < pts.length; k += 10) pk2.line([pts[k], [pts[k][0] + 1.5, 31, pts[k][2]]], -1, -1, 6, 6, [1, 1, 1], 1) }
      objs.push(strandMesh(pk2, U, { lit: 1 })) }
    for (const o of objs) { o.frustumCulled = false; st.scene.add(o) }
    // in-place tier switching: point layers are decimated by a draw range (their order is already random), the pixel
    // budget, far fog and smoulder follow the tier; camera, route, audio and the viewer's knobs keep running untouched
    const decim: { g: { setDrawRange(a: number, b: number): void; attributes: { position: { count: number } } }; base: 'k' | 'facade' }[] = []
    for (const [list, base] of [[scanObjs, 'k'], [vegObjs, 'k'], [facObjs, 'facade']] as [Object3D[], 'k' | 'facade'][]) for (const o of list) { const g = (o as unknown as { geometry?: { setDrawRange(a: number, b: number): void; attributes: { position: { count: number } } } }).geometry; if (g && g.attributes.position) decim.push({ g, base }) }
    const applyTier = (t: Profile) => {
      PR = PROF[t]; profId = t
      st.setBudget(PR.maxPr, PR.mpx)
      for (const d of decim) { const f = Math.min(1, d.base === 'facade' ? PR.facade / PR0.facade : PR.k / PR0.k), n = d.g.attributes.position.count; d.g.setDrawRange(0, Math.max(1, Math.floor(n * f))) }
      ;(window as unknown as { __gugikStats: { profile: string } }).__gugikStats.profile = t
    }
    // ground micro-detail streamed in tiles round the camera
    const GT = S && cfg.ground && P.grain > 0 ? groundTiles(S, cfg.ground, groundAt, (x, y) => isB(Math.floor((x - ox) / cell), Math.floor((y - oy) / cell)), DB) : null
    const tiles = new Map<string, Object3D[]>()
    const gDens = (small ? 70 : 170) * P.grain * (lite < 1 ? 0.4 : 1), tileR = small ? 2 : 3
    // streamed scan tiles (64 m, LOD 1..3 on top of the base cloud): nearest first, denser near the camera, dropped far
    // away so memory stays bounded; each tile fades in over ~1 s
    const TI = (D.hdr as unknown as { tiles?: { dir: string; size: number } }).tiles
    const sTiles = new Map<string, { lod: number; objs: Object3D[]; fade: { value: number }; loading: boolean }>()
    let tileIdx: { size: number; nt: number; half: number; tiles: Record<string, number[]> } | null = null
    if (TI && !opts.capture) fetch(`./data/${TI.dir}/index.json`).then((r) => r.json()).then((j) => { tileIdx = j }).catch(() => { /* base only */ })
    const maxLod = small ? 2 : 3, [qsx, qsy, qsz] = D.hdr.scale as unknown as number[], [qox, qoy, qoz] = D.hdr.offset as unknown as number[]
    const streamScan = (px: number, py: number) => {
      if (!tileIdx || !TI) return
      const T = tileIdx, want = (i: number, j: number) => { const cx = -T.half + (i + 0.5) * T.size, cy = -T.half + (j + 0.5) * T.size, d = Math.hypot(cx - px, cy - py); return d < 70 ? maxLod : d < 140 ? Math.min(maxLod, 2) : d < 210 ? 1 : 0 }
      for (const [key, t] of sTiles) { const [i, j] = key.split('_').map(Number), w = want(i, j); if (!t.loading && w < t.lod) { for (const o of t.objs) { st.scene.remove(o); const m = o as unknown as { geometry: { dispose(): void }; material: { dispose(): void } }; m.geometry.dispose(); m.material.dispose() } sTiles.delete(key) } }
      let inflight = [...sTiles.values()].filter((t) => t.loading).length
      const cand = Object.keys(T.tiles).map((key) => { const [i, j] = key.split('_').map(Number); return { key, w: want(i, j), d: Math.hypot(-T.half + (i + 0.5) * T.size - px, -T.half + (j + 0.5) * T.size - py) } }).filter((c) => c.w > (sTiles.get(c.key)?.lod ?? 0)).sort((a2, b2) => a2.d - b2.d)
      for (const c of cand) {
        if (inflight >= 3) break
        const cur = sTiles.get(c.key), lod = (cur?.lod ?? 0) + 1, cnt = T.tiles[c.key][lod - 1]
        const entry = cur ?? { lod: 0, objs: [], fade: { value: 0 }, loading: false }
        entry.loading = true; sTiles.set(c.key, entry); inflight++
        if (!cnt) { entry.lod = lod; entry.loading = false; continue }
        fetch(`./data/${TI.dir}/t_${c.key}_${lod}.bin`).then((r) => r.arrayBuffer()).then((ab) => {
          const m = cnt, dv = new DataView(ab), u8 = new Uint8Array(ab), a1: number[] = [], a2: number[] = [], b1: number[] = [], b2: number[] = []
          for (let q = 0; q < m; q++) colourPoint(u8[m * 6 + q], dv.getInt16(q * 2, true) * qsx + qox, dv.getInt16(m * 2 + q * 2, true) * qsy + qoy, dv.getInt16(m * 4 + q * 2, true) * qsz + qoz, u8[m * 7 + q * 3] / 255, u8[m * 7 + q * 3 + 1] / 255, u8[m * 7 + q * 3 + 2] / 255, a1, a2, b1, b2)
          const F = { ...CU, uGain: { value: 0 } }, FV = { ...CV, uGain: { value: 0 } }
          const os = [...(a1.length ? cloudObjects(({ P: new Float32Array(a1), C: new Float32Array(a2), T: null }) as unknown as Cloud, U, F, 0) : []), ...(b1.length ? cloudObjects(({ P: new Float32Array(b1), C: new Float32Array(b2), T: null }) as unknown as Cloud, U, FV, 0) : [])]
          for (const o of os) { o.frustumCulled = false; st.scene.add(o) }
          entry.objs.push(...os); entry.lod = lod; entry.loading = false
          fades.push({ F, FV, t0: performance.now() })
        }).catch(() => { entry.loading = false })
      }
    }
    const fades: { F: CloudU; FV: CloudU; t0: number }[] = []
    const streamTiles = (px: number, py: number, budget: number) => {
      if (!GT) return
      const ctx = Math.floor(px / GT.TILE), cty = Math.floor(py / GT.TILE)
      for (const [k, os] of tiles) { const [a, b] = k.split(',').map(Number); if (Math.abs(a - ctx) > tileR + 1 || Math.abs(b - cty) > tileR + 1) { for (const o of os) { st.scene.remove(o); const m = o as unknown as { geometry: { dispose(): void }; material: { dispose(): void } }; m.geometry.dispose(); m.material.dispose() } tiles.delete(k) } }
      const want: [number, number, number][] = []
      for (let a = -tileR; a <= tileR; a++) for (let b = -tileR; b <= tileR; b++) { const k = ctx + a + ',' + (cty + b); if (!tiles.has(k) && GT.has(ctx + a, cty + b)) want.push([ctx + a, cty + b, a * a + b * b]) }
      want.sort((p, q) => p[2] - q[2])
      for (const [a, b] of want.slice(0, budget)) {
        const d = Math.hypot(a - ctx, b - cty), { P: gp, C: gc } = GT.build(a, b, gDens * (d <= 1.5 ? 1 : 0.45))
        const os = gp.length ? cloudObjects(({ P: new Float32Array(gp), C: new Float32Array(gc), T: null }) as unknown as Cloud, U, CU, 0) : []
        for (const o of os) { o.frustumCulled = false; st.scene.add(o) }
        tiles.set(a + ',' + b, os)
      }
    }

    // ---- sound (the zone's night, reused): where it comes from
    let audio: DistrictAudio | null = soundState.on ? districtAudio() : null, soundOn = soundState.on, lastPh = -1
    const R0 = Math.max(-ox, -oy)
    const anchors: Record<string, V3[]> = {
      wolves: Array.from({ length: 6 }, (_, i) => [Math.cos(i * 1.05 + 0.3) * 260, 4, Math.sin(i * 1.05 + 0.3) * 260] as V3),
      owls: owlSpots.length ? owlSpots : [[0, 8, 0]], birds: owlSpots.length ? owlSpots : [[0, 8, 0]],
      frogs: low.slice(0, 20).map((l) => W(l[0], l[1], l[2])), grass: grassSpots.length ? grassSpots : [[0, 0, 0]],
      windows: wins.filter(() => rand() < 0.2).slice(0, 80).map((w) => w.c), drips: walls.filter(() => rand() < 0.01).slice(0, 30).map((w) => W(w.x, w.y, w.h0 + 0.4)),
      metal: walls.filter(() => rand() < 0.005).slice(0, 12).map((w) => W(w.x, w.y, w.h1)), buildings: walls.filter(() => rand() < 0.004).slice(0, 20).map((w) => W(w.x, w.y, (w.h0 + w.h1) / 2)),
    }
    if (!anchors.frogs.length) anchors.frogs = [[0, 0, 0]]
    // each place has its own night: the zone's generic voices are switched off (no anchors), the place's own run instead
    const sq = cfg.square ?? [0, 0], few = <T,>(a: T[], n: number) => a.filter(() => rand() < Math.min(1, (n * 3) / Math.max(1, a.length))).slice(0, n)
    const placeAnchors: Record<string, V3[]> = {
      windows: anchors.windows, drips: anchors.drips, square: [W(sq[0], sq[1], groundAt(sq[0], sq[1]))],
      roofs: few(walls, 30).map((w) => W(w.x, w.y, w.h1 + 0.5)), stairs: few(walls, 25).map((w) => W(w.x, w.y, w.h0 + 1.5)),
      mills: few(walls.filter((w) => w.h1 - w.h0 > 9), 20).map((w) => W(w.x, w.y, w.h0 + 4)),
      arcades: few(walls.filter((w) => Math.hypot(w.x - sq[0], w.y - sq[1]) < 90), 20).map((w) => W(w.x, w.y, w.h0 + 2)),
      courts: grassSpots.length ? grassSpots : anchors.frogs, avenues: few(SP.length ? SP : [[0, 0]], 40).map(([x, y]) => W(x, y, groundAt(x, y))),
      water: anchors.frogs,
    }
    if (!placeAnchors.mills.length) placeAnchors.mills = placeAnchors.stairs
    const zoneAnchors: Record<string, V3[]> = {}
    let scape: PlaceSoundscape | null = null
    if (!opts.capture) {
      document.querySelector('.ctl')?.remove()
      const bar = document.createElement('div'); bar.className = 'ctl'
      const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-pressed', 'false')
      b.addEventListener('click', () => {
        if (!audio) audio = districtAudio()
        audio.setAnchors(zoneAnchors)
        soundOn = !soundOn; soundState.on = soundOn; audio.live = soundOn
        if (soundOn) { const au = audio; void unlockAudio(au).then(() => { if (au.ctx.state !== 'running' && soundState.on) { soundOn = false; soundState.on = false; au.live = false; b.textContent = '♪ Sound on (tap again)'; b.setAttribute('aria-pressed', 'false') } }) }
        else { releaseAudio(); const au = audio; au.out.gain.cancelScheduledValues(au.ctx.currentTime); au.out.gain.setValueAtTime(0, au.ctx.currentTime); setTimeout(() => { if (!soundState.on) void au.ctx.suspend() }, 250) }
        b.textContent = soundOn ? '♪ Mute' : '♪ Sound on'; b.setAttribute('aria-pressed', String(soundOn))
      })
      b.textContent = soundOn ? '♪ Mute' : '♪ Sound on'; b.setAttribute('aria-pressed', String(soundOn))
      bar.append(b); document.body.append(bar)
    }
    if (audio) audio.setAnchors(zoneAnchors)
    void anchors
    ;(window as unknown as { __audio: unknown }).__audio = { rms: () => (audio ? rms(audio) : 0), state: () => audio?.ctx.state ?? 'none' }
    ;(window as unknown as { __gugikStats: unknown }).__gugikStats = { osmShift: S ? (S as unknown as { shift?: number[] }).shift : null, route: routeSeed, routeKm: route ? Math.round(route.x.length / 100) / 10 : 0, routeMin: route ? Math.round(route.T / 60) : 0, pathM: Math.round(Ltot), profile: profId, scanned: sP.length / 3, facade: fP.length / 3, veg: vP.length / 3, walls: walls.length, windows: wins.length, trees: trees.length, strands: net.E.length + plants.E.length, buildMs: Math.round(performance.now() - T0), R0 }

    const prof = { slow: 0, fast: 0, t: 0 }
    // random start over the whole walk (every load), or ?start=<metres along the route>; rejected: within 40 m of the
    // data edge, not on a straight stretch of 30 m, a dead end (cut) within 25 m ahead, a wall within 15 m in the gaze;
    // among the good ones prefer a smouldering window and dark windows (mutant spots) in view for the first frame
    let start = 0
    if (route) {
      const qs = new URLSearchParams(location.search).get('start')
      const eyeH = P.eye > 0 ? P.eye : cfg.eye
      const ok = (i: number) => {
        const x = route.x[i], y = route.y[i]
        if (Math.abs(x) > half - 40 || Math.abs(y) > half - 40 || i + 45 >= route.n) return false
        for (let k = i + 1; k <= i + 30; k++) if (route.cut[k]) return false
        const hx = route.x[i + 30] - x, hy = route.y[i + 30] - y, L = Math.hypot(hx, hy)
        if (L < 27) return false // bends: not a straight stretch of 30 m
        const ux = hx / L, uy = hy / L, g0 = groundAt(x, y)
        for (let m = 2; m <= 15; m++) { const a = x + ux * m, b = y + uy * m, k = gIdx(a, b); if (D.roof[k] > 0 && D.roof[k] > g0 + eyeH * 0.8) return false }
        return true
      }
      const score = (i: number) => {
        const x = route.x[i], y = route.y[i], L = Math.hypot(route.x[i + 30] - x, route.y[i + 30] - y) || 1, ux = (route.x[i + 30] - x) / L, uy = (route.y[i + 30] - y) / L
        let sc = Math.random() * 0.5
        for (const q of lights) { const dx = q[0] - x, dy = -q[2] - y, d = Math.hypot(dx, dy); if (d > 8 && d < 50 && (dx * ux + dy * uy) / d > 0.75) sc += 2 }
        for (const w of winSpots) { const dx = w.c[0] - x, dy = -w.c[2] - y, d = Math.hypot(dx, dy); if (d > 8 && d < 30 && (dx * ux + dy * uy) / d > 0.6) sc += 0.05 }
        return sc
      }
      if (qs !== null && Number.isFinite(Number(qs))) start = Math.max(0, Math.min(route.n - 1, Math.round(Number(qs))))
      else {
        let best = -1, bs = -1
        for (let k = 0; k < 600; k++) { const i = Math.floor(Math.random() * Math.max(1, route.n - 50)); if (!ok(i)) continue; const sc = score(i); if (sc > bs) { bs = sc; best = i } }
        start = best >= 0 ? best : 0
      }
    }
    ;(window as unknown as { __gugikRoute: unknown }).__gugikRoute = route
    const T0w = resume.walkT >= 0 && !opts.capture ? resume.walkT : route ? route.t[start] : 0
    let walkT = T0w, scanT0 = -1e9, flash = 0
    ;(window as unknown as { __gugikStats: { start?: number } }).__gugikStats.start = start
    // debugging: ?top=1 looks straight down at the whole crop, ?top=2 from a high corner
    const tv = new URLSearchParams(location.search).get('top'), topView: V3 | null = tv === '1' ? [0, 330, 0.01] : tv === '2' ? [-160, 140, 160] : null
    const smoothDir = (s: number): [number, number] => { let dx = 0, dy = 0; for (const o of [-6, -3, 0, 3, 6, 9, 12]) { const a = along(s + o), b = along(s + o + 2); dx += b[0] - a[0]; dy += b[1] - a[1] } const l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l] }
    return (phase, p) => {
      const sStory = storyAt(phase, 0.1)
      U.uFront.value = sStory.front; U.uRetract.value = sStory.retract
      U.uLight.value = p.light; U.uThick.value = p.thick * PR.thick; U.uGlowK.value = 0.8
      const br = (k: number) => 0.55 + 0.25 * Math.sin(phase * TAU * (3 + k) + k * 1.7) * Math.sin(phase * TAU * 7 + k)
      Ue.uLight.value = p.smoulder * PR.smoulder * br(0)
      for (let i = 0; i < 4; i++) { const q = lights[i]; if (q) setLight(U, i, q, [0.9 * p.smoulder * br(i), 0.35 * p.smoulder * br(i), 0.12 * p.smoulder * br(i)], 0.35); else setLight(U, i, [0, -999, 0], [0, 0, 0], 1) }
      if (!opts.capture && !new URLSearchParams(location.search).get('profile') && !new URLSearchParams(location.search).get('tier')) { const now = performance.now(); if (prof.t) { const ms = now - prof.t, f = 1000 / Math.max(1, ms); prof.slow = f < 40 ? prof.slow + ms : 0; prof.fast = f > 57 ? prof.fast + ms : 0; if (prof.slow > 3000) { prof.slow = 0; const t = nextTier(profId, -1); if (t) applyTier(t) } else if (prof.fast > 6000) { prof.fast = -1e12; const t = nextTier(profId, 1); if (t) applyTier(t) } } prof.t = now }
      const loopS = p.loop || 100, dtN = Math.max(0.001, (((phase - lastPh) % 1 + 1) % 1) * loopS)
      if (audio && soundOn && lastPh >= 0) { audio.mix(p.ambient > 0 ? 1 : 0, p.ambient, 0, p.ambient); if (dtN < 0.5) audio.update(0, 0, 0.6, 0.5 + 0.5 * Math.sin(phase * TAU * 3), dtN) }
      lastPh = phase
      // the walk: position on the loop, gaze smoothed along the street, a slight lean toward the facades
      const { w, h } = st.size(), portrait = h > w * 1.15
      // the walk: on the street graph by time (capture: time = the loop phase, so a clip repeats), else the drawn loop
      const Tprev = walkT
      walkT = opts.capture ? T0w + phase * loopS : walkT + Math.min(0.25, dtN)
      if (!opts.capture) resume.walkT = walkT
      const s = phase * Ltot
      let px: number, py: number, dx: number, dy: number, ri = 0
      let gzx: number, gzy: number
      if (route) { const r = route.at(walkT); px = r.x; py = r.y; dx = r.dx; dy = r.dy; ri = r.i; gzx = r.gx; gzy = r.gy } else { [px, py] = along(s); [dx, dy] = smoothDir(s); gzx = dx; gzy = dy }
      const cutNow = route ? route.cutBetween(Tprev, walkT) : false
      if (cutNow) { scanT0 = walkT; flash = p.cutStyle >= 0.5 ? 3 : 0 }
      // capture: every ground tile round the camera is built before the frame is drawn (a frame never waits on streaming)
      streamTiles(px, py, opts.capture || !tiles.size ? 49 : 1); streamScan(px, py)
      const eye = p.eye > 0 ? p.eye : portrait ? cfg.tallEye : cfg.eye
      const gz = camGround(px, py)
      st.setFov(p.camFov > 0 ? p.camFov : 55, p.camFov > 0 ? Math.min(p.camFov, PR.hfov) : PR.hfov)
      const pos = W(px, py, gz + eye + 0.04 * Math.sin(phase * TAU * 40))
      cam.position.set(...pos)
      const lean = Number(new URLSearchParams(location.search).get('lean') ?? cfg.lean)
      const lx = gzx * Math.cos(lean) - gzy * Math.sin(lean), ly = gzx * Math.sin(lean) + gzy * Math.cos(lean)
      const pitch = (Math.max(p.tilt, minTilt(eye)) * Math.PI) / 180
      const tg = W(px + lx * cfg.ahead * Math.cos(pitch), py + ly * cfg.ahead * Math.cos(pitch), gz + eye + Math.sin(pitch) * cfg.ahead)
      cam.lookAt(...tg)
      ;(window as unknown as { __cam: unknown }).__cam = { pos, tg, gz, px, py, g00: groundAt(0, 0), roofHere: D.roof[gIdx(px, py)], idx: gIdx(px, py), ij: [Math.floor((px - ox) / cell), Math.floor((py - oy) / cell)], G, cell, ox, oy }
      if (topView) { cam.position.set(topView[0], topView[1], topView[2]); cam.lookAt(0, 0, 0) }
      cam.updateMatrixWorld()
      // street figures stand on the walk well ahead, facing the walker
      const streetSp: Spot[] = []
      for (let k = 0; k < 8; k++) { const [qx, qy] = route ? route.ahead(ri, 25 + k * 6) : along(s + 25 + k * 6), side = k % 2 ? 2.5 : -2.5, cx = qx + -dy * side, cy = qy + dx * side, nx = px - cx, ny = py - cy, nl = Math.hypot(nx, ny) || 1; streetSp.push({ c: W(cx, cy, groundAt(cx, cy)), u: [-ny / nl, 0, -nx / nl], n: [nx / nl, 0, -ny / nl], hw: 1, hh: 1, kind: 2 }) }
      if (mutPlan.length) { const BIG = 1e6, live = mutPlan.filter((m) => walkT >= m.t0 && walkT < m.t0 + m.dur).map((m) => ({ ...m, start: m.t0 / BIG })); M.planned(walkT / BIG, BIG, cam, p.eyes, live) }
      else M.update(Math.min(0.5, dtN), cam, p.mutants, p.eyes, () => streetSp)
      // capture only: what an offline recorder needs to follow the frame (listener, the place's sound anchors, mutants on stage)
      if (opts.capture) (window as unknown as { __gugikCap: unknown }).__gugikCap = { walkT, cut: cutNow, pos, fwd: [lx, 0, -ly], anchors: placeAnchors, ambient: p.ambient, mutants: M.state() }
      if (audio && soundOn) { audio.night(Math.min(0.5, dtN), pos, [lx, 0, -ly]); if (!scape || scape.a !== audio) scape = new PlaceSoundscape(audio, cfg.id as PlaceSound, placeAnchors); scape.update(Math.min(0.5, dtN), pos, [lx, 0, -ly]) }
      const ex = p.bright > 0 ? p.bright : PR.bright
      CU.uGain.value = p.gain * PR.gain * ex; CU.uFloor!.value = PR.floor; CU.uPtK!.value = PR.ptK; CU.uScanO.value = [pos[0], 0, pos[2]]; CU.uScanR.value = p.scan > 0 ? (walkT - scanT0 < 4 ? (walkT - scanT0) * 22 : ((phase * 6) % 1) * 90) : (walkT - scanT0 < 3 && p.cutStyle >= 0.5 ? (walkT - scanT0) * 22 : 1e4)
      CV.uGain.value = CU.uGain.value * p.veg; CV.uFloor!.value = PR.floor * p.veg; CV.uPtK!.value = PR.ptK; CV.uScanO.value = CU.uScanO.value; CV.uScanR.value = CU.uScanR.value
      CU.uFogK.value = 0.014 * PR.far; CV.uFogK.value = 0.014 * PR.far
      if (topView) { CU.uFogK.value = 0; CV.uFogK.value = 0; CU.uGain.value *= 2 }
      if (flash > 0) { CU.uGain.value *= 1 + flash * 0.5; flash-- }
      { const now = performance.now(); for (let i = fades.length - 1; i >= 0; i--) { const f = fades[i], k = Math.min(1, (now - f.t0) / 1000); f.F.uGain.value = CU.uGain.value * k; f.FV.uGain.value = CV.uGain.value * k } }
      const v = route ? P.speed : Ltot / loopS
      CU.uVel.value = [dx * p.streak * v * 0.25, 0, -dy * p.streak * v * 0.25]
    }
  })
}
