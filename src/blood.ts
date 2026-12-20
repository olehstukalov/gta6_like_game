import * as THREE from 'three'
import { CURB, surfaceAt } from './world'

interface Spill {
  age: number
  mesh: THREE.InstancedMesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>
  drops: THREE.Vector3[]
}

export class BloodEffects {
  private sphere = new THREE.SphereGeometry(1, 12, 8)
  private active: Spill[] = []
  private transform = new THREE.Object3D()

  constructor(private scene: THREE.Scene) {}

  spawn(body: THREE.Group): void {
    // The fall pose rotates the torso forward from the feet.
    const center = body.localToWorld(new THREE.Vector3(0, 1.18, 0))
    const surface = surfaceAt(center.x, center.z)
    const ground = surface === 'walk' ? CURB : 0
    const drops = Array.from({length: 16}, () => {
      const angle = Math.random() * Math.PI * 2
      const speed = .45 + Math.random() * 1.6
      return new THREE.Vector3(Math.cos(angle)*speed, .25 + Math.random()*1.5, Math.sin(angle)*speed)
    })
    const material = new THREE.MeshBasicMaterial({color: 0x87121a, transparent: true, depthWrite: false})
    const mesh = new THREE.InstancedMesh(this.sphere, material, drops.length + 1)
    mesh.position.set(center.x, ground + .013, center.z)
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2)
    if (this.active.length >= 24) this.remove(0)
    this.scene.add(mesh)
    this.active.push({age: 0, mesh, drops})
    this.update(0)
  }

  update(dt: number): void {
    const t = this.transform
    for (let i = this.active.length - 1; i >= 0; i--) {
      const spill = this.active[i]
      const age = spill.age += dt
      if (age >= 12) {
        this.remove(i)
        continue
      }
      const {mesh, drops} = spill
      mesh.material.opacity = .94 * (1 - THREE.MathUtils.smoothstep(age, 9, 12))
      const size = .08 + .48 * (1 - Math.exp(-age * 1.7))
      t.position.set(0, 0, 0)
      t.scale.set(size, .009, size * .82)
      t.updateMatrix()
      mesh.setMatrixAt(0, t.matrix)
      drops.forEach((v, j) => {
        const flight = (v.y + Math.sqrt(v.y*v.y + 2*9.81*.36)) / 9.81
        const time = Math.min(age, flight)
        t.position.set(v.x*time, Math.max(0, .36 + v.y*time - 4.905*time*time), v.z*time)
        if (age < flight) t.scale.set(.026, .039, .026)
        else {
          const r = .035 + (j%4)*.018
          t.scale.set(r, .006, r*.8)
        }
        t.updateMatrix()
        mesh.setMatrixAt(j+1, t.matrix)
      })
      mesh.instanceMatrix.needsUpdate = true
    }
  }

  private remove(i: number): void {
    const {mesh} = this.active.splice(i, 1)[0]
    mesh.removeFromParent()
    mesh.material.dispose()
    mesh.dispose()
  }

  clear(): void {
    while (this.active.length) this.remove(0)
  }
}
