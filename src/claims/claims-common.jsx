import React,{useEffect,useRef,useState} from 'react'
import M from '../../shared/claims/model.cjs'
import {Badge} from '../design-system/components.jsx'
import {moneyExact} from '../format.mjs'
import {parseDbTime} from '../db-time.mjs'
import {claimDay} from './claim-day.mjs'
import {notifyFeedback} from '../feedback.js'

export {M,moneyExact as cash}
export const cleanError=reason=>String(reason?.message||reason||'Nieznany błąd').replace(/^Error invoking remote method '[^']+': (Error: )?/,'')
// Sama data zostaje bez zmian; znacznik czasu z bazy (UTC) pokazujemy jako dzień warsztatu.
export const plDay=value=>claimDay(value,parseDbTime)
export const StatusTag=({status})=><Badge dot tone={M.STATUS_TONE[status]==='active'?'accent':M.STATUS_TONE[status]}>{M.STATUS_LABEL[status]||status}</Badge>

// Wspólny przebieg zapisu: blokada podwójnego kliknięcia, komunikat błędu, odświeżenie sprawy.
export function useAction(done){
 const [busy,setBusy]=useState(''),lock=useRef(false),alive=useRef(true)
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
 const run=async(name,work,message='')=>{
  if(lock.current)return undefined
  lock.current=true;setBusy(name)
  try{const result=await work();if(message)notifyFeedback(message);await done?.();return result===undefined?true:result}
  catch(error){notifyFeedback('Nie udało się zapisać',cleanError(error),'error');await Promise.resolve(done?.()).catch(()=>{});return undefined}
  finally{lock.current=false;if(alive.current)setBusy('')}
 }
 return[busy,run]
}

// Pole zapisywane po wyjściu z niego (albo Enter). Bez osobnego trybu edycji i przycisku Zapisz.
export function Field({label,value:raw,onSave,type='text',options=null,multiline=false,suffix='',disabled=false,placeholder='',wide=false,inputMode}){
 const value=inputMode==='decimal'&&typeof raw==='number'?String(raw).replace('.',','):raw
 const [draft,setDraft]=useState(value??''),[error,setError]=useState(''),[saving,setSaving]=useState(false),focused=useRef(false),saved=useRef(value??'')
 useEffect(()=>{saved.current=value??'';if(!focused.current){setDraft(value??'');setError('')}},[value])
 const save=async next=>{
  if(String(next)===String(saved.current)){setError('');return}
  setSaving(true)
  try{await onSave(next);saved.current=next;setError('')}catch(reason){setError(cleanError(reason))}finally{setSaving(false)}
 }
 const common={value:draft,disabled,placeholder,'aria-invalid':error?true:undefined,onFocus:()=>{focused.current=true},onBlur:()=>{focused.current=false;if(!options)save(draft)},onChange:event=>{setDraft(event.target.value);if(options)save(event.target.value)}}
 return <label className={'clField'+(wide?' wide':'')+(error?' invalid':'')}><span>{label}{saving&&<i> zapisuję…</i>}</span>
  {options?<select {...common}>{options.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>
   :multiline?<textarea rows={4} {...common}/>
   :<div className="clInput"><input type={type} inputMode={inputMode} {...common} onKeyDown={event=>{if(event.key==='Enter')event.currentTarget.blur();if(event.key==='Escape'){setDraft(saved.current);setError('')}}}/>{suffix&&<em>{suffix}</em>}</div>}
  {error&&<small role="alert">{error}</small>}</label>
}

export function ClaimImage({api,file,size=480,className='',alt}){
 const [src,setSrc]=useState(undefined),ref=useRef(null)
 useEffect(()=>{
  let alive=true,observer
  setSrc(undefined)
  const load=()=>api.claims.fileUrl({id:file.id,size}).then(url=>alive&&setSrc(url||null)).catch(()=>alive&&setSrc(null))
  if(typeof IntersectionObserver==='function'&&ref.current){observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){observer.disconnect();load()}},{rootMargin:'300px'});observer.observe(ref.current)}else load()
  return()=>{alive=false;observer?.disconnect()}
 },[api,file.id,size])
 return <span ref={ref} className={'clImage '+className}>{src?<img src={src} alt={alt||file.name} onError={()=>setSrc(null)}/>:<i>{src===null?'Brak podglądu':'Wczytuję…'}</i>}</span>
}

// Wejście plikowe działa tak samo na PC, Androidzie i iOS. capture otwiera od razu aparat.
export function FileButton({children,onFiles,accept='image/*',capture=false,multiple=false,className='ui-btn',disabled=false}){
 const input=useRef(null)
 return <><button type="button" className={className} disabled={disabled} onClick={()=>input.current?.click()}>{children}</button><input ref={input} type="file" hidden accept={accept} multiple={multiple} {...(capture?{capture:'environment'}:{})} onChange={event=>{const files=[...event.target.files];event.target.value='';if(files.length)onFiles(files)}}/></>
}
export const fileBytes=async file=>new Uint8Array(await file.arrayBuffer())
// Zapisuje kolejno i podaje, które pliki się nie udały: jeden zły plik nie przerywa serii zdjęć.
export async function uploadFiles(api,files,data,onProgress=()=>{}){
 const failed=[],saved=[]
 for(const [index,file] of files.entries()){onProgress(index+1,files.length);try{saved.push(await api.claims.addFile({...data,name:file.name||'zdjęcie.jpg',bytes:await fileBytes(file)}))}catch(error){failed.push(`${file.name}: ${cleanError(error)}`)}}
 if(failed.length&&!saved.length)throw new Error(failed.join('; '))
 if(failed.length)notifyFeedback(`Zapisano ${saved.length} z ${files.length} plików`,failed.join('; '),'warning')
 return saved
}
export const Empty=({children,action})=><div className="clEmpty"><p>{children}</p>{action}</div>
