// Shared parts of the abandoned-district directions (growth-a07v3 and later): a scanned point cloud renderer in the
// "every dot is code" language of the Park (points coloured shadow/lit, brightest near the scanner, fog, a scan ring
// sweeping out from the walker, streaks along the walk), point samplers for surfaces, rods and boxes, and the window
// mutants with ember eyes.
import { BufferGeometry, Float32BufferAttribute, Points, LineSegments, ShaderMaterial, AdditiveBlending, type Object3D } from 'three'
import { Sketch, strandMesh, dotPoints, smoothstep, TAU, type V3, type RGB, type KitU } from './growth-kit'

/** a growing point cloud: positions and colours */
export class Cloud {
  P: number[] = []; C: number[] = []
  /** optional per-point tag (kind, pivot x/y/z, phase) for moving parts such as the Ferris wheel */
  T: number[] | null = null; tag: number[] = [0, 0, 0, 0, 0]
  constructor(public rand: () => number, public k = 1) {}
  /** optional importance: the probability to keep a point at p (phones keep detail where it matters) */
  keep: ((p: V3) => number) | null = null
  /** a separate generator for keep and dup, so thinning or thickening never changes the main random stream (the layout) */
  sub: (() => number) | null = null
  /** > 1: extra jittered copies (phones thicken the facades without re-randomising the layout) */
  dup = 1
  pt(p: V3, c: RGB) {
    const r = this.sub ?? this.rand
    if (this.keep && r() > this.keep(p)) return
    this.P.push(p[0], p[1], p[2]); this.C.push(c[0], c[1], c[2]); if (this.T) this.T.push(...this.tag)
    if (this.dup > 1 && r() < this.dup - 1) { this.P.push(p[0] + (r() - 0.5) * 0.08, p[1] + (r() - 0.5) * 0.08, p[2] + (r() - 0.5) * 0.08); this.C.push(c[0], c[1], c[2]); if (this.T) this.T.push(...this.tag) }
  }
  /** points on a parallelogram o + u*s + v*t (s, t in 0..1), density per m², keep(s, t) filters, col(s, t) colours */
  quad(o: V3, u: V3, v: V3, dens: number, col: (s: number, t: number) => RGB, keep?: (s: number, t: number) => boolean, jit = 0, n?: V3) {
    const lu = Math.hypot(...u), lv = Math.hypot(...v), N = Math.round(lu * lv * dens * this.k * (0.85 + this.rand() * 0.3))
    for (let i = 0; i < N; i++) {
      const s = this.rand(), t = this.rand()
      if (keep && !keep(s, t)) continue
      const j = jit ? (this.rand() - 0.5) * jit : 0
      this.pt([o[0] + u[0] * s + v[0] * t + (n ? n[0] * j : 0), o[1] + u[1] * s + v[1] * t + (n ? n[1] * j : 0), o[2] + u[2] * s + v[2] * t + (n ? n[2] * j : 0)], col(s, t))
    }
  }
  /** a rod: points along a segment with a small radial scatter, density per metre */
  rod(a: V3, b: V3, dens: number, c: RGB, r = 0.02) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), N = Math.max(2, Math.round(L * dens * this.k))
    for (let i = 0; i < N; i++) { const t = this.rand(); this.pt([a[0] + (b[0] - a[0]) * t + (this.rand() - 0.5) * r, a[1] + (b[1] - a[1]) * t + (this.rand() - 0.5) * r, a[2] + (b[2] - a[2]) * t + (this.rand() - 0.5) * r], c) }
  }
  /** an oriented box (centre, unit axes x/z in the ground plane, size) sampled on its visible faces */
  box(c: V3, X: V3, Z: V3, sx: number, sy: number, sz: number, dens: number, col: RGB, top = true) {
    const Y: V3 = [0, 1, 0]
    const corner = (a: number, b: number, d: number): V3 => [c[0] + X[0] * a * sx / 2 + Z[0] * d * sz / 2, c[1] + b * sy / 2, c[2] + X[2] * a * sx / 2 + Z[2] * d * sz / 2]
    const sc = (v: V3, k: number): V3 => [v[0] * k, v[1] * k, v[2] * k]
    const f = () => col
    this.quad(corner(-1, -1, -1), sc(X, sx), sc(Y, sy), dens, f); this.quad(corner(-1, -1, 1), sc(X, sx), sc(Y, sy), dens, f)
    this.quad(corner(-1, -1, -1), sc(Z, sz), sc(Y, sy), dens, f); this.quad(corner(1, -1, -1), sc(Z, sz), sc(Y, sy), dens, f)
    if (top) this.quad(corner(-1, 1, -1), sc(X, sx), sc(Z, sz), dens, () => [col[0] * 1.15, col[1] * 1.15, col[2] * 1.15])
  }
  /** a ring of a tube (circle of radius R around centre, in the plane of a and b) */
  circle(c: V3, a: V3, b: V3, R: number, dens: number, col: RGB, r = 0.05) {
    const N = Math.round(TAU * R * dens * this.k)
    for (let i = 0; i < N; i++) { const t = this.rand() * TAU, ct = Math.cos(t) * R, st = Math.sin(t) * R; this.pt([c[0] + a[0] * ct + b[0] * st + (this.rand() - 0.5) * r, c[1] + a[1] * ct + b[1] * st + (this.rand() - 0.5) * r, c[2] + a[2] * ct + b[2] * st + (this.rand() - 0.5) * r], col) }
  }
}

export interface CloudU { uKeep?: { value: number }; uFarK?: { value: number }; uOpenK?: { value: number }; uFloor?: { value: number }; uPtK?: { value: number }; uDenseD?: { value: number }; uGain: { value: number }; uScanO: { value: number[] }; uScanR: { value: number }; uVel: { value: number[] }; uFogK: { value: number }; uPx: { value: number } }
/** the wheel's motion: centre, axis, rim angle, gondola swing amplitude and the loop clock (radians) */
export interface WheelU { uWC: { value: number[] }; uWAx: { value: number[] }; uTh: { value: number }; uSw: { value: number }; uT: { value: number } }

const WHEEL_GLSL = /* glsl */ `
attribute vec4 aTag; attribute float aPh;
uniform vec3 uWC; uniform vec3 uWAx; uniform float uTh; uniform float uSw; uniform float uT;
vec3 rotA(vec3 v, vec3 ax, float a) { return v * cos(a) + cross(ax, v) * sin(a) + ax * dot(ax, v) * (1.0 - cos(a)); }
vec3 wheelMove(vec3 p) {
  if (aTag.x > 0.5 && aTag.x < 1.5) return uWC + rotA(p - uWC, uWAx, uTh);
  if (aTag.x > 1.5) {
    vec3 piv = uWC + rotA(aTag.yzw - uWC, uWAx, uTh);
    float sw = uSw * (sin(uT * 3.0 + aPh) + 0.45 * sin(uT * 7.0 + aPh * 2.3)) - uTh * 0.6;
    return piv + rotA(p - aTag.yzw, uWAx, sw);
  }
  return p;
}`
const CLOUD_VERT = (streak: boolean, wheel = false, dense = false) => /* glsl */ `
attribute vec3 col; attribute float aR; ${streak ? 'attribute float aEnd;' : ''}
${wheel ? WHEEL_GLSL : ''}
uniform float uGain; uniform float uPtK; uniform float uDenseD; uniform float uFloor; uniform float uKeep; uniform float uFarK; uniform float uOpenK; uniform vec3 uScanO; uniform float uScanR; uniform vec3 uVel; uniform float uFogK; uniform float uPx;
uniform vec3 uLP[4]; uniform vec3 uLC[4]; uniform float uLK[4];
varying vec3 vC;
void main() {
  // in-place quality tiers: a point is drawn when its fixed rank is under the tier's keep (1 = everything, as built),
  // with the far ring and the open ground thinned harder
  float rr = length(position.xz), imp = rr > 75.0 ? uFarK : (position.y < 0.3 && (rr < 29.0 || rr > 49.0) ? uOpenK : 1.0);
  if (aR >= uKeep * imp) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vC = vec3(0.0); return; }
  vec3 p = ${wheel ? 'wheelMove(position)' : 'position'} ${streak ? '- uVel * aEnd' : ''};
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float d = -mv.z;
  // the scanner's own light: close is brightest; fog far away; a scan ring sweeping out from the walker
  float near = 1.0 + 1.1 * exp(-d / 9.0);
  float ring = 1.0 + 1.4 * exp(-pow((length(position.xz - uScanO.xz) - uScanR) / 1.4, 2.0));
  vec3 warm = vec3(0.0);
  for (int i = 0; i < 4; i++) { vec3 l = uLP[i] - position; warm += uLC[i] / (1.0 + dot(l, l) * uLK[i]); }
  // a lifted floor (phones): every surface keeps a little light, fading slower than the fog, so facades read as grey dots
  vC = ((col * near * ring + col * warm * 1.6 + warm * 0.03) * exp(-d * uFogK) + col * uFloor * exp(-d * uFogK * 0.45)) * uGain ${streak ? '* (1.0 - aEnd * 0.9) * 0.55' : ''};
  ${dense ? '// dense props: once points shrink to a pixel they pile up, so dim them with the square of the distance\n  vC *= min(1.0, pow(uDenseD / d, 2.0));' : ''}
  gl_PointSize = clamp(16.0 / d, 1.0, 3.2) * uPx * uPtK;
  gl_Position = projectionMatrix * mv;
}`
const CLOUD_FRAG = (streak: boolean) => `varying vec3 vC; void main(){ ${streak ? '' : 'vec2 q = gl_PointCoord - 0.5; float m = smoothstep(0.5, 0.15, length(q));'} gl_FragColor = vec4(vC${streak ? '' : ' * m'}, 1.0); }`

/** the cloud as points (and, optionally, streaks for every `every`-th point), depth-tested against the occluders */
export function cloudObjects(cl: Cloud, U: KitU, CU: CloudU, streakEvery: number, WU?: WheelU, dense = false): Object3D[] {
  const n = cl.P.length / 3
  return cloudChunk(cl, U, CU, 0, n, streakEvery, WU, dense, streakEvery > 0 ? Math.floor(n / streakEvery) * streakEvery : n).objs
}

/**
 * Points [from, to) of a cloud as their own objects (a progressive build adds a cloud in chunks): the streaks keep the
 * global every-th point, and uFade (0..1) fades the chunk in; at 1 it draws exactly what the whole cloud would.
 */
export function cloudChunk(cl: Cloud, U: KitU, CU: CloudU, from: number, to: number, streakEvery: number, WU?: WheelU, dense = false, streakTo = to) {
  const fade = { value: 1 }
  const uniforms = { uPtK: { value: 1 }, uDenseD: { value: 14 }, uFloor: { value: 0 }, uKeep: { value: 1 }, uFarK: { value: 1 }, uOpenK: { value: 1 }, ...CU, uLP: U.uLP, uLC: U.uLC, uLK: U.uLK, ...(WU ?? {}), uFade: fade }
  const mat = (streak: boolean) => new ShaderMaterial({ transparent: true, depthWrite: false, depthTest: true, blending: AdditiveBlending, uniforms, vertexShader: CLOUD_VERT(streak, !!WU, dense).replace('varying vec3 vC;', 'varying vec3 vC; uniform float uFade;').replace('gl_Position = projectionMatrix * mv;', 'vC *= uFade; gl_Position = projectionMatrix * mv;'), fragmentShader: CLOUD_FRAG(streak) })
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(cl.P.slice(from * 3, to * 3), 3)); g.setAttribute('col', new Float32BufferAttribute(cl.C.slice(from * 3, to * 3), 3))
  // a fixed rank per point (a hash of its index, no random stream) for in-place thinning
  const rank = (i: number) => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x) }
  const R = new Float32Array(to - from); for (let i = 0; i < R.length; i++) R[i] = rank(from + i)
  g.setAttribute('aR', new Float32BufferAttribute(R, 1))
  if (WU && cl.T) {
    const n = to - from, tg = new Float32Array(n * 4), ph = new Float32Array(n)
    for (let i = 0; i < n; i++) { const k = from + i; for (let j = 0; j < 4; j++) tg[i * 4 + j] = cl.T[k * 5 + j]; ph[i] = cl.T[k * 5 + 4] }
    g.setAttribute('aTag', new Float32BufferAttribute(tg, 4)); g.setAttribute('aPh', new Float32BufferAttribute(ph, 1))
  }
  const objs: Object3D[] = [new Points(g, mat(false))]
  if (streakEvery > 0) {
    const first = Math.ceil(from / streakEvery) * streakEvery, n = Math.max(0, Math.ceil((Math.min(to, streakTo) - first) / streakEvery))
    const P = new Float32Array(n * 6), C = new Float32Array(n * 6), E = new Float32Array(n * 2), RR = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) { const j = first + i * streakEvery; for (let k = 0; k < 3; k++) { P[i * 6 + k] = P[i * 6 + 3 + k] = cl.P[j * 3 + k]; C[i * 6 + k] = C[i * 6 + 3 + k] = cl.C[j * 3 + k] } E[i * 2 + 1] = 1; RR[i * 2] = RR[i * 2 + 1] = rank(j) }
    const lg = new BufferGeometry()
    lg.setAttribute('position', new Float32BufferAttribute(P, 3)); lg.setAttribute('col', new Float32BufferAttribute(C, 3)); lg.setAttribute('aEnd', new Float32BufferAttribute(E, 1)); lg.setAttribute('aR', new Float32BufferAttribute(RR, 1))
    objs.push(new LineSegments(lg, mat(true)))
  }
  for (const o of objs) o.frustumCulled = false
  return { objs, fade }
}

/** a window seen from outside: centre (local u, v on a face), size, and a point on its glass plane */
export interface WinRef { at: (u: number, v: number, d: number) => V3; uc: number; vc: number; w: number; h: number }

/**
 * Mutants: barely drawn silhouettes in dark windows (fine lines), each shown for a few seconds per loop, and their
 * ember eyes at a fixed size on screen (the hottest points of the frame), hidden by buildings.
 */
export function mutants(wins: WinRef[], n: number, U: KitU, rand: () => number) {
  const muts: { U: KitU; t0: number; dur: number; blink: number }[] = []
  const eyeP: number[] = [], eyeM: number[] = [], objs: Object3D[] = []
  for (let m = 0; m < n && wins.length; m++) {
    const w = wins[Math.floor(rand() * wins.length)], sk = new Sketch()
    const P2 = (u: number, v: number): V3 => w.at(w.uc + u * w.w * 0.5, w.vc + v * w.h * 0.5, -0.12)
    const ox = (rand() - 0.5) * 0.4, tilt = (rand() - 0.5) * 0.5, tall = 1 + rand() * 0.35, gray: RGB = [0.42, 0.46, 0.44]
    const head: V3[] = []
    for (let i = 0; i <= 18; i++) { const a = (i / 18) * TAU, r = 1 + 0.18 * Math.sin(a * 3 + m); head.push(P2(ox + Math.cos(a) * 0.17 * r + Math.sin(a) * tilt * 0.08, 0.3 + Math.sin(a) * 0.26 * tall * r)) }
    for (let k = 0; k < 2; k++) sk.line(head.map((p) => [p[0] + (rand() - 0.5) * 0.02, p[1] + (rand() - 0.5) * 0.02, p[2]] as V3), -1, -1, 0.6, 0.6, gray, 0.5)
    sk.line([P2(ox - 0.05, 0.05), P2(ox - 0.08, -0.12), P2(ox - 0.45, -0.22 + rand() * 0.1), P2(ox - 0.75, -0.75), P2(ox - 0.8, -1)], -1, -1, 0.6, 0.5, gray, 0.45)
    sk.line([P2(ox + 0.05, 0.05), P2(ox + 0.08, -0.08), P2(ox + 0.5, -0.12 - rand() * 0.15), P2(ox + 0.7, -0.6), P2(ox + 0.78, -1)], -1, -1, 0.6, 0.5, gray, 0.45)
    if (rand() < 0.5) sk.line([P2(ox + 0.5, -0.15), P2(ox + 0.6, 0.3), P2(ox + 0.45, 0.75)], -1, -1, 0.5, 0.3, gray, 0.4)
    for (const s of [-1, 1]) { eyeP.push(...P2(ox + s * 0.065 + tilt * 0.05, 0.36 + s * tilt * 0.04)); eyeM.push(muts.length) }
    const Um: KitU = { ...U, uLight: { value: 0 } }
    objs.push(strandMesh(sk, Um, { lit: 0, fog: 0.02, depth: true }), dotPoints(sk, Um, { size: 2, depth: true }))
    muts.push({ U: Um, t0: rand(), dur: 0.06 + rand() * 0.07, blink: rand() * 50 })
  }
  const vis = new Array(24).fill(0)
  const eg = new BufferGeometry(); eg.setAttribute('position', new Float32BufferAttribute(eyeP, 3)); eg.setAttribute('mi', new Float32BufferAttribute(eyeM, 1))
  const eyes = new Points(eg, new ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, blending: AdditiveBlending, uniforms: { uVis: { value: vis }, uPx: U.uPx },
    vertexShader: 'attribute float mi; uniform float uVis[24]; uniform float uPx; varying float vA; void main(){ vA = uVis[int(mi + 0.5)]; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = vA > 0.01 ? 9.0 * uPx : 0.0; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying float vA; void main(){ vec2 q = gl_PointCoord - 0.5; float r = length(q) * 2.0; if (r > 1.0) discard; float core = exp(-r * r * 22.0), glow = exp(-r * 4.0) * 0.35; gl_FragColor = vec4((vec3(1.0, 0.62, 0.25) * core * 1.4 + vec3(1.0, 0.28, 0.04) * glow) * vA, 1.0); }',
  }))
  eyes.frustumCulled = false; objs.push(eyes)
  for (const o of objs) o.frustumCulled = false
  const update = (phase: number, light: number, eyesK: number) => muts.forEach((m, i) => {
    const t = ((phase - m.t0) % 1 + 1) % 1
    const v = smoothstep(0, 0.02, t) * (1 - smoothstep(m.dur - 0.02, m.dur, t))
    const blink = Math.sin(phase * TAU * 40 + m.blink) > -0.93 ? 1 : 0.1
    m.U.uLight.value = v * light * 0.8
    vis[i] = v * blink * eyesK
  })
  return { objs, update }
}
