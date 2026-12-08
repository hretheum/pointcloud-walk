// The alley scene of /play/pointcloud: a procedural night alley of wild growth as a walking laser scan
// records it (rings around each scan position, shadows behind trunks and bushes, denser near the path), points drawn
// as streaks along the walk, a walker's gait, a flickering retro lamp, and a twist that coils the far part of the
// alley into a vortex. Drawn with three.js (raw shaders, no scene graph tricks), everything generated (no assets,
// no network). Ported from the Claude Design canvas prototype.
import {
  WebGLRenderer, Scene, Camera, Points, LineSegments, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute,
  RawShaderMaterial, Vector2, Vector3, CustomBlending, AddEquation, OneFactor, DoubleSide,
} from 'three'
import type { AlleyParams } from './params'

export interface Engine {
  /** stops drawing after the current frame (true) or resumes from where it stopped (false) */
  setPaused(paused: boolean): void
  /** frees the GPU resources and the animation frame; idempotent */
  dispose(): void
}

/**
 * Share of the points to keep (1 = all, about 350k). Weaker devices draw fewer: little device memory, few cores or a
 * small screen. Chosen once per mount; the thinning is deterministic, so a scene looks the same on every load.
 */
export function pickDensity(): number {
  if (typeof navigator === 'undefined') return 1
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  const cores = navigator.hardwareConcurrency || 8
  const small = Math.min(window.screen?.width || 1024, window.screen?.height || 1024) < 500
  let d = 1
  if (mem !== undefined && mem <= 4) d = Math.min(d, 0.55)
  if (cores <= 4) d = Math.min(d, 0.7)
  if (small) d = Math.min(d, 0.6)
  return d
}

function buildCloud(density = 1) {
    let seed = 7;
    const rand = () => {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-9)) * Math.cos(6.2831853 * rand());
    const L = 60;
    // hidden overhead lights; the third light of the loop is the visible retro lamp, lit live in the shader
    const lamps = [10, 50];
    const LAMP = { x: 1.75, y: 3.32, z: 30 };
    const lampAt = (x: number, y: number, z: number) => {
      let s = 0;
      for (const lz of lamps) {
        for (const off of [-L, 0, L]) {
          const dz = z - (lz + off), dy = y - 4.2;
          s += Math.exp(-(x * x + dy * dy + dz * dz) / 28);
        }
      }
      return s;
    };
    const pts: number[] = [];
    // x, y, z, r, g, b, streakFactor, twistFactor
    const push = (x: number, y: number, z: number, r: number, g: number, b: number, st: number, tw: number) => { pts.push(x, y, z, r, g, b, st, tw); };
    const wrapZ = (z: number) => ((z % L) + L) % L;

    // the path meanders and rises and falls; periodic in z so the loop has no seam
    const TAU = 6.2831853;
    const PX = (z: number) => 0.45 * Math.sin(z / L * TAU * 2) + 0.2 * Math.sin(z / L * TAU * 3 + 1.3);
    const PY = (z: number) => 0.22 * Math.sin(z / L * TAU * 2 + 0.6) + 0.08 * Math.sin(z / L * TAU * 5);
    // whatever a scanner on the path cannot see past: trunks and low bushes {x, z, r, top}
    const occ: { x: number; z: number; r: number; top: number }[] = [];
    const STATION = 3; // the walk is scanned from a position every few metres

    // ground as a scanner records it: rings around each scan position, denser near it, plus scattered returns;
    // shallow ruts and bumps on the path, leaf litter where it meets the verges
    const groundY = (x: number, z: number) => {
      const rut = -0.035 * (Math.exp(-Math.pow((Math.abs(x) - 0.45) / 0.14, 2)));
      const bump = 0.03 * (Math.sin(x * 3.1 + z * 1.7) * Math.sin(z * 2.3 - x * 1.1));
      return rut + bump;
    };
    const groundPoint = (x: number, z: number, kMul: number) => {
      const ax = Math.abs(x);
      const onPath = 1 - Math.min(1, Math.max(0, (ax - 1.1) / 0.5));
      const lit = lampAt(x, 0, z);
      const near = 0.55 + 0.45 * onPath;
      const k = (0.14 + 1.4 * lit) * near * 0.5 * kMul;
      if (onPath < 0.5 && rand() < 0.55) {
        // leaf litter and soil on the verge
        push(x, groundY(x, z) + rand() * 0.05, z, 0.62 * k, 0.52 * k, 0.4 * k, 0.9, 1.0);
      } else {
        push(x, groundY(x, z) + rand() * 0.012, z, 0.86 * k, 0.86 * k, 0.82 * k, 0.6, 1.0);
      }
    };
    for (let zs = 0; zs < L; zs += STATION) {
      for (let ring = 1; ring < 26; ring++) {
        const r = 0.35 * Math.pow(ring, 1.18);
        const n = 120;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + ring * 0.37;
          const x = Math.cos(a) * r * 0.9, z = zs + Math.sin(a) * r;
          if (Math.abs(x) > 3.8 || rand() < 0.25) continue;
          groundPoint(x + gauss() * 0.01, wrapZ(z + gauss() * 0.01), 1.05 - ring * 0.02);
        }
      }
    }
    for (let i = 0; i < 16000; i++) {
      groundPoint(Math.max(-3.8, Math.min(3.8, gauss() * 1.6)), rand() * L, 0.8);
    }
    // value noise for organic crown outlines
    const hash3 = (i: number, j: number, k: number) => { const h = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return h - Math.floor(h); };
    const sm = (t: number) => t * t * (3 - 2 * t);
    const vnoise = (x: number, y: number, z: number) => {
      const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
      const fx = sm(x - i), fy = sm(y - j), fz = sm(z - k);
      const l = (a: number, b: number, t: number) => a + (b - a) * t, c = (a: number, b: number, d: number) => hash3(i + a, j + b, k + d);
      return l(l(l(c(0, 0, 0), c(1, 0, 0), fx), l(c(0, 1, 0), c(1, 1, 0), fx), fy),
        l(l(c(0, 0, 1), c(1, 0, 1), fx), l(c(0, 1, 1), c(1, 1, 1), fx), fy), fz);
    };

    // palettes: [shadow rgb, lit rgb]
    const PAL: Record<string, number[][]> = {
      broadleaf: [[0.3, 0.42, 0.24], [0.66, 0.82, 0.52]],
      conifer: [[0.18, 0.3, 0.24], [0.46, 0.64, 0.52]],
      birch: [[0.44, 0.5, 0.3], [0.86, 0.9, 0.62]],
      hedge: [[0.28, 0.38, 0.22], [0.6, 0.76, 0.46]],
    };
    // a crown: leaf clumps on a noisy ellipsoid surface, brighter where it faces the path
    const crown = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, clumps: number, pal: number[][], side: number, shape: string) => {
      if (cy + ry < 2.2 && rx > 0.3) occ.push({ x: cx, z: cz, r: rx * 0.7, top: cy + ry * 0.8 });
      const seedOff = rand() * 50;
      for (let cI = 0; cI < clumps; cI++) {
        let ux = gauss(), uy = gauss(), uz = gauss();
        const ul = Math.hypot(ux, uy, uz) || 1;
        ux /= ul; uy /= ul; uz /= ul;
        if (shape === 'cone') { uy = uy * 0.5 + 0.5; }
        const n = vnoise(ux * 2.2 + seedOff, uy * 2.2, uz * 2.2) * 0.6 + vnoise(ux * 5 + seedOff, uy * 5, uz * 5) * 0.4;
        const rr = 0.72 + 0.5 * n;
        let x, y, z;
        if (shape === 'cone') {
          const h = (uy + 1) / 2; // 0 bottom .. 1 top
          const rad = (1 - h) * rr;
          x = cx + ux * rad * rx; y = cy + (h - 0.5) * 2 * ry; z = cz + uz * rad * rz;
        } else if (shape === 'box') {
          x = cx + Math.max(-1, Math.min(1, ux * 1.6)) * rx * rr; y = cy + Math.max(-1, Math.min(1, uy * 1.6)) * ry * (0.85 + 0.25 * n); z = cz + Math.max(-1, Math.min(1, uz * 1.6)) * rz;
        } else {
          x = cx + ux * rx * rr; y = cy + uy * ry * rr; z = cz + uz * rz * rr;
        }
        if (y < 0.15) continue;
        const toPath = -side * ux; // >0 faces the path
        const facing = 0.35 + 0.65 * Math.max(0, toPath) + 0.25 * Math.max(0, uy);
        const rc = 0.18 + rand() * 0.3;
        for (let i = 0; i < 34; i++) {
          const lx = x + ux * Math.abs(gauss()) * rc * 0.4 + gauss() * rc * 0.5;
          const ly = y + gauss() * rc * 0.6, lz = wrapZ(z + gauss() * rc * 0.5);
          if (ly < 0.12) continue;
          if (rand() < 0.05) { const k = 0.55 + rand() * 0.4; push(lx, ly, lz, k, k, k * 0.95, 0.05, 1.0); continue; }
          const lit = Math.min(1, lampAt(lx, ly, lz) * 1.2 + 0.45 * Math.exp(-Math.abs(lx) * 0.35));
          const m = Math.min(1, lit * facing);
          const k = (0.3 + 0.9 * lit) * facing * (0.7 + rand() * 0.6) * 1.3;
          // lower parts take the grey-brown of trunks, stems and leaf litter; crowns stay green
          const bark = 0.8 * Math.min(1, Math.max(0, (2.6 - ly) / 1.8));
          const gr = pal[0][0] + (pal[1][0] - pal[0][0]) * m, gg = pal[0][1] + (pal[1][1] - pal[0][1]) * m, gb = pal[0][2] + (pal[1][2] - pal[0][2]) * m;
          const br = 0.36 + 0.4 * m, bg = 0.32 + 0.36 * m, bb = 0.27 + 0.3 * m;
          push(lx, ly, lz, (gr + (br - gr) * bark) * k, (gg + (bg - gg) * bark) * k, (gb + (bb - gb) * bark) * k, 0.06, 1.0);
        }
      }
    };
    const trunk = (x0: number, z0: number, h: number, r: number, lean: number) => {
      occ.push({ x: x0, z: z0, r: r * 1.8 + 0.05, top: h + 3 });
      const n = Math.round(h * 120);
      for (let i = 0; i < n; i++) {
        const a = rand() * 6.2831853, t = rand();
        const x = x0 + lean * t * h + Math.cos(a) * r * (1 - t * 0.4), y = t * h, z = wrapZ(z0 + Math.sin(a) * r);
        const k = (0.2 + 1.2 * lampAt(x, y, z)) * 0.6;
        push(x, y, z, 0.66 * k, 0.62 * k, 0.56 * k, 0.15, 1.0);
      }
    };

    // wild growth: plants scattered at random along both sides, overlapping, at varying depth,
    // leaning either way; gaps and clusters come from the randomness, not from a plan
    const pick = (table: [string, number][]) => { const r = rand(); let acc = 0; for (const [k, w] of table) { acc += w; if (r < acc) return k; } return table[0][0]; };
    const KINDS: [string, number][] = [['broadleaf', 0.34], ['thicket', 0.22], ['shrubs', 0.2], ['birch', 0.14], ['conifer', 0.1]];
    for (const side of [-1, 1]) {
      for (let pI = 0; pI < 30; pI++) {
        const kind = pick(KINDS);
        const z = rand() * L;
        const depth = Math.pow(rand(), 1.6) * 3.2;
        const xb = side * (2.1 + depth);
        const lean = (rand() - 0.5) * 0.5 - side * rand() * 0.25;
        if (kind === 'broadleaf') {
          const R = 1.1 + rand() * 1.5, h = 1.6 + rand() * 2.2;
          trunk(xb, z, h + R * 0.4, 0.1 + rand() * 0.08, lean * 0.4);
          const cx = xb + lean * (h + R * 0.4) * 0.4;
          crown(cx, h + R * 0.75, z, R * (0.8 + rand() * 0.5), R * (0.6 + rand() * 0.5), R * (0.8 + rand() * 0.4), Math.round(R * R * 50), PAL.broadleaf, side, 'round');
          const extra = Math.floor(rand() * 3);
          for (let e = 0; e < extra; e++) {
            const r2 = R * (0.4 + rand() * 0.35);
            crown(cx + gauss() * R * 0.6, h + R * (0.6 + rand() * 1.0), z + gauss() * R * 0.7, r2, r2 * 0.8, r2, Math.round(r2 * r2 * 50), PAL.broadleaf, side, 'round');
          }
        } else if (kind === 'thicket') {
          const n = 3 + Math.floor(rand() * 5), spread = 0.8 + rand() * 1.6;
          for (let s = 0; s < n; s++) {
            const r = 0.4 + rand() * 0.8;
            crown(xb + gauss() * 0.5, r * (0.6 + rand() * 1.4), z + gauss() * spread, r * (0.8 + rand() * 0.5), r * (0.7 + rand() * 0.6), r, Math.round(r * r * 60), rand() < 0.5 ? PAL.hedge : PAL.broadleaf, side, 'round');
          }
        } else if (kind === 'shrubs') {
          const n = 1 + Math.floor(rand() * 3);
          for (let s = 0; s < n; s++) {
            const r = 0.3 + rand() * 0.55;
            crown(side * (1.8 + rand() * 1.4), r * 0.6, z + gauss() * 0.8, r, r * (0.6 + rand() * 0.5), r, Math.round(r * r * 70), PAL.hedge, side, 'round');
          }
        } else if (kind === 'birch') {
          const h = 3.8 + rand() * 2.8;
          trunk(xb, z, h, 0.06, lean * 0.3);
          crown(xb + lean * h * 0.3, h - 0.5, z, 0.7 + rand() * 0.5, 1.2 + rand() * 0.8, 0.7 + rand() * 0.5, 100, PAL.birch, side, 'round');
        } else {
          const H = 3.5 + rand() * 4.5, W = 0.7 + rand() * 0.7;
          trunk(xb, z, 1.0, 0.1, 0);
          crown(xb, 0.6 + H / 2, z, W, H / 2, W, Math.round(H * W * 40), PAL.conifer, side, 'cone');
        }
      }
      // ground cover: low tufts of grass and weeds along the path edge
      for (let tI = 0; tI < 140; tI++) {
        const r = 0.15 + rand() * 0.3;
        crown(side * (1.5 + rand() * 1.6), r * 0.5, rand() * L, r * 1.4, r * 0.6, r * 1.4, 6, PAL.hedge, side, 'round');
      }
    }
    // floating dust, barely affected by the twist
    for (let i = 0; i < 1200; i++) {
      const k = 0.25 + rand() * 0.5;
      push((rand() - 0.5) * 12, rand() * 6, rand() * L, k, k, k, 0.6, 0.12);
    }

    // one retro park lamp by the path: cast-iron base, fluted pole, a ring, a curled bracket, a six-sided lantern
    {
      const iron = (x: number, y: number, z: number) => {
        const k = (0.18 + 0.9 * lampAt(x, y, z)) * 0.55 + 0.12;
        push(x, y, wrapZ(z), 0.5 * k, 0.48 * k, 0.45 * k, 0.12, 1.0);
      };
      const ring = (y: number, r: number, n: number) => { for (let i = 0; i < n; i++) { const a = rand() * TAU; iron(LAMP.x + Math.cos(a) * r, y + gauss() * 0.01, LAMP.z + Math.sin(a) * r); } };
      for (let i = 0; i < 900; i++) { const t = rand(); ring(t * 0.55, 0.17 - 0.1 * t, 1); }
      for (let i = 0; i < 1600; i++) { const y = 0.55 + rand() * 2.45; const a = rand() * TAU; const flute = 0.045 + 0.008 * Math.cos(a * 8); iron(LAMP.x + Math.cos(a) * flute, y, LAMP.z + Math.sin(a) * flute); }
      ring(1.25, 0.08, 160); ring(1.3, 0.08, 160); ring(2.95, 0.09, 200);
      for (let i = 0; i < 260; i++) { const t = rand(); const a = t * 4.2; iron(LAMP.x - 0.05 - Math.sin(a) * 0.12 * t, 2.95 - 0.25 + Math.cos(a) * 0.12 * t + 0.25, LAMP.z + gauss() * 0.01); }
      // lantern: six edges widening upward, a cap and a finial; glass points glow
      for (let e = 0; e < 6; e++) {
        const a = e / 6 * TAU;
        for (let i = 0; i < 90; i++) { const t = rand(); const r = 0.11 + 0.11 * t; iron(LAMP.x + Math.cos(a) * r, LAMP.y - 0.28 + t * 0.5, LAMP.z + Math.sin(a) * r); }
      }
      ring(LAMP.y - 0.28, 0.11, 140); ring(LAMP.y + 0.22, 0.22, 220);
      for (let i = 0; i < 500; i++) { const t = rand(); const a = rand() * TAU; iron(LAMP.x + Math.cos(a) * 0.24 * (1 - t), LAMP.y + 0.22 + t * 0.2, LAMP.z + Math.sin(a) * 0.24 * (1 - t)); }
      for (let i = 0; i < 60; i++) iron(LAMP.x + gauss() * 0.015, LAMP.y + 0.42 + rand() * 0.12, LAMP.z + gauss() * 0.015);
      for (let i = 0; i < 700; i++) {
        const t = rand(); const a = rand() * TAU; const r = (0.1 + 0.1 * t) * Math.sqrt(rand());
        push(LAMP.x + Math.cos(a) * r, LAMP.y - 0.26 + t * 0.46, wrapZ(LAMP.z + Math.sin(a) * r), 0.9, 0.72, 0.45, 0.05, 1.0);
      }
      occ.push({ x: LAMP.x, z: LAMP.z, r: 0.12, top: 3.6 });
    }

    // scan shadows: drop most points hidden from the nearest scan position by a trunk or a bush,
    // then bend everything along the path
    const buckets = new Map<number, typeof occ>();
    for (const o of occ) {
      const b = Math.floor(o.z);
      for (let d = -2; d <= 2; d++) { const k = ((b + d) % L + L) % L; if (!buckets.has(k)) buckets.set(k, []); buckets.get(k)?.push(o); }
    }
    const hidden = (x: number, y: number, z: number) => {
      const zs = Math.round(z / STATION) * STATION, sx = 0, sy = 1.5;
      const dz = z - zs, dx = x - sx;
      const len2 = dx * dx + dz * dz;
      if (len2 < 0.5) return false;
      const steps = Math.ceil(Math.sqrt(len2));
      const seen = new Set<(typeof occ)[number]>();
      for (let i = 0; i <= steps; i++) {
        const bz = Math.floor(zs + dz * (i / Math.max(1, steps)));
        const list = buckets.get(((bz % L) + L) % L);
        if (!list) continue;
        for (const o of list) {
          if (seen.has(o)) continue;
          seen.add(o);
          if (Math.sign(o.x) !== Math.sign(x) || Math.abs(o.x) >= Math.abs(x) - o.r * 0.5) continue;
          // closest approach of the ray scanner -> point to the occluder, in the ground plane
          let oz = o.z - zs; if (oz > L / 2) oz -= L; if (oz < -L / 2) oz += L;
          const t = Math.max(0, Math.min(1, ((o.x - sx) * dx + oz * dz) / len2));
          const ex = sx + dx * t - o.x, ez = dz * t - oz;
          if (ex * ex + ez * ez > o.r * o.r) continue;
          const yAt = sy + (y - sy) * t;
          if (yAt < o.top) return true;
        }
      }
      return false;
    };
    const kept: number[] = [];
    for (let i = 0; i < pts.length; i += 8) {
      const x = pts[i], y = pts[i + 1], z = pts[i + 2];
      if (density < 1 && ((Math.imul(i / 8, 2654435761) >>> 0) / 4294967296) >= density) continue;
      if (pts[i + 7] > 0.5 && Math.abs(x) > 0.8 && hidden(x, y, z) && rand() < 0.93) continue;
      kept.push(x + PX(z), y + PY(z), z, pts[i + 3], pts[i + 4], pts[i + 5], pts[i + 6], pts[i + 7]);
    }
    pts.length = 0;
    for (let i = 0; i < kept.length; i++) pts.push(kept[i]);

    // line buffer: every point becomes a head vertex (end=0) and a tail vertex (end=1)
    const n = pts.length / 8;
    const data = new Float32Array(n * 18);
    for (let i = 0; i < n; i++) {
      for (let e = 0; e < 2; e++) {
        const o = (i * 2 + e) * 9;
        for (let j = 0; j < 8; j++) data[o + j] = pts[i * 8 + j];
        data[o + 8] = e;
      }
    }
    return { data, count: n, L, PX, PY, lamp: { x: LAMP.x + PX(LAMP.z), y: LAMP.y + PY(LAMP.z), z: LAMP.z } };
  }

export function mountAlley(canvas: HTMLCanvasElement, getProps: () => AlleyParams): Engine | null {
  let renderer
  try {
    // MSAA on: like the plain-WebGL context; without it the streaks come out thinner and weaker
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false })
  } catch {
    return null
  }
  let raf = 0
  let alive = true
  let paused = false

  // the shaders do their own projection, so the camera is an empty one and nothing is frustum culled
  const scene = new Scene()
  const camera = new Camera()
  renderer.autoClear = true
  renderer.setPixelRatio(1)
  renderer.setClearColor(0x000000, 1)

  const vs = `
      attribute vec3 aPos; attribute vec3 aCol; attribute float aStreak; attribute float aTw; attribute float aEnd;
      uniform float uCamZ, uL, uTwist, uStreak, uAspect, uF, uPts;
      uniform vec2 uCam, uAxis;
      uniform float uYaw, uRoll, uFlick, uAlleyA;
      uniform vec3 uLamp;
      varying vec3 vCol; varying float vA;
      void main() {
        float zr0 = mod(aPos.z - uCamZ, uL);
        float zr = zr0 + aEnd * aStreak * uStreak * 1.6;
        vec3 v = vec3(aPos.x - uCam.x, aPos.y - uCam.y, zr);
        // the walker looks along the path and sometimes aside; steps roll the view a little
        float cy = cos(uYaw), sy = sin(uYaw);
        v = vec3(cy * v.x - sy * v.z, v.y, sy * v.x + cy * v.z);
        float cr = cos(uRoll), sr = sin(uRoll);
        v.xy = vec2(cr * v.x - sr * v.y, sr * v.x + cr * v.y);
        float a = uTwist * aTw * pow(max(zr, 0.0) / 18.0, 1.6) * 6.2831853;
        vec2 q = v.xy - uAxis;
        float cs = cos(a), sn = sin(a);
        v.xy = vec2(cs * q.x - sn * q.y, sn * q.x + cs * q.y) + uAxis;
        float fog = exp(-zr0 / 17.0) * smoothstep(0.25, 1.6, zr0) * smoothstep(uL, uL - 8.0, zr0);
        // the scanner's own light: what is close to the walker is brightest
        vA = uAlleyA * fog * (1.0 + 0.9 * exp(-zr0 / 5.0)) * (1.0 - aEnd * 0.97);
        // the retro lamp's light, live so it can flicker; its own glass glows with it
        vec3 dl = aPos - uLamp;
        dl.z = mod(dl.z + uL * 0.5, uL) - uL * 0.5;
        float d2 = dot(dl, dl);
        vCol = aCol + vec3(1.0, 0.78, 0.5) * exp(-d2 / 14.0) * uFlick * 0.22;
        if (d2 < 0.09) vCol = vec3(1.0, 0.82, 0.55) * (0.25 + 1.1 * uFlick);
        if (v.z < 0.08) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; }
        else gl_Position = vec4(v.x * uF / uAspect, v.y * uF, 0.0, v.z);
        float lum = max(aCol.r, max(aCol.g, aCol.b));
        gl_PointSize = uPts > 0.5 ? clamp(9.0 / v.z, 1.0, 5.0) * (lum > 0.5 ? 1.8 : 1.0) : 1.0;
      }`
  const fs = `
      precision highp float;
      varying vec3 vCol; varying float vA;
      uniform float uPts, uGain;
      void main() {
        float m = 1.0;
        if (uPts > 0.5) { vec2 d = gl_PointCoord - 0.5; m = smoothstep(0.5, 0.15, length(d)); }
        gl_FragColor = vec4(vCol * vA * m * uGain, 1.0);
      }`

  const cloud = buildCloud(pickDensity())
  // one array, two GPU buffers: streaks read every vertex (head and tail), dots read only the heads (double stride)
  const attach = (geo: { setAttribute(name: string, attr: unknown): void }, stride: number) => {
    const buf = new InterleavedBuffer(cloud.data, stride)
    geo.setAttribute('aPos', new InterleavedBufferAttribute(buf, 3, 0))
    geo.setAttribute('aCol', new InterleavedBufferAttribute(buf, 3, 3))
    geo.setAttribute('aStreak', new InterleavedBufferAttribute(buf, 1, 6))
    geo.setAttribute('aTw', new InterleavedBufferAttribute(buf, 1, 7))
    geo.setAttribute('aEnd', new InterleavedBufferAttribute(buf, 1, 8))
  }
  const lineGeo = new BufferGeometry()
  attach(lineGeo, 9)
  // there is no "position" attribute, so the vertex count is given by hand
  lineGeo.setDrawRange(0, cloud.count * 2)
  const dotGeo = new BufferGeometry()
  attach(dotGeo, 18)
  dotGeo.setDrawRange(0, cloud.count)

  const F = 1 / Math.tan((70 * Math.PI / 180) / 2)
  const cam = new Vector2()
  const axis = new Vector2(0.9, 0.3)
  const lamp = new Vector3(cloud.lamp.x, cloud.lamp.y, cloud.lamp.z)
  const shared: Record<string, { value: unknown }> = {
    uCamZ: { value: 0 }, uL: { value: cloud.L }, uTwist: { value: 0 }, uStreak: { value: 0 }, uAspect: { value: 1 }, uF: { value: F },
    uCam: { value: cam }, uAxis: { value: axis }, uYaw: { value: 0 }, uRoll: { value: 0 }, uFlick: { value: 1 }, uAlleyA: { value: 1 },
    uLamp: { value: lamp },
  }
  // additive blending, no depth: gl.blendFunc(ONE, ONE)
  const material = (pts: number) => {
    const m = new RawShaderMaterial({
      vertexShader: vs, fragmentShader: fs, uniforms: { ...shared, uPts: { value: pts }, uGain: { value: 0 } },
      side: DoubleSide, transparent: true, depthTest: false, depthWrite: false,
    })
    m.blending = CustomBlending
    m.blendEquation = AddEquation
    m.blendSrc = OneFactor
    m.blendDst = OneFactor
    return m
  }
  const lineMat = material(0)
  const dotMat = material(1)
  // streaks first, dots on top
  const streaks = new LineSegments(lineGeo, lineMat)
  const dots = new Points(dotGeo, dotMat)
  streaks.renderOrder = 0
  dots.renderOrder = 1
  for (const o of [streaks, dots]) { o.frustumCulled = false; scene.add(o) }

  const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
  let camZ = 0, stepPhase = 0, last = performance.now()
  // the lamp mostly burns steadily with a faint shimmer; every few seconds it stutters 1–3 times (under 3 a second)
  let nextGlitch = 4, glitchEnd = 0, dips: number[][] = []
  let clock = 0

  const frame = (now: number) => {
    if (!alive) return
    const dt = Math.min(0.05, (now - last) / 1000); last = now
    clock += dt
    const t = clock
    const p = getProps()

    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr)
    if (w > 0 && h > 0 && (canvas.width !== w || canvas.height !== h)) renderer.setSize(w, h, false)

    // a walk, not a dolly: the pace drifts and now and then slows almost to a stop
    const pace = 0.45 + 0.55 * smooth(-0.6, 0.25, Math.sin(t * 0.23) + 0.45 * Math.sin(t * 0.61 + 1.0))
    const stride = p.speed * pace * dt
    camZ += stride
    stepPhase += stride / 0.95 * Math.PI
    const zc = ((camZ % cloud.L) + cloud.L) % cloud.L
    const slope = cloud.PX(zc + 0.5) - cloud.PX(zc - 0.5)
    const glance = Math.pow(Math.sin(t * 0.13 + 0.7), 9) * 0.12
    const gait = Math.min(1, pace * 1.4)
    // one 16 s loop: walk, then the far end coils into the vortex and uncoils again (twist is 0 at both ends, so no cut)
    const tl = t % 16
    const tw = smooth(5, 10, tl) * (1 - smooth(13, 15.8, tl)) * p.twist
    const camX = cloud.PX(zc) + Math.sin(stepPhase) * 0.012 * gait
    const camY = 1.55 + cloud.PY(zc) + Math.cos(2 * stepPhase) * 0.008 * gait
    const yaw = Math.atan(slope) * 0.85 + glance
    const roll = Math.sin(stepPhase) * 0.0025 * gait

    shared.uCamZ.value = camZ
    shared.uTwist.value = tw
    shared.uStreak.value = p.streak
    shared.uAspect.value = canvas.width / Math.max(1, canvas.height)
    cam.set(camX, camY)
    shared.uYaw.value = yaw
    if (t > nextGlitch) {
      const count = 1 + Math.floor(Math.random() * 3)
      dips = []
      for (let i = 0; i < count; i++) dips.push([t + i * 0.4, t + i * 0.4 + 0.07 + Math.random() * 0.08])
      glitchEnd = t + count * 0.4
      nextGlitch = glitchEnd + 3 + Math.random() * 5
    }
    let flick = 0.9 + 0.06 * Math.sin(t * 7.3) * Math.sin(t * 3.1)
    for (const [a, b] of dips) if (t > a && t < b) flick = 0.25
    shared.uFlick.value = flick
    shared.uRoll.value = roll
    const glow = p.glow
    lineMat.uniforms.uGain.value = 0.42 * glow
    dotMat.uniforms.uGain.value = 0.9 * glow

    renderer.render(scene, camera)
    if (!paused) raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)

  return {
    setPaused(next: boolean) {
      if (next === paused || !alive) return
      paused = next
      if (!paused) {
        last = performance.now()
        cancelAnimationFrame(raf)
        raf = requestAnimationFrame(frame)
      }
    },
    dispose() {
      if (!alive) return
      alive = false
      cancelAnimationFrame(raf)
      lineGeo.dispose()
      dotGeo.dispose()
      lineMat.dispose()
      dotMat.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
