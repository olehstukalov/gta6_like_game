import { CarConfig, DealerCarId, DeerRole, START_CASH, WeaponId, defaultConfig, cloneConfig } from './data'

export interface Carcass {
  id: number
  role: DeerRole
  base: number
  pct: number
  payout: number
  wounded: boolean
  fled: boolean
  shotgun: boolean
  zone: string
}

export interface OwnedCar {
  id: DealerCarId
  x: number
  z: number
  yaw: number
}

export interface WeaponState {
  id: WeaponId
  mag: number
  scope: 0 | 4 | 8
}

export interface GameState {
  cash: number
  cfg: CarConfig
  owned: OwnedCar[]
  weapons: WeaponState[]
  current: WeaponId | null
  reserve: { hunting: number; marksman: number }
  clothing: { torso: boolean; feet: boolean; head: boolean }
  bandages: number
  deerCall: boolean
  scentLeft: number
  liner: boolean
  vest: boolean
  trunk: Carcass[]
  carried: Carcass | null
  time: number
  heat: number
  pos: { x: number; z: number; yaw: number }
  charger: { x: number; z: number; yaw: number; body: number; engine: number }
  nextId: number
}

export const SAVE_KEY = 'luke.save.v1'

export function newState(start: { x: number; z: number; yaw: number }, bay: { x: number; z: number; yaw: number }): GameState {
  return {
    cash: START_CASH,
    cfg: defaultConfig(),
    owned: [],
    weapons: [{ id: 'rifle', mag: 20, scope: 0 }],
    current: 'rifle',
    reserve: { hunting: 0, marksman: 0 },
    clothing: { torso: false, feet: false, head: false },
    bandages: 0,
    deerCall: false,
    scentLeft: 0,
    liner: false,
    vest: false,
    trunk: [],
    carried: null,
    time: 9,
    heat: 0,
    pos: { ...start },
    charger: { x: bay.x, z: bay.z, yaw: bay.yaw, body: 0, engine: 100 },
    nextId: 1,
  }
}

export function cloneState(s: GameState): GameState {
  return JSON.parse(JSON.stringify(s)) as GameState
}

export function hasSave(): boolean {
  try {
    return !!localStorage.getItem(SAVE_KEY)
  } catch {
    return false
  }
}

export function loadSave(): GameState | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { v: number; state: GameState }
    if (!parsed || parsed.v !== 1 || !parsed.state) return null
    const st = parsed.state
    if (typeof st.cash !== 'number' || !st.cfg || !Array.isArray(st.trunk)) return null
    st.cfg = { ...defaultConfig(), ...st.cfg, perf: { ...defaultConfig().perf, ...st.cfg.perf }, body: { ...defaultConfig().body, ...st.cfg.body }, wheels: { ...defaultConfig().wheels, ...st.cfg.wheels }, paint: { ...defaultConfig().paint, ...st.cfg.paint }, interior: { ...defaultConfig().interior, ...st.cfg.interior } }
    return st
  } catch {
    return null
  }
}

export function writeSave(s: GameState): boolean {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 1, state: s }))
    return true
  } catch {
    return false
  }
}

export function wipeSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY)
  } catch {
    /* ignored */
  }
}

export function cloneCfg(c: CarConfig): CarConfig {
  return cloneConfig(c)
}
