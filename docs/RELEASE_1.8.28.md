# Wydanie 1.8.28 — menu w pionie, obiekty bez przeskoków przy przybliżaniu, przyciski mapy nad paskiem historii

versionCode 159, versionName 1.8.28. 29 grudnia 2026.

<!-- zmiany -->
- Menu w pionie: drugie dotknięcie karty Menu zamyka menu; dotknięcie przyciemnionego tła nie klika już tego, co pod nim.
- Mapa bez grupowania: obiekty nie przeskakują przy przybliżaniu i oddalaniu; w pierścieniu tylko obiekty zgłoszone najwyżej 300 m od siebie.
- Historia w poziomie: przyciski mapy tuż nad paskiem historii; licznik obiektów tuż pod paskiem stanu telefonu.
- Historia w widoku powiatów: pasek suwaka ma kolor poziomu zapisanego w tamtej chwili, jak mapa.
- Historia w aplikacji liczy czerwony według reguł z 28 grudnia.
- Okno „O aplikacji”: progi żółtego dla powiatów i aktualne reguły czerwonego.
<!-- /zmiany -->

## Menu w pionie

Zgłoszenie z 28 grudnia 2026: w pionie drugie dotknięcie karty „Menu” nie zamykało menu, tylko otwierało je od nowa; menu
znikało dopiero po przytrzymaniu palca przez około sekundę. Przyczyna: okno zamykało się już przy przyłożeniu palca do
przyciemnionego tła, a dotknięcie kończyło się kliknięciem w kartę „Menu”, która leżała pod oknem. Teraz kliknięcie z tego
samego dotknięcia, które zamknęło okno, jest pomijane. Dotyczy to wszystkich okien. Sprawdzone dotykiem na emulatorze w pionie
i w poziomie (menu ☰ w historii w poziomie działa jak w 1.8.27).

## Mapa bez grupowania — obiekty na swoim miejscu

Zgłoszenie z 29 grudnia 2026: przy przybliżaniu i oddalaniu obiekty stały obok swojego miejsca, czasem poza obszarem meldunku,
i przeskakiwały na właściwe miejsce, co wyglądało jak szybki ruch. Przyczyna: „ten sam punkt” pierścienia był liczony na
ekranie (bliżej niż 3 piksele), a przy dużym oddaleniu 3 piksele to ponad 100 km. Teraz do pierścienia trafiają tylko obiekty
zgłoszone najwyżej 300 m od siebie (zwykle punkt katalogowy, np. środek miasta) i ta przynależność nie zależy od przybliżenia.
Pozostałe obiekty stoją zawsze dokładnie w swoim miejscu i przy oddaleniu mogą na siebie zachodzić. Pierścień jest przeliczany
w drobniejszych krokach przybliżenia. Pomiar na żywych danych z 29 grudnia: przeskoki 12–58 px → 0 px; dziesięć obiektów w jednym
punkcie przy płynnym przybliżaniu: 9–14 px → około 3 px na krok.

## Historia w poziomie — przyciski mapy i licznik

Na wniosek z 29 grudnia 2026 rząd przycisków mapy (mój region, strefy, cała Polska, grupuj) stoi w historii w poziomie tuż nad
paskiem historii, po prawej, a nie pod licznikiem u góry. Licznik obiektów stał na części telefonów za nisko: w nowym wyglądzie
górny margines (pasek stanu) był doliczany dwa razy — w położeniu paska i w jego wewnętrznym odstępie. Na telefonach, na których
mapa sięga pod pasek stanu, licznik i ikony po lewej stały przez to o wysokość paska stanu niżej. Margines liczy się teraz raz.

## Historia w widoku powiatów

W widoku powiatów mapa i opis pod suwakiem pokazują poziom zapisany w migawce, czyli ten, który serwer wtedy liczył i rozsyłał,
a pasek suwaka przeliczał tę chwilę od nowa według bieżących reguł. Po zmianie reguł czerwonego 28 grudnia przy czerwonym
z 28 grudnia 18:52–19:14 mapa była czerwona, a pasek żółty. Pasek bierze teraz ten sam zapisany poziom. Migawki sprzed zapisu
powiatów i widok województw liczą się jak dotąd.

## Historia w aplikacji — reguły czerwonego z 28 grudnia

Serwer i strona stosują od 28 grudnia 2026 nowe reguły klucza czerwonego: obiekt zgubiony z mapy dalej niż 50 km od granicy,
słaba rakieta w punkcie katalogowym dalej niż 50 km i słaba rakieta bez kursu dalej niż 30 km (najwyżej 2 zgłoszenia) nie
otwierają czerwonego. Aplikacja 1.8.27 liczyła historię jeszcze po staremu; 1.8.28 ma te same reguły co serwer.

<!-- w-play -->
