import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createRequire} from 'node:module'
import {PGlite} from '@electric-sql/pglite'
import {trial} from './fixtures/claims-devices.mjs'
const require=createRequire(import.meta.url),{DatabaseSync}=require('node:sqlite')
const T=require('../electron/cloud-sync.cjs')._testing
const read=path=>fs.readFileSync(new URL(path,import.meta.url),'utf8')
const W='00000000-0000-4000-8000-000000000001',sql=read('../supabase/migrations/20261225_sync_received_at.sql')

test('chmura numeruje zapisy sama, także przy starej dacie edycji',async()=>{
 const db=new PGlite(),xid=async id=>Number((await db.query('select received_xid x from sync_records where cloud_id=$1',[id])).rows[0].x),cursor=async()=>Number((await db.query('select public.sync_cursor() x')).rows[0].x)
 try{
  await db.exec(`create role anon;create role authenticated;create table public.sync_records(id bigint generated always as identity primary key,workshop_id uuid not null,entity_type text,cloud_id text,payload jsonb,updated_at timestamptz,deleted_at timestamptz,version bigint default 1,device_id text);
   insert into sync_records(workshop_id,entity_type,cloud_id,updated_at) values('${W}','orders','stary','2026-01-01')`)
  await db.exec(sql);await db.exec(sql)
  assert.equal(await xid('stary'),0,'powtórzenie migracji nie rusza istniejących wierszy')
  const before=await cursor()
  await db.query(`insert into sync_records(workshop_id,entity_type,cloud_id,updated_at,received_xid) values('${W}','orders','offline','2026-01-01',1)`)
  assert.ok(await xid('offline')>=before,'numer podany przez urządzenie jest ignorowany')
  const after=await cursor();assert.ok(after>await xid('offline'),'zatwierdzony zapis nie wraca w następnym pobraniu')
  await db.exec("update sync_records set payload='{}' where cloud_id='stary'");assert.ok(await xid('stary')>=after)
  await db.exec('set role anon');await assert.rejects(cursor(),/permission denied/);await db.exec('reset role;set role authenticated');await cursor()
 }finally{await db.close()}
 assert.ok(read('../cloud_schema_supabase.sql').includes(sql.trim()),'schemat kopiowany z aplikacji zawiera tę samą migrację')
})

const conf={url:'https://x.supabase.co',key:'k',accessToken:'t',workshopId:W}
function local(pending=0){const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE sync_queue(id INTEGER PRIMARY KEY)');for(let i=0;i<pending;i++)db.exec('INSERT INTO sync_queue DEFAULT VALUES');return db}
function network(cursor,rows=()=>[]){const calls=[];globalThis.fetch=async url=>{const route=url.replace(conf.url,'');calls.push(route);if(route.includes('/rpc/'))return cursor?new Response(JSON.stringify(cursor)):new Response(JSON.stringify({code:'PGRST202',message:'Could not find the function public.sync_cursor without parameters in the schema cache'}),{status:404});return new Response(JSON.stringify(rows(new URL(url).searchParams)))};T.resetReceiveCursor();return calls}
const settled=()=>({...conf,lastSync:'2026-12-10T11:00:00.000Z',syncCursorVersion:2,lastFullSyncAt:new Date().toISOString()})

test('komputer przechodzi na nowy kursor przez jedno pełne pobranie',async()=>{
 let calls=network(700);const first=await T.pullRows(settled(),local())
 assert.doesNotMatch(calls[1],/received_xid=/);assert.equal(first.cursor.receiveCursor,700);assert.equal(first.cursor.lastSync,'2026-12-10T11:00:00.000Z','puste pobranie nie cofa daty')
 calls=network(705);const second=await T.pullRows({...settled(),...first.cursor},local(3))
 assert.equal(new URL(calls[1],conf.url).searchParams.get('received_xid'),'gte.700');assert.equal(second.cursor.receiveCursor,705)
})

test('baza odtworzona z kopii ma niższe numery, więc komputer pobiera całość',async()=>{
 const calls=network(40),r=await T.pullRows({...settled(),receiveCursor:700},local(1))
 assert.doesNotMatch(calls[1],/received_xid=|updated_at=/);assert.equal(r.cursor.receiveCursor,40)
})

// Model bazy z RV-57: zapis z transakcji otwartej przez wiele cykli, między którymi zapisują i zatwierdzają inni.
test('zapis z długiej transakcji trafia do pierwszego pobrania po zatwierdzeniu',async()=>{
 const db={next:100,open:new Set(),rows:[]},begin=()=>{const xid=db.next++;db.open.add(xid);return xid},commit=(xid,cloud_id)=>{db.open.delete(xid);db.rows.push({id:db.rows.length+1,cloud_id,received_xid:xid,updated_at:'2026-01-01T00:00:00Z'})}
 globalThis.fetch=async url=>{const u=new URL(url);if(u.pathname.includes('/rpc/'))return new Response(String(Math.min(db.next,...db.open)));const from=Number(u.searchParams.get('received_xid')?.slice(4)||0);return new Response(JSON.stringify(db.rows.filter(r=>r.received_xid>=from)))}
 T.resetReceiveCursor();let c=settled();const pull=async()=>{const r=await T.pullRows(c,local());c={...c,...r.cursor};return r.rows.map(x=>x.cloud_id)}
 await pull();const slow=begin()
 for(let i=0;i<5;i++){commit(begin(),'inny'+i);assert.ok((await pull()).includes('inny'+i))}
 commit(slow,'długi');assert.ok((await pull()).includes('długi'));assert.deepEqual(await pull(),[],'potem kursor rusza dalej i nic nie pobiera się w kółko')
})

test('niewysłane zmiany odkładają przejście na nowy kursor',async()=>{
 const calls=network(700),r=await T.pullRows(settled(),local(1))
 assert.match(calls[1],/updated_at=gte/);assert.equal(r.cursor.receiveCursor,0)
})

test('chmura bez migracji działa jak dotąd i nie jest odpytywana o kursor za każdym razem',async()=>{
 const calls=network(0,()=>[{updated_at:'2026-12-10T11:30:00.000Z'}]),a=await T.pullRows(settled(),local());await T.pullRows(settled(),local())
 assert.equal(calls.filter(x=>x.includes('/rpc/')).length,1);assert.match(calls[1],/updated_at=gte\.2026-12-10T11%3A00/);assert.equal(a.cursor.lastSync,'2026-12-10T11:30:00.000Z');assert.equal(a.cursor.receiveCursor,0)
 globalThis.fetch=async()=>new Response('awaria',{status:503});T.resetReceiveCursor();await assert.rejects(T.pullRows(settled(),local()),/503/,'zwykły błąd sieci nie udaje braku migracji')
})

test('zmiana rekordu między stronami nie gubi innego rekordu',async()=>{
 const rows=Array.from({length:2500},(_,i)=>({id:i+1,cloud_id:'r'+(i+1),at:0}));let page=0
 const got=await T.fetchReceivedPages(W,'',async route=>{const q=new URL(route,conf.url).searchParams;assert.equal(q.get('order'),'id.asc');const out=rows.filter(r=>r.id>Number(q.get('id').slice(3))).slice(0,1000);rows[page*10].at=++page;return out})
 assert.equal(new Set(got.map(r=>r.id)).size,2500)
})

// Zwykła synchronizacja przyrostowa, bez pełnego pobrania na koniec. Na starym kursorze te przebiegi się rozjeżdżały.
for(const seed of [1,3,5,6])test(`spóźnione zmiany offline docierają do każdego komputera, przebieg ${seed}`,async()=>{const r=await trial(seed);assert.deepEqual(r.bad,[],r.trace.join('\n'))})
