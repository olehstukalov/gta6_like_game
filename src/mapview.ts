import type { Game } from './game'
import { SiteKind, ZONES } from './data'
import { DISTRICT_NAMES, DistrictId, HIGHWAY_HALF, HIGHWAY_Z, PLAZA_X, ROAD_HALF, VERDE_X, X_LINES, Z_LINES, blockDistrict } from './world'
import { MARKER_COLORS } from './sites'

const DISTRICT_FILL: Record<DistrictId, string> = {
  old_port: '#c9b79a',
  civic: '#b8c79a',
  mercado: '#d6b98f',
  motor: '#9fb7c4',
  arsenal: '#b0b0a2',
  verde: '#496a3c',
  highway: '#6d6f73',
}

function drawIcon(ctx: CanvasRenderingContext2D, kind: SiteKind, x: number, y: number, r: number): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.fillStyle = '#' + MARKER_COLORS[kind].toString(16).padStart(6, '0')
  ctx.strokeStyle = '#10161c'
  ctx.lineWidth = Math.max(1.5, r * 0.18)
  ctx.beginPath()
  switch (kind) {
    case 'garage':
      ctx.moveTo(0, -r)
      ctx.lineTo(r, -r * 0.2)
      ctx.lineTo(r * 0.75, r)
      ctx.lineTo(-r * 0.75, r)
      ctx.lineTo(-r, -r * 0.2)
      break
    case 'school':
      ctx.moveTo(0, -r)
      ctx.lineTo(r, r * 0.9)
      ctx.lineTo(-r, r * 0.9)
      break
    case 'coffee':
      ctx.arc(0, 0, r, 0, Math.PI * 2)
      break
    case 'shop':
      ctx.rect(-r * 0.9, -r * 0.9, r * 1.8, r * 1.8)
      break
    case 'butcher':
      ctx.moveTo(0, -r * 1.1)
      ctx.lineTo(r * 1.1, 0)
      ctx.lineTo(0, r * 1.1)
      ctx.lineTo(-r * 1.1, 0)
      break
    case 'dealer':
      for (let i = 0; i < 6; i++) ctx.lineTo(Math.cos((i / 6) * Math.PI * 2) * r, Math.sin((i / 6) * Math.PI * 2) * r)
      break
    case 'military':
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 ? r * 0.45 : r * 1.1
        ctx.lineTo(Math.sin((i / 10) * Math.PI * 2) * rr, -Math.cos((i / 10) * Math.PI * 2) * rr)
      }
      break
  }
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.restore()
}

export class MapView {
  g: Game
  layer: HTMLCanvasElement
  scale = 1.8

  constructor(g: Game) {
    this.g = g
    this.layer = document.createElement('canvas')
    this.layer.width = 1800
    this.layer.height = 1800
    this.buildStatic()
  }

  private px(v: number): number {
    return (v + 500) * this.scale
  }

  private buildStatic(): void {
    const ctx = this.layer.getContext('2d')!
    const s = this.scale
    ctx.fillStyle = '#2d4a3a'
    ctx.fillRect(0, 0, 1800, 1800)
    ctx.fillStyle = DISTRICT_FILL.verde
    ctx.fillRect(0, 0, 1800, this.px(-165))
    ctx.fillStyle = '#7c8a56'
    ctx.fillRect(0, this.px(-165), 1800, 1800)
    ctx.fillStyle = '#2f6f8f'
    ctx.fillRect(0, this.px(497), 1800, 1800)
    for (let i = 0; i < 9; i++) {
      for (let j = 0; j < 6; j++) {
        const cx = -400 + 100 * i
        const cz = -70 + 100 * j
        ctx.fillStyle = DISTRICT_FILL[blockDistrict(i, j)]
        ctx.fillRect(this.px(cx - 43), this.px(cz - 43), 86 * s, 86 * s)
      }
    }
    ctx.fillStyle = '#4b4f55'
    for (const x of X_LINES) ctx.fillRect(this.px(x - ROAD_HALF), this.px(-127), ROAD_HALF * 2 * s, 614 * s)
    for (const z of Z_LINES) ctx.fillRect(this.px(-457), this.px(z - ROAD_HALF), 914 * s, ROAD_HALF * 2 * s)
    ctx.fillStyle = '#e0c9a0'
    ctx.fillRect(this.px(PLAZA_X - ROAD_HALF), this.px(-127), ROAD_HALF * 2 * s, 307 * s)
    ctx.fillStyle = '#4b4f55'
    ctx.fillRect(0, this.px(HIGHWAY_Z - HIGHWAY_HALF), 1800, HIGHWAY_HALF * 2 * s)
    ctx.fillRect(this.px(VERDE_X - ROAD_HALF), this.px(-445), ROAD_HALF * 2 * s, 320 * s)
    ctx.strokeStyle = '#a07b4d'
    ctx.lineWidth = 4 * s
    ctx.setLineDash([])
    for (const t of [
      [[43, -268], [0, -272], [-25, -285], [-90, -330], [-150, -390], [-190, -412]],
      [[57, -300], [130, -310], [190, -325], [235, -335]],
    ]) {
      ctx.beginPath()
      t.forEach(([x, z], i) => (i ? ctx.lineTo(this.px(x), this.px(z)) : ctx.moveTo(this.px(x), this.px(z))))
      ctx.stroke()
    }
    for (const z of ZONES) {
      ctx.beginPath()
      ctx.arc(this.px(z.x), this.px(z.z), z.r * s, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(240,168,85,0.16)'
      ctx.fill()
      ctx.strokeStyle = '#f0a855'
      ctx.lineWidth = 2.5
      ctx.setLineDash([10, 7])
      ctx.stroke()
      ctx.setLineDash([])
      const cx = this.px(z.x)
      const cy = this.px(z.z)
      ctx.strokeStyle = '#fff3d0'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(cx - 12, cy - 14)
      ctx.lineTo(cx - 5, cy - 3)
      ctx.lineTo(cx - 5, cy + 10)
      ctx.moveTo(cx + 12, cy - 14)
      ctx.lineTo(cx + 5, cy - 3)
      ctx.lineTo(cx + 5, cy + 10)
      ctx.moveTo(cx - 5, cy - 3)
      ctx.lineTo(cx + 5, cy - 3)
      ctx.stroke()
      ctx.fillStyle = '#fff3d0'
      ctx.font = 'bold 22px system-ui'
      ctx.textAlign = 'center'
      ctx.fillText(z.name, cx, cy + z.r * s * 0.5 + 6)
    }
    ctx.font = 'bold 26px system-ui'
    ctx.textAlign = 'center'
    ctx.fillStyle = 'rgba(16,22,28,0.78)'
    const labels: Array<[DistrictId, number, number]> = [['civic', -300, 195], ['mercado', 0, 195], ['arsenal', 300, 90], ['motor', 300, 390], ['old_port', -150, 450], ['verde', 330, -440], ['highway', -320, -165]]
    for (const [d, x, z] of labels) ctx.fillText(DISTRICT_NAMES[d].toUpperCase(), this.px(x), this.px(z))
    ctx.fillStyle = '#495a40'
    ctx.fillRect(this.px(260), this.px(-110), 80*s, 80*s)
    ctx.fillStyle = '#fff3d0'
    ctx.font = 'bold 16px system-ui'
    ctx.fillText('FORT', this.px(300), this.px(-70))
    ctx.fillText('LUCENA', this.px(300), this.px(-70)+17)
    for (const site of this.g.world.sites) {
      if (site.id === 'butcher') continue
      drawIcon(ctx, site.kind, this.px(site.x), this.px(site.z), 11)
    }
  }

  private legend(ctx: CanvasRenderingContext2D, w: number): void {
    const kinds: Array<[SiteKind, string]> = [['garage', 'Garage'], ['school', 'School'], ['coffee', 'Coffee'], ['shop', 'Shop'], ['butcher', 'Butcher'], ['dealer', 'Dealer'], ['military', 'Military store']]
    ctx.fillStyle = 'rgba(10,18,26,0.78)'
    ctx.fillRect(8, w - 40, w - 16, 32)
    ctx.font = 'bold 15px system-ui'
    ctx.textAlign = 'left'
    let x = 24
    for (const [k, label] of kinds) {
      drawIcon(ctx, k, x, w - 24, 8)
      ctx.fillStyle = '#f6ead2'
      ctx.fillText(label, x + 14, w - 18)
      x += 34 + ctx.measureText(label).width
    }
  }

  drawFull(canvas: HTMLCanvasElement): void {
    const ctx = canvas.getContext('2d')!
    const w = canvas.width
    ctx.clearRect(0, 0, w, w)
    ctx.drawImage(this.layer, 0, 0, w, w)
    const k = w / 1800
    const g = this.g
    const bu = g.world.siteById('butcher')
    if (bu) drawIcon(ctx, 'butcher', this.px(bu.x) * k, this.px(bu.z) * k, 8)
    const px = g.occupied ? g.occupied.x : g.player.x
    const pz = g.occupied ? g.occupied.z : g.player.z
    const yaw = g.occupied ? g.occupied.yaw : g.player.yaw
    this.arrow(ctx, this.px(px) * k, this.px(pz) * k, yaw, 14)
    const ch = this.g.charger
    ctx.fillStyle = '#ffffff'
    ctx.strokeStyle = '#000'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.rect(this.px(ch.x) * k - 6, this.px(ch.z) * k - 6, 12, 12)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#fff'
    ctx.font = 'bold 18px system-ui'
    ctx.textAlign = 'left'
    ctx.fillText('Charger', this.px(ch.x) * k + 10, this.px(ch.z) * k + 5)
    this.legend(ctx, w)
  }

  private arrow(ctx: CanvasRenderingContext2D, x: number, y: number, yaw: number, r: number): void {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(-yaw)
    ctx.fillStyle = '#ff5a3a'
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(0, -r)
    ctx.lineTo(r * 0.7, r * 0.8)
    ctx.lineTo(0, r * 0.4)
    ctx.lineTo(-r * 0.7, r * 0.8)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  }

  drawMini(canvas: HTMLCanvasElement): void {
    const ctx = canvas.getContext('2d')!
    const w = canvas.width
    const g = this.g
    const px = g.occupied ? g.occupied.x : g.player.x
    const pz = g.occupied ? g.occupied.z : g.player.z
    const range = g.occupied ? 160 : 110
    const src = range * 2 * this.scale
    ctx.save()
    ctx.clearRect(0, 0, w, w)
    ctx.beginPath()
    ctx.arc(w / 2, w / 2, w / 2 - 2, 0, Math.PI * 2)
    ctx.clip()
    ctx.fillStyle = '#10202b'
    ctx.fillRect(0, 0, w, w)
    ctx.drawImage(this.layer, this.px(px - range), this.px(pz - range), src, src, 0, 0, w, w)
    this.arrow(ctx, w / 2, w / 2, g.occupied ? g.occupied.yaw : g.player.yaw, 9)
    const ch = g.charger
    const cxm = ((ch.x - px) / range) * (w / 2) + w / 2
    const czm = ((ch.z - pz) / range) * (w / 2) + w / 2
    ctx.fillStyle = '#fff'
    ctx.fillRect(cxm - 4, czm - 4, 8, 8)
    ctx.restore()
  }
}
