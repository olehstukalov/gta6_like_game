import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

function fabric(color:number, roughness=.84) {
  return new T.MeshStandardMaterial({color,roughness})
}

function oval(parent:T.Object3D,m:T.Material,x:number,y:number,z:number,w:number,h:number,d:number){
  const mesh=new T.Mesh(new T.SphereGeometry(1,28,20),m)
  mesh.scale.set(w,h,d)
  mesh.position.set(x,y,z)
  mesh.castShadow=true
  parent.add(mesh)
  return mesh
}

// Cross sections run from the hem upwards. Radii are in metres.
type Ring=[number,number,number,number?]
function tailor(parent:T.Object3D,m:T.Material,rings:Ring[],fold=.002){
  const points:number[]=[], indices:number[]=[], n=40
  rings.forEach(([y,w,d,z=0],i)=>{
    for(let j=0;j<n;j++){
      const a=j*2*Math.PI/n,k=i*n+j,next=i*n+(j+1)%n
      const f=fold*(Math.sin(7*a+i*.6)+.5*Math.cos(11*a-i))
      points.push((w+f)*Math.cos(a),y,z+(d+f)*Math.sin(a))
      if(i) indices.push(k-n,k,next,next,next-n,k-n)
    }
  })
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setIndex(indices)
  g.computeVertexNormals()
  const mesh=new T.Mesh(g,m)
  mesh.castShadow=true
  parent.add(mesh)
  return mesh
}

export function portrait(head:T.Group,skin:T.Material){
  const proxy=oval(head,skin,0,.098,-.01,.082,.119,.103)
  const base='/art/luke/'
  const loader=new T.TextureLoader()
  Promise.all([new GLTFLoader().loadAsync(base+'LeePerrySmith.glb'),
    loader.loadAsync(base+'Map-COL.jpg'),loader.loadAsync(base+'Infinite-Level_02_Tangent_SmoothUV.jpg')])
    .then(([model,map,normalMap])=>{
      map.colorSpace=T.SRGBColorSpace
      const scan=model.scene.getObjectByName('LeePerrySmith') as T.Mesh
      // The source bust extends below the collar. Taper it inside the shirt.
      const pos=scan.geometry.getAttribute('position')
      for(let i=0;i<pos.count;i++){
        const f=T.MathUtils.smoothstep(-pos.getY(i),1.33,2.03)
        pos.setX(i,pos.getX(i)*(1-.73*f))
        pos.setZ(i,pos.getZ(i)*(1-.78*f))
      }
      const face=new T.MeshStandardMaterial({map,normalMap,normalScale:new T.Vector2(.65,.65),roughness:.62})
      // Project the eyes onto the scan in local coordinates.
      face.onBeforeCompile=shader=>{
        shader.vertexShader='varying vec3 bust;\n'+shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n bust=position;')
        shader.fragmentShader='varying vec3 bust;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
          #include <map_fragment>
          float grain=fract(sin(dot(floor(bust*155.),vec3(12.99,78.23,37.7)))*43758.5);
          float line=2.93+.15*abs(bust.x)-1.04*smoothstep(.86,1.49,abs(bust.x))-2.3*(1.-smoothstep(-1.5,1.6,bust.z));
          float hair=smoothstep(line-.06,line+.095,bust.y+.085*grain)*(1.-smoothstep(1.44,1.55,abs(bust.x)));
          diffuseColor.rgb*=mix(1.,.045+.13*grain,hair);
          if(bust.z>1.55){
            float side=sign(bust.x+.08);
            vec2 eye=vec2((abs(bust.x+.08)-.63)/.303,(bust.y-1.692-.009*side)/.107);
            float rim=abs(eye.y+.1*eye.x)-.78*(1.-eye.x*eye.x);
            vec2 gaze=vec2(eye.x*side*2.52,eye.y-.18);
            float r=length(gaze);
            vec3 tint=mix(vec3(.27,.165,.132),vec3(.39,.34,.29),clamp(-rim*1.6,0.,1.));
            float fibers=sin(atan(gaze.y,gaze.x)*53.+3.*r);
            vec3 iris=mix(vec3(.101,.133,.107)*(1.+fibers*.19),vec3(.017,.02,.018),smoothstep(.72,1.,r));
            iris*=.08+.92*smoothstep(.34,.44,r);
            tint=mix(iris,tint,smoothstep(.94,1.02,r));
            tint+=vec3(.92)*(1.-smoothstep(.065,.16,length(gaze-vec2(.31,.26))));
            diffuseColor.rgb*=.42+.58*smoothstep(.0,.32,abs(rim));
            diffuseColor.rgb=mix(diffuseColor.rgb,tint,1.-smoothstep(-.1,.01,rim));
          }`)
      }
      scan.material=face
      scan.scale.setScalar(.052)
      scan.rotation.y=Math.PI
      scan.position.set(-.004,.012,.014)
      scan.castShadow=true
      proxy.visible=false
      head.add(scan)
    }).catch(e=>console.warn('Luke portrait unavailable',e))
}

export function dressLuke(hips:T.Group){
  const skin=fabric(0xc68f77,.64), cotton=fabric(0xe1d7bc), denim=fabric(0x293447)
  const leather=fabric(0x302722,.47), black=fabric(0x171719), trim=fabric(0x985032)
  const elbows:T.Group[]=[],legs:T.Group[]=[],arms:T.Group[]=[],boots:T.Mesh[]=[],sneaks:T.Mesh[]=[],sleeves:T.Mesh[]=[],sleeveShirts:T.Mesh[]=[]
  oval(hips,denim,0,-.005,.005,.158,.121,.113)
  const torsoPivot=new T.Group()
  hips.add(torsoPivot)
  const body:Ring[]=[[-.029,.184,.146],[.004,.184,.145],[.027,.182,.145],[.045,.186,.139],[.068,.17,.124],[.08,.177,.131],[.11,.168,.126],[.19,.163,.119],[.26,.173,.125],[.36,.196,.134],[.414,.207,.142,-.006],[.47,.214,.133],[.505,.226,.117],[.54,.21,.103],[.562,.153,.092],[.586,.096,.081],[.59,.065,.064]]
  const shirt=tailor(torsoPivot,cotton,body)
  const jacket=tailor(torsoPivot,leather,body.map(([y,w,d,z])=>[y,w+.012,d+.012,z]))
  jacket.visible=false
  tailor(jacket,trim,[[.02,.198,.151],[.029,.198,.151]])
  tailor(jacket,leather,[[.54,.122,.115],[.62,.105,.097],[.624,.078,.073]])
  tailor(shirt,black,[[.569,.145,.093],[.59,.101,.085],[.594,.073,.073],[.59,.044,.043]])
  const head=new T.Group()
  head.position.y=.657
  torsoPivot.add(head)
  portrait(head,skin)
  const cap=new T.Group()
  head.add(cap)
  oval(cap,black,0,.168,0,.093,.063,.113)
  oval(cap,black,0,.155,-.121,.089,.009,.079)
  cap.visible=false
  for(const sign of [-1,1]){
    const leg=new T.Group()
    hips.add(leg);legs.push(leg)
    leg.position.x=sign*.094
    tailor(leg,denim,[[-.85,.068,.074],[-.82,.076,.085],[-.8,.067,.078],[-.78,.073,.077],[-.74,.061,.071],[-.625,.066,.081,.013],[-.55,.072,.089,.014],[-.49,.07,.074],[-.465,.074,.08],[-.44,.071,.076],[-.42,.075,.088,-.005],[-.39,.071,.084],[-.33,.078,.091],[-.19,.087,.11],[-.08,.087,.119],[.015,.077,.101],[.07,.06,.076]])
    const foot:Ring[]=[[-.924,.061,.141,-.057],[-.9,.064,.148,-.057],[-.87,.063,.136,-.05],[-.851,.06,.092,-.008],[-.813,.057,.071],[-.8,.043,.06]]
    sneaks.push(tailor(leg,black,foot,0))
    const boot=tailor(leg,leather,[...foot.slice(0,4),[-.78,.077,.089],[-.765,.075,.083]],0)
    boot.visible=false;boots.push(boot)
    tailor(leg,black,[[-.95,.001,.001],[-.949,.063,.149,-.057],[-.92,.066,.152,-.057],[-.915,.062,.141,-.057]],0)
    const arm=new T.Group()
    torsoPivot.add(arm);arms.push(arm)
    arm.position.set(sign*.21,.48,0)
    const sleeve:Ring[]=[[-.21,.074,.075],[-.197,.076,.076],[-.18,.071,.075],[-.14,.079,.081],[-.06,.08,.092],[0,.077,.088],[.04,.062,.073],[.066,.034,.045],[.07,.001,.002]]
    sleeveShirts.push(tailor(arm,cotton,sleeve))
    const long=tailor(arm,leather,[[-.32,.068,.071],[-.28,.071,.074],...sleeve])
    const elbow=new T.Group()
    elbow.position.y=-.295
    arm.add(elbow)
    elbows.push(elbow)
    oval(arm,skin,0,-.214,0,.056,.125,.061)
    oval(arm,skin,0,-.295,0,.052,.054,.058)
    const lower=new T.Group()
    lower.position.y=.295
    elbow.add(lower)
    const cuff=tailor(lower,leather,[[-.554,.045,.052,-.057],[-.52,.053,.055,-.05],[-.502,.062,.063,-.045],[-.48,.055,.062,-.04],[-.38,.068,.074,-.021],[-.32,.066,.068],[-.26,.072,.074],[-.235,.001,.001]])
    long.visible=cuff.visible=false;sleeves.push(long,cuff)
    tailor(lower,skin,[[-.575,.032,.031,-.063],[-.52,.034,.037,-.052],[-.41,.048,.052,-.027],[-.35,.055,.061,-.012],[-.31,.05,.058],[-.275,.047,.05],[-.256,.026,.03]],0)
    oval(lower,skin,0,-.59,-.068,.029,.064,.046)
    for(let j=0;j<4;j++) oval(lower,skin,-sign*.007,-.648+j*.004,-.101+j*.021,.011,.045-j*.003,.012).rotation.z=-sign*.24
    oval(lower,skin,-sign*.022,-.593,-.107,.016,.045,.018).rotation.x=.45
  }
  return {elbows,legs,arms,boots,sneaks,sleeves,sleeveShirts,shirt,jacket,head,cap,torsoPivot}
}
