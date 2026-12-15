import React,{useEffect,useRef,useState} from 'react'
import {DVI_STATUS_LABELS,DVI_DECISION_LABELS,emptyDviForm,dviFormBlockers,dviPayload,dviErrorText,dviEditWarning,dviDecisionPrompt,dviSaveMessage,mediaCountLabel} from './dvi-panel-model.mjs'

// Zlecenie › DVI. Wczytywane leniwie z src/main.jsx (DviPanel).
export function DviPanel({order,inspections,locked,reload,api,Panel,Empty,money,confirmAction}){
 const initial=inspections.find(row=>row.status!=='COMPLETED')||inspections[0]
 const[inspectionId,setInspectionId]=useState(initial?.id||null)
 const[form,setForm]=useState(emptyDviForm)
 const[editing,setEditing]=useState(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState(null)
 const lock=useRef(false)
 useEffect(()=>{const active=inspections.find(row=>row.status!=='COMPLETED')||inspections[0];if(active&&!inspections.some(row=>row.id===Number(inspectionId)))setInspectionId(active.id)},[inspections,inspectionId])
 const current=inspections.find(row=>row.id===Number(inspectionId))||inspections.find(row=>row.status!=='COMPLETED')||inspections[0]
 const editedItem=editing?(current?.items||[]).find(item=>Number(item.id)===Number(editing)):null
 const blockers=dviFormBlockers(form),touched=Boolean(form.area||form.description||form.amount)
 const reset=()=>{setEditing(null);setForm(emptyDviForm())}
 // Jedna operacja naraz (useRef – podwójny klik w tej samej klatce nie zapisze dwa razy).
 // Błąd odświeżenia po udanej operacji jest zgłaszany osobno, żeby nie wyglądał jak nieudany zapis.
 const run=async(action,success)=>{
  if(lock.current)return false
  lock.current=true;setBusy(true);setNotice(null)
  let result
  try{result=await action()}catch(error){setNotice({tone:'error',text:dviErrorText(error)});lock.current=false;setBusy(false);return false}
  const done=typeof success==='function'?success(result):success
  try{await reload();if(done)setNotice(done)}
  catch(error){setNotice({tone:'warn',text:`${done?.text?done.text+' ':''}Nie udało się odświeżyć listy: ${dviErrorText(error)}`})}
  finally{lock.current=false;setBusy(false)}
  return true
 }
 const ensureInspection=async()=>{const active=inspections.find(row=>row.status!=='COMPLETED');if(active){setInspectionId(active.id);return active.id}const result=await api.dvi.create(order.id,'Użytkownik');setInspectionId(result.id);return result.id}
 const persist=()=>run(async()=>{
  if(blockers.length)throw new Error(blockers[0])
  const payload=dviPayload(form),remindNext=!editing&&form.remindNext,wasEditing=Boolean(editing)
  if(wasEditing){await api.dvi.updateItem(editing,payload);reset();return dviSaveMessage({editing:true})}
  const id=await ensureInspection()
  await api.dvi.addItem(id,{...payload,author:'Użytkownik'})
  // Obserwacja jest już zapisana – formularz czyścimy zawsze, żeby ponowny klik nie dodał duplikatu.
  reset()
  let reminderError=''
  if(remindNext){try{await api.vehicleFindings.create(order.vehicle_id,order.id,{category:'ZALECENIE',title:'DVI: '+payload.area,details:payload.description,severity:payload.status==='REPAIR'?'HIGH':'MEDIUM',status:'OPEN'})}catch(error){reminderError=dviErrorText(error)}}
  return dviSaveMessage({editing:false,remindNext,reminderError})
 },result=>result)
 const save=()=>{
  if(lock.current||locked)return
  const warning=dviEditWarning(editedItem,form)
  if(warning){confirmAction({title:'Zapisać zmiany pozycji z decyzją klienta?',message:`${editedItem.area} — ${editedItem.description}`,details:[warning],confirmLabel:'Zapisz i poproś o decyzję',tone:'primary'}).then(ok=>{if(ok)persist()});return}
  persist()
 }
 const edit=item=>{setNotice(null);setEditing(item.id);setForm({area:item.area||'',description:item.description||'',status:item.status||'OBSERVATION',amount:Number(item.proposed_amount)?String(item.proposed_amount).replace('.',','):'',remindNext:false})}
 const remove=item=>confirmAction({title:'Usunąć obserwację DVI?',message:item.area+' — '+item.description,details:['Usunięcie jest nieodwracalne.','Nie można usuwać obserwacji powiązanych z naprawą.'],confirmLabel:'Usuń obserwację',onConfirm:()=>run(async()=>{await api.dvi.removeItem(item.id);if(Number(editing)===Number(item.id))reset()},{tone:'ok',text:'Usunięto obserwację.'})})
 const addMedia=item=>run(()=>api.dvi.pickMedia(order.id,item.id),files=>Array.isArray(files)&&files.length?{tone:'ok',text:`Dodano ${mediaCountLabel(files.length)} do „${item.area}”.`}:null)
 const decide=(item,decision)=>{if(lock.current)return;confirmAction(dviDecisionPrompt(item,decision)).then(ok=>{if(ok)run(()=>api.dvi.decide(item.id,decision,'Klient'),{tone:'ok',text:decision==='APPROVED'?'Zapisano akceptację klienta.':'Zapisano odmowę klienta.'})})}
 const toRepair=item=>run(()=>api.dvi.convertToRepair(item.id,{rate:Number(item.proposed_amount)||0}),{tone:'ok',text:`Utworzono naprawę z pozycji „${item.area}”.`})
 const createLink=()=>run(async()=>{const active=inspections.find(row=>row.status!=='COMPLETED');if(!active)throw new Error('Brak aktywnej inspekcji DVI.');const result=await api.dvi.createToken(active.id,72);await api.system.copyText(result.token)},{tone:'ok',text:'Token DVI skopiowany do schowka.'})
 const onKeyDown=event=>{if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)){event.preventDefault();if(!blockers.length&&!busy)save()}else if(event.key==='Escape'&&editing){event.preventDefault();reset()}}
 const disabledSave=locked||busy||blockers.length>0
 return <Panel title="Cyfrowa inspekcja pojazdu (DVI)" action={<button disabled={locked||busy} onClick={createLink}>Utwórz token 72 h</button>}>
  <p className="muted">Zapisuj wykryte usterki i zalecenia. Zaznacz przypomnienie, aby temat wrócił podczas następnego przyjęcia tego auta.</p>
  {current&&<div className="workspaceStrip"><span>Inspekcja #{current.id}</span><b>{current.status==='COMPLETED'?'Zakończona':current.status==='AWAITING_DECISION'?'Czeka na klienta':'Robocza'}</b></div>}
  {notice&&<div className={notice.tone==='ok'?'okbox':'warnbox'} role={notice.tone==='ok'?'status':'alert'}>{notice.text}</div>}
  <div className="dviComposer orderDviComposer" onKeyDown={onKeyDown}>
   <label>Obszar<input value={form.area} disabled={locked} onChange={e=>setForm({...form,area:e.target.value})} placeholder="np. Hamulce przód"/></label>
   <label>Status<select value={form.status} disabled={locked} onChange={e=>setForm({...form,status:e.target.value})}><option value="OBSERVATION">Obserwacja</option><option value="REPAIR">Do naprawy</option><option value="OK">Naprawione / OK</option></select></label>
   <label>Proponowana kwota (zł)<input inputMode="decimal" value={form.amount} disabled={locked} onChange={e=>setForm({...form,amount:e.target.value})} placeholder="np. 120,50"/></label>
   <label className="wide">Opis<textarea value={form.description} disabled={locked} onChange={e=>setForm({...form,description:e.target.value})}/></label>
   {!editing&&<label className="wide orderDviReminder"><input type="checkbox" checked={form.remindNext} disabled={locked} onChange={e=>setForm({...form,remindNext:e.target.checked})}/><span>Przypomnij przy następnym przyjęciu tego auta</span></label>}
   {editedItem&&dviEditWarning(editedItem,form)&&<p className="wide muted" role="note">{dviEditWarning(editedItem,form)}</p>}
   {touched&&blockers.length>0&&!locked&&<p className="wide muted" role="note">{blockers.join(' ')}</p>}
   <div className="wide orderDviButtons">{editing&&<button type="button" onClick={reset} disabled={busy}>Anuluj</button>}<button type="button" className="primary" disabled={disabledSave} title={blockers.length?blockers.join(' '):'Ctrl+Enter'} onClick={save}>{busy?'Zapisywanie…':editing?'Zapisz zmiany':'Dodaj obserwację'}</button></div>
  </div>
  <div className="dviList">{(current?.items||[]).map(item=><article key={item.id} className={String(item.status).toLowerCase()}><span>{DVI_STATUS_LABELS[item.status]||item.status}</span><div><small>{item.area}</small><b>{item.description}</b><em>{mediaCountLabel(item.media_count)} · {money(item.proposed_amount)}</em></div><strong>{item.status==='REPAIR'?DVI_DECISION_LABELS[item.decision]||DVI_DECISION_LABELS.PENDING:'Zapisane'}</strong><div className="orderDviItemActions"><button disabled={locked||busy||Boolean(item.repair_operation_id)} onClick={()=>edit(item)}>Edytuj</button><button className="danger" disabled={locked||busy||Boolean(item.repair_operation_id)} onClick={()=>remove(item)}>Usuń</button><button disabled={locked||busy} onClick={()=>addMedia(item)}>+ Media</button>{item.status==='REPAIR'&&item.decision==='APPROVED'&&!item.repair_operation_id&&<button disabled={locked||busy} onClick={()=>toRepair(item)}>Utwórz naprawę</button>}{item.repair_operation_id&&<span className="repairLinkState">Naprawa #{item.repair_operation_id}</span>}{item.status==='REPAIR'&&item.decision==='PENDING'&&<><button disabled={locked||busy} onClick={()=>decide(item,'APPROVED')}>Akceptuj</button><button disabled={locked||busy} onClick={()=>decide(item,'DECLINED')}>Odrzuć</button></>}</div></article>)}{!current?.items?.length&&<Empty text="Brak pozycji DVI dla tego zlecenia."/>}</div>
 </Panel>
}
