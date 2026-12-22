-- AutoLogika OS: szkody komunikacyjne OC/AC.
-- Dane szkod korzystaja z istniejacej tabeli sync_records i jej RLS. Ta migracja dodaje:
-- 1) prywatny zasobnik claim-files, 2) kontrole poprawnosci rekordow szkod, 3) dziennik zmian tylko do odczytu.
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
create policy "claim_files_owner_update" on storage.objects for update to authenticated using(bucket_id='claim-files' and (storage.foldername(name))[1]=auth.uid()::text) with check(bucket_id='claim-files' and (storage.foldername(name))[1]=auth.uid()::text);
create policy "claim_files_owner_delete" on storage.objects for delete to authenticated using(bucket_id='claim-files' and (storage.foldername(name))[1]=auth.uid()::text);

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

create or replace function public.validate_claim_record() returns trigger language plpgsql set search_path='' as $$
begin
  if new.deleted_at is not null then return new; end if;
  if new.entity_type='insurance_claims' then
    if coalesce(new.payload->>'kind','') not in ('OC','AC') then raise exception 'Nieprawidlowy rodzaj ubezpieczenia'; end if;
    if coalesce(new.payload->>'status','') not in ('PRZYJETA','ZGLOSZONA','OGLEDZINY','KOSZTORYS','AKCEPTACJA','ZAAKCEPTOWANY_CZESCIOWO','ZAAKCEPTOWANY','NAPRAWA','DODATKOWE_OGLEDZINY','WYPLATA','NIEDOPLATA','ODWOLANIE','ROZLICZONA','ZAMKNIETA') then raise exception 'Nieprawidlowy status szkody'; end if;
  elsif new.entity_type<>'insurers' and coalesce(new.payload->>'claim_cloud_id','')='' then
    raise exception 'Rekord szkody bez powiazania ze szkoda';
  end if;
  if new.entity_type='claim_files' and coalesce(new.payload->>'storage_path','')<>'' and split_part(new.payload->>'storage_path','/',1)<>new.workshop_id::text then raise exception 'Plik musi nalezec do tego warsztatu'; end if;
  -- Tresc podpisanego dokumentu jest niezmienna; mozna dodac kolejny podpis.
  if tg_op='UPDATE' and new.entity_type='claim_documents' and coalesce(old.payload->>'content_hash','')<>'' and
     (new.payload->>'content_hash' is distinct from old.payload->>'content_hash' or new.payload->>'body' is distinct from old.payload->>'body' or new.payload->>'title' is distinct from old.payload->>'title' or new.payload->>'snapshot_json' is distinct from old.payload->>'snapshot_json')
  then raise exception 'Podpisany dokument jest niezmienny'; end if;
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
