-- AutoLogika OS: chwila przyjecia zmiany przez chmure.
-- updated_at to data edycji na urzadzeniu. Zmiana zrobiona offline o 10:00 i wyslana o 12:00 ma date sprzed
-- ostatniej synchronizacji innych komputerow, wiec omijala je do pelnego pobrania. received_at nadaje baza
-- przy kazdym zapisie, niezaleznie od zegara urzadzenia. O tym, ktora wersja wygrywa, nadal decyduje updated_at.
-- Mozna uruchomic wielokrotnie. Nie zmienia istniejacych danych.
-- Stale 1970 dla starych wierszy: bez przepisywania tabeli. Komputer i tak zaczyna od pelnego pobrania.
alter table public.sync_records add column if not exists received_at timestamptz not null default '1970-01-01T00:00:00Z';
alter table public.sync_records alter column received_at set default clock_timestamp();
create index if not exists sync_records_received_idx on public.sync_records(workshop_id,received_at);

create or replace function public.stamp_sync_received() returns trigger language plpgsql set search_path='' as $$
begin new.received_at:=clock_timestamp(); return new; end $$;
drop trigger if exists stamp_sync_received_trigger on public.sync_records;
create trigger stamp_sync_received_trigger before insert or update on public.sync_records for each row execute function public.stamp_sync_received();

-- Zegar bazy jako punkt startu nastepnego pobrania.
create or replace function public.sync_clock() returns timestamptz language sql volatile set search_path='' as $$select clock_timestamp()$$;
revoke all on function public.sync_clock() from public,anon;
grant execute on function public.sync_clock() to authenticated;
notify pgrst,'reload schema';
