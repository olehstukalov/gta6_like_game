import type { Game } from './game'
import { Vehicle } from './vehicle'
import { CarInput } from './physics'
import { surfaceAt } from './world'

interface PCar {
  v: Vehicle
  role: 'chase' | 'block'
  shootT: number
  stuckT: number
  reverseT: number
  age: number
}

function wrap(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

export class Police {
  g: Game
  cars: PCar[] = []
  followT = 0
  unseenT = 0
  arrestT = 0
  clearT = 0
  spawnCool = 0
  lastReason = ''
  enabled = true

  constructor(g: Game) {
    this.g = g
  }

  get heat(): number {
    return this.g.state.heat
  }

  raise(level: number, reason: string): void {
    if (!this.enabled) return
    const s = this.g.state
    if (level > s.heat) {
      s.heat = Math.min(3, level)
      this.lastReason = reason
      this.followT = 0
      this.unseenT = 0
      this.g.ui.toast(`Heat ${s.heat}: ${reason}`, 'bad')
    } else if (level === s.heat) {
      this.unseenT = 0
    }
  }

  reset(): void {
    this.g.state.heat = 0
    this.followT = 0
    this.unseenT = 0
    this.arrestT = 0
    this.clear()
  }

  clear(): void {
    for (const c of this.cars) this.g.removeVehicle(c.v)
    this.cars = []
  }

  private target(): { x: number; z: number; vx: number; vz: number; speed: number } {
    const g = this.g
    if (g.occupied) {
      const s = g.occupied.state
      const f = [-Math.sin(s.yaw), -Math.cos(s.yaw)]
      return { x: s.x, z: s.z, vx: f[0] * s.u, vz: f[1] * s.u, speed: Math.abs(s.u) }
    }
    return { x: g.player.x, z: g.player.z, vx: g.player.vx, vz: g.player.vz, speed: g.player.moveSpeed }
  }

  spawn(role: 'chase' | 'block'): void {
    const g = this.g
    const t = this.target()
    const roads = g.world.roadsForTraffic
    for (let i = 0; i < 20; i++) {
      const r = roads[Math.floor(Math.random() * roads.length)]
      const along = r.from + Math.random() * (r.to - r.from)
      const x = r.axis === 'x' ? r.at : along
      const z = r.axis === 'x' ? along : r.at
      const d = Math.hypot(x - t.x, z - t.z)
      if (d < 110 || d > 210) continue
      if (surfaceAt(x, z) !== 'road') continue
      const v = new Vehicle('patrol')
      v.ai = true
      v.id = `patrol${Math.floor(Math.random() * 1e6)}`
      v.place(x, z, Math.atan2(-(t.x - x), -(t.z - z)))
      g.addVehicle(v)
      this.cars.push({ v, role, shootT: 1.5, stuckT: 0, reverseT: 0, age: 0 })
      return
    }
  }

  update(dt: number): void {
    const g = this.g
    const s = g.state
    if (s.heat === 0) {
      if (this.cars.length) {
        this.clearT += dt
        if (this.clearT > 1.5) {
          this.clear()
          this.clearT = 0
        }
      }
      this.arrestT = 0
      return
    }
    this.clearT = 0
    const want = s.heat
    this.spawnCool -= dt
    if (this.cars.length < want && this.spawnCool <= 0) {
      this.spawnCool = 0.4
      this.spawn(this.cars.length === 0 ? 'chase' : 'block')
    }
    const t = this.target()
    let seen = false
    let anyContact = false
    for (const c of this.cars) {
      const v = c.v
      c.age += dt
      const dx = t.x - v.x
      const dz = t.z - v.z
      const dist = Math.hypot(dx, dz)
      let px = t.x
      let pz = t.z
      if (c.role === 'block' && t.speed > 4) {
        const k = Math.min(30, 12 + dist * 0.2)
        px += (t.vx / t.speed) * k
        pz += (t.vz / t.speed) * k
      }
      const desiredYaw = Math.atan2(-(px - v.x), -(pz - v.z))
      let err = wrap(desiredYaw - v.state.yaw)
      const sy = Math.sin(v.state.yaw)
      const cy = Math.cos(v.state.yaw)
      const fx = -sy
      const fz = -cy
      const ray = g.world.grid.raycast(v.x, 0.6, v.z, fx, 0, fz, 14)
      if (ray && ray.t < 9) {
        const l = g.world.grid.raycast(v.x, 0.6, v.z, -Math.sin(v.state.yaw + 0.6), 0, -Math.cos(v.state.yaw + 0.6), 14)
        const r = g.world.grid.raycast(v.x, 0.6, v.z, -Math.sin(v.state.yaw - 0.6), 0, -Math.cos(v.state.yaw - 0.6), 14)
        const lt = l ? l.t : 99
        const rt = r ? r.t : 99
        err = lt > rt ? 0.9 : -0.9
      }
      const inp: CarInput = { throttle: 0, brake: 0, steer: Math.max(-1, Math.min(1, err * 1.6)), handbrake: false }
      const speed = v.state.u
      let cruise = 26
      if (s.heat === 1) cruise = Math.min(20, Math.max(6, t.speed + 4))
      if (dist < 10 && s.heat < 3) cruise = Math.min(cruise, t.speed * 0.9)
      if (s.heat >= 3 && dist < 110) cruise = Math.min(cruise, 2.5 + Math.sqrt(9 * Math.max(0, dist - 4)))
      if (Math.abs(err) > 1) cruise = Math.min(cruise, 8)
      if (c.reverseT > 0) {
        c.reverseT -= dt
        inp.throttle = -1
        inp.steer = -inp.steer
      } else if (speed < cruise) inp.throttle = 1
      else inp.brake = Math.min(1, 0.4 + (speed - cruise) * 0.2)
      if (dist < 6 && s.heat < 3) {
        inp.throttle = 0
        inp.brake = speed > 2 ? 0.8 : 0
      }
      if (s.heat >= 3 && dist < 4.5) {
        inp.throttle = 0
        inp.brake = speed > 1 ? 0.9 : 0
      }
      if (v.speed < 1.2 && c.reverseT <= 0 && dist > 8) {
        c.stuckT += dt
        if (c.stuckT > 1.6) {
          c.reverseT = 1.1
          c.stuckT = 0
        }
      } else c.stuckT = Math.max(0, c.stuckT - dt)
      v.step(dt, inp, surfaceAt(v.x, v.z), g.world.grid)
      v.lightsOn = true
      ;(v.rig as unknown as { setSiren(t: number, on: boolean): void }).setSiren(g.time, true)
      if (dist < 85 && !g.world.grid.segmentBlocked(v.x, v.z, t.x, t.z, 1.2)) seen = true
      if (dist > 380) {
        v.place(t.x + (Math.random() - 0.5) * 200, t.z + 160, 0)
      }
      if (s.heat >= 3) {
        if (dist < 5 && t.speed < 9) anyContact = true
        if (dist < 45 && !g.world.grid.segmentBlocked(v.x, v.z, t.x, t.z, 1.3)) {
          c.shootT -= dt
          if (c.shootT <= 0) {
            c.shootT = 0.9
            if (Math.random() < 0.32) {
              if (g.occupied) {
                g.occupied.takeImpact(5)
                g.player.hurt(2, 'police')
              } else g.player.hurt(7, 'police')
            }
            g.audio.shot(0.5)
          }
        }
      }
    }
    if (seen) this.unseenT = 0
    else this.unseenT += dt
    if (s.heat === 1) {
      this.followT += dt
      if (this.followT >= 45) {
        s.heat = 0
        g.ui.toast('The patrol car loses interest', 'info')
      }
    } else if (this.unseenT >= 60) {
      s.heat = 0
      g.ui.toast('You lost the police', 'good')
    }
    if (anyContact) {
      this.arrestT += dt
      if (this.arrestT > 1.2) {
        this.arrestT = 0
        g.policeBust('arrested')
      }
    } else this.arrestT = Math.max(0, this.arrestT - dt)
  }
}
