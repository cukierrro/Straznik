# Wydanie 1.8.20 — alarm dla Twojego miejsca, GROTA od wskazanej pozycji, nowy wykaz GROTY

versionCode 151, versionName 1.8.20. 14 grudnia 2026. Wspólny numer dla Androida i iPhone'a.

<!-- zmiany -->
- Ekran alarmu mówi, którego zapisanego miejsca dotyczy alarm („Twoje miejsce: …”), i pokazuje stan pozostałych miejsc.
- Po potwierdzeniu alarmu: „Jestem tu (…) — gdzie się schronić” albo „Jestem gdzie indziej”. GROTA szuka schronienia i liczy czas od wskazanej pozycji, a nie od województwa.
- Samolot rosyjski albo białoruski pokazany nad państwem, którego przestrzeń jest dla niego zamknięta, ma szarą ikonę i opis niepewnej pozycji.
- GROTA: wykaz punktów schronienia PSP z 14 grudnia 2026 — 89 611 punktów.
<!-- /zmiany -->

## Alarm dla miejsca, nie województwa

Zgłoszenie z 12 grudnia 2026: czerwony alarm dla powiatu chełmskiego, użytkownik w Lublinie, a GROTA po „Gdzie się schronić” pisała „nie zdążysz”. Przyczyna: GROTA porównywała pozycję z GPS z czasem dolotu do granicy całego **województwa**, czyli Lublina z dronem przy Chełmie.

Teraz:

- pod nagłówkiem alarmu jest „Twoje miejsce: …” — zapisane miejsca w powiecie z alarmem (na torze województw: w województwie) — a niżej poziom pozostałych miejsc, np. „Dom: podwyższona uwaga · Praca: podwyższona uwaga”;
- gdy miejsce z alarmem ma dokładną lokalizację, pierwszy przycisk po potwierdzeniu to „Jestem tu (Rodzice) — gdzie się schronić”: GROTA szuka od tego miejsca;
- „Jestem gdzie indziej” otwiera GROTĘ bez pozycji — wybiera się GPS, adres albo zapisane miejsce. Aplikacja sama nie sięga po GPS;
- GROTA liczy alarm dla powiatu pozycji, od której szuka (serwer podaje czas dolotu do każdego powiatu). W powiecie bez zagrożenia nie wzywa do schronienia, tylko pisze, że poziom opiera się na źródłach pośrednich;
- otwarta aplikacja na torze powiatów czeka z alarmem, aż wczyta granice powiatów, zamiast na chwilę pokazać alarm całego województwa;
- po angielsku i ukraińsku przycisk „Jestem tu (…)” nie jest już nadpisywany tekstem „Gdzie się schronić”.

Sprawdzone na emulatorze Pixel 7 (Android 14) na stanie serwera odtworzonym z 12 grudnia 2026, 21:05, w trzech językach. Te próby znalazły dwa ostatnie błędy z listy powyżej. Instrukcje Strażnika i GROTY (PL/EN/UK) oraz instrukcja dla iPhone'a mają nowe zrzuty i opis.

## Niepewna pozycja samolotu

11 grudnia 2026 rosyjski Ił-62 przez 13 minut „schodził” na mapie pod Winnicą. Przestrzeń nad Ukrainą i UE jest dla maszyn rosyjskich i białoruskich zamknięta, więc to zakłócony GPS albo błąd odbiornika. Taka maszyna nad innym państwem (Ukraina — tylko na zachód od 33° E i na północ od 46,3° N) ma teraz szarą ikonę i kółko, a karta wyjaśnia dlaczego. Punktów ani alarmów to nie zmienia. Strona działa tak od 11 grudnia; aplikacja dostaje to w tym wydaniu.

## GROTA

Wykaz punktów schronienia PSP z 14 grudnia 2026: 89 611 punktów (było 89 179). Wobec 7 grudnia: 726 nowych, 294 usunięte (korekty PSP — 283 z nich były w wykazie od 14 września), 282 zmiany adresu, położenia lub dostępności. Punkty przeniesione: 127 (było 124). Nowe w tym tygodniu to trzy punkty, którym PSP nadało nowy adres pod tym samym identyfikatorem (dwa budynki w gminie Nowe Miasto nad Wartą, jeden z gminy Manowo do Koszalina), oraz poprawka błędnych współrzędnych punktu w gminie Jedlińsk. Miejsca zapisane przy tych punktach dostaną ostrzeżenie o zmianie wykazu.

## Serwer (działa od 9–13 grudnia, bez zmian w aplikacji)

- Dziennik decyzji zapisuje powód czerwonego (alert RCB 3. stopnia, czas dolotu albo odległość) i sygnał, który go dał.
- Dwuznaczne nazwy miejscowości: homonim ważnego miasta bez współrzędnych nie daje punktu (dron nad Wołyniem 10 grudnia).
- Stara Wyżiwka dołączyła do punktów katalogowych — meldunek „na Starą Wyżiwkę” sam nie otwiera czerwonego (11 grudnia 2026).
- W trybie testowym, bez wpływu na punkty i alarmy: weryfikator punktów przy granicy (PERUN, komunikaty Sił Powietrznych ZSU, kanały), alarmy rejonów Ukrainy, rządowy system ALARM.soia (PL-CAP), jakość GPS samolotów oraz próba reguły „czerwony od miejsca drona, nie od celu”.
