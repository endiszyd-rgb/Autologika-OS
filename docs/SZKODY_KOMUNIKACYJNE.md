# Szkody komunikacyjne OC/AC

Moduł prowadzi szkodę od przyjęcia do wypłaty na PC i w PWA. Wejście: Obsługa › Szkody komunikacyjne, przycisk w Centrum zlecenia albo „Do uwagi”.

## Uruchomienie

1. Migracja lokalna 18 → 20 wykonuje się przy starcie, po automatycznej kopii bazy. Dodaje tylko nowe tabele. Starsza wersja programu nie otworzy bazy ze schematem 20.
2. W Supabase uruchom `supabase/migrations/20261222_insurance_claims.sql` (ta sama treść jest na końcu `cloud_schema_supabase.sql`, który kopiują Ustawienia). Bez niej dane szkód się synchronizują, ale zdjęcia i pliki czekają na PC, a PWA nie może ich dodać.
3. W „Stawki i wzory” ustaw status VAT, stawki RBG i dane warsztatu.
4. Wzory prawne przekaż prawnikowi. Do oznaczenia ich jako zweryfikowane każdy wydruk ma adnotację „PROJEKT”.

## Budowa

| Warstwa | Plik |
| --- | --- |
| Reguły, terminy, kwoty, VAT | `shared/claims/model.cjs` |
| Operacje i walidacja, wspólne dla PC i PWA | `shared/claims/service.cjs` |
| Treść dla programu pocztowego | `shared/claims/mail.cjs` |
| Układy wydruków Audatex i Eurotax | `shared/claims/estimate-layouts.cjs` |
| Odsetki za opóźnienie i tabela stawek | `shared/claims/interest.cjs` |
| Ustalenia asystenta i kontrola tekstu z AI | `shared/claims/assistant.cjs` |
| Odczyt pól i pozycji z tekstu | `shared/claims/extract.cjs` |
| Wzory, wydruk, migawka podpisu | `shared/claims/documents.cjs` |
| PC: SQLite, pliki, OCR, PDF, Ollama | `electron/claims.cjs`, `claims-schema.cjs`, `claims-sync.cjs` |
| PWA: Supabase i zasobnik `claim-files` | `src/platform/pwa-claims.mjs` |
| Ekrany | `src/claims/` |

Nową operację dodaj w `service.cjs` i na liście `CLAIM_METHODS` w `electron/preload.cjs`. Zgodność PC, PWA i ekranów sprawdza `tests/claims-pwa.test.mjs`.

## Zasady obliczeń

- **Kwota dochodzona**: suma faktur na ubezpieczyciela, a bez faktur najnowszy kosztorys warsztatu.
- **VAT**: ubezpieczyciel pokrywa VAT, którego poszkodowany nie odlicza (0, 50 lub 100%). Kosztorysy porównujemy w kwotach należnych, więc ceny końcowe warsztatu bez VAT nie są zestawiane z kwotami netto ubezpieczyciela.
- **Zysk**: przychód bez VAT minus części, usługi i koszt finansowania. Własna robocizna nie jest odjęta.
- **Termin OC**: 30 dni od zgłoszenia; przy dłuższym wyjaśnianiu 14 dni od wyjaśnienia, najwyżej 90 (art. 14 ustawy o ubezpieczeniach obowiązkowych). Wyjątek: postępowanie karne lub cywilne.
- **Termin AC**: 30 dni albo krócej według OWU; 14 dni od wyjaśnienia, bez limitu 90 dni (art. 817 k.c.).
- **Odsetki za opóźnienie**: stawka ustawowa (art. 481 § 2 k.c.) od kwoty dochodzonej pomniejszonej o wypłaty, od dnia po terminie do dziś, z dniem zapłaty włącznie, rok = 365 dni. Wpłaty zmniejszają kwotę główną, a nie odsetki. Stawki są w `shared/claims/interest.cjs`; nowszą dopisuje się w „Stawki i wzory”.
- **Wpłaty** na konto warsztatu zapisują się raz, razem z płatnością w zleceniu. Wypłata poszkodowanemu nie trafia do finansów warsztatu.
- **Czasy pracy** z katalogu są oznaczone jako szacunek AutoLogiki. Ceny części i normy producentów nie są generowane. Źródło ceny lub czasu zapisuje pole `source_note`.

## Bezpieczeństwo

- Prywatny zasobnik z limitem 25 MB i listą typów plików, dostęp tylko do folderu własnego konta.
- `claim_audit_log`: dziennik zmian tylko do odczytu, zapisuje nazwy pól bez wartości.
- Podpis zamraża treść i dane wydruku skrótem SHA-256. Zmianę blokuje usługa, a w chmurze dodatkowo wyzwalacz.
- Zdjęcia zapisane w podpisanym dokumencie, sam dokument i jego szkoda nie dają się usunąć ani podmienić, także z pominięciem aplikacji. Usunięcie z urządzenia offline baza cofa: rekord dostaje nowszą datę i wraca na wszystkie urządzenia. Działa to również wtedy, gdy usunięcie dotarło przed podpisem.
- Usunięte zdjęcie znika z aplikacji od razu. Jego plik zostaje w prywatnym zasobniku 30 dni, a potem usuwa go dowolne urządzenie przy synchronizacji.
- Lokalne AI dostaje tylko dane sprawy. Przepisy, kwoty i numery spoza nich są oznaczane w szkicu.

## Testy

```text
npm test
npm run build && node scripts/run-electron-smoke.cjs claims-ui-smoke.cjs
VITE_SUPABASE_URL=https://test.supabase.co VITE_SUPABASE_ANON_KEY=sb_publishable_test_000000000000 npm run build
node scripts/run-electron-smoke.cjs claims-pwa-smoke.cjs [android]
```

## Czego jeszcze nie ma

- Bezpośredniego połączenia z iFirmą. Import CSV w iFirmie obejmuje tylko kontrahentów, towary, wydatki i uwagi, więc plik faktur z AutoLogiki jest zestawieniem dla księgowości, nie plikiem do importu. Wystawianie faktur wymagałoby API i klucza z konta iFirma.
- Integracji z Audatexem, DAT, Eurotaxem i portalami ubezpieczycieli. Wymagają licencji i umów.
- Wysyłki e-mail bez udziału użytkownika i automatycznego pobierania korespondencji. „Otwórz w poczcie” przekazuje adres, temat i treść do programu pocztowego; PDF trzeba załączyć ręcznie, a treść dłuższa niż limit Windows trafia do schowka.
- Sprawdzonego odczytu polskiego kosztorysu DAT. Audatex i Eurotax odczytano poprawnie z publicznych, prawdziwych wydruków (po jednym na system, z 2018 i 2012 r.) oraz z objaśnionych wzorów Proamy; testy używają tekstów syntetycznych w tym samym układzie. DAT program oznacza jako niesprawdzony, a dokumentów w euro nie przepisuje.
- Lokalnego AI w PWA. Reguły asystenta działają wszędzie.
- Testu na fizycznym iPhonie i telefonie z Androidem oraz synchronizacji szkód z produkcyjnym Supabase (migracje wykonano 27.12.2026).
