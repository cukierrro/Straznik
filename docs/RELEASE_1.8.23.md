# Wydanie 1.8.23 — z ekranu czerwonego alarmu prosto do miejsca schronienia

versionCode 154, versionName 1.8.23. 21 grudnia 2026. Wspólny numer dla Androida i iPhone'a.

<!-- zmiany -->
- Czerwony alarm na zablokowanym telefonie: po „POTWIERDZAM” można od razu wybrać „Gdzie się schronić”, „Obserwuj mapę” albo „Jestem w bezpiecznym miejscu”.
- Po potwierdzeniu alarmu i przejściu do aplikacji syrena nie włącza się drugi raz.
- GROTA: wiersze na liście „Najbliższe punkty” nie nachodzą już na siebie.
- Trasy samolotów znów widać na mapie, także po dotknięciu „śledź trasę”.
- Licznik obcych maszyn stoi przy ikonie Menu także na szerokim ekranie.
- Menu: przełącznik „Klasyczny wygląd” przywraca mapę, ikony i karty sprzed wersji 1.8.22.
- Nowe ikony obiektów: każdy rodzaj ma swój wyraźny kolor.
- Każdy obiekt widać osobno, bez kropek i liczb. Grupy włącza przycisk „grupuj” na mapie.
- Nowa mapa jest spokojniejsza: nazwy miast i państw oraz granice spokojnych powiatów nie odciągają już wzroku od obiektów.
- Gdy główne źródło danych o obiektach nie działa, mapa pokazuje alarmy w Ukrainie i przybliżone kierunki lotu z kanałów ukraińskich.
- Mapa rysuje się szybciej, a dla słabszych telefonów jest „Lekki tryb”.
<!-- /zmiany -->

## Czerwony alarm na zablokowanym telefonie (Android)

Do 1.8.22 ekran mówił „przejdź do miejsca schronienia”, a po potwierdzeniu po prostu się zamykał. GROTĘ trzeba było otworzyć samemu. W otwartej aplikacji taki wybór już był.

- Wybór pojawia się dopiero po „POTWIERDZAM”, u góry ekranu. Dopóki gra syrena, jest jeden duży przycisk wyciszenia.
- O odblokowanie telefon prosi dopiero po wybraniu GROTY albo mapy. Cofnięcie wraca do wyboru.
- Gdy alarm dotyczy zapisanego miejsca z dokładną lokalizacją, aplikacja pyta „Jestem tu (Dom)” albo „Jestem gdzie indziej”. W pozostałych przypadkach GROTA pyta o pozycję. GPS nie włącza się sam.
- Nazwy zapisanych miejsc nie pokazują się na zablokowanym ekranie.
- Wybór znika sam po 15 minutach.

## Jedna syrena zamiast dwóch (Android)

Po przejściu z ekranu alarmu do aplikacji przycisk „Otwórz mapę i szczegóły” włączał syrenę drugi raz, bo aplikacja oceniała poziom od nowa. Teraz przez 10 minut od potwierdzenia ten sam stan nie włącza jej ponownie. Nowy alarm z serwera dzwoni zawsze, a alarm testowy niczego nie wycisza.

## Trasy samolotów

Zgłoszenie z 19 grudnia 2026: trasy są włączone w ustawieniach, a na mapie ich nie ma. Od 13 września aplikacja odczytywała ślad samolotu z serwera, ale go nie zapisywała, więc nie rysowała żadnej trasy samolotu. Trasy dronów działały. Teraz ślad z ostatnich 30 minut widać od razu po otwarciu.

Dron zgłoszony tylko jako rejon albo cel nadal nie ma trasy: źródło nie podaje wtedy prawdziwej pozycji.

## Górna belka na węższych telefonach

Zgłoszenie z 19 grudnia 2026: na węższym ekranie albo przy powiększonym obrazie licznik dronów i rakiet spadał do drugiego wiersza, a belka rosła prawie dwukrotnie i zasłaniała mapę. Teraz belka ma zawsze jeden wiersz, od szerokości 320 pikseli i także przy dużym tekście.

## Lekki tryb w aplikacji

Dla telefonów, na których mapa się zacina: Menu → Ustawienia → Mapa → Lekki tryb. Mapa jest płaska i mniej ostra, pokazuje województwa, a ikony przeskakują zamiast płynnie jechać. W pomiarze na spowolnionym procesorze przesuwanie mapy miało ok. 47 klatek na sekundę zamiast 35, a mapa w spoczynku zajmowała dwa razy mniej procesora. Domyślnie wyłączony. Alarmy działają bez zmian.

## Szybsza mapa dla wszystkich

Od 1.8.22 klatka mapy w widoku 2D rysowała się o 30–70% dłużej niż w 1.8.21. Najwięcej kosztowała niewidzialna warstwa, która tylko łapie dotyk powiatów, oraz lasy, zabudowa i linie nowego tła. Teraz warstwa dotyku nie jest rysowana, a tło rysuje się prościej.

## Latarka także w otwartej aplikacji (Android)

Zgłoszenie z 19 grudnia 2026, podczas prawdziwego alarmu: latarka migała tylko na ekranie nad blokadą. Teraz miga też w otwartej aplikacji, do potwierdzenia alarmu, a gdy telefon jest w użyciu i alarm przychodzi jako powiadomienie — przez 8 sekund. Opcja nadal jest domyślnie wyłączona.

## Obrysy powiatów przy oddalonej mapie

W widoku 3D jasne obrysy powiatów zlewały się na oddalonej mapie w plamę na pół Polski. Teraz przy oddalaniu robią się cieńsze i spokojniejsze, a z bliska wyglądają jak dotąd.

## Alert RCB tylko dla wymienionych powiatów (serwer)

19 grudnia 2026 alert RCB „Znajdź bezpieczne miejsce” wymieniał pięć powiatów, a czerwony alarm dostało całe lubelskie, bo lista była zapisana inaczej niż dotąd. Serwer rozpoznaje teraz różne zapisy listy. Gdy nie zna choć jednej nazwy, alarm obejmuje całe województwo.

## Ślad „ostatni meldunek”

19 grudnia 2026 sześć dronów przy granicy zniknęło ze źródła minutę przed alertem RCB i czerwony alarm świecił nad pustą mapą. Teraz w miejscu, w którym obiekt był, zostaje przez 10 minut jego blada ikona ze znakiem przekreślonego oka i godziną zniknięcia. Dotknięcie otwiera kartę z ostatniego meldunku. Dotyczy obiektów do 100 km od granicy Polski. Ślad nie dodaje punktów i nie wpływa na alarmy.

## Klasyczny wygląd na życzenie

Po wydaniu 1.8.22 wiele osób pisało, że poprzedni wygląd był czytelniejszy. Menu → „Klasyczny wygląd” (pod „Widok 3D”) przywraca poprzednią mapę, ikony i karty obiektów. Aplikacja się wtedy przeładowuje i pamięta wybór. Dane, punkty i alarmy są w obu wyglądach takie same. Nowości w wyglądzie, na przykład grupowanie obiektów, ma tylko nowy.

## Nowe ikony i każdy obiekt osobno

- Drony są żółte, Shahedy pomarańczowe, drony odrzutowe ciemnopomarańczowe, rakiety manewrujące czerwone, balistyczne różowe, a samoloty i śmigłowce jasnomiętowe. Rakiety są szersze, żeby było je widać z daleka.
- Grupowanie jest domyślnie wyłączone. Gdy robi się ciasno, wszystkie ikony jednakowo się zmniejszają i stoją w swoich miejscach. Obiekty zgłoszone w tym samym punkcie, np. w środku miasta, stoją tuż obok siebie.
- Przycisk „grupuj” na mapie przywraca ikony z liczbą. Aplikacja pamięta wybór.

## Spokojniejsza nowa mapa

Uwagi czytelników z 20 i 21 grudnia 2026: nazwy miast i państw oraz jasne granice powiatów konkurowały z dronami i rakietami. Są teraz ciemniejsze. Powiaty żółte i czerwone zachowują jasny obrys. Ikony obiektów bez zmian.

Opis znaku „≈” nie odsyła już do okręgu, którego zwykle nie widać. Mówi, że miejsce na mapie jest przybliżone, a odległość możliwego błędu podaje karta.

## Strefy PAŻP w innym kolorze

- Strefa włączona ostatnio była żółta, tak samo jak powiat z podwyższoną uwagą, i na nim ginęła. Teraz jest limonkowa z ciemną obwódką. Strefy stałe zostają fioletowe.

## Cieńsze obwódki z daleka

- Obwódki moich miejsc i powiatów z punktami były tak samo grube przy każdym przybliżeniu, więc z daleka zlewały się w plamę. Teraz są cienkie na oddalonej mapie i grubieją po przybliżeniu.

## Zapas na awarię głównego źródła

21 grudnia 2026 główne źródło danych o obiektach przez ponad 2,5 godziny nie podawało nic nowego i mapa stała wtedy w miejscu. Teraz po 90 sekundach takiej awarii Strażnik zaczyna czytać publiczne kanały ukraińskie (m.in. Sił Powietrznych Ukrainy) i pokazuje przybliżone kierunki lotu nad zachodnią Ukrainą.

- Turkusowy rejon i podpis „→ miejscowość” to cel lotu podany przez kanał. Drona nie stawiamy w celu, bo go tam jeszcze nie ma.
- Blada ikona pojawia się tylko tam, gdzie kanał podał miejsce.
- Pasek nad mapą mówi, od kiedy trwa awaria i czy zapas ma dane. Gdy zapas też nie działa, mówi to wprost.
- Alarmy powietrzne w Ukrainie też mają zapas: z 31 dni kanał podał wszystkie 974 alarmy obwodów, zwykle 15 sekund po NEPTUN-ie. Karta alarmu mówi, że to zapas.
- Zapas może dać żółty dla lubelskiego i podkarpackiego: gdy główny kanał podaje cel albo miejsce do 100 km od województwa. W drugiej połowie miesiąca historii taka reguła złapała 25 z 38 żółtych i wszystkie 9, które doszły do czerwonego; 5 z 36 włączeń było fałszywych.
- Ta sama zasada działa dla powiatów tych województw, do 80 km od granicy powiatu. W odtworzonym miesiącu bez NEPTUN-a zapas nie dodał ani nie zabrał żadnego czerwonego.
- Czerwonego sam zapas nie da nigdy. Poziom jest wtedy liczony drugi raz bez niego.
- Sprawdzenie na 30 dniach historii: w 97% przypadków zapas wskazał ten sam obwód co NEPTUN. Rakiet kanały często nie podają, więc ich brak w zapasie nic nie znaczy.

## Koniec testów z PERUN-em (serwer)

PERUN, zapasowe źródło obiektów w trybie testowym od 1.8.18, znika z aplikacji i serwera, bo autor zamyka serwis. Przez cały czas był tylko porównywany z NEPTUN-em. Mapa, punkty i alarmy działają bez zmian.

<!-- w-play -->
