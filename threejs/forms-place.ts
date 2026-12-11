// The Park alley as plain shapes, shared by the four generative-form prototypes (forms-*.ts): a night park path that
// meanders between two rows of trees, low bushes and two retro lamps. Pure data, no three.js. Everything is periodic in
// z with period L, so a camera that travels exactly L per loop gives a seamless loop.

export const TAU = Math.PI * 2

export function makeRand(seed: number) {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const hash3 = (i: number, j: number, k: number) => { const h = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return h - Math.floor(h) }
const sm = (t: number) => t * t * (3 - 2 * t)
export function vnoise(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z)
  const fx = sm(x - i), fy = sm(y - j), fz = sm(z - k)
  const l = (a: number, b: number, t: number) => a + (b - a) * t
  const c = (a: number, b: number, d: number) => hash3(i + a, j + b, k + d)
  return l(l(l(c(0, 0, 0), c(1, 0, 0), fx), l(c(0, 1, 0), c(1, 1, 0), fx), fy), l(l(c(0, 0, 1), c(1, 0, 1), fx), l(c(0, 1, 1), c(1, 1, 1), fx), fy), fz)
}
export const smoothstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** an ellipsoid blob with a noisy outline: a tree crown or a bush */
export interface Blob { cx: number; cy: number; cz: number; rx: number; ry: number; rz: number; seed: number; kind: 'crown' | 'bush' }
export interface Tree { x: number; z: number; h: number; r: number; lean: number; crown: Blob }
export interface Lamp { x: number; z: number; h: number }

export interface Place {
  L: number
  /** path centre line, x as a function of z */
  PX(z: number): number
  /** ground height */
  groundY(x: number, z: number): number
  /** distance from the path centre line */
  pathD(x: number, z: number): number
  pathHalf: number
  trees: Tree[]
  bushes: Blob[]
  lamps: Lamp[]
  /** surface radius factor of a blob in unit direction (ux,uy,uz) */
  blobR(b: Blob, ux: number, uy: number, uz: number): number
}

export function buildPlace(seed = 11): Place {
  const rand = makeRand(seed)
  const L = 40
  const PX = (z: number) => 0.7 * Math.sin((z / L) * TAU) + 0.3 * Math.sin((z / L) * TAU * 2 + 1.3)
  const pathHalf = 1.2
  const pathD = (x: number, z: number) => Math.abs(x - PX(z))
  const groundY = (x: number, z: number) => {
    const d = pathD(x, z)
    const verge = smoothstep(pathHalf + 0.2, 6.5, d)
    const roll = 0.65 + 0.35 * Math.sin((z / L) * TAU * 3 + x * 0.55) + 0.25 * Math.sin((z / L) * TAU * 5 - x * 1.1)
    return 0.9 * verge * roll + 0.015 * Math.sin(x * 4.1 + (z / L) * TAU * 20)
  }
  const blobR = (b: Blob, ux: number, uy: number, uz: number) =>
    0.78 + 0.34 * vnoise(ux * 2.1 + b.seed, uy * 2.1, uz * 2.1) + 0.16 * vnoise(ux * 5 + b.seed, uy * 5, uz * 5)

  const lamps: Lamp[] = [9, 29].map((z) => ({ x: PX(z) + 1.75, z, h: 3.35 }))
  const trees: Tree[] = []
  const bushes: Blob[] = []
  // two rows of trees, alternating sides, crowns leaning over the path so the alley arches
  for (const side of [-1, 1]) {
    let z = rand() * 2
    while (z < L) {
      const nearLamp = side > 0 && lamps.some((l) => Math.abs(l.z - z) < 1.6)
      if (!nearLamp) {
        const x = PX(z) + side * (2.5 + rand() * 1.6)
        const h = 1.9 + rand() * 0.9
        const R = 1.35 + rand() * 0.8
        const lean = -side * (0.12 + rand() * 0.1)
        const top = h + R * 0.55
        trees.push({
          x, z, h: top, r: 0.13 + rand() * 0.07, lean,
          crown: { cx: x + lean * top, cy: top + R * 0.35, cz: z, rx: R * (0.95 + rand() * 0.3), ry: R * (0.7 + rand() * 0.3), rz: R * (0.9 + rand() * 0.3), seed: rand() * 50, kind: 'crown' },
        })
      }
      z += 2.6 + rand() * 1.6
    }
    // a back row, taller and sparser
    for (let z2 = rand() * 4; z2 < L; z2 += 4.5 + rand() * 3) {
      const x = PX(z2) + side * (6.2 + rand() * 2.2), h = 2.6 + rand() * 1.2, R = 1.8 + rand() * 0.9
      trees.push({ x, z: z2, h: h + R * 0.5, r: 0.18, lean: 0, crown: { cx: x, cy: h + R * 0.9, cz: z2, rx: R, ry: R * 0.85, rz: R, seed: rand() * 50, kind: 'crown' } })
    }
    for (let i = 0; i < 9; i++) {
      const bz = rand() * L
      if (side > 0 && lamps.some((l) => Math.abs(l.z - bz) < 1.2)) continue
      const bx = PX(bz) + side * (1.75 + rand() * 1.3), r = 0.45 + rand() * 0.35
      bushes.push({ cx: bx, cy: groundY(bx, bz) + r * 0.45, cz: bz, rx: r * 1.3, ry: r * 0.8, rz: r * 1.5, seed: rand() * 50, kind: 'bush' })
    }
  }
  return { L, PX, groundY, pathD, pathHalf, trees, bushes, lamps, blobR }
}

/** the dolly: eye on the path, looking ahead; the camera travels exactly L per loop (phase 0..1) */
export function cameraAt(place: Place, phase: number) {
  const z = phase * place.L
  const bob = Math.sin(phase * TAU * 8) * 0.015
  const ahead = 7
  return {
    eye: [place.PX(z) * 0.9, 1.6 + bob, z] as [number, number, number],
    target: [place.PX(z + ahead) * 0.9, 1.75, z + ahead] as [number, number, number],
    z,
  }
}
