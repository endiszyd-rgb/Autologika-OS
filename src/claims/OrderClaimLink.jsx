import React,{useEffect,useState} from 'react'
import {StatusTag} from './claims-common.jsx'
import './claims.css'
// Pasek w Centrum zlecenia: przejście do szkody albo jej założenie jednym kliknięciem.
export function OrderClaimLink({api,orderId,refresh,open,create}){
 const [state,setState]=useState(undefined)
 useEffect(()=>{let alive=true;setState(undefined);api.claims.forOrder({orderId}).then(c=>alive&&setState(c)).catch(()=>alive&&setState(undefined));return()=>{alive=false}},[orderId,refresh])
 if(state===undefined)return null
 return state?<div className="clOrderLink"><div><small>SZKODA KOMUNIKACYJNA</small><b>{state.claim_no||'Numer do uzupełnienia'}</b><span>{[state.kind,state.insurer].filter(Boolean).join(' · ')}</span></div><StatusTag status={state.status}/><button type="button" className="ui-btn ui-btn--sm" onClick={()=>open(state.id)}>Otwórz szkodę</button></div>:<div className="clOrderLink empty"><button type="button" className="ui-btn ui-btn--sm ui-btn--ghost" onClick={()=>create(orderId)}>Rozlicz ze szkody OC/AC</button></div>
}
