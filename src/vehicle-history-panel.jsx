import React,{useState} from 'react'
import historyModel from '../shared/vehicle-history-report.cjs'
const {visitGroups,dayLabel,statusLabel,itemQuantity,kindLabel}=historyModel
const PAGE=8,VISIT_PAGE=5
function Pager({page,total,size,onChange,label}){
 const last=Math.max(0,Math.ceil(total/size)-1),current=Math.min(page,last)
 if(!last)return null
 return <div className="vehicleHistoryPager" aria-label={label}><span>{current*size+1}–{Math.min(total,(current+1)*size)} z {total}</span><button type="button" disabled={!current} onClick={()=>onChange(current-1)} aria-label={label+': poprzednia strona'}>←</button><button type="button" disabled={current>=last} onClick={()=>onChange(current+1)} aria-label={label+': następna strona'}>→</button></div>
}
function Visit({group,initialOpen,hasOpenOrder,onOpenOrder,money}){
 const [expanded,setExpanded]=useState(initialOpen),[page,setPage]=useState(0),last=Math.max(0,Math.ceil(group.items.length/PAGE)-1),current=Math.min(page,last)
 return <article className="vehicleVisit">
  <div className="vehicleVisitHead">
   <button className="vehicleVisitToggle" type="button" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}><span aria-hidden="true">{expanded?'▾':'▸'}</span><div><small>{dayLabel(group.openedAt)} · #{group.orderId}</small><b>{group.title}</b><span>{statusLabel(group.status)}{group.archived?' · Archiwum':''} · {group.items.length} poz.</span></div></button>
   <div className="vehicleVisitMeta">{group.total!=null&&<strong>{money(group.total)}</strong>}{hasOpenOrder&&<button type="button" className="vehicleVisitOrder" onClick={()=>onOpenOrder(group.orderId)}>Zlecenie →</button>}</div>
  </div>
  {expanded&&<div className="vehicleVisitContent">
   {group.items.length?<div className="vehicleVisitItems">{group.items.slice(current*PAGE,(current+1)*PAGE).map((row,index)=><div className="vehicleWork" key={row.id??index}><div><b>{row.name||'Pozycja bez nazwy'}</b><small>{kindLabel(row.kind)} · {itemQuantity(row)}{row.part_no?' · '+row.part_no:''}</small></div>{row.unit_price!=null&&row.qty!=null&&<strong>{money(Number(row.qty)*Number(row.unit_price))}</strong>}</div>)}</div>:<p className="vehicleHistoryEmpty">Brak zapisanych prac i części.</p>}
   <Pager page={current} total={group.items.length} size={PAGE} onChange={setPage} label={'Prace zlecenia '+group.orderId}/>
  </div>}
 </article>
}
function HistoryList({items,render,label,empty}){
 const [page,setPage]=useState(0),last=Math.max(0,Math.ceil(items.length/5)-1),current=Math.min(page,last)
 return <><div className="vehicleHistoryList">{items.length?items.slice(current*5,(current+1)*5).map(render):<p className="vehicleHistoryEmpty">{empty}</p>}</div><Pager page={current} total={items.length} size={5} onChange={setPage} label={label}/></>
}
export function VehicleHistoryPanel({profile,openOrder,openDocument,openApproval,money,approvalStatusLabel,print,busy}){
 const groups=visitGroups(profile),documents=profile.documents||[],approvals=profile.approvals||[],[visitPage,setVisitPage]=useState(0),last=Math.max(0,Math.ceil(groups.length/VISIT_PAGE)-1),current=Math.min(visitPage,last)
 return <div className="vehicleHistoryGrid">
  <section className="panel vehicleVisitPanel" aria-label="Historia wizyt i napraw">
   <div className="panelhead vehicleHistoryHead"><div><h2>Historia wizyt i napraw</h2><small>{groups.length} wizyt · {groups.reduce((n,g)=>n+g.items.length,0)} zapisanych pozycji</small></div><button type="button" className="vehicleHistoryPrint" disabled={busy} onClick={print}>{busy?'Przygotowuję…':'Drukuj historię / PDF'}</button></div>
   <div className="vehicleVisits">{groups.length?groups.slice(current*VISIT_PAGE,(current+1)*VISIT_PAGE).map((g,index)=><Visit key={g.key} group={g} initialOpen={current===0&&index===0} hasOpenOrder={typeof openOrder==='function'} onOpenOrder={openOrder} money={money}/>):<p className="vehicleHistoryEmpty">Brak zapisanych wizyt.</p>}</div>
   <Pager page={current} total={groups.length} size={VISIT_PAGE} onChange={setVisitPage} label="Wizyty"/>
  </section>
  <section className="panel" aria-label="Dokumenty"><div className="panelhead"><h2>Dokumenty ({documents.length})</h2></div><HistoryList items={documents} label="Dokumenty" empty="Brak zdjęć i dokumentów." render={row=><article key={row.id}><div><small>#{row.order_id} · {row.category||'DOKUMENT'}</small><b>{row.name}</b><span>{row.order_title}</span></div><button type="button" onClick={()=>openDocument(row.id)}>Otwórz</button></article>}/></section>
  <section className="panel" aria-label="Akceptacje"><div className="panelhead"><h2>Akceptacje ({approvals.length})</h2></div><HistoryList items={approvals} label="Akceptacje" empty="Brak zapisanych decyzji klienta." render={row=><article key={row.id}><div><small>#{row.order_id} · {dayLabel(row.decided_at||row.created_at)}</small><b>{row.scope||row.order_title}</b><span>{money(row.amount)} · {approvalStatusLabel(row)}</span></div>{row.local_pdf_path?<button type="button" onClick={()=>openApproval(row.id)}>PDF</button>:openOrder&&<button type="button" onClick={()=>openOrder(row.order_id)}>Zlecenie →</button>}</article>}/></section>
 </div>
}
