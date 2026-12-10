// The swamp scene, concept C "Only in the reflection": a night swamp of dots as a laser scan records it (rings around
// each scan position along the boardwalk, shadows behind dead trunks and reed clumps, streaks along the move), dark
// water whose surface is a sparse ring of dots, and the reflection of everything above it mirrored in the shader.
// The leshy stands on the boardwalk only in the reflection: the real boardwalk is empty, and he casts no scan
// shadow on either. His body is a loose cloud of points: a denser core of branches, edges that fray into the mist
// and gather again; two ember eyes glow on purpose. Drops on the water break the reflection with rings.
// Everything is a function of the loop time s (period T), so the loop has no seam and any frame can be rendered
// on demand (renderAt). Procedural, no assets, no network. Drawn with three.js raw shaders like the alley.
import {
  WebGLRenderer, Scene, Camera, Points, LineSegments, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute,
  RawShaderMaterial, Vector4, CustomBlending, AddEquation, OneFactor, DoubleSide, DataTexture, RGBAFormat, UnsignedByteType,
  LinearFilter, NearestFilter,
} from 'three'
import { pickDensity } from './alley'
import type { SwampParams } from './swamp-params'
import {
  BUBBLES, BUB_SPOTS, CAPTIONS, DECK_MH, DECK_MW, DECK_X, DECK_Y, L, LESHY_F, LESHY_PART, LZ, T, TAU, V, VEG_MH, VEG_MW, VEG_X, buildLeshy, buildVeg, buildWorld, camAt, nextPlace, rng,
} from './swamp-build'
export { CAPTIONS } from './swamp-build'

export interface SwampEngine {
  setPaused(paused: boolean): void
  dispose(): void
  /** draws the frame at loop time t seconds (deterministic) */
  renderAt(t: number): void
  /** loop length in seconds at tempo 1 */
  period: number
  /** the current place along the boardwalk */
  readonly place: number
  /** jump to another place now (rebuilds on the main thread) */
  setPlace(place: number): void
  /** move to the next place in every rush, or stay */
  setTravel(on: boolean): void
}

/** caption dot spacing in caption-canvas px (the canvas is 1000 px wide = the stage width) */
const CAP_STEP = 1.6

// caption lines sampled into dots: target positions in stage-width units, centred, per line
/** caption placement: the web page (centred near the top of the 9:16 frame) or the vertical-video safe zone
 * (Instagram Reels, YouTube Shorts, TikTok at 1080x1920: UI covers the top ~14%, the bottom ~35% and the right ~12%) */
export const CAPTION_LAYOUTS = {
  web: { fit: 0.88, size: 56, x: 0, y: 0.62 },
  // centre at 21% of the frame height, text within 10%..84% of the width (left of the action buttons)
  reels: { fit: 0.74, size: 60, x: -0.03, y: 0.516 },
} as const
export type CaptionLayout = keyof typeof CAPTION_LAYOUTS

function buildCaptionDots(fit: number, startSize: number) {
  if (typeof document === 'undefined') return null
  const W = 1000
  const cv = document.createElement('canvas')
  cv.width = W; cv.height = 260
  const ctx = cv.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  const out: number[] = []
  const { rand, gauss } = rng(3)
  CAPTIONS.forEach(([text], li) => {
    ctx.clearRect(0, 0, W, cv.height)
    let size = startSize
    ctx.font = `700 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`
    // always one row (studio rule): shrink until it fits the layout's share of the width
    const rows = [text]
    while (rows.some((r) => ctx.measureText(r).width > W * fit) && size > 20) {
      size -= 2
      ctx.font = `700 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`
    }
    ctx.fillStyle = '#fff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const lh = size * 1.25
    rows.forEach((r, i) => ctx.fillText(r, W / 2, cv.height / 2 + (i - (rows.length - 1) / 2) * lh))
    const img = ctx.getImageData(0, 0, W, cv.height).data
    // a dense grid of dots (every CAP_STEP canvas px, sized in the shader so neighbours just touch) plus emitters:
    // copies of some dots that drift up out of the letters and fade
    for (let y = 0; y < cv.height; y += CAP_STEP) {
      for (let x = 0; x < W; x += CAP_STEP) {
        const jx = Math.min(W - 1, Math.floor(x + rand() * CAP_STEP)), jy = Math.min(cv.height - 1, Math.floor(y + rand() * CAP_STEP))
        const a = img[(jy * W + jx) * 4 + 3]
        if (a < 100) continue
        // target (u, v) in width units, v up; a scatter start below (rising out of the mist)
        const u = (jx - W / 2) / W, v = -(jy - cv.height / 2) / W
        out.push(u, v, li, rand(), gauss() * 0.22, -0.05 - Math.abs(gauss()) * 0.25, 0)
        if (rand() < 0.1) out.push(u, v, li, rand(), gauss() * 0.22, -0.05 - Math.abs(gauss()) * 0.25, 1)
      }
    }
  })
  return { data: new Float32Array(out), count: out.length / 7 }
}

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** cyclic keyframes [s, ...values] over [0, T); smooth between keys */
function keyed(keys: number[][], s: number): number[] {
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1]
    if (s >= a[0] && s <= b[0]) {
      const t = smooth(a[0], b[0], s)
      return a.slice(1).map((v, j) => v + (b[j + 1] - v) * t)
    }
  }
  return keys[0].slice(1)
}
// camera: [s, height, pitch, x]. Hook low over the water looking down at the eyes, crane up to reveal the empty
// boardwalk over the reflection, crane down to water level, dolly along the surface, crane back to the hook.
const CAM_KEYS = [
  [0, 0.85, -0.3, -1.35], [2.4, 0.85, -0.3, -1.35], [7.2, 1.8, -0.13, -2.0], [12, 1.8, -0.13, -2.0],
  [16, 0.5, -0.1, -1.3], [21, 0.5, -0.1, -1.3], [24, 0.85, -0.3, -1.35],
]
// leshy: [s, head pitch]. He looks down at the boardwalk, then slowly raises his head
const HEAD_KEYS = [[0, -0.3], [3, -0.3], [11, 0.22], [19, 0.22], [22, -0.3], [24, -0.3]]

const COMMON = `
  const float TAU = 6.2831853;
  uniform float uS, uT, uL, uCamZ, uCamX, uCamY, uPitch, uYaw, uAspect, uF, uRipple;
  uniform vec4 uDrop0, uDrop1; // world x, world z, start s, amplitude
  float dropWave(vec2 p, vec4 d) {
    if (d.w <= 0.0) return 0.0;
    float age = mod(uS - d.z, uT);
    if (age > 7.0) return 0.0;
    float dz = mod(p.y - d.y + uL * 0.5, uL) - uL * 0.5;
    float r = length(vec2(p.x - d.x, dz));
    float front = 1.15 * age;
    float env = exp(-pow((r - front) / (0.35 + 0.25 * age), 2.0)) * exp(-0.45 * age) * smoothstep(0.0, 0.15, age);
    return d.w * env * sin(9.0 * (r - front));
  }
  // ambient ripple: integer cycles per loop so the loop has no seam
  float ambient(vec2 p) {
    return 0.55 * sin(1.3 * p.y + 0.4 * p.x - TAU * 3.0 * uS / uT) + 0.45 * sin(2.3 * p.x - 0.8 * p.y + TAU * 2.0 * uS / uT);
  }
  // camera-relative view vector -> clip position; returns view depth in w
  vec4 project(vec3 v) {
    float cy = cos(uYaw), sy = sin(uYaw);
    v = vec3(cy * v.x - sy * v.z, v.y, sy * v.x + cy * v.z);
    float cp = cos(uPitch), sp = sin(uPitch);
    v = vec3(v.x, v.y * cp - v.z * sp, v.y * sp + v.z * cp);
    if (v.z < 0.08) return vec4(2.0, 2.0, 2.0, 1.0);
    return vec4(v.x * uF / uAspect, v.y * uF, 0.0, v.z);
  }
  // where the eye ray to a mirrored point crosses the water, in world x/z (for the ripple there)
  vec2 waterHit(vec3 rel) {
    float t = uCamY / max(1e-3, -rel.y);
    return vec2(uCamX + rel.x * t, uCamZ + rel.z * t);
  }
  // the real boardwalk hides the water under it: a reflection is seen only beside it or through the plank gaps
  uniform sampler2D uDeck;
  float underDeck(vec2 h) {
    vec2 uv = vec2((h.x + ${DECK_X.toFixed(2)}) / ${(2 * DECK_X).toFixed(2)}, mod(h.y, uL) / uL);
    if (uv.x < 0.0 || uv.x > 1.0) return 0.0;
    return step(0.5, texture2D(uDeck, uv).r);
  }
  // floating plants hide the water and its reflection under them: a top-down cover mask of the water,
  // x ${-VEG_X}..${VEG_X} m across, z 0..L along (red = cover 0..1)
  uniform sampler2D uVeg;
  float vegCover(vec2 h) {
    vec2 uv = vec2((h.x + ${VEG_X.toFixed(1)}) / ${(2 * VEG_X).toFixed(1)}, mod(h.y, uL) / uL);
    if (uv.x < 0.0 || uv.x > 1.0) return 0.0;
    return texture2D(uVeg, uv).r;
  }
  float hash12(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  // one wind for the whole swamp: a steady breath plus two gusts a loop whose front travels along the boardwalk,
  // so the reeds bend and then the leshy, with the same front (sideways, +x)
  uniform float uWind;
  float wind(float z) {
    float g = 0.5 + 0.5 * sin(TAU * 2.0 * uS / uT - z * 0.4);
    return uWind * (0.3 + 0.12 * sin(TAU * 3.0 * uS / uT + z * 0.2) + 0.9 * g * g * g);
  }
  // marsh gas: bubbles come up at fixed spots (x, z, phase 0..1, size), three times a loop each, and leave a small
  // fast ring that dies within 2.5 s
  uniform vec4 uBub[${BUBBLES}];
  float bubbles(vec2 p) {
    float sum = 0.0;
    for (int i = 0; i < ${BUBBLES}; i++) {
      vec4 b = uBub[i];
      float age = fract(3.0 * uS / uT + b.z) * uT / 3.0;
      if (age > 2.5) continue;
      float dz = mod(p.y - b.y + uL * 0.5, uL) - uL * 0.5;
      float r = length(vec2(p.x - b.x, dz));
      float front = 0.22 * age;
      sum += b.w * exp(-pow((r - front) / 0.08, 2.0)) * exp(-1.1 * age) * smoothstep(0.0, 0.08, age) * sin(26.0 * (r - front));
    }
    return sum;
  }
`

export interface SwampOptions {
  /** no clock: frames only on demand (capture) */
  manual?: boolean
  /** the place along the boardwalk to start at (0 = default) */
  place?: number
  /** move to the next place in every rush (off in capture) */
  travel?: boolean
  /** source of the worker that builds the next place in the background */
  workerSource?: string
  /** called whenever the place changes */
  onPlace?: (place: number) => void
  /** caption placement: 'web' (default) or 'reels' (inside the vertical-video safe zone) */
  safe?: CaptionLayout
}

export function mountSwamp(canvas: HTMLCanvasElement, getProps: () => SwampParams, opts: SwampOptions = {}): SwampEngine | null {
  let renderer
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: !!opts.manual })
  } catch {
    return null
  }
  let raf = 0
  let alive = true
  let paused = false
  const scene = new Scene()
  const camera = new Camera()
  renderer.setPixelRatio(1)
  renderer.setClearColor(0x000000, 1)

  const worldVs = `
    attribute vec3 aPos; attribute vec3 aCol; attribute float aStreak; attribute float aKind; attribute float aPrm; attribute float aPrm2; attribute float aEnd;
    uniform float uStreak, uPts, uMirror, uMist, uTwist;
    varying vec3 vCol; varying float vA;
    ${COMMON}
    void main() {
      vec3 p = aPos;
      if (aKind > 1.5 && aKind < 2.5) {
        p.x += sin(TAU * 2.0 * uS / uT + aPrm * 6.0 + p.z * 0.3) * 0.05 * aPrm2 + 0.14 * wind(p.z) * aPrm2;
        p.z += cos(TAU * 3.0 * uS / uT + aPrm * 5.0) * 0.03 * aPrm2;
      }
      float mistEdge = 1.0;
      if (aKind > 2.5 && aKind < 3.5) {
        if (uMirror > 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; vCol = vec3(0.0); return; }
        // layers drift at different speeds; a whole number of wraps per loop
        p.x = mod(p.x + aPrm * 18.0 * uS / uT + 9.0, 18.0) - 9.0;
        p.x += 0.5 * sin(TAU * uS / uT + aPrm2 * 6.2831853);
        p.y += 0.06 * sin(TAU * 2.0 * uS / uT + aPrm2 * 9.0);
        mistEdge = 1.0 - smoothstep(6.5, 9.0, abs(p.x));
      }
      float zr0 = mod(p.z - uCamZ, uL);
      float bright = 1.0;
      if (aKind > 4.5) {
        if (uMirror > 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; vCol = vec3(0.0); return; }
        vec4 b = uBub[int(aPrm + 0.5)];
        float age = fract(3.0 * uS / uT + b.z) * uT / 3.0;
        if (aPrm2 < -0.5) {
          // the dome swells for half a second, then bursts
          bright = smoothstep(7.4, 7.9, age) * (1.0 - step(7.97, age)) * 2.2 * b.w;
          p.y += 0.02 * smoothstep(7.4, 7.97, age);
        } else {
          // a soft band of dots, not a hard line: each dot has its own radius and the band thins as it spreads
          float r = (0.03 + 0.17 * age) * (1.0 + 0.22 * sin(aPrm2 * 37.0) * sin(aPrm2 * 11.0));
          p.x += cos(aPrm2) * r; p.z += sin(aPrm2) * r * 0.95;
          p.y += 0.006 * sin(aPrm2 * 23.0 + age * 6.0);
          bright = step(age, 2.0) * exp(-1.6 * age) * smoothstep(0.0, 0.06, age) * 0.9 * b.w * (0.5 + 0.5 * fract(aPrm2 * 7.31));
        }
      }
      if (aKind > 0.5 && aKind < 1.5) {
        if (uMirror > 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; vCol = vec3(0.0); return; }
        vec2 wp = vec2(p.x, p.z);
        // no open water under the plants
        if (vegCover(wp) > hash12(wp * 7.1)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; vCol = vec3(0.0); return; }
        float w = dropWave(wp, uDrop0) + dropWave(wp, uDrop1) + bubbles(wp) * uRipple;
        float a = ambient(wp) * uRipple;
        p.y += 0.05 * w + 0.012 * a;
        bright = 0.8 + 0.25 * a + 2.4 * abs(w);
      }
      float zr = zr0 + aEnd * aStreak * uStreak * 1.2 * smoothstep(0.5, 7.0, zr0);
      vec3 v = vec3(p.x - uCamX, p.y - uCamY, zr);
      float mir = 1.0;
      if (uMirror > 0.5) {
        // the reflection: the same cloud mirrored in the water plane, darker, rippled where the eye ray meets the water
        v.y = -p.y - uCamY;
        vec2 h = waterHit(v);
        if (underDeck(h) > 0.5 || vegCover(h) > hash12(aPos.xz * 3.7 + aPos.y)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; vCol = vec3(0.0); return; }
        float w = dropWave(h, uDrop0) + dropWave(h, uDrop1) + 0.6 * bubbles(h) * uRipple;
        float a = ambient(h) * uRipple;
        float depth = abs(p.y);
        v.x += (0.02 + 0.03 * depth) * a + w * (0.18 + 0.1 * depth);
        v.y += w * 0.15 * depth;
        // the far end of the reflection coils into a vortex near the end of the loop
        float tw = uTwist * smoothstep(15.0, 18.5, uS) * (1.0 - smoothstep(19.5, 22.5, uS));
        float ang = tw * pow(max(zr, 0.0) / 16.0, 1.8) * TAU;
        vec2 ax = vec2(0.0, -uCamY - 1.2);
        vec2 q = v.xy - ax;
        float c = cos(ang), s = sin(ang);
        v.xy = vec2(c * q.x - s * q.y, s * q.x + c * q.y) + ax;
        mir = (0.62 - 0.35 * min(1.0, abs(w) * 1.5)) * (1.0 - 0.15 * a);
      }
      vec4 pos = project(v);
      gl_Position = pos;
      float fog = exp(-zr0 / 15.0) * smoothstep(0.2, 1.4, zr0) * smoothstep(uL, uL - 7.0, zr0);
      vA = fog * (1.0 + 0.9 * exp(-zr0 / 5.0)) * (1.0 - aEnd * 0.97) * mir * bright * mistEdge * (aKind > 2.5 && aKind < 3.5 ? uMist : 1.0);
      vCol = aCol * (uMirror > 0.5 ? vec3(0.85, 0.95, 1.05) : vec3(1.0));
      float lum = max(aCol.r, max(aCol.g, aCol.b));
      gl_PointSize = uPts > 0.5 ? clamp(9.0 / pos.w, 1.0, 4.5) * (lum > 0.5 ? 1.6 : 1.0) : 1.0;
    }`
  const dotFs = `
    precision highp float;
    varying vec3 vCol; varying float vA;
    uniform float uPts, uGain;
    void main() {
      float m = 1.0;
      if (uPts > 0.5) { vec2 d = gl_PointCoord - 0.5; m = smoothstep(0.5, 0.15, length(d)); }
      gl_FragColor = vec4(vCol * vA * m * uGain, 1.0);
    }`

  const leshyVs = `
    attribute vec3 aPos; attribute float aFray; attribute float aSeed; attribute float aHead; attribute float aLum; attribute float aKind;
    attribute float aPart; attribute float aFlex;
    uniform float uLZ, uDeckY, uForm, uEyes, uHead, uNeck, uSpirit, uHeat, uLife, uLook;
    varying vec3 vCol; varying float vA; varying float vEye;
    ${COMMON}
    vec2 rot2(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
    void main() {
      vec3 q = aPos;
      float y0 = aPos.y;
      float t1 = TAU * uS / uT;
      // the wind where he stands, reaching higher parts a moment later
      float wnd = wind(uLZ - y0 * 0.5);
      int part = int(aPart + 0.5);
      // life and wind: every amplitude is small and slow, feet and roots stay glued to the planks
      if (part == ${LESHY_PART.root}) {
        // root tendrils creep and grip the boards, once a loop
        q.x += 0.008 * uLife * sin(t1 + aSeed * 6.0) * min(1.0, abs(q.x) * 3.0);
      }
      // breathing, about 6 s a breath: the chest widens, the shoulders and all above lift a little
      float br = sin(4.0 * t1);
      if (part == ${LESHY_PART.torso} && y0 > 1.6) q.xz *= 1.0 + 0.016 * br * uLife * smoothstep(1.6, 2.1, y0);
      q.y += 0.009 * br * uLife * smoothstep(1.9, 2.42, y0);
      // the arms hang from the shoulders and swing with the wind and the breath; the fingers curl and loosen
      if (part == ${LESHY_PART.armL} || part == ${LESHY_PART.armR}) {
        float side = part == ${LESHY_PART.armL} ? -1.0 : 1.0;
        vec3 sh = vec3(side * 0.3, 2.42, 0.0);
        float reach = clamp((2.42 - y0) / 1.9, 0.0, 1.0);
        float swing = 0.05 * wnd * reach + 0.025 * uLife * sin(2.0 * t1 + side) * reach;
        q.xy = sh.xy + rot2(q.xy - sh.xy, swing);
        q.yz = sh.yz + rot2(q.yz - sh.yz, 0.035 * uLife * sin(3.0 * t1 + side * 1.7) * reach);
        if (y0 < 0.95) q.z += 0.02 * uLife * sin(2.0 * t1 + side * 2.0) * (0.95 - y0) * 2.5;
      }
      // antlers bend with the wind, the tips most (∝ distance²) and a beat later
      if (part == ${LESHY_PART.antler}) {
        float d = max(0.0, y0 - uNeck - 0.42);
        q.x += (0.045 * wind(uLZ - 1.5 - d) + 0.01 * uLife * sin(2.0 * t1 + d)) * d * d;
      }
      // lichen and fine twigs flutter, fast and small
      q.x += aFlex * (0.012 * sin(24.0 * t1 + aSeed * 40.0) + 0.02 * wnd);
      q.z += aFlex * 0.008 * cos(19.0 * t1 + aSeed * 31.0);
      if (aHead > 0.5) {
        // the head: the slow raise from the keys, plus following the camera and small moves of attention
        vec3 d = q - vec3(0.0, uNeck, 0.0);
        d.xz = rot2(d.xz, uLook * uLife + 0.02 * uLife * sin(5.0 * t1 + 0.4));
        float c = cos(uHead + 0.015 * uLife * sin(7.0 * t1)), s = sin(uHead + 0.015 * uLife * sin(7.0 * t1));
        q = vec3(0.0, uNeck, 0.0) + vec3(d.x, d.y * c - d.z * s, d.y * s + d.z * c);
      }
      // weight from one leg to the other: the hips shift, the body above answers the other way
      float ws = sin(t1 + 0.7);
      q.x += 0.025 * ws * uLife * smoothstep(0.0, 1.3, y0);
      if (y0 > 1.3) q.xy = vec2(0.0, 1.3) + rot2(q.xy - vec2(0.0, 1.3), 0.02 * ws * uLife);
      // in a strong gust the whole figure leans a little, pivoting on the feet
      q.xy = rot2(q.xy, -0.014 * wnd);
      // a start when the drop breaks the water (18.7 s)
      float jolt = exp(-pow((uS - 18.85) / 0.08, 2.0));
      q.x += 0.02 * uLife * jolt * smoothstep(0.3, 2.0, y0);
      float ph = aSeed * TAU;
      float fr = aFray;
      // edges fray into the mist and gather again: integer cycles per loop
      float cyc = 0.5 + 0.5 * sin(TAU * 2.0 * uS / uT + ph * 7.0);
      float spread = fr * fr * (0.05 + 0.3 * cyc);
      q += vec3(sin(TAU * uS / uT + ph * 3.0), 0.6 * sin(TAU * 2.0 * uS / uT + ph * 5.0) + 0.5 * cyc, cos(TAU * uS / uT + ph * 4.0)) * spread;
      // forming and dissolving: the loose edge goes first, the core last
      float f = clamp(uForm * 1.6 - fr * 0.22 - fract(aSeed * 13.0) * 0.35, 0.0, 1.0);
      if (aKind > 0.5 && aKind < 2.5) f = uEyes;
      // spores: antlers and limbs shed dots that drift up and fade; four whole cycles a loop
      float age = fract(4.0 * uS / uT + aSeed * 17.0);
      if (aKind > 2.5) q += vec3(sin(ph * 5.0 + age * 3.0) * 0.12 * age + 0.35 * wnd * age, age * 0.7, cos(ph * 3.0 + age * 2.0) * 0.08 * age);
      q += (1.0 - f) * vec3(sin(ph * 11.0) * 2.4, fract(aSeed * 7.0) * 2.0 - 1.2, cos(ph * 5.0) * 1.2);
      vec3 w = vec3(q.x, uDeckY + q.y, uLZ + q.z);
      vec3 v = vec3(w.x - uCamX, -w.y - uCamY, mod(w.z - uCamZ + 2.0, uL) - 2.0);
      vec2 h = waterHit(v);
      if (underDeck(h) > 0.5 || vegCover(h) > fract(aSeed * 91.7 + 0.13)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; vCol = vec3(0.0); vEye = 0.0; return; }
      float wd = dropWave(h, uDrop0) + dropWave(h, uDrop1) + 0.6 * bubbles(h) * uRipple;
      float a = ambient(h) * uRipple;
      float depth = w.y;
      v.x += (0.02 + 0.03 * depth) * a + wd * (0.18 + 0.1 * depth);
      v.y += wd * 0.15 * depth;
      vec4 pos = project(v);
      gl_Position = pos;
      // the same fog and the same darkening and tint as the rest of the reflection, so he sits in the water
      float fog = exp(-v.z / 15.0) * smoothstep(0.2, 1.4, v.z);
      float broken = (0.62 - 0.35 * min(1.0, abs(wd) * 1.5)) * (1.0 - 0.15 * a);
      vEye = aKind;
      if (aKind > 2.5) {
        vCol = vec3(0.7, 0.76, 0.68) * vec3(0.85, 0.95, 1.05);
        vA = uSpirit * f * pow(sin(3.14159 * age), 1.5) * broken * fog * 1.5;
        gl_PointSize = clamp(10.0 / pos.w, 1.0, 2.5);
      } else if (aKind > 0.5) {
        // ember eyes: slow breathing heat, no flashes
        // two blinks a loop: the ember dims like a coal in a draught, never in the hook (first 3 s)
        float blink = 1.0 - 0.7 * min(1.0, uLife) * (exp(-pow((uS - 9.3) / 0.11, 2.0)) + exp(-pow((uS - 15.8) / 0.11, 2.0)));
        float heat = uEyes * uHeat * blink * (0.85 + 0.15 * sin(TAU * 3.0 * uS / uT + aSeed));
        vCol = aKind < 1.5 ? vec3(1.0, 0.48, 0.16) : vec3(0.95, 0.26, 0.04);
        vA = heat * broken * 1.6 * (aKind < 1.5 ? 1.25 : aLum * 0.8);
        gl_PointSize = aKind < 1.5 ? clamp(80.0 / pos.w, 5.0, 18.0) : clamp(20.0 / pos.w, 1.5, 4.0);
      } else {
        float edge = 1.0 - 0.7 * smoothstep(0.3, 2.2, fr);
        // bark and branch colour of the dead trees, through the cold tint of the water
        vCol = mix(vec3(0.66, 0.66, 0.6), vec3(0.5, 0.56, 0.56), smoothstep(0.2, 1.5, fr)) * vec3(0.85, 0.95, 1.05);
        vA = uSpirit * aLum * edge * f * f * broken * fog * 1.45;
        gl_PointSize = clamp(11.0 / pos.w, 1.1, 3.2);
      }
    }`
  const leshyFs = `
    precision highp float;
    varying vec3 vCol; varying float vA; varying float vEye;
    uniform float uGain;
    void main() {
      vec2 d = gl_PointCoord - 0.5;
      float r = length(d);
      float m = vEye > 0.5 && vEye < 1.5 ? exp(-r * r * 22.0) + 0.6 * smoothstep(0.18, 0.0, r) : smoothstep(0.5, 0.15, r);
      gl_FragColor = vec4(vCol * vA * m * uGain, 1.0);
    }`

  // floating plants ride the water: leaves wander a little around their stem and turn, flowers go with their leaf,
  // strands undulate along their length, duckweed jostles; heights follow the swell, drops and bubbles
  const vegVs = `
    attribute vec3 aPos; attribute vec3 aCol; attribute float aKind; attribute vec2 aAnchor; attribute float aPh; attribute float aAlong; attribute float aEnd;
    uniform float uSway, uStreak;
    varying vec3 vCol; varying float vA;
    ${COMMON}
    void main() {
      vec3 p = aPos;
      float ph = aPh * TAU;
      vec2 c = aAnchor;
      vec2 d = p.xz - c; d.y -= uL * floor(d.y / uL + 0.5);
      if (aKind < 1.5) {
        float th = uSway * 0.22 * sin(TAU * 2.0 * uS / uT + ph);
        d = vec2(cos(th) * d.x - sin(th) * d.y, sin(th) * d.x + cos(th) * d.y);
        vec2 off = uSway * vec2(0.05 * sin(TAU * 2.0 * uS / uT + ph * 3.0 + c.y * 0.4), 0.04 * cos(TAU * 3.0 * uS / uT + ph * 2.0 + c.x * 0.5));
        p.xz = c + off + d;
      } else if (aKind > 2.5) {
        vec2 n = normalize(vec2(-d.y, d.x) + 1e-5);
        p.xz += n * uSway * 0.1 * aAlong * sin(aAlong * 7.0 - TAU * 3.0 * uS / uT + ph);
      } else {
        p.x += uSway * 0.02 * sin(TAU * 2.0 * uS / uT + ph + p.z * 1.3);
        p.z += uSway * 0.02 * cos(TAU * 3.0 * uS / uT + ph + p.x * 1.1);
      }
      vec2 wp = p.xz;
      float w = dropWave(wp, uDrop0) + dropWave(wp, uDrop1) + bubbles(wp) * uRipple;
      float a = ambient(wp) * uRipple;
      p.y += 0.05 * w + 0.012 * a;
      float zr0 = mod(p.z - uCamZ, uL);
      float zr = zr0 + aEnd * 0.15 * uStreak * 1.2 * smoothstep(0.5, 7.0, zr0);
      vec4 pos = project(vec3(p.x - uCamX, p.y - uCamY, zr));
      gl_Position = pos;
      float fog = exp(-zr0 / 15.0) * smoothstep(0.2, 1.4, zr0) * smoothstep(uL, uL - 7.0, zr0);
      vA = fog * (1.0 + 0.9 * exp(-zr0 / 5.0)) * (1.0 - aEnd * 0.97) * (0.9 + 0.15 * a + 0.8 * abs(w));
      vCol = aCol;
      gl_PointSize = clamp(9.0 / pos.w, 1.0, 4.5) * (aKind > 0.5 && aKind < 1.5 ? 1.25 : 1.0);
    }`

  const capVs = `
    attribute vec2 aUV; attribute float aLine; attribute float aSeed; attribute vec2 aFrom; attribute float aEmit;
    uniform vec3 uLine; uniform float uCropX, uCropY, uS, uT, uX, uY, uPx, uShadow;
    varying float vA;
    const float TAU = 6.2831853;
    void main() {
      float f = aLine < 0.5 ? uLine.x : aLine < 1.5 ? uLine.y : uLine.z;
      // each dot gathers from the mist below at its own pace and leaves the same way
      float g = clamp(f * 1.5 - aSeed * 0.5, 0.0, 1.0);
      g = g * g * (3.0 - 2.0 * g);
      vec2 p = aUV + (1.0 - g) * aFrom + vec2(sin(TAU * 4.0 * uS / uT + aSeed * 40.0), cos(TAU * 3.0 * uS / uT + aSeed * 30.0)) * 0.0006;
      float a = g;
      // the shadow pass draws the same dots much larger and dark, so the letters sit on a soft dark halo
      float size = ${(CAP_STEP * 1.6).toFixed(2)} * uPx * (1.0 + 3.5 * uShadow);
      if (aEmit > 0.5) {
        // spores leave the letters: up and a little sideways, fading; 12 whole cycles a loop (2 s each)
        float age = fract(12.0 * uS / uT + aSeed * 9.0);
        p += vec2(sin(aSeed * 50.0 + age * 4.0) * 0.012 * age, 0.05 * age);
        a = g * pow(1.0 - age, 1.3) * smoothstep(0.0, 0.08, age) * 1.1;
        size *= 0.8;
      }
      // caption units are widths of the 9:16 frame in the middle of the window (the MP4 crop)
      gl_Position = vec4((p.x + uX) * 2.0 * uCropX, (p.y + uY) * 2.0 * uCropY, 0.0, 1.0);
      vA = a * (f > 0.001 ? 1.0 : 0.0);
      gl_PointSize = max(1.5, size);
    }`
  const capShadowFs = `
    precision highp float;
    varying float vA;
    void main() {
      float m = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
      gl_FragColor = vec4(0.0, 0.0, 0.0, vA * m * 0.3);
    }`
  const capFs = `
    precision highp float;
    varying float vA;
    uniform float uGain;
    void main() {
      vec2 d = gl_PointCoord - 0.5;
      float m = smoothstep(0.5, 0.1, length(d));
      gl_FragColor = vec4(vec3(0.95, 0.96, 0.93) * vA * m * uGain, 1.0);
    }`

  const density = pickDensity()
  let place = Math.max(0, Math.floor(opts.place ?? 0))
  let world = buildWorld(density, place)
  const vegKey = (p: SwampParams) => [place, p.veg, p.leaf, p.bloom, p.duckweed, p.strands, p.seed].join(',')
  let veg = buildVeg(getProps(), density, place)
  let builtVeg = vegKey(getProps())
  const vegTex = new DataTexture(veg.mask, VEG_MW, VEG_MH, RGBAFormat, UnsignedByteType)
  vegTex.magFilter = LinearFilter; vegTex.minFilter = LinearFilter; vegTex.generateMipmaps = false
  vegTex.needsUpdate = true
  const deckTex = new DataTexture(world.deckMask, DECK_MW, DECK_MH, RGBAFormat, UnsignedByteType)
  deckTex.magFilter = NearestFilter; deckTex.minFilter = NearestFilter; deckTex.generateMipmaps = false
  deckTex.needsUpdate = true
  const leshy = buildLeshy(Math.max(0.7, density))
  const capLayout = CAPTION_LAYOUTS[opts.safe ?? 'web'] ?? CAPTION_LAYOUTS.web
  const caps = buildCaptionDots(capLayout.fit, capLayout.size)

  const drop0 = new Vector4(), drop1 = new Vector4()
  const shared: Record<string, { value: unknown }> = {
    uS: { value: 0 }, uT: { value: T }, uL: { value: L }, uCamZ: { value: 0 }, uCamX: { value: 0 }, uCamY: { value: 1 },
    uPitch: { value: 0 }, uYaw: { value: 0 }, uAspect: { value: 9 / 16 }, uF: { value: 1 / Math.tan((70 * Math.PI / 180) / 2) },
    uRipple: { value: 1 }, uDrop0: { value: drop0 }, uDrop1: { value: drop1 }, uStreak: { value: 1 }, uMist: { value: 1 }, uTwist: { value: 0.3 },
    uVeg: { value: vegTex }, uDeck: { value: deckTex }, uWind: { value: 1 },
    uBub: { value: BUB_SPOTS.map(([x, z, ph, a]) => new Vector4(x, z, ph, a * 0.6)) },
  }
  const additive = (m: RawShaderMaterial) => {
    m.blending = CustomBlending; m.blendEquation = AddEquation; m.blendSrc = OneFactor; m.blendDst = OneFactor
    return m
  }
  const mat = (vs: string, fs: string, extra: Record<string, { value: unknown }>) => additive(new RawShaderMaterial({
    vertexShader: vs, fragmentShader: fs, uniforms: { ...shared, ...extra }, side: DoubleSide, transparent: true, depthTest: false, depthWrite: false,
  }))

  const geos: BufferGeometry[] = []
  const mats: RawShaderMaterial[] = []
  const worldGeo = (stride: number) => {
    const g = new BufferGeometry()
    const buf = new InterleavedBuffer(world.data, stride)
    g.setAttribute('aPos', new InterleavedBufferAttribute(buf, 3, 0))
    g.setAttribute('aCol', new InterleavedBufferAttribute(buf, 3, 3))
    g.setAttribute('aStreak', new InterleavedBufferAttribute(buf, 1, 6))
    g.setAttribute('aKind', new InterleavedBufferAttribute(buf, 1, 7))
    g.setAttribute('aPrm', new InterleavedBufferAttribute(buf, 1, 8))
    g.setAttribute('aPrm2', new InterleavedBufferAttribute(buf, 1, 9))
    g.setAttribute('aEnd', new InterleavedBufferAttribute(buf, 1, 10))
    g.setDrawRange(0, stride === 11 ? world.count * 2 : world.count)
    geos.push(g)
    return g
  }
  let lineGeo = worldGeo(11)
  let dotGeo = worldGeo(22)
  const worldMats: RawShaderMaterial[] = []
  const worldObjs: (Points | LineSegments)[] = []
  // order: reflection streaks, reflection dots, real streaks, real dots
  let order = 0
  for (const mirror of [1, 0]) {
    for (const pts of [0, 1]) {
      const m = mat(worldVs, dotFs, { uPts: { value: pts }, uMirror: { value: mirror }, uGain: { value: 0 } })
      worldMats.push(m); mats.push(m)
      const o = pts ? new Points(dotGeo, m) : new LineSegments(lineGeo, m)
      o.frustumCulled = false; o.renderOrder = order++
      scene.add(o); worldObjs.push(o)
    }
  }

  const vegGeo = (stride: number) => {
    const g = new BufferGeometry()
    const buf = new InterleavedBuffer(veg.data, stride)
    g.setAttribute('aPos', new InterleavedBufferAttribute(buf, 3, 0))
    g.setAttribute('aCol', new InterleavedBufferAttribute(buf, 3, 3))
    g.setAttribute('aKind', new InterleavedBufferAttribute(buf, 1, 6))
    g.setAttribute('aAnchor', new InterleavedBufferAttribute(buf, 2, 7))
    g.setAttribute('aPh', new InterleavedBufferAttribute(buf, 1, 9))
    g.setAttribute('aAlong', new InterleavedBufferAttribute(buf, 1, 10))
    g.setAttribute('aEnd', new InterleavedBufferAttribute(buf, 1, 11))
    g.setDrawRange(0, stride === 12 ? veg.count * 2 : veg.count)
    return g
  }
  const vegMats = [0, 1].map((pts) => {
    const m = mat(vegVs, dotFs, { uPts: { value: pts }, uGain: { value: 0 }, uSway: { value: 1 } })
    mats.push(m)
    return m
  })
  const vegLines = new LineSegments(vegGeo(12), vegMats[0])
  const vegDots = new Points(vegGeo(24), vegMats[1])
  for (const o of [vegLines, vegDots]) { o.frustumCulled = false; o.renderOrder = order++; scene.add(o) }
  let lastVegBuild = 0
  const applyVeg = (v: typeof veg, key: string) => {
    veg = v; builtVeg = key
    vegTex.image.data = veg.mask; vegTex.needsUpdate = true
    vegLines.geometry.dispose(); vegDots.geometry.dispose()
    vegLines.geometry = vegGeo(12); vegDots.geometry = vegGeo(24)
  }
  const rebuildVeg = (p: SwampParams, now: number) => {
    const key = vegKey(p)
    if (key === builtVeg || now - lastVegBuild < 150) return
    lastVegBuild = now
    applyVeg(buildVeg(p, density, place), key)
  }
  // a new place: the world and its deck mask, swapped in whole; the leshy and his planks are the same everywhere
  const applyWorld = (w: typeof world) => {
    world = w
    const oldL = lineGeo, oldD = dotGeo
    lineGeo = worldGeo(11); dotGeo = worldGeo(22)
    for (const o of worldObjs) o.geometry = o instanceof Points ? dotGeo : lineGeo
    for (const g of [oldL, oldD]) { g.dispose(); geos.splice(geos.indexOf(g), 1) }
    deckTex.image.data = world.deckMask; deckTex.needsUpdate = true
  }
  const setPlace = (next: number) => {
    place = next
    applyWorld(buildWorld(density, place))
    applyVeg(buildVeg(getProps(), density, place), vegKey(getProps()))
    opts.onPlace?.(place)
  }

  // the journey: the next place is built by a worker while we look at this one, and swapped in at the peak of the
  // rush (the leshy dissolved, the camera in long streaks), so each loop is somewhere else along the boardwalk
  let worker: Worker | null = null
  let pending: { id: number; place: number; world?: typeof world; veg?: typeof veg; vegKey?: string } | null = null
  let jobId = 0, swappedLoop = -1
  let travel = !!opts.travel
  if (!opts.manual && opts.workerSource && typeof Worker !== 'undefined') {
    try {
      worker = new Worker(URL.createObjectURL(new Blob([opts.workerSource], { type: 'text/javascript' })))
      worker.onmessage = (e: MessageEvent) => {
        const r = e.data
        if (!pending || r.id !== pending.id) return
        pending.world = r.world
        pending.veg = r.veg
      }
    } catch { worker = null }
  }
  const requestNext = () => {
    if (!worker) return
    const p = getProps(), np = nextPlace(place)
    pending = { id: ++jobId, place: np, vegKey: [np, p.veg, p.leaf, p.bloom, p.duckweed, p.strands, p.seed].join(',') }
    worker.postMessage({ id: pending.id, place: np, density, veg: { veg: p.veg, leaf: p.leaf, bloom: p.bloom, duckweed: p.duckweed, strands: p.strands, seed: p.seed } })
  }
  requestNext()

  const lg = new BufferGeometry()
  {
    const buf = new InterleavedBuffer(leshy.data, LESHY_F)
    lg.setAttribute('aPos', new InterleavedBufferAttribute(buf, 3, 0))
    lg.setAttribute('aFray', new InterleavedBufferAttribute(buf, 1, 3))
    lg.setAttribute('aSeed', new InterleavedBufferAttribute(buf, 1, 4))
    lg.setAttribute('aHead', new InterleavedBufferAttribute(buf, 1, 5))
    lg.setAttribute('aLum', new InterleavedBufferAttribute(buf, 1, 6))
    lg.setAttribute('aKind', new InterleavedBufferAttribute(buf, 1, 7))
    lg.setAttribute('aPart', new InterleavedBufferAttribute(buf, 1, 8))
    lg.setAttribute('aFlex', new InterleavedBufferAttribute(buf, 1, 9))
    lg.setDrawRange(0, leshy.count)
    geos.push(lg)
  }
  const leshyMat = mat(leshyVs, leshyFs, {
    uLZ: { value: 0 }, uDeckY: { value: DECK_Y }, uForm: { value: 1 }, uEyes: { value: 1 }, uHead: { value: 0 }, uNeck: { value: leshy.neck },
    uSpirit: { value: 1 }, uHeat: { value: 1 }, uGain: { value: 1 }, uLife: { value: 1 }, uLook: { value: 0 },
  })
  mats.push(leshyMat)
  const leshyPts = new Points(lg, leshyMat)
  leshyPts.frustumCulled = false; leshyPts.renderOrder = order++
  scene.add(leshyPts)

  let capMat: RawShaderMaterial | null = null
  if (caps) {
    const cg = new BufferGeometry()
    const buf = new InterleavedBuffer(caps.data, 7)
    cg.setAttribute('aUV', new InterleavedBufferAttribute(buf, 2, 0))
    cg.setAttribute('aLine', new InterleavedBufferAttribute(buf, 1, 2))
    cg.setAttribute('aSeed', new InterleavedBufferAttribute(buf, 1, 3))
    cg.setAttribute('aFrom', new InterleavedBufferAttribute(buf, 2, 4))
    cg.setAttribute('aEmit', new InterleavedBufferAttribute(buf, 1, 6))
    cg.setDrawRange(0, caps.count)
    geos.push(cg)
    const capU = { uLine: { value: [0, 0, 0] }, uCropX: { value: 1 }, uCropY: { value: 9 / 16 }, uS: { value: 0 }, uT: { value: T }, uX: { value: capLayout.x }, uY: { value: capLayout.y }, uPx: { value: 1 }, uGain: { value: 2.3 } }
    // a dark halo under the letters (normal blending darkens the scene), then the bright dots on top
    const shadowMat = new RawShaderMaterial({
      vertexShader: capVs, fragmentShader: capShadowFs, transparent: true, depthTest: false, depthWrite: false,
      uniforms: { ...capU, uShadow: { value: 1 } },
    })
    capMat = additive(new RawShaderMaterial({
      vertexShader: capVs, fragmentShader: capFs, transparent: true, depthTest: false, depthWrite: false,
      uniforms: { ...capU, uShadow: { value: 0 } },
    }))
    mats.push(shadowMat, capMat)
    for (const m of [shadowMat, capMat]) {
      const cp = new Points(cg, m)
      cp.frustumCulled = false; cp.renderOrder = order++
      scene.add(cp)
    }
  }

  /** caption visibility 0..1 per line at loop time s (gather 0.9 s, hold, dissolve 0.9 s) */
  const captionForm = (s: number) => CAPTIONS.map(([, a, b]) => smooth(a, a + 0.9, s) * (1 - smooth(b - 0.9, b, s)))
  let onCaption: ((form: number[]) => void) | null = null

  const draw = (t: number) => {
    const p = getProps()
    // the canvas fills the window: cap the drawing buffer at about 3.2 Mpx so a large screen stays smooth
    const area = Math.max(1, canvas.clientWidth * canvas.clientHeight)
    const dpr = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(3.2e6 / area))
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr)
    if (w > 0 && h > 0 && (canvas.width !== w || canvas.height !== h)) renderer.setSize(w, h, false)
    const s = ((t % T) + T) % T
    const loop = Math.floor(t / T)
    if (travel && pending?.world && pending.veg && s > 21.7 && s < 22.6 && swappedLoop !== loop) {
      swappedLoop = loop
      place = pending.place
      applyWorld(pending.world)
      applyVeg(pending.veg, pending.vegKey ?? '')
      opts.onPlace?.(place)
      requestNext()
    }
    const [camZ, speed] = camAt(s)
    const [camY, pitch, camX] = keyed(CAM_KEYS, s)
    // the leshy stands still on the boardwalk at LZ; the camera passes the spot only during the rush, while he is gone
    const rel = ((LZ - camZ) % L + L) % L
    const lz = LZ
    const form = s < 19 ? smooth(-1.0, 1.6, s) : s < 23 ? 1 - smooth(18.9, 21.6, s) : smooth(23.0, 25.6, s)
    const eyes = s < 22 ? 1 - smooth(19.6, 21.2, s) : smooth(22.6, 23.6, s)
    // look slightly towards the boardwalk so he sits near the middle of the frame
    const yaw = Math.atan2(0 - camX, rel) * 0.75

    shared.uS.value = s
    shared.uCamZ.value = camZ
    shared.uCamX.value = camX
    shared.uCamY.value = camY
    shared.uPitch.value = pitch
    shared.uYaw.value = yaw
    shared.uAspect.value = canvas.width / Math.max(1, canvas.height)
    shared.uRipple.value = p.ripple
    // streaks follow the camera speed: short in the slow dolly, long in the rush
    shared.uStreak.value = p.streak * Math.min(2.5, Math.max(0.3, speed / V))
    shared.uMist.value = p.mist
    shared.uTwist.value = p.twist
    // drops: a small one in the hook, a big one that breaks him at the end of the approach
    const dropAt = (d: Vector4, sd: number, ahead: number, x: number, amp: number) => d.set(x, camAt(sd)[0] + ahead, sd, amp * p.ripple)
    dropAt(drop0, 0.5, 3.2, -0.95, 0.55)
    dropAt(drop1, 18.7, 3.4, -0.7, 1.0)

    for (const m of worldMats) m.uniforms.uGain.value = (m.uniforms.uPts.value ? 0.9 : 0.42) * p.light
    rebuildVeg(p, performance.now())
    for (const m of vegMats) { m.uniforms.uGain.value = (m.uniforms.uPts.value ? 0.9 : 0.42) * p.light; m.uniforms.uSway.value = p.sway }
    leshyMat.uniforms.uLZ.value = lz
    leshyMat.uniforms.uForm.value = form
    leshyMat.uniforms.uEyes.value = eyes
    leshyMat.uniforms.uHead.value = keyed(HEAD_KEYS, s)[0]
    leshyMat.uniforms.uSpirit.value = p.spirit
    leshyMat.uniforms.uHeat.value = p.heat
    leshyMat.uniforms.uLife.value = p.life
    // he follows the camera with his head, a few degrees at most
    leshyMat.uniforms.uLook.value = Math.max(-0.12, Math.min(0.12, Math.atan2(camX, Math.max(0.5, rel)) * 0.6))
    shared.uWind.value = p.wind
    leshyMat.uniforms.uGain.value = p.light
    const cf = captionForm(s)
    if (capMat) {
      capMat.uniforms.uLine.value = p.caption === 'dots' ? cf : [0, 0, 0]
      const cropW = Math.min(canvas.width, canvas.height * 9 / 16)
      capMat.uniforms.uCropX.value = cropW / Math.max(1, canvas.width)
      capMat.uniforms.uCropY.value = cropW / Math.max(1, canvas.height)
      capMat.uniforms.uPx.value = cropW / 1000
      capMat.uniforms.uS.value = s
    }
    if (onCaption) onCaption(cf)
    renderer.render(scene, camera)
  }

  let clock = 0, last = performance.now()
  const frame = (now: number) => {
    if (!alive) return
    const dt = Math.min(0.05, (now - last) / 1000); last = now
    clock += dt * getProps().tempo
    draw(clock)
    if (!paused) raf = requestAnimationFrame(frame)
  }
  if (!opts.manual) raf = requestAnimationFrame(frame)

  const engine: SwampEngine & { onCaption?: (f: (form: number[]) => void) => void } = {
    period: T,
    get place() { return place },
    setPlace(next: number) { if (alive) { setPlace(Math.max(0, Math.floor(next))); requestNext() } },
    setTravel(on: boolean) { travel = on },
    renderAt(t: number) { if (alive) draw(t) },
    setPaused(next: boolean) {
      if (opts.manual || next === paused || !alive) return
      paused = next
      if (!paused) { last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(frame) }
    },
    dispose() {
      if (!alive) return
      alive = false
      cancelAnimationFrame(raf)
      worker?.terminate()
      for (const g of geos) g.dispose()
      vegLines.geometry.dispose(); vegDots.geometry.dispose(); vegTex.dispose(); deckTex.dispose()
      for (const m of mats) m.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
    onCaption(f) { onCaption = f },
  }
  return engine
}
