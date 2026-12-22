import React,{useEffect,useMemo,useRef,useState} from 'react'
import {Icon} from '../ui.jsx'
import {CarSchema,MiniCar,zoneState} from './CarSchema.jsx'
import {M} from './claims-common.jsx'

const load=()=>import('./car-view.mjs')
const statesOf=damages=>Object.fromEntries([...new Set(damages.map(d=>d.zone))].map(z=>[z,zoneState(damages,z)]))
const isHidden=zone=>!!M.ZONES[zone]?.hidden
const VIEWS=[['LEWY','Lewy bok'],['PRZOD','Przód'],['PRAWY','Prawy bok'],['TYL','Tył'],['GORA','Góra']]
const remembered=()=>{try{return localStorage.getItem('claims-car-view')==='2D'}catch{return false}}
const remember=flat=>{try{localStorage.setItem('claims-car-view',flat?'2D':'3D')}catch{/* tylko wygoda */}}

export function Car3D({claim,damages,selected,onSelect,onBody,disabled=false}){
 const host=useRef(),canvas=useRef(),view=useRef(null),pins=useRef(new Map()),pick=useRef(onSelect),[flat,setFlat]=useState(remembered),[failed,setFailed]=useState(false),[ready,setReady]=useState(false),[inside,setInside]=useState(false),[hover,setHover]=useState(null)
 const type=M.bodyType(claim),states=useMemo(()=>statesOf(damages),[damages]),off=flat||failed
 pick.current=onSelect
 useEffect(()=>{
  if(off)return undefined
  let alive=true
  load().then(({createView})=>{if(!alive)return;try{view.current=createView(host.current,canvas.current,{onPick:zone=>pick.current(zone),onHover:setHover,onFrame:project=>{for(const [zone,node] of pins.current){const p=node&&project(zone);if(!node)continue;node.style.visibility=p?.visible?'visible':'hidden';if(p)node.style.transform=`translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`}}});setReady(true)}catch(error){console.warn('Widok 3D niedostępny:',error?.message);setFailed(true)}}).catch(()=>alive&&setFailed(true))
  return()=>{alive=false;view.current?.dispose();view.current=null;setReady(false)}
 },[off])
 useEffect(()=>{if(ready)view.current?.setCar(type,claim.plate||'')},[ready,type,claim.plate])
 useEffect(()=>{if(selected&&isHidden(selected))setInside(true)},[selected])
 useEffect(()=>{if(ready)view.current?.paint({states,selected,structure:inside})},[ready,states,selected,inside,type])
 useEffect(()=>{if(ready&&selected)view.current?.show(selected)},[ready,selected])
 const toggle=()=>{remember(!flat);setFlat(!flat)}
 const body=<select aria-label="Typ nadwozia" value={type} disabled={disabled} onChange={e=>onBody(e.target.value)}>{Object.entries(M.BODY_TYPES).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select>
 if(off)return <CarSchema damages={damages} selected={selected} onSelect={onSelect} tools={!failed&&<button type="button" className="ui-btn ui-btn--sm" onClick={toggle}>Widok 3D</button>}/>
 const label=hover||selected,count=zone=>damages.filter(d=>d.zone===zone).length
 return <div className="clStage clStage3d" data-ready={ready||undefined}>
  <div className="clStageBar"><div className="ui-segmented" role="group" aria-label="Widok pojazdu"><button type="button" aria-pressed={!inside} className={inside?'':'active'} onClick={()=>{setInside(false);if(selected&&isHidden(selected))onSelect(null)}}>Nadwozie</button><button type="button" aria-pressed={inside} className={inside?'active':''} onClick={()=>setInside(true)}>Konstrukcja</button></div>{body}<button type="button" className="ui-btn ui-btn--sm ui-btn--ghost" onClick={toggle}>Schemat 2D</button></div>
  <div className="clCanvas" ref={host}><canvas ref={canvas} role="img" aria-label="Model auta. Elementy można też wybrać z listy obok."/>{!ready&&<div className="clCanvasWait"><MiniCar damages={damages}/></div>}
   {Object.keys(states).filter(z=>inside||!isHidden(z)).map(zone=><button type="button" tabIndex={-1} key={zone} data-pin={zone} ref={node=>{if(node)pins.current.set(zone,node);else pins.current.delete(zone)}} className={`clPin3d ${states[zone]} ${selected===zone?'selected':''}`} title={M.ZONES[zone].label} aria-label={`${M.ZONES[zone].label}: ${count(zone)}`} onClick={()=>onSelect(zone)}>{count(zone)}</button>)}
   {label&&<b className="clZoneName" aria-live="polite">{M.ZONES[label].label}</b>}
   <div className="clZoom"><button type="button" aria-label="Przybliż" onClick={()=>view.current?.zoom(1.25)}><Icon name="plus" size={16}/></button><button type="button" aria-label="Oddal" onClick={()=>view.current?.zoom(.8)}><span aria-hidden="true">−</span></button></div></div>
  <div className="clStageBar"><div className="clViews" role="group" aria-label="Ustaw auto">{VIEWS.map(([id,name])=><button type="button" key={id} onClick={()=>view.current?.go(id)}>{name}</button>)}</div><div className="clLegend"><span className="confirmed">potwierdzone</span><span className="pending">do potwierdzenia</span></div></div>
 </div>
}

// Miniatura 3D na listach. Do czasu narysowania i bez WebGL widać płaską sylwetkę.
const cache=new Map();let queue=Promise.resolve(),broken=false
function thumbnail(type,states){
 const key=type+JSON.stringify(Object.entries(states).sort());if(cache.has(key))return cache.get(key)
 const zones=Object.keys(states),structure=zones.length>0&&zones.every(isHidden),score=(yes,no)=>zones.reduce((n,z)=>n+(yes.test(z)?1:no.test(z)?-1:0),0)
 const rear=score(/^(ZDERZAK_T|KLAPA|SZYBA_T$|LAMPA|PAS_T|PODLOGA_T|WZMOCNIENIE_T)|_T[LR]$|SLUPEK_[CD]/,/^(ZDERZAK_P|MASKA|SZYBA_P|REFLEKTOR|GRILL|HALOGEN|PAS_P|WZMOCNIENIE_P)|_P[LR]$|SLUPEK_A/)>0,right=score(/(_|[A-DPT])R$/,/(_|[A-DPT])L$/)>0,az=rear?right?140:40:right?-140:-40
 const job=queue=queue.catch(()=>{}).then(async()=>{const {snapshot}=await load();await new Promise(done=>setTimeout(done,0));return snapshot(type,states,{az,structure})})
 cache.set(key,job);if(cache.size>200)cache.delete(cache.keys().next().value);return job
}
export function CarThumb({claim,damages=[]}){
 const type=M.bodyType(claim),key=type+damages.map(d=>d.zone+zoneState(damages,d.zone)).sort().join(),[image,setImage]=useState('')
 useEffect(()=>{if(broken)return undefined;let alive=true;thumbnail(type,statesOf(damages)).then(url=>alive&&setImage(url)).catch(()=>{broken=true});return()=>{alive=false}},[key])
 return image?<img className="clThumb" src={image} alt=""/>:<MiniCar damages={damages}/>
}
