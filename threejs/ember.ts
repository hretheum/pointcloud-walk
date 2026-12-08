// The "ash sphere" scene of /play/pointcloud: ~140k grey ash particles on a ridged-noise shell, lit from inside by
// moving ember blobs that pulse to a synthetic beat, morphing between five shape states. Drawn with three.js (raw shaders,
// no scene graph tricks), everything generated (no assets, no network). Ported from the Claude Design canvas prototype.
import {
  WebGLRenderer, Scene, Camera, Points, Mesh, BufferGeometry, BufferAttribute, RawShaderMaterial, Color, Vector2, Vector3, Vector4,
  CustomBlending, AddEquation, OneFactor, OneMinusSrcAlphaFactor, DoubleSide, SRGBColorSpace,
} from 'three'
import type { EmberParams } from './params'

export interface Engine {
  /** stops drawing after the current frame (true) or resumes from where it stopped (false) */
  setPaused(paused: boolean): void
  /** frees the GPU buffers and the animation frame; idempotent */
  dispose(): void
}

function buildCloud() {
    let seed = 11;
    const rand = () => {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-9)) * Math.cos(6.2831853 * rand());
    const hash = (i: number, j: number, k: number) => {
      const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453;
      return s - Math.floor(s);
    };
    const smooth = (t: number) => t * t * (3 - 2 * t);
    const noise = (x: number, y: number, z: number) => {
      const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
      const fx = smooth(x - i), fy = smooth(y - j), fz = smooth(z - k);
      const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
      const c = (a: number, b: number, d: number) => hash(i + a, j + b, k + d);
      return lerp(
        lerp(lerp(c(0, 0, 0), c(1, 0, 0), fx), lerp(c(0, 1, 0), c(1, 1, 0), fx), fy),
        lerp(lerp(c(0, 0, 1), c(1, 0, 1), fx), lerp(c(0, 1, 1), c(1, 1, 1), fx), fy), fz);
    };
    const fbm = (x: number, y: number, z: number) => {
      let s = 0, a = 0.5, f = 1;
      for (let o = 0; o < 4; o++) { s += a * noise(x * f, y * f, z * f); f *= 2.03; a *= 0.5; }
      return s / 0.9375;
    };

    const out: number[] = [];
    let tries = 0;
    while (out.length < 140000 * 5 && tries < 6000000) {
      tries++;
      let dx = gauss(), dy = gauss(), dz = gauss();
      const dl = Math.hypot(dx, dy, dz) || 1;
      dx /= dl; dy /= dl; dz /= dl;
      const lobes = (fbm(dx * 1.8 + 3.1, dy * 1.8, dz * 1.8 - 2.2) - 0.5) * 0.5;
      let r = 1.0 + lobes + gauss() * 0.045;
      if (rand() < 0.12) r += rand() * 0.3;
      if (rand() < 0.08) r *= 0.45 + rand() * 0.45;
      const x = dx * r, y = dy * r, z = dz * r;
      // ridged noise turns the shell into ash filaments and sheets
      const ridge = 1 - Math.abs(2 * fbm(x * 2.4 + 7.0, y * 2.4, z * 2.4) - 1);
      if (ridge < 0.9 - rand() * 0.07) continue;
      const m = fbm(x * 1.6 + 20.0, y * 1.6 - 4.0, z * 1.6);
      const emberMask = Math.max(0, Math.min(1, (m - 0.5) / 0.1));
      out.push(x, y, z, rand(), emberMask);
    }
    return { data: new Float32Array(out), count: out.length / 5 };
  }

export function mountEmber(canvas: HTMLCanvasElement, getProps: () => EmberParams): Engine | null {
  let renderer
  try {
    renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false })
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
  // the clear colour is given as sRGB so three writes exactly these values to the canvas
  renderer.setClearColor(new Color().setRGB(0.035, 0.035, 0.035, SRGBColorSpace), 1)

  // ash particles: base flow, then a blend of shape states, lit by a key light and the ember blobs
  const ashVS = `
      precision highp float;
      attribute vec3 aPos; attribute vec2 aSeed;
      uniform float uTime, uRot, uTurb, uAspect, uF, uCamZ, uPulse, uDpr, uLift;
      uniform vec4 uW; // weights: twin, plume, torn, burst
      uniform vec4 uBlob[4]; // x, y (px), radius (px), intensity
      uniform vec2 uRes;
      uniform vec3 uEmber;
      varying vec3 vCol; varying float vA;
      void main() {
        float s = aSeed.x;
        vec3 p = aPos;
        vec3 q = p * 2.1 + vec3(0.0, uTime * 0.15, 0.0);
        vec3 disp = vec3(sin(q.y * 1.7 + q.z * 1.3 + uTime * 0.4),
                         sin(q.z * 1.9 + q.x * 1.1 - uTime * 0.35),
                         sin(q.x * 1.5 + q.y * 1.2 + uTime * 0.3));
        p += disp * 0.07 * uTurb * (0.6 + s);
        float cr = cos(uRot), sr = sin(uRot);
        p = vec3(cr * p.x + sr * p.z, p.y, -sr * p.x + cr * p.z);
        float r0 = length(p);

        // twin: two bulbs on top with a notch between them
        vec3 tw = p;
        float up = smoothstep(-0.3, 0.6, p.y);
        tw.x += p.x / (abs(p.x) + 0.12) * 0.3 * up;
        tw.y += 0.14 * up - 0.2 * exp(-p.x * p.x * 12.0) * up;
        float low = smoothstep(0.0, -0.8, p.y);
        tw.x *= 1.0 + 0.3 * low;
        tw.y += 0.12 * low;
        tw.z *= 0.85;
        // plume: the lower half sags into hanging tendrils
        vec3 pl = p;
        float down = smoothstep(0.1, -0.9, p.y);
        pl.y -= down * (0.45 + 1.5 * s * s * s);
        pl.x *= 1.0 - 0.35 * down;
        pl.x += sin(p.y * 5.0 + uTime * 0.8 + s * 6.0) * 0.1 * down;
        pl = pl * 0.88 + vec3(0.0, 0.3, 0.0);
        // torn: wind shears the form and strips the outer shell sideways
        vec3 tn = p;
        float outer = smoothstep(0.75, 1.15, r0);
        tn.x += 0.35 * p.y + outer * s * s * 1.3 - 0.25;
        tn.y += outer * s * 0.35 - 0.15 * p.x;
        tn.y *= 1.1;
        // burst: the shell breathes outward into loose dust
        vec3 bu = p * (1.0 + 0.5 * s * smoothstep(0.6, 1.1, r0));

        p += uW.x * (tw - p) + uW.y * (pl - p) + uW.z * (tn - p) + uW.w * (bu - p);
        p *= 1.0 + 0.04 * uPulse;
        float r = length(p);
        vec3 n = p / max(r, 1e-4);
        p.y += uLift;
        vec3 v = p - vec3(0.0, 0.0, uCamZ);
        float w = -v.z;
        gl_Position = vec4(v.x * uF / uAspect, v.y * uF, 0.0, w);
        gl_PointSize = uDpr * clamp(11.0 / w, 1.5, 4.0);

        // ember light from the blobs behind, in screen space
        vec2 px = (gl_Position.xy / w * 0.5 + 0.5) * uRes;
        float heat = 0.0;
        for (int i = 0; i < 4; i++) {
          vec2 d = (px - uBlob[i].xy) / uBlob[i].z;
          heat += uBlob[i].w * exp(-dot(d, d) * 1.6);
        }
        float lam = max(dot(n, normalize(vec3(-0.5, 0.7, 0.6))), 0.0);
        float rim = pow(1.0 - abs(dot(n, normalize(-v))), 3.0);
        vec3 ash = vec3(0.62, 0.61, 0.6) * (0.12 + 0.6 * lam + 0.3 * rim);
        float trans = heat * (0.25 + 0.75 * aSeed.y);
        vec3 ember = mix(uEmber, vec3(1.0, 0.72, 0.32), clamp(trans * 0.35, 0.0, 1.0));
        vCol = ash * (1.0 - 0.3 * clamp(heat, 0.0, 1.0)) + ember * trans * 1.3 * (0.45 + 0.55 * s);
        vA = 0.85 * (1.0 - 0.25 * uW.w * s);
      }`
  const ashFS = `
      precision highp float;
      varying vec3 vCol; varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = vA * smoothstep(0.5, 0.1, d);
        gl_FragColor = vec4(vCol * a, a);
      }`
  // soft ember smoke: the same blobs as a screen-space glow behind the ash
  const glowVS = `
      attribute vec2 aXY;
      void main() { gl_Position = vec4(aXY, 0.0, 1.0); }`
  const glowFS = `
      precision highp float;
      uniform vec4 uBlob[4];
      uniform vec2 uCenter; uniform float uRadius, uHalo;
      uniform vec3 uEmber;
      void main() {
        float heat = 0.0;
        for (int i = 0; i < 4; i++) {
          vec2 d = (gl_FragCoord.xy - uBlob[i].xy) / uBlob[i].z;
          heat += uBlob[i].w * exp(-dot(d, d) * 1.6);
        }
        vec2 dc = (gl_FragCoord.xy - uCenter) / uRadius;
        float halo = uHalo * exp(-dot(dc, dc) * 0.9);
        vec3 col = mix(uEmber, vec3(1.0, 0.75, 0.35), clamp(heat * 0.3, 0.0, 1.0));
        gl_FragColor = vec4(col * (heat * 0.6 + halo), 1.0);
      }`

  const cloud = buildCloud()
  // split the interleaved (x, y, z, seed, emberMask) records into the two attributes the shader reads
  const posData = new Float32Array(cloud.count * 3)
  const seedData = new Float32Array(cloud.count * 2)
  for (let i = 0; i < cloud.count; i++) {
    posData.set(cloud.data.subarray(i * 5, i * 5 + 3), i * 3)
    seedData.set(cloud.data.subarray(i * 5 + 3, i * 5 + 5), i * 2)
  }
  const pGeo = new BufferGeometry()
  pGeo.setAttribute('aPos', new BufferAttribute(posData, 3))
  pGeo.setAttribute('aSeed', new BufferAttribute(seedData, 2))
  // there is no "position" attribute, so the vertex count is given by hand
  pGeo.setDrawRange(0, cloud.count)
  // one oversized triangle covers the screen
  const qGeo = new BufferGeometry()
  qGeo.setAttribute('aXY', new BufferAttribute(new Float32Array([-1, -1, 3, -1, -1, 3]), 2))
  qGeo.setDrawRange(0, 3)

  const blobs = new Float32Array(16)
  const noBlobs = new Float32Array(16)
  const emberCol = new Vector3()
  const material = (vertexShader: string, fragmentShader: string, uniforms: Record<string, { value: unknown }>, factors: [number, number]) => {
    const m = new RawShaderMaterial({ vertexShader, fragmentShader, uniforms, side: DoubleSide, transparent: true, depthTest: false, depthWrite: false })
    m.blending = CustomBlending
    m.blendEquation = AddEquation
    m.blendSrc = factors[0]
    m.blendDst = factors[1]
    return m
  }
  const pU = {
    uTime: { value: 0 }, uRot: { value: 0 }, uTurb: { value: 0 }, uAspect: { value: 1 }, uF: { value: 0 }, uCamZ: { value: 0 },
    uPulse: { value: 0 }, uDpr: { value: 1 }, uLift: { value: 0 }, uEmber: { value: emberCol }, uW: { value: new Vector4() },
    uBlob: { value: blobs }, uRes: { value: new Vector2() },
  }
  const gU = { uBlob: { value: blobs }, uCenter: { value: new Vector2() }, uRadius: { value: 1 }, uHalo: { value: 0 }, uEmber: { value: emberCol } }
  const hU = { uBlob: { value: noBlobs }, uCenter: gU.uCenter, uRadius: gU.uRadius, uHalo: { value: 0 }, uEmber: gU.uEmber }
  const pMat = material(ashVS, ashFS, pU, [OneFactor, OneMinusSrcAlphaFactor])
  const gMat = material(glowVS, glowFS, gU, [OneFactor, OneFactor])
  const hMat = material(glowVS, glowFS, hU, [OneFactor, OneFactor])
  // drawn in this order: ember smoke, then ash on top, then a halo that washes out on peaks
  const glowMesh = new Mesh(qGeo, gMat)
  const ash = new Points(pGeo, pMat)
  const haloMesh = new Mesh(qGeo, hMat)
  glowMesh.renderOrder = 0
  ash.renderOrder = 1
  haloMesh.renderOrder = 2
  for (const o of [glowMesh, ash, haloMesh]) { o.frustumCulled = false; scene.add(o) }

  const F = 1 / Math.tan((50 * Math.PI / 180) / 2), CAMZ = 6.2, LIFT = 0.35;
  const hexToRgb = (h: string) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(h || '');
    const n = m ? parseInt(m[1], 16) : 0xff4a12;
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  };
  const hash1 = (n: number) => { const s = Math.sin(n * 91.345) * 47453.21; return s - Math.floor(s); };
  const ease = (x: number) => x * x * (3 - 2 * x);
  const STATES = ['sphere', 'twin', 'plume', 'torn', 'burst'];
  const ORDER = [0, 1, 0, 2, 3, 0, 4, 2, 1, 3];
  const HOLD = 4.5, FADE = 2.2;
  const weightsAt = (t: number, mode: string) => {
    const w = [0, 0, 0, 0, 0];
    const fixed = STATES.indexOf(mode);
    if (fixed >= 0) { w[fixed] = 1; return w; }
    const seg = HOLD + FADE, k = Math.floor(t / seg), f = t - k * seg;
    const a = ORDER[k % ORDER.length], b = ORDER[(k + 1) % ORDER.length];
    const m = f < HOLD ? 0 : ease((f - HOLD) / FADE);
    w[a] += 1 - m; w[b] += m;
    return w;
  };
  // where the heat sits in each state (offsets in sphere radii)
  const BIAS = [[0, 0], [0, 0.35], [-0.2, -0.45], [0.35, -0.1], [0, 0]];

  let last = performance.now(), pulse = 0.2;
  const wSm = [1, 0, 0, 0, 0];
  let clock = 0;
  const frame = (now: number) => {
    if (!alive) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    clock += dt;
    const t = clock;
    const p = getProps();

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.round(canvas.clientWidth * dpr), ch = Math.round(canvas.clientHeight * dpr);
    if (cw > 0 && ch > 0 && (canvas.width !== cw || canvas.height !== ch)) renderer.setSize(cw, ch, false);
    const W = canvas.width, H = canvas.height;

    // synthetic "audio": a beat with random accents plus slow swells
    const beatT = t * p.bpm / 60;
    const ph = beatT - Math.floor(beatT);
    const beat = Math.exp(-ph * 5) * (0.25 + 0.4 * hash1(Math.floor(beatT)));
    const swell = Math.pow(Math.max(0, Math.sin(t * 0.42)), 6);
    const target = 0.12 + beat * 0.6 + swell * 1.1;
    pulse += (target - pulse) * Math.min(1, dt * 12);

    const wt = weightsAt(t * p.morph, p.state);
    for (let i = 0; i < 5; i++) wSm[i] += (wt[i] - wSm[i]) * Math.min(1, dt * 3);

    const glow = p.glow;
    const em = hexToRgb(p.ember);
    const aspect = W / Math.max(1, H);
    const cx = W / 2, cy = H / 2 + (LIFT * F / CAMZ) * (H / 2);
    const rad = (F / CAMZ) * (H / 2);

    let bx = 0, by = 0;
    for (let i = 0; i < 5; i++) { bx += BIAS[i][0] * wSm[i]; by += BIAS[i][1] * wSm[i]; }
    for (let i = 0; i < 4; i++) {
      const ox = 0.42 * Math.sin(t * (0.21 + i * 0.07) + i * 1.9);
      const oy = 0.38 * Math.cos(t * (0.17 + i * 0.05) + i * 2.7);
      const flick = 0.45 + 0.55 * Math.max(0, Math.sin(t * (0.6 + i * 0.23) + i * 4.1));
      blobs[i * 4] = cx + (ox + bx) * rad;
      blobs[i * 4 + 1] = cy + (oy + by) * rad;
      blobs[i * 4 + 2] = rad * (0.42 + 0.12 * i);
      blobs[i * 4 + 3] = pulse * flick * glow;
    }

    emberCol.set(em[0], em[1], em[2]);
    gU.uCenter.value.set(cx, cy);
    gU.uRadius.value = rad;
    gU.uHalo.value = 0;
    hU.uHalo.value = Math.pow(pulse, 2) * 0.3 * glow;
    pU.uTime.value = t;
    pU.uRot.value = t * 0.12;
    pU.uTurb.value = p.turbulence;
    pU.uAspect.value = aspect;
    pU.uF.value = F;
    pU.uCamZ.value = CAMZ;
    pU.uPulse.value = pulse * glow;
    pU.uDpr.value = dpr;
    pU.uLift.value = LIFT;
    pU.uW.value.set(wSm[1], wSm[2], wSm[3], wSm[4]);
    pU.uRes.value.set(W, H);

    renderer.render(scene, camera);
    if (!paused) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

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
      pGeo.dispose()
      qGeo.dispose()
      pMat.dispose()
      gMat.dispose()
      hMat.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
