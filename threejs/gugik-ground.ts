// Ground micro-detail for the GUGiK pages, streamed in 16 m tiles round the camera (built a tile or two per frame,
// dropped when the camera is far): dots only, on top of the scanned ground. Driven by the OSM streets: carriageway
// surface (setts in rounded dot clusters with irregular joints, asphalt, concrete slabs with seams), raised kerb
// lines, gutters, drain grates, manhole covers, sidewalk slabs or brick paving, and decay: cracks with moss and weeds
// in the joints, puddles that catch the light, fallen leaves and litter, heaved setts, a sunken patch. The relief is
// lit by a low raking moon, so every sett gets a lit and a shadowed side.
import { vnoise, type RGB } from './growth-kit'
import type { Streets } from './gugik-route'

export interface GroundStyle {
  /** the carriageway: 'setts' | 'asphalt' | 'slabs' when OSM has no surface; sidewalks: 'slabs' | 'bricks' */
  road: 'setts' | 'asphalt' | 'slabs'; walk: 'slabs' | 'bricks'
  sett: RGB; asphalt: RGB; slab: RGB; kerb: RGB
}

const MOONG = [-0.62, 0.5] // low raking moon, ground-plane direction (x east, y north), normalised below
const ml = Math.hypot(MOONG[0], MOONG[1]); MOONG[0] /= ml; MOONG[1] /= ml

/** a hash in 0..1 */
const hs = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s) }

export function groundTiles(S: Streets, style: GroundStyle, groundAt: (x: number, y: number) => number, isBuilding: (x: number, y: number) => boolean, decay: number) {
  const TILE = 16
  // segments by tile (with their half-widths and surfaces), so a tile only looks at its own streets
  interface Seg { ax: number; ay: number; bx: number; by: number; hw: number; walk: number; kind: 'setts' | 'asphalt' | 'slabs' | 'path'; s0: number }
  const byTile = new Map<string, Seg[]>()
  for (const e of S.edges) {
    const path = e.hw === 'footway' || e.hw === 'path' || e.hw === 'cycleway' || e.hw === 'track'
    const sf = e.surface
    const kind: Seg['kind'] = path ? 'path' : sf === 'sett' || sf === 'cobblestone' || sf === 'unhewn_cobblestone' ? 'setts' : sf === 'asphalt' ? 'asphalt' : sf === 'concrete' || sf === 'concrete:plates' || sf === 'paving_stones' ? 'slabs' : style.road
    const hw = Math.max(0.9, e.width / 2), walk = path || e.hw === 'service' || e.hw === 'pedestrian' ? 0 : 2.2
    let s0 = 0
    for (let i = 1; i < e.pts.length; i++) {
      const [ax, ay] = e.pts[i - 1], [bx, by] = e.pts[i], L = Math.hypot(bx - ax, by - ay)
      const seg: Seg = { ax, ay, bx, by, hw, walk, kind, s0 }
      s0 += L
      const r = hw + walk + 1
      for (let tx = Math.floor((Math.min(ax, bx) - r) / TILE); tx <= Math.floor((Math.max(ax, bx) + r) / TILE); tx++)
        for (let ty = Math.floor((Math.min(ay, by) - r) / TILE); ty <= Math.floor((Math.max(ay, by) + r) / TILE); ty++) {
          const k = tx + ',' + ty; (byTile.get(k) ?? byTile.set(k, []).get(k)!).push(seg)
        }
    }
  }
  /** the points of one tile: world xyz (three.js: x, z up → y, -y) and colours; density per m² */
  const build = (tx: number, ty: number, dens: number) => {
    const P: number[] = [], C: number[] = []
    const segs = byTile.get(tx + ',' + ty)
    if (!segs) return { P, C }
    const x0 = tx * TILE, y0 = ty * TILE
    const N = Math.round(TILE * TILE * dens)
    const put = (x: number, y: number, z: number, c: RGB) => { P.push(x, z, -y); C.push(c[0], c[1], c[2]) }
    // manholes and grates: fixed by the street coordinate (every ~37 m on the axis, grates every 23 m at the kerb)
    for (let k = 0; k < N; k++) {
      const x = x0 + hs(tx * 13.1 + k * 0.7311, ty * 7.7 + k * 0.1931) * TILE, y = y0 + hs(ty * 3.3 + k * 0.5717, tx * 5.9 + k * 0.3779) * TILE
      // nearest street segment: distance across (d), coordinate along (s), side
      let best: Seg | null = null, bd = 1e9, bs = 0, side = 1
      for (const g of segs) {
        const vx = g.bx - g.ax, vy = g.by - g.ay, L2 = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1, ((x - g.ax) * vx + (y - g.ay) * vy) / L2))
        const px = g.ax + vx * t, py = g.ay + vy * t, d = Math.hypot(x - px, y - py)
        if (d < bd) { bd = d; best = g; bs = g.s0 + t * Math.sqrt(L2); side = (vx * (y - g.ay) - vy * (x - g.ax)) > 0 ? 1 : -1 }
      }
      if (!best || bd > best.hw + best.walk + 0.25) continue
      if (isBuilding(x, y)) continue
      let z = groundAt(x, y) + 0.02
      const g = best, ux = (g.bx - g.ax), uy = (g.by - g.ay), ul = Math.hypot(ux, uy) || 1
      const u = bs, v = bd * side // along and across
      // decay fields
      const crackN = vnoise(x * 0.45, y * 0.45, 41), patch = vnoise(x * 0.12, y * 0.12, 42), litter = hs(Math.floor(x * 3), Math.floor(y * 3))
      const puddle = patch < 0.18 + 0.05 * decay && bd < g.hw
      const sunken = patch > 0.86 - 0.04 * decay && bd < g.hw
      let c: RGB
      let lit = 1
      if (bd <= g.hw || g.kind === 'path') {
        // the carriageway (or a path)
        const kind = g.kind === 'path' ? style.walk === 'bricks' ? 'bricks' : 'slabs' : g.kind
        if (kind === 'setts') {
          // setts: 0.13 × 0.19 m in rows across the street, rows staggered, joints irregular; each sett a little dome
          const rw = 0.19, sw = 0.13 + 0.02 * hs(Math.floor(u / rw), 3)
          const row = Math.floor(u / rw), off = (row % 2) * 0.5 * sw + 0.04 * (hs(row, 9) - 0.5), col = Math.floor((v + off) / sw)
          const fu = (u / rw) % 1, fv = ((v + off) / sw) % 1, fvv = fv < 0 ? fv + 1 : fv
          const jt = 0.13 + 0.06 * hs(row, col)
          if (fu < jt || fvv < jt) { if (crackN > 0.7 - 0.1 * decay && hs(x, y) < 0.5) { c = [0.05, 0.11, 0.04]; z += 0.01 } else continue } // joint: dark gap, moss in the old ones
          else {
            const cu = (fu - 0.5) * 2, cv = (fvv - 0.5) * 2, dome = Math.max(0, 1 - (cu * cu + cv * cv) * 0.7)
            z += 0.025 * dome + (patch > 0.78 && hs(row, col + 1) > 0.6 ? 0.04 * decay : 0) // heaved setts
            // raking light: the side facing the moon is lit, the other in shadow
            const nx = -cu * ux / ul - cv * -uy / ul, ny = -cu * uy / ul - cv * ux / ul
            lit = 0.55 + 0.6 * Math.max(0, -(nx * MOONG[0] + ny * MOONG[1])) + 0.25 * dome
            const tone = 0.75 + 0.5 * hs(row * 3.1, col * 1.7)
            c = [style.sett[0] * tone, style.sett[1] * tone, style.sett[2] * tone]
          }
        } else if (kind === 'slabs' || kind === 'bricks') {
          const a = kind === 'bricks' ? 0.2 : 1.0, b = kind === 'bricks' ? 0.1 : 1.0, fu = (u / a) % 1, fv = (((v + (Math.floor(u / a) % 2) * b * 0.5) / b) % 1 + 1) % 1
          if (fu < 0.05 * (1 / a) * 0.2 + 0.02 || fv < 0.04) { if (crackN > 0.6) c = [0.05, 0.1, 0.04]; else continue }
          else { const tone = 0.7 + 0.5 * hs(Math.floor(u / a), Math.floor(v / b)); c = kind === 'bricks' ? [style.sett[0] * 1.1 * tone, style.sett[1] * 0.7 * tone, style.sett[2] * 0.6 * tone] : [style.slab[0] * tone, style.slab[1] * tone, style.slab[2] * tone] }
        } else {
          // asphalt: fine grain, patched, cracked in a net
          const tone = 0.6 + 0.4 * vnoise(x * 2.2, y * 2.2, 43) * (patch > 0.6 ? 0.7 : 1)
          if (Math.abs(crackN - 0.5) < 0.018 * (1 + decay)) { if (hs(x, y) < 0.6) continue; c = [0.05, 0.1, 0.04] }
          else c = [style.asphalt[0] * tone, style.asphalt[1] * tone, style.asphalt[2] * tone]
        }
        // gutter along both edges, drain grates and manholes
        if (g.kind !== 'path' && g.hw - bd < 0.35) { c = [c[0] * 0.55, c[1] * 0.55, c[2] * 0.6]; z -= 0.03; if ((u % 23) < 0.6 && g.hw - bd < 0.45) { const gb = (u * 25) % 1 < 0.45; c = gb ? [0.16, 0.16, 0.17] : [0.01, 0.01, 0.01] } }
        if (g.kind !== 'path' && Math.abs(bd) < 0.42 && Math.abs((u % 37) - 18) < 0.42) { const r = Math.hypot(bd, (u % 37) - 18); if (r < 0.42) c = r > 0.36 ? [0.2, 0.2, 0.21] : (Math.floor((u + v) * 12) % 2 ? [0.11, 0.11, 0.12] : [0.07, 0.07, 0.08]) }
      } else if (bd <= g.hw + 0.2) {
        // the kerb: a raised stone edge, its top lit
        z += 0.12; c = style.kerb; lit = 1.3
        if (hs(Math.floor(u / 0.9), 5) < 0.12 * decay) { z -= 0.06; c = [c[0] * 0.6, c[1] * 0.6, c[2] * 0.6] } // a broken kerb stone
      } else {
        // the sidewalk
        z += 0.12
        const kind = style.walk, a = kind === 'bricks' ? 0.2 : 0.5, b = kind === 'bricks' ? 0.1 : 0.5
        const fu = (u / a) % 1, fv = ((((bd - g.hw) + (Math.floor(u / a) % 2) * b * 0.5) / b) % 1 + 1) % 1
        if (fu < 0.06 || fv < 0.06) { if (crackN > 0.62 - 0.08 * decay) c = [0.05, 0.11, 0.04]; else continue }
        else { const tone = 0.7 + 0.45 * hs(Math.floor(u / a), Math.floor((bd - g.hw) / b)); c = kind === 'bricks' ? [style.sett[0] * 1.15 * tone, style.sett[1] * 0.65 * tone, style.sett[2] * 0.55 * tone] : [style.slab[0] * tone, style.slab[1] * tone, style.slab[2] * tone]; if (patch > 0.75) z += 0.03 * decay * hs(Math.floor(u / a), 2) }
      }
      if (sunken) z -= 0.12 * decay * (patch - 0.82) * 6
      if (puddle) { z = groundAt(x, y) + 0.005; const sh = 0.5 + 0.5 * vnoise(x * 1.7, y * 1.7, 44); c = [0.05 * sh + 0.03, 0.055 * sh + 0.03, 0.065 * sh + 0.035]; lit = 1.5 } // flat, cool, catching the light
      else if (litter < 0.012 * (0.5 + decay)) c = hs(x * 3, y) < 0.7 ? [0.32, 0.17, 0.06] : [0.24, 0.23, 0.2] // fallen leaves, litter
      put(x, y, z, [c[0] * lit, c[1] * lit, c[2] * lit])
    }
    return { P, C }
  }
  return { TILE, build, has: (tx: number, ty: number) => byTile.has(tx + ',' + ty) }
}
