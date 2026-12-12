// Direction 7, version 2, "The abandoned district overgrows": a whole dead estate in 3D, drawn in fine lines. A ring
// street with dead lamps, cracks and abandoned cars runs round a park with a stopped Ferris wheel (our own design:
// a trussed double rim, A-frame legs, hanging cabins); large-panel blocks and towers stand outside the ring, a farther
// ring of blocks behind them. The camera walks the ring once per loop, so near and far things slide past each other.
// Buildings are solid (black occluders write depth, the lines are depth-tested), so nothing is see-through.
// Darkness dominates: only a few windows and one lamp smoulder faintly. In some dark windows a barely drawn mutant
// silhouette appears and fades, its ember eyes the hottest points in the frame. Mycelium overgrows everything: the
// ground from the park outwards, then up every facade, up the legs and round the rim of the wheel.
import { BoxGeometry, Mesh, MeshBasicMaterial, CircleGeometry, BufferGeometry, Float32BufferAttribute, Points, ShaderMaterial, AdditiveBlending, type Object3D } from 'three'
import type { Knob } from './forms-params'
import type { Props } from './forms-common'
import { mountKit, Sketch, colonize, cords, hyphae, smoothTree, strandMesh, fillMesh, dotPoints, halo, backdrop, storyAt, setLight, smoothstep, makeRand, TAU, type Node, type V3, type RGB, type KitU } from './growth-kit'

export const knobs: Knob[] = [
  { key: 'loop', label: 'Okrążenie dzielnicy (s)', def: 48, min: 20, max: 120, step: 1 },
  { key: 'light', label: 'Jasność', def: 1, min: 0.3, max: 2.5, step: 0.05 },
  { key: 'veins', label: 'Grzybnia (gęstość)', def: 1, min: 0.3, max: 2.5, step: 0.05, rebuild: true },
  { key: 'embers', label: 'Tlące się okna', def: 5, min: 0, max: 14, step: 1, rebuild: true },
  { key: 'smoulder', label: 'Siła tlenia', def: 1, min: 0, max: 3, step: 0.05 },
  { key: 'mutants', label: 'Mutanci w oknach', def: 12, min: 0, max: 24, step: 1, rebuild: true },
  { key: 'eyes', label: 'Żar oczu', def: 1, min: 0, max: 3, step: 0.05 },
  { key: 'height', label: 'Wysokość kamery (m)', def: 3.2, min: 1.6, max: 14, step: 0.1 },
  { key: 'thick', label: 'Grubość nici', def: 1, min: 0.4, max: 3, step: 0.05 },
  { key: 'glow', label: 'Poświata', def: 0.8, min: 0, max: 3, step: 0.05 },
  { key: 'seed', label: 'Ziarno', def: 17, min: 1, max: 99, step: 1, rebuild: true },
]

const RING = 38, ROAD_IN = 33, ROAD_OUT = 43
const PANEL: RGB = [0.4, 0.45, 0.55]
interface Face { o: V3; u: V3; n: V3; w: number; h: number; front: boolean }
interface Win { face: Face; uc: number; vc: number; w: number; h: number }

export function mountA07v2(canvas: HTMLCanvasElement, getProps: () => Props, opts: { capture?: boolean } = {}) {
  return mountKit(canvas, getProps, { ...opts, background: 0x010204 }, (st) => {
    const P = getProps(), rand = makeRand(P.seed)
    const cam = st.persp(62, 64)
    const U = st.U
    st.scene.add(backdrop('vec2 c = floor(uv * uRes / 3.0); float s = step(0.998, h21(c)) * h21(c + 5.0); col = mix(vec3(0.03, 0.035, 0.05), vec3(0.004, 0.005, 0.012), smoothstep(0.35, 0.9, uv.y)) + vec3(0.6, 0.65, 0.8) * s * smoothstep(0.55, 0.9, uv.y) * 0.6;', U))
    const occ = new MeshBasicMaterial({ color: 0x000000 })
    const objs: Object3D[] = []
    const ground = new Mesh(new CircleGeometry(400, 64), occ); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.03; objs.push(ground)
    const lines = new Sketch(), dots = new Sketch()
    const L = (a: V3, b: V3, w = 0.8, c: RGB = PANEL, e = 0.16) => lines.seg(a, b, -1, -1, w, w, c, e * 4.5)
    const add = (a: V3, b: V3, k: number): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
    const at = (f: Face, u: number, v: number, d = 0): V3 => [f.o[0] + f.u[0] * u + f.n[0] * d, f.o[1] + v, f.o[2] + f.u[2] * u + f.n[2] * d]
    const faces: Face[] = [], wins: Win[] = []
    // a block: a black box (occluder) and, on its four faces, floor joints, panel joints, recessed windows, balconies
    const block = (cx: number, cz: number, ang: number, W: number, D: number, floors: number, detail: boolean) => {
      const H = floors * 2.8, X: V3 = [-Math.sin(ang), 0, Math.cos(ang)], Z: V3 = [Math.cos(ang), 0, Math.sin(ang)]
      const box = new Mesh(new BoxGeometry(W - 0.5, H - 0.2, D - 0.5), occ)
      box.position.set(cx, (H - 0.2) / 2, cz); box.lookAt(cx + Z[0], (H - 0.2) / 2, cz + Z[2]); objs.push(box)
      const C: V3 = [cx, 0, cz]
      const fl: Face[] = [
        { o: add(add(C, Z, -D / 2), X, -W / 2), u: X, n: [-Z[0], 0, -Z[2]], w: W, h: H, front: true },
        { o: add(add(C, Z, D / 2), X, W / 2), u: [-X[0], 0, -X[2]], n: Z, w: W, h: H, front: false },
        { o: add(add(C, X, W / 2), Z, -D / 2), u: Z, n: X, w: D, h: H, front: false },
        { o: add(add(C, X, -W / 2), Z, D / 2), u: [-Z[0], 0, -Z[2]], n: [-X[0], 0, -X[2]], w: D, h: H, front: false },
      ]
      for (const f of fl) {
        faces.push(f)
        L(at(f, 0, 0), at(f, 0, H + 0.6), 1.1); L(at(f, 0, H + 0.6), at(f, f.w, H + 0.6), 1.1); L(at(f, 0, H), at(f, f.w, H), 0.7)
        for (let k = 0; k <= floors; k++) L(at(f, 0, k * 2.8), at(f, f.w, k * 2.8), k ? 0.5 : 1.0, PANEL, k ? 0.1 : 0.16)
        if (!detail) continue
        const cols = Math.max(1, Math.round(f.w / 3.2)), cw = f.w / cols
        for (let c = 1; c < cols; c++) L(at(f, c * cw, 0), at(f, c * cw, H), 0.4, PANEL, 0.07)
        for (let k = 0; k < floors; k++) for (let c = 0; c < cols; c++) {
          const uc = (c + 0.5) * cw, vc = k * 2.8 + 1.45, w = Math.min(1.5, cw * 0.55), h = 1.35
          if (k === 0 && f.front && c === Math.floor(cols / 2)) { // the entrance with a canopy
            for (const s of [-1, 1]) L(at(f, uc + s * 0.8, 0), at(f, uc + s * 0.8, 2.3), 0.7)
            L(at(f, uc - 1.3, 2.5), at(f, uc + 1.3, 2.5), 0.8); L(at(f, uc - 1.3, 2.5, 1.5), at(f, uc + 1.3, 2.5, 1.5), 0.8)
            for (const s of [-1, 1]) L(at(f, uc + s * 1.3, 2.5), at(f, uc + s * 1.3, 2.5, 1.5), 0.8)
            continue
          }
          wins.push({ face: f, uc, vc, w, h })
          const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [uc + (a * w) / 2, vc + (b * h) / 2])
          for (let i = 0; i < 4; i++) {
            const [u0, v0] = q[i], [u1, v1] = q[(i + 1) % 4]
            L(at(f, u0, v0, 0.01), at(f, u1, v1, 0.01), 0.5, PANEL, 0.12)
            L(at(f, u0, v0, -0.2), at(f, u1, v1, -0.2), 0.4, PANEL, 0.06)
            L(at(f, u0, v0, 0.01), at(f, u0, v0, -0.2), 0.4, PANEL, 0.06)
          }
          L(at(f, uc, vc - h / 2, -0.2), at(f, uc, vc + h / 2, -0.2), 0.4, PANEL, 0.05)
          if (f.front && k > 0 && (c === 1 || c === cols - 2)) {
            const y0 = k * 2.8 + 0.1, a0 = uc - cw * 0.46, a1 = uc + cw * 0.46, d = 1.1
            L(at(f, a0, y0, 0), at(f, a0, y0, d), 0.6); L(at(f, a1, y0, 0), at(f, a1, y0, d), 0.6); L(at(f, a0, y0, d), at(f, a1, y0, d), 0.8)
            L(at(f, a0, y0 + 1, d), at(f, a1, y0 + 1, d), 0.6); L(at(f, a0, y0 + 1, 0), at(f, a0, y0 + 1, d), 0.5); L(at(f, a1, y0 + 1, 0), at(f, a1, y0 + 1, d), 0.5)
            for (let j = 1; j < 8; j++) { const u = a0 + ((a1 - a0) * j) / 8; L(at(f, u, y0, d), at(f, u, y0 + 1, d), 0.35, PANEL, 0.07) }
          }
        }
      }
    }
    // the estate: alternating long blocks and towers outside the ring, a farther ring of plain blocks
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + (rand() - 0.5) * 0.08, tower = i % 2 === 1
      const Rb = tower ? 53 : 56
      block(Math.cos(a) * Rb, Math.sin(a) * Rb, a, tower ? 14 : 22, tower ? 14 : 11, tower ? 13 + Math.floor(rand() * 4) : 5 + Math.floor(rand() * 5), true)
    }
    for (let i = 0; i < 16; i++) { const a = ((i + 0.5) / 16) * TAU, Rb = 98 + rand() * 18; block(Math.cos(a) * Rb, Math.sin(a) * Rb, a, 26 + rand() * 14, 12, 8 + Math.floor(rand() * 8), false) }
    // the ring street: kerbs, a broken centre line, cracks, dead lamps, abandoned cars
    const circ = (R: number, y: number, w: number, c: RGB, e: number, dash = 1) => { const n = Math.round(R * 4); for (let i = 0; i < n; i++) { if (dash < 1 && (i % 4) >= 4 * dash) continue; const a0 = (i / n) * TAU, a1 = ((i + 1) / n) * TAU; L([Math.cos(a0) * R, y, Math.sin(a0) * R], [Math.cos(a1) * R, y, Math.sin(a1) * R], w, c, e) } }
    for (const R of [ROAD_IN, ROAD_OUT]) { circ(R, 0.15, 0.9, [0.5, 0.5, 0.5], 0.14); circ(R + (R > RING ? 0.3 : -0.3), 0.0, 0.6, [0.5, 0.5, 0.5], 0.08) }
    circ(ROAD_OUT + 3.5, 0.0, 0.5, [0.45, 0.45, 0.45], 0.06); circ(RING, 0.01, 0.7, [0.6, 0.58, 0.5], 0.1, 0.5)
    for (let i = 0; i < 70; i++) {
      const a = rand() * TAU, R = ROAD_IN + 1 + rand() * 8
      let p: V3 = [Math.cos(a) * R, 0.01, Math.sin(a) * R]
      for (let k = 0; k < 6; k++) { const q: V3 = [p[0] + (rand() - 0.5) * 1.2, 0.01, p[2] + (rand() - 0.5) * 1.2]; L(p, q, 0.45, [0.5, 0.5, 0.48], 0.06); p = q }
    }
    const lampPos: V3[] = []
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU + 0.1, R = ROAD_OUT + 1.6, c = Math.cos(a), s = Math.sin(a), lean = (rand() - 0.5) * 0.4
      const base: V3 = [c * R, 0, s * R], top: V3 = [c * R + lean, 6.5, s * R]
      L(base, top, 0.9, PANEL, 0.12)
      const head: V3 = [c * (R - 1.8) + lean, 6.6, s * (R - 1.8)]
      L(top, head, 0.8, PANEL, 0.12); L(head, [head[0], 6.4, head[2]], 1.4, PANEL, 0.12)
      lampPos.push([head[0], 6.3, head[2]])
    }
    for (let k = 0; k < 4; k++) {
      const a = rand() * TAU, R = RING + (rand() - 0.5) * 5, c = Math.cos(a), s = Math.sin(a), t: V3 = [-s, 0, c], n: V3 = [c, 0, s], yaw = (rand() - 0.5) * 0.6
      const T: V3 = [t[0] * Math.cos(yaw) + n[0] * Math.sin(yaw), 0, t[2] * Math.cos(yaw) + n[2] * Math.sin(yaw)], N: V3 = [-T[2], 0, T[0]], C: V3 = [c * R, 0, s * R]
      const box = (l: number, w: number, y0: number, y1: number, off = 0) => {
        const pts = [[-l, -w], [l, -w], [l, w], [-l, w]].map(([u, v]) => add(add(add(C, T, u + off), N, v), [0, 1, 0], 0))
        for (let i = 0; i < 4; i++) { const p = pts[i], q = pts[(i + 1) % 4]; L([p[0], y0, p[2]], [q[0], y0, q[2]], 0.7); L([p[0], y1, p[2]], [q[0], y1, q[2]], 0.7); L([p[0], y0, p[2]], [p[0], y1, p[2]], 0.6) }
      }
      box(2.1, 0.85, 0.35, 0.95); box(1.1, 0.78, 0.95, 1.45, -0.2)
      for (const u of [-1.4, 1.4]) for (const v of [-0.85, 0.85]) { const w = add(add(C, T, u), N, v); for (let i = 0; i < 10; i++) { const a0 = (i / 10) * TAU, a1 = ((i + 1) / 10) * TAU; L(add(add(w, T, Math.cos(a0) * 0.33), [0, 1, 0], 0.35 + Math.sin(a0) * 0.33), add(add(w, T, Math.cos(a1) * 0.33), [0, 1, 0], 0.35 + Math.sin(a1) * 0.33), 0.5) } }
    }
    // the park: paths and benches
    circ(ROAD_IN - 2.5, 0.0, 0.6, [0.5, 0.55, 0.45], 0.08); circ(12, 0.0, 0.5, [0.5, 0.55, 0.45], 0.08)
    for (const a of [0.4, 2.5, 4.4]) L([Math.cos(a) * 12, 0, Math.sin(a) * 12], [Math.cos(a) * (ROAD_IN - 2.5), 0, Math.sin(a) * (ROAD_IN - 2.5)], 0.5, [0.5, 0.55, 0.45], 0.08)
    // the Ferris wheel (own design): a trussed double rim, spokes, a hub, A-frame legs, hanging cabins
    const WC: V3 = [-4, 16, 3], WR = 13, wa = 0.7, WX: V3 = [Math.cos(wa), 0, Math.sin(wa)], WZ: V3 = [-Math.sin(wa), 0, Math.cos(wa)]
    const wp = (r: number, t: number, z: number): V3 => add(add([WC[0], WC[1] + Math.sin(t) * r, WC[2]], WX, Math.cos(t) * r), WZ, z)
    const wheelAttr: V3[] = []
    const WL = (a: V3, b: V3, w = 0.8) => { L(a, b, w, [0.55, 0.55, 0.6], 0.2); for (let k = 0; k < 3; k++) { const t = rand(); wheelAttr.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]) } }
    const NS = 64
    for (const z of [-1.2, 1.2]) for (let i = 0; i < NS; i++) {
      const t0 = (i / NS) * TAU, t1 = ((i + 1) / NS) * TAU
      WL(wp(WR, t0, z), wp(WR, t1, z), 1.0); WL(wp(WR - 1.4, t0, z), wp(WR - 1.4, t1, z), 0.6)
      WL(wp(WR, t0, z), wp(WR - 1.4, t1, z), 0.4)
      if (i % 4 === 0) WL(wp(WR, t0, -1.2), wp(WR, t0, 1.2), 0.5)
      if (i % 4 === 0 && z > 0) for (const zz of [-1.2, 1.2]) WL(wp(0.8, t0, zz * 0.6), wp(WR - 1.4, t0, zz), 0.5)
    }
    for (let i = 0; i < 12; i++) { const t = (i / 12) * TAU; WL(wp(0.9, t, -1.4), wp(0.9, t + TAU / 12, -1.4), 0.9); WL(wp(0.9, t, 1.4), wp(0.9, t + TAU / 12, 1.4), 0.9); WL(wp(0.9, t, -1.4), wp(0.9, t, 1.4), 0.6) }
    for (const z of [-3.5, 3.5]) for (const s of [-1, 1]) { const foot = add(add([WC[0], 0, WC[2]], WX, s * 7), WZ, z); WL(foot, wp(0, 0, z * 0.45), 1.2); WL(add(foot, WX, -s * 0.6), wp(0, 0, z * 0.45), 0.6) }
    for (const z of [-3.5, 3.5]) WL(add(add([WC[0], 0, WC[2]], WX, -6.5), WZ, z), add(add([WC[0], 0, WC[2]], WX, 6.5), WZ, z), 0.7)
    for (let i = 0; i < 16; i++) {
      const t = (i / 16) * TAU + 0.1, hang = wp(WR, t, 0), sway = (rand() - 0.5) * 0.25
      const top: V3 = [hang[0], hang[1] - 0.4, hang[2]], c: V3 = [hang[0] + sway, hang[1] - 2.2, hang[2]]
      WL(hang, top, 0.6)
      for (const [yy, rr] of [[0.9, 0.6], [0.6, 1.05], [-0.4, 1.05], [-0.95, 0.75]] as [number, number][]) for (let k = 0; k < 10; k++) { const a0 = (k / 10) * TAU, a1 = ((k + 1) / 10) * TAU; L(add(add([c[0], c[1] + yy, c[2]], WX, Math.cos(a0) * rr), WZ, Math.sin(a0) * rr * 0.8), add(add([c[0], c[1] + yy, c[2]], WX, Math.cos(a1) * rr), WZ, Math.sin(a1) * rr * 0.8), 0.5, [0.55, 0.55, 0.6], 0.14) }
      for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; L(add(add([c[0], c[1] - 0.95, c[2]], WX, Math.cos(a) * 0.75), WZ, Math.sin(a) * 0.6), add(add([c[0], c[1] + 0.9, c[2]], WX, Math.cos(a) * 0.6), WZ, Math.sin(a) * 0.48), 0.4, [0.55, 0.55, 0.6], 0.1) }
      L(top, [c[0], c[1] + 0.9, c[2]], 0.5, [0.55, 0.55, 0.6], 0.14)
    }
    // dead trees in the park and along the street
    const trees = new Sketch()
    for (let k = 0; k < 22; k++) {
      const a = rand() * TAU, R = k < 14 ? 6 + rand() * 22 : ROAD_OUT + 3 + rand() * 4
      const tx = Math.cos(a) * R, tz = Math.sin(a) * R
      if (Math.hypot(tx - WC[0], tz - WC[2]) < 10) continue
      const th = 6 + rand() * 6, tn: Node[] = [{ p: [tx, 0, tz], parent: -1, d: 0, kids: 0 }]
      for (let y = 0.5; y < th * 0.45; y += 0.5) tn.push({ p: [tx + Math.sin(y * 0.7) * 0.15, y, tz], parent: tn.length - 1, d: 0, kids: 0 })
      const ta: V3[] = []
      for (let i = 0; i < 120; i++) { const u = rand() * 2 - 1, v = rand() * 2 - 1, w = rand() * 2 - 1; if (u * u + v * v + w * w < 1) ta.push([tx + u * th * 0.4, th * 0.62 + v * th * 0.32, tz + w * th * 0.4]) }
      colonize(tn, tn.length - 1, ta, { infl: 3, kill: 0.5, step: 0.35, iters: 60, wobble: 0.9, rand })
      cords(trees, tn, { col: () => [0.55, 0.42, 0.36], emit: () => 0.12, radius: 6, maxK: 4 })
    }
    for (let i = 0; i < trees.G.length; i++) trees.G[i] = -1
    // the ground: a sparse stipple, sparser on the asphalt
    for (let i = 0; i < 16000; i++) {
      const a = rand() * TAU, R = Math.sqrt(rand()) * 85, road = R > ROAD_IN && R < ROAD_OUT
      if (road && rand() < 0.6) continue
      dots.dot([Math.cos(a) * R, 0.02, Math.sin(a) * R], -1, road ? [0.5, 0.5, 0.5] : [0.45, 0.55, 0.42], 0.35, rand())
    }
    // ---- the overgrowth: a ground net from the park, then every facade and the wheel from where the ground net arrives
    const net = new Sketch()
    const myc = (y: number): RGB => { const t = Math.min(1, Math.max(0, y / 30)); return [0.92 - 0.3 * t, 0.82 + 0.1 * t, 0.6 + 0.3 * t] }
    const gn: Node[] = []
    for (const a of [0, 2.1, 4.2]) gn.push({ p: [WC[0] + Math.cos(a) * 4, 0.04, WC[2] + Math.sin(a) * 4], parent: -1, d: 0, kids: 0 })
    const ga: V3[] = []
    for (let i = 0; i < 2200 * P.veins; i++) { const a = rand() * TAU, R = Math.sqrt(rand()) * 72; ga.push([Math.cos(a) * R, 0.04, Math.sin(a) * R]) }
    for (const f of faces) if (Math.hypot(f.o[0], f.o[2]) < 80) for (let k = 0; k < 3; k++) ga.push(at(f, rand() * f.w, 0.04, 0.4))
    const flatG = (p: V3): V3 => [p[0], 0.04, p[2]]
    colonize(gn, 0, ga, { infl: 6, kill: 1.0, step: 0.7, iters: 400, wobble: 0.5, rand, flat: flatG })
    smoothTree(gn, 2, flatG)
    const arrive = (p: V3) => { let bd = Infinity, g = 0; for (let i = 0; i < gn.length; i += 2) { const d = Math.hypot(gn[i].p[0] - p[0], gn[i].p[2] - p[2]); if (d < bd) { bd = d; g = gn[i].d } } return g + bd }
    const sets: Node[][] = [gn]
    for (const f of faces) {
      if (Math.hypot(f.o[0], f.o[2]) > 80) continue
      const off = 0.14, area = f.w * f.h, nA = Math.min(420, Math.round(area * 0.16 * P.veins))
      const fn: Node[] = []
      for (let s = 0; s < 2; s++) { const u = f.w * (0.2 + 0.6 * rand()), p = at(f, u, 0.05, off); fn.push({ p, parent: -1, d: arrive(p), kids: 0 }) }
      const fa: V3[] = []
      for (let i = 0; i < nA; i++) fa.push(at(f, rand() * f.w, Math.pow(rand(), 0.8) * f.h, off))
      const flat = (p: V3): V3 => { const dx = p[0] - f.o[0], dz = p[2] - f.o[2]; const u = Math.max(0, Math.min(f.w, dx * f.u[0] + dz * f.u[2])); return at(f, u, Math.max(0.05, Math.min(f.h + 0.5, p[1])), off) }
      colonize(fn, 0, fa, { infl: 3.5, kill: 0.6, step: 0.4, iters: 220, wobble: 0.6, rand, flat })
      smoothTree(fn, 2, flat)
      sets.push(fn)
    }
    const wn: Node[] = []
    for (const z of [-3.5, 3.5]) for (const s of [-1, 1]) { const p = add(add([WC[0], 0.05, WC[2]], WX, s * 7), WZ, z); wn.push({ p, parent: -1, d: arrive(p), kids: 0 }) }
    colonize(wn, 0, wheelAttr.filter(() => rand() < 0.7 * Math.min(1.4, P.veins)), { infl: 4, kill: 0.6, step: 0.35, iters: 300, wobble: 0.5, rand })
    sets.push(wn)
    const dMax = Math.max(...sets.flatMap((s) => s.map((n) => n.d)))
    const hy = hyphae(net, rand, { curl: 1.0, step: 0.12 })
    for (const s of sets) {
      for (const n of s) n.d /= dMax
      cords(net, s, { col: (n) => myc(n.p[1]), emit: () => 0.85, radius: 7, maxK: 5 })
      for (const n of s) if (rand() < 0.22 * P.veins) { const a = rand() * TAU; hy.grow(n.p, [Math.cos(a), (rand() - 0.5) * (s === gn ? 0 : 1.5), Math.sin(a)], n.d, 0.4 + rand() * 1.0, 0.55, myc(n.p[1]), s === gn ? flatG : (p) => p, 2, 0.45, 0.004) }
    }
    // ---- a few windows smoulder, one street lamp too
    const ember = new Sketch()
    const near = wins.filter((w) => Math.hypot(w.face.o[0], w.face.o[2]) < 80 && w.face.front)
    const pick = (n: number) => { const out: Win[] = []; for (let i = 0; i < n * 20 && out.length < n; i++) { const w = near[Math.floor(rand() * near.length)]; if (!out.includes(w)) out.push(w) } return out }
    const lit = pick(P.embers)
    const lights: V3[] = []
    for (const w of lit) {
      const f = w.face, c: [number, number, number, number] = rand() < 0.5 ? [1, 0.45, 0.16, 0.16] : [1, 0.6, 0.28, 0.12]
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => at(f, w.uc + (a * w.w) / 2, w.vc + (b * w.h) / 2, -0.19))
      ember.tri(q[0], q[1], q[2], -1, c, q[0]); ember.tri(q[0], q[2], q[3], -1, c, q[0])
      // the glow is uneven: brighter low in the window, like a fire behind a curtain
      const lo = [[-1, -1], [1, -1], [1, -0.2], [-1, -0.2]].map(([a, b]) => at(f, w.uc + (a * w.w) / 2, w.vc + (b * w.h) / 2, -0.18))
      ember.tri(lo[0], lo[1], lo[2], -1, [1, 0.35, 0.1, 0.18], lo[0]); ember.tri(lo[0], lo[2], lo[3], -1, [1, 0.35, 0.1, 0.18], lo[0])
      lights.push(at(f, w.uc, w.vc, 1.0))
    }
    const lampEmber = lampPos[Math.floor(rand() * lampPos.length)]
    // ---- mutants: barely drawn silhouettes in dark windows, ember eyes; each appears for a few seconds per loop
    const dark = near.filter((w) => !lit.includes(w) && w.vc > 2)
    const muts: { U: KitU; t0: number; dur: number; blink: number }[] = []
    const eyeP: number[] = [], eyeM: number[] = []
    const mutObjs: Object3D[] = []
    for (let m = 0; m < P.mutants && dark.length; m++) {
      const w = dark[Math.floor(rand() * dark.length)], f = w.face, sk = new Sketch(), d = -0.12
      const P2 = (u: number, v: number): V3 => at(f, w.uc + u * w.w * 0.5, w.vc + v * w.h * 0.5, d)
      const ox = (rand() - 0.5) * 0.4, tilt = (rand() - 0.5) * 0.5, tall = 1 + rand() * 0.35, gray: RGB = [0.42, 0.46, 0.44]
      // head: a lopsided, elongated oval; shoulders uneven, one higher; a thin neck
      const head: V3[] = []
      for (let i = 0; i <= 18; i++) { const a = (i / 18) * TAU, r = 1 + 0.18 * Math.sin(a * 3 + m); head.push(P2(ox + Math.cos(a) * 0.17 * r + Math.sin(a) * tilt * 0.08, 0.3 + Math.sin(a) * 0.26 * tall * r)) }
      for (let k = 0; k < 2; k++) sk.line(head.map((p) => [p[0] + (rand() - 0.5) * 0.02, p[1] + (rand() - 0.5) * 0.02, p[2]] as V3), -1, -1, 0.6, 0.6, gray, 0.5)
      sk.line([P2(ox - 0.05, 0.05), P2(ox - 0.08, -0.12), P2(ox - 0.45, -0.22 + rand() * 0.1), P2(ox - 0.75, -0.75), P2(ox - 0.8, -1)], -1, -1, 0.6, 0.5, gray, 0.45)
      sk.line([P2(ox + 0.05, 0.05), P2(ox + 0.08, -0.08), P2(ox + 0.5, -0.12 - rand() * 0.15), P2(ox + 0.7, -0.6), P2(ox + 0.78, -1)], -1, -1, 0.6, 0.5, gray, 0.45)
      if (rand() < 0.5) sk.line([P2(ox + 0.5, -0.15), P2(ox + 0.6, 0.3), P2(ox + 0.45, 0.75)], -1, -1, 0.5, 0.3, gray, 0.4) // a long hand up the glass
      for (const s of [-1, 1]) { eyeP.push(...P2(ox + s * 0.065 + tilt * 0.05, 0.36 + s * tilt * 0.04)); eyeM.push(muts.length) }
      const Um: KitU = { ...U, uLight: { value: 0 }, uDotK: { value: 1 } }
      const a = strandMesh(sk, Um, { lit: 0, fog: 0.02, depth: true }), b = dotPoints(sk, Um, { size: 2, depth: true })
      mutObjs.push(a, b)
      muts.push({ U: Um, t0: rand(), dur: 0.06 + rand() * 0.07, blink: rand() * 50 })
    }
    // ember eyes: a fixed size on screen whatever the distance (the hottest points of the frame), hidden by buildings
    const eyeVis = new Array(24).fill(0)
    const eg = new BufferGeometry(); eg.setAttribute('position', new Float32BufferAttribute(eyeP, 3)); eg.setAttribute('mi', new Float32BufferAttribute(eyeM, 1))
    const eyes = new Points(eg, new ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: true, blending: AdditiveBlending, uniforms: { uVis: { value: eyeVis }, uPx: U.uPx },
      vertexShader: 'attribute float mi; uniform float uVis[24]; uniform float uPx; varying float vA; void main(){ vA = uVis[int(mi + 0.5)]; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = vA > 0.01 ? 9.0 * uPx : 0.0; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying float vA; void main(){ vec2 q = gl_PointCoord - 0.5; float r = length(q) * 2.0; if (r > 1.0) discard; float core = exp(-r * r * 22.0), glow = exp(-r * 4.0) * 0.35; gl_FragColor = vec4((vec3(1.0, 0.62, 0.25) * core * 1.4 + vec3(1.0, 0.28, 0.04) * glow) * vA, 1.0); }',
    }))
    eyes.frustumCulled = false; mutObjs.push(eyes)
    U.uAmb.value = 0.1
    U.uFillW.value = 0.05
    const Ue: KitU = { ...U, uLight: { value: 1 } }
    const lampH = halo(lampEmber, [1, 0.5, 0.2], 60, U, true)
    objs.push(
      strandMesh(lines, U, { lit: 0.8, fog: 0.013, depth: true }), strandMesh(trees, U, { lit: 0.8, fog: 0.013, depth: true }), dotPoints(dots, U, { size: 1.4, lit: 1, depth: true, fog: 0.015 }),
      fillMesh(ember, Ue, { mode: 'add', pop: 0, depth: true }), strandMesh(net, U, { lit: 0.5, fog: 0.013, depth: true }), dotPoints(net, U, { size: 1.5, depth: true, fog: 0.02 }), lampH.obj, ...mutObjs,
    )
    for (const o of objs) { o.frustumCulled = false; st.scene.add(o) }
    return (phase, p) => {
      const s = storyAt(phase, 0.1)
      U.uFront.value = s.front; U.uRetract.value = s.retract
      U.uLight.value = p.light; U.uThick.value = p.thick; U.uGlowK.value = p.glow
      // smouldering: slow, uneven breathing, never bright
      const br = (k: number) => 0.55 + 0.25 * Math.sin(phase * TAU * (3 + k) + k * 1.7) * Math.sin(phase * TAU * 7 + k)
      Ue.uLight.value = p.smoulder * p.light * br(0)
      lights.slice(0, 3).forEach((q, i) => setLight(U, i, q, [0.9 * p.smoulder * br(i), 0.35 * p.smoulder * br(i), 0.12 * p.smoulder * br(i)], 0.06))
      setLight(U, 3, lampEmber, [0.6 * p.smoulder * br(5), 0.28 * p.smoulder * br(5), 0.1 * p.smoulder * br(5)], 0.05)
      lampH.k.value = 0.5 * p.smoulder * br(5)
      for (const m of muts) {
        const t = ((phase - m.t0) % 1 + 1) % 1
        const v = smoothstep(0, 0.02, t) * (1 - smoothstep(m.dur - 0.02, m.dur, t))
        const blink = Math.sin(phase * TAU * 40 + m.blink) > -0.93 ? 1 : 0.1
        m.U.uLight.value = v * p.light * 0.8
        eyeVis[muts.indexOf(m)] = v * blink * p.eyes
      }
      // the walk round the ring: looking ahead and a little into the park, so the blocks slide by on one side
      const a = phase * TAU, R = RING + 1.5
      const pos: V3 = [Math.cos(a) * R, p.height + 0.04 * Math.sin(phase * TAU * 30), Math.sin(a) * R]
      const tan: V3 = [-Math.sin(a), 0, Math.cos(a)], inw: V3 = [-Math.cos(a), 0, -Math.sin(a)]
      cam.position.set(...pos)
      cam.lookAt(pos[0] + (tan[0] * 0.62 + inw[0] * 0.78) * 20, p.height + 5.5, pos[2] + (tan[2] * 0.62 + inw[2] * 0.78) * 20)
    }
  })
}
