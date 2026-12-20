import * as THREE from 'three'
import { art } from './art'
import { Batch, rng } from './geom'
import { ColliderGrid, RectCol } from './colliders'
import { SiteKind, ZONES, ZoneDef } from './data'
import { placeSites } from './sites'

export type DistrictId = 'old_port' | 'civic' | 'mercado' | 'motor' | 'arsenal' | 'verde' | 'highway'
export const DISTRICT_NAMES: Record<DistrictId, string> = {
  old_port: 'Old Port',
  civic: 'Civic Hill',
  mercado: 'Mercado',
  motor: 'Motor Row',
  arsenal: 'Arsenal Road',
  verde: 'Verde Reach',
  highway: 'Highway',
}

export const X_LINES = Array.from({ length: 10 }, (_, i) => -450 + 100 * i)
export const Z_LINES = Array.from({ length: 7 }, (_, i) => -120 + 100 * i)
export const ROAD_HALF = 7
export const HIGHWAY_Z = -150
export const HIGHWAY_HALF = 10
export const VERDE_X = 50
export const PLAZA_X = -50
export const BLOCK_HALF = 43
export const FLOOR_H = 3.25
export const CURB = 0.15
export const CITY_X = 457
export const CITY_Z0 = -127
export const CITY_Z1 = 487
export const VERDE_Z = -165
export const BOUND = 494

export type Rect4 = [number, number, number, number]

export interface Door {
  col: RectCol
  mesh: THREE.Object3D
}

export interface Site {
  id: string
  kind: SiteKind
  name: string
  x: number
  z: number
  r: number
  district: DistrictId
  doors: Door[]
  marker: THREE.Group | null
  dealer?: 'sol' | 'norte'
  zoneId?: string
  note?: string
}

export interface BlockInfo {
  i: number
  j: number
  cx: number
  cz: number
  district: DistrictId
}

export const TRACKS: Array<Array<[number, number]>> = [
  [[43, -268], [0, -272], [-25, -285], [-90, -330], [-150, -390], [-190, -412]],
  [[57, -300], [130, -310], [190, -325], [235, -335]],
]

export const TRACK_HALF = 2.6

export interface WorldCtx {
  group: THREE.Group
  grid: ColliderGrid
  facade: Batch
  glass: Batch
  roof: Batch
  plain: Batch
  walk: Batch
  grass: Batch
  road: Batch
  sites: Site[]
  markers: THREE.Group
  rand: () => number
  blocks: BlockInfo[][]
  parking: Record<string, { x: number; z: number; yaw: number }>
  displays: Array<{ dealer: 'sol' | 'norte'; slot: number; x: number; z: number; yaw: number }>
  testSpawn: Record<string, { x: number; z: number; yaw: number }>
  garage: { bay: { x: number; z: number; yaw: number }; door: { x: number; z: number }; start: { x: number; z: number; yaw: number }; rect: Rect4 }
  testRoad: { x: number; z: number; yaw: number }
  lampSpots: Array<[number, number]>
  extras: THREE.Object3D[]
  textLabels: THREE.Object3D[]
}

export function blockDistrict(i: number, j: number): DistrictId {
  if (j <= 2 && i <= 2) return 'civic'
  if (j <= 2 && i >= 3 && i <= 5) return 'mercado'
  if (j <= 1 && i >= 6) return 'arsenal'
  if (j >= 2 && i >= 6) return 'motor'
  return 'old_port'
}

export function nearestLine(v: number, lines: number[]): number {
  let best = lines[0]
  let bd = Infinity
  for (const l of lines) {
    const d = Math.abs(v - l)
    if (d < bd) { bd = d; best = l }
  }
  return best
}

export type Surface = 'road' | 'walk' | 'grass' | 'forest' | 'dirt' | 'plaza'

export function trackDistance(x: number, z: number): number {
  let best = Infinity
  for (const t of TRACKS) {
    for (let i = 0; i < t.length - 1; i++) {
      const [ax, az] = t[i]
      const [bx, bz] = t[i + 1]
      const dx = bx - ax
      const dz = bz - az
      const l2 = dx * dx + dz * dz
      let u = ((x - ax) * dx + (z - az) * dz) / l2
      u = Math.max(0, Math.min(1, u))
      const d = Math.hypot(x - (ax + dx * u), z - (az + dz * u))
      if (d < best) best = d
    }
  }
  return best
}

export function surfaceAt(x: number, z: number): Surface {
  if (z < VERDE_Z) {
    if (Math.abs(x - VERDE_X) < ROAD_HALF && z > -445) return 'road'
    if (trackDistance(x, z) < TRACK_HALF) return 'dirt'
    return 'forest'
  }
  if (Math.abs(z - HIGHWAY_Z) < HIGHWAY_HALF) return 'road'
  if (Math.abs(x - VERDE_X) < ROAD_HALF && z < CITY_Z0 + 1) return 'road'
  if (z >= CITY_Z0 - 8 && z <= CITY_Z1 + 8 && Math.abs(x) <= CITY_X + 8) {
    const lx = nearestLine(x, X_LINES)
    const lz = nearestLine(z, Z_LINES)
    const onX = Math.abs(x - lx) < ROAD_HALF && z >= CITY_Z0 && z <= CITY_Z1
    const onZ = Math.abs(z - lz) < ROAD_HALF && Math.abs(x) <= CITY_X
    if (onX || onZ) {
      if (lx === PLAZA_X && z > CITY_Z0 && z < 187 && onX) return 'plaza'
      return 'road'
    }
    if (z >= CITY_Z0 && z <= CITY_Z1 && Math.abs(x) <= CITY_X) return 'walk'
  }
  return 'grass'
}

export function districtAt(x: number, z: number): DistrictId {
  if (z < VERDE_Z) return 'verde'
  if (z < CITY_Z0 - 2) return 'highway'
  const i = Math.max(0, Math.min(8, Math.floor((x + 450) / 100)))
  const j = Math.max(0, Math.min(5, Math.floor((z + 120) / 100)))
  return blockDistrict(i, j)
}

export function isCity(x: number, z: number): boolean {
  return z >= VERDE_Z
}

export function zoneAt(x: number, z: number, pad = 0): ZoneDef | null {
  for (const zn of ZONES) if (Math.hypot(x - zn.x, z - zn.z) < zn.r + pad) return zn
  return null
}

export class World {
  group = new THREE.Group()
  grid = new ColliderGrid()
  sites: Site[] = []
  blocks: BlockInfo[][] = []
  ctx!: WorldCtx
  lampHeads!: THREE.InstancedMesh
  lampMat!: THREE.MeshStandardMaterial
  lampSpots: Array<[number, number]> = []
  treeSpots: Array<[number, number]> = []
  doorsClosedState = new Map<Door, boolean>()
  markers = new THREE.Group()
  zoneRings: THREE.Mesh[] = []
  matSea!: THREE.MeshStandardMaterial
  parking: WorldCtx['parking'] = {}
  displays: WorldCtx['displays'] = []
  testSpawn: WorldCtx['testSpawn'] = {}
  garage!: WorldCtx['garage']
  testRoad!: WorldCtx['testRoad']
  roadsForTraffic: Array<{ axis: 'x' | 'z'; at: number; from: number; to: number }> = []
  pedLoops: Array<{ x0: number; z0: number; x1: number; z1: number }> = []

  constructor() {
    const rand = rng(20261220)
    for (let i = 0; i < 9; i++) {
      const row: BlockInfo[] = []
      for (let j = 0; j < 6; j++) row.push({ i, j, cx: -400 + 100 * i, cz: -70 + 100 * j, district: blockDistrict(i, j) })
      this.blocks.push(row)
    }
    const ctx: WorldCtx = {
      group: this.group,
      grid: this.grid,
      facade: new Batch(),
      glass: new Batch(),
      roof: new Batch(),
      plain: new Batch(),
      walk: new Batch(),
      grass: new Batch(),
      road: new Batch(),
      sites: this.sites,
      markers: this.markers,
      rand,
      blocks: this.blocks,
      parking: this.parking,
      displays: this.displays,
      testSpawn: this.testSpawn,
      garage: { bay: { x: 0, z: 0, yaw: 0 }, door: { x: 0, z: 0 }, start: { x: 0, z: 0, yaw: 0 }, rect: [0, 0, 0, 0] },
      testRoad: { x: 165, z: 283.2, yaw: -Math.PI / 2 },
      lampSpots: this.lampSpots,
      extras: [],
      textLabels: [],
    }
    this.ctx = ctx
    this.group.add(this.markers)
    this.buildGround()
    this.buildRoads(ctx)
    this.buildBlocks(ctx)
    const placed = placeSites(ctx)
    this.fillBlocks(ctx, placed.occupied, placed.skip)
    this.buildForest(ctx)
    this.buildLamps(ctx)
    this.buildHighwayFurniture(ctx)
    this.buildPort(ctx)
    this.garage = ctx.garage
    this.testRoad = ctx.testRoad
    this.finish(ctx)
    this.buildZoneRings()
    this.buildRoadNetwork()
  }

  private buildGround(): void {
    const grassMat = art.material('grass', 0x7d8a52, { roughness: 1 })
    const g = new THREE.PlaneGeometry(1400, 1000, 1, 1)
    g.rotateX(-Math.PI / 2)
    const uv = g.attributes.uv as THREE.BufferAttribute
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (1400 / 12), uv.getY(i) * (1000 / 12))
    const grass = new THREE.Mesh(g, grassMat)
    grass.position.set(0, -0.02, VERDE_Z + 500)
    grass.receiveShadow = true
    this.group.add(grass)

    const forestMat = art.material('forest', 0x3f5632, { roughness: 1 })
    const fg = new THREE.PlaneGeometry(1400, 360, 1, 1)
    fg.rotateX(-Math.PI / 2)
    const fuv = fg.attributes.uv as THREE.BufferAttribute
    for (let i = 0; i < fuv.count; i++) fuv.setXY(i, fuv.getX(i) * (1400 / 10), fuv.getY(i) * (360 / 10))
    const forest = new THREE.Mesh(fg, forestMat)
    forest.position.set(0, -0.01, VERDE_Z - 180)
    forest.receiveShadow = true
    this.group.add(forest)

    this.matSea = new THREE.MeshStandardMaterial({ color: 0x2f6f8f, roughness: 0.25, metalness: 0.2 })
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(3000, 1600), this.matSea)
    sea.rotation.x = -Math.PI / 2
    sea.position.set(0, -0.6, 499 + 800)
    this.group.add(sea)
    const far = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshStandardMaterial({ color: 0x6b7f4a, roughness: 1 }))
    far.rotation.x = -Math.PI / 2
    far.position.set(0, -0.3, -200)
    this.group.add(far)
  }

  private roadQuadV(b: Batch, x0: number, x1: number, z0: number, z1: number, y: number): void {
    b.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], [[0, z1 / 16], [1, z1 / 16], [1, z0 / 16], [0, z0 / 16]], 0xffffff)
  }

  private roadQuadH(b: Batch, x0: number, x1: number, z0: number, z1: number, y: number): void {
    b.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], [[1, x0 / 16], [1, x1 / 16], [0, x1 / 16], [0, x0 / 16]], 0xffffff)
  }

  private plainQuad(b: Batch, x0: number, x1: number, z0: number, z1: number, y: number): void {
    b.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], [[0.08, 0.05], [0.38, 0.05], [0.38, 0.28], [0.08, 0.28]], 0xffffff)
  }

  private buildRoads(ctx: WorldCtx): void {
    const y = 0.02
    const r = ctx.road
    const walk = ctx.walk
    const H = ROAD_HALF
    for (const x of X_LINES) {
      const plaza = x === PLAZA_X
      for (let k = 0; k < Z_LINES.length - 1; k++) {
        const za = Z_LINES[k] + H
        const zb = Z_LINES[k + 1] - H
        const isPlaza = plaza && Z_LINES[k + 1] <= 180
        if (isPlaza) walk.top(x - H, za, x + H, zb, 0.03, 0xffffff, 5)
        else this.roadQuadV(r, x - H, x + H, za, zb, y)
      }
      if (!plaza) this.roadTrafficV(x)
      if (x === VERDE_X) {
        this.roadQuadV(r, x - H, x + H, -440, HIGHWAY_Z - HIGHWAY_HALF, y)
        this.roadQuadV(r, x - H, x + H, HIGHWAY_Z + HIGHWAY_HALF, Z_LINES[0] - H, y)
      }
    }
    for (const z of Z_LINES) {
      for (let k = 0; k < X_LINES.length - 1; k++) {
        const xa = X_LINES[k] + H
        const xb = X_LINES[k + 1] - H
        this.roadQuadH(r, xa, xb, z - H, z + H, y)
      }
      this.roadTrafficH(z)
      for (const x of X_LINES) {
        if (x === PLAZA_X && z <= 180) walk.top(x - H, z - H, x + H, z + H, 0.03, 0xffffff, 5)
        else this.plainQuad(r, x - H, x + H, z - H, z + H, y)
      }
    }
    for (const x of X_LINES) {
      if (x !== VERDE_X) continue
    }
    const hz = HIGHWAY_Z
    const hh = HIGHWAY_HALF
    r.quad([-500, y, hz + hh], [VERDE_X - H, y, hz + hh], [VERDE_X - H, y, hz - hh], [-500, y, hz - hh], [0, 1, 0], [[1, -500 / 16], [1, (VERDE_X - H) / 16], [0, (VERDE_X - H) / 16], [0, -500 / 16]], 0xffffff)
    r.quad([VERDE_X + H, y, hz + hh], [500, y, hz + hh], [500, y, hz - hh], [VERDE_X + H, y, hz - hh], [0, 1, 0], [[1, (VERDE_X + H) / 16], [1, 500 / 16], [0, 500 / 16], [0, (VERDE_X + H) / 16]], 0xffffff)
    this.plainQuad(r, VERDE_X - H, VERDE_X + H, hz - hh, hz + hh, y)
    this.roadsForTraffic.push({ axis: 'z', at: hz - 4, from: -495, to: 495 }, { axis: 'z', at: hz + 4, from: -495, to: 495 })

    const dirt = new Batch()
    const dirtMat = art.material('dirt', 0x8a6b45, { roughness: 1 })
    for (const t of TRACKS) {
      let s = 0
      for (let i = 0; i < t.length - 1; i++) {
        const [ax, az] = t[i]
        const [bx, bz] = t[i + 1]
        const dx = bx - ax
        const dz = bz - az
        const len = Math.hypot(dx, dz)
        const nx = -dz / len
        const nz = dx / len
        const w = TRACK_HALF
        dirt.quad([ax - nx * w, 0.03, az - nz * w], [ax + nx * w, 0.03, az + nz * w], [bx + nx * w, 0.03, bz + nz * w], [bx - nx * w, 0.03, bz - nz * w], [0, 1, 0], [[0, s / 8], [1, s / 8], [1, (s + len) / 8], [0, (s + len) / 8]], 0xffffff)
        s += len
      }
    }
    const dm = dirt.build(dirtMat, false)
    if (dm) { dm.receiveShadow = true; this.group.add(dm) }
  }

  private roadTrafficV(x: number): void {
    this.roadsForTraffic.push({ axis: 'x', at: x, from: Z_LINES[0], to: Z_LINES[Z_LINES.length - 1] })
  }

  private roadTrafficH(z: number): void {
    this.roadsForTraffic.push({ axis: 'z', at: z, from: X_LINES[0], to: X_LINES[X_LINES.length - 1] })
  }

  private buildBlocks(ctx: WorldCtx): void {
    const plain = ctx.plain
    for (const col of this.blocks) {
      for (const b of col) {
        const x0 = b.cx - BLOCK_HALF
        const x1 = b.cx + BLOCK_HALF
        const z0 = b.cz - BLOCK_HALF
        const z1 = b.cz + BLOCK_HALF
        ctx.walk.top(x0, z0, x1, z1, CURB, 0xffffff, 5)
        plain.walls(x0, 0, z0, x1, CURB, z1, 0x9c998f, 4, 4)
        this.pedLoops.push({ x0: x0 + 1.6, z0: z0 + 1.6, x1: x1 - 1.6, z1: z1 - 1.6 })
      }
    }
    const quay0 = CITY_Z1 + 7
    ctx.walk.top(-500, quay0, 500, 497, CURB, 0xffffff, 5)
    plain.walls(-500, 0, quay0, 500, CURB, 497, 0x8e8b82, 4, 4)
    ctx.grid.addRect(-500, 500, 497, 520, 3)
  }

  private addTower(ctx: WorldCtx, x: number, z: number, w: number, d: number, base: number, floors: number): number {
    const style = floors % 3
    const trim = [0xe8dfce, 0x445667, 0xb77a49][style]
    const tint = [0xd4faff, 0xa2c2de, 0xffe6ca][style]
    const { plain, glass } = ctx
    const slab = (y: number, h: number, color: number, extra = 0) =>
      plain.box(x, y + h / 2, z, w + extra, h, d + extra, color)
    slab(base, .65, trim)
    let y = base + .65
    w -= 2
    d -= 2
    const tiers = style === 2 ? [floors - 10, 6, 4] : style === 1 ? [floors - 5, 5] : [floors]
    for (const count of tiers) {
      const h = count * FLOOR_H
      glass.walls(x-w/2, y, z-d/2, x+w/2, y+h, z+d/2, tint, 14, FLOOR_H*4)
      for (let i = 1; i < count; i += style === 0 ? 1 : 4)
        slab(y + i * FLOOR_H, style === 0 ? .27 : .45, trim, style === 0 ? .9 : .25)
      for (const side of [-1, 1]) {
        const bays = style === 0 ? 1 : 4
        for (let i = 0; i <= bays; i++) {
          const t = i / bays - .5
          plain.box(x+t*w, y+h/2, z+side*d/2, .44, h, .64, trim)
          plain.box(x+side*w/2, y+h/2, z+t*d, .64, h, .44, trim)
        }
      }
      y += h
      slab(y, .85, trim, .8)
      y += .85
      w *= .78
      d *= .78
    }
    slab(y, 3, 0x344452)
    slab(y+3, .45, trim, .4)
    if (style === 2) {
      plain.box(x, y+9, z, .65, 12, .65, 0x46525b)
      plain.box(x, y+15, z, .85, .85, .85, 0xe44427)
    }
    return y + 3.45
  }

  private fillBlocks(ctx: WorldCtx, occupied: Record<string, Rect4[]>, skip: Set<string>): void {
    const rand = ctx.rand
    const skyline: Record<string, number> = {
      '2,1': 30, '3,0': 28, '3,1': 44, '3,2': 34, '4,0': 33,
      '4,1': 53, '4,2': 39, '5,1': 37, '5,2': 26, '4,3': 24, '5,4': 31,
    }
    const tints = [0xffffff, 0xf7ece0, 0xefe2cf, 0xfff0e0, 0xf2e6dc, 0xfbeadb]
    const roofTints = [0xffffff, 0xf3dcc8, 0xe9ccb4, 0xf8e6d6]
    const grey = [0xb7b3a8, 0xa9aeb0, 0xc2b9a0, 0x9fa6a1, 0xb9a99a]
    for (const col of this.blocks) {
      for (const b of col) {
        const key = `${b.i},${b.j}`
        if (skip.has(key)) continue
        const occ = occupied[key] ?? []
        // One skyline landmark per selected block, on the first free parcel.
        let tower = skyline[key] ?? 0
        const d = b.district
        const bx0 = b.cx - 40
        const bz0 = b.cz - 40
        const nx = d === 'arsenal' || d === 'motor' ? 2 : rand() < 0.5 ? 2 : 3
        const nz = 2
        const cw = 80 / nx
        const cd = 80 / nz
        for (let ix = 0; ix < nx; ix++) {
          for (let iz = 0; iz < nz; iz++) {
            const inset = 3 + rand() * 4
            const x0 = bx0 + ix * cw + inset
            const x1 = bx0 + (ix + 1) * cw - inset * (0.6 + rand() * 0.5)
            const z0 = bz0 + iz * cd + inset
            const z1 = bz0 + (iz + 1) * cd - inset * (0.6 + rand() * 0.5)
            if (occ.some((o) => !(x1 < o[0] || x0 > o[2] || z1 < o[1] || z0 > o[3]))) continue
            if (rand() < (d === 'old_port' ? 0.02 : 0.08)) continue
            let floors: number
            let kind: 'facade' | 'glass' | 'plain' = 'facade'
            if (d === 'old_port') floors = 3 + Math.floor(rand() * 3)
            else if (d === 'mercado') { floors = 3 + Math.floor(rand() * 2); if (rand() < 0.2) kind = 'glass' }
            else if (d === 'civic') floors = 2 + Math.floor(rand() * 2)
            else if (d === 'motor') { floors = rand() < 0.25 ? 4 : 1 + Math.floor(rand() * 2); kind = 'glass' }
            else { floors = 1 + Math.floor(rand() * 2); kind = 'plain' }
            this.addBuilding(ctx, x0, z0, x1, z1, floors, kind, tints[Math.floor(rand() * tints.length)], roofTints[Math.floor(rand() * roofTints.length)], grey[Math.floor(rand() * grey.length)], d === 'civic' || d === 'old_port' ? 0.55 : 0.1, tower)
            tower = 0
          }
        }
      }
    }
  }

  addBuilding(ctx: WorldCtx, x0: number, z0: number, x1: number, z1: number, floors: number, kind: 'facade' | 'glass' | 'plain', tint: number, roofTint: number, plainColor: number, gableProb: number, tower = 0): void {
    const rand = ctx.rand
    const h = floors * FLOOR_H
    const y0 = CURB
    const y1 = CURB + h
    let top = y1
    if (kind === 'facade') ctx.facade.walls(x0, y0, z0, x1, y1, z1, tint, 12, FLOOR_H * 4)
    else if (kind === 'glass') ctx.glass.walls(x0, y0, z0, x1, y1, z1, tint, 16, FLOOR_H * 4)
    else ctx.plain.walls(x0, y0, z0, x1, y1, z1, plainColor, 4, 4)
    const w = x1 - x0
    const d = z1 - z0
    const gable = kind === 'facade' && floors <= 3 && rand() < gableProb
    if (tower) {
      // Preserve the rooftop equipment draws so adjacent parcels stay unchanged.
      if (!gable) for (let i = 0; i < 4; i++) rand()
      top = this.addTower(ctx, (x0+x1)/2, (z0+z1)/2, w, d, y1, tower)
    } else if (gable) {
      const rise = Math.min(w, d) * 0.2
      ctx.roof.gable(x0, z0, x1, z1, y1, rise, roofTint, tint, 6, w >= d, ctx.plain)
      top = y1 + rise
    } else {
      ctx.roof.top(x0, z0, x1, z1, y1 + 0.02, roofTint, 6)
      ctx.plain.box((x0 + x1) / 2 + (rand() - 0.5) * w * 0.4, y1 + 0.5, (z0 + z1) / 2 + (rand() - 0.5) * d * 0.4, 2 + rand() * 2, 1, 2 + rand() * 2, 0x8d9094)
      ctx.plain.walls(x0, y1, z0, x1, y1 + 0.5, z1, 0xcfc6b8, 4, 4)
    }
    ctx.grid.addRect(x0, x1, z0, z1, top)
  }

  private buildForest(ctx: WorldCtx): void {
    const rand = rng(777)
    const spots: Array<[number, number, number, number]> = []
    const step = 8
    for (let gx = -495; gx < 495; gx += step) {
      for (let gz = -495; gz < VERDE_Z - 6; gz += step) {
        const x = gx + rand() * step
        const z = gz + rand() * step
        const zone = zoneAt(x, z)
        let p = 0.55
        if (zone) p = zone.density > 1 ? 0.9 : zone.density
        if (Math.abs(x - VERDE_X) < 11 && z > -445) continue
        if (trackDistance(x, z) < 5.5) continue
        if (x > 52 && x < 100 && z > -230 && z < -190) continue
        if (z > HIGHWAY_Z - 22 && z < HIGHWAY_Z + 22) continue
        if (rand() > p) continue
        const cedar = zone?.id === 'cedar'
        spots.push([x, z, cedar ? 1.2 + rand() * 0.7 : 0.8 + rand() * 0.7, cedar ? 1 : 0])
      }
    }
    const trunkG = new THREE.CylinderGeometry(0.22, 0.34, 3, 6)
    trunkG.translate(0, 1.5, 0)
    const coneG = new THREE.ConeGeometry(2.0, 4.6, 7)
    coneG.translate(0, 0, 0)
    const trunkM = new THREE.MeshStandardMaterial({ color: 0x5b4330, roughness: 1 })
    const leafM = new THREE.MeshStandardMaterial({ color: 0x2f5a35, roughness: 0.95 })
    const trunk = new THREE.InstancedMesh(trunkG, trunkM, spots.length)
    const cone1 = new THREE.InstancedMesh(coneG, leafM, spots.length)
    const cone2 = new THREE.InstancedMesh(coneG, leafM, spots.length)
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const p = new THREE.Vector3()
    const s = new THREE.Vector3()
    const col = new THREE.Color()
    spots.forEach(([x, z, sc, cedar], i) => {
      p.set(x, 0, z)
      q.setFromEuler(new THREE.Euler(0, rand() * 6.28, 0))
      s.set(sc, sc, sc)
      m.compose(p, q, s)
      trunk.setMatrixAt(i, m)
      p.set(x, 4.2 * sc, z)
      s.set(sc * (cedar ? 1.15 : 1), sc * (cedar ? 1.25 : 1), sc * (cedar ? 1.15 : 1))
      m.compose(p, q, s)
      cone1.setMatrixAt(i, m)
      p.set(x, 6.5 * sc, z)
      s.set(sc * 0.72, sc * 0.9, sc * 0.72)
      m.compose(p, q, s)
      cone2.setMatrixAt(i, m)
      const tone = 0.75 + rand() * 0.35
      col.setRGB(cedar ? 0.14 * tone : 0.18 * tone, cedar ? 0.3 * tone : 0.34 * tone, cedar ? 0.2 * tone : 0.2 * tone)
      cone1.setColorAt(i, col)
      cone2.setColorAt(i, col)
      ctx.grid.addCircle(x, z, 0.5 * sc, 10)
      this.treeSpots.push([x, z])
    })
    for (const im of [trunk, cone1, cone2]) {
      im.castShadow = true
      im.receiveShadow = false
      im.frustumCulled = false
      this.group.add(im)
    }
    const rocks: Array<[number, number, number]> = []
    for (let i = 0; i < 90; i++) {
      const x = -480 + rand() * 960
      const z = -480 + rand() * 300
      if (trackDistance(x, z) < 6 || Math.abs(x - VERDE_X) < 12) continue
      rocks.push([x, z, 0.8 + rand() * 1.6])
    }
    const rg = new THREE.DodecahedronGeometry(1, 0)
    const rm = new THREE.MeshStandardMaterial({ color: 0x8b8a82, roughness: 1, flatShading: true })
    const rocksMesh = new THREE.InstancedMesh(rg, rm, rocks.length)
    rocks.forEach(([x, z, sc], i) => {
      p.set(x, sc * 0.35, z)
      q.setFromEuler(new THREE.Euler(rand(), rand() * 6, rand()))
      s.set(sc, sc * 0.7, sc)
      m.compose(p, q, s)
      rocksMesh.setMatrixAt(i, m)
      ctx.grid.addCircle(x, z, sc * 0.85, 1.2)
    })
    rocksMesh.castShadow = true
    this.group.add(rocksMesh)
  }

  private buildLamps(ctx: WorldCtx): void {
    const spots: Array<[number, number]> = []
    for (const col of this.blocks) for (const b of col) {
      if (b.i % 2 === 0 && b.j % 2 === 0) continue
      const o = BLOCK_HALF + 1.5
      spots.push([b.cx - o, b.cz - o], [b.cx + o, b.cz + o])
    }
    for (let x = -480; x <= 480; x += 60) spots.push([x, HIGHWAY_Z + 12])
    for (const [x, z] of spots) {
      ctx.plain.box(x, 3, z, 0.18, 6, 0.18, 0x3b3f44)
      ctx.plain.box(x, 6.05, z, 0.9, 0.12, 0.3, 0x3b3f44)
      this.lampSpots.push([x, z])
    }
    this.lampMat = new THREE.MeshStandardMaterial({ color: 0xfff1cc, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.4 })
    this.lampHeads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.12, 0.22), this.lampMat, spots.length)
    const m = new THREE.Matrix4()
    spots.forEach(([x, z], i) => {
      m.makeTranslation(x, 5.95, z)
      this.lampHeads.setMatrixAt(i, m)
    })
    this.group.add(this.lampHeads)
  }

  private buildHighwayFurniture(ctx: WorldCtx): void {
    for (const sz of [-1, 1]) {
      const z = HIGHWAY_Z + sz * (HIGHWAY_HALF + 0.6)
      for (let x = -500; x < 500; x += 4) {
        if (Math.abs(x - VERDE_X) < ROAD_HALF + 2) continue
        ctx.plain.box(x + 2, 0.45, z, 4, 0.9, 0.3, 0xb9bcc0)
      }
      ctx.grid.addRect(-500, VERDE_X - ROAD_HALF - 2, z - 0.15, z + 0.15, 1)
      ctx.grid.addRect(VERDE_X + ROAD_HALF + 2, 500, z - 0.15, z + 0.15, 1)
    }
  }

  private buildPort(ctx: WorldCtx): void {
    const rand = rng(4242)
    const colors = [0xb5482f, 0x2e6a8a, 0xd2a13c, 0x4f7a4a, 0xa9a9a0, 0x7a3f5a]
    for (let i = 0; i < 9; i++) {
      const bx = -440 + i * 100 + (rand() - 0.5) * 20
      if (bx > 120) continue
      for (let k = 0; k < 6; k++) {
        const w = 12
        const cx = bx + (k % 3) * 13
        const cz = 405 + Math.floor(k / 3) * 3.4 + 55
        const stacks = 1 + Math.floor(rand() * 3)
        for (let s = 0; s < stacks; s++) ctx.plain.box(cx, 1.3 + s * 2.6, cz + (rand() - 0.5) * 0.2, w, 2.6, 2.6, colors[Math.floor(rand() * colors.length)])
        ctx.grid.addBox(cx, cz, w, 2.6, stacks * 2.6 + 0.2)
      }
    }
    for (let i = 0; i < 4; i++) {
      const x = -420 + i * 130
      ctx.plain.box(x, 11, 492, 1, 22, 1, 0xd2a13c)
      ctx.plain.box(x + 18, 11, 492, 1, 22, 1, 0xd2a13c)
      ctx.plain.box(x + 9, 22, 492, 20, 1.2, 1.4, 0xd2a13c)
      ctx.plain.box(x + 18, 21, 485, 0.6, 0.6, 14, 0xd2a13c)
      ctx.grid.addBox(x, 492, 1.6, 1.6, 22)
      ctx.grid.addBox(x + 18, 492, 1.6, 1.6, 22)
    }
  }

  private finish(ctx: WorldCtx): void {
    const mRoad = art.material('road', 0x3b3f45, { roughness: 0.95, vertexColors: true })
    this.roadMat = mRoad
    const mWalk = art.material('sidewalk', 0xb9b6ad, { roughness: 0.95, vertexColors: true })
    const mFacade = art.material('facade', 0xe9d1ae, { roughness: 0.9, vertexColors: true })
    const mGlass = art.material('glass', 0x5d8a9a, { roughness: 0.25, metalness: 0.15, vertexColors: true })
    const mRoof = art.material('roof', 0xb5603a, { roughness: 0.85, vertexColors: true })
    const mGrass = art.material('grass', 0x7d8a52, { roughness: 1, vertexColors: true })
    const mPlain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })
    const adds: Array<[Batch, THREE.Material, boolean]> = [
      [ctx.road, mRoad, false],
      [ctx.walk, mWalk, false],
      [ctx.facade, mFacade, true],
      [ctx.glass, mGlass, true],
      [ctx.roof, mRoof, true],
      [ctx.grass, mGrass, false],
      [ctx.plain, mPlain, true],
    ]
    for (const [b, m, shadow] of adds) {
      const mesh = b.build(m, shadow)
      if (mesh) {
        if (m === mRoad) mesh.receiveShadow = true
        this.group.add(mesh)
      }
    }
    for (const o of ctx.extras) this.group.add(o)
  }

  private buildZoneRings(): void {
    for (const z of ZONES) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(z.r - 0.5, z.r, 96),
        new THREE.MeshBasicMaterial({ color: 0xffb25a, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }),
      )
      ring.rotation.x = -Math.PI / 2
      ring.position.set(z.x, 0.08, z.z)
      this.group.add(ring)
      this.zoneRings.push(ring)
    }
  }

  private buildRoadNetwork(): void {}

  roadMat: THREE.MeshStandardMaterial | null = null

  setNight(f: number): void {
    this.lampMat.emissiveIntensity = f * 3.2
  }

  setWet(w: number): void {
    if (this.roadMat) this.roadMat.roughness = 0.95 - 0.6 * w
  }

  siteById(id: string): Site | undefined {
    return this.sites.find((s) => s.id === id)
  }

  setDoorsClosed(site: Site, closed: boolean): void {
    for (const d of site.doors) {
      if (this.doorsClosedState.get(d) === closed) continue
      this.doorsClosedState.set(d, closed)
      d.col.on = closed
      d.mesh.visible = closed
    }
  }
}
