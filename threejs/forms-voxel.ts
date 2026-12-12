// Form 3, "Voxels": the Park alley built from small cubes. Ground columns fill the slopes, crowns are hollow leafy
// shells with holes, trunks and lamp poles are single stacks; lanterns are glowing cubes that light their surroundings.
import { Mesh, ShaderMaterial, InstancedBufferGeometry, InstancedBufferAttribute, BoxGeometry } from 'three'
import { mountForm, lampFlicker, lampUniforms, GLSL_LIGHT, type Props } from './forms-common'
import { makeRand, type Place, type Blob } from './forms-place'

function voxelize(place: Place, s: number) {
  const rand = makeRand(3)
  const nz = Math.round(place.L / s), sz = place.L / nz
  const cells = new Map<string, number[]>()
  const put = (ix: number, iy: number, iz: number, c: number[], glow = 0) => {
    iz = ((iz % nz) + nz) % nz
    const key = ix + ',' + iy + ',' + iz
    if (!cells.has(key)) cells.set(key, [ix * s, (iy + 0.5) * s, (iz + 0.5) * sz, c[0], c[1], c[2], glow])
  }
  const vary = (c: number[], v: number) => { const k = 1 + (rand() - 0.5) * v; return [c[0] * k, c[1] * k, c[2] * k] }
  // ground: the top of each column, plus the cells down to the lowest neighbour so slopes have no holes
  const nx = Math.round(10 / s)
  const top = (ix: number, iz: number) => Math.floor(place.groundY(ix * s, (iz + 0.5) * sz) / s)
  for (let ix = -nx; ix <= nx; ix++) {
    for (let iz = 0; iz < nz; iz++) {
      const t = top(ix, iz)
      const lo = Math.min(t, top(ix - 1, iz), top(ix + 1, iz), top(ix, iz - 1), top(ix, iz + 1))
      const d = place.pathD(ix * s, (iz + 0.5) * sz)
      const path = d < place.pathHalf
      const edge = !path && d < place.pathHalf + s * 1.2
      const c = path ? vary([0.62, 0.58, 0.52], 0.25) : edge ? vary([0.42, 0.4, 0.34], 0.2) : vary([0.2, 0.34, 0.18], 0.45)
      for (let iy = lo; iy <= t; iy++) put(ix, iy, iz, iy === t ? c : vary([0.3, 0.24, 0.18], 0.2))
    }
  }
  for (const tr of place.trees) {
    const r = Math.max(tr.r, s * 0.55)
    for (let y = 0; y < tr.h; y += s * 0.9) {
      const cx = tr.x + tr.lean * y
      for (let dx = -r; dx <= r; dx += s) for (let dz = -r; dz <= r; dz += s) {
        if (dx * dx + dz * dz > r * r * 1.3) continue
        put(Math.round((cx + dx) / s), Math.floor(y / s), Math.floor((tr.z + dz) / sz), vary([0.36, 0.26, 0.18], 0.2))
      }
    }
  }
  const blob = (b: Blob, base: number[]) => {
    for (let x = b.cx - b.rx * 1.3; x <= b.cx + b.rx * 1.3; x += s) {
      for (let y = b.cy - b.ry * 1.3; y <= b.cy + b.ry * 1.3; y += s) {
        for (let z = b.cz - b.rz * 1.3; z <= b.cz + b.rz * 1.3; z += sz) {
          const ux = (x - b.cx) / b.rx, uy = (y - b.cy) / b.ry, uz = (z - b.cz) / b.rz
          const len = Math.hypot(ux, uy, uz)
          if (len < 1e-6) continue
          const R = place.blobR(b, ux / len, uy / len, uz / len)
          if (len > R || len < R - (2.2 * s) / Math.min(b.rx, b.ry)) continue
          if (rand() < 0.22) continue
          const lightTop = 0.75 + 0.45 * (uy / len)
          put(Math.round(x / s), Math.floor(y / s), Math.floor(z / sz), vary(base.map((v) => v * lightTop), 0.5))
        }
      }
    }
  }
  for (const tr of place.trees) blob(tr.crown, [0.3, 0.6, 0.27])
  for (const b of place.bushes) blob(b, [0.2, 0.4, 0.18])
  for (const lp of place.lamps) {
    const ix = Math.round(lp.x / s), iz = Math.floor(lp.z / sz)
    for (let y = 0; y < lp.h - 0.2; y += s) put(ix, Math.floor(y / s), iz, [0.12, 0.12, 0.13])
    const ly = Math.floor((lp.h - 0.1) / s)
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = 0; c <= 1; c++) {
      if (Math.abs(a) + Math.abs(b) === 2 && c === 1) continue
      put(ix + a, ly + c, iz + b, [1, 0.8, 0.5], 1)
    }
    put(ix, ly + 2, iz, [0.12, 0.12, 0.13])
  }
  const n = cells.size
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), glow = new Float32Array(n)
  let i = 0
  for (const v of cells.values()) {
    pos.set(v.slice(0, 3), i * 3); col.set(v.slice(3, 6), i * 3); glow[i] = v[6]; i++
  }
  return { pos, col, glow, n, sz }
}

const VERT = /* glsl */ `
attribute vec3 iPos; attribute vec3 iCol; attribute float iGlow;
uniform float uSize; uniform float uSizeZ; uniform float uGap;
varying vec3 vC; varying vec3 vN; varying vec3 vL; varying vec3 vBox; varying float vD; varying float vGlow;
void main() {
  vC = iCol; vN = normal; vBox = position; vGlow = iGlow;
  vec3 p = iPos + position * vec3(uSize, uSize, uSizeZ) * (1.0 - uGap);
  vL = p;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vD = -mv.z;
  gl_Position = projectionMatrix * mv;
}`
const FRAG = /* glsl */ `
${GLSL_LIGHT}
varying vec3 vC; varying vec3 vN; varying vec3 vL; varying vec3 vBox; varying float vD; varying float vGlow;
void main() {
  vec3 moonDir = normalize(vec3(-0.35, 0.85, 0.4));
  float moon = 0.28 + 0.62 * max(dot(vN, moonDir), 0.0);
  vec3 la = normalize(uLampA - vL), lb = normalize(uLampB - vL);
  float face = max(max(dot(vN, la), dot(vN, lb)), 0.0) * 0.75 + 0.25;
  float lamp = lampLight(vL) * face;
  // darker cube edges so every voxel reads as a cube
  vec3 a = abs(vBox) * 2.0;
  float second = a.x + a.y + a.z - max(a.x, max(a.y, a.z)) - min(a.x, min(a.y, a.z));
  float edge = 1.0 - 0.35 * smoothstep(0.82, 0.97, second);
  vec3 col = vC * (moon * vec3(0.6, 0.72, 1.0) * 1.05 + lamp * vec3(1.0, 0.7, 0.42)) * edge * uLight;
  col = mix(col, vC * 1.6 * uFlick, vGlow);
  gl_FragColor = vec4(col * fogF(vD), 1.0);
}`

export function mountVoxel(canvas: HTMLCanvasElement, getProps: () => Props, opts: { capture?: boolean } = {}) {
  return mountForm(canvas, getProps, { ...opts, background: 0x03050a }, (st) => {
    const size = getProps().size
    const v = voxelize(st.place, size)
    const geo = new InstancedBufferGeometry()
    const box = new BoxGeometry(1, 1, 1)
    geo.index = box.index
    geo.setAttribute('position', box.attributes.position)
    geo.setAttribute('normal', box.attributes.normal)
    geo.setAttribute('iPos', new InstancedBufferAttribute(v.pos, 3))
    geo.setAttribute('iCol', new InstancedBufferAttribute(v.col, 3))
    geo.setAttribute('iGlow', new InstancedBufferAttribute(v.glow, 1))
    geo.instanceCount = v.n
    const mat = new ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { ...lampUniforms(st.place), uSize: { value: size }, uSizeZ: { value: v.sz }, uGap: { value: 0.08 } },
    })
    st.addTiled(() => new Mesh(geo, mat))
    return (phase, p) => {
      mat.uniforms.uFlick.value = lampFlicker(phase)
      mat.uniforms.uLight.value = p.light
      mat.uniforms.uGap.value = p.gap
    }
  })
}
