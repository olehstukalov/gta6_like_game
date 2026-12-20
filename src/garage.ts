import * as THREE from 'three'
import type { Game } from './game'
import {
  BODY_SLOTS,
  CATEGORIES,
  CarConfig,
  CatName,
  INTERIOR_SLOTS,
  PAINT_COLORS,
  PAINT_FINISHES,
  PAINT_PRIMARY_PRICE,
  PAINT_SECONDARY_PRICE,
  PERF_PARTS,
  UNDERGLOW,
  WHEEL_DESIGNS,
  WHEEL_DESIGN_PRICE,
  WHEEL_FINISHES,
  WHEEL_SIZES,
  cloneConfig,
  computeSpec,
  fmtEUR,
  REPAIR_BODY,
  REPAIR_ENGINE,
} from './data'
import { makeParams, measureBrake, measureTop, measureZeroTo100 } from './physics'

export interface CarStats {
  kw: number
  mass: number
  grip: number
  zero: number
  top: number
  brake: number
}

const cache = new Map<string, CarStats>()

export function statsFor(cfg: CarConfig): CarStats {
  const key = JSON.stringify([cfg.perf, cfg.wheels.size, cfg.wheels.design === 'stock'])
  const hit = cache.get(key)
  if (hit) return hit
  const sp = computeSpec(cfg)
  const p = makeParams({ kw: sp.kw, mass: sp.mass, grip: sp.grip, brake100: sp.brake100, top: sp.top, launchMul: sp.launchMul, shiftTime: sp.shiftTime, baseKw: 520 })
  const st: CarStats = { kw: sp.kw, mass: sp.mass, grip: sp.grip, zero: measureZeroTo100(p), top: measureTop(p), brake: measureBrake(p) }
  cache.set(key, st)
  return st
}

export interface GItem {
  key: string
  cat: CatName
  group: string
  label: string
  price: (cfg: CarConfig) => number
  apply: (cfg: CarConfig) => CarConfig
  installed: (cfg: CarConfig) => boolean
  locked?: (cfg: CarConfig) => string | null
  swatch?: number
  note?: string
}

export function buildGarageItems(): GItem[] {
  const items: GItem[] = []
  const mod = (fn: (c: CarConfig) => void) => (cfg: CarConfig): CarConfig => {
    const c = cloneConfig(cfg)
    fn(c)
    return c
  }
  for (const p of PERF_PARTS) {
    items.push({
      key: `perf:${p.id}`,
      cat: 'Performance',
      group: p.slotLabel,
      label: p.label,
      price: () => p.price,
      apply: mod((c) => { c.perf[p.slot] = p.id }),
      installed: (c) => c.perf[p.slot] === p.id,
      note: p.note,
    })
  }
  for (const s of BODY_SLOTS) {
    for (const o of s.options) {
      items.push({
        key: `body:${s.key}:${o.id}`,
        cat: 'Body',
        group: s.label,
        label: o.label,
        price: () => o.price,
        apply: mod((c) => { c.body[s.key] = o.id }),
        installed: (c) => c.body[s.key] === o.id,
        note: 'Cosmetic',
      })
    }
  }
  for (const d of WHEEL_DESIGNS) {
    for (const size of WHEEL_SIZES) {
      items.push({
        key: `wheel:${d.id}:${size}`,
        cat: 'Wheels',
        group: 'Design and diameter',
        label: `${d.label} ${size}"`,
        price: (c) => (c.wheels.owned.includes(d.id) ? 0 : WHEEL_DESIGN_PRICE),
        apply: mod((c) => {
          c.wheels.design = d.id
          c.wheels.size = size
          if (!c.wheels.owned.includes(d.id)) c.wheels.owned.push(d.id)
        }),
        installed: (c) => c.wheels.design === d.id && c.wheels.size === size,
        note: size === 20 ? '20 inch: grip +0.01, 0-100 -0.05 s' : 'Diameter is included with the design',
      })
    }
  }
  for (const f of WHEEL_FINISHES) {
    items.push({
      key: `wheel-finish:${f.id}`,
      cat: 'Wheels',
      group: 'Finish',
      label: f.label,
      price: () => f.price,
      apply: mod((c) => { c.wheels.finish = f.id }),
      installed: (c) => c.wheels.finish === f.id,
      locked: (c) => (c.wheels.owned.length === 0 ? 'Buy a wheel design first' : null),
      note: 'One design bought unlocks its finishes',
    })
  }
  for (const col of PAINT_COLORS) {
    items.push({
      key: `paint:primary:${col.id}`,
      cat: 'Paint',
      group: 'Primary',
      label: col.label,
      price: () => PAINT_PRIMARY_PRICE,
      apply: mod((c) => { c.paint.primary = col.id }),
      installed: (c) => c.paint.primary === col.id,
      swatch: col.hex,
      note: 'Cosmetic',
    })
  }
  items.push({ key: 'paint:secondary:none', cat: 'Paint', group: 'Secondary (stripes)', label: 'No stripes', price: () => 0, apply: mod((c) => { c.paint.secondary = null }), installed: (c) => c.paint.secondary === null, note: 'Cosmetic' })
  for (const col of PAINT_COLORS) {
    items.push({
      key: `paint:secondary:${col.id}`,
      cat: 'Paint',
      group: 'Secondary (stripes)',
      label: col.label,
      price: () => PAINT_SECONDARY_PRICE,
      apply: mod((c) => { c.paint.secondary = col.id }),
      installed: (c) => c.paint.secondary === col.id,
      swatch: col.hex,
      note: 'Cosmetic, stripes only',
    })
  }
  for (const f of PAINT_FINISHES) {
    items.push({ key: `paint:finish:${f.id}`, cat: 'Paint', group: 'Finish', label: f.label, price: () => f.price, apply: mod((c) => { c.paint.finish = f.id }), installed: (c) => c.paint.finish === f.id, note: 'Cosmetic' })
  }
  for (const u of UNDERGLOW) {
    items.push({ key: `paint:glow:${u.id}`, cat: 'Paint', group: 'Underglow', label: u.label, price: () => u.price, apply: mod((c) => { c.paint.glow = u.id }), installed: (c) => c.paint.glow === u.id, note: 'Cosmetic' })
  }
  for (const s of INTERIOR_SLOTS) {
    for (const o of s.options) {
      items.push({
        key: `int:${s.key}:${o.id}`,
        cat: 'Interior',
        group: s.label,
        label: o.label,
        price: () => o.price,
        apply: mod((c) => { c.interior[s.key] = o.id }),
        installed: (c) => c.interior[s.key] === o.id,
        note: 'Cosmetic',
      })
    }
  }
  return items
}

export class GarageMode {
  g: Game
  root: HTMLElement
  active = false
  items = buildGarageItems()
  cat: CatName = 'Performance'
  sel: GItem | null = null
  az = 0.7
  el = 0.2
  radius = 7.2
  dragging = false
  private parts!: HTMLElement
  private rail!: HTMLElement
  private info!: HTMLElement
  private msg!: HTMLElement
  private priceEl!: HTMLElement
  private statsEl!: HTMLElement
  private nameEl!: HTMLElement
  private cashEl!: HTMLElement
  private buyBtn!: HTMLButtonElement
  private repairBtn!: HTMLButtonElement
  private previewCfg: CarConfig | null = null
  idle = 0

  constructor(g: Game) {
    this.g = g
    this.root = document.createElement('div')
    this.root.className = 'garage'
    this.build()
    document.body.append(this.root)
    window.addEventListener('mousemove', (e) => {
      if (!this.active || !this.dragging) return
      this.az -= e.movementX * 0.006
      this.el = THREE.MathUtils.clamp(this.el + e.movementY * 0.004, 0.02, 0.55)
      this.idle = 0
    })
    window.addEventListener('mouseup', () => (this.dragging = false))
    g.canvas.addEventListener('mousedown', () => {
      if (this.active) this.dragging = true
    })
    window.addEventListener('wheel', (e) => {
      if (!this.active) return
      this.radius = THREE.MathUtils.clamp(this.radius + e.deltaY * 0.004, 4.6, 10)
    }, { passive: true })
  }

  private build(): void {
    this.root.innerHTML = `
      <div class="col left">
        <div class="rail hud-panel" id="g-rail"></div>
        <div class="parts hud-panel" id="g-parts"></div>
      </div>
      <div class="col top hud-panel"><div id="g-cash" class="price"></div></div>
      <div class="col right hud-panel" id="g-info">
        <h3 id="g-name">Select a part</h3>
        <div class="price" id="g-price"></div>
        <div id="g-stats"></div>
        <div class="msg" id="g-msg"></div>
        <div class="btns"><button id="g-buy">Buy</button><button id="g-back">Back</button></div>
      </div>
      <div class="hint">Drag to orbit the car, mouse wheel to zoom. Up/Down select, Left/Right category, Enter buy, Esc back.</div>`
    this.rail = this.root.querySelector('#g-rail') as HTMLElement
    this.parts = this.root.querySelector('#g-parts') as HTMLElement
    this.info = this.root.querySelector('#g-info') as HTMLElement
    this.msg = this.root.querySelector('#g-msg') as HTMLElement
    this.priceEl = this.root.querySelector('#g-price') as HTMLElement
    this.statsEl = this.root.querySelector('#g-stats') as HTMLElement
    this.nameEl = this.root.querySelector('#g-name') as HTMLElement
    this.cashEl = this.root.querySelector('#g-cash') as HTMLElement
    this.buyBtn = this.root.querySelector('#g-buy') as HTMLButtonElement
    this.buyBtn.addEventListener('click', () => this.buy())
    ;(this.root.querySelector('#g-back') as HTMLButtonElement).addEventListener('click', () => this.exit())
  }

  private renderRail(): void {
    this.rail.innerHTML = ''
    for (const c of CATEGORIES) {
      const b = document.createElement('div')
      b.className = `cat${c === this.cat ? ' sel' : ''}`
      b.textContent = c
      b.addEventListener('click', () => this.setCat(c))
      this.rail.append(b)
    }
    const td = document.createElement('div')
    td.className = 'cat root'
    td.textContent = 'Test drive'
    td.addEventListener('click', () => this.g.startTestDrive('charger'))
    this.rail.append(td)
    const rp = document.createElement('div')
    rp.className = 'cat root'
    this.repairBtn = rp as unknown as HTMLButtonElement
    rp.addEventListener('click', () => {
      const r = this.g.eco.repair()
      this.msg.textContent = r.ok ? r.msg : r.msg
      this.renderRail()
      this.refreshInfo()
    })
    const c = this.g.charger
    const damaged = c.body > 0.5 || c.engine < 100
    rp.textContent = damaged ? `Repair (${fmtEUR(c.engine <= 0 ? REPAIR_ENGINE : REPAIR_BODY)})` : 'Repair (no damage)'
    this.rail.append(rp)
    const ex = document.createElement('div')
    ex.className = 'cat root'
    ex.textContent = 'Exit garage'
    ex.addEventListener('click', () => this.exit())
    this.rail.append(ex)
  }

  private renderParts(): void {
    this.parts.innerHTML = ''
    let lastGroup = ''
    const cfg = this.g.state.cfg
    for (const it of this.items.filter((i) => i.cat === this.cat)) {
      if (it.group !== lastGroup) {
        lastGroup = it.group
        const h = document.createElement('div')
        h.className = 'grp'
        h.textContent = it.group
        this.parts.append(h)
      }
      const row = document.createElement('div')
      const installed = it.installed(cfg)
      row.className = `part${installed ? ' inst' : ''}${this.sel === it ? ' sel' : ''}`
      const price = it.price(cfg)
      row.innerHTML = `<span class="nm">${it.swatch !== undefined ? `<span class="swatch" style="background:#${it.swatch.toString(16).padStart(6, '0')}"></span>` : ''}${it.label}</span><span class="pr">${installed ? 'Installed' : fmtEUR(price)}</span>`
      row.addEventListener('click', () => this.select(it))
      row.addEventListener('dblclick', () => {
        this.select(it)
        this.buy()
      })
      this.parts.append(row)
    }
  }

  setCat(c: CatName): void {
    this.cat = c
    this.restore()
    this.sel = null
    this.renderRail()
    this.renderParts()
    this.refreshInfo()
  }

  select(it: GItem): void {
    this.sel = it
    const cfg = this.g.state.cfg
    this.previewCfg = it.apply(cfg)
    this.g.charger.charger.apply(this.previewCfg)
    this.msg.textContent = ''
    this.renderParts()
    this.refreshInfo()
  }

  restore(): void {
    if (this.previewCfg) {
      this.previewCfg = null
      this.g.charger.charger.apply(this.g.state.cfg)
    }
  }

  private refreshInfo(): void {
    const cfg = this.g.state.cfg
    this.cashEl.textContent = `Cash ${fmtEUR(this.g.state.cash)}`
    const it = this.sel
    const base = statsFor(cfg)
    const next = it ? statsFor(it.apply(cfg)) : base
    if (!it) {
      this.nameEl.textContent = 'Select a part'
      this.priceEl.textContent = ''
      this.buyBtn.disabled = true
    } else {
      const installed = it.installed(cfg)
      this.nameEl.textContent = `${it.group}: ${it.label}`
      this.priceEl.textContent = installed ? 'Installed' : fmtEUR(it.price(cfg))
      this.buyBtn.disabled = installed
    }
    const line = (name: string, a: number, b: number, unit: string, digits: number, goodWhenLower = false): string => {
      const fa = a.toFixed(digits)
      const fb = b.toFixed(digits)
      if (fa === fb) return `<div class="stat">${name} ${fa} ${unit}</div>`
      const better = goodWhenLower ? b < a : b > a
      return `<div class="stat">${name} ${fa} \u2192 <span class="${better ? 'up' : 'dn'}">${fb}</span> ${unit}</div>`
    }
    this.statsEl.innerHTML =
      line('Power', base.kw, next.kw, 'kW', 0) +
      line('Mass', base.mass, next.mass, 'kg', 0, true) +
      line('Grip', base.grip, next.grip, '', 2) +
      line('0-100', base.zero, next.zero, 's', 2, true) +
      line('Top speed', base.top, next.top, 'km/h', 0) +
      line('100-0', base.brake, next.brake, 'm', 1, true) +
      (it && !it.note?.match(/kW|grip|Grip|mass|Mass|distance|0-100/) ? `<div class="stat">${it.note ?? ''}</div>` : it?.note ? `<div class="stat">${it.note}</div>` : '')
  }

  shake(): void {
    this.priceEl.classList.remove('shake')
    void this.priceEl.offsetWidth
    this.priceEl.classList.add('shake')
  }

  buy(): { ok: boolean; msg: string } {
    const it = this.sel
    const g = this.g
    if (!it) return { ok: false, msg: 'Nothing selected' }
    const cfg = g.state.cfg
    const lock = it.locked?.(cfg)
    if (lock) {
      this.msg.textContent = lock
      g.audio.beep(false)
      return { ok: false, msg: lock }
    }
    if (it.installed(cfg)) {
      this.msg.textContent = 'Already installed'
      return { ok: false, msg: 'Already installed' }
    }
    const price = it.price(cfg)
    if (g.state.cash < price) {
      this.shake()
      this.msg.textContent = 'Not enough cash'
      g.audio.beep(false)
      g.ui.toast('Not enough cash', 'bad')
      return { ok: false, msg: 'Not enough cash' }
    }
    g.eco.spend(price)
    g.state.cfg = it.apply(cfg)
    this.previewCfg = null
    g.charger.applyConfig(g.state.cfg)
    g.autosave('purchase')
    g.audio.beep(true)
    this.msg.textContent = ''
    this.renderRail()
    this.renderParts()
    this.refreshInfo()
    g.ui.toast(`Installed ${it.label}`, 'good')
    return { ok: true, msg: 'Installed' }
  }

  enter(): void {
    const g = this.g
    this.active = true
    this.root.style.display = 'block'
    g.input.unlock()
    this.sel = null
    this.previewCfg = null
    this.cat = 'Performance'
    this.az = 0.7
    this.el = 0.2
    this.radius = 7.2
    this.renderRail()
    this.renderParts()
    this.refreshInfo()
  }

  close(): void {
    this.restore()
    this.active = false
    this.root.style.display = 'none'
    this.g.camera.clearViewOffset()
  }

  exit(): void {
    if (!this.active) return
    this.close()
    this.g.leaveGarage()
  }

  handleKey(e: KeyboardEvent): boolean {
    if (!this.active) return false
    if (e.type !== 'keydown') return false
    const list = this.items.filter((i) => i.cat === this.cat)
    const idx = this.sel ? list.indexOf(this.sel) : -1
    if (e.code === 'ArrowDown') this.select(list[Math.min(list.length - 1, idx + 1)])
    else if (e.code === 'ArrowUp') this.select(list[Math.max(0, idx - 1)])
    else if (e.code === 'ArrowRight') this.setCat(CATEGORIES[(CATEGORIES.indexOf(this.cat) + 1) % CATEGORIES.length])
    else if (e.code === 'ArrowLeft') this.setCat(CATEGORIES[(CATEGORIES.indexOf(this.cat) + CATEGORIES.length - 1) % CATEGORIES.length])
    else if (e.code === 'Enter') this.buy()
    else if (e.code === 'Escape' || e.code === 'Backspace') this.exit()
    else return false
    return true
  }

  update(dt: number): void {
    if (!this.active) return
    this.idle += dt
    if (!this.dragging && this.idle > 2.5) this.az += dt * 0.25
    const bay = this.g.world.garage.bay
    const cam = this.g.camera
    const cx = bay.x
    const cz = bay.z
    const target = new THREE.Vector3(cx, 0.75, cz)
    cam.position.set(cx + Math.sin(this.az) * Math.cos(this.el) * this.radius, 0.75 + Math.sin(this.el) * this.radius, cz + Math.cos(this.az) * Math.cos(this.el) * this.radius)
    this.g.keepInsideGarage(cam.position, target)
    cam.lookAt(target.x, target.y + 0.05, target.z)
    cam.fov = 48
    const W = window.innerWidth
    const H = window.innerHeight
    cam.setViewOffset(W, H, -W * 0.14, 0, W, H)
    cam.updateProjectionMatrix()
    this.cashEl.textContent = `Cash ${fmtEUR(this.g.state.cash)}`
  }
}
