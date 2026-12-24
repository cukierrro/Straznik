# Wydanie 1.8.24 — ikony do wyboru, tryb dla daltonistów, trasa do dowolnego adresu

versionCode 155, versionName 1.8.24. Data wydania: do uzupełnienia przy publikacji. Wspólny numer dla Androida i iPhone'a.

<!-- zmiany -->
- Menu → „Ikony obiektów”: 10 zestawów ikon i 10 palet kolorów do wyboru. Domyślnie zostają obecne ikony.
- Tryb dla daltonistów (Ustawienia → Mapa): poziomy alarmu, ikony, diody i banery w kolorach łatwiejszych do odróżnienia.
- GROTA: trasa z Twojej pozycji pod dowolny adres na ekranie Mapa, bez zapisywania.
- GROTA: podpowiedzi miejscowości z gminą i województwem przy wpisywaniu adresu, bez wysyłania liter z telefonu.
- Wielkość tekstu „Mniejsza”, a na stronie w małym oknie komputera napisy zmniejszają się same.
- Numer wersji od razu na starcie: w oknie „O aplikacji” i pod nagłówkiem Menu.
- W oknie „O aplikacji” przycisk instrukcji użytkownika.
- Trasy samolotów bez fałszywych prostych linii po powrocie aplikacji z tła.
- Alarm z zapasu (gdy główne źródło nie działa) przychodzi w języku aplikacji.
<!-- /zmiany -->

## Ikony obiektów do wyboru

Pomysł z 21 grudnia 2026: zamiast zmieniać ikony co wydanie — kilka gotowych zestawów do wyboru. Menu → „Ikony obiektów” (pod „Klasyczny wygląd”).

- 10 zestawów kształtów i 10 palet kolorów. Domyślnie „Obecne (bez zmian)” — nikt nie zobaczy zmiany, o którą nie prosił.
- Podgląd sześciu ikon na górze okna. Wybór zostaje na urządzeniu, a po zamknięciu okna mapa wczytuje się z nowymi ikonami.
- Ta sama grafika przy każdym przybliżeniu — zmienia się tylko rozmiar. Punkty, alarmy, groty kursu, znaki przy ikonach i grupowanie działają tak samo.
- Telefon pobiera tylko wybrany zestaw. Gdy nie uda się go wczytać w 3 sekundy, zostają obecne ikony.
- W klasycznym wyglądzie tego wiersza nie ma; klasyczny wygląd jest bez zmian.

## Tryb dla daltonistów

Sugestia czytelnika z 19 grudnia 2026. Ustawienia → Mapa → „Tryb dla daltonistów”; ten sam przełącznik jest w oknie „Ikony obiektów”. Działa w obu wyglądach, domyślnie wyłączony.

- Czerwony jest ciemniejszym cynobrem, żółty jasnym żółtym — poziomy różnią się też jasnością, nie samą barwą.
- Zmienia bryły i legendę, alarmy w Ukrainie, sąsiadów, puls, obce maszyny, obwody, oś czasu w Historii, napisy w kartach, groty i plakietki obiektów, kolory typów w klasycznym wyglądzie, diody źródeł (błąd to kwadrat) i banery.
- Kolory dobrano symulacją protanopii, deuteranopii i tritanopii: najmniejsza różnica między poziomami spokojny / żółty / czerwony wzrosła z ΔE 37 do 53–57. Nie zastępuje to oceny osób z zaburzeniami widzenia barw — uwagi mile widziane.

## GROTA: trasa do dowolnego adresu i podpowiedzi

Prośba z 21 grudnia 2026.

- Ekran Mapa → „Trasa do adresu”: trasa z Twojej pozycji pod wpisany adres, z odległością i czasem dojścia. To zwykłe sprawdzenie — nic się nie zapisuje i nie zmienia alarmów.
- W każdym polu adresu (TERAZ, Miejsca, umówione miejsce, trasa do adresu) podczas pisania pojawiają się miejscowości z gminą i województwem. Można pisać bez przecinków i w dowolnej kolejności: „Lublin Narutowicza 5” albo „Narutowicza 5 Lublin”.
- Podpowiedzi pochodzą ze spisu w telefonie — wpisywane litery nie wychodzą z telefonu. Ulica i numer idą do wyszukiwarki GUGiK dopiero po „Szukaj”, jak dotąd. Kodu pocztowego spis nie zna.

## Małe okna i wielkość tekstu

Zgłoszenie z 21 grudnia 2026: na laptopie z podzielonym ekranem napisy zasłaniały dużą część mapy.

- Nowa wielkość tekstu „Mniejsza” (Ustawienia → Język, tekst i wersja), także na stronie.
- Na stronie w przeglądarce na komputerze, dopóki nikt nie wybierze wielkości, w oknie niższym niż 700 albo węższym niż 760 punktów napisy są „Mniejsze” same. Telefony i aplikacja bez zmian.
- Gdy mała karta obiektu zasłoniłaby dotknięty obiekt, mapa przesuwa się raz nad kartę albo obok niej. W oknie 683 × 560 widoczna część mapy z otwartą kartą wzrosła z 60% do 63%, a obiekt nie chowa się pod kartą.

## Numer wersji na starcie

Zgłoszenie z 22 grudnia 2026: numer wersji był tylko głęboko w ustawieniach. Teraz widać go w oknie „O aplikacji”, które otwiera się przy pierwszym uruchomieniu, i pod nagłówkiem Menu.

## Przycisk instrukcji w „O aplikacji i punktacja”

Pod ostrzeżeniem jest „Instrukcja użytkownika”. Aplikacja pokazuje instrukcję swojego systemu (Android albo iPhone), strona — obie.

## Trasy samolotów

Zgłoszenie z 22 grudnia 2026: przez Królewiec biegła prosta linia, której samolot nie przeleciał. Po powrocie aplikacji z tła zostawał stary fragment śladu i łączył się z bieżącą pozycją. Teraz po przerwie dłuższej niż 3 minuty ślad zaczyna się od nowa z serwera, a odcinek dłuższy niż 60 km jest przerywany. Na stronie działa od 22 grudnia.

## Alarm z zapasu w języku aplikacji

Gdy główne źródło danych o obiektach nie działa, alarm z zapasu (kanały ukraińskie) przychodził zawsze po polsku. Teraz przychodzi w języku aplikacji, z dopiskiem „[zapas, dane przybliżone]”. Starsze wersje aplikacji pokazują polski nagłówek jak dotąd. Wymaga też zmiany na serwerze.

## Sprawdzone

- Pełny zestaw testów (249) przed zrzutami; Android składa wszystkie 33 wzorce nagłówków, w tym 5 nowych z zapasu, znak w znak jak serwer.
- Emulator Pixel 7 (Android 14), kompilacja testowa 1.8.24: okno ikon, wybór zestawu i mapa po przeładowaniu, tryb dla daltonistów w obu wyglądach, ustawienia, numer wersji, GROTA — trasa i podpowiedzi — w trzech językach. Emulator znalazł jeden błąd (polskie nazwy zestawów w EN i UK), poprawiony przed zrzutami.
- Klasyczny wygląd bez trybu dla daltonistów: niczego nie pobiera i wygląda jak w 1.8.23.
