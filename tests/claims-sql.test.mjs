import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {PGlite} from '@electric-sql/pglite'
const read=path=>readFile(new URL(path,import.meta.url),'utf8')

test('migracja szkód: prywatny zasobnik, RLS, walidacja i dziennik zmian',async()=>{
 const db=new PGlite(),a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002'
 try{
  await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
   create table storage.objects(id bigint generated always as identity primary key,bucket_id text,name text);alter table storage.objects enable row level security;
   create function storage.foldername(name text) returns text[] language sql immutable as $$select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1]$$;
   create table sync_records(id bigint generated always as identity primary key,workshop_id uuid not null,entity_type text not null,cloud_id text not null,payload jsonb not null default '{}',updated_at timestamptz not null default now(),deleted_at timestamptz,version bigint not null default 1,device_id text,unique(workshop_id,entity_type,cloud_id));
   alter table sync_records enable row level security;create policy own on sync_records to authenticated using(workshop_id=auth.uid()) with check(workshop_id=auth.uid());
   grant usage on schema public,auth,storage to authenticated;grant select,insert,update,delete on sync_records,storage.objects to authenticated;grant usage,select on all sequences in schema public,storage to authenticated;`)
  const sql=await read('../supabase/migrations/20261222_insurance_claims.sql');await db.exec(sql);await db.exec(sql) // powtarzalna
  assert.ok((await read('../cloud_schema_supabase.sql')).includes(sql.trim()),'schemat kopiowany z aplikacji zawiera tę samą migrację')
  const bucket=(await db.query("select public,file_size_limit from storage.buckets where id='claim-files'")).rows[0];assert.equal(bucket.public,false);assert.equal(Number(bucket.file_size_limit),26214400)
  const as=async who=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[who]);await db.exec('set role authenticated')}
  const put=(type,id,payload,who=a)=>db.query('insert into sync_records(workshop_id,entity_type,cloud_id,payload,device_id) values($1,$2,$3,$4,$5) on conflict(workshop_id,entity_type,cloud_id) do update set payload=excluded.payload,version=sync_records.version+1',[who,type,id,JSON.stringify(payload),'test'])
  await as(a)
  await put('insurance_claims','c1',{kind:'OC',status:'PRZYJETA',injured_name:'Jan Testowy'});await put('insurance_claims','c1',{kind:'OC',status:'ZGLOSZONA',injured_name:'Jan Testowy'})
  await assert.rejects(put('insurance_claims','c2',{kind:'OC',status:'COKOLWIEK'}),/status/)
  await assert.rejects(put('claim_damages','d1',{zone:'MASKA'}),/powiazania/)
  await assert.rejects(put('claim_files','f1',{claim_cloud_id:'c1',storage_path:`${b}/c1/x.jpg`}),/nalezec/)
  await put('claim_files','f1',{claim_cloud_id:'c1',storage_path:`${a}/c1/x.jpg`})
  await put('claim_documents','doc',{claim_cloud_id:'c1',title:'Cesja',body:'A',content_hash:'h',snapshot_json:'{}'});await put('claim_documents','doc',{claim_cloud_id:'c1',title:'Cesja',body:'A',content_hash:'h',snapshot_json:'{}',signatures_json:'[1,2]'})
  await assert.rejects(put('claim_documents','doc',{claim_cloud_id:'c1',title:'Cesja',body:'B',content_hash:'h',snapshot_json:'{}'}),/niezmienny/)
  await db.query('insert into sync_records(workshop_id,entity_type,cloud_id,payload) values($1,$2,$3,$4)',[a,'orders','o1','{}']) // inne moduły bez zmian
  const log=(await db.query('select entity_type,action,changed_fields,claim_cloud_id from claim_audit_log order by id')).rows
  assert.deepEqual(log.slice(0,2).map(r=>[r.action,r.changed_fields]),[['INSERT',[]],['UPDATE',['status']]]);assert.ok(log.every(r=>r.claim_cloud_id==='c1'));assert.ok(!JSON.stringify(log).includes('Jan Testowy'))
  await assert.rejects(db.query('delete from claim_audit_log'),/permission denied/);await assert.rejects(db.query("insert into claim_audit_log(workshop_id,entity_type,cloud_id,action) values($1,'x','x','INSERT')",[a]),/permission denied/)
  await db.query("insert into storage.objects(bucket_id,name) values('claim-files',$1)",[`${a}/c1/x.jpg`]);await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values('claim-files',$1)",[`${b}/c1/x.jpg`]),/row-level security/)
  await as(b);for(const table of ['sync_records','claim_audit_log','storage.objects'])assert.equal((await db.query(`select count(*)::int n from ${table}`)).rows[0].n,0,table)
 }finally{await db.close()}
})
