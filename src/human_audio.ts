import type { Footfall } from './human_motion'

// Human sound: footsteps, pain, breathing, Luke's voice lines. Samples live in
// public/audio/*; a missing sample is skipped silently.
const BASE = '/audio/'

class HumanAudio {
  private bufs = new Map<string, AudioBuffer | null>()
  private loading = new Set<string>()
  listenerX = 0
  listenerZ = 0
  surface: 'asphalt' | 'concrete' | 'dirt' | 'grass' = 'asphalt'

  constructor(private ctx: AudioContext, private out: AudioNode) {}

  private load(name: string): AudioBuffer | null {
    if (this.bufs.has(name)) return this.bufs.get(name)!
    if (!this.loading.has(name)) {
      this.loading.add(name)
      fetch(`${BASE}${name}.wav`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
        .then((b) => this.ctx.decodeAudioData(b))
        .then((buf) => this.bufs.set(name, buf))
        .catch(() => this.bufs.set(name, null))
    }
    return null
  }

  private play(name: string, gain: number, x?: number, z?: number, rate = 1): void {
    const buf = this.load(name)
    if (!buf) return
    let g = gain
    if (x !== undefined && z !== undefined) {
      const d = Math.hypot(x - this.listenerX, z - this.listenerZ)
      g *= Math.max(0, 1 - d / 45) ** 2
      if (g < 0.01) return
    }
    const src = this.ctx.createBufferSource()
    src.buffer = buf
    src.playbackRate.value = rate
    const gn = this.ctx.createGain()
    gn.gain.value = g
    src.connect(gn).connect(this.out)
    src.start()
  }

  private pick(prefix: string, n: number): string {
    return `${prefix}_${Math.floor(Math.random() * n)}`
  }

  pedStep(x: number, z: number, f: Footfall): void {
    const kind = f.run ? 'run' : 'walk'
    this.play(`steps/${this.pick(`step_${this.surface}_${kind}`, 6)}`, (0.25 + f.strength * 0.5) * (f.crouch ? 0.5 : 1), x, z, 0.94 + Math.random() * 0.12)
  }

  pedPain(x: number, z: number, female: boolean): void {
    this.play(`ped/${this.pick(`ped_pain_${female ? 'f' : 'm'}`, 4)}`, 0.8, x, z)
  }

  pedMurmur(x: number, z: number, female: boolean): void {
    this.play(`ped/${this.pick(`ped_murmur_${female ? 'f' : 'm'}`, 8)}`, 0.5, x, z)
  }

  lukeStep(f: Footfall): void {
    this.pedStep(this.listenerX, this.listenerZ, f)
  }

  /** effort 0..1: picks soft/hard breath */
  lukeBreath(effort: boolean, inhale: boolean): void {
    const hard = effort ? 'hard' : 'soft'
    this.play(`breath/${this.pick(`breath_${inhale ? 'in' : 'out'}_${hard}`, 4)}`, effort ? 0.6 : 0.3)
  }

  lukeVoice(kind: 'cash' | 'death' | 'enter' | 'harvest' | 'pain'): void {
    const n = { cash: 4, death: 2, enter: 4, harvest: 3, pain: 6 }[kind]
    this.play(`voice/${this.pick(`luke_${kind}`, n)}`, 0.8)
  }
}

let inst: HumanAudio | null = null

export function initHumanAudio(ctx: AudioContext, out: AudioNode): HumanAudio {
  if (!inst) inst = new HumanAudio(ctx, out)
  return inst
}

export function humanAudio(): HumanAudio | null {
  return inst
}
