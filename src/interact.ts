import type { Game } from './game'
import { Vehicle } from './vehicle'
import { Site } from './world'
import { Deer } from './deer'
import {
  CAFETERIA_ITEM,
  COFFEE_ITEMS,
  DEALER_CARS,
  DEER_ROLES,
  HARVEST_SECONDS,
  MILITARY_ITEMS,
  OPEN_HOURS,
  SHOP_ITEMS,
  SiteKind,
  TEST_DRIVE_SECONDS,
  TRUNK_SLOTS,
  WEAPONS,
  fmtClock,
  fmtEUR,
  isOpen,
} from './data'
import { Carcass } from './state'
import { MenuItem } from './ui'

export interface Prompt {
  text: string | null
  progress: number | null
}

const VERB: Record<SiteKind, string> = {
  garage: 'Enter garage',
  school: 'Cafeteria',
  coffee: 'Order coffee',
  shop: 'Browse shop',
  butcher: 'Butcher counter',
  dealer: 'Browse cars',
  military: 'Browse stock',
}

export function carcassNote(c: Carcass): string {
  const bits: string[] = []
  if (c.shotgun) bits.push('shotgun kill 40%')
  else if (c.wounded) bits.push('wounded 60%')
  if (c.fled) bits.push('killed fleeing 80%')
  return bits.length ? bits.join(', ') : 'clean kill 100%'
}

export function carcassLabel(c: Carcass): string {
  return `${DEER_ROLES[c.role].label} #${c.id}`
}

export class Interact {
  g: Game
  prompt: Prompt = { text: null, progress: null }
  harvestT = 0
  harvestDeer: Deer | null = null
  private harvestHurt = 0
  private nearSite: Site | null = null
  private nearDeer: Deer | null = null
  private trunkNear = false
  private displayNear: Vehicle | null = null

  constructor(g: Game) {
    this.g = g
  }

  reset(): void {
    this.harvestT = 0
    this.harvestDeer = null
    this.prompt = { text: null, progress: null }
  }

  /* ------------------------------- vehicles ------------------------------- */

  private nearestVehicle(maxD: number, pred: (v: Vehicle) => boolean): Vehicle | null {
    const p = this.g.player
    let best: Vehicle | null = null
    let bd = maxD
    for (const v of this.g.vehicles) {
      if (!pred(v)) continue
      let d = Infinity
      const sy = Math.sin(v.yaw)
      const cy = Math.cos(v.yaw)
      for (const o of v.offsets) d = Math.min(d, Math.hypot(p.x - (v.x - sy * o), p.z - (v.z - cy * o)) - v.radius)
      if (d < bd) {
        bd = d
        best = v
      }
    }
    return best
  }

  private nearbyCar(): Vehicle | null {
    return this.nearestVehicle(3.2, v => !v.occupied && !this.g.isDisplay(v)
      && (v.kind === 'traffic' ? v.kmh <= 12 : !v.ai))
  }

  updateFoot(dt: number): void {
    void dt
    const g = this.g
    if (!g.input.pressed('KeyF') || g.player.dead) return
    const v = this.nearbyCar()
    if (v) {
      this.tryEnter(v)
      return
    }
    const d = this.nearestVehicle(3.5, (c) => g.isDisplay(c))
    if (d) {
      const site = g.world.siteById(d.id.includes('hatch') || d.id.includes('sedan') ? 'dealer_sol' : 'dealer_norte')
      if (site) this.openSite(site)
      return
    }
    g.ui.toast('No car close enough')
  }

  tryEnter(v: Vehicle): void {
    const g = this.g
    const s = g.state
    if (s.carried) {
      if (v === g.charger) {
        if (s.trunk.length < TRUNK_SLOTS) this.loadCarried()
        else {
          g.ui.toast(`Trunk is full (${TRUNK_SLOTS}/${TRUNK_SLOTS}). Sell or abandon a carcass first`, 'bad')
          return
        }
      } else {
        g.ui.toast('This car has no carcass trunk. Only the Charger can carry them (G drops the carcass)', 'bad')
        return
      }
    }
    if (v.kind === 'traffic' && !v.stolen) {
      const traffic = g.ambient.traffic
      const index = traffic.findIndex(driver => driver.v === v)
      if (index >= 0) traffic.splice(index, 1)
      v.ai = false
      v.stolen = true
      v.braking = false
      g.police.raise(1, 'Car theft')
    }
    if (v.kind === 'tank' && !v.stolen) {
      v.stolen = true
      g.police.raise(3, 'Tank stolen')
    }
    if (v.kind === 'tank') g.ui.toast('Tank: W/S drive, A/D turn, Left/Right arrows turret, click to fire', 'info')
    g.enterVehicle(v)
    if (v === g.charger && v.engineDisabled) g.ui.toast('The engine is disabled. Repair it at the garage', 'bad')
  }

  tryExit(): void {
    const g = this.g
    const v = g.occupied
    if (!v) return
    if (g.testDrive && g.testDrive.vehicle === v) {
      g.endTestDrive('Test drive stopped')
      return
    }
    if (v.speed > 6) {
      g.ui.toast('Slow down before you get out', 'bad')
      return
    }
    g.exitVehicle()
  }

  loadCarried(): boolean {
    const g = this.g
    const s = g.state
    if (!s.carried) return false
    if (s.trunk.length >= TRUNK_SLOTS) {
      g.ui.toast(`Trunk is full (${TRUNK_SLOTS}/${TRUNK_SLOTS})`, 'bad')
      return false
    }
    s.trunk.push(s.carried)
    s.carried = null
    g.ui.toast(`Loaded into the trunk (${s.trunk.length}/${TRUNK_SLOTS})`, 'good')
    g.autosave('harvest')
    return true
  }

  dropCarried(): void {
    const g = this.g
    if (!g.state.carried) return
    g.state.carried = null
    g.ui.toast('You dropped the carcass. It is worth nothing now', 'bad')
  }

  /* ------------------------------- per frame ------------------------------- */

  update(dt: number): void {
    const g = this.g
    const inp = g.input
    const p = g.player
    this.prompt = { text: null, progress: null }
    this.nearSite = null
    this.nearDeer = null
    this.trunkNear = false
    this.displayNear = null
    if (p.dead) return
    const f = g.focus
    const hour = g.state.time

    if (!g.occupied && inp.pressed('KeyG') && g.state.carried) this.dropCarried()

    if (!g.occupied) {
      const body = g.deer.nearestBody(p.x, p.z, this.harvestDeer ? 3.0 : 2.6)
      this.nearDeer = body
      if (body) {
        this.handleHarvest(body, dt)
        if (this.prompt.text) return
      } else this.cancelHarvest()
    } else this.cancelHarvest()

    for (const s of g.world.sites) {
      const d = Math.hypot(s.x - f.x, s.z - f.z)
      if (d < s.r * (g.occupied ? 1.35 : 1)) {
        this.nearSite = s
        break
      }
    }
    if (!this.nearSite && !g.occupied) {
      const r = g.world.garage.rect
      if (p.x > r[0] + 0.5 && p.x < r[2] - 0.5 && p.z > r[1] + 0.5 && p.z < r[3] - 0.5) {
        this.nearSite = g.world.siteById('garage') ?? null
      }
    }
    if (this.nearSite) {
      const s = this.nearSite
      const open = s.kind === 'garage' || isOpen(s.kind, hour)
      const verb = VERB[s.kind]
      const label = s.kind === 'school' ? `${s.name}: cafeteria` : s.name
      if (!open) {
        const [a] = OPEN_HOURS[s.kind]
        this.prompt.text = `${s.name} is closed (opens ${fmtClock(a)})`
      } else this.prompt.text = `E  ${verb}: ${label}`
      if (inp.pressed('KeyE')) this.openSite(s)
      return
    }
    if (!g.occupied) {
      const c = g.charger
      const sy = Math.sin(c.yaw)
      const cy = Math.cos(c.yaw)
      const rx = c.x + sy * (c.rig.length / 2 + 0.8)
      const rz = c.z + cy * (c.rig.length / 2 + 0.8)
      const dTrunk = Math.hypot(p.x - rx, p.z - rz)
      if (dTrunk < 2.4) {
        this.trunkNear = true
        this.prompt.text = `E  Open trunk (${g.state.trunk.length}/${TRUNK_SLOTS})${g.state.carried ? ', load carried carcass' : ''}`
        if (inp.pressed('KeyE')) this.openTrunk()
        return
      }
      const disp = this.nearestVehicle(3.0, (v) => g.isDisplay(v))
      if (disp) {
        this.displayNear = disp
        const def = DEALER_CARS.find((d) => `display:${d.id}` === disp.id)
        this.prompt.text = `E  ${def ? `${def.label}, ${fmtEUR(def.price)}` : 'Car'}: dealership menu`
        if (inp.pressed('KeyE')) {
          const site = g.world.siteById(def?.dealer === 'sol' ? 'dealer_sol' : 'dealer_norte')
          if (site) this.openSite(site)
        }
        return
      }
      const veh = this.nearbyCar()
      if (veh) this.prompt.text = veh.kind === 'traffic' && !veh.stolen
        ? `F  Steal ${veh.label} (alerts police)`
        : `F  Get in ${veh.label}`
    } else if (g.testDrive) {
      this.prompt.text = null
    }
  }

  /* ------------------------------- harvest ------------------------------- */

  private cancelHarvest(): void {
    this.harvestT = 0
    this.harvestDeer = null
  }

  private canStore(): { ok: boolean; why: string; trunk: boolean } {
    const g = this.g
    const p = g.player
    const c = g.charger
    const near = Math.hypot(c.x - p.x, c.z - p.z) < 25
    if (near) {
      if (g.state.trunk.length >= TRUNK_SLOTS) return { ok: false, why: `Trunk is full (${TRUNK_SLOTS}/${TRUNK_SLOTS}). Sell or abandon one first`, trunk: true }
      return { ok: true, why: '', trunk: true }
    }
    if (g.state.carried) return { ok: false, why: 'You are already carrying a carcass', trunk: false }
    return { ok: true, why: '', trunk: false }
  }

  private handleHarvest(d: Deer, dt: number): void {
    const g = this.g
    const p = g.player
    const store = this.canStore()
    const role = DEER_ROLES[d.role].label
    if (!store.ok) {
      this.prompt.text = `${role}: ${store.why}`
      this.cancelHarvest()
      return
    }
    const holding = g.input.down('KeyE')
    this.prompt.text = `Hold E  Harvest ${role.toLowerCase()} (${store.trunk ? 'trunk' : 'carry'})`
    if (!holding) {
      this.harvestT = 0
      this.harvestDeer = null
      this.prompt.progress = 0
      return
    }
    if (this.harvestDeer !== d) {
      this.harvestDeer = d
      this.harvestT = 0
      this.harvestHurt = p.lastHurt
    }
    if (p.lastHurt !== this.harvestHurt) {
      this.harvestHurt = p.lastHurt
      this.harvestT = 0
    }
    this.harvestT += dt
    this.prompt.progress = Math.min(1, this.harvestT / HARVEST_SECONDS)
    if (this.harvestT >= HARVEST_SECONDS) this.finishHarvest(d)
  }

  finishHarvest(d: Deer): boolean {
    const g = this.g
    const store = this.canStore()
    if (!store.ok) {
      g.ui.toast(store.why, 'bad')
      this.cancelHarvest()
      return false
    }
    const c = g.deer.carcassFrom(d)
    d.harvested = true
    d.rig.group.visible = false
    if (store.trunk) g.state.trunk.push(c)
    else g.state.carried = c
    this.cancelHarvest()
    g.ui.toast(`${DEER_ROLES[d.role].label} harvested${store.trunk ? ` to the trunk (${g.state.trunk.length}/${TRUNK_SLOTS})` : ', carry it to the Charger'} - ${carcassNote(c)}`, 'good')
    g.audio.beep(true)
    g.autosave('harvest')
    return true
  }

  /* ------------------------------- menus ------------------------------- */

  private open(title: string, subtitle: string, items: MenuItem[] | (() => MenuItem[]), footer?: string): void {
    const g = this.g
    g.openMenuMode()
    g.ui.menu.open({ title, subtitle, items, footer })
  }

  openSite(s: Site): void {
    const g = this.g
    if (g.mode !== 'play') return
    if (s.kind === 'garage') {
      if (g.occupied && g.occupied !== g.charger) {
        g.ui.toast('Only the Charger can be customised', 'bad')
        return
      }
      g.enterGarage()
      return
    }
    const hour = g.state.time
    if (!isOpen(s.kind, hour)) {
      const [a, b] = OPEN_HOURS[s.kind]
      g.ui.toast(`${s.name} is closed. Open ${fmtClock(a)} to ${fmtClock(b)}`, 'bad')
      return
    }
    switch (s.kind) {
      case 'coffee':
        this.coffeeMenu(s)
        break
      case 'school':
        this.cafeteriaMenu(s)
        break
      case 'shop':
        this.shopMenu(s)
        break
      case 'butcher':
        this.butcherMenu(s)
        break
      case 'dealer':
        this.dealerMenu(s)
        break
      case 'military':
        this.militaryMenu(s)
        break
    }
  }

  private coffeeMenu(s: Site): void {
    const g = this.g
    this.open(s.name, 'Counter. Drinking is instant.', () =>
      COFFEE_ITEMS.map((c) => ({
        label: c.label,
        right: fmtEUR(c.price),
        sub: c.note,
        disabled: g.state.cash < c.price,
        onSelect: () => {
          g.eco.buyCoffee(c.id)
          return 'keep'
        },
      })),
    )
  }

  private cafeteriaMenu(s: Site): void {
    const g = this.g
    this.open(`${s.name} cafeteria`, 'Vending only. Open campus, no staff to talk to.', () => [
      {
        label: CAFETERIA_ITEM.label,
        right: fmtEUR(CAFETERIA_ITEM.price),
        sub: CAFETERIA_ITEM.note,
        disabled: g.state.cash < CAFETERIA_ITEM.price,
        onSelect: () => {
          g.eco.buyCoffee('cafeteria')
          return 'keep'
        },
      },
    ])
  }

  private shopMenu(s: Site): void {
    const g = this.g
    const owned = (id: string): string => {
      const st = g.state
      if (id === 'jacket') return st.clothing.torso ? 'Wearing' : ''
      if (id === 'boots') return st.clothing.feet ? 'Wearing' : ''
      if (id === 'cap') return st.clothing.head ? 'Wearing' : ''
      if (id === 'call') return st.deerCall ? 'Owned' : ''
      if (id === 'liner') return st.liner ? 'Fitted' : ''
      if (id === 'bandage') return st.bandages ? `Have ${st.bandages}/5` : ''
      if (id === 'scent') return st.scentLeft > 0 ? `${Math.ceil(st.scentLeft / 60)} min left` : ''
      return ''
    }
    this.open(s.name, 'Clothing is cosmetic. Hunting supplies are functional.', () =>
      SHOP_ITEMS.map((i) => ({
        label: i.label,
        right: owned(i.id) ? `${owned(i.id)}  ${fmtEUR(i.price)}` : fmtEUR(i.price),
        sub: i.note,
        disabled: g.state.cash < i.price,
        onSelect: () => {
          g.eco.buyShop(i.id)
          return 'keep'
        },
      })),
    )
  }

  private militaryMenu(s: Site): void {
    const g = this.g
    this.open(s.name, 'Surplus counter. Weapons you buy are equipped at once.', () =>
      MILITARY_ITEMS.map((i) => {
        const st = g.state
        let extra = ''
        if (i.id === 'scout' || i.id === 'heavy' || i.id === 'shotgun' || i.id === 'pistol') extra = st.weapons.some((w) => w.id === i.id) ? 'Owned  ' : ''
        if (i.id === 'vest' && st.vest) extra = 'Worn  '
        return {
          label: i.label,
          right: `${extra}${fmtEUR(i.price)}`,
          sub: i.note,
          disabled: st.cash < i.price,
          onSelect: () => {
            g.eco.buyMilitary(i.id)
            return 'keep'
          },
        }
      }),
    )
  }

  private dealerMenu(s: Site): void {
    const g = this.g
    const cars = DEALER_CARS.filter((c) => c.dealer === s.dealer)
    this.open(
      s.name,
      'Cars bought here wait in the parking row. They cannot carry carcasses and are not customised.',
      () => {
        const out: MenuItem[] = []
        for (const c of cars) {
          const owned = g.state.owned.some((o) => o.id === c.id)
          out.push({
            label: `Buy ${c.label}`,
            right: owned ? 'Owned' : fmtEUR(c.price),
            sub: c.role,
            disabled: owned || g.state.cash < c.price,
            onSelect: () => {
              g.eco.buyDealerCar(c.id)
              return 'keep'
            },
          })
          out.push({
            label: `Test drive ${c.label}`,
            right: `free, ${TEST_DRIVE_SECONDS} s`,
            sub: 'Insurance covers crashes. You return to the lot afterwards.',
            onSelect: () => {
              g.startTestDrive(c.id, s)
              return 'close'
            },
          })
        }
        return out
      },
    )
  }

  private butcherMenu(s: Site): void {
    const g = this.g
    this.open(
      s.name,
      'The only counter in Costa Lucena that buys deer.',
      () => {
        const list = g.eco.sellableCarcasses()
        const out: MenuItem[] = []
        if (list.length === 0) {
          out.push({ label: 'Nothing to sell', sub: 'Trunk carcasses count when the Charger is parked within 30 m. A carried one counts always.', disabled: true })
          return out
        }
        const total = list.reduce((a, e) => a + e.c.payout, 0)
        out.push({
          label: `Sell all (${list.length})`,
          right: fmtEUR(total),
          onSelect: () => {
            g.eco.sellCarcasses('all')
            return 'keep'
          },
        })
        for (const e of list) {
          out.push({
            label: `${carcassLabel(e.c)} (${e.where})`,
            right: fmtEUR(e.c.payout),
            sub: `Base ${fmtEUR(e.c.base)}: ${carcassNote(e.c)}`,
            onSelect: () => {
              g.eco.sellCarcasses([e.c.id])
              return 'keep'
            },
          })
        }
        return out
      },
      'W/S to move, Enter or E to sell, Esc to leave',
    )
  }

  openTrunk(): void {
    const g = this.g
    this.open(
      `Charger trunk ${g.state.trunk.length}/${TRUNK_SLOTS}`,
      'Hold Enter or E on a carcass to abandon it. Abandoned meat is worth nothing.',
      () => {
        const out: MenuItem[] = []
        const s = g.state
        if (s.carried) {
          out.push({
            label: `Load ${carcassLabel(s.carried)} from your arms`,
            right: s.trunk.length >= TRUNK_SLOTS ? 'Trunk full' : 'Load',
            disabled: s.trunk.length >= TRUNK_SLOTS,
            onSelect: () => {
              this.loadCarried()
              return 'keep'
            },
          })
        }
        for (const c of s.trunk) {
          out.push({
            label: carcassLabel(c),
            right: fmtEUR(c.payout),
            sub: `${carcassNote(c)}. Hold to abandon`,
            holdMs: 1500,
            danger: true,
            onSelect: () => {
              g.state.trunk = g.state.trunk.filter((x) => x.id !== c.id)
              g.ui.toast('Carcass abandoned', 'bad')
              g.autosave('abandon')
              return 'keep'
            },
          })
        }
        if (out.length === 0) out.push({ label: 'The trunk is empty', disabled: true })
        return out
      },
    )
  }

  weaponName(id: keyof typeof WEAPONS): string {
    return WEAPONS[id].name
  }
}
