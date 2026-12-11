// Undergrowth for the growth form, drawn in the same fine-line language: each species has its own shape grammar and
// its own way of growing (segments carry the growth time g in network metres; the shader reveals them as the front
// passes). Grass and sedge tufts, ferns with fiddleheads, ivy spiralling up trunks and the lamp post, moss and lichen on
// stones, umbellifers with dot clusters, bracket fungi, dandelion clocks with drifting seeds, brambles, rosettes.
import { TAU, type Place } from './forms-place'

type V3 = [number, number, number]
export interface FloraCtx {
  place: Place
  P: Record<string, number>
  rand: () => number
  /** a, b, g0, g1, width0, width1, kind, sway at a, sway at b */
  seg: (a: V3, b: V3, d0: number, d1: number, w0: number, w1: number, kind: number, s0?: number, s1?: number) => void
  /** position, g, jitter, sway, drift (0 = stays, else a phase offset for a drifting seed) */
  spore: (p: V3, d: number, jitter: number, sway?: number, drift?: number) => void
  /** network distance at which the growth reaches (x, z) */
  arrival: (x: number, z: number) => number
  stones: { x: number; z: number; rx: number; rz: number; h: number; rot: number; gy: number }[]
  treeSp: Map<number, string>
}

export const SPECIES = ['grass', 'fern', 'ivy', 'rosette', 'moss', 'umbel', 'bracket', 'dandelion', 'sedge', 'bramble'] as const

export function addFlora(c: FloraCtx) {
  const { place, P, rand, spore } = c
  // plants draw in their own colour layer: kind 20 + species index (the shader tints each species slightly differently)
  let sIdx = 0
  const seg: FloraCtx['seg'] = (a, b, d0, d1, w0, w1, _k, s0 = 0, s1 = 0) => c.seg(a, b, d0, d1, w0, w1, 20 + sIdx, s0, s1)
  const as = <A extends unknown[]>(i: number, f: (...a: A) => void) => (...a: A) => { sIdx = i; f(...a) }
  const k = P.flora * (0.5 + 0.5 * Math.min(1, P.detail))
  if (k <= 0) return
  const on = new Set(SPECIES.slice(0, Math.max(2, Math.round(P.species * SPECIES.length))))
  const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-9)) * Math.cos(TAU * rand())
  const gy = (x: number, z: number) => place.groundY(x, z) + 0.004
  const T = 4 // growth durations in network metres are scaled up so each plant's own growth reads
  // a polyline that grows from its first point to its last, from g0 over dur
  const line = (pts: V3[], g0: number, dur: number, w0: number, w1: number, kind: number, sw?: (i: number) => number) => {
    const n = pts.length - 1
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n
      seg(pts[i], pts[i + 1], g0 + t0 * dur, g0 + t1 * dur, w0 + (w1 - w0) * t0, w0 + (w1 - w0) * t1, kind, sw ? sw(i) : 0, sw ? sw(i + 1) : 0)
    }
  }
  const ring = (cx: V3, r: number, n: number, g0: number, dur: number, kind: number, w = 0.4) => {
    const pts: V3[] = []
    for (let i = 0; i <= n; i++) { const a = (i / n) * TAU; pts.push([cx[0] + Math.cos(a) * r, cx[1], cx[2] + Math.sin(a) * r]) }
    line(pts, g0, dur, w, w, kind)
  }
  // habitats: the path edge, the verge, the shade under trees
  const edgePoint = (): [number, number] => { const z = 2 + rand() * 18, s = rand() < 0.5 ? -1 : 1; return [place.PX(z) + s * (place.pathHalf + 0.05 + rand() * 0.6), z] }
  const vergePoint = (): [number, number] => { const z = 1.5 + rand() * 24, s = rand() < 0.5 ? -1 : 1; return [place.PX(z) + s * (1.35 + rand() * 1.4), z] }
  const shadePoint = (): [number, number] => {
    const near = place.trees.filter((t) => t.z > 2 && t.z < 20 && place.pathD(t.x, t.z) < 4)
    const t = near[Math.floor(rand() * near.length)]
    // on the path side of the trunk, so the plants stand in view
    const toward = Math.sign(place.PX(t.z) - t.x), r = 0.35 + rand() * 0.8
    return [t.x + toward * r * (0.6 + rand() * 0.4), t.z + (rand() - 0.5) * 1.4]
  }
  const cluster = (n: number, per: number, spread: number, where: () => [number, number], make: (x: number, z: number, g: number) => void, delay: number) => {
    for (let i = 0; i < Math.round(n * k); i++) {
      const [cx, cz] = where()
      if (place.pathD(cx, cz) < place.pathHalf) continue
      const g = c.arrival(cx, cz) + delay
      for (let j = 0; j < per; j++) {
        const x = cx + gauss() * spread, z = cz + gauss() * spread
        if (place.pathD(x, z) < place.pathHalf - 0.05) continue
        make(x, z, g + rand() * 1.5)
      }
    }
  }

  // grass: thin arching blades, sway strongest at the tips
  const tuft = (x: number, z: number, g: number, sedge = false) => {
    const y0 = gy(x, z), n = sedge ? 7 + Math.floor(rand() * 6) : 8 + Math.floor(rand() * 12)
    for (let b = 0; b < n; b++) {
      const a = rand() * TAU, h = sedge ? 0.25 + rand() * 0.35 : 0.1 + rand() * 0.35, bend = sedge ? 0.05 + rand() * 0.15 : 0.25 + rand() * 0.7
      const bx = x + gauss() * 0.035, bz = z + gauss() * 0.035, pts: V3[] = []
      for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push([bx + Math.cos(a) * bend * t * t * h, y0 + h * t * (1 - 0.3 * bend * t), bz + Math.sin(a) * bend * t * t * h]) }
      line(pts, g + rand() * 0.6, 0.8 * T, sedge ? 0.42 : 0.36, 0.06, 1, (i) => Math.pow(i / 8, 2) * h * 2.2)
      if (sedge && rand() < 0.5) { const tip = pts[8]; for (let d = 0; d < 4; d++) spore([tip[0], tip[1] - d * 0.012, tip[2]], g + 0.8 * T, 0.008, h * 2.2) }
    }
  }
  // fern: arching fronds of paired pinnae with pinnules; young fronds still coiled in a fiddlehead
  const fern = (x: number, z: number, g: number) => {
    const y0 = gy(x, z), n = 5 + Math.floor(rand() * 5)
    for (let f = 0; f < n; f++) {
      const a = (f / n) * TAU + rand() * 0.5, L = 0.4 + rand() * 0.5, young = rand() < 0.3
      const ca = Math.cos(a), sa = Math.sin(a), sMax = young ? 0.55 : 1
      const R = (s: number): V3 => [x + ca * L * 0.8 * s, y0 + L * 0.6 * Math.sin(s * Math.PI * 0.72), z + sa * L * 0.8 * s]
      const N = 18, pts: V3[] = []
      for (let i = 0; i <= N; i++) pts.push(R((i / N) * sMax))
      const gf = g + f * 0.25, dur = 1.6 * T
      line(pts, gf, dur * sMax, 0.6, 0.25, 1, (i) => (i / N) * sMax * 0.5)
      for (let i = 2; i < N; i++) {
        const s = (i / N) * sMax
        if (young && s > sMax * 0.8) break
        const p = R(s), pl = L * 0.3 * Math.pow(1 - s, 0.7) * Math.sin(Math.min(1, s * 4) * Math.PI / 2)
        for (const side of [-1, 1]) {
          const px = -sa * side, pz = ca * side, gp = gf + dur * (i / N) + 0.2
          const q: V3 = [p[0] + (px + ca * 0.35) * pl, p[1] - pl * 0.25, p[2] + (pz + sa * 0.35) * pl]
          line([p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + pl * 0.06, (p[2] + q[2]) / 2], q], gp, 0.3 * T, 0.4, 0.12, 2, () => s * 0.5)
          for (let m = 1; m <= 4; m++) {
            const t = m / 5, b: V3 = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t + pl * 0.05 * Math.sin(t * Math.PI), p[2] + (q[2] - p[2]) * t]
            const ml = pl * 0.22 * (1 - t * 0.6)
            seg(b, [b[0] + ca * ml, b[1] - ml * 0.3, b[2] + sa * ml], gp + t * 0.3 * T, gp + (t + 0.15) * 0.3 * T, 0.28, 0.1, 3, s * 0.5, s * 0.5)
          }
        }
      }
      if (young) {
        // the fiddlehead: a tightening spiral at the tip, drawn last, so the frond reads as unrolling
        const tip = R(sMax), dir: V3 = [ca, 0, sa], cpts: V3[] = []
        for (let i = 0; i <= 26; i++) {
          const th = (i / 26) * TAU * 1.6, r = 0.05 * Math.exp(-th * 0.28)
          cpts.push([tip[0] + dir[0] * Math.sin(th) * r, tip[1] + (Math.cos(th) - 1) * -r * 0.9 - r * 0.9, tip[2] + dir[2] * Math.sin(th) * r])
        }
        line(cpts, gf + dur * sMax, 0.5 * T, 0.5, 0.2, 1, () => 0.25)
      }
    }
  }
  // ivy: a stem spiralling up a cylinder, with small three-lobed leaves on petioles
  const ivy = (cx: number, cz: number, r0: number, lean: number, H: number, g: number) => {
    const a0 = rand() * TAU, turn = (2 + rand() * 1.5) * (rand() < 0.5 ? -1 : 1), stem: V3[] = []
    const at = (y: number, rr = 0): V3 => { const a = a0 + y * turn; return [cx + lean * y + Math.cos(a) * (r0 + rr), y, cz + Math.sin(a) * (r0 + rr)] }
    for (let y = 0; y <= H; y += 0.035) stem.push(at(y, 0.012))
    const dur = H * 1.4 * T
    line(stem, g, dur, 0.5, 0.25, 1)
    for (let y = 0.08; y < H; y += 0.06 + rand() * 0.05) {
      const p = at(y, 0.012), a = a0 + y * turn, nx = Math.cos(a), nz = Math.sin(a), tx = -nz, tz = nx
      const L = 0.022 + rand() * 0.02, gl = g + dur * (y / H) + 0.3
      const c0: V3 = [p[0] + nx * 0.015, p[1] + 0.008, p[2] + nz * 0.015]
      seg(p, c0, gl, gl + 0.2, 0.3, 0.3, 2)
      const pts: V3[] = []
      for (let j = 0; j <= 24; j++) {
        const ang = (j / 24) * TAU, rad = L * (0.55 + 0.45 * Math.abs(Math.cos(1.5 * ang)))
        pts.push([c0[0] + (tx * Math.cos(ang)) * rad + nx * 0.004, c0[1] + Math.sin(ang) * rad, c0[2] + (tz * Math.cos(ang)) * rad + nz * 0.004])
      }
      line(pts, gl + 0.2, 0.4 * T, 0.32, 0.32, 2)
    }
  }
  // moss cushions (tiny upright stems with capsules) and lichen rosettes (wavy rings and lobes) on stones
  const mossAndLichen = (s: FloraCtx['stones'][number]) => {
    const g = c.arrival(s.x, s.z) + 1.2
    const at = (u: number, v: number, lift: number): V3 => {
      const ex = u * s.rx, ez = v * s.rz
      return [s.x + ex * Math.cos(s.rot) - ez * Math.sin(s.rot), s.gy + s.h * Math.max(0, 1 - (u * u + v * v)) + lift, s.z + ex * Math.sin(s.rot) + ez * Math.cos(s.rot)]
    }
    if (rand() < 0.55) {
      for (let i = 0; i < 70; i++) {
        const a = rand() * TAU, r = Math.sqrt(rand()) * 0.85, b = at(Math.cos(a) * r, Math.sin(a) * r, 0), h = 0.006 + rand() * 0.012
        seg(b, [b[0] + gauss() * 0.002, b[1] + h, b[2] + gauss() * 0.002], g + rand() * 1.5, g + 1.5 + rand(), 0.35, 0.15, 3)
        if (rand() < 0.15) spore([b[0], b[1] + h + 0.003, b[2]], g + 2.5, 0.001)
      }
    } else {
      const u0 = (rand() - 0.5) * 0.6, v0 = (rand() - 0.5) * 0.6
      for (let r = 1; r <= 3; r++) {
        const pts: V3[] = []
        for (let j = 0; j <= 30; j++) { const a = (j / 30) * TAU, rr = r * 0.12 * (1 + 0.15 * Math.sin(a * 7 + r)); pts.push(at(u0 + Math.cos(a) * rr, v0 + Math.sin(a) * rr, 0.002)) }
        line(pts, g + r * 0.5, 0.6 * T, 0.3, 0.3, 2)
      }
      for (let j = 0; j < 12; j++) { const a = (j / 12) * TAU; line([at(u0, v0, 0.002), at(u0 + Math.cos(a) * 0.38, v0 + Math.sin(a) * 0.38, 0.002)], g, 0.8 * T, 0.3, 0.15, 3) }
    }
  }
  // umbellifer: a tall stem, a compound umbel of rays and rayless dot clusters, dissected leaves at the base
  const umbel = (x: number, z: number, g: number) => {
    const y0 = gy(x, z), H = 0.6 + rand() * 0.6, lean = gauss() * 0.06, la = rand() * TAU, stem: V3[] = []
    for (let i = 0; i <= 14; i++) { const t = i / 14; stem.push([x + Math.cos(la) * lean * t * t * H, y0 + H * t, z + Math.sin(la) * lean * t * t * H]) }
    const dur = H * 2 * T, sw = (i: number) => (i / 14) * H * 1.6
    line(stem, g, dur, 0.55, 0.35, 1, sw)
    const top = stem[14], nR = 8 + Math.floor(rand() * 6)
    for (let r = 0; r < nR; r++) {
      const az = (r / nR) * TAU + rand() * 0.3, el = 0.35 + rand() * 0.6, L = 0.07 + rand() * 0.06
      const e: V3 = [top[0] + Math.cos(az) * Math.sin(el) * L, top[1] + Math.cos(el) * L * 0.7, top[2] + Math.sin(az) * Math.sin(el) * L]
      const ge = g + dur + 0.2
      seg(top, e, ge, ge + 0.4 * T, 0.35, 0.25, 2, H * 1.6, H * 1.7)
      for (let q = 0; q < 6; q++) {
        const a2 = (q / 6) * TAU, l2 = 0.015 + rand() * 0.01
        const f: V3 = [e[0] + Math.cos(a2) * l2, e[1] + 0.008, e[2] + Math.sin(a2) * l2]
        seg(e, f, ge + 0.4 * T, ge + 0.6 * T, 0.25, 0.15, 3, H * 1.7, H * 1.7)
        spore(f, ge + 0.6 * T, 0.004, H * 1.7)
      }
    }
    for (let l = 0; l < 3; l++) {
      const a = rand() * TAU, L = 0.12 + rand() * 0.12, ca = Math.cos(a), sa = Math.sin(a), pts: V3[] = []
      for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push([x + ca * L * t, y0 + L * 0.5 * Math.sin(t * Math.PI * 0.8), z + sa * L * t]) }
      line(pts, g, 0.6 * T, 0.4, 0.15, 2)
      for (let i = 2; i < 8; i++) for (const s of [-1, 1]) { const p = pts[i], m = L * 0.18 * (1 - i / 8); seg(p, [p[0] - sa * s * m + ca * m * 0.4, p[1] - m * 0.2, p[2] + ca * s * m + sa * m * 0.4], g + i * 0.3, g + i * 0.3 + 0.6, 0.28, 0.1, 3) }
    }
  }
  // bracket fungi: stacked half-shelves with growth rings and radial pores, on the side of a trunk
  const brackets = (t: Place['trees'][number], g: number) => {
    const out = Math.atan2(place.PX(t.z) - t.x, 0.0001) > 0 ? 0 : Math.PI
    const n = 2 + Math.floor(rand() * 3), y0 = 0.35 + rand() * 0.6
    for (let b = 0; b < n; b++) {
      const y = y0 + b * (0.1 + rand() * 0.08), R = 0.05 + rand() * 0.06, a = out + (rand() - 0.5) * 1.2
      const cx = t.x + t.lean * y + Math.cos(a) * t.r * 0.9, cz = t.z + Math.sin(a) * t.r * 0.9
      const gb = g + b * 0.6
      for (let r = 1; r <= 4; r++) {
        const rr = (R * r) / 4, pts: V3[] = []
        for (let j = 0; j <= 16; j++) { const aa = a - 1.35 + (j / 16) * 2.7; pts.push([cx + Math.cos(aa) * rr, y - 0.012 * (r / 4) ** 2, cz + Math.sin(aa) * rr]) }
        for (let j = 0; j < pts.length - 1; j++) c.seg(pts[j], pts[j + 1], gb + r * 0.35 + (j / 16) * 0.4 * T, gb + r * 0.35 + ((j + 1) / 16) * 0.4 * T, 0.38, 0.38, 2)
      }
      for (let j = 0; j <= 8; j++) { const aa = a - 1.35 + (j / 8) * 2.7; c.seg([cx, y, cz], [cx + Math.cos(aa) * R, y - 0.012, cz + Math.sin(aa) * R], gb, gb + 1.2 * T, 0.28, 0.15, 3) }
    }
  }
  // dandelion clock: a stem, a sphere of pappus rays with tiny fans; some seeds let go and drift on the wind
  const dandelion = (x: number, z: number, g: number) => {
    const y0 = gy(x, z), H = 0.12 + rand() * 0.2, bend = gauss() * 0.04, stem: V3[] = []
    for (let i = 0; i <= 8; i++) { const t = i / 8; stem.push([x + bend * t * t, y0 + H * t, z]) }
    const dur = H * 3 * T
    line(stem, g, dur, 0.45, 0.35, 1, (i) => (i / 8) * H * 2)
    const head = stem[8], gh = g + dur
    for (let i = 0; i < 46; i++) {
      let dx = gauss(), dy = gauss() + 0.3, dz = gauss()
      const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l
      const e: V3 = [head[0] + dx * 0.032, head[1] + dy * 0.032, head[2] + dz * 0.032]
      seg(head, e, gh, gh + 0.5 * T, 0.22, 0.15, 3, H * 2, H * 2)
      for (const s of [-1, 0, 1]) seg(e, [e[0] + dx * 0.008 + s * 0.004 * dz, e[1] + dy * 0.008, e[2] + dz * 0.008 - s * 0.004 * dx], gh + 0.5 * T, gh + 0.6 * T, 0.15, 0.08, 3, H * 2, H * 2)
    }
    for (let i = 0; i < 6; i++) spore(head, gh + 0.6 * T, 0.03, H * 2, 0.05 + rand())
  }
  // bramble: arching canes with thorns pointing back, a few trifoliate leaves
  const bramble = (x: number, z: number, g: number) => {
    const y0 = gy(x, z), n = 3 + Math.floor(rand() * 4)
    for (let cI = 0; cI < n; cI++) {
      const a = rand() * TAU, D = 0.6 + rand() * 0.8, Hc = 0.35 + rand() * 0.5, ca = Math.cos(a), sa = Math.sin(a), pts: V3[] = []
      for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push([x + ca * D * t, y0 + Hc * Math.sin(t * Math.PI) * (1 - 0.3 * t) + (gy(x + ca * D * t, z + sa * D * t) - y0) * t, z + sa * D * t]) }
      const gc = g + cI * 0.5, dur = D * 2 * T
      line(pts, gc, dur, 0.6, 0.3, 1, (i) => Math.sin((i / 24) * Math.PI) * 0.5)
      for (let i = 1; i < 24; i++) {
        const p = pts[i], q = pts[i + 1], s = i % 2 ? 1 : -1
        const tx = q[0] - p[0], ty = q[1] - p[1], tz = q[2] - p[2], tl = Math.hypot(tx, ty, tz) || 1
        const th: V3 = [p[0] - (tx / tl) * 0.01 - sa * s * 0.008, p[1] - (ty / tl) * 0.01 + 0.006, p[2] - (tz / tl) * 0.01 + ca * s * 0.008]
        const gt = gc + dur * (i / 24)
        seg(p, th, gt, gt + 0.2, 0.35, 0.05, 3, Math.sin((i / 24) * Math.PI) * 0.5, Math.sin((i / 24) * Math.PI) * 0.5)
        if (i % 7 === 3) for (let lf = -1; lf <= 1; lf++) {
          const la = a + lf * 0.9 + Math.PI / 2 * s, L = 0.035, c0: V3 = [p[0] + Math.cos(la) * 0.02, p[1] + 0.005, p[2] + Math.sin(la) * 0.02], lp: V3[] = []
          for (let j = 0; j <= 14; j++) { const ang = (j / 14) * TAU; lp.push([c0[0] + Math.cos(la) * Math.cos(ang) * L - Math.sin(la) * Math.sin(ang) * L * 0.45, c0[1] + Math.cos(ang) * 0.004, c0[2] + Math.sin(la) * Math.cos(ang) * L + Math.cos(la) * Math.sin(ang) * L * 0.45]) }
          line(lp, gt + 0.3, 0.4 * T, 0.3, 0.3, 2, () => Math.sin((i / 24) * Math.PI) * 0.5)
        }
      }
    }
  }
  // rosette: flat leaves radiating from a centre, each with a midrib and parallel veins
  const rosette = (x: number, z: number, g: number) => {
    const y0 = gy(x, z), n = 8 + Math.floor(rand() * 7), L0 = 0.05 + rand() * 0.07
    for (let l = 0; l < n; l++) {
      const a = (l / n) * TAU + rand() * 0.3, L = L0 * (0.7 + rand() * 0.5), W = L * 0.32, ca = Math.cos(a), sa = Math.sin(a)
      const at = (u: number, v: number): V3 => [x + ca * u * L - sa * v * W, y0 + u * 0.01, z + sa * u * L + ca * v * W]
      const gl = g + l * 0.15
      for (const s of [-1, 1]) { const pts: V3[] = []; for (let j = 0; j <= 10; j++) { const u = j / 10; pts.push(at(u, s * Math.sin(u * Math.PI) * 0.9)) } line(pts, gl, 0.6 * T, 0.32, 0.32, 2) }
      line([at(0, 0), at(1, 0)], gl, 0.5 * T, 0.32, 0.15, 3)
      for (const v of [-0.45, 0.45]) line([at(0.1, v * 0.4), at(0.5, v), at(0.9, v * 0.4)], gl + 0.2, 0.5 * T, 0.2, 0.1, 3)
    }
  }

  if (on.has('grass')) cluster(30, 3, 0.15, edgePoint, as(0, (x: number, z: number, g: number) => tuft(x, z, g)), 0.5)
  if (on.has('sedge')) cluster(9, 3, 0.2, () => (rand() < 0.5 ? edgePoint() : vergePoint()), as(8, (x: number, z: number, g: number) => tuft(x, z, g, true)), 0.8)
  if (on.has('rosette')) cluster(18, 2, 0.25, edgePoint, as(3, rosette), 0.8)
  if (on.has('dandelion')) cluster(10, 3, 0.2, edgePoint, as(7, dandelion), 2.5)
  if (on.has('fern')) cluster(12, 3, 0.35, shadePoint, as(1, fern), 1.5)
  if (on.has('bramble')) cluster(5, 2, 0.4, vergePoint, as(9, bramble), 1.8)
  if (on.has('umbel')) cluster(7, 4, 0.25, vergePoint, as(5, umbel), 2)
  if (on.has('moss')) for (const s of c.stones) if (rand() < 0.6 * k) { sIdx = 4; mossAndLichen(s) }
  for (const [ti, t] of place.trees.entries()) {
    if (t.z < 1.5 || t.z > 26 || place.pathD(t.x, t.z) > 5) continue
    const g = c.arrival(t.x, t.z)
    if (on.has('ivy') && rand() < 0.45 * k) for (let v = 0; v < 2; v++) { sIdx = 2; ivy(t.x, t.z, t.r * 0.95, t.lean, 1.2 + rand() * 1.4, g + 0.5 + v) }
    if (on.has('bracket') && rand() < 0.35 * k && c.treeSp.get(ti) !== 'birch') brackets(t, g + 3)
    if (c.treeSp.get(ti) === 'birch') {
      // birch bark: short horizontal lenticels along the stem
      for (let y = 0.2; y < t.h * 0.8; y += 0.05 + rand() * 0.06) {
        const a = rand() * TAU, w = 0.3 + rand() * 0.5
        const p0: V3 = [t.x + t.lean * y + Math.cos(a) * (t.r + 0.004), y, t.z + Math.sin(a) * (t.r + 0.004)]
        const p1: V3 = [t.x + t.lean * y + Math.cos(a + w) * (t.r + 0.004), y, t.z + Math.sin(a + w) * (t.r + 0.004)]
        c.seg(p0, p1, g + y, g + y + 0.3, 0.35, 0.35, 43)
      }
    }
  }
  if (on.has('ivy') && P.origin < 0.5) { const l = place.lamps[0]; sIdx = 2; ivy(l.x, l.z, 0.05, 0, 2.2, 0.6) }
}
