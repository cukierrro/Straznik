# Wydanie 1.8.17 — nowy wykaz GROTY, poprawka wykresu 12 h w historii

versionCode 148, versionName 1.8.17. 30 listopada 2026. Wspólny numer dla Androida i iPhone'a.

<!-- zmiany -->
- GROTA: wykaz punktów schronienia PSP z 30 listopada 2026 — 89 157 punktów.
- Poprawka: wykres „Drony i rakiety · 12 h” zostawiony rozwinięty był po ponownym wejściu w historię pusty, dopóki się go nie zwinęło i nie rozwinęło. Teraz rysuje się od razu.
<!-- /zmiany -->

Dziękujemy za zgłoszenie błędu wykresu w wiadomości na X.

## GROTA: wykaz PSP z 30 listopada 2026

Paczka z wykazu punktów schronienia PSP z 30 listopada 2026: 89 157 punktów (było 88 913) i 123 przeniesienia (było 113). Wobec paczki z 23 listopada doszły 832 punkty, ubyło 588, zmieniło się 522. Ubytki to korekty PSP, nie błąd pobrania: wszystkie 226 skreśleń w warmińsko-mazurskim i 58 w małopolskim dotyczą rekordów, które były w wykazie od 14 września. Dwa punkty w Lubinie miały dotąd współrzędne pod Lublinem; źródło je poprawiło i teraz stoją w Lubinie. Kto ma zapisany punkt, którego dotyczy jedno z nowych przeniesień, zobaczy ostrzeżenie „Zmienił się wykaz PSP”.

Instrukcja GROTY (PL/EN/UK) podaje nową datę i liczbę punktów. Zrzuty filtrów, zakładki Zasady i ostrzeżenia o zmianie wykazu odświeżono 30 listopada 2026.

## Wykres 12 h: co się działo

Wykres 12 godzin nad suwakiem historii można zwinąć do jednego wiersza albo rozwinąć; aplikacja zapamiętuje ten wybór. Kto zostawił go rozwiniętego, wyszedł z historii i wszedł do niej ponownie, widział pustą ramkę wykresu. Pomagało dopiero zwinięcie i rozwinięcie.

Przyczyna: przy wejściu w historię wykres był rysowany, zanim pasek historii pojawił się na ekranie. Ukryty pasek ma szerokość zero, więc rysunek przepadał. Zwinięty wykres tego nie miał, bo przy rozwinięciu rysuje się na nowo.

## Wykres 12 h: poprawka

- Wykres rysuje się po pokazaniu paska historii.
- Dodatkowo rysuje się na nowo za każdym razem, gdy zmieni szerokość, np. po obróceniu telefonu.

Strona straznik.eu ma tę poprawkę od 29 listopada 2026 wieczorem. Aplikacje dostają ją z tym wydaniem, bo mają stronę wbudowaną.

Odtworzone przed poprawką w przeglądarce w wąskim widoku telefonu: pusty rysunek przy zapamiętanym rozwinięciu. Po poprawce wykres rysuje się od razu. Test `test_licznik_dronow.cjs` pada na starym kodzie.
