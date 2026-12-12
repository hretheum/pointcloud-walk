// Direction 4, "A poem that grows": the words of Bolesław Leśmian's "W malinowym chruśniaku" (1920, public domain in
// the Polish original) sprout from the soil like climbers. Letters are not written: each word grows from a root in its
// line of soil, a creeper runs along the baseline and climbs into every glyph, whose outline (marching squares on a
// rasterized system font) it grows around in both directions; the last letter buds, and at the end the spores lift off. Every loop shows the
// next fragment; ?words=your words (a slash breaks the line) grows your own.
import type { Object3D } from 'three'
import type { Knob } from './forms-params'
import type { Props } from './forms-common'
import { mountKit, Sketch, hyphae, strandMesh, dotPoints, storyAt, setLight, drawMask, caption, makeRand, TAU, type V3, type RGB, type KitStage } from './growth-kit'

export const knobs: Knob[] = [
  { key: 'loop', label: 'Cykl (s)', def: 12, min: 6, max: 30, step: 0.5 },
  { key: 'light', label: 'Jasność', def: 1, min: 0.3, max: 2.5, step: 0.05 },
  { key: 'frag', label: 'Fragment wiersza (1–3)', def: 1, min: 1, max: 3, step: 1, rebuild: true },
  { key: 'advance', label: 'Następny fragment co pętlę (0/1)', def: 1, min: 0, max: 1, step: 1 },
  { key: 'density', label: 'Gęstość nici w literach', def: 1, min: 0.3, max: 2.5, step: 0.05, rebuild: true },
  { key: 'hair', label: 'Strzępki (włoski)', def: 1, min: 0, max: 3, step: 0.05, rebuild: true },
  { key: 'thick', label: 'Grubość nici', def: 1, min: 0.3, max: 3, step: 0.05 },
  { key: 'glow', label: 'Poświata', def: 1, min: 0, max: 3, step: 0.05 },
  { key: 'seed', label: 'Ziarno', def: 3, min: 1, max: 99, step: 1, rebuild: true },
]

// Bolesław Leśmian (1877–1937), "W malinowym chruśniaku", first three lines (Polish original, public domain)
const POEM = [
  ['W malinowym', 'chruśniaku,', 'przed ciekawych', 'wzrokiem'],
  ['Zapodziani', 'po głowy,', 'przez długie', 'godziny'],
  ['Zrywaliśmy', 'przybrane', 'w dojrzałość', 'maliny.'],
]
const SOURCE = 'Bolesław Leśmian, „W malinowym chruśniaku” (1920). Tekst w domenie publicznej.'

function wrap(text: string): string[] {
  if (text.includes('/')) return text.split('/').map((s) => s.trim()).filter(Boolean).slice(0, 6)
  const out: string[] = []
  let line = ''
  for (const w of text.trim().split(/\s+/)) { if ((line + ' ' + w).trim().length > 13 && line) { out.push(line); line = w } else line = (line + ' ' + w).trim() }
  if (line) out.push(line)
  return out.slice(0, 6)
}

function build(st: KitStage, lines: string[], P: Props) {
  const rand = makeRand(P.seed)
  const MW = 1400, LH = 240
  const H = lines.length * LH + 40
  const font = (px: number) => `bold ${px}px Georgia, 'Times New Roman', serif`
  let fs = 180
  const meas = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D
  meas.font = font(fs)
  const maxW = Math.max(...lines.map((l) => meas.measureText(l).width))
  if (maxW > 1300) fs = Math.floor((fs * 1300) / maxW)
  const base = (i: number) => 30 + i * LH + fs * 0.85
  const mask = drawMask(MW, H, (c) => { c.font = font(fs); c.textAlign = 'center'; c.fillStyle = '#000'; lines.forEach((l, i) => c.fillText(l, MW / 2, base(i))) })
  const s = 1.9 / MW
  const W = (px: number, py: number): V3 => [(px - MW / 2) * s, (H / 2 - py) * s, 0]
  st.ortho(0, 0, 1.02, Math.max(0.62, (H * s) / 2 + 0.1))
  // word boxes from the font metrics
  meas.font = font(fs)
  const words: { x0: number; x1: number; line: number }[] = []
  lines.forEach((l, i) => {
    const lw = meas.measureText(l).width, sp = meas.measureText(' ').width
    let x = MW / 2 - lw / 2
    for (const w of l.split(' ')) { const ww = meas.measureText(w).width; if (w) words.push({ x0: x - 4, x1: x + ww + 4, line: i }); x += ww + sp }
  })
  const sk = new Sketch()
  const col = (y: number): RGB => { const t = Math.min(1, Math.max(0, (y + 0.6) / 1.2)); return [0.98 - 0.3 * t, 0.86 + 0.1 * t, 0.62 + 0.26 * t] }
  const hy = hyphae(sk, rand, { curl: 1.6, step: 0.005 })
  // the outlines of the glyphs as a graph (marching squares on a 3 px grid): vertices on cell edges, linked by segments
  const C = 3, gw = Math.floor(MW / C), gh = Math.floor(H / C)
  const inside = (i: number, j: number) => (mask.v[Math.min(H - 1, j * C) * MW + Math.min(MW - 1, i * C)] > 0.5 ? 1 : 0)
  const vid = new Map<string, number>(), vp: V3[] = [], adj: number[][] = []
  const vert = (key: string, px: number, py: number) => { let k = vid.get(key); if (k === undefined) { k = vp.length; vid.set(key, k); vp.push(W(px, py)); adj.push([]) } return k }
  const edgeV = (i: number, j: number, e: number) => e === 0 ? vert(`h${i},${j}`, (i + 0.5) * C, j * C) : e === 1 ? vert(`v${i + 1},${j}`, (i + 1) * C, (j + 0.5) * C) : e === 2 ? vert(`h${i},${j + 1}`, (i + 0.5) * C, (j + 1) * C) : vert(`v${i},${j}`, i * C, (j + 0.5) * C)
  const CASES: number[][][] = [[], [[3, 2]], [[2, 1]], [[3, 1]], [[0, 1]], [[3, 0], [2, 1]], [[0, 2]], [[3, 0]], [[3, 0]], [[0, 2]], [[0, 3], [1, 2]], [[0, 1]], [[3, 1]], [[1, 2]], [[2, 3]], []]
  for (let j = 0; j < gh - 1; j++) for (let i = 0; i < gw - 1; i++) {
    const c = inside(i, j) * 8 + inside(i + 1, j) * 4 + inside(i + 1, j + 1) * 2 + inside(i, j + 1)
    for (const [e0, e1] of CASES[c]) { const a = edgeV(i, j, e0), b = edgeV(i, j, e1); adj[a].push(b); adj[b].push(a) }
  }
  // each word: a root in its soil, a creeper along the baseline, and from it every outline (contour) of the word is
  // entered at its lowest point and grown both ways around (growth time = distance along the plant)
  const gv = new Float32Array(vp.length).fill(-1)
  let order = 0, gMax = 0
  const lastTips: { p: V3; g: number }[] = []
  for (const wd of words) {
    const yb = base(wd.line), soil = W(0, yb + fs * 0.3)[1], baseY = W(0, yb + fs * 0.06)[1]
    const xl = W(wd.x0, 0)[0], xr = W(wd.x1, 0)[0]
    // contours of this word: connected components whose vertices fall in the word box
    const comps: number[][] = []
    const seen = new Uint8Array(vp.length)
    for (let v = 0; v < vp.length; v++) {
      if (seen[v] || vp[v][0] < xl || vp[v][0] > xr || Math.abs(vp[v][1] - (soil + 0.12)) > 0.2) continue
      const comp: number[] = [], st2 = [v]; seen[v] = 1
      while (st2.length) { const u = st2.pop() as number; comp.push(u); for (const w of adj[u]) if (!seen[w]) { seen[w] = 1; st2.push(w) } }
      if (comp.length > 6) comps.push(comp)
    }
    if (!comps.length) continue
    const off = order * 0.12
    order++
    const rx = xl + 0.02
    const root: V3 = [rx, soil, 0]
    // root hairs below the soil line
    for (let k = 0; k < 6; k++) { const a = -Math.PI / 2 + (rand() - 0.5) * 1.6; hy.grow(root, [Math.cos(a), Math.sin(a), 0], off, 0.02 + rand() * 0.03, 0.7, [0.75, 0.68, 0.55], (p) => [p[0], Math.min(p[1], soil), 0], 2, 0.6) }
    // the creeper: from the root up to the baseline and along it, slightly wavy
    const creep: V3[] = [root]
    for (let x = rx; x <= xr; x += 0.006) creep.push([x, baseY - 0.012 + Math.sin(x * 140) * 0.004 + Math.sin(x * 37) * 0.003, 0])
    const cg = (x: number) => off + (baseY - soil) + (x - rx)
    sk.line(creep, off, cg(xr), 1.3, 0.8, col(baseY), 0.9)
    comps.sort((a, b) => Math.min(...a.map((v) => vp[v][0])) - Math.min(...b.map((v) => vp[v][0])))
    for (const comp of comps) {
      let low = comp[0]
      for (const v of comp) if (vp[v][1] < vp[low][1] - 1e-6 || (Math.abs(vp[v][1] - vp[low][1]) < 1e-6 && vp[v][0] < vp[low][0])) low = v
      const ex = vp[low][0], g0 = cg(ex) + Math.abs(vp[low][1] - (baseY - 0.012))
      // a short tendril from the creeper to the contour
      sk.line([[ex, baseY - 0.012, 0], [ex + 0.003, (baseY + vp[low][1]) / 2, 0], vp[low]], cg(ex), g0, 1.0, 0.9, col(baseY), 0.9)
      gv[low] = g0
      const q = [low]
      for (let h = 0; h < q.length; h++) { const u = q[h]; for (const w of adj[u]) if (gv[w] < 0) { gv[w] = gv[u] + Math.hypot(vp[w][0] - vp[u][0], vp[w][1] - vp[u][1]); q.push(w) } }
      let tip = low
      for (const u of comp) {
        if (gv[u] > gv[tip]) tip = u
        for (const w of adj[u]) {
          if (w < u || gv[w] < 0) continue
          const [a, b] = gv[u] <= gv[w] ? [u, w] : [w, u]
          const A = vp[a], B = vp[b], nx = -(B[1] - A[1]), ny = B[0] - A[0], nl = Math.hypot(nx, ny) || 1
          sk.seg(A, B, gv[a], gv[b], 1.25, 1.25, col(A[1]), 1)
          // a second, thinner strand braided around the outline
          const o0 = Math.sin(gv[a] * 260) * 0.0018, o1 = Math.sin(gv[b] * 260) * 0.0018
          sk.seg([A[0] + (nx / nl) * o0, A[1] + (ny / nl) * o0, 0], [B[0] + (nx / nl) * o1, B[1] + (ny / nl) * o1, 0], gv[a], gv[b], 0.6, 0.6, col(A[1]), 0.8)
          gMax = Math.max(gMax, gv[b])
        }
        if (rand() < 0.05 * P.hair) { const a = rand() * TAU; hy.grow(vp[u], [Math.cos(a), Math.sin(a), 0], gv[u], 0.008 + rand() * 0.016, 0.5, col(vp[u][1]), (p) => [p[0], p[1], 0], 2, 0.7) }
        if (rand() < 0.04 * P.density) sk.dot(vp[u], gv[u], col(vp[u][1]), 0.8, rand())
      }
      lastTips.push({ p: vp[tip], g: gv[tip] })
    }
    // only the last contour of each word keeps its bud
    const keep = lastTips.pop()
    lastTips.length = Math.max(0, lastTips.length - (comps.length - 1))
    if (keep) lastTips.push(keep)
  }
  // soil lines: always there, a faint litter of fine threads under each line of text
  lines.forEach((_, i) => {
    const y = base(i) + fs * 0.3, l0 = W(MW / 2 - 640, y), l1 = W(MW / 2 + 640, y)
    for (let k = 0; k < 3; k++) {
      const pts: V3[] = []
      for (let j = 0; j <= 60; j++) { const t = j / 60; pts.push([l0[0] + (l1[0] - l0[0]) * t, l0[1] - 0.004 * k + Math.sin(t * 40 + k * 2) * 0.002, 0]) }
      sk.line(pts, -1, -1, 0.6, 0.6, [0.35, 0.3, 0.24], 0.6)
    }
  })
  // the last letter of each word buds, the last word of the poem flowers
  lastTips.forEach((t, k) => {
    const big = k === lastTips.length - 1, R = big ? 0.06 : 0.018, n = big ? 7 : 5
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + 0.4
      const pts: V3[] = []
      for (let j = 0; j <= 10; j++) { const u = j / 10, w = Math.sin(u * Math.PI) * 0.45; pts.push([t.p[0] + Math.cos(a + w * (j % 2 ? 1 : -1) * 0.3) * R * u, t.p[1] + Math.sin(a + w * 0.3) * R * u, 0]) }
      sk.line(pts, t.g + 0.01, t.g + 0.06, big ? 1.4 : 0.9, 0.4, [1, 0.62, 0.62], 1.2)
    }
    sk.dot(t.p, t.g + 0.05, [1, 0.8, 0.8], big ? 3 : 1.6, 0.5)
    gMax = Math.max(gMax, t.g + 0.06)
  })
  sk.normalize(gMax)
  const U = st.U
  const objs: Object3D[] = [strandMesh(sk, U, { lit: 0.4 }), dotPoints(sk, U, { size: 2.2 })]
  for (const o of objs) st.scene.add(o)
  return objs
}

export function mountA04(canvas: HTMLCanvasElement, getProps: () => Props, opts: { capture?: boolean } = {}) {
  return mountKit(canvas, getProps, { ...opts, background: 0x030304 }, (st) => {
    const P = getProps()
    // own words: ?words=… (?text=… still works, except ?text=1, which only opens the description panel)
    const q = new URLSearchParams(location.search), t0 = q.get('text')
    const custom = q.get('words') ?? (t0 && t0 !== '1' ? t0 : null)
    const U = st.U
    U.uAmb.value = 0.2
    setLight(U, 0, [0, 1.2, 0.6], [0.8, 0.6, 0.4], 0.6)
    let frag = P.frag - 1, last = -1
    let objs = build(st, custom ? wrap(custom) : POEM[frag], P)
    caption(custom ? 'Twoje słowa, wyhodowane z grzybni · <span style="opacity:.7">?words=…</span>' : SOURCE)
    return (phase, p) => {
      // a new fragment of the poem at the start of each loop (the loop ends in the dark, so the swap is invisible)
      if (!custom && p.advance > 0.5 && last >= 0 && phase < last - 0.5) {
        for (const o of objs) { st.scene.remove(o); (o as unknown as { geometry: { dispose(): void } }).geometry.dispose() }
        frag = (frag + 1) % POEM.length
        objs = build(st, POEM[frag], P)
      }
      last = phase
      const s = storyAt(phase)
      U.uFront.value = s.front; U.uRetract.value = s.retract
      U.uLight.value = p.light; U.uThick.value = p.thick; U.uGlowK.value = p.glow
      U.uLift.value = 1.2
    }
  })
}
