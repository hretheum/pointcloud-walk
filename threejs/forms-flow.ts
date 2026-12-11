// Form 2, "Particle flow field": the Park alley traced by thousands of flowing threads, like wind or water lines.
// Threads run along the path and part around the trunks, spiral up the trunks and wrap around the crowns; bright
// pulses travel along every thread. The place itself is a black depth mask, so threads behind a tree stay hidden.
import { Mesh, ShaderMaterial, LineSegments, BufferGeometry, Float32BufferAttribute, AdditiveBlending, MeshBasicMaterial } from 'three'
import { mountForm, placeMeshes, lampFlicker, lampUniforms, GLSL_LIGHT, type Props } from './forms-common'
import { makeRand, TAU, vnoise, type Place, type Blob } from './forms-place'

function threads(place: Place, dens: number) {
  const rand = makeRand(5)
  const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-9)) * Math.cos(TAU * rand())
  const pos: number[] = [], col: number[] = [], sArr: number[] = [], ph: number[] = [], idx: number[] = []
  const line = (pts: number[][], c: number[]) => {
    const base = pos.length / 3, p0 = rand()
    let s = 0
    for (let i = 0; i < pts.length; i++) {
      if (i) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2])
      pos.push(...pts[i]); col.push(...c); sArr.push(s); ph.push(p0)
      if (i) idx.push(base + i - 1, base + i)
    }
  }
  // ground: wind lines along the path that part around the trunks
  const trunks = place.trees
  for (let n = 0; n < 3800 * dens; n++) {
    let z = rand() * place.L
    let x = place.PX(z) + gauss() * 3.6
    const pts: number[][] = []
    for (let i = 0; i < 46; i++) {
      pts.push([x, place.groundY(x, z) + 0.04, z])
      let vx = 0.45 * Math.sin(0.4 * x + (z / place.L) * TAU * 2) + (place.PX(z + 0.5) - place.PX(z)) * 2
      let vz = 1
      for (const t of trunks) {
        const dx = x - t.x, dz = z - t.z, d2 = dx * dx + dz * dz
        if (d2 < 2.5) { const k = 0.35 / (d2 + 0.05); vx += dx * k; vz += dz * k * 0.3 }
      }
      const l = Math.hypot(vx, vz)
      x += (vx / l) * 0.18; z += (vz / l) * 0.18
    }
    const onPath = place.pathD(x, z) < place.pathHalf
    line(pts, onPath ? [0.85, 0.82, 0.74] : [0.42, 0.78, 0.62])
  }
  // trunks: helices climbing into the crown
  for (const t of trunks) {
    for (let n = 0; n < Math.round(16 * dens); n++) {
      const a0 = rand() * TAU, turn = (1.6 + rand()) * (rand() < 0.5 ? -1 : 1), pts: number[][] = []
      for (let i = 0; i <= 32; i++) {
        const y = (i / 32) * t.h, r = t.r * (1 - 0.4 * (y / t.h)) + 0.03, a = a0 + y * turn
        pts.push([t.x + t.lean * y + Math.cos(a) * r, y - 0.1, t.z + Math.sin(a) * r])
      }
      line(pts, [0.9, 0.72, 0.55])
    }
  }
  // crowns and bushes: lines wrapping around the blob surface like wind around a canopy
  const wrap = (b: Blob, count: number, c: number[]) => {
    for (let n = 0; n < count; n++) {
      let ux = gauss(), uy = gauss() * 0.8, uz = gauss()
      const pts: number[][] = []
      const dirSign = rand() < 0.7 ? 1 : -1
      for (let i = 0; i < 30; i++) {
        let l = Math.hypot(ux, uy, uz); ux /= l; uy /= l; uz /= l
        const r = place.blobR(b, ux, uy, uz) * 1.035
        pts.push([b.cx + ux * b.rx * r, b.cy + uy * b.ry * r, b.cz + uz * b.rz * r])
        // tangent: around the vertical axis, tilted by noise
        let tx = -uz * dirSign, tz = ux * dirSign
        const tilt = (vnoise(ux * 2 + b.seed, uy * 2, uz * 2) - 0.5) * 1.6
        l = Math.hypot(tx, tz) || 1
        ux += (tx / l) * 0.11; uz += (tz / l) * 0.11; uy += tilt * 0.08
      }
      line(pts, c)
    }
  }
  for (const t of trunks) wrap(t.crown, Math.round((t.crown.rx * t.crown.rz + t.crown.rx * t.crown.ry) * 26 * dens), [0.55, 0.95, 0.55])
  for (const b of place.bushes) wrap(b, Math.round(b.rx * b.rz * 40 * dens), [0.5, 0.85, 0.45])
  // lamps: threads up the pole, light lines streaming out of the lantern
  for (const lp of place.lamps) {
    for (let n = 0; n < 10; n++) {
      const a = (n / 10) * TAU, pts: number[][] = []
      for (let i = 0; i <= 20; i++) { const y = (i / 20) * lp.h; const r = y < 0.5 ? 0.17 : 0.075; pts.push([lp.x + Math.cos(a + y) * r, y, lp.z + Math.sin(a + y) * r]) }
      line(pts, [0.95, 0.85, 0.7])
    }
    for (let n = 0; n < 90; n++) {
      let dx = gauss(), dy = gauss() * 0.6 - 0.25, dz = gauss()
      const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l
      const pts: number[][] = []
      for (let i = 0; i <= 10; i++) { const r = 0.28 + (i / 10) * (0.8 + rand() * 1.2); pts.push([lp.x + dx * r, lp.h + 0.02 + dy * r, lp.z + dz * r]) }
      line(pts, [1, 0.72, 0.4])
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new Float32BufferAttribute(col, 3))
  g.setAttribute('s', new Float32BufferAttribute(sArr, 1))
  g.setAttribute('ph', new Float32BufferAttribute(ph, 1))
  g.setIndex(idx)
  return g
}

const VERT = /* glsl */ `
attribute vec3 color; attribute float s; attribute float ph;
varying vec3 vC; varying float vS; varying float vPh; varying vec3 vL; varying float vD;
void main() {
  vC = color; vS = s; vPh = ph; vL = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vD = -mv.z;
  gl_Position = projectionMatrix * mv;
}`
const FRAG = /* glsl */ `
${GLSL_LIGHT}
uniform float uPhase; uniform float uPulse; uniform float uBase;
varying vec3 vC; varying float vS; varying float vPh; varying vec3 vL; varying float vD;
void main() {
  float f = fract(vPh + uPhase * uPulse - vS / 5.0);
  float comet = pow(f, 9.0) * 1.8 + uBase;
  float k = (0.55 + lampLight(vL)) * uLight;
  gl_FragColor = vec4(vC * comet * k * fogF(vD), 1.0);
}`

export function mountFlow(canvas: HTMLCanvasElement, getProps: () => Props, opts: { capture?: boolean } = {}) {
  return mountForm(canvas, getProps, opts, (st) => {
    const m = placeMeshes(st.place)
    const black = new MeshBasicMaterial({ color: 0x020305 })
    for (const g of [m.ground, m.trunks, m.crowns, m.bushes, m.iron]) st.addTiled(() => new Mesh(g, black))
    const glass = new MeshBasicMaterial({ color: 0xffc87a })
    st.addTiled(() => new Mesh(m.glass, glass))
    const geo = threads(st.place, getProps().threads)
    const mat = new ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: AdditiveBlending,
      uniforms: { ...lampUniforms(st.place), uPhase: { value: 0 }, uPulse: { value: 3 }, uBase: { value: 0.2 } },
    })
    st.addTiled(() => new LineSegments(geo, mat))
    return (phase, p) => {
      const f = lampFlicker(phase)
      mat.uniforms.uFlick.value = f
      mat.uniforms.uLight.value = p.light
      mat.uniforms.uPhase.value = phase
      mat.uniforms.uPulse.value = p.pulse
      mat.uniforms.uBase.value = p.base
      glass.color.setRGB(1 * f, 0.78 * f, 0.48 * f)
    }
  })
}
