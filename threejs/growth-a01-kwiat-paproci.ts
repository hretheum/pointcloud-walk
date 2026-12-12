// Direction 1, "Fern flower" (Kupala Night): the growth alley, but the whole story runs to one place. Threads from
// the network converge on a dark fern bud beside the lamp; when the front arrives the bud opens into a golden flower
// that lights the alley (an extra light in the growth shaders), then everything recedes into the dark again.
import { mountGrowth } from './forms-growth'
import { FORM_KNOBS, GROUPS, type Knob } from './forms-params'
import { Sketch, hyphae, strandMesh, dotPoints, halo, kitUniforms, setLight, makeRand, smoothstep, vnoise, TAU, type V3, type RGB } from './growth-kit'
import type { Props } from './forms-common'

export const knobs: Knob[] = [
  ...FORM_KNOBS.growth,
  { key: 'flower', label: 'Kwiat paproci: siła światła', def: 1, min: 0, max: 3, step: 0.05 },
  { key: 'threads', label: 'Nici zbiegające do pąka', def: 7, min: 2, max: 16, step: 1, rebuild: true },
]
export const groups = { ...GROUPS, flower: 'Kwiat paproci', threads: 'Kwiat paproci' }

export function mountA01(canvas: HTMLCanvasElement, getProps: () => Props, opts: { capture?: boolean } = {}) {
  return mountGrowth(canvas, getProps, {
    ...opts,
    extend: ({ st, place, P, common }) => {
      const rand = makeRand(P.seed * 13 + 5)
      const lamp = place.lamps[0]
      // the bud stands on the path ahead, in the middle of the frame, a few metres past the lamp
      const bz = lamp.z + 2.6, bx = place.PX(bz) + 0.25, by = place.groundY(bx, bz)
      const base: V3 = [bx, by, bz]
      const top: V3 = [bx + 0.03, by + 0.95, bz]
      const sk = new Sketch()
      const fern: RGB = [0.55, 0.75, 0.42], gold: RGB = [1.0, 0.8, 0.38], thread: RGB = [0.98, 0.88, 0.62]
      // fern: arching fronds with pinnae, a few fiddleheads still curled; always there, lit by the lamp
      for (let f = 0; f < 9; f++) {
        const a = (f / 9) * TAU + rand() * 0.4, L = 0.6 + rand() * 0.45, curl = f % 3 === 0
        const pts: V3[] = []
        for (let i = 0; i <= 16; i++) {
          const t = i / 16
          const r = curl ? L * 0.5 * t : L * t, h = curl ? 0.28 * Math.sin(t * 2.2) : 0.38 * Math.sin(t * 2.4) * (1 - 0.3 * t)
          pts.push([bx + Math.cos(a) * r, by + h, bz + Math.sin(a) * r])
        }
        if (curl) for (let i = 0; i < 14; i++) { const b = (i / 14) * TAU * 1.2, rr = 0.05 * (1 - i / 16); const e = pts[pts.length - 1]; pts.push([e[0] + Math.cos(a) * rr * Math.cos(b), e[1] + rr * Math.sin(b), e[2] + Math.sin(a) * rr * Math.cos(b)]) }
        sk.line(pts, -1, -1, 0.7, 0.35, fern, 0.06)
        if (!curl) for (let i = 2; i < 16; i += 1) {
          const p = pts[i], q = pts[i + 1], tx = q[0] - p[0], tz = q[2] - p[2], tl = Math.hypot(tx, tz) || 1, pl = 0.07 * (1 - i / 17)
          for (const s of [-1, 1]) sk.seg(p, [p[0] - (tz / tl) * pl * s + tx * 0.3, p[1] - pl * 0.3, p[2] + (tx / tl) * pl * s + tz * 0.3], -1, -1, 0.45, 0.2, fern, 0.05)
        }
      }
      // the bud: a closed teardrop of strands on a short stem
      sk.line([base, [bx + 0.01, by + 0.5, bz], top], -1, -1, 0.8, 0.6, fern, 0.08)
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * TAU, pts: V3[] = []
        for (let i = 0; i <= 10; i++) { const t = i / 10, r = 0.07 * Math.sin(t * Math.PI) * (1 - 0.3 * t); pts.push([top[0] + Math.cos(a + t * 0.8) * r, top[1] + t * 0.17, top[2] + Math.sin(a + t * 0.8) * r]) }
        sk.line(pts, -1, -1, 0.5, 0.3, [0.85, 0.7, 0.4], 0.12)
      }
      // threads converging on the bud from all around (one attractor in a big circle), arriving at g = 0.86
      const hy = hyphae(sk, rand, { curl: 0.9, step: 0.04 })
      for (let k = 0; k < P.threads; k++) {
        const a = rand() * TAU, R = 2.2 + rand() * 3.5
        let x = bx + Math.cos(a) * R, z = bz + Math.sin(a) * R
        const g0 = 0.12 + rand() * 0.3, pts: V3[] = []
        const n = 60
        for (let i = 0; i <= n; i++) {
          const t = i / n, w = (1 - t) * 0.6
          const xx = x + (bx - x) * t + (vnoise(t * 4, k * 3.1, 0) - 0.5) * w * 2, zz = z + (bz - z) * t + (vnoise(t * 4, k * 3.1, 5) - 0.5) * w * 2
          pts.push([xx, place.groundY(xx, zz) + 0.025, zz])
        }
        x = pts[n][0]; z = pts[n][2]
        sk.line(pts, g0, 0.86, 1.3, 1.0, thread, 0.5)
        for (let i = 4; i < n; i += 3) { const p = pts[i]; hy.grow(p, [rand() - 0.5, 0, rand() - 0.5], g0 + (0.86 - g0) * (i / n), 0.15 + rand() * 0.3, 0.6, thread, (q) => [q[0], place.groundY(q[0], q[2]) + 0.02, q[2]], 2, 0.35, 0.5) }
      }
      // a spiral up the stem, then the flower: five cupped petals of fine veins, stamens with dots
      const spiral: V3[] = []
      for (let i = 0; i <= 30; i++) { const t = i / 30, a = t * TAU * 2.5; spiral.push([bx + Math.cos(a) * 0.035, by + t * 0.95, bz + Math.sin(a) * 0.035]) }
      sk.line(spiral, 0.86, 0.9, 1.1, 0.9, gold, 0.6)
      const c: V3 = [top[0], top[1] + 0.05, top[2]]
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * TAU + 0.3
        for (let v = -4; v <= 4; v++) {
          const pts: V3[] = []
          for (let i = 0; i <= 12; i++) {
            const t = i / 12, spread = v * 0.07 * Math.sin(t * Math.PI * 0.9), r = 0.85 * t * (1 - 0.15 * Math.abs(v) / 4), aa = a + spread
            pts.push([c[0] + Math.cos(aa) * r, c[1] + 0.42 * Math.pow(t, 1.6) + 0.05 * Math.sin(t * Math.PI), c[2] + Math.sin(aa) * r])
          }
          sk.line(pts, 0.9 + Math.abs(v) * 0.004, 0.99, Math.abs(v) === 4 ? 0.9 : 0.55, 0.25, gold, 1.1)
        }
      }
      for (let k = 0; k < 34; k++) {
        const a = rand() * TAU, r = 0.08 + rand() * 0.18, h = 0.16 + rand() * 0.2
        const e: V3 = [c[0] + Math.cos(a) * r, c[1] + h, c[2] + Math.sin(a) * r]
        sk.line([c, [c[0] + Math.cos(a) * r * 0.4, c[1] + h * 0.7, c[2] + Math.sin(a) * r * 0.4], e], 0.93, 1.0, 0.5, 0.3, [1, 0.92, 0.7], 1.2)
        sk.dot(e, 1.0, [1, 0.9, 0.6], 1.6, rand())
      }
      for (let k = 0; k < 120; k++) { const a = rand() * TAU, b = (rand() - 0.2) * 1.5, r = 0.3 + Math.pow(rand(), 1.5) * 1.4; sk.dot([c[0] + Math.cos(a) * r, c[1] + b * r * 0.5 + 0.2, c[2] + Math.sin(a) * r], 0.98 + rand() * 0.04, [1, 0.85, 0.5], 1.2, rand()) }
      const U = kitUniforms()
      U.uAmb.value = 0.05
      setLight(U, 0, [lamp.x, lamp.h + 0.02, lamp.z], [1.0, 0.72, 0.45], 0.55)
      const mesh = strandMesh(sk, U, { fog: 0.05 }), dots = dotPoints(sk, U, { size: 2.2 })
      const budGlow = halo(c, [1.0, 0.8, 0.45], 260, U)
      for (const o of [mesh, dots, budGlow.obj]) st.scene.add(o)
      return (_phase, p, s) => {
        const f = Math.min(s.front, s.retract)
        const bloom = smoothstep(0.9, 1.0, f)
        U.uFront.value = s.front; U.uRetract.value = s.retract
        U.uPx.value = common.uPx.value as number; U.uRes.value = common.uRes.value as number[]
        U.uLight.value = p.light; U.uThick.value = p.thick; U.uGlowK.value = p.glow
        U.uLC.value[0] = 1.0 * p.lamp * (common.uFlick.value as number); U.uLC.value[1] = 0.72 * p.lamp * (common.uFlick.value as number); U.uLC.value[2] = 0.45 * p.lamp * (common.uFlick.value as number)
        setLight(U, 1, [c[0], c[1] + 0.25, c[2]], [1.6 * bloom * p.flower, 1.25 * bloom * p.flower, 0.6 * bloom * p.flower], 0.4)
        // the bud breathes faintly while it waits, then the flower floods the alley with warm light
        const wait = 0.35 + 0.15 * Math.sin(s.clock * TAU * 3)
        budGlow.k.value = (1 - bloom) * wait * smoothstep(0.0, 0.3, f + 0.3) + bloom * 2.2 * p.flower
        ;(common.uXL.value as number[]).splice(0, 4, c[0], c[1] + 0.3, c[2], bloom * 1.8 * p.flower)
        common.uAmb.value = p.ambient + bloom * 0.12 * p.flower
      }
    },
  })
}
