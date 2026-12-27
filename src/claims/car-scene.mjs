import {BoxGeometry,BufferGeometry,CanvasTexture,CylinderGeometry,DoubleSide,ExtrudeGeometry,Float32BufferAttribute,Group,LatheGeometry,LineBasicMaterial,LineLoop,Mesh,MeshBasicMaterial,MeshPhysicalMaterial,MeshStandardMaterial,PMREMGenerator,PerspectiveCamera,PlaneGeometry,SRGBColorSpace,ACESFilmicToneMapping,Scene,Shape,SphereGeometry,TorusGeometry,Vector2,Vector3,WebGLRenderer} from 'three'
import {buildBody} from './car-body.mjs'

export const STATE_COLOR={confirmed:'#e0293f',pending:'#f0a020'}
const bodies=new Map(),bodyOf=type=>{if(!bodies.has(type))bodies.set(type,buildBody(type));return bodies.get(type)}
const geometry=part=>{const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(part.position,3));g.setAttribute('normal',new Float32BufferAttribute(part.normal,3));g.setIndex(part.index);return g}

function materials(){
 const physical=o=>new MeshPhysicalMaterial(o),standard=o=>new MeshStandardMaterial(o)
 return{
  paint:physical({color:'#cdd2d8',metalness:.5,roughness:.34,clearcoat:1,clearcoatRoughness:.05}),pillar:physical({color:'#cdd2d8',metalness:.5,roughness:.34,clearcoat:1,clearcoatRoughness:.05}),
  glass:physical({color:'#1a242d',metalness:.35,roughness:.05,clearcoat:1,clearcoatRoughness:.02,envMapIntensity:1.5}),black:physical({color:'#3a3e43',metalness:.3,roughness:.4,clearcoat:.5}),
  lamp:physical({color:'#dfe8ee',metalness:.35,roughness:.12,clearcoat:1,emissive:'#8fa6b5',emissiveIntensity:.22}),tail:physical({color:'#7d0a18',roughness:.16,clearcoat:1,emissive:'#5c0410',emissiveIntensity:.5}),
  lens:physical({color:'#20272d',metalness:.6,roughness:.08,clearcoat:1}),drl:standard({color:'#ffffff',emissive:'#ffffff',emissiveIntensity:1.6}),brake:standard({color:'#ff3b4e',emissive:'#ff1530',emissiveIntensity:1.1}),
  fog:physical({color:'#1c2024',metalness:.3,roughness:.12,clearcoat:1}),grille:standard({color:'#141517',metalness:.5,roughness:.45}),intake:standard({color:'#0c0d0f',roughness:.7}),sill:physical({color:'#7f858b',metalness:.5,roughness:.42,clearcoat:.6}),
  trim:standard({color:'#17181a',roughness:.6}),chrome:standard({color:'#d5d9dc',metalness:1,roughness:.18}),tyre:standard({color:'#101112',roughness:.88}),rim:standard({color:'#b9bec3',metalness:.9,roughness:.28}),disc:standard({color:'#6f7479',metalness:.9,roughness:.4}),
  hull:new MeshBasicMaterial({color:'#050506',side:DoubleSide}),liner:standard({color:'#0d0d0f',roughness:.95,side:DoubleSide}),steel:standard({color:'#8d969e',metalness:.75,roughness:.42}),engine:standard({color:'#5b6168',metalness:.7,roughness:.5}),cool:standard({color:'#33383d',metalness:.5,roughness:.6}),floor:standard({color:'#3f454b',metalness:.55,roughness:.6}),seat:standard({color:'#2b2528',roughness:.9})
 }
}

function plateTexture(text){
 const c=document.createElement('canvas');c.width=520;c.height=114;const g=c.getContext('2d');g.fillStyle='#f4f4f1';g.fillRect(0,0,520,114);g.fillStyle='#17439b';g.fillRect(0,0,46,114);g.fillStyle='#fff';g.font='600 26px Arial';g.textAlign='center';g.fillText('PL',23,98)
 g.fillStyle='#111';let size=88;do g.font=`700 ${size}px "Arial Narrow",Arial`;while(g.measureText(text).width>440&&(size-=4)>30);g.textBaseline='middle';g.fillText(text,283,60);g.strokeStyle='#222';g.lineWidth=5;g.strokeRect(2,2,516,110)
 const t=new CanvasTexture(c);t.colorSpace=SRGBColorSpace;t.anisotropy=4;return t
}

export function createCar(type,{plate=''}={}){
 const body=bodyOf(type),mats=materials(),car=new Group(),zones=new Map(),shell=[],inside=new Group(),own=[]
 const register=(mesh,zone,kind)=>{mesh.userData={zone,kind};if(zone){if(!zones.has(zone))zones.set(zone,[]);zones.get(zone).push(mesh)}return mesh}
 for(const part of body.parts){const mesh=register(new Mesh(geometry(part),mats[part.material]),part.zone,part.material);if(part.material==='hull')mesh.userData.hull=true;else if(part.zone&&!part.decal){const line=new LineLoop(new BufferGeometry().setAttribute('position',new Float32BufferAttribute(part.outline.flat(),3)),new LineBasicMaterial({color:'#ffffff'}));line.visible=false;mesh.userData.line=line;mesh.add(line)}shell.push(mesh);car.add(mesh)}
 const mesh=(geo,mat,parent=car)=>{const m=new Mesh(geo,mats[mat]);m.userData={kind:mat};parent.add(m);return m}
 const box=(w,h,d,x,y,z,mat,zone,parent=car)=>{const m=mesh(new BoxGeometry(w,h,d),mat,parent);m.position.set(x,y,z);if(zone)register(m,zone,mat);return m}
 const {width,belt,wheel:R,axles,doors,strip,floor,sill,L}=body
 // Koła
 const tyre=new LatheGeometry([[R*.68,-.105],[R*.9,-.112],[R*.985,-.09],[R,-.055],[R,.055],[R*.985,.09],[R*.9,.112],[R*.68,.105]].map(p=>new Vector2(...p)),48),barrel=new LatheGeometry([[R*.64,-.1],[R*.7,-.105],[R*.7,.1],[R*.655,.104],[R*.62,.07],[R*.62,-.1]].map(p=>new Vector2(...p)),48)
 const spoke=new Shape();spoke.moveTo(-.034,.03);spoke.lineTo(-.024,R*.65);spoke.lineTo(-.006,R*.65);spoke.lineTo(0,.09);spoke.lineTo(.006,R*.65);spoke.lineTo(.024,R*.65);spoke.lineTo(.034,.03);const spokeGeo=new ExtrudeGeometry(spoke,{depth:.022,bevelEnabled:true,bevelSize:.004,bevelThickness:.004,bevelSegments:1,curveSegments:1}),hub=new CylinderGeometry(.052,.058,.03,24),disc=new CylinderGeometry(R*.52,R*.52,.02,32),liner=new CylinderGeometry(body.arch-.004,body.arch-.004,.3,36,1,true,-Math.PI/2-.35,Math.PI+.7)
 for(const [i,x] of axles.entries())for(const k of [1,-1]){
  const zone=`KOLO_${i?'T':'P'}${k>0?'L':'R'}`,g=new Group(),z=width(x,R+body.arch*.8)-.13;g.position.set(x,R,k*z)
  const put=(geo,mat,ry=0)=>{const m=register(new Mesh(geo,mats[mat]),zone,mat);g.add(m);return m}
  put(tyre,'tyre').rotation.x=Math.PI/2;put(barrel,'rim').rotation.x=Math.PI/2;const d=put(disc,'disc');d.rotation.x=Math.PI/2;d.position.z=k*.02
  for(let n=0;n<5;n++){const s=put(spokeGeo,'rim');s.rotation.z=n*Math.PI*2/5;s.position.z=k>0?.062:-.084}
  const h=put(hub,'rim');h.rotation.x=Math.PI/2;h.position.z=k*.078;car.add(g)
  const arch=register(new Mesh(liner,mats.liner),`NADKOLE_${i?'T':'P'}${k>0?'L':'R'}`,'liner');arch.rotation.set(Math.PI/2,k>0?0:0,0);arch.rotation.order='XYZ';arch.position.set(x,R,k*(width(x,R+body.arch)-.17));arch.rotation.set(-Math.PI/2,0,0);car.add(arch)
 }
 // Lusterka, klamki, listwy
 for(const k of [1,-1]){const l=k>0?'L':'R',mx=body.edge(4)[0]+.17,my=belt(mx)+.085,mz=width(mx,belt(mx)),m=register(new Mesh(new SphereGeometry(1,28,18),mats.paint),`LUSTERKO_${l}`,'paint');m.scale.set(.085,.068,.115);m.position.set(mx,my,k*(mz+.115));car.add(m)
  const glass=register(new Mesh(new SphereGeometry(1,24,12),mats.glass),`LUSTERKO_${l}`,'glass');glass.scale.set(.02,.052,.092);glass.position.set(mx+.074,my,k*(mz+.115));car.add(glass);box(.05,.03,.1,mx+.01,my-.055,k*(mz+.03),'trim')
  for(const [x,zone] of [[doors[1]-.17,`DRZWI_P${l}`],[doors[2]-.2,`DRZWI_T${l}`]]){const y=belt(x)-.115,h=new Mesh(new CylinderGeometry(.012,.012,.15,12),mats.paint);h.userData={zone:null,kind:'paint'};h.rotation.z=Math.PI/2;h.position.set(x,y,k*(width(x,y)+.018));car.add(h)}
  }
 // Reflektory: soczewki i listwa świateł dziennych
 for(const k of [1,-1]){const zone=`REFLEKTOR_${k>0?'L':'R'}`;for(const [w,r] of [[.66,.046],[.84,.04]]){const p=strip(2.55,k*w),q=strip(2.55,k*(w+.02)),m=register(new Mesh(new SphereGeometry(r,20,14),mats.lens),zone,'lens');m.position.set(p[0]+.012,p[1],p[2]);m.scale.set(.5,1,1);m.rotation.y=k*w*.6;car.add(m)}for(let n=0;n<9;n++){const p=strip(2.14,k*(.55+n*.05)),q=strip(2.14,k*(.6+n*.05)),a=new Vector3(...p),b=new Vector3(...q),m=register(new Mesh(new BoxGeometry(a.distanceTo(b)+.003,.012,.01),mats.drl),zone,'drl');m.position.copy(a).lerp(b,.5);m.rotation.y=-Math.atan2(b.z-a.z,b.x-a.x);car.add(m)}
  const tz=`LAMPA_${k>0?'L':'R'}`;for(const s of [8.3,8.62])for(let n=0;n<8;n++){const a=new Vector3(...strip(s,k*(.58+n*.05))),b=new Vector3(...strip(s,k*(.63+n*.05))),m=register(new Mesh(new BoxGeometry(a.distanceTo(b)+.003,.014,.012),mats.brake),tz,'brake');m.position.copy(a).lerp(b,.5);m.rotation.y=-Math.atan2(b.z-a.z,b.x-a.x);car.add(m)}}
 // Osłona chłodnicy i tablice
 for(let i=0;i<4;i++){const s=2.18+i*.2,pts=Array.from({length:13},(_,n)=>{const p=strip(s,(n/12-.5)*.94);return new Vector3(p[0]-.006,p[1],p[2])});for(let n=0;n<12;n++){const a=pts[n],b=pts[n+1],m=mesh(new BoxGeometry(a.distanceTo(b)+.004,.011,.012),'chrome');m.position.copy(a).lerp(b,.5);m.rotation.y=-Math.atan2(b.z-a.z,b.x-a.x)}}
 if(plate){const texture=plateTexture(plate),mat=new MeshStandardMaterial({map:texture,roughness:.5});own.push(texture,mat);for(const [s,dir] of [[1.62,-1],[type==='SEDAN'||type==='KOMBI'?8.5:8.55,1]]){const p=strip(s,0).map((v,i)=>i?v:v+dir*.012),a=strip(s-.12,0),b=strip(s+.12,0),m=new Mesh(new PlaneGeometry(.52,.114),mat);m.position.set(p[0]+dir*.012,p[1],0);m.rotation.order='YXZ';m.rotation.y=dir*Math.PI/2;m.rotation.x=dir<0?-Math.atan2(b[0]-a[0],b[1]-a[1]):-Math.atan2(a[0]-b[0],a[1]-b[1]);m.userData={kind:'plate'};car.add(m)}}
 // Konstrukcja pod blachami
 const W=width((doors[0]+doors[1])/2,.6),nose=.24,tail=L-.2,rail=floor+.2;inside.visible=false;car.add(inside)
 for(const k of [1,-1]){const l=k>0?'L':'R';box(axles[0]+.55-nose,.12,.085,(nose+axles[0]+.55)/2,rail+.06,k*.44,'steel',`PODLUZNICA_P${l}`,inside);box(tail-axles[1]+.45,.11,.085,(axles[1]-.45+tail)/2,rail+.08,k*.46,'steel',`PODLUZNICA_T${l}`,inside)}
 const beam=(x,y,zone,dir)=>{const n=9;for(let i=0;i<n;i++){const z=(i-(n-1)/2)*.15,m=box(.055,.12,.156,x+dir*.075*(z/.6)**2,y,z,'steel',zone,inside);m.rotation.y=dir*z*.25}}
 beam(nose-.06,rail+.09,'WZMOCNIENIE_P',1);beam(tail+.05,rail+.1,'WZMOCNIENIE_T',-1)
 box(.04,.05,1.2,nose+.13,rail+.4,0,'steel','PAS_P',inside);box(.05,.36,.95,nose+.14,rail+.18,0,'cool','PAS_P',inside);for(const k of [1,-1])box(.05,.42,.05,nose+.13,rail+.18,k*.58,'steel','PAS_P',inside)
 box(.42,.36,.62,axles[0]-.04,rail+.24,.02,'engine','MECHANIKA',inside);box(.34,.1,.5,axles[0]-.04,rail+.46,.02,'cool','MECHANIKA',inside);const gearbox=mesh(new CylinderGeometry(.16,.2,.4,20),'engine',inside);gearbox.rotation.x=Math.PI/2;gearbox.position.set(axles[0]+.02,rail+.14,.42);register(gearbox,'MECHANIKA','engine')
 box(axles[1]-axles[0]-.75,.035,W*1.75,(axles[0]+axles[1])/2,floor+.06,0,'floor','PODWOZIE',inside);for(const x of axles){const m=mesh(new CylinderGeometry(.035,.035,1.35,14),'steel',inside);m.rotation.x=Math.PI/2;m.position.set(x,R,0);register(m,'PODWOZIE','steel')}box(axles[1]-axles[0]-.3,.05,.09,(axles[0]+axles[1])/2,floor+.03,.14,'cool','PODWOZIE',inside)
 box(tail-axles[1]-.12,.035,1.1,(axles[1]+.2+tail)/2,rail+.16,0,'floor','PODLOGA_T',inside);box(.05,.3,1.25,tail-.05,rail+.32,0,'steel','PAS_T',inside)
 const seat=(x,z,w)=>{const base=sill+.22;box(.48,.13,w,x,base,z,'seat','WNETRZE',inside);const b=box(.13,.6,w*.94,x+.27,base+.32,z,'seat','WNETRZE',inside);b.rotation.z=-.22;const h=box(.09,.15,.24,x+.37,base+.7,z,'seat','WNETRZE',inside);h.rotation.z=-.22}
 seat(doors[0]+.68,.37,.5);seat(doors[0]+.68,-.37,.5);seat(doors[1]+.62,0,1.24);box(.3,.2,W*1.55,doors[0]+.02,belt(doors[0])-.13,0,'seat','WNETRZE',inside);const steer=mesh(new TorusGeometry(.17,.016,10,30),'trim',inside);steer.position.set(doors[0]+.3,belt(doors[0])-.08,.37);steer.rotation.y=Math.PI/2;register(steer,'WNETRZE','trim')
 car.position.x=-L/2
 const ghost=new MeshPhysicalMaterial({color:'#9fb0bd',transparent:true,opacity:.1,roughness:.2,depthWrite:false}),structural=/^(SLUPEK|BELKA|PROG|KOLO|NADKOLE)/,tints=new Map();own.push(ghost)
 const tint=(kind,state)=>{const key=kind+state;if(!tints.has(key)){const m=(mats[kind]||mats.paint).clone();m.color.set(STATE_COLOR[state]);if(m.emissive){m.emissive.set(STATE_COLOR[state]);m.emissiveIntensity=.06}if(m.metalness>.25)m.metalness=.25;tints.set(key,m)}return tints.get(key)}
 let last={states:{},selected:null,structure:false}
 const paint=(next={})=>{last={...last,...next};const {states,selected,hover,structure}=last;inside.visible=structure||Object.keys(states).some(z=>states[z]&&inside.children.some(m=>m.userData.zone===z))&&structure
  car.traverse(m=>{if(!m.isMesh)return;const {zone,kind}=m.userData;if(!kind||kind==='plate')return;const inner=m.parent===inside,state=zone&&states[zone],see=structure&&!inner&&!structural.test(zone||'');if(m.userData.hull){m.visible=!structure;return}
   m.material=state?(see?ghostTint(state):tint(kind,state)):see?ghost:mats[kind];m.userData.pick=!!zone&&(!structure||inner||structural.test(zone));m.castShadow=false
   if(m.userData.line){m.userData.line.visible=zone===selected||zone===hover;m.userData.line.material.opacity=zone===selected?1:.55;m.userData.line.material.transparent=true}
   if(inner||/^(KOLO|NADKOLE|LUSTERKO)/.test(zone||'')){if(zone===selected||zone===hover){const key='sel'+kind+(state||'');if(!tints.has(key)){const c=(state?tint(kind,state):mats[kind]).clone();if(c.emissive){c.emissive.set('#ff6f91');c.emissiveIntensity=.42}tints.set(key,c)}m.material=tints.get(key)}}})}
 const ghosts=new Map(),ghostTint=s=>{if(!ghosts.has(s)){const g=ghost.clone();g.color.set(STATE_COLOR[s]);g.opacity=.42;ghosts.set(s,g)}return ghosts.get(s)}
 // Punkt oznaczenia i kierunek „na zewnątrz” dla każdego elementu.
 const anchor=zone=>{const list=zones.get(zone);if(!list)return null;const main=list.find(m=>m.userData.line)||list[0],p=new Vector3(),n=new Vector3();main.updateWorldMatrix(true,false);main.geometry.computeBoundingBox();main.geometry.boundingBox.getCenter(p)
  if(main.userData.line){const pos=main.geometry.attributes.position,nor=main.geometry.attributes.normal;let best=0,min=1e9;const inward=main.userData.line.geometry.attributes.position.count;for(let i=0;i<pos.count-inward*0;i++){const d=(pos.getX(i)-p.x)**2+(pos.getY(i)-p.y)**2+((pos.getZ(i)-p.z)*.5)**2;if(d<min){min=d;best=i}}p.fromBufferAttribute(pos,best);n.fromBufferAttribute(nor,best)}
  p.applyMatrix4(main.matrixWorld);if(!main.userData.line)n.set(p.x*.25,.25,p.z).normalize();if(/^(KOLO|NADKOLE)/.test(zone)){n.set(0,.1,Math.sign(p.z));p.z+=Math.sign(p.z)*.14}return{point:p,normal:n.normalize()}}
 paint()
 return{group:car,zones,paint,anchor,length:L,height:Math.max(...Array.from({length:12},(_,i)=>body.at(i*.99)[1])),pickable:()=>{const out=[];car.traverse(m=>{if(m.isMesh&&m.visible&&!m.userData.hull&&(m.userData.pick||!last.structure)&&!(m.parent===inside&&!inside.visible))out.push(m)});return out},
  dispose(){car.traverse(m=>{m.geometry?.dispose();if(m.isLine)m.material.dispose()});for(const m of [...Object.values(mats),...own,...tints.values(),...ghosts.values()])m.dispose()}}
}

export function createRenderer(canvas,{pixelRatio=1,preserve=false}={}){
 const renderer=new WebGLRenderer({canvas,antialias:true,alpha:true,preserveDrawingBuffer:preserve,powerPreference:'low-power'});renderer.setPixelRatio(pixelRatio);renderer.outputColorSpace=SRGBColorSpace;renderer.toneMapping=ACESFilmicToneMapping;renderer.toneMappingExposure=1.12
 const scene=new Scene(),room=new Scene(),geo=new BoxGeometry(1,1,1),lights=[]
 // Studio: ciemne ściany i długie lampy, które rysują linie na lakierze.
 const wall=new Mesh(geo,new MeshBasicMaterial({color:'#15171b',side:DoubleSide}));wall.scale.set(20,9,20);wall.position.y=3;room.add(wall)
 const light=(x,y,z,w,h,d,v,color='#ffffff')=>{const m=new Mesh(geo,new MeshBasicMaterial({color}));m.material.color.multiplyScalar(v);m.position.set(x,y,z);m.scale.set(w,h,d);room.add(m);lights.push(m)}
 light(0,7,0,9,.1,1.5,13);light(0,6.6,4.4,8,.1,.9,8);light(0,6.6,-4.4,8,.1,.9,8);light(-9.5,3.2,0,.1,2.2,7,3.2);light(9.5,3.2,0,.1,2.2,7,2.6,'#ffd9e0');light(0,2.6,9.5,12,1.1,.1,3.4);light(0,2.6,-9.5,12,1.1,.1,3.4);light(0,7.2,8.2,11,.1,.5,1.5);light(0,7.2,-8.2,11,.1,.5,1.5);light(0,-1.4,0,20,.1,20,.1)
 const pmrem=new PMREMGenerator(renderer),env=pmrem.fromScene(room,.02);scene.environment=env.texture;pmrem.dispose()
 const c=document.createElement('canvas');c.width=512;c.height=256;const g=c.getContext('2d');g.translate(256,128);g.scale(2,1);const grad=g.createRadialGradient(0,0,20,0,0,126);grad.addColorStop(0,'rgba(0,0,0,.92)');grad.addColorStop(.62,'rgba(0,0,0,.7)');grad.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=grad;g.fillRect(-128,-128,256,256)
 const shadowTexture=new CanvasTexture(c),shadow=new Mesh(new PlaneGeometry(1,1),new MeshBasicMaterial({map:shadowTexture,transparent:true,depthWrite:false}));shadow.rotation.x=-Math.PI/2;shadow.position.y=.002;scene.add(shadow)
 return{renderer,scene,shadow,dispose(){env.dispose();geo.dispose();wall.material.dispose();lights.forEach(m=>m.material.dispose());shadowTexture.dispose();shadow.geometry.dispose();shadow.material.dispose();renderer.dispose()}}
}
export const camera=()=>new PerspectiveCamera(24,1.6,.1,60)
// Kamera na orbicie: azymut 0 = lewy bok, 90 = tył, -90 = przód.
export function place(cam,{az,el,dist,y}){const a=az*Math.PI/180,e=el*Math.PI/180;cam.position.set(Math.sin(a)*Math.cos(e)*dist,y+Math.sin(e)*dist,Math.cos(a)*Math.cos(e)*dist);cam.lookAt(0,y,0);cam.updateMatrixWorld()}
