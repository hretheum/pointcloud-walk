// Direction 7, "Pripyat overgrows": an abandoned large-panel block at night (eleven floors, a homage to the prefab
// housing of the era, drawn from a rule). Mycelium comes down from the roof and up from the basement across the facade;
// wherever it reaches a window, the flat behind it lights up, window by window, until the whole facade glows like it
// did when people lived there. Rust-red dead trees stand in front (the Red Forest). Gentle, no catastrophe imagery.
import type { Knob } from './forms-params'
import type { Props } from './forms-common'
import { mountKit, Sketch, colonize, cords, hyphae, smoothTree, strandMesh, fillMesh, dotPoints, halo, storyAt, setLight, makeRand, TAU, type Node, type V3, type RGB } from './growth-kit'

export const knobs: Knob[] = [
  { key: 'loop', label: 'Cykl (s)', def: 14, min: 6, max: 30, step: 0.5 },
  { key: 'light', label: 'Jasność', def: 1, min: 0.3, max: 2.5, step: 0.05 },
  { key: 'floors', label: 'Piętra', def: 11, min: 4, max: 16, step: 1, rebuild: true },
  { key: 'cols', label: 'Okna w rzędzie', def: 6, min: 3, max: 10, step: 1, rebuild: true },
  { key: 'veins', label: 'Grzybnia (gęstość)', def: 1, min: 0.3, max: 2.5, step: 0.05, rebuild: true },
  { key: 'warm', label: 'Ciepło okien', def: 1, min: 0, max: 2, step: 0.05 },
  { key: 'thick', label: 'Grubość nici', def: 1, min: 0.4, max: 3, step: 0.05 },
  { key: 'glow', label: 'Poświata', def: 1, min: 0, max: 3, step: 0.05 },
  { key: 'seed', label: 'Ziarno', def: 4, min: 1, max: 99, step: 1, rebuild: true },
]

export function mountA07(canvas: HTMLCanvasElement, getProps: () => Props, opts: { capture?: boolean } = {}) {
  return mountKit(canvas, getProps, { ...opts, background: 0x020308 }, (st) => {
    const P = getProps(), rand = makeRand(P.seed)
    const cam = st.persp(55, 44)
    const U = st.U
    const FH = 2.8, CW = 2.6, NF = P.floors, NC = P.cols
    const W = NC * CW, X0 = -W / 2, HT = NF * FH
    const facade = new Sketch(), net = new Sketch(), win = new Sketch(), frames = new Sketch(), trees = new Sketch()
    const panel: RGB = [0.42, 0.48, 0.6]
    const L = (a: V3, b: V3, w = 0.9, c = panel, e = 0.22) => facade.seg(a, b, -1, -1, w, w, c, e)
    // the block: outline, floor joints, panel joints, a parapet, the entrance canopy, balconies on two columns
    L([X0, 0, 0], [X0, HT + 0.7, 0], 1.3); L([-X0, 0, 0], [-X0, HT + 0.7, 0], 1.3); L([X0, HT + 0.7, 0], [-X0, HT + 0.7, 0], 1.3)
    for (let f = 0; f <= NF; f++) L([X0, f * FH, 0], [-X0, f * FH, 0], f === 0 ? 1.3 : 0.7)
    for (let c = 1; c < NC; c++) L([X0 + c * CW, 0, 0], [X0 + c * CW, HT, 0], 0.5, panel, 0.12)
    for (const x of [-0.7, 0.7]) L([x, -0.0, 0], [x, 2.2, 0], 0.9)
    L([-1.3, 2.4, 0], [1.3, 2.4, 0], 1.1); L([-1.3, 2.4, 0], [-1.3, 2.4, 1.4], 1.1); L([1.3, 2.4, 0], [1.3, 2.4, 1.4], 1.1); L([-1.3, 2.4, 1.4], [1.3, 2.4, 1.4], 1.1)
    const windows: { x: number; y: number; w: number; h: number }[] = []
    for (let f = 0; f < NF; f++) for (let c = 0; c < NC; c++) {
      const cx = X0 + (c + 0.5) * CW, cy = f * FH + 1.45, w = 1.45, h = 1.35
      if (f === 0 && Math.abs(cx) < 1.4) continue
      windows.push({ x: cx, y: cy, w, h })
      const q: V3[] = [[cx - w / 2, cy - h / 2, 0.02], [cx + w / 2, cy - h / 2, 0.02], [cx + w / 2, cy + h / 2, 0.02], [cx - w / 2, cy + h / 2, 0.02]]
      for (let i = 0; i < 4; i++) L(q[i], q[(i + 1) % 4], 0.6, panel, 0.2)
      // mullions, drawn dark over the light
      frames.seg([cx, cy - h / 2, 0.03], [cx, cy + h / 2, 0.03], -1, -1, 2.0, 2.0, [0.01, 0.01, 0.015], 1)
      frames.seg([cx - w / 2, cy + h * 0.18, 0.03], [cx + w / 2, cy + h * 0.18, 0.03], -1, -1, 1.6, 1.6, [0.01, 0.01, 0.015], 1)
      if (f > 0 && (c === 1 || c === NC - 2)) {
        const y0 = f * FH + 0.1, z = 1.1, bx0 = cx - CW * 0.48, bx1 = cx + CW * 0.48
        L([bx0, y0, 0], [bx0, y0, z], 0.7); L([bx1, y0, 0], [bx1, y0, z], 0.7); L([bx0, y0, z], [bx1, y0, z], 0.9)
        L([bx0, y0 + 1.0, z], [bx1, y0 + 1.0, z], 0.7); L([bx0, y0 + 1.0, 0], [bx0, y0 + 1.0, z], 0.5); L([bx1, y0 + 1.0, 0], [bx1, y0 + 1.0, z], 0.5)
        for (let k = 1; k < 9; k++) { const x = bx0 + ((bx1 - bx0) * k) / 9; L([x, y0, z], [x, y0 + 1.0, z], 0.4, panel, 0.12) }
      }
    }
    // basement windows
    for (let c = 0; c < NC; c++) { const cx = X0 + (c + 0.5) * CW; L([cx - 0.5, -0.15, 0.02], [cx + 0.5, -0.15, 0.02], 0.5); L([cx - 0.5, -0.55, 0.02], [cx + 0.5, -0.55, 0.02], 0.5) }
    // the ground and a distant second block for wide screens
    L([-60, -0.9, 0], [60, -0.9, 0], 0.8, [0.3, 0.32, 0.36], 0.2)
    for (let f = 0; f <= 9; f++) L([22, f * 2.8 - 0.9, -26], [44, f * 2.8 - 0.9, -26], 0.5, [0.3, 0.34, 0.42], 0.12)
    for (const x of [22, 44]) L([x, -0.9, -26], [x, 24.3, -26], 0.6, [0.3, 0.34, 0.42], 0.12)
    for (let f = 0; f <= 9; f++) L([-48, f * 2.8 - 0.9, -30], [-24, f * 2.8 - 0.9, -30], 0.5, [0.3, 0.34, 0.42], 0.12)
    for (const x of [-48, -24]) L([x, -0.9, -30], [x, 24.3, -30], 0.6, [0.3, 0.34, 0.42], 0.12)
    // mycelium on the facade: from the roof and from the basement, towards every window and the panels between
    const zF = 0.12, flat = (p: V3): V3 => [Math.max(X0, Math.min(-X0, p[0])), Math.max(-0.8, Math.min(HT + 0.6, p[1])), zF]
    const nodes: Node[] = [{ p: [0.4, HT + 0.6, zF], parent: -1, d: 0.0, kids: 0 }, { p: [-0.2, -0.7, zF], parent: -1, d: 0, kids: 0 }]
    const att: V3[] = []
    for (const w of windows) for (let k = 0; k < 6; k++) att.push([w.x + (rand() - 0.5) * (w.w + 0.6), w.y + (rand() - 0.5) * (w.h + 0.6), zF])
    for (let i = 0; i < 700 * P.veins; i++) att.push([X0 + rand() * W, -0.8 + rand() * (HT + 1.4), zF])
    colonize(nodes, 0, att, { infl: 3.2, kill: 0.45, step: 0.22, iters: 320, wobble: 0.55, rand, flat })
    smoothTree(nodes, 2, flat)
    const dMax = Math.max(...nodes.map((n) => n.d))
    for (const n of nodes) n.d /= dMax
    const myc = (y: number): RGB => { const t = Math.min(1, Math.max(0, y / HT)); return [0.95 - 0.25 * t, 0.88 + 0.08 * t, 0.66 + 0.24 * t] }
    cords(net, nodes, { col: (n) => myc(n.p[1]), radius: 9, maxK: 6, w: 1 })
    const hy = hyphae(net, rand, { curl: 1.0, step: 0.06 })
    for (const n of nodes) if (rand() < 0.35 * P.veins) { const a = rand() * TAU; hy.grow(n.p, [Math.cos(a), Math.sin(a), 0], n.d, 0.3 + rand() * 0.7, 0.6, myc(n.p[1]), flat, 2, 0.8, 0.02) }
    // the windows light where the growth reaches them
    for (const w of windows) {
      let g = 2
      for (const n of nodes) if (Math.abs(n.p[0] - w.x) < w.w / 2 + 0.35 && Math.abs(n.p[1] - w.y) < w.h / 2 + 0.35) g = Math.min(g, n.d)
      if (g > 1.5) continue
      const r = rand(), c: [number, number, number, number] = r < 0.15 ? [0.75, 0.82, 1.0, 0.6] : r < 0.35 ? [1.0, 0.86, 0.55, 0.85] : [1.0, 0.62, 0.3, 0.85]
      const q: V3[] = [[w.x - w.w / 2, w.y - w.h / 2, 0.01], [w.x + w.w / 2, w.y - w.h / 2, 0.01], [w.x + w.w / 2, w.y + w.h / 2, 0.01], [w.x - w.w / 2, w.y + w.h / 2, 0.01]]
      win.tri(q[0], q[1], q[2], g + 0.01, c, [w.x, w.y, 0]); win.tri(q[0], q[2], q[3], g + 0.01, c, [w.x, w.y, 0])
      // the glow spilling around the window
      const G = 0.45, gc: [number, number, number, number] = [c[0], c[1] * 0.9, c[2] * 0.8, 0.07]
      const o: V3[] = [[w.x - w.w / 2 - G, w.y - w.h / 2 - G, 0.0], [w.x + w.w / 2 + G, w.y - w.h / 2 - G, 0.0], [w.x + w.w / 2 + G, w.y + w.h / 2 + G, 0.0], [w.x - w.w / 2 - G, w.y + w.h / 2 + G, 0.0]]
      win.tri(o[0], o[1], o[2], g + 0.02, gc, [w.x, w.y, 0]); win.tri(o[0], o[2], o[3], g + 0.02, gc, [w.x, w.y, 0])
      // a lamp shade or a curtain edge in some flats
      if (rand() < 0.4) frames.seg([w.x - w.w * 0.3, w.y - w.h / 2, 0.03], [w.x - w.w * 0.42, w.y + w.h / 2, 0.03], -1, -1, 3.0, 2.0, [0.05, 0.03, 0.02], 1)
    }
    // dead rust-red trees in front
    for (const [tx, tz, th] of [[-10.5, 8, 9], [9.8, 6, 7.5], [-6.5, 14, 5.5], [13, 15, 6]] as [number, number, number][]) {
      const tn: Node[] = [{ p: [tx, -0.9, tz], parent: -1, d: 0, kids: 0 }]
      for (let y = 0; y < th * 0.55; y += 0.4) tn.push({ p: [tx + Math.sin(y) * 0.1, y, tz], parent: tn.length - 1, d: 0, kids: 0 })
      const ta: V3[] = []
      for (let i = 0; i < 90; i++) { const a = rand() * TAU, r = Math.sqrt(rand()) * th * 0.4; ta.push([tx + Math.cos(a) * r, th * 0.6 + (rand() - 0.2) * th * 0.45, tz + Math.sin(a) * r * 0.6]) }
      colonize(tn, tn.length - 1, ta, { infl: 3, kill: 0.5, step: 0.3, iters: 60, wobble: 1.0, rand })
      cords(trees, tn, { col: () => [0.85, 0.36, 0.2], emit: () => 0.35, radius: 7, maxK: 4 })
    }
    for (let i = 0; i < trees.G.length; i++) trees.G[i] = -1
    U.uAmb.value = 0.0
    setLight(U, 0, [-30, 60, 40], [0.5, 0.6, 0.9], 0.0002)
    const moon = halo([-34, 52, -40], [0.7, 0.8, 1.0], 260, U)
    const f1 = strandMesh(facade, U, { lit: 0.6, fog: 0.008 }); f1.renderOrder = 1
    const Uw = { ...U, uLight: { value: 1 } }
    const wm = fillMesh(win, Uw, { mode: 'add', pop: 0 }); wm.renderOrder = 2
    const fr = strandMesh(frames, U, { mode: 'ink', lit: 0 }); fr.renderOrder = 3
    const nm = strandMesh(net, U, { lit: 0 }); nm.renderOrder = 4
    const tm = strandMesh(trees, U, { lit: 0.6 }); tm.renderOrder = 5
    for (const o of [moon.obj, f1, wm, fr, nm, dotPoints(net, U, { size: 1.8 }), tm]) st.scene.add(o)
    U.uFillW.value = 0.04
    return (phase, p) => {
      const s = storyAt(phase, 0.02)
      U.uFront.value = s.front; U.uRetract.value = s.retract
      U.uLight.value = p.light; U.uThick.value = p.thick; U.uGlowK.value = p.glow
      Uw.uLight.value = p.light * p.warm
      const x = Math.sin(phase * TAU) * 2.5
      cam.position.set(x, 2.5, 36 + Math.cos(phase * TAU) * 1.5)
      cam.lookAt(x * 0.3, HT * 0.46, 0)
    }
  })
}
