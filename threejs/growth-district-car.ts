// Abandoned cars for the district directions, as dense point clouds: an old saloon and a boxy van in the spirit of the
// Soviet-era cars of the 1970s–80s (our own design, no real model copied). Bodies are sampled on real curved
// surfaces (a side profile with a bonnet, a raked windscreen, a roof and a boot, tumblehome above the beltline, round
// wheel arches), with door seams, a chrome bumper and grille, round headlights, tyres (flat or missing), seats and a
// steering wheel inside, broken glass, corrosion patches and rust holes, moss on the roof, and options for an open
// door or bonnet and a hole in the roof where a tree grows through.
import { vnoise, TAU, type V3, type RGB } from './growth-kit'
import type { Cloud } from './growth-district'

export interface CarOpts { van?: boolean; doorOpen?: boolean; bonnetOpen?: boolean; flat?: number[]; missing?: number; tree?: boolean; paint?: RGB; seed?: number }

const lerpK = (pts: [number, number][], x: number) => {
  for (let i = 1; i < pts.length; i++) if (x >= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; const t = (x - x0) / (x1 - x0 || 1); const s = t * t * (3 - 2 * t); return y0 + (y1 - y0) * (0.35 * t + 0.65 * s) }
  return pts[pts.length - 1][1]
}

/** samples one car into the cloud; returns the world point where a tree grows through it (if asked) */
export function car(cl: Cloud, C: V3, yaw: number, o: CarOpts = {}): V3 | null {
  const rand = cl.rand, k = cl.k, sd = o.seed ?? rand() * 50
  const van = !!o.van
  const L2 = van ? 2.0 : 2.05, WB = van ? 1.35 : 1.27, AR = van ? 0.47 : 0.4, AY = van ? 0.44 : 0.33, SILL = van ? 0.45 : 0.28
  // the top line of the side profile, front (+x) to back (-x)
  const TOP: [number, number][] = van
    ? [[2.0, 0.95], [1.95, 1.25], [1.75, 1.85], [1.6, 2.02], [-1.95, 2.02], [-2.0, 1.6]]
    : [[2.05, 0.62], [1.97, 0.8], [1.6, 0.86], [0.75, 0.88], [0.2, 1.4], [0.05, 1.42], [-0.95, 1.41], [-1.45, 0.99], [-1.98, 0.96], [-2.05, 0.66]]
  const top = (x: number) => lerpK(TOP, x)
  const BELT = van ? 1.32 : 0.95
  const cabin = (x: number) => (van ? x < 1.75 : x < 0.75 && x > -1.45)
  const hw = (x: number, y: number) => {
    const body = van ? 0.95 : 0.81
    if (y <= BELT || !cabin(x)) return body - (van ? 0.04 : 0.03) * Math.pow((y - (van ? 1.1 : 0.62)) / 0.5, 2)
    return body - 0.04 - (van ? 0.08 : 0.17) * Math.min(1, (y - BELT) / (top(x) - BELT + 1e-3))
  }
  const paint: RGB = o.paint ?? ([[0.17, 0.2, 0.16], [0.2, 0.15, 0.12], [0.16, 0.18, 0.2], [0.2, 0.19, 0.15]][Math.floor(rand() * 4)] as RGB)
  const RUST: RGB = [0.19, 0.1, 0.05], GLASS: RGB = [0.07, 0.1, 0.11], CHROME: RGB = [0.2, 0.2, 0.21], TYRE: RGB = [0.05, 0.05, 0.05], SEAT: RGB = [0.13, 0.09, 0.07], MOSS: RGB = [0.045, 0.08, 0.03]
  // corner heights: flat tyres sink a corner a little, a missing tyre sinks it more; the body tilts on that plane
  const cornerDrop = [0, 0, 0, 0]
  for (const i of o.flat ?? []) cornerDrop[i] = 0.07
  if (o.missing !== undefined) cornerDrop[o.missing] = 0.16
  const corner = (i: number): [number, number] => [i < 2 ? WB : -WB, i % 2 ? 0.75 : -0.75]
  const ax = (cornerDrop[0] + cornerDrop[1] - cornerDrop[2] - cornerDrop[3]) / (4 * WB), az = (cornerDrop[1] + cornerDrop[3] - cornerDrop[0] - cornerDrop[2]) / 3, a0 = (cornerDrop[0] + cornerDrop[1] + cornerDrop[2] + cornerDrop[3]) / 4
  const cy = Math.cos(yaw), sy = Math.sin(yaw)
  const W = (x: number, y: number, z: number): V3 => [C[0] + x * cy - z * sy, C[1] + y - a0 - ax * x - az * z, C[2] + x * sy + z * cy]
  const rustAt = (x: number, y: number, z: number) => vnoise(x * 2.6 + sd, y * 2.6, z * 2.6)
  const holeAt = (x: number, y: number, z: number) => rustAt(x, y, z) > (y < 0.6 ? 0.74 : 0.84)
  const bodyCol = (x: number, y: number, z: number): RGB => { const r = rustAt(x, y, z); return r > 0.64 ? RUST : paint }
  const treeX = -0.3
  const pt = (x: number, y: number, z: number, c: RGB, rot?: (p: V3) => V3) => { let p: V3 = [x, y, z]; if (rot) p = rot(p); cl.pt(W(p[0], p[1], p[2]), c) }
  const dens = 800 * k
  // door hinges: the front door on +z opens outward around its front edge; the bonnet lifts around its rear edge
  const doorF = van ? 1.7 : 0.72, doorB = van ? 0.85 : -0.35
  const doorRot = o.doorOpen ? (p: V3): V3 => { const a = 0.9, dx = p[0] - doorF, dz = p[2]; return [doorF + dx * Math.cos(a), p[1], dz + -dx * Math.sin(a) * (dz > 0 ? 1 : 1)] } : undefined
  const bonnetRot = o.bonnetOpen && !van ? (p: V3): V3 => { const a = 0.95, hx = 0.78, hy = 0.88, dx = p[0] - hx, dy = p[1] - hy; return [hx + dx * Math.cos(a) - dy * Math.sin(a), hy + dx * Math.sin(a) + dy * Math.cos(a), p[2]] } : undefined
  // ---- sides
  for (const side of [-1, 1]) {
    const N = Math.round(dens * 2 * L2 * 1.2)
    for (let i = 0; i < N; i++) {
      const x = (rand() * 2 - 1) * L2, y = SILL + rand() * 1.9
      if (y > top(x) - 0.01) continue
      if (Math.hypot(Math.abs(x) - WB, y - AY) < AR + 0.04) continue
      const z = side * hw(x, y)
      // door seams
      if (Math.abs(x - doorF) < 0.012 || Math.abs(x - doorB) < 0.012 || (!van && Math.abs(x + 1.35) < 0.012 && y < BELT)) continue
      const onDoor = side > 0 && x < doorF && x > doorB
      const rot = onDoor ? doorRot : undefined
      const vanWin = van && y > 1.36 && y < 1.82 && ((x > 0.95 && x < 1.6) || (x > -0.5 && x < 0.75) || (x > -1.85 && x < -0.7))
      if ((!van && y > BELT + 0.03 && cabin(x)) || vanWin) {
        // the glasshouse: pillars and the roof rail stay (drawn denser), panes are glass (most of them broken)
        const pillar = van ? false : Math.abs(x + 0.35) < 0.08 || x > 0.62 - (y - BELT) * 1.05 || x < -1.34 + (y - BELT) * 0.95
        const frame = van ? false : y > top(x) - 0.09
        if (pillar || frame) { pt(x, y, z, paint, rot); pt(x + (rand() - 0.5) * 0.02, y, z, paint, rot); continue }
        if (rand() < 0.18 && vnoise(x * 6 + side * 9, y * 6, sd) > 0.45) pt(x, y, z, GLASS, rot)
        continue
      }
      if (holeAt(x, y, z)) continue
      pt(x, y, z, bodyCol(x, y, z), rot)
    }
    // wheel-arch lips and the sill
    for (const wx of [WB, -WB]) for (let i = 0; i < 160 * k; i++) { const a = rand() * Math.PI, r = AR + 0.04; pt(wx + Math.cos(a) * r, AY + Math.sin(a) * r, side * hw(wx, 0.5) * 0.98, rustAt(wx, 0.4, side) > 0.55 ? RUST : paint) }
    for (let i = 0; i < 260 * k; i++) { const x = (rand() * 2 - 1) * (L2 - 0.1); if (Math.hypot(Math.abs(x) - WB, 0.0) < AR) continue; pt(x, SILL, side * (hw(x, SILL) - 0.04), paint) }
    // a chrome strip along the flank and the door handles
    if (!van) for (let i = 0; i < 220 * k; i++) { const x = (rand() * 2 - 1) * (L2 - 0.15); pt(x, 0.72, side * (hw(x, 0.72) + 0.01), CHROME) }
    for (const hx of [doorF - 0.15, doorB - 0.12]) for (let i = 0; i < 30 * k; i++) pt(hx + rand() * 0.12, BELT - 0.06, side * (hw(hx, BELT) + 0.02), CHROME, side > 0 && hx > doorB ? doorRot : undefined)
  }
  // ---- the saloon's roof frame: dense rails along the roof edges and the pillars, so the closed cabin reads
  if (!van) for (const side of [-1, 1]) for (let i = 0; i < 550 * k; i++) {
    const t = rand(), which = rand()
    let x: number, y: number
    if (which < 0.5) { x = 0.15 - t * 1.1; y = top(x) - 0.03 }
    else if (which < 0.75) { x = 0.68 - t * 0.53; y = BELT + t * (top(0.15) - BELT) }
    else { x = -1.42 + t * 0.47; y = BELT + t * (top(-0.95) - BELT) }
    pt(x, y, side * hw(x, y), paint, side > 0 && x < doorF && x > doorB ? doorRot : undefined)
  }
  // ---- top surfaces: bonnet, roof, boot (camber across), the raked glass between them
  const N = Math.round(dens * 2 * L2 * 1.6)
  for (let i = 0; i < N; i++) {
    const x = (rand() * 2 - 1) * L2, t = rand() * 2 - 1
    const y0 = top(x), w = hw(x, y0 - 0.02), z = t * w, y = y0 - 0.05 * t * t
    if (o.tree && Math.hypot(x - treeX, z) < 0.38) continue
    const slopeF = !van && x < 0.75 && x > 0.15, slopeB = !van && x < -0.95 && x > -1.45, screen = van && x > 1.6 && y > 1.3
    if (slopeF || slopeB || screen) { if (Math.abs(t) > 0.93 || rand() < 0.15) pt(x, y, z, Math.abs(t) > 0.93 ? paint : GLASS); continue }
    if (holeAt(x, y, z * 1.3)) continue
    const moss = y > (van ? 1.9 : 1.3) && vnoise(x * 1.8 + sd, z * 1.8, 4) > 0.48
    if (!van && x > -0.95 && x < 0.15 && !moss) pt(x + (rand() - 0.5) * 0.03, y, z, bodyCol(x, y, z))
    const bonnet = !van && x > 0.78 && x < 1.96
    pt(x, y, z, moss ? MOSS : bodyCol(x, y, z), bonnet ? bonnetRot : undefined)
    if (moss && rand() < 0.6) pt(x + (rand() - 0.5) * 0.04, y + 0.02 + rand() * 0.03, z, MOSS, bonnet ? bonnetRot : undefined)
  }
  // ---- front and back faces: grille, round headlights, bumpers, tail lights, a plate
  const fx = L2, faceH = (z: number, front: boolean) => [front ? (van ? 0.5 : 0.32) : 0.32, top(front ? fx - 0.02 : -fx + 0.02)] as [number, number]
  for (const front of [true, false]) {
    const X = front ? fx : -fx, s = front ? 1 : -1
    for (let i = 0; i < dens * 1.8; i++) {
      const z = (rand() * 2 - 1) * hw(X, 0.6), [ya, yb] = faceH(z, front), y = ya + rand() * (yb - ya)
      if (van && front && y > 1.3) { if (rand() < 0.15 || Math.abs(z) < 0.04 || Math.abs(z) > 0.85) pt(X, y, z, Math.abs(z) < 0.04 || Math.abs(z) > 0.85 ? paint : GLASS); continue }
      if (front && y > (van ? 0.75 : 0.46) && y < (van ? 1.15 : 0.74) && Math.abs(z) < (van ? 0.5 : 0.42)) { if (van ? Math.abs(((z + 1) * 12) % 1) < 0.3 : Math.abs(((y - 0.46) * 22) % 1) < 0.3) pt(X + s * 0.01, y, z, CHROME); continue }
      if (holeAt(X, y, z)) continue
      pt(X, y, z, bodyCol(X, y, z))
    }
    const ly = front ? (van ? 0.95 : 0.62) : 0.7
    for (const zs of [-1, 1]) {
      const lz = zs * (van ? 0.72 : 0.6)
      if (front) for (let i = 0; i < 260 * k; i++) { const a = rand() * TAU, r = (van ? 0.11 : 0.085) * Math.sqrt(rand() < 0.5 ? 1 : rand()); pt(X + s * 0.02, ly + Math.sin(a) * r, lz + Math.cos(a) * r, r > 0.07 ? CHROME : [0.18, 0.18, 0.16]) }
      else for (let i = 0; i < 160 * k; i++) pt(X - 0.01, ly + (rand() - 0.5) * 0.14, lz + (rand() - 0.5) * 0.22, [0.22, 0.06, 0.05])
    }
    // bumper: a chrome bar with overriders (one end hanging loose on one side)
    const sag = rand() < 0.4 ? 0.15 : 0
    for (let i = 0; i < 700 * k; i++) { const z = (rand() * 2 - 1) * (hw(X, 0.4) + 0.05), y = (van ? 0.55 : 0.4) - (z > 0 ? sag * (z / 0.8) : 0) + (rand() - 0.5) * 0.06; pt(X + s * 0.08, y, z, CHROME) }
    for (let i = 0; i < 160 * k; i++) pt(X + s * 0.02, (van ? 0.68 : 0.36) + rand() * 0.1, (rand() - 0.5) * 0.5, [0.22, 0.22, 0.2])
  }
  // ---- wheels: tyres (some flat), a bare steel rim where one is missing
  for (let i = 0; i < 4; i++) {
    const [wx, wz] = corner(i), zz = wz * (van ? 1.15 : 0.98), cyW = AY - (i === o.missing ? 0.1 : 0)
    const flat = (o.flat ?? []).includes(i)
    if (i !== o.missing) for (let j = 0; j < 1400 * k; j++) {
      const u = rand() * TAU, v = rand() * TAU, R = AR - 0.08, r = 0.1
      let y = cyW + Math.sin(u) * (R + Math.cos(v) * r)
      if (flat) y = Math.max(y, 0.02 + (y < cyW - R * 0.5 ? (y - (cyW - R)) * 0.2 : 0)) - (y < cyW ? 0.05 : 0)
      pt(wx + Math.cos(u) * (R + Math.cos(v) * r), Math.max(0.01, y), zz + Math.sin(v) * r * 1.2, TYRE)
    }
    for (let j = 0; j < 500 * k; j++) { const a = rand() * TAU, r = (van ? 0.24 : 0.2) * Math.sqrt(rand()); if (r > 0.08 && r < 0.12 && ((a * 4 / TAU) % 1) < 0.25) continue; pt(wx + Math.cos(a) * r, Math.max(0.02, cyW + Math.sin(a) * r), zz + wz * 0.06, i === o.missing ? RUST : [0.2, 0.2, 0.21]) }
  }
  // ---- inside: seats, a steering wheel, the dashboard (seen through the broken glass)
  const seat = (x: number, z: number, w: number) => {
    for (let j = 0; j < 700 * k; j++) { const a = rand(), b = rand(); pt(x - 0.25 + a * 0.5, (van ? 0.95 : 0.5) + (rand() - 0.5) * 0.04, z + (b - 0.5) * w, SEAT) }
    for (let j = 0; j < 800 * k; j++) { const a = rand(), b = rand(); pt(x - 0.25 - a * 0.12, (van ? 0.95 : 0.5) + a * 0.6, z + (b - 0.5) * w, SEAT) }
  }
  if (!van) { seat(0.05, 0.38, 0.5); seat(0.05, -0.38, 0.5); seat(-0.95, 0, 1.3) } else { seat(1.25, 0.45, 0.55); seat(1.25, -0.45, 0.55) }
  const swX = van ? 1.55 : 0.48, swY = van ? 1.35 : 0.95
  for (let j = 0; j < 260 * k; j++) { const a = rand() * TAU; pt(swX + Math.sin(a) * 0.05, swY + Math.cos(a) * 0.17, 0.38 + Math.sin(a) * 0.17, [0.12, 0.12, 0.12]) }
  for (let j = 0; j < 900 * k; j++) pt((van ? 1.65 : 0.62) + rand() * 0.1, (van ? 1.25 : 0.85) + rand() * 0.08, (rand() - 0.5) * 1.4, [0.1, 0.09, 0.09])
  // ---- under the open bonnet: an engine block and a radiator
  if (o.bonnetOpen && !van) { for (let j = 0; j < 1500 * k; j++) pt(1.05 + rand() * 0.55, 0.45 + rand() * 0.35, (rand() - 0.5) * 0.7, j % 3 ? [0.12, 0.11, 0.1] : RUST); for (let j = 0; j < 500 * k; j++) pt(1.85, 0.45 + rand() * 0.35, (rand() - 0.5) * 1.1, [0.14, 0.14, 0.14]) }
  // ---- van extras: a spare wheel on the back door, a roof gutter
  if (van) { for (let j = 0; j < 900 * k; j++) { const u = rand() * TAU, v = rand() * TAU; pt(-2.08 + Math.sin(v) * 0.08, 1.15 + Math.sin(u) * (0.3 + Math.cos(v) * 0.08), Math.cos(u) * (0.3 + Math.cos(v) * 0.08), TYRE) } }
  return o.tree ? W(treeX, 0, 0) : null
}
