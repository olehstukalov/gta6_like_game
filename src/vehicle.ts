import { markWindow, occupant } from './occupants'
import * as THREE from 'three'
import { CarInput, CarParams, CarState, makeParams, newCarState, setWorldVelocity, stepCar, worldVelocity } from './physics'
import { CarRig, buildSimpleCar, buildCharger, ChargerRig } from './models_car'
import { ColliderGrid, Push } from './colliders'
import { buildTankRig } from './tanks'
import { CarConfig, CarSpec, DEALER_CARS, BASE_KW, computeSpec } from './data'
import { Surface, BOUND } from './world'

export type VehicleKind = 'charger' | 'hatch' | 'sedan' | 'sport' | 'pickup' | 'patrol' | 'traffic' | 'tank'

export interface Impact {
  speed: number
  nx: number
  nz: number
}

const SURF: Record<Surface, { grip: number; rough: number }> = {
  road: { grip: 1, rough: 0 },
  plaza: { grip: 0.95, rough: 0.05 },
  walk: { grip: 0.95, rough: 0.05 },
  grass: { grip: 0.62, rough: 0.7 },
  forest: { grip: 0.58, rough: 1 },
  dirt: { grip: 0.8, rough: 0.35 },
}

const tmpPush: Push = { x: 0, z: 0, nx: 0, nz: 0, hit: false, depth: 0, col: null }

export class Vehicle {
  kind: VehicleKind
  label: string
  rig: CarRig
  params: CarParams
  state: CarState
  trunkSlots: number
  body = 0
  engine = 100
  private static seatedLuke: THREE.Group | undefined
  private npc?: THREE.Group
  private passenger?: THREE.Group

  get occupied(): boolean {
    return Vehicle.seatedLuke?.parent === this.rig.driverSeat
  }

  set occupied(on: boolean) {
    if (on) {
      Vehicle.seatedLuke ??= occupant(true, false, true)
      this.rig.driverSeat.add(Vehicle.seatedLuke)
    } else if (this.occupied) Vehicle.seatedLuke?.removeFromParent()
  }

  get ai(): boolean {
    return !!this.npc?.visible
  }

  set ai(on: boolean) {
    const seat = this.rig.driverSeat
    if (on && !this.npc) {
      const patrol = this.kind === 'patrol'
      this.npc = occupant(true, patrol)
      seat.add(this.npc)
      if (patrol || Math.random() < .4) {
        this.passenger = occupant(false, patrol)
        this.passenger.position.x = .8
        seat.add(this.passenger)
      }
    }
    if (this.npc) this.npc.visible = on
    if (this.passenger) this.passenger.visible = on
  }
  driverDead = false
  passengerDead = false

  // Resolve the actual window and first solid surface behind it.
  cabinHit(ray: THREE.Raycaster) {
    this.rig.group.updateWorldMatrix(true, true)
    const hits = ray.intersectObject(this.rig.group, true)
    const glass = hits[0]
    if (!glass?.object.userData.windowPane || !glass.face) return null
    for (const hit of hits.slice(1)) {
      if (hit.object === glass.object) continue
      const person = hit.object.parent
      if (person !== this.npc && person !== this.passenger) return null
      if (!person?.visible) continue
      const driver = person === this.npc
      if (driver ? this.driverDead : this.passengerDead) return null
      return {driver, t:hit.distance, pane:glass.object as THREE.Mesh, point:glass.point, normal:glass.face.normal}
    }
    return null
  }

  hitOccupant(hit: NonNullable<ReturnType<Vehicle['cabinHit']>>) {
    const person = hit.driver ? this.npc : this.passenger
    if (!person || (hit.driver ? this.driverDead : this.passengerDead)) return
    if (hit.driver) this.driverDead = true
    else this.passengerDead = true
    person.rotation.x = -.87
    person.rotation.z = hit.driver ? .29 : -.29
    markWindow(hit.pane, hit.point, hit.normal)
  }

  stolen = false
  radius: number
  offsets: number[]
  mass: number
  lightsOn = false
  braking = false
  lastImpact = 0
  spec: CarSpec | null = null
  wetness = 0
  smokeT = 0
  noDamage = false
  fade = 0
  id = ''
  surface: Surface = 'road'
  offroad = false
  stuckT = 0

  constructor(kind: VehicleKind, colorOverride?: number) {
    this.kind = kind
    this.label = kind
    if (kind === 'charger') {
      this.rig = buildCharger()
      this.trunkSlots = 4
      this.params = makeParams({ kw: 520, mass: 1760, grip: 0.62, brake100: 42, top: 286 })
      this.label = 'Charger R/T'
    } else if (kind === 'tank') {
      this.rig = buildTankRig(colorOverride ?? 0x69714d, 0x454e38)
      this.trunkSlots = 0
      this.params = makeParams({ kw: 900, mass: 42000, grip: 0.9, brake100: 70, top: 46, baseKw: 900, offroad: true })
      this.label = 'Fort Lucena tank'
      this.offroad = true
      this.noDamage = true
    } else {
      const rig = buildSimpleCar(kind, colorOverride)
      if (kind === 'traffic') this.label = rig.label
      this.rig = rig
      this.trunkSlots = 0
      if (kind === 'patrol') this.params = makeParams({ kw: 210, mass: 1700, grip: 0.7, brake100: 40, top: 215, baseKw: 210 })
      else if (kind === 'traffic') this.params = makeParams({ kw: 90, mass: 1300, grip: 0.58, brake100: 44, top: 120, baseKw: 90 })
      else {
        const d = DEALER_CARS.find((c) => c.id === kind)!
        this.params = makeParams({ kw: d.kw, mass: d.mass, grip: d.grip, brake100: d.brake100, top: d.top, baseKw: d.kw, offroad: d.offroad })
        this.label = d.label
        this.offroad = d.offroad
      }
    }
    this.mass = this.params.mass
    this.state = newCarState()
    this.radius = this.rig.width / 2 - 0.02
    const half = this.rig.length / 2 - this.radius - 0.05
    this.offsets = [-half, -half / 3, half / 3, half]
    this.rig.group.traverse((o) => {
      o.castShadow = o.castShadow || (o as THREE.Mesh).isMesh
    })
  }

  get charger(): ChargerRig {
    return this.rig as ChargerRig
  }

  applyConfig(cfg: CarConfig): void {
    this.spec = computeSpec(cfg)
    this.refreshParams()
    this.charger.apply(cfg)
  }

  refreshParams(): void {
    const sp = this.spec
    if (!sp) return
    this.params = makeParams({ kw: sp.kw, mass: sp.mass, grip: sp.grip, brake100: sp.brake100, top: sp.top, launchMul: sp.launchMul, shiftTime: sp.shiftTime, baseKw: BASE_KW, gripDelta: sp.gripWet * this.wetness })
    this.mass = this.params.mass
  }

  setWetness(w: number): void {
    if (Math.abs(w - this.wetness) < 0.02 && !(w === 0 && this.wetness !== 0) && !(w === 1 && this.wetness !== 1)) return
    this.wetness = w
    this.refreshParams()
  }

  place(x: number, z: number, yaw: number): void {
    this.state = newCarState(x, z, yaw)
    this.state.stalled = this.engineDisabled
    this.sync(0)
  }

  get x(): number {
    return this.state.x
  }
  get z(): number {
    return this.state.z
  }
  get yaw(): number {
    return this.state.yaw
  }
  get speed(): number {
    return Math.hypot(this.state.u, this.state.v)
  }
  get kmh(): number {
    return this.speed * 3.6
  }
  get engineDisabled(): boolean {
    return this.kind === 'charger' && this.engine <= 0
  }
  get mechStage(): 'healthy' | 'smoking' | 'disabled' {
    if (this.kind !== 'charger') return 'healthy'
    if (this.engine <= 0) return 'disabled'
    if (this.engine <= 45) return 'smoking'
    return 'healthy'
  }
  get dentStage(): number {
    return this.body < 15 ? 0 : this.body < 40 ? 1 : this.body < 70 ? 2 : 3
  }

  step(dt: number, inp: CarInput, surface: Surface, grid: ColliderGrid): Impact | null {
    this.surface = surface
    const sf = SURF[surface]
    let grip = sf.grip
    let rough = sf.rough
    if (this.offroad) {
      grip = Math.max(grip, 0.85)
      rough *= 0.25
    }
    this.state.stalled = this.engineDisabled
    const sub = Math.max(1, Math.ceil(dt / (1 / 120)))
    const h = dt / sub
    let worst: Impact | null = null
    for (let i = 0; i < sub; i++) {
      stepCar(this.params, this.state, inp, h, grip * (1 - 0.1 * this.wetness), rough)
      const imp = this.collideStatic(grid)
      if (imp && (!worst || imp.speed > worst.speed)) worst = imp
    }
    this.braking = inp.brake > 0.1 && this.state.u > 0.5
    if (this.kind === 'charger' && !this.noDamage && rough > 0.9 && this.kmh > 55 && !this.offroad) this.body = Math.min(100, this.body + dt * 0.6)
    if (worst && worst.speed > 3) this.takeImpact(worst.speed)
    this.sync(dt)
    return worst
  }

  takeImpact(v: number): void {
    this.lastImpact = v
    if (this.kind !== 'charger' || this.noDamage) return
    this.body = Math.min(100, this.body + 0.06 * v * v)
    this.engine = Math.max(0, this.engine - 0.045 * v * v)
  }

  collideStatic(grid: ColliderGrid): Impact | null {
    const s = this.state
    let impact: Impact | null = null
    const lim = BOUND
    if (s.x > lim) { s.x = lim; this.bounce(1, 0) }
    if (s.x < -lim) { s.x = -lim; this.bounce(-1, 0) }
    if (s.z > 493) { s.z = 493; this.bounce(0, 1) }
    if (s.z < -lim) { s.z = -lim; this.bounce(0, -1) }
    for (let iter = 0; iter < 3; iter++) {
      let any = false
      const sy = Math.sin(s.yaw)
      const cy = Math.cos(s.yaw)
      for (const o of this.offsets) {
        const rx = -sy * o
        const rz = -cy * o
        const p = grid.pushOut(s.x + rx, s.z + rz, this.radius, tmpPush)
        if (!p.hit) continue
        any = true
        s.x += p.x
        s.z += p.z
        const tq = (rz * p.x - rx * p.z) / (o * o + 1.5)
        s.yaw += tq * 0.5
        const [vx, vz] = worldVelocity(s)
        const vn = vx * p.nx + vz * p.nz
        if (vn < 0) {
          const e = 0.18
          setWorldVelocity(s, vx - (1 + e) * vn * p.nx, vz - (1 + e) * vn * p.nz)
          s.omega *= 0.7
          const sp = -vn
          if (!impact || sp > impact.speed) impact = { speed: sp, nx: p.nx, nz: p.nz }
        }
      }
      if (!any) break
    }
    return impact
  }

  private bounce(nx: number, nz: number): void {
    const s = this.state
    const [vx, vz] = worldVelocity(s)
    const dot = vx * nx + vz * nz
    if (dot > 0) setWorldVelocity(s, vx - 1.4 * dot * nx, vz - 1.4 * dot * nz)
  }

  sync(dt: number): void {
    const s = this.state
    const g = this.rig.group
    g.position.set(s.x, 0, s.z)
    const pitch = THREE.MathUtils.clamp(s.ax * 0.0035, -0.05, 0.05)
    const roll = THREE.MathUtils.clamp(-s.u * s.omega * 0.006, -0.07, 0.07)
    g.rotation.order = 'YXZ'
    g.rotation.set(pitch, s.yaw, roll)
    const w = this.rig.wheels
    for (let i = 0; i < w.spins.length; i++) {
      w.spins[i].rotation.x -= (s.u / w.radius) * dt * (i >= 2 && s.spin > 0.5 ? 2.2 : 1)
    }
    if (w.pivots.length >= 2) {
      w.pivots[0].rotation.y = s.steer
      w.pivots[1].rotation.y = s.steer
    }
    this.rig.setLights(this.lightsOn, this.braking)
  }

  dispose(): void {
    this.occupied = false
    this.rig.dispose()
  }
}
