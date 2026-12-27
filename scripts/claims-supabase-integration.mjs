// Integration against a real, local Supabase stack ONLY.
// Run with the JSON output of `supabase status -o json`.
// Never use a cloud URL, a service-role key, or real customer data.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { setTimeout as sleep } from 'node:timers/promises'

const config = JSON.parse(await readFile(process.argv[2], 'utf8'))
const url = new URL(config.API_URL)
assert.ok(url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname), 'only local HTTP is allowed')
assert.equal(url.port, '54321', 'expected default local API port')
assert.equal(url.pathname, '/')
assert.equal(url.username + url.password + url.search + url.hash, '')
const key = config.ANON_KEY
assert.equal(typeof key, 'string', 'local anonymous API key required')
assert.equal(JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).role, 'anon', 'not an admin key')
const origin = url.origin
const run = randomUUID()
const password = 'Local-only-' + randomUUID()
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const bytes = Buffer.from([255,216,255,224,1,2,255,217])
const replacement = Buffer.from([255,216,255,224,3,4,255,217])
const digest = sha(bytes)

async function req(route, { method='GET', token, json, body, headers={} }={}) {
  assert.ok(route.startsWith('/') && !route.startsWith('//'))
  return fetch(origin+route, {method, redirect:'error', signal:AbortSignal.timeout(15000),
    headers:{apikey:key,Authorization:'Bearer '+(token||key),...(json!==undefined?{'Content-Type':'application/json'}:{}),...headers},
    body:json!==undefined?JSON.stringify(json):body})
}
async function ok(r, label) {
  assert.ok(r.ok, label+': HTTP '+r.status+' '+(await r.clone().text()).slice(0,400))
  return r
}
async function denied(r,label) { assert.ok(!r.ok,label+': unexpectedly HTTP '+r.status) }
async function signup(name) {
  const email = name+'-'+run+'@example.com'
  const r = await ok(await req('/auth/v1/signup',{method:'POST',json:{email,password}}),'synthetic signup')
  const s = await r.json()
  // The freshly initialized local stack has confirmations disabled.
  assert.ok(s.access_token && s.user?.id, 'local Auth did not issue a user session')
  return {id:s.user.id,token:s.access_token}
}
const a = await signup('workshop-a'), b = await signup('workshop-b')
const claim = 'claim-'+run, filePath = id=>a.id+'/'+claim+'/'+id+'-test.jpg'
const fileMeta = (id,extra={})=>({claim_cloud_id:claim,stage:'PRZED',storage_path:filePath(id),mime:'image/jpeg',sha256:digest,...extra})
const obj = (bucket,path,auth=false)=>'/storage/v1/object/'+(auth?'authenticated/':'')+bucket+'/'+path.split('/').map(encodeURIComponent).join('/')
const upload = (who,bucket,path,data=bytes,upsert=false)=>req(obj(bucket,path),{method:'POST',token:who.token,body:data,headers:{'Content-Type':'image/jpeg','x-upsert':String(upsert)}})
const download = (who,bucket,path)=>req(obj(bucket,path,true),{token:who.token})
const remove = (who,path)=>req('/storage/v1/object/claim-files',{method:'DELETE',token:who.token,json:{prefixes:[path]}})
const verifyBytes = async (path,wanted=bytes,bucket='claim-files')=>assert.deepEqual(Buffer.from(await (await ok(await download(a,bucket,path),'owner read')).arrayBuffer()),wanted)
const route = '/rest/v1/sync_records'
const rowRoute = (type,id)=>route+'?entity_type=eq.'+encodeURIComponent(type)+'&cloud_id=eq.'+encodeURIComponent(id)
const row = async (who,type,id)=>(await (await ok(await req(rowRoute(type,id),{token:who.token}),'read row')).json())[0]
const put = (who,type,id,payload,deleted_at=null)=>req(route+'?on_conflict=workshop_id,entity_type,cloud_id',{method:'POST',token:who.token,headers:{Prefer:'resolution=merge-duplicates,return=minimal'},json:{workshop_id:who.id,entity_type:type,cloud_id:id,payload,device_id:'integration',updated_at:new Date().toISOString(),deleted_at}})
const save = async (...args)=>ok(await put(...args),'write '+args[1])
const signEntry = {role:'Warsztat',name:'Fikcyjna osoba',at:new Date().toISOString(),strokes:[Array.from({length:8},(_,i)=>[i*5,i*3])]}
const doc = (id,hash=digest)=>({claim_cloud_id:claim,type:'RAPORT',status:'SIGNED',title:'Raport testowy',body:'Syntetyczne dane',content_hash:sha('document-'+id),signatures_json:JSON.stringify([signEntry]),snapshot_json:JSON.stringify({files:[{cloud_id:id,mime:'image/jpeg',sha256:hash}]})})

for(let retry=0;retry<15;retry++){
  const r = await req(route+'?limit=1',{token:a.token})
  if(r.ok)break
  if(retry===14)await ok(r,'PostgREST ready')
  await sleep(1000)
}
await save(a,'insurance_claims',claim,{kind:'OC',status:'NAPRAWA'})
assert.equal(await row(b,'insurance_claims',claim),undefined,'separate account cannot read claims')
for(const id of ['f1','f2','f3']){
  const path=filePath(id)
  await ok(await upload(a,'claim-files',path),'insert-only upload')
  await save(a,'claim_files',id,fileMeta(id))
  await verifyBytes(path)
}
console.log('PASS: new private files uploaded with authenticated insert-only')
await denied(await download(b,'claim-files',filePath('f1')),'other account downloads')
await denied(await req(obj('claim-files',filePath('f1'))),'anonymous download')
await denied(await upload(b,'claim-files',filePath('forbidden')),'foreign path upload')
await denied(await upload(a,'claim-files',filePath('f1'),replacement,true),'upsert replaced file')
await denied(await upload(a,'claim-files',filePath('f1'),replacement,false),'duplicate insert replaced file')
await verifyBytes(filePath('f1'))
console.log('PASS: private bucket and immutable file bytes')

await save(a,'claim_documents','d1',doc('f1'))
const now=new Date().toISOString()
await save(a,'claim_files','f1',fileMeta('f1',{deleted_at:now}),now)
assert.equal((await row(a,'claim_files','f1')).deleted_at,null,'signed before deletion: tombstone must be reverted')
await remove(a,filePath('f1'))
await verifyBytes(filePath('f1'))
await save(a,'claim_files','f1',fileMeta('f1',{sha256:sha(replacement)}))
assert.equal((await row(a,'claim_files','f1')).payload.sha256,digest)
await verifyBytes(filePath('f1'))

await save(a,'claim_files','f2',fileMeta('f2',{deleted_at:now}),now)
assert.ok((await row(a,'claim_files','f2')).deleted_at)
await remove(a,filePath('f2'))
await verifyBytes(filePath('f2'))
await save(a,'claim_documents','d2',doc('f2'))
assert.equal((await row(a,'claim_files','f2')).deleted_at,null,'deletion before signing: restored')
await verifyBytes(filePath('f2'))
console.log('PASS: signed evidence survives both delivery orders')

await denied(await put(a,'claim_documents','invalid-hash',doc('f3',sha(replacement))),'signature for different hash')
await save(a,'claim_files','f4',fileMeta('f4'))
await denied(await put(a,'claim_documents','missing-file',doc('f4')),'signature for missing object')
await denied(await put(a,'claim_documents','d1',{...doc('f1'),status:'DRAFT',signatures_json:'[]'}),'signature removal')
assert.equal((await row(a,'claim_documents','d1')).payload.status,'SIGNED')

const ordinaryPath=a.id+'/order-test/'+run+'.jpg'
await ok(await upload(a,'order-files',ordinaryPath,bytes,true),'normal order file')
await ok(await upload(a,'order-files',ordinaryPath,replacement,true),'normal order file overwrite')
await verifyBytes(ordinaryPath,replacement,'order-files')
console.log('PASS: signed snapshot validation, and unrelated order file upsert unchanged')

// Prawdziwa współbieżność: dwa połączenia naraz księgują i łączą szkodę z różnymi zleceniami.
for(let i=0;i<8;i++){
  const c=`race-${i}-${run}`,order=n=>`o${n}-${i}-${run}`,links=n=>({kind:'OC',status:'NAPRAWA',order_cloud_id:order(n)})
  await save(a,'insurance_claims',c,{kind:'OC',status:'NAPRAWA',order_cloud_id:null})
  const device=async n=>{const p=`p${n}-${i}-${run}`
    await save(a,'insurance_claims',c,links(n))
    await save(a,'payments','claim-payment-'+p,{order_cloud_id:order(n),amount:100})
    await save(a,'claim_payments',p,{claim_cloud_id:c,amount:100,payment_cloud_id:'claim-payment-'+p})}
  await Promise.all([device(1),device(2)])
  const linked=(await row(a,'insurance_claims',c)).payload.order_cloud_id
  for(const n of [1,2])assert.equal((await row(a,'payments',`claim-payment-p${n}-${i}-${run}`)).payload.order_cloud_id,linked,'concurrent payment stays in the claim order')
  await save(a,'insurance_claims',c,{kind:'OC',status:'NAPRAWA',order_cloud_id:null})
  assert.equal((await row(a,'insurance_claims',c)).payload.order_cloud_id,linked,'booked payment keeps the link')
  await save(a,'payments',`claim-payment-p1-${i}-${run}`,{order_cloud_id:linked,amount:100},new Date().toISOString())
  assert.ok((await row(a,'claim_payments',`p1-${i}-${run}`)).deleted_at,'removal from the order removes the claim payment')
}
console.log('PASS: concurrent claim links and payments settle in one order')

// Kursor numeru transakcji przez prawdziwy PostgREST, tak jak czyta go komputer.
const {_testing:sync}=createRequire(import.meta.url)('../electron/cloud-sync.cjs')
const cursor=async()=>(await ok(await req('/rest/v1/rpc/sync_cursor',{method:'POST',token:a.token,json:{}}),'database cursor')).json()
const missing=await req('/rest/v1/rpc/sync_cursor_missing',{method:'POST',token:a.token,json:{}})
assert.ok(sync.isMissingReceiveCursor(new Error(`Cloud ${missing.status}: ${await missing.text()}`)),'missing migration is recognised from the real error')
await denied(await req('/rest/v1/rpc/sync_cursor',{method:'POST',json:{}}),'anonymous database cursor')
const since=await cursor(),late=`late-${run}`
await ok(await req(route,{method:'POST',token:a.token,json:{workshop_id:a.id,entity_type:'customers',cloud_id:late,payload:{name:'Zmiana offline'},updated_at:'2026-01-01T00:00:00Z',version:1,device_id:'offline-pc'}}),'late write')
const pull=(who,from=since)=>sync.fetchReceivedPages(who.id,from,async path=>(await ok(await req(path,{token:who.token}),'incremental pull')).json(),1)
assert.ok((await pull(a)).some(r=>r.cloud_id===late),'late offline change is returned by the incremental pull')
assert.deepEqual(await pull(b),[],'other account receives nothing')
console.log('PASS: late offline changes reach the incremental pull')

// Transakcja otwarta ponad 60 s: kursor odczytany w jej trakcie nie może jej pominąć, choć w międzyczasie zapisują inni.
if(process.env.CLAIMS_DB_CONTAINER){
 const {spawn}=await import('node:child_process'),slow=`slow-${run}`,quick=`quick-${run}`
 const psql=spawn('docker',['exec','-i',process.env.CLAIMS_DB_CONTAINER,'psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],{stdio:['pipe','pipe','inherit']}),done=new Promise((resolve,reject)=>psql.on('error',reject).on('close',code=>code?reject(new Error(`psql ${code}`)):resolve()))
 const written=new Promise(resolve=>psql.stdout.on('data',data=>{if(String(data).includes('INSERT 0 1'))resolve()}))
 psql.stdin.write(`begin;\ninsert into public.sync_records(workshop_id,entity_type,cloud_id,payload,updated_at,version,device_id) values('${a.id}','customers','${slow}','{}','2026-01-01',1,'slow-pc');\n`)
 await Promise.race([written,done.then(()=>{throw new Error('psql ended early')})])
 await ok(await req(route,{method:'POST',token:a.token,json:{workshop_id:a.id,entity_type:'customers',cloud_id:quick,payload:{},updated_at:'2026-01-01T00:00:00Z',version:1,device_id:'other-pc'}}),'write during the open transaction')
 const during=await cursor(),before=await pull(a);assert.ok(before.some(r=>r.cloud_id===quick)&&!before.some(r=>r.cloud_id===slow),'open transaction is not visible yet')
 await sleep(65000);const later=await cursor();assert.equal(later,during,'cursor waits for the open transaction')
 psql.stdin.end('commit;\n');await done
 assert.ok((await pull(a,later)).some(r=>r.cloud_id===slow),'row committed after more than 60 s is returned by the next pull')
 assert.ok(await cursor()>later,'cursor moves on after the commit')
 console.log('PASS: a transaction open for over 60 s is not skipped')
}
