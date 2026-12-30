import React,{useEffect,useState} from 'react'

const time=value=>new Date(value).toLocaleString('pl-PL',{dateStyle:'short',timeStyle:'short'})

// Ogólne style ustawień rozciągają pola i <code> na całą szerokość; tu mają stać w wierszu.
const row={display:'flex',alignItems:'center',gap:12,margin:'14px 0'},box={width:22,height:22,minHeight:0,flex:'none',margin:0},mark={fontFamily:'monospace',fontSize:18,letterSpacing:1,whiteSpace:'nowrap'}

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
  {!device&&pairing&&!request&&!pairing.rejected&&<><p><b>Skopiuj kod i wklej go w JARVIS-ie</b></p><p>JARVIS → Ustawienia → AutoLogika → Połączenie do przyjmowania aut. Kod działa do {time(pairing.expires_at)}. Gdy Windows zapyta o dostęp do sieci, zezwól tylko dla sieci prywatnej.</p>
   <div className="actionrow"><button type="button" className="primary" onClick={copy}>{copied?'✓ Skopiowano':'Kopiuj kod'}</button><button type="button" disabled={busy} onClick={()=>act(()=>api.jarvisBridge.cancel())}>Anuluj</button><span style={{alignSelf:'center'}}>Czekam na JARVIS-a…</span></div></>}
  {!device&&pairing?.rejected&&<><p><b>Zgłoszenie odrzucone.</b> To urządzenie nie dostało dostępu.</p><div className="actionrow"><button type="button" className="primary" disabled={busy} onClick={connect}>Połącz jeszcze raz</button><button type="button" disabled={busy} onClick={()=>act(()=>api.jarvisBridge.cancel())}>Zamknij</button></div></>}
  {!device&&request&&<><p><b>Połączyć urządzenie „{request.label}”?</b></p><p>W JARVIS-ie musi być widoczny ten sam odcisk. Jeśli jest inny, odrzuć.</p><p><b style={mark}>{request.check}</b></p>
   <label style={row}><input type="checkbox" style={box} checked={voice} onChange={e=>setVoice(e.target.checked)}/><span>Zapisuj też po samym „tak” powiedzianym do JARVIS-a. Bez tego każde przyjęcie potwierdzasz przyciskiem w jego panelu.</span></label>
   <div className="actionrow"><button type="button" className="primary" disabled={busy} onClick={()=>act(()=>api.jarvisBridge.approve({voice,check:request.check}))}>Odcisk się zgadza, połącz</button><button type="button" className="danger" disabled={busy} onClick={()=>act(()=>api.jarvisBridge.reject())}>Odrzuć</button></div></>}
  {device&&<><label style={row}><input type="checkbox" style={box} checked={device.voice} disabled={busy} onChange={e=>act(()=>api.jarvisBridge.setVoice(e.target.checked))}/><span>Zapisuj też po samym „tak” powiedzianym do JARVIS-a</span></label>
   <p className="muted">Odcisk urządzenia: <b style={{...mark,fontSize:14}}>{device.check}</b></p>
   <div className="actionrow">{leaving?<><span>JARVIS od razu straci dostęp.</span><button type="button" className="danger" disabled={busy} onClick={()=>act(()=>api.jarvisBridge.disconnect(),()=>setLeaving(false))}>Tak, odłącz</button><button type="button" onClick={()=>setLeaving(false)}>Zostaw</button></>:<>{!link.running&&<button type="button" className="primary" disabled={busy} onClick={()=>act(()=>api.jarvisBridge.retry())}>Spróbuj ponownie</button>}<button type="button" className="danger" onClick={()=>setLeaving(true)}>Odłącz JARVIS-a</button></>}</div></>}
 </Panel>
}
