# Recenzja 2026-12-25 — ChatGPT

Zakres: RV-CLM-01 (#98), RV-56–62 (#101–107). Tylko recenzja, bez merge, wydania, środowisk płatnych i zmian produkcji. Testy lokalne na oddzielnych kopiach istniejących snapshotów; zmienione pliki pobrane z konkretnych HEAD PR przez GitHub. Nie jest to pełny checkout czystych commitów. Dla #98/#102/#106/#107 baza kopii kandydata ffc88c7 (zawiera poprzednią wersję #98 i #99), nałożono aktualne pliki odpowiednich PR oraz ich przodków; dla pozostałych kopia wcześniejszej bazy i pliki konkretnego PR. Przy pierwszym przebiegu #98 starsza kopia brakowała assistant.cjs z 966dd91; po poprawieniu bazy 62/62. Brak fizycznych telefonów i ref OS2. Wszystkie wymienione CI bieżących HEAD zielone.

## Wynik

| PR | HEAD | Wynik | Dowód |
|---|---|---|---|
| #98 | 4d2e8e5 | BLOCKED P1 | 62/62 claims (Node 24.24), CI 51688823165/51688823183/51688823194; BUG-CLM-V19-UPGRADE |
| #101 | 52a6370 | DONE zakres | 3/3 PWA archive/release, CI 51688954970 |
| #102 | 087dbe7 | BLOCKED P2 | 9/9 sync received, CI 51690477361/51690477377; BUG-SYNC-RECEIVED-LONG-TX |
| #103 | cc000e6 | DONE zakres | 26/26 Europe/Warsaw i 26/26 UTC, CI 51691994639/51691994668 |
| #104 | 86c5413 | DONE zakres | 2/2 deletion impact, CI 51693897053/51693897070 |
| #105 | 8c59a4b | DONE zakres | CI 51735323628 job 159933518830 (claims PC + iPhone/Android wykonane, nie skip) |
| #106 | 0aeb49c | DONE zakres | 7/7 interest, 3 ręczne przeliczenia, CI 51736796499 |
| #107 | e012eb6 | BLOCKED P2 | 47/47 model/service/interest, CI 51737655897; BUG-CLM-PROFIT-EXPORT |

## P1 BUG-CLM-V19-UPGRADE

- #98 HEAD: electron/db.cjs:10,76,158-159, blob 816566aff453cb96a536b7623b622ef50f306bc5. SCHEMA_VERSION=19; migrate zwraca przy currentVersion>=19.
- #100 ffc88c7: electron/claims-schema.cjs blob 3e9782bb85aecebb465a7d12ea91c3569326936f: brak superseded_at. #98 HEAD electron/claims-schema.cjs:38,44 dodaje w V19. claims-sync.cjs:92,97 operuje na nowej kolumnie.
- Repro Node SQLite DatabaseSync(':memory:'): zbudować podstawowe tabele z setup() tests/claims-service.test.cjs, uruchomić migrateSchemaV19 ze starego #100, ustawić PRAGMA user_version=19. Wywołać dokładne ciało migrate(db,currentVersion) z aktualnego electron/db.cjs (VM, SCHEMA_VERSION=19, aktualne migrateSchemaV19). PRAGMA table_info(claim_documents) → 14 kolumn, superseded_at nie istnieje. UPDATE claim_documents SET superseded_at=? WHERE id=? → no such column: superseded_at. Jawne wywołanie aktualnego migrateSchemaV19 dodaje kolumnę.
- Ryzyko wyłącznie dla istniejącego schematu 19 (np. instalator testowy użytkownika) lub kolizji z inną migracją; nowa baza przechodzi istniejące testy. Nie wiadomo, czy użytkownik zainstalował testowy build. Poprawka: nowa migracja z kopią bezpieczeństwa, test starych i świeżych baz, zachowanie danych i konflikt podpisów po update. Sprawdzić również OS2.

## P2 BUG-SYNC-RECEIVED-LONG-TX

- #102 supabase/migrations/20261225_sync_received_at.sql: trigger BEFORE nadaje clock_timestamp(); electron/cloud-sync.cjs:206,208,233-237 zakładka 60 s i pełny pull co 24h tylko bez pending.
- Repro: test rzeczywistej pullRows z mock REST, lastReceivedAt=12:02, świeżo widoczny row.received_at=12:00 (transakcja zatwierdzona po wcześniejszym pull), clock=12:03. GET received_at=gte.12:01; rows=[]; forceFull=true → rows=[row]. Pokazuje ograniczenie algorytmu, nie produkcyjny incydent. Test dłuższej transakcji na lokalnym Postgres/REST, jawna gwarancja i bounded recovery, nie zgubić zwykłych zmian offline.

## P2 BUG-CLM-PROFIT-EXPORT

- #107 shared/claims/service.cjs:155–161 overview nie przekazuje orderItems; 255–259 CSV bez statusu brakującego kosztu; claimMoney domyślnie orderItems=[].
- Repro SQLite: setup() z tests/claims-service.test.cjs, create szkody na order_id=1; UPDATE orders SET parts_sale=3000,parts_cost=0 WHERE id=1; INSERT INTO order_items(id,order_id,kind,name,qty,unit_price,unit_cost) VALUES(5,1,'CZESC','Zderzak',1,3000,0); status szkody ZAMKNIETA. M.claimMoney(await S.get()) → missingCost 1, profit 3000; S.overview() → missingCost 0, profit 3000, totalProfit 3000; S.exportCsv({type:'CLAIMS'}) → kolumny Koszt;Zysk 0;3000 bez ostrzeżenia. Oznaczyć brak kosztów także w agregatach i eksporcie; nie prezentować maksymalnego możliwego zysku jako rzeczywistego.
 
## Pozostałe dowody

- #98 realny lokalny Supabase Actions 51688823194 job 159781942315: start fresh unlinked, baseline + claims migration 2x, real Auth/PostgREST/Storage synthetic users i teardown success. #102 51690477377 job 159787397233 również wszystkie kroki success. Żadna produkcyjna konfiguracja nie dotknięta.
- #101 porównanie PC releaseOrder/archiveOrder: stop przed zmianą, WYDANE + wait_state BRAK, nie dotyka innych timerów. Istniejące już zamknięte zlecenia z dawniejszym niezamkniętym licznikiem nie są naprawiane automatycznie (także PC zwraca dla wcześniej zarchiwizowanego); nie jest nową regresją. Weryfikacja rzeczywistego telefonu po integracji.
- #104 backend electron/entity-deletion.cjs stock returned/kept, payments total; wszystkie 3 ścieżki UI. PWA blokuje trwałe usuwanie.
- #106 obliczenia: 10 000 × 0,0925 × 30/365=76,03; (6 000×0,0925×10/365)+(1 000×0,0925×20/365)=20,28; dwa okresy 10 000×0,095×16/365 i 10 000×0,0925×6/365 (zaokrąglenia okresowe 41,64 + 15,21)=56,85. Wszystkie 17 stawek zgodne z oficjalną tabelą ZUS https://www.zus.pl/pl/baza-wiedzy/skladki-wskazniki-odsetki/odsetki/wysokosc-odsetek-ustawowych ; bezpośrednio m.in. https://eli.gov.pl/api/acts/MP/2026/367/text.pdf oraz M.P. 2022 poz. 109,285,586,943; 2023 poz. 1061,1123; 2025 poz. 540,685,1015,1308. Pole {{interest}} sprawdzone w wezwaniu. Kwota pomocnicza, nie porada prawna.
- #99 pozostaje niezależna ocena Codex (kod ChatGPT); #100 ffc88c7 nie zawiera aktualnych 3 commitów #98 ani nowych PR. #80/#3 poza zakresem. Nie scalać ani publikować na podstawie tej recenzji. 
