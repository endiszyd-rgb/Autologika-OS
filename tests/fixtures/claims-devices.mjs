// Dwa komputery (SQLite) i telefon (klient PWA) na wspólnej, prawdziwej migracji chmury. Operacje i synchronizacja
// w losowej, ale powtarzalnej kolejności: ziarno wyznacza cały przebieg. Zegar jest sterowany, bez czekania.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createHash} from 'node:crypto';import {createRequire} from 'node:module'
const require=createRequire(import.meta.url),file=path=>fs.readFileSync(new URL('../../'+path,import.meta.url),'utf8')
const {DatabaseSync}=require('node:sqlite')
import {PGlite} from '@electric-sql/pglite'
const RealDate=Date;let clock=RealDate.parse('2026-12-10T08:00:00.000Z')
class SimDate extends RealDate{constructor(...a){a.length?super(...a):super(clock)}static now(){return clock}}
globalThis.Date=SimDate
const {migrateSchemaV19}=require('../../electron/claims-schema.cjs'),{createSqliteStore}=require('../../electron/claims.cjs'),{createClaimsService}=require('../../shared/claims/service.cjs'),CS=require('../../electron/claims-sync.cjs')
const cloudSync=require('../../electron/cloud-sync.cjs'),T=cloudSync._testing
import {PwaCloudClient} from './pwa-cloud.mjs'
import {createPwaClaims} from '../../src/platform/pwa-claims.mjs'
const W='00000000-0000-4000-8000-000000000001'
const testSrc=file('tests/claims-sql.test.mjs'),SCHEMA=eval(testSrc.match(/const SCHEMA=(`[\s\S]*?`)\r?\n/)[1])
const MIG=file('supabase/migrations/20261222_insurance_claims.sql').replaceAll('clock_timestamp()','public.sim_clock()')
const RECEIVED=file('supabase/migrations/20261225_sync_received_at.sql').replaceAll('clock_timestamp()','public.sim_clock()')
const ORDER=['payments',...CS.CLAIM_TABLES]
const trig=eval('('+file('electron/claims-schema.cjs').match(/function syncTriggers[\s\S]*?\n}/)[0]+')')
async function cloud(receivedAt){
 const pg=new PGlite();await pg.exec(SCHEMA+`create table public.sim_time(t timestamptz);insert into sim_time values(now());grant select on sim_time to authenticated;create function public.sim_clock() returns timestamptz language sql volatile as $$select t from public.sim_time$$;`);await pg.exec(MIG);if(receivedAt)await pg.exec(RECEIVED)
 await pg.query("select set_config('request.jwt.claim.sub',$1,false)",[W]);await pg.exec('set role authenticated')
 let chain=Promise.resolve()
 const run=async(path,{method='GET',body}={})=>{
  await pg.exec('reset role');await pg.query('update sim_time set t=$1',[new RealDate(clock).toISOString()]);await pg.exec('set role authenticated')
  const q=new URLSearchParams(path.split('?')[1]),where=['workshop_id=$1'],args=[W]
  if(path.endsWith('/rpc/sync_clock')){if(!receivedAt)throw new Error('PGRST202 Could not find the function public.sync_clock without parameters in the schema cache');return(await pg.query('select public.sync_clock() t')).rows[0].t.toISOString()}
  if(path.startsWith('/storage/'))throw new Error('Pliki mają osobną drogę')
  for(const [k,v] of q){if(['select','order','limit','offset','workshop_id','on_conflict'].includes(k))continue;if(v.startsWith('eq.')){args.push(v.slice(3));where.push(`${k}=$${args.length}`)}else if(v.startsWith('in.(')){args.push(v.slice(4,-1).split(','));where.push(`${k}=any($${args.length})`)}else if(v==='is.null')where.push(`${k} is null`);else if(v.startsWith('gte.')){args.push(v.slice(4));where.push(`${k}>=$${args.length}`)}else if(v.startsWith('gt.')){args.push(v.slice(3));where.push(`${k}>$${args.length}`)}else if(k==='deleted_at'&&v.startsWith('lt.')){args.push(v.slice(3));where.push(`deleted_at<$${args.length}`)}else if(v!=='not.is.null')throw new Error('Nieznany filtr '+k)}
  if(method==='GET'){const r=(await pg.query(`select id,entity_type,cloud_id,payload,updated_at,deleted_at,version,device_id from sync_records where ${where.join(' and ')} order by ${q.get('order')==='id.asc'?'id':'updated_at,entity_type,cloud_id'}`,args)).rows;return r.map(x=>({...x,updated_at:x.updated_at.toISOString(),deleted_at:x.deleted_at?.toISOString()||null,version:Number(x.version)}))}
  if(method==='PATCH'){const b=JSON.parse(body),set=Object.keys(b).map(k=>{args.push(k==='payload'?JSON.stringify(b[k]):b[k]);return `${k}=$${args.length}`});await pg.query(`update sync_records set ${set.join(',')} where ${where.join(' and ')}`,args);return null}
  const rows=[].concat(JSON.parse(body)),vals=[],a=[]
  for(const r of rows){const s=a.length;a.push(r.workshop_id,r.entity_type,r.cloud_id,JSON.stringify(r.payload),r.updated_at,r.deleted_at,r.version,r.device_id);vals.push(`(${[1,2,3,4,5,6,7,8].map(i=>'$'+(s+i)).join(',')})`)}
  await pg.query(`insert into sync_records(workshop_id,entity_type,cloud_id,payload,updated_at,deleted_at,version,device_id) values ${vals.join(',')} on conflict(workshop_id,entity_type,cloud_id) do update set payload=excluded.payload,updated_at=excluded.updated_at,deleted_at=excluded.deleted_at,version=excluded.version,device_id=excluded.device_id`,a);return null
 }
 const rest=(p,o)=>{const t=chain.then(()=>run(p,o));chain=t.catch(()=>{});return t}
 // Pliki: te same zasady dostępu co w Supabase Storage, bajty osobno.
 const bytes=new Map(),store=job=>{const t=chain.then(job);chain=t.catch(()=>{});return t}
 const putFile=(name,data)=>store(async()=>{if((await pg.query("select 1 from storage.objects where bucket_id='claim-files' and name=$1",[name])).rows.length)throw new Error('Duplicate');await pg.query("insert into storage.objects(bucket_id,name) values('claim-files',$1)",[name]);bytes.set(name,Buffer.from(data))})
 const dropFiles=names=>store(async()=>{for(const name of names)if((await pg.query("delete from storage.objects where bucket_id='claim-files' and name=$1 returning name",[name])).rows.length)bytes.delete(name)})
 return{pg,rest,bytes,putFile,dropFiles}
}
function pc(name,server){
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');db.function('simnow',{deterministic:false},()=>new RealDate(clock).toISOString().slice(0,19).replace('T',' '))
 const X='cloud_id TEXT,updated_at TEXT,deleted_at TEXT,version INTEGER DEFAULT 1'
 db.exec(`CREATE TABLE customers(id INTEGER PRIMARY KEY,name TEXT,phone TEXT,email TEXT,cloud_id TEXT);CREATE TABLE vehicles(id INTEGER PRIMARY KEY,customer_id INTEGER,plate TEXT,vin TEXT,make TEXT,model TEXT,year INTEGER,mileage INTEGER,cloud_id TEXT);
 CREATE TABLE orders(id INTEGER PRIMARY KEY,vehicle_id INTEGER,title TEXT,status TEXT,archived_at TEXT,labor_hours REAL,labor_rate REAL,parts_sale REAL,other_sale REAL,parts_cost REAL,other_cost REAL,diagnosis_fee REAL,discount REAL,final_price REAL,cloud_id TEXT);
 CREATE TABLE order_items(id INTEGER PRIMARY KEY,order_id INTEGER,kind TEXT,name TEXT,part_no TEXT,qty REAL,unit_price REAL,cloud_id TEXT);CREATE TABLE job_part_orders(id INTEGER PRIMARY KEY,cloud_id TEXT);
 CREATE TABLE payments(id INTEGER PRIMARY KEY AUTOINCREMENT,order_id INTEGER,amount REAL,method TEXT,reference TEXT,note TEXT,paid_at TEXT,${X});CREATE TABLE order_events(id INTEGER PRIMARY KEY,order_id INTEGER,event_type TEXT,title TEXT,details TEXT);
 CREATE TABLE app_settings(id INTEGER PRIMARY KEY,setting_key TEXT UNIQUE,value TEXT,cloud_id TEXT,updated_at TEXT,deleted_at TEXT,version INTEGER DEFAULT 1);
 INSERT INTO customers VALUES(1,'Jan','5','','cu1');INSERT INTO vehicles VALUES(1,1,'WE 1','WVWZZZ1KZBW000001','VW','Golf',2015,1,'v1');INSERT INTO orders VALUES(1,1,'A','NAPRAWA',NULL,0,0,3000,0,0,0,0,0,NULL,'o1'),(2,1,'B','NAPRAWA',NULL,0,0,0,0,0,0,0,0,NULL,'o2');`)
 migrateSchemaV19(db)
 for(const t of ['payments',...CS.CLAIM_TABLES]){for(const s of ['assign_cloud','insert','update','delete'])db.exec(`DROP TRIGGER IF EXISTS sync_${t}_${s}`);db.exec(trig(t).replaceAll('CURRENT_TIMESTAMP','simnow()').replaceAll('cloud_id,operation) VALUES','cloud_id,operation,queued_at) VALUES').replaceAll("'UPSERT')","'UPSERT',simnow())").replaceAll("'DELETE')","'DELETE',simnow())"))
  // jak w aplikacji: wstawienie z cloud_id nadanym przez usługę też dostaje datę
  db.exec(`CREATE TRIGGER sim_${t}_stamp AFTER INSERT ON ${t} WHEN NEW.updated_at IS NULL AND NEW.cloud_id IS NOT NULL BEGIN UPDATE ${t} SET updated_at=simnow() WHERE id=NEW.id; END`)}
 db.exec("DELETE FROM sync_queue");db.transaction=fn=>()=>{db.exec('BEGIN');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}
 const S=createClaimsService(createSqliteStore(db),{now:()=>new Date().toISOString()}),conf={url:'https://x.supabase.co',key:'k',accessToken:'t',workshopId:W,deviceId:name,lastSync:'',syncCursorVersion:0,lastReceivedAt:'',lastFullSyncAt:''}
 const sync=async(full=false)=>{
  globalThis.fetch=async(url,o={})=>{try{const at=url.split('/claim-files/')[1];if(at&&o.method==='POST'){await server.putFile(decodeURIComponent(at),o.body);return new Response('{}')}if(at)return server.bytes.has(decodeURIComponent(at))?new Response(server.bytes.get(decodeURIComponent(at))):new Response('not found',{status:404});const r=await server.rest(url.replace(conf.url,''),o);return r===null?new Response(null,{status:204}):new Response(JSON.stringify(r))}catch(e){return new Response(JSON.stringify({message:e.message}),{status:400})}}
  let err=null,conf2=0;try{conf2=(await T.pushQueue(conf,db)).conflicts}catch(e){err=e}
  if(err)return err
  const {rows,cursor}=await T.pullRows(conf,db,full||conf2>0)
  db.exec("INSERT OR REPLACE INTO sync_meta VALUES('applying_remote','1')")
  try{for(const t of ORDER)for(const r of rows.filter(x=>x.entity_type===t))if(r.deleted_at)T.applyRemoteDeletion(db,t,r);else T.applyPayload(db,t,r.cloud_id,r.payload,r.updated_at)}finally{db.exec("INSERT OR REPLACE INTO sync_meta VALUES('applying_remote','0')")}
  Object.assign(conf,cursor);return null
 }
 const addFile=async(claimId,data)=>{const cloud_id=globalThis.crypto.randomUUID(),file_path=path.join(server.dir,`${name}-${cloud_id}.jpg`);fs.writeFileSync(file_path,data);return S.registerFile({claimId,file:{cloud_id,stage:'PRZED',name:'z.jpg',mime:'image/jpeg',file_path,size_bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')}})}
 return{name,kind:'pc',db,S,sync,addFile,files:()=>db.prepare('SELECT * FROM claim_files WHERE deleted_at IS NULL').all(),resolve:(id,keep)=>cloudSync.resolveClaimSignature({id,keep},{c:conf,db}),claim:()=>db.prepare("SELECT * FROM insurance_claims WHERE cloud_id='c1'").get(),docs:()=>db.prepare('SELECT * FROM claim_documents WHERE deleted_at IS NULL').all(),
  pays:()=>db.prepare('SELECT p.*,b.cloud_id booked FROM claim_payments p LEFT JOIN payments b ON b.id=p.payment_id WHERE p.deleted_at IS NULL').all(),books:()=>db.prepare('SELECT * FROM payments WHERE deleted_at IS NULL').all(),dropBook:id=>db.prepare('DELETE FROM payments WHERE id=?').run(id),orderId:n=>n,queue:()=>db.prepare('SELECT * FROM sync_queue').all()}
}
async function pwa(name,server){
 const c=await PwaCloudClient();c.session={access_token:'t',user:{id:W}};c.deviceId=name;c.request=async(p,o={})=>p.startsWith('/storage/')?server.dropFiles(JSON.parse(o.body).prefixes):server.rest(p,o);c.upload=async(_bucket,name,blob)=>{await server.putFile(name,Buffer.from(await blob.arrayBuffer()));return name};c.loaded=false
 const {api}=createPwaClaims(c,{getOrder:async id=>({...await c.get('orders',id),total:0,cost:0}),shareFile:async()=>{}})
 return{name,kind:'pwa',S:api,addFile:(claimId,data)=>api.addFile({claimId,stage:'PRZED',name:'z.jpg',bytes:new Uint8Array(data)}),files:()=>c.list('claim_files'),sync:async()=>{await c.sync(true);return null},claim:async()=>c.get('insurance_claims','c1'),docs:async()=>c.list('claim_documents'),
  pays:async()=>{const books=await c.list('payments');return(await c.list('claim_payments')).map(p=>({...p,booked:books.find(b=>b.id===p.payment_id)?.cloud_id||null}))},books:async()=>c.list('payments'),dropBook:id=>c.remove('payments',id),orderId:async n=>(await c.list('orders')).find(o=>o.cloud_id==='o'+n)?.id,queue:()=>[]}
}
export async function trial(seed,{steps=26,sameRole=false,photos=false,receivedAt=true,fullAtEnd=!receivedAt}={}){
 let s=seed*2654435761>>>0;const rnd=n=>{s^=s<<13;s>>>=0;s^=s>>>17;s^=s<<5;s>>>=0;return s%n}
 clock=RealDate.parse('2026-12-10T08:00:00.000Z');T.resetSyncClock();const server=await cloud(receivedAt);server.dir=fs.mkdtempSync(path.join(os.tmpdir(),'claims-sim-'));const tick=(n=1)=>{clock+=(1+rnd(90))*1000*n}
 await server.rest('/rest/v1/sync_records',{method:'POST',body:JSON.stringify([['customers','cu1',{name:'Jan'}],['vehicles','v1',{customer_cloud_id:'cu1',plate:'WE 1',make:'VW',model:'Golf'}],['orders','o1',{vehicle_cloud_id:'v1',title:'A',status:'NAPRAWA'}],['orders','o2',{vehicle_cloud_id:'v1',title:'B',status:'NAPRAWA'}],['insurance_claims','c1',{kind:'OC',status:'NAPRAWA',claim_no:'T/1',vehicle_cloud_id:'v1',customer_cloud_id:'cu1',settlement_method:'BEZGOTOWKOWA',injured_vat:'FULL',deadline_basis:'STANDARD',finding_decisions_json:'{}'}],['claim_documents','d1',{claim_cloud_id:'c1',type:'CESJA',title:'Cesja',body:'Treść 0',status:'DRAFT',signatures_json:'[]'}],...(photos?[1,2,3,4,5].map(n=>['claim_documents','r'+n,{claim_cloud_id:'c1',type:'RAPORT',title:'Raport '+n,body:'Raport',status:'DRAFT',signatures_json:'[]'}]):[])].map(([e,i,p])=>({workshop_id:W,entity_type:e,cloud_id:i,payload:p,updated_at:new Date().toISOString(),deleted_at:null,version:1,device_id:'seed'})))})
 tick();const D=[pc('A',server),pc('B',server),await pwa('P',server)],made=[],trace=[],bad=[];for(const d of D){const e=await d.sync(true);if(e)bad.push('start '+e.message)}
 const strokes=[Array.from({length:12},(_,i)=>[10*i,20+i])]
 for(let i=0;i<steps;i++){
  tick();const d=D[rnd(3)],k=photos?[0,0,55,55,60,60,60,80,80,80,97][rnd(11)]:rnd(100);let what='',e=null
  try{
   const c=await d.claim()
   if(k<34){what='sync';e=await d.sync();}
   else if(photos&&k<58){what='zdjęcie';await d.addFile(c.id,Buffer.from([255,216,255,224,seed&255,i,rnd(256)]))}
   else if(photos&&k<74){const f=await d.files();if(f.length){what='usuń zdjęcie';await d.S.removeFile({id:f[rnd(f.length)].id})}}
   else if(photos&&k<84){const open=(await d.docs()).filter(x=>x.type==='RAPORT'&&!x.content_hash);if(!open.length)continue;const x=open[rnd(open.length)];what='podpis raportu';await d.S.signDocument({id:x.id,role:'Warsztat',name:'R'+d.name+i,strokes});made.push({d:d.name,role:'Warsztat',name:'R'+d.name+i})}
   else if(k<50){const amount=100+i;what='wpłata '+amount;await d.S.addPayment({claimId:c.id,data:{amount,paid_at:'2026-12-01'}})}
   else if(k<59){const p=await d.pays();if(p.length){const x=p[rnd(p.length)];what='usuń wpłatę '+x.amount;await d.S.removePayment({id:x.id})}}
   else if(k<64){const p=await d.books();if(p.length){const x=p[rnd(p.length)];what='usuń w zleceniu '+x.amount;await d.dropBook(x.id)}}
   else if(k<74){const n=rnd(3);what='zlecenie '+n;await d.S.update({id:c.id,data:{order_id:n?await d.orderId(n):null}})}
   else if(k<84){const x=(await d.docs()).find(x=>x.cloud_id==='d1');what='szkic';await d.S.saveDocument({claimId:c.id,id:x.id,data:{type:'CESJA',title:'Cesja',body:`Treść ${d.name}${i}`}})}
   else{const x=(await d.docs()).find(x=>x.cloud_id==='d1'),role=sameRole?'Cedent':d.name==='B'?'Cesjonariusz':d.name==='A'?'Cedent':['Cedent','Cesjonariusz'][rnd(2)],name=d.name+i;what=`podpis ${role} ${name}`;await d.S.signDocument({id:x.id,role,name,strokes});made.push({d:d.name,role,name})}
  }catch(x){e=x}
  trace.push(`${d.name} ${what}${e?' ✗ '+e.message.slice(0,140):''}`)
 }
 for(let r=0;r<4;r++)for(const d of D){tick();const e=await d.sync(fullAtEnd&&r>1);if(e)trace.push(`koniec ${d.name} ✗ ${e.message.slice(0,200)}`),r===3&&bad.push(`kolejka ${d.name}: ${e.message.slice(0,160)}`)}
 // Niezmienniki
 const all=await server.rest('/rest/v1/sync_records?a=is.null'.replace('a=is.null','deleted_at=is.null')),live=t=>all.filter(r=>r.entity_type===t)
 const cp=live('claim_payments'),bk=live('payments'),order=live('insurance_claims')[0].payload.order_cloud_id||null
 for(const b of bk)if(!cp.some(p=>'claim-payment-'+p.cloud_id===b.cloud_id))bad.push('wpłata tylko w zleceniu '+b.payload.amount)
 const orders=new Set(bk.map(b=>b.payload.order_cloud_id));if(orders.size>1)bad.push('wpłaty w dwóch zleceniach');if(bk.length&&!orders.has(order))bad.push(`wpłaty w zleceniu ${[...orders]}, szkoda w ${order}`)
 const view=async d=>({pays:(await(d.kind==='pc'?d.pays().filter(p=>!p.payment_id||p.booked):(await d.S.get({id:(await d.claim()).id})).payments)).map(p=>p.amount).sort((a,b)=>a-b).join(),books:(await d.books()).map(b=>b.amount).sort((a,b)=>a-b).join(),order:d.kind==='pc'?d.db.prepare('SELECT o.cloud_id c FROM insurance_claims c JOIN orders o ON o.id=c.order_id').get()?.c||null:(await d.claim()).order_cloud_id||null})
 const v=[];for(const d of D)v.push(await view(d));if(new Set(v.map(x=>JSON.stringify(x))).size>1)bad.push('rozjazd urządzeń '+JSON.stringify(v))
 // Każde zdjęcie z podpisanego raportu: rekord, plik i suma zgodne z migawką, w chmurze i na każdym komputerze.
 const evidence=async(rows,label)=>{for(const x of rows.filter(x=>x.entity_type==='claim_documents'&&x.payload.content_hash))for(const f of JSON.parse(x.payload.snapshot_json).files){
  const row=rows.find(y=>y.entity_type==='claim_files'&&y.cloud_id===f.cloud_id)?.payload,data=row&&server.bytes.get(row.storage_path)
  if(!row||row.sha256!==f.sha256)bad.push(label+'brak zdjęcia podpisanego raportu w chmurze');else if(!data||createHash('sha256').update(data).digest('hex')!==f.sha256)bad.push(label+'brak pliku podpisanego raportu')
  for(const d of D.slice(0,2)){const mine=d.files().find(y=>y.cloud_id===f.cloud_id);if(!mine||mine.sha256!==f.sha256||!(mine.file_path&&fs.existsSync(mine.file_path))&&!mine.storage_path)bad.push(label+`brak zdjęcia raportu na ${d.name}`)}
 }}
 await evidence(all,'')
 const cloudDocs=new Map(live('claim_documents').map(x=>[x.cloud_id,x.payload])),cloudDoc=cloudDocs.get('d1'),held=D.flatMap(d=>d.queue().filter(q=>q.entity_type==='claim_documents'&&q.last_error).map(()=>d.name))
 const signs=j=>new Set((typeof j==='string'?JSON.parse(j||'[]'):j||[]).map(x=>x.name)),cs=new Set([...cloudDocs.values()].flatMap(x=>[...signs(x.signatures_json)]))
 for(const m of made){const d=D.find(d=>d.name===m.d);if(!cs.has(m.name)&&!(held.includes(m.d)&&(await d.docs()).some(x=>signs(x.signatures_json).has(m.name))))bad.push('zginął podpis '+m.name)}
 for(const n of new Set(held))for(const mine of D.find(d=>d.name===n).docs()){const other=cloudDocs.get(mine.cloud_id);if(!mine.content_hash||mine.content_hash!==other?.content_hash||mine.signatures_json===other.signatures_json)continue
  const theirs=JSON.parse(other.signatures_json);if(!JSON.parse(mine.signatures_json).some(x=>theirs.some(y=>y.role===x.role&&JSON.stringify(y)!==JSON.stringify(x))))bad.push('zbędny konflikt '+n)}
 for(const d of D){const q=d.queue().filter(q=>q.entity_type!=='claim_documents');if(q.length)bad.push(`kolejka ${d.name}: ${q.map(x=>x.entity_type+':'+x.last_error)}`)}
 for(const d of D.slice(0,2)){const r=d.docs().find(x=>x.cloud_id==='d1');if(!held.includes(d.name)&&r&&cloudDoc&&(r.body!==cloudDoc.body||r.status!==cloudDoc.status))bad.push(`dokument ${d.name} inny niż w chmurze (${r.status}/${cloudDoc.status}, ${r.body}/${cloudDoc.body})`)}
 // Użytkownik wybiera obowiązującą wersję: żaden podpis nie ginie, a kolejki się opróżniają.
 for(const d of D.slice(0,2)){tick();await d.sync();for(const id of CS.signatureConflicts(d.db)){tick();try{await d.resolve(id,rnd(2)?'LOCAL':'CLOUD')}catch(e){bad.push('wybór wersji: '+e.message)}}}
 if(held.length){
  for(let i=0;i<3;i++)for(const d of D){tick();const e=await d.sync(fullAtEnd&&i>0);if(e)bad.push(`po wyborze ${d.name}: ${e.message.slice(0,160)}`)}
  const final=await server.rest('/rest/v1/sync_records?deleted_at=is.null');await evidence(final,'po wyborze ');const docs=final.filter(r=>r.entity_type==='claim_documents').map(r=>r.payload),names=new Set(docs.flatMap(x=>[...signs(x.signatures_json)]))
  for(const m of made)if(!names.has(m.name))bad.push('po wyborze zginął podpis '+m.name)
  for(const d of D.slice(0,2)){if(d.queue().length)bad.push('po wyborze niepusta kolejka '+d.name+' '+d.queue()[0].last_error);const mine=d.docs().map(x=>x.content_hash+x.signatures_json+(x.superseded_at?'z':'')).sort().join(),theirs=docs.map(x=>(x.content_hash??null)+x.signatures_json+(x.superseded_at?'z':'')).sort().join();if(mine!==theirs)bad.push('po wyborze inne dokumenty '+d.name)}
  if(!docs.some(x=>x.content_hash&&!x.superseded_at))bad.push('żadna wersja nie obowiązuje')
 }
 D[0].db.close();D[1].db.close();await server.pg.close();fs.rmSync(server.dir,{recursive:true,force:true})
 return{bad,trace,held:held.length,made:made.length}
}
