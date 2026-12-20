import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { portrait } from './luke'

// Coordinates are relative to the window sill. Merge each occupant for traffic.
export function occupant(driver: boolean, police: boolean, luke = false) {
  const group = new T.Group()
  const parts: T.BufferGeometry[] = []
  const pick = (palette: number[]) => palette[Math.floor(Math.random()*palette.length)]
  const skin = luke ? 0xc68f77 : pick([0xd59d79,0x985e41,0xe5b597,0x794634])
  const shirt = luke ? 0xe1d7bc : police ? 0x263957 : pick([0xa5382e,0x367988,0xebad47,0x38435c,0xeee8da])
  const hair = pick([0x251916,0x412b20,0x97653f,0x29282a])
  function oval(x:number,y:number,z:number,w:number,h:number,d:number,color:number,tilt=0) {
    const geo = new T.SphereGeometry(1,14,10)
    geo.scale(w,h,d).rotateX(tilt).translate(x,y,z)
    const rgb = new T.Color(color)
    const colors = new Float32Array(geo.attributes.position.count*3)
    for(let i=0;i<colors.length;i+=3) rgb.toArray(colors,i)
    geo.setAttribute('color',new T.BufferAttribute(colors,3))
    parts.push(geo)
  }
  oval(0,-.045,0,.219,.268,.127,shirt)
  oval(0,.202,-.025,.066,.094,.069,skin)
  for(const s of [-1,1]) {
    oval(s*.19,.067,-.048,.078,.09,.158,shirt,-.26)
    if(driver) {
      oval(s*.177,.065,-.31,.045,.045,.209,skin,.18)
      oval(s*.163,.109,-.509,.047,.05,.058,skin)
    }
  }
  if(luke) {
    const head=new T.Group()
    head.position.set(0,.234,-.025)
    portrait(head,new T.MeshStandardMaterial({color:skin}))
    group.add(head)
  } else {
    oval(0,.337,-.04,.102,.136,.111,skin)
    oval(0,.411,-.022,.109,.081,.12,hair)
    oval(0,.354,.034,.104,.116,.067,hair)
    oval(0,.329,-.148,.017,.024,.021,skin)
    oval(0,.29,-.141,.03,.005,.006,0x763e36)
    for(const s of [-1,1]) {
      oval(s*.097,.333,-.034,.018,.03,.018,skin)
      oval(s*.043,.355,-.139,.014,.009,.009,0x241811)
      oval(s*.043,.373,-.135,.024,.005,.007,hair)
    }
    if(police) {
      oval(0,.449,-.032,.121,.064,.139,shirt)
      oval(0,.419,-.141,.104,.012,.097,0x161f2b)
    }
  }
  group.add(new T.Mesh(mergeGeometries(parts),new T.MeshStandardMaterial({vertexColors:true,roughness:.83})))
  return group
}

// Keep droplets on the struck pane, including when the vehicle moves.
const stain = new T.MeshBasicMaterial({color:0x880e19, side:T.DoubleSide})
export function markWindow(pane: T.Mesh, point: T.Vector3, normal: T.Vector3) {
  const local = pane.worldToLocal(point.clone())
  const side = Math.abs(normal.x) > .5
  const {width,height,depth} = (pane.geometry as T.BoxGeometry).parameters
  const limit = (side ? depth : width)/2
  const centers = side ? local.z : local.x
  const drops: T.BufferGeometry[] = []
  for (let i=0;i<55;i++) {
    const a = Math.random()*Math.PI*2
    const dist = .31*Math.random()**1.7
    const x = centers + Math.cos(a)*dist
    const y = local.y + Math.sin(a)*dist*.64
    const r = Math.min(.005+.029*Math.random()*(1-dist/.32), limit-Math.abs(x), (height/2-Math.abs(y))*.65)
    if (r <= 0) continue
    const dot = new T.CircleGeometry(r,8)
    dot.scale(1,1.4,1)
    if (side) dot.rotateY(Math.PI/2)
    dot.translate(side ? local.x + normal.x*.003 : x, y, side ? x : local.z + normal.z*.003)
    drops.push(dot)
  }
  if (!drops.length) return
  const decal = new T.Mesh(mergeGeometries(drops),stain)
  decal.raycast = () => {}
  pane.add(decal)
}
