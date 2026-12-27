import {Raycaster,Vector2,Vector3} from 'three'
import {camera,createCar,createRenderer,place} from './car-scene.mjs'

const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),near=(from,to)=>from+((to-from+540)%360-180)
export const PRESETS={PRZOD:[-90,10],LEWY:[0,7],PRAWY:[180,7],TYL:[90,12],GORA:[-90,82],SKOS:[-40,15]}

// Rysuje tylko po zmianie: na postoju karta graficzna nic nie robi.
export function createView(host,canvas,{onPick,onHover,onFrame}){
 const studio=createRenderer(canvas,{pixelRatio:Math.min(2,window.devicePixelRatio||1)}),{renderer,scene,shadow}=studio,cam=camera(),calm=window.matchMedia('(prefers-reduced-motion: reduce)').matches
 let car=null,view={az:-40,el:15,zoom:1},goal={...view},frame=0,size=[1,1],last={},closed=false
 const distance=()=>{const a=goal.az===view.az?view.az:view.az,r=a*Math.PI/180,half=cam.fov*Math.PI/360,wide=Math.atan(Math.tan(half)*cam.aspect),flat=Math.sin(view.el*Math.PI/180),x=Math.abs(Math.cos(r))*car.length/2+Math.abs(Math.sin(r))*1.1,z=Math.abs(Math.sin(r))*car.length/2+Math.abs(Math.cos(r))*.95,y=car.height/2*(1-flat)+z*flat
  return Math.max(x*1.1/Math.tan(wide),y*1.3/Math.tan(half))+z*(1-flat)*.85+(flat>.8?car.height/2:0)}
 const draw=()=>{frame=0;if(closed||!car)return;let moving=false;for(const k of ['az','el','zoom']){const d=goal[k]-view[k];if(Math.abs(d)>(k==='zoom'?.002:.05)&&!calm){view[k]+=d*.16;moving=true}else view[k]=goal[k]}
  place(cam,{az:view.az,el:view.el,dist:distance()/view.zoom,y:car.height*.47});renderer.render(scene,cam);onFrame?.(project);if(moving)request()}
 const request=()=>{if(!frame&&!closed)frame=requestAnimationFrame(draw)}
 // Położenie znacznika na ekranie; null, gdy element jest odwrócony od kamery.
 const project=zone=>{const a=car?.anchor(zone);if(!a)return null;const facing=a.normal.dot(new Vector3().copy(cam.position).sub(a.point).normalize()),p=a.point.clone().addScaledVector(a.normal,.05).project(cam);return{x:(p.x+1)/2*size[0],y:(1-p.y)/2*size[1],visible:facing>(last.structure?-1:.12)}}
 const ray=new Raycaster(),hit=event=>{const r=canvas.getBoundingClientRect();if(!car||!r.width)return null;ray.setFromCamera(new Vector2((event.clientX-r.left)/r.width*2-1,1-(event.clientY-r.top)/r.height*2),cam);const found=ray.intersectObjects(car.pickable(),false)[0];return found?.object.userData.zone||null}
 const resize=()=>{const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;size=[w,h];renderer.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix();request()}
 const observer=new ResizeObserver(resize);observer.observe(host)
 // Przeciągnięcie obraca, dotknięcie wybiera. Na telefonie ruch w pionie przewija stronę (touch-action: pan-y).
 const points=new Map();let start=null,pinch=0,hovered=null
 const hover=zone=>{if(zone===hovered)return;hovered=zone;canvas.style.cursor=zone?'pointer':'grab';car?.paint({...last,hover:zone});onHover?.(zone);request()}
 const down=e=>{points.set(e.pointerId,[e.clientX,e.clientY]);canvas.setPointerCapture?.(e.pointerId);start=points.size===1?{x:e.clientX,y:e.clientY,az:goal.az,el:goal.el,moved:false}:null;if(points.size===2){const [a,b]=[...points.values()];pinch=Math.hypot(a[0]-b[0],a[1]-b[1])/goal.zoom}}
 const move=e=>{if(!points.has(e.pointerId)){if(e.pointerType==='mouse')hover(hit(e));return}points.set(e.pointerId,[e.clientX,e.clientY]);if(points.size===2){const [a,b]=[...points.values()];goal.zoom=clamp(Math.hypot(a[0]-b[0],a[1]-b[1])/pinch,.8,3);request();return}
  if(!start)return;const dx=e.clientX-start.x,dy=e.clientY-start.y;if(!start.moved&&Math.hypot(dx,dy)<6)return;start.moved=true;canvas.style.cursor='grabbing';goal.az=start.az-dx*.45;goal.el=clamp(start.el+dy*.3,-4,85);view.az=goal.az;view.el=goal.el;request()}
 const up=e=>{points.delete(e.pointerId);if(start&&!start.moved&&e.type==='pointerup'){const zone=hit(e);if(zone)onPick(zone)}if(!points.size){start=null;canvas.style.cursor='grab'}}
 const wheel=e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();zoom(e.deltaY<0?1.15:1/1.15)}
 const zoom=k=>{goal.zoom=clamp(goal.zoom*k,.8,3);request()}
 const leave=()=>hover(null),lost=e=>e.preventDefault(),restored=()=>request()
 const events=[['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',up],['pointerleave',leave],['webglcontextlost',lost],['webglcontextrestored',restored]];for(const [name,fn] of events)canvas.addEventListener(name,fn);canvas.addEventListener('wheel',wheel,{passive:false});canvas.style.cursor='grab'
 return{
  setCar(type,plate){if(car){scene.remove(car.group);car.dispose()}car=createCar(type,{plate});scene.add(car.group);shadow.scale.set(car.length*1.22,3,1);car.paint(last);resize();request()},
  paint(next){last={...next};car?.paint({...last,hover:hovered});request()},
  go(name){const [az,el]=PRESETS[name];goal={az:near(goal.az,az),el,zoom:1};request()},zoom,
  // Obraca auto tylko wtedy, gdy wybranego elementu nie widać.
  show(zone){const a=car?.anchor(zone);if(!a)return;const facing=a.normal.dot(new Vector3().copy(cam.position).sub(a.point).normalize());if(facing>.3)return;const flat=Math.hypot(a.normal.x,a.normal.z);if(flat>.35)goal.az=near(goal.az,Math.atan2(a.normal.x,a.normal.z)*180/Math.PI+(Math.abs(a.normal.z)>.6?(a.point.x<0?-26:26)*Math.sign(a.normal.z):18));goal.el=flat>.35?14:42;request()},
  has:zone=>!!car?.zones.has(zone),
  dispose(){closed=true;cancelAnimationFrame(frame);observer.disconnect();for(const [name,fn] of events)canvas.removeEventListener(name,fn);canvas.removeEventListener('wheel',wheel);car?.dispose();studio.dispose()}
 }
}

// Miniatury: jeden wspólny kontekst WebGL dla całej listy, gotowe obrazy w pamięci.
let shared=null
export function snapshot(type,states,{az,el=15,structure=false}){
 if(!shared){const canvas=document.createElement('canvas'),studio=createRenderer(canvas,{preserve:true});studio.renderer.setSize(520,280,false);const cam=camera();cam.aspect=520/280;cam.updateProjectionMatrix();shared={canvas,studio,cam,cars:new Map()}}
 const {canvas,studio,cam,cars}=shared;if(!cars.has(type)){const car=createCar(type);cars.set(type,car);studio.scene.add(car.group)}
 for(const [key,car] of cars)car.group.visible=key===type
 const car=cars.get(type);car.paint({states,structure,selected:null,hover:null});studio.shadow.scale.set(car.length*1.22,3,1);place(cam,{az,el,dist:car.length*1.42+car.height*.5,y:car.height*.46});studio.renderer.render(studio.scene,cam);return canvas.toDataURL('image/webp',.9)
}
