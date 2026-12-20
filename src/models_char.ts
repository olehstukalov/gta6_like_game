import * as THREE from 'three'
import { art } from './art'
import { DeerRole, WeaponId } from './data'

import { dressLuke } from './luke'

export interface LukeRig {
  group: THREE.Group
  weapon: THREE.Group
  update(dt: number, speed: number, opts: { crouch: boolean; armed: boolean; aiming: boolean; sprint: boolean; carrying: boolean; pitch: number }): void
  setClothes(c: { torso: boolean; feet: boolean; head: boolean }): void
  setWeapon(id: WeaponId | null, scope: number): void
  setDead(dead: boolean): void
}

const skinMat = new THREE.MeshStandardMaterial({ color: 0xd2a07a, roughness: 0.8 })

export function buildLuke(): LukeRig {
  const group = new THREE.Group()
  const root = new THREE.Group()
  group.add(root)
  const hips = new THREE.Group()
  hips.position.y = .95
  root.add(hips)
  const {elbows,legs,arms,boots,sneaks,sleeves,sleeveShirts,shirt,jacket,head,cap,torsoPivot} = dressLuke(hips)

  const weapon = new THREE.Group()
  weapon.position.set(0.02, 0.4, -0.12)
  torsoPivot.add(weapon)

  let t = 0
  let aimBlend = 0
  let armedBlend = 0
  let crouchBlend = 0
  let dead = false
  const rig: LukeRig = {
    group,
    weapon,
    update(dt, speed, o) {
      if (dead) return
      t += dt * (1.5 + speed * 1.3)
      const sw = Math.min(1, speed / 3) * (o.sprint ? 0.9 : 0.6)
      aimBlend += ((o.aiming ? 1 : 0) - aimBlend) * Math.min(1, dt * 12)
      armedBlend += ((o.armed ? 1 : 0) - armedBlend) * Math.min(1, dt * 8)
      crouchBlend += ((o.crouch ? 1 : 0) - crouchBlend) * Math.min(1, dt * 10)
      legs[0].rotation.x = Math.sin(t) * sw
      legs[1].rotation.x = -Math.sin(t) * sw
      for (const l of legs) l.rotation.x -= crouchBlend * 0.5 * (l === legs[0] ? 1 : 0.7)
      hips.position.y = 0.95 - crouchBlend * 0.32 + Math.abs(Math.sin(t)) * 0.02 * Math.min(1, speed)
      torsoPivot.rotation.x = crouchBlend * 0.35 - (o.sprint ? 0.12 : 0)
      const swing = Math.sin(t) * sw * 0.9
      const hold = o.carrying ? 0 : armedBlend
      const lift = o.carrying ? .9 : 0
      arms[0].rotation.set(lift - swing*(1-hold) + hold*(.79+.31*aimBlend), -.49*hold, -.075+.38*hold, 'YXZ')
      arms[1].rotation.set(lift + swing*(1-hold) + hold*(.12+.32*aimBlend), .22*hold, .075, 'YXZ')
      elbows[0].rotation.x = .085 + hold*(.88 + o.pitch*.48)
      elbows[1].rotation.x = .085 + hold*(1.85 + o.pitch*.48)
      head.rotation.x = Math.max(-0.5, Math.min(0.5, o.pitch)) * 0.8
      weapon.rotation.x = armedBlend > 0.05 ? o.pitch * 0.6 : 0
      weapon.position.set(0.147 - aimBlend * 0.025, 0.41 + aimBlend * 0.105, -0.32)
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
  legs: THREE.Mesh[]
  update(dt: number, speed: number): void
  fall(): void
}

export function buildPed(seed: number): PedRig {
  const group = new THREE.Group()
  const r = (n: number): number => {
    const x = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453
    return x - Math.floor(x)
  }
  const shirt = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(r(1), 0.45, 0.45), roughness: 0.9 })
  const pants = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(r(2), 0.2, 0.25), roughness: 0.9 })
  const hair = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.07, 0.4, 0.1 + r(3) * 0.35), roughness: 1 })
  const hips = new THREE.Group()
  hips.position.y = 0.9
  group.add(hips)
  const legs: THREE.Mesh[] = []
  for (const sx of [-1, 1]) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.85, 0.2), pants)
    l.geometry.translate(0, -0.42, 0)
    l.position.set(sx * 0.1, 0, 0)
    l.castShadow = true
    hips.add(l)
    legs.push(l)
  }
  const tor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.58, 0.24), shirt)
  tor.position.y = 0.31
  tor.castShadow = true
  hips.add(tor)
  const hd = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.23, 0.21), skinMat)
  hd.position.y = 0.76
  hips.add(hd)
  const hr = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.08, 0.22), hair)
  hr.position.y = 0.9
  hips.add(hr)
  for (const sx of [-1, 1]) {
    const a = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.55, 0.12), shirt)
    a.position.set(sx * 0.27, 0.32, 0)
    hips.add(a)
  }
  let t = 0
  return {
    group,
    legs,
    update(dt, speed) {
      t += dt * (2 + speed * 2.2)
      legs[0].rotation.x = Math.sin(t) * Math.min(1, speed / 2) * 0.7
      legs[1].rotation.x = -Math.sin(t) * Math.min(1, speed / 2) * 0.7
    },
    fall() {
      group.rotation.x = -Math.PI / 2
      group.position.y = 0.2
    },
  }
}
