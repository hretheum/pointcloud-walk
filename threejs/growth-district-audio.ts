// The sound of the abandoned district, synthesized in the browser (Web Audio, no samples): a quiet wind bed of
// filtered noise with gusts, and creaks of rusted metal synced to the swaying Ferris wheel. A creak is stick-slip
// friction: a low sawtooth whose pitch drags and slips, chopped into grains by a fast irregular amplitude modulation,
// through a bank of narrow metal resonances. The wheel's angular speed sets how often and how loud it creaks; a
// reversal of direction gives a long groan; the swinging gondolas add short high squeaks.
export class DistrictAudio {
  ctx: AudioContext
  master: GainNode
  wind: GainNode
  windF: BiquadFilterNode
  private acc = 0; private accG = 0; private lastW = 0; private lastS = 0
  constructor() {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    this.ctx = new C()
    const comp = this.ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 3
    this.master = this.ctx.createGain(); this.master.gain.value = 0.8
    this.master.connect(comp); comp.connect(this.ctx.destination)
    // wind: two seconds of looped noise, band-limited, slowly opened and closed by the gusts
    const len = this.ctx.sampleRate * 2, buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = buf.getChannelData(0)
    let b = 0
    for (let i = 0; i < len; i++) { b = 0.985 * b + 0.015 * (Math.random() * 2 - 1); d[i] = b * 6 }
    const src = this.ctx.createBufferSource(); src.buffer = buf; src.loop = true
    this.windF = this.ctx.createBiquadFilter(); this.windF.type = 'bandpass'; this.windF.frequency.value = 380; this.windF.Q.value = 0.6
    this.wind = this.ctx.createGain(); this.wind.gain.value = 0.0
    src.connect(this.windF); this.windF.connect(this.wind); this.wind.connect(this.master); src.start()
  }
  /** one creak: base pitch (Hz), length (s), loudness 0..1, brightness 0..1 */
  creak(f: number, dur: number, vel: number, bright: number) {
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
    env.connect(this.master)
    o.start(t); lfo.start(t); o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05)
  }
  /**
   * per frame: w = rim angular speed (rad/s), s = gondola swing speed (rad/s), amp = sway amplitude 0..1 (wind knob),
   * gust 0..1, dt (s), vol 0..1
   */
  update(w: number, s: number, amp: number, gust: number, dt: number, vol: number) {
    const t = this.ctx.currentTime
    this.master.gain.setTargetAtTime(vol, t, 0.1)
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
}
