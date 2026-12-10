// Pure builders of the swamp scene, no three.js and no DOM: the world (scan of the swamp and the boardwalk), the
// floating plants, the leshy, and the shared constants of the loop. Used by the scene (swamp.ts) and by the worker
// that builds the next place along the boardwalk in the background (swamp-worker.ts).

/** loop length (s), mean dolly speed (m/s); the world repeats every L = V * T metres so the loop has no seam */
export const T = 24
export const V = 1.25
export const L = T * V
export const DECK_Y = 0.35
export const DECK_W = 0.58
export const TAU = Math.PI * 2
/** where the leshy stands on the boardwalk (world z), between two tall mooring posts */
export const LZ = 11.5
/** slow dolly while he is there; the rest of the loop length is covered in a streaked rush while he is dissolved */
export const V_SLOW = 0.3
export const rushWindow = (s: number) => {
  const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
  return sm(20.6, 21.4, s) * (1 - sm(22.4, 23.2, s))
}
export const CAM_PATH = (() => {
  const N = 2400, z = new Float64Array(N + 1), spd = new Float64Array(N + 1)
  let rush = 0
  for (let i = 0; i < N; i++) rush += rushWindow((i + 0.5) * T / N) * T / N
  const vr = (L - V_SLOW * T) / rush
  for (let i = 0; i <= N; i++) spd[i] = V_SLOW + vr * rushWindow(i * T / N)
  for (let i = 0; i < N; i++) z[i + 1] = z[i] + (V_SLOW + vr * rushWindow((i + 0.5) * T / N)) * T / N
  return { N, z, spd }
})()
/** camera z and speed at loop time s (z(0) = 0, z(T) = L) */
export function camAt(s: number): [number, number] {
  const f = Math.min(CAM_PATH.N, Math.max(0, (s / T) * CAM_PATH.N)), i = Math.min(CAM_PATH.N - 1, Math.floor(f)), t = f - i
  return [CAM_PATH.z[i] + (CAM_PATH.z[i + 1] - CAM_PATH.z[i]) * t, CAM_PATH.spd[i] + (CAM_PATH.spd[i + 1] - CAM_PATH.spd[i]) * t]
}

/** the caption lines, one at a time: [text, start s, end s] */
export const CAPTIONS: [string, number, number][] = [
  ['LESHY — Slavic spirit of forests and swamps.', 1.3, 6.6],
  ['He casts no shadow.', 8.2, 12.6],
  ['Only still water shows him.', 14.6, 19.6],
]

export function rng(seed0: number) {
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
export const lit = (x: number, y: number) => 0.35 + 0.9 * Math.exp(-(x * x) / 10) * (0.6 + 0.4 * Math.exp(-Math.abs(y - 1.4) / 3))
/** marsh gas bubbles */
export const BUBBLES = 8
/** bubble spots in view of the slow dolly, on both sides of the boardwalk: x, z, phase, size */
export const BUB_SPOTS = [[-1.05, 2.6, 0.05, 1], [1.2, 3.4, 0.37, 0.9], [-1.5, 4.3, 0.61, 1], [-0.95, 5.2, 0.22, 1], [1.45, 6.1, 0.83, 1], [-1.3, 7.0, 0.48, 1.1], [1.0, 8.2, 0.71, 0.9], [-1.8, 9.4, 0.93, 1]]

// world point kinds (shader): 0 solid, 1 water surface, 2 reed (sways), 3 mist (drifts, not mirrored),
// 5 marsh gas bubble (prm = spot index, prm2 = ring angle or -1
// for the dome before it bursts)
/** the place along the boardwalk: 0 is the default place; others reshuffle the deck, trees, reeds, hummocks and plants */
export const placeSeed = (place: number, base: number, mul: number) => (base + Math.imul(place, mul)) | 0
/** the next place of a journey along the boardwalk (deterministic, 1..9999) */
export const nextPlace = (place: number) => ((Math.imul(place + 7, 1103515245) + 12345) >>> 0) % 9999 + 1

export function buildWorld(density: number, place = 0) {
  const { rand, gauss } = rng(placeSeed(place, 11, 7919))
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
  const deck = buildDeck(placeSeed(place, DECK_SEED, 104729))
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

/** the boardwalk seed of place 0 (other places derive their own, see placeSeed) */
export const DECK_SEED = 23
/** deck cover mask: x -DECK_X..DECK_X at 1 cm, z 0..L in 2048 rows (1.5 cm; 2048 is the safe texture size on phones) */
export const DECK_X = 0.8
export const DECK_MW = 160
export const DECK_MH = 2048
export interface Plank {
  z0: number; z1: number; xl: number; xr: number; dy: number; roll: number; state: number; ph: number
  missing: boolean; brokeL: boolean; brokeR: boolean; knots: { x: number; z: number; r: number }[]; tone: number
}
// plank states: base colour, grain contrast, grain rings across the width, moss share, glint share (wet), share of
// points kept (rot crumbles), brightness of the cut faces
export const DECK_STATES = [
  { name: 'fresh', col: [0.9, 0.8, 0.62], grain: 0.5, rings: 7, moss: 0.02, glint: 0, keep: 1, face: 1.1 },
  { name: 'weathered', col: [0.74, 0.74, 0.7], grain: 0.3, rings: 11, moss: 0.06, glint: 0, keep: 1, face: 0.9 },
  { name: 'wet', col: [0.5, 0.46, 0.4], grain: 0.25, rings: 9, moss: 0.08, glint: 0.06, keep: 1, face: 0.7 },
  { name: 'rotten', col: [0.52, 0.4, 0.3], grain: 0.15, rings: 5, moss: 0.15, glint: 0, keep: 0.55, face: 0.6 },
  { name: 'mossy', col: [0.62, 0.6, 0.5], grain: 0.2, rings: 8, moss: 0.5, glint: 0.02, keep: 1, face: 0.8 },
]

// the boardwalk plank by plank: widths, gaps, a little height and roll, a state each, chipped edges, knot holes,
// a broken end or a missing plank here and there; the leshy's planks stay whole and level
export function buildDeck(seed: number) {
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
export const VEG_X = 9
export const VEG_MW = 512
export const VEG_MH = 1024
export interface VegParams { veg: number; leaf: number; bloom: number; duckweed: number; strands: number; seed: number }

// floating plants, rebuilt live from the knobs. Per point: x, y, z, r, g, b, kind, anchor x, anchor z, phase, along
// kinds: 0 lily pad leaf, 1 water lily flower, 2 duckweed, 3 floating strand (along = 0 root .. 1 tip)
// plus a top-down cover mask (RGBA, red = cover) that hides the water and the reflection under the plants
export function buildVeg(v: VegParams, density: number, place = 0) {
  const { rand, gauss } = rng(placeSeed(place, 1000 + v.seed * 7919, 15485863))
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
export const LESHY_F = 10
export const LESHY_PART = { leg: 0, root: 1, torso: 2, armL: 3, armR: 4, head: 5, antler: 6, mist: 7 } as const
export function buildLeshy(density: number) {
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
