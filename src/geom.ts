import * as THREE from 'three'

export type V3 = [number, number, number]

export function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export class Batch {
  pos: number[] = []
  nor: number[] = []
  uv: number[] = []
  col: number[] = []
  idx: number[] = []

  quad(p0: V3, p1: V3, p2: V3, p3: V3, n: V3, uvs: [number, number][], color: number): void {
    const base = this.pos.length / 3
    const c = new THREE.Color(color)
    const pts = [p0, p1, p2, p3]
    for (let i = 0; i < 4; i++) {
      this.pos.push(pts[i][0], pts[i][1], pts[i][2])
      this.nor.push(n[0], n[1], n[2])
      this.uv.push(uvs[i][0], uvs[i][1])
      this.col.push(c.r, c.g, c.b)
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }

  tri(p0: V3, p1: V3, p2: V3, n: V3, uvs: [number, number][], color: number): void {
    const base = this.pos.length / 3
    const c = new THREE.Color(color)
    const pts = [p0, p1, p2]
    for (let i = 0; i < 3; i++) {
      this.pos.push(pts[i][0], pts[i][1], pts[i][2])
      this.nor.push(n[0], n[1], n[2])
      this.uv.push(uvs[i][0], uvs[i][1])
      this.col.push(c.r, c.g, c.b)
    }
    this.idx.push(base, base + 1, base + 2)
  }

  walls(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: number, tileW: number, tileH: number, vOff = 0): void {
    const w = x1 - x0
    const d = z1 - z0
    const h = y1 - y0
    const vv = h / tileH
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], [[0, vOff], [w / tileW, vOff], [w / tileW, vOff + vv], [0, vOff + vv]], color)
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], [[0, vOff], [w / tileW, vOff], [w / tileW, vOff + vv], [0, vOff + vv]], color)
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], [[0, vOff], [d / tileW, vOff], [d / tileW, vOff + vv], [0, vOff + vv]], color)
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], [[0, vOff], [d / tileW, vOff], [d / tileW, vOff + vv], [0, vOff + vv]], color)
  }

  top(x0: number, z0: number, x1: number, z1: number, y: number, color: number, tile: number): void {
    this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], [[x0 / tile, -z1 / tile], [x1 / tile, -z1 / tile], [x1 / tile, -z0 / tile], [x0 / tile, -z0 / tile]], color)
  }

  box(cx: number, cy: number, cz: number, w: number, h: number, d: number, color: number, tile = 4): void {
    const x0 = cx - w / 2
    const x1 = cx + w / 2
    const z0 = cz - d / 2
    const z1 = cz + d / 2
    const y0 = cy - h / 2
    const y1 = cy + h / 2
    this.walls(x0, y0, z0, x1, y1, z1, color, tile, tile)
    this.top(x0, z0, x1, z1, y1, color, tile)
  }

  frontFace(cx: number, cy: number, cz: number, w: number, h: number, color: number, dir: 'N' | 'S' | 'E' | 'W', uvRect: [number, number, number, number] = [0, 0, 1, 1]): void {
    const [u0, v0, u1, v1] = uvRect
    const hw = w / 2
    const hh = h / 2
    const uvs: [number, number][] = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]
    if (dir === 'S') this.quad([cx - hw, cy - hh, cz], [cx + hw, cy - hh, cz], [cx + hw, cy + hh, cz], [cx - hw, cy + hh, cz], [0, 0, 1], uvs, color)
    else if (dir === 'N') this.quad([cx + hw, cy - hh, cz], [cx - hw, cy - hh, cz], [cx - hw, cy + hh, cz], [cx + hw, cy + hh, cz], [0, 0, -1], uvs, color)
    else if (dir === 'E') this.quad([cx, cy - hh, cz + hw], [cx, cy - hh, cz - hw], [cx, cy + hh, cz - hw], [cx, cy + hh, cz + hw], [1, 0, 0], uvs, color)
    else this.quad([cx, cy - hh, cz - hw], [cx, cy - hh, cz + hw], [cx, cy + hh, cz + hw], [cx, cy + hh, cz - hw], [-1, 0, 0], uvs, color)
  }

  gable(x0: number, z0: number, x1: number, z1: number, y: number, rise: number, roofColor: number, wallColor: number, tile: number, ridgeAlongX: boolean, wallBatch: Batch = this): void {
    const mx = (x0 + x1) / 2
    const mz = (z0 + z1) / 2
    const yr = y + rise
    const slope = (a: number, b: number): number => Math.hypot(a, b)
    if (ridgeAlongX) {
      const nS: V3 = normalize([0, (z1 - z0) / 2, rise])
      const nN: V3 = normalize([0, (z1 - z0) / 2, -rise])
      const sl = slope((z1 - z0) / 2, rise) / tile
      const wl = (x1 - x0) / tile
      this.quad([x0, y, z1], [x1, y, z1], [x1, yr, mz], [x0, yr, mz], nS, [[0, 0], [wl, 0], [wl, sl], [0, sl]], roofColor)
      this.quad([x1, y, z0], [x0, y, z0], [x0, yr, mz], [x1, yr, mz], nN, [[0, 0], [wl, 0], [wl, sl], [0, sl]], roofColor)
      const gu = (z1 - z0) / tile
      wallBatch.tri([x0, y, z0], [x0, y, z1], [x0, yr, mz], [-1, 0, 0], [[0, 0], [gu, 0], [gu / 2, rise / tile]], wallColor)
      wallBatch.tri([x1, y, z1], [x1, y, z0], [x1, yr, mz], [1, 0, 0], [[0, 0], [gu, 0], [gu / 2, rise / tile]], wallColor)
    } else {
      const sl = slope((x1 - x0) / 2, rise) / tile
      const wl = (z1 - z0) / tile
      this.quad([x1, y, z1], [x1, y, z0], [mx, yr, z0], [mx, yr, z1], normalize([rise, (x1 - x0) / 2, 0]), [[0, 0], [wl, 0], [wl, sl], [0, sl]], roofColor)
      this.quad([x0, y, z0], [x0, y, z1], [mx, yr, z1], [mx, yr, z0], normalize([-rise, (x1 - x0) / 2, 0]), [[0, 0], [wl, 0], [wl, sl], [0, sl]], roofColor)
      const gu = (x1 - x0) / tile
      wallBatch.tri([x0, y, z1], [x1, y, z1], [mx, yr, z1], [0, 0, 1], [[0, 0], [gu, 0], [gu / 2, rise / tile]], wallColor)
      wallBatch.tri([x1, y, z0], [x0, y, z0], [mx, yr, z0], [0, 0, -1], [[0, 0], [gu, 0], [gu / 2, rise / tile]], wallColor)
    }
  }

  build(material: THREE.Material, shadow = true): THREE.Mesh | null {
    if (!this.pos.length) return null
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    g.setIndex(this.pos.length / 3 > 65000 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1))
    g.computeBoundingSphere()
    g.computeBoundingBox()
    const m = new THREE.Mesh(g, material)
    m.castShadow = shadow
    m.receiveShadow = true
    return m
  }
}

export function normalize(v: number[]): V3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1
  return [v[0] / l, v[1] / l, v[2] / l]
}

const labelCache = new Map<string, THREE.CanvasTexture>()

export function labelTexture(text: string, fg = '#fff3d0', bg = 'rgba(18,28,40,0.88)', w = 512, h = 128): THREE.CanvasTexture {
  const key = `${text}|${fg}|${bg}|${w}|${h}`
  const cached = labelCache.get(key)
  if (cached) return cached
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  g.fillStyle = bg
  g.fillRect(0, 0, w, h)
  g.strokeStyle = '#f0a855'
  g.lineWidth = 6
  g.strokeRect(4, 4, w - 8, h - 8)
  g.fillStyle = fg
  g.font = `bold ${Math.floor(h * 0.5)}px system-ui, Arial, sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, w / 2, h / 2 + 3, w - 24)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  labelCache.set(key, t)
  return t
}

export function makeSign(text: string, w: number, h: number, fg?: string, bg?: string): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({ map: labelTexture(text, fg, bg), toneMapped: false })
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat)
}
