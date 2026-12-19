# Wydanie 1.8.22 — nowy wygląd, nowa ikona, latarka przy czerwonym alarmie

versionCode 153, versionName 1.8.22. 19 grudnia 2026. Wspólny numer dla Androida i iPhone'a.

<!-- zmiany -->
- Nowy wygląd całej aplikacji: mapa, Sygnały, Historia, Menu, Ustawienia, karty i ekran alarmu.
- Mapa: osobne ikony dronów, rakiet, śmigłowców i klas samolotów. Takie same obiekty blisko siebie łączą się w jedną ikonę z liczbą.
- Każdy znak na mapie jest wyjaśniony w karcie obiektu i w Menu → Legenda → Oznaczenia.
- Historia pokazuje tylko obiekty, które były wtedy na mapie. Stare meldunki bledną.
- Widok 3D: wyraźne granice między powiatami, linie nie przebijają już przez bryły.
- Nowość: miganie latarką przy czerwonym alarmie. Domyślnie wyłączone, włączysz w Ustawienia → Dźwięk i godziny ciszy.
- Ekran czerwonego alarmu: „POTWIERDZAM” zawsze widoczne na dole ekranu.
- Nowa ikona aplikacji, także na pasku powiadomień.
<!-- /zmiany -->

Źródła danych, punktacja i progi alarmów są takie same jak na stronie straznik.eu. Jedyna zmiana w punktacji od 1.8.21 dotyczy telefonu działającego bez serwera i jest opisana niżej.

## Mapa

- Dron, Shahed, dron odrzutowy, rozpoznawczy i FPV, rakieta manewrująca i balistyczna, bomba KAB oraz MiG-31K mają osobne sylwetki. Samoloty i śmigłowce dzielą się na klasy, np. myśliwiec, transportowy, tankowiec, wczesne ostrzeganie. Na mapie są brzoskwiniowe, więc łatwo je odróżnić od srebrnych dronów.
- Grot przy ikonie pokazuje kierunek lotu, a małe znaki mówią o stanie: „!” to obiekt liczony do punktów (pulsuje co kilka sekund; nie jest osobnym alarmem), „≈” to niepewna pozycja, zegar to meldunek od 10 minut, „?” to kierunek, którego źródło nie podało. Z daleka widać tylko „!”, liczbę i grot.
- Przy oddaleniu obiekty tego samego rodzaju łączą się w jedną ikonę z liczbą. Dotknięcie otwiera listę z odległością od granicy i wiekiem meldunku oraz przycisk, który rozdziela grupę. Jeśli w grupie choć jeden obiekt liczy się do punktów, ikona ma „!”, a karta podaje, ile ich jest, np. „1 z 3”. Obiekt innego rodzaju, na który brakuje miejsca, jest kropką przy ikonie, a grupa liczbą z plusem, np. „+2”. Nic nie znika i nic nie jest przesuwane na boki. Grupowanie można wyłączyć przyciskiem „grupuj”.
- Przyciski mapy (mój region, strefy, cała PL, grupuj) są pod jednym przyciskiem i stoją stale nad dolnym paskiem.
- Widok 3D: granice powiatów są narysowane na dachach brył, a granice i rzeki z ziemi nie przebijają przez ściany. Czerwień i bursztyn są spokojniejsze. Przy podziale na powiaty nazwy polskich województw widać tylko w widoku ogólnym.

## Historia

- Podgląd historii pokazuje tylko te obiekty, które były wtedy na mapie. Wcześniej dorysowywał też te, które zniknęły nawet godzinę przed wybraną chwilą. Ich liczbę podaje teraz wiersz pod suwakiem.
- Obiekt bez nowego meldunku blednie od 10 minut, a od 20 minut jeszcze bardziej — także na żywo.

## Karty i legenda

- Karty mają własne ilustracje typów maszyn zamiast zdjęć konkretnych egzemplarzy. Ilustracja nie przedstawia śledzonego obiektu i nie służy do rozpoznania modelu.
- Mała karta pokazuje od razu odległość od granicy, czas dolotu (gdy da się go oszacować) i wiek meldunku.
- Rozwinięta karta ma na dole część „Co znaczą znaki na mapie”, z tymi samymi rysunkami co na mapie.
- Legenda ma cztery zakładki i wyszukiwarkę.
- Sygnały powiatu w panelu są przetłumaczone na angielski i ukraiński.

## Alarmy na Androidzie

- Pełnoekranowy czerwony alarm: przewija się tylko treść, a „POTWIERDZAM” stoi stale u dołu, w poziomie po prawej. Syrena, wibracja, miganie i limit 15 minut działają jak dotąd.
- Miganie latarką (nowa opcja, domyślnie wyłączona): raz na sekundę razem z pełnoekranowym alarmem, czyli gdy telefon jest wygaszony lub zablokowany. Gaśnie po potwierdzeniu albo po 15 minutach. Działa też przy „Tylko wibracja” i w godzinach ciszy, nie działa przy „Zwykłym powiadomieniu”. Aplikacja nie prosi o dostęp do aparatu.
- Powiadomienia mają na pasku znak Strażnika zamiast systemowego trójkąta.

## Punktacja w telefonie bez serwera

Gdy telefon nie ma połączenia z serwerem i liczy punkty sam, słaby meldunek o obiekcie z kierunkiem domyślonym tylko z celu nie zapala już sam czerwonego alarmu. Serwer i strona działają tak od 18 grudnia 2026.

## Gdy nowy wygląd się nie wczyta

Aplikacja sama wraca wtedy do poprzedniego wyglądu mapy. Na stronie poprzedni wygląd można też włączyć adresem `straznik.eu/?mapa=stara`.
