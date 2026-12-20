export interface CarSpecIn {
  kw: number
  mass: number
  grip: number
  brake100: number
  top: number
  launchMul?: number
  shiftTime?: number
  baseKw?: number
  gripDelta?: number
  offroad?: boolean
}

export interface CarParams {
  mass: number
  kw: number
  mu: number
  brakeDecel: number
  topMs: number
  launchMul: number
  shiftTime: number
  L: number
  a: number
  b: number
  iz: number
  h: number
  cdA: number
  maxSteer: number
  offroad: boolean
}

export interface CarState {
  x: number
  z: number
  yaw: number
  u: number
  v: number
  omega: number
  steer: number
  steerIn: number
  ax: number
  gear: number
  shiftTimer: number
  rpm: number
  spin: number
  slip: number
  stalled: boolean
  throttleApplied: number
}

export interface CarInput {
  throttle: number
  brake: number
  steer: number
  handbrake: boolean
}

const G = 9.81
const ETA = 0.9
const NU = 0.92
const RHO_HALF = 0.6
const CROLL = 0.015
const BRAKE_CAL = 0.964
const TRACTION_K = 1.32
const SHIFT_CUT = 0.36
const GEAR_FRACTIONS = [0.17, 0.3, 0.45, 0.62, 0.8, 1.01]

export function gripToMu(grip: number): number {
  return 0.6 + 1.35 * grip
}

export function makeParams(s: CarSpecIn): CarParams {
  const L = 2.97
  const a = 1.35
  const b = L - a
  const topMs = s.top / 3.6
  const baseKw = s.baseKw ?? s.kw
  const froll = CROLL * s.mass * G
  const cdA = Math.max(0.3, (0.85 * ETA * baseKw * 1000 / topMs - froll) / (RHO_HALF * topMs * topMs))
  const v100 = 100 / 3.6
  return {
    mass: s.mass,
    kw: s.kw,
    mu: gripToMu(s.grip + (s.gripDelta ?? 0)),
    brakeDecel: (BRAKE_CAL * v100 * v100) / (2 * s.brake100),
    topMs,
    launchMul: s.launchMul ?? 1,
    shiftTime: s.shiftTime ?? 0.26,
    L,
    a,
    b,
    iz: s.mass * a * b * 1.15,
    h: 0.5,
    cdA,
    maxSteer: 0.52,
    offroad: !!s.offroad,
  }
}

export function newCarState(x = 0, z = 0, yaw = 0): CarState {
  return { x, z, yaw, u: 0, v: 0, omega: 0, steer: 0, steerIn: 0, ax: 0, gear: 1, shiftTimer: 0, rpm: 900, spin: 0, slip: 0, stalled: false, throttleApplied: 0 }
}

function clamp(x: number, a: number, b: number): number {
  return x < a ? a : x > b ? b : x
}

function smooth(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}

export function worldVelocity(s: CarState): [number, number] {
  const sy = Math.sin(s.yaw)
  const cy = Math.cos(s.yaw)
  return [-s.u * sy - s.v * cy, -s.u * cy + s.v * sy]
}

export function setWorldVelocity(s: CarState, vx: number, vz: number): void {
  const sy = Math.sin(s.yaw)
  const cy = Math.cos(s.yaw)
  s.u = -vx * sy - vz * cy
  s.v = -vx * cy + vz * sy
}

export function speedMs(s: CarState): number {
  return Math.hypot(s.u, s.v)
}

export function stepCar(p: CarParams, s: CarState, inp: CarInput, dt: number, surf = 1, rough = 0): void {
  const m = p.mass
  const mu = p.mu * surf
  const speed = Math.abs(s.u)

  const maxSt = p.maxSteer / (1 + (speed / 20) * (speed / 20))
  const inRate = inp.steer === 0 ? 11 : 3.2 + 4.5 * (1 - clamp(speed / 45, 0, 1))
  s.steerIn += (inp.steer - s.steerIn) * Math.min(1, dt * inRate)
  const target = s.steerIn * maxSt
  s.steer += (target - s.steer) * Math.min(1, dt * 12)
  const delta = s.steer
  const cd = Math.cos(delta)
  const sd = Math.sin(delta)

  const wf0 = (m * G * p.b) / p.L
  const wr0 = (m * G * p.a) / p.L
  const dN = (m * s.ax * p.h) / p.L
  const nf = Math.max(0.15 * wf0, wf0 - dN)
  const nr = Math.max(0.15 * wr0, wr0 + dN)

  s.shiftTimer = Math.max(0, s.shiftTimer - dt)
  const topGear = GEAR_FRACTIONS.length
  const ratio = speed / p.topMs
  if (s.u > 0) {
    if (s.gear < topGear && ratio > GEAR_FRACTIONS[s.gear - 1] && inp.throttle > 0.1) {
      s.gear++
      s.shiftTimer = p.shiftTime
    }
    while (s.gear > 1 && ratio < GEAR_FRACTIONS[s.gear - 2] * 0.82) s.gear--
  } else if (speed < 1) s.gear = 1

  const thr = s.stalled ? 0 : inp.throttle
  s.throttleApplied = thr
  let fdrive = 0
  if (thr > 0) {
    const sp = Math.max(s.u, 0)
    const lim = clamp((p.topMs + 1.0 - sp) / 1.2, 0, 1)
    let f = (p.kw * 1000 * ETA) / Math.max(sp, 6)
    f *= thr * lim
    if (s.shiftTimer > 0) f *= SHIFT_CUT
    fdrive = f
  } else if (thr < 0) {
    const sp = Math.max(-s.u, 0)
    const lim = clamp((11 - sp) / 2, 0, 1)
    fdrive = -Math.min(m * 4.5, ((p.kw * 1000 * ETA) / Math.max(sp, 6)) * 0.5) * -thr * lim
  }

  const fxMax = NU * mu * nr * p.launchMul * TRACTION_K
  s.spin += ((Math.abs(fdrive) > fxMax ? 1 : 0) - s.spin) * Math.min(1, dt * 8)
  if (fdrive > fxMax) fdrive = fxMax * 0.97
  else if (fdrive < -fxMax) fdrive = -fxMax * 0.97

  const dir = s.u > 0.05 ? 1 : s.u < -0.05 ? -1 : 0
  let fbTotal = inp.brake * m * p.brakeDecel
  if (dir === 0 && inp.brake > 0) fbTotal = Math.min(fbTotal, m * Math.abs(s.u) / dt)
  else fbTotal = Math.min(fbTotal, (m * Math.abs(s.u)) / dt)
  const fbf = fbTotal * 0.62
  const fbr = fbTotal * 0.38
  const hb = inp.handbrake ? 1 : 0

  const brakeSign = dir === 0 ? (s.u >= 0 ? 1 : -1) : dir
  let fxf = -brakeSign * fbf
  const fxfCap = mu * nf
  if (Math.abs(fxf) > fxfCap) fxf = Math.sign(fxf) * fxfCap
  let fxr = fdrive - brakeSign * fbr
  if (hb) fxr += -brakeSign * Math.min(0.5 * mu * nr, (m * Math.abs(s.u)) / (2 * dt))
  const fxrCap = mu * nr
  if (Math.abs(fxr) > fxrCap) fxr = Math.sign(fxr) * fxrCap

  // Back off longitudinal traction only while the rear wheels need some
  // of their friction budget for steering. Straight-line drive stays intact.
  if (thr > 0 && !hb && fxr > 0) {
    const demand = smooth(0, .9, speed * speed * Math.abs(sd) / (p.L * mu * G))
    fxr = Math.min(fxr, fxrCap * (1 - .28 * demand))
  }
  const capF = Math.sqrt(Math.max(1, (mu * nf) ** 2 - fxf * fxf))
  const capR = Math.sqrt(Math.max(1, (mu * nr) ** 2 - fxr * fxr)) * (1 - .44 * hb)

  const vyf = s.v + p.a * s.omega
  const vxfw = s.u * cd + vyf * sd
  const vyfw = -s.u * sd + vyf * cd
  const alphaF = Math.atan2(vyfw, Math.max(Math.abs(vxfw), 1.2))
  const vyr = s.v - p.b * s.omega
  const alphaR = Math.atan2(vyr, Math.max(Math.abs(s.u), 1.2))
  const CA = 11
  const fyfw = -capF * Math.tanh((CA * nf * alphaF) / capF)
  const fyr = -capR * Math.tanh((CA * nr * alphaR) / capR)

  const fxfCar = fxf * cd - fyfw * sd
  const fyfCar = fxf * sd + fyfw * cd

  const aero = RHO_HALF * p.cdA * s.u * Math.abs(s.u)
  const roll = CROLL * (1 + rough * 4) * m * G * Math.tanh(s.u / 0.6)
  const fxSum = fxfCar + fxr - aero - roll
  const udot = fxSum / m + s.v * s.omega
  const vdot = (fyfCar + fyr) / m - s.u * s.omega
  const wdot = (p.a * fyfCar - p.b * fyr) / p.iz

  s.ax += (fxSum / m - s.ax) * Math.min(1, dt * 8)
  const u1 = s.u + udot * dt
  if (inp.brake > 0 && thr <= 0 && s.u * u1 < 0 && Math.abs(s.u) < 2 && fbTotal > 0 && inp.throttle >= 0) s.u = 0
  else s.u = u1
  let vN = s.v + vdot * dt
  let wN = s.omega + wdot * dt
  // Damp rear-axle slip while preserving the lateral velocity of a turn.
  // Allow a brief larger slip under hard braking or the handbrake,
  // then recover progressively between ~7 and 15 degrees of rear slip.
  const slide = (hb ? 1 : .62 * smooth(.6, 1, inp.brake)) * smooth(5, 14, speed)
  const catchSlide = smooth(.13, .27, Math.abs(alphaR))
  // A turn at speed u demands lateral acceleration u * yawRate.
  const yawLimit = (1 + .28 * slide) * mu * G / Math.max(5, speed)
  wN = clamp(wN, -yawLimit, yawLimit)
  const returnRate = inp.steer === 0 ? 4.5 : 1.75 - slide + 2.8 * catchSlide
  wN *= Math.exp(-dt * returnRate)
  const rearSlip = vN - p.b * wN
  const recovery = 5.2 - 3.9 * slide + 3 * catchSlide
  vN -= rearSlip * (1 - Math.exp(-dt * recovery))

  const k = smooth(2.0, 6.0, speed)
  const wk = (s.u * Math.tan(delta)) / p.L
  const vk = p.b * wk
  s.omega = wN * k + wk * (1 - k)
  s.v = vN * k + vk * (1 - k)

  s.slip = clamp(Math.max(Math.abs(alphaR) / 0.22, Math.abs(alphaF) / 0.3), 0, 1.5) * smooth(3, 8, speed)

  const sy = Math.sin(s.yaw)
  const cy = Math.cos(s.yaw)
  const vx = -s.u * sy - s.v * cy
  const vz = -s.u * cy + s.v * sy
  s.x += vx * dt
  s.z += vz * dt
  s.yaw += s.omega * dt

  const r = speed / p.topMs
  const gi = s.gear - 1
  const lo = gi === 0 ? 0 : GEAR_FRACTIONS[gi - 1] * 0.82
  const hi = GEAR_FRACTIONS[gi]
  const f = clamp((r - lo) / Math.max(0.05, hi - lo), 0, 1)
  const target_rpm = (s.stalled ? 0 : 1100) + f * 5600 + Math.abs(thr) * 400
  s.rpm += (target_rpm - s.rpm) * Math.min(1, dt * 14)
}

export function measureZeroTo100(p: CarParams): number {
  const s = newCarState()
  const dt = 1 / 120
  const target = 100 / 3.6
  let t = 0
  while (s.u < target && t < 30) {
    stepCar(p, s, { throttle: 1, brake: 0, steer: 0, handbrake: false }, dt)
    t += dt
  }
  return t
}

export function measureTop(p: CarParams): number {
  const s = newCarState()
  const dt = 1 / 60
  for (let i = 0; i < 60 * 80; i++) stepCar(p, s, { throttle: 1, brake: 0, steer: 0, handbrake: false }, dt)
  return s.u * 3.6
}

export function measureBrake(p: CarParams): number {
  const s = newCarState()
  s.u = 100 / 3.6
  s.gear = 4
  const dt = 1 / 120
  let d = 0
  let t = 0
  while (s.u > 0.05 && t < 20) {
    stepCar(p, s, { throttle: 0, brake: 1, steer: 0, handbrake: false }, dt)
    d += s.u * dt
    t += dt
  }
  return d
}
