# Luke

A playable 3D prototype of the *Luke* game design: an open map with six districts, Luke on foot, the Charger R/T Hellride, deer hunting, a butcher, a garage with a parts catalogue, four dealership cars, a heat system and one save slot.

TypeScript, Vite and Three.js. No React. Keyboard and mouse. Runs locally in one page.

## Run it

Requires Node.js 20.19 or newer.

```sh
npm install
npm run dev
```

Open <http://127.0.0.1:5173/>. Click **New Game** (or **Continue** if a save exists), then click the canvas to capture the mouse.

```sh
npm run build
```

`npm run build` type-checks the code with `tsc --noEmit` and writes the production bundle to `dist/`. `npm run preview` serves that bundle at <http://127.0.0.1:4173/>.

## Controls

On foot

| Key | Action |
| --- | --- |
| W A S D | Move (forward is where Luke and the camera face) |
| Mouse | Turn and look |
| Shift | Sprint (drains stamina) |
| Ctrl or X | Crouch (slower) |
| Left mouse | Fire |
| Right mouse | Aim down the scope |
| R | Reload |
| Tab, or 1 to 5 | Weapon wheel |
| H | Use a bandage |
| C | Deer call |
| E | Interact: shops, doors, menus. Hold E for 4 s to harvest a carcass |
| F | Enter or leave the Charger or a dealership car |
| G | Drop a carried carcass |
| M | Map |
| Esc | Pause |

Driving: W throttle, S brake then reverse, A and D steer, Space handbrake. The chase camera sits behind the car and looks along the nose, not along the velocity.

Menus are driven with the mouse or the keys printed on screen.

## What is in it

- Map of about 1000 m with six districts, three schools, five coffee shops, three shops, one butcher, two dealerships, two military stores, the garage and three hunting zones (Low Pines, Ridge Line, High Cedar).
- Cash starts at 5000 EUR. **The butcher at Verde General is the only way to earn cash.** Everything else only spends it.
- Garage with an orbiting camera, five part categories, preview, buy, stat deltas that feed the driving model, a shake when cash is short, and a 90 s test drive.
- Deer hunting: wounded animals pay 60%, fleeing animals 80%, both 48%. Harvest by holding E for 4 s. The Charger trunk holds 4 carcasses; dealership cars hold none.
- Heat 0 to 3. A rifle shot inside a hunting zone raises no heat; a shot on a city street raises heat to at least 2. Arrest or death by police respawns Luke at the garage with 10% of cash lost, rounded down, with no loss under 100 EUR.
- One `localStorage` save slot (`luke.save.v1`). It autosaves on purchase, sale, harvest, entering the garage, death and every 60 s. New Game wipes it after a confirmation.

## Art

At start-up the game fetches `/art/theme.json` and the textures it names (`public/art/`). If a file is missing or fails to load, the game falls back to flat colours. Art never blocks boot. All geometry (Luke, the Charger, the deer, buildings) is built in code from boxes and primitives, and the PNG sheets are mapped onto it.

## Where things live

`src/` holds the game: `game.ts` (loop, modes, camera, lighting, HUD), `world.ts` and `sites.ts` (map and sites), `vehicle.ts` and `physics.ts` (driving model), `garage.ts` and `data.ts` (catalogue), `deer.ts`, `combat.ts`, `police.ts`, `economy.ts`, `interact.ts`, `state.ts` (save/load), `models_car.ts` and `models_char.ts` (procedural models), `art.ts` (theme and texture loading) and `frame.ts` (coordinate-frame self-check run at boot).

Frame: Y up, right-handed, Three.js. The Charger nose is local -Z; positive yaw turns the car left. North is -Z.

## Interpretations and known deviations

- The three hunting-zone sizes in the spec (180, 220 and 160 m) are read as diameters.
- The butcher is a separate counter building next to Verde General, which only sells to the butcher.
- A newly bought weapon starts with an empty magazine. The pistol and shotgun use the hunting ammo type.
- Scent cover applies immediately. There is no terrain height or fall damage.
- The Charger is returned to the garage after a police arrest and after a garage test drive. After you leave the garage it stays in its bay until you drive it out.
- A test drive restores the car's damage to what it was before.
- The spec's stacking rules cap a fully built Charger at about 696 kW, 0 to 100 km/h in 3.2 s and a top speed near 294 km/h, not the spec's "about 778 kW / 320 km/h" ceiling. The stock car measures 0 to 100 km/h in 3.7 s and 100 to 0 km/h in 42 m. These are measured numbers from the shipped driving model.
- The Charger's damaged-engine stages change driving behaviour but show no smoke yet.
