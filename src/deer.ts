import * as THREE from 'three'
import type { Game } from './game'
import { DEER_ROLES, DeerRole, HARVEST_SECONDS, NON_VITAL_FRACTION, WeaponDef, ZONES, ZoneDef, payoutFor, payoutPct } from './data'
import { Carcass } from './state'
import { DeerRig, buildDeer } from './models_char'
import { Push } from './colliders'

export type DeerState = 'graze' | 'alert' | 'flee' | 'lured'
export type HitZone = 'head' | 'chest' | 'gut' | 'leg'

export interface Deer {
  id: number
  role: DeerRole
  zone: ZoneDef
  rig: DeerRig
  x: number
  z: number
  yaw: number
  hp: number
  maxHp: number
  state: DeerState
  stateT: number
  speed: number
  wounded: boolean
  shotgun: boolean
  fledAtKill: boolean
  dead: boolean
  deadT: number
  harvested: boolean
  roadkill: boolean
  tx: number
  tz: number
  wanderT: number
  anim: number
  scale: number
  lureX: number
  lureZ: number
  payout: number
  pct: number
}

const tmp: Push = { x: 0, z: 0, nx: 0, nz: 0, hit: false, depth: 0, col: null }

export function isDawnDusk(h: number): boolean {
  return (h >= 5 && h < 8) || (h >= 18 && h < 21)
}

export class DeerSystem {
  g: Game
  group = new THREE.Group()
  list: Deer[] = []
  away: Record<string, number> = { low: 0, ridge: 0, cedar: 0 }
  callUsed: Record<string, boolean> = { low: false, ridge: false, cedar: false }
  inZone: string | null = null
  nextId = 1
  lastShotT = -100
  clock = 0

  constructor(g: Game) {
    this.g = g
    g.scene.add(this.group)
  }

  clear(): void {
    for (const d of this.list) {
      this.group.remove(d.rig.group)
    }
    this.list = []
  }

  spawnAll(): void {
    this.clear()
    for (const z of ZONES) this.spawnHerd(z)
    this.away = { low: 0, ridge: 0, cedar: 0 }
    this.callUsed = { low: false, ridge: false, cedar: false }
  }

  spawnHerd(zone: ZoneDef): void {
    const px = this.g.player.x
    const pz = this.g.player.z
    for (const role of zone.herd) {
      let x = zone.x
      let z = zone.z
      for (let tries = 0; tries < 30; tries++) {
        const a = Math.random() * Math.PI * 2
        const r = Math.sqrt(Math.random()) * (zone.r - 12)
        x = zone.x + Math.cos(a) * r
        z = zone.z + Math.sin(a) * r
        const p = this.g.world.grid.pushOut(x, z, 1.2, tmp)
        if (!p.hit && Math.hypot(x - px, z - pz) > 45) break
      }
      this.add(role, zone, x, z)
    }
  }

  add(role: DeerRole, zone: ZoneDef, x: number, z: number): Deer {
    const def = DEER_ROLES[role]
    const rig = buildDeer(role)
    const d: Deer = {
      id: this.nextId++,
      role,
      zone,
      rig,
      x,
      z,
      yaw: Math.random() * Math.PI * 2,
      hp: def.hp,
      maxHp: def.hp,
      state: 'graze',
      stateT: 0,
      speed: 0,
      wounded: false,
      shotgun: false,
      fledAtKill: false,
      dead: false,
      deadT: 0,
      harvested: false,
      roadkill: false,
      tx: x,
      tz: z,
      wanderT: Math.random() * 3,
      anim: Math.random() * 10,
      scale: role === 'doe' ? 0.88 : role === 'young' ? 0.95 : role === 'mature' ? 1.05 : 1.15,
      lureX: 0,
      lureZ: 0,
      payout: 0,
      pct: 100,
    }
    this.group.add(rig.group)
    rig.group.position.set(x, 0, z)
    rig.group.rotation.y = d.yaw
    this.list.push(d)
    return d
  }

  alive(zoneId: string): Deer[] {
    return this.list.filter((d) => d.zone.id === zoneId && !d.dead)
  }

  bodies(): Deer[] {
    return this.list.filter((d) => d.dead && !d.harvested && !d.roadkill)
  }

  nearestBody(x: number, z: number, r: number): Deer | null {
    let best: Deer | null = null
    let bd = r
    for (const d of this.bodies()) {
      const dist = Math.hypot(d.x - x, d.z - z)
      if (dist < bd) {
        bd = dist
        best = d
      }
    }
    return best
  }

  shot(x: number, z: number, extra: number): void {
    this.lastShotT = this.clock
    for (const zone of ZONES) {
      const dist = Math.hypot(x - zone.x, z - zone.z)
      if (dist < zone.r + extra) for (const d of this.alive(zone.id)) this.startFlee(d)
    }
  }

  spookZone(zoneId: string): void {
    for (const d of this.alive(zoneId)) this.startFlee(d)
  }

  startFlee(d: Deer): void {
    if (d.dead) return
    d.state = 'flee'
    d.stateT = 0
  }

  useCall(): string {
    const p = this.g.player
    const zone = ZONES.find((z) => Math.hypot(p.x - z.x, p.z - z.z) < z.r)
    if (!zone) return 'The call only works inside a hunt zone.'
    if (this.callUsed[zone.id]) return `Already used in ${zone.name} this visit.`
    this.callUsed[zone.id] = true
    let n = 0
    for (const d of this.alive(zone.id)) {
      if (d.state !== 'graze') continue
      const dx = p.x - d.x
      const dz = p.z - d.z
      const dist = Math.hypot(dx, dz)
      if (dist < 6) continue
      const step = Math.min(30, dist - 5)
      d.lureX = d.x + (dx / dist) * step
      d.lureZ = d.z + (dz / dist) * step
      d.state = 'lured'
      d.stateT = 0
      n++
    }
    return n ? `${n} deer turn toward the call.` : 'Nothing is grazing close enough to answer.'
  }

  hitPoints(d: Deer): Array<{ zone: HitZone; x: number; y: number; z: number; r: number }> {
    const sy = Math.sin(d.yaw)
    const cy = Math.cos(d.yaw)
    const fx = -sy
    const fz = -cy
    const rx = cy
    const rz = -sy
    const s = d.scale
    const pt = (zone: HitZone, f: number, side: number, y: number, r: number) => ({ zone, x: d.x + fx * f * s + rx * side * s, y: y * s, z: d.z + fz * f * s + rz * side * s, r: r * s })
    if (d.dead) return []
    return [
      pt('head', 1.15, 0, 1.55, 0.2),
      pt('chest', 0.38, 0, 1.08, 0.36),
      pt('gut', -0.42, 0, 1.05, 0.36),
      pt('leg', 0.58, -0.14, 0.45, 0.17),
      pt('leg', 0.58, 0.14, 0.45, 0.17),
      pt('leg', -0.58, -0.14, 0.45, 0.17),
      pt('leg', -0.58, 0.14, 0.45, 0.17),
    ]
  }

  applyHit(d: Deer, zone: HitZone, w: WeaponDef, pellets = 1): { killed: boolean; dmg: number } {
    if (d.dead) return { killed: false, dmg: 0 }
    const vital = zone === 'head' || zone === 'chest'
    let dmg: number
    if (w.pellets > 1) dmg = w.vital
    else if (vital) dmg = w.vital
    else dmg = w.vital * NON_VITAL_FRACTION[zone === 'gut' ? 'gut' : 'leg']
    if (w.id === 'shotgun') d.shotgun = true
    const fleeing = d.state === 'flee'
    d.hp -= dmg
    void pellets
    if (d.hp <= 0) {
      d.hp = 0
      d.dead = true
      d.deadT = 0
      d.fledAtKill = fleeing
      const pct = payoutPct(d.wounded, fleeing, d.shotgun)
      d.pct = pct
      d.payout = payoutFor(DEER_ROLES[d.role].payout, pct)
      d.rig.setDead()
      d.speed = 0
      return { killed: true, dmg }
    }
    d.wounded = true
    this.startFlee(d)
    return { killed: false, dmg }
  }

  runOver(d: Deer): void {
    if (d.dead) return
    d.dead = true
    d.roadkill = true
    d.deadT = 170
    d.rig.setDead()
    this.spookZone(d.zone.id)
  }

  carcassFrom(d: Deer): Carcass {
    return {
      id: this.g.state.nextId++,
      role: d.role,
      base: DEER_ROLES[d.role].payout,
      pct: d.pct,
      payout: d.payout,
      wounded: d.wounded,
      fled: d.fledAtKill,
      shotgun: d.shotgun,
      zone: d.zone.id,
    }
  }

  update(dt: number): void {
    this.clock += dt
    const g = this.g
    const p = g.player
    const lx = g.occupied ? g.occupied.x : p.x
    const lz = g.occupied ? g.occupied.z : p.z
    const scent = g.state.scentLeft > 0 ? 0.5 : 1
    const walkR = 8 * scent
    const sprintR = 18 * scent
    const carR = 38 * scent
    const here = ZONES.find((z) => Math.hypot(lx - z.x, lz - z.z) < z.r)?.id ?? null
    if (here !== this.inZone) {
      if (this.inZone) this.callUsed[this.inZone] = false
      this.inZone = here
    }
    const hour = g.state.time
    const resetAfter = isDawnDusk(hour) ? 120 : 180
    for (const zone of ZONES) {
      const inside = Math.hypot(lx - zone.x, lz - zone.z) < zone.r
      const living = this.alive(zone.id).length
      if (living === 0 && !inside) {
        this.away[zone.id] += dt
        if (this.away[zone.id] >= resetAfter) {
          this.away[zone.id] = 0
          for (const d of this.list.filter((q) => q.zone.id === zone.id && !q.harvested && q.dead)) d.deadT = 9999
          this.spawnHerd(zone)
        }
      } else this.away[zone.id] = 0
    }
    const moving = g.occupied ? g.occupied.speed > 2 : p.moveSpeed > 0.5
    for (let i = this.list.length - 1; i >= 0; i--) {
      const d = this.list[i]
      const g3 = d.rig.group
      if (d.dead) {
        d.deadT += dt
        if (d.deadT > 180) {
          this.group.remove(g3)
          this.list.splice(i, 1)
        }
        continue
      }
      const dx = lx - d.x
      const dz = lz - d.z
      const dist = Math.hypot(dx, dz)
      d.stateT += dt
      d.anim += dt
      let moveSpeed = 0
      let hear = 0
      if (g.occupied) hear = moving ? carR : 0
      else if (p.crouch) hear = 0
      else if (p.sprinting) hear = sprintR
      else if (p.moveSpeed > 0.5) hear = walkR
      const sightRange = p.crouch && !g.occupied ? 28 : 55
      const sees = dist < sightRange && !g.world.grid.segmentBlocked(d.x, d.z, lx, lz, 1.3)
      switch (d.state) {
        case 'graze': {
          d.wanderT -= dt
          if (d.wanderT <= 0) {
            d.wanderT = 4 + Math.random() * 5
            const a = Math.random() * Math.PI * 2
            const r = 3 + Math.random() * 8
            d.tx = d.x + Math.cos(a) * r
            d.tz = d.z + Math.sin(a) * r
            if (Math.hypot(d.tx - d.zone.x, d.tz - d.zone.z) > d.zone.r - 6) {
              d.tx = d.zone.x + (d.zone.x - d.x) * 0.1
              d.tz = d.zone.z + (d.zone.z - d.z) * 0.1
            }
          }
          const tdx = d.tx - d.x
          const tdz = d.tz - d.z
          const td = Math.hypot(tdx, tdz)
          if (td > 0.8 && d.wanderT > 1.5) {
            moveSpeed = 0.7
            this.turnToward(d, Math.atan2(-tdx, -tdz), dt, 2)
          }
          if ((hear > 0 && dist < hear) || (dist < (p.crouch ? 12 : 26) && sees && !g.occupied)) {
            d.state = 'alert'
            d.stateT = 0
          }
          break
        }
        case 'lured': {
          const tdx = d.lureX - d.x
          const tdz = d.lureZ - d.z
          const td = Math.hypot(tdx, tdz)
          this.turnToward(d, Math.atan2(-tdx, -tdz), dt, 4)
          moveSpeed = 3
          if (td < 2 || d.stateT > 14) {
            d.state = 'alert'
            d.stateT = 0
          }
          break
        }
        case 'alert': {
          this.turnToward(d, Math.atan2(-dx, -dz), dt, 5)
          if (d.stateT >= 1.5) {
            if (sees || dist < 25) this.startFlee(d)
            else {
              d.state = 'graze'
              d.stateT = 0
            }
          }
          break
        }
        case 'flee': {
          let ang = Math.atan2(dx, dz)
          const zd = Math.hypot(d.x - d.zone.x, d.z - d.zone.z)
          if (zd > d.zone.r - 7) {
            const toC = Math.atan2(d.x - d.zone.x, d.z - d.zone.z)
            let diff = toC - ang
            while (diff > Math.PI) diff -= Math.PI * 2
            while (diff < -Math.PI) diff += Math.PI * 2
            ang += diff * Math.min(1, (zd - (d.zone.r - 7)) / 6)
          }
          this.turnToward(d, ang, dt, 7)
          moveSpeed = DEER_ROLES[d.role].flee
          if (d.stateT >= 8) {
            if (dist > 40 && this.clock - this.lastShotT > 8) {
              d.state = 'graze'
              d.stateT = 0
            } else d.stateT = 5
          }
          break
        }
      }
      d.speed += (moveSpeed - d.speed) * Math.min(1, dt * 6)
      const f = -Math.sin(d.yaw)
      const fz = -Math.cos(d.yaw)
      d.x += f * d.speed * dt
      d.z += fz * d.speed * dt
      const zr = Math.hypot(d.x - d.zone.x, d.z - d.zone.z)
      if (zr > d.zone.r - 1) {
        d.x = d.zone.x + ((d.x - d.zone.x) / zr) * (d.zone.r - 1)
        d.z = d.zone.z + ((d.z - d.zone.z) / zr) * (d.zone.r - 1)
      }
      const pp = g.world.grid.pushOut(d.x, d.z, 0.55, tmp)
      if (pp.hit) {
        d.x += pp.x
        d.z += pp.z
      }
      for (const v of g.vehicles) {
        if (v.speed < 4 || !v.occupied) continue
        if (Math.hypot(v.x - d.x, v.z - d.z) < 2.4) this.runOver(d)
      }
      g3.position.set(d.x, 0, d.z)
      g3.rotation.y = d.yaw
      d.rig.update(dt, d.speed, d.state, d.anim)
    }
  }

  private turnToward(d: Deer, target: number, dt: number, rate: number): void {
    let diff = target - d.yaw
    while (diff > Math.PI) diff -= Math.PI * 2
    while (diff < -Math.PI) diff += Math.PI * 2
    d.yaw += Math.max(-rate * dt, Math.min(rate * dt, diff))
  }
}

export const HARVEST_TIME = HARVEST_SECONDS
