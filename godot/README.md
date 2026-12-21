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
