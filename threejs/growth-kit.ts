// The shared kit of the growth directions (growth-aNN-*.ts) and of the growth form itself: space colonization, the
// grow/hold/recede story, a generic fine-strand renderer (segments that appear as a growth front passes, screen-space
// width, glowing or inked), dots that bloom at tips, flat fills that pop in, masks from 2D canvas drawings, and a stage
// with a live clock or a deterministic renderAt(t) for frame capture.
import {
  WebGLRenderer, Scene, PerspectiveCamera, OrthographicCamera, BufferGeometry, Float32BufferAttribute, Color, Mesh, Points,
  ShaderMaterial, AdditiveBlending, NormalBlending, DoubleSide, InstancedBufferGeometry, InstancedBufferAttribute, PlaneGeometry,
  type Camera,
} from 'three'
import { makeRand, vnoise, smoothstep, TAU } from './forms-place'
import type { FormEngine, Props } from './forms-common'

export { makeRand, vnoise, smoothstep, TAU }
export type V3 = [number, number, number]
export type RGB = [number, number, number]
export interface Node { p: V3; parent: number; d: number; kids: number; tag?: number }

/** space colonization: nodes grow towards attractors until every attractor is reached or nothing grows */
export function colonize<N extends Node>(nodes: N[], start: number, attractors: V3[], o: { infl: number; kill: number; step: number; flat?: (p: V3) => V3; iters: number; wobble?: number; rand?: () => number; make?: (p: V3, parent: number, d: number) => N }) {
  const A = attractors.map((p) => ({ p, best: -1, bd: Infinity, alive: true }))
  const check = (from: number) => {
    for (const a of A) {
      if (!a.alive) continue
      for (let i = from; i < nodes.length; i++) {
        const q = nodes[i].p, d = Math.hypot(a.p[0] - q[0], a.p[1] - q[1], a.p[2] - q[2])
        if (d < o.kill) { a.alive = false; break }
        if (d < a.bd) { a.bd = d; a.best = i }
      }
    }
  }
  check(start)
  const seen = new Set<string>()
  for (let it = 0; it < o.iters; it++) {
    const pull = new Map<number, V3>()
    for (const a of A) {
      if (!a.alive || a.bd > o.infl) continue
      const q = nodes[a.best].p, l = a.bd || 1
      const v = pull.get(a.best) ?? [0, 0, 0]
      v[0] += (a.p[0] - q[0]) / l; v[1] += (a.p[1] - q[1]) / l; v[2] += (a.p[2] - q[2]) / l
      pull.set(a.best, v)
    }
    if (!pull.size) break
    const from = nodes.length
    for (const [i, v] of pull) {
      let l = Math.hypot(...v)
      if (l < 1e-4) continue
      if (o.wobble && o.rand) { const j = o.wobble * l; v[0] += (o.rand() - 0.5) * j; v[1] += (o.rand() - 0.5) * j; v[2] += (o.rand() - 0.5) * j; l = Math.hypot(...v) }
      const q = nodes[i].p
      let p: V3 = [q[0] + (v[0] / l) * o.step, q[1] + (v[1] / l) * o.step, q[2] + (v[2] / l) * o.step]
      if (o.flat) p = o.flat(p)
      // a stalled tip (pulled two ways) keeps spawning the same point; grow it only once
      const key = Math.round(p[0] / (o.step * 0.5)) + ',' + Math.round(p[1] / (o.step * 0.5)) + ',' + Math.round(p[2] / (o.step * 0.5))
      if (seen.has(key)) continue
      seen.add(key)
      const d = nodes[i].d + o.step
      nodes.push(o.make ? o.make(p, i, d) : ({ p, parent: i, d, kids: 0, tag: nodes[i].tag } as N))
    }
    check(from)
  }
}

/** the cycle: grow, hold, recede, a breath of dark; the clock is offset so strands are already on screen at frame 0 */
export function storyAt(phase: number, offset = 0.13) {
  const clock = (phase + offset) % 1
  const front = Math.pow(Math.min(1, clock / 0.6), 1.2) * 1.03
  const recede = smoothstep(0.71, 0.9, clock)
  const retract = 1.03 - recede * 1.06
  const cam = clock < 0.72 ? smoothstep(0, 0.72, clock) : 1 - smoothstep(0.72, 1, clock)
  return { clock, front: clock > 0.93 ? 0 : front, retract, cam }
}

/** tips carried by each node (pipe model) and the children lists */
export function treeStats(nodes: Node[]) {
  for (const n of nodes) n.kids = 0
  for (const n of nodes) if (n.parent >= 0) nodes[n.parent].kids++
  const tips = new Float32Array(nodes.length)
  for (let i = nodes.length - 1; i >= 0; i--) { if (!nodes[i].kids) tips[i] += 1; if (nodes[i].parent >= 0) tips[nodes[i].parent] += tips[i] }
  return tips
}

/** smooths the polyline kinks: each node with one child moves towards the mean of its parent and its child */
export function smoothTree(nodes: Node[], iters = 3, keep?: (p: V3) => V3) {
  const kidsOf: number[][] = nodes.map(() => [])
  nodes.forEach((n, i) => { if (n.parent >= 0) kidsOf[n.parent].push(i) })
  for (let it = 0; it < iters; it++) {
    const next = nodes.map((n) => n.p.slice() as V3)
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]
      if (n.parent < 0 || kidsOf[i].length !== 1) continue
      const q = nodes[n.parent].p, c = nodes[kidsOf[i][0]].p
      for (let a = 0; a < 3; a++) next[i][a] = n.p[a] * 0.5 + (q[a] + c[a]) * 0.25
      if (keep) next[i] = keep(next[i])
    }
    nodes.forEach((n, i) => { n.p = next[i] })
  }
}

/**
 * Meandering strands: every edge of a tree is split into `sub` pieces and every node is pushed by a smooth 3D noise
 * field (plus a rare sharp kink), so the strands wander, bend irregularly and curl instead of running straight.
 * `keep` projects a moved point back onto its surface (ground, facade).
 */
export function meander<N extends Node>(nodes: N[], o: { amp: number; freq: number; sub?: number; kink?: number; rand: () => number; keep?: (p: V3) => V3; seed?: number }): N[] {
  const sub = o.sub ?? 3, sd = o.seed ?? 0
  const out: N[] = [], map = new Int32Array(nodes.length)
  nodes.forEach((n, i) => {
    if (n.parent < 0) { map[i] = out.length; out.push({ ...n }); return }
    const q = nodes[n.parent]
    let par = map[n.parent]
    for (let j = 1; j <= sub; j++) {
      const t = j / sub
      out.push({ ...n, p: [q.p[0] + (n.p[0] - q.p[0]) * t, q.p[1] + (n.p[1] - q.p[1]) * t, q.p[2] + (n.p[2] - q.p[2]) * t], d: q.d + (n.d - q.d) * t, parent: par, kids: 0 })
      par = out.length - 1
    }
    map[i] = par
  })
  const f = o.freq
  for (const n of out) {
    if (n.parent < 0) continue
    const [x, y, z] = n.p
    let p: V3 = [x + (vnoise(x * f + sd, y * f, z * f) - 0.5) * 2 * o.amp, y + (vnoise(x * f, y * f + sd + 7, z * f) - 0.5) * 2 * o.amp, z + (vnoise(x * f, y * f, z * f + sd + 13) - 0.5) * 2 * o.amp]
    if (o.kink && o.rand() < o.kink) p = [p[0] + (o.rand() - 0.5) * o.amp * 1.6, p[1] + (o.rand() - 0.5) * o.amp * 1.6, p[2] + (o.rand() - 0.5) * o.amp * 1.6]
    n.p = o.keep ? o.keep(p) : p
  }
  return out
}

/**
 * Everything one direction draws: strand segments (a, b, growth times g0..g1, widths, colour, emission), dots and
 * flat triangles. Growth times are free units (e.g. network metres); normalize() maps them to 0..1, and -1 means
 * "always there".
 */
export class Sketch {
  A: number[] = []; B: number[] = []; G: number[] = []; W: number[] = []; C: number[] = []; E: number[] = []
  dP: number[] = []; dG: number[] = []; dC: number[] = []; dS: number[] = []; dR: number[] = []
  fP: number[] = []; fG: number[] = []; fC: number[] = []; fV: number[] = []
  seg(a: V3, b: V3, g0: number, g1: number, w0: number, w1: number, c: RGB, e = 1) {
    this.A.push(a[0], a[1], a[2]); this.B.push(b[0], b[1], b[2]); this.G.push(g0, g1); this.W.push(w0, w1); this.C.push(c[0], c[1], c[2]); this.E.push(e)
  }
  /** a polyline with growth times spread from g0 to g1 */
  line(pts: V3[], g0: number, g1: number, w0: number, w1: number, c: RGB, e = 1) {
    const n = pts.length - 1
    for (let i = 0; i < n; i++) this.seg(pts[i], pts[i + 1], g0 + (g1 - g0) * (i / n), g0 + (g1 - g0) * ((i + 1) / n), w0 + (w1 - w0) * (i / n), w0 + (w1 - w0) * ((i + 1) / n), c, e)
  }
  dot(p: V3, g: number, c: RGB, size = 1, rnd = Math.random()) { this.dP.push(p[0], p[1], p[2]); this.dG.push(g); this.dC.push(c[0], c[1], c[2]); this.dS.push(size); this.dR.push(rnd) }
  /** a filled triangle that pops in around `pivot` when the front passes g; colour with alpha */
  tri(a: V3, b: V3, c: V3, g: number, col: [number, number, number, number], pivot: V3) {
    for (const p of [a, b, c]) { this.fP.push(p[0], p[1], p[2]); this.fG.push(g); this.fC.push(...col); this.fV.push(pivot[0], pivot[1], pivot[2]) }
  }
  /** a filled polygon (fan from its centroid) */
  poly(pts: V3[], g: number, col: [number, number, number, number], pivot?: V3) {
    const c: V3 = [0, 0, 0]
    for (const p of pts) { c[0] += p[0] / pts.length; c[1] += p[1] / pts.length; c[2] += p[2] / pts.length }
    for (let i = 0; i < pts.length; i++) this.tri(c, pts[i], pts[(i + 1) % pts.length], g, col, pivot ?? c)
  }
  /** drops a fraction of the segments and dots with its own generator (lower quality tiers subsample a finished sketch) */
  thin(keep: number, r: () => number) {
    if (keep >= 1) return
    const segs = this.E.length, keepS = Array.from({ length: segs }, () => r() < keep)
    const pick = (arr: number[], m: number, mask: boolean[]) => { const out: number[] = []; mask.forEach((ok, i) => { if (ok) for (let j = 0; j < m; j++) out.push(arr[i * m + j]) }); return out }
    this.A = pick(this.A, 3, keepS); this.B = pick(this.B, 3, keepS); this.G = pick(this.G, 2, keepS); this.W = pick(this.W, 2, keepS); this.C = pick(this.C, 3, keepS); this.E = pick(this.E, 1, keepS)
    const keepD = Array.from({ length: this.dG.length }, () => r() < keep)
    this.dP = pick(this.dP, 3, keepD); this.dG = pick(this.dG, 1, keepD); this.dC = pick(this.dC, 3, keepD); this.dS = pick(this.dS, 1, keepD); this.dR = pick(this.dR, 1, keepD)
  }
  /** maps growth times to 0..1 by dividing by the largest (or by `top`); returns the divisor */
  normalize(top?: number) {
    const t = top ?? Math.max(1e-6, ...this.G.filter((x) => x > 0), ...this.dG.filter((x) => x > 0), ...this.fG.filter((x) => x > 0))
    const f = (arr: number[]) => { for (let i = 0; i < arr.length; i++) if (arr[i] >= 0) arr[i] /= t }
    f(this.G); f(this.dG); f(this.fG)
    return t
  }
}

/**
 * The tree as braided cords: each edge is a bundle of thin strands twisting around the centre line, more strands where
 * the node carries more tips, so hierarchy comes from density and brightness rather than a thick line.
 */
export function cords(sk: Sketch, nodes: Node[], o: { col: (n: Node, i: number) => RGB; w?: number; emit?: (n: Node) => number; maxK?: number; radius?: number; flatY?: boolean }) {
  const tips = treeStats(nodes)
  const maxK = o.maxK ?? 8, R0 = o.radius ?? 1, w = o.w ?? 1
  const nk = (i: number) => Math.max(1, Math.min(maxK, Math.round(0.6 + Math.pow(tips[i], 0.5) * 0.55)))
  const basis = nodes.map((n) => {
    const q = n.parent >= 0 ? nodes[n.parent].p : [n.p[0], n.p[1] - 0.1, n.p[2]]
    let dx = n.p[0] - q[0], dy = n.p[1] - q[1], dz = n.p[2] - q[2]
    const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l
    let ux = -dz, uy = 0, uz = dx
    if (Math.hypot(ux, uz) < 0.3) { ux = 0; uy = dz; uz = -dy }
    if (Math.hypot(ux, uy, uz) < 1e-3) { ux = 1; uy = 0; uz = 0 }
    const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul
    return [[ux, uy, uz], [dy * uz - dz * uy, dz * ux - dx * uz, dx * uy - dy * ux]] as [V3, V3]
  })
  const at = (i: number, k: number, total: number): V3 => {
    const n = nodes[i], [u, v] = basis[i]
    const R = R0 * (0.008 + 0.016 * Math.sqrt(total)) * Math.sqrt((k + 0.5) / total) * (0.8 + 0.4 * vnoise(n.d * 0.7 + k * 3.1, k, 0))
    const ang = n.d * (2.2 + (k % 3) * 0.9) * (k % 2 ? 1 : -1) + k * 2.399
    const c = Math.cos(ang) * R, s = Math.sin(ang) * R
    return [n.p[0] + u[0] * c + v[0] * s, n.p[1] + u[1] * c + v[1] * s, n.p[2] + u[2] * c + v[2] * s]
  }
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]
    if (n.parent < 0) continue
    const tc = nk(i), tp = nk(n.parent), col = o.col(n, i), e = o.emit ? o.emit(n) : 1
    for (let k = 0; k < tc; k++) {
      const ww = (0.55 + 0.25 * (k % 2)) * w
      sk.seg(at(n.parent, Math.min(k, tp - 1), tp), at(i, k, tc), nodes[n.parent].d, n.d, ww, ww * (tips[i] < 2 ? 0.6 : 1), col, e)
    }
  }
  return tips
}

/**
 * Fine hyphae: a strand that leaves `start`, curls with a noise field, forks up to three levels, fuses into another
 * strand where it meets one (anastomosis) and ends in a budding fork with a dot.
 */
export function hyphae(sk: Sketch, rand: () => number, o: { curl?: number; step?: number; fuse?: number; dots?: boolean }) {
  const CELL = 0.07, curl = o.curl ?? 0.7, STEP = o.step ?? 0.05, fuse = o.fuse ?? 0
  const hash = new Map<string, { p: V3; id: number }[]>()
  const hk = (x: number, y: number, z: number) => x + ',' + y + ',' + z
  const hadd = (p: V3, id: number) => { const k = hk(Math.floor(p[0] / CELL), Math.floor(p[1] / CELL), Math.floor(p[2] / CELL)); let l = hash.get(k); if (!l) hash.set(k, (l = [])); l.push({ p, id }) }
  const near = (p: V3, r: number, id: number) => {
    const cx = Math.floor(p[0] / CELL), cy = Math.floor(p[1] / CELL), cz = Math.floor(p[2] / CELL)
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      const l = hash.get(hk(cx + x, cy + y, cz + z))
      if (l) for (const e of l) if (e.id !== id && Math.hypot(e.p[0] - p[0], e.p[1] - p[1], e.p[2] - p[2]) < r) return e
    }
    return null
  }
  let sid = 0
  const grow = (start: V3, dir: V3, g: number, len: number, w: number, col: RGB, surf: (p: V3) => V3 = (p) => p, level = 1, e = 1, gRate = 1): void => {
    const id = sid++
    let p = start, [dx, dy, dz] = dir
    const n0 = rand() * 100, steps = Math.max(2, Math.round(len / STEP))
    for (let i = 0; i < steps; i++) {
      const t = i / steps
      const nx = vnoise(p[0] * 3 + n0, p[1] * 3, p[2] * 3) - 0.5, ny = vnoise(p[0] * 3, p[1] * 3 + n0, p[2] * 3) - 0.5, nz = vnoise(p[0] * 3, p[1] * 3, p[2] * 3 + n0) - 0.5
      dx += nx * curl + (rand() - 0.5) * 0.15; dy += ny * curl * 0.7 + (rand() - 0.5) * 0.1; dz += nz * curl + (rand() - 0.5) * 0.15
      const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l
      const q = surf([p[0] + dx * STEP, p[1] + dy * STEP, p[2] + dz * STEP])
      const w0 = w * (1 - t * 0.75), w1 = w * (1 - (t + 1 / steps) * 0.75)
      sk.seg(p, q, g, g + STEP * gRate, w0, w1, col, e)
      g += STEP * gRate; p = q
      if (fuse > 0 && i > 3 && i % 2 === 0) {
        const f = near(p, fuse, id)
        if (f) { sk.seg(p, f.p, g, g + STEP * gRate, w1, w1, col, e); return }
        hadd(p, id)
      }
      if (level < 3 && rand() < 0.07 * (1 - t)) {
        const a = (rand() < 0.5 ? -1 : 1) * (0.45 + rand() * 0.6), ca = Math.cos(a), sa = Math.sin(a)
        grow(p, [dx * ca - dz * sa, dy + (rand() - 0.5) * 0.4, dx * sa + dz * ca], g, (len - t * len) * (0.4 + rand() * 0.4), w1 * 0.75, col, surf, level + 1, e, gRate)
      }
    }
    for (const s of [-1, 1]) {
      const a = s * 0.5, ca = Math.cos(a), sa = Math.sin(a)
      sk.seg(p, surf([p[0] + (dx * ca - dz * sa) * STEP * 0.8, p[1] + dy * STEP * 0.8, p[2] + (dx * sa + dz * ca) * STEP * 0.8]), g, g + STEP * gRate, w * 0.2, w * 0.1, col, e)
    }
    if (o.dots !== false) sk.dot(p, g + STEP * gRate, col, 0.7, rand())
  }
  return { grow, hadd }
}

/** shared uniforms of every kit material in one stage */
export function kitUniforms() {
  return {
    uFront: { value: 1 }, uRetract: { value: 1 }, uPx: { value: 1 }, uRes: { value: [540, 960] }, uThick: { value: 1 }, uGlowK: { value: 1 },
    uLight: { value: 1 }, uAmb: { value: 0.15 }, uPhase: { value: 0 }, uPersp: { value: 1 }, uDotK: { value: 1 }, uLift: { value: 1 },
    uLP: { value: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, uLC: { value: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, uLK: { value: [1, 1, 1, 1] },
    uFillW: { value: 0.03 }, uTipK: { value: 1 },
  }
}
export type KitU = ReturnType<typeof kitUniforms>

/** sets light i (0..3): position, colour times intensity, falloff k (intensity / (1 + d² k)) */
export function setLight(U: KitU, i: number, p: V3, c: RGB, k = 0.5) {
  U.uLP.value.splice(i * 3, 3, ...p); U.uLC.value.splice(i * 3, 3, ...c); U.uLK.value[i] = k
}

const LIGHTS = /* glsl */ `
uniform vec3 uLP[4]; uniform vec3 uLC[4]; uniform float uLK[4]; uniform float uAmb;
// Kajiya-Kay for thin strands: diffuse from the sine between the strand and the light, a specular band from the half vector
vec3 strandLight(vec3 p, vec3 T) {
  vec3 V = normalize(cameraPosition - p);
  vec3 acc = vec3(uAmb);
  for (int i = 0; i < 4; i++) {
    vec3 l = uLP[i] - p; float d2 = dot(l, l); l *= inversesqrt(max(d2, 1e-4));
    float att = 1.0 / (1.0 + d2 * uLK[i]);
    float TL = dot(T, l), diff = sqrt(max(0.0, 1.0 - TL * TL));
    float TH = dot(T, normalize(l + V)), spec = pow(sqrt(max(0.0, 1.0 - TH * TH)), 40.0);
    acc += uLC[i] * att * (0.3 + 0.7 * diff + 0.5 * spec);
  }
  return acc;
}
vec3 pointLight(vec3 p) { vec3 acc = vec3(uAmb); for (int i = 0; i < 4; i++) { vec3 l = uLP[i] - p; acc += uLC[i] / (1.0 + dot(l, l) * uLK[i]); } return acc; }
`

const STRAND_VERT = /* glsl */ `
${LIGHTS}
attribute vec3 iA; attribute vec3 iB; attribute vec2 iG; attribute vec2 iW; attribute vec3 iC; attribute float iE;
uniform float uFront; uniform float uRetract; uniform vec2 uRes; uniform float uPx; uniform float uThick; uniform float uGlowK; uniform float uPersp;
varying float vSide; varying float vCore; varying float vInt; varying float vTip; varying float vAlong; varying float vLen; varying float vCap; varying vec3 vCol; varying float vD;
void main() {
  float f = min(uFront, uRetract);
  float t = iG.x < 0.0 ? 1.0 : clamp((f - iG.x) / max(iG.y - iG.x, 1e-6), 0.0, 1.0);
  vec3 b = mix(iA, iB, t);
  float endp = position.x, side = position.y;
  vec3 p = mix(iA, b, endp);
  vec4 ca = projectionMatrix * modelViewMatrix * vec4(iA, 1.0);
  vec4 cb = projectionMatrix * modelViewMatrix * vec4(b, 1.0);
  vec4 cp = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  vec2 sa = ca.xy / max(ca.w, 1e-3) * uRes, sb = cb.xy / max(cb.w, 1e-3) * uRes;
  vec2 dir = normalize(sb - sa + 1e-5);
  vec2 n = vec2(-dir.y, dir.x);
  float w = mix(iW.x, iW.y, endp * t) * uThick * uPx * mix(1.0, clamp(7.0 / max(cp.w, 0.6), 0.55, 1.6), uPersp);
  float core = max(w, 0.7 * uPx) * 0.5;
  float half_ = core + 1.6 * uGlowK * uPx;
  vec2 off = n * side * half_ + dir * (endp * 2.0 - 1.0) * core;
  cp.xy += off * 2.0 / uRes * cp.w;
  gl_Position = t <= 0.0 || cp.w < 0.02 ? vec4(2.0, 2.0, 2.0, 1.0) : cp;
  vLen = length(sb - sa) * 0.5; vCap = core; vAlong = endp > 0.5 ? vLen + core : -core;
  vec3 T = normalize(iB - iA + 1e-6);
  vCol = iC * (iE + LIGHTK * strandLight(p, T));
  vSide = side; vCore = core / half_; vD = cp.w;
  vInt = min(1.0, w / uPx);
  vTip = iG.x < 0.0 ? 0.0 : exp(-max(f - iG.y, 0.0) * 320.0) * step(f, 1.0);
}`
const STRAND_FRAG_GLOW = /* glsl */ `
uniform float uGlowK; uniform float uLight; uniform float uTipK;
varying float vSide; varying float vCore; varying float vInt; varying float vTip; varying float vAlong; varying float vLen; varying float vCap; varying vec3 vCol; varying float vD;
void main() {
  float s = abs(vSide);
  float cap = smoothstep(-vCap, vCap, vAlong) * smoothstep(vLen + vCap, vLen - vCap, vAlong);
  float core = 1.0 - smoothstep(vCore * 0.6, vCore + 0.08, s);
  float glow = exp(-s * s * 5.0) * 0.22 * uGlowK;
  vec3 col = (vCol * (core + glow) * vInt * uLight + vec3(1.0, 0.98, 0.9) * vTip * core * uTipK) * cap;
  gl_FragColor = vec4(col * FOG, 1.0);
}`
const STRAND_FRAG_INK = /* glsl */ `
uniform float uLight;
varying float vSide; varying float vCore; varying float vInt; varying float vTip; varying float vAlong; varying float vLen; varying float vCap; varying vec3 vCol; varying float vD;
void main() {
  float s = abs(vSide);
  float cap = smoothstep(-vCap, vCap * 0.2, vAlong) * smoothstep(vLen + vCap, vLen - vCap * 0.2, vAlong);
  float core = 1.0 - smoothstep(vCore * 0.75, vCore + 0.06, s);
  float a = core * cap * mix(0.55, 1.0, vInt);
  if (a < 0.01) discard;
  gl_FragColor = vec4(vCol * uLight, a);
}`

export interface StrandOpts { mode?: 'glow' | 'ink'; lit?: number; fog?: number; depth?: boolean }

/** the strand mesh of a sketch; `lit` 0 = pure emission colour, 1 = emission plus the four lights */
export function strandMesh(sk: Sketch, U: KitU, o: StrandOpts = {}) {
  const geo = new InstancedBufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0], 3))
  geo.setIndex([0, 1, 2, 1, 3, 2])
  geo.setAttribute('iA', new InstancedBufferAttribute(new Float32Array(sk.A), 3))
  geo.setAttribute('iB', new InstancedBufferAttribute(new Float32Array(sk.B), 3))
  geo.setAttribute('iG', new InstancedBufferAttribute(new Float32Array(sk.G), 2))
  geo.setAttribute('iW', new InstancedBufferAttribute(new Float32Array(sk.W), 2))
  geo.setAttribute('iC', new InstancedBufferAttribute(new Float32Array(sk.C), 3))
  geo.setAttribute('iE', new InstancedBufferAttribute(new Float32Array(sk.E), 1))
  geo.instanceCount = sk.E.length
  const ink = o.mode === 'ink'
  const fog = o.fog ? `exp(-vD * ${o.fog.toFixed(4)})` : '1.0'
  const m = new ShaderMaterial({
    side: DoubleSide, transparent: true, depthWrite: false, depthTest: !!o.depth, blending: ink ? NormalBlending : AdditiveBlending, uniforms: U,
    vertexShader: STRAND_VERT.replace('LIGHTK', (o.lit ?? 1).toFixed(3)),
    fragmentShader: (ink ? STRAND_FRAG_INK : STRAND_FRAG_GLOW).replace('FOG', fog),
  })
  const mesh = new Mesh(geo, m)
  mesh.frustumCulled = false
  return mesh
}

/** dots that bloom when the front reaches them and rise as spores when the network recedes (uLift 0 = they just fade) */
export function dotPoints(sk: Sketch, U: KitU, o: { mode?: 'glow' | 'ink'; size?: number; lit?: number; depth?: boolean; fog?: number } = {}) {
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(sk.dP, 3))
  g.setAttribute('g', new Float32BufferAttribute(sk.dG, 1))
  g.setAttribute('col', new Float32BufferAttribute(sk.dC, 3))
  g.setAttribute('sz', new Float32BufferAttribute(sk.dS, 1))
  g.setAttribute('rnd', new Float32BufferAttribute(sk.dR, 1))
  const ink = o.mode === 'ink'
  const m = new ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: !!o.depth, blending: ink ? NormalBlending : AdditiveBlending, uniforms: U,
    vertexShader: `${LIGHTS}
      attribute float g; attribute vec3 col; attribute float sz; attribute float rnd;
      uniform float uFront; uniform float uRetract; uniform float uPx; uniform float uDotK; uniform float uPhase; uniform float uLift; uniform float uPersp;
      varying float vA; varying vec3 vC;
      void main() {
        float bloom = g < 0.0 ? 1.0 : smoothstep(g, g + 0.02, uFront);
        float lift = g < 0.0 ? 0.0 : clamp((g - uRetract) / 0.2, 0.0, 1.0);
        vec3 p = position + vec3(sin(rnd * 40.0 + uPhase * 6.2832), 0.0, cos(rnd * 31.0 + uPhase * 6.2832)) * 0.01;
        p += vec3(sin(rnd * 40.0) * 0.3, 0.6 + rnd, cos(rnd * 31.0) * 0.3) * lift * uLift * 0.6;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vA = bloom * (1.0 - lift) * exp(mv.z * ${(o.fog ?? 0).toFixed(4)});
        vC = ${(o.lit ?? 0) > 0 ? `col * mix(vec3(1.0), min(pointLight(p), vec3(2.5)), ${(o.lit ?? 0).toFixed(3)})` : 'col'};
        float base = (0.6 + rnd * 0.8) * sz * ${(o.size ?? 3).toFixed(3)} * uPx * uDotK;
        gl_PointSize = vA <= 0.001 ? 0.0 : clamp(base * mix(1.0, 7.0 / max(-mv.z, 0.3), uPersp), 0.8 * uPx, 30.0 * uPx);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform float uLight; varying float vA; varying vec3 vC;
      void main() {
        vec2 q = gl_PointCoord - 0.5; float r = dot(q, q) * 4.0; if (r > 1.0) discard;
        ${ink ? 'gl_FragColor = vec4(vC * uLight, vA * (1.0 - smoothstep(0.6, 1.0, r)));' : 'gl_FragColor = vec4(vC * exp(-r * 3.5) * vA * 1.3 * uLight, 1.0);'}
      }`,
  })
  const pts = new Points(g, m)
  pts.frustumCulled = false
  return pts
}

/** flat triangles that pop in (scale from their pivot) when the front passes them and fold away when it recedes */
export function fillMesh(sk: Sketch, U: KitU, o: { mode?: 'add' | 'normal'; pop?: number; depth?: boolean } = {}) {
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(sk.fP, 3))
  g.setAttribute('g', new Float32BufferAttribute(sk.fG, 1))
  g.setAttribute('col', new Float32BufferAttribute(sk.fC, 4))
  g.setAttribute('piv', new Float32BufferAttribute(sk.fV, 3))
  const m = new ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: !!o.depth, side: DoubleSide, blending: o.mode === 'add' ? AdditiveBlending : NormalBlending, uniforms: U,
    vertexShader: `attribute float g; attribute vec4 col; attribute vec3 piv; uniform float uFront; uniform float uRetract; uniform float uFillW; varying vec4 vC;
      void main() {
        float a = g < 0.0 ? 1.0 : clamp((uFront - g) / uFillW, 0.0, 1.0) * clamp((uRetract - g) / uFillW, 0.0, 1.0);
        float s = mix(${(o.pop ?? 1).toFixed(3)} < 0.5 ? 1.0 : 0.0, 1.0, smoothstep(0.0, 1.0, a));
        vec3 p = piv + (position - piv) * s;
        vC = vec4(col.rgb, col.a * a);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `uniform float uLight; varying vec4 vC; void main() { if (vC.a < 0.003) discard; gl_FragColor = ${o.mode === 'add' ? 'vec4(vC.rgb * vC.a * uLight, 1.0)' : 'vec4(vC.rgb * uLight, vC.a)'}; }`,
  })
  const mesh = new Mesh(g, m)
  mesh.frustumCulled = false
  return mesh
}

/** a soft round glow sprite (lamp halo, flower light); intensity through the returned uniform */
export function halo(p: V3, c: RGB, size: number, U: KitU, depth = false) {
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(p, 3))
  const k = { value: 1 }
  const m = new ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: depth, blending: AdditiveBlending, uniforms: { uPx: U.uPx, uK: k, uPersp: U.uPersp },
    vertexShader: `uniform float uPx; uniform float uPersp; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = min(900.0, ${size.toFixed(2)} * uPx * mix(1.0, 7.0 / max(-mv.z, 0.3), uPersp)); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uK; void main(){ vec2 q = gl_PointCoord - 0.5; float r = length(q) * 2.0; if (r > 1.0) discard; float a = (exp(-r * 7.0) * 0.45 + exp(-r * 2.4) * 0.12) * (1.0 - r) * (1.0 - r); gl_FragColor = vec4(vec3(${c.map((x) => x.toFixed(3)).join(',')}) * a * uK, 1.0); }`,
  })
  const pts = new Points(g, m)
  pts.frustumCulled = false
  return { obj: pts, k }
}

/** a full-screen background (paper, sky): GLSL body that sets vec3 col from vec2 uv (0..1) and float asp */
export function backdrop(body: string, U: KitU) {
  const m = new ShaderMaterial({
    depthWrite: false, depthTest: false, uniforms: { uRes: U.uRes, uPhase: U.uPhase },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform vec2 uRes; uniform float uPhase; varying vec2 vUv;
      float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){ vec2 uv = vUv; float asp = uRes.x / uRes.y; vec3 col = vec3(0.0); ${body} gl_FragColor = vec4(col, 1.0); }`,
  })
  const mesh = new Mesh(new PlaneGeometry(2, 2), m)
  mesh.frustumCulled = false
  mesh.renderOrder = -10
  return mesh
}

export interface KitStage {
  renderer: WebGLRenderer
  scene: Scene
  camera: Camera
  U: KitU
  canvas: HTMLCanvasElement
  /** perspective: vertical fov (deg) and the minimum horizontal fov (deg) kept on narrow screens */
  persp(fov: number, minHFov: number): PerspectiveCamera
  /** orthographic: the box (centre, half width, half height) that must stay visible on any screen */
  ortho(cx: number, cy: number, hw: number, hh: number): OrthographicCamera
  /** current css size of the canvas */
  size(): { w: number; h: number }
  /** changes the perspective camera's vertical fov (deg) and minimum horizontal fov */
  setFov(fov: number, minHFov?: number): void
  /** drawing-buffer budget: the largest pixel ratio and the most pixels (device profiles) */
  setBudget(maxPr?: number, mpx?: number): void
}

/** mounts a direction: `setup` builds once and returns update(phase, props), called before each frame */
export function mountKit(
  canvas: HTMLCanvasElement, getProps: () => Props, opts: { capture?: boolean; background?: number; t0?: () => number; budgetMs?: number | ((sinceMountMs: number) => number) },
  setup: (s: KitStage) => ((phase: number, props: Props) => void) | Generator<((phase: number, props: Props) => void) | undefined, (phase: number, props: Props) => void, void>,
): FormEngine | null {
  let renderer: WebGLRenderer
  try { renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: !!opts.capture }) } catch { return null }
  renderer.setClearColor(new Color(opts.background ?? 0x020305), 1)
  const scene = new Scene()
  const U = kitUniforms()
  let pc: { cam: PerspectiveCamera; fov: number; hfov: number } | null = null
  const budget: { maxPr?: number; mpx?: number } = {}
  let oc: { cam: OrthographicCamera; cx: number; cy: number; hw: number; hh: number } | null = null
  const st: KitStage = {
    renderer, scene, U, canvas, camera: new PerspectiveCamera(50, 9 / 16, 0.05, 400),
    persp(fov, hfov) { const cam = new PerspectiveCamera(fov, 9 / 16, 0.05, 400); pc = { cam, fov, hfov }; oc = null; st.camera = cam; U.uPersp.value = 1; return cam },
    ortho(cx, cy, hw, hh) { const cam = new OrthographicCamera(-1, 1, 1, -1, -100, 100); cam.position.set(0, 0, 10); oc = { cam, cx, cy, hw, hh }; pc = null; st.camera = cam; U.uPersp.value = 0; return cam },
    size() { return { w: canvas.clientWidth || 540, h: canvas.clientHeight || 960 } },
    setFov(fov, hfov) { if (pc) { pc.fov = fov; if (hfov !== undefined) pc.hfov = hfov } },
    setBudget(maxPr, mpx) { budget.maxPr = maxPr; budget.mpx = mpx },
  }
  // a setup may build progressively: a generator yields between pieces of work (an early updater it yields is used
  // until the build ends) and returns the final updater; the live clock runs it a few milliseconds per frame, capture
  // finishes it before the first frame
  type Upd = (phase: number, props: Props) => void
  const made = setup(st)
  let update: Upd | null = null, early: Upd | null = null
  let gen: Generator<Upd | undefined, Upd, void> | null = null
  if (typeof made === 'function') update = made
  else gen = made
  const step = (ms: number) => {
    if (!gen) return
    const until = performance.now() + ms
    do { const r = gen.next(); if (r.done) { update = r.value; gen = null; return } if (typeof r.value === 'function') early = r.value } while (performance.now() < until)
  }
  const resize = () => {
    const { w, h } = st.size()
    const phone = Math.min(w, h) < 500
    const pr = Math.min(window.devicePixelRatio || 1, budget.maxPr ?? (phone ? 1.5 : 2), Math.sqrt((budget.mpx ?? (phone ? 1.2e6 : 2.6e6)) / Math.max(1, w * h)))
    if (Math.abs(renderer.getPixelRatio() - pr) > 0.01) renderer.setPixelRatio(pr)
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) renderer.setSize(w, h, false)
    const asp = w / h
    if (pc) {
      const v = Math.max(pc.fov, (2 * Math.atan(Math.tan((pc.hfov * Math.PI) / 360) / asp) * 180) / Math.PI)
      if (pc.cam.aspect !== asp || pc.cam.fov !== v) { pc.cam.aspect = asp; pc.cam.fov = v; pc.cam.updateProjectionMatrix() }
    }
    if (oc) {
      let hw = oc.hw, hh = oc.hh
      if (hw / hh > asp) hh = hw / asp; else hw = hh * asp
      const c = oc.cam
      if (c.left !== oc.cx - hw || c.top !== oc.cy + hh) { c.left = oc.cx - hw; c.right = oc.cx + hw; c.top = oc.cy + hh; c.bottom = oc.cy - hh; c.updateProjectionMatrix() }
    }
    U.uPx.value = canvas.height / 960 * (asp > 1 ? Math.min(1.25, 0.75 + 0.5 / asp + 0.2) : 1)
    U.uRes.value = [canvas.width, canvas.height]
  }
  const draw = (t: number) => {
    const props = getProps()
    const loop = props.loop || 10
    const phase = (((t / loop) % 1) + 1) % 1
    if (opts.capture) step(1e9)
    resize()
    U.uPhase.value = phase
    ;(update ?? early)?.(phase, props)
    renderer.render(scene, st.camera)
  }
  // a page may start its clock elsewhere in the loop (t0, seconds, read after setup); renderAt is offset by the same
  const t0 = opts.t0 ? opts.t0() : 0
  let paused = false, raf = 0, disposed = false, tAcc = t0, last = performance.now()
  const mountedAt = last
  const tick = () => {
    if (disposed) return
    const now = performance.now()
    if (!paused) tAcc += (now - last) / 1000
    last = now
    draw(tAcc)
    step(typeof opts.budgetMs === 'function' ? opts.budgetMs(now - mountedAt) : opts.budgetMs ?? 8)
    raf = requestAnimationFrame(tick)
  }
  if (!opts.capture) raf = requestAnimationFrame(tick)
  return {
    setPaused(p) { paused = p },
    dispose() {
      disposed = true
      cancelAnimationFrame(raf)
      scene.traverse((o) => { const m = o as unknown as { geometry?: BufferGeometry; material?: { dispose(): void } }; m.geometry?.dispose(); m.material?.dispose() })
      renderer.dispose()
    },
    renderAt(t) { draw(t + t0) },
    loop() { return getProps().loop || 10 },
  }
}

/** a binary mask drawn with the 2D canvas API (text, silhouettes, photos); alpha or darkness > 0.5 counts as inside */
export interface Mask { w: number; h: number; v: Float32Array }
export function drawMask(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, from: 'alpha' | 'dark' = 'alpha'): Mask {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h
  const c = cv.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D
  draw(c)
  const d = c.getImageData(0, 0, w, h).data, v = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) v[i] = from === 'alpha' ? d[i * 4 + 3] / 255 : (1 - (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255) * (d[i * 4 + 3] / 255)
  return { w, h, v }
}
export const maskAt = (m: Mask, x: number, y: number) => (x < 0 || y < 0 || x >= m.w || y >= m.h ? 0 : m.v[(y | 0) * m.w + (x | 0)])
/** inside pixels near the outline (within r px): attractors there make strands trace the strokes of a glyph */
export function edgeBand(m: Mask, r: number): Mask {
  const v = new Float32Array(m.w * m.h)
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    if (maskAt(m, x, y) < 0.5) continue
    let edge = 0
    for (let a = 0; a < 8 && !edge; a++) if (maskAt(m, x + Math.cos(a * TAU / 8) * r, y + Math.sin(a * TAU / 8) * r) < 0.5) edge = 1
    v[y * m.w + x] = edge
  }
  return { w: m.w, h: m.h, v }
}
/** n random points of the mask, accepted with probability = mask value ^ pow */
export function sampleMask(m: Mask, n: number, rand: () => number, pow = 1, tries = 60): [number, number][] {
  const out: [number, number][] = []
  for (let i = 0; i < n * tries && out.length < n; i++) {
    const x = rand() * m.w, y = rand() * m.h, v = maskAt(m, x, y)
    if (v > 0.02 && rand() < Math.pow(v, pow)) out.push([x, y])
  }
  return out
}

/** a small text caption over the stage (part of the picture, so it stays in bare mode) */
export function caption(html: string, cls = 'cap'): HTMLDivElement {
  const stage = document.getElementById('stage') as HTMLElement
  stage.querySelectorAll('.' + cls.split(' ').join('.')).forEach((e) => e.remove())
  const d = document.createElement('div')
  d.className = cls
  d.innerHTML = html
  stage.append(d)
  return d
}
