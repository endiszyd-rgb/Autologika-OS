# REL-ALL-20261227 — kandydat 1.1.27 (Claude)

HEAD `292d027d35afeebd4aeb31dc589b0c1ea769e921` = a25cc81 + PR #108 (57bfee5) + BUG-UPDATER-GUARD. Bez merge do main, wydania i produkcji.

- npm test 348 CJS + 610 MJS; CI 9/9 (52035690475, 52035690537, 52035690445, 52035690452).
- Instalator: SHA-512 = latest.yml, electron/ i shared/ zgodne z HEAD, SHA-256 27543761ddba81417f50113861f099d7056da0bd076ad63969d666adca102905. Instalatory z a25cc81 i ffc88c7 nieaktualne.
- Recenzja #108 z odtworzeniem kopii: docs/qa/database-update-safety-independent.md w gałęzi kandydata.
- Do sprawdzenia przez Codex: tylko delta a25cc81..292d027 (electron/updater.cjs i test są kodem Claude).
- Przed wydaniem: kopia bazy Supabase i plików Storage, dwie migracje SQL, zgoda Andreasa.
