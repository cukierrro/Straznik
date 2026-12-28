# Wydanie 1.8.27 — kopia ustawień w pliku, nowy wykaz PSP, poprawki historii w poziomie

versionCode 158, versionName 1.8.27. 28 grudnia 2026.

<!-- zmiany -->
- Kopia ustawień w pliku: Moje miejsca, ustawienia alarmów, języka, tekstu i mapy oraz GROTA — na zmianę telefonu, bez kont i bez serwera.
- GROTA: wykaz PSP z 28 grudnia 2026, 90 110 punktów; bez 37 punktów ze współrzędnymi daleko poza województwem z adresu; świeże rodzaje budynków.
- Historia w poziomie: plakietkę poziomu zwija znak «, a strzałki przełączają powiaty z wybranej chwili.
- Historia w poziomie: drugie dotknięcie ☰ zamyka menu.
- Mapa przy największym oddaleniu: znaczniki maleją płynnie i nie wychodzą poza obszar meldunku.
<!-- /zmiany -->

## Kopia ustawień w pliku

Zgłoszenie z grudnia 2026: przy zmianie telefonu przepadały zapisane miejsca i ustawienia alarmu, a odtworzenie ośmiu miejsc
i trybu czerwonego zajmowało czas. Menu → Ustawienia → Język, tekst i wersja ma teraz dwa przyciski:

- **Zapisz ustawienia do pliku** — przed zapisem okno mówi, co jest w pliku, i że nie należy go nikomu wysyłać. W pliku są Moje
  miejsca (nazwy, województwa, powiaty, położenia), ustawienia alarmów (tryb czerwonego, poziom żółtego, syrena, latarka, pełna
  głośność, godziny ciszy), język, wielkość tekstu i ustawienia mapy, a w aplikacji także miejsca i notatki GROTY. Nagrane trasy
  GPS z GROTY trafiają do pliku tylko po zaznaczeniu pola. Na Androidzie są dwie drogi: „Udostępnij” (Dysk, e-mail do siebie)
  i „Zapisz w telefonie” (systemowe „Zapisz jako”, np. Pobrane — bez konta Google, także na telefonach bez usług Google).
  Na stronie plik trafia do pobranych.
- **Wczytaj ustawienia z pliku** — najpierw podgląd, co zostanie zastąpione, potem zapis, ustawienia alarmu przekazane do części
  natywnej z potwierdzeniem, zapis telefonu na alarmy dla wczytanych miejsc i ponowne uruchomienie.

Plik jest sprawdzany w całości: ponad 2 MB, nieznane pole, inna wersja formatu albo błędne miejsce — nic nie zostaje zmienione.
W pliku nie ma danych technicznych ani przełącznika alarmów na tym telefonie; zgody systemowe trzeba nadać na nowym telefonie od nowa.
Nic nie trafia na serwer Strażnika.

## GROTA — wykaz PSP z 28 grudnia 2026

- 90 110 punktów (w wykazie 90 147). 37 punktów, których współrzędne wskazują miejsce ponad 5 km poza województwem z adresu
  (od 14 do 380 km), nie jest pokazywanych. Kto miał taki punkt zapisany jako schronienie, widzi osobne wyjaśnienie, a zapis
  zostaje — decyzja należy do użytkownika.
- Rodzaje budynków z OpenStreetMap policzone od nowa (dotąd z 20 września): bez rodzaju 888 punktów zamiast 10 294.
- Punkt w Bielsku-Białej, który od wykazu z 14 września stał w złym miejscu, jest poprawiony.

## Historia na telefonie w poziomie

Uwagi z 28 grudnia 2026:

- Rozwiniętą plakietkę poziomu dało się zwinąć tylko czekając 8 sekund. Teraz zwija ją znak « na prawym końcu albo ponowne
  dotknięcie znaku poziomu; dotknięcie treści otwiera kartę powiatu i zwija plakietkę.
- Strzałki ‹ › w rozwiniętej plakietce nie działały w historii, a plakietka pokazywała ostatni stan na żywo zamiast wybranej chwili.
  Teraz pokazuje powiaty z wybranej chwili i strzałki je przełączają.
- Drugie dotknięcie ☰ (już jako ×) otwierało menu ponownie zamiast je zamknąć.

## Mapa przy największym oddaleniu

Przy całej Europie na ekranie znaczniki obiektów miały stałą wielkość i wystawały poza obszar meldunku — nad Ukrainą zlewały się
w plamę, a część wyglądała, jakby była nad Rosją albo nad morzem. Poniżej przybliżenia 3,2 znaczniki maleją płynnie szybciej niż
mapa; od przybliżenia 4 bez zmian.

<!-- w-play -->
