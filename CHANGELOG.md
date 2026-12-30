## Niewydane

- Przygotowanie do współpracy z JARVIS-em: moduł odczytu klientów, aut i terminów. Działa dopiero po połączeniu JARVIS-a, bez wpływu na działanie programu.
- Przygotowanie do współpracy z JARVIS-em: przyjęcie auta (klient, auto, zlecenie i termin) zapisywane w całości albo wcale, dopiero po potwierdzeniu właściciela. Działa dopiero po połączeniu JARVIS-a, bez wpływu na działanie programu.
- JARVIS: w Ustawieniach można połączyć JARVIS-a z programem. Domyślnie wyłączone. Połączenie jest szyfrowane, nowe urządzenie zatwierdzasz po porównaniu odcisku, a odłączasz jednym przyciskiem. Zapis po samym głosowym „tak” włącza się osobno.
- JARVIS: odłączenie działa także przy zablokowanym pliku ustawień, każde parowanie ma nowy certyfikat, a przerwane połączenie wznawia przycisk „Spróbuj ponownie”. Po nieudanej aktualizacji połączenie wraca samo.

## 1.1.28 — 2026-12-28

- Szkody: poprawny odczyt kosztorysów Audatex i Eurotax. Każda pozycja i suma jest sprawdzana rachunkiem, a wątpliwe wiersze dostają oznaczenie „sprawdź”.
- Szkody: lista „Co obniżono w tym kosztorysie” pokazuje potrącenia, ubytek wartości, współczynnik na materiał lakierniczy i rabat na części.
- Szkody: kosztorys w euro nie jest przepisywany jako złotówki, a układ DAT jest oznaczony jako niesprawdzony.
- Szkody: „Otwórz w poczcie” przekazuje adres, temat i treść pisma do programu pocztowego; PDF dołączasz sam.
- Szkody: oględziny z terminarza widać w sprawie.
- Długa lista pozycji w oknie odczytu nie nachodzi już na siebie.

## 1.1.27 — 2026-12-25

- PC: spójne i sprawdzane kopie SQLite, atomowa migracja wraz z inicjalizacją danych oraz ochrona przed równoczesną instalacją aktualizacji.
- Moduł szkód komunikacyjnych OC/AC: sprawy, oględziny 3D i 2D, zdjęcia, kosztorysy, dokumenty z podpisami, korespondencja i rozliczenia.
- Ochrona podpisanych dokumentów i załączników; niezależne konta warsztatów, idempotentne księgowanie wpłat i kontrola wartości netto.
- Historia pojazdu: zwarte wizyty i naprawy, paginacja, daty i wspólny wydruk PDF bez danych kontaktowych i cen.
- Szkody: odsetki za opóźnienie wypłaty, wybór obowiązującej wersji dokumentu podpisanego na dwóch urządzeniach oraz ostrzeżenie o zysku zawyżonym przez brak kosztu części (także w statystykach i CSV).
- Synchronizacja: zmiany zrobione offline i wysłane z opóźnieniem docierają na inne komputery przy najbliższym pobraniu.
- Telefon: archiwizacja i wydanie zlecenia zatrzymują licznik czasu pracy.
- Zlecenia: daty i godziny w czasie lokalnym, poprawna kolejność osi czasu, nadpłata widoczna w nagłówku.
- Okno usuwania pokazuje, co wróci na magazyn i jakie płatności znikną.
- PC i PWA (iOS oraz Android): wspólny zakres zmian, migracja SQLite 18 → 20 z automatyczną kopią. Przed wydaniem wymagane dwie migracje Supabase: 20261222_insurance_claims.sql i 20261225_sync_received_at.sql.

## 1.1.26 — 2026-12-20

- Przywrócono poprzedni pasek kategorii Centrum zlecenia: Start, Naprawa, Części, Dokumentacja oraz Wycena i wydanie.
- Podzakładki znów wyświetlają się pod wybraną kategorią; zachowano mobilne zawijanie nazw i obsługę klawiaturą.

## 1.1.25 — 2026-12-20

- Zintegrowano ukończone poprawki PC i wspólnego interfejsu PWA: przyjęcie pojazdu, wyszukiwanie, terminarz, nawigacja i obsługa formularzy.
- Pulpit zużywa mniej procesora w bezczynności i poprawnie kończy wolne odświeżanie danych.
- Import dostaw chroni ręczne poprawki, wskazuje błędne wiersze i poprawnie odczytuje kwoty z separatorami tysięcy.
- Naprawiono ilości i rozliczanie części oraz zwrot na magazyn przy usuwaniu aktywnego zlecenia na PC.
- Bezpieczniejsze płatności, akceptacje, DVI, diagnoza i wydanie pojazdu: widoczne błędy i ochrona przed podwójnym zapisem.
- Archiwizacja na PC zatrzymuje aktywne timery, a archiwum akceptacji używa lokalnej daty decyzji.
- Poprawiono terminy lokalne, duplikaty rejestracji, dyktowanie i wyszukiwanie napraw automatycznych skrzyń.
- Usunięto stare, nieużywane widoki; testy PR obejmują kompilację, układ i scenariusze UI.

## 1.1.24 — 2026-12-16

- Katalog „Skrzynie automatyczne / DSG” rozszerzony o 46 operacji i 96 wariantów napraw automatycznych skrzyń.
- Pełny remont oraz osobne operacje: tarczki cierne, przekładki stalowe, luzy pakietów, uszczelnienia, tłoki, bębny, taśmy, tulejki, łożyska, przekładnie planetarne i pompy oleju.
- Hydraulika: sprawdzenie i czyszczenie bloku, vacuum test, gniazda zaworów, płyty separacyjne, kulki, sprężyny, akumulatory i elektrozawory.
- Konwerter, obieg chłodzenia ATF, napełnienie, pomiary i próba po remoncie; oddzielne zakresy DSG/DCT oraz CVT.
- Opisy wyjaśniają zakres pakietu i osobnych operacji. Czasy są orientacyjne; nowe ceny pozostają do ustawienia w cenniku warsztatu.
- Wyszukiwanie rozpoznaje m.in. „tarczki cierne”, „przekladki”, „stalki” i „valve body”; poprawiono dopasowanie litery ł.

## 1.1.23 — 2026-12-16

- DVI: edycja i usuwanie obserwacji, status naprawy oraz przypomnienie przy kolejnym przyjęciu pojazdu.
- Przyjęcie powracającego auta pokazuje wcześniejsze obserwacje DVI wymagające uwagi.
- Centrum zlecenia: czytelniejszy przegląd i ręczne uwagi zapisywane w historii.
- Kopiowanie VIN przyciskiem w zleceniach, profilach pojazdów i formularzach.
- Podsumowanie realizacji sumuje godziny z dodanych napraw; ręczny timer jest w zaawansowanej diagnostyce.
- Uproszczone dodawanie robocizny bez automatycznych checklist i procedur.
- Zachowane usprawnienia wspólnego interfejsu i dekodera AZTEC dostarczone w scalonych commitach.

## 1.1.21 — lepsze wyszukiwanie zeskanowanych części

- Uodporniono odczyt wyników wyszukiwarek na różne układy HTML oraz wyszukiwanie po numerze części.
- Poprawiono wyciąganie numeru katalogowego z opisów i ograniczono błędne odczyty fragmentów słów jako kodów części.
- Usprawniono czyszczenie nazw części i rozpoznawanie oznaczeń czujników parkowania.

## 1.1.20 — protokół wydania bez sekcji QC

- Usunięto z protokołu wydania sekcję kontroli jakości i zapisane uwagi QC.
- Zalecenia oraz rozliczenie i odbiór pozostają w dokumencie.

## 1.1.19 — ceny części i opcjonalne numery OE

- Numer OE lub zamiennika nie jest wymagany przy dodawaniu części do zlecenia.
- Cena sprzedaży ustawia się domyślnie na cenę zakupu powiększoną o 30%; można ją ręcznie zmienić.

## 1.1.18 — protokół wydania i części zlecenia

- Protokół wydania pokazuje statusy kontroli jakości tekstowo, bez widocznych checkboxów i znaczników wyboru.
- Zakładka Części zawiera jedną wspólną listę dla całego zlecenia, bez panelu przypisywania części do poszczególnych napraw.
- Dodanie naprawy z katalogu nie tworzy automatycznie przypisanych części; części można uzupełnić ręcznie na wspólnej liście.

# Changelog

## 1.1.22 — 2026-11-19

### Okienka na telefonie i szlif graficzny

- Telefon: okienka nad dolnym paskiem menu — naprawa zasłoniętego przycisku „Dodaj do zamówień” przy dodawaniu części do zlecenia; okienka jako panel od dołu z uchwytem i stałym paskiem przycisków na dole.
- Informacja „Ekran aplikacji dostępny bez sieci” znika sama po 6 s i nie wchodzi na okienka; przewijanie do pola zatrzymuje się nad paskiem menu.
- Okienka mają nieprzezroczyste tło (nie prześwitują napisy strony) i pełny nagłówek przy przewijaniu.
- Lżejszy tekst w polach formularzy, dwa poziomy grubości przycisków, jednolite sekcje rozwijane, liczniki w procedurze jako plakietki.
- „Dodaj pracę z katalogu”: podsumowanie „Robocizna do dodania / Czas pracy / Dane techniczne”, kwota z groszami, układ wierszy na telefonie.

## 1.1.17 — 2026-11-17

### Czytelniejszy kalkulator robocizny

- Układ „czas × stała stawka = wynik”: wyróżnione pole czasu do edycji, stawka jako karta tylko do odczytu, wynik z zielonym akcentem (bordo przy cenie ręcznej).
- Kwoty w formacie aplikacji („220,00 zł/h”, „264,00 zł”).
- Korekty i cena ręczna jako drugorzędne opcje z kompaktowymi przełącznikami.
- Wąski ekran: czas i stawka obok siebie, wynik pod spodem; widoczny fokus klawiatury; przejścia wyłączone przy ograniczeniu animacji w systemie.
- Logika wyceny, stała stawka i przepływ dodawania pozycji bez zmian.

## 1.1.16 — 2026-11-17

### Szybsze dodawanie napraw

- Kalkulator pobiera stałą stawkę roboczogodziny z ustawień warsztatu, a przy jej braku używa stawki zapisanej w zleceniu.
- Usunięto checkbox potwierdzający czas i zakres. Czas można zmienić i od razu dodać pozycję.
- Korekty i cena ręczna są dostępne w rozwijanych opcjach dodatkowych.

## 1.1.15 — 2026-11-17

### Katalog czasów napraw

- Każdy z 3 065 wariantów prac ma przypisany orientacyjny czas początkowy; zakres, taki jak EPB, dodatkowy demontaż, płukanie czy typ rozrządu, różnicuje czas tam, gdzie ma to uzasadnienie.
- Dodano wybrane publiczne punkty odniesienia dla typowych napraw. Czasy nie są normami producenta, a warsztat może zmienić czas niezależnie dla każdego wariantu.
- W katalogu i wyszukiwarce pokazujemy podstawę czasu oraz źródło; dodano przewodnik z metodą i ograniczeniami danych.

## 1.1.14 — 2026-11-17

### Kosztorys napraw i dokumentacja zlecenia

- Każda naprawa ma własny czas, stawkę sprzedaży i koszt roboczogodziny, rabat, VAT oraz przypisane części; podgląd pozycji aktualizuje się podczas edycji.
- Zdjęcia zlecenia mają miniatury w podglądzie i dokumentacji, gdy platforma udostępnia ich bezpieczny podgląd.
- Zweryfikowano protokoły przyjęcia, zlecenia i wydania w PDF oraz przepływ ich generowania w aplikacji.

## 1.1.13 — 2026-11-16

### Okienka, wydruki i wiadomości na telefonie

- Stały test wyglądu `npm run test:layout`: wszystkie zakładki w dwóch szerokościach i okienka (nowe/edycja/podgląd); wykrywa za mały i ucięty tekst, wychodzenie poza ekran, treść wystającą z kart, nachodzące karty i format kwot.
- Okienka: „Nowa wizyta” (układ kart zleceń, wyszukiwarka, przycisk zamknięcia), „Nowe zlecenie” (lista pojazdów).
- Stare globalne reguły dla `header`, `aside`, `nav`, `main` dotyczą już tylko ramki aplikacji — nie zmieniają kart i okienek (poprawione: „Zasoby i dostępność”, nagłówek „Podglądu zlecenia”, Finanse, drzewo Dokumentacji technicznej).
- Jeden format kwot także w wydrukach, protokołach PDF, historii zlecenia, komunikatach i PDF akceptacji kosztorysu (separator tysięcy, przecinek dziesiętny); czas pracy „1,2 h”, przebieg „145 000 km”.
- PWA: wiadomości z portali przez funkcję serwera `news` (Supabase, tylko zalogowani, stała lista źródeł, cache 1 h); bez niej — kursy NBP jak dotąd.

## 1.1.12 — 2026-11-16

### Spójny wygląd wszystkich zakładek

- Minimalny rozmiar tekstu 11 px w całej aplikacji (wcześniej ok. 2000 napisów 7–10 px) i ujednolicona skala rozmiarów.
- Jeden format kwot: separator tysięcy zawsze („5 550 zł”), pełne złote w kafelkach i podsumowaniach, grosze w pozycjach, płatnościach i cenach części; cyfry o stałej szerokości.
- Godziny i procenty z przecinkiem („1,5 h”, „12,5%”), telefony w grupach („500 600 700”).
- Naprawy układu: kafelki Centrum zlecenia, etapy Workflow i karty zleceń, nazwy aut w Terminarzu, karty Workshop LIVE, nagłówek Cennika, „Pokaż rozbicie” w Finansach, procent rozliczenia, pola wyszukiwania (Klienci, Szablony, Care, Do uwagi, Dokumentacja techniczna).
- Pulpit (Hala) używa tej samej czcionki co reszta aplikacji.

## 1.1.11 — 2026-11-14

- Płynne animacje i przejścia: aplikacja Windows domyślnie korzysta z akceleracji GPU (wcześniej obraz rysował procesor, przez co animacje się przycinały).
- Ustawienia → „Grafika i animacje”: tryb zgodności (bez GPU) na wypadek czarnych lub migających okien, z ponownym uruchomieniem jednym kliknięciem.
- Automatyczny powrót do trybu zgodności po powtarzających się awariach procesu grafiki; informacja, gdy Windows ma wyłączone efekty animacji.

## 1.1.10 — 2026-11-14

- Pulpit ma teraz wygląd „Hala na żywo”: stanowiska z przypisanymi zleceniami, „Co wymaga Ciebie”, puls dnia i wiadomości z branży. Poprzedni pulpit został zastąpiony; osobna pozycja „Hala na żywo” zniknęła z menu.
- Ustawienia → „Pulpit — Hala na żywo”: imię do powitania, nazwa warsztatu i kolor akcentu.

## 1.1.9 — 2026-11-14

### Hala na żywo

- Nowy ekran „Hala na żywo” (Warsztat): stanowiska z ustawień warsztatu, postęp zlecenia, mechanik z aktywnego timera, szacowany koniec i następna wizyta z terminarza.
- Kliknięcie stanowiska przypisuje zlecenie z Centrum zlecenia (przypisanie przenosi auto z poprzedniego stanowiska); zmiana i zwolnienie stanowiska; synchronizacja PC ↔ telefon.
- „Co wymaga Ciebie” z modułu „Do uwagi” oraz „Puls dnia” z obłożenia stanowisk w terminarzu.
- Wiadomości RSS (Motofakty, Interia Motoryzacja, MotoFocus, autoGALERIA) i kursy NBP: cache 1 h, tryb offline z ostatnimi danymi; w PWA kursy NBP.
- Ustawienia → „Ekran Hala na żywo”: imię do powitania, nazwa warsztatu, kolor akcentu.
- Bez zmian schematu bazy; ustawienia Hali w istniejącej tabeli app_settings.

## 1.1.8 — 2026-11-14

- Zachowano UI 2.0 opublikowane w wersji 1.1.7.
- Konfiguracja stawek warsztatu, przeliczanie kosztorysu i historia zmian wycen.
- Skanowanie faktur i WZ: lokalny OCR, ręczna korekta pozycji oraz potwierdzenie przed przyjęciem do magazynu.
- Wspólna walidacja ilości, netto, VAT i brutto; ochrona przed duplikatami oraz niejednoznacznymi kartami części.
- PWA: aparat i galeria na iOS/Android, ręczny wpis przy błędzie odczytu oraz ochrona zapisu po zmianie sesji.
- Testy regresji i smoke z rzeczywistym OCR syntetycznej faktury. Fizyczne telefony i instalacja aktualizacji nie były testowane.


## 1.1.7 — 2026-11-14

### AutoLogika UI 2.0

- Nowy design system: spójne kolory, typografia, zaokrąglenia, cienie, animacje i komponenty wielokrotnego użytku, z obsługą trybu warsztatowego, wysokiego kontrastu i ograniczonego ruchu.
- Przebudowane menu boczne (przypinane lub zwinięte do paska ikon), górny pasek i pulpit; na telefonie dolny dock z obsługą bezpiecznych obszarów iOS.
- Centrum zlecenia: karta pojazdu ze zdjęciem i tablicą rejestracyjną, pasek etapów realizacji, kafelki Naprawy / Części / Koszty / Dokumentacja, podsumowanie finansowe, dokumentacja fotograficzna według etapów i podgląd zlecenia z eksportem PDF.
- Szybkie przyjęcie: jedna czytelna karta pojazdu (naprawiono podwójny podgląd zdjęcia).
- Części i magazyn: wyszukiwarka z filtrami stanów i sortowaniem, karty z poziomem stanu i minimum, widok listy, kafle „Do uzupełnienia” i „Brak na stanie”, stany ładowania i błędów oraz podgląd dokumentów dostaw z kontrolą sum.
- Mobilne skanowanie faktur: kroki Zdjęcie → Odczyt → Sprawdzenie → Przyjęcie, duży przycisk aparatu, przyciski −/+ ilości i podsumowanie przed przyjęciem; dolny pasek akcji w zasięgu kciuka na iPhone.
- Na telefonie operacje dostępne tylko w aplikacji Windows są wyraźnie oznaczone zamiast kończyć się błędem.
- Przełącznik awaryjny: `localStorage['autologika.ui']='legacy'` przywraca poprzedni wygląd.

## 1.1.6 — 2026-11-12

### Zdjęcia pojazdów z weryfikowanymi źródłami

- Dodano bibliotekę 207 zdjęć z Wikimedia Commons obejmującą wszystkie 171 par marka–model z katalogu AutoLogiki.
- Zdjęcia pojazdu są widoczne na pulpicie, w Centrum zlecenia, szybkim przyjęciu, terminarzu i kartotece pojazdów.
- Dopasowanie jest zachowawcze: uwzględnia markę, model, rocznik, generację i typ nadwozia, a przy niejednoznacznych danych pokazuje neutralny symbol zamiast błędnego samochodu.
- W Ustawieniach dodano wykaz autorów, licencji i bezpośrednich źródeł wszystkich wykorzystanych fotografii.
- PWA zapisuje pobrane zdjęcia pojazdów w kontrolowanej pamięci podręcznej, dzięki czemu wcześniej oglądane fotografie pozostają dostępne przy słabym połączeniu.
- Dodano testy dopasowania generacji i nadwozia, audyt kompletności katalogu oraz automatyczną kontrolę istnienia i licencji źródeł Commons.
- Audyt szczegółowy wykazuje zdjęcie w co najmniej jednym roczniku dla 37 z 48 opisanych generacji; pełne pokrycie każdego rocznika ma obecnie 4 z 48 generacji, dlatego pozostałe luki nadal korzystają z bezpiecznego symbolu zastępczego.

## 1.1.5 — 2026-11-11

### Bezpieczniejsze operacje i wiarygodny licznik „Do uwagi”

- Wszystkie operacje usuwania w wersji PC korzystają teraz ze wspólnego, nieblokującego okna potwierdzenia z nazwą rekordu i opisem skutków.
- Ujednolicono usuwanie części zamówionych i naliczonych, plików zlecenia, parametrów technicznych, własnych szablonów oraz stron i kroków dokumentacji.
- Okno potwierdzenia pozostaje otwarte podczas zapisu i pokazuje błąd operacji bez utraty kontekstu.
- Licznik „Do uwagi” zachowuje ostatni poprawny wynik, a po błędzie odświeżenia oznacza go dyskretną bursztynową kropką i informacją o możliwie nieaktualnych danych.
- Rozszerzono test Electron o obsługę nowych potwierdzeń przy rozliczaniu i usuwaniu części oraz dodano test blokujący powrót natywnych okien `confirm()`.

## 1.1.4 — 2026-11-10

### Nowy wygląd w odcieniach bordo

- Cała aplikacja PC ma nową kolorystykę w odcieniach bordo; zielone statusy sukcesu i bursztynowe ostrzeżenia pozostały bez zmian.
- Menu boczne jest wąskim paskiem ikon, który po najechaniu rozwija się z nazwami nad treścią, bez przesuwania ekranu. Podświetlenie aktywnej pozycji płynnie przeskakuje między pozycjami.
- Nowy górny pasek: ścieżka ekranu, wyszukiwarka (Ctrl K), stan bazy, data, licznik spraw do uwagi i przycisk „Przyjmij auto”.
- Pulpit: radar zastąpiono panelem „Przepływ zleceń” ze słupkami 9 etapów; kliknięcie etapu filtruje listę zleceń. Radar Workshop LIVE z wersji 1.1.3 pozostaje.
- Wbudowano czcionkę Outfit z polskimi znakami (działa bez internetu).
- Naprawiono przyciski „Tryb warsztatowy” i „Wszystkie moduły”, które wychodziły poza menu.

### Szybsze działanie

- Start do pulpitu skrócono z ok. 1,6 s do ok. 0,9 s (ekran powitalny nie czeka już sztywnej sekundy).
- Workshop LIVE w bezczynności zużywa ok. 1–2% CPU zamiast ok. 23%: zatrzymano zapętlone animacje dekoracyjne, zegar z sekundami odświeża tylko siebie, a reszta ekranu aktualizuje się razem z danymi.
- Kod ekranów wczytuje się w tle po starcie (z przerwą, gdy użytkownik pracuje), więc pierwsze otwarcie ekranu jest szybsze; np. Workflow blokował okno ok. 320 ms, teraz ok. 100 ms.
- Wyłączono rozmycie tła (backdrop-filter), najbardziej obciążający efekt graficzny.
- Okna dialogowe ponownie przykrywają menu boczne.

### Narzędzia

- Nowy pomiar wydajności `scripts/perf-probe.cjs` (czasy ekranów, zapytań, CPU w bezczynności, ślad Chromium) na odizolowanej kopii bazy.
- Test Electron sprawdza położenie podświetlenia menu, przykrywanie menu przez okna dialogowe i panel przepływu zleceń.

## 1.1.3 — 2026-11-10

### Animacje interfejsu i działające radary

- Dodano wyraźne, płynne przejścia pomiędzy ekranami oraz animowane wejścia okien, kart i paneli.
- Rozbudowano stany ładowania o animowany wskaźnik, przebieg postępu i czytelne szkielety treści.
- Radar pulpitu otrzymał aktywną wiązkę, echa, większe obszary kliknięcia oraz widoczny stan otwierania zlecenia.
- Punkty radaru Workshop LIVE powiększono do ergonomicznego obszaru 48 × 48 px i połączono z właściwymi zleceniami.
- Dodano reakcje na najechanie, fokus klawiatury i kliknięcie oraz podpowiedzi identyfikujące pojazd i etap pracy.
- Rozszerzono test Electron o kontrolę rozmiaru, interaktywności, informacji zwrotnej i docelowego ekranu obu radarów.

## 1.0.78 — 2026-10-17

### Dyktowanie i czytelniejsza identyfikacja pojazdu

- Dodano dyktowanie zgłoszenia klienta podczas tworzenia nowego zlecenia.
- Dodano dyktowanie ustaleń i notatek w formularzu wizyty terminarza.
- W nagłówku zlecenia marka i model są informacją główną, a numer rejestracyjny uzupełnia identyfikację pojazdu.
- Poprawiono przycisk zamykania okien dokumentacji technicznej.
- Dodano testy regresji chroniące polskie znaki, dostępność dyktowania i hierarchię danych pojazdu.

## 1.0.77 — 2026-10-16

### Interfejs warsztatowy i pełny przebieg zlecenia

- Uproszczono nawigację do najczęściej używanych modułów i dodano przełącznik pełnego zestawu ekranów.
- Dodano tryb warsztatowy o wyższym kontraście oraz większych elementach dotykowych.
- Centrum zlecenia grupuje funkcje w obszary Podgląd, Praca, Części, Dokumenty i Rozliczenie.
- Proces zlecenia rozdziela wycenę, akceptację, naprawę, oba etapy QC, płatność i wydanie.
- Zakres napraw jest czytelniejszy, a wspólna wyszukiwarka katalogu prac działa we wszystkich kategoriach.
- Zachowano ręczne, opcjonalne wydanie pojazdu oraz wszystkie dotychczasowe dane i integracje.
- Rozszerzono automatyczny test Electron o nową nawigację, tryb warsztatowy i pełny przepływ zlecenia.

## 1.0.56 — 2026-09-22

### Czytelniejsze i bezpieczniejsze Centrum zlecenia

- Tytuł naprawy jest stale widoczny w nagłówku obok pojazdu, statusu i rozliczenia.
- Przegląd rozpoczyna się od zgłoszenia klienta i rzeczywistych blokad; pełna checklista przebiegu jest dostępna w rozwijanym panelu.
- Główny panel pokazuje jedną konkretną następną akcję bez powielonych przycisków.
- Proces naprawy prowadzi kolejno przez zakres wykonanych prac, zakończony wpis czasu, kontrolę jakości, rozliczenie i wydanie.
- Nawigacja Centrum zlecenia przy węższym oknie mieści się w jednym przewijanym pasku i pozostaje pod głównym nagłówkiem.
- Wydanie pojazdu jest sprawdzane również po stronie aplikacji głównej i jest możliwe wyłącznie dla aktywnego zlecenia w statusie Gotowe.
- Gotowość uwzględnia najnowszą decyzję klienta, więc późniejsze odrzucenie zastępuje wcześniejszą akceptację.
- Dodano testy kolejności procesu, blokady wydania oraz zachowania interfejsu przy szerokości 1100 px.

## 1.0.55 — 2026-09-22

### Serwisówki dla konkretnego silnika

- Dodano wybór konkretnej wersji silnikowej w wyszukiwarce dokumentacji oraz możliwość powrotu do przeszukiwania wszystkich wariantów.
- Dokumentacja otwierana z Centrum zlecenia przejmuje teraz rocznik, generację, moc i kod silnika pojazdu oraz automatycznie wybiera właściwy wariant.
- Pojazdy i silniki wpisane ręcznie, których nie ma jeszcze w katalogu Autologiki, zachowują swoje dane w formularzu wyszukiwania.
- Ten sam dokument internetowy można przypisać niezależnie do kilku kodów silnika bez otwierania strony zapisanej wcześniej dla innego wariantu.
- Rozdzielono podobne kody z tej samej rodziny, na przykład N47D16 i N47D20, pozostawiając obsługę ogólnych instrukcji rodziny N47.
- Wyniki innej marki oraz dokumenty z jawnym, sprzecznym zakresem roczników są odrzucane nawet przy zgodnym kodzie silnika.
- Rozszerzono test interfejsu o wybór silnika i import jednego źródła dla dwóch różnych kodów silnika.

## 1.0.54 — 2026-09-22

### Dokładniejsze wyszukiwanie dokumentacji technicznej

- Dodano bezpośrednie przeszukiwanie publicznych katalogów instrukcji warsztatowych wraz z analizą stron dokumentów pod kątem kodów silnika.
- Zapytania internetowe są łączone, dzięki czemu wyszukiwarka rzadziej uruchamia blokady antybotowe i szybciej kończy pracę.
- Wyniki z niewłaściwego rocznika lub generacji pojazdu, w tym generacji zapisanych cyframi rzymskimi, są automatycznie odrzucane.
- Zaostrzono filtrowanie ogłoszeń, instrukcji obsługi, podejrzanych domen oraz stron bez potwierdzonej zgodności z modelem.
- Każdy wynik pokazuje teraz poziom dopasowania: kod silnika, model z rocznikiem, model albo portal producenta.
- Gdy nie znaleziono dokumentu potwierdzonego kodem silnika, aplikacja wyświetla czytelne ostrzeżenie zamiast sugerować zgodność wyniku ogólnego.
- Dodano testy regresji dla zakresów roczników, platform BMW i generacji Volkswagena oraz ekstrakcji kodu silnika z katalogu serwisowego.

## 1.0.53 — 2026-09-21

### Internetowy indeks serwisówek

- Dodano wyszukiwanie dokumentacji technicznej po marce, modelu i roku produkcji.
- Wyniki są automatycznie rozdzielane na warianty silnikowe i kody silników z katalogu pojazdów.
- Wyszukiwarka łączy publiczne wyniki WWW i Internet Archive z odnośnikami do oficjalnych portali dokumentacji producentów.
- Dopasowanie ocenia zgodność marki, modelu, rocznika, silnika i rodzaju dokumentu oraz odrzuca podejrzane domeny.
- Znalezione źródła są zapisywane w lokalnym indeksie i można je dodać do biblioteki dokumentacji jednym przyciskiem.
- Dokumenty internetowe mają osobny podgląd, adres źródłowy, datę pobrania i status wymagający weryfikacji przed naprawą.
- Rozszerzono bazę danych do schematu 11 z automatyczną kopią bezpieczeństwa przy migracji.

## 1.0.52 — 2026-09-21

### Prosta diagnoza i opcjonalna diagnostyka elektroniczna

- Podstawowa diagnoza wymaga teraz tylko czytelnego opisu rozpoznanej usterki.
- Wniosek końcowy i zalecenie pozostały dostępne jako pola opcjonalne.
- Kody DTC, pomiary, hipotezy, plan testów i Diagnostic Copilot przeniesiono do rozwijanej sekcji zaawansowanej diagnostyki elektronicznej.
- Sam opis usterki zalicza etap diagnozy w procesie zlecenia i gotowości do wydania.
- Prosta diagnoza jest uwzględniana w wycenie klienta, bazie wiedzy, protokołach PDF i historii pojazdu.
- Istniejąca zaawansowana diagnoza otwiera sekcję elektroniczną automatycznie, aby zapisane dane pozostały widoczne.

## 1.0.51 — 2026-09-21

### Czytelniejsze Centrum zlecenia i Workshop LIVE

- Centrum zlecenia pokazuje teraz jeden spójny komunikat następnego kroku zamiast dwóch konkurujących podpowiedzi.
- Etapy gotowości rozróżniają stan ukończony, bieżący i późniejszy; przyszłe kroki nie wyglądają już jak błędy wymagające natychmiastowej reakcji.
- Ręczna zmiana statusu i oczekiwania została przeniesiona do rozwijanej sekcji, dzięki czemu główny widok jest spokojniejszy.
- Trzy eksporty PDF połączono w jedno menu dokumentów.
- Usunięto powieloną checklistę procesu oraz ograniczono szybkie akcje do najczęściej używanych poleceń.
- Informacja o częściach nie oznacza już braku zamówień jako wykonanego etapu przed akceptacją zakresu.
- W nagłówku zlecenia pokazano termin i saldo klienta, a dane o marży pozostawiono w sekcji finansowej.
- Poprawiono czytelność Workshop LIVE, zwiększono opisy KPI oraz obszary kliknięcia punktów radaru.
- Dodano spójne stany klawiatury, pól, przycisków, przewijania i animacji z obsługą ograniczenia ruchu.

## 1.0.50 — 2026-09-21

### Wyszukiwanie pojazdów

- Dodano osobną wyszukiwarkę bezpośrednio nad listą pojazdów.
- Pojazdy można filtrować po numerze rejestracyjnym, marce, modelu, VIN-ie oraz właścicielu.
- Wyniki pojawiają się natychmiast podczas wpisywania, a licznik pokazuje liczbę dopasowanych pojazdów.
- Dodano szybkie czyszczenie wyszukiwania oraz czytelny komunikat, gdy nie znaleziono pasującego auta.
- Wyszukiwanie działa niezależnie od wielkości liter i polskich znaków.

## 1.0.49 — 2026-09-21

### Prawidłowa kolejność etapów zlecenia

- Nowe zlecenie rozpoczyna proces od diagnozy, a następnie prowadzi przez akceptację klienta, części, czas pracy, kontrolę jakości, płatność i wydanie.
- Brak zamówień części nie jest już błędnie traktowany jako ukończony etap w świeżym zleceniu.
- Zerowa wartość nowego zlecenia nie oznacza już automatycznie rozliczonej płatności.
- Każdy kolejny warunek gotowości aktywuje się dopiero po ukończeniu wcześniejszych etapów procesu.
- Dodano testy regresyjne reguł gotowości oraz kontrolę kolejności i stanu etapów w rzeczywistym oknie Electron.

## 1.0.48 — 2026-09-21

### Czytelniejszy interfejs i przebudowany Workflow

- Powiększono teksty, etykiety formularzy, pola i przyciski oraz zwiększono kontrast opisów pomocniczych.
- Wzmocniono wizualne oddzielenie paneli, tabel, aktywnych elementów i przycisków głównych.
- Tablica Workflow otrzymała podsumowanie pracy, legendę kolorów etapów i liczniki realizacji.
- Karty zleceń mają wyraźniejszą hierarchię, status, wartość oraz widoczny przycisk przejścia do Centrum zlecenia.
- Puste kolumny Workflow pokazują czytelny stan i miejsce upuszczenia karty.
- Usunięto poziomy pasek przewijania z menu bocznego.
- Test interfejsu potwierdza przejście z karty Workflow do właściwego zlecenia.

## 1.0.47 — 2026-09-21

### Kontrola połączeń przycisków i ekranów

- Dodano automatyczny audyt wszystkich przycisków, metod API, kanałów Electron IPC i ekranów menu.
- Audyt obejmuje 401 przycisków, 184 metody interfejsu, 200 kanałów IPC oraz 23 ekrany głównej nawigacji.
- Naprawiono brakujące połączenie rejestru błędów interfejsu z procesem Electron, dzięki czemu awarie widoków są zapisywane w pliku diagnostycznym.
- Pełny test przejść potwierdza działanie nawigacji, radaru, Centrum zlecenia, części, płatności, archiwum, skanera i profili klientów.

## 1.0.46 — 2026-09-21

### Pełny tryb odczytu po wydaniu pojazdu

- Zamknięte i zarchiwizowane zlecenia blokują teraz zmiany diagnostyki, wycen, akceptacji, zamówień części, checklist, notatek QC oraz uruchamiania nowych liczników czasu.
- Centrum zlecenia wyraźnie wyłącza pola i akcje, których nie wolno zmieniać po wydaniu auta.
- Płatności, dokumenty sprzedaży, kontakt z klientem i dokumentacja zdjęciowa pozostają dostępne po zamknięciu zlecenia.
- Zatrzymanie wcześniej uruchomionego licznika czasu nadal jest możliwe, aby historia pracy nie pozostała otwarta.
- Korekta zakresu wymaga użycia audytowanego polecenia „Otwórz do korekty”.
- Test interfejsu sprawdza zarówno stan kontrolek, jak i blokadę zapisu po stronie Electron IPC.

## 1.0.45 — 2026-09-20

### Kontrolowane ponowne otwieranie zleceń

- Zamknięte zlecenie można otworzyć do korekty bezpośrednio z archiwum lub Centrum zlecenia.
- Operacja wymaga podania powodu, przywraca status „Gotowe” i zapisuje pełne zdarzenie na osi czasu.
- Zwykła zmiana statusu oraz oczekiwania nie pozwala już ominąć ochrony zamkniętego zlecenia.
- Status „Wydane” nadal można nadać wyłącznie przez prawidłowo ukończony proces QC i wydania.
- Test interfejsu odporniej wykonuje zrzuty po przeładowaniu okna Electron.

## 1.0.44 — 2026-09-20

### Ochrona rozliczonych zleceń

- Zamknięte i zarchiwizowane zlecenia chronią zakres prac, pozycje finansowe oraz powiązany stan magazynowy przed przypadkową zmianą.
- Dodawanie, edycja opisów i usuwanie pozycji korzystają teraz z jednej kontroli statusu po stronie bazy danych.
- Ręcznie dodawane pozycje są walidowane, automatycznie przeliczają zlecenie i trafiają na oś czasu.
- Centrum zlecenia pokazuje czytelny tryb chroniony oraz wyłącza edycję pozycji po wydaniu pojazdu.
- Poprawiono wygląd edytora ceny końcowej i pozycji zlecenia przez podłączenie ich stylów do aktywnego interfejsu.

## 1.0.43 — 2026-09-20

### Pełna edycja pozycji zlecenia

- Robociznę, części i pozostałe pozycje można edytować po przeniesieniu do zlecenia.
- Edycja obejmuje ilość lub czas, ceny zakupu i sprzedaży, stawkę robocizny, numer katalogowy/OE, dostawcę oraz opis dla klienta.
- Zmiana części powiązanej z magazynem automatycznie koryguje stan i blokuje zapis, gdy zapasu jest za mało.
- Podsumowanie zlecenia, rentowność i rozliczenie są przeliczane od razu po zapisie.
- Każda zmiana trafia na oś czasu zlecenia, a po wydaniu pojazdu edycja jest blokowana.

## 1.0.42 — 2026-09-20

### Edytowalna cena końcowa zlecenia

- W zakładce „Płatność / wynik” można ustawić cenę końcową niezależnie od wyliczenia pozycji.
- Każda korekta wymaga powodu i trafia na oś czasu zlecenia.
- Cena końcowa jest używana w płatnościach, należnościach, marży, KPI, profilu klienta i protokołach PDF.
- Można wrócić do automatycznego wyliczania bez utraty zaakceptowanego kosztorysu.
- Migracja schematu zachowuje wszystkie istniejące zlecenia i uruchamia nowy mechanizm dopiero po ręcznym ustawieniu ceny.

## 1.0.37 — 2026-09-14

### Service Forecast

- Historia zakończonych prac wyznacza sugerowane terminy kolejnych podstawowych obsług.
- Prognoza rozróżnia terminy planowane, bliskie i przekroczone oraz pokazuje źródło i poziom pewności.
- Ręczne przypomnienie ma pierwszeństwo przed sugestią, dzięki czemu system nie dubluje pozycji.
- Sugestię można jednym kliknięciem zapisać jako przypomnienie powiązane z pojazdem i zleceniem.
- Algorytm korzysta wyłącznie z zapisów warsztatu i nie przedstawia interwałów jako danych producenta.

## 1.0.36 — 2026-09-14

### Dyktowanie notatek po polsku

- Przyjęcie pojazdu, Diagnostic Copilot, karta diagnostyczna oraz dokumentacja wydania otrzymały przyciski mikrofonu.
- Rozpoznany tekst trafia bezpośrednio do wybranego pola i nie usuwa wcześniej zapisanej treści.
- Komendy „kropka”, „przecinek”, „nowa linia” i „nowy wiersz” formatują notatkę podczas dyktowania.
- Interfejs pokazuje stan nasłuchiwania oraz czytelne komunikaty o mikrofonie, braku mowy i niedostępnej usłudze.
- Android korzysta z natywnej usługi rozpoznawania mowy urządzenia i pyta o uprawnienie do mikrofonu dopiero przy pierwszym użyciu.

## 1.0.35 — 2026-09-14

### Vehicle Health Score

- Profil pojazdu oraz Centrum zlecenia pokazują ocenę sześciu obszarów: hamulców, silnika, zawieszenia, elektryki, opon i płynów.
- Wynik powstaje z otwartych usterek, terminów serwisowych oraz aktywnych zleceń bez zakończonej diagnozy.
- Każda obniżona ocena ma widoczną przyczynę i proponowane następne działanie dla warsztatu.
- Wskaźnik kompletności danych zapobiega pokazywaniu sztucznego wyniku 100 dla pojazdu bez historii i pomiarów.
- Ten sam model oceny jest dostępny w aplikacji Android.

## 1.0.34 — 2026-09-14

### Diagnostic Copilot w Centrum zlecenia

- Nowy asystent analizuje objaw, DTC, pomiary, dane pojazdu i podobne przypadki bez wysyłania danych poza komputer.
- Wynik pokazuje podejrzane obszary, przesłanki, uporządkowaną kolejność testów i pytania uzupełniające do klienta.
- Jednym kliknięciem można przenieść hipotezy oraz plan weryfikacji do karty diagnostycznej.
- Asystent dobiera pasujące procedury z pełnego katalogu prac i otwiera wybraną pozycję bezpośrednio we właściwej grupie i wariancie.
- Ocena ma jawny poziom pewności i pozostaje planem do potwierdzenia pomiarami przez mechanika.

## 1.0.33 — 2026-09-14

### Numery OE i zamienniki w Centrum zlecenia

- Wyszukiwanie rozpoznaje teraz również numery OE, dla których katalog zwraca części o innych numerach handlowych.
- Wynik zachowuje wpisany numer OE i pokazuje dostępne zamienniki różnych producentów do wyboru.
- Numer użyty do wyszukiwania jest automatycznie wpisywany w pole OE podczas dodawania części do zlecenia.
- Dodano test rzeczywistego wyszukiwania internetowego bezpośrednio z formularza Centrum zlecenia.

## 1.0.32 — 2026-09-14

### Naprawione wyszukiwanie części po numerze

- Dodano bezpośrednie wyszukiwanie w katalogu części, niezależne od limitów ogólnych wyszukiwarek internetowych.
- Wyniki są sprawdzane po pełnym numerze katalogowym i uzupełniają producenta, nazwę części, zastosowanie oraz numery OE.
- Poprawiono polskie nazwy części pobranych z katalogu, m.in. czujników parkowania i zestawów łożysk kół.
- Gdy źródła internetowe są niedostępne, wpisany numer pozostaje w formularzu i można dokończyć dodawanie części ręcznie.

## 1.0.31 — 2026-09-14

### Wyszukiwanie części po numerze katalogowym

- Magazyn oraz Centrum zlecenia pozwalają wyszukać część po numerze katalogowym, np. `W 712/95` lub `28SKV013`.
- Aplikacja najpierw sprawdza własny magazyn i numery zamienne, a następnie wiarygodne katalogi internetowe.
- Znaleziony wynik uzupełnia nazwę, producenta, numer katalogowy, zastosowanie oraz numery OE.
- Gdy istnieje kilka pasujących wyników, użytkownik może wybrać właściwą część przed dodaniem jej do magazynu lub zlecenia.
- Rozpoznawanie numerów OE obsługuje również zapis ze spacjami i odrzuca oznaczenia techniczne, które nie są numerami części.

## 1.0.30 — 2026-09-13

### Pełne dane skanowanej części w zleceniu

- W Centrum zlecenia można wybrać właściwy wynik, gdy skan kodu zwróci kilka wiarygodnych części.
- Każda propozycja pokazuje producenta, numer katalogowy, nazwę oraz znalezione numery OE.
- Zamówienie części zachowuje teraz EAN, producenta, zastosowanie, numery zamienne i źródło katalogowe jako osobne dane.
- Producent i EAN są widoczne na liście części zlecenia oraz w centralnej kolejce zamówień.
- Nowe pola przechodzą przez synchronizację między urządzeniami i pozostają dostępne podczas edycji.
- Migracja schematu tworzy automatyczną kopię bezpieczeństwa istniejącej bazy i zachowuje wcześniejsze zamówienia części.

## 1.0.29 — 2026-09-13

### Weryfikacja wyników skanowania części

- Gdy źródła rozpoznają ten sam kod jako różne wiarygodne części, formularz pokazuje osobne propozycje producenta i numeru katalogowego.
- Wybranie propozycji podmienia nazwę, producenta, numer katalogowy, zastosowanie, numery OE i źródło przed zapisaniem części.
- Przycisk „Wyczyść autofill” usuwa dane pobrane z Internetu, ale zachowuje zeskanowany kod do ręcznego uzupełnienia.
- Alternatywne wyniki są oczyszczane z duplikatów i ogólnych stron wyszukiwania kodów kreskowych.

## 1.0.28 — 2026-09-13

### Usuwanie części z magazynu

- Każda karta części ma teraz wyraźny przycisk „Usuń”.
- Potwierdzenie pokazuje ilość zapasu, która zostanie usunięta razem z rekordem.
- Pozycje historyczne w zleceniach, zamówieniach części i dostawach pozostają zachowane, ale zostają odłączone od usuniętego rekordu magazynowego.
- Usunięcie części czyści również zapamiętany wynik jej kodu kreskowego.
- Jeśli część miała kod EAN, UPC lub GTIN, aplikacja automatycznie uruchamia świeże wyszukiwanie internetowe po jej usunięciu.
- Usunięcie jest przekazywane przez kolejkę synchronizacji do pozostałych urządzeń.

## 1.0.27 — 2026-09-13

### Pewniejsze wyszukiwanie części

- Wynik WWW musi teraz zawierać wiarygodne sygnały motoryzacyjne, a strony będące wyłącznie wyszukiwarkami EAN są odrzucane.
- Dane różnych producentów lub numerów katalogowych nie są już łączone w jedną część.
- Karta produktu jest dodatkowo sprawdzana pod kątem zgodności zeskanowanego GTIN, a słabe pojedyncze wyniki nie trafiają automatycznie do formularza.
- Pamięć wyszukiwania otrzymała nową wersję, dzięki czemu wcześniejsze błędne wyniki zostaną sprawdzone ponownie.

### Większy katalog prac

- Dodano 134 specjalistyczne czynności we wszystkich 48 grupach katalogu.
- Katalog zawiera teraz 473 prace i 1599 wariantów z czasem, ceną, opisem klienta oraz procedurą.
- Dodano m.in. próby przelewowe, testy dymem, diagnostykę NOx, pomiary oscyloskopowe, adaptacje DSG, kalibracje ADAS i pomiary układów HV.
- Cennik pokazuje początkowo 240 pozycji oraz podpowiada użycie grup i wyszukiwarki, co zachowuje płynność przy dużej liczbie szablonów.

## 1.0.26 — 2026-09-13

### Dokładniejsze dane części po skanowaniu

- Wyniki z katalogów kodów i wyszukiwarek są teraz łączone, dzięki czemu producent, numer katalogowy, zdjęcie, zastosowanie oraz numery OE uzupełniają się między źródłami.
- Karty produktów rozpoznają dane JSON-LD i wybierają produkt zgodny z zeskanowanym GTIN, także gdy strona zawiera kilka pozycji.
- Dodano odczyt producenta, numeru katalogowego, zastosowania i numerów OE z tabel specyfikacji oraz właściwości produktu.
- Internetowe źródła są sprawdzane równolegle, co skraca czas oczekiwania na bogatszy wynik.
- Rozszerzono listę rozpoznawanych producentów części i odświeżono wersję pamięci wyników, aby wcześniejsze niepełne wpisy zostały wyszukane ponownie.
- Formularz wyniku pokazuje kompletność danych, poziom pewności oraz liczbę znalezionych dopasowań i numerów OE.

## 1.0.25 — 2026-09-13

### Interaktywna mapa Workshop LIVE

- Etapy „Przyjęte”, „Diagnoza”, „Akceptacja”, „Naprawa” i „Gotowe” działają teraz jako filtry mapy oraz radaru.
- Ponowne kliknięcie aktywnego etapu przywraca pełny widok wszystkich pojazdów.
- Licznik nad mapą pokazuje liczbę widocznych aut i pozwala szybko wyłączyć filtr.
- Pojazdy z aktywnym timerem oraz blokadą są automatycznie wyświetlane wyżej na liście.
- Dodano czytelny pusty stan dla etapu, na którym nie ma żadnych pojazdów.

## 1.0.24 — 2026-09-13

### Stabilniejszy Workshop LIVE

- Dodano czas ostatniej poprawnej aktualizacji danych oraz przycisk ręcznego odświeżania.
- Przy błędzie pobierania Workshop LIVE zachowuje ostatni poprawny stan i pokazuje czytelny komunikat z możliwością ponowienia.
- Alert opóźnionej części otwiera teraz bezpośrednio powiązane zlecenie.
- Karty pojazdów można otwierać klawiszami Enter i Spacja, a fokus jest wyraźnie oznaczony.
- Radar informuje o pojazdach poza ośmioma widocznymi pozycjami i poprawnie odmienia licznik timerów.

## 1.0.23 — 2026-09-13

### Radar Workshop LIVE

- Naprawiono zniekształcone znaczniki pojazdów i ich przemieszczanie po najechaniu kursorem.
- Radar pokazuje tablice rejestracyjne, stan pracy, blokady oraz do ośmiu aktywnych pojazdów.
- Kliknięcie znacznika otwiera bezpośrednio właściwe zlecenie.
- Środek radaru pokazuje liczbę aut na hali i aktywnych timerów, a opisy statusów są dostępne po wskazaniu znacznika.
- Powiększono radar i poprawiono jego responsywny układ oraz animację skanowania.

## 1.0.22 — 2026-09-13

### Czytelniejszy interfejs

- Zakładki Centrum zlecenia są pogrupowane w obszary „Pojazd”, „Naprawa” i „Obsługa”, dzięki czemu szybciej można znaleźć właściwy etap pracy.
- Pasek sekcji pozostaje widoczny podczas przewijania i dostosowuje układ do mniejszych ekranów bez poziomego przepełnienia.
- Zwiększono czytelność nawigacji, nagłówków, formularzy i przycisków oraz poprawiono kontrast aktywnych elementów.
- Dodano wyraźne obramowanie podczas obsługi klawiaturą i płynniejsze animacje okien oraz przełączania treści z uwzględnieniem ustawienia ograniczenia ruchu.

## 1.0.21 — 2026-09-13

### Części w Centrum zlecenia

- Każda część na liście zlecenia ma teraz przycisk „Usuń” z potwierdzeniem operacji.
- Usunięcie jest zapisywane w historii zlecenia i synchronizowane z pozostałymi urządzeniami.
- Dla części już zamontowanej aplikacja informuje, że pozycja wykonana i jej rozliczenie pozostają w zleceniu.

## 1.0.20 — 2026-09-13

### Części w Centrum zlecenia

- Okno dodawania części przejmuje skan Zebra EAN, UPC lub GTIN i natychmiast uruchamia to samo wyszukiwanie co magazyn.
- Wynik lokalny lub internetowy uzupełnia nazwę, producenta, numer katalogowy, numer OE, dopasowanie pojazdów i źródło bez opuszczania zlecenia.

### Kompletność zlecenia

- Widok przeglądu pokazuje siedem warunków potrzebnych do wydania pojazdu, wspólnych z checklistą zamknięcia.
- Każdy brak otwiera właściwą zakładkę, a przycisk następnego kroku prowadzi do pierwszego nieukończonego etapu.

### Centrum synchronizacji

- Ustawienia pokazują ostatni wynik synchronizacji, liczbę oczekujących i błędnych zmian oraz podział kolejki według modułów.
- Błędny rekord wyświetla przyczynę i pozwala ponowić wysyłkę bez usuwania lokalnych danych.
- Stan synchronizacji odświeża się automatycznie podczas pracy w Ustawieniach.

### Kondycja danych i kopie

- Ustawienia kontrolują integralność SQLite, klucze obce, wersję i najważniejsze kolumny schematu.
- Panel pokazuje rozmiar bazy i WAL, liczbę rekordów, wiek ostatniej kopii oraz historię kopii zapasowych.
- Ręczny backup korzysta z mechanizmu kopii SQLite, dzięki czemu obejmuje także transakcje znajdujące się w aktywnym pliku WAL.

### Centrum priorytetów

- Ekran „Do uwagi” grupuje oczekiwanie, kontakt, decyzje, spóźnione części i ważne obserwacje pojazdu.
- Lista nadaje pierwszeństwo sprawom krytycznym, udostępnia filtry i wyszukiwanie oraz odświeża się automatycznie.
- Licznik spraw jest stale widoczny w bocznej nawigacji i górnym pasku aplikacji.

### Szablony i katalog prac

- Własne szablony są dostępne podczas dodawania pracy bezpośrednio w Centrum zlecenia.
- Wybrany szablon przenosi do zlecenia robociznę, opis, procedurę, checklisty, części i materiały.
- Każda z 48 grup katalogu otrzymała dodatkową szczegółową pozycję diagnostyczną; katalog zawiera teraz 339 prac i 1063 warianty.

## 1.0.19 — 2026-09-12

### Centrum zlecenia

- Naprawiono nieskończone ładowanie Centrum zlecenia po aktualizacji z wersji 1.0.17 do 1.0.18.
- Migracja schematu 7 → 8 uzupełnia kolumny numeru OE, źródłowej części, migawki pojazdu i nazwy dostawcy w istniejących bazach.
- Starsze zamówienia części otrzymują zachowaną nazwę dostawcy oraz migawkę przypisanego pojazdu.
- W przypadku błędu odczytu Centrum pokazuje jego treść i przycisk ponowienia zamiast pozostawać na animacji ładowania.

## 1.0.18 — 2026-09-12

### Numery OE na liście zamówień

- Dodawanie części do zlecenia pokazuje dokładny pojazd, silnik i VIN, dla których wybierany jest numer OE.
- Formularz podpowiada pasujące pozycje z własnej bazy części i przenosi ich numer katalogowy, producenta, ceny, dostawcę oraz numery OE lub zamienników.
- Wybrany numer OE jest zapisywany razem z migawką pojazdu, widoczny na liście zamówień i kopiowany na listę dla dostawcy.
- Po oznaczeniu części jako zamontowanej numer OE przechodzi także do pozycji zlecenia.

### Zgodność modułów

- Powiązanie części zamawianej z magazynem jest synchronizowane przez stabilny identyfikator chmurowy zamiast lokalnego numeru SQLite.
- Po pobraniu zmian z innego urządzenia koszty i sprzedaż części są ponownie wyliczane z pozycji zlecenia.
- Wydanie części z magazynu wymaga numeru OE, pokazuje wybrany pojazd i zapisuje OE w pozycji zlecenia.
- Ręcznie dodawane pozycje części również obsługują numer OE, widoczny następnie w zestawieniu zlecenia.
## 1.0.17 — 2026-09-12

### Wyszukiwanie części po kodzie

- Skan kodu w zakładce Części uruchamia wyszukiwanie automatycznie, także gdy skaner nie wysyła klawisza Enter ani Tab.
- Uzupełniono rozpoznawanie producentów i numerów katalogowych z tytułu oraz opisu wyniku; zweryfikowany kod `5901532528992` zapisuje się jako TEKNOROT V-557, łącznik stabilizatora.
- Dodano odporniejsze wyszukiwanie przez DuckDuckGo Lite, używane także wtedy, gdy Brave ogranicza automatyczne zapytania.
- Wynik automatycznie uzupełnia czytelną nazwę części, producenta, numer katalogowy, pasujące pojazdy oraz znalezione numery OE i zamienników.
- Katalogi motoryzacyjne mają pierwszeństwo przed ogólnymi ofertami marketplace, a dopasowanie pojazdów jest oczyszczane z cen i danych technicznych produktu.
- W formularzu można wymusić ponowne pobranie danych bez czekania na wygaśnięcie lokalnej pamięci wyniku.

### Autologika Care

- Połączono przypomnienia z Centrum zlecenia, profilu pojazdu i ekranu Autologika Care w jeden synchronizowany rejestr.
- Przypomnienia są automatycznie klasyfikowane jako zaległe, bliskie lub zaplanowane według daty i aktualnego przebiegu pojazdu.
- Z przypomnienia można przejść bezpośrednio do cyfrowego profilu pojazdu albo powiązanego zlecenia.
- Starsze przypomnienia są automatycznie przenoszone do nowego rejestru podczas aktualizacji bazy.

## 1.0.16 — 2026-09-12

### Ulepszenia

- Globalne wyszukiwanie `Ctrl+K` otwiera teraz bezpośrednio znaleziony profil klienta lub pojazdu.
- Wyszukiwarka obejmuje aktywne, wydane i archiwalne zlecenia.
- Wyniki z archiwum są jednoznacznie oznaczone i otwierają wskazane zlecenie.
- Wyszukiwanie marek, modeli i nazw działa niezależnie od polskich oraz innych europejskich znaków diakrytycznych.

### Testy

- Dodano automatyczny przepływ `Ctrl+K` dla klienta, pojazdu oraz zarchiwizowanego zlecenia.

## 1.0.15 — 2026-09-12

### Poprawki

- Naprawiono zakładkę Należności, która korzystała z nieistniejącej kolumny i mogła nie pokazywać zaległych płatności.
- Saldo jest obliczane z tego samego zakresu finansowego co wartość zlecenia i prawidłowo uwzględnia płatności częściowe.
- Z należności można przejść bezpośrednio do właściwego zlecenia, także gdy auto zostało już wydane lub zlecenie znajduje się w archiwum.
- Klient nieprzypisany do pojazdu jest wyświetlany czytelnym opisem zamiast pustej wartości.

### Testy spójności

- Rozszerzono test interfejsu o wszystkie wcześniej nieobjęte nim główne zakładki oraz przepływ należność → zlecenie.

## 1.0.14 — 2026-09-12

### Nowości

- Kliknięcie klienta otwiera profil Customer 360 z jego pojazdami, historią zleceń i ostatnimi płatnościami.
- Profil pokazuje łączną wartość historii, wpłaconą kwotę, saldo do rozliczenia, marżę oraz liczbę aktywnych zleceń.
- Z karty klienta można przejść bezpośrednio do profilu pojazdu lub wybranego zlecenia.

### Poprawki

- Rozliczenia klienta uwzględniają częściowe płatności i wszystkie przypisane do niego pojazdy.
- Pojazdy bez właściciela pozostają poza historią i podsumowaniem klientów.

## 1.0.11 — 2026-09-11

### Nowości

- Po zeskanowaniu części aplikacja automatycznie odczytuje numer katalogowy oraz markę lub producenta.
- Karta części zawiera teraz pola „Pasuje do — marki i modele” oraz „Numery OE / zamienniki”.
- Wyszukiwarka magazynu znajduje zapisane części także po modelu pojazdu i numerze krzyżowym.

### Poprawki

- Wyniki są wzbogacane z danych strukturalnych strony produktu, podpisanych sekcji OE/OEM oraz tytułu wyniku.
- Pamięć starszych wyników jest odświeżana, aby pobrać nowe pola zgodności i numerów zamiennych.
- Dane zgodności i numery krzyżowe synchronizują się między wersją PC i Android.

## 1.0.10 — 2026-09-11

### Nowości

- Wyszukiwanie części rozszerzone o wyniki WWW zawierające dokładny zeskanowany kod EAN, UPC lub GTIN.
- Automatyczne uzupełnianie nazwy, producenta, numeru katalogowego, opisu i strony źródłowej znalezionej części.
- Przycisk otwierający stronę źródłową bezpośrednio z formularza przed zapisaniem produktu w magazynie.

### Poprawki

- Kody części samochodowych nieobecne w ogólnych bazach produktów mogą zostać rozpoznane na stronach katalogów i sprzedawców.
- Stare negatywne wyniki z wersji 1.0.9 są pomijane i wyszukiwane ponownie nową metodą.
- Kandydat z internetu jest wyraźnie oznaczony jako wymagający porównania z opakowaniem.

## 1.0.9 — 2026-09-11

### Nowości

- Lokalna pamięć wyników wyszukiwania kodów EAN, UPC i GTIN w bazie SQLite.
- Znalezione opisy części są dostępne bez internetu przez 180 dni.
- Aplikacja rozpoznaje, czy wynik pochodzi z magazynu, lokalnej pamięci czy katalogu internetowego.

### Poprawki

- Brak produktu jest zapamiętywany przez 24 godziny, co ogranicza powtarzanie nieskutecznych zapytań do zewnętrznych baz.
- Wygasłe i uszkodzone wpisy pamięci kodów są automatycznie usuwane.

## 1.0.8 — 2026-09-11

### Nowości

- Przebudowany ekran Finanse i KPI z czytelnym podsumowaniem bieżącego miesiąca.
- Osobne wskaźniki wartości zleceń, wpłat i należności pozostałych do rozliczenia.
- Wykres obrotu z 30 dni, struktura sprzedaży, prognoza celu i progi rozwoju warsztatu.

### Poprawki

- Wykres finansowy ma prawidłową wysokość i nie wyświetla już dni jako pionowej listy.
- Układ finansów jest responsywny dla szerokości 1500 i 1100 pikseli.

## 1.0.7 — 2026-09-11

### Poprawki

- Informacje o aktualizacji są wyświetlane jako czytelny tekst zamiast surowych znaczników HTML.
- Wyszukiwanie kodów korzysta z trzech baz: UPCitemDB, upc.dev i Open Products Facts.
- Awaria zewnętrznej bazy nie blokuje dodania części; formularz ręczny otwiera się z już wpisanym kodem.
- Każde zapytanie internetowe ma limit czasu, dzięki czemu skanowanie nie zawiesza interfejsu.

## 1.0.6 — 2026-09-11

### Nowości

- Własny magazyn części z obsługą kodów EAN, UPC i GTIN ze skanera Zebra oraz wyszukiwaniem nieznanych produktów online.
- Wydawanie części z magazynu bezpośrednio do aktywnego zlecenia z automatycznym kosztem i ceną sprzedaży.
- Terminarz ostrzega o kolizjach wizyt i wymaga świadomego potwierdzenia nakładającego się terminu.

### Poprawki

- Usunięcie pozycji zlecenia powiązanej z magazynem automatycznie zwraca wydaną ilość na stan.
- Powiązanie pozycji zlecenia z kartą magazynową jest zachowywane podczas synchronizacji między urządzeniami.
- Przed migracją bazy do schematu `4` aplikacja automatycznie tworzy kopię bezpieczeństwa.

## 1.0.4 — 2026-09-10

### Nowości

- Skaner Zebra działa globalnie niezależnie od aktualnie otwartej zakładki.
- Poprawny skan VIN lub AZTEC automatycznie otwiera Szybkie przyjęcie i uzupełnia dane klienta oraz pojazdu.

### Poprawki

- Długi ciąg AZTEC nie pozostaje już wpisany w aktywnym polu formularza.
- Nierozpoznany skan jest zachowywany diagnostycznie i pokazuje czytelny komunikat bez niszczenia wpisanych danych.

## 1.0.3 — 2026-09-10

### Poprawki

- Adres publicznego repozytorium aktualizacji `endiszyd-rgb/Autologika-OS` jest zapisany bezpośrednio w module aktualizatora.
- Aplikacja nie zależy już od usuwanej podczas pakowania sekcji `build.publish` i jawnie konfiguruje źródło GitHub Releases.

## 1.0.2 — 2026-09-10

### Poprawki

- Autofill z kodu AZTEC dopasowuje markę i model z dowodu rejestracyjnego do wartości katalogowych niezależnie od wielkości liter i znaków diakrytycznych.
- Marki i modele spoza katalogu pozostają widoczne jako dane wpisane ręcznie.

## 1.0.1 — 2026-09-10

### Nowości

- Nowe logo AutoLogika jako ikona programu, znak w menu oraz animowany ekran startowy.
- Dekoder kodów AZTEC z polskich dowodów rejestracyjnych dla skanerów Zebra USB HID i CoreScanner/SNAPI.
- Automatyczne uzupełnianie rejestracji, VIN-u, marki, modelu, roku, silnika, mocy oraz danych posiadacza w Szybkim przyjęciu.
- Edycja i bezpieczne usuwanie klientów, pojazdów oraz aktywnych i archiwalnych zleceń.

### Poprawki

- Powiązano płatności, rentowność, akceptacje, checklistę wydania i zamknięcie zlecenia.
- Dodano kaskadowy wybór prac i procedur oraz tworzenie własnych pozycji naprawy.
- Rozbudowano Terminarz i obsługę wizyt przechodzących przez północ.

## 1.0.0 — 2026-09-09

### Nowości

- Pierwsza instalowalna wersja Autologika OS dla Windows 10/11 x64.
- Instalator NSIS, stała tożsamość `pl.autologika.os` i aktualizacje przez GitHub Releases.
- Widok **Ustawienia → Aktualizacje** z kanałem stabilnym i beta, informacją o wersji, postępem pobierania oraz release notes.
- Połączone etapy zlecenia: wycena z akceptacją, płatność z wynikiem oraz QC z wydaniem.
- Katalog 618 wariantów prac, szablony procedur, Vehicle Intelligence i dokumentacja techniczna.

### Poprawki

- Naprawiono atomowe zamykanie zlecenia i automatyczną checklistę wydania.
- Zwiększono kontrast oraz czytelność zakładek i formularzy.
- Utwardzono dopasowanie akceptacji kosztorysu do konkretnego zlecenia i wersji wyceny.

### Dane / migracje

- Dane pozostają w trwałym katalogu Electron `userData`, poza katalogiem instalacyjnym.
- Wprowadzono wersję schematu SQLite oraz idempotentną migrację schematu `1`.
- Przed migracją istniejącej bazy i przed instalacją aktualizacji powstaje backup wraz z manifestem JSON.

## Historia rozwoju przed 1.0.0

Wersje `0.20.x–0.40.3` były wydaniami developerskimi uruchamianymi z kodu źródłowego. Wprowadziły między innymi tryb offline, synchronizację Supabase, radar warsztatu, Workflow, katalog pojazdów, wyceny, procedury, płatności, archiwum zleceń oraz moduł dokumentacji technicznej.
