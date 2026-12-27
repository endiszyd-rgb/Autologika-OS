-- Autologika Cloud 0.18 â€” Auth + RLS, wariant jedno-konto = jeden warsztat.
-- Uruchom w Supabase SQL Editor przed podÅ‚Ä…czeniem aplikacji.

create table if not exists public.sync_records (
  id bigint generated always as identity primary key,
  workshop_id uuid not null,
  entity_type text not null,
  cloud_id text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version bigint not null default 1,
  device_id text,
  unique(workshop_id, entity_type, cloud_id)
);
create index if not exists sync_records_updated_idx on public.sync_records(workshop_id,updated_at);
create index if not exists sync_records_entity_idx on public.sync_records(workshop_id,entity_type,cloud_id);

alter table public.sync_records enable row level security;

drop policy if exists "autologika_select_own" on public.sync_records;
drop policy if exists "autologika_insert_own" on public.sync_records;
drop policy if exists "autologika_update_own" on public.sync_records;
drop policy if exists "autologika_delete_own" on public.sync_records;

create policy "autologika_select_own" on public.sync_records for select to authenticated using (workshop_id = auth.uid());
create policy "autologika_insert_own" on public.sync_records for insert to authenticated with check (workshop_id = auth.uid());
create policy "autologika_update_own" on public.sync_records for update to authenticated using (workshop_id = auth.uid()) with check (workshop_id = auth.uid());
create policy "autologika_delete_own" on public.sync_records for delete to authenticated using (workshop_id = auth.uid());

-- Pliki (zdjÄ™cia) â€” przygotowanie bucketu prywatnego pod kolejny etap.
insert into storage.buckets (id,name,public) values ('order-files','order-files',false) on conflict (id) do nothing;

drop policy if exists "autologika_files_select" on storage.objects;
drop policy if exists "autologika_files_insert" on storage.objects;
drop policy if exists "autologika_files_update" on storage.objects;
drop policy if exists "autologika_files_delete" on storage.objects;
create policy "autologika_files_select" on storage.objects for select to authenticated using (bucket_id='order-files' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "autologika_files_insert" on storage.objects for insert to authenticated with check (bucket_id='order-files' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "autologika_files_update" on storage.objects for update to authenticated using (bucket_id='order-files' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "autologika_files_delete" on storage.objects for delete to authenticated using (bucket_id='order-files' and (storage.foldername(name))[1] = auth.uid()::text);

-- 0.30: bezpieczne linki do zdalnej akceptacji kosztorysu.
create table if not exists public.customer_approval_links (
  id uuid primary key default gen_random_uuid(),
  workshop_id uuid not null,
  token text not null unique,
  approval_local_id bigint not null,
  order_local_id bigint not null,
  snapshot jsonb not null,
  status text not null default 'PENDING' check (status in ('PENDING','APPROVED','DECLINED')),
  customer_note text not null default '',
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  expires_at timestamptz not null default (now() + interval '7 days')
);
alter table public.customer_approval_links enable row level security;
drop policy if exists "approval_links_owner_all" on public.customer_approval_links;
create policy "approval_links_owner_all" on public.customer_approval_links for all to authenticated
using (workshop_id=auth.uid()) with check (workshop_id=auth.uid());
create index if not exists customer_approval_links_owner_idx on public.customer_approval_links(workshop_id,status,created_at desc);

-- Remote Approval 2.0. Dla istniejÄ…cej instalacji moÅ¼na uruchomiÄ‡ takÅ¼e osobnÄ… migracjÄ™:
-- supabase/migrations/20260925_remote_approval_2.sql
create extension if not exists pgcrypto;
alter table public.customer_approval_links add column if not exists token_hash text;
alter table public.customer_approval_links add column if not exists approval_cloud_id uuid;
alter table public.customer_approval_links add column if not exists order_cloud_id uuid;
alter table public.customer_approval_links add column if not exists snapshot_hash text;
alter table public.customer_approval_links add column if not exists hash_algorithm text not null default 'SHA-256';
alter table public.customer_approval_links add column if not exists terms_version text;
alter table public.customer_approval_links add column if not exists terms_text text;
alter table public.customer_approval_links add column if not exists document_no text;
alter table public.customer_approval_links add column if not exists approval_sequence integer not null default 1;
alter table public.customer_approval_links add column if not exists previously_approved_total numeric(14,2) not null default 0;
alter table public.customer_approval_links add column if not exists signature_storage_path text;
alter table public.customer_approval_links add column if not exists signature_hash text;
alter table public.customer_approval_links add column if not exists signature_point_count integer;
alter table public.customer_approval_links add column if not exists pdf_storage_path text;
alter table public.customer_approval_links add column if not exists pdf_hash text;
alter table public.customer_approval_links add column if not exists client_user_agent text;
alter table public.customer_approval_links add column if not exists opened_at timestamptz;
alter table public.customer_approval_links add column if not exists security_event text;
update public.customer_approval_links set token_hash=encode(extensions.digest(token,'sha256'),'hex') where token_hash is null;
update public.customer_approval_links set snapshot_hash=encode(extensions.digest(convert_to(snapshot::text,'UTF8'),'sha256'),'hex') where snapshot_hash is null;
alter table public.customer_approval_links alter column token_hash set not null;
alter table public.customer_approval_links alter column snapshot_hash set not null;
create unique index if not exists customer_approval_links_token_hash_idx on public.customer_approval_links(token_hash);
alter table public.customer_approval_links drop constraint if exists customer_approval_links_status_check;
alter table public.customer_approval_links add constraint customer_approval_links_status_check check(status in ('PENDING','APPROVED','DECLINED','EXPIRED','SUPERSEDED'));
create table if not exists public.customer_approval_events(id bigint generated by default as identity primary key,workshop_id uuid not null,approval_id uuid not null references public.customer_approval_links(id) on delete cascade,event_type text not null check(event_type in ('APPROVAL_CREATED','APPROVAL_OPENED','APPROVAL_APPROVED','APPROVAL_DECLINED','APPROVAL_EXPIRED','APPROVAL_PDF_CREATED','APPROVAL_SYNCED','APPROVAL_SECURITY_REJECTED')),details jsonb not null default '{}'::jsonb,created_at timestamptz not null default now());
create index if not exists customer_approval_events_owner_idx on public.customer_approval_events(workshop_id,approval_id,created_at desc);
alter table public.customer_approval_events enable row level security;
drop policy if exists "approval_events_owner_select" on public.customer_approval_events;
drop policy if exists "approval_events_owner_sync_insert" on public.customer_approval_events;
create policy "approval_events_owner_select" on public.customer_approval_events for select to authenticated using(workshop_id=auth.uid());
create policy "approval_events_owner_sync_insert" on public.customer_approval_events for insert to authenticated with check(workshop_id=auth.uid() and event_type='APPROVAL_SYNCED');
drop policy if exists "approval_links_owner_all" on public.customer_approval_links;
drop policy if exists "approval_links_owner_select" on public.customer_approval_links;
drop policy if exists "approval_links_owner_insert" on public.customer_approval_links;
create policy "approval_links_owner_select" on public.customer_approval_links for select to authenticated using(workshop_id=auth.uid());
create policy "approval_links_owner_insert" on public.customer_approval_links for insert to authenticated with check(workshop_id=auth.uid());
create or replace function public.supersede_previous_approval_links() returns trigger language plpgsql security definer set search_path=public as $$ begin update public.customer_approval_links set status='SUPERSEDED',decided_at=now() where workshop_id=new.workshop_id and approval_local_id=new.approval_local_id and status='PENDING';return new;end $$;
drop trigger if exists supersede_previous_approval_links_trigger on public.customer_approval_links;
create trigger supersede_previous_approval_links_trigger before insert on public.customer_approval_links for each row execute function public.supersede_previous_approval_links();
create or replace function public.approval_created_event() returns trigger language plpgsql security definer set search_path=public as $$ begin insert into public.customer_approval_events(workshop_id,approval_id,event_type,details) values(new.workshop_id,new.id,'APPROVAL_CREATED',jsonb_build_object('snapshot_hash',new.snapshot_hash));return new;end $$;
drop trigger if exists customer_approval_created_event on public.customer_approval_links;
create trigger customer_approval_created_event after insert on public.customer_approval_links for each row execute function public.approval_created_event();
create or replace function public.protect_finished_approval() returns trigger language plpgsql as $$ begin if old.status in ('APPROVED','DECLINED','EXPIRED','SUPERSEDED') and new is distinct from old then raise exception 'Finished approval evidence is immutable';end if;return new;end $$;
drop trigger if exists protect_finished_approval_trigger on public.customer_approval_links;
create trigger protect_finished_approval_trigger before update on public.customer_approval_links for each row execute function public.protect_finished_approval();
create or replace function public.decide_customer_approval(p_token_hash text,p_decision text,p_note text,p_snapshot_hash text,p_signature_path text default null,p_signature_hash text default null,p_signature_points integer default null,p_pdf_path text default null,p_pdf_hash text default null,p_user_agent text default null) returns public.customer_approval_links language plpgsql security definer set search_path=public as $$ declare target public.customer_approval_links; begin if p_decision not in ('APPROVED','DECLINED') then raise exception 'Invalid decision';end if;select * into target from public.customer_approval_links where token_hash=p_token_hash for update;if target.id is null then raise exception 'Invalid token';end if;if target.status<>'PENDING' then return target;end if;if target.expires_at<=now() then update public.customer_approval_links set status='EXPIRED',decided_at=now() where id=target.id returning * into target;insert into public.customer_approval_events(workshop_id,approval_id,event_type) values(target.workshop_id,target.id,'APPROVAL_EXPIRED');return target;end if;if target.snapshot_hash<>p_snapshot_hash then update public.customer_approval_links set status='SUPERSEDED',decided_at=now(),security_event='SNAPSHOT_HASH_MISMATCH' where id=target.id returning * into target;insert into public.customer_approval_events(workshop_id,approval_id,event_type,details) values(target.workshop_id,target.id,'APPROVAL_SECURITY_REJECTED',jsonb_build_object('reason','SNAPSHOT_HASH_MISMATCH'));return target;end if;if p_decision='APPROVED' and(coalesce(p_signature_path,'')='' or coalesce(p_signature_hash,'')='' or coalesce(p_signature_points,0)<3 or coalesce(p_pdf_path,'')='' or coalesce(p_pdf_hash,'')='') then raise exception 'Signature and PDF evidence are required';end if;update public.customer_approval_links set status=p_decision,customer_note=left(coalesce(p_note,''),1000),decided_at=now(),signature_storage_path=case when p_decision='APPROVED' then p_signature_path else null end,signature_hash=case when p_decision='APPROVED' then p_signature_hash else null end,signature_point_count=case when p_decision='APPROVED' then p_signature_points else null end,pdf_storage_path=case when p_decision='APPROVED' then p_pdf_path else null end,pdf_hash=case when p_decision='APPROVED' then p_pdf_hash else null end,client_user_agent=left(coalesce(p_user_agent,''),500) where id=target.id and status='PENDING' returning * into target;update public.customer_approval_links set status='SUPERSEDED',decided_at=now() where workshop_id=target.workshop_id and approval_local_id=target.approval_local_id and id<>target.id and status='PENDING';insert into public.customer_approval_events(workshop_id,approval_id,event_type,details) values(target.workshop_id,target.id,case when p_decision='APPROVED' then 'APPROVAL_APPROVED' else 'APPROVAL_DECLINED' end,jsonb_build_object('snapshot_hash',target.snapshot_hash));if p_decision='APPROVED' then insert into public.customer_approval_events(workshop_id,approval_id,event_type,details) values(target.workshop_id,target.id,'APPROVAL_PDF_CREATED',jsonb_build_object('pdf_hash',p_pdf_hash));end if;return target;end $$;
revoke all on function public.decide_customer_approval(text,text,text,text,text,text,integer,text,text,text) from public,anon,authenticated;
grant execute on function public.decide_customer_approval(text,text,text,text,text,text,integer,text,text,text) to service_role;
insert into storage.buckets(id,name,public) values('approval-evidence','approval-evidence',false) on conflict(id) do update set public=false;
drop policy if exists "approval_evidence_owner_select" on storage.objects;
create policy "approval_evidence_owner_select" on storage.objects for select to authenticated using(bucket_id='approval-evidence' and(storage.foldername(name))[1]=auth.uid()::text);

-- Szkody komunikacyjne OC/AC. Ta sama tresc: supabase/migrations/20261222_insurance_claims.sql
-- AutoLogika OS: szkody komunikacyjne OC/AC.
-- Dane szkod korzystaja z istniejacej tabeli sync_records i jej RLS. Ta migracja dodaje:
-- 1) prywatny zasobnik claim-files, 2) kontrole poprawnosci rekordow szkod, 3) dziennik zmian tylko do odczytu,
-- 4) ochrone podpisanych dokumentow i zdjec, na ktore te dokumenty sie powoluja.
-- Mozna ja uruchomic wielokrotnie. Nie zmienia istniejacych danych.

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('claim-files','claim-files',false,26214400,array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "claim_files_owner_select" on storage.objects;
drop policy if exists "claim_files_owner_insert" on storage.objects;
drop policy if exists "claim_files_owner_update" on storage.objects;
drop policy if exists "claim_files_owner_delete" on storage.objects;
create policy "claim_files_owner_select" on storage.objects for select to authenticated using(bucket_id='claim-files' and (storage.foldername(name))[1]=auth.uid()::text);
create policy "claim_files_owner_insert" on storage.objects for insert to authenticated with check(bucket_id='claim-files' and (storage.foldername(name))[1]=auth.uid()::text);
-- Polityki podmiany i usuwania plikow sa nizej: zaleza od podpisanych dokumentow.

create table if not exists public.claim_audit_log(
  id bigint generated always as identity primary key,
  workshop_id uuid not null,
  entity_type text not null,
  cloud_id text not null,
  claim_cloud_id text,
  action text not null check(action in ('INSERT','UPDATE','DELETE')),
  changed_fields text[] not null default '{}',
  device_id text,
  changed_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists claim_audit_log_claim_idx on public.claim_audit_log(workshop_id,claim_cloud_id,created_at desc);
alter table public.claim_audit_log enable row level security;
drop policy if exists "claim_audit_owner_select" on public.claim_audit_log;
create policy "claim_audit_owner_select" on public.claim_audit_log for select to authenticated using(workshop_id=auth.uid());
-- Brak polityk zapisu: wpisy tworzy wylacznie wyzwalacz ponizej.
revoke insert,update,delete,truncate on public.claim_audit_log from anon,authenticated;
grant select on public.claim_audit_log to authenticated;

create or replace function public.is_claim_entity(p_entity text) returns boolean language sql immutable set search_path='' as $$
  select p_entity in ('insurers','insurance_claims','claim_damages','claim_estimates','claim_estimate_items','claim_files','claim_messages','claim_documents','claim_payments','claim_invoices','claim_events')
$$;

-- Role podpisow sa zgodne z shared/claims/documents.cjs. Nie dopuszczamy podpisu
-- poza wzorem, cofania statusu ani zastapienia juz zapisanego podpisu.
create or replace function public.claim_document_signers(p_type text) returns text[] language sql immutable set search_path='' as $$
 select case p_type
  when 'ZLECENIE' then array['Zleceniodawca']
  when 'PRZYJECIE' then array['Przekazujący pojazd','Przyjmujący']
  when 'CESJA' then array['Cedent','Cesjonariusz']
  when 'PELNOMOCNICTWO' then array['Mocodawca']
  when 'ODBIOR' then array['Upoważniający']
  when 'VAT' then array['Oświadczający']
  when 'OGLEDZINY' then array['Wnioskujący']
  when 'DODATKOWE' then array['Warsztat','Rzeczoznawca']
  when 'ODWOLANIE' then array['Składający odwołanie']
  when 'WEZWANIE' then array['Wierzyciel']
  when 'WYDANIE' then array['Odbierający pojazd','Wydający']
  when 'RAPORT' then array['Warsztat']
  else array[]::text[] end
$$;

create or replace function public.validate_claim_record() returns trigger language plpgsql set search_path='' as $$
declare new_signs jsonb; old_signs jsonb; allowed text[]; expected_status text;
begin
  if new.deleted_at is not null then return new; end if;
  if new.entity_type='insurance_claims' then
    if coalesce(new.payload->>'kind','') not in ('OC','AC') then raise exception 'Nieprawidlowy rodzaj ubezpieczenia'; end if;
    if coalesce(new.payload->>'status','') not in ('PRZYJETA','ZGLOSZONA','OGLEDZINY','KOSZTORYS','AKCEPTACJA','ZAAKCEPTOWANY_CZESCIOWO','ZAAKCEPTOWANY','NAPRAWA','DODATKOWE_OGLEDZINY','WYPLATA','NIEDOPLATA','ODWOLANIE','ROZLICZONA','ZAMKNIETA') then raise exception 'Nieprawidlowy status szkody'; end if;
  elsif new.entity_type<>'insurers' and coalesce(new.payload->>'claim_cloud_id','')='' then
    raise exception 'Rekord szkody bez powiazania ze szkoda';
  end if;
  if new.entity_type='claim_files' and coalesce(new.payload->>'storage_path','')<>'' and split_part(new.payload->>'storage_path','/',1)<>new.workshop_id::text then raise exception 'Plik musi nalezec do tego warsztatu'; end if;
  if new.entity_type='claim_documents' then
    -- Sprawdzamy takze pierwszy zapis, w tym INSERT poprzedzajacy ON CONFLICT.
    new_signs:=coalesce(new.payload->>'signatures_json','[]')::jsonb;
    if jsonb_typeof(new_signs) is distinct from 'array' then raise exception 'Nieprawidlowa lista podpisow'; end if;
    allowed:=public.claim_document_signers(new.payload->>'type');
    if exists(select 1 from jsonb_array_elements(new_signs) x where jsonb_typeof(x) is distinct from 'object'
      or coalesce(x->>'role','')='' or not (x->>'role'=any(allowed))
      or coalesce(x->>'name','')='' or coalesce(x->>'at','')=''
      or jsonb_typeof(x->'strokes') is distinct from 'array')
      or (select count(distinct x->>'role') from jsonb_array_elements(new_signs) x)<>jsonb_array_length(new_signs)
    then raise exception 'Nieprawidlowy lub powtorzony podpis dokumentu'; end if;
    if jsonb_array_length(new_signs)>0 then
      if coalesce(new.payload->>'content_hash','')='' or coalesce(new.payload->>'snapshot_json','')='' then raise exception 'Brak sumy lub migawki podpisanego dokumentu'; end if;
      expected_status:=case when jsonb_array_length(new_signs)=cardinality(allowed) then 'SIGNED' else 'PARTIAL' end;
    else
      if coalesce(new.payload->>'content_hash','')<>'' then raise exception 'Podpisany dokument musi zachowac podpis'; end if;
      expected_status:='DRAFT';
    end if;
    if coalesce(new.payload->>'status','') is distinct from expected_status then raise exception 'Nieprawidlowy status podpisu'; end if;
    if tg_op='UPDATE' and coalesce(old.payload->>'content_hash','')<>'' then
      if new.payload->>'content_hash' is distinct from old.payload->>'content_hash' or new.payload->>'body' is distinct from old.payload->>'body'
        or new.payload->>'title' is distinct from old.payload->>'title' or new.payload->>'snapshot_json' is distinct from old.payload->>'snapshot_json'
        or new.payload->>'type' is distinct from old.payload->>'type'
      then raise exception 'Podpisany dokument jest niezmienny'; end if;
      old_signs:=coalesce(old.payload->>'signatures_json','[]')::jsonb;
      if jsonb_typeof(old_signs) is distinct from 'array' then raise exception 'Nieprawidlowa poprzednia lista podpisow'; end if;
      if exists(select 1 from jsonb_array_elements(old_signs) o where not exists(select 1 from jsonb_array_elements(new_signs) n where n=o))
      then raise exception 'Nie mozna usunac ani zmienic istniejacego podpisu'; end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists validate_claim_record_trigger on public.sync_records;
create trigger validate_claim_record_trigger before insert or update on public.sync_records for each row when (public.is_claim_entity(new.entity_type)) execute function public.validate_claim_record();

-- Dziennik zapisuje nazwy zmienionych pol, bez ich wartosci, zeby nie powielac danych osobowych.
create or replace function public.audit_claim_record() returns trigger language plpgsql security definer set search_path='' as $$
declare fields text[]:='{}'; act text;
begin
  if tg_op='DELETE' then
    insert into public.claim_audit_log(workshop_id,entity_type,cloud_id,claim_cloud_id,action,device_id,changed_by) values(old.workshop_id,old.entity_type,old.cloud_id,case when old.entity_type='insurance_claims' then old.cloud_id else old.payload->>'claim_cloud_id' end,'DELETE',old.device_id,auth.uid());
    return old;
  end if;
  act:=case when tg_op='INSERT' then 'INSERT' when new.deleted_at is not null and old.deleted_at is null then 'DELETE' else 'UPDATE' end;
  if tg_op='UPDATE' then
    select coalesce(array_agg(k order by k),'{}') into fields from (select jsonb_object_keys(coalesce(new.payload,'{}')||coalesce(old.payload,'{}')) k) keys where new.payload->k is distinct from old.payload->k and k not in ('updated_at','version');
    if act='UPDATE' and cardinality(fields)=0 then return new; end if;
  end if;
  insert into public.claim_audit_log(workshop_id,entity_type,cloud_id,claim_cloud_id,action,changed_fields,device_id,changed_by) values(new.workshop_id,new.entity_type,new.cloud_id,case when new.entity_type='insurance_claims' then new.cloud_id else new.payload->>'claim_cloud_id' end,act,fields,new.device_id,auth.uid());
  return new;
end $$;
revoke all on function public.audit_claim_record() from public,anon,authenticated;
drop trigger if exists audit_claim_record_write on public.sync_records;
drop trigger if exists audit_claim_record_delete on public.sync_records;
create trigger audit_claim_record_write after insert or update on public.sync_records for each row when (public.is_claim_entity(new.entity_type)) execute function public.audit_claim_record();
create trigger audit_claim_record_delete after delete on public.sync_records for each row when (public.is_claim_entity(old.entity_type)) execute function public.audit_claim_record();

-- OCHRONA PODPISANYCH DOKUMENTOW
-- Lista plikow z migawki podpisu. NULL oznacza nieczytelna migawke: wtedy chronimy wszystkie pliki tej szkody.
create or replace function public.claim_snapshot_files(p_payload jsonb) returns jsonb language plpgsql immutable set search_path='' as $$
declare s jsonb;
begin
  s:=case when jsonb_typeof(p_payload->'snapshot_json')='string' then (p_payload->>'snapshot_json')::jsonb else p_payload->'snapshot_json' end;
  return case when jsonb_typeof(s->'files')='array' then s->'files' else '[]'::jsonb end;
exception when others then return null;
end $$;

create or replace function public.claim_file_signed(p_workshop uuid,p_claim text,p_file text) returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from public.sync_records d cross join lateral (select public.claim_snapshot_files(d.payload) files) f
    where d.workshop_id=p_workshop and d.entity_type='claim_documents' and coalesce(d.payload->>'content_hash','')<>'' and coalesce(d.payload->>'claim_cloud_id','')=coalesce(p_claim,'')
      and (f.files is null or f.files @> jsonb_build_array(jsonb_build_object('cloud_id',p_file))))
$$;

create or replace function public.claim_has_signed(p_workshop uuid,p_claim text) returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from public.sync_records d where d.workshop_id=p_workshop and d.entity_type='claim_documents' and coalesce(d.payload->>'content_hash','')<>'' and d.payload->>'claim_cloud_id'=p_claim)
$$;

-- Usuniecie podpisanego rekordu nie konczy sie bledem, bo zatrzymaloby kolejke synchronizacji urzadzenia.
-- Rekord zostaje z nowsza data, wiec urzadzenie, ktore go skasowalo, pobierze go ponownie.
create or replace function public.protect_signed_claim() returns trigger language plpgsql set search_path='' as $$
declare guarded boolean; k text; restored jsonb;
begin
  guarded:=case old.entity_type
    when 'claim_documents' then coalesce(old.payload->>'content_hash','')<>''
    when 'claim_files' then public.claim_file_signed(old.workshop_id,old.payload->>'claim_cloud_id',old.cloud_id)
    when 'insurance_claims' then public.claim_has_signed(old.workshop_id,old.cloud_id)
    else false end;
  if tg_op='DELETE' then
    -- Kasowanie calego konta (kaskada) i administrator bazy pozostaja mozliwe.
    if guarded and auth.uid() is not null and pg_trigger_depth()=1 then raise exception 'Podpisany dokument i jego zdjecia zostaja w aktach szkody'; end if;
    return old;
  end if;
  if not guarded then return new; end if;
  if (new.workshop_id,new.entity_type,new.cloud_id) is distinct from (old.workshop_id,old.entity_type,old.cloud_id) then raise exception 'Nie mozna zmienic identyfikatora podpisanego rekordu'; end if;
  if new.deleted_at is not null then
    new.payload:=old.payload||'{"deleted_at":null}'::jsonb; new.deleted_at:=null;
    new.updated_at:=greatest(clock_timestamp(),new.updated_at,old.updated_at)+interval '1 millisecond'; new.version:=greatest(new.version,old.version)+1;
    return new;
  end if;
  if old.entity_type<>'insurance_claims' and new.payload->>'claim_cloud_id' is distinct from old.payload->>'claim_cloud_id' then raise exception 'Nie mozna przeniesc podpisanego rekordu do innej szkody'; end if;
  if old.entity_type='claim_files' then
    restored:=new.payload;
    foreach k in array array['storage_path','storage_bucket','sha256','mime'] loop
      if coalesce(old.payload->>k,'')<>'' then restored:=jsonb_set(restored,array[k],old.payload->k); end if;
    end loop;
    if restored is distinct from new.payload then new.payload:=restored; new.updated_at:=greatest(clock_timestamp(),new.updated_at,old.updated_at)+interval '1 millisecond'; end if;
  end if;
  return new;
end $$;
drop trigger if exists protect_signed_claim_trigger on public.sync_records;
create trigger protect_signed_claim_trigger before update or delete on public.sync_records for each row when (old.entity_type in ('insurance_claims','claim_files','claim_documents')) execute function public.protect_signed_claim();

-- Odwrotna kolejnosc: usuniecie dotarlo pierwsze, a podpis zlozony w tym czasie na innym urzadzeniu dopiero potem.
create or replace function public.restore_signed_claim() returns trigger language plpgsql set search_path='' as $$
declare files jsonb:=public.claim_snapshot_files(new.payload); f jsonb; actual jsonb;
begin
  if files is null then raise exception 'Podpis: nieczytelna migawka zdjec'; end if;
  -- Nie przyjmuj podpisu z urzadzenia offline do innego pliku o tym samym ID.
  -- Blokada metadanych zapobiega zmianie miedzy walidacja a zatwierdzeniem.
  for f in select value from jsonb_array_elements(files) loop
    if coalesce(f->>'cloud_id','')='' or coalesce(f->>'sha256','')='' then raise exception 'Podpis: brak identyfikatora lub sumy zdjecia'; end if;
    select r.payload into actual from public.sync_records r
      where r.workshop_id=new.workshop_id and r.entity_type='claim_files' and r.cloud_id=f->>'cloud_id'
       and r.payload->>'claim_cloud_id'=new.payload->>'claim_cloud_id' for update;
    if not found or actual->>'sha256' is distinct from f->>'sha256' or actual->>'mime' is distinct from f->>'mime'
      or coalesce(actual->>'storage_path','')=''
      or not exists(select 1 from storage.objects o where o.bucket_id='claim-files' and o.name=actual->>'storage_path')
    then raise exception 'Podpis: zdjecie nie jest dostepne lub jego suma kontrolna nie zgadza sie z migawka'; end if;
  end loop;
  update public.sync_records r set deleted_at=null,payload=r.payload||'{"deleted_at":null}'::jsonb,version=r.version+1,updated_at=greatest(clock_timestamp(),r.updated_at)+interval '1 millisecond'
   where r.workshop_id=new.workshop_id and r.deleted_at is not null and (
     (r.entity_type='insurance_claims' and r.cloud_id=new.payload->>'claim_cloud_id') or
     (r.entity_type='claim_files' and r.payload->>'claim_cloud_id'=new.payload->>'claim_cloud_id' and (files is null or files @> jsonb_build_array(jsonb_build_object('cloud_id',r.cloud_id)))));
  return null;
end $$;
drop trigger if exists restore_signed_claim_trigger on public.sync_records;
create trigger restore_signed_claim_trigger after insert or update on public.sync_records for each row when (new.entity_type='claim_documents' and new.deleted_at is null and coalesce(new.payload->>'content_hash','')<>'') execute function public.restore_signed_claim();

-- WPLATY: rekord finansow claim-payment-<wplata> istnieje tylko razem ze swoja wplata w szkodzie i lezy w jej zleceniu.
-- Sprawdzenie na koncu transakcji daje ten sam wynik dla zapisu zbiorczego z PWA i osobnych zapisow z PC.
create or replace function public.claim_bookings(p_workshop uuid,p_claim text) returns table(record_id bigint,order_cloud_id text) language sql stable set search_path='' as $$
  select b.id,b.payload->>'order_cloud_id' from public.sync_records p join public.sync_records b
    on b.workshop_id=p.workshop_id and b.entity_type='payments' and b.deleted_at is null and b.cloud_id in (p.payload->>'payment_cloud_id','claim-payment-'||p.cloud_id)
   where p.workshop_id=p_workshop and p.entity_type='claim_payments' and p.deleted_at is null and p.payload->>'claim_cloud_id'=p_claim
$$;

-- Ta sama zasada co w aplikacji: zaksiegowana wplata trzyma powiazanie szkody ze zleceniem. Urzadzenie offline moglo
-- o niej nie wiedziec, wiec zapis nie konczy sie bledem (stanelaby kolejka), tylko zachowuje zlecenie.
create or replace function public.keep_claim_order() returns trigger language plpgsql set search_path='' as $$
begin
  if exists(select 1 from public.claim_bookings(old.workshop_id,old.cloud_id) b where b.order_cloud_id=old.payload->>'order_cloud_id') then
    new.payload:=jsonb_set(new.payload,'{order_cloud_id}',old.payload->'order_cloud_id');
    new.updated_at:=greatest(clock_timestamp(),new.updated_at,old.updated_at)+interval '1 millisecond'; new.version:=greatest(new.version,old.version)+1; new.device_id:='cloud';
  end if;
  return new;
end $$;
drop trigger if exists keep_claim_order_trigger on public.sync_records;
create trigger keep_claim_order_trigger before update on public.sync_records for each row
  when (old.entity_type='insurance_claims' and new.deleted_at is null and coalesce(old.payload->>'order_cloud_id','')<>'' and new.payload->>'order_cloud_id' is distinct from old.payload->>'order_cloud_id') execute function public.keep_claim_order();

create or replace function public.settle_claim_payment() returns trigger language plpgsql set search_path='' as $$
declare v_payment text; v_claim text; v_order text;
begin
  if new.entity_type='insurance_claims' then v_claim:=new.cloud_id;
  else
    v_payment:=case when new.entity_type='payments' then substr(new.cloud_id,length('claim-payment-')+1) else new.cloud_id end;
    if exists(select 1 from public.sync_records p where p.workshop_id=new.workshop_id and p.deleted_at is not null and ((p.entity_type='claim_payments' and p.cloud_id=v_payment) or (p.entity_type='payments' and p.cloud_id='claim-payment-'||v_payment))) then
      -- Usuniecie z dowolnej strony usuwa obie: inaczej drugie urzadzenie pokazuje wplate, ktorej juz nie ma.
      update public.sync_records set deleted_at=clock_timestamp(),version=version+1,updated_at=greatest(clock_timestamp(),updated_at)+interval '1 millisecond',device_id='cloud'
       where workshop_id=new.workshop_id and deleted_at is null and ((entity_type='claim_payments' and cloud_id=v_payment) or (entity_type='payments' and cloud_id='claim-payment-'||v_payment));
      return null;
    end if;
    select p.payload->>'claim_cloud_id' into v_claim from public.sync_records p where p.workshop_id=new.workshop_id and p.entity_type='claim_payments' and p.cloud_id=v_payment;
  end if;
  -- Blokada szkody ustawia w kolejce dwa urzadzenia zapisujace w tej samej chwili.
  select c.payload->>'order_cloud_id' into v_order from public.sync_records c where c.workshop_id=new.workshop_id and c.entity_type='insurance_claims' and c.cloud_id=v_claim and c.deleted_at is null for update;
  if not found then return null; end if;
  if coalesce(v_order,'')='' then
    -- Szkode odpieto na urzadzeniu, ktore nie znalo wplaty. Wracamy do zlecenia, w ktorym wplata jest zaksiegowana.
    select b.order_cloud_id into v_order from public.claim_bookings(new.workshop_id,v_claim) b where coalesce(b.order_cloud_id,'')<>''
      and not exists(select 1 from public.sync_records o where o.workshop_id=new.workshop_id and o.entity_type='insurance_claims' and o.deleted_at is null and o.cloud_id<>v_claim and o.payload->>'order_cloud_id'=b.order_cloud_id) order by b.record_id limit 1;
    if v_order is null then return null; end if;
    update public.sync_records set payload=jsonb_set(payload,'{order_cloud_id}',to_jsonb(v_order)),version=version+1,updated_at=greatest(clock_timestamp(),updated_at)+interval '1 millisecond',device_id='cloud'
     where workshop_id=new.workshop_id and entity_type='insurance_claims' and cloud_id=v_claim;
  end if;
  update public.sync_records set payload=jsonb_set(payload,'{order_cloud_id}',to_jsonb(v_order)),version=version+1,updated_at=greatest(clock_timestamp(),updated_at)+interval '1 millisecond',device_id='cloud'
   where id in (select b.record_id from public.claim_bookings(new.workshop_id,v_claim) b where b.order_cloud_id is distinct from v_order);
  return null;
end $$;
drop trigger if exists settle_claim_payment_trigger on public.sync_records;
create constraint trigger settle_claim_payment_trigger after insert or update on public.sync_records deferrable initially deferred for each row
  when (new.entity_type='claim_payments' or (new.entity_type='insurance_claims' and new.deleted_at is null) or (new.entity_type='payments' and starts_with(new.cloud_id,'claim-payment-'))) execute function public.settle_claim_payment();

-- Sciezka: konto/szkoda/idpliku-nazwa. Sprawdzamy ja tez bez rekordu, gdyby byl niekompletny.
create or replace function public.claim_object_signed(p_name text) returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from public.sync_records r where r.workshop_id=auth.uid() and r.entity_type='claim_files' and r.payload->>'storage_path'=p_name and public.claim_file_signed(r.workshop_id,r.payload->>'claim_cloud_id',r.cloud_id))
   or exists(select 1 from public.sync_records d cross join lateral (select public.claim_snapshot_files(d.payload) files) s
     where d.workshop_id=auth.uid() and d.entity_type='claim_documents' and coalesce(d.payload->>'content_hash','')<>'' and d.payload->>'claim_cloud_id'=split_part(p_name,'/',2)
       and (s.files is null or exists(select 1 from jsonb_array_elements(s.files) f where coalesce(f->>'cloud_id','')<>'' and starts_with(split_part(p_name,'/',3),(f->>'cloud_id')||'-'))))
$$;
-- Plik usunietego zdjecia czeka 30 dni: tyle ma urzadzenie offline na doslanie podpisu, ktory sie na nie powoluje.
create or replace function public.claim_object_removable(p_name text) returns boolean language sql stable set search_path='' as $$
  select not public.claim_object_signed(p_name) and not exists(select 1 from public.sync_records r where r.workshop_id=auth.uid() and r.entity_type='claim_files' and r.payload->>'storage_path'=p_name and (r.deleted_at is null or r.deleted_at>now()-interval '30 days'))
$$;
-- Obiekty szkody sa niezmienne od przeslania. Nowe zdjecie dostaje nowe ID;
-- ponowienie PC po bledzie sprawdza istniejący plik zamiast go nadpisywac.
create policy "claim_files_owner_delete" on storage.objects for delete to authenticated using(bucket_id='claim-files' and (storage.foldername(name))[1]=auth.uid()::text and public.claim_object_removable(name));


-- Kolejnosc przyjmowania zmian. Ta sama tresc: supabase/migrations/20261225_sync_received_at.sql
-- AutoLogika OS: kolejnosc przyjmowania zmian przez chmure.
-- updated_at to data edycji na urzadzeniu. Zmiana zrobiona offline o 10:00 i wyslana o 12:00 ma date sprzed
-- ostatniej synchronizacji innych komputerow, wiec omijala je do pelnego pobrania. received_xid to numer transakcji,
-- ktora zapisala wiersz, a sync_cursor() zwraca najstarsza jeszcze niezakonczona transakcje. Zapis niewidoczny
-- w chwili odczytu kursora ma zawsze numer >= kursor, bez wzgledu na to, jak dlugo trwa jego transakcja.
-- O tym, ktora wersja wygrywa, nadal decyduje updated_at. Mozna uruchomic wielokrotnie. Nie zmienia istniejacych danych.
-- Zero dla starych wierszy: bez przepisywania tabeli. Komputer i tak zaczyna od pelnego pobrania.
alter table public.sync_records add column if not exists received_xid bigint not null default 0;
create index if not exists sync_records_received_xid_idx on public.sync_records(workshop_id,received_xid);

create or replace function public.stamp_sync_received() returns trigger language plpgsql set search_path='' as $$
begin new.received_xid:=pg_catalog.pg_current_xact_id()::text::bigint; return new; end $$;
drop trigger if exists stamp_sync_received_trigger on public.sync_records;
create trigger stamp_sync_received_trigger before insert or update on public.sync_records for each row execute function public.stamp_sync_received();

create or replace function public.sync_cursor() returns bigint language sql volatile set search_path='' as $$select pg_catalog.pg_snapshot_xmin(pg_catalog.pg_current_snapshot())::text::bigint$$;
revoke all on function public.sync_cursor() from public,anon;
grant execute on function public.sync_cursor() to authenticated;
notify pgrst,'reload schema';
