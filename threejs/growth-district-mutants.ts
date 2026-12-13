// Mutants for the abandoned district, made to be seen: a distinctly wrong human shape (an elongated skull, too-narrow
// shoulders, a hunched back, an extra limb) as a dense dark point mass against a faint backlight in the room, with a
// cool rim on one edge so the outline separates, and two ember eyes whose size follows their spacing on screen so
// they never merge into one dot. They appear where the camera is looking: in windows of the near blocks 10–30 m away,
// now and then on a balcony, and one far down the street as a full figure. Each appearance lasts 3–6 s: they step
// in, tilt the head, follow the camera with their gaze, and withdraw early when the camera holds on them.
import { BufferGeometry, Float32BufferAttribute, Points, Mesh, PlaneGeometry, ShaderMaterial, AdditiveBlending, NormalBlending, Vector3, type Camera, type Object3D } from 'three'
import { vnoise, TAU, type V3 } from './growth-kit'

/** a place a mutant can appear: centre, horizontal axis, outward normal, half size of the opening; kind 0 window, 1 balcony, 2 street */
export interface Spot { c: V3; u: V3; n: V3; hw: number; hh: number; kind: 0 | 1 | 2 }

/** silhouette variants in local units (u across, v up, metres), inside(u, v) and the eye positions */
function shapes() {
  const ell = (u: number, v: number, cu: number, cv: number, ru: number, rv: number) => ((u - cu) / ru) ** 2 + ((v - cv) / rv) ** 2 < 1
  const seg = (u: number, v: number, a: [number, number], b: [number, number], r: number) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((u - a[0]) * dx + (v - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(u - a[0] - dx * t, v - a[1] - dy * t) < r }
  // head and shoulders for windows: the head is long and leans, shoulders narrow and uneven, a hump on one side
  const bust = (variant: number) => ({
    head: (u: number, v: number) => ell(u, v, 0.02, 0.2, 0.17, 0.34) || ell(u, v, 0.09, 0.42, 0.13, 0.17),
    body: (u: number, v: number) => seg(u, v, [0, -0.1], [0, -0.22], 0.06) || (v < -0.18 && Math.abs(u + 0.03 * v) < 0.27 - 0.08 * (v + 0.18) && v > -0.9) || ell(u, v, -0.2, -0.26, 0.14, 0.12) || (variant === 1 && (seg(u, v, [0.22, -0.3], [0.42, 0.15], 0.035) || seg(u, v, [0.42, 0.15], [0.3, 0.55], 0.03) || seg(u, v, [0.3, 0.55], [0.36, 0.62], 0.02))) || (variant === 2 && ell(u, v, 0.18, -0.22, 0.12, 0.16)),
    eyes: [[-0.095, 0.24], [0.105, 0.25]] as [number, number][], neck: [0, -0.12] as [number, number], top: 0.6, bottom: -0.9,
  })
  // a full figure for balconies and the street: gaunt, hunched, arms down past the knees, a long skull
  const full = () => ({
    head: (u: number, v: number) => ell(u, v, 0.05, 1.98, 0.13, 0.27) || ell(u, v, 0.12, 2.16, 0.1, 0.12),
    body: (u: number, v: number) => seg(u, v, [0.02, 1.72], [0, 1.62], 0.045) || ell(u, v, -0.02, 1.32, 0.2, 0.32) || ell(u, v, -0.16, 1.5, 0.12, 0.12) || seg(u, v, [-0.02, 1.0], [-0.08, 0.02], 0.06) || seg(u, v, [0.04, 1.0], [0.12, 0.02], 0.06) || seg(u, v, [-0.18, 1.52], [-0.3, 0.55], 0.035) || seg(u, v, [0.16, 1.5], [0.27, 0.5], 0.035) || seg(u, v, [-0.3, 0.55], [-0.34, 0.38], 0.022) || seg(u, v, [0.27, 0.5], [0.33, 0.3], 0.022),
    eyes: [[-0.035, 2.02], [0.085, 2.03]] as [number, number][], neck: [0.01, 1.66] as [number, number], top: 2.4, bottom: 0,
  })
  return [bust(0), bust(1), bust(2), full()]
}

const VERT = /* glsl */ `
attribute float part; attribute float rim;
uniform vec3 uO; uniform vec3 uU; uniform vec3 uN; uniform float uA; uniform float uSlide; uniform float uDepth; uniform float uTilt; uniform vec2 uNeck; uniform float uPx; uniform vec2 uClip; uniform float uClipOn; uniform float uS;
varying float vA; varying float vRim; varying float vOut;
void main() {
  vec2 q = position.xy;
  if (part > 0.5) { vec2 d = q - uNeck; float c = cos(uTilt), s = sin(uTilt); q = uNeck + vec2(c * d.x - s * d.y, s * d.x + c * d.y); }
  q *= uS; q.x += uSlide;
  vOut = uClipOn > 0.5 && (abs(q.x) > uClip.x || q.y > uClip.y || q.y < -uClip.y) ? 1.0 : 0.0;
  vec3 up = vec3(0.0, 1.0, 0.0);
  vec3 p = uO + uU * q.x + up * q.y + uN * (position.z - uDepth);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vA = uA; vRim = rim;
  gl_PointSize = clamp(18.0 / -mv.z, 1.4, 4.0) * uPx;
  gl_Position = projectionMatrix * mv;
}`

export function districtMutants(spots: Spot[], rand: () => number, uPx: { value: number }, o: { maxWin?: number; eyeK?: number } = {}) {
  const maxWin = o.maxWin ?? 45
  const S = shapes(), objs: Object3D[] = []
  // three slots that can be on stage at once (two windows or balconies, one in the street)
  const slots = [0, 1, 2].map((i) => {
    const sh = S[i === 2 ? 3 : i], P: number[] = [], part: number[] = [], rim: number[] = []
    for (let k = 0; k < 9000; k++) {
      const u = (rand() - 0.5) * 1.2, v = sh.bottom + rand() * (sh.top - sh.bottom)
      const h = sh.head(u, v), b = sh.body(u, v)
      if (!h && !b) continue
      // rim: near the outline on the upper-left side (the light comes from behind, over the shoulder)
      const e = 0.035, f = (uu: number, vv: number) => sh.head(uu, vv) || sh.body(uu, vv)
      const edge = !f(u - e, v) || !f(u, v + e) || !f(u - e, v + e)
      P.push(u, v, (rand() - 0.5) * 0.06); part.push(h ? 1 : 0); rim.push(edge ? 1 : 0)
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(P, 3)); g.setAttribute('part', new Float32BufferAttribute(part, 1)); g.setAttribute('rim', new Float32BufferAttribute(rim, 1))
    const U = { uO: { value: new Vector3() }, uU: { value: new Vector3(1, 0, 0) }, uN: { value: new Vector3(0, 0, 1) }, uA: { value: 0 }, uSlide: { value: 0 }, uDepth: { value: 0.12 }, uTilt: { value: 0 }, uNeck: { value: sh.neck }, uPx, uClip: { value: [0.75, 0.68] }, uClipOn: { value: 1 }, uS: { value: 1 }, uRimK: { value: 1 } }
    // the dark mass (normal blending: it covers the faint backlight) and the cool rim (additive)
    const dark = new Points(g, new ShaderMaterial({ transparent: true, depthWrite: false, depthTest: true, blending: NormalBlending, uniforms: U, vertexShader: VERT,
      fragmentShader: 'varying float vA; varying float vRim; varying float vOut; void main(){ if (vOut > 0.5 || vA < 0.01) discard; vec2 q = gl_PointCoord - 0.5; if (dot(q, q) > 0.25) discard; gl_FragColor = vec4(0.004, 0.005, 0.007, 0.92 * vA); }' }))
    const rimP = new Points(g, new ShaderMaterial({ transparent: true, depthWrite: false, depthTest: true, blending: AdditiveBlending, uniforms: U, vertexShader: VERT,
      fragmentShader: 'uniform float uRimK; varying float vA; varying float vRim; varying float vOut; void main(){ if (vOut > 0.5 || vA < 0.01 || vRim < 0.5) discard; vec2 q = gl_PointCoord - 0.5; float m = smoothstep(0.5, 0.1, length(q)); gl_FragColor = vec4(vec3(0.09, 0.12, 0.17) * uRimK * m * vA, 1.0); }' }))
    // the faint light in the room behind it (only for windows): a soft rectangle that makes the silhouette read
    const back = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({ transparent: true, depthWrite: false, depthTest: true, blending: AdditiveBlending, uniforms: { ...U, uWarm: { value: 0 } },
      vertexShader: 'uniform vec3 uO; uniform vec3 uU; uniform vec3 uN; uniform vec2 uClip; varying vec2 vQ; void main(){ vQ = position.xy; vec3 p = uO + uU * position.x * uClip.x * 2.0 + vec3(0.0, 1.0, 0.0) * position.y * uClip.y * 2.0 - uN * 0.22; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
      fragmentShader: 'uniform float uA; uniform float uClipOn; uniform float uWarm; varying vec2 vQ; void main(){ if (uClipOn < 0.5) discard; float r = length(vQ * vec2(1.0, 1.3)); float m = smoothstep(0.75, 0.05, r); gl_FragColor = vec4(mix(vec3(0.2, 0.23, 0.29), vec3(0.32, 0.16, 0.065), uWarm) * m * uA, 1.0); }' }))
    // eyes: two embers; their size follows their on-screen spacing so they never merge
    const eg = new BufferGeometry()
    eg.setAttribute('position', new Float32BufferAttribute([sh.eyes[0][0], sh.eyes[0][1], 0.02, sh.eyes[1][0], sh.eyes[1][1], 0.02], 3))
    eg.setAttribute('part', new Float32BufferAttribute([1, 1], 1)); eg.setAttribute('rim', new Float32BufferAttribute([0, 1], 1))
    const EU = { ...U, uSep: { value: Math.abs(sh.eyes[1][0] - sh.eyes[0][0]) }, uFocal: { value: 800 }, uGaze: { value: [0, 0] }, uHeat: { value: 1 }, uT: { value: 0 } }
    const eyes = new Points(eg, new ShaderMaterial({ transparent: true, depthWrite: false, depthTest: true, blending: AdditiveBlending, uniforms: EU,
      vertexShader: VERT.replace('attribute float part;', 'attribute float part; uniform float uSep; uniform float uFocal; uniform vec2 uGaze; uniform float uT;').replace('vec2 q = position.xy;', 'vec2 q = position.xy + uGaze;').replace('gl_PointSize = clamp(18.0 / -mv.z, 1.4, 4.0) * uPx;', 'float sep = uSep * uFocal / -mv.z; gl_PointSize = clamp(sep * 0.65, ' + (4.4 * (o.eyeK ?? 1)).toFixed(2) + ', ' + (12 * (o.eyeK ?? 1)).toFixed(2) + ') * uPx; vRim = 0.85 + 0.15 * sin(uT * 23.0 + rim * 2.1) * sin(uT * 7.0 + rim);'),
      fragmentShader: 'uniform float uHeat; varying float vA; varying float vRim; varying float vOut; void main(){ if (vOut > 0.5 || vA < 0.01) discard; vec2 q = gl_PointCoord - 0.5; float r = length(q) * 2.0; if (r > 1.0) discard; float core = exp(-r * r * 9.0), glow = exp(-r * 3.0) * 0.45; gl_FragColor = vec4((vec3(1.0, 0.66, 0.3) * core * 1.5 + vec3(1.0, 0.3, 0.05) * glow) * vA * uHeat * vRim, 1.0); }' }))
    for (const o of [back, dark, rimP, eyes]) { o.frustumCulled = false; objs.push(o) }
    back.renderOrder = 6; dark.renderOrder = 7; rimP.renderOrder = 8; eyes.renderOrder = 9
    return { U, EU, back, kind: i === 2 ? 'street' : 'window', spot: null as Spot | null, t: 0, dur: 0, watched: 0, gone: true, cool: 1 + i * 2.5, seed: rand() * 50, out: 0 }
  })
  const v = new Vector3(), q = new Vector3(), lastFwd = new Vector3(0, 0, -1)
  let turn = 0
  /** dt seconds; freq 0..3 (presence and frequency), eyes 0..3; cam and its forward */
  const update = (dt: number, cam: Camera, freq: number, heat: number, streetSpot: () => Spot[]) => {
    lastCam = cam
    const fwd = new Vector3(); cam.getWorldDirection(fwd)
    // which way the view is turning (+1: things drift to the left on screen, so the right side is the leading one)
    const yr = lastFwd.x * fwd.z - lastFwd.z * fwd.x
    if (Math.abs(yr) > 1e-6) turn = yr > 0 ? 1 : -1
    lastFwd.copy(fwd)
    const camP = cam.position
    const focal = (cam as unknown as { projectionMatrix: { elements: number[] } }).projectionMatrix.elements[5] * 0.5 * (window.innerHeight || 900)
    for (const s of slots) {
      s.EU.uFocal.value = focal; s.EU.uHeat.value = heat; s.EU.uT.value += dt
      if (s.gone) {
        s.cool -= dt * Math.max(0, freq)
        if (freq <= 0 || s.cool > 0) { s.U.uA.value = 0; continue }
        // sparse: one figure in a window at a time
        if (s.kind === 'window' && slots.some((o) => o !== s && o.kind === 'window' && !o.gone)) { s.cool = 1; continue }
        // pick a spot in view: on screen (projected), 8–45 m away, facing the camera; prefer the side the view is
        // turning towards, so the figure drifts to the middle of the frame while it is there
        let best: Spot | null = null, bs = -1e9
        const cands = s.kind === 'street' ? [...streetSpot(), ...spots.filter((x) => x.kind === 1)] : spots.filter((x) => x.kind === 0)
        for (const sp of cands) {
          if (s.kind === 'window' && slots.some((o) => o !== s && !o.gone && o.spot === sp)) continue
          v.set(sp.c[0] - camP.x, sp.c[1] - camP.y, sp.c[2] - camP.z)
          const d = v.length(); if (d < 8 || d > (s.kind === 'street' ? 70 : maxWin)) continue
          v.divideScalar(d)
          const facing = -(v.x * sp.n[0] + v.y * sp.n[1] + v.z * sp.n[2])
          if (facing < 0.45 || v.dot(fwd) < 0.3) continue
          q.set(sp.c[0], sp.c[1] + (sp.kind === 0 ? 0 : 1.6), sp.c[2]).project(cam)
          if (Math.abs(q.x) > 0.8 || Math.abs(q.y) > 0.8) continue
          const score = -Math.abs(q.x - turn * 0.45) - Math.abs(q.y) * 0.5 - d / 50 + facing * 0.3 + rand() * 0.1
          if (score > bs) { bs = score; best = sp }
        }
        if (!best) { s.cool = 0.5; continue }
        s.spot = best; s.gone = false; s.t = 0; s.dur = 3 + rand() * 3; s.watched = 0; s.seed = rand() * 50
        const sp = best
        s.U.uO.value.set(sp.c[0], sp.c[1], sp.c[2]); s.U.uU.value.set(sp.u[0], sp.u[1], sp.u[2]); s.U.uN.value.set(sp.n[0], sp.n[1], sp.n[2])
        s.U.uClip.value = [sp.hw, sp.hh]; s.U.uClipOn.value = sp.kind === 0 ? 1 : 0
        s.U.uDepth.value = sp.kind === 0 ? 0.12 : sp.kind === 1 ? -0.55 : 0
        s.U.uS.value = sp.kind === 2 ? 1.4 : 1; s.U.uRimK.value = sp.kind === 0 ? 1 : 2.4; s.EU.uSep.value = Math.abs(S[sp.kind === 0 ? 0 : 3].eyes[1][0] - S[sp.kind === 0 ? 0 : 3].eyes[0][0]) * s.U.uS.value
        ;(s.back.material as ShaderMaterial).uniforms.uWarm.value = rand() < 0.35 ? 1 : 0
      }
      // on stage: step in, tilt, follow the camera, withdraw when held in view
      s.t += dt
      const sp = s.spot as Spot
      v.set(sp.c[0] - camP.x, sp.c[1] - camP.y, sp.c[2] - camP.z)
      const d = v.length(); v.divideScalar(d)
      if (v.dot(fwd) > 0.985) s.watched += dt; else s.watched = Math.max(0, s.watched - dt * 0.5)
      if (s.watched > 1.4 && s.out === 0) { s.out = 1; s.dur = Math.min(s.dur, s.t + 0.9) }
      const a = Math.min(1, s.t / 0.7) * Math.min(1, Math.max(0, (s.dur - s.t) / 0.8))
      s.U.uA.value = a
      const side = Math.sin(s.seed) > 0 ? 1 : -1
      s.U.uSlide.value = side * (1 - Math.min(1, s.t / 1.1)) * 0.45 * (sp.kind === 0 ? 1 : 0.6) + (s.dur - s.t < 0.8 ? side * (0.8 - (s.dur - s.t)) * 0.5 : 0)
      s.U.uTilt.value = 0.22 * Math.sin(s.t * 0.9 + s.seed) + 0.1 * vnoise(s.t * 0.7, s.seed, 1)
      // gaze: the eyes slide a little towards the camera's side
      const cu = -(v.x * sp.u[0] + v.z * sp.u[2])
      s.EU.uGaze.value = [Math.max(-0.03, Math.min(0.03, cu * 0.05)), 0]
      if (s.t >= s.dur) { s.gone = true; s.out = 0; s.U.uA.value = 0; s.cool = (s.kind === 'street' ? 2 : 1) * (6 + rand() * 8) / Math.max(0.3, freq) }
    }
  }
  let lastCam: Camera | null = null
  const state = () => slots.map((s) => { const q = s.U.uO.value.clone(); if (lastCam) q.project(lastCam); return { on: !s.gone, a: +s.U.uA.value.toFixed(2), kind: s.spot?.kind ?? -1, t: +s.t.toFixed(1), x: +(q.x * 0.5 + 0.5).toFixed(2), y: +(0.5 - q.y * 0.5).toFixed(2), d: lastCam ? +lastCam.position.distanceTo(s.U.uO.value).toFixed(0) : 0 } })
  /** debug: keep slot 0 on a spot, fully visible */
  const force = (sp: Spot) => { const s = slots[sp.kind === 0 ? 0 : 2]; s.spot = sp; s.gone = false; s.t = 2; s.dur = 1e9; s.watched = -1e9
    s.U.uO.value.set(sp.c[0], sp.c[1], sp.c[2]); s.U.uU.value.set(sp.u[0], sp.u[1], sp.u[2]); s.U.uN.value.set(sp.n[0], sp.n[1], sp.n[2]); s.U.uClip.value = [sp.hw, sp.hh]; s.U.uClipOn.value = sp.kind === 0 ? 1 : 0; s.U.uDepth.value = sp.kind === 0 ? 0.12 : sp.kind === 1 ? -0.55 : 0; s.cool = 1e9 }
  /**
   * capture only (?mutcount=N&mutseed=S, static camera): a fixed, countable reveal schedule for a looped clip. N
   * appearances (up to 7) at set phases of the loop, some easy (near, long), two hard (far window, brief); the first
   * wraps the loop end, so its eyes are lit on frame 1. Spots are chosen once from what the camera sees inside the Reels
   * safe zone; `planned` is a pure function of the phase, so the loop is seamless.
   */
  const plan = (cands: Spot[], cam: Camera, count: number, seed: number, loopS: number) => {
    let z = (seed * 2654435761) >>> 0
    const rnd = () => { z = (z + 0x6d2b79f5) >>> 0; let t = Math.imul(z ^ (z >>> 15), 1 | z); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
    const fwd = new Vector3(); cam.getWorldDirection(fwd)
    const cp = cam.position, fh = new Vector3(fwd.x, 0, fwd.z).normalize(), rt = new Vector3(-fh.z, 0, fh.x)
    // figures standing in the park and on the road in front of the camera
    const ground: Spot[] = []
    for (let d = 16; d <= 76; d += 4) for (let l = -24; l <= 24; l += 4) { const c: V3 = [cp.x + fh.x * d + rt.x * l, 0, cp.z + fh.z * d + rt.z * l]; const nx = cp.x - c[0], nz = cp.z - c[2], nl = Math.hypot(nx, nz); ground.push({ c, u: [-nz / nl, 0, nx / nl], n: [nx / nl, 0, nz / nl], hw: 1, hh: 1, kind: 2 }) }
    // in view: projected head inside the safe zone (x 6–82 %, y 22–60 % from the top; the band above is for the caption), facing the camera
    const seen = [...cands, ...ground].map((sp) => {
      v.set(sp.c[0] - cp.x, sp.c[1] - cp.y, sp.c[2] - cp.z); const d = v.length(); v.divideScalar(d)
      const facing = -(v.x * sp.n[0] + v.y * sp.n[1] + v.z * sp.n[2])
      q.set(sp.c[0], sp.c[1] + (sp.kind === 0 ? 0.2 : 2.0), sp.c[2]).project(cam)
      return { sp, d, facing, x: q.x * 0.5 + 0.5, y: 0.5 - q.y * 0.5, ok: q.z < 1 && v.dot(fwd) > 0.3 }
    }).filter((o) => o.ok && o.facing > 0.3 && o.x > 0.06 && o.x < 0.82 && o.y > 0.22 && o.y < 0.6)
    // role: [label, kind wanted, slot, start phase, duration in scene seconds, distance band 0 near .. 1 far]
    const roles: [string, number, number, number, number, number][] = [
      ['hook: window, eyes lit from frame 1', 0, 0, 0.85, 6.2, 0.15], ['window', 0, 1, 0.2, 4, 0.45], ['figure in the park', 2, 2, 0.28, 5.5, 0.2],
      ['hard: far window, brief', 0, 0, 0.45, 1.8, 1], ['balcony or window', 1, 2, 0.58, 4, 0.5], ['hard: far window, very brief', 0, 1, 0.68, 1.6, 0.95], ['window', 0, 1, 0.04, 2.6, 0.6],
    ]
    const used: { x: number; y: number }[] = [], out: { spot: Spot; slot: number; start: number; dur: number; seed: number; warm: number; label: string; x: number; y: number; dist: number }[] = []
    for (const [label, kind, slot, start, dur, band] of roles.slice(0, Math.max(1, Math.min(7, count)))) {
      let pool = seen.filter((o) => o.sp.kind === kind && !used.some((u) => Math.hypot(u.x - o.x, (u.y - o.y) * 1.78) < 0.14))
      if (!pool.length && kind === 1) pool = seen.filter((o) => o.sp.kind === 2 && !used.some((u) => Math.hypot(u.x - o.x, (u.y - o.y) * 1.78) < 0.14))
      if (!pool.length) continue
      pool.sort((a, b) => a.d - b.d)
      const i = Math.min(pool.length - 1, Math.max(0, Math.round(band * (pool.length - 1) + (rnd() - 0.5) * pool.length * 0.15)))
      const o = pool[i]; used.push(o)
      out.push({ spot: o.sp, slot: o.sp.kind === 0 ? (slot === 2 ? 0 : slot) : 2, start, dur, seed: rnd() * 50, warm: rnd() < 0.35 ? 1 : 0, label, x: +o.x.toFixed(3), y: +o.y.toFixed(3), dist: +o.d.toFixed(1) })
    }
    void loopS
    return out
  }
  const planned = (phase: number, loopS: number, cam: Camera, heat: number, items: ReturnType<typeof plan>) => {
    lastCam = cam
    const focal = (cam as unknown as { projectionMatrix: { elements: number[] } }).projectionMatrix.elements[5] * 0.5 * (window.innerHeight || 900)
    slots.forEach((s, k) => {
      s.EU.uFocal.value = focal; s.EU.uHeat.value = heat; s.EU.uT.value = phase * loopS
      const it = items.find((o) => o.slot === k && ((phase - o.start) % 1 + 1) % 1 * loopS < o.dur) as (ReturnType<typeof plan>[number] & { scale?: number; heatK?: number }) | undefined
      if (!it) { s.gone = true; s.U.uA.value = 0; return }
      // optional per item: a larger figure (and window opening) and hotter eyes, for schedules seen from a moving camera
      const sc = it.scale ?? 1; s.EU.uHeat.value = heat * (it.heatK ?? 1)
      const sp = it.spot, t = ((phase - it.start) % 1 + 1) % 1 * loopS, dur = it.dur
      s.gone = false; s.spot = sp; s.t = t
      s.U.uO.value.set(sp.c[0], sp.c[1], sp.c[2]); s.U.uU.value.set(sp.u[0], sp.u[1], sp.u[2]); s.U.uN.value.set(sp.n[0], sp.n[1], sp.n[2])
      s.U.uClip.value = [sp.hw * Math.sqrt(sc), sp.hh * Math.sqrt(sc)]; s.U.uClipOn.value = sp.kind === 0 ? 1 : 0
      s.U.uDepth.value = sp.kind === 0 ? 0.12 : sp.kind === 1 ? -0.55 : 0
      s.U.uS.value = (sp.kind === 2 ? 1.4 : 1) * sc; s.U.uRimK.value = sp.kind === 0 ? 1 : 2.4; s.EU.uSep.value = Math.abs(S[sp.kind === 0 ? 0 : 3].eyes[1][0] - S[sp.kind === 0 ? 0 : 3].eyes[0][0]) * s.U.uS.value
      ;(s.back.material as ShaderMaterial).uniforms.uWarm.value = it.warm
      // brief ones fade faster, so they still reach full strength
      const fi = Math.min(0.7, dur * 0.3), fo = Math.min(0.8, dur * 0.3)
      s.U.uA.value = Math.min(1, t / fi) * Math.min(1, Math.max(0, (dur - t) / fo))
      const side = Math.sin(it.seed) > 0 ? 1 : -1
      s.U.uSlide.value = side * (1 - Math.min(1, t / Math.min(1.1, dur * 0.4))) * 0.45 * (sp.kind === 0 ? 1 : 0.6) + (dur - t < fo ? side * (fo - (dur - t)) * 0.5 : 0)
      s.U.uTilt.value = 0.22 * Math.sin(t * 0.9 + it.seed) + 0.1 * vnoise(t * 0.7, it.seed, 1)
      v.set(sp.c[0] - cam.position.x, 0, sp.c[2] - cam.position.z).normalize()
      s.EU.uGaze.value = [Math.max(-0.03, Math.min(0.03, -(v.x * sp.u[0] + v.z * sp.u[2]) * 0.05)), 0]
    })
  }
  return { objs, update, state, force, plan, planned }
}
void TAU
