import React,{useEffect,useRef,useState} from 'react'
import {collectSpeechResults,joinVoiceText,speechErrorMessage} from './voice-entry.mjs'

function recognitionClass(){return globalThis?.SpeechRecognition||globalThis?.webkitSpeechRecognition||null}

export function VoiceTextarea({value,onChange,className='',placeholder='',rows,ariaLabel,disabled=false}){
 const recognition=useRef(null),base=useRef(''),[listening,setListening]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const supported=!!recognitionClass()
 useEffect(()=>()=>{const instance=recognition.current;recognition.current=null;try{instance?.abort()}catch{}},[])
 const stop=()=>{try{recognition.current?.stop()}catch{}setListening(false)}
 const start=()=>{
  const Recognition=recognitionClass()
  if(!Recognition){setError('Dyktowanie nie jest dostępne na tym komputerze.');return}
  setError('');setNotice('');base.current=String(value||'')
  const instance=new Recognition();recognition.current=instance
  instance.lang='pl-PL';instance.continuous=true;instance.interimResults=true;instance.maxAlternatives=1
  instance.onstart=()=>setListening(true)
  // wyniki z przerwanej sesji (ręczna edycja, odmontowanie) nie mogą już nadpisać pola
  instance.onend=()=>{if(recognition.current!==instance)return;setListening(false);recognition.current=null}
  instance.onerror=event=>{if(recognition.current!==instance)return;setError(speechErrorMessage(event.error));setListening(false)}
  instance.onresult=event=>{if(recognition.current!==instance)return;const result=collectSpeechResults(event.results);onChange(joinVoiceText(base.current,result.transcript))}
  try{instance.start()}catch(error){recognition.current=null;setError(error?.message||'Nie udało się uruchomić mikrofonu.')}
 }
 // Pisanie z klawiatury w trakcie dyktowania kończy sesję — inaczej następny wynik rozpoznawania nadpisałby ręczną poprawkę
 const typed=text=>{
  const instance=recognition.current
  if(instance){recognition.current=null;try{instance.abort()}catch{}setListening(false);setNotice('Dyktowanie zatrzymane — piszesz ręcznie. Kliknij DYKTUJ, aby kontynuować.')}
  onChange(text)
 }
 return <div className={'voiceField '+(listening?'isListening ':'')+className}>
  <textarea value={value||''} disabled={disabled} onChange={onChange instanceof Function?e=>typed(e.target.value):undefined} placeholder={placeholder} rows={rows} aria-label={ariaLabel}/>
  <button type="button" className="voiceButton" disabled={disabled||!supported} onClick={listening?stop:start} title={disabled?'Pole jest tylko do odczytu':supported?(listening?'Zakończ dyktowanie':'Dyktuj po polsku'):'Rozpoznawanie mowy niedostępne'} aria-label={listening?'Zatrzymaj dyktowanie':'Rozpocznij dyktowanie'} aria-pressed={listening}>
   <span>🎙</span><b>{listening?'SŁUCHAM':'DYKTUJ'}</b>
  </button>
  {listening&&<small className="voiceStatus"><i/>Mów naturalnie. Powiedz „kropka”, „przecinek” lub „nowa linia”.</small>}
  {!listening&&notice&&!error&&<small className="voiceStatus" role="status">{notice}</small>}
  {error&&<small className="voiceError" role="alert">{error}</small>}
 </div>
}
