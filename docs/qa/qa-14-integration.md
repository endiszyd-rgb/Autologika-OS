# QA-14 – integracja otwartych PR #25–#92 na main 7ce7713 (2026-12-19, Claude)

Weryfikacja bez zmian kodu aplikacji. Lokalna, niepushowana gałąź `qa/integration-all-prs` (HEAD e7f57b6, drzewo cc5eaf0). Środowisko: Linux, Node v22.23.5, Electron z node_modules + Xvfb 1920x1080, ELECTRON_DISABLE_SANDBOX=1 (NIE Windows, NIE Supabase).

## Co się zmieniło od QA-12
- main bez zmian: 7ce7713.
- HEAD wszystkich PR #25–#88 identyczne jak w QA-12 (porównanie SHA z docs/qa/qa-12-integration.md – 0 różnic).
- Nowe PR: #89 fdc969d (BUG-17), #90 e393936 (BUG-18), #91 b6d49c5 (QA-13), #92 c85b547 (BUG-19).
- Razem 68 PR (#25–#92, bez #3 i #21 – inna baza / zastąpiony).

## Macierz konfliktów (git merge-tree, pełna historia)
- #89, #90, #91, #92 osobno vs main: 0 konfliktów.
- #89–#92 parami z każdym z pozostałych 67 PR: 0 konfliktów.
- Pozostałe pary bez zmian względem QA-12: 3 znane konflikty (#32×#49, #32×#76, #27×#76) – przepisy poniżej nadal działają.

## Kolejność merge użyta w teście (przepis QA-12 + nowe PR)
#29 → #30 → #33 → #25…#48 → #49 (`-X theirs`, potem `git checkout refs/pr/49 -- src/delivery-document-import.jsx`) → #50…#75 → #76 (`git rm src/order-workspace.jsx`; `src/workshop-ergonomics.css`: linia `html.workshopOutdoor …` z #76 + linia `@media(max-width:600px){.orderTabDock>…}` z #27) → #77…#92 (bez konfliktów).

## Wyniki na połączonym drzewie
- `npm test`: exit 0 – 294/294 CJS + 543/543 MJS, audyt połączeń UI OK (523 przyciski, 235 metod API, 272 kanały IPC, 23 ekrany). (QA-12: 278 + 536.)
- `npx vite build`: OK.
- `ui-layout-audit.cjs`: LAYOUT AUDIT OK · 45 widoków · 14 okienek (z siecią).
- `ui-preview.cjs` (skrypt z #30 na połączonym drzewie): pada tylko na znanej asercji `.ptStats includes('3065')` (l.995) – QA-09. Po lokalnej, niepushowanej zmianie 3065→3161: przebieg do końca, exit 0, RENDERER_ERRORS [].

## Wnioski
- Brak nowych konfliktów i wad integracyjnych. #89–#92 można scalać w dowolnej kolejności po #77…#88.
- Jedyna znana blokada pełnego zielonego ui-preview pozostaje QA-09 (asercja 3065→3161 w scripts/ui-preview.cjs, plik pod wygasłą, nierozwiązaną rezerwacją OS2-01).

## Czego nie sprawdzono
Windows, instalator/aktualizacja, PWA na urządzeniu, Supabase, CI GitHub (pr-checks.yml z #29 nie jest na main, więc PR nie mają check-runs).
