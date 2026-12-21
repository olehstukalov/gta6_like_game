// Usage: node tools/export_car.mjs charger [more kinds...]   (Vite dev server must be running on :5173)
import { chromium } from 'playwright-core'
import fs from 'fs'
const kinds = process.argv.slice(2).length ? process.argv.slice(2) : ['charger']
const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--use-gl=angle'] })
const p = await b.newPage({ ignoreHTTPSErrors: true })
p.on('pageerror', (e) => console.log('ERR', String(e)))
await p.goto('https://127.0.0.1:5173/')
await p.waitForFunction(() => window.__luke, null, { timeout: 30000 })
await p.waitForTimeout(2000)
fs.mkdirSync('godot/cars', { recursive: true })
for (const k of kinds) {
  const r = await p.evaluate((kind) => window.__luke.exportCar(kind), k)
  fs.writeFileSync(`godot/cars/${k}.glb`, Buffer.from(r.glb, 'base64'))
  fs.writeFileSync(`godot/cars/${k}.json`, JSON.stringify(r.data))
  console.log(k, fs.statSync(`godot/cars/${k}.glb`).size, JSON.stringify(r.data))
}
await b.close()
