import React,{useEffect,useState} from 'react'
import D from '../../shared/claims/documents.cjs'
import I from '../../shared/claims/interest.cjs'
import {LoadingState} from '../ui.jsx'
import {Badge,Segmented} from '../design-system/components.jsx'
import {M,Field,cash,cleanError,plDay} from './claims-common.jsx'

const COMPANY=[['name','Nazwa warsztatu'],['nip','NIP'],['address','Adres'],['place','Miejscowość w dokumentach'],['phone','Telefon'],['email','E-mail'],['account','Rachunek do wpłat']]
function InterestRates({own,save}){
 const [d,setD]=useState({from:'',rate:''}),[error,setError]=useState(''),[busy,setBusy]=useState(false),latest=I.interestRates(own).at(-1)
 const put=async interestRates=>{setBusy(true);setError('');try{await save({interestRates});return true}catch(e){setError(cleanError(e));return false}finally{setBusy(false)}}
 return <div className="clCard" data-interest-rates><header><div><h2>Odsetki ustawowe za opóźnienie</h2><p>Ostatnia stawka: {String(latest.rate).replace('.',',')}% od {plDay(latest.from)}. Gdy Minister Sprawiedliwości ogłosi nową w Monitorze Polskim, dopisz ją tutaj.</p></div></header>
  <div className="clInline"><label className="clField"><span>Obowiązuje od</span><div className="clInput"><input type="date" value={d.from} onChange={e=>setD({...d,from:e.target.value})}/></div></label><label className="clField"><span>Stawka roczna</span><div className="clInput"><input inputMode="decimal" value={d.rate} onChange={e=>setD({...d,rate:e.target.value})}/><em>%</em></div></label><button type="button" className="ui-btn" disabled={busy||!d.from||!d.rate.trim()} onClick={async()=>{if(await put([...own.filter(r=>r.from!==d.from),d]))setD({from:'',rate:''})}}>Dopisz stawkę</button></div>
  {error&&<div className="clAlert" role="alert"><span>{error}</span></div>}
  {own.length>0&&<ul className="clDocs">{own.map(r=><li key={r.from}><div><b>{String(r.rate).replace('.',',')}%</b><small>od {plDay(r.from)}</small></div><button type="button" className="ui-btn ui-btn--sm ui-btn--ghost" disabled={busy} onClick={()=>put(own.filter(x=>x.from!==r.from))}>Usuń</button></li>)}</ul>}</div>
}

export function ClaimsSettings({api}){
 const [value,setValue]=useState(null),[error,setError]=useState(''),[type,setType]=useState('CESJA'),[reviewer,setReviewer]=useState('')
 useEffect(()=>{let alive=true;api.claims.settings().then(v=>alive&&setValue(v)).catch(e=>alive&&setError(cleanError(e)));return()=>{alive=false}},[])
 if(error)return <div className="clAlert" role="alert"><span>{error}</span></div>
 if(!value)return <LoadingState compact/>
 const save=async patch=>{const next=await api.claims.saveSettings({value:{...value,...patch}});setValue(next);return next},fresh=async patch=>{try{await save(patch)}catch(e){setError(cleanError(e))}}
 const def=D.DOCUMENTS[type],review=value.reviewed[type],own=value.templates[type]
 const saveTemplate=body=>{const templates={...value.templates},reviewed={...value.reviewed};if(!String(body).trim()||String(body).trim()===def.body.trim())delete templates[type];else templates[type]=body;delete reviewed[type];return save({templates,reviewed})}
 return <div className="clStack">
  <div className="clCard"><header><div><h2>VAT i stawki roboczogodziny</h2><p>Stawka pusta = ogólna stawka z Cennika{value.hourlyRate?` (${cash(value.hourlyRate)})`:', której jeszcze nie ustawiono'}. Zmiana działa od kolejnej wersji kosztorysu.</p></div></header>
   <Segmented label="Status VAT warsztatu" value={value.vatMode} onChange={vatMode=>fresh({vatMode})} options={[['EXEMPT','Zwolniony z VAT'],['ACTIVE','Czynny podatnik VAT']]}/>
   <div className="clFields">{Object.entries(M.LABOR_CATEGORIES).map(([key,label])=><Field key={key} label={label} suffix="zł/h" inputMode="decimal" value={value.rates[key]??''} onSave={v=>save({rates:{...value.rates,[key]:v}})}/>)}{value.vatMode==='ACTIVE'&&<Field label="Stawka VAT" suffix="%" inputMode="decimal" value={value.vatRate} onSave={v=>save({vatRate:v})}/>}<Field label="Narzut na części" suffix="%" inputMode="decimal" value={value.markup} onSave={v=>save({markup:v})}/><Field label="Termin płatności faktur" suffix="dni" inputMode="numeric" value={value.paymentDays} onSave={v=>save({paymentDays:v})}/></div></div>
  <InterestRates own={value.interestRates} save={save}/>
  <div className="clCard"><header><div><h2>Dane warsztatu w dokumentach</h2></div></header><div className="clFields">{COMPANY.map(([key,label])=><Field key={key} label={label} value={value.company[key]} onSave={v=>save({company:{...value.company,[key]:v}})}/>)}</div></div>
  <div className="clCard"><header><div><h2>Wzory dokumentów</h2><p>Pola w klamrach, np. {'{{claim_no}}'}, uzupełniają się ze sprawy.</p></div></header>
   <label className="clField"><span>Dokument</span><select value={type} onChange={e=>setType(e.target.value)}>{Object.entries(D.DOCUMENTS).map(([id,d])=><option key={id} value={id}>{d.title}{d.legal&&!value.reviewed[id]?' (do weryfikacji)':''}</option>)}</select></label>
   <Field key={type} wide multiline label="Treść wzoru" value={own||def.body} onSave={saveTemplate}/>
   {own&&<div className="clRow"><button type="button" className="ui-btn ui-btn--sm" onClick={()=>saveTemplate('').catch(e=>setError(cleanError(e)))}>Przywróć wzór domyślny</button></div>}
   {def.legal&&(review?<div className="clNote success"><span>Zweryfikował: <b>{review.by}</b>, {plDay(review.at)}. Zmiana treści cofnie weryfikację.</span><button type="button" className="ui-btn ui-btn--sm" onClick={()=>{const reviewed={...value.reviewed};delete reviewed[type];fresh({reviewed})}}>Cofnij</button></div>
    :<div className="clNote warning"><span><Badge tone="warning">Projekt</Badge> Na wydruku jest adnotacja o weryfikacji prawnej. Usuń ją dopiero, gdy prawnik zatwierdzi treść.</span><div className="clRow"><input aria-label="Prawnik, który zweryfikował wzór" value={reviewer} onChange={e=>setReviewer(e.target.value)} placeholder="Imię i nazwisko prawnika"/><button type="button" className="ui-btn ui-btn--sm" disabled={reviewer.trim().length<3} onClick={()=>{fresh({reviewed:{...value.reviewed,[type]:{by:reviewer.trim(),at:M.localDay()}}});setReviewer('')}}>Oznacz jako zweryfikowany</button></div></div>)}
  </div></div>
}
