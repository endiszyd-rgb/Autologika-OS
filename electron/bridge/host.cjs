// Połączenie z JARVIS-em: włączenie, parowanie, szyfrowany serwer i odłączenie. Domyślnie wyłączone, bez otwartego portu.
// Stan leży w osobnym pliku, nie w bazie: nie trafia do chmury ani do kopii bazy, a porównanie obu zdradza odtworzoną kopię.
const fs=require('node:fs'),path=require('node:path'),https=require('node:https'),crypto=require('node:crypto')
const {createBridge}=require('./server.cjs'),{createIntake}=require('./intake.cjs'),{BridgeError}=require('./reads.cjs')
const {createLedger}=require('../../shared/jarvis-bridge/operation-ledger.cjs'),{createCertificate,fingerprint}=require('./certificate.cjs')

const FILE='jarvis-bridge.json',MARK='jarvis_bridge_mark',PORT=8788,CODE_MS=10*60*1000,PREFIX='JARVIS1-'
const SCOPES=['customers:read','vehicles:read','calendar:read','intake:commit','operations:read']
const sha=value=>crypto.createHash('sha256').update(value).digest('hex'),token=prefix=>prefix+crypto.randomBytes(12).toString('hex')
const HASH=/^[0-9a-f]{64}$/,KID=/^[A-Za-z0-9_-]{1,128}$/,PUBLIC=/^[A-Za-z0-9_-]{43}$/
// Ten sam krótki odcisk widać w obu programach. Obejmuje oba klucze urządzenia.
const checkOf=request=>sha(request.owner_public_key+'.'+request.key_sha256).slice(0,12).toUpperCase().match(/.{4}/g).join(' ')

/**
 * dir: folder danych programu. seal/unseal: szyfrowanie klucza systemem (safeStorage); bez niego nie da się włączyć.
 * getPolicy(): kwoty dla nowych zleceń. getMinutes(): domyślna długość wizyty. addresses(): adresy tego komputera.
 */
function createHost({dir,getDb,getPolicy,getMinutes,isCloudConfigured,seal,unseal,addresses,port=PORT,bind='0.0.0.0',now=Date.now,onChange=()=>{},onIntake=()=>{},onError=()=>{}}){
 const file=path.join(dir,FILE)
 let state=null,server=null,ledger=null,pairing=null,timer=null,problem='',lastSeen=null,queue=Promise.resolve()

 function load(){
  if(state)return state
  let saved=null
  try{saved=JSON.parse(fs.readFileSync(file,'utf8'))}catch(error){if(error.code!=='ENOENT')onError({name:'BridgeState',code:String(error.code||error.name)})}
  state=saved?.version===1?saved:{version:1,enabled:false,recovery:false,provider_id:token('provider_'),workshop_id:token('workshop_'),owner_id:token('owner_'),generation:token('gen_'),marks:[],committed:0,tls:null,device:null}
  return state
 }
 // Najpierw plik, potem pamięć: nieudany zapis nie może zostawić programu z innym stanem niż na dysku.
 function save(change){
  const next={...load(),...change},temporary=file+'.tmp'
  fs.writeFileSync(temporary,JSON.stringify(next,null,1),{encoding:'utf8',mode:0o600});fs.renameSync(temporary,file)
  state=next
 }

 // ---------------------------------------------------------------- rozpoznanie odtworzonej bazy
 const mark=()=>getDb().prepare('SELECT value FROM sync_meta WHERE key=?').get(MARK)?.value||''
 const committed=()=>Number(getDb().prepare("SELECT COUNT(*) c FROM bridge_operations WHERE state='COMMITTED'").get().c)
 function renewMark(){
  const next=token('mark_')
  save({marks:[mark(),next]}) // przerwanie między zapisami nie może wyglądać jak podmieniona baza
  getDb().prepare('INSERT INTO sync_meta(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(MARK,next)
  save({marks:[next],committed:committed()})
 }
 function checkDatabase(){
  const {marks,recovery}=load()
  if(recovery)return
  if(marks.length&&(!marks.includes(mark())||committed()<state.committed))save({recovery:true})
  else renewMark()
 }

 // ---------------------------------------------------------------- serwer
 const intake=()=>createIntake({db:getDb(),ledger,getPolicy,getKeys:keys,isCloudConfigured,channels:state.device?.voice?['panel','voice']:['panel'],onError})
 function keys(){
  const {device,owner_id,workshop_id,provider_id}=state
  return new Map(device?[[device.kid,{publicKey:device.owner_public_key,ownerId:owner_id,workshopId:workshop_id,providerId:provider_id,principalId:device.principal_id}]]:[])
 }
 // Liczba zapisanych przyjęć trafia też do pliku: po odtworzeniu starszej kopii będzie ich w bazie mniej.
 function countingIntake(){
  const inner=intake()
  return {...inner,commit(...args){
   const receipt=inner.commit(...args)
   try{if(!receipt.replayed){save({committed:committed()});onIntake(receipt)}}catch(error){onError({name:String(error.name),code:String(error.code||'')})}
   return receipt
  }}
 }
 const paired=()=>({state:'PAIRED',principal_id:state.device.principal_id,owner_id:state.owner_id,workshop_id:state.workshop_id,provider_id:state.provider_id,scopes:SCOPES,channels:state.device.voice?['panel','voice']:['panel']})
 async function listen(){
  if(server)return
  ledger=createLedger(getDb());checkDatabase()
  if(!load().tls){const {cert,key}=createCertificate();save({tls:{cert,key:seal(key)}})}
  const handle=createBridge({getDb,getIntake:countingIntake,onError,now,pair:answerPairing,pairingOf:paired,
   getState:()=>({enabled:state.enabled,recovery:state.recovery,provider_id:state.provider_id,workshop_id:state.workshop_id,generation:state.generation,default_diagnostic_minutes:getMinutes()}),
   getDevices:()=>state.device?[{principal_id:state.device.principal_id,owner_id:state.owner_id,key_sha256:state.device.key_sha256,scopes:SCOPES,revoked:false}]:[],
   onSeen:()=>{lastSeen=now()}})
  const next=https.createServer({cert:state.tls.cert,key:unseal(state.tls.key),minVersion:'TLSv1.2',headersTimeout:10000,requestTimeout:15000},(req,res)=>{
   handle(req,res).then(done=>{if(!done){res.writeHead(404);res.end()}}).catch(()=>res.destroy())
  })
  next.maxConnections=50;next.on('tlsClientError',()=>{})
  await new Promise((resolve,reject)=>{next.once('error',reject);next.listen(port,bind,()=>{next.off('error',reject);resolve()})})
  next.on('error',error=>onError({name:'BridgeServer',code:String(error.code||'')}))
  server=next
 }
 async function close(){
  const old=server;server=null
  if(old)await new Promise(done=>{old.close(done);old.closeAllConnections()})
 }
 // Włączanie i wyłączanie po kolei, także przy szybkim klikaniu.
 function inTurn(action){const run=queue.then(action);queue=run.catch(()=>{});return run.finally(onChange)}
 async function turnOn(){
  problem=''
  try{await listen()}
  catch(error){
   await close()
   problem=error.code==='EADDRINUSE'?`Port ${port} jest zajęty przez inny program.`:'Nie udało się uruchomić połączenia z JARVIS-em.'
   onError({name:String(error.name),code:String(error.code||'')});throw new Error(problem)
  }
 }

 // ---------------------------------------------------------------- parowanie
 function dropPairing(){clearTimeout(timer);timer=pairing=null}
 const live=()=>pairing&&now()<pairing.expires?pairing:null
 function expireLater(){
  clearTimeout(timer)
  timer=setTimeout(()=>inTurn(async()=>{if(live())return;dropPairing();if(!state.device){save({enabled:false});await close()}}).catch(()=>{}),Math.max(0,pairing.expires-now())+50);timer.unref?.()
 }
 function answerPairing(body){
  const current=live(),given=Buffer.from(sha(String(body.code)),'hex')
  if(!current||!crypto.timingSafeEqual(given,Buffer.from(sha(current.code),'hex')))throw new BridgeError('UNAUTHENTICATED','Kod połączenia jest nieprawidłowy albo wygasł.')
  if(!KID.test(body.kid)||!PUBLIC.test(body.owner_public_key)||Buffer.from(body.owner_public_key,'base64url').toString('base64url')!==body.owner_public_key||!HASH.test(body.key_sha256))throw new BridgeError('INVALID_INPUT','Nieprawidłowe klucze urządzenia.')
  const label=body.device_label.normalize('NFC').replace(/[\p{C}\s]+/gu,' ').trim()||'JARVIS',request={kid:body.kid,owner_public_key:body.owner_public_key,key_sha256:body.key_sha256,label}
  if(!current.request){current.request=request;onChange()}
  else if(['kid','owner_public_key','key_sha256'].some(name=>current.request[name]!==request[name]))throw new BridgeError('IDENTITY_CONFLICT','Z tego kodu korzysta już inne urządzenie.')
  if(current.decision==='rejected')throw new BridgeError('FORBIDDEN','Właściciel odrzucił to urządzenie.')
  return current.decision==='approved'?{data:paired()}:{status:202,data:{state:'WAITING'}}
 }

 const requireRequest=()=>{const current=live();if(!current?.request||current.decision)throw new Error('To zgłoszenie jest już nieaktualne. Połącz JARVIS-a jeszcze raz.');return current}
 return {
  start:()=>inTurn(async()=>{if(load().enabled&&state.device)await turnOn()}),
  stop:()=>inTurn(async()=>{dropPairing();await close()}),
  pair:()=>inTurn(async()=>{
   if(load().device)throw new Error('JARVIS jest już połączony. Najpierw go odłącz.')
   const {enabled}=state
   save({enabled:true})
   try{await turnOn()}catch(error){save({enabled});throw error}
   dropPairing()
   const code=crypto.randomBytes(16).toString('base64url'),at=addresses()
   const urls=[...new Set([...at,'127.0.0.1'])].slice(0,6).map(host=>`https://${host}:${server.address().port}`)
   pairing={code,expires:now()+CODE_MS,request:null,decision:null,text:PREFIX+Buffer.from(JSON.stringify({a:urls,f:fingerprint(state.tls.cert),c:code})).toString('base64url')}
   expireLater()
  }),
  approve:({voice=false,check}={})=>inTurn(async()=>{
   const current=requireRequest()
   if(check!==checkOf(current.request))throw new Error('Zgłoszenie zmieniło się. Sprawdź odcisk jeszcze raz.')
   save({device:{...current.request,principal_id:token('jarvis_'),voice:voice===true,paired_at:new Date(now()).toISOString()}})
   current.decision='approved';current.expires=now()+CODE_MS;expireLater() // JARVIS musi zdążyć odebrać odpowiedź
  }),
  reject:()=>inTurn(async()=>{requireRequest().decision='rejected'}),
  cancel:()=>inTurn(async()=>{dropPairing();if(!load().device){save({enabled:false});await close()}}),
  setVoice:voice=>inTurn(async()=>{if(!load().device)throw new Error('JARVIS nie jest połączony.');save({device:{...state.device,voice:voice===true}})}),
  disconnect:()=>inTurn(async()=>{dropPairing();load();save({device:null,enabled:false});lastSeen=null;problem='';await close()}),
  // Właściciel sprawdził dane po odtworzeniu kopii. Nowa generacja unieważnia wszystko, co JARVIS zaczął wcześniej.
  recovered:()=>inTurn(async()=>{if(!load().recovery)return;ledger??=createLedger(getDb());save({recovery:false,generation:token('gen_')});renewMark()}),
  status(){
   const {enabled,recovery,device}=load(),current=live()
   return {
    state:device?'PAIRED':current?'PAIRING':'OFF',running:!!server,recovery,problem,
    device:device?{label:device.label,check:checkOf(device),voice:device.voice,paired_at:device.paired_at,last_seen:lastSeen?new Date(lastSeen).toISOString():null}:null,
    pairing:!device&&current?{text:current.text,expires_at:new Date(current.expires).toISOString(),rejected:current.decision==='rejected',request:current.request&&!current.decision?{label:current.request.label,check:checkOf(current.request)}:null}:null,
    enabled
   }
  }
 }
}

// Te same kwoty, z którymi otwiera się formularz „Nowe zlecenie”. Zmiana stawki zmienia revision i unieważnia otwarte podglądy.
function bridgePolicy(catalog){
 const amounts={diagnosis_limit:350,labor_rate:Number(catalog?.__repair_pricing_v1?.hourlyRate)||0,diagnosis_fee:0}
 return {...amounts,revision:'policy_'+sha(JSON.stringify(amounts)).slice(0,16)}
}

module.exports={createHost,bridgePolicy,PORT,PREFIX}
