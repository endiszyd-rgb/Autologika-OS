# RV-REL-ALL-20261225 — recenzja kandydata a25cc81

Recenzent: Codex. Data: 2026-12-25. Oceniono dokładny HEAD `a25cc819889853a5a64d80653cb092c6646aab14` i przygotowano osobną poprawkę ochrony SQLite.

| Wcześniejsza blokada | Wynik ponownej oceny |
|---|---|
| BUG-CLM-V19-UPGRADE | Kandydat ma schemat 20 i `migrateSchemaV20`, który uzupełnia tabele/kolumny dla starszej 19. Istniejące testy zachowują dane, podpisy, zmienione nazwy ubezpieczycieli i kolejkę. Nowy test pełnego startu sprawdza także migrację 18 i 19. |
| BUG-SYNC-RECEIVED-LONG-TX | Kandydat zastępuje granicę czasu numerem transakcji i kursorem najstarszej aktywnej transakcji. Testy PGlite sprawdzają SQL i powtórzenie migracji, model testowy bada COMMIT po kilku cyklach oraz stronicowanie. Brak produkcyjnej migracji oznacza powrót do starej ścieżki; przed wydaniem należy wdrożyć i zweryfikować nowy kursor. |
| BUG-CLM-PROFIT-EXPORT | `overview` otrzymuje pozycje zlecenia; niepełne koszty wyłączają zysk z agregacji, a CSV zawiera ostrzeżenie. Regresje w `claims-service.test.cjs` przechodzą. |
| Konflikty `src/main.jsx` | Zachowano grupowany pasek kategorii z 1.1.26 oraz wywołania `deletionImpactLines` w usuwaniu zlecenia/pojazdu/klienta. Brak markerów konfliktów. Pełne testy kontraktów i kompilacja przechodzą. Nie wykonano niezależnego testu fizycznego telefonu. |

## Nowa blokada P1

Wspólny kandydat nadal ma niebezpieczną kopię przed migracją i zatwierdza etapy migracji oddzielnie. Odtworzone przypadki, poprawka oraz plan odzyskiwania opisane są w [database-update-safety.md](database-update-safety.md).

**Werdykt dla niezmienionego a25cc81: wymaga zmian przed aktualizacją produkcyjną.** Poprawka `fix/database-update-safety` nie stanowi części tego HEAD, dopóki nie zostanie scalona do kandydata. Po jej włączeniu trzeba sprawdzić nowy wspólny HEAD. Stan kopii produkcyjnego Supabase/Storage i pozostałe bramki wydania nie zostały automatycznie zatwierdzone.

Praca nie zmieniła `main`, stabilnego wydania, danych użytkownika ani produkcyjnego Supabase. Stwierdzone wyniki dotyczą kodu i syntetycznych baz, a nie stanu bazy warsztatu.
