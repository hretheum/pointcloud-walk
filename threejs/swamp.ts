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
  RawShaderMaterial, Vector4, CustomBlending, AddEquation, OneFactor, DoubleSide,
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

/** lily pads (uniform array size) and marsh gas bubbles */
const PADS = 28
const BUBBLES = 8
/** bubble spots in view of the slow dolly, on both sides of the boardwalk: x, z, phase, size */
const BUB_SPOTS = [[-1.05, 2.6, 0.05, 1], [1.2, 3.4, 0.37, 0.9], [-1.5, 4.3, 0.61, 1], [-0.95, 5.2, 0.22, 1], [1.45, 6.1, 0.83, 1], [-1.3, 7.0, 0.48, 1.1], [1.0, 8.2, 0.71, 0.9], [-1.8, 9.4, 0.93, 1]]

// world point kinds (shader): 0 solid, 1 water surface, 2 reed (sways), 3 mist (drifts, not mirrored),
// 4 lily pad (floats with the water, not mirrored), 5 marsh gas bubble (prm = spot index, prm2 = ring angle or -1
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
  // the scanner's own light: bright near the boardwalk, falling off sideways
  const lit = (x: number, y: number) => 0.35 + 0.9 * Math.exp(-(x * x) / 10) * (0.6 + 0.4 * Math.exp(-Math.abs(y - 1.4) / 3))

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
  const onDeck = (x: number, z: number) => Math.abs(x) < DECK_W && ((z / 0.24) % 1 + 1) % 1 < 0.84

  // water lily pads (grążele) in clusters: round leaves with a notch that float on the water and hide the reflection
  // under them. Kept off the line of sight from the camera to the leshy's reflection.
  const pads: { x: number; z: number; r: number; notch: number }[] = []
  for (let c = 0; pads.length < PADS; c++) {
    const side = rand() < 0.6 ? -1 : 1
    const cx = side * (0.95 + rand() * 3.0), cz = rand() * L
    let dz = cz - LZ; dz -= Math.round(dz / L) * L
    if (side < 0 && cx > -1.9 && dz > -7 && dz < 0.8) continue
    const n = 3 + Math.floor(rand() * 4)
    for (let i = 0; i < n && pads.length < PADS; i++) {
      const x = cx + gauss() * 0.35, z = cz + gauss() * 0.45
      if (Math.abs(x) < DECK_W + 0.25) continue
      pads.push({ x, z: ((z % L) + L) % L, r: 0.13 + rand() * 0.17, notch: rand() * TAU })
    }
  }
  const inPad = (x: number, z: number) => {
    for (const p of pads) {
      let dz = z - p.z; dz -= Math.round(dz / L) * L
      const d = Math.hypot(x - p.x, dz)
      if (d > p.r) continue
      let da = Math.atan2(dz, x - p.x) - p.notch; da -= Math.round(da / TAU) * TAU
      if (Math.abs(da) > 0.32) return p
    }
    return null
  }
  const padPoint = (x: number, z: number, p: { x: number; z: number; r: number }) => {
    let dz = z - p.z; dz -= Math.round(dz / L) * L
    const rim = Math.hypot(x - p.x, dz) / p.r
    const vein = Math.abs(Math.sin(Math.atan2(dz, x - p.x) * 7)) < 0.12 ? 1.25 : 1
    const k = (0.55 + 0.4 * Math.pow(rim, 6)) * vein * lit(x, 0)
    push(x, 0.012 + 0.02 * Math.pow(rim, 8), z, 0.42 * k, 0.54 * k, 0.36 * k, 0.15, 4)
  }

  // a surface point under the scanner: boardwalk plank, hummock or water
  const surfacePoint = (x: number, z: number, kMul: number) => {
    if (Math.abs(x) > 9) return
    if (onDeck(x, z)) {
      const k = 0.62 * lit(x, DECK_Y) * kMul
      push(x, DECK_Y + rand() * 0.01, z, 0.82 * k, 0.78 * k, 0.68 * k, 0.6, 0)
      return
    }
    if (Math.abs(x) < DECK_W + 0.05) return // gaps between planks: nothing comes back
    const hy = humAt(x, z)
    if (hy > 0) {
      const k = 0.4 * lit(x, hy) * kMul
      push(x, hy + rand() * 0.03, z, 0.55 * k, 0.56 * k, 0.4 * k, 0.8, 0)
      return
    }
    const pad = inPad(x, z)
    if (pad) { padPoint(x, z, pad); return }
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
  BUB_SPOTS.forEach(([bx, bz], i) => {
    for (let j = 0; j < 220; j++) push(bx, 0.01, bz, 0.7, 0.78, 0.8, 0.1, 5, i, (j / 220) * TAU)
    for (let j = 0; j < 24; j++) push(bx + gauss() * 0.02, 0.01 + rand() * 0.035, bz + gauss() * 0.02, 0.8, 0.86, 0.86, 0.1, 5, i, -1)
  })
  // the pads get a denser scan of their own so the leaves read as solid
  for (const p of pads) {
    const n = Math.round(p.r * p.r * 9000)
    for (let i = 0; i < n; i++) {
      const a = rand() * TAU, r = Math.sqrt(rand()) * p.r
      const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r
      if (inPad(x, z)) padPoint(x, z, p)
    }
  }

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
    const y = Math.pow(rand(), 0.8) * DECK_Y
    const k = (0.16 + 0.22 * (y / DECK_Y)) * lit(sx, y) * (((y / 0.11) % 1) < 0.85 ? 1 : 0.35)
    push(sx + gauss() * 0.005, y, rand() * L, 0.62 * k, 0.58 * k, 0.5 * k, 0.15, 0)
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
  return { data, count: n, pads }
}

// the leshy, in local metres: feet on the boardwalk at the origin, facing the camera (-z).
// per point: x, y, z, fray (0 core .. 3 loose mist), seed, head (rotates with the head), lum, kind (0 body, 1 eye core, 2 eye glow)
function buildLeshy(density: number) {
  const { rand, gauss } = rng(5)
  const pts: number[] = []
  const push = (x: number, y: number, z: number, fray: number, head: number, lum: number, kind = 0) => {
    pts.push(x, y, z, fray, rand(), head, lum, kind)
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
      seg(p, [p[0] + dx * l, p[1] + dy * l, p[2] + dz * l], 0.008, 0.003, 260 * l, head, lum * 0.9)
    }
    if (r0 < 0.03) return
    const strands = Math.round(len * 3)
    for (let k = 0; k < strands; k++) {
      const p = lerp3(a, b, rand()), l = 0.12 + rand() * 0.3
      seg(p, [p[0] + gauss() * 0.03, p[1] - l, p[2] + gauss() * 0.03], 0.012, 0.02, 320 * l, head, lum * 0.55)
    }
  }

  // legs: two root-like strands, splaying into tendrils on the boardwalk
  for (const s of [-1, 1]) {
    limb([s * 0.16, 0, 0.02], [s * 0.13, 0.62, -0.03], 0.07, 0.08, 1500)
    limb([s * 0.13, 0.62, -0.03], [s * 0.11, 1.32, 0], 0.08, 0.1, 1500)
    for (let r = 0; r < 4; r++) {
      const a = (r / 4 - 0.4) * 2.2 + (s > 0 ? 0 : Math.PI)
      limb([s * 0.16, 0.02, 0.02], [s * 0.16 + Math.cos(a) * 0.45, 0.0, 0.02 + Math.sin(a) * 0.35], 0.03, 0.01, 520)
    }
  }
  // torso: a gaunt bundle of branches, hips to shoulders, a hollow chest of ribs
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
    for (let j = 0; j < 7; j++) limb([(j - 3) * 0.025, NECK + 0.08, -0.1], [(j - 3) * 0.04 + gauss() * 0.02, NECK - 0.28 - rand() * 0.2, -0.12], 0.008, 0.004, 400, 1, 0.8)
  }
  // arms: too long, hanging past the knees, with twig fingers
  for (const s of [-1, 1]) {
    const sh = [s * 0.3, 2.42, 0], el = [s * 0.6, 1.7, 0.02], wr = [s * 0.62, 0.95, -0.06]
    limb(sh, el, 0.05, 0.04, 1300)
    limb(el, wr, 0.04, 0.03, 1300)
    for (let f = 0; f < 5; f++) {
      const tip = [wr[0] + s * (f - 2) * 0.04 + s * 0.02, wr[1] - 0.38 - rand() * 0.2, wr[2] + (f - 2) * 0.03]
      limb(wr, tip, 0.012, 0.004, 500)
    }
  }
  // antlers: a curved main beam each side with upward tines, and twigs on the tines; wide and tall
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
          limb(q, [q[0] + sd * (0.12 + rand() * 0.1), q[1] + 0.14 + rand() * 0.1, q[2]], 0.01, 0.005, 900, 1, 0.9)
        }
      }
    }
  }
  // loose mist around him: points that belong to the figure but drift far out (high fray)
  {
    const n = Math.round(9000 * density)
    for (let i = 0; i < n; i++) {
      const y = rand() * 4.4
      const w = 0.25 + 0.6 * Math.exp(-Math.pow((y - 3.7) / 0.6, 2)) * 1.4
      push(gauss() * w, y, gauss() * 0.3, 1.6 + rand() * 1.6, y > NECK ? 1 : 0, 0.55)
    }
  }
  // the eyes: a hot core each and a glow of small embers around it
  for (const s of [-1, 1]) {
    const ex = s * 0.07, ey = NECK + 0.27, ez = -0.13
    push(ex, ey, ez, 0, 1, 1, 1)
    for (let i = 0; i < 90; i++) push(ex + gauss() * 0.02, ey + gauss() * 0.012, ez + gauss() * 0.01, rand() * 0.3, 1, 0.6 + rand() * 0.4, 2)
  }
  // spore emitters: copies of core points on the antlers, the arms and the legs (kind 3)
  const nBody = pts.length / 8
  for (let i = 0; i < nBody; i++) {
    const o = i * 8, x = pts[o], y = pts[o + 1]
    if (pts[o + 7] !== 0 || pts[o + 3] > 0.3) continue
    const antler = y > NECK + 0.45, arm = Math.abs(x) > 0.34 && y < 2.4, leg = y < 1.3
    if (!(antler || arm || leg) || rand() > (antler ? 0.14 : 0.07)) continue
    pts.push(x, y, pts[o + 2], 0.1, rand(), pts[o + 5], 1, 3)
  }
  return { data: new Float32Array(pts), count: pts.length / 8, neck: NECK }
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
  float underDeck(vec2 h) {
    return step(abs(h.x), ${(DECK_W + 0.06).toFixed(3)}) * step(fract(h.y / 0.24), 0.84);
  }
  // lily pads (x, z, radius, notch angle) hide the reflection under them too
  uniform vec4 uPad[${PADS}];
  float underPad(vec2 h) {
    for (int i = 0; i < ${PADS}; i++) {
      vec4 p = uPad[i];
      float dz = mod(h.y - p.y + uL * 0.5, uL) - uL * 0.5;
      vec2 d = vec2(h.x - p.x, dz);
      if (dot(d, d) > p.z * p.z) continue;
      float da = atan(d.y, d.x) - p.w;
      da -= TAU * floor(da / TAU + 0.5);
      if (abs(da) > 0.32) return 1.0;
    }
    return 0.0;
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
        p.x += sin(TAU * 2.0 * uS / uT + aPrm * 6.0 + p.z * 0.3) * 0.07 * aPrm2;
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
      if ((aKind > 0.5 && aKind < 1.5) || (aKind > 3.5 && aKind < 4.5)) {
        if (uMirror > 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; vCol = vec3(0.0); return; }
        vec2 wp = vec2(p.x, p.z);
        float w = dropWave(wp, uDrop0) + dropWave(wp, uDrop1) + bubbles(wp) * uRipple;
        float a = ambient(wp) * uRipple;
        p.y += 0.05 * w + 0.012 * a;
        // pads ride the swell and only glint a little
        bright = aKind > 3.5 ? 0.9 + 0.15 * a + 0.8 * abs(w) : 0.8 + 0.25 * a + 2.4 * abs(w);
      }
      float zr = zr0 + aEnd * aStreak * uStreak * 1.2 * smoothstep(0.5, 7.0, zr0);
      vec3 v = vec3(p.x - uCamX, p.y - uCamY, zr);
      float mir = 1.0;
      if (uMirror > 0.5) {
        // the reflection: the same cloud mirrored in the water plane, darker, rippled where the eye ray meets the water
        v.y = -p.y - uCamY;
        vec2 h = waterHit(v);
        if (underDeck(h) > 0.5 || underPad(h) > 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; vCol = vec3(0.0); return; }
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
    uniform float uLZ, uDeckY, uForm, uEyes, uHead, uNeck, uSpirit, uHeat;
    varying vec3 vCol; varying float vA; varying float vEye;
    ${COMMON}
    void main() {
      vec3 q = aPos;
      if (aHead > 0.5) {
        vec3 d = q - vec3(0.0, uNeck, 0.0);
        float c = cos(uHead), s = sin(uHead);
        q = vec3(0.0, uNeck, 0.0) + vec3(d.x, d.y * c - d.z * s, d.y * s + d.z * c);
      }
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
      if (aKind > 2.5) q += vec3(sin(ph * 5.0 + age * 3.0) * 0.12 * age, age * 0.7, cos(ph * 3.0 + age * 2.0) * 0.08 * age);
      q += (1.0 - f) * vec3(sin(ph * 11.0) * 2.4, fract(aSeed * 7.0) * 2.0 - 1.2, cos(ph * 5.0) * 1.2);
      vec3 w = vec3(q.x, uDeckY + q.y, uLZ + q.z);
      vec3 v = vec3(w.x - uCamX, -w.y - uCamY, mod(w.z - uCamZ + 2.0, uL) - 2.0);
      vec2 h = waterHit(v);
      if (underDeck(h) > 0.5 || underPad(h) > 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; vCol = vec3(0.0); vEye = 0.0; return; }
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
        float heat = uEyes * uHeat * (0.85 + 0.15 * sin(TAU * 3.0 * uS / uT + aSeed));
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

  const capVs = `
    attribute vec2 aUV; attribute float aLine; attribute float aSeed; attribute vec2 aFrom; attribute float aEmit;
    uniform vec3 uLine; uniform float uAspect, uS, uT, uY, uPx;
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
      gl_Position = vec4(p.x * 2.0, (p.y + uY) * 2.0 * uAspect, 0.0, 1.0);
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
  const leshy = buildLeshy(Math.max(0.7, density))
  const caps = buildCaptionDots()

  const drop0 = new Vector4(), drop1 = new Vector4()
  const shared: Record<string, { value: unknown }> = {
    uS: { value: 0 }, uT: { value: T }, uL: { value: L }, uCamZ: { value: 0 }, uCamX: { value: 0 }, uCamY: { value: 1 },
    uPitch: { value: 0 }, uYaw: { value: 0 }, uAspect: { value: 9 / 16 }, uF: { value: 1 / Math.tan((70 * Math.PI / 180) / 2) },
    uRipple: { value: 1 }, uDrop0: { value: drop0 }, uDrop1: { value: drop1 }, uStreak: { value: 1 }, uMist: { value: 1 }, uTwist: { value: 0.3 },
    uPad: { value: Array.from({ length: PADS }, (_, i) => { const p = world.pads[i]; return p ? new Vector4(p.x, p.z, p.r, p.notch) : new Vector4(0, 0, 0, 0) }) },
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

  const lg = new BufferGeometry()
  {
    const buf = new InterleavedBuffer(leshy.data, 8)
    lg.setAttribute('aPos', new InterleavedBufferAttribute(buf, 3, 0))
    lg.setAttribute('aFray', new InterleavedBufferAttribute(buf, 1, 3))
    lg.setAttribute('aSeed', new InterleavedBufferAttribute(buf, 1, 4))
    lg.setAttribute('aHead', new InterleavedBufferAttribute(buf, 1, 5))
    lg.setAttribute('aLum', new InterleavedBufferAttribute(buf, 1, 6))
    lg.setAttribute('aKind', new InterleavedBufferAttribute(buf, 1, 7))
    lg.setDrawRange(0, leshy.count)
    geos.push(lg)
  }
  const leshyMat = mat(leshyVs, leshyFs, {
    uLZ: { value: 0 }, uDeckY: { value: DECK_Y }, uForm: { value: 1 }, uEyes: { value: 1 }, uHead: { value: 0 }, uNeck: { value: leshy.neck },
    uSpirit: { value: 1 }, uHeat: { value: 1 }, uGain: { value: 1 },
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
      uniforms: { uLine: { value: [0, 0, 0] }, uAspect: { value: 9 / 16 }, uS: { value: 0 }, uT: { value: T }, uY: { value: 0.62 }, uPx: { value: 1 }, uGain: { value: 0.95 } },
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
    const dpr = Math.min(2, window.devicePixelRatio || 1)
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
    leshyMat.uniforms.uLZ.value = lz
    leshyMat.uniforms.uForm.value = form
    leshyMat.uniforms.uEyes.value = eyes
    leshyMat.uniforms.uHead.value = keyed(HEAD_KEYS, s)[0]
    leshyMat.uniforms.uSpirit.value = p.spirit
    leshyMat.uniforms.uHeat.value = p.heat
    leshyMat.uniforms.uGain.value = p.light
    const cf = captionForm(s)
    if (capMat) {
      capMat.uniforms.uLine.value = p.caption === 'dots' ? cf : [0, 0, 0]
      capMat.uniforms.uAspect.value = canvas.width / Math.max(1, canvas.height)
      capMat.uniforms.uPx.value = canvas.width / 1000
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
      for (const m of mats) m.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
    onCaption(f) { onCaption = f },
  }
  return engine
}
