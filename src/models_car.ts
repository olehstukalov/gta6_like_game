import * as THREE from 'three'
import { art } from './art'
import { makeSign } from './geom'
import { CarConfig, PAINT_COLORS, UNDERGLOW, WHEEL_FINISHES, defaultConfig } from './data'

export interface WheelSet {
  pivots: THREE.Group[]
  spins: THREE.Group[]
  radius: number
}

export interface CarRig {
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

const tireMat = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.9 })

function wheelMesh(radius: number, width: number, design: string, finish: string, size: number): THREE.Group {
  const g = new THREE.Group()
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 28), tireMat)
  tire.rotation.z = Math.PI / 2
  tire.castShadow = true
  g.add(tire)
  const fin = WHEEL_FINISHES.find((f) => f.id === finish)?.id ?? 'bare'
  const rimMat = new THREE.MeshStandardMaterial({
    color: fin === 'black' ? 0x17181b : fin === 'polished' ? 0xf4f6f8 : 0xb7bcc3,
    metalness: fin === 'polished' ? 1 : 0.8,
    roughness: fin === 'polished' ? 0.12 : fin === 'black' ? 0.45 : 0.35,
  })
  const rimR = radius * (design === 'stock' ? 0.62 : 0.74) * (size / 18) ** 0.15
  const rimW = design === 'deep' ? width * 1.02 : width * 0.82
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(rimR, rimR, design === 'stock' ? width * 0.7 : rimW, 24, 1, design === 'mesh' || design === 'five'), rimMat)
  disc.rotation.z = Math.PI / 2
  g.add(disc)
  const dark = new THREE.MeshStandardMaterial({ color: 0x0b0b0d, roughness: 0.8 })
  const faceX = width * 0.42
  if (design === 'stock') {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.3, rimR * 0.3, width * 0.8, 12), rimMat)
    cap.rotation.z = Math.PI / 2
    cap.position.x = 0.02
    g.add(cap)
  } else {
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.26, rimR * 0.26, rimW * 1.06, 12), rimMat)
    hub.rotation.z = Math.PI / 2
    g.add(hub)
    const back = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.94, rimR * 0.94, rimW * 0.5, 24), dark)
    back.rotation.z = Math.PI / 2
    g.add(back)
    const spokes = design === 'five' ? 5 : design === 'deep' ? 10 : 18
    const thick = design === 'five' ? 0.09 : design === 'deep' ? 0.04 : 0.018
    for (const side of [-1, 1]) {
      for (let i = 0; i < spokes; i++) {
        const a = (i / spokes) * Math.PI * 2 + (design === 'mesh' && side > 0 ? 0.18 : 0)
        const sp = new THREE.Mesh(new THREE.BoxGeometry(rimW * 0.14, rimR * 0.85, thick * radius * 2), rimMat)
        sp.position.set(side * faceX * 0.9, Math.cos(a) * rimR * 0.5, Math.sin(a) * rimR * 0.5)
        sp.rotation.x = -a
        g.add(sp)
        if (design !== 'five') break
      }
    }
    if (design !== 'five') {
      for (let i = 0; i < spokes; i++) {
        const a = (i / spokes) * Math.PI * 2
        const sp = new THREE.Mesh(new THREE.BoxGeometry(rimW * 0.12, rimR * 0.9, thick * radius * 2), rimMat)
        sp.position.set(faceX * 0.9, Math.cos(a) * rimR * 0.48, Math.sin(a) * rimR * 0.48)
        sp.rotation.x = -a
        g.add(sp)
      }
    }
    const lip = new THREE.Mesh(new THREE.TorusGeometry(rimR, rimR * 0.06, 6, 28), rimMat)
    lip.rotation.y = Math.PI / 2
    lip.position.x = faceX
    g.add(lip)
  }
  return g
}

function disposeGroup(g: THREE.Object3D): void {
  g.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.geometry) m.geometry.dispose()
  })
}

function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
  m.position.set(x, y, z)
  m.castShadow = true
  m.receiveShadow = true
  return m
}

function extrudeProfile(points: Array<[number, number]>, width: number, bevel = 0.05): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  shape.moveTo(points[0][0], points[0][1])
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1])
  shape.closePath()
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 4 })
  g.rotateY(-Math.PI / 2)
  g.translate(width / 2 - bevel, 0, 0)
  g.computeVertexNormals()
  return g
}

function planarUV(g: THREE.BufferGeometry, u0: number, u1: number, v0: number, v1: number): void {
  g.computeBoundingBox()
  const bb = g.boundingBox!
  const pos = g.attributes.position
  const uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i)
    const y = pos.getY(i)
    uv[i * 2] = u0 + ((z - bb.min.z) / (bb.max.z - bb.min.z)) * (u1 - u0)
    uv[i * 2 + 1] = v0 + ((y - bb.min.y) / (bb.max.y - bb.min.y)) * (v1 - v0)
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

const decalVert = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`
const decalFrag = `uniform sampler2D map; uniform vec3 tint; uniform float gain; varying vec2 vUv;
void main(){ vec4 t = texture2D(map, vUv); float lum = dot(t.rgb, vec3(0.3,0.59,0.11)); float a = smoothstep(0.1, 0.35, lum) * gain; gl_FragColor = vec4(tint * a, 1.0); }`

function decalMaterial(tint: number, gain = 1): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    uniforms: { map: { value: art.texture('charger') }, tint: { value: new THREE.Color().setHex(tint, THREE.LinearSRGBColorSpace) }, gain: { value: gain } },
    vertexShader: decalVert,
    fragmentShader: decalFrag,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    side: THREE.FrontSide,
  })
  return m
}

function decalPlane(w: number, h: number, uv: [number, number, number, number], mat: THREE.ShaderMaterial): THREE.Mesh {
  const g = new THREE.PlaneGeometry(w, h)
  const a = g.attributes.uv as THREE.BufferAttribute
  const [u0, v0, u1, v1] = uv
  for (let i = 0; i < a.count; i++) a.setXY(i, u0 + a.getX(i) * (u1 - u0), v0 + a.getY(i) * (v1 - v0))
  return new THREE.Mesh(g, mat)
}

export function buildCharger(): ChargerRig {
  const group = new THREE.Group()
  const body = new THREE.Group()
  group.add(body)
  const cfgDefault = defaultConfig()

  const paintMat = new THREE.MeshPhysicalMaterial({ color: 0x0d0e12, roughness: 0.25, metalness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.1 })
  const bodyMat = paintMat.clone()
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0d151c, roughness: 0.06, metalness: 0.85, transparent: true, opacity: 0.82 })
  const chrome = new THREE.MeshStandardMaterial({ color: 0xcfd3d8, roughness: 0.15, metalness: 1 })
  const black = new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.6, metalness: 0.2 })
  const carbon = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.35, metalness: 0.6 })
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 })

  const lowerPts: Array<[number, number]> = [[-2.65, 0.32], [-2.65, 0.78], [-2.45, 0.93], [-0.55, 1.02], [2.2, 1.0], [2.65, 0.95], [2.65, 0.34]]
  const lowerG = extrudeProfile(lowerPts, 1.95)
  planarUV(lowerG, 0.08, 0.92, 0.05, 0.38)
  const lower = new THREE.Mesh(lowerG, bodyMat)
  lower.castShadow = true
  lower.receiveShadow = true
  body.add(lower)

  const cabPts: Array<[number, number]> = [[-0.58, 1.0], [0.25, 1.48], [1.3, 1.5], [2.05, 1.02]]
  const cabG = extrudeProfile(cabPts, 1.66, 0.03)
  const cabin = new THREE.Mesh(cabG, glassMat)
  cabin.castShadow = true
  body.add(cabin)
  const roofG = new THREE.BoxGeometry(1.7, 0.06, 1.15)
  planarUV(roofG, 0.08, 0.92, 0.05, 0.38)
  const roof = new THREE.Mesh(roofG, bodyMat)
  roof.position.set(0, 1.505, 0.78)
  roof.castShadow = true
  body.add(roof)
  const pillarL = box(0.07, 0.5, 0.1, bodyMat, -0.84, 1.26, 1.62)
  pillarL.rotation.x = 0.8
  const pillarR = pillarL.clone()
  pillarR.position.x = 0.84
  body.add(pillarL, pillarR)

  body.add(box(1.4, 0.3, 0.06, black, 0, 0.6, -2.68))
  body.add(box(1.9, 0.1, 0.18, chrome, 0, 0.4, -2.72))
  body.add(box(1.9, 0.1, 0.18, chrome, 0, 0.45, 2.72))
  const tail = box(1.7, 0.18, 0.05, new THREE.MeshStandardMaterial({ color: 0x5a0a0a, emissive: 0xff1a1a, emissiveIntensity: 0.25 }), 0, 0.78, 2.67)
  body.add(tail)
  const rtBadge = makeSign('R/T  HELLRIDE', 0.8, 0.12, '#f4ead0', 'rgba(10,10,12,0.9)')
  rtBadge.position.set(0, 0.6, 2.675)
  body.add(rtBadge)
  const grille = makeSign('R/T', 0.34, 0.1, '#f4ead0', 'rgba(10,10,12,0.9)')
  grille.position.set(0.6, 0.6, -2.71)
  grille.rotation.y = Math.PI
  body.add(grille)

  const headMat = new THREE.MeshStandardMaterial({ color: 0xfffbe8, emissive: 0xfff2c0, emissiveIntensity: 0.1, roughness: 0.1 })
  const housingStock = new THREE.MeshStandardMaterial({ color: 0xcfd3d8, roughness: 0.2, metalness: 1 })
  const housingDark = new THREE.MeshStandardMaterial({ color: 0x18191d, roughness: 0.4, metalness: 0.6 })
  const housings: THREE.Mesh[] = []
  const headlights: THREE.Mesh[] = []
  for (const sx of [-1, 1]) {
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 18), headMat)
    lens.rotation.x = Math.PI / 2
    lens.position.set(sx * 0.68, 0.64, -2.69)
    body.add(lens)
    headlights.push(lens)
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 18), housingStock)
    ring.rotation.x = Math.PI / 2
    ring.position.set(sx * 0.68, 0.64, -2.665)
    body.add(ring)
    housings.push(ring)
  }
  const hoodPoint = new THREE.Object3D()
  hoodPoint.position.set(0, 1.05, -1.6)
  body.add(hoodPoint)
  const exhaustPoints: THREE.Object3D[] = []
  for (const sx of [-1, 1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.3, 10), chrome)
    pipe.rotation.x = Math.PI / 2
    pipe.position.set(sx * 0.55, 0.36, 2.7)
    body.add(pipe)
    const ep = new THREE.Object3D()
    ep.position.set(sx * 0.55, 0.36, 2.85)
    body.add(ep)
    exhaustPoints.push(ep)
  }

  const optGroups: Record<string, THREE.Object3D> = {}
  const addOpt = (key: string, obj: THREE.Object3D): void => {
    obj.visible = false
    optGroups[key] = obj
    body.add(obj)
  }
  {
    const g = new THREE.Group()
    g.add(box(2.0, 0.04, 0.5, carbon, 0, 0.3, -2.85))
    addOpt('front:splitter', g)
    const g2 = new THREE.Group()
    g2.add(box(2.0, 0.22, 0.34, carbon, 0, 0.3, -2.8), box(0.1, 0.3, 0.45, carbon, -1.0, 0.33, -2.75), box(0.1, 0.3, 0.45, carbon, 1.0, 0.33, -2.75))
    addOpt('front:chin', g2)
    const g3 = new THREE.Group()
    g3.add(box(1.6, 0.12, 0.5, carbon, 0, 0.34, 2.82))
    for (let i = -3; i <= 3; i++) g3.add(box(0.03, 0.18, 0.5, carbon, i * 0.22, 0.34, 2.82))
    addOpt('rear:diffuser', g3)
    const g4 = new THREE.Group()
    for (const sx of [-1, 1]) g4.add(box(0.07, 0.14, 2.35, carbon, sx * 1.01, 0.36, 0.2))
    addOpt('skirts:blades', g4)
    const g5 = new THREE.Group()
    g5.add(box(0.9, 0.13, 1.0, bodyMat, 0, 1.08, -1.3), box(0.62, 0.1, 0.05, black, 0, 1.12, -1.78))
    addOpt('hood:scoop', g5)
    const g6 = new THREE.Group()
    for (const sx of [-1, 1]) g6.add(box(0.4, 0.05, 0.8, black, sx * 0.4, 1.04, -1.4), box(0.42, 0.04, 0.05, bodyMat, sx * 0.4, 1.07, -1.0))
    addOpt('hood:vented', g6)
    const g7 = new THREE.Group()
    g7.add(box(1.7, 0.07, 0.24, bodyMat, 0, 1.06, 2.35))
    addOpt('spoiler:lip', g7)
    const g8 = new THREE.Group()
    g8.add(box(1.9, 0.05, 0.46, carbon, 0, 1.4, 2.5), box(0.05, 0.4, 0.2, carbon, -0.7, 1.2, 2.45), box(0.05, 0.4, 0.2, carbon, 0.7, 1.2, 2.45))
    addOpt('spoiler:wing', g8)
    const g9 = new THREE.Group()
    for (const sx of [-1, 1]) for (const z of [-1.68, 1.29]) g9.add(box(0.2, 0.3, 1.05, bodyMat, sx * 1.02, 0.7, z))
    addOpt('wide:arches', g9)
  }

  const stripeGroup = new THREE.Group()
  stripeGroup.visible = false
  body.add(stripeGroup)
  const badgeGroup = new THREE.Group()
  body.add(badgeGroup)
  const stripeMatL = decalMaterial(0xff7a2e)
  const stripeMatR = decalMaterial(0xff7a2e)
  const badgeMat = decalMaterial(0xf1e2bf)
  const mk = (mat: THREE.ShaderMaterial, w: number, h: number, uv: [number, number, number, number], x: number, y: number, z: number, ry: number, parent: THREE.Group): void => {
    const m = decalPlane(w, h, uv, mat)
    m.position.set(x, y, z)
    m.rotation.y = ry
    parent.add(m)
  }
  mk(stripeMatL, 5.0, 0.8, [0, 0.43, 1, 0.635], -1.06, 0.66, 0, -Math.PI / 2, stripeGroup)
  mk(stripeMatR, 5.0, 0.8, [1, 0.43, 0, 0.635], 1.06, 0.66, 0, Math.PI / 2, stripeGroup)
  mk(badgeMat, 0.55, 0.15, [0.755, 0.485, 0.945, 0.58], -1.06, 0.62, 1.6, -Math.PI / 2, badgeGroup)
  mk(badgeMat, 0.55, 0.15, [0.755, 0.485, 0.945, 0.58], 1.06, 0.62, 1.6, Math.PI / 2, badgeGroup)

  const wheels: WheelSet = { pivots: [], spins: [], radius: 0.35 }
  const wheelHolder = new THREE.Group()
  group.add(wheelHolder)
  const axleZ: [number, number] = [-1.68, 1.29]
  let currentWheelKey = ''
  const buildWheels = (design: string, size: number, finish: string, wide: boolean): void => {
    const key = `${design}|${size}|${finish}|${wide}`
    if (key === currentWheelKey) return
    currentWheelKey = key
    for (const p of wheels.pivots) {
      wheelHolder.remove(p)
      disposeGroup(p)
    }
    wheels.pivots.length = 0
    wheels.spins.length = 0
    const r = 0.34 + (size - 18) * 0.008
    wheels.radius = r
    const wd = wide ? 0.34 : 0.28
    const half = wide ? 0.9 : 0.84
    const order: Array<[number, number]> = [[-1, 0], [1, 0], [-1, 1], [1, 1]]
    for (const [sx, ax] of order) {
      const pivot = new THREE.Group()
      pivot.position.set(sx * half, r, axleZ[ax])
      const spin = new THREE.Group()
      const wm = wheelMesh(r, wd, design, finish, size)
      if (sx > 0) wm.rotation.y = Math.PI
      spin.add(wm)
      pivot.add(spin)
      wheelHolder.add(pivot)
      wheels.pivots.push(pivot)
      wheels.spins.push(spin)
    }
  }
  buildWheels('stock', 18, 'bare', false)

  const interior = new THREE.Group()
  group.add(interior)
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x24262b, roughness: 0.8 })
  const bucketMat = new THREE.MeshStandardMaterial({ color: 0x9a1414, roughness: 0.6 })
  const dashMat = new THREE.MeshStandardMaterial({ color: 0x1c1d21, roughness: 0.8 })
  let interiorKey = ''
  const buildInterior = (cfg: CarConfig['interior']): void => {
    const key = JSON.stringify(cfg)
    if (key === interiorKey) return
    interiorKey = key
    while (interior.children.length) {
      const c = interior.children[0]
      interior.remove(c)
      disposeGroup(c)
    }
    for (const sx of [-1, 1]) {
      const sm = cfg.seats === 'buckets' ? bucketMat : seatMat
      interior.add(box(0.5, 0.12, 0.55, sm, sx * 0.4, 0.62, 0.6), box(0.5, cfg.seats === 'buckets' ? 0.62 : 0.5, 0.12, sm, sx * 0.4, 0.95, 0.92))
      if (cfg.seats === 'buckets') interior.add(box(0.07, 0.3, 0.5, sm, sx * 0.4 - 0.27, 0.74, 0.62), box(0.07, 0.3, 0.5, sm, sx * 0.4 + 0.27, 0.74, 0.62), box(0.2, 0.2, 0.1, black, sx * 0.4, 1.3, 0.95))
    }
    interior.add(box(1.55, 0.28, 0.4, cfg.dash === 'carbon' ? carbon : dashMat, 0, 1.0, -0.42))
    if (cfg.dash === 'carbon') for (let i = -3; i <= 3; i++) interior.add(box(0.03, 0.29, 0.41, black, i * 0.2, 1.0, -0.42))
    const wr = cfg.wheel === 'race' ? 0.135 : 0.19
    const wheelM = new THREE.Mesh(new THREE.TorusGeometry(wr, 0.022, 8, 20), cfg.wheel === 'race' ? new THREE.MeshStandardMaterial({ color: 0x15151a, roughness: 0.9 }) : black)
    wheelM.position.set(-0.4, 1.12, -0.2)
    wheelM.rotation.x = -0.6
    interior.add(wheelM)
    if (cfg.cage === 'half') {
      const tube = new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.4, metalness: 0.7 })
      for (const sx of [-1, 1]) {
        const v = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.85, 8), tube)
        v.position.set(sx * 0.75, 1.08, 1.0)
        interior.add(v)
        const d = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.1, 8), tube)
        d.position.set(sx * 0.3, 1.05, 1.15)
        d.rotation.set(0.9, 0, sx * 0.5)
        interior.add(d)
      }
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.5, 8), tube)
      top.rotation.z = Math.PI / 2
      top.position.set(0, 1.45, 1.0)
      interior.add(top)
      const front = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.5, 8), tube)
      front.rotation.z = Math.PI / 2
      front.position.set(0, 1.4, 0.1)
      interior.add(front)
    }
  }
  buildInterior(cfgDefault.interior)

  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5.6), glowMat)
  glow.rotation.x = -Math.PI / 2
  glow.position.y = 0.08
  glow.visible = false
  group.add(glow)
  const glowLight = new THREE.PointLight(0xffffff, 0, 7, 2)
  glowLight.position.set(0, 0.25, 0)
  group.add(glowLight)

  const spots: THREE.SpotLight[] = []
  for (const sx of [-1, 1]) {
    const s = new THREE.SpotLight(0xfff0cc, 0, 70, 0.5, 0.55, 1.2)
    s.position.set(sx * 0.68, 0.7, -2.6)
    const tg = new THREE.Object3D()
    tg.position.set(sx * 0.6, 0.2, -22)
    group.add(tg)
    s.target = tg
    group.add(s)
    spots.push(s)
  }

  const dents: THREE.Mesh[] = []
  const dentMat = new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 1 })
  const rnd = (i: number): number => {
    const x = Math.sin(i * 127.1 + 31.7) * 43758.5453
    return x - Math.floor(x)
  }
  for (let i = 0; i < 10; i++) {
    const side = i % 2 === 0 ? 1 : -1
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.1 + rnd(i) * 0.14, 7), dentMat)
    if (i < 5) {
      m.position.set(side * 0.98, 0.5 + rnd(i + 5) * 0.4, -2 + rnd(i + 9) * 4)
      m.rotation.y = side * Math.PI / 2
    } else {
      m.position.set(-0.7 + rnd(i + 3) * 1.4, 1.03, -2.3 + rnd(i + 8) * 1.6)
      m.rotation.x = -Math.PI / 2
    }
    m.visible = false
    body.add(m)
    dents.push(m)
  }
  const hoodMeshes: THREE.Object3D[] = [optGroups['hood:scoop'], optGroups['hood:vented']]
  void hoodMeshes

  let lastCfgKey = ''
  const setPaint = (cfg: CarConfig): void => {
    const color = PAINT_COLORS.find((c) => c.id === cfg.paint.primary)?.hex ?? 0x0d0e12
    const fin = cfg.paint.finish
    for (const m of [paintMat, bodyMat]) {
      m.color.setHex(color)
      if (fin === 'matte') { m.roughness = 0.85; m.metalness = 0.05; m.clearcoat = 0 }
      else if (fin === 'metallic') { m.roughness = 0.3; m.metalness = 0.92; m.clearcoat = 0.6 }
      else { m.roughness = 0.22; m.metalness = 0.3; m.clearcoat = 0.9 }
    }
    const tex = art.texture('charger')
    const useTex = cfg.paint.primary === 'black' && !!tex
    if (useTex) {
      if (bodyMat.map !== tex) { bodyMat.map = tex; bodyMat.needsUpdate = true }
      bodyMat.color.setHex(0xffffff)
      bodyMat.roughness = fin === 'matte' ? 0.85 : 0.22
    } else if (bodyMat.map) {
      bodyMat.map = null
      bodyMat.needsUpdate = true
    }
    for (const mm of [stripeMatL, stripeMatR, badgeMat]) mm.uniforms.map.value = tex ?? null
    const sec = cfg.paint.secondary
    stripeGroup.visible = !!sec && !!tex
    badgeGroup.visible = !sec && !!tex
    if (sec) {
      const c = PAINT_COLORS.find((p) => p.id === sec)?.hex ?? 0xff7a2e
      stripeMatL.uniforms.tint.value.setHex(c, THREE.LinearSRGBColorSpace)
      stripeMatR.uniforms.tint.value.setHex(c, THREE.LinearSRGBColorSpace)
    }
    const ug = UNDERGLOW.find((u) => u.id === cfg.paint.glow)
    const on = !!ug && ug.id !== 'off'
    glow.visible = on
    glowLight.intensity = on ? 6 : 0
    if (on && ug) {
      glowMat.color.setHex(ug.hex)
      glowLight.color.setHex(ug.hex)
    }
  }
  art.onTexture((k) => {
    if (k === 'charger') setPaint(currentCfg)
  })
  let currentCfg: CarConfig = defaultConfig()

  const rig: ChargerRig = {
    group,
    wheels,
    headlights,
    tail,
    hoodPoint,
    exhaustPoints,
    spot: spots,
    length: 5.3,
    width: 1.95,
    wheelbaseZ: axleZ,
    setLights(on, brake) {
      headMat.emissiveIntensity = on ? 2.2 : 0.1
      const tm = tail.material as THREE.MeshStandardMaterial
      tm.emissiveIntensity = brake ? 2.6 : on ? 0.8 : 0.25
    },
    apply(cfg) {
      currentCfg = cfg
      const key = JSON.stringify(cfg)
      if (key === lastCfgKey) return
      lastCfgKey = key
      setPaint(cfg)
      for (const slot of Object.keys(cfg.body)) {
        for (const k of Object.keys(optGroups)) {
          if (k.startsWith(slot + ':')) optGroups[k].visible = k === `${slot}:${cfg.body[slot]}`
        }
      }
      const dark = cfg.body.lights === 'dark'
      for (const h of housings) h.material = dark ? housingDark : housingStock
      buildWheels(cfg.wheels.design, cfg.wheels.size, cfg.wheels.finish, cfg.body.wide === 'arches')
      buildInterior(cfg.interior)
      void stripeMat
    },
    setDamage(bodyD, engineD) {
      const stage = bodyD < 15 ? 0 : bodyD < 40 ? 1 : bodyD < 70 ? 2 : 3
      dents.forEach((d, i) => (d.visible = i < stage * 3))
      body.rotation.z = 0
      optGroups['front:splitter'].rotation.x = stage >= 2 ? 0.2 : 0
      lower.rotation.x = 0
      lower.position.y = 0
      void engineD
    },
    dispose() {
      disposeGroup(group)
    },
  }
  return rig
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

export function buildSimpleCar(kindName: string, colorOverride?: number): SimpleRig {
  const k = SIMPLE_KINDS[kindName] ?? SIMPLE_KINDS.sedan
  const group = new THREE.Group()
  const color = colorOverride ?? k.color
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.4 })
  const glass = new THREE.MeshStandardMaterial({ color: 0x0f1a22, roughness: 0.1, metalness: 0.6, transparent: true, opacity: 0.7 })
  const dark = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.7 })
  const bodyY = 0.3 + k.bodyH / 2
  const bodyM = box(k.W, k.bodyH, k.L, paint, 0, bodyY, 0)
  group.add(bodyM)
  const cabY = 0.3 + k.bodyH + k.cabinH / 2
  const cab = box(k.W * 0.88, k.cabinH, k.cabinL, glass, 0, cabY, k.cabinZ)
  group.add(cab)
  group.add(box(k.W * 0.9, 0.05, k.cabinL * 0.92, paint, 0, cabY + k.cabinH / 2 + 0.01, k.cabinZ))
  if (k.pickup) {
    group.add(box(k.W * 0.95, 0.5, 1.9, paint, 0, 0.3 + k.bodyH + 0.25, k.L / 2 - 1.1))
    group.add(box(k.W * 0.82, 0.08, 1.7, dark, 0, 0.3 + k.bodyH + 0.52, k.L / 2 - 1.1))
  }
  if (k.spoiler) group.add(box(k.W * 0.9, 0.05, 0.35, dark, 0, 0.3 + k.bodyH + 0.35, k.L / 2 - 0.2), box(0.05, 0.3, 0.1, dark, -0.5, 0.3 + k.bodyH + 0.2, k.L / 2 - 0.2), box(0.05, 0.3, 0.1, dark, 0.5, 0.3 + k.bodyH + 0.2, k.L / 2 - 0.2))
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff2c0, emissiveIntensity: 0.1 })
  const headlights: THREE.Mesh[] = []
  for (const sx of [-1, 1]) {
    const hl = box(0.34, 0.14, 0.05, headMat, sx * (k.W / 2 - 0.3), bodyY + 0.06, -k.L / 2 - 0.01)
    group.add(hl)
    headlights.push(hl)
  }
  const tail = box(k.W * 0.8, 0.12, 0.05, new THREE.MeshStandardMaterial({ color: 0x5a0a0a, emissive: 0xff1a1a, emissiveIntensity: 0.25 }), 0, bodyY + 0.08, k.L / 2 + 0.01)
  group.add(tail)
  group.add(box(k.W * 0.95, 0.12, 0.2, dark, 0, 0.42, -k.L / 2), box(k.W * 0.95, 0.12, 0.2, dark, 0, 0.42, k.L / 2))
  let bar: THREE.Mesh | null = null
  let barR: THREE.Mesh | null = null
  let barB: THREE.Mesh | null = null
  if (k.patrol) {
    group.add(box(k.W * 0.9, 0.08, 1.0, new THREE.MeshStandardMaterial({ color: 0x1b3d8f, roughness: 0.4 }), 0, 0.3 + k.bodyH + 0.3, 0.5))
    group.add(box(k.W * 0.9, 0.2, 0.9, new THREE.MeshStandardMaterial({ color: 0x1b3d8f, roughness: 0.4 }), 0, 0.3 + 0.3, 0.1))
    barR = box(0.6, 0.12, 0.25, new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff1010, emissiveIntensity: 0 }), -0.4, cabY + k.cabinH / 2 + 0.1, k.cabinZ)
    barB = box(0.6, 0.12, 0.25, new THREE.MeshStandardMaterial({ color: 0x000030, emissive: 0x1030ff, emissiveIntensity: 0 }), 0.4, cabY + k.cabinH / 2 + 0.1, k.cabinZ)
    group.add(barR, barB)
    bar = barR
  }
  const wheels: WheelSet = { pivots: [], spins: [], radius: k.wheelR }
  const axle: [number, number] = [-k.wheelbase / 2 + 0.05, k.wheelbase / 2 + 0.05]
  for (const [sx, ax] of [[-1, 0], [1, 0], [-1, 1], [1, 1]] as Array<[number, number]>) {
    const pivot = new THREE.Group()
    pivot.position.set(sx * (k.W / 2 - 0.05), k.wheelR, axle[ax])
    const spin = new THREE.Group()
    const wm = wheelMesh(k.wheelR, 0.24, 'stock', 'bare', 17)
    if (sx > 0) wm.rotation.y = Math.PI
    spin.add(wm)
    pivot.add(spin)
    group.add(pivot)
    wheels.pivots.push(pivot)
    wheels.spins.push(spin)
  }
  const spots: THREE.SpotLight[] = []
  const hoodPoint = new THREE.Object3D()
  hoodPoint.position.set(0, 1.0, -k.L / 2 + 0.8)
  group.add(hoodPoint)
  void bar
  const rig: SimpleRig = {
    group,
    wheels,
    headlights,
    tail,
    hoodPoint,
    exhaustPoints: [],
    spot: spots,
    length: k.L,
    width: k.W,
    wheelbaseZ: axle,
    kind: k,
    setLights(on, brake) {
      headMat.emissiveIntensity = on ? 2 : 0.1
      const tm = tail.material as THREE.MeshStandardMaterial
      tm.emissiveIntensity = brake ? 2.4 : on ? 0.8 : 0.25
    },
    setSiren(t, on) {
      if (!barR || !barB) return
      const a = on ? (Math.sin(t * 12) > 0 ? 1 : 0) : 0
      ;(barR.material as THREE.MeshStandardMaterial).emissiveIntensity = a * 3
      ;(barB.material as THREE.MeshStandardMaterial).emissiveIntensity = on ? (1 - a) * 3 : 0
    },
    tint(c) {
      paint.color.setHex(c)
    },
    dispose() {
      disposeGroup(group)
    },
  }
  return rig
}
