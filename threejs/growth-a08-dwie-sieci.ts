// Direction 8, "Two networks, a love story": two lamps at the two ends of an alley, one gold, one turquoise. Each lets
// out its own mycelium (space colonization on the ground); the networks look for each other, go round the stones, one
// hesitates and draws back for a moment, and where they meet a shared flower grows in both colours. Then they part.
// ?meet=0 is the other ending: they pass each other by a hair and the flower grows alone on one side.
import type { Knob } from './forms-params'
import type { Props } from './forms-common'
import { mountKit, Sketch, colonize, cords, hyphae, smoothTree, strandMesh, dotPoints, halo, storyAt, setLight, smoothstep, makeRand, TAU, type Node, type V3, type RGB, type KitU } from './growth-kit'

export const knobs: Knob[] = [
  { key: 'loop', label: 'Cykl: szukanie, spotkanie, rozstanie (s)', def: 14, min: 6, max: 30, step: 0.5 },
  { key: 'light', label: 'Jasność', def: 1, min: 0.3, max: 2.5, step: 0.05 },
  { key: 'meet', label: 'Spotkanie (1) albo minięcie (0)', def: 1, min: 0, max: 1, step: 1, rebuild: true },
  { key: 'doubt', label: 'Wahanie turkusowej sieci', def: 1, min: 0, max: 2, step: 0.05 },
  { key: 'veins', label: 'Grzybnia (gęstość)', def: 1, min: 0.3, max: 2.5, step: 0.05, rebuild: true },
  { key: 'lamp', label: 'Światło latarni', def: 1, min: 0, max: 3, step: 0.05 },
  { key: 'thick', label: 'Grubość nici', def: 1, min: 0.4, max: 3, step: 0.05 },
  { key: 'glow', label: 'Poświata', def: 1, min: 0, max: 3, step: 0.05 },
  { key: 'seed', label: 'Ziarno', def: 12, min: 1, max: 99, step: 1, rebuild: true },
]

const GOLD: RGB = [1.0, 0.78, 0.42], TEAL: RGB = [0.35, 0.95, 0.88]

function lamp(sk: Sketch, x: number, z: number, c: RGB, rand: () => number) {
  const H = 3.3, iron: RGB = [0.75, 0.72, 0.68]
  const ring = (y: number, r: number, n: number, w = 0.7) => { for (let i = 0; i < n; i++) { const a0 = (i / n) * TAU, a1 = ((i + 1) / n) * TAU; sk.seg([x + Math.cos(a0) * r, y, z + Math.sin(a0) * r], [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r], -1, -1, w, w, iron, 0.35) } }
  for (const [y, r] of [[0.02, 0.17], [0.15, 0.13], [0.35, 0.08], [0.55, 0.05]] as [number, number][]) ring(y, r, 20)
  for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; sk.seg([x + Math.cos(a) * 0.045, 0.55, z + Math.sin(a) * 0.045], [x + Math.cos(a) * 0.035, H - 0.25, z + Math.sin(a) * 0.035], -1, -1, 0.6, 0.6, iron, 0.35) }
  const yb = H - 0.22, yt = H + 0.24
  ring(yb, 0.13, 6, 0.9); ring(yt, 0.22, 6, 0.9)
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU
    sk.seg([x + Math.cos(a) * 0.13, yb, z + Math.sin(a) * 0.13], [x + Math.cos(a) * 0.22, yt, z + Math.sin(a) * 0.22], -1, -1, 0.8, 0.8, iron, 0.4)
    sk.seg([x + Math.cos(a) * 0.22, yt, z + Math.sin(a) * 0.22], [x, yt + 0.22, z], -1, -1, 0.7, 0.7, iron, 0.4)
  }
  for (let i = 0; i < 110; i++) {
    let dx = rand() * 2 - 1, dy = rand() * 2 - 1.3, dz = rand() * 2 - 1
    const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l
    const r0 = 0.24, r1 = 0.4 + Math.pow(rand(), 2) * 1.1
    sk.seg([x + dx * r0, H + dy * r0, z + dz * r0], [x + dx * r1, H + dy * r1, z + dz * r1], -1, -1, 0.5, 0.02, c, 1)
  }
  return [x, H, z] as V3
}

export function mountA08(canvas: HTMLCanvasElement, getProps: () => Props, opts: { capture?: boolean } = {}) {
  return mountKit(canvas, getProps, { ...opts, background: 0x020306 }, (st) => {
    const P = getProps(), rand = makeRand(P.seed)
    const cam = st.persp(52, 50)
    const U = st.U
    const A: V3 = [-1.35, 0, 2.6], B: V3 = [1.35, 0, 15.4], M: V3 = [0, 0.02, 9]
    const meet = P.meet > 0.5
    const scene = new Sketch(), ground = new Sketch()
    const LA = lamp(scene, A[0], A[2], GOLD, rand), LB = lamp(scene, B[0], B[2], TEAL, rand)
    // stones on the path: the networks go round them
    const stones: [number, number, number][] = [[0.5, 5.2, 0.22], [-0.6, 7.2, 0.18], [0.7, 11.3, 0.25], [-0.4, 12.6, 0.16], [0.2, 9.9, 0.12]]
    for (const [x, z, r] of stones) for (const [y, k] of [[0.01, 1], [r * 0.45, 0.75], [r * 0.7, 0.35]]) for (let i = 0; i < 18; i++) {
      const a0 = (i / 18) * TAU, a1 = ((i + 1) / 18) * TAU
      scene.seg([x + Math.cos(a0) * r * k, y, z + Math.sin(a0) * r * k * 0.8], [x + Math.cos(a1) * r * k, y, z + Math.sin(a1) * r * k * 0.8], -1, -1, 0.6, 0.6, [0.7, 0.68, 0.62], 0.12)
    }
    const onStone = (x: number, z: number) => stones.some(([sx, sz, r]) => Math.hypot(x - sx, z - sz) < r + 0.12)
    // the ground: a stipple of grains (denser on the path) lit by the lamps
    for (let i = 0; i < 9000; i++) {
      const z = -2 + rand() * 30, path = rand() < 0.55, x = path ? (rand() - 0.5) * 2.6 : (rand() - 0.5) * 16
      ground.dot([x, 0, z], -1, path ? [0.85, 0.8, 0.7] : [0.5, 0.62, 0.48], path ? 0.55 : 0.4, rand())
    }
    // trees along the alley, drawn faintly
    for (let k = 0; k < 8; k++) {
      const side = k % 2 ? 1 : -1, z = 1 + k * 2.6 + rand(), x = side * (3 + rand() * 1.2)
      const tn: Node[] = [{ p: [x, 0, z], parent: -1, d: 0, kids: 0 }]
      for (let y = 0.3; y < 2.6; y += 0.3) tn.push({ p: [x, y, z], parent: tn.length - 1, d: 0, kids: 0 })
      const ta: V3[] = []
      for (let i = 0; i < 140; i++) { const u = rand() * 2 - 1, v = rand() * 2 - 1, w = rand() * 2 - 1; if (u * u + v * v + w * w < 1) ta.push([x - side * 0.4 + u * 1.6, 3.6 + v * 1.1, z + w * 1.5]) }
      colonize(tn, tn.length - 1, ta, { infl: 1.6, kill: 0.25, step: 0.15, iters: 120, wobble: 0.4, rand })
      cords(scene, tn, { col: () => [0.6, 0.72, 0.62], emit: () => 0.06, radius: 3, maxK: 4 })
    }
    for (let i = 0; i < scene.G.length; i++) scene.G[i] = -1
    // the two networks
    const grow = (src: V3, zr: [number, number], xr: [number, number], line: [number, number], col: RGB, sk: Sketch) => {
      const flat = (p: V3): V3 => [p[0], 0.025, p[2]]
      const nodes: Node[] = [{ p: [src[0] + 0.1, 0.025, src[2]], parent: -1, d: 0, kids: 0 }]
      const att: V3[] = []
      while (att.length < 380 * P.veins) { const z = zr[0] + rand() * (zr[1] - zr[0]), x = xr[0] + rand() * (xr[1] - xr[0]); if (!onStone(x, z)) att.push([x, 0.025, z]) }
      for (let z = line[0]; Math.abs(z - line[1]) > 0.1; z += Math.sign(line[1] - line[0]) * 0.18) { const x = (meet ? 0 : Math.sign(xr[0] + xr[1]) * 0.07) + Math.sin(z * 2.3) * 0.05; if (!onStone(x, z)) att.push([x, 0.025, z]) }
      colonize(nodes, 0, att, { infl: 1.6, kill: 0.22, step: 0.1, iters: 400, wobble: 0.5, rand, flat })
      smoothTree(nodes, 2, flat)
      const dMax = Math.max(...nodes.map((n) => n.d))
      for (const n of nodes) n.d /= dMax
      cords(sk, nodes, { col: () => col, radius: 3, maxK: 6 })
      const hy = hyphae(sk, rand, { curl: 0.9, step: 0.035 })
      for (const n of nodes) if (rand() < 0.3) { const a = rand() * TAU; hy.grow(n.p, [Math.cos(a), 0, Math.sin(a)], n.d, 0.12 + rand() * 0.35, 0.6, col, flat, 2, 0.8, 0.06) }
      // where the network ends (nearest to the meeting line's end)
      let end = nodes[0]
      for (const n of nodes) if (Math.hypot(n.p[0] - (meet ? M[0] : line[1] > line[0] ? -0.07 : 0.07), n.p[2] - line[1]) < Math.hypot(end.p[0] - (meet ? M[0] : 0), end.p[2] - line[1])) end = n
      return end.p
    }
    const skA = new Sketch(), skB = new Sketch(), skF = new Sketch()
    let fl: V3, fcol: [RGB, RGB]
    if (meet) {
      grow(A, [1.2, M[2] + 0.2], [-2.6, 2.2], [4, M[2] - 0.12], GOLD, skA)
      grow(B, [M[2] - 0.2, 17], [-2.2, 2.6], [14, M[2] + 0.12], TEAL, skB)
      fl = M; fcol = [GOLD, TEAL]
    } else {
      const eA = grow(A, [1.2, 11.2], [-2.6, -0.1], [4, 11.4], GOLD, skA)
      grow(B, [6.6, 17], [0.1, 2.6], [14, 6.4], TEAL, skB)
      fl = [eA[0], 0.02, eA[2]]; fcol = [GOLD, GOLD]
    }
    // the shared flower: petals of fine veins alternating the two colours, stamens with dots
    const c: V3 = [fl[0], 0.02, fl[2]]
    skF.line([c, [c[0], 0.25, c[2]], [c[0] + 0.02, 0.5, c[2]]], 0, 0.3, 1.2, 0.9, [0.9, 0.95, 0.8], 0.8)
    const top: V3 = [c[0] + 0.02, 0.5, c[2]]
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU + 0.2, col = fcol[k % 2]
      for (let v = -3; v <= 3; v++) {
        const pts: V3[] = []
        for (let i = 0; i <= 12; i++) { const t = i / 12, aa = a + v * 0.08 * Math.sin(t * Math.PI * 0.9), r = 0.6 * t * (1 - 0.12 * Math.abs(v)); pts.push([top[0] + Math.cos(aa) * r, top[1] + 0.32 * Math.pow(t, 1.5), top[2] + Math.sin(aa) * r]) }
        skF.line(pts, 0.3 + Math.abs(v) * 0.03, 0.95, Math.abs(v) === 3 ? 0.9 : 0.55, 0.25, col, 1.1)
      }
    }
    for (let k = 0; k < 26; k++) { const a = rand() * TAU, r = 0.05 + rand() * 0.12, h = 0.12 + rand() * 0.15, e: V3 = [top[0] + Math.cos(a) * r, top[1] + h, top[2] + Math.sin(a) * r]; skF.line([top, e], 0.5, 1, 0.5, 0.3, [1, 0.95, 0.85], 1.2); skF.dot(e, 1, [1, 0.9, 0.8], 1.6, rand()) }
    const UB: KitU = { ...U, uFront: { value: 0 }, uRetract: { value: 1 } }, UF: KitU = { ...U, uFront: { value: 0 }, uRetract: { value: 1 } }
    U.uAmb.value = 0.04
    const sm = strandMesh(scene, U, { lit: 1, fog: 0.05 })
    const gm = dotPoints(ground, U, { size: 1.6, lit: 1 })
    const hA = halo(LA, GOLD, 330, U), hB = halo(LB, TEAL, 330, U), hF = halo([top[0], top[1] + 0.2, top[2]], [1, 0.85, 0.85], 300, U)
    for (const o of [gm, sm, strandMesh(skA, U, { lit: 0.5, fog: 0.05 }), dotPoints(skA, U, { size: 2 }), strandMesh(skB, UB, { lit: 0.5, fog: 0.05 }), dotPoints(skB, UB, { size: 2 }), strandMesh(skF, UF, { lit: 0.3, fog: 0.05 }), dotPoints(skF, UF, { size: 2.4 }), hA.obj, hB.obj, hF.obj]) st.scene.add(o)
    return (phase, p) => {
      const s = storyAt(phase, 0.06)
      // the turquoise network hesitates: it draws back a little a third of the way, then goes on
      const doubt = p.doubt * 0.13 * Math.max(0, Math.sin(Math.PI * (s.clock - 0.22) / 0.2)) * (s.clock > 0.22 && s.clock < 0.42 ? 1 : 0)
      U.uFront.value = s.front; U.uRetract.value = s.retract
      UB.uFront.value = Math.max(0, s.front - doubt); UB.uRetract.value = s.retract
      const fa = Math.min(s.front, UB.uFront.value as number)
      UF.uFront.value = (fa - 0.97) / 0.06; UF.uRetract.value = (s.retract - 0.93) / 0.07
      const bloom = smoothstep(0.98, 1.03, Math.min(fa, s.retract + 0.06))
      U.uLight.value = p.light; U.uThick.value = p.thick; U.uGlowK.value = p.glow
      const fl1 = 0.94 + 0.06 * Math.sin(phase * TAU * 23) * Math.sin(phase * TAU * 7)
      setLight(U, 0, LA, [GOLD[0] * 2.2 * p.lamp * fl1, GOLD[1] * 2.2 * p.lamp * fl1, GOLD[2] * 2.2 * p.lamp * fl1], 0.35)
      setLight(U, 1, LB, [TEAL[0] * 2.2 * p.lamp, TEAL[1] * 2.2 * p.lamp, TEAL[2] * 2.2 * p.lamp], 0.35)
      setLight(U, 2, [top[0], top[1] + 0.3, top[2]], [2.4 * bloom, 2.1 * bloom, 2.1 * bloom], 0.5)
      hA.k.value = fl1 * p.lamp; hB.k.value = p.lamp; hF.k.value = bloom * 1.6
      const sway = Math.sin(phase * TAU) * 0.25
      cam.position.set(0.35 + sway, 4.3, -3.2)
      cam.lookAt(0.0, 0.2, 9.4)
    }
  })
}
