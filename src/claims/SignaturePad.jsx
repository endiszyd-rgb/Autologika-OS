import React,{useEffect,useRef,useState} from 'react'
const W=620,H=170 // ten sam układ współrzędnych co w istniejącym mechanizmie podpisów
export function SignaturePad({onChange}){
 const canvas=useRef(null),strokes=useRef([]),drawing=useRef(false),[empty,setEmpty]=useState(true)
 const paint=()=>{const node=canvas.current;if(!node)return;const ratio=Math.max(1,window.devicePixelRatio||1),rect=node.getBoundingClientRect();node.width=Math.round(rect.width*ratio);node.height=Math.round(rect.height*ratio);const ctx=node.getContext('2d');ctx.setTransform(node.width/W,0,0,node.height/H,0,0);ctx.lineWidth=3;ctx.lineCap=ctx.lineJoin='round';ctx.strokeStyle='#111';for(const stroke of strokes.current){ctx.beginPath();stroke.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke()}}
 useEffect(()=>{paint();window.addEventListener('resize',paint);return()=>window.removeEventListener('resize',paint)},[])
 const point=event=>{const r=canvas.current.getBoundingClientRect(),clamp=(v,max)=>Math.max(0,Math.min(max,v));return[clamp((event.clientX-r.left)/r.width*W,W),clamp((event.clientY-r.top)/r.height*H,H)]}
 const end=()=>{if(!drawing.current)return;drawing.current=false;onChange(strokes.current)}
 return <div className="clSign"><canvas ref={canvas} aria-label="Pole podpisu" onPointerDown={event=>{event.preventDefault();event.currentTarget.setPointerCapture?.(event.pointerId);drawing.current=true;strokes.current=[...strokes.current,[point(event)]];setEmpty(false)}} onPointerMove={event=>{if(!drawing.current)return;const events=event.nativeEvent.getCoalescedEvents?.()||[];for(const e of events.length?events:[event])strokes.current.at(-1).push(point(e));paint()}} onPointerUp={end} onPointerCancel={end}/>{empty&&<span>Podpisz palcem, rysikiem lub myszą</span>}<button type="button" className="ui-btn ui-btn--sm" disabled={empty} onClick={()=>{strokes.current=[];setEmpty(true);paint();onChange([])}}>Wyczyść podpis</button></div>
}
