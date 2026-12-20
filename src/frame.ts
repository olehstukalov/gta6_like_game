import { Object3D, Vector3 } from 'three'

export const UP = new Vector3(0, 1, 0)
export const NOSE_LOCAL = new Vector3(0, 0, -1)

export function forwardOf(yaw: number, out = new Vector3()): Vector3 {
  return out.set(-Math.sin(yaw), 0, -Math.cos(yaw))
}

export function rightOf(yaw: number, out = new Vector3()): Vector3 {
  return out.set(Math.cos(yaw), 0, -Math.sin(yaw))
}

export function leftOf(yaw: number, out = new Vector3()): Vector3 {
  return out.set(-Math.cos(yaw), 0, Math.sin(yaw))
}

export function verifyFrame(): void {
  const car = new Object3D()
  car.updateMatrixWorld(true)
  const nose = NOSE_LOCAL.clone().transformDirection(car.matrixWorld)
  if (!(nose.z < 0)) throw new Error('frame: nose.z must be negative')
  car.rotation.y = 0.1
  car.updateMatrixWorld(true)
  const turned = NOSE_LOCAL.clone().transformDirection(car.matrixWorld)
  const right = nose.clone().cross(UP)
  if (!(turned.dot(right) < 0)) throw new Error('frame: positive yaw must turn left')
  const f = forwardOf(0.1)
  if (f.distanceTo(turned) > 1e-6) throw new Error('frame: forwardOf disagrees with the scene graph')
}
