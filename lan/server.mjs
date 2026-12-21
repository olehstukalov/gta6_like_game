import {createServer} from 'node:https'
import {createReadStream,statSync,readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {networkInterfaces,homedir} from 'node:os'
import {WebSocketServer} from 'ws'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const folder='.vite/luke-https/'
mkdirSync(folder,{recursive:true})
const secret=folder+'play-code'
if(!existsSync(secret))writeFileSync(secret,randomBytes(9).toString('base64url'),{mode:0o600})
const pass=readFileSync(secret,'utf8').trim()
const gameKey=randomBytes(24).toString('hex')
const addr=process.env.LAN_IP||networkInterfaces().en0?.find(i=>i.family==='IPv4')?.address
if(!addr)throw Error('Set LAN_IP to the private Wi-Fi address')
const html=readFileSync('lan/play.html')
const app=createServer({key:readFileSync(folder+'server.key'),cert:readFileSync(folder+'server.pem')},(req,res)=>{
 if(req.method==='POST' && req.url==='/mac'){
  const file='dist/Costa-Lucena-Mac.zip'
  if(Number(req.headers['content-length']||Infinity)>256){res.writeHead(413);return res.end()}
  let form=''
  req.on('data',data=>form+=data)
  req.on('end',()=>{
   if(new URLSearchParams(form).get('code')!==pass){res.writeHead(403);return res.end('Incorrect access code')}
   if(!existsSync(file)){res.writeHead(404);return res.end('Mac download not built')}
   res.writeHead(200,{'Content-Type':'application/zip','Content-Length':statSync(file).size,'Content-Disposition':'attachment; filename="Costa-Lucena-Mac.zip"','Cache-Control':'no-store'})
   createReadStream(file).pipe(res)
  })
  return
 }
 if(req.url!=='/'){res.writeHead(404);return res.end()}
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY'})
 res.end(html)
})
let player,game,child,idle
const clients=new WebSocketServer({server:app,maxPayload:2048,perMessageDeflate:false})
const bridge=new WebSocketServer({host:'127.0.0.1',port:18443,maxPayload:3000000})
function start(){
 if(child)return
 child=spawn(process.env.GODOT||homedir()+'/Applications/Godot.app/Contents/MacOS/Godot',
 ['--path','godot','--max-fps','60','--position','40,60','--','--lan'],{stdio:'inherit',env:{...process.env,LUCENA_KEY:gameKey}})
 child.once('exit',()=>{child=null;player?.close(1011,'Game stopped')})
}
bridge.on('connection',(ws,req)=>{
 if(req.url!=='/'+gameKey||game||req.headers.origin)return ws.terminate()
 game=ws
 ws.on('message',(data,binary)=>{
  if(player?.readyState===1 && player.bufferedAmount<350000)player.send(data,{binary})
 })
 ws.on('close',()=>{game=null})
})
function send(cmd){if(game?.readyState===1)game.send(JSON.stringify(cmd))}
clients.on('connection',(ws,req)=>{
 if(req.headers.origin!=='https://'+req.headers.host||req.url!='/play')return ws.terminate()
 const timer=setTimeout(()=>ws.terminate(),5000)
 ws.once('message',raw=>{
  clearTimeout(timer)
  if(raw.toString()!==pass)return ws.close(4003,'Incorrect access code')
  if(player)return ws.close(4004,'A player is already connected')
  player=ws
  clearTimeout(idle)
  start()
  ws.send('loading')
  let alive=true
  ws.on('pong',()=>alive=true)
  const check=setInterval(()=>{if(!alive)return ws.terminate();alive=false;ws.ping()},4000)
  ws.on('message',raw=>{
   let m
   try{m=JSON.parse(raw.toString())}catch{return}
   if(!Array.isArray(m)||m.length>5||!m.every(Number.isFinite)||m.some(n=>Math.abs(n)>4096))return
   if(m.length===4 && [0,1,2,3,4].includes(m[0]))send(m)
  })
  ws.once('close',()=>{
   clearInterval(check)
   player=null
   send([4,0,0,0])
   idle=setTimeout(()=>{if(!player)child?.kill()},30000)
  })
 })
})
app.listen(8443,addr,()=>console.log('LAN play https://'+addr+':8443/'))
function stop(){child?.kill();process.exit()}
process.on('SIGTERM',stop)
process.on('SIGINT',stop)
