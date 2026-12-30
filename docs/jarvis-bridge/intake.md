# GPT-104-2c: przyjęcie auta przez Bridge v1

`electron/bridge/intake.cjs` łączy rejestr operacji (`shared/jarvis-bridge/operation-ledger.cjs`) z istniejącym zapisem zlecenia i terminu. **Nic w programie go nie ładuje**: nie ma tras HTTP, parowania ani zmian schematu bazy.

## Przebieg

- `preview(ctx, plan)`: sprawdza i normalizuje treść, szuka sprzeczności w bazie przy `query_only=ON`, zwraca `Preview`. Zapisuje tylko wiersz rejestru, na 5 minut.
- `commit(ctx, {operation_id, plan_sha256}, dowód)`: w jednej transakcji sprawdza dowód, powtarza wszystkie kontrole z podglądu, woła `createOrderBundle` i `createAppointment`, a potwierdzenie buduje z odczytanych rekordów.
- `status(ctx, operation_id)`: `COMMITTED`, `PREVIEWED` z pełnym podglądem albo `EXPIRED`.

## Zasady

- Kwoty (limit diagnostyki, stawka, opłata) pochodzą wyłącznie z `getPolicy()`. Brak zasad: `UNAVAILABLE`. Zmiana `revision` po podglądzie: `STALE_PREVIEW`.
- Przy zapisie opis dla właściciela jest liczony od nowa. Każda różnica względem tego, co potwierdził, to `STALE_PREVIEW`.
- To samo przyjęcie w ciągu 10 minut: `DUPLICATE_RECENT` z istniejącym zleceniem, także przy dwóch równoległych podglądach.
- Wyższy przebieg aktualizuje kartotekę. Niższy jest odczytywany jako ostrzeżenie, trafia do notatki zlecenia i nie obniża kartoteki.
- Nieznany błąd przy zapisie: `INTERNAL_ERROR`, czyli wynik nieznany; najpierw `status`. Treść takiego błędu nie wychodzi na zewnątrz ani do dziennika, bo może zawierać dane klienta.

## Dla warstwy HTTP

Przed wywołaniem sprawdza ona klucz, uprawnienia, generację i blokadę po odtworzeniu bazy, a `ctx` bierze z parowania, nigdy z żądania. `error.details` zawiera `customer_candidates`, `vehicle_candidates` albo `existing_order` z kontraktu.

## Sprawdzone

`node --test tests/bridge-*.test.cjs` (node:sqlite) i `npm run test:bridge:native` (te same testy przyjęcia na `better-sqlite3` w Electronie), w tym awaria po każdym kolejnym zapisie. Niesprawdzone: HTTP, wysyłka do Supabase, kopia prawdziwej bazy, odtworzenie kopii.
