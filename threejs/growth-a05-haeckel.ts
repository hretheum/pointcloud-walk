// Direction 5, "Haeckel plate": a plate in the spirit of "Kunstformen der Natur" (1899–1904). On cream paper one form
// grows in ink from a single point with radial symmetry: the growth rule (space colonization) runs in one half-wedge
// and is mirrored and rotated, with shells, pores, spines and a fringe, then washed with a faint sepia. The form turns
// by one symmetry step per loop (seamless); each loop is a new plate with a new invented species name. The form comes
// from its own rule; no engraving is copied.
import { Group, type Object3D } from 'three'
import type { Knob } from './forms-params'
import type { Props } from './forms-common'
import { mountKit, Sketch, colonize, hyphae, strandMesh, fillMesh, dotPoints, backdrop, storyAt, caption, makeRand, TAU, type Node, type V3, type RGB, type KitStage } from './growth-kit'

export const knobs: Knob[] = [
  { key: 'loop', label: 'Cykl (s)', def: 13, min: 6, max: 30, step: 0.5 },
  { key: 'plate', label: 'Numer tablicy (ziarno formy)', def: 1, min: 1, max: 99, step: 1, rebuild: true },
  { key: 'advance', label: 'Nowa tablica co pętlę (0/1)', def: 1, min: 0, max: 1, step: 1 },
  { key: 'fold', label: 'Krotność symetrii (0 = z ziarna)', def: 0, min: 0, max: 12, step: 1, rebuild: true },
  { key: 'density', label: 'Gęstość rysunku', def: 1, min: 0.3, max: 2.5, step: 0.05, rebuild: true },
  { key: 'thick', label: 'Grubość kreski', def: 1, min: 0.4, max: 2.5, step: 0.05 },
  { key: 'wash', label: 'Lawowanie (sepia)', def: 1, min: 0, max: 2, step: 0.05 },
]

const GEN1 = ['Myco', 'Hypho', 'Radio', 'Astro', 'Stauro', 'Cyrto', 'Lampro', 'Nocti', 'Sporo', 'Lumino', 'Plecto', 'Coro']
const GEN2 = ['myces', 'sphaera', 'discus', 'cyrtis', 'stella', 'plegma', 'lonche', 'scyphus', 'medusa', 'cystis']
const EP1 = ['bor', 'wil', 'grab', 'deb', 'mok', 'ols', 'lug', 'brzez', 'jod', 'kalin', 'jawor', 'mszar', 'leszcz', 'trzcin']
const EP2 = ['owiense', 'inense', 'ense', 'icum', 'iana', 'ensis']
export function speciesName(n: number) {
  if (n === 1) return 'Mycelium kinariense'
  const r = makeRand(n * 97 + 11), pick = <T>(a: T[]) => a[Math.floor(r() * a.length)]
  const g = pick(GEN1) + pick(GEN2), e = pick(EP1) + pick(EP2)
  return g + ' ' + e
}
const ROMAN = (n: number) => { const t: [number, string][] = [[90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]; let s = ''; for (const [v, k] of t) while (n >= v) { s += k; n -= v } return s }

function build(st: KitStage, plate: number, P: Props) {
  const rand = makeRand(plate * 31 + 7)
  const n = P.fold > 0 ? P.fold : [5, 6, 8, 7, 9, 6, 10, 5][plate % 8]
  const al = Math.PI / n
  const C: V3 = [0, 0.05, 0]
  const r1 = 0.07 + rand() * 0.05, r2 = r1 + 0.1 + rand() * 0.06, r3 = r2 + 0.09 + rand() * 0.06, spineL = r3 + 0.08 + rand() * 0.07
  const barbs = rand() < 0.6, fringe = rand() < 0.7
  const ink: RGB = [0.1, 0.14, 0.24], sepia: RGB = [0.33, 0.2, 0.1]
  // the half-wedge: polar attractors on the shells and along the spine, then colonization from the centre
  const pol = (r: number, a: number): V3 => [Math.cos(a) * r, Math.sin(a) * r, 0]
  const att: V3[] = []
  const k = P.density
  for (let i = 0; i < 26 * k; i++) att.push(pol(r1 * (0.6 + rand() * 0.45), rand() * al))
  for (let i = 0; i < 50 * k; i++) att.push(pol(r2 + (rand() - 0.5) * 0.03, rand() * al))
  for (let i = 0; i < 40 * k; i++) att.push(pol(r3 + (rand() - 0.5) * 0.02, rand() * al))
  for (let r = r3; r < spineL; r += 0.012) att.push(pol(r, 0.004))
  // a sparse lattice between the shells, so the colonization bridges them with branching struts
  for (let i = 0; i < 70 * k; i++) att.push(pol(r1 + rand() * (r3 - r1), rand() * al))
  const nodes: Node[] = [{ p: [0, 0, 0], parent: -1, d: 0, kids: 0 }]
  const clampW = (p: V3): V3 => { const r = Math.hypot(p[0], p[1]); let a = Math.atan2(p[1], p[0]); a = Math.min(al, Math.max(0, a)); return [Math.cos(a) * r, Math.sin(a) * r, 0] }
  colonize(nodes, 0, att, { infl: 0.15, kill: 0.014, step: 0.008, iters: 260, wobble: 0.25, rand, flat: clampW })
  const half = new Sketch()
  for (let i = 1; i < nodes.length; i++) { const q = nodes[nodes[i].parent]; half.seg(q.p, nodes[i].p, Math.hypot(...q.p), Math.hypot(...nodes[i].p), 1.15, 1.0, ink, 1) }
  // shells as fine arcs with pores (rings), the spine with barbs, a fringe of hairs
  const arc = (r: number, w: number, c: RGB) => { const m = 16; for (let i = 0; i < m; i++) half.seg(pol(r, (i / m) * al), pol(r, ((i + 1) / m) * al), r, r + 0.002, w, w, c, 1) }
  arc(r1, 1.3, ink); arc(r2, 1.1, ink); arc(r2 + 0.012, 0.6, ink); arc(r3, 1.2, ink)
  const pores = 3 + Math.floor(rand() * 3)
  for (const [rr, pr] of [[(r1 + r2) / 2, 0.014], [(r2 + r3) / 2, 0.011]] as [number, number][]) for (let i = 0; i < pores; i++) {
    const a = ((i + 0.5) / pores) * al, c = pol(rr, a)
    const m = 14
    for (let j = 0; j < m; j++) { const b0 = (j / m) * TAU, b1 = ((j + 1) / m) * TAU; half.seg([c[0] + Math.cos(b0) * pr, c[1] + Math.sin(b0) * pr, 0], [c[0] + Math.cos(b1) * pr, c[1] + Math.sin(b1) * pr, 0], rr, rr + 0.01, 0.8, 0.8, ink, 1) }
    half.dot(c, rr + 0.01, sepia, 0.6, rand())
  }
  for (let r = r3; r < spineL; r += 0.004) half.seg(pol(r, 0), pol(r + 0.004, 0), r, r + 0.004, 1.6 * (1 - (r - r3) / (spineL - r3)) + 0.3, 1.5 * (1 - (r - r3) / (spineL - r3)) + 0.3, ink, 1)
  if (barbs) for (let r = r3 + 0.02; r < spineL - 0.01; r += 0.018) half.seg(pol(r, 0), pol(r - 0.012, 0.06), r, r + 0.01, 0.8, 0.3, ink, 1)
  const hy = hyphae(half, rand, { curl: 2.2, step: 0.004, dots: false })
  if (fringe) for (let i = 0; i < 10 * k; i++) { const a = rand() * al, p = pol(r3, a); hy.grow(p, [Math.cos(a), Math.sin(a), 0], r3, 0.02 + rand() * 0.05, 0.6, sepia, clampW, 2, 1, 0.3) }
  half.dot(pol(spineL, 0), spineL + 0.01, ink, 1.4, 0.5)
  // mirror and rotate the half-wedge into the full form
  const full = new Sketch(), wash = new Sketch()
  const maxR = spineL + 0.05
  for (let c = 0; c < n; c++) for (const mir of [1, -1]) {
    const a0 = (c / n) * TAU, ca = Math.cos(a0), sa = Math.sin(a0)
    const T = (x: number, y: number): V3 => { const yy = y * mir; return [C[0] + x * ca - yy * sa, C[1] + x * sa + yy * ca, 0] }
    for (let i = 0; i < half.E.length; i++) full.seg(T(half.A[i * 3], half.A[i * 3 + 1]), T(half.B[i * 3], half.B[i * 3 + 1]), half.G[i * 2] / maxR, half.G[i * 2 + 1] / maxR, half.W[i * 2], half.W[i * 2 + 1], [half.C[i * 3], half.C[i * 3 + 1], half.C[i * 3 + 2]], 1)
    for (let i = 0; i < half.dG.length; i++) full.dot(T(half.dP[i * 3], half.dP[i * 3 + 1]), half.dG[i] / maxR, [half.dC[i * 3], half.dC[i * 3 + 1], half.dC[i * 3 + 2]], half.dS[i], half.dR[i])
  }
  // sepia wash on the shells (annuli), appearing as the drawing reaches them
  const annulus = (ra: number, rb: number, g: number, col: [number, number, number, number]) => {
    const m = 96
    for (let i = 0; i < m; i++) {
      const a0 = (i / m) * TAU, a1 = ((i + 1) / m) * TAU
      const A = [C[0] + Math.cos(a0) * ra, C[1] + Math.sin(a0) * ra, 0] as V3, B = [C[0] + Math.cos(a1) * ra, C[1] + Math.sin(a1) * ra, 0] as V3
      const A2 = [C[0] + Math.cos(a0) * rb, C[1] + Math.sin(a0) * rb, 0] as V3, B2 = [C[0] + Math.cos(a1) * rb, C[1] + Math.sin(a1) * rb, 0] as V3
      wash.tri(A, B, B2, g, col, C); wash.tri(A, B2, A2, g, col, C)
    }
  }
  const wk = P.wash
  annulus(0, r1, r1 / maxR, [0.62, 0.42, 0.24, 0.22 * wk])
  annulus(r1, r2, r2 / maxR, [0.55, 0.47, 0.32, 0.14 * wk])
  annulus(r2, r3, r3 / maxR, [0.3, 0.38, 0.45, 0.12 * wk])
  // the plate frame: a double rule, always there
  const frame = new Sketch()
  for (const [w, h, lw] of [[0.5, 0.78, 1.4], [0.485, 0.765, 0.6]] as [number, number, number][]) {
    const pts: V3[] = [[-w, -h, 0], [w, -h, 0], [w, h, 0], [-w, h, 0], [-w, -h, 0]]
    for (let i = 0; i < 4; i++) frame.seg(pts[i], pts[i + 1], -1, -1, lw, lw, [0.2, 0.17, 0.13], 1)
  }
  const U = st.U
  const grp = new Group()
  const wm = fillMesh(wash, U, { mode: 'normal', pop: 1 }); wm.renderOrder = 1
  const sm = strandMesh(full, U, { mode: 'ink', lit: 0 }); sm.renderOrder = 2
  const dm = dotPoints(full, U, { mode: 'ink', size: 2 }); dm.renderOrder = 3
  grp.add(wm, sm, dm)
  grp.position.set(C[0], C[1], 0)
  for (const o of grp.children) o.position.set(-C[0], -C[1], 0)
  const fm = strandMesh(frame, U, { mode: 'ink', lit: 0 }); fm.renderOrder = 0
  st.scene.add(grp, fm)
  return { objs: [grp, fm] as Object3D[], grp, n }
}

export function mountA05(canvas: HTMLCanvasElement, getProps: () => Props, opts: { capture?: boolean } = {}) {
  return mountKit(canvas, getProps, { ...opts, background: 0xeee6d2 }, (st) => {
    const P = getProps()
    st.ortho(0, 0, 0.56, 0.86)
    const U = st.U
    U.uGlowK.value = 0
    st.scene.add(backdrop('vec2 c = floor(uv * uRes / 1.5); float n = h21(c) * 0.5 + h21(floor(uv * uRes / 7.0)) * 0.5; float v = smoothstep(1.25, 0.35, length((uv - 0.5) * vec2(asp, 1.0) * 1.3)); col = mix(vec3(0.83, 0.77, 0.64), vec3(0.95, 0.92, 0.84), v) - 0.035 * n;', U))
    let plate = P.plate, last = -1
    let cur = build(st, plate, P)
    const top = caption('', 'cap ink plate-top'), bot = caption('', 'cap ink plate-bot')
    const label = () => {
      top.innerHTML = `<span style="letter-spacing:.2em">KUNSTFORMEN DES MYCELS</span><br>Tafel ${ROMAN(plate)}`
      bot.innerHTML = `<i style="font-size:1.25em">${speciesName(plate)}</i><br><span style="opacity:.75">Discomedusae fungorum · fig. ${plate}</span>`
    }
    label()
    return (phase, p) => {
      if (p.advance > 0.5 && last >= 0 && phase < last - 0.5) {
        for (const o of cur.objs) { st.scene.remove(o); o.traverse((x) => (x as unknown as { geometry?: { dispose(): void } }).geometry?.dispose()) }
        plate = plate + 1
        cur = build(st, plate, p)
        label()
      }
      last = phase
      const s = storyAt(phase, 0.1)
      U.uFront.value = s.front; U.uRetract.value = s.retract
      U.uThick.value = p.thick; U.uLight.value = 1
      cur.grp.rotation.z = (phase * TAU) / cur.n
      // keep the captions on the plate's top and bottom edges whatever the screen shape
      const cam = st.camera as unknown as { top: number; bottom: number }, h = st.size().h
      const y = (wy: number) => ((cam.top - wy) / (cam.top - cam.bottom)) * h
      top.style.top = `${y(0.74) + 4}px`; top.style.bottom = 'auto'
      bot.style.top = `${y(-0.58)}px`; bot.style.bottom = 'auto'
    }
  })
}
