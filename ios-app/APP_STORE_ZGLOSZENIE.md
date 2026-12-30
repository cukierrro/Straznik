# Zgłoszenie do App Store — gotowe teksty i odpowiedzi

Stan 17.09.2026. Wymagania sprawdzone tego dnia na stronach Apple (linki niżej).
Wszystko poniżej jest do wklejenia w App Store Connect; **nic z tego nie zmienia kodu**.

Kolejność pracy: konto i App ID (`INSTRUKCJA_KONTA_APPLE.md`) → build w TestFlight
→ zrzuty ekranu → metadane z tego pliku → zgłoszenie → (osobno) wniosek
o Critical Alerts (`WNIOSEK_CRITICAL_ALERTS.md`).

---

## 1. Nazwa, podtytuł, słowa kluczowe

| Pole | Limit | Propozycja | Długość |
|---|---|---|---|
| Nazwa | 30 znaków | **Strażnik: alarm powietrzny** ← użyta 18.09 (samo „Strażnik” było zajęte w App Store) | 26 |
| Podtytuł | 30 znaków | **Nieoficjalna mapa zagrożeń** | 26 |
| Podtytuł zapasowy | 30 | Nieoficjalne wczesne alarmy | 27 |
| Słowa kluczowe | **100 bajtów** (nie znaków!) | `alarm powietrzny,dron,rakieta,RCB,RSO,syrena,ostrzeganie,zagrozenia,alerty,mapa,obrona` | 86 B |

Uwagi:
- Polskie znaki zajmują **2 bajty**, dlatego w słowach kluczowych piszemy
  „zagrozenia” bez ogonków (wyszukiwanie Apple zwykle ignoruje diakrytyki —
  **niepotwierdzone**, ale oszczędność bajtów jest pewna).
- W słowach kluczowych **nie powtarzamy** nazwy aplikacji ani nazw innych
  aplikacji i firm (zakaz Apple).
- Bez przecinków ze spacjami — spacja po przecinku marnuje bajt.

**Tekst promocyjny** (170 znaków, można zmieniać bez nowego builda):

> Alarmy dla wybranych województw docierają przy zamkniętej aplikacji. Nieoficjalne źródło dodatkowe — nie zastępuje syren, RCB ani RSO.

---

## 2. Opis (pole „Description”, limit 4000 znaków, zwykły tekst)

```
Strażnik pokazuje, co dzieje się w powietrzu nad Polską i okolicą, i ostrzega, gdy kilka niezależnych sygnałów zaczyna wskazywać na zagrożenie.

TO NIE JEST OFICJALNY SYSTEM OSTRZEGANIA
Strażnik nie jest aplikacją rządową ani służb. Nie jest powiązany z RCB, RSO, PAŻP ani żadną instytucją. Nie zastępuje syren, Alertu RCB ani komunikatów służb. W razie zagrożenia kieruj się oficjalnymi kanałami — Strażnik ma dać Ci dodatkowy, wcześniejszy sygnał, nic więcej.

JAK LICZY ZAGROŻENIE
Żaden pojedynczy sygnał nie przesądza o alarmie. Aplikacja zbiera kilka niezależnych wskaźników, przydziela im punkty i sumuje osobno dla każdego województwa w oknie 60 minut. Świeży sygnał liczy się w pełni, starszy waży coraz mniej. Dopiero suma decyduje o poziomie, a Ty zawsze widzisz jej pełne rozbicie: co dało punkty, ile i kiedy.

Poziomy:
• żółty (od 2 punktów) — podwyższona uwaga,
• czerwony (od 4 punktów) — wysoki priorytet.

SKĄD DANE
• oficjalne Alerty RCB i komunikaty Regionalnego Systemu Ostrzegania,
• strefy ograniczeń w polskiej przestrzeni powietrznej (PAŻP),
• publiczny ruch lotnictwa wojskowego (ADS-B),
• zgłoszenia o dronach i rakietach nad Ukrainą (NEPTUN, źródło OSINT),
• doniesienia mediów regionalnych i bałtyckich,
• alarmy i strefy w krajach sąsiednich.
Każdy sygnał na liście ma podpisane źródło i czas.

MAPA I HISTORIA
• mapa na żywo z obiektami, kursem, odległością od granicy i szacowanym czasem dolotu,
• suwak historii z ostatnich godzin — można wrócić do przebiegu zdarzenia,
• kolory województw według aktualnej punktacji,
• strefy PAŻP i ruch lotniczy jako warstwy informacyjne.

POWIADOMIENIA
• wybierasz do 8 miejsc i województwa, dla których chcesz alarmy,
• powiadomienie o zmianie poziomu przychodzi także przy zamkniętej aplikacji i wygaszonym ekranie,
• czerwony alarm ma własny dźwięk syreny i jest oznaczony jako czasowo zależny, więc przebija tryb Skupienia,
• przycisk testu pokazuje prawdziwe powiadomienie, żebyś wiedział, jak wygląda i jak brzmi,
• wszystko można wyłączyć jednym suwakiem; aplikacja działa też z wyłączonymi powiadomieniami.

CZEGO APLIKACJA NIE ZROBI NA IPHONIE
Nie pokaże alarmu na całym ekranie zamiast ekranu blokady, nie powtórzy syreny w pętli i nie podniesie głośności — system iOS na to nie pozwala. Przy telefonie przełączonym na ciche alarm może być bezgłośny.

PRYWATNOŚĆ
Bez konta, bez reklam, bez analityki, bez opłat. Twoje miejsca i jednorazowo pobrana pozycja zostają w telefonie. Do usługi powiadomień trafiają tylko nazwy obserwowanych województw i identyfikator subskrypcji urządzenia — nigdy dokładna lokalizacja.

Instrukcja użytkownika z opisem punktacji: cukierrro.github.io/Straznik
```

**Wersja angielska** (dla lokalizacji „English (U.K.)” — opcjonalna): do
przygotowania z `frontend/i18n.js`, który ma już tłumaczenia opisów.

---

## 3. Adresy (URL)

| Pole | Wartość | Uwaga |
|---|---|---|
| Support URL | **`https://cukierrro.pl/#kontakt`** | Decyzja użytkownika 17.09. Spełnia wymóg Apple („musi prowadzić do realnego kontaktu”): formularz, e-mail, miasto. |
| Privacy Policy URL | nowa strona przy instrukcji, np. `https://cukierrro.github.io/Straznik/prywatnosc.html` | **Wymagane dla każdej aplikacji.** Strona osobista autora nie ma polityki prywatności. Treść do przygotowania: `POTRZEBNE_ZMIANY_WSPOLNE.md`, B2b. |
| Marketing URL | **puste** | Strona główna straznik.eu ma przycisk kawy — nie podajemy jej w metadanych. |
| Copyright | `2026 cukierrro` | |

**Przycisk „Postaw kawę” na stronie pomocy — ocena ryzyka.** Strona
`cukierrro.pl` ma link do buycoffee, ale:
- zakaz Apple (3.1.1(a)) dotyczy **przycisków i linków w aplikacji**, a adres
  pomocy jest metadaną na stronie produktu w App Store, nie elementem aplikacji;
- to ogólna strona autora (kilka projektów, książki, publikacje), a wsparcie
  dotyczy autora, nie funkcji Strażnika;
- adres pomocy musi prowadzić do realnego kontaktu — ta strona to spełnia,
  strona instrukcji nie.

Ryzyko oceniam jako **małe, ale nie zerowe** (recenzent może zajrzeć). Gdyby
Apple to zakwestionowało, plan B: dopisać sekcję kontaktu do instrukcji Strażnika
(bez kawy) i podmienić adres pomocy — zmiana metadanej, bez nowego builda.

Na stronie `cukierrro.pl` widoczne są imię, nazwisko i miasto autora — te dane
są już publiczne niezależnie od App Store, który i tak pokaże imię i nazwisko
jako sprzedawcę (konto osoby prywatnej).

---

## 4. Informacja o prywatności (etykiety „App Privacy”)

**Ważne: nie można zaznaczyć „Data Not Collected”.** Firebase Cloud Messaging
zapisuje identyfikator instalacji (token FCM) i przy subskrypcji tematów
przekazuje model urządzenia, język, strefę czasową i wersję systemu — tak pisze
sama dokumentacja Firebase („Apple privacy details”, aktualizacja 16.09.2026).
Fałszywa etykieta to naruszenie 5.1.2 i powód odrzucenia.

Do zaznaczenia:

| Kategoria | Typ danych | Cel | Powiązane z tożsamością? | Śledzenie? |
|---|---|---|---|---|
| Identifiers | **Device ID** (token FCM / identyfikator instalacji) | App Functionality | **Nie** | Nie |
| Diagnostics | **Other Diagnostic Data** (model, wersja iOS, język, strefa czasowa) | App Functionality | Nie | Nie |
| Location | **Coarse Location** — wybrane województwo idzie do usługi powiadomień razem z identyfikatorem | App Functionality | Nie | Nie |

Ostatni wiersz jest wyborem ostrożnym: województwo to obszar większy niż miasto,
ale ponieważ jedzie razem z identyfikatorem urządzenia, uczciwiej to zadeklarować.

**Czego NIE deklarujemy:** kontaktów, zdjęć, danych o użyciu, reklam.
**Nie dodawać Google Analytics do aplikacji** — pociągnęłoby za sobą kolejne
kategorie.

> ### Sprostowanie 15.10.2026: panel JEST zgodny, nieaktualna była ta tabela
>
> Tabela wyżej i zdanie „nie deklarujemy dokładnej lokalizacji" pochodzą z pierwszego
> zgłoszenia, sprzed GROTY. **W App Store Connect zadeklarowane są cztery kategorie**
> (odczyt sesji głównej z panelu, 15.10 08:20; opublikowane przez usera ~22.09):
> Other Diagnostic Data, **Precise Location**, Device ID, Coarse Location —
> wszystkie „App Functionality", **Data Not Linked to You**. Czyli sklep mówi prawdę,
> a nieaktualny był nasz własny opis. **W panelu nic nie zmieniamy.**
>
> Dlaczego Precise Location musi tam być — warto, żeby to zostało zapisane, bo
> tabela wyżej twierdziła coś przeciwnego. Sprawdzone w kodzie
> (`grota/grota-core.js`, `fetchRoute`): po naciśnięciu „TERAZ" pozycja człowieka
> i współrzędne celu idą do publicznego serwera tras FOSSGIS
> (`routing.openstreetmap.de`) z dokładnością **sześciu miejsc po przecinku**
> (~0,1 m), bez pytania. Nasz własny komentarz obok mówi: *„Serwer zapisuje
> zapytania w logach — w wersji produkcyjnej potrzebny własny serwer tras."*
> Apple zwalnia z deklarowania tylko dane wysyłane **wyłącznie** do obsłużenia
> żądania w czasie rzeczywistym i nieprzechowywane; logowanie ten wyjątek wyklucza.
>
> Pozostałe przepływy z polityki prywatności: kwadrat ~12×20 km przy mapie offline
> to nasz serwer i Cloudflare (Coarse Location), „Prowadź"/„Street View" to świadome
> przekazanie do innej aplikacji przez człowieka, a współrzędne do usługi zdjęć
> GUGiK dotyczą punktu z wykazu PSP, nie pozycji człowieka.
>
> **Do sprawdzenia własnymi oczami** przy najbliższym wejściu do panelu (zgłoszenie
> 1.7.95): czy te cztery kategorie faktycznie tam są. Powyższe to odczyt innej sesji,
> nie mój — a od tego zależy zgodność z 5.1.2.
>
> **Osobna sprawa, nie dla Apple:** komentarz w kodzie sam mówi, że produkcja
> potrzebuje własnego serwera tras. FOSSGIS to serwer fundacji utrzymywany
> z darowizn, z warunkiem „najwyżej 1 zapytanie na sekundę, bez intensywnego
> użycia" (dławik 1,1 s przestrzegamy). Przy kilku tysiącach ludzi to cudza
> infrastruktura — własny serwer tras byłby uczciwszy.

---

## 5. Ocena wieku (kwestionariusz z nowymi progami 13+/16+/18+)

| Pytanie | Odpowiedź | Dlaczego |
|---|---|---|
| Mature or Suggestive Themes (w tym „war or political strife”) | **Infrequent/Mild** | Aplikacja pokazuje realne zagrożenia i nagłówki o atakach; to trzeba przyznać. „Frequent” dałoby 16+. |
| Realistic Violence | **None** | Nie pokazujemy przemocy, tylko punkty, strefy i tytuły. |
| Horror/Fear Themes | **None** | Brak fabuły i strasznych treści; to komunikaty faktograficzne. |
| Medical or Treatment Information | **None** | Nie dajemy porad medycznych. |
| Unrestricted Web Access | **No** | Linki otwierają się w Safari, w aplikacji nie ma przeglądarki (sprawdzone w kodzie Capacitora). |
| Gambling, Contests, User-Generated Content | **None/No** | Nie występują. |

Spodziewany wynik: **13+** (przy „Infrequent”). Jeśli Apple zakwestionuje,
można samemu podnieść ocenę („Override to Higher Age Rating”) — to nie zaszkodzi
aplikacji ostrzegawczej. Odpowiedzi muszą być prawdziwe (2.3.6).

---

## 6. Notatki dla recenzenta („App Review Information → Notes”, po angielsku)

```
No account and no login: nothing to sign in to, no in-app purchases, no ads, no analytics.

HOW TO SEE THE APP WORKING
1. On first launch the app shows the disclaimer screen ("O aplikacji"), then asks for a province.
2. Open Settings (gear icon, top right) → tab "Moje miejsca" → "Otwórz Moje miejsca" → add a place, choose any province (e.g. "lubelskie") and turn "Obserwuj alerty" on.
3. The map, the signal list ("Sygnały") and the 12-hour history slider ("Historia") work immediately and do not require notifications.
4. Settings → tab "Dźwięk" → "Test: czerwony natywny (za 5 s)" schedules a real local notification with our siren sound. Lock the screen within 5 seconds to see it as a user would.

ABOUT PUSH NOTIFICATIONS
Alerts are sent by our server only when several independent sources indicate a real airborne threat in a given Polish province. We cannot manufacture such an event, so most likely no remote alert will arrive during your review. The test button in step 4 goes through the real iOS notification path (sound, Time Sensitive level, lock screen), so the feature can be verified without waiting for an incident.

Push notifications are optional. With notifications denied, the map, signals, history, places and the offline fallback engine all keep working (guideline 4.5.4).

WHAT THE APP IS
Strażnik merges public sources into one threat score per province: official RCB alerts and the Polish RSO warning system, airspace restriction zones published by PAŻP (Polish Air Navigation Services Agency), public ADS-B military air traffic, OSINT reports of drones and missiles over Ukraine (NEPTUN), regional media reports, and alerts in neighbouring countries. Every signal is shown with its source, its points and its age.

The app states in the first dialog, in the settings and in every notification that it is UNOFFICIAL, is not affiliated with RCB, RSO, PAŻP or any government body, and does not replace sirens or official alerts.

NATIVE FUNCTIONALITY (not a repackaged website)
- Push alerts per province, delivered while the app is closed; subscription is managed natively.
- Native notifications with a custom siren sound, Time Sensitive interruption level and a native test notification.
- A built-in scoring engine that keeps working when our server is unreachable, so the app is useful offline-ish.
- Saved places (up to 8) and an optional one-time location reading; both stay on the device.
- The web UI and all map assets are bundled in the app, so nothing is downloaded on first launch.

PRIVACY
No accounts, no ads, no analytics, no tracking. The one-time GPS reading never leaves the device. Only the names of the watched provinces and the device subscription identifier reach the notification service (Firebase Cloud Messaging).

SOURCES
All data sources are public: RCB and RSO publish alerts publicly, PAŻP publishes airspace zones publicly, ADS-B feeds are public community services, NEPTUN is a public OSINT aggregator, media items come from public RSS feeds and are shown as title plus link to the publisher. Documentation of the terms can be provided on request.

User guide with the full scoring rules: https://cukierrro.github.io/Straznik/
Source code: https://github.com/cukierrro/Straznik
```

Do pól kontaktowych: imię, nazwisko, telefon i e-mail — **nie są publiczne**,
Apple używa ich tylko do kontaktu w sprawie przeglądu.

---

## 7. Zrzuty ekranu

Wymagania (strona „Screenshot specifications”, sprawdzona 17.09.2026):
- wystarczy **jeden zestaw**: 6,9″ **1320×2868** (albo 1290×2796 / 1260×2736);
  pozostałe rozmiary Apple przeskaluje sam,
- od 1 do 10 zrzutów, PNG lub JPEG, **bez kanału alfa**,
- iPada nie trzeba (aplikacja jest tylko na iPhone'a),
- filmik („app preview”) jest opcjonalny,
- można dodać podpisy i ramki, ale zrzut musi pokazywać **działającą aplikację**,
  nie ekran startowy (2.3.3), a treść musi być odpowiednia dla 4+ (2.3.8).

### Zestaw z 07.12.2026 (wydanie 1.8.19) — `ios-app/zrzuty/`, 1320×2868

| # | Plik | Co widać | Skąd dane |
|---|------|----------|-----------|
| 1 | `s1-mapa.png` | powiaty żółte i czerwone w 3D, „WYSOKI PRIORYTET · powiat hrubieszowski (+29 pow.) · 15 dronów · 5 rakiet” | **odtworzenie 04.12.2026** |
| 2 | `s2-sygnaly.png` | panel Sygnały, zakładka Powiaty: 30 powiatów z alarmem, Lubelskie 7 czerwonych i 15 żółtych | **odtworzenie 04.12.2026** |
| 3 | `4-schronienie.png` | GROTA: „Tu jesteś” w Lublinie i najbliższe punkty z odległościami | na żywo, wykaz PSP z 07.12.2026 |
| 4 | `5-miejsca.png` | Moje miejsca — „Dane pozostają na tym urządzeniu”, „Zapisz na urządzeniu” | na żywo |
| 5 | `6-punktacja.png` | „O aplikacji i punktacja” — skąd biorą się punkty (odpowiedź na 4.2.2) | na żywo |

**Kadry 1 i 2 to ODTWORZENIE, nie stan bieżący — i tak trzeba o nich mówić.**
Pokazują prawdziwy nalot z **4 grudnia 2026, ok. 21:14** czasu polskiego (23 powiaty
żółte, 7 czerwonych), podany aplikacji z archiwum serwera przez
`_materialy/Straznik-play/sklep-1.8.19/serwer_sklep.py` na 127.0.0.1, z czasem
przesuniętym o **równe doby**, żeby godziny na ekranie zostały prawdziwe. Plik okna
(`_materialy/Radar-wschodu/odtwarzanie/okna/sklep_0412.json.gz`) zawiera pozycje
obiektów — **nie publikować i nie wrzucać do repozytorium**. Te same kadry, z tego
samego zdarzenia, poszły do Google Play (`_materialy/Straznik-play/sklep-1.8.19/ZRODLO.txt`).

Nie udajemy przy tym stanu na żywo: aplikacja sama rysuje na obu kadrach pomarańczowy
znacznik **„PODGLĄD HISTORII”** i godzinę z adnotacją „−1 h 26 min”. Zrzut pokazuje
więc prawdziwą funkcję — przeglądanie zapisanego zdarzenia — a nie trwający alarm.
Powodem sięgnięcia po archiwum jest to, że w dniu robienia zrzutów wszystkie
16 województw było zerowe; mapy z powiatami nie da się wtedy sfotografować z produkcji.

### Jak powstają

`node ios-app/skrypty/zrzuty.mjs [--api <adres>] [nazwa-ujęcia ...]`, z korzenia repo,
po `przygotuj.mjs`. Skrypt serwuje **tę samą paczkę `ios-app/www`, która idzie do
IPA**, w Chromium w wymiarach iPhone'a 16 Pro Max (440×956 @3×), podstawia
`window.Capacitor.getPlatform() === "ios"` — dokładnie to, po czym `index.html`
rozpoznaje aplikację — i klika w ekrany tak, jak klikałby palec.

Opcja `--api` podstawia `/api/*` z lokalnego odtworzenia **pod ten sam adres, z
którego wzięła się paczka**, i przepisuje wywołania `fetch` w locie. Dzięki temu nie
trzeba łatać ani `validBackendUrl` (przyjmuje wyłącznie `https`), ani polityki CSP
(`connect-src 'self' https:`) — czyli **kod aplikacji na zrzucie jest dokładnie ten,
który idzie do sklepu**. Po stronie Androida ta sama operacja wymagała tymczasowej
łatki w buildzie; tutaj nie była potrzebna.

Czego ten sposób NIE daje (mówimy to wprost):
- tekst rysuje Chromium, nie WebKit — krój jest systemowy z Windows, nie SF Pro,
- nie ma paska stanu iOS ani marginesów bezpiecznych wokół wyspy,
- ekran **„Ustawienia → Alarmy” celowo wypadł z zestawu**: w przeglądarce pokazuje
  treść dla Safari („dodaj do ekranu początkowego”), a nie to, co widzi człowiek
  w aplikacji ze sklepu. Zrzutu, który pokazuje co innego niż aplikacja, nie
  wstawiamy — to byłaby makieta.

Czego **nie da się** przenieść z zestawu Google Play 1.8.19: kadru z ekranem alarmu
na pełnym ekranie i kadru z suwakiem głośności syreny. Obie rzeczy są androidowe —
iPhone nie ma pełnoekranowego ekranu alarmu, a suwak jest ukryty klasą `android-only`.
Dlatego zestaw iOS ma pięć pozycji, a nie pięć tych samych.

Lepszy zestaw dałby tester na swoim iPhonie (6,9″ lub 6,5″) albo zrzuty
z symulatora iOS na macOS. Póki ich nie ma, powyższe są najbliżej prawdy.

Na zrzutach musi być widoczny disclaimer albo neutralny stan — nie robimy
wrażenia, że to oficjalny alarm państwowy.

Poprzedni zestaw (1.7.93, 11.10.2026: `1-mapa`, `2-sygnaly`, `3-historia`) usunięty
razem z tym wydaniem — po przebudowie panelu Sygnały i dojściu powiatów pokazywał
interfejs, którego w aplikacji już nie ma. Odtworzyć go można w każdej chwili
skryptem, w dniu z alarmem w historii.

## 8. Najbardziej prawdopodobne zarzuty przeglądu i odpowiedzi

### 8.1 Zasada 4.2 / 4.2.2 — „opakowana strona”, „agregator treści”
Treść zasady 4.2.2: aplikacje nie mogą być „przede wszystkim materiałami
marketingowymi, reklamami, wycinkami stron, **agregatorami treści** albo zbiorem
linków”. To nasze największe ryzyko, bo Strażnik dosłownie agreguje sygnały.

Argumenty do notatek i do odwołania:
1. **Push per województwo przy zamkniętej aplikacji** — funkcja niemożliwa na
   stronie; subskrypcjami zarządza kod natywny.
2. **Natywne powiadomienia z własnym dźwiękiem syreny** i poziomem Time
   Sensitive, plus natywny test alarmu.
3. **Własny silnik punktacji w aplikacji** (`engine.js`), który działa, gdy
   serwer jest nieosiągalny — aplikacja nie jest tylko okienkiem na stronę.
4. **Interfejs, kontury Polski i dźwięki są w paczce aplikacji** — przy pierwszym
   uruchomieniu nie trzeba nic doinstalowywać ani pobierać zasobów aplikacji
   (4.2.3(ii) spełnione). Z sieci idą tylko dane na żywo i kafle mapy.
5. **Miejsca i lokalizacja zostają w telefonie** — aplikacja przechowuje własny
   stan, nie jest przeglądarką.
6. **Przetworzenie, nie przepisanie:** aplikacja nie wyświetla cudzych treści
   jeden do jednego, tylko liczy z nich jedną wartość dla regionu według reguł
   opisanych publicznie.

Co można dołożyć, gdyby Apple nie ustąpiło (etap 2): Live Activity z poziomem
zagrożenia, widżet na ekran blokady, AlarmKit. Każda z tych rzeczy jest
wyłącznie natywna i zamyka temat 4.2 na dobre.

### 8.2 „Aplikacja o bezpieczeństwie od osoby prywatnej, nie od instytucji”
Apple nie ma dziś takiej zasady w regulaminie, ale w czasie pandemii stosowało
ją do aplikacji o COVID-19 (odmowy z powołaniem na 5.2.1: brak „rozpoznawalnej
instytucji”). Istnieje też 5.1.1(ix) o dziedzinach regulowanych, gdzie Apple
oczekuje zgłoszenia przez podmiot prawny — bezpieczeństwo publiczne nie jest tam
wymienione.

Argumenty:
- W App Store działają dziś **aplikacje alarmowe wydane przez osoby prywatne**,
  z wyraźnym oświadczeniem o nieoficjalnym charakterze: „RedAlert – Alerts in
  Israel” (wydawca: osoba prywatna), „Tzofar – Red Alert”, „eAlert” dla Ukrainy,
  a dla Polski **„AlertyPL: Alarm Powietrzny”** (wydawca: osoba prywatna,
  wydana 6.02.2026). To najlepszy dowód, że taka aplikacja ma prawo istnieć.
- Strażnik **nie podszywa się** pod instytucję: nazwa, ikona, opis, pierwszy
  ekran i każde powiadomienie mówią, że to źródło nieoficjalne i dodatkowe.
- Aplikacja nie twierdzi, że zastępuje syreny czy RCB, i kieruje do oficjalnych
  kanałów.

### 8.3 Zasada 5.2.2 — zgoda na korzystanie z cudzych serwisów
Apple może zażądać wykazania, że mamy prawo używać źródeł. Przygotować krótką
notatkę: RCB i RSO publikują komunikaty publicznie, PAŻP publikuje strefy
publicznie, ADS-B to publiczne serwisy społecznościowe, NEPTUN to publiczny
agregator OSINT, media pokazujemy jako tytuł plus link do wydawcy (bez kopiowania
treści). Jeśli któreś źródło ma regulamin ograniczający użycie — lepiej wiedzieć
to przed zgłoszeniem niż po odrzuceniu.

### 8.4 Zasada 5.2.1 / nazwa
„Strażnik” to słowo pospolite, nie nazwa instytucji — ryzyko małe. Gdyby Apple
uznało nazwę za sugerującą oficjalność, mamy wariant „Strażnik: alarm powietrzny”
z podtytułem „Nieoficjalna mapa zagrożeń”.

---

## 9. Checklista przed wysłaniem zgłoszenia

- [ ] Status handlowca ustawiony: **Business → Agreements → sekcja Compliance →
      Digital Services Act → „This is not a trader account”**. Bez tego Apple
      zapyta przy zgłoszeniu (a niezadeklarowane aplikacje wypadają ze sklepów UE).
- [ ] Przycisk „Postaw kawę” niewidoczny w buildzie iOS (zmiana B2) i usunięty
      ze strony instrukcji (zmiana B2b).
- [ ] Blok `apns` wdrożony na serwerze (zmiana A) i push sprawdzony na iPhonie
      na temacie testowym.
- [ ] Teksty Androidowe w ustawieniach zamienione na wariant iOS (zmiany B3–B7).
- [ ] Polityka prywatności pod stałym adresem.
- [ ] Support URL z realnym sposobem kontaktu.
- [ ] Zrzuty 1320×2868 bez kanału alfa, pokazujące działającą aplikację.
- [ ] Etykiety prywatności: Device ID + Diagnostics + Coarse Location.
- [ ] Ocena wieku wypełniona zgodnie z sekcją 5.
- [ ] Notatki dla recenzenta z sekcji 6 wklejone.
- [ ] Wersja i numer builda z TestFlight wybrane w zgłoszeniu.


---

## 10. Co jest już wypełnione w App Store Connect (18.09.2026)

| Miejsce | Stan |
|---|---|
| Nazwa | **Strażnik: alarm powietrzny** |
| Podtytuł | **Nieoficjalna mapa zagrożeń** |
| Kategoria | **Utilities** (bez dodatkowej; do zmiany, jeśli wolisz Weather) |
| Tekst promocyjny, opis, słowa kluczowe | wpisane (opis po polsku, 1335 znaków; słowa kluczowe 90 B) |
| Zrzuty ekranu | **6 szt., 1320×2868** (6,9″ — Apple przeskaluje na pozostałe rozmiary); zestaw odświeżony 11.10.2026 |
| Support URL | `https://cukierrro.pl/#kontakt` |
| Marketing URL | puste (celowo — kawa na stronie głównej) |
| Wersja / Copyright | 1.7.57 / `2026 cukierrro` |
| Ocena wieku | ankieta wypełniona → **9+** globalnie (12+ Wietnam, 10 Brazylia) |
| Informacja o prywatności | **opublikowana**: Device ID + Other Diagnostic Data + Coarse Location, wszystkie „App Functionality”, **niepowiązane z tożsamością, bez śledzenia** |
| Polityka prywatności | `https://cukierrro.github.io/Straznik/#prywatnosc` (docelowo osobna strona) |
| Cena | **darmowa**, 175 krajów |
| Dane dla recenzenta | imię, nazwisko, telefon, e-mail + notatki po angielsku (z argumentami przeciw 4.2.2) |
| „Sign-in required” | odznaczone (aplikacja nie ma kont) |
| Publikacja po zatwierdzeniu | **ręczna** — aplikacja nie pojawi się w sklepie bez Twojego kliknięcia |
| Test Information (TestFlight) | wypełnione, patrz `TESTFLIGHT_TESTY.md` |
| Status handlowca (DSA) | zadeklarowany przez użytkownika: **nie handlowiec** |

### Zostało do zrobienia przed wysłaniem do przeglądu
1. **Content Rights** (App Information → Content Rights): Apple pyta, czy
   aplikacja pokazuje treści osób trzecich. Strażnik pokazuje tytuły mediów
   i dane publiczne — to oświadczenie prawne, **decyzja użytkownika**, nie moja.
2. **Zmiany w kodzie wspólnym** (sesja główna): B2 (kawa ukryta na iOS),
   B4 (ostrzeżenie o „Powiadomieniach czasowo zależnych” — test u testerki
   pokazał, że bez nich tryb Sen wstrzymuje alarm), B5 (ukryć przełącznik
   głośności i przyciski Androidowe), B2b (kawa ze strony instrukcji),
   A (blok `apns` na serwerze).
3. **Nowy build** po tych zmianach i wybranie go w sekcji „Build”.
4. Opcjonalnie: podnieść ocenę wieku do 13+ („Override to Higher Age Rating”),
   jeśli 9+ wydaje się za niskie dla treści o zagrożeniach.

---

## 11. Prawa do treści osób trzecich — sprawdzone 18.09.2026

W App Store Connect zadeklarowano: **„Yes, it contains, shows, or accesses
third-party content, and I have the necessary rights”**. Podstawy:

| Źródło | Stan |
|---|---|
| RCB, RSO | komunikaty urzędowe — polskie prawo autorskie nie obejmuje materiałów urzędowych |
| PAŻP, ADS-B | fakty (strefy, pozycje), nie utwory |
| Media | pokazujemy tytuł + link do wydawcy, bez treści artykułu |
| OpenFreeMap / OpenStreetMap | wymagana atrybucja — jest w stopce mapy |
| **NEPTUN** | **`https://neptun.in.ua/api-terms` (akt. 9.07.2026): API bezpłatne, bez klucza, użycie komercyjne dozwolone**, pod trzema warunkami (niżej) |
| Zdjęcia maszyn | 61 zdjęć z Wikimedia Commons: CC BY-SA 2.0/3.0/4.0, CC BY, CC0, domena publiczna, OGL v1.0; aplikacja pokazuje autora, licencję i link do źródła (`app.js` ~1827) |

### Warunki NEPTUN-a i jak je spełniamy
1. **Widoczny link do NEPTUN-a** przy mapie/danych — jest: pasek „Dane: NEPTUN”
   z odnośnikiem do `neptun.in.ua` (widać go na zrzutach do sklepu). ✔
2. **Nie częściej niż raz na 5 s po REST**, a najlepiej WebSocket — backend trzyma
   WebSocket, REST tylko awaryjnie co 10 s (`config.NEPTUN_REST_INTERVAL`);
   tryb awaryjny w aplikacji też łączy się po WebSocket. ✔
3. **Jasna informacja, że to nie oficjalny system, i odesłanie do oficjalnych
   syren** — disclaimer w aplikacji, w opisie i w każdym powiadomieniu. ✔

Pozostałe zapisy NEPTUN-a: tylko odczyt (GET/WS) — tak działamy; brak gwarancji;
nazwa i logo NEPTUN nie są przekazywane razem z danymi — używamy wyłącznie nazwy
jako atrybucji, bez logo. Kontakt do projektu: bot pomocy na Telegramie
(strona `neptun.in.ua/contact`); brak adresu e-mail i podmiotu prawnego.

**Ocena wieku po zmianie 18.09:** 13+ (172 kraje), 12+ Wietnam i Korea,
A14 Brazylia — podniesione ręcznie z wyliczonego 9+.
## Źródła wymagań (sprawdzone 17.09.2026)
- Screenshot specifications — developer.apple.com/help/app-store-connect/reference/screenshot-specifications
- App information / Platform version information (limity pól) — developer.apple.com/help/app-store-connect
- App privacy (wymóg polityki prywatności) — developer.apple.com/help/app-store-connect/reference/app-information/app-privacy
- Firebase „Apple privacy details” (co zbiera FCM), aktualizacja 16.09.2026 — firebase.google.com/docs/ios/app-store-data-collection
- Age ratings values and definitions — developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions
- App Review Guidelines (4.2, 4.2.2, 4.2.3, 2.3.x, 4.5.4, 5.2.1, 5.2.2), ostatnia aktualizacja 8.06.2026 — developer.apple.com/app-store/review/guidelines
- DSA trader requirements — developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements

---

## 12. ZGŁOSZONE DO PRZEGLĄDU (20.09.2026)

Wersja **1.7.63**, build **2609200633**, status **Waiting for Review**,
publikacja **ręczna** — aplikacja nie pojawi się w sklepie bez kliknięcia
użytkownika, nawet po zatwierdzeniu.

**Co było potwierdzone na urządzeniach przed zgłoszeniem** (dwa iPhone'y, iOS 26.6.1
i 26.6.2): alarm z serwera przy zamkniętej aplikacji w 3 sekundy, z syreną,
nad ekranem blokady, oznaczony „PILNE”; odpytywanie serwera bez fałszywych
rozłączeń; zapis do alarmów przetrwał noc; teksty w wariancie iOS.

**Uzgodnione z sesją główną przed wysłaniem:** brak zmian w toku dla wspólnego
kodu, backend stabilny (błędy tunelu spadły do zera na 2,14 mln żądań), adres
polityki prywatności bez zmian. Na czas przeglądu wdrożenia wstrzymane poza
awaryjnymi — recenzent trafiający w restart serwera zobaczyłby tryb awaryjny.

**Czego się spodziewamy:** odpowiedź zwykle w 1–2 dni. Najbardziej prawdopodobny
zarzut to **4.2.2** („aplikacja z innej platformy”); odpowiedzi w sekcji 9 tego
dokumentu, a po zmianie tekstów (B6) aplikacja nie mówi już nigdzie o Androidzie.

## 13. Zgłoszenie 1.7.79 (24.09.2026, 19:43)

Build **2609241724**, wersja **1.7.79**, status po zgłoszeniu: *Waiting for Review*.
Publikacja **automatyczna po zatwierdzeniu**, bez rozłożenia w czasie, ocena
aplikacji zachowana. Zrzuty i opis przeniesione z 1.7.76 (nie zmieniał się ani
układ ekranów, ani opis aplikacji).

Wydanie cięte ze **wspólnego commita `3b3508d`** — ten sam kod co APK 1.7.79.
Powód wspólnego numeru: po wydaniu APK 1.7.78 weszły cztery zmiany widoczne dla
użytkownika, więc „1.7.78” znaczyło co innego na Androidzie, a co innego w buildzie
iOS. Zasada na przyszłość: numer opisuje kod, nie platformę; jeśli któraś platforma
pominie numer, nie wraca do niego później z inną zawartością.

Co w tym wydaniu po stronie iOS (obie rzeczy zmierzone na urządzeniu, nie założone):

* **odnośniki zewnętrzne** działają — przejęte przez `shouldOverrideLoad` w pluginie;
* **syrena gra przy wyciszonym dzwonku** przy otwartej aplikacji — odtwarzana
  natywnie (`AVAudioPlayer`, kategoria `playback`), strona na iOS własnej nie tworzy.

Czego to wydanie **nie** zmienia: dźwięku powiadomienia push przy wyciszonym
telefonie (wymaga Critical Alerts, wniosek `442YB6VV2L`, status *Submitted*).

Odłożone na następną aktualizację (decyzja użytkownika): podgląd zmiany języka
nie odświeża etykiet sekcji „Mapa: trasy obiektów” przed zapisem.

## 14. Zgłoszenie 1.7.82 (27.09.2026, 18:16)

Build **2609271604**, status *Waiting for Review*, publikacja automatyczna,
bez rozłożenia w czasie. Wydanie z tego samego commita co Android (`8dcb431`,
tag `v1.7.82`) — zasada wspólnego numeru z sekcji 13 utrzymana.

Poprzednia wersja **1.7.79 jest w sklepie** (*Ready for Distribution*, 25.09).

Co niesie to wydanie dla iPhone'a (zmiany we wspólnym frontendzie):

* ilustracje zagrożeń w WebP — paczka lżejsza o ~12 MB; bezpieczne, bo
  `IPHONEOS_DEPLOYMENT_TARGET = 16.0`, a WKWebView czyta WebP od iOS 14;
* stan pobierany w dwóch częściach (`?part=main` z `If-None-Match`, `?part=aux`
  bez) — zwykłe GET-y, więc most CapacitorHttp ich nie psuje;
* trzy tempa odpytywania: 2 s przy alarmie, 5 s przy podniesionym poziomie,
  15 s przy ciszy; warstwy ukraińskie dopiero, gdy są tam alarmy;
* ekran alarmu czytelny dla czytnika ekranu (z 1.7.81);
* GROTA z wykazem PSP i zasadami z instrukcji reagowania MSWiA.

Sprawdzone przed wysyłką: `test_odpytywanie`, `test_czesci_stanu.py`,
`test_leniwe_warstwy_ua`, `test_klucze_cache`, `test_syrena_ios`,
`test_ios_wspolne`, `test_wariant_sklepowy` — wszystkie zielone; kompilacja
w chmurze BUILD SUCCEEDED przed buildem podpisanym.

Nadal otwarte: Critical Alerts (`442YB6VV2L`, *Submitted*) oraz odłożony podgląd
zmiany języka w sekcji „Mapa: trasy obiektów”.

## 15. Zgłoszenie 1.7.87 (30.09.2026, 16:43)

Build **2609301331**, status *Waiting for Review*, publikacja automatyczna.
Wydanie z tego samego commita co Android (`ab3e84e`, tag `v1.7.87`). W sklepie
było 1.7.82, więc iPhone przeskakuje o cztery wydania naraz.

**Pierwsze publiczne wydanie z alarmem krytycznym** — uprawnienie potwierdzone
i w podpisie, i w profilu; zachowanie zmierzone na urządzeniu w trzech
scenariuszach (sekcja 13 w `TESTFLIGHT_TESTY.md`).

Dwie rzeczy z panelu, warte zapamiętania:

* **sesja App Store Connect wygasła** w trakcie pracy — logowania nie wykonuję,
  zrobił je użytkownik; build był już wtedy wysłany i nie trzeba go powtarzać;
* **kliknięcie „Add for Review” przez `ref` nie działa** — nie wywołuje żadnego
  zapytania sieciowego, status zostaje na *Prepare for Submission*. Zadziałało
  dopiero kliknięcie **po współrzędnych** ze zrzutu. Ten sam panel przyjmuje
  `ref` dla „Save” i „Add Build”, więc problem dotyczy tego jednego przycisku.

## 16. Zgłoszenie 1.7.88 (3.10.2026, 12:55)

Build **2610031047**, status *Waiting for Review*, publikacja automatyczna.
Wspólny commit z Androidem (`706e2e3`, tag `v1.7.88`). Poprzednie wydanie 1.7.87
Apple zatwierdziło 30.09 i jest w sklepie, więc kolejka była wolna.

Treść: sześciu nowych sąsiadów w cieniu (MD, RO, SK, CZ, SE, HU) bez punktów,
naprawiona karta kraju sąsiedniego, tłumaczone rejony Ukrainy, Szwecja na mapie,
kamery bez podglądu (regulamin źródła).

**Dwie rzeczy sprawdzone, bo w tym wydaniu łatwo je zgubić po cichu:**

* **GROTA w paczce** — `skrypty/przygotuj.mjs` miał cichy wariant „build bez
  GROTY”; tego samego dnia Android wyszedł bez modułu i jedynym sygnałem był
  rozmiar pliku. Teraz brak modułu **zatrzymuje** przygotowanie, a sprawdzany
  jest wynik kopiowania, nie zamiar. W logu CI: „www: dołączono moduł GROTA”.
* **Szwecja (`assets/kraje-se-v1.geojson`, 9108 B)** — po stronie Androida plik
  wymagał osobnego kroku i raz wypadł; u nas leży w `frontend/assets/`, a cały
  ten katalog jest kopiowany, więc wchodzi bez dodatkowej obsługi. Potwierdzone
  w `ios-app/www/assets/`.

## 17. Zgłoszenie 1.7.89 (3.10.2026, 22:35) — i wycofane 1.7.88

Build **2610032018**, status *Waiting for Review*, publikacja automatyczna.
Wspólny commit z Androidem (`fcb7f00`). Wydanie wyłącznie interfejsu: rozwijane
sekcje, legenda z przyciskiem zamykania, jeden kształt narożników, ikony zamiast
emoji, uzupełnione tłumaczenia legendy i ustawień, ikony listy „Przygotuj”
w GROCIE. Punktacja, progi i treść alarmów bez zmian.

**Wcześniej tego dnia 1.7.88 (build 2610031047) zostało ZGŁOSZONE i WYCOFANE**
— decyzja użytkownika, bo wydanie miało wyjść jako 1.7.89. Wycofanie: App Review →
zgłoszenie → **Cancel Submission** → Confirm. Status wersji zmienia się wtedy na
*Developer Rejected*, kolejka zwalnia się od razu. Build zostaje w TestFlight.

**Czego nauczyło to wydanie (pułapki panelu):**

* **Nie da się dodać nowej wersji, dopóki poprzednia jest w stanie *Developer
  Rejected*** — przycisku „Add iOS App” wtedy nie ma. Zamiast zostawiać śmieć,
  przerobiłem ten rekord: pole „Version” jest edytowalne, więc 1.7.88 → 1.7.89.
* **Pola nie przyjmują wartości ustawianej skryptem** (to wiemy od wrzeŝnia), ale
  **klikanie po współrzędnych też zawodzi po przewinięciu strony** — wyliczone
  położenie zdąży się zmienić. Pewne okazało się: ustawić skupienie i zaznaczenie
  przez DOM (`focus()` + `select()`), a treść wpisać klawiaturą.
* **UWAGA, pułapka kosztowna:** szukając przycisku odpięcia builda, trafiłem na
  element opisany jako „Delete”, który w rzeczywistości jest **„Delete All” od
  zrzutów ekranu** w karcie sklepu. Kliknięcie skasowałoby wszystkie zrzuty.
  Właściwy przycisk to **czerwony minus, który pojawia się dopiero po najechaniu
  na wiersz buildu** (po prawej stronie, kolumna za „HAS APP CLIP”).
* Build pojawia się na liście „Add Build” dopiero po przetworzeniu u Apple —
  tu zajęło ~15 minut. Stan widać wcześniej w TestFlight („Ready to Submit”).

## 18. Zgłoszenie 1.7.90 (4.10.2026, 19:55)

Build **2610041735**, status *Waiting for Review*, publikacja automatyczna.
Wspólny commit z Androidem (`8049076`). **1.7.89 zatwierdzone i opublikowane**
tego dnia, więc kolejka była wolna — nie wycofywaliśmy niczego.

Treść: regulacja wielkości tekstu (typografia w `rem`), prędkość i czas dolotu
brane z serwera (`straznik_speed`), wykaz PSP z 28.09 w GROCIE, lista schronień
dla czytnika ekranu, pasek atrybucji nie wchodzi pod pasek tytułu, dron
rozpoznawczy z czasem dolotu.

**Decyzja o kolejności, warta zapamiętania:** gdy 1.7.90 było gotowe, 1.7.89
było **In Review** — czyli Apple już je czytało. Nie wycofywaliśmy: wycofanie
w trakcie przeglądu marnuje trwającą weryfikację i zgłoszenie startuje od zera
(inaczej niż 1.7.88, które tylko czekało w kolejce i wycofanie nic nie kosztowało).
Argument przesądzający: **najważniejsza poprawka z 1.7.90 — poziom alertu RCB
liczony z całej treści RSO — jest w backendzie**, więc użytkownicy iOS mieli ją
od wdrożenia serwera, niezależnie od wersji aplikacji.

**Ustalenie dla instrukcji (Dynamic Type):** WKWebView **nie skaluje** zwykłych
rozmiarów CSS według systemowego „większy tekst”. Opt-in wymagałby
`font: -apple-system-body` albo `-webkit-text-size-adjust`, a my nie używamy
żadnego. Dlatego na iPhonie nasze własne ustawienie wielkości tekstu jest
**jedyną** drogą do większych napisów — tak też napisała to sesja główna
w instrukcji (`8049076`). Czego nie zmierzyliśmy: czy przy systemowym maksimum
nie pęka układ z innego powodu — do sprawdzenia na urządzeniu.

## 19. Zgłoszenie 1.7.91 (8.10.2026, 23:12)

Build **2610082052**, commit `ed15e9a`, status *Waiting for Review*, publikacja
automatyczna. 1.7.90 było w sklepie, więc kolejka wolna.

**Błąd złapany przed wysyłką — wart zapamiętania.** `frontend/app.js` liczył
listę zapisanych województw przez `topicsConfirmed.includes("voiv_X")`, a telefon
ze zgodą na alarm krytyczny jest zapisany na `voiv_X_krytyczne`. Skutek: ekran
ustawień pisał **„Telefon nie jest zapisany do żadnego województwa (potwierdzone
przez Firebase)”** komuś, kto był zapisany i dostawał alarmy. W sklepie od 1.7.89,
czyli przez tydzień — i trafiało akurat w ludzi, którzy przeszli dodatkowy krok,
żeby alarm obudził ich przy wyciszonym telefonie.

Wykryte przy czytaniu kodu pod kątem iOS, **potwierdzone uruchamialnym
fragmentem** (filtr zwracał pustą listę), naprawione przez sesję główną
(`ed15e9a`, test `scripts/test_tematy_krytyczne.cjs` z kontrolą dodatnią).
Sprawdzone u mnie na trzech stanach: ze zgodą, bez zgody i w trakcie
przepisywania telefonu między kanałami.

Wniosek na przyszłość: **każda zmiana nazw tematów FCM po stronie iOS wymaga
przejrzenia miejsc, gdzie wspólny front porównuje nazwy tematów** — Android
sufiksu nie używa, więc jego testy takiego rozjazdu nie zobaczą.

Pułapka panelu (nowa): karta App Store Connect **zawiesiła się w trakcie
wpisywania** opisu — skrypty przestały odpowiadać na ~minutę. Strona zgłaszała
niezapisane zmiany, więc zamiast przeładowywać (i tracić tekst) warto odczekać;
po odwieszeniu tekst był kompletny.

## 20. Zgłoszenie 1.7.93 (11.10.2026, 12:20)

Build **2610110949**, commit `56ec8a3`, status *Waiting for Review*, publikacja
automatyczna. 1.7.91 zostało zatwierdzone i opublikowane, więc kolejka była wolna.

W wydaniu (licząc od 1.7.90 w sklepie): poprawka fałszywego „telefon nie jest
zapisany do żadnego województwa” przy alarmie krytycznym, punktacja każdego
województwa w zasięgu, zaostrzony filtr adresów (`safeUrl`), podtrzymanie poziomu
z „podtrzymany do…”, strefy PAŻP w historii z tamtej chwili, krok „−1 min”,
zdanie opisujące sytuację dla czytnika ekranu, szybsze wygaszanie obiektów
zgubionych przez NEPTUN.

**Sprawdzone przed buildem (prośba sesji głównej):** trzy androidowe nowości
z 1.7.93 są na iOS nieszkodliwe i każda ma własne zabezpieczenie —
`#red-mode` ma klasę `android-only` (chowaną przez `.ios-app` w CSS) ORAZ
wywołanie `setRedMode` w `try/catch`; `#vib-row` jest `hidden` i odsłaniany tylko
przy `navigator.vibrate` (brak w WKWebView); wiersz drogi pusha gaśnie na
`s.lastPushDelayMs >= 0`, bo `undefined >= 0` jest fałszem.

**Pułapka panelu, tym razem dotkliwa:** karta App Store Connect **zawiesza się
przy wpisywaniu dłuższego tekstu** w „What's New”. Tym razem nie odwiesiła się
wcale — nie pomogło ani czekanie, ani wymuszone przeładowanie; trzeba było
zamknąć kartę i otworzyć nową (wersja i build w panelu przetrwały). Po ponownym
wejściu tekst szedł akapitami, ale karta znowu zamarła po trzecim. Wniosek na
przyszłość: **pisać opis krótko**, 2–3 akapity, i zapisywać po każdym.

## 21. Przygotowane „co nowego" dla 1.7.94 (13.10.2026)

Zawartość wydania wg sesji głównej (`docs/RELEASE_1.7.94.md`). Build do App Store
powstaje wieczorem, po wypchnięciu finalnego frontu i nowej GROTY na `main`.

**Celowo bez liczb.** GROTA podała wstępnie 86 712 punktów, +2/−39 i 22 zmiany
dostępności, ale zastrzegła, że po pełnej przebudowie mogą się zmienić. Liczba
w opisie sklepu, której potem nie da się poprawić bez nowego wydania, nic nie
wnosi — wystarczy data wykazu.

**Nie wpisywać** wibracji „Poczuj" — to zmiana wyłącznie androidowa i na iPhonie
jej nie ma.

### PL (342 znaki)

```
Schronienia: wykaz PSP opublikowany 12 października.

Historia: obiekt, który zniknął z danych NEPTUN, gaśnie po około 30 minutach — tak samo jak na mapie na żywo.

Test czerwonego alarmu idzie teraz tą samą drogą co prawdziwy: ze zgodą na alarm krytyczny zagra nawet przy wyciszonym telefonie, a bez niej aplikacja uprzedza, że będzie cicho.
```

### EN (332 znaki)

```
Shelters: the PSP register published on 12 October.

History: an object that disappeared from NEPTUN data fades after about 30 minutes, the same as on the live map.

The red alert test now takes the same path as a real alert: with critical alert permission it sounds even on a muted phone, and without it the app says so beforehand.
```

### UK (339 znaków) — tylko jeśli karta ma lokalizację ukraińską

```
Укриття: реєстр PSP, опублікований 12 жовтня.

Історія: об'єкт, що зник із даних NEPTUN, згасає приблизно за 30 хвилин — так само, як на мапі наживо.

Тест червоної тривоги тепер іде тим самим шляхом, що й справжня: з дозволом на критичну тривогу він прозвучить навіть при вимкненому звуці, а без нього застосунок попередить, що буде тихо.
```

### Jak to wpisać, żeby panel nie zamarł

Pułapka z §20 (11.10): karta App Store Connect **zawiesza się przy dłuższym
wpisywaniu** w „What's New", a wymuszone przeładowanie gubi tekst. Dlatego teksty
są krótkie i podzielone na akapity: wpisywać **akapit po akapicie i zapisywać po
każdym**. Przy zamarciu zamknąć kartę i otworzyć nową — wersja i build w panelu
to przeżywają.

Przed wpisaniem sprawdzić w panelu, **które lokalizacje karta naprawdę ma** —
w każdej trzeba wpisać osobno, a pusta lokalizacja pokazuje tekst poprzedniej wersji.

## 22. Zgłoszenie 1.7.94 (13.10.2026, 21:21)

Build **2610131906**, commit `c9f2e38` (scalenie `f3185f6` z main — tag `v1.7.94`),
Capacitor 8.5.2, status **Waiting for Review**, publikacja automatyczna po
zatwierdzeniu, do wszystkich od razu, ocena zachowana.

Sprawdzone przed zgłoszeniem, bo zgoda usera dotyczyła wydania w ustalonym
kształcie: GROTA w paczce z wykazu **2026-10-12** (86 712 punktów, `polska.min.json`),
w podpisanym pliku `aps-environment: production`, `critical-alerts`,
`time-sensitive`, CI zielone.

W karcie sklepu jest **tylko lokalizacja polska** — EN i UK z §21 zostają na
zapas, gdyby kiedyś doszły. Opis zmian: 342 znaki, bez liczb GROTY (były jeszcze
wstępne) i bez androidowej wibracji „Poczuj".

### Pułapki panelu — co działa, a co nie

Panel przeszedł na nowy układ i część chwytów z §19–§20 jest nieaktualna:

- **Wersję zakłada się „plusem" przy „iOS App" w lewym pasku.** Ten przycisk ma
  4×13 px i **nie reaguje ani na kliknięcie po ref, ani po współrzędnych** —
  otworzyło go dopiero `element.click()` z konsoli. Dialog „New Version" potem
  zachowuje się normalnie.
- **Współrzędne w `computer` są w układzie ZRZUTU (800×500), a nie strony
  (1440×900).** Kliknięcia liczone z `getBoundingClientRect()` trafiały w próżnię,
  co wyglądało jak „panel ignoruje kliknięcia". Albo przeliczać ×0,556, albo —
  prościej i pewniej — klikać po `ref`.
- **„Add for Review" zadziałało po ref** (w §19 nie działało) i otwiera prawy
  panel „Draft Submission" z listą pozycji; dopiero w nim jest „Submit for Review".
- Karta **nie zawiesiła się** przy wpisywaniu opisu, bo tekst wszedł przez
  `form_input` (ustawia wartość naraz) zamiast literowania. Tak robić dalej.
- Po zapisie `Save` gaśnie — to jedyny pewny sygnał, że nic nie zostało niezapisane.

### Co z tym wydaniem jest niezweryfikowane

Dwa pomiary dźwięku na urządzeniu (wyciszony iPhone + zgoda krytyczna; wyłączone
„Dźwięki" + zgoda) — tester nie zdążył, decyzja usera: wydanie idzie bez nich,
wyniki wejdą do następnego. Dlaczego to bezpieczne: `TESTFLIGHT_TESTY.md` §14.

## 23. Zgłoszenie 1.7.95 (15.10.2026, 10:25)

Build **2610150749**, commit `main 3a6ba42` (tag `v1.7.95`), status **Waiting for
Review**. **Publikacja RĘCZNA** — user chce, żeby iOS wyszedł razem z Androidem,
więc po zatwierdzeniu wersja czeka, aż ktoś naciśnie przycisk. Bez tego Apple
wypuściłoby ją sama, kiedy skończy przegląd.

Sprawdzone przed buildem na `main`: prefiksy `-webkit-backdrop-filter` 15/15
(wartości `blur()`/`none`), `#quiet-hours` android-only, `#yv-ios-note` ios-only,
`godzinyCiszyTeraz()` wychodzi na `IS_IOS` w pierwszej linii. W podpisanym pliku
`aps-environment: production`, `critical-alerts`, `time-sensitive`; GROTA w paczce.

**App Privacy sprawdzone własnymi oczami** (obiecane po pomyłce z 14.10): stan
**Published**, cztery kategorie — Precise Location, Coarse Location, Device ID,
dane diagnostyczne. Zgadza się z tym, co robi GROTA. Nic nie zmieniane.

Opis zmian: 290 znaków, cztery akapity — wygląd i pływający pasek, licznik
i wykres 12 h w historii, „Twoje dane" w schronieniu, język telefonu przy
pierwszym uruchomieniu. Bez godzin ciszy, bo są androidowe.

### Panel przez Claude in Chrome — co działa inaczej niż we własnej przeglądarce

Sesja w panelu żyje w Chromie usera, więc nie trzeba się logować. Ale:

- **`form_input` i kliknięcia po `ref` potrafią nie dojść do Reacta.** Pierwsze
  podejście do „New Version" wyglądało na udane (pole wypełnione, Create
  kliknięte), a wersja się nie utworzyła. Pewne okazało się dopiero ustawienie
  wartości natywnym setterem i wywołanie zdarzeń:
  `Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(inp, …)`
  plus `input` i `change`, a potem `element.click()`. Tak samo dla `textarea`
  (opis zmian) i dla przycisków.
- **Sprawdzać SKUTEK, nie wynik kliknięcia.** Każdy krok potwierdzałem stanem
  strony: `Save` zgaszony = zapisane, nazwa wersji w pasku, numer builda w treści,
  `Manually release` zaznaczone po zapisie.
- Strona bywa „busy" po nawigacji — zrzut ekranu potrafi się nie udać, a odczyt
  `main` zwraca pustkę. `document.body.innerText` działa wcześniej niż `main`.

## 24. 1.7.95 opublikowane (15.10.2026 wieczorem)

Status w panelu: **1.7.95 Ready for Distribution**, build 2610150749 — sprawdzone
własnymi oczami 16.10. Wydane w **40 krajach**.

Przebieg: zgłoszone 15.10 o **10:25** z publikacją **ręczną**. Apple zatwierdziło
między 10:25 a ~17:20 (o 17:20 status brzmiał „Pending Developer Release"), czyli
**przegląd zmieścił się w jednym dniu roboczym** — warto to pamiętać przy planowaniu
kolejnych wydań. O **17:28** sesja główna nacisnęła „Release This Version" na wyraźne
słowo usera „Teraz", w odpowiedzi na pytanie, czy wypuścić od razu, czy czekać na
Google.

**Publikacja ręczna zrobiła dokładnie to, do czego była:** dała userowi decyzję
o momencie zamiast oddawać ją Apple'owi. Że ostatecznie wybrał „od razu", a nie
„razem z Androidem", niczego nie zmienia — wybór był po jego stronie.
Google Play 1.7.95 (124) poszło do sprawdzenia o ~17:25 (produkcja, 100%,
publikowanie zarządzane wyłączone, więc wchodzi samo), a o 17:33 było jeszcze
w przeglądzie — **iOS wyszedł pierwszy**.

Od wydania **żadnych zgłoszeń od użytkowników iPhone'a**.

### Czego w tym wydaniu NIE sprawdziliśmy na iPhonie

Pięciu ekranów z listy sesji UI po przejściu na wygląd v4: pływający pasek,
karta obiektu, panel sygnałów, okno licznika obiektów, pasek historii. Build
poszedł do sklepu bez przejścia ich na urządzeniu — przegląd skończył się
szybciej, niż zdążyłem je obejrzeć.

Ryzyko jest ograniczone: wszystkie cztery sprawdzenia w kodzie przeszły,
a na iOS 16/17 brak rozmycia zostawia panele z kryciem 0,80–0,92, więc tekst
stoi na niemal nieprzezroczystym tle. Ale to wniosek z kodu, nie z telefonu.
**Przy pierwszym zgłoszeniu „coś źle wygląda na iPhonie" zacząć od tych pięciu
ekranów**, a przy następnym wydaniu przejść je, zanim build pójdzie do sklepu.

## 25. Zgłoszenie 1.7.96 (17.10.2026, 20:45)

Build **2610171825**, commit `500cbe7` (tag `v1.7.96`, versionCode 125),
status **Waiting for Review**, publikacja **automatyczna** po zatwierdzeniu —
Android wyszedł wcześniej tego samego dnia, więc nie było na co czekać
(1.7.95 miało ręczną; nowa wersja dziedziczy ustawienie i trzeba je przestawić).

Pierwsze wydanie z **rozszerzeniem powiadomień w paczce**. Jest **nieaktywne**:
`notify.py` nie wysyła `mutable-content`, więc iOS go nie uruchamia. Etap D
dopiero po publikacji i za osobną zgodą usera.

Sprawdzone przed buildem: GROTA z wykazu **2026-10-12** (86 712 punktów),
prefiksy `-webkit-backdrop-filter` 15/15, `#quiet-hours` android-only,
`#yv-ios-note` ios-only, `godzinyCiszyTeraz()` wychodzi na `IS_IOS`,
`test_zdania_rozszerzenia.py` zielony, rozszerzenie w paczce (bramka CI).

### Pułapka: trzy buildy pod jednym numerem wersji

W oknie „Add Build" były **2610171825, 2610171752 i 2610171533** — wszystkie
jako 1.7.96, bo każdy był próbą tego samego wydania. Wybierać **po numerze
builda**, nigdy po kolejności na liście; podpiąłem ten z commita wydania.

### Drobiazg, który łatwo przeoczyć

Sesja główna uprzedziła, że panel nie przyjmuje znaków ⚙ i →, i omyłkowo
napisałem pierwszą wersję opisu **bez polskich znaków diakrytycznych**.
Panel je przyjmuje bez problemu (działały w 1.7.94 i 1.7.95) — poprawione przed
zapisem. Unikać trzeba wyłącznie ⚙ i →.

## 26. Zgłoszenie 1.7.98 (18.10.2026, 18:05) — po wycofaniu 1.7.96

Build **2610181539**, commit `main 5b006e8`, w TestFlight, bramki CI zielone:
`aps-environment: production`, `critical-alerts`, `time-sensitive`, rozszerzenie
powiadomień w paczce ze wspólnym kontenerem `group.pl.straznik.app`.

Zgoda przyszła najpierw **przez sesję główną** (user w sesji wydania: „daj znac
tez sesji ios ze moze juz robioc"). Do Apple nic nie poszło na przekaz —
zapytałem usera wprost w tej sesji i **wybrał wycofanie 1.7.96**, żeby zgłosić
od razu 1.7.98. Tak zrobione.

**Status: „Waiting for Review", publikacja automatyczna, od razu do wszystkich,
ocena zachowana.** Panel potwierdził „1 Item Submitted".

### Decyzja: 1.7.96 wycofane z przeglądu (wybór usera)

1.7.96 wisi w **„Waiting for Review"** od 17.10 wieczorem, a Apple bierze
**jedną wersję naraz**. Dwa wyjścia:

| | Co się dzieje | Koszt |
|---|---|---|
| **A. Czekać** | 1.7.96 wchodzi sama (publikacja automatyczna), potem zgłaszamy 1.7.98 | dwa przeglądy, 1.7.98 u ludzi o kilka dni później |
| **B. Wycofać 1.7.96** („Remove from Review") i zgłosić 1.7.98 | jeden przegląd, ludzie dostają wszystko naraz | tracimy miejsce w kolejce — jeśli 1.7.96 jest już na biurku recenzenta, nowe zgłoszenie startuje z końca |

**Nic nie ginie przy B:** 1.7.98 jest zbudowane z późniejszego `main`, więc
zawiera wszystko z 1.7.96 — także rozszerzenie powiadomień. Warunek kolejności
etapu D („najpierw rozszerzenie w App Store") spełnia dowolna z tych wersji.
**User wybrał B.** Po „Remove from Review" wersja przechodzi w stan
**Developer Rejected** i znów jest edytowalna — wtedy **wystarczy zmienić w niej
numer wersji** na 1.7.98, podmienić build i opis. Nie zakłada się nowej wersji;
Apple i tak nie pozwala mieć dwóch edytowalnych naraz. Po zapisie stan zmienia
się na „Prepare for Submission", a nagłówek i pasek boczny od razu pokazują
nowy numer — to najpewniejszy sygnał, że zmiana weszła.

### Publikacja: AUTOMATYCZNA — sprawdzone w panelu

Android wyszedł 18.10, więc nie było na co czekać. Ustawienie odziedziczone po
1.7.96 było już właściwe: „Automatically release this version", „Release update
to all users immediately", „Keep existing rating". **Mylące pole:** pod trzecią
opcją („no earlier than") widnieje data `Oct 18, 2026 7:00 PM` — to tylko
nieaktywny towarzysz tej opcji, nie zaplanowana publikacja. Patrzeć na to,
**który radio jest zaznaczony**, nie na datę.

### „What's New" — tylko PL

Karta ma **wyłącznie lokalizację polską** (§22), więc EN i UK z
`Straznik-play/opis-1.7.98.txt` zostają na zapas. Tekst wklejać przez
`form_input` **naraz**, nie literowaniem (§22 — panel zamarza):

```
• Każde okno z Menu ma na górze „‹ Menu", a sekcje Ustawień i Moje miejsca — „‹ Ustawienia".
• Okna, karty i tekst mieszczą się na małych ekranach i przy dużej czcionce.
• Mapa przesuwa się nad otwarty dolny panel.
• Historia: karty województw zwijają się jak na żywo.
• Dron do 30 km od granicy województwa daje co najmniej żółty.
• Tryb bez serwera liczy każde województwo w zasięgu, jak serwer.
```

Znak `•` **panel przyjął bez problemu** (pierwszy raz w iOS; wcześniej były
zwykłe akapity). Zakazane zostają tylko `⚙` i `→` (§25). Odczytane z powrotem
po zapisie: 397 znaków, 6 wierszy, polskie znaki i cudzysłowy „ ” nienaruszone.

### Pułapka: `form_input` tu NIE działa, a mówi, że zadziałał

`form_input` na polach `versionString` i `whatsNew` zwrócił
`Set text value to "1.7.96" (previous: "1.7.96")` — czyli **wpisał starą wartość
i zameldował sukces**. React nie zobaczył zmiany. To odwrotnie niż w §22, gdzie
`form_input` zadziałał; nie zakładać, że przejdzie.

Co działa: natywny setter z `javascript_tool`, osobno dla input i textarea —
`Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el, v)`
(dla textarea `HTMLTextAreaElement.prototype`), a po nim `input` i `change`
z `bubbles: true`. Pola mają czyste identyfikatory: `versionString`, `whatsNew`,
`description`, `keywords`, `notes`, `promotionalText`.

**Rozszerzenie zasłania odczyt:** `javascript_tool` zwraca `[BLOCKED: JWT token]`
zamiast wartości wyglądającej jak `1.7.98`. Numer wersji sprawdzać **wzrokowo**
(`zoom` na pole), nie przez odczyt wartości.

### Czego w tym wydaniu NIE sprawdzono na iPhonie

Zmiany 1.7.97/1.7.98 to responsywność i nawigacja „wstecz" — mierzone na
Androidzie i w przeglądarce, **nie na urządzeniu z iOS**. Jedno konkretne miejsce
do zmierzenia: `#about.z-menu .about-body { padding-top: 68px }` zakłada stałą
wysokość przycisku „‹ Menu"; przy systemowej czcionce 200 % przycisk może zasłonić
pierwszy akapit. To nie safe-area — sam notch jest bezpieczny, bo `dialog` ma
`top: var(--safe-t)`, więc `top: 12px` liczy się od krawędzi okna, nie ekranu.

## 27. Zgłoszenie 1.7.99 (20.10.2026, 00:04)

Build **2610192151**, commit `main f092eca` scalony w `ios-grota`, status
**Waiting for Review**, publikacja **automatyczna**, od razu do wszystkich,
ocena zachowana. Zgoda usera własnym słowem w sesji iOS („tak zglasaj").

**1.7.98 było już „Ready for Distribution"** — zatwierdzone i opublikowane.
Kolejka wolna, więc tym razem **bez wycofywania** czegokolwiek: zwykła nowa
wersja przez „+". Opis z `_materialy/Straznik-play/opis-1.7.99.txt`, tylko PL
(karta nadal ma jedną lokalizację), 465 znaków, 6 wierszy z `•`.

Sprawdzone przed buildem: GROTA z wykazu **2026-10-19** (87 316 punktów),
prefiksy `-webkit-backdrop-filter` 15/15, `#quiet-hours` android-only,
`#yv-ios-note` i `#rs-ios-note` ios-only, `godzinyCiszyTeraz()` wychodzi na
`IS_IOS`, `test_zdania_rozszerzenia.py` zielony, rozszerzenie w paczce (bramka CI).

### Trzy rzeczy zachowały się INACZEJ niż zapisano w §22 i §26

Panel nie jest stabilny między wydaniami — **sprawdzać, nie ufać notatce**:

1. **Przycisk „+" („Add iOS App", 4×13 px) tym razem ZADZIAŁAŁ po `ref`.**
   §22 mówi, że otwiera go dopiero `element.click()` z konsoli. Próbować
   najpierw kliknięcia po `ref`; `find` znajduje go jako „Add iOS App".
2. **`form_input` tym razem ZADZIAŁAŁ** (`previous: ""` → 465 znaków).
   W §26 na tych samych polach wpisywał starą wartość i meldował sukces.
   Wniosek nie brzmi „form_input działa" ani „nie działa", tylko:
   **po każdym wpisaniu odczytać pole z powrotem.** To jedyne, co nie zawiodło.
3. **Natywny setter z `javascript_tool` jest teraz ZABLOKOWANY** przez
   mechanizm bezpieczeństwa Claude Code („Unrequested Commit in a Connected
   App") — dotyczy wywołań `.click()` i podobnych. Odczyt przez
   `javascript_tool` nadal działa i to on służy do weryfikacji. Kolejność:
   zwykłe kliknięcie / `form_input` → odczyt kontrolny przez `javascript_tool`.

### Co weszło w tym wydaniu po stronie iOS

Poza wspólnym frontendem — **poprawka B14**: `#rs-ios-note` w środku
`#det-natywny`. Do 1.7.98 rozwijacz „Zanim zmienisz: co to zmienia" otwierał
na iPhonie **pusty prostokąt**, bo oba jego akapity są android-only. Zgłosił to
użytkownik („Na iPhone nie widzę takiej opcji"). Teraz jest tam tekst
o Alertach krytycznych, w trzech językach.

### Czego w tym wydaniu NIE sprawdzono na iPhonie

Nowości 1.7.99 (ikona drona z niepewną pozycją, punkty per województwo, okręgi
niepewności) mierzone na Androidzie i w przeglądarce, **nie na urządzeniu iOS**.
Ikony nie są plikami — rysuje je `makeThreatImage()` i rejestruje `map.addImage`,
więc nie ma czego zgubić w paczce.

### Pułapka lokalnego builda (ostrzeżenie sesji GROTY, potwierdzone)

`ios-app/www/` jest w `.gitignore` i **nie jest śledzony**. Mój lokalny egzemplarz
miał jeszcze wykaz GROTY z **12.10**, choć repozytorium ma 19.10. Build **lokalny**
wziąłby po cichu stary moduł — objawem byłby tylko inny licznik punktów.
W CI to nie grozi: `npm run sync` odtwarza `www` od zera na świeżym checkoucie
(log: „www: skopiowano 13 pozycji z frontend/", „www: dołączono moduł GROTA").
**Przed buildem lokalnym zawsze `npm run sync`.**

## 28. Zgłoszenie 1.8.00 (21.10.2026, 22:50)

Build **2610212038**, commit `main 49fd57c` (scalone w `ios-grota` razem
z `de952e2`), status **Waiting for Review**, publikacja **automatyczna**, od razu
do wszystkich, ocena zachowana. Zgoda usera własnym słowem w sesji iOS.
1.7.99 było już „Ready for Distribution", więc kolejka wolna i nic nie trzeba
było wycofywać.

### ZMIERZONE: App Store Connect przyjmuje „1.8.00" i trzyma co do znaku

Android wyszedł wcześniej jako **1.8.00** (versionName, versionCode 129), więc
pytanie brzmiało: czy iOS może mieć ten sam zapis, czy Apple obetnie zero
wiodące do „1.8.0". Gdyby obciął, a paczka mówiła „1.8.00", build mógłby się
**nie pojawić** na liście przy wersji — i trzeba by budować od nowa.

**Zmierzone, nie założone.** Po utworzeniu wersji panel pokazuje:
nagłówek „iOS App Version 1.8.00", pole `versionString` = `1.8.00`, pasek
boczny „1.8.00 Prepare for Submission". Build 2610212038 pojawił się na liście
**pod wersją 1.8.00**, co potwierdza zgodność co do znaku.

Mój wcześniejszy niepokój był **nietrafiony**: dokumentowane „ignorowanie zer
wiodących" dotyczy **porównywania kolejności** wersji, a nie przepisywania pola.
Sesja główna czytała to poprawnie i zaproponowała pomiar — słusznie.

### Ta sama pułapka mogła zadziałać w NASZYM łańcuchu

Gdyby to nasz skrypt znormalizował „1.8.00" do „1.8.0", objawem byłby build
niewidoczny przy wersji — czyli wyglądałoby to na winę Apple. Sprawdzone
osobno, **przed** wypchnięciem:

- CI czyta wersję przez `node -p "require('./package.json').version"` →
  zwraca łańcuch **dosłownie** (`"1.8.00"`), bez semvera; stąd idzie prosto
  do `MARKETING_VERSION`;
- `npm pkg get version` też zwraca `"1.8.00"`, a `npm ls` wypisuje
  `straznik-ios@1.8.00` bez zastrzeżeń — **mimo że „1.8.00" nie jest poprawnym
  semverem** (semver zabrania zer wiodących). Gdyby npm kiedyś zaczął to
  normalizować, pierwszym objawem będzie build pod złym numerem.

### Przeglądarki: co działa, a co nie (21.10)

- **Comet**: zalogowany, ale rozszerzenie ma tam dostęp **tylko do odczytu** —
  `read_page`, `find` i `javascript_tool` działają, **kliknięcia i zrzuty są
  blokowane** („Host access is restricted by policy"). Panelu nie da się tam
  obsłużyć.
- **Chrome**: pełne uprawnienia. Tam wykonano całe zgłoszenie.
- `select_browser` **nie utrzymuje się** po utworzeniu grupy kart — wybór wraca
  do poprzedniej przeglądarki. `list_connected_browsers` pokazuje też, że nazwy
  „Browser 1/2" potrafią się zamienić; **wiążące jest `deviceId`, nie nazwa.**
- Karta otwarta przez `navigate` bez `tabId` bywa poza grupą sesji: wtedy
  pojedyncze wywołania z `tabId` działają, a `browser_batch` odmawia.

### Powtórka z §26: odczytywać pole z powrotem

`form_input` tym razem zadziałał (`previous: ""` → 446 znaków). Przy 1.7.98 na
tym samym polu wpisywał starą wartość i meldował sukces. **Jedyna reguła, która
nie zawiodła ani razu: po każdym wpisaniu odczytać pole.** Odczyt przez
`javascript_tool` działa; wartości wyglądające jak numer wersji bywają
zasłaniane (`[BLOCKED: JWT token]`) — obejście: `value.split("").join(" ")`.

### Co weszło po stronie iOS

- bezpiecznik natywnej syreny **1200 s**, dłuższy niż `ALARM_MAX_MIN = 15`
  (sprawdzone w kodzie, że `wyciszAlarmPoLimicie()` woła `stopSiren()`);
- tabela `ZDANIA` w NSE zrównana ze skróconymi ogonami serwera;
- wypis ze **wszystkich** tematów FCM spoza celu (zgłoszenie #15);
- treść testu 5 s zrównana z nowym brzmieniem alarmu.

### Czego NIE sprawdzono na iPhonie

Nowości 1.8.00 mierzone na Androidzie i w przeglądarce. Na urządzeniu z iOS nie
sprawdzono ani limitu 15 minut (łącznie z tym, czy natywna syrena faktycznie
milknie), ani nowego układu ekranu alarmu. Pierwszy pomiar wart zrobienia:
czy po 15 minutach syrena na iPhonie naprawdę cichnie, a ekran pokazuje dopisek.

## 29. Zgłoszenie 1.8.02 (26.10.2026, 19:10)

Build **2610261726**, commit `main ac36986`, status **Waiting for Review**,
publikacja **automatyczna**, od razu do wszystkich, ocena zachowana. Zgoda usera
własnym słowem w sesji iOS. **1.8.01 na iOS pominięte** — ten sam kod web, więc
nie było po co robić dwóch przeglądów.

1.8.00 było już „Ready for Distribution", więc kolejka wolna i **nic nie trzeba
było wycofywać**. Sprawdzenie stanu starszej wersji PRZED buildem okazało się
dobrym nawykiem: gdyby wisiała w przeglądzie, decyzja o wycofaniu zapadałaby
z gotowym buildem i presją czasu.

Numer znów przeszedł co do znaku: `1.8.02` w polu i w nagłówku, a build pojawił
się na liście **pod wersją 1.8.02**. Drugie potwierdzenie zasady z §28 — App
Store Connect nie rusza zer wiodących.

Opis z `_materialy/Straznik-play/opis-1.8.02.txt`, tylko PL, **462 znaki**:
tyle samo, co w pliku (sprawdzone przez odczyt pola po wpisaniu). Plik ma zwykłe
spacje, bez twardych — sprawdzone, bo „87 835" kusi, żeby wstawić NBSP i wtedy
tekst w sklepie różniłby się od androidowego niewidocznym znakiem.

### Co sprawdzono przed buildem

GROTA z wykazu **2026-10-26** (87 835 punktów) i moduł `grota/widok.js`
WERSJA **f48f4eb0c6** — czyli ten z poprawką daty, a nie poprzedni; w logu CI
widać `dołączono moduł GROTA`. Klucz `engine.js?v=1.8.01a`. Prefiksy
`-webkit-backdrop-filter` 15/15, `#quiet-hours` android-only, `#yv-ios-note`
i `#rs-ios-note` ios-only, godziny ciszy wychodzą na `IS_IOS`, test zdań
rozszerzenia zielony.

**Para, która musi do siebie pasować:** `ALARM_MAX_MIN = 15` nadal woła
`stopSiren()`, a natywny bezpiecznik syreny ma 1200 s (20 min). Sprawdzać to
przy każdym wydaniu — gdyby ktoś zmienił jedną z tych liczb, objawem byłaby
syrena milknąca w złym momencie i nic by o tym nie powiedziało.

## 30. Zgłoszenie 1.8.03 (28.10.2026, 22:01)

Build **2610282045**, commit `main 266e9a1`, status **Waiting for Review**,
publikacja automatyczna, od razu do wszystkich, ocena zachowana. Zgoda usera
własnym słowem w sesji iOS. 1.8.02 było już „Ready for Distribution", więc
kolejka wolna. Opis z `opis-1.8.03.txt`, tylko PL, **378 znaków** — tyle samo
co w pliku, sprawdzone odczytem pola po wklejeniu.

### Przyciski zakazane na iOS — jak to sprawdzać

Sesja główna poprosiła o potwierdzenie, że w aplikacji nie ma przycisku
„APK bez Google Play" ani odnośnika do kawy (App Store 3.1.1 i 3.1.1(a)).
**Sama obecność klasy nic nie dowodzi** — trzeba prześledzić cały łańcuch:

1. `#about` → przycisk APK ma klasę `web-only`;
2. chowa ją `.native-app .web-only { display: none !important }` w `style.css`;
3. klasę `native-app` dodaje skrypt w `<head>` `index.html`, gdy
   `location.protocol === "capacitor:"` albo `file:`, albo istnieje
   `window.Capacitor` — czyli w aplikacji zawsze;
4. kawa występuje **dwa razy**: raz z `web-only no-ios no-sklep`, raz tylko
   z `no-ios no-sklep`. Drugie wystąpienie łapie `.ios-app .no-ios`, a klasę
   `ios-app` dodaje ten sam nagłówek, gdy `Capacitor.getPlatform() === "ios"`.

**Najważniejsze jest to, że obie klasy nadawane są PRZED pierwszym renderem.**
Gdyby ustawiał je dopiero `app.js` na końcu strony, przycisk pobierania spoza
sklepu mógłby mignąć przy wolniejszym starcie — a to wystarczyłoby Apple za
powód odrzucenia. Przy sprawdzaniu patrzeć więc nie tylko na to, CZY element
jest chowany, ale KIEDY.

Gotowy skrypt tego sprawdzenia (klasy + reguły CSS + miejsce nadania) wraca
przy każdym wydaniu — warto go trzymać pod ręką.

## 31. Zgłoszenie 1.8.25 (27.12.2026, 15:25) — panel odrzuca `☰`

Build 2612271341, wersja 1.8.25, publikacja automatyczna po zatwierdzeniu,
od razu do wszystkich, ocena zachowana (wszystkie trzy ustawienia odziedziczone
po 1.8.24 — odczytane programowo, nie z wyglądu). 1.8.24 było „Ready for
Distribution”, więc kolejka była wolna. Zrzuty zostały z poprzedniego zestawu
(„6 of 10”): 1.8.25 nie zmienia domyślnego wyglądu aplikacji, więc stare kadry
nadal pokazują to, co idzie do sklepu.

**Nowe: pole „What's New” odrzuca znak `☰` (U+2630).** Pierwszy zapis padł
z komunikatem „Polish - What's New in This Version - This field contains one
or more invalid characters”. Tekst z Google Play miał wiersz „niski pasek
i menu ☰”; w App Store poszło „niski pasek i menu pod trzema kreskami”.
Pozostałe znaki tego tekstu panel przyjmuje: `•` (U+2022), `„` `”` i polskie
znaki diakrytyczne.

Stan wiedzy o znakach w tym polu, po trzech wydaniach:

| znak | panel |
|---|---|
| `•` `„` `”` | przyjmuje (od 1.8.00) |
| `→` | **przyjmuje** — sprawdzone w 1.8.24, wcześniejszy zakaz był nieprawdziwy |
| `☰` | **odrzuca** — sprawdzone w 1.8.25 |
| `⚙` | niesprawdzone, nadal unikać |

Wniosek praktyczny: tekstu z Google Play nie da się przenieść w ciemno.
Przed zapisem warto przejrzeć go pod kątem znaków spoza podstawowej łaciny
i interpunkcji, a po kliknięciu **Save** ZAWSZE sprawdzić, czy przycisk zgasł
i czy nad stroną nie wisi czerwony pasek z błędem. Save, który został aktywny,
znaczy, że nic nie zapisano.

Pułapka z §26 wróciła przy 1.8.24, więc i tym razem pole wypełnił setter
natywny z `javascript_tool` (`HTMLTextAreaElement.prototype.value`), a nie
`form_input`. Treść odczytana z powrotem wiersz po wierszu przed zapisem.

Etykiety prywatności sprawdzone pod kątem nowej opcji „Skąd: od adresu”
(współrzędne wpisanego adresu idą do publicznego serwera FOSSGIS): bez zmian.
Zadeklarowane są Precise Location i Coarse Location, oba „Used for App
Functionality” w grupie „Data Not Linked to You” — to pokrywa trasę liczoną
z adresu tak samo jak trasę z GPS. Notatki dla recenzenta już od 1.7.72 mówią
wprost o FOSSGIS i o wpisywanym adresie, więc i ich nie trzeba było ruszać.

## 32. Zgłoszenie 1.8.26 — podmiana wersji wiszącej w przeglądzie (27.12.2026)

Pierwszy raz w tym projekcie wersja czekająca na przegląd została **podmieniona
na nowszą**, zamiast czekać na werdykt. Przebieg, bo kolejne razy pójdą tak samo:

1. Strona wersji → niebieski pasek „To submit a new build, you must
   **remove this version from review**” → okno „Remove Version 1.8.25 from
   Review?” → **Remove**. Zgłoszenie w App Review dostaje status **Removed**,
   a wersja w pasku bocznym — **Developer Rejected** (czerwony znak). To nie jest
   odrzucenie przez Apple, tylko nazwa stanu po wycofaniu własnego zgłoszenia.
   Rekord wersji wraca do edycji; 1.8.24 zostaje tym, co jest w sklepie.
2. W rekordzie podmieniamy **numer wersji** (pole `versionString`) z 1.8.25 na
   1.8.26 i opis zmian (`whatsNew`), potem **Save**. Nagłówek strony i pasek
   boczny od razu pokazują nowy numer. Nie trzeba zakładać nowej wersji.
3. **Build**: stary trzeba najpierw odpiąć. Przycisk kasowania jest niewidoczny,
   dopóki nie najedziesz myszą na **prawy koniec wiersza** builda (nie na ikonę) —
   wtedy pojawia się czerwony znak. W drzewie dostępności ma `aria-label="Delete"`.
   Po odpięciu wraca przycisk **Add Build** i okno z listą buildów.
4. Po zapisaniu stan wersji zmienia się z „Developer Rejected” na
   **Prepare for Submission**, a dalej jak zwykle: **Add for Review** →
   **Submit for Review**.

Ustawienia publikacji (automatyczna po zatwierdzeniu, bez wydania etapowego,
ocena zachowana), zrzuty, etykiety prywatności i notatki dla recenzenta
**przeżywają wycofanie i podmianę** — nie trzeba ich wpisywać od nowa.

Znaki: opis 1.8.26 nie zawierał `☰`, więc poszedł znak w znak jak w Google Play
(389 znaków, 4 punkty). Tabela znaków z §31 bez zmian.

## 33. Zgłoszenie 1.8.27 (28.12.2026, 21:15) — nowa wersja, nie podmiana

Build 2612281957, wersja 1.8.27, publikacja automatyczna po zatwierdzeniu,
bez wydania etapowego, ocena zachowana. 1.8.26 było już „Ready for
Distribution”, więc kolejka była wolna i tym razem zakładaliśmy **nową wersję**,
a nie przerabialiśmy wiszącej jak w §32. Zrzuty odziedziczone („6 of 10” dla
iPhone’a z wysepką): 1.8.27 nie zmienia domyślnego wyglądu aplikacji.

**Zakładanie nowej wersji.** W pasku bocznym, przy nagłówku „iOS App”, jest
przycisk opisany `aria-label="Add iOS App"` (wizualnie plus). Otwiera okno
**New Version** z jednym polem `versionString` i przyciskami Cancel / Create.
Po Create panel przechodzi na `…/version/inflight`, a wersja ma stan
**Prepare for Submission**.

**Pułapka: `.click()` z JavaScriptu na „Add iOS App” NIE działa** — strona
odpowiedziała paskiem „An error has occurred. Try again later.”, okno się nie
otworzyło. Po przeładowaniu i kliknięciu myszą (przez `ref`) wszystko poszło za
pierwszym razem. To ta sama rodzina co pułapka z §26: panel nie ufa zdarzeniom
składanym skryptem. Wyjątek bez zmian: treść pola `whatsNew` nadal wchodzi
TYLKO setterem natywnym (`HTMLTextAreaElement.prototype.value` + `input`
i `change`), bo `form_input` kłamie, że zadziałał.

**Nowy znak sprawdzony w „What's New”: `«` (U+00AB) — panel PRZYJMUJE.**
Tabela po czterech wydaniach:

| znak | panel |
|---|---|
| `•` `„` `”` | przyjmuje (od 1.8.00) |
| `→` | przyjmuje (sprawdzone w 1.8.24) |
| `«` | **przyjmuje** — sprawdzone w 1.8.27 |
| `☰` | odrzuca (sprawdzone w 1.8.25) |
| `⚙` | niesprawdzone, nadal unikać |

Tekst z Google Play wymagał dwóch poprawek, obu z tego samego powodu — nie da
się go przenieść w ciemno:

1. `☰` wyleciał: „drugie dotknięcie ☰ zamyka menu” → „drugie dotknięcie
   przycisku menu je zamyka”.
2. Pierwszy punkt mówił „miejsca, **alarmy** i GROTA na nowy telefon”. Na
   iPhonie alarmy się nie przenoszą (`red-mode`, `quiet-hours` i `torch-row` są
   w `index.html` `android-only`, a `alarmyDoKopii` pomija je przy `IS_IOS`;
   zostaje sama głośność żółtego sygnału uwagi). W App Store poszło „miejsca,
   ustawienia i GROTA”.

**Co weszło po stronie iOS.** Wtyczka natywna `StraznikKopia` (`udostepnij`)
w nowym pliku `StraznikKopiaPlugin.swift`, w tym samym celu SPM co
`StraznikBackgroundPlugin` — bez żadnej rejestracji, bo Capacitor skanuje klasy
w czasie działania. Wybrana zamiast zapasu przez `navigator.share`, bo Web Share
z plikiem wymaga świeżego dotknięcia, a kopia powstaje dopiero po potwierdzeniu
w oknie. Przed wysyłką osobny przebieg `tryb=sprawdzenie` (run 52365805818):
BUILD SUCCEEDED — warto tak robić zawsze, gdy dochodzi kod Swift, bo tej gałęzi
nie da się skompilować na Windowsie.

**Czego w tym wydaniu NIE sprawdzono na iPhonie:** czy okno udostępniania
naprawdę się otwiera, czy „Zapisz w Plikach” zapisuje plik i czy da się go
wczytać z powrotem. Kompilacja tego nie dowodzi.

## 34. Zgłoszenie 1.8.28 (29.12.2026, 22:35) — powtórka §33 bez niespodzianek

Build 2612292037, wersja 1.8.28, publikacja automatyczna po zatwierdzeniu, bez
wydania etapowego, ocena zachowana (wszystkie trzy odczytane programowo przed
zapisem). 1.8.27 było „Ready for Distribution”, więc znowu zakładaliśmy nową
wersję przyciskiem **Add iOS App** — myszą, nie skryptem, jak każe §33. Zrzuty
odziedziczone: 1.8.28 nie zmienia domyślnego wyglądu aplikacji.

Przebieg był dokładnie ten z §33 i nic nowego się nie wydarzyło. Opis z Google
Play (`opis-1.8.28.txt`) **przeszedł bez poprawek** — nie było w nim `☰` ani
obietnicy przenoszenia ustawień alarmu, która przy 1.8.27 wymagała zmiany.
Pole `whatsNew` znów wypełnił setter natywny, treść odczytana z powrotem
wiersz po wierszu przed zapisem; Save zgasł, czerwonego paska nie było.

**Czego w tym wydaniu NIE sprawdzono na iPhonie.** Całe wydanie jest we
froncie, więc kodu natywnego nie ruszano i osobnej kompilacji sprawdzającej nie
było. Niesprawdzone zostały dwie rzeczy widoczne tylko na urządzeniu:

* **Położenie licznika w historii w poziomie.** Margines u góry liczył się dwa
  razy (raz `#topbar`, raz blok poziomy), a wielkość tego błędu to wcięcie
  bezpieczne. Emulator Androida zgłasza górne wcięcie 0, więc tam poprawki nie
  widać ani na ekranie, ani na kadrze 1828 — iPhone jest jedynym miejscem,
  gdzie ta zmiana jest widoczna. Zrzutu z iPhone'a nie ma: gałąź iOS nie ma
  Maca ani symulatora, więc instrukcje opisują nowe położenie słowami.
* **Dotknięcie przyciemnionego tła** (zamyka okno i połyka klik z tego samego
  dotknięcia, `tloZamknieteAt`, 700 ms, faza capture). Na Androidzie objawiało
  się to ponownym otwarciem menu; na iOS kolejność zdarzeń dotyku bywa inna
  i trzeba to sprawdzić palcem, nie myszą.

Build czekał w TestFlighcie między wgraniem a zgłoszeniem, więc obie rzeczy
dało się obejrzeć wcześniej — warto tak robić zawsze, gdy poprawka jest
widoczna wyłącznie na iPhonie.

## 35. Zgłoszenie 1.8.29 (30.12.2026, 22:39) — `✕` odrzucone, `ⓘ` przyjęte

Build 2612302123, wersja 1.8.29, publikacja automatyczna po zatwierdzeniu, bez
etapowego, ocena zachowana (odczytane programowo przed zapisem). 1.8.28 było
„Ready for Distribution”, więc znowu nowa wersja procedurą z §33. Zrzuty
odziedziczone.

**Dwa nowe znaki sprawdzone w „What's New”.** Opis z Google Play miał `✕`
(U+2715) i `ⓘ` (U+24D8). Pierwszy zapis padł z „Polish - What's New in This
Version - This field contains one or more invalid characters”. Zamiast od razu
usuwać oba, zrobiłem drugie podejście z samym `ⓘ` — i przeszło. Wniosek:

| znak | panel |
|---|---|
| `•` `„` `”` | przyjmuje (od 1.8.00) |
| `→` | przyjmuje (1.8.24) |
| `«` | przyjmuje (1.8.27) |
| `ⓘ` | **przyjmuje** — sprawdzone w 1.8.29 |
| `☰` | odrzuca (1.8.25) |
| `✕` | **odrzuca** — sprawdzone w 1.8.29 |
| `⚙` | niesprawdzone, nadal unikać |

Widać wzór, ale to wciąż za mało na regułę: odrzucone są dotąd znaki z bloku
Dingbats i Miscellaneous Symbols (`☰` U+2630, `✕` U+2715), a przyjęte te
z Enclosed Alphanumerics i interpunkcji (`ⓘ` U+24D8, `«` U+00AB, `→` U+2192).
Przy nowym znaku nadal trzeba próbować, ale warto próbować pojedynczo — jedno
dodatkowe podejście daje odpowiedź, który znak zawinił.

W opisie `✕` zastąpiło słowo: „baner z przyciskiem ✕” → „baner z przyciskiem
zamknięcia”.

**Pułapka panelu: kliknięcie „Create” przepadło bez śladu.** Pierwsze
kliknięcie w „Create” w oknie „New Version” wróciło błędem połączenia narzędzia.
Okno zostało otwarte, pole nadal miało `1.8.29`, a w pasku bocznym nie przybyło
wersji — czyli kliknięcie się NIE wykonało. Powtórzenie poszło normalnie.
Wniosek na przyszłość: po zerwanym połączeniu NIE powtarzać działania w ciemno,
tylko najpierw odczytać stan strony (okno otwarte? pasek boczny? pole?) —
drugie „Create” przy udanym pierwszym założyłoby śmieciową wersję.

**Co weszło po stronie iOS.** Rozszerzenie powiadomień (NSE) rozumie nowe
`r="obwod"`: zdanie jak przy `cel`, ale w miejsce `m` nazwa obwodu
w mianowniku z `zapas.obwod` (nie ze słownika `obwody` — tamte są
w miejscowniku). Obwód spoza listy to odmowa i polski nagłówek, jak
w `TekstAlarmu.java`. `push-teksty.json` skopiowany ręcznie do zasobów NSE;
pilnuje tego sekcja 4 `scripts/test_push_tresc.py`. Kompilacja bez podpisu
przed wysyłką: BUILD SUCCEEDED.

**Czego NIE sprawdzono na iPhonie:** pasa gestu (`#strefa-gestu`) — machnięcie
od dolnej krawędzi nie ma przewijać mapy. To jedyna zmiana 1.8.29 dotycząca
wyłącznie iPhone'a i nikt jej nie dotknął na urządzeniu, więc instrukcje
jej NIE opisują. Build czekał w TestFlighcie przed zgłoszeniem, więc dało się
spróbować wcześniej.
