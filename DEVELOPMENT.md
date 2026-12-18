# Rozwój AutoLogika OS

[Uruchomienie ze źródeł](README.md#uruchomienie-ze-źródeł) wymaga Node.js 22 LTS. Numer wersji odczytasz z [package.json](package.json). Stan zadań i rezerwacje są na [gałęzi ai/workflow-state](https://github.com/endiszyd-rgb/Autologika-OS/tree/ai/workflow-state/.ai).

## Gdzie zmieniać interfejs

| Obszar | Pliki |
| --- | --- |
| Nawigacja, przyjęcie, Centrum zlecenia | [src/main.jsx](src/main.jsx) |
| Pulpit Hala i przycisk skanowania dostawy | [HalaPage.jsx](src/hala/HalaPage.jsx) |
| Workshop LIVE | [operations-screens.jsx](src/operations-screens.jsx) |
| Podgląd zlecenia, karta pojazdu, finanse | [order-hub.jsx](src/order-hub.jsx), [model](src/order-hub-model.mjs), [style](src/order-hub.css) |
| Dostawa i kontrola pozycji | [Widok PC](src/delivery-document-import.jsx), [widok PWA](src/platform/pwa-delivery-review.jsx), [wspólne reguły](shared/delivery-review.cjs) |
| Dostęp do danych | [Electron](electron/main.cjs), [preload](electron/preload.cjs), [PWA](src/platform/pwa-api.js) |

## Sprawdzenie zmian

Na Windows uruchom w katalogu projektu po instalacji zależności.

```powershell
npm.cmd test
npm.cmd run build
node scripts/check-pwa-build.mjs
npm.cmd run test:layout
npm.cmd run test:ui
```

Skrypty testów interfejsu korzystają z osobnych profili Electron. Zrzuty i wyniki zapisują w `artifacts/`. Po zmianach widoku dostawy sprawdź też anulowanie i potwierdzenie importu na danych syntetycznych.

```powershell
node scripts/run-electron-smoke.cjs delivery-ui-smoke.cjs
```

Przed wdrożeniem sprawdź [konfigurację PWA](PWA_DEPLOYMENT.md), [aktualizację Windows](RELEASE_TEST.md) i [procedurę wydania](RELEASE_GUIDE.md). Do prób synchronizacji używaj testowego konta i fikcyjnych rekordów. Sprawdź obie strony synchronizacji, zdjęcia, usunięcia załączników i kopię zapasową. Wynik testów lokalnych nie potwierdza działania usług na produkcji.
