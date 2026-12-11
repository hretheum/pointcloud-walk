// Shared three.js plumbing of the generative-form prototypes: the place as meshes, the stage (renderer, camera, three
// copies of the world at -L, 0, +L so the periodic place never ends), the dolly, and an engine with a live clock or a
// deterministic renderAt(t) for frame capture.
import {
  WebGLRenderer, Scene, PerspectiveCamera, BufferGeometry, Float32BufferAttribute, CylinderGeometry, IcosahedronGeometry,
  PlaneGeometry, Object3D, Color,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { buildPlace, cameraAt, type Place, type Blob } from './forms-place'

export type Props = Record<string, number>

export interface FormEngine {
  setPaused(p: boolean): void
  dispose(): void
  /** draws the frame at loop time t seconds (capture mode) */
  renderAt(t: number): void
  loop(): number
}

export interface PlaceMeshes { ground: BufferGeometry; trunks: BufferGeometry; crowns: BufferGeometry; bushes: BufferGeometry; iron: BufferGeometry; glass: BufferGeometry }

function blobGeo(place: Place, b: Blob, detail: number): BufferGeometry {
  const g = new IcosahedronGeometry(1, detail)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const r = place.blobR(b, x, y, z)
    p.setXYZ(i, b.cx + x * b.rx * r, b.cy + y * b.ry * r, b.cz + z * b.rz * r)
  }
  g.computeVertexNormals()
  return g
}

/** the place as closed meshes, used as surfaces (contours) or as the black depth mask that hides lines behind things */
export function placeMeshes(place: Place): PlaceMeshes {
  const ground = new PlaneGeometry(22, place.L, 110, 200)
  ground.rotateX(-Math.PI / 2)
  ground.translate(0, 0, place.L / 2)
  const gp = ground.attributes.position
  const pd = new Float32Array(gp.count)
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), z = gp.getZ(i)
    gp.setY(i, place.groundY(x, z))
    pd[i] = place.pathD(x, z)
  }
  ground.setAttribute('pathD', new Float32BufferAttribute(pd, 1))
  ground.computeVertexNormals()

  const trunks = mergeGeometries(place.trees.map((t) => {
    const g = new CylinderGeometry(t.r * 0.6, t.r, t.h, 10, 8, true)
    g.translate(0, t.h / 2, 0)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + t.lean * p.getY(i))
    g.translate(t.x, -0.1, t.z)
    g.computeVertexNormals()
    return g.toNonIndexed()
  }))
  const crowns = mergeGeometries(place.trees.map((t) => blobGeo(place, t.crown, 5)))
  const bushes = mergeGeometries(place.bushes.map((b) => blobGeo(place, b, 3)))
  const ironParts: BufferGeometry[] = []
  const glassParts: BufferGeometry[] = []
  for (const l of place.lamps) {
    const add = (g: BufferGeometry, y: number, to = ironParts) => { g.translate(l.x, y, l.z); to.push(g.index ? g.toNonIndexed() : g) }
    add(new CylinderGeometry(0.11, 0.16, 0.5, 12), 0.25)
    add(new CylinderGeometry(0.045, 0.06, l.h - 0.5, 10), 0.5 + (l.h - 0.5) / 2)
    add(new CylinderGeometry(0.09, 0.09, 0.06, 12), l.h - 0.25)
    add(new CylinderGeometry(0.22, 0.13, 0.48, 6), l.h + 0.02, glassParts)
    add(new CylinderGeometry(0.02, 0.27, 0.2, 6), l.h + 0.36)
  }
  return { ground, trunks, crowns, bushes, iron: mergeGeometries(ironParts), glass: mergeGeometries(glassParts) }
}

/** loop time in seconds and the flicker of the lamps (periodic in the loop) */
export function lampFlicker(phase: number): number {
  const s = Math.sin(phase * Math.PI * 2 * 7) * Math.sin(phase * Math.PI * 2 * 3 + 1)
  return 0.93 + 0.07 * Math.sin(phase * Math.PI * 2 * 40) * (s > 0.75 ? 4 : 0.3)
}

export interface Stage {
  renderer: WebGLRenderer
  scene: Scene
  camera: PerspectiveCamera
  place: Place
  /** adds an object (made by `make`) three times, at -L, 0 and +L */
  addTiled(make: () => Object3D): Object3D[]
}

/**
 * Mounts a form. `setup` builds the objects once and returns update(phase, props), called before each frame;
 * phase runs 0..1 over one loop and the camera travels exactly one period of the place per loop.
 */
export function mountForm(
  canvas: HTMLCanvasElement,
  getProps: () => Props,
  opts: { capture?: boolean; background?: number },
  setup: (s: Stage) => (phase: number, props: Props) => void,
): FormEngine | null {
  let renderer: WebGLRenderer
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: !!opts.capture })
  } catch {
    return null
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setClearColor(new Color(opts.background ?? 0x020305), 1)
  const scene = new Scene()
  const camera = new PerspectiveCamera(78, 9 / 16, 0.05, 200)
  const place = buildPlace()
  const stage: Stage = {
    renderer, scene, camera, place,
    addTiled(make) {
      const out: Object3D[] = []
      for (const k of [-1, 0, 1]) { const o = make(); o.position.z += k * place.L; o.frustumCulled = false; scene.add(o); out.push(o) }
      return out
    },
  }
  const update = setup(stage)
  const resize = () => {
    const w = canvas.clientWidth || 540, h = canvas.clientHeight || 960
    // cap the drawing buffer (~2.6 Mpx) so a full-window canvas stays fast on large or dense screens
    // phones get a smaller buffer (~1.2 Mpx, at most 1.5x) so they stay smooth
    const phone = Math.min(w, h) < 500
    const pr = Math.min(window.devicePixelRatio || 1, phone ? 1.5 : 2, Math.sqrt((phone ? 1.2e6 : 2.6e6) / Math.max(1, w * h)))
    if (Math.abs(renderer.getPixelRatio() - pr) > 0.01) renderer.setPixelRatio(pr)
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
  }
  const draw = (t: number) => {
    const props = getProps()
    const loop = props.loop || 10
    const phase = (((t / loop) % 1) + 1) % 1
    resize()
    const c = cameraAt(place, phase)
    camera.position.set(...c.eye)
    camera.lookAt(...c.target)
    update(phase, props)
    renderer.render(scene, camera)
  }
  let paused = false, raf = 0, disposed = false
  let tAcc = 0, last = performance.now()
  const tick = () => {
    if (disposed) return
    const now = performance.now()
    if (!paused) tAcc += (now - last) / 1000
    last = now
    draw(tAcc)
    raf = requestAnimationFrame(tick)
  }
  if (!opts.capture) raf = requestAnimationFrame(tick)
  return {
    setPaused(p) { paused = p },
    dispose() {
      disposed = true
      cancelAnimationFrame(raf)
      scene.traverse((o) => {
        const m = o as unknown as { geometry?: BufferGeometry; material?: { dispose(): void } }
        m.geometry?.dispose(); m.material?.dispose()
      })
      renderer.dispose()
    },
    renderAt(t) { draw(t) },
    loop() { return getProps().loop || 10 },
  }
}

/** GLSL shared by the forms: fog, the lamps' warm light, the moon */
export const GLSL_LIGHT = /* glsl */ `
uniform vec3 uLampA; uniform vec3 uLampB; uniform float uFlick; uniform float uLight;
float lampLight(vec3 p) {
  vec3 a = p - uLampA, b = p - uLampB;
  return uFlick * (2.2 / (1.0 + dot(a, a) * 0.35) + 2.2 / (1.0 + dot(b, b) * 0.35));
}
float fogF(float d) { return exp(-d * 0.055) * smoothstep(34.0, 18.0, d); }
`

/** lamp lantern centres in the local space of a tiled object (the shader adds the copy offset itself) */
export function lampUniforms(place: Place) {
  const [a, b] = place.lamps
  return { uLampA: { value: [a.x, a.h + 0.02, a.z] }, uLampB: { value: [b.x, b.h + 0.02, b.z] }, uFlick: { value: 1 }, uLight: { value: 1 } }
}
