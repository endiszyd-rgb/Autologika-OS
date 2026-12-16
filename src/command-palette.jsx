import React,{useEffect,useId,useMemo,useRef,useState} from 'react'
import {buildPaletteResults,failedSources,isArchivedOrder,moveActive,pluralPl} from './command-palette-model.mjs'
import './command-palette.css'

const SOURCES=['zlecenia','archiwum','klienci','pojazdy','baza wiedzy']
const EMPTY={orders:[],customers:[],vehicles:[],knowledge:[]}

export function CommandPalette({api,labels={},pages=[],formatPhone=value=>value,close,go,openOrder,openCustomer,openVehicle}){
 const[q,setQ]=useState(''),[data,setData]=useState(EMPTY),[busy,setBusy]=useState(true),[failed,setFailed]=useState([]),[active,setActive]=useState(0),[attempt,setAttempt]=useState(0)
 const listRef=useRef(null),inputRef=useRef(null),pointerRef=useRef(null),listId=useId()
 useEffect(()=>{
  let alive=true
  setBusy(true)
  const load=fn=>{try{return Promise.resolve(fn())}catch(error){return Promise.reject(error)}}
  Promise.allSettled([load(()=>api.orders.list()),load(()=>api.orders.list('ARCHIVE')),load(()=>api.customers.list('')),load(()=>api.vehicles.list()),load(()=>api.knowledge.list(''))]).then(settled=>{
   if(!alive)return
   const value=index=>settled[index].status==='fulfilled'&&Array.isArray(settled[index].value)?settled[index].value:[]
   setData({orders:[...value(0),...value(1)],customers:value(2),vehicles:value(3),knowledge:value(4)})
   setFailed(failedSources(settled,SOURCES))
   setBusy(false)
  })
  return()=>{alive=false}
 },[api,attempt])
 const goTo=id=>{go(id);close()}
 const commands=[
  {kind:'AKCJA',title:'Nowe szybkie przyjęcie',sub:'Utwórz klienta, pojazd i zlecenie',run:()=>goTo('intake')},
  {kind:'AKCJA',title:'Otwórz terminarz',sub:'Plan stanowisk i czasu pracy',run:()=>goTo('schedule')},
  {kind:'AKCJA',title:'Otwórz Workflow',sub:'Przepływ aktywnych zleceń',run:()=>goTo('kanban')},
  {kind:'AKCJA',title:'Pokaż rzeczy do uwagi',sub:'Klient, części, decyzje i blokady',run:()=>goTo('notifications')},
  {kind:'AKCJA',title:'Dokumentacja techniczna',sub:'Rysunki, momenty i procedury',run:()=>goTo('manual')},
  {kind:'AKCJA',title:'Finanse i KPI',sub:'Obrót, marża i efektywność',run:()=>goTo('finance')}
 ]
 const found=useMemo(()=>buildPaletteResults({query:q,...data,pages}),[q,data,pages])
 const searching=found.tokens.length>0
 const results=searching?[
  ...found.pages.items.map(([id,name,group])=>({kind:'MODUŁ',title:name,sub:`${group} · przejdź do modułu`,run:()=>goTo(id)})),
  ...found.orders.items.map(o=>({kind:isArchivedOrder(o)?'ARCHIWUM':'ZLECENIE',title:[o.make,o.model].filter(Boolean).join(' ')||o.plate||'#'+o.id,sub:`${o.customer||'klient brak'} · ${o.plate||'bez rejestracji'} · #${o.id} · ${o.title||'bez tematu'}`,status:labels[o.status]||o.status,run:()=>openOrder(o.id)})),
  ...found.vehicles.items.map(v=>({kind:'POJAZD',title:[v.make,v.model].filter(Boolean).join(' ')||v.plate||'Pojazd bez opisu',sub:[v.customer||'właściciel nieprzypisany',v.plate||'bez rejestracji',v.vin||'VIN brak',[v.engine,v.engine_code].filter(Boolean).join(' ')].filter(Boolean).join(' · '),run:()=>openVehicle(v.id)})),
  ...found.customers.items.map(c=>({kind:'KLIENT',title:c.name||'Klient bez nazwy',sub:[formatPhone(c.phone),c.email,c.company].filter(Boolean).join(' · ')||'brak danych kontaktowych',run:()=>openCustomer(c.id)})),
  ...found.knowledge.items.map(k=>({kind:'WIEDZA',title:k.symptom||'Przypadek diagnostyczny',sub:[k.vehicle,k.engine,k.dtcs].filter(Boolean).join(' · ')||'Baza wiedzy',run:()=>goTo('knowledge')}))
 ]:commands
 const hidden=['orders','vehicles','customers','knowledge'].reduce((sum,key)=>sum+Math.max(0,found[key].total-found[key].items.length),0)
 useEffect(()=>setActive(results.length?0:-1),[q,busy])
 useEffect(()=>{listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({block:'nearest'})},[active])
 const run=index=>results[index]?.run?.()
 const onKeyDown=event=>{
  if(['ArrowDown','ArrowUp','PageDown','PageUp'].includes(event.key)){event.preventDefault();setActive(current=>moveActive(current,event.key,results.length))}
  else if(['Home','End'].includes(event.key)&&event.ctrlKey){event.preventDefault();setActive(current=>moveActive(current,event.key,results.length))}
  else if(event.key==='Enter'){event.preventDefault();if(!busy&&active>=0)run(active)}
 }
 const count=results.length
 const hint=busy?'Wczytuję dane warsztatu…':searching?`${count} ${pluralPl(count,'wynik','wyniki','wyników')}${hidden?` · ${hidden} ${pluralPl(hidden,'kolejny ukryty','kolejne ukryte','kolejnych ukrytych')} – doprecyzuj zapytanie`:''}`:'Szybkie polecenia · zacznij pisać, aby przeszukać warsztat albo przejść do modułu'
 const allFailed=!busy&&failed.length===SOURCES.length
 return <div className="paletteShade" onMouseDown={e=>e.target===e.currentTarget&&close()}><div className="commandPalette" role="dialog" aria-modal="true" aria-label="Szukaj w warsztacie">
  <div className="paletteInputRow"><span aria-hidden="true">⌕</span><input ref={inputRef} autoFocus value={q} onChange={e=>setQ(e.target.value)} onKeyDown={onKeyDown} role="combobox" aria-expanded="true" aria-controls={listId} aria-activedescendant={active>=0&&count?`${listId}-${active}`:undefined} aria-autocomplete="list" placeholder="VIN, rejestracja, klient, telefon, kod silnika, zlecenie, moduł…"/>{q?<button type="button" className="paletteClear" onClick={()=>{setQ('');inputRef.current?.focus()}} aria-label="Wyczyść wyszukiwanie">×</button>:null}<kbd>ESC</kbd></div>
  <div className="paletteHint" role="status">{hint}</div>
  {failed.length>0&&!busy&&<div className="paletteNotice" role="alert"><span>{allFailed?'Nie udało się wczytać danych warsztatu.':`Nie udało się wczytać: ${failed.join(', ')}. Wyniki mogą być niepełne.`}</span><button type="button" onClick={()=>{setAttempt(x=>x+1);inputRef.current?.focus()}}>Spróbuj ponownie</button></div>}
  <div className="paletteResults" id={listId} role="listbox" aria-label="Wyniki" ref={listRef}>{busy&&searching?<div className="paletteEmpty">Indeksuję dane…</div>:count?results.map((r,i)=><button type="button" tabIndex={-1} id={`${listId}-${i}`} role="option" aria-selected={i===active} key={`${r.kind}-${i}-${r.title}`} className={i===active?'active':''} onMouseMove={event=>{const last=pointerRef.current;pointerRef.current=[event.clientX,event.clientY];if(last&&last[0]===event.clientX&&last[1]===event.clientY)return;if(i!==active)setActive(i)}} onMouseDown={e=>e.preventDefault()} onClick={()=>run(i)}><span className="paletteKind">{r.kind}</span><div><b>{r.title}</b><small>{r.sub}</small></div><div className="paletteMeta">{r.status&&<em>{r.status}</em>}<span aria-hidden="true">↵</span></div></button>):<div className="paletteEmpty"><b>Brak wyników</b><span>Spróbuj VIN-u, rejestracji, nazwiska, telefonu, kodu silnika albo nazwy modułu.</span></div>}</div>
  <div className="paletteFooter"><span>↑↓ wybór</span><span>Enter otwórz</span><span>Esc zamknij</span><span className="paletteFooterTip">#123 = numer zlecenia</span></div>
 </div></div>
}
