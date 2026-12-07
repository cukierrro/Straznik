# Push z danymi — telefon składa zdanie w swoim języku

Projekt z 06.12.2026. **Zaakceptowany przez usera 06.12.2026** z rekomendacjami i poprawkami
(sekcja „Ustalenia po akceptacji” na końcu). Serwer + iOS w 1.8.19; Android w 1.8.19 tylko
z kompletem testów z punktu 3, inaczej w 1.8.20.

## Problem

Serwer wysyła gotowe polskie zdania. Rozszerzenie iOS (NSE) rozpoznaje je dosłownie
(tabela `ZDANIA`) albo wzorcem (spóźniony alert RCB) i tłumaczy na EN/UK. Każda zmiana
brzmienia na serwerze po cichu wyłącza tłumaczenie na iPhone'ach do następnego przeglądu
Apple. Android nie tłumaczy niczego: warstwa natywna nie zna języka aplikacji
(`setPushLanguage` istnieje tylko na iOS, `app.js` woła go wyłącznie przy `IS_IOS`).

## 1. Inwentarz — co dziś idzie w pushu

### Serwer (`backend/app`)

| Element | Miejsce | Brzmienie | iOS (NSE) | Android |
|---|---|---|---|---|
| Tytuł APNs | `notify._apns_config` | `[TEST — ]{POZIOM}: {miejsce lub voiv}` | etykieta poziomu podmieniana z tabeli `POZIOMY`; nazwa miejsca po polsku | nie dotyczy (data-only) |
| Czoło treści APNs | `notify._apns_config` | `HH:MM · {score} pkt — {headline}` | „pkt” zostaje | nie dotyczy |
| Ogon czerwony | `notify.OGON_CZERWONY` | „Co zrobić: przejdź do miejsca schronienia lub pomieszczenia bez okien · źródło NIEOFICJALNE” | `ZDANIA` | własna kopia w `Alarms.postAlarm`, PL |
| Ogon żółty | `notify.OGON_ZOLTY` | „Zachowaj czujność · źródło NIEOFICJALNE” | `ZDANIA` | jw. |
| Nagłówek RCB | `notify.naglowek_rcb` | „Oficjalny Alert RCB dla województwa / powiatu” | `ZDANIA` | `headline` bez zmian, PL |
| Nagłówek spóźnionego RCB (1.8.18) | `notify.naglowek_rcb` | „RCB wysłało alert o HH:MM — dotarł do nas N min później” | wzorzec regex | PL |
| Nagłówek NEPTUN (woj.) | `notify.alarm_headline` | „{obiekt} ok. {km} km od granicy[, dolot do granicy ok. {eta} min]” | **brak** — zostaje PL | PL |
| Nagłówek alarmu obwodu | `notify.alarm_headline` | „Alarm powietrzny w obwodzie {lwowskim} (Ukraina)” | brak | PL |
| Nagłówek mediów | `notify.alarm_headline` | „Doniesienia mediów o zagrożeniu z powietrza” | brak | PL |
| Nagłówek zbiorczy | `notify.alarm_headline` | „Kilka sygnałów pomocniczych naraz” | brak | PL |
| Nagłówek NEPTUN (powiat) | `powiaty._tytul_neptun` (tytuł sygnału), `powiaty.naglowek` | „[N× ]{obiekt} nad powiatem / ok. {km} km od powiatu[, dolot ok. {eta} min]”; miasto otoczone powiatem: „…od powiatu lubelskiego” (`powiaty.dziedzicz`) | brak | PL |
| Ponowienie | `notify.naglowek_ponowienia` | „PONOWNY ALARM: Alert RCB {st}. stopnia” / „PONOWNY ALARM: obiekt bliżej, ok. {km} km od granicy” / „PONOWNY ALARM: {nagłówek}” | brak | PL |
| Powody (`reasons`) | `notify.reasons_split`, `powiaty.wiadomosc` | „Oficjalnie:” / „Wskaźniki (nieoficjalne):” + „• {tytuł sygnału} (+x pkt)”; tytuły z mediów to cudze cytaty | nie tłumaczy (świadomie) | PL |
| Dopisek ETA | `notify._deliver_level`, `powiaty.wiadomosc` | „Szacunek czasu dolotu; dane źródłowe mogą być opóźnione o kilka minut.” | brak | PL |
| Alarm testowy | `notify._deliver_test` | powody z prefiksem „[TEST] ”, tytuł z „TEST — ” wg tematu | jw. | jw. |
| Miejsce (powiat) | `powiaty.wiadomosc`, `wiadomosc_most` | „{nazwa}, woj. {voiv}” | po polsku | po polsku |

Web Push, ntfy i Telegram dostają ten sam polski tekst — poza zakresem (strona jest po polsku).

### Android — teksty składane na telefonie (wszystkie po polsku, bez względu na język aplikacji)

`Alarms.postAlarm` (tytuł z etykietą poziomu, „pkt”, „— spóźnione o X min”, ogon),
`Alarms.notkaOpoznienia` („Alarm dotarł z opóźnieniem…”, „SPÓŹNIONY ALARM…”),
`Alarms.postShownInApp` („Pokazane w otwartej aplikacji.”), `Alarms.postDolaczone`
(„— także:”, „Ten sam alarm co o HH:MM — dopisane bez dźwięku.”), tytuł po potwierdzeniu
(„— potwierdzony”, „— wyciszony po 15 min”) oraz pełny ekran `AlarmActivity`
(„WYSOKI PRIORYTET”, „POTWIERDZAM — wycisz alarm”, „Otwórz mapę i szczegóły”,
„Co zrobić…”, „To sygnał NIEOFICJALNY…”, „Pełna lista sygnałów w aplikacji.”).

### Aplikacja na wierzchu (`app.js`, `forwardAlarm`)

Pasek i ekran alarmu w WebView są już tłumaczone (`UI.t`), ale przy braku stanu z serwera
ekran pokazuje `d.headline` — po polsku.

## 2. Projekt danych

Jedno nowe pole w `data`, **dodane obok** wszystkiego, co jest dziś:

```
"tresc": "{\"v\":1,\"n\":\"neptun\",\"o\":\"shahed\",\"km\":40,\"eta\":12}"
```

FCM `data` przyjmuje tylko napisy, więc to jeden zwarty JSON w jednym kluczu (ok. 60–200 B).
Poziom, punkty, województwo, powiat i czas wysyłki już są w `data` (`level`, `score`,
`voiv`, `pow`, `pow_nazwa`, `sent_at`) — nie dublujemy ich.

Pola `tresc` (wszystkie wartości to NAPISY — telefon wstawia je do szablonu bez
formatowania liczb, więc wynik jest taki sam w Pythonie, Javie i Swifcie):

| Klucz | Znaczenie |
|---|---|
| `v` | wersja schematu (1). Telefon składa tekst tylko dla wersji, którą zna. |
| `n` | rodzaj nagłówka: `rcb`, `rcb_spozniony`, `neptun`, `neptun_pow`, `ua_obwod`, `media`, `kilka` |
| `gdzie` | dla `rcb`: `woj` / `pow` |
| `godz`, `min` | dla `rcb_spozniony`: godzina wysyłki RCB (czas warszawski) i minuty opóźnienia |
| `o` | typ obiektu NEPTUN (`uav`, `shahed`, `missile`, … — klucze `THREAT_LABELS_PL`); nieznany → „obiekt powietrzny” |
| `km`, `eta` | odległość (km, całkowita) i czas dolotu (min); brak klucza = brak części zdania |
| `ile` | `neptun_pow`: liczba obiektów, gdy > 1 |
| `nad` | `neptun_pow`: 1 = „nad powiatem” |
| `wokol` | `neptun_pow` w mieście otoczonym powiatem: przymiotnik powiatu („lubelski”) |
| `obw` | `ua_obwod`: nazwa źródłowa obwodu („Львівська”) — klucz `UA_OBLAST_PL` |
| `p` | ponowienie: `rcb` (+`st` stopień), `blizej` (+`pkm`), `inne` (prefiks przed nagłówkiem) |
| `eta_uwaga` | 1 = w powodach jest dopisek o szacunku czasu dolotu |

Teksty szablonów — PL, EN, UK — w jednym pliku `frontend/push-teksty.json`. Trafia do
paczki Androida (`public/`) i może zostać dołączony do NSE. Polskie zdania serwera
zostają nietknięte; serwer składa z pliku polski szablon tylko po to, żeby przed wysyłką
sprawdzić zgodność z `headline` (przy różnicy pole nie idzie).

Składanie nagłówka (to samo w Pythonie, Javie i Swifcie, wzorzec: `push_tresc.zloz`):

- `p` = `rcb` → `ponowienie.prefiks` + `ponowienie.rcb`; `p` = `blizej` → prefiks +
  `ponowienie.blizej`; `p` = `inne` → prefiks + nagłówek bazowy; inna wartość `p` → błąd.
- `rcb` → `naglowki.rcb_woj` / `rcb_pow`; `rcb_spozniony` → szablon z `{godz}`, `{min}`.
- `neptun` → `neptun_km` (gdy jest `km`) albo `neptun`, potem `neptun_eta` (gdy jest `eta`);
  `{o}` = `obiekty[o]`, nieznany → `obiekty._`.
- `neptun_pow` → `neptun_pow_ile` (gdy `ile`) + `neptun_pow_nad`/`neptun_pow_km`
  (z przyrostkiem `_wokol`, gdy jest `wokol`) + `neptun_pow_eta` (gdy `eta`).
- `ua_obwod` → `{obw}` = `obwody[obw][język]`, nieznany → nazwa źródłowa.
- `media`, `kilka` → stały tekst.
- Nieznana wersja, rodzaj, brak szablonu albo pola `{…}` → błąd → polski `headline`.

### Zasady

1. **Zapas zawsze obecny.** `headline`, `reasons`, `alert` APNs (tytuł i treść) zostają jak
   dziś. Stare Androidy, iPhone'y bez NSE (< 1.7.98) i NSE, które nie zdąży, pokazują polski
   tekst jak teraz. Test: każda wiadomość (województwo, powiat, most, test, ponowienie) ma
   niepusty `headline`, a blok APNs — tytuł i treść.
2. **Nieznane = polski tekst z serwera.** Telefon składa zdanie tylko, gdy zna `v` i `n`
   i ma szablon w swoim języku; inaczej bierze `headline`. Nowy rodzaj nagłówka na
   serwerze daje starszym wersjom polski nagłówek — jak dziś — ale zmiana BRZMIENIA już
   niczego nie psuje, bo telefon nie parsuje zdań.
3. **Polski telefon pokazuje tekst z serwera**, nie składa go sam. Telefony po polsku nie
   ryzykują niczego, a poprawka polskiego zdania na serwerze działa od razu.
4. **Błąd przy budowie `tresc` nie zatrzymuje alarmu** — pole po prostu nie idzie
   (osłona jak `_apns_safe`).
5. **Rozmiar.** `tresc` ≤ 400 B (test). Budżet APNs liczy całe `data`, więc pole wchodzi
   do istniejącej kontroli 3700 B; FCM `data` ma 4 KB (zmierzę obecne rozmiary
   w teście na przykładach z dziennika alarmów).
6. **Strażnik zgodności.** Test serwera: dla macierzy przypadków (każdy rodzaj, z km i bez,
   z ETA i bez, ponowienia, miasto otoczone powiatem) polski szablon z
   `push-teksty.json` złożony z `tresc` = `headline` z serwera, znak w znak. Kto zmieni
   polskie brzmienie na serwerze bez szablonu, dostaje czerwony test i od razu widzi, że
   trzeba poprawić też EN/UK. Drugi test: każdy rodzaj ma szablon PL, EN i UK, każdy
   obiekt i obwód ma nazwę EN i UK.

### Co tłumaczymy, a co zostaje po polsku

- Tłumaczone: etykieta poziomu, „woj.”, „pkt”, nagłówek, ogon, dopisek ETA, teksty
  Androida (opóźnienie, „także”, pełny ekran).
- Po polsku (jak dziś na iPhonie): powody — to tytuły sygnałów, w tym cudze nagłówki
  prasowe; nazwy województw i powiatów. Instrukcja powie to wprost.

## 3. Plan przejścia

1. **Serwer** (osobne słowo usera na wdrożenie): dodaje `tresc`. Nic widocznego —
   obecne aplikacje pole ignorują. Wdrożenie przed wydaniem aplikacji, żeby nowe wersje
   od pierwszego dnia dostawały dane.
2. **Android 1.8.19**: `BackgroundPlugin.setPushLanguage` (zapis w pamięci dostępnej przed
   pierwszym odblokowaniem, jak reszta `Alarms.prefs`), wywołanie z `app.js` także na
   Androidzie, klasa składająca tekst z `push-teksty.json`, tłumaczenie powiadomień
   i `AlarmActivity`. Język polski = ścieżka bez zmian (test). Nazwy kanałów
   powiadomień — bez zmian w tym wydaniu.
3. **iOS 1.8.19** (sesja iOS): NSE składa tytuł, czoło i nagłówek z `tresc`, gdy zna
   `v`/`n`; inaczej obecna ścieżka (`ZDANIA`, `POZIOMY`, wzorzec RCB).
   Stary rozbiór w NSE zostaje co najmniej do 1.8.21 — obejmuje pushe bez `tresc`
   (np. serwer cofnięty do starszej wersji). Tabela ogonów może zostać na stałe:
   jest tania i nieszkodliwa.
4. **Instrukcja PL/EN/UK**: dziś „Real alerts arrive in Polish, whatever the app
   language” → nagłówek i etykiety w języku aplikacji, powody po polsku. Razem z wydaniem.
5. **Weryfikacja**: testy offline, alarm testowy z ustawień na Pixelu (emulator) w EN i UK,
   push wyłącznie na temat `test_*`. Żadnych alarmów do użytkowników.

## Decyzje do potwierdzenia

Wszystkie cztery przyjęte 06.12.2026 (punkt 4 zaostrzony — niżej).

## Ustalenia po akceptacji (06.12.2026)

1. **Zakres**: nagłówek i stałe teksty; powody oraz nazwy województw i powiatów po polsku.
2. **Polski telefon** pokazuje tekst serwera.
3. **Android** tłumaczy powiadomienia i pełny ekran alarmu pod dwoma twardymi warunkami
   przed wydaniem:
   a) całe składanie zdania na telefonie w try/catch — przy każdym błędzie polski
      `headline`; test na uszkodzone `tresc`, nieznany `n`, brak szablonu;
   b) na emulatorze alarm testowy w PL, EN i UK przy zablokowanym ekranie i przy
      zamkniętej aplikacji, wyłącznie na tematy `test_*`.
   Nazwy kanałów powiadomień — później.
4. **Stary rozbiór w NSE** (`ZDANIA`, `POZIOMY`, wzorzec RCB) zostaje NA STAŁE: jest tani
   i chroni przed cofnięciem serwera.
5. **Schemat tylko addytywnie w `v: 1`** (nowe klucze i rodzaje `n`). `v: 2` wyłącznie przy
   zmianie znaczenia istniejących pól — inaczej starsze telefony wracają do polskiego.
6. **Kopie `push-teksty.json`** (paczka Androida, NSE) identyczne ze źródłem
   `frontend/push-teksty.json` — pilnuje `scripts/test_push_tresc.py` (każdy plik o tej
   nazwie w drzewie) i sprawdzenie w `scripts/przygotuj_www_android.ps1`.
7. **Po aktualizacji, zanim ktoś otworzy aplikację**, warstwa natywna nie zna jeszcze języka
   → alarm po polsku. Opisać w instrukcji.
8. **Wdrożenie serwera** (pole `tresc`) w spokojnej chwili, bez alarmu i dronów w pobliżu,
   tylko na osobne słowo usera — jak przy 1.8.18.

## Stan wykonania

- Serwer: `backend/app/push_tresc.py`, wpięcie w `notify._deliver_level`, `notify.send_fcm`,
  `powiaty.wiadomosc`, `powiaty.wiadomosc_most`, dane NEPTUN-a przy kopii sygnału na powiat
  (`powiaty.na_powiaty`, `powiaty.dziedzicz`). Przed każdą wysyłką polski szablon złożony
  z `tresc` musi być równy `headline`, inaczej pole nie idzie. Test: `scripts/test_push_tresc.py`.
  NIE wdrożone.
- Wzorce dla telefonów: `scripts/push_tresc_wzorce.json` (dane → PL/EN/UK i przypadki
  odmowy), generowane i pilnowane przez `test_push_tresc.py --zapisz-wzorce`.
- Android: `TekstAlarmu.java` (składanie nagłówka i stałe teksty, metody publiczne łapią
  `Throwable`), `Alarms.t`/`Alarms.naglowek`/`Alarms.miejsce`, język z
  `BackgroundPlugin.setPushLanguage` (wołane z `app.js` także na Androidzie), napisy
  powiadomień i `AlarmActivity` w sekcji `android` w `push-teksty.json`; polski zostaje
  dosłownie w kodzie. Test: `scripts/test_tekst_alarmu_android.cjs` (javac + org.json
  z cache Gradle, wzorce, odmowy, brak szablonu, polski = dawne zdania).
- Próba na emulatorze 06.12.2026 (Pixel 7, Android 16, obraz google_apis, APK debug
  z tej gałęzi): wiadomość w formacie FCM podana lokalnie przez `adb root`
  (`am broadcast` do `FirebaseInstanceIdReceiver`, bez sieci, bez Firebase i bez
  żadnego tematu), proces aplikacji zabity `kill -9`, ekran zablokowany. Język
  ustawiany w aplikacji jak przez użytkownika (zapis wyboru + przeładowanie).
  Wynik: czerwony pełny ekran i powiadomienie po angielsku, ukraińsku i polsku
  (polski bez zmian); uszkodzone `tresc` i nieznany rodzaj (też żółty) → polski
  nagłówek, reszta w języku aplikacji, alarm się pokazał. Prawdziwego pushu przez
  FCM na temat `test_*` nie wysyłano — to zostaje do sprawdzenia przed wydaniem
  razem z wdrożeniem serwera.
- Pełny zestaw testów po commicie 76e73f3: 206/206 z kodem 0 (`scripts/test_*.cjs`,
  `scripts/test_*.py`). Cztery zastałe dosłowne porównania uodpornione, bez usuwania
  asercji (`test_fcm_priorytet`, `test_ponowienie`, `test_schron_w_alarmach`,
  `test_tematy_fcm`), klucz `app.js?v=1.8.18c`. Testy z `firebase-admin`
  (`test_fcm_apns`, `test_push_tresc` z blokiem iOS, `test_powiaty`) zielone lokalnie
  w osobnym venv z `backend/requirements.txt` + `tzdata`; na VPS do powtórzenia przed
  wdrożeniem (kopia w /tmp).
- iOS: sesja iOS zrobiła swoją część na gałęzi próbnej `ios-1.8.19-sprawdzenie`
  (8141d4d, CI zielone, 114 złożeń zgodnych z wzorcami); oparta na fb51594 — przy
  przełożeniu na front 1.8.19 kopia szablonów NSE do odświeżenia (doszła sekcja `android`).
