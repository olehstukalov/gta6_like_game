import * as THREE from 'three'
import type { Game } from './game'
import { forwardOf, rightOf } from './frame'
import { LukeRig, buildLuke } from './models_char'
import { Push } from './colliders'
import { BOUND, CURB } from './world'

const tmp: Push = { x: 0, z: 0, nx: 0, nz: 0, hit: false, depth: 0, col: null }
const f = new THREE.Vector3()
const r = new THREE.Vector3()

export class Player {
  g: Game
  rig: LukeRig
  x = 0
  z = 0
  yaw = 0
  pitch = 0
  vx = 0
  vz = 0
  health = 100
  stamina = 100
  crouch = false
  sprinting = false
  aiming = false
  moveSpeed = 0
  exhausted = false
  dead = false
  healLeft = 0
  radius = 0.38
  lastHurt = -10
  bandageT = 0

  constructor(g: Game) {
    this.g = g
    this.rig = buildLuke()
    g.scene.add(this.rig.group)
  }

  get maxHealth(): number {
    return this.g.state.vest ? 150 : 100
  }

  place(x: number, z: number, yaw: number): void {
    this.x = x
    this.z = z
    this.yaw = yaw
    this.pitch = 0
    this.vx = 0
    this.vz = 0
    this.sync()
  }

  hurt(amount: number, cause: string): void {
    if (this.dead || amount <= 0) return
    this.health -= amount
    this.lastHurt = this.g.time
    this.g.audio.hurt()
    if (this.health <= 0) {
      this.health = 0
      this.g.onPlayerDeath(cause)
    }
  }

  heal(amount: number): void {
    this.health = Math.min(this.maxHealth, this.health + amount)
  }

  useBandage(): boolean {
    const s = this.g.state
    if (s.bandages <= 0) {
      this.g.ui.toast('No bandages', 'bad')
      return false
    }
    if (this.health >= this.maxHealth) {
      this.g.ui.toast('Health is full')
      return false
    }
    if (this.healLeft > 0) return false
    s.bandages--
    this.healLeft = 40
    this.bandageT = 2
    return true
  }

  update(dt: number): void {
    const g = this.g
    const input = g.input
    if (this.healLeft > 0) {
      const h = Math.min(this.healLeft, 20 * dt)
      this.healLeft -= h
      this.heal(h)
    }
    const sens = 0.0022
    this.yaw -= input.mouseDX * sens
    this.pitch = THREE.MathUtils.clamp(this.pitch - input.mouseDY * sens, -0.9, 1.15)
    if (this.yaw > Math.PI) this.yaw -= Math.PI * 2
    if (this.yaw < -Math.PI) this.yaw += Math.PI * 2

    const fw = (input.down('KeyW') ? 1 : 0) - (input.down('KeyS') ? 1 : 0)
    const st = (input.down('KeyD') ? 1 : 0) - (input.down('KeyA') ? 1 : 0)
    const wantsCrouch = input.down('ControlLeft') || input.down('ControlRight') || input.down('KeyX')
    this.crouch = wantsCrouch
    this.aiming = input.mouseDown(2) && !!g.state.current && !g.state.carried
    const carrying = !!g.state.carried
    const moving = fw !== 0 || st !== 0
    const wantsSprint = input.down('ShiftLeft') || input.down('ShiftRight')
    if (this.stamina <= 0.5) this.exhausted = true
    if (this.stamina > 20) this.exhausted = false
    this.sprinting = wantsSprint && moving && !this.crouch && !this.exhausted && !carrying && !this.aiming && fw >= 0
    let target = 2.9
    if (this.sprinting) target = 6.2
    else if (this.crouch) target = 1.45
    else if (this.aiming) target = 1.7
    if (carrying) target = Math.min(target, 2.4)
    if (!moving) target = 0

    forwardOf(this.yaw, f)
    rightOf(this.yaw, r)
    let dx = f.x * fw + r.x * st
    let dz = f.z * fw + r.z * st
    const l = Math.hypot(dx, dz)
    if (l > 0) {
      dx /= l
      dz /= l
    }
    const ax = Math.min(1, dt * 10)
    this.vx += (dx * target - this.vx) * ax
    this.vz += (dz * target - this.vz) * ax
    this.x += this.vx * dt
    this.z += this.vz * dt
    this.moveSpeed = Math.hypot(this.vx, this.vz)

    for (let i = 0; i < 3; i++) {
      const p = g.world.grid.pushOut(this.x, this.z, this.radius, tmp)
      if (!p.hit) break
      this.x += p.x
      this.z += p.z
    }
    for (const v of g.vehicles) {
      if (v.occupied) continue
      const dxv = this.x - v.x
      const dzv = this.z - v.z
      if (dxv * dxv + dzv * dzv > 36) continue
      const sy = Math.sin(v.yaw)
      const cy = Math.cos(v.yaw)
      for (const o of v.offsets) {
        const cx = v.x - sy * o
        const cz = v.z - cy * o
        const d = Math.hypot(this.x - cx, this.z - cz)
        const min = v.radius + this.radius
        if (d < min && d > 0.001) {
          const k = (min - d) / d
          this.x += (this.x - cx) * k
          this.z += (this.z - cz) * k
        }
      }
    }
    this.x = THREE.MathUtils.clamp(this.x, -BOUND, BOUND)
    this.z = THREE.MathUtils.clamp(this.z, -BOUND, 492)

    const drain = this.sprinting ? 16 : 0
    const aimDrain = this.aiming ? 3.5 : 0
    let regen = 0
    if (!this.sprinting && !this.aiming) regen = this.moveSpeed < 0.3 ? 14 : 6
    this.stamina = THREE.MathUtils.clamp(this.stamina - (drain + aimDrain) * dt + regen * dt, 0, 100)
    this.sync(dt)
  }

  sync(dt = 0): void {
    const grp = this.rig.group
    const [x0,z0,x1,z1] = this.g.world.garage.rect
    const inGarage = this.x >= x0 && this.x <= x1 && this.z >= z0 && this.z <= z1
    grp.position.set(this.x, inGarage ? CURB + .04 : 0, this.z)
    grp.rotation.y = this.yaw
    const g = this.g
    this.rig.update(dt, this.moveSpeed, {
      crouch: this.crouch,
      armed: !!g.state.current && !g.state.carried,
      aiming: this.aiming,
      sprint: this.sprinting,
      carrying: !!g.state.carried,
      pitch: this.pitch,
    })
  }
}
