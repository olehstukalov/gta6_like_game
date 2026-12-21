import { chromium } from 'playwright-core'
import fs from 'fs'
const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' })
const p = await b.newPage({ ignoreHTTPSErrors: true })
await p.goto('https://127.0.0.1:5173/'); await p.waitForFunction(()=>window.__luke,null,{timeout:30000})
const d = await p.evaluate(async () => { const m = await import('/src/data.ts'); return { perf: m.PERF_PARTS, paint: m.PAINT_COLORS, shop: m.SHOP_ITEMS, military: m.MILITARY_ITEMS, coffee: m.COFFEE_ITEMS, cafeteria: m.CAFETERIA_ITEM, dealers: m.DEALER_CARS, weapons: m.WEAPONS } })
fs.writeFileSync('godot/world/data.json', JSON.stringify(d))
console.log(Object.keys(d), d.perf.length)
await b.close()
