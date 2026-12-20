export interface RectCol {
  kind: 0
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  h: number
  on: boolean
  stamp: number
}

export interface CircCol {
  kind: 1
  x: number
  z: number
  r: number
  h: number
  on: boolean
  stamp: number
}

export type Col = RectCol | CircCol

const CELL = 16

function key(cx: number, cz: number): number {
  return (cx + 512) * 2048 + (cz + 512)
}

export interface Push {
  x: number
  z: number
  nx: number
  nz: number
  hit: boolean
  depth: number
  col: Col | null
}

export class ColliderGrid {
  private cells = new Map<number, Col[]>()
  private stamp = 1
  all: Col[] = []

  addRect(minX: number, maxX: number, minZ: number, maxZ: number, h = 4, on = true): RectCol {
    const c: RectCol = { kind: 0, minX, maxX, minZ, maxZ, h, on, stamp: 0 }
    this.insert(c, minX, maxX, minZ, maxZ)
    return c
  }

  addBox(cx: number, cz: number, w: number, d: number, h = 4, on = true): RectCol {
    return this.addRect(cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2, h, on)
  }

  addCircle(x: number, z: number, r: number, h = 6, on = true): CircCol {
    const c: CircCol = { kind: 1, x, z, r, h, on, stamp: 0 }
    this.insert(c, x - r, x + r, z - r, z + r)
    return c
  }

  private insert(c: Col, minX: number, maxX: number, minZ: number, maxZ: number): void {
    this.all.push(c)
    const x0 = Math.floor(minX / CELL)
    const x1 = Math.floor(maxX / CELL)
    const z0 = Math.floor(minZ / CELL)
    const z1 = Math.floor(maxZ / CELL)
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const k = key(cx, cz)
        let arr = this.cells.get(k)
        if (!arr) {
          arr = []
          this.cells.set(k, arr)
        }
        arr.push(c)
      }
    }
  }

  query(minX: number, maxX: number, minZ: number, maxZ: number, out: Col[]): Col[] {
    out.length = 0
    this.stamp++
    const x0 = Math.floor(minX / CELL)
    const x1 = Math.floor(maxX / CELL)
    const z0 = Math.floor(minZ / CELL)
    const z1 = Math.floor(maxZ / CELL)
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const arr = this.cells.get(key(cx, cz))
        if (!arr) continue
        for (const c of arr) {
          if (c.stamp === this.stamp || !c.on) continue
          c.stamp = this.stamp
          out.push(c)
        }
      }
    }
    return out
  }

  private tmp: Col[] = []

  pushOut(x: number, z: number, r: number, res: Push): Push {
    res.x = 0
    res.z = 0
    res.nx = 0
    res.nz = 0
    res.hit = false
    res.depth = 0
    res.col = null
    const list = this.query(x - r - 1, x + r + 1, z - r - 1, z + r + 1, this.tmp)
    for (const c of list) {
      if (c.kind === 0) {
        const cx = Math.max(c.minX, Math.min(x, c.maxX))
        const cz = Math.max(c.minZ, Math.min(z, c.maxZ))
        let dx = x - cx
        let dz = z - cz
        const d2 = dx * dx + dz * dz
        if (d2 >= r * r && !(dx === 0 && dz === 0)) continue
        if (dx === 0 && dz === 0) {
          const l = x - c.minX
          const rr = c.maxX - x
          const t = z - c.minZ
          const b = c.maxZ - z
          const m = Math.min(l, rr, t, b)
          if (m === l) { dx = -1; dz = 0; this.add(res, -(l + r), 0, -1, 0, l + r, c) }
          else if (m === rr) { this.add(res, rr + r, 0, 1, 0, rr + r, c) }
          else if (m === t) { this.add(res, 0, -(t + r), 0, -1, t + r, c) }
          else { this.add(res, 0, b + r, 0, 1, b + r, c) }
        } else {
          const d = Math.sqrt(d2)
          const pen = r - d
          this.add(res, (dx / d) * pen, (dz / d) * pen, dx / d, dz / d, pen, c)
        }
      } else {
        const dx = x - c.x
        const dz = z - c.z
        const rr = r + c.r
        const d2 = dx * dx + dz * dz
        if (d2 >= rr * rr) continue
        const d = Math.sqrt(d2) || 0.0001
        const pen = rr - d
        this.add(res, (dx / d) * pen, (dz / d) * pen, dx / d, dz / d, pen, c)
      }
    }
    return res
  }

  private add(res: Push, px: number, pz: number, nx: number, nz: number, depth: number, c: Col): void {
    res.hit = true
    if (Math.abs(px) > Math.abs(res.x)) res.x = px
    if (Math.abs(pz) > Math.abs(res.z)) res.z = pz
    if (depth > res.depth) {
      res.depth = depth
      res.nx = nx
      res.nz = nz
      res.col = c
    }
  }

  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number): { t: number; col: Col } | null {
    let best: { t: number; col: Col } | null = null
    const steps = Math.ceil(maxT / 12)
    const seen = new Set<Col>()
    const buf: Col[] = []
    for (let i = 0; i <= steps; i++) {
      const t = Math.min(maxT, i * 12)
      const px = ox + dx * t
      const pz = oz + dz * t
      this.query(px - 14, px + 14, pz - 14, pz + 14, buf)
      for (const c of buf) {
        if (seen.has(c)) continue
        seen.add(c)
        const hit = c.kind === 0 ? rayRect(c, ox, oy, oz, dx, dy, dz, maxT) : rayCirc(c, ox, oy, oz, dx, dy, dz, maxT)
        if (hit !== null && (!best || hit < best.t)) best = { t: hit, col: c }
      }
    }
    return best
  }

  segmentBlocked(x0: number, z0: number, x1: number, z1: number, y = 1.2): boolean {
    const dx = x1 - x0
    const dz = z1 - z0
    const len = Math.hypot(dx, dz)
    if (len < 0.01) return false
    const hit = this.raycast(x0, y, z0, dx / len, 0, dz / len, len)
    return hit !== null
  }
}

function rayRect(c: RectCol, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number): number | null {
  let t0 = 0
  let t1 = maxT
  const lo = [c.minX, 0, c.minZ]
  const hi = [c.maxX, c.h, c.maxZ]
  const o = [ox, oy, oz]
  const d = [dx, dy, dz]
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (o[i] < lo[i] || o[i] > hi[i]) return null
    } else {
      let a = (lo[i] - o[i]) / d[i]
      let b = (hi[i] - o[i]) / d[i]
      if (a > b) [a, b] = [b, a]
      t0 = Math.max(t0, a)
      t1 = Math.min(t1, b)
      if (t0 > t1) return null
    }
  }
  return t0
}

function rayCirc(c: CircCol, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number): number | null {
  const fx = ox - c.x
  const fz = oz - c.z
  const a = dx * dx + dz * dz
  if (a < 1e-9) return null
  const b = 2 * (fx * dx + fz * dz)
  const cc = fx * fx + fz * fz - c.r * c.r
  const disc = b * b - 4 * a * cc
  if (disc < 0) return null
  const s = Math.sqrt(disc)
  let t = (-b - s) / (2 * a)
  if (t < 0) t = (-b + s) / (2 * a)
  if (t < 0 || t > maxT) return null
  const y = oy + dy * t
  if (y < 0 || y > c.h) return null
  return t
}
