import { art } from './art'
import { fmtEUR } from './data'

export interface MenuItem {
  label: string
  right?: string
  sub?: string
  disabled?: boolean
  onSelect?: () => 'close' | 'keep' | void
  holdMs?: number
  danger?: boolean
}

export interface MenuDef {
  title: string
  subtitle?: string
  items: MenuItem[] | (() => MenuItem[])
  footer?: string
  onClose?: () => void
  closeLabel?: string
}

export interface HudData {
  cash: number
  health: number
  maxHealth: number
  stamina: number
  ammo: string | null
  weaponName: string
  heat: number
  prompt: string | null
  promptProgress: number | null
  carcasses: string | null
  clock: string
  district: string
  speed: string | null
  vehicleInfo: string | null
  banner: string | null
  scoped: boolean
  crosshair: boolean
  dead: boolean
  bandageNote: string | null
  armed: boolean
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, html?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html !== undefined) e.innerHTML = html
  return e
}

export class MenuManager {
  root: HTMLElement
  panel: HTMLElement
  def: MenuDef | null = null
  sel = 0
  holdTimer: number | null = null
  holdStart = 0
  onOpenChange: ((open: boolean) => void) | null = null
  private items: MenuItem[] = []
  private list!: HTMLElement
  private title!: HTMLElement
  private sub!: HTMLElement
  private foot!: HTMLElement
  private cashEl!: HTMLElement
  private holdBar!: HTMLElement
  getCash: () => number = () => 0

  constructor(parent: HTMLElement) {
    this.root = el('div', 'menu-root')
    this.root.style.display = 'none'
    this.panel = el('div', 'menu-panel hud-panel')
    this.title = el('h2', 'menu-title')
    this.sub = el('div', 'menu-sub')
    this.cashEl = el('div', 'menu-cash')
    this.list = el('div', 'menu-list')
    this.holdBar = el('div', 'menu-hold')
    this.foot = el('div', 'menu-foot')
    this.panel.append(this.title, this.sub, this.cashEl, this.list, this.holdBar, this.foot)
    this.root.append(this.panel)
    parent.append(this.root)
  }

  get isOpen(): boolean {
    return this.def !== null
  }

  open(def: MenuDef): void {
    this.def = def
    this.sel = 0
    this.root.style.display = 'flex'
    this.render()
    this.onOpenChange?.(true)
  }

  close(silent = false): void {
    if (!this.def) return
    const d = this.def
    this.def = null
    this.root.style.display = 'none'
    this.cancelHold()
    if (!silent) d.onClose?.()
    this.onOpenChange?.(false)
  }

  refresh(): void {
    if (this.def) this.render()
  }

  private render(): void {
    const d = this.def
    if (!d) return
    this.items = typeof d.items === 'function' ? d.items() : d.items
    if (this.sel >= this.items.length) this.sel = Math.max(0, this.items.length - 1)
    this.title.textContent = d.title
    this.sub.textContent = d.subtitle ?? ''
    this.cashEl.textContent = `Cash ${fmtEUR(this.getCash())}`
    this.list.innerHTML = ''
    this.items.forEach((it, i) => {
      const row = el('div', `menu-row${i === this.sel ? ' sel' : ''}${it.disabled ? ' disabled' : ''}${it.danger ? ' danger' : ''}`)
      const l = el('div', 'menu-label')
      l.textContent = it.label
      const r = el('div', 'menu-right')
      r.textContent = it.right ?? ''
      row.append(l, r)
      if (it.sub) {
        const s = el('div', 'menu-rowsub')
        s.textContent = it.sub
        row.append(s)
      }
      row.addEventListener('mouseenter', () => {
        this.sel = i
        this.updateSel()
      })
      row.addEventListener('mousedown', (e) => {
        e.preventDefault()
        this.sel = i
        this.activate()
      })
      this.list.append(row)
    })
    this.foot.textContent = d.footer ?? `W/S or arrows to move, Enter or E to select, Esc to ${d.closeLabel ?? 'leave'}`
  }

  private updateSel(): void {
    Array.from(this.list.children).forEach((c, i) => c.classList.toggle('sel', i === this.sel))
  }

  private activate(): void {
    const it = this.items[this.sel]
    if (!it) return
    if (it.holdMs) {
      this.startHold(it)
      return
    }
    this.runItem(it)
  }

  private runItem(it: MenuItem): void {
    if (it.disabled && !it.onSelect) return
    const res = it.onSelect?.()
    if (res === 'close') this.close()
    else this.refresh()
  }

  private startHold(it: MenuItem): void {
    if (this.holdTimer !== null) return
    this.holdStart = performance.now()
    const tick = (): void => {
      const f = (performance.now() - this.holdStart) / (it.holdMs ?? 1000)
      this.holdBar.style.width = `${Math.min(100, f * 100)}%`
      if (f >= 1) {
        this.cancelHold()
        this.runItem(it)
        return
      }
      this.holdTimer = requestAnimationFrame(tick)
    }
    this.holdTimer = requestAnimationFrame(tick)
  }

  cancelHold(): void {
    if (this.holdTimer !== null) cancelAnimationFrame(this.holdTimer)
    this.holdTimer = null
    this.holdBar.style.width = '0%'
  }

  handleKey(e: KeyboardEvent): boolean {
    if (!this.def) return false
    const k = e.code
    if (e.type === 'keyup') {
      if (k === 'Enter' || k === 'KeyE') this.cancelHold()
      return true
    }
    if (k === 'ArrowDown' || k === 'KeyS') {
      this.sel = (this.sel + 1) % Math.max(1, this.items.length)
      this.updateSel()
    } else if (k === 'ArrowUp' || k === 'KeyW') {
      this.sel = (this.sel - 1 + this.items.length) % Math.max(1, this.items.length)
      this.updateSel()
    } else if (k === 'Enter' || k === 'KeyE' || k === 'Space') {
      if (!e.repeat) this.activate()
    } else if (k === 'Escape' || k === 'Backspace') {
      this.close()
    } else if (/^Digit[1-9]$/.test(k)) {
      const n = Number(k.slice(5)) - 1
      if (n < this.items.length) {
        this.sel = n
        this.updateSel()
        this.activate()
      }
    }
    return true
  }
}

export class UI {
  hud: HTMLElement
  overlay: HTMLElement
  menu: MenuManager
  private cash!: HTMLElement
  private heat!: HTMLElement
  private clock!: HTMLElement
  private hp!: HTMLElement
  private st!: HTMLElement
  private hpTxt!: HTMLElement
  private ammo!: HTMLElement
  private carc!: HTMLElement
  private prompt!: HTMLElement
  private promptBar!: HTMLElement
  private speed!: HTMLElement
  private vinfo!: HTMLElement
  private banner!: HTMLElement
  private xhair!: HTMLElement
  private scope!: HTMLElement
  private toastBox!: HTMLElement
  private deadEl!: HTMLElement
  private note!: HTMLElement
  private last = ''
  mapCanvas!: HTMLCanvasElement
  mini!: HTMLCanvasElement

  constructor() {
    this.hud = document.getElementById('hud')!
    this.overlay = document.getElementById('overlay')!
    this.buildHud()
    this.menu = new MenuManager(this.overlay)
    art.onTexture((k) => {
      if (k === 'hud') document.documentElement.style.setProperty('--hud-bg', `url(${art.theme.textures.hud})`)
    })
  }

  private buildHud(): void {
    const h = this.hud
    h.innerHTML = ''
    const tr = el('div', 'hud-tr hud-panel')
    this.cash = el('div', 'cash')
    this.clock = el('div', 'clock')
    this.heat = el('div', 'heat')
    tr.append(this.cash, this.clock, this.heat)
    const bl = el('div', 'hud-bl hud-panel')
    this.hpTxt = el('div', 'bar-label')
    const hpw = el('div', 'bar')
    this.hp = el('div', 'fill hp')
    hpw.append(this.hp)
    const stw = el('div', 'bar')
    this.st = el('div', 'fill st')
    stw.append(this.st)
    const sl = el('div', 'bar-label', 'STAMINA')
    this.carc = el('div', 'carc')
    this.note = el('div', 'bnote')
    bl.append(this.hpTxt, hpw, sl, stw, this.carc, this.note)
    const br = el('div', 'hud-br hud-panel')
    this.ammo = el('div', 'ammo')
    br.append(this.ammo)
    this.prompt = el('div', 'prompt hud-panel')
    this.promptBar = el('div', 'prompt-bar')
    const tl = el('div', 'hud-tl')
    this.speed = el('div', 'speed')
    this.vinfo = el('div', 'vinfo')
    this.mini = el('canvas', 'minimap') as HTMLCanvasElement
    this.mini.width = 180
    this.mini.height = 180
    tl.append(this.mini, this.speed, this.vinfo)
    this.banner = el('div', 'banner')
    this.xhair = el('div', 'xhair')
    this.scope = el('div', 'scope')
    this.toastBox = el('div', 'toasts')
    this.deadEl = el('div', 'dead')
    this.deadEl.innerHTML = '<div>YOU DIED</div><small>Reloading your last save...</small>'
    this.mapCanvas = el('canvas', 'mapcanvas') as HTMLCanvasElement
    this.mapCanvas.width = 900
    this.mapCanvas.height = 900
    this.mapCanvas.style.display = 'none'
    this.prompt.append(this.promptBar)
    h.append(tr, bl, br, this.prompt, tl, this.banner, this.xhair, this.scope, this.toastBox, this.deadEl, this.mapCanvas)
  }

  update(d: HudData): void {
    const key = JSON.stringify(d)
    if (key === this.last) return
    this.last = key
    this.cash.textContent = fmtEUR(d.cash)
    this.clock.textContent = `${d.clock}  \u00b7  ${d.district}`
    this.heat.innerHTML = d.heat > 0 ? Array.from({ length: 3 }, (_, i) => `<span class="pip${i < d.heat ? ' on' : ''}">\u2605</span>`).join('') : ''
    this.heat.style.display = d.heat > 0 ? 'block' : 'none'
    this.hpTxt.textContent = `HEALTH ${Math.ceil(d.health)}`
    this.hp.style.width = `${Math.max(0, (d.health / d.maxHealth) * 100)}%`
    this.st.style.width = `${Math.max(0, d.stamina)}%`
    this.ammo.innerHTML = d.ammo ? `<small>${d.weaponName}</small><b>${d.ammo}</b>` : ''
    ;(this.ammo.parentElement as HTMLElement).style.display = d.ammo ? 'block' : 'none'
    this.carc.textContent = d.carcasses ?? ''
    this.carc.style.display = d.carcasses ? 'block' : 'none'
    this.note.textContent = d.bandageNote ?? ''
    this.prompt.style.display = d.prompt ? 'block' : 'none'
    this.setPrompt(d.prompt, d.promptProgress)
    this.speed.textContent = d.speed ?? ''
    this.vinfo.textContent = d.vehicleInfo ?? ''
    this.banner.textContent = d.banner ?? ''
    this.banner.style.display = d.banner ? 'block' : 'none'
    this.xhair.style.display = d.crosshair && !d.scoped ? 'block' : 'none'
    this.scope.style.display = d.scoped ? 'block' : 'none'
    this.deadEl.style.display = d.dead ? 'flex' : 'none'
  }

  private setPrompt(text: string | null, progress: number | null): void {
    this.prompt.innerHTML = ''
    if (!text) return
    const t = el('span', 'prompt-text')
    t.textContent = text
    this.prompt.append(t)
    if (progress !== null) {
      const bar = el('div', 'prompt-prog')
      const f = el('div', 'prompt-fill')
      f.style.width = `${Math.min(100, progress * 100)}%`
      bar.append(f)
      this.prompt.append(bar)
    }
  }

  toast(text: string, kind: 'info' | 'bad' | 'good' = 'info'): void {
    const t = el('div', `toast ${kind}`)
    t.textContent = text
    this.toastBox.append(t)
    while (this.toastBox.children.length > 4) this.toastBox.firstChild?.remove()
    setTimeout(() => t.classList.add('out'), 2600)
    setTimeout(() => t.remove(), 3200)
  }

  confirm(title: string, text: string, yes: string, no: string, onYes: () => void, onNo?: () => void): void {
    this.menu.open({
      title,
      subtitle: text,
      items: [
        { label: yes, danger: true, onSelect: () => { onYes(); return 'close' } },
        { label: no, onSelect: () => { onNo?.(); return 'close' } },
      ],
      footer: 'Esc to cancel',
    })
  }
}
