# GPT-102: odczyty Bridge v1

Implementacja części odczytowej kontraktu z `06d6182` (bez zmian w kontrakcie). Autor: Claude, w zastępstwie ChatGPT, za zgodą Andreasa z 2026-12-29.

## Co jest

| Plik | Rola |
|---|---|
| `electron/bridge/server.cjs` | uwierzytelnienie, zakresy, limity, generacja, odpowiedzi HTTP |
| `electron/bridge/reads.cjs` | klienci, pojazdy, stanowiska, wolny termin |
| `electron/bridge/strict-json.cjs` | odrzucenie powtórzonych kluczy i niepoprawnego Unicode |
| `electron/appointments.cjs` | wydzielone `slotProblems`: ta sama reguła dla terminarza i Bridge |

Moduł działa tylko po sparowaniu JARVIS-a przez właściciela (`pairing.md`); domyślnie nie ma portu ani kluczy. `capabilities` zgłasza `READ_ONLY`, dopóki nie podłączono przyjęcia auta (`intake.md`).

## Zasady

- Domyślnie odmowa: bez `enabled === true`, `recovery === false` i kompletnej tożsamości każde żądanie dostaje 503.
- W pamięci konfiguracji jest tylko SHA-256 klucza urządzenia (klucz ma co najmniej 32 losowe znaki). Stan, generacja, klucz i uprawnienia są sprawdzane ponownie po odebraniu treści.
- Poza tym komputerem tylko połączenie szyfrowane. Żądania ze stron (`Origin`) są odrzucane.
- Na czas odczytu włączone jest `PRAGMA query_only`, więc SQLite sam odmawia zapisu.
- Limity: treść 16 KB i 5 s, 20 wyników z oznaczeniem `truncated`, 120 żądań na minutę na urządzenie, 10 nieudanych prób klucza na minutę na adres.
- Telefon i VIN wracają tylko jako końcówka.

## Decyzje, które trzeba znać przy GPT-104

1. **Auto bez właściciela** (`customer_id` puste): kontrakt wymaga `customer_ref`, więc wyszukiwanie zwraca 409 `IDENTITY_CONFLICT`. Pominięcie auta wyglądałoby jak „nie ma go w bazie” i skończyło duplikatem.
2. **Przesunięcie czasu** musi zgadzać się z czasem polskim w danym dniu albo być `Z`. Godzina, której nie ma przy zmianie czasu, jest odrzucana.
3. **Odnośnik** to rodzaj i `cloud_id`, np. `customer_…`. Numer wiersza SQLite nigdy nie wychodzi.
4. `generation` i `recovery` podaje wywołujący przez `getState`. Skąd się biorą, ustala GPT-104. `databaseRewound` z #116 jest tylko jednym z sygnałów, nie jedynym dowodem.

## Sprawdzone

`node --test tests/bridge-reads.test.cjs`: 18 testów przez prawdziwe HTTP, na pełnym schemacie 20 z `getDb()` i danych syntetycznych. Każda odpowiedź jest porównywana ze schematem z OpenAPI. Doraźnie: klient JARVIS (JARVIS-OS #19) odczytał z tego serwera klienta, auto, stanowisko i termin.

## NOT_RUN

Natywny Electron i better-sqlite3 (w testach `node:sqlite`), TLS z przypiętym certyfikatem, parowanie urządzenia, prawdziwa baza, wydajność przy tysiącach klientów.
