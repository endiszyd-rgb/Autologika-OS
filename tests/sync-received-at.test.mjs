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

test('chmura sama nadaje chwilę przyjęcia, także przy starej dacie edycji',async()=>{
 const db=new PGlite()
 try{
  await db.exec(`create role anon;create role authenticated;create table public.sync_records(id bigint generated always as identity primary key,workshop_id uuid not null,entity_type text,cloud_id text,payload jsonb,updated_at timestamptz,deleted_at timestamptz,version bigint default 1,device_id text);
   insert into sync_records(workshop_id,entity_type,cloud_id,updated_at) values('${W}','orders','stary','2026-01-01')`)
  await db.exec(sql);await db.exec(sql)
  assert.equal((await db.query('select received_at from sync_records')).rows[0].received_at.toISOString(),'1970-01-01T00:00:00.000Z','powtórzenie migracji nie rusza istniejących wierszy')
  const before=(await db.query('select sync_clock() t')).rows[0].t
  await db.query(`insert into sync_records(workshop_id,entity_type,cloud_id,updated_at,received_at) values('${W}','orders','offline','2026-01-01','2020-01-01')`)
  const row=(await db.query("select * from sync_records where cloud_id='offline'")).rows[0]
  assert.ok(row.received_at>=before,'data podana przez urządzenie jest ignorowana');assert.equal(row.updated_at.getUTCFullYear(),2026)
  await db.exec("update sync_records set payload='{}' where cloud_id='stary'")
  assert.ok((await db.query("select received_at from sync_records where cloud_id='stary'")).rows[0].received_at>=before)
  await db.exec('set role anon');await assert.rejects(db.query('select public.sync_clock()'),/permission denied/);await db.exec('reset role;set role authenticated');await db.query('select public.sync_clock()')
 }finally{await db.close()}
 assert.ok(read('../cloud_schema_supabase.sql').includes(sql.trim()),'schemat kopiowany z aplikacji zawiera tę samą migrację')
})

const conf={url:'https://x.supabase.co',key:'k',accessToken:'t',workshopId:W}
function local(pending=0){const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE sync_queue(id INTEGER PRIMARY KEY)');for(let i=0;i<pending;i++)db.exec('INSERT INTO sync_queue DEFAULT VALUES');return db}
function network(clock,rows=()=>[]){const calls=[];globalThis.fetch=async url=>{const route=url.replace(conf.url,'');calls.push(route);if(route.includes('/rpc/'))return clock?new Response(JSON.stringify(clock)):new Response(JSON.stringify({code:'PGRST202',message:'Could not find the function public.sync_clock without parameters in the schema cache'}),{status:404});return new Response(JSON.stringify(rows(new URL(url).searchParams)))};T.resetSyncClock();return calls}
const settled=()=>({...conf,lastSync:'2026-12-10T11:00:00.000Z',syncCursorVersion:2,lastFullSyncAt:new Date().toISOString()})

test('komputer przechodzi na kursor chwili przyjęcia przez jedno pełne pobranie',async()=>{
 let calls=network('2026-12-10T12:00:00.5+00:00');const first=await T.pullRows(settled(),local())
 assert.doesNotMatch(calls[1],/received_at=/);assert.equal(first.cursor.lastReceivedAt,'2026-12-10T12:00:00.500Z');assert.equal(first.cursor.lastSync,'2026-12-10T11:00:00.000Z','puste pobranie nie cofa daty')
 calls=network('2026-12-10T12:01:00+00:00');await T.pullRows({...settled(),...first.cursor},local(3))
 assert.equal(new URL(calls[1],conf.url).searchParams.get('received_at'),'gte.2026-12-10T11:59:00.500Z','zakładka obejmuje zapisy zatwierdzone chwilę po odczycie zegara')
})

test('niewysłane zmiany odkładają przejście na nowy kursor',async()=>{
 const calls=network('2026-12-10T12:00:00+00:00'),r=await T.pullRows(settled(),local(1))
 assert.match(calls[1],/updated_at=gte/);assert.equal(r.cursor.lastReceivedAt,'')
})

test('chmura bez migracji działa jak dotąd i nie jest odpytywana o zegar za każdym razem',async()=>{
 const calls=network('',()=>[{updated_at:'2026-12-10T11:30:00.000Z'}]),a=await T.pullRows(settled(),local());await T.pullRows(settled(),local())
 assert.equal(calls.filter(x=>x.includes('/rpc/')).length,1);assert.match(calls[1],/updated_at=gte\.2026-12-10T11%3A00/);assert.equal(a.cursor.lastSync,'2026-12-10T11:30:00.000Z');assert.equal(a.cursor.lastReceivedAt,'')
 globalThis.fetch=async()=>new Response('awaria',{status:503});T.resetSyncClock();await assert.rejects(T.pullRows(settled(),local()),/503/,'zwykły błąd sieci nie udaje braku migracji')
})

test('zmiana rekordu między stronami nie gubi innego rekordu',async()=>{
 const rows=Array.from({length:2500},(_,i)=>({id:i+1,cloud_id:'r'+(i+1),at:0}));let page=0
 const got=await T.fetchReceivedPages(W,'',async route=>{const q=new URL(route,conf.url).searchParams;assert.equal(q.get('order'),'id.asc');const out=rows.filter(r=>r.id>Number(q.get('id').slice(3))).slice(0,1000);rows[page*10].at=++page;return out})
 assert.equal(new Set(got.map(r=>r.id)).size,2500)
})

// Zwykła synchronizacja przyrostowa, bez pełnego pobrania na koniec. Na starym kursorze te przebiegi się rozjeżdżały.
for(const seed of [1,3,5,6])test(`spóźnione zmiany offline docierają do każdego komputera, przebieg ${seed}`,async()=>{const r=await trial(seed);assert.deepEqual(r.bad,[],r.trace.join('\n'))})
