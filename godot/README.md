# Luke — Godot 4.7.2 port

Run: `godot/run.sh` (Metal on Apple Silicon, Vulkan/MoltenVK on Intel).
Keys: WASD move · Shift run · Space jump · mouse look · E interact · Esc release mouse.

## Iterations
1. **City on foot** — the real Costa Lucena (exported from the web game), Luke walking, 50 000 EUR, site prompts.
2. **Charger** — the Hellride (exported from the web model) in the garage. E at the door: the door opens, only then Luke gets in. WASD drive, Space handbrake, E to get out (below 8 km/h). Scripted check: `godot/run.sh -- --selftest`.
3. **Deer hunting** — 30 deer in the three zones (Low Pines, Ridge Line, High Cedar). Mouse: left fire, right aim, R reload (rifle 20 rounds, 60 reserve). Hold E at a carcass to harvest it (doe 220, young buck 360, mature 520, trophy 1100 EUR), E at the Charger to load the 4-slot trunk, E at the butcher (Verde Reach) to sell. Scripted check: `godot/run.sh -- --hunttest`.

## City data
`godot/world/costa_lucena.glb` + `world.json` are generated from the web game's world by
`node tools/export_world.mjs` (needs the Vite dev server on :5173 and `playwright-core`).

## Export targets (Project > Export, needs 4.7.2 export templates)
1. macOS Apple Silicon — `arm64`.
2. macOS Intel — `x86_64`, minimum macOS 11.0.

## Debug flags
`godot/run.sh -- --shot=/tmp/a.png --at=50,-100 --yaw=3.14 --pitch=-0.25 --dist=5.5` saves a screenshot and quits.
