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
