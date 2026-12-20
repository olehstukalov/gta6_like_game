import type { Game } from './game'
import { art } from './art'
import { computeSpec, defaultConfig, cloneConfig, DEALER_CARS, ZONES } from './data'
import { statsFor } from './garage'

export interface LukeDebug {
  game: Game
  step(seconds: number): void
  manual(on: boolean): void
  sites(): Array<{ id: string; kind: string; name: string; x: number; z: number }>
  zones(): Array<{ id: string; name: string; x: number; z: number; r: number }>
  textures(): string[]
  statsFor: typeof statsFor
  computeSpec: typeof computeSpec
  defaultConfig: typeof defaultConfig
  cloneConfig: typeof cloneConfig
  dealerCars: typeof DEALER_CARS
  zoneDefs: typeof ZONES
}

export function installDebug(game: Game): void {
  const api: LukeDebug = {
    game,
    step: (s) => game.advance(s),
    manual: (on) => {
      game.manual = on
    },
    sites: () => game.world.sites.map((s) => ({ id: s.id, kind: s.kind, name: s.name, x: s.x, z: s.z })),
    zones: () => ZONES.map((z) => ({ id: z.id, name: z.name, x: z.x, z: z.z, r: z.r })),
    textures: () => Object.keys(art.textures),
    statsFor,
    computeSpec,
    defaultConfig,
    cloneConfig,
    dealerCars: DEALER_CARS,
    zoneDefs: ZONES,
  }
  ;(window as unknown as { __luke: LukeDebug }).__luke = api
}
