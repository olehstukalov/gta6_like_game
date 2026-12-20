import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { WorldCtx } from './world'
import type { CarRig } from './models_car'
import type { Game } from './game'
import type { Vehicle } from './vehicle'


// Fort Lucena tanks are real vehicles: the world only records where they park,
// the game spawns them (see Game.spawnTanks).
export interface TankSpawn { x: number; z: number; paint: number; accent: number; yaw: number }
export const tankSpawns: TankSpawn[] = []

export interface TankRig extends CarRig {
  turret: THREE.Group
  muzzle: THREE.Object3D
  breech: THREE.Object3D
  cooldown: number
  traverse(dir: number, dt: number): void
}

export function buildTankRig(paint: number, accent: number): TankRig {
  const hull: THREE.BufferGeometry[] = []
  const tur: THREE.BufferGeometry[] = []
  const rubber = 0x232627, track = 0x43453e, steel = 0x343c35
  let parts = hull
  const add = (g: THREE.BufferGeometry, color: number, dx: number, y: number, dz: number, rx = 0, rz = 0) => {
    g.rotateX(rx).rotateZ(rz).translate(dx, y, dz + (parts === tur ? 0.34 : 0))
    const rgb = new THREE.Color(color)
    const colors = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i)
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    parts.push(g)
  }
  const box = (dx: number, y: number, dz: number, w: number, h: number, d: number, c: number, rx = 0) => add(new THREE.BoxGeometry(w, h, d), c, dx, y, dz, rx)
  const drum = (dx: number, y: number, dz: number, r: number, len: number, c: number, rx = 0, rz = 0) => add(new THREE.CylinderGeometry(r, r, len, 16), c, dx, y, dz, rx, rz)
  box(0, .84, 0, 3.2, .91, 6.6, accent)
  box(0, 1.31, -.23, 3.85, .45, 6.2, paint)
  box(0, 1.18, 3.04, 3.3, .32, 1.16, paint, .47)
  for (const s of [-1, 1]) {
    box(s * 1.59, .57, 0, .81, .94, 6.65, rubber)
    for (let j = -3; j <= 3; j++) {
      drum(s * 1.97, .55, j * .93, .435, .18, track, 0, Math.PI / 2)
      drum(s * 1.97, .55, j * .93, .32, .21, paint, 0, Math.PI / 2)
      drum(s * 1.97, .55, j * .93, .135, .25, accent, 0, Math.PI / 2)
      box(s * 1.99, 1.19, j * .93, .22, .52, .89, j % 3 === 0 ? accent : paint)
    }
    for (let i = -10; i <= 10; i++) box(s * 1.6, .09, i * .32, .94, .17, .27, track)
    for (const end of [-1, 1]) for (let i = 0; i < 5; i++) box(s * 1.6, .2 + i * .19, end * 3.35, .93, .14, .18, track)
    box(s * 1.29, 1.38, 3.04, .38, .16, .16, 0xffdb94)
    box(s * 1.34, 2.01, -.36, .32, .61, 2.45, accent)
    box(s * .81, 2.13, 1.04, .47, .12, .1, steel)
  }
  parts = tur
  drum(0, 1.62, -.34, 1.32, .22, steel)
  add(new THREE.CylinderGeometry(1.38, 1.78, .87, 8), paint, 0, 2.09, -.34)
  box(0, 2.02, -1.92, 2.48, .65, .68, accent)
  drum(-.56, 2.59, -.48, .49, .18, accent)
  drum(.55, 2.59, -.48, .39, .15, steel)
  box(.55, 2.74, -.32, .39, .19, .29, accent)
  drum(-.97, 3.34, -1.76, .024, 2.1, steel)
  box(0, 2.08, 1.18, .79, .64, .67, accent)
  drum(0, 2.1, 3.35, .144, 4.2, steel, Math.PI / 2)
  drum(0, 2.1, 2.05, .23, 1.2, paint, Math.PI / 2)
  drum(0, 2.1, 5.24, .2, .47, accent, Math.PI / 2)
  drum(0, 2.1, 5.48, .133, .02, 0x111111, Math.PI / 2)
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72 })
  const hullMesh = new THREE.Mesh(mergeGeometries(hull), mat)
  const turMesh = new THREE.Mesh(mergeGeometries(tur), mat)
  hullMesh.castShadow = turMesh.castShadow = true
  const group = new THREE.Group()
  const model = new THREE.Group()
  model.rotation.y = Math.PI // model is built facing +z, vehicles face -z
  const turret = new THREE.Group()
  turret.position.set(0, 0, -.34)
  turret.add(turMesh)
  const breech = new THREE.Object3D()
  breech.position.set(0, 2.1, 1.2)
  const muzzle = new THREE.Object3D()
  muzzle.position.set(0, 2.1, 5.5)
  turret.add(breech, muzzle)
  model.add(hullMesh, turret)
  const driverSeat = new THREE.Group()
  driverSeat.position.set(.5, 2.35, -.3)
  group.add(model, driverSeat)
  const rig: TankRig = {
    driverSeat, group, turret, muzzle, breech, cooldown: 0,
    wheels: { pivots: [], spins: [], radius: 1 },
    headlights: [], tail: null, hoodPoint: new THREE.Object3D(), exhaustPoints: [], spot: [],
    length: 7, width: 4.1, wheelbaseZ: [-2.5, 2.5],
    setLights() {},
    traverse(dir, dt) { turret.rotation.y += dir * dt * 0.9 },
    dispose() { hullMesh.geometry.dispose(); turMesh.geometry.dispose(); mat.dispose() },
  }
  return rig
}

interface Fx { mesh: THREE.Mesh; light: THREE.PointLight; t: number }
const fx: Fx[] = []

export function updateTankFx(g: Game, dt: number): void {
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i]
    f.t += dt
    const k = f.t / 0.7
    f.mesh.scale.setScalar(1 + k * 9)
    ;(f.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 - k)
    f.light.intensity = Math.max(0, 600 * (1 - k * 1.5))
    if (k >= 1) {
      g.scene.remove(f.mesh)
      ;(f.mesh.material as THREE.Material).dispose()
      f.mesh.geometry.dispose()
      fx.splice(i, 1)
    }
  }
}

export function aimTank(v: Vehicle, dt: number, dir: number): void {
  const rig = v.rig as TankRig
  rig.cooldown = Math.max(0, rig.cooldown - dt)
  if (dir) rig.traverse(dir, dt)
}

export function fireTank(g: Game, v: Vehicle): void {
  const rig = v.rig as TankRig
  if (rig.cooldown > 0) return
  rig.cooldown = 2.2
  rig.group.updateMatrixWorld(true)
  const o = new THREE.Vector3()
  const b = new THREE.Vector3()
  rig.muzzle.getWorldPosition(o)
  rig.breech.getWorldPosition(b)
  const d = o.clone().sub(b).normalize()
  const hit = g.combat.cast(o, d, 300)
  const t = hit ? hit.t : 150
  const end = o.clone().addScaledVector(d, t)
  end.y = Math.max(end.y, 0.2)
  // blast
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffb14a, transparent: true, opacity: 0.9 }))
  mesh.position.copy(end)
  const light = new THREE.PointLight(0xffa040, 600, 60)
  mesh.add(light)
  g.scene.add(mesh)
  fx.push({ mesh, light, t: 0 })
  g.combat.addTracer(o, end)
  g.audio.shot(1)
  g.audio.crash(14)
  g.shake = Math.max(g.shake, 0.8)
  // damage in the blast radius
  const R = 8
  for (const p of g.ambient.peds) if (!p.down && Math.hypot(p.x - end.x, p.z - end.z) < R) g.ambient.downPed(p, 80)
  for (const o2 of g.vehicles) {
    if (o2 === v || Math.hypot(o2.x - end.x, o2.z - end.z) > R) continue
    o2.driverDead = true
    if (o2.passengerDead === false) o2.passengerDead = true
    o2.takeImpact(12)
    o2.state.u *= 0.2
  }
  g.police.raise(5, 'tank fired')
}

export function parkTanks(ctx: WorldCtx, cx: number, ground: number, cz: number) {
  void ctx; void ground
  tankSpawns.length = 0
  for (const [x, z, paint, accent] of [
    [-16, -3, 0x69714d, 0x454e38], [-25, -4, 0xa99970, 0x73684f],
    [17, -4, 0x586348, 0x323d32], [26, -16, 0x978964, 0x655b46],
  ]) tankSpawns.push({ x: cx + x, z: cz + z, paint, accent, yaw: Math.PI })
}
