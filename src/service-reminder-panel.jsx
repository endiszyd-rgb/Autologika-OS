import React,{useMemo,useRef,useState} from 'react'
import {confirmAction} from './confirmation-dialog.jsx'
import {DATE_PRESETS,MILEAGE_PRESETS,URGENCY_LABELS,addMonthsKey,cleanApiError,emptyReminderDraft,formatKm,parseMileage,reminderDueText,remindersCountLabel,sortReminders,validateReminderDraft} from './service-reminder-model.mjs'
import './service-reminder-panel.css'

// Zakładka „Przypomnienia” w zleceniu – Windows i PWA (api.serviceReminders)
export function ServiceReminderPanel({api,order,rows,reload,Panel,Empty}){
 const currentMileage=Number(order?.mileage)||0
 const[d,setD]=useState(()=>emptyReminderDraft(currentMileage)),[busy,setBusy]=useState(false),[busyId,setBusyId]=useState(null),[error,setError]=useState(''),[message,setMessage]=useState(''),[tried,setTried]=useState(false)
 const lock=useRef(false)
 const check=validateReminderDraft(d,{currentMileage})
 const sorted=useMemo(()=>sortReminders(rows,{currentMileage}),[rows,currentMileage])
 const open=sorted.filter(row=>row.status!=='DONE')
 const edit=patch=>{setD(value=>({...value,...patch}));setMessage('')}
 const persist=async()=>{
  await api.serviceReminders.add(order.vehicle_id,order.id,check.data)
  setD(emptyReminderDraft(currentMileage));setTried(false)
  setMessage(`Dodano: ${check.data.title} · ${reminderDueText(check.data)}`)
  await reload()
 }
 const submit=async event=>{
  event.preventDefault()
  if(lock.current)return
  setTried(true);setError('');setMessage('')
  if(!check.ok)return
  lock.current=true;setBusy(true)
  try{
   if(check.warnings.length)await confirmAction({title:'Dodać przypomnienie mimo uwag?',message:check.data.title,details:check.warnings,confirmLabel:'Dodaj mimo to',tone:'primary',onConfirm:persist})
   else await persist()
  }catch(reason){setError(`Nie udało się dodać przypomnienia: ${cleanApiError(reason)}`)}
  finally{lock.current=false;setBusy(false)}
 }
 const finish=async row=>{
  if(busyId)return
  setBusyId(row.id);setError('');setMessage('')
  try{await api.serviceReminders.close(row.id);await reload()}
  catch(reason){setError(`Nie udało się oznaczyć jako wykonane: ${cleanApiError(reason)}`)}
  finally{setBusyId(null)}
 }
 const mileageValue=parseMileage(d.due_mileage)
 return <Panel title="Przypomnienia serwisowe pojazdu" action={<span className="muted reminderCount">{open.length?`${remindersCountLabel(open.length)} otwarte`:'brak otwartych'}</span>}>
  <form className="reminderForm" onSubmit={submit} noValidate>
   <div className="formgrid">
    <label className="wide">Co przypomnieć<input value={d.title} maxLength={120} required aria-invalid={tried&&!d.title.trim()} onChange={e=>edit({title:e.target.value})}/></label>
    <label>Data<input type="date" value={d.due_date} onChange={e=>edit({due_date:e.target.value})}/></label>
    <label>Przebieg [km]<input inputMode="numeric" value={d.due_mileage} placeholder={currentMileage?`teraz ${formatKm(currentMileage)}`:'np. 150000'} aria-invalid={tried&&Number.isNaN(mileageValue)} onChange={e=>edit({due_mileage:e.target.value})}/></label>
    <label className="wide">Notatka<input value={d.note} maxLength={300} onChange={e=>edit({note:e.target.value})}/></label>
   </div>
   <div className="reminderPresets" role="group" aria-label="Szybki termin">
    <span>Za:</span>
    {DATE_PRESETS.map(([label,months])=>{const key=addMonthsKey(months);return <button type="button" key={label} className={d.due_date===key?'active':''} aria-pressed={d.due_date===key} onClick={()=>edit({due_date:key})}>{label}</button>})}
    {MILEAGE_PRESETS.map(step=>{const target=currentMileage+step,active=currentMileage>0&&mileageValue===target;return <button type="button" key={step} className={active?'active':''} aria-pressed={active} disabled={!currentMileage} title={currentMileage?`${formatKm(target)}`:'Brak przebiegu w zleceniu – wpisz przebieg ręcznie'} onClick={()=>edit({due_mileage:String(target)})}>+{step/1000} tys. km</button>})}
    {(d.due_date||d.due_mileage)&&<button type="button" className="reminderClear" onClick={()=>edit({due_date:'',due_mileage:''})}>Wyczyść termin</button>}
   </div>
   {tried&&check.errors.length>0&&<ul className="warnbox reminderIssues" role="alert">{check.errors.map(text=><li key={text}>{text}</li>)}</ul>}
   {check.ok&&check.warnings.length>0&&<ul className="reminderWarnings">{check.warnings.map(text=><li key={text}>{text}</li>)}</ul>}
   <div className="actionrow"><button className="primary" type="submit" disabled={busy}>{busy?'Dodawanie…':'+ Dodaj przypomnienie'}</button>{message&&<span className="statusTag" role="status">✓ {message}</span>}</div>
  </form>
  {error&&<div className="warnbox" role="alert">{error}</div>}
  <div className="reminderList">{sorted.length?sorted.map(x=><div className={`serviceReminder ${String(x.status||'').toLowerCase()} urgency-${x.urgency.toLowerCase()}`} key={x.id}>
   <div><b>{x.title}</b><span>{reminderDueText(x)} · <em className="reminderUrgency">{URGENCY_LABELS[x.urgency]}</em></span>{x.note&&<small>{x.note}</small>}</div>
   {x.status==='OPEN'&&<button type="button" disabled={Boolean(busyId)} onClick={()=>finish(x)}>{busyId===x.id?'Zapisywanie…':'✓ wykonane'}</button>}
  </div>):<Empty text="Brak zaplanowanych przypomnień."/>}</div>
 </Panel>
}
