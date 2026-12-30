# GPT-104-2c: przyjęcie auta przez Bridge v1

`electron/bridge/intake.cjs` łączy rejestr operacji (`shared/jarvis-bridge/operation-ledger.cjs`) z istniejącym zapisem zlecenia i terminu. Trasy HTTP są w `electron/bridge/server.cjs`. **Nic w programie tego nie ładuje**: nie ma otwartego portu, parowania ani zmian schematu bazy.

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

## Trasy HTTP

`POST /intake/preview`, `POST /intake/commit` (dowód w `X-Bridge-Confirmation`) i `GET /operations/{operation_id}`.

- Istnieją tylko wtedy, gdy `createBridge` dostanie `getIntake()`. Bez niego Bridge tylko czyta, a `capabilities` zgłasza `READ_ONLY`.
- Podgląd i zapis wymagają wszystkich czterech uprawnień z kontraktu, stan operacji tylko `operations:read`. Wpis urządzenia musi mieć `owner_id`.
- Klucz, uprawnienia, właściciel, generacja i blokada są sprawdzane ponownie po odebraniu treści. Od tej chwili do końca zapisu wszystko jest synchroniczne.
- Nowy zapis: 201. Powtórka: 200 i to samo potwierdzenie. Nieznana operacja przy zapisie: 409, bo kontrakt nie przewiduje tam 404.
- `ctx` pochodzi z parowania, nigdy z żądania. Treść podglądu może mieć do 64 KB, pozostałe żądania do 16 KB.

## Sprawdzone

`node --test tests/bridge-*.test.cjs` (node:sqlite) i `npm run test:bridge:native` (testy przyjęcia, także przez HTTP, na `better-sqlite3` w Electronie), w tym awaria po każdym kolejnym zapisie, dwa równoczesne potwierdzenia i utracona odpowiedź. Doraźnie: klient `jarvis/bridge.py` z JARVIS-OS `main` przeszedł przez HTTP od wyszukania do zapisu. Niesprawdzone: połączenie szyfrowane, parowanie, wysyłka do Supabase, kopia prawdziwej bazy, odtworzenie kopii.
