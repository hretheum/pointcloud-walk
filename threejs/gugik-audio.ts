// Night soundscapes of the GUGiK places, synthesized (Web Audio, no samples) on top of the zone's audio engine
// (growth-district-audio: same context, the same master and ambient buses, so the two volumes and the on/off switch
// work as before and an ambient volume of 0 is exactly 0). Every place has its own low bed (looped, placed far away
// in the world) and its own sparse events, each placed at a source position (HRTF panner, a reverb send growing
// with distance), plus one or two "mutation" accents. Plausible for the real place decades after abandonment.
import type { DistrictAudio } from './growth-district-audio'

type V3 = [number, number, number]
type Anchors = Record<string, V3[]>
/** the engine's private helpers, used here as a toolkit */
interface Kit {
  ctx: AudioContext; ambient: GainNode | null
  ensureNight(): void; place(p: V3, far?: number): AudioNode
  env(dest: AudioNode, t: number, a: number, peak: number, hold: number, r: number): GainNode
  osc(type: OscillatorType, f: number, t: number, dur: number, dest: AudioNode): OscillatorNode
  noise(t: number, dur: number, dest: AudioNode): AudioBufferSourceNode
  bp(f: number, q: number, dest: AudioNode, type?: BiquadFilterType): BiquadFilterNode
  creak(f: number, dur: number, vel: number, bright: number, dest?: AudioNode): void
  drip(p: V3, t: number): void; whistle(p: V3, t: number): void
}

export type PlaceSound = 'slask' | 'nowa-huta' | 'brodno' | 'lodz' | 'corbero' | 'yoyogi' | 'tokyo-cathedral' | 'cumbernauld'

const loopNoise = (ctx: AudioContext, sec = 4, smooth = 0) => { const n = ctx.sampleRate * sec, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); let v = 0; for (let i = 0; i < n; i++) { v = smooth * v + (1 - smooth) * (Math.random() * 2 - 1); d[i] = v * (smooth ? 1 / (1 - smooth) * 0.25 : 1) } const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; return s }

export class PlaceSoundscape {
  private k: Kit
  private beds = false
  private clocks: Record<string, number> = {}
  /** the Łódź shuttle clatter: its source and gain, so it can stop when looked at */
  private shuttle: { p: V3; g: GainNode; until: number } | null = null
  constructor(public a: DistrictAudio, public id: PlaceSound, public anchors: Anchors) { this.k = a as unknown as Kit }
  private pick(key: string): V3 | null { const a = this.anchors[key]; return a && a.length ? a[Math.floor(Math.random() * a.length)] : null }
  private far(dir: number, r = 320, y = 20): V3 { return [Math.cos(dir) * r, y, Math.sin(dir) * r] }

  // ---- shared voices
  /** a church-bell-like metallic ping: inharmonic partials with long decays */
  private bell(p: V3, t: number, f = 520) { const k = this.k, out = k.place(p, 0.8); for (const [m, g, d] of [[1, 0.03, 5], [2.76, 0.014, 3], [5.4, 0.007, 1.6], [0.5, 0.012, 6]] as [number, number, number][]) k.osc('sine', f * m, t, d, k.env(out, t, 0.003, g, 0.02, d)) }
  /** a knock: a low thud (noise through a low-pass) */
  private thud(out: AudioNode, t: number, g: number, f = 90) { const k = this.k; k.noise(t, 0.08, k.env(k.bp(f, 1.2, out, 'lowpass'), t, 0.002, g, 0.01, 0.12)); k.osc('sine', f * 0.6, t, 0.2, k.env(out, t, 0.002, g * 0.6, 0.01, 0.15)) }
  /** a metallic clank: noise through two narrow resonances */
  private clank(out: AudioNode, t: number, g: number, f: number) { const k = this.k, e = k.env(out, t, 0.001, g, 0.005, 0.35); k.noise(t, 0.03, k.bp(f, 30, e)); k.noise(t, 0.03, k.bp(f * 2.31, 25, e)) }
  /** a crow or jackdaw: nasal sawtooth through a formant, falling */
  private caw(p: V3, t: number, jack = false) { const k = this.k, out = k.place(p, 0.5), n = jack ? 1 + Math.floor(Math.random() * 3) : 2 + Math.floor(Math.random() * 2); for (let i = 0; i < n; i++) { const t0 = t + i * (jack ? 0.35 : 0.55), d = jack ? 0.09 : 0.28, f = jack ? 900 : 520, e = k.env(k.bp(jack ? 1600 : 1100, 3, out), t0, 0.01, jack ? 0.03 : 0.04, d * 0.5, d * 0.5), o = k.osc('sawtooth', f, t0, d + 0.1, e); o.frequency.linearRampToValueAtTime(f * 0.75, t0 + d) } }
  /** pigeons: a soft double coo */
  private coo(p: V3, t: number) { const k = this.k, out = k.place(p, 0.3); for (const [dt, d, f] of [[0, 0.35, 300], [0.45, 0.6, 280]] as [number, number, number][]) { const e = k.env(k.bp(600, 1, out, 'lowpass'), t + dt, 0.05, 0.03, d * 0.5, d * 0.5), o = k.osc('sine', f, t + dt, d + 0.1, e); o.frequency.linearRampToValueAtTime(f * 1.12, t + dt + d * 0.4); o.frequency.linearRampToValueAtTime(f * 0.92, t + dt + d) } }
  /** footsteps or a slammed door far inside, heavily reverberated (stairwells, arcades) */
  private echoSteps(p: V3, t: number, n = 4) { const k = this.k, out = k.place(p, 1.6); for (let i = 0; i < n; i++) { const t0 = t + i * (0.55 + Math.random() * 0.1); k.noise(t0, 0.03, k.env(k.bp(900, 1.5, out), t0, 0.001, 0.05, 0.005, 0.06)) } }
  /** a long groan of a cable, a lift or a winding wheel */
  private groan(p: V3, t: number, f = 60, dur = 4) { this.k.creak(f, dur, 0.04, 0.2, this.k.place(p, 0.9)) }

  // ---- the beds (looped, started once, placed far away; they go through the ambient bus)
  private startBeds() {
    const k = this.k, ctx = k.ctx, t = ctx.currentTime + 0.05
    const bed = (p: V3, build: (dest: AudioNode) => void, far = 1) => build(k.place(p, far))
    const lfoTo = (param: AudioParam, rate: number, depth: number) => { const l = ctx.createOscillator(); l.frequency.value = rate; const g = ctx.createGain(); g.gain.value = depth; l.connect(g); g.connect(param); l.start(t) }
    if (this.id === 'slask') {
      // distant mine machinery: a low pulsing rumble and a cable hum from the winding tower
      bed(this.far(-0.6, 360, 30), (d) => { const g = ctx.createGain(); g.gain.value = 0.05; g.connect(d); const f = k.bp(120, 0.7, g, 'lowpass'); const n = loopNoise(ctx, 4, 0.97); n.connect(f); n.start(t); lfoTo(g.gain, 0.23, 0.025); const o = ctx.createOscillator(); o.frequency.value = 47; const og = ctx.createGain(); og.gain.value = 0.012; o.connect(og); og.connect(d); o.start(t) })
      bed(this.far(-0.4, 300, 45), (d) => { const g = ctx.createGain(); g.gain.value = 0.006; g.connect(d); for (const f of [100, 200, 300.6]) { const o = ctx.createOscillator(); o.frequency.value = f; o.connect(g); o.start(t) } lfoTo(g.gain, 0.07, 0.004) })
    } else if (this.id === 'nowa-huta') {
      // the far-off steelworks: a resonant drone, two detuned saws, slowly breathing
      bed(this.far(0.2, 420, 25), (d) => { const g = ctx.createGain(); g.gain.value = 0.03; g.connect(d); const f = k.bp(180, 2, g, 'lowpass'); for (const fr of [55, 55.35, 82.6]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; o.connect(f); o.start(t) } lfoTo(g.gain, 0.05, 0.012); const n = loopNoise(ctx, 4, 0.95); const nf = k.bp(300, 0.8, g); n.connect(nf); n.start(t) })
    } else if (this.id === 'brodno') {
      // the hum of the estate at night: one TV in one flat (50 Hz and its muffled voice band), wind round the slabs
      const tv = this.pick('windows') ?? [0, 15, 0]
      bed(tv, (d) => { const g = ctx.createGain(); g.gain.value = 0.006; g.connect(d); const o = ctx.createOscillator(); o.frequency.value = 50; o.connect(g); o.start(t); const v = ctx.createGain(); v.gain.value = 0.5; v.connect(g); const n = loopNoise(ctx, 4); const f = k.bp(700, 1.5, v); n.connect(f); n.start(t); lfoTo(v.gain, 3.1, 0.45) }, 0.3)
    } else if (this.id === 'cumbernauld') {
      // the A80 motorway far off: a steady low hiss of tyres; wind pressing through the concrete decks
      bed(this.far(-1.2, 450, 5), (d) => { const g = ctx.createGain(); g.gain.value = 0.025; g.connect(d); const n = loopNoise(ctx, 4, 0.9); n.connect(k.bp(700, 0.6, g)); n.start(t); lfoTo(g.gain, 0.03, 0.01) }, 1.1)
      bed([0, 8, 0], (d) => { const g = ctx.createGain(); g.gain.value = 0.01; g.connect(d); const n = loopNoise(ctx, 4, 0.97); const f = k.bp(260, 2.5, g); n.connect(f); n.start(t); lfoTo(f.frequency, 0.07, 80); lfoTo(g.gain, 0.17, 0.008) }, 1.0)
    } else if (this.id === 'yoyogi') {
      // wind in the suspension cables: an Aeolian hum, two slowly beating tones high over the roof; the city far off
      bed([0, 30, 0], (d) => { const g = ctx.createGain(); g.gain.value = 0.006; g.connect(d); for (const f of [196, 197.3, 392.4]) { const o = ctx.createOscillator(); o.frequency.value = f; o.connect(g); o.start(t) } lfoTo(g.gain, 0.11, 0.005) }, 0.8)
      bed(this.far(2.2, 600, 20), (d) => { const g = ctx.createGain(); g.gain.value = 0.02; g.connect(d); const n = loopNoise(ctx, 4, 0.96); n.connect(k.bp(160, 0.7, g, 'lowpass')); n.start(t) }, 1.2)
    } else if (this.id === 'tokyo-cathedral') {
      // a low organ-like drone from inside the steel shell (a fifth, slowly breathing)
      bed([0, 12, 0], (d) => { const g = ctx.createGain(); g.gain.value = 0.012; g.connect(d); const f = k.bp(400, 0.7, g, 'lowpass'); for (const fr of [65.4, 98.0, 130.8]) { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = fr; o.connect(f); o.start(t) } lfoTo(g.gain, 0.05, 0.007) }, 1.6)
    } else if (this.id === 'corbero') {
      // a vault hum under the complex (two close low sines, slowly beating) and a fountain in a courtyard
      bed([0, -30, 0], (d) => { const g = ctx.createGain(); g.gain.value = 0.02; g.connect(d); for (const f of [61, 61.7, 122.3]) { const o = ctx.createOscillator(); o.frequency.value = f; o.connect(g); o.start(t) } lfoTo(g.gain, 0.04, 0.008) }, 1.4)
      const f0 = this.pick('water') ?? [10, 0, 10]
      bed(f0, (d) => { const g = ctx.createGain(); g.gain.value = 0.012; g.connect(d); const n = loopNoise(ctx, 4); const f = k.bp(2600, 0.7, g); n.connect(f); n.start(t); lfoTo(g.gain, 2.7, 0.004) }, 0.3)
    } else {
      // Łódź: water running in the old mill race and a chimney wind howl
      const w = this.pick('water') ?? [-60, 0, 60]
      bed(w, (d) => { const g = ctx.createGain(); g.gain.value = 0.02; g.connect(d); const n = loopNoise(ctx, 4); const f = k.bp(900, 0.9, g); n.connect(f); n.start(t); lfoTo(f.frequency, 0.7, 250); lfoTo(g.gain, 1.9, 0.008) }, 0.4)
      bed(this.far(1.1, 120, 45), (d) => { const g = ctx.createGain(); g.gain.value = 0.008; g.connect(d); const n = loopNoise(ctx, 4); const f = k.bp(210, 14, g); n.connect(f); n.start(t); lfoTo(f.frequency, 0.09, 40); lfoTo(g.gain, 0.13, 0.006) }, 1.2)
    }
  }

  /** per frame: the listener is set by the engine's night(); here only the place's events */
  update(dt: number, cam: V3, fwd: V3) {
    const k = this.k
    if (k.ctx.state !== 'running') return
    k.ensureNight()
    if (!this.beds) { this.beds = true; this.startBeds() }
    const t = k.ctx.currentTime + 0.05
    const P = (key: string) => this.pick(key)
    const R: [string, number, () => void][] = []
    if (this.id === 'slask') R.push(
      ['wind', 3, () => { const p = P('courts'); if (p) k.whistle([p[0], 2, p[2]], t) }],
      ['drip', 10, () => { const p = P('drips'); if (p) k.drip(p, t) }],
      ['tower', 0.8, () => this.groan(this.far(-0.4, 300, 40), t, 38 + Math.random() * 20, 5 + Math.random() * 4)],
      ['bell', 0.35, () => { const p = P('square'); if (p) this.bell([p[0], 25, p[2]], t) }],
      ['pigeon', 2, () => { const p = P('roofs'); if (p) this.coo(p, t) }],
      ['jackdaw', 1.5, () => { const p = P('roofs'); if (p) this.caw(p, t, true) }],
      // mutation: knocking from the galleries under the estate, right under the listener
      ['knock', 0.7, () => { const out = k.place([cam[0] + (Math.random() - 0.5) * 30, -25, cam[2] + (Math.random() - 0.5) * 30], 1.2); const n = 3 + Math.floor(Math.random() * 4); for (let i = 0; i < n; i++) this.thud(out, t + i * (0.45 + Math.random() * 0.25), 0.25, 70) }],
    )
    else if (this.id === 'nowa-huta') R.push(
      ['wind', 2.5, () => { const p = P('avenues'); if (p) k.whistle([p[0], 3, p[2]], t) }],
      ['tram', 1.2, () => { const p = P('avenues'); if (!p) return; const out = k.place([p[0], 6, p[2]], 0.4), d = 1 + Math.random() * 2, e = k.env(k.bp(1800, 4, out), t, 0.2, 0.012, d, 0.4); k.osc('sawtooth', 50, t, d + 0.7, e); if (Math.random() < 0.6) for (let i = 0; i < 4 + Math.random() * 8; i++) { const t0 = t + Math.random() * d; k.noise(t0, 0.01, k.env(k.bp(5000, 1, out, 'highpass'), t0, 0.0005, 0.08, 0.002, 0.01)) } }],
      ['arcade', 1.5, () => { const p = P('arcades'); if (p) this.echoSteps(p, t, 3 + Math.floor(Math.random() * 4)) }],
      ['crow', 1.8, () => { const p = P('roofs'); if (p) this.caw(p, t) }],
      // mutation: the cooling tower breathes; a loudspeaker announcement, unintelligible
      ['breath', 0.5, () => { const out = k.place(this.far(0.3, 380, 60), 1.2); k.noise(t, 9, k.env(k.bp(110, 1, out, 'lowpass'), t, 3.5, 0.09, 1.5, 4)) }],
      ['speaker', 0.35, () => { const p = P('square'); if (!p) return; const out = k.place([p[0], 9, p[2]], 1.5), ws = k.ctx.createWaveShaper(), c = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; c[i] = Math.tanh(x * 6) } ws.curve = c; const g = k.ctx.createGain(); g.gain.value = 0.02; ws.connect(g); g.connect(out); const f = k.bp(1200, 1.2, ws); let t0 = t; for (let i = 0; i < 6 + Math.random() * 8; i++) { const d = 0.08 + Math.random() * 0.22, e = k.env(f, t0, 0.01, 1, d, 0.05), o = k.osc('sawtooth', 140 + Math.random() * 60, t0, d + 0.1, k.bp(700 + Math.random() * 900, 4, e)); o.frequency.linearRampToValueAtTime(110 + Math.random() * 90, t0 + d); t0 += d + 0.04 + Math.random() * 0.12 } }],
    )
    else if (this.id === 'brodno') R.push(
      ['stair', 2, () => { const p = P('stairs'); if (p) this.echoSteps(p, t, 4 + Math.floor(Math.random() * 6)) }],
      ['lift', 0.6, () => { const p = P('stairs'); if (p) this.groan([p[0], p[1] + 10, p[2]], t, 45 + Math.random() * 25, 4 + Math.random() * 3) }],
      ['loggia', 3, () => { const p = P('windows'); if (p) k.whistle(p, t) }],
      ['dog', 1.2, () => { const p = this.far(Math.random() * 6.3, 260, 2), out = k.place(p, 1); for (let i = 0; i < 2 + Math.random() * 3; i++) { const t0 = t + i * (0.35 + Math.random() * 0.3), e = k.env(k.bp(500, 3, out), t0, 0.01, 0.05, 0.06, 0.1), o = k.osc('sawtooth', 320, t0, 0.25, e); o.frequency.linearRampToValueAtTime(240, t0 + 0.15) } }],
      // mutation: knocking on the radiator pipes, travelling up (or down) through the floors of one slab
      ['pipes', 0.8, () => { const p = P('stairs'); if (!p) return; const up = Math.random() < 0.5, n = 6 + Math.floor(Math.random() * 6); for (let i = 0; i < n; i++) { const fl = up ? i : n - i, out = k.place([p[0], 1.5 + fl * 2.8, p[2]], 0.6); this.clank(out, t + i * 0.42, 0.06, 900 + Math.random() * 300) } }],
    )
    else if (this.id === 'cumbernauld') R.push(
      ['walkway', 1.6, () => { const p = P('arcades') ?? P('stairs'); if (p) this.echoSteps([p[0], p[1] + 5, p[2]], t, 4 + Math.floor(Math.random() * 5)) }],
      ['wind', 3, () => { const p = P('windows'); if (p) k.whistle(p, t) }],
      // shuttered units: a loose sign flapping, a rattling roller shutter
      ['sign', 1.4, () => { const p = P('stairs'); if (!p) return; const out = k.place(p, 0.5); for (let i = 0; i < 3 + Math.random() * 6; i++) { const t0 = t + i * (0.15 + Math.random() * 0.25); k.noise(t0, 0.04, k.env(k.bp(800 + Math.random() * 400, 2, out), t0, 0.002, 0.04, 0.01, 0.05)) } }],
      ['shutter', 0.8, () => { const p = P('stairs'); if (!p) return; const out = k.place(p, 0.6); for (let i = 0; i < 12; i++) this.clank(out, t + i * 0.05 + Math.random() * 0.02, 0.012, 600 + Math.random() * 300) }],
      ['gull', 1, () => { const p = P('roofs'); if (!p) return; const out = k.place(p, 0.6); for (let i = 0; i < 3; i++) { const t0 = t + i * 0.4, o = k.osc('sawtooth', 1200, t0, 0.35, k.env(k.bp(1800, 2, out), t0, 0.02, 0.025, 0.15, 0.1)); o.frequency.linearRampToValueAtTime(800, t0 + 0.3) } }],
      ['drip', 8, () => { const p = P('drips'); if (p) k.drip(p, t) }],
      // mutation: something moving along the upper decks, heavy steps walking from one end overhead to the other
      ['decks', 0.5, () => { const a = P('roofs'), b = P('roofs'); if (!a || !b) return; for (let i = 0; i < 10; i++) { const f = i / 9, out = k.place([a[0] + (b[0] - a[0]) * f, Math.max(a[1], b[1]) + 1, a[2] + (b[2] - a[2]) * f], 0.8); this.thud(out, t + i * 0.7, 0.08, 85) } }],
    )
    else if (this.id === 'yoyogi') R.push(
      ['train', 0.6, () => { const out = k.place(this.far(2.2, 500, 5), 1.3); k.noise(t, 9, k.env(k.bp(220, 1, out, 'lowpass'), t, 3, 0.05, 2, 4)); for (let i = 0; i < 8; i++) this.thud(out, t + 2 + i * 0.6, 0.02, 120) }],
      ['crow', 2, () => { const p = P('roofs'); if (p) this.caw(p, t) }],
      ['cricket', 9, () => { const p = P('courts'); if (!p) return; const out = k.place(p, 0.1); for (let i = 0; i < 3; i++) { const t0 = t + i * 0.35; k.osc('sine', 4200 + Math.random() * 300, t0, 0.3, k.env(out, t0, 0.01, 0.01, 0.18, 0.08)) } }],
      ['pool', 0.8, () => this.echoSteps([(Math.random() - 0.5) * 60, 2, (Math.random() - 0.5) * 60], t, 3)],
      ['wind', 2, () => { const p = P('roofs'); if (p) k.whistle(p, t) }],
      // mutation: a ghost of the stadium announcer, smeared in the empty hall; a cable twang
      ['pa', 0.3, () => { const out = k.place([0, 15, 0], 2.4); let t0 = t; for (let i = 0; i < 5 + Math.random() * 6; i++) { const d = 0.15 + Math.random() * 0.3, e = k.env(k.bp(900, 2, out), t0, 0.03, 0.02, d, 0.2); k.osc('sawtooth', 150 + Math.random() * 40, t0, d + 0.3, k.bp(600 + Math.random() * 800, 3, e)); t0 += d + 0.1 } }],
      ['twang', 0.5, () => { const p = P('roofs'); if (!p) return; const out = k.place(p, 1.2), f = 110 + Math.random() * 60; k.osc('sawtooth', f, t, 3, k.env(k.bp(f * 3, 6, out), t, 0.005, 0.03, 0.05, 2.5)) }],
    )
    else if (this.id === 'tokyo-cathedral') R.push(
      // the stainless steel shell ticks and pings as it cools; wind in the cross-shaped skylight; a distant temple bell
      ['ping', 3, () => { const p = P('roofs'); if (!p) return; const out = k.place(p, 0.8); this.clank(out, t, 0.02, 2400 + Math.random() * 1500) }],
      ['skylight', 1.5, () => k.whistle([0, 38, 0], t)],
      ['bell', 0.25, () => this.bell(this.far(Math.random() * 6.3, 500, 10), t, 110)],
      ['crow', 1.5, () => { const p = P('roofs'); if (p) this.caw(p, t) }],
      ['drip', 4, () => { const p = P('drips'); if (p) k.drip(p, t) }],
      // mutation: a choir-like breath inside the nave, unintelligible
      ['choir', 0.4, () => { const out = k.place([0, 10, 0], 2.2); for (const f of [220, 277, 330]) { const e = k.env(k.bp(900, 1, out), t, 2.5, 0.008, 2, 3); k.noise(t, 7.5, k.bp(f * 2, 18, e)) } }],
    )
    else if (this.id === 'corbero') R.push(
      // a slow mechanical lock turning somewhere deep: ratchet clicks, then a heavy bolt
      ['lock', 0.9, () => { const out = k.place([cam[0] + (Math.random() - 0.5) * 40, -15, cam[2] + (Math.random() - 0.5) * 40], 1.3); let t0 = t; for (let i = 0; i < 8 + Math.random() * 10; i++) { t0 += 0.25 + Math.random() * 0.15; this.clank(out, t0, 0.025, 1400 + Math.random() * 200) } this.thud(out, t0 + 0.6, 0.25, 55); this.clank(out, t0 + 0.62, 0.04, 380) }],
      // dripping into a deep shaft: a plink with a very long, dark echo
      ['shaft', 5, () => { const out = k.place([cam[0] + (Math.random() - 0.5) * 20, -60, cam[2] + (Math.random() - 0.5) * 20], 2.2), f = 900 + Math.random() * 600, e = k.env(out, t, 0.002, 0.05, 0.01, 0.12), o = k.osc('sine', f, t, 0.2, e); o.frequency.exponentialRampToValueAtTime(f * 1.5, t + 0.05) }],
      // whispered memory fragments, unintelligible: breathy noise through moving formants, syllable by syllable
      ['whisper', 1.1, () => { const p = P('windows'); if (!p) return; const out = k.place(p, 0.7); let t0 = t; for (let i = 0; i < 5 + Math.random() * 9; i++) { const d = 0.08 + Math.random() * 0.2, e = k.env(out, t0, 0.02, 0.025, d, 0.06), b1 = k.bp(600 + Math.random() * 1800, 6, e); k.noise(t0, d + 0.1, k.bp(1800 + Math.random() * 1200, 3, b1)); t0 += d + 0.03 + Math.random() * (Math.random() < 0.15 ? 0.7 : 0.1) } }],
      ['drip', 6, () => { const p = P('drips'); if (p) k.drip(p, t) }],
      ['wind', 2, () => { const p = P('windows'); if (p) k.whistle(p, t) }],
    )
    else R.push(
      ['loom', 1.4, () => { const p = P('mills'); if (!p) return; const out = k.place(p, 1.1), n = 10 + Math.floor(Math.random() * 20); let t0 = t; for (let i = 0; i < n; i++) { t0 += 0.28 + Math.random() * 0.12 + (Math.random() < 0.1 ? 0.6 : 0); this.thud(out, t0, 0.04, 260); if (i % 2) this.clank(out, t0 + 0.05, 0.012, 1700) } }],
      ['chimney', 0.9, () => k.whistle(this.far(1.1, 120, 45), t)],
      ['drip', 8, () => { const p = P('drips'); if (p) k.drip(p, t) }],
      ['jackdaw', 1.2, () => { const p = P('roofs'); if (p) this.caw(p, t, true) }],
      // mutation: a shuttle-like clatter from a dark window, which stops the moment you look at it
      ['shuttle', 0.9, () => { const p = P('windows'); if (!p || this.shuttle) return; const out = k.place(p, 0.5), g = k.ctx.createGain(); g.gain.value = 1; g.connect(out); let t0 = t; for (let i = 0; i < 40; i++) { t0 += 0.11 + Math.random() * 0.05; this.clank(g, t0, 0.03, 2200 + Math.random() * 600); this.thud(g, t0 + 0.03, 0.02, 400) } this.shuttle = { p, g, until: k.ctx.currentTime + 6 } }],
    )
    R.forEach(([key, perMin, fn]) => {
      this.clocks[key] = (this.clocks[key] ?? Math.random() * 60 / perMin) - dt
      if (this.clocks[key] <= 0) { this.clocks[key] = (60 / perMin) * (0.4 + Math.random() * 1.2); fn() }
    })
    // the shuttle stops when looked at
    if (this.shuttle) {
      const s = this.shuttle, dx = s.p[0] - cam[0], dy = s.p[1] - cam[1], dz = s.p[2] - cam[2], d = Math.hypot(dx, dy, dz) || 1
      if ((dx * fwd[0] + dy * fwd[1] + dz * fwd[2]) / d > 0.9) { const tt = k.ctx.currentTime; s.g.gain.cancelScheduledValues(tt); s.g.gain.setValueAtTime(0, tt); this.shuttle = null }
      else if (k.ctx.currentTime > s.until) this.shuttle = null
    }
  }
}
