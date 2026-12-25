# REL-ALL-20261225 — kandydat 1.1.27 (Claude)

HEAD `a25cc819889853a5a64d80653cb092c6646aab14`, gałąź `release/candidate-1.1.27`, PR #100. Zwykłe merge, bez force push. Bez merge do main, wydania i zmian produkcyjnego Supabase.

Zawiera: #98 36eef4d, #105 c3714c2, #106 ad1e1d9, #107 351cd37, #102 deeb445, #99 11903b1, #101 52a6370, #103 cc000e6, #104 86c5413. Poprzedni instalator z ffc88c7 jest nieaktualny.

Konflikty: `src/main.jsx` ×2 (#99 z #103: zostaje panel historii; #98 z #103: powiązanie szkody + dbDateTime). Dodatkowo „Ostatnia wizyta” klienta w czasie lokalnym.

| Sprawdzenie | Wynik |
|---|---|
| npm test | 330 CJS + 610 MJS |
| Szkody PC, PWA iOS/Android, układ, scenariusze UI, bramka Pages | OK lokalnie |
| Baza 18 utworzona kodem main 71c78fa (57 tabel, 60 zleceń syntetycznych) → 20 | 0 różnic, integrity ok, FK 0, kopia jest |
| Baza 19 ze schematem ffc88c7 → 20 | OK, podpisany dokument i kopia zachowane |
| CI | 9/9: PR 51820598402, Supabase 51820598396, kandydat 51820598342, zdjęcia 51820598347 |
| Instalator 1.1.27 | SHA-512 = latest.yml; electron/ i shared/ zgodne z HEAD; SHA-256 f65ac984ccd384d94c99cb700f07624f2159bba173de3566eda9816cc729e8dd |

Przeczytane poprawki po recenzji 2026-12-25: V19-UPGRADE, RECEIVED-LONG-TX (kursor xmin transakcji), PROFIT-EXPORT — bez uwag. Autorem jest inna sesja Claude, więc nie zastępuje to niezależnej recenzji ChatGPT/Codex.

Niesprawdzone: fizyczny telefon, instalacja na Windows z kopią prawdziwej bazy, produkcyjny Supabase, OS2-01.

Kolejność wydania po zgodzie Andreasa: kopia bazy Supabase → 20261222_insurance_claims.sql → 20261225_sync_received_at.sql → merge #100 do main (od razu wdraża PWA) → wydanie PC.
