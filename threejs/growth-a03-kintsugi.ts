// Direction 3, "Kintsugi of the city": a stepped tower with a spire (a homage to the Palace of Culture and Science,
// drawn from a rule: wings, stepped tiers, pinnacles, a spire; no photo, scan or model) stands as a black mass with
// a web of cracks. Gold flows into the cracks from the ground like kintsugi until the building is "mended" with
// light; at the end of the loop the gold drains back and only the cracks are left.
import type { Knob } from './forms-params'
import type { Props } from './forms-common'
import { mountKit, Sketch, colonize, hyphae, strandMesh, fillMesh, dotPoints, halo, backdrop, storyAt, setLight, makeRand, TAU, type Node, type V3, type RGB } from './growth-kit'

export const knobs: Knob[] = [
  { key: 'loop', label: 'Cykl (s)', def: 13, min: 6, max: 30, step: 0.5 },
  { key: 'light', label: 'Jasność', def: 1, min: 0.3, max: 2.5, step: 0.05 },
  { key: 'cracks', label: 'Pęknięcia (gęstość)', def: 1, min: 0.3, max: 2.5, step: 0.05, rebuild: true },
  { key: 'jag', label: 'Poszarpanie rys', def: 1, min: 0.2, max: 2, step: 0.05, rebuild: true },
  { key: 'gold', label: 'Złoto (grubość)', def: 1, min: 0.3, max: 3, step: 0.05 },
  { key: 'glow', label: 'Poświata złota', def: 1, min: 0, max: 3, step: 0.05 },
  { key: 'seed', label: 'Ziarno', def: 5, min: 1, max: 99, step: 1, rebuild: true },
]

/** the silhouette as rectangles [x0, x1, y0, y1] (symmetric) plus the spire */
function building() {
  const R: [number, number, number, number][] = [
    [-0.62, 0.62, -0.95, -0.66], // wings
    [-0.6, -0.52, -0.66, -0.56], [0.52, 0.6, -0.66, -0.56], // wing pinnacles
    [-0.38, 0.38, -0.66, -0.36], // middle block
    [-0.36, -0.3, -0.36, -0.27], [0.3, 0.36, -0.36, -0.27], // corner towers
    [-0.21, 0.21, -0.36, 0.06], // tower base
    [-0.2, -0.16, 0.06, 0.13], [0.16, 0.2, 0.06, 0.13], // turrets
    [-0.15, 0.15, 0.06, 0.3], [-0.11, 0.11, 0.3, 0.44], [-0.08, 0.08, 0.44, 0.54], [-0.05, 0.05, 0.54, 0.64],
  ]
  const spire: V3[] = [[-0.022, 0.64, 0], [0.022, 0.64, 0], [0.003, 0.97, 0], [-0.003, 0.97, 0]]
  const inside = (x: number, y: number) => R.some(([a, b, c, d]) => x > a && x < b && y > c && y < d) || (y > 0.64 && y < 0.97 && Math.abs(x) < 0.022 * (1 - (y - 0.64) / 0.33) + 0.003)
  return { R, spire, inside }
}

export function mountA03(canvas: HTMLCanvasElement, getProps: () => Props, opts: { capture?: boolean } = {}) {
  return mountKit(canvas, getProps, { ...opts, background: 0x03040a }, (st) => {
    const P = getProps(), rand = makeRand(P.seed)
    st.ortho(0, 0.03, 0.66, 1.03)
    const U = st.U
    // night sky: a deep gradient with a few stars, a horizon glow
    st.scene.add(backdrop('vec2 c = floor(uv * uRes / 3.0); float s = step(0.9975, h21(c)) * (0.4 + 0.6 * h21(c + 3.0)); col = mix(vec3(0.006, 0.008, 0.02), vec3(0.02, 0.024, 0.045), smoothstep(0.9, 0.1, uv.y)) + vec3(0.7, 0.75, 0.9) * s * smoothstep(0.35, 0.8, uv.y);', U))
    const B = building()
    const mass = new Sketch(), cracks = new Sketch(), gold = new Sketch(), lines = new Sketch()
    const dark: [number, number, number, number] = [0.085, 0.085, 0.1, 1]
    for (const [a, b, c, d] of B.R) mass.poly([[a, c, 0], [b, c, 0], [b, d, 0], [a, d, 0]], -1, dark)
    mass.poly(B.spire, -1, dark)
    // the facade rhythm: vertical window bands and cornices, faint, so the silhouette reads as a building
    const winC: RGB = [0.14, 0.145, 0.175]
    for (const [a, b, c, d] of B.R) {
      if (b - a < 0.07) continue
      const nx = Math.max(2, Math.round((b - a) / 0.03))
      for (let i = 1; i < nx; i++) { const x = a + ((b - a) * i) / nx; lines.seg([x, c + 0.02, 0], [x, d - 0.02, 0], -1, -1, 1.1, 1.1, winC, 1) }
      lines.seg([a, d - 0.006, 0], [b, d - 0.006, 0], -1, -1, 1.6, 1.6, [0.15, 0.15, 0.18], 1)
    }
    // the ground line
    lines.seg([-3, -0.95, 0], [3, -0.95, 0], -1, -1, 1.2, 1.2, [0.12, 0.12, 0.15], 1)
    // cracks: a jagged network grown by colonization from points on the ground up through the mass
    const nodes: Node[] = []
    for (const x of [-0.45, -0.12, 0.05, 0.3, 0.52]) nodes.push({ p: [x + (rand() - 0.5) * 0.05, -0.95, 0], parent: -1, d: rand() * 0.05, kids: 0 })
    const att: V3[] = []
    while (att.length < 420 * P.cracks) { const x = (rand() - 0.5) * 1.3, y = -0.95 + rand() * 1.9; if (B.inside(x, y)) att.push([x, y, 0]) }
    // the spire and the upper tiers get a line of attractors so the crack climbs all the way to the tip
    for (let y = 0.3; y < 0.95; y += 0.03) att.push([(rand() - 0.5) * 0.02 * (1 - y), y, 0])
    colonize(nodes, 0, att, { infl: 0.16, kill: 0.03, step: 0.022, iters: 260, wobble: 1.4 * P.jag, rand, flat: (p) => [p[0], Math.max(-0.95, p[1]), 0] })
    const dMax = Math.max(...nodes.map((n) => n.d))
    const black: RGB = [0.0, 0.0, 0.0], au: RGB = [1.0, 0.76, 0.34]
    const hy = hyphae(cracks, rand, { curl: 1.2, step: 0.008, dots: false })
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]
      if (n.parent < 0) continue
      const q = nodes[n.parent]
      if (!B.inside((q.p[0] + n.p[0]) / 2, (q.p[1] + n.p[1]) / 2) && n.p[1] > -0.94) continue
      cracks.seg(q.p, n.p, -1, -1, 2.0, 1.6, black, 1)
      gold.seg(q.p, n.p, q.d / dMax, n.d / dMax, 1.5, 1.3, au, 1)
      // hairline crazing off the cracks, also filled with gold later
      if (rand() < 0.12) {
        const a = rand() * TAU
        hy.grow(n.p, [Math.cos(a), Math.sin(a), 0], -1, 0.02 + rand() * 0.035, 0.8, black, (p) => (B.inside(p[0], p[1]) ? [p[0], p[1], 0] : [n.p[0], n.p[1], 0]), 2)
      }
      if (!n.kids && rand() < 0.6) gold.dot(n.p, n.d / dMax + 0.01, [1, 0.85, 0.5], 1.2, rand())
    }
    // the crazing hairlines get their own gold copy with a growth time from the crack they leave
    const nC = cracks.E.length
    for (let i = 0; i < nC; i++) {
      if (cracks.G[i * 2] >= 0 || cracks.W[i * 2] > 1.5) continue
      const a: V3 = [cracks.A[i * 3], cracks.A[i * 3 + 1], 0], b: V3 = [cracks.B[i * 3], cracks.B[i * 3 + 1], 0]
      let bd = Infinity, gd = 0
      for (let j = 0; j < nodes.length; j += 3) { const d = Math.hypot(nodes[j].p[0] - a[0], nodes[j].p[1] - a[1]); if (d < bd) { bd = d; gd = nodes[j].d } }
      gold.seg(a, b, gd / dMax + bd * 2, gd / dMax + bd * 2 + 0.02, 0.8, 0.5, au, 0.9)
    }
    U.uAmb.value = 0
    setLight(U, 0, [0, 0, 1], [0, 0, 0], 1)
    const massM = fillMesh(mass, U, { mode: 'normal', pop: 0 }); massM.renderOrder = 1
    const lineM = strandMesh(lines, U, { mode: 'ink', lit: 0 }); lineM.renderOrder = 2
    const crackM = strandMesh(cracks, U, { mode: 'ink', lit: 0 }); crackM.renderOrder = 3
    const goldM = strandMesh(gold, U, { lit: 0 }); goldM.renderOrder = 4
    const dots = dotPoints(gold, U, { size: 2.6 }); dots.renderOrder = 5
    const shine = halo([0, 0.97, 0], [1, 0.8, 0.45], 220, U)
    for (const o of [massM, lineM, crackM, goldM, dots, shine.obj]) st.scene.add(o)
    return (phase, p) => {
      const s = storyAt(phase, 0.16)
      U.uFront.value = s.front; U.uRetract.value = s.retract
      U.uLight.value = p.light; U.uThick.value = p.gold; U.uGlowK.value = p.glow
      // the tip of the spire flares when the gold reaches it
      shine.k.value = Math.max(0, Math.min(1, (Math.min(s.front, s.retract) - 0.9) / 0.1)) * 1.4 * p.light
      U.uLift.value = 0.2
    }
  })
}
