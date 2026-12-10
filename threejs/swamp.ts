// The swamp scene, concept C "Only in the reflection": a night swamp of dots as a laser scan records it (rings around
// each scan position along the boardwalk, shadows behind dead trunks and reed clumps, streaks along the move), dark
// water whose surface is a sparse ring of dots, and the reflection of everything above it mirrored in the shader.
// The leshy stands on the boardwalk only in the reflection: the real boardwalk is empty, and he casts no scan
// shadow on either. His body is a loose cloud of points: a denser core of branches, edges that fray into the mist
// and gather again; two ember eyes glow on purpose. Drops on the water break the reflection with rings.
// Everything is a function of the loop time s (period T), so the loop has no seam and any frame can be rendered
// on demand (renderAt). Procedural, no assets, no network. Drawn with three.js raw shaders like the alley.
import {
  WebGLRenderer, Scene, Camera, Points, LineSegments, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute,
  RawShaderMaterial, Vector4, CustomBlending, AddEquation, OneFactor, DoubleSide, DataTexture, RGBAFormat, UnsignedByteType,
  LinearFilter, NearestFilter,
} from 'three'
import { pickDensity } from './alley'
import type { SwampParams } from './swamp-params'

export interface SwampEngine {
  setPaused(paused: boolean): void
  dispose(): void
  /** draws the frame at loop time t seconds (deterministic) */
  renderAt(t: number): void
  /** loop length in seconds at tempo 1 */
  period: number
}

/** loop length (s), mean dolly speed (m/s); the world repeats every L = V * T metres so the loop has no seam */
const T = 24
const V = 1.25
const L = T * V
const DECK_Y = 0.35
const DECK_W = 0.58
const TAU = Math.PI * 2
/** where the leshy stands on the boardwalk (world z), between two tall mooring posts */
const LZ = 11.5
/** slow dolly while he is there; the rest of the loop length is covered in a streaked rush while he is dissolved */
const V_SLOW = 0.3
const rushWindow = (s: number) => {
  const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
  return sm(20.6, 21.4, s) * (1 - sm(22.4, 23.2, s))
}
const CAM_PATH = (() => {
  const N = 2400, z = new Float64Array(N + 1), spd = new Float64Array(N + 1)
  let rush = 0
  for (let i = 0; i < N; i++) rush += rushWindow((i + 0.5) * T / N) * T / N
  const vr = (L - V_SLOW * T) / rush
  for (let i = 0; i <= N; i++) spd[i] = V_SLOW + vr * rushWindow(i * T / N)
  for (let i = 0; i < N; i++) z[i + 1] = z[i] + (V_SLOW + vr * rushWindow((i + 0.5) * T / N)) * T / N
  return { N, z, spd }
})()
/** camera z and speed at loop time s (z(0) = 0, z(T) = L) */
function camAt(s: number): [number, number] {
  const f = Math.min(CAM_PATH.N, Math.max(0, (s / T) * CAM_PATH.N)), i = Math.min(CAM_PATH.N - 1, Math.floor(f)), t = f - i
  return [CAM_PATH.z[i] + (CAM_PATH.z[i + 1] - CAM_PATH.z[i]) * t, CAM_PATH.spd[i] + (CAM_PATH.spd[i + 1] - CAM_PATH.spd[i]) * t]
}

/** the caption lines, one at a time: [text, start s, end s] */
export const CAPTIONS: [string, number, number][] = [
  ['LESHY — Slavic spirit of forests and swamps.', 1.3, 6.6],
  ['He casts no shadow.', 8.2, 12.6],
  ['Only still water shows him.', 14.6, 19.6],
]

function rng(seed0: number) {
  let seed = seed0
  const rand = () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-9)) * Math.cos(TAU * rand())
  return { rand, gauss }
}

/** the scanner's own light: bright near the boardwalk, falling off sideways */
const lit = (x: number, y: number) => 0.35 + 0.9 * Math.exp(-(x * x) / 10) * (0.6 + 0.4 * Math.exp(-Math.abs(y - 1.4) / 3))
/** marsh gas bubbles */
const BUBBLES = 8
/** bubble spots in view of the slow dolly, on both sides of the boardwalk: x, z, phase, size */
const BUB_SPOTS = [[-1.05, 2.6, 0.05, 1], [1.2, 3.4, 0.37, 0.9], [-1.5, 4.3, 0.61, 1], [-0.95, 5.2, 0.22, 1], [1.45, 6.1, 0.83, 1], [-1.3, 7.0, 0.48, 1.1], [1.0, 8.2, 0.71, 0.9], [-1.8, 9.4, 0.93, 1]]

// world point kinds (shader): 0 solid, 1 water surface, 2 reed (sways), 3 mist (drifts, not mirrored),
// 5 marsh gas bubble (prm = spot index, prm2 = ring angle or -1
// for the dome before it bursts)
function buildWorld(density: number) {
  const { rand, gauss } = rng(11)
  const pts: number[] = []
  // x, y, z, r, g, b, streak, kind, prm, prm2
  const push = (x: number, y: number, z: number, r: number, g: number, b: number, st: number, kind: number, prm = 0, prm2 = 0) => {
    pts.push(x, y, ((z % L) + L) % L, r, g, b, st, kind, prm, prm2)
  }
  const STATION = 3
  const occ: { x: number; z: number; r: number; top: number }[] = []

  // hummocks: low islands of mud and grass {x, z, r, h}
  const hum: { x: number; z: number; r: number; h: number }[] = []
  for (let i = 0; i < 26; i++) {
    const side = rand() < 0.5 ? -1 : 1
    hum.push({ x: side * (1.6 + rand() * 6.5), z: rand() * L, r: 0.5 + rand() * 1.2, h: 0.08 + rand() * 0.18 })
  }
  const humAt = (x: number, z: number) => {
    let best = -1
    for (const h of hum) {
      let dz = z - h.z; dz -= Math.round(dz / L) * L
      const d = Math.hypot(x - h.x, dz) / h.r
      if (d < 1) best = Math.max(best, h.h * (1 - d * d))
    }
    return best
  }
  const deck = buildDeck(DECK_SEED)
  // a point on a plank: colour from the plank's state, grain along its length, moss near edges and gaps, glints when wet
  const plankPoint = (p: Plank, x: number, z: number, kMul: number, st0 = 0.6) => {
    const st = DECK_STATES[p.state]
    if (st.keep < 1 && rand() > st.keep) return
    const t = (z - p.z0) / (p.z1 - p.z0)
    const grain = 0.5 + 0.5 * Math.sin(t * TAU * st.rings + Math.sin(x * 3.1 + p.ph * 5) * 1.6 + Math.sin(x * 17 + p.ph * 2) * 0.25)
    const edge = Math.min(t, 1 - t) * (p.z1 - p.z0)
    const end = Math.min(x - p.xl, p.xr - x)
    const patch = 0.5 + 0.5 * Math.sin(x * 6.3 + p.ph * 9) * Math.sin(z * 23 + p.ph * 4)
    const moss = Math.min(1, st.moss + 0.55 * Math.exp(-edge / 0.025) + 0.4 * Math.exp(-end / 0.08)) * patch
    const y = DECK_Y + p.dy + p.roll * x + rand() * 0.008 - (p.state === 3 ? rand() * 0.012 : 0)
    // each plank has its own tone; worn edges catch the light, so the gaps read as dark lines between planks
    const k = 0.62 * lit(x, DECK_Y) * kMul * (1 + st.grain * (grain - 0.5)) * p.tone * (edge < 0.014 ? 1.35 : 1)
    if (rand() < moss) {
      // moss is its own colour, a little raised and denser
      const km = k * (0.75 + rand() * 0.3)
      push(x, y + 0.004 + rand() * 0.012, z, 0.36 * km, 0.56 * km, 0.26 * km, st0, 0)
      return
    }
    if (st.glint > 0 && rand() < st.glint) {
      push(x, y, z, 0.95 * k * 1.5, 0.95 * k * 1.5, 0.9 * k * 1.5, st0, 0)
      return
    }
    push(x, y, z, st.col[0] * k, st.col[1] * k, st.col[2] * k, st0, 0)
  }

  // a surface point under the scanner: boardwalk plank, hummock or water
  const surfacePoint = (x: number, z: number, kMul: number) => {
    if (Math.abs(x) > 9) return
    const p = deck.at(x, z)
    if (p) { plankPoint(p, x, z, kMul * 0.6, 0.3); return }
    // gaps between planks: nothing comes back; a missing plank shows the water
    if (Math.abs(x) < DECK_W + 0.05 && !deck.holeAt(z)) return
    const hy = humAt(x, z)
    if (hy > 0) {
      const k = 0.4 * lit(x, hy) * kMul
      push(x, hy + rand() * 0.03, z, 0.55 * k, 0.56 * k, 0.4 * k, 0.8, 0)
      return
    }
    // water: weak, cold returns
    if (rand() < 0.45) return
    const k = 0.2 * lit(x, 0) * kMul
    push(x, 0, z, 0.55 * k, 0.68 * k, 0.72 * k, 0.2, 1)
  }
  for (let zs = 0; zs < L; zs += STATION) {
    for (let ring = 1; ring < 30; ring++) {
      const r = 0.3 * Math.pow(ring, 1.2)
      const n = 150
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + ring * 0.41
        const x = Math.cos(a) * r, z = zs + Math.sin(a) * r * 0.9
        if (rand() < 0.2) continue
        surfacePoint(x + gauss() * 0.01, z + gauss() * 0.01, 1.05 - ring * 0.018)
      }
    }
  }
  for (let i = 0; i < 26000; i++) surfacePoint(gauss() * 3.6, rand() * L, 0.75)
  // every plank gets a dense scan of its own (texture, moss, knots) and its two faces, 3 cm thick, chipped like the top
  for (const p of deck.planks) {
    if (p.missing) continue
    const n = Math.round((p.xr - p.xl) * (p.z1 - p.z0) * 1100)
    for (let i = 0; i < n; i++) {
      const x = p.xl - 0.05 + rand() * (p.xr - p.xl + 0.1), z = p.z0 + rand() * (p.z1 - p.z0)
      if (deck.at(x, z) === p) plankPoint(p, x, z, 1.0, 0.08)
    }
    for (const face of [0, 1]) {
      for (let i = 0; i < Math.round((p.xr - p.xl) * 70); i++) {
        const x = p.xl + rand() * (p.xr - p.xl)
        const bite = deck.bite(p, x, face)
        const z = face ? p.z1 - bite : p.z0 + bite
        const y = DECK_Y + p.dy + p.roll * x - rand() * 0.03
        const k = 0.3 * lit(x, y) * DECK_STATES[p.state].face
        push(x, y, z, 0.62 * k, 0.56 * k, 0.46 * k, 0.15, 0)
      }
    }
  }
  BUB_SPOTS.forEach(([bx, bz], i) => {
    for (let j = 0; j < 220; j++) push(bx, 0.01, bz, 0.7, 0.78, 0.8, 0.1, 5, i, (j / 220) * TAU)
    for (let j = 0; j < 24; j++) push(bx + gauss() * 0.02, 0.01 + rand() * 0.035, bz + gauss() * 0.02, 0.8, 0.86, 0.86, 0.1, 5, i, -1)
  })
  // boardwalk posts and the side beams
  for (let pz = 0; pz < L; pz += 2) {
    for (const sx of [-DECK_W - 0.04, DECK_W + 0.04]) {
      occ.push({ x: sx, z: pz, r: 0.08, top: DECK_Y + 0.25 })
      for (let i = 0; i < 70; i++) {
        const a = rand() * TAU, y = -0.05 + rand() * (DECK_Y + 0.3)
        const k = 0.5 * lit(sx, y)
        push(sx + Math.cos(a) * 0.06, y, pz + Math.sin(a) * 0.06, 0.6 * k, 0.56 * k, 0.48 * k, 0.15, 0)
      }
    }
  }
  // two tall mooring posts where the leshy stands: they reach above the boardwalk and show in the reflection next
  // to him, so his feet have a place on the planks
  for (const [sx, pz, top, lean] of [[-DECK_W - 0.07, LZ - 0.32, DECK_Y + 1.05, -0.05], [DECK_W + 0.07, LZ + 0.28, DECK_Y + 0.8, 0.07]]) {
    occ.push({ x: sx, z: pz, r: 0.1, top })
    for (let i = 0; i < 1400; i++) {
      const a = rand() * TAU, y = -0.05 + rand() * (top + 0.05)
      const k = 0.8 * lit(sx, y) * (0.75 + 0.25 * Math.cos(a))
      push(sx + lean * y + Math.cos(a) * 0.075, y, pz + Math.sin(a) * 0.075, 0.66 * k, 0.6 * k, 0.5 * k, 0.15, 0)
    }
    // a frayed rope coil on the taller one
    if (top > 1.2) for (let i = 0; i < 160; i++) {
      const a = rand() * TAU, y = DECK_Y + 0.42 + rand() * 0.1
      const k = 0.5 * lit(sx, y)
      push(sx + lean * y + Math.cos(a) * 0.1, y, pz + Math.sin(a) * 0.1, 0.62 * k, 0.56 * k, 0.42 * k, 0.15, 0)
    }
  }
  // side boards from the water up to the planks, and the wet line where they meet the water: the edge the
  // reflection hangs from
  for (let i = 0; i < 16000; i++) {
    const sd = rand() < 0.5 ? -1 : 1, sx = sd * (DECK_W + 0.04)
    const y = Math.pow(rand(), 0.8) * DECK_Y, z = rand() * L
    const k = (0.16 + 0.22 * (y / DECK_Y)) * lit(sx, y) * (((y / 0.11) % 1) < 0.85 ? 1 : 0.35)
    // moss climbs the side boards from the waterline, in patches
    const mossy = y < 0.05 + 0.14 * (0.5 + 0.5 * Math.sin(z * 2.3 + sd) * Math.sin(z * 7.1)) && rand() < 0.8
    if (mossy) push(sx + sd * rand() * 0.01, y, z, 0.34 * k * 1.3, 0.54 * k * 1.3, 0.25 * k * 1.3, 0.15, 0)
    else push(sx + gauss() * 0.005, y, z, 0.62 * k, 0.58 * k, 0.5 * k, 0.15, 0)
  }
  for (let i = 0; i < 9000; i++) {
    const sx = (rand() < 0.5 ? -1 : 1) * (DECK_W + 0.07 + Math.abs(gauss()) * 0.03)
    const k = 0.32 * lit(sx, 0)
    push(sx, 0.008, rand() * L, 0.62 * k, 0.74 * k, 0.8 * k, 0.1, 0)
  }
  for (let i = 0; i < 3500; i++) {
    const sx = rand() < 0.5 ? -DECK_W - 0.02 : DECK_W + 0.02
    const k = 0.3 * lit(sx, DECK_Y)
    push(sx, DECK_Y - 0.06 + rand() * 0.06, rand() * L, 0.7 * k, 0.65 * k, 0.55 * k, 0.15, 0)
  }

  // reeds: clumps of stalks, some with dark cattail heads; they sway (kind 2)
  for (let c = 0; c < 70; c++) {
    const side = rand() < 0.5 ? -1 : 1
    const cx = side * (0.95 + Math.pow(rand(), 1.4) * 7.5), cz = rand() * L
    const stalks = 12 + Math.floor(rand() * 30)
    const rad = 0.2 + rand() * 0.45
    let top = 0
    const phase = rand()
    for (let s = 0; s < stalks; s++) {
      const bx = cx + gauss() * rad, bz = cz + gauss() * rad
      const h = 0.9 + rand() * 1.4
      top = Math.max(top, h)
      const lx = gauss() * 0.12, lz = gauss() * 0.08
      const n = Math.round(h * 34)
      for (let i = 0; i < n; i++) {
        const t = rand()
        const y = t * h
        const k = (0.45 + 0.3 * t) * lit(bx, y)
        push(bx + lx * t * t, y, bz + lz * t * t, 0.62 * k, 0.6 * k, 0.4 * k, 0.1, 2, phase + s * 0.01, t * t)
      }
      if (rand() < 0.35) {
        for (let i = 0; i < 40; i++) {
          const t = 1 + rand() * 0.14 - 0.2, a = rand() * TAU
          const k = 0.35 * lit(bx, h)
          push(bx + lx + Math.cos(a) * 0.025, t * h, bz + lz + Math.sin(a) * 0.025, 0.5 * k, 0.38 * k, 0.26 * k, 0.1, 2, phase + s * 0.01, t * t)
        }
      }
    }
    occ.push({ x: cx, z: cz, r: rad * 1.3, top: top * 0.8 })
  }

  // dead trees: crooked bare trunks with branching limbs
  const branch = (x: number, y: number, z: number, dx: number, dy: number, dz: number, len: number, r: number, depth: number) => {
    const n = Math.max(8, Math.round(len * (60 + 40 * r * 10)))
    const k0 = 0.55
    let bx = dx, by = dy, bz = dz
    for (let i = 0; i < n; i++) {
      const t = rand()
      const rr = r * (1 - 0.6 * t)
      const a = rand() * TAU
      const px = x + bx * len * t + Math.cos(a) * rr, py = y + by * len * t, pz = z + bz * len * t + Math.sin(a) * rr
      if (py < 0) continue
      const k = k0 * lit(px, py) * (0.75 + 0.25 * Math.cos(a))
      push(px, py, pz, 0.66 * k, 0.66 * k, 0.6 * k, 0.12, 0)
    }
    if (depth <= 0 || len < 0.35) return
    const kids = 2 + Math.floor(rand() * 3)
    for (let c = 0; c < kids; c++) {
      const t = 0.35 + rand() * 0.6
      let nx = bx + gauss() * 0.7, ny = by * 0.6 + 0.35 + rand() * 0.3, nz = bz + gauss() * 0.5
      const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l
      branch(x + bx * len * t, y + by * len * t, z + bz * len * t, nx, ny, nz, len * (0.4 + rand() * 0.3), r * 0.55, depth - 1)
    }
    bx = by = bz = 0
  }
  for (let i = 0; i < 16; i++) {
    const side = rand() < 0.5 ? -1 : 1
    const x = side * (1.9 + Math.pow(rand(), 1.2) * 8), z = rand() * L
    const h = 3 + rand() * 5
    const r = 0.1 + rand() * 0.14
    const lean = gauss() * 0.08
    occ.push({ x, z, r: r * 1.8 + 0.05, top: h + 2 })
    // trunk, then limbs from its upper part; a broken top on some
    branch(x, -0.05, z, lean, 1, 0, h, r, 0)
    const limbs = 3 + Math.floor(rand() * 4)
    for (let b = 0; b < limbs; b++) {
      const t = 0.4 + rand() * 0.55
      const out = rand() < 0.65 ? -side : side
      let nx = out * (0.5 + rand() * 0.6), ny = 0.6 + rand() * 0.6, nz = gauss() * 0.4
      const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l
      branch(x + lean * h * t, h * t, z, nx, ny, nz, 0.8 + rand() * 1.8, r * 0.45, 2)
    }
  }

  // low mist over the water (kind 3, never mirrored): prm = drift layer, prm2 = phase
  for (let i = 0; i < 38000; i++) {
    const y = 0.02 + Math.abs(gauss()) * (rand() < 0.8 ? 0.3 : 0.9)
    const k = (0.12 + rand() * 0.16) * (1 - Math.min(0.6, y * 0.4))
    const layer = y < 0.35 ? 1 : (rand() < 0.5 ? -1 : 0)
    push((rand() - 0.5) * 18, y, rand() * L, 0.62 * k, 0.7 * k, 0.72 * k, 0.9, 3, layer, rand())
  }

  // scan shadows: drop most points hidden from the nearest scan position on the boardwalk by a trunk, a reed clump
  // or a post. The leshy is not in this cloud, so he leaves no shadow on the real boardwalk or in the reflection.
  const hidden = (x: number, y: number, z: number) => {
    const zs = Math.round(z / STATION) * STATION, sy = DECK_Y + 1.2
    const dz = z - zs, dx = x
    const len2 = dx * dx + dz * dz
    if (len2 < 0.6) return false
    for (const o of occ) {
      if (Math.sign(o.x) !== Math.sign(x) || Math.abs(o.x) >= Math.abs(x) - o.r * 0.5) continue
      let oz = o.z - zs; oz -= Math.round(oz / L) * L
      if (Math.abs(oz) > Math.abs(dz) + 2 && Math.sign(oz) !== Math.sign(dz)) continue
      const t = Math.max(0, Math.min(1, (o.x * dx + oz * dz) / len2))
      const ex = dx * t - o.x, ez = dz * t - oz
      if (ex * ex + ez * ez > o.r * o.r) continue
      const yAt = sy + (y - sy) * t
      if (yAt < o.top) return true
    }
    return false
  }
  const kept: number[] = []
  const F = 10
  for (let i = 0; i < pts.length; i += F) {
    if (density < 1 && ((Math.imul(i / F, 2654435761) >>> 0) / 4294967296) >= density) continue
    const kind = pts[i + 7]
    if (kind !== 3 && Math.abs(pts[i]) > 0.9 && pts[i + 1] < 3 && hidden(pts[i], pts[i + 1], pts[i + 2]) && rand() < 0.94) continue
    for (let j = 0; j < F; j++) kept.push(pts[i + j])
  }
  const n = kept.length / F
  const data = new Float32Array(n * (F + 1) * 2)
  for (let i = 0; i < n; i++) {
    for (let e = 0; e < 2; e++) {
      const o = (i * 2 + e) * (F + 1)
      for (let j = 0; j < F; j++) data[o + j] = kept[i * F + j]
      data[o + F] = e
    }
  }
  return { data, count: n, deckMask: deck.mask }
}

/** the boardwalk seed (a knob later; see the randomness recommendation in the handoff note) */
const DECK_SEED = 23
/** deck cover mask: x -DECK_X..DECK_X at 1 cm, z 0..L in 2048 rows (1.5 cm; 2048 is the safe texture size on phones) */
const DECK_X = 0.8
const DECK_MW = 160
const DECK_MH = 2048
interface Plank {
  z0: number; z1: number; xl: number; xr: number; dy: number; roll: number; state: number; ph: number
  missing: boolean; brokeL: boolean; brokeR: boolean; knots: { x: number; z: number; r: number }[]; tone: number
}
// plank states: base colour, grain contrast, grain rings across the width, moss share, glint share (wet), share of
// points kept (rot crumbles), brightness of the cut faces
const DECK_STATES = [
  { name: 'fresh', col: [0.9, 0.8, 0.62], grain: 0.5, rings: 7, moss: 0.02, glint: 0, keep: 1, face: 1.1 },
  { name: 'weathered', col: [0.74, 0.74, 0.7], grain: 0.3, rings: 11, moss: 0.06, glint: 0, keep: 1, face: 0.9 },
  { name: 'wet', col: [0.5, 0.46, 0.4], grain: 0.25, rings: 9, moss: 0.08, glint: 0.06, keep: 1, face: 0.7 },
  { name: 'rotten', col: [0.52, 0.4, 0.3], grain: 0.15, rings: 5, moss: 0.15, glint: 0, keep: 0.55, face: 0.6 },
  { name: 'mossy', col: [0.62, 0.6, 0.5], grain: 0.2, rings: 8, moss: 0.5, glint: 0.02, keep: 1, face: 0.8 },
]

// the boardwalk plank by plank: widths, gaps, a little height and roll, a state each, chipped edges, knot holes,
// a broken end or a missing plank here and there; the leshy's planks stay whole and level
function buildDeck(seed: number) {
  const { rand, gauss } = rng(seed)
  const planks: Plank[] = []
  let z = 0
  while (z < L) {
    const w = 0.18 + rand() * 0.12, gap = 0.015 + rand() * 0.035
    planks.push({ z0: z, z1: z + w, xl: 0, xr: 0, dy: 0, roll: 0, state: 1, ph: rand(), missing: false, brokeL: false, brokeR: false, knots: [], tone: 0.55 + rand() * 0.9 })
    z += w + gap
  }
  const sc = L / z
  const wrapDz = (d: number) => d - Math.round(d / L) * L
  for (const p of planks) {
    p.z0 *= sc; p.z1 *= sc
    const near = Math.abs(wrapDz((p.z0 + p.z1) / 2 - LZ)) < 0.8
    const r = rand()
    p.state = near ? (r < 0.5 ? 1 : 4) : r < 0.15 ? 0 : r < 0.5 ? 1 : r < 0.7 ? 2 : r < 0.82 ? 3 : 4
    p.missing = !near && rand() < 0.035
    const broke = !near && !p.missing && rand() < (p.state === 3 ? 0.3 : 0.07)
    p.brokeL = broke && rand() < 0.5; p.brokeR = broke && !p.brokeL
    p.xl = -DECK_W + gauss() * 0.02 + (p.brokeL ? 0.15 + rand() * 0.3 : 0)
    p.xr = DECK_W + gauss() * 0.02 - (p.brokeR ? 0.15 + rand() * 0.3 : 0)
    p.dy = near ? 0 : gauss() * 0.01
    p.roll = near ? 0 : gauss() * 0.012
    const nk = rand() < 0.45 ? 1 + (rand() < 0.35 ? 1 : 0) + (p.state === 3 ? 1 : 0) : 0
    for (let k = 0; k < nk && !near; k++) {
      p.knots.push({ x: p.xl + 0.08 + rand() * (p.xr - p.xl - 0.16), z: p.z0 + (0.3 + rand() * 0.4) * (p.z1 - p.z0), r: 0.012 + rand() * (p.state === 3 ? 0.04 : 0.022) })
    }
  }
  // how far a chip bites into the plank edge at x (face 0 = near edge z0, 1 = far edge z1)
  const bite = (p: Plank, x: number, face: number) => {
    const s = Math.sin(x * 23 + p.ph * 6 + face * 2) * 0.5 + Math.sin(x * 61 + p.ph * 3 + face) * 0.5
    return Math.max(0, s - 0.5) * (p.state === 3 ? 0.09 : 0.05)
  }
  const find = (zz: number) => {
    zz = ((zz % L) + L) % L
    let lo = 0, hi = planks.length - 1
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (planks[m].z0 <= zz) lo = m; else hi = m - 1 }
    return { p: planks[lo], zz }
  }
  const at = (x: number, zIn: number): Plank | null => {
    const { p, zz } = find(zIn)
    if (p.missing || zz > p.z1) return null
    // ends: ragged where broken, slightly uneven otherwise
    const jag = (s: number, on: boolean) => (on ? 0.05 : 0.008) * (0.5 + 0.5 * Math.sin(zz * 140 + p.ph * 9 + s))
    if (x < p.xl + jag(1, p.brokeL) || x > p.xr - jag(2, p.brokeR)) return null
    if (zz < p.z0 + bite(p, x, 0) || zz > p.z1 - bite(p, x, 1)) return null
    for (const k of p.knots) if ((x - k.x) ** 2 + ((zz - k.z) * 1.4) ** 2 < k.r * k.r) return null
    return p
  }
  const holeAt = (zIn: number) => find(zIn).p.missing
  const mask = new Uint8Array(DECK_MW * DECK_MH * 4)
  for (let j = 0; j < DECK_MH; j++) {
    const zz = (j + 0.5) / DECK_MH * L
    for (let i = 0; i < DECK_MW; i++) {
      if (at((i + 0.5) / DECK_MW * 2 * DECK_X - DECK_X, zz)) mask[(j * DECK_MW + i) * 4] = 255
    }
  }
  return { planks, at, holeAt, bite, mask }
}

/** floating plants: the cover mask spans x -VEG_X..VEG_X and z 0..L */
const VEG_X = 9
const VEG_MW = 512
const VEG_MH = 1024
export interface VegParams { veg: number; leaf: number; bloom: number; duckweed: number; strands: number; seed: number }

// floating plants, rebuilt live from the knobs. Per point: x, y, z, r, g, b, kind, anchor x, anchor z, phase, along
// kinds: 0 lily pad leaf, 1 water lily flower, 2 duckweed, 3 floating strand (along = 0 root .. 1 tip)
// plus a top-down cover mask (RGBA, red = cover) that hides the water and the reflection under the plants
function buildVeg(v: VegParams, density: number) {
  const { rand, gauss } = rng(1000 + v.seed * 7919)
  const pts: number[] = []
  const mask = new Uint8Array(VEG_MW * VEG_MH * 4)
  const push = (x: number, y: number, z: number, r: number, g: number, b: number, kind: number, cx: number, cz: number, ph: number, al = 0) => {
    pts.push(x, y, ((z % L) + L) % L, r, g, b, kind, cx, ((cz % L) + L) % L, ph, al)
  }
  const wrapDz = (dz: number) => dz - Math.round(dz / L) * L
  // keep the boardwalk clear, and the line of sight from the camera to the leshy's reflection
  const blocked = (x: number, z: number) => {
    if (Math.abs(x) < DECK_W + 0.25 || Math.abs(x) > VEG_X - 0.5) return true
    const dz = wrapDz(z - LZ)
    return x < 0 && x > -1.9 && dz > -7 && dz < 0.8
  }
  const cover = (x0: number, z0: number, x1: number, z1: number, test: (x: number, z: number) => number) => {
    const i0 = Math.max(0, Math.floor((x0 + VEG_X) / (2 * VEG_X) * VEG_MW)), i1 = Math.min(VEG_MW - 1, Math.ceil((x1 + VEG_X) / (2 * VEG_X) * VEG_MW))
    const j0 = Math.floor(z0 / L * VEG_MH), j1 = Math.ceil(z1 / L * VEG_MH)
    for (let j = j0; j <= j1; j++) {
      const jj = ((j % VEG_MH) + VEG_MH) % VEG_MH, z = (j + 0.5) / VEG_MH * L
      for (let i = i0; i <= i1; i++) {
        const c = test((i + 0.5) / VEG_MW * 2 * VEG_X - VEG_X, z)
        if (c <= 0) continue
        const o = (jj * VEG_MW + i) * 4
        mask[o] = Math.max(mask[o], Math.round(255 * Math.min(1, c)))
      }
    }
  }

  // lily pads in clusters, round leaves with a notch, some with a pale flower (no warm colour: the eyes are the only ember)
  const clusters = Math.round(11 * v.veg)
  for (let c = 0; c < clusters; c++) {
    const cx = (rand() < 0.6 ? -1 : 1) * (1 + rand() * 4.2), cz = rand() * L
    const n = 2 + Math.floor(rand() * 6)
    for (let i = 0; i < n; i++) {
      const px = cx + gauss() * 0.4, pz = cz + gauss() * 0.5
      if (blocked(px, pz)) continue
      const r = (0.11 + rand() * 0.17) * v.leaf, notch = rand() * TAU, ph = rand()
      const inLeaf = (x: number, z: number) => {
        const dx = x - px, dz = wrapDz(z - pz), d = Math.hypot(dx, dz)
        if (d > r) return 0
        let da = Math.atan2(dz, dx) - notch; da -= Math.round(da / TAU) * TAU
        return Math.abs(da) > 0.32 ? 1 : 0
      }
      const tone = 0.8 + rand() * 0.4, rot = rand() < 0.25 // some leaves are old and browning at the rim
      const np = Math.round(r * r * 9500 * Math.max(0.7, density))
      for (let k = 0; k < np; k++) {
        const a = rand() * TAU, rr = Math.sqrt(rand()) * r
        const x = px + Math.cos(a) * rr, z = pz + Math.sin(a) * rr
        if (!inLeaf(x, z)) continue
        const rim = rr / r
        const vein = Math.abs(Math.sin((a - notch) * 7)) < 0.12 ? 1.25 : 1
        const k0 = (0.5 + 0.4 * Math.pow(rim, 6)) * vein * lit(x, 0) * tone
        const brown = rot ? Math.pow(rim, 3) : 0
        push(x, 0.012 + 0.02 * Math.pow(rim, 8), z, (0.4 + 0.18 * brown) * k0, (0.54 - 0.12 * brown) * k0, (0.34 - 0.1 * brown) * k0, 0, px, pz, ph)
      }
      cover(px - r, pz - r, px + r, pz + r, inLeaf)
      if (rand() < v.bloom) {
        const fx = px + gauss() * r * 0.3, fz = pz + gauss() * r * 0.3, fs = 0.05 + rand() * 0.03
        const petals = 10 + Math.floor(rand() * 6), k0 = 0.95 * lit(fx, 0.05)
        for (let q = 0; q < petals; q++) {
          const pa = (q / petals) * TAU + rand() * 0.2, tilt = 0.6 + rand() * 0.5
          for (let k = 0; k < 26; k++) {
            const t = rand(), w = (rand() - 0.5) * 0.35 * Math.sin(Math.PI * t)
            const rr = fs * t
            push(fx + Math.cos(pa + w) * rr, 0.02 + fs * t * tilt * 0.8, fz + Math.sin(pa + w) * rr, 0.86 * k0, 0.88 * k0, 0.84 * k0, 1, px, pz, ph)
          }
        }
        for (let k = 0; k < 30; k++) push(fx + gauss() * 0.008, 0.035 + rand() * 0.01, fz + gauss() * 0.008, 0.62 * k0, 0.6 * k0, 0.42 * k0, 1, px, pz, ph)
      }
    }
  }

  // duckweed: irregular mats of tiny leaves, thickest along the shore of the mat; partly hides the reflection
  const mats = Math.round(16 * v.duckweed)
  for (let m = 0; m < mats; m++) {
    const mx = (rand() < 0.55 ? -1 : 1) * (0.95 + rand() * 5.5), mz = rand() * L
    const rx = 0.4 + rand() * 1.4, rz = 0.5 + rand() * 1.8
    const f1 = rand() * TAU, f2 = rand() * TAU, f3 = rand() * TAU
    const field = (x: number, z: number) => {
      const dx = (x - mx) / rx, dz = wrapDz(z - mz) / rz
      const d = Math.hypot(dx, dz)
      const wob = 0.22 * Math.sin(Math.atan2(dz, dx) * 3 + f1) + 0.12 * Math.sin(Math.atan2(dz, dx) * 7 + f2) + 0.08 * Math.sin(x * 9 + z * 7 + f3)
      return 1 - d + wob
    }
    const n = Math.round(rx * rz * 2600 * v.duckweed * Math.max(0.7, density))
    for (let k = 0; k < n; k++) {
      const x = mx + (rand() * 2 - 1) * rx * 1.3, z = mz + (rand() * 2 - 1) * rz * 1.3
      if (blocked(x, z) || field(x, z) < 0) continue
      const k0 = (0.32 + rand() * 0.2) * lit(x, 0)
      push(x, 0.006, z, 0.4 * k0, 0.6 * k0, 0.26 * k0, 2, x, z, rand())
    }
    cover(mx - rx * 1.3, mz - rz * 1.3, mx + rx * 1.3, mz + rz * 1.3, (x, z) => (blocked(x, z) ? 0 : field(x, z) > 0 ? 0.55 : 0))
  }

  // floating strands (pondweed): ribbons lying on the surface that undulate along their length
  const strands = Math.round(22 * v.strands)
  for (let st = 0; st < strands; st++) {
    const rx = (rand() < 0.55 ? -1 : 1) * (1 + rand() * 5), rz = rand() * L
    if (blocked(rx, rz)) continue
    const len = 0.7 + rand() * 1.8, head = rand() * TAU, bend = gauss() * 0.6, ph = rand()
    const n = Math.round(len * 240 * Math.max(0.7, density))
    for (let k = 0; k < n; k++) {
      const t = rand(), a = head + bend * t
      const along = len * t
      let x = rx + Math.cos(head) * along + Math.cos(a + Math.PI / 2) * 0.05 * Math.sin(t * 5 + ph * 6)
      let z = rz + Math.sin(head) * along + Math.sin(a + Math.PI / 2) * 0.05 * Math.sin(t * 5 + ph * 6)
      if (rand() < 0.35) { const s = (rand() < 0.5 ? -1 : 1) * (0.015 + rand() * 0.03); x += Math.cos(a + Math.PI / 2) * s; z += Math.sin(a + Math.PI / 2) * s }
      if (blocked(x, z)) continue
      const k0 = (0.34 + 0.18 * (1 - t)) * lit(x, 0)
      push(x, 0.008, z, 0.42 * k0, 0.5 * k0, 0.3 * k0, 3, rx, rz, ph, t)
    }
  }

  const F = 11
  const count = pts.length / F
  const data = new Float32Array(count * (F + 1) * 2)
  for (let i = 0; i < count; i++) {
    for (let e = 0; e < 2; e++) {
      const o = (i * 2 + e) * (F + 1)
      for (let j = 0; j < F; j++) data[o + j] = pts[i * F + j]
      data[o + F] = e
    }
  }
  return { data, count, mask }
}

// the leshy, in local metres: feet on the boardwalk at the origin, facing the camera (-z).
// per point: x, y, z, fray (0 core .. 3 loose mist), seed, head (rotates with the head), lum, kind (0 body, 1 eye core,
// 2 eye glow, 3 spore), part (LESHY_PART: what moves it), flex (0..1: twigs and lichen that flutter in the wind)
const LESHY_F = 10
const LESHY_PART = { leg: 0, root: 1, torso: 2, armL: 3, armR: 4, head: 5, antler: 6, mist: 7 } as const
function buildLeshy(density: number) {
  const { rand, gauss } = rng(5)
  const pts: number[] = []
  let part: number = LESHY_PART.torso
  let flex = 0
  const push = (x: number, y: number, z: number, fray: number, head: number, lum: number, kind = 0) => {
    pts.push(x, y, z, fray, rand(), head, lum, kind, part, flex)
  }
  const NECK = 2.62
  // a limb as a bundle of twisted strands between two points
  const seg = (a: number[], b: number[], r0: number, r1: number, n: number, head = 0, lum = 1) => {
    n = Math.round(n * density)
    const strands = 3
    for (let i = 0; i < n; i++) {
      const t = rand()
      const s = Math.floor(rand() * strands)
      const r = r0 + (r1 - r0) * t
      const tw = t * 5 + s * TAU / strands
      const cx = a[0] + (b[0] - a[0]) * t + Math.cos(tw) * r * 0.55
      const cy = a[1] + (b[1] - a[1]) * t
      const cz = a[2] + (b[2] - a[2]) * t + Math.sin(tw) * r * 0.55
      // most points sit on the strand core; a share frays outward
      const edge = rand()
      const fray = edge < 0.5 ? rand() * 0.25 : edge < 0.82 ? 0.25 + rand() * 1.0 : 1.2 + rand() * 1.6
      const sp = r * 0.35 + fray * 0.05
      push(cx + gauss() * sp, cy + gauss() * sp * 0.6, cz + gauss() * sp, fray, head, lum * (1 - 0.12 * fray))
    }
  }
  const per = (a: number[], b: number[]) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
  const lerp3 = (a: number[], b: number[], t: number) => a.map((v, j) => v + (b[j] - v) * t)
  // a limb: the strands, bark knots, short spurs of twigs and, below the thicker ones, hanging lichen
  const limb = (a: number[], b: number[], r0: number, r1: number, perM: number, head = 0, lum = 1, extra = true) => {
    const len = per(a, b)
    seg(a, b, r0, r1, len * perM * 1.4, head, lum)
    if (!extra || len < 0.25 || r0 < 0.02) return
    const knots = Math.round(len * 3)
    for (let k = 0; k < knots; k++) {
      const c = lerp3(a, b, 0.15 + rand() * 0.7), rr = r0 * (0.8 + rand() * 0.5)
      for (let i = 0; i < Math.round(70 * density); i++) push(c[0] + gauss() * rr * 0.6, c[1] + gauss() * rr * 0.4, c[2] + gauss() * rr * 0.6, rand() * 0.2, head, lum * 1.1)
    }
    const spurs = Math.round(len * 4)
    for (let k = 0; k < spurs; k++) {
      const p = lerp3(a, b, 0.2 + rand() * 0.75), l = 0.06 + rand() * 0.16
      let dx = gauss(), dy = 0.3 + rand() * 0.7, dz = gauss() * 0.5
      const n = Math.hypot(dx, dy, dz); dx /= n; dy /= n; dz /= n
      flex = 0.6
      seg(p, [p[0] + dx * l, p[1] + dy * l, p[2] + dz * l], 0.008, 0.003, 260 * l, head, lum * 0.9)
      flex = 0
    }
    if (r0 < 0.03) return
    const strands = Math.round(len * 3)
    for (let k = 0; k < strands; k++) {
      const p = lerp3(a, b, rand()), l = 0.12 + rand() * 0.3
      flex = 1
      seg(p, [p[0] + gauss() * 0.03, p[1] - l, p[2] + gauss() * 0.03], 0.012, 0.02, 320 * l, head, lum * 0.55)
      flex = 0
    }
  }

  // legs: two root-like strands, splaying into tendrils on the boardwalk
  for (const s of [-1, 1]) {
    part = LESHY_PART.leg
    limb([s * 0.16, 0, 0.02], [s * 0.13, 0.62, -0.03], 0.07, 0.08, 1500)
    limb([s * 0.13, 0.62, -0.03], [s * 0.11, 1.32, 0], 0.08, 0.1, 1500)
    part = LESHY_PART.root
    for (let r = 0; r < 4; r++) {
      const a = (r / 4 - 0.4) * 2.2 + (s > 0 ? 0 : Math.PI)
      limb([s * 0.16, 0.02, 0.02], [s * 0.16 + Math.cos(a) * 0.45, 0.0, 0.02 + Math.sin(a) * 0.35], 0.03, 0.01, 520)
    }
  }
  // torso: a gaunt bundle of branches, hips to shoulders, a hollow chest of ribs
  part = LESHY_PART.torso
  for (let i = 0; i < 7; i++) {
    const ox = (i - 3) * 0.055, oz = gauss() * 0.04
    limb([ox * 0.9, 1.3, oz], [ox * 1.6 + gauss() * 0.02, 2.42, oz - 0.02], 0.035, 0.045, 1300)
  }
  for (let r = 0; r < 5; r++) {
    const y = 1.78 + r * 0.13
    for (const s of [-1, 1]) limb([0, y, -0.1], [s * 0.24, y + 0.06, 0.02], 0.015, 0.02, 700)
  }
  limb([-0.3, 2.44, 0], [0.3, 2.44, 0], 0.04, 0.04, 1500) // shoulders
  limb([0, 2.4, 0], [0, NECK, -0.02], 0.05, 0.045, 1600) // neck
  // head: a narrow knot of bark, longer than wide, leaning forward a little
  part = LESHY_PART.head
  {
    const n = Math.round(1600 * density)
    for (let i = 0; i < n; i++) {
      const u = gauss(), v = gauss(), w = gauss()
      const l = Math.hypot(u, v, w) || 1
      const rr = Math.pow(rand(), 0.35)
      const fray = rand() < 0.75 ? rand() * 0.2 : 0.2 + rand() * 0.9
      push((u / l) * 0.12 * rr, NECK + 0.24 + (v / l) * 0.24 * rr, -0.02 + (w / l) * 0.09 * rr, fray, 1, 0.55)
    }
    // a long jaw of twigs hanging below the face, like a beard of roots
    flex = 0.7
    for (let j = 0; j < 7; j++) limb([(j - 3) * 0.025, NECK + 0.08, -0.1], [(j - 3) * 0.04 + gauss() * 0.02, NECK - 0.28 - rand() * 0.2, -0.12], 0.008, 0.004, 400, 1, 0.8)
    flex = 0
  }
  // arms: too long, hanging past the knees, with twig fingers
  for (const s of [-1, 1]) {
    part = s < 0 ? LESHY_PART.armL : LESHY_PART.armR
    const sh = [s * 0.3, 2.42, 0], el = [s * 0.6, 1.7, 0.02], wr = [s * 0.62, 0.95, -0.06]
    limb(sh, el, 0.05, 0.04, 1300)
    limb(el, wr, 0.04, 0.03, 1300)
    for (let f = 0; f < 5; f++) {
      const tip = [wr[0] + s * (f - 2) * 0.04 + s * 0.02, wr[1] - 0.38 - rand() * 0.2, wr[2] + (f - 2) * 0.03]
      limb(wr, tip, 0.012, 0.004, 500)
    }
  }
  // antlers: a curved main beam each side with upward tines, and twigs on the tines; wide and tall
  part = LESHY_PART.antler
  for (const sd of [-1, 1]) {
    const beam = [[sd * 0.08, NECK + 0.42, -0.02], [sd * 0.36, NECK + 0.72, 0.0], [sd * 0.74, NECK + 1.05, 0.04], [sd * 0.98, NECK + 1.5, 0.02], [sd * 0.92, NECK + 1.86, 0.0]]
    for (let i = 0; i < beam.length - 1; i++) {
      limb(beam[i], beam[i + 1], 0.035 - i * 0.006, 0.03 - i * 0.006, 1300, 1, 1.0)
      const tines = i === 0 ? 1 : 2
      for (let k = 0; k < tines; k++) {
        const t = 0.35 + 0.5 * k + rand() * 0.1
        const p = beam[i].map((v, j) => v + (beam[i + 1][j] - v) * t)
        const inward = (i + k) % 2 === 0 ? -0.35 : 0.25
        const len = 0.32 + rand() * 0.3 + (i === 2 ? 0.15 : 0)
        const tip = [p[0] + sd * inward * len, p[1] + len * (0.9 + rand() * 0.2), p[2] + gauss() * 0.05]
        limb(p, tip, 0.018, 0.008, 1100, 1, 0.95)
        if (rand() < 0.7) {
          const q = p.map((v, j) => v + (tip[j] - v) * (0.5 + rand() * 0.2))
          flex = 0.5
          limb(q, [q[0] + sd * (0.12 + rand() * 0.1), q[1] + 0.14 + rand() * 0.1, q[2]], 0.01, 0.005, 900, 1, 0.9)
          flex = 0
        }
      }
    }
  }
  // loose mist around him: points that belong to the figure but drift far out (high fray)
  part = LESHY_PART.mist
  {
    const n = Math.round(9000 * density)
    for (let i = 0; i < n; i++) {
      const y = rand() * 4.4
      const w = 0.25 + 0.6 * Math.exp(-Math.pow((y - 3.7) / 0.6, 2)) * 1.4
      push(gauss() * w, y, gauss() * 0.3, 1.6 + rand() * 1.6, y > NECK ? 1 : 0, 0.55)
    }
  }
  // the eyes: a hot core each and a glow of small embers around it
  part = LESHY_PART.head
  for (const s of [-1, 1]) {
    const ex = s * 0.07, ey = NECK + 0.27, ez = -0.13
    push(ex, ey, ez, 0, 1, 1, 1)
    for (let i = 0; i < 90; i++) push(ex + gauss() * 0.02, ey + gauss() * 0.012, ez + gauss() * 0.01, rand() * 0.3, 1, 0.6 + rand() * 0.4, 2)
  }
  // spore emitters: copies of core points on the antlers, the arms and the legs (kind 3)
  const nBody = pts.length / LESHY_F
  for (let i = 0; i < nBody; i++) {
    const o = i * LESHY_F, x = pts[o], y = pts[o + 1]
    if (pts[o + 7] !== 0 || pts[o + 3] > 0.3) continue
    const antler = y > NECK + 0.45, arm = Math.abs(x) > 0.34 && y < 2.4, leg = y < 1.3
    if (!(antler || arm || leg) || rand() > (antler ? 0.14 : 0.07)) continue
    pts.push(x, y, pts[o + 2], 0.1, rand(), pts[o + 5], 1, 3, pts[o + 8], 0)
  }
  return { data: new Float32Array(pts), count: pts.length / LESHY_F, neck: NECK }
}

/** caption dot spacing in caption-canvas px (the canvas is 1000 px wide = the stage width) */
const CAP_STEP = 1.6

// caption lines sampled into dots: target positions in stage-width units, centred, per line
function buildCaptionDots() {
  if (typeof document === 'undefined') return null
  const W = 1000
  const cv = document.createElement('canvas')
  cv.width = W; cv.height = 260
  const ctx = cv.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  const out: number[] = []
  const { rand, gauss } = rng(3)
  CAPTIONS.forEach(([text], li) => {
    ctx.clearRect(0, 0, W, cv.height)
    let size = 56
    ctx.font = `700 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`
    // always one row (studio rule): shrink until it fits 88% of the width
    const rows = [text]
    while (rows.some((r) => ctx.measureText(r).width > W * 0.88) && size > 20) {
      size -= 2
      ctx.font = `700 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`
    }
    ctx.fillStyle = '#fff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const lh = size * 1.25
    rows.forEach((r, i) => ctx.fillText(r, W / 2, cv.height / 2 + (i - (rows.length - 1) / 2) * lh))
    const img = ctx.getImageData(0, 0, W, cv.height).data
    // a dense grid of dots (every CAP_STEP canvas px, sized in the shader so neighbours just touch) plus emitters:
    // copies of some dots that drift up out of the letters and fade
    for (let y = 0; y < cv.height; y += CAP_STEP) {
      for (let x = 0; x < W; x += CAP_STEP) {
        const jx = Math.min(W - 1, Math.floor(x + rand() * CAP_STEP)), jy = Math.min(cv.height - 1, Math.floor(y + rand() * CAP_STEP))
        const a = img[(jy * W + jx) * 4 + 3]
        if (a < 100) continue
        // target (u, v) in width units, v up; a scatter start below (rising out of the mist)
        const u = (jx - W / 2) / W, v = -(jy - cv.height / 2) / W
        out.push(u, v, li, rand(), gauss() * 0.22, -0.05 - Math.abs(gauss()) * 0.25, 0)
        if (rand() < 0.1) out.push(u, v, li, rand(), gauss() * 0.22, -0.05 - Math.abs(gauss()) * 0.25, 1)
      }
    }
  })
  return { data: new Float32Array(out), count: out.length / 7 }
}

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** cyclic keyframes [s, ...values] over [0, T); smooth between keys */
function keyed(keys: number[][], s: number): number[] {
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1]
    if (s >= a[0] && s <= b[0]) {
      const t = smooth(a[0], b[0], s)
      return a.slice(1).map((v, j) => v + (b[j + 1] - v) * t)
    }
  }
  return keys[0].slice(1)
}
// camera: [s, height, pitch, x]. Hook low over the water looking down at the eyes, crane up to reveal the empty
// boardwalk over the reflection, crane down to water level, dolly along the surface, crane back to the hook.
const CAM_KEYS = [
  [0, 0.85, -0.3, -1.35], [2.4, 0.85, -0.3, -1.35], [7.2, 1.8, -0.13, -2.0], [12, 1.8, -0.13, -2.0],
  [16, 0.5, -0.1, -1.3], [21, 0.5, -0.1, -1.3], [24, 0.85, -0.3, -1.35],
]
// leshy: [s, head pitch]. He looks down at the boardwalk, then slowly raises his head
const HEAD_KEYS = [[0, -0.3], [3, -0.3], [11, 0.22], [19, 0.22], [22, -0.3], [24, -0.3]]

const COMMON = `
  const float TAU = 6.2831853;
  uniform float uS, uT, uL, uCamZ, uCamX, uCamY, uPitch, uYaw, uAspect, uF, uRipple;
  uniform vec4 uDrop0, uDrop1; // world x, world z, start s, amplitude
  float dropWave(vec2 p, vec4 d) {
    if (d.w <= 0.0) return 0.0;
    float age = mod(uS - d.z, uT);
    if (age > 7.0) return 0.0;
    float dz = mod(p.y - d.y + uL * 0.5, uL) - uL * 0.5;
    float r = length(vec2(p.x - d.x, dz));
    float front = 1.15 * age;
    float env = exp(-pow((r - front) / (0.35 + 0.25 * age), 2.0)) * exp(-0.45 * age) * smoothstep(0.0, 0.15, age);
    return d.w * env * sin(9.0 * (r - front));
  }
  // ambient ripple: integer cycles per loop so the loop has no seam
  float ambient(vec2 p) {
    return 0.55 * sin(1.3 * p.y + 0.4 * p.x - TAU * 3.0 * uS / uT) + 0.45 * sin(2.3 * p.x - 0.8 * p.y + TAU * 2.0 * uS / uT);
  }
  // camera-relative view vector -> clip position; returns view depth in w
  vec4 project(vec3 v) {
    float cy = cos(uYaw), sy = sin(uYaw);
    v = vec3(cy * v.x - sy * v.z, v.y, sy * v.x + cy * v.z);
    float cp = cos(uPitch), sp = sin(uPitch);
    v = vec3(v.x, v.y * cp - v.z * sp, v.y * sp + v.z * cp);
    if (v.z < 0.08) return vec4(2.0, 2.0, 2.0, 1.0);
    return vec4(v.x * uF / uAspect, v.y * uF, 0.0, v.z);
  }
  // where the eye ray to a mirrored point crosses the water, in world x/z (for the ripple there)
  vec2 waterHit(vec3 rel) {
    float t = uCamY / max(1e-3, -rel.y);
    return vec2(uCamX + rel.x * t, uCamZ + rel.z * t);
  }
  // the real boardwalk hides the water under it: a reflection is seen only beside it or through the plank gaps
  uniform sampler2D uDeck;
  float underDeck(vec2 h) {
    vec2 uv = vec2((h.x + ${DECK_X.toFixed(2)}) / ${(2 * DECK_X).toFixed(2)}, mod(h.y, uL) / uL);
    if (uv.x < 0.0 || uv.x > 1.0) return 0.0;
    return step(0.5, texture2D(uDeck, uv).r);
  }
  // floating plants hide the water and its reflection under them: a top-down cover mask of the water,
  // x ${-VEG_X}..${VEG_X} m across, z 0..L along (red = cover 0..1)
  uniform sampler2D uVeg;
  float vegCover(vec2 h) {
    vec2 uv = vec2((h.x + ${VEG_X.toFixed(1)}) / ${(2 * VEG_X).toFixed(1)}, mod(h.y, uL) / uL);
    if (uv.x < 0.0 || uv.x > 1.0) return 0.0;
    return texture2D(uVeg, uv).r;
  }
  float hash12(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  // one wind for the whole swamp: a steady breath plus two gusts a loop whose front travels along the boardwalk,
  // so the reeds bend and then the leshy, with the same front (sideways, +x)
  uniform float uWind;
  float wind(float z) {
    float g = 0.5 + 0.5 * sin(TAU * 2.0 * uS / uT - z * 0.4);
    return uWind * (0.3 + 0.12 * sin(TAU * 3.0 * uS / uT + z * 0.2) + 0.9 * g * g * g);
  }
  // marsh gas: bubbles come up at fixed spots (x, z, phase 0..1, size), three times a loop each, and leave a small
  // fast ring that dies within 2.5 s
  uniform vec4 uBub[${BUBBLES}];
  float bubbles(vec2 p) {
    float sum = 0.0;
    for (int i = 0; i < ${BUBBLES}; i++) {
      vec4 b = uBub[i];
      float age = fract(3.0 * uS / uT + b.z) * uT / 3.0;
      if (age > 2.5) continue;
      float dz = mod(p.y - b.y + uL * 0.5, uL) - uL * 0.5;
      float r = length(vec2(p.x - b.x, dz));
      float front = 0.22 * age;
      sum += b.w * exp(-pow((r - front) / 0.08, 2.0)) * exp(-1.1 * age) * smoothstep(0.0, 0.08, age) * sin(26.0 * (r - front));
    }
    return sum;
  }
`

export function mountSwamp(canvas: HTMLCanvasElement, getProps: () => SwampParams, opts: { manual?: boolean } = {}): SwampEngine | null {
  let renderer
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: !!opts.manual })
  } catch {
    return null
  }
  let raf = 0
  let alive = true
  let paused = false
  const scene = new Scene()
  const camera = new Camera()
  renderer.setPixelRatio(1)
  renderer.setClearColor(0x000000, 1)

  const worldVs = `
    attribute vec3 aPos; attribute vec3 aCol; attribute float aStreak; attribute float aKind; attribute float aPrm; attribute float aPrm2; attribute float aEnd;
    uniform float uStreak, uPts, uMirror, uMist, uTwist;
    varying vec3 vCol; varying float vA;
    ${COMMON}
    void main() {
      vec3 p = aPos;
      if (aKind > 1.5 && aKind < 2.5) {
        p.x += sin(TAU * 2.0 * uS / uT + aPrm * 6.0 + p.z * 0.3) * 0.05 * aPrm2 + 0.14 * wind(p.z) * aPrm2;
        p.z += cos(TAU * 3.0 * uS / uT + aPrm * 5.0) * 0.03 * aPrm2;
      }
      float mistEdge = 1.0;
      if (aKind > 2.5 && aKind < 3.5) {
        if (uMirror > 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; vCol = vec3(0.0); return; }
        // layers drift at different speeds; a whole number of wraps per loop
        p.x = mod(p.x + aPrm * 18.0 * uS / uT + 9.0, 18.0) - 9.0;
        p.x += 0.5 * sin(TAU * uS / uT + aPrm2 * 6.2831853);
        p.y += 0.06 * sin(TAU * 2.0 * uS / uT + aPrm2 * 9.0);
        mistEdge = 1.0 - smoothstep(6.5, 9.0, abs(p.x));
      }
      float zr0 = mod(p.z - uCamZ, uL);
      float bright = 1.0;
      if (aKind > 4.5) {
        if (uMirror > 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; vCol = vec3(0.0); return; }
        vec4 b = uBub[int(aPrm + 0.5)];
        float age = fract(3.0 * uS / uT + b.z) * uT / 3.0;
        if (aPrm2 < -0.5) {
          // the dome swells for half a second, then bursts
          bright = smoothstep(7.4, 7.9, age) * (1.0 - step(7.97, age)) * 2.2 * b.w;
          p.y += 0.02 * smoothstep(7.4, 7.97, age);
        } else {
          // a soft band of dots, not a hard line: each dot has its own radius and the band thins as it spreads
          float r = (0.03 + 0.17 * age) * (1.0 + 0.22 * sin(aPrm2 * 37.0) * sin(aPrm2 * 11.0));
          p.x += cos(aPrm2) * r; p.z += sin(aPrm2) * r * 0.95;
          p.y += 0.006 * sin(aPrm2 * 23.0 + age * 6.0);
          bright = step(age, 2.0) * exp(-1.6 * age) * smoothstep(0.0, 0.06, age) * 0.9 * b.w * (0.5 + 0.5 * fract(aPrm2 * 7.31));
        }
      }
      if (aKind > 0.5 && aKind < 1.5) {
        if (uMirror > 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; vCol = vec3(0.0); return; }
        vec2 wp = vec2(p.x, p.z);
        // no open water under the plants
        if (vegCover(wp) > hash12(wp * 7.1)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; vCol = vec3(0.0); return; }
        float w = dropWave(wp, uDrop0) + dropWave(wp, uDrop1) + bubbles(wp) * uRipple;
        float a = ambient(wp) * uRipple;
        p.y += 0.05 * w + 0.012 * a;
        bright = 0.8 + 0.25 * a + 2.4 * abs(w);
      }
      float zr = zr0 + aEnd * aStreak * uStreak * 1.2 * smoothstep(0.5, 7.0, zr0);
      vec3 v = vec3(p.x - uCamX, p.y - uCamY, zr);
      float mir = 1.0;
      if (uMirror > 0.5) {
        // the reflection: the same cloud mirrored in the water plane, darker, rippled where the eye ray meets the water
        v.y = -p.y - uCamY;
        vec2 h = waterHit(v);
        if (underDeck(h) > 0.5 || vegCover(h) > hash12(aPos.xz * 3.7 + aPos.y)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; vCol = vec3(0.0); return; }
        float w = dropWave(h, uDrop0) + dropWave(h, uDrop1) + 0.6 * bubbles(h) * uRipple;
        float a = ambient(h) * uRipple;
        float depth = abs(p.y);
        v.x += (0.02 + 0.03 * depth) * a + w * (0.18 + 0.1 * depth);
        v.y += w * 0.15 * depth;
        // the far end of the reflection coils into a vortex near the end of the loop
        float tw = uTwist * smoothstep(15.0, 18.5, uS) * (1.0 - smoothstep(19.5, 22.5, uS));
        float ang = tw * pow(max(zr, 0.0) / 16.0, 1.8) * TAU;
        vec2 ax = vec2(0.0, -uCamY - 1.2);
        vec2 q = v.xy - ax;
        float c = cos(ang), s = sin(ang);
        v.xy = vec2(c * q.x - s * q.y, s * q.x + c * q.y) + ax;
        mir = (0.62 - 0.35 * min(1.0, abs(w) * 1.5)) * (1.0 - 0.15 * a);
      }
      vec4 pos = project(v);
      gl_Position = pos;
      float fog = exp(-zr0 / 15.0) * smoothstep(0.2, 1.4, zr0) * smoothstep(uL, uL - 7.0, zr0);
      vA = fog * (1.0 + 0.9 * exp(-zr0 / 5.0)) * (1.0 - aEnd * 0.97) * mir * bright * mistEdge * (aKind > 2.5 && aKind < 3.5 ? uMist : 1.0);
      vCol = aCol * (uMirror > 0.5 ? vec3(0.85, 0.95, 1.05) : vec3(1.0));
      float lum = max(aCol.r, max(aCol.g, aCol.b));
      gl_PointSize = uPts > 0.5 ? clamp(9.0 / pos.w, 1.0, 4.5) * (lum > 0.5 ? 1.6 : 1.0) : 1.0;
    }`
  const dotFs = `
    precision highp float;
    varying vec3 vCol; varying float vA;
    uniform float uPts, uGain;
    void main() {
      float m = 1.0;
      if (uPts > 0.5) { vec2 d = gl_PointCoord - 0.5; m = smoothstep(0.5, 0.15, length(d)); }
      gl_FragColor = vec4(vCol * vA * m * uGain, 1.0);
    }`

  const leshyVs = `
    attribute vec3 aPos; attribute float aFray; attribute float aSeed; attribute float aHead; attribute float aLum; attribute float aKind;
    attribute float aPart; attribute float aFlex;
    uniform float uLZ, uDeckY, uForm, uEyes, uHead, uNeck, uSpirit, uHeat, uLife, uLook;
    varying vec3 vCol; varying float vA; varying float vEye;
    ${COMMON}
    vec2 rot2(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
    void main() {
      vec3 q = aPos;
      float y0 = aPos.y;
      float t1 = TAU * uS / uT;
      // the wind where he stands, reaching higher parts a moment later
      float wnd = wind(uLZ - y0 * 0.5);
      int part = int(aPart + 0.5);
      // life and wind: every amplitude is small and slow, feet and roots stay glued to the planks
      if (part == ${LESHY_PART.root}) {
        // root tendrils creep and grip the boards, once a loop
        q.x += 0.008 * uLife * sin(t1 + aSeed * 6.0) * min(1.0, abs(q.x) * 3.0);
      }
      // breathing, about 6 s a breath: the chest widens, the shoulders and all above lift a little
      float br = sin(4.0 * t1);
      if (part == ${LESHY_PART.torso} && y0 > 1.6) q.xz *= 1.0 + 0.016 * br * uLife * smoothstep(1.6, 2.1, y0);
      q.y += 0.009 * br * uLife * smoothstep(1.9, 2.42, y0);
      // the arms hang from the shoulders and swing with the wind and the breath; the fingers curl and loosen
      if (part == ${LESHY_PART.armL} || part == ${LESHY_PART.armR}) {
        float side = part == ${LESHY_PART.armL} ? -1.0 : 1.0;
        vec3 sh = vec3(side * 0.3, 2.42, 0.0);
        float reach = clamp((2.42 - y0) / 1.9, 0.0, 1.0);
        float swing = 0.05 * wnd * reach + 0.025 * uLife * sin(2.0 * t1 + side) * reach;
        q.xy = sh.xy + rot2(q.xy - sh.xy, swing);
        q.yz = sh.yz + rot2(q.yz - sh.yz, 0.035 * uLife * sin(3.0 * t1 + side * 1.7) * reach);
        if (y0 < 0.95) q.z += 0.02 * uLife * sin(2.0 * t1 + side * 2.0) * (0.95 - y0) * 2.5;
      }
      // antlers bend with the wind, the tips most (∝ distance²) and a beat later
      if (part == ${LESHY_PART.antler}) {
        float d = max(0.0, y0 - uNeck - 0.42);
        q.x += (0.045 * wind(uLZ - 1.5 - d) + 0.01 * uLife * sin(2.0 * t1 + d)) * d * d;
      }
      // lichen and fine twigs flutter, fast and small
      q.x += aFlex * (0.012 * sin(24.0 * t1 + aSeed * 40.0) + 0.02 * wnd);
      q.z += aFlex * 0.008 * cos(19.0 * t1 + aSeed * 31.0);
      if (aHead > 0.5) {
        // the head: the slow raise from the keys, plus following the camera and small moves of attention
        vec3 d = q - vec3(0.0, uNeck, 0.0);
        d.xz = rot2(d.xz, uLook * uLife + 0.02 * uLife * sin(5.0 * t1 + 0.4));
        float c = cos(uHead + 0.015 * uLife * sin(7.0 * t1)), s = sin(uHead + 0.015 * uLife * sin(7.0 * t1));
        q = vec3(0.0, uNeck, 0.0) + vec3(d.x, d.y * c - d.z * s, d.y * s + d.z * c);
      }
      // weight from one leg to the other: the hips shift, the body above answers the other way
      float ws = sin(t1 + 0.7);
      q.x += 0.025 * ws * uLife * smoothstep(0.0, 1.3, y0);
      if (y0 > 1.3) q.xy = vec2(0.0, 1.3) + rot2(q.xy - vec2(0.0, 1.3), 0.02 * ws * uLife);
      // in a strong gust the whole figure leans a little, pivoting on the feet
      q.xy = rot2(q.xy, -0.014 * wnd);
      // a start when the drop breaks the water (18.7 s)
      float jolt = exp(-pow((uS - 18.85) / 0.08, 2.0));
      q.x += 0.02 * uLife * jolt * smoothstep(0.3, 2.0, y0);
      float ph = aSeed * TAU;
      float fr = aFray;
      // edges fray into the mist and gather again: integer cycles per loop
      float cyc = 0.5 + 0.5 * sin(TAU * 2.0 * uS / uT + ph * 7.0);
      float spread = fr * fr * (0.05 + 0.3 * cyc);
      q += vec3(sin(TAU * uS / uT + ph * 3.0), 0.6 * sin(TAU * 2.0 * uS / uT + ph * 5.0) + 0.5 * cyc, cos(TAU * uS / uT + ph * 4.0)) * spread;
      // forming and dissolving: the loose edge goes first, the core last
      float f = clamp(uForm * 1.6 - fr * 0.22 - fract(aSeed * 13.0) * 0.35, 0.0, 1.0);
      if (aKind > 0.5 && aKind < 2.5) f = uEyes;
      // spores: antlers and limbs shed dots that drift up and fade; four whole cycles a loop
      float age = fract(4.0 * uS / uT + aSeed * 17.0);
      if (aKind > 2.5) q += vec3(sin(ph * 5.0 + age * 3.0) * 0.12 * age + 0.35 * wnd * age, age * 0.7, cos(ph * 3.0 + age * 2.0) * 0.08 * age);
      q += (1.0 - f) * vec3(sin(ph * 11.0) * 2.4, fract(aSeed * 7.0) * 2.0 - 1.2, cos(ph * 5.0) * 1.2);
      vec3 w = vec3(q.x, uDeckY + q.y, uLZ + q.z);
      vec3 v = vec3(w.x - uCamX, -w.y - uCamY, mod(w.z - uCamZ + 2.0, uL) - 2.0);
      vec2 h = waterHit(v);
      if (underDeck(h) > 0.5 || vegCover(h) > fract(aSeed * 91.7 + 0.13)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; vCol = vec3(0.0); vEye = 0.0; return; }
      float wd = dropWave(h, uDrop0) + dropWave(h, uDrop1) + 0.6 * bubbles(h) * uRipple;
      float a = ambient(h) * uRipple;
      float depth = w.y;
      v.x += (0.02 + 0.03 * depth) * a + wd * (0.18 + 0.1 * depth);
      v.y += wd * 0.15 * depth;
      vec4 pos = project(v);
      gl_Position = pos;
      // the same fog and the same darkening and tint as the rest of the reflection, so he sits in the water
      float fog = exp(-v.z / 15.0) * smoothstep(0.2, 1.4, v.z);
      float broken = (0.62 - 0.35 * min(1.0, abs(wd) * 1.5)) * (1.0 - 0.15 * a);
      vEye = aKind;
      if (aKind > 2.5) {
        vCol = vec3(0.7, 0.76, 0.68) * vec3(0.85, 0.95, 1.05);
        vA = uSpirit * f * pow(sin(3.14159 * age), 1.5) * broken * fog * 1.5;
        gl_PointSize = clamp(10.0 / pos.w, 1.0, 2.5);
      } else if (aKind > 0.5) {
        // ember eyes: slow breathing heat, no flashes
        // two blinks a loop: the ember dims like a coal in a draught, never in the hook (first 3 s)
        float blink = 1.0 - 0.7 * min(1.0, uLife) * (exp(-pow((uS - 9.3) / 0.11, 2.0)) + exp(-pow((uS - 15.8) / 0.11, 2.0)));
        float heat = uEyes * uHeat * blink * (0.85 + 0.15 * sin(TAU * 3.0 * uS / uT + aSeed));
        vCol = aKind < 1.5 ? vec3(1.0, 0.48, 0.16) : vec3(0.95, 0.26, 0.04);
        vA = heat * broken * 1.6 * (aKind < 1.5 ? 1.25 : aLum * 0.8);
        gl_PointSize = aKind < 1.5 ? clamp(80.0 / pos.w, 5.0, 18.0) : clamp(20.0 / pos.w, 1.5, 4.0);
      } else {
        float edge = 1.0 - 0.7 * smoothstep(0.3, 2.2, fr);
        // bark and branch colour of the dead trees, through the cold tint of the water
        vCol = mix(vec3(0.66, 0.66, 0.6), vec3(0.5, 0.56, 0.56), smoothstep(0.2, 1.5, fr)) * vec3(0.85, 0.95, 1.05);
        vA = uSpirit * aLum * edge * f * f * broken * fog * 1.45;
        gl_PointSize = clamp(11.0 / pos.w, 1.1, 3.2);
      }
    }`
  const leshyFs = `
    precision highp float;
    varying vec3 vCol; varying float vA; varying float vEye;
    uniform float uGain;
    void main() {
      vec2 d = gl_PointCoord - 0.5;
      float r = length(d);
      float m = vEye > 0.5 && vEye < 1.5 ? exp(-r * r * 22.0) + 0.6 * smoothstep(0.18, 0.0, r) : smoothstep(0.5, 0.15, r);
      gl_FragColor = vec4(vCol * vA * m * uGain, 1.0);
    }`

  // floating plants ride the water: leaves wander a little around their stem and turn, flowers go with their leaf,
  // strands undulate along their length, duckweed jostles; heights follow the swell, drops and bubbles
  const vegVs = `
    attribute vec3 aPos; attribute vec3 aCol; attribute float aKind; attribute vec2 aAnchor; attribute float aPh; attribute float aAlong; attribute float aEnd;
    uniform float uSway, uStreak;
    varying vec3 vCol; varying float vA;
    ${COMMON}
    void main() {
      vec3 p = aPos;
      float ph = aPh * TAU;
      vec2 c = aAnchor;
      vec2 d = p.xz - c; d.y -= uL * floor(d.y / uL + 0.5);
      if (aKind < 1.5) {
        float th = uSway * 0.22 * sin(TAU * 2.0 * uS / uT + ph);
        d = vec2(cos(th) * d.x - sin(th) * d.y, sin(th) * d.x + cos(th) * d.y);
        vec2 off = uSway * vec2(0.05 * sin(TAU * 2.0 * uS / uT + ph * 3.0 + c.y * 0.4), 0.04 * cos(TAU * 3.0 * uS / uT + ph * 2.0 + c.x * 0.5));
        p.xz = c + off + d;
      } else if (aKind > 2.5) {
        vec2 n = normalize(vec2(-d.y, d.x) + 1e-5);
        p.xz += n * uSway * 0.1 * aAlong * sin(aAlong * 7.0 - TAU * 3.0 * uS / uT + ph);
      } else {
        p.x += uSway * 0.02 * sin(TAU * 2.0 * uS / uT + ph + p.z * 1.3);
        p.z += uSway * 0.02 * cos(TAU * 3.0 * uS / uT + ph + p.x * 1.1);
      }
      vec2 wp = p.xz;
      float w = dropWave(wp, uDrop0) + dropWave(wp, uDrop1) + bubbles(wp) * uRipple;
      float a = ambient(wp) * uRipple;
      p.y += 0.05 * w + 0.012 * a;
      float zr0 = mod(p.z - uCamZ, uL);
      float zr = zr0 + aEnd * 0.15 * uStreak * 1.2 * smoothstep(0.5, 7.0, zr0);
      vec4 pos = project(vec3(p.x - uCamX, p.y - uCamY, zr));
      gl_Position = pos;
      float fog = exp(-zr0 / 15.0) * smoothstep(0.2, 1.4, zr0) * smoothstep(uL, uL - 7.0, zr0);
      vA = fog * (1.0 + 0.9 * exp(-zr0 / 5.0)) * (1.0 - aEnd * 0.97) * (0.9 + 0.15 * a + 0.8 * abs(w));
      vCol = aCol;
      gl_PointSize = clamp(9.0 / pos.w, 1.0, 4.5) * (aKind > 0.5 && aKind < 1.5 ? 1.25 : 1.0);
    }`

  const capVs = `
    attribute vec2 aUV; attribute float aLine; attribute float aSeed; attribute vec2 aFrom; attribute float aEmit;
    uniform vec3 uLine; uniform float uCropX, uCropY, uS, uT, uY, uPx;
    varying float vA;
    const float TAU = 6.2831853;
    void main() {
      float f = aLine < 0.5 ? uLine.x : aLine < 1.5 ? uLine.y : uLine.z;
      // each dot gathers from the mist below at its own pace and leaves the same way
      float g = clamp(f * 1.5 - aSeed * 0.5, 0.0, 1.0);
      g = g * g * (3.0 - 2.0 * g);
      vec2 p = aUV + (1.0 - g) * aFrom + vec2(sin(TAU * 4.0 * uS / uT + aSeed * 40.0), cos(TAU * 3.0 * uS / uT + aSeed * 30.0)) * 0.0006;
      float a = g;
      float size = ${(CAP_STEP * 1.35).toFixed(2)} * uPx;
      if (aEmit > 0.5) {
        // spores leave the letters: up and a little sideways, fading; 12 whole cycles a loop (2 s each)
        float age = fract(12.0 * uS / uT + aSeed * 9.0);
        p += vec2(sin(aSeed * 50.0 + age * 4.0) * 0.012 * age, 0.05 * age);
        a = g * pow(1.0 - age, 1.3) * smoothstep(0.0, 0.08, age) * 1.1;
        size *= 0.8;
      }
      // caption units are widths of the 9:16 frame in the middle of the window (the MP4 crop)
      gl_Position = vec4(p.x * 2.0 * uCropX, (p.y + uY) * 2.0 * uCropY, 0.0, 1.0);
      vA = a * (f > 0.001 ? 1.0 : 0.0);
      gl_PointSize = max(1.5, size);
    }`
  const capFs = `
    precision highp float;
    varying float vA;
    uniform float uGain;
    void main() {
      vec2 d = gl_PointCoord - 0.5;
      float m = smoothstep(0.5, 0.1, length(d));
      gl_FragColor = vec4(vec3(0.86, 0.88, 0.84) * vA * m * uGain, 1.0);
    }`

  const density = pickDensity()
  const world = buildWorld(density)
  const vegKey = (p: SwampParams) => [p.veg, p.leaf, p.bloom, p.duckweed, p.strands, p.seed].join(',')
  let veg = buildVeg(getProps(), density)
  let builtVeg = vegKey(getProps())
  const vegTex = new DataTexture(veg.mask, VEG_MW, VEG_MH, RGBAFormat, UnsignedByteType)
  vegTex.magFilter = LinearFilter; vegTex.minFilter = LinearFilter; vegTex.generateMipmaps = false
  vegTex.needsUpdate = true
  const deckTex = new DataTexture(world.deckMask, DECK_MW, DECK_MH, RGBAFormat, UnsignedByteType)
  deckTex.magFilter = NearestFilter; deckTex.minFilter = NearestFilter; deckTex.generateMipmaps = false
  deckTex.needsUpdate = true
  const leshy = buildLeshy(Math.max(0.7, density))
  const caps = buildCaptionDots()

  const drop0 = new Vector4(), drop1 = new Vector4()
  const shared: Record<string, { value: unknown }> = {
    uS: { value: 0 }, uT: { value: T }, uL: { value: L }, uCamZ: { value: 0 }, uCamX: { value: 0 }, uCamY: { value: 1 },
    uPitch: { value: 0 }, uYaw: { value: 0 }, uAspect: { value: 9 / 16 }, uF: { value: 1 / Math.tan((70 * Math.PI / 180) / 2) },
    uRipple: { value: 1 }, uDrop0: { value: drop0 }, uDrop1: { value: drop1 }, uStreak: { value: 1 }, uMist: { value: 1 }, uTwist: { value: 0.3 },
    uVeg: { value: vegTex }, uDeck: { value: deckTex }, uWind: { value: 1 },
    uBub: { value: BUB_SPOTS.map(([x, z, ph, a]) => new Vector4(x, z, ph, a * 0.6)) },
  }
  const additive = (m: RawShaderMaterial) => {
    m.blending = CustomBlending; m.blendEquation = AddEquation; m.blendSrc = OneFactor; m.blendDst = OneFactor
    return m
  }
  const mat = (vs: string, fs: string, extra: Record<string, { value: unknown }>) => additive(new RawShaderMaterial({
    vertexShader: vs, fragmentShader: fs, uniforms: { ...shared, ...extra }, side: DoubleSide, transparent: true, depthTest: false, depthWrite: false,
  }))

  const geos: BufferGeometry[] = []
  const mats: RawShaderMaterial[] = []
  const worldGeo = (stride: number) => {
    const g = new BufferGeometry()
    const buf = new InterleavedBuffer(world.data, stride)
    g.setAttribute('aPos', new InterleavedBufferAttribute(buf, 3, 0))
    g.setAttribute('aCol', new InterleavedBufferAttribute(buf, 3, 3))
    g.setAttribute('aStreak', new InterleavedBufferAttribute(buf, 1, 6))
    g.setAttribute('aKind', new InterleavedBufferAttribute(buf, 1, 7))
    g.setAttribute('aPrm', new InterleavedBufferAttribute(buf, 1, 8))
    g.setAttribute('aPrm2', new InterleavedBufferAttribute(buf, 1, 9))
    g.setAttribute('aEnd', new InterleavedBufferAttribute(buf, 1, 10))
    g.setDrawRange(0, stride === 11 ? world.count * 2 : world.count)
    geos.push(g)
    return g
  }
  const lineGeo = worldGeo(11)
  const dotGeo = worldGeo(22)
  const worldMats: RawShaderMaterial[] = []
  // order: reflection streaks, reflection dots, real streaks, real dots
  let order = 0
  for (const mirror of [1, 0]) {
    for (const pts of [0, 1]) {
      const m = mat(worldVs, dotFs, { uPts: { value: pts }, uMirror: { value: mirror }, uGain: { value: 0 } })
      worldMats.push(m); mats.push(m)
      const o = pts ? new Points(dotGeo, m) : new LineSegments(lineGeo, m)
      o.frustumCulled = false; o.renderOrder = order++
      scene.add(o)
    }
  }

  const vegGeo = (stride: number) => {
    const g = new BufferGeometry()
    const buf = new InterleavedBuffer(veg.data, stride)
    g.setAttribute('aPos', new InterleavedBufferAttribute(buf, 3, 0))
    g.setAttribute('aCol', new InterleavedBufferAttribute(buf, 3, 3))
    g.setAttribute('aKind', new InterleavedBufferAttribute(buf, 1, 6))
    g.setAttribute('aAnchor', new InterleavedBufferAttribute(buf, 2, 7))
    g.setAttribute('aPh', new InterleavedBufferAttribute(buf, 1, 9))
    g.setAttribute('aAlong', new InterleavedBufferAttribute(buf, 1, 10))
    g.setAttribute('aEnd', new InterleavedBufferAttribute(buf, 1, 11))
    g.setDrawRange(0, stride === 12 ? veg.count * 2 : veg.count)
    return g
  }
  const vegMats = [0, 1].map((pts) => {
    const m = mat(vegVs, dotFs, { uPts: { value: pts }, uGain: { value: 0 }, uSway: { value: 1 } })
    mats.push(m)
    return m
  })
  const vegLines = new LineSegments(vegGeo(12), vegMats[0])
  const vegDots = new Points(vegGeo(24), vegMats[1])
  for (const o of [vegLines, vegDots]) { o.frustumCulled = false; o.renderOrder = order++; scene.add(o) }
  let lastVegBuild = 0
  const rebuildVeg = (p: SwampParams, now: number) => {
    const key = vegKey(p)
    if (key === builtVeg || now - lastVegBuild < 150) return
    lastVegBuild = now; builtVeg = key
    veg = buildVeg(p, density)
    vegTex.image.data = veg.mask; vegTex.needsUpdate = true
    vegLines.geometry.dispose(); vegDots.geometry.dispose()
    vegLines.geometry = vegGeo(12); vegDots.geometry = vegGeo(24)
  }

  const lg = new BufferGeometry()
  {
    const buf = new InterleavedBuffer(leshy.data, LESHY_F)
    lg.setAttribute('aPos', new InterleavedBufferAttribute(buf, 3, 0))
    lg.setAttribute('aFray', new InterleavedBufferAttribute(buf, 1, 3))
    lg.setAttribute('aSeed', new InterleavedBufferAttribute(buf, 1, 4))
    lg.setAttribute('aHead', new InterleavedBufferAttribute(buf, 1, 5))
    lg.setAttribute('aLum', new InterleavedBufferAttribute(buf, 1, 6))
    lg.setAttribute('aKind', new InterleavedBufferAttribute(buf, 1, 7))
    lg.setAttribute('aPart', new InterleavedBufferAttribute(buf, 1, 8))
    lg.setAttribute('aFlex', new InterleavedBufferAttribute(buf, 1, 9))
    lg.setDrawRange(0, leshy.count)
    geos.push(lg)
  }
  const leshyMat = mat(leshyVs, leshyFs, {
    uLZ: { value: 0 }, uDeckY: { value: DECK_Y }, uForm: { value: 1 }, uEyes: { value: 1 }, uHead: { value: 0 }, uNeck: { value: leshy.neck },
    uSpirit: { value: 1 }, uHeat: { value: 1 }, uGain: { value: 1 }, uLife: { value: 1 }, uLook: { value: 0 },
  })
  mats.push(leshyMat)
  const leshyPts = new Points(lg, leshyMat)
  leshyPts.frustumCulled = false; leshyPts.renderOrder = order++
  scene.add(leshyPts)

  let capMat: RawShaderMaterial | null = null
  if (caps) {
    const cg = new BufferGeometry()
    const buf = new InterleavedBuffer(caps.data, 7)
    cg.setAttribute('aUV', new InterleavedBufferAttribute(buf, 2, 0))
    cg.setAttribute('aLine', new InterleavedBufferAttribute(buf, 1, 2))
    cg.setAttribute('aSeed', new InterleavedBufferAttribute(buf, 1, 3))
    cg.setAttribute('aFrom', new InterleavedBufferAttribute(buf, 2, 4))
    cg.setAttribute('aEmit', new InterleavedBufferAttribute(buf, 1, 6))
    cg.setDrawRange(0, caps.count)
    geos.push(cg)
    capMat = additive(new RawShaderMaterial({
      vertexShader: capVs, fragmentShader: capFs, transparent: true, depthTest: false, depthWrite: false,
      uniforms: { uLine: { value: [0, 0, 0] }, uCropX: { value: 1 }, uCropY: { value: 9 / 16 }, uS: { value: 0 }, uT: { value: T }, uY: { value: 0.62 }, uPx: { value: 1 }, uGain: { value: 0.95 } },
    }))
    mats.push(capMat)
    const cp = new Points(cg, capMat)
    cp.frustumCulled = false; cp.renderOrder = order++
    scene.add(cp)
  }

  /** caption visibility 0..1 per line at loop time s (gather 0.9 s, hold, dissolve 0.9 s) */
  const captionForm = (s: number) => CAPTIONS.map(([, a, b]) => smooth(a, a + 0.9, s) * (1 - smooth(b - 0.9, b, s)))
  let onCaption: ((form: number[]) => void) | null = null

  const draw = (t: number) => {
    const p = getProps()
    // the canvas fills the window: cap the drawing buffer at about 3.2 Mpx so a large screen stays smooth
    const area = Math.max(1, canvas.clientWidth * canvas.clientHeight)
    const dpr = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(3.2e6 / area))
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr)
    if (w > 0 && h > 0 && (canvas.width !== w || canvas.height !== h)) renderer.setSize(w, h, false)
    const s = ((t % T) + T) % T
    const [camZ, speed] = camAt(s)
    const [camY, pitch, camX] = keyed(CAM_KEYS, s)
    // the leshy stands still on the boardwalk at LZ; the camera passes the spot only during the rush, while he is gone
    const rel = ((LZ - camZ) % L + L) % L
    const lz = LZ
    const form = s < 19 ? smooth(-1.0, 1.6, s) : s < 23 ? 1 - smooth(18.9, 21.6, s) : smooth(23.0, 25.6, s)
    const eyes = s < 22 ? 1 - smooth(19.6, 21.2, s) : smooth(22.6, 23.6, s)
    // look slightly towards the boardwalk so he sits near the middle of the frame
    const yaw = Math.atan2(0 - camX, rel) * 0.75

    shared.uS.value = s
    shared.uCamZ.value = camZ
    shared.uCamX.value = camX
    shared.uCamY.value = camY
    shared.uPitch.value = pitch
    shared.uYaw.value = yaw
    shared.uAspect.value = canvas.width / Math.max(1, canvas.height)
    shared.uRipple.value = p.ripple
    // streaks follow the camera speed: short in the slow dolly, long in the rush
    shared.uStreak.value = p.streak * Math.min(2.5, Math.max(0.3, speed / V))
    shared.uMist.value = p.mist
    shared.uTwist.value = p.twist
    // drops: a small one in the hook, a big one that breaks him at the end of the approach
    const dropAt = (d: Vector4, sd: number, ahead: number, x: number, amp: number) => d.set(x, camAt(sd)[0] + ahead, sd, amp * p.ripple)
    dropAt(drop0, 0.5, 3.2, -0.95, 0.55)
    dropAt(drop1, 18.7, 3.4, -0.7, 1.0)

    for (const m of worldMats) m.uniforms.uGain.value = (m.uniforms.uPts.value ? 0.9 : 0.42) * p.light
    rebuildVeg(p, performance.now())
    for (const m of vegMats) { m.uniforms.uGain.value = (m.uniforms.uPts.value ? 0.9 : 0.42) * p.light; m.uniforms.uSway.value = p.sway }
    leshyMat.uniforms.uLZ.value = lz
    leshyMat.uniforms.uForm.value = form
    leshyMat.uniforms.uEyes.value = eyes
    leshyMat.uniforms.uHead.value = keyed(HEAD_KEYS, s)[0]
    leshyMat.uniforms.uSpirit.value = p.spirit
    leshyMat.uniforms.uHeat.value = p.heat
    leshyMat.uniforms.uLife.value = p.life
    // he follows the camera with his head, a few degrees at most
    leshyMat.uniforms.uLook.value = Math.max(-0.12, Math.min(0.12, Math.atan2(camX, Math.max(0.5, rel)) * 0.6))
    shared.uWind.value = p.wind
    leshyMat.uniforms.uGain.value = p.light
    const cf = captionForm(s)
    if (capMat) {
      capMat.uniforms.uLine.value = p.caption === 'dots' ? cf : [0, 0, 0]
      const cropW = Math.min(canvas.width, canvas.height * 9 / 16)
      capMat.uniforms.uCropX.value = cropW / Math.max(1, canvas.width)
      capMat.uniforms.uCropY.value = cropW / Math.max(1, canvas.height)
      capMat.uniforms.uPx.value = cropW / 1000
      capMat.uniforms.uS.value = s
    }
    if (onCaption) onCaption(cf)
    renderer.render(scene, camera)
  }

  let clock = 0, last = performance.now()
  const frame = (now: number) => {
    if (!alive) return
    const dt = Math.min(0.05, (now - last) / 1000); last = now
    clock += dt * getProps().tempo
    draw(clock)
    if (!paused) raf = requestAnimationFrame(frame)
  }
  if (!opts.manual) raf = requestAnimationFrame(frame)

  const engine: SwampEngine & { onCaption?: (f: (form: number[]) => void) => void } = {
    period: T,
    renderAt(t: number) { if (alive) draw(t) },
    setPaused(next: boolean) {
      if (opts.manual || next === paused || !alive) return
      paused = next
      if (!paused) { last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(frame) }
    },
    dispose() {
      if (!alive) return
      alive = false
      cancelAnimationFrame(raf)
      for (const g of geos) g.dispose()
      vegLines.geometry.dispose(); vegDots.geometry.dispose(); vegTex.dispose(); deckTex.dispose()
      for (const m of mats) m.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
    onCaption(f) { onCaption = f },
  }
  return engine
}
