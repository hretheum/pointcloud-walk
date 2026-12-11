// Form 1, "Lines and contours": the Park alley drawn only as topographic contour lines (one line every few
// centimetres of height) on black surfaces, so the trees become stacked rings and the path a dark ribbon. A scan plane
// sweeps ahead of the camera twice a loop and slices everything it touches into bright vertical scanlines.
import { Mesh, ShaderMaterial, DoubleSide } from 'three'
import { mountForm, placeMeshes, lampFlicker, lampUniforms, GLSL_LIGHT, type Props } from './forms-common'

const VERT = /* glsl */ `
attribute float pathD;
varying vec3 vL; varying vec3 vN; varying float vD; varying float vPath;
void main() {
  vL = position; vN = normal;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vD = -mv.z;
  #ifdef GROUND
  vPath = pathD;
  #else
  vPath = 99.0;
  #endif
  gl_Position = projectionMatrix * mv;
}`

const FRAG = /* glsl */ `
${GLSL_LIGHT}
uniform vec3 uColor; uniform float uSpacing; uniform float uSweepZ; uniform float uSweep; uniform float uWarm; uniform float uPx;
varying vec3 vL; varying vec3 vN; varying float vD; varying float vPath;
float isoLine(float v, float w) {
  float f = fwidth(v);
  float d = abs(fract(v - 0.5) - 0.5) / max(f, 1e-4);
  w *= uPx;
  return 1.0 - smoothstep(w * 0.5, w * 0.5 + 1.0, d);
}
void main() {
  float lit = lampLight(vL);
  float c = isoLine(vL.y / uSpacing, 1.1);
  // every fifth contour is an index line, brighter, as on a map
  c = max(c * 0.75, isoLine(vL.y / (uSpacing * 5.0), 1.6));
  // the path edge as a single clean line, the path itself stays dark
  float edge = vPath < 50.0 ? (1.0 - smoothstep(0.0, 1.6, abs(vPath - 1.2) / max(fwidth(vPath), 1e-4))) : 0.0;
  float onPath = vPath < 1.15 ? 1.0 : 0.0;
  c *= 1.0 - onPath;
  c = max(c, edge * 0.9);
  // the sweeping scan plane: a bright band plus vertical scanlines just behind it
  float dz = vL.z - uSweepZ;
  float band = exp(-dz * dz * 6.0) * uSweep;
  float trail = smoothstep(-7.0, 0.0, dz) * step(dz, 0.0) * uSweep;
  float scan = isoLine(vL.z / 0.22, 1.2) * trail * (1.0 - onPath * 0.3);
  float k = (0.62 + lit) * uLight;
  vec3 col = uColor * (c * k + scan * 0.9) + vec3(0.75, 0.95, 1.0) * band * 2.2;
  col += vec3(1.0, 0.62, 0.3) * uWarm * lit * c * 0.8;
  gl_FragColor = vec4(col * fogF(vD), 1.0);
}`

const GLASS = /* glsl */ `
${GLSL_LIGHT}
varying vec3 vL; varying vec3 vN; varying float vD; varying float vPath;
void main() { gl_FragColor = vec4(vec3(1.0, 0.78, 0.45) * 1.6 * uFlick * fogF(vD), 1.0); }`

export function mountContour(canvas: HTMLCanvasElement, getProps: () => Props, opts: { capture?: boolean } = {}) {
  return mountForm(canvas, getProps, opts, (s) => {
    const m = placeMeshes(s.place)
    const shared = { ...lampUniforms(s.place), uSpacing: { value: 0.14 }, uSweepZ: { value: 0 }, uSweep: { value: 1 }, uPx: { value: 1 } }
    const mats: ShaderMaterial[] = []
    const mat = (color: [number, number, number], warm: number, ground = false) => {
      const sm = new ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, side: DoubleSide,
        defines: ground ? { GROUND: 1 } : {},
        uniforms: { ...shared, uColor: { value: color }, uWarm: { value: warm } },
      })
      mats.push(sm)
      return sm
    }
    const gMat = mat([0.55, 0.85, 0.78], 1, true)
    const tMat = mat([0.8, 0.72, 0.6], 1)
    const cMat = mat([0.62, 0.95, 0.6], 1)
    const bMat = mat([0.5, 0.82, 0.5], 1)
    const iMat = mat([0.9, 0.85, 0.8], 0.4)
    const glass = new ShaderMaterial({ vertexShader: VERT, fragmentShader: GLASS, uniforms: shared })
    s.addTiled(() => new Mesh(m.ground, gMat))
    s.addTiled(() => new Mesh(m.trunks, tMat))
    s.addTiled(() => new Mesh(m.crowns, cMat))
    s.addTiled(() => new Mesh(m.bushes, bMat))
    s.addTiled(() => new Mesh(m.iron, iMat))
    s.addTiled(() => new Mesh(m.glass, glass))
    return (phase, p) => {
      const f = lampFlicker(phase)
      const camZ = phase * s.place.L
      // two sweeps per loop, each from just ahead of the camera out to 30 m
      const sp = (phase * 2) % 1
      const sweepZ = camZ + 1.5 + sp * 30
      for (const sm of [...mats, glass]) {
        sm.uniforms.uFlick.value = f
        sm.uniforms.uPx.value = Math.max(1, s.renderer.domElement.height / 960)
        sm.uniforms.uLight.value = p.light
        sm.uniforms.uSpacing.value = p.spacing
        // the shader works in local space of each copy; copies sit at -L, 0, +L, so wrap the sweep into [0, L)
        sm.uniforms.uSweepZ.value = sweepZ % s.place.L
        sm.uniforms.uSweep.value = p.sweep * Math.sin(Math.PI * sp)
      }
    }
  })
}
