# QA-12 – integracja otwartych PR #25–#88 na main 7ce7713 (2026-12-19, Claude)

Weryfikacja bez zmian kodu aplikacji. Lokalna, niepushowana gałąź `qa/integration-all-prs`. Środowisko: Linux, Node v22.23.5, Electron z node_modules + Xvfb 1920x1080 (NIE Windows, NIE Supabase).

## Zakres
64 otwarte PR #25–#88 (bez #3 i #21 – inna baza / zastąpiony). HEAD PR w chwili testu:
#25 868ef69, #26 ea8372e, #27 f4724d0, #28 5650e77, #29 f92e0fe, #30 def82ce, #31 ca190b0, #32 2395ddc, #33 d6c52e2, #34 43407de, #35 b1f5196, #36 1e4701f, #37 03d0681, #38 14e0ee6, #39 cdde535, #40 56da5f8, #41 8a21ac3, #42 32d31b1, #43 ddb052d, #44 12e03dd, #45 815ccd6, #46 3150841, #47 9c53c4e, #48 a1102a3, #49 f8f64a6, #50 ab450af, #51 9d89dc5, #52 a9fe575, #53 89f83e8, #54 9dff981, #55 cceda5d, #56 55ba45b, #57 ef86e51, #58 da34a51, #59 c3037cd, #60 d88acc5, #61 128ab70, #62 dd5f06a, #63 43ace69, #64 648ab4e, #65 b229fd2, #66 96a2999, #67 53bb8fe, #68 4c20ea7, #69 304cc7a, #70 1a63f6b, #71 694b39d, #72 04ced89, #73 02a676b, #74 d0439cd, #75 f656bf1, #76 ec30486, #77 33c335b, #78 34d9e51, #79 67f563f, #80 2fb4b57, #81 b3996bb, #82 9610b58, #83 6a7e34a, #84 97cba57, #85 6a1f7d8, #86 cbdbf2f, #87 c1e1dcd, #88 0c3d281.

## Macierz konfliktów (git merge-tree, 2016 par + każdy PR vs main)
- Każdy PR osobno vs main 7ce7713: 0 konfliktów.
- Pary: 3 konflikty tekstowe:
  1. #32 × #49 `src/delivery-document-import.jsx` – znany (BUG-06). Rozwiązanie: wziąć wersję z #49 (`git merge -X theirs` przy #49).
  2. #32 × #76 `src/order-workspace.jsx` – znany modify/delete (RV-CLEAN-01). Rozwiązanie: usunąć plik (`git rm`).
  3. **#27 × #76 `src/workshop-ergonomics.css` – NOWY**, sąsiednie linie 13/14: #76 usuwa `.studioPanel` z linii `html.workshopOutdoor …`, #27 zastępuje następną linię `@media(max-width:1100px){.orderTabPrimary…}` regułą `@media(max-width:600px){.orderTabDock>.orderTabSecondary…}`. Rozwiązanie: linia 13 z #76 + linia 14 z #27 (zmiany niezależne).

## Wada integracyjna (tylko na połączonym drzewie)
`npm test` pada 1 testem: `tests/unused-imports.test.mjs` (z #84, QA-11) – `src/delivery-document-import.jsx: countPl, pluralPl` zaimportowane i nieużywane.
Przyczyna: #32 dodaje import `{countPl,moneyExact,formatPercent,pluralPl}` i dwie linie z `countPl/pluralPl`; #49 przepisuje te same linie na `countWithForms/doneSummary`. Po rozwiązaniu konfliktu na korzyść #49 import z #32 (poza konfliktem) zostaje osierocony.
Rozwiązanie przy merge #49 po #32: cały plik `src/delivery-document-import.jsx` = wersja z #49 (`git checkout refs/pr/49 -- src/delivery-document-import.jsx`), tj. import `{moneyExact,formatPercent}`. Po tym połączone drzewo jest identyczne z #49 dla tego pliku.

## Kolejność merge użyta w teście
#29 → #30 → #33 → #25…#48 → #49 (-X theirs + przepis powyżej) → #50…#75 → #76 (git rm order-workspace.jsx; workshop-ergonomics jak wyżej) → #77…#88.

## Wyniki na połączonym drzewie (po przepisach)
- `npm test`: 278/278 CJS + 536/536 MJS, audyt połączeń UI OK (523 przyciski, 235 metod API, 272 kanały IPC, 23 ekrany). Przed poprawką importu: 535/536 (powyższa wada).
- `npx vite build`: OK.
- `ui-layout-audit.cjs` (Electron/Xvfb): LAYOUT AUDIT OK · 45 widoków · 14 okienek.
- `ui-preview.cjs` (skrypt z #30): pada na `.ptStats includes('3065')` (linia 995 na połączonym drzewie) – znana nieaktualna asercja QA-09 (katalog 1.1.24 ma 3161 wariantów). Po lokalnej, niepushowanej zmianie 3065→3161: **przebieg do końca, exit 0, RENDERER_ERRORS []** (m.in. ZEBRA_SCAN_INTAKE, AZTEC_VEHICLE_AUTOFILL, WORKSHOP_LIVE_RADAR, ORDER_READ_ONLY_GUARD, AUTOLOGIKA_CARE, ATTENTION_CENTER, NAVIGATION_AUDIT, EMPTY_ORDER_NEXT_STEP). Błędy `intake:create` w logu = oczekiwane ścieżki negatywne testu.

## Czego nie sprawdzono
Windows, instalator/aktualizacja, PWA na urządzeniu, Supabase, CI GitHub (pr-checks.yml z #29 nie jest na main, więc PR nie mają check-runs).
