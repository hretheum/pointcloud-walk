// Direction 6, "World Tree": instead of walking the alley the camera falls vertically through one enormous tree. It
// starts in the crown among stars, drops past nests along a trunk as tall as a tower block, through the ground and the
// path into the roots, where the underground net glows like a city at night. Three spheres, three palettes: a cold
// sky, warm bark, deep turquoise below (the Slavic three worlds: the sky, the earth, Nawia). Growth reveals the tree
// just ahead of the fall; the loop closes through the dark at both ends.
import type { Knob } from './forms-params'
import type { Props } from './forms-common'
import { mountKit, Sketch, colonize, cords, hyphae, smoothTree, strandMesh, dotPoints, smoothstep, makeRand, TAU, type Node, type V3, type RGB } from './growth-kit'

export const knobs: Knob[] = [
  { key: 'loop', label: 'Czas spadku (s)', def: 14, min: 6, max: 30, step: 0.5 },
  { key: 'light', label: 'Jasność', def: 1, min: 0.3, max: 2.5, step: 0.05 },
  { key: 'crown', label: 'Korona (gęstość)', def: 1, min: 0.3, max: 2.5, step: 0.05, rebuild: true },
  { key: 'roots', label: 'Korzenie (gęstość)', def: 1, min: 0.3, max: 2.5, step: 0.05, rebuild: true },
  { key: 'city', label: 'Światła pod ziemią', def: 1, min: 0, max: 3, step: 0.05 },
  { key: 'orbit', label: 'Obrót kamery wokół pnia', def: 1, min: 0, max: 3, step: 0.05 },
  { key: 'dist', label: 'Odległość od pnia (m)', def: 15, min: 8, max: 30, step: 0.5 },
  { key: 'thick', label: 'Grubość nici', def: 1, min: 0.4, max: 3, step: 0.05 },
  { key: 'glow', label: 'Poświata', def: 1, min: 0, max: 3, step: 0.05 },
  { key: 'seed', label: 'Ziarno', def: 9, min: 1, max: 99, step: 1, rebuild: true },
]

const TOP = 60, BOT = -32
const SKY: RGB = [0.72, 0.84, 1.0], BARK: RGB = [1.0, 0.72, 0.42], NAWIA: RGB = [0.3, 0.95, 0.86]
function sphereCol(y: number): RGB {
  const a = smoothstep(19, 25, y), b = smoothstep(-2.5, 1.5, y)
  return [0, 1, 2].map((i) => NAWIA[i] * (1 - b) + (BARK[i] * (1 - a) + SKY[i] * a) * b) as RGB
}
const gOf = (y: number) => (TOP - y) / (TOP - BOT + 4)

export function mountA06(canvas: HTMLCanvasElement, getProps: () => Props, opts: { capture?: boolean } = {}) {
  return mountKit(canvas, getProps, { ...opts, background: 0x010205 }, (st) => {
    const P = getProps(), rand = makeRand(P.seed)
    const cam = st.persp(62, 52)
    const U = st.U
    const sk = new Sketch(), sky = new Sketch()
    // braided cords whose growth time is their height (n.d is set to gOf(y)), so the fall reveals them
    const add = (nodes: Node[], emit: number, R0: number) => cords(sk, nodes, { col: (n) => sphereCol(n.p[1]), emit: () => emit, radius: R0, maxK: 6 })
    // trunk: bark fibres winding up a flared cylinder
    const rAt = (y: number) => 1.7 + 1.0 * smoothstep(22, 0, y) + 2.2 * Math.exp(-Math.max(0, y) * 0.6)
    for (let k = 0; k < 64; k++) {
      const a0 = (k / 64) * TAU + rand() * 0.05, tw = 0.025 + rand() * 0.01, pts: V3[] = []
      for (let y = -1.5; y <= 23; y += 0.45) { const a = a0 + y * tw + Math.sin(y * 0.4 + k) * 0.02, r = rAt(y) * (1 + (rand() - 0.5) * 0.03); pts.push([Math.cos(a) * r, y, Math.sin(a) * r]) }
      for (let i = 0; i < pts.length - 1; i++) sk.seg(pts[i], pts[i + 1], gOf(pts[i][1]), gOf(pts[i + 1][1]), k % 4 ? 0.7 : 1.1, k % 4 ? 0.7 : 1.1, sphereCol(pts[i][1]), 0.55)
    }
    // bark fissures: short dark-bright arcs
    for (let i = 0; i < 260; i++) { const y = rand() * 22, a = rand() * TAU, r = rAt(y) + 0.05, l = 0.2 + rand() * 0.4; sk.seg([Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(a + l / r) * r, y + (rand() - 0.5) * 0.3, Math.sin(a + l / r) * r], gOf(y), gOf(y) + 0.003, 0.6, 0.6, sphereCol(y), 0.8) }
    // crown: limbs leave the upper trunk, colonization fills a huge ellipsoid
    const crown: Node[] = []
    for (let k = 0; k < 7; k++) { const a = (k / 7) * TAU + rand(), y = 15 + k * 1.2; crown.push({ p: [Math.cos(a) * rAt(y), y, Math.sin(a) * rAt(y)], parent: -1, d: 0, kids: 0 }) }
    crown.push({ p: [0, 23, 0], parent: -1, d: 0, kids: 0 })
    const ca: V3[] = []
    while (ca.length < 900 * P.crown) { const x = (rand() * 2 - 1), y = rand() * 2 - 1, z = rand() * 2 - 1; if (x * x + y * y + z * z < 1 && !(Math.hypot(x, z) < 0.12 && y < -0.3)) ca.push([x * 21, 38 + y * 14, z * 21]) }
    colonize(crown, 0, ca, { infl: 7, kill: 1.5, step: 0.7, iters: 160, wobble: 0.5, rand })
    smoothTree(crown, 2)
    for (const n of crown) n.d = gOf(n.p[1])
    add(crown, 1, 22)
    // roots: from the flare down and out into a mirrored ellipsoid
    const roots: Node[] = []
    for (let k = 0; k < 9; k++) { const a = (k / 9) * TAU + rand() * 0.3; roots.push({ p: [Math.cos(a) * 3.6, -0.8, Math.sin(a) * 3.6], parent: -1, d: 0, kids: 0 }) }
    const ra: V3[] = []
    while (ra.length < 900 * P.roots) { const x = rand() * 2 - 1, y = rand() * 2 - 1, z = rand() * 2 - 1; if (x * x + y * y + z * z < 1) ra.push([x * 22, -15 + y * 13, z * 22]) }
    colonize(roots, 0, ra, { infl: 7, kill: 1.4, step: 0.7, iters: 160, wobble: 0.7, rand, flat: (p) => [p[0], Math.min(-0.6, p[1]), p[2]] })
    smoothTree(roots, 2)
    for (const n of roots) n.d = gOf(n.p[1])
    add(roots, 1, 22)
    // twigs and rootlets: fine curly strands off every tip
    const hy = hyphae(sk, rand, { curl: 0.8, step: 0.18 })
    for (const set of [crown, roots]) for (const n of set) {
      if (n.kids || rand() > 0.85) continue
      for (let k = 0; k < 2; k++) { const d: V3 = [rand() - 0.5, set === crown ? rand() * 0.8 - 0.2 : -rand() * 0.8 + 0.2, rand() - 0.5]; hy.grow(n.p, d, gOf(n.p[1]), 1 + rand() * 2.2, 0.7, sphereCol(n.p[1]), (p) => p, 2, 0.9, 0.012) }
    }
    // the city under the ground: warm windows of light along the root net
    const city = new Sketch()
    for (const n of roots) if (rand() < 0.45) { const c: RGB = rand() < 0.7 ? [1, 0.72, 0.35] : [1, 0.9, 0.6]; city.dot([n.p[0] + (rand() - 0.5) * 0.4, n.p[1], n.p[2] + (rand() - 0.5) * 0.4], gOf(n.p[1]), c, 1.2 + rand() * 1.4, rand()) }
    // nests in the crown: woven bowls with glowing eggs
    for (let k = 0; k < 5; k++) {
      const n = crown[Math.floor(crown.length * (0.2 + 0.6 * rand()))], c = n.p
      for (let w = 0; w < 9; w++) {
        const pts: V3[] = [], a0 = rand() * TAU
        for (let i = 0; i <= 16; i++) { const t = i / 16, a = a0 + t * TAU * 1.2, r = 0.75 + Math.sin(t * 9 + w) * 0.1; pts.push([c[0] + Math.cos(a) * r, c[1] - 0.25 + Math.sin(t * 7 + w) * 0.12 + w * 0.03, c[2] + Math.sin(a) * r]) }
        sk.line(pts, gOf(c[1]), gOf(c[1]) + 0.004, 0.8, 0.8, BARK, 0.7)
      }
      for (let e = 0; e < 3; e++) city.dot([c[0] + (e - 1) * 0.25, c[1] - 0.1, c[2] + (rand() - 0.5) * 0.2], gOf(c[1]), [1, 0.92, 0.75], 2.4, rand())
    }
    // the ground: the path ring and grass at the trunk's foot, a faint horizon of soil layers
    for (const R of [7, 8.6]) for (let i = 0; i < 90; i++) { const a0 = (i / 90) * TAU, a1 = ((i + 1) / 90) * TAU; sk.seg([Math.cos(a0) * R, 0, Math.sin(a0) * R], [Math.cos(a1) * R, 0, Math.sin(a1) * R], gOf(0), gOf(0), 0.8, 0.8, [0.9, 0.8, 0.6], 0.6) }
    for (let i = 0; i < 400; i++) { const a = rand() * TAU, r = 4 + rand() * 14, h = 0.3 + rand() * 0.6, l = (rand() - 0.5) * 0.3; const p: V3 = [Math.cos(a) * r, 0, Math.sin(a) * r]; sk.seg(p, [p[0] + l, h, p[2] + l], gOf(0.5), gOf(0), 0.5, 0.2, [0.7, 0.8, 0.5], 0.5) }
    for (const y of [-0.4, -1.2, -2.4]) for (let i = 0; i < 70; i++) { const a0 = (i / 70) * TAU, a1 = a0 + TAU / 140, R = 26; sk.seg([Math.cos(a0) * R, y, Math.sin(a0) * R], [Math.cos(a1) * R, y, Math.sin(a1) * R], gOf(y), gOf(y), 0.6, 0.6, NAWIA, 0.35) }
    // stars and fireflies, always there
    for (let i = 0; i < 1600; i++) { const a = rand() * TAU, b = Math.asin(rand() * 2 - 1), R = 70 + rand() * 30; sky.dot([Math.cos(a) * Math.cos(b) * R, 50 + Math.sin(b) * R * 0.6, Math.sin(a) * Math.cos(b) * R], -1, [0.8, 0.88, 1], 0.4 + rand() * 0.8, rand()) }
    for (let i = 0; i < 160; i++) { const y = rand() * 24, a = rand() * TAU, r = rAt(y) + 1 + rand() * 6; sky.dot([Math.cos(a) * r, y, Math.sin(a) * r], -1, [1, 0.85, 0.5], 0.6 + rand() * 0.6, rand()) }
    const mesh = strandMesh(sk, U, { lit: 0, fog: 0.018 })
    const Uc = { ...U, uDotK: { value: 1 } }
    for (const o of [mesh, dotPoints(sk, U, { size: 2.2 }), dotPoints(city, Uc, { size: 3.5 }), dotPoints(sky, U, { size: 2.4 })]) st.scene.add(o)
    return (phase, p) => {
      const y = TOP - (TOP - BOT) * phase
      const a = 0.7 + phase * 1.4 * p.orbit
      // closer along the trunk (so it towers), farther out in the crown and the roots (so their shape reads)
      const R = p.dist * (1 - 0.45 * Math.exp(-Math.pow((y - 10) / 11, 2)))
      cam.position.set(Math.cos(a) * R, y, Math.sin(a) * R)
      cam.lookAt(0, y - 6.5, 0)
      U.uFront.value = phase + 0.13; U.uRetract.value = 2
      U.uLight.value = p.light * smoothstep(0, 0.05, phase) * (1 - smoothstep(0.93, 1, phase))
      U.uThick.value = p.thick; U.uGlowK.value = p.glow
      Uc.uDotK.value = p.city
      U.uLift.value = 0
    }
  })
}
