/* Strażnik UI localisation. Language changes presentation only: source data,
   scoring, region identifiers and FCM topics always keep their canonical form. */
(function () {
  "use strict";

  const JEZYKI = ["pl", "en", "uk"];
  // Opis suwaka „Głośność syreny Strażnika” (1.8.19) — PL musi być znak w znak jak w index.html.
  const SL_NOTE_PL = "Niezależnie od budzika: Strażnik nie przestawia już suwaka „Alarmy” w Androidzie, tylko gra ciszej względem niego. Na ekranie alarmu syrena gra dokładnie tyle, przy banerze (telefon w użyciu) — najbliższy niższy poziom: 100, 75, 50 albo 25% (poniżej 25% — 25%, cichszego nie ma). 0% wycisza syrenę, a pełny ekran i wibracja zostają.";
  const SL_NOTE_EN = "Independent of your alarm clock: Strażnik no longer changes the Android “Alarms” volume, it plays quieter relative to it. On the alert screen the siren plays exactly at this level; with a banner (phone in use) at the nearest lower level: 100, 75, 50 or 25% (below 25% it stays at 25%, there is no quieter one). 0% mutes the siren, while the full screen and vibration stay.";
  const saved = localStorage.getItem("straznik_lang");
  /* Bez zapisanego wyboru (przegląd UI 14.10.2026, decyzja D2): w APLIKACJI język
     telefonu — tak samo jak GROTA (grota/jezyk.js), inaczej przy angielskim telefonie
     Strażnik był po polsku, a GROTA po angielsku. uk / *-UA → ukraiński, pl → polski,
     inny → angielski. Na STRONIE zostaje polski: robot wyszukiwarki ma przeglądarkę
     po angielsku i zaindeksowałby polską stronę po angielsku. Wyboru nie zapisujemy —
     dopiero użytkownik zapisuje go w ustawieniach. */
  const wykryty = () => {
    if (!document.documentElement.classList.contains("native-app")) return "pl";
    const tel = (navigator.languages && navigator.languages[0]) || navigator.language || "pl";
    if (/^pl/i.test(tel)) return "pl";
    if (/^uk/i.test(tel) || /-UA$/i.test(tel)) return "uk";
    return "en";
  };
  let lang = JEZYKI.includes(saved) ? saved : wykryty();

  const EN = {
    // Legenda: rozdzielenie dronów jest nasze, nie źródła (04.10.2026).
    "Źródło w praktyce nie rozróżnia Shahedów i zwykłych BSP — przychodzą jako „Dron / BpSP”. Dron odrzutowy rozpoznajemy po opisie i zaznaczamy w karcie obiektu.": "In practice the source does not tell Shaheds apart from ordinary UAVs — they arrive as “Drone / UAV”. A jet drone is recognised from the description and marked on the object card.",
    "Sąsiedzi (cień)": "Neighbours (shadow)",
    /* Legenda w calosci — slownik CALYCH napisow, bo translateStatic chodzi
       po wezlach tekstowych. Brakujacy wpis zostaje po polsku bez slowa. */
    "Obiekty": "Objects",
    "dane NEPTUN, nad Ukrainą": "NEPTUN data, over Ukraine",
    "Dron FPV": "FPV drone",
    "lokalny, krótki zasięg": "local, short range",
    "MiG-31K": "MiG-31K",
    "nosiciel": "carrier",
    "Oznaczenia wokół ikony": "Markings around the icon",
    "Kurs nieznany": "Unknown heading",
    "ikona nie jest obracana": "the icon is not rotated",
    "Pozycja niepewna": "Uncertain position",
    "meldunek o kierunku lotu, nie namiar — liczy się słabiej": "a report of the flight direction, not a fix — counts less",
    "Pulsujący pierścień": "Pulsing ring",
    "obiekt liczy się teraz do punktów": "the object counts towards points right now",
    "Okrąg": "Circle",
    "gdzie obiekt może być (±km); domyślnie dla dotkniętego i przy granicy": "where the object may be (±km); by default for the tapped one and near the border",
    "Przerywana linia": "Dashed line",
    "trasa przelotu": "flight path",
    "Lotnictwo": "Aviation",
    "ADS-B, jawny transponder": "ADS-B, open transponder",
    "Samolot wojskowy": "Military aircraft",
    "Śmigłowiec wojskowy": "Military helicopter",
    "dotknij maszyny: model, przeznaczenie, operator": "tap an aircraft: model, role, operator",
    "Województwa": "Provinces",
    "suma punktów z 60 minut": "60-minute point total",
    "0–1,9 pkt": "0–1.9 pts",
    "spokojnie": "calm",
    "od 2 pkt": "from 2 pts",
    "podwyższona uwaga": "elevated attention",
    "od 4 pkt z potwierdzeniem": "from 4 pts with confirmation",
    "wysoki priorytet": "high priority",
    "Przygaszony": "Dimmed",
    "kolor tylko od sąsiadów, bez alarmu": "colour from neighbours only, no alert",
    "Obwód UA z alarmem powietrznym": "Ukrainian oblast with an air-raid alert",
    "takim, który daje punkty": "one that adds points",
    "Wysokość bryły 3D rośnie z liczbą punktów. Dotknij obiektu lub województwa po szczegóły.": "The height of the 3D block grows with the number of points. Tap an object or a province for details.",
    "Powiaty mają wyższy próg żółtego: od 2,5 pkt, a przy granicy (do 40 km) od 2 pkt, jak województwa. Czerwony jak u województw — od 4 pkt z potwierdzeniem.": "Counties have a higher yellow threshold: from 2.5 pts, or from 2 pts near the border (up to 40 km), as for provinces. Red as for provinces — from 4 pts with confirmation.",
    "Alarmy u sąsiadów": "Alerts in neighbouring countries",
    "kolor na mapie poza Polską": "colour on the map outside Poland",
    "Rejon Ukrainy — poziom czerwony": "Ukrainian district — red level",
    "Rejon Ukrainy — poziom żółty": "Ukrainian district — yellow level",
    "Litwa, Łotwa, Estonia": "Lithuania, Latvia, Estonia",
    "alarm według mediów — podnosi punkty na północy": "alert reported by the media — adds points in the north",
    "Mołdawia, Rumunia, Słowacja, Czechy, Szwecja, Węgry": "Moldova, Romania, Slovakia, Czechia, Sweden, Hungary",
    "pokazujemy, ale na razie bez punktów": "shown, but for now without points",
    "Strefy PAŻP": "PAŻP zones",
    "tylko informacyjnie": "information only",
    "Strefa stała": "Standing zone",
    "stoi tu od dawna": "it has been here for a long time",
    "Strefa włączona ostatnio": "Recently activated zone",
    "D / R / ADHOC / TSA": "D / R / ADHOC / TSA",
    "Warstwa stref nie dodaje punktów — punktuje tylko rzadka strefa D/R/NPZ/ADHOC od ziemi nad wschodem lub północą. Dotknij strefy po opis.": "The zone layer adds no points — only a rare D/R/NPZ/ADHOC zone from the ground up over the east or north scores. Tap a zone for details.",
    "mapa zagrożeń z powietrza · Polska": "air threat map · Poland",
    "Pobierz aplikację": "Download app", "⬇ Pobierz aplikację": "⬇ Download app",
    "⬇ Pobierz na Androida": "⬇ Get it for Android", "⬇ Pobierz na iOS": "⬇ Get it for iOS",
    "⬇ APK bez Google Play": "⬇ APK without Google Play", "☕ Postaw kawę": "☕ Buy me a coffee",
    "Instrukcja": "User guide", "📖 Instrukcja": "📖 User guide",
    "Postaw kawę": "Buy me a coffee", "☕ Postaw kawę": "☕ Buy me a coffee", "Legenda": "Legend", "Menu": "Menu",
    "☕ Postaw kawę autorowi": "☕ Buy the author a coffee", "Bałtyk": "Baltic",
    "Sąsiedzi": "Neighbours",
    "łączenie…": "connecting…", "teraz": "now", "NA ŻYWO": "LIVE",
    "Zamknij": "Close", "Zamknij panel": "Close panel", "Źródła mapy": "Map sources",
    "Sygnały": "Signals", "Obiekty ≤ 250 km od granicy": "Objects ≤ 250 km from the border",
    "Lotnictwo wojskowe (ADS-B)": "Military aviation (ADS-B)", "nad PL-wschód": "over eastern Poland",
    "Legenda symboli": "Symbol legend", "Obiekty (Dane: NEPTUN, nad Ukrainą)": "Objects (Data: NEPTUN, over Ukraine)",
    "Dron / BpSP": "Drone / UAV", "Dron Shahed": "Shahed drone", "Dron FPV (lokalny)": "FPV drone (local)",
    "Dron rozpoznawczy": "Reconnaissance drone", "Rakieta manewrująca": "Cruise missile",
    "Rakieta balistyczna": "Ballistic missile", "Bomba kierowana KAB": "KAB guided bomb",
    "MiG-31K (nosiciel)": "MiG-31K (carrier)", "Obiekt nierozpoznany": "Unidentified object",
    "kurs nieznany — ikona nie jest obracana": "unknown heading — the icon is not rotated",
    "obwód UA z alarmem powietrznym, który daje punkty": "Ukrainian oblast with an air-raid alert that adds points",
    "Alarmy u sąsiadów (bez punktów)": "Alerts in neighbouring countries (no points)",
    "rejon Ukrainy z alarmem — poziom czerwony": "Ukrainian district with an alert — red level",
    "rejon Ukrainy z alarmem — poziom żółty": "Ukrainian district with an alert — yellow level",
    "Litwa, Łotwa, Estonia — alarm ogłoszony (wg mediów)": "Lithuania, Latvia, Estonia — alert declared (per media)",
    "pulsujący pierścień — obiekt liczy się teraz do punktów": "pulsing ring — the object currently adds points",
    "okrąg = gdzie obiekt może być (±km, rośnie z wiekiem meldunku)": "circle = where the object may be (±km, grows with report age)",
    "przerywana linia = trasa przelotu": "dashed line = flight path",
    "samolot wojskowy (ADS-B, jawny transponder)": "military aircraft (ADS-B, public transponder)",
    "śmigłowiec wojskowy (ADS-B) —": "military helicopter (ADS-B) —",
    "kliknij maszynę: model, przeznaczenie, operator": "select an aircraft: model, role and operator",
    "wysokość bryły 3D rośnie z liczbą punktów;": "3D height increases with the point total;",
    "kliknij obiekt lub województwo po szczegóły": "select an object or province for details",
    "Województwa (suma pkt z 60 min)": "Provinces (60-minute point total)",
    "Strefy PAŻP (tylko informacyjnie)": "PAŻP zones (information only)",
    "strefa stała — stoi tu od dawna": "standing zone — it has been here for a long time",
    "strefa włączona ostatnio (D / R / ADHOC / TSA)": "recently activated zone (D / R / ADHOC / TSA)",
    "strefy": "zones",
    "0–1.9 pkt — spokojnie": "0–1.9 pts — calm", "≥ 2 pkt — podwyższona uwaga": "≥ 2 pts — elevated attention",
    "≥ 4 pkt + potwierdzenie — wysoki priorytet": "≥ 4 pts + confirmation — high priority",
    "+0,5–1": "+0.5–1", "alarm +0,3": "alert +0.3", "+0,5": "+0.5",
    "przygaszony — kolor tylko od sąsiadów, bez alarmu": "dimmed — colour from neighbours only, no alert",
    "WYSOKI PRIORYTET": "HIGH PRIORITY", "PODWYŻSZONA UWAGA": "ELEVATED ATTENTION",
    "POTWIERDZAM — wycisz alarm": "ACKNOWLEDGE — silence alert",
    "Schronienie — gdzie najbliżej": "Shelter — nearest",
    "Schronienie — w aplikacji na telefon": "Shelter — in the phone app",
    "Moja lokalizacja": "My location", "Województwo": "Province", "Wykryj z GPS": "Detect with GPS",
    "Moje miejsca": "My places", "Otwórz Moje miejsca": "Open My places",
    "Nie zapisano jeszcze żadnego miejsca.": "No saved places yet.",
    "Lokalizacja jest wyłączona.": "Location is off.",
    "Włącz powiadomienia w tej przeglądarce": "Turn on notifications in this browser",
    "Wyłącz powiadomienia w tej przeglądarce": "Turn off notifications in this browser",
    "Zgoda na alarm pełnoekranowy": "Check full-screen alert permission",
    "◎ Pobierz pozycję jeden raz": "◎ Read location once",
    "Usuń zapisaną pozycję": "Remove saved position",
    "Alarmy przy zamkniętej aplikacji": "Alerts while the app is closed",
    "Ustawienia powiadomień": "Notification settings", "Zgoda na alarm pełnoekranowy": "Full-screen alert permission",
    "Wyłącz oszczędzanie baterii": "Disable battery optimisation", "Sygnały dźwiękowe": "Alert sounds",
    "Ustawienia powiadomień": "Notification settings",
    "Wyłącz oszczędzanie baterii": "Disable battery optimisation",
    "Test: uwaga": "Test: attention", "Test: syrena": "Test: siren", "Test: pełny alarm": "Test: full alert",
    "Język": "Language", "Wersja aplikacji": "App version", "Sprawdź aktualizacje": "Check for updates",
    "Zaawansowane: wspólny backend": "Advanced: shared backend", "Adres serwera (opcjonalnie)": "Server address (optional)",
    "Anuluj": "Cancel", "Zapisz": "Save", "Nie teraz": "Not now", "Włącz powiadomienia": "Enable notifications",
    "Język interfejsu": "Interface language", "Polski": "Polish", "Angielski": "English",
    "📍 Wykryj z GPS": "📍 Detect with GPS", "▶ Test: uwaga": "▶ Test: attention",
    "▶ Test: syrena": "▶ Test: siren", "▶ Test: pełny alarm": "▶ Test: full alert",
    "⬆ Sprawdź aktualizacje": "⬆ Check for updates",
    "brak sygnałów": "no signals", "poniżej progu": "below threshold", "brak": "none", "— brak —": "— none —",
    "(okno": "(window", "min)": "min)",
    "Dane:": "Data:", "(agregator OSINT — nie radar; zawsze sprawdzaj confidence i ±km)": "(OSINT aggregator — not radar; always check confidence and ±km)",
    "Mapa:": "Map:",
    "(agregator OSINT — nie radar) · ADS-B: © adsb.lol (ODbL) · PAŻP · RCB · Mapa:": "(OSINT aggregator — not radar) · ADS-B: © adsb.lol (ODbL) · PAŻP · RCB · Map:",
    "(agregator OSINT — nie radar; zawsze sprawdzaj confidence i ±km) · ADS-B: © adsb.lol (ODbL) · Mapa:": "(OSINT aggregator — not radar; always check confidence and ±km) · ADS-B: © adsb.lol (ODbL) · Map:",
  };

  const VOIV_EN = {
    "dolnośląskie":"Lower Silesian", "kujawsko-pomorskie":"Kuyavian-Pomeranian",
    "lubelskie":"Lublin", "lubuskie":"Lubusz", "łódzkie":"Łódź", "małopolskie":"Lesser Poland",
    "mazowieckie":"Masovian", "opolskie":"Opole", "podkarpackie":"Subcarpathian",
    "podlaskie":"Podlaskie", "pomorskie":"Pomeranian", "śląskie":"Silesian",
    "świętokrzyskie":"Świętokrzyskie", "warmińsko-mazurskie":"Warmian-Masurian",
    "wielkopolskie":"Greater Poland", "zachodniopomorskie":"West Pomeranian"
  };
  const TYPE_EN = { uav:"Drone / UAV", shahed:"Shahed drone", fpv:"FPV drone", recon:"Reconnaissance drone",
    missile:"Cruise missile", cruise:"Cruise missile", ballistic:"Ballistic missile", kab:"KAB guided bomb",
    mig31k:"MiG-31K (carrier)", unknown:"Unidentified object" };
  const CONF_EN = { high:"high", medium:"medium", low:"low" };

  /* Ukrainski (od 23.09.2026). Ta sama zasada co w GROCIE: kluczem jest polski
     tekst ze zrodla, a brak tlumaczenia spada na angielski, nie na pusty napis. */
  const UK = {
    "Sąsiedzi (cień)": "Сусіди (тінь)",
    "mapa zagrożeń z powietrza · Polska": "мапа повітряних загроз · Польща",
    "Pobierz aplikację": "Завантажити застосунок", "⬇ Pobierz aplikację": "⬇ Завантажити застосунок",
    "⬇ Pobierz na Androida": "⬇ Завантажити для Android", "⬇ Pobierz na iOS": "⬇ Завантажити для iOS",
    "⬇ APK bez Google Play": "⬇ APK без Google Play", "☕ Postaw kawę": "☕ Пригостити кавою",
    "Instrukcja": "Інструкція", "📖 Instrukcja": "📖 Інструкція",
    "Postaw kawę": "Пригостити кавою", "☕ Postaw kawę": "☕ Пригостити кавою", "Legenda": "Легенда",
    "☕ Postaw kawę autorowi": "☕ Пригостити автора кавою", "Bałtyk": "Балтика",
    "Sąsiedzi": "Сусіди",
    "łączenie…": "з\u2019єднання…", "teraz": "зараз", "NA ŻYWO": "НАЖИВО",
    "Zamknij": "Закрити", "Zamknij panel": "Закрити панель", "Źródła mapy": "Джерела мапи",
    "Sygnały": "Сигнали", "Obiekty ≤ 250 km od granicy": "Об\u2019єкти ≤ 250 км від кордону",
    "Lotnictwo wojskowe (ADS-B)": "Військова авіація (ADS-B)", "nad PL-wschód": "над сходом Польщі",
    "Legenda symboli": "Легенда символів", "Obiekty (Dane: NEPTUN, nad Ukrainą)": "Об\u2019єкти (Дані: NEPTUN, над Україною)",
    "Dron / BpSP": "Дрон / БпЛА", "Dron Shahed": "Дрон Shahed", "Dron FPV (lokalny)": "FPV-дрон (локальний)",
    "Dron rozpoznawczy": "Розвідувальний дрон", "Rakieta manewrująca": "Крилата ракета",
    "Rakieta balistyczna": "Балістична ракета", "Bomba kierowana KAB": "Керована авіабомба (КАБ)",
    "MiG-31K (nosiciel)": "МіГ-31К (носій)", "Obiekt nierozpoznany": "Невпізнаний об\u2019єкт",
    "kurs nieznany — ikona nie jest obracana": "курс невідомий — іконка не обертається",
    "obwód UA z alarmem powietrznym, który daje punkty": "область України з повітряною тривогою, яка додає бали",
    "Alarmy u sąsiadów (bez punktów)": "Тривоги в сусідніх країнах (без балів)",
    "rejon Ukrainy z alarmem — poziom czerwony": "район України з тривогою — червоний рівень",
    "rejon Ukrainy z alarmem — poziom żółty": "район України з тривогою — жовтий рівень",
    "Litwa, Łotwa, Estonia — alarm ogłoszony (wg mediów)": "Литва, Латвія, Естонія — оголошено тривогу (за ЗМІ)",
    "pulsujący pierścień — obiekt liczy się teraz do punktów": "пульсуюче кільце — об\u2019єкт зараз додає бали",
    "okrąg = gdzie obiekt może być (±km, rośnie z wiekiem meldunku)": "коло = де об'єкт може бути (±км, зростає з віком повідомлення)",
    "przerywana linia = trasa przelotu": "пунктир = пройдений шлях",
    "samolot wojskowy (ADS-B, jawny transponder)": "військовий літак (ADS-B, відкритий транспондер)",
    "śmigłowiec wojskowy (ADS-B) —": "військовий гелікоптер (ADS-B) —",
    "kliknij maszynę: model, przeznaczenie, operator": "торкніться машини: модель, призначення, оператор",
    "wysokość bryły 3D rośnie z liczbą punktów;": "висота 3D-фігури зростає разом із кількістю балів;",
    "kliknij obiekt lub województwo po szczegóły": "торкніться об\u2019єкта або воєводства, щоб побачити деталі",
    "Województwa (suma pkt z 60 min)": "Воєводства (сума балів за 60 хв)",
    "Strefy PAŻP (tylko informacyjnie)": "Зони PAŻP (лише інформативно)",
    "strefa stała — stoi tu od dawna": "постійна зона — діє тут давно",
    "strefa włączona ostatnio (D / R / ADHOC / TSA)": "нещодавно активована зона (D / R / ADHOC / TSA)",
    "strefy": "зони",
    "0–1.9 pkt — spokojnie": "0–1,9 бала — спокійно", "≥ 2 pkt — podwyższona uwaga": "≥ 2 бали — підвищена увага",
    "≥ 4 pkt + potwierdzenie — wysoki priorytet": "≥ 4 бали + підтвердження — високий пріоритет",
    "+0,5–1": "+0,5–1", "alarm +0,3": "тривога +0,3", "+0,5": "+0,5",
    "przygaszony — kolor tylko od sąsiadów, bez alarmu": "приглушений — колір лише від сусідів, без тривоги",
    "WYSOKI PRIORYTET": "ВИСОКИЙ ПРІОРИТЕТ", "PODWYŻSZONA UWAGA": "ПІДВИЩЕНА УВАГА",
    "POTWIERDZAM — wycisz alarm": "ПІДТВЕРДЖУЮ — вимкнути тривогу",
    "Schronienie — gdzie najbliżej": "Укриття — де найближче",
    "Schronienie — w aplikacji na telefon": "Укриття — у застосунку на телефон",
    "Moja lokalizacja": "Моє місцеперебування", "Województwo": "Воєводство", "Wykryj z GPS": "Визначити за GPS",
    "Moje miejsca": "Мої місця", "Otwórz Moje miejsca": "Відкрити Мої місця",
    "Nie zapisano jeszcze żadnego miejsca.": "Ще не збережено жодного місця.",
    "Lokalizacja jest wyłączona.": "Місцеперебування вимкнено.",
    "Włącz powiadomienia w tej przeglądarce": "🔔 Увімкнути сповіщення в цьому браузері",
    "Wyłącz powiadomienia w tej przeglądarce": "🔕 Вимкнути сповіщення в цьому браузері",
    "Zgoda na alarm pełnoekranowy": "Перевірити дозвіл на повноекранну тривогу",
    "◎ Pobierz pozycję jeden raz": "◎ Зчитати місцеперебування один раз",
    "Usuń zapisaną pozycję": "Видалити збережену позицію",
    "Alarmy przy zamkniętej aplikacji": "Тривоги, коли застосунок закритий",
    "Ustawienia powiadomień": "Налаштування сповіщень", "Zgoda na alarm pełnoekranowy": "Дозвіл на повноекранну тривогу",
    "Wyłącz oszczędzanie baterii": "Вимкнути економію батареї", "Sygnały dźwiękowe": "Звукові сигнали",
    "Ustawienia powiadomień": "Налаштування сповіщень",
    "Wyłącz oszczędzanie baterii": "Вимкнути економію батареї",
    "Test: uwaga": "Тест: увага", "Test: syrena": "Тест: сирена", "Test: pełny alarm": "Тест: повна тривога",
    "Język": "Мова", "Wersja aplikacji": "Версія застосунку", "Sprawdź aktualizacje": "Перевірити оновлення",
    "Zaawansowane: wspólny backend": "Додатково: спільний сервер", "Adres serwera (opcjonalnie)": "Адреса сервера (необов\u2019язково)",
    "Anuluj": "Скасувати", "Zapisz": "Зберегти", "Nie teraz": "Не зараз", "Włącz powiadomienia": "Увімкнути сповіщення",
    "Język interfejsu": "Мова інтерфейсу", "Polski": "Польська", "Angielski": "Англійська",
    "📍 Wykryj z GPS": "📍 Визначити за GPS", "▶ Test: uwaga": "▶ Тест: увага",
    "▶ Test: syrena": "▶ Тест: сирена", "▶ Test: pełny alarm": "▶ Тест: повна тривога",
    "⬆ Sprawdź aktualizacje": "⬆ Перевірити оновлення",
    "brak sygnałów": "немає сигналів", "poniżej progu": "нижче порога", "brak": "немає", "— brak —": "— немає —",
    "(okno": "(вікно", "min)": "хв)",
    "Dane:": "Дані:", "(agregator OSINT — nie radar; zawsze sprawdzaj confidence i ±km)": "(агрегатор OSINT — не радар; завжди перевіряйте достовірність і ±км)",
    "Mapa:": "Мапа:",
    "(agregator OSINT — nie radar) · ADS-B: © adsb.lol (ODbL) · PAŻP · RCB · Mapa:": "(агрегатор OSINT — не радар) · ADS-B: © adsb.lol (ODbL) · PAŻP · RCB · Мапа:",
    "(agregator OSINT — nie radar; zawsze sprawdzaj confidence i ±km) · ADS-B: © adsb.lol (ODbL) · Mapa:": "(агрегатор OSINT — не радар; завжди перевіряйте достовірність і ±км) · ADS-B: © adsb.lol (ODbL) · Мапа:",
  };

  const VOIV_UK = {
    "dolnośląskie":"Нижньосілезьке", "kujawsko-pomorskie":"Куявсько-Поморське",
    "lubelskie":"Люблінське", "lubuskie":"Любуське", "łódzkie":"Лодзьке", "małopolskie":"Малопольське",
    "mazowieckie":"Мазовецьке", "opolskie":"Опольське", "podkarpackie":"Підкарпатське",
    "podlaskie":"Підляське", "pomorskie":"Поморське", "śląskie":"Сілезьке",
    "świętokrzyskie":"Свентокшиське", "warmińsko-mazurskie":"Вармінсько-Мазурське",
    "wielkopolskie":"Великопольське", "zachodniopomorskie":"Західнопоморське"
  };
  const TYPE_UK = { uav:"Дрон / БпЛА", shahed:"Дрон Shahed", fpv:"FPV-дрон", recon:"Розвідувальний дрон",
    missile:"Крилата ракета", cruise:"Крилата ракета", ballistic:"Балістична ракета", kab:"Керована авіабомба (КАБ)",
    mig31k:"МіГ-31К (носій)", unknown:"Невпізнаний об\u2019єкт" };
  const CONF_UK = { high:"висока", medium:"середня", low:"низька" };

  // Ukrainski bierze najpierw slownik UK, a gdy czegos w nim brakuje - angielski.
  // Polski tekst zostaje tylko w polskiej wersji: mieszanka PL i UK bylaby nieczytelna.
  function tr(s) {
    if (lang === "pl") return s;
    if (lang === "uk") return UK[s] || EN[s] || s;
    return EN[s] || s;
  }
  function voiv(s) {
    if (lang === "pl") return s;
    return (lang === "uk" ? VOIV_UK[s] || VOIV_EN[s] : VOIV_EN[s]) || s;
  }
  function type(s, fallback) {
    if (lang === "pl") return fallback || s;
    return (lang === "uk" ? TYPE_UK[s] || TYPE_EN[s] : TYPE_EN[s]) || fallback || s;
  }
  function confidence(s, fallback) {
    if (lang === "pl") return fallback || s;
    return (lang === "uk" ? CONF_UK[s] || CONF_EN[s] : CONF_EN[s]) || fallback || s;
  }
  // Trzy warianty w jednym miejscu — dla tekstow skladanych w app.js.
  // Brak ukrainskiego (trzeci argument pominiety) spada na angielski.
  function t(pl, en, uk) {
    if (lang === "pl") return pl;
    if (lang === "uk") return uk !== undefined ? uk : en;
    return en;
  }
  function set(next) {
    localStorage.setItem("straznik_lang", JEZYKI.includes(next) ? next : "pl");
    location.reload();
  }

  /* Opis zgody na przebicie trybu Nie przeszkadzać. Trzymany raz, bo używa go
     zarówno podgląd języka, jak i pełne przełączenie na angielski. */
  const DND_NOTE_PL = "Tryb <b>Nie przeszkadzać</b> domyślnie przepuszcza alarmy, więc czerwony "
    + "przechodzi przez niego bez żadnych zgód, a żółty zostaje wyciszony — to zwykle jest dokładnie "
    + "to, o co chodzi w nocy. Jeśli jednak wyłączysz w wyjątkach Nie przeszkadzać pozycję "
    + "<b>Alarmy</b>, czerwony przestanie się pokazywać. Przycisk „Alarm mimo Nie przeszkadzać” pozwala to naprawić: po "
    + "przyznaniu <b>dostępu do trybu Nie przeszkadzać</b> alarm pokaże się na pełnym ekranie i "
    + "zapali ekran także wtedy. <b>Dźwięku to nie przywróci</b> — system trzyma wtedy głośność "
    + "alarmów wyciszoną — a tryb <b>„Całkowita cisza”</b> blokuje alarm niezależnie od tej zgody. "
    + "Zgoda jest dobrowolna i możesz ją w każdej chwili cofnąć.";
  const DND_NOTE_EN = "<b>Do Not Disturb</b> allows alarms by default, so a red alert gets through "
    + "it without any extra permission while yellow is silenced — at night that is usually exactly "
    + "what you want. If you do turn <b>Alarms</b> off in the Do Not Disturb exceptions, red stops "
    + "appearing. The “Alert despite Do Not Disturb” button fixes that: once you grant <b>Do Not Disturb access</b>, the alert "
    + "shows full screen and wakes the display even then. <b>It does not bring the sound back</b> — "
    + "the system keeps the alarm volume muted — and <b>“Total silence”</b> blocks the alert "
    + "regardless of this permission. The permission is optional and you can withdraw it at any time.";

  /* Sekcja „Mapa: trasy obiektów”: nagłówek, etykiety obu list, ich opcje i akapit
     pod nimi. Trzymana raz, bo używa jej i podgląd języka w ustawieniach, i pełne
     przełączenie strony na angielski — wcześniej opisywał ją tylko translateStatic,
     więc w podglądzie przed zapisem zostawała w poprzednim języku (24.09.2026).
     Ukraiński powstaje z angielskiego niżej, w ukrainize(), stąd tylko dwa warianty. */
  function trailSection(en) {
    const head = document.getElementById("trail-head");
    if (head) head.textContent = en ? "Object tracks" : "Trasy obiektów";
    // Tryb dla daltonistów (1.8.24)
    const daltHead = document.getElementById("dalt-head");
    if (daltHead) daltHead.textContent = en ? "Colour-blind mode" : "Tryb dla daltonistów";
    const daltLabel = document.getElementById("dalt-label");
    if (daltLabel?.firstChild) daltLabel.firstChild.nodeValue = (en ? "Colours that are easier to tell apart" : "Kolory łatwiejsze do odróżnienia") + " ";
    for (const o of document.getElementById("set-daltonizm")?.options || []) o.textContent = en ? { 1: "On", 0: "Off" }[o.value] : { 1: "Włączony", 0: "Wyłączony" }[o.value];
    const daltNote = document.getElementById("dalt-note");
    if (daltNote) daltNote.innerHTML = en
      ? "Alert levels, object icons and arrows, alerts in Ukraine, source lights and banners in colours chosen for colour vision deficiency. Red is darker and yellow lighter, so they also differ in brightness. Works in both looks; alerts and points do not change. <span class=\"web-only\">Changing it reloads the page.</span><span class=\"app-only\">Changing it reloads the app.</span>"
      : "Poziomy alarmu, ikony i groty obiektów, alarmy w Ukrainie, diody źródeł i banery w kolorach dobranych pod zaburzenia widzenia barw. Czerwony jest ciemniejszy, żółty jaśniejszy, więc różnią się też jasnością. Działa w obu wyglądach, alarmy i punkty bez zmian. <span class=\"web-only\">Zmiana przeładowuje stronę.</span><span class=\"app-only\">Zmiana przeładowuje aplikację.</span>";
    // Lekki tryb (28.11.2026; w aplikacji od 1.8.23). Opcje po WARTOŚCI: w aplikacji nie ma „Automatycznie”
    const lekkiHead = document.getElementById("lekki-head");
    if (lekkiHead) lekkiHead.textContent = en ? "Light mode" : "Lekki tryb";
    const lekkiLabel = document.getElementById("lekki-label");
    if (lekkiLabel?.firstChild) lekkiLabel.firstChild.nodeValue = (en ? "For weaker phones, computers and TVs" : "Dla słabszych telefonów, komputerów i telewizorów") + " ";
    const lekkiNazwy = en ? { auto: "Automatic", 1: "On", 0: "Off" } : { auto: "Automatycznie", 1: "Włączony", 0: "Wyłączony" };
    for (const o of document.getElementById("set-lekki")?.options || []) o.textContent = lekkiNazwy[o.value];
    const lekkiNote = document.getElementById("lekki-note");
    if (lekkiNote) lekkiNote.innerHTML = en
      ? "Flat map, province colours, icons jump from report to report instead of gliding, no pulsing. The map is less sharp but draws faster. Alerts work as before. <span class=\"web-only\">“Automatic” turns it on only in TV browsers. Changing it reloads the page.</span><span class=\"app-only\">Changing it reloads the app.</span>"
      : "Płaska mapa, kolory województw, ikony przeskakują od meldunku do meldunku zamiast płynnie jechać, bez pulsowania. Mapa jest mniej ostra, ale rysuje się szybciej. Alarmy działają bez zmian. <span class=\"web-only\">„Automatycznie” włącza go tylko w przeglądarkach telewizorów. Zmiana przeładowuje stronę.</span><span class=\"app-only\">Zmiana przeładowuje aplikację.</span>";
    // Podział mapy (1.8.10) — na górze tej samej sekcji
    const podzialHead = document.getElementById("podzial-head");
    if (podzialHead) podzialHead.textContent = en ? "Map division" : "Podział mapy";
    const podzialLabel = document.getElementById("podzial-label");
    if (podzialLabel?.firstChild) podzialLabel.firstChild.nodeValue = (en ? "Colour and height of the blocks" : "Kolor i wysokość brył") + " ";
    const podzialOpts = document.getElementById("set-podzial")?.options;
    if (podzialOpts) (en ? ["Counties", "Provinces"] : ["Powiaty", "Województwa"]).forEach((v, i) => { if (podzialOpts[i]) podzialOpts[i].textContent = v; });
    const podzialNote = document.getElementById("podzial-note");
    if (podzialNote) podzialNote.innerHTML = en
      ? "Alerts arrive for the <b>county</b> of a saved place, so by default the map shows the county levels. “Provinces” is the province score view as it was up to version 1.8.09. Province points are always in the Signals panel and on the county card. If the map stutters, “Light mode” above helps."
      : "Alarmy przychodzą dla <b>powiatu</b> zapisanego miejsca, więc domyślnie mapa pokazuje poziom powiatów. „Województwa” to widok punktacji województw jak do wersji 1.8.09. Punkty województw są zawsze w panelu Sygnały i w karcie powiatu. Gdy mapa się zacina, pomaga „Lekki tryb” powyżej.";
    // Etykieta listy to pierwszy węzeł tekstowy <label>, przed samym <select>.
    const lead = (id, pl, eng) => {
      const el = document.getElementById(id);
      if (el?.firstChild) el.firstChild.nodeValue = (en ? eng : pl) + " ";
    };
    lead("trail-neptun-label", "Drony i rakiety (NEPTUN)", "Drones and missiles (NEPTUN)");
    lead("trail-adsb-label", "Samoloty i śmigłowce (ADS-B)", "Aircraft and helicopters (ADS-B)");
    const opcje = (id, pl, eng) => {
      const opts = document.getElementById(id)?.options;
      if (opts) (en ? eng : pl).forEach((v, i) => { if (opts[i]) opts[i].textContent = v; });
    };
    opcje("set-trail-neptun",
      ["Wyłączone", "Przebyta trasa", "Trasa i kierunek lotu"],
      ["Off", "Flown track", "Track and heading"]);
    opcje("set-trail-adsb",
      ["Wyłączone (tylko śledzony samolot)", "Przebyta trasa", "Trasa i kierunek lotu"],
      ["Off (followed aircraft only)", "Flown track", "Track and heading"]);
    // Okręgi niepewności (19.10.2026) — w tej samej sekcji Mapa
    lead("okregi-label", "Okręgi niepewności (NEPTUN)", "Uncertainty circles (NEPTUN)");
    opcje("set-okregi",
      ["Wybrany i przy granicy", "Wszystkie", "Wyłączone"],
      ["Selected and near the border", "All", "Off"]);
    const okregiNote = document.getElementById("okregi-note");
    if (okregiNote) okregiNote.innerHTML = en
      ? "A circle shows <b>where the object may be</b>. By default it is drawn for the tapped object and for objects with a confirmed position within 50 km of the Polish border — there it tells whether the object may already be over Poland. Every object’s radius is also on its card."
      : "Okrąg pokazuje, <b>gdzie obiekt może być</b>. Domyślnie rysujemy go dla dotkniętego obiektu i dla obiektów z pozycją potwierdzoną do 50 km od granicy Polski — tam rozstrzyga, czy obiekt może być już nad Polską. Promień każdego obiektu jest też w jego karcie.";
    const note = document.getElementById("trail-note");
    if (note) note.innerHTML = en
      ? "The heading line covers 30 minutes of drone or missile flight (15 minutes for aircraft), with dots every 5 minutes. For NEPTUN objects it is drawn <b>only for a heading measured from movement</b> — not for a heading inferred from a target name or for an area position. It assumes an unchanged heading; it is not a forecast."
      : "Kierunek to linia na 30 minut lotu drona albo rakiety (15 minut samolotu) z kropkami co 5 minut. Dla obiektów NEPTUN rysujemy go <b>tylko przy kursie zmierzonym z ruchu</b> — nie przy kursie domniemanym z nazwy celu ani przy pozycji rejonowej. To szacunek przy niezmienionym kursie, nie prognoza.";
  }

  function previewSettings(next) {
    const en = next !== "pl", dlg = document.getElementById("settings");
    if (!dlg) return;
    const many = (sel, values) => dlg.querySelectorAll(sel).forEach((el,i) => {
      if (values[i] != null) el.textContent = values[i];
    });
    const button = (id, pl, eng) => { const el=document.getElementById(id); if(el) el.textContent=en?eng:pl; };
    const labelLead = (id, pl, eng) => {
      const el=document.getElementById(id)?.closest("label");
      if (el?.firstChild) el.firstChild.nodeValue=(en?eng:pl)+"\n      ";
    };
    /* Nagłówki zakładek ustawień PO IDENTYFIKATORACH, nie po kolejności.
       Wcześniej stał tu `many(":scope .set-pane > h3…")` z listą pięciu napisów
       mapowaną po indeksie. Dołożenie szóstego nagłówka („Wielkość tekstu",
       zgłoszenie #4) przesunęłoby całą listę o jeden i „Wersja aplikacji"
       zostałaby po polsku — ten sam błąd, który złapaliśmy 24.09 i 03.10.
       NIE przywracać selektorów pozycyjnych. */
    button("set-h-alarmy", "Alarmy przy zamkniętej aplikacji", "Alerts while the app is closed");
    button("set-h-miejsca", "Moje miejsca", "My places");
    button("set-h-dzwiek", "Sygnały dźwiękowe", "Alert sounds");
    button("set-h-jezyk", "Język", "Language");
    button("set-h-wersja", "Wersja aplikacji", "App version");
    button("set-h-wersja-www", "Wersja", "Version");
    button("ts-head", "Wielkość tekstu", "Text size");
    button("ts-0", "Mniejsza", "Smaller");
    button("ts-1", "Normalna", "Normal");
    button("ts-auto", "Okno jest małe, więc napisy są mniejsze. Wybór wielkości wyłącza to dopasowanie.", "The window is small, so the text is smaller. Choosing a size turns this off.");
    button("ts-2", "Większa", "Larger");
    button("ts-3", "Największa", "Largest");
    button("jak-ts", "Czego dotyczy to ustawienie", "What this setting covers");
    // Kopia ustawień w pliku (1.8.27) — po identyfikatorach, jak reszta sekcji
    button("kopia-h", "Kopia ustawień", "Settings backup");
    button("kopia-opis", "Na zmianę telefonu: zapisz miejsca i ustawienia do pliku, a na nowym telefonie wczytaj ten plik. Nic nie trafia na serwer.", "For a new phone: save your places and settings to a file, then load that file on the new phone. Nothing is sent to the server.");
    button("kopia-zapisz", "Zapisz ustawienia do pliku", "Save settings to a file");
    button("kopia-wczytaj", "Wczytaj ustawienia z pliku", "Load settings from a file");
    button("jak-kopia", "Co jest w pliku", "What the file contains");
    button("kopia-note-1", "W pliku: Moje miejsca (nazwy, województwa, powiaty i zapisane położenia), język, wielkość tekstu i ustawienia mapy", "In the file: My places (names, provinces, counties and saved locations), language, text size and map settings");
    button("kopia-note-2", ", ustawienia alarmów (tryb czerwonego, głośność syreny i sygnału uwagi, godziny ciszy, latarka)", ", alert settings (red alert mode, siren and attention sound volume, quiet hours, flashlight)");
    button("kopia-note-3", ", miejsca i notatki z GROTY oraz — po zaznaczeniu — nagrane trasy GPS", ", places and notes from GROTA and — if ticked — recorded GPS routes");
    button("kopia-note-4", ". Zgody na powiadomienia trzeba nadać na nowym urządzeniu od nowa.", ". Notification permissions have to be granted again on the new device.");
    button("kopia-note-5", " Przełącznika „Alarmy na tym telefonie” w pliku nie ma — po wczytaniu alarmy są włączone.", " The “Alerts on this phone” switch is not in the file — after loading, alerts are on.");
    {
      const ts = document.getElementById("ts-note");
      if (ts) ts.innerHTML = en
        ? "Changes the size of <b>every piece of text</b> at once — in the panel, on the cards, in the legend and on the alert screen. Spacing and buttons keep their size so the layout does not fall apart. It applies at once, with no saving and no restart. On Android it <b>multiplies</b> with the system font size, so with a large system font “Normal” is usually enough. Labels on the map itself come from the map server and this setting does not change them."
        : "Zmienia wielkość <b>wszystkich napisów</b> naraz — w panelu, na kartach, w legendzie i na ekranie alarmu. Odstępy i przyciski zostają tej samej wielkości, żeby układ się nie rozjechał. Działa od razu, bez zapisywania i bez restartu. Na Androidzie <b>mnoży się</b> z systemowym rozmiarem czcionki, więc przy dużej czcionce w systemie zwykle wystarcza „Normalna”. Napisy na samej mapie pochodzą z serwera map i tym ustawieniem się nie zmieniają.";
    }
    // Sekcja tras stoi poza selektorami pozycyjnymi (nagłówek po identyfikatorze,
    // opis w <div>, a nie w <p>) — ustawia ją w całości trailSection.
    trailSection(en);
    // Warianty iOS stoją poza selektorami pozycyjnymi (klasa .ios-only), więc
    // w podglądzie języka ustawiamy je po identyfikatorze.
    button("alarmy-intro-ios",
      "Alarmy dla Twojego województwa przychodzą jako powiadomienie push — także gdy aplikacja jest zamknięta, ekran zablokowany albo telefon w uśpieniu. Serwer Strażnika wysyła sygnał prosto na telefon; wystarczy zgoda na powiadomienia. Wymaga to działającego serwera: w trybie awaryjnym (serwer niedostępny) alarmy przychodzą tylko przy otwartej aplikacji.",
      "Alerts for your province arrive as a push notification — also when the app is closed, the screen is locked or the phone is asleep. The Strażnik server sends the signal straight to the phone; notification permission is all that is needed. This needs a working server: in fallback mode (server unreachable) alerts only arrive while the app is open.");
    button("yv-ios-note", "Na iPhonie „Bez dźwięku” wycisza żółty także przy zamkniętej aplikacji: baner i wibracja zostają. Czerwonego alarmu to ustawienie nie dotyczy nigdy. Kto chce ciszy także przy czerwonym, wyłącza Alerty krytyczne w Ustawieniach iPhone'a → Strażnik → Powiadomienia.", "On iPhone “Silent” mutes yellow even with the app closed: the banner and vibration stay. This setting never affects the red alert. For silence on red as well, turn off Critical Alerts in iPhone Settings → Strażnik → Notifications.");
    button("rs-ios-note", "Na iPhonie syreną czerwonego alarmu steruje system iOS, nie Strażnik — w tej sekcji nie ma czego przestawiać. Czerwony alarm zagra mimo wyciszenia i trybu Skupienia, jeśli w Ustawieniach iPhone'a → Strażnik → Powiadomienia włączone są Alerty krytyczne. Po ich wyłączeniu czerwony przyjdzie bez dźwięku — także w nocy. Po zmianie otwórz raz Strażnika, żeby uaktualnił zapis na alarmy.", "On iPhone the red alert siren is controlled by iOS, not by Strażnik — there is nothing to change in this section. The red alert will sound despite mute and Focus mode if Critical Alerts are turned on in iPhone Settings → Strażnik → Notifications. With them turned off, red arrives without sound — also at night. After changing it, open Strażnik once so it updates the alert subscription.");
    button("krytyczny-ios-note", "Alarm krytyczny to osobna zgoda Apple: czerwony alarm zadzwoni nawet wtedy, gdy telefon jest wyciszony przełącznikiem albo w trybie Skupienia. Dotyczy wyłącznie czerwonego poziomu — żółty sygnał uwagi zostaje cichy. iPhone zapyta o tę zgodę tylko raz; jeśli ją odrzucisz, włączysz ją później w Ustawieniach telefonu. W każdej chwili możesz ją cofnąć w tym samym miejscu.", "Critical alerts are a separate permission from Apple: a red alert will sound even when the phone is muted with the switch or in Focus mode. It applies to the red level only — the yellow attention signal stays quiet. iPhone asks for this permission once; if you decline it, you can turn it on later in the phone’s Settings. You can withdraw it at any time in the same place.");
    button("alarm-ios-note",
      "Na iPhonie czerwony alarm przychodzi jako powiadomienie oznaczone „PILNE”: pokazuje się nad blokadą i gra syreną. Nie zapala pełnego ekranu i nie powtarza dźwięku — iOS nie pozwala na to zwykłym aplikacjom. Przy wyciszonym dzwonku alarm będzie bezgłośny: zostanie baner i wibracja — o ile w Ustawienia → Dźwięki i haptyka → Haptyka nie jest wybrane „Nie odtwarzaj w trybie cichym”. Żeby przeszedł także w nocy, sprawdź dwie rzeczy: Ustawienia → Powiadomienia → Strażnik → „Powiadomienia czasowo zależne” oraz Ustawienia → Skupienie → Sen → Aplikacje → dopuść Strażnika. Bez tego iOS wstrzymuje alarm do odblokowania telefonu.",
      "On iPhone a red alert arrives as a notification marked “Urgent”: it appears over the lock screen and plays our siren. It does not take over the screen and does not repeat the sound — iOS does not allow regular apps to do that. With the ringer muted the alert is silent: a banner and a vibration — as long as Settings → Sounds & Haptics → Haptics is not set to “Don’t Play in Silent Mode”. For it to reach you at night, check two settings: Settings → Notifications → Strażnik → “Time Sensitive Notifications” and Settings → Focus → Sleep → Apps → allow Strażnik. Without them iOS holds the alert until you unlock the phone.");
    button("dzwiek-ios-note",
      "Żółty poziom (≥2 pkt) — krótki sygnał uwagi i powiadomienie wyskakujące na ekranie. Czerwony (≥4 pkt) — modulowana syrena alarmu powietrznego + wibracja. Odtwarzane, gdy aplikacja jest otwarta; przy zamkniętej aplikacji alarm przychodzi jako powiadomienie push (z syreną dla czerwonego).",
      "Yellow (≥2 pts): attention sound and heads-up notification. Red (≥4 pts): modulated air-raid siren and vibration. Played while the app is open; with the app closed the alert arrives as a push notification (with the siren for red).");
    button("ns-head", "Głośność alarmu", "Alert volume");
    button("yv-head", "Głośność sygnału uwagi (żółty)", "Attention sound volume (yellow)");
    button("yv-normal", "Normalny", "Normal");
    button("yv-quiet", "Ciszej", "Quieter");
    button("yv-silent", "Bez dźwięku", "No sound");
    {
      const yv = document.getElementById("yv-note");
      if (yv) yv.innerHTML = en
        ? "Applies to the <b>yellow</b> attention sound only. It does not silence the red alert, which has its own setting. “No sound” keeps the banner and the vibration."
        : "Dotyczy wyłącznie <b>żółtego</b> sygnału uwagi. Czerwonego alarmu to nie wycisza — ma on własne ustawienie. „Bez dźwięku” zostawia baner i wibrację.";
    }
    // Głośność syreny Strażnika (1.8.19)
    button("sl-head", "Głośność syreny Strażnika", "Strażnik siren volume");
    button("sl-note", SL_NOTE_PL, SL_NOTE_EN);
    // v4 (14.10.2026): ekran startowy ustawień — wiersze sekcji PO IDENTYFIKATORACH
    const tx = (id, pl, eng) => { const el = document.getElementById(id); if (el) el.textContent = en ? eng : pl; };
    tx("set-tytul", "Ustawienia", "Settings");
    tx("set-x-t", "Zamknij", "Close");
    dlg.querySelector(".dlg-x")?.setAttribute("aria-label", en ? "Close settings" : "Zamknij ustawienia");
    tx("st-alarmy", "Alarmy i zgody", "Alerts and permissions");
    tx("st-miejsca", "Moje miejsca", "My places");
    // „godziny ciszy” są tylko na Androidzie (#quiet-hours.android-only) — na iPhonie
    // etykieta obiecywała funkcję, której tam nie ma (zgłoszenie testera 1.7.96)
    tx("st-dzwiek", "Dźwięk", "Sound");
    tx("st-dzwiek-cisza", "i godziny ciszy", "and quiet hours");
    tx("st-mapa", "Mapa", "Map");
    tx("st-aplikacja", "Język, tekst i wersja", "Language, text and version");
    tx("set-wstecz-t", "Ustawienia", "Settings");
    tx("set-lang-zastosuj", "Zmień język i uruchom ponownie", "Change language and restart");
    tx("set-api-zapisz", "Zapisz adres i uruchom ponownie", "Save address and restart");
    /* PO IDENTYFIKATORACH, nie po kolejnosci: lista pozycyjna przesunela sie
       03.10.2026, gdy pierwszy akapit trafil pod „Jak to dziala?" i przestal
       byc dzieckiem sekcji. Podpisy sekcji rozwijanych stoja tu razem z nimi. */
    button("alarmy-push-note",
      "Alarmy dla Twojego województwa przychodzą jako powiadomienie push — także gdy aplikacja jest zamknięta, ekran wygaszony albo telefon w uśpieniu. Wymaga to działającego serwera: w trybie awaryjnym (serwer niedostępny) alarmy przychodzą tylko przy otwartej aplikacji.",
      "Alerts for your province arrive as push notifications even when the app is closed or the phone is asleep. Full-screen permission is required for a red alert to wake the screen. This needs the Strażnik server: in emergency mode (server unavailable) alerts arrive only while the app is open.");
    button("alarmy-fs-note",
      "Alarm pełnoekranowy zapala ekran i pokazuje się nad blokadą. Android 14 i nowszy może cofnąć tę zgodę po aktualizacji, dlatego sprawdź ją osobiście.",
      "A full-screen alert wakes the display and appears above the lock screen. Android 14 or later may revoke this permission after an update, so verify it manually.");
    /* Zgłoszenia z 06.10.2026 (Galaxy S24 Ultra i S25+): wszystkie zgody nadane,
       a alarm ruszał dopiero po otwarciu aplikacji. Do 1.7.90 pisaliśmy tu, że ta
       zgoda „nie jest wymagana, bo push i tak dociera" — na nakładce Samsunga to
       nieprawda. */
    button("alarmy-bateria-note",
      "Oszczędzanie baterii to osobna sprawa. Na czystym Androidzie push o wysokim priorytecie przechodzi przez tryb uśpienia i zgoda nie jest potrzebna. Ale Samsung, Xiaomi, Huawei, Oppo i podobne nakładki potrafią uśpić aplikację tak głęboko, że alarm nie dociera wcale, dopóki sam nie otworzysz Strażnika — włączone powiadomienia tego nie wykluczają, bo to osobne ustawienie. Na takim telefonie zdejmij ograniczenie przyciskiem poniżej, a w ustawieniach baterii wyjmij Strażnika z aplikacji usypianych.",
      "Battery saving is a separate matter. On stock Android a high-priority push gets through Doze and this permission is not needed. But Samsung, Xiaomi, Huawei, Oppo and similar skins can put an app to sleep so deeply that the alert does not arrive at all until you open Strażnik yourself — allowed notifications do not rule this out, because it is a separate setting. On such a phone lift the restriction with the button below, and in the battery settings take Strażnik out of the sleeping apps.");
    button("miejsca-note",
      "Zapisz do 8 miejsc i wybierz, dla których województw chcesz otrzymywać powiadomienia. Dokładne miejsca zostają na tym urządzeniu.",
      "Save up to 8 places and choose which provinces you want notifications for. Exact places remain on this device.");
    button("dzwiek-pl-note",
      "Żółty poziom (≥2 pkt) — krótki sygnał uwagi i powiadomienie. Czerwony (≥4 pkt) — modulowana syrena, wibracja i alarm pełnoekranowy.",
      "Yellow (≥2 pts): attention sound and heads-up notification. Red (≥4 pts): modulated siren, vibration and a full-screen alert.");
    button("dzwiek-red-note",
      "Przy czerwonym poziomie syrena gra bez przerwy, aż potwierdzisz alarm przyciskiem na ekranie.",
      "The red siren continues until you acknowledge the alert.");
    button("app-upd-note",
      "Aplikacja z pliku APK sama sprawdza przy każdym uruchomieniu i powrocie na wierzch, czy jest nowsze wydanie. Na telefonie z Google Play, gdy wydanie jest już w sklepie, prowadzi do Google Play — obie wersje mają ten sam podpis. Pominiętą aktualizację sprawdzisz ręcznie tym przyciskiem.",
      "The APK version checks for a newer release at every launch and when it returns to the foreground. On a phone with Google Play, once the release is in the store, it takes you to Google Play — both versions carry the same signature. A dismissed non-critical update can be checked again here.");
    button("www-wersja",
      "Ta strona zawsze działa w najnowszej wersji — nie trzeba jej aktualizować. Wersja na telefon ma dodatkowo alarmy przy zamkniętej aplikacji i moduł GROTA (najbliższe schronienie). Pobierzesz ją przyciskami ↓ Android i ↓ iOS u góry ekranu.",
      "This page always runs the current version — there is nothing to update. The phone version adds alerts while the app is closed and the GROTA module (nearest shelter). Get it with the ↓ Android and ↓ iOS buttons at the top of the screen.");
    button("adv-note",
      "Domyślnie aplikacja korzysta z serwera Strażnika (straznik.eu) — dane i fuzja liczone są raz na serwerze. Gdy serwer jest niedostępny, aplikacja automatycznie przechodzi na tryb wbudowany i liczy sama na urządzeniu. Własny adres HTTPS podaj tylko, jeśli chcesz korzystać z własnego backendu. HTTP oraz certyfikaty dodane ręcznie do telefonu nie są obsługiwane w wydaniu produkcyjnym.",
      "By default the app uses the Strażnik server (straznik.eu) — the data and the fusion are computed once, on the server. When the server is unavailable the app switches to its built-in mode and computes on the device. Enter your own HTTPS address only if you want to use your own backend. Plain HTTP and certificates added manually to the phone are not supported in the production build.");
    button("jak-alarmy", "Jak to działa?", "How it works");
    button("jak-zgody", "Szczegóły zgód i alarmu", "Permissions and alert behaviour in detail");
    button("jak-dziennik", "Dziennik alarmów na tym telefonie", "Alert log on this phone");
    button("jak-dzwiek", "Co kiedy gra", "What plays when");
    button("jak-yv", "Czego dotyczy to ustawienie", "What this setting covers");
    button("jak-natywny", "Zanim zmienisz: co to zmienia", "Before you change it: what it changes");
    button("jak-test", "Jak przebiega test", "How the test works");
    button("jak-trasy", "Jak czytać kierunek", "How to read the direction");
    button("jak-aktualizacje", "Skąd biorą się aktualizacje", "Where updates come from");
    labelLead("set-voiv", "Województwo", "Province");
    labelLead("set-lang", "Język interfejsu", "Interface language");
    const opts=document.getElementById("set-lang")?.options;
    if(opts?.[0]) opts[0].textContent="Polski";
    if(opts?.[1]) opts[1].textContent="English";
    if(opts?.[2]) opts[2].textContent="Українська";
    button("btn-places","Otwórz Moje miejsca","Open My places");
    button("btn-notif-settings","Ustawienia powiadomień","Notification settings");
    button("btn-battery","Wyłącz oszczędzanie baterii","Disable battery optimisation");
    button("btn-dnd-access","Alarm mimo Nie przeszkadzać","Alert despite Do Not Disturb");
    /* Te trzy znalo tylko globalne applyEnglish: po zmianie jezyka w samym
       oknie przelaczniki zostawaly po polsku posrod angielskiego panelu. */
    button("alerts-on-label", "Alarmy na tym telefonie", "Alerts on this phone");
    button("alerts-on-note", "Wyłącz, jeśli chcesz tylko oglądać mapę",
      "Turn off if you only want to view the map");
    button("ns-label", "Czerwony alarm zawsze na pełnej głośności",
      "Red alert always at full volume");
    button("rm-head", "Czerwony alarm", "Red alert");
    button("tr-label", "Miganie latarką przy czerwonym alarmie", "Flash the torch on a red alert");
    button("tr-sub", "Gdy telefon leży ekranem do dołu albo nie słyszysz syreny", "When the phone lies face down or you cannot hear the siren");
    button("jak-torch", "Kiedy miga latarka", "When the torch flashes");
    button("tr-note", "Latarka miga raz na sekundę razem z czerwonym alarmem: na ekranie nad blokadą i w otwartej aplikacji, do potwierdzenia albo przez 15 minut. Gdy telefon jest w użyciu i alarm przychodzi jako powiadomienie, miga przez 8 sekund. Działa też przy „Tylko wibracja” i w godzinach ciszy, ale nie przy „Zwykłym powiadomieniu”. Strażnik nie prosi o dostęp do aparatu i nie robi zdjęć.", "The torch flashes once a second with the red alert: on the screen over the lock and in the open app, until you acknowledge it or for 15 minutes. When the phone is in use and the alert arrives as a notification, it flashes for 8 seconds. It also works with “Vibration only” and during quiet hours, but not with “Regular notification”. Strażnik does not ask for camera access and takes no photos.");
    button("qh-label", "Godziny ciszy", "Quiet hours");
    button("qh-sub", "Np. w nocy: żółty bez dźwięku, czerwony tylko wibracją", "E.g. at night: yellow without sound, red vibration only");
    button("qh-od-l", "Od", "From");
    button("qh-do-l", "do", "to");
    button("qh-red-head", "Czerwony w godzinach ciszy", "Red during quiet hours");
    button("qh-red-wibracja", "Tylko wibracja", "Vibration only");
    button("qh-red-syrena", "Bez zmian", "Unchanged");
    button("qh-note", "W tych godzinach żółty przychodzi bez dźwięku — baner i wibracja. Czerwony zależnie od wyboru: tylko wibracją (pełny ekran i mocna wibracja zostają) albo bez zmian — tak, jak ustawiono wyżej dla czerwonego alarmu. Godziny ciszy nigdy nie robią alarmu głośniejszym. Poza tymi godzinami wszystko działa jak wyżej. Przy telefonie w drugim pokoju wibracji możesz nie poczuć. Godziny liczą się według zegara telefonu.", "During these hours yellow arrives without sound — a banner and vibration. Red depends on your choice: vibration only (the full screen and strong vibration stay) or unchanged — as set above for the red alert. Quiet hours never make an alert louder. Outside these hours everything works as above. With the phone in another room you may not feel the vibration. The hours follow the phone's clock.");
    button("rm-syrena", "Syrena", "Siren");
    button("rm-wibracja", "Tylko wibracja", "Vibration only");
    button("rm-zwykle", "Zwykłe powiadomienie", "Regular notification");
    button("btn-vib-u", "▶ Poczuj: żółty (U)", "▶ Feel: yellow (U)");
    button("btn-vib-a", "▶ Poczuj: czerwony (A)", "▶ Feel: red (A)");
    button("vib-note", "Wzorów wibracji się nie wybiera: żółty zawsze wibruje „U”, czerwony zawsze „A”. Przyciski tylko je odtwarzają, żebyś je rozpoznał.", "The vibration patterns are not a choice: yellow always vibrates “U”, red always “A”. The buttons only play them so you can recognise them.");
    { const el = document.getElementById("rs-note");
      if (el) el.innerHTML = en ? "<b>Vibration only:</b> the siren goes quiet, the rest of the alert stays — full screen, flashing and strong vibration, including in Do Not Disturb. <b>Regular notification:</b> red arrives like yellow — a banner, a short sound and vibration, no full screen; it respects silent mode and Do Not Disturb. <b>Think it over before nightfall:</b> with the screen off and the phone in another room you may not notice an alert like that. A paired watch or band gets a copy of the notification if you allow Strażnik notifications in its app — and then vibrates in its own way. Red only — the yellow attention signal has its own setting above." : "<b>Tylko wibracja:</b> syrena milknie, reszta alarmu zostaje — pełny ekran, miganie i mocna wibracja, także przy trybie Nie przeszkadzać. <b>Zwykłe powiadomienie:</b> czerwony przyjdzie jak żółty — baner, krótki dźwięk i wibracja, bez pełnego ekranu; szanuje tryb cichy i Nie przeszkadzać. <b>Przemyśl to przed nocą:</b> przy wygaszonym ekranie i telefonie w drugim pokoju możesz takiego alarmu nie zauważyć. Sparowany zegarek albo opaska dostaje kopię powiadomienia, jeśli w jej aplikacji zezwolisz na powiadomienia ze Strażnika — i wibruje wtedy po swojemu. Dotyczy wyłącznie czerwonego — żółty sygnał uwagi ma własne ustawienie wyżej."; }
    { const el = document.getElementById("dnd-note"); if (el) el.innerHTML = en ? DND_NOTE_EN : DND_NOTE_PL; }
    button("btn-test-chime","▶ Test: uwaga","▶ Test: attention");
    button("btn-test-siren","▶ Test: syrena","▶ Test: siren");
    button("btn-test-alarm","▶ Test: pełny alarm","▶ Test: full alert");
    button("btn-update","⬆ Sprawdź aktualizacje","⬆ Check for updates");
    const links = dlg.querySelectorAll("#more-links a");
    if (links[0]) links[0].textContent = en ? "User guide ↗" : "Instrukcja użytkownika ↗";
    if (links[1]) {
      links[1].textContent = en ? "Changelog ↗" : "Historia zmian ↗";
      links[1].href = en ? "https://cukierrro.github.io/Straznik/zmiany-en.html"
                         : "https://cukierrro.github.io/Straznik/zmiany.html";
    }
    if (links[2]) links[2].textContent = en ? "Support the author ☕" : "Wesprzyj autora ☕";
    /* PO ID, nie "pierwsze summary w oknie": 03.10.2026 doszlo wyzej w ustawieniach
       drugie <details> ("Jak to dziala?") i ten selektor nadpisal JEGO podpis. */
    const summary=dlg.querySelector("#adv-summary"); if(summary) summary.textContent=en?"Advanced: shared backend":"Zaawansowane: wspólny backend";
    const api=document.getElementById("set-api"); if(api) api.placeholder=en?"blank = Strażnik server (recommended)":"puste = serwer Strażnika (zalecane)";
    const ver=document.getElementById("app-version");
    if(ver?.textContent) ver.textContent=ver.textContent
      .replace(/^(Zainstalowana wersja|Installed version)/, en?"Installed version":"Zainstalowana wersja");
    const fs=document.getElementById("btn-fullscreen");
    if(fs) fs.textContent = en
      ? (fs.textContent.includes("Zezwól") ? "Allow full-screen alerts" : "Check full-screen alert permission")
      : (fs.textContent.includes("Allow") ? "Zezwól na alarm pełnoekranowy" : "Sprawdź zgodę na alarm pełnoekranowy");
    if (next === "uk") ukrainize(dlg);
  }

  /* Klucz = tekst angielski widoczny na ekranie (znormalizowany: pojedyncze spacje).
     Bloki z pogrubieniami i odnosnikami stoja nizej, w HTML_UK — tam kolejnosc slow
     w zdaniu ukrainskim jest inna niz w angielskim i tlumaczenie po kawalku wyszloby zle. */
  const EN2UK = {
    // Kopia ustawień w pliku (1.8.27). Klucz to CAŁY napis po angielsku (bez spacji na brzegach).
    "Settings backup": "Копія налаштувань",
    "For a new phone: save your places and settings to a file, then load that file on the new phone. Nothing is sent to the server.": "Для зміни телефону: збережіть місця й налаштування у файл, а на новому телефоні завантажте цей файл. На сервер нічого не надсилається.",
    "Save settings to a file": "Зберегти налаштування у файл",
    "Load settings from a file": "Завантажити налаштування з файлу",
    "What the file contains": "Що є у файлі",
    "In the file: My places (names, provinces, counties and saved locations), language, text size and map settings": "У файлі: Мої місця (назви, воєводства, повіти й збережені розташування), мова, розмір тексту й налаштування мапи",
    ", alert settings (red alert mode, siren and attention sound volume, quiet hours, flashlight)": ", налаштування тривог (режим червоного, гучність сирени й сигналу уваги, години тиші, ліхтарик)",
    ", places and notes from GROTA and — if ticked — recorded GPS routes": ", місця й нотатки з GROTA та — якщо позначено — записані GPS-маршрути",
    ". Notification permissions have to be granted again on the new device.": ". Дозволи на сповіщення на новому пристрої треба надати знову.",
    "The “Alerts on this phone” switch is not in the file — after loading, alerts are on.": "Перемикача «Тривоги на цьому телефоні» у файлі немає — після завантаження тривоги ввімкнені.",
    // Wielkość tekstu (zgłoszenie #4). Klucz to CAŁY napis po angielsku.
    "Text size": "Розмір тексту",
    "Larger": "Більший", "Smaller": "Менший",
    "The window is small, so the text is smaller. Choosing a size turns this off.": "Вікно мале, тож написи менші. Вибір розміру вимикає це припасування.",
    "Largest": "Найбільший",
    "Version": "Версія",
    "In practice the source does not tell Shaheds apart from ordinary UAVs — they arrive as “Drone / UAV”. A jet drone is recognised from the description and marked on the object card.": "На практиці джерело не розрізняє «шахеди» і звичайні БпЛА — вони надходять як «Дрон / БпЛА». Реактивний дрон розпізнаємо з опису і позначаємо на картці об’єкта.",
    "Neighbours (shadow)": "Сусіди (тінь)",
    "Air-raid alert in Moldova, Romania, Slovakia, Czechia, Sweden or Hungary according to local media: we show it on the map and in the signal list, but for now it scores nothing — we are gathering evidence before setting the weights": "Повітряна тривога в Молдові, Румунії, Словаччині, Чехії, Швеції чи Угорщині за даними тамтешніх ЗМІ: показуємо її на мапі та в списку сигналів, але поки вона не дає балів — збираємо матеріал, перш ніж встановити ваги",
    /* Legenda: drugi przebieg, z angielskiego na ukrainski. */
    "MiG-31K": "МіГ-31К",
    "D / R / ADHOC / TSA": "D / R / ADHOC / TSA",
    "Objects": "Об’єкти",
    "NEPTUN data, over Ukraine": "дані NEPTUN, над Україною",
    "FPV drone": "FPV-дрон",
    "local, short range": "локальний, малої дальності",
    "carrier": "носій",
    "Markings around the icon": "Позначки навколо значка",
    "Unknown heading": "Курс невідомий",
    "the icon is not rotated": "значок не повертається",
    "Uncertain position": "Непевна позиція",
    "a report of the flight direction, not a fix — counts less": "повідомлення про напрямок польоту, а не координати — важить менше",
    "Pulsing ring": "Пульсуюче кільце",
    "the object counts towards points right now": "об’єкт зараз зараховується до балів",
    "Circle": "Коло",
    "where the object may be (±km); by default for the tapped one and near the border": "де об’єкт може бути (±км); типово для вибраного й біля кордону",
    "Dashed line": "Пунктирна лінія",
    "flight path": "маршрут польоту",
    "Aviation": "Авіація",
    "ADS-B, open transponder": "ADS-B, відкритий транспондер",
    "Military aircraft": "Військовий літак",
    "Military helicopter": "Військовий гелікоптер",
    "tap an aircraft: model, role, operator": "торкніться машини: модель, призначення, оператор",
    "Provinces": "Воєводства",
    "60-minute point total": "сума балів за 60 хвилин",
    "0–1.9 pts": "0–1,9 бала",
    "calm": "спокійно",
    "from 2 pts": "від 2 балів",
    "elevated attention": "підвищена увага",
    "from 4 pts with confirmation": "від 4 балів із підтвердженням",
    "high priority": "високий пріоритет",
    "Dimmed": "Приглушений",
    "colour from neighbours only, no alert": "колір лише від сусідів, без тривоги",
    "Ukrainian oblast with an air-raid alert": "Область України з повітряною тривогою",
    "one that adds points": "такою, що дає бали",
    "Counties have a higher yellow threshold: from 2.5 pts, or from 2 pts near the border (up to 40 km), as for provinces. Red as for provinces — from 4 pts with confirmation.": "Повіти мають вищий поріг жовтого: від 2,5 бала, а біля кордону (до 40 км) — від 2 балів, як воєводства. Червоний як у воєводств — від 4 балів із підтвердженням.",
    "The height of the 3D block grows with the number of points. Tap an object or a province for details.": "Висота 3D-блока зростає з кількістю балів. Торкніться об’єкта або воєводства, щоб побачити деталі.",
    "Alerts in neighbouring countries": "Тривоги в сусідніх країнах",
    "colour on the map outside Poland": "колір на мапі поза Польщею",
    "Ukrainian district — red level": "Район України — червоний рівень",
    "Ukrainian district — yellow level": "Район України — жовтий рівень",
    "Lithuania, Latvia, Estonia": "Литва, Латвія, Естонія",
    "alert reported by the media — adds points in the north": "тривога за даними ЗМІ — додає бали на півночі",
    "Moldova, Romania, Slovakia, Czechia, Sweden, Hungary": "Молдова, Румунія, Словаччина, Чехія, Швеція, Угорщина",
    "shown, but for now without points": "показуємо, але поки без балів",
    "PAŻP zones": "Зони PAŻP",
    "information only": "лише інформативно",
    "Standing zone": "Постійна зона",
    "it has been here for a long time": "стоїть тут давно",
    "Recently activated zone": "Нещодавно активована зона",
    "The zone layer adds no points — only a rare D/R/NPZ/ADHOC zone from the ground up over the east or north scores. Tap a zone for details.": "Шар зон не додає балів — бали дає лише рідкісна зона D/R/NPZ/ADHOC від землі над сходом або північчю. Торкніться зони, щоб побачити опис.",
    "By default the app uses the Strażnik server (straznik.eu) — the data and the fusion are computed once, on the server. When the server is unavailable the app switches to its built-in mode and computes on the device. Enter your own HTTPS address only if you want to use your own backend. Plain HTTP and certificates added manually to the phone are not supported in the production build.":
      "Типово застосунок користується сервером Strażnika (straznik.eu) — дані і синтез рахуються один раз на сервері. Коли сервер недоступний, застосунок переходить у вбудований режим і рахує сам на пристрої. Власну адресу HTTPS вказуйте лише тоді, коли хочете користуватися власним бекендом. HTTP і сертифікати, додані вручну до телефона, у промисловому випуску не підтримуються.",
    "Language": "Мова",
    /* podpisy sekcji rozwijanych w ustawieniach ("How it works" nizej) */
    "Permissions and alert behaviour in detail": "Докладно про дозволи та поведінку тривоги",
    "What plays when": "Що коли звучить",
    "What this setting covers": "Чого стосується це налаштування",
    "Before you change it: what it changes": "Перш ніж змінювати: що це змінює",
    "How the test works": "Як відбувається тест",
    "How to read the direction": "Як читати напрямок",
    "Where updates come from": "Звідки беруться оновлення",
    "Alert log on this phone": "Журнал тривог на цьому телефоні",
    "air threat map · Poland": "мапа повітряних загроз · Польща",
    "hosted on Mikrus ↗": "хостинг: Mikrus ↗",
    "UA alerts": "Тривоги UA",
    "⬇ Get it for Android": "⬇ Завантажити для Android",
    "⬇ Get it for iOS": "⬇ Завантажити для iOS",
    "📖 User guide": "📖 Інструкція",
    "☕ Buy me a coffee": "☕ Пригостити кавою",
    "☕ Buy the author a coffee": "☕ Пригостити автора кавою",
    "my region": "мій регіон",
    "zones": "зони",
    "whole PL": "вся Польща",
    "now": "зараз",
    "Data:": "Дані:",
    "Map:": "Мапа:",
    "sources ⓘ": "джерела ⓘ",
    "UNOFFICIAL additional source — it does not replace sirens, RCB or RSO alerts. In a real emergency, follow official instructions.":
      "НЕОФІЦІЙНЕ додаткове джерело — не замінює сирен, Alert RCB чи RSO. У реальній небезпеці виконуйте офіційні вказівки.",
    "Map": "Мапа", "Signals": "Сигнали", "History": "Історія", "More": "Ще", "Menu": "Меню",
    "Alerts and permissions": "Тривоги й дозволи", "Sound and quiet hours": "Звук і години тиші", "and quiet hours": "і години тиші",
    "Language, text and version": "Мова, текст і версія",
    "Change language and restart": "Змінити мову й перезапустити",
    "Save address and restart": "Зберегти адресу й перезапустити",
    "Loading the map…": "Завантажую мапу…", "Loading the situation…": "Завантажую ситуацію…",
    "Settings": "Налаштування", "Notifications": "Сповіщення", "3D view": "Вигляд 3D", "Classic look": "Класичний вигляд", "Object icons": "Значки об'єктів",
    "Shape and colours of the icons on the map, in cards and in the legend. Points, alerts and the number of objects do not change.": "Форма й кольори значків на мапі, у картках і в легенді. Бали, тривоги й кількість об'єктів не змінюються.",
    "Preview: drone, Shahed, cruise missile, ballistic missile, KAB, airliner": "Попередній перегляд: дрон, Shahed, крилата ракета, балістична ракета, КАБ, пасажирський літак",
    "Colour-blind mode": "Режим для дальтоніків", "Colours that are easier to tell apart with colour vision deficiency: icons, alert levels, lights and banners. The same setting as in Settings → Map.": "Кольори, які легше розрізнити при порушеннях кольорового зору: значки, рівні тривоги, індикатори й банери. Те саме налаштування, що в Налаштування → Мапа.",
    "Set": "Набір", "Palette": "Палітра", "After the window closes, the map reloads with the new icons.": "Після закриття вікна мапа перезавантажиться з новими значками.",
    "Foreign aircraft (RU/BY)": "Чужі літаки (РФ/РБ)", "Information": "Інформація",
    "GROTA — places of shelter in the app": "GROTA — місця укриття в застосунку",
    "Shelter — nearest": "Укриття — де найближче",
    "Shelter — in the phone app": "Укриття — у застосунку на телефон",
    "This is a shortcut to the website, not the app. Alerts while the window is closed and shelter (GROTA) are in the phone app.":
      "Це ярлик до сайту, а не застосунок. Тривоги при закритому вікні й укриття (GROTA) є в застосунку на телефон.",
    "↓ Get the app": "↓ Завантажити застосунок",
    "This page always runs the current version — there is nothing to update. The phone version adds alerts while the app is closed and the GROTA module (nearest shelter). Get it with the ↓ Android and ↓ iOS buttons at the top of the screen.":
      "Ця сторінка завжди працює в найновішій версії — оновлювати її не треба. Версія на телефон додає тривоги при закритому застосунку і модуль GROTA (найближче укриття). Завантажите її кнопками ↓ Android та ↓ iOS угорі екрана.",
    "About and scoring": "Про застосунок і бали",
    "User guide": "Інструкція",
    "Support the author": "Підтримати автора",
    "Close": "Закрити", "Map sources": "Джерела мапи",
    "no signals": "немає сигналів",
    "no signals in the window": "у вікні немає сигналів",
    "· thresholds: ≥2 attention, ≥4 priority": "· пороги: ≥2 увага, ≥4 пріоритет",
    "(window": "(вікно", "min)": "хв)",
    "Objects ≤ 250 km from the border": "Об’єкти ≤ 250 км від кордону",
    "Military aviation (ADS-B)": "Військова авіація (ADS-B)",
    "over eastern Poland": "над сходом Польщі",
    "Public transponder data (aircraft that choose to be visible) — this is NOT hostile-aircraft tracking.":
      "Відкриті дані транспондерів (літаки, які самі себе показують) — це НЕ стеження за ворожою авіацією.",
    "emergency mode — server unavailable, no alerts while the app is closed":
      "аварійний режим — сервер недоступний, при закритому застосунку тривог немає",
    "Legend": "Легенда",
    "Objects (Data: NEPTUN, over Ukraine)": "Об’єкти (Дані: NEPTUN, над Україною)",
    "Drone / UAV": "Дрон / БпЛА",
    "Shahed drone": "Дрон Shahed",
    "FPV drone (local)": "FPV-дрон (локальний)",
    "Reconnaissance drone": "Розвідувальний дрон",
    "Cruise missile": "Крилата ракета",
    "Ballistic missile": "Балістична ракета",
    "KAB guided bomb": "Керована авіабомба (КАБ)",
    "MiG-31K (carrier)": "МіГ-31К (носій)",
    "Unidentified object": "Невпізнаний об’єкт",
    "unknown heading — the icon is not rotated": "курс невідомий — іконка не обертається",
    "pulsing ring — the object currently adds points": "пульсуюче кільце — об’єкт зараз додає бали",
    "circle = where the object may be (±km, grows with report age)": "коло = де об'єкт може бути (±км, зростає з віком повідомлення)",
    "dashed line = flight path": "пунктир = пройдений шлях",
    "military aircraft (ADS-B, public transponder)": "військовий літак (ADS-B, відкритий транспондер)",
    "military helicopter (ADS-B) — select an aircraft: model, role and operator":
      "військовий гелікоптер (ADS-B) — торкніться машини: модель, призначення, оператор",
    "Provinces (60-minute point total)": "Воєводства (сума балів за 60 хв)",
    "0–1.9 pts — calm": "0–1,9 бала — спокійно",
    "≥ 2 pts — elevated attention": "≥ 2 бали — підвищена увага",
    "≥ 4 pts + confirmation — high priority": "≥ 4 бали + підтвердження — високий пріоритет",
    "dimmed — colour from neighbours only, no alert": "приглушений — колір лише від сусідів, без тривоги",
    "Ukrainian oblast with an air-raid alert that adds points": "область України з повітряною тривогою, яка додає бали",
    "Alerts in neighbouring countries (no points)": "Тривоги в сусідніх країнах (без балів)",
    "Ukrainian district with an alert — red level": "район України з тривогою — червоний рівень",
    "Ukrainian district with an alert — yellow level": "район України з тривогою — жовтий рівень",
    "Lithuania, Latvia, Estonia — alert declared (per media)": "Литва, Латвія, Естонія — оголошено тривогу (за ЗМІ)",
    "3D height increases with the point total;": "висота 3D-фігури зростає разом із кількістю балів;",
    "select an object or province for details": "торкніться об’єкта або воєводства, щоб побачити деталі",
    "PAŻP zones (information only)": "Зони PAŻP (лише інформативно)",
    "standing zone — it has been here for a long time": "постійна зона — діє тут давно",
    "recently activated zone (D / R / ADHOC / TSA)": "нещодавно активована зона (D / R / ADHOC / TSA)",
    "the zone layer adds no points — only a rare D/R/NPZ/ADHOC zone from the ground up over the east or north scores; tap a zone for details":
      "шар зон не додає балів — бали дає лише рідкісна зона D/R/NPZ/ADHOC від землі над сходом чи північчю; торкніться зони, щоб побачити деталі",
    "HIGH PRIORITY": "ВИСОКИЙ ПРІОРИТЕТ",
    "ELEVATED ATTENTION": "ПІДВИЩЕНА УВАГА",
    "What to do: go to a place of shelter or a room without windows, away from glass. Follow RCB and emergency-service messages.":
      "Що робити: перейдіть в укриття або в кімнату без вікон, подалі від скла. Стежте за повідомленнями RCB і служб.",
    "This is an UNOFFICIAL signal. Check sirens, RCB and RSO alerts — official channels are authoritative.":
      "Це НЕОФІЦІЙНИЙ сигнал. Перевірте сирени, Alert RCB і RSO — вирішальними є офіційні канали.",
    "ACKNOWLEDGE — silence alert": "ПІДТВЕРДЖУЮ — вимкнути тривогу",
    "Where to shelter": "Де сховатися",
    "Watch the map": "Спостерігати за мапою",
    "I'm in a safe place": "Я в безпечному місці",
    "unofficial air threat map for Poland": "неофіційна мапа повітряних загроз для Польщі", "unofficial fusion of air-threat signals": "неофіційний синтез сигналів про повітряну загрозу",
    "Strażnik is an unofficial air-threat map for Poland. It combines reports of drones and missiles over Ukraine with RCB and RSO alerts, PAŻP airspace zones, ADS-B traffic and media reports. The map works live in a browser, and the Android and iPhone apps send alert notifications, even when the app is closed.":
      "Strażnik — неофіційна мапа повітряної загрози для Польщі. Вона поєднує повідомлення про дрони й ракети над Україною з тривогами RCB і RSO, зонами повітряного простору PAŻP, рухом ADS-B і повідомленнями ЗМІ. Мапа працює наживо у браузері, а застосунки для Android та iPhone надсилають сповіщення про тривогу навіть тоді, коли застосунок закритий.",
    "This is NOT an official warning system. It does not replace sirens, RCB or RSO alerts. In a real emergency, follow official channels. Strażnik provides an additional, potentially earlier signal — nothing more.":
      "Це НЕ офіційна система оповіщення. Вона не замінює сирен, Alert RCB чи RSO. У реальній небезпеці керуйтеся офіційними каналами. Strażnik дає додатковий, можливо раніший сигнал — не більше.",
    "How it works": "Як це працює",
    "No single signal proves that a threat exists. The app assigns points to several independent indicators and totals them over a 60-minute window for each province. A signal has full weight for 30 minutes, then fades linearly to zero. The resulting total determines the level, and the full breakdown is always visible.":
      "Жоден окремий сигнал не доводить, що загроза існує. Застосунок нараховує бали кільком незалежним показникам і підсумовує їх у 60-хвилинному вікні для кожного воєводства. Сигнал має повну вагу 30 хвилин, потім лінійно згасає до нуля. Отримана сума визначає рівень, а повний розклад завжди видно.",
    "Object within range of the Polish border — score depends on class, count, distance and independent confirmations":
      "Об’єкт у межах досяжності кордону Польщі — бал залежить від класу, кількості, відстані та незалежних підтверджень",
    "Official alert in a Ukrainian region bordering Poland": "Офіційна тривога в прикордонній з Польщею області України",
    "Media": "ЗМІ",
    "Local reports of sirens, explosions or airspace violations; one article alone cannot trigger an alert. An article that only repeats an RCB alert (issued up to 4 hours earlier) and an article about the end of the threat score 0":
      "Місцеві повідомлення про сирени, вибухи чи порушення повітряного простору; сама лише стаття тривоги не вмикає. Стаття, яка лише повторює Alert RCB (виданий до 4 годин раніше), і стаття про кінець загрози — 0 балів",
    "Official RCB alert from the Regional Warning System or a new gov.pl/RCB notice. Since 17.09.2026 RCB sends three kinds of message and they weigh accordingly: “the situation is being monitored” 1.5 · “a massive attack is under way… react to alarm signals” 3 · “threat of an air attack, find a safe place” 4.5. A later alert does not add to the earlier one — the current one counts. A level 2 or 3 alert adds at most 1.5 to the other signals, but the score does not drop below its weight — it usually describes the same drones we already see. An RCB article on gov.pl about an alert that RSO has already cancelled scores nothing":
      "Офіційний Alert RCB із Регіональної системи оповіщення або нове повідомлення gov.pl/RCB. Від 17.09.2026 RCB надсилає три види повідомлень, і вони важать відповідно: «ситуацію моніторять» 1,5 · «триває масований напад… реагуйте на сигнали тривоги» 3 · «загроза нападу з повітря, знайдіть безпечне місце» 4,5. Пізніша тривога не додається до попередньої — рахується поточна. Тривога 2-го чи 3-го рівня додає до інших сигналів щонайбільше 1,5 бала, але оцінка не опускається нижче її ваги — зазвичай вона описує ті самі дрони, які ми вже бачимо. Стаття RCB на gov.pl про тривогу, яку RSO вже скасувала, балів не дає",
    "Military aviation activity over twice the seven-day baseline for the same time of day — informational only":
      "Активність військової авіації понад подвійну семиденну норму для тієї самої пори доби — лише інформація",
    "Rare ground-up ADHOC/R/NPZ/D zone; routine and repeating zones do not score. In the north it weighs twice as much, because NEPTUN does not reach there":
      "Рідкісна зона ADHOC/R/NPZ/D від землі; рутинні й повторювані зони балів не дають. На півночі важить удвічі більше, бо NEPTUN туди не сягає",
    "+1 płn.": "+1 півн.",
    "Baltic": "Балтика",
    "Air incident reported by Lithuanian, Latvian or Estonian media; an air-raid alert announced there is only a trace (Lithuania 0.3, Latvia 0.18, Estonia 0.12); an all-clear ends its contribution. Only a report from the last 30 minutes about something happening now counts — commentary and after-the-fact reports do not. A headline that still announces an alert (e.g. for a smaller region) is not an all-clear; an article published before the all-clear does not reopen the alert, and a report about alerts in other countries is not an alert in the outlet’s own country. It reaches the whole coast: Podlaskie, Warmian-Masurian and Pomeranian at full weight, West Pomeranian at half":
      "Повітряний інцидент за повідомленнями литовських, латвійських чи естонських ЗМІ; оголошена там повітряна тривога — лише слід (Литва 0,3, Латвія 0,18, Естонія 0,12); відбій завершує її внесок. Рахується лише повідомлення за останні 30 хвилин про те, що відбувається зараз — коментарі й ретроспективи ні. Заголовок, який досі оголошує тривогу (напр. для меншого регіону), не є відбоєм; стаття, опублікована до відбою, не відкриває тривогу знову, а репортаж про тривоги в інших країнах не є тривогою в країні редакції. Сягає всього узбережжя: Підляське, Вармінсько-Мазурське й Поморське з повною вагою, Західнопоморське — з половинною",
    "alert +0.3": "тривога +0,3",
    "Neighbours": "Сусіди",
    "NATO neighbour airspace closure in northern Romania, Estonia or Lithuania — observational signal":
      "Закриття повітряного простору сусідом по НАТО на півночі Румунії, в Естонії чи Литві — спостережний сигнал",
    "How NEPTUN object points are calculated": "Як нараховуються бали за об’єкти NEPTUN",
    "One Shahed 80 km from the border is different from six Shaheds 50 km away, while a short-range FPV drone does not threaten Poland. The score combines object class, count, distance, heading, confidence and position quality.":
      "Один Shahed за 80 км від кордону — це не те саме, що шість Shahed за 50 км, а FPV-дрон малої дальності Польщі не загрожує. Бал поєднує клас об’єкта, кількість, відстань, курс, достовірність і якість позиції.",
    "Object class": "Клас об’єкта",
    "ballistic missile 3.0 · MiG-31K 2.6 · cruise missile 2.4 · KAB 1.8 · Shahed 1.4 · drone 1.1 · reconnaissance 0.15 · FPV 0":
      "балістична ракета 3,0 · МіГ-31К 2,6 · крилата ракета 2,4 · КАБ 1,8 · Shahed 1,4 · дрон 1,1 · розвідувальний 0,15 · FPV 0",
    "Count": "Кількість",
    "square root of object count — four objects weigh twice as much as one, not four times as much":
      "квадратний корінь із кількості об’єктів — чотири об’єкти важать удвічі більше за один, а не вчетверо",
    "Distance": "Відстань",
    "weight changes smoothly: 0 km ×1.7 · 15 km ×1.6 · 45 km ×1.3 · 80 km ×1.0 · 110 km ×0.7 · 150 km ×0.4 · 200 km ×0.25 · 250 km ×0.1 · farther 0. An object scores every province within 250 km, each by its distance to that province":
      "вага змінюється плавно: 0 км ×1,7 · 15 км ×1,6 · 45 км ×1,3 · 80 км ×1,0 · 110 км ×0,7 · 150 км ×0,4 · 200 км ×0,25 · 250 км ×0,1 · далі 0. Об’єкт дає бали кожному воєводству в межах 250 км, кожному — за відстанню до нього",
    "Heading": "Курс",
    "within ±50° of the direction to Poland full weight, from 50° to 70° the weight falls to zero; unknown heading ×0.5 and only up to 150 km":
      "у межах ±50° від напрямку на Польщу повна вага, від 50° до 70° вага спадає до нуля; невідомий курс ×0,5 і лише до 150 км",
    "Wave": "Хвиля",
    "three different objects within 15 minutes and closer than 150 km add 0.5 pt together, whether or not their heading is known — several objects at once mean more than each on its own":
      "три різні об’єкти протягом 15 хвилин і ближче ніж 150 км разом додають 0,5 бала, незалежно від того, чи відомий їхній курс — кілька об’єктів одночасно означають більше, ніж кожен окремо",
    "Confidence": "Достовірність",
    "confidence (high ×1.0, medium ×0.6, low ×0.35), number of independent reports (one ×0.7, two ×0.9, three–four ×1.1, five or more ×1.25) and observation status (confirmed ×1.1, uncertain ×0.85, fresh ×0.7)":
      "достовірність (висока ×1,0, середня ×0,6, низька ×0,35), кількість незалежних повідомлень (одне ×0,7, два ×0,9, три–чотири ×1,1, п’ять і більше ×1,25) і статус спостереження (підтверджений ×1,1, непевний ×0,85, свіжий ×0,7)",
    "Position quality": "Якість позиції",
    "Near the border": "Біля кордону",
    "minimum points with at least two reports and a point position: a missile or MiG-31K within 60 km of the border — at least 2 pts (1 pt with unknown heading); a drone or Shahed within 30 km of a province — at least 2 pts (yellow) in that province, even without a known heading, unless it is flying away from Poland. This extra does not pass to neighbouring provinces. A single report is not enough":
      "мінімум балів щонайменше за двох повідомлень і точкової позиції: ракета або МіГ-31К у межах 60 км від кордону — щонайменше 2 бали (за невідомого курсу 1 бал); дрон або Shahed у межах 30 км від воєводства — щонайменше 2 бали (жовтий) у цьому воєводстві, навіть без відомого курсу, якщо він не летить від Польщі. Цей додаток не переходить до сусідніх воєводств. Одного повідомлення не досить",
    "source point ×1.0 · source-reported area ×0.6 · recognised locality centre ×0.5; area positions cannot trigger ETA thresholds":
      "точка джерела ×1,0 · район, повідомлений джерелом, ×0,6 · розпізнаний центр населеного пункту ×0,5; районні позиції не можуть вмикати пороги за часом підльоту",
    "The model was checked against documented incidents. A mass border violation or a missile immediately next to the border crosses an alert threshold; routine activity over western Ukraine stays below it. NEPTUN contribution is capped at 8 points.":
      "Модель перевірено на задокументованих подіях. Масове порушення кордону або ракета одразу біля кордону переходять поріг тривоги; звичайна активність над заходом України лишається нижче. Внесок NEPTUN обмежено 8 балами.",
    "Estimated arrival time": "Орієнтовний час підльоту",
    "Distance alone is misleading: 130 km may mean about 10 minutes for a cruise missile and about 45 minutes for a drone. When possible, Strażnik estimates time to the Polish border and to your province using reported, measured or class-typical speed.":
      "Сама лише відстань оманлива: 130 км для крилатої ракети — це близько 10 хвилин, а для дрона — близько 45. Коли це можливо, Strażnik оцінює час підльоту до кордону Польщі й до вашого воєводства за повідомленою, виміряною або типовою для класу швидкістю.",
    "The estimate is conservative: 2.5 minutes are deducted for measured source delay. With a heading that is known or calculated from movement (not presumed from the target’s name), at least two confirmations, medium/high confidence and a point (not area) position, the model can raise yellow at ≤10 minutes and red at ≤5 minutes.":
      "Оцінка консервативна: 2,5 хвилини віднімаємо на виміряну затримку джерела. За курсу, відомого або обчисленого з руху (а не припущеного з назви цілі), щонайменше двох підтверджень, середньої чи високої достовірності й точкової (не районної) позиції модель може підняти жовтий при ≤10 хвилинах, а червоний — при ≤5 хвилинах.",
    "This is an estimate, not a promise. It assumes unchanged speed and heading and does not account for air defence. No time is shown when heading is unknown. NEPTUN's ‘confirmed’ may confirm a report rather than coordinate accuracy. A recognised locality-centre point gets only a rounded area distance, with no route or ETA.":
      "Це оцінка, а не обіцянка. Вона припускає незмінні швидкість і курс і не враховує протиповітряної оборони. Коли курс невідомий, часу не показуємо. «Підтверджено» в NEPTUN може означати підтвердження повідомлення, а не точності координат. Точка, розпізнана як центр населеного пункту, отримує лише округлену відстань по району — без маршруту й часу підльоту.",
    "Levels": "Рівні",
    "≥ 2 pts — ELEVATED ATTENTION: yellow region, short attention sound and heads-up notification.":
      "≥ 2 бали — ПІДВИЩЕНА УВАГА: жовтий регіон, короткий сигнал уваги і спливне сповіщення.",
    "≥ 4 pts and a confirmation — HIGH PRIORITY: red region, modulated air-raid siren, vibration and loud notification.":
      "≥ 4 бали й підтвердження — ВИСОКИЙ ПРІОРИТЕТ: червоний регіон, модульована сирена повітряної тривоги, вібрація і гучне сповіщення.",
    "Where to find things": "Де що знайти",
    "☰ Panel — province scores, signal timeline, nearby objects and military aviation.":
      "☰ Панель — бали воєводств, стрічка сигналів, найближчі об’єкти й військова авіація.",
    "Legend — explains every map symbol and colour.": "Легенда — пояснює кожен символ і колір на мапі.",
    "⚙ Settings — your province, alert permissions, sound tests, language and optional backend.":
      "⚙ Налаштування — ваше воєводство, дозволи на тривоги, тести звуку, мова і власний сервер.",
    "◎ / ⤢ — return to your region or show Poland and Ukraine.": "◎ / ⤢ — повернення до свого регіону або показ Польщі й України.",
    "zones — shows active PAŻP airspace zones (airspace closed by the military). Tap a zone to see what it is and since when it has been active. Zones add no points — they are information only.":
      "зони — показують активні зони повітряного простору PAŻP (простір, закритий військовими). Торкніться зони, щоб побачити, що це і відколи діє. Зони балів не додають — це лише інформація.",
    "Top LEDs — data-source status; select an object or aircraft for details.":
      "Діоди вгорі — стан джерел даних; торкніться об’єкта або літака, щоб побачити деталі.",
    "What this app does NOT do": "Чого цей застосунок НЕ робить",
    "NEPTUN is an OSINT/crowdsourced aggregator, not radar, so confidence and position uncertainty are always shown. A new ID at the same locality-centre point does not prove a new physical object and is not automatically counted twice. ADS-B contains only public transponder emissions and cannot reveal aircraft flying dark.":
      "NEPTUN — агрегатор OSINT і повідомлень людей, а не радар, тому ми завжди показуємо достовірність і невизначеність позиції. Новий ідентифікатор у тій самій точці центру населеного пункту не доводить появи нового фізичного об’єкта і не рахується автоматично вдруге. ADS-B містить лише відкриті сигнали транспондерів і не покаже літаків, які летять без них.",
    "Data: NEPTUN · © adsb.lol (ODbL) · PAŻP · gov.pl/RCB · regional and Baltic media · neighbouring airspace sources · map © OpenFreeMap, © OpenMapTiles, © OpenStreetMap":
      "Дані: NEPTUN · © adsb.lol (ODbL) · PAŻP · gov.pl/RCB · регіональні та балтійські ЗМІ · джерела про повітряний простір сусідів · мапа © OpenFreeMap, © OpenMapTiles, © OpenStreetMap",
    "I understand — continue": "Зрозуміло — далі",
    "Data sources": "Джерела даних",
    "Each LED at the top represents one data source. Fusion relies on agreement between several sources, so one unavailable source reduces confirmation rather than disabling warnings.":
      "Кожна діода вгорі — це одне джерело даних. Синтез спирається на збіг кількох джерел, тому одне недоступне джерело зменшує підтвердження, а не вимикає попередження.",
    "Foreign aircraft over the eastern flank": "Чужі літаки над східним флангом",
    "Military aircraft with Russian or Belarusian registration visible in public ADS-B/MLAT data over and around the eastern flank. In history, this panel follows the selected time. This observes transponder emissions; it is not radar tracking and is not an alert. Missing data does not imply empty airspace.":
      "Військові літаки з російською чи білоруською реєстрацією, видимі у відкритих даних ADS-B/MLAT над східним флангом і поблизу. В історії ця панель іде за обраним часом. Це спостереження сигналів транспондерів, а не радарне стеження, і не тривога. Відсутність даних не означає порожнього неба.",
    "In range now": "Зараз у зоні",
    "Log — entered / disappeared from range": "Журнал — увійшли / зникли із зони",
    "Cameras": "Камери",
    "Public city and tourism cameras (worldcam.pl). I do not show their previews here: worldcam.pl's terms do not permit displaying their thumbnails in someone else's app. Tap a tile to open the camera at the source. Besides cameras that were live when the app was built, the list includes a few from the Bieszczady Mountains suggested by users. Most cameras show the ground, not the sky; they only provide additional context.":
      "Відкриті міські й туристичні камери (worldcam.pl). Я не показую їхніх переглядів у застосунку: правила worldcam.pl не дозволяють показувати їхні мініатюри в чужому застосунку. Торкніться плитки, щоб відкрити камеру на джерелі. Окрім камер, які працювали під час збирання застосунку, у списку є кілька камер із Бещад, запропонованих користувачами. Більшість камер показують землю, а не небо; вони дають лише додатковий контекст.",
    "I do not list cameras from Ukraine: since 2022 live streams from them have been banned, because they help correct artillery fire. Collecting them in an app that tracks air objects would be exactly the use that ban protects against.":
      "Я не показую камер з України: від 2022 року трансляції з них заборонені, бо допомагають коригувати вогонь. Збирати їх у застосунку, що стежить за повітряними об’єктами, було б саме тим застосуванням, від якого ця заборона захищає.",
    "Push alerts": "Push-сповіщення",
    "receive warnings even when you are not looking at your phone": "отримуйте попередження навіть тоді, коли не дивитесь у телефон",
    "Strażnik is useful only if it can warn you before you open it. Alerts for your region arrive as push notifications, even when the app is closed and the screen is off.":
      "Strażnik корисний лише тоді, коли може попередити вас, перш ніж ви його відкриєте. Тривоги для вашого регіону приходять як push-сповіщення навіть при закритому застосунку й вимкненому екрані.",
    "Notification permission is required. For red alerts, full-screen alert permission is also recommended.":
      "Потрібен дозвіл на сповіщення. Для червоних тривог радимо також дозвіл на повноекранну тривогу.",
    "We only ask for notification permission. So that a red alert can reach you at night, keep “Time Sensitive Notifications” on and allow Strażnik in your Sleep focus (Settings → Focus → Sleep → Apps).":
      "Ми просимо лише дозвіл на сповіщення. Щоб червона тривога дійшла вночі, тримайте увімкненими «Сповіщення з урахуванням часу» і дозвольте Strażnika у фокусі «Сон» (Налаштування → Фокус → Сон → Програми).",
    "Not now": "Не зараз",
    "Enable notifications": "Увімкнути сповіщення",
    "Full-screen alert": "Повноекранна тривога",
    "check the permission after an update": "перевірте дозвіл після оновлення",
    "Android 14 and later may turn this permission off when an app from outside the Play Store is updated. Without it a red alert will not wake the locked screen — you will only get a regular notification.":
      "Android 14 і новіші можуть вимкнути цей дозвіл, коли оновлюється застосунок з-поза Play Store. Без нього червона тривога не розбудить заблокованого екрана — ви отримаєте лише звичайне сповіщення.",
    "We will open system settings: allow full-screen notifications for Strażnik and come back to the app.":
      "Ми відкриємо системні налаштування: дозвольте Strażnikowi повноекранні сповіщення і поверніться до застосунку.",
    "Check permission": "Перевірити дозвіл",
    "Alerts": "Тривоги", "My places": "Мої місця", "Sound": "Звук", "App": "Застосунок",
    "Alerts while the app is closed": "Тривоги, коли застосунок закритий",
    "Alerts for your province arrive as push notifications even when the app is closed or the phone is asleep. Full-screen permission is required for a red alert to wake the screen. This needs the Strażnik server: in emergency mode (server unavailable) alerts arrive only while the app is open.":
      "Тривоги для вашого воєводства приходять як push-сповіщення навіть тоді, коли застосунок закритий або телефон спить. Щоб червона тривога розбудила екран, потрібен дозвіл на повноекранну тривогу. Для цього потрібен сервер Strażnika: в аварійному режимі (сервер недоступний) тривоги приходять лише при відкритому застосунку.",
    "Alerts for your province arrive as a push notification — also when the app is closed, the screen is locked or the phone is asleep. The Strażnik server sends the signal straight to the phone; notification permission is all that is needed. This needs a working server: in fallback mode (server unreachable) alerts only arrive while the app is open.":
      "Тривоги для вашого воєводства приходять як push-сповіщення — також коли застосунок закритий, екран заблокований або телефон спить. Сервер Strażnika надсилає сигнал просто на телефон; достатньо дозволу на сповіщення. Для цього потрібен робочий сервер: в аварійному режимі (сервер недоступний) тривоги приходять лише при відкритому застосунку.",
    "Alerts on this phone": "Тривоги на цьому телефоні",
    "Turn off if you only want to view the map": "Вимкніть, якщо хочете лише дивитися мапу",
    "Notification settings": "Налаштування сповіщень",
    "Disable battery optimisation": "Вимкнути економію батареї",
    "Alert despite Do Not Disturb": "Тривога попри «Не турбувати»",
    "Red alert": "Червона тривога",
    "Siren": "Сирена",
    "Vibration only": "Лише вібрація",
    "Regular notification": "Звичайне сповіщення",
    "▶ Feel: yellow (U)": "▶ Відчути: жовтий (U)",
    "▶ Feel: red (A)": "▶ Відчути: червоний (A)",
    "The vibration patterns are not a choice: yellow always vibrates “U”, red always “A”. The buttons only play them so you can recognise them.": "Ритм вібрації не обирається: жовта завжди вібрує «U», червона — завжди «A». Кнопки лише відтворюють його, щоб ви його впізнали.",
    "On iPhone “Silent” mutes yellow even with the app closed: the banner and vibration stay. This setting never affects the red alert. For silence on red as well, turn off Critical Alerts in iPhone Settings → Strażnik → Notifications.": "На iPhone «Без звуку» вимикає звук жовтого навіть за закритого застосунку: банер і вібрація залишаються. На червону тривогу це налаштування ніколи не впливає. Щоб вимкнути звук і для червоного, вимкніть критичні сповіщення в Параметрах iPhone → Strażnik → Сповіщення.",
    "Flash the torch on a red alert": "Блимати ліхтариком при червоній тривозі",
    "When the phone lies face down or you cannot hear the siren": "Коли телефон лежить екраном донизу або ви не чуєте сирени",
    "When the torch flashes": "Коли блимає ліхтарик",
    "The torch flashes once a second with the red alert: on the screen over the lock and in the open app, until you acknowledge it or for 15 minutes. When the phone is in use and the alert arrives as a notification, it flashes for 8 seconds. It also works with “Vibration only” and during quiet hours, but not with “Regular notification”. Strażnik does not ask for camera access and takes no photos.": "Ліхтарик блимає раз на секунду разом із червоною тривогою: на екрані над блокуванням і у відкритому застосунку, до підтвердження або протягом 15 хвилин. Коли телефон використовується і тривога приходить як сповіщення, він блимає 8 секунд. Працює також у режимі «Лише вібрація» та в години тиші, але не зі «Звичайним сповіщенням». Strażnik не просить доступу до камери й не робить знімків.",
    "Quiet hours": "Години тиші",
    "E.g. at night: yellow without sound, red vibration only": "Напр. уночі: жовтий без звуку, червоний лише вібрацією",
    "From": "Від",
    "to": "до",
    "Red during quiet hours": "Червоний у години тиші",
    "Unchanged": "Без змін",
    "During these hours yellow arrives without sound — a banner and vibration. Red depends on your choice: vibration only (the full screen and strong vibration stay) or unchanged — as set above for the red alert. Quiet hours never make an alert louder. Outside these hours everything works as above. With the phone in another room you may not feel the vibration. The hours follow the phone's clock.": "У ці години жовтий приходить без звуку — банер і вібрація. Червоний залежно від вибору: лише вібрацією (повний екран і сильна вібрація лишаються) або без змін — так, як налаштовано вище для червоної тривоги. Години тиші ніколи не роблять тривогу гучнішою. Поза цими годинами все працює, як вище. Якщо телефон в іншій кімнаті, вібрацію можна не відчути. Години рахуються за годинником телефона.",
    "On iPhone the red alert siren is controlled by iOS, not by Strażnik — there is nothing to change in this section. The red alert will sound despite mute and Focus mode if Critical Alerts are turned on in iPhone Settings → Strażnik → Notifications. With them turned off, red arrives without sound — also at night. After changing it, open Strażnik once so it updates the alert subscription.": "На iPhone сиреною червоної тривоги керує iOS, а не Strażnik — у цьому розділі нічого змінювати. Червона тривога пролунає попри вимкнений звук і режим Фокусування, якщо в Налаштуваннях iPhone → Strażnik → Сповіщення ввімкнено Критичні оповістки. Якщо їх вимкнути, червона тривога прийде без звуку — також уночі. Після зміни один раз відкрийте Strażnik, щоб він оновив підписку на тривоги.",
    "Critical alerts are a separate permission from Apple: a red alert will sound even when the phone is muted with the switch or in Focus mode. It applies to the red level only — the yellow attention signal stays quiet. iPhone asks for this permission once; if you decline it, you can turn it on later in the phone’s Settings. You can withdraw it at any time in the same place.": "Критична тривога — це окремий дозвіл Apple: червона тривога пролунає навіть тоді, коли телефон вимкнено перемикачем або він у режимі Фокусування. Це стосується лише червоного рівня — жовтий сигнал уваги лишається тихим. iPhone запитає про цей дозвіл лише один раз; якщо ви відмовите, увімкнете його згодом у Налаштуваннях телефону. Відкликати його можна будь-коли там само.",
    "Allow full-screen alerts": "🚨 Дозволити повноекранні тривоги",
    "Check full-screen alert permission": "Перевірити дозвіл на повноекранну тривогу",
    "On iPhone a red alert arrives as a notification marked “Urgent”: it appears over the lock screen and plays our siren. It does not take over the screen and does not repeat the sound — iOS does not allow regular apps to do that. With the ringer muted the alert is silent: a banner and a vibration — as long as Settings → Sounds & Haptics → Haptics is not set to “Don’t Play in Silent Mode”. For it to reach you at night, check two settings: Settings → Notifications → Strażnik → “Time Sensitive Notifications” and Settings → Focus → Sleep → Apps → allow Strażnik. Without them iOS holds the alert until you unlock the phone.":
      "На iPhone червона тривога приходить як сповіщення з позначкою «Терміново»: воно з’являється над заблокованим екраном і програє нашу сирену. Воно не займає всього екрана і не повторює звуку — iOS не дозволяє цього звичайним застосункам. При вимкненому дзвінку тривога буде беззвучною: залишиться банер і вібрація — якщо в Налаштування → Звуки і тактильні сигнали → Тактильні сигнали не вибрано «Не відтворювати в тихому режимі». Щоб вона проходила й уночі, перевірте два місця: Налаштування → Сповіщення → Strażnik → «Сповіщення з урахуванням часу» і Налаштування → Фокус → Сон → Програми → дозвольте Strażnika. Без цього iOS притримає тривогу до розблокування телефону.",
    "A full-screen alert wakes the display and appears above the lock screen. Android 14 or later may revoke this permission after an update, so verify it manually.":
      "Повноекранна тривога вмикає екран і показується над блокуванням. Android 14 і новіші можуть скасувати цей дозвіл після оновлення, тому перевірте його особисто.",
    "Battery saving is a separate matter. On stock Android a high-priority push gets through Doze and this permission is not needed. But Samsung, Xiaomi, Huawei, Oppo and similar skins can put an app to sleep so deeply that the alert does not arrive at all until you open Strażnik yourself — allowed notifications do not rule this out, because it is a separate setting. On such a phone lift the restriction with the button below, and in the battery settings take Strażnik out of the sleeping apps.":
      "Економія батареї — окрема річ. На чистому Android push із високим пріоритетом проходить крізь режим сну, і цей дозвіл не потрібен. Але Samsung, Xiaomi, Huawei, Oppo та подібні оболонки можуть приспати застосунок так глибоко, що тривога не дійде взагалі, доки ви самі не відкриєте Strażnika — дозволені сповіщення цього не виключають, бо це окреме налаштування. На такому телефоні зніміть обмеження кнопкою нижче, а в налаштуваннях батареї приберіть Strażnika зі сплячих застосунків.",
    "Save up to 8 places and choose which provinces you want notifications for. Exact places remain on this device.":
      "Збережіть до 8 місць і виберіть, для яких воєводств хочете отримувати сповіщення. Точні місця залишаються на цьому пристрої.",
    "Alert sounds": "Звукові сигнали",
    "Yellow (≥2 pts): attention sound and heads-up notification. Red (≥4 pts): modulated siren, vibration and a full-screen alert.":
      "Жовтий рівень (≥2 бали) — сигнал уваги і спливне сповіщення. Червоний (≥4 бали) — модульована сирена, вібрація і повноекранна тривога.",
    "Yellow (≥2 pts): attention sound and heads-up notification. Red (≥4 pts): modulated air-raid siren and vibration. Played while the app is open; with the app closed the alert arrives as a push notification (with the siren for red).":
      "Жовтий рівень (≥2 бали) — сигнал уваги і спливне сповіщення. Червоний (≥4 бали) — модульована сирена повітряної тривоги і вібрація. Звучить при відкритому застосунку; при закритому тривога приходить як push-сповіщення (із сиреною для червоного).",
    "▶ Test: attention": "▶ Тест: увага",
    "▶ Test: siren": "▶ Тест: сирена",
    "▶ Test: full alert": "▶ Тест: повна тривога",
    "The red siren continues until you acknowledge the alert.": "При червоному рівні сирена грає безперервно, доки ви не підтвердите тривогу.",
    "Attention sound volume (yellow)": "Гучність сигналу уваги (жовтий)",
    "Normal": "Звичайна",
    "Quieter": "Тихіше",
    "No sound": "Без звуку",
    "Alert volume": "Гучність тривоги",
    "Red alert always at full volume": "Червона тривога завжди на повній гучності",
    "Strażnik siren volume": "Гучність сирени Strażnik",
    [SL_NOTE_EN]: "Незалежно від будильника: Strażnik більше не змінює гучність Android «Будильники», а звучить тихіше відносно неї. На екрані тривоги сирена звучить саме з цією гучністю, а з банером (телефон використовується) — з найближчим нижчим рівнем: 100, 75, 50 або 25% (нижче 25% — 25%, тихішого немає). 0% вимикає сирену, а повний екран і вібрація залишаються.",
    "Android sound settings": "Налаштування звуку Android",
    "▶ Test: red native (in 5 s)": "▶ Тест: червона системна (через 5 с)",
    "▶ Test: yellow native (in 5 s)": "▶ Тест: жовта системна (через 5 с)",
    "The test uses the real notification path: lock the screen within 5 seconds to check the alert above the lock screen. Silence it with the button on the alert screen or “Silence alert” in the notification. From 1.8.19 the alert text comes in the app language; the reasons (signal titles) stay in Polish.":
      "Тест іде справжнім шляхом сповіщення: заблокуйте екран протягом 5 секунд, щоб побачити тривогу над блокуванням. Вимкніть її кнопкою на екрані тривоги або «Вимкнути тривогу» у сповіщенні. Від 1.8.19 текст тривоги приходить мовою застосунку; причини (назви сигналів) залишаються польською.",
    "Interface language": "Мова інтерфейсу",
    "Map: object tracks": "Мапа: шляхи об’єктів", "Object tracks": "Шляхи об’єктів",
    "Drones and missiles (NEPTUN)": "Дрони й ракети (NEPTUN)",
    "Aircraft and helicopters (ADS-B)": "Літаки й гелікоптери (ADS-B)",
    "Off": "Вимкнено",
    "Flown track": "Пройдений шлях",
    "Track and heading": "Шлях і курс",
    "Selected and near the border": "Вибраний і біля кордону",
    "All": "Усі",
    "Off (followed aircraft only)": "Вимкнено (лише супроводжуваний літак)",
    "App version": "Версія застосунку",
    "⬆ Check for updates": "⬆ Перевірити оновлення",
    "The APK version checks for a newer release at every launch and when it returns to the foreground. On a phone with Google Play, once the release is in the store, it takes you to Google Play — both versions carry the same signature. A dismissed non-critical update can be checked again here.":
      "Версія з файлу APK перевіряє наявність новішого випуску при кожному запуску й поверненні на передній план. На телефоні з Google Play, коли випуск уже є в магазині, вона відкриває Google Play — обидві версії мають однаковий підпис. Пропущене некритичне оновлення можна перевірити тут вручну.",
    "Advanced: shared backend": "Додатково: спільний сервер",
    "Server address (optional)": "Адреса сервера (необов’язково)",
    "By default the app uses the Strażnik server (straznik.eu) — data and fusion are computed once on the server. When the server is unavailable, the app switches to its built-in mode and computes on the device. Enter your own HTTPS address (e.g. https://straznik.your-domain.pl) only if you want to use your own backend. HTTP and certificates added manually to the phone are not supported in the production build.":
      "Типово застосунок користується сервером Strażnika (straznik.eu) — дані й синтез рахуються один раз на сервері. Коли сервер недоступний, застосунок переходить у вбудований режим і рахує сам на пристрої. Власну адресу HTTPS (напр. https://straznik.ваш-домен.pl) вказуйте лише тоді, коли хочете користуватися власним сервером. HTTP і сертифікати, додані до телефону вручну, у виробничому випуску не підтримуються.",
    "User guide ↗": "Інструкція ↗",
    "User guide": "Інструкція користувача",
    "Android and web ↗": "Android і сайт ↗",
    "Changelog ↗": "Історія змін ↗",
    "Support the author ☕": "Підтримати автора ☕",
    "Cancel": "Скасувати",
    "Save": "Зберегти",
    "A saved place does not indicate your presence. Data remains on this device.":
      "Збережене місце не означає, що ви там перебуваєте. Дані лишаються на цьому пристрої.",
    "＋ Add place": "＋ Додати місце",
    "Place name": "Назва місця",
    "Place scope": "Точність місця",
    "Province": "Воєводство",
    "Province + one-time location": "Воєводство + одноразове місцеперебування",
    "◎ Read location once": "◎ Зчитати місцеперебування один раз",
    "Remove saved position": "Видалити збережену позицію",
    "Watch alerts for this province": "Стежити за тривогами для цього воєводства",
    "How it works: when the app is closed, in the background or the screen is locked, you receive a province-level alert. After it arrives, open Strażnik and keep it in the foreground — for a saved exact location the app locally shows distance and, when heading and speed allow it, an estimated arrival time.":
      "Як це працює: коли застосунок закритий, у фоні або екран заблокований, ви отримуєте тривогу рівня воєводства. Після цього відкрийте Strażnika й тримайте його на передньому плані — для збереженого точного місця застосунок локально покаже відстань, а коли курс і швидкість це дозволяють, і орієнтовний час підльоту.",
    "Several places in the same province or county create one notification subscription. The notification provider only learns provinces or county numbers; place names and coordinates are not sent to the VPS or notifications. A county chosen by hand stays on this device.":
      "Кілька місць в одному воєводстві або повіті створюють одну підписку на сповіщення. Постачальник сповіщень знає лише воєводства або номери повітів; назви місць і координати не надсилаються ні на сервер, ні у сповіщення. Повіт, вибраний вручну, залишається на цьому пристрої.",
    "Delete place": "Видалити місце",
    "Cancel changes": "Скасувати зміни",
    "Save on device": "Зберегти на пристрої",
    "📍 Detect with GPS": "📍 Визначити за GPS",
    "Open My places": "Відкрити Мої місця",
    "connecting…": "з’єднання…",
    "LIVE": "НАЖИВО",
    "(OSINT aggregator — not radar) · ADS-B: © adsb.lol (ODbL) · PAŻP · RCB · Map:":
      "(агрегатор OSINT — не радар) · ADS-B: © adsb.lol (ODbL) · PAŻP · RCB · Мапа:",
    "(OSINT aggregator — not radar; always check confidence and ±km) · ADS-B: © adsb.lol (ODbL) · Map:":
      "(агрегатор OSINT — не радар; завжди перевіряйте достовірність і ±км) · ADS-B: © adsb.lol (ODbL) · Мапа:",
    "An eastern event also raises awareness in neighbouring provinces: a neighbour gets 40% of its points, the next ring 40% of that (16%) and so on. Only a province with at least 2 pts passes points on, and only Ukrainian oblast alerts, media, aviation and zones are passed — not a regional RCB alert and not NEPTUN objects, because every object already scores every province within 250 km by its own distance (since 1.7.99; before, the same drone was counted a second time in the neighbour). Transferred points alone do not send a notification — that takes at least 1 pt from the province’s own signals.":
      "Подія на сході підвищує увагу й у сусідніх воєводствах: сусід отримує 40% балів, наступне коло — 40% від цього (16%) і так далі. Бали передає лише воєводство з щонайменше 2 балами, і передаються тільки тривоги в областях України, ЗМІ, авіація та зони — не регіональний Alert RCB і не об'єкти NEPTUN, бо кожен об'єкт уже дає бали кожному воєводству в радіусі 250 км за власною відстанню (з 1.7.99; раніше той самий дрон рахувався в сусіда вдруге). Самі лише передані бали не надсилають сповіщення — для цього потрібен щонайменше 1 бал власних сигналів.",
    "Buy me a coffee": "Пригостити кавою",
    "Download app": "Завантажити застосунок",
    "Symbol legend": "Легенда символів",
    "Detect with GPS": "Визначити за GPS",
    "My location": "Моє місцеперебування",
  };

  function translateStatic(root) {
    if (lang === "pl") return;
    document.documentElement.lang = "en";
    document.title = "Strażnik — air threat map and alerts for Poland";
    const walker = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const raw = node.nodeValue, key = raw.trim();
      if (!key || !EN[key]) continue;
      node.nodeValue = raw.replace(key, EN[key]);
    }
    // Atrybucja jest podzielona linkami na kilka węzłów, więc jej krótkie
    // fragmenty tłumaczymy bez usuwania wymaganych odnośników do mapy i danych.
    const fragments = [["agregator OSINT — nie radar", "OSINT aggregator — not radar"],
      // wiersz legendy o śmigłowcu jest jednym węzłem łamanym w źródle na dwie linie,
      // więc nie trafia w słownik całych fraz — tłumaczymy go po kawałku
      ["śmigłowiec wojskowy (ADS-B)", "military helicopter (ADS-B)"],
      ["kliknij maszynę: model, przeznaczenie, operator",
       "select an aircraft: model, role and operator"],
      ["zawsze sprawdzaj", "always check"], ["Mapa:", "Map:"]];
    for (const node of nodes) for (const [from,to] of fragments)
      if (node.nodeValue.includes(from)) node.nodeValue = node.nodeValue.split(from).join(to);
    const attrs = {
      "btn-download": ["title","Get the Strażnik app for Android on Google Play"],
      "btn-ios": ["title","Get the Strażnik app for iPhone on the App Store"],
      "btn-kawa": ["title","Buy the author a coffee — voluntary support for the project"],
      "btn-apk": ["title","APK file from GitHub for phones without Google services (e.g. Huawei). On a phone with Google Play, install from the store."],
      "btn-instructions": ["title","Open the full Strażnik user guide"],
      "btn-about": ["title","About Strażnik — what it is and how it works"],
      "btn-legend": ["title","Symbol legend"], "btn-settings": ["title","My location and settings"],
      "btn-panel": ["title","Signal panel"], "btn-history": ["title","12-hour history"],
      "btn-home": ["title","Return to my region"], "btn-fit": ["title","Show all of Poland and Ukraine"],
      // zgłoszenie #1 z GitHuba: te trzy podpowiedzi zostawały po polsku
      "btn-3d": ["title","Switch between 2D and 3D view"],
      "btn-watch": ["title","Foreign (RU/BY) aircraft over the eastern flank"],
      "btn-push": ["title","Notifications"],
      "attr-i": ["title","Map sources"],
      "disclaimer-x": ["aria-label","Hide the warning (returns with an alert)"],
      "skrot-www-x": ["aria-label","Hide this bar"],
      "tb-slider": ["aria-label","Scroll through 12 hours of history"]
    };
    for (const [id, [a,v]] of Object.entries(attrs)) {
      const el = document.getElementById(id); if (!el) continue;
      el.setAttribute(a,v); if (el.hasAttribute("aria-label")) el.setAttribute("aria-label",v);
    }
    document.querySelector(".brand")?.setAttribute("aria-label", "About Strażnik");
    document.getElementById("status-leds")?.setAttribute("title", "Data-source status — select for details");
    const api = document.getElementById("set-api"); if (api) api.placeholder = "blank = Strażnik server (recommended)";
    const set = (sel, value) => { const el = document.querySelector(sel); if (el) el.textContent = value; };
    const setMany = (sel, values) => document.querySelectorAll(sel).forEach((el,i) => {
      if (values[i] != null) el.textContent = values[i];
    });
    // innerHTML, bo w okienku są odnośniki (GitHub, Mikrus) — textContent je kasował
    const brandInfo = document.querySelector(".brand-info");
    if (brandInfo) brandInfo.innerHTML = "<b>Strażnik</b> is an unofficial early-warning system. It combines NEPTUN, "
      + "ADS-B, PAŻP, RCB, media and Ukrainian regional alerts into one air-threat assessment for Polish provinces. "
      + "It is an <b>additional</b> source and does not replace sirens, RCB or RSO alerts. "
      + '<a href="https://github.com/cukierrro/Straznik" target="_blank" rel="noopener">Source code on GitHub ↗</a>'
      + '<div class="brand-info-host"><img src="assets/mikrus-logo.svg" alt="Mikrus" width="74" height="12">'
      + "<p>Strażnik's server is provided by <b>Mikrus</b> — Polish VPS hosting for enthusiasts. "
      + "Thank you for supporting the project!</p>"
      + '<a href="https://mikr.us" target="_blank" rel="noopener">Mikrus website ↗</a></div>';
    set("#disclaimer span", "UNOFFICIAL additional source — it does not replace sirens, RCB or RSO alerts. In a real emergency, follow official instructions.");
    // nowa nawigacja 1.7.23: dolne zakładki, menu „Więcej", kadrowanie mapy
    // v4 (14.10.2026): zakładki i Menu WYŁĄCZNIE po identyfikatorach. Po kolejności
    // dwa razy się już rozjechało (1.7.68 wpis GROTY, teraz zakładka GROTY w środku).
    set("#mapa-laduje-t", "Loading the map…");
    if (document.getElementById("sytuacja")?.textContent === "Wczytywanie sytuacji…") set("#sytuacja", "Loading the situation…");
    set("#tab-map-t", "Map"); set("#btn-panel-t", "Signals");
    set("#btn-history-t", "History"); set("#tab-more-t", "Menu");
    document.getElementById("btn-grota")?.setAttribute("aria-label", "GROTA — places of shelter");
    set("#more-h", "Menu");
    document.querySelector("#more-sheet .dlg-x")?.setAttribute("aria-label", "Close menu");
    set("#more-sheet .dlg-x span", "Close");
    set("#m-ustawienia", "Settings"); set("#m-powiadomienia", "Notifications");
    set("#m-cap-mapa", "Map"); set("#m-legenda", "Legend"); set("#m-3d", "3D view"); set("#m-wyglad", "Classic look");
    set("#m-ikony", "Object icons"); set("#iz-h", "Object icons");
    // #ab-wersja i wersja pod Menu: numer z telefonu, napis składa app.js (wpiszWersjeApki) w bieżącym języku
    try { if (typeof window.wpiszWersjeApki === "function") window.wpiszWersjeApki(localStorage.getItem("straznik_wersja_apki")); } catch (e) {}
    set("#iz-opis", "Shape and colours of the icons on the map, in cards and in the legend. Points, alerts and the number of objects do not change.");
    document.getElementById("iz-podglad")?.setAttribute("aria-label", "Preview: drone, Shahed, cruise missile, ballistic missile, KAB, airliner");
    document.querySelector("#ikony-okno .dlg-x")?.setAttribute("aria-label", "Close");
    set("#ikony-okno .dlg-x span", "Close");
    set("#iz-dalt-t", "Colour-blind mode"); set("#iz-dalt-o", "Colours that are easier to tell apart with colour vision deficiency: icons, alert levels, lights and banners. The same setting as in Settings → Map.");
    set("#iz-zestaw-t", "Set"); set("#iz-paleta-t", "Palette");
    set("#iz-stopka", "After the window closes, the map reloads with the new icons.");
    set("#m-obce", "Foreign aircraft (RU/BY)");
    set("#m-cap-info", "Information"); set("#m-o-aplikacji", "About and scoring");
    set("#m-instrukcja", "User guide"); set("#m-kawa", "Support the author");
    set("#btn-grota-web span", "GROTA — places of shelter in the app");
    set("#skrot-www-tekst", "This is a shortcut to the website, not the app. Alerts while the window is closed and shelter (GROTA) are in the phone app.");
    set("#skrot-www-pobierz", "↓ Get the app");
    set("#www-wersja", "This page always runs the current version — there is nothing to update. The phone version adds alerts while the app is closed and the GROTA module (nearest shelter). Get it with the ↓ Android and ↓ iOS buttons at the top of the screen.");
    // kolejność kafelków na mapie: mój region → strefy → cała PL
    setMany("#map-actions .map-btn span", ["my region", "zones", "whole PL"]);
    const zoneNote = [...document.querySelectorAll("#legend .muted-row")].pop();
    if (zoneNote) zoneNote.textContent = "the zone layer adds no points — only a rare D/R/NPZ/ADHOC "
      + "zone from the ground up over the east or north scores; tap a zone for details";
    const live = document.getElementById("tb-live");
    if (live) { live.textContent = "LIVE"; live.title = "Back to live view";
      live.setAttribute("aria-label", "Back to live view"); }
    const mode = document.querySelector(".tb-mode .tb-two");
    if (mode) mode.innerHTML = "HISTORY<br>VIEW";
    // v4: wiersze sekcji ustawień po identyfikatorach (wcześniej setMany po kolejności)
    set("#set-tytul", "Settings"); set("#set-x-t", "Close"); set("#set-wstecz-t", "Settings");
    document.querySelector("#settings .dlg-x")?.setAttribute("aria-label", "Close settings");
    set("#st-alarmy", "Alerts and permissions"); set("#st-miejsca", "My places");
    set("#st-dzwiek", "Sound"); set("#st-dzwiek-cisza", "and quiet hours"); set("#st-mapa", "Map"); set("#st-aplikacja", "Language, text and version");
    set("#set-lang-zastosuj", "Change language and restart");
    set("#set-api-zapisz", "Save address and restart");
    const langOpts = document.getElementById("set-lang")?.options;
    if (langOpts?.[2]) langOpts[2].textContent = "Українська";
    if (langOpts?.[0]) langOpts[0].textContent = "Polski";
    // linki w zakładce „Aplikacja" są wyłączone z tłumaczenia zbiorczego (żeby nie
    // skasować odnośników), więc podpisy ustawiamy osobno
    setMany("#more-links a", ["User guide ↗", "Changelog ↗", "Support the author ☕"]);
    const changes = document.querySelector('#more-links a[href*="zmiany"]');
    if (changes) changes.href = "https://cukierrro.github.io/Straznik/zmiany-en.html";
    // atrybucja: nazwy własne zostają, opis źródła musi być po angielsku
    const attr = document.getElementById("attr-text");
    if (attr) attr.innerHTML = 'Data: <a href="https://neptun.in.ua" target="_blank" rel="noopener">NEPTUN</a> — OSINT aggregator, not radar.<br>'
      + 'Aircraft: ADS-B © <a href="https://adsb.lol" target="_blank" rel="noopener">adsb.lol</a>, licence <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener">ODbL</a>; fallback <a href="https://flyitalyadsb.com" target="_blank" rel="noopener">FlyItalyADSB</a>, licence <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>.<br>'
      + 'Map: <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a>'
      + ' © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a>,'
      + ' data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
    const moreClose = document.querySelector('#more-sheet button[value="cancel"]');
    if (moreClose) moreClose.textContent = "Close";
    set("#adsb-list + p", "Public transponder data (aircraft that choose to be visible) — this is NOT hostile-aircraft tracking.");
    set("#alarm-todo", "What to do: go to a place of shelter or a room without windows, away from glass. Follow RCB and emergency-service messages.");
    // Emulator 13.12.2026: alarm otwarty jeszcze przed DOMContentLoaded ma już z app.js napis
    // „I'm here (Rodzice) — where to shelter”; ten wiersz zamieniał go na ogólne „Where to shelter”.
    // Tłumaczymy tylko polski oryginał z index.html.
    const schronic = document.querySelector("#alarm-grota span");
    if (schronic && schronic.textContent.trim() === "Gdzie się schronić") schronic.textContent = "Where to shelter";
    set("#alarm-map", "Watch the map");
    set("#alarm-safe", "I'm in a safe place");
    set("#cam-title", "Cameras");
    const camNote = document.querySelectorAll("#cameras p.fineprint")[1];
    if (camNote) camNote.textContent = "I do not list cameras from Ukraine: since 2022 live streams from them have been banned, because they help correct artillery fire. Collecting them in an app that tracks air objects would be exactly the use that ban protects against.";
    set("#onboard-bg h2", "Push alerts");
    set("#settings details p.fineprint", "By default the app uses the Strażnik server (straznik.eu) — data and fusion are computed once on the server. When the server is unavailable, the app switches to its built-in mode and computes on the device. Enter your own HTTPS address (e.g. https://straznik.your-domain.pl) only if you want to use your own backend. HTTP and certificates added manually to the phone are not supported in the production build.");
    set("#alarm-overlay .alarm-note", "This is an UNOFFICIAL signal. Check sirens, RCB and RSO alerts — official channels are authoritative.");
    set("#about .about-sub", "unofficial air threat map for Poland");
    /* PO IDENTYFIKATORACH: lista pozycyjna nad `.about-body > p`
       trzymala caly rozdzial w jednym poziomie HTML — nie dalo sie
       zwinac sekcji ani dolozyc akapitu bez rozjechania angielskiego. */
    set("#ab-intro",
      "Strażnik is an unofficial air-threat map for Poland. It combines reports of drones and missiles over Ukraine with RCB and RSO alerts, PAŻP airspace zones, ADS-B traffic and media reports. The map works live in a browser, and the Android and iPhone apps send alert notifications, even when the app is closed.");
    set("#ab-fuzja",
      "No single signal proves that a threat exists. The app assigns points to several independent indicators and totals them over a 60-minute window for each province. A signal has full weight for 30 minutes, then fades linearly to zero. The resulting total determines the level, and the full breakdown is always visible.");
    set("#ab-iloczyn",
      "One Shahed 80 km from the border is different from six Shaheds 50 km away, while a short-range FPV drone does not threaten Poland. The score combines object class, count, distance, heading, confidence and position quality.");
    set("#ab-model",
      "The model was checked against documented incidents. A mass border violation or a missile immediately next to the border crosses an alert threshold; routine activity over western Ukraine stays below it. NEPTUN contribution is capped at 8 points.");
    set("#ab-eta",
      "Distance alone is misleading: 130 km may mean about 10 minutes for a cruise missile and about 45 minutes for a drone. When possible, Strażnik estimates time to the Polish border and to your province using reported, measured or class-typical speed.");
    set("#ab-eta-konserw",
      "The estimate is conservative: 2.5 minutes are deducted for measured source delay. With a heading that is known or calculated from movement (not presumed from the target’s name), at least two confirmations, medium/high confidence and a point (not area) position, the model can raise yellow at ≤10 minutes and red at ≤5 minutes.");
    set("#ab-eta-szacunek",
      "This is an estimate, not a promise. It assumes unchanged speed and heading and does not account for air defence. No time is shown when heading is unknown. NEPTUN's ‘confirmed’ may confirm a report rather than coordinate accuracy. A recognised locality-centre point gets only a rounded area distance, with no route or ETA.");
    set("#ab-przeniesienia",
      "An eastern event also raises awareness in neighbouring provinces: a neighbour gets 40% of its points, the next ring 40% of that (16%) and so on. Only a province with at least 2 pts passes points on, and only Ukrainian oblast alerts, media, aviation and zones are passed — not a regional RCB alert and not NEPTUN objects, because every object already scores every province within 250 km by its own distance (since 1.7.99; before, the same drone was counted a second time in the neighbour). Transferred points alone do not send a notification — that takes at least 1 pt from the province’s own signals.");
    set("#ab-ograniczenia",
      "NEPTUN is an OSINT/crowdsourced aggregator, not radar, so confidence and position uncertainty are always shown. A new ID at the same locality-centre point does not prove a new physical object and is not automatically counted twice. ADS-B contains only public transponder emissions and cannot reveal aircraft flying dark.");
    set("#ab-dane",
      "Data: NEPTUN · © adsb.lol (ODbL) · PAŻP · gov.pl/RCB · regional and Baltic media · neighbouring airspace sources · map © OpenFreeMap, © OpenMapTiles, © OpenStreetMap");
    const north = document.getElementById("ab-polnoc");
    const redNote = document.getElementById("ab-czerwony");
    if (redNote) redNote.innerHTML = "<b>4 pts alone are not enough.</b> Red needs a "
      + "confirmation: either an RCB alert saying “find a safe place”, or a real "
      + "strike object close to Poland — less than 15 minutes of flight away or closer "
      + "than 50 km to the border, with a report no older than 25 minutes. It is not opened by a "
      + "position given only as an area with more than 30 km of uncertainty, nor by a “towards "
      + "the target” point — an object with a presumed heading and an area position that the "
      + "source derives from the target and heading rather than from an observation — unless it is "
      + "at most 15 km from the province or county (from 26.12.2026). Nor do "
      + "reconnaissance drones or reports alone. A weak report is not enough either: a drone with an "
      + "unknown heading more than 30 km from the border (without high confidence and 2 reports), a "
      + "missile with an unknown heading more than 30 km away with medium confidence and at most 2 "
      + "reports, a drone (and, with a weak report, also a missile) given at a town centre from the source’s catalogue (e.g. Kovel) more than "
      + "50 km from the province or county, and an object that disappeared from the map more than "
      + "50 km from the border (from 28.12.2026). "
      + "When a region has 4 pts without a confirmation it stays yellow, and Strażnik "
      + "says so on the card. The rule applies from 23.09.2026: before that an RCB alert "
      + "about a monitored situation together with Ukrainian oblast alarms and the media "
      + "could turn a region red with an empty map.";
    if (north) north.innerHTML = "<b>The north (Pomeranian, West Pomeranian, "
      + "Warmian-Masurian, Kuyavian-Pomeranian) is scored differently</b>, because "
      + "NEPTUN covers Ukraine and gives those provinces zero. What remains is PA\u017bP, "
      + "media, "
      + "Baltic media, RCB and neighbouring closures, so a PA\u017bP zone weighs 1 pt "
      + "there instead of 0.5. None of these raises the level on its own: zone 1 + media "
      + "report 1 = 2 pts (yellow); zone 1 + Baltic incident 0.5 = 1.5 pts — neighbouring "
      + "media are not enough on their own.";
    const lic = document.getElementById("about-license");
    if (lic) lic.innerHTML = '© 2026 cukierrro · all rights reserved · '
      + '<a href="https://github.com/cukierrro/Straznik/blob/main/LICENSE" target="_blank" rel="noopener">licence</a> · third-party licences: '
      + '<a href="https://github.com/cukierrro/Straznik/blob/main/NOTICE" target="_blank" rel="noopener">NOTICE</a>'
      + ' · server: <a href="https://mikr.us" target="_blank" rel="noopener">hosted on Mikrus ↗</a>';
    const host = document.querySelector(".brand-host");
    if (host) { host.querySelector("span").textContent = "hosted on Mikrus ↗";
      host.setAttribute("aria-label", "Strażnik is hosted on Mikrus — open the Mikrus website"); }
    set("#about .warn-box", "This is NOT an official warning system. It does not replace sirens, RCB or RSO alerts. In a real emergency, follow official channels. Strażnik provides an additional, potentially earlier signal — nothing more.");
    // stałe teksty z <b>, dlatego innerHTML (setMany ustawia textContent)
    [
      "<b>Drones and missiles over Poland</b> are not visible. The source tracks the sky over Ukraine, and nobody publishes such data over Poland (military radar data is not public). An object that crosses the border disappears from the map — that does not mean it flew away. Sirens, the RCB Alert and RSO are what count then.",
      "<b>Ballistic missiles</b> (e.g. Iskander) fly for a few minutes — Strażnik cannot warn about them in advance. Sirens and the RCB Alert are what count.",
      "<b>The Belarusian direction:</b> NEPTUN describes objects over Ukraine; over Belarus we see nothing. From that side only the RCB Alert and media remain.",
      "<b>Kaliningrad and the Baltic:</b> no source on objects in the air — only Baltic media, neighbouring airspace zones and the RCB Alert.",
      "<b>Low-flying missiles</b> without observer reports may not appear in the data at all.",
      "<b>A MiG-31K take-off</b> and alerts for all of Ukraine are shown as information, not as an alert for Poland."
    ].forEach((html, i) => { const li = document.querySelectorAll("#about-blind li")[i]; if (li) li.innerHTML = html; });
    setMany("#about h3", ["How it works", "How NEPTUN object points are calculated", "Estimated arrival time", "Levels", "Where to find things", "What this app does NOT do"]);
    setMany("#ab-tab-punkty tr td:nth-child(2)", [
      "Object within range of the Polish border — score depends on class, count, distance and independent confirmations",
      "Official alert in a Ukrainian region bordering Poland",
      "Local reports of sirens, explosions or airspace violations; one article alone cannot trigger an alert. An article that only repeats an RCB alert (issued up to 4 hours earlier) and an article about the end of the threat score 0",
      "Official RCB alert from the Regional Warning System or a new gov.pl/RCB notice. Since 17.09.2026 RCB sends three kinds of message and they weigh accordingly: “the situation is being monitored” 1.5 · “a massive attack is under way… react to alarm signals” 3 · “threat of an air attack, find a safe place” 4.5. A later alert does not add to the earlier one — the current one counts. A level 2 or 3 alert adds at most 1.5 to the other signals, but the score does not drop below its weight — it usually describes the same drones we already see. An RCB article on gov.pl about an alert that RSO has already cancelled scores nothing",
      "Military aviation activity over twice the seven-day baseline for the same time of day — informational only",
      "Rare ground-up ADHOC/R/NPZ/D zone; routine and repeating zones do not score. In the north it weighs twice as much, because NEPTUN does not reach there",
      "Air incident reported by Lithuanian, Latvian or Estonian media; an air-raid alert announced there is only a trace (Lithuania 0.3, Latvia 0.18, Estonia 0.12); an all-clear ends its contribution. Only a report from the last 30 minutes about something happening now counts — commentary and after-the-fact reports do not. A headline that still announces an alert (e.g. for a smaller region) is not an all-clear; an article published before the all-clear does not reopen the alert, and a report about alerts in other countries is not an alert in the outlet’s own country. It reaches the whole coast: Podlaskie, Warmian-Masurian and Pomeranian at full weight, West Pomeranian at half",
      "NATO neighbour airspace closure in northern Romania, Estonia or Lithuania — observational signal",
      "Air-raid alert in Moldova, Romania, Slovakia, Czechia, Sweden or Hungary according to local media: we show it on the map and in the signal list, but for now it scores nothing — we are gathering evidence before setting the weights"
    ]);
    setMany("#ab-tab-neptun tr td:first-child", ["Object class", "Count", "Distance", "Heading", "Wave", "Confidence", "Position quality", "Near the border"]);
    setMany("#ab-tab-neptun tr td:nth-child(2)", [
      "ballistic missile 3.0 · MiG-31K 2.6 · cruise missile 2.4 · KAB 1.8 · Shahed 1.4 · drone 1.1 · reconnaissance 0.15 · FPV 0",
      "square root of object count — four objects weigh twice as much as one, not four times as much",
      "weight changes smoothly: 0 km ×1.7 · 15 km ×1.6 · 45 km ×1.3 · 80 km ×1.0 · 110 km ×0.7 · 150 km ×0.4 · 200 km ×0.25 · 250 km ×0.1 · farther 0. An object scores every province within 250 km, each by its distance to that province",
      "within ±50° of the direction to Poland full weight, from 50° to 70° the weight falls to zero; unknown heading ×0.5 and only up to 150 km",
      "three different objects within 15 minutes and closer than 150 km add 0.5 pt together, whether or not their heading is known — several objects at once mean more than each on its own",
      "confidence (high ×1.0, medium ×0.6, low ×0.35), number of independent reports (one ×0.7, two ×0.9, three–four ×1.1, five or more ×1.25) and observation status (confirmed ×1.1, uncertain ×0.85, fresh ×0.7)",
      "source point ×1.0 · source-reported area ×0.6 · recognised locality centre ×0.5; area positions cannot trigger ETA thresholds",
      "minimum points with at least two reports and a point position: a missile or MiG-31K within 60 km of the border — at least 2 pts (1 pt with unknown heading); a drone or Shahed within 30 km of a province — at least 2 pts (yellow) in that province, even without a known heading, unless it is flying away from Poland. This extra does not pass to neighbouring provinces. A single report is not enough"
    ]);
    // „Gdzie co znajdziesz” i poziomy PO IDENTYFIKATORACH (14.10.2026): setMany po kolejności
    // nadpisywał textContent i w EN/UK znikały kolorowe kwadraty poziomów.
    { const el = document.getElementById("ab-lvl-1"); if (el) el.innerHTML = "<b>≥ 2 pts — ELEVATED ATTENTION:</b> yellow region, short attention sound and heads-up notification. A county: from 2.5 pts, and the 52 counties within 40 km of the border with Ukraine, Belarus and Russia — from 2 pts."; }
    { const el = document.getElementById("ab-lvl-2"); if (el) el.innerHTML = "<b>≥ 4 pts and a confirmation — HIGH PRIORITY:</b> red region, modulated air-raid siren, vibration and loud notification."; }
    { const el = document.getElementById("ab-gdzie-1"); if (el) el.innerHTML = "<b>Map</b> — objects, zones and province colours. On the side: <b>my region</b>, <b>zones</b> (airspace closed by the military — information only, no points) and <b>whole PL</b>."; }
    { const el = document.getElementById("ab-gdzie-2"); if (el) el.innerHTML = "<b>Signals</b> — province cards with scores, the signal list, objects near the border, military aviation."; }
    { const el = document.getElementById("ab-gdzie-3"); if (el) el.innerHTML = "<b>GROTA</b> (in the app) — the nearest places of shelter and what to prepare."; }
    { const el = document.getElementById("ab-gdzie-4"); if (el) el.innerHTML = "<b>History</b> — the last 12 hours on a slider."; }
    { const el = document.getElementById("ab-gdzie-5"); if (el) el.innerHTML = "<b>Menu</b> — settings (province, permissions, sound<span class='android-only'>, quiet hours</span>, language), legend, 3D view, foreign aircraft, user guide."; }
    { const el = document.getElementById("ab-gdzie-6"); if (el) el.innerHTML = "<b>LEDs and (i) at the top</b> — data-source status and map sources. Tap an object on the map to see its details."; }
    set("#about-close", "I understand — continue");
    set("#ab-instr-t", "User guide");
    set("#ab-instr-android", "Android and web ↗");
    { // od 22.12.2026 instrukcja iPhone'a jest też po ukraińsku
      const a = document.getElementById("ab-instr-android"), i = document.getElementById("ab-instr-iphone");
      if (a) a.href = "https://cukierrro.github.io/Straznik/" + (lang === "uk" ? "uk.html" : "en.html");
      if (i) i.href = "https://cukierrro.github.io/Straznik/" + (lang === "uk" ? "iphone-uk.html" : "iphone-en.html");
    }
    set("#sources h3", "Data sources");
    set("#sources > p:first-of-type", "Each LED at the top represents one data source. Fusion relies on agreement between several sources, so one unavailable source reduces confirmation rather than disabling warnings.");
    { const w = document.getElementById("watch-h"); if (w) w.lastChild.textContent = "Foreign aircraft over the eastern flank"; }
    setMany("#watch .watch-h", ["In range now", "Log — entered / disappeared from range"]);
    set("#watch > p", "Military aircraft with Russian or Belarusian registration visible in public ADS-B/MLAT data over and around the eastern flank. In history, this panel follows the selected time. This observes transponder emissions; it is not radar tracking and is not an alert. Missing data does not imply empty airspace.");
    set("#cameras > p:first-of-type", "Public city and tourism cameras (worldcam.pl). I do not show their previews here: worldcam.pl's terms do not permit displaying their thumbnails in someone else's app. Tap a tile to open the camera at the source. Besides cameras that were live when the app was built, the list includes a few from the Bieszczady Mountains suggested by users. Most cameras show the ground, not the sky; they only provide additional context.");
    set("#fs-check h2", "Full-screen alert");
    set("#fs-check .about-sub", "check the permission after an update");
    setMany("#fs-check .about-body > p", [
      "Android 14 and later may turn this permission off when an app from outside the Play Store is updated. Without it a red alert will not wake the locked screen — you will only get a regular notification.",
      "We will open system settings: allow full-screen notifications for Strażnik and come back to the app."
    ]);
    set("#fs-check-skip", "Not now");
    set("#fs-check-open", "Check permission");
    set("#onboard-bg .about-sub", "receive warnings even when you are not looking at your phone");
    // Teksty pokazywane tylko w aplikacji na iPhone'a (klasa .ios-only w index.html)
    set("#onboard-bg-ios", "We only ask for notification permission. So that a red alert can reach you at night, keep “Time Sensitive Notifications” on and allow Strażnik in your Sleep focus (Settings → Focus → Sleep → Apps).");
    set("#alarmy-intro-ios", "Alerts for your province arrive as a push notification — also when the app is closed, the screen is locked or the phone is asleep. The Strażnik server sends the signal straight to the phone; notification permission is all that is needed. This needs a working server: in fallback mode (server unreachable) alerts only arrive while the app is open.");
    set("#yv-ios-note", "On iPhone “Silent” mutes yellow even with the app closed: the banner and vibration stay. This setting never affects the red alert. For silence on red as well, turn off Critical Alerts in iPhone Settings → Strażnik → Notifications.");
    set("#rs-ios-note", "On iPhone the red alert siren is controlled by iOS, not by Strażnik — there is nothing to change in this section. The red alert will sound despite mute and Focus mode if Critical Alerts are turned on in iPhone Settings → Strażnik → Notifications. With them turned off, red arrives without sound — also at night. After changing it, open Strażnik once so it updates the alert subscription.");
    set("#krytyczny-ios-note", "Critical alerts are a separate permission from Apple: a red alert will sound even when the phone is muted with the switch or in Focus mode. It applies to the red level only — the yellow attention signal stays quiet. iPhone asks for this permission once; if you decline it, you can turn it on later in the phone’s Settings. You can withdraw it at any time in the same place.");
    set("#alarm-ios-note", "On iPhone a red alert arrives as a notification marked “Urgent”: it appears over the lock screen and plays our siren. It does not take over the screen and does not repeat the sound — iOS does not allow regular apps to do that. With the ringer muted the alert is silent: a banner and a vibration — as long as Settings → Sounds & Haptics → Haptics is not set to “Don’t Play in Silent Mode”. For it to reach you at night, check two settings: Settings → Notifications → Strażnik → “Time Sensitive Notifications” and Settings → Focus → Sleep → Apps → allow Strażnik. Without them iOS holds the alert until you unlock the phone.");
    set("#dzwiek-ios-note", "Yellow (≥2 pts): attention sound and heads-up notification. Red (≥4 pts): modulated air-raid siren and vibration. Played while the app is open; with the app closed the alert arrives as a push notification (with the siren for red).");
    setMany("#onboard-bg .about-body > p:not(.ios-only)", [
      "Strażnik is useful only if it can warn you before you open it. Alerts for your region arrive as push notifications, even when the app is closed and the screen is off.",
      "Notification permission is required. For red alerts, full-screen alert permission is also recommended."
    ]);
    set("#alarmy-push-note", "Alerts for your province arrive as push notifications even when the app is closed or the phone is asleep. Full-screen permission is required for a red alert to wake the screen. This needs the Strażnik server: in emergency mode (server unavailable) alerts arrive only while the app is open.");
    set("#alarmy-fs-note", "A full-screen alert wakes the display and appears above the lock screen. Android 14 or later may revoke this permission after an update, so verify it manually.");
    set("#alarmy-bateria-note", "Battery saving is a separate matter. On stock Android a high-priority push gets through Doze and this permission is not needed. But Samsung, Xiaomi, Huawei, Oppo and similar skins can put an app to sleep so deeply that the alert does not arrive at all until you open Strażnik yourself — allowed notifications do not rule this out, because it is a separate setting. On such a phone lift the restriction with the button below, and in the battery settings take Strażnik out of the sleeping apps.");
    set("#miejsca-note", "Save up to 8 places and choose which provinces you want notifications for. Exact places remain on this device.");
    set("#dzwiek-pl-note", "Yellow (≥2 pts): attention sound and heads-up notification. Red (≥4 pts): modulated siren, vibration and a full-screen alert.");
    set("#dzwiek-red-note", "The red siren continues until you acknowledge the alert.");
    set("#app-upd-note", "The APK version checks for a newer release at every launch and when it returns to the foreground. On a phone with Google Play, once the release is in the store, it takes you to Google Play — both versions carry the same signature. A dismissed non-critical update can be checked again here.");
    set("#adv-summary", "Advanced: shared backend");
    set("#adv-note", "By default the app uses the Strażnik server (straznik.eu) — the data and the fusion are computed once, on the server. When the server is unavailable the app switches to its built-in mode and computes on the device. Enter your own HTTPS address only if you want to use your own backend. Plain HTTP and certificates added manually to the phone are not supported in the production build.");
    set("#jak-alarmy", "How it works");
    set("#jak-zgody", "Permissions and alert behaviour in detail");
    set("#jak-dziennik", "Alert log on this phone");
    set("#jak-dzwiek", "What plays when");
    set("#jak-yv", "What this setting covers");
    set("#jak-natywny", "Before you change it: what it changes");
    set("#jak-test", "How the test works");
    set("#jak-trasy", "How to read the direction");
    set("#jak-aktualizacje", "Where updates come from");
    set("#alerts-on-label", "Alerts on this phone");
    set("#alerts-on-note", "Turn off if you only want to view the map");
    set("#btn-dnd-access", "Alert despite Do Not Disturb");
    set("#rm-head", "Red alert");
    set("#rm-syrena", "Siren");
    set("#tr-label", "Flash the torch on a red alert");
    set("#tr-sub", "When the phone lies face down or you cannot hear the siren");
    set("#jak-torch", "When the torch flashes");
    set("#tr-note", "The torch flashes once a second with the red alert: on the screen over the lock and in the open app, until you acknowledge it or for 15 minutes. When the phone is in use and the alert arrives as a notification, it flashes for 8 seconds. It also works with “Vibration only” and during quiet hours, but not with “Regular notification”. Strażnik does not ask for camera access and takes no photos.");
    set("#qh-label", "Quiet hours");
    set("#qh-sub", "E.g. at night: yellow without sound, red vibration only");
    set("#qh-od-l", "From");
    set("#qh-do-l", "to");
    set("#qh-red-head", "Red during quiet hours");
    set("#qh-red-wibracja", "Vibration only");
    set("#qh-red-syrena", "Unchanged");
    set("#qh-note", "During these hours yellow arrives without sound — a banner and vibration. Red depends on your choice: vibration only (the full screen and strong vibration stay) or unchanged — as set above for the red alert. Quiet hours never make an alert louder. Outside these hours everything works as above. With the phone in another room you may not feel the vibration. The hours follow the phone's clock.");
    set("#rm-wibracja", "Vibration only");
    set("#rm-zwykle", "Regular notification");
    set("#btn-vib-u", "▶ Feel: yellow (U)");
    set("#btn-vib-a", "▶ Feel: red (A)");
    set("#vib-note", "The vibration patterns are not a choice: yellow always vibrates “U”, red always “A”. The buttons only play them so you can recognise them.");
    { const el = document.getElementById("rs-note"); if (el) el.innerHTML = "<b>Vibration only:</b> the siren goes quiet, the rest of the alert stays — full screen, flashing and strong vibration, including in Do Not Disturb. <b>Regular notification:</b> red arrives like yellow — a banner, a short sound and vibration, no full screen; it respects silent mode and Do Not Disturb. <b>Think it over before nightfall:</b> with the screen off and the phone in another room you may not notice an alert like that. A paired watch or band gets a copy of the notification if you allow Strażnik notifications in its app — and then vibrates in its own way. Red only — the yellow attention signal has its own setting above."; }
    const dndNote = document.getElementById("dnd-note");
    if (dndNote) dndNote.innerHTML = DND_NOTE_EN;
    set("#set-h-alarmy", "Alerts while the app is closed");
    set("#set-h-miejsca", "My places");
    set("#set-h-dzwiek", "Alert sounds");
    set("#set-h-jezyk", "Language");
    set("#set-h-wersja", "App version");
    set("#set-h-wersja-www", "Version");
    set("#ts-head", "Text size");
    set("#ts-0", "Smaller");
    set("#ts-1", "Normal");
    set("#ts-auto", "The window is small, so the text is smaller. Choosing a size turns this off.");
    set("#ts-2", "Larger");
    set("#ts-3", "Largest");
    set("#jak-ts", "What this setting covers");
    // Kopia ustawień w pliku (1.8.27)
    set("#kopia-h", "Settings backup");
    set("#kopia-opis", "For a new phone: save your places and settings to a file, then load that file on the new phone. Nothing is sent to the server.");
    set("#kopia-zapisz", "Save settings to a file");
    set("#kopia-wczytaj", "Load settings from a file");
    set("#jak-kopia", "What the file contains");
    set("#kopia-note-1", "In the file: My places (names, provinces, counties and saved locations), language, text size and map settings");
    set("#kopia-note-2", ", alert settings (red alert mode, siren and attention sound volume, quiet hours, flashlight)");
    set("#kopia-note-3", ", places and notes from GROTA and — if ticked — recorded GPS routes");
    set("#kopia-note-4", ". Notification permissions have to be granted again on the new device.");
    set("#kopia-note-5", " The “Alerts on this phone” switch is not in the file — after loading, alerts are on.");
    {
      const tsNote = document.getElementById("ts-note");
      if (tsNote) tsNote.innerHTML = "Changes the size of <b>every piece of text</b> at once — in the panel, on the cards, in the legend and on the alert screen. Spacing and buttons keep their size so the layout does not fall apart. It applies at once, with no saving and no restart. On Android it <b>multiplies</b> with the system font size, so with a large system font “Normal” is usually enough. Labels on the map itself come from the map server and this setting does not change them.";
    }
    set("#yv-head", "Attention sound volume (yellow)");
    set("#yv-normal", "Normal");
    set("#yv-quiet", "Quieter");
    set("#yv-silent", "No sound");
    const yvNote = document.getElementById("yv-note");
    if (yvNote) yvNote.innerHTML = "Applies to the <b>yellow</b> attention sound only. It does not silence the red alert, which has its own setting. “No sound” keeps the banner and the vibration.";
    set("#ns-head", "Alert volume");
    set("#ns-label", "Red alert always at full volume");
    set("#sl-head", "Strażnik siren volume");
    set("#sl-note", SL_NOTE_EN);
    const nsNote = document.getElementById("ns-note");
    if (nsNote) nsNote.innerHTML = "The siren uses the Android <b>“Alarms”</b> volume (not “Ring” or “Media”) — the same one as your alarm clock. Strażnik <b>does not change it</b>: lower the siren with “Strażnik siren volume”, and your alarm clock stays as you set it. Two exceptions: when “Alarms” is at zero, a red alert raises it to about ¼ for the alert, and the “always at full volume” option (<b>off</b> by default) sets the maximum, also at night. Either way the previous volume returns when you silence the alert. The yellow attention sound uses your normal notification volume and has its own setting above.";
    set("#btn-sound-settings", "Android sound settings");
    set("#btn-native-test", "▶ Test: red native (in 5 s)");
    set("#btn-native-test-yellow", "▶ Test: yellow native (in 5 s)");
    set("#ns-test-note", "The test uses the real notification path: lock the screen within 5 seconds to check the alert above the lock screen. Silence it with the button on the alert screen or “Silence alert” in the notification. From 1.8.19 the alert text comes in the app language; the reasons (signal titles) stay in Polish.");
    trailSection(true);
    set("#places-dialog h2", "My places");
    const placesClose=document.getElementById("places-close"); if(placesClose)placesClose.setAttribute("aria-label","Close");
    set("#places-intro", "A saved place does not indicate your presence. Data remains on this device.");
    set("#place-add", "＋ Add place");
    const plabels=document.querySelectorAll("#places-dialog form > label:not(.place-alerts)");
    ["Place name","Place scope","Province"].forEach((v,i)=>{if(plabels[i]?.firstChild)plabels[i].firstChild.nodeValue=v;});
    const precision=document.getElementById("place-precision")?.options;
    if(precision){precision[0].textContent="Province";precision[1].textContent="Province + one-time location";}
    const placeName=document.getElementById("place-name"); if(placeName)placeName.placeholder="e.g. Home";
    set("#place-gps", "◎ Read location once"); set("#place-gps-remove", "Remove saved position");
    const alerts=document.querySelector(".place-alerts"); if(alerts?.firstChild)alerts.firstChild.nodeValue="Watch alerts for this province ";
    set("#places-alert-model", "How it works: when the app is closed, in the background or the screen is locked, you receive a province-level alert. After it arrives, open Strażnik and keep it in the foreground — for a saved exact location the app locally shows distance and, when heading and speed allow it, an estimated arrival time.");
    set("#places-privacy", "Several places in the same province or county create one notification subscription. The notification provider only learns provinces or county numbers; place names and coordinates are not sent to the VPS or notifications. A county chosen by hand stays on this device.");
    set("#place-delete", "Delete place"); set("#place-cancel", "Cancel changes");
    const submit=document.querySelector('#places-form button[type="submit"]'); if(submit)submit.textContent="Save on device";
    document.querySelectorAll("dialog menu button, #src-close, #watch-close, #cam-close").forEach(el => {
      if (el.textContent.trim() === "Zamknij") el.textContent = "Close";
    });
    if (lang === "uk") ukrainize(root);
  }

  /* Ukrainski powstaje z gotowego angielskiego ekranu: podmieniamy teksty wezlow
     i opisy przyciskow. Brak tlumaczenia zostawia tekst angielski — widac wtedy
     luke, zamiast pustego miejsca. Klucze sa znormalizowane (bez zlamanych linii). */
  const norm = (t) => t.trim().replace(/\s+/g, " ");

  const ATTR_UK = {
    "#btn-download": ["title", "Завантажити Strażnik для Android з Google Play"],
    "#btn-ios": ["title", "Завантажити Strażnik для iPhone в App Store"],
    "#btn-kawa": ["title", "Пригостити автора кавою — добровільна підтримка проєкту"],
    "#btn-apk": ["title", "Файл APK з GitHub для телефонів без сервісів Google (напр. Huawei). На телефоні з Google Play краще встановити з магазину."],
    "#btn-instructions": ["title", "Відкрити повну інструкцію Strażnika"],
    "#btn-about": ["title", "Про Strażnika — що це і як працює"],
    "#btn-legend": ["title", "Легенда символів"],
    "#btn-settings": ["title", "Моє місцеперебування й налаштування"],
    "#btn-panel": ["title", "Панель сигналів"],
    "#btn-history": ["title", "Історія за 12 годин"],
    "#btn-home": ["title", "Повернутися до мого регіону"],
    "#btn-fit": ["title", "Показати всю Польщу й Україну"],
    "#status-leds": ["title", "Стан джерел даних — торкніться, щоб побачити деталі"],
    ".brand": ["aria-label", "Про Strażnika"],
    "#tb-live": ["title", "Повернутися до перегляду наживо"],
    "#btn-3d": ["title", "Перемкнути вигляд 2D/3D"],
    "#btn-watch": ["title", "Чужі літаки (РФ/РБ) над східним флангом"],
    "#btn-push": ["title", "Сповіщення"],
    "#btn-grota": ["aria-label", "GROTA — місця укриття"],
    "#more-sheet .dlg-x": ["aria-label", "Закрити меню"],
    "#settings .dlg-x": ["aria-label", "Закрити налаштування"],
    "#attr-i": ["title", "Джерела мапи"],
    "#disclaimer-x": ["aria-label", "Сховати попередження (повернеться під час тривоги)"],
    "#skrot-www-x": ["aria-label", "Сховати цю смугу"],
    "#tb-slider": ["aria-label", "Прогорнути історію за 12 годин"],
  };

  function ukrainize(root) {
    document.documentElement.lang = "uk";
    document.title = "Strażnik — мапа повітряних загроз і тривоги для Польщі";
    const walker = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const uk = EN2UK[norm(node.nodeValue)];
      if (uk) node.nodeValue = node.nodeValue.replace(node.nodeValue.trim(), uk);
    }
    for (const [sel, [attr, value]] of Object.entries(ATTR_UK)) {
      const el = document.querySelector(sel);
      if (!el) continue;
      el.setAttribute(attr, value);
      if (attr === "title" && el.hasAttribute("aria-label")) el.setAttribute("aria-label", value);
    }
    const api = document.getElementById("set-api");
    if (api) api.placeholder = "порожнє = сервер Strażnika (рекомендовано)";
    // Oba akapity maja <b>, wiec slownik EN2UK ich nie zlapie: klucz jest calym zdaniem,
    // a pogrubienie rozbija je na osobne wezly tekstowe. Podmieniamy wprost.
    const rsNote = document.getElementById("rs-note");
    if (rsNote) rsNote.innerHTML = "<b>Лише вібрація:</b> сирена змовкає, решта тривоги лишається — повний екран, миготіння і сильна вібрація, зокрема в режимі «Не турбувати». <b>Звичайне сповіщення:</b> червона тривога прийде як жовта — банер, короткий звук і вібрація, без повного екрана; враховує беззвучний режим і «Не турбувати». <b>Обміркуйте це перед ніччю:</b> з вимкненим екраном і телефоном в іншій кімнаті ви можете такої тривоги не помітити. Спарений годинник або браслет отримує копію сповіщення, якщо в його застосунку дозволено сповіщення від Strażnika, — і вібрує тоді по-своєму. Стосується лише червоного — жовтий сигнал уваги має власне налаштування вище.";
    /* „Normal" jest w słowniku raz, jako „Звичайна" — rodzaj żeński, bo klucz
       powstał przy głośności („гучність"). Przy wielkości tekstu rzeczownikiem
       jest „розмір", rodzaj męski, więc ten jeden przycisk nadpisujemy po
       identyfikatorze. Słownik EN2UK ma klucz będący całym zdaniem i nie
       rozróżnia kontekstu. TO MUSI STAĆ W `ukrainize`, nie w `translateStatic`:
       za pierwszym razem wylądowało w ścieżce angielskiej i po angielsku
       wyświetlało się „Звичайний". */
    const ts1 = document.getElementById("ts-1");
    if (ts1) ts1.textContent = "Звичайний";
    const tsNote = document.getElementById("ts-note");
    if (tsNote) tsNote.innerHTML = "Змінює розмір <b>усіх написів</b> одразу — на панелі, на картках, у легенді та на екрані тривоги. Відступи й кнопки залишаються того самого розміру, щоб розмітка не розповзлася. Діє відразу, без збереження і без перезапуску. На Android він <b>множиться</b> із системним розміром шрифту, тож за великого системного шрифту зазвичай вистачає «Звичайний». Написи на самій мапі надходять із сервера мап і це налаштування їх не змінює.";
    const yvNote = document.getElementById("yv-note");
    if (yvNote) yvNote.innerHTML = "Стосується лише <b>жовтого</b> сигналу уваги. Червону тривогу це не вимикає — вона має власне налаштування. «Без звуку» залишає банер і вібрацію.";
    const placeName = document.getElementById("place-name");
    if (placeName) placeName.placeholder = "напр. Дім";
    const live = document.getElementById("tb-live");
    if (live) live.textContent = "НАЖИВО";
    const mode = document.querySelector(".tb-mode .tb-two");
    if (mode) mode.innerHTML = "ПЕРЕГЛЯД<br>ІСТОРІЇ";
    const brandInfo = document.querySelector(".brand-info");
    if (brandInfo) brandInfo.innerHTML = "<b>Strażnik</b> — неофіційна система раннього попередження. "
      + "Вона поєднує NEPTUN, ADS-B, PAŻP, RCB, ЗМІ та тривоги в областях України в одну оцінку "
      + "повітряної загрози для воєводств Польщі. Це <b>додаткове</b> джерело, яке не замінює сирен, "
      + "Alert RCB чи повідомлень RSO. "
      + '<a href="https://github.com/cukierrro/Straznik" target="_blank" rel="noopener">Вихідний код на GitHub ↗</a>'
      + '<div class="brand-info-host"><img src="assets/mikrus-logo.svg" alt="Mikrus" width="74" height="12">'
      + "<p>Сервер Strażnika надає <b>Mikrus</b> — польський VPS-хостинг для ентузіастів. "
      + "Дякуємо за підтримку проєкту!</p>"
      + '<a href="https://mikr.us" target="_blank" rel="noopener">Сайт Mikrus ↗</a></div>';
    const attr = document.getElementById("attr-text");
    if (attr) attr.innerHTML = 'Дані: <a href="https://neptun.in.ua" target="_blank" rel="noopener">NEPTUN</a> — агрегатор OSINT, не радар.<br>'
      + 'Авіація: ADS-B © <a href="https://adsb.lol" target="_blank" rel="noopener">adsb.lol</a>, ліцензія <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener">ODbL</a>; резервно <a href="https://flyitalyadsb.com" target="_blank" rel="noopener">FlyItalyADSB</a>, ліцензія <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>.<br>'
      + 'Мапа: <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a>'
      + ' © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a>,'
      + ' дані © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
    const northUk = document.getElementById("ab-polnoc");
    const redUk = document.getElementById("ab-czerwony");
    if (northUk) northUk.innerHTML = "<b>Північ (Поморське, Західнопоморське, Вармінсько-Мазурське, "
      + "Куявсько-Поморське) оцінюється інакше</b>, бо NEPTUN охоплює Україну і дає цим воєводствам нуль. "
      + "Залишаються PAŻP, ЗМІ, "
      + "балтійські ЗМІ, RCB і закриття простору в сусідів, тому зона PAŻP важить там 1 бал замість 0,5. "
      + "Жоден із цих сигналів сам рівня не піднімає: зона 1 + повідомлення ЗМІ 1 = 2 бали (жовтий); "
      + "зона 1 + балтійський інцидент 0,5 = 1,5 бала — самих лише сусідських ЗМІ не досить.";
    if (redUk) redUk.innerHTML = "<b>Самих 4 балів не досить.</b> Червоний потребує підтвердження: "
      + "або тривоги RCB зі словами «знайдіть безпечне місце», або реального ударного об’єкта курсом "
      + "на Польщу — менш ніж 15 хвилин лету чи ближче ніж 50 км до кордону, з повідомленням, не "
      + "старшим за 25 хвилин. Його не відкривають позиція, подана лише як район із похибкою понад "
      + "30 км, і точка «на ціль» — об’єкт із припущеним курсом і районною позицією, яку джерело "
      + "визначає з цілі й курсу, а не зі спостереження, — хіба що вона щонайбільше за 15 км від "
      + "воєводства чи повіту (від 26.12.2026). Так само розвідувальні дрони й самі лише "
      + "повідомлення. Слабкого повідомлення теж не досить: дрон із невідомим курсом далі ніж 30 км "
      + "від кордону (без високої достовірності й 2 повідомлень), ракета з невідомим курсом далі ніж "
      + "30 км із середньою достовірністю й щонайбільше 2 повідомленнями, дрон (а при слабкому повідомленні й ракета), поданий у центрі "
      + "населеного пункту з каталогу джерела (напр. Ковель), далі ніж 50 км від воєводства чи повіту, "
      + "та об’єкт, що зник із мапи далі ніж 50 км від кордону (від 28.12.2026). Коли регіон має 4 бали без підтвердження, він "
      + "лишається жовтим, і Strażnik пише про це на картці. Правило діє від 23.09.2026: раніше тривога "
      + "RCB про моніторинг ситуації разом із тривогами в областях України та ЗМІ могла зробити регіон "
      + "червоним із порожньою мапою.";
    [
      "<b>Дрони й ракети над Польщею</b> не видно. Джерело стежить за небом над Україною, а над Польщею такі дані ніхто не публікує (дані військових радарів не є відкритими). Об’єкт, що перетнув кордон, зникає з мапи — це не означає, що він відлетів. Тоді вирішальні сирени, Alert RCB і RSO.",
      "<b>Балістичні ракети</b> (напр. «Іскандер») летять кілька хвилин — Strażnik не попередить про них заздалегідь. Вирішальні сирени й Alert RCB.",
      "<b>Білоруський напрямок:</b> NEPTUN описує об’єкти над Україною; над Білоруссю ми не бачимо нічого. З того боку залишаються лише Alert RCB і ЗМІ.",
      "<b>Калінінград і Балтика:</b> немає джерела про об’єкти в повітрі — лише балтійські ЗМІ, зони повітряного простору сусідів і Alert RCB.",
      "<b>Низько летючі ракети</b> без повідомлень спостерігачів можуть узагалі не з’явитися в даних.",
      "<b>Зліт МіГ-31К</b> і тривоги для всієї України показуємо як інформацію, а не як тривогу для Польщі."
    ].forEach((html, i) => { const li = document.querySelectorAll("#about-blind li")[i]; if (li) li.innerHTML = html; });
    { const el = document.getElementById("ab-lvl-1"); if (el) el.innerHTML = "<b>≥ 2 бали — ПІДВИЩЕНА УВАГА:</b> регіон жовтим, короткий звуковий сигнал і спливне сповіщення. Повіт: від 2,5 бала, а 52 повіти в межах 40 км від кордону з Україною, Білоруссю та Росією — від 2 балів."; }
    { const el = document.getElementById("ab-lvl-2"); if (el) el.innerHTML = "<b>≥ 4 бали й підтвердження — ВИСОКИЙ ПРІОРИТЕТ:</b> регіон червоним, модульована сирена повітряної тривоги, вібрація і гучне сповіщення."; }
    { const el = document.getElementById("ab-gdzie-1"); if (el) el.innerHTML = "<b>Мапа</b> — об’єкти, зони й кольори воєводств. Збоку: <b>мій регіон</b>, <b>зони</b> (закриття неба військовими — лише інформація, без балів) і <b>вся Польща</b>."; }
    { const el = document.getElementById("ab-gdzie-2"); if (el) el.innerHTML = "<b>Сигнали</b> — картки воєводств із балами, список сигналів, об’єкти біля кордону, військова авіація."; }
    { const el = document.getElementById("ab-gdzie-3"); if (el) el.innerHTML = "<b>GROTA</b> (у застосунку) — найближчі місця укриття і що підготувати."; }
    { const el = document.getElementById("ab-gdzie-4"); if (el) el.innerHTML = "<b>Історія</b> — останні 12 годин на повзунку."; }
    { const el = document.getElementById("ab-gdzie-5"); if (el) el.innerHTML = "<b>Меню</b> — налаштування (воєводство, дозволи, звук<span class='android-only'>, години тиші</span>, мова), легенда, вигляд 3D, чужі літаки, інструкція."; }
    { const el = document.getElementById("ab-gdzie-6"); if (el) el.innerHTML = "<b>Діоди й (i) угорі</b> — стан джерел даних і джерела мапи. Торкніться об’єкта на мапі, щоб побачити подробиці."; }
    const licUk = document.getElementById("about-license");
    if (licUk) licUk.innerHTML = '© 2026 cukierrro · усі права застережено · '
      + '<a href="https://github.com/cukierrro/Straznik/blob/main/LICENSE" target="_blank" rel="noopener">ліцензія</a> · ліцензії третіх сторін: '
      + '<a href="https://github.com/cukierrro/Straznik/blob/main/NOTICE" target="_blank" rel="noopener">NOTICE</a>'
      + ' · сервер: <a href="https://mikr.us" target="_blank" rel="noopener">хостинг Mikrus ↗</a>';
    const hostUk = document.querySelector(".brand-host");
    if (hostUk) { hostUk.querySelector("span").textContent = "хостинг: Mikrus ↗";
      hostUk.setAttribute("aria-label", "Strażnik працює на Mikrus — відкрити сайт Mikrus"); }
    const dndNoteUk = document.getElementById("dnd-note");
    if (dndNoteUk) dndNoteUk.innerHTML = "Режим <b>«Не турбувати»</b> типово пропускає будильники, "
      + "тож червона тривога проходить крізь нього без жодних дозволів, а жовтий сигнал стишується — "
      + "уночі це зазвичай саме те, що потрібно. Але якщо ви вимкнете у винятках «Не турбувати» пункт "
      + "<b>«Будильники»</b>, червона тривога перестане з’являтися. Кнопка 🌙 це виправляє: після "
      + "надання <b>доступу до режиму «Не турбувати»</b> тривога покажеться на весь екран і засвітить "
      + "екран навіть тоді. <b>Звук це не поверне</b> — система тримає гучність будильників вимкненою — "
      + "а режим <b>«Повна тиша»</b> блокує тривогу незалежно від цього дозволу. Дозвіл добровільний, "
      + "його можна будь-коли скасувати.";
    const nsNoteUk = document.getElementById("ns-note");
    if (nsNoteUk) nsNoteUk.innerHTML = "Сирена використовує гучність Android <b>«Будильники»</b> (а не «Дзвінок» "
      + "чи «Медіа») — ту саму, що й будильник. Strażnik <b>її не змінює</b>: сирену можна зробити тихішою "
      + "повзунком «Гучність сирени Strażnik», а будильник залишиться таким, як ви його налаштували. Два винятки: "
      + "коли «Будильники» на нулі, червона тривога на час тривоги піднімає гучність приблизно до ¼, а параметр "
      + "«завжди на повній гучності» (типово <b>вимкнено</b>) встановлює максимум, також уночі. У кожному разі "
      + "попередня гучність повертається, коли ви вимкнете тривогу. Жовтий сигнал уваги звучить зі звичайною "
      + "гучністю сповіщень і має власне налаштування вище.";
    const trailNoteUk = document.getElementById("trail-note");
    if (trailNoteUk) trailNoteUk.innerHTML = "Лінія курсу охоплює 30 хвилин лету дрона чи ракети (15 хвилин для "
      + "літаків), з точками кожні 5 хвилин. Для об’єктів NEPTUN вона малюється <b>лише для курсу, виміряного "
      + "з руху</b> — не для курсу, припущеного з назви цілі, і не для районної позиції. Вона припускає "
      + "незмінний курс; це не прогноз.";
    const okregiNoteUk = document.getElementById("okregi-note");
    if (okregiNoteUk) okregiNoteUk.innerHTML = "Коло показує, <b>де об’єкт може бути</b>. Типово воно малюється для "
      + "об’єкта, якого ви торкнулися, і для об’єктів із підтвердженою позицією ближче ніж 50 км від кордону "
      + "Польщі — там воно показує, чи може об’єкт уже бути над Польщею. Радіус кожного об’єкта є також у його картці.";
    const okregiL = document.getElementById("okregi-label");
    if (okregiL?.firstChild) okregiL.firstChild.nodeValue = "Кола невизначеності (NEPTUN) ";
    // Tryb dla daltonistów (1.8.24)
    const daltHeadUk = document.getElementById("dalt-head");
    if (daltHeadUk) daltHeadUk.textContent = "Режим для дальтоніків";
    const daltLUk = document.getElementById("dalt-label");
    if (daltLUk?.firstChild) daltLUk.firstChild.nodeValue = "Кольори, які легше розрізнити ";
    for (const o of document.getElementById("set-daltonizm")?.options || []) o.textContent = { 1: "Увімкнено", 0: "Вимкнено" }[o.value];
    const daltNUk = document.getElementById("dalt-note");
    if (daltNUk) daltNUk.innerHTML = "Рівні тривоги, значки й стрілки об’єктів, тривоги в Україні, індикатори джерел і банери "
      + "в кольорах, підібраних для порушень кольорового зору. Червоний темніший, жовтий світліший, тож вони різняться й яскравістю. "
      + "Працює в обох виглядах, тривоги й бали без змін. <span class=\"web-only\">Зміна перезавантажує сторінку.</span><span class=\"app-only\">Зміна перезавантажує застосунок.</span>";
    // Lekki tryb (28.11.2026)
    const lekkiHeadUk = document.getElementById("lekki-head");
    if (lekkiHeadUk) lekkiHeadUk.textContent = "Легкий режим";
    const lekkiLUk = document.getElementById("lekki-label");
    if (lekkiLUk?.firstChild) lekkiLUk.firstChild.nodeValue = "Для слабших телефонів, комп’ютерів і телевізорів ";
    for (const o of document.getElementById("set-lekki")?.options || []) o.textContent = { auto: "Автоматично", 1: "Увімкнено", 0: "Вимкнено" }[o.value];
    const lekkiNUk = document.getElementById("lekki-note");
    if (lekkiNUk) lekkiNUk.innerHTML = "Пласка мапа, кольори воєводств, значки перескакують від повідомлення до "
      + "повідомлення замість плавного руху, без пульсування. Мапа менш чітка, але малюється швидше. "
      + "Тривоги працюють без змін. <span class=\"web-only\">«Автоматично» вмикає його лише в браузерах телевізорів. Зміна перезавантажує сторінку.</span><span class=\"app-only\">Зміна перезавантажує застосунок.</span>";
    // Podział mapy (1.8.10)
    const podzialHeadUk = document.getElementById("podzial-head");
    if (podzialHeadUk) podzialHeadUk.textContent = "Поділ мапи";
    const podzialLUk = document.getElementById("podzial-label");
    if (podzialLUk?.firstChild) podzialLUk.firstChild.nodeValue = "Колір і висота блоків ";
    const podzialOUk = document.getElementById("set-podzial")?.options;
    if (podzialOUk) ["Повіти", "Воєводства"].forEach((v, i) => { if (podzialOUk[i]) podzialOUk[i].textContent = v; });
    const podzialNUk = document.getElementById("podzial-note");
    if (podzialNUk) podzialNUk.innerHTML = "Тривоги приходять для <b>повіту</b> збереженого місця, тому типово мапа "
      + "показує рівень повітів. «Воєводства» — це вигляд балів воєводств, як до версії 1.8.09. Бали воєводств "
      + "завжди є в панелі «Сигнали» і в картці повіту. Якщо мапа підвисає, допоможе "
      + "«Легкий режим» вище.";
    const trailN = document.getElementById("trail-neptun-label");
    if (trailN?.firstChild) trailN.firstChild.nodeValue = "Дрони й ракети (NEPTUN) ";
    const trailA = document.getElementById("trail-adsb-label");
    if (trailA?.firstChild) trailA.firstChild.nodeValue = "Літаки й гелікоптери (ADS-B) ";
    const alertsLabel = document.querySelector(".place-alerts");
    if (alertsLabel?.firstChild) alertsLabel.firstChild.nodeValue = "Стежити за тривогами для цього воєводства ";
    document.querySelectorAll("#places-dialog form > label:not(.place-alerts)").forEach((el, i) => {
      const txt = ["Назва місця", "Точність місця", "Воєводство"][i];
      if (txt && el.firstChild) el.firstChild.nodeValue = txt;
    });
    const voivLabel = document.getElementById("set-voiv")?.closest("label");
    if (voivLabel?.firstChild) voivLabel.firstChild.nodeValue = "Воєводство\n      ";
    const langLabel = document.getElementById("set-lang")?.closest("label");
    if (langLabel?.firstChild) langLabel.firstChild.nodeValue = "Мова інтерфейсу\n      ";
  }

  window.I18N = { get lang(){ return lang; }, get isEn(){ return lang === "en"; }, get isUk(){ return lang === "uk"; }, t, tr, voiv, type, confidence, set, previewSettings, translateStatic };
  document.addEventListener("DOMContentLoaded", () => translateStatic(document.body), { once:true });
})();
