// Direction 2, "Wycinanka" (Łowicz paper cut, in homage): the growth reduced to flat coloured paper. A tree-flower in
// mirror symmetry grows from the centre (space colonization in one half, mirrored), its branches are paper strips, its
// tips pop open as layered rosettes, tulips and leaves, two roosters stand at the foot, a striped pot holds it. Flat
// colour, no bloom; the only thing drawn with light is a small lantern hanging above. Patterns come from rules, not
// from any particular cut-out.
import { Group } from 'three'
import type { Knob } from './forms-params'
import type { Props } from './forms-common'
import { mountKit, Sketch, colonize, smoothTree, treeStats, strandMesh, fillMesh, halo, backdrop, storyAt, setLight, makeRand, vnoise, TAU, type Node, type V3, type RGB } from './growth-kit'

export const knobs: Knob[] = [
  { key: 'loop', label: 'Cykl (s)', def: 12, min: 6, max: 30, step: 0.5 },
  { key: 'light', label: 'Jasność', def: 1, min: 0.3, max: 2, step: 0.05 },
  { key: 'branches', label: 'Gałęzie (gęstość)', def: 1, min: 0.3, max: 2.5, step: 0.05, rebuild: true },
  { key: 'axes', label: 'Osie symetrii (1 pion, 2 pion i poziom)', def: 1, min: 1, max: 2, step: 1, rebuild: true },
  { key: 'strip', label: 'Szerokość pasków', def: 1, min: 0.4, max: 2.5, step: 0.05 },
  { key: 'seed', label: 'Ziarno', def: 7, min: 1, max: 99, step: 1, rebuild: true },
]

type C4 = [number, number, number, number]
const PAL: Record<string, C4> = {
  red: [0.86, 0.12, 0.16, 1], orange: [0.98, 0.5, 0.1, 1], yellow: [1, 0.84, 0.16, 1], green: [0.12, 0.6, 0.3, 1], lime: [0.55, 0.78, 0.2, 1],
  blue: [0.15, 0.4, 0.85, 1], violet: [0.55, 0.25, 0.7, 1], pink: [0.95, 0.45, 0.6, 1], white: [0.96, 0.94, 0.88, 1], black: [0.02, 0.02, 0.02, 1],
}

export function mountA02(canvas: HTMLCanvasElement, getProps: () => Props, opts: { capture?: boolean } = {}) {
  return mountKit(canvas, getProps, { ...opts, background: 0x050404 }, (st) => {
    const P = getProps(), rand = makeRand(P.seed)
    st.ortho(0, 0.02, 0.6, 1.02)
    const U = st.U
    st.scene.add(backdrop('float f = h21(floor(uv * uRes / 2.0)); col = vec3(0.025, 0.022, 0.02) + 0.012 * f + 0.01 * sin(uv.y * 900.0 + f * 3.0);', U))
    const strips = new Sketch(), fills = new Sketch(), slits = new Sketch(), light = new Sketch()
    const O: V3 = [0, 0.02, 0]
    // the tree: a stem from the centre up and down, branches by colonization in the right half
    const nodes: Node[] = [{ p: [...O], parent: -1, d: 0, kids: 0 }]
    let par = 0
    for (let y = O[1] + 0.03; y <= 0.6; y += 0.03) { nodes.push({ p: [0, y, 0], parent: par, d: y - O[1], kids: 0, tag: 1 }); par = nodes.length - 1 }
    par = 0
    for (let y = O[1] - 0.03; y >= -0.7; y -= 0.03) { nodes.push({ p: [0, y, 0], parent: par, d: O[1] - y, kids: 0, tag: 1 }); par = nodes.length - 1 }
    const att: V3[] = []
    for (let i = 0; i < 150 * P.branches; i++) {
      const a = rand() * TAU, r = Math.sqrt(rand())
      const x = Math.abs(Math.cos(a)) * r * 0.5 + 0.06, y = 0.14 + Math.sin(a) * r * 0.56
      if (y > -0.4) att.push([x, y, 0])
    }
    // branches leave the stem only at a few seeds (otherwise every attractor pulls its own straight twig off the stem)
    const seeds = nodes.length
    for (const y of [0.42, 0.26, 0.1, -0.08, -0.26]) {
      let bi = 0, bd = Infinity
      nodes.forEach((n, i) => { const d = Math.abs(n.p[1] - y); if (n.tag && d < bd) { bd = d; bi = i } })
      nodes.push({ p: [0.035, y + 0.02, 0], parent: bi, d: nodes[bi].d + 0.04, kids: 0 })
    }
    colonize(nodes, seeds, att, { infl: 0.3, kill: 0.07, step: 0.03, iters: 140, wobble: 0.6, rand, flat: (p) => [Math.max(0.02, p[0]), p[1], 0], make: (p, parent, d) => ({ p, parent, d, kids: 0 }) })
    smoothTree(nodes, 2)
    const tips = treeStats(nodes)
    const dMax = Math.max(...nodes.map((n) => n.d))
    const mirror = (p: V3): V3 => [-p[0], p[1], p[2]]
    const both = (f: (m: (p: V3) => V3) => void) => { f((p) => p); f(mirror) }
    for (let i = 1; i < nodes.length; i++) {
      const n = nodes[i], q = nodes[n.parent]
      const w = (n.tag ? 9 : 2.2 + Math.sqrt(tips[i]) * 1.1) * P.strip
      const col: RGB = n.tag ? [0.1, 0.5, 0.24] : [0.14, 0.58, 0.28]
      if (n.tag) strips.seg(q.p, n.p, q.d / dMax, n.d / dMax, w, w, col, 1)
      else both((m) => strips.seg(m(q.p), m(n.p), q.d / dMax, n.d / dMax, w, w * 0.9, col, 1))
    }
    // paper motifs (scalloped, slightly ragged edges as if cut with scissors)
    const ragged = (cx: number, cy: number, r: number, petals: number, depth: number, rot = 0, n = 64): V3[] => {
      const out: V3[] = []
      for (let i = 0; i < n; i++) {
        const a = rot + (i / n) * TAU, rr = r * (1 - depth + depth * Math.abs(Math.cos((a - rot) * petals / 2))) * (1 + (vnoise(cx * 40 + i * 0.7, cy * 40, 0) - 0.5) * 0.06)
        out.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 0])
      }
      return out
    }
    const rosette = (c: V3, r: number, g: number, layers: (keyof typeof PAL)[], petals: number, m: (p: V3) => V3) => {
      layers.forEach((k, li) => {
        const rr = r * (1 - li / (layers.length + 0.5))
        const pts = ragged(c[0], c[1], rr, petals + (li % 2) * petals, li === 0 ? 0.35 : 0.2, li * 0.3).map(m)
        fills.poly(pts, g + li * 0.012, PAL[k], m(c))
      })
      // slits: radial cuts through the outer layer
      for (let i = 0; i < petals; i++) { const a = (i / petals) * TAU + 0.2; slits.seg(m([c[0] + Math.cos(a) * r * 0.55, c[1] + Math.sin(a) * r * 0.55, 0]), m([c[0] + Math.cos(a) * r * 0.85, c[1] + Math.sin(a) * r * 0.85, 0]), g + 0.03, g + 0.05, 1.4, 0.6, [0.02, 0.02, 0.02], 1) }
    }
    const leaf = (p: V3, dir: number, L: number, g: number, col: C4, m: (p: V3) => V3) => {
      const pts: V3[] = []
      for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push([p[0] + Math.cos(dir) * L * t - Math.sin(dir) * L * 0.28 * Math.sin(t * Math.PI), p[1] + Math.sin(dir) * L * t + Math.cos(dir) * L * 0.28 * Math.sin(t * Math.PI), 0]) }
      for (let i = 11; i >= 1; i--) { const t = i / 12; pts.push([p[0] + Math.cos(dir) * L * t + Math.sin(dir) * L * 0.28 * Math.sin(t * Math.PI), p[1] + Math.sin(dir) * L * t - Math.cos(dir) * L * 0.28 * Math.sin(t * Math.PI), 0]) }
      fills.poly(pts.map(m), g, col, m(p))
      slits.seg(m([p[0] + Math.cos(dir) * L * 0.2, p[1] + Math.sin(dir) * L * 0.2, 0]), m([p[0] + Math.cos(dir) * L * 0.85, p[1] + Math.sin(dir) * L * 0.85, 0]), g + 0.02, g + 0.04, 1.2, 0.5, [0.02, 0.02, 0.02], 1)
    }
    const tulip = (p: V3, g: number, m: (p: V3) => V3) => {
      const s = 0.05
      // cup and three points
      const cup: V3[] = [[p[0] - s * 0.6, p[1] + s * 0.2, 0], [p[0] - s * 0.45, p[1] - s * 0.35, 0], [p[0], p[1] - s * 0.5, 0], [p[0] + s * 0.45, p[1] - s * 0.35, 0], [p[0] + s * 0.6, p[1] + s * 0.2, 0], [p[0] + s * 0.62, p[1] + s * 0.75, 0], [p[0] + s * 0.25, p[1] + s * 0.35, 0], [p[0], p[1] + s * 0.9, 0], [p[0] - s * 0.25, p[1] + s * 0.35, 0], [p[0] - s * 0.62, p[1] + s * 0.75, 0]]
      fills.poly(cup.map(m), g, PAL.red, m(p))
      fills.poly([[p[0] - s * 0.3, p[1] - s * 0.1, 0], [p[0], p[1] - s * 0.35, 0], [p[0] + s * 0.3, p[1] - s * 0.1, 0], [p[0], p[1] + s * 0.4, 0]].map(m) as V3[], g + 0.015, PAL.yellow, m(p))
    }
    const motifs: (keyof typeof PAL)[][] = [['red', 'orange', 'yellow', 'blue'], ['violet', 'pink', 'white', 'red'], ['blue', 'green', 'yellow', 'red'], ['orange', 'red', 'yellow', 'green']]
    let mi = 0
    for (let i = 1; i < nodes.length; i++) {
      const n = nodes[i]
      if (n.tag) continue
      const q = nodes[n.parent], dir = Math.atan2(n.p[1] - q.p[1], n.p[0] - q.p[0]), g = n.d / dMax
      if (!n.kids) {
        const k = mi++ % 5
        both((m) => {
          if (k === 4) tulip(n.p, g, m)
          else if (k === 3) leaf(n.p, dir, 0.08, g, PAL.lime, m)
          else rosette(n.p, 0.03 + rand() * 0.018, g, motifs[k], 8, m)
        })
      } else if (i % 7 === 0 && tips[i] < 30) both((m) => leaf(n.p, dir + (i % 2 ? 0.9 : -0.9), 0.055, g, PAL.green, m))
    }
    const id = (p: V3) => p
    // the crown rosette and the pot
    rosette([0, 0.64, 0], 0.17, 0.45, ['green', 'red', 'orange', 'yellow', 'violet', 'white'], 12, id)
    const pot: V3[] = [[-0.16, -0.7, 0], [0.16, -0.7, 0], [0.12, -0.92, 0], [-0.12, -0.92, 0]]
    fills.poly(pot, 0.55, PAL.blue, [0, -0.81, 0])
    for (const [y0, y1, c] of [[-0.74, -0.78, PAL.yellow], [-0.82, -0.85, PAL.red], [-0.87, -0.89, PAL.green]] as [number, number, C4][]) {
      const k0 = 0.16 - (-0.7 - y0) * (0.04 / 0.22), k1 = 0.16 - (-0.7 - y1) * (0.04 / 0.22)
      fills.poly([[-k0, y0, 0], [k0, y0, 0], [k1, y1, 0], [-k1, y1, 0]], 0.57, c, [0, (y0 + y1) / 2, 0])
    }
    fills.poly(ragged(0, -0.7, 0.19, 14, 0.25, 0, 96).map((p) => [p[0], -0.7 + (p[1] + 0.7) * 0.18, 0] as V3), 0.56, PAL.orange, [0, -0.7, 0])
    // two roosters at the foot, facing the pot
    both((m) => {
      const c: V3 = [0.33, -0.55, 0], g = 0.6
      for (let k = 0; k < 5; k++) {
        const a = 2.2 - k * 0.32, pts: V3[] = []
        for (let i = 0; i <= 14; i++) { const t = i / 14, r = 0.05 + 0.17 * t; pts.push([c[0] + 0.05 + Math.cos(a + t * 0.6) * r, c[1] + 0.02 + Math.sin(a + t * 0.6) * r, 0]) }
        strips.line(pts.map(m), g + k * 0.01, g + 0.1 + k * 0.01, 7 * P.strip, 4 * P.strip, [[0.15, 0.4, 0.85], [0.12, 0.6, 0.3], [1, 0.84, 0.16], [0.98, 0.5, 0.1], [0.55, 0.25, 0.7]][k] as RGB, 1)
      }
      const body: V3[] = []
      for (let i = 0; i < 40; i++) { const a = (i / 40) * TAU; body.push([c[0] + Math.cos(a) * 0.09 - 0.02 * Math.sin(a), c[1] + Math.sin(a) * 0.06, 0]) }
      fills.poly(body.map(m), g, PAL.red, m(c))
      const head: V3 = [c[0] - 0.1, c[1] + 0.08, 0]
      fills.poly(ragged(head[0], head[1], 0.035, 6, 0.1).map(m), g + 0.01, PAL.red, m(head))
      fills.poly([[head[0] - 0.03, head[1] + 0.005, 0], [head[0] - 0.065, head[1] - 0.005, 0], [head[0] - 0.03, head[1] - 0.012, 0]].map(m) as V3[], g + 0.02, PAL.yellow, m(head))
      for (let k = 0; k < 3; k++) fills.poly(ragged(head[0] - 0.012 + k * 0.014, head[1] + 0.035, 0.012, 1, 0).map(m), g + 0.02, PAL.orange, m(head))
      fills.poly(ragged(head[0] - 0.012, head[1] + 0.006, 0.006, 1, 0).map(m), g + 0.03, PAL.white, m(head))
      fills.poly(ragged(c[0] + 0.01, c[1], 0.035, 8, 0.3).map(m), g + 0.02, PAL.yellow, m(c))
      for (const dx of [-0.02, 0.02]) strips.line([[c[0] + dx, c[1] - 0.05, 0], [c[0] + dx * 1.3, c[1] - 0.13, 0]].map(m), g, g + 0.03, 3 * P.strip, 3 * P.strip, [1, 0.84, 0.16], 1)
    })
    // the lantern hanging above, drawn with light
    const L: V3 = [0, 0.9, 0]
    light.line([[0, 1.05, 0], [0, L[1] + 0.05, 0]], -1, -1, 0.8, 0.8, [0.9, 0.75, 0.5], 0.6)
    for (let k = 0; k < 6; k++) {
      const a0 = (k / 6) * TAU, a1 = ((k + 1) / 6) * TAU
      for (const [y, r] of [[L[1] + 0.035, 0.025], [L[1] - 0.035, 0.018]] as [number, number][]) light.seg([L[0] + Math.cos(a0) * r, y, 0], [L[0] + Math.cos(a1) * r, y, 0], -1, -1, 0.7, 0.7, [1, 0.8, 0.5], 1)
      light.seg([L[0] + Math.cos(a0) * 0.018, L[1] - 0.035, 0], [L[0] + Math.cos(a0) * 0.025, L[1] + 0.035, 0], -1, -1, 0.6, 0.6, [1, 0.8, 0.5], 1)
    }
    for (let i = 0; i < 60; i++) { const a = rand() * TAU, r0 = 0.035, r1 = 0.06 + Math.pow(rand(), 2) * 0.12; light.seg([Math.cos(a) * r0, L[1] + Math.sin(a) * r0, 0], [Math.cos(a) * r1, L[1] + Math.sin(a) * r1, 0], -1, -1, 0.5, 0.02, [1, 0.78, 0.45], 0.8) }
    const glow = halo(L, [1, 0.75, 0.45], 140, U)
    setLight(U, 0, [0, 0.9, 0.4], [0, 0, 0], 1)
    const grp = new Group()
    const sm = strandMesh(strips, U, { mode: 'ink', lit: 0 }); sm.renderOrder = 1
    const fm = fillMesh(fills, U, { mode: 'normal', pop: 1 }); fm.renderOrder = 2
    const slm = strandMesh(slits, U, { mode: 'ink', lit: 0 }); slm.renderOrder = 3
    const lm = strandMesh(light, U, { lit: 0 }); lm.renderOrder = 4
    grp.add(sm, fm, slm, lm, glow.obj)
    // second axis: the whole cut-out repeats upside down below, smaller, like the mirrored halves of a folded sheet
    if (P.axes > 1.5) { const g2 = grp.clone(); g2.scale.set(0.5, -0.5, 1); g2.position.set(0, -0.62, 0); grp.scale.set(0.62, 0.62, 1); grp.position.y = 0.38; st.scene.add(g2) }
    st.scene.add(grp)
    U.uGlowK.value = 0
    U.uFillW.value = 0.05
    return (phase, p) => {
      const s = storyAt(phase)
      U.uFront.value = s.front * 1.0
      U.uRetract.value = s.retract
      U.uLight.value = p.light
      U.uThick.value = p.strip
      glow.k.value = 0.8 + 0.2 * Math.sin(phase * TAU * 5)
    }
  })
}
