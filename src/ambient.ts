import * as THREE from 'three'
import type { Game } from './game'
import { PedRig, buildPed } from './models_char'
import { Vehicle } from './vehicle'
import { HIGHWAY_Z, PLAZA_X, X_LINES, Z_LINES } from './world'

export interface Ped {
  id: number
  rig: PedRig
  x: number
  z: number
  yaw: number
  loop: number
  s: number
  dir: number
  speed: number
  down: boolean
  downT: number
  fleeT: number
  lateral: number
}

interface TrafficAI {
  v: Vehicle
  axis: 'x' | 'z'
  at: number
  dir: number
  cruise: number
  speed: number
  hold: number
  lastCross: number
  highway: boolean
}

export class Ambient {
  g: Game
  peds: Ped[] = []
  traffic: TrafficAI[] = []
  group = new THREE.Group()
  nextId = 1
  pedTarget = 26
  trafficTarget = 12
  timer = 0
  enabled = true

  constructor(g: Game) {
    this.g = g
    g.scene.add(this.group)
  }

  private focus(): { x: number; z: number } {
    const g = this.g
    return g.occupied ? { x: g.occupied.x, z: g.occupied.z } : { x: g.player.x, z: g.player.z }
  }

  loopPos(loop: number, s: number, lateral: number): { x: number; z: number; yaw: number } {
    const L = this.g.world.pedLoops[loop]
    const w = L.x1 - L.x0
    const d = L.z1 - L.z0
    const P = 2 * (w + d)
    let t = ((s % P) + P) % P
    let x: number
    let z: number
    let yaw: number
    if (t < w) { x = L.x0 + t; z = L.z0 + lateral; yaw = -Math.PI / 2 }
    else if ((t -= w) < d) { x = L.x1 - lateral; z = L.z0 + t; yaw = Math.PI }
    else if ((t -= d) < w) { x = L.x1 - t; z = L.z1 - lateral; yaw = Math.PI / 2 }
    else { t -= w; x = L.x0 + lateral; z = L.z1 - t; yaw = 0 }
    return { x, z, yaw }
  }

  spawnPed(): void {
    const f = this.focus()
    const loops = this.g.world.pedLoops
    const cand: number[] = []
    loops.forEach((l, i) => {
      const cx = (l.x0 + l.x1) / 2
      const cz = (l.z0 + l.z1) / 2
      const d = Math.hypot(cx - f.x, cz - f.z)
      if (d > 50 && d < 170) cand.push(i)
    })
    if (!cand.length) return
    const loop = cand[Math.floor(Math.random() * cand.length)]
    const L = loops[loop]
    const P = 2 * (L.x1 - L.x0 + L.z1 - L.z0)
    const id = this.nextId++
    const rig = buildPed(id)
    this.group.add(rig.group)
    const ped: Ped = { id, rig, x: 0, z: 0, yaw: 0, loop, s: Math.random() * P, dir: Math.random() < 0.5 ? 1 : -1, speed: 1.1 + Math.random() * 0.5, down: false, downT: 0, fleeT: 0, lateral: Math.random() * 0.8 }
    const p = this.loopPos(loop, ped.s, ped.lateral)
    ped.x = p.x
    ped.z = p.z
    this.peds.push(ped)
  }

  removePed(i: number): void {
    this.group.remove(this.peds[i].rig.group)
    this.peds.splice(i, 1)
  }

  downPed(p: Ped, scareRadius = 45): void {
    if (p.down) return
    p.down = true
    p.downT = 0
    p.rig.fall()
    this.g.blood.spawn(p.rig.group)
    this.scare(p.x, p.z, scareRadius)
  }

  scare(x: number, z: number, r: number): void {
    for (const p of this.peds) {
      if (p.down) continue
      if (Math.hypot(p.x - x, p.z - z) < r) {
        p.fleeT = 6
        const cur = this.loopPos(p.loop, p.s, p.lateral)
        const next = this.loopPos(p.loop, p.s + 1, p.lateral)
        const away = (next.x - cur.x) * (p.x - x) + (next.z - cur.z) * (p.z - z)
        p.dir = away >= 0 ? 1 : -1
      }
    }
  }

  spawnCar(): void {
    const f = this.focus()
    const world = this.g.world
    const roads = world.roadsForTraffic.filter((r) => !(r.axis === 'x' && r.at === PLAZA_X))
    for (let tries = 0; tries < 12; tries++) {
      const r = roads[Math.floor(Math.random() * roads.length)]
      const highway = r.at === HIGHWAY_Z - 4 || r.at === HIGHWAY_Z + 4
      const dir = highway ? (r.at < HIGHWAY_Z ? -1 : 1) : Math.random() < 0.5 ? 1 : -1
      const along = r.from + Math.random() * (r.to - r.from)
      const lane = highway ? r.at : r.axis === 'x' ? r.at - 3.3 * dir : r.at + 3.3 * dir
      const x = r.axis === 'x' ? lane : along
      const z = r.axis === 'x' ? along : lane
      const d = Math.hypot(x - f.x, z - f.z)
      if (d < 90 || d > 230) continue
      if (this.g.vehicles.some((v) => Math.hypot(v.x - x, v.z - z) < 12)) continue
      const color = [0xb8392e, 0x2f5d8a, 0xd7d3c7, 0x3d3f44, 0x6b8e5a, 0xe0b73a, 0x8a5a9a][Math.floor(Math.random() * 7)]
      const v = new Vehicle('traffic', Math.random() < 0.4 ? color | 1 : color & ~1)
      v.ai = true
      v.id = `traffic${this.nextId++}`
      let yaw: number
      if (r.axis === 'x') yaw = dir > 0 ? Math.PI : 0
      else yaw = dir > 0 ? -Math.PI / 2 : Math.PI / 2
      v.place(x, z, yaw)
      this.g.addVehicle(v)
      const cruise = highway ? 22 + Math.random() * 6 : 9 + Math.random() * 5
      this.traffic.push({ v, axis: r.axis, at: highway ? r.at : r.at, dir, cruise, speed: cruise, hold: 0, lastCross: -1, highway })
      return
    }
  }

  removeCar(i: number): void {
    const t = this.traffic[i]
    this.g.removeVehicle(t.v)
    this.traffic.splice(i, 1)
  }

  laneFor(t: TrafficAI): number {
    if (t.highway) return t.at
    return t.axis === 'x' ? t.at - 3.3 * t.dir : t.at + 3.3 * t.dir
  }

  baseYaw(t: TrafficAI): number {
    if (t.axis === 'x') return t.dir > 0 ? Math.PI : 0
    return t.dir > 0 ? -Math.PI / 2 : Math.PI / 2
  }

  update(dt: number): void {
    if (!this.enabled) return
    const g = this.g
    const f = this.focus()
    this.timer -= dt
    if (this.timer <= 0) {
      this.timer = 0.4
      if (this.peds.length < this.pedTarget) this.spawnPed()
      if (this.traffic.length < this.trafficTarget) this.spawnCar()
    }
    const lukeX = g.player.x
    const lukeZ = g.player.z
    for (let i = this.peds.length - 1; i >= 0; i--) {
      const p = this.peds[i]
      if (p.down) {
        p.downT += dt
        if (p.downT > 12) this.removePed(i)
        continue
      }
      const dd = Math.hypot(p.x - f.x, p.z - f.z)
      if (dd > 240) {
        this.removePed(i)
        continue
      }
      p.fleeT = Math.max(0, p.fleeT - dt)
      const sp = p.fleeT > 0 ? 4.5 : p.speed
      p.s += p.dir * sp * dt
      const pos = this.loopPos(p.loop, p.s, p.lateral)
      const ndx = pos.x - p.x
      const ndz = pos.z - p.z
      p.x = pos.x
      p.z = pos.z
      if (Math.abs(ndx) + Math.abs(ndz) > 0.0001) p.yaw = Math.atan2(-ndx, -ndz)
      p.rig.group.position.set(p.x, 0.15, p.z)
      p.rig.group.rotation.y = p.yaw
      p.rig.update(dt, sp)
      for (const v of g.vehicles) {
        const sv = v.speed
        if (sv < 1.5) continue
        const sy = Math.sin(v.yaw)
        const cy = Math.cos(v.yaw)
        for (const o of v.offsets) {
          const dx = p.x - (v.x - sy * o)
          const dz = p.z - (v.z - cy * o)
          const dist = Math.hypot(dx, dz)
          if (dist < v.radius + 0.4) {
            if (v.occupied && sv > 40 / 3.6) {
              this.downPed(p, 40)
              g.police.raise(1, 'pedestrian struck')
              g.ui.toast('You hit a pedestrian', 'bad')
            } else if (v.occupied) {
              p.fleeT = 4
              p.x += dx * 0.2
              p.z += dz * 0.2
            }
            break
          }
        }
        if (p.down) break
      }
      if (v2(p.x - lukeX, p.z - lukeZ) < 25 && g.combat.flashT > 0) this.scare(p.x, p.z, 30)
    }

    for (let i = this.traffic.length - 1; i >= 0; i--) {
      const t = this.traffic[i]
      const v = t.v
      const d = Math.hypot(v.x - f.x, v.z - f.z)
      if (d > 260) {
        this.removeCar(i)
        continue
      }
      const s = v.state
      t.hold = Math.max(0, t.hold - dt)
      const fwdX = -Math.sin(s.yaw)
      const fwdZ = -Math.cos(s.yaw)
      let blocked = v.driverDead || t.hold > 0
      if (!blocked) {
        const look = 6 + t.speed * 1.3
        const check = (ox: number, oz: number, rr: number): boolean => {
          const dx = ox - s.x
          const dz = oz - s.z
          const along = dx * fwdX + dz * fwdZ
          const lat = Math.abs(-dx * fwdZ + dz * fwdX)
          return along > 1 && along < look && lat < 1.9 + rr
        }
        for (const o of g.vehicles) {
          if (o === v) continue
          if (check(o.x, o.z, o.radius)) {
            blocked = true
            break
          }
        }
        if (!blocked && check(lukeX, lukeZ, 0.4)) blocked = true
        if (!blocked) for (const p of this.peds) if (!p.down && check(p.x, p.z, 0.4)) { blocked = true; break }
      }
      const target = blocked ? 0 : t.cruise
      const acc = target > t.speed ? 3.5 : -14
      t.speed = Math.max(0, t.speed + Math.sign(target - t.speed) * Math.min(Math.abs(target - t.speed), Math.abs(acc) * dt))
      const lane = this.laneFor(t)
      const lateralErr = t.axis === 'x' ? s.x - lane : s.z - lane
      const sign = t.axis === 'x' ? (t.dir > 0 ? -1 : 1) : t.dir > 0 ? 1 : -1
      const desired = this.baseYaw(t) + THREE.MathUtils.clamp(lateralErr * 0.18 * sign, -0.9, 0.9)
      let diff = desired - s.yaw
      while (diff > Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      s.yaw += THREE.MathUtils.clamp(diff, -2.6 * dt, 2.6 * dt)
      s.x += -Math.sin(s.yaw) * t.speed * dt
      s.z += -Math.cos(s.yaw) * t.speed * dt
      s.u = t.speed
      s.v = 0
      s.omega = diff * 2
      s.steer = THREE.MathUtils.clamp(diff * 0.5, -0.4, 0.4)
      s.ax = 0
      v.braking = blocked && t.speed > 0.5
      v.lightsOn = g.isNight
      if (!t.highway && !v.driverDead) this.maybeTurn(t)
      else if ((t.dir > 0 && s.x > 480) || (t.dir < 0 && s.x < -480)) this.removeCar(i)
      const col = g.world.grid.pushOut(s.x, s.z, 1, TMP)
      if (col.hit) {
        s.x += col.x
        s.z += col.z
        t.hold = 1
      }
      v.sync(dt)
    }
  }

  private maybeTurn(t: TrafficAI): void {
    const s = t.v.state
    const lines = t.axis === 'x' ? Z_LINES : X_LINES
    const pos = t.axis === 'x' ? s.z : s.x
    for (const l of lines) {
      if (Math.abs(pos - l) < 1.2 && t.lastCross !== l) {
        t.lastCross = l
        const r = Math.random()
        if (r < 0.62) return
        const right = r < 0.81
        const newAxis: 'x' | 'z' = t.axis === 'x' ? 'z' : 'x'
        const newDir = t.axis === 'x' ? (right ? -t.dir : t.dir) : right ? t.dir : -t.dir
        const along = t.axis === 'x' ? s.x : s.z
        const lo = newAxis === 'z' ? X_LINES[0] : Z_LINES[0]
        const hi = newAxis === 'z' ? X_LINES[X_LINES.length - 1] : Z_LINES[Z_LINES.length - 1]
        if ((newDir > 0 && along > hi - 25) || (newDir < 0 && along < lo + 25)) return
        if (newAxis === 'x' && l === PLAZA_X) return
        t.axis = newAxis
        t.at = l
        t.dir = newDir
        t.lastCross = -99999
        return
      }
    }
    if (t.axis === 'x' && (s.z < Z_LINES[0] - 5 || s.z > Z_LINES[Z_LINES.length - 1] + 5)) t.dir = -t.dir
    if (t.axis === 'z' && (s.x < X_LINES[0] - 5 || s.x > X_LINES[X_LINES.length - 1] + 5)) t.dir = -t.dir
  }

  clear(): void {
    for (let i = this.peds.length - 1; i >= 0; i--) this.removePed(i)
    for (let i = this.traffic.length - 1; i >= 0; i--) this.removeCar(i)
  }
}

import { Push } from './colliders'
const TMP: Push = { x: 0, z: 0, nx: 0, nz: 0, hit: false, depth: 0, col: null }

function v2(a: number, b: number): number {
  return Math.hypot(a, b)
}
