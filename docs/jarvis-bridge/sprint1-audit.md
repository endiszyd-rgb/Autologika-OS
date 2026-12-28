# GPT-101 — Audyt AutoLogika OS przed Bridge 2.0

- Plan właściciela: pokój f80f599d47, wpis #13; autoryzacja w sesji ChatGPT. Sprint 1.
- Audytowany **dokładny** commit main: `b99073a4aa61fe2363e092cb4b6cc889b0e87012` (package 1.1.28).
- Autor: ChatGPT; niezależna recenzja: Claude. Stan: REVIEW po utworzeniu PR, nie GOTOWE.
- Zakres: wyłącznie statyczny odczyt źródeł i testy syntetyczne. Bez zmian runtime, migracji, produkcji, wydania ani scalenia.

## Co już istnieje i należy wykorzystać

| Obszar | Dowód w przypiętym commicie | Wniosek |
|---|---|---|
| PC: klient/pojazd | electron/record-editing.cjs: customerData, vehicleData, createCustomer, createVehicle; IPC electron/main.cjs:528,533 | Reuse walidacji danych, relacji, VIN/rejestracji, nie duplikować SQL. |
| PC: przyjęcie | electron/order-creation.cjs: normalizeOrder, activeOrderForVehicle, insertOrder, createOrderBundle; main.cjs:595–596 | Zlecenie, notatka i zdarzenie INTAKE; klient/pojazd/zlecenie we wspólnej transakcji; aktywne zlecenie wymaga świadomej decyzji. |
| PC: terminarz | electron/appointments.cjs: createAppointment, normalizeAppointment, assertOrAuditConflict, listAppointments; main.cjs:672–673 | Wykorzystać walidację dostępności, zasoby i konflikty; finalna rezerwacja w transakcji, nie sam wynik wstępnej wyszukiwarki. |
| PWA: przyjęcie | src/platform/pwa-api.js:181–213 | Stabilne identyfikatory oparte o idempotency_key oraz upsertMany; nie zastępować identyfikatorów lokalnych cloud ID z innego urządzenia. |
| PWA: harmonogram | src/platform/pwa-schedule.mjs | Istnieją osobne reguły zasobów; wymagany test zgodności z PC, nie zakładać identycznych gwarancji. |
| Synchronizacja | electron/cloud-sync.cjs: SYNC_TABLES, buildPayload/applyPayload; src/platform/pwa-client.js: aliasy relacji, epoch i kolejka zapisów | Cloud ID rozdzielone od lokalnych ID; adapter powinien zwracać jawnie określone ID i źródło. |
| Chmura | cloud_schema_supabase.sql:26–41, polityki workshop_id=auth.uid() dla sync_records i prywatnych obiektów | Izolacja własnego konta w schemacie, nie dowód rzeczywistych uprawnień produkcji; brak zgody na dostęp. |
| Bezpieczeństwo aktualizacji | electron/db.cjs (SCHEMA_VERSION=20, createMigrationBackup, createVersionBackup); electron/database-safety.cjs (quick_check, foreign_key_check, SHA-256, finalizeBackup); electron/updater.cjs | Istnieją mechanizmy; GPT-105 ma testować ich zachowanie na izolowanej kopii, nie tworzyć drugiego systemu. |

## Stary transport a nowy Bridge

electron/main.cjs:352–435: HTTP mobile server, X-Autologika-Pin wspólny dla sesji; GET /api/orders i /api/order/:id, PATCH statusu, PUT notes/diagnostics, POST /api/intake. Istniejący interfejs to nie bezpieczny, wersjonowany kontrakt narzędzi Jarvisa. POST /api/intake tworzy klienta/pojazd/zlecenie własną ścieżką INSERT; nie deleguje do createOrderBundle i nie ma w tej ścieżce trwałego klucza idempotency. Dopasowanie VIN wymaga dodatkowego sprawdzenia relacji właściciela; sam numer telefonu lub dopasowanie VIN nigdy nie potwierdza uprawnienia. Nie wystawiać tego transportu publicznie i nie rozszerzać PIN-u o uprawnienia do finansów czy urządzeń. Bez zmiany istniejącego UI i bez usunięcia dotychczasowych tras.

### Braki P0 przed pierwszym kamieniem milowym

1. Jednoznaczny kontrakt wersjonowany, ograniczony do wyszukania klienta/pojazdu i przyjęcia z planowanym terminem diagnostyki; żadne ogólne SQL/CRUD z modelu.
2. Principal i scope na serwerze (tożsamość z uwierzytelnienia, nie z payload), ograniczenie do właściwego warsztatu. Transport w laboratoryjnej konfiguracji domyślnie wyłączony, bez użycia service_role.
3. Podgląd bez skutków ubocznych, potwierdzenie konkretnego planu przez uprawnionego operatora, krótki TTL, ponowna walidacja stanu/terminu w transakcji. Jednoznaczny wynik w postaci faktycznie zapisanych identyfikatorów oraz odczytu, nie deklaracji modelu.
4. Trwały klucz idempotency per principal+operacja, hash kanonicznego payloadu, unikalność i zapis wyniku w tej samej transakcji co zmiany; ponowienie identyczne zwraca ten sam wynik, zmieniony payload 409; równoległe próby, timeout po commicie, restart, konflikt terminu i aktywnego zlecenia muszą mieć testy.
5. Przyjęcie wraz z diagnostyką: use case obejmujący klienta, pojazd, order, notes/event i appointment. Istniejące createOrderBundle i createAppointment nie stanowią jeszcze wspólnego kontraktu atomicznego. Sprawdzić zagnieżdżone transakcje i zarezerwować pliki przed implementacją. Nie zatwierdzać zapisu, dopóki brak uzgodnionego sposobu atomowej realizacji. Pierwsza wersja lab PC, PWA/chmura jako osobny etap po dowodzie zgodności.
6. PWA createComplete zwraca istniejące zlecenie dla tego samego klucza przed porównaniem payloadu; update przebiegu może nastąpić przed bundle. Do niezależnej weryfikacji GPT-105/GPT-103; to obserwacja statyczna, nie potwierdzony scenariusz produkcyjny.
7. Brak gołosłownej gwarancji wykonania gdy PC offline: raport UNAVAILABLE/UNKNOWN i odczyt statusu operacji; bez ponowienia z nowym kluczem.

## Dowody wykonane dziś

Źródła siedmiu plików pobrane przez GitHub connector z dokładnego commitu powyżej do izolowanego scratch. Lokalny Node v24.24.0:
```
node --test audit-snapshot/tests/order-creation.test.cjs audit-snapshot/tests/pwa-sync-integrity.test.mjs
17 tests, 17 PASS, 0 FAIL, 0 SKIP
```
5 testów przyjęcia: walidacja, event/notes, duplikat aktywnego zlecenia, transakcja bundle, rollback. 12 testów PWA: rozróżnianie ID, zapis relacji, współbieżność sync, brak utraty zapisu lub przywrócenia usuniętego rekordu, zmiana sesji, refresh, równoległe aktualizacje, hydratacja, odrzucenie service-role/secret key, lifecycle i pending-write. Sztuczne dane, brak połączenia z produkcją. To testy istniejące, nie test nowego Bridge.

Dodatkowo odczyt GitHub Actions dla tego SHA, event push: Windows release [52196917344](https://github.com/endiszyd-rgb/Autologika-OS/actions/runs/52196917344) SUCCESS, iOS PWA [52196910755](https://github.com/endiszyd-rgb/Autologika-OS/actions/runs/52196910755) SUCCESS. Nie są to niezależnie ponowione buildy ani dowód działania na sprzęcie.

NOT_RUN: pełne npm ci/build/test, Electron, realne PC/iPhone/Android, prawdziwa chmura, rzeczywiste backup/restore. Próba git ls-remote HTTPS zakończyła się błędem certyfikatu środowiska; nie wyłączano walidacji TLS, użyto zatwierdzonego konektora GitHub. Nie modyfikowano bazy, danych ani runtime. Braki funkcjonalne opisane jako wymagania, nie gotowe endpointy.

## Następny krok

GPT-103: szkic minimalnego kontraktu z przykładami, poziomami potwierdzeń i gwarancjami błędu/retry. Claude: niezależna recenzja GPT-101, następnie kontraktu przed wspólną implementacją GPT-102/104 i CL-102/103/106. GPT-105 może niezależnie sprawdzić istniejące zabezpieczenia na fixture.
