// The sound of the abandoned district, synthesized in the browser (Web Audio, no samples): a quiet wind bed of
// filtered noise with gusts, and creaks of rusted metal synced to the swaying Ferris wheel. A creak is stick-slip
// friction: a low sawtooth whose pitch drags and slips, chopped into grains by a fast irregular amplitude modulation,
// through a bank of narrow metal resonances. The wheel's angular speed sets how often and how loud it creaks; a
// reversal of direction gives a long groan; the swinging gondolas add short high squeaks.
export class DistrictAudio {
  ctx: AudioContext
  master: GainNode
  wind: GainNode
  out: GainNode
  analyser: AnalyserNode
  /** true while the master volume is above zero and the toggle is on */
  live = true
  private lastMaster = 1; private pending = false
  windBus: GainNode
  creakBus: GainNode
  windF: BiquadFilterNode
  private acc = 0; private accG = 0; private lastW = 0; private lastS = 0
  constructor() {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    this.ctx = new C()
    const comp = this.ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 3
    // the only path to the speakers: everything -> group gains -> master -> compressor -> out (analysed) -> destination
    this.master = this.ctx.createGain(); this.master.gain.value = 0.8
    this.out = this.ctx.createGain(); this.analyser = this.ctx.createAnalyser(); this.analyser.fftSize = 2048
    this.master.connect(comp); comp.connect(this.out); this.out.connect(this.analyser); this.out.connect(this.ctx.destination)
    this.windBus = this.ctx.createGain(); this.windBus.connect(this.master)
    this.creakBus = this.ctx.createGain(); this.creakBus.connect(this.master)
    // wind: two seconds of looped noise, band-limited, slowly opened and closed by the gusts
    const len = this.ctx.sampleRate * 2, buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = buf.getChannelData(0)
    let b = 0
    for (let i = 0; i < len; i++) { b = 0.985 * b + 0.015 * (Math.random() * 2 - 1); d[i] = b * 6 }
    const src = this.ctx.createBufferSource(); src.buffer = buf; src.loop = true
    this.windF = this.ctx.createBiquadFilter(); this.windF.type = 'bandpass'; this.windF.frequency.value = 380; this.windF.Q.value = 0.6
    this.wind = this.ctx.createGain(); this.wind.gain.value = 0.0
    src.connect(this.windF); this.windF.connect(this.wind); this.wind.connect(this.windBus); src.start()
  }
  /** one creak: base pitch (Hz), length (s), loudness 0..1, brightness 0..1 */
  creak(f: number, dur: number, vel: number, bright: number, dest?: AudioNode) {
    const ctx = this.ctx, t = ctx.currentTime + 0.01
    const o = ctx.createOscillator(); o.type = 'sawtooth'
    o.frequency.setValueAtTime(f, t)
    o.frequency.linearRampToValueAtTime(f * (0.75 + Math.random() * 0.6), t + dur * 0.6)
    o.frequency.linearRampToValueAtTime(f * (0.9 + Math.random() * 0.4), t + dur)
    // stick-slip grains: a square LFO with a wandering rate chops the tone
    const lfo = ctx.createOscillator(); lfo.type = 'square'
    lfo.frequency.setValueAtTime(14 + Math.random() * 18, t); lfo.frequency.linearRampToValueAtTime(22 + Math.random() * 30, t + dur)
    const lg = ctx.createGain(); lg.gain.value = 0.5
    const am = ctx.createGain(); am.gain.value = 0.5
    lfo.connect(lg); lg.connect(am.gain)
    const shaper = ctx.createWaveShaper(); const curve = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 3) } shaper.curve = curve
    const env = ctx.createGain(); env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(vel, t + 0.04); env.gain.setValueAtTime(vel * 0.8, t + dur * 0.7); env.gain.exponentialRampToValueAtTime(0.0005, t + dur)
    o.connect(am); am.connect(shaper)
    for (const [fr, q, g] of [[520 + 300 * bright, 14, 1], [1300 + 700 * bright, 10, 0.7], [2900 + 900 * bright, 8, 0.35]] as [number, number, number][]) {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = fr * (0.9 + Math.random() * 0.2); bp.Q.value = q
      const bg = ctx.createGain(); bg.gain.value = g
      shaper.connect(bp); bp.connect(bg); bg.connect(env)
    }
    env.connect(dest ?? this.creakBus)
    o.start(t); lfo.start(t); o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05)
  }
  /**
   * per frame: w = rim angular speed (rad/s), s = gondola swing speed (rad/s), amp = sway amplitude 0..1 (wind knob),
   * gust 0..1, dt (s), vol 0..1
   */
  /** separate volumes: everything, the wind bed, the wheel creaks, the night sounds */
  mix(master: number, wind: number, creak: number, ambient: number) {
    const t = this.ctx.currentTime
    // a zero is set exactly (an exponential approach never reaches it); master zero also stops the output stage
    const set = (g: GainNode, v: number) => { if (v <= 0) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0, t) } else g.gain.setTargetAtTime(v, t, 0.1) }
    this.ensureNight()
    set(this.master, master); set(this.windBus, wind); set(this.creakBus, creak); set(this.ambient as GainNode, ambient)
    set(this.out, master > 0 ? 1 : 0)
    this.lastMaster = master
    // suspend a moment later, once the zeros have reached the output (then nothing is processed at all)
    if (master <= 0 && this.ctx.state === 'running' && !this.pending) { this.pending = true; setTimeout(() => { this.pending = false; if (this.lastMaster <= 0 && this.ctx.state === 'running') void this.ctx.suspend() }, 250) }
    else if (master > 0 && this.live && this.ctx.state === 'suspended') void this.ctx.resume()
  }
  update(w: number, s: number, amp: number, gust: number, dt: number) {
    if (this.ctx.state !== 'running') return
    const t = this.ctx.currentTime
    this.wind.gain.setTargetAtTime((0.02 + 0.06 * gust) * (0.4 + amp), t, 0.4)
    this.windF.frequency.setTargetAtTime(260 + 420 * gust, t, 0.5)
    const aw = Math.abs(w), loud = Math.min(1, aw / 0.05) * Math.min(1, 0.35 + amp * 0.65)
    // a reversal of the rim: a long groan, as loud as the swing was big
    if (Math.sign(w) !== Math.sign(this.lastW) && this.lastW !== 0) this.creak(70 + Math.random() * 50, 0.9 + Math.random() * 0.8, 0.22 * Math.min(1, amp * 1.2 + 0.2), 0.2)
    this.lastW = w
    // while it moves: creaks as often as it is fast
    this.acc += dt * aw * 30 * (0.6 + Math.random() * 0.8)
    if (this.acc > 1) { this.acc = 0; this.creak(110 + Math.random() * 140, 0.25 + Math.random() * 0.6, 0.16 * loud, Math.random()) }
    // gondolas: short high squeaks at their pivots
    this.accG += dt * Math.abs(s) * 18 * (0.5 + Math.random())
    if (this.accG > 1 || (Math.sign(s) !== Math.sign(this.lastS) && Math.random() < 0.3)) { this.accG = 0; this.creak(320 + Math.random() * 300, 0.12 + Math.random() * 0.25, 0.08 * Math.min(1, 0.3 + amp), 0.8) }
    this.lastS = s
  }

  // ---------------------------------------------------------------- the night of the zone (quiet, sparse, spatial)
  ambient: GainNode | null = null
  private rev: ConvolverNode | null = null
  private wetBus: GainNode | null = null
  private anchors: Record<string, V3s> = {}
  private clocks: Record<string, number> = {}
  setAnchors(a: Record<string, V3s>) { this.anchors = a }
  private ensureNight() {
    if (this.ambient) return
    const ctx = this.ctx
    this.ambient = ctx.createGain(); this.ambient.gain.value = 0.6; this.ambient.connect(this.master)
    const len = ctx.sampleRate * 3.2, ir = ctx.createBuffer(2, len, ctx.sampleRate)
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6) }
    this.rev = ctx.createConvolver(); this.rev.buffer = ir
    this.wetBus = ctx.createGain(); this.wetBus.gain.value = 0.55
    this.wetBus.connect(this.rev); this.rev.connect(this.ambient)
  }
  /** a voice placed in the world: returns its input node (dry through a panner, plus a reverb send growing with distance) */
  private place(p: V3, far = 0.3): AudioNode {
    const ctx = this.ctx, pan = ctx.createPanner()
    pan.panningModel = 'HRTF'; pan.distanceModel = 'inverse'; pan.refDistance = 6; pan.rolloffFactor = 1; pan.maxDistance = 500
    if (pan.positionX) { pan.positionX.value = p[0]; pan.positionY.value = p[1]; pan.positionZ.value = p[2] } else (pan as unknown as { setPosition(x: number, y: number, z: number): void }).setPosition(p[0], p[1], p[2])
    const inp = ctx.createGain(), send = ctx.createGain(); send.gain.value = far
    inp.connect(pan); pan.connect(this.ambient as GainNode); inp.connect(send); send.connect(this.wetBus as GainNode)
    return inp
  }
  private env(dest: AudioNode, t: number, a: number, peak: number, hold: number, r: number) { const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setValueAtTime(peak, t + a + hold); g.gain.exponentialRampToValueAtTime(0.0003, t + a + hold + r); g.connect(dest); return g }
  private osc(type: OscillatorType, f: number, t: number, dur: number, dest: AudioNode) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.connect(dest); o.start(t); o.stop(t + dur + 0.1); return o }
  private noise(t: number, dur: number, dest: AudioNode) { const ctx = this.ctx, n = Math.ceil(ctx.sampleRate * Math.min(dur + 0.1, 6)), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; const s = ctx.createBufferSource(); s.buffer = b; s.connect(dest); s.start(t); s.stop(t + dur + 0.05); return s }
  private bp(f: number, q: number, dest: AudioNode, type: BiquadFilterType = 'bandpass') { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(dest); return b }
  /** a wolf far away: a sawtooth through two vowel formants, rising, held with vibrato, falling; sometimes a second */
  wolf(p: V3, t: number) {
    const out = this.place(p, 0.9), dur = 3 + Math.random() * 2.5, base = 330 + Math.random() * 120
    const e = this.env(this.bp(1700, 0.7, out, 'lowpass'), t, 0.5, 0.05, dur - 1.2, 0.9)
    const f1 = this.bp(650, 5, e), f2 = this.bp(1100, 7, e)
    const o = this.osc('sawtooth', base, t, dur, f1); o.connect(f2)
    o.frequency.linearRampToValueAtTime(base * 1.55, t + 0.7); o.frequency.linearRampToValueAtTime(base * 1.5, t + dur * 0.7); o.frequency.linearRampToValueAtTime(base * 0.8, t + dur)
    const v = this.osc('sine', 5 + Math.random() * 2, t, dur, this.ctx.createGain()); const vg = this.ctx.createGain(); vg.gain.value = 7; v.disconnect(); v.connect(vg); vg.connect(o.frequency)
  }
  /** a tawny owl: the male's long hoot, a pause, the tremulous answer; mutated: stretched and sagging, or doubled */
  owl(p: V3, t: number, mutated: boolean) {
    const out = this.place(p, 0.5), f = 390 + Math.random() * 40
    const hoot = (t0: number, d: number, sag: number, trem: boolean, det = 1) => {
      const e = this.env(out, t0, 0.04, 0.07, d - 0.1, 0.25)
      const o = this.osc('sine', f * det, t0, d + 0.3, e); o.frequency.linearRampToValueAtTime(f * det * (1 - sag), t0 + d)
      if (trem) { const l = this.osc('sine', 11, t0, 0.5, this.ctx.createGain()); const lg = this.ctx.createGain(); lg.gain.value = 0.035; l.disconnect(); l.connect(lg); lg.connect(e.gain) }
    }
    hoot(t, 0.55, 0.05, false)
    const t2 = t + 1.6 + Math.random() * 2.5
    if (mutated && Math.random() < 0.5) hoot(t2, 3.2, 0.22, true)
    else { hoot(t2, 1.2, 0.06, true); if (mutated) hoot(t2 + 0.07, 1.2, 0.06, true, 1.017) }
  }
  /** the female's sharp "ke-wick" */
  kewick(p: V3, t: number) { const out = this.place(p, 0.4), e = this.env(out, t, 0.01, 0.05, 0.12, 0.12), o = this.osc('triangle', 1500, t, 0.3, this.bp(1900, 3, e)); o.frequency.linearRampToValueAtTime(2300, t + 0.08); o.frequency.linearRampToValueAtTime(1600, t + 0.25) }
  /** frogs and toads in the flooded holes: a pulsed nasal tone; toads lower and slower */
  frog(p: V3, t: number) {
    const out = this.place(p, 0.25), toad = Math.random() < 0.4, d = toad ? 1.6 + Math.random() : 0.5 + Math.random() * 0.8
    const e = this.env(this.bp(toad ? 600 : 1100, 5, out), t, 0.02, toad ? 0.05 : 0.035, d, 0.1)
    const am = this.ctx.createGain(); am.gain.value = 0.5; am.connect(e)
    this.osc('square', toad ? 95 + Math.random() * 20 : 160 + Math.random() * 60, t, d + 0.2, am)
    const l = this.osc('square', toad ? 13 : 24 + Math.random() * 10, t, d + 0.2, this.ctx.createGain()); const lg = this.ctx.createGain(); lg.gain.value = 0.5; l.disconnect(); l.connect(lg); lg.connect(am.gain)
  }
  /** a cricket: three short chirps of a high sine */
  cricket(p: V3, t: number) { const out = this.place(p, 0.1), f = 4300 + Math.random() * 700; for (let k = 0; k < 3 + Math.floor(Math.random() * 3); k++) { const t0 = t + k * 0.14; const e = this.env(out, t0, 0.005, 0.012, 0.05, 0.03); this.osc('sine', f, t0, 0.1, e) } }
  /** wind whistling through a broken window: narrow band noise swelling and fading */
  whistle(p: V3, t: number) { const out = this.place(p, 0.4), d = 3 + Math.random() * 5, e = this.env(out, t, d * 0.4, 0.03, d * 0.2, d * 0.4); const b = this.bp(650 + Math.random() * 700, 28, e); this.noise(t, d + 0.5, b); b.frequency.linearRampToValueAtTime(b.frequency.value * (0.9 + Math.random() * 0.25), t + d) }
  /** water dripping: a short rising plink with a tiny click */
  drip(p: V3, t: number) { const out = this.place(p, 0.35); for (let k = 0; k < 1 + Math.floor(Math.random() * 4); k++) { const t0 = t + k * (0.6 + Math.random() * 1.4), f = 1500 + Math.random() * 1500, e = this.env(out, t0, 0.002, 0.04, 0.01, 0.07); const o = this.osc('sine', f, t0, 0.12, e); o.frequency.exponentialRampToValueAtTime(f * 1.6, t0 + 0.04) } }
  /** a Geiger-like crackle near the listener: a burst of single clicks */
  geiger(t: number) { const g = this.ctx.createGain(); g.gain.value = 0.05; g.connect(this.ambient as GainNode); const n = 3 + Math.floor(Math.random() * 14); let t0 = t; for (let k = 0; k < n; k++) { t0 += Math.random() * 0.09; const e = this.env(this.bp(3500, 1, g, 'highpass'), t0, 0.0005, 1, 0.0005, 0.004); this.noise(t0, 0.006, e) } }
  /** mutation: a bird phrase transposed far down and slowed, as if sung by something much larger */
  lowBird(p: V3, t: number) { const out = this.place(p, 0.6); let t0 = t; for (let k = 0; k < 5 + Math.floor(Math.random() * 4); k++) { const d = 0.18 + Math.random() * 0.25, f = 700 + Math.random() * 600, e = this.env(out, t0, 0.02, 0.04, d * 0.6, d * 0.4); const o = this.osc('sine', f, t0, d + 0.2, e); o.frequency.linearRampToValueAtTime(f * (0.6 + Math.random() * 0.9), t0 + d); t0 += d + 0.05 + Math.random() * 0.15 } }
  /** mutation: wet clicking from a dark window */
  wetClicks(p: V3, t: number) { const out = this.place(p, 0.2); let t0 = t; for (let k = 0; k < 6 + Math.floor(Math.random() * 10); k++) { t0 += 0.04 + Math.random() * 0.15; const e = this.env(this.bp(350 + Math.random() * 450, 12, out), t0, 0.001, 0.25, 0.004, 0.05); this.noise(t0, 0.012, e) } }
  /** mutation: a low breath-like drone from inside a building, two or three slow breaths */
  breath(p: V3, t: number) { const out = this.place(p, 0.5), n = 2 + Math.floor(Math.random() * 2); for (let k = 0; k < n; k++) { const t0 = t + k * (4 + Math.random()), e = this.env(this.bp(200 + Math.random() * 80, 2.5, out), t0, 1.6, 0.06, 0.4, 2.0); this.noise(t0, 4.2, e); const s = this.env(out, t0, 1.6, 0.012, 0.4, 2.0); this.osc('sine', 52 + Math.random() * 8, t0, 4.2, s) } }
  /** per frame: listener at the camera, then each kind of sound fires at its own sparse random rate */
  night(dt: number, cam: V3, fwd: V3) {
    if (this.ctx.state !== 'running') return
    this.ensureNight()
    const ctx = this.ctx, L = ctx.listener, t = ctx.currentTime
    if (L.positionX) { L.positionX.value = cam[0]; L.positionY.value = cam[1]; L.positionZ.value = cam[2]; L.forwardX.value = fwd[0]; L.forwardY.value = fwd[1]; L.forwardZ.value = fwd[2]; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0 }
    else (L as unknown as { setPosition(x: number, y: number, z: number): void; setOrientation(a: number, b: number, c: number, d: number, e: number, f: number): void }).setPosition(cam[0], cam[1], cam[2])
    const pick = (k: string): V3 | null => { const a = this.anchors[k]; return a && a.length ? a[Math.floor(Math.random() * a.length)] : null }
    // events per minute
    const RATE: [string, number, (p: V3 | null, t: number) => void][] = [
      ['wolves', 1.0, (p, tt) => { if (p) { this.wolf(p, tt); if (Math.random() < 0.5) this.wolf([p[0] + 40, p[1], p[2] - 30], tt + 1.2 + Math.random() * 2) } }],
      ['owls', 2.2, (p, tt) => p && this.owl(p, tt, Math.random() < 0.18)],
      ['owls', 1.0, (p, tt) => p && this.kewick(p, tt)],
      ['frogs', 9, (p, tt) => p && this.frog(p, tt)],
      ['grass', 14, (p, tt) => p && this.cricket(p, tt)],
      ['windows', 3, (p, tt) => p && this.whistle(p, tt)],
      ['drips', 12, (p, tt) => p && this.drip(p, tt)],
      ['metal', 1.6, (p, tt) => p && this.creak(70 + Math.random() * 90, 0.6 + Math.random(), 0.05, Math.random(), this.place(p, 0.7))],
      ['', 2.2, (_p, tt) => this.geiger(tt)],
      ['birds', 0.6, (p, tt) => p && this.lowBird(p, tt)],
      ['windows', 0.8, (p, tt) => p && this.wetClicks(p, tt)],
      ['buildings', 0.6, (p, tt) => p && this.breath(p, tt)],
    ]
    RATE.forEach(([k, perMin, fn], i) => {
      const key = k + i
      this.clocks[key] = (this.clocks[key] ?? Math.random() * 60 / perMin) - dt
      if (this.clocks[key] <= 0) { this.clocks[key] = (60 / perMin) * (0.4 + Math.random() * 1.2); fn(k ? pick(k) : null, t + 0.05) }
    })
  }
}
/** output loudness now (RMS of the final stage), for checks */
export function rms(a: DistrictAudio) { const d = new Float32Array(a.analyser.fftSize); a.analyser.getFloatTimeDomainData(d); let s = 0; for (const v of d) s += v * v; return Math.sqrt(s / d.length) }
/** one audio engine per page: a remount (a knob that rebuilds the scene) must not leave an old one playing */
let shared: DistrictAudio | null = null
export function districtAudio() { if (!shared) shared = new DistrictAudio(); return shared }
type V3s = [number, number, number][]
type V3 = [number, number, number]

/**
 * Phones: iOS mutes Web Audio while the ring/silent switch is on unless the page is in a media "playback" session.
 * Called synchronously inside the tap: it sets the iOS 17+ audio session to playback and starts a looping silent
 * <audio> element (a generated WAV), which moves the page into playback; then resumes the context in the same gesture.
 */
let silentEl: HTMLAudioElement | null = null
export function unlockAudio(a: DistrictAudio) {
  try { const ns = navigator as unknown as { audioSession?: { type: string } }; if (ns.audioSession) ns.audioSession.type = 'playback' } catch { /* older browsers */ }
  if (!silentEl) {
    // 0.5 s of silence, 8 kHz mono 16-bit PCM, built here (no file, no network)
    const n = 4000, buf = new ArrayBuffer(44 + n * 2), d = new DataView(buf)
    const str = (o: number, t: string) => { for (let i = 0; i < t.length; i++) d.setUint8(o + i, t.charCodeAt(i)) }
    str(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true)
    d.setUint32(24, 8000, true); d.setUint32(28, 16000, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); str(36, 'data'); d.setUint32(40, n * 2, true)
    silentEl = new Audio(URL.createObjectURL(new Blob([buf], { type: 'audio/wav' })))
    silentEl.loop = true; silentEl.setAttribute('playsinline', ''); silentEl.volume = 0.01
  }
  void silentEl.play().catch(() => { /* not allowed: Web Audio may still play */ })
  return a.ctx.resume()
}
export function releaseAudio() { silentEl?.pause() }

