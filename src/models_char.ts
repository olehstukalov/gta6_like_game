import * as THREE from 'three'
import { art } from './art'
import { DeerRole, WeaponId } from './data'

import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { dressLuke } from './luke'
import { Footfall, HumanDims, HumanJoints, HumanMotion } from './human_motion'
import { humanAudio } from './human_audio'

export interface LukeOpts {
  crouch: boolean
  armed: boolean
  aiming: boolean
  sprint: boolean
  carrying: boolean
  pitch: number
  /** world position of the pelvis on the ground; the motion solver plants feet against it */
  x?: number
  z?: number
  /** where the camera looks; the body only follows it while aiming or after a big swing */
  yaw?: number
  /** 0..1 breathlessness */
  effort?: number
  ground?: (x: number, z: number) => number
}

export interface LukeRig {
  root: THREE.Group
  group: THREE.Group
  weapon: THREE.Group
  motion: HumanMotion
  /** heading of the body, which is not always the camera yaw */
  bodyYaw(): number
  update(dt: number, speed: number, opts: LukeOpts): void
  setClothes(c: { torso: boolean; feet: boolean; head: boolean }): void
  setWeapon(id: WeaponId | null, scope: number): void
  setDead(dead: boolean): void
}

const skinMat = new THREE.MeshStandardMaterial({ color: 0xd2a07a, roughness: 0.8 })

export const LUKE_DIMS: HumanDims = { hipHalf: 0.094, thigh: 0.44, shin: 0.425, ankle: 0.085, heel: 0.09, ball: 0.12, toe: 0.205, hipY: 0.95 }

function smoothstep01(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/**
 * dressLuke builds each leg as one stiff group. Give it a knee and an ankle: the trousers become
 * a skinned mesh (soft bend through the knee, no gap), and the shoes ride on the ankle.
 */
function articulateLeg(leg: THREE.Group, d: HumanDims): { knee: THREE.Bone; ankle: THREE.Bone } {
  const hip = new THREE.Bone()
  const knee = new THREE.Bone()
  const ankle = new THREE.Bone()
  knee.position.y = -d.thigh
  ankle.position.y = -d.shin
  hip.add(knee)
  knee.add(ankle)
  leg.add(hip)
  const meshes = leg.children.filter((c): c is THREE.Mesh => (c as THREE.Mesh).isMesh === true)
  const pants = meshes[0]
  const shoes = meshes.slice(1)
  if (pants) {
    const geo = pants.geometry
    const pos = geo.getAttribute('position')
    const idx = new Uint16Array(pos.count * 4)
    const wts = new Float32Array(pos.count * 4)
    for (let i = 0; i < pos.count; i++) {
      const up = smoothstep01(-d.thigh - 0.06, -d.thigh + 0.06, pos.getY(i)) // 1 above the knee
      idx[i * 4] = 0
      idx[i * 4 + 1] = 1
      wts[i * 4] = up
      wts[i * 4 + 1] = 1 - up
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4))
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(wts, 4))
    const skinned = new THREE.SkinnedMesh(geo, pants.material)
    skinned.castShadow = true
    skinned.frustumCulled = false
    leg.add(skinned)
    leg.remove(pants)
    let root: THREE.Object3D = leg
    while (root.parent) root = root.parent
    root.updateMatrixWorld(true)
    skinned.bind(new THREE.Skeleton([hip, knee, ankle]))
  }
  for (const m of shoes) {
    leg.remove(m)
    m.position.y = d.thigh + d.shin
    ankle.add(m)
  }
  return { knee, ankle }
}

export function buildLuke(): LukeRig {
  const group = new THREE.Group()
  const root = new THREE.Group()
  group.add(root)
  const hips = new THREE.Group()
  hips.position.y = .95
  root.add(hips)
  const {elbows,legs,arms,boots,sneaks,sleeves,sleeveShirts,shirt,jacket,head,cap,torsoPivot} = dressLuke(hips)
  const knees: THREE.Object3D[] = []
  const ankles: THREE.Object3D[] = []
  for (const leg of legs) {
    const j = articulateLeg(leg, LUKE_DIMS)
    knees.push(j.knee)
    ankles.push(j.ankle)
  }
  const joints: HumanJoints = { hips, spine: torsoPivot, head, legs, knees, ankles, arms, elbows }
  const motion = new HumanMotion(joints, LUKE_DIMS)

  const weapon = new THREE.Group()
  weapon.position.set(0.02, 0.4, -0.12)
  torsoPivot.add(weapon)

  let aimBlend = 0
  let armedBlend = 0
  let dead = false
  const flat = (): number => 0
  const rig: LukeRig = {
    root,
    group,
    weapon,
    motion,
    bodyYaw: () => motion.bodyYaw,
    update(dt, speed, o) {
      if (dead) return
      aimBlend += ((o.aiming ? 1 : 0) - aimBlend) * Math.min(1, dt * 12)
      armedBlend += ((o.armed ? 1 : 0) - armedBlend) * Math.min(1, dt * 8)
      const armedUp = o.armed && !o.carrying
      motion.update({
        dt,
        x: o.x ?? group.position.x,
        z: o.z ?? group.position.z,
        aimYaw: o.yaw ?? group.rotation.y,
        faceAim: armedUp || o.aiming,
        crouch: o.crouch,
        sprint: o.sprint,
        effort: o.effort ?? 0,
        ground: o.ground ?? flat,
      })
      group.rotation.y = motion.bodyYaw
      if (motion.seating) group.position.set(motion.x, 0, motion.z)
      const P = motion.pose
      const seated = P.seat > 0.5
      const hold = seated ? 0 : o.carrying ? 0 : armedBlend
      const lift = seated ? 0 : o.carrying ? .9 : 0
      // spine and head: lean, counter-rotation against the pelvis, breathing
      const calm = 1 - hold * 0.85
      torsoPivot.rotation.set(motion.pitchS * (seated ? 1 : calm) + P.breath * 0.012 * (0.4 + (o.effort ?? 0)), P.twist * calm, 0, 'YXZ')
      const lean = motion.pitchP + motion.pitchS
      head.rotation.set(Math.max(-0.5, Math.min(0.5, o.pitch)) * 0.8 - lean * 0.65, -(motion.yawP + P.twist * calm) * 0.7, 0, 'YXZ')
      const b = P.breath * (0.005 + (o.effort ?? 0) * 0.02)
      shirt.scale.set(1 + b * 1.2, 1 + b * 0.25, 1 + b * 1.7)
      jacket.scale.copy(shirt.scale)
      // arms: swing against the legs, or hold the weapon
      const s0 = P.armSwing[0] * (1 - hold)
      const s1 = P.armSwing[1] * (1 - hold)
      const out = (o.sprint ? 0.1 : 0.03) * (1 - hold)
      arms[0].rotation.set(lift + s0 + hold*(.79+.31*aimBlend), -.49*hold, -.075-out+.38*hold, 'YXZ')
      arms[1].rotation.set(lift + s1 + hold*(.12+.32*aimBlend), .22*hold, .075+out, 'YXZ')
      elbows[0].rotation.x = .085 + hold*(.88 + o.pitch*.48) + P.armElbow[0] * (1 - hold)
      elbows[1].rotation.x = .085 + hold*(1.85 + o.pitch*.48) + P.armElbow[1] * (1 - hold)
      weapon.rotation.x = armedBlend > 0.05 ? o.pitch * 0.6 : 0
      weapon.position.set(0.147 - aimBlend * 0.025, 0.41 + aimBlend * 0.105, -0.32)
      void speed
    },
    setClothes(c) {
      shirt.visible = !c.torso
      jacket.visible = c.torso
      for (const s of sleeves) s.visible = c.torso
      for (const s of sleeveShirts) s.visible = !c.torso
      for (const b of boots) b.visible = c.feet
      for (const s of sneaks) s.visible = !c.feet
      cap.visible = c.head
    },
    setWeapon(id, scope) {
      while (weapon.children.length) weapon.remove(weapon.children[0])
      if (id) weapon.add(buildWeaponMesh(id, scope))
      weapon.visible = !!id
    },
    setDead(d) {
      dead = d
      root.rotation.x = d ? -Math.PI / 2 : 0
      root.position.y = d ? 0.15 : 0
      if (!d) motion.invalidate()
    },
  }
  return rig
}

export function buildWeaponMesh(id: WeaponId, scope: number): THREE.Group {
  const g = new THREE.Group()
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.7 })
  const steel = new THREE.MeshStandardMaterial({ color: 0x26282c, roughness: 0.4, metalness: 0.8 })
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0): void => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.rotation.x = rx
    g.add(m)
  }
  const cyl = (r: number, l: number): THREE.CylinderGeometry => new THREE.CylinderGeometry(r, r, l, 8)
  if (id === 'pistol') {
    add(new THREE.BoxGeometry(0.04, 0.05, 0.2), steel, 0, 0, -0.1)
    add(new THREE.BoxGeometry(0.035, 0.1, 0.05), steel, 0, -0.07, -0.02)
  } else if (id === 'shotgun') {
    add(cyl(0.017, 0.8), steel, 0, 0, -0.5, Math.PI / 2)
    add(cyl(0.02, 0.3), wood, 0, -0.035, -0.5, Math.PI / 2)
    add(new THREE.BoxGeometry(0.05, 0.08, 0.35), wood, 0, -0.02, 0.1)
  } else {
    const heavy = id === 'heavy'
    add(cyl(heavy ? 0.024 : 0.016, heavy ? 0.95 : 0.8), steel, 0, 0, -0.55, Math.PI / 2)
    add(new THREE.BoxGeometry(0.05, 0.07, 0.3), steel, 0, 0, -0.1)
    add(new THREE.BoxGeometry(0.05, 0.1, 0.34), wood, 0, -0.02, 0.2)
    add(new THREE.BoxGeometry(0.045, 0.05, 0.4), wood, 0, -0.045, -0.35)
    if (scope > 0) add(cyl(scope >= 8 ? 0.028 : 0.022, scope >= 8 ? 0.38 : 0.28), steel, 0, 0.065, -0.12, Math.PI / 2)
  }
  g.traverse((o) => (o.castShadow = true))
  return g
}

export interface DeerRig {
  group: THREE.Group
  legs: THREE.Group[]
  neck: THREE.Group
  head: THREE.Group
  body: THREE.Group
  update(dt: number, speed: number, state: 'graze' | 'alert' | 'flee' | 'lured', t: number): void
  setDead(): void
}

function deerMat(fallback: number): THREE.MeshStandardMaterial {
  return art.material('deer', fallback, { roughness: 1, alphaTest: 0.45 })
}

function sphereUV(g: THREE.BufferGeometry, u0: number, u1: number, v0: number, v1: number): void {
  g.computeBoundingBox()
  const bb = g.boundingBox!
  const pos = g.attributes.position
  const uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i)
    const y = pos.getY(i)
    uv[i * 2] = u0 + ((z - bb.min.z) / (bb.max.z - bb.min.z || 1)) * (u1 - u0)
    uv[i * 2 + 1] = v0 + ((y - bb.min.y) / (bb.max.y - bb.min.y || 1)) * (v1 - v0)
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

const antlerMats = new Map<number, THREE.MeshStandardMaterial>()

export function buildDeer(role: DeerRole): DeerRig {
  const group = new THREE.Group()
  const scale = role === 'doe' ? 0.88 : role === 'young' ? 0.95 : role === 'mature' ? 1.05 : 1.15
  const inner = new THREE.Group()
  inner.scale.setScalar(scale)
  group.add(inner)
  const bodyG = new THREE.Group()
  inner.add(bodyG)
  const fur = deerMat(0x8a5a35)
  const furLight = deerMat(0xa87a52)

  const torso = new THREE.SphereGeometry(0.5, 14, 10)
  torso.scale(0.36, 0.42, 1.0)
  sphereUV(torso, 0.34, 0.83, 0.36, 0.6)
  const tm = new THREE.Mesh(torso, fur)
  tm.position.y = 1.0
  tm.castShadow = true
  bodyG.add(tm)

  const neck = new THREE.Group()
  neck.position.set(0, 1.15, -0.62)
  const neckG = new THREE.CylinderGeometry(0.1, 0.17, 0.62, 8)
  neckG.translate(0, 0.28, 0)
  neckG.rotateX(-0.5)
  sphereUV(neckG, 0.2, 0.33, 0.5, 0.68)
  const nm = new THREE.Mesh(neckG, fur)
  nm.castShadow = true
  neck.add(nm)
  const head = new THREE.Group()
  head.position.set(0, 0.62, -0.32)
  const headG = new THREE.SphereGeometry(0.5, 10, 8)
  headG.scale(0.14, 0.17, 0.3)
  sphereUV(headG, 0.09, 0.29, 0.65, 0.77)
  const hm = new THREE.Mesh(headG, furLight)
  hm.position.set(0, 0, -0.1)
  hm.castShadow = true
  head.add(hm)
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.2, 5), fur)
    ear.position.set(sx * 0.1, 0.12, 0.02)
    ear.rotation.z = -sx * 0.7
    head.add(ear)
  }
  neck.add(head)
  bodyG.add(neck)

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22, 6), new THREE.MeshStandardMaterial({ color: 0xe8dcc8, roughness: 1 }))
  tail.position.set(0, 1.12, 0.98)
  tail.rotation.x = -0.9
  bodyG.add(tail)

  const legs: THREE.Group[] = []
  const legPos: Array<[number, number, number]> = [[-0.14, 0.9, -0.58], [0.14, 0.9, -0.58], [-0.14, 0.9, 0.58], [0.14, 0.9, 0.58]]
  legPos.forEach(([x, y, z], i) => {
    const leg = new THREE.Group()
    leg.position.set(x, y, z)
    const lg = new THREE.CylinderGeometry(0.05, 0.035, 0.9, 6)
    lg.translate(0, -0.45, 0)
    sphereUV(lg, i < 2 ? 0.25 : 0.65, i < 2 ? 0.4 : 0.88, 0.06, 0.34)
    const lm = new THREE.Mesh(lg, fur)
    lm.castShadow = true
    leg.add(lm)
    const hoof = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.09), new THREE.MeshStandardMaterial({ color: 0x1b1a1a }))
    hoof.position.y = -0.9
    leg.add(hoof)
    bodyG.add(leg)
    legs.push(leg)
  })

  if (role !== 'doe') {
    const sc = role === 'young' ? 0.5 : role === 'mature' ? 0.95 : 1.4
    let mat = antlerMats.get(0)
    if (!mat) {
      mat = art.material('deer', 0x9b7e55, { roughness: 1, alphaTest: 0.6, side: THREE.DoubleSide })
      antlerMats.set(0, mat)
    }
    for (const sx of [-1, 1]) {
      const pg = new THREE.PlaneGeometry(0.62 * sc, 0.35 * sc)
      const uv = pg.attributes.uv as THREE.BufferAttribute
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.117 + uv.getX(i) * (0.527 - 0.117), 0.755 + uv.getY(i) * (0.985 - 0.755))
      const pl = new THREE.Mesh(pg, mat)
      pl.rotation.y = -Math.PI / 2 + sx * 0.35
      pl.position.set(sx * 0.05, 0.3 + 0.1 * sc, 0.04)
      head.add(pl)
    }
  }

  const rig: DeerRig = {
    group,
    legs,
    neck,
    head,
    body: bodyG,
    update(dt, speed, state, t) {
      const gallop = state === 'flee'
      const f = Math.min(1, speed / 3)
      const rate = gallop ? 16 : 6
      const amp = gallop ? 0.9 : 0.5
      legs[0].rotation.x = Math.sin(t * rate) * amp * f
      legs[1].rotation.x = Math.sin(t * rate + (gallop ? 0.4 : Math.PI)) * amp * f
      legs[2].rotation.x = Math.sin(t * rate + (gallop ? Math.PI : 0)) * amp * f
      legs[3].rotation.x = Math.sin(t * rate + (gallop ? Math.PI + 0.4 : Math.PI)) * amp * f
      bodyG.position.y = gallop ? Math.abs(Math.sin(t * rate)) * 0.12 : 0
      const targetNeck = state === 'graze' ? 0.9 : state === 'alert' ? -0.25 : gallop ? 0.1 : 0.25
      neck.rotation.x += (targetNeck - neck.rotation.x) * Math.min(1, dt * 6)
    },
    setDead() {
      group.rotation.z = Math.PI / 2
      group.position.y = 0.35
      for (const l of legs) l.rotation.x = 0.2
      neck.rotation.x = 0.5
    },
  }
  return rig
}

export interface PedRig {
  group: THREE.Group
  legs: THREE.Object3D[]
  motion: HumanMotion
  female: boolean
  update(dt: number, speed: number): void
  fall(): void
}

const PED_DIMS: HumanDims = { hipHalf: 0.094, thigh: 0.43, shin: 0.4, ankle: 0.07, heel: 0.08, ball: 0.1, toe: 0.19, hipY: 0.9 }
const pedGeo: Array<THREE.BufferGeometry | null> = [null, null]
const pedMats = new Map<string, THREE.MeshStandardMaterial>()
const skinTones = [0xd2a07a, 0xe5b597, 0xb07a58, 0x8a5a40].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }))
const shoeMat = new THREE.MeshStandardMaterial({ color: 0x1d1c1e, roughness: 0.7 })

function pedMat(key: string, make: () => THREE.Color): THREE.MeshStandardMaterial {
  let m = pedMats.get(key)
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: make(), roughness: 0.9 })
    pedMats.set(key, m)
  }
  return m
}

// bone indices of the pedestrian skeleton
const B = { hips: 0, spine: 1, head: 2, armL: 3, elbowL: 4, armR: 5, elbowR: 6, hipL: 7, kneeL: 8, ankleL: 9, hipR: 10, kneeR: 11, ankleR: 12 }

/** One merged, skinned body per sex; every pedestrian shares it and only the materials differ. */
function pedGeometry(female: boolean): THREE.BufferGeometry {
  const cached = pedGeo[female ? 1 : 0]
  if (cached) return cached
  const d = PED_DIMS
  const parts: THREE.BufferGeometry[][] = [[], [], [], [], []] // pants, shirt, skin, hair, shoes
  const add = (group: number, geo: THREE.BufferGeometry, bone: number, x: number, y: number, z: number): void => {
    geo.translate(x, y, z)
    const n = geo.getAttribute('position').count
    const si = new Uint16Array(n * 4)
    const sw = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) {
      si[i * 4] = bone
      sw[i * 4] = 1
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4))
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4))
    parts[group].push(geo)
  }
  const hy = d.hipY
  const knee = hy - d.thigh
  add(0, new THREE.BoxGeometry(0.31, 0.2, 0.2), B.hips, 0, hy, 0)
  for (const s of [-1, 1]) {
    const x = s * d.hipHalf
    const hipB = s < 0 ? B.hipL : B.hipR
    const kneeB = s < 0 ? B.kneeL : B.kneeR
    const ankB = s < 0 ? B.ankleL : B.ankleR
    const armB = s < 0 ? B.armL : B.armR
    const elbB = s < 0 ? B.elbowL : B.elbowR
    add(0, new THREE.CylinderGeometry(0.08, 0.062, d.thigh, 8), hipB, x, hy - d.thigh / 2, 0)
    add(0, new THREE.SphereGeometry(0.064, 8, 6), hipB, x, knee, 0)
    add(0, new THREE.CylinderGeometry(0.06, 0.046, d.shin, 8), kneeB, x, knee - d.shin / 2, 0)
    add(4, new THREE.BoxGeometry(0.095, 0.09, 0.27), ankB, x, 0.045, -0.055)
    // arms
    const sx = s * 0.215
    const sh = hy + 0.5
    add(1, new THREE.CylinderGeometry(0.047, 0.042, 0.28, 8), armB, sx, sh - 0.14, 0)
    add(1, new THREE.SphereGeometry(0.056, 8, 6), armB, sx, sh, 0)
    add(2, new THREE.CylinderGeometry(0.038, 0.032, 0.25, 8), elbB, sx, sh - 0.27 - 0.125, 0)
    add(2, new THREE.BoxGeometry(0.07, 0.085, 0.045), elbB, sx, sh - 0.27 - 0.25 - 0.035, 0)
  }
  add(1, new THREE.BoxGeometry(female ? 0.34 : 0.38, 0.56, 0.21), B.spine, 0, hy + 0.31, 0)
  add(2, new THREE.CylinderGeometry(0.04, 0.045, 0.1, 8), B.head, 0, hy + 0.64, 0)
  add(2, new THREE.BoxGeometry(0.19, 0.23, 0.21), B.head, 0, hy + 0.76, 0)
  add(3, new THREE.BoxGeometry(0.205, 0.09, 0.22), B.head, 0, hy + 0.89, 0)
  if (female) add(3, new THREE.BoxGeometry(0.205, 0.27, 0.09), B.head, 0, hy + 0.77, 0.095)
  const merged = mergeGeometries(
    parts.map((list) => mergeGeometries(list, false)!),
    true,
  )!
  pedGeo[female ? 1 : 0] = merged
  return merged
}

export function buildPed(seed: number): PedRig {
  const group = new THREE.Group()
  const r = (n: number): number => {
    const x = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453
    return x - Math.floor(x)
  }
  const female = r(7) < 0.5
  const d = PED_DIMS
  const shirt = pedMat('s' + Math.floor(r(1) * 24), () => new THREE.Color().setHSL(Math.floor(r(1) * 24) / 24, 0.45, 0.45))
  const pants = pedMat('p' + Math.floor(r(2) * 12) + Math.floor(r(4) * 3), () => new THREE.Color().setHSL(Math.floor(r(2) * 12) / 12, 0.2, 0.2 + Math.floor(r(4) * 3) * 0.06))
  const hairM = pedMat('h' + Math.floor(r(3) * 6), () => new THREE.Color().setHSL(0.07, 0.4, 0.08 + Math.floor(r(3) * 6) * 0.06))
  const skin = skinTones[Math.floor(r(5) * skinTones.length) % skinTones.length]

  const bone = (parent: THREE.Object3D, x: number, y: number, z: number): THREE.Bone => {
    const b = new THREE.Bone()
    b.position.set(x, y, z)
    parent.add(b)
    return b
  }
  const hips = bone(group, 0, d.hipY, 0)
  const spine = bone(hips, 0, 0, 0)
  const head = bone(spine, 0, 0, 0)
  const armL = bone(spine, -0.215, 0.5, 0)
  const elbowL = bone(armL, 0, -0.27, 0)
  const armR = bone(spine, 0.215, 0.5, 0)
  const elbowR = bone(armR, 0, -0.27, 0)
  const hipL = bone(hips, -d.hipHalf, 0, 0)
  const kneeL = bone(hipL, 0, -d.thigh, 0)
  const ankleL = bone(kneeL, 0, -d.shin, 0)
  const hipR = bone(hips, d.hipHalf, 0, 0)
  const kneeR = bone(hipR, 0, -d.thigh, 0)
  const ankleR = bone(kneeR, 0, -d.shin, 0)
  // bones were placed in the bind pose with the hips at hipY, so the geometry (built in group space) lines up
  hips.position.y = d.hipY
  head.position.y = d.hipY * 0 + 0 // neck joint sits at the hips; the head mesh carries its own offset
  const bones = [hips, spine, head, armL, elbowL, armR, elbowR, hipL, kneeL, ankleL, hipR, kneeR, ankleR]
  const mesh = new THREE.SkinnedMesh(pedGeometry(female), [pants, shirt, skin, hairM, shoeMat])
  mesh.castShadow = true
  mesh.frustumCulled = false
  group.add(mesh)
  group.updateMatrixWorld(true)
  mesh.bind(new THREE.Skeleton(bones))
  const joints: HumanJoints = { hips, spine, head, legs: [hipL, hipR], knees: [kneeL, kneeR], ankles: [ankleL, ankleR], arms: [armL, armR], elbows: [elbowL, elbowR] }
  const motion = new HumanMotion(joints, d)
  let fallen = false
  motion.onFootfall = (f: Footfall): void => {
    humanAudio()?.pedStep(group.position.x, group.position.z, f)
  }
  const ground = (): number => 0
  return {
    group,
    legs: [hipL, hipR],
    motion,
    female,
    update(dt, speed) {
      if (fallen) return
      const run = speed > 3.4
      motion.update({ dt, x: group.position.x, z: group.position.z, aimYaw: group.rotation.y, faceAim: false, crouch: false, sprint: run, effort: run ? 0.5 : 0, ground })
      group.rotation.y = motion.bodyYaw
      const P = motion.pose
      spine.rotation.set(motion.pitchS, P.twist, 0, 'YXZ')
      head.rotation.set(-(motion.pitchP + motion.pitchS) * 0.6, -(motion.yawP + P.twist) * 0.7, 0, 'YXZ')
      armL.rotation.set(P.armSwing[0], 0, -0.05, 'YXZ')
      armR.rotation.set(P.armSwing[1], 0, 0.05, 'YXZ')
      elbowL.rotation.x = 0.1 + P.armElbow[0]
      elbowR.rotation.x = 0.1 + P.armElbow[1]
    },
    fall() {
      if (fallen) return
      fallen = true
      group.rotation.set(-Math.PI / 2, motion.bodyYaw, 0, 'YXZ')
      group.position.y = 0.2
      // go limp: legs a little apart, knees soft, arms out, head turned
      hips.position.set(0, d.hipY, 0)
      hips.quaternion.identity()
      hipL.rotation.set(0.05, 0, -0.12)
      hipR.rotation.set(-0.08, 0, 0.16)
      kneeL.rotation.x = -0.2
      kneeR.rotation.x = -0.35
      ankleL.rotation.set(0.5, 0, 0)
      ankleR.rotation.set(0.3, 0, 0)
      spine.rotation.set(0.05, 0.15, 0)
      head.rotation.set(0.1, 0.5, 0.1)
      armL.rotation.set(0.35, 0, -0.9)
      armR.rotation.set(-0.2, 0, 0.7)
      elbowL.rotation.x = 0.35
      elbowR.rotation.x = 0.6
      humanAudio()?.pedPain(group.position.x, group.position.z, female)
    },
  }
}
