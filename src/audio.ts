export class AudioSys {
  ctx: AudioContext | null = null
  master: GainNode | null = null
  engine: { osc: OscillatorNode; osc2: OscillatorNode; gain: GainNode; filt: BiquadFilterNode; whine: OscillatorNode; whineGain: GainNode } | null = null
  noiseBuf: AudioBuffer | null = null
  muted = false

  init(): void {
    if (this.ctx) {
      void this.ctx.resume()
      return
    }
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      this.ctx = new Ctx()
      this.master = this.ctx.createGain()
      this.master.gain.value = 0.5
      this.master.connect(this.ctx.destination)
      const len = this.ctx.sampleRate * 1.2
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
      const d = this.noiseBuf.getChannelData(0)
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
      const osc = this.ctx.createOscillator()
      const osc2 = this.ctx.createOscillator()
      osc.type = 'sawtooth'
      osc2.type = 'square'
      const filt = this.ctx.createBiquadFilter()
      filt.type = 'lowpass'
      filt.frequency.value = 500
      const gain = this.ctx.createGain()
      gain.gain.value = 0
      osc.connect(filt)
      osc2.connect(filt)
      filt.connect(gain)
      gain.connect(this.master)
      osc.start()
      osc2.start()
      const whine = this.ctx.createOscillator()
      whine.type = 'sine'
      const whineGain = this.ctx.createGain()
      whineGain.gain.value = 0
      whine.connect(whineGain)
      whineGain.connect(this.master)
      whine.start()
      this.engine = { osc, osc2, gain, filt, whine, whineGain }
    } catch {
      this.ctx = null
    }
  }

  engineUpdate(on: boolean, rpm: number, throttle: number, loud: number, blower: boolean): void {
    const e = this.engine
    const c = this.ctx
    if (!e || !c) return
    const t = c.currentTime
    const f = 22 + (rpm / 7000) * 78
    e.osc.frequency.setTargetAtTime(f, t, 0.04)
    e.osc2.frequency.setTargetAtTime(f * 0.5, t, 0.04)
    e.filt.frequency.setTargetAtTime(300 + rpm * 0.22 + loud * 260, t, 0.05)
    const vol = on ? (0.05 + throttle * 0.07) * (1 + loud * 0.35) : 0
    e.gain.gain.setTargetAtTime(vol, t, 0.06)
    e.whine.frequency.setTargetAtTime(600 + rpm * 0.9, t, 0.05)
    e.whineGain.gain.setTargetAtTime(on && blower ? 0.012 + throttle * 0.014 : 0, t, 0.08)
  }

  shot(power = 1): void {
    const c = this.ctx
    if (!c || !this.master || !this.noiseBuf) return
    const src = c.createBufferSource()
    src.buffer = this.noiseBuf
    const f = c.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.value = 2400 * power
    const g = c.createGain()
    g.gain.setValueAtTime(0.9 * power, c.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.5)
    src.connect(f)
    f.connect(g)
    g.connect(this.master)
    src.start()
    src.stop(c.currentTime + 0.6)
    const o = c.createOscillator()
    const og = c.createGain()
    o.frequency.setValueAtTime(140, c.currentTime)
    o.frequency.exponentialRampToValueAtTime(40, c.currentTime + 0.2)
    og.gain.setValueAtTime(0.5, c.currentTime)
    og.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.25)
    o.connect(og)
    og.connect(this.master)
    o.start()
    o.stop(c.currentTime + 0.3)
  }

  beep(good: boolean): void {
    const c = this.ctx
    if (!c || !this.master) return
    const o = c.createOscillator()
    const g = c.createGain()
    o.type = 'triangle'
    o.frequency.value = good ? 660 : 180
    g.gain.setValueAtTime(0.12, c.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.18)
    o.connect(g)
    g.connect(this.master)
    o.start()
    o.stop(c.currentTime + 0.2)
  }

  hurt(): void {
    const c = this.ctx
    if (!c || !this.master) return
    const o = c.createOscillator()
    const g = c.createGain()
    o.type = 'sawtooth'
    o.frequency.value = 90
    g.gain.setValueAtTime(0.15, c.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.25)
    o.connect(g)
    g.connect(this.master)
    o.start()
    o.stop(c.currentTime + 0.3)
  }

  crash(v: number): void {
    const c = this.ctx
    if (!c || !this.master || !this.noiseBuf) return
    const src = c.createBufferSource()
    src.buffer = this.noiseBuf
    const f = c.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.value = 900
    const g = c.createGain()
    g.gain.setValueAtTime(Math.min(0.8, v / 25), c.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.4)
    src.connect(f)
    f.connect(g)
    g.connect(this.master)
    src.start()
    src.stop(c.currentTime + 0.45)
  }
}
