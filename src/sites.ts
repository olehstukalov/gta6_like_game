import { parkTanks } from './tanks'
import * as THREE from 'three'
import { labelTexture, makeSign } from './geom'
import { BLOCK_HALF, CURB, DistrictId, Door, Rect4, Site, WorldCtx } from './world'
import { SiteKind } from './data'

type Facing = 'N' | 'S' | 'E' | 'W'

const THETA: Record<Facing, number> = { S: 0, E: Math.PI / 2, N: Math.PI, W: -Math.PI / 2 }
export const FACING_YAW: Record<Facing, number> = { N: 0, S: Math.PI, E: -Math.PI / 2, W: Math.PI / 2 }

export const MARKER_COLORS: Record<SiteKind, number> = {
  garage: 0xffb347,
  school: 0x7bc96f,
  coffee: 0xd99a64,
  shop: 0x6fb6ff,
  butcher: 0xff6b6b,
  dealer: 0xb48cff,
  military: 0xa9b86b,
}

interface ShellOpts {
  id: string
  name: string
  kind: SiteKind
  district: DistrictId
  x: number
  z: number
  w: number
  d: number
  facing: Facing
  h?: number
  wall: number
  trim?: number
  roof?: number
  doorW?: number
  interior: 'coffee' | 'shop' | 'military' | 'garage' | 'showroom' | 'lobby' | 'butcher'
  markerR?: number
  noSite?: boolean
  sign?: string
  attach?: Site
  closable?: boolean
  dealer?: 'sol' | 'norte'
  note?: string
}

interface ShellOut {
  site: Site | null
  rect: Rect4
  rot: (lx: number, lz: number) => [number, number]
  doors: Door[]
}

function makeMarker(kind: SiteKind, name: string): THREE.Group {
  const g = new THREE.Group()
  const color = MARKER_COLORS[kind]
  const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false })
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.09, 8, 40), ringMat)
  ring.rotation.x = Math.PI / 2
  ring.position.y = 0.25
  ring.name = 'ring'
  g.add(ring)
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.7, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }))
  disc.rotation.x = -Math.PI / 2
  disc.position.y = 0.2
  g.add(disc)
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 7, 20, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }))
  beam.position.y = 3.6
  g.add(beam)
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.45), new THREE.MeshBasicMaterial({ color }))
  gem.position.y = 2.1
  gem.name = 'gem'
  g.add(gem)
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(name, '#fff3d0', 'rgba(18,28,40,0.8)', 512, 96), depthWrite: false, transparent: true, toneMapped: false }))
  spr.scale.set(6.4, 1.2, 1)
  spr.position.y = 3.4
  spr.name = 'label'
  g.add(spr)
  return g
}

function shell(ctx: WorldCtx, o: ShellOpts): ShellOut {
  const th = THETA[o.facing]
  const c = Math.cos(th)
  const s = Math.sin(th)
  const rot = (lx: number, lz: number): [number, number] => [o.x + lx * c + lz * s, o.z - lx * s + lz * c]
  const swap = o.facing === 'E' || o.facing === 'W'
  const h = o.h ?? 4.2
  const t = 0.4
  const doorW = o.doorW ?? 3.2
  const doorH = Math.min(3.1, h - 0.8)
  const plain = ctx.plain
  const B = (lcx: number, lcy: number, lcz: number, w: number, hh: number, d: number, color: number, collide = true, colH = hh + lcy - hh / 2): void => {
    const [wx, wz] = rot(lcx, lcz)
    const W = swap ? d : w
    const D = swap ? w : d
    plain.box(wx, lcy, wz, W, hh, D, color)
    if (collide) ctx.grid.addBox(wx, wz, W, D, colH)
  }
  const w = o.w
  const d = o.d
  const y0 = CURB
  const wallColor = o.wall
  const trim = o.trim ?? 0xe9dcc4
  B(0, y0 + h / 2, -d / 2 + t / 2, w, h, t, wallColor)
  B(-w / 2 + t / 2, y0 + h / 2, 0, t, h, d, wallColor)
  B(w / 2 - t / 2, y0 + h / 2, 0, t, h, d, wallColor)
  const pw = (w - doorW) / 2
  B(-(doorW / 2 + pw / 2), y0 + h / 2, d / 2 - t / 2, pw, h, t, wallColor)
  B(doorW / 2 + pw / 2, y0 + h / 2, d / 2 - t / 2, pw, h, t, wallColor)
  B(0, y0 + doorH + (h - doorH) / 2, d / 2 - t / 2, doorW + 0.4, h - doorH, t, trim, false)
  B(0, y0 + h + 0.2, 0, w + 0.8, 0.4, d + 0.8, 0x6e665e, false)
  const [rx0, rz0] = rot(-w / 2, -d / 2)
  const [rx1, rz1] = rot(w / 2, d / 2)
  const rect: Rect4 = [Math.min(rx0, rx1), Math.min(rz0, rz1), Math.max(rx0, rx1), Math.max(rz0, rz1)]
  ctx.roof.top(rect[0] - 0.4, rect[1] - 0.4, rect[2] + 0.4, rect[3] + 0.4, y0 + h + 0.42, 0xffffff, 6)

  const [fx, fz] = rot(0, d / 2 + 0.02)
  void fx
  void fz
  const winY = y0 + 1.7
  const winW = Math.max(1, pw - 1.2)
  for (const side of [-1, 1]) {
    const [wx, wz] = rot(side * (doorW / 2 + pw / 2), d / 2 + 0.03)
    ctx.glass.frontFace(wx, winY, wz, winW, 2.1, 0xe8f2f4, o.facing, [0, 0.5, 0.5, 0.78])
  }

  const floorColors: Record<string, number> = { coffee: 0xc9a77a, shop: 0xb9b2a2, military: 0x77786c, garage: 0x3a3d42, showroom: 0xcfd2d4, lobby: 0xcdbf9f, butcher: 0xd9d6cf }
  const [fcx, fcz] = rot(0, 0)
  plain.box(fcx, y0 + 0.02, fcz, swap ? d - 0.8 : w - 0.8, 0.04, swap ? w - 0.8 : d - 0.8, floorColors[o.interior] ?? 0x999999)

  const I = (lx: number, lz: number, ww: number, hh: number, dd: number, color: number, collide = true): void => B(lx, y0 + hh / 2, lz, ww, hh, dd, color, collide)
  switch (o.interior) {
    case 'coffee':
      I(0, -d / 2 + 1.7, Math.min(w - 3, 5.5), 1.05, 0.9, 0x5b3d28)
      I(-1.2, -d / 2 + 1.7, 0.7, 0.5, 0.5, 0x2b2b2e, false)
      {
        const [mx, mz] = rot(-1.2, -d / 2 + 1.7)
        plain.box(mx, y0 + 1.35, mz, 0.7, 0.5, 0.5, 0xb8bcc2)
      }
      I(-w / 2 + 1.5, 0.5, 1.1, 0.75, 1.1, 0x7c5a3c)
      I(w / 2 - 1.5, 0.5, 1.1, 0.75, 1.1, 0x7c5a3c)
      break
    case 'shop':
      for (let i = -1; i <= 1; i++) I(i * 3.2, -0.5, 0.7, 1.9, 4.2, 0x8a7a64)
      I(w / 2 - 2.2, d / 2 - 2.2, 2.6, 1.05, 0.8, 0x5b3d28)
      break
    case 'military':
      I(0, -d / 2 + 1.6, 6.5, 1.05, 0.9, 0x40463a)
      for (const sx of [-1, 1]) I(sx * (w / 2 - 0.9), -0.5, 0.5, 2.1, d - 4, 0x30352c, false)
      I(-w / 2 + 2.5, d / 2 - 2.2, 2.6, 1.0, 0.9, 0x40463a)
      break
    case 'garage': {
      const [bx, bz] = rot(0, -1.2)
      const tt = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 0.12, 40), new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.4, metalness: 0.5, emissive: 0xff9a2e, emissiveIntensity: 0.12 }))
      tt.position.set(bx, y0 + 0.08, bz)
      tt.receiveShadow = true
      ctx.extras.push(tt)
      I(-w / 2 + 1.4, -d / 2 + 2.2, 2.2, 1.2, 1.0, 0x8f1f1f)
      I(w / 2 - 1.4, -d / 2 + 2.2, 2.2, 1.2, 1.0, 0x8f1f1f)
      for (let i = 0; i < 3; i++) I(w / 2 - 1.2, d / 2 - 3 - i * 0.5, 1.0, 0.35 + i * 0.35, 1.0, 0x16171a, false)
      const [sx, sz] = rot(0, -d / 2 + 0.25)
      const sign = makeSign('LUKE\u2019S GARAGE  \u00b7  HELLRIDE', 9, 1.1)
      sign.position.set(sx, y0 + 4, sz)
      sign.rotation.y = th
      ctx.extras.push(sign)
      break
    }
    case 'showroom':
      I(0, -d / 2 + 1.8, 5, 1.0, 1.0, 0x30343a)
      for (const sx of [-1, 1]) I(sx * (w / 2 - 3), 0.5, 3.2, 0.25, 3.2, 0xbcc0c4, false)
      break
    case 'lobby':
      I(0, -d / 2 + 2, 5, 1.0, 0.9, 0x6a5538)
      for (const sx of [-1, 1]) I(sx * (w / 2 - 3), 1, 3, 0.7, 1.0, 0x56606e)
      break
    case 'butcher':
      I(0, -d / 2 + 1.3, w - 2, 1.05, 0.8, 0xe3e0d8)
      for (let i = -1; i <= 1; i++) I(i * 1.6, -d / 2 + 0.55, 0.15, 2.0, 0.15, 0x888c92, false)
      break
  }

  const signText = o.sign ?? o.name
  const [sx, sz] = rot(0, d / 2 + 0.28)
  const sign = makeSign(signText, Math.min(w - 1, 7.5), 0.9)
  sign.position.set(sx, y0 + h - 0.55, sz)
  sign.rotation.y = th
  ctx.extras.push(sign)

  const doors: Door[] = []
  if (o.closable !== false && o.kind !== 'garage') {
    const [dx, dz] = rot(0, d / 2 - t / 2)
    const dm = new THREE.Mesh(
      new THREE.BoxGeometry(swap ? t : doorW, doorH, swap ? doorW : t),
      new THREE.MeshStandardMaterial({ color: 0x4a4f57, roughness: 0.6, metalness: 0.4 }),
    )
    dm.position.set(dx, y0 + doorH / 2, dz)
    dm.castShadow = true
    dm.visible = false
    ctx.extras.push(dm)
    const col = ctx.grid.addBox(dx, dz, swap ? t : doorW, swap ? doorW : t, doorH, false)
    doors.push({ col, mesh: dm })
  }
  if (o.kind === 'garage') {
    const sh = 0.6
    const [dx, dz] = rot(0, d / 2 - t / 2)
    const rail = new THREE.Mesh(new THREE.BoxGeometry(swap ? 0.2 : doorW + 0.4, 0.3, swap ? doorW + 0.4 : 0.2), new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: 0xffa030, emissiveIntensity: 0.4 }))
    rail.position.set(dx, y0 + doorH + sh / 2, dz)
    ctx.extras.push(rail)
  }

  let site: Site | null = null
  if (!o.noSite) {
    const [mx, mz] = rot(0, d / 2 + 2.4)
    site = { id: o.id, kind: o.kind, name: o.name, x: mx, z: mz, r: o.markerR ?? 3.8, district: o.district, doors, marker: null, dealer: o.dealer, note: o.note }
    const marker = makeMarker(o.kind, o.name)
    marker.position.set(mx, CURB, mz)
    ctx.markers.add(marker)
    site.marker = marker
    ctx.sites.push(site)
  } else if (o.attach) {
    o.attach.doors.push(...doors)
  }
  return { site, rect, rot, doors }
}

function lot(ctx: WorldCtx, x0: number, z0: number, x1: number, z1: number, color: number, y = CURB + 0.03): void {
  ctx.plain.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], color)
}

function fence(ctx: WorldCtx, x0: number, z0: number, x1: number, z1: number, h: number, color: number, collide = true): void {
  const len = Math.hypot(x1 - x0, z1 - z0)
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0)
  const w = alongX ? len : 0.16
  const d = alongX ? 0.16 : len
  ctx.plain.box(cx, CURB + h / 2, cz, w, h, d, color)
  if (collide) ctx.grid.addBox(cx, cz, w, d, h)
}

function fenceLine(ctx: WorldCtx, x0: number, z0: number, x1: number, z1: number, gaps: Array<[number, number]>, h: number, color: number): void {
  const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0)
  const a0 = alongX ? Math.min(x0, x1) : Math.min(z0, z1)
  const a1 = alongX ? Math.max(x0, x1) : Math.max(z0, z1)
  let cur = a0
  const sorted = [...gaps].sort((p, q) => p[0] - q[0])
  const emit = (p: number, q: number): void => {
    if (q - p < 0.5) return
    if (alongX) fence(ctx, p, z0, q, z0, h, color)
    else fence(ctx, x0, p, x0, q, h, color)
  }
  for (const [g0, g1] of sorted) {
    emit(cur, g0)
    cur = g1
  }
  emit(cur, a1)
}

function tree(ctx: WorldCtx, x: number, z: number, s = 1): void {
  ctx.plain.box(x, CURB + 1.1 * s, z, 0.35 * s, 2.2 * s, 0.35 * s, 0x6b4a30)
  ctx.plain.box(x, CURB + 3.2 * s, z, 2.6 * s, 2.4 * s, 2.6 * s, 0x4f7a3c)
  ctx.plain.box(x, CURB + 4.6 * s, z, 1.6 * s, 1.2 * s, 1.6 * s, 0x5d8a45)
  ctx.grid.addCircle(x, z, 0.5 * s, 5)
}

function buildSchool(ctx: WorldCtx, i: number, j: number, id: string, name: string, occupied: Record<string, Rect4[]>): void {
  const b = ctx.blocks[i][j]
  const { cx, cz } = b
  occupied[`${i},${j}`] = [[cx - 45, cz - 45, cx + 45, cz + 45]]
  const x0 = cx - BLOCK_HALF
  const x1 = cx + BLOCK_HALF
  const z0 = cz - BLOCK_HALF
  const z1 = cz + BLOCK_HALF
  ctx.grass.top(x0 + 0.4, z0 + 0.4, x1 - 0.4, z1 - 0.4, CURB + 0.02, 0xffffff, 12)
  ctx.walk.top(cx - 3, cz - 24, cx + 3, z1 - 0.5, CURB + 0.04, 0xffffff, 5)
  ctx.walk.top(x0 + 0.5, cz - 6, cx + 40, cz - 2, CURB + 0.04, 0xffffff, 5)
  const lobby = shell(ctx, { id: `${id}_lobby`, name: `${name} lobby`, kind: 'school', district: 'civic', x: cx - 6, z: cz - 33, w: 38, d: 14, facing: 'S', h: 7.2, wall: 0xd9c2a2, doorW: 4, interior: 'lobby', noSite: true, sign: name })
  const cafe = shell(ctx, { id, name, kind: 'school', district: 'civic', x: cx + 28, z: cz - 34, w: 16, d: 12, facing: 'S', h: 4.6, wall: 0xe0b98a, interior: 'coffee', markerR: 4.2, sign: 'CAFETERIA', note: 'cafeteria' })
  cafe.site!.doors.push(...lobby.doors)
  lot(ctx, x0 + 2, cz + 6, cx - 8, z1 - 3, 0x4a4d54)
  for (let k = 0; k < 6; k++) ctx.plain.box(x0 + 5 + k * 5, CURB + 0.06, cz + 22, 0.12, 0.04, 9, 0xe6e6e6)
  lot(ctx, cx + 4, cz + 6, x1 - 3, z1 - 3, 0x5f8f4a, CURB + 0.045)
  const fx0 = cx + 6
  const fx1 = x1 - 5
  const fz0 = cz + 9
  const fz1 = z1 - 6
  for (const [a, bb, c, dd] of [[fx0, fz0, fx1, fz0], [fx0, fz1, fx1, fz1], [fx0, fz0, fx0, fz1], [fx1, fz0, fx1, fz1], [(fx0 + fx1) / 2, fz0, (fx0 + fx1) / 2, fz1]]) {
    const ax = Math.abs(c - a) > Math.abs(dd - bb)
    ctx.plain.box((a + c) / 2, CURB + 0.07, (bb + dd) / 2, ax ? c - a : 0.18, 0.04, ax ? 0.18 : dd - bb, 0xf2f2ea)
  }
  for (const gx of [fx0 + 0.5, fx1 - 0.5]) {
    ctx.plain.box(gx, CURB + 1.2, (fz0 + fz1) / 2 - 1.8, 0.12, 2.4, 0.12, 0xf2f2ea)
    ctx.plain.box(gx, CURB + 1.2, (fz0 + fz1) / 2 + 1.8, 0.12, 2.4, 0.12, 0xf2f2ea)
    ctx.plain.box(gx, CURB + 2.4, (fz0 + fz1) / 2, 0.12, 0.12, 3.7, 0xf2f2ea)
  }
  const f = 1.3
  fenceLine(ctx, x0 + 0.8, z0 + 0.8, x1 - 0.8, z0 + 0.8, [[cx - 8, cx + 8]], f, 0x55664d)
  fenceLine(ctx, x0 + 0.8, z1 - 0.8, x1 - 0.8, z1 - 0.8, [[cx - 10, cx + 10], [x0 + 10, x0 + 26]], f, 0x55664d)
  fenceLine(ctx, x0 + 0.8, z0 + 0.8, x0 + 0.8, z1 - 0.8, [[cz - 6, cz + 20]], f, 0x55664d)
  fenceLine(ctx, x1 - 0.8, z0 + 0.8, x1 - 0.8, z1 - 0.8, [[cz - 20, cz + 6]], f, 0x55664d)
  for (const [tx, tz] of [[x0 + 6, z0 + 8], [x1 - 6, cz - 10], [x0 + 8, cz + 2], [cx + 10, cz - 6], [cx - 14, cz - 10]] as Array<[number, number]>) tree(ctx, tx, tz, 1)
  const gate = makeSign(name, 7, 0.9)
  gate.position.set(cx, CURB + 3.2, z1 - 1.2)
  gate.rotation.y = 0
  ctx.extras.push(gate)
  ctx.plain.box(cx - 3.6, CURB + 1.6, z1 - 1.2, 0.4, 3.2, 0.4, 0x6b6f75)
  ctx.plain.box(cx + 3.6, CURB + 1.6, z1 - 1.2, 0.4, 3.2, 0.4, 0x6b6f75)
}

function buildDealer(ctx: WorldCtx, i: number, j: number, id: string, name: string, dealer: 'sol' | 'norte', occupied: Record<string, Rect4[]>): void {
  const b = ctx.blocks[i][j]
  const { cx, cz } = b
  occupied[`${i},${j}`] = [[cx - 45, cz - 45, cx + 45, cz + 45]]
  const x0 = cx - BLOCK_HALF
  const x1 = cx + BLOCK_HALF
  const z1 = cz + BLOCK_HALF
  lot(ctx, x0 + 1, cz - 25, x1 - 1, z1 - 1, 0x4d5058)
  const show = shell(ctx, { id, name, kind: 'dealer', district: 'motor', x: cx, z: cz - 33, w: 36, d: 14, facing: 'S', h: 5.2, wall: dealer === 'sol' ? 0xd7d9d3 : 0x2e3a46, trim: 0xffffff, doorW: 6, interior: 'showroom', markerR: 5, dealer })
  void show
  for (const dx of [-20, 20]) {
    ctx.plain.box(cx + dx, CURB + 0.12, cz - 12, 7, 0.2, 5, 0xbfc3c7)
  }
  ctx.displays.push({ dealer, slot: 0, x: cx - 20, z: cz - 12, yaw: 0.5 }, { dealer, slot: 1, x: cx + 20, z: cz - 12, yaw: -0.5 })
  for (let k = 0; k < 2; k++) {
    const px = cx + (k === 0 ? -15 : 15)
    ctx.plain.box(px, CURB + 0.06, cz + 30, 6.2, 0.04, 0.12, 0xf2f2f2)
    ctx.plain.box(px - 3.1, CURB + 0.06, cz + 30 + 2.5, 0.12, 0.04, 5.2, 0xf2f2f2)
    ctx.plain.box(px + 3.1, CURB + 0.06, cz + 30 + 2.5, 0.12, 0.04, 5.2, 0xf2f2f2)
  }
  const ids: Array<[string, number]> = dealer === 'sol' ? [['hatch', -15], ['sedan', 15]] : [['sport', -15], ['pickup', 15]]
  for (const [cid, off] of ids) ctx.parking[cid] = { x: cx + off, z: cz + 32, yaw: 0 }
  ctx.testSpawn[dealer] = { x: cx, z: cz + 10, yaw: Math.PI }
  for (const [tx, tz] of [[x0 + 5, z1 - 5], [x1 - 5, z1 - 5], [x0 + 5, cz - 20], [x1 - 5, cz - 20]] as Array<[number, number]>) tree(ctx, tx, tz, 0.9)
  const flag = (px: number): void => {
    ctx.plain.box(px, CURB + 5, cz - 21, 0.2, 10, 0.2, 0xd5d8dc)
    ctx.plain.box(px + 1.2, CURB + 9, cz - 21, 2.4, 1.2, 0.05, dealer === 'sol' ? 0xe6a23c : 0x3c8de6)
  }
  flag(cx - 26)
  flag(cx + 26)
}

function buildMilitary(ctx: WorldCtx, i: number, j: number, id: string, name: string, occupied: Record<string, Rect4[]>): void {
  const b = ctx.blocks[i][j]
  const { cx, cz } = b
  const sh = shell(ctx, { id, name, kind: 'military', district: 'arsenal', x: cx, z: cz - 34.5, w: 18, d: 11, facing: 'N', h: 4.6, wall: 0x7d8470, trim: 0xcdd0c0, interior: 'military', markerR: 4.2 })
  void sh
  const x0 = cx - 38
  const x1 = cx + 38
  const zA = cz - 28
  const zB = cz + 40
  lot(ctx, x0, zA, x1, zB, 0x5a5d5f)
  const f = 2.4
  fenceLine(ctx, x0, zA, cx - 9, zA, [], f, 0x7b8086)
  fenceLine(ctx, cx + 9, zA, x1, zA, [], f, 0x7b8086)
  fenceLine(ctx, x0, zA, x0, zB, [], f, 0x7b8086)
  fenceLine(ctx, x1, zA, x1, zB, [], f, 0x7b8086)
  fenceLine(ctx, x0, zB, x1, zB, [[cx - 7, cx + 7]], f, 0x7b8086)
  for (let k = 0; k < 4; k++) {
    ctx.plain.box(cx - 24 + (k % 2) * 3.2, CURB + 0.6, cz + 4 + Math.floor(k / 2) * 3.2, 3, 1.2, 3, 0x9c7b52)
    ctx.grid.addBox(cx - 24 + (k % 2) * 3.2, cz + 4 + Math.floor(k / 2) * 3.2, 3, 3, 1.2)
  }
  ctx.plain.box(cx + 22, CURB + 1.4, cz + 14, 12, 2.8, 2.7, 0x56605a)
  ctx.grid.addBox(cx + 22, cz + 14, 12, 2.7, 2.8)
  occupied[`${i},${j}`] = [[cx - 45, cz - 45, cx + 45, cz + 45]]
}

function buildBase(ctx: WorldCtx): void {
  const { cx, cz } = ctx.blocks[7][0]
  const olive = 0x58634c, steel = 0x343e40, sand = 0xb9ae8e, amber = 0xffbd36
  const box = (x:number, y:number, z:number, w:number, h:number, d:number, color:number) =>
    ctx.plain.box(cx+x, CURB+y+h/2, cz+z, w,h,d,color)
  const solid = (x:number,z:number,w:number,h:number,d:number,color:number) => {
    box(x,0,z,w,h,d,color)
    ctx.grid.addBox(cx+x,cz+z,w,d,h+CURB)
  }
  const sign = (label:string,x:number,y:number,z:number,width:number) => {
    const mesh = makeSign(label,width,1.35)
    mesh.position.set(cx+x,CURB+y,cz+z)
    ctx.extras.push(mesh)
  }
  ctx.road.top(cx-40,cz-40,cx+40,cz+40,CURB+.01,0xdddddd,8)
  for (const z of [-40,40]) {
    fenceLine(ctx,cx-40,cz+z,cx+40,cz+z,[[cx-6,cx+6]],2.6,olive)
    for (const side of [-1,1]) {
      if (z === 40) fence(ctx,cx+side*40,cz-40,cx+side*40,cz+40,2.6,olive)
      solid(side*6,z,.6,5.7,.6,steel)
      box(side*6,5.7,z,.64,.35,.64,amber)
      box(side*4.8,.025,z/2,.12,.02,40,amber)
      const x = side*36, t = z*.9
      solid(x,t,3.8,8,3.8,sand)
      box(x,8,t,6,.45,6,steel)
      box(x,8.45,t,5,1,5,olive)
      box(x,9.45,t,4.95,1.4,4.95,0x284552)
      box(x,10.85,t,6.2,.36,6.2,steel)
      box(x,11.21,t,.13,3,.13,steel)
    }
    box(0,4.3,z,12,1.45,.46,steel)
    sign('FORT LUCENA   /   07',0,5,z+.25,11)
    const reverse = makeSign('FORT LUCENA   /   07',11,1.35)
    reverse.rotation.y = Math.PI
    reverse.position.set(cx,CURB+5,cz+z-.25)
    ctx.extras.push(reverse)
  }
  for (let z=-38; z<=38; z+=5) box(0,.026,z,.15,.02,2,0xffffff)
  // Two open hangars with a clear apron facing the south gate.
  for (const side of [-1,1]) {
    const x = side*22
    for (const dx of [-12,12]) solid(x+dx,-21,.6,9,23,olive)
    solid(x,-32.5,24,9,.6,olive)
    box(x,9,-21,25,.45,24,steel)
    for (let dx=-12; dx<=12; dx+=2) box(x+dx,9.45,-21,.14,.12,24,sand)
    box(x,6.8,-9.5,24,2.2,.65,olive)
    sign(side<0?'HANGAR   01':'HANGAR   02',x,7.9,-9.14,10)
    for (const dx of [-10,10]) {
      solid(x+dx,-9.5,4,7,.6,sand)
      for (let y=0;y<6;y++) box(x+dx,y,-9.15,3.9,.26,.12,amber)
    }
  }
  solid(-24,17,23,6,12,sand)
  box(-24,6,17,24,.6,13,olive)
  for (let x=-33;x<=-15;x+=3) box(x,2,23.05,2,1.6,.15,steel)
  sign('OPERATIONS',-24,4.9,23.1,10)
  solid(-10,33,5,3.5,5,olive)
  box(-10,1.55,33,5.05,1.3,5.05,0x294654)
  box(-10,3.5,33,6,.25,6,steel)
  for (const [x,z,c] of [[-25,30,olive],[-25,34,0x975139],[26,-26,sand]]) {
    solid(x,z,11,3,3,c)
    for (let i=-5;i<=5;i++) box(x+i,.1,z,.16,2.8,3.12,c)
  }
  parkTanks(ctx, cx, CURB + .01, cz)
  const pad = new THREE.Mesh(new THREE.RingGeometry(10.5,11,48),new THREE.MeshBasicMaterial({color:0xffffff}))
  pad.rotation.x = -Math.PI/2
  pad.position.set(cx+22,CURB+.045,cz+15)
  ctx.extras.push(pad)
  for (const x of [19,25]) box(x,.025,15,1.4,.03,10,0xffffff)
  box(22,.025,15,6,.03,1.5,0xffffff)
}

export function placeSites(ctx: WorldCtx): { occupied: Record<string, Rect4[]>; skip: Set<string> } {
  const occupied: Record<string, Rect4[]> = {}
  const skip = new Set<string>()
  const blk = (i: number, j: number) => ctx.blocks[i][j]
  const mark = (i: number, j: number, r: Rect4): void => {
    const key = `${i},${j}`
    ;(occupied[key] ??= []).push([r[0] - 3, r[1] - 3, r[2] + 3, r[3] + 3])
  }

  {
    const b = blk(2, 4)
    const g = shell(ctx, { id: 'garage', name: "Luke's Garage", kind: 'garage', district: 'old_port', x: b.cx, z: b.cz - 30, w: 26, d: 20, facing: 'N', h: 5.6, wall: 0x6e7176, trim: 0xffb347, doorW: 8, interior: 'garage', markerR: 6.5, sign: "LUKE'S GARAGE" })
    mark(2, 4, g.rect)
    const [bx, bz] = g.rot(0, -1.2)
    ctx.garage = { bay: { x: bx, z: bz, yaw: FACING_YAW.N }, door: { x: g.site!.x, z: g.site!.z }, start: { x: g.rot(5, 3)[0], z: g.rot(5, 3)[1], yaw: 0 }, rect: g.rect }
  }

  const coffee = (i: number, j: number, id: string, name: string, district: DistrictId, facing: Facing, off: number): void => {
    const b = blk(i, j)
    const w = 12
    const d = 9
    let x = b.cx
    let z = b.cz
    if (facing === 'S') { z = b.cz + 40 - d / 2; x += off }
    else if (facing === 'N') { z = b.cz - 40 + d / 2; x += off }
    else if (facing === 'E') { x = b.cx + 40 - d / 2; z += off }
    else { x = b.cx - 40 + d / 2; z += off }
    const s = shell(ctx, { id, name, kind: 'coffee', district, x, z, w, d, facing, wall: 0xc98b5a, trim: 0xf2e2c4, interior: 'coffee' })
    mark(i, j, s.rect)
  }
  coffee(1, 3, 'coffee_port', 'Port Cup', 'old_port', 'S', 0)
  coffee(1, 1, 'coffee_hill', 'Hill Brew', 'civic', 'S', 0)
  coffee(3, 1, 'coffee_mercado', 'Mercado Bar', 'mercado', 'E', 0)
  coffee(7, 2, 'coffee_motor', 'Motor Row Espresso', 'motor', 'N', 0)
  coffee(7, 1, 'coffee_arsenal', 'Arsenal Kiosk', 'arsenal', 'N', 0)

  const shop = (i: number, j: number, id: string, name: string, district: DistrictId, facing: Facing): void => {
    const b = blk(i, j)
    const w = 14
    const d = 10
    let x = b.cx
    let z = b.cz
    if (facing === 'S') z = b.cz + 40 - d / 2
    else if (facing === 'N') z = b.cz - 40 + d / 2
    else if (facing === 'E') x = b.cx + 40 - d / 2
    else x = b.cx - 40 + d / 2
    const s = shell(ctx, { id, name, kind: 'shop', district, x, z, w, d, facing, wall: 0x5f8fa8, trim: 0xf2e2c4, interior: 'shop' })
    mark(i, j, s.rect)
  }
  shop(3, 3, 'shop_port', 'Port General', 'old_port', 'S')
  shop(4, 1, 'shop_mercado', 'Mercado General', 'mercado', 'W')

  buildSchool(ctx, 0, 0, 'school_primary', 'Civic Hill Primary', occupied)
  buildSchool(ctx, 2, 1, 'school_high', 'Costa Lucena High', occupied)
  buildSchool(ctx, 0, 2, 'school_tech', 'Harbour Technical College', occupied)
  for (const k of ['0,0', '2,1', '0,2']) skip.add(k)

  buildDealer(ctx, 6, 2, 'dealer_sol', 'Sol Motors', 'sol', occupied)
  buildDealer(ctx, 8, 3, 'dealer_norte', 'Norte Performance', 'norte', occupied)
  skip.add('6,2')
  skip.add('8,3')

  buildMilitary(ctx, 6, 0, 'mil_surplus', 'Arsenal Surplus', occupied)
  buildMilitary(ctx, 8, 0, 'mil_highway', 'Highway Arms', occupied)
  buildBase(ctx)
  skip.add('7,0')
  skip.add('6,0')
  skip.add('8,0')

  const vg = shell(ctx, { id: 'shop_verde', name: 'Verde General', kind: 'shop', district: 'verde', x: 75, z: -210, w: 14, d: 10, facing: 'W', wall: 0x8a6a45, trim: 0xe6d3b0, interior: 'shop', markerR: 3.8 })
  void vg
  const bu = shell(ctx, { id: 'butcher', name: 'Verde Butcher', kind: 'butcher', district: 'verde', x: 75, z: -200, w: 9, d: 6, facing: 'S', wall: 0xb55a4a, trim: 0xf3e8d8, interior: 'butcher', markerR: 5.5, sign: 'BUTCHER' })
  void bu
  ctx.plain.box(75, CURB + 0.03, -197, 18, 0.06, 12, 0x9b9486)

  ctx.testRoad = { x: 168, z: 283.2, yaw: -Math.PI / 2 }
  return { occupied, skip }
}
