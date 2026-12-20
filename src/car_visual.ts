import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { art } from './art'
import type { SimpleCarKind } from './models_car'

// Unwrap the tread and both sidewalls in one strip. The shoulder sits at
// row 384, with the lettering following the circumference of the outer wall.
const wheelMaps = new Map<boolean, THREE.CanvasTexture>()
function wheelRubber(hero: boolean): THREE.CanvasTexture {
  const cached = wheelMaps.get(hero)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = hero ? 2048 : 1024
  canvas.height = canvas.width / 4
  const c = canvas.getContext('2d')!
  c.scale(canvas.width / 2048, canvas.width / 2048)
  const gradient = c.createLinearGradient(0, 0, 0, 512)
  for (const [y, color] of [[0, '#111113'], [115, '#232328'], [145, '#363639'],
    [350, '#39393a'], [396, '#242428'], [428, '#2b2b2e'], [512, '#17171a']] as const)
    gradient.addColorStop(y / 512, color)
  c.fillStyle = gradient
  c.fillRect(0, 0, 2048, 512)
  for (let x = -32; x <= 2048; x += 32) {
    for (const side of [-1, 1]) {
      for (const [dx, color, weight] of [[3, '#4a4948', 3], [0, '#101012', 5]] as const) {
        c.beginPath()
        c.moveTo(x + dx, 256 + side * 22)
        c.lineTo(x + dx + 24, 256 + side * 73)
        c.lineTo(x + dx + 25, 256 + side * 103)
        c.lineTo(x + dx + 15, 256 + side * 127)
        c.strokeStyle = color
        c.lineWidth = weight
        c.stroke()
      }
    }
  }
  for (const y of [186, 233, 279, 326]) {
    c.fillStyle = '#515153'
    c.fillRect(0, y - 5, 2048, 10)
    c.fillStyle = '#0c0c0e'
    c.fillRect(0, y - 4, 2048, 8)
  }
  for (const y of [394, 403, 474, 478, 498]) {
    c.fillStyle = '#101011'
    c.fillRect(0, y, 2048, 3)
    c.fillStyle = '#474749'
    c.fillRect(0, y, 2048, 1.5)
  }
  c.textAlign = 'center'
  c.font = 'italic 900 39px Arial, sans-serif'
  c.fillStyle = hero ? '#c1baab' : '#444448'
  c.fillText('R O A D   S P O R T', 512, 451)
  c.fillText('R A D I A L   G T', 1536, 451)
  c.font = 'bold 16px Arial, sans-serif'
  c.fillStyle = '#515154'
  c.fillText('STEEL BELTED   •   TUBELESS', 1024, 445)
  const map = new THREE.CanvasTexture(canvas)
  map.wrapS = THREE.RepeatWrapping
  map.anisotropy = 4
  map.colorSpace = THREE.SRGBColorSpace
  map.flipY = false
  wheelMaps.set(hero, map)
  return map
}

// Axle along X, with the machined face toward +X. The rig mirrors the
// complete assembly for the left wheels and spins it about the axle.
export function wheelMesh(radius: number, width: number, design: string, finish: string, size: number, hero: boolean, kind = 'charger'): THREE.Group {
  const group = new THREE.Group()
  const truck = kind === 'pickup', sport = kind === 'sport', hatch = kind === 'hatch'
  const half = width / 2
  const segments = hero ? 64 : 32
  const rim = sport ? radius * .758 : hatch ? radius * .645 : truck ? radius * .56 :
    THREE.MathUtils.clamp(size * .0127 + .007, radius * .57, radius * .76)
  const bead = rim / radius
  // [fraction of tire radius, fraction of half-width, row in the tread map]
  const profile: [number, number, number][] = [
    [bead - .02, -.87, 0], [(bead + 1) / 2, -1, 72], [.945, -.94, 112],
    [.986, -.84, 139], [1, -.69, 160], [1, .69, 352], [.986, .84, 373],
    [.954, .928, 390], [.913, .977, 403], [(bead + 1) / 2, 1, 444],
    [bead + .05, .96, 484], [bead + .02, .93, 498], [bead - .02, .89, 512],
  ]
  const tire = new THREE.LatheGeometry(profile.map(([r, x]) => new THREE.Vector2(r * radius, x * half)), truck ? 96 : segments)
  tire.rotateZ(-Math.PI / 2)
  if (truck) {
    // Alternate notches on the two shoulders while preserving the tread radius.
    const p = tire.attributes.position
    for (let i = 0; i < p.count; i++) {
      const row = i % profile.length
      const tooth = Math.floor(i / profile.length) % 4
      if ((tooth === 0 && (row === 2 || row === 3)) || (tooth === 2 && (row === 6 || row === 7))) {
        p.setXYZ(i, p.getX(i) * .89, p.getY(i) * .96, p.getZ(i) * .96)
      }
    }
    tire.computeVertexNormals()
  }
  const uv = tire.attributes.uv
  for (let i = 0; i < uv.count; ++i) uv.setXY(i, 1 - uv.getX(i), profile[i % profile.length][2] / 512)
  const map = wheelRubber(hero)
  group.add(new THREE.Mesh(tire, new THREE.MeshStandardMaterial({
    map, roughness: .81, bumpMap: hero ? map : null, bumpScale: .012,
  })))

  // Batch all metallic parts into one indexed mesh, including the recesses.
  const metal: THREE.BufferGeometry[] = []
  function add(g: THREE.BufferGeometry, color: number) {
    const rgb = new THREE.Color(color)
    const colors = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i)
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    g.deleteAttribute('uv')
    metal.push(g)
  }
  const lathe = (points: [number, number][], color: number, n = segments) =>
    add(new THREE.LatheGeometry(points.map(([r, x]) => new THREE.Vector2(r * rim, x * half)), n).rotateZ(-Math.PI / 2), color)
  const bright = sport ? 0xa5794d : truck ? 0x41444a : hatch ? 0xd4d8de :
    finish === 'polished' ? 0xf3f4f6 : finish === 'black' ? 0x292b31 : 0xbfc4cb
  const lip = sport ? 0xcf9b63 : truck ? 0x85888e : finish === 'black' ? 0x42454a : 0xebedf2
  const stock = hero && design === 'stock'
  const dish = truck ? .57 : design === 'deep' ? .48 : stock ? .68 : .81
  // Backplate, stepped barrel, rolled outer lip, brake disc and center hub.
  lathe([[0, -.88], [1, -.88], [1, .9], [.935, .9], [.9, .82], [.895, -.66], [0, -.66]], 0x1e2025)
  lathe([[1.012, .85], [1.01, .922], [.99, .954], [.953, .952], [.93, .92], [.914, .87], [.9, dish - .1]], lip)
  lathe([[.77, -.03], [.77, .135], [.72, .15], [.4, .15], [.34, .24], [0, .24]], 0x74757a, segments / 2)
  lathe([[.31, .12], [.31, dish], [.275, dish + .055], [0, dish + .055]], stock ? 0x353639 : bright, segments / 2)
  lathe([[.152, dish], [.152, dish + .12], [.124, dish + .155], [.104, dish + .16], [0, dish + .16]], lip, segments / 2)
  lathe([[.104, dish + .165], [0, dish + .165]], stock ? 0x9f4d24 : 0x202126, 16)

  // Each spoke has a recessed foot, cambered face, beveled edges and
  // dark sides. The split and mesh designs fan out from a common root.
  const count = hatch || sport ? 5 : truck ? 6 : !hero ? 7 : design === 'mesh' ? 12 : design === 'deep' ? 10 : 5
  const split = (!hero && !truck && !hatch) || design === 'mesh'
  const span = truck ? .166 : hatch ? .12 : sport ? .051 : !hero ? .046 :
    stock ? .125 : design === 'five' ? .095 : design === 'mesh' ? .033 : .052
  const rows = hatch ? [[.22, .69, .045], [.46, 1.05, .08], [.73, 1.49, .074], [.93, .76, -.04]] :
    [[.22, 1.25, .045], [.42, .94, .08], [.75, .88, .065], [.93, stock ? 1.65 : 1.04, -.04]]
  for (let i = 0; i < count; ++i) {
    for (const branch of split ? [-1, 1] : [0]) {
      const coords: number[] = [], indices: number[] = []
      rows.forEach(([r, taper, depth], j) => {
        const flare = sport ? .083 + Math.max(0, r - .42) * .57 : (r - .25) * (hero ? .44 : .235)
        const angle = 2 * Math.PI * i / count + branch * flare
        const cosine = Math.cos(angle), sine = Math.sin(angle)
        const section = [[-1, -.2], [-1, 0], [-.72, .036], [.72, .036], [1, 0], [1, -.2]]
        section.forEach(([offset, dx], k) => {
          const t = offset * span * taper
          coords.push((dish + depth + dx) * half, (r * cosine - t * sine) * rim, (r * sine + t * cosine) * rim)
          if (j && k) {
            const b = j * section.length + k, a = b - section.length
            indices.push(a - 1, b - 1, b, a - 1, b, a)
          }
        })
      })
      const spoke = new THREE.BufferGeometry()
      spoke.setAttribute('position', new THREE.Float32BufferAttribute(coords, 3))
      spoke.setIndex(indices)
      spoke.computeVertexNormals()
      add(spoke, bright)
    }
  }
  const lugCount = truck ? 6 : 5
  for (let i = 0; i < lugCount; i++) {
    const a = (i + .5) * 2 * Math.PI / lugCount
    const lug = new THREE.CylinderGeometry(.036 * rim, .045 * rim, .021, 6)
    add(lug.rotateZ(-Math.PI / 2).translate((dish + .07) * half, rim * .218, 0).rotateX(a), lip)
  }
  if (truck) {
    lathe([[.95, .895], [.93, .976], [.85, .976], [.83, .55]], bright)
    for (let i = 0; i < 18; ++i) {
      const bolt = new THREE.CylinderGeometry(.006, .007, .008, 6)
      add(bolt.rotateZ(-Math.PI / 2).translate(.987 * half, rim * .89, 0).rotateX(i * Math.PI / 9), 0xced0d2)
    }
  }
  if (hero) {
    for (let i = 0; i < 36; ++i) {
      const hole = new THREE.CircleGeometry(.004, 6).rotateY(Math.PI / 2)
      add(hole.translate(.151 * half, (i % 2 ? .68 : .59) * rim, 0).rotateX(i * Math.PI / 18), 0x151518)
    }
    lathe([[.895, dish - .12], [.895, dish + .025], [.87, dish + .04], [.84, dish - .06]], bright)
  }
  group.add(new THREE.Mesh(mergeGeometries(metal), new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: finish === 'polished' ? .14 : finish === 'black' ? .34 : .235,
    metalness: .76,
  })))
  return group
}


type Point = [number, number, number]
type Mat = THREE.Material
const mix = THREE.MathUtils.lerp
const smooth = THREE.MathUtils.smoothstep
const sides = [-1, 1]
const row = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n)
const bell = (v: number) => Math.exp(-v * v)

function metal(color: number, roughness = .38, metalness = .38) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide })
}
const bright = metal(0xd9e1e6, .16, .86)
const alloy = metal(0x69737b, .29, .76)
const rubber = metal(0x121418, .77, .05)
const seam = metal(0x060609, .94, 0)
const carbon = metal(0x23252a, .38, .45)
const amber = metal(0xf1811a, .18, .2)
amber.emissive.setHex(0x7d2800)
const red = metal(0xa5110b, .22)
const glass = metal(0x183143, .095, .35)
glass.transparent = true
glass.opacity = .43
glass.depthWrite = false
glass.forceSinglePass = true

// The scene's blurred indoor environment supplies broad lighting. Add the
// sharper reflection of the street, captured at Motor Row, at grazing angles.
// Share a single filtered cube across the fleet. No extra scene renders.
const street = new THREE.CubeTextureLoader().setPath('/art/vehicles/')
  .load(['px.webp', 'nx.webp', 'py.webp', 'ny.webp', 'pz.webp', 'nz.webp'])
street.colorSpace = THREE.SRGBColorSpace
export function streetFinish(material: THREE.MeshStandardMaterial) {
  material.onBeforeCompile = shader => {
    shader.uniforms.street = { value: street }
    shader.fragmentShader = 'uniform samplerCube street;\n' + shader.fragmentShader.replace('#include <opaque_fragment>', `
      #ifdef USE_ENVMAP
        vec3 eye = normalize(vViewPosition);
        vec3 ray = inverseTransformDirection(reflect(-eye, normal), viewMatrix);
        float edge = 1.0 - clamp(dot(eye, normal), 0.0, 1.0);
        float outdoor = smoothstep(10.0, 15.0, distance(cameraPosition.xz, vec2(-200.0, 301.2)));
        float gloss = 1.0 - smoothstep(.34, .68, roughness);
        vec3 block = textureLod(street, vec3(-ray.x, ray.yz), 1.55 + roughness * 4.0).rgb;
        float gain = opacity < .9 ? .29 + .48*edge*edge : .089 + .38*edge*edge*edge;
        outgoingLight += block * block * vec3(.84,.96,1.08) * (gain * 1.9 * envMapIntensity * gloss * outdoor);
        if (opacity < .9) diffuseColor.a = opacity + .26 * edge * edge;
      #endif
      #include <opaque_fragment>
    `)
  }
}
streetFinish(glass)

// Span a strip of cross sections. The two axes of a strip can have independent
// sampling, e.g. closely spaced points at the tangent of each wheel opening.
function skin(rows: Point[][], flip = false) {
  const geo = new THREE.BufferGeometry()
  const positions: number[] = [], indices: number[] = [], uv: number[] = []
  const n = rows[0].length
  rows.forEach((line, j) => line.forEach(([x, y, z], i) => {
    const k = j * n + i
    positions.push(x, y, z)
    uv.push(i / (n - 1), j / (rows.length - 1))
    if (i && j) {
      if (flip) indices.push(k - n - 1, k - 1, k, k, k - n, k - n - 1)
      else indices.push(k - n - 1, k - n, k, k, k - 1, k - n - 1)
    }
  }))
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function part(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: Mat, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geo, mat)
  mesh.position.set(x, y, z)
  mesh.castShadow = mesh.receiveShadow = !mat.transparent
  parent.add(mesh)
  return mesh
}

// Bake rigid details into one draw per finish. Panes, lamps, steering and
// selectable equipment stay independent so they can be hit or swapped.
class Panels {
  private bins = new Map<Mat, THREE.BufferGeometry[]>()
  add(mat: Mat, geo: THREE.BufferGeometry) {
    if (!this.bins.has(mat)) this.bins.set(mat, [])
    this.bins.get(mat)!.push(geo)
  }
  block(mat: Mat, w: number, h: number, d: number, x: number, y: number, z: number,
        bevel = 0, pitch = 0, roll = 0) {
    const g = bevel ? new RoundedBoxGeometry(w, h, d, 1, bevel) : new THREE.BoxGeometry(w, h, d)
    this.add(mat, g.rotateX(pitch).rotateZ(roll).translate(x, y, z))
  }
  oval(mat: Mat, x: number, y: number, z: number, rx: number, ry: number, rz: number) {
    this.add(mat, new THREE.SphereGeometry(1, 16, 8).scale(rx, ry, rz).translate(x, y, z))
  }
  line(mat: Mat, path: Point[], r: number, segments = 6) {
    const pts = path.map(p => new THREE.Vector3(...p))
    const curve = pts.length === 2 ? new THREE.LineCurve3(pts[0], pts[1]) : new THREE.CatmullRomCurve3(pts)
    this.add(mat, new THREE.TubeGeometry(curve, pts.length === 2 ? 1 : pts.length * 2, r, segments))
  }
  bake(parent: THREE.Object3D) {
    for (const [material, list] of this.bins) {
      const geometries = list.map(g => g.index ? g.toNonIndexed() : g)
      part(parent, mergeGeometries(geometries), material)
    }
    this.bins.clear()
  }
}

function label(text: string, bg: string, fg: string, italic = false) {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 128
  const p = c.getContext('2d')!
  p.fillStyle = bg
  p.fillRect(0, 0, 512, 128)
  p.fillStyle = fg
  p.textAlign = 'center'
  p.textBaseline = 'middle'
  p.font = (italic ? 'italic ' : '') + '900 96px Arial'
  p.fillText(text, 256, 70, 464)
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return new THREE.MeshStandardMaterial({ map, roughness: .34, alphaTest: .4 })
}

const heroPlate = label('HR • 1970', '#11151a', '#f8c878')
const plates: Record<string, Mat> = {}
for (const [body, code] of Object.entries({ hatch: '2951', sedan: '4286', sport: '0632', pickup: '9314', patrol: '1402' })) {
  plates[body] = label('LC  ' + code, '#e6e3d8', '#16161d')
}
const patrolBadge = label('POLICE', 'transparent', '#f6f7fa', true)
const patrolBlue = metal(0x122959, .22)

// Original enamel badges. The silhouettes remain distinct when the wordmark
// is too small to read at driving distance.
const brands: Record<string, string> = {
  charger: 'Hellride', hatch: 'Mira', sedan: 'Solen', sport: 'Vireo', pickup: 'Brasa', patrol: 'Solen',
}

function emblem(brand: string, accent: string, icon: string) {
  const c = document.createElement('canvas')
  c.width = 768
  c.height = 192
  const p = c.getContext('2d')!
  p.fillStyle = '#0a1018'
  p.fillRect(0, 0, c.width, c.height)
  p.fillStyle = accent
  p.fill(new Path2D(icon))
  p.fillStyle = '#fff6e8'
  p.textBaseline = 'middle'
  p.textAlign = 'center'
  p.font = (brand === 'Hellride' || brand === 'Vireo' ? 'italic ' : '') + '900 128px Arial'
  p.fillText(brand.toUpperCase(), 457, 103, 556)
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  return new THREE.MeshStandardMaterial({ map, roughness: .34, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: .28 })
}

const badges: Record<string, Mat> = {
  Hellride: emblem('Hellride', '#fa9954', 'M21 164L75 31H111L90 80H156L72 175L93 111H64L45 164Z'),
  Mira: emblem('Mira', '#50e6cf', 'M14 145Q66 -54 92 92Q138 -38 157 145H122L112 91L81 156L58 91L46 145Z'),
  Solen: emblem('Solen', '#ffbc57', 'M20 126A63 63 0 0 1 146 126H116A33 33 0 0 0 50 126ZM30 142H136L116 163H50Z'),
  Vireo: emblem('Vireo', '#b6de56', 'M6 48L78 62L95 95L163 21L94 160L44 83ZM106 156L146 96L158 93L131 156Z'),
  Brasa: emblem('Brasa', '#ff6837', 'M17 136L46 56L66 82L95 24L144 137L93 166L108 126L90 99L69 133L79 167Z'),
}

function mountBadge(p: Panels, brand: string, y: number, z: number, width: number) {
  const dir = Math.sign(z)
  p.block(brand === 'Brasa' ? alloy : bright, width + .018, width * .25 + .018, .035, 0, y, z, .01)
  p.add(badges[brand], new THREE.PlaneGeometry(width, width * .25)
    .rotateY(dir < 0 ? Math.PI : 0).translate(0, y, z + dir * .019))
}

// The different front clips are built flat, then swept back with their
// fenders below. All the lamp inserts use the rig's working lamp material.
function frontClip(p: Panels, brand: string, w: number, y: number, z: number, base: number, head: Mat) {
  const intake = base + .134
  if (brand === 'Mira') {
    // Short, rounded nose with a shallow upper slot and a rising lower grille.
    p.block(seam, .672, .111, .049, 0, y, z - .012, .038)
    for (const s of sides) {
      p.line(alloy, [[s * .129, y, z - .041], [s * .31, y, z - .041]], .01)
      const x = s * .59
      p.oval(rubber, x, y, z - .009, .147, .129, .054)
      p.add(bright, new THREE.TorusGeometry(.111, .009, 8, 36).translate(x, y, z - .061))
      p.add(head, new THREE.TorusGeometry(.082, .012, 8, 32).translate(x, y, z - .066))
      p.oval(amber, s * .73, y - .018, z - .042, .027, .041, .018)
      p.block(carbon, .164, .079, .044, s * .6, intake, z - .065, .028)
      p.block(head, .121, .014, .014, s * .6, intake, z - .089, .006)
    }
    const smile = (u: number, t: number): Point =>
      [u * (.374 + .057 * t), intake + .042 * u * u + .068 * t, z - .079]
    p.add(seam, skin(row(22).map(t => [smile(2 * t - 1, -1), smile(2 * t - 1, 1)])))
    p.line(alloy, row(16).map(t => smile(2 * t - 1, -1)), .009)
    for (let j = -5; j <= 5; j++) p.line(carbon, [smile(j / 6, -.95), smile(j / 6, 1)], .008)
    mountBadge(p, brand, y, z - .053, .269)
  } else if (brand === 'Brasa') {
    // Upright steel frame, a bank of vertical fins and stacked light pods.
    p.block(alloy, 1.074, .389, .108, 0, y, z - .004, .041)
    p.block(seam, 1.014, .337, .044, 0, y, z - .05, .016)
    for (let i = -7; i <= 7; i++) p.block(carbon, .029, .306, .033, i * .064, y, z - .074, .011)
    p.block(alloy, 1.033, .071, .039, 0, y, z - .089, .01)
    p.block(seam, 1.078, .133, .036, 0, intake, z - .08, .015)
    for (const s of sides) {
      const x = .724 * s
      p.block(rubber, .354, .366, .099, x, y, z - .009, .023)
      p.block(amber, .24, .038, .046, x, y - .11, z - .062, .009)
      p.line(head, [[s * .593, y + .14, z - .082], [s * .829, y + .14, z - .082],
        [s * .849, y, z - .082], [s * .829, y - .143, z - .082], [s * .592, y - .143, z - .082]], .016)
      p.block(carbon, .211, .206, .192, x, intake, z - .061, .031)
      p.add(alloy, new THREE.TorusGeometry(.058, .012, 7, 24).translate(x, intake, z - .158))
      p.oval(head, x, intake, z - .156, .048, .048, .015)
      p.add(amber, new THREE.TorusGeometry(.043, .013, 8, 24).translate(.368 * s, intake - .087, z - .119))
    }
    mountBadge(p, brand, y, z - .118, .434)
  } else if (brand === 'Vireo') {
    // Low split chin and tapering blades, with three light elements per side.
    p.add(seam, skin(row(20).map(t => {
      const f = t * 2 - 1
      return [[f * .579, intake - .078, z - .09], [f * .419, intake + .119, z - .081]]
    })))
    for (let i = -5; i <= 5; i++) p.line(carbon, [[i * .089, intake - .074, z - .096], [i * .069, intake + .11, z - .088]], .006)
    p.line(carbon, row(16).map(t => [(t * 2 - 1) * .829, intake - .098, z - .132]), .021)
    for (const s of sides) {
      const blade = (t: number, v: number): Point =>
        [s * mix(.291, .868, t), y - .045 + .099 * t + v * (.034 + .028 * t), z - .048]
      p.add(seam, skin(row(20).map(t => [blade(t, -1), blade(t, 1)])))
      p.line(head, row(16).map(t => blade(t, .88)), .009)
      for (let i = 0; i < 3; i++) p.line(head, [blade(.47 + i * .149, -.63), blade(.553 + i * .149, .58)], .012)
      p.add(seam, skin(row(12).map(t => [
        [s * mix(.62, .84, t), intake - .074, z - .095],
        [s * mix(.468, .856, t), intake + .109 + t * .026, z - .088],
      ])))
      for (const i of [-1, 0, 1]) p.line(alloy, row(8).map(t => [s * mix(.62 - i * .031, .81, t), intake + .016 * t + i * .046, z - .099]), .006)
    }
    mountBadge(p, brand, y, z - .024, .274)
  } else if (brand === 'Hellride') {
    p.block(bright, 1.811 * w, .264, .114, 0, y, z + .008, .041)
    p.block(seam, 1.759 * w, .219, .043, 0, y, z - .034, .017)
    for (let i = -4; i <= 4; i++) p.block(carbon, 1.723 * w, .009, .02, 0, y + i * .018, z - .061)
    mountBadge(p, brand, y, z - .083, .366)
  } else {
    p.block(alloy, 1.012 * w, .203, .114, 0, y, z + .008, .041)
    p.block(seam, .951 * w, .171, .043, 0, y, z - .034, .017)
    for (let i = -4; i <= 4; i++) p.block(carbon, .89 * w, .009, .02, 0, y + i * .018, z - .061)
    p.add(seam, skin(row(20).map(t => {
      const u = 2 * t - 1
      return [[u * w * .506, intake - .052, z - .078], [u * w * .416, intake + .07, z - .078]]
    })))
    for (let j = -1; j <= 1; j++) p.line(carbon, row(16).map(t =>
      [(2*t-1) * w * (.454 - .019 * j), intake + j * .029, z - .08]), .006)
    for (const s of sides) {
      const x = s * w * .736
      p.oval(rubber, x, intake, z - .067, .105, .062, .022)
      p.add(alloy, new THREE.TorusGeometry(.04, .006, 6, 20).translate(x, intake, z - .089))
      p.oval(bright, x, intake, z - .087, .035, .035, .011)
    }
    mountBadge(p, brand, y, z - .086, .31)
  }
}


// Cut just the lettering from the supplied livery, keeping the paint below it
// reflective. Use the same reading direction on both doors.
const script = label('Hellride', 'transparent', '#ffdb99', true)
art.onTexture((key, map) => {
  if (key !== 'charger') return
  const mask = document.createElement('canvas')
  mask.width = 176
  mask.height = 68
  const ctx = mask.getContext('2d')!
  ctx.drawImage(map.image as CanvasImageSource, 776, 511, 176, 68, 0, 0, 176, 68)
  const data = ctx.getImageData(0, 0, 176, 68)
  for (let i = 0; i < data.data.length; i += 4) data.data[i + 3] = (data.data[i] - 33) * 2.5
  ctx.putImageData(data, 0, 0)
  script.map!.dispose()
  script.map = new THREE.CanvasTexture(mask)
  script.map.colorSpace = THREE.SRGBColorSpace
  script.map.anisotropy = 8
  script.needsUpdate = true
})

interface Cabin {
  // Opening at the belt and roof, then quarter window and seat positions.
  front: number
  back: number
  a: number
  c: number
  quarter: number
  seat: number
  sill: number
  top: number
}

const cabins: Record<string, Cabin> = {
  charger: { front: -.73, back: 1.88, a: -.055, c: 1.075, quarter: 1.29, seat: .36, sill: .923, top: 1.369 },
  hatch: { front: -1.02, back: 1.74, a: -.345, c: 1.385, quarter: 1.47, seat: .017, sill: .99, top: 1.529 },
  sedan: { front: -1.07, back: 1.67, a: -.28, c: .97, quarter: 1.39, seat: .045, sill: .985, top: 1.484 },
  sport: { front: -.89, back: 1.70, a: -.07, c: .80, quarter: 1.07, seat: .31, sill: .88, top: 1.286 },
  pickup: { front: -1.43, back: .405, a: -.95, c: .26, quarter: .20, seat: -.494, sill: 1.19, top: 1.797 },
}
cabins.patrol = cabins.sedan

export function coachwork(name: string, k: SimpleCarKind, axle: [number, number]) {
  const brand = brands[name], hatch = name === 'hatch'
  const hero = name === 'charger', truck = !!k.pickup, sport = !!k.spoiler
  const coupe = hero || sport
  const cab = cabins[name] ?? cabins.sedan
  const { front, back, a, c, quarter, seat, sill, top } = cab
  const h = k.L / 2, w = k.W / 2, r = k.wheelR
  const belt = w * (truck ? .933 : .878)
  const rail = w * (truck ? .824 : hatch ? .798 : sport ? .684 : .748)
  const bottom = truck ? .318 : sport ? .142 : hero ? .191 : .162
  const arch = r + (hero ? .049 : .048)
  const paint = new THREE.MeshPhysicalMaterial({
    color: k.color, metalness: .34, roughness: .265,
    clearcoat: 1, clearcoatRoughness: .097, side: THREE.DoubleSide,
  })
  const body = new THREE.Group()
  body.name = brand
  const panels = new Panels()
  const options = new Map<string, THREE.Group>()
  function option(id: string) {
    const group = new THREE.Group()
    group.visible = false
    options.set(id, group)
    body.add(group)
    return group
  }

  // Outer skin. Width, rocker tuck, wheel lips and shoulder height vary
  // independently along the car, with the waist pinched between both axles.
  const ends = (z: number) => smooth(Math.abs(z), h - .64, h)
  const corner = (z: number) => 1 - Math.sqrt(Math.max(0, 1 - smooth(Math.abs(z), h - .17, h) ** 2))
  const width = (z: number) => w - (truck ? .021 : .049) * ends(z) - .024 * corner(z)
    - (hero ? .046 : sport ? .062 : truck ? .006 : .024) * bell((z + .34) / .86)
    + (hero ? .018 : 0) * bell((z - axle[1]) / .54)
  const deck = (z: number) => sill
    - (truck ? .045 : hero ? .075 : hatch ? .164 : sport ? .149 : .174) * smooth(front - z, 0, h + front)
    + (hero ? -.034 : hatch ? -.047 : sport ? .057 : .024) * smooth(z, back, h) - .022 * corner(z)
  const shoulder = (z: number) => deck(z) - .04 + (hero ? .072 : .029) * bell((z - axle[1] - .14) / .80)
    + (hero ? .05 : .024) * bell((z - axle[0]) / .62)
  const base = (z: number) => bottom + (truck ? .144 : sport ? .063 : .106) * ends(z)
  const offset = (z: number) => Math.min(...axle.map(az => Math.abs(z - az)))
  const sideX = (z: number, y: number) => {
    const d = Math.hypot(offset(z), Math.max(0, y - r))
    const fraction = Math.max(0, (shoulder(z) - y) / (sill - bottom))
    return width(z) - .086 * fraction ** 2.6 - .021 * bell((fraction - .68) / .14) + .008 * bell((fraction - .235) / .095)
      - .018 * bell(fraction / .053) + .018 * bell((d - arch - .012) / .046)
  }
  const cheek = (s: number, z: number, y: number, proud = 0): Point => [s * (sideX(z, y) + proud), y, z]
  const cut = (z: number) => offset(z) > arch + 1e-6 ? base(z) : r + Math.sqrt(Math.max(0, arch ** 2 - offset(z) ** 2))
  const stations = [
    ...row(hero ? 76 : 44).map(t => mix(-h, h, t)).filter(z => offset(z) > arch + .015),
    ...axle.flatMap(az => [az - arch - .001, ...row(hero ? 38 : 24).map(t => az - arch * Math.cos(t * Math.PI)), az + arch + .001]),
    ...sides.flatMap(s => [.008, .033, .076, .125].map(e => s * (h - e))),
  ].sort((a, b) => a - b)
  const archPath = (s: number, az: number, extra: number, out: number) => {
    const radius = arch + extra
    return [cheek(s, az - radius, base(az - radius), out),
      ...row(hero ? 38 : 24).map(t => cheek(s, az - radius * Math.cos(t * Math.PI), r + radius * Math.sin(t * Math.PI), out)),
      cheek(s, az + radius, base(az + radius), out)]
  }
  const flares = new Panels()
  for (const s of sides) {
    const heights = [0, .085, .21, .29, .37, .52, .68, .84, .93, .97, 1]
    const fender = skin(stations.map(z => {
      const y = shoulder(z), x = sideX(z, y)
      return [
        ...heights.map(t => cheek(s, z, mix(cut(z), y, t))),
        [s * (x - .018), y + .021, z],
        [s * mix(x, belt, .43), mix(y + .03, deck(z), .32), z],
        [s * mix(x, belt, .75), mix(y + .025, deck(z), .77), z],
        [s * belt, deck(z), z],
      ] as Point[]
    }), s < 0)
    // The sample rows shorten abruptly at the wheel wells. Derive their
    // normals from the continuous panel, independent of triangulation.
    const { position: pos, normal } = fender.attributes
    for (let i = 0; i < pos.count; i++) {
      if (i % (heights.length + 4) >= heights.length) continue
      const y = pos.getY(i), z = pos.getZ(i), e = .003
      const ny = sideX(z, y - e) - sideX(z, y + e)
      const nz = sideX(z - e, y) - sideX(z + e, y)
      const len = Math.hypot(2 * e, ny, nz)
      normal.setXYZ(i, s * 2 * e / len, ny / len, nz / len)
    }
    panels.add(paint, fender)
    for (const az of axle) {
      const path = archPath(s, az, 0, 0)
      panels.add(rubber, skin(path.map(([x, y, z]) => [[x, y, z], [s * (w - .355), y, z]])))
      panels.add(seam, skin(path.map(([, y, z]) => [[s * (w - .355), y, z], [s * (w - .355), bottom, z]])))
      panels.line(hero ? alloy : paint, path, hero ? .008 : .009)
      if (truck) {
        const trim = [[0, .021], [.021, .051], [.068, .034], [.094, .006]].map(([dr, dx]) => archPath(s, az, dr, dx))
        panels.add(carbon, skin(trim))
        for (let i = 1; i < trim[2].length; i += 4) panels.oval(alloy, ...trim[2][i], .006, .01, .01)
      }
      if (hero) {
        const flare = [[0, .073], [.012, .085], [.038, .064], [.068, .003]].map(([dr, dx]) => archPath(s, az, dr, dx))
        flares.add(paint, skin(flare))
        flares.line(rubber, flare[3], .006)
        for (let i = 1; i < flare[2].length; i += 5) flares.oval(bright, ...flare[2][i], .007, .01, .01)
      }
    }
  }
  if (hero) flares.bake(option('wide:arches'))
  const floor = truck ? sill - .47 : sill - .17
  panels.block(seam, 2 * w - .68, floor - bottom, 2 * h - .32, 0, (floor + bottom) / 2, 0, .03)
  const hood = (x: number, z: number) => {
    const u = Math.abs(x) / belt
    const bulge = hero && z < front ? .044 * (1 - smooth(u, .3, .51))
      * smooth(z, -h + .16, -h + .85) * smooth(front - z, 0, .26) : 0
    return deck(z) + (.032 * (1 - u ** 2) + .009 * bell((u - .765) / .066))
      * smooth(Math.max(front - z, z - back), 0, .17) + bulge
  }
  for (const [z0, z1] of [[-h, front], [back, h]]) {
    if (truck && z0 > 0) continue
    const zs = [z0, ...stations.filter(z => z > z0 && z < z1), z1]
    panels.add(paint, skin(zs.map(z => row(hero ? 36 : 20).map(t => {
      const x = mix(-belt, belt, t)
      return [x, hood(x, z), z]
    })), true))
    for (const s of sides) {
      panels.line(seam, row(16).map(t => {
        const z = mix(z0 + .045, z1 - .04, t), x = s * belt * (.854 + .035 * (1 - t))
        return [x, hood(x, z) + .001, z]
      }), .0045)
    }
    for (const z of [z0 + .045, z1 - .04]) {
      panels.line(seam, row(16).map(t => {
        const x = (2 * t - 1) * belt * (z === z0 + .045 ? .889 : .854)
        return [x, hood(x, z) + .001, z]
      }), .004)
    }
  }

  // Each pane is flat in its own local XY coordinates. Keep the actual
  // dimensions on PlaneGeometry for Vehicle.cabinHit and window decals.
  const panes: THREE.Mesh[] = []
  function pane(bl: Point, br: Point, tl: Point, tr: Point) {
    const origin = new THREE.Vector3(...bl)
    const u = new THREE.Vector3(...br).sub(origin).normalize()
    const n = new THREE.Vector3().crossVectors(u, new THREE.Vector3(...tl).sub(origin)).normalize()
    const v = new THREE.Vector3().crossVectors(n, u)
    const pts = [tl, tr, bl, br].map(p => new THREE.Vector3(...p).sub(origin))
    const low = Math.min(...pts.map(p => p.dot(u))), high = Math.max(...pts.map(p => p.dot(u)))
    const height = pts[0].dot(v), center = (low + high) / 2
    const geo = new THREE.PlaneGeometry(high - low, height)
    pts.forEach((p, i) => geo.attributes.position.setXY(i, p.dot(u) - center, p.dot(v) - height / 2))
    const mesh = new THREE.Mesh(geo, glass)
    mesh.position.copy(origin).addScaledVector(u, center).addScaledVector(v, height / 2)
    mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, v, n))
    mesh.userData.windowPane = true
    panes.push(mesh)
  }
  pane([belt, sill, front], [-belt, sill, front], [rail, top, a], [-rail, top, a])
  const inset = hero ? .132 : .06
  pane([-belt + inset, sill, back], [belt - inset, sill, back], [-rail + inset, top, c], [rail - inset, top, c])
  const pillar = seat + (coupe ? .395 : .257)
  const seal = hero ? bright : alloy
  const rear = c - (hero ? .199 : .039)
  for (const s of sides) {
    const A: Point = [s * belt, sill, front], B: Point = [s * rail, top, a]
    const C: Point = [s * rail, top, rear], D: Point = [s * belt, sill, quarter]
    const E: Point = [s * (rail - inset), top, c], F: Point = [s * (belt - inset), sill, back]
    if (s < 0) pane(A, D, B, C)
    else pane(D, A, C, B)
    // Taper the C pillar to a long buttress on the coupe.
    panels.add(paint, skin(row(12).map(t => {
      const x = mix(belt, rail, t), y = mix(sill, top, t)
      const z = mix(quarter, rear, t), end = mix(back, c, t)
      return [[s * x, y, z], [s * (x + .019), y, mix(z, end, .3)],
        [s * (x + .008), y + .011 * Math.sin(t * Math.PI), end], [s * (x - inset), y, end]]
    })))
    panels.line(paint, [A, B], hero ? .03 : .039, 10)
    // Radiused transitions into the roof and the base of the pillars.
    panels.oval(paint, ...B, .04, .035, .063)
    panels.oval(paint, s * (rail - .022), top + .01, c - .011, .059, .038, .067)
    panels.oval(paint, ...A, .04, .033, .049)
    panels.line(rubber, [[B[0] - s * .013, top - .015, a], [C[0] - s * .013, top - .015, rear]], .022)
    panels.line(paint, [[s * rail, top + .01, a], [s * rail, top + .029, (a + c) / 2], [s * rail, top + .01, c]], hero ? .025 : .035)
    panels.line(paint, [E, F], .028)
    panels.line(seal, [[E[0]-s*.023, top, c], [F[0]-s*.023, sill, back]], .012)
    panels.line(seal, [A, D], .014)
    panels.line(seal, [B, C], .015)
    panels.line(seal, [C, D], .014)
    panels.line(seal, [[A[0] + s * .017, sill, front + .009], [B[0] + s * .017, top, a + .009]], .015)
    if (!truck) {
      panels.line(coupe ? seal : rubber, [[s * belt, sill, pillar], [s * rail, top, pillar + .02]], coupe ? .012 : .049)
      if (!coupe) panels.line(rubber, [[s * belt, sill, pillar - .041], [s * rail, top, pillar - .021]], .022)
    }
    if (hatch) {
      panels.line(rubber, [[s * belt, sill, 1.16], [s * rail, top, 1.125]], .026)
      panels.line(carbon, [[s * (rail - .05), top + .059, a], [s * (rail - .05), top + .132, (a + c) / 2], [s * (rail - .05), top + .059, c]], .018)
      for (const z of [a, c]) panels.block(carbon, .039, .074, .1, s * (rail - .05), top + .03, z, .018)
    }
    if (hero) panels.line(bright, [[s * belt, sill, -.155], [s * mix(belt, rail, .81), mix(sill, top, .81), -.165]], .009)
    panels.line(rubber, [[s * .68, sill + .024, front + .011], [s * .17, sill + .044, front + .047]], .009)
    // Mirrors with chromed stalks, a dark gasket and a separate reflector.
    const mz = front + (hero ? .422 : .285)
    panels.line(hero ? bright : rubber, [[s * (belt + .016), sill - .011, mz + .06], [s * (w + .036), sill + .092, mz]], .022)
    panels.oval(hero ? bright : paint, s * (w + .057), sill + .099, mz, .115, .063, .083)
    panels.oval(rubber, s * (w + .06), sill + .099, mz + .044, .107, .059, .039)
    panels.oval(bright, s * (w + .06), sill + .099, mz + .066, .096, .048, .022)
  }
  const roof = (x: number, z: number) => {
    const u = x / rail, v = (z - a) / (c - a)
    return top + .021 + .042 * (1 - u ** 4) + (hatch ? .09 : sport ? .033 : .045) * Math.sin(v * Math.PI) - .02 * u ** 10
  }
  panels.add(paint, skin(row(20).map(t => {
    const z = mix(a, c, t)
    return row(26).map(u => {
      const x = (2 * u - 1) * rail
      return [x, roof(x, z), z]
    })
  }), true))
  for (const s of sides) {
    const z = s === -1 ? a : c
    panels.add(paint, skin(row(26).map(t => {
      const x = mix(-rail, rail, t)
      return [[x, roof(x, z), z], [x, top, z + s * .022], [x, top - .015, z]]
    })))
    panels.line(rubber, [[-rail, top - .009, z], [rail, top - .009, z]], .018)
    panels.line(seal, [[-rail, top - .002, z + s * .019], [rail, top - .002, z + s * .019]], .011)
    panels.line(seal, [[-belt, sill, s === -1 ? front : back], [belt, sill, s === -1 ? front : back]], .011)
    panels.add(paint, skin(row(20).map(t => {
      const z = mix(a, c, t), x = s * rail
      return [[x, roof(x, z), z], [x + s * .015, top + .003, z], [x, top - .017, z]]
    })))
    panels.line(seal, [[s * rail, top, a], [s * rail, top, c]], .016)
    panels.block(rubber, .042, .35, back - front, s * (belt - .025), sill - .181, (back + front) / 2)
  }

  panels.block(rubber, rail * 1.968, .043, c - a, 0, top + .011, (a + c) / 2, .02)
  panels.block(rubber, 2 * belt, .061, back - seat - .61, 0, sill - .045, (back + seat + .61) / 2)
  const copper = metal(0xe98e51, .28, .54)
  const stripe = new Panels()
  const scratches = [new Panels(), new Panels(), new Panels()]
  for (const s of sides) {
    const start = Math.max(front + .045, axle[0] + arch + .021)
    const stop = truck ? quarter : pillar
    const low = bottom + .098
    const door = (z: number, end: number, rearDoor = false) => {
      const pts: Point[] = []
      const lower = (q: number) => Math.max(low, cut(q) + .022)
      for (const t of row(10)) pts.push(cheek(s, z, mix(shoulder(z), lower(z) + .05, t), .001))
      pts.push(cheek(s, z + .025, lower(z) + .009))
      for (const t of row(14)) {
        const q = mix(z + .068, end - .075, t)
        pts.push(cheek(s, q, lower(q)))
      }
      pts.push(cheek(s, end - .024, lower(end) + .009))
      const upper = rearDoor ? end + .217 : end
      for (const t of row(14)) {
        const q = mix(end, upper, smooth(t, .32, .92))
        pts.push(cheek(s, q, mix(lower(end) + .05, shoulder(q), t), .001))
      }
      panels.line(seam, pts, .0055)
      for (const q of [z, upper]) panels.line(seam, [cheek(s, q, shoulder(q)), [s * (belt + .055), mix(shoulder(q), sill, .5) + .018, q], [s * belt, sill, q]], .0045)
      const y = sill - .135, hz = upper - .154, x = sideX(hz, y)
      panels.oval(rubber, s * x, y, hz, .011, .035, .105)
      panels.block(hero ? bright : alloy, .032, .027, .166, s * (x + .017), y + .004, hz, .012)
      if (hero) panels.oval(bright, s * x, y - .06, hz + .063, .008, .015, .015)
    }
    door(start, stop)
    if (!coupe && !truck) door(stop, Math.min(quarter - .12, axle[1] - arch - .035), true)
    const rocker = row(24).map(t => cheek(s, mix(axle[0] + arch + .04, axle[1] - arch - .04, t), bottom + .051))
    panels.line(hero ? bright : carbon, rocker, hero ? .012 : .018)
    const sideMark = (mat: Mat, from: number, to: number, y: number, size: number) => {
      const g = skin(row(6).map(v => row(18).map(u => cheek(s, mix(from, to, s < 0 ? u : 1 - u), y + size * v, mat === patrolBadge ? .016 : .008))))
      panels.add(mat, g)
    }
    if (hero) {
      // The twin copper rules climb the haunch. Project both strips onto
      // the skin so they wrap the rear fender without crossing the cutout.
      for (const [dy, thickness] of [[0, .057], [.073, .009]]) {
        const zs = row(146).map(t => mix(-1.155, h - .092, t))
        stripe.add(copper, skin(zs.map(z => {
          const climb = smooth(z, .34, .966)
          const line = .598 + .207 * climb - .048 * smooth(z, 1.65, h)
          const taper = .27 + .73 * smooth(z, -1.16, -.22)
          return row(3).map(u => cheek(s, z, line + (dy + thickness * u) * taper, .004))
        })))
      }
      sideMark(script, -.349, .34, .382, .206)
      sideMark(badges.Hellride, -1.116, -.822, .677, .074)
      for (const [i, z] of [-.78, .43, 2.162].entries()) {
        for (let j = 0; j < 6; j++) {
          const len = .07 + .13 * Math.abs(Math.sin(j * 15))
          const y = .455 + i * .061 + .078 * Math.cos(j * 4 + s)
          scratches[i].line(j % 2 ? alloy : seam, row(5).map(t =>
            cheek(s, z + t * len, y - t * .046 + .008 * Math.sin(t * 5 + j), .009)), .002 + j * .0009)
        }
      }
    }
    if (sport) {
      panels.add(carbon, skin(row(13).map(t => {
        const z = .529 + .383 * t
        return [cheek(s, z, .217 + .118 * t, .012), cheek(s, z, .233 + .378 * t, .012)]
      })))
      panels.line(alloy, row(12).map(t => cheek(s, .529 + .383 * t, .233 + .378 * t, .015)), .006)
    }
    if (truck) {
      panels.block(carbon, .177, .064, 1.66, s * .976, bottom - .066, -.241, .02)
      for (const z of [-.941, .287]) panels.line(alloy, [[s * .947, bottom - .042, z], [s * .847, bottom + .113, z]], .03)
      panels.line(rubber, row(9).map(t => cheek(s, .425, mix(bottom, shoulder(.425), t), .005)), .01)
    }
    if (k.patrol) {
      sideMark(patrolBlue, axle[0] + arch + .02, axle[1] - arch - .02, .44, .31)
      sideMark(patrolBadge, -.86, .17, .475, .25)
    }
    if (s === -1) {
      const z = hero ? 1.96 : h - .478, y = shoulder(z) - (hero ? .238 : .139)
      const x = sideX(z, y)
      panels.oval(seam, -x, y, z, .011, .074, .074)
      panels.oval(hero ? bright : paint, -x - .004, y, z, .015, .068, .068)
      if (hero) panels.oval(alloy, -x - .016, y, z, .008, .046, .046)
    }
    for (const dir of sides) {
      const z = dir * (h - (hero ? .228 : hatch ? .253 : .353)), y = deck(z) - (hero ? .254 : .177)
      panels.oval(alloy, s * sideX(z, y), y, z, .014, .029, .081)
      panels.oval(dir < 0 ? amber : red, s * (sideX(z, y) + .012), y, z, .012, .018, .061)
    }
  }
  stripe.bake(body)
  const damage = scratches.map(batch => {
    const group = new THREE.Group()
    group.visible = false
    batch.bake(group)
    body.add(group)
    return group
  })

  const head = metal(0xc3cdd5, .164, .49)
  if (hero) head.map = reflectorMap()
  head.emissive.setHex(0xffedc1)
  const tail = metal(0xaa1317, .175, .38)
  tail.emissive.setHex(0xe00903)
  const housing = bright.clone()
  const lenses: THREE.Mesh[] = []
  const exhaustPoints: THREE.Object3D[] = []
  const frontY = deck(-h) - (truck ? .23 : hero ? .174 : hatch ? .148 : .135), rearY = deck(h) - .172
  frontClip(panels, brand, w, frontY, -h, base(-h), head)
  const rearLamps = new Panels()
  for (const dir of sides) {
    const z = dir * h, y = dir < 0 ? frontY : rearY
    // Close the rolled shoulder all the way up to the crowned deck.
    panels.add(paint, skin(row(30).map(t => {
      const x = mix(-belt, belt, t)
      return [[x, shoulder(z) - .008, z + dir * .002], [x, hood(x, z), z + dir * .002]]
    })))
    for (const s of sides) {
      const by = shoulder(z), x = sideX(z, by)
      panels.add(paint, skin([
        [[s * x, by, z], [s * belt, by - .01, z]],
        [[s * (x - .018), by + .021, z], [s * belt, deck(z), z]],
      ]))
    }
    // Bring the valance around the corners, below the chrome bumper.
    panels.add(paint, skin(row(22).map(t => {
      const by = mix(base(z), shoulder(z), t), ex = sideX(z, by)
      return row(18).map(u => {
        const f = u * 2 - 1
        return [f * ex, by, z]
      })
    })))

    const bumper = (mat: Mat, wr: number, yc: number, depth: number, thick: number, offset: number) => {
      const strip = row(40).map(t => {
        const f = 2 * t - 1
        const reach = offset - (hero ? .052 : .029) * f ** 4 - .061 * f ** 14
        const radius = thick * (1 - .27 * f ** 18)
        return [[-depth,-.64],[-depth,-1],[0,-1],[.011,-.76],[.013,0],[.011,.73],[0,1],[-depth,1],[-depth,-.64]]
          .map(([dz, dy]): Point => [f * (wr + Math.min(0, dz) * f ** 14 * .72), yc + radius * dy, z + dir * (reach + dz)])
      })
      panels.add(mat, skin(strip))
      for (const edge of [strip[0], strip[strip.length - 1]]) {
        const mid: Point = [(edge[0][0] + edge[4][0]) / 2, yc, (edge[0][2] + edge[4][2]) / 2]
        panels.add(mat, skin(edge.map(point => [point, mid])))
      }
    }
    const by = base(z) + (hero ? .104 : .019)
    bumper(hero ? bright : carbon, w * .955, by, .115, hero ? .057 : .034, .096)
    if (hero) {
      bumper(rubber, w * .937, by - .01, .012, .012, .108)
    } else {
      bumper(truck ? carbon : paint, w * .955, by + .117, .144, .121, .057)
      bumper(alloy, w * .938, by + .018, .016, .009, .086)
    }
    if (dir > 0 && hero) {
      panels.block(bright, 1.811 * w, .264, .114, 0, y, z - .008, .041)
      panels.block(seam, 1.759 * w, .219, .043, 0, y, z + .034, .017)
    }
    if (dir > 0) {
      const py = hero ? base(z) + .098 : y - (truck ? .142 : .106)
      panels.block(bright, .475, .147, .045, 0, py, z + (hero ? .128 : .049), .017)
      panels.add(hero ? heroPlate : plates[name], new THREE.PlaneGeometry(.448, .126).translate(0, py, z + (hero ? .153 : .073)))
      panels.block(alloy, .49, .021, .042, 0, py + .084, z + (hero ? .099 : .066), .01)
      mountBadge(panels, brand, y + (hero ? 0 : .055), z + (hero ? .068 : .033), hero ? .209 : truck ? .358 : .282)
    }
  }
  for (const s of sides) {
    if (brand === 'Solen') {
      const span = .078
      const rise = .057
      const lightRail = (t: number, v: number, depth: number): Point => {
        const taper = 1 - .48 * t ** 5
        return [s * w * mix(.487, .921, t), frontY + rise * (t - .36) + v * span * taper, -h - depth]
      }
      panels.add(rubber, skin([[lightRail(1, -1, -.02), lightRail(1, -1, .043)],
        [lightRail(1, 1, -.02), lightRail(1, 1, .043)]]))
      panels.add(rubber, skin(row(16).map(t =>
        [lightRail(t, -1, -.02), lightRail(t, -1, .043), lightRail(t, 1, .043), lightRail(t, 1, -.014)])))
      panels.line(bright, row(12).map(t => lightRail(t, -.98, .048)), .006)
      panels.line(head, row(12).map(t => lightRail(t, .859, .05)), .009)
      panels.line(amber, [lightRail(.89, -.61, .051), lightRail(.96, -.3, .051), lightRail(.945, .67, .051)], .009)
    }
    for (const i of hatch || sport ? [0] : [0, 1]) {
      const lr = hero ? .086 : hatch ? .057 : sport ? .021 : truck ? .052 : i ? .048 : .037
      const x = s * (hatch ? .59 : sport ? .449 : truck ? .648 + .126 * i : w * (hero ? .545 + .201 * i : .595 + .142 * i))
      const y = frontY + (hero || hatch ? 0 : truck ? .012 : sport ? -.021 : -.014 + i * .016)
      const z = -h - (hero ? .074 : hatch || truck ? .072 : .049)
      panels.add(housing, new THREE.TorusGeometry(lr, hero ? .011 : .005, 8, 32).translate(x, y, z))
      panels.add(alloy, new THREE.TorusGeometry(lr * .73, .004, 6, 28).translate(x, y, z - .011))
      if (!hero) {
        panels.add(seam, new THREE.CircleGeometry(lr * .62, 24).rotateY(Math.PI).translate(x, y, z - .022))
        panels.oval(head, x, y, z - .024, lr * .49, lr * .49, .006)
        panels.oval(bright, x + .004, y + .009, z - .029, .008, .004, .002)
      }
      const lens = new THREE.SphereGeometry(1, 24, 12)
      const p = lens.attributes.position
      for (let j = 0; j < p.count; j++) lens.attributes.uv.setXY(j, .5 + p.getX(j) / 2, .5 + p.getY(j) / 2)
      lenses.push(part(body, lens.scale(lr * .932, lr * .932, .022).translate(x, y, z), head))
    }
    if (hero) {
      panels.block(amber, .196, .038, .049, s * .63, bottom + .141, -h - .025, .013)
      panels.block(rubber, .461, .026, .019, s * .268, bottom + .137, -h - .014, .009)
      panels.block(alloy, .715, .153, .021, s * .473, rearY, h + .061, .01)
      rearLamps.block(tail, .686, .131, .024, s * .473, rearY, h + .073, .012)
      for (let j = 1; j < 18; j++) panels.block(j % 6 ? red : seam, j % 6 ? .003 : .02, .13, .008, s * (.13 + j * .038), rearY, h + .084)
      panels.block(red, .68, .01, .008, s * .473, rearY, h + .086)
    } else if (truck) {
      const x = s * .791
      panels.block(rubber, .214, .414, .09, x, rearY - .068, h - .003, .035)
      rearLamps.block(tail, .172, .376, .07, x, rearY - .068, h + .023, .031)
      panels.block(bright, .167, .074, .018, x, rearY - .086, h + .061, .007)
      panels.line(seam, [[s * .652, deck(h), h + .015], [s * .652, rearY - .289, h + .015], [s * .568, rearY - .313, h + .015], [0, rearY - .313, h + .015]], .005)
    } else if (hatch) {
      panels.oval(rubber, s * .583, rearY, h + .004, .149, .15, .043)
      rearLamps.oval(tail, s * .583, rearY, h + .027, .131, .131, .038)
      panels.add(bright, new THREE.TorusGeometry(.064, .008, 6, 24).translate(s * .583, rearY, h + .065))
      panels.oval(amber, s * .583, rearY, h + .06, .048, .048, .013)
    } else if (sport) {
      panels.add(rubber, skin(row(20).map(t => {
        const x = s * mix(.171, .848, t)
        return [[x, rearY - .065 + .021 * t, h + .037], [x, rearY + .043 + .021 * t, h + .037]]
      })))
      for (const dy of [-.023, .023]) rearLamps.line(tail, row(16).map(t =>
        [s * mix(.192, .823, t), rearY + dy + .021 * (t - .5), h + .047]), .012)
    } else {
      panels.block(rubber, w * .584, .183, .092, s * .612 * w, rearY, h - .007, .034, 0, s * .084)
      rearLamps.block(tail, w * .549, .156, .068, s * .611 * w, rearY, h + .017, .024, 0, s * .084)
      panels.block(bright, .211, .036, .015, s * .488 * w, rearY - .027, h + .052, .007)
      panels.block(red, .218, .033, .029, s * .68 * w, base(h) + .106, h + .062, .011)
      for (const i of [-1, 1]) panels.block(red, .41, .011, .013, s * .612 * w, rearY + .037 + i * .013, h + .053, .004, 0, s * .084)
      panels.line(seam, [[s * .634, deck(h) - .009, h + .006], [s * .558, rearY + .118, h + .006],
        [s * .252, rearY + .069, h + .009], [s * .249, rearY - .191, h + .009], [s * .207, rearY - .239, h + .006], [0, rearY - .241, h + .004]], .0045)
    }
    if (hero || sport || s < 0) {
      const x = s * (sport ? .663 : .586), y = bottom + (sport ? .052 : .077)
      panels.add(bright, new THREE.CylinderGeometry(.052, .048, .294, 24, 1, true).rotateX(Math.PI / 2).translate(x, y, h - .051))
      panels.add(seam, new THREE.CircleGeometry(.048, 24).translate(x, y, h + .088))
      panels.add(bright, new THREE.TorusGeometry(.049, .004, 6, 24).translate(x, y, h + .096))
      const marker = new THREE.Object3D()
      marker.position.set(x, y, h + .1)
      body.add(marker)
      exhaustPoints.push(marker)
    }
  }
  const lampGroup = new THREE.Group()
  rearLamps.bake(lampGroup)
  const tailMesh = lampGroup.children[0] as THREE.Mesh
  body.add(tailMesh)
  const sirens: THREE.MeshStandardMaterial[] = []
  if (k.patrol) {
    panels.block(rubber, 1.22, .051, .251, 0, top + .09, .29, .021)
    for (const s of sides) {
      const m = metal(s < 0 ? 0x93151b : 0x102584, .15)
      m.emissive.setHex(s < 0 ? 0xff1616 : 0x1042ff)
      m.emissiveIntensity = 0
      sirens.push(m)
      panels.block(m, .539, .091, .234, s * .304, top + .149, .29, .032)
    }
  }
  if (truck) {
    const mid = (back + h) / 2, bed = h - back
    panels.block(rubber, 2 * belt, .05, bed, 0, sill - .392, mid)
    for (let i = -6; i <= 6; i++) panels.block(carbon, .043, .021, bed, i * .134, sill - .36, mid)
    for (const s of sides) {
      panels.block(paint, .135, .426, bed, s * (belt - .055), sill - .178, mid, .029)
      panels.block(rubber, .332, .219, 1.07, s * .724, sill - .301, axle[1], .097)
      panels.block(rubber, .137, .023, bed, s * (belt - .055), sill + .042, mid, .01)
      panels.block(paint, belt * 2, .417, .091, 0, sill - .179, mid + s * (bed / 2 - .049), .036)
    }
    panels.block(carbon, .224, .036, .035, 0, sill - .033, h + .014, .011)
  }
  if (sport || hero) {
    const wing = new Panels(), y = deck(h - .24)
    wing.block(carbon, 1.812, .048, .258, 0, y + .234, h - .193, .023, -.148)
    for (const s of sides) {
      wing.block(carbon, .036, .286, .113, s * .519, y + .105, h - .231, .012, .21)
      wing.block(carbon, .028, .108, .291, s * .898, y + .237, h - .199, .013, -.16)
    }
    wing.bake(hero ? option('spoiler:wing') : body)
  }
  if (hero) {
    const spoiler = new Panels(), scoop = new Panels(), vents = new Panels(), skirts = new Panels()
    const chin = new Panels(), splitter = new Panels(), diffuser = new Panels()
    spoiler.block(paint, 1.721, .106, .222, 0, deck(h - .13) + .034, h - .111, .044, -.208)
    scoop.block(paint, .802, .186, 1.051, 0, .975, -1.51, .072, .077)
    scoop.block(rubber, .661, .063, .056, 0, 1.034, -2.029, .026)
    for (const s of sides) {
      vents.block(rubber, .278, .024, .67, s * .534, .934, -1.354, .012, -.047)
      for (let i = 0; i < 7; i++) vents.block(carbon, .268, .031, .057, s * .534, .934 + i * .004, -1.62 + i * .083, .01, .216)
      skirts.block(carbon, .128, .098, 2.101, s * .897, .202, -.199, .022)
    }
    chin.block(carbon, 1.879, .227, .243, 0, .254, -h + .008, .063, -.156)
    splitter.block(carbon, 1.977, .041, .523, 0, 0, 0, .019)
    for (const s of sides) splitter.line(alloy, [[s * .59, .018, -.224], [s * .592, .114, -.086]], .007)
    const lip = option('front:splitter')
    lip.position.set(0, .279, -h + .016)
    splitter.bake(lip)
    diffuser.block(carbon, 1.539, .084, .417, 0, .182, h - .087, .035)
    for (let i = -3; i <= 3; i++) diffuser.block(carbon, .022, .107, .438, i * .144, .18, h - .071, .009, -.099)
    spoiler.bake(option('spoiler:lip'))
    chin.bake(option('front:chin'))
    scoop.bake(option('hood:scoop'))
    vents.bake(option('hood:vented'))
    skirts.bake(option('skirts:blades'))
    diffuser.bake(option('rear:diffuser'))
  }
  panels.bake(body)
  if (!hero) {
    // Sweep the light clusters, grille, deck and valances round the same
    // corners. Transform their normals with the local slope of the sweep.
    body.traverse(child => {
      if (!(child instanceof THREE.Mesh)) return
      const { position, normal } = child.geometry.attributes
      const n = new THREE.Vector3()
      for (let i = 0; i < position.count; i++) {
        const z = position.getZ(i), t = smooth(Math.abs(z), h - .481, h - .038)
        if (!t) continue
        const u = position.getX(i) / w, f = Math.sign(z) * t
        const curve = truck ? .28 : hatch ? 1.16 : sport ? 1.31 : 1
        const bend = curve * (.121 * u ** 2 + .157 * u ** 6)
        const slope = curve * (.242 * u + .942 * u ** 5) / w
        position.setZ(i, z - f * bend)
        n.fromBufferAttribute(normal, i)
        n.x += n.z * f * slope
        n.normalize()
        normal.setXYZ(i, n.x, n.y, n.z)
      }
    })
  }
  return { body, panes, cab, paint, copper, options, damage, head, housing, lenses, tailMesh, tail, sirens, exhaustPoints }
}

// Concentric reflector bands and the vertical flutes of a sealed-beam lens.
function reflectorMap() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const p = c.getContext('2d')!
  const g = p.createRadialGradient(128, 128, 0, 128, 128, 128)
  for (const [at, color] of [[0,'#edf6ff'],[.11,'#89949c'],[.16,'#273540'],[.25,'#59666a'],
    [.62,'#d7e3ed'],[.72,'#b4c6ce'],[.85,'#515e64'],[.89,'#eee8df'],[1,'#1b2431']] as const) g.addColorStop(at, color)
  p.fillStyle = g
  p.fillRect(0,0,256,256)
  for (let i = 0; i < 256; i += 9) {
    p.fillStyle = 'rgba(255,255,255,.52)'
    p.fillRect(i, 0, 2, 256)
    p.fillStyle = 'rgba(15,27,42,.49)'
    p.fillRect(i + 3, 0, 2, 256)
    p.fillRect(0, i, 256, 1)
  }
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

const leather = metal(0x28272a, .64, .04)
const saddle = metal(0x71442d, .54, .06)
const burgundy = metal(0x861c19, .62, .08)

export function cabinTrim(cab: Cabin, hero: boolean, cfg: Record<string, string>) {
  const { seat, sill, front, back, top } = cab
  const p = new Panels(), group = new THREE.Group()
  const bucket = cfg.seats === 'buckets'
  const race = cfg.wheel === 'race'
  const dash = cfg.dash === 'carbon' ? carbon : leather
  const covering = bucket ? burgundy : hero ? saddle : leather
  const pad = (s: number, z: number, backSeat: boolean) => {
    const x = s * .4, y = sill + (top - sill) * (backSeat ? .414 : .659)
    p.block(covering, .516, .114, .494, x, sill - .279, z, .055)
    p.block(covering, .488, .46, .135, x, sill - .03, z + .191, .059, .16)
    p.block(covering, .319, .338, .082, x, sill - .009, z + .145, .034, .16)
    if (!backSeat) {
      for (const dir of sides) {
        p.block(bucket ? burgundy : leather, .078, .438, bucket ? .232 : .166, x + dir * .207, sill - .026, z + .139, .039, .178)
        p.line(alloy, [[x + dir * .071, sill + .132, z + .224], [x + dir * .071, y, z + .244]], .009)
      }
      if (hero) for (let i = 0; i < 6; i++) {
        p.block(covering, .31, .035, .025, x, sill - .113 + .043 * i, z + .081 + i * .007, .01, .16)
      }
    }
    p.block(covering, .271, .146, .128, x, y, z + .237, .058, .12)
  }
  for (const s of sides) {
    pad(s, seat, false)
    if (back - seat > 1.18) pad(s, seat + .777, true)
  }
  p.block(rubber, 1.482, .17, .428, 0, sill - .087, front + .15, .066)
  p.block(dash, 1.455, .114, .113, 0, sill - .066, front + .352, .028)
  p.block(hero && cfg.dash !== 'carbon' ? saddle : alloy, 1.374, .035, .017, 0, sill - .063, front + .407)
  p.block(leather, .21, .19, .75, 0, sill - .212, seat - .176, .042)
  p.line(alloy, [[0, sill - .15, seat - .261], [0, sill, seat - .229]], .014)
  p.oval(rubber, 0, sill, seat - .229, .029, .034, .029)
  const dx = -.4, dy = sill + .097, dz = seat - .509, radius = race ? .132 : .176
  p.line(rubber, [[dx, sill - .061, front + .28], [dx, dy, dz]], .033)
  p.add(race ? carbon : rubber, new THREE.TorusGeometry(radius, race ? .021 : .016, 8, 32).rotateX(-.391).translate(dx, dy, dz))
  for (const angle of [0, Math.PI, -Math.PI / 2]) {
    const spoke = new THREE.BoxGeometry(radius, .026, .016).translate(radius / 2, 0, 0)
    p.add(alloy, spoke.rotateZ(angle).rotateX(-.391).translate(dx, dy, dz))
  }
  p.oval(rubber, dx, dy, dz, .055, .055, .035)
  p.oval(alloy, dx, dy, dz + .033, .027, .027, .006)
  p.line(rubber, [[0, top, cab.a + .034], [0, top - .095, cab.a + .011]], .008)
  p.block(rubber, .212, .062, .03, 0, top - .098, cab.a + .014, .014)
  p.block(alloy, .202, .053, .012, 0, top - .098, cab.a + .03, .006)
  if (cfg.cage === 'half') {
    const z = seat + .511
    for (const s of sides) {
      p.line(alloy, [[s * .699, sill - .257, z], [s * .68, top - .14, z], [s * .604, top - .035, z], [0, top - .035, z]], .025)
      p.line(alloy, [[s * .631, sill - .203, z], [-s * .635, top - .08, z]], .022)
    }
  }
  p.bake(group)
  return group
}
