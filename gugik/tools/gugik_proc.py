#!/usr/bin/env python3
"""GUGiK LIDAR (LAS/LAZ) -> compact point binary for the gugik-lab pages.

  overview <laz...> --out o.png [--px 1.0]          top-down RGB + class map (two PNGs side by side)
  crop <laz...> --centre E N --size 250 --out p.bin --budget 1500000 --phone 400000 [--path "x,y;x,y;..."]

Coordinates: whatever the sheet uses (PL-1992 EPSG:2180 or PL-2000 EPSG:217x), metres; the crop is
re-centred to local metres (x east, y north, z up, z=0 at the median ground height).
Binary 'GGK1': magic, uint32 header length, JSON header, the grids (int16 ground then roof, n*n each), then per point int16 x,y,z | uint8 class | uint8 r,g,b,
all columns stored one after another (SoA). Points are ordered by a weighted random rank, so any prefix
is a valid, evenly thinned LOD (the phone reads the first header.lods.phone points).
"""
import argparse, json, math, struct, sys, zlib
import numpy as np
import laspy

def read(paths, bbox=None):
    xs, ys, zs, cs, rgb = [], [], [], [], []
    for p in paths:
        with laspy.open(p) as f:
            hasrgb = 'red' in f.header.point_format.dimension_names
            for ch in f.chunk_iterator(4_000_000):
                x = np.asarray(ch.x); y = np.asarray(ch.y)
                m = np.ones(len(x), bool)
                if bbox:
                    m = (x >= bbox[0]) & (x < bbox[2]) & (y >= bbox[1]) & (y < bbox[3])
                if not m.any():
                    continue
                xs.append(x[m]); ys.append(y[m]); zs.append(np.asarray(ch.z)[m])
                cs.append(np.asarray(ch.classification)[m].astype(np.uint8))
                if hasrgb:
                    c = np.stack([np.asarray(ch.red)[m], np.asarray(ch.green)[m], np.asarray(ch.blue)[m]], 1)
                    if c.max() > 255: c = c >> 8
                    rgb.append(c.astype(np.uint8))
                else:
                    rgb.append(np.full((m.sum(), 3), 128, np.uint8))
    return (np.concatenate(xs), np.concatenate(ys), np.concatenate(zs), np.concatenate(cs), np.concatenate(rgb))

def png(path, img):
    h, w, _ = img.shape
    raw = b''.join(b'\x00' + img[i].tobytes() for i in range(h))
    def chunk(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw, 6)) + chunk(b'IEND', b''))

CLASS_COL = {2: (150, 120, 80), 3: (60, 120, 40), 4: (40, 170, 40), 5: (20, 230, 60), 6: (230, 60, 50), 9: (40, 80, 230)}

def overview(a):
    x, y, z, c, rgb = read(a.laz)
    px = a.px
    x0, y0 = np.floor(x.min()), np.floor(y.min())
    W = int((x.max() - x0) / px) + 1; H = int((y.max() - y0) / px) + 1
    ix = ((x - x0) / px).astype(np.int64); iy = (H - 1 - ((y - y0) / px)).astype(np.int64)
    order = np.argsort(z)  # highest point wins
    A = np.zeros((H, W, 3), np.uint8); B = np.zeros((H, W, 3), np.uint8)
    A[iy[order], ix[order]] = rgb[order]
    cc = np.zeros((256, 3), np.uint8)
    for k, v in CLASS_COL.items(): cc[k] = v
    B[iy[order], ix[order]] = cc[c[order]]
    # 100 m grid lines
    for g in range(0, W, int(100 / px)): A[:, g] = B[:, g] = (255, 255, 0)
    for g in range(0, H, int(100 / px)): A[H - 1 - g, :] = B[H - 1 - g, :] = (255, 255, 0)
    png(a.out, np.concatenate([A, B], 1))
    u, n = np.unique(c, return_counts=True)
    print(json.dumps({'points': int(len(x)), 'x0': float(x0), 'y0': float(y0), 'W': W, 'H': H, 'px': px,
                      'zmin': float(z.min()), 'zmax': float(z.max()), 'classes': {int(k): int(v) for k, v in zip(u, n)}}))

def seg_dist(px, py, path):
    d = np.full(len(px), 1e9)
    for (ax, ay), (bx, by) in zip(path[:-1], path[1:]):
        vx, vy = bx - ax, by - ay
        t = np.clip(((px - ax) * vx + (py - ay) * vy) / max(vx * vx + vy * vy, 1e-9), 0, 1)
        d = np.minimum(d, np.hypot(px - (ax + t * vx), py - (ay + t * vy)))
    return d

def crop(a):
    E, Nc = a.centre; h = a.size / 2
    x, y, z, c, rgb = read(a.laz, (E - h, Nc - h, E + h, Nc + h))
    if a.osm_buildings:   # scans with only ground / non-ground: non-ground points inside an OSM building become buildings,
        # the other non-ground points above the ground become vegetation (class 5)
        polys = json.load(open(a.osm_buildings))['polys']
        lx, ly = x - E, y - Nc; ng = c != 2; inb = np.zeros(len(x), bool)
        for P in polys:
            P = np.asarray(P); x0, y0 = P.min(0); x1, y1 = P.max(0)
            m = ng & (lx >= x0) & (lx <= x1) & (ly >= y0) & (ly <= y1)
            if not m.any(): continue
            px, py = lx[m], ly[m]; ins = np.zeros(len(px), bool); j = len(P) - 1
            for i in range(len(P)):
                xi, yi = P[i]; xj, yj = P[j]
                cr = ((yi > py) != (yj > py)) & (px < (xj - xi) * (py - yi) / ((yj - yi) if yj != yi else 1e-9) + xi)
                ins ^= cr; j = i
            idx = np.nonzero(m)[0][ins]; inb[idx] = True
        # buildings missing from OSM: 2 m cells whose non-ground points are high above the ground and flat (roofs)
        gx = np.floor(lx / 2).astype(np.int64); gy = np.floor(ly / 2).astype(np.int64); key = (gx + 10000) * 20011 + (gy + 10000)
        gmin = {}
        gm = ~ng
        if gm.any():
            kg, zg = key[gm], z[gm]; o = np.argsort(kg); kk, idx0 = np.unique(kg[o], return_index=True); mins = np.minimum.reduceat(zg[o], idx0); gmin = dict(zip(kk.tolist(), mins.tolist()))
        zfloor = np.percentile(z[gm], 5) if gm.any() else z.min()
        kn = key[ng]; o = np.argsort(kn); kk, i0, cnt = np.unique(kn[o], return_index=True, return_counts=True)
        zs = z[ng][o]; mean = np.add.reduceat(zs, i0) / cnt; sq = np.add.reduceat(zs * zs, i0) / cnt; sd = np.sqrt(np.maximum(0, sq - mean * mean))
        grd = np.array([gmin.get(k_, zfloor) for k_ in kk.tolist()])
        flat = (sd < 0.45) & (mean - grd > 2.5) & (cnt >= 3)
        flatk = set(kk[flat].tolist()); isflat = np.zeros(len(x), bool); isflat[np.nonzero(ng)[0]] = np.isin(kn, list(flatk))
        c = c.copy(); bmask = ng & (inb | isflat); c[bmask] = 6; c[ng & ~bmask] = 5
    keep = np.isin(c, [2, 3, 4, 5, 6])   # drop noise (7), water (9), unclassified (1) and the rest
    if a.keep_unclassified: keep |= (c == 1)
    x, y, z, c, rgb = x[keep] - E, y[keep] - Nc, z[keep], c[keep], rgb[keep]
    g = z[c == 2]; z0 = float(np.median(g)) if len(g) else float(np.percentile(z, 5))
    z = z - z0
    n0 = len(x)
    full = (x, y, z, c)
    # 1) voxel dedupe at a.voxel metres (one point per voxel, prefer buildings over the rest)
    v = a.voxel
    key = (np.floor(x / v).astype(np.int64) * 73856093) ^ (np.floor(y / v).astype(np.int64) * 19349663) ^ (np.floor(z / v).astype(np.int64) * 83492791)
    pri = np.where(c == 6, 0, 1)
    o = np.lexsort((pri, key)); _, first = np.unique(key[o], return_index=True); sel = o[first]
    x, y, z, c, rgb = x[sel], y[sel], z[sel], c[sel], rgb[sel]
    # 2) importance: class, vertical edges (z spread per 1 m cell), nearness to the camera path
    base = np.select([c == 6, c == 2, c >= 3], [1.6, 0.45, 0.9], 1.0)
    gx = np.floor(x).astype(np.int64); gy = np.floor(y).astype(np.int64); cell = (gx + 100000) * 200003 + (gy + 100000)
    uc, inv = np.unique(cell, return_inverse=True)
    zmax = np.full(len(uc), -1e9); zmin = np.full(len(uc), 1e9)
    np.maximum.at(zmax, inv, z); np.minimum.at(zmin, inv, z)
    spread = (zmax - zmin)[inv]
    edge = 1.0 + 1.2 * np.clip((spread - 1.0) / 6.0, 0, 1) * (c == 6)
    near = 1.0
    if a.path:
        path = [tuple(map(float, p.split(','))) for p in a.path.split(';')]
        near = 1.0 + 2.0 * np.exp(-seg_dist(x, y, path) / 35.0)
    if a.streets:   # distance to the OSM streets on a 1 m raster (chamfer passes); ground near streets stays dense
        st = json.load(open(a.streets)); R = int(a.size) + 1; dist = np.full((R, R), 1e6)
        for ed in st['edges']:
            pts = ed['pts']
            for (ax_, ay_), (bx_, by_) in zip(pts, pts[1:]):
                for t in np.linspace(0, 1, max(2, int(math.hypot(bx_ - ax_, by_ - ay_) * 2))):
                    X = int(ax_ + (bx_ - ax_) * t + h); Y = int(ay_ + (by_ - ay_) * t + h)
                    if 0 <= X < R and 0 <= Y < R: dist[Y, X] = 0
        for _ in range(2):
            for i in range(1, R): dist[i] = np.minimum(dist[i], dist[i - 1] + 1)
            for i in range(R - 2, -1, -1): dist[i] = np.minimum(dist[i], dist[i + 1] + 1)
            for j in range(1, R): dist[:, j] = np.minimum(dist[:, j], dist[:, j - 1] + 1)
            for j in range(R - 2, -1, -1): dist[:, j] = np.minimum(dist[:, j], dist[:, j + 1] + 1)
        dd = dist[np.clip((y + h).astype(int), 0, R - 1), np.clip((x + h).astype(int), 0, R - 1)]
        near = near * (1.0 + 2.0 * np.exp(-dd / 18.0)) * np.where((c == 2) & (dd < 10), 3.0, 1.0)
    w = base * edge * near
    rng = np.random.default_rng(13)
    rank = np.log(rng.random(len(x))) / w     # weighted reservoir key (A-ES), larger = earlier
    o = np.argsort(-rank)[:a.budget]
    x, y, z, c, rgb = x[o], y[o], z[o], c[o], rgb[o]
    # 3) grids at a.cell metres over the crop: ground height (min of class 2, holes filled) and roof height (max of
    #    class 6, 0 = no building), both in decimetres relative to z0, int16, row-major from (-h, -h), x fastest
    G = int(round(a.size / a.cell)); gi = lambda X: np.clip(((X + h) / a.cell).astype(np.int64), 0, G - 1)
    xa, ya, za, ca = full
    ix, iy = gi(xa), gi(ya)
    ground = np.full(G * G, np.inf); m = ca == 2; np.minimum.at(ground, iy[m] * G + ix[m], za[m])
    ground = ground.reshape(G, G)
    for _ in range(400):           # fill holes (under buildings, trees) with the mean of known neighbours
        bad = ~np.isfinite(ground)
        if not bad.any(): break
        pad = np.pad(np.where(bad, 0, ground), 1); cnt = np.pad((~bad).astype(float), 1)
        ssum = sum(pad[1 + dy:G + 1 + dy, 1 + dx:G + 1 + dx] for dy in (-1, 0, 1) for dx in (-1, 0, 1))
        scnt = sum(cnt[1 + dy:G + 1 + dy, 1 + dx:G + 1 + dx] for dy in (-1, 0, 1) for dx in (-1, 0, 1))
        fill = bad & (scnt > 0); ground[fill] = ssum[fill] / scnt[fill]
    ground[~np.isfinite(ground)] = 0
    roof = np.zeros(G * G); m = ca == 6; np.maximum.at(roof, iy[m] * G + ix[m], za[m]); roof = roof.reshape(G, G)
    hasb = np.zeros(G * G, np.int32); np.add.at(hasb, iy[m] * G + ix[m], 1); hasb = hasb.reshape(G, G)
    # a building cell needs points and to stand 2.2 m above the ground; close 1-cell gaps (roof points are sparse)
    b = (hasb > 0) & (roof - ground > 2.2)
    for _ in range(2):
        pad = np.pad(b, 1); nb = sum(pad[1 + dy:G + 1 + dy, 1 + dx:G + 1 + dx].astype(int) for dy in (-1, 0, 1) for dx in (-1, 0, 1) if dy or dx)
        padr = np.pad(np.where(b, roof, 0), 1); rmax = np.max([padr[1 + dy:G + 1 + dy, 1 + dx:G + 1 + dx] for dy in (-1, 0, 1) for dx in (-1, 0, 1)], 0)
        add = (~b) & (nb >= 5); roof[add] = rmax[add]; b = b | add
        b = b & ~((nb <= 1) & b)
    roof = np.where(b, roof, 0)
    grids = np.concatenate([np.round(ground * 10).astype(np.int16).ravel(), np.round(np.where(b, roof, 0) * 10).astype(np.int16).ravel()])
    # 4) quantize and write (desktop: the whole ranked set; phone: its first a.phone points)
    lo = np.array([x.min(), y.min(), z.min()]); hi = np.array([x.max(), y.max(), z.max()])
    sc = (hi - lo) / 65534.0
    qi = np.round((np.stack([x, y, z], 1) - lo) / sc - 32767).astype(np.int16)
    u, n = np.unique(c, return_counts=True)
    for tag, N in (('desktop', len(x)), ('phone', min(a.phone, len(x)))):
        hdr = {'format': 'GGK1', 'count': int(N), 'scale': sc.tolist(), 'offset': (lo + 32767 * sc).tolist(),
               'bbox': [lo.tolist(), hi.tolist()], 'centre': [E, Nc], 'crs': a.crs, 'z0': z0, 'voxel': v,
               'grid': {'n': G, 'cell': a.cell, 'origin': [-h, -h], 'unit': 0.1, 'layers': ['ground', 'roof']},
               'source_points': int(n0), 'lod': tag, 'classes': {int(k): int(vv) for k, vv in zip(u, n)},
               'sheets': a.sheet or [], 'attribution': 'Źródło danych: GUGiK'}
        hb = json.dumps(hdr, ensure_ascii=False).encode(); hb += b' ' * ((-len(hb) - 8) % 4)
        out = a.out if tag == 'desktop' else a.out.replace('.bin', '-phone.bin')
        with open(out, 'wb') as f:
            f.write(b'GGK1'); f.write(struct.pack('<I', len(hb))); f.write(hb); f.write(grids.tobytes())
            for k in range(3): f.write(np.ascontiguousarray(qi[:N, k]).tobytes())
            f.write(c[:N].tobytes()); f.write(np.ascontiguousarray(rgb[:N]).tobytes())
        print(out, N)
    if a.preview:   # top view of the crop in local metres: classes, roof grid outline, a 25 m grid, the path in yellow
        px = 0.5; Wd = int(a.size / px)
        img = np.zeros((Wd, Wd, 3), np.uint8)
        cc = np.zeros((256, 3), np.uint8)
        for k, vv in CLASS_COL.items(): cc[k] = vv
        o = np.argsort(z); ix2 = np.clip(((x[o] + h) / px).astype(int), 0, Wd - 1); iy2 = np.clip(Wd - 1 - ((y[o] + h) / px).astype(int), 0, Wd - 1)
        img[iy2, ix2] = (cc[c[o]].astype(float) * 0.5 + rgb[o].astype(float) * 0.5).astype(np.uint8)
        for g in range(0, Wd, int(25 / px)): img[:, g] = img[Wd - 1 - g, :] = (90, 90, 90)
        img[:, Wd // 2] = img[Wd // 2, :] = (200, 200, 200)
        if a.path:
            pts = [tuple(map(float, q.split(','))) for q in a.path.split(';')]
            for (ax_, ay_), (bx_, by_) in zip(pts, pts[1:] + pts[:1]):
                for t in np.linspace(0, 1, 400):
                    X = int((ax_ + (bx_ - ax_) * t + h) / px); Y = Wd - 1 - int((ay_ + (by_ - ay_) * t + h) / px)
                    if 0 <= X < Wd and 0 <= Y < Wd: img[max(0, Y - 1):Y + 2, max(0, X - 1):X + 2] = (255, 230, 0)
        png(a.preview, img)
    print(json.dumps({'count': int(len(x)), 'source_points': int(n0), 'bbox': [lo.tolist(), hi.tolist()], 'classes': {int(k): int(vv) for k, vv in zip(u, n)}, 'z0': z0, 'buildings_cells': int(b.sum())}))

ap = argparse.ArgumentParser(); sp = ap.add_subparsers(dest='cmd', required=True)
o = sp.add_parser('overview'); o.add_argument('laz', nargs='+'); o.add_argument('--out', required=True); o.add_argument('--px', type=float, default=1.0)
c = sp.add_parser('crop'); c.add_argument('laz', nargs='+'); c.add_argument('--centre', type=float, nargs=2, required=True)
c.add_argument('--size', type=float, default=250); c.add_argument('--out', required=True); c.add_argument('--budget', type=int, default=1_500_000)
c.add_argument('--phone', type=int, default=400_000); c.add_argument('--voxel', type=float, default=0.12); c.add_argument('--path', default='')
c.add_argument('--crs', default=''); c.add_argument('--cell', type=float, default=0.5); c.add_argument('--sheet', action='append'); c.add_argument('--keep-unclassified', action='store_true'); c.add_argument('--preview', default=''); c.add_argument('--streets', default=''); c.add_argument('--osm-buildings', dest='osm_buildings', default='')
a = ap.parse_args()
overview(a) if a.cmd == 'overview' else crop(a)
