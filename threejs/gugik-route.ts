// The walk of a GUGiK place: a random walk on the OpenStreetMap street graph (ODbL), endless, seeded (?route=).
// At each intersection it picks the next street at random (never back the way it came, recent streets less likely,
// `wander` trades exploring against coming back to the place's main square); corners are rounded (a moving average over
// the resampled line, radius from `turnRate`) and the walk eases into a slower pace in them; heading and pace are
// continuous in time, so turns read as one smooth curve. It never turns round on screen:
// at a dead end or the edge of the data it cuts on motion (one frame) to the camera already travelling back into
// the area, at the same speed; the cut is flagged so the page can flash the scan if `cutStyle` asks for it.

export interface StreetEdge { a: number; b: number; pts: [number, number][]; hw: string; surface: string; width: number; name?: string }
export interface Streets { nodes: [number, number][]; edges: StreetEdge[]; source: string }

const DRIVE = new Set(['primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service', 'pedestrian'])

/** mulberry32 */
export function seeded(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

export interface Route {
  /** samples every ~1 m: x, y (local metres), time (s, cumulative), cut (1 where a new leg starts after a cut) */
  x: Float32Array; y: Float32Array; t: Float32Array; cut: Uint8Array; n: number; T: number
  /** position, heading and whether a cut happened since time t0 */
  /** dx, dy: the walking direction; gx, gy: the gaze, toward the path itself 22 m ahead (so the eye leads a turn into the new street) */
  at(time: number): { x: number; y: number; dx: number; dy: number; gx: number; gy: number; i: number }
  ahead(i: number, m: number): [number, number]
  cutBetween(t0: number, t1: number): boolean
}

export function buildRoute(S: Streets, o: { foot?: boolean; seed: number; speed: number; turnRate: number; wander: number; square: [number, number]; lenM?: number; inside: (x: number, y: number) => boolean; solid?: (x: number, y: number) => boolean }): Route {
  const rand = seeded(o.seed)
  // the drivable graph: adjacency from the route-eligible edges
  // a street that runs through a building for more than 2 m (a gate passage, a tunnel under a block) is left out:
  // the scan has no archway, so the camera would fly through a wall
  const through = (e: StreetEdge) => { if (!o.solid) return false; let run = 0; for (let i = 1; i < e.pts.length; i++) { const [ax, ay] = e.pts[i - 1], [bx, by] = e.pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.5)); for (let k = 0; k < n; k++) { if (o.solid(ax + (bx - ax) * (k / n), ay + (by - ay) * (k / n))) { run += Math.hypot(bx - ax, by - ay) / n; if (run > 2) return true } else run = 0 } } return false }
  const E = S.edges.filter((e) => (DRIVE.has(e.hw) || (o.foot && (e.hw === 'footway' || e.hw === 'path' || e.hw === 'steps'))) && e.pts.length >= 2 && e.pts.some(([x, y]) => o.inside(x, y)) && !through(e))
  const adj = new Map<number, number[]>()
  E.forEach((e, i) => { for (const v of [e.a, e.b]) (adj.get(v) ?? adj.set(v, []).get(v)!).push(i) })
  // keep the largest connected part
  const comp = new Map<number, number>(); let best = -1, bestN = 0
  for (const v of adj.keys()) if (!comp.has(v)) { const st = [v]; comp.set(v, v); let n = 0; while (st.length) { const u = st.pop()!; n++; for (const ei of adj.get(u)!) { const w = E[ei].a === u ? E[ei].b : E[ei].a; if (!comp.has(w)) { comp.set(w, v); st.push(w) } } } if (n > bestN) { bestN = n; best = v } }
  const ok = (ei: number) => comp.get(E[ei].a) === best
  const dSq = (v: number) => Math.hypot(S.nodes[v][0] - o.square[0], S.nodes[v][1] - o.square[1])
  // legs: sequences of points between cuts
  const legs: [number, number][][] = []
  let leg: [number, number][] = []
  const recent: number[] = []
  // start on a random edge near-ish the square
  const starts = E.map((_, i) => i).filter(ok)
  let ei = starts[Math.floor(rand() * starts.length)], from = rand() < 0.5 ? E[ei].a : E[ei].b
  let total = 0
  const lenM = o.lenM ?? 24000
  const push = (pts: [number, number][]) => { for (const p of pts) { const q = leg[leg.length - 1]; if (q && Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.05) continue; if (q) total += Math.hypot(p[0] - q[0], p[1] - q[1]); leg.push(p) } }
  let guard = 0
  while (total < lenM && guard++ < 20000) {
    const e = E[ei], fwd = e.a === from, pts = fwd ? e.pts : [...e.pts].reverse(), to = fwd ? e.b : e.a
    push(pts)
    recent.push(ei); if (recent.length > 10) recent.shift()
    const out = (adj.get(to) ?? []).filter((k) => k !== ei && ok(k))
    const end = pts[pts.length - 1]
    if (!out.length || !o.inside(end[0], end[1])) {
      // dead end or the data edge: cut 12 m before the end to the camera already going back along the same street
      let cutAt = leg.length - 1, back = 0
      while (cutAt > 1 && back < 12) { back += Math.hypot(leg[cutAt][0] - leg[cutAt - 1][0], leg[cutAt][1] - leg[cutAt - 1][1]); cutAt-- }
      const kept = leg.slice(0, cutAt + 1)
      if (kept.length >= 2) legs.push(kept)
      // the new leg starts at the same place travelling the opposite way (the reverse of the street just walked)
      leg = [leg[cutAt]]
      from = to; const rev = [...pts].reverse()
      // walk back along this edge from the cut point
      const startIdx = rev.findIndex((p) => Math.hypot(p[0] - leg[0][0], p[1] - leg[0][1]) < 14)
      push(rev.slice(Math.max(1, startIdx)))
      const out2 = (adj.get(fwd ? e.a : e.b) ?? []).filter((k) => k !== ei && ok(k))
      from = fwd ? e.a : e.b
      if (!out2.length) { ei = starts[Math.floor(rand() * starts.length)]; from = E[ei].a; legs.push(leg); leg = []; continue }
      ei = out2[Math.floor(rand() * out2.length)]
      continue
    }
    // choose: recency penalty, wander (0 = drawn back to the square, 1 = drawn away to explore), a little noise
    const w = out.map((k) => {
      const nb = E[k].a === to ? E[k].b : E[k].a, dd = (dSq(nb) - dSq(to)) / 60
      const r = recent.lastIndexOf(k), rec = r < 0 ? 1 : 0.12 + 0.08 * (recent.length - r)
      // a dead end means a cut (the walk turns round off screen), so it is chosen only rarely
      const far = E[k].pts[E[k].a === to ? E[k].pts.length - 1 : 0], dead = !o.inside(far[0], far[1]) || !(adj.get(nb) ?? []).some((q) => q !== k && ok(q)) ? 0.05 : 1
      return dead * rec * Math.exp(dd * (o.wander - 0.5) * 3) * (0.6 + rand() * 0.8)
    })
    let sum = w.reduce((p, q) => p + q, 0), r = rand() * sum, k = 0
    while (k < out.length - 1 && (r -= w[k]) > 0) k++
    ei = out[k]; from = to
  }
  if (leg.length >= 2) legs.push(leg)
  // resample every 1 m, round the corners (moving average whose window grows as turnRate falls), time with slowing
  const X: number[] = [], Y: number[] = [], Tm: number[] = [], C: number[] = []
  let time = 0
  const win = Math.max(1, Math.round(6 / Math.max(0.15, o.turnRate)))
  for (const L of legs) {
    const rs: [number, number][] = [L[0]]
    for (let i = 1; i < L.length; i++) { const [ax, ay] = L[i - 1], [bx, by] = L[i], d = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(d)); for (let k = 1; k <= n; k++) rs.push([ax + (bx - ax) * (k / n), ay + (by - ay) * (k / n)]) }
    if (rs.length < 3) continue
    const sm = rs.map((_, i) => { let sx = 0, sy = 0, c = 0; for (let k = -win; k <= win; k++) { const j = Math.max(0, Math.min(rs.length - 1, i + k)); sx += rs[j][0]; sy += rs[j][1]; c++ } return [sx / c, sy / c] as [number, number] })
    // speed per sample (slower in corners), then smoothed along the leg (±6 m) so the walk eases into and out of a
    // turn instead of changing pace in 1 m steps
    const vr = sm.map((_, i) => {
      const a = sm[Math.max(0, i - 3)], b = sm[i], c2 = sm[Math.min(sm.length - 1, i + 3)]
      const h1 = Math.atan2(b[1] - a[1], b[0] - a[0]), h2 = Math.atan2(c2[1] - b[1], c2[0] - b[0])
      let dh = Math.abs(h2 - h1); if (dh > Math.PI) dh = 2 * Math.PI - dh
      return o.speed * (1 - 0.35 * Math.min(1, dh / 0.6))
    })
    const vs = vr.map((_, i) => { let s = 0, c = 0; for (let k = -6; k <= 6; k++) { const j = i + k; if (j < 0 || j >= vr.length) continue; const w = 7 - Math.abs(k); s += vr[j] * w; c += w } return s / c })
    for (let i = 0; i < sm.length; i++) {
      if (i > 0) time += Math.hypot(sm[i][0] - sm[i - 1][0], sm[i][1] - sm[i - 1][1]) / (0.5 * (vs[i] + vs[i - 1]))
      X.push(sm[i][0]); Y.push(sm[i][1]); Tm.push(time); C.push(i === 0 && X.length > 1 ? 1 : 0)
      // across a cut the clock keeps going at the same speed (no stop)
      if (i === 0 && X.length > 1) time += 1 / o.speed
    }
  }
  const n = X.length, x = Float32Array.from(X), y = Float32Array.from(Y), t = Float32Array.from(Tm), cut = Uint8Array.from(C), T = Math.max(1, time)
  const find = (tt: number) => { let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (t[m] <= tt) lo = m; else hi = m - 1 } return lo }
  const legEnd = (i: number) => { let j = i + 1; while (j < n && !cut[j]) j++; return j - 1 }
  const legStart = (i: number) => { let j = i; while (j > 0 && !cut[j]) j--; return j }
  return {
    x, y, t, cut, n, T,
    at(time) {
      const tt = ((time % T) + T) % T, i = find(tt), j = Math.min(n - 1, i + 1)
      const f = cut[j] || t[j] <= t[i] ? 0 : (tt - t[i]) / (t[j] - t[i])
      const px = x[i] + (x[j] - x[i]) * f, py = y[i] + (y[j] - y[i]) * f
      // heading: from 2 m behind to 8 m ahead on the same leg, read at the fractional position (fi = i + f), so it
      // turns continuously; reading it at whole samples made the gaze step once per metre (a judder in every turn)
      const le = legEnd(i), ls = legStart(i), fi = i + f
      const pt = (q: number): [number, number] => { q = Math.max(ls, Math.min(le, q)); const a = Math.floor(q), b = Math.min(le, a + 1), g = q - a; return [x[a] + (x[b] - x[a]) * g, y[a] + (y[b] - y[a]) * g] }
      // each end is averaged over 2 m (box filter), so the turn rate itself ramps instead of stepping at samples
      const avg = (c: number): [number, number] => { let sx = 0, sy = 0; for (let u = -1; u <= 1.001; u += 0.25) { const q = pt(c + u); sx += q[0]; sy += q[1] } return [sx / 9, sy / 9] }
      const pa = avg(fi - 2), pb = avg(fi + 8)
      let dx = pb[0] - pa[0], dy = pb[1] - pa[1]
      if (Math.hypot(dx, dy) < 0.5) { dx = x[j] - x[i]; dy = y[j] - y[i] }
      const l = Math.hypot(dx, dy) || 1
      // gaze: toward the path 22 m ahead (box-averaged over 4 m; 14 m still let the corner block fill the frame), not along the tangent: in a turn the tangent ray
      // runs across the corner block, the path point ahead lies in the new street, so the eye turns into it first
      // toward what the walker can see of the path ahead: the directions to path points 4-22 m ahead, each weighted
      // by how little of its line of sight (in plan) runs through buildings, so before a corner the gaze follows the
      // current street and swings into the new one as it opens, never across the corner block; weights fall off
      // smoothly with the blocked length (sampled every 0.25 m) so the swing has no steps
      const blocked = (q: [number, number]) => { if (!o.solid) return 0; const L = Math.hypot(q[0] - px, q[1] - py), n = Math.ceil(L / 0.25); let b = 0; for (let k = 1; k < n; k++) if (o.solid(px + (q[0] - px) * k / n, py + (q[1] - py) * k / n)) b += L / n; return b }
      // the gaze from a point of the path (cx, cy at fractional sample c); averaged over 7 points ±1.5 m along the
      // walk (a low-pass in space, i.e. in time, stateless), so the discrete line-of-sight test cannot make it jitter
      const gazeAt = (c: number): [number, number] => { const o0 = pt(c), cx = o0[0], cy = o0[1]; let ax = 0, ay = 0
        const blk = (q: [number, number]) => { if (!o.solid) return 0; const L = Math.hypot(q[0] - cx, q[1] - cy), n = Math.ceil(L / 0.25); let b = 0; for (let k = 1; k < n; k++) if (o.solid(cx + (q[0] - cx) * k / n, cy + (q[1] - cy) * k / n)) b += L / n; return b }
        for (let dd = 4; dd <= 22; dd += 0.5) { const q = pt(c + dd), vx = q[0] - cx, vy = q[1] - cy, vl = Math.hypot(vx, vy) || 1, w = Math.exp(-blk(q) / 2) * Math.min(1, dd / 10); ax += w * vx / vl; ay += w * vy / vl }
        const al = Math.hypot(ax, ay) || 1; return [ax / al, ay / al] }
      let gx = 0, gy = 0
      for (let k = -3; k <= 3; k++) { const g2 = gazeAt(fi + k * 0.5), w = 4 - Math.abs(k); gx += g2[0] * w; gy += g2[1] * w }
      void blocked
      const gl = Math.hypot(gx, gy); if (gl < 0.5) { gx = dx; gy = dy }
      const gn = Math.hypot(gx, gy) || 1
      return { x: px, y: py, dx: dx / l, dy: dy / l, gx: gx / gn, gy: gy / gn, i }
    },
    ahead(i, m) { const e = legEnd(i), j = Math.min(e, i + Math.round(m)); return [x[j], y[j]] },
    cutBetween(t0, t1) { if (t1 < t0) return false; const a = find(((t0 % T) + T) % T), b = find(((t1 % T) + T) % T); if (b < a) return false; for (let i = a + 1; i <= b; i++) if (cut[i]) return true; return false },
  }
}
