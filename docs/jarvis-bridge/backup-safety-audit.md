# GPT-105 — kopia, migracja i synchronizacja przed Bridge 2.0

Baseline AutoLogika OS 1.1.28, main `b99073a4aa61fe2363e092cb4b6cc889b0e87012`. Zakres: wyłącznie repozytorium i syntetyczne, odizolowane bazy. Nie odczytano ani nie zmieniono produkcji, nie uruchomiono integracji płatnej, nie wdrożono aplikacji.

## Wynik

Istniejące mechanizmy z #108 są podstawą; nie tworzymy drugiego systemu backupu. `electron/db.cjs` trzyma blokadę zapisu podczas migracji, wykonuje VACUUM INTO z osobnego połączenia, weryfikuje schemat i spójność, a migrację wraz z seedem zatwierdza w jednej transakcji. `database-safety.cjs` weryfikuje kopię, oblicza SHA-256, publikuje plik i manifest. `createVersionBackup` używa SQLite online backup. Zmiany Bridge powinny przechodzić tą samą ścieżką, bez samodzielnych ALTER TABLE lub zapisu z Jarvisa.

### Dowód odtwarzalny

Node 24.24.0, Linux, SQLite z node:sqlite, bez Electron/better-sqlite3 w tym środowisku. Uruchomiono 53/53 testy:

- 4 nowe `tests/jarvis-bridge-backup-safety.test.cjs`: zatwierdzony syntetyczny order, appointment i sync_queue w przypiętym WAL, kopia, manifest i osobny zapis po odtworzeniu; odrzucenie niewłaściwego schematu oraz osieroconych FK; wykrycie zmiany bajtów przez hash; zwykły vs wymuszony full pull przy cofniętej lokalnej bazie.
- 30 istniejących `tests/cloud-sync.test.cjs` i 7 `tests/database-migration.test.cjs` — oryginalnie z baseline; rzeczywiste funkcje z repo, rzeczywiste SQLite, mock transportu w testach.
- 12 istniejących `tests/pwa-sync-integrity.test.mjs`: m.in. konflikty odczyt–zapis, wylogowanie i identyfikatory chmurowe.

W pełnym checkout z zależnościami: `node --test tests/jarvis-bridge-backup-safety.test.cjs tests/cloud-sync.test.cjs tests/database-migration.test.cjs tests/pwa-sync-integrity.test.mjs`. Lokalnie pliki pobrane przez GitHub connector, a dla importów Electron i better-sqlite3 użyto wyłącznie stubów (nie otwierają profilu ani natywnej bazy; rzeczywisty SQLite via node:sqlite). Test backupu używa adaptera składni pragma, nie native createVersionBackup. Historyczne native testy #108 i niezależna recenzja Claude `docs/qa/database-update-safety-independent.md` pozostają ważnym kontekstem, nie są nowym wykonaniem. Pełny npm test, native Electron getDb/aktualizacja, realny PostgreSQL/Storage, fizyczne odcięcie zasilania: NOT_RUN.

### Ryzyko P1 przed aktywacją Bridge: lokalny restore i kursor

Znana luka z wcześniejszej recenzji #108 istnieje nadal. `electron/cloud-sync.cjs:227–238`: kursor zapisany poza DB w cloud-sync.json; po odtworzeniu starego SQLite z nowszym kursorem 700, serwer ma 705, a brakujący rekord został zapisany z xid 500. Zwykłe pobranie nie zwraca rekordu. Test wymuszonego pullRows(conf, db, true) znajduje go, bez zmian kolejki. To test read-only pobierania na mock REST, nie potwierdzenie kompletnego restore online. Automatyczny pełny odczyt co 24 h jest warunkowy (brak pending); zwykłe syncNow najpierw wysyła kolejkę. Nie ma publicznego trybu kontrolowanego restore, który gwarantuje pull przed push. Odtworzone rekordy mogą być niekompletne, więc Bridge nie może na ich podstawie automatycznie rozstrzygać duplikatów.

Proponowane niezależne zadanie GPT-105-RESTORE-GATE: lokalny stan/generacja backupu związany z kursorem, wykrycie przywrócenia oraz bezpieczny tryb reconciliation przed ponownym włączeniem Bridge; zatrzymanie push w tym trybie i zachowanie kolejki do świadomej decyzji operatora. Test dwóch sztucznych urządzeń, stary restore, pending UPSERT/DELETE, ten sam workshop, brak sieci oraz wznowienie. Bez dostępu do produkcji i bez automatycznego kasowania kolejki. Zmianę runtime uzgodnić z Claude przed implementacją, aby nie rozjechać wspólnego kontraktu.

## Procedura/gate (przed przyszłym wdrożeniem, nie wykonywana na produkcji)

1. Zatrzymać Bridge i synchronizację, zamknąć aplikację. Zachować bieżący pełny profil PC (SQLite, WAL/SHM, konfiguracja chroniona, załączniki, dokumenty, zdjęcia), osobno od wybranej starszej kopii. Nie kasować plików WAL/SHM działającej bazy.
2. Zweryfikować kopię offline: manifest + SHA-256/rozmiar, quick_check, foreign_key_check, schemaVersion, liczby i tożsamość zleceń/klientów/pojazdów/terminów, podpisy i kolejkę. Otworzyć jedynie w izolowanym katalogu bez sieci, zgodną wersją aplikacji; migrację próbować na kopii. Nie wymuszać downgrade.
3. Dla przyszłego Bridge zachować wraz z danymi rejestr idempotency, confirmation/audit i identyfikatory chmurowe; sprawdzić, czy ponowienie po restore nie tworzy drugiego zlecenia. Wymaga przyszłego kontraktu i testu E2E, więc dziś NOT_RUN.
4. Supabase: osobny spójny dump schematu i danych oraz osobne pliki Storage z manifestem/hashami; izolowane odtworzenie i test RLS, referencji i liczby plików. Nie traktować synchronizacji ani samego dumpu jako kopii wszystkich bajtów. W tej pracy produkcja nietknięta; gate niepotwierdzony.
5. Zatwierdzić kontrolowane reconciliation, pełny odczyt i konflikty kolejki przed włączeniem push i Bridge. Nie dopuszczać do operacji głosowych na niezweryfikowanej bazie; bez samego przełączenia kursora w produkcji.
6. Przy awarii zachować obie kopie i logi; operator osobno autoryzuje rzeczywiste odtworzenie, migrację i wdrożenie.

Stan: REVIEW; Claude proszony o niezależną recenzję testów, ryzyka kursora oraz bramek. Bez merge, release i produkcji.