# Luke — Godot 4.7.2 port

Run: `godot/run.sh` (Metal on Apple Silicon, Vulkan/MoltenVK on Intel).
Keys: WASD move · Shift run · Space jump · mouse look · E interact · Esc release mouse.

## Iterations
1. **City on foot** — the real Costa Lucena (exported from the web game), Luke walking, 50 000 EUR, site prompts.
2. **Charger** — the Hellride (exported from the web model) in the garage. E at the door: the door opens, only then Luke gets in. WASD drive, Space handbrake, E to get out (below 8 km/h). Scripted check: `godot/run.sh -- --selftest`.
3. **Deer hunting** — 30 deer in the three zones (Low Pines, Ridge Line, High Cedar). Mouse: left fire, right aim, R reload (rifle 20 rounds, 60 reserve). Hold E at a carcass to harvest it (doe 220, young buck 360, mature 520, trophy 1100 EUR), E at the Charger to load the 4-slot trunk, E at the butcher (Verde Reach) to sell. Scripted check: `godot/run.sh -- --hunttest`.
4. **Shops, garage, save** — E at a shop opens its menu: coffee shops and school cafeterias (sprint boost), shops (bandages, deer call, scent, cosmetics), military stores (ammo; other weapons are purchasable but not usable yet), dealerships (browse only). E at the garage (with the Charger in the bay) opens the tuning menu: 17 performance parts that really change kW / mass / grip / braking / top speed, and 12 paint colours (the car and its door repaint live). The camera orbits the car while the garage menu is open. Progress auto-saves to `user://save.json` (cash, trunk, ammo, parts, paint, items). Checks: `--shoptest`, `--menu=garage`.
5. **Traffic, car theft, wanted level** — 16 AI cars (hatch, sedan, sport, pickup, with drivers) follow the road network, keep a lane, turn at junctions and brake for obstacles. Walk up to any car and press E: the door opens, the driver is pulled out (dead or alive; the living one runs off), then Luke gets in; theft gives 1 star. Shooting a driver through the cabin kills them (blood, 5 stars). Stars fade after 60 s out of trouble. Check: `--traffictest`.
6. **Police** — stars bring patrol cars (1 at ★, 2 at ★★–★★★, 3 at ★★★★+) that follow the roads to you, with sirens. When you are slow or on foot near them, two officers get out and run to arrest you (10% fine, back to the garage); from ★★★ they also shoot, and a helicopter with a spotlight circles (two at ★★★★★). Luke has health (death respawns at the garage, −5% cash, H uses a bandage). Check: `--policetest`.
7. **Rocket launcher, fire, explosions** — military stores sell the rocket launcher (6 500 EUR, 50 rockets); 2 equips it, left click fires. A rocket explodes on impact: kills people and drivers nearby, wrecks cars and deer, hurts Luke if he is close. Shooting a car's engine (front of the hood) sets it on fire and it explodes after 10 seconds (killing Luke if he is driving it). Check: `--boomtest`.

## City data
`godot/world/costa_lucena.glb` + `world.json` are generated from the web game's world by
`node tools/export_world.mjs` (needs the Vite dev server on :5173 and `playwright-core`).

## Export targets (Project > Export, needs 4.7.2 export templates)
1. macOS Apple Silicon — `arm64`.
2. macOS Intel — `x86_64`, minimum macOS 11.0.

## Debug flags
`godot/run.sh -- --shot=/tmp/a.png --at=50,-100 --yaw=3.14 --pitch=-0.25 --dist=5.5` saves a screenshot and quits.

### First-person controls

The game starts at eye level. V toggles the chase camera. Hold the right mouse button to look through the rifle sight, use the left button to fire, and R to reload. E opens the door and seats Luke once it opens. The cockpit follows steering and recenters after mouse look. Press E below 8 km/h to get out.

The outdoor panorama is [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) from Poly Haven, CC0. Footsteps are from the project's browser audio library. Engine and weapon effects are synthesized.

### Environment materials

The scene uses [Poly Haven](https://polyhaven.com/license) CC0 materials. The source asset IDs are asphalt_02, concrete_pavement, concrete_floor_02, concrete_slab_wall, forest_floor, fine_grained_wood, brown_leather and metal_plate. The tree geometry is procedural, using pine_tree_01 bark and a branch from the fir_tree_01 atlas. The static city export's mesh names in detail/streets.gd identify material batches. Review those names if re-exporting the city.

### Handling checks

Run `./run.sh --headless --fixed-fps 60 --script res://handling_test.gd` from godot/. The test compares acceleration, stopping distance, reversing and slip with 60 and 120 motion updates per second, then checks a physical collision between a Charger and a hatchback. Hold S through a complete stop to reverse. Space applies the handbrake. Off-road grip is reduced in the northern forest.

### Jobs and navigation

Press J while standing or stopped to pick an optional job. The minimap is north-up. Gold indicates the direction of your objective, mint marks the Charger and red marks nearby police. Guidance is straight-line, not road routing.

- Low Pines and Ridge Line are suggested hunting grounds. The butcher pays one bonus per accepted order for the requested animal. Walk slowly with Ctrl to avoid alarming deer. Carry a carcass on foot or load it with E. Park within 24 m of Luke at the butcher to sell cargo from the trunk.
- The Harbour Circuit starts on the road outside the garage. Cross the start in the Charger and pass eight gates in order. Hard collisions cost three seconds. Exiting ends the run. Orders, trunk cargo and the best completed time are saved. Active time trials restart from the board.
- Run `./run.sh --headless --script res://jobs_test.gd` to check order payout, proximity, gates, penalties and cancellation.

## Iteration 8 — airport, aircraft, tanks (implemented, not yet play-tested)
- `aircraft.gd`: light plane, airliner, helicopter, military jet; each has a pilot. Open the door (E), pilot is pulled out (even if dead), then fly: Shift/Ctrl throttle, W/S pitch, A/D bank (helicopter: Space/Ctrl climb/descend, W/S forward/back, A/D turn, Shift boost). Brake with Space on the ground.
- Shooting the cockpit glass kills the pilot; airborne aircraft crashes and explodes, parked ones burn then explode. Rockets destroy aircraft.
- `airport.gd`: Lucena International east of the city (runway z=170, x 700–1450), terminal, tower, hangars, military section with jets and heli, circling airliner/jet/light plane. Fort Lucena: 4 tanks plus a military helicopter on the pad.
- `tank.gd`: stealable (3 stars), drivable, turret follows the camera, LMB fires the cannon (explosion at the aim point, 5 stars).

## Iteration 9 — new marques, dealer purchases, island towns (implemented, not yet play-tested)
- `marque.gd`: procedural Kestrel (long sports sedan), Lumen (electric hatch), Arden (luxury coupe), Nox (mid-engine supercar) in the colours from `art/marques/MARQUES.md`; they appear in traffic and in the dealership.
- Dealerships now sell cars (all 8 models); purchases are delivered near the garage and saved (`owned`).
- `towns.gd`: six towns (Puerto Alba, San Marcos, Monte Rey, Villa Verde, Costa Brava, Pinar) joined to Costa Lucena by highways, with traffic; ground collider extended to 7000 x 5600 m.

## Iteration 10 — pedestrians, all weapons, human voices, tests
- `peds.gd`: 40 sidewalk pedestrians; they panic at gunfire/explosions (scream), die when shot, blasted or run over (2 stars).
- Weapons: 1 rifle, 2 rockets, 3 scout, 4 heavy (marksman rounds), 5 shotgun (8 pellets), 6 pistol - bought at the military store.
- Voices: generated `pain_*`, `scream_*`, `death`, `shout` clips in `sounds/` (`/tmp/gen_voice.py` recipe: formant synthesis).
- Tests: `--newtest` covers marques, dealer purchase, ped shot, shotgun, rocket vs helicopter, tank steal/drive/fire, parked and airborne pilot shot, plane takeoff/cruise/landing. Plus `--selftest --hunttest --shoptest --traffictest --policetest --boomtest` (all pass headless).
- Fixes: town blocks were sitting on the town streets (town traffic could not move); aircraft taxi lanes; double-connect of `exploded` for aircraft.
