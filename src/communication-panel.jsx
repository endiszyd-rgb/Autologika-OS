import React,{useEffect,useMemo,useRef,useState} from 'react'
import {confirmAction} from './confirmation-dialog.jsx'
import {formatPhone} from './format.mjs'
import {CHANNELS,CHANNEL_LABELS,REPLY_PRESETS,cleanApiError,contactTimeIso,emptyContactDraft,fillTemplate,formatContactTime,hasPhone,pendingRepliesLabel,replyPreset,replyState,saveThenReload,sortContacts,validateContactDraft} from './communication-model.mjs'
import './communication-panel.css'

// Zakładka „Kontakt” w Centrum zlecenia – Windows i PWA (api.communications, api.templates, api.system)
export function CommunicationPanel({api,order,rows,reload,Panel,Empty,money=value=>String(value??'')}){
 const[d,setD]=useState(()=>emptyContactDraft(order)),[templates,setTemplates]=useState([]),[templatesError,setTemplatesError]=useState(''),[templateId,setTemplateId]=useState('')
 const[busy,setBusy]=useState(false),[busyId,setBusyId]=useState(null),[tried,setTried]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('')
 const lock=useRef(false),resolving=useRef(new Set())
 const phoneOk=hasPhone(order?.phone)
 const check=validateContactDraft(d)
 const sorted=useMemo(()=>sortContacts(rows),[rows])
 const pending=sorted.filter(row=>replyState(row).pending).length
 useEffect(()=>{
  let alive=true
  Promise.resolve().then(()=>api.templates.list()).then(list=>{if(alive)setTemplates(Array.isArray(list)?list:[])}).catch(reason=>{if(alive)setTemplatesError(`Nie wczytano szablonów: ${cleanApiError(reason)}`)})
  return()=>{alive=false}
 },[api])
 const edit=patch=>{setD(value=>({...value,...patch}));setMessage('')}
 const chooseTemplate=async id=>{
  const template=templates.find(x=>String(x.id)===id)
  if(!template)return
  const body=fillTemplate(template.body,order,money)
  const apply=()=>{setTemplateId(String(template.id));edit({message:body,channel:'SMS'})}
  if(d.message.trim()&&d.message.trim()!==body.trim()){
   const ok=await confirmAction({title:'Zastąpić wpisaną treść?',message:`Szablon „${template.name}” zastąpi tekst, który już wpisano.`,confirmLabel:'Zastąp treść',tone:'primary'})
   if(!ok)return
  }
  apply()
 }
 const persist=async()=>{
  const outcome=await saveThenReload(()=>api.communications.add(order.id,check.data),reload)
  setD(value=>({...emptyContactDraft(order),direction:value.direction,channel:value.channel,contact_name:value.contact_name}))
  setTemplateId('');setTried(false)
  setMessage(`Zapisano kontakt${check.data.needs_reply?' – czekamy na odpowiedź':''}`)
  if(outcome.refreshError)setError(`Kontakt zapisany, ale nie odświeżono listy: ${outcome.refreshError}. Przełącz zakładkę, aby wczytać ponownie.`)
 }
 const save=async event=>{
  event?.preventDefault?.()
  if(lock.current)return
  setTried(true);setError('');setMessage('')
  if(!check.ok)return
  lock.current=true;setBusy(true)
  try{
   if(check.warnings.length)await confirmAction({title:'Zapisać kontakt mimo uwag?',message:check.data.message.slice(0,140),details:check.warnings,confirmLabel:'Zapisz mimo to',tone:'primary',onConfirm:persist})
   else await persist()
  }catch(reason){setError(`Nie zapisano kontaktu: ${cleanApiError(reason)}`)}
  finally{lock.current=false;setBusy(false)}
 }
 const resolve=async row=>{
  if(resolving.current.has(row.id))return
  resolving.current.add(row.id);setBusyId(row.id);setError('');setMessage('')
  try{const outcome=await saveThenReload(()=>api.communications.resolve(row.id),reload);if(outcome.refreshError)setError(`Odpowiedź oznaczona, ale nie odświeżono listy: ${outcome.refreshError}`)}
  catch(reason){setError(`Nie oznaczono odpowiedzi: ${cleanApiError(reason)}`)}
  finally{resolving.current.delete(row.id);setBusyId(null)}
 }
 const external=async(action,label)=>{
  setError('');setMessage('')
  try{const result=await action();if(result===false)setError(`Nie można otworzyć: ${label} – sprawdź numer telefonu klienta.`)}
  catch(reason){setError(`Nie można otworzyć: ${label} – ${cleanApiError(reason)}`)}
 }
 const copy=async()=>{
  setError('')
  try{await api.system.copyText(d.message);setMessage('Skopiowano treść do schowka')}
  catch(reason){setError(`Nie skopiowano: ${cleanApiError(reason)}`)}
 }
 const keySave=event=>{if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)){event.preventDefault();save()}}
 const noPhone='Brak telefonu klienta – uzupełnij go w kartotece klienta'
 const hasText=Boolean(d.message.trim())
 return <Panel title="Kontakt z klientem" action={<span className={`muted commPendingCount${pending?' pending':''}`}>{pending?pendingRepliesLabel(pending):'brak oczekujących odpowiedzi'}</span>}>
  <div className="contactTop">
   <button type="button" className="phoneBig" disabled={!phoneOk} title={phoneOk?'Zadzwoń do klienta':noPhone} onClick={()=>external(()=>api.system.openPhone(order.phone),'telefon')}>☎ {phoneOk?formatPhone(order.phone):'brak telefonu'}</button>
   <select aria-label="Gotowy szablon wiadomości" value={templateId} onChange={e=>chooseTemplate(e.target.value)}><option value="">{templatesError?'— szablony niedostępne —':'— wybierz gotowy szablon —'}</option>{templates.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>
  </div>
  {templatesError&&<p className="muted commTemplatesError">{templatesError}</p>}
  <form className="commCompose" onSubmit={save} noValidate>
   <select aria-label="Kierunek" value={d.direction} onChange={e=>edit({direction:e.target.value})}><option value="OUT">→ wychodząca</option><option value="IN">← przychodząca</option></select>
   <select aria-label="Kanał" value={d.channel} onChange={e=>edit({channel:e.target.value})}>{CHANNELS.map(channel=><option key={channel} value={channel}>{CHANNEL_LABELS[channel]}</option>)}</select>
   <input aria-label="Osoba" placeholder="Osoba" maxLength={120} value={d.contact_name} onChange={e=>edit({contact_name:e.target.value})}/>
   <textarea aria-label="Treść kontaktu" placeholder="Co ustalono / wysłano / odebrano…  (Ctrl+Enter = zapisz)" maxLength={2000} value={d.message} aria-invalid={tried&&!hasText} onKeyDown={keySave} onChange={e=>edit({message:e.target.value})}/>
   <label className="replyCheck"><input type="checkbox" checked={d.needs_reply} onChange={e=>edit({needs_reply:e.target.checked})}/> oczekujemy odpowiedzi klienta</label>
   {d.needs_reply&&<div className="commReplyDue">
    <label>Przypomnij, jeśli brak odpowiedzi<input type="datetime-local" value={d.reply_due_at} onChange={e=>edit({reply_due_at:e.target.value})}/></label>
    <div className="commReplyPresets" role="group" aria-label="Szybki termin odpowiedzi">{REPLY_PRESETS.map(([kind,label])=><button type="button" key={kind} onClick={()=>edit({reply_due_at:replyPreset(kind)})}>{label}</button>)}{d.reply_due_at&&<button type="button" onClick={()=>edit({reply_due_at:''})}>bez terminu</button>}</div>
   </div>}
   {tried&&check.errors.length>0&&<ul className="warnbox commIssues" role="alert">{check.errors.map(text=><li key={text}>{text}</li>)}</ul>}
   {check.ok&&check.warnings.length>0&&<ul className="commWarnings">{check.warnings.map(text=><li key={text}>{text}</li>)}</ul>}
   <div className="commButtons">
    <button type="button" disabled={!hasText} title={hasText?'Kopiuj treść do schowka':'Najpierw wpisz treść'} onClick={copy}>Kopiuj</button>
    <button type="button" disabled={!phoneOk||!hasText} title={!phoneOk?noPhone:hasText?'Otwórz aplikację SMS z tą treścią':'Najpierw wpisz treść'} onClick={()=>external(()=>api.system.openSms(order.phone,d.message),'SMS')}>Otwórz SMS</button>
    <button className="primary" type="submit" disabled={busy}>{busy?'Zapisywanie…':'Zapisz kontakt'}</button>
   </div>
  </form>
  {message&&<div className="statusTag commStatus" role="status">✓ {message}</div>}
  {error&&<div className="warnbox" role="alert">{error}</div>}
  <div className="commList">{sorted.length?sorted.map(x=>{
   const state=replyState(x),when=formatContactTime(x.created_at),direction=x.direction==='IN'?'in':'out'
   return <div className={'comm '+direction} key={x.id}>
    <div><b>{direction==='out'?'→':'←'} {CHANNEL_LABELS[x.channel]||x.channel}</b><span>{when?<time dateTime={contactTimeIso(x.created_at)}>{when}</time>:'—'} · {x.contact_name||order.customer||'klient'}</span></div>
    <p>{x.message}</p>
    {state.pending?<><small className={state.overdue?'overdue':''}>{state.label}</small><button type="button" disabled={busyId===x.id} onClick={()=>resolve(x)}>{busyId===x.id?'Zapisywanie…':'✓ odpowiedź otrzymana'}</button></>:state.label?<em>{state.label}</em>:null}
   </div>
  }):<Empty text="Brak zapisanej komunikacji."/>}</div>
 </Panel>
}
