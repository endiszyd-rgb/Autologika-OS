// Parowanie i włączanie połączenia z JARVIS-em przez prawdziwe HTTPS, na pełnym schemacie i danych syntetycznych.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),https=require('node:https'),net=require('node:net'),crypto=require('node:crypto')
const {profile}=require('./bridge-fixture.cjs')
const {getDb}=require('../electron/db.cjs'),{createHost,bridgePolicy,PREFIX}=require('../electron/bridge/host.cjs'),{createCertificate,fingerprint}=require('../electron/bridge/certificate.cjs')
const {createCustomer,createVehicle}=require('../electron/record-editing.cjs'),{createResource}=require('../electron/appointments.cjs')

const file=path.join(profile,'jarvis-bridge.json')
let db,time,host,events,errors,n=0
const build=(change={})=>createHost({dir:profile,getDb:()=>db,getPolicy:()=>bridgePolicy({}),getMinutes:()=>60,isCloudConfigured:()=>false,seal:text=>'sealed:'+Buffer.from(text).toString('base64'),unseal:text=>Buffer.from(text.slice(7),'base64').toString(),addresses:()=>[],port:0,bind:'127.0.0.1',now:()=>time,onChange:()=>events.push('zmiana'),onIntake:()=>events.push('przyjęcie'),onError:item=>errors.push(item),...change})
test.before(()=>{db=getDb()})
test.beforeEach(()=>{time=Date.now();events=[];errors=[];host=build()})
test.afterEach(async()=>{await host.disconnect();fs.rmSync(file,{force:true});db.prepare("DELETE FROM sync_meta WHERE key='jarvis_bridge_mark'").run()})
test.after(()=>{db.close();fs.rmSync(profile,{recursive:true,force:true})})

function device(){const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519'),key=crypto.randomBytes(32).toString('base64url');return {privateKey,key,body:{contract_version:'1.0-draft',kid:'kid_'+(++n),owner_public_key:publicKey.export({format:'jwk'}).x,key_sha256:crypto.createHash('sha256').update(key).digest('hex'),device_label:'JARVIS w warsztacie'}}}
const opened=()=>JSON.parse(Buffer.from(host.status().pairing.text.slice(PREFIX.length),'base64url'))
let address
function call(method,route,body,{key,generation}={}){
 return new Promise((resolve,reject)=>{
  const payload=body&&JSON.stringify(body),req=https.request(address.url+'/bridge/v1'+route,{method,agent:false,ca:address.cert,checkServerIdentity:()=>undefined,headers:{...(key?{authorization:'Bearer '+key}:{}),...(generation?{'x-bridge-generation':generation}:{}),...(payload?{'content-type':'application/json','content-length':Buffer.byteLength(payload)}:{})}},res=>{let text='';res.on('data',x=>text+=x).on('end',()=>resolve({status:res.statusCode,data:text?JSON.parse(text):null}))})
  req.on('error',reject);req.end(payload)
 })
}
async function begin(){await host.pair();const code=opened();address={url:code.a[0],cert:JSON.parse(fs.readFileSync(file)).tls.cert};assert.equal(code.f,fingerprint(address.cert));return code.c}
async function connect(voice=false){const code=await begin(),item=device(),ask=()=>call('POST','/pair',{...item.body,code});assert.equal((await ask()).status,202);await host.approve({voice,check:host.status().pairing.request.check});const {status,data}=await ask();assert.equal(status,200);return {...item,data,ask}}

test('certyfikat jest poprawny, podpisany własnym kluczem i za każdym razem inny',()=>{
 const one=createCertificate(),x=new crypto.X509Certificate(one.cert)
 assert.ok(x.verify(x.publicKey));assert.ok(x.checkPrivateKey(crypto.createPrivateKey(one.key)));assert.match(x.subject,/AutoLogika Bridge/)
 assert.notEqual(fingerprint(one.cert),fingerprint(createCertificate().cert))
})
test('domyślnie wyłączone: start programu nie tworzy pliku, tabel ani portu',async()=>{
 await host.start();const status=host.status()
 assert.deepEqual([status.state,status.running,fs.existsSync(file)],['OFF',false,false])
 assert.equal(db.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE name LIKE 'bridge_%'").get().c,0)
})
test('parowanie: czeka na właściciela, a odpowiedź można odebrać ponownie',async()=>{
 const code=await begin(),item=device(),ask=()=>call('POST','/pair',{...item.body,code})
 assert.deepEqual(await ask(),{status:202,data:{state:'WAITING'}})
 assert.equal((await call('GET','/capabilities',undefined,{key:item.key})).status,401,'przed zgodą klucz nie działa')
 const {request}=host.status().pairing;assert.equal(request.label,'JARVIS w warsztacie')
 assert.equal(request.check,crypto.createHash('sha256').update(item.body.owner_public_key+'.'+item.body.key_sha256).digest('hex').slice(0,12).toUpperCase().match(/.{4}/g).join(' '))
 await assert.rejects(host.approve({check:'0000 0000 0000'}),/odcisk/)
 await host.approve({check:request.check})
 const first=await ask();assert.equal(first.data.state,'PAIRED');assert.deepEqual(first.data.channels,['panel']);assert.deepEqual(await ask(),first)
 const seen=await call('GET','/capabilities',undefined,{key:item.key});assert.equal(seen.data.mode,'LAB');assert.equal(seen.data.capabilities.length,5)
 await host.setVoice(true);assert.deepEqual((await call('GET','/pairing',undefined,{key:item.key})).data.channels,['panel','voice'])
 const saved=fs.readFileSync(file,'utf8');for(const secret of [item.key,code,'PRIVATE KEY'])assert.ok(!saved.includes(secret))
})
test('zły, wygasły i przejęty kod, odrzucenie oraz złe klucze',async()=>{
 let code=await begin();const one=device(),two=device()
 assert.equal((await call('POST','/pair',{...one.body,code:'x'.repeat(22)})).data.code,'UNAUTHENTICATED')
 for(const wrong of [{owner_public_key:'x'},{key_sha256:'A'.repeat(64)},{kid:'z ą'},{device_label:''},{extra:1}])assert.equal((await call('POST','/pair',{...one.body,code,...wrong})).data.code,'INVALID_INPUT')
 assert.equal((await call('POST','/pair',{...one.body,code})).status,202)
 assert.equal((await call('POST','/pair',{...two.body,code})).data.code,'IDENTITY_CONFLICT')
 await host.reject();assert.equal((await call('POST','/pair',{...one.body,code})).data.code,'FORBIDDEN');await assert.rejects(host.approve({check:host.status().pairing.request?.check}))
 code=await begin();time+=10*60*1000;assert.equal((await call('POST','/pair',{...one.body,code})).data.code,'UNAUTHENTICATED');assert.equal(host.status().state,'OFF')
})
test('zgadywanie kodu jest ograniczane',async()=>{
 const code=await begin(),{body}=device()
 for(let i=0;i<10;i++)assert.equal((await call('POST','/pair',{...body,code:'y'.repeat(22)})).status,401)
 assert.equal((await call('POST','/pair',{...body,code})).status,429)
})
test('anulowanie i odłączenie zamykają port, a stary klucz nie wraca po nowym parowaniu',async()=>{
 await begin();await host.cancel();assert.equal(host.status().running,false);await assert.rejects(call('GET','/capabilities'))
 const old=await connect();await assert.rejects(host.pair(),/już połączony/)
 await host.disconnect();assert.equal(host.status().state,'OFF');await assert.rejects(call('GET','/capabilities',undefined,{key:old.key}))
 const next=await connect();assert.notEqual(next.data.principal_id,old.data.principal_id);assert.equal((await call('GET','/capabilities',undefined,{key:old.key})).status,401)
})
test('połączenie przetrwa ponowne uruchomienie programu z tym samym certyfikatem',async()=>{
 const item=await connect();await host.stop();host=build({port:Number(new URL(address.url).port)});await host.start()
 assert.equal((await call('GET','/capabilities',undefined,{key:item.key})).status,200)
})
function intakePlan(){
 const row=(table,id)=>db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id),bay=row('work_resources',createResource(db,{resource_type:'BAY',name:'Stanowisko host '+(++n)}).id),customer=row('customers',createCustomer(db,{name:'Próba '+n,phone:String(700000000+n)}).id),vehicle=row('vehicles',createVehicle(db,{customer_id:Number(customer.id),make:'Demo',plate:'WH '+(10000+n)}).id)
 const start=new Date(time+2*864e5);while(start.getUTCDay()!==2)start.setUTCDate(start.getUTCDate()+1) // wtorek: stanowisko pracuje
 const day=start.toISOString().slice(0,10),known=(kind,item)=>({mode:'existing',ref:`${kind}_${item.cloud_id}`,version:Number(item.version)})
 return {customer:known('customer',customer),vehicle:known('vehicle',vehicle),order:{title:'Diagnostyka',complaint:'Stuka',priority:'NORMALNY'},diagnostic_slot:{start_at:day+'T10:00:00Z',end_at:day+'T11:00:00Z',bay_ref:'bay_'+bay.cloud_id}}
}
async function save(item,channel='panel'){
 const generation=(await call('GET','/capabilities',undefined,{key:item.key})).data.generation,answer=await call('POST','/intake/preview',intakePlan(),{key:item.key,generation}),shown=answer.data,iat=Math.floor(Date.now()/1000)
  assert.equal(answer.status,200,JSON.stringify(shown))
 const claims={v:1,aud:'autologika-bridge-v1',kid:item.body.kid,workshop_id:item.data.workshop_id,provider_id:item.data.provider_id,generation,principal_id:item.data.principal_id,owner_id:item.data.owner_id,operation_id:shown.operation_id,plan_sha256:shown.plan_sha256,session_id:'s',turn_id:'t',proof_id:crypto.randomUUID(),channel,iat,exp:iat+30}
 const bytes=Buffer.from(JSON.stringify(Object.fromEntries(Object.keys(claims).sort().map(key=>[key,claims[key]])))),proof=bytes.toString('base64url')+'.'+crypto.sign(null,bytes,item.privateKey).toString('base64url'),payload=JSON.stringify({operation_id:shown.operation_id,plan_sha256:shown.plan_sha256})
 return new Promise((resolve,reject)=>{const req=https.request(address.url+'/bridge/v1/intake/commit',{method:'POST',agent:false,ca:address.cert,checkServerIdentity:()=>undefined,headers:{authorization:'Bearer '+item.key,'x-bridge-generation':generation,'x-bridge-confirmation':proof,'content-type':'application/json','content-length':Buffer.byteLength(payload)}},res=>{let text='';res.on('data',x=>text+=x).on('end',()=>resolve({status:res.statusCode,data:JSON.parse(text)}))});req.on('error',reject);req.end(payload)})
}
test('zapis po parowaniu: panel tak, głos dopiero po zgodzie, a program dostaje znać',async()=>{
 const item=await connect();assert.equal((await save(item)).status,201);assert.ok(events.includes('przyjęcie'))
 assert.equal((await save(item,'voice')).data.code,'CONFIRMATION_INVALID');await host.setVoice(true);assert.equal((await save(item,'voice')).status,201)
})
test('odtworzona starsza kopia bazy wstrzymuje zapis do decyzji właściciela',async()=>{
 const item=await connect(),before=(await call('GET','/capabilities',undefined,{key:item.key})).data.generation;await save(item)
 const port=Number(new URL(address.url).port),restart=async()=>{await host.stop();host=build({port});await host.start()}
 await restart();assert.equal(host.status().recovery,false)
 for(const damage of ["DELETE FROM bridge_operations WHERE state='COMMITTED'","UPDATE sync_meta SET value='mark_stary' WHERE key='jarvis_bridge_mark'"]){
  await host.stop();db.exec(damage);host=build({port});await host.start()
  assert.equal(host.status().recovery,true);assert.equal((await call('GET','/capabilities',undefined,{key:item.key})).data.code,'RECOVERY_REQUIRED')
  await restart();assert.equal(host.status().recovery,true,'ponowne uruchomienie nie kasuje ostrzeżenia')
  await host.recovered();const after=await call('GET','/capabilities',undefined,{key:item.key});assert.equal(after.status,200);assert.notEqual(after.data.generation,before)
  await save(item)
 }
})
test('zajęty port i brak szyfrowania klucza dają zrozumiały błąd i nic nie zostaje włączone',async()=>{
 const other=net.createServer();await new Promise(done=>other.listen(0,'127.0.0.1',done))
 host=build({port:other.address().port});await assert.rejects(host.pair(),/zajęty/);assert.deepEqual([host.status().enabled,host.status().running],[false,false]);other.close()
 fs.rmSync(file,{force:true});host=build({seal:()=>{throw new Error('brak')}});await assert.rejects(host.pair(),/Nie udało się/);assert.equal(host.status().enabled,false)
})
async function lockedDisk(action){const real=fs.renameSync;fs.renameSync=()=>{throw Object.assign(new Error('zajęty'),{code:'EPERM'})};try{return await action()}finally{fs.renameSync=real}}
const until=async ready=>{for(let i=0;i<100&&!ready();i++)await new Promise(done=>setTimeout(done,20));assert.ok(ready())}
test('odłączenie odbiera dostęp także wtedy, gdy pliku nie da się zapisać, i samo ponawia zapis',async()=>{
 host=build({retryMs:20});const item=await connect()
 await lockedDisk(async()=>{
  await host.disconnect();assert.deepEqual([host.status().state,host.status().running],['OFF',false]);assert.match(host.status().problem,/stracił dostęp/)
  await assert.rejects(call('GET','/capabilities',undefined,{key:item.key}))
 })
 await until(()=>!host.status().problem);assert.equal(JSON.parse(fs.readFileSync(file)).device,null)
})
test('anulowanie zamyka port także wtedy, gdy pliku nie da się zapisać',async()=>{
 await begin();await lockedDisk(()=>host.cancel());assert.deepEqual([host.status().state,host.status().running],['OFF',false])
})
test('każde parowanie ma nowy certyfikat, więc nieczytelny klucz nie blokuje na zawsze',async()=>{
 await connect();const old=fingerprint(address.cert);await host.stop()
 host=build({unseal:()=>{throw new Error('inne konto Windows')}});await assert.rejects(host.start(),/Odłącz JARVIS-a i połącz go od nowa/)
 host=build();await host.disconnect();await connect();assert.notEqual(fingerprint(address.cert),old)
 await host.disconnect();await begin();const first=fingerprint(address.cert);await begin();assert.notEqual(fingerprint(address.cert),first,'nowy kod przy działającym serwerze')
})
const silent=from=>new Promise(resolve=>{const socket=net.connect({port:Number(new URL(address.url).port),host:'127.0.0.1',localAddress:from});socket.on('error',()=>{}).on('connect',()=>resolve(socket)).on('close',()=>resolve(socket))})
test('milczące połączenia z jednego adresu nie blokują JARVIS-a i same się kończą',async()=>{
 host=build({handshakeMs:300});const item=await connect(),sockets=await Promise.all(Array.from({length:60},()=>silent('127.0.0.2')))
 try{
  assert.equal((await call('GET','/capabilities',undefined,{key:item.key})).status,200)
  await until(()=>sockets.every(socket=>socket.closed))
 }finally{sockets.forEach(socket=>socket.destroy())}
})
test('po nieudanym starcie połączenie można wznowić bez ponownego uruchamiania programu',async()=>{
 const item=await connect(),port=Number(new URL(address.url).port);await host.stop()
 const other=net.createServer();await new Promise(done=>other.listen(port,'127.0.0.1',done))
 host=build({port});await assert.rejects(host.start(),/zajęty/);assert.deepEqual([host.status().state,host.status().running],['PAIRED',false])
 await new Promise(done=>other.close(done));await host.start()
 assert.deepEqual([host.status().running,host.status().problem],[true,'']);assert.equal((await call('GET','/capabilities',undefined,{key:item.key})).status,200)
})
test('kod zawiera tylko adresy sieci prywatnej',async()=>{
 host=build({addresses:()=>['8.8.8.8','203.0.114.9','172.32.0.1','192.168.1.5','10.0.0.2','172.16.0.3','100.64.0.4']});await host.pair()
 assert.deepEqual(opened().a.map(url=>new URL(url).hostname),['192.168.1.5','10.0.0.2','172.16.0.3','100.64.0.4','127.0.0.1'])
})
