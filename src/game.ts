import { BloodEffects } from './blood'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { art, hexToNum } from './art'
import { forwardOf, rightOf } from './frame'
import { Input } from './input'
import { UI, HudData } from './ui'
import { AudioSys } from './audio'
import { tankSpawns, aimTank, fireTank, updateTankFx } from './tanks'
import { initHumanAudio, humanAudio } from './human_audio'
import { World, districtAt, DISTRICT_NAMES, isCity, surfaceAt, zoneAt, Site } from './world'
import { GameState, newState, loadSave, writeSave, wipeSave, cloneState, hasSave } from './state'
import { Player } from './player'
import { Vehicle } from './vehicle'
import { DeerSystem } from './deer'
import { Combat } from './combat'
import { Police } from './police'
import { Ambient } from './ambient'
import { Economy } from './economy'
import { GarageMode } from './garage'
import { MapView } from './mapview'
import { Interact } from './interact'
import { CarInput } from './physics'
import { DealerCarId, GAME_HOUR_SECONDS, TEST_DRIVE_SECONDS, TRUNK_SLOTS, WEAPONS, WeaponDef, WeaponId, fmtClock, isOpen } from './data'
import { worldVelocity, setWorldVelocity } from './physics'

export type Mode = 'title' | 'play' | 'menu' | 'garage' | 'pause' | 'dead' | 'map'

interface TestDrive {
  vehicle: Vehicle
  t: number
  kind: 'charger' | DealerCarId
  returnTo: 'garage' | 'dealer'
  site: Site | null
  saved: { body: number; engine: number } | null
}

const SKY_VERT = `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }`
const SKY_FRAG = `uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; varying vec3 vDir;
void main(){
  float h = clamp(vDir.y, -0.1, 1.0);
  float k = pow(max(h, 0.0), 0.55);
  vec3 c = mix(hor, top, k);
  float s = max(dot(normalize(vDir), sunDir), 0.0);
  c += sunCol * (pow(s, 600.0) * 1.6 + pow(s, 12.0) * 0.18);
  gl_FragColor = vec4(c, 1.0);
}`

const tmpV = new THREE.Vector3()
const tmpV2 = new THREE.Vector3()
const ray = new THREE.Raycaster()

function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

export class Game {
  canvas: HTMLCanvasElement
  renderer: THREE.WebGLRenderer
  scene = new THREE.Scene()
  blood = new BloodEffects(this.scene)
  camera = new THREE.PerspectiveCamera(58, 1, 0.1, 1800)
  input: Input
  ui: UI
  audio = new AudioSys()
  world!: World
  state!: GameState
  player!: Player
  charger!: Vehicle
  vehicles: Vehicle[] = []
  occupied: Vehicle | null = null
  mode: Mode = 'title'
  time = 0
  isNight = false
  deer!: DeerSystem
  combat!: Combat
  police!: Police
  ambient!: Ambient
  eco!: Economy
  garage!: GarageMode
  mapView!: MapView
  interact!: Interact
  aimOrigin = new THREE.Vector3()
  aimDir = new THREE.Vector3(0, 0, -1)
  allowUnlockedFire = false
  testDrive: TestDrive | null = null
  lastSave: GameState | null = null
  daylight = 1
  rain = 0
  rainTarget = 0
  rainAuto = true
  frozen = false
  manual = false
  title: HTMLElement | null = null
  pauseOpen = false

  private sky!: THREE.Mesh
  private skyMat!: THREE.ShaderMaterial
  private hemi!: THREE.HemisphereLight
  private sun!: THREE.DirectionalLight
  private ambLight!: THREE.AmbientLight
  private garageLight!: THREE.PointLight
  private rainLines!: THREE.LineSegments
  private fog = new THREE.Fog(0xc5d4de, 160, 900)
  private last = 0
  private autosaveT = 0
  private minimapT = 0
  private deadT = 0
  private camYaw = 0
  private camInit = false
  private camPos = new THREE.Vector3()
  private chaseOffset = 0
  private banner: string | null = null
  private bannerT = 0
  private wheelOpen = false
  private wheelSel = 0
  private wheelEl: HTMLElement
  private doorHour = -1
  private weatherT = 600
  private titleCam = 0
  private noteUntil = 0
  private lastHud = ''
  shake = 0

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    art.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy())
    this.input = new Input(canvas)
    this.ui = new UI()
    this.ui.menu.getCash = () => this.state.cash
    this.wheelEl = document.createElement('div')
    this.wheelEl.className = 'wheel hud-panel'
    this.wheelEl.style.display = 'none'
    this.ui.hud.append(this.wheelEl)
    this.buildSky()
    this.buildEnvironment()
    this.buildLights()
    this.buildRain()
    this.world = new World()
    this.scene.add(this.world.group)
    this.scene.fog = this.fog
    this.state = newState(this.world.garage.start, this.world.garage.bay)
    this.charger = new Vehicle('charger')
    this.charger.id = 'charger'
    this.addVehicle(this.charger)
    this.player = new Player(this)
    this.deer = new DeerSystem(this)
    this.combat = new Combat(this)
    this.police = new Police(this)
    this.ambient = new Ambient(this)
    this.eco = new Economy(this)
    this.garage = new GarageMode(this)
    this.mapView = new MapView(this)
    this.interact = new Interact(this)
    this.scene.add(this.garageLight)
    this.bindInput()
    window.addEventListener('resize', () => this.resize())
    this.resize()
    art.onTheme(() => this.applyTheme())
    this.applyTheme()
    this.applyState(this.state, true)
    this.updateLighting(0, true)
  }

  private buildSky(): void {
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: {
        top: { value: new THREE.Color(0x8ec6ea) },
        hor: { value: new THREE.Color(0xf2d2a6) },
        sunDir: { value: new THREE.Vector3(0, 1, 0) },
        sunCol: { value: new THREE.Color(0xfff1cc) },
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    })
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 24, 16), this.skyMat)
    this.sky.frustumCulled = false
    this.sky.renderOrder = -10
    this.scene.add(this.sky)
  }

  private buildEnvironment(): void {
    const pm = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.environmentIntensity = 0.5
    pm.dispose()
  }

  private buildLights(): void {
    this.hemi = new THREE.HemisphereLight(0xcfe6f5, 0x6d8a4e, 1.0)
    this.scene.add(this.hemi)
    this.ambLight = new THREE.AmbientLight(0xffffff, 0.12)
    this.scene.add(this.ambLight)
    this.sun = new THREE.DirectionalLight(0xfff1cc, 2.6)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    const sc = this.sun.shadow.camera
    sc.left = -70
    sc.right = 70
    sc.top = 70
    sc.bottom = -70
    sc.near = 10
    sc.far = 420
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.05
    this.scene.add(this.sun)
    this.scene.add(this.sun.target)
    this.garageLight = new THREE.PointLight(0xffe2b0, 0, 26, 1.6)
  }

  private buildRain(): void {
    const n = 1400
    const pos = new Float32Array(n * 6)
    for (let i = 0; i < n; i++) {
      const x = (Math.random() - 0.5) * 70
      const y = Math.random() * 30
      const z = (Math.random() - 0.5) * 70
      pos.set([x, y, z, x - 0.15, y - 1.4, z - 0.05], i * 6)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    this.rainLines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xb8c8d8, transparent: true, opacity: 0.45 }))
    this.rainLines.frustumCulled = false
    this.rainLines.visible = false
    this.scene.add(this.rainLines)
  }

  applyTheme(): void {
    const t = art.theme
    this.renderer.toneMappingExposure = t.exposure
    this.updateLighting(0, true)
  }

  resize(): void {
    const w = window.innerWidth
    const h = window.innerHeight
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  addVehicle(v: Vehicle): void {
    if (this.vehicles.includes(v)) return
    this.vehicles.push(v)
    this.scene.add(v.rig.group)
  }

  removeVehicle(v: Vehicle): void {
    const i = this.vehicles.indexOf(v)
    if (i >= 0) this.vehicles.splice(i, 1)
    this.scene.remove(v.rig.group)
    if (v !== this.charger) v.dispose()
  }

  spawnOwned(id: DealerCarId, x: number, z: number, yaw: number): Vehicle {
    const v = new Vehicle(id)
    v.id = `owned:${id}`
    v.place(x, z, yaw)
    this.addVehicle(v)
    return v
  }

  ownedVehicle(id: DealerCarId): Vehicle | undefined {
    return this.vehicles.find((v) => v.id === `owned:${id}`)
  }

  refreshWeaponMesh(): void {
    const s = this.state
    const w = s.weapons.find((x) => x.id === s.current)
    this.player.rig.setWeapon(s.current, w ? w.scope : 0)
  }

  equip(id: WeaponId): boolean {
    const s = this.state
    if (!s.weapons.some((w) => w.id === id)) return false
    if (s.current === id) return true
    s.current = id
    this.combat.cancelReload()
    this.refreshWeaponMesh()
    this.ui.toast(WEAPONS[id].name)
    return true
  }

  get focus(): { x: number; z: number } {
    return this.occupied ? { x: this.occupied.x, z: this.occupied.z } : { x: this.player.x, z: this.player.z }
  }

  hour(): number {
    return this.state.time
  }

  say(text: string, seconds = 2.5): void {
    this.banner = text
    this.bannerT = seconds
  }

  /* ----------------------------- state ----------------------------- */

  snapshot(): GameState {
    const s = this.state
    if (this.occupied) {
      s.pos = { x: this.occupied.x, z: this.occupied.z, yaw: this.occupied.yaw }
    } else s.pos = { x: this.player.x, z: this.player.z, yaw: this.player.yaw }
    const c = this.charger
    s.charger = { x: c.x, z: c.z, yaw: c.yaw, body: c.body, engine: c.engine }
    for (const o of s.owned) {
      const v = this.ownedVehicle(o.id)
      if (v) {
        o.x = v.x
        o.z = v.z
        o.yaw = v.yaw
      }
    }
    return cloneState(s)
  }

  autosave(reason: string): void {
    if (this.mode === 'title' || this.testDrive || this.player.dead) return
    const snap = this.snapshot()
    this.lastSave = snap
    writeSave(snap)
    this.autosaveT = 0
    void reason
  }

  applyState(st: GameState, fresh = false): void {
    this.state = st
    this.testDrive = null
    this.occupied = null
    for (const v of [...this.vehicles]) if (v !== this.charger) this.removeVehicle(v)
    this.police.cars = []
    this.police.reset()
    this.state.heat = st.heat
    this.charger.body = st.charger.body
    this.charger.engine = st.charger.engine
    this.charger.applyConfig(st.cfg)
    this.charger.charger.setDamage(this.charger.body, this.charger.engine)
    this.charger.place(st.charger.x, st.charger.z, st.charger.yaw)
    this.charger.occupied = false
    for (const o of st.owned) this.spawnOwned(o.id, o.x, o.z, o.yaw)
    this.spawnDisplays()
    this.spawnTanks()
    // Leave the garage driveway clear and avoid cars restored from the save.
    const { cx, cz } = this.world.blocks[2][4]
    const x = cx + 11, z = cz - 44.6
    if (!this.vehicles.some(v => Math.hypot(v.x-x,v.z-z) < 5) && Math.hypot(st.pos.x-x,st.pos.z-z) > 3) {
      const parked = new Vehicle('traffic', 0xb8392e)
      parked.id = 'parked:port'
      parked.place(x,z,-Math.PI/2)
      this.addVehicle(parked)
    }
    const p = this.player
    p.dead = false
    p.rig.setDead(false)
    p.health = p.maxHealth
    p.stamina = 100
    p.healLeft = 0
    p.place(st.pos.x, st.pos.z, st.pos.yaw)
    p.rig.group.visible = true
    p.rig.setClothes(st.clothing)
    this.refreshWeaponMesh()
    this.deer.clear()
    this.deer.away = { low: 0, ridge: 0, cedar: 0 }
    this.deer.spawnAll()
    this.ambient.clear()
    this.blood.clear()
    this.combat.cancelReload()
    this.interact.reset()
    this.doorHour = -1
    this.camInit = false
    if (fresh) this.lastSave = cloneState(st)
  }

  private displayCars: Vehicle[] = []

  spawnTanks(): void {
    for (const t of tankSpawns) {
      const v = new Vehicle('tank', t.paint)
      v.id = `tank:${Math.round(t.x)}:${Math.round(t.z)}`
      v.place(t.x, t.z, t.yaw)
      this.addVehicle(v)
    }
  }

  spawnDisplays(): void {
    for (const v of this.displayCars) this.removeVehicle(v)
    this.displayCars = []
    const pick: Record<string, DealerCarId[]> = { sol: ['hatch', 'sedan'], norte: ['sport', 'pickup'] }
    for (const d of this.world.displays) {
      const kind = pick[d.dealer][d.slot]
      const v = new Vehicle(kind)
      v.id = `display:${kind}`
      v.place(d.x, d.z, d.yaw)
      this.addVehicle(v)
      this.displayCars.push(v)
    }
  }

  isDisplay(v: Vehicle): boolean {
    return v.id.startsWith('display:')
  }

  startNewGame(): void {
    wipeSave()
    const st = newState(this.world.garage.start, this.world.garage.bay)
    this.applyState(st, true)
    this.lastSave = cloneState(st)
    writeSave(this.lastSave)
    this.beginPlay()
  }

  continueGame(): void {
    const st = loadSave()
    if (!st) {
      this.startNewGame()
      return
    }
    this.applyState(st, true)
    this.beginPlay()
  }

  reloadSave(mod?: (st: GameState) => void): void {
    const st = loadSave() ?? (this.lastSave ? cloneState(this.lastSave) : newState(this.world.garage.start, this.world.garage.bay))
    mod?.(st)
    this.applyState(st, true)
  }

  beginPlay(): void {
    this.audio.init()
    if (this.audio.ctx && this.audio.master) initHumanAudio(this.audio.ctx, this.audio.master)
    if (this.title) {
      this.title.remove()
      this.title = null
    }
    this.mode = 'play'
    this.pauseOpen = false
    this.ui.menu.close(true)
    this.input.clear()
    this.input.lock()
  }

  /* ----------------------------- title / pause ----------------------------- */

  showTitle(): void {
    this.mode = 'title'
    this.input.unlock()
    this.ui.menu.close(true)
    if (this.title) this.title.remove()
    const el = document.createElement('div')
    el.className = 'screen'
    const can = hasSave()
    el.innerHTML = `
      <h1>LUKE</h1>
      <h3>COSTA LUCENA</h3>
      <button class="btn" id="t-cont" ${can ? '' : 'disabled'}>Continue</button>
      <button class="btn" id="t-new">New Game</button>
      <div class="keys">WASD move &nbsp; Mouse look &nbsp; Shift sprint &nbsp; Ctrl crouch &nbsp; E interact / harvest (hold) &nbsp; F enter or exit car<br>
      LMB fire &nbsp; RMB aim &nbsp; R reload &nbsp; Tab weapons &nbsp; 1-5 weapon &nbsp; H bandage &nbsp; C deer call &nbsp; M map &nbsp; Esc pause<br>
      Driving: W throttle &nbsp; S brake / reverse &nbsp; A D steer &nbsp; Space handbrake &nbsp; Mouse look around</div>
      <div class="art-note">${art.themeLoaded ? 'Art pack loaded' : 'Art pack not found, using flat colours'}</div>`
    document.body.append(el)
    this.title = el
    const cont = el.querySelector('#t-cont') as HTMLButtonElement
    cont.addEventListener('click', () => this.continueGame())
    ;(el.querySelector('#t-new') as HTMLButtonElement).addEventListener('click', () => {
      if (hasSave()) {
        this.ui.confirm('New Game', 'This wipes your save slot. Start over?', 'Wipe and start', 'Cancel', () => this.startNewGame())
      } else this.startNewGame()
    })
    art.onTexture((k) => {
      if (k === 'hud') el.querySelector('.art-note')!.textContent = 'Art pack loaded'
    })
  }

  pause(): void {
    if (this.mode !== 'play') return
    this.mode = 'pause'
    this.pauseOpen = true
    this.audio.engineUpdate(false, 0, 0, 0, false)
    this.ui.menu.open({
      title: 'Paused',
      subtitle: 'Time, traffic and animals are frozen.',
      items: [
        { label: 'Resume', onSelect: () => { this.resume(); return 'close' } },
        { label: 'Map', onSelect: () => { this.ui.menu.close(true); this.openMap(); return 'keep' } },
        { label: 'Save now', onSelect: () => { this.mode = 'play'; this.autosave('manual'); this.mode = 'pause'; this.ui.toast('Saved', 'good'); return 'keep' } },
        { label: 'Save and quit to title', onSelect: () => { this.mode = 'play'; this.autosave('quit'); this.showTitle(); return 'close' } },
      ],
      closeLabel: 'resume',
      onClose: () => {
        if (this.mode === 'pause') this.resume()
      },
    })
  }

  resume(): void {
    if (this.mode !== 'pause') return
    this.mode = 'play'
    this.pauseOpen = false
    this.input.clear()
    this.input.lock()
  }

  openMap(): void {
    if (this.mode !== 'play' && this.mode !== 'pause') return
    this.mode = 'map'
    this.input.unlock()
    this.ui.mapCanvas.style.display = 'block'
    this.mapView.drawFull(this.ui.mapCanvas)
  }

  closeMap(): void {
    this.ui.mapCanvas.style.display = 'none'
    this.mode = 'play'
    this.input.clear()
    this.input.lock()
  }

  /* ----------------------------- menus ----------------------------- */

  openMenuMode(): void {
    this.mode = 'menu'
    this.input.unlock()
    this.audio.engineUpdate(false, 0, 0, 0, false)
  }

  closeMenuMode(): void {
    if (this.mode === 'menu') {
      this.mode = 'play'
      this.input.clear()
      this.input.lock()
    }
  }

  private bindInput(): void {
    this.input.onAnyKey = (e) => {
      if (e.code === 'Tab') e.preventDefault()
      if (this.ui.menu.isOpen) return this.ui.menu.handleKey(e)
      if (this.garage.active) return this.garage.handleKey(e)
      if (this.mode === 'map') {
        if (e.code === 'KeyM' || e.code === 'Escape' || e.code === 'Backspace') this.closeMap()
        return true
      }
      if (this.mode === 'title') {
        if (e.code === 'Enter') {
          if (hasSave()) this.continueGame()
          else this.startNewGame()
        }
        return true
      }
      if (this.mode === 'dead') return true
      if (this.mode === 'play' && e.code === 'Escape') {
        this.pause()
        return true
      }
      if (this.mode === 'pause') return true
      return false
    }
    this.input.onKeyUp = (e) => {
      if (this.ui.menu.isOpen) this.ui.menu.handleKey(e)
    }
    this.input.onLockChange = (locked) => {
      if (!locked && this.mode === 'play') this.pause()
    }
    this.canvas.addEventListener('mousedown', () => {
      if (this.mode === 'play' && !this.input.locked) {
        this.audio.init()
        this.input.lock()
      }
    })
    this.ui.menu.onOpenChange = (open) => {
      if (!open && this.mode === 'menu') this.closeMenuMode()
    }
  }

  /* ----------------------------- main loop ----------------------------- */

  start(): void {
    this.last = performance.now()
    const loop = (now: number): void => {
      requestAnimationFrame(loop)
      if (this.manual) return
      const dt = Math.min(0.05, (now - this.last) / 1000)
      this.last = now
      this.frame(dt)
    }
    requestAnimationFrame(loop)
  }

  frame(dt: number): void {
    if (!this.frozen) this.tick(dt)
    this.render()
    this.input.endFrame()
  }

  tick(dt: number): void {
    this.titleCam += dt
    if (this.mode === 'play' || this.mode === 'dead') this.blood.update(dt)
    if (this.mode === 'play') this.simulate(dt)
    else if (this.mode === 'garage') {
      this.garage.update(dt)
      this.updateLighting(0)
    } else if (this.mode === 'dead') {
      this.deadT -= dt
      if (this.deadT <= 0) this.respawnAfterDeath()
    } else if (this.mode === 'map') {
      this.mapView.drawFull(this.ui.mapCanvas)
    }
    this.updateHud()
  }

  advance(seconds: number, step = 1 / 30): void {
    let t = seconds
    while (t > 1e-6) {
      const d = Math.min(step, t)
      this.tick(d)
      this.input.endFrame()
      t -= d
    }
  }

  render(): void {
    if (this.mode === 'title') this.titleCamera()
    this.sky.position.copy(this.camera.position)
    this.renderer.render(this.scene, this.camera)
  }

  private titleCamera(): void {
    const b = this.world.garage.bay
    const a = this.titleCam * 0.12
    this.camera.position.set(b.x + Math.sin(a) * 22, 7, b.z + Math.cos(a) * 22 - 6)
    this.camera.lookAt(b.x, 2, b.z - 8)
    this.camera.fov = 52
    this.camera.updateProjectionMatrix()
  }

  simulate(dt: number): void {
    const s = this.state
    const p = this.player
    this.time += dt
    s.time = (s.time + dt / GAME_HOUR_SECONDS) % 24
    if (s.scentLeft > 0) s.scentLeft = Math.max(0, s.scentLeft - dt)
    this.autosaveT += dt
    if (this.autosaveT >= 60) this.autosave('timer')
    if (this.bannerT > 0) {
      this.bannerT -= dt
      if (this.bannerT <= 0) this.banner = null
    }
    this.updateWeather(dt)
    this.updateDoors()
    this.handleToggles(dt)

    if (this.occupied) this.driveStep(dt)
    else {
      this.interact.updateFoot(dt)
      p.update(dt)
      this.updateVehiclesIdle(dt)
      this.vehiclesHitPlayer(dt)
    }
    if (this.testDrive) this.updateTestDrive(dt)
    this.aimUpdate()
    this.combat.update(dt)
    updateTankFx(this, dt)
    this.deer.update(dt)
    this.ambient.update(dt)
    this.police.update(dt)
    this.interact.update(dt)
    this.updateCamera(dt)
    this.aimUpdate()
    this.updateLighting(dt)
    this.updateMarkers(dt)
    this.minimapT -= dt
    if (this.minimapT <= 0) {
      this.minimapT = 0.2
      this.mapView.drawMini(this.ui.mini)
    }
    if (p.health < p.maxHealth * 0.35 && p.health > 0) this.shake = Math.max(this.shake, 0.3)
  }

  /* ----------------------------- on foot extras ----------------------------- */

  private handleToggles(dt: number): void {
    const inp = this.input
    const s = this.state
    if (inp.pressed('KeyM')) {
      this.openMap()
      return
    }
    if (this.occupied) {
      this.wheelOpen = false
      this.wheelEl.style.display = 'none'
      return
    }
    for (const w of s.weapons) {
      const key = `Digit${WEAPONS[w.id].slot}`
      if (inp.pressed(key)) this.equip(w.id)
    }
    if (inp.pressed('KeyH')) this.player.useBandage()
    if (inp.pressed('KeyC')) {
      if (!s.deerCall) this.ui.toast('You do not own a deer call', 'bad')
      else this.ui.toast(this.deer.useCall())
    }
    if (inp.down('Tab')) {
      if (!this.wheelOpen) {
        this.wheelOpen = true
        this.wheelSel = Math.max(0, s.weapons.findIndex((w) => w.id === s.current))
      }
      if (inp.wheel !== 0) this.wheelSel = (this.wheelSel + (inp.wheel > 0 ? 1 : -1) + s.weapons.length) % s.weapons.length
      if (inp.mouseDX > 40) this.wheelSel = (this.wheelSel + 1) % s.weapons.length
      if (inp.mouseDX < -40) this.wheelSel = (this.wheelSel - 1 + s.weapons.length) % s.weapons.length
      this.renderWheel()
    } else if (this.wheelOpen) {
      this.wheelOpen = false
      this.wheelEl.style.display = 'none'
      const w = s.weapons[this.wheelSel]
      if (w) this.equip(w.id)
    }
    void dt
  }

  private renderWheel(): void {
    const s = this.state
    this.wheelEl.style.display = 'flex'
    this.wheelEl.style.cssText += ';position:absolute;left:50%;top:38%;transform:translateX(-50%);gap:10px;padding:12px 16px;'
    this.wheelEl.innerHTML = s.weapons
      .map((w, i) => {
        const d = WEAPONS[w.id]
        const sel = i === this.wheelSel
        return `<div style="padding:10px 14px;border:1px solid ${sel ? '#f0a855' : 'rgba(255,255,255,0.2)'};background:${sel ? 'rgba(240,168,85,0.25)' : 'transparent'};text-align:center;min-width:92px"><b>${d.slot}</b><br>${d.name}<br><small>${w.mag}/${d.mag}${w.scope ? ` ${w.scope}x` : ''}</small></div>`
      })
      .join('')
  }

  private updateVehiclesIdle(dt: number): void {
    for (const v of this.vehicles) {
      if (v.occupied || v.ai || this.isDisplay(v)) continue
      if (v === this.testDrive?.vehicle) continue
      if (v.speed > 0.05 || Math.abs(v.state.omega) > 0.01) {
        v.step(dt, { throttle: 0, brake: 1, steer: 0, handbrake: true }, surfaceAt(v.x, v.z), this.world.grid)
      }
      v.lightsOn = false
    }
    void dt
  }

  private vehiclesHitPlayer(dt: number): void {
    const p = this.player
    if (p.dead) return
    for (const v of this.vehicles) {
      if (v.occupied || this.isDisplay(v)) continue
      const sv = v.speed
      if (sv < 5 || (v.kind === 'patrol' && sv < 9)) continue
      if (Math.hypot(v.x - p.x, v.z - p.z) > 8) continue
      const sy = Math.sin(v.yaw)
      const cy = Math.cos(v.yaw)
      for (const o of v.offsets) {
        const d = Math.hypot(p.x - (v.x - sy * o), p.z - (v.z - cy * o))
        if (d < v.radius + p.radius + 0.1) {
          const kmh = sv * 3.6
          if (kmh > 18 && this.time - p.lastHurt > 0.6) {
            const dmg = Math.min(130, (kmh - 12) * 1.7)
            p.hurt(dmg, v.kind === 'patrol' ? 'police' : 'traffic')
            p.vx += -sy * sv * 0.4
            p.vz += -cy * sv * 0.4
            if (v.kind === 'patrol') this.police.raise(1, 'run down')
          }
          break
        }
      }
    }
    void dt
  }

  /* ----------------------------- driving ----------------------------- */

  private driveStep(dt: number): void {
    const v = this.occupied!
    const inp = this.input
    const s = v.state
    const w = inp.down('KeyW')
    const bk = inp.down('KeyS')
    let throttle = 0
    let brake = 0
    if (w) throttle = 1
    if (bk) {
      if (s.u > 1.0) brake = 1
      else if (!w) throttle = -1
    }
    if (w && s.u < -1.0) {
      brake = 1
      throttle = 0
    }
    const steer = (inp.down('KeyA') ? 1 : 0) - (inp.down('KeyD') ? 1 : 0)
    const car: CarInput = { throttle, brake, steer, handbrake: inp.down('Space') }
    if (v.engineDisabled) {
      car.throttle = 0
      car.brake = Math.max(car.brake, 0.3)
    }
    if (v.kind === 'tank') {
      aimTank(v, dt, (inp.down('ArrowLeft') ? 1 : 0) - (inp.down('ArrowRight') ? 1 : 0))
      if (inp.mousePressed(0) || inp.pressed('KeyG')) fireTank(this, v)
    }
    const sf = surfaceAt(v.x, v.z)
    const imp = v.step(dt, car, sf, this.world.grid)
    if (imp && imp.speed > 3) {
      this.audio.crash(imp.speed)
      this.shake = Math.max(this.shake, Math.min(1, imp.speed / 14))
    }
    v.lightsOn = this.isNight || this.rain > 0.5
    this.vehicleCollisions(v, dt)
    this.player.x = v.x
    this.player.z = v.z
    this.player.moveSpeed = v.speed
    this.player.stamina = Math.min(100, this.player.stamina + 8 * dt)
    this.player.rig.group.visible = false
    const cfg = this.state.cfg
    const loud = cfg.perf.exhaust === 'straight_pipe' ? 2 : cfg.perf.exhaust === 'catback' ? 1 : 0
    const rpm = Math.min(7000, s.rpm || 1000)
    if (v.kind === 'charger') {
      this.audio.engineUpdate(!v.engineDisabled, rpm, Math.max(0, throttle), loud, !!cfg.perf.forced)
      this.charger.charger.setDamage(v.body, v.engine)
    } else this.audio.engineUpdate(true, Math.min(6000, 1200 + v.kmh * 22), Math.max(0, throttle), 0, false)
    if (v.kind === 'charger' && v.mechStage === 'disabled' && this.time - this.noteUntil > 8) {
      this.noteUntil = this.time
      this.ui.toast('Engine disabled. Walk to the garage and repair (900 EUR)', 'bad')
    }
    if (this.input.pressed('KeyF')) this.interact.tryExit()
  }

  private vehicleCollisions(v: Vehicle, dt: number): void {
    for (const o of this.vehicles) {
      if (o === v) continue
      if (Math.abs(o.x - v.x) > 9 || Math.abs(o.z - v.z) > 9) continue
      const sA = v.state
      const sy = Math.sin(v.yaw)
      const cy = Math.cos(v.yaw)
      const oy = Math.sin(o.yaw)
      const oc = Math.cos(o.yaw)
      let best = 0
      let nx = 0
      let nz = 0
      for (const a of v.offsets) {
        const ax = v.x - sy * a
        const az = v.z - cy * a
        for (const b of o.offsets) {
          const bx = o.x - oy * b
          const bz = o.z - oc * b
          const dx = ax - bx
          const dz = az - bz
          const d = Math.hypot(dx, dz)
          const pen = v.radius + o.radius - d
          if (pen > best && d > 0.001) {
            best = pen
            nx = dx / d
            nz = dz / d
          }
        }
      }
      if (best <= 0) continue
      const fixed = this.isDisplay(o) || o.ai
      const mv = v.mass
      const mo = fixed ? Infinity : o.mass
      const fv = fixed ? 1 : mo / (mv + mo)
      sA.x += nx * best * fv
      sA.z += nz * best * fv
      if (!fixed) {
        o.state.x -= nx * best * (1 - fv)
        o.state.z -= nz * best * (1 - fv)
      }
      const [vx, vz] = worldVelocity(sA)
      const [ox2, oz2] = worldVelocity(o.state)
      const rel = (vx - ox2) * nx + (vz - oz2) * nz
      if (rel < 0) {
        const e = 0.2
        const invMo = fixed ? 0 : 1 / mo
        const j = (-(1 + e) * rel) / (1 / mv + invMo)
        setWorldVelocity(sA, vx + (j / mv) * nx, vz + (j / mv) * nz)
        if (!fixed) setWorldVelocity(o.state, ox2 - j * invMo * nx, oz2 - j * invMo * nz)
        const sp = -rel
        if (sp > 2) {
          v.takeImpact(sp)
          this.audio.crash(sp)
          this.shake = Math.max(this.shake, Math.min(1, sp / 12))
        }
      }
    }
    void dt
  }

  enterVehicle(v: Vehicle): void {
    this.occupied = v
    v.occupied = true
    this.player.rig.group.visible = false
    this.camInit = false
    this.chaseOffset = 0
    this.player.aiming = false
    if (v === this.charger) this.charger.charger.setDamage(v.body, v.engine)
  }

  exitVehicle(): void {
    const v = this.occupied
    if (!v) return
    v.occupied = false
    v.lightsOn = false
    this.occupied = null
    const sy = Math.sin(v.yaw)
    const cy = Math.cos(v.yaw)
    const lx = -cy
    const lz = sy
    const side = v.rig.width / 2 + 0.7
    let x = v.x + lx * side
    let z = v.z + lz * side
    const p = this.player
    const tryAt = (px: number, pz: number): boolean => !this.world.grid.pushOut(px, pz, 0.45, { x: 0, z: 0, nx: 0, nz: 0, hit: false, depth: 0, col: null }).hit
    if (!tryAt(x, z)) {
      x = v.x - lx * side
      z = v.z - lz * side
      if (!tryAt(x, z)) {
        x = v.x - sy * (v.rig.length / 2 + 1)
        z = v.z - cy * (v.rig.length / 2 + 1)
      }
    }
    p.place(x, z, v.yaw)
    p.rig.group.visible = true
    this.audio.engineUpdate(false, 0, 0, 0, false)
    this.camInit = false
  }

  /* ----------------------------- garage ----------------------------- */

  enterGarage(): void {
    if (this.testDrive) return
    if (this.occupied) this.exitVehicle()
    const b = this.world.garage.bay
    this.charger.place(b.x, b.z, b.yaw)
    this.charger.state.u = 0
    this.charger.applyConfig(this.state.cfg)
    this.charger.charger.setDamage(this.charger.body, this.charger.engine)
    this.player.place(this.world.garage.start.x, this.world.garage.start.z, this.world.garage.start.yaw)
    this.autosave('garage')
    this.ui.menu.close(true)
    this.mode = 'garage'
    this.garageLight.position.set(b.x, 4.4, b.z)
    this.garageLight.intensity = 60
    this.player.rig.group.visible = false
    this.audio.engineUpdate(false, 0, 0, 0, false)
    this.garage.enter()
  }

  leaveGarage(): void {
    this.mode = 'play'
    this.garageLight.intensity = 0
    this.player.rig.group.visible = true
    const st = this.world.garage.start
    this.player.place(st.x, st.z, st.yaw)
    this.camInit = false
    this.camera.clearViewOffset()
    this.input.clear()
    this.input.lock()
  }

  keepInsideGarage(pos: THREE.Vector3, target: THREE.Vector3): void {
    const r = this.world.garage.rect
    const m = 0.8
    pos.x = THREE.MathUtils.clamp(pos.x, r[0] + m, r[2] - m)
    pos.z = THREE.MathUtils.clamp(pos.z, r[1] + m, r[3] - m)
    pos.y = THREE.MathUtils.clamp(pos.y, 0.5, 4.6)
    void target
  }

  /* ----------------------------- test drive ----------------------------- */

  startTestDrive(kind: 'charger' | DealerCarId, site: Site | null = null): void {
    if (this.testDrive) return
    let vehicle: Vehicle
    let saved: TestDrive['saved'] = null
    if (kind === 'charger') {
      this.garage.close()
      this.ui.menu.close(true)
      vehicle = this.charger
      saved = { body: this.charger.body, engine: this.charger.engine }
      const r = this.world.testRoad
      vehicle.place(r.x, r.z, r.yaw)
      this.charger.charger.setDamage(vehicle.body, vehicle.engine)
    } else {
      this.ui.menu.close(true)
      vehicle = new Vehicle(kind)
      vehicle.id = `test:${kind}`
      const dealer = kind === 'hatch' || kind === 'sedan' ? 'sol' : 'norte'
      const sp = this.world.testSpawn[dealer]
      vehicle.place(sp.x, sp.z, sp.yaw)
      this.addVehicle(vehicle)
    }
    this.testDrive = { vehicle, t: TEST_DRIVE_SECONDS, kind, returnTo: kind === 'charger' ? 'garage' : 'dealer', site, saved }
    this.mode = 'play'
    this.garageLight.intensity = 0
    this.player.rig.group.visible = false
    this.enterVehicle(vehicle)
    this.input.clear()
    this.input.lock()
    this.say(`Test drive: ${TEST_DRIVE_SECONDS} s. F to stop early.`, 4)
  }

  private updateTestDrive(dt: number): void {
    const t = this.testDrive
    if (!t) return
    t.t -= dt
    if (t.t <= 0) this.endTestDrive('Test drive over')
  }

  endTestDrive(msg: string): void {
    const t = this.testDrive
    if (!t) return
    this.testDrive = null
    if (this.occupied) {
      this.occupied.occupied = false
      this.occupied = null
    }
    if (t.kind === 'charger') {
      if (t.saved) {
        this.charger.body = t.saved.body
        this.charger.engine = t.saved.engine
        this.charger.charger.setDamage(t.saved.body, t.saved.engine)
      }
      const b = this.world.garage.bay
      this.charger.place(b.x, b.z, b.yaw)
      const st = this.world.garage.start
      this.player.place(st.x, st.z, st.yaw)
    } else {
      this.removeVehicle(t.vehicle)
      const site = t.site ?? this.world.siteById(t.kind === 'hatch' || t.kind === 'sedan' ? 'dealer_sol' : 'dealer_norte')
      if (site) this.player.place(site.x, site.z, 0)
    }
    this.player.rig.group.visible = true
    this.audio.engineUpdate(false, 0, 0, 0, false)
    this.ui.toast(msg, 'info')
    this.camInit = false
    if (t.kind === 'charger') this.enterGarage()
  }

  /* ----------------------------- shots, heat, death ----------------------------- */

  onShotFired(def: WeaponDef, x: number, z: number): void {
    const zone = zoneAt(x, z)
    if (zone) {
      this.deer.shot(x, z, def.noise)
      return
    }
    if (isCity(x, z)) {
      this.police.raise(2, 'shots fired')
      this.ambient.scare(x, z, 60)
    }
    this.deer.shot(x, z, def.noise)
  }

  onVehicleShot(v: Vehicle): void {
    this.police.raise(v.kind === 'patrol' ? 3 : 2, v.kind === 'patrol' ? 'police vehicle shot' : 'vehicle shot')
  }

  onPlayerDeath(cause: string): void {
    if (this.player.dead) return
    if (cause === 'police') {
      this.policeBust('shot by police')
      return
    }
    const p = this.player
    p.dead = true
    p.rig.setDead(true)
    this.blood.spawn(p.rig.root)
    p.rig.group.visible = true
    if (this.occupied) {
      this.occupied.occupied = false
      this.occupied = null
    }
    if (this.testDrive) this.endTestDriveQuiet()
    this.mode = 'dead'
    this.deadT = 2.6
    this.input.unlock()
    this.ui.menu.close(true)
    this.audio.engineUpdate(false, 0, 0, 0, false)
    this.say(`Luke is dead (${cause})`, 3)
  }

  private endTestDriveQuiet(): void {
    const t = this.testDrive
    if (!t) return
    this.testDrive = null
    if (t.kind !== 'charger') this.removeVehicle(t.vehicle)
  }

  respawnAfterDeath(): void {
    const hadVest = this.state.vest
    this.reloadSave((st) => {
      st.vest = false
    })
    if (hadVest) this.ui.toast('The vest was destroyed', 'bad')
    this.mode = 'play'
    this.input.clear()
    this.input.lock()
    this.writeSaveQuiet()
  }

  private writeSaveQuiet(): void {
    const snap = this.snapshot()
    this.lastSave = snap
    writeSave(snap)
  }

  policeBust(reason: string): void {
    if (this.player.dead && this.mode === 'dead') return
    const loss = this.eco.arrestLoss()
    this.police.reset()
    this.state.heat = 0
    if (this.testDrive) this.endTestDriveQuiet()
    if (this.occupied) {
      this.occupied.occupied = false
      this.occupied = null
    }
    const b = this.world.garage.bay
    this.charger.place(b.x, b.z, b.yaw)
    const st = this.world.garage.start
    const p = this.player
    p.dead = false
    p.rig.setDead(false)
    p.place(st.x, st.z, st.yaw)
    p.health = p.maxHealth
    p.rig.group.visible = true
    this.mode = 'play'
    this.camInit = false
    this.ui.menu.close(true)
    this.input.clear()
    this.input.lock()
    this.ui.toast(`${reason}. You lost ${loss} EUR and wake up at your garage`, 'bad')
    this.autosave('bust')
  }

  /* ----------------------------- aiming and camera ----------------------------- */

  aimUpdate(): void {
    this.camera.updateMatrixWorld(true)
    ray.setFromCamera({ x: 0, y: 0 } as THREE.Vector2, this.camera)
    this.aimOrigin.copy(ray.ray.origin)
    this.aimDir.copy(ray.ray.direction)
  }

  private scopeLevel(): number {
    const s = this.state
    const w = s.weapons.find((x) => x.id === s.current)
    return w ? w.scope : 0
  }

  get scoped(): boolean {
    return !this.occupied && this.player.aiming && this.scopeLevel() > 0
  }

  private updateCamera(dt: number): void {
    const cam = this.camera
    if (this.occupied) {
      const v = this.occupied
      const inp = this.input
      this.chaseOffset -= inp.mouseDX * 0.003
      this.chaseOffset *= Math.max(0, 1 - dt * (inp.mouseDX !== 0 ? 0 : 2.5))
      this.chaseOffset = THREE.MathUtils.clamp(this.chaseOffset, -2.2, 2.2)
      const yaw = v.yaw + this.chaseOffset
      if (!this.camInit) {
        this.camYaw = yaw
        this.camInit = true
      }
      let diff = yaw - this.camYaw
      while (diff > Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      this.camYaw += diff * Math.min(1, dt * 9)
      const speed = v.speed
      const dist = (v.kind === 'charger' ? 7.4 : 6.6) + Math.min(2.2, speed * 0.03)
      const height = 2.3 + Math.min(0.8, speed * 0.01)
      const f = forwardOf(this.camYaw, tmpV)
      const px = v.x + f.x * 1.5
      const pz = v.z + f.z * 1.5
      const target = tmpV2.set(px - f.x * dist, height, pz - f.z * dist)
      const hit = this.world.grid.raycast(v.x, 1.4, v.z, target.x - v.x, 0, target.z - v.z, Math.hypot(target.x - v.x, target.z - v.z))
      if (hit) {
        const k = Math.max(0.25, (hit.t - 0.5) / Math.hypot(target.x - v.x, target.z - v.z))
        target.x = v.x + (target.x - v.x) * k
        target.z = v.z + (target.z - v.z) * k
      }
      cam.position.copy(target)
      cam.position.x += (Math.random() - 0.5) * this.shake * 0.25
      cam.position.y += (Math.random() - 0.5) * this.shake * 0.25
      cam.lookAt(px, 1.25, pz)
      const fov = 60 + Math.min(18, speed * 0.28)
      cam.fov += (fov - cam.fov) * Math.min(1, dt * 4)
      cam.clearViewOffset()
    } else {
      const p = this.player
      const aim = p.aiming
      const scope = this.scoped ? this.scopeLevel() : 0
      const fwd = forwardOf(p.yaw, tmpV)
      const right = rightOf(p.yaw, tmpV2)
      const cp = Math.cos(p.pitch)
      const dx = fwd.x * cp
      const dy = Math.sin(p.pitch)
      const dz = fwd.z * cp
      const eye = p.crouch ? 1.05 : 1.55
      if (scope) {
        cam.position.set(p.x + dx * 0.4, eye + 0.12, p.z + dz * 0.4)
        cam.lookAt(cam.position.x + dx, cam.position.y + dy, cam.position.z + dz)
        cam.fov += ((scope === 4 ? 14 : 7) - cam.fov) * Math.min(1, dt * 14)
        cam.clearViewOffset()
        p.rig.group.visible = false
      } else {
        p.rig.group.visible = true
        const dist = aim ? 2.2 : 3.4
        const ox = p.x + right.x * 0.55
        const oz = p.z + right.z * 0.55
        const oy = eye + 0.1
        let tx = ox - dx * dist
        let ty = oy - dy * dist
        let tz = oz - dz * dist
        ty = Math.max(0.35, ty)
        const len = Math.hypot(tx - ox, ty - oy, tz - oz)
        const hit = this.world.grid.raycast(ox, oy, oz, (tx - ox) / len, (ty - oy) / len, (tz - oz) / len, len)
        if (hit) {
          const k = Math.max(0.15, (hit.t - 0.35) / len)
          tx = ox + (tx - ox) * k
          ty = oy + (ty - oy) * k
          tz = oz + (tz - oz) * k
        }
        cam.position.set(tx, ty, tz)
        cam.lookAt(ox + dx * 10, oy + dy * 10, oz + dz * 10)
        const fov = aim ? 42 : 60
        cam.fov += (fov - cam.fov) * Math.min(1, dt * 10)
        cam.clearViewOffset()
      }
    }
    this.shake = Math.max(0, this.shake - dt * 1.6)
    cam.updateProjectionMatrix()
  }

  /* ----------------------------- lighting and weather ----------------------------- */

  private updateWeather(dt: number): void {
    if (this.rainAuto) {
      this.weatherT -= dt
      if (this.weatherT <= 0) {
        this.rainTarget = this.rainTarget > 0 ? 0 : Math.random() < 0.35 ? 1 : 0
        this.weatherT = 240 + Math.random() * 360
      }
    }
    this.rain += (this.rainTarget - this.rain) * Math.min(1, dt * 0.25)
    if (Math.abs(this.rain - this.rainTarget) < 0.01) this.rain = this.rainTarget
    for (const v of this.vehicles) v.setWetness(this.rain)
  }

  updateLighting(dt: number, force = false): void {
    void dt
    const t = art.theme
    const h = this.state ? this.state.time : 9
    const a = ((h - 6) / 24) * Math.PI * 2
    const sunY = Math.sin(a)
    const df = smooth(-0.05, 0.25, sunY)
    this.daylight = df
    this.isNight = df < 0.3
    const wetDim = 1 - this.rain * 0.4
    const topDay = new THREE.Color(t.skyTop)
    const horDay = new THREE.Color(t.skyHorizon)
    const fogDay = new THREE.Color(t.fog)
    const topNight = new THREE.Color(0x070d1a)
    const horNight = new THREE.Color(0x1b2638)
    const fogNight = new THREE.Color(0x0f1724)
    const dusk = 1 - Math.min(1, Math.abs(sunY) / 0.35)
    const warm = new THREE.Color(0xf29a62)
    const top = topNight.clone().lerp(topDay, df).multiplyScalar(wetDim)
    const hor = horNight.clone().lerp(horDay, df).lerp(warm, dusk * 0.45 * df).multiplyScalar(wetDim)
    const fogC = fogNight.clone().lerp(fogDay, df).multiplyScalar(wetDim)
    if (this.rain > 0.05) {
      const grey = new THREE.Color(0x8d9aa6).multiplyScalar(df * 0.8 + 0.1)
      top.lerp(grey, this.rain * 0.6)
      hor.lerp(grey, this.rain * 0.6)
      fogC.lerp(grey, this.rain * 0.7)
    }
    this.skyMat.uniforms.top.value.copy(top)
    this.skyMat.uniforms.hor.value.copy(hor)
    this.fog.color.copy(fogC)
    this.fog.near = 150 - this.rain * 90
    this.fog.far = 900 - this.rain * 520
    this.scene.background = fogC
    const sunDir = new THREE.Vector3(Math.cos(a), sunY, -0.35).normalize()
    const lightDir = df > 0.05 ? sunDir.clone() : new THREE.Vector3(-sunDir.x, Math.max(0.35, -sunY), 0.3).normalize()
    this.skyMat.uniforms.sunDir.value.copy(df > 0.05 ? sunDir : new THREE.Vector3(0, -1, 0))
    const sunCol = new THREE.Color(t.sun).lerp(warm, dusk * 0.7)
    this.skyMat.uniforms.sunCol.value.copy(sunCol).multiplyScalar(df)
    const f = this.focus
    this.sun.target.position.set(f.x, 0, f.z)
    this.sun.position.set(f.x + lightDir.x * 220, lightDir.y * 220, f.z + lightDir.z * 220)
    this.sun.color.copy(df > 0.05 ? sunCol : new THREE.Color(0x8fa8d8))
    this.sun.intensity = (df > 0.05 ? 2.7 * df : 0.32) * (1 - this.rain * 0.65)
    this.sun.castShadow = lightDir.y > 0.12 && this.rain < 0.8
    this.hemi.color.set(t.hemiSky).lerp(new THREE.Color(0x2a3b5c), 1 - df)
    this.hemi.groundColor.set(t.hemiGround).lerp(new THREE.Color(0x10151c), 1 - df)
    this.hemi.intensity = (0.2 + 0.6 * df) * (1 - this.rain * 0.25)
    this.scene.environmentIntensity = (0.12 + 0.43 * df) * (1 - this.rain * 0.3)
    this.ambLight.intensity = 0.05 + 0.1 * df
    this.world.setNight(this.isNight ? 1 : 0)
    this.rainLines.visible = this.rain > 0.05
    if (this.rainLines.visible) {
      const c = this.camera.position
      this.rainLines.position.set(c.x, c.y - 8, c.z)
      this.rainLines.position.y = c.y - 12 + ((this.time * 28) % 12)
      ;(this.rainLines.material as THREE.LineBasicMaterial).opacity = 0.5 * this.rain
    }
    if (force) this.renderer.toneMappingExposure = t.exposure
    this.world.setWet(this.rain)
  }

  private updateDoors(): void {
    const h = Math.floor(this.state.time * 4)
    if (h === this.doorHour) return
    this.doorHour = h
    for (const s of this.world.sites) {
      if (s.doors.length === 0) continue
      this.world.setDoorsClosed(s, !isOpen(s.kind, this.state.time))
    }
  }

  private updateMarkers(dt: number): void {
    const f = this.focus
    for (const s of this.world.sites) {
      if (!s.marker) continue
      const d = Math.hypot(s.x - f.x, s.z - f.z)
      s.marker.visible = d < 170
      if (!s.marker.visible) continue
      const gem = s.marker.getObjectByName('gem')
      if (gem) {
        gem.rotation.y += dt * 1.6
        gem.position.y = 2.1 + Math.sin(this.time * 2 + s.x) * 0.12
      }
      const ring = s.marker.getObjectByName('ring')
      if (ring) ring.scale.setScalar(1 + Math.sin(this.time * 3 + s.z) * 0.04)
      const label = s.marker.getObjectByName('label')
      if (label) label.visible = d < 60
    }
  }

  /* ----------------------------- hud ----------------------------- */

  private updateHud(): void {
    const s = this.state
    const p = this.player
    const v = this.occupied
    const def = s.current ? WEAPONS[s.current] : null
    const ws = s.current ? s.weapons.find((w) => w.id === s.current) : null
    const f = this.focus
    const zone = zoneAt(f.x, f.z)
    const district = zone ? zone.name : DISTRICT_NAMES[districtAt(f.x, f.z)]
    const butcher = this.world.siteById('butcher')
    const nearButcher = !!butcher && Math.hypot(f.x - butcher.x, f.z - butcher.z) < 14
    const showTrunk = (v && v === this.charger) || nearButcher
    const carcass = s.carried ? `Carrying ${s.carried.role}` : null
    const trunkTxt = showTrunk ? `Carcasses ${s.trunk.length}/${TRUNK_SLOTS}` : null
    const carc = [trunkTxt, carcass].filter(Boolean).join('   ')
    const armed = !v && !!def && !s.carried
    const prompt = this.interact.prompt
    const notes: string[] = []
    if (s.bandages > 0) notes.push(`Bandages ${s.bandages} (H)`)
    if (s.scentLeft > 0) notes.push(`Scent ${Math.ceil(s.scentLeft / 60)} min`)
    if (s.deerCall) notes.push('Call (C)')
    if (s.vest) notes.push('Vest')
    let vinfo: string | null = null
    if (v) {
      const parts = [v.label]
      if (v.kind === 'charger') {
        parts.push(`Body ${Math.round(v.body)}%  Engine ${v.mechStage}`)
        parts.push(`Gear ${v.state.gear}  ${Math.round(v.spec ? v.spec.kw : 520)} kW`)
      }
      vinfo = parts.join('\n')
    }
    let banner = this.banner
    if (this.mode === 'play' && !this.input.locked && !this.manual && !this.testDrive) banner = 'Click the game to capture the mouse'
    if (this.testDrive) banner = `Test drive ${Math.ceil(this.testDrive.t)} s   (F to stop)`
    else if (this.mode === 'pause') banner = null
    const hud: HudData = {
      cash: s.cash,
      health: p.health,
      maxHealth: p.maxHealth,
      stamina: p.stamina,
      ammo: armed && def ? `${ws ? ws.mag : 0} / ${s.reserve[def.ammo]}` : null,
      weaponName: def ? def.name : '',
      heat: s.heat,
      prompt: this.mode === 'play' ? prompt.text : null,
      promptProgress: this.mode === 'play' ? prompt.progress : null,
      carcasses: carc || null,
      clock: fmtClock(s.time),
      district: this.rain > 0.4 ? `${district}, rain` : district,
      speed: v ? `${Math.round(v.kmh)} km/h` : null,
      vehicleInfo: vinfo,
      banner,
      scoped: this.scoped,
      crosshair: this.mode === 'play' && !v && armed,
      dead: this.mode === 'dead',
      bandageNote: notes.length ? notes.join('  ·  ') : null,
      armed,
    }
    this.ui.hud.style.display = this.mode === 'title' || this.mode === 'garage' ? 'none' : 'block'
    this.ui.update(hud)
  }

  /* ----------------------------- debug helpers ----------------------------- */

  teleport(x: number, z: number, yaw?: number): void {
    if (this.occupied) {
      this.occupied.place(x, z, yaw ?? this.occupied.yaw)
    }
    this.player.place(x, z, yaw ?? this.player.yaw)
  }

  hunting(): boolean {
    return !!zoneAt(this.focus.x, this.focus.z)
  }

  get hourNow(): number {
    return this.state.time
  }

  colorOf(hex: string): number {
    return hexToNum(hex)
  }
}
