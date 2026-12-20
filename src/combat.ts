import * as THREE from 'three'
import type { Game } from './game'
import { WEAPONS, WeaponDef, ZONES } from './data'
import { WeaponState } from './state'
import { Deer, HitZone } from './deer'
import { isCity, zoneAt } from './world'
import { Vehicle } from './vehicle'
import { Ped } from './ambient'

export type RayHit =
  | { type: 'world'; t: number }
  | { type: 'deer'; t: number; deer: Deer; zone: HitZone }
  | { type: 'ped'; t: number; ped: Ped }
  | { type: 'occupant'; t: number; v: Vehicle; seat: NonNullable<ReturnType<Vehicle['cabinHit']>> }
  | { type: 'vehicle'; t: number; v: Vehicle }

function raySphere(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, cx: number, cy: number, cz: number, r: number): number | null {
  const lx = ox - cx
  const ly = oy - cy
  const lz = oz - cz
  const b = lx * dx + ly * dy + lz * dz
  const c = lx * lx + ly * ly + lz * lz - r * r
  const disc = b * b - c
  if (disc < 0) return null
  const s = Math.sqrt(disc)
  let t = -b - s
  if (t < 0) t = -b + s
  return t < 0 ? null : t
}

function rayCylinder(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, cx: number, cz: number, r: number, y0: number, y1: number): number | null {
  const fx = ox - cx
  const fz = oz - cz
  const a = dx * dx + dz * dz
  if (a < 1e-9) return null
  const b = 2 * (fx * dx + fz * dz)
  const c = fx * fx + fz * fz - r * r
  const disc = b * b - 4 * a * c
  if (disc < 0) return null
  const s = Math.sqrt(disc)
  let t = (-b - s) / (2 * a)
  if (t < 0) t = (-b + s) / (2 * a)
  if (t < 0) return null
  const y = oy + dy * t
  if (y < y0 || y > y1) return null
  return t
}

export class Combat {
  g: Game
  cooldown = 0
  reloadT = 0
  reloading = false
  noSpread = false
  tracers: Array<{ line: THREE.Line; life: number }> = []
  puffs: Array<{ mesh: THREE.Mesh; life: number }> = []
  flash: THREE.PointLight
  flashT = 0
  recoil = 0
  lastHit: RayHit | null = null
  shots = 0
  private puffMat = new THREE.MeshBasicMaterial({ color: 0xcdbd9b, transparent: true, opacity: 0.8, depthWrite: false })
  private bloodMat = new THREE.MeshBasicMaterial({ color: 0xb3261e, transparent: true, opacity: 0.9, depthWrite: false })
  private lineMat = new THREE.LineBasicMaterial({ color: 0xfff1b8, transparent: true, opacity: 0.9 })

  constructor(g: Game) {
    this.g = g
    this.flash = new THREE.PointLight(0xffd9a0, 0, 14, 2)
    g.scene.add(this.flash)
  }

  def(): WeaponDef | null {
    const c = this.g.state.current
    return c ? WEAPONS[c] : null
  }

  ws(): WeaponState | null {
    const c = this.g.state.current
    return c ? this.g.state.weapons.find((w) => w.id === c) ?? null : null
  }

  reserve(def: WeaponDef): number {
    return this.g.state.reserve[def.ammo]
  }

  startReload(): void {
    const def = this.def()
    const ws = this.ws()
    if (!def || !ws || this.reloading) return
    if (ws.mag >= def.mag) return
    if (this.reserve(def) <= 0) {
      this.g.ui.toast('No spare ammo', 'bad')
      return
    }
    this.reloading = true
    this.reloadT = def.reload
  }

  finishReload(): void {
    const def = this.def()
    const ws = this.ws()
    this.reloading = false
    if (!def || !ws) return
    const need = def.mag - ws.mag
    const take = Math.min(need, this.reserve(def))
    ws.mag += take
    this.g.state.reserve[def.ammo] -= take
  }

  cancelReload(): void {
    this.reloading = false
    this.reloadT = 0
  }

  update(dt: number): void {
    this.cooldown = Math.max(0, this.cooldown - dt)
    this.recoil *= Math.max(0, 1 - dt * 9)
    if (this.reloading) {
      this.reloadT -= dt
      if (this.reloadT <= 0) this.finishReload()
    }
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i]
      t.life -= dt
      ;(t.line.material as THREE.LineBasicMaterial).opacity = Math.max(0, t.life * 12)
      if (t.life <= 0) {
        this.g.scene.remove(t.line)
        t.line.geometry.dispose()
        this.tracers.splice(i, 1)
      }
    }
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i]
      p.life -= dt
      p.mesh.scale.multiplyScalar(1 + dt * 2.5)
      ;(p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, p.life * 1.6)
      if (p.life <= 0) {
        this.g.scene.remove(p.mesh)
        this.puffs.splice(i, 1)
      }
    }
    this.flashT = Math.max(0, this.flashT - dt)
    this.flash.intensity = this.flashT > 0 ? 40 : 0
    const g = this.g
    if (g.mode !== 'play' || g.occupied || g.player.dead) return
    if (g.input.pressed('KeyR')) this.startReload()
    if (g.input.mouseDown(0) && (g.input.locked || g.allowUnlockedFire)) this.tryFire()
  }

  tryFire(): boolean {
    const g = this.g
    const def = this.def()
    const ws = this.ws()
    if (!def || !ws || this.cooldown > 0 || g.state.carried) return false
    if (this.reloading) return false
    if (ws.mag <= 0) {
      if (this.cooldown <= 0) {
        this.cooldown = 0.35
        g.ui.toast(this.reserve(def) > 0 ? 'Empty. Press R to reload' : 'Out of ammo', 'bad')
      }
      return false
    }
    ws.mag--
    this.cooldown = def.cycle
    this.fire(def)
    return true
  }

  fire(def: WeaponDef): void {
    const g = this.g
    const p = g.player
    this.shots++
    const origin = g.aimOrigin.clone()
    const base = g.aimDir.clone()
    const aiming = p.aiming
    let spread = def.spread * (aiming ? 1 : 7)
    if (p.moveSpeed > 0.5) spread *= 1.6
    if (p.crouch) spread *= 0.7
    if (p.stamina <= 0.5 && aiming) spread *= 3
    if (this.noSpread) spread = 0
    g.audio.shot(def.id === 'pistol' ? 0.6 : def.id === 'shotgun' ? 1.1 : 1)
    this.recoil += def.id === 'heavy' ? 0.05 : def.id === 'pistol' ? 0.015 : 0.03
    this.flashT = 0.05
    const muzzle = new THREE.Vector3(p.x - Math.sin(p.yaw) * 0.8 + Math.cos(p.yaw) * 0.25, 1.35, p.z - Math.cos(p.yaw) * 0.8 - Math.sin(p.yaw) * 0.25)
    this.flash.position.copy(muzzle)

    let hitDeer = false
    for (let i = 0; i < def.pellets; i++) {
      const d = base.clone()
      if (spread > 0) {
        d.x += (Math.random() - 0.5) * 2 * spread
        d.y += (Math.random() - 0.5) * 2 * spread
        d.z += (Math.random() - 0.5) * 2 * spread
        d.normalize()
      }
      const hit = this.cast(origin, d, def.range)
      this.lastHit = hit
      const t = hit ? hit.t : Math.min(def.range, 120)
      const end = origin.clone().addScaledVector(d, t)
      this.addTracer(muzzle, end)
      if (!hit) continue
      if (hit.type === 'deer') {
        if (def.pellets > 1 && hitDeer) continue
        hitDeer = true
        const r = g.deer.applyHit(hit.deer, hit.zone, def)
        this.addPuff(end, true)
        if (r.killed) g.ui.toast(`${hit.deer.role === 'trophy' ? 'Trophy buck' : 'Deer'} down. Hold E beside it to harvest`, 'good')
      } else if (hit.type === 'ped') {
        this.addPuff(end, true)
        g.ambient.downPed(hit.ped)
        g.police.raise(3, 'person shot')
      } else if (hit.type === 'occupant') {
        hit.v.hitOccupant(hit.seat)
        this.addPuff(end, true)
        g.police.raise(5, 'occupant killed')
      } else if (hit.type === 'vehicle') {
        this.addPuff(end, false)
        g.onVehicleShot(hit.v)
      } else this.addPuff(end, false)
    }
    g.onShotFired(def, p.x, p.z)
  }

  cast(o: THREE.Vector3, d: THREE.Vector3, maxT: number): RayHit | null {
    const g = this.g
    let best: RayHit | null = null
    const wh = g.world.grid.raycast(o.x, o.y, o.z, d.x, d.y, d.z, maxT)
    if (wh) best = { type: 'world', t: wh.t }
    if (d.y < -0.0001) {
      const tg = -o.y / d.y
      if (tg > 0 && tg < maxT && (!best || tg < best.t)) best = { type: 'world', t: tg }
    }
    for (const deer of g.deer.list) {
      if (deer.dead) continue
      if (Math.hypot(deer.x - o.x, deer.z - o.z) > maxT + 3) continue
      let bestZ: { t: number; zone: HitZone } | null = null
      for (const hp of g.deer.hitPoints(deer)) {
        const t = raySphere(o.x, o.y, o.z, d.x, d.y, d.z, hp.x, hp.y, hp.z, hp.r)
        if (t === null) continue
        const vital = hp.zone === 'head' || hp.zone === 'chest'
        if (!bestZ || t < bestZ.t - 0.05 || (Math.abs(t - bestZ.t) <= 0.05 && vital)) bestZ = { t, zone: hp.zone }
      }
      if (bestZ && bestZ.t < maxT && (!best || bestZ.t < best.t)) best = { type: 'deer', t: bestZ.t, deer, zone: bestZ.zone }
    }
    for (const ped of g.ambient.peds) {
      if (ped.down) continue
      const t = rayCylinder(o.x, o.y, o.z, d.x, d.y, d.z, ped.x, ped.z, 0.38, 0, 1.85)
      if (t !== null && t < maxT && (!best || t < best.t)) best = { type: 'ped', t, ped }
    }
    for (const v of g.vehicles) {
      if (v.occupied) continue
      if (v.ai) {
        const ray = new THREE.Raycaster(o, d, 0, best?.t ?? maxT)
        if (ray.ray.distanceSqToPoint(v.rig.group.position) < 12) {
          const seat = v.cabinHit(ray)
          if (seat) {
            best = {type:'occupant', t:seat.t, v, seat}
            continue
          }
        }
      }
      const sy = Math.sin(v.yaw)
      const cy = Math.cos(v.yaw)
      for (const off of v.offsets) {
        const t = rayCylinder(o.x, o.y, o.z, d.x, d.y, d.z, v.x - sy * off, v.z - cy * off, v.radius, 0.2, 1.6)
        if (t !== null && t < maxT && (!best || t < best.t)) best = { type: 'vehicle', t, v }
      }
    }
    return best
  }

  addTracer(a: THREE.Vector3, b: THREE.Vector3): void {
    const geo = new THREE.BufferGeometry().setFromPoints([a, b])
    const line = new THREE.Line(geo, this.lineMat.clone())
    this.g.scene.add(line)
    this.tracers.push({ line, life: 0.09 })
  }

  addPuff(p: THREE.Vector3, blood: boolean): void {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 5), blood ? this.bloodMat.clone() : this.puffMat.clone())
    m.position.copy(p)
    this.g.scene.add(m)
    this.puffs.push({ mesh: m, life: 0.6 })
  }
}

export function shotInHuntZone(x: number, z: number): boolean {
  return !!zoneAt(x, z)
}

export function cityShot(x: number, z: number): boolean {
  return isCity(x, z) && !zoneAt(x, z)
}

export const ZONE_LIST = ZONES
