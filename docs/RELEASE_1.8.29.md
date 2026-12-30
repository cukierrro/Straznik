# Wydanie 1.8.29 — krótszy baner MiG-31K, historia w pionie bez skoków, zapas NEPTUN-a z kartą obiektu

versionCode 160, versionName 1.8.29. 30 grudnia 2026.

<!-- zmiany -->
- Komunikat o starcie MiG-31K: krótki baner, pełny opis po dotknięciu, ✕ i dotknięcie mapy chowają go do następnego komunikatu.
- Historia w pionie: znak poziomu Twojego regionu jako kwadrat pod ⓘ, rozwijany dotknięciem; pasek historii nie podskakuje.
- Mapa z daleka: strzałka kursu trzyma się tuż przy ikonie drona.
- iPhone: machnięcie od dolnej krawędzi do ekranu głównego nie przewija mapy.
- Zapas NEPTUN-a: karta obiektu po dotknięciu ikony; żółty dla rakiet na obwód lwowski, wołyński albo zakarpacki bez nazwy miejscowości; Kindżał, Iskander-M i Cyrkon rozpoznawane jako rakiety balistyczne; powiadomienie o takim meldunku w języku aplikacji.
<!-- /zmiany -->

## Komunikat o starcie MiG-31K

Zgłoszenie z 30 grudnia 2026 (Motorola Edge 50 fusion): przy starcie MiG-31K z opisem „monitoring, nie alarm” baner nad mapą
zawijał się w osiem linii i zasłaniał pół ekranu, bez przycisku zamknięcia. Teraz baner ma nagłówek („Start MiG-31K — monitoring,
nie alarm · od 13:29”) i jedną krótką linię „Pozycja nieznana, nie ma go na mapie · dla Polski 0 pkt”. Pełny opis otwiera dotknięcie
banera. Przycisk ✕ albo dotknięcie mapy obok chowa baner do następnego komunikatu (nowy start albo inna godzina). W historii zamiast
banera jest, jak dotąd, plakietka „● MiG-31K ⓘ” w nagłówku paska. Sprawdzone dotykiem na emulatorze.

## Historia w pionie

Zgłoszenie z 30 grudnia 2026: w historii w pionie plakietka powiatu pod paskiem miała raz dwie linie (WYSOKI PRIORYTET), raz jedną,
więc cały pasek historii podnosił się i opadał pod palcem przy przewijaniu. Teraz w nowym wyglądzie na telefonie w pionie plakietka
jest kwadratowym znakiem poziomu po lewej stronie mapy, pod ⓘ — tak jak w poziomie od 1.8.26. Dotknięcie rozwija ją w jednej linii
(ze strzałkami ‹ › przy kilku powiatach), « albo 8 sekund zwija, a dotknięcie treści otwiera kartę powiatu. Klasyczny wygląd i komputer
bez zmian.

## Strzałki kierunku z daleka

Zgłoszenie z 29 grudnia 2026: przy widoku całej Europy strzałka kursu stała obok drona, czasem w pół drogi do sąsiedniej ikony.
Strzałka krążyła w odległości liczonej tak, by omijać plakietkę „!”, a przy małych ikonach ta odległość była większa od samej ikony.
Teraz przy widoku kraju strzałka krąży tuż przy sylwetce, a plakietka „!” leży nad nią. Z bliska bez zmian.

## iPhone: gest powrotu do ekranu głównego

Zgłoszenie z 30 grudnia 2026: machnięcie od dolnej krawędzi do ekranu głównego przewijało mapę. Teraz przezroczysty pas o wysokości
wcięcia u dołu ekranu przejmuje ten dotyk. Dotyczy tylko iPhone'a; sprawdzenie na prawdziwym telefonie w TestFlight.

## Zapas NEPTUN-a

Przy pierwszej prawdziwej awarii NEPTUN-a, 30 grudnia 2026 rano, ikony z zapasu na mapie były szare i nie reagowały na dotknięcie,
a meldunek Sił Powietrznych „Балістичні ракети на Львівщину” (bez miejscowości) i „Кинджал Львівщина!” zapas pominął.

- Ikony z zapasu otwierają kartę meldunku: rodzaj obiektu, miejsce z niepewnością, kanał, godzina i zdanie, że zapas sam nigdy nie daje
  czerwonego. Dotknięcie ikony nie otwiera już karty rejonu pod nią.
- Meldunek o rakietach lecących na obwód lwowski, wołyński albo zakarpacki bez nazwy miejscowości daje żółty województwom, z którymi
  obwód graniczy (lwowski: lubelskie i podkarpackie; wołyński: lubelskie; zakarpacki: podkarpackie), i powiatom do 80 km od obwodu,
  na 12 minut. Tylko w czasie awarii NEPTUN-a, tylko z kanałów reguły i nigdy czerwony. Wyłącznik na serwerze:
  `STRAZNIK_ZAPAS_RAKIETY_OBWOD=0`.
- Kindżał, Iskander-M i Cyrkon są rozpoznawane jak rakieta balistyczna.
- Powiadomienie o takim meldunku przychodzi w języku aplikacji z nazwą obwodu (telefon składa nagłówek z szablonu; starsza aplikacja
  pokaże polski nagłówek).
- Kanały zapasu po ocenie na źródłach oficjalnych z 8 dni grudnia: kanał, którego co dziewiąty wpis przeczył źródłom oficjalnym,
  usunięty z mapy rezerwowej; dwa dokładne, ale wolniejsze kanały liczą się tylko jako drugie potwierdzenie czerwonego zapisywanego
  w tle (bez wpływu na alarmy).

Zmiany w zapasie działają po wdrożeniu serwera; nie zależą od wersji aplikacji poza tłumaczeniem powiadomienia.

<!-- w-play -->
