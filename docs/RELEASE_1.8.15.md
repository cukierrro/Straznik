# Wydanie 1.8.15 — „W skrócie” na karcie obiektu, podział licznika, próg powiatu na widoku

versionCode 146, versionName 1.8.15. 29 listopada 2026. Wspólny numer dla Androida i iPhone'a.

<!-- zmiany -->
- Karta drona lub rakiety zaczyna się od jednego zdania zwykłym językiem: jak daleko jest obiekt od Twojego miejsca zapisanego z GPS albo od granicy i czy leci w tę stronę.
- Dotknięcie licznika u góry pokazuje podział: drony BpSP (w tym odrzutowe), rozpoznawcze, rakiety manewrujące, balistyczne i bomby KAB, a także ile dronów FPV jest na mapie poza licznikiem.
- Powiat ma żółty od 2,5 pkt, województwo od 2 pkt. Karta powiatu, pigułka „mój region”, panel Sygnały i legenda podają teraz próg powiatu.
- Historia pokazuje punkty powiatów także poniżej progu — dla chwil od 28 listopada 2026.
<!-- /zmiany -->

Dwie pierwsze zmiany to pomysły widzów z komentarzy pod codziennym raportem z 28 listopada. Dziękujemy.

## „W skrócie” na karcie obiektu

Karta drona czy rakiety była pełna danych technicznych — położenie, wiarygodność, „±7 km”, kurs w stopniach. Teraz na samej górze, nad zdjęciem, stoi jedno zdanie, np. „W skrócie: Dron / BpSP jest ok. 70 km od miejsca „Dom”, obecny kurs nie prowadzi w stronę tego miejsca.”

Zdanie składa się wyłącznie z tego, co karta już liczy, więc nie może powiedzieć niczego innego niż reszta karty:

- Gdy masz miejsce zapisane z pozycją z GPS (Moje miejsca → „Pobierz pozycję jeden raz”), mówi o najbliższym takim miejscu — z tym samym czasem dolotu co sekcja „Do zapisanych dokładnych lokalizacji”.
- Bez takiego miejsca podaje odległość od granicy i ocenę kursu jak reszta karty.
- Gdy kurs jest nieznany (także gdy zgłoszenie podaje tylko cel) albo pozycja jest przybliżona, mówi to wprost. Nigdy nie twierdzi wtedy, że obiekt nie leci w Twoją stronę — fałszywe uspokojenie byłoby gorsze niż jego brak.
- Gdy obiekt leci w stronę Polski, ale nie w stronę Twojego miejsca, zdanie mówi obie rzeczy.
- Przy meldunku starszym niż 15 minut dopisuje jego wiek.

## Licznik: podział na typy

Liczby u góry (drony | rakiety) się nie zmieniają. Okno po dotknięciu pokazywało dotąd dwie grupy ze stałym opisem — teraz rozbija je na typy, które rozróżnia aplikacja: drony BpSP, w tym odrzutowe, i rozpoznawcze; rakiety manewrujące, balistyczne i bomby szybujące KAB. Sumy zgadzają się z liczbami u góry.

Zwykłych Shahedów nie da się pokazać osobno: źródło podaje je razem z innymi dronami jako BpSP (przez 30 dni do 28 listopada: 47 260 obiektów BpSP, ani jednego oznaczonego jako Shahed). Odrzutowe wyróżniamy, gdy źródło tak je opisze — tylko na żywo, bo historia tej informacji nie zapisuje.

Zamiast zdania „Nie liczymy…” okno podaje, ile jest na mapie poza liczbami u góry: dronów FPV przy linii frontu oraz samolotów i obiektów bez określonego rodzaju.

## Próg powiatu na widoku

28 listopada, w czasie nalotu, powiat hrubieszowski miał 2,0 pkt i napis „poniżej progu”, a linijkę niżej województwo lubelskie z tymi samymi 2,0 pkt było „PODWYŻSZONA UWAGA”. To nie błąd: powiat ma żółty od 2,5 pkt (kalibracja z 18 listopada — przy tym progu żółty zapalał się przed każdym z 7 prawdziwych zbliżeń, a Lublin miał 5 żółtych zamiast 37 w 26 dni), województwo od 2 pkt. Ale tego nigdzie nie było widać.

Teraz karta powiatu pisze „poniżej progu powiatu (2,5) · 2,0 pkt”, pigułka „mój region” — „2,0/2,5 pkt”, panel „Twoje powiaty” — „poniżej progu (2,5)”, a legenda ma wiersz o progu powiatu. Na stronie straznik.eu działa to od 28 listopada.

## Historia: punkty powiatów

Serwer zapisuje co minutę stan do historii 12 h. Dotąd zapisywał tylko powiaty z alarmem — w historii karta powiatu bez alarmu mówiła „brak alarmu” bez liczby, a bryła leżała płasko, choć na żywo powiat miał np. 2,0 pkt. Od 28 listopada 2026, 22:46, zapis niesie też punkty poniżej progu. Historia na mapie, w karcie i w panelu pokazuje je tak samo jak widok na żywo. Chwile zapisane wcześniej zostają bez punktów — serwer ich wtedy nie zapisywał. Paczka historii, którą telefon pobiera przy wejściu w Historię, rośnie w czasie nalotu o kilkadziesiąt do ok. 250 KB; w spokojne dni prawie wcale.

Aplikacja nagrywa też własną historię między pobraniami paczki — teraz z punktami powiatów, tak jak serwer.

## Mapa bez zbędnego rysowania

Każdy nowy stan z serwera (co kilka sekund) wgrywał do mapy siedem warstw obiektów i ustawiał stan setek powiatów i województw, nawet gdy nic się nie zmieniło — a każde takie wgranie to przerysowanie mapy. Teraz aplikacja wgrywa tylko to, co się zmieniło. Wygląd jest ten sam: na odtworzeniu nalotu z 20 listopada stan mapy wyszedł identyczny, a zbędnych ustawień zamiast ok. 950 na minutę było zero.

## Android: aktualizator

Aktualizator pobiera nowy plik APK tylko do rozmiaru podanego przez serwer (z zapasem 1 MB) i sprawdza go przed pobraniem. Poprawka z przeglądu bezpieczeństwa z 26 listopada. iPhone'a nie dotyczy — tam aktualizuje App Store.

## Strona straznik.eu: lekki tryb

Na stronie od 28 listopada działa lekki tryb dla telewizorów i słabszych komputerów: płaska mapa z województwami, ikony bez płynnego przejazdu, stały pierścień zamiast pulsowania. W przeglądarkach telewizorów włącza się sam; ręcznie w Ustawieniach → Mapa albo adresem straznik.eu/?lekki=1. W aplikacji tej opcji nie ma.

## GROTA

Bez zmian. Wykaz punktów schronienia PSP z 23 listopada (88 913 punktów) jest nowszy niż ten, który PSP publikuje dziś — źródło wróciło do wersji z 10 listopada (88 218). Przebudowa byłaby krokiem wstecz.
