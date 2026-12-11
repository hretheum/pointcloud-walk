// Form 4, "Growth": glowing mycelium spreads over the Park alley. Every plant (tree, bush, lamp) grows its own network
// from the root: along the ground and across the path, up the trunk, over the crown. It grows as the camera
// approaches, stands lit while the camera passes, and crumbles into dust just before the camera reaches it, so the
// alley keeps growing ahead and dissolving at hand, with no seam in the loop.
import { Mesh, ShaderMaterial, LineSegments, BufferGeometry, Float32BufferAttribute, AdditiveBlending, MeshBasicMaterial } from 'three'
import { mountForm, placeMeshes, lampFlicker, lampUniforms, GLSL_LIGHT, type Props } from './forms-common'
import { makeRand, TAU, type Place, type Blob } from './forms-place'

type V3 = [number, number, number]

function mycelium(place: Place, dens: number) {
  const rand = makeRand(17)
  const pos: number[] = [], col: number[] = [], g: number[] = [], anchor: number[] = [], rnd: number[] = [], idx: number[] = []
  // a plant collects segments with their distance from its root, then normalises them to 0..1 (its growth order)
  const plant = (z0: number, c: number[], grow: (seg: (a: V3, b: V3, d0: number, d1: number) => void) => void) => {
    const segs: [V3, V3, number, number][] = []
    grow((a, b, d0, d1) => segs.push([a, b, d0, d1]))
    const dMax = segs.reduce((m, s) => Math.max(m, s[3]), 1e-3)
    for (const [a, b, d0, d1] of segs) {
      const base = pos.length / 3, r = rand()
      pos.push(...a, ...b); col.push(...c, ...c); g.push(d0 / dMax, d1 / dMax); anchor.push(z0, z0); rnd.push(r, r)
      idx.push(base, base + 1)
    }
  }
  const STEP = 0.14
  // a branching walk; `project` puts a point back on the surface it creeps over
  const walk = (seg: (a: V3, b: V3, d0: number, d1: number) => void, start: V3, dir: V3, d: number, len: number, project: (p: V3) => V3, branch: number, wander: number, depth = 0) => {
    let p = project(start), [dx, dy, dz] = dir
    for (let s = 0; s < len; s += STEP) {
      dx += (rand() - 0.5) * wander; dy += (rand() - 0.5) * wander * 0.6; dz += (rand() - 0.5) * wander
      const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l
      const q = project([p[0] + dx * STEP, p[1] + dy * STEP, p[2] + dz * STEP])
      seg(p, q, d, d + STEP)
      d += STEP; p = q
      if (depth < 4 && rand() < branch) {
        const a = (rand() < 0.5 ? -1 : 1) * (0.5 + rand() * 0.6), ca = Math.cos(a), sa = Math.sin(a)
        walk(seg, p, [dx * ca - dz * sa, dy, dx * sa + dz * ca], d, (len - s) * (0.45 + rand() * 0.3), project, branch, wander, depth + 1)
      }
    }
    return { p, d }
  }
  const onGround = (p: V3): V3 => [p[0], place.groundY(p[0], p[2]) + 0.03, p[2]]
  const onBlob = (b: Blob) => (p: V3): V3 => {
    let ux = (p[0] - b.cx) / b.rx, uy = (p[1] - b.cy) / b.ry, uz = (p[2] - b.cz) / b.rz
    const l = Math.hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l
    const r = place.blobR(b, ux, uy, uz) * 1.025
    return [b.cx + ux * b.rx * r, b.cy + uy * b.ry * r, b.cz + uz * b.rz * r]
  }
  for (const t of place.trees) {
    const back = place.pathD(t.x, t.z) > 5
    plant(t.z, back ? [0.45, 0.85, 0.75] : [0.6, 1, 0.82], (seg) => {
      // roots over the ground, mostly towards the path
      const toPath = Math.sign(place.PX(t.z) - t.x)
      for (let n = 0; n < Math.round((back ? 3 : 6) * dens); n++) {
        const a = toPath > 0 ? (rand() - 0.5) * 2.4 : Math.PI + (rand() - 0.5) * 2.4
        walk(seg, [t.x, 0, t.z], [Math.cos(a), 0, Math.sin(a)], 0, 2 + rand() * (back ? 2 : 4.5), onGround, 0.07, 0.5)
      }
      // up the trunk, then over the crown
      const r = t.r + 0.02
      for (let n = 0; n < Math.round(4 * dens); n++) {
        let a = rand() * TAU, d = 0, prev: V3 = [t.x + Math.cos(a) * r, 0, t.z + Math.sin(a) * r]
        for (let y = STEP; y <= t.h; y += STEP) {
          a += (rand() - 0.5) * 0.5
          const rr = r * (1 - 0.4 * (y / t.h))
          const q: V3 = [t.x + t.lean * y + Math.cos(a) * rr, y - 0.1, t.z + Math.sin(a) * rr]
          seg(prev, q, d, d + STEP); d += STEP; prev = q
        }
        const c = t.crown
        for (let m = 0; m < Math.round(8 * dens); m++) {
          const ang = rand() * TAU
          walk(seg, prev, [Math.cos(ang), 0.9, Math.sin(ang)], d, 3 + rand() * 4, onBlob(c), 0.1, 0.7)
        }
      }
    })
  }
  for (const b of place.bushes) {
    plant(b.cz, [0.55, 0.95, 0.7], (seg) => {
      for (let n = 0; n < Math.round(7 * dens); n++) {
        const ang = rand() * TAU
        walk(seg, [b.cx + Math.cos(ang) * b.rx, b.cy - b.ry, b.cz + Math.sin(ang) * b.rz], [-Math.cos(ang) * 0.3, 1, -Math.sin(ang) * 0.3], 0, 1.5 + rand() * 2, onBlob(b), 0.12, 0.8)
      }
    })
  }
  // the path itself: veins that run along it and cross it, seeded on both edges
  for (let z = 0; z < place.L; z += 0.8 / dens) {
    plant(z, [1.0, 0.95, 0.78], (seg) => {
      for (const side of [-1, 1]) {
        const x = place.PX(z) + side * (place.pathHalf + 0.1)
        walk(seg, [x, 0, z], [-side * 0.8, 0, (rand() - 0.5) * 1.5], 0, 1.4 + rand() * 1.6, onGround, 0.09, 0.9)
      }
    })
  }
  for (const lp of place.lamps) {
    plant(lp.z, [1, 0.78, 0.5], (seg) => {
      for (let n = 0; n < 3; n++) {
        let a = (n / 3) * TAU, d = 0, prev: V3 = [lp.x + 0.17, 0, lp.z]
        for (let y = STEP; y <= lp.h + 0.3; y += STEP) {
          a += 0.25
          const r = y < 0.5 ? 0.17 : y > lp.h - 0.2 ? 0.24 : 0.075
          const q: V3 = [lp.x + Math.cos(a) * r, y, lp.z + Math.sin(a) * r]
          seg(prev, q, d, d + STEP); d += STEP; prev = q
        }
      }
      for (let n = 0; n < 4; n++) { const a = rand() * TAU; walk(seg, [lp.x, 0, lp.z], [Math.cos(a), 0, Math.sin(a)], 0, 2 + rand() * 2, onGround, 0.08, 0.6) }
    })
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new Float32BufferAttribute(col, 3))
  geo.setAttribute('g', new Float32BufferAttribute(g, 1))
  geo.setAttribute('anchor', new Float32BufferAttribute(anchor, 1))
  geo.setAttribute('rnd', new Float32BufferAttribute(rnd, 1))
  geo.setIndex(idx)
  return geo
}

const VERT = /* glsl */ `
attribute vec3 color; attribute float g; attribute float anchor; attribute float rnd;
uniform float uCamZ; uniform float uReach;
varying vec3 vC; varying float vG; varying float vGrow; varying float vCrumble; varying float vRnd; varying vec3 vL; varying float vD;
void main() {
  vC = color; vG = g; vRnd = rnd; vL = position;
  float dz = anchor + modelMatrix[3][2] - uCamZ;
  // grows between uReach and uReach - 12 m ahead of the camera, crumbles in the last metres before it
  vGrow = 1.0 - smoothstep(uReach - 11.0, uReach, dz);
  vCrumble = smoothstep(4.5, 0.8, dz);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vD = -mv.z;
  gl_Position = projectionMatrix * mv;
}`
const FRAG = /* glsl */ `
${GLSL_LIGHT}
varying vec3 vC; varying float vG; varying float vGrow; varying float vCrumble; varying float vRnd; varying vec3 vL; varying float vD;
void main() {
  float grow = vGrow * 1.02;
  if (vG > grow) discard;
  if (vRnd < vCrumble) discard;
  float tip = exp(-(grow - vG) * 18.0) * step(grow, 1.0);
  float k = (0.75 + lampLight(vL) * 0.8) * uLight * (1.0 - 0.6 * vCrumble);
  vec3 col = vC * k + vec3(1.0, 0.95, 0.8) * tip * 3.0;
  gl_FragColor = vec4(col * fogF(vD), 1.0);
}`

export function mountGrowth(canvas: HTMLCanvasElement, getProps: () => Props, opts: { capture?: boolean } = {}) {
  return mountForm(canvas, getProps, opts, (st) => {
    const m = placeMeshes(st.place)
    const black = new MeshBasicMaterial({ color: 0x020305 })
    for (const g of [m.ground, m.trunks, m.crowns, m.bushes, m.iron]) st.addTiled(() => new Mesh(g, black))
    const glass = new MeshBasicMaterial({ color: 0xffc87a })
    st.addTiled(() => new Mesh(m.glass, glass))
    const geo = mycelium(st.place, getProps().density)
    const mat = new ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: AdditiveBlending,
      uniforms: { ...lampUniforms(st.place), uCamZ: { value: 0 }, uReach: { value: 26 } },
    })
    st.addTiled(() => new LineSegments(geo, mat))
    return (phase, p) => {
      const f = lampFlicker(phase)
      mat.uniforms.uFlick.value = f
      mat.uniforms.uLight.value = p.light
      mat.uniforms.uCamZ.value = phase * st.place.L
      mat.uniforms.uReach.value = p.reach
      glass.color.setRGB(1 * f, 0.78 * f, 0.48 * f)
    }
  })
}
