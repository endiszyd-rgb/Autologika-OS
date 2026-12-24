# RV-RESTORE-ORDER-TABS-20261220: pasek Centrum zlecenia 1.1.26

Recenzent: Claude, 2026-12-25. Wynik: **POPRAWNY**. Kod main 71c78fa, Electron pod Xvfb, dane syntetyczne.

- Grupy, kolejność i nazwy identyczne z v1.1.24 (porównanie `tabGroups` i `tabs`).
- 390, 430, 768, 1100 i 1500 px: 15 z 15 sekcji dostępnych i niepustych, bez ucięć, bez przewijania w bok, kontrast napisów co najmniej 4,5.
- Zawsze aktywna dokładnie jedna kategoria i jedna sekcja. Klawiatura: Tab, Enter, strzałki, Home i End działają.
- 0 błędów w konsoli.

Uwagi bez zmian w kodzie (P3, decyzja Andreasa; tak samo było w 1.1.24):
1. NAPRAWA otwiera sekcję „Diagnostyka”, choć pierwsza na liście jest „Zakres napraw”.
2. Na telefonie pasek zajmuje 225–270 px, czyli do 33% ekranu, napisy kategorii mają 11 px.

Niesprawdzone: fizyczny iPhone i Safari, przejścia z podpowiedzi następnego kroku.
