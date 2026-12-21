import { chromium } from 'playwright-core'
import fs from 'fs'
const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--use-gl=angle'] })
const p = await b.newPage({ ignoreHTTPSErrors: true })
p.on('pageerror',e=>console.log('ERR',String(e)))
await p.goto('https://127.0.0.1:5173/'); await p.waitForFunction(()=>window.__luke,null,{timeout:30000})
await p.waitForTimeout(3000)
const r = await p.evaluate(()=>window.__luke.exportWorld())
fs.mkdirSync('godot/world',{recursive:true})
fs.writeFileSync('godot/world/costa_lucena.glb', Buffer.from(r.glb,'base64'))
fs.writeFileSync('godot/world/world.json', JSON.stringify(r.data))
console.log(fs.statSync('godot/world/costa_lucena.glb').size, r.data.rects.length, r.data.sites.length)
await b.close()
