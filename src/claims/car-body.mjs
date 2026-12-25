// Geometria auta 3D liczona z krzywych, bez plików modeli. Metry; x: od przodu do tyłu, y: w górę, z: lewa strona dodatnia (przód auta patrzy w -x).
// Dwie mapy powierzchni: PAS (s wzdłuż auta, w w poprzek: zderzak–maska–szyba–dach–tył) i BOK (x, y). Wspólna krawędź to E(s).
import {ShapeUtils,Vector2} from 'three'

const lerp=(a,b,t)=>a+(b-a)*t,clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
// Stacje: [x środka, y środka, x krawędzi, y krawędzi]. 0–2 zderzak, 2–3 lampy, 3–4 maska, 4–5 szyba, 5–6 dach, 6–7 szyba tylna, 7–8 klapa, 8–9 lampy, 9–11 zderzak.
const SPECS={
 SEDAN:{half:.9,wheel:.325,axles:[.93,3.72],doors:[1.5,2.52,3.44],c:[3.5,3.36],st:[[.14,.2,.36,.2],[.01,.42,.36,.42],[.03,.6,.38,.63],[.13,.73,.46,.77],[1.32,.98,1.4,.955],[2.12,1.415,2.2,1.365],[3.32,1.42,3.3,1.365],[4.1,1.1,4.02,1.03],[4.72,1.065,4.52,.99],[4.79,.7,4.48,.71],[4.82,.46,4.48,.46],[4.72,.24,4.48,.24]],bow:[.02,.012,.012,.035,.035,.05,.03,.012,-.012,.012,.02]},
 HATCHBACK:{half:.89,wheel:.32,axles:[.87,3.48],doors:[1.36,2.38,3.24],c:[3.3,3.24],st:[[.14,.2,.35,.2],[.01,.42,.35,.42],[.03,.6,.37,.64],[.13,.75,.45,.79],[1.14,1.0,1.22,.965],[1.93,1.45,2.02,1.395],[3.58,1.43,3.5,1.37],[4.02,1.08,3.9,1.03],[4.12,.98,3.95,.95],[4.2,.68,3.96,.69],[4.24,.46,3.96,.46],[4.14,.24,3.96,.24]],bow:[.02,.012,.012,.04,.035,.045,.02,.01,.01,.012,.02]},
 KOMBI:{half:.9,wheel:.325,axles:[.93,3.7],doors:[1.5,2.52,3.42],c:[3.48,3.42],cargo:[4.02,3.92],st:[[.14,.2,.36,.2],[.01,.42,.36,.42],[.03,.6,.38,.63],[.13,.73,.46,.77],[1.32,.98,1.4,.955],[2.12,1.425,2.2,1.375],[4.2,1.43,4.1,1.375],[4.62,1.1,4.46,1.05],[4.7,.97,4.5,.95],[4.78,.68,4.5,.7],[4.81,.46,4.5,.46],[4.71,.24,4.5,.24]],bow:[.02,.012,.012,.035,.035,.045,.02,.01,.01,.012,.02]},
 SUV:{half:.94,wheel:.37,axles:[.92,3.62],doors:[1.48,2.5,3.36],c:[3.42,3.36],cargo:[3.86,3.78],lift:.09,st:[[.16,.28,.36,.28],[.02,.52,.36,.52],[.03,.74,.38,.77],[.11,.93,.45,.95],[1.22,1.14,1.3,1.11],[1.96,1.64,2.05,1.585],[4.0,1.63,3.9,1.575],[4.38,1.22,4.24,1.19],[4.46,1.1,4.27,1.08],[4.53,.8,4.27,.82],[4.56,.56,4.27,.56],[4.46,.32,4.27,.32]],bow:[.02,.012,.012,.04,.035,.045,.02,.01,.01,.012,.02]},
 VAN:{half:.92,wheel:.325,axles:[.88,3.6],doors:[1.34,2.4,3.3],c:[3.36,3.32],cargo:[3.92,3.84],st:[[.14,.2,.35,.2],[.01,.43,.35,.43],[.03,.64,.37,.67],[.12,.8,.44,.83],[1.0,1.07,1.1,1.02],[1.98,1.62,2.06,1.555],[4.1,1.62,4.02,1.555],[4.36,1.12,4.2,1.07],[4.4,1.0,4.22,.98],[4.46,.68,4.22,.7],[4.49,.46,4.22,.46],[4.39,.24,4.22,.24]],bow:[.02,.012,.012,.045,.04,.045,.02,.01,.01,.012,.02]},
 BUS:{half:.96,wheel:.345,axles:[.9,3.9],doors:[1.2,2.22,3.4],c:[3.46,3.44],cargo:[4.52,4.48],st:[[.12,.24,.33,.24],[.01,.48,.33,.48],[.03,.74,.35,.77],[.1,.94,.42,.97],[.78,1.2,.9,1.15],[1.62,1.88,1.72,1.81],[4.78,1.9,4.7,1.83],[4.9,1.22,4.76,1.18],[4.92,1.1,4.77,1.08],[4.95,.72,4.77,.74],[4.97,.5,4.77,.5],[4.89,.28,4.77,.28]],bow:[.02,.012,.012,.04,.035,.045,.012,.006,.006,.012,.02]}
}
const NOSE=[1,1,1,.75,.12,0,0,.25,.8,1,1,1]

function surface(spec){
 const {st,bow,half,axles,wheel}=spec,last=st.length-1,L=Math.max(...st.map(p=>p[0]))
 const at=s=>{const i=clamp(Math.floor(s),0,last-1),t=clamp(s-i,0,1),a=st[i],b=st[i+1],p=a.map((v,k)=>lerp(v,b[k],t)),k=bow[i]*4*t*(1-t)
  for(const o of [0,2]){const dx=b[o]-a[o],dy=b[o+1]-a[o+1],n=Math.hypot(dx,dy)||1;p[o]-=dy/n*k*(o?.75:1);p[o+1]+=dx/n*k*(o?.75:1)}
  return[...p,lerp(NOSE[i],NOSE[i+1],t)]}
 const edge=s=>{const p=at(s);return[p[2],p[3]]}
 const sample=(a,b,n=14)=>Array.from({length:n+1},(_,i)=>edge(a+(b-a)*i/n))
 const along=pts=>x=>{if(x<=pts[0][0])return pts[0][1];for(let i=1;i<pts.length;i++)if(x<=pts[i][0])return lerp(pts[i-1][1],pts[i][1],(x-pts[i-1][0])/(pts[i][0]-pts[i-1][0]||1));return pts.at(-1)[1]}
 const hood=along(sample(3,4)),deck=along(sample(7,8)),a=edge(4),c=edge(7)
 const belt=x=>x<a[0]?hood(x):x>c[0]?deck(x):lerp(a[1],c[1],(x-a[0])/(c[0]-a[0]))+.012*Math.sin(Math.PI*(x-a[0])/(c[0]-a[0]))
 const lift=spec.lift||0,mid=.6+lift*1.6
 // Połowa szerokości nadwozia w punkcie bocznym.
 const width=(x,y)=>{
  const nose=clamp((axles[0]+.15-x)/.75,0,1),tail=clamp((x-axles[1]-.05)/.85,0,1),plan=half*(1-.115*nose**2-.085*tail**2),b=belt(x)
  const v=Math.min(y,b),low=clamp((mid-v)/.42,0,1.2),high=clamp((v-mid)/Math.max(.25,b-mid),0,1.1)
  let w=plan*(1-.062*low**2-.05*high**2.4)
  const crease=b-.15,body=clamp((x-.75)/.3,0,1)*clamp((L-.3-x)/.4,0,1);w+=.013*body*Math.exp(-(((v-crease)/.045)**2))-.012*body*Math.exp(-(((v-crease+.09)/.065)**2))
  const scoop=.35+lift*1.8;w-=.02*Math.exp(-(((v-scoop)/.05)**2))*clamp((x-axles[0]-.45)/.2,0,1)*clamp((axles[1]-.45-x)/.2,0,1)
  for(const ax of axles){const d=Math.hypot(x-ax,y-wheel);w+=.02*Math.exp(-(((d-wheel-.075)/.075)**2))}
  if(y>b)w-=.012+(y-b)*(spec.half>.95?.2:.4)
  return w}
 const strip=(s,w)=>{const [xc,yc,xe,ye,n]=at(s),q=Math.min(1,Math.abs(w)),sin=Math.sin(q*Math.PI/2),h=lerp(q,sin,n),g=lerp(h**2.6,1-Math.max(0,1-sin**2.7)**(1/2.7),n);return[xc+(xe-xc)*g,yc+(ye-yc)*g,Math.sign(w)*width(xe,ye)*h]}
 const flank=side=>(x,y)=>[x,y,side*width(x,y)]
 return{L,at,edge,sample,belt,width,strip,flank}
}

// Siatka wielokąta w parametrach powierzchni: komórki przycięte do obrysu, więc krawędzie elementów są ostre.
const area=p=>p.reduce((n,[x,y],i)=>{const [a,b]=p[(i+1)%p.length];return n+x*b-a*y},0)/2
function densify(poly,du,dv){const out=[];poly.forEach((p,i)=>{const q=poly[(i+1)%poly.length],n=Math.max(1,Math.ceil(Math.max(Math.abs(q[0]-p[0])/du,Math.abs(q[1]-p[1])/dv)));for(let k=0;k<n;k++)out.push([lerp(p[0],q[0],k/n),lerp(p[1],q[1],k/n)])});return out}
function clean(poly){return poly.filter((p,i)=>{const q=poly[(i+poly.length-1)%poly.length];return Math.hypot(p[0]-q[0],p[1]-q[1])>1e-5})}
// Odsunięcie obrysu do środka o szerokość szczeliny (gu, gv: skala parametrów na metr).
function inset(source,g,ku=1,kv=1,joined=()=>false){
 const poly=clean(source),p=poly.map(([u,v])=>[u*ku,v*kv]),dir=area(p)>0?1:-1
 return p.map((b,i)=>{if(joined(poly[i]))return poly[i];const a=p[(i+p.length-1)%p.length],c=p[(i+1)%p.length],n=(m,o)=>{const l=Math.hypot(o[0]-m[0],o[1]-m[1])||1;return[-(o[1]-m[1])/l*dir,(o[0]-m[0])/l*dir]},n1=n(a,b),n2=n(b,c),k=g/Math.max(.45,1+n1[0]*n2[0]+n1[1]*n2[1]);return[(b[0]+(n1[0]+n2[0])*k)/ku,(b[1]+(n1[1]+n2[1])*k)/kv]})
}
function clip(poly,axis,limit,keepLess){const out=[],inside=p=>keepLess?p[axis]<=limit:p[axis]>=limit;poly.forEach((p,i)=>{const q=poly[(i+1)%poly.length],a=inside(p),b=inside(q);if(a)out.push(p);if(a!==b){const t=(limit-p[axis])/(q[axis]-p[axis]);out.push([lerp(p[0],q[0],t),lerp(p[1],q[1],t)])}});return out}

function patch(map,poly,{du,dv,range,depth=.022,offset=0}){
 const eps=Math.min(du,dv)*.12,f=(u,v)=>map(range?clamp(u,range[0]+1e-6,range[1]-1e-6):u,v)
 const point=(u,v)=>{const a=f(u+eps,v),b=f(u-eps,v),c=f(u,v+eps),d=f(u,v-eps),p=[a[0]-b[0],a[1]-b[1],a[2]-b[2]],q=[c[0]-d[0],c[1]-d[1],c[2]-d[2]];let n=[p[1]*q[2]-p[2]*q[1],p[2]*q[0]-p[0]*q[2],p[0]*q[1]-p[1]*q[0]];const l=Math.hypot(...n)||1;return[f(u,v),n.map(x=>x/l)]}
 const outline=densify(clean(poly),du,dv),us=outline.map(p=>p[0]),vs=outline.map(p=>p[1]),pos=[],nor=[],idx=[],seen=new Map()
 // Normalna ma wskazywać na zewnątrz: od osi auta.
 let sign=0
 const push=(p,n)=>{pos.push(...p);nor.push(...n);return pos.length/3-1}
 const vertex=(u,v)=>{const key=`${u.toFixed(5)},${v.toFixed(5)}`;if(seen.has(key))return seen.get(key);const [p,n]=point(u,v);const i=push(p.map((x,k)=>x+n[k]*offset*sign),n.map(x=>x*sign));seen.set(key,i);return i}
 {const m=outline.reduce((a,p)=>[a[0]+p[0]/outline.length,a[1]+p[1]/outline.length],[0,0]),[p,n]=point(...m),out=[p[0]<.7?-1:p[0]>3.9?1:0,.4,p[2]*2];sign=n[0]*out[0]+n[1]*out[1]+n[2]*out[2]>0?1:-1}
 for(let u=Math.floor(Math.min(...us)/du)*du;u<Math.max(...us);u+=du)for(let v=Math.floor(Math.min(...vs)/dv)*dv;v<Math.max(...vs);v+=dv){
  let cell=clip(clip(clip(clip(outline,0,u,false),0,u+du,true),1,v,false),1,v+dv,true);cell=clean(cell);if(cell.length<3||Math.abs(area(cell))<1e-9)continue
  const ids=cell.map(p=>vertex(...p))
  for(const t of ShapeUtils.triangulateShape(cell.map(p=>new Vector2(p[0]/du,p[1]/dv)),[]))idx.push(...t.map(i=>ids[i]))
 }
 const rim=outline.map(([u,v])=>{const [p,n]=point(u,v);return[p.map((x,k)=>x+n[k]*offset*sign),n.map(x=>x*sign)]})
 if(depth)rim.forEach(([p,n],i)=>{const [q,m]=rim[(i+1)%rim.length],e=[q[0]-p[0],q[1]-p[1],q[2]-p[2]],side=[e[1]*n[2]-e[2]*n[1],e[2]*n[0]-e[0]*n[2],e[0]*n[1]-e[1]*n[0]],l=Math.hypot(...side)||1,s=side.map(x=>x/l),a=push(p,s),b=push(q,s),c=push(q.map((x,k)=>x-m[k]*depth),s),d=push(p.map((x,k)=>x-n[k]*depth),s);idx.push(a,b,c,a,c,d)})
 // Kolejność wierzchołków zgodna z normalną.
 for(let i=0;i<idx.length;i+=3){const [a,b,c]=[idx[i],idx[i+1],idx[i+2]].map(k=>pos.slice(k*3,k*3+3)),n=nor.slice(idx[i]*3,idx[i]*3+3),e=b.map((x,k)=>x-a[k]),g=c.map((x,k)=>x-a[k]);if((e[1]*g[2]-e[2]*g[1])*n[0]+(e[2]*g[0]-e[0]*g[2])*n[1]+(e[0]*g[1]-e[1]*g[0])*n[2]<0)[idx[i+1],idx[i+2]]=[idx[i+2],idx[i+1]]}
 return{position:pos,normal:nor,index:idx,outline:rim.map(([p,n])=>p.map((x,k)=>x+n[k]*.004))}
}

export const BODY_KEYS=Object.keys(SPECS)
export const hasRearQuarterGlass=type=>!!SPECS[type]?.cargo

export function buildBody(type){
 const spec=SPECS[type]||SPECS.SEDAN,S=surface(spec),{edge,sample,belt,width,strip,flank,L}=S,R=spec.wheel,Ra=R+.07,[ax1,ax2]=spec.axles,parts=[]
 const add=(zone,material,map,poly,options={})=>{const side=map!==strip,ku=side?1:.35,kv=side?1:.8,gap=options.gap??.005,shape=options.raw?poly:inset(poly,gap,ku,kv,options.joined),grid=side?{du:.05,dv:.026}:{du:1/12,dv:1/18}
  parts.push({zone,material,...patch(map,shape,{...grid,range:options.range,depth:options.depth??.022,offset:options.offset||0}),decal:!!options.decal})
  if(!options.decal)parts.push({zone:null,material:'hull',...patch(map,poly,{...grid,range:options.range,depth:0,offset:-.02})})}
 const rect=(a,b,c,d)=>[[a,c],[b,c],[b,d],[a,d]]
 // PAS
 const lampIn=.54,grille=.5,wrap=([,w])=>Math.abs(w)>.999,meet=pts=>{const set=new Set(pts.map(p=>p.join()));return p=>set.has(p.join())}
 add('ZDERZAK_P','paint',strip,rect(0,2,-1,1),{range:[0,2],joined:wrap})
 add('GRILL','grille',strip,rect(2,3,-grille,grille),{range:[2,3]})
 for(const k of [-1,1]){const side=k<0?'R':'L';add(`REFLEKTOR_${side}`,'lamp',strip,rect(2,3,k*grille,k),{range:[2,3],joined:wrap});add(`HALOGEN_${side}`,'fog',strip,rect(.62,1.12,k*.66,k*.86),{range:[0,2],offset:.005,depth:.004,decal:true})}
 add(null,'intake',strip,rect(.35,1.3,-.56,.56),{range:[0,2],offset:.004,depth:.003,decal:true})
 add('MASKA','paint',strip,rect(3,4,-1,1),{range:[3,4]})
 add('SZYBA_P','glass',strip,rect(4,5,-1,1),{range:[4,5]})
 add('DACH','paint',strip,rect(5,6,-1,1),{range:[5,6]})
 add('SZYBA_T','glass',strip,rect(6,7,-1,1),{range:[6,7]})
 add('KLAPA','paint',strip,[[7,-1],[8,-1],[8,-lampIn],[9,-lampIn],[9,lampIn],[8,lampIn],[8,1],[7,1]],{range:[7,9]})
 for(const k of [-1,1])add(`LAMPA_${k<0?'R':'L'}`,'tail',strip,rect(8,9,k*lampIn,k),{range:[8,9],joined:wrap})
 add('ZDERZAK_T','paint',strip,rect(9,11,-1,1),{range:[9,11],joined:wrap})
 add(null,'intake',strip,rect(10.35,10.95,-.62,.62),{range:[9,11],offset:.004,depth:.003,decal:true})
 // BOK
 const sill=(spec.lift?.42:type==='BUS'?.36:.31),floor=(spec.lift?.3:type==='BUS'?.25:.2),arc=(ax,from,to,n=26)=>Array.from({length:n+1},(_,i)=>{const t=lerp(from,to,i/n);return[ax+Math.cos(t)*Ra,R+Math.sin(t)*Ra]})
 const angle=(y,front)=>{const t=Math.asin(clamp((y-R)/Ra,-1,1));return front?Math.PI-t:t}
 const top=x=>belt(x),line=(a,b,n=16)=>Array.from({length:n+1},(_,i)=>{const x=lerp(a,b,i/n);return[x,top(x)]})
 const [d1,d2,d3]=spec.doors,e2=edge(2),e3=edge(3),e4=edge(4),e7=edge(7),e8=edge(8),e9=edge(9),lampX=ax1-.2,jointY=e2[1]-.02,rearJoint=e9[1]-.01
 const roof=sample(4,7,60),inner=(()=>{const off=.058,p=roof.map((b,i)=>{const a=roof[Math.max(0,i-1)],c=roof[Math.min(roof.length-1,i+1)],l=Math.hypot(c[0]-a[0],c[1]-a[1])||1;return[b[0]+(c[1]-a[1])/l*off,b[1]-(c[0]-a[0])/l*off]}).filter((q,i,all)=>!i||q[0]>all[i-1][0]+1e-4);return x=>{if(x<=p[0][0])return p[0][1];for(let i=1;i<p.length;i++)if(x<=p[i][0])return lerp(p[i-1][1],p[i][1],(x-p[i-1][0])/(p[i][0]-p[i-1][0]));return p.at(-1)[1]}})()
 const innerLine=(a,b,n=22)=>Array.from({length:n+1},(_,i)=>{const x=lerp(a,b,i/n);return[x,inner(x)]}),lo=x=>belt(x)+.012
 const e5=edge(5),e6=edge(6),startX=(()=>{let x=e4[0]+.05;while(inner(x)<lo(x)+.012&&x<e5[0])x+=.01;return x})(),pb=[d2-.05,d2+.05]
 const pane=(x0,x1,x2,x3)=>[[x0,lo(x0)],[x2,lo(x2)],...innerLine(x3,x1).map(p=>p)]
 for(const k of [-1,1]){
  const map=flank(k),l=k<0?'R':'L',side=(zone,material,poly,o)=>add(zone,material,map,poly,o)
  const a1=angle(jointY,true),front=sample(0,2,16)
  side('ZDERZAK_P','paint',[...front,[ax1+Math.cos(a1)*Ra,jointY],...arc(ax1,a1,angle(edge(0)[1],true),12)],{joined:meet(front)})
  side(`REFLEKTOR_${l}`,'lamp',[...sample(2,3,6),...line(e3[0],lampX+.06,8),[lampX-.12,jointY+.02]],{joined:meet(sample(2,3,6))})
  side(`BLOTNIK_P${l}`,'paint',[[lampX-.12,jointY+.02],...line(lampX+.06,e4[0],14),[e4[0]+.02,belt(e4[0])],[d1,belt(d1)],[d1-.02,sill],...arc(ax1,angle(sill,false),angle(jointY,true),30)])
  side(`DRZWI_P${l}`,'paint',[[d1,belt(d1)],...line(d1+.05,d2,14),[d2,sill],[d1-.02,sill]])
  const c1=Math.min(Math.PI-.05,angle(R+Ra*.82,true)),kink=[ax2+Math.cos(c1)*Ra,R+Math.sin(c1)*Ra]
  side(`DRZWI_T${l}`,'paint',[...line(d2,d3,14),[Math.max(kink[0],d3-.05),kink[1]+.16],...arc(ax2,c1,angle(sill,true),12),[d2,sill]])
  const r9=angle(rearJoint,false),lampBack=e8[0]-(['SEDAN'].includes(type)?.3:.17)
  side(`BLOTNIK_T${l}`,'paint',[...line(d3,e7[0],10),...line(e7[0]+.01,e8[0],6).slice(e8[0]-e7[0]>.12?0:7).filter(p=>p[0]<=lampBack+.02||e8[0]-e7[0]<=.12),...(e8[0]-e7[0]>.12?[[lampBack,belt(lampBack)]]:[e8]),[lampBack,rearJoint+.02].map((v,i)=>i?v:v-.02),[ax2+Math.cos(r9)*Ra,rearJoint],...arc(ax2,r9,c1,30),[Math.max(kink[0],d3-.05),kink[1]+.16]])
  side(`LAMPA_${l}`,'tail',e8[0]-e7[0]>.12?[...line(lampBack,e8[0],5),...sample(8,9,6),[lampBack-.02,rearJoint+.02]]:[e8,...sample(8,9,6).slice(1),[lampBack-.02,rearJoint+.02]],{joined:meet(sample(8,9,6))})
  side('ZDERZAK_T','paint',[[ax2+Math.cos(r9)*Ra,rearJoint],...sample(9,11,14),...arc(ax2,angle(edge(11)[1],false),r9,12)],{joined:meet(sample(9,11,14))})
  side(`PROG_${l}`,'sill',[[ax1+Math.cos(angle(sill,false))*Ra,sill],[ax2-Math.cos(angle(sill,false))*Ra,sill],[ax2-Math.cos(angle(floor,false))*Ra,floor],[ax1+Math.cos(angle(floor,false))*Ra,floor]],{depth:.07})
  // Nadbudowa: słupki, rama dachu i szyby boczne
  const ri=x=>inner(x),s=(a,b,n)=>sample(a,b,n)
  side(`SLUPEK_A${l}`,'pillar',[...s(4,5,16),...innerLine(e5[0],startX,16),[startX,lo(startX)-.012],[e4[0]+.02,belt(e4[0]+.02)]])
  side(`BELKA_${l}`,'pillar',[...s(5,6,20),...innerLine(e6[0]-.02,e5[0],24)])
  side(`SZYBA_DP${l}`,'glass',[[startX,lo(startX)],[pb[0],lo(pb[0])],...innerLine(pb[0],startX,20)])
  side(`SLUPEK_B${l}`,'black',[[pb[0],lo(pb[0])],[pb[1],lo(pb[1])],[pb[1],ri(pb[1])],[pb[0],ri(pb[0])]])
  const [cb,ct]=spec.c,cw=.085
  if(spec.cargo){const [gb,gt]=spec.cargo
   side(`SZYBA_DT${l}`,'glass',pane(pb[1],pb[1],cb-cw/2,ct-cw/2))
   side(`SLUPEK_C${l}`,'black',[[cb-cw/2,lo(cb)],[cb+cw/2,lo(cb)],[ct+cw/2,ri(ct+cw/2)],[ct-cw/2,ri(ct-cw/2)]])
   side(`SZYBA_BT${l}`,'glass',pane(cb+cw/2,ct+cw/2,gb,gt))
   side(`SLUPEK_D${l}`,'pillar',[[gb,lo(gb)],[e7[0],belt(e7[0])],...s(6,7,12).reverse(),[e6[0]-.02,ri(e6[0]-.02)],[gt,ri(gt)]])
  }else{side(`SZYBA_DT${l}`,'glass',pane(pb[1],pb[1],cb,ct));side(`SLUPEK_C${l}`,'pillar',[[cb,lo(cb)],[e7[0],belt(e7[0])],...s(6,7,14).reverse(),[e6[0]-.02,ri(e6[0]-.02)],[ct,ri(ct)]])}
 }
 return{type,spec,L,parts,width,belt,edge,at:S.at,strip,sill,floor,wheel:R,arch:Ra,axles:spec.axles,doors:spec.doors}
}
