import * as THREE from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import type { Game } from './game'
import { Vehicle } from './vehicle'
import { art } from './art'
import { computeSpec, defaultConfig, cloneConfig, DEALER_CARS, ZONES } from './data'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { statsFor } from './garage'

export interface LukeDebug {
  game: Game
  step(seconds: number): void
  manual(on: boolean): void
  sites(): Array<{ id: string; kind: string; name: string; x: number; z: number }>
  zones(): Array<{ id: string; name: string; x: number; z: number; r: number }>
  textures(): string[]
  statsFor: typeof statsFor
  computeSpec: typeof computeSpec
  defaultConfig: typeof defaultConfig
  cloneConfig: typeof cloneConfig
  dealerCars: typeof DEALER_CARS
  zoneDefs: typeof ZONES
  exportWorld(): Promise<{ glb: string; data: unknown }>
  exportCar(kind: string): Promise<{ glb: string; data: unknown }>
}

export function installDebug(game: Game): void {
  const api: LukeDebug = {
    game,
    step: (s) => game.advance(s),
    manual: (on) => {
      game.manual = on
    },
    sites: () => game.world.sites.map((s) => ({ id: s.id, kind: s.kind, name: s.name, x: s.x, z: s.z })),
    zones: () => ZONES.map((z) => ({ id: z.id, name: z.name, x: z.x, z: z.z, r: z.r })),
    textures: () => Object.keys(art.textures),
    statsFor,
    computeSpec,
    defaultConfig,
    cloneConfig,
    dealerCars: DEALER_CARS,
    zoneDefs: ZONES,
    exportCar: async (kind) => {
      const v = kind === 'charger' ? game.charger : new Vehicle(kind as never)
      const rig = v.rig
      rig.wheels.spins.forEach((o, i) => (o.name = `spin${i}`))
      rig.wheels.pivots.forEach((o, i) => (o.name = `pivot${i}`))
      rig.group.name = 'car'
      const saved = rig.group.parent
      rig.group.position.set(0, 0, 0)
      rig.group.rotation.set(0, 0, 0)
      rig.group.updateMatrixWorld(true)
      const glb = await new Promise<ArrayBuffer>((res, rej) =>
        new GLTFExporter().parse(rig.group, (r) => res(r as ArrayBuffer), rej, { binary: true, onlyVisible: true }),
      )
      if (saved) saved.add(rig.group)
      let bin = ''
      const u8 = new Uint8Array(glb)
      for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000))
      const sp = rig.driverSeat.position
      return {
        glb: btoa(bin),
        data: { kind, length: rig.length, width: rig.width, wheelR: rig.wheels.radius, wheelbaseZ: rig.wheelbaseZ, driverSeat: [sp.x, sp.y, sp.z], spins: rig.wheels.spins.length, kw: v.params.kw, mass: v.params.mass, top: v.params.topMs },
      }
    },
    exportWorld: async () => {
      const w = game.world
      // Instanced meshes (lamps, trees) become plain merged meshes so every glTF importer can read them.
      const root = new THREE.Group()
      w.group.updateMatrixWorld(true)
      w.group.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        // Site beacons and hunt-zone rings are rebuilt natively in Godot.
        for (let a: THREE.Object3D | null = o; a; a = a.parent) if (a === w.markers) return
        if (w.zoneRings.includes(m)) return
        if ((m as THREE.InstancedMesh).isInstancedMesh) {
          const im = m as THREE.InstancedMesh
          const tmp = new THREE.Matrix4()
          const geos: THREE.BufferGeometry[] = []
          for (let i = 0; i < im.count; i++) {
            im.getMatrixAt(i, tmp)
            const g = im.geometry.clone().applyMatrix4(tmp)
            g.deleteAttribute('uv1')
            geos.push(g)
          }
          if (!geos.length) return
          const merged = mergeGeometries(geos, false)
          if (!merged) return
          const out = new THREE.Mesh(merged, im.material)
          out.applyMatrix4(im.matrixWorld)
          root.add(out)
        } else {
          const out = new THREE.Mesh(m.geometry, m.material)
          out.applyMatrix4(m.matrixWorld)
          root.add(out)
        }
      })
      const glb = await new Promise<ArrayBuffer>((res, rej) =>
        new GLTFExporter().parse(root, (r) => res(r as ArrayBuffer), rej, { binary: true, onlyVisible: false }),
      )
      let bin = ''
      const u8 = new Uint8Array(glb)
      for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000))
      const rects = w.grid.all
        .filter((c) => c.kind === 0)
        .map((c) => { const r = c as import('./colliders').RectCol; return [r.minX, r.maxX, r.minZ, r.maxZ, r.h] })
      const circles = w.grid.all
        .filter((c) => c.kind === 1)
        .map((c) => { const r = c as import('./colliders').CircCol; return [r.x, r.z, r.r, r.h] })
      const data = {
        rects,
        circles,
        sites: w.sites.map((s) => ({ id: s.id, kind: s.kind, name: s.name, x: s.x, z: s.z, r: s.r, district: s.district })),
        zones: ZONES.map((z) => ({ id: z.id, name: z.name, x: z.x, z: z.z, r: z.r })),
        garage: w.garage,
        parking: w.parking,
        roads: w.roadsForTraffic,
        pedLoops: w.pedLoops,
      }
      return { glb: btoa(bin), data }
    },
  }
  ;(window as unknown as { __luke: LukeDebug }).__luke = api
}
