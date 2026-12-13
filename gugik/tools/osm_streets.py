#!/usr/bin/env python3
"""OpenStreetMap streets of a GUGiK lab place -> a street graph in the crop's local metres (x east, y north).

  python3 osm_streets.py --zone 6 --centre 6577150 5567890 --size 400 --out slask-streets.json

Data: OpenStreetMap contributors, ODbL (credit on the page). Fetched from the Overpass API (stdlib only).
Coordinates: PL-2000 zone `--zone` (EPSG:2176..2179), PL-1992 with --zone 0, or UTM north zone `--utm N` (e.g. 31 for ICGC data). Ways are split at shared nodes into
edges; nodes with degree != 2 become graph nodes. Each edge keeps its polyline, highway type, surface and width.
"""
import argparse, json, math, urllib.parse, urllib.request

a = argparse.ArgumentParser()
a.add_argument('--zone', type=int, default=-1); a.add_argument('--utm', type=int, default=0); a.add_argument('--centre', type=float, nargs=2, required=True)
a.add_argument('--size', type=float, default=400); a.add_argument('--out', required=True); a.add_argument('--jgd', type=int, default=0); a.add_argument('--osgb', action='store_true'); a.add_argument('--buildings', default='')
a = a.parse_args()

A = 6378137.0; F = 1 / 298.257222101; E2 = F * (2 - F); EP2 = E2 / (1 - E2)
def tm(lat, lon, k0, lon0, fe, fn):
    p = math.radians(lat); l = math.radians(lon)
    M = lambda p: A * ((1 - E2 / 4 - 3 * E2**2 / 64 - 5 * E2**3 / 256) * p - (3 * E2 / 8 + 3 * E2**2 / 32 + 45 * E2**3 / 1024) * math.sin(2 * p) + (15 * E2**2 / 256 + 45 * E2**3 / 1024) * math.sin(4 * p) - (35 * E2**3 / 3072) * math.sin(6 * p))
    N = A / math.sqrt(1 - E2 * math.sin(p)**2); T = math.tan(p)**2; C = EP2 * math.cos(p)**2; Aa = (l - lon0) * math.cos(p)
    x = k0 * N * (Aa + (1 - T + C) * Aa**3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * EP2) * Aa**5 / 120)
    y = k0 * (M(p) + N * math.tan(p) * (Aa * Aa / 2 + (5 - T + 9 * C + 4 * C * C) * Aa**4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * EP2) * Aa**6 / 720))
    return x + fe, y + fn
JGD = {9: (36.0, 139 + 50 / 60)}
def osgb(la, lo):
    # WGS84 -> OSGB36 (Helmert, ~2-5 m) -> British National Grid (Airy 1830 transverse Mercator)
    A1, B1 = 6378137.0, 6356752.3142; e1 = 1 - B1 * B1 / (A1 * A1); p, l = math.radians(la), math.radians(lo)
    nu = A1 / math.sqrt(1 - e1 * math.sin(p) ** 2); x = nu * math.cos(p) * math.cos(l); y = nu * math.cos(p) * math.sin(l); z = (1 - e1) * nu * math.sin(p)
    tx, ty, tz, sc = -446.448, 125.157, -542.060, 20.4894e-6; rx, ry, rz = [math.radians(v / 3600) for v in (-0.1502, -0.2470, -0.8421)]
    x2 = tx + (1 + sc) * x - rz * y + ry * z; y2 = ty + rz * x + (1 + sc) * y - rx * z; z2 = tz - ry * x + rx * y + (1 + sc) * z
    a, b = 6377563.396, 6356256.909; e2 = 1 - b * b / (a * a); pp = math.hypot(x2, y2); lat = math.atan2(z2, pp * (1 - e2))
    for _ in range(10): nu2 = a / math.sqrt(1 - e2 * math.sin(lat) ** 2); lat = math.atan2(z2 + e2 * nu2 * math.sin(lat), pp)
    lon = math.atan2(y2, x2); F0 = 0.9996012717; lat0, lon0 = math.radians(49), math.radians(-2); n = (a - b) / (a + b)
    nu = a * F0 / math.sqrt(1 - e2 * math.sin(lat) ** 2); rho = a * F0 * (1 - e2) / (1 - e2 * math.sin(lat) ** 2) ** 1.5; eta2 = nu / rho - 1
    M = b * F0 * ((1 + n + 5 / 4 * n * n + 5 / 4 * n ** 3) * (lat - lat0) - (3 * n + 3 * n * n + 21 / 8 * n ** 3) * math.sin(lat - lat0) * math.cos(lat + lat0) + (15 / 8 * n * n + 15 / 8 * n ** 3) * math.sin(2 * (lat - lat0)) * math.cos(2 * (lat + lat0)) - 35 / 24 * n ** 3 * math.sin(3 * (lat - lat0)) * math.cos(3 * (lat + lat0)))
    dl = lon - lon0; t = math.tan(lat)
    N = M - 100000 + nu / 2 * math.sin(lat) * math.cos(lat) * dl ** 2 + nu / 24 * math.sin(lat) * math.cos(lat) ** 3 * (5 - t * t + 9 * eta2) * dl ** 4
    E = 400000 + nu * math.cos(lat) * dl + nu / 6 * math.cos(lat) ** 3 * (nu / rho - t * t) * dl ** 3
    return E, N
def jgd(la, lo):
    lat0, lon0 = JGD[a.jgd]; x0, y0 = tm(lat0, lon0, 0.9999, math.radians(lon0), 0, 0); x, y = tm(la, lo, 0.9999, math.radians(lon0), 0, 0); return x - x0, y - y0
proj = osgb if a.osgb else jgd if a.jgd else (lambda la, lo: tm(la, lo, 0.9996, math.radians(6 * a.utm - 183), 500000, 0)) if a.utm else (lambda la, lo: tm(la, lo, 0.9993, math.radians(19), 500000, -5300000)) if a.zone == 0 else (lambda la, lo: tm(la, lo, 0.999923, math.radians(3 * a.zone), a.zone * 1e6 + 500000, 0))
def inv(E, N):
    la, lo = (55.0, -3.0) if a.osgb else (36.0, 139.83) if a.jgd else (41.0, 6 * a.utm - 183) if a.utm else (52.0, 19.0 if a.zone == 0 else 3 * a.zone)
    for _ in range(60):
        e, n = proj(la, lo); la += (N - n) / 111200; lo += (E - e) / (111200 * math.cos(math.radians(la)))
    return la, lo
E0, N0 = a.centre; h = a.size / 2 + 60
s, w = inv(E0 - h, N0 - h); n, e = inv(E0 + h, N0 + h)
q = f'[out:json][timeout:60];(way["highway"]({s},{w},{n},{e});way["building"]({s},{w},{n},{e});way["building:part"]({s},{w},{n},{e}););(._;>;);out body;'
js = None
for url in ('https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'):
    try:
        req = urllib.request.Request(url, data=urllib.parse.urlencode({'data': q}).encode(), headers={'User-Agent': 'pointcloud-walk-gugik-lab/1.0'})
        js = json.load(urllib.request.urlopen(req, timeout=90)); break
    except Exception as ex:
        print('overpass failed', url, ex)
if js is None: raise SystemExit('no Overpass mirror answered')
nodes = {el['id']: el for el in js['elements'] if el['type'] == 'node'}
allways = [el for el in js['elements'] if el['type'] == 'way']
ways = [el for el in allways if 'highway' in el.get('tags', {})]
if a.buildings:
    bl = [[list(proj(nodes[k]['lat'], nodes[k]['lon'])) for k in el['nodes'] if k in nodes] for el in allways if 'building' in el.get('tags', {}) or 'building:part' in el.get('tags', {})]
    json.dump({'source': 'OpenStreetMap contributors, ODbL', 'polys': [[[round(x - E0, 2), round(y - N0, 2)] for x, y in p] for p in bl if len(p) >= 3]}, open(a.buildings, 'w'))
    print(len(bl), 'buildings')
SKIP = {'motorway', 'trunk', 'proposed', 'construction', 'bus_stop', 'platform', 'corridor', 'elevator', 'steps'}
WIDTH = {'primary': 9, 'secondary': 8, 'tertiary': 7, 'unclassified': 6, 'residential': 6, 'living_street': 5, 'service': 4, 'pedestrian': 8, 'footway': 2.2, 'path': 1.8, 'cycleway': 2, 'track': 3}
loc = {}
for k, nd in nodes.items():
    x, y = proj(nd['lat'], nd['lon']); loc[k] = (round(x - E0, 2), round(y - N0, 2))
use = {}
for wy in ways:
    hw = wy['tags'].get('highway', '')
    if hw in SKIP or wy['tags'].get('area') == 'yes' or wy['tags'].get('tunnel') == 'yes': continue
    for k in wy['nodes']: use[k] = use.get(k, 0) + 1
lim = a.size / 2
inside = lambda p: abs(p[0]) <= lim and abs(p[1]) <= lim
gn, edges = {}, []
def gid(k):
    if k not in gn: gn[k] = len(gn)
    return gn[k]
for wy in ways:
    t = wy['tags']; hw = t.get('highway', '')
    if hw in SKIP or t.get('area') == 'yes' or t.get('tunnel') == 'yes': continue
    ids = wy['nodes']; cur = [ids[0]]
    for k in ids[1:]:
        cur.append(k)
        if use.get(k, 0) > 1 or k == ids[-1]:
            pts = [loc[i] for i in cur]
            # clip: keep the edge if most of it lies inside the crop; trim the outside ends
            ins = [inside(p) for p in pts]
            if sum(ins) >= 2:
                i0 = ins.index(True); i1 = len(ins) - 1 - ins[::-1].index(True)
                sub = cur[i0:i1 + 1]
                if len(sub) >= 2:
                    edges.append({'a': gid(sub[0]), 'b': gid(sub[-1]), 'pts': [loc[i] for i in sub], 'hw': hw, 'surface': t.get('surface', ''),
                                  'width': float(t['width']) if t.get('width', '').replace('.', '', 1).isdigit() else WIDTH.get(hw, 4), 'name': t.get('name', '')})
            cur = [k]
deg = [0] * len(gn)
for ed in edges: deg[ed['a']] += 1; deg[ed['b']] += 1
inv_gn = {v: k for k, v in gn.items()}
out = {'source': 'OpenStreetMap contributors, ODbL', 'zone': a.zone, 'centre': [E0, N0], 'size': a.size,
       'nodes': [list(loc[inv_gn[i]]) for i in range(len(gn))], 'deg': deg, 'edges': edges}
json.dump(out, open(a.out, 'w'), ensure_ascii=False)
from collections import Counter
print(len(gn), 'nodes', len(edges), 'edges', dict(Counter(e['hw'] for e in edges)), dict(Counter(e['surface'] for e in edges)))
