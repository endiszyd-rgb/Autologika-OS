# Niezależna recenzja PR #108 — 2026-12-27 (Claude)

HEAD `57bfee5633fd17734d397ee137dd053b24bf8915`. Wynik: **pozytywny**, z jednym osobnym defektem P2. Wyłącznie dane syntetyczne.

| Próba (prawdziwy Electron + better-sqlite3) | Wynik |
|---|---|
| Baza 18 utworzona kodem 1.1.26 (`main` 71c78fa) → 20 | dane zgodne; przybyły tylko wpisy kolejki z nowych tabel |
| Kopia 18 w pustym katalogu, otwarta programem 1.1.26 | 663 wiersze, 58 tabel, 0 różnic |
| Ta sama kopia otwarta kandydatem i zapis klienta | migracja i zapis działają, kolejka rośnie |
| Kopia przed aktualizacją (schemat 20): szkoda i cesja z 2 podpisami | 719 wierszy, 69 tabel, 0 różnic; zapis po odtworzeniu działa |
| SHA-256 z manifestu | zgodna z plikiem |
| Baza z kopią 287 MB | migracja 1,1 s, zwykły start 0,4 s |
| 1.1.26 na bazie 20 | odmowa otwarcia |

## BUG-UPDATER-GUARD (P2, naprawiony w kandydacie)

`electron-updater` 6.8.9 zgłasza nieudany start instalatora przez zdarzenie `error` (`dispatchError`), nie wyjątkiem. Blokada `installing` zostawała do restartu: „sprawdź ponownie” nic nie robiło, a instalacja odmawiała. Danych to nie dotyczyło.

## Ograniczenia

- Kopia `.db` nie zawiera plików załączników i zdjęć ani danych w chmurze.
- Po ręcznym odtworzeniu starej kopii kursor w `cloud-sync.json` pozostaje nowszy od bazy. Zmiany z chmury mogą wrócić dopiero przy pełnym pobraniu (do 24 h, gdy kolejka jest pusta).
- Osierocone powiązanie blokuje start. Klucze obce są stale włączone, więc normalna praca go nie tworzy; nie znalazłem w kodzie ścieżki, która je tworzy.
- Nie badano odcięcia zasilania, prawdziwej bazy ani instalacji na Windows.
