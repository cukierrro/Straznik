# Wydanie 1.8.25 — nowa GROTA, żółty przy granicy, historia w poziomie

versionCode 156, versionName 1.8.25. 27 grudnia 2026. Wspólny numer dla Androida i iPhone'a.

<!-- zmiany -->
- GROTA ma nowy wygląd: mapa z panelem o trzech wysokościach, TERAZ z mapą w wyniku, Miejsca, Przygotuj i Zasady jako pełne ekrany.
- GROTA: „Sprawdź trasę” ma dwie opcje — „Dokąd: pod adres” i nowe „Skąd: od adresu” (najbliższe schronienia od wpisanego adresu).
- GROTA: znak dostępu to teraz kolor i kształt — romb całodobowo, kwadrat w godzinach, klucz na żądanie.
- Powiaty do 40 km od granicy z Ukrainą, Białorusią i Rosją mają żółty od 2 pkt, tak jak województwa.
- Obiekt tuż przy granicy (do 15 km) potwierdza czerwony także wtedy, gdy źródło podaje tylko przybliżoną pozycję.
- Alert RCB z listą powiatów zapala tylko te powiaty — także przy nowym zapisie „DOTYCZY:”.
- Historia na telefonie w poziomie: niski pasek z osią czasu i menu ☰ zamiast dużych paneli.
- Ikony obiektów: palety kolorów także dla zestawu „Obecne”.
- Karta samolotu: kraj rejestracji dla wszystkich państw, „nieustalony” i „operator: brak danych”.
- Bez grupowania ikony mają zawsze pełny rozmiar.
<!-- /zmiany -->

## GROTA — nowy wygląd

Na telefonie ekran Mapa to mapa nad panelem o trzech wysokościach (niski, średni, wysoki — uchwyt u góry panelu), z kaflami
„Sprawdź trasę”, „Filtry i widok” i „Lista”. TERAZ pokazuje wynik na górze, z mapą jako kartą w wyniku i dużym PROWADŹ; przy
alarmie, gdy dojście trwa dłużej niż czas do zagrożenia, na górze stoi czerwona ramka z liczbami. Miejsca, Przygotuj i Zasady
są pełnymi ekranami; Zasady mają trzy części (Poradnik, Instrukcja MSWiA, Dane) i wyszukiwarkę. Kolory dostępu bez zmian,
doszły kształty — dla osób, które słabo rozróżniają kolory. Obliczenia (która propozycja, ile minut) są takie same jak w 1.8.24:
144 sprawdzone przypadki TERAZ dają identyczny wynik.

Przed wydaniem cała GROTA została przeklikana na emulatorze w trzech językach i przy powiększonym tekście. Poprawione przy tym:
cel trasy chował się pod panelem mapy; po wybraniu miejscowości z podpowiedzi wyszukiwanie adresu pokazywało osiedla o tej nazwie
w innych gminach zamiast miasta (błąd z 1.8.24, także w polu adresu w TERAZ); dolny pasek przy powiększonym tekście po ukraińsku;
Mapa offline nie pobiera już drugi raz tych samych kafelków; wyszukiwarka w Zasadach szuka po rdzeniu słowa.

## GROTA — „Skąd: od adresu”

Prośba z 24 grudnia 2026. Obok „Dokąd: pod adres” (z Twojej pozycji pod dowolny adres, jak w 1.8.24) jest „Skąd: od adresu”:
wpisany adres → trzy najbliższe sprawdzone schronienia od niego i trasa do wybranego. Nie używa GPS-u, nie zmienia pozycji
z TERAZ ani alarmów i nic nie zapisuje. Trasę liczy publiczny serwer FOSSGIS, który dostaje współrzędne wpisanego adresu — to
opisuje polityka prywatności (obowiązuje od 27 grudnia 2026).

## Powiaty przy granicy i czerwony przy granicy

26 grudnia 2026 o 19:12 województwo lubelskie było żółte z 2,0 pkt, a powiat hrubieszowski z tymi samymi punktami dopiero o 19:17,
bo powiat miał próg 2,5. Teraz 52 powiaty do 40 km od granicy mają próg 2,0 jak województwa; pozostałe, np. Lublin, zostają przy 2,5.
W przeliczeniu ostatnich 30 dni żółty przy prawdziwym zbliżeniu drona przyszedł wcześniej 29 razy (zwykle o 1–5 minut).

Ten sam wieczór: dron ok. 10 km od granicy powiatu tomaszowskiego, z pozycją przybliżoną, nie zapalał czerwonego mimo 9 pkt. Taki
meldunek najwyżej 15 km od granicy potwierdza teraz czerwony; dalej zasada bez zmian. Obie zmiany działają na serwerze od 26 grudnia.

## Alerty RCB dla powiatów

26 grudnia RCB zaczęło wymieniać powiaty po słowie „DOTYCZY:”, a serwer czytał to jako alert dla całego województwa. Lista powiatów
jest teraz rozpoznawana w dowolnym zapisie (także nazwy z łącznikiem, np. ropczycko-sędziszowski) i z artykułów gov.pl. Komunikaty
pogodowe, hydrologiczne i o smogu z listą powiatów nie są alertem z powietrza. Działa na serwerze od 26 grudnia.

## Historia w poziomie

Prośba z 26 grudnia 2026: ludzie obracają telefon, żeby widzieć więcej mapy, a panele historii zasłaniały prawie wszystko. W poziomie
na telefonie jest niski pasek: oś czasu na pełną szerokość z wykresem 12 godzin pod suwakiem i przycisk ☰ z poprzednim i następnym
alarmem, pełnym wykresem i kartami. W pionie, na komputerze i w klasycznym wyglądzie bez zmian.

## Ikony, karta samolotu, mapa

- Palety kolorów działają także dla zestawu „Obecne”; pierwsza pozycja to „Oryginalne kolory” (domyślnie). Dla daltonistów: przy
  „Obecnych” tryb dla daltonistów zostawia teraz obecne kształty.
- Karta samolotu: kraj rejestracji z pełnego podziału adresów ICAO (wcześniej 26 krajów), „kraj rejestracji: nieustalony”,
  „operator: brak danych”, samoloty NATO AWACS podpisane osobno. Kraj rejestracji nie zawsze oznacza użytkownika maszyny.
- Bez grupowania ikony mają zawsze pełny rozmiar i mogą zachodzić; znaczki „?”, „≈” i zegar od przybliżenia 7.
- Android 15 i nowszy: ciemne paski systemu także przy jasnym motywie telefonu.
- Poprawki z przeglądu bezpieczeństwa.

<!-- w-play -->
