// Spatial LOD tiles for streaming. From a ranked GGK1 file (any prefix is an evenly thinned cloud):
//   <id>-base.bin        full grids + the first BASE points (the scene is built on these)
//   <id>-tiles/index.json  tile size, grid of tiles, per tile and LOD the point count
//   <id>-tiles/t_<i>_<j>_<l>.bin  the remaining points of tile (i, j), in rank order split into LOD 1..3
//                          (each LOD roughly doubles the density); columns int16 x, y, z | uint8 class | uint8 r, g, b
// node gugik/tools/tiles.mjs dist/gugik/data/slask.bin dist/gugik/data slask [base=250000] [tile=64] [suffix=]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
const [src, outDir, id, baseArg, tileArg, suffix = '', cellArg] = process.argv.slice(2)
const buf = readFileSync(src), hl = buf.readUInt32LE(4), hdr = JSON.parse(buf.subarray(8, 8 + hl).toString('utf8'))
const G = hdr.grid.n, n = hdr.count, BASE = Math.min(Number(baseArg ?? 250000), n), TS = Number(tileArg ?? 64)
let off = 8 + hl
let grids = buf.subarray(off, off + G * G * 4); off += G * G * 4
// optional coarser grids for phones (ground: mean, roof: max)
let gridHdr = hdr.grid
if (cellArg && Number(cellArg) > hdr.grid.cell) {
  const g = new Int16Array(grids.buffer.slice(grids.byteOffset, grids.byteOffset + grids.length)), f = Math.round(Number(cellArg) / hdr.grid.cell), G2 = Math.ceil(G / f), o = new Int16Array(G2 * G2 * 2)
  for (let j = 0; j < G2; j++) for (let i = 0; i < G2; i++) { let s2 = 0, c = 0, r = 0; for (let b = 0; b < f; b++) for (let a = 0; a < f; a++) { const x = i * f + a, y = j * f + b; if (x >= G || y >= G) continue; s2 += g[y * G + x]; c++; r = Math.max(r, g[G * G + y * G + x]) } o[j * G2 + i] = Math.round(s2 / Math.max(1, c)); o[G2 * G2 + j * G2 + i] = r }
  grids = Buffer.from(o.buffer); gridHdr = { ...hdr.grid, n: G2, cell: Number(cellArg) }
}
const X = new Int16Array(buf.buffer.slice(buf.byteOffset + off, buf.byteOffset + off + n * 2)), Y = new Int16Array(buf.buffer.slice(buf.byteOffset + off + n * 2, buf.byteOffset + off + n * 4)), Z = new Int16Array(buf.buffer.slice(buf.byteOffset + off + n * 4, buf.byteOffset + off + n * 6))
const C = buf.subarray(off + n * 6, off + n * 7), RGB = buf.subarray(off + n * 7, off + n * 10)
// base
const h2 = { ...hdr, grid: gridHdr, count: BASE, lod: 'base', tiles: { dir: `${id}-tiles${suffix}`, size: TS } }
let hb = Buffer.from(JSON.stringify(h2), 'utf8'); hb = Buffer.concat([hb, Buffer.alloc((4 - ((hb.length + 8) % 4)) % 4, 32)])
const head = Buffer.alloc(8); head.write('GGK1', 0, 'latin1'); head.writeUInt32LE(hb.length, 4)
const i16 = (a, s, e) => Buffer.from(a.buffer, s * 2, (e - s) * 2)
writeFileSync(join(outDir, `${id}-base${suffix}.bin`), Buffer.concat([head, hb, grids, i16(X, 0, BASE), i16(Y, 0, BASE), i16(Z, 0, BASE), C.subarray(0, BASE), RGB.subarray(0, BASE * 3)]))
// tiles: local metres from the quantization, tile index from the crop origin
const [sx, sy] = hdr.scale, [ox, oy] = hdr.offset, half = hdr.grid.n * hdr.grid.cell / 2, NT = Math.ceil((2 * half) / TS)
const lists = new Map()
for (let k = BASE; k < n; k++) { const x = X[k] * sx + ox, y = Y[k] * sy + oy, i = Math.min(NT - 1, Math.max(0, Math.floor((x + half) / TS))), j = Math.min(NT - 1, Math.max(0, Math.floor((y + half) / TS))), key = i + '_' + j; (lists.get(key) ?? lists.set(key, []).get(key)).push(k) }
const dir = join(outDir, `${id}-tiles${suffix}`); mkdirSync(dir, { recursive: true })
const index = { size: TS, nt: NT, half, tiles: {} }
let bytes = 0
for (const [key, ks] of lists) {
  // LOD split: 1/7, 2/7, 4/7 of the tile's remaining points (each level doubles the density)
  const cut = [0, Math.round(ks.length / 7), Math.round(ks.length * 3 / 7), ks.length], counts = []
  for (let l = 0; l < 3; l++) {
    const sel = ks.slice(cut[l], cut[l + 1]), m = sel.length; counts.push(m); if (!m) continue
    const b = Buffer.alloc(m * 10)
    sel.forEach((k, q) => { b.writeInt16LE(X[k], q * 2); b.writeInt16LE(Y[k], m * 2 + q * 2); b.writeInt16LE(Z[k], m * 4 + q * 2); b[m * 6 + q] = C[k]; b[m * 7 + q * 3] = RGB[k * 3]; b[m * 7 + q * 3 + 1] = RGB[k * 3 + 1]; b[m * 7 + q * 3 + 2] = RGB[k * 3 + 2] })
    writeFileSync(join(dir, `t_${key}_${l + 1}.bin`), b); bytes += b.length
  }
  index.tiles[key] = counts
}
writeFileSync(join(dir, 'index.json'), JSON.stringify(index))
console.log(id + suffix, 'base', BASE, 'points', ((8 + hb.length + grids.length + BASE * 10) / 1048576).toFixed(2) + ' MB;', lists.size, 'tiles,', (bytes / 1048576).toFixed(1), 'MB in LOD files')
