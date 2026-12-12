// Direction 9, "The network that plays": the growth as a score. One source on a ground line, a crown grows up and roots
// grow down (space colonization); every branching is a note of a pentatonic scale whose pitch follows the height of the
// node, so the roots play bass and the crown plays bells. Picture and sound come from the same rule; a different seed is
// a different piece. A smaller version: the sound is a simple synth in the browser (Web Audio), switched on by a button;
// no sound design, no MIDI export. Nothing plays until the viewer asks for it.
import { BufferGeometry, Float32BufferAttribute, Points, ShaderMaterial, AdditiveBlending } from 'three'
import type { Knob } from './forms-params'
import type { Props } from './forms-common'
import { mountKit, Sketch, colonize, cords, hyphae, smoothTree, treeStats, strandMesh, dotPoints, storyAt, setLight, makeRand, TAU, type Node, type V3, type RGB } from './growth-kit'

const page: { synth: Synth | null; on: boolean } = { synth: null, on: false }

export const knobs: Knob[] = [
  { key: 'loop', label: 'Cykl (s)', def: 16, min: 8, max: 40, step: 0.5 },
  { key: 'light', label: 'Jasność', def: 1, min: 0.3, max: 2.5, step: 0.05 },
  { key: 'notes', label: 'Gęstość nut (rozgałęzienia, które grają)', def: 1, min: 0.2, max: 3, step: 0.05 },
  { key: 'volume', label: 'Głośność', def: 0.7, min: 0, max: 1, step: 0.05 },
  { key: 'crown', label: 'Korona (gęstość)', def: 1, min: 0.3, max: 2.5, step: 0.05, rebuild: true },
  { key: 'thick', label: 'Grubość nici', def: 1, min: 0.4, max: 3, step: 0.05 },
  { key: 'glow', label: 'Poświata', def: 1, min: 0, max: 3, step: 0.05 },
  { key: 'seed', label: 'Ziarno (utwór)', def: 8, min: 1, max: 99, step: 1, rebuild: true },
]

// C major pentatonic over five octaves, from C2
const PENTA = [0, 2, 4, 7, 9]
const freqOf = (step: number) => 65.41 * Math.pow(2, (Math.floor(step / 5) * 12 + PENTA[((step % 5) + 5) % 5]) / 12)

class Synth {
  ctx: AudioContext; out: GainNode; wet: GainNode
  constructor() {
    const C = (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)
    this.ctx = new C()
    const comp = this.ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4
    this.out = this.ctx.createGain(); this.out.gain.value = 0.6
    this.out.connect(comp); comp.connect(this.ctx.destination)
    // a generated room: decaying noise as the impulse response
    const len = this.ctx.sampleRate * 2.6, ir = this.ctx.createBuffer(2, len, this.ctx.sampleRate)
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2) }
    const conv = this.ctx.createConvolver(); conv.buffer = ir
    this.wet = this.ctx.createGain(); this.wet.gain.value = 0.4
    this.wet.connect(conv); conv.connect(comp)
  }
  note(f: number, vel: number, pan: number, bell: boolean) {
    const t = this.ctx.currentTime + 0.01, ctx = this.ctx
    const g = ctx.createGain(), p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan))
    const dec = bell ? 1.6 : 2.4
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0008, t + dec)
    g.connect(p); p.connect(this.out); p.connect(this.wet)
    const parts: [number, number, OscillatorType][] = bell ? [[1, 1, 'sine'], [2.76, 0.35, 'sine'], [5.4, 0.12, 'sine']] : [[1, 1, 'triangle'], [2, 0.25, 'sine']]
    for (const [k, a, type] of parts) {
      const o = ctx.createOscillator(), og = ctx.createGain()
      o.type = type; o.frequency.value = f * k; og.gain.value = a
      if (k > 2) { og.gain.setValueAtTime(a, t); og.gain.exponentialRampToValueAtTime(0.0005, t + 0.5) }
      o.connect(og); og.connect(g); o.start(t); o.stop(t + dec + 0.05)
    }
  }
}

export function mountA09(canvas: HTMLCanvasElement, getProps: () => Props, opts: { capture?: boolean } = {}) {
  return mountKit(canvas, getProps, { ...opts, background: 0x030308 }, (st) => {
    const P = getProps(), rand = makeRand(P.seed)
    const cam = st.persp(46, 50)
    const U = st.U
    const sk = new Sketch(), staff = new Sketch()
    // a grand staff behind the tree: five lines for the crown, five for the roots
    for (const y0 of [1.4, -1.0]) for (let k = 0; k < 5; k++) { const y = y0 + (y0 > 0 ? k : -k) * 0.42; staff.seg([-9, y, -1.2], [9, y, -1.2], -1, -1, 0.7, 0.7, [0.5, 0.52, 0.65], 0.4) }
    staff.seg([-9, 0, 0], [9, 0, 0], -1, -1, 1.0, 1.0, [0.75, 0.7, 0.6], 0.35)
    const src: V3 = [0, 0, 0]
    const up: V3[] = [], dn: V3[] = []
    while (up.length < 700 * P.crown) { const x = rand() * 2 - 1, y = rand() * 2 - 1, z = rand() * 2 - 1; if (x * x + y * y + z * z < 1 && y > -0.85) up.push([x * 4.6, 3.3 + y * 2.6, z * 1.0]) }
    while (dn.length < 450 * P.crown) { const x = rand() * 2 - 1, y = rand() * 2 - 1, z = rand() * 2 - 1; if (x * x + y * y + z * z < 1 && y < 0.85) dn.push([x * 4.8, -2.0 + y * 1.7, z * 0.9]) }
    // the crown and the roots grow as two trees from the same source, then join into one
    const nodes: Node[] = [{ p: src, parent: -1, d: 0, kids: 0 }, { p: [0, 0.12, 0], parent: 0, d: 0.12, kids: 0 }]
    colonize(nodes, 1, up, { infl: 2.2, kill: 0.28, step: 0.12, iters: 260, wobble: 0.5, rand, flat: (p) => [p[0], Math.max(0.05, p[1]), p[2]] })
    const roots: Node[] = [{ p: src, parent: -1, d: 0, kids: 0 }, { p: [0, -0.12, 0], parent: 0, d: 0.12, kids: 0 }]
    colonize(roots, 1, dn, { infl: 2.2, kill: 0.28, step: 0.12, iters: 260, wobble: 0.7, rand, flat: (p) => [p[0], Math.min(-0.05, p[1]), p[2]] })
    const off = nodes.length - 1
    for (let i = 1; i < roots.length; i++) nodes.push({ ...roots[i], parent: roots[i].parent === 0 ? 0 : roots[i].parent + off })
    smoothTree(nodes, 2)
    const tips = treeStats(nodes)
    const dMax = Math.max(...nodes.map((n) => n.d))
    for (const n of nodes) n.d /= dMax
    const colY = (y: number): RGB => (y >= 0 ? [1.0 - y * 0.05, 0.85 + y * 0.02, 0.6 + y * 0.07] : [0.45 + y * 0.03, 0.55 - y * 0.02, 1.0])
    cords(sk, nodes, { col: (n) => colY(n.p[1]), radius: 5, maxK: 6 })
    const hy = hyphae(sk, rand, { curl: 0.9, step: 0.04 })
    for (const n of nodes) if (!n.kids && rand() < 0.8) { const a = rand() * TAU; hy.grow(n.p, [Math.cos(a), n.p[1] > 0 ? 0.6 : -0.6, Math.sin(a) * 0.3], n.d, 0.15 + rand() * 0.35, 0.6, colY(n.p[1]), (p) => p, 2, 0.8, 0.05) }
    // the notes: branchings that carry enough tips, sorted by growth time; pitch from height
    const ev: { g: number; f: number; y: number; x: number; p: V3; rank: number }[] = []
    nodes.forEach((n, i) => {
      if (n.kids < 2 || tips[i] < 2) return
      const step = Math.max(0, Math.min(24, Math.round((n.p[1] + 3.8) / 9.6 * 24)))
      ev.push({ g: n.d, f: freqOf(step), y: n.p[1], x: n.p[0], p: n.p, rank: rand() })
    })
    ev.sort((a, b) => a.g - b.g)
    // pings: a flash and an expanding ring of light at every note
    const pg = new BufferGeometry()
    pg.setAttribute('position', new Float32BufferAttribute(ev.flatMap((e) => e.p), 3))
    pg.setAttribute('g', new Float32BufferAttribute(ev.map((e) => e.g), 1))
    pg.setAttribute('hue', new Float32BufferAttribute(ev.map((e) => (e.y + 4) / 10), 1))
    pg.setAttribute('rank', new Float32BufferAttribute(ev.map((e) => e.rank), 1))
    const ping = new ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending,
      uniforms: { uFront: U.uFront, uRetract: U.uRetract, uPx: U.uPx, uNotes: { value: 1 }, uLight: U.uLight },
      vertexShader: `attribute float g; attribute float hue; attribute float rank; uniform float uFront; uniform float uRetract; uniform float uPx; uniform float uNotes; varying float vA; varying float vR; varying vec3 vC;
        void main() { float dt = uFront - g; float on = step(0.0, dt) * step(g, uRetract) * step(rank, uNotes * 0.5);
          vA = on * (exp(-dt * 40.0) + 0.18); vR = clamp(dt * 30.0, 0.0, 1.0);
          vC = mix(vec3(0.55, 0.6, 1.0), vec3(1.0, 0.9, 0.65), clamp(hue, 0.0, 1.0));
          vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = on > 0.0 ? (10.0 + 50.0 * vR * exp(-dt * 12.0)) * uPx * 7.0 / max(-mv.z, 1.0) : 0.0; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uLight; varying float vA; varying float vR; varying vec3 vC;
        void main() { vec2 q = gl_PointCoord - 0.5; float r = length(q) * 2.0; if (r > 1.0) discard;
          float core = exp(-r * r * 30.0); float ring = exp(-pow((r - 0.8 * vR) * 9.0, 2.0)) * (1.0 - vR);
          gl_FragColor = vec4(vC * (core + ring * 0.8) * vA * uLight, 1.0); }`,
    })
    const pings = new Points(pg, ping); pings.frustumCulled = false
    U.uAmb.value = 0.1
    setLight(U, 0, [0, 0.4, 2], [0.6, 0.5, 0.4], 0.2)
    for (const o of [strandMesh(staff, U, { lit: 0 }), strandMesh(sk, U, { lit: 0.3 }), dotPoints(sk, U, { size: 1.8 }), pings]) st.scene.add(o)
    // sound: off until the viewer switches it on (browsers require a gesture anyway)
    // one synth per page and its state outlive remounts, so a rebuild never leaves an old one playing
    let synth: Synth | null = page.synth, on = page.on
    if (!opts.capture) {
      document.querySelector('.ctl')?.remove()
      const bar = document.createElement('div'); bar.className = 'ctl'
      const b = document.createElement('button'); b.type = 'button'; b.textContent = on ? '♪ Wycisz' : '♪ Włącz dźwięk'; b.setAttribute('aria-pressed', String(on))
      b.addEventListener('click', () => {
        if (!synth) synth = page.synth = new Synth()
        on = !on; page.on = on
        if (on) void synth.ctx.resume(); else void synth.ctx.suspend()
        b.textContent = on ? '♪ Wycisz' : '♪ Włącz dźwięk'; b.setAttribute('aria-pressed', String(on))
      })
      bar.append(b); document.body.append(bar)
    }
    let prev = 0, ei = 0
    return (phase, p) => {
      const s = storyAt(phase, 0.05)
      U.uFront.value = s.front; U.uRetract.value = s.retract
      U.uLight.value = p.light; U.uThick.value = p.thick; U.uGlowK.value = p.glow
      ping.uniforms.uNotes.value = p.notes
      // volume zero is silence: the output gain at exactly 0 and the audio context suspended
      if (synth) { synth.out.gain.value = on ? p.volume * 0.6 : 0; if ((p.volume <= 0 || !on) && synth.ctx.state === 'running') void synth.ctx.suspend(); else if (p.volume > 0 && on && synth.ctx.state === 'suspended') void synth.ctx.resume() }
      // play the notes the front crossed since the last frame (at most a few per frame, the rest stay silent)
      if (s.front < prev - 0.2) ei = 0
      if (s.front > prev) {
        let played = 0
        while (ei < ev.length && ev[ei].g <= s.front) {
          const e = ev[ei++]
          if (on && synth && e.rank < p.notes * 0.5 && played < 4) { synth.out.gain.value = p.volume * 0.6; synth.note(e.f, 0.16, e.x / 5, e.y > 0); played++ }
        }
      }
      prev = s.front
      const a = Math.sin(phase * TAU) * 0.12
      cam.position.set(Math.sin(a) * 12.5, 1.0, Math.cos(a) * 12.5)
      cam.lookAt(0, 0.7, 0)
    }
  })
}
