import type { Game } from './game'
import { CAFETERIA_ITEM, COFFEE_ITEMS, DEALER_CARS, DealerCarId, MILITARY_ITEMS, MilitaryId, REPAIR_BODY, REPAIR_ENGINE, SHOP_ITEMS, WEAPONS, WeaponId, isOpen, fmtEUR } from './data'
import { Carcass } from './state'

export interface Result {
  ok: boolean
  msg: string
}

export class Economy {
  g: Game

  constructor(g: Game) {
    this.g = g
  }

  private fail(msg: string): Result {
    this.g.ui.toast(msg, 'bad')
    this.g.audio.beep(false)
    return { ok: false, msg }
  }

  private done(msg: string): Result {
    this.g.ui.toast(msg, 'good')
    this.g.audio.beep(true)
    return { ok: true, msg }
  }

  spend(price: number): boolean {
    const s = this.g.state
    if (price < 0 || s.cash < price) return false
    s.cash -= price
    return true
  }

  buyCoffee(id: string): Result {
    const g = this.g
    const item = id === 'cafeteria' ? CAFETERIA_ITEM : COFFEE_ITEMS.find((c) => c.id === id)
    if (!item) return this.fail('Unknown item')
    if (id === 'cafeteria' && !isOpen('school', g.state.time)) return this.fail('The cafeteria is closed')
    if (g.state.cash < item.price) return this.fail('Not enough cash')
    this.spend(item.price)
    g.player.stamina = Math.min(100, g.player.stamina + item.stamina)
    if (item.health && g.player.health < g.player.maxHealth) g.player.heal(item.health)
    g.autosave('purchase')
    return this.done(`${item.label}: ${item.note}`)
  }

  buyShop(id: string): Result {
    const g = this.g
    const s = g.state
    const item = SHOP_ITEMS.find((i) => i.id === id)
    if (!item) return this.fail('Unknown item')
    if (s.cash < item.price) return this.fail('Not enough cash')
    switch (item.kind) {
      case 'torso':
        s.clothing.torso = true
        break
      case 'feet':
        s.clothing.feet = true
        break
      case 'head':
        s.clothing.head = true
        break
      case 'bandage':
        if (s.bandages >= 5) return this.fail('You can carry 5 bandages')
        s.bandages++
        break
      case 'call':
        if (s.deerCall) return this.fail('You already own a deer call')
        s.deerCall = true
        break
      case 'scent':
        s.scentLeft = 600
        break
      case 'liner':
        if (s.liner) return this.fail('The liner is already fitted')
        s.liner = true
        break
    }
    this.spend(item.price)
    g.player.rig.setClothes(s.clothing)
    g.autosave('purchase')
    return this.done(`Bought ${item.label}`)
  }

  currentRifle(): boolean {
    const c = this.g.state.current
    return c === 'rifle' || c === 'scout' || c === 'heavy'
  }

  buyMilitary(id: MilitaryId): Result {
    const g = this.g
    const s = g.state
    const item = MILITARY_ITEMS.find((i) => i.id === id)
    if (!item) return this.fail('Unknown item')
    if (!isOpen('military', s.time)) return this.fail('The store is closed')
    if (s.cash < item.price) return this.fail('Not enough cash')
    switch (id) {
      case 'ammo_h':
        s.reserve.hunting += 20
        break
      case 'ammo_m':
        s.reserve.marksman += 10
        break
      case 'scope4':
      case 'scope8': {
        if (!this.currentRifle()) return this.fail('Equip a rifle first')
        const w = s.weapons.find((x) => x.id === s.current)!
        const lvl = id === 'scope4' ? 4 : 8
        if (w.scope >= lvl) return this.fail(w.scope === lvl ? 'Scope already fitted' : 'A better scope is fitted')
        w.scope = lvl as 4 | 8
        g.refreshWeaponMesh()
        break
      }
      case 'scout':
      case 'heavy':
      case 'shotgun':
      case 'pistol': {
        const wid = id as WeaponId
        if (s.weapons.some((w) => w.id === wid)) return this.fail('You already own that weapon')
        s.weapons.push({ id: wid, mag: 0, scope: 0 })
        s.current = wid
        g.refreshWeaponMesh()
        break
      }
      case 'vest':
        if (s.vest) return this.fail('You already wear a vest')
        s.vest = true
        g.player.health = Math.min(150, g.player.health + 50)
        break
    }
    this.spend(item.price)
    g.autosave('purchase')
    return this.done(`Bought ${item.label}`)
  }

  buyDealerCar(id: DealerCarId): Result {
    const g = this.g
    const s = g.state
    const car = DEALER_CARS.find((c) => c.id === id)
    if (!car) return this.fail('Unknown car')
    if (!isOpen('dealer', s.time)) return this.fail('The dealership is closed')
    if (s.owned.some((o) => o.id === id)) return this.fail('You already own that car')
    if (s.cash < car.price) return this.fail('Not enough cash')
    const slot = g.world.parking[id]
    this.spend(car.price)
    s.owned.push({ id, x: slot.x, z: slot.z, yaw: slot.yaw })
    g.spawnOwned(id, slot.x, slot.z, slot.yaw)
    g.autosave('purchase')
    return this.done(`${car.label} is yours. It waits in the parking row.`)
  }

  repair(): Result {
    const g = this.g
    const c = g.charger
    const damaged = c.body > 0.5 || c.engine < 100
    if (!damaged) return this.fail('The Charger has no damage')
    const price = c.engine <= 0 ? REPAIR_ENGINE : REPAIR_BODY
    if (g.state.cash < price) return this.fail('Not enough cash')
    this.spend(price)
    c.body = 0
    c.engine = 100
    c.charger.setDamage(0, 100)
    g.autosave('purchase')
    return this.done(`Repaired for ${fmtEUR(price)}`)
  }

  private credit(amount: number): void {
    this.g.state.cash += Math.max(0, Math.floor(amount))
  }

  sellableCarcasses(): Array<{ c: Carcass; where: 'trunk' | 'carried' }> {
    const g = this.g
    const out: Array<{ c: Carcass; where: 'trunk' | 'carried' }> = []
    if (g.state.carried) out.push({ c: g.state.carried, where: 'carried' })
    const site = g.world.siteById('butcher')
    if (site && Math.hypot(g.charger.x - site.x, g.charger.z - site.z) < 30) for (const c of g.state.trunk) out.push({ c, where: 'trunk' })
    return out
  }

  sellCarcasses(ids: number[] | 'all'): { sold: number; total: number } {
    const g = this.g
    const list = this.sellableCarcasses().filter((e) => ids === 'all' || ids.includes(e.c.id))
    let total = 0
    for (const e of list) {
      total += e.c.payout
      if (e.where === 'carried') g.state.carried = null
      else g.state.trunk = g.state.trunk.filter((c) => c.id !== e.c.id)
    }
    if (list.length === 0) {
      this.fail('Nothing to sell here')
      return { sold: 0, total: 0 }
    }
    this.credit(total)
    g.autosave('sale')
    this.done(`Sold ${list.length} for ${fmtEUR(total)}`)
    return { sold: list.length, total }
  }

  arrestLoss(): number {
    const cash = this.g.state.cash
    if (cash < 100) return 0
    const loss = Math.floor(cash * 0.1)
    this.g.state.cash -= loss
    return loss
  }

  weaponLine(id: WeaponId): string {
    return WEAPONS[id].name
  }
}
