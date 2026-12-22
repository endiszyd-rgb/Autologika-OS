# Work log
2026-12-13: initialized shared workflow documentation. Historical PR #25/#26/#27 reported; verify before treating as completed. No application changes or build in this setup.
2026-12-13: assigned five queue tasks to ChatGPT, Codex and Claude with backups; defined claim leases, conflict checks, blocker handoff and completion evidence. External agents not yet configured or launched.

2026-12-13: UI-01 PR #26 ea8372ef5b7e282fb4d67d718229fe04ecc7ffe9: desktop order typography, secondary scan action border, 40px quick actions and keyboard focus. Diff verified; no PR workflow runs returned; build/visual tests pending. Claim released, REVIEW.

2026-12-13: UI-03 PR #28 2b9a9847ab09d9a0db6debb978012f7efc3c91e7 (Claude): intake customer picker replaced with one search over customers (name/phone/company/e-mail) and vehicles (plate/VIN) with clickable results; Enter picks exact/single result; duplicate 'Nowy klient' button removed; save button shows explicit blockers (intakeSaveBlockers); Ctrl+Enter saves. New model functions searchIntakeRecords, intakeSaveBlockers with tests. Build and mjs tests passed; visual/Electron tests pending QA-01.

2026-12-13: CI-01 PR #29 f92e0fe (Claude): .github/workflows/pr-checks.yml for every PR - npm ci, rebuild, npm test, vite build; Electron test:layout and test:ui under xvfb with screenshot artifacts (test:ui non-blocking until QA-02). First run on #29: tests/build success, layout success, ui-preview failure (pre-existing).
2026-12-13: UI-03 PR #28 67ba9ed (Claude): scripts/ui-preview.cjs intake scenario adapted to the unified search (customer by name result, vehicle by exact plate/VIN); found during full Electron run. Registered QA-02 for pre-existing .pendingbox failure.

2026-12-13: QA-02 PR #30 def82ce (Claude): npm run test:ui green again - ui-preview.cjs assertions updated for order-center UI removed in 9a02f02/c97934a (pendingbox, catalog checkboxes, Przypisz części, quickGrid, time START). Test-only; npm test 262+242 OK.

2026-12-14: UI-04 PR #31 ca190b0 (Claude): Terminarz day load meter - booked hours vs capacity (bays x opening hours), colour levels free/busy/full, bay filter aware, a11y meter. New dayLoad() with test. npm test 262+243, vite build, test:layout OK; test:ui OK with PR #30 script.

2026-12-14: QA-01 (Claude): local Electron verification - #26 all green (with #30 ui-preview script); #27 tests/build/layout green, test:ui fails on intentional flat order tabs (handoff Codex); #21 superseded by main, recommend close. No code changes.

- 2026-12-14 ChatGPT UI-02: PR #27 f4724d0b89306bf0381bfa2a867ea93e4357dbc4; adapted UI smoke test to flat 15 tabs, End=release, single repair action; incorporated QA-02 test fixes (base script identical to main); Electron tests not run here, pending CI/local verification.

2026-12-14: QA-03 (Claude): PR #27 f4724d0 full local Electron verification green (npm test 262+242, vite build, test:layout, test:ui); merges cleanly with #30. No code changes.

2026-12-14: UI-05 PR #32 2395ddc (Claude): correct Polish plural forms in PC counters via shared pluralPl/countPl (format.mjs) + tests/format-plural.test.mjs. npm test 262+245, vite build, test:layout OK; test:ui OK with PR #30 script.

2026-12-14: UI-06 closed obsolete (src/dashboard.jsx unused since 1.1.10; Hala Pulpit already has day labels and overflow link). QA-04 PR #33 d6c52e2: tests/src-reachability.test.mjs - fails on any new unreachable src module; known dead: src/dashboard.jsx, src/order-workspace.jsx/.css (removal = Andreas decision).

2026-12-14: UI-07 PR #34 43407de (Claude): Pulpit 'Zlecenie na stanowisko' search uses shared filterOrderRows; Enter assigns single result; test added. Reciprocal follow-ups registered for Codex: RV-01, RV-02 (incl. #34), CI-02.

2026-12-14: UI-08 PR #35 b1f5196 (Claude): Workflow board - stage change by ← / → buttons (keyboard, touch), no-op/foreign drops ignored, API error toast; src/workflow-model.mjs + tests. npm test 262+244, vite build, test:layout, test:ui (#30 script) OK. Successor RV-02 (extended).

2026-12-14: UI-09 PR #36 1e4701f (Claude): Autologika Care - reminder form with explicit vehicle search (no preselected first vehicle), date-or-mileage validation, presets, relative due labels, error toast; src/care-model.mjs + tests. npm test 262+250, vite build, test:layout, test:ui (#30 script) OK. Successor RV-02 (extended).

2026-12-14: UI-10 PR #37 03d0681 (Claude): Cennik Autologiki - word search (any order, no diacritics), Bez ceny/Zmienione filters with counts, save blockers, Ctrl+Enter, error toasts; src/catalog-price-book-model.mjs + tests. npm test 262+248, vite build, test:layout, test:ui (#30 script) OK. Successor RV-02 (extended).

2026-12-14: UI-11 PR #38 14e0ee6 (Claude): Centrum części - inventory search in '+ Część do zlecenia': words any order, no diacritics (Ł), part/OE numbers without spaces, universal parts listed after vehicle-fitting ones; src/vehicle-part-match.js + tests. npm test 262+244, vite build, test:layout, test:ui (#30 script) OK. Successor RV-02 (extended).

2026-12-14: UI-12 PR #39 cdde535 (Claude): Diagnostyka - stale-response guard for the diagnostics card, save/error toasts, order search with default DIAGNOZA; Baza wiedzy errors + no duplicate case + plural; Asystent error handling + Ctrl+Enter; src/diagnostic-screens-model.mjs + tests. npm test 262+250, vite build, test:layout, test:ui (#30 script) OK. Successors RV-02 (extended), BUG-01 (Codex, UTC time display).

2026-12-14: BUG-01 PR #40 56da5f8 (Claude): shared DB time helper src/db-time.mjs (SQLite CURRENT_TIMESTAMP = UTC) + tests; Historia zmian wyceny shows local 'dziś/wczoraj/dd.mm.rrrr HH:MM' instead of raw UTC text. npm test 262+248, vite build, test:layout, test:ui (#30 script) OK. Successor BUG-02 (Codex: review #40 + main.jsx timeline).

2026-12-14: UI-13 PR #41 8a21ac3 (Claude): Organizacja warsztatu - bay names kept when the count field is cleared/retyped, add/remove/reorder bays, save blockers instead of silent normalization, HH:00 selects, dirty state + undo, warning about upcoming appointments/Hala assignment on renamed/removed bays; src/workshop-layout-model.mjs + tests. npm test 262+250, vite build, test:layout, test:ui (#30 script) OK. Successor RV-03.

2026-12-14: QA-05 (Claude): all 17 open PRs (#25-#41) merge together without conflicts; combined tree passes npm test 262+292, vite build, test:layout, test:ui. No app code changed.

2026-12-14: UI-14 PR #42 32d31b1 (Claude): Dokumentacja techniczna - safe edits (error toasts, one save per action, stale-response guard, hotspot delete confirmation, Ctrl+Enter), word search without diacritics for catalog tree and documents, plurals; src/technical-manual-model.mjs + tests. npm test 262+251, vite build, test:layout, test:ui (#30 script) OK. Successor RV-04 (Codex).

2026-12-14: UI-15 PR #43 49a22db (Claude): Centrum zlecenia - Podgląd zlecenia shows Nadpłata instead of 'Do zapłaty 0,00', Koszty tile warns 'Nadpłata – sprawdź rozliczenie' instead of 'Rozliczone' (shared balanceSummary), Polish plural counters in photo card/stages/preview/section tiles. npm test 262+246, vite build, test:layout OK, test:ui (#30 script) OK, Electron one-off check OK. Successors RV-05, BUG-03 (Codex).

2026-12-15: UI-16 PR #44 12e03dd (Claude): Należności - search, aging since release, filters/chips, sort, load error + retry; lazy src/debtors-screen.jsx + src/debtors-model.mjs + tests. npm test 262+248, vite build, test:layout, test:ui (#30 script) OK. Successor RV-06 (Codex).
- 2026-12-15 (Claude) UI-17: PR #45 815ccd6 – Do uwagi: wyszukiwanie klient/auto/#zlecenie, wiek spraw UTC, odmiana, obsługa błędów, Enter/Esc. Następnik RV-07 (Codex).
- 2026-12-15 Claude UI-18: PR #46 (ui/employees-roster, b958fae) – Pracownicy: kartoteka z edycją/dezaktywacją/przywróceniem, bezpieczny formularz, stan błędu, odmiana. Następnik RV-08 (Codex).
- 2026-12-15 Claude UI-19: PR #47 (ui/schedule-search-move, 999f70c, baza #31) – Terminarz: wyszukiwanie słowami, przenoszenie wizyty ←/→, odmiana licznika wizyt. Następnik RV-09 (Codex).
- 2026-12-15 Claude UI-20: PR #48 (ui/new-order-safe-pick, a1102a3) – Nowe zlecenie: bez domyślnego pojazdu/klienta, wyszukiwanie słowami, Enter, powody blokady, Ctrl+Enter, odmiana; fokus autoFocus w oknach. Następnik RV-10 (Codex).
- 2026-12-15 Claude QA-06: integracja wszystkich otwartych PR #25-#48 – 0 konfliktów tekstowych, wykryte 2 wady łączenia/testów (BUG-04, BUG-05), po poprawkach pełny zestaw testów zielony.
- 2026-12-15 Claude BUG-04: PR #46 (3150841) – countWithForms zamiast countPl (build po połączeniu z #32). Następnik RV-08.
- 2026-12-15 Claude BUG-05: PR #47 (9c53c4e) – audyt UI Terminarza (npm test exit 0). Następnik RV-09.
- 2026-12-15 Claude UI-21: PR #49 (01570e2) – przyjęcie dostawy: ochrona poprawek, numery wierszy w błędach, różnica sumy, odmiana. Następnik RV-11.
- 2026-12-15 Claude BUG-06: PR #49 (f8f64a6) – countWithForms zamiast countPl; #49 kolidował z #32 (konflikt tekstowy + podwójny import countPl łamiący vite build). Rozwiązanie konfliktu opisane w PR. Następnik RV-11 (rozszerzony).
- 2026-12-15 (Claude) BUG-07: PR #43 8cafebe – plakietka „Podsumowanie finansowe” pokazuje „Nadpłata” zamiast „Rozliczone” przy wpłacie ponad kwotę zlecenia (financeBadge + testy). RV-05 wznowione (TODO).
- 2026-12-15 (Claude) UI-22: PR #50 ab450af – Klienci / auta: pełna lista właścicieli w edytorze pojazdu (była przefiltrowana wyszukiwarką), wyszukiwanie klientów/pojazdów słowami bez polskich znaków (telefon, rejestracja auta klienta), licznik N z M, wczytywanie/błąd z ponowieniem, Enter/Esc. Następnik RV-12 (Codex).
- 2026-12-15 (Claude) UI-23: PR #51 9d89dc5 – paleta Ctrl+K: wyszukiwanie słowami bez polskich znaków (rejestracja/telefon bez spacji, #id), ranking, przejście do modułów, komunikat błędu z ponowieniem zamiast fałszywego „Brak wyników”, klawiatura/listbox. QA integracji main+#25…#50 zielone. Następnik RV-13 (Codex).
- 2026-12-15 (Claude) UI-24: PR #52 a9fe575 – Rozliczenie › Płatność: usunięcie wpłaty tylko po potwierdzeniu, brak podwójnych wpłat/dokumentów, widoczna nadpłata (panel + podsumowanie) z potwierdzeniem, kwota z przecinkiem i powody blokady, wpłaty z groszami, czas UTC, duplikat numeru dokumentu; kolejka okien potwierdzenia nie dziedziczy stanu. Następnik RV-14 (Codex).
- 2026-12-15 (Claude) UI-25: PR #53 89f83e8 – Pulpit/Hala: stanowiska po terminie (koniec wizyty z terminarza lub termin zlecenia w przeszłości) z bursztynową ramką i „po terminie · 1 h 52 min”, plakietka w szczegółach, licznik „N aut po terminie” w powitaniu; auto gotowe – tylko „odbiór po terminie”. Testy modelu. Następnik RV-15 (Codex).
- 2026-12-15 Claude UI-26: PR #54 (9dff981) Centrum części › Zamówienia – „Oznacz zamówione” bez window.prompt (Electron), wyszukiwarka, obsługa błędów; RV-16 i BUG-08 zarejestrowane.
- 2026-12-15 Claude BUG-08: PR #55 (cceda5d) PWA – zmiana statusu części nie kasuje nr zamówienia i ETA; test regresji; RV-17 zarejestrowane.
- 2026-12-15 Claude UI-27: PR #56 (55ba45b) Zlecenie › Przypomnienia serwisowe – wymagany termin (data lub przebieg), ostrzeżenia z potwierdzeniem, szybkie terminy, blokada podwójnego zapisu, obsługa błędów, czytelne daty i status pilności; RV-18 zarejestrowane.
- 2026-12-15 Claude UI-28: PR #57 (ef86e51) Stan pojazdu › Plan obsług – „Zapisz przypomnienie” bez duplikatów przy podwójnym kliknięciu, komunikat sukcesu/błędu; RV-19 zarejestrowane.
- 2026-12-15 Claude UI-29 -> REVIEW: PR #58 da34a51 (edycja części: dostawca, błędy, podwójny zapis; nowy dostawca bez duplikatów; błąd zmiany statusu). Następnik RV-20 (Codex).
- 2026-12-15 (Claude) UI-30 → REVIEW: PR #59 (c3037cd) – edytory klienta i pojazdu: przebieg ze spacjami, powody blokady przed zapisem, duplikaty klienta (telefon/e-mail) i pojazdu (rej./VIN), potwierdzenie zmniejszenia przebiegu, blokada podwójnego zapisu. Następnik RV-21 (Codex).
- 2026-12-15 (Claude) UI-31 → REVIEW: PR #60 (6bb4697) – Zlecenie › Kontakt z klientem: blokada podwójnego zapisu i „odpowiedź otrzymana”, błędy jako komunikat, telefon/SMS wyłączone bez numeru, czas SQLite UTC pokazywany lokalnie, termin odpowiedzi z szybkimi wyborami i ostrzeżeniem, licznik oczekujących. Następnik RV-22 (Codex). QA integracji main+#25…#59: zielone.
- 2026-12-15 (Claude) BUG-CONTACT-01 → REVIEW: PR #60 c4a2144 – błąd odświeżenia po udanym zapisie kontaktu nie udaje niezapisanego; parseContactTime odrzuca 10:60/24:00/:60 (uwagi RV-22). Następnik: istniejące RV-22.
- 2026-12-15 (Claude) UI-32 → REVIEW: PR #61 (128ab70) – Akceptacje klienta: potwierdzenie „✓ akceptuj”/„× odrzuć” w Historii decyzji do wycen, błąd backendu widoczny w oknie (było: nieobsłużone odrzucenie), podwójny klik = 1 wywołanie, tryb klienta odblokowany po błędzie decyzji. Następnik RV-23 (Codex).
- 2026-12-15 (Claude) UI-33 → REVIEW: PR #62 (dd5f06a) – Wydanie pojazdu: błąd closeout.complete pokazany jako komunikat, przycisk nie zostaje w „WYDAWANIE…”; odmowa z odświeżeniem; blokada useRef. Następnik RV-24 (Codex).
- 2026-12-15 (Claude) BUG-09 → REVIEW: PR #63 (43ace69) – Do uwagi / licznik pulpitu: minione terminy odpowiedzi klienta i ETA części widoczne od razu (było: zimą 1 h, latem 2 h później – porównanie czasu lokalnego z UTC); licznik odpowiedzi zgodny z listą. Następnik RV-25 (Codex).
- 2026-12-15 (Claude) UI-34 → REVIEW: PR #64 (648ab4e) – Kontrola jakości: „✓ Wszystko OK” nie nadpisuje już punktów „Poprawa” i „N/D” (było: utrata uwag przed wydaniem), wyłączone przy problemach, „Pozostałe OK (n)”; błędy notatek kontroli i PDF wydania widoczne. Następnik RV-26 (Codex).
- 2026-12-15 (Claude) QA-07 → DONE: integracja 40 otwartych PR #25-#64 bez nowych konfliktów ani wad (pełne testy na połączonym drzewie zielone). Bez zmian kodu.
- 2026-12-15 (Claude) UI-35 → REVIEW: PR #65 (b229fd2) – Zlecenie › DVI: nieudane przypomnienie nie prowadzi już do zdublowanej obserwacji; kwota z przecinkiem; błędy mediów/odświeżenia widoczne; potwierdzenie decyzji klienta i ostrzeżenie przy edycji pozycji z decyzją. Następnik RV-27 (Codex).
- 2026-12-15 (Claude) UI-36 → REVIEW: PR #66 (96a2999) – Zlecenie › Stan pojazdu i Dane techniczne: wielokrotne kliknięcie „Zapisz” nie tworzy już duplikatów obserwacji ani parametrów; błędy zapisu i zmiany statusu widoczne; walidacja przebiegu kontroli; ostrzeżenie o zdublowanym temacie. Następnik RV-28 (Codex).
- 2026-12-15 (Claude) BUG-10 → REVIEW: PR #67 (53bb8fe) – Centrum zlecenia: zlecenia ze starszymi checklistami procedur nie utykają już na poradzie „Dokończ procedurę naprawy” (checklisty usunięte z UI) – porada prowadzi do czasu pracy i QC; „Przebieg zlecenia” bez niewykonalnego punktu. Następnik RV-29 (Codex).
- 2026-12-15 (Claude) UI-37 → REVIEW: PR #68 (4c20ea7) – Zlecenie › + Część: błąd wczytania listy dostawców lub magazynu pokazuje komunikat z przyczyną zamiast pustego formularza; lista, która się wczytała, pozostaje. Następnik RV-30 (Codex).
- 2026-12-15 (Claude) UI-38 → REVIEW: PR #69 (304cc7a) – Zlecenie › Dodaj pracę z katalogu: błąd wczytania stawek warsztatu pokazuje komunikat z „Spróbuj ponownie” i wstrzymuje dodanie pracy (zamiast cichego liczenia po cenach domyślnych); „Robocizna do dodania” pokazuje kwotę kalkulacji zamiast 0,00 zł; błędy zapisu bez znaku ✓. Następnik RV-31 (Codex).
- 2026-12-16 (Claude) UI-39 → REVIEW: PR #70 1a63f6b – Finanse / KPI pokazują błąd wczytania z ponowieniem zamiast wiecznego ładowania; cel domyślny przy błędzie celu. Następnik RV-32 (Codex).
- 2026-12-16 (Claude) QA-08 → DONE: integracja wszystkich otwartych PR #25-#70 bez nowych konfliktów; połączone drzewo przechodzi npm test, vite build, ui-layout-audit i ui-preview. Bez zmian kodu.
- 2026-12-16 (Claude) BUG-11 → REVIEW: PR #71 694b39d – Lista i archiwum: archiwizacja w PWA nie jest już zgłaszana jako błąd; błędy wczytania listy, archiwizacji i usuwania pokazują komunikat (z ponowieniem) zamiast Uncaught. Następnik RV-33 (Codex).
- 2026-12-16 (Claude) UI-40 → REVIEW: PR #72 04ced89 – Szablony prac: błąd wczytania z ponowieniem, brak duplikatów po podwójnym kliknięciu zapisu/kopii, błąd zapisu widoczny w oknie, ostrzeżenie o istniejącej kopii, powody blokady zapisu, liczby z przecinkiem, wyszukiwanie słowami. Następnik RV-34 (Codex).
- 2026-12-16 (Claude) UI-41 -> REVIEW: PR #73 – Wycena: wysyłka do akceptacji i zapis decyzji z obsługą odmów/błędów, błąd wczytania z ponowieniem. Następnik RV-35 (Codex).

2026-12-16: UI-42 PR #74 d0439cd (Claude): Zlecenie › Diagnoza – błąd zapisu widoczny zamiast Uncaught, blokada podwójnego zapisu, status niezapisanych zmian; przypadek w bazie wiedzy bez duplikatów, z komunikatem błędu i blokadą przy niezapisanych zmianach; timer diagnostyki bez Uncaught. npm test, vite build, ui-layout-audit, ui-preview (skrypt #30) zielone. Następnik RV-36 (Codex).

2026-12-16: UI-43 PR #75 f656bf1 (Claude): Zlecenie › Diagnoza › Copilot – przeniesienie hipotez i planu testów nie nadpisuje już tekstu mechanika (potwierdzenie i dopisanie pod nim, bez duplikatów), wynik poprzedniego zlecenia odrzucany, błąd bez prefiksu IPC. Następnik RV-37 (Codex).

- 2026-12-16T10:27:23.032Z (ChatGPT): odzyskano wygasłe własne rezerwacje RV-01 i RV-05 (commit rejestru 3cca69b8a4e614ba68e13a63eb2cddd7cc74e0d2). PR #28 HEAD 67ba9ed1c4a7429048119802bcbf51d250ac57d1 i #43 HEAD 8cafebe481bc9a34f44012e54bbfc7f3c824cc57 sprawdzone jako otwarte; brak odnowienia rezerwacji i zmian PR po upływie poprzednich sesji. Oba zadania BLOCKED bez rezerwacji, dostępne do atomowego przejęcia (Codex backup lub inny kwalifikujący się agent). RV-01: dokończyć niezależne testy przyjęcia i klawiatury; RV-05: zweryfikować poprawkę BUG-07 (100/150, 1100 px i <=760 px). Nie uruchamiano testów ani nie zmieniano kodu podczas odzyskiwania. Nie scalać.


2026-12-17 — ChatGPT: PR #43 commit 17887d69eb425e2debd80ec4cbe9857a5214721b adds regression for split payments 75.25 + 74.75 on total 100, checks balanceSummary, financeBadge and costs tile. Node/Electron execution not verified; independent runtime and screenshots still required. Existing RV-05 remains BLOCKED, backup Codex; no duplicate successor, no merge.


2026-12-18 ChatGPT: PR #43 commit f15f3e318a07a447a1b40a36cda96cd737a387ef adds regression for 0.01 vs 0.02 PLN overpayment across summary, badge and costs tile. git clone failed: Could not resolve host: github.com; Node/Electron tests not run. RV-05 BLOCKED, existing backup Codex for runtime verification, no duplicate successor; no merge.

- RV-01: 2026-12-18 ChatGPT: PR #28 commit 5650e77a693fecc6b71c45560bfcdd9780eb31a6 adds exact registration ranking regression with partial match first, hyphen normalization and limit=1. Node v22.16.0 available; git ls-remote failed Could not resolve host: github.com; full tests/UI pending. Existing RV-01 remains BLOCKED with Codex backup; no duplicate follow-up or merge.

- 2026-12-18 ChatGPT RV-22: PR #60 a2a6e192 fixes ISO calendar rollover; a53e5a537 adds regression for invalid February/April dates and valid leap year. Node/Electron execution not verified; existing RV-22 BLOCKED, Codex backup for independent runtime review, no duplicate successor or merge.

- 2026-12-18 ChatGPT RV-05: PR #43 ddb052d8f3e2fa15452f1f884605f04a824835f8 adds outstanding balance tolerance regression (99.99/99.98 PLN paid on 100 PLN), checking settled, summary, badge and costs tile. PR HEAD confirmed. Node v22.16.0; git ls-remote exit 128 Could not resolve host: github.com; full tests/UI not executed. Existing RV-05 BLOCKED, Codex backup for runtime verification; no duplicate successor or merge.

- 2026-12-18T23:09:12.752Z Codex · CLEAN-01 po QA-04 · REVIEW P1 · PR #76 ec30486590cb4f5f5bf8de4220babef6d7e3fd91 · Audyt 368 plików main. Usunięto trzy nieużywane pliki UI i instrukcję MVP, poprawiono style, testy, dokumentację i audyt cennika. Node 22: 262 CJS + 245 MJS, UI connections, Vite, PWA, 3161 wariantów i dwie próby negatywne OK. Chromium z syntetycznym Supabase: 23 ekrany przy 430 i 1100 px. CI https://github.com/endiszyd-rgb/Autologika-OS/actions/runs/50407671341 OK. Lokalna próba z #32 (pozostawiono usunięcie src/order-workspace.jsx) i #33: 513 testów oraz build/PWA OK. #21 też zmienia usunięty plik i koliduje w pwa-pages.yml. Xvfb nie otworzył gniazd, Electron headless exit 139 przed testem. Następca RV-CLEAN-01 dla Claude. Bez merge i wydania.
- RV-CLEAN-01 · po CLEAN-01 · Claude / Codex · TODO P1 · chore/cleanup-unused-ui · #76 · bez zależności blokujących · Sprawdź ec30486590cb4f5f5bf8de4220babef6d7e3fd91 w PR #76 na odizolowanym profilu Windows. Osobno zweryfikuj współpracę z #32 (zachować usunięcie order-workspace.jsx) i #33 (po usunięciu plików zbędna jest lista wyjątków). W STATE zapisz wersję Electron, wyniki test:layout i test:ui, prób skanowania dostawy, anulowania i pojedynczego zapisu oraz perf-probe na Hali. Sprawdź bieżący podgląd pojazdu, Workshop LIVE i tryb warsztatowy. Udokumentuj wynik integracji #32/#33 i wady jako osobne zadania. Bez merge i wdrożeń.

2026-12-19: RV-CLEAN-01 (Claude) DONE – niezależna weryfikacja PR #76 na Linux Electron/Xvfb: brak regresji, integracja z #32/#33 OK. BUG-12 PR #77 33c335b: ukryty wizualnie komunikat kopiowania VIN (src/vin-copy.css, test). Zarejestrowano RV-38, PERF-01 (Codex) i QA-09 (Claude).
2026-12-19: RV-CAT-AT-20261216 (Claude) REVIEW – PR #78 34d9e51: katalog automatu znajduje tarczki stalowe, płytki cierne i pasek CVT; zarejestrowano RV-39 (Codex).
2026-12-19: PERF-01 (Claude) REVIEW – PR #79 67f563f: bezczynny Pulpit (Hala) bez ciągłych animacji ozdobnych, CPU renderera 17%→2,2%, proces GPU 64%→1,6% (Xvfb); perf-probe mierzy GPU i spoczynek. Zarejestrowano RV-40 (Codex).
- 2026-12-19 Claude: UI-44 REVIEW – PR #80 (Wycena › część: błąd wczytania magazynu z ponowieniem, brak wyników, części nieprzypisane do auta). Zarejestrowano RV-41 (Codex).
- 2026-12-19 Claude UI-45 (PR #81, b3996bb): dyktowanie nie gubi Entera, komendy interpunkcji na początku fragmentu, „dwukropek”/„znak zapytania”, pisanie w trakcie dyktowania kończy sesję. Następca RV-42 (Codex).
- 2026-12-19 Claude UI-46 (PR #82, 9610b58): Ustawienia › Grafika i Hala – Spróbuj ponownie po błędzie wczytania, „Zapisano” znika po edycji. Następca RV-43 (Codex).
- 2026-12-19 Claude PERF-02: PR #83 – Pulpit (Hala) nie odrzuca wolnego wczytania przy cyklu co 15 s (bramka src/hala/hala-refresh.mjs), „Wydane dziś” po zmianie dnia; test tests/hala-refresh.test.mjs. Następca RV-44.

- 2026-12-19 ChatGPT RV-22: PR #60 a40452f4 rejects nonexistent local DST times; 73eee792 adds Warsaw spring-gap regression and draft validation. Node v22.16.0 available; git ls-remote exit 128 Could not resolve host: github.com; npm/Electron not executed. Existing RV-22 BLOCKED for Codex runtime verification; no duplicate successor or merge.
- 2026-12-19 Claude QA-10: PR #60 d88acc5 – termin odpowiedzi zapisany w luce zmiany czasu (np. 29.03 02:30) znów widoczny i przeterminowuje się (odczyt zapisanych rekordów parseContactTime(v,{strictLocal:false}); ścisła walidacja nowego wpisu z a40452f bez zmian). Commity ChatGPT na #28 5650e77 i #43 ddb052d zweryfikowane uruchomieniem testów.
- 2026-12-19 Claude QA-11: PR #84 – tests/unused-imports.test.mjs wykrywa importowane, a nieużywane komponenty w src. Ujawnia martwy edytor pozycji wyceny (QuoteItemEditor/QuotePartLookup, nierenderowany od c7a73b6) – PR #80 (UI-44) nie zmienia widocznego UI. Następca RV-45 (Codex).
- 2026-12-19 Claude BUG-13: PR #85 – Terminarz (PC i PWA): wizytę zapisaną z jawnym wyjątkiem kolizji (oraz wizytę, z którą koliduje) można anulować, zakończyć i opisać bez ponownego wyjątku; przesunięcie na zajęty termin nadal wymaga wyjątku; bez duplikatów wpisów audytu. Testy regresji PC/PWA. Recenzja RV-46 (Codex).
- 2026-12-19 Claude BUG-14: PR #86 – edycja części/materiału w zleceniu nie cofa już ilości (i nie zwraca części na magazyn) po kolejnym zapisie; materiały z zaakceptowanej wyceny nie pokazują ilości 0 w edytorze. Snapshot czasu tylko dla robocizny. 3 testy regresji czerwone na main. Następca RV-47 (Codex).
- 2026-12-19 Claude BUG-15: PR #87 – kartoteka pojazdów blokuje duplikat rejestracji zapisanej ze spacjami/myślnikami (WA12345 = WA 12345 = WA-12345) przy tworzeniu (także z przyjęcia) i zmianie numeru; historyczne warianty edytowalne bez zmiany numeru; komunikat wskazuje zapisany numer. Test regresji czerwony na main. Następca RV-48 (Codex).
- 2026-12-19 Claude BUG-16: PR #88 – dwie identyczne części zamawiane (np. 2× tarcza 1 szt.) po oznaczeniu ZAMONTOWANE są naliczane w zleceniu osobno (wcześniej jedna pozycja, 220 zł zamiast 440 zł); cofnięcie montażu jednej nie usuwa naliczenia drugiej. 2 testy regresji czerwone na main. Następca RV-49 (Codex).
- 2026-12-19 Claude QA-12: integracja otwartych PR #25-#88 na main 7ce7713 – nowy konflikt #27/#76 (workshop-ergonomics.css) i wada #32+#49+#84 (osierocony import) z przepisami merge; połączone drzewo zielone (npm test, build, layout; ui-preview po aktualizacji liczby katalogu z QA-09). Raport docs/qa/qa-12-integration.md.
- 2026-12-19 Claude BUG-17: PR #89 – Stan pojazdu nie oznacza już przypomnienia z terminem na dziś jako „termin przekroczony” (−20 pkt), a prognoza obsług przeterminowuje wczorajszy termin zaraz po lokalnej północy; dni kalendarzowe jak w Autologika Care, PC i PWA. Następcy RV-50, QA-13 (Codex).
- 2026-12-19 Claude BUG-18: PR #90 – import dokumentu dostawy (OCR, PC i PWA) nie obcina już kwot ≥1000 zł zapisanych z separatorem tysięcy („1 234,56”, „1.234,56”), które wcześniej trafiały na magazyn jako 234,56 bez ostrzeżenia; suma dokumentu i polishNumber rozumieją separatory.
- 2026-12-19 Claude QA-13: PR #91 – audyt układu (ui-layout-audit) nie zgłasza już błędu kwoty dla nagłówków i zajawek z kanałów RSS na Pulpicie (tekst obcy, nie formatowany przez aplikację); wynik audytu nie zależy od bieżących newsów, a kwoty aplikacji nadal są sprawdzane. Następca RV-52 (Codex).

- 2026-12-19 Claude BUG-19: PR #92 – usunięcie aktywnego zlecenia/pojazdu/klienta zwraca części wydane z magazynu na stan; podgląd z polami stock/payments. Następcy RV-53, UI-47.

- 2026-12-19 Claude QA-14: sprawdzono łączne scalenie wszystkich 68 otwartych PR (#25–#92) z main – bez nowych konfliktów, wszystkie testy, build i audyt układu przechodzą; jedyna znana blokada scenariuszy UI to QA-09. Raport docs/qa/qa-14-integration.md.

2026-12-19: BUG-20 PR #93 cc53de0 (Claude): archiwizacja zlecenia GOTOWE zatrzymuje aktywne liczniki czasu (electron/order-lifecycle.cjs) + 2 testy regresji. npm test 264+245, vite build, ui-layout-audit OK. Następca RV-54 (Codex).
2026-12-19: BUG-21 PR #94 bf0dc9c (Claude): nazwa pliku PDF w archiwum akceptacji zdalnych ma lokalną datę decyzji zamiast UTC (electron/approval-archive.cjs) + test regresji w TZ Europe/Warsaw i UTC. npm test 266+245, vite build, ui-layout-audit OK. Następca RV-55 (Codex).
2026-12-20: PR #77 (BUG-12) i #78 (RV-CAT-AT) zmergowane przez Andreasa; zadania DONE.
- 2026-12-20 (Claude) BUG-11 → DONE: PR #71 zmergowany przez Andreasa (18273e9).


2026-12-20T12:54:53.435Z — REL-INTEGRATION-20261220 Codex IN_PROGRESS: Main 19a55c7 contains all 69 selected PR heads (#25–94 excluding #80); #47 closed as integrated (targeted #31). PR #95 CI 50627119363: test/build, UI, layout 45/14 green, renderer errors []. PWA run 50627391614 deployed successfully. Windows run 50627392572 failed four timezone-fixture assertions before tag/build; PR #96 resolves native Windows CRT vs Node/ICU test setup and adds Windows PR matrix. Synthetic PWA archive probe confirmed timer remains active; successor BUG-22 (Claude).
BUG-22 · Claude/Codex · TODO P2 · predecessor REL-INTEGRATION-20261220, depends REL-INTEGRATION-20261220 DONE · paths src/platform/pwa-api.js, tests/pwa-order-archive.test.mjs · acceptance: atomowa archiwizacja i zatrzymanie timerów PWA, regresja + brak częściowych zapisów, osobny PR.


2026-12-20T13:00:44.559Z — Codex REL-INTEGRATION-20261220 DONE
Published v1.1.25 at main cab9eac45951c3f13c8674a39153382bc4ee1988; all 69 selected PR heads verified ancestors. #47 closed as integrated (target #31); obsolete #21 closed; #3 and #80 remain open. PR #95 CI 50627119363 and #96 CI 50627793106 green, including Windows+Ubuntu test/build, UI renderer errors [], layout 45 views/14 dialogs. Final Windows release 50628067035 SUCCESS; PWA 50628064151 SUCCESS. Stable release assets uploaded: EXE 127865088 bytes, blockmap 133241, latest.yml 1328. Final tests: 300 CJS+537 MJS passed; one optional Playwright DOM test skipped. Catalog 3161/PWA/build audits passed. Initial Windows run failed timezone fixture (not app code), fixed #96 and confirmed on Windows. Local main clean. Physical iPhone and installed-user-PC upgrade not tested. Successor BUG-22 Claude: confirmed PWA archive leaves timer active; reuse QA-PC-1.1.23 for installed 1.1.25 upgrade verification.


2026-12-20T13:27:29.061Z — UI-RESTORE-ORDER-TABS-20261220 · Codex/Claude · DONE · claim released
PR #97 merged, main 71c78fa580098580a49366fe608a4c6f58b09fdf, v1.1.26 published PC/PWA. Restored five primary categories and contextual tabs from 1.1.24, preserving 1.1.25 business fixes and responsive label wrapping. CI 50630653481: Windows/Ubuntu tests+build, UI scenarios including all 15 tabs at 430px, Home/End, category bounds passed; renderer errors []; layout audit 45 views/14 dialogs passed. Local 300 CJS+537 MJS passed, 1 optional Playwright skipped; Vite and PWA checks passed. Windows release 50630927524 SUCCESS; PWA deploy 50630925132 SUCCESS. Stable EXE 127864822 bytes, blockmap 133214 and latest.yml 651 uploaded. Physical iPhone not tested. Successor RV-RESTORE-ORDER-TABS-20261220 (Claude).
RV-RESTORE-ORDER-TABS-20261220 · Claude/Codex · TODO P2 · predecessor/dependency UI-RESTORE-ORDER-TABS-20261220 DONE · main / PR #97 · docs/qa/order-category-bar-1.1.26.md · independent navigation review at 390/430/1100px, direct jumps and keyboard; Safari physical test only if available, record actual evidence.

2026-12-22T15:12:51.365Z — CLM-01 (Claude): moduł szkód OC/AC, PR #98, REVIEW.

2026-12-22T16:17:21.591Z — CLM-03 (Claude): bogatszy wygląd szkód, PR #98, REVIEW.

2026-12-22T16:52:53.651Z — BUG-CLM-SIGNED-PHOTO (ChatGPT): blokada usunięcia zdjęcia podpisanego raportu, PC/PWA testy regresji; PR #98 9e95ff0, REVIEW; bez wydania.

2026-12-22T18:51:09.120Z — CLM-04 (Claude): auto 3D i słupki w szkodach, PR #98, REVIEW.

2026-12-22T18:56:46.413Z — UI-VEHICLE-HISTORY-20261222 · ChatGPT · REVIEW · PR #99 (draft) f70cd85 · compact grouped vehicle history and A4 PDF for PC/PWA. PR #99 (draft), f70cd85a087c682e8eb9039df79277100f318da4. GitHub CI 51141740328 complete SUCCESS: Ubuntu and Windows tests/build, Electron UI scenarios (42 works, long text, 8/page, fold/unfold, overflow at 1500/1100/430px), Electron layout audit. Vehicle photos quality checks 51141740561 SUCCESS. Three local model/report tests passed, including full 42 entries regardless of UI pagination and HTML escaping/privacy. No physical phone test or actual PDF print on installed desktop/PWA; no merge/release. Successor: RV-VEHICLE-HISTORY-20261222 (Codex).

2026-12-22T19:10:49.136Z — BUG-CLM-SIGNED-CLOUD (Claude): ochrona podpisanych zdjęć w chmurze, PR #98, REVIEW.

2026-12-22T19:45:17.280Z — RV-CLM-01 · ChatGPT/Codex · BLOCKED · claim released
Niezależna recenzja PR #98, d58ae7a: CI 51144824560 (Windows/Ubuntu tests+build, Electron UI+layout) i 51144824551 zielone. Lokalnie 314 CJS pass / 1 optional skip + 561 MJS pass (Node 24 wymaga uruchomienia MJS bez usuniętej flagi experimental-default-type); 62/62 targeted, Vite build i audit 523 przycisków/235 API/273 IPC/24 ekranów OK. PGlite: dokładna migracja dwa razy, obce konto bez dostępu, prywatny bucket i istniejące sekwencyjne testy podpisu przechodzą. Nowe niezależne repro: R-SIGNATURE, R-PHOTO-OFFLINE, R-FINANCE-CONCURRENT, R-VAT-INVOICE-ONLY — cztery potwierdzone defekty, blokada produkcji. Skrypty .ai/reviews/RV-CLM-01. Brak izolowanego aktywnego projektu/gałęzi Supabase (jedna aktywna baza produkcyjna i inny nieaktywny projekt; nie zmieniono żadnego), brak prawdziwego testu Storage API. Xorg dummy nie może otworzyć gniazd, brak fizycznych urządzeń; test:claims i claims-pwa-smoke iOS/Android wyłącznie wcześniejsze dowody Claude, nie niezależne wykonanie; CI UI/layout zweryfikowane. OS2-01 ref feature/workshop-operations-2 zwraca 404, kolizja schematu 19 z lokalną gałęzią pozostaje niezweryfikowana. Użytkownik zezwolił na merge/migrację/wydanie wyłącznie po pozytywnej recenzji; warunek niespełniony. Brak merge, release i zmian produkcji.
Następcy: BUG-CLM-SIGNATURE-APPEND, BUG-CLM-PHOTO-HASH, BUG-CLM-FINANCE-RACE, BUG-CLM-VAT-INVOICE-PROFIT

Następny krok: Po naprawieniu wszystkich 4 BUG ponownie zarezerwować RV-CLM-01 i wykonać pełną recenzję, w tym odizolowany Supabase i kolizję OS2-01. Nie scalać ani nie wdrażać przed pozytywną recenzją.

2026-12-22T19:58:44.781Z — PR #98 · Four claims blocker fixes · REVIEW · final head eb5b94d9e52c24fbed92b666b2b620ab986cf0f0
BUG-CLM-SIGNATURE-APPEND · ChatGPT/Claude · REVIEW · PR #98 · 219edaee2e572fa16f8d659a1c104a9814568fc9
Code pushed to PR #98; 47/47 targeted tests pass (SQL migration 2x, existing signature append-only/status/type, concurrent two roles on PC/PWA and idempotent retry, PC remote conflict preserves local signed document); conflict held visibly for resolution instead of overwriting. GitHub CI started/pending. Actual isolated Supabase and physical phones not yet tested. Successor existing RV-CLM-01.

BUG-CLM-FINANCE-RACE · ChatGPT/Codex · REVIEW · PR #98 · 3f96396e9f37b84476229866426727c229a2611f
PR #98: stable deterministic mirror cloud_id from claim payment cloud_id; serial local linking/addition. Original R-FINANCE-CONCURRENT independently rerun: one order payment 700, one claim payment 700 after two POST instead of 1400; added regression PC/PWA. 67/67 targeted pass. CI pending. Real test Supabase, simultaneous differing-order conflict and device tests remaining; no merge/release. Successor RV-CLM-01.

BUG-CLM-PHOTO-HASH · ChatGPT/Claude · REVIEW · PR #98 · 93777a5ce34e58ff9cf494dac84a60550fdb7eec
PR #98: validation on signed snapshot matches current photo metadata/hash and existence of private object; deny object overwrite also before signing; snapshot captures only photos actually printed. PC/PWA PDF verify bytes against snapshot and refuse missing/changed pictures. SQL regressions missing object, changed hash, prior deletion/restore and object replacement, plus service regression. 68/68 targeted green. Actual test Supabase Storage API, concurrent transactions/browser PDF still require independent review. Successor RV-CLM-01.

BUG-CLM-VAT-INVOICE-PROFIT · ChatGPT/Codex · REVIEW · PR #98 · eb5b94d9e52c24fbed92b666b2b620ab986cf0f0
PR #98: use net sum of invoices covering total order, exact estimate if matching gross, explicit exempt mode if no conflicting VAT, leave net/profit unknown for incomplete active VAT instead of guessing. Display net revenue and condition. R-VAT-INVOICE-ONLY now profit=200 / margin=20 (was 430/35). Regression tests active/exempt, all injured VAT statuses, partial and mixed invoices. 70 targeted pass; full suite/CI pending. Successor RV-CLM-01.
Final head eb5b94d local full regression: 318 CJS pass + 565 MJS pass = 883, 1 optional skip, 0 failures; exact 70/70 targeted; audit 523 buttons / 235 API / 273 IPC / 24 screens and Vite/PWA build pass. GitHub CI runs 51155448599 and 51155448589 queued at last check. Production untouched. All four bug implementations REVIEW; not independent sign-off. Test Supabase branch authorization/cost pending; missing physical device checks and OS2 local branch (404).

RV-CLM-01 · Codex/ChatGPT · BLOCKED pending isolated Supabase and independent review · All four fix tasks now REVIEW at eb5b94d; independent review on exact final head, full CI, isolated real Supabase (permission/cost pending), actual mobile smoke and check OS2 schema. No merge/release before positive review.

2026-12-22T20:11:13.826Z — Claude: scalanie offline i wysyłka zdjęć szkód, PR #98, REVIEW.

2026-12-22T22:13:17.489Z — QA-CLM-SUPABASE-LOCAL · ChatGPT/Codex · REVIEW · claim released. 370573ad07cf8a541bc6ce28537a63ae00c3b04e — GitHub Actions 51183071054 SUCCESS, job 158082336649; Supabase CLI 2.79.0 fresh real local Docker stack, baseline and exact migration 2x SUCCESS, Auth/PostgREST/Storage SUCCESS, 2 synthetic users. Logs: 2026-12-22T22:12:24.4551458Z PASS: new private files uploaded with authenticated insert-only | 2026-12-22T22:12:24.4985670Z PASS: private bucket and immutable file bytes | 2026-12-22T22:12:24.5794693Z PASS: signed evidence survives both delivery orders | 2026-12-22T22:12:24.6412147Z PASS: signed snapshot validation, and unrelated order file upsert unchanged. Stop isolated stack SUCCESS. 74/74 local targeted regressions. Hosted branch cost 0.01344 USD/h; user chose free only. No hosted resources created, no production mutations. Standard CI on a9f8d67 green, on 370573a Ubuntu/Windows green and UI/layout still running at last check. This validates local actual API, not managed production configuration. Physical devices, OS2 schema and same-role conflict UX remain outside this QA; RV-CLM-01 requires independent sign-off.
Następca RV-CLM-01.
