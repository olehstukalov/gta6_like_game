import * as THREE from 'three'
import { CarConfig, PAINT_COLORS, UNDERGLOW, defaultConfig } from './data'
import { CURB, surfaceAt } from './world'
import { cabinTrim, coachwork, wheelMesh, streetFinish } from './car_visual'

export interface WheelSet {
  pivots: THREE.Group[]
  spins: THREE.Group[]
  radius: number
}

export interface CarRig {
  driverSeat: THREE.Group
  group: THREE.Group
  wheels: WheelSet
  headlights: THREE.Mesh[]
  tail: THREE.Mesh | null
  hoodPoint: THREE.Object3D
  exhaustPoints: THREE.Object3D[]
  setLights(on: boolean, brake: boolean): void
  spot: THREE.SpotLight[]
  length: number
  width: number
  wheelbaseZ: [number, number]
  dispose(): void
}

export interface ChargerRig extends CarRig {
  apply(cfg: CarConfig): void
  setDamage(body: number, engine: number): void
}

export interface SimpleCarKind {
  L: number
  W: number
  bodyH: number
  cabinH: number
  cabinL: number
  cabinZ: number
  wheelR: number
  color: number
  wheelbase: number
  pickup?: boolean
  patrol?: boolean
  spoiler?: boolean
}

export const SIMPLE_KINDS: Record<string, SimpleCarKind> = {
  hatch: { L: 3.8, W: 1.72, bodyH: 0.7, cabinH: 0.62, cabinL: 2.1, cabinZ: 0.35, wheelR: 0.3, color: 0xe6a23c, wheelbase: 2.45 },
  sedan: { L: 4.7, W: 1.82, bodyH: 0.72, cabinH: 0.6, cabinL: 2.4, cabinZ: 0.1, wheelR: 0.33, color: 0x5f7f9a, wheelbase: 2.78 },
  sport: { L: 4.5, W: 1.92, bodyH: 0.6, cabinH: 0.5, cabinL: 2.0, cabinZ: 0.3, wheelR: 0.34, color: 0xd8352b, wheelbase: 2.65, spoiler: true },
  pickup: { L: 5.4, W: 2.0, bodyH: 0.95, cabinH: 0.75, cabinL: 2.0, cabinZ: -0.7, wheelR: 0.42, color: 0x4f6b3f, wheelbase: 3.3, pickup: true },
  patrol: { L: 4.8, W: 1.86, bodyH: 0.72, cabinH: 0.6, cabinL: 2.4, cabinZ: 0.1, wheelR: 0.33, color: 0xf2f4f6, wheelbase: 2.8, patrol: true },
}

export interface SimpleRig extends CarRig {
  kind: SimpleCarKind
  setSiren(t: number, on: boolean): void
  tint(color: number): void
}

const charger: SimpleCarKind = {
  L: 5.3, W: 1.95, bodyH: .72, cabinH: .446, cabinL: 2.61, cabinZ: .575,
  wheelR: .355, color: 0x0d0e12, wheelbase: 2.97,
}

// Vehicle.sync writes the driving pose at zero elevation. Only the rendered
// rig accounts for the pavement and the raised fixtures placed in sites.ts.
const elevation = { road: .02, walk: CURB, plaza: .03, grass: -.02, forest: -.01, dirt: .03 }
function floorY(x: number, z: number) {
  if (Math.abs(x + 200) < 13 && Math.abs(z - 300) < 10) {
    return CURB + (Math.hypot(x + 200, z - 301.2) < 3.4 ? .14 : .04)
  }
  for (const [cx, cz] of dealerLots) {
    if (Math.abs(x - cx) < 42 && z > cz - 25 && z < cz + 42) {
      return CURB + (Math.abs(Math.abs(x - cx) - 20) < 3.5 && Math.abs(z - cz + 12) < 2.5 ? .22 : .03)
    }
  }
  return elevation[surfaceAt(x, z)]
}
const dealerLots = [[200, 130], [400, 230]]

// Soft contact under the chassis and small, darker patches at each tire.
// The game's broad daylight shadow map alone cannot resolve the contact area.
const contact = new Map<string, THREE.CanvasTexture>()
function footprint(k: SimpleCarKind, axle: number[], wheels: boolean) {
  const key = [k.L, k.W, wheels].join('|')
  if (!contact.has(key)) {
    const c = document.createElement('canvas')
    c.width = 256
    c.height = 512
    const ctx = c.getContext('2d')!
    ctx.translate(128, 256)
    ctx.scale(256 / (k.W + 1), 512 / (k.L + 1))
    function patch(x: number, z: number, w: number, l: number, alpha: number) {
      ctx.save()
      ctx.translate(x, z)
      ctx.scale(w, l)
      const g = ctx.createRadialGradient(0, 0, .1, 0, 0, 1)
      g.addColorStop(0, 'rgba(255,255,255,' + alpha + ')')
      g.addColorStop(.64, 'rgba(255,255,255,' + alpha * .68 + ')')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g
      ctx.fillRect(-1, -1, 2, 2)
      ctx.restore()
    }
    for (const t of [-1, 0, 1]) patch(0, k.L * t * .268, k.W * .69, k.L * .339, .8)
    if (wheels) for (const z of axle) for (const s of [-1, 1]) patch(s * (k.W / 2 - .133), z, .252, .336, 1)
    contact.set(key, new THREE.CanvasTexture(c))
  }
  const m = new THREE.MeshBasicMaterial({
    map: contact.get(key)!, color: 0x000000, transparent: true, depthWrite: false,
    blending: wheels ? THREE.NormalBlending : THREE.AdditiveBlending, opacity: wheels ? .89 : .75,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(k.W + 1, k.L + 1), m)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = wheels ? .004 : .009
  mesh.raycast = () => {}
  return mesh
}

// Traffic uses shared geometry. Clone only the per-car paint and lamps, so
// braking, sirens and resprays are independent even between identical cars.
type Shell = ReturnType<typeof coachwork>
const fleet = new Map<string, Shell>()
function shellFor(name: string, k: SimpleCarKind, axle: [number, number]) {
  if (name === 'charger') return coachwork(name, k, axle)
  if (!fleet.has(name)) fleet.set(name, coachwork(name, k, axle))
  const src = fleet.get(name)!
  const body = src.body.clone()
  const paint = src.paint.clone(), tail = src.tail.clone(), head = src.head.clone()
  const sirens = src.sirens.map(m => m.clone())
  const lenses: THREE.Mesh[] = [], exhaustPoints: THREE.Object3D[] = []
  let tailMesh!: THREE.Mesh
  body.traverse(obj => {
    if (!(obj instanceof THREE.Mesh)) {
      if (obj.type === 'Object3D') exhaustPoints.push(obj)
    } else if (obj.material === src.paint) obj.material = paint
    else if (obj.material === src.head) {
      obj.material = head
      if (obj.geometry.type === 'SphereGeometry') lenses.push(obj)
    } else if (obj.material === src.tail) {
      obj.material = tail
      tailMesh = obj
    } else {
      const i = src.sirens.indexOf(obj.material)
      if (i !== -1) obj.material = sirens[i]
    }
  })
  return { ...src, body, paint, head, tail, sirens, tailMesh, lenses, exhaustPoints, panes: src.panes.map(p => p.clone()) }
}

function releaseMeshes(group: THREE.Object3D, materials = false) {
  const geometries = new Set<THREE.BufferGeometry>()
  const finishes = new Set<THREE.Material>()
  group.traverse(o => {
    if (o instanceof THREE.Mesh) {
      geometries.add(o.geometry)
      if (materials) finishes.add(o.material)
    }
  })
  geometries.forEach(g => g.dispose())
  finishes.forEach(m => m.dispose())
}

const stockWheels = new Map<string, THREE.Group>()
const stockInteriors = new Map<string, THREE.Group>()
const up = new THREE.Vector3(0, 1, 0)
function assemble(name: string, k: SimpleCarKind, color: number) {
  const hero = name === 'charger'
  const axle: [number, number] = hero ? [-1.68, 1.29] : [-k.wheelbase / 2 + .05, k.wheelbase / 2 + .05]
  const shell = shellFor(name, k, axle)
  const { body, cab, paint, copper, options, damage, head, housing, tail, sirens } = shell
  streetFinish(paint)
  paint.color.setHex(color)
  const group = new THREE.Group()
  const driverSeat = new THREE.Group()
  driverSeat.position.set(-.4, cab.sill, cab.seat)
  driverSeat.scale.y = Math.min(1.09, (cab.top - cab.sill + .004) / .512)
  const hoodPoint = new THREE.Object3D()
  hoodPoint.position.set(0, cab.sill + .14, -k.L / 2 + .9)
  const suspension = new THREE.Group()
  const shadow = footprint(k, axle, true)
  suspension.add(shadow)
  group.add(...shell.panes, body, driverSeat, hoodPoint, suspension)
  const glow = hero ? footprint(k, axle, false) : null
  const glowLight = hero ? new THREE.PointLight(0xffffff, 0, 7, 2) : null
  const spots: THREE.SpotLight[] = []
  if (glow && glowLight) {
    glowLight.position.y = .25
    suspension.add(glow, glowLight)
    for (const side of [-1, 1]) {
      const spot = new THREE.SpotLight(0xfff0cc, 0, 70, .5, .55, 1.2)
      spot.position.set(side * .634, .654, -2.761)
      spot.target.position.set(side * .6, .2, -22)
      group.add(spot, spot.target)
      spots.push(spot)
    }
  }
  const wheels: WheelSet = { pivots: [], spins: [], radius: k.wheelR }
  const rolling = new THREE.Group()
  suspension.add(rolling)
  let wheelKey = ''
  function fitWheels(design: string, size: number, finish: string, wide: boolean) {
    const key = [design, size, finish, wide].join('|')
    if (wheelKey === key) return
    wheelKey = key
    if (hero) releaseMeshes(rolling, true)
    rolling.clear()
    wheels.pivots.length = wheels.spins.length = 0
    wheels.radius = k.wheelR + (hero ? (size - 18) * .004 : 0)
    const width = wide ? .329 : hero || k.pickup || k.spoiler ? .272 : .222
    const track = k.W / 2 - width / 2 + (wide ? .069 : -.009)
    if (!hero && !stockWheels.has(name)) stockWheels.set(name, wheelMesh(k.wheelR, width, design, finish, size, false, name))
    const prototype = hero ? wheelMesh(wheels.radius, width, design, finish, size, true) : stockWheels.get(name)!
    for (const z of axle) for (const side of [-1, 1]) {
      const pivot = new THREE.Group(), spin = new THREE.Group()
      pivot.position.set(side * track, wheels.radius, z)
      const wheel = prototype.clone()
      if (side < 0) wheel.rotation.y = Math.PI
      wheel.traverse(o => { o.castShadow = o.receiveShadow = true })
      spin.add(wheel)
      pivot.add(spin)
      rolling.add(pivot)
      wheels.pivots.push(pivot)
      wheels.spins.push(spin)
    }
  }
  let trimKey = ''
  let interior = new THREE.Group()
  function fitCabin(config: CarConfig['interior']) {
    const key = JSON.stringify(config)
    if (key === trimKey) return
    trimKey = key
    if (hero) releaseMeshes(interior)
    interior.removeFromParent()
    if (!hero && !stockInteriors.has(name)) stockInteriors.set(name, cabinTrim(cab, false, config))
    interior = hero ? cabinTrim(cab, true, config) : stockInteriors.get(name)!.clone()
    group.add(interior)
  }
  function apply(cfg: CarConfig) {
    const { primary, secondary, finish } = cfg.paint
    const paintColor = (id: string) => PAINT_COLORS.find(c => c.id === id)?.hex ?? k.color
    paint.color.setHex(paintColor(primary))
    const matte = finish === 'matte', metallic = finish === 'metallic'
    paint.roughness = matte ? .81 : metallic ? .285 : .215
    paint.metalness = matte ? .065 : metallic ? .82 : .275
    paint.clearcoat = matte ? 0 : metallic ? .71 : 1
    copper.color.setHex(secondary ? paintColor(secondary) : 0xeb9153)
    const ug = UNDERGLOW.find(u => u.id === cfg.paint.glow)
    if (glow && glowLight && ug) {
      glow.visible = ug.id !== 'off'
      glow.material.color.setHex(ug.hex)
      glowLight.color.setHex(ug.hex)
      glowLight.intensity = glow.visible ? 6 : 0
    }
    options.forEach((g, id) => {
      const [slot, value] = id.split(':')
      g.visible = cfg.body[slot] === value
    })
    housing.color.setHex(cfg.body.lights === 'dark' ? 0x16181d : 0xd9e1e6)
    fitWheels(cfg.wheels.design, cfg.wheels.size, cfg.wheels.finish, cfg.body.wide === 'arches')
    fitCabin(cfg.interior)
  }
  if (hero) apply(defaultConfig())
  else {
    fitWheels('stock', k.spoiler ? 19 : k.pickup ? 18 : 17, 'bare', false)
    fitCabin({})
  }
  const yaw = new THREE.Quaternion()
  function setLights(on: boolean, brake: boolean) {
    // Called at the end of every sync, including parked cars and garage placement.
    group.position.y = floorY(group.position.x, group.position.z)
    // Let the sprung body roll while keeping the hubs on a level axle.
    yaw.setFromAxisAngle(up, group.rotation.y)
    suspension.quaternion.copy(group.quaternion).invert().multiply(yaw)
    head.emissiveIntensity = on ? 2.5 : .12
    tail.emissiveIntensity = brake ? 3.1 : on ? .97 : .16
    for (const light of spots) light.intensity = on ? 16 : 0
  }
  const base: CarRig = {
    group, driverSeat, wheels, headlights: shell.lenses, tail: shell.tailMesh,
    hoodPoint, exhaustPoints: shell.exhaustPoints, spot: spots, wheelbaseZ: axle, length: k.L, width: k.W,
    setLights,
    dispose() {
      if (hero) {
        releaseMeshes(rolling, true)
        releaseMeshes(body)
        releaseMeshes(interior)
        shell.panes.forEach(p => p.geometry.dispose())
        housing.dispose()
        copper.dispose()
        glow?.geometry.dispose()
        glow?.material.dispose()
        spots.forEach(l => l.dispose())
      }
      shadow.geometry.dispose()
      shadow.material.dispose()
      for (const material of [head, tail, paint, ...sirens]) material.dispose()
    },
  }
  return {
    ...base, kind: k, apply,
    setDamage(bodyD: number, _engineD: number) {
      const stage = bodyD < 15 ? 0 : bodyD < 40 ? 1 : bodyD < 70 ? 2 : 3
      damage.forEach((g, i) => { g.visible = stage > i })
      const splitter = options.get('front:splitter')
      if (splitter) splitter.rotation.x = stage >= 2 ? -.19 : 0
    },
    setSiren(t: number, on: boolean) {
      sirens.forEach((m, i) => { m.emissiveIntensity = on && (Math.sin(t * 12) > 0) === (i === 0) ? 3 : 0 })
    },
    tint(c: number) { paint.color.setHex(c) },
  }
}

export function buildCharger(): ChargerRig {
  return assemble('charger', charger, charger.color)
}

// Traffic shares its driving parameters. Rotate the exterior independently
// of paint, reserving the garage's fixed red test car for the Solen body.
const trafficBodies = ['hatch', 'pickup', 'sport', 'sedan']
let nextBody = 0
export function buildSimpleCar(kindName: string, colorOverride?: number): SimpleRig & { label: string } {
  const name = kindName === 'traffic' && colorOverride !== 0xb8392e
    ? trafficBodies[nextBody++ % trafficBodies.length]
    : SIMPLE_KINDS[kindName] ? kindName : 'sedan'
  const k = SIMPLE_KINDS[name]
  const label = name === 'hatch' ? 'hatchback' : name === 'sport' ? 'sport coupe' : name
  return { ...assemble(name, k, colorOverride ?? k.color), label }
}
