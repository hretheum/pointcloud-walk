// Urban succession for the abandoned district, drawn as fine glowing lines in the plant colour layer. Each species has
// its own shape grammar (as in the growth flora): pioneers in the joints and cracks (moss, lichen, meadow grass,
// dandelion, plantain, chickweed, knotweed, shepherd's purse), ruderal herbs (goosefoot, mugwort, wormwood, tansy,
// nettle, burdock, fireweed, goldenrod, evening primrose, wild carrot, mullein), woody colonisers (birch, willow,
// aspen, pine, maple, black locust, elder), climbers (Virginia creeper on walls, wild hop on lamp posts), and mature
// trees whose roots lift the slabs. Placement follows the logic of cracks: lines first, then patches, then thickets.
import { Sketch, colonize, cords, TAU, type Node, type V3, type RGB } from './growth-kit'

type Rand = () => number
const G = (k: number, rand: Rand): RGB => { const v = rand() * 0.12; return [0.38 + v + k * 0.1, 0.7 + v - k * 0.12, 0.34 + v * 0.5] }

export class Flora {
  constructor(public sk: Sketch, public rand: Rand, public g = -1) {}
  private L(pts: V3[], w0: number, w1: number, c: RGB, e = 0.5) { this.sk.line(pts, this.g, this.g, w0, w1, c, e) }
  private dot(p: V3, c: RGB, s = 1) { this.sk.dot(p, this.g, c, s, this.rand()) }
  /** a curved stem from p: direction (dx, dz) lean, height h, bend */
  private stem(p: V3, h: number, lean: number, ang: number, n = 6): V3[] {
    const out: V3[] = [p]
    for (let i = 1; i <= n; i++) { const t = i / n, b = lean * t * t; out.push([p[0] + Math.cos(ang) * b * h, p[1] + h * t, p[2] + Math.sin(ang) * b * h]) }
    return out
  }
  /** a leaf outline at p pointing along (a, tilt): length L, width W, shape: 0 lanceolate, 1 broad/heart, 2 toothed */
  private leaf(p: V3, a: number, tilt: number, L: number, W: number, c: RGB, shape = 0) {
    const dir: V3 = [Math.cos(a) * Math.cos(tilt), Math.sin(tilt), Math.sin(a) * Math.cos(tilt)], side: V3 = [-Math.sin(a), 0, Math.cos(a)]
    const n = 5
    for (const s of [-1, 1]) {
      const pts: V3[] = []
      for (let i = 0; i <= n; i++) {
        const t = i / n
        let w = Math.sin(Math.PI * Math.pow(t, shape === 1 ? 0.6 : 0.85)) * W * (shape === 1 ? 1.2 : 1)
        if (shape === 2 && i % 2 === 1) w *= 1.35
        pts.push([p[0] + dir[0] * L * t + side[0] * w * s, p[1] + dir[1] * L * t, p[2] + dir[2] * L * t + side[2] * w * s])
      }
      this.L(pts, 0.45, 0.25, c)
    }
    this.L([p, [p[0] + dir[0] * L, p[1] + dir[1] * L, p[2] + dir[2] * L]], 0.35, 0.15, c, 0.35)
  }
  private rosette(p: V3, n: number, L: number, W: number, c: RGB, shape = 0) { for (let i = 0; i < n; i++) this.leaf(p, (i / n) * TAU + this.rand() * 0.4, 0.12 + this.rand() * 0.15, L * (0.7 + this.rand() * 0.4), W, c, shape) }
  // ---------- pioneers (years 1–5)
  moss(p: V3, r: number) { const c: RGB = [0.22, 0.45, 0.2]; for (let i = 0; i < 18; i++) { const a = this.rand() * TAU, l = r * (0.3 + this.rand() * 0.7), q: V3 = [p[0] + Math.cos(a) * l, p[1] + 0.01, p[2] + Math.sin(a) * l]; this.L([p, [p[0] + Math.cos(a + 0.4) * l * 0.5, p[1] + 0.02, p[2] + Math.sin(a + 0.4) * l * 0.5], q], 0.5, 0.3, c, 0.3); if (i % 3 === 0) this.dot(q, c, 0.6) } }
  lichen(p: V3, r: number) { const c: RGB = [0.45, 0.48, 0.3]; for (let k = 0; k < 3; k++) { const rr = r * (0.4 + k * 0.3), pts: V3[] = []; for (let i = 0; i <= 14; i++) { const a = (i / 14) * TAU, w = 1 + 0.25 * Math.sin(a * 5 + k); pts.push([p[0] + Math.cos(a) * rr * w, p[1] + 0.01, p[2] + Math.sin(a) * rr * w]) } this.L(pts, 0.4, 0.4, c, 0.25) } }
  grass(p: V3, h: number) { const c = G(0.3, this.rand); for (let k = 0; k < 6 + this.rand() * 6; k++) { const a = this.rand() * TAU, l = h * (0.5 + this.rand() * 0.6); this.L(this.stem(p, l, 0.5 + this.rand() * 0.5, a, 3), 0.55, 0.12, c, 0.5) } }
  dandelion(p: V3) { const c = G(0.1, this.rand); this.rosette(p, 7, 0.14, 0.025, c, 2); for (let k = 0; k < 1 + Math.floor(this.rand() * 2); k++) { const s = this.stem(p, 0.2 + this.rand() * 0.15, 0.3, this.rand() * TAU, 4); this.L(s, 0.45, 0.35, c); const top = s[s.length - 1]; if (this.rand() < 0.5) this.dot(top, [0.75, 0.68, 0.2], 1.4); else for (let i = 0; i < 14; i++) { const a = this.rand() * TAU, b = this.rand() * Math.PI; this.L([top, [top[0] + Math.cos(a) * Math.sin(b) * 0.03, top[1] + Math.cos(b) * 0.03, top[2] + Math.sin(a) * Math.sin(b) * 0.03]], 0.25, 0.15, [0.7, 0.72, 0.65], 0.4) } } }
  plantain(p: V3) { const c = G(0, this.rand); this.rosette(p, 5, 0.12, 0.045, c, 1); const s = this.stem(p, 0.18 + this.rand() * 0.12, 0.2, this.rand() * TAU, 4); this.L(s, 0.45, 0.3, c); const t = s[s.length - 1]; this.L([t, [t[0], t[1] + 0.06, t[2]]], 1.2, 0.6, [0.42, 0.45, 0.3], 0.4) }
  chickweed(p: V3) { const c = G(0.2, this.rand); for (let k = 0; k < 5; k++) { let q = p, a = this.rand() * TAU; for (let i = 0; i < 6; i++) { a += (this.rand() - 0.5) * 0.8; const n: V3 = [q[0] + Math.cos(a) * 0.04, q[1] + 0.01, q[2] + Math.sin(a) * 0.04]; this.L([q, n], 0.35, 0.3, c, 0.4); if (i % 2) for (const s of [-1, 1]) this.leaf(n, a + s * 1.3, 0.1, 0.02, 0.008, c, 1); q = n } if (this.rand() < 0.4) this.dot(q, [0.7, 0.72, 0.7], 0.7) } }
  knotweed(p: V3) { const c = G(0.25, this.rand); for (let k = 0; k < 4; k++) { let q = p, a = this.rand() * TAU; const pts: V3[] = [q]; for (let i = 0; i < 9; i++) { a += (this.rand() - 0.5) * 0.9; q = [q[0] + Math.cos(a) * 0.05, 0.01, q[2] + Math.sin(a) * 0.05]; pts.push(q); if (i % 2) this.leaf(q, a + 1.2, 0.05, 0.025, 0.007, c) } this.L(pts, 0.35, 0.25, c, 0.4) } }
  shepherdsPurse(p: V3) { const c = G(0.15, this.rand); this.rosette(p, 6, 0.08, 0.015, c, 2); const s = this.stem(p, 0.25 + this.rand() * 0.15, 0.15, this.rand() * TAU, 6); this.L(s, 0.4, 0.25, c); for (let i = 2; i < s.length; i++) { const a = this.rand() * TAU, q: V3 = [s[i][0] + Math.cos(a) * 0.03, s[i][1] + 0.01, s[i][2] + Math.sin(a) * 0.03]; this.L([s[i], q], 0.3, 0.2, c); for (const k of [-1, 1]) this.L([q, [q[0] + Math.cos(a + k * 0.6) * 0.012, q[1] + 0.012, q[2] + Math.sin(a + k * 0.6) * 0.012]], 0.3, 0.2, c, 0.35) } }
  // ---------- ruderal herbs (5–15 years)
  private upright(p: V3, h: number, c: RGB, leaves: (q: V3, a: number, t: number) => void, branches = 0, n = 8) {
    const s = this.stem(p, h, 0.15 + this.rand() * 0.2, this.rand() * TAU, n)
    this.L(s, 0.7, 0.3, c)
    for (let i = 1; i < s.length; i++) leaves(s[i], (i * 2.4) % TAU, i / s.length)
    for (let b = 0; b < branches; b++) { const i = 2 + Math.floor(this.rand() * (n - 3)), a = this.rand() * TAU, q = s[i], l = h * (0.2 + this.rand() * 0.2); const e: V3 = [q[0] + Math.cos(a) * l * 0.5, q[1] + l, q[2] + Math.sin(a) * l * 0.5]; this.L([q, e], 0.45, 0.25, c) }
    return s
  }
  goosefoot(p: V3) { const c = G(0.05, this.rand); this.upright(p, 0.5 + this.rand() * 0.4, c, (q, a, t) => { if (t < 0.85) this.leaf(q, a, -0.1, 0.06 * (1.2 - t), 0.03, c, 1); else this.dot(q, [0.5, 0.6, 0.4], 0.8) }, 3) }
  mugwort(p: V3) { for (let k = 0; k < 3; k++) { const c = G(0.2, this.rand), q: V3 = [p[0] + (this.rand() - 0.5) * 0.3, p[1], p[2] + (this.rand() - 0.5) * 0.3]; const s = this.upright(q, 0.9 + this.rand() * 0.6, c, (r, a, t) => { if (t < 0.7) { this.leaf(r, a, 0, 0.07, 0.02, c, 2); this.leaf(r, a + 0.5, 0.1, 0.05, 0.015, c, 2) } }, 4, 10); const top = s[s.length - 1]; for (let i = 0; i < 10; i++) this.dot([top[0] + (this.rand() - 0.5) * 0.12, top[1] - this.rand() * 0.25, top[2] + (this.rand() - 0.5) * 0.12], [0.55, 0.5, 0.4], 0.6) } }
  wormwood(p: V3) { const c: RGB = [0.55, 0.62, 0.55]; for (let k = 0; k < 4; k++) this.upright([p[0] + (this.rand() - 0.5) * 0.3, p[1], p[2] + (this.rand() - 0.5) * 0.3], 0.5 + this.rand() * 0.4, c, (r, a, t) => { for (let j = 0; j < 3; j++) this.L([r, [r[0] + Math.cos(a + j) * 0.05, r[1] + 0.03, r[2] + Math.sin(a + j) * 0.05]], 0.3, 0.15, c, 0.4); if (t > 0.7) this.dot(r, [0.65, 0.65, 0.45], 0.6) }, 2) }
  tansy(p: V3) { const c = G(0.1, this.rand); for (let k = 0; k < 3; k++) { const s = this.upright([p[0] + (this.rand() - 0.5) * 0.25, p[1], p[2] + (this.rand() - 0.5) * 0.25], 0.7 + this.rand() * 0.4, c, (r, a, t) => { if (t < 0.75) this.leaf(r, a, 0, 0.1, 0.025, c, 2) }, 0); const top = s[s.length - 1]; for (let i = 0; i < 12; i++) { const a = this.rand() * TAU, r = this.rand() * 0.09, b: V3 = [top[0] + Math.cos(a) * r, top[1] + 0.03, top[2] + Math.sin(a) * r]; this.L([top, b], 0.3, 0.2, c); this.dot(b, [0.8, 0.68, 0.15], 1.1) } } }
  nettle(p: V3, n: number) { for (let k = 0; k < n; k++) { const c = G(-0.1, this.rand), q: V3 = [p[0] + (this.rand() - 0.5) * 0.9, p[1], p[2] + (this.rand() - 0.5) * 0.9]; this.upright(q, 0.6 + this.rand() * 0.6, c, (r, a, t) => { if (t < 0.95) for (const s of [0, Math.PI]) this.leaf(r, a + s, -0.15, 0.08 * (1.1 - t * 0.6), 0.03, c, 2) }, 0, 9) } }
  burdock(p: V3) { const c = G(-0.15, this.rand); for (let i = 0; i < 5; i++) this.leaf(p, (i / 5) * TAU + this.rand(), 0.2, 0.35 + this.rand() * 0.15, 0.16, c, 1); const s = this.upright(p, 0.9 + this.rand() * 0.4, c, () => {}, 4); for (let i = 3; i < s.length; i++) this.dot(s[i], [0.45, 0.25, 0.35], 1.4) }
  fireweed(p: V3) { for (let k = 0; k < 4; k++) { const c = G(0, this.rand), q: V3 = [p[0] + (this.rand() - 0.5) * 0.4, p[1], p[2] + (this.rand() - 0.5) * 0.4]; this.upright(q, 1.0 + this.rand() * 0.5, c, (r, a, t) => { if (t < 0.6) this.leaf(r, a, 0.1, 0.1, 0.012, c); else this.dot(r, [0.75, 0.3, 0.55], 1.3) }, 0, 10) } }
  goldenrod(p: V3) { for (let k = 0; k < 5; k++) { const c = G(0.1, this.rand), q: V3 = [p[0] + (this.rand() - 0.5) * 0.5, p[1], p[2] + (this.rand() - 0.5) * 0.5]; const s = this.upright(q, 0.9 + this.rand() * 0.4, c, (r, a, t) => { if (t < 0.7) this.leaf(r, a, 0.05, 0.08, 0.012, c) }, 0, 9); const top = s[s.length - 1], a = this.rand() * TAU; for (let i = 0; i < 6; i++) { const t = i / 6, b: V3 = [top[0] + Math.cos(a) * 0.12 * t, top[1] + 0.05 * Math.sin(t * 3), top[2] + Math.sin(a) * 0.12 * t]; this.dot(b, [0.8, 0.68, 0.12], 1.0); this.L([top, b], 0.3, 0.2, c, 0.3) } } }
  eveningPrimrose(p: V3) { const c = G(0.05, this.rand); this.rosette(p, 6, 0.12, 0.02, c); this.upright(p, 0.8 + this.rand() * 0.4, c, (r, a, t) => { if (t < 0.6) this.leaf(r, a, 0.1, 0.07, 0.015, c); else if (this.rand() < 0.5) this.dot(r, [0.85, 0.8, 0.25], 1.5) }, 1) }
  wildCarrot(p: V3) { const c = G(0.15, this.rand); const s = this.upright(p, 0.7 + this.rand() * 0.3, c, (r, a, t) => { if (t < 0.4) this.leaf(r, a, 0, 0.1, 0.02, c, 2) }, 0); const top = s[s.length - 1]; for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, e: V3 = [top[0] + Math.cos(a) * 0.08, top[1] + 0.05, top[2] + Math.sin(a) * 0.08]; this.L([top, e], 0.3, 0.2, c); for (let j = 0; j < 3; j++) this.dot([e[0] + (this.rand() - 0.5) * 0.02, e[1], e[2] + (this.rand() - 0.5) * 0.02], [0.75, 0.75, 0.7], 0.6) } }
  mullein(p: V3) { const c: RGB = [0.5, 0.62, 0.45]; this.rosette(p, 7, 0.25, 0.08, c, 1); const s = this.stem(p, 1.2 + this.rand() * 0.6, 0.05, this.rand() * TAU, 12); this.L(s, 1.0, 0.6, c); for (let i = 5; i < s.length; i++) for (let j = 0; j < 3; j++) this.dot([s[i][0] + (this.rand() - 0.5) * 0.06, s[i][1], s[i][2] + (this.rand() - 0.5) * 0.06], [0.85, 0.75, 0.2], 1.0) }
  // ---------- woody colonisers (10–35 years)
  private tree(p: V3, h: number, o: { c: RGB; trunk: RGB; crownR: number; crownY: number; nAtt: number; pendulous?: number; leaf?: (q: V3, a: number) => void; multi?: number; wob?: number; step?: number }) {
    const stems = o.multi ?? 1
    for (let m = 0; m < stems; m++) {
      const bx = p[0] + (m ? (this.rand() - 0.5) * h * 0.15 : 0), bz = p[2] + (m ? (this.rand() - 0.5) * h * 0.15 : 0)
      const tn: Node[] = [{ p: [bx, p[1], bz], parent: -1, d: 0, kids: 0 }]
      const lean = (this.rand() - 0.5) * 0.15 * (m ? 3 : 1), la = this.rand() * TAU
      for (let y = h * 0.06; y < h * o.crownY; y += h * 0.06) tn.push({ p: [bx + Math.cos(la) * lean * y, p[1] + y, bz + Math.sin(la) * lean * y], parent: tn.length - 1, d: 0, kids: 0 })
      const ta: V3[] = []
      for (let i = 0; i < o.nAtt; i++) { const u = this.rand() * 2 - 1, v = this.rand() * 2 - 1, w = this.rand() * 2 - 1; if (u * u + v * v + w * w < 1) ta.push([bx + u * o.crownR, p[1] + h * (o.crownY + 0.5 * (1 - o.crownY)) + v * h * (1 - o.crownY) * 0.55, bz + w * o.crownR]) }
      colonize(tn, tn.length - 1, ta, { infl: o.crownR * 1.4, kill: h * 0.05, step: o.step ?? h * 0.045, iters: 90, wobble: o.wob ?? 0.6, rand: this.rand })
      const s0 = this.sk.E.length
      cords(this.sk, tn, { col: (n) => (n.p[1] - p[1] < h * o.crownY ? o.trunk : o.c), emit: () => 0.4, radius: 3, maxK: 4 })
      for (let i = s0 * 2; i < this.sk.G.length; i++) this.sk.G[i] = this.g
      for (const n of tn) if (!n.kids) {
        if (o.pendulous) this.L([n.p, [n.p[0] + (this.rand() - 0.5) * 0.1, n.p[1] - o.pendulous * (0.5 + this.rand()), n.p[2] + (this.rand() - 0.5) * 0.1]], 0.35, 0.15, o.c, 0.4)
        if (o.leaf && this.rand() < 0.35) o.leaf(n.p, this.rand() * TAU)
      }
    }
  }
  birch(p: V3, h: number) { this.tree(p, h, { c: G(0.25, this.rand), trunk: [0.75, 0.74, 0.7], crownR: h * 0.22, crownY: 0.4, nAtt: 70 + h * 10, pendulous: h * 0.08, leaf: (q, a) => this.leaf(q, a, -0.6, 0.04, 0.02, G(0.3, this.rand), 1), wob: 0.4 }) }
  willow(p: V3, h: number) { this.tree(p, h, { c: [0.5, 0.65, 0.45], trunk: [0.42, 0.38, 0.3], crownR: h * 0.4, crownY: 0.25, nAtt: 90, multi: 4, leaf: (q, a) => this.leaf(q, a, -0.4, 0.1, 0.012, [0.5, 0.65, 0.45]), wob: 0.8 }) }
  aspen(p: V3, h: number) { this.tree(p, h, { c: G(0.1, this.rand), trunk: [0.55, 0.58, 0.5], crownR: h * 0.18, crownY: 0.5, nAtt: 70, leaf: (q, a) => this.leaf(q, a, 0, 0.04, 0.03, G(0.15, this.rand), 1), wob: 0.3 }) }
  pine(p: V3, h: number) {
    const c: RGB = [0.3, 0.52, 0.36], tr: RGB = [0.55, 0.38, 0.25], tiers = 5 + Math.floor(this.rand() * 3)
    this.L(this.stem(p, h, 0.05, this.rand() * TAU, 10), 1.2, 0.4, tr, 0.4)
    for (let k = 1; k <= tiers; k++) { const y = h * (0.3 + 0.65 * k / tiers), R = h * 0.28 * (1 - k / (tiers + 1.5)); for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + k, e: V3 = [p[0] + Math.cos(a) * R, p[1] + y - R * 0.15, p[2] + Math.sin(a) * R]; this.L([[p[0], p[1] + y, p[2]], e], 0.6, 0.3, tr, 0.35); for (let j = 0; j < 6; j++) { const q: V3 = [e[0] + (this.rand() - 0.5) * R * 0.5, e[1] + (this.rand() - 0.3) * 0.15, e[2] + (this.rand() - 0.5) * R * 0.5]; this.L([e, q], 0.4, 0.2, c, 0.5) } } }
  }
  maple(p: V3, h: number) { this.tree(p, h, { c: G(0, this.rand), trunk: [0.45, 0.42, 0.35], crownR: h * 0.3, crownY: 0.35, nAtt: 80, leaf: (q, a) => { for (let i = 0; i < 5; i++) this.leaf(q, a + (i - 2) * 0.5, 0.1, 0.05, 0.015, G(0.05, this.rand)) }, wob: 0.5 }) }
  locust(p: V3, h: number) { this.tree(p, h, { c: G(0.2, this.rand), trunk: [0.42, 0.35, 0.28], crownR: h * 0.3, crownY: 0.45, nAtt: 60, leaf: (q, a) => { const d: V3 = [Math.cos(a) * 0.18, -0.03, Math.sin(a) * 0.18]; this.L([q, [q[0] + d[0], q[1] + d[1], q[2] + d[2]]], 0.3, 0.2, G(0.2, this.rand), 0.4); for (let i = 1; i < 6; i++) for (const s of [-1, 1]) this.leaf([q[0] + d[0] * i / 6, q[1] + d[1] * i / 6, q[2] + d[2] * i / 6], a + s * 1.3, 0, 0.03, 0.012, G(0.2, this.rand), 1) }, wob: 1.2 }) }
  elder(p: V3, h: number) { this.tree(p, h, { c: G(0.05, this.rand), trunk: [0.5, 0.48, 0.42], crownR: h * 0.45, crownY: 0.2, nAtt: 70, multi: 5, leaf: (q, a) => { if (this.rand() < 0.35) for (let i = 0; i < 8; i++) this.dot([q[0] + (this.rand() - 0.5) * 0.15, q[1] + 0.03, q[2] + (this.rand() - 0.5) * 0.15], [0.72, 0.72, 0.62], 0.7); else this.leaf(q, a, -0.2, 0.08, 0.025, G(0.05, this.rand)) }, wob: 0.9 }) }
  // ---------- climbers
  /** Virginia creeper on a wall: tendrils climbing from the foot, palmate five-leaf clusters (o, up the wall, across it) */
  creeper(base: V3, across: V3, out: V3, H: number, W: number) {
    const c: RGB = [0.55, 0.5, 0.32]
    for (let k = 0; k < 6; k++) {
      let u = (this.rand() - 0.5) * W, v = 0
      const pts: V3[] = []
      while (v < H) { u += (this.rand() - 0.5) * 0.6; v += 0.25 + this.rand() * 0.2; const q: V3 = [base[0] + across[0] * u + out[0] * 0.08, base[1] + v, base[2] + across[2] * u + out[2] * 0.08]; pts.push(q); if (this.rand() < 0.3) for (let i = 0; i < 5; i++) this.leaf(q, Math.atan2(across[2], across[0]) + (i - 2) * 0.55 + (this.rand() < 0.5 ? 0 : Math.PI), 0.5, 0.09, 0.03, c) }
      if (pts.length > 1) this.L(pts, 0.5, 0.3, [0.45, 0.4, 0.3], 0.35)
    }
  }
  /** wild hop twining up a pole (a vertical rod from base to height h) with cones */
  hop(base: V3, h: number) { const c = G(0.2, this.rand); for (let k = 0; k < 2; k++) { const pts: V3[] = [], a0 = this.rand() * TAU; for (let i = 0; i <= 40; i++) { const t = i / 40, a = a0 + t * TAU * 6; pts.push([base[0] + Math.cos(a) * 0.12, base[1] + t * h, base[2] + Math.sin(a) * 0.12]); if (i % 5 === 0) this.leaf(pts[i], a, 0, 0.08, 0.04, c, 2); if (i % 7 === 3) this.dot(pts[i], [0.6, 0.7, 0.4], 1.2) } this.L(pts, 0.45, 0.3, c) } }
  // ---------- mature trees that lift the slabs (the caller lifts the ground points around them)
  mature(p: V3, h: number) {
    const r = this.rand()
    if (r < 0.5) this.birch(p, h); else if (r < 0.75) this.aspen(p, h); else this.maple(p, h)
    // surface roots radiating over the broken slabs
    for (let k = 0; k < 7; k++) { const a = this.rand() * TAU, pts: V3[] = []; for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push([p[0] + Math.cos(a + Math.sin(t * 3) * 0.2) * t * h * 0.25, p[1] + 0.12 * (1 - t), p[2] + Math.sin(a + Math.sin(t * 3) * 0.2) * t * h * 0.25]) } this.L(pts, 1.2, 0.4, [0.5, 0.42, 0.32], 0.3) }
  }
}
