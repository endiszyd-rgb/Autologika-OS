// Przyjęcie auta przez prawdziwe HTTP: podgląd, zapis i stan operacji, na pełnym schemacie i danych syntetycznych.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http')
const {generateKeyPairSync,sign,randomUUID}=require('node:crypto')
const {profile,violations,spec}=require('./bridge-fixture.cjs')
const {getDb}=require('../electron/db.cjs'),{createBridge,keyVerifier}=require('../electron/bridge/server.cjs')
const {createIntake}=require('../electron/bridge/intake.cjs'),{createLedger}=require('../shared/jarvis-bridge/operation-ledger.cjs')
const {createCustomer,createVehicle}=require('../electron/record-editing.cjs'),{createResource}=require('../electron/appointments.cjs')

const KEY='k'.repeat(43),OTHER='o'.repeat(43),READER='c'.repeat(43),ALL=['customers:read','vehicles:read','calendar:read','intake:commit','operations:read']
const {publicKey,privateKey}=generateKeyPairSync('ed25519'),pinned=publicKey.export({format:'jwk'}).x
const COUNTED=['customers','vehicles','orders','order_notes','appointments','sync_queue','bridge_consumed_proofs']
let db,server,port,state,devices,time,errors,intake,n=0

test.before(async()=>{
 db=getDb();db.exec('PRAGMA foreign_keys=ON')
 server=http.createServer((req,res)=>server.bridge(req,res))
 await new Promise(ready=>server.listen(0,'127.0.0.1',ready));port=server.address().port
})
test.after(async()=>{await new Promise(done=>{server.close(done);server.closeAllConnections()});db.close();fs.rmSync(profile,{recursive:true,force:true})})
test.beforeEach(()=>{
 time=Date.parse('2027-01-04T09:00:00Z')/1000;errors=[]
 state={enabled:true,recovery:false,provider_id:'p',workshop_id:'w',generation:'g',default_diagnostic_minutes:60}
 devices=[{principal_id:'jarvis',owner_id:'o',key_sha256:keyVerifier(KEY),scopes:ALL,revoked:false},{principal_id:'inny',owner_id:'o',key_sha256:keyVerifier(OTHER),scopes:ALL,revoked:false},{principal_id:'czytelnik',owner_id:'o',key_sha256:keyVerifier(READER),scopes:['customers:read','operations:read'],revoked:false}]
 const keys=new Map([['k',{publicKey:pinned,ownerId:'o',workshopId:'w',providerId:'p',principalId:'jarvis'}]])
 intake=createIntake({db,ledger:createLedger(db,{clock:()=>time}),getPolicy:()=>({revision:'policy_1',diagnosis_limit:350,labor_rate:200,diagnosis_fee:0}),getKeys:()=>keys,isCloudConfigured:()=>true,now:()=>time,onError:item=>errors.push(item)})
 server.bridge=build()
})
const build=(change={})=>createBridge({getDb:()=>db,getState:()=>state,getDevices:()=>devices,getIntake:()=>intake,onError:item=>errors.push(item),now:()=>time*1000,...change})
const counts=()=>Object.fromEntries(COUNTED.map(name=>[name,db.prepare(`SELECT COUNT(*) c FROM ${name}`).get().c]))
async function call(method,route,body,{key=KEY,headers={},during,lose=false}={}){
 const payload=body===undefined?undefined:Buffer.from(JSON.stringify(body))
 const response=await new Promise((resolve,reject)=>{
  const req=http.request({port,host:'127.0.0.1',method,path:'/bridge/v1'+route,agent:false,headers:{authorization:'Bearer '+key,'x-bridge-generation':'g',...(payload?{'content-type':'application/json','content-length':payload.length}:{}),...headers}},res=>{if(lose){res.destroy();return resolve(null)}const parts=[];res.on('data',x=>parts.push(x)).on('end',()=>resolve({status:res.statusCode,data:JSON.parse(Buffer.concat(parts))}))})
  req.on('error',reject)
  if(during){req.write(payload.subarray(0,5));setTimeout(()=>{during();req.end(payload.subarray(5))},50)}else req.end(payload)
 })
 if(!response)return null
 const operation=spec.paths[route.replace(/^\/operations\/.*/,'/operations/{operation_id}')]?.[method.toLowerCase()],schema=operation?.responses[response.status]?.content['application/json'].schema
 assert.ok(schema,`${route} nie przewiduje ${response.status}: ${JSON.stringify(response.data)}`)
 assert.deepEqual(violations(schema,response.data),[])
 return response
}
const refused=async(status,code,...args)=>{const r=await call(...args);assert.deepEqual([r.status,r.data.code],[status,code]);return r.data}
function plan(){
 n++
 const row=(table,id)=>db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id)
 const bay=row('work_resources',createResource(db,{resource_type:'BAY',name:'Stanowisko HTTP '+n}).id)
 const customer=row('customers',createCustomer(db,{name:'Żaneta Próbna '+n,phone:String(700000000+n)}).id),vehicle=row('vehicles',createVehicle(db,{customer_id:Number(customer.id),make:'Demo',plate:'WA '+(10000+n)}).id)
 const known=(kind,item)=>({mode:'existing',ref:`${kind}_${item.cloud_id}`,version:Number(item.version)})
 return {customer:known('customer',customer),vehicle:known('vehicle',vehicle),order:{title:'Diagnostyka',complaint:'Brak mocy pod górę 😀',priority:'NORMALNY'},diagnostic_slot:{start_at:'2027-01-05T08:00:00+01:00',end_at:'2027-01-05T09:00:00+01:00',bay_ref:'bay_'+bay.cloud_id}}
}
async function preview(value=plan()){const r=await call('POST','/intake/preview',value);assert.equal(r.status,200,JSON.stringify(r.data));return r.data}
const ids=shown=>({operation_id:shown.operation_id,plan_sha256:shown.plan_sha256})
function proof(shown){
 const claims={v:1,aud:'autologika-bridge-v1',kid:'k',workshop_id:'w',provider_id:'p',generation:'g',principal_id:'jarvis',owner_id:'o',...ids(shown),session_id:'s',turn_id:'t',proof_id:randomUUID(),channel:'panel',iat:time,exp:time+30}
 const bytes=Buffer.from(JSON.stringify(Object.fromEntries(Object.keys(claims).sort().map(key=>[key,claims[key]]))))
 return bytes.toString('base64url')+'.'+sign(null,bytes,privateKey).toString('base64url')
}
const confirm=(shown,extra={})=>['POST','/intake/commit',ids(shown),{...extra,headers:{'x-bridge-confirmation':proof(shown),...extra.headers}}]

test('capabilities: zapis widać tylko przy komplecie uprawnień i podłączonym przyjęciu',async()=>{
 const of=async key=>{const {data}=await call('GET','/capabilities',undefined,{key});return [data.mode,data.capabilities]}
 assert.deepEqual(await of(KEY),['LAB',ALL]);assert.deepEqual(await of(READER),['READ_ONLY',['customers:read','operations:read']])
 devices[0].scopes=['intake:commit','operations:read'];assert.deepEqual(await of(KEY),['READ_ONLY',['operations:read']])
 devices[0].scopes=ALL;devices[0].owner_id=undefined;assert.deepEqual(await of(KEY),['READ_ONLY',ALL.slice(0,3)])
 devices[0].owner_id='o';server.bridge=build({getIntake:undefined});assert.deepEqual(await of(KEY),['READ_ONLY',ALL.slice(0,3)])
 assert.equal((await new Promise((resolve,reject)=>http.request({port,host:'127.0.0.1',method:'POST',path:'/bridge/v1/intake/commit',agent:false,headers:{authorization:'Bearer '+KEY}},res=>{res.resume();resolve(res)}).on('error',reject).end())).statusCode,404)
})
test('podgląd, zapis 201, powtórka 200 bez drugiego zlecenia i odczyt stanu',async()=>{
 const shown=await preview(),before=counts()
 assert.deepEqual((await call('GET','/operations/'+shown.operation_id)).data,{state:'PREVIEWED',operation_id:shown.operation_id,preview:shown})
 const request=confirm(shown),first=await call(...request),after=counts()
 assert.equal(first.status,201);assert.equal(first.data.replayed,false);assert.equal(after.orders-before.orders,1);assert.equal(after.appointments-before.appointments,1)
 const again=await call(...request);assert.equal(again.status,200);assert.deepEqual(again.data,{...first.data,replayed:true});assert.deepEqual(counts(),after)
 assert.deepEqual((await call('GET','/operations/'+shown.operation_id)).data,{state:'COMMITTED',receipt:again.data})
})
test('utracona odpowiedź: stan operacji mówi, że zapisano',async()=>{
 const shown=await preview();await call(...confirm(shown,{lose:true}))
 assert.equal((await call('GET','/operations/'+shown.operation_id)).data.state,'COMMITTED')
})
test('dwa równoczesne potwierdzenia dają jedno zlecenie',async()=>{
 const shown=await preview(),before=counts().orders
 const both=await Promise.all([call(...confirm(shown)),call(...confirm(shown))])
 assert.deepEqual(both.map(r=>r.status).sort(),[200,201]);assert.equal(counts().orders,before+1)
})
test('brak, cudzy lub zbyt długi dowód i zmieniona treść niczego nie zapisują',async()=>{
 const shown=await preview(),other=await preview(),before=counts(),post=(headers,body=ids(shown))=>['POST','/intake/commit',body,{headers}]
 await refused(422,'CONFIRMATION_REQUIRED',...post({}))
 for(const wrong of [proof(other),'x'.repeat(40),'x'.repeat(4000)])await refused(422,'CONFIRMATION_INVALID',...post({'x-bridge-confirmation':wrong}))
 await refused(409,'IDEMPOTENCY_CONFLICT',...post({'x-bridge-confirmation':proof(shown)},{...ids(shown),plan_sha256:'0'.repeat(64)}))
 await refused(400,'INVALID_INPUT',...post({'x-bridge-confirmation':proof(shown)},{...ids(shown),confirmed:true}))
 time+=300;await refused(409,'STALE_PREVIEW',...post({'x-bridge-confirmation':proof(shown)}))
 assert.deepEqual(counts(),before)
})
test('inne urządzenie i urządzenie bez uprawnień nie ruszą cudzej operacji',async()=>{
 const shown=await preview(),before=counts()
 await refused(404,'OPERATION_UNKNOWN','GET','/operations/'+shown.operation_id,undefined,{key:OTHER})
 await refused(409,'OPERATION_UNKNOWN',...confirm(shown,{key:OTHER}))
 await refused(403,'FORBIDDEN',...confirm(shown,{key:READER}))
 await refused(403,'FORBIDDEN','POST','/intake/preview',plan(),{key:READER})
 devices[0].scopes=ALL.filter(scope=>scope!=='calendar:read');await refused(403,'FORBIDDEN',...confirm(shown))
 devices[0].scopes=ALL.slice(0,4);await refused(403,'FORBIDDEN','GET','/operations/'+shown.operation_id)
 for(const key of COUNTED.filter(name=>['orders','appointments','bridge_consumed_proofs'].includes(name)))assert.equal(counts()[key],before[key])
})
test('zmiana generacji, blokada, odwołanie i inny właściciel w trakcie wysyłania zatrzymują zapis',async()=>{
 const shown=await preview(),before=counts(),[device]=devices
 await refused(409,'GENERATION_CHANGED',...confirm(shown,{headers:{'x-bridge-generation':'stara'}}))
 for(const [status,code,during] of [[409,'GENERATION_CHANGED',()=>{state={...state,generation:'nowa'}}],[503,'RECOVERY_REQUIRED',()=>{state={...state,recovery:true}}],[503,'BRIDGE_DISABLED',()=>{state={...state,enabled:false}}],[401,'UNAUTHENTICATED',()=>{devices=[]}],[401,'UNAUTHENTICATED',()=>{devices=[{...device,owner_id:'nowy'}]}],[403,'FORBIDDEN',()=>{devices=[{...device,scopes:['intake:commit']}]}]]){
  const saved=state;await refused(status,code,...confirm(shown,{during}));state=saved;devices=[device]
 }
 assert.deepEqual(counts(),before);assert.equal((await call(...confirm(shown))).status,201)
})
test('kandydaci i istniejące zlecenie wracają w błędzie zgodnie z kontraktem',async()=>{
 const value=plan(),shown=await preview(value),{data:saved}=await call(...confirm(shown))
 assert.equal((await refused(409,'DUPLICATE_RECENT','POST','/intake/preview',value)).existing_order.order_number,saved.order.order_number)
 assert.equal((await refused(409,'ACTIVE_ORDER_EXISTS','POST','/intake/preview',{...value,order:{...value.order,title:'Inne'}})).existing_order.ref,saved.order.ref)
 assert.equal((await refused(409,'AMBIGUOUS_MATCH','POST','/intake/preview',{...plan(),customer:{mode:'new',name:'A',phone:String(700000000+n)},vehicle:{mode:'new',make:'Demo',plate:'ZZ 1'}})).customer_candidates.length,1)
})
test('najdłuższa dozwolona treść mieści się w limicie, a zły numer operacji jest odrzucany',async()=>{
 const value=plan();value.order.complaint='😀'.repeat(2000);value.order.intake_notes='😀'.repeat(2000);await preview(value)
 for(const id of ['x','%00',randomUUID().toUpperCase()])await refused(400,'INVALID_INPUT','GET','/operations/'+id)
 await refused(404,'OPERATION_UNKNOWN','GET','/operations/'+randomUUID())
})
test('awaria zapisu: 500 to wynik nieznany, bez danych klienta w odpowiedzi i dzienniku',async()=>{
 const shown=await preview(),before=counts()
 db.exec("CREATE TRIGGER awaria BEFORE INSERT ON appointments BEGIN SELECT RAISE(ABORT,'Klient Tajny 600100200'); END")
 try{const failed=await refused(500,'INTERNAL_ERROR',...confirm(shown));assert.doesNotMatch(JSON.stringify([failed,errors]),/Tajny|600100200/);assert.equal(errors.length,1)}
 finally{db.exec('DROP TRIGGER awaria')}
 assert.deepEqual(counts(),before);assert.equal((await call('GET','/operations/'+shown.operation_id)).data.state,'PREVIEWED')
})
