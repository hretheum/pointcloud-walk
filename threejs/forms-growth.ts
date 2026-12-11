// Form 4, "Growth" (v2): the dark alley, one lamp. Glowing mycelium leaves the lamp's foot, runs along the path, finds
// every tree's root, climbs the trunks and branches into crowns (space colonization, so the canopy forms like a real
// one), and every tip blooms into a dot. A beat of hold, then everything draws back into the lamp, leaves rising as
// spores, and the loop starts again. The camera pushes in while it grows and drifts back while it recedes.
import { DoubleSide, Mesh, ShaderMaterial, BufferGeometry, Float32BufferAttribute, AdditiveBlending, MeshBasicMaterial, Points, InstancedBufferGeometry, InstancedBufferAttribute, Matrix4, PlaneGeometry } from 'three'
import { mountForm, placeMeshes, lampFlicker, lampUniforms, GLSL_LIGHT, type Props } from './forms-common'
import { addFlora } from './forms-flora'
import { makeRand, TAU, smoothstep, vnoise, type Place, type Blob } from './forms-place'

type V3 = [number, number, number]
const norm3 = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l] }
interface Node { p: V3; parent: number; d: number; kids: number; blob?: Blob; under?: boolean; sp?: string }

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
  const stemBase: { i: number; x: number; z: number; big: boolean }[] = []
  const plant = (bx: number, bz: number, topY: number, lean: number, blob: Blob, nAttr: number, infl: number, step: number,
    o: { sp?: string; attr?: V3[]; wobble?: number; fromFrac?: number } = {}) => {
    const n = nearest([bx, 0, bz])
    let parent = n.i, d = nodes[n.i].d + n.d
    stemBase.push({ i: nodes.length, x: bx, z: bz, big: nAttr > 60 })
    const H = topY, stem0 = nodes.length
    for (let y = 0; y <= H; y += 0.16) {
      const p: V3 = [bx + lean * y + Math.sin(y * 3.1 + bx) * 0.02, y, bz + Math.cos(y * 2.7 + bz) * 0.02]
      nodes.push({ p, parent, d, kids: 0 }); parent = nodes.length - 1; d += 0.16
    }
    let at = o.attr
    if (!at) {
      at = []
      for (let i = 0; i < nAttr; i++) {
        let ux = rand() * 2 - 1, uy = rand() * 2 - 1, uz = rand() * 2 - 1
        const l = Math.hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l
        const r = place.blobR(blob, ux, uy, uz) * Math.pow(rand(), 0.4)
        at.push([blob.cx + ux * blob.rx * r, blob.cy + uy * blob.ry * r, blob.cz + uz * blob.rz * r])
      }
    }
    // branches may leave the stem lower down (oak limbs, conifer tiers), not only from its top
    const from = o.fromFrac !== undefined ? stem0 + Math.floor((nodes.length - 1 - stem0) * o.fromFrac) : nodes.length - 1
    const crownFrom = nodes.length
    colonize(nodes, from, at, { infl, kill: step * 2, step, iters: Math.round(26 / step), wobble: o.wobble ?? P.wobble, rand })
    for (let i = crownFrom; i < nodes.length; i++) { nodes[i].blob = blob; nodes[i].sp = o.sp }
  }
  // tree species: each has its own shape grammar (crown envelope, where limbs leave the stem, how gnarled they are)
  const treeSp = new Map<number, string>()
  trees.forEach((t, ti) => {
    const c = t.crown
    const far = 1 + Math.max(0, t.z - 8) / 12
    const nA = Math.round(c.rx * c.ry * c.rz * 40 * P.crown * far)
    const r = rand(), pick = rand()
    const sp = r < P.species * 0.7 ? (pick < 0.36 ? 'birch' : pick < 0.68 ? 'oak' : 'conifer') : 'lime'
    treeSp.set(place.trees.indexOf(t), sp)
    if (sp === 'birch') {
      const bl = { ...c, rx: c.rx * 0.62, rz: c.rz * 0.62, ry: c.ry * 1.35, cy: c.cy + c.ry * 0.25, cx: t.x + t.lean * (c.cy + c.ry * 0.25) }
      plant(t.x, t.z, c.cy + c.ry * 0.6, t.lean * 0.6, bl, Math.round(nA * 0.7), P.reach * 0.8, P.seg * 0.85, { sp, fromFrac: 0.55, wobble: P.wobble * 0.6 })
    } else if (sp === 'oak') {
      const bl = { ...c, rx: c.rx * 1.22, rz: c.rz * 1.2, ry: c.ry * 0.85, cy: c.cy - c.ry * 0.1 }
      plant(t.x, t.z, c.cy - c.ry * 0.7, t.lean * 0.5, bl, Math.round(nA * 0.9), P.reach * 1.35, P.seg * 1.25, { sp, fromFrac: 0.6, wobble: Math.max(0.6, P.wobble * 4) })
    } else if (sp === 'conifer') {
      const base = 0.9, top = c.cy + c.ry * 1.2, R = Math.max(c.rx, c.rz) * 0.95, nT = 6 + Math.floor(rand() * 3)
      const at: V3[] = []
      for (let k = 0; k < nT; k++) {
        const yk = base + (top - base) * (k / nT), Rk = R * (1 - k / nT) * (0.85 + rand() * 0.3)
        for (let i = 0; i < Math.round(Rk * Rk * 26 * P.crown * far); i++) {
          const a = rand() * TAU, rr = Math.sqrt(rand()) * Rk
          at.push([t.x + Math.cos(a) * rr, yk - 0.22 * (rr / Math.max(Rk, 0.1)) + (rand() - 0.5) * 0.08, t.z + Math.sin(a) * rr])
        }
      }
      const bl = { ...c, cx: t.x, cy: (base + top) / 2, rx: R, rz: R, ry: (top - base) / 2 }
      plant(t.x, t.z, top, 0, bl, at.length, 0.75, P.seg * 0.8, { sp, attr: at, fromFrac: 0.25, wobble: Math.max(0.3, P.wobble * 2) })
    } else {
      plant(t.x, t.z, c.cy - c.ry * 0.55, t.lean, c, nA, P.reach, P.seg, { sp })
    }
  })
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
  // smooth the polyline kinks: each node moves towards the mean of its parent and its children
  const kidsOf: number[][] = nodes.map(() => [])
  nodes.forEach((n, i) => { if (n.parent >= 0) kidsOf[n.parent].push(i) })
  for (let it = 0; it < 3; it++) {
    const next = nodes.map((n) => n.p.slice() as V3)
    for (let i = 1; i < nodes.length; i++) {
      const n = nodes[i]
      if (n.parent < 0) continue
      const q = nodes[n.parent].p, k = kidsOf[i]
      if (k.length !== 1) continue
      const c = nodes[k[0]].p
      for (let a = 0; a < 3; a++) next[i][a] = n.p[a] * 0.5 + (q[a] + c[a]) * 0.25
      if (n.p[1] < 0.12) next[i] = onGround(next[i])
    }
    nodes.forEach((n, i) => { n.p = next[i] })
  }
  // a slow organic wobble along every vein
  for (let i = 1; i < nodes.length; i++) {
    const n = nodes[i], q = n.p, f = 1.7
    const w = 0.035
    let p: V3 = [q[0] + (vnoise(q[0] * f, q[1] * f, q[2] * f) - 0.5) * w * 2, q[1] + (vnoise(q[0] * f + 9, q[1] * f, q[2] * f) - 0.5) * w * 2, q[2] + (vnoise(q[0] * f, q[1] * f + 7, q[2] * f) - 0.5) * w * 2]
    if (q[1] < 0.12) p = onGround(p)
    n.p = p
  }
  // underground: root systems under every plant, then a deep net from the source that reaches the root tips
  // (a mycorrhizal web); denser and cooler than the surface
  if (P.under > 0) {
    const below = (lo: number, hi: number) => (p: V3): V3 => { const g = place.groundY(p[0], p[2]); return [p[0], Math.min(g - lo, Math.max(g - hi, p[1])), p[2]] }
    const rootTips: V3[] = []
    for (const sb of stemBase) {
      const gy = place.groundY(sb.x, sb.z), R = sb.big ? 1.5 : 0.6, D = sb.big ? 0.8 : 0.35
      const at: V3[] = []
      for (let i = 0; i < (sb.big ? 70 : 20) * P.under; i++) {
        const a = rand() * TAU, r = Math.sqrt(rand()) * R
        at.push([sb.x + Math.cos(a) * r, gy - 0.06 - Math.pow(rand(), 1.4) * D * (1 - 0.5 * r / R), sb.z + Math.sin(a) * r])
      }
      const from = nodes.length
      colonize(nodes, sb.i, at, { infl: 0.7, kill: 0.14, step: 0.07, flat: below(0.04, 1.3), iters: 120, wobble: 0.4, rand })
      for (let i = from; i < nodes.length; i++) { nodes[i].under = true; if ((i - from) % 5 === 4) rootTips.push(nodes[i].p) }
    }
    const o = nodes[0].p, r0 = nodes.length
    nodes.push({ p: [o[0], place.groundY(o[0], o[2]) - 0.12, o[2]], parent: 0, d: 0.12, kids: 0, under: true })
    const at: V3[] = [...rootTips]
    for (let i = 0; i < 900 * P.under; i++) {
      const z = 1.5 + rand() * 30, x = place.PX(z) + (rand() - 0.5) * 9
      at.push([x, place.groundY(x, z) - 0.12 - Math.pow(rand(), 0.8) * 0.85, z])
    }
    colonize(nodes, r0, at, { infl: 1.3, kill: 0.2, step: 0.1, flat: below(0.08, 1.1), iters: 600, wobble: 0.5, rand })
    for (let i = r0; i < nodes.length; i++) nodes[i].under = true
  }
  // pipe model: thickness from the number of tips each node carries
  const tips = new Float32Array(nodes.length)
  for (const n of nodes) if (n.parent >= 0) nodes[n.parent].kids++
  for (let i = nodes.length - 1; i >= 0; i--) { if (!nodes[i].kids) tips[i] += 1; if (nodes[i].parent >= 0) tips[nodes[i].parent] += tips[i] }
  const dMax = nodes.reduce((m, n) => Math.max(m, n.d), 1)
  return { nodes, tips, dMax, onGround, origin: nodes[0].p, treeSp }
}

/**
 * The whole drawing as strand segments: the smoothed veins of the network, then fine hyphae at up to three levels that
 * leave the veins, curl with noise, fork, fuse into loops where they meet another strand (anastomosis) and end in a
 * budding fork; spores are the dots at the tips. Width tapers along every strand.
 */
function strands(place: Place, P: Props) {
  const rand = makeRand(P.seed * 7 + 1)
  const net = buildNetwork(place, P)
  const { nodes, tips, dMax, onGround, origin, treeSp } = net
  const A: number[] = [], B: number[] = [], G: number[] = [], W: number[] = [], K: number[] = [], S: number[] = []
  const seg = (a: V3, b: V3, d0: number, d1: number, w0: number, w1: number, kind: number, s0 = 0, s1 = 0) => {
    A.push(a[0], a[1], a[2]); B.push(b[0], b[1], b[2]); G.push(d0, d1); W.push(w0, w1); K.push(kind); S.push(s0, s1)
  }
  const sp: number[] = [], sg: number[] = [], sr: number[] = [], ssw: number[] = [], sdr: number[] = []
  const spore = (p: V3, d: number, jitter: number, sway = 0, drift = 0) => { sp.push(p[0] + (rand() - 0.5) * jitter, p[1] + (rand() - 0.5) * jitter, p[2] + (rand() - 0.5) * jitter); sg.push(d); sr.push(rand()); ssw.push(sway); sdr.push(drift) }
  // spatial hash of everything drawn so far, for fusing strands
  const CELL = 0.07
  const hash = new Map<string, { p: V3; d: number; id: number }[]>()
  const hkey = (p: V3) => Math.floor(p[0] / CELL) + ',' + Math.floor(p[1] / CELL) + ',' + Math.floor(p[2] / CELL)
  const hadd = (p: V3, d: number, id: number) => { const k = hkey(p); let l = hash.get(k); if (!l) hash.set(k, (l = [])); l.push({ p, d, id }) }
  const near = (p: V3, r: number, id: number) => {
    const cx = Math.floor(p[0] / CELL), cy = Math.floor(p[1] / CELL), cz = Math.floor(p[2] / CELL)
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      const l = hash.get(cx + x + ',' + (cy + y) + ',' + (cz + z))
      if (!l) continue
      for (const e of l) if (e.id !== id && Math.hypot(e.p[0] - p[0], e.p[1] - p[1], e.p[2] - p[2]) < r) return e
    }
    return null
  }
  // veins as braided cords: each vein is a bundle of thin strands twisting around the centre line; the number of
  // strands follows the pipe model, so hierarchy comes from density and brightness, not from a thick line
  const nk = (i: number) => Math.max(1, Math.min(i < 0 ? 1 : 10, Math.round(0.6 + Math.pow(tips[i], 0.5) * 0.55)))
  const basis: [V3, V3][] = nodes.map((n, i) => {
    const q = n.parent >= 0 ? nodes[n.parent].p : [n.p[0], n.p[1], n.p[2] - 0.1]
    let dx = n.p[0] - q[0], dy = n.p[1] - q[1], dz = n.p[2] - q[2]
    const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l
    // u = dir x up (or dir x X when vertical), v = dir x u
    let ux = -dz, uy = 0, uz = dx
    if (Math.hypot(ux, uz) < 0.3) { ux = 0; uy = dz; uz = -dy }
    const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul
    return [[ux, uy, uz], [dy * uz - dz * uy, dz * ux - dx * uz, dx * uy - dy * ux]]
  })
  const strandAt = (i: number, k: number, total: number): V3 => {
    const n = nodes[i], [u, v] = basis[i]
    const R = (0.008 + 0.016 * Math.sqrt(total)) * Math.sqrt((k + 0.5) / total) * (0.8 + 0.4 * vnoise(n.d * 0.7 + k * 3.1, k, 0))
    const ang = n.d * (2.2 + (k % 3) * 0.9) * (k % 2 ? 1 : -1) + k * 2.399 + vnoise(n.p[0] * 2 + k, n.p[1] * 2, n.p[2] * 2) * 2
    const ground = n.p[1] < 0.12
    const c = Math.cos(ang) * R, s2 = Math.sin(ang) * R * (ground ? 0.35 : 1)
    return [n.p[0] + u[0] * c + v[0] * s2, n.p[1] + u[1] * c + v[1] * s2 + (ground ? Math.abs(s2) : 0), n.p[2] + u[2] * c + v[2] * s2]
  }
  for (let i = 1; i < nodes.length; i++) {
    const n = nodes[i]
    if (n.parent < 0) continue
    const tc = nk(i), tp = nk(n.parent)
    for (let k = 0; k < tc; k++) {
      const w = 0.55 + 0.25 * (k % 2)
      seg(strandAt(n.parent, k, tp), strandAt(i, k, tc), nodes[n.parent].d, n.d, w, w * (tips[i] < 2 ? 0.6 : 1), n.under ? 10 : n.blob ? (n.blob.kind === 'bush' ? 30 : 40) : 0)
    }
    hadd(n.p, n.d, -1)
  }
  // hyphae
  let sid = 0
  const STEP = 0.035 + 0.03 * P.fine * 0.5
  const curl = P.curl
  const hypha = (start: V3, dir: V3, d: number, len: number, w: number, level: number, surf: (p: V3) => V3, kb = 0) => {
    const id = sid++
    let p = start, [dx, dy, dz] = dir
    const n0 = rand() * 100
    const steps = Math.max(2, Math.round(len / STEP))
    for (let i = 0; i < steps; i++) {
      const t = i / steps
      // curvature: a smooth noise field plus a little jitter, so the strand curls instead of zigzagging
      const nx = vnoise(p[0] * 3 + n0, p[1] * 3, p[2] * 3) - 0.5, ny = vnoise(p[0] * 3, p[1] * 3 + n0, p[2] * 3) - 0.5, nz = vnoise(p[0] * 3, p[1] * 3, p[2] * 3 + n0) - 0.5
      dx += nx * curl + (rand() - 0.5) * 0.15; dy += ny * curl * 0.7 + (rand() - 0.5) * 0.1; dz += nz * curl + (rand() - 0.5) * 0.15
      const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l
      const q = surf([p[0] + dx * STEP, p[1] + dy * STEP, p[2] + dz * STEP])
      const w0 = w * (1 - t * 0.75), w1 = w * (1 - (t + 1 / steps) * 0.75)
      seg(p, q, d, d + STEP, w0, w1, kb + level)
      d += STEP; p = q
      if (i > 3 && i % 2 === 0) {
        const e = near(p, P.fuse, id)
        if (e) { seg(p, e.p, d, d + STEP, w1, w1, kb + level); return } // anastomosis: fuse and stop
        hadd(p, d, id)
      }
      if (level < 3 && rand() < 0.07 * (1 - t)) {
        const a = (rand() < 0.5 ? -1 : 1) * (0.45 + rand() * 0.6), ca = Math.cos(a), sa = Math.sin(a)
        hypha(p, [dx * ca - dz * sa, dy + (rand() - 0.5) * 0.4, dx * sa + dz * ca], d, (len - t * len) * (0.4 + rand() * 0.4), w1 * 0.75, level + 1, surf, kb)
      }
    }
    // the tip buds: a tiny fork and a spore
    for (const s of [-1, 1]) {
      const a = s * 0.5, ca = Math.cos(a), sa = Math.sin(a)
      const q = surf([p[0] + (dx * ca - dz * sa) * STEP * 0.8, p[1] + dy * STEP * 0.8, p[2] + (dx * sa + dz * ca) * STEP * 0.8])
      seg(p, q, d, d + STEP, w * 0.2, w * 0.1, kb + level)
    }
    spore(p, d + STEP, 0.02)
  }
  // a tiny fruiting body in fine lines: a curved stipe of three threads, a domed cap of rings, gills under it
  const mushroom = (p: V3, d: number, sz: number) => {
    const h = sz * (1 + rand() * 0.8), lean = (rand() - 0.5) * 0.3, la = rand() * TAU
    const top: V3 = [p[0] + Math.cos(la) * lean * h, p[1] + h, p[2] + Math.sin(la) * lean * h]
    const g0 = d + 0.15, g1 = g0 + 0.5
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU, r = sz * 0.12
      let prev: V3 = [p[0] + Math.cos(a) * r * 1.3, p[1], p[2] + Math.sin(a) * r * 1.3]
      for (let i = 1; i <= 6; i++) {
        const t = i / 6, q: V3 = [p[0] + (top[0] - p[0]) * t + Math.cos(a) * r, p[1] + h * t, p[2] + (top[2] - p[2]) * t + Math.sin(a) * r]
        seg(prev, q, g0 + (i - 1) / 6 * 0.25, g0 + i / 6 * 0.25, 0.45, 0.4, 1); prev = q
      }
    }
    const R = sz * (0.7 + rand() * 0.4)
    for (const [yy, rr] of [[0, 1], [0.18, 0.9], [0.34, 0.68], [0.45, 0.38]]) for (let i = 0; i < 16; i++) {
      const a0 = (i / 16) * TAU, a1 = ((i + 1) / 16) * TAU
      seg([top[0] + Math.cos(a0) * R * rr, top[1] + yy * R, top[2] + Math.sin(a0) * R * rr], [top[0] + Math.cos(a1) * R * rr, top[1] + yy * R, top[2] + Math.sin(a1) * R * rr], g0 + 0.25, g1, 0.45, 0.45, 1)
    }
    for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; seg([top[0] + Math.cos(a) * R * 0.15, top[1] - 0.003, top[2] + Math.sin(a) * R * 0.15], [top[0] + Math.cos(a) * R * 0.97, top[1] - 0.002, top[2] + Math.sin(a) * R * 0.97], g0 + 0.3, g1, 0.3, 0.25, 3) }
    spore(top, g1, R * 0.8)
  }
  const primordium = (p: V3, d: number) => {
    const r = 0.006 + rand() * 0.008
    for (const [yy, rr] of [[0.004, 1], [r * 1.2, 0.8], [r * 2, 0.4]]) for (let i = 0; i < 8; i++) {
      const a0 = (i / 8) * TAU, a1 = ((i + 1) / 8) * TAU
      seg([p[0] + Math.cos(a0) * r * rr, p[1] + yy, p[2] + Math.sin(a0) * r * rr], [p[0] + Math.cos(a1) * r * rr, p[1] + yy, p[2] + Math.sin(a1) * r * rr], d + 0.1, d + 0.3, 0.4, 0.4, 2)
    }
  }
  const inBlob = (b: Blob) => (p: V3): V3 => {
    const ux = (p[0] - b.cx) / b.rx, uy = (p[1] - b.cy) / b.ry, uz = (p[2] - b.cz) / b.rz
    const l = Math.hypot(ux, uy, uz) || 1
    const R = place.blobR(b, ux / l, uy / l, uz / l) * 1.08
    if (l <= R) return p
    const k = R / l
    return [b.cx + ux * k * b.rx, b.cy + uy * k * b.ry, b.cz + uz * k * b.rz]
  }
  const free = (p: V3) => p
  const amt = P.detail
  for (let i = 1; i < nodes.length; i++) {
    const n = nodes[i], par = nodes[n.parent]
    if (!par) continue
    let tx = n.p[0] - par.p[0], ty = n.p[1] - par.p[1], tz = n.p[2] - par.p[2]
    const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl
    const side = rand() < 0.5 ? -1 : 1
    if (n.under) {
      if (rand() < 0.4 * amt) {
        const ub = (p: V3): V3 => { const g = place.groundY(p[0], p[2]); return [p[0], Math.min(g - 0.03, Math.max(g - 1.2, p[1])), p[2]] }
        hypha(n.p, [tx + (rand() - 0.5) * 1.5, (rand() - 0.5) * 0.8, tz + (rand() - 0.5) * 1.5], n.d, (0.2 + rand() * 0.6) * P.fine, 0.6, 1, ub, 10)
      }
    } else if (n.p[1] < 0.12) {
      // surface mat: fans of short fine hyphae radiating from the cords
      if (rand() < 0.3 * P.mat * amt) {
        const fan = 4 + Math.floor(rand() * 4), base = Math.atan2(tx * side, -tz * side)
        for (let f = 0; f < fan; f++) { const a = base + (f / (fan - 1) - 0.5) * 1.8; hypha(n.p, [Math.cos(a), 0, Math.sin(a)], n.d, (0.08 + rand() * 0.22) * P.fine, 0.5, 2, onGround) }
      }
      // fruiting bodies and primordia budding along the cords
      if (rand() < 0.018 * P.mat) mushroom([n.p[0] + (rand() - 0.5) * 0.06, n.p[1], n.p[2] + (rand() - 0.5) * 0.06], n.d, 0.035 + rand() * 0.055)
      else if (rand() < 0.02 * P.mat) primordium([n.p[0] + (rand() - 0.5) * 0.05, n.p[1], n.p[2] + (rand() - 0.5) * 0.05], n.d)
      // ground: dense near the source and near trunks, delicate lace further out
      const ds = Math.hypot(n.p[0] - origin[0], n.p[2] - origin[2])
      const pr = (0.12 + 0.55 * Math.exp(-ds / 5) + 0.25 * Math.min(1, tips[i] / 40)) * amt
      if (rand() < pr) hypha(n.p, [-tz * side + tx * 0.3, 0, tx * side + tz * 0.3], n.d, (0.25 + rand() * 0.9) * P.fine, 0.9, 1, onGround)
    } else if (n.blob && n.sp === 'conifer') {
      // conifer: every branch is a brush of short needles, so the tiers read as soft layered plates
      if (rand() < 0.95 * Math.max(0.5, amt)) for (let q = 0; q < 7; q++) {
        let nx = (rand() - 0.5), ny = -0.25 - rand() * 0.4, nz = (rand() - 0.5)
        const dot = nx * tx + ny * ty + nz * tz; nx -= tx * dot; ny -= ty * dot; nz -= tz * dot
        const l = Math.hypot(nx, ny, nz) || 1, L = 0.03 + rand() * 0.04
        const b0: V3 = [n.p[0] - tx * rand() * 0.06, n.p[1] - ty * rand() * 0.06, n.p[2] - tz * rand() * 0.06]
        seg(b0, [b0[0] + (nx / l + tx * 0.5) * L, b0[1] + (ny / l) * L, b0[2] + (nz / l + tz * 0.5) * L], n.d, n.d + 0.15, 0.4, 0.1, 43)
      }
    } else if (n.blob && n.sp === 'birch') {
      // birch: fine pendulous twigs hanging from the branches
      if (rand() < 0.7 * amt) hypha(n.p, [tx * 0.5 + (rand() - 0.5) * 0.6, -0.8, tz * 0.5 + (rand() - 0.5) * 0.6], n.d, (0.12 + rand() * 0.35) * P.fine, 0.5, 2, (q: V3): V3 => [q[0], Math.max(q[1], 0.6), q[2]], 40)
      if (rand() < 0.35 * amt) hypha(n.p, [tx + (rand() - 0.5), ty, tz + (rand() - 0.5)], n.d, (0.15 + rand() * 0.4) * P.fine, 0.6, 1, inBlob(n.blob), 40)
    } else if (n.blob) {
      if (rand() < 0.7 * amt) hypha(n.p, [tx + (rand() - 0.5), ty + (rand() - 0.3), tz + (rand() - 0.5)], n.d, (0.15 + rand() * 0.5) * P.fine, 0.7, 1, inBlob(n.blob), n.blob.kind === 'bush' ? 30 : 40)
    } else if (rand() < 0.3 * amt) {
      // trunk and pole: fine threads wrapping around
      hypha(n.p, [-tz * side, 0.4, tx * side], n.d, (0.1 + rand() * 0.25) * P.fine, 0.6, 2, free)
    }
  }
  // litter on the ground (stones, fallen leaves), always there, and threads wrapping around what the mat reaches
  const groundIdx: number[] = []
  const stones: { x: number; z: number; rx: number; rz: number; h: number; rot: number; gy: number }[] = []
  for (let i = 0; i < nodes.length; i++) if (!nodes[i].under && nodes[i].p[1] < 0.12) groundIdx.push(i)
  for (let n = 0; n < 320 * P.mat; n++) {
    const z = 1.5 + rand() * 22, x = place.PX(z) + (rand() - 0.5) * 2 * (place.pathHalf + rand() * 2.2)
    const gy = place.groundY(x, z), stone = rand() < 0.45
    const lit = (a: V3, b: V3) => seg(a, b, -1, -1, 0.4, 0.4, 7)
    let best = groundIdx[0], bd = Infinity
    for (const i of groundIdx) { const q = nodes[i].p, dd = (q[0] - x) ** 2 + (q[2] - z) ** 2; if (dd < bd) { bd = dd; best = i } }
    const dReach = nodes[best].d + Math.sqrt(bd)
    if (stone) {
      const rx = 0.03 + rand() * 0.06, rz = rx * (0.6 + rand() * 0.5), h = rx * (0.4 + rand() * 0.4), rot = rand() * TAU
      stones.push({ x, z, rx, rz, h, rot, gy })
      for (const [yy, kk] of [[0.005, 1], [h * 0.6, 0.8], [h, 0.35]]) for (let i = 0; i < 14; i++) {
        const a0 = (i / 14) * TAU, a1 = ((i + 1) / 14) * TAU
        const P0 = (a: number): V3 => { const ex = Math.cos(a) * rx * kk, ez = Math.sin(a) * rz * kk; return [x + ex * Math.cos(rot) - ez * Math.sin(rot), gy + yy, z + ex * Math.sin(rot) + ez * Math.cos(rot)] }
        lit(P0(a0), P0(a1))
      }
      // the mat wraps it: a few threads coil over the stone once the growth arrives
      if (Math.sqrt(bd) < 0.8 && rand() < 0.7) for (let w = 0; w < 3; w++) {
        let prev: V3 | null = null
        const a0 = rand() * TAU, turns = 1 + rand()
        for (let i = 0; i <= 20; i++) {
          const t = i / 20, a = a0 + t * turns * TAU, kk = 1.05 - 0.6 * Math.sin(t * Math.PI)
          const ex = Math.cos(a) * rx * kk, ez = Math.sin(a) * rz * kk
          const q: V3 = [x + ex * Math.cos(rot) - ez * Math.sin(rot), gy + 0.005 + Math.sin(t * Math.PI) * h * 0.9, z + ex * Math.sin(rot) + ez * Math.cos(rot)]
          if (prev) seg(prev, q, dReach + t * 0.2, dReach + (t + 0.05) * 0.2, 0.45, 0.35, 2)
          prev = q
        }
      }
    } else {
      // a fallen leaf: outline, midrib and veins, lying on the ground
      const L = 0.06 + rand() * 0.08, W = L * (0.3 + rand() * 0.2), rot = rand() * TAU
      const at = (u: number, v: number): V3 => { const ex = u * L, ez = v * W; return [x + ex * Math.cos(rot) - ez * Math.sin(rot), gy + 0.006, z + ex * Math.sin(rot) + ez * Math.cos(rot)] }
      for (const sgn of [-1, 1]) for (let i = 0; i < 10; i++) { const u0 = i / 10 - 0.5, u1 = (i + 1) / 10 - 0.5; lit(at(u0, sgn * Math.sin((u0 + 0.5) * Math.PI) * 0.5), at(u1, sgn * Math.sin((u1 + 0.5) * Math.PI) * 0.5)) }
      lit(at(-0.6, 0), at(0.5, 0))
      for (let i = 1; i < 5; i++) { const u = i / 5 - 0.5; for (const sgn of [-1, 1]) lit(at(u, 0), at(u + 0.12, sgn * 0.35 * Math.sin((u + 0.5) * Math.PI))) }
      if (Math.sqrt(bd) < 0.8 && rand() < 0.6) for (let w = 0; w < 4; w++) { const u = rand() - 0.5; seg(at(u, -0.6), at(u + (rand() - 0.5) * 0.2, 0.6), dReach, dReach + 0.1, 0.4, 0.3, 2) }
    }
  }
  // the lamp base: fine threads spiral up the bell from the source
  if (P.origin < 0.5) {
    const lp = place.lamps[0]
    for (let w = 0; w < 10; w++) {
      let prev: V3 | null = null
      const a0 = rand() * TAU, dir = rand() < 0.5 ? -1 : 1
      for (let i = 0; i <= 40; i++) {
        const t = i / 40, y = 0.02 + t * (0.4 + rand() * 0.02), r = 0.185 - 0.13 * smoothstep(0, 0.5, y) + 0.004
        const a = a0 + dir * t * (2 + w * 0.2) * TAU
        const q: V3 = [lp.x + Math.cos(a) * r, y, lp.z + Math.sin(a) * r]
        if (prev) seg(prev, q, 0.1 + t * 1.2, 0.1 + (t + 0.025) * 1.2, 0.45, 0.3, 2)
        prev = q
      }
    }
  }
  // the undergrowth: many species, each with its own shape grammar and growth
  const arrival = (x: number, z: number) => {
    let best = groundIdx[0], bd = Infinity
    for (let j = 0; j < groundIdx.length; j += 2) { const q = nodes[groundIdx[j]].p, dd = (q[0] - x) ** 2 + (q[2] - z) ** 2; if (dd < bd) { bd = dd; best = groundIdx[j] } }
    return nodes[best].d + Math.sqrt(bd)
  }
  addFlora({ place, P, rand, seg, spore, arrival, stones, treeSp })
  // drifting spores scattered through the crowns
  for (let i = 1; i < nodes.length; i++) if (nodes[i].blob && !nodes[i].kids && rand() < 0.8) for (let k = 0; k < 3; k++) spore(nodes[i].p, nodes[i].d, 0.35)
  const dTop = Math.max(dMax, G.reduce((m, v) => Math.max(m, v), 0))
  for (let i = 0; i < G.length; i++) G[i] /= dTop
  for (let i = 0; i < sg.length; i++) sg[i] /= dTop
  // the lamps, drawn in fine strands (always visible, g = -1): a bell-shaped base, a fluted post, scroll brackets,
  // a hexagonal lantern with hatched glass, a cap and a finial; the light is fine rays and drifting motes
  const ALWAYS = -1
  for (const lp of place.lamps) {
    const X = lp.x, Z = lp.z, H = lp.h
    const iron = (a: V3, b: V3, w = 0.55) => seg(a, b, ALWAYS, ALWAYS, w, w, 4)
    const light = (a: V3, b: V3, w0: number, w1: number, kind = 5) => seg(a, b, ALWAYS, ALWAYS, w0, w1, kind)
    const ring = (y: number, r: number, n: number, rot = 0) => {
      for (let i = 0; i < n; i++) { const a0 = rot + (i / n) * TAU, a1 = rot + ((i + 1) / n) * TAU; iron([X + Math.cos(a0) * r, y, Z + Math.sin(a0) * r], [X + Math.cos(a1) * r, y, Z + Math.sin(a1) * r]) }
    }
    // base: rings on a bell profile, joined by profile lines
    const prof: [number, number][] = [[0.02, 0.18], [0.08, 0.17], [0.16, 0.13], [0.26, 0.095], [0.38, 0.075], [0.5, 0.06], [0.56, 0.05]]
    for (const [y, r] of prof) ring(y, r, 24)
    for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU; for (let j = 1; j < prof.length; j++) iron([X + Math.cos(a) * prof[j - 1][1], prof[j - 1][0], Z + Math.sin(a) * prof[j - 1][1]], [X + Math.cos(a) * prof[j][1], prof[j][0], Z + Math.sin(a) * prof[j][1]], 0.45) }
    // fluted post
    const top = H - 0.3
    for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; for (let y = 0.56; y < top; y += 0.1) { const r0 = 0.04 - 0.008 * (y / top), r1 = 0.04 - 0.008 * ((y + 0.1) / top); iron([X + Math.cos(a) * r0, y, Z + Math.sin(a) * r0], [X + Math.cos(a) * r1, Math.min(top, y + 0.1), Z + Math.sin(a) * r1], 0.4) } }
    for (const y of [1.2, top - 0.05, top]) ring(y, 0.05, 16)
    // scroll brackets: S-curves from the post up to the lantern's bottom ring
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU + 0.4, ca = Math.cos(a), sa = Math.sin(a)
      let prev: V3 | null = null
      for (let i = 0; i <= 24; i++) {
        const t = i / 24, r = 0.045 + 0.1 * t + 0.035 * Math.sin(t * Math.PI * 2), y = H - 0.55 + 0.33 * t
        const q: V3 = [X + ca * r, y, Z + sa * r]
        if (prev) iron(prev, q, 0.45)
        prev = q
      }
      // the curl at the end
      for (let i = 0; i < 12; i++) { const t0 = (i / 12) * TAU, t1 = ((i + 1) / 12) * TAU, cr = 0.025; iron([X + ca * (0.15 + Math.cos(t0) * cr), H - 0.4 + Math.sin(t0) * cr, Z + sa * (0.15 + Math.cos(t0) * cr)], [X + ca * (0.15 + Math.cos(t1) * cr), H - 0.4 + Math.sin(t1) * cr, Z + sa * (0.15 + Math.cos(t1) * cr)], 0.35) }
    }
    // lantern: hexagonal frame widening upwards, hatched glass, cap and finial
    const yb = H - 0.22, yt = H + 0.26, rb = 0.13, rt = 0.22
    ring(yb, rb, 6, 0.26); ring(yb + 0.03, rb * 1.05, 6, 0.26); ring(yt, rt, 6, 0.26); ring(yt - 0.03, rt * 0.97, 6, 0.26)
    for (let k = 0; k < 6; k++) {
      const a0 = 0.26 + (k / 6) * TAU, a1 = 0.26 + ((k + 1) / 6) * TAU
      iron([X + Math.cos(a0) * rb, yb, Z + Math.sin(a0) * rb], [X + Math.cos(a0) * rt, yt, Z + Math.sin(a0) * rt], 0.6)
      for (let j = 1; j < 9; j++) {
        const t = j / 9, y = yb + (yt - yb) * t, r = rb + (rt - rb) * t
        light([X + Math.cos(a0) * r, y, Z + Math.sin(a0) * r], [X + Math.cos(a1) * r, y, Z + Math.sin(a1) * r], 0.35, 0.35)
      }
      iron([X + Math.cos(a0) * rt, yt, Z + Math.sin(a0) * rt], [X, yt + 0.22, Z], 0.5)
    }
    ring(yt + 0.1, 0.12, 12)
    iron([X, yt + 0.22, Z], [X, yt + 0.34, Z], 0.45)
    for (const tilt of [0, Math.PI / 2]) for (let i = 0; i < 14; i++) { const t0 = (i / 14) * TAU, t1 = ((i + 1) / 14) * TAU, r = 0.03; iron([X + Math.cos(t0) * r * Math.cos(tilt), yt + 0.37 + Math.sin(t0) * r, Z + Math.cos(t0) * r * Math.sin(tilt)], [X + Math.cos(t1) * r * Math.cos(tilt), yt + 0.37 + Math.sin(t1) * r, Z + Math.cos(t1) * r * Math.sin(tilt)], 0.35) }
    // the light: a few hundred fine rays, a filament core and motes drifting around the lantern
    const cy = H + 0.02
    for (let i = 0; i < 130; i++) {
      let dx = rand() * 2 - 1, dy = rand() * 2 - 1.3, dz = rand() * 2 - 1
      const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l
      const r0 = 0.24 + rand() * 0.06, r1 = 0.4 + Math.pow(rand(), 2) * 1.0
      light([X + dx * r0, cy + dy * r0, Z + dz * r0], [X + dx * r1, cy + dy * r1, Z + dz * r1], 0.4, 0.02, 6)
    }
    for (let i = 0; i < 40; i++) { const a = rand() * TAU, b = rand() * TAU, r = 0.03 + rand() * 0.05; light([X, cy, Z], [X + Math.cos(a) * Math.cos(b) * r, cy + Math.sin(b) * r, Z + Math.sin(a) * Math.cos(b) * r], 0.5, 0.3, 6) }
    for (let i = 0; i < 160; i++) { const r = 0.25 + Math.pow(rand(), 1.5) * 1.4, a = rand() * TAU, b = (rand() - 0.6) * 2; sp.push(X + Math.cos(a) * r, cy + b * r * 0.6, Z + Math.sin(a) * r); sg.push(ALWAYS); sr.push(-rand() - 0.01) }
  }

  // light visibility per segment, precomputed: towards the nearest lamp (trunks block, crowns attenuate as lace) and
  // up towards the moon (crowns attenuate); the shader blends it in with the shadow knob
  const Vv = new Float32Array(K.length * 2)
  {
    const moon = norm3([-0.35, 0.85, 0.4])
    const occ = place.trees.map((t) => ({ t, c: t.crown, R: Math.max(t.crown.rx, t.crown.ry, t.crown.rz) }))
    const crownDepth = (o: V3, dir: V3, len: number, skipFar: number) => {
      let depth = 0
      for (const { c, R } of occ) {
        // quick reject: distance from the crown centre to the ray
        const ox = c.cx - o[0], oy = c.cy - o[1], oz = c.cz - o[2]
        const tc = ox * dir[0] + oy * dir[1] + oz * dir[2]
        if (tc < -R || tc > len + R) continue
        const px = ox - dir[0] * tc, py = oy - dir[1] * tc, pz = oz - dir[2] * tc
        if (px * px + py * py + pz * pz > R * R) continue
        // exact chord through the ellipsoid (scaled to 85%, the lace is not solid)
        const ex = c.rx * 0.85, ey = c.ry * 0.85, ez = c.rz * 0.85
        const qx = -ox / ex, qy = -oy / ey, qz = -oz / ez, dx = dir[0] / ex, dy = dir[1] / ey, dz = dir[2] / ez
        const A2 = dx * dx + dy * dy + dz * dz, B2 = 2 * (qx * dx + qy * dy + qz * dz), C2 = qx * qx + qy * qy + qz * qz - 1
        const disc = B2 * B2 - 4 * A2 * C2
        if (disc <= 0) continue
        const sq = Math.sqrt(disc), t0 = Math.max(0, (-B2 - sq) / (2 * A2)), t1 = Math.min(len, (-B2 + sq) / (2 * A2))
        if (t1 > t0) depth += (t1 - t0) * skipFar
      }
      return depth
    }
    for (let i = 0; i < K.length; i++) {
      const kd = K[i]
      if ((kd >= 4 && kd < 8) || (kd >= 10 && kd < 20)) { Vv[i * 2] = 1; Vv[i * 2 + 1] = 1; continue }
      const m: V3 = [(A[i * 3] + B[i * 3]) / 2, (A[i * 3 + 1] + B[i * 3 + 1]) / 2, (A[i * 3 + 2] + B[i * 3 + 2]) / 2]
      const lp = place.lamps[Math.abs(m[2] - place.lamps[0].z) < Math.abs(m[2] - place.lamps[1].z) ? 0 : 1]
      const L: V3 = [lp.x - m[0], lp.h - m[1], lp.z - m[2]], len = Math.hypot(...L) || 1
      const dir: V3 = [L[0] / len, L[1] / len, L[2] / len]
      let vis = Math.exp(-crownDepth(m, dir, len, 0.9))
      // trunks block the lamp: 2D distance from the trunk axis to the ray, within the trunk's height
      for (const { t } of occ) {
        const ox = t.x - m[0], oz = t.z - m[2], h2 = dir[0] * dir[0] + dir[2] * dir[2]
        if (h2 < 1e-6) continue
        const tc = (ox * dir[0] + oz * dir[2]) / h2
        if (tc <= 0.05 || tc >= len) continue
        const px = ox - dir[0] * tc, pz = oz - dir[2] * tc, y = m[1] + dir[1] * tc
        if (px * px + pz * pz < (t.r + 0.03) ** 2 && y < t.h) vis *= 0.25
      }
      Vv[i * 2] = vis
      Vv[i * 2 + 1] = Math.exp(-crownDepth(m, moon, 12, 0.7))
    }
  }
  const geo = new InstancedBufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0], 3))
  geo.setIndex([0, 1, 2, 1, 3, 2])
  geo.setAttribute('iA0', new InstancedBufferAttribute(new Float32Array(A), 3))
  geo.setAttribute('iB0', new InstancedBufferAttribute(new Float32Array(B), 3))
  geo.setAttribute('iG', new InstancedBufferAttribute(new Float32Array(G), 2))
  geo.setAttribute('iW', new InstancedBufferAttribute(new Float32Array(W), 2))
  geo.setAttribute('iK', new InstancedBufferAttribute(new Float32Array(K), 1))
  geo.setAttribute('iS', new InstancedBufferAttribute(new Float32Array(S), 2))
  geo.setAttribute('iV', new InstancedBufferAttribute(Vv, 2))
  geo.instanceCount = K.length
  const spores = new BufferGeometry()
  spores.setAttribute('position', new Float32BufferAttribute(sp, 3))
  spores.setAttribute('g', new Float32BufferAttribute(sg, 1))
  spores.setAttribute('rnd', new Float32BufferAttribute(sr, 1))
  while (ssw.length < sr.length) { ssw.push(0); sdr.push(0) }
  spores.setAttribute('sway', new Float32BufferAttribute(ssw, 1))
  spores.setAttribute('drift', new Float32BufferAttribute(sdr, 1))
  return { geo, spores, segments: K.length, spores_n: sr.length, veins: nodes.length }
}

const PALETTE = /* glsl */ `
vec3 palette(float y, float kind) {
  vec3 c = mix(vec3(0.96, 0.89, 0.76), vec3(0.68, 0.98, 0.9), smoothstep(0.1, 3.2, y));
  return mix(c, vec3(0.95, 0.98, 0.94), 0.12 * kind);
}`

const STRAND_VERT = /* glsl */ `
${GLSL_LIGHT}
uniform float uLamp; uniform float uMoon; uniform float uAmb; uniform float uShadow; uniform float uGrowL; uniform vec3 uMoonDir;
// Kajiya-Kay shading for thin strands: diffuse from the sine between the strand and the light, a specular band from the
// half vector; the lamp falls off inverse-square with a soft knee, the moon is a cool rim from above and behind
vec3 strandLight(vec3 p, vec3 T, vec2 vis, float emit) {
  vec3 V = normalize(cameraPosition - p);
  vec3 acc = vec3(uAmb + emit);
  for (int i = 0; i < 2; i++) {
    vec3 l = (i == 0 ? uLampA : uLampB) - p;
    float d2 = dot(l, l); l *= inversesqrt(max(d2, 1e-4));
    float att = uLamp * uGrowL * uFlick * 3.2 / (1.0 + d2 * 0.55);
    float TL = dot(T, l), diff = sqrt(max(0.0, 1.0 - TL * TL));
    float TH = dot(T, normalize(l + V)), spec = pow(sqrt(max(0.0, 1.0 - TH * TH)), 40.0);
    acc += vec3(1.0, 0.72, 0.45) * att * (0.25 + 0.75 * diff + 0.5 * spec) * mix(1.0, vis.x, uShadow);
  }
  vec3 m = normalize(uMoonDir);
  float TM = dot(T, m), diffM = sqrt(max(0.0, 1.0 - TM * TM));
  float THm = dot(T, normalize(m + V)), specM = pow(sqrt(max(0.0, 1.0 - THm * THm)), 24.0);
  acc += vec3(0.55, 0.68, 1.0) * uMoon * (0.25 * diffM + 0.9 * specM) * mix(1.0, vis.y, uShadow);
  return acc;
}
varying vec3 vLight;
attribute vec3 iA0; attribute vec3 iB0; attribute vec2 iG; attribute vec2 iW; attribute float iK; attribute vec2 iS; attribute vec2 iV;
uniform float uWind; uniform float uPhase;
vec3 swayOf(vec3 p, float s) { return s * uWind * 0.05 * vec3(sin(6.2832 * uPhase * 2.0 + p.x * 1.7 + p.z * 0.9), 0.0, 0.5 * sin(6.2832 * uPhase * 3.0 + p.z * 1.3 + p.x * 0.4)); }
uniform float uFront; uniform float uRetract; uniform vec2 uRes; uniform float uPx; uniform float uThick; uniform float uGlowK;
uniform float uFocus; uniform float uDof;
varying float vSide; varying float vCore; varying float vInt; varying vec3 vL; varying float vD; varying float vK; varying float vTip; varying float vAlong; varying float vLen; varying float vCap; varying vec3 vT; varying vec2 vVis;
void main() {
  vec3 iA = iA0 + swayOf(iA0, iS.x), iB = iB0 + swayOf(iB0, iS.y);
  float f = min(uFront, uRetract);
  float t = clamp((f - iG.x) / max(iG.y - iG.x, 1e-6), 0.0, 1.0);
  vec3 b = mix(iA, iB, t);
  float endp = position.x, side = position.y;
  vec3 p = mix(iA, b, endp);
  vec4 ca = projectionMatrix * modelViewMatrix * vec4(iA, 1.0);
  vec4 cb = projectionMatrix * modelViewMatrix * vec4(iB, 1.0);
  vec4 cp = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  vec2 sa = ca.xy / max(ca.w, 1e-3) * uRes, sb = cb.xy / max(cb.w, 1e-3) * uRes;
  vec2 dir = normalize(sb - sa + 1e-5);
  vec2 n = vec2(-dir.y, dir.x);
  float w = mix(iW.x, iW.y, endp * t) * uThick * uPx * clamp(7.0 / max(cp.w, 0.6), 0.55, 1.6);
  // depth of field: strands off the focus distance get wider and fainter
  float blur = min(uDof * max(1.0 / max(cp.w, 0.3) - 1.0 / (uFocus * 0.6), 0.0) * 26.0, 4.0 * uDof) * uPx;
  float core = max(w, 0.7 * uPx) * 0.5;
  float half_ = core + (1.6 * uGlowK + blur) * uPx;
  // round-ish caps: extend both ends along the strand by the half width so bends have no notches
  vec2 off = n * side * half_ + dir * (endp * 2.0 - 1.0) * core;
  cp.xy += off * 2.0 / uRes * cp.w;
  gl_Position = t <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : cp;
  vLen = length(sb - sa) * 0.5 * t; vCap = core; vAlong = endp > 0.5 ? vLen + core : -core;
  vT = normalize(iB - iA + 1e-6); vVis = iV;
  float emitK = iK > 39.5 ? 0.16 : iK > 19.5 ? 0.08 : 0.3;
  vLight = strandLight(p, vT, iV, emitK);
  vSide = side; vCore = core / half_; vL = p; vD = cp.w; vK = iK;
  vInt = min(1.0, w / uPx) * (1.0 / (1.0 + blur * 0.35));
  vTip = exp(-max(f - iG.y, 0.0) * 320.0) * step(f, 1.0);
}`
const STRAND_FRAG = /* glsl */ `
${GLSL_LIGHT}
${PALETTE}

uniform float uGlowK; uniform float uPlantHue; uniform float uLamp;
vec3 plantCol(float s) {
  float h = uPlantHue / 360.0 + (fract(s * 0.618) - 0.5) * 0.08;
  vec3 c = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  return mix(vec3(1.0), c, 0.3 + 0.1 * fract(s * 0.37)) * 0.88;
}
varying float vSide; varying float vCore; varying float vInt; varying vec3 vL; varying float vD; varying float vK; varying float vTip; varying float vAlong; varying float vLen; varying float vCap; varying vec3 vT; varying vec2 vVis; varying vec3 vLight;
void main() {
  float s = abs(vSide);
  // the caps of neighbouring segments overlap; ramp each cap so the overlap sums to one (no beads, no notches)
  float cap = smoothstep(-vCap, vCap, vAlong) * smoothstep(vLen + vCap, vLen - vCap, vAlong);
  float core = 1.0 - smoothstep(vCore * 0.6, vCore + 0.08, s);
  float glow = exp(-s * s * 5.0) * 0.22 * uGlowK;
  float k = uLight * vInt * (vK < 0.5 ? 0.5 : (vK > 9.5 && vK < 10.5) ? 0.5 : 1.0);
  // emission: the mycelium glows on its own, plants and crowns much less, so the light shapes them
  vec3 light = vLight;
  vec3 pc = palette(vL.y, vK);
  if (vK > 39.5) { pc = mix(palette(vL.y, vK - 40.0), plantCol(4.0), 0.5); if (vK < 40.5) k *= 0.5; }
  else if (vK > 19.5) { pc = plantCol(floor(vK - 20.0 + 0.01)); if (vK > 29.5 && vK < 30.5) k *= 0.5; }
  else if (vK > 9.5) { pc = mix(vec3(0.52, 0.66, 0.72), vec3(0.66, 0.78, 0.8), 0.15 * (vK - 10.0)); k *= vK < 10.5 ? 0.75 : 0.5; light = vec3(0.9); }
  else if (vK > 6.5) { pc = vec3(0.72, 0.68, 0.6); k = uLight * vInt * 0.35; }
  else if (vK > 3.5) { pc = vK > 4.5 ? vec3(1.0, 0.8, 0.52) * uFlick : vec3(0.88, 0.8, 0.68); k = uLight * vInt * (vK > 5.5 ? 0.5 : vK > 4.5 ? 0.9 : 1.2); light = vec3(vK > 4.5 ? 1.0 : 0.6) + vec3(1.0, 0.75, 0.5) * 0.4 * uLamp; }
  vec3 col = (pc * light * (core + glow) * k + vec3(1.0, 0.98, 0.9) * vTip * core * 1.0) * cap;
  gl_FragColor = vec4(col * fogF(vD), 1.0);
}`
const SPORE_VERT = /* glsl */ `
attribute float g; attribute float rnd; attribute float sway; attribute float drift;
uniform float uFront; uniform float uRetract; uniform float uPx; uniform float uBloom; uniform float uPhase; uniform float uWind;
uniform vec3 uLampA; uniform vec3 uLampB; uniform float uLamp; uniform float uGrowL; uniform float uFlick; uniform float uAmb; varying float vLit;
varying float vA; varying float vD; varying float vY; varying float vWarm; varying float vPlant;
void main() {
  float bloom = smoothstep(g, g + 0.02, uFront);
  float lift = clamp((g - uRetract) / 0.2, 0.0, 1.0);
  vec3 p = position + vec3(sin(rnd * 40.0 + uPhase * 6.2832) * 0.05, 0.0, cos(rnd * 31.0 + uPhase * 6.2832) * 0.05);
  p += vec3(sin(rnd * 40.0) * 0.5, 0.8 + rnd * 1.4, cos(rnd * 31.0) * 0.5) * lift * 1.3;
  p += sway * uWind * 0.05 * vec3(sin(6.2832 * uPhase * 2.0 + position.x * 1.7 + position.z * 0.9), 0.0, 0.5 * sin(6.2832 * uPhase * 3.0 + position.z * 1.3 + position.x * 0.4));
  float dfade = 1.0;
  if (drift > 0.0) { float fr = fract(uPhase * 2.0 + drift); p += vec3(1.1 * fr, 0.45 * fr + 0.04 * sin(fr * 25.0 + drift * 9.0), 0.35 * fr * sin(drift * 30.0)) * (0.6 + uWind * 0.6); dfade = sin(3.14159 * fr); }
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vD = -mv.z; vY = position.y; vWarm = rnd < 0.0 ? 1.0 : 0.0; vPlant = sway > 0.0 ? 1.0 : 0.0;
  vA = dfade * bloom * (1.0 - lift) * (rnd < 0.0 ? 0.7 + 0.3 * sin(uPhase * 6.2832 * 3.0 - rnd * 50.0) : 1.0);
  { vec3 la = uLampA - p, lb = uLampB - p; vLit = uAmb + 0.25 + uLamp * uGrowL * uFlick * (3.2 / (1.0 + dot(la, la) * 0.55) + 3.2 / (1.0 + dot(lb, lb) * 0.55)); }
  gl_PointSize = vA <= 0.001 || uBloom <= 0.0 ? 0.0 : uBloom * clamp((0.01 + rnd * 0.015) * 650.0 * uPx / vD, 1.2 * uPx, 4.0 * uPx);
  gl_Position = projectionMatrix * mv;
}`
const SPORE_FRAG = /* glsl */ `
${PALETTE}
uniform float uLight; uniform float uPlantHue;
varying float vA; varying float vD; varying float vY; varying float vWarm; varying float vPlant; varying float vLit;
float fogF(float d) { return exp(-d * 0.055) * smoothstep(34.0, 18.0, d); }
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float r = dot(q, q) * 4.0;
  if (r > 1.0) discard;
  float h = uPlantHue / 360.0;
  vec3 pl = mix(vec3(1.0), clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0), 0.3);
  gl_FragColor = vec4(mix(mix(palette(vY, 1.0), pl, vPlant), vec3(1.0, 0.8, 0.55), vWarm) * exp(-r * 3.5) * vA * 1.3 * uLight * min(vLit, 2.5) * 0.6 * fogF(vD), 1.0);
}`
const GROUND_FRAG = /* glsl */ `
${GLSL_LIGHT}
uniform float uGlow;
varying vec3 vL; varying float vD; varying float vPath;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  // the ground is no longer a shaded surface: a fine stipple of grains lit by the lamp, gravel on the path
  float lit = lampLight(vL);
  vec2 cell = floor(vL.xz * 34.0), f = fract(vL.xz * 34.0) - 0.5;
  vec2 jit = vec2(h21(cell), h21(cell + 7.1)) - 0.5;
  float dd = length(f - jit * 0.6) / max(fwidth(vL.x * 34.0) + fwidth(vL.z * 34.0), 1e-3);
  float dotv = (1.0 - smoothstep(0.35, 0.9, dd)) * step(h21(cell + 3.3), vPath < 1.2 ? 0.45 : 0.22);
  vec3 tint = vPath < 1.2 ? vec3(0.9, 0.84, 0.74) : vec3(0.6, 0.72, 0.58);
  vec3 c = tint * dotv * (lit * 0.32 + 0.05 + uGlow * 0.08) + vec3(0.02, 0.022, 0.02) * (lit * 0.4);
  gl_FragColor = vec4(c * fogF(vD) * uLight, 1.0);
}`
const GROUND_VERT = /* glsl */ `
attribute float pathD;
varying vec3 vL; varying float vD; varying float vPath;
void main() { vL = position; vPath = pathD; vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }`

/** the cycle: grow, hold, recede, a breath of dark; the clock is offset so strands are already on screen at frame 0 */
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
    const glass = new MeshBasicMaterial({ color: 0xffc87a })
    const t0 = performance.now()
    const P = { ...getProps() }
    // the quality knob scales the amount of fine hyphae; small screens start lower
    const small = Math.min(window.screen?.width || 1024, window.screen?.height || 1024, window.innerWidth || 1024, window.innerHeight || 1024) < 500
    P.detail = P.detail * (small && !opts.capture ? 0.55 : 1)
    const geo = strands(place, P)
    ;(window as unknown as { __growthStats: unknown }).__growthStats = { segments: geo.segments, spores: geo.spores_n, veins: geo.veins, buildMs: Math.round(performance.now() - t0) }
    const common = {
      ...lu, uFront: { value: 0 }, uRetract: { value: 1 }, uPx: { value: 1 }, uRes: { value: [540, 960] }, uThick: { value: 1 },
      uGlowK: { value: 1 }, uBloom: { value: 1 }, uFocus: { value: 7 }, uDof: { value: 1 }, uPhase: { value: 0 }, uWind: { value: 1 }, uPlantHue: { value: 110 },
      uLamp: { value: 1 }, uMoon: { value: 0.6 }, uAmb: { value: 0.12 }, uShadow: { value: 0.8 }, uGrowL: { value: 1 }, uMoonDir: { value: [-0.35, 0.85, 0.4] },
    }
    const sm = new ShaderMaterial({ side: DoubleSide, vertexShader: STRAND_VERT, fragmentShader: STRAND_FRAG, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending, uniforms: common })
    const spm = new ShaderMaterial({ vertexShader: SPORE_VERT, fragmentShader: SPORE_FRAG, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending, uniforms: common })
    const halo = new BufferGeometry()
    halo.setAttribute('position', new Float32BufferAttribute(place.lamps.flatMap((q) => [q.x, q.h + 0.02, q.z]), 3))
    const haloMat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uFlick: lu.uFlick, uPx: common.uPx },
      vertexShader: 'uniform float uPx; varying float vD; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; gl_PointSize = min(700.0, 1700.0 * uPx / vD); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float uFlick; varying float vD; void main(){ vec2 q = gl_PointCoord - 0.5; float r = length(q) * 2.0; if (r > 1.0) discard; float a = (exp(-r * 7.0) * 0.4 + exp(-r * 2.4) * 0.1) * (1.0 - r) * (1.0 - r); gl_FragColor = vec4(vec3(1.0, 0.75, 0.45) * a * uFlick * exp(-vD * 0.04), 1.0); }',
    })
    // haze: analytic in-scattering of each lamp's light along the view ray, broken into slow shafts
    const haze = new ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending,
      uniforms: { ...lu, uFlick: lu.uFlick, uGrowL: common.uGrowL, uLamp: common.uLamp, uPhase: common.uPhase, uHaze: { value: 0.6 }, uInvProj: { value: new Matrix4() }, uCamWorld: { value: new Matrix4() } },
      vertexShader: 'varying vec2 vN; void main(){ vN = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform vec3 uLampA; uniform vec3 uLampB; uniform float uFlick; uniform float uGrowL; uniform float uLamp; uniform float uPhase; uniform float uHaze; uniform mat4 uInvProj; uniform mat4 uCamWorld;
        varying vec2 vN;
        float scatter(vec3 o, vec3 dir, vec3 p) {
          vec3 op = p - o; float b = dot(op, dir); float h2 = max(dot(op, op) - b * b, 0.02); float h = sqrt(h2);
          float s = (atan((40.0 - b) / h) - atan(-b / h)) / h;
          vec3 q = o + dir * b - p; float ang = atan(q.y, q.x + q.z);
          float shafts = 0.65 + 0.35 * sin(ang * 11.0 + 1.5 * sin(ang * 5.0 + uPhase * 6.2832));
          return s * shafts * exp(-max(b, 0.0) * 0.06);
        }
        void main() {
          vec4 v = uInvProj * vec4(vN, 1.0, 1.0);
          vec3 dir = normalize((uCamWorld * vec4(v.xyz / v.w, 0.0)).xyz);
          vec3 o = cameraPosition;
          float s = scatter(o, dir, uLampA) + scatter(o, dir, uLampB);
          gl_FragColor = vec4(vec3(1.0, 0.72, 0.45) * s * 0.035 * uHaze * uFlick * uGrowL * uLamp, 1.0);
        }`,
    })
    const hz = new Mesh(new PlaneGeometry(2, 2), haze); hz.renderOrder = 10
    for (const o of [new Points(halo, haloMat), new Mesh(geo.geo, sm), new Points(geo.spores, spm), hz]) { o.frustumCulled = false; st.scene.add(o) }
    return (phase, p) => {
      const s = storyAt(phase)
      const flare = 1 + 0.9 * Math.exp(-Math.pow((s.clock - 0.02) / 0.04, 2)) + 0.9 * Math.exp(-Math.pow((s.clock - 0.9) / 0.03, 2))
      const f = lampFlicker(phase) * flare
      common.uFlick.value = f
      common.uLight.value = p.light
      common.uFront.value = s.front
      common.uRetract.value = s.retract
      common.uThick.value = p.thick
      common.uGlowK.value = p.glow
      common.uBloom.value = p.bloom
      common.uDof.value = p.dof
      common.uWind.value = p.wind
      common.uPlantHue.value = p.plantHue
      common.uLamp.value = p.lamp
      common.uMoon.value = p.moon
      common.uAmb.value = p.ambient
      common.uShadow.value = p.shadow
      // the light grows with the network: dim while it starts, full when the alley is grown
      common.uGrowL.value = 0.55 + 0.45 * Math.min(1, Math.max(0, Math.min(s.front, s.retract)))
      haze.uniforms.uHaze.value = p.haze
      common.uPhase.value = phase
      const H = st.renderer.domElement.height
      common.uPx.value = H / 960
      common.uRes.value = [st.renderer.domElement.width, H]
      ground.uniforms.uGlow.value = Math.min(s.front, Math.max(0, s.retract))
      glass.color.setRGB(Math.min(1, f), Math.min(1, 0.78 * f), Math.min(1, 0.48 * f))
      const z = 0.6 + p.push * s.cam
      common.uFocus.value = 6.5 - 0.3 * s.cam
      st.camera.position.set(place.PX(z) + 0.35, 1.45 + 0.15 * s.cam, z)
      st.camera.lookAt(place.PX(z + 8) + 0.75, 1.2 + 1.0 * s.cam, z + 8)
      st.camera.updateMatrixWorld()
      haze.uniforms.uInvProj.value.copy(st.camera.projectionMatrixInverse)
      haze.uniforms.uCamWorld.value.copy(st.camera.matrixWorld)
    }
  })
}
