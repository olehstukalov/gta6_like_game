export const START_CASH = 5000
export const GAME_HOUR_SECONDS = 240
export const MAP_HALF = 500

export function fmtEUR(n: number): string {
  const v = Math.round(n)
  const s = Math.abs(v) >= 10000 ? String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : String(Math.abs(v))
  return `${v < 0 ? '-' : ''}${s} EUR`
}

export function fmtClock(h: number): string {
  const hh = Math.floor(h) % 24
  const mm = Math.floor((h - Math.floor(h)) * 60)
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

export type SiteKind = 'garage' | 'school' | 'coffee' | 'shop' | 'butcher' | 'dealer' | 'military'

export const OPEN_HOURS: Record<SiteKind, [number, number]> = {
  garage: [0, 24],
  school: [8, 16],
  coffee: [7, 22],
  shop: [8, 20],
  butcher: [8, 20],
  dealer: [8, 20],
  military: [8, 20],
}

export function isOpen(kind: SiteKind, hour: number): boolean {
  const [a, b] = OPEN_HOURS[kind]
  return hour >= a && hour < b
}

export type CatName = 'Performance' | 'Body' | 'Wheels' | 'Paint' | 'Interior'
export const CATEGORIES: CatName[] = ['Performance', 'Body', 'Wheels', 'Paint', 'Interior']

export interface CarConfig {
  perf: Record<string, string | null>
  body: Record<string, string>
  wheels: { design: string; size: number; finish: string; owned: string[] }
  paint: { primary: string; secondary: string | null; finish: string; glow: string }
  interior: Record<string, string>
}

export function defaultConfig(): CarConfig {
  return {
    perf: { intake: null, exhaust: null, forced: null, ecu: null, trans: null, susp: null, brakes: null, tires: null, weight: null },
    body: { front: 'stock', rear: 'stock', skirts: 'stock', hood: 'stock', spoiler: 'none', lights: 'stock', wide: 'off' },
    wheels: { design: 'stock', size: 18, finish: 'bare', owned: [] },
    paint: { primary: 'black', secondary: null, finish: 'gloss', glow: 'off' },
    interior: { seats: 'stock', wheel: 'stock', dash: 'stock', cage: 'off' },
  }
}

export function cloneConfig(c: CarConfig): CarConfig {
  return JSON.parse(JSON.stringify(c)) as CarConfig
}

export interface PerfPart {
  id: string
  slot: string
  slotLabel: string
  label: string
  price: number
  kw?: number
  kg?: number
  grip?: number
  brake?: number
  zero?: number
  top?: number
  shift?: number
  loud?: number
  note: string
}

export const PERF_PARTS: PerfPart[] = [
  { id: 'street_filter', slot: 'intake', slotLabel: 'Intake', label: 'Street filter', price: 400, kw: 8, note: '+8 kW' },
  { id: 'race_intake', slot: 'intake', slotLabel: 'Intake', label: 'Race intake', price: 1400, kw: 18, note: '+18 kW' },
  { id: 'catback', slot: 'exhaust', slotLabel: 'Exhaust', label: 'Cat-back', price: 650, kw: 10, loud: 1, note: '+10 kW, louder' },
  { id: 'straight_pipe', slot: 'exhaust', slotLabel: 'Exhaust', label: 'Straight pipe', price: 1800, kw: 16, loud: 2, note: '+16 kW, loudest' },
  { id: 'stage1', slot: 'forced', slotLabel: 'Forced induction', label: 'Stage 1 pulley', price: 4500, kw: 60, note: '+60 kW, grip feels worse until tires' },
  { id: 'stage2', slot: 'forced', slotLabel: 'Forced induction', label: 'Stage 2 blower', price: 12000, kw: 120, note: '+120 kW, replaces stage 1' },
  { id: 'street_tune', slot: 'ecu', slotLabel: 'ECU', label: 'Street tune', price: 900, kw: 12, note: '+12 kW, sharper throttle' },
  { id: 'race_tune', slot: 'ecu', slotLabel: 'ECU', label: 'Race tune', price: 2500, kw: 22, note: '+22 kW, replaces street tune' },
  { id: 'short_shifter', slot: 'trans', slotLabel: 'Transmission', label: 'Short shifter', price: 700, shift: 0.5, note: 'Faster gear changes, same ratios' },
  { id: 'race_gearbox', slot: 'trans', slotLabel: 'Transmission', label: 'Race gearbox', price: 3600, zero: -0.15, top: -8, shift: 0.35, note: '0-100 improved 0.15 s, top speed -8 km/h' },
  { id: 'sport_springs', slot: 'susp', slotLabel: 'Suspension', label: 'Sport springs', price: 1100, grip: 0.03, note: 'Less body roll, grip +0.03' },
  { id: 'coilover', slot: 'susp', slotLabel: 'Suspension', label: 'Coilover kit', price: 3200, grip: 0.05, note: 'Grip +0.05, replaces sport springs' },
  { id: 'slotted', slot: 'brakes', slotLabel: 'Brakes', label: 'Slotted rotors', price: 800, brake: -4, note: '100-0 distance -4 m' },
  { id: 'big_brake', slot: 'brakes', slotLabel: 'Brakes', label: 'Big brake kit', price: 2400, brake: -9, note: '100-0 distance -9 m, replaces slotted' },
  { id: 'street_tires', slot: 'tires', slotLabel: 'Tires', label: 'Street performance', price: 900, grip: 0.06, note: 'Grip +0.06' },
  { id: 'slick_edge', slot: 'tires', slotLabel: 'Tires', label: 'Slick-edge road', price: 2200, grip: 0.1, note: 'Grip +0.10 dry, -0.04 rain, replaces street' },
  { id: 'cabin_delete', slot: 'weight', slotLabel: 'Weight', label: 'Cabin delete', price: 1500, kg: -40, note: 'Mass -40 kg' },
]

export const PERF_BY_ID: Record<string, PerfPart> = Object.fromEntries(PERF_PARTS.map((p) => [p.id, p]))

export interface BodyOption { id: string; label: string; price: number }
export interface BodySlot { key: string; label: string; options: BodyOption[] }

export const BODY_SLOTS: BodySlot[] = [
  { key: 'front', label: 'Front bumper', options: [{ id: 'stock', label: 'Stock', price: 0 }, { id: 'splitter', label: 'Splitter', price: 800 }, { id: 'chin', label: 'Deep chin', price: 1600 }] },
  { key: 'rear', label: 'Rear bumper', options: [{ id: 'stock', label: 'Stock', price: 0 }, { id: 'diffuser', label: 'Diffuser', price: 900 }] },
  { key: 'skirts', label: 'Skirts', options: [{ id: 'stock', label: 'Stock', price: 0 }, { id: 'blades', label: 'Side blades', price: 700 }] },
  { key: 'hood', label: 'Hood', options: [{ id: 'stock', label: 'Stock', price: 0 }, { id: 'scoop', label: 'Scoop', price: 1000 }, { id: 'vented', label: 'Vented', price: 1400 }] },
  { key: 'spoiler', label: 'Spoiler', options: [{ id: 'none', label: 'None', price: 0 }, { id: 'lip', label: 'Lip', price: 600 }, { id: 'wing', label: 'Wing', price: 1500 }] },
  { key: 'lights', label: 'Headlights', options: [{ id: 'stock', label: 'Stock', price: 0 }, { id: 'dark', label: 'Dark housing', price: 500 }] },
  { key: 'wide', label: 'Widebody', options: [{ id: 'off', label: 'Off', price: 0 }, { id: 'arches', label: 'Bolt-on arches', price: 4000 }] },
]

export const WHEEL_DESIGNS = [
  { id: 'five', label: 'Five-spoke' },
  { id: 'deep', label: 'Deep dish' },
  { id: 'mesh', label: 'Mesh' },
]
export const WHEEL_SIZES = [18, 19, 20]
export const WHEEL_FINISHES = [
  { id: 'bare', label: 'Bare', price: 0 },
  { id: 'black', label: 'Black', price: 200 },
  { id: 'polished', label: 'Polished', price: 350 },
]
export const WHEEL_DESIGN_PRICE = 1200

export const PAINT_COLORS: { id: string; label: string; hex: number }[] = [
  { id: 'black', label: 'Black', hex: 0x0d0e12 },
  { id: 'white', label: 'White', hex: 0xeeeeee },
  { id: 'red', label: 'Red', hex: 0xb3171f },
  { id: 'orange', label: 'Orange', hex: 0xe6641b },
  { id: 'yellow', label: 'Yellow', hex: 0xe8c51c },
  { id: 'green', label: 'Green', hex: 0x2a7d3f },
  { id: 'blue', label: 'Blue', hex: 0x1f56c4 },
  { id: 'navy', label: 'Navy', hex: 0x14264d },
  { id: 'silver', label: 'Silver', hex: 0xb6bcc4 },
  { id: 'grey', label: 'Grey', hex: 0x6b7078 },
  { id: 'brown', label: 'Brown', hex: 0x5a3a22 },
  { id: 'purple', label: 'Midnight purple', hex: 0x2d1b52 },
]
export const PAINT_PRIMARY_PRICE = 400
export const PAINT_SECONDARY_PRICE = 250
export const PAINT_FINISHES = [
  { id: 'gloss', label: 'Gloss', price: 0 },
  { id: 'matte', label: 'Matte', price: 300 },
  { id: 'metallic', label: 'Metallic', price: 500 },
]
export const UNDERGLOW = [
  { id: 'off', label: 'Off', price: 0, hex: 0 },
  { id: 'white', label: 'White', price: 600, hex: 0xffffff },
  { id: 'red', label: 'Red', price: 600, hex: 0xff2a2a },
  { id: 'blue', label: 'Blue', price: 600, hex: 0x2a6aff },
]

export const INTERIOR_SLOTS: BodySlot[] = [
  { key: 'seats', label: 'Seats', options: [{ id: 'stock', label: 'Stock', price: 0 }, { id: 'buckets', label: 'Race buckets', price: 1100 }] },
  { key: 'wheel', label: 'Wheel', options: [{ id: 'stock', label: 'Stock', price: 0 }, { id: 'race', label: 'Small race wheel', price: 400 }] },
  { key: 'dash', label: 'Dash', options: [{ id: 'stock', label: 'Stock', price: 0 }, { id: 'carbon', label: 'Carbon', price: 700 }] },
  { key: 'cage', label: 'Roll cage', options: [{ id: 'off', label: 'Off', price: 0 }, { id: 'half', label: 'Half cage', price: 1300 }] },
]

export interface CarSpec {
  kw: number
  mass: number
  grip: number
  gripWet: number
  brake100: number
  top: number
  launchMul: number
  shiftTime: number
}

export const BASE_KW = 520
export const BASE_MASS = 1760
export const BASE_GRIP = 0.62
export const BASE_BRAKE = 42
export const BASE_TOP = 286
export const GRIP_CAP = 0.95

export function computeSpec(cfg: CarConfig): CarSpec {
  let kw = BASE_KW
  let mass = BASE_MASS
  let grip = BASE_GRIP
  let gripWet = 0
  let brake = BASE_BRAKE
  let topDelta = 0
  let gearbox = false
  let shiftTime = 0.26
  let launchMul = 1
  for (const slot of Object.keys(cfg.perf)) {
    const id = cfg.perf[slot]
    if (!id) continue
    const p = PERF_BY_ID[id]
    if (!p) continue
    kw += p.kw ?? 0
    mass += p.kg ?? 0
    grip += p.grip ?? 0
    brake += p.brake ?? 0
    if (p.id === 'race_gearbox') {
      gearbox = true
      topDelta = p.top ?? 0
      launchMul *= 1.06
      shiftTime = 0.14
    }
    if (p.id === 'short_shifter') shiftTime = 0.16
    if (p.id === 'slick_edge') gripWet = -0.04
    else if (p.id === 'street_tires') gripWet = -0.02
  }
  if (cfg.wheels.size === 20 && cfg.wheels.design !== 'stock') {
    grip += 0.01
    launchMul *= 1.014
  }
  if (!cfg.perf.tires) gripWet = -0.02
  grip = Math.min(GRIP_CAP, grip)
  const top = gearbox ? BASE_TOP + topDelta : BASE_TOP + ((kw - BASE_KW) / 10) * 0.4
  return { kw, mass, grip, gripWet, brake100: brake, top, launchMul, shiftTime }
}

export type WeaponId = 'rifle' | 'scout' | 'heavy' | 'shotgun' | 'pistol'
export type AmmoKind = 'hunting' | 'marksman'

export interface WeaponDef {
  id: WeaponId
  name: string
  mag: number
  ammo: AmmoKind
  vital: number
  cycle: number
  reload: number
  noise: number
  pellets: number
  spread: number
  range: number
  price: number
  slot: number
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  rifle: { id: 'rifle', name: 'Hunting rifle', mag: 20, ammo: 'hunting', vital: 80, cycle: 1.1, reload: 1.6, noise: 0, pellets: 1, spread: 0.0012, range: 400, price: 0, slot: 1 },
  scout: { id: 'scout', name: 'Scout rifle', mag: 20, ammo: 'hunting', vital: 90, cycle: 0.7, reload: 1.4, noise: 0, pellets: 1, spread: 0.001, range: 450, price: 2800, slot: 2 },
  heavy: { id: 'heavy', name: 'Heavy rifle', mag: 10, ammo: 'marksman', vital: 105, cycle: 1.6, reload: 2.2, noise: 60, pellets: 1, spread: 0.0008, range: 600, price: 6400, slot: 3 },
  shotgun: { id: 'shotgun', name: 'Pump shotgun', mag: 8, ammo: 'hunting', vital: 60, cycle: 0.85, reload: 2.0, noise: 0, pellets: 8, spread: 0.035, range: 60, price: 1900, slot: 4 },
  pistol: { id: 'pistol', name: 'Sidearm', mag: 12, ammo: 'hunting', vital: 15, cycle: 0.28, reload: 1.2, noise: 0, pellets: 1, spread: 0.006, range: 120, price: 1100, slot: 5 },
}

export const NON_VITAL_FRACTION = { gut: 0.35, leg: 0.2 }

export type DeerRole = 'doe' | 'young' | 'mature' | 'trophy'

export interface DeerRoleDef {
  id: DeerRole
  label: string
  hp: number
  flee: number
  payout: number
  antler: number
}

export const DEER_ROLES: Record<DeerRole, DeerRoleDef> = {
  doe: { id: 'doe', label: 'Doe', hp: 40, flee: 11, payout: 220, antler: 0 },
  young: { id: 'young', label: 'Young buck', hp: 55, flee: 12, payout: 360, antler: 0.55 },
  mature: { id: 'mature', label: 'Mature buck', hp: 70, flee: 12, payout: 520, antler: 1 },
  trophy: { id: 'trophy', label: 'Trophy buck', hp: 80, flee: 13, payout: 1100, antler: 1.45 },
}

export const PCT_WOUNDED = 60
export const PCT_FLEE = 80
export const PCT_SHOTGUN = 40

export function payoutPct(wounded: boolean, fled: boolean, shotgun: boolean): number {
  let pct = 100
  if (shotgun) pct = (pct * PCT_SHOTGUN) / 100
  else if (wounded) pct = (pct * PCT_WOUNDED) / 100
  if (fled) pct = (pct * PCT_FLEE) / 100
  return pct
}

export function payoutFor(base: number, pct: number): number {
  return Math.round((base * pct) / 100)
}

export interface ZoneDef {
  id: 'low' | 'ridge' | 'cedar'
  name: string
  x: number
  z: number
  r: number
  herd: DeerRole[]
  density: number
}

export const ZONES: ZoneDef[] = [
  { id: 'low', name: 'Low Pines', x: -25, z: -285, r: 90, herd: ['doe', 'doe', 'doe', 'doe', 'young', 'young'], density: 0.35 },
  { id: 'ridge', name: 'Ridge Line', x: 235, z: -335, r: 110, herd: ['doe', 'young', 'young', 'mature', 'mature'], density: 0.3 },
  { id: 'cedar', name: 'High Cedar', x: -230, z: -415, r: 80, herd: ['trophy', 'mature', 'mature', 'mature'], density: 1.7 },
]

export interface CoffeeItem { id: string; label: string; price: number; stamina: number; health?: number; note: string }
export const COFFEE_ITEMS: CoffeeItem[] = [
  { id: 'espresso', label: 'Espresso', price: 4, stamina: 25, note: '+25 stamina' },
  { id: 'large', label: 'Large coffee', price: 7, stamina: 40, health: 10, note: '+40 stamina, +10 health if hurt' },
]
export const CAFETERIA_ITEM: CoffeeItem = { id: 'cafeteria', label: 'Cafeteria coffee', price: 2, stamina: 15, note: '+15 stamina' }

export interface ShopItem { id: string; label: string; price: number; note: string; kind: 'torso' | 'feet' | 'head' | 'bandage' | 'call' | 'scent' | 'liner' }
export const SHOP_ITEMS: ShopItem[] = [
  { id: 'jacket', label: 'Work jacket', price: 120, kind: 'torso', note: 'Cosmetic torso' },
  { id: 'boots', label: 'Boots', price: 80, kind: 'feet', note: 'Cosmetic' },
  { id: 'cap', label: 'Cap', price: 40, kind: 'head', note: 'Cosmetic' },
  { id: 'bandage', label: 'Field bandages', price: 60, kind: 'bandage', note: '+40 health over 2 s, stack to 5 (H)' },
  { id: 'call', label: 'Deer call', price: 250, kind: 'call', note: 'Once per zone visit, pulls grazing deer 30 m in (C)' },
  { id: 'scent', label: 'Scent cover', price: 180, kind: 'scent', note: '10 min, hearing radii x0.5' },
  { id: 'liner', label: 'Spare trunk liner', price: 100, kind: 'liner', note: 'Cosmetic, no extra slots' },
]

export type MilitaryId = 'ammo_h' | 'ammo_m' | 'scope4' | 'scope8' | 'scout' | 'heavy' | 'shotgun' | 'pistol' | 'vest'
export interface MilitaryItem { id: MilitaryId; label: string; price: number; note: string }
export const MILITARY_ITEMS: MilitaryItem[] = [
  { id: 'ammo_h', label: 'Hunting ammo, 20 rounds', price: 80, note: 'Fits the start rifle and the scout rifle' },
  { id: 'ammo_m', label: 'Marksman ammo, 10 rounds', price: 140, note: 'Heavy rifle only' },
  { id: 'scope4', label: '4x scope', price: 700, note: 'Replaces iron sights on the equipped rifle' },
  { id: 'scope8', label: '8x scope', price: 1600, note: 'Replaces 4x' },
  { id: 'scout', label: 'Scout rifle', price: 2800, note: 'Faster bolt, vital damage +10' },
  { id: 'heavy', label: 'Heavy rifle', price: 6400, note: 'Slower, vital damage +25, spooks from farther' },
  { id: 'shotgun', label: 'Pump shotgun', price: 1900, note: 'City defence. Any shotgun kill pays 40%' },
  { id: 'pistol', label: 'Sidearm', price: 1100, note: 'Three shots to a doe vital' },
  { id: 'vest', label: 'Light vest', price: 1500, note: '+50 max health for one life' },
]

export type DealerCarId = 'hatch' | 'sedan' | 'sport' | 'pickup'
export interface DealerCar {
  id: DealerCarId
  dealer: 'sol' | 'norte'
  label: string
  price: number
  role: string
  kw: number
  mass: number
  grip: number
  top: number
  brake100: number
  offroad: boolean
}
export const DEALER_CARS: DealerCar[] = [
  { id: 'hatch', dealer: 'sol', label: 'Compact hatch', price: 18000, role: 'Slow, easy, 4 seats, top speed 175', kw: 80, mass: 1100, grip: 0.58, top: 175, brake100: 44, offroad: false },
  { id: 'sedan', dealer: 'sol', label: 'Family sedan', price: 27000, role: 'Comfortable daily, top speed 210', kw: 120, mass: 1500, grip: 0.6, top: 210, brake100: 43, offroad: false },
  { id: 'sport', dealer: 'norte', label: 'Sport coupe', price: 64000, role: 'Fast, still behind a built Charger, top speed 270', kw: 330, mass: 1400, grip: 0.78, top: 270, brake100: 38, offroad: false },
  { id: 'pickup', dealer: 'norte', label: 'Off-road pickup', price: 36000, role: 'Reaches hunt tracks without damage, no trunk in v1', kw: 150, mass: 2100, grip: 0.62, top: 165, brake100: 46, offroad: true },
]

export const TEST_DRIVE_SECONDS = 90
export const HARVEST_SECONDS = 4
export const TRUNK_SLOTS = 4
export const REPAIR_BODY = 300
export const REPAIR_ENGINE = 900
