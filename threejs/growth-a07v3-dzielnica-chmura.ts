// Direction 7, version 3, "The abandoned district as a scan": the dead estate of v2 rebuilt as a point cloud in the
// Park's "every dot is code" language (points sampled on real surfaces, shadow and lit colours, scan rings on the
// ground with scan shadows behind the blocks, a scan ring sweeping out from the walker, streaks along the walk), with
// far more architecture, all our own design in a Soviet-modernist spirit: large-panel blocks with joints, framed and
// mullioned windows (some panes broken), balconies with railings and clutter, entrance canopies, stairwell glass-block
// strips, rooftop letters, antennas and machine rooms, AC boxes, drainpipes, crumbling plaster, rebar at broken edges,
// fallen panels; lamp posts, benches, a concrete-shell bus stop, kiosks, the Ferris wheel and a bumper-car pavilion.
// The living layers are fine glowing lines on top: mycelium over the ground, facades and the wheel, and plants
// breaking through the asphalt, so the two read apart. A few windows and one lamp smoulder; mutants with ember eyes
// appear in dark windows. Portrait screens get a higher camera looking across the park, so the district reads in
// layers.
import { BoxGeometry, Mesh, MeshBasicMaterial, CircleGeometry, type Object3D } from 'three'
import type { Knob } from './forms-params'
import type { Props } from './forms-common'
import { mountKit, Sketch, colonize, cords, hyphae, smoothTree, meander, smoothstep, strandMesh, fillMesh, dotPoints, halo, backdrop, storyAt, setLight, drawMask, maskAt, makeRand, vnoise, TAU, type Node, type V3, type RGB, type KitU } from './growth-kit'
import { Cloud, cloudObjects, cloudChunk, type CloudU, type WheelU, type WinRef } from './growth-district'
import { car } from './growth-district-car'
import { districtAudio, rms, unlockAudio, releaseAudio, type DistrictAudio } from './growth-district-audio'
import { Flora } from './growth-district-flora'
import { districtMutants, type Spot } from './growth-district-mutants'

// old addresses: ?camSpeed=x becomes ?camLaps=round(x), before the knobs are read
if (typeof location !== 'undefined') { const q = new URLSearchParams(location.search), cs = q.get('camSpeed'); if (cs !== null) { q.delete('camSpeed'); if (!q.has('camLaps')) q.set('camLaps', String(Math.max(0, Math.min(3, Math.round(Number(cs) || 0))))) } let old = false; for (const k of ['volume', 'windVol', 'master']) if (q.has(k)) { q.delete(k); old = true } if (cs !== null || old) history.replaceState(null, '', '?' + q.toString()) }
// camera tilt: the knob is now the pitch itself (0 = level horizon, negative looks down); the old camTilt was an offset
// added to the framing's own pitch of atan(5.5 / 20) = 15.376° (landscape), so tilt = camTilt + 15.376 gives the same view
export const TILT0 = 15.376
if (typeof location !== 'undefined') { const q = new URLSearchParams(location.search), ct = q.get('camTilt'); if (ct !== null) { q.delete('camTilt'); if (!q.has('tilt') && Number.isFinite(Number(ct))) q.set('tilt', String(Math.round((Number(ct) + TILT0) * 1000) / 1000)); history.replaceState(null, '', '?' + q.toString()) } }
/** the lowest useful tilt: looking at the ground 6 m in front of the camera (lower would show only the ground under it) */
export const tiltFloor = (p: Record<string, number>) => Math.max(-80, -Math.atan2(p.height, 6) * 180 / Math.PI)
/** knob limits the page shows live (a greyed part of the track below the floor, the thumb clamped) */
export const limits = (p: Record<string, number>) => ({ tilt: { min: tiltFloor(p) } })

const soundState = { on: false }
// where in the loop this load starts (0..1): ?start= fixes it (links, capture); capture without it starts at 0; otherwise
// it is chosen once per page load (knob remounts keep it) among random phases (any of the better half), preferring a first view with smouldering
// windows and near windows where a mutant can appear
const startState: { phase0: number | null } = { phase0: null }

// ---- device tiers: two phone tiers and three desktop tiers. ?tier= (or ?profile=) overrides; the choice is stored;
// the page steps down a tier after 3 s under ~40 fps and up (once per session) after 6 s above ~57 fps, always within
// its family (a desktop never turns into the phone composition). Desktop cuts in this order: the pixel ratio, then the
// point budget and the far distance, then mycelium and plant density and the number of smouldering windows; the
// composition and the camera stay the same.
type Profile = 'phone-low' | 'phone-high' | 'desktop-low' | 'desktop-mid' | 'desktop'
const FAMILIES: Profile[][] = [['phone-low', 'phone-high'], ['desktop-low', 'desktop-mid', 'desktop']]
const ALL: Profile[] = FAMILIES.flat()
function detectProfile(): Profile {
  const q = new URLSearchParams(location.search)
  const o = (q.get('tier') ?? q.get('profile')) as Profile | null
  if (o && ALL.includes(o)) return o
  try { const s = localStorage.getItem('prypec-profile') as Profile | null; if (s && ALL.includes(s)) return s } catch { /* private mode */ }
  const w = Math.min(screen.width, screen.height), coarse = matchMedia('(pointer: coarse)').matches
  const mobileUA = /iPhone|iPad|Android|Mobile/i.test(navigator.userAgent) || (navigator as unknown as { userAgentData?: { mobile?: boolean } }).userAgentData?.mobile === true
  if (!(mobileUA || (coarse && w < 600))) return 'desktop'
  const cores = navigator.hardwareConcurrency || 4, mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 4, dpr = devicePixelRatio || 1
  return cores >= 6 && mem >= 4 && dpr >= 2.5 ? 'phone-high' : 'phone-low'
}
const profile = { id: typeof location !== 'undefined' ? detectProfile() : ('desktop' as Profile), slow: 0, fast: 0, frames: 0, t: 0, apply: null as ((id: Profile) => void) | null }
const isPhone = (id: Profile) => id.startsWith('phone')
type Prof = { bright: number; floor: number; facade: number; sky: boolean; k: number; far: number; imp: boolean; ptK: number; thick: number; gain: number; smoulder: number; maxPr?: number; mpx?: number; hfov: number; near: boolean; eyeK: number; maxWin: number; plantsK: number; veinsK: number; embersK: number }
/** what each tier changes (desktop is Eryk's tuning, untouched) */
const D: Prof = { bright: 1, floor: 0, facade: 1, sky: false, k: 1, far: 1, imp: false, ptK: 1, thick: 1, gain: 1, smoulder: 1, hfov: 44, near: false, eyeK: 1, maxWin: 45, plantsK: 1, veinsK: 1, embersK: 1 }
const PROF: Record<Profile, Prof> = {
  desktop: D,
  'desktop-mid': { ...D, maxPr: 1.25, mpx: 1.8e6, k: 0.6, far: 0.5, imp: true },
  'desktop-low': { ...D, maxPr: 1, mpx: 1.2e6, k: 0.4, far: 0.3, imp: true, plantsK: 0.5, veinsK: 0.55, embersK: 0.6 },
  'phone-high': { ...D, bright: 1.9, floor: 0.55, facade: 1.7, sky: true, k: 0.5, far: 0.35, imp: true, ptK: 1.8, thick: 1.4, gain: 1.15, smoulder: 1.25, maxPr: 2, mpx: 1.9e6, hfov: 36, near: true, eyeK: 1.35, maxWin: 32 },
  'phone-low': { ...D, bright: 1.9, floor: 0.55, facade: 1.8, sky: true, k: 0.3, far: 0.3, imp: true, ptK: 1.9, thick: 1.4, gain: 1.2, smoulder: 1.25, maxPr: 1.5, mpx: 1.1e6, hfov: 36, near: true, eyeK: 1.35, maxWin: 30 },
}
// tests and tools can step the tier by hand: window.__districtTier(-1 | 1)
if (typeof window !== 'undefined') (window as unknown as { __districtTier: unknown }).__districtTier = (d: -1 | 1) => stepProfile(d)
/** a tier step happens in place (no reload): the mounted scene thins its points and strands and lowers its buffer */
function stepProfile(dir: -1 | 1) {
  const fam = FAMILIES.find((f) => f.includes(profile.id)) as Profile[], i = fam.indexOf(profile.id) + dir
  if (i < 0 || i >= fam.length) return
  if (dir > 0) { try { if (sessionStorage.getItem('prypec-stepped-up')) return; sessionStorage.setItem('prypec-stepped-up', '1') } catch { return } }
  try { localStorage.setItem('prypec-profile', fam[i]) } catch { /* private mode: the step still applies */ }
  profile.id = fam[i]; profile.slow = 0; profile.fast = 0
  profile.apply?.(fam[i])
}

export const knobs: Knob[] = [
  { key: 'loop', label: 'Loop length (s)', def: 49, min: 20, max: 160, step: 1 },
  { key: 'camLaps', label: 'Camera laps per loop (0 = still)', def: 1, min: 0, max: 3, step: 1 },
  { key: 'height', label: 'Camera height, landscape (m)', def: 14.7, min: 1.6, max: 30, step: 0.1 },
  { key: 'tall', label: 'Camera height, portrait (m)', def: 20, min: 3, max: 40, step: 0.5 },
  { key: 'tilt', label: 'Camera tilt (°)', def: -14.624, min: -80, max: 30, step: 0.001 },
  { key: 'camRadius', label: 'Orbit radius (m, 0 = auto)', def: 0, min: 0, max: 80, step: 0.5 },
  { key: 'camFov', label: 'Field of view (°, 0 = auto)', def: 0, min: 0, max: 110, step: 1 },
  { key: 'streak', label: 'Motion streaks', def: 0.45, min: 0, max: 3, step: 0.05 },
  { key: 'scan', label: 'Scan wave', def: 2, min: 0, max: 2, step: 0.05 },
  { key: 'gain', label: 'Point brightness', def: 0.45, min: 0.2, max: 3, step: 0.05 },
  { key: 'bright', label: 'Building exposure (0 = auto: brighter on phones)', def: 0, min: 0, max: 3, step: 0.05 },
  { key: 'light', label: 'Strand brightness (mycelium, plants)', def: 2.1, min: 0.3, max: 2.5, step: 0.05 },
  { key: 'embers', label: 'Smouldering windows', def: 5, min: 0, max: 14, step: 1, rebuild: true },
  { key: 'smoulder', label: 'Smoulder strength', def: 1.9, min: 0, max: 3, step: 0.05 },
  { key: 'decay', label: 'Decay (marks of time)', def: 2, min: 0, max: 2, step: 0.05, rebuild: true },
  { key: 'wind', label: 'Wind strength (wheel sway)', def: 1.35, min: 0, max: 3, step: 0.05 },
  { key: 'seed', label: 'Seed', def: 17, min: 1, max: 99, step: 1, rebuild: true },
  { key: 'plants', label: 'Plants (succession)', def: 2.5, min: 0, max: 2.5, step: 0.05, rebuild: true },
  { key: 'veins', label: 'Mycelium (density)', def: 2.5, min: 0.3, max: 2.5, step: 0.05, rebuild: true },
  { key: 'thick', label: 'Strand thickness', def: 0.4, min: 0.4, max: 3, step: 0.05 },
  { key: 'mutants', label: 'Mutants: presence and frequency (0 = none)', def: 1, min: 0, max: 3, step: 0.1 },
  { key: 'eyes', label: 'Eye glow', def: 3, min: 0, max: 3, step: 0.05 },
  { key: 'creakVol', label: 'Volume: wheel creak', def: 0.3, min: 0, max: 2, step: 0.05 },
  { key: 'ambient', label: 'Volume: background (wind, animals, mutations)', def: 0.3, min: 0, max: 1.5, step: 0.05 },
  { key: 'detail', label: 'Point cloud density (phones: automatic)', def: 2.5, min: 0.2, max: 2.5, step: 0.05, rebuild: true },
]
/** panel sections (collapsible, the first open) */
export const groups: Record<string, string> = {
  loop: 'Loop and camera', camLaps: 'Loop and camera', height: 'Loop and camera', tall: 'Loop and camera', tilt: 'Loop and camera', camRadius: 'Loop and camera', camFov: 'Loop and camera', streak: 'Loop and camera', scan: 'Loop and camera',
  gain: 'Light', bright: 'Light', light: 'Light', embers: 'Light', smoulder: 'Light',
  decay: 'Buildings and decay', wind: 'Buildings and decay', seed: 'Buildings and decay',
  plants: 'Plants and mycelium', veins: 'Plants and mycelium', thick: 'Plants and mycelium',
  mutants: 'Mutants', eyes: 'Mutants',
  creakVol: 'Sound', ambient: 'Sound',
  detail: 'Quality',
}

const RING = 38, ROAD_IN = 33, ROAD_OUT = 43
const MOON: V3 = [-0.45, 0.75, 0.48]
interface Face { o: V3; u: V3; n: V3; w: number; h: number; front: boolean; near: boolean }
interface Win extends WinRef { face: Face }

export function mountA07v3(canvas: HTMLCanvasElement, getProps: () => Props, opts: { capture?: boolean } = {}) {
  // the start of this load: fixed by ?start=, 0 when capturing, else random (decided before the progressive build)
  if (startState.phase0 === null) {
    const qs = new URLSearchParams(location.search).get('start')
    startState.phase0 = qs !== null && Number.isFinite(Number(qs)) ? ((Number(qs) % 1) + 1) % 1 : opts.capture ? 0 : Math.random()
  }
  return mountKit(canvas, getProps, { ...opts, background: 0x010204, budgetMs: (ms) => (ms < 400 ? 8 : 40), t0: () => (startState.phase0 ?? 0) * (getProps().loop || 60) }, function* (st) {
    const T0 = performance.now()
    // the tier the scene was built for; a later in-place step changes PR (runtime values) and thins relative to this
    const PRload = PROF[profile.id]
    let PR = PRload
    // every tier builds exactly the full layout from the one random stream of the approved version (same buildings,
    // cars, heights); lower tiers then subsample with a generator of their own. Tier cuts skip knobs set in the address.
    const set = new URLSearchParams(location.search)
    const P = getProps(), rand = makeRand(P.seed)
    const tierFrac = set.has('detail') ? 1 : PR.k
    const subR = makeRand(P.seed * 31 + 9001)
    const small = isPhone(profile.id)
    st.setBudget(PR.maxPr, PR.mpx)
    const cl = new Cloud(rand, P.detail)
    cl.sub = subR
    // phones: keep the detail where it matters (the ring street and the near blocks, high up on them, the park edge),
    // thin out the far ring and the open ground (importance sampling instead of uniform decimation)
    if (PR.imp && !set.has('detail')) cl.keep = (p) => { const r = Math.hypot(p[0], p[2]); return tierFrac * (r > 75 ? PR.far : p[1] < 0.3 && (r < ROAD_IN - 4 || r > ROAD_OUT + 6) ? 0.5 : 1) }
    const cam = st.persp(60, 44)
    const U = st.U
    // phones: a faint moonlit glow along the skyline, so the silhouettes of the blocks separate from the sky
    st.scene.add(backdrop(PROF[profile.id].sky ? 'vec2 c = floor(uv * uRes / 3.0); float s = step(0.998, h21(c)) * h21(c + 5.0); col = mix(vec3(0.075, 0.085, 0.12), vec3(0.006, 0.008, 0.016), smoothstep(0.3, 0.95, uv.y)) + vec3(0.6, 0.65, 0.8) * s * smoothstep(0.55, 0.9, uv.y) * 0.6;' : 'vec2 c = floor(uv * uRes / 3.0); float s = step(0.998, h21(c)) * h21(c + 5.0); col = mix(vec3(0.03, 0.035, 0.05), vec3(0.004, 0.005, 0.012), smoothstep(0.35, 0.9, uv.y)) + vec3(0.6, 0.65, 0.8) * s * smoothstep(0.55, 0.9, uv.y) * 0.6;', U))
    const occ = new MeshBasicMaterial({ color: 0x000000 })
    const objs: Object3D[] = []
    const gr = new Mesh(new CircleGeometry(400, 64), occ); gr.rotation.x = -Math.PI / 2; gr.position.y = -0.03; objs.push(gr)
    /** the camera on the ring at a phase: position, the look direction (tilt applied, clamped), for the frame and the start chooser */
    const camPose = (phase: number, p: Props, portrait: boolean) => {
      const a = phase * TAU * Math.round(p.camLaps), R = p.camRadius > 0 ? p.camRadius : portrait ? (PR.near ? RING - 1 : RING + 5) : RING + 1.5, H = portrait ? (PR.near ? p.tall * 0.45 : p.tall) : p.height
      const pos: V3 = [Math.cos(a) * R, H + 0.04 * Math.sin(phase * TAU * 30), Math.sin(a) * R]
      const tan: V3 = [-Math.sin(a), 0, Math.cos(a)], inw: V3 = [-Math.cos(a), 0, -Math.sin(a)]
      // phones in portrait look along the curving street (near blocks with their signs and windows on one side, cars and
      // the park on the other); other portrait screens look across the park as before
      const tg: V3 = portrait && PR.near ? [pos[0] + (tan[0] * 0.85 + inw[0] * 0.4) * 30, H * 1.05, pos[2] + (tan[2] * 0.85 + inw[2] * 0.4) * 30] : portrait ? [pos[0] + (tan[0] * 0.3 + inw[0] * 0.95) * 30, H * 0.92, pos[2] + (tan[2] * 0.3 + inw[2] * 0.95) * 30] : [pos[0] + (tan[0] * 0.62 + inw[0] * 0.78) * 20, H + 5.5, pos[2] + (tan[2] * 0.62 + inw[2] * 0.78) * 20]
      // tilt: the default pitch plus the knob, clamped so the horizon never flips; portrait uses part of it
      const dx = tg[0] - pos[0], dy = tg[1] - pos[1], dz = tg[2] - pos[2], hz = Math.hypot(dx, dz)
      // the knob is the pitch (landscape); kept as an offset from the framing's own pitch, so the small bob of the walk and
      // the portrait framings (which use part of it) stay exactly as before
      const tiltDeg = Math.max(p.tilt, tiltFloor(p))
      const pitch = Math.max(-1.35, Math.min(1.35, Math.atan2(dy, hz) + ((portrait ? (PR.near ? 0.15 : 0.5) : 1) * (tiltDeg - TILT0) * Math.PI) / 180))
      const dir: V3 = [(dx / hz) * Math.cos(pitch), Math.sin(pitch), (dz / hz) * Math.cos(pitch)]
      return { a, pos, tan, H, dx, dz, hz, pitch, dir }
    }
    const CU: CloudU = { uFloor: { value: 0 }, uKeep: { value: 1 }, uFarK: { value: 1 }, uOpenK: { value: 1 }, uDenseD: { value: PR.near ? 24 : 14 }, uPtK: { value: 1 }, uGain: { value: 1 }, uScanO: { value: [0, 0, 0] }, uScanR: { value: 0 }, uVel: { value: [0, 0, 0] }, uFogK: { value: 0.016 }, uPx: U.uPx }
    // the wind: a slow irregular sway of the rim (periodic in the loop), the cabins swinging behind it
    const theta = (ph: number, w: number) => 0.06 * w * (0.55 * Math.sin(TAU * ph * 2 + 0.3) + 0.3 * Math.sin(TAU * ph * 5 + 1.1) + 0.15 * Math.sin(TAU * ph * 9 + 2.0))
    const gust = (ph: number) => 0.5 + 0.5 * (0.6 * Math.sin(TAU * ph * 3 + 0.7) + 0.4 * Math.sin(TAU * ph * 7 + 2.1))
    // the audio engine and its on/off state outlive remounts (module-level), so changing a knob never orphans a sound
    let audio: DistrictAudio | null = soundState.on ? districtAudio() : null, soundOn = soundState.on, lastPh = -1
    if (!opts.capture) {
      document.querySelector('.ctl')?.remove()
      const bar = document.createElement('div'); bar.className = 'ctl'
      const b = document.createElement('button'); b.type = 'button'; b.textContent = '♪ Sound on'; b.setAttribute('aria-pressed', 'false')
      b.addEventListener('click', () => {
        if (!audio) audio = districtAudio()
        audio.setAnchors(anchors)
        soundOn = !soundOn; soundState.on = soundOn; audio.live = soundOn
        // off: the output stage to exactly 0 at once, then the context suspended (nothing processed at all)
        if (soundOn) {
          // synchronously inside the tap (phones need the gesture); if the context does not run, offer the tap again
          const au = audio
          void unlockAudio(au).then(() => { if (au.ctx.state !== 'running' && soundState.on) { soundOn = false; soundState.on = false; au.live = false; b.textContent = '♪ Sound on (tap again)'; b.setAttribute('aria-pressed', 'false') } })
        } else {
          releaseAudio(); const au = audio; au.out.gain.cancelScheduledValues(au.ctx.currentTime); au.out.gain.setValueAtTime(0, au.ctx.currentTime); setTimeout(() => { if (!soundState.on) void au.ctx.suspend() }, 250) }
        b.textContent = soundOn ? '♪ Mute' : '♪ Sound on'; b.setAttribute('aria-pressed', String(soundOn))
      })
      b.textContent = soundOn ? '♪ Mute' : '♪ Sound on'; b.setAttribute('aria-pressed', String(soundOn))
      bar.append(b); document.body.append(bar)
    }
    ;(window as unknown as { __audio: unknown }).__audio = { rms: () => (audio ? rms(audio) : 0), state: () => audio?.ctx.state ?? 'none' }
    let anchors: Record<string, V3[]> = {}
    /** the point clouds' uniforms for this frame (shared by the early and the final updater) */
    const setCU = (pos: V3, tan: V3, phase: number, p: Props) => {
      const ex = p.bright > 0 ? p.bright : PR.bright
      CU.uGain.value = p.gain * PR.gain * ex; CU.uFloor!.value = PR.floor; CU.uPtK!.value = PR.ptK; CU.uScanO.value = [pos[0], 0, pos[2]]; CU.uScanR.value = ((phase * 4) % 1) * 70 * (p.scan > 0 ? 1 : 0) + (p.scan > 0 ? 0 : 1e4)
      CU.uVel.value = [tan[0] * p.streak * 0.6, 0, tan[2] * p.streak * 0.6]
    }
    // in-place tier steps: the buffer budget, then the point keep (fixed per-point rank, far ring and open ground harder),
    // then the strands; the camera, the clock, the sound and the knobs keep running. Knobs set in the address are kept.
    let lineMeshes: { mesh: { geometry: { instanceCount: number } }; n: number; k: 'plantsK' | 'veinsK' }[] = []
    profile.apply = (id: Profile) => {
      PR = PROF[id]
      st.setBudget(PR.maxPr, PR.mpx)
      if (!set.has('detail')) {
        CU.uKeep!.value = Math.min(1, PR.k / PRload.k)
        CU.uFarK!.value = Math.min(1, (PR.imp ? PR.far : 1) / (PRload.imp ? PRload.far : 1))
        CU.uOpenK!.value = Math.min(1, (PR.imp ? 0.5 : 1) / (PRload.imp ? 0.5 : 1))
      }
      for (const l of lineMeshes) if (!set.has(l.k === 'plantsK' ? 'plants' : 'veins')) l.mesh.geometry.instanceCount = Math.round(l.n * Math.min(1, PR[l.k] / PRload[l.k]))
      const ds = (window as unknown as { __districtStats?: Record<string, unknown> }).__districtStats; if (ds) ds.profile = id
    }
    /** the wheel's creak and the wind bed follow the sway (shared by both updaters) */
    const audioTick = (phase: number, p: Props, dt: number) => {
      if (!audio || !soundOn || lastPh < 0) return
      const loopS = p.loop || 60, dph = 0.002, th = theta(phase, p.wind)
      const w = (theta(phase + dph, p.wind) - th) / (dph * loopS)
      const sw = 0.09 * p.wind * (0.6 + 0.4 * gust(phase)) * (3 * Math.cos(phase * TAU * 3) + 0.45 * 7 * Math.cos(phase * TAU * 7)) * TAU / loopS
      // the button is the master switch; two volumes: the background (wind bed and night sounds) and the wheel's creak
      audio.mix(p.ambient > 0 || p.creakVol > 0 ? 1 : 0, p.ambient, p.creakVol, p.ambient)
      if (dt < 0.5) audio.update(w, sw, Math.min(1, p.wind / 1.5), gust(phase), dt)
    }
    // ---- progressive build (8 ms of work per frame for the first 0.4 s, then 40 ms, so the first dots come at once and the
    // rest within a few seconds while the camera already moves): the clouds go to the screen in chunks as they are generated, nearest first (the near blocks
    // and the ring come first in the generation order), each chunk fading in; the occluders appear with their block
    let added = 0
    // time to the first dots and to the full scene, in ms since the page started (window.__districtProgress)
    const progress: { firstDots: number; full: number } = { firstDots: 0, full: 0 }
    ;(window as unknown as { __districtProgress: unknown }).__districtProgress = progress
    const chunks: { cl: Cloud; at: number; every: number; ro: number; dense: boolean }[] = []
    const fades: { u: { value: number }; t: number }[] = []
    const addChunk = (c: (typeof chunks)[number], to: number, streakTo: number) => {
      if (to <= c.at) return
      if (!progress.firstDots) progress.firstDots = Math.round(performance.now())
      const { objs: o, fade } = cloudChunk(c.cl, U, CU, c.at, to, c.every, undefined, c.dense, streakTo)
      o[0].renderOrder = c.ro; if (o[1]) o[1].renderOrder = c.ro + 0.05
      for (const x of o) st.scene.add(x)
      if (!opts.capture) { fade.value = 0; fades.push({ u: fade, t: performance.now() }) }
      c.at = to
    }
    let lastFlush = 0
    const flush = (force = false) => {
      for (; added < objs.length; added++) { objs[added].frustumCulled = false; st.scene.add(objs[added]) }
      if (!force && performance.now() - lastFlush < 90) return undefined
      lastFlush = performance.now()
      for (const c of chunks) { const n = c.cl.P.length / 3; const lim = c.every > 0 ? n - (n % c.every) : n; addChunk(c, lim, lim) }
      return undefined
    }
    const fadeTick = () => { const now = performance.now(); for (let i = fades.length - 1; i >= 0; i--) { const f = fades[i], k = Math.min(1, (now - f.t) / 450); f.u.value = k; if (k >= 1) fades.splice(i, 1) } }
    // until the build ends: the camera, the scan and the sound already run
    const earlyUpd = (phase: number, p: Props) => {
      const { w, h } = st.size(), portrait = h > w * 1.15
      const pose = camPose(phase, p, portrait)
      st.setFov(p.camFov > 0 ? p.camFov : 60, p.camFov > 0 ? Math.min(p.camFov, PR.hfov) : PR.hfov)
      cam.position.set(...pose.pos)
      cam.lookAt(pose.pos[0] + pose.dir[0] * 20, pose.pos[1] + pose.dir[1] * 20, pose.pos[2] + pose.dir[2] * 20)
      setCU(pose.pos, pose.tan, phase, p)
      const dt = Math.max(0.001, (((phase - lastPh) % 1 + 1) % 1) * (p.loop || 60))
      audioTick(phase, p, dt); lastPh = phase
      fadeTick()
    }
    ;(window as unknown as { __districtStats: unknown }).__districtStats = { profile: profile.id, start: +(startState.phase0 as number).toFixed(4), building: true }
    // render order groups keep the draw order of the one-shot build: lamp halo, cloud points, cloud streaks, wheel, props, lines
    chunks.push({ cl, at: 0, every: small ? 0 : 2, ro: 0.1, dense: false })
    yield earlyUpd
    const add = (a: V3, b: V3, k: number): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
    const sc = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
    const at = (f: Face, u: number, v: number, d = 0): V3 => [f.o[0] + f.u[0] * u + f.n[0] * d, f.o[1] + v, f.o[2] + f.u[2] * u + f.n[2] * d]
    const Y: V3 = [0, 1, 0]
    // colours: concrete between shadow and moonlit by the face normal, stained in vertical streaks, darker at the foot
    const lam = (n: V3) => Math.max(0, n[0] * MOON[0] + n[1] * MOON[1] + n[2] * MOON[2])
    const concrete = (n: V3, x: number, y: number, z: number): RGB => {
      const l = 0.35 + 0.65 * lam(n), stain = 0.75 + 0.35 * vnoise(x * 0.9 + z * 0.9, y * 0.08, 3), foot = 0.6 + 0.4 * Math.min(1, y / 3)
      const k = l * stain * foot * 0.22
      return [k * 1.0, k * 1.0, k * 1.04]
    }
    const RUST: RGB = [0.13, 0.08, 0.06], METAL: RGB = [0.15, 0.16, 0.18], GLASS: RGB = [0.06, 0.1, 0.11], PLASTER: RGB = [0.17, 0.15, 0.12]
    const plants = new Sketch()
    const PL: RGB = [0.55, 0.82, 0.45]
    const tuft = (p: V3, h: number, g = -1) => { for (let k = 0; k < 5 + Math.floor(rand() * 5); k++) { const a = rand() * TAU, l = h * (0.5 + rand() * 0.7), b: V3 = [p[0] + Math.cos(a) * l * 0.35, p[1] + l, p[2] + Math.sin(a) * l * 0.35]; plants.line([p, [p[0] + (b[0] - p[0]) * 0.5, p[1] + l * 0.6, p[2] + (b[2] - p[2]) * 0.5], b], g, g < 0 ? g : g + 0.02, 0.7, 0.2, PL, 0.6) } }
    const DB = P.decay
    const flora = new Flora(plants, rand)
    const pcl = new Cloud(rand, P.detail)
    chunks.push({ cl: pcl, at: 0, every: small ? 0 : 3, ro: 0.4, dense: true })
    pcl.sub = subR; if (tierFrac < 1) pcl.keep = () => Math.max(tierFrac, 0.6) // dense props, dimmed with distance (cars, shelters, kiosks, signs, letters, kerbs, the pavilion)
    const balcSpots: Spot[] = []
    const faces: Face[] = [], wins: Win[] = [], blocks: { C: V3; X: V3; Z: V3; W: number; D: number; near: boolean }[] = []
    // rooftop letters: our own words rasterized into a dot grid
    // rooftop signs: generic period slogans and shop names in Russian, set in a condensed grotesque (a system sans with
    // Cyrillic, squeezed to 78 %), rasterized into a dot grid; per-letter boxes from the font metrics
    const SQ = 0.78, FPX = 100
    const letterMask = (word: string) => {
      const mc = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D
      const font = `bold ${FPX}px "Arial Narrow", "Roboto Condensed", Arial, "Helvetica Neue", sans-serif`
      mc.font = font
      const boxes: [number, number][] = []
      for (let i = 0; i < word.length; i++) boxes.push([4 + mc.measureText(word.slice(0, i)).width * SQ, 4 + mc.measureText(word.slice(0, i + 1)).width * SQ])
      const w = Math.ceil(mc.measureText(word).width * SQ) + 8
      const m = drawMask(w, 120, (c) => { c.font = font; c.textBaseline = 'alphabetic'; c.fillStyle = '#000'; c.setTransform(SQ, 0, 0, 1, 4, 0); c.fillText(word, 0, 98) })
      return { m, boxes }
    }
    const WORDS = ['СЛАВА ТРУДУ', 'ГАСТРОНОМ', 'ДОМ КУЛЬТУРЫ', 'МИРУ — МИР']
    const signCams: { pos: V3; at: V3 }[] = []
    // ---- a block: occluder, faces with panels, joints, windows, balconies, stairwell strip, canopy, pipes, AC, decay
    const block = function* (cx: number, cz: number, ang: number, W: number, D: number, floors: number, near: boolean, word?: string) {
      const H = floors * 2.8, X: V3 = [-Math.sin(ang), 0, Math.cos(ang)], Z: V3 = [Math.cos(ang), 0, Math.sin(ang)], C: V3 = [cx, 0, cz]
      const sagB = near && rand() < 0.4 * DB ? 0.5 + rand() * 0.8 : 0
      const box = new Mesh(new BoxGeometry(W - 0.5, H - 0.2, D - 0.5), occ)
      box.position.set(cx, (H - 0.2) / 2, cz); box.lookAt(cx + Z[0], (H - 0.2) / 2, cz + Z[2]); objs.push(box)
      blocks.push({ C, X, Z, W, D, near })
      const fl: Face[] = [
        { o: add(add(C, Z, -D / 2), X, -W / 2), u: X, n: sc(Z, -1), w: W, h: H, front: true, near },
        { o: add(add(C, Z, D / 2), X, W / 2), u: sc(X, -1), n: Z, w: W, h: H, front: false, near },
        { o: add(add(C, X, W / 2), Z, -D / 2), u: Z, n: X, w: D, h: H, front: false, near },
        { o: add(add(C, X, -W / 2), Z, D / 2), u: sc(Z, -1), n: sc(X, -1), w: D, h: H, front: false, near },
      ]
      for (const f of fl) {
        faces.push(f)
        const dens = !near ? 3 : f.front ? 34 : f === fl[1] ? 2 : 16
        const cols = Math.max(1, Math.round(f.w / 3.2)), cw = f.w / cols
        const stair = f.front && near && cols >= 4 ? Math.floor(cols / 2) : -1
        // decay, irregular per building (Db) and per face (fs): holes, cracks, crumbling edges, peeling render, water
        // streaks, soot above burnt-out windows, moss and lichen
        const fs = rand() * 100, Db = DB * (0.6 + 0.8 * rand())
        const holes = near ? Array.from({ length: Math.floor(rand() * (1 + 2.5 * Db)) }, () => ({ c: Math.floor(rand() * cols), k: Math.floor(1 + rand() * (floors - 1)) })) : []
        const broken = holes[0] ?? null
        const burnt = (c: number, k: number) => vnoise(c * 1.7 + fs, k * 1.3, 11) > 0.8 - 0.12 * Db
        const winOf = (u: number, v: number) => { const c = Math.floor(u / cw), k = Math.floor(v / 2.8), uc = (c + 0.5) * cw, vc = k * 2.8 + 1.45, w = Math.min(1.5, cw * 0.55); return Math.abs(u - uc) < w / 2 && Math.abs(v - vc) < 0.675 && !(k === 0 && c === stair) && !(c === stair && k > 0 && Math.abs(u - uc) < 0.5) }
        const stairOf = (u: number, v: number) => stair >= 0 && Math.floor(u / cw) === stair && v > 2.8 && Math.abs(u - (stair + 0.5) * cw) < 0.55
        const brokenOf = (u: number, v: number) => holes.some((b) => Math.floor(u / cw) === b.c && Math.floor(v / 2.8) === b.k && vnoise(u * 3 + fs, v * 3, 1) > 0.2)
        const ww = Math.min(1.5, cw * 0.55)
        const soot = (u: number, v: number) => { const c = Math.floor(u / cw), k = Math.floor(v / 2.8), dv = v - (k * 2.8 + 2.12); if (dv < -0.2 || !burnt(c, k)) return false; return Math.abs(u - (c + 0.5) * cw) < ww * 0.5 * (1 + dv * 0.7) * (0.7 + 0.6 * vnoise(u * 3, v * 3, fs)) }
        const sootBelow = (u: number, v: number) => { const k = Math.floor(v / 2.8) - 1; return k >= 0 && burnt(Math.floor(u / cw), k) && v - (k * 2.8 + 2.12) < 2.2 && Math.abs(u - (Math.floor(u / cw) + 0.5) * cw) < ww * 0.5 * (1 + (v - (k * 2.8 + 2.12)) * 0.7) }
        // phones thicken the near facades with jittered copies (their own generator: the layout stays the same)
        cl.dup = near ? PR.facade : 1
        cl.quad(f.o, sc(f.u, f.w), [0, H, 0], dens, (s, t) => {
          const u = s * f.w, v = t * H, x = f.o[0] + f.u[0] * u, z = f.o[2] + f.u[2] * u
          let c = concrete(f.n, x, v, z)
          if (!near) return c
          // peeling render: the exposed layer underneath
          if (vnoise(u * 0.55 + fs, v * 0.55, 6) > 0.72 - 0.12 * Db) c = [PLASTER[0] * (0.5 + lam(f.n)), PLASTER[1] * (0.5 + lam(f.n)), PLASTER[2] * (0.5 + lam(f.n))]
          // water streaks under every sill and down from the roof, uneven in length
          const vk = v % 2.8, wuc = (Math.floor(u / cw) + 0.5) * cw
          if (Math.abs(u - wuc) < ww * 0.5 * (0.4 + 0.7 * vnoise(u * 4, fs, 2)) && vk < 0.775 && vk > 0.775 - 2.4 * Db * vnoise(u * 2 + fs, Math.floor(v / 2.8), 5)) c = sc(c, 0.4) as RGB
          if (vnoise(u * 1.3 + fs, 0.5, 8) > 0.6 && v > H * (1 - 0.8 * Db * vnoise(u * 0.7 + fs, 1, 9))) c = sc(c, 0.45) as RGB
          if (soot(u, v) || sootBelow(u, v)) c = sc(c, 0.12) as RGB
          // the wall behind a balcony is a recess: deep shadow, darkest right under the slab above
          const bc = Math.floor(u / cw)
          if (f.front && v > 2.8 && (bc === 1 || bc === cols - 2 || (cols > 8 && bc === 4))) c = sc(c, vk > 2.2 ? 0.18 : 0.42) as RGB
          // moss along the foot and on ledges, lichen spots
          if (v < (0.6 + 2.2 * vnoise(u * 0.4 + fs, 0, 3)) * Db || (vk > 2.6 && vnoise(u * 1.1 + fs, v, 14) > 0.6)) c = [0.05 + c[0] * 0.3, 0.11 + c[1] * 0.4, 0.04 + c[2] * 0.2]
          else if (vnoise(u * 5 + fs, v * 5, 4) > 0.8) c = [0.16, 0.16, 0.08]
          return c
        }, (s, t) => {
          const u = s * f.w, v = t * H
          if (!near) return true
          // panel joints: a 6 cm gap every panel
          if (Math.abs(u / cw - Math.round(u / cw)) * cw < 0.03 || Math.abs(v / 2.8 - Math.round(v / 2.8)) * 2.8 < 0.03) return false
          if (winOf(u, v) || stairOf(u, v) || brokenOf(u, v)) return false
          // cracks running through the panels
          if (Math.abs(vnoise(u * 0.9 + fs, v * 0.9, 7) - 0.5) < 0.006 + 0.01 * Db) return false
          // crumbling corners and the roof edge: bites out of the edges
          const e = Math.min(u, f.w - u, H - v)
          if (e < 1.4 && vnoise(u * 1.8 + fs, v * 1.8, 12) > 0.86 - 0.3 * Db * (1 - e / 1.4)) return false
          if (soot(u, v) && rand() < 0.5) return false
          if (vnoise(u * 0.55 + fs, v * 0.55, 6) > 0.72 - 0.12 * Db && rand() < 0.3) return false
          return true
        }, 0.03, f.n)
        cl.dup = 1
        // roof edge and parapet
        // the parapet; on some blocks the roof sags in the middle
        const sag = sagB * (0.6 + 0.4 * rand())
        cl.quad(at(f, 0, H, 0), sc(f.u, f.w), [0, 0.6, 0], dens * 0.8, (s, t) => concrete(f.n, 0, H, 0), (s, t) => !(near && vnoise(s * f.w * 1.5 + fs, H, 13) > 0.8 - 0.2 * Db))
        if (sag > 0) for (let i = 0; i < f.w * dens * 1.2 * cl.k; i++) { const u = rand() * f.w, y = H + 0.6 - sag * Math.sin((u / f.w) * Math.PI) * (0.8 + 0.4 * vnoise(u, fs, 2)); cl.pt(at(f, u, y + (rand() - 0.5) * 0.08, -0.1 - rand() * 0.3), concrete(Y, 0, H, 0)) }
        else cl.rod(at(f, 0, H + 0.6, 0), at(f, f.w, H + 0.6, 0), 30, concrete(Y, 0, H, 0))
        if (!near) continue
        // joints as faint recessed lines
        for (let c = 1; c < cols; c++) cl.rod(at(f, c * cw, 0, -0.04), at(f, c * cw, H, -0.04), 14, sc(concrete(f.n, 0, 5, 0), 0.5), 0.01)
        for (let k = 1; k <= floors; k++) cl.rod(at(f, 0, k * 2.8, -0.04), at(f, f.w, k * 2.8, -0.04), 14, sc(concrete(f.n, 0, 5, 0), 0.5), 0.01)
        // windows: frames, mullions, reveals, sills, glass (some broken)
        if (dens > 20) for (let k = 0; k < floors; k++) for (let c = 0; c < cols; c++) {
          if (c === stair) continue
          if (holes.some((b) => b.c === c && b.k === k)) continue
          const uc = (c + 0.5) * cw, vc = k * 2.8 + 1.45, w = Math.min(1.5, cw * 0.55), h = 1.35
          const win: Win = { face: f, at: (u, v, d) => at(f, u, v, d), uc, vc, w, h }
          wins.push(win)
          const fr: RGB = sc(concrete(f.n, 0, 6, 0), 1.25) as RGB, d0 = -0.06
          const q = (a: number, b: number, d = d0) => at(f, uc + (a * w) / 2, vc + (b * h) / 2, d)
          cl.rod(q(-1, -1), q(1, -1), 34, fr); cl.rod(q(1, -1), q(1, 1), 34, fr); cl.rod(q(1, 1), q(-1, 1), 34, fr); cl.rod(q(-1, 1), q(-1, -1), 34, fr)
          cl.rod(q(0, -1), q(0, 1), 28, fr); cl.rod(q(-1, 0.3), q(1, 0.3), 26, fr)
          for (const [a, b] of [[-1, -1], [1, -1]] as [number, number][]) cl.rod(q(a, b, 0), q(a, b, -0.22), 25, sc(fr, 0.6) as RGB)
          cl.quad(q(-1.15, -1, 0.12), sc(f.u, w * 1.15), sc(f.n, -0.18), 140, () => sc(fr, 1.2) as RGB)
          const shattered = rand() < 0.42, seed = rand() * 9
          cl.quad(q(-1, -1, -0.2), sc(f.u, w), [0, h, 0], 28, () => GLASS, (s, t) => !shattered || (t < 0.25 + 0.5 * Math.abs(Math.sin(s * 7 + seed)) * (1 - t) && s < 0.9))
          // AC box under some windows, a drip line below
          if (f.front && k > 0 && rand() < 0.07) { const b = at(f, uc + 0.35, vc - 1.05, 0.22); cl.box(b, f.u, f.n, 0.8, 0.5, 0.36, 160, METAL); cl.rod(at(f, uc + 0.6, vc - 1.3, 0.1), at(f, uc + 0.6, vc - 2.6, 0.1), 30, RUST, 0.01) }
          // balconies on chosen columns of the front, with railings and clutter
          if (f.front && k > 0 && (c === 1 || c === cols - 2 || (cols > 8 && c === 4))) {
            const y0 = k * 2.8 + 0.05, a0 = uc - cw * 0.47, dB = 1.15, slab = sc(concrete(Y, 0, y0, 0), 1.1) as RGB
            const fate = rand()
            if (fate < 0.12 * Db) { // gone: only rebar stubs where the slab was
              for (let j = 0; j < 7; j++) { const b0 = at(f, a0 + rand() * cw * 0.94, y0, 0); cl.rod(b0, add(add(b0, f.n, 0.3 + rand() * 0.5), Y, -0.25 * rand()), 90, RUST, 0.01) }
              continue
            }
            if (fate < 0.32 * Db) { // collapsed: the slab hangs from the facade, the railing dangles below it
              const th = 0.6 + rand() * 0.7, dn: V3 = add(sc(f.n, Math.cos(th) * dB), [0, -Math.sin(th) * dB, 0], 1)
              cl.quad(at(f, a0, y0, 0), sc(f.u, cw * 0.94), dn, 50, () => sc(slab, 0.28) as RGB, (s2, t2) => vnoise(s2 * 6 + fs, t2 * 4, 3) < 0.78)
              const tip = add(at(f, a0, y0, 0), dn, 1)
              cl.quad(tip, sc(f.u, cw * 0.94), [0, -1.0, 0], 45, () => sc(METAL, 0.35) as RGB, (s2) => (s2 * cw * 9) % 1 < 0.45)
              for (let j = 0; j < 160 * cl.k; j++) { const a = rand() * TAU, r = Math.pow(rand(), 0.5) * 1.6, b0 = at(f, uc, 0, 1.6); cl.pt([b0[0] + Math.cos(a) * r, Math.max(0.02, 0.3 * rand() * (1 - r / 1.6)), b0[2] + Math.sin(a) * r], slab) }
              continue
            }
            // at night: only the top lip catches a faint cool moon rim; the edge facing the camera, the underside and the
            // railing are in shadow (and sampled sparsely, so the edges do not pile up points)
            if (near) balcSpots.push({ c: at(f, uc, y0 + 0.02, 0), u: f.u, n: f.n, hw: 1, hh: 1, kind: 1 })
            cl.quad(at(f, a0, y0, 0), sc(f.u, cw * 0.94), sc(f.n, dB), 45, () => [slab[0] * 0.32, slab[1] * 0.34, slab[2] * 0.4])
            cl.quad(at(f, a0, y0 - 0.15, dB), sc(f.u, cw * 0.94), [0, 0.15, 0], 45, () => sc(slab, 0.16) as RGB)
            // railing: corrugated panel (vertical ribs), top rail, side bars
            cl.quad(at(f, a0, y0, dB), sc(f.u, cw * 0.94), [0, 1.0, 0], 50, () => sc(METAL, 0.32) as RGB, (s) => (s * cw * 0.94 * 9) % 1 < 0.45)
            cl.rod(at(f, a0, y0 + 1.02, dB), at(f, a0 + cw * 0.94, y0 + 1.02, dB), 22, [0.07, 0.075, 0.09])
            for (const e of [a0, a0 + cw * 0.94]) { cl.rod(at(f, e, y0 + 1.02, 0), at(f, e, y0 + 1.02, dB), 16, sc(METAL, 0.35) as RGB); cl.rod(at(f, e, y0, dB), at(f, e, y0 + 1.02, dB), 14, sc(RUST, 0.5) as RGB) }
            const r = rand()
            if (r < 0.3) cl.box(at(f, a0 + 0.5, y0 + 0.25, 0.6), f.u, f.n, 0.55, 0.5, 0.45, 110, sc(PLASTER, 0.35) as RGB)
            else if (r < 0.55) { const s0 = at(f, a0 + 0.3, y0 + 1.55, 0.2), s1 = at(f, a0 + cw * 0.9, y0 + 1.55, 0.2); cl.rod(s0, s1, 40, METAL, 0.005); for (let j = 0; j < 3; j++) { const u0 = 0.25 + j * 0.25; cl.quad(add(add(s0, sc(f.u, cw * 0.6 * u0), 1), [0, -0.55, 0], 1), sc(f.u, 0.35), [0, 0.55, 0], 90, () => [0.07, 0.07, 0.08]) } }
            else if (r < 0.75) { for (let j = 0; j < 3; j++) { const pp = at(f, a0 + 0.4 + j * 0.45, y0 + 0.05, 0.9); cl.circle([pp[0], pp[1] + 0.15, pp[2]], f.u, f.n, 0.14, 120, [0.12, 0.08, 0.06], 0.03); tuft([pp[0], pp[1] + 0.3, pp[2]], 0.4) } }
            else { const pp = at(f, a0 + cw * 0.5, y0, 0.6); for (const [a, b] of [[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2]]) cl.rod(add(add(pp, f.u, a), f.n, b), add(add(add(pp, f.u, a), f.n, b), Y, 0.45), 40, METAL); cl.quad(add(add(add(pp, f.u, -0.22), f.n, -0.22), Y, 0.45), sc(f.u, 0.44), sc(f.n, 0.44), 200, () => METAL) }
            if (rand() < 0.18) flora.birch(at(f, a0 + 0.3 + rand() * cw * 0.7, y0 + 0.02, 0.5 + rand() * 0.4), 1.0 + rand() * 1.2)
            else if (rand() < 0.3) flora.grass(at(f, a0 + rand() * cw * 0.9, y0 + 0.02, 0.4 + rand() * 0.6), 0.4)
          }
        }
        // stairwell: a vertical strip of glass blocks
        if (stair >= 0) {
          const uc = (stair + 0.5) * cw
          for (let v = 3.0; v < H - 0.3; v += 0.33) for (let u = -0.5; u < 0.5; u += 0.33) { const a = at(f, uc + u, v, -0.05); cl.rod(a, add(a, f.u, 0.3), 26, [0.05, 0.065, 0.065], 0.005); cl.rod(a, add(a, Y, 0.3), 26, [0.05, 0.065, 0.065], 0.005) }
          // entrance: canopy slab on two posts, steps, a door frame
          cl.quad(at(f, uc - 1.6, 2.6, 0), sc(f.u, 3.2), sc(f.n, 1.8), 160, () => sc(concrete(Y, 0, 3, 0), 1.2) as RGB)
          cl.quad(at(f, uc - 1.6, 2.45, 1.8), sc(f.u, 3.2), [0, 0.15, 0], 200, () => concrete(f.n, 0, 3, 0))
          for (const s of [-1.5, 1.5]) cl.rod(at(f, uc + s, 0, 1.7), at(f, uc + s, 2.45, 1.7), 50, METAL, 0.06)
          for (let j = 0; j < 3; j++) cl.quad(at(f, uc - 1.2, 0.15 * (j + 1), 1.2 - j * 0.35), sc(f.u, 2.4), sc(f.n, 0.35), 150, () => concrete(Y, 0, 0.2, 0))
          for (const s of [-0.7, 0.7]) cl.rod(at(f, uc + s, 0.45, -0.05), at(f, uc + s, 2.4, -0.05), 50, METAL)
          cl.rod(at(f, uc - 0.7, 2.4, -0.05), at(f, uc + 0.7, 2.4, -0.05), 50, METAL)
        }
        // drainpipes at both ends with brackets; one pipe broken off
        for (const u of [0.35, f.w - 0.35]) {
          const gap = rand() < 0.3 ? 2.8 * Math.floor(1 + rand() * (floors - 1)) : -10
          cl.rod(at(f, u, 0.3, 0.12), at(f, u, Math.min(H, gap > 0 ? gap : H), 0.12), 22, METAL, 0.1)
          if (gap > 0) cl.rod(at(f, u, gap + 1.2, 0.12), at(f, u, H, 0.12), 22, METAL, 0.1)
          for (let v = 1.4; v < H; v += 2.8) cl.rod(at(f, u, v, 0), at(f, u, v, 0.14), 40, RUST)
        }
        // the broken panel: rebar poking out of the hole, the panel fallen at the foot with rubble
        if (broken) {
          const u0 = broken.c * cw, v0 = broken.k * 2.8
          for (let j = 0; j < 10; j++) {
            const side = j % 4, t = rand(), base = side === 0 ? at(f, u0 + t * cw, v0, -0.05) : side === 1 ? at(f, u0 + t * cw, v0 + 2.8, -0.05) : side === 2 ? at(f, u0, v0 + t * 2.8, -0.05) : at(f, u0 + cw, v0 + t * 2.8, -0.05)
            const dir: V3 = side === 0 ? [0, 1, 0] : side === 1 ? [0, -1, 0] : side === 2 ? f.u : sc(f.u, -1)
            const l = 0.3 + rand() * 0.6, mid = add(add(base, dir, l * 0.6), f.n, 0.1 + rand() * 0.2), tip = add(add(mid, dir, l * 0.4), Y, -0.2 * rand())
            cl.rod(base, mid, 90, RUST, 0.01); cl.rod(mid, tip, 90, RUST, 0.01)
          }
          const fallU = u0 + cw / 2, foot = at(f, fallU, 0, 2.2 + rand() * 1.5), tilt = 0.25 + rand() * 0.3
          cl.quad(add(add(foot, f.u, -cw / 2), f.n, -1.2), sc(f.u, cw), add(sc(f.n, 2.6), [0, 2.6 * Math.sin(tilt), 0], 1), 80, () => concrete(Y, 0, 1, 0))
          for (let j = 0; j < 260 * cl.k; j++) { const r = Math.pow(rand(), 0.6) * 2.2, a = rand() * TAU; cl.pt([foot[0] + Math.cos(a) * r, Math.max(0.02, (1 - r / 2.2) * 0.5 * rand()), foot[2] + Math.sin(a) * r], sc(PLASTER, 0.7) as RGB) }
        }
        yield flush()
      }
      if (!near) return
      // roof: machine room on towers, antennas, vent stacks, sometimes letters on a lattice frame
      const top: V3 = [cx, H + 0.6, cz]
      if (W < 16) cl.box(add(top, Y, 1.4), X, Z, 4, 2.8, 4, 70, concrete(MOON, 0, H, 0))
      for (let a = 0; a < 3 + Math.floor(rand() * 5); a++) {
        const p = add(add(top, X, (rand() - 0.5) * (W - 3)), Z, (rand() - 0.5) * (D - 3)), h = 2 + rand() * 3
        cl.rod(p, add(p, Y, h), 50, METAL, 0.02)
        for (let b = 0; b < 3 + Math.floor(rand() * 3); b++) { const y = h * (0.55 + b * 0.12), l = 0.9 - b * 0.12, dir: V3 = [Math.cos(a + 1), 0, Math.sin(a + 1)]; cl.rod(add(add(p, Y, y), dir, -l / 2), add(add(p, Y, y), dir, l / 2), 60, METAL, 0.01) }
      }
      for (let v = 0; v < 2; v++) { const p = add(add(top, X, (rand() - 0.5) * (W - 4)), Z, (rand() - 0.5) * (D - 4)); cl.circle(add(p, Y, 0.6), X, Z, 0.25, 90, METAL, 0.04); cl.circle(add(p, Y, 0.05), X, Z, 0.25, 60, METAL, 0.04) }
      if (word) {
        const { m, boxes } = letterMask(word)
        // world size: letters about 2.4 m tall, the whole sign fitted to the roof
        let px = 2.6 / FPX
        if (m.w * px > W - 1.6) px = (W - 1.6) / m.w
        const lw = m.w * px, lh = m.h * px, base = add(add(top, Z, -D / 2 + 0.8), Y, 0.2), o = add(base, X, -lw / 2)
        // lattice frame behind the letters
        for (let x = 0; x <= lw; x += 1.0) { cl.rod(add(add(o, X, x), Z, 0.4), add(add(add(o, X, x), Z, 0.4), Y, lh * 0.85), 40, RUST); if (x + 1 <= lw) cl.rod(add(add(o, X, x), Z, 0.4), add(add(add(o, X, x + 1), Z, 0.4), Y, lh * 0.8), 30, RUST) }
        cl.rod(add(o, Z, 0.4), add(add(o, X, lw), Z, 0.4), 40, RUST); cl.rod(add(add(o, Y, lh * 0.8), Z, 0.4), add(add(add(o, X, lw), Y, lh * 0.8), Z, 0.4), 40, RUST)
        // decay per letter: most stand, some are gone (bolts left), one may lie fallen on the roof, some hang askew
        const fate = boxes.map((_, i) => { if (word[i] === ' ' ) return 0; const r = rand(); return r < 0.1 ? 1 : r < 0.16 ? 2 : r < 0.3 ? 3 : 0 })
        if (!fate.includes(2) && word.length > 6) { const i = 1 + Math.floor(rand() * (word.length - 2)); if (word[i] !== ' ') fate[i] = 2 }
        const tilt = boxes.map(() => (rand() < 0.5 ? -1 : 1) * (0.25 + rand() * 0.4))
        const N = Math.round(word.length * 1600 * cl.k)
        for (let i = 0; i < N; i++) {
          const sx = rand() * m.w, sy = rand() * m.h
          if (maskAt(m, sx, sy) < 0.5) continue
          const li = boxes.findIndex(([a0, a1]) => sx >= a0 && sx < a1)
          if (li < 0) continue
          const f2 = fate[li], u = sx * px, v = (m.h - sy) * px
          let p = add(add(o, X, u), Y, v)
          if (f2 === 1) continue
          if (f2 === 2) p = add(add(add(o, X, u), Z, -v * 0.95), Y, 0.05 + v * 0.06)
          if (f2 === 3) { // hanging from its top corner: rotate about it in the sign plane
            const pu = boxes[li][tilt[li] > 0 ? 0 : 1] * px, pv = lh * 0.78, a = tilt[li], du = u - pu, dv = v - pv
            p = add(add(o, X, pu + du * Math.cos(a) - dv * Math.sin(a)), Y, pv + du * Math.sin(a) + dv * Math.cos(a))
          }
          pcl.pt(p, PR.near ? [0.55, 0.47, 0.4] : [0.3, 0.26, 0.22])
        }
        for (let li = 0; li < boxes.length; li++) if (fate[li] === 1) for (const fy of [0.15, 0.7]) cl.box(add(add(add(o, X, (boxes[li][0] + boxes[li][1]) / 2 * px), Y, lh * fy), Z, 0.35), X, Z, 0.12, 0.12, 0.12, 900, RUST)
        const sc0 = add(add(o, X, lw / 2), Y, lh * 0.45)
        signCams.push({ pos: add(add(sc0, Z, -Math.max(11, lw * 0.95)), Y, -1.5), at: sc0 })
      }
      for (let k = 0; k < (rand() < 0.55 ? 1 + rand() * 4 : 0); k++) flora.birch(add(add(top, X, (rand() - 0.5) * W * 0.8), Z, (rand() - 0.5) * D * 0.6), 1.2 + rand() * 2.5)
      if (rand() < 0.5) flora.moss(add(add(top, X, (rand() - 0.5) * W * 0.6), Z, (rand() - 0.5) * D * 0.5), 0.4)
    }
    // the estate
    let wi = 0
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + (rand() - 0.5) * 0.08, tower = i % 2 === 1
      yield* block(Math.cos(a) * (tower ? 53 : 56), Math.sin(a) * (tower ? 53 : 56), a, tower ? 14 : 22, tower ? 14 : 11, tower ? 13 + Math.floor(rand() * 4) : 5 + Math.floor(rand() * 5), true, i % 3 === 0 ? WORDS[wi++ % WORDS.length] : undefined)
    }
    for (let i = 0; i < 16; i++) { const a = ((i + 0.5) / 16) * TAU, Rb = 98 + rand() * 18; yield* block(Math.cos(a) * Rb, Math.sin(a) * Rb, a, 26 + rand() * 14, 12, 8 + Math.floor(rand() * 8), false) }
    // ---- ground: scan rings around stations along the ring street, scan shadows behind the near blocks
    const stations: V3[] = Array.from({ length: 36 }, (_, i) => [Math.cos((i / 36) * TAU) * RING, 1.5, Math.sin((i / 36) * TAU) * RING])
    const nearB = blocks.filter((b) => b.near)
    const shadowed = (x: number, z: number, s: V3) => nearB.some((b) => {
      // segment station -> point against the block's footprint (in block coordinates)
      const toL = (px: number, pz: number) => [(px - b.C[0]) * b.X[0] + (pz - b.C[2]) * b.X[2], (px - b.C[0]) * b.Z[0] + (pz - b.C[2]) * b.Z[2]]
      const [ax, az] = toL(s[0], s[2]), [bx, bz] = toL(x, z)
      let t0 = 0, t1 = 1
      for (const [p, d, lim] of [[ax, bx - ax, b.W / 2], [az, bz - az, b.D / 2]] as [number, number, number][]) {
        if (Math.abs(d) < 1e-6) { if (Math.abs(p) > lim) return false; continue }
        let ta = (-lim - p) / d, tb = (lim - p) / d; if (ta > tb) [ta, tb] = [tb, ta]
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) return false
      }
      return t1 < 0.999
    })
    const asphalt = (R: number) => R > ROAD_IN && R < ROAD_OUT
    const cracks: V3[][] = []
    // cracks wander and branch over the asphalt and the pavements; a grid hash keeps the lookups cheap
    const crackHash = new Set<string>()
    for (let i = 0; i < 70 + 90 * DB; i++) {
      const a = rand() * TAU, R = ROAD_IN - 2 + rand() * 13.5
      let p: V3 = [Math.cos(a) * R, 0.01, Math.sin(a) * R], dir = rand() * TAU
      const line: V3[] = [p]
      for (let k = 0; k < 10 + rand() * 14; k++) {
        dir += (rand() - 0.5) * 1.2
        p = [p[0] + Math.cos(dir) * 0.45, 0.01, p[2] + Math.sin(dir) * 0.45]; line.push(p)
        crackHash.add(Math.round(p[0] / 0.25) + ',' + Math.round(p[2] / 0.25))
        if (rand() < 0.12) { let q = p, d2 = dir + (rand() < 0.5 ? 1 : -1) * (0.6 + rand() * 0.6); for (let j = 0; j < 4; j++) { q = [q[0] + Math.cos(d2) * 0.4, 0.01, q[2] + Math.sin(d2) * 0.4]; crackHash.add(Math.round(q[0] / 0.25) + ',' + Math.round(q[2] / 0.25)); line.push(q) } }
      }
      cracks.push(line)
    }
    const nearCrack = (x: number, z: number) => crackHash.has(Math.round(x / 0.25) + ',' + Math.round(z / 0.25))
    // potholes full of rainwater
    const holesG = Array.from({ length: Math.round(8 + 12 * DB) }, () => { const a = rand() * TAU, R = ROAD_IN + 1 + rand() * 8; return { x: Math.cos(a) * R, z: Math.sin(a) * R, rx: 0.5 + rand() * 1.3, rz: 0.4 + rand() * 0.9 } })
    const inHole = (x: number, z: number) => holesG.some((h) => ((x - h.x) / h.rx) ** 2 + ((z - h.z) / h.rz) ** 2 < 1)
    // mature trees in the road and on the pavements: their root plates lift and crack the slabs around them
    const matureT: V3[] = Array.from({ length: Math.round(4 + 4 * P.plants) }, () => { const a = rand() * TAU, R = ROAD_IN + 1 + rand() * 12; return [Math.cos(a) * R, 0, Math.sin(a) * R] as V3 })
    for (const t of matureT) for (let k = 0; k < 9; k++) { const a = rand() * TAU; let p: V3 = [...t]; for (let j = 0; j < 6; j++) { p = [p[0] + Math.cos(a + (rand() - 0.5)) * 0.5, 0, p[2] + Math.sin(a + (rand() - 0.5)) * 0.5]; crackHash.add(Math.round(p[0] / 0.25) + ',' + Math.round(p[2] / 0.25)) } }
    const heave = (x: number, z: number) => {
      let h = asphalt(Math.hypot(x, z)) ? Math.max(0, vnoise(x * 0.35, z * 0.35, 5) - 0.62) * 0.7 * DB : 0
      for (const t of matureT) { const d = Math.hypot(x - t[0], z - t[2]); if (d < 3.5) h = Math.max(h, (1 - d / 3.5) * 0.45 * (0.7 + 0.6 * vnoise(x * 3, z * 3, 9))) }
      return h
    }
    for (const h of holesG) {
      for (let i = 0; i < h.rx * h.rz * 260 * cl.k; i++) { const a = rand() * TAU, r = Math.sqrt(rand()); cl.pt([h.x + Math.cos(a) * r * h.rx * 0.92, -0.06, h.z + Math.sin(a) * r * h.rz * 0.92], rand() < 0.15 ? [0.12, 0.15, 0.2] : [0.03, 0.045, 0.06]) }
      for (let i = 0; i < (h.rx + h.rz) * 90 * cl.k; i++) { const a = rand() * TAU; if (vnoise(a * 2, h.x, 3) > 0.7) continue; cl.pt([h.x + Math.cos(a) * h.rx * (1 + rand() * 0.15), 0.03 + rand() * 0.05, h.z + Math.sin(a) * h.rz * (1 + rand() * 0.15)], [0.1, 0.1, 0.1]) }
    }
    // kerbs: a 15 cm step on both edges of the road, broken into chunks, some knocked out of line
    for (const R of [ROAD_IN, ROAD_OUT]) {
      const n = Math.round(TAU * R / 0.5)
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * TAU, nz = vnoise(i * 0.7, R, 4)
        if (nz > 0.78 - 0.1 * DB) { if (rand() < 0.5) tuft([Math.cos(a0) * R, 0, Math.sin(a0) * R], 0.3 + rand() * 0.4); continue }
        const off = nz > 0.68 ? (rand() - 0.5) * 0.4 : 0, tilt = nz > 0.68 ? (rand() - 0.5) * 0.3 : 0
        for (let j = 0; j < 35 * cl.k; j++) { const a = a0 + rand() * (TAU / n) * 0.95, y = rand() * 0.16, r = R + off + (rand() < 0.5 ? 0 : 0.15) + tilt * y; pcl.pt([Math.cos(a) * r, y, Math.sin(a) * r], [0.09, 0.09, 0.085]) }
      }
    }
    const groundCol = (x: number, z: number, ringK: number): RGB => {
      const R = Math.hypot(x, z), k = 0.09 * ringK
      if (asphalt(R)) { const mark = Math.abs(R - RING) < 0.08 && Math.floor(Math.atan2(z, x) * RING / 3) % 2 === 0; return mark ? [0.32, 0.3, 0.24] : [k * 0.9, k * 0.9, k * 0.95] }
      if (R > ROAD_OUT && R < ROAD_OUT + 3.5 || R < ROAD_IN && R > ROAD_IN - 2.5) return [k * 1.2, k * 1.15, k * 1.05]
      return [k * 0.75, k * 1.1, k * 0.7]
    }
    for (const s of stations) for (let ring = 1; ring < 24; ring++) {
      if (ring === 1) yield flush()
      const r = 0.4 * Math.pow(ring, 1.18), n = Math.round(r * 9 * cl.k)
      for (let i = 0; i < n; i++) {
        const a = rand() * TAU, x = s[0] + Math.cos(a) * r + (rand() - 0.5) * 0.05, z = s[2] + Math.sin(a) * r + (rand() - 0.5) * 0.05
        if (nearCrack(x, z) || inHole(x, z)) continue
        if (r > 3 && shadowed(x, z, s) && rand() < 0.93) continue
        cl.pt([x, 0.02 + heave(x, z), z], groundCol(x, z, 1.05 - ring * 0.025))
      }
    }
    for (let i = 0; i < 30000 * cl.k; i++) { if (i % 6000 === 0) yield flush(); const a = rand() * TAU, R = Math.sqrt(rand()) * 90, x = Math.cos(a) * R, z = Math.sin(a) * R; if (nearCrack(x, z) || inHole(x, z)) continue; cl.pt([x, 0.02 + heave(x, z), z], groundCol(x, z, 0.6)) }
    // plants breaking through the asphalt: grass along the cracks, saplings here and there
    const sapling = (x: number, z: number, h: number, g = -1) => {
      const tn: Node[] = [{ p: [x, 0, z], parent: -1, d: 0, kids: 0 }]
      for (let y = 0.3; y < h * 0.4; y += 0.3) tn.push({ p: [x + Math.sin(y) * 0.05, y, z], parent: tn.length - 1, d: 0, kids: 0 })
      const ta: V3[] = []
      for (let i = 0; i < 80 + h * 15; i++) { const u = rand() * 2 - 1, v = rand() * 2 - 1, w = rand() * 2 - 1; if (u * u + v * v + w * w < 1) ta.push([x + u * h * 0.35, h * 0.65 + v * h * 0.3, z + w * h * 0.35]) }
      colonize(tn, tn.length - 1, ta, { infl: h * 0.5, kill: h * 0.07, step: h * 0.05, iters: 80, wobble: 0.7, rand })
      const s0 = plants.E.length
      cords(plants, tn, { col: () => [0.5, 0.78, 0.42], emit: () => 0.4, radius: 4, maxK: 4 })
      for (let i = s0 * 2; i < plants.G.length; i++) plants.G[i] = g
    }
    yield flush()
    // ---- urban succession (lines in the plant layer): pioneers in the cracks and joints, ruderal patches, woody
    // colonisers along the kerbs, in damp and sandy spots, climbers, mature trees and thickets at the district's edge
    const pk = P.plants * (small ? 0.55 : 1), owlSpots: V3[] = [], grassSpots: V3[] = []
    const pioneers: [number, (q: V3) => void][] = [[0.2, (q) => flora.moss(q, 0.15 + rand() * 0.2)], [0.08, (q) => flora.lichen(q, 0.1 + rand() * 0.15)], [0.26, (q) => flora.grass(q, 0.15 + rand() * 0.3)], [0.12, (q) => flora.dandelion(q)], [0.1, (q) => flora.plantain(q)], [0.09, (q) => flora.chickweed(q)], [0.09, (q) => flora.knotweed(q)], [0.06, (q) => flora.shepherdsPurse(q)]]
    const pickW = (list: [number, (q: V3) => void][], q: V3) => { let r = rand() * list.reduce((m, [w]) => m + w, 0); for (const [w, f] of list) { r -= w; if (r <= 0) { f(q); return } } }
    for (const l of cracks) for (const q of l) if (rand() < 0.14 * pk) { pickW(pioneers, q); if (rand() < 0.2) grassSpots.push(q) }
    // ruderal patches: on the open pavements and verges in the sun, nettle, burdock and elder in the damp shade at the foot of the blocks
    const sunny: [number, (q: V3) => void][] = [[0.14, (q) => flora.mugwort(q)], [0.1, (q) => flora.wormwood(q)], [0.1, (q) => flora.tansy(q)], [0.12, (q) => flora.goldenrod(q)], [0.12, (q) => flora.fireweed(q)], [0.1, (q) => flora.eveningPrimrose(q)], [0.1, (q) => flora.wildCarrot(q)], [0.08, (q) => flora.mullein(q)], [0.08, (q) => flora.goosefoot(q)]]
    for (let i = 0; i < 30 * pk; i++) { const a = rand() * TAU, R = rand() < 0.5 ? ROAD_OUT + 0.5 + rand() * 4 : ROAD_IN - 6 + rand() * 6, c: V3 = [Math.cos(a) * R, 0, Math.sin(a) * R]; for (let k = 0; k < 2 + rand() * 4; k++) pickW(sunny, [c[0] + (rand() - 0.5) * 2.5, 0, c[2] + (rand() - 0.5) * 2.5]); grassSpots.push(c) }
    for (const f of faces.filter((f) => f.near && f.front)) for (let k = 0; k < 2 * pk; k++) { const q = at(f, rand() * f.w, 0, 1.2 + rand() * 1.5); const r = rand(); if (r < 0.45) flora.nettle(q, 4); else if (r < 0.7) flora.burdock(q); else flora.elder(q, 2 + rand() * 2) }
    // birch clusters along the kerbs (the most typical coloniser), willow and aspen in the damp holes, pine on sand
    for (let i = 0; i < 12 * pk; i++) { const a = rand() * TAU, R = rand() < 0.5 ? ROAD_OUT + 0.4 : ROAD_IN - 0.4; for (let k = 0; k < 2 + rand() * 4; k++) { const b = a + (rand() - 0.5) * 0.05; flora.birch([Math.cos(b) * (R + (rand() - 0.5) * 0.6), 0, Math.sin(b) * (R + (rand() - 0.5) * 0.6)], 1.5 + rand() * 4) } }
    for (const h of holesG) if (rand() < 0.35 * pk) (rand() < 0.6 ? flora.willow([h.x + h.rx + 0.5, 0, h.z], 2 + rand() * 2) : flora.aspen([h.x - h.rx - 0.5, 0, h.z], 3 + rand() * 3))
    for (let i = 0; i < 5 * pk; i++) { const a = rand() * TAU, R = 14 + rand() * 12, x = Math.cos(a) * R, z = Math.sin(a) * R; if (Math.hypot(x + 4, z - 3) > 10 && Math.hypot(x - 13, z + 9) > 10) flora.pine([x, 0, z], 3 + rand() * 5) }
    for (let i = 0; i < 12 * pk; i++) { const a = rand() * TAU, R = 5 + rand() * 24, x = Math.cos(a) * R, z = Math.sin(a) * R; if (Math.hypot(x + 4, z - 3) < 10 || Math.hypot(x - 13, z + 9) < 10) continue; const r = rand(); if (r < 0.35) flora.maple([x, 0, z], 2 + rand() * 5); else if (r < 0.6) flora.locust([x, 0, z], 2 + rand() * 4); else flora.birch([x, 0, z], 4 + rand() * 7); owlSpots.push([x, 6, z]) }
    for (const t of matureT) { flora.mature(t, 8 + rand() * 7); owlSpots.push([t[0], 9, t[2]]) }
    // thickets merging into a young forest at the district's edges, between and behind the blocks
    const inFoot = (x: number, z: number) => blocks.some((b) => { const lx = (x - b.C[0]) * b.X[0] + (z - b.C[2]) * b.X[2], lz = (x - b.C[0]) * b.Z[0] + (z - b.C[2]) * b.Z[2]; return Math.abs(lx) < b.W / 2 + 1 && Math.abs(lz) < b.D / 2 + 1 })
    for (let i = 0; i < 45 * pk; i++) { if (i % 6 === 0) yield flush(); const a = rand() * TAU, R = 63 + rand() * 30, x = Math.cos(a) * R, z = Math.sin(a) * R; if (inFoot(x, z)) continue; const r = rand(), h = 3 + rand() * 6; if (r < 0.45) flora.birch([x, 0, z], h); else if (r < 0.65) flora.aspen([x, 0, z], h); else if (r < 0.8) flora.maple([x, 0, z], h * 0.8); else if (r < 0.9) flora.locust([x, 0, z], h * 0.7); else flora.elder([x, 0, z], 2.5); if (rand() < 0.3) owlSpots.push([x, h * 0.8, z]) }
    // Virginia creeper climbing some facades
    for (const f of faces.filter((f) => f.near && rand() < 0.22)) flora.creeper(at(f, f.w * (0.2 + rand() * 0.6), 0, 0), f.u, f.n, 4 + rand() * 9, 5)
    yield flush()
    // ---- street furniture as points
    const lampPos: V3[] = []
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU + 0.1, R = ROAD_OUT + 1.6, c = Math.cos(a), s = Math.sin(a), lean = (rand() - 0.5) * 0.35
      if (rand() < 0.22 * DB) { // toppled: the pole lies across the pavement, the head broken off beside it
        const d = rand() * TAU, base: V3 = [c * R, 0, s * R], end: V3 = [c * R + Math.cos(d) * 6.6, 0.12, s * R + Math.sin(d) * 6.6]
        cl.rod([base[0], 0.1, base[2]], end, 60, METAL, 0.14); cl.rod(base, [c * R, 0.6, s * R], 60, METAL, 0.3)
        cl.box([end[0] + 0.8, 0.12, end[2] + 0.5], [Math.cos(d + 1), 0, Math.sin(d + 1)], [-Math.sin(d + 1), 0, Math.cos(d + 1)], 0.35, 0.18, 0.7, 500, RUST)
        tuft([c * R, 0, s * R], 0.6)
        continue
      }
      const base: V3 = [c * R, 0, s * R], top: V3 = [c * R + lean, 7, s * R]
      cl.rod(base, top, 60, METAL, 0.12); cl.rod(base, [c * R, 0.6, s * R], 60, METAL, 0.3)
      if (rand() < 0.3 * P.plants) flora.hop(base, 3 + rand() * 3.5)
      const head: V3 = [c * (R - 2) + lean, 7.25, s * (R - 2)]
      cl.rod(top, [c * (R - 1) + lean, 7.35, s * (R - 1)], 60, METAL, 0.05); cl.rod([c * (R - 1) + lean, 7.35, s * (R - 1)], head, 60, METAL, 0.05)
      cl.box([head[0], 7.15, head[2]], [-s, 0, c], [c, 0, s], 0.35, 0.18, 0.7, 500, METAL)
      lampPos.push([head[0], 7.0, head[2]])
      if (i % 3 === 0) { // a bench beside every third lamp
        const bc = add([c * (R + 1.2), 0, s * (R + 1.2)], [-s, 0, c], 2.5), T: V3 = [-s, 0, c], N: V3 = [c, 0, s]
        for (let j = 0; j < 4; j++) cl.rod(add(add(bc, T, -0.9), [N[0] * j * 0.12, 0.45, N[2] * j * 0.12], 1), add(add(bc, T, 0.9), [N[0] * j * 0.12, 0.45, N[2] * j * 0.12], 1), 90, [0.2, 0.15, 0.1], 0.02)
        for (let j = 0; j < 3; j++) cl.rod(add(add(bc, T, -0.9), [N[0] * 0.45, 0.6 + j * 0.13, N[2] * 0.45], 1), add(add(bc, T, 0.9), [N[0] * 0.45, 0.6 + j * 0.13, N[2] * 0.45], 1), 90, [0.2, 0.15, 0.1], 0.02)
        for (const t of [-0.8, 0.8]) cl.rod(add(bc, T, t), add(add(bc, T, t), Y, 0.45), 60, METAL)
      }
    }
    // road signs: bent poles, rusted plates with holes
    for (let i = 0; i < 6; i++) {
      const a = rand() * TAU, R = ROAD_OUT + 0.8, c = Math.cos(a), s = Math.sin(a), T: V3 = [-s, 0, c], N: V3 = [c, 0, s]
      const base: V3 = [c * R, 0, s * R], kinkY = 1.2 + rand() * 0.8, lean = (rand() - 0.5) * 0.8
      const mid: V3 = [base[0], kinkY, base[2]], tp: V3 = add(add(mid, T, lean), Y, 1.6)
      pcl.rod(base, mid, 60, METAL, 0.05); pcl.rod(mid, tp, 60, METAL, 0.05)
      const tri = rand() < 0.5, sd = rand() * 9
      for (let j = 0; j < 900 * pcl.k; j++) {
        const u = rand() * 2 - 1, v = rand() * 2 - 1
        if (tri ? v < -0.8 || Math.abs(u) > (1 - (v + 0.8) / 1.8) * 0.9 : u * u + v * v > 1) continue
        const r = vnoise(u * 3 + sd, v * 3, 2)
        if (r > 0.75) continue
        pcl.pt(add(add(add(tp, T, u * 0.4 + lean * 0.1), Y, v * 0.4 + 0.3), N, -0.03), r > 0.55 ? RUST : [0.22, 0.1, 0.08])
      }
    }
    // the bus stop: a concrete shell (a quarter of a cylinder) whose far half has collapsed onto the bench
    {
      const a = 0.42, c = Math.cos(a), s = Math.sin(a), C: V3 = [c * (ROAD_OUT + 2.3), 0, s * (ROAD_OUT + 2.3)], T: V3 = [-s, 0, c], N: V3 = [c, 0, s]
      for (let i = 0; i < 9000 * pcl.k; i++) {
        const t = rand() * Math.PI * 0.55, u = (rand() - 0.5) * 6, r = 2.6
        let y = Math.sin(t) * r + 0.2, nn = Math.cos(t) * r * 0.5
        const col = smoothstep(0.2, 2.2, u)
        if (col > 0 && vnoise(u * 2, t * 3, 5) > 0.82) continue
        y = y * (1 - 0.78 * col) + 0.15 * col * vnoise(u * 3, t, 2); nn = nn + col * 0.6 * Math.sin(t * 2)
        pcl.pt(add(add(add(C, T, u), N, nn), Y, y), sc(concrete(add(N, Y, 0.5), 0, 2, 0), 1.2) as RGB)
      }
      for (let j = 0; j < 500 * pcl.k; j++) { const u = 1 + rand() * 2.5, r = rand() * 1.4; pcl.pt(add(add(add(C, T, u), N, (rand() - 0.5) * 2.4), Y, rand() * 0.4 * (1 - r / 1.4)), sc(PLASTER, 0.8) as RGB) }
      for (let k = 0; k < 6; k++) { const b0 = add(add(C, T, 0.6 + rand() * 0.3), Y, 0.4 + rand() * 1.8); pcl.rod(b0, add(add(b0, T, 0.3 + rand() * 0.5), Y, -0.3 * rand()), 90, RUST, 0.01) }
      for (let j = 0; j < 3; j++) pcl.rod(add(add(C, T, -2.4), [N[0] * (0.1 + j * 0.12), 0.48, N[2] * (0.1 + j * 0.12)], 1), add(add(C, T, 2.4), [N[0] * (0.1 + j * 0.12), 0.48, N[2] * (0.1 + j * 0.12)], 1), 80, [0.2, 0.15, 0.1], 0.02)
      const sp = add(add(C, T, 3.6), N, -0.8)
      pcl.rod(sp, add(sp, Y, 2.6), 60, METAL, 0.05); pcl.quad(add(add(sp, Y, 2.2), T, -0.3), sc(T, 0.6), [0, 0.5, 0], 900, () => [0.25, 0.25, 0.2])
    }
    // kiosks: a box with a window band, a roof overhang and a sign
    for (const [a, R] of [[1.9, ROAD_OUT + 3.2], [3.55, ROAD_IN - 4]] as [number, number][]) {
      const c = Math.cos(a), s = Math.sin(a), C: V3 = [c * R, 1.3, s * R], T: V3 = [-s, 0, c], N: V3 = [c, 0, s]
      pcl.box(C, T, N, 3, 2.6, 2.2, 140, sc(PLASTER, 0.75) as RGB, false)
      pcl.quad(add(add(C, T, -1.4), [N[0] * -1.12, -0.1, N[2] * -1.12], 1), sc(T, 2.8), [0, 0.9, 0], 70, () => GLASS, (u) => (u * 8) % 1 > 0.08)
      pcl.quad(add(add(C, T, -1.8), [N[0] * -1.6, 1.35, N[2] * -1.6], 1), sc(T, 3.6), sc(N, 3.2), 150, () => METAL)
      pcl.box(add(C, Y, 1.7), T, N, 2.4, 0.5, 0.2, 400, [0.22, 0.18, 0.14])
    }
    yield flush()
    // abandoned cars: old saloons and a van, rusting where they stopped (one with a tree through the roof)
    const carSpots: [number, number, number, Parameters<typeof car>[3]][] = [
      [0.25, RING - 1.8, 0.25, { doorOpen: true, flat: [0, 2] }],
      [1.2, RING + 2.4, -0.35, { bonnetOpen: true, missing: 3, flat: [1] }],
      [2.35, RING - 0.5, 0.15, { van: true, flat: [1, 3] }],
      [3.4, RING + 1.6, 0.6, { tree: true, flat: [0, 1, 2] }],
      [4.6, RING - 2.6, -0.2, { flat: [2], doorOpen: true }],
      [5.55, ROAD_OUT + 4.2, 1.45, { van: true, missing: 0 }],
    ]
    const carCams: { pos: V3; at: V3 }[] = []
    for (const [a, R, yaw, o] of carSpots) {
      const c = Math.cos(a), s2 = Math.sin(a), C: V3 = [c * R, 0, s2 * R], heading = Math.atan2(c, -s2) + yaw
      const tp = car(pcl, C, heading, { ...o, seed: a * 10 })
      if (tp) sapling(tp[0], tp[2], 5 + rand() * 2)
      carCams.push({ pos: [C[0] + c * 4.5 + -s2 * 3.5, 2.0, C[2] + s2 * 4.5 + c * 3.5], at: [C[0], 0.8, C[2]] })
    }
    yield flush()
    // ---- the Ferris wheel (own design) as points: trussed double rim, spokes, hub, A-frame legs, gondolas
    const WC: V3 = [-4, 16, 3], WR = 13, wa = 0.7, WX: V3 = [Math.cos(wa), 0, Math.sin(wa)], WZ: V3 = [-Math.sin(wa), 0, Math.cos(wa)]
    const wp = (r: number, t: number, z: number): V3 => add(add([WC[0], WC[1] + Math.sin(t) * r, WC[2]], WX, Math.cos(t) * r), WZ, z)
    const WM: RGB = [0.12, 0.12, 0.13], wheelAttr: V3[] = []
    // the wheel is its own cloud: legs stay (tag 0), the rim turns (tag 1), the cabins swing on their pivots (tag 2)
    const wcl = new Cloud(rand, cl.k); wcl.T = []
    const wtag = (kind: number, piv: V3 = [0, 0, 0], ph = 0) => { wcl.tag = [kind, piv[0], piv[1], piv[2], ph] }
    const wrod = (a: V3, b: V3, d = 40, r = 0.08, attr = false) => { wcl.rod(a, b, d, WM, r); if (attr) for (let k = 0; k < 6; k++) { const t = rand(); wheelAttr.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]) } }
    wtag(1)
    for (const z of [-1.1, 1.1]) { wcl.circle([WC[0] + WZ[0] * z, WC[1], WC[2] + WZ[2] * z], WX, Y, WR, 90, WM, 0.2); wcl.circle([WC[0] + WZ[0] * z, WC[1], WC[2] + WZ[2] * z], WX, Y, WR - 1.2, 60, WM, 0.12) }
    for (let i = 0; i < 48; i++) { const t0 = (i / 48) * TAU, t1 = ((i + 1) / 48) * TAU; for (const z of [-1.1, 1.1]) wrod(wp(WR, t0, z), wp(WR - 1.2, t1, z), 30, 0.05); if (i % 2 === 0) wrod(wp(WR, t0, -1.1), wp(WR, t0, 1.1), 30, 0.05) }
    for (let i = 0; i < 24; i++) { const t = (i / 24) * TAU; for (const z of [-1.1, 1.1]) wrod(wp(0.9, t, z * 0.6), wp(WR - 1.2, t, z), 25, 0.04) }
    for (const z of [-1.3, 1.3]) wcl.circle([WC[0] + WZ[0] * z, WC[1], WC[2] + WZ[2] * z], WX, Y, 0.9, 200, WM, 0.1)
    wtag(0)
    for (const z of [-3.5, 3.5]) for (const s of [-1, 1]) { const foot = add(add([WC[0], 0, WC[2]], WX, s * 7), WZ, z); wrod(foot, wp(0, 0, z * 0.45), 60, 0.35, true); wrod(add(foot, WX, -s * 0.8), wp(0, 0, z * 0.45), 50, 0.15, true) }
    for (let i = 0; i < 16; i++) {
      const t = (i / 16) * TAU + 0.1, hang = wp(WR, t, 0), c: V3 = [hang[0] + (rand() - 0.5) * 0.3, hang[1] - 2.3, hang[2]]
      wtag(2, hang, i * 1.7 + rand())
      wcl.rod(hang, [c[0], c[1] + 1.0, c[2]], 40, WM, 0.04)
      // a cabin: a rounded shell with a window band and a cap
      for (let j = 0; j < 900 * cl.k; j++) {
        const th = rand() * TAU, ph = Math.acos(rand() * 2 - 1), x = Math.sin(ph) * Math.cos(th), yy = Math.cos(ph), z = Math.sin(ph) * Math.sin(th)
        if (yy > -0.1 && yy < 0.45 && rand() < 0.85) continue
        wcl.pt(add(add([c[0], c[1] + yy * 1.0, c[2]], WX, x * 1.0), WZ, z * 0.85), yy > 0.45 ? [0.14, 0.1, 0.08] : [0.1, 0.1, 0.11])
      }
    }
    yield flush()
    // ---- the bumper-car pavilion: a floor plate, posts, a flat roof with a ceiling grid, cars on poles, a fence
    {
      const C: V3 = [14, 0, -10], a = 0.4, T: V3 = [Math.cos(a), 0, Math.sin(a)], N: V3 = [-Math.sin(a), 0, Math.cos(a)]
      pcl.quad(add(add(C, T, -8), N, -5), sc(T, 16), sc(N, 10), 60, (s, t) => (((s * 16) | 0) + ((t * 10) | 0)) % 2 ? [0.12, 0.12, 0.13] : [0.16, 0.15, 0.15])
      for (const u of [-8, -2.7, 2.7, 8]) for (const v of [-5, 5]) pcl.rod(add(add(C, T, u), N, v), add(add(add(C, T, u), N, v), Y, 4.2), 50, METAL, 0.12)
      pcl.quad(add(add(add(C, T, -8.5), N, -5.5), Y, 4.3), sc(T, 17), sc(N, 11), 40, () => sc(METAL, 1.2) as RGB)
      for (let u = -8; u <= 8; u += 1) pcl.rod(add(add(add(C, T, u), N, -5), Y, 4.1), add(add(add(C, T, u), N, 5), Y, 4.1), 25, RUST, 0.01)
      for (let k = 0; k < 6; k++) {
        const p = add(add(C, T, (rand() - 0.5) * 13), N, (rand() - 0.5) * 7), yaw = rand() * TAU, X2: V3 = [Math.cos(yaw), 0, Math.sin(yaw)], Z2: V3 = [-Math.sin(yaw), 0, Math.cos(yaw)]
        pcl.box(add(p, Y, 0.4), X2, Z2, 2.0, 0.55, 1.3, 260, [0.24, 0.14, 0.12]); pcl.circle(add(p, Y, 0.25), X2, Z2, 1.1, 120, [0.08, 0.08, 0.08], 0.08)
        pcl.box(add(add(p, Y, 0.85), X2, -0.3), X2, Z2, 0.6, 0.4, 0.9, 260, [0.18, 0.12, 0.1]); pcl.rod(add(add(p, Y, 0.7), X2, -0.8), add(add(p, Y, 4.1), X2, -0.8), 40, METAL, 0.02)
      }
      for (let u = -8; u < 8; u += 0.6) for (const v of [-5.3, 5.3]) pcl.rod(add(add(C, T, u), N, v), add(add(add(C, T, u), N, v), Y, 1.0), 30, METAL, 0.02)
    }
    yield flush()
    // ---- mycelium (fine glowing lines): the ground from the park, then facades and the wheel where it arrives
    const net = new Sketch()
    const myc = (y: number): RGB => { const t = Math.min(1, Math.max(0, y / 30)); return [0.92 - 0.3 * t, 0.8 + 0.1 * t, 0.55 + 0.3 * t] }
    const gn: Node[] = []
    for (const a of [0, 2.1, 4.2]) gn.push({ p: [WC[0] + Math.cos(a) * 4, 0.05, WC[2] + Math.sin(a) * 4], parent: -1, d: 0, kids: 0 })
    const ga: V3[] = []
    for (let i = 0; i < 2000 * P.veins; i++) { const a = rand() * TAU, R = Math.sqrt(rand()) * 72; ga.push([Math.cos(a) * R, 0.05, Math.sin(a) * R]) }
    const nearF = faces.filter((f) => f.near && f.w * f.h > 0)
    for (const f of nearF) for (let k = 0; k < 3; k++) ga.push(at(f, rand() * f.w, 0.05, 0.4))
    const flatG = (p: V3): V3 => [p[0], 0.05, p[2]]
    colonize(gn, 0, ga, { infl: 6, kill: 1.0, step: 0.7, iters: 400, wobble: 0.5, rand, flat: flatG })
    smoothTree(gn, 2, flatG)
    const gnM = meander(gn, { amp: 0.55, freq: 0.6, sub: 2, kink: 0.05, rand, keep: flatG, seed: 3 })
    const arrive = (p: V3) => { let bd = Infinity, g = 0; for (let i = 0; i < gn.length; i += 2) { const d = Math.hypot(gn[i].p[0] - p[0], gn[i].p[2] - p[2]); if (d < bd) { bd = d; g = gn[i].d } } return g + bd }
    const sets: Node[][] = [gnM]
    for (const f of nearF) {
      yield flush()
      const off = 0.3, nA = Math.min(360, Math.round(f.w * f.h * 0.13 * P.veins)), fn: Node[] = []
      for (let s = 0; s < 2; s++) { const p = at(f, f.w * (0.2 + 0.6 * rand()), 0.05, off); fn.push({ p, parent: -1, d: arrive(p), kids: 0 }) }
      const fa: V3[] = []
      for (let i = 0; i < nA; i++) fa.push(at(f, rand() * f.w, Math.pow(rand(), 0.8) * f.h, off))
      const flat = (p: V3): V3 => { const dx = p[0] - f.o[0], dz = p[2] - f.o[2]; return at(f, Math.max(0, Math.min(f.w, dx * f.u[0] + dz * f.u[2])), Math.max(0.05, Math.min(f.h + 0.5, p[1])), off) }
      colonize(fn, 0, fa, { infl: 3.5, kill: 0.6, step: 0.4, iters: 220, wobble: 0.6, rand, flat })
      smoothTree(fn, 2, flat)
      sets.push(meander(fn, { amp: 0.4, freq: 0.8, sub: 2, kink: 0.06, rand, keep: flat, seed: f.o[0] }))
    }
    const wn: Node[] = []
    for (const z of [-3.5, 3.5]) for (const s of [-1, 1]) { const p = add(add([WC[0], 0.05, WC[2]], WX, s * 7), WZ, z); wn.push({ p, parent: -1, d: arrive(p), kids: 0 }) }
    colonize(wn, 0, wheelAttr.filter(() => rand() < 0.8 * Math.min(1.4, P.veins)), { infl: 4, kill: 0.6, step: 0.35, iters: 300, wobble: 0.5, rand })
    sets.push(meander(wn, { amp: 0.25, freq: 1.2, sub: 3, kink: 0.05, rand, seed: 7 }))
    const dMax = Math.max(...sets.flatMap((s) => s.map((n) => n.d)))
    const hy = hyphae(net, rand, { curl: 1.8, step: 0.07 })
    for (const s of sets) {
      for (const n of s) n.d /= dMax
      cords(net, s, { col: (n) => myc(n.p[1]), emit: () => 0.8, radius: 4, maxK: 2, w: 0.8 })
      for (const n of s) if (rand() < 0.07 * P.veins) { const a = rand() * TAU; hy.grow(n.p, [Math.cos(a), (rand() - 0.5) * (s === gnM ? 0 : 1.5), Math.sin(a)], n.d, 0.4 + rand() * 1.0, 0.5, myc(n.p[1]), s === gnM ? flatG : (p) => p, 2, 0.45, 0.004) }
    }
    yield flush()
    // ---- a few windows smoulder (an uneven glow low in the window), one lamp too
    const ember = new Sketch()
    const frontW = wins.filter((w) => w.face.front)
    const lit: Win[] = []
    for (let i = 0; i < P.embers * 20 && lit.length < P.embers; i++) { const w = frontW[Math.floor(rand() * frontW.length)]; if (!lit.includes(w)) lit.push(w) }
    // lower tiers light fewer of the same windows
    if (!set.has('embers')) lit.length = Math.round(lit.length * PR.embersK)
    const lights: V3[] = []
    for (const w of lit) {
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => w.at(w.uc + (a * w.w) / 2, w.vc + (b * w.h) / 2, -0.19))
      const c: [number, number, number, number] = [1, 0.45, 0.16, 0.13]
      ember.tri(q[0], q[1], q[2], -1, c, q[0]); ember.tri(q[0], q[2], q[3], -1, c, q[0])
      const lo = [[-1, -1], [1, -1], [1, -0.2], [-1, -0.2]].map(([a, b]) => w.at(w.uc + (a * w.w) / 2, w.vc + (b * w.h) / 2, -0.18))
      ember.tri(lo[0], lo[1], lo[2], -1, [1, 0.35, 0.1, 0.16], lo[0]); ember.tri(lo[0], lo[2], lo[3], -1, [1, 0.35, 0.1, 0.16], lo[0])
      lights.push(w.at(w.uc, w.vc, 1.0))
    }
    const lampEmber = lampPos[Math.floor(rand() * lampPos.length)]
    // mutants appear where the camera looks: dark windows of the near blocks, sometimes a balcony, one far down the street
    const winSpots: Spot[] = frontW.filter((w) => !lit.includes(w) && w.vc > 2 && w.face.near).map((w) => ({ c: w.at(w.uc, w.vc, 0), u: w.face.u, n: w.face.n, hw: w.w / 2, hh: w.h / 2, kind: 0 as const }))
    // the mutant schedule starts at a random offset each load (seeded when the start is fixed); one window figure early
    const fixedStart = new URLSearchParams(location.search).get('start') !== null || !!opts.capture
    const mr = fixedStart ? rand : Math.random
    const M = districtMutants([...winSpots, ...balcSpots.filter(() => rand() < 0.5)], rand, U.uPx, { maxWin: PR.maxWin, eyeK: PR.eyeK, firstCool: [0.6 + mr() * 1.8, 3 + mr() * 8, 4 + mr() * 10] })
    let streetSp: Spot[] = []
    // capture only: ?mutcount=N&mutseed=S fixes a countable reveal schedule (static camera, camLaps=0) for a looped clip
    const mutCount = Number(new URLSearchParams(location.search).get('mutcount') ?? 0), mutSeed = Number(new URLSearchParams(location.search).get('mutseed') ?? 1)
    const planSpots: Spot[] = [...frontW.filter((w) => !lit.includes(w) && w.vc > 2).map((w) => ({ c: w.at(w.uc, w.vc, 0), u: w.face.u, n: w.face.n, hw: w.w / 2, hh: w.h / 2, kind: 0 as const })), ...balcSpots]
    let mutPlan: ReturnType<typeof M.plan> | null = null, mutFrames = 0
    ;(window as unknown as { __mutants: unknown }).__mutants = M.state
    yield flush()
    // ---- assemble
    U.uAmb.value = 0.1
    U.uFillW.value = 0.05
    const Ue: KitU = { ...U, uLight: { value: 1 } }
    const WU: WheelU = { uWC: { value: [...WC] }, uWAx: { value: [...WZ] }, uTh: { value: 0 }, uSw: { value: 0 }, uT: { value: 0 } }
    // where the night sounds come from (world positions)
    anchors = {
      wolves: Array.from({ length: 6 }, (_, i) => [Math.cos(i * 1.05 + 0.3) * 240, 4, Math.sin(i * 1.05 + 0.3) * 240] as V3),
      owls: owlSpots.length ? owlSpots : [[0, 8, 0]], frogs: holesG.map((h) => [h.x, 0, h.z] as V3), grass: grassSpots.length ? grassSpots : [[0, 0, 0]],
      windows: Array.from({ length: 80 }, () => { const w = wins[Math.floor(rand() * wins.length)]; return w.at(w.uc, w.vc, 0) }),
      drips: [...holesG.map((h) => [h.x, 0.2, h.z] as V3), ...faces.filter((f) => f.near).slice(0, 30).map((f) => at(f, f.w / 2, 0.5, 0.2))],
      metal: [...lampPos, [WC[0], 4, WC[2]] as V3, [14, 3, -10] as V3], birds: owlSpots.length ? owlSpots : [[0, 8, 0]],
      buildings: blocks.filter((b) => b.near).map((b) => [b.C[0], 6 + rand() * 10, b.C[2]] as V3),
    }
    if (audio) audio.setAnchors(anchors)
    const carCam = Number(new URLSearchParams(location.search).get('carcam') ?? -1), signCam = Number(new URLSearchParams(location.search).get('signcam') ?? -1), mutCam = Number(new URLSearchParams(location.search).get('mutcam') ?? -1)
    // lower tiers draw fewer of the same strands
    if (!set.has('plants')) plants.thin(PR.plantsK, subR)
    if (!set.has('veins')) net.thin(PR.veinsK, subR)
    const lampH = halo(lampEmber, [1, 0.5, 0.2], 60, U, true)
    // the last chunks (points past the last streak step have no streak, as in the one-shot build), the wheel, the lines
    for (const c of chunks) { const n = c.cl.P.length / 3; addChunk(c, n, c.every > 0 ? n - (n % c.every) : n) }
    const wheelObjs = cloudObjects(wcl, U, CU, 0, WU); for (const o of wheelObjs) o.renderOrder = 0.3
    lampH.obj.renderOrder = 0.05
    const lines = [fillMesh(ember, Ue, { mode: 'add', pop: 0, depth: true }), strandMesh(net, U, { lit: 0.4, fog: 0.013, depth: true }), dotPoints(net, U, { size: 1.5, depth: true, fog: 0.02 }), strandMesh(plants, U, { lit: 0.4, fog: 0.013, depth: true })]
    for (const o of lines) o.renderOrder = 0.6
    const ic = (o: unknown) => o as { geometry: { instanceCount: number } }
    lineMeshes = [{ mesh: ic(lines[1]), n: ic(lines[1]).geometry.instanceCount, k: 'veinsK' }, { mesh: ic(lines[3]), n: ic(lines[3]).geometry.instanceCount, k: 'plantsK' }]
    if (PR !== PRload) profile.apply?.(profile.id)
    objs.push(...wheelObjs, lines[0], lines[1], lines[2], lines[3], lampH.obj, ...M.objs)
    flush(true)
    progress.full = Math.round(performance.now())
    ;(window as unknown as { __districtStats: unknown }).__districtStats = { profile: profile.id, start: +(startState.phase0 as number).toFixed(4), points: (cl.P.length + pcl.P.length + wcl.P.length) / 3, strands: net.E.length + plants.E.length, buildMs: Math.round(performance.now() - T0) }
    return (phase, p) => {
      const s = storyAt(phase, 0.1)
      U.uFront.value = s.front; U.uRetract.value = s.retract
      U.uLight.value = p.light; U.uThick.value = p.thick * PR.thick; U.uGlowK.value = 0.8
      const br = (k: number) => 0.55 + 0.25 * Math.sin(phase * TAU * (3 + k) + k * 1.7) * Math.sin(phase * TAU * 7 + k)
      Ue.uLight.value = p.smoulder * PR.smoulder * br(0)
      lights.slice(0, 3).forEach((q, i) => setLight(U, i, q, [0.9 * p.smoulder * br(i), 0.35 * p.smoulder * br(i), 0.12 * p.smoulder * br(i)], 0.35))
      setLight(U, 3, lampEmber, [0.6 * p.smoulder * br(5), 0.28 * p.smoulder * br(5), 0.1 * p.smoulder * br(5)], 0.3)
      lampH.k.value = 0.5 * p.smoulder * br(5)
      const th = theta(phase, p.wind), dph = 0.002
      WU.uTh.value = th; WU.uSw.value = 0.09 * p.wind * (0.6 + 0.4 * gust(phase)); WU.uT.value = phase * TAU
      if (!opts.capture && !set.has('profile') && !set.has('tier')) {
        const now = performance.now(); if (profile.t) { const f = 1000 / Math.max(1, now - profile.t); profile.slow = f < 40 ? profile.slow + (now - profile.t) : 0; profile.fast = f > 57 ? profile.fast + (now - profile.t) : 0; if (profile.slow > 3000) stepProfile(-1); else if (profile.fast > 6000) stepProfile(1) } profile.t = now
      }
      const loopS = p.loop || 60, dtN = Math.max(0.001, (((phase - lastPh) % 1 + 1) % 1) * loopS)
      audioTick(phase, p, dtN)
      lastPh = phase
      // capture only: an outside driver (the 360 video in zone-lab) may take over the camera, the mutants, the scan and the
      // sound; it gets the scene's parts and returns true when it has placed everything for this frame
      const ext = (window as unknown as { __a07v3ext?: (x: object) => boolean }).__a07v3ext
      if (opts.capture && ext && ext({ phase, p, dt: dtN, cam, st, U, CU, PR, M, winSpots, balcSpots, anchors, signCams, carCams, lampPos, WC, objs, theta, gust })) return
      // the walk round the ring; portrait screens rise and look across the park, so the district reads in layers
      const { w, h } = st.size(), portrait = h > w * 1.15
      const pose = camPose(phase, p, portrait)
      const { a, pos, tan, H } = pose
      st.setFov(p.camFov > 0 ? p.camFov : 60, p.camFov > 0 ? Math.min(p.camFov, PR.hfov) : PR.hfov)
      cam.position.set(...pos)
      if (carCam >= 0 && carCams[carCam]) { const cc = carCams[carCam]; cam.position.set(...cc.pos); cam.lookAt(...cc.at); return }
      if (mutCam >= 0) { const sp = mutCam < 100 ? winSpots[Math.floor(mutCam * 37) % winSpots.length] : balcSpots[mutCam % balcSpots.length]; M.force(sp); const d = Number(new URLSearchParams(location.search).get('mutd') ?? 14); cam.position.set(sp.c[0] + sp.n[0] * d, sp.c[1] + 1, sp.c[2] + sp.n[2] * d); cam.lookAt(sp.c[0], sp.c[1] + 0.3, sp.c[2]); cam.updateMatrixWorld(); M.update(0.02, cam, 1, p.eyes, () => []); return }
      if (signCam >= 0 && signCams[signCam]) { const cc = signCams[signCam]; cam.position.set(...cc.pos); cam.lookAt(...cc.at); return }
      const { dx, dz, hz, pitch } = pose
      cam.lookAt(pos[0] + (dx / hz) * Math.cos(pitch) * 20, pos[1] + Math.sin(pitch) * 20, pos[2] + (dz / hz) * Math.cos(pitch) * 20)
      // the street figure stands on the ring road well ahead of the walker, facing it
      streetSp = []
      for (let k = 0; k < 12; k++) { const ah = a + 0.7 + k * 0.08, R2 = k % 2 ? RING - 1.5 : RING + 2.5, c: V3 = [Math.cos(ah) * R2, 0, Math.sin(ah) * R2], nx = pos[0] - c[0], nz = pos[2] - c[2], nl = Math.hypot(nx, nz) || 1; streetSp.push({ c, u: [-nz / nl, 0, nx / nl], n: [nx / nl, 0, nz / nl], hw: 1, hh: 1, kind: 2 }) }
      cam.updateMatrixWorld()
      if (mutCount > 0) { if (!mutPlan && ++mutFrames > 1) { // the second frame: the knob fov reaches the camera one frame late
         mutPlan = M.plan(planSpots, cam, mutCount, mutSeed, loopS); (window as unknown as { __mutPlan: unknown }).__mutPlan = mutPlan.map(({ spot, ...o }) => ({ ...o, kind: spot.kind })) } M.planned(phase, loopS, cam, p.eyes, mutPlan ?? []) }
      else M.update(Math.min(0.5, dtN), cam, p.mutants, p.eyes, () => streetSp)
      if (audio && soundOn) audio.night(Math.min(0.5, dtN), pos, [dx / hz * Math.cos(pitch), Math.sin(pitch), dz / hz * Math.cos(pitch)])
      // the scan: a ring sweeping out from the walker four times a loop; streaks trail along the walk
      setCU(pos, tan, phase, p)
      fadeTick()
    }
  })
}
