# Wydanie 1.8.16 — poprawka karty województwa w panelu Sygnały

versionCode 147, versionName 1.8.16. 29 listopada 2026. Wspólny numer dla Androida i iPhone'a.

<!-- zmiany -->
- Poprawka: dotknięcie województwa przy panelu Sygnały ustawionym na „Powiaty” pokazywało kartę województwa przesuniętą i uciętą, bez możliwości przewinięcia ani dotknięcia. Teraz panel sam przechodzi na stronę „Województwa” i karta otwiera się cała.
<!-- /zmiany -->

Dziękujemy za zgłoszenie mailem ze zrzutem ekranu.

## Co się działo

Od 1.8.12 panel Sygnały ma dwie strony: „Powiaty” i „Województwa”. Karty województw leżą na drugiej z nich. Dotknięcie województwa — na mapie w widoku województw, w pigułce „mój region”, przyciskiem „Województwo: …” w karcie strefy PAŻP albo „Sygnały województwa” w karcie powiatu — otwierało kartę i przewijało do niej panel. Gdy panel stał akurat na stronie „Powiaty”, przewinięcie trafiało w ukrytą stronę: obszar stron przesuwał się w bok, a zakładka, wysokość panelu i blokada dotyku zostawały ze strony „Powiaty”. Karta wychodziła ucięta z prawej i z dołu, nie dało się jej przewinąć ani dotknąć, a przesunięcie palcem tego nie cofało — pomagało dopiero ponowne uruchomienie aplikacji.

Błąd dotyczył każdego, kto miał panel na stronie „Powiaty” — przy mapie powiatów to strona domyślna. Kto wcześniej przełączył panel na „Województwa”, nie widział go wcale. Działo się tak na telefonach, tabletach (węższych niż ok. 1100 px) i na stronie straznik.eu.

## Poprawka

- Dotknięcie województwa najpierw przełącza panel na stronę „Województwa”, a dopiero potem przewija do karty. Wybór strony nie jest przy tym zapisywany — po ponownym uruchomieniu aplikacji panel otwiera się na stronie wybranej ręcznie.
- Obszaru stron nie da się już przesunąć w bok przewijaniem; strony przełącza wyłącznie zakładka, strzałka albo gest.

Odtworzone przed poprawką na emulatorze Pixel 7 z wydanym 1.8.15 i na straznik.eu; po poprawce sprawdzone w przeglądarce w wąskim widoku telefonu, także z symulacją starszego WebView (bez `overflow: clip`).
