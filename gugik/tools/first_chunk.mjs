// The first chunk of a place for progressive loading: the first N points of the ranked GGK1 file (any prefix is an
// evenly thinned cloud) plus the ground and roof grids resampled to a coarse cell (ground: mean, roof: max).
//   node gugik/tools/first_chunk.mjs dist/gugik/data/slask.bin dist/gugik/data/slask-first.bin [N=30000] [cell=2]
import { readFileSync, writeFileSync } from 'node:fs'
const [src, dst, nArg, cArg] = process.argv.slice(2)
const buf = readFileSync(src), hl = buf.readUInt32LE(4), hdr = JSON.parse(buf.subarray(8, 8 + hl).toString('utf8'))
const G = hdr.grid.n, cell = hdr.grid.cell, N = Math.min(Number(nArg ?? 30000), hdr.count), C = Number(cArg ?? 2), f = Math.round(C / cell), G2 = Math.ceil(G / f)
let off = 8 + hl
const grid = new Int16Array(buf.buffer.slice(buf.byteOffset + off, buf.byteOffset + off + G * G * 4)); off += G * G * 4
const g2 = new Int16Array(G2 * G2 * 2)
for (let j = 0; j < G2; j++) for (let i = 0; i < G2; i++) {
  let s = 0, c = 0, r = 0
  for (let b = 0; b < f; b++) for (let a = 0; a < f; a++) { const x = i * f + a, y = j * f + b; if (x >= G || y >= G) continue; s += grid[y * G + x]; c++; r = Math.max(r, grid[G * G + y * G + x]) }
  g2[j * G2 + i] = Math.round(s / Math.max(1, c)); g2[G2 * G2 + j * G2 + i] = r
}
const n = hdr.count, col = (k, bytes) => buf.subarray(off + k * n * bytes, off + k * n * bytes + N * bytes)
const xs = col(0, 2), ys = col(1, 2), zs = col(2, 2)
const cls = buf.subarray(off + 3 * n * 2, off + 3 * n * 2 + N), rgb = buf.subarray(off + 3 * n * 2 + n, off + 3 * n * 2 + n + N * 3)
const h2 = { ...hdr, count: N, lod: 'first', grid: { ...hdr.grid, n: G2, cell: C } }
let hb = Buffer.from(JSON.stringify(h2), 'utf8'); hb = Buffer.concat([hb, Buffer.alloc((4 - ((hb.length + 8) % 4)) % 4, 32)])
const head = Buffer.alloc(8); head.write('GGK1', 0, 'latin1'); head.writeUInt32LE(hb.length, 4)
const out = Buffer.concat([head, hb, Buffer.from(g2.buffer), xs, ys, zs, cls, rgb])
writeFileSync(dst, out)
console.log(dst, (out.length / 1024).toFixed(0) + ' KB', N, 'points, grid', G2 + '²')
