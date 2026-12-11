// Form 4, "Growth" (v2): the dark alley, one lamp. Glowing mycelium leaves the lamp's foot, runs along the path, finds
// every tree's root, climbs the trunks and branches into crowns (space colonization, so the canopy forms like a real
// one), and every tip blooms into a dot. A beat of hold, then everything draws back into the lamp, leaves rising as
// spores, and the loop starts again. The camera pushes in while it grows and drifts back while it recedes.
import { DoubleSide, Mesh, ShaderMaterial, BufferGeometry, Float32BufferAttribute, AdditiveBlending, MeshBasicMaterial, Points } from 'three'
import { mountForm, placeMeshes, lampFlicker, lampUniforms, GLSL_LIGHT, type Props } from './forms-common'
import { makeRand, TAU, smoothstep, type Place, type Blob } from './forms-place'

type V3 = [number, number, number]
interface Node { p: V3; parent: number; d: number; kids: number }

/** space colonization: nodes grow towards attractors until every attractor is reached or nothing grows */
function colonize(nodes: Node[], start: number, attractors: V3[], o: { infl: number; kill: number; step: number; flat?: (p: V3) => V3; iters: number; wobble?: number; rand?: () => number }) {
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
      nodes.push({ p, parent: i, d: nodes[i].d + o.step, kids: 0 })
    }
    check(from)
  }
}

function buildNetwork(place: Place, P: Props) {
  const rand = makeRand(P.seed)
  const dens = P.veins, wob = { wobble: P.wobble, rand }
  const nodes: Node[] = []
  const lamp = place.lamps[0]
  const onGround = (p: V3): V3 => [p[0], place.groundY(p[0], p[2]) + 0.03, p[2]]
  // the visible stretch of the alley (camera z 1..5, looking ahead)
  const Z0 = 2, Z1 = 34
  const trees = place.trees.filter((t) => t.z > Z0 && t.z < Z1 && place.pathD(t.x, t.z) < 6)
  const bushes = place.bushes.filter((b) => b.cz > Z0 + 1.5 && b.cz < Z1)
  // ground: veins from the lamp's foot along the path to every tree and bush
  const crack = P.origin > 0.5
  const oz = crack ? 7 : lamp.z
  nodes.push({ p: onGround(crack ? [place.PX(oz) + 0.15, 0, oz] : [lamp.x, 0, lamp.z]), parent: -1, d: 0, kids: 0 })
  const ga: V3[] = []
  for (let i = 0; i < 520 * dens; i++) { const z = Z0 + rand() * (Z1 - Z0); ga.push(onGround([place.PX(z) + (rand() - 0.5) * 2.6, 0, z])) }
  for (let i = 0; i < 220 * dens; i++) { const z = Z0 + rand() * (Z1 - Z0), s = rand() < 0.5 ? -1 : 1; ga.push(onGround([place.PX(z) + s * (1.4 + rand() * 3), 0, z])) }
  for (const t of trees) for (let i = 0; i < 6; i++) { const a = rand() * TAU, r = 0.25 + rand() * 0.5; ga.push(onGround([t.x + Math.cos(a) * r, 0, t.z + Math.sin(a) * r])) }
  for (const b of bushes) for (let i = 0; i < 4; i++) ga.push(onGround([b.cx + (rand() - 0.5) * b.rx, 0, b.cz + (rand() - 0.5) * b.rz]))
  colonize(nodes, 0, ga, { infl: 2.2, kill: 0.32, step: 0.2, flat: onGround, iters: 400, ...wob })
  const nearest = (p: V3) => {
    let bi = 0, bd = Infinity
    for (let i = 0; i < nodes.length; i++) { const q = nodes[i].p, d = Math.hypot(p[0] - q[0], p[2] - q[2]); if (d < bd) { bd = d; bi = i } }
    return { i: bi, d: bd }
  }
  // a plant: a stem from the nearest ground vein up to the crown, then a crown by colonization
  const plant = (bx: number, bz: number, topY: number, lean: number, blob: Blob, nAttr: number, infl: number, step: number) => {
    const n = nearest([bx, 0, bz])
    let parent = n.i, d = nodes[n.i].d + n.d
    const H = topY
    for (let y = 0; y <= H; y += 0.16) {
      const p: V3 = [bx + lean * y + Math.sin(y * 3.1 + bx) * 0.02, y, bz + Math.cos(y * 2.7 + bz) * 0.02]
      nodes.push({ p, parent, d, kids: 0 }); parent = nodes.length - 1; d += 0.16
    }
    const at: V3[] = []
    for (let i = 0; i < nAttr; i++) {
      let ux = rand() * 2 - 1, uy = rand() * 2 - 1, uz = rand() * 2 - 1
      const l = Math.hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l
      const r = place.blobR(blob, ux, uy, uz) * Math.pow(rand(), 0.4)
      at.push([blob.cx + ux * blob.rx * r, blob.cy + uy * blob.ry * r, blob.cz + uz * blob.rz * r])
    }
    colonize(nodes, nodes.length - 1, at, { infl, kill: step * 2, step, iters: Math.round(22 / step), ...wob })
  }
  for (const t of trees) {
    const c = t.crown
    plant(t.x, t.z, c.cy - c.ry * 0.55, t.lean, c, Math.round(c.rx * c.ry * c.rz * 32 * P.crown), P.reach, P.seg)
  }
  for (const b of bushes) plant(b.cx, b.cz, 0.08, 0, b, Math.round(b.rx * b.ry * b.rz * 70 * P.crown), P.reach * 0.55, P.seg * 0.7)
  // the lamp itself: a few strands wind up the pole to the lantern
  if (!crack) for (let s = 0; s < 3; s++) {
    let parent = 0, d = 0, a = (s / 3) * TAU
    for (let y = 0.1; y <= lamp.h + 0.25; y += 0.12) {
      a += 0.32
      const r = y < 0.5 ? 0.18 : y > lamp.h - 0.25 ? 0.25 : 0.08
      nodes.push({ p: [lamp.x + Math.cos(a) * r, y, lamp.z + Math.sin(a) * r], parent, d, kids: 0 }); parent = nodes.length - 1; d += 0.12
    }
  }
  // pipe model: thickness from the number of tips each node carries
  const tips = new Float32Array(nodes.length)
  for (const n of nodes) if (n.parent >= 0) nodes[n.parent].kids++
  for (let i = nodes.length - 1; i >= 0; i--) { if (!nodes[i].kids) tips[i] += 1; if (nodes[i].parent >= 0) tips[nodes[i].parent] += tips[i] }
  const dMax = nodes.reduce((m, n) => Math.max(m, n.d), 1)
  return { nodes, tips, dMax }
}

function geometries(place: Place, P: Props) {
  const rand = makeRand(31)
  const { nodes, tips, dMax } = buildNetwork(place, P)
  // ribbons: 4 vertices per segment, widened in screen space in the vertex shader
  const pa: number[] = [], pb: number[] = [], side: number[] = [], end: number[] = [], g: number[] = [], w: number[] = [], col: number[] = [], idx: number[] = []
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]
    if (n.parent < 0) continue
    // one-node side twigs on the ground read as hairs, not veins
    if (!n.kids && n.p[1] < 0.12 && nodes[n.parent].kids > 1) continue
    const a = nodes[n.parent].p, b = n.p
    const stem = b[1] > 0.12 && Math.abs(b[0] - a[0]) + Math.abs(b[2] - a[2]) < 0.06
    const width = Math.min(8, 0.7 + Math.pow(tips[i], 0.42) * 0.6) * (stem ? 1.5 : 1)
    // one palette: warm gold at the roots turning to teal in the crowns
    const h = smoothstep(0.1, 3.2, b[1])
    const c = [1.0 + (0.45 - 1.0) * h, 0.82 + (1.0 - 0.82) * h, 0.5 + (0.85 - 0.5) * h]
    const base = pa.length / 3
    for (const [e, s] of [[0, -1], [0, 1], [1, -1], [1, 1]]) {
      pa.push(...a); pb.push(...b); side.push(s); end.push(e)
      g.push(nodes[n.parent].d / dMax, n.d / dMax); w.push(width); col.push(...c)
    }
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2)
  }
  const ribbons = new BufferGeometry()
  ribbons.setAttribute('position', new Float32BufferAttribute(pa, 3))
  ribbons.setAttribute('pb', new Float32BufferAttribute(pb, 3))
  ribbons.setAttribute('side', new Float32BufferAttribute(side, 1))
  ribbons.setAttribute('endp', new Float32BufferAttribute(end, 1))
  ribbons.setAttribute('g2', new Float32BufferAttribute(g, 2))
  ribbons.setAttribute('width', new Float32BufferAttribute(w, 1))
  ribbons.setAttribute('color', new Float32BufferAttribute(col, 3))
  ribbons.setIndex(idx)
  // blooms: a small cluster of glowing dots on every tip above the ground
  const lp: number[] = [], lg: number[] = [], lr: number[] = [], lc: number[] = []
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]
    if (n.kids || n.p[1] < 0.3) continue
    for (let k = 0; k < 9; k++) {
      lp.push(n.p[0] + (rand() - 0.5) * 0.5, n.p[1] + (rand() - 0.5) * 0.4, n.p[2] + (rand() - 0.5) * 0.5)
      lg.push(n.d / dMax + rand() * 0.02); lr.push(rand())
      lc.push(...(rand() < 0.6 ? [0.42, 1, 0.62] : [0.62, 1, 0.9]))
    }
  }
  const leaves = new BufferGeometry()
  leaves.setAttribute('position', new Float32BufferAttribute(lp, 3))
  leaves.setAttribute('g', new Float32BufferAttribute(lg, 1))
  leaves.setAttribute('rnd', new Float32BufferAttribute(lr, 1))
  leaves.setAttribute('color', new Float32BufferAttribute(lc, 3))
  return { ribbons, leaves, segments: idx.length / 6, tips: lr.length }
}

const RIB_VERT = /* glsl */ `
attribute vec3 pb; attribute float side; attribute float endp; attribute vec2 g2; attribute float width; attribute vec3 color;
uniform float uFront; uniform float uRetract; uniform vec2 uRes; uniform float uPx; uniform float uThick;
varying vec3 vC; varying float vSide; varying float vTip; varying vec3 vL; varying float vD;
void main() {
  // the segment is shown up to the growth front (and, while receding, only below the retreating front)
  float f = min(uFront, uRetract);
  float t = clamp((f - g2.x) / max(g2.y - g2.x, 1e-5), 0.0, 1.0);
  vec3 b = mix(position, pb, t);
  vec3 p = mix(position, b, endp);
  vec4 ca = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vec4 cb = projectionMatrix * modelViewMatrix * vec4(pb, 1.0);
  vec4 cp = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  vec2 dir = normalize((cb.xy / max(cb.w, 1e-3) - ca.xy / max(ca.w, 1e-3)) * uRes + 1e-6);
  vec2 n = vec2(-dir.y, dir.x);
  float wpx = width * uPx * clamp(13.0 / max(cp.w, 0.5), 0.45, 1.7) * 1.2 * uThick;
  cp.xy += n * side * wpx * 2.0 / uRes * cp.w;
  gl_Position = t <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : cp;
  vC = color; vSide = side; vL = p; vD = cp.w;
  vTip = exp(-max(f - g2.y, 0.0) * 60.0) * step(f, 1.0);
}`
const RIB_FRAG = /* glsl */ `
${GLSL_LIGHT}
uniform float uDim; uniform float uGlowK;
varying vec3 vC; varying float vSide; varying float vTip; varying vec3 vL; varying float vD;
void main() {
  float s = abs(vSide);
  float core = 1.0 - smoothstep(0.0, 0.45, s);
  float glow = (1.0 - s) * (1.0 - s);
  float k = (0.9 + lampLight(vL) * 0.5) * uLight * uDim;
  vec3 col = vC * (core * 1.1 + glow * 0.45 * uGlowK) * k + vec3(1.0, 0.97, 0.85) * vTip * core * 2.2;
  gl_FragColor = vec4(col * fogF(vD), 1.0);
}`
const LEAF_VERT = /* glsl */ `
attribute float g; attribute float rnd; attribute vec3 color;
uniform float uFront; uniform float uRetract; uniform float uPx; uniform float uBloom;
varying vec3 vC; varying float vA; varying float vD;
void main() {
  float bloom = smoothstep(g, g + 0.035, uFront);
  // when the retreating front passes a leaf, it lets go and rises as a spore
  float lift = clamp((g - uRetract) / 0.22, 0.0, 1.0);
  vec3 p = position + vec3(sin(rnd * 40.0) * 0.6, 1.0 + rnd * 1.5, cos(rnd * 31.0) * 0.6) * lift * 1.4;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vD = -mv.z;
  vA = bloom * (1.0 - lift);
  vC = color;
  gl_PointSize = vA <= 0.001 || uBloom <= 0.0 ? 0.0 : uBloom * clamp((0.06 + rnd * 0.05) * 1200.0 * uPx / vD, 2.5, 18.0 * uPx) * (0.6 + 0.4 * bloom);
  gl_Position = projectionMatrix * mv;
}`
const LEAF_FRAG = /* glsl */ `
uniform float uLight; uniform float uDim;
varying vec3 vC; varying float vA; varying float vD;
float fogF(float d) { return exp(-d * 0.055) * smoothstep(34.0, 18.0, d); }
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float r = dot(q, q) * 4.0;
  if (r > 1.0) discard;
  float a = exp(-r * 4.5) * vA;
  gl_FragColor = vec4(vC * a * 1.1 * uLight * uDim * fogF(vD), 1.0);
}`
const GROUND_FRAG = /* glsl */ `
${GLSL_LIGHT}
uniform float uGlow;
varying vec3 vL; varying float vD; varying float vPath;
void main() {
  float lit = lampLight(vL);
  vec3 c = (vPath < 1.2 ? vec3(0.5, 0.45, 0.38) : vec3(0.22, 0.28, 0.2)) * (lit * 0.26 + 0.05);
  c += vec3(0.16, 0.2, 0.14) * uGlow * 0.45 * (vPath < 1.2 ? 1.0 : 0.6);
  gl_FragColor = vec4(c * fogF(vD) * uLight, 1.0);
}`
const GROUND_VERT = /* glsl */ `
attribute float pathD;
varying vec3 vL; varying float vD; varying float vPath;
void main() { vL = position; vPath = pathD; vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }`

/** the story clock: grow, hold, recede, a breath of dark; `offset` puts the first strands on screen at frame 0 */
export function storyAt(phase: number) {
  const clock = (phase + 0.13) % 1
  const front = Math.pow(Math.min(1, clock / 0.6), 1.2) * 1.03
  const recede = smoothstep(0.71, 0.9, clock)
  const retract = 1.03 - recede * 1.06
  const cam = clock < 0.72 ? smoothstep(0, 0.72, clock) : 1 - smoothstep(0.72, 1, clock)
  return { clock, front: clock > 0.93 ? 0 : front, retract, cam }
}

export function mountGrowth(canvas: HTMLCanvasElement, getProps: () => Props, opts: { capture?: boolean } = {}) {
  return mountForm(canvas, getProps, opts, (st) => {
    const place = st.place
    const m = placeMeshes(place)
    const lu = lampUniforms(place)
    const ground = new ShaderMaterial({ vertexShader: GROUND_VERT, fragmentShader: GROUND_FRAG, uniforms: { ...lu, uGlow: { value: 0 } } })
    st.scene.add(new Mesh(m.ground, ground))
    st.scene.add(new Mesh(m.iron, new MeshBasicMaterial({ color: 0x2b2622 })))
    const glass = new MeshBasicMaterial({ color: 0xffc87a })
    st.scene.add(new Mesh(m.glass, glass))
    const geo = geometries(place, getProps())
    ;(window as unknown as { __growthStats: unknown }).__growthStats = { segments: geo.segments, tips: geo.tips }
    const common = { ...lu, uFront: { value: 0 }, uRetract: { value: 1 }, uPx: { value: 1 }, uRes: { value: [540, 960] }, uDim: { value: 1 }, uThick: { value: 1 }, uGlowK: { value: 1 }, uBloom: { value: 1 } }
    const rib = new ShaderMaterial({ side: DoubleSide, vertexShader: RIB_VERT, fragmentShader: RIB_FRAG, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending, uniforms: common })
    const leaf = new ShaderMaterial({ vertexShader: LEAF_VERT, fragmentShader: LEAF_FRAG, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending, uniforms: common })
    // a soft halo around the lanterns, so the source reads from the first frame
    const halo = new BufferGeometry()
    halo.setAttribute('position', new Float32BufferAttribute(place.lamps.flatMap((q) => [q.x, q.h + 0.02, q.z]), 3))
    const haloMat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uFlick: lu.uFlick, uPx: common.uPx },
      vertexShader: 'uniform float uPx; varying float vD; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; gl_PointSize = min(900.0, 2600.0 * uPx / vD); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float uFlick; varying float vD; void main(){ vec2 q = gl_PointCoord - 0.5; float r = length(q) * 2.0; if (r > 1.0) discard; float a = (exp(-r * 6.0) * 0.55 + exp(-r * 2.2) * 0.12) * (1.0 - r) * (1.0 - r); gl_FragColor = vec4(vec3(1.0, 0.75, 0.45) * a * uFlick * exp(-vD * 0.04), 1.0); }',
    })
    const hp = new Points(halo, haloMat); hp.frustumCulled = false; st.scene.add(hp)
    const r = new Mesh(geo.ribbons, rib); r.frustumCulled = false; st.scene.add(r)
    const l = new Points(geo.leaves, leaf); l.frustumCulled = false; st.scene.add(l)
    return (phase, p) => {
      const s = storyAt(phase)
      // the lamp flares when the growth leaves it and when everything returns into it
      const flare = 1 + 0.9 * Math.exp(-Math.pow((s.clock - 0.02) / 0.04, 2)) + 0.9 * Math.exp(-Math.pow((s.clock - 0.9) / 0.03, 2))
      const f = lampFlicker(phase) * flare
      common.uFlick.value = f
      common.uLight.value = p.light
      common.uFront.value = s.front
      common.uRetract.value = s.retract
      common.uThick.value = p.thick
      common.uGlowK.value = p.glow
      common.uBloom.value = p.bloom
      const H = st.renderer.domElement.height
      common.uPx.value = H / 960
      common.uRes.value = [st.renderer.domElement.width, H]
      ground.uniforms.uGlow.value = Math.min(s.front, Math.max(0, s.retract))
      glass.color.setRGB(Math.min(1, f), Math.min(1, 0.78 * f), Math.min(1, 0.48 * f))
      // camera: from 1 m to 5 m along the path while it grows, back while it recedes; tilts up as the canopy forms
      const z = 0.6 + p.push * s.cam
      st.camera.position.set(place.PX(z) + 0.35, 1.45 + 0.15 * s.cam, z)
      st.camera.lookAt(place.PX(z + 8) + 0.75, 1.55 + 0.9 * s.cam, z + 8)
    }
  })
}
