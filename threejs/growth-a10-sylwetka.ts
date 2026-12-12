// Direction 10, "A silhouette of threads": a dark human figure (a built-in, mannequin-like silhouette drawn from round
// strokes) stands in the void. Mycelium leaves a lamp at its feet and fills it from the feet to the head, with neurons
// budding along the way like the trees in Cajal's drawings (somas with dendrites and an axon), and at the end the eyes
// light up. A smaller version: instead of a live camera the viewer may upload a photo; it is turned into a density
// mask inside the browser (canvas, no network) and the network grows where the picture is dark.
import { Mesh, PlaneGeometry, MeshBasicMaterial, CanvasTexture, type Object3D } from 'three'
import type { Knob } from './forms-params'
import type { Props } from './forms-common'
import { mountKit, Sketch, colonize, cords, hyphae, smoothTree, strandMesh, fillMesh, dotPoints, halo, backdrop, storyAt, setLight, drawMask, maskAt, sampleMask, caption, smoothstep, makeRand, TAU, type Mask, type Node, type V3, type RGB, type KitStage } from './growth-kit'

export const knobs: Knob[] = [
  { key: 'loop', label: 'Cykl (s)', def: 14, min: 6, max: 30, step: 0.5 },
  { key: 'light', label: 'Jasność', def: 1, min: 0.3, max: 2.5, step: 0.05 },
  { key: 'density', label: 'Gęstość sieci', def: 1, min: 0.3, max: 2.5, step: 0.05, rebuild: true },
  { key: 'neurons', label: 'Neurony (liczba)', def: 1, min: 0, max: 3, step: 0.05, rebuild: true },
  { key: 'eyes', label: 'Oczy (siła światła)', def: 1, min: 0, max: 3, step: 0.05 },
  { key: 'thick', label: 'Grubość nici', def: 1, min: 0.4, max: 3, step: 0.05 },
  { key: 'glow', label: 'Poświata', def: 1, min: 0, max: 3, step: 0.05 },
  { key: 'seed', label: 'Ziarno', def: 6, min: 1, max: 99, step: 1, rebuild: true },
]

const MW = 600, MH = 1000
let uploaded: { mask: Mask } | null = null

/** the built-in figure: head, neck, a tapered torso, arms and legs as round strokes, feet */
function figure(c: CanvasRenderingContext2D) {
  c.fillStyle = '#000'; c.strokeStyle = '#000'; c.lineCap = 'round'; c.lineJoin = 'round'
  c.beginPath(); c.ellipse(300, 150, 58, 74, 0, 0, TAU); c.fill()
  const stroke = (w: number, ...pts: number[]) => { c.lineWidth = w; c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.stroke() }
  stroke(46, 300, 210, 300, 270)
  c.beginPath(); c.moveTo(196, 282); c.quadraticCurveTo(300, 262, 404, 282); c.quadraticCurveTo(392, 420, 362, 560); c.lineTo(238, 560); c.quadraticCurveTo(208, 420, 196, 282); c.fill()
  for (const s of [-1, 1]) {
    const x = (v: number) => 300 + s * v
    stroke(50, x(98), 300, x(122), 450, x(130), 600)
    c.beginPath(); c.ellipse(x(131), 630, 24, 34, 0, 0, TAU); c.fill()
    stroke(70, x(36), 540, x(44), 740, x(48), 925)
    c.beginPath(); c.ellipse(x(56), 950, 44, 20, 0, 0, TAU); c.fill()
  }
}

interface Built { objs: Object3D[]; eyes: { k: { value: number } }[]; lh: { k: { value: number } } }

function build(st: KitStage, P: Props): Built {
  const rand = makeRand(P.seed)
  const photo = uploaded
  const mask = photo ? photo.mask : drawMask(MW, MH, figure)
  const s = 2 / MH, W = (px: number, py: number): V3 => [(px - MW / 2) * s, (MH / 2 - py) * s, 0]
  const objs: Object3D[] = []
  // the figure itself: a black silhouette in a faintly lit void (photos are not shown, only their network)
  if (!photo) {
    const cv = document.createElement('canvas'); cv.width = MW; cv.height = MH
    figure(cv.getContext('2d') as CanvasRenderingContext2D)
    const m = new Mesh(new PlaneGeometry(MW * s, MH * s), new MeshBasicMaterial({ map: new CanvasTexture(cv), transparent: true, color: 0x000000, depthWrite: false, depthTest: false }))
    m.renderOrder = -5; objs.push(m)
  }
  const sk = new Sketch(), neu = new Sketch(), rim = new Sketch()
  // the outline of the figure, faint and always there (photo: none)
  if (!photo) for (let i = 0; i < 2600; i++) {
    const x = rand() * MW, y = rand() * MH
    if (maskAt(mask, x, y) > 0.5 && (maskAt(mask, x + 4, y) < 0.5 || maskAt(mask, x - 4, y) < 0.5 || maskAt(mask, x, y + 4) < 0.5 || maskAt(mask, x, y - 4) < 0.5)) rim.dot(W(x, y), -1, [0.45, 0.55, 0.75], 0.5, rand())
  }
  const col = (y: number): RGB => { const t = Math.min(1, Math.max(0, (y + 1) / 2)); return [1.0 - 0.32 * t, 0.84 + 0.12 * t, 0.58 + 0.34 * t] }
  // growth from the lamp at the feet up through the body (attractors where the mask is dark)
  const lampP: V3 = W(photo ? 120 : 150, 985)
  const root: V3 = W(300, 990)
  const nodes: Node[] = [{ p: lampP, parent: -1, d: 0, kids: 0 }]
  for (let i = 1; i <= 8; i++) { const t = i / 8; nodes.push({ p: [lampP[0] + (root[0] - lampP[0]) * t, lampP[1] + (root[1] - lampP[1]) * t + Math.sin(t * Math.PI) * 0.01, 0], parent: i - 1, d: t * Math.abs(root[0] - lampP[0]), kids: 0 }) }
  const att: V3[] = sampleMask(mask, Math.round(1500 * P.density), rand, photo ? 1.6 : 1).map(([x, y]) => W(x, y))
  colonize(nodes, nodes.length - 1, att, { infl: 0.14, kill: 0.02, step: 0.012, iters: 400, wobble: 0.45, rand })
  smoothTree(nodes, 2)
  const dMax = Math.max(...nodes.map((n) => n.d))
  for (const n of nodes) n.d /= dMax
  cords(sk, nodes, { col: (n) => col(n.p[1]), radius: 0.55, maxK: 6 })
  const hy = hyphae(sk, rand, { curl: 1.2, step: 0.006 })
  for (const n of nodes) if (rand() < 0.25 * P.density) { const a = rand() * TAU; hy.grow(n.p, [Math.cos(a), Math.sin(a), 0], n.d, 0.02 + rand() * 0.04, 0.6, col(n.p[1]), (p) => p, 2, 0.8, 0.15) }
  // neurons in the manner of Cajal: a soma (a small filled triangle), branching dendrites, one long axon
  const hn = hyphae(neu, rand, { curl: 1.5, step: 0.005 })
  const nN = Math.round(46 * P.neurons)
  for (let k = 0; k < nN; k++) {
    const [mx, my] = sampleMask(mask, 1, rand, 2)[0] ?? [300, 400]
    const c = W(mx, my)
    let g = 1, bd = Infinity
    for (let i = 0; i < nodes.length; i += 2) { const d = Math.hypot(nodes[i].p[0] - c[0], nodes[i].p[1] - c[1]); if (d < bd) { bd = d; g = nodes[i].d } }
    g = Math.min(0.95, g + bd * 0.8)
    const r = 0.007 + rand() * 0.005, a0 = rand() * TAU, tc = col(c[1])
    neu.poly([0, 1, 2].map((i) => [c[0] + Math.cos(a0 + (i / 3) * TAU) * r, c[1] + Math.sin(a0 + (i / 3) * TAU) * r, 0] as V3), g, [tc[0], tc[1], tc[2], 0.9], c)
    for (let d = 0; d < 5; d++) { const a = a0 + (d / 5) * TAU + rand() * 0.4; hn.grow(c, [Math.cos(a), Math.sin(a), 0], g, 0.025 + rand() * 0.05, 0.8, tc, (p) => p, 1, 1, 0.3) }
    const aa = a0 + Math.PI; hn.grow(c, [Math.cos(aa), Math.sin(aa), 0], g, 0.08 + rand() * 0.08, 0.7, tc, (p) => p, 3, 0.9, 0.3)
  }
  // the lamp at the feet
  const lamp = new Sketch(), lc: RGB = [1, 0.8, 0.5]
  const L: V3 = [lampP[0], lampP[1] + 0.09, 0]
  lamp.line([lampP, [L[0], L[1] - 0.02, 0]], -1, -1, 1.0, 0.9, [0.7, 0.68, 0.62], 0.5)
  const hx: V3[] = [[-0.018, -0.02, 0], [0.018, -0.02, 0], [0.025, 0.025, 0], [-0.025, 0.025, 0], [-0.018, -0.02, 0]]
  lamp.line(hx.map((q) => [L[0] + q[0], L[1] + q[1], 0] as V3), -1, -1, 0.8, 0.8, lc, 0.9)
  for (let i = 0; i < 50; i++) { const a = rand() * TAU, r1 = 0.035 + Math.pow(rand(), 2) * 0.12; lamp.seg([L[0] + Math.cos(a) * 0.03, L[1] + Math.sin(a) * 0.03, 0], [L[0] + Math.cos(a) * r1, L[1] + Math.sin(a) * r1, 0], -1, -1, 0.5, 0.02, lc, 0.9) }
  const U = st.U
  const lh = halo(L, [1, 0.75, 0.45], 160, U)
  objs.push(dotPoints(rim, U, { size: 1.4 }), strandMesh(sk, U, { lit: 0.35 }), dotPoints(sk, U, { size: 1.8 }), strandMesh(neu, U, { lit: 0.2 }), fillMesh(neu, U, { mode: 'add', pop: 1 }), dotPoints(neu, U, { size: 1.6 }), strandMesh(lamp, U, { lit: 0 }), lh.obj)
  // the eyes (built-in figure only)
  const eyes: { k: { value: number } }[] = []
  if (!photo) for (const ex of [278, 322]) { const e = halo(W(ex, 140), [1, 0.86, 0.55], 120, U); objs.push(e.obj); eyes.push(e) }
  for (const o of objs) { o.frustumCulled = false; st.scene.add(o) }
  return { objs, eyes, lh }
}

export function mountA10(canvas: HTMLCanvasElement, getProps: () => Props, opts: { capture?: boolean } = {}) {
  return mountKit(canvas, getProps, { ...opts, background: 0x05070c }, (st) => {
    st.ortho(0, -0.12, 0.62, 1.16)
    const U = st.U
    st.scene.add(backdrop('float v = smoothstep(1.1, 0.1, length((uv - vec2(0.5, 0.42)) * vec2(asp, 1.0))); col = mix(vec3(0.012, 0.014, 0.02), vec3(0.07, 0.08, 0.1), v) + 0.006 * h21(floor(uv * uRes / 2.0));', U))
    let cur = build(st, getProps())
    const note = () => caption(uploaded ? 'Twoje zdjęcie zamienione w gęstość nici. Obraz został w przeglądarce, nic nie zostało wysłane.' : 'Hołd dla rysunków neuronów Santiago Ramóna y Cajala. Własne zdjęcie: przycisk „Wgraj zdjęcie”, obraz zostaje w przeglądarce.')
    note()
    if (!opts.capture) {
      document.querySelector('.ctl')?.remove()
      const bar = document.createElement('div'); bar.className = 'ctl'
      const lab = document.createElement('label'); lab.className = 'btn'; lab.textContent = 'Wgraj zdjęcie'; lab.title = 'Zdjęcie zostaje w przeglądarce, nic nie jest wysyłane'
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'
      lab.append(inp)
      const back = document.createElement('button'); back.type = 'button'; back.textContent = 'Sylwetka'
      const rebuild = () => { for (const o of cur.objs) { st.scene.remove(o); o.traverse((x) => (x as unknown as { geometry?: { dispose(): void } }).geometry?.dispose()) } cur = build(st, getProps()); note() }
      inp.addEventListener('change', () => {
        const f = inp.files?.[0]
        if (!f) return
        // processed locally: decoded into an image, drawn into a canvas, read back as a darkness mask
        const url = URL.createObjectURL(f), img = new Image()
        img.onload = () => {
          const mask = drawMask(MW, MH, (c) => {
            c.fillStyle = '#fff'; c.fillRect(0, 0, MW, MH)
            const k = Math.max(MW / img.width, MH / img.height), w = img.width * k, h = img.height * k
            c.drawImage(img, (MW - w) / 2, (MH - h) / 2, w, h)
          }, 'dark')
          URL.revokeObjectURL(url)
          uploaded = { mask }
          rebuild()
        }
        img.src = url
      })
      back.addEventListener('click', () => { uploaded = null; rebuild() })
      bar.append(lab, back); document.body.append(bar)
    }
    return (phase, p) => {
      const s = storyAt(phase, 0.08)
      U.uFront.value = s.front; U.uRetract.value = s.retract
      U.uLight.value = p.light; U.uThick.value = p.thick; U.uGlowK.value = p.glow
      U.uLift.value = 0.25
      const f = Math.min(s.front, s.retract)
      for (const e of cur.eyes) e.k.value = smoothstep(0.96, 1.02, f) * 2.2 * p.eyes
      cur.lh.k.value = 0.9 + 0.1 * Math.sin(phase * TAU * 6)
      setLight(U, 0, [0, -0.85, 0.3], [0.9, 0.7, 0.45], 2)
    }
  })
}
