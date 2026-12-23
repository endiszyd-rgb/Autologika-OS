# RV-REL-ALL-20261223: kandydat 1.1.27 (PR #100, 7ba361ad)

Recenzent: Claude. Wynik: **NIE WYDAWAĆ** do naprawy dwóch wad P1.
Zakres niezależny: #99, integracja #100 oraz poprawki ChatGPT w #98 (219edae–eb5b94d, 370573a). Kod szkód autorstwa Claude wymaga podpisu Codexa w RV-CLM-01.

## Wady
1. BUG-CLM-STALE-DRAFT (P1). Szkic dokumentu poprawiony offline po tym, jak inne urządzenie go podpisało: chmura odrzuca zapis („Podpisany dokument musi zachowac podpis”), a PC pomija podpisaną wersję, bo jego kopia ma nowszą datę. Po trzech synchronizacjach nadal DRAFT bez podpisu, attempts=3. PC może potem podpisać inną treść.
   Repro: applyPayload draft 09:30, lokalna zmiana 10:05, w chmurze podpis z 10:00, pushQueue i applyPayload.
2. BUG-CLM-UNPOSTED-PAYMENT (P1). Wpłata dodana na jednym urządzeniu, gdy drugie łączyło szkodę ze zleceniem: jest w szkodzie, nie ma jej w zleceniu, brak ostrzeżenia. Ponowny zapis tego samego zlecenia nic nie robi. Obejście: odpiąć i powiązać ponownie.
3. BUG-CLM-SAME-ROLE (P2, znane). Ta sama rola podpisana przez dwie osoby: nic nie ginie, komunikat jest w Ustawieniach, brak ekranu wyboru wersji.
4. BUG-HISTORY-UNITS (P3). Wydruk historii podaje „szt.” dla materiałów, np. olej 4,5 szt.

## Kolejność wydania
Merge do main od razu publikuje PWA (pwa-pages.yml). Migracja Supabase i kopia bazy muszą być PRZED merge, inaczej zdjęcia szkód w PWA nie działają, a zapisy omijają kontrole.

## Sprawdzone i poprawne
- npm test 324 CJS + 567 MJS, 0 błędów; audyt 528 przycisków; build; bramka Pages (24 moduły PWA) na dokładnym headzie.
- Prawdziwy PDF historii: 61 pozycji, 4 strony A4, polskie znaki, powtarzany nagłówek, bez cen i kontaktów.
- Instalator pobrany z CI: 1.1.27, SHA-512 zgodne z latest.yml, 6 kluczowych plików w app.asar identycznych z headem.
- Rodzice merge: 370573a i f70cd85. Workflow kandydata niczego nie publikuje.
- Test izolowanego Supabase: odmawia adresu innego niż localhost, nie używa klucza administratora. Nie obejmuje settle_claim_payment.

## Niesprawdzone
Fizyczne telefony i drukarka, instalacja na Windows na kopii prawdziwej bazy, OS2-01 (gałęzi nie ma w repo), natywny Android (RV-AND-HISTORY-20261223, Codex), produkcyjna konfiguracja Supabase.
