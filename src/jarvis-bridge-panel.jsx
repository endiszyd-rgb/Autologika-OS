import React,{useEffect,useState} from 'react'

const time=value=>new Date(value).toLocaleString('pl-PL',{dateStyle:'short',timeStyle:'short'})

export function JarvisBridgeSettings({api,Panel}){
 const[link,setLink]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[copied,setCopied]=useState(false),[voice,setVoice]=useState(false),[leaving,setLeaving]=useState(false)
 useEffect(()=>{let active=true;const read=()=>api.jarvisBridge.status().then(value=>{if(active)setLink(value)}).catch(e=>{if(active)setError(e.message||String(e))});read();const off=api.jarvisBridge.onChange(read),timer=setInterval(read,5000);return()=>{active=false;off();clearInterval(timer)}},[api])
 const act=async(action,after)=>{setBusy(true);setError('');try{setLink(await action());after?.()}catch(e){setError(String(e?.message||e).replace(/^Error invoking remote method '[^']+': (Error: )?/,''));try{setLink(await api.jarvisBridge.status())}catch{}}finally{setBusy(false)}}
 const connect=()=>act(()=>api.jarvisBridge.pair(),()=>{setCopied(false);setVoice(false)})
 const copy=async()=>{await api.system.copyText(link.pairing.text);setCopied(true)}
 if(!link)return <Panel title="Połączenie z JARVIS-em"><p className="muted">{error||'Ładowanie…'}</p></Panel>
 const{device,pairing}=link,request=pairing?.request
 return <Panel title="Połączenie z JARVIS-em">
  <div className={'serverState '+(device&&link.running?'on':'off')}><div><i/><span>{device?(link.running?'POŁĄCZONY':'NIE DZIAŁA'):pairing?'ŁĄCZENIE':'WYŁĄCZONE'}</span></div><b>{device?`${device.label} · połączony ${time(device.paired_at)}${device.last_seen?` · ostatnio ${time(device.last_seen)}`:''}`:'JARVIS może przyjąć auto głosem, a zlecenie zapisze się tutaj dopiero po Twoim potwierdzeniu.'}</b></div>
  {(error||link.problem)&&<div className="warnbox" role="alert">{error||link.problem}</div>}
  {link.recovery&&<div className="warnbox" role="alert"><b>Baza wygląda na odtworzoną z kopii</b><span>JARVIS nic nie zapisze, dopóki nie sprawdzisz, czy zlecenia są na miejscu.</span><button type="button" disabled={busy} onClick={()=>act(()=>api.jarvisBridge.recovered())}>Dane sprawdzone, wznów połączenie</button></div>}
  {!device&&!pairing&&<div className="actionrow"><button type="button" className="primary" disabled={busy} onClick={connect}>Połącz JARVIS-a</button></div>}
  {!device&&pairing&&!request&&!pairing.rejected&&<><div className="notice"><b>Wklej ten kod w JARVIS-ie</b><span>JARVIS → Ustawienia → AutoLogika → Połączenie do przyjmowania aut. Kod działa do {time(pairing.expires_at)}. Gdy Windows zapyta o dostęp do sieci, wybierz sieć prywatną.</span></div>
   <div className="actionrow"><button type="button" className="primary" onClick={copy}>{copied?'✓ Skopiowano':'Kopiuj kod'}</button><button type="button" disabled={busy} onClick={()=>act(()=>api.jarvisBridge.cancel())}>Anuluj</button><span className="statusTag">Czekam na JARVIS-a…</span></div></>}
  {!device&&pairing?.rejected&&<><div className="notice"><b>Zgłoszenie odrzucone</b><span>To urządzenie nie dostało dostępu.</span></div><div className="actionrow"><button type="button" className="primary" disabled={busy} onClick={connect}>Połącz jeszcze raz</button><button type="button" disabled={busy} onClick={()=>act(()=>api.jarvisBridge.cancel())}>Zamknij</button></div></>}
  {!device&&request&&<><div className="notice"><b>Połączyć urządzenie „{request.label}”?</b><span>W JARVIS-ie musi być widoczny ten sam odcisk: <code>{request.check}</code>. Jeśli jest inny, odrzuć.</span></div>
   <label><input type="checkbox" checked={voice} onChange={e=>setVoice(e.target.checked)}/> Zapisuj też po samym „tak” powiedzianym do JARVIS-a. Bez tego każde przyjęcie potwierdzasz przyciskiem w jego panelu.</label>
   <div className="actionrow"><button type="button" className="primary" disabled={busy} onClick={()=>act(()=>api.jarvisBridge.approve({voice,check:request.check}))}>Odcisk się zgadza, połącz</button><button type="button" className="danger" disabled={busy} onClick={()=>act(()=>api.jarvisBridge.reject())}>Odrzuć</button></div></>}
  {device&&<><label><input type="checkbox" checked={device.voice} disabled={busy} onChange={e=>act(()=>api.jarvisBridge.setVoice(e.target.checked))}/> Zapisuj też po samym „tak” powiedzianym do JARVIS-a</label>
   <p className="muted">Odcisk urządzenia: <code>{device.check}</code></p>
   <div className="actionrow">{leaving?<><span>JARVIS od razu straci dostęp.</span><button type="button" className="danger" disabled={busy} onClick={()=>act(()=>api.jarvisBridge.disconnect(),()=>setLeaving(false))}>Tak, odłącz</button><button type="button" onClick={()=>setLeaving(false)}>Zostaw</button></>:<button type="button" className="danger" onClick={()=>setLeaving(true)}>Odłącz JARVIS-a</button>}</div></>}
 </Panel>
}
