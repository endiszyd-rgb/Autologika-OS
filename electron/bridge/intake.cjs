// Przyjęcie auta przez Bridge v1 (GPT-104-2c): podgląd, zapis po dowodzie właściciela i stan operacji.
// Sama logika, bez HTTP; nic w programie jej jeszcze nie ładuje. Zapis idzie przez createOrderBundle i createAppointment.
const {isDeepStrictEqual}=require('node:util')
const {createOrderBundle,activeOrderForVehicle}=require('../order-creation.cjs')
const {createAppointment}=require('../appointments.cjs')
const {plateKey,normalizedPlate,normalizedVin}=require('../record-editing.cjs')
const {OwnerProofError}=require('../../shared/jarvis-bridge/owner-proof.cjs')
const {BridgeError,customerCandidate,vehicleCandidate,activeResources,resourceRef,checkSlot,instant,ref,cloudIdOf,phones,text,cut}=require('./reads.cjs')

const PREVIEW_SECONDS=300,DUPLICATE_SECONDS=600,MAX_CANDIDATES=20
const REF=/^[A-Za-z0-9_-]{1,128}$/,UUID=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,HASH=/^[0-9a-f]{64}$/
const invalid=message=>new BridgeError('INVALID_INPUT',message)
const stale=()=>new BridgeError('STALE_PREVIEW','Dane w AutoLogice zmieniły się w międzyczasie. Sprawdź przyjęcie jeszcze raz.')
const iso=seconds=>new Date(seconds*1000).toISOString()

// ---------------------------------------------------------------- treść żądania
function fields(value,name,required,optional=[]){
 if(!value||typeof value!=='object'||Array.isArray(value))throw invalid(`Brak lub nieprawidłowe pole: ${name}.`)
 for(const key of Object.keys(value))if(!required.includes(key)&&!optional.includes(key))throw invalid(`Nieznane pole w: ${name}.`)
 for(const key of required)if(!Object.hasOwn(value,key))throw invalid(`Brak pola: ${key}.`)
 return key=>Object.hasOwn(value,key)
}
function clean(value,limit,name,lines=false){
 if(typeof value!=='string'||!value.isWellFormed())throw invalid(`Nieprawidłowe pole: ${name}.`)
 const result=lines?value.normalize('NFC').replace(/\r\n?/g,'\n').trim():text(value)
 if(!result||Array.from(result).length>limit||/[\u0000-\u0008\u000b-\u001f\u007f]/.test(result))throw invalid(`Nieprawidłowe pole: ${name}.`)
 return result
}
function existing(value,name){
 fields(value,name,['mode','ref','version'])
 if(typeof value.ref!=='string'||!REF.test(value.ref)||!Number.isSafeInteger(value.version)||value.version<1)throw invalid(`Nieprawidłowe oznaczenie: ${name}.`)
 return {mode:'existing',ref:value.ref,version:value.version}
}
function customerPlan(value){
 if(value?.mode==='existing')return existing(value,'customer')
 const has=fields(value,'customer',['mode','name'],['phone','email']),plan={mode:'new',name:clean(value.name,160,'name')}
 if(value.mode!=='new')throw invalid('Nieprawidłowe pole: mode.')
 if(has('phone')){plan.phone=clean(value.phone,40,'phone');if(!phones(plan.phone).some(number=>number.length>=6))throw invalid('Podaj prawidłowy numer telefonu.')}
 if(has('email')){plan.email=clean(value.email,254,'email').toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(plan.email))throw invalid('Podaj prawidłowy adres e-mail.')}
 return plan
}
function vehiclePlan(value){
 if(value?.mode==='existing')return existing(value,'vehicle')
 const has=fields(value,'vehicle',['mode','make'],['model','plate','vin']),plan={mode:'new',make:clean(value.make,80,'make')}
 if(value.mode!=='new')throw invalid('Nieprawidłowe pole: mode.')
 if(has('model'))plan.model=clean(value.model,80,'model')
 if(has('plate')){plan.plate=normalizedPlate(clean(value.plate,20,'plate'));if(!plateKey(plan.plate))throw invalid('Podaj prawidłowy numer rejestracyjny.')}
 if(has('vin')){plan.vin=normalizedVin(clean(value.vin,40,'vin'));if(!/^[A-HJ-NPR-Z0-9]{17}$/.test(plan.vin))throw invalid('VIN musi mieć 17 prawidłowych znaków.')}
 if(!plan.plate&&!plan.vin)throw invalid('Podaj numer rejestracyjny albo VIN.')
 return plan
}
function orderPlan(value){
 const has=fields(value,'order',['title','complaint','priority'],['intake_notes','mileage'])
 if(!['NORMALNY','PILNY'].includes(value.priority))throw invalid('Nieprawidłowe pole: priority.')
 const plan={title:clean(value.title,180,'title'),complaint:clean(value.complaint,2000,'complaint',true),priority:value.priority}
 if(has('intake_notes'))plan.intake_notes=clean(value.intake_notes,2000,'intake_notes',true)
 if(has('mileage')){if(!Number.isSafeInteger(value.mileage)||value.mileage<0||value.mileage>2000000)throw invalid('Nieprawidłowy przebieg.');plan.mileage=value.mileage||0}
 return plan
}
const WARSAW=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
// Chwila z polskim przesunięciem, np. 2027-01-05T08:00:00+01:00.
function warsaw(value){
 const at=new Date(value),local=WARSAW.format(at).replace(', ','T'),offset=(Date.parse(local+'Z')-at.getTime())/3600000
 return `${local}+0${offset}:00`
}
function slotPlan(value){
 const has=fields(value,'diagnostic_slot',['start_at','end_at','bay_ref'],['resource_refs']),refs=has('resource_refs')?value.resource_refs:[]
 if(![value.bay_ref].concat(refs).every(item=>typeof item==='string'&&REF.test(item))||!Array.isArray(refs)||refs.length>8||new Set(refs).size!==refs.length)throw invalid('Nieprawidłowe stanowisko lub zasób.')
 const [start,end]=[value.start_at,value.end_at].map(moment=>{
  const at=instant(typeof moment==='string'&&moment.length<=40?moment:'')
  if(!at.endsWith(':00.000Z'))throw invalid('Podaj godzinę z dokładnością do minuty.')
  return at
 })
 if(end<=start)throw invalid('Koniec musi być późniejszy niż początek.')
 return {start_at:warsaw(start),end_at:warsaw(end),bay_ref:value.bay_ref,...(refs.length?{resource_refs:[...refs]}:{})}
}
function normalize(input){
 fields(input,'plan',['customer','vehicle','order','diagnostic_slot'])
 return {customer:customerPlan(input.customer),vehicle:vehiclePlan(input.vehicle),order:orderPlan(input.order),diagnostic_slot:slotPlan(input.diagnostic_slot)}
}

// ---------------------------------------------------------------- zgodność z bazą, tylko odczyt
function record(db,table,kind,wanted){
 const row=db.prepare(`SELECT * FROM ${table} WHERE cloud_id=? AND deleted_at IS NULL`).get(cloudIdOf(kind,wanted.ref))
 if(!row||Number(row.version)!==wanted.version)throw stale()
 return row
}
function resolve(db,plan){
 let customer=null,vehicle=null
 if(plan.customer.mode==='existing')customer=record(db,'customers','customer',plan.customer)
 else{
  if(plan.vehicle.mode==='existing')throw new BridgeError('IDENTITY_CONFLICT','To auto ma już właściciela w kartotece. Wskaż zapisanego klienta.')
  const wanted=phones(plan.customer.phone),email=plan.customer.email
  const same=db.prepare('SELECT * FROM customers WHERE deleted_at IS NULL ORDER BY id').all().filter(row=>phones(row.phone).some(number=>wanted.includes(number))||email&&text(row.email).toLowerCase()===email)
  if(same.length)throw new BridgeError('AMBIGUOUS_MATCH','Klient z tym telefonem lub e-mailem jest już w kartotece. Wskaż właściwego.',{details:{customer_candidates:same.slice(0,MAX_CANDIDATES).map(customerCandidate)}})
 }
 if(plan.vehicle.mode==='existing'){
  vehicle=record(db,'vehicles','vehicle',plan.vehicle)
  if(Number(vehicle.customer_id)!==Number(customer.id))throw new BridgeError('IDENTITY_CONFLICT','To auto należy w kartotece do innego klienta.')
  const active=activeOrderForVehicle(db,vehicle.id)
  if(active)throw new BridgeError('ACTIVE_ORDER_EXISTS','To auto ma już otwarte zlecenie.',{details:{existing_order:orderReference(db.prepare('SELECT id,cloud_id,title FROM orders WHERE id=?').get(active.id))}})
 }else{
  const key=plateKey(plan.vehicle.plate),vin=plan.vehicle.vin
  const same=db.prepare('SELECT v.*,c.cloud_id owner_cloud_id FROM vehicles v LEFT JOIN customers c ON c.id=v.customer_id AND c.deleted_at IS NULL ORDER BY v.id').all().filter(row=>key&&plateKey(row.plate)===key||vin&&normalizedVin(row.vin)===vin)
  if(same.length)throw new BridgeError('IDENTITY_CONFLICT','Auto z tą rejestracją lub VIN-em jest już w kartotece.',{details:{vehicle_candidates:same.filter(row=>!row.deleted_at).slice(0,MAX_CANDIDATES).map(vehicleCandidate)}})
 }
 const slot=checkSlot(db,plan.diagnostic_slot)
 if(!slot.available)throw new BridgeError('SLOT_CONFLICT','Ten termin jest zajęty albo stanowisko wtedy nie pracuje.')
 const byRef=new Map(activeResources(db).filter(row=>row.cloud_id).map(row=>[resourceRef(row),row]))
 return {customer,vehicle,bay:byRef.get(plan.diagnostic_slot.bay_ref),others:(plan.diagnostic_slot.resource_refs||[]).map(name=>byRef.get(name))}
}
const orderReference=row=>({ref:ref('order',row.cloud_id),order_number:Number(row.id),label:cut(row.title,180)||'bez nazwy'})
const lowerMileage=(plan,vehicle)=>plan.order.mileage!==undefined&&plan.order.mileage<(Number(vehicle?.mileage)||0)

// Dokładnie to usłyszy i potwierdzi właściciel.
function describe(plan,{customer,vehicle,bay}){
 const car=vehicle||plan.vehicle,plate=cut(normalizedPlate(car.plate),20),vin=normalizedVin(car.vin)
 return {
  customer:customer?customerCandidate(customer).name:plan.customer.name,
  vehicle:cut(`${car.make||''} ${car.model||''}`,160)||'nieznana marka',
  ...(plate?{plate}:{}),...(vin?{vin_hint:vin.slice(-6)}:{}),
  complaint:plan.order.complaint,start_at:plan.diagnostic_slot.start_at,end_at:plan.diagnostic_slot.end_at,bay:cut(bay.name,100)||'bez nazwy',
  ...(lowerMileage(plan,vehicle)?{mileage_warning:`podany przebieg ${plan.order.mileage} km jest niższy niż zapisany ${Math.round(vehicle.mileage)} km`}:{})
 }
}
function summarize(d){
 const day=value=>`${value.slice(8,10)}.${value.slice(5,7)}.${value.slice(0,4)}`,hour=value=>value.slice(11,16)
 return `Klient: ${d.customer}. Auto: ${d.vehicle}${d.plate?`, ${d.plate}`:d.vin_hint?`, VIN …${d.vin_hint}`:''}. Usterka: ${d.complaint}. Termin: ${day(d.start_at)} ${hour(d.start_at)} do ${day(d.end_at)===day(d.start_at)?'':day(d.end_at)+' '}${hour(d.end_at)}, ${d.bay}.${d.mileage_warning?` Uwaga: ${d.mileage_warning}.`:''}`
}

/**
 * ledger: createLedger() na TYM SAMYM połączeniu co db.
 * getPolicy(): {revision, diagnosis_limit, labor_rate, diagnosis_fee}; kwoty ustala wyłącznie serwer.
 * getKeys(): Map kluczy z parowania. isCloudConfigured(): czy zapis trafi do wysyłki.
 * ctx pochodzi z uwierzytelnienia: {workshop_id, provider_id, generation, principal_id, owner_id}.
 * Uprawnienia, generację i blokadę po odtworzeniu bazy sprawdza wcześniej warstwa HTTP.
 */
function createIntake({db,ledger,getPolicy,getKeys,isCloudConfigured,channels=['panel'],now=()=>Math.floor(Date.now()/1000),onError=()=>{}}){
 function policy(){
  const value=getPolicy()
  if(!value||!REF.test(String(value.revision||''))||![value.diagnosis_limit,value.labor_rate,value.diagnosis_fee].every(amount=>typeof amount==='number'&&Number.isFinite(amount)&&amount>=0))throw new BridgeError('UNAVAILABLE','W AutoLogice nie ustawiono zasad przyjęcia przez JARVIS-a.')
  return value
 }
 function assertNotRepeated(ctx,plan){
  const receipt=ledger.recent(ctx,plan,DUPLICATE_SECONDS)
  const order=receipt&&db.prepare('SELECT id,cloud_id,title FROM orders WHERE cloud_id=? AND deleted_at IS NULL').get(cloudIdOf('order',receipt.order.ref))
  if(order)throw new BridgeError('DUPLICATE_RECENT','To przyjęcie zostało już przed chwilą zapisane.',{details:{existing_order:orderReference(order)}})
 }
 function apply(ctx,{plan,display,operation_id,plan_sha256,policy_revision,now:at}){
  const rules=policy()
  if(rules.revision!==policy_revision)throw stale()
  assertNotRepeated(ctx,plan)
  const found=resolve(db,plan)
  if(!isDeepStrictEqual(describe(plan,found),display))throw stale()
  const lower=lowerMileage(plan,found.vehicle),notes=[plan.order.intake_notes,lower?`Przebieg podany przy przyjęciu: ${plan.order.mileage} km.`:''].filter(Boolean).join('\n')
  const order={title:plan.order.title,complaint:plan.order.complaint,priority:plan.order.priority,intake_notes:notes,diagnosis_limit:rules.diagnosis_limit,labor_rate:rules.labor_rate,diagnosis_fee:rules.diagnosis_fee}
  const created=found.vehicle
   ?createOrderBundle(db,{mode:'existing',order:{...order,vehicle_id:found.vehicle.id}})
   :createOrderBundle(db,{mode:'new',owner_mode:found.customer?'existing':'new',customer:plan.customer,vehicle:{...plan.vehicle,customer_id:found.customer?.id,mileage:plan.order.mileage},order})
  if(found.vehicle&&plan.order.mileage>(Number(found.vehicle.mileage)||0))db.prepare('UPDATE vehicles SET mileage=? WHERE id=?').run(plan.order.mileage,found.vehicle.id)
  const visit=createAppointment(db,{order_id:created.order_id,title:plan.order.title,start_at:plan.diagnostic_slot.start_at,end_at:plan.diagnostic_slot.end_at,bay:found.bay.name,status:'PLAN',resource_ids:found.others.map(row=>row.id)})
  return receipt(ctx,{order_id:created.order_id,appointment_id:visit.id,found,operation_id,plan_sha256,at})
 }
 // Potwierdzenie wyłącznie z odczytanych rekordów. Każda niezgodność wycofuje całość.
 function receipt(ctx,{order_id,appointment_id,found,operation_id,plan_sha256,at}){
  const order=db.prepare('SELECT * FROM orders WHERE id=?').get(order_id),vehicle=db.prepare('SELECT * FROM vehicles WHERE id=?').get(order.vehicle_id)
  const customer=db.prepare('SELECT * FROM customers WHERE id=?').get(vehicle.customer_id),visit=db.prepare('SELECT * FROM appointments WHERE id=?').get(appointment_id)
  const reserved=db.prepare('SELECT resource_id FROM appointment_resources WHERE appointment_id=?').all(appointment_id).map(row=>Number(row.resource_id)).sort((a,b)=>a-b)
  const wanted=[...new Set([found.bay,...found.others].map(row=>Number(row.id)))].sort((a,b)=>a-b)
  if(!isDeepStrictEqual(reserved,wanted)||Number(visit.order_id)!==Number(order.id)||found.vehicle&&Number(found.vehicle.id)!==Number(vehicle.id)||found.customer&&Number(found.customer.id)!==Number(customer.id))throw new Error('Zapisane rekordy nie zgadzają się z planem.')
  const model=cut(vehicle.model,80),plate=cut(normalizedPlate(vehicle.plate),20)
  return {
   operation_id,plan_sha256,committed_at:iso(at),provider_id:ctx.provider_id,workshop_id:ctx.workshop_id,generation:ctx.generation,
   customer:{ref:ref('customer',customer.cloud_id),name:customerCandidate(customer).name},
   vehicle:{ref:ref('vehicle',vehicle.cloud_id),make:cut(vehicle.make,80)||'nieznana marka',...(model?{model}:{}),...(plate?{plate}:{})},
   order:{ref:ref('order',order.cloud_id),order_number:Number(order.id),title:order.title,complaint:order.complaint,status:order.status},
   appointment:{ref:ref('appointment',visit.cloud_id),start_at:warsaw(visit.start_at),end_at:warsaw(visit.end_at),bay_ref:resourceRef(found.bay),status:visit.status},
   cloud_sync:isCloudConfigured()===true?'PENDING':'NOT_CONFIGURED'
  }
 }
 const previewOf=(ctx,row)=>({operation_id:row.operation_id,plan_sha256:row.plan_sha256,expires_at:iso(row.expires_at),plan:row.plan,display:row.display,confirmation_level:'OWNER_EXPLICIT',summary:summarize(row.display),generation:ctx.generation,policy_revision:row.policy_revision})

 // Treść nieznanego błędu może zawierać dane klienta, więc na zewnątrz i do dziennika idzie tylko rodzaj.
 const LEDGER={NOT_FOUND:['OPERATION_UNKNOWN','AutoLogika nie zna tej operacji. To nie znaczy, że nic nie zapisano.'],PLAN_MISMATCH:['IDEMPOTENCY_CONFLICT','Ta operacja ma już inną treść.'],PROOF_REUSED:['CONFIRMATION_INVALID','To potwierdzenie zostało już użyte.']}
 function guarded(action,{proof,writes=false}={}){
  try{return action()}
  catch(error){
   if(error instanceof BridgeError)throw error
   if(error instanceof OwnerProofError)throw proof?new BridgeError('CONFIRMATION_INVALID','Potwierdzenie jest nieważne albo wygasło.'):new BridgeError('CONFIRMATION_REQUIRED','Brakuje potwierdzenia właściciela.')
   if(Object.hasOwn(LEDGER,String(error?.code)))throw new BridgeError(...LEDGER[error.code])
   onError({name:String(error?.name||'Error'),code:String(error?.code||'')})
   throw writes?new BridgeError('INTERNAL_ERROR','Wynik zapisu jest nieznany. Najpierw sprawdź stan operacji.'):new BridgeError('UNAVAILABLE','AutoLogika nie może teraz wykonać tej operacji.',{retryable:true})
  }
 }
 function operationId(value){if(typeof value!=='string'||!UUID.test(value))throw invalid('Nieprawidłowe oznaczenie operacji.');return value}

 return {
  preview:(ctx,input)=>guarded(()=>{
   const plan=normalize(input),rules=policy()
   if(Date.parse(plan.diagnostic_slot.end_at)<=now()*1000)throw invalid('Ten termin już minął.')
   assertNotRepeated(ctx,plan)
   let display
   db.exec('PRAGMA query_only=ON') // SQLite sam odmówi zapisu, gdyby sprawdzanie próbowało coś dopisać
   try{display=describe(plan,resolve(db,plan))}finally{db.exec('PRAGMA query_only=OFF')}
   return previewOf(ctx,ledger.preview(ctx,{plan,display},now()+PREVIEW_SECONDS,{policyRevision:rules.revision}))
  }),
  commit:(ctx,input,proof)=>guarded(()=>{
   fields(input,'commit',['operation_id','plan_sha256'])
   if(typeof input.plan_sha256!=='string'||!HASH.test(input.plan_sha256))throw invalid('Nieprawidłowy skrót planu.')
   const result=ledger.commit(ctx,operationId(input.operation_id),input.plan_sha256,proof,{keys:getKeys(),channels,apply:operation=>apply(ctx,operation)})
   if(result.state!=='COMMITTED')throw new BridgeError('STALE_PREVIEW','Czas na potwierdzenie minął i nic nie zapisano. Sprawdź przyjęcie jeszcze raz.')
   return {...result.receipt,replayed:result.replayed}
  },{proof,writes:true}),
  status:(ctx,id)=>guarded(()=>{
   const row=ledger.status(ctx,operationId(id))
   if(row.state==='COMMITTED')return {state:row.state,receipt:{...row.receipt,replayed:true}}
   return {state:row.state,operation_id:row.operation_id,...(row.state==='PREVIEWED'?{preview:previewOf(ctx,row)}:{})}
  })
 }
}

module.exports={createIntake,PREVIEW_SECONDS,DUPLICATE_SECONDS}
