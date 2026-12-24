import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {PGlite} from '@electric-sql/pglite'
const read=path=>readFile(new URL(path,import.meta.url),'utf8')
const signEntry=role=>({role,name:'Test',at:'2026-12-01T10:00:00Z',strokes:[Array.from({length:8},(_,i)=>[i*5,i*3])]})

const SCHEMA=`create role anon;create role authenticated;create schema auth;create schema storage;
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
   create table storage.objects(id bigint generated always as identity primary key,bucket_id text,name text);alter table storage.objects enable row level security;
   create function storage.foldername(name text) returns text[] language sql immutable as $$select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1]$$;
   create table sync_records(id bigint generated always as identity primary key,workshop_id uuid not null,entity_type text not null,cloud_id text not null,payload jsonb not null default '{}',updated_at timestamptz not null default now(),deleted_at timestamptz,version bigint not null default 1,device_id text,unique(workshop_id,entity_type,cloud_id));
   alter table sync_records enable row level security;create policy own on sync_records to authenticated using(workshop_id=auth.uid()) with check(workshop_id=auth.uid());
   grant usage on schema public,auth,storage to authenticated;grant select,insert,update,delete on sync_records,storage.objects to authenticated;grant usage,select on all sequences in schema public,storage to authenticated;`

test('migracja szkód: prywatny zasobnik, RLS, walidacja i dziennik zmian',async()=>{
 const db=new PGlite(),a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002'
 try{
  await db.exec(SCHEMA)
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
  const doc={claim_cloud_id:'c1',type:'CESJA',title:'Cesja',body:'A',status:'DRAFT',signatures_json:'[]'},sign1=signEntry('Cedent'),sign2=signEntry('Cesjonariusz')
  await put('claim_documents','doc',doc)
  const part={...doc,status:'PARTIAL',content_hash:'h',snapshot_json:'{}',signatures_json:JSON.stringify([sign1])}
  await put('claim_documents','doc',part)
  const signed={...part,status:'SIGNED',signatures_json:JSON.stringify([sign1,sign2])}
  await put('claim_documents','doc',signed);await put('claim_documents','doc',signed)
  await assert.rejects(put('claim_documents','doc',{...signed,body:'B'}),/niezmienny/)
  await assert.rejects(put('claim_documents','doc',{...signed,status:'DRAFT',signatures_json:'[]'}),/zachowac podpis/)
  await assert.rejects(put('claim_documents','doc',part),/istniejacego podpisu/)
  await assert.rejects(put('claim_documents','doc',{...signed,signatures_json:JSON.stringify([{...sign1,name:'Inny'},sign2])}),/istniejacego podpisu/)
  await assert.rejects(put('claim_documents','doc',{...signed,signatures_json:JSON.stringify([sign1,sign1])}),/powtorzony podpis/)
  await assert.rejects(put('claim_documents','doc',{...signed,status:'PARTIAL'}),/status podpisu/)
  await assert.rejects(put('claim_documents','doc',{...part,status:'SIGNED'}),/status podpisu/)
  await assert.rejects(put('claim_documents','doc',{...doc,type:'ODBIOR',status:'SIGNED',content_hash:'h',snapshot_json:'{}',signatures_json:JSON.stringify([signEntry('Upoważniający')])}),/niezmienny/)
  await db.query('insert into sync_records(workshop_id,entity_type,cloud_id,payload) values($1,$2,$3,$4)',[a,'orders','o1','{}']) // inne moduły bez zmian
  const log=(await db.query('select entity_type,action,changed_fields,claim_cloud_id from claim_audit_log order by id')).rows
  assert.deepEqual(log.slice(0,2).map(r=>[r.action,r.changed_fields]),[['INSERT',[]],['UPDATE',['status']]]);assert.ok(log.every(r=>r.claim_cloud_id==='c1'));assert.ok(!JSON.stringify(log).includes('Jan Testowy'))
  await assert.rejects(db.query('delete from claim_audit_log'),/permission denied/);await assert.rejects(db.query("insert into claim_audit_log(workshop_id,entity_type,cloud_id,action) values($1,'x','x','INSERT')",[a]),/permission denied/)
  await db.query("insert into storage.objects(bucket_id,name) values('claim-files',$1)",[`${a}/c1/x.jpg`]);await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values('claim-files',$1)",[`${b}/c1/x.jpg`]),/row-level security/)
  await as(b);for(const table of ['sync_records','claim_audit_log','storage.objects'])assert.equal((await db.query(`select count(*)::int n from ${table}`)).rows[0].n,0,table)
 }finally{await db.close()}
})

test('podpis chroni zdjęcia w chmurze: usunięcie, podmiana i wyścig w obu kolejnościach',async()=>{
 const db=new PGlite(),a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002'
 try{
  await db.exec(SCHEMA);const sql=await read('../supabase/migrations/20261222_insurance_claims.sql');await db.exec(sql);await db.exec(sql)
  const as=async who=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[who]);await db.exec('set role authenticated')};await as(a)
  // Dokładnie taki zapis, jaki wysyła PC i PWA: upsert całego rekordu z polem deleted_at.
  const put=(type,id,payload,{deleted=null,at='2026-12-01T10:00:00Z'}={})=>db.query('insert into sync_records(workshop_id,entity_type,cloud_id,payload,updated_at,deleted_at,device_id) values($1,$2,$3,$4,$5,$6,$7) on conflict(workshop_id,entity_type,cloud_id) do update set payload=excluded.payload,updated_at=excluded.updated_at,deleted_at=excluded.deleted_at',[a,type,id,JSON.stringify(payload),at,deleted,'test'])
  const row=async id=>(await db.query('select * from sync_records where cloud_id=$1',[id])).rows[0],path=id=>`${a}/c1/${id}-foto.jpg`,file=(id,x={})=>({claim_cloud_id:'c1',stage:'PRZED',mime:'image/jpeg',sha256:'s-'+id,storage_path:path(id),...x})
  const sign=(id,files)=>put('claim_documents',id,{claim_cloud_id:'c1',type:'RAPORT',title:'R',body:'B',content_hash:'h-'+id,status:'SIGNED',signatures_json:JSON.stringify([signEntry('Warsztat')]),snapshot_json:JSON.stringify({files:files.map(cloud_id=>({cloud_id,sha256:'s-'+cloud_id,mime:'image/jpeg'}))})})
  const drop=async name=>(await db.query("delete from storage.objects where bucket_id='claim-files' and name=$1 returning name",[name])).rows.length,add=name=>db.query("insert into storage.objects(bucket_id,name) values('claim-files',$1)",[name])
  await put('insurance_claims','c1',{kind:'OC',status:'NAPRAWA'});for(const id of ['f1','f2','f3']){await put('claim_files',id,file(id));await add(path(id))}
  await sign('d1',['f1'])
  // 1. Podpis był pierwszy, usunięcie z urządzenia offline przychodzi później (także z zegarem ustawionym do przodu).
  const future='2030-01-01T00:00:00Z';await put('claim_files','f1',file('f1',{deleted_at:future,ocr_text:null}),{deleted:future,at:future});let f1=await row('f1')
  assert.equal(f1.deleted_at,null);assert.equal(f1.payload.deleted_at,null);assert.equal(f1.payload.storage_path,path('f1'));assert.ok(new Date(f1.updated_at)>new Date(future),'nowsza data wymusza ponowne pobranie')
  await db.query("update sync_records set deleted_at=now() where cloud_id='f1'");assert.equal((await row('f1')).deleted_at,null,'PATCH z PWA')
  // 2. Podmiana wskazania i samego obiektu.
  await put('claim_files','f1',file('f1',{storage_path:`${a}/c1/inny.jpg`,sha256:'x',stage:'PO',note:'opis'}));f1=await row('f1');assert.equal(f1.payload.storage_path,path('f1'));assert.equal(f1.payload.sha256,'s-f1');assert.equal(f1.payload.note,'opis')
  assert.equal(await drop(path('f1')),0);assert.equal((await db.query("update storage.objects set name=name where name=$1 returning name",[path('f1')])).rows.length,0)
  await assert.rejects(db.query("update sync_records set cloud_id='zmiana' where cloud_id='f1'"),/identyfikatora/);await assert.rejects(put('claim_files','f1',file('f1',{claim_cloud_id:'c2'})),/innej szkody/)
  // 3. Twarde kasowanie i kasowanie dokumentu lub całej szkody.
  for(const id of ['f1','d1','c1']){await assert.rejects(db.query('delete from sync_records where cloud_id=$1',[id]),/w aktach szkody/);await db.query('update sync_records set deleted_at=now() where cloud_id=$1',[id]);assert.equal((await row(id)).deleted_at,null,id)}
  // 4. Usunięcie dotarło pierwsze, podpis z drugiego komputera dopiero potem.
  const now=new Date().toISOString();await put('claim_files','f2',file('f2',{deleted_at:now}),{deleted:now,at:now});assert.ok((await row('f2')).deleted_at);assert.equal(await drop(path('f2')),0,'obiekt czeka na możliwy podpis')
  await sign('d2',['f2']);const f2=await row('f2');assert.equal(f2.deleted_at,null);assert.equal(f2.payload.deleted_at,null);assert.ok(new Date(f2.updated_at)>new Date(now))
  // 5. Zdjęcie bez podpisu: rekord znika od razu, obiekt po 30 dniach.
  await put('claim_files','f3',file('f3'),{deleted:now});assert.ok((await row('f3')).deleted_at);assert.equal(await drop(path('f3')),0)
  await db.query("update sync_records set deleted_at=now()-interval '31 days' where cloud_id='f3'");assert.equal(await drop(path('f3')),1)
  // 6. Nieczytelna migawka chroni wszystkie pliki szkody, obce konto nic nie widzi, administrator może usunąć całość.
  await put('claim_files','f4',file('f4'));await add(path('f4'))
  await assert.rejects(put('claim_documents','d3',{claim_cloud_id:'c1',type:'RAPORT',status:'SIGNED',signatures_json:JSON.stringify([signEntry('Warsztat')]),content_hash:'h',snapshot_json:'{uszkodzone'}),/nieczytelna migawka/)
  await put('claim_files','f4',file('f4',{sha256:'changed'}))
  await assert.rejects(sign('d4',['f4']),/suma kontrolna/)
  assert.equal((await db.query("update storage.objects set name=name where name=$1 returning name",[path('f4')])).rows.length,0,'obiekt jest niezmienny również przed podpisem')
  await put('claim_files','f5',file('f5'));await assert.rejects(sign('d5',['f5']),/nie jest dostepne/)
  await as(b);assert.equal(await drop(path('f1')),0);assert.equal((await db.query("update sync_records set deleted_at=now() returning id")).rows.length,0)
  await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub','',false)");await db.query('delete from sync_records where workshop_id=$1',[a]);assert.equal((await db.query('select count(*)::int n from sync_records')).rows[0].n,0)
 }finally{await db.close()}
})

test('wpłata w zleceniu nigdy nie zostaje bez wpłaty w szkodzie, w żadnej kolejności zapisów',async()=>{
 const db=new PGlite(),a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002'
 try{
  await db.exec(SCHEMA);await db.exec(await read('../supabase/migrations/20261222_insurance_claims.sql'));await db.query("select set_config('request.jwt.claim.sub',$1,false)",[a]);await db.exec('set role authenticated')
  const put=(rows)=>db.query(`insert into sync_records(workshop_id,entity_type,cloud_id,payload,updated_at,deleted_at) values ${rows.map((_,i)=>`($${i*6+1},$${i*6+2},$${i*6+3},$${i*6+4},$${i*6+5},$${i*6+6})`).join(',')} on conflict(workshop_id,entity_type,cloud_id) do update set payload=excluded.payload,updated_at=excluded.updated_at,deleted_at=excluded.deleted_at`,rows.flatMap(([type,id,payload,hour,gone])=>[a,type,id,JSON.stringify(payload),`2026-12-01T${hour}:00:00Z`,gone?`2026-12-01T${hour}:00:00Z`:null]))
  const live=async id=>(await db.query("select entity_type from sync_records where deleted_at is null and cloud_id in ($1,$2) order by 1",[id,'claim-payment-'+id])).rows.map(r=>r.entity_type),p={claim_cloud_id:'c1',amount:700,payee:'WORKSHOP'},linked=id=>({...p,payment_cloud_id:'claim-payment-'+id}),money={order_cloud_id:'o1',amount:700}
  await put([['insurance_claims','c1',{kind:'OC',status:'WYPLATA'},'08']]);for(const id of ['p1','p2','p3','p4'])await put([['claim_payments',id,p,'08']])
  // telefon księguje jednym zapisem, potem komputer offline usuwa wpłatę, o której zaksięgowaniu nie wie
  await put([['payments','claim-payment-p1',money,'10'],['claim_payments','p1',linked('p1'),'10']]);assert.deepEqual(await live('p1'),['claim_payments','payments']);await put([['claim_payments','p1',p,'12',true]]);assert.deepEqual(await live('p1'),[])
  // odwrotnie: usunięcie pierwsze, a komputer dosyła samo księgowanie
  await put([['claim_payments','p2',p,'09',true]]);await put([['payments','claim-payment-p2',money,'10']]);assert.deepEqual(await live('p2'),[])
  // zapis zbiorczy z telefonu po usunięciu przywraca obie strony naraz
  await put([['claim_payments','p3',p,'09',true]]);await put([['payments','claim-payment-p3',money,'10'],['claim_payments','p3',linked('p3'),'10']]);assert.deepEqual(await live('p3'),['claim_payments','payments'])
  // zwykłe płatności i cudze konto pozostają nietknięte
  await put([['payments','p4',money,'10']]);await put([['claim_payments','p4',p,'12',true]]);assert.equal((await db.query("select count(*)::int n from sync_records where entity_type='payments' and cloud_id='p4' and deleted_at is null")).rows[0].n,1)
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[b]);assert.equal((await db.query('select count(*)::int n from sync_records')).rows[0].n,0)
 }finally{await db.close()}
})

test('powiązanie ze zleceniem: zaksięgowana wpłata trzyma zlecenie, a usunięcie działa z obu stron',async()=>{
 const db=new PGlite(),a='00000000-0000-4000-8000-000000000001'
 try{
  await db.exec(SCHEMA);const sql=await read('../supabase/migrations/20261222_insurance_claims.sql');await db.exec(sql);await db.exec(sql)
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[a]);await db.exec('set role authenticated')
  const put=(type,id,payload,gone=null)=>db.query('insert into sync_records(workshop_id,entity_type,cloud_id,payload,deleted_at,device_id) values($1,$2,$3,$4,$5,$6) on conflict(workshop_id,entity_type,cloud_id) do update set payload=excluded.payload,deleted_at=excluded.deleted_at,device_id=excluded.device_id,version=sync_records.version+1',[a,type,id,JSON.stringify(payload),gone,'PC'])
  const row=async(type,id)=>(await db.query('select payload,deleted_at,device_id from sync_records where entity_type=$1 and cloud_id=$2',[type,id])).rows[0],claim=(id,order)=>put('insurance_claims',id,{kind:'OC',status:'NAPRAWA',order_cloud_id:order})
  const pay=(id,claimId,booked)=>put('claim_payments',id,{claim_cloud_id:claimId,amount:100,payment_cloud_id:booked?'claim-payment-'+id:null}),book=(id,order)=>put('payments','claim-payment-'+id,{order_cloud_id:order,amount:100})
  await claim('c1','o1');await claim('c1','o2');assert.equal((await row('insurance_claims','c1')).payload.order_cloud_id,'o2','bez wpłat powiązanie można zmienić')
  await book('p1','o2');await pay('p1','c1',true)
  for(const order of ['o1',null]){await claim('c1',order);const c=await row('insurance_claims','c1');assert.equal(c.payload.order_cloud_id,'o2');assert.equal(c.device_id,'cloud','telefon ma zauważyć cudzą zmianę')}
  // Drugie urządzenie zaksięgowało swoją wpłatę w innym zleceniu, bez względu na kolejność zapisów.
  await book('p2','o1');await pay('p2','c1',true);assert.equal((await row('payments','claim-payment-p2')).payload.order_cloud_id,'o2')
  await pay('p3','c1',true);await book('p3','o1');assert.equal((await row('payments','claim-payment-p3')).payload.order_cloud_id,'o2')
  // Odpięta szkoda wraca do zlecenia z wpłatą, chyba że zajęła je inna szkoda.
  await claim('c2',null);await book('p4','o4');await pay('p4','c2',true);assert.equal((await row('insurance_claims','c2')).payload.order_cloud_id,'o4')
  await claim('c3',null);await book('p5','o4');await pay('p5','c3',true);assert.equal((await row('insurance_claims','c3')).payload.order_cloud_id,null)
  // Usunięcie w zleceniu usuwa wpłatę szkody, a potem powiązanie znów można zmienić. Zwykłe płatności bez zmian.
  await put('payments','zwykla',{order_cloud_id:'o9',amount:5});await claim('c1','o2');assert.equal((await row('payments','zwykla')).payload.order_cloud_id,'o9')
  for(const id of ['p1','p2','p3'])await put('payments','claim-payment-'+id,{order_cloud_id:'o2',amount:100},'2026-12-02T10:00:00Z')
  for(const id of ['p1','p2','p3'])assert.ok((await row('claim_payments',id)).deleted_at,id)
  await claim('c1','o1');assert.equal((await row('insurance_claims','c1')).payload.order_cloud_id,'o1')
 }finally{await db.close()}
})
