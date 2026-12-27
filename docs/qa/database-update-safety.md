# Recenzja ochrony bazy podczas aktualizacji — 2026-12-25

Zakres: kod PC kandydata `a25cc819889853a5a64d80653cb092c6646aab14` (PR #100), mechanizm instalacji, migracja SQLite 18/19 → 20. Badano wyłącznie izolowane, syntetyczne bazy. Nie odczytywano danych klientów i nie zmieniano produkcyjnego Supabase. To recenzja kodu, nie ekspertyza pliku instalatora pobranego na komputer użytkownika.

## Potwierdzone problemy

| Priorytet | Miejsce przed poprawką | Wynik odtworzenia | Zabezpieczenie w poprawce |
|---|---|---|---|
| P1 | `electron/db.cjs`, `checkpointDatabase` i `createMigrationBackup` | Czytelnik trzyma starszy snapshot WAL; checkpoint zwraca `busy=1`, `log=1`, `checkpointed=0`. Baza ma 2 zatwierdzone rekordy, kopia samego `.db` ma 1. Ignorowanie wyniku checkpointu nie zapewnia pełnej kopii. | Snapshot SQLite przez `VACUUM INTO` na osobnym połączeniu odczytu, przy blokadzie `BEGIN IMMEDIATE` na połączeniu migracji. Test zachowuje oba rekordy. |
| P1 | `electron/db.cjs`, `migrate` | Wymuszony błąd przy zapisie wersji 20 pozostawia bazę wejściową 0 na wersji 19: wcześniejsze etapy są już zatwierdzone. | Jedna zewnętrzna transakcja obejmuje wszystkie etapy, inicjalizację danych i kontrolę spójności. Po błędzie pozostaje schemat 0 i jego dane. |
| P1 | `electron/db.cjs`, kod `seed` poza obsługą błędu | Błąd inicjalizacji po migracji pozostawia wersję 20, a kolejne `getDb()` zwraca wcześniej opublikowane połączenie mimo nieudanego startu. | Publikacja połączenia dopiero po udanym COMMIT; błąd inicjalizacji wycofuje migrację i zamyka połączenie. |
| P2 | `createVersionBackup` / `updater.install` | Za potwierdzenie kopii wystarczał niepusty plik/nazwa; brak ponownego otwarcia i kontroli. Równoczesne wywołania instalacji nie miały blokady. Po błędzie kopii przycisk ponawiania wskazywał stan, którego metoda instalacji nie akceptowała. | Ponowne otwarcie kopii, `quick_check`, `foreign_key_check`, wersja schematu, SHA-256 i manifest; jedna instalacja naraz, poprawne ponawianie. |

Pierwsze trzy problemy dotyczą bezpieczeństwa odtwarzania i stanu migracji. Nie są dowodem uszkodzenia rzeczywistej bazy użytkownika.

## Kolejność zabezpieczonej migracji

1. Sprawdzenie istniejącego pliku; pusty/uszkodzony plik i nowszy schemat zatrzymują start. Brak automatycznego zakładania pustego warsztatu w ich miejscu.
2. Sprawdzenie spójności oraz ustawienie trwałości `synchronous=FULL`.
3. Blokada zapisu `BEGIN IMMEDIATE`, ponowne sprawdzenie wersji i utworzenie spójnej kopii zawierającej zatwierdzony WAL.
4. Kopia powstaje jako `.partial`. Jest ponownie otwierana tylko do odczytu, sprawdzana, synchronizowana na dysk i haszowana. Dopiero potem otrzymuje docelową nazwę i manifest. Niepełny plik nie stanowi potwierdzonej kopii.
5. Migracje i inicjalizacja w jednej transakcji. Końcowa kontrola SQLite, relacji i wersji schematu przed COMMIT. Ustawienie FK dla przebudowy starej tabeli pojazdów następuje przed transakcją.
6. Awaria kopii, migracji lub inicjalizacji blokuje uruchomienie aplikacji. Błąd migracji wycofuje zmiany; nie nadpisujemy bazy automatycznie kopią ani nie usuwamy danych dla „naprawienia” FK.

Kopia z `VACUUM INTO` zachowuje logiczne dane; nie jest kopią identyczną bajtowo. Tabele aplikacji identyfikują rekordy jawnymi kluczami. SHA-256 służy wykrywaniu uszkodzeń kopii, nie uwierzytelnianiu jej pochodzenia.

## Sprawdzenie

- 13 testów na rzeczywistym `better-sqlite3` uruchamianym w ABI Electron, bez interfejsu graficznego: zablokowany checkpoint/WAL, błąd późnej migracji, błąd seed i czysta ponowna próba, brak miejsca, pusty/uszkodzony plik, downgrade, osierocone rekordy, przerwanie procesu podczas migracji i przed publikacją kopii, pełne aktualizacje 18/19, podpisane dokumenty, manifest, uszkodzona kopia i błąd fsync.
- 4 testy updatera: równoczesna instalacja, brak sprawdzonej kopii, ponawianie po awarii backupu i błąd startu instalatora.
- Lokalne pełne `npm test` na Node 22 po `npm ci`: 346 CJS + 610 MJS zaliczonych, jeden opcjonalny test DOM Playwright pominięty. Audyt połączeń UI i kompilacja Vite/PWA OK.
- Testy symulują błędy i przerwanie procesu. Nie przeprowadzono fizycznego odcięcia zasilania ani testu na bazie użytkownika.

## Bramka przed wdrożeniem

- Włączyć poprawkę do wspólnego kandydata i powtórzyć kontrole Windows/Linux oraz migracji pełnej bazy. Sama zielona kompilacja nie sprawdza odzyskiwania danych.
- Nie uruchamiać starszego programu na nowszej bazie ani nie wymuszać obniżenia `user_version`.
- Zachować kopię całego profilu aplikacji po jej zamknięciu, także lokalnych dokumentów i załączników. Sam plik `.db` nie zawiera bajtów plików wskazanych ścieżkami.
- Potwierdzić osobną, odtwarzalną kopię produkcyjnego Supabase **oraz** plików Storage przed wdrożeniem migracji szkód/kursora. Synchronizacja nie zastępuje backupu; dump PostgreSQL nie kopiuje obiektów Storage. W tej recenzji nie zweryfikowano aktualnej dostępności kopii zarządzanej produkcji.
- Używać wykonawcy migracji gwarantującego transakcję; przetestować odtworzenie i ponowne wykonanie migracji na lokalnej, bezpłatnej instancji. Brak zgody na płatne zasoby.
- Na błędzie zatrzymać program, zachować cały profil z plikami `.db`, `-wal`, `-shm`, kopiami i logiem. Nie usuwać WAL/SHM z działającej bazy. Najpierw otworzyć kopię w odizolowanym katalogu i sprawdzić SQLite, schemat i ważne dane; dopiero potem decydować o przywróceniu oraz wersji aplikacji. Nie podłączać niezweryfikowanej starej kopii do automatycznej synchronizacji.

Brak pełnego automatycznego odtwarzania jest celowy: nadpisanie aktywnej bazy starszą kopią może utracić późniejsze zapisy i rozbiec się z chmurą. Lokalne kopie nie chronią przed utratą całego dysku; potrzebna jest dodatkowa kopia poza tym urządzeniem.

## Dokumentacja techniczna

- https://www.sqlite.org/lang_vacuum.html — `VACUUM INTO` jako spójny snapshot, ograniczenia przerwania i rowid.
- https://www.sqlite.org/backup.html — backup działającej bazy przez mechanizm SQLite.
- https://www.sqlite.org/pragma.html#pragma_foreign_keys — zmiana FK poza transakcją.

Status: poprawka do recenzji; ta praca nie scala ani nie publikuje kandydata i nie wykonuje migracji produkcji.
