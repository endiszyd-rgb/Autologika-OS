# Parowanie AutoLogiki z JARVIS-em

Domyślnie wyłączone. Bez kliknięcia właściciela nie ma pliku, tabel ani otwartego portu. Kod: `electron/bridge/host.cjs`, `certificate.cjs`, ekran: `src/jarvis-bridge-panel.jsx`. Uzupełnia [contract-v1.md](contract-v1.md); pliku OpenAPI nie zmienia.

## Kroki właściciela

1. AutoLogika → Ustawienia → Połączenie z JARVIS-em → „Połącz JARVIS-a” → „Kopiuj kod”. Kod działa 10 minut.
2. JARVIS → Ustawienia → AutoLogika → wklej kod.
3. AutoLogika pokazuje urządzenie i odcisk. Ten sam odcisk ma być widoczny w JARVIS-ie. Dopiero „połącz” daje dostęp.
4. „Odłącz JARVIS-a” działa od razu: odbiera dostęp i zamyka port, a potem zapisuje to na dysku. Gdy zapis się nie uda, program ponawia go sam i pokazuje komunikat; zamknięty przed zapisem wczytałby po starcie stary stan.

Zapis po samym „tak” jest osobną zgodą, domyślnie wyłączoną. Bez niej AutoLogika przyjmuje tylko potwierdzenia z kanału `panel`.

## Protokół

Kod: `JARVIS1-` + base64url z JSON `{a: adresy https, f: SHA-256 certyfikatu (DER), c: jednorazowy kod 128 bitów}`.

`POST /bridge/v1/pair` (bez Bearer):

```
{contract_version, code, kid, owner_public_key, key_sha256, device_label}
202 {state:"WAITING"}
200 {state:"PAIRED", principal_id, owner_id, workshop_id, provider_id, scopes, channels}
```

| Błąd | Znaczenie |
|---|---|
| 401 `UNAUTHENTICATED` | zły albo wygasły kod |
| 403 `FORBIDDEN` | właściciel odrzucił |
| 409 `IDENTITY_CONFLICT` | kodu używa już inne urządzenie |
| 400 `INVALID_INPUT` | złe dane |
| 429 `RATE_LIMITED` | 10 nieudanych prób na minutę z adresu |

Ponowienie tego samego żądania jest bezpieczne. `GET /bridge/v1/pairing` (Bearer) zwraca obiekt `PAIRED` z aktualnymi `channels`.

- Klucz urządzenia i prywatny klucz podpisu powstają w JARVIS-ie i go nie opuszczają. AutoLogika dostaje skrót SHA-256 i klucz publiczny.
- Odcisk do porównania: pierwsze 12 znaków szesnastkowych `sha256(owner_public_key + "." + key_sha256)`.
- Zawsze HTTPS, port 8788, certyfikat własny. JARVIS ufa tylko certyfikatowi o odcisku z kodu. Każde parowanie tworzy nowy certyfikat.
- W kodzie są tylko adresy sieci prywatnej i Tailscale; JARVIS pomija inne.
- Najwyżej 10 połączeń naraz z jednego adresu (50 łącznie), 5 s na uzgodnienie TLS.
- JARVIS sam odbiera zgodę także przy zamkniętych ustawieniach. Gdy kod już wygasł, sprawdza `GET /bridge/v1/pairing` własnym kluczem.
- Gdy połączenie nie działa (np. zajęty port), ekran ma „Spróbuj ponownie”. Po nieudanej aktualizacji wraca samo.

## Stan i kopie

`jarvis-bridge.json` leży w folderze danych programu, nie w bazie, więc nie trafia do chmury. Klucz TLS jest zaszyfrowany systemem (`safeStorage`). Po odtworzeniu starszej kopii bazy (inny znak w `sync_meta` albo mniej zapisanych przyjęć) Bridge odpowiada `RECOVERY_REQUIRED`, aż właściciel potwierdzi, że sprawdził dane.

## Ograniczenia

- Jedno urządzenie naraz.
- JARVIS szyfruje klucze połączenia, więc sama jego baza ani kopia nie wystarczą do połączenia. Nie chroni to przed programem na tym samym koncie Windows ani przed kimś, kto ma całą kartę Raspberry. Po zgubieniu komputera albo karty odłącz JARVIS-a w AutoLogice.
- Nowe zlecenie dostaje kwoty domyślne formularza: limit diagnostyki 350 zł i stawkę z cennika.
- Nie sprawdzono na prawdziwej bazie, z synchronizacją Supabase ani przez zaporę między dwoma komputerami.
