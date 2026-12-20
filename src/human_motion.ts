import * as THREE from 'three'

/*
 * Procedural human locomotion for Luke and the pedestrians.
 *
 * Frame: Y up, right handed. A character faces local -Z; +X is its right hand.
 * Positive yaw turns left (same as the rest of the game, see frame.ts).
 *
 * Feet are planted in WORLD space. While a foot is on the ground its contact
 * point never moves; the pelvis travels over it and the leg IK follows. A foot
 * lifts when the pelvis has passed it by half a stance, swings on an arc and
 * lands ahead of where the pelvis will be, so there is no skating at any speed.
 * Stance is a heel -> flat -> ball roll. Arms, spine and pelvis are driven from
 * where the feet actually are, so they stay in step with the legs.
 */

export interface HumanDims {
  hipHalf: number // hip joint, lateral offset from the pelvis centre
  thigh: number // hip -> knee
  shin: number // knee -> ankle
  ankle: number // ankle joint height above the sole
  heel: number // ankle -> back of the heel
  ball: number // ankle -> ball of the foot (roll pivot at toe-off)
  toe: number // ankle -> toe tip
  hipY: number // standing hip height
}

export interface HumanJoints {
  hips: THREE.Object3D
  spine: THREE.Object3D
  head: THREE.Object3D
  legs: THREE.Object3D[] // hip joints, [left, right]
  knees: THREE.Object3D[]
  ankles: THREE.Object3D[]
  arms: THREE.Object3D[] // shoulder joints, [left, right]
  elbows: THREE.Object3D[]
}

export interface MotionInput {
  dt: number
  x: number // pelvis position on the ground, world
  z: number
  aimYaw: number // where the camera / weapon looks
  faceAim: boolean // body follows aimYaw (aiming, firing) instead of the travel direction
  crouch: boolean
  sprint: boolean
  effort: number // 0..1 breathlessness, drives chest motion
  ground: (x: number, z: number) => number
}

export interface Footfall {
  leg: number // 0 left, 1 right
  strength: number // 0..1
  speed: number
  run: boolean
  crouch: boolean
}

export interface HumanPose {
  sway: number // lateral pelvis shift (m)
  armSwing: number[] // radians, positive = forward
  armElbow: number[] // elbow flexion, radians
  breath: number // -1..1 chest
  bob: number
  lean: number // forward lean, radians
  twist: number // spine yaw relative to the pelvis
  stride: number // 0 idle .. 1 full run
  seat: number // 1 while a seat transition drives the arms
}

const TAU = Math.PI * 2
const X_AXIS = new THREE.Vector3(1, 0, 0)

function wrap(a: number): number {
  a %= TAU
  if (a > Math.PI) a -= TAU
  if (a < -Math.PI) a += TAU
  return a
}
function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}
function smooth(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
function damp(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt)
}
function table(v: number, xs: number[], ys: number[]): number {
  if (v <= xs[0]) return ys[0]
  for (let i = 1; i < xs.length; i++) {
    if (v <= xs[i]) return lerp(ys[i - 1], ys[i], (v - xs[i - 1]) / (xs[i] - xs[i - 1]))
  }
  return ys[ys.length - 1]
}

interface Gait {
  step: number // step length (m), one foot to the other
  beta: number // duty factor: fraction of the cycle a foot is on the ground
  lead: number // contact lands this far ahead of the pelvis
  lag: number // and lifts this far behind it
  swingH: number // swing foot clearance (m)
  thTd: number // foot pitch at touchdown (toe up +)
  thTo: number // foot pitch at toe-off
  u1: number // stance progress when the foot is flat
  u2: number // stance progress when the heel comes up
  rhoTd: number // leg length ratio at touchdown, mid stance, toe-off
  rhoMid: number
  rhoTo: number
  arm: number
  elbow: number
  pelvisYaw: number
  torsoYaw: number
  lean: number
  width: number // lateral foot offset from the pelvis centre
  sway: number
  swingDur: number
}

const SPEEDS = [0, 0.6, 1.2, 1.8, 2.4, 3.0, 4.0, 5.0, 6.2, 8]

export class Leg {
  side: number
  planted = true
  gx = 0
  gz = 0
  gy = 0
  gyaw = 0
  u = 0.5
  w = 0
  dur = 0.4
  lx = 0 // ankle at lift-off
  ly = 0
  lz = 0
  lpitch = 0
  lyaw = 0
  lgy = 0
  tx = 0
  tz = 0
  ty = 0
  tyaw = 0
  tpitch = 0
  ax = 0 // current ankle, world
  ay = 0
  az = 0
  pitch = 0
  yaw = 0
  touched = 0 // seconds since touchdown
  constructor(side: number) {
    this.side = side
  }
}

const q1 = new THREE.Quaternion()
const q2 = new THREE.Quaternion()
const q3 = new THREE.Quaternion()
const qHipsInv = new THREE.Quaternion()
const e1 = new THREE.Euler()
const vH = new THREE.Vector3()
const vA = new THREE.Vector3()
const vU = new THREE.Vector3()
const vN = new THREE.Vector3()
const vK = new THREE.Vector3()
const vT = new THREE.Vector3()
const vS = new THREE.Vector3()
const vX = new THREE.Vector3()
const vY = new THREE.Vector3()
const vZ = new THREE.Vector3()
const vP = new THREE.Vector3()
const vF = new THREE.Vector3()
const mB = new THREE.Matrix4()

export class HumanMotion {
  j: HumanJoints
  d: HumanDims
  legs: Leg[] = [new Leg(-1), new Leg(1)]
  bodyYaw = 0
  onFootfall: ((f: Footfall) => void) | null = null
  pose: HumanPose = { sway: 0, armSwing: [0, 0], armElbow: [0, 0], breath: 0, bob: 0, lean: 0, twist: 0, stride: 0, seat: 0 }
  speed = 0 // smoothed, m/s
  vx = 0
  vz = 0
  moving = false
  time = 0
  private px = 0
  private pz = 0
  private groundFn: (x: number, z: number) => number = () => 0
  get x(): number {
    return this.px
  }
  get z(): number {
    return this.pz
  }
  get seating(): boolean {
    return this.seatMode !== null
  }
  private fx = 0 // travel direction
  private fz = -1
  private ready = false
  private pelvisY = 0
  private flightRem0 = 0
  private flightY0 = 0
  private crouchB = 0
  private strideB = 0
  private idleT = 0
  private turning = false
  private offX = 0
  private offZ = 0
  private sinceStep = 1
  private lastLeg = 1
  private breathT = 0
  private weightL = 0.5
  private swayX = 0
  private rollP = 0
  private twistB = 0
  private lastDt = 1 / 60
  private gaitCache: Gait | null = null

  constructor(j: HumanJoints, d: HumanDims) {
    this.j = j
    this.d = d
    this.pelvisY = d.hipY
    this.breathT = Math.random() * 20
  }

  /* ----------------------------- parameters ----------------------------- */

  gait(v: number, cb: number): Gait {
    const s = this.d.hipY / 0.95
    // step length: foot to foot. Cadence stays in the human range (~100 spm slow walk .. ~210 spm sprint)
    const step = table(v, SPEEDS, [0.35, 0.5, 0.64, 0.8, 0.94, 1.06, 1.28, 1.5, 1.75, 1.95]) * s * (1 - 0.12 * cb)
    // how far the pelvis travels over a planted foot. Walking keeps one foot down at all times.
    let stance = table(v, SPEEDS, [0.3, 0.45, 0.7, 0.86, 0.96, 0.98, 0.96, 0.95, 0.95, 0.95]) * s * (1 - 0.12 * cb)
    if (v < 2.5) stance = Math.max(stance, step * 1.05)
    const beta = stance / (2 * step)
    const lam = table(v, SPEEDS, [0.5, 0.5, 0.5, 0.49, 0.47, 0.46, 0.45, 0.44, 0.43, 0.42])
    const run = smooth(2.6, 4.6, v)
    return {
      step,
      beta,
      lead: stance * lam,
      lag: stance * (1 - lam),
      swingH: table(v, SPEEDS, [0.035, 0.05, 0.07, 0.09, 0.115, 0.15, 0.21, 0.27, 0.31, 0.33]) * (1 - 0.3 * cb) * s,
      thTd: table(v, SPEEDS, [0.3, 0.3, 0.3, 0.28, 0.24, 0.18, 0.1, 0.05, 0.02, 0]),
      thTo: table(v, SPEEDS, [-0.4, -0.45, -0.5, -0.55, -0.58, -0.62, -0.7, -0.75, -0.8, -0.8]),
      u1: lerp(0.13, 0.26, run),
      u2: lerp(0.46, 0.6, run),
      rhoTd: table(v, SPEEDS, [0.997, 0.997, 0.995, 0.99, 0.98, 0.97, 0.96, 0.95, 0.94, 0.94]),
      rhoMid: table(v, SPEEDS, [0.997, 0.995, 0.99, 0.98, 0.96, 0.93, 0.89, 0.86, 0.83, 0.82]),
      rhoTo: table(v, SPEEDS, [0.98, 0.975, 0.96, 0.95, 0.94, 0.93, 0.92, 0.91, 0.9, 0.9]),
      arm: table(v, SPEEDS, [0, 0.2, 0.36, 0.48, 0.6, 0.72, 0.9, 1.02, 1.12, 1.15]),
      elbow: table(v, SPEEDS, [0.12, 0.14, 0.22, 0.34, 0.55, 0.85, 1.25, 1.5, 1.65, 1.7]),
      pelvisYaw: table(v, SPEEDS, [0, 0.05, 0.09, 0.1, 0.11, 0.12, 0.13, 0.14, 0.15, 0.15]),
      torsoYaw: table(v, SPEEDS, [0, 0.07, 0.13, 0.17, 0.2, 0.23, 0.27, 0.3, 0.32, 0.32]),
      lean: table(v, SPEEDS, [0, 0.01, 0.03, 0.05, 0.08, 0.11, 0.17, 0.22, 0.27, 0.3]),
      width: lerp(0.105 * s, 0.07 * s, run) + 0.03 * cb,
      sway: table(v, SPEEDS, [0.02, 0.02, 0.022, 0.02, 0.018, 0.016, 0.012, 0.01, 0.008, 0.008]),
      swingDur: 0,
    }
  }

  /* ----------------------------- foot geometry ----------------------------- */

  /** ankle offset (forward ds, height dy) for a foot pitched by th about heel (th>0) or ball (th<0) */
  private rock(th: number, out: { ds: number; dy: number }): void {
    const { ankle: a, heel: b, ball: c } = this.d
    const co = Math.cos(th)
    const si = Math.sin(th)
    if (th >= 0) {
      out.ds = b * (co - 1) - a * si
      out.dy = a * co + b * si
    } else {
      out.ds = -c * (co - 1) - a * si
      out.dy = a * co - c * si
    }
  }

  private rk = { ds: 0, dy: 0 }

  private stancePitch(u: number, g: Gait): number {
    if (u < g.u1) {
      const k = u / g.u1
      return lerp(g.thTd, 0, 1 - (1 - k) * (1 - k))
    }
    if (u < g.u2) return 0
    const x = (u - g.u2) / (1 - g.u2)
    return g.thTo * Math.pow(x, 1.5)
  }

  /** lowest sole point relative to the ankle when pitched by th (>=0 distance below the ankle) */
  private lowest(th: number): number {
    const { ankle: a, heel: b, toe: t } = this.d
    return a * Math.cos(th) + Math.max(b * Math.sin(th), -t * Math.sin(th))
  }

  private ankleOf(gx: number, gy: number, gz: number, yaw: number, th: number, out: Leg): void {
    this.rock(th, this.rk)
    out.ax = gx - Math.sin(yaw) * this.rk.ds
    out.az = gz - Math.cos(yaw) * this.rk.ds
    out.ay = gy + this.rk.dy
    out.pitch = th
    out.yaw = yaw
  }

  /* ----------------------------- lifecycle ----------------------------- */

  reset(x: number, z: number, yaw: number, ground: (x: number, z: number) => number): void {
    this.seatMode = null
    this.pose.seat = 0
    this.groundFn = ground
    this.bodyYaw = yaw
    this.px = x
    this.pz = z
    this.vx = 0
    this.vz = 0
    this.speed = 0
    this.moving = false
    this.fx = -Math.sin(yaw)
    this.fz = -Math.cos(yaw)
    this.crouchB = 0
    this.strideB = 0
    this.offX = 0
    this.offZ = 0
    this.turning = false
    this.sinceStep = 1
    this.idleT = 0
    const g = this.gait(0, 0)
    for (const leg of this.legs) {
      const hx = x + Math.cos(yaw) * leg.side * g.width
      const hz = z - Math.sin(yaw) * leg.side * g.width
      leg.planted = true
      leg.gx = hx
      leg.gz = hz
      leg.gy = ground(hx, hz)
      leg.gyaw = yaw + leg.side * 0.09
      leg.u = 0.5
      leg.touched = 1
      this.ankleOf(leg.gx, leg.gy, leg.gz, leg.gyaw, 0, leg)
    }
    this.pelvisY = Math.max(this.legs[0].gy, this.legs[1].gy) + this.d.hipY
    this.flightRem0 = 0
    this.ready = true
  }

  /** forget the planted feet; the next update re-plants them under the pelvis */
  invalidate(): void {
    this.ready = false
    this.seatMode = null
    this.pose.seat = 0
  }

  /* ----------------------------- per frame ----------------------------- */

  update(inp: MotionInput): void {
    const dt = clamp(inp.dt, 0, 0.05)
    this.groundFn = inp.ground
    if (this.seatMode) {
      this.seatStep(dt)
      return
    }
    if (!this.ready) this.reset(inp.x, inp.z, this.bodyYaw, inp.ground)
    if (dt > 0) {
      this.lastDt = dt
      this.time += dt
      // a teleport or a collision shove: replant instead of stretching the legs
      if (Math.hypot(inp.x - this.px, inp.z - this.pz) > 3) this.reset(inp.x, inp.z, this.bodyYaw, inp.ground)
      this.integrate(inp, dt)
    }
    this.pelvis(inp, dt)
    this.solve()
  }

  private integrate(inp: MotionInput, dt: number): void {
    const mx = (inp.x - this.px) / dt
    const mz = (inp.z - this.pz) / dt
    this.px = inp.x
    this.pz = inp.z
    const k = damp(22, dt)
    this.vx += (mx - this.vx) * k
    this.vz += (mz - this.vz) * k
    this.speed = Math.hypot(this.vx, this.vz)
    const moving = this.speed > (this.moving ? 0.22 : 0.4)
    if (moving) {
      this.idleT = 0
      const l = this.speed
      const tx = this.vx / l
      const tz = this.vz / l
      const kk = damp(14, dt)
      this.fx += (tx - this.fx) * kk
      this.fz += (tz - this.fz) * kk
      const n = Math.hypot(this.fx, this.fz) || 1
      this.fx /= n
      this.fz /= n
    } else {
      this.idleT += dt
      // idle: the travel axis follows the body so feet square up to it
      const bx = -Math.sin(this.bodyYaw)
      const bz = -Math.cos(this.bodyYaw)
      const kk = damp(6, dt)
      this.fx += (bx - this.fx) * kk
      this.fz += (bz - this.fz) * kk
      const n = Math.hypot(this.fx, this.fz) || 1
      this.fx /= n
      this.fz /= n
    }
    this.moving = moving
    this.crouchB += ((inp.crouch ? 1 : 0) - this.crouchB) * damp(9, dt)
    this.strideB += ((moving ? 1 : 0) - this.strideB) * damp(8, dt)

    this.turn(inp, dt)

    const g = this.gait(this.speed, this.crouchB)
    this.gaitCache = g
    this.sinceStep += dt
    for (const leg of this.legs) leg.touched += dt
    this.stepLegs(inp, g, dt)
  }

  /* ----------------------------- turning ----------------------------- */

  private turn(inp: MotionInput, dt: number): void {
    let target = this.bodyYaw
    let rate = 0
    if (this.moving) {
      if (inp.faceAim) {
        target = inp.aimYaw
        rate = 14
      } else {
        target = Math.atan2(-this.vx, -this.vz)
        rate = 11
      }
    } else if (inp.faceAim) {
      target = inp.aimYaw
      rate = 12
    } else {
      // standing: the camera swings round, the feet follow once it is well past the shoulders
      const diff = Math.abs(wrap(inp.aimYaw - this.bodyYaw))
      if (diff > 1.0) this.turning = true
      else if (diff < 0.25) this.turning = false
      if (this.turning) {
        target = inp.aimYaw
        rate = 4.2
      }
    }
    if (rate > 0) {
      const diff = wrap(target - this.bodyYaw)
      const max = (this.moving ? 12 : 4.6) * dt
      this.bodyYaw = wrap(this.bodyYaw + clamp(diff * damp(rate, dt), -max, max))
    }
  }

  /* ----------------------------- stepping ----------------------------- */

  private home(leg: Leg, g: Gait, out: { x: number; z: number; yaw: number }): void {
    const c = Math.cos(this.bodyYaw)
    const s = Math.sin(this.bodyYaw)
    const w = (this.moving ? g.width : 0.105 * (this.d.hipY / 0.95) + 0.03 * this.crouchB) * leg.side
    out.x = this.px + c * w
    out.z = this.pz - s * w
    out.yaw = this.bodyYaw + leg.side * (this.moving ? 0.05 : 0.1)
  }

  private tmpHome = { x: 0, z: 0, yaw: 0 }

  private stepLegs(inp: MotionInput, g: Gait, dt: number): void {
    const [L, R] = this.legs
    const fx = this.fx
    const fz = this.fz
    const maxReach = (this.d.thigh + this.d.shin) * 0.97
    const strict = g.beta > 0.52

    for (const leg of this.legs) {
      const other = leg === L ? R : L
      if (leg.planted) {
        // the ground point never moves; only the foot angle changes
        const s = (leg.gx - this.px) * fx + (leg.gz - this.pz) * fz
        leg.u = clamp((g.lead - s) / (g.lead + g.lag), 0, 1)
        // pivot on the ball when the player turns on the spot
        const err = wrap(this.bodyYaw + leg.side * (this.moving ? 0.05 : 0.1) - leg.gyaw)
        if (Math.abs(err) > 0.45) leg.gyaw += clamp(err, -1, 1) * Math.min(dt * 4.5, 1) * (Math.abs(err) - 0.35)
        const th = this.stancePitch(leg.u, g)
        this.ankleOf(leg.gx, leg.gy, leg.gz, leg.gyaw, th, leg)
        if (leg.touched < 0.06) continue
        // geometry based lift-off
        let lift = false
        if (this.moving) {
          const lag = -s
          const overreach = Math.hypot(leg.ax - this.px, leg.az - this.pz) > maxReach * 1.02
          if (lag >= g.lag) lift = strict ? other.planted : other.planted || other.w > 0.45
          if (overreach && !lift) lift = true
          // from standing: the first step goes to the foot that is further behind
          if (!lift && this.sinceStep > 0.28 && other.planted && this.idleBefore() && s <= (other.gx - this.px) * fx + (other.gz - this.pz) * fz) {
            if (this.legs.some((l) => !l.planted)) lift = false
            else lift = leg.side !== this.lastLegSide() || Math.abs(s) < 0.05
          }
        }
        if (lift) this.beginSwing(leg, g, inp, 0)
      } else {
        this.advanceSwing(leg, g, inp, dt)
      }
    }

    // standing still: close the stance, or step round after a turn
    if (!this.moving && this.legs.every((l) => l.planted) && this.sinceStep > 0.2 && this.idleT > 0.12) {
      let worst: Leg | null = null
      let wv = 1
      for (const leg of this.legs) {
        this.home(leg, g, this.tmpHome)
        const e = Math.hypot(leg.gx - this.tmpHome.x, leg.gz - this.tmpHome.z) / 0.14
        const y = Math.abs(wrap(leg.gyaw - this.tmpHome.yaw)) / 0.6
        const v = Math.max(e, y)
        if (v > wv) {
          wv = v
          worst = leg
        }
      }
      if (worst) this.beginSwing(worst, g, inp, 1)
    }
    this.lastGait = g
  }

  private lastGait: Gait | null = null
  private idleBefore(): boolean {
    return this.legs.every((l) => l.planted)
  }
  private lastLegSide(): number {
    return this.lastLeg
  }

  private beginSwing(leg: Leg, g: Gait, inp: MotionInput, kind: number): void {
    const th = this.stancePitch(leg.u, g)
    leg.planted = false
    leg.w = 0
    this.ankleOf(leg.gx, leg.gy, leg.gz, leg.gyaw, th, leg)
    leg.lx = leg.ax
    leg.ly = leg.ay
    leg.lz = leg.az
    leg.lpitch = th
    leg.lyaw = leg.gyaw
    leg.lgy = leg.gy
    if (kind === 1) {
      leg.dur = 0.3
    } else {
      leg.dur = clamp((2 * g.step - g.lead - g.lag) / Math.max(this.speed, 0.3), 0.16, 0.55)
    }
    leg.tx = leg.gx
    leg.tz = leg.gz
    leg.ty = leg.gy
    leg.tyaw = leg.gyaw
    leg.tpitch = g.thTd
    this.target(leg, g, inp, 0, true)
    this.sinceStep = 0
    this.lastLeg = leg.side
  }

  private target(leg: Leg, g: Gait, inp: MotionInput, w: number, snap: boolean): void {
    const remain = (1 - w) * leg.dur
    const k = smooth(0.15, 0.9, this.speed)
    const prx = this.px + this.vx * remain
    const prz = this.pz + this.vz * remain
    // predicted facing at touchdown
    const yaw = this.bodyYaw
    const c = Math.cos(yaw)
    const s = Math.sin(yaw)
    const width = this.moving ? g.width : 0.105 * (this.d.hipY / 0.95) + 0.03 * this.crouchB
    const lead = g.lead * k
    let tx = prx + this.fx * lead + c * width * leg.side
    let tz = prz + this.fz * lead - s * width * leg.side
    const tyaw = yaw + leg.side * (this.moving ? 0.05 : 0.1)
    if (!this.moving) {
      // settling: land beside the other foot, not beyond the pelvis
      this.home(leg, g, this.tmpHome)
      tx = this.tmpHome.x
      tz = this.tmpHome.z
    }
    if (snap) {
      leg.tx = tx
      leg.tz = tz
    } else {
      const kk = w > 0.85 ? 0 : damp(20, this.lastDt)
      leg.tx += (tx - leg.tx) * kk
      leg.tz += (tz - leg.tz) * kk
    }
    leg.tyaw = tyaw
    leg.ty = inp.ground(leg.tx, leg.tz)
    leg.tpitch = this.moving ? g.thTd : 0.12
  }

  private advanceSwing(leg: Leg, g: Gait, inp: MotionInput, dt: number): void {
    leg.w += dt / leg.dur
    const w = Math.min(leg.w, 1)
    this.target(leg, g, inp, w, false)
    this.rock(leg.tpitch, this.rk)
    const lax = leg.tx - Math.sin(leg.tyaw) * this.rk.ds
    const laz = leg.tz - Math.cos(leg.tyaw) * this.rk.ds
    const lay = leg.ty + this.rk.dy
    const e = w * w * (3 - 2 * w)
    leg.ax = lerp(leg.lx, lax, e)
    leg.az = lerp(leg.lz, laz, e)
    const base = lerp(leg.lgy, leg.ty, e)
    const step = Math.abs(leg.ty - leg.lgy)
    const bump = Math.sin(Math.PI * Math.pow(w, 0.85))
    const hAir = lerp(leg.ly - leg.lgy, lay - leg.ty, e) + base
    leg.ay = hAir + (g.swingH + step * 0.6) * bump
    const pitch = lerp(leg.lpitch, leg.tpitch, smooth(0.12, 0.85, w))
    leg.pitch = pitch
    leg.yaw = leg.lyaw + wrap(leg.tyaw - leg.lyaw) * e
    const floor = base + this.lowest(pitch)
    if (leg.ay < floor) leg.ay = floor
    if (leg.w >= 1) this.touchdown(leg, g)
  }

  private touchdown(leg: Leg, g: Gait): void {
    leg.planted = true
    leg.gx = leg.tx
    leg.gz = leg.tz
    leg.gy = leg.ty
    leg.gyaw = leg.tyaw
    leg.touched = 0
    const s = (leg.gx - this.px) * this.fx + (leg.gz - this.pz) * this.fz
    leg.u = clamp((g.lead - s) / (g.lead + g.lag), 0, 1)
    const th = this.stancePitch(leg.u, g)
    this.ankleOf(leg.gx, leg.gy, leg.gz, leg.gyaw, th, leg)
    const v = this.speed
    const strength = clamp(0.18 + (v / 6.2) * 0.82, 0.12, 1) * (1 - 0.55 * this.crouchB)
    this.onFootfall?.({ leg: leg.side < 0 ? 0 : 1, strength, speed: v, run: v > 3.6, crouch: this.crouchB > 0.5 })
  }

  /* ----------------------------- pelvis, torso, arms ----------------------------- */

  private pelvis(inp: MotionInput, dt: number): void {
    const g = this.gaitCache ?? this.gait(this.speed, this.crouchB)
    const [L, R] = this.legs
    const sp = this.speed
    // how far forward each foot is, -1 (back) .. 1 (front), along the travel direction
    const ref = Math.max(0.2, (g.lead + g.lag) / 2)
    const lf0 = clamp(((L.ax - this.px) * this.fx + (L.az - this.pz) * this.fz) / ref, -1.3, 1.3)
    const lf1 = clamp(((R.ax - this.px) * this.fx + (R.az - this.pz) * this.fz) / ref, -1.3, 1.3)
    const dl = (lf0 - lf1) / 2
    const stride = this.strideB
    const p = this.pose
    p.stride = stride

    // weight on each foot
    const wOf = (leg: Leg): number => {
      if (!leg.planted) return 0
      return smooth(0, 0.2, leg.u) * (1 - smooth(0.78, 1, leg.u))
    }
    let wl = wOf(L)
    let wr = wOf(R)
    if (wl + wr < 0.01) {
      wl = 0.5
      wr = 0.5
    }
    this.breathT += dt
    let target = wr / (wl + wr)
    if (!this.moving && this.legs.every((l) => l.planted)) {
      // standing: slow weight shift from one foot to the other
      target = 0.5 + 0.32 * Math.sin(this.breathT * 0.62) * smooth(0.1, 0.5, this.idleT)
    }
    this.weightL += (1 - target - this.weightL) * damp(this.moving ? 18 : 2.4, dt)
    const wShift = 0.5 - this.weightL // + towards the right foot
    const swayAmp = lerp(0.028, g.sway, stride)
    const swayT = wShift * 2 * swayAmp
    this.swayX += (swayT - this.swayX) * damp(14, dt)
    p.sway = this.swayX

    const rollT = -wShift * 2 * lerp(0.05, 0.035, stride)
    this.rollP += (rollT - this.rollP) * damp(12, dt)

    const yawP = -dl * g.pelvisYaw * stride
    const twistT = dl * (g.torsoYaw + g.pelvisYaw) * stride
    this.twistB += (twistT - this.twistB) * damp(18, dt)
    p.twist = this.twistB
    p.lean = g.lean * stride
    // arms: opposite to the leg on the same side
    const amp = g.arm * stride
    p.armSwing[0] = -lf0 * amp * 0.9
    p.armSwing[1] = -lf1 * amp * 0.9
    p.armElbow[0] = g.elbow * stride + 0.12 * (1 - stride) + Math.max(0, p.armSwing[0]) * 0.55 * stride
    p.armElbow[1] = g.elbow * stride + 0.12 * (1 - stride) + Math.max(0, p.armSwing[1]) * 0.55 * stride
    const rate = (0.27 + inp.effort * 0.7 + stride * 0.35) * TAU
    p.breath = Math.sin(this.breathT * rate)

    // pelvis height from the planted legs
    const cb = this.crouchB
    const pxw = this.px + Math.cos(this.bodyYaw) * this.swayX
    const pzw = this.pz - Math.sin(this.bodyYaw) * this.swayX
    let yMax = Infinity
    let yWant = Infinity
    let any = false
    const L1 = this.d.thigh
    const L2 = this.d.shin
    const len = L1 + L2
    const cr = 1 - 0.17 * cb
    const hy = Math.cos(this.bodyYaw + yawP)
    const hz = Math.sin(this.bodyYaw + yawP)
    for (const leg of this.legs) {
      if (!leg.planted) continue
      any = true
      const hx = pxw + hy * leg.side * this.d.hipHalf
      const hzz = pzw - hz * leg.side * this.d.hipHalf
      const dd = (leg.ax - hx) * (leg.ax - hx) + (leg.az - hzz) * (leg.az - hzz)
      const u = leg.u
      const rho = (u < 0.3 ? lerp(g.rhoTd, g.rhoMid, u / 0.3) : u < 0.7 ? g.rhoMid : lerp(g.rhoMid, g.rhoTo, (u - 0.7) / 0.3)) * cr
      // relax the leg while the other one carries the body
      const reach = (r: number): number => leg.ay + Math.sqrt(Math.max(0.04 * len * len, (r * len) * (r * len) - dd))
      yMax = Math.min(yMax, reach(0.9995))
      yWant = Math.min(yWant, reach(rho))
    }
    if (any) {
      this.pelvisY += (yWant - this.pelvisY) * damp(28, dt)
      if (this.pelvisY > yMax) this.pelvisY = yMax
      this.flightRem0 = 0
    } else {
      // flight: from the lift-off height to the height the landing leg will need, plus the ballistic hump
      let rem = Infinity
      let next: Leg = L
      for (const leg of this.legs) {
        const r = (1 - Math.min(leg.w, 1)) * leg.dur
        if (r < rem) {
          rem = r
          next = leg
        }
      }
      if (this.flightRem0 <= 0) {
        this.flightRem0 = Math.max(rem, 0.03)
        this.flightY0 = this.pelvisY
      }
      const phi = clamp(1 - rem / this.flightRem0, 0, 1)
      this.rock(g.thTd, this.rk)
      const lead = g.lead * smooth(0.15, 0.9, sp)
      const lat = (this.moving ? g.width : 0.105 * (this.d.hipY / 0.95)) - this.d.hipHalf
      const dd = lead * lead + lat * lat
      const r = g.rhoTd * len
      const yTd = next.ty + this.rk.dy + Math.sqrt(Math.max(0.04 * len * len, r * r - dd))
      const hump = (9.81 * this.flightRem0 * this.flightRem0 * 0.5) / 4
      this.pelvisY = lerp(this.flightY0, yTd, phi) + hump * 4 * phi * (1 - phi)
    }
    p.bob = this.pelvisY - this.d.hipY

    // stash the rotations for solve()
    this.yawP = yawP
    this.pitchP = -(p.lean * 0.45) - cb * 0.32 * (0.35 + 0.65 * (1 - stride * 0.5))
    this.pitchS = -(p.lean * 0.55) - cb * 0.2
  }

  yawP = 0
  pitchP = 0
  pitchS = 0

  /* ----------------------------- apply to the skeleton ----------------------------- */

  private solve(): void {
    const j = this.j
    const d = this.d
    const gp = this.pose
    // pelvis (group local: the group sits at the character's x,z and is turned by bodyYaw)
    const cb = this.crouchB
    const swayLocal = this.swayX
    let ox = this.offX
    let oz = this.offZ
    if (!this.moving && this.legs.every((l) => l.planted)) {
      // standing: let the pelvis drift towards the feet, then step to recentre
      const c = Math.cos(this.bodyYaw)
      const s = Math.sin(this.bodyYaw)
      const mx = (this.legs[0].gx + this.legs[1].gx) / 2 - this.px
      const mz = (this.legs[0].gz + this.legs[1].gz) / 2 - this.pz
      const lx = mx * c - mz * s
      const lz = mx * s + mz * c
      ox += (clamp(lx, -0.12, 0.12) - ox) * damp(3, this.lastDt)
      oz += (clamp(lz, -0.12, 0.12) - oz) * damp(3, this.lastDt)
    } else {
      ox += (0 - ox) * damp(6, this.lastDt)
      oz += (0 - oz) * damp(6, this.lastDt)
    }
    this.offX = ox
    this.offZ = oz
    j.hips.position.set(swayLocal + ox, this.pelvisY, oz)
    e1.set(this.pitchP, this.yawP, this.rollP, 'YXZ')
    j.hips.quaternion.setFromEuler(e1)
    qHipsInv.copy(j.hips.quaternion).invert()

    const bc = Math.cos(this.bodyYaw)
    const bs = Math.sin(this.bodyYaw)
    const hp = j.hips.position
    for (let i = 0; i < 2; i++) {
      const leg = this.legs[i]
      // ankle target: world -> group local -> hips local
      const rx = leg.ax - this.px
      const rz = leg.az - this.pz
      vA.set(rx * bc - rz * bs, leg.ay, rx * bs + rz * bc)
      vA.sub(hp).applyQuaternion(qHipsInv)
      vH.set(leg.side * d.hipHalf, 0, 0)
      // foot orientation: yaw then pitch, expressed in the hips frame
      q1.setFromAxisAngle(vY.set(0, 1, 0), leg.yaw - this.bodyYaw)
      q2.setFromAxisAngle(X_AXIS, leg.pitch)
      q1.multiply(q2)
      q1.premultiply(qHipsInv)
      // knee points where the foot points
      vP.set(-Math.sin(leg.yaw - this.bodyYaw) * 0.7, 0, -Math.cos(leg.yaw - this.bodyYaw) * 0.7 - 0.3).applyQuaternion(qHipsInv)
      this.legIK(i, vH, vA, vP, q1)
    }
  }

  private legIK(i: number, H: THREE.Vector3, A: THREE.Vector3, pole: THREE.Vector3, qFoot: THREE.Quaternion): void {
    const j = this.j
    const L1 = this.d.thigh
    const L2 = this.d.shin
    vU.copy(A).sub(H)
    let dist = vU.length()
    const dmax = (L1 + L2) * 0.9995
    const dmin = Math.abs(L1 - L2) + 0.03
    if (dist < 1e-5) vU.set(0, -1, 0)
    else vU.divideScalar(dist)
    dist = clamp(dist, dmin, dmax)
    const cosK = clamp((L1 * L1 + L2 * L2 - dist * dist) / (2 * L1 * L2), -1, 1)
    const kappa = Math.PI - Math.acos(cosK)
    const cosA = clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1)
    const alpha = Math.acos(cosA)
    // bend plane: pole component perpendicular to the hip -> ankle line
    vN.copy(pole).addScaledVector(vU, -pole.dot(vU))
    if (vN.lengthSq() < 1e-6) vN.set(0, 0, -1).addScaledVector(vU, vU.z)
    vN.normalize()
    vK.copy(vU).multiplyScalar(Math.cos(alpha) * L1).addScaledVector(vN, Math.sin(alpha) * L1) // knee relative to hip
    vT.copy(vK).divideScalar(L1) // thigh direction
    vS.copy(vU).multiplyScalar(dist).sub(vK).divideScalar(L2) // shin direction
    vY.copy(vT).negate()
    vX.crossVectors(vS, vT)
    if (vX.lengthSq() < 1e-8) vX.set(1, 0, 0).addScaledVector(vY, -vY.x)
    vX.normalize()
    vZ.crossVectors(vX, vY)
    mB.makeBasis(vX, vY, vZ)
    q2.setFromRotationMatrix(mB)
    j.legs[i].quaternion.copy(q2)
    q3.setFromAxisAngle(X_AXIS, -kappa)
    j.knees[i].quaternion.copy(q3)
    q2.multiply(q3).invert().multiply(qFoot)
    j.ankles[i].quaternion.copy(q2)
  }


  /* ----------------------------- getting in and out of a car ----------------------------- */

  private seatMode: 'enter' | 'exit' | null = null
  private seatU = 0
  private seatDur = 0.8
  private seatCar: THREE.Object3D | null = null
  private seatP = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] // car-local pelvis: start, door, seat/end
  private seatF0 = [new THREE.Vector3(), new THREE.Vector3()] // car-local ankles at the start
  private seatF1 = [new THREE.Vector3(), new THREE.Vector3()] // and at the end
  private seatY0 = 0 // body yaw relative to the car at the start / end
  private seatY1 = 0
  private seatLean0 = 0
  private seatDone: (() => void) | null = null

  private carYaw(car: THREE.Object3D): number {
    vF.set(0, 0, -1).transformDirection(car.matrixWorld)
    return Math.atan2(-vF.x, -vF.z)
  }

  /** where the ankles rest when seated, car-local, for a seated pelvis at `seat` */
  private seatedAnkle(side: number, seat: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    return out.set(seat.x + side * (this.d.hipHalf + 0.03), seat.y - 0.3, seat.z - 0.43)
  }

  /**
   * Start a short seated move. 'enter': from wherever the body stands to the driver seat,
   * 'exit': from the seat to where the body now stands (reset() there first).
   * `door` is the pelvis position (car-local) just outside the door, `seat` the seated pelvis.
   */
  beginSeat(mode: 'enter' | 'exit', car: THREE.Object3D, seat: THREE.Vector3, door: THREE.Vector3, dur: number, done?: () => void): void {
    car.updateWorldMatrix(true, false)
    const cy = this.carYaw(car)
    this.seatMode = mode
    this.seatU = 0
    this.seatDur = dur
    this.seatCar = car
    this.seatDone = done ?? null
    this.seatP[1].copy(door)
    const fromBody = (x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 => car.worldToLocal(out.set(x, y, z))
    if (mode === 'enter') {
      fromBody(this.px, this.pelvisY, this.pz, this.seatP[0])
      this.seatP[2].copy(seat)
      for (let i = 0; i < 2; i++) {
        const l = this.legs[i]
        fromBody(l.ax, l.ay, l.az, this.seatF0[i])
        this.seatedAnkle(l.side, seat, this.seatF1[i])
      }
      this.seatY0 = wrap(this.bodyYaw - cy)
      this.seatY1 = 0
    } else {
      this.seatP[0].copy(seat)
      fromBody(this.px, this.pelvisY, this.pz, this.seatP[2])
      for (let i = 0; i < 2; i++) {
        const l = this.legs[i]
        this.seatedAnkle(l.side, seat, this.seatF0[i])
        fromBody(l.ax, l.ay, l.az, this.seatF1[i])
      }
      this.seatY0 = 0
      this.seatY1 = wrap(this.bodyYaw - cy)
    }
    this.seatLean0 = 0
    this.pose.seat = 1
  }

  private seatStep(dt: number): void {
    const car = this.seatCar!
    const mode = this.seatMode!
    this.seatU += dt
    this.time += dt
    this.breathT += dt
    car.updateWorldMatrix(true, false)
    const u = clamp(this.seatU / this.seatDur, 0, 1)
    const [p0, pd, p1] = this.seatP
    const enter = mode === 'enter'
    // pelvis path: start -> door line -> seat (enter), seat -> door line -> stand (exit)
    const a = enter ? 0.34 : 0.62
    let lx: number
    let ly: number
    let lz: number
    const hStand = this.d.hipY
    if (enter) {
      const k1 = smooth(0, a, u)
      const k2 = smooth(a * 0.8, 1, u)
      const dip = Math.sin(Math.PI * smooth(0.1, 0.8, u))
      lx = lerp(lerp(p0.x, pd.x, k1), p1.x, k2)
      lz = lerp(lerp(p0.z, pd.z, k1), p1.z, k2)
      ly = lerp(lerp(p0.y, p0.y - 0.03, k1), p1.y, smooth(0.22, 0.95, u)) - 0.06 * dip
    } else {
      const k1 = smooth(0.12, a, u)
      const k2 = smooth(a * 0.9, 1, u)
      const dip = Math.sin(Math.PI * smooth(0.05, 0.85, u))
      lx = lerp(lerp(p0.x, pd.x, k1), p1.x, k2)
      lz = lerp(lerp(p0.z, pd.z, k1), p1.z, k2)
      ly = lerp(p0.y, p1.y, smooth(0.1, 0.9, u)) - 0.05 * dip
    }
    const P = vP.set(lx, ly, lz)
    car.localToWorld(P)
    const cy = this.carYaw(car)
    this.px = P.x
    this.pz = P.z
    this.pelvisY = P.y
    const yl = lerp(this.seatY0, this.seatY1, enter ? smooth(0.3, 0.9, u) : smooth(0.3, 0.95, u))
    this.bodyYaw = wrap(cy + yl)
    // feet
    const lead = enter ? [[0.04, 0.52], [0.26, 0.78]] : [[0.12, 0.6], [0.3, 0.88]]
    for (let i = 0; i < 2; i++) {
      const l = this.legs[i]
      const w = clamp((u - lead[i][0]) / (lead[i][1] - lead[i][0]), 0, 1)
      const e = w * w * (3 - 2 * w)
      const F = vA.set(lerp(this.seatF0[i].x, this.seatF1[i].x, e), lerp(this.seatF0[i].y, this.seatF1[i].y, e), lerp(this.seatF0[i].z, this.seatF1[i].z, e))
      F.y += 0.2 * Math.sin(Math.PI * w)
      car.localToWorld(F)
      l.ax = F.x
      l.ay = F.y
      l.az = F.z
      l.planted = w >= 1 || w <= 0
      l.yaw = this.bodyYaw + l.side * 0.1
      l.pitch = lerp(0.1, enter ? 0.25 : 0.02, enter ? e : 1 - e) * (1 - 0.5 * Math.sin(Math.PI * w))
      l.gx = F.x
      l.gz = F.z
      l.gy = F.y
      l.gyaw = l.yaw
    }
    // spine: duck through the door frame, then sit up
    const duck = Math.sin(Math.PI * smooth(0.08, enter ? 0.82 : 0.9, u))
    this.pitchP = -0.42 * duck
    this.pitchS = -0.38 * duck
    this.yawP = 0
    this.rollP = 0
    this.swayX = 0
    this.offX = 0
    this.offZ = 0
    const p = this.pose
    p.sway = 0
    p.lean = 0
    p.twist = (enter ? 0.35 : -0.3) * Math.sin(Math.PI * smooth(0.1, 0.8, u)) * (enter ? 1 : 1)
    p.breath = Math.sin(this.breathT * (0.3 + 0.4) * TAU)
    // arms: door-side hand reaches for the frame, then both go to the wheel
    const wheel = enter ? smooth(0.55, 1, u) : 1 - smooth(0, 0.35, u)
    const reach = Math.sin(Math.PI * smooth(0.05, enter ? 0.7 : 0.55, u))
    p.armSwing[0] = lerp(0.12, 1.28, wheel) + 0.9 * reach * (1 - wheel)
    p.armSwing[1] = lerp(0.12, 1.25, wheel)
    p.armElbow[0] = lerp(0.2, 0.75, wheel) + 0.3 * reach
    p.armElbow[1] = lerp(0.2, 0.8, wheel)
    p.bob = this.pelvisY - hStand
    this.solve()
    if (u >= 1) {
      this.seatMode = null
      this.pose.seat = 0
      const done = this.seatDone
      this.seatDone = null
      if (!enter) {
        // hand back to the walking solver exactly where the animation ended
        const y = this.bodyYaw
        const x = this.px
        const z = this.pz
        this.reset(x, z, y, this.groundFn)
      }
      done?.()
    }
  }

  /** knee flexion in radians, for tests */
  kneeFlex(i: number): number {
    return -2 * Math.asin(clamp(this.j.knees[i].quaternion.x, -1, 1))
  }
}
