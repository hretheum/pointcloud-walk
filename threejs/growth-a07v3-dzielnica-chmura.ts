// Direction 7, version 3, "The abandoned district as a scan": the dead estate of v2 rebuilt as a point cloud in the
// Park's "every dot is code" language (points sampled on real surfaces, shadow and lit colours, scan rings on the
// ground with scan shadows behind the blocks, a scan ring sweeping out from the walker, streaks along the walk), with
// far more architecture, all our own design in a Soviet-modernist spirit: large-panel blocks with joints, framed and
// mullioned windows (some panes broken), balconies with railings and clutter, entrance canopies, stairwell glass-block
// strips, rooftop letters, antennas and machine rooms, AC boxes, drainpipes, crumbling plaster, rebar at broken edges,
// fallen panels; lamp posts, benches, a concrete-shell bus stop, kiosks, the Ferris wheel and a bumper-car pavilion.
// The living layers are fine glowing lines on top: mycelium over the ground, facades and the wheel, and plants
// breaking through the asphalt, so the two read apart. A few windows and one lamp smoulder; mutants with ember eyes
// appear in dark windows. Portrait screens get a higher camera looking across the park, so the district reads in
// layers.
import { BoxGeometry, Mesh, MeshBasicMaterial, CircleGeometry, type Object3D } from 'three'
import type { Knob } from './forms-params'
import type { Props } from './forms-common'
import { mountKit, Sketch, colonize, cords, hyphae, smoothTree, strandMesh, fillMesh, dotPoints, halo, backdrop, storyAt, setLight, drawMask, maskAt, makeRand, vnoise, TAU, type Node, type V3, type RGB, type KitU } from './growth-kit'
import { Cloud, cloudObjects, mutants, type CloudU, type WinRef } from './growth-district'

export const knobs: Knob[] = [
  { key: 'loop', label: 'Okrążenie dzielnicy (s)', def: 60, min: 20, max: 160, step: 1 },
  { key: 'detail', label: 'Jakość: gęstość chmury punktów', def: 1, min: 0.2, max: 2.5, step: 0.05, rebuild: true },
  { key: 'gain', label: 'Jasność punktów', def: 0.85, min: 0.2, max: 3, step: 0.05 },
  { key: 'streak', label: 'Smugi ruchu', def: 1, min: 0, max: 3, step: 0.05 },
  { key: 'scan', label: 'Fala skanu', def: 1, min: 0, max: 2, step: 0.05 },
  { key: 'light', label: 'Jasność nici (grzybnia, rośliny)', def: 1, min: 0.3, max: 2.5, step: 0.05 },
  { key: 'veins', label: 'Grzybnia (gęstość)', def: 1, min: 0.3, max: 2.5, step: 0.05, rebuild: true },
  { key: 'plants', label: 'Rośliny przebijające asfalt', def: 1, min: 0, max: 2.5, step: 0.05, rebuild: true },
  { key: 'embers', label: 'Tlące się okna', def: 5, min: 0, max: 14, step: 1, rebuild: true },
  { key: 'smoulder', label: 'Siła tlenia', def: 1, min: 0, max: 3, step: 0.05 },
  { key: 'mutants', label: 'Mutanci w oknach', def: 12, min: 0, max: 24, step: 1, rebuild: true },
  { key: 'eyes', label: 'Żar oczu', def: 1, min: 0, max: 3, step: 0.05 },
  { key: 'height', label: 'Wysokość kamery, poziomy ekran (m)', def: 3.4, min: 1.6, max: 30, step: 0.1 },
  { key: 'tall', label: 'Wysokość kamery, pionowy ekran (m)', def: 15, min: 3, max: 40, step: 0.5 },
  { key: 'thick', label: 'Grubość nici', def: 1, min: 0.4, max: 3, step: 0.05 },
  { key: 'seed', label: 'Ziarno', def: 17, min: 1, max: 99, step: 1, rebuild: true },
]

const RING = 38, ROAD_IN = 33, ROAD_OUT = 43
const MOON: V3 = [-0.45, 0.75, 0.48]
interface Face { o: V3; u: V3; n: V3; w: number; h: number; front: boolean; near: boolean }
interface Win extends WinRef { face: Face }

export function mountA07v3(canvas: HTMLCanvasElement, getProps: () => Props, opts: { capture?: boolean } = {}) {
  return mountKit(canvas, getProps, { ...opts, background: 0x010204 }, (st) => {
    const T0 = performance.now()
    const P = getProps(), rand = makeRand(P.seed)
    const small = Math.min(window.innerWidth || 1024, window.innerHeight || 1024) < 500
    const cl = new Cloud(rand, P.detail * (small && !opts.capture ? 0.4 : 1))
    const cam = st.persp(60, 44)
    const U = st.U
    st.scene.add(backdrop('vec2 c = floor(uv * uRes / 3.0); float s = step(0.998, h21(c)) * h21(c + 5.0); col = mix(vec3(0.03, 0.035, 0.05), vec3(0.004, 0.005, 0.012), smoothstep(0.35, 0.9, uv.y)) + vec3(0.6, 0.65, 0.8) * s * smoothstep(0.55, 0.9, uv.y) * 0.6;', U))
    const occ = new MeshBasicMaterial({ color: 0x000000 })
    const objs: Object3D[] = []
    const gr = new Mesh(new CircleGeometry(400, 64), occ); gr.rotation.x = -Math.PI / 2; gr.position.y = -0.03; objs.push(gr)
    const add = (a: V3, b: V3, k: number): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
    const sc = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
    const at = (f: Face, u: number, v: number, d = 0): V3 => [f.o[0] + f.u[0] * u + f.n[0] * d, f.o[1] + v, f.o[2] + f.u[2] * u + f.n[2] * d]
    const Y: V3 = [0, 1, 0]
    // colours: concrete between shadow and moonlit by the face normal, stained in vertical streaks, darker at the foot
    const lam = (n: V3) => Math.max(0, n[0] * MOON[0] + n[1] * MOON[1] + n[2] * MOON[2])
    const concrete = (n: V3, x: number, y: number, z: number): RGB => {
      const l = 0.35 + 0.65 * lam(n), stain = 0.75 + 0.35 * vnoise(x * 0.9 + z * 0.9, y * 0.08, 3), foot = 0.6 + 0.4 * Math.min(1, y / 3)
      const k = l * stain * foot * 0.22
      return [k * 1.0, k * 1.0, k * 1.04]
    }
    const RUST: RGB = [0.13, 0.08, 0.06], METAL: RGB = [0.15, 0.16, 0.18], GLASS: RGB = [0.06, 0.1, 0.11], PLASTER: RGB = [0.17, 0.15, 0.12]
    const plants = new Sketch()
    const PL: RGB = [0.55, 0.82, 0.45]
    const tuft = (p: V3, h: number, g = -1) => { for (let k = 0; k < 5 + Math.floor(rand() * 5); k++) { const a = rand() * TAU, l = h * (0.5 + rand() * 0.7), b: V3 = [p[0] + Math.cos(a) * l * 0.35, p[1] + l, p[2] + Math.sin(a) * l * 0.35]; plants.line([p, [p[0] + (b[0] - p[0]) * 0.5, p[1] + l * 0.6, p[2] + (b[2] - p[2]) * 0.5], b], g, g < 0 ? g : g + 0.02, 0.7, 0.2, PL, 0.6) } }
    const faces: Face[] = [], wins: Win[] = [], blocks: { C: V3; X: V3; Z: V3; W: number; D: number; near: boolean }[] = []
    // rooftop letters: our own words rasterized into a dot grid
    const letterMask = (word: string) => drawMask(48 * word.length, 64, (c) => { c.font = 'bold 60px Arial, sans-serif'; c.textBaseline = 'top'; c.fillStyle = '#000'; c.fillText(word, 2, 2) })
    const WORDS = ['ZORZA', 'WIOSNA', 'ODRA', 'ŚWIT']
    // ---- a block: occluder, faces with panels, joints, windows, balconies, stairwell strip, canopy, pipes, AC, decay
    const block = (cx: number, cz: number, ang: number, W: number, D: number, floors: number, near: boolean, word?: string) => {
      const H = floors * 2.8, X: V3 = [-Math.sin(ang), 0, Math.cos(ang)], Z: V3 = [Math.cos(ang), 0, Math.sin(ang)], C: V3 = [cx, 0, cz]
      const box = new Mesh(new BoxGeometry(W - 0.5, H - 0.2, D - 0.5), occ)
      box.position.set(cx, (H - 0.2) / 2, cz); box.lookAt(cx + Z[0], (H - 0.2) / 2, cz + Z[2]); objs.push(box)
      blocks.push({ C, X, Z, W, D, near })
      const fl: Face[] = [
        { o: add(add(C, Z, -D / 2), X, -W / 2), u: X, n: sc(Z, -1), w: W, h: H, front: true, near },
        { o: add(add(C, Z, D / 2), X, W / 2), u: sc(X, -1), n: Z, w: W, h: H, front: false, near },
        { o: add(add(C, X, W / 2), Z, -D / 2), u: Z, n: X, w: D, h: H, front: false, near },
        { o: add(add(C, X, -W / 2), Z, D / 2), u: sc(Z, -1), n: sc(X, -1), w: D, h: H, front: false, near },
      ]
      for (const f of fl) {
        faces.push(f)
        const dens = !near ? 3 : f.front ? 34 : f === fl[1] ? 2 : 16
        const cols = Math.max(1, Math.round(f.w / 3.2)), cw = f.w / cols
        const stair = f.front && near && cols >= 4 ? Math.floor(cols / 2) : -1
        // decay: plaster patches and one broken panel per near front
        const patches = near ? Array.from({ length: 3 + Math.floor(rand() * 4) }, () => ({ u: rand() * f.w, v: rand() * H, ru: 0.6 + rand() * 1.6, rv: 0.4 + rand() * 1.2 })) : []
        const broken = near && rand() < 0.75 ? { c: Math.floor(rand() * cols), k: Math.floor(1 + rand() * (floors - 1)) } : null
        const winOf = (u: number, v: number) => { const c = Math.floor(u / cw), k = Math.floor(v / 2.8), uc = (c + 0.5) * cw, vc = k * 2.8 + 1.45, w = Math.min(1.5, cw * 0.55); return Math.abs(u - uc) < w / 2 && Math.abs(v - vc) < 0.675 && !(k === 0 && c === stair) && !(c === stair && k > 0 && Math.abs(u - uc) < 0.5) }
        const stairOf = (u: number, v: number) => stair >= 0 && Math.floor(u / cw) === stair && v > 2.8 && Math.abs(u - (stair + 0.5) * cw) < 0.55
        const brokenOf = (u: number, v: number) => broken !== null && Math.floor(u / cw) === broken.c && Math.floor(v / 2.8) === broken.k && vnoise(u * 3, v * 3, 1) > 0.2
        cl.quad(f.o, sc(f.u, f.w), [0, H, 0], dens, (s, t) => {
          const u = s * f.w, v = t * H, x = f.o[0] + f.u[0] * u, z = f.o[2] + f.u[2] * u
          const base = concrete(f.n, x, v, z)
          for (const pa of patches) if (((u - pa.u) / pa.ru) ** 2 + ((v - pa.v) / pa.rv) ** 2 < 1) return [PLASTER[0] * (0.5 + lam(f.n)), PLASTER[1] * (0.5 + lam(f.n)), PLASTER[2] * (0.5 + lam(f.n))]
          return base
        }, (s, t) => {
          const u = s * f.w, v = t * H
          // panel joints: a 6 cm gap every panel
          if (near && (Math.abs(u / cw - Math.round(u / cw)) * cw < 0.03 || Math.abs(v / 2.8 - Math.round(v / 2.8)) * 2.8 < 0.03)) return false
          if (near && (winOf(u, v) || stairOf(u, v) || brokenOf(u, v))) return false
          for (const pa of patches) if (((u - pa.u) / pa.ru) ** 2 + ((v - pa.v) / pa.rv) ** 2 < 1 && rand() < 0.35) return false
          return true
        }, 0.03, f.n)
        // roof edge and parapet
        cl.quad(at(f, 0, H, 0), sc(f.u, f.w), [0, 0.6, 0], dens * 0.8, (s, t) => concrete(f.n, 0, H, 0))
        cl.rod(at(f, 0, H + 0.6, 0), at(f, f.w, H + 0.6, 0), 30, concrete(Y, 0, H, 0))
        if (!near) continue
        // joints as faint recessed lines
        for (let c = 1; c < cols; c++) cl.rod(at(f, c * cw, 0, -0.04), at(f, c * cw, H, -0.04), 14, sc(concrete(f.n, 0, 5, 0), 0.5), 0.01)
        for (let k = 1; k <= floors; k++) cl.rod(at(f, 0, k * 2.8, -0.04), at(f, f.w, k * 2.8, -0.04), 14, sc(concrete(f.n, 0, 5, 0), 0.5), 0.01)
        // windows: frames, mullions, reveals, sills, glass (some broken)
        if (dens > 20) for (let k = 0; k < floors; k++) for (let c = 0; c < cols; c++) {
          if (c === stair) continue
          if (broken && broken.c === c && broken.k === k) continue
          const uc = (c + 0.5) * cw, vc = k * 2.8 + 1.45, w = Math.min(1.5, cw * 0.55), h = 1.35
          const win: Win = { face: f, at: (u, v, d) => at(f, u, v, d), uc, vc, w, h }
          wins.push(win)
          const fr: RGB = sc(concrete(f.n, 0, 6, 0), 1.25) as RGB, d0 = -0.06
          const q = (a: number, b: number, d = d0) => at(f, uc + (a * w) / 2, vc + (b * h) / 2, d)
          cl.rod(q(-1, -1), q(1, -1), 34, fr); cl.rod(q(1, -1), q(1, 1), 34, fr); cl.rod(q(1, 1), q(-1, 1), 34, fr); cl.rod(q(-1, 1), q(-1, -1), 34, fr)
          cl.rod(q(0, -1), q(0, 1), 28, fr); cl.rod(q(-1, 0.3), q(1, 0.3), 26, fr)
          for (const [a, b] of [[-1, -1], [1, -1]] as [number, number][]) cl.rod(q(a, b, 0), q(a, b, -0.22), 25, sc(fr, 0.6) as RGB)
          cl.quad(q(-1.15, -1, 0.12), sc(f.u, w * 1.15), sc(f.n, -0.18), 140, () => sc(fr, 1.2) as RGB)
          const shattered = rand() < 0.42, seed = rand() * 9
          cl.quad(q(-1, -1, -0.2), sc(f.u, w), [0, h, 0], 28, () => GLASS, (s, t) => !shattered || (t < 0.25 + 0.5 * Math.abs(Math.sin(s * 7 + seed)) * (1 - t) && s < 0.9))
          // AC box under some windows, a drip line below
          if (f.front && k > 0 && rand() < 0.07) { const b = at(f, uc + 0.35, vc - 1.05, 0.22); cl.box(b, f.u, f.n, 0.8, 0.5, 0.36, 160, METAL); cl.rod(at(f, uc + 0.6, vc - 1.3, 0.1), at(f, uc + 0.6, vc - 2.6, 0.1), 30, RUST, 0.01) }
          // balconies on chosen columns of the front, with railings and clutter
          if (f.front && k > 0 && (c === 1 || c === cols - 2 || (cols > 8 && c === 4))) {
            const y0 = k * 2.8 + 0.05, a0 = uc - cw * 0.47, dB = 1.15, slab = sc(concrete(Y, 0, y0, 0), 1.1) as RGB
            cl.quad(at(f, a0, y0, 0), sc(f.u, cw * 0.94), sc(f.n, dB), 120, () => slab)
            cl.quad(at(f, a0, y0 - 0.15, dB), sc(f.u, cw * 0.94), [0, 0.15, 0], 160, () => slab)
            // railing: corrugated panel (vertical ribs), top rail, side bars
            cl.quad(at(f, a0, y0, dB), sc(f.u, cw * 0.94), [0, 1.0, 0], 110, () => METAL, (s) => (s * cw * 0.94 * 9) % 1 < 0.45)
            cl.rod(at(f, a0, y0 + 1.02, dB), at(f, a0 + cw * 0.94, y0 + 1.02, dB), 50, METAL)
            for (const e of [a0, a0 + cw * 0.94]) { cl.rod(at(f, e, y0 + 1.02, 0), at(f, e, y0 + 1.02, dB), 40, METAL); cl.rod(at(f, e, y0, dB), at(f, e, y0 + 1.02, dB), 30, RUST) }
            const r = rand()
            if (r < 0.3) cl.box(at(f, a0 + 0.5, y0 + 0.25, 0.6), f.u, f.n, 0.55, 0.5, 0.45, 220, sc(PLASTER, 0.8) as RGB)
            else if (r < 0.55) { const s0 = at(f, a0 + 0.3, y0 + 1.55, 0.2), s1 = at(f, a0 + cw * 0.9, y0 + 1.55, 0.2); cl.rod(s0, s1, 40, METAL, 0.005); for (let j = 0; j < 3; j++) { const u0 = 0.25 + j * 0.25; cl.quad(add(add(s0, sc(f.u, cw * 0.6 * u0), 1), [0, -0.55, 0], 1), sc(f.u, 0.35), [0, 0.55, 0], 160, () => [0.18, 0.17, 0.2]) } }
            else if (r < 0.75) { for (let j = 0; j < 3; j++) { const pp = at(f, a0 + 0.4 + j * 0.45, y0 + 0.05, 0.9); cl.circle([pp[0], pp[1] + 0.15, pp[2]], f.u, f.n, 0.14, 120, [0.12, 0.08, 0.06], 0.03); tuft([pp[0], pp[1] + 0.3, pp[2]], 0.4) } }
            else { const pp = at(f, a0 + cw * 0.5, y0, 0.6); for (const [a, b] of [[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2]]) cl.rod(add(add(pp, f.u, a), f.n, b), add(add(add(pp, f.u, a), f.n, b), Y, 0.45), 40, METAL); cl.quad(add(add(add(pp, f.u, -0.22), f.n, -0.22), Y, 0.45), sc(f.u, 0.44), sc(f.n, 0.44), 200, () => METAL) }
            if (rand() < 0.3) tuft(at(f, a0 + rand() * cw * 0.9, y0 + 0.02, 0.4 + rand() * 0.6), 0.5 + rand() * 0.6)
          }
        }
        // stairwell: a vertical strip of glass blocks
        if (stair >= 0) {
          const uc = (stair + 0.5) * cw
          for (let v = 3.0; v < H - 0.3; v += 0.33) for (let u = -0.5; u < 0.5; u += 0.33) { const a = at(f, uc + u, v, -0.05); cl.rod(a, add(a, f.u, 0.3), 26, [0.05, 0.065, 0.065], 0.005); cl.rod(a, add(a, Y, 0.3), 26, [0.05, 0.065, 0.065], 0.005) }
          // entrance: canopy slab on two posts, steps, a door frame
          cl.quad(at(f, uc - 1.6, 2.6, 0), sc(f.u, 3.2), sc(f.n, 1.8), 160, () => sc(concrete(Y, 0, 3, 0), 1.2) as RGB)
          cl.quad(at(f, uc - 1.6, 2.45, 1.8), sc(f.u, 3.2), [0, 0.15, 0], 200, () => concrete(f.n, 0, 3, 0))
          for (const s of [-1.5, 1.5]) cl.rod(at(f, uc + s, 0, 1.7), at(f, uc + s, 2.45, 1.7), 50, METAL, 0.06)
          for (let j = 0; j < 3; j++) cl.quad(at(f, uc - 1.2, 0.15 * (j + 1), 1.2 - j * 0.35), sc(f.u, 2.4), sc(f.n, 0.35), 150, () => concrete(Y, 0, 0.2, 0))
          for (const s of [-0.7, 0.7]) cl.rod(at(f, uc + s, 0.45, -0.05), at(f, uc + s, 2.4, -0.05), 50, METAL)
          cl.rod(at(f, uc - 0.7, 2.4, -0.05), at(f, uc + 0.7, 2.4, -0.05), 50, METAL)
        }
        // drainpipes at both ends with brackets; one pipe broken off
        for (const u of [0.35, f.w - 0.35]) {
          const gap = rand() < 0.3 ? 2.8 * Math.floor(1 + rand() * (floors - 1)) : -10
          cl.rod(at(f, u, 0.3, 0.12), at(f, u, Math.min(H, gap > 0 ? gap : H), 0.12), 22, METAL, 0.1)
          if (gap > 0) cl.rod(at(f, u, gap + 1.2, 0.12), at(f, u, H, 0.12), 22, METAL, 0.1)
          for (let v = 1.4; v < H; v += 2.8) cl.rod(at(f, u, v, 0), at(f, u, v, 0.14), 40, RUST)
        }
        // the broken panel: rebar poking out of the hole, the panel fallen at the foot with rubble
        if (broken) {
          const u0 = broken.c * cw, v0 = broken.k * 2.8
          for (let j = 0; j < 10; j++) {
            const side = j % 4, t = rand(), base = side === 0 ? at(f, u0 + t * cw, v0, -0.05) : side === 1 ? at(f, u0 + t * cw, v0 + 2.8, -0.05) : side === 2 ? at(f, u0, v0 + t * 2.8, -0.05) : at(f, u0 + cw, v0 + t * 2.8, -0.05)
            const dir: V3 = side === 0 ? [0, 1, 0] : side === 1 ? [0, -1, 0] : side === 2 ? f.u : sc(f.u, -1)
            const l = 0.3 + rand() * 0.6, mid = add(add(base, dir, l * 0.6), f.n, 0.1 + rand() * 0.2), tip = add(add(mid, dir, l * 0.4), Y, -0.2 * rand())
            cl.rod(base, mid, 90, RUST, 0.01); cl.rod(mid, tip, 90, RUST, 0.01)
          }
          const fallU = u0 + cw / 2, foot = at(f, fallU, 0, 2.2 + rand() * 1.5), tilt = 0.25 + rand() * 0.3
          cl.quad(add(add(foot, f.u, -cw / 2), f.n, -1.2), sc(f.u, cw), add(sc(f.n, 2.6), [0, 2.6 * Math.sin(tilt), 0], 1), 80, () => concrete(Y, 0, 1, 0))
          for (let j = 0; j < 260 * cl.k; j++) { const r = Math.pow(rand(), 0.6) * 2.2, a = rand() * TAU; cl.pt([foot[0] + Math.cos(a) * r, Math.max(0.02, (1 - r / 2.2) * 0.5 * rand()), foot[2] + Math.sin(a) * r], sc(PLASTER, 0.7) as RGB) }
        }
      }
      if (!near) return
      // roof: machine room on towers, antennas, vent stacks, sometimes letters on a lattice frame
      const top: V3 = [cx, H + 0.6, cz]
      if (W < 16) cl.box(add(top, Y, 1.4), X, Z, 4, 2.8, 4, 70, concrete(MOON, 0, H, 0))
      for (let a = 0; a < 3 + Math.floor(rand() * 5); a++) {
        const p = add(add(top, X, (rand() - 0.5) * (W - 3)), Z, (rand() - 0.5) * (D - 3)), h = 2 + rand() * 3
        cl.rod(p, add(p, Y, h), 50, METAL, 0.02)
        for (let b = 0; b < 3 + Math.floor(rand() * 3); b++) { const y = h * (0.55 + b * 0.12), l = 0.9 - b * 0.12, dir: V3 = [Math.cos(a + 1), 0, Math.sin(a + 1)]; cl.rod(add(add(p, Y, y), dir, -l / 2), add(add(p, Y, y), dir, l / 2), 60, METAL, 0.01) }
      }
      for (let v = 0; v < 2; v++) { const p = add(add(top, X, (rand() - 0.5) * (W - 4)), Z, (rand() - 0.5) * (D - 4)); cl.circle(add(p, Y, 0.6), X, Z, 0.25, 90, METAL, 0.04); cl.circle(add(p, Y, 0.05), X, Z, 0.25, 60, METAL, 0.04) }
      if (word) {
        const m = letterMask(word), lw = word.length * 2.0, lh = 2.6, base = add(add(top, Z, -D / 2 + 0.8), Y, 0.4), o = add(base, X, -lw / 2)
        // lattice frame behind the letters
        for (let x = 0; x <= lw; x += 1.0) { cl.rod(add(add(o, X, x), Z, 0.4), add(add(add(o, X, x), Z, 0.4), Y, lh + 0.3), 40, RUST); if (x < lw) cl.rod(add(add(o, X, x), Z, 0.4), add(add(add(o, X, x + 1), Z, 0.4), Y, lh), 30, RUST) }
        const fallen = Math.floor(rand() * word.length)
        for (let i = 0; i < 2600 * cl.k * word.length / 5; i++) {
          const s = rand(), t = rand()
          if (maskAt(m, s * m.w, (1 - t) * m.h) < 0.5) continue
          const li = Math.floor(s * word.length)
          let p = add(add(o, X, s * lw), Y, t * lh)
          if (li === fallen) p = add(add(add(o, X, s * lw), Z, -t * lh * 0.9), Y, t * lh * 0.25)
          cl.pt(p, [0.34, 0.3, 0.27])
        }
      }
      if (rand() < 0.6) tuft(add(add(top, X, (rand() - 0.5) * W * 0.7), Z, (rand() - 0.5) * D * 0.6), 0.9)
    }
    // the estate
    let wi = 0
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + (rand() - 0.5) * 0.08, tower = i % 2 === 1
      block(Math.cos(a) * (tower ? 53 : 56), Math.sin(a) * (tower ? 53 : 56), a, tower ? 14 : 22, tower ? 14 : 11, tower ? 13 + Math.floor(rand() * 4) : 5 + Math.floor(rand() * 5), true, i % 3 === 0 ? WORDS[wi++ % WORDS.length] : undefined)
    }
    for (let i = 0; i < 16; i++) { const a = ((i + 0.5) / 16) * TAU, Rb = 98 + rand() * 18; block(Math.cos(a) * Rb, Math.sin(a) * Rb, a, 26 + rand() * 14, 12, 8 + Math.floor(rand() * 8), false) }
    // ---- ground: scan rings around stations along the ring street, scan shadows behind the near blocks
    const stations: V3[] = Array.from({ length: 36 }, (_, i) => [Math.cos((i / 36) * TAU) * RING, 1.5, Math.sin((i / 36) * TAU) * RING])
    const nearB = blocks.filter((b) => b.near)
    const shadowed = (x: number, z: number, s: V3) => nearB.some((b) => {
      // segment station -> point against the block's footprint (in block coordinates)
      const toL = (px: number, pz: number) => [(px - b.C[0]) * b.X[0] + (pz - b.C[2]) * b.X[2], (px - b.C[0]) * b.Z[0] + (pz - b.C[2]) * b.Z[2]]
      const [ax, az] = toL(s[0], s[2]), [bx, bz] = toL(x, z)
      let t0 = 0, t1 = 1
      for (const [p, d, lim] of [[ax, bx - ax, b.W / 2], [az, bz - az, b.D / 2]] as [number, number, number][]) {
        if (Math.abs(d) < 1e-6) { if (Math.abs(p) > lim) return false; continue }
        let ta = (-lim - p) / d, tb = (lim - p) / d; if (ta > tb) [ta, tb] = [tb, ta]
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) return false
      }
      return t1 < 0.999
    })
    const asphalt = (R: number) => R > ROAD_IN && R < ROAD_OUT
    const cracks: V3[][] = []
    for (let i = 0; i < 46; i++) { const a = rand() * TAU, R = ROAD_IN + 1 + rand() * 8; let p: V3 = [Math.cos(a) * R, 0.01, Math.sin(a) * R]; const line: V3[] = [p]; for (let k = 0; k < 7; k++) { p = [p[0] + (rand() - 0.5) * 1.4, 0.01, p[2] + (rand() - 0.5) * 1.4]; line.push(p) } cracks.push(line) }
    const nearCrack = (x: number, z: number) => cracks.some((l) => l.some((q) => Math.abs(q[0] - x) < 0.12 && Math.abs(q[2] - z) < 0.12))
    const groundCol = (x: number, z: number, ringK: number): RGB => {
      const R = Math.hypot(x, z), k = 0.09 * ringK
      if (asphalt(R)) { const mark = Math.abs(R - RING) < 0.08 && Math.floor(Math.atan2(z, x) * RING / 3) % 2 === 0; return mark ? [0.32, 0.3, 0.24] : [k * 0.9, k * 0.9, k * 0.95] }
      if (R > ROAD_OUT && R < ROAD_OUT + 3.5 || R < ROAD_IN && R > ROAD_IN - 2.5) return [k * 1.2, k * 1.15, k * 1.05]
      return [k * 0.75, k * 1.1, k * 0.7]
    }
    for (const s of stations) for (let ring = 1; ring < 24; ring++) {
      const r = 0.4 * Math.pow(ring, 1.18), n = Math.round(r * 9 * cl.k)
      for (let i = 0; i < n; i++) {
        const a = rand() * TAU, x = s[0] + Math.cos(a) * r + (rand() - 0.5) * 0.05, z = s[2] + Math.sin(a) * r + (rand() - 0.5) * 0.05
        if (nearCrack(x, z) && asphalt(Math.hypot(x, z))) continue
        if (r > 3 && shadowed(x, z, s) && rand() < 0.93) continue
        cl.pt([x, 0.02, z], groundCol(x, z, 1.05 - ring * 0.025))
      }
    }
    for (let i = 0; i < 30000 * cl.k; i++) { const a = rand() * TAU, R = Math.sqrt(rand()) * 90, x = Math.cos(a) * R, z = Math.sin(a) * R; cl.pt([x, 0.02, z], groundCol(x, z, 0.6)) }
    // plants breaking through the asphalt: grass along the cracks, saplings here and there
    for (const l of cracks) for (const q of l) if (rand() < 0.55 * P.plants) tuft(q, 0.25 + rand() * 0.45)
    const sapling = (x: number, z: number, h: number, g = -1) => {
      const tn: Node[] = [{ p: [x, 0, z], parent: -1, d: 0, kids: 0 }]
      for (let y = 0.3; y < h * 0.4; y += 0.3) tn.push({ p: [x + Math.sin(y) * 0.05, y, z], parent: tn.length - 1, d: 0, kids: 0 })
      const ta: V3[] = []
      for (let i = 0; i < 80 + h * 15; i++) { const u = rand() * 2 - 1, v = rand() * 2 - 1, w = rand() * 2 - 1; if (u * u + v * v + w * w < 1) ta.push([x + u * h * 0.35, h * 0.65 + v * h * 0.3, z + w * h * 0.35]) }
      colonize(tn, tn.length - 1, ta, { infl: h * 0.5, kill: h * 0.07, step: h * 0.05, iters: 80, wobble: 0.7, rand })
      const s0 = plants.E.length
      cords(plants, tn, { col: () => [0.5, 0.78, 0.42], emit: () => 0.4, radius: 4, maxK: 4 })
      for (let i = s0 * 2; i < plants.G.length; i++) plants.G[i] = g
    }
    for (let i = 0; i < 14 * P.plants; i++) { const a = rand() * TAU, R = ROAD_IN + 0.5 + rand() * 9.5; sapling(Math.cos(a) * R, Math.sin(a) * R, 1.5 + rand() * 2.5) }
    for (let i = 0; i < 16; i++) { const a = rand() * TAU, R = 6 + rand() * 23, x = Math.cos(a) * R, z = Math.sin(a) * R; if (Math.hypot(x + 4, z - 3) > 10 && Math.hypot(x - 13, z + 9) > 10) sapling(x, z, 7 + rand() * 6) }
    for (let i = 0; i < 260 * P.plants; i++) { const a = rand() * TAU, R = Math.sqrt(rand()) * 75; if (!asphalt(R)) tuft([Math.cos(a) * R, 0, Math.sin(a) * R], 0.3 + rand() * 0.5) }
    // ---- street furniture as points
    const lampPos: V3[] = []
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU + 0.1, R = ROAD_OUT + 1.6, c = Math.cos(a), s = Math.sin(a), lean = (rand() - 0.5) * 0.35
      const base: V3 = [c * R, 0, s * R], top: V3 = [c * R + lean, 7, s * R]
      cl.rod(base, top, 60, METAL, 0.12); cl.rod(base, [c * R, 0.6, s * R], 60, METAL, 0.3)
      const head: V3 = [c * (R - 2) + lean, 7.25, s * (R - 2)]
      cl.rod(top, [c * (R - 1) + lean, 7.35, s * (R - 1)], 60, METAL, 0.05); cl.rod([c * (R - 1) + lean, 7.35, s * (R - 1)], head, 60, METAL, 0.05)
      cl.box([head[0], 7.15, head[2]], [-s, 0, c], [c, 0, s], 0.35, 0.18, 0.7, 500, METAL)
      lampPos.push([head[0], 7.0, head[2]])
      if (i % 3 === 0) { // a bench beside every third lamp
        const bc = add([c * (R + 1.2), 0, s * (R + 1.2)], [-s, 0, c], 2.5), T: V3 = [-s, 0, c], N: V3 = [c, 0, s]
        for (let j = 0; j < 4; j++) cl.rod(add(add(bc, T, -0.9), [N[0] * j * 0.12, 0.45, N[2] * j * 0.12], 1), add(add(bc, T, 0.9), [N[0] * j * 0.12, 0.45, N[2] * j * 0.12], 1), 90, [0.2, 0.15, 0.1], 0.02)
        for (let j = 0; j < 3; j++) cl.rod(add(add(bc, T, -0.9), [N[0] * 0.45, 0.6 + j * 0.13, N[2] * 0.45], 1), add(add(bc, T, 0.9), [N[0] * 0.45, 0.6 + j * 0.13, N[2] * 0.45], 1), 90, [0.2, 0.15, 0.1], 0.02)
        for (const t of [-0.8, 0.8]) cl.rod(add(bc, T, t), add(add(bc, T, t), Y, 0.45), 60, METAL)
      }
    }
    // the bus stop: a concrete shell (a quarter of a cylinder) with a bench and a sign
    {
      const a = 0.42, c = Math.cos(a), s = Math.sin(a), C: V3 = [c * (ROAD_OUT + 2.3), 0, s * (ROAD_OUT + 2.3)], T: V3 = [-s, 0, c], N: V3 = [c, 0, s]
      for (let i = 0; i < 9000 * cl.k; i++) { const t = rand() * Math.PI * 0.55, u = (rand() - 0.5) * 6, r = 2.6; cl.pt(add(add(add(C, T, u), N, Math.cos(t) * r * 0.5), Y, Math.sin(t) * r + 0.2), sc(concrete(add(N, Y, 0.5), 0, 2, 0), 1.2) as RGB) }
      for (let j = 0; j < 3; j++) cl.rod(add(add(C, T, -2.4), [N[0] * (0.1 + j * 0.12), 0.48, N[2] * (0.1 + j * 0.12)], 1), add(add(C, T, 2.4), [N[0] * (0.1 + j * 0.12), 0.48, N[2] * (0.1 + j * 0.12)], 1), 80, [0.2, 0.15, 0.1], 0.02)
      const sp = add(add(C, T, 3.6), N, -0.8)
      cl.rod(sp, add(sp, Y, 2.6), 60, METAL, 0.05); cl.quad(add(add(sp, Y, 2.2), T, -0.3), sc(T, 0.6), [0, 0.5, 0], 900, () => [0.25, 0.25, 0.2])
    }
    // kiosks: a box with a window band, a roof overhang and a sign
    for (const [a, R] of [[1.9, ROAD_OUT + 3.2], [3.55, ROAD_IN - 4]] as [number, number][]) {
      const c = Math.cos(a), s = Math.sin(a), C: V3 = [c * R, 1.3, s * R], T: V3 = [-s, 0, c], N: V3 = [c, 0, s]
      cl.box(C, T, N, 3, 2.6, 2.2, 140, sc(PLASTER, 0.75) as RGB, false)
      cl.quad(add(add(C, T, -1.4), [N[0] * -1.12, -0.1, N[2] * -1.12], 1), sc(T, 2.8), [0, 0.9, 0], 70, () => GLASS, (u) => (u * 8) % 1 > 0.08)
      cl.quad(add(add(C, T, -1.8), [N[0] * -1.6, 1.35, N[2] * -1.6], 1), sc(T, 3.6), sc(N, 3.2), 150, () => METAL)
      cl.box(add(C, Y, 1.7), T, N, 2.4, 0.5, 0.2, 400, [0.22, 0.18, 0.14])
    }
    // abandoned cars
    for (let k = 0; k < 4; k++) {
      const a = rand() * TAU, R = RING + (rand() - 0.5) * 6, c = Math.cos(a), s = Math.sin(a), yaw = (rand() - 0.5) * 0.7
      const T: V3 = [-s * Math.cos(yaw) + c * Math.sin(yaw), 0, c * Math.cos(yaw) + s * Math.sin(yaw)], N: V3 = [-T[2], 0, T[0]], C: V3 = [c * R, 0, s * R]
      cl.box(add(C, Y, 0.65), T, N, 4.2, 0.6, 1.7, 160, METAL); cl.box(add(add(C, Y, 1.2), T, -0.2), T, N, 2.2, 0.5, 1.55, 120, [0.1, 0.11, 0.12])
      for (const u of [-1.4, 1.4]) for (const v of [-0.85, 0.85]) cl.circle(add(add(add(C, T, u), N, v), Y, 0.33), T, Y, 0.32, 140, [0.06, 0.06, 0.06], 0.06)
    }
    // ---- the Ferris wheel (own design) as points: trussed double rim, spokes, hub, A-frame legs, gondolas
    const WC: V3 = [-4, 16, 3], WR = 13, wa = 0.7, WX: V3 = [Math.cos(wa), 0, Math.sin(wa)], WZ: V3 = [-Math.sin(wa), 0, Math.cos(wa)]
    const wp = (r: number, t: number, z: number): V3 => add(add([WC[0], WC[1] + Math.sin(t) * r, WC[2]], WX, Math.cos(t) * r), WZ, z)
    const WM: RGB = [0.12, 0.12, 0.13], wheelAttr: V3[] = []
    const wrod = (a: V3, b: V3, d = 40, r = 0.08) => { cl.rod(a, b, d, WM, r); for (let k = 0; k < 2; k++) { const t = rand(); wheelAttr.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]) } }
    for (const z of [-1.1, 1.1]) { cl.circle([WC[0] + WZ[0] * z, WC[1], WC[2] + WZ[2] * z], WX, Y, WR, 90, WM, 0.2); cl.circle([WC[0] + WZ[0] * z, WC[1], WC[2] + WZ[2] * z], WX, Y, WR - 1.2, 60, WM, 0.12) }
    for (let i = 0; i < 48; i++) { const t0 = (i / 48) * TAU, t1 = ((i + 1) / 48) * TAU; for (const z of [-1.1, 1.1]) wrod(wp(WR, t0, z), wp(WR - 1.2, t1, z), 30, 0.05); if (i % 2 === 0) wrod(wp(WR, t0, -1.1), wp(WR, t0, 1.1), 30, 0.05) }
    for (let i = 0; i < 24; i++) { const t = (i / 24) * TAU; for (const z of [-1.1, 1.1]) wrod(wp(0.9, t, z * 0.6), wp(WR - 1.2, t, z), 25, 0.04) }
    for (const z of [-1.3, 1.3]) cl.circle([WC[0] + WZ[0] * z, WC[1], WC[2] + WZ[2] * z], WX, Y, 0.9, 200, WM, 0.1)
    for (const z of [-3.5, 3.5]) for (const s of [-1, 1]) { const foot = add(add([WC[0], 0, WC[2]], WX, s * 7), WZ, z); wrod(foot, wp(0, 0, z * 0.45), 60, 0.35); wrod(add(foot, WX, -s * 0.8), wp(0, 0, z * 0.45), 50, 0.15) }
    for (let i = 0; i < 16; i++) {
      const t = (i / 16) * TAU + 0.1, hang = wp(WR, t, 0), c: V3 = [hang[0] + (rand() - 0.5) * 0.3, hang[1] - 2.3, hang[2]]
      cl.rod(hang, [c[0], c[1] + 1.0, c[2]], 40, WM, 0.04)
      // a cabin: a rounded shell with a window band and a cap
      for (let j = 0; j < 900 * cl.k; j++) {
        const th = rand() * TAU, ph = Math.acos(rand() * 2 - 1), x = Math.sin(ph) * Math.cos(th), yy = Math.cos(ph), z = Math.sin(ph) * Math.sin(th)
        if (yy > -0.1 && yy < 0.45 && rand() < 0.85) continue
        cl.pt(add(add([c[0], c[1] + yy * 1.0, c[2]], WX, x * 1.0), WZ, z * 0.85), yy > 0.45 ? [0.14, 0.1, 0.08] : [0.1, 0.1, 0.11])
      }
      wheelAttr.push(c)
    }
    // ---- the bumper-car pavilion: a floor plate, posts, a flat roof with a ceiling grid, cars on poles, a fence
    {
      const C: V3 = [14, 0, -10], a = 0.4, T: V3 = [Math.cos(a), 0, Math.sin(a)], N: V3 = [-Math.sin(a), 0, Math.cos(a)]
      cl.quad(add(add(C, T, -8), N, -5), sc(T, 16), sc(N, 10), 60, (s, t) => (((s * 16) | 0) + ((t * 10) | 0)) % 2 ? [0.12, 0.12, 0.13] : [0.16, 0.15, 0.15])
      for (const u of [-8, -2.7, 2.7, 8]) for (const v of [-5, 5]) cl.rod(add(add(C, T, u), N, v), add(add(add(C, T, u), N, v), Y, 4.2), 50, METAL, 0.12)
      cl.quad(add(add(add(C, T, -8.5), N, -5.5), Y, 4.3), sc(T, 17), sc(N, 11), 40, () => sc(METAL, 1.2) as RGB)
      for (let u = -8; u <= 8; u += 1) cl.rod(add(add(add(C, T, u), N, -5), Y, 4.1), add(add(add(C, T, u), N, 5), Y, 4.1), 25, RUST, 0.01)
      for (let k = 0; k < 6; k++) {
        const p = add(add(C, T, (rand() - 0.5) * 13), N, (rand() - 0.5) * 7), yaw = rand() * TAU, X2: V3 = [Math.cos(yaw), 0, Math.sin(yaw)], Z2: V3 = [-Math.sin(yaw), 0, Math.cos(yaw)]
        cl.box(add(p, Y, 0.4), X2, Z2, 2.0, 0.55, 1.3, 260, [0.24, 0.14, 0.12]); cl.circle(add(p, Y, 0.25), X2, Z2, 1.1, 120, [0.08, 0.08, 0.08], 0.08)
        cl.box(add(add(p, Y, 0.85), X2, -0.3), X2, Z2, 0.6, 0.4, 0.9, 260, [0.18, 0.12, 0.1]); cl.rod(add(add(p, Y, 0.7), X2, -0.8), add(add(p, Y, 4.1), X2, -0.8), 40, METAL, 0.02)
      }
      for (let u = -8; u < 8; u += 0.6) for (const v of [-5.3, 5.3]) cl.rod(add(add(C, T, u), N, v), add(add(add(C, T, u), N, v), Y, 1.0), 30, METAL, 0.02)
    }
    // ---- mycelium (fine glowing lines): the ground from the park, then facades and the wheel where it arrives
    const net = new Sketch()
    const myc = (y: number): RGB => { const t = Math.min(1, Math.max(0, y / 30)); return [0.92 - 0.3 * t, 0.8 + 0.1 * t, 0.55 + 0.3 * t] }
    const gn: Node[] = []
    for (const a of [0, 2.1, 4.2]) gn.push({ p: [WC[0] + Math.cos(a) * 4, 0.05, WC[2] + Math.sin(a) * 4], parent: -1, d: 0, kids: 0 })
    const ga: V3[] = []
    for (let i = 0; i < 2000 * P.veins; i++) { const a = rand() * TAU, R = Math.sqrt(rand()) * 72; ga.push([Math.cos(a) * R, 0.05, Math.sin(a) * R]) }
    const nearF = faces.filter((f) => f.near && f.w * f.h > 0)
    for (const f of nearF) for (let k = 0; k < 3; k++) ga.push(at(f, rand() * f.w, 0.05, 0.4))
    const flatG = (p: V3): V3 => [p[0], 0.05, p[2]]
    colonize(gn, 0, ga, { infl: 6, kill: 1.0, step: 0.7, iters: 400, wobble: 0.5, rand, flat: flatG })
    smoothTree(gn, 2, flatG)
    const arrive = (p: V3) => { let bd = Infinity, g = 0; for (let i = 0; i < gn.length; i += 2) { const d = Math.hypot(gn[i].p[0] - p[0], gn[i].p[2] - p[2]); if (d < bd) { bd = d; g = gn[i].d } } return g + bd }
    const sets: Node[][] = [gn]
    for (const f of nearF) {
      const off = 0.3, nA = Math.min(360, Math.round(f.w * f.h * 0.13 * P.veins)), fn: Node[] = []
      for (let s = 0; s < 2; s++) { const p = at(f, f.w * (0.2 + 0.6 * rand()), 0.05, off); fn.push({ p, parent: -1, d: arrive(p), kids: 0 }) }
      const fa: V3[] = []
      for (let i = 0; i < nA; i++) fa.push(at(f, rand() * f.w, Math.pow(rand(), 0.8) * f.h, off))
      const flat = (p: V3): V3 => { const dx = p[0] - f.o[0], dz = p[2] - f.o[2]; return at(f, Math.max(0, Math.min(f.w, dx * f.u[0] + dz * f.u[2])), Math.max(0.05, Math.min(f.h + 0.5, p[1])), off) }
      colonize(fn, 0, fa, { infl: 3.5, kill: 0.6, step: 0.4, iters: 220, wobble: 0.6, rand, flat })
      smoothTree(fn, 2, flat)
      sets.push(fn)
    }
    const wn: Node[] = []
    for (const z of [-3.5, 3.5]) for (const s of [-1, 1]) { const p = add(add([WC[0], 0.05, WC[2]], WX, s * 7), WZ, z); wn.push({ p, parent: -1, d: arrive(p), kids: 0 }) }
    colonize(wn, 0, wheelAttr.filter(() => rand() < 0.8 * Math.min(1.4, P.veins)), { infl: 4, kill: 0.6, step: 0.35, iters: 300, wobble: 0.5, rand })
    sets.push(wn)
    const dMax = Math.max(...sets.flatMap((s) => s.map((n) => n.d)))
    const hy = hyphae(net, rand, { curl: 1.0, step: 0.12 })
    for (const s of sets) {
      for (const n of s) n.d /= dMax
      cords(net, s, { col: (n) => myc(n.p[1]), emit: () => 0.8, radius: 7, maxK: 5 })
      for (const n of s) if (rand() < 0.2 * P.veins) { const a = rand() * TAU; hy.grow(n.p, [Math.cos(a), (rand() - 0.5) * (s === gn ? 0 : 1.5), Math.sin(a)], n.d, 0.4 + rand() * 1.0, 0.55, myc(n.p[1]), s === gn ? flatG : (p) => p, 2, 0.45, 0.004) }
    }
    // ---- a few windows smoulder (an uneven glow low in the window), one lamp too
    const ember = new Sketch()
    const frontW = wins.filter((w) => w.face.front)
    const lit: Win[] = []
    for (let i = 0; i < P.embers * 20 && lit.length < P.embers; i++) { const w = frontW[Math.floor(rand() * frontW.length)]; if (!lit.includes(w)) lit.push(w) }
    const lights: V3[] = []
    for (const w of lit) {
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => w.at(w.uc + (a * w.w) / 2, w.vc + (b * w.h) / 2, -0.19))
      const c: [number, number, number, number] = [1, 0.45, 0.16, 0.13]
      ember.tri(q[0], q[1], q[2], -1, c, q[0]); ember.tri(q[0], q[2], q[3], -1, c, q[0])
      const lo = [[-1, -1], [1, -1], [1, -0.2], [-1, -0.2]].map(([a, b]) => w.at(w.uc + (a * w.w) / 2, w.vc + (b * w.h) / 2, -0.18))
      ember.tri(lo[0], lo[1], lo[2], -1, [1, 0.35, 0.1, 0.16], lo[0]); ember.tri(lo[0], lo[2], lo[3], -1, [1, 0.35, 0.1, 0.16], lo[0])
      lights.push(w.at(w.uc, w.vc, 1.0))
    }
    const lampEmber = lampPos[Math.floor(rand() * lampPos.length)]
    const M = mutants(frontW.filter((w) => !lit.includes(w) && w.vc > 2), P.mutants, U, rand)
    // ---- assemble
    U.uAmb.value = 0.1
    U.uFillW.value = 0.05
    const CU: CloudU = { uGain: { value: 1 }, uScanO: { value: [0, 0, 0] }, uScanR: { value: 0 }, uVel: { value: [0, 0, 0] }, uFogK: { value: 0.016 }, uPx: U.uPx }
    const Ue: KitU = { ...U, uLight: { value: 1 } }
    const lampH = halo(lampEmber, [1, 0.5, 0.2], 60, U, true)
    objs.push(
      ...cloudObjects(cl, U, CU, small ? 0 : 2),
      fillMesh(ember, Ue, { mode: 'add', pop: 0, depth: true }), strandMesh(net, U, { lit: 0.4, fog: 0.013, depth: true }), dotPoints(net, U, { size: 1.5, depth: true, fog: 0.02 }),
      strandMesh(plants, U, { lit: 0.4, fog: 0.013, depth: true }), lampH.obj, ...M.objs,
    )
    for (const o of objs) { o.frustumCulled = false; st.scene.add(o) }
    ;(window as unknown as { __districtStats: unknown }).__districtStats = { points: cl.P.length / 3, strands: net.E.length + plants.E.length, buildMs: Math.round(performance.now() - T0) }
    return (phase, p) => {
      const s = storyAt(phase, 0.1)
      U.uFront.value = s.front; U.uRetract.value = s.retract
      U.uLight.value = p.light; U.uThick.value = p.thick; U.uGlowK.value = 0.8
      const br = (k: number) => 0.55 + 0.25 * Math.sin(phase * TAU * (3 + k) + k * 1.7) * Math.sin(phase * TAU * 7 + k)
      Ue.uLight.value = p.smoulder * br(0)
      lights.slice(0, 3).forEach((q, i) => setLight(U, i, q, [0.9 * p.smoulder * br(i), 0.35 * p.smoulder * br(i), 0.12 * p.smoulder * br(i)], 0.35))
      setLight(U, 3, lampEmber, [0.6 * p.smoulder * br(5), 0.28 * p.smoulder * br(5), 0.1 * p.smoulder * br(5)], 0.3)
      lampH.k.value = 0.5 * p.smoulder * br(5)
      M.update(phase, p.light, p.eyes)
      // the walk round the ring; portrait screens rise and look across the park, so the district reads in layers
      const { w, h } = st.size(), portrait = h > w * 1.15
      const a = phase * TAU, R = portrait ? RING + 5 : RING + 1.5, H = portrait ? p.tall : p.height
      const pos: V3 = [Math.cos(a) * R, H + 0.04 * Math.sin(phase * TAU * 30), Math.sin(a) * R]
      const tan: V3 = [-Math.sin(a), 0, Math.cos(a)], inw: V3 = [-Math.cos(a), 0, -Math.sin(a)]
      cam.position.set(...pos)
      if (portrait) cam.lookAt(pos[0] + (tan[0] * 0.3 + inw[0] * 0.95) * 30, H * 0.72, pos[2] + (tan[2] * 0.3 + inw[2] * 0.95) * 30)
      else cam.lookAt(pos[0] + (tan[0] * 0.62 + inw[0] * 0.78) * 20, H + 5.5, pos[2] + (tan[2] * 0.62 + inw[2] * 0.78) * 20)
      // the scan: a ring sweeping out from the walker four times a loop; streaks trail along the walk
      CU.uGain.value = p.gain; CU.uScanO.value = [pos[0], 0, pos[2]]; CU.uScanR.value = ((phase * 4) % 1) * 70 * (p.scan > 0 ? 1 : 0) + (p.scan > 0 ? 0 : 1e4)
      CU.uVel.value = [tan[0] * p.streak * 0.6, 0, tan[2] * p.streak * 0.6]
    }
  })
}
