import React,{useEffect,useMemo,useRef,useState} from 'react'
import {DEBTOR_FILTERS,DEBTOR_SORTS,DEBTOR_OVERDUE_DAYS,debtorAgeText,filterDebtors,ordersLabel,prepareDebtors,summarizeDebtors} from './debtors-model.mjs'
import {Icon} from './ui.jsx'
import './debtors.css'

const errorText=reason=>String(reason?.message||reason||'').replace(/^Error invoking remote method '[^']+': (Error: )?/,'')||'Nieznany błąd.'

// Należności klientów: gotowe/wydane zlecenia z niezapłaconym saldem.
export function DebtorsScreen({api,openOrder,refreshToken,Panel,Empty,Loading,money,formatPhone=value=>value}){
 const[rows,setRows]=useState(null),[error,setError]=useState(''),[reload,setReload]=useState(0),[query,setQuery]=useState(''),[filter,setFilter]=useState('all'),[sort,setSort]=useState('balance')
 const searchRef=useRef(null)
 useEffect(()=>{
  let alive=true
  setError('')
  Promise.resolve().then(()=>api.debtors.list()).then(list=>{if(alive)setRows(prepareDebtors(list))}).catch(reason=>{if(alive){setError(errorText(reason));setRows(current=>current||[])}})
  return()=>{alive=false}
 },[api,refreshToken,reload])
 const list=rows||[]
 const summary=useMemo(()=>summarizeDebtors(list),[rows])
 const visible=useMemo(()=>filterDebtors(list,{query,filter,sort}),[rows,query,filter,sort])
 const visibleSum=visible.reduce((total,row)=>total+row.balance,0)
 const filtersActive=Boolean(query.trim())||filter!=='all'
 const clear=()=>{setQuery('');setFilter('all');searchRef.current?.focus()}
 const onSearchKey=event=>{
  if(event.key==='Escape'&&query){event.preventDefault();setQuery('')}
  if(event.key==='Enter'&&visible.length===1){event.preventDefault();openOrder?.(visible[0].id)}
 }
 return <section className="debtorsPage">
  <div className="debtSummary debtorsSummary">
   <div><span>Otwarte należności</span><b>{money(summary.all.sum)}</b><small>{ordersLabel(summary.all.count)}</small></div>
   <div><span>Auto już wydane</span><b>{money(summary.released.sum)}</b><small>{ordersLabel(summary.released.count)}</small></div>
   <div className={summary.overdue.count?'overdue':''}><span>Wydane ponad {DEBTOR_OVERDUE_DAYS} dni</span><b>{money(summary.overdue.sum)}</b><small>{ordersLabel(summary.overdue.count)}</small></div>
  </div>
  <Panel title="Należności klientów" action={rows&&<button type="button" onClick={()=>setReload(value=>value+1)}>↻ Odśwież</button>}>
   <p className="muted">Gotowe lub wydane zlecenia, których zapisane płatności nie pokrywają pełnej wartości zlecenia. Wiek liczony od wydania auta (albo od przyjęcia, jeśli auto jest jeszcze w warsztacie).</p>
   {error&&<div className="warnbox debtorsError" role="alert"><span>Nie udało się wczytać należności: {error}</span><button type="button" onClick={()=>setReload(value=>value+1)}>Spróbuj ponownie</button></div>}
   {rows===null&&!error?<Loading label="Wczytuję należności" compact/>:list.length?<>
    <div className="orderFilterBar debtorsFilterBar">
     <label><Icon name="search" size={15}/><input ref={searchRef} aria-label="Szukaj należności" value={query} onChange={event=>setQuery(event.target.value)} onKeyDown={onSearchKey} placeholder="Klient, telefon, rejestracja lub numer zlecenia…"/></label>
     <div className="orderViewSwitch debtorsFilters" role="group" aria-label="Filtr należności">{DEBTOR_FILTERS.map(([id,label])=><button type="button" key={id} data-debtors-filter={id} aria-pressed={filter===id} className={filter===id?'active':''} onClick={()=>setFilter(id)}>{label} <span>{summary[id].count}</span></button>)}</div>
     <select aria-label="Sortowanie należności" value={sort} onChange={event=>setSort(event.target.value)}>{DEBTOR_SORTS.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select>
    </div>
    {filtersActive&&<div className="debtorsResultInfo" role="status"><span>Pasuje {ordersLabel(visible.length)} z {summary.all.count} · razem {money(visibleSum)}</span><button type="button" onClick={clear}>Wyczyść filtry</button></div>}
    {visible.length?<table className="debtorsTable"><thead><tr><th>Klient / auto</th><th>Zlecenie</th><th>Od kiedy</th><th>Wartość</th><th>Zapłacono</th><th>Pozostało</th><th/></tr></thead><tbody>{visible.map(row=><tr key={row.id} className={row.overdue?'overdue':''}>
     <td><b>{row.customer||row.customer_name||'Bez przypisanego klienta'}</b>{row.phone&&<small className="debtorsPhone">{formatPhone(row.phone)}</small>}<small>{row.plate||'bez rej.'} · {[row.make,row.model].filter(Boolean).join(' ')||'pojazd'}</small></td>
     <td><b>#{row.id}</b> · {row.title||'Zlecenie'}<small><span className={'debtorsState '+(row.released?'released':'ready')}>{row.released?'Wydane':'Gotowe – auto w warsztacie'}</span></small></td>
     <td><span className={'debtorsAge'+(row.overdue?' overdue':'')}>{debtorAgeText(row)}</span></td>
     <td>{money(row.total)}</td><td>{money(row.paid)}</td><td><b className="debt">{money(row.balance)}</b></td>
     <td><button type="button" onClick={()=>openOrder?.(row.id)}>Otwórz →</button></td>
    </tr>)}</tbody></table>:<Empty text="Brak należności pasujących do filtrów." action={clear} actionLabel="Wyczyść filtry"/>}
   </>:!error&&<Empty text="Brak otwartych należności."/>}
  </Panel>
 </section>
}
