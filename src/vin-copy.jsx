import React,{useState} from 'react'
import {Icon} from './ui.jsx'
import './vin-copy.css'

export async function copyVinToClipboard(value){
 const vin=String(value||'').trim().toUpperCase()
 if(!vin)return false
 if(navigator.clipboard?.writeText){
  try{await navigator.clipboard.writeText(vin);return true}catch{}
 }
 // Safari PWA fallback when Clipboard API is unavailable.
 const input=document.createElement('textarea')
 input.value=vin;input.setAttribute('readonly','')
 input.style.position='fixed';input.style.opacity='0';input.style.left='-9999px'
 document.body.appendChild(input);input.select();input.setSelectionRange(0,vin.length)
 let success=false
 try{success=document.execCommand('copy')}finally{input.remove()}
 return success
}

export function VinCopy({vin,showValue=true,className=''}) {
 const [state,setState]=useState('idle')
 const value=String(vin||'').trim().toUpperCase()
 if(!value)return showValue?<span className="vinUnavailable">VIN brak</span>:null
 const copy=async event=>{
  event.preventDefault();event.stopPropagation()
  try{setState(await copyVinToClipboard(value)?'copied':'error')}catch{setState('error')}
 }
 return <span className={'vinCopy '+className}>
  {showValue&&<span className="vinCopyText">{value}</span>}
  <button type="button" className={'vinCopyButton '+(state==='copied'?'copied':'')} aria-label={'Kopiuj VIN '+value} title={state==='copied'?'Skopiowano VIN':state==='error'?'Nie udało się skopiować VIN':'Kopiuj VIN'} onClick={copy}>
   {state==='copied'?<Icon name="check" size={15}/>:<Icon name="copy" size={15}/>}
  </button>
  <span className="srOnly" role="status">{state==='copied'?'VIN skopiowany do schowka':state==='error'?'Kopiowanie VIN nie powiodło się':''}</span>
 </span>
}
