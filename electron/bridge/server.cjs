// AutoLogika Bridge v1: odczyty (GPT-102) i przyjęcie auta (GPT-104). Kontrakt: docs/jarvis-bridge/contract-v1.openapi.json.
// Tylko obsługa żądań; port otwiera host.cjs, dopiero po włączeniu przez właściciela. Domyślnie odmowa.
const crypto=require('node:crypto')
const {strictJson}=require('./strict-json.cjs')
const {BridgeError,searchCustomers,searchVehicles,calendarResources,checkSlot}=require('./reads.cjs')

const BASE='/bridge/v1',MAX_BODY=16*1024,MAX_PLAN=64*1024,BODY_TIMEOUT_MS=5000,MINUTE=60*1000,ID=/^[A-Za-z0-9_-]{1,128}$/,KEY=/^[A-Za-z0-9_-]{32,256}$/
const SCOPES=['customers:read','vehicles:read','calendar:read'],INTAKE_SCOPES=[...SCOPES,'intake:commit']
const STATUS={INVALID_INPUT:400,UNAUTHENTICATED:401,FORBIDDEN:403,NOT_FOUND:404,OPERATION_UNKNOWN:404,IDENTITY_CONFLICT:409,AMBIGUOUS_MATCH:409,DUPLICATE_RECENT:409,ACTIVE_ORDER_EXISTS:409,SLOT_CONFLICT:409,STALE_PREVIEW:409,IDEMPOTENCY_CONFLICT:409,GENERATION_CHANGED:409,CONFIRMATION_REQUIRED:422,CONFIRMATION_INVALID:422,INTERNAL_ERROR:500,RATE_LIMITED:429,BRIDGE_DISABLED:503,RECOVERY_REQUIRED:503,UNAVAILABLE:503}

const short=(limit,min=1)=>value=>typeof value==='string'&&value.length>=min&&value.length<=limit
const choice=(...options)=>value=>options.includes(value)
const reference=value=>typeof value==='string'&&ID.test(value)
const search=(fields,min,max)=>({required:{field:choice(...fields),query:short(max,min)}})
const ROUTES={
 'POST /customers/search':{scopes:['customers:read'],body:search(['name','phone'],2,160),run:searchCustomers},
 'POST /vehicles/search':{scopes:['vehicles:read'],body:search(['plate','vin','customer_ref'],1,128),run:searchVehicles},
 'GET /calendar/resources':{scopes:['calendar:read'],run:calendarResources},
 'POST /calendar/check':{scopes:['calendar:read'],body:{required:{start_at:short(40),end_at:short(40),bay_ref:reference},optional:{resource_refs:value=>Array.isArray(value)&&value.length<=8&&value.every(reference)&&new Set(value).size===value.length}},run:checkSlot}
}
// Treść sprawdza intake.cjs. Istnieją tylko wtedy, gdy podano getIntake().
const INTAKE_ROUTES={
 'POST /intake/preview':{scopes:INTAKE_SCOPES,limit:MAX_PLAN,write:(intake,ctx,{body})=>({data:intake.preview(ctx,body)})},
 'POST /intake/commit':{scopes:INTAKE_SCOPES,limit:MAX_BODY,write(intake,ctx,{body,proof}){
  try{const data=intake.commit(ctx,body,proof);return {status:data.replayed?200:201,data}}
  catch(error){if(error?.code==='OPERATION_UNKNOWN')error.status=409;throw error} // kontrakt nie przewiduje tu 404
 }},
 'GET /operations/':{scopes:['operations:read'],write:(intake,ctx,{id})=>({data:intake.status(ctx,id)})}
}
const PAIR_BODY={required:{contract_version:choice('1.0-draft'),code:short(64,16),kid:short(128),owner_public_key:short(64),key_sha256:short(64),device_label:short(60)}}
function assertBody(value,{required,optional={}}){
 if(!value||typeof value!=='object'||Array.isArray(value))throw new BridgeError('INVALID_INPUT','Treść żądania ma być obiektem JSON.')
 for(const name of Object.keys(value))if(!Object.hasOwn(required,name)&&!Object.hasOwn(optional,name))throw new BridgeError('INVALID_INPUT','Nieznane pole w żądaniu.')
 for(const [name,valid] of Object.entries(required))if(!Object.hasOwn(value,name)||!valid(value[name]))throw new BridgeError('INVALID_INPUT',`Brak lub nieprawidłowe pole: ${name}.`)
 for(const [name,valid] of Object.entries(optional))if(Object.hasOwn(value,name)&&!valid(value[name]))throw new BridgeError('INVALID_INPUT',`Nieprawidłowe pole: ${name}.`)
}

function limiter(limit,now){
 const seen=new Map()
 return {
  full(key){const recent=(seen.get(key)||[]).filter(at=>now()-at<MINUTE);if(recent.length)seen.set(key,recent);else seen.delete(key);return recent.length>=limit},
  add(key){if(seen.size>=1000&&!seen.has(key))seen.delete(seen.keys().next().value);seen.set(key,[...(seen.get(key)||[]),now()])}
 }
}

const keyVerifier=key=>crypto.createHash('sha256').update(key).digest('hex')
const loopback=address=>/^(?:127\.\d+\.\d+\.\d+|::1|::ffff:127\.\d+\.\d+\.\d+)$/.test(String(address||''))

/**
 * getDb(): połączenie SQLite z gotowym schematem.
 * getState(): {enabled, recovery, provider_id, workshop_id, generation, default_diagnostic_minutes}; bez enabled===true odmowa.
 * getDevices(): [{principal_id, owner_id, key_sha256, scopes, revoked}]; sam klucz nie jest nigdzie zapisany.
 * getIntake(): createIntake() na bieżącym połączeniu z bazą. Bez niego Bridge tylko czyta.
 * pair(body), pairingOf(): parowanie z host.cjs (docs/jarvis-bridge/pairing.md). Bez nich tych tras nie ma.
 */
function createBridge({getDb,getState,getDevices,getIntake,pair,pairingOf,onError=()=>{},onSeen=()=>{},now=Date.now,requestsPerMinute=120,failuresPerMinute=10}){
 const requests=limiter(requestsPerMinute,now),failures=limiter(failuresPerMinute,now)

 const unknownKey=()=>new BridgeError('UNAUTHENTICATED','Nieznany albo odwołany klucz urządzenia.')
 // Aktualny stan urządzenia jako kopia: {principal_id, owner_id, scopes}. Bez właściciela urządzenie tylko czyta. Wpis w getDevices() może się w każdej chwili zmienić.
 function findDevice(req){
  const key=/^Bearer (\S+)$/.exec(String(req.headers.authorization||''))?.[1]||'',given=Buffer.from(keyVerifier(key),'hex')
  let device=null
  for(const item of getDevices()||[]){
   const stored=Buffer.from(/^[0-9a-f]{64}$/.test(String(item?.key_sha256))?item.key_sha256:'','hex')
   if(stored.length===given.length&&crypto.timingSafeEqual(stored,given)&&item.revoked===false)device=item
  }
  if(!KEY.test(key)||!device||!ID.test(String(device.principal_id||'')))return null
  const granted=scope=>Array.isArray(device.scopes)&&device.scopes.includes(scope),owner_id=typeof device.owner_id==='string'&&ID.test(device.owner_id)?device.owner_id:null
  return {principal_id:device.principal_id,owner_id,scopes:[...SCOPES.filter(granted),...(getIntake&&owner_id?[...(INTAKE_SCOPES.every(granted)?['intake:commit']:[]),...(granted('operations:read')?['operations:read']:[])]:[])]}
 }
 const assertScopes=(device,scopes)=>{if(!scopes.every(scope=>device.scopes.includes(scope)))throw new BridgeError('FORBIDDEN','To urządzenie nie ma uprawnienia do tej operacji.')}
 function authenticate(req){
  const address=String(req.socket.remoteAddress||'')
  if(failures.full(address))throw new BridgeError('RATE_LIMITED','Za dużo nieudanych prób. Odczekaj minutę.',{retryable:true})
  const device=findDevice(req)
  if(!device){failures.add(address);throw unknownKey()}
  if(requests.full(device.principal_id))throw new BridgeError('RATE_LIMITED','Za dużo zapytań. Odczekaj chwilę.',{retryable:true})
  requests.add(device.principal_id)
  return device
 }
 function currentState(){
  const state=getState()
  if(state?.enabled!==true)throw new BridgeError('BRIDGE_DISABLED','Połączenie z JARVIS-em jest wyłączone.')
  if(state.recovery!==false)throw new BridgeError('RECOVERY_REQUIRED','Baza wymaga uzgodnienia danych po odtworzeniu.')
  if(![state.provider_id,state.workshop_id,state.generation].every(value=>typeof value==='string'&&ID.test(value))||!Number.isInteger(state.default_diagnostic_minutes)||state.default_diagnostic_minutes<1||state.default_diagnostic_minutes>480)throw new BridgeError('UNAVAILABLE','Połączenie nie jest jeszcze skonfigurowane.')
  return state
 }
 // SQLite sam odmawia zapisu na czas odczytu. Całość jest synchroniczna, więc nic innego nie trafi w to okno.
 function readOnly(action){
  const db=getDb();db.exec('PRAGMA query_only=ON')
  try{return action(db)}finally{db.exec('PRAGMA query_only=OFF')}
 }
 async function answer(req){
  if(!req.socket.encrypted&&!loopback(req.socket.remoteAddress))throw new BridgeError('FORBIDDEN','Połączenie spoza tego komputera wymaga szyfrowania.')
  if(req.headers.origin!==undefined)throw new BridgeError('FORBIDDEN','Bridge nie obsługuje stron w przeglądarce.')
  currentState()
  const route=`${req.method} ${req.url.slice(BASE.length)}`
  if(pair&&route==='POST /pair'){
   const address=String(req.socket.remoteAddress||'')
   if(failures.full(address))throw new BridgeError('RATE_LIMITED','Za dużo nieudanych prób. Odczekaj minutę.',{retryable:true})
   const body=await readBody(req,MAX_BODY);assertBody(body,PAIR_BODY);currentState()
   try{return pair(body)}catch(error){if(error?.code==='UNAUTHENTICATED')failures.add(address);throw error}
  }
  const device=authenticate(req);onSeen()
  if(pairingOf&&route==='GET /pairing')return {data:pairingOf()}
  if(route==='GET /capabilities'){
   const state=currentState()
   return {data:{contract_version:'1.0-draft',provider_id:state.provider_id,workshop_id:state.workshop_id,generation:state.generation,mode:device.scopes.includes('intake:commit')?'LAB':'READ_ONLY',capabilities:device.scopes,timezone:'Europe/Warsaw',default_diagnostic_minutes:state.default_diagnostic_minutes}}
  }
  const id=/^GET \/operations\/([^/?]+)$/.exec(route)?.[1],name=id?'GET /operations/':route
  const known=Object.hasOwn(ROUTES,name)?ROUTES[name]:getIntake&&(id||name.startsWith('POST '))&&Object.hasOwn(INTAKE_ROUTES,name)?INTAKE_ROUTES[name]:null
  if(!known)throw new BridgeError('NOT_FOUND','Nie ma takiej operacji w tej wersji.')
  assertScopes(device,known.scopes)
  let body
  if(known.body){body=await readBody(req,MAX_BODY);assertBody(body,known.body)}
  else if(known.limit)body=await readBody(req,known.limit)
  // Po odebraniu treści od nowa, bo w tym czasie baza mogła zostać odtworzona, a klucz lub uprawnienie odebrane.
  const state=currentState(),current=findDevice(req)
  if(!current||current.principal_id!==device.principal_id||current.owner_id!==device.owner_id)throw unknownKey()
  assertScopes(current,known.scopes)
  if(req.headers['x-bridge-generation']===undefined)throw new BridgeError('INVALID_INPUT','Brak nagłówka X-Bridge-Generation.')
  if(req.headers['x-bridge-generation']!==state.generation)throw new BridgeError('GENERATION_CHANGED','Baza AutoLogiki została zmieniona. Połącz się ponownie.')
  // Stąd do końca wszystko jest synchroniczne: między tymi kontrolami a zapisem nic się nie zmieni.
  if(known.write)return known.write(getIntake(),{workshop_id:state.workshop_id,provider_id:state.provider_id,generation:state.generation,principal_id:current.principal_id,owner_id:current.owner_id},{body,id,proof:req.headers['x-bridge-confirmation']})
  return {data:readOnly(db=>known.run(db,body))}
 }
 return async function handle(req,res){
  if(req.url!==BASE&&!req.url.startsWith(BASE+'/'))return false
  let status=200,data
  try{({status=200,data}=await answer(req))}
  catch(error){
   const known=error instanceof BridgeError?error:new BridgeError('UNAVAILABLE','AutoLogika nie może teraz wykonać tej operacji.',{retryable:true}),request_id=crypto.randomUUID()
   if(known!==error)onError({request_id,name:String(error?.name||'Error'),code:String(error?.code||'')}) // bez treści: może zawierać dane klienta
   status=known.status||STATUS[known.code];data={code:known.code,message:known.message,request_id,retryable:known.retryable,...known.details}
  }
  if(res.destroyed)return true
  const payload=Buffer.from(JSON.stringify(data),'utf8')
  // Nieodebranej treści nie czytamy do końca: połączenie się zamyka.
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Content-Length':payload.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(status===429?{'Retry-After':'60'}:{}),...(req.complete?{}:{Connection:'close'})})
  res.end(payload)
  return true
 }
}

function readBody(req,limit){
 return new Promise((resolve,reject)=>{
  if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(String(req.headers['content-type']||'')))return reject(new BridgeError('INVALID_INPUT','Oczekiwany Content-Type: application/json.'))
  const chunks=[];let size=0
  const done=(finish,value)=>{clearTimeout(timer);req.off('data',onData).off('end',onEnd).off('error',onError).off('close',onError);finish(value)}
  const onData=chunk=>{size+=chunk.length;if(size>limit){req.pause();done(reject,new BridgeError('INVALID_INPUT','Za duże żądanie.'))}else chunks.push(chunk)}
  const onEnd=()=>{try{done(resolve,strictJson(Buffer.concat(chunks)))}catch{done(reject,new BridgeError('INVALID_INPUT','Nieprawidłowy JSON.'))}}
  const onError=()=>done(reject,new BridgeError('INVALID_INPUT','Przerwane żądanie.'))
  const timer=setTimeout(()=>{req.pause();done(reject,new BridgeError('INVALID_INPUT','Żądanie nie dotarło w czasie.'))},BODY_TIMEOUT_MS)
  req.on('data',onData).on('end',onEnd).on('error',onError).on('close',onError)
 })
}

module.exports={createBridge,keyVerifier,BASE,SCOPES}
