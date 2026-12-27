# Wydanie 1.8.26 — kursor w GROCIE, historia w poziomie bez zasłaniania mapy

versionCode 157, versionName 1.8.26. 27 grudnia 2026. Szybkie wydanie po zgłoszeniach z dnia wydania 1.8.25.

<!-- zmiany -->
- GROTA: przy wpisywaniu nazwy albo adresu w Miejscach kursor nie przeskakuje już na początek, a spacja na końcu nie znika.
- Historia w poziomie: po lewej kolumna ikon — znak poziomu, ⓘ i ⚠ — rozwijanych dotknięciem zamiast pasków na mapie.
- Historia w poziomie: przyciski mapy w rzędzie pod licznikiem obiektów, niższy pasek na dole, opis chwili w jednej linii.
- Historia w poziomie: mapa nie ucieka już na południe — Polska i Ukraina stoją na środku widocznej części.
<!-- /zmiany -->

## GROTA — kursor w polach tekstowych

Zgłoszenie z 27 grudnia 2026: przy wpisywaniu nazwy albo adresu w „Moich miejscach” kursor po kilku sekundach wracał na początek,
a w polu „Nazwa” znikała spacja na końcu. Przyczyną było przerysowanie panelu GROTY przy każdej aktualizacji stanu alarmu, czyli co
kilka sekund. Wpisany tekst, położenie kursora i zaznaczenie zostają teraz na miejscu. Poprawka dotyczy wszystkich pól tekstowych
GROTY: nazwy, adresu, notatek i wyszukiwarki w Zasadach.

## Historia na telefonie w poziomie

Uwagi z 27 grudnia 2026 po pierwszym dniu z 1.8.25: paski u góry zajmowały za dużo miejsca, licznik obiektów nachodził na przyciski
mapy, a mapa potrafiła stanąć tak, że Polska była pod górną krawędzią ekranu.

- Po lewej stronie mapy jest kolumna trzech ikon: znak poziomu Twojego regionu, ⓘ ze źródłami mapy i ⚠ z ostrzeżeniem, że Strażnik
  jest źródłem nieoficjalnym. Dotknięcie znaku rozwija plakietkę poziomu w jednej linii (zwija się po 8 sekundach albo po ponownym
  dotknięciu znaku), a dotknięcie ⚠ — pełne ostrzeżenie. ✕ chowa je jak dotąd, do następnego alarmu.
- Przyciski mapy stoją w rzędzie pod licznikiem, w prawym górnym rogu, i nic na nie nie nachodzi przy żadnej wielkości tekstu.
- Pasek na dole jest niższy: przyciski 32 px, opis chwili w jednej linii. Menu ☰ otwiera się tuż nad paskiem.
- Mapa liczyła ukryty pasek kart jako zasłonięty dół ekranu i przesuwała środek pod górną krawędź. Teraz środek mapy jest w widocznej
  części.

W pionie, na komputerze i w klasycznym wyglądzie bez zmian. Sprawdzone na emulatorze z Androidem 16 przy ekranie 2000×900 i tekście
100, 130 i 200%.

<!-- w-play -->
