/* Strażnik — frontend: MapLibre GL 3D + panel fuzji sygnałów.
   Dane zagrożeń: NEPTUN (neptun.in.ua) — agregator OSINT; zawsze pokazujemy
   confidenceLevel i uncertaintyKm, nigdy nie sugerujemy większej precyzji. */
"use strict";

/* ── konfiguracja / API base ─────────────────────────────────────────────── */
const IS_APP = location.protocol === "capacitor:" || location.protocol === "file:" ||
               (window.Capacitor !== undefined);
// Przycisk instalacyjny jest przeznaczony dla strony WWW. W zainstalowanej
// aplikacji aktualizacje obsługuje osobny mechanizm w Ustawieniach.
if (IS_APP) document.querySelectorAll(".web-only").forEach(el => { el.hidden = true; });
/* iPhone: brak APK i aktualizacji spoza App Store, brak sterowania głośnością,
   brak linków do wsparcia autora (App Store 3.1.1a). Klasę ios-app ustawia
   index.html jeszcze przed pierwszym renderem. */
const IS_IOS = IS_APP && window.Capacitor?.getPlatform?.() === "ios";
/* Wydanie z Google Play nie może aktualizować się samo ani prowadzić do zbiórki
   poza sklepem. Kanał ustawia wariant.js — patrz komentarz w tym pliku. */
const SKLEP = window.STRAZNIK_KANAL === "play";
const DEFAULT_BACKEND = "https://straznik.eu";   // serwer fuzji Strażnika (VPS przez Cloudflare)
/* Starszy WebView (Android bez aktualizacji, 15.09.2026 audyt): AbortSignal.timeout
   jest od Chrome 103 — bez niego nie ładowały się strefy PAŻP ani dziennik ADS-B. */
function timeoutSignal(ms) {
  if (typeof AbortSignal !== "undefined" && AbortSignal.timeout) return AbortSignal.timeout(ms);
  const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal;
}
function validBackendUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password && !u.search && !u.hash;
  } catch { return false; }
}
function apiBase() {
  if (location.search.includes("standalone=1")) return null;  // test trybu wbudowanego
  const saved = localStorage.getItem("straznik_api");
  if (saved) return validBackendUrl(saved) ? saved.replace(/\/+$/, "") : null;
  if (!IS_APP && /^https?:$/.test(location.protocol)) return location.origin;
  // Apka domyślnie korzysta z serwera: fuzja liczona RAZ na backendzie, a nie na
  // każdym telefonie osobno (skalowanie + oszczędność limitów darmowych API).
  // Gdy serwer jest niedostępny, connect() schodzi na wbudowany silnik (fallback).
  if (IS_APP) return DEFAULT_BACKEND;
  return null;
}

const TYPE_META = {
  uav:      { label: "Dron / BpSP",        color: "#ffb020" },
  shahed:   { label: "Shahed",             color: "#ff8c1a" },
  fpv:      { label: "FPV (lokalny)",      color: "#8a93a6" },
  missile:  { label: "Rakieta maner.",     color: "#ff4d5e" },
  cruise:   { label: "Rakieta maner.",     color: "#ff4d5e" },
  ballistic:{ label: "Balistyczna",        color: "#ff2db0" },
  kab:      { label: "KAB",                color: "#ffd23b" },
  mig31k:   { label: "MiG-31K (nosiciel)", color: "#c06bff" },
  // biało-szary: po nowej sylwetce BpSP żółty rozpoznawczy za bardzo go przypominał
  recon:    { label: "Dron rozpoznawczy",  color: "#c9d1dc" },
  unknown:  { label: "Obiekt powietrzny",  color: "#8a93a6" },
};/* Tryb dla daltonistów (1.8.24, wyglad.js): kolory z palety dobranej symulacją; poza trybem — dotychczasowe. */
const DALT = window.KOLORY_DALT || null;
const kd = (klucz, zwykly) => (DALT && DALT[klucz]) || zwykly;
if (DALT) for (const [t, k] of Object.entries(DALT.typy)) if (TYPE_META[t]) TYPE_META[t].color = k;
/* Legenda w trybie dla daltonistów: te same kolory co na mapie. Pierwszą sekcję w nowym wyglądzie
   przemalowuje jeszcze nowa-mapa.js (barwy pełnych brył, BRYLA_KOLOR). */
if (DALT) document.querySelectorAll('details[data-legenda="regiony"]').forEach((d, i) => {
  d.querySelectorAll('.sq[style*="--c"]').forEach((sq) => {
    const c = sq.style.getPropertyValue("--c").trim().toLowerCase(), przer = sq.style.borderStyle === "dashed";
    const nowy = przer ? DALT.alarm
      : c === "#ffb020" ? (i === 1 ? DALT.rejonZolty : DALT.zolty)
      : c === "#ff4d5e" ? (i === 1 ? DALT.rejonCzerwony : DALT.czerwony) : null;
    if (nowy) sq.style.setProperty("--c", nowy);
  });
});

/* Ilustracje AI klas obiektów — nie zdjęcia ani wzorzec identyfikacji.
   WebP 900x600 zamiast PNG 1536x1024 (27.09.2026): karta rysuje je na 285 px,
   więc 900 px starcza na ekrany 3x, a plik waży ~12 KB zamiast ~1,6 MB.
   Obrazy były największą pozycją transferu — 127 GB w dobie szczytu. */
const THREAT_PHOTOS = {
  kab: { file: "kab-ai.webp" },
  uav: { file: "uav-ai.webp" },
  shahed: { file: "shahed-ai.webp" },
  fpv: { file: "fpv-ai.webp" },
  recon: { file: "recon-ai.webp" },
  missile: { file: "missile-ai.webp" },
  ballistic: { file: "ballistic-ai.webp" },
  mig31k: { file: "mig31k-ai.webp" },
  cruise: { file: "missile-ai.webp" },
};
const UI = window.I18N || { isEn:false, isUk:false, t:(pl)=>pl, tr:s=>s, voiv:s=>s, type:(k,s)=>s, confidence:(k,s)=>s };

/* <dialog>.showModal() ustawia fokus na pierwszym elemencie, do którego można trafić
   klawiaturą. Gdy leży on niżej (lista źródeł zaczyna się od odnośników), przeglądarka
   przewija okno i użytkownik dostaje je otwarte w połowie, bez nagłówka i bez odstępu
   u góry. Każde okno otwieramy więc od początku — także jego wewnętrzne obszary
   przewijane. */
if (window.HTMLDialogElement) {
  const openModal = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function (...args) {
    const r = openModal.apply(this, args);
    this.scrollTop = 0;
    this.querySelectorAll(".about-body, form, #src-list").forEach(el => { el.scrollTop = 0; });
    return r;
  };
}
const threatLabelPL = (type) => {
  const key = String(type || "").toLowerCase();
  return UI.type(key, (TYPE_META[key] || TYPE_META.unknown).label);
};
/* Czerwony wymaga potwierdzenia (23.09.2026): obiektu ≤15 min od granicy albo Alertu
   RCB „znajdź bezpieczne miejsce". Przy 4+ pkt bez potwierdzenia mówimy o tym wprost —
   inaczej liczba na ekranie przeczyłaby progowi z instrukcji. */
function bezPotwierdzenia(st) {
  if (!st || st.red_key || st.score < 4 || st.level === "high") return "";
  return `<span class="muted"> · ${UI.t("brak potwierdzenia obiektem — zostaje żółty", "no confirming object — stays yellow", "немає підтвердження об'єктом — лишається жовтий")}</span>`;
}
/* Poziom trzymany CZASEM, nie punktami (11.10.2026). Na żywo żółty zostaje
   10 min po ostatnim przekroczeniu progu (fusion.hold_level), żeby nie migał —
   ale karta mówiła wtedy „PODWYŻSZONA UWAGA” przy 1,7 pkt bez słowa wyjaśnienia.
   Ten sam opis w historii (Engine.historyFrom → podtrzymanie). */
function podtrzymanieHTML(p) {
  if (!p?.do) return "";
  const godz = new Date(p.do).toLocaleTimeString(UI.t("pl-PL", "en-GB", "uk-UA"),
    { hour: "2-digit", minute: "2-digit" });
  return `<div class="fineprint podtrzymanie">${UI.t(
    `podtrzymany do ${godz}: wynik spadł poniżej progu, a poziom trzyma się 10 min po ostatnim przekroczeniu, żeby nie migał`,
    `held until ${godz}: the score fell below the threshold, and the level stays for 10 min after it was last exceeded so it does not flicker`,
    `утримується до ${godz}: бал упав нижче порога, а рівень тримається 10 хв після останнього перевищення, щоб не блимав`)}</div>`;
}
const LEVEL_LABEL = UI.t(
  { none: "brak sygnałów", elevated: "PODWYŻSZONA UWAGA", high: "WYSOKI PRIORYTET" },
  { none: "no signals", elevated: "ELEVATED ATTENTION", high: "HIGH PRIORITY" },
  { none: "немає сигналів", elevated: "ПІДВИЩЕНА УВАГА", high: "ВИСОКИЙ ПРІОРИТЕТ" });

/* Poziom ALARMU (ten, który budzi telefon) i to, czy kolor mapy pochodzi wyłącznie
   od sąsiadów. Serwer liczy `alert_level` od 13.09.2026; starszy serwer go nie ma,
   więc wtedy zostaje dawne zachowanie. Żółte świętokrzyskie z samych przeniesień
   wyglądało jak alarm i włączało dźwięk w otwartej aplikacji, choć telefon nie
   dostał powiadomienia (zgłoszone 13.09.2026). */
const alarmLevel = (st) => st?.alert_level ?? st?.level ?? "none";
const spillRaised = (st) => !!st?.spill_raised;
const SPILL_LABEL = UI.t("PODNIESIONE PRZEZ SĄSIEDZTWO · bez alarmu", "RAISED BY NEIGHBOURS · no alert here", "ПІДНЯТО СУСІДСТВОМ · без тривоги");

/* ── ADS-B: role maszyn wojskowych (kod typu ICAO → przeznaczenie) ───────── */
const MIL_ROLES = {
  C30J: "transport taktyczny", C130: "transport taktyczny", C160: "transport taktyczny",
  C295: "transport taktyczny", C27J: "transport taktyczny", M28: "lekki transport / patrol (Bryza)",
  A400: "transport strategiczny (Atlas)", C17: "transport strategiczny (Globemaster)",
  C5M: "transport ciężki (Galaxy)", IL76: "transport ciężki",
  K35R: "latający tankowiec (KC-135)", KC46: "latający tankowiec (Pegasus)",
  A332: "tankowiec / transport (MRTT)", A333: "tankowiec / transport (MRTT)",
  E3TF: "AWACS — wczesne ostrzeganie", E3CF: "AWACS — wczesne ostrzeganie",
  E3: "AWACS — wczesne ostrzeganie", E7: "wczesne ostrzeganie (Wedgetail)", E737: "wczesne ostrzeganie (Wedgetail)",
  F16: "myśliwiec wielozadaniowy", F35: "myśliwiec 5. gen. (Lightning II)",
  F15: "myśliwiec przewagi powietrznej", F18: "myśliwiec wielozadaniowy",
  EUFI: "myśliwiec (Eurofighter Typhoon)", RFAL: "myśliwiec (Rafale)",
  GRIP: "myśliwiec (Gripen)", SB39: "myśliwiec (Gripen)", MG29: "myśliwiec (MiG-29)", SU22: "myśliwsko-bombowy (Su-22)",
  P8: "patrolowy morski (Poseidon)", RQ4D: "dron rozpoznawczy (Phoenix)",
  Q4: "dron rozpoznawczy (Global Hawk)", MQ9: "dron rozpoznawczo-uderzeniowy (Reaper)",
  B350: "rozpoznanie / łącznikowy", BE20: "rozpoznanie / łącznikowy",
  GLEX: "rozpoznanie specjalne", CL60: "rozpoznanie / VIP", GLF5: "VIP / sztabowy",
  TEX2: "szkolno-treningowy (Texan II)", L39: "szkolno-bojowy (Albatros)",
  H60: "śmigłowiec wielozadaniowy (Black Hawk)", S70: "śmigłowiec wielozadaniowy (Black Hawk)",
  H64: "śmigłowiec szturmowy (Apache)", H47: "śmigłowiec transportowy (Chinook)",
  MI8: "śmigłowiec transportowy (Mi-8)", MI17: "śmigłowiec transportowy (Mi-17)",
  MI24: "śmigłowiec szturmowy (Mi-24)", W3: "śmigłowiec wielozadaniowy (Sokół)",
  EC35: "śmigłowiec lekki", H145: "śmigłowiec lekki", H225: "śmigłowiec (Caracal)",
  AS32: "śmigłowiec (Super Puma)", A109: "śmigłowiec lekki", A139: "śmigłowiec (AW139)",
};
const ROLE_EN = {
  "transport taktyczny":"tactical transport", "lekki transport / patrol (Bryza)":"light transport / patrol (Bryza)",
  "transport strategiczny (Atlas)":"strategic transport (Atlas)", "transport strategiczny (Globemaster)":"strategic transport (Globemaster)",
  "transport ciężki (Galaxy)":"heavy transport (Galaxy)", "transport ciężki":"heavy transport",
  "latający tankowiec (KC-135)":"aerial refuelling tanker (KC-135)", "latający tankowiec (Pegasus)":"aerial refuelling tanker (Pegasus)",
  "tankowiec / transport (MRTT)":"tanker / transport (MRTT)", "AWACS — wczesne ostrzeganie":"AWACS — airborne early warning",
  "wczesne ostrzeganie (Wedgetail)":"airborne early warning (Wedgetail)", "myśliwiec wielozadaniowy":"multirole fighter",
  "myśliwiec 5. gen. (Lightning II)":"5th-generation fighter (Lightning II)", "myśliwiec przewagi powietrznej":"air-superiority fighter",
  "myśliwiec (Eurofighter Typhoon)":"fighter (Eurofighter Typhoon)", "myśliwiec (Rafale)":"fighter (Rafale)",
  "myśliwiec (Gripen)":"fighter (Gripen)", "myśliwiec (MiG-29)":"fighter (MiG-29)", "myśliwsko-bombowy (Su-22)":"fighter-bomber (Su-22)",
  "patrolowy morski (Poseidon)":"maritime patrol (Poseidon)", "dron rozpoznawczy (Phoenix)":"reconnaissance drone (Phoenix)",
  "dron rozpoznawczy (Global Hawk)":"reconnaissance drone (Global Hawk)", "dron rozpoznawczo-uderzeniowy (Reaper)":"reconnaissance/strike drone (Reaper)",
  "rozpoznanie / łącznikowy":"reconnaissance / liaison", "rozpoznanie specjalne":"special reconnaissance", "rozpoznanie / VIP":"reconnaissance / VIP",
  "VIP / sztabowy":"VIP / command transport", "szkolno-treningowy (Texan II)":"trainer (Texan II)", "szkolno-bojowy (Albatros)":"combat trainer (Albatros)",
  "śmigłowiec wielozadaniowy (Black Hawk)":"multirole helicopter (Black Hawk)", "śmigłowiec szturmowy (Apache)":"attack helicopter (Apache)",
  "śmigłowiec transportowy (Chinook)":"transport helicopter (Chinook)", "śmigłowiec transportowy (Mi-8)":"transport helicopter (Mi-8)",
  "śmigłowiec transportowy (Mi-17)":"transport helicopter (Mi-17)", "śmigłowiec szturmowy (Mi-24)":"attack helicopter (Mi-24)",
  "śmigłowiec wielozadaniowy (Sokół)":"multirole helicopter (Sokół)", "śmigłowiec lekki":"light helicopter",
  "śmigłowiec (Caracal)":"helicopter (Caracal)", "śmigłowiec (Super Puma)":"helicopter (Super Puma)", "śmigłowiec (AW139)":"helicopter (AW139)",
  "latający tankowiec":"aerial refuelling tanker", "myśliwiec":"fighter", "transport strategiczny":"strategic transport",
  "patrolowy morski":"maritime patrol", "dron rozpoznawczy":"reconnaissance drone", "śmigłowiec wielozadaniowy":"multirole helicopter",
  "śmigłowiec szturmowy":"attack helicopter", "śmigłowiec transportowy":"transport helicopter", "śmigłowiec":"helicopter"
};
const ROLE_UK = {
  "transport taktyczny":"тактичний транспорт", "lekki transport / patrol (Bryza)":"легкий транспорт / патруль (Bryza)",
  "transport strategiczny (Atlas)":"стратегічний транспорт (Atlas)", "transport strategiczny (Globemaster)":"стратегічний транспорт (Globemaster)",
  "transport ciężki (Galaxy)":"важкий транспорт (Galaxy)", "transport ciężki":"важкий транспорт",
  "latający tankowiec (KC-135)":"повітряний танкер (KC-135)", "latający tankowiec (Pegasus)":"повітряний танкер (Pegasus)",
  "tankowiec / transport (MRTT)":"танкер / транспорт (MRTT)", "AWACS — wczesne ostrzeganie":"AWACS — раннє попередження",
  "wczesne ostrzeganie (Wedgetail)":"раннє попередження (Wedgetail)", "myśliwiec wielozadaniowy":"багатоцільовий винищувач",
  "myśliwiec 5. gen. (Lightning II)":"винищувач 5-го покоління (Lightning II)", "myśliwiec przewagi powietrznej":"винищувач переваги в повітрі",
  "myśliwiec (Eurofighter Typhoon)":"винищувач (Eurofighter Typhoon)", "myśliwiec (Rafale)":"винищувач (Rafale)",
  "myśliwiec (Gripen)":"винищувач (Gripen)", "myśliwiec (MiG-29)":"винищувач (МіГ-29)",
  "myśliwsko-bombowy (Su-22)":"винищувач-бомбардувальник (Су-22)",
  "patrolowy morski (Poseidon)":"морський патрульний (Poseidon)", "dron rozpoznawczy (Phoenix)":"розвідувальний дрон (Phoenix)",
  "dron rozpoznawczy (Global Hawk)":"розвідувальний дрон (Global Hawk)", "dron rozpoznawczo-uderzeniowy (Reaper)":"розвідувально-ударний дрон (Reaper)",
  "rozpoznanie / łącznikowy":"розвідка / зв\u2019язок", "rozpoznanie specjalne":"спеціальна розвідка", "rozpoznanie / VIP":"розвідка / VIP",
  "VIP / sztabowy":"VIP / штабний", "szkolno-treningowy (Texan II)":"навчально-тренувальний (Texan II)",
  "szkolno-bojowy (Albatros)":"навчально-бойовий (Albatros)",
  "śmigłowiec wielozadaniowy (Black Hawk)":"багатоцільовий гелікоптер (Black Hawk)", "śmigłowiec szturmowy (Apache)":"ударний гелікоптер (Apache)",
  "śmigłowiec transportowy (Chinook)":"транспортний гелікоптер (Chinook)", "śmigłowiec transportowy (Mi-8)":"транспортний гелікоптер (Мі-8)",
  "śmigłowiec transportowy (Mi-17)":"транспортний гелікоптер (Мі-17)", "śmigłowiec szturmowy (Mi-24)":"ударний гелікоптер (Мі-24)",
  "śmigłowiec wielozadaniowy (Sokół)":"багатоцільовий гелікоптер (Sokół)", "śmigłowiec lekki":"легкий гелікоптер",
  "śmigłowiec (Caracal)":"гелікоптер (Caracal)", "śmigłowiec (Super Puma)":"гелікоптер (Super Puma)", "śmigłowiec (AW139)":"гелікоптер (AW139)",
  "latający tankowiec":"повітряний танкер", "myśliwiec":"винищувач", "transport strategiczny":"стратегічний транспорт",
  "patrolowy morski":"морський патрульний", "dron rozpoznawczy":"розвідувальний дрон", "śmigłowiec wielozadaniowy":"багатоцільовий гелікоптер",
  "śmigłowiec szturmowy":"ударний гелікоптер", "śmigłowiec transportowy":"транспортний гелікоптер", "śmigłowiec":"гелікоптер"
};
const roleText = role => UI.t(role, ROLE_EN[role] || role, ROLE_UK[role] || ROLE_EN[role] || role);
// pełne nazwy modeli — adsb.lol często nie zwraca pola desc
const MIL_NAMES = {
  C30J: "C-130J Super Hercules", C130: "C-130 Hercules", C160: "C-160 Transall",
  C295: "CASA C-295M", C27J: "C-27J Spartan", M28: "PZL M28 Bryza",
  A400: "A400M Atlas", C17: "C-17 Globemaster III", C5M: "C-5M Super Galaxy",
  IL76: "Ił-76", K35R: "KC-135R Stratotanker", KC46: "KC-46 Pegasus",
  A332: "A330 MRTT", A333: "A330 MRTT", E3TF: "E-3 Sentry", E3CF: "E-3 Sentry",
  E3: "E-3 Sentry", E7: "E-7 Wedgetail", E737: "E-7 Wedgetail", F16: "F-16 Fighting Falcon",
  F35: "F-35A Lightning II", F15: "F-15 Eagle", F18: "F/A-18 Hornet",
  EUFI: "Eurofighter Typhoon", RFAL: "Dassault Rafale", GRIP: "JAS 39 Gripen", SB39: "JAS 39 Gripen",
  MG29: "MiG-29", SU22: "Su-22", P8: "P-8A Poseidon", RQ4D: "RQ-4D Phoenix",
  Q4: "RQ-4 Global Hawk", MQ9: "MQ-9 Reaper", B350: "King Air 350",
  BE20: "King Air 200", GLEX: "Bombardier Global (ARTEMIS)", CL60: "Challenger 600",
  GLF5: "Gulfstream V", TEX2: "T-6 Texan II", L39: "L-39 Albatros",
  B738: "Boeing 737-800", H60: "UH-60 Black Hawk", S70: "S-70i Black Hawk",
  H64: "AH-64 Apache", H47: "CH-47 Chinook", MI8: "Mi-8", MI17: "Mi-17",
  MI24: "Mi-24", W3: "PZL W-3 Sokół", EC35: "H135M", H145: "H145M",
  H225: "H225M Caracal", AS32: "AS332 Super Puma", A109: "AW109", A139: "AW139",
};
const acName = (type, desc) => desc || MIL_NAMES[type] || type || (UI.t("typ nieznany", "unknown type", "тип невідомий"));
const ROLE_FALLBACK = [
  [/hercules|transall|spartan|casa/i, "transport taktyczny"],
  [/stratotanker|extender|mrtt|pegasus/i, "latający tankowiec"],
  [/sentry|awacs|wedgetail/i, "AWACS — wczesne ostrzeganie"],
  [/falcon|eurofighter|typhoon|rafale|gripen|hornet|eagle|lightning|mig|fulcrum/i, "myśliwiec"],
  [/galaxy|globemaster|atlas/i, "transport strategiczny"],
  [/poseidon|orion/i, "patrolowy morski"],
  [/reaper|global\s*hawk|bayraktar|predator/i, "dron rozpoznawczy"],
  [/black\s*hawk|mi-?8|mi-?17|sok[oó][lł]/i, "śmigłowiec wielozadaniowy"],
  [/apache|mi-?24|cobra|tiger/i, "śmigłowiec szturmowy"],
  [/chinook/i, "śmigłowiec transportowy"],
  [/helicopter/i, "śmigłowiec"],
];
function acRole(type, desc) {
  if (type && MIL_ROLES[type]) return MIL_ROLES[type];
  for (const [re, role] of ROLE_FALLBACK) if (desc && re.test(desc)) return role;
  return null;
}
const HELI_TYPES = new Set(["H60","S70","H64","H47","MI8","MI17","MI24","W3","EC35",
  "EC45","H145","H225","AS32","A109","A139","UH1","AH1","H500","EH10","LYNX","PUMA"]);
function isHeli(cat, type, desc) {
  return cat === "A7" || HELI_TYPES.has(type) ||
    /helicopter|black\s*hawk|apache|chinook|mi-?[128]|sok[oó][lł]|caracal|puma/i.test(desc || "");
}
/* ── polonizacja danych NEPTUN (źródło jest po ukraińsku) ────────────────── */
const CONF_PL = { high: "wysoka", medium: "średnia", low: "niska" };
const OBLAST_PL = {
  "Волинська": "wołyński", "Львівська": "lwowski", "Закарпатська": "zakarpacki",
  "Рівненська": "rówieński", "Тернопільська": "tarnopolski", "Хмельницька": "chmielnicki",
  "Івано-Франківська": "iwanofrankiwski", "Чернівецька": "czerniowiecki",
  "Житомирська": "żytomierski", "Вінницька": "winnicki", "Київська": "kijowski",
  "Черкаська": "czerkaski", "Кіровоградська": "kirowohradzki", "Одеська": "odeski",
  "Миколаївська": "mikołajowski", "Херсонська": "chersoński", "Дніпропетровська": "dniepropetrowski",
  "Запорізька": "zaporoski", "Полтавська": "połtawski", "Сумська": "sumski",
  "Чернігівська": "czernihowski", "Харківська": "charkowski", "Донецька": "doniecki",
  "Луганська": "ługański", "Крим": "Krym", "Київ": "Kijów",
};
/* Rdzenie nazw obwodów — łapią też formy potoczne („Харківщина", „Прикарпаття"),
   dla których pełna nazwa z OBLAST_PL nie pasowała i zostawała surowa
   transliteracja. [rdzeń, polski przymiotnik, nazwa angielska] */
const OBLAST_STEMS = [
  ["Волин", "wołyński", "Volyn"], ["Львів", "lwowski", "Lviv"], ["Закарпат", "zakarpacki", "Zakarpattia"],
  ["Рівнен", "rówieński", "Rivne"], ["Тернопіл", "tarnopolski", "Ternopil"],
  ["Хмельниц", "chmielnicki", "Khmelnytskyi"], ["Хмельнич", "chmielnicki", "Khmelnytskyi"],
  ["Івано-Франків", "iwanofrankiwski", "Ivano-Frankivsk"], ["Прикарпат", "iwanofrankiwski", "Ivano-Frankivsk"],
  ["Чернівец", "czerniowiecki", "Chernivtsi"], ["Буковин", "czerniowiecki", "Chernivtsi"],
  ["Житомир", "żytomierski", "Zhytomyr"], ["Вінниц", "winnicki", "Vinnytsia"], ["Віннич", "winnicki", "Vinnytsia"],
  ["Київськ", "kijowski", "Kyiv"], ["Київщин", "kijowski", "Kyiv"],
  ["Черкас", "czerkaski", "Cherkasy"], ["Черкащин", "czerkaski", "Cherkasy"],
  ["Кіровоград", "kirowohradzki", "Kirovohrad"], ["Кропивниц", "kirowohradzki", "Kirovohrad"],
  ["Одеськ", "odeski", "Odesa"], ["Одещин", "odeski", "Odesa"], ["Миколаїв", "mikołajowski", "Mykolaiv"],
  ["Херсон", "chersoński", "Kherson"], ["Дніпропетров", "dniepropetrowski", "Dnipropetrovsk"],
  ["Дніпровщин", "dniepropetrowski", "Dnipropetrovsk"], ["Запорізьк", "zaporoski", "Zaporizhzhia"],
  ["Запоріжжя", "zaporoski", "Zaporizhzhia"], ["Полтав", "połtawski", "Poltava"],
  ["Сумськ", "sumski", "Sumy"], ["Сумщин", "sumski", "Sumy"], ["Чернігів", "czernihowski", "Chernihiv"],
  ["Харків", "charkowski", "Kharkiv"], ["Донец", "doniecki", "Donetsk"], ["Донеччин", "doniecki", "Donetsk"],
  ["Луган", "ługański", "Luhansk"], ["Крим", "Krym", "Crimea"],
];
const oblastPL = (s) => {
  if (UI.isUk) return (s || "").trim();   // zrodlo podaje juz po ukrainsku
  if (!s) return "";
  if (!UI.isEn) for (const [ua, pl] of Object.entries(OBLAST_PL))
    if (s.includes(ua) && ua !== "Київ") return "obw. " + pl;
  for (const [stem, pl, en] of OBLAST_STEMS) if (s.includes(stem))
    return UI.isEn ? (en === "Crimea" ? en : `${en} oblast`) : (pl === "Krym" ? pl : "obw. " + pl);
  if (s.includes("Київ")) return UI.t("Kijów", "Kyiv", "Київ");
  return placeName(s);
};
/* transliteracja ukraińskiej cyrylicy na polską łacinkę (nazwy miejscowości) */
const TR = { "а":"a","б":"b","в":"w","г":"h","ґ":"g","д":"d","е":"e","є":"je","ж":"ż","з":"z",
  "и":"y","і":"i","ї":"ji","й":"j","к":"k","л":"l","м":"m","н":"n","о":"o","п":"p","р":"r",
  "с":"s","т":"t","у":"u","ф":"f","х":"ch","ц":"c","ч":"cz","ш":"sz","щ":"szcz","ь":"","ю":"ju",
  "я":"ja","'":"", "’":"" };
function translit(s) {
  if (!s) return "";
  let out = "";
  for (const ch of s) {
    const low = ch.toLowerCase();
    const t = TR[low];
    if (t === undefined) { out += ch; continue; }
    out += ch === low ? t : (t.charAt(0).toUpperCase() + t.slice(1));
  }
  return out;
}
/* Angielska transliteracja ukraińskiej cyrylicy (oficjalny system KMU 2010).
   W wersji angielskiej karta pisała „Szewczenkowe (Charkiwszczyzna)" — polską
   łacinką, nieczytelną dla anglojęzycznego odbiorcy (zgłoszone 13.09.2026). */
const TR_EN = { "а":"a","б":"b","в":"v","г":"h","ґ":"g","д":"d","е":"e","є":"ie","ж":"zh","з":"z",
  "и":"y","і":"i","ї":"i","й":"i","к":"k","л":"l","м":"m","н":"n","о":"o","п":"p","р":"r",
  "с":"s","т":"t","у":"u","ф":"f","х":"kh","ц":"ts","ч":"ch","ш":"sh","щ":"shch","ь":"","ю":"iu",
  "я":"ia","'":"", "’":"", "ʼ":"" };
// na początku słowa: Є→Ye, Ї→Yi, Й→Y, Ю→Yu, Я→Ya
const TR_EN_INITIAL = { "є":"ye","ї":"yi","й":"y","ю":"yu","я":"ya" };
function translitEn(s) {
  if (!s) return "";
  let out = "", prevLetter = false;
  for (const ch of s) {
    const low = ch.toLowerCase();
    let t = (!prevLetter && TR_EN_INITIAL[low]) || TR_EN[low];
    const isLetter = /\p{L}/u.test(ch);
    if (t === undefined) { out += ch; prevLetter = isLetter; continue; }
    out += ch === low ? t : (t.charAt(0).toUpperCase() + t.slice(1));
    prevLetter = isLetter;
  }
  return out;
}
/* Nazwa miejscowości w języku interfejsu; nazwa obwodu podana jako miejscowość
   („Хмельницька область") idzie przez słownik obwodów. */
function placeName(s) {
  if (!s) return "";
  if (UI.isUk) return s.trim();           // nazwa ukrainska zostaje w oryginale
  if (s.trim() === "Київ") return UI.t("Kijów", "Kyiv", "Київ");
  if (/област|щин/.test(s)) {
    for (const [stem, pl, en] of OBLAST_STEMS) if (s.includes(stem))
      return UI.isEn ? `${en} oblast` : "obw. " + pl;
  }
  return UI.isEn ? translitEn(s) : translit(s);
}
/* własny opis po polsku zamiast tłumaczenia ukraińskiego zdania */
function threatDesc(t) {
  const meta = TYPE_META[t.type] || { label: t.type };
  const where = [t.locality ? placeName(t.locality) : null, oblastPL(t.region)]
    .filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(", ");
  const parts = [];
  if (where) parts.push(t.destination
    ? UI.t(`leci w stronę: ${where}`, `flying towards: ${where}`, `летить у бік: ${where}`)
    : UI.t(`rejon: ${where}`, `area: ${where}`, `район: ${where}`));
  if (t.sourceCount) parts.push(UI.t(`potwierdzeń: ${t.sourceCount}`, `confirmations: ${t.sourceCount}`, `підтверджень: ${t.sourceCount}`));
  return parts.join(" · ") || UI.type(t.type, meta.label);
}

/* NEPTUN oznacza część punktów jako `approx`: to rejon zgłoszenia (często
   środek miejscowości), a nie kolejne namiary radarowe. Pole jest na żywo na
   tracku, a w archiwum — w zachowanym source_metadata. */
function positionQuality(t) {
  return String(t?.positionQuality
    ?? t?.source_metadata?.source_fields?.positionQuality
    ?? "").toLowerCase();
}
/* Alarm ogólnokrajowy NEPTUN-a („national-mig31k”, region „Загальнодержавна
   загроза”): umowny punkt w środku Ukrainy, nie pozycja samolotu. 14.09.2026
   taki MiG-31K stał 35 min na mapie jak zawieszony obiekt. Pokazujemy go jako
   komunikat (#national-banner), nie ikonę. Zgłoszony obiekt z własnym id i
   obwodem zostaje zwykłym obiektem na mapie. Lustro: config.NEPTUN_NATIONAL_*.
   straznik_national ustawia serwer; id/region obsługują starsze migawki. */
const NATIONAL_ID_PREFIX = "national-", NATIONAL_REGION_MARKERS = ["загальнодержавн"];
function isNationalThreat(t) {
  return !!t?.straznik_national || String(t?.id ?? "").startsWith(NATIONAL_ID_PREFIX)
    || NATIONAL_REGION_MARKERS.some(m => String(t?.region ?? "").toLowerCase().includes(m));
}
/* Tekst komunikatu. Sam „alarm dla całej Ukrainy” nie mówił, co to znaczy
   (uwaga usera 14.09.2026) — dopisane, czym jest MiG-31K i czemu nie ma go na mapie. */
function nationalText(t) {
  const meta = TYPE_META[t.type] || TYPE_META.unknown;
  const since = Date.parse(t.straznik_national?.since || "");
  const time = Number.isFinite(since) ? new Date(since).toLocaleTimeString(
    UI.t("pl-PL", "en-GB", "uk-UA"), { hour: "2-digit", minute: "2-digit" }) : "";
  const mig = t.type === "mig31k";
  /* 15.09.2026 NEPTUN pokazał start jako „моніторинг, не тривога” (pole advisory),
     a my pisaliśmy „alarm w całej Ukrainie”. Alarm tylko przy advisory === false;
     brak pola (starsze migawki) = tekst bez twierdzenia o alarmie. */
  const adv = t.straznik_national?.advisory ?? t.advisory;
  const kind = adv === true ? "watch" : adv === false ? "alarm" : "unknown";
  // Brzmienie jak w komunikacie NEPTUN-a („Зліт МіГ-31К · моніторинг, не тривога”).
  const tail = {
    watch: UI.t("monitoring, nie alarm", "monitoring, not an alert", "моніторинг, а не тривога"),
    alarm: UI.t("alarm w całej Ukrainie", "alert across Ukraine", "тривога по всій Україні"),
    unknown: "" }[kind];
  const name = mig ? (UI.t("Start MiG-31K", "MiG-31K take-off", "Зліт МіГ-31К")) : UI.type(t.type, meta.label);
  const head = name + (tail ? ` — ${tail}` : "") + (time ? ` · ${UI.t("od", "since", "від")} ${time}` : "");
  const what = mig ? (UI.t("Zarejestrowano start MiG-31K — nosiciela rakiet Kindżał. ", "A MiG-31K take-off has been recorded — the carrier of Kinzhal missiles. ", "Зафіксовано зліт МіГ-31К — носія ракет «Кинджал». ")) : "";
  const status = {
    watch: UI.t("Alarmu nie ogłoszono w całej Ukrainie — obowiązują alarmy w poszczególnych obwodach. To ostrzeżenie o ryzyku, a nie sygnał, by się ukryć. ", "The alert has not been declared across the whole of Ukraine — alerts apply in individual regions. This is a risk warning, not a signal to take shelter. ", "Тривогу не оголошено по всій Україні — діють тривоги в окремих областях. Це попередження про ризик, а не сигнал ховатися. "),
    alarm: UI.t("Alarm ogłoszono w całej Ukrainie. ", "An alert has been declared across the whole of Ukraine. ", "Тривогу оголошено по всій Україні. "),
    unknown: "" }[kind];
  const body = what + status + (UI.t("Pozycja nie jest znana, więc nie ma go na mapie. Dla Polski: nie dolicza punktów.", "The position is unknown, so it is not on the map. For Poland: no points added.", "Позиція невідома, тому його немає на мапі. Для Польщі: балів не додає."));
  const chip = mig ? "MiG-31K" : UI.type(t.type, meta.label);
  /* Krótki tekst banera (30.12.2026, zgłoszenie użytkownika z Motoroli Edge 50 fusion): przy „monitoring, nie alarm”
     pełny opis zawijał się w 8 linii i zajmował pół ekranu. Na banerze tylko nagłówek i jedno zdanie; całość po dotknięciu. */
  const krotko = UI.t("Pozycja nieznana, nie ma go na mapie · dla Polski 0 pkt", "Position unknown, not on the map · 0 pts for Poland", "Позиція невідома, на мапі немає · для Польщі 0 балів");
  return { head, body, chip, color: meta.color, krotko };
}
function openNationalInfo(t) {
  const x = nationalText(t);
  document.getElementById("national-info-head").textContent = x.head;
  document.getElementById("national-info-body").textContent = x.body;
  document.getElementById("national-info").showModal();
}
document.getElementById("national-info-close")?.addEventListener("click", () =>
  document.getElementById("national-info").close());
/* Na żywo: zwięzły komunikat nad paskiem województwa (30.12.2026, zgłoszenie użytkownika): nagłówek i jedno zdanie,
   dotknięcie otwiera pełny opis (#national-info), ✕ albo dotknięcie mapy obok chowa baner. Schowany wraca dopiero przy
   NOWYM komunikacie (inny obiekt albo inny początek) — klucz w sessionStorage, więc po ponownym uruchomieniu znów widać. */
const NAT_SCHOWANY = "straznik_nat_schowany";
const kluczNarodowy = (list) => list.map(t => `${t.id}@${t.straznik_national?.since || ""}`).join("|");
function natSchowany(klucz) { try { return sessionStorage.getItem(NAT_SCHOWANY) === klucz; } catch { return false; } }
function schowajNarodowy() {
  const el = document.getElementById("national-banner");
  if (!el || el.classList.contains("hidden")) return;
  try { sessionStorage.setItem(NAT_SCHOWANY, el.dataset.klucz || ""); } catch {}
  el.className = "hidden";
  requestAnimationFrame(fitMapActions);
}
function renderNationalBanner(threats) {
  const el = document.getElementById("national-banner");
  if (!el) return;
  const list = (threats || []).filter(isNationalThreat), klucz = kluczNarodowy(list);
  if (!list.length || natSchowany(klucz)) { el.className = "hidden"; el.innerHTML = ""; el.dataset.klucz = klucz; return; }
  el.className = "";
  if (el.dataset.klucz === klucz && el.childElementCount) return;   // bez przebudowy przy każdym stanie
  el.dataset.klucz = klucz;
  el.innerHTML = list.map((t, i) => {
    const x = nationalText(t);
    return `<button type="button" class="nat-row" data-i="${i}" style="--nat:${x.color}"><b>${esc(x.head)}</b><span class="muted">${
      esc(x.krotko)} · <u>${esc(UI.t("więcej", "more", "докладніше"))}</u></span></button>`;
  }).join("") + `<button type="button" class="nat-x" aria-label="${esc(UI.t("Schowaj komunikat", "Hide the notice", "Сховати повідомлення"))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
  el.querySelectorAll(".nat-row").forEach(b => b.addEventListener("click", () => openNationalInfo(list[+b.dataset.i])));
  el.querySelector(".nat-x").addEventListener("click", schowajNarodowy);
}
/* W historii: tylko plakietka w nagłówku paska (stała wysokość — nic nie skacze
   pod palcem), pełny tekst po dotknięciu. */
function renderNationalChip(threats) {
  const el = document.getElementById("tb-national");
  if (!el) return;
  const list = (threats || []).filter(isNationalThreat);
  const key = list.map(t => t.id).join("|");
  if (el.dataset.key === key) return;          // bez przebudowy DOM przy każdej klatce suwaka
  el.dataset.key = key;
  if (!list.length) { el.innerHTML = ""; return; }
  const x = nationalText(list[0]);
  el.innerHTML = `<button type="button" class="tb-nat" style="--nat:${x.color}" title="${esc(x.head)}">● ${
    esc(x.chip)}${list.length > 1 ? ` +${list.length - 1}` : ""} ⓘ</button>`;
  el.firstChild.onclick = () => openNationalInfo(list[0]);
}
const NEPTUN_LOCALITY_ANCHORS = [{ name:"Łuck", lat:50.7472, lon:25.3254 }];
function geoDistanceKm(lat1, lon1, lat2, lon2) {
  const rad = n => n * Math.PI / 180;
  const dLat = rad(lat2 - lat1), dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, a)));
}
function positionInfo(t) {
  if (t?.straznik_position?.quality) return t.straznik_position;
  if (positionQuality(t) === "approx" || t?.areaOnly === true)
    return { quality:"approx", reason:"source_approx" };
  if (t?.lat != null && t?.lon != null) for (const a of NEPTUN_LOCALITY_ANCHORS)
    if (geoDistanceKm(t.lat, t.lon, a.lat, a.lon) <= 0.25)
      return { quality:"approx", reason:"locality_center", locality:a.name };
  return { quality:"point", reason:"source_point" };
}
function isApproxPosition(t) { return positionInfo(t).quality === "approx"; }
/* Chwila, względem której liczymy wiek meldunku. W podglądzie historii to czas
   migawki, nie „teraz" — inaczej wszystko wyglądałoby na przeterminowane. */
function nowRefMs() {
  return histMode && historyAdsbTime != null ? historyAdsbTime : Date.now();
}
/* „Przybliżony rejon" nie mówił czytelnikowi najważniejszego: przy meldunku
   „kursem na X" punkt leży na linii dolotu do celu i nie jest zmierzonym
   położeniem. 30.09.2026 taki punkt wypadł 14 km za granicą, w innym państwie
   niż zgłoszony region, i czytelnik zrozumiał to jako przelot nad tym krajem. */
/* 10.10.2026 sprawdzone na sześciu takich obiektach z jednej nocy: punkt leży
   na linii kursu ok. 40 km PRZED celem (namiar na cel = kurs z dokładnością
   do 1°), a dwa różne tracki miały identyczną pozycję co do 4. miejsca po
   przecinku. Źródło wyznacza go z celu i kursu — to nie obserwacja. Środek
   miejscowości (locality_center) to inny przypadek: punkt stoi w celu. */
function naKursieDoCelu(t) {
  return t?.destination === true && positionInfo(t).reason !== "locality_center";
}
function approxPositionNote(t) {
  const locality = positionInfo(t).reason === "locality_center";
  const naCel = naKursieDoCelu(t);
  // nazwa ze źródła trafia do HTML karty i listy — escapujemy (w ukraińskim placeName ją zwraca bez zmian)
  const cel = naCel && t?.locality ? esc(placeName(t.locality)) : "";
  const heading = locality
    ? (UI.t("środek miejscowości użyty jako punkt odniesienia, nie zmierzona pozycja obiektu", "locality centre used as a reference point, not a measured object position", "центр населеного пункту використано як орієнтир, а не виміряна позиція об'єкта"))
    : naCel
    ? (cel
      ? UI.t(`pozycja wyznaczona przez źródło z celu i kursu, nie zaobserwowana — obiekt może być w dowolnym miejscu trasy do: ${cel}`,
          `position derived by the source from the target and course, not observed — the object may be anywhere on its route to ${cel}`,
          `позицію визначило джерело за ціллю й курсом, її не спостерігали — об'єкт може бути будь-де на шляху до: ${cel}`)
      : UI.t("pozycja wyznaczona przez źródło z celu i kursu, nie zaobserwowana — obiekt może być w dowolnym miejscu trasy do celu",
          "position derived by the source from the target and course, not observed — the object may be anywhere on its route to the target",
          "позицію визначило джерело за ціллю й курсом, її не спостерігали — об'єкт може бути будь-де на шляху до цілі"))
    : (UI.t("przybliżony rejon zgłoszenia", "approximate report area", "приблизний район повідомлення"));
  return `<span style="color:var(--dl-amber,#ffb020)"><b>${heading}</b> — ${UI.t("brak potwierdzonej trasy i czasu dolotu", "no confirmed route or arrival time", "немає підтвердженого маршруту й часу підльоту")}</span>`;
}
/* Separator dziesiętny bierze się z języka, nie z JavaScriptu. Od 1.7.84 ta
   liczba stoi na mapie pod ikoną, więc „0.2 km" rzucało się w oczy: po polsku
   i po ukraińsku pisze się „0,2". */
const odleglosc = (km) => (UI.isEn ? String(km) : String(km).replace(".", ","));

/* Wpisy NEPTUN zapisane przed 1.7.98 mają w polskim tytule „confidence: high”,
   kropkę dziesiętną i „3 potwierdzeń” — historia pokazuje je jeszcze długo. Nowe
   tytuły serwer i engine.js budują już po polsku (test_tytuly_neptun.cjs). */
function tytulFali(s) {
  const d = s.details || {}, ile = Number(d.count), k = d.kursy || {};
  const v = UI.voiv(s.voivodeship), j = ile % 10, c = ile % 100;
  const plObiekty = j >= 2 && j <= 4 && !(c >= 12 && c <= 14) ? "obiekty" : "obiektów";
  const ukObiekty = j === 1 && c !== 11 ? "об\u2019єкт" : j >= 2 && j <= 4 && !(c >= 12 && c <= 14) ? "об\u2019єкти" : "об\u2019єктів";
  const kurs = (znany, domniemany, nieznany) => [[k.known, znany], [k.presumptive, domniemany], [k.unknown, nieznany]]
    .filter(([n]) => n).map(([n, nazwa]) => `${nazwa}: ${n}`).join(", ");
  // wpisy sprzed 1.8.06 nie mają rozbicia na kursy
  const zKursem = (slowo, tekst) => (tekst ? ` (${slowo} ${tekst})` : "");
  return UI.t(
    `Fala obiektów: ${ile} ${plObiekty} w 15 min bliżej niż 150 km od woj. ${v}${zKursem("kurs", kurs("znany", "domniemany", "nieznany"))}`,
    `Wave of objects: ${ile} objects within 150 km of ${v} province in 15 min${zKursem("heading", kurs("known", "presumed", "unknown"))}`,
    `Хвиля об\u2019єктів: ${ile} ${ukObiekty} за 15 хв ближче ніж 150 км до воєв. ${v}${zKursem("курс", kurs("відомий", "припущений", "невідомий"))}`);
}

function polskiTytulNeptun(title) {
  return String(title || "")
    // stare wpisy: „kursem na granicę PL” przy kursie nieznanym albo domniemanym nie było prawdą
    .replace(/ kursem na granicę PL, (.*?) \[kurs (nieznany|domniemany — na cel)\]/, " w odległości $1 od granicy PL [kurs $2]")
    .replace(/confidence: (high|medium|low)\b/g, (_, c) => `wiarygodność: ${CONF_PL[c]}`)
    .replace(/\b(\d+) potwierdzeń/g, (_, n) => {
      const k = Number(n);
      return k === 1 ? "1 potwierdzenie"
        : k % 10 >= 2 && k % 10 <= 4 && !(k % 100 >= 12 && k % 100 <= 14) ? `${k} potwierdzenia`
        : `${k} potwierdzeń`;
    })
    .replace(/(\d+)\.(\d+)(?= km\b)/g, "$1,$2");
}

function threatDistanceText(t, km) {
  if (km == null) return "?";
  // A2b: odległość liczona do konturu kraju — 0 znaczy „już nad Polską”
  if (km === 0 || t?.pl_assessment?.inside_pl) return UI.t("nad Polską", "over Poland", "над Польщею");
  if (!isApproxPosition(t)) return `${odleglosc(km)} ${UI.t("km", "km", "км")}`;
  if (km < 10) return UI.t("mniej niż 10 km (szacunek rejonowy)", "less than 10 km (area estimate)", "менш ніж 10 км (оцінка по району)");
  const rounded = Math.round(km / 10) * 10;
  return UI.t(`około ${rounded} km (szacunek rejonowy)`, `about ${rounded} km (area estimate)`, `близько ${rounded} км (оцінка по району)`);
}

/* ── czas dolotu ─────────────────────────────────────────────────────────────
   Odległość w km nic nie mówi o zapasie czasu: ta sama „130 km" to ~10 minut dla
   rakiety manewrującej i ~43 minuty dla drona. Liczymy więc czas — osobno do
   granicy PL i do WYBRANEGO województwa (użytkownik pod Warszawą ma inny zapas
   niż ktoś w Hrubieszowie). Prędkość: podana przez źródło → wyliczona z trasy →
   typowa dla klasy (NEPTUN prędkości praktycznie nie podaje), więc to SZACUNEK. */
function pointInRing(lat, lon, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = ring[i], [x2, y2] = ring[j];
    if ((y1 > lat) !== (y2 > lat) && lon < x1 + (lat - y1) * (x2 - x1) / (y2 - y1))
      inside = !inside;
  }
  return inside;
}
function distToVoivKm(lat, lon, voiv) {
  const f = (voivGeo?.features || []).find(x => x.properties?.nazwa === voiv);
  if (!f) return null;
  const g = f.geometry;
  const rings = g.type === "Polygon" ? g.coordinates : g.coordinates.flat();
  for (const r of rings) if (pointInRing(lat, lon, r)) return 0;   // już nad regionem
  let best = Infinity;
  for (const r of rings) for (const [lo, la] of r) {
    const d = Math.hypot((la - lat) * 110.57,
      (lo - lon) * 111.32 * Math.cos(lat * Math.PI / 180));
    if (d < best) best = d;
  }
  return Math.round(best * 10) / 10;
}
const ETA_SOURCE_BUFFER_MIN = 2.5;
const etaMin = (km, kmh) => (km == null || !kmh) ? null
  : Math.max(0, Math.floor(km / kmh * 60 - ETA_SOURCE_BUFFER_MIN));
/* Czas pokazujemy TYLKO przy znanym kursie na PL — inaczej byłaby to liczba
   wzięta znikąd (obiekt może lecieć w przeciwną stronę). */
/* Audyt G11/C3: pokazane ETA było dłuższe od najgorszego realnego przypadku
   w 95% wystąpień. Teraz: prędkość = większa z zmierzonej i typowej (zaszumiony
   ślad „24 km/h” dawał 247 min zamiast 30) oraz przedział, którego dolna granica
   odejmuje niepewność pozycji i drogę przebytą od potwierdzenia w źródle. */
function alarmSpeedKmh(t) {
  /* Jedna prędkość dla wszystkich czasów dolotu na karcie: granica, województwo
     i zapisane miejsca. 17.11.2026 karta pokazała „do woj. lubelskie 47–51 min”
     i „Dom 299 km ~572 min” dla tego samego drona — miejsca brały sam zaszumiony
     ślad (~31 km/h), z pominięciem prędkości serwera i typowej jako podłogi (G11). */
  const zSerwera = t.straznik_speed;
  const jet = zSerwera ? !!zSerwera.jet : isJetDrone(t);
  const typical = jet ? JET_ALARM_KMH : (typeSpeedKmh(t) || 0);
  return zSerwera?.kmh
    ?? (t.velocity?.speedKmh ?? (Math.max(measuredTrackSpeed(t) || 0, typical) || null));
}
function etaInfo(t) {
  if (isApproxPosition(t)) return null;
  const a = t.pl_assessment;
  if (!a || !a.toward_pl || a.heading_known === false) return null;
  // G3: kurs „kursem na X” bez potwierdzenia ruchem nie daje czasu dolotu
  if (isPresumedCourse(t) && measuredHeading(t) == null) return null;
  /* Prędkość bierzemy Z SERWERA, jeśli ją podał — to DOKŁADNIE ta liczba,
     na której oparte jest powiadomienie. Własny rachunek zostaje tylko jako
     zapas: tryb awaryjny i starszy backend bez pola `straznik_speed`.
     Tak znika rozjazd „powiadomienie mówi co innego niż karta". */
  const zSerwera = t.straznik_speed;
  const jet = zSerwera ? !!zSerwera.jet : isJetDrone(t);
  const v = alarmSpeedKmh(t);
  if (!v) return null;
  // Dron odrzutowy: krótszy koniec liczymy przy prędkości końcowego odcinka.
  // Dłuższy koniec NIGDY nie jest wolniejszy niż prędkość alarmu — inaczej
  // karta pokazywałaby więcej czasu, niż sami zakładamy (G6).
  const vLo = zSerwera?.fast_kmh ?? (jet ? Math.max(v, JET_MAX_KMH) : v);
  const mine = myVoiv();
  const seen = Date.parse(t.confirmedAt || t.updatedAt || "");
  const refMs = nowRefMs();
  const ageH = Number.isFinite(seen) ? Math.max(0, (refMs - seen) / 3600000) : 0;
  const uncKm = Number(t.uncertaintyKm) || 0, lotKm = v * ageH;
  const slackKm = uncKm + lotKm;
  const range = (km) => km == null ? null
    : { lo: etaMin(Math.max(0, km - slackKm), vLo), hi: etaMin(km, v) };
  const border = range(a.dist_km);
  const voiv = mine ? range(distToVoivKm(t.lat, t.lon, mine)) : null;
  /* Składniki rachunku do granicy, żeby karta mogła go rozpisać (20.11.2026: samo
     „0–1 min” przy 57,7 km wyglądało na błąd — 57,7 km ÷ 800 km/h to 4,3 min).
     Te same liczby, z których powstały border/borderLo, bez zaokrągleń. */
  const km = a.dist_km == null ? null : Number(a.dist_km);
  const loKm = km == null ? null : Math.max(0, km - slackKm);
  return {
    speed: Math.round(v),
    border: border?.hi ?? null, borderLo: border?.lo ?? null,
    voiv: voiv?.hi ?? null, voivLo: voiv?.lo ?? null,
    voivName: mine,
    rachunek: km == null ? null : {
      km, uncKm, ageMin: ageH * 60, lotKm, v, vLo, loKm,
      hiMin: km / v * 60, loMin: loKm / vLo * 60, bufor: ETA_SOURCE_BUFFER_MIN,
      hiRaw: km / v * 60 - ETA_SOURCE_BUFFER_MIN, loRaw: loKm / vLo * 60 - ETA_SOURCE_BUFFER_MIN,
      szybki: FAST_TYPES.has(t.type),
    },
  };
}
/* G3/G6 — lustro neptun.heading_source i is_jet na serwerze */
const isPresumedCourse = (t) => t?.heading != null && t?.presumptiveCourse === true;
/* Kurs domniemany nie obraca ikony (28.10.2026). Przy „курсом на X” NEPTUN stawia punkt
   przed X i kieruje go na X — to namiar na cel, nie obserwacja lotu. W zachodniej
   Ukrainie w 30 dniach wskazywał Polskę w 99% przypadków, a od zmierzonego ruchu różnił
   się zwykle o ponad 90°. Migawki historii nie mają `heading_source` — tam rozpoznaje
   go `destination`. Kurs zostaje w karcie jako „domniemany”. */
const kursDomniemany = (t) => t?.heading != null && (isPresumedCourse(t)
  || t.heading_source === "presumptive" || (t.heading_source == null && t.destination === true));
/* JET_ALARM_KMH to PODŁOGA, na której opiera się alarm i czas pokazywany
   człowiekowi — ta sama liczba co NEPTUN_JET_SPEED_KMH w backendzie.
   JET_CRUISE_KMH (350) jest wyłącznie OPISOWA: prawdziwa prędkość przelotowa,
   do wyjaśnienia ludziom, skąd biorą się granice. Do 04.10.2026 karta liczyła
   dłuższy czas po 350, czyli pokazywała WIĘCEJ czasu, niż zakładał alarm —
   obiecywała zapas, którego sami sobie nie przyznawaliśmy. */
const JET_ALARM_KMH = 450, JET_CRUISE_KMH = 350, JET_MAX_KMH = 600;
/* Klasy, które źródło podaje ZBIORCZO: NEPTUN melduje „БпЛА" bez rozróżnienia
   maszyny zwiadowczej od Shaheda. Nasza legenda je rozdziela, więc trzeba
   powiedzieć wprost, że rozdzielenie pochodzi od nas, a nie z meldunku. */
const COLLECTIVE_DRONE_TYPES = new Set(["uav", "shahed"]);
const isJetDrone = (t) => !!t?.straznik_jet
  || /реактивн/i.test(`${t?.title || ""} ${t?.explanationShort || ""}`);
const etaTxt = (m) => m == null ? null : (m < 1 ? `<1 ${UI.t("min", "min", "хв")}` : `~${m} ${UI.t("min", "min", "хв")}`);
const etaRangeTxt = (lo, hi) => (lo == null || hi == null || lo >= hi) ? etaTxt(hi)
  : `${lo}–${hi} ${UI.t("min", "min", "хв")}`;
/* ETA zapisane w sygnale starzeje się: sygnał sprzed 40 min pokazywał „~8 min”.
   Odejmujemy wiek sygnału, a po 15 min liczby nie pokazujemy wcale. */
function agedEta(m, ts) {
  if (m == null) return null;
  const ref = nowRefMs();
  const ageMin = (ref - Date.parse(ts || "")) / 60000;
  if (!Number.isFinite(ageMin)) return m;
  if (ageMin > 15) return null;
  return Math.max(0, Math.round(m - Math.max(0, ageMin)));
}

function localPlaceHtml(t, kursNieznany = false) {
  if (histMode || t.historicalOnly || isApproxPosition(t) || !Places?.exactPoint) return "";
  const exact = savedPlaces.filter(place => place.precision === "gps" && place.gps);
  if (!exact.length || t.lat == null || t.lon == null) return "";
  /* Gdy karta mówi „kurs nieznany — czasu dolotu nie szacujemy”, czas do miejsca
     też nie powstaje (17.11.2026: obok tego zdania stało „Dom 188 km ~144 min”).
     Odległość zostaje. */
  const speed = kursNieznany ? null : alarmSpeedKmh(t);
  const rows = exact.map(place => {
    const info = Places.exactPoint(place, t, speed, ETA_SOURCE_BUFFER_MIN);
    if (!info) return "";
    const distance = info.distanceKm < 10 ? info.distanceKm.toFixed(1) : Math.round(info.distanceKm);
    let detail;
    // rachunek w nawiasie, jak przy granicy (20.11.2026): „Dom 189 km ~11 min” bez
    // niego wyglądało na pomyłkę, bo 189 km przy 800 km/h to 14,2 min
    if (info.etaMin != null) detail = ` · ⏱ <b>${etaTxt(info.etaMin)}</b> <span style="color:#95a1b7">(${distance} ${
      UI.t("km", "km", "км")} ÷ ${Math.round(speed)} ${UI.t("km/h", "km/h", "км/год")} − ${liczba1(ETA_SOURCE_BUFFER_MIN)} ${UI.t("min", "min", "хв")})</span>`;
    else if (info.reason === "course") detail = ` · <span style="color:var(--dl-amber,#ffb020)">${UI.t("kurs nie prowadzi do tego punktu", "not heading towards this point", "курс не веде до цієї точки")}</span>`;
    else detail = ` · <span style="color:var(--dl-amber,#ffb020)">${UI.t("brak ETA — za mało danych o kursie lub prędkości", "ETA unavailable — insufficient heading or speed data", "немає ETA — замало даних про курс або швидкість")}</span>`;
    return `<div><b>${esc2(place.name)}</b>: ${distance} km${detail}</div>`;
  }).filter(Boolean).join("");
  if (!rows) return "";
  return `<div class="local-place-eta"><div>${UI.t("Do zapisanych dokładnych lokalizacji", "To saved exact locations", "До збережених точних місць")}</div>${rows}<small>${UI.t("liczone tylko na tym urządzeniu, gdy aplikacja jest na pierwszym planie; ETA zakłada niezmienny kurs i odejmuje 2,5 min na opóźnienie danych", "calculated only on this device while the app is in the foreground; ETA assumes unchanged heading and deducts 2.5 min for data delay", "рахується лише на цьому пристрої, коли застосунок на передньому плані; ETA припускає незмінний курс і віднімає 2,5 хв на затримку даних")}</small></div>`;
}

/* Wiersz „czas dolotu" do karty obiektu. Świadomie piszemy „przy tej prędkości",
   a NIE „czas na schronienie": to szacunek z prędkości typowej dla klasy, obiekt
   może skręcić albo zostać zestrzelony. Obiecywanie pewności byłoby groźne. */
function etaHtml(t) {
  if (isApproxPosition(t)) return approxPositionNote(t) + "<br>";
  const e = etaInfo(t);
  if (!e || e.border == null) {
    const base = t.pl_assessment && t.pl_assessment.heading_known === false
      ? `<span style="color:var(--dl-amber,#ffb020)">${UI.t("kurs nieznany — czasu dolotu nie szacujemy", "unknown heading — arrival time is not estimated", "курс невідомий — часу підльоту не оцінюємо")}</span><br>`
      : isPresumedCourse(t) && t.pl_assessment?.toward_pl
      ? `<span style="color:var(--dl-amber,#ffb020)">${UI.t("kurs domniemany (na cel), niepotwierdzony ruchem — czasu dolotu nie szacujemy", "presumed heading towards a target, not confirmed by movement — arrival time is not estimated", "курс припущений (на ціль), не підтверджений рухом — часу підльоту не оцінюємо")}</span><br>`
      : "";
    return base + localPlaceHtml(t, base !== "");
  }
  const mine = (e.voiv != null && e.voivName)
    ? ` · ${UI.t("do woj.", "to", "до воєв.")} ${esc2(UI.voiv(e.voivName))}: <b>${etaRangeTxt(e.voivLo, e.voiv)}</b>` : "";
  return `${UI.t("konserwatywny czas dolotu do granicy PL", "conservative time to the Polish border", "консервативний час підльоту до кордону Польщі")}: <b>${etaRangeTxt(e.borderLo, e.border)}</b>${mine}<br>`
    + (isJetDrone(t) ? `<span style="color:#95a1b7">${UI.t("dron odrzutowy: przelot 350 km/h, na końcowym odcinku do 600 — liczymy po 450", "jet drone: 350 km/h cruise, up to 600 on the final leg — we count at 450", "реактивний дрон: політ 350 км/год, на кінцевому відрізку до 600 — рахуємо за 450")}</span><br>` : "")
    // Źródło podaje drony ZBIORCZO (БпЛА) i nie mówi, czy to maszyna
    // zwiadowcza, czy Shahed. Liczymy jak dla Shaheda i mówimy o tym wprost —
    // człowiek ma wiedzieć, że to założenie, a nie odczyt.
    // Do 1.7.90 stało tu „przyjmujemy wariant groźniejszy" — nieprawda wobec
    // odrzutowego Shaheda (300–600 km/h): serwer uznaje obiekt za odrzutowy
    // TYLKO z oznaczenia w źródle, a dla zwykłego drona prędkość jest sztywna
    // i pomiar z ruchu jej nie podnosi (pytanie użytkownika, 08.10.2026).
    // Prędkość z tabeli, nie wpisana na sztywno — inaczej zdanie skłamie
    // przy pierwszej zmianie TYPE_SPEED_KMH.
    + (COLLECTIVE_DRONE_TYPES.has(t.type) ? `<span style="color:#95a1b7">${UI.t(
        `źródło nie rozróżnia BSP i Shahedów — liczymy jak dla Shaheda (${typeSpeedKmh(t)} km/h). Odrzutowego Shaheda rozpoznajemy tylko, gdy źródło go oznaczy`,
        `the source does not tell UAVs and Shaheds apart — we count it as a Shahed (${typeSpeedKmh(t)} km/h). A jet Shahed is recognised only when the source marks it`,
        `джерело не розрізняє БпЛА і «шахедів» — рахуємо як для «шахеда» (${typeSpeedKmh(t)} км/год). Реактивний «шахед» розпізнаємо, лише коли джерело його позначить`)}</span><br>` : "")
    + etaRachunekHTML(e)
    + `<span style="color:#95a1b7">${UI.t(`szacunek przy prędkości ${e.speed} km/h i utrzymaniu kursu, minuty zaokrąglone w dół — nie uwzględnia obrony powietrznej`, `estimate at ${e.speed} km/h with unchanged heading, minutes rounded down — air defence not included`, `оцінка за швидкості ${e.speed} км/год і збереження курсу, хвилини округлено вниз — не враховує протиповітряної оборони`)}</span><br>`
    + localPlaceHtml(t);
}
/* Rozpisany rachunek czasu do granicy (20.11.2026). Karta pokazała „0–1 min” dla
   rakiety 57,7 km od granicy i nie dało się sprawdzić, skąd to się wzięło:
   57,7 km ÷ 800 km/h to 4,3 min, a różnicę robiły opóźnienie danych (2,5 min),
   niepewność meldunku i lot od potwierdzenia. Teraz karta podaje oba końce
   przedziału z tymi samymi liczbami, z których powstał wynik. */
function etaRachunekHTML(e) {
  const r = e?.rachunek;
  if (!r || !(r.km > 0)) return "";
  const km = UI.t("km", "km", "км"), kmh = UI.t("km/h", "km/h", "км/год"), mn = UI.t("min", "min", "хв");
  const wynik = (raw, m) => `${liczba1(raw, true)} → <b>${m} ${mn}</b>`;
  const gora = `${UI.t("jeśli jest w miejscu meldunku", "if it is where reported", "якщо він там, де повідомлено")}: ${
    liczba1(r.km)} ${km} ÷ ${Math.round(r.v)} ${kmh} = ${liczba1(r.hiMin, true)} ${mn} − ${liczba1(r.bufor)} ${mn} (${
    UI.t("opóźnienie danych", "data delay", "затримка даних")}) = ${wynik(r.hiRaw, e.border)}`;
  const linie = [gora];
  if (r.uncKm > 0 || r.lotKm >= 0.05 || Math.round(r.vLo) !== Math.round(r.v)) {
    const czlony = [`${liczba1(r.km)} ${km}`];
    if (r.uncKm > 0) czlony.push(`${liczba1(r.uncKm)} ${km} (${UI.t("niepewność meldunku", "report uncertainty", "невизначеність повідомлення")})`);
    if (r.lotKm >= 0.05) czlony.push(`${liczba1(r.lotKm)} ${km} (${UI.t(
      `lot przez ${liczba1(r.ageMin)} min od potwierdzenia`, `flown in ${liczba1(r.ageMin)} min since confirmation`,
      `політ за ${liczba1(r.ageMin)} хв від підтвердження`)})`);
    const droga = czlony.length > 1 ? `${czlony.join(" − ")} = ${liczba1(r.loKm)} ${km}` : czlony[0];
    linie.push(`${UI.t("najgorszy przypadek", "worst case", "найгірший випадок")}: ${droga} ÷ ${Math.round(r.vLo)} ${kmh} = ${
      liczba1(r.loMin, true)} ${mn} − ${liczba1(r.bufor)} ${mn} = ${wynik(r.loRaw, e.borderLo)}`);
    /* Dla rakiet, KAB i balistyki okrąg na mapie NIE rośnie z wiekiem meldunku
       (ageSlackKm, audyt G8), a czas dolotu lot od potwierdzenia dolicza. Bez tej
       uwagi okrąg ±4 km i „najgorszy przypadek” z 13 km lotu wyglądały na sprzeczne. */
    if (r.szybki && r.lotKm >= 0.05) linie.push(UI.t(
      "lot od potwierdzenia jest doliczony do czasu, a nie do okręgu na mapie — przy rakietach, KAB i balistyce okrąg nie rośnie z wiekiem meldunku",
      "the distance flown since confirmation is added to the time, not to the circle on the map — for missiles, KABs and ballistic missiles the circle does not grow with the report's age",
      "політ від підтвердження додано до часу, а не до кола на мапі — для ракет, КАБ і балістики коло не збільшується з віком повідомлення"));
  }
  return linie.map(l => `<span class="eta-rachunek" style="color:#95a1b7">${l}</span><br>`).join("");
}

const COMPASS = UI.t(
  ["płn.", "płn.-wsch.", "wsch.", "płd.-wsch.", "płd.", "płd.-zach.", "zach.", "płn.-zach."],
  ["N", "NE", "E", "SE", "S", "SW", "W", "NW"],
  ["пн.", "пн.-сх.", "сх.", "пд.-сх.", "пд.", "пд.-зх.", "зх.", "пн.-зх."]);
const compass = (deg) => deg == null ? "" : COMPASS[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
const ftToM = (ft) => typeof ft === "number" ? Math.round(ft * 0.3048) : null;
const ktToKmh = (kt) => typeof kt === "number" ? Math.round(kt * 1.852) : null;
// alt_baro bywa stringiem "ground" (maszyna na płycie lotniska)
const altText = (alt) => alt === "ground" ? (UI.t("na ziemi", "on the ground", "на землі"))
  : typeof alt === "number" ? `${alt} ft (${ftToM(alt)} m)` : (UI.t("wysokość b.d.", "altitude unavailable", "висота н/д"));
const PRIORITY = ["lubelskie", "podkarpackie", "podlaskie", "warmińsko-mazurskie"];
const ALL_VOIVS = ["dolnośląskie","kujawsko-pomorskie","lubelskie","lubuskie","łódzkie",
  "małopolskie","mazowieckie","opolskie","podkarpackie","podlaskie","pomorskie","śląskie",
  "świętokrzyskie","warmińsko-mazurskie","wielkopolskie","zachodniopomorskie"];

/* Lokalne profile miejsc. Nazwy i GPS nie są używane w żądaniach API. */
const Places = window.StraznikPlaces;
let savedPlaces = Places?.migrate(localStorage) || [];
const myVoiv = () => Places?.primaryVoivodeship(savedPlaces) || localStorage.getItem("straznik_voiv") || null;

/* ── Alarmy powiatowe, etap 3 (19.11.2026) ─────────────────────────────────────
   Aplikacja zna dwa tory tematów FCM: województwa (voiv_*) i powiaty zapisanych miejsc
   (pow_<TERYT>). Którego słuchać, mówi serwer polem `tematy` w /api/state — ustawia je
   razem z włączeniem wysyłki powiatów, a wyłącznik awaryjny wraca na „woj”. Brak pola
   (stan liczony offline, stary serwer, własny backend) niczego nie zmienia: zostaje
   ostatnia wartość od serwera, na starcie „woj”. Strona (Web Push) zostaje przy
   województwach. Powiat miejsca liczy telefon (powiaty.js); do warstwy natywnej
   idą same numery powiatów. Przełączenie robi warstwa natywna: najpierw zapis do
   nowych tematów, wypis ze starych dopiero po potwierdzeniu przez Firebase. */
const Powiaty = window.StraznikPowiaty;
const TEMATY_KEY = "straznik_tematy";
function torTematow() {
  if (!IS_APP) return "woj";
  try { return localStorage.getItem(TEMATY_KEY) === "pow" ? "pow" : "woj"; } catch { return "woj"; }
}
/* ── Mapa powiatów (1.8.10, decyzja usera 21.11.2026) ─────────────────────────
   Alarmy przychodzą dla powiatu, więc mapa umie pokazać powiaty zamiast województw
   (Ustawienia → Mapa → „Podział mapy”, domyślnie powiaty; także na stronie). Kolor
   i wysokość bryły = poziom i punkty powiatu z `fusion.powiaty` (serwer podaje tylko
   powiaty z poziomem ≠ brak). Punktacja województw zostaje — w panelu Sygnały,
   w karcie powiatu i po przełączeniu na „Województwa”. Granice do RYSOWANIA:
   assets/powiaty-mapa-v1.geojson (scripts/build_powiaty_mapa.py); plik telefonu
   (powiaty-telefon-v1.json) służy tylko do ustalania powiatu miejsca.
   Tryb wbudowany (engine.js, bez serwera) liczy tylko województwa — wtedy mapa
   pokazuje województwa niezależnie od ustawienia. */
/* Lekki tryb (28.11.2026) — słabsze przeglądarki, zwłaszcza w telewizorach (user 25.11:
   „na TV strasznie zamula”). Od 1.8.23 także w aplikacji, ale tam tylko z wyboru w Ustawieniach,
   nigdy sam (decyzja usera 19.12.2026, po uwadze czytelnika ze słabym telefonem). Pomiar na
   odtworzeniu nalotu 20.11 (rysowanie bez GPU, procesor 4× wolniej): zwykły widok 1,6
   klatki/s i strona zajęta 55 s na 60; lekki 17 klatek/s i 44 s — mapa rysuje się tylko
   przy zmianie, a między zmianami strona reaguje. Lekki tryb: płaska mapa i województwa
   (chyba że użytkownik sam wybrał inaczej), ikony przeskakują od meldunku do meldunku,
   stały pierścień zamiast pulsu, rysowanie w rozdzielczości 1× bez wygładzania krawędzi.
   Włącza się sam po identyfikatorze przeglądarki telewizora; ręcznie: Ustawienia → Mapa
   albo adres z ?lekki=1 / ?lekki=0. Wybór użytkownika ma pierwszeństwo. */
const LEKKI_KEY = "straznik_lekki";
const TV_UA = /SMART-?TV|SmartTV|Tizen|Web0S|webOS|NetCast|BRAVIA|HbbTV|\bAFT[A-Z]|CrKey|GoogleTV|Android ?TV|Opera TV|VIDAA|Roku|PhilipsTV|Viera|DTV_/i;
function lekkiAuto() { return !IS_APP && TV_UA.test(navigator.userAgent || ""); }
function lekkiWybor() { try { return localStorage.getItem(LEKKI_KEY); } catch { return null; } }   // "1", "0" albo null (auto)
try {
  const q = new URLSearchParams(location.search).get("lekki");
  if (!IS_APP && (q === "1" || q === "0")) localStorage.setItem(LEKKI_KEY, q);
} catch {}
const LEKKI = lekkiWybor() === "1" || (lekkiWybor() !== "0" && lekkiAuto());
// w aplikacji 1,5×, nie 1×: telefon ma 2–3 punkty na piksel i przy 1× napisy na mapie się rozmywały
const LEKKI_OSTROSC = IS_APP ? 1.5 : 1;
const PODZIAL_KEY = "straznik_mapa_podzial";
function podzialMapy() {
  try {
    const v = localStorage.getItem(PODZIAL_KEY);
    if (v === "woj" || v === "pow") return v;
  } catch {}
  return LEKKI ? "woj" : "pow";
}
let powGeo = null;              // GeoJSON powiatów do rysowania (wczytany przy starcie mapy)
let nowaMapa = null;            // kontroler nowego wyglądu (nowa-mapa.js, ?mapa=nowa); null = dotychczasowy
const POW_M_NA_PKT = 8000;      // wysokość bryły powiatu na punkt (województwa: 16 000)
// Wyżej bryła nie rośnie (40 km). User 23.11.2026 po porównaniu: przy 8 pkt (64 km) powiat
// stawał się smukłą wieżą; województwa przycinają do 8 pkt (128 km), ale są kilkanaście razy większe.
const POW_MAX_PKT = 5;
// Próg żółtego powiatu (backend config.POWIATY_PROG_ZOLTY; województwa: 2,0). User 28.11.2026:
// hrubieszowski z 2,0 pkt „poniżej progu” obok województwa z 2,0 pkt „PODWYŻSZONA UWAGA”
// wyglądał na błąd — przy punktach poniżej progu pokazujemy, ile wynosi próg powiatu.
const POW_PROG_ZOLTY = 2.5;
// Powiaty przy granicy (≤ 40 km od UA/BY/RU) mają żółty od 2,0 jak województwa (26.12.2026,
// lustro powiaty.prog_zolty; zgodność listy pilnuje scripts/test_prog_powiatu_granica.py).
const POW_PROG_ZOLTY_GRANICA = 2.0;
const POW_GRANICA = new Set(["0601", "0602", "0603", "0604", "0606", "0608", "0610", "0613", "0615", "0618", "0619", "0620", "0661", "0662", "1410", "1426", "1801", "1802", "1804", "1809", "1813", "1814", "1816", "1817", "1821", "1862", "2001", "2002", "2003", "2005", "2008", "2009", "2010", "2011", "2012", "2061", "2063", "2210", "2261", "2801", "2802", "2804", "2805", "2806", "2808", "2809", "2813", "2814", "2815", "2818", "2819", "2861"]);
function powProgZolty(terc) { return POW_GRANICA.has(terc) ? POW_PROG_ZOLTY_GRANICA : POW_PROG_ZOLTY; }
let powStanyMapy = new Map();   // TERYT → ustawiony feature-state („pkt|poziom”) — do czyszczenia i pomijania bez zmian
let powHistoria = null;         // `powiaty` migawki wybranej suwakiem (null = migawka bez zapisu)
// `powiaty_pkt` tej migawki — punkty poniżej progu, zapisywane od 28.11.2026 (user: w historii karta
// powiatu mówiła „brak alarmu” bez liczby). null = migawka sprzed zapisu punktów.
let powHistoriaPkt = null;
let histWoj = null;             // {woj: {score, level}} z wybranej chwili — karta powiatu w historii
/* Nowy wygląd: bryły są pełne, więc czysta czerwień i bursztyn świeciły na pół ekranu
   (user 18.12.2026: „zbyt jaskrawy”). Ten sam odcień, spokojniejszy; legenda bierze go stąd. */
const BRYLA_KOLOR = { high: kd("brylaCzerwona", "#bd3b4f"), elevated: kd("brylaZolta", "#c98e2a") };
const kolorBryly = (lvl, dawny) => (nowaMapa ? BRYLA_KOLOR[lvl] : dawny);
function mapaPowiatow() { return podzialMapy() === "pow" && !!powGeo && !standalone; }
function powCecha(terc) { return powGeo?.features?.find(f => f.properties.t === terc) || null; }
/* „Lublin” (miasto na prawach powiatu) albo „powiat lubelski” — z samego pliku mapy,
   więc działa też na stronie, gdzie nie ma pliku granic telefonu. */
function nazwaPowiatuMapy(terc) {
  const k = powCecha(terc)?.properties?.k;
  if (!k) return typeof nazwaPowiatu === "function" ? nazwaPowiatu(terc) : terc;
  return /^[A-ZĄĆĘŁŃÓŚŹŻ]/.test(k) ? k
    : UI.t(`powiat ${k}`, `${k.charAt(0).toUpperCase()}${k.slice(1)} County`, `повіт ${k}`);   // jak listaPowiatow
}
/* Warstwa powiatów dokładana PO starcie mapy (mapReady), bez czekania na nią.
   Wczytanie i przetworzenie pliku granic (700 KB) trwało na emulatorze ~4 s; w środku
   obsługi „load” wydłużało start mapy i zbliżało ją do 20-sekundowego limitu, po którym
   pokazujemy „Mapa się nie wczytała”. Do czasu wczytania mapa pokazuje województwa. */
/* Zgłoszenie usera 22.11.2026: po starcie mapa przez chwilę pokazywała województwa
   i obrys województwa, a wiersz „mój region” województwo — dopiero potem powiaty. Plik
   granic zaczyna się więc pobierać od razu przy starcie skryptu, równolegle ze stylem mapy,
   a warstwa powiatów jest dokładana zaraz po warstwie województw. */
const powGeoPobranie = fetch("assets/powiaty-mapa-v1.geojson?v=1.8.29d")
  .then(r => (r.ok ? r.json() : null)).catch(() => null);
let powWarstwaObietnica = null;
function dodajWarstwePowiatow() {
  if (powWarstwaObietnica) return powWarstwaObietnica;
  powWarstwaObietnica = (async () => {
    try {
      const gj = await powGeoPobranie;
      if (!gj) throw new Error("brak pliku granic powiatów");
      if (!map || map.getSource("pow")) return;
      map.addSource("pow", { type: "geojson", data: gj, promoteId: "t" });
      // bryły i linie powiatów POD liniami województw, w tych samych kolorach co województwa.
      // Wysokość: 8 km na punkt (było 3,5 km — user 23.11.2026: 1,2 pkt dawało ~4 km i różnicę
      // widać było dopiero po mocnym przybliżeniu). Nadal połowa skali województw (16 km),
      // bo powiat jest kilkanaście razy mniejszy i przy tej samej skali stawał się wieżą.
      // Obwódki górnej krawędzi nie ma: MapLibre 4 nie rysuje linii na wysokości bryły, a jaśniejsza
      // „korona” na szczycie (próba 23.11.2026) rozjaśniała całe dachy i zasłaniała nazwy miejscowości.
      // Powiaty odróżnia wysokość (stopnie na granicach) i odcień jaśniejący z punktami.
      const powPoziom = ["coalesce", ["feature-state", "level"], "none"];
      map.addLayer({
        id: "pow-extrude", type: "fill-extrusion", source: "pow", layout: { visibility: "none" },
        paint: {
          // poniżej progu odcień jaśnieje z punktami — sąsiednie powiaty różnią się też kolorem
          "fill-extrusion-color": ["match", powPoziom, "high", kolorBryly("high", kd("czerwony", "#ff4d5e")), "elevated", kolorBryly("elevated", kd("zolty", "#ffb020")),
            ["interpolate", ["linear"], ["coalesce", ["feature-state", "score"], 0],
              0, nowaMapa ? "#264377" : "#233252", 2.5, nowaMapa ? "#3d5fa3" : "#3a5288"]],
          "fill-extrusion-height": wysBryly("pow-extrude"),
          "fill-extrusion-base": 0,
          "fill-extrusion-opacity": nowaMapa ? kryciePelnychBryl() : 0.6,
        },
      }, "voiv-line");
      if (nowaMapa) dodajPoleDotyku("pow", (p) => { if (p?.t) openPowCard(p.t); });
      map.addLayer({
        id: "pow-line", type: "line", source: "pow", layout: { visibility: "none" },
        // cieńsze niż granice województw — te zostają nad nimi jako główny podział
        // w 2D na kolorowym powiecie przygaszona kreska ginęła — tam jest jasna jak na dachach w 3D
        paint: { "line-color": nowaMapa ? ["match", powPoziom, ["high", "elevated"], "#a9cfff", "rgba(125,150,205,.22)"] : "rgba(125,150,205,.30)",
          "line-width": nowaMapa ? ["interpolate", ["linear"], ["zoom"], 5, 0.4, 7, 1, 10, 1.6]
            : ["interpolate", ["linear"], ["zoom"], 5, 0.25, 8, 0.6, 10, 1] },
      }, "voiv-line");
      // obrys powiatów moich miejsc — filtr i widoczność w applyPodzialMapy()
      map.addLayer({ id: "my-pow-glow", type: "line", source: "pow", layout: { visibility: "none" },
        filter: ["in", ["get", "t"], ["literal", ["—"]]],
        paint: { "line-color": "#7fb0ff", "line-opacity": 0.22, "line-width": obrysPoswiata(), "line-blur": 3 } });
      map.addLayer({ id: "my-pow", type: "line", source: "pow", layout: { visibility: "none" },
        filter: ["in", ["get", "t"], ["literal", ["—"]]],
        paint: { "line-color": "#8ec0ff", "line-width": obrysLinia(), "line-opacity": 0.9, "line-blur": 0.4 } });
      map.on("click", "pow-extrude", (e) => {
        const hit = map.queryRenderedFeatures(e.point,
          { layers: ["threats", "threats-glow", "slady", "adsb", "strefy-hit"] });
        if (hit.length) return;
        const t = e.features?.[0]?.properties?.t;
        if (t) openPowCard(t);
      });
      powGeo = gj;
      powStanyMapy = new Map();
      if (histMode) updatePowStates(powHistoria || {}, powHistoriaPkt);
      else updatePowStates(state?.fusion?.powiaty, state?.fusion?.powiaty_pkt);
      applyPodzialMapy();
    } catch (e) {
      console.warn("mapa powiatów niedostępna", e);   // zostają województwa
    }
  })();
  return powWarstwaObietnica;
}
/* Stan brył powiatów: rzadki słownik {TERYT: {level, score}} — z żywego stanu albo z migawki
   historii. Powiaty, które zniknęły ze słownika, wracają do „brak” (inaczej zostawałyby
   czerwone po końcu alarmu).
   `pkt` — punkty poniżej progu {TERYT: pkt} (fusion.powiaty_pkt, serwer od 1.8.11): bryła
   rośnie jak u województw także bez poziomu. Zgłoszenie usera 23.11.2026: powiat włodawski
   z 1,2 pkt leżał płasko, bo mapa brała tylko powiaty z poziomem. Migawki historii zapisują
   punkty poniżej progu od 28.11.2026 (`powiaty_pkt`); w starszych zostaje sam słownik poziomów.
   Ustawiamy tylko zmienione wartości: słownik punktów ma do 380 powiatów i przychodzi
   z każdym stanem. */
function updatePowStates(pw, pkt) {
  if (!mapReady || !map.getSource("pow")) return;
  const cel = new Map();
  for (const [t, p] of Object.entries(pkt || {})) {
    const sc = Math.min(Number(p) || 0, POW_MAX_PKT);
    if (sc > 0) cel.set(t, { score: sc, level: "none" });
  }
  for (const [t, p] of Object.entries(pw || {}))
    cel.set(t, { score: Math.min(Number(p?.score) || 0, POW_MAX_PKT), level: p?.level || "none" });
  for (const t of powStanyMapy.keys())
    if (!cel.has(t)) map.setFeatureState({ source: "pow", id: t }, { score: 0, level: "none" });
  const nowe = new Map();
  for (const [t, v] of cel) {
    const k = v.score + "|" + v.level;
    if (powStanyMapy.get(t) !== k) map.setFeatureState({ source: "pow", id: t }, v);
    nowe.set(t, k);
  }
  powStanyMapy = nowe;
  tylkoBrylyZPunktami();
  odswiezObrysNaDachu();
  odswiezKartePowiatu();
}
/* Nowy wygląd: bryły są PEŁNE, więc powiat albo województwo bez punktów nie może być rysowane
   jako płaska bryła — zakryłoby rzeki, drogi i granice pod spodem. Filtr zostawia tylko te
   z punktami, a dotknięcie spokojnego obszaru łapie przezroczysta warstwa „…-dotyk”. */
function kryciePelnychBryl() { return is3d ? 1 : 0.86; }
function tylkoBrylyZPunktami() {
  if (!nowaMapa || !mapReady) return;
  const pow = [...powStanyMapy].filter(([, k]) => Number(k.split("|")[0]) > 0).map(([t]) => t).sort();
  const woj = [...stanyMapy.voiv].filter(([, k]) => { try { return JSON.parse(k).score > 0; } catch { return false; } })
    .map(([v]) => v).sort();
  for (const [id, pole, lista] of [["pow-extrude", "t", pow], ["voiv-extrude", "nazwa", woj]]) {
    const f = ["in", ["get", pole], ["literal", lista.length ? lista : ["—"]]];
    if (map.getLayer(id) && JSON.stringify(map.getFilter(id)) !== JSON.stringify(f)) map.setFilter(id, f);
  }
}
function dodajPoleDotyku(zrodlo, otworz) {
  const bryla = zrodlo + "-extrude", dotyk = zrodlo + "-dotyk";
  // Krycie dokładnie 0: mapa tej warstwy nie rysuje, a dotyk nadal łapie. Przy 0,001 rysowała 380
  // powiatów niewidocznie w każdej klatce (19.12.2026, słaby telefon: do 1/8 czasu klatki).
  map.addLayer({ id: dotyk, type: "fill", source: zrodlo, paint: { "fill-color": "#000000", "fill-opacity": 0 } }, bryla);
  map.on("click", dotyk, (e) => {
    const nad = [bryla, "threats", "threats-glow", "slady", "adsb", "strefy-hit"].filter(l => map.getLayer(l));
    if (!map.queryRenderedFeatures(e.point, { layers: nad }).length) otworz(e.features?.[0]?.properties);
  });
}
/* Wgranie danych do warstwy tylko wtedy, gdy treść się zmieniła (pomiar 28.11.2026: nowy
   stan z serwera przebudowywał 7 warstw obiektów i samolotów także bez zmian — każde
   setData to przetworzenie danych i przerysowanie mapy, na słabym sprzęcie bez przerwy).
   Te same dane dają ten sam obraz, więc pomijamy tylko powtórki. Pamiętamy też obiekt
   źródła — po jego odtworzeniu dane wgrywamy od nowa. */
const daneZrodel = new Map();
function ustawDane(id, fc) {
  const src = map.getSource(id);
  if (!src) return;
  if (nowaMapa && (id === "threats" || id === "adsb")) fc = nowaMapa.uloz(map, id, fc, histMode);
  const k = JSON.stringify(fc), byl = daneZrodel.get(id);
  if (byl && byl.src === src && byl.k === k) return;
  src.setData(fc);
  daneZrodel.set(id, { src, k });
}
/* Widoczność warstw wg ustawienia i obrys MOICH powiatów (powiaty miejsc z alarmami). */
function applyPodzialMapy() {
  if (!mapReady || !map.getLayer("voiv-extrude")) return;
  const pow = mapaPowiatow() && !!map.getLayer("pow-extrude");
  // Pomiar 28.11.2026: wołane przy każdym nowym stanie; setLayoutProperty i setFilter
  // wymuszają przerysowanie mapy także przy tej samej wartości — ustawiamy tylko zmiany.
  const vis = (id, on) => { const v = on ? "visible" : "none";
    if (map.getLayer(id) && (map.getLayoutProperty(id, "visibility") ?? "visible") !== v) map.setLayoutProperty(id, "visibility", v); };
  vis("pow-extrude", pow); vis("pow-line", pow); vis("voiv-extrude", !pow);
  vis("pow-dotyk", pow); vis("voiv-dotyk", !pow);   // tylko nowy wygląd
  tylkoBrylyZPunktami();
  const moje = pow && IS_APP && typeof powiatyDoTematow === "function" ? powiatyDoTematow() : [];
  for (const id of ["my-pow", "my-pow-glow"]) {
    if (!map.getLayer(id)) continue;
    const filtr = ["in", ["get", "t"], ["literal", moje.length ? moje : ["—"]]];
    if (JSON.stringify(map.getFilter(id)) !== JSON.stringify(filtr)) map.setFilter(id, filtr);
    vis(id, moje.length > 0 && !is3d);   // w 3D obrys niesie taśma na dachu (odswiezObrysNaDachu)
  }
  // obrys całego województwa zostaje, gdy nie ma moich powiatów (strona, tor województw);
  // w 3D też przechodzi na dach; przy podziale na powiaty każdy kawałek granicy województwa
  // leży na dachu swojego powiatu (brzegWojewodztwa), ze słupkami na schodkach
  const wojNaDachu = is3d;
  vis("my-voiv", !moje.length && !wojNaDachu); vis("my-voiv-glow", !moje.length && !wojNaDachu);
  vis("moje-dach", is3d);
  odswiezObrysNaDachu();
  nazwyWojewodztw(pow);
  ulozBrylyNadLiniami();
}
/* Linie granic i rzek MapLibre rysuje płasko, bez sprawdzania, co stoi przed nimi. Leżąc w
   kolejności NAD bryłami, prześwitywały przez dachy i ściany (zrzuty usera 18.12.2026). W 3D
   bryły idą więc nad wszystkie płaskie linie, tuż pod nazwy i obiekty; w 2D, gdzie bryła jest
   płaską plamą, wracają pod granice. Tylko nowy wygląd — w starym bryły są półprzezroczyste. */
let brylyUlozone = "";
function ulozBrylyNadLiniami() {
  if (!nowaMapa || !mapReady) return;
  const pow = !!map.getLayer("pow-extrude"), k = is3d + "|" + pow;
  if (k === brylyUlozone) return;
  brylyUlozone = k;
  const nazwy = ["place_state", "trails"].find(id => map.getLayer(id));
  if (is3d) {
    for (const id of ["voiv-extrude", "pow-extrude", "dach-granice", "moje-dach"])
      if (map.getLayer(id) && nazwy) map.moveLayer(id, nazwy);
  } else {
    if (pow) map.moveLayer("pow-extrude", "pow-line");
    map.moveLayer("voiv-extrude", pow ? "pow-dotyk" : "voiv-line");
  }
}
/* Nazwa „województwo lubelskie” na mapie powiatów leżała na bryle JEDNEGO powiatu i myliła
   (user 18.12.2026: jakby ta bryła była województwem albo całe miało jej kolor). Przy podziale
   na powiaty polskie województwa podpisujemy tylko na widoku ogólnym (zoom < NAZWY_WOJ_DO_ZOOMU);
   nazwy obwodów UA/BY zostają. Pole `name` w kaflach to „województwo …” (sprawdzone 18.12). */
const NAZWY_WOJ_DO_ZOOMU = 6;
let filtrNazwWoj;               // oryginalny filtr warstwy place_state (czytelneNazwyMapy)
function nazwyWojewodztw(pow) {
  if (filtrNazwWoj === undefined || !map.getLayer("place_state")) return;
  const f = pow ? ["all", ...(filtrNazwWoj ? [filtrNazwWoj] : []), ["any", ["<", ["zoom"], NAZWY_WOJ_DO_ZOOMU],
    ["!", ["in", "województwo", ["get", "name"]]]]] : filtrNazwWoj;
  if (JSON.stringify(map.getFilter("place_state")) !== JSON.stringify(f)) map.setFilter("place_state", f);
}
/* Obrys MOICH powiatów (albo mojego województwa) na DACHU bryły — zgłoszenie usera 18.12.2026.
   Obrys był linią na ziemi, a bryły mają po kilkadziesiąt km wysokości i są półprzezroczyste:
   w pochyleniu linia biegła u podstawy, prześwitywała przez ściany i wyglądała na przesuniętą
   względem bryły. MapLibre nie rysuje linii na wysokości, więc w 3D obrys to cienka taśma
   (fill-extrusion) wzdłuż granicy, od dachu bryły do OBRYS_DACH_M wyżej. Szerokość taśmy
   liczona z bieżącego przybliżenia (OBRYS_DACH_PX na ekranie), przeliczana po zmianie zoomu. */
const OBRYS_KOLOR = "#8ec0ff";
// 2,6 px było za grube (user 18.12.2026 wybrał 1,0); od kiedy obrys ma każdy powiat, mój jest o ton grubszy
/* Moje miejsca z daleka cieniej (user 21.12.2026: przy oddaleniu ramki kilku powiatów zlewały się w plamę,
   z bliska wyglądały dobrze). Pełna grubość od przybliżenia 7,5; klasyczny wygląd bez zmian. */
const OBRYS_DACH_PX = 1.7, OBRYS_ZOOM = [4.6, 0.7, 6.2, 1.05, 7.5, OBRYS_DACH_PX];
const obrysDachPx = (z) => nowaMapa ? wgZoomu(OBRYS_ZOOM, z) : OBRYS_DACH_PX;
const wgZoomu = ([z1, a, z2, b, z3, c], z) => z <= z1 ? a : z >= z3 ? c
  : z < z2 ? a + (b - a) * (z - z1) / (z2 - z1) : b + (c - b) * (z - z2) / (z3 - z2);
// ta sama zasada dla obrysu na ziemi (2D): linia i jej poświata
const obrysLinia = () => nowaMapa ? ["interpolate", ["linear"], ["zoom"], 4.6, 0.8, 6.2, 1.2, 7.5, 2] : 2;
const obrysPoswiata = () => nowaMapa ? ["interpolate", ["linear"], ["zoom"], 4.6, 1.6, 6.2, 3, 7.5, 6] : 6;
const OBRYS_DACH_M = 60;
let obrysDachKlucz = "";
/* Odcinki granicy: [[a, b], …] ze wszystkich pierścieni wielokąta. Granice są stałe — w pamięci. */
const odcinkiPamiec = new Map();
function odcinkiGeom(geom) {
  const polys = geom?.type === "Polygon" ? [geom.coordinates] : geom?.type === "MultiPolygon" ? geom.coordinates : [];
  const out = [];
  for (const poly of polys) for (const ring of poly)
    for (let i = 0; i + 1 < ring.length; i++) out.push([ring[i], ring[i + 1]]);
  return out;
}
function odcinkiZPamieci(klucz, geom) {
  if (!odcinkiPamiec.has(klucz)) odcinkiPamiec.set(klucz, odcinkiGeom(geom));
  return odcinkiPamiec.get(klucz);
}
/* Granica województwa pocięta na powiaty: {brzeg: {TERYT: odcinki}, styki: [{p, t: [TERYT…]}]}.
   Plik granic powiatów jest spójny (lubelskie: 1000 odcinków wspólnych dla dwóch powiatów,
   539 na granicy województwa) — odcinek, który w województwie ma tylko jeden powiat, leży na
   jego granicy. Styki = punkty, w których granica przechodzi z jednego powiatu na drugi. */
function brzegWojewodztwa(v) {
  const kl = "brzeg:" + v;
  if (odcinkiPamiec.has(kl)) return odcinkiPamiec.get(kl);
  const pk = (a) => a[0].toFixed(5) + "," + a[1].toFixed(5);
  const ok = (a, b) => { const p = pk(a), q = pk(b); return p < q ? p + "|" + q : q + "|" + p; };
  const pow = (powGeo?.features || []).filter(f => f.properties.w === v);
  const ile = new Map();
  for (const f of pow) for (const [a, b] of odcinkiZPamieci("p:" + f.properties.t, f.geometry))
    ile.set(ok(a, b), (ile.get(ok(a, b)) || 0) + 1);
  const brzeg = {}, wezly = new Map();
  for (const f of pow) {
    const t = f.properties.t;
    for (const [a, b] of odcinkiZPamieci("p:" + t, f.geometry)) {
      if (ile.get(ok(a, b)) !== 1) continue;
      (brzeg[t] = brzeg[t] || []).push([a, b]);
      for (const x of [a, b]) { const kx = pk(x); if (!wezly.has(kx)) wezly.set(kx, { p: x, t: new Set() }); wezly.get(kx).t.add(t); }
    }
  }
  const wynik = { brzeg, styki: [...wezly.values()].filter(w => w.t.size > 1).map(w => ({ p: w.p, t: [...w.t] })) };
  odcinkiPamiec.set(kl, wynik);
  return wynik;
}
function tasmaOdcinkow(odcinki, hw) {
  const out = [];
  for (const [[x1, y1], [x2, y2]] of odcinki) {
    const kx = 111320 * Math.cos((y1 + y2) / 2 * Math.PI / 180), ky = 110540;   // m na stopień
    const dx = (x2 - x1) * kx, dy = (y2 - y1) * ky, L = Math.hypot(dx, dy);
    if (!L) continue;
    const ux = dx / L, uy = dy / L;
    const ex = ux * hw / kx, ey = uy * hw / ky;      // wydłużenie odcinka: domyka styki
    const nx = -uy * hw / kx, ny = ux * hw / ky;     // pół szerokości w poprzek
    const a = [x1 - ex, y1 - ey], b = [x2 + ex, y2 + ey];
    out.push([[[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny],
               [a[0] - nx, a[1] - ny], [a[0] + nx, a[1] + ny]]]);
  }
  return { type: "MultiPolygon", coordinates: out };
}
function tasmaObrysu(geom, hw) { return tasmaOdcinkow(odcinkiGeom(geom), hw); }
/* Pionowy słupek w punkcie styku dwóch dachów o różnej wysokości — obrys bez przerwy na schodku. */
function slupekObrysu([x, y], hw) {
  const dx = hw / (111320 * Math.cos(y * Math.PI / 180)), dy = hw / 110540;
  return { type: "MultiPolygon", coordinates: [[[[x - dx, y - dy], [x + dx, y - dy], [x + dx, y + dy], [x - dx, y + dy], [x - dx, y - dy]]]] };
}
const wysPowiatu = (t) => (Number((powStanyMapy.get(t) || "0").split("|")[0]) || 0) * POW_M_NA_PKT;
/* Co narysować na dachach: [{k, h (dach, m), g? (wierzch słupka), odcinki | slupek}]. Pusto w 2D.
   Wysokość z tego samego stanu co bryły: powStanyMapy („pkt|poziom”) i stanyMapy.voiv. */
function obrysyNaDachu() {
  if (!is3d) return [];
  const pow = mapaPowiatow() && !!map.getLayer("pow-extrude");
  const moje = pow && IS_APP && typeof powiatyDoTematow === "function" ? powiatyDoTematow() : [];
  if (moje.length)
    return moje.map(t => powCecha(t) && { k: t, h: wysPowiatu(t), odcinki: odcinkiZPamieci("p:" + t, powCecha(t).geometry) })
      .filter(Boolean);
  const v = myVoiv();
  if (!v) return [];
  if (pow) {
    // województwo przy podziale na powiaty: każdy kawałek granicy na dachu swojego powiatu
    const { brzeg, styki } = brzegWojewodztwa(v);
    const out = Object.entries(brzeg).map(([t, odcinki]) => ({ k: t, h: wysPowiatu(t), odcinki }));
    styki.forEach((s, i) => {
      const hs = s.t.map(wysPowiatu), lo = Math.min(...hs), hi = Math.max(...hs);
      if (hi - lo > 1) out.push({ k: "s" + i, h: lo, g: hi + OBRYS_DACH_M, slupek: s.p });
    });
    return out;
  }
  const f = voivGeo?.features?.find(x => x.properties.nazwa === v);
  if (!f) return [];
  let st = {};
  try { st = JSON.parse(stanyMapy.voiv.get(v) || "{}"); } catch {}
  return [{ k: v, h: (Number(st.score) || 0) * (st.spill ? 7000 : 16000), odcinki: odcinkiZPamieci("w:" + v, f.geometry) }];
}
/* Granice na dachach (nowy wygląd, 3D): sąsiednie powiaty o tej samej wysokości i kolorze
   zlewały się w jedną plamę. Każda granica jest rysowana raz, na WYŻSZYM z dwóch dachów.
   Jeden jasny kolor dla wszystkich obrysów na dachach (user 18.12.2026: ciemne wewnątrz
   i jasne na brzegu wyglądały niespójnie); moje miejsca wyróżnia grubość. Zwraca [{h, lvl, odcinki}], pogrupowane — mało obiektów. */
const DACH_GRANICA_PX = 1.0, DACH_GRANICA_M = 40;      // niżej niż obrys moich miejsc (OBRYS_DACH_M)
/* Przy oddalonej mapie powiat ma kilkanaście pikseli i obrysy o stałej grubości zlewały się
   w jasną plamę na pół Polski (19.12.2026, wąski telefon zaraz po starcie). Od DACH_Z_PELNY w dół
   są coraz cieńsze i spokojniejsze; z bliska bez zmian. */
const DACH_Z_PELNY = 6.2, DACH_Z_BLADY = 4.6, DACH_ZOOM = [DACH_Z_BLADY, 0.45, DACH_Z_PELNY, 0.7, 7.5, DACH_GRANICA_PX];
const DACH_KOLOR_DALEKO = { high: "#cf93ab", elevated: "#d2bb8c", none: "#5577ae" };
// z bliska: spokojne powiaty ciemniejszą linią, żółte i czerwone pełną (uwagi czytelników 21.12.2026: granice za mocno w oczy)
const DACH_KOLOR_SPOKOJNY = "#6388c4";
// nie cieniej niż piksel ekranu — taśma jest bryłą bez wygładzania i cieńsza by się rwała
const dachGranicaPx = (z) => Math.max(wgZoomu(DACH_ZOOM, z), Math.min(DACH_GRANICA_PX, 1.1 / (window.devicePixelRatio || 1)));
let krawedziePamiec = new Map();
function krawedzieWspolne(rodzaj, cechy, pole) {
  if (krawedziePamiec.has(rodzaj)) return krawedziePamiec.get(rodzaj);
  const pk = (a) => a[0].toFixed(5) + "," + a[1].toFixed(5), m = new Map();
  for (const f of cechy) for (const o of odcinkiZPamieci(rodzaj + ":" + f.properties[pole], f.geometry)) {
    const p = pk(o[0]), q = pk(o[1]), k = p < q ? p + "|" + q : q + "|" + p, w = m.get(k);
    if (w) w.kto.push(f.properties[pole]); else m.set(k, { o, kto: [f.properties[pole]] });
  }
  const wynik = [...m.values()];
  krawedziePamiec.set(rodzaj, wynik);
  return wynik;
}
function graniceNaDachach() {
  if (!nowaMapa || !is3d) return [];
  const pow = mapaPowiatow() && !!map.getLayer("pow-extrude"), stan = new Map();
  if (pow) for (const [t, k] of powStanyMapy) { const [pkt, lvl] = k.split("|"); if (Number(pkt) > 0) stan.set(t, { h: Number(pkt) * POW_M_NA_PKT, lvl }); }
  else for (const [v, k] of stanyMapy.voiv) {
    let s = {}; try { s = JSON.parse(k); } catch {}
    if (Number(s.score) > 0) stan.set(v, { h: Number(s.score) * (s.spill ? 7000 : 16000), lvl: s.level || "none" });
  }
  if (!stan.size) return [];
  const grupy = new Map();
  for (const { o, kto } of krawedzieWspolne(pow ? "p" : "w", (pow ? powGeo : voivGeo)?.features || [], pow ? "t" : "nazwa")) {
    const s = kto.map(x => stan.get(x)).filter(Boolean).sort((a, b) => b.h - a.h)[0];
    if (!s) continue;
    const k = Math.round(s.h) + "|" + s.lvl;
    if (!grupy.has(k)) grupy.set(k, { h: Math.round(s.h), lvl: s.lvl, odcinki: [] });
    grupy.get(k).odcinki.push(o);
  }
  return [...grupy.values()];
}
let graniceDachKlucz = "";
function odswiezGraniceNaDachach(mpp) {
  const src = map.getSource("dach-granice");
  if (!src) return;
  const hw = Math.max(30, Math.round(dachGranicaPx(map.getZoom()) / 2 * mpp / 30) * 30);
  const pow = mapaPowiatow(), klucz = JSON.stringify([is3d, pow, hw, pow ? [...powStanyMapy] : [...stanyMapy.voiv]]);
  if (klucz === graniceDachKlucz) return;
  graniceDachKlucz = klucz;
  src.setData({ type: "FeatureCollection", features: graniceNaDachach().map(g =>
    ({ type: "Feature", properties: { h: g.h, lvl: g.lvl }, geometry: tasmaOdcinkow(g.odcinki, hw) })) });
}
function odswiezObrysNaDachu() {
  if (!mapReady || !map.getSource("moje-dach")) return;
  const cele = obrysyNaDachu();
  const mpp = 40075016.686 * Math.cos(map.getCenter().lat * Math.PI / 180) / (512 * 2 ** map.getZoom());
  odswiezGraniceNaDachach(mpp);
  const hw = Math.max(25, Math.round(obrysDachPx(map.getZoom()) / 2 * mpp / 25) * 25);   // m; zaokrąglone — mniej przebudów
  const klucz = JSON.stringify([cele.map(c => [c.k, Math.round(c.h), Math.round(c.g || 0)]), hw]);
  if (klucz === obrysDachKlucz) return;     // wołane przy każdym stanie — przebudowa tylko po zmianie
  obrysDachKlucz = klucz;
  map.getSource("moje-dach").setData({ type: "FeatureCollection", features: cele.map(c =>
    ({ type: "Feature", properties: { k: c.k, h: Math.round(c.h), ...(c.g ? { g: Math.round(c.g) } : {}) },
       geometry: c.slupek ? slupekObrysu(c.slupek, hw) : tasmaOdcinkow(c.odcinki, hw) })) });
}
let granicePowiatow = null, granicePowiatowObietnica = null;
function wczytajGranicePowiatow() {
  if (!IS_APP || !Powiaty) return Promise.resolve(null);
  if (!granicePowiatowObietnica)
    granicePowiatowObietnica = fetch("assets/powiaty-telefon-v1.json")
      .then(r => r.ok ? r.json() : null)
      .then(d => (granicePowiatow = d ? Powiaty.przygotuj(d) : null))
      .catch(() => { granicePowiatowObietnica = null; return null; });   // następna próba przy kolejnej synchronizacji
  return granicePowiatowObietnica;
}
/* Powiaty miejsc z włączonymi alarmami (TERYT). Pusta lista — bez wczytanych granic albo
   gdy choć jedno miejsce z alarmami nie ma dokładnej lokalizacji (decyzja usera 19.11.2026:
   powiatu nie zgadujemy i nie podpinamy całego województwa). Warstwa natywna zostaje
   wtedy na województwach, więc żadne miejsce nie traci alarmów. */
function powiatyDoTematow() {
  return granicePowiatow && Powiaty ? Powiaty.powiatyMiejsc(granicePowiatow, savedPlaces) : [];
}
/* „powiat świdnicki” / „Świdnicki County” / „Свідницький повіт” — miasto na prawach
   powiatu („Lublin”) bez dopisku. Przymiotnik zostaje polski, jak nazwy na mapie. */
function nazwaPowiatu(terc) {
  if (!granicePowiatow || !Powiaty) return terc;
  const k = Powiaty.nazwaKrotka(granicePowiatow, terc);
  if (/^[A-ZĄĆĘŁŃÓŚŹŻ]/.test(k)) return k;
  return UI.t(`powiat ${k}`, `${k} county`, `повіт ${k}`);
}
/* Wiersz w Alarmach i zgodach, gdy serwer przełączył na powiaty, a telefon został przy
   województwach, bo któreś miejsce z alarmami nie ma dokładnej lokalizacji. */
function liniaBezPowiatu(lang = UI.lang) {
  if (torTematow() !== "pow" || !granicePowiatow || !Powiaty || alertsOff()) return "";
  const brak = Powiaty.planPowiatow(granicePowiatow, savedPlaces).bezPowiatu;
  if (!brak.length) return "";
  const T = (pl, en, uk) => lang === "pl" ? pl : lang === "uk" ? uk : en;
  const nazwy = brak.map(m => esc(m.name)).join(", ");
  const przycisk = `<button type="button" class="chip" data-akcja="wybierz-powiat" data-miejsce="${esc(brak[0].id || "")}">`
    + T("Wybierz powiat", "Choose a county", "Вибрати повіт") + "</button>";
  return T(`Alarmy dla powiatów czekają na powiat miejsc: ${nazwy}. Do tego czasu telefon dostaje alarmy dla województw. Powiat wybiera się w Moich miejscach (albo wystarczy jednorazowa lokalizacja).`,
    `County alerts are waiting for the county of: ${nazwy}. Until then this phone gets province alerts. The county is chosen in My places (a one-time location also works).`,
    `Тривоги для повітів чекають на повіт місць: ${nazwy}. Доти телефон отримує тривоги для воєводств. Повіт вибирається в Моїх місцях (або достатньо одноразового місцеперебування).`) + " " + przycisk;
}
/* „Wybierz powiat” z wiersza w Ustawieniach: Moje miejsca na pierwszym miejscu bez powiatu. */
document.addEventListener("click", e => {
  const b = e.target?.closest?.('[data-akcja="wybierz-powiat"]');
  if (!b) return;
  dlg.close(); openPlaces();
  const cel = savedPlaces.find(p => p.id === b.dataset.miejsce);
  if (cel) fillPlace(cel);
  wczytajGranicePowiatow().then(() => { renderPlacePowiat(); placeEl("place-powiat")?.focus(); }).catch(() => {});
});
/* Pole `tematy` ze stanu serwera. Tylko wyraźne „pow” albo „woj” cokolwiek zmienia. */
function applyTematy(t) {
  if (!IS_APP || (t !== "pow" && t !== "woj") || t === torTematow()) return;
  try { localStorage.setItem(TEMATY_KEY, t); } catch {}
  wczytajGranicePowiatow().then(() => syncObservedRegions({ tylkoPoZmianie: true })).catch(() => {});
}
let voivGeo = null;   // GeoJSON województw (do GPS → województwo i do centrowania)

/* widok startowy: cała Polska + zachodnia Ukraina (kierunek nadlotu) */
const FIT_VIEW = { center: [23.2, 50.7], zoom: 5.75 };
/* Widok startowy = Polska i CAŁA Ukraina. Ramka geograficzna zamiast sztywnego
   przybliżenia: na wąskim telefonie zoom 5.75 pokazywał pół Europy, a na tablecie
   ucinał wschód Ukrainy. `fitBounds` dopasowuje kadr do rozmiaru ekranu, więc
   „cała PL" zawsze wraca dokładnie do tego, co widać po uruchomieniu. */
const FIT_BOUNDS = [[14.0, 44.2], [40.4, 55.1]];
const FIT_PAD = 18;

let state = null;          // ostatni stan z backendu
let threatsReceivedAt = 0; // do dead-reckoningu
let map, mapReady = false;
/* Widok 2D/3D zapamiętany na urządzeniu (22.09.2026): część osób woli 2D i musiała
   przełączać go przy każdym uruchomieniu. Domyślnie 3D, jak dotąd. */
let is3d = (() => {
  try { const v = localStorage.getItem("straznik_widok"); if (v === "2d" || v === "3d") return v === "3d"; } catch {}
  return !LEKKI;   // bez własnego wyboru: lekki tryb płaski, zwykły 3D
})();
/* Bryły mają wysokość tylko w 3D (zgłoszenie użytkownika 17.12.2026). Do tej pory
   przycisk 2D kładł jedynie kamerę pionowo, a bryły województw i powiatów stały dalej
   na wysokości punktów: 16 km na punkt, czyli przy 6 pkt ok. 100 km — więcej, niż
   wynosi wysokość kamery przy dużym przybliżeniu. Wierzch takiej bryły rzutował się
   powiększony i odsunięty od środka ekranu, więc kolor „zachodził" na sąsiednie
   obszary i pływał przy przesuwaniu mapy, najmocniej na granicach przy zbliżeniu.
   W 2D wysokość i podstawa to 0: zostaje płaskie wypełnienie w prawdziwych granicach. */
function wysBryly(id) {
  if (!is3d) return 0;
  const pkt = ["coalesce", ["feature-state", "score"], 0];
  if (id === "voiv-extrude")
    return ["*", pkt, ["case", ["boolean", ["feature-state", "spill"], false], 7000, 16000]];
  if (id === "pow-extrude") return ["*", pkt, POW_M_NA_PKT];
  return ["get", "topM"];   // strefy-3d: strefa na swoim pułapie
}
function podstawaBryly(id) { return is3d && id === "strefy-3d" ? ["get", "baseM"] : 0; }
const BRYLY = ["voiv-extrude", "pow-extrude", "strefy-3d"];
function ustawWysokosciBryl() {
  if (!map) return;
  for (const id of BRYLY) {
    if (!map.getLayer(id)) continue;
    map.setPaintProperty(id, "fill-extrusion-height", wysBryly(id));
    map.setPaintProperty(id, "fill-extrusion-base", podstawaBryly(id));
    if (nowaMapa && id !== "strefy-3d") map.setPaintProperty(id, "fill-extrusion-opacity", kryciePelnychBryl());
  }
}

/* ── połączenie z backendem ──────────────────────────────────────────────── */
const connBadge = document.getElementById("conn-badge");
/* Odpytywanie zamiast gniazda (20.09.2026, po analizie hostingu). Do 1.7.62 każdy
   telefon trzymał WebSocket do naszego serwera — przy 530 telefonach to 530 gniazd
   w jednym procesie, a zużycie rosło liniowo z liczbą ludzi. Teraz pytamy o
   /api/state z nagłówkiem If-None-Match: gdy nic się nie zmieniło, odpowiada
   Cloudflare ze swojego brzegu („304", kilkaset bajtów) i nasz serwer o tym pytaniu
   nawet nie wie. Do origin idzie najwyżej jedna kopia stanu na 2 s na centrum danych,
   niezależnie od tego, czy patrzy 500 osób, czy 50 000.

   Stan zmienia się średnio co 17 s (pomiar 20.09.2026), więc pytanie co 2–5 s nie
   gubi niczego, a właściwy alarm przy zamkniętej aplikacji i tak idzie powiadomieniem
   push. Serwer nadal obsługuje WebSocket dla starszych wersji aplikacji. */
const POLL_ALARM_MS = 2000;     // trwa alarm — patrzymy uważniej
const POLL_ACTIVE_MS = 5000;    // gdziekolwiek w kraju podniesiony poziom
/* Pełna cisza w całym kraju. Pomiar z 27.09.2026: taki stan trwa ~93,5% czasu,
   a ticki serwera przychodzą wtedy co ~16 s — pytanie co 5 s nic nie wnosiło.
   W szczycie ticki idą co 2 s i wtedy rzadsze pytanie wprost dzieli ruch, ale
   wtedy i tak jesteśmy na jednym z dwóch szybszych poziomów. */
const POLL_CALM_MS = 15000;
const POLL_BUSY_MS = 10000;     // serwer prosi o przerwę (503)
const POLL_LOST_MS = 12000;     // tyle bez odpowiedzi = pokazujemy „brak połączenia"
const POLL_EDGE_FAILS_BADGE = 3; // tyle odmów brzegu Cloudflare z rzędu = komunikat „duży ruch"
let pollTimer = null, pollVer = null, pollEtag = null, pollBusyFlag = false, pollEdgeFails = 0;
let pollInFlight = false, pollLastOk = 0;
/* Część pomocnicza stanu: samoloty ADS-B i stan źródeł. Zmienia się wolniej niż
   reszta (pomiar 27.09.2026: na 11 ticków `adsb` zmieniło się 4 razy, `health`
   ani razu), więc serwer podaje ją osobno, a część główna niesie jej odcisk
   `aux_v`. Dobieramy ją tylko wtedy, gdy odcisk się zmienił.
   Gdy serwer jest starszy i nie zna podziału, `aux_v` nie przychodzi — wtedy
   pełny stan ma te sekcje w środku i nie pytamy o nic więcej. */
let auxDane = null, auxWersja = null, ostatniaGlowna = null;

function zlozStan(glowna) {
  // Serwer BEZ podziału (starszy writer w trakcie wdrożenia, wycofanie wydania)
  // przysyła pełny stan razem z adsb i health. Nałożenie na niego zapamiętanej
  // części pomocniczej zamroziłoby samoloty na ostatnio pobranej pozycji — i nikt
  // by tego nie zgłosił, bo mapa wyglądałaby normalnie. Wtedy zapamiętaną część
  // wyrzucamy i bierzemy to, co przyszło.
  if (glowna && glowna.adsb) { auxDane = null; auxWersja = null; return glowna; }
  return auxDane ? { ...glowna, ...auxDane } : glowna;
}

async function pobierzAux(wersja) {
  const base = apiBase(); if (!base) return;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const r = await fetch(base + "/api/state?part=aux", { cache: "no-store", signal: ctrl.signal });
    clearTimeout(timer);
    if (!r.ok) return;
    const d = await r.json();
    if (!d || typeof d !== "object" || !d.adsb) return;   // nie nadpisujemy dobrych danych śmieciem
    auxDane = d; auxWersja = wersja;
    if (ostatniaGlowna) applyState(zlozStan(ostatniaGlowna));
  } catch {}
}
/* Krótkie zerwanie (przejazd tunelem, zmiana sieci) trwa sekundy i wracało samo,
   a komunikat zdążył mignąć i straszył. Pokazujemy go dopiero, gdy połączenia nie
   ma dłużej niż CONN_LOST_DELAY_MS. */
const CONN_LOST_DELAY_MS = 6000;
let connLostTimer = null;
function showConnLost() {
  if (connLostTimer || !connBadge.classList.contains("hidden")) return;
  connLostTimer = setTimeout(() => {
    connLostTimer = null;
    /* Przegląd UI 14.10.2026: przy zerwanym połączeniu stare dane wyglądały na
       świeże — baner województwa, zielone diody. Plakietka mówi teraz, od kiedy
       są dane, a klasa dane-stare przygasza baner i diody (style.css). */
    const zKiedy = threatsReceivedAt
      ? new Date(threatsReceivedAt).toLocaleTimeString(UI.t("pl-PL", "en-GB", "uk-UA"), { hour: "2-digit", minute: "2-digit" }) : "";
    connBadge.textContent = zKiedy
      ? UI.t(`brak połączenia — dane z ${zKiedy}, mogą być nieaktualne; ponawiam…`, `no connection — data from ${zKiedy}, may be out of date; retrying…`, `немає з'єднання — дані з ${zKiedy}, можуть бути застарілими; повторюю…`)
      : UI.t("brak połączenia z serwerem — ponawiam…", "server connection lost — retrying…", "немає зв'язку із сервером — повторюю…");
    connBadge.classList.remove("hidden");
    document.body.classList.add("dane-stare");
    powiedz(a11yInfo, connBadge.textContent);
  }, CONN_LOST_DELAY_MS);
}
function clearConnLostTimer() { clearTimeout(connLostTimer); connLostTimer = null; }
function showBusyPolling() {
  clearConnLostTimer();
  // Nie „odświeżana co kilka sekund” — przy 503 nowe dane NIE przychodzą (przegląd UI 14.10).
  connBadge.textContent = UI.t("duży ruch na serwerze — dane mogą być opóźnione; ponawiam…", "heavy server traffic — data may be delayed; retrying…", "великий трафік на сервері — дані можуть запізнюватися; повторюю…");
  connBadge.classList.remove("hidden");
}

let standalone = false;
async function connect() {
  const savedApi = localStorage.getItem("straznik_api");
  if (savedApi && !validBackendUrl(savedApi)) {
    connBadge.textContent = UI.t("Serwer zablokowany — wymagany HTTPS. Otwórz ustawienia.", "Server blocked — HTTPS required. Open settings.", "Сервер заблоковано — потрібен HTTPS. Відкрийте налаштування.");
    connBadge.classList.remove("hidden");
    connBadge.onclick = () => openSettings();
    connBadge.style.cursor = "pointer";
    return; // Preserve settings; never silently replace the user's server.
  }
  const base = apiBase();
  if (!base) return startStandalone();   // brak adresu ⇒ od razu wbudowany silnik
  // Sonda startowa: czy serwer odpowiada? Zamiast wisieć na „łączenie…", gdy
  // backend jest niedostępny w chwili otwarcia, schodzimy na WBUDOWANY silnik —
  // apka działa zawsze. Decyzja zapada RAZ na starcie (silnika nie da się
  // czysto zatrzymać, więc nie przełączamy trybu w locie).
  //
  // KILKA prób, nie jedna: na telefonie tuż po otwarciu radio/DNS/tunel bywają
  // jeszcze niegotowe (wybudzanie, powrót danych mobilnych), a pojedyncza sonda
  // 4 s za często spadała na tryb wbudowany — a wtedy historia to lokalne migawki
  // z dziurami/skokami (zapisywane tylko gdy apka działa). Dajemy 4 próby z
  // narastającą przerwą; przy prawdziwie martwym serwerze i tak schodzimy na
  // wbudowany, tylko po ~kilkunastu sekundach zamiast po czterech.
  connBadge.textContent = UI.t("łączenie…", "connecting…", "з’єднання…"); connBadge.classList.remove("hidden");
  for (let attempt = 1; attempt <= 4; attempt++) {
    if (await probeBackend(base)) return startPolling();
    if (attempt < 4) await new Promise(r => setTimeout(r, attempt * 1500));
  }
  console.warn("Strażnik: serwer niedostępny po kilku próbach — tryb wbudowany (standalone).");
  startStandalone();
}

function startStandalone() {
  // WBUDOWANY silnik: telefon/przeglądarka sam pobiera dane i liczy fuzję (engine.js).
  standalone = true;
  // Audyt C2: tryb awaryjny musi być widoczny — bez serwera nie ma pushy FCM,
  // a silnik powiadamia tylko przy otwartej aplikacji. Wcześniej znacznik znikał.
  connBadge.textContent = UI.t("tryb awaryjny — serwer niedostępny, bez alarmów przy zamkniętej aplikacji", "emergency mode — server unavailable, no alerts while the app is closed", "аварійний режим — сервер недоступний, без тривог при закритому застосунку");
  setTimeout(() => powiedz(a11yInfo, connBadge.textContent), 0);
  connBadge.style.cursor = "pointer";
  connBadge.onclick = () => showSources();
  connBadge.classList.remove("hidden");
  Engine.start(applyState);
  // Odzysk: jeśli poszliśmy w standalone mimo ZNANEGO adresu serwera (np. brak
  // sieci w chwili otwarcia, a wróciła chwilę później), w tle sprawdzamy, czy
  // serwer wrócił — i wracamy na niego SAMI, bez pytania użytkownika.
  const base = apiBase();
  if (base) scheduleStandaloneRecovery(base);
}

let _recoverTimer = null;
function scheduleStandaloneRecovery(base) {
  if (_recoverTimer) return;
  _recoverTimer = setInterval(async () => {
    if (!(await pingBackend(base))) return;
    // Podczas trwającego alarmu nie przełączamy trybu — użytkownik ma wtedy na
    // ekranie sygnał, którego nie wolno przerwać; spróbujemy przy następnym obiegu.
    if (!document.getElementById("alarm-overlay")?.classList.contains("hidden")) return;
    clearInterval(_recoverTimer); _recoverTimer = null;
    switchToBackend(base);
  }, 60000);
}

/* Powrót ze SILNIKA WBUDOWANEGO na serwer w locie — bez przeładowania apki.
   Silnik da się teraz czysto zatrzymać (Engine.stop gasi interwały i gniazdo
   Neptuna), więc nie ma ryzyka dwóch źródeł stanu naraz ani podwójnego
   odpytywania źródeł. Historia zaczyta się z serwera przy wejściu w tryb
   przeglądania (seedBundle), więc nic nie tracimy. */
function switchToBackend(base) {
  try { Engine.stop(); } catch (e) { console.warn("Engine.stop:", e); }
  standalone = false;
  srvSnaps = []; srvSigs = []; srvAdsbEvents = []; srvSeeded = false;
  connBadge.style.cursor = "";
  connBadge.onclick = null;
  connBadge.textContent = UI.t("łączenie…", "connecting…", "з’єднання…");
  connBadge.classList.remove("hidden");
  startPolling();      // natychmiast pokaż stan z serwera
}

/* Lekki ping serwera do odzysku ze standalone: sam sprawdza dostępność
   (bez applyState — silnik wbudowany trzyma stan, dopóki użytkownik nie połączy). */
async function pingBackend(base) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    const r = await fetch(base + "/api/health", { signal: ctrl.signal, cache: "no-store" });
    clearTimeout(timer);
    return r.ok;
  } catch { return false; }
}

/* jednorazowa sonda serwera z limitem czasu; przy sukcesie od razu pokazuje stan */
async function probeBackend(base) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    const r = await fetch(base + "/api/state", { signal: ctrl.signal, cache: "no-store" });
    clearTimeout(timer);
    if (r.ok) {
      const d = await r.json();
      // pełny stan ma obie części — bierzemy z niego świeże `adsb`/`health`,
      // żeby późniejsze scalanie nie podłożyło starszych; odcisk zerujemy,
      // więc pierwszy tick części głównej dobierze aktualną wersję
      if (d && d.adsb) { auxDane = { adsb: d.adsb, health: d.health }; auxWersja = null; }
      applyState(d);
      return true;
    }
  } catch {}
  return false;
}

/* Odpytywanie: jedno zapytanie naraz, odstęp zależny od sytuacji. Zwrot 304 znaczy
   „nic nowego" i kosztuje kilkaset bajtów; 503 to prośba serwera o przerwę. */
function pollDelay() {
  if (pollBusyFlag) return POLL_BUSY_MS;
  const voivs = state?.fusion?.voivodeships || {};
  const mine = myVoiv();
  const alarm = (mine && voivs[mine]?.alert_level && voivs[mine].alert_level !== "none")
    || Object.values(voivs).some(v => v.alert_level === "high");
  if (alarm) return POLL_ALARM_MS;
  // cokolwiek podniesionego gdziekolwiek w Polsce = zostajemy przy dotychczasowym
  // tempie; zwalniamy wyłącznie, gdy cały kraj jest spokojny
  const cos = Object.values(voivs).some(v => v.alert_level && v.alert_level !== "none");
  return cos ? POLL_ACTIVE_MS : POLL_CALM_MS;
}

function schedulePoll(delay) {
  clearTimeout(pollTimer);
  if (standalone) return;
  pollTimer = setTimeout(pollState, delay ?? pollDelay());
}

async function pollState() {
  if (standalone || pollInFlight) return;
  const base = apiBase(); if (!base) return;
  // W tle system i tak zamraża stronę; po powrocie pytamy od razu (visibilitychange).
  if (document.hidden) return schedulePoll(POLL_CALM_MS);
  pollInFlight = true;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    // Wersję stanu (`fusion.ts`) niesiemy w adresie, a nie w nagłówku warunkowym:
    // w aplikacji zapytania idą przez warstwę natywną Capacitora, która gubi
    // semantykę „304" — 20.09.2026 migał wtedy komunikat o braku połączenia, choć
    // dane płynęły. Serwer odpowiada wtedy dwudziestoma bajtami „nic nowego",
    // a Cloudflare trzyma tę odpowiedź na brzegu pod kluczem z wersją.
    // no-store: Cloudflare nadpisywał max-age=2 na 4 h i przeglądarka podawała stan
    // sprzed kilkunastu minut — obiekty skakały (15.09.2026).
    // Dwie drogi do tej samej odpowiedzi „nic nowego", bo każda działa gdzie indziej:
    // parametr v rozumie nasz serwer (i Cloudflare, gdy klucz cache obejmuje parametry),
    // a nagłówek If-None-Match obsługuje sam brzeg Cloudflare, oddając 304 bez pytania nas.
    // Kolejność parametrów jest stała (`part`, potem `v`), bo Cloudflare traktuje
    // każdy inny zapis adresu jako osobny wpis w pamięci brzegu.
    const kanoniczny = base + "/api/state?part=main";
    const adres = kanoniczny + (pollVer ? "&v=" + encodeURIComponent(pollVer) : "");
    const opcje = {
      cache: "no-store", signal: ctrl.signal,
      headers: pollEtag ? { "If-None-Match": pollEtag } : undefined,
    };
    let r = await fetch(adres, opcje);
    let odmowa = r.status === 503 ? await odmowaSerwera(r) : false;
    if (r.status === 503 && !odmowa && pollVer) {
      // Błąd brzegu Cloudflare, nie nasz serwer (pomiar 04.12.2026: 1200 „Cache
      // connection limit”, 272 tys. odpowiedzi w dobę nalotu). Przy alarmie wersja
      // stanu zmienia się co kilka sekund, każda nowa wersja to nowy klucz `v=`, którego
      // brzeg jeszcze nie ma — tysiące telefonów czeka w kolejce na jedno pobranie
      // z naszego serwera, a nadmiar dostaje 503. Adres bez wersji leży na brzegu
      // zawsze (stale-while-revalidate), więc pytamy o niego od razu, bez przerwy.
      r = await fetch(kanoniczny, opcje);
      odmowa = r.status === 503 ? await odmowaSerwera(r) : false;
    }
    clearTimeout(timer);
    if (r.status === 503 && odmowa) {          // nasz serwer zrzuca ruch (load_guard)
      pollBusyFlag = true;
      showBusyPolling();
    } else if (r.status === 503) {
      // brzeg odmówił także adresu bez wersji; pojedyncza czkawka nie zasługuje na
      // komunikat — pokazujemy go dopiero po kilku takich odmowach z rzędu
      if (++pollEdgeFails >= POLL_EDGE_FAILS_BADGE) { pollBusyFlag = true; showBusyPolling(); }
    } else if (r.status === 304) {             // brzeg Cloudflare: nic nowego
      pollOk();
    } else if (r.ok) {
      const dane = await r.json();
      pollOk();
      if (!dane?.unchanged) {                  // nowa wersja części głównej
        pollVer = dane?.fusion?.ts || null;
        try { pollEtag = r.headers?.get?.("ETag") || null; } catch { pollEtag = null; }
        ostatniaGlowna = dane;
        applyState(zlozStan(dane));
        if (typeof dane.aux_v === "string" && dane.aux_v && dane.aux_v !== auxWersja)
          pobierzAux(dane.aux_v);
      }
    } else {
      throw new Error("HTTP " + r.status);
    }
  } catch {
    // Próg musi być wielokrotnością bieżącego odstępu, nie stałą: przy pytaniu
    // co 15 s pojedyncza nieudana próba przekroczyłaby 12 s i baner „brak
    // połączenia" wyskakiwałby po jednym zgubionym pakiecie.
    if (Date.now() - pollLastOk > Math.max(POLL_LOST_MS, 2.5 * pollDelay())) showConnLost();
  } finally {
    pollInFlight = false;
    schedulePoll();
  }
}

/* Czy to 503 od NASZEGO serwera? Nasz serwer odmawia JSON-em
   {"error":"busy"} (load_guard) albo {"error":"warming up"} (public_cache) i wtedy
   naprawdę prosi o przerwę. Brzeg Cloudflare odpowiada zwykłym tekstem
   „error code: 1200” — to nie przeciążenie u nas, tylko kolejka na brzegu.
   Gdy treści nie da się przeczytać, przyjmujemy dawne, ostrożne zachowanie. */
async function odmowaSerwera(r) {
  try {
    const tresc = await r.text();
    return !/error code:\s*\d+/i.test(tresc);
  } catch { return true; }
}

function pollOk() {
  pollLastOk = Date.now();
  pollEdgeFails = 0;
  if (pollBusyFlag) { pollBusyFlag = false; }
  clearConnLostTimer();
  connBadge.classList.add("hidden");
  document.body.classList.remove("dane-stare");
}

/* Start odpytywania: pierwsze pytanie natychmiast, żeby mapa była od razu. */
function startPolling() {
  pollLastOk = Date.now();
  pollVer = null; pollEtag = null;
  pollState();
}

/* Wymuszone pobranie pełnego stanu (powrót aplikacji na wierzch, powrót z trybu
   wbudowanego) — bez wersji, więc serwer nie odpowie „nic nowego". */
function pollOnce() { pollVer = null; pollEtag = null; return pollState(); }

/* Komunikat administracyjny z serwera (np. zapowiedź okna testowego). Apka tylko
   GO WYŚWIETLA — żadnych danych zwrotnych (bez telemetrii). Zamknięcie zapamiętujemy
   po id, żeby nie wracał i nie „utknął". */
function showNotice(n) {
  const el = document.getElementById("notice-banner");
  if (!el) return;
  if (!n || !n.id || localStorage.getItem("notice_seen_" + n.id)) {
    el.classList.add("hidden"); return;
  }
  el.innerHTML = `<span><span aria-hidden="true">ℹ️ </span>${esc(n.text)}</span><button class="chip" id="notice-ok">${UI.t("Rozumiem", "Got it", "Зрозуміло")}</button>`;
  el.classList.remove("hidden");
  document.getElementById("notice-ok").onclick = () => {
    localStorage.setItem("notice_seen_" + n.id, "1");
    el.classList.add("hidden");
  };
}

/* ── Stan alarmu dla modułu GROTA (19.09.2026) ────────────────────────────────
   GROTA pokazuje drogę do schronienia i musi wiedzieć dwie rzeczy: ile zostało
   czasu i czy poziom opiera się na czymś twardym. Zamiast dawać jej surowe
   sygnały do własnych obliczeń, podajemy gotowe wartości — policzone dokładnie
   tak, jak liczy je interfejs Strażnika. Dwa ekrany tej samej aplikacji nie mogą
   pokazywać różnych czasów.

   `etaVoivMin` — minimum z sygnałów PO `agedEta` (odjęty wiek, null powyżej 15 min)
   i BEZ kursów domniemanych (audyt G3: czas liczony w stronę przypuszczalnego celu,
   a nie faktycznego ruchu). Gdy nie ma czego podać, jest `null` — GROTA mówi wtedy
   wprost, że nie zna czasu, zamiast zgadywać z odległości.

   `hard` — czy poziom UTRZYMAŁBY SIĘ bez źródeł miękkich, czyli czy suma punktów
   z klas twardych (`rcb` = oficjalny alert RCB/RSO dla Polski, `neptun` = obiekt
   w powietrzu) sama sięga progu tego poziomu. Media mają dziś limit klasy 1,0 pkt
   i nie podniosą poziomu same, a wszystkie sześć czerwonych w dzienniku od 15.09
   miało alert RCB — ale to bezpiecznik na przyszłe zmiany wag, nie opis dzisiaj.
   `ua_alert` celowo jest MIĘKKIE: alarm w obwodzie ukraińskim jest oficjalny, ale
   mówi o zagrożeniu nad Ukrainą. Zanim powiemy komuś „idź do schronu", chcemy
   czegoś mierzalnego nad Polską. Przy `hard: false` GROTA pokazuje mapę i kierunki,
   ale nie wzywa do schronienia. */
const HARD_SOURCES = new Set(["rcb", "neptun"]);
let _alertPayload = "";

function buildAlertContract() { return kontraktWojewodztwa(myVoiv()); }
function kontraktWojewodztwa(mine) {
  const st = mine ? state?.fusion?.voivodeships?.[mine] : null;
  if (!st) return null;
  const level = st.alert_level || st.level || "none";
  const sigs = st.signals || [];
  let etaVoivMin = null, etaBorderMin = null, hardSum = 0;
  for (const s of sigs) {
    const d = s.details || {};
    if (HARD_SOURCES.has(s.source)) hardSum += s.counted_points ?? 0;
    if (d.course === "presumptive") continue;        // kurs domniemany — bez czasu
    const v = agedEta(d.eta_voiv_min ? d.eta_voiv_min[mine] : null, s.ts);
    const b = agedEta(d.eta_border_min, s.ts);
    if (v != null) etaVoivMin = etaVoivMin == null ? v : Math.min(etaVoivMin, v);
    if (b != null) etaBorderMin = etaBorderMin == null ? b : Math.min(etaBorderMin, b);
  }
  const prog = level === "high" ? (state?.fusion?.thresholds?.high ?? 4)
             : level === "elevated" ? (state?.fusion?.thresholds?.elevated ?? 2) : 0;
  return { level, voiv: mine, etaVoivMin, etaBorderMin,
           // Czerwony ma od 23.09.2026 twardy klucz (Alert RCB „znajdź bezpieczne miejsce"
           // albo obiekt ≤15 min od granicy), więc dla „high" pytamy wprost o niego.
           hard: level === "high" ? !!st.red_key
                                  : (level !== "none" && hardSum >= prog - 1e-9),
           ts: state?.fusion?.ts || new Date().toISOString() };
}

/* ── Alarm dla PUNKTU, z którego GROTA szuka (12.12.2026) ─────────────────────
   21:05 czerwony dla powiatu chełmskiego (zapisane miejsce), człowiek był w Lublinie.
   GROTA wzięła pozycję z GPS (Lublin), a czas dolotu z kontraktu WOJEWÓDZTWA — liczony
   od drona przy Chełmie — i pokazała „nie zdążysz”. Teraz GROTA pyta o alarm dla
   miejsca, z którego szuka: telefon znajduje powiat punktu (powiaty.js, lokalnie —
   pozycja nigdzie nie wychodzi) i bierze poziom, czas dolotu do granicy POWIATU
   i twardość z `fusion.powiaty` (pola eta/twardy z serwera od 12.12.2026).
   Zwraca `undefined`, gdy nie umie (brak granic, punkt poza Polską) — GROTA zostaje
   wtedy przy dotychczasowym kontrakcie. Gdy serwer nie liczy powiatów (tor województw,
   tryb wbudowany) — kontrakt województwa PUNKTU, nie głównego województwa z ustawień. */
const ORDER_POZIOMOW = ["none", "elevated", "high"];
function alarmyPowiatowObserwowanych() {
  const pw = state?.fusion?.powiaty || {};
  return powiatyDoTematow().filter(t => pw[t] && pw[t].level && pw[t].level !== "none");
}
function alarmDlaPunktu(lat, lon) {
  if (!Powiaty || !granicePowiatow || !Number.isFinite(+lat) || !Number.isFinite(+lon)) return undefined;
  const tu = Powiaty.znajdz(granicePowiatow, +lat, +lon).powiaty;
  if (!tu.length) return undefined;
  const voiv = granicePowiatow.pow?.[tu[0]]?.w || null;
  const miejsce = tu.map(nazwaPowiatu).join(" / ");
  if (torTematow() !== "pow" || standalone) {
    const k = kontraktWojewodztwa(voiv);
    return k ? { ...k, miejsce: `${UI.t("woj.", "province", "воєв.")} ${UI.voiv(voiv)}`, inne: [] } : null;
  }
  const pw = state?.fusion?.powiaty || {};
  const wpisy = tu.map(t => pw[t] || { level: "none" });
  const level = wpisy.reduce((b, e) => ORDER_POZIOMOW.indexOf(e.level) > ORDER_POZIOMOW.indexOf(b) ? e.level : b, "none");
  const naPoziomie = wpisy.filter(e => e.level === level && level !== "none");
  const surowe = naPoziomie.map(e => e.eta).filter(Number.isFinite);
  const eta = surowe.length ? agedEta(Math.min(...surowe), state?.fusion?.ts) : null;
  return { level, voiv, miejsce, powiat: tu[0], etaVoivMin: eta, etaBorderMin: null,
           hard: naPoziomie.some(e => e.twardy === true),
           inne: alarmyPowiatowObserwowanych().filter(t => !tu.includes(t)).map(nazwaPowiatu),
           ts: state?.fusion?.ts || new Date().toISOString() };
}
window.straznikAlarmDla = alarmDlaPunktu;

/* Publikujemy przy każdej zmianie stanu; zdarzenie leci tylko, gdy coś naprawdę
   się zmieniło, żeby moduł nie przeliczał progów przy każdej ramce. */
function publishAlertContract() {
  const next = buildAlertContract();
  window.straznikAlert = next;
  const odcisk = JSON.stringify(next);
  if (odcisk === _alertPayload) return;
  _alertPayload = odcisk;
  window.dispatchEvent(new CustomEvent("straznik:alert", { detail: next }));
}

/* Wyłącznik GROTY z serwera (data/wylaczniki.json). Tylko stan z serwera go zmienia —
   tryb awaryjny liczy stan sam i nie ma tego pola, więc zostaje ostatnia znana
   wartość z pamięci telefonu. Brak pola = włączona. */
function grotaWylaczona() {
  try { return localStorage.getItem("straznik_grota_off") === "1"; } catch { return false; }
}
function applySwitches(w) {
  if (!w || typeof w !== "object") return;
  const off = w.grota === false;
  try { off ? localStorage.setItem("straznik_grota_off", "1") : localStorage.removeItem("straznik_grota_off"); } catch {}
  document.documentElement.classList.toggle("grota-off", off);
  if (off && window.Grota?.widoczny) ukryjGrote();
}

/* Nazwę klasy obiektu sprowadzamy do małych liter RAZ, przy wejściu danych —
   zanim cokolwiek jej użyje. Backend robi `.lower()` wszędzie; front czytał
   `t.type` wprost w kilkunastu miejscach: TYPE_META (etykieta, kolor, ikona),
   porównania z „mig31k" i „cruise", a przede wszystkim FAST_TYPES, od którego
   zależy PROMIEŃ NIEPEWNOŚCI. Dziś NEPTUN podaje `uav` / `fpv` / `kab` małymi
   literami (sprawdzone na żywym API), więc wszystko działa. Gdyby zmienił zapis
   na „UAV", szybki obiekt dostałby mniejszy okrąg niepewności, a ikona spadłaby
   do „obiekt powietrzny" — i nic by o tym nie powiedziało, bo nic by się nie
   wywaliło. Jedno miejsce zamiast kilkunastu odczytów do pilnowania. */
function normalizujTypy(lista) {
  for (const t of lista || [])
    if (t && typeof t.type === "string") t.type = t.type.toLowerCase();
  return lista;
}

function applyState(s) {
  normalizujTypy(s?.neptun?.threats);
  normalizujTypy(s?.neptun?.slady);
  state = s;
  showNotice(s?.notice);
  applySwitches(s?.wylaczniki);
  applyTematy(s?.tematy);
  threatsReceivedAt = Date.now();
  if (!standalone) srvRecord(s);   // nagrywaj żywy feed do bufora historii (RAM)
  recordTrails(s?.neptun?.threats || []);
  refreshCountedTracks();
  renderLeds();
  updateAlarmMood();          // alarmy działają także w trybie przeglądania
  odswiezOpisSytuacji();      // czytnik ekranu: stan NA ŻYWO, także w historii
  publishAlertContract();     // stan alarmu dla modułu GROTA — także w historii
  if (histMode) return;       // ale widok mapy/panelu zostaje na wybranym momencie
  renderPanel();
  if (mapReady) { updateVoivStates(); updateAdsb(); }
}

/* ── mapa ────────────────────────────────────────────────────────────────── */
/* Zapas, gdy styl OpenFreeMap nie odpowiada: bez cudzych kafelków. Zostaje ciemne
   tło, a na nim to, co mapa i tak rysuje z plików aplikacji — kontury państw
   (Natural Earth), Polska, województwa, obwody UA, obiekty i samoloty. Czcionki
   podpisów z OpenFreeMap: przy jego pełnej awarii znikają tylko podpisy pod
   ikonami, warstwy zostają. Do 26.10.2026 zapasem były kafelki CARTO bez klucza,
   a ich warunki z 29.09.2026 wymagają klucza i podpisu CARTO — przegląd źródeł,
   decyzja usera: usunąć. */
const FALLBACK_STYLE = {
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: {},
  layers: [{ id: "bg", type: "background", paint: { "background-color": "#0b0f1a" } }],
};

/* Obraz ma 64 px, a sylwetka tę samą skalę co dawniej w 48 px: zapas mieści
   czerwony grot kursu przed dziobem BpSP. */
/* Pozycja niepewna (19.10.2026, wariant C wybrany przez usera): ten sam odcień
   typu, ale przygaszone wypełnienie i przerywany kontur w kolorze typu, bez
   poświaty i bez czerwonego dzioba. Kolor ikony oznacza TYP obiektu, więc inny
   odcień pomyliłby się z innym typem (szarości to FPV, nieznany, rozpoznawczy).
   Tego wieczoru 9 ikon wokół Lwowa to były w większości meldunki „w kierunku X”,
   a dokładne pozycje tylko cztery — na mapie wyglądały tak samo. */
function przygaszony(color, udzial = 0.42) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color || "");
  if (!m) return "rgba(110,90,51,.9)";
  const tlo = [20, 26, 38];                     // #141a26 — tło mapy
  const k = [1, 2, 3].map((i, j) => Math.round(parseInt(m[i], 16) * udzial + tlo[j] * (1 - udzial)));
  return `rgb(${k[0]},${k[1]},${k[2]})`;
}
function makeThreatImage(type, color, headingUnknown = false, approx = false) {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const x = c.getContext("2d");
  x.translate(32, 32);
  x.scale(.72, .72);           // współrzędne ikon: -30..30; nos zawsze na północ
  x.fillStyle = color; x.strokeStyle = "rgba(255,255,255,.9)";
  x.lineWidth = 2; x.lineJoin = "round"; x.lineCap = "round";
  x.shadowColor = color; x.shadowBlur = 9;
  if (approx) {
    x.fillStyle = przygaszony(color); x.strokeStyle = color;
    x.lineWidth = 2.6; x.setLineDash([5, 3]); x.shadowBlur = 0;
  }
  const path = (points) => {
    x.beginPath(); x.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) x.lineTo(points[i][0], points[i][1]);
    x.closePath(); x.fill(); x.stroke();
  };
  switch (type) {
    case "shahed":
      path([[0,-28],[28,22],[5,12],[3,27],[-3,27],[-5,12],[-28,22]]);
      x.beginPath(); x.moveTo(0,-26); x.lineTo(0,20); x.stroke();
      break;
    case "fpv":
      x.lineWidth = 4; x.beginPath();
      x.moveTo(-5,-4); x.lineTo(-20,-17); x.moveTo(5,-4); x.lineTo(20,-17);
      x.moveTo(-5,4); x.lineTo(-20,17); x.moveTo(5,4); x.lineTo(20,17); x.stroke();
      x.lineWidth = 2;
      for (const [cx, cy] of [[-23,-20],[23,-20],[-23,20],[23,20]]) {
        x.beginPath(); x.arc(cx, cy, 7, 0, Math.PI * 2); x.fill(); x.stroke();
      }
      path([[-6,-8],[6,-8],[6,8],[-6,8]]);
      break;
    case "recon":
      path([[0,-28],[4,-7],[30,-1],[4,5],[3,22],[10,28],[0,25],[-10,28],[-3,22],[-4,5],[-30,-1],[-4,-7]]);
      break;
    case "missile": case "cruise":
      path([[0,-29],[5,-20],[7,-4],[22,11],[7,7],[6,21],[15,28],[0,23],[-15,28],[-6,21],[-7,7],[-22,11],[-7,-4],[-5,-20]]);
      break;
    case "ballistic":
      path([[0,-29],[7,-18],[8,12],[18,21],[6,18],[0,28],[-6,18],[-18,21],[-8,12],[-7,-18]]);
      x.fillStyle = "#ff8a20"; x.strokeStyle = "#fff";
      path([[-5,24],[0,32],[5,24],[0,27]]);
      break;
    case "kab":
      path([[0,-27],[7,-17],[8,11],[21,22],[7,18],[0,29],[-7,18],[-21,22],[-8,11],[-7,-17]]);
      x.beginPath(); x.moveTo(0,-22); x.lineTo(0,23); x.stroke();
      break;
    case "mig31k":
      path([[0,-30],[7,-8],[25,9],[7,5],[7,19],[16,27],[2,23],[0,30],[-2,23],[-16,27],[-7,19],[-7,5],[-25,9],[-7,-8]]);
      x.beginPath(); x.moveTo(0,-27); x.lineTo(0,23); x.stroke();
      break;
    case "unknown":
      path([[0,-27],[25,0],[0,27],[-25,0]]);
      x.fillStyle = "#fff"; x.font = "bold 30px system-ui"; x.textAlign = "center";
      x.textBaseline = "middle"; x.shadowBlur = 0; x.fillText("?", 0, 1);
      break;
    case "uav": default:
      /* BpSP (13.09.2026): proste skrzydła, wcięty ogon i czerwony dziób, a przed
         nim czerwony grot. Dawny symetryczny krzyżyk przy małym przybliżeniu nie
         mówił, gdzie jest przód. Skrzydło nie jest deltą — to znak Shaheda. */
      path(BPSP_BODY);
      if (headingUnknown) break;           // bez kursu: bez czerwonego dzioba i grotu
      if (approx) {                        // kurs jest, pozycja niepewna: sam grot w kolorze typu
        x.setLineDash([]); x.globalAlpha = .75; x.fillStyle = color;
        x.strokeStyle = "rgba(0,0,0,.55)"; x.lineWidth = 1.2;
        path([[0,-44],[8,-34],[0,-37],[-8,-34]]);
        x.globalAlpha = 1;
        break;
      }
      x.shadowBlur = 0; x.fillStyle = BPSP_RED; x.strokeStyle = BPSP_RED; x.lineWidth = 1.5;
      path([[0,-30],[4.5,-15],[-4.5,-15]]);
      x.strokeStyle = "rgba(0,0,0,.55)"; x.lineWidth = 1.2;
      path([[0,-44],[8,-34],[0,-37],[-8,-34]]);
      break;
  }
  if (headingUnknown) {
    /* Kurs nieznany — jednakowo dla każdego typu: sylwetka bez obrotu, przerywana
       obwódka i znak zapytania. Dawniej obiekt bez kursu był obracany dziobem na
       północ, jakby tam leciał. */
    x.shadowBlur = 0; x.setLineDash([5, 4]); x.lineWidth = 2;
    x.strokeStyle = "rgba(255,255,255,.85)";
    x.beginPath(); x.arc(0, 0, 38, 0, Math.PI * 2); x.stroke(); x.setLineDash([]);
    x.font = "bold 22px system-ui"; x.textAlign = "center"; x.textBaseline = "middle";
    x.lineWidth = 3; x.strokeStyle = "rgba(255,255,255,.9)"; x.strokeText("?", 0, 2);
    x.fillStyle = "#0b0f1a"; x.fillText("?", 0, 2);
  }
  return x.getImageData(0, 0, 64, 64);
}
/* Symetryczne znaki (FPV, obiekt nieznany) nie mają przodu — ich się nie obraca
   i nie dostają wersji „kurs nieznany”. */
const NO_HEADING_TYPES = new Set(["fpv", "unknown"]);
const BPSP_RED = "#ff3b4f";
const BPSP_BODY = [[0,-30],[5,-8],[27,2],[27,7],[5,7],[4,20],[9,27],[0,23],[-9,27],[-4,20],[-5,7],[-27,7],[-27,2],[-5,-8]];
/* Śmigłowiec: tarcza wirnika (okrąg), kabina, długa belka ogonowa ze śmigłem
   ogonowym. Dawny symbol — sam krzyżyk wirnika na kadłubie — po obróceniu
   zgodnie z kursem wyglądał jak skrzydła samolotu (H135M rumuńskiej MAI,
   zgłoszone 13.09.2026). */
function makeHeliImage() {
  const c = document.createElement("canvas"); c.width = c.height = 44;
  const x = c.getContext("2d"); x.translate(22, 20);
  x.strokeStyle = "#39c5ec"; x.fillStyle = "#39c5ec";
  x.shadowColor = "#39c5ec"; x.shadowBlur = 6;
  x.beginPath(); x.ellipse(0, -1, 5, 8, 0, 0, 2 * Math.PI); x.fill();   // kabina, dziób na północ
  x.beginPath(); x.rect(-1.3, 6, 2.6, 13); x.fill();                    // belka ogonowa
  x.lineWidth = 2; x.beginPath(); x.moveTo(-5, 18); x.lineTo(5, 18); x.stroke();  // śmigło ogonowe
  x.lineWidth = 1.6; x.globalAlpha = 0.75;
  x.beginPath(); x.arc(0, -1, 15, 0, 2 * Math.PI); x.stroke();          // tarcza wirnika
  x.globalAlpha = 1; x.lineWidth = 1.8;
  x.beginPath(); x.moveTo(-11, -12); x.lineTo(11, 10); x.moveTo(11, -12); x.lineTo(-11, 10); x.stroke();
  return x.getImageData(0, 0, 44, 44);
}
function makePlaneImage() {
  const c = document.createElement("canvas"); c.width = c.height = 44;
  const x = c.getContext("2d"); x.translate(22, 22);
  x.beginPath();               // sylwetka samolotu, dziób na północ
  x.moveTo(0, -14); x.lineTo(2.6, -4); x.lineTo(14, 3); x.lineTo(14, 7) ; x.lineTo(2.6, 4);
  x.lineTo(2, 11); x.lineTo(6, 14); x.lineTo(-6, 14); x.lineTo(-2, 11); x.lineTo(-2.6, 4);
  x.lineTo(-14, 7); x.lineTo(-14, 3); x.lineTo(-2.6, -4); x.closePath();
  x.fillStyle = "#39c5ec"; x.shadowColor = "#39c5ec"; x.shadowBlur = 8; x.fill();
  return x.getImageData(0, 0, 44, 44);
}

// Legenda używa dokładnie tych samych pikseli co warstwa mapy. Dzięki temu
// dodanie lub korekta ikony nie zostawi w legendzie starego, umownego trójkąta.
function renderLegendThreatIcons() {
  document.querySelectorAll(".lg-threat[data-type]").forEach(el => {
    const type = el.dataset.type;
    const meta = TYPE_META[type] || TYPE_META.unknown;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    canvas.getContext("2d").putImageData(makeThreatImage(type, meta.color,
      el.dataset.headingUnknown === "1", el.dataset.approx === "1"), 0, 0);
    el.textContent = ""; el.appendChild(canvas);   // replaceChildren: Chrome 86
  });
}
renderLegendThreatIcons();

/* Samolot i śmigłowiec w legendzie też z tych samych pikseli co warstwa mapy.
   Wcześniej samolot był kwadracikiem CSS, a śmigłowiec emoji 🚁 — ani jedno,
   ani drugie nie wyglądało jak to, co widać nad Polską. */
function renderLegendAirIcons() {
  const zrodla = { plane: makePlaneImage, heli: makeHeliImage };
  document.querySelectorAll(".lg-air[data-air]").forEach(el => {
    const rysuj = zrodla[el.dataset.air];
    if (!rysuj) return;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 44;
    canvas.getContext("2d").putImageData(rysuj(), 0, 0);
    el.textContent = ""; el.appendChild(canvas);
  });
}
renderLegendAirIcons();

/* Styl mapy: OpenFreeMap (wektor, schemat OpenMapTiles — niesie nazwy w wielu
   językach, więc etykiety da się przełączyć na POLSKIE). Gdy nie odpowiada,
   initMap bierze FALLBACK_STYLE (samo tło + warstwy z plików aplikacji). */
const MAP_STYLES = [
  "https://tiles.openfreemap.org/styles/dark",
];

/* Podpis z odległością od granicy pod ikoną (1.7.84). */
const PODPIS_GRANICA_KM = 10;     // do ilu km od granicy pokazujemy odległość
const PODPIS_OD_ZOOMU = 9;        // niżej podpisy zderzają się ze sobą

/* Etykiety mapy zgodne z językiem interfejsu. Kafelki OpenMapTiles niosą
   name:pl/name:en; gdy tłumaczenia brak, zachowujemy nazwę łacińską lub źródłową. */
const OWN_LABEL_LAYERS = new Set(["nm-liczba-threats", "nm-liczba-adsb", "threats", "threats-age", "threats-dist", "adsb", "adsb-label"]);
/* Nazwy na nowej mapie (zgłoszenie usera 18.12.2026): nasze wypełnienia (kraje, Polska, bryły, obwody,
   strefy) dokładamy NAD stylem, więc przykrywały napisy. Przenosimy nazwy nad wypełnienia i granice,
   ale POD ślady, drony, rakiety i samoloty (pierwsza warstwa obiektów: „trails”). Ikony nie rezerwują
   miejsca (icon-ignore-placement), więc nazwa przy obiekcie zostaje.
   Klasyczny wygląd zostaje jak w 1.8.21: rozjaśnione nazwy zagłuszały tam mapę (user 21.12.2026). */
function czytelneNazwyMapy() {
  if (!nowaMapa) return;
  const nad = map.getLayer("trails") ? "trails" : undefined;
  for (const lyr of map.getStyle().layers || []) {
    if (lyr.type !== "symbol" || lyr["source-layer"] !== "place") continue;
    try {
      if (lyr.id === "place_state" && filtrNazwWoj === undefined) filtrNazwWoj = map.getFilter(lyr.id) ?? null;
      if (nad) map.moveLayer(lyr.id, nad);
    } catch {}
  }
}
function localiseMapLabels() {
  const field = ["coalesce", ["get", UI.t("name:pl", "name:en", "name:uk")],
    ["get", "name:latin"], ["get", "name"]];
  for (const lyr of map.getStyle().layers || []) {
    if (lyr.type !== "symbol" || OWN_LABEL_LAYERS.has(lyr.id)) continue;   // nasze podpisy zostają
    try {
      if (map.getLayoutProperty(lyr.id, "text-field") !== undefined)
        map.setLayoutProperty(lyr.id, "text-field", field);
    } catch {}
  }
}


/* Mapa rysuje się przez WebGL. Bez niego MapLibre rzucał wyjątkiem i zostawał pusty,
   granatowy ekran z działającymi diodami i przyciskami — czytelnik z iPhone'em (21.09.2026)
   miał tak w aplikacji i w Safari. Na iPhonie winny bywa Tryb blokady, który wyłącza
   WebGL w przeglądarce i w aplikacjach. Zamiast pustki mówimy wprost, co zrobić. */
function webglDostepny() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch { return false; }
}

function ukryjLadowanieMapy() { document.getElementById("mapa-laduje")?.remove(); }
function pokazBrakMapy(blad, niewczytana = false) {
  ukryjLadowanieMapy();
  const box = document.getElementById("map");
  if (!box || document.getElementById("map-niedostepna")) return;
  const ios = IS_IOS || document.documentElement.classList.contains("ua-ios");
  if (niewczytana) return pokazNiewczytanaMape(box, blad);
  const rada = ios
    ? UI.t("Na iPhonie to zwykle <b>Tryb blokady</b> — wyłącza rysowanie map (WebGL) w Safari i w aplikacjach. Ustawienia → Prywatność i ochrona → Tryb blokady → Konfiguruj przeglądanie → wyklucz Strażnika (a w Safari także straznik.eu). Jeśli Tryb blokady jest wyłączony, sprawdź Ustawienia → Aplikacje → Safari → Zaawansowane → Flagi funkcji → WebGL.",
           "On iPhone this is usually <b>Lockdown Mode</b>, which switches off map drawing (WebGL) in Safari and in apps. Settings → Privacy &amp; Security → Lockdown Mode → Configure Web Browsing → exclude Strażnik (and straznik.eu in Safari). If Lockdown Mode is off, check Settings → Apps → Safari → Advanced → Feature Flags → WebGL.",
           "На iPhone це зазвичай <b>Режим блокування</b> — він вимикає малювання мап (WebGL) у Safari і в застосунках. Параметри → Приватність і безпека → Режим блокування → Налаштувати перегляд вебсторінок → виключіть Strażnik (а в Safari також straznik.eu). Якщо Режим блокування вимкнено, перевірте Параметри → Програми → Safari → Додатково → Прапорці функцій → WebGL.")
    : (UI.t("Włącz przyspieszenie sprzętowe w ustawieniach przeglądarki, zaktualizuj ją albo spróbuj innej.", "Turn on hardware acceleration in the browser settings, update the browser, or try another one.", "Увімкніть апаратне прискорення в налаштуваннях браузера, оновіть його або спробуйте інший."));
  const d = document.createElement("div");
  d.id = "map-niedostepna";
  d.setAttribute("role", "alert");
  // prawy margines na kafelki „mój region / strefy / cała PL”, dolny na pasek i zakładki
  d.className = "mapa-blad";   // karta, nie goły tekst na mapie (style.css)
  d.innerHTML = `<div class="mapa-blad-karta"><p><b>${UI.t("Na tym urządzeniu nie da się narysować mapy", "The map cannot be drawn on this device", "На цьому пристрої не вдається намалювати мапу")}</b></p><p>${UI.t("Alarmy, panel sygnałów i historia działają — brakuje tylko mapy, bo system blokuje WebGL.", "Alerts, the signals panel and history still work — only the map is missing, because the system blocks WebGL.", "Тривоги, панель сигналів та історія працюють — бракує лише мапи, бо система блокує WebGL.")}</p><p class="muted">${rada}</p></div>`;
  box.appendChild(d);
  if (blad) console.warn("Mapa niedostępna:", blad);
}

/* Mapa, która się nie wczytała (22.09.2026): czytelnik z iPhone'em miał pustą mapę
   w aplikacji i w Safari mimo WebGL i wyłączonego Trybu blokady. Województwa rysujemy
   dopiero po wczytaniu stylu mapy, więc gdy styl albo kafelki są blokowane (bloker
   treści, filtr DNS, VPN) — nie ma nic. Po 20 s bez wczytania mówimy to wprost i
   pokazujemy techniczny powód do zrzutu ekranu. */
function pokazNiewczytanaMape(box, blad) {
  const d = document.createElement("div");
  d.id = "map-niedostepna";
  d.setAttribute("role", "alert");
  d.className = "mapa-blad";   // karta, nie goły tekst na mapie (style.css)
  const tech = String(blad || "brak odpowiedzi").slice(0, 300);
  d.innerHTML = `<div class="mapa-blad-karta"><p><b>${UI.t("Mapa się nie wczytała", "The map did not load", "Мапа не завантажилася")}</b></p><p>${UI.t("Alarmy, panel sygnałów i historia działają. Kafelki mapy pochodzą z zewnętrznego serwera map — coś na tym urządzeniu albo w sieci je blokuje.", "Alerts, the signals panel and history still work. The map tiles come from an outside map server — something on this device or network is blocking them.", "Тривоги, панель сигналів та історія працюють. Плитки мапи надходять із зовнішнього сервера мап — щось на цьому пристрої або в мережі їх блокує.")}</p><p class="muted">${UI.t("Najczęściej: bloker treści lub reklam, filtr DNS (AdGuard, NextDNS), VPN albo Prywatny przekaźnik iCloud. Spróbuj na chwilę go wyłączyć albo przełączyć się między Wi-Fi a danymi komórkowymi.", "Most often: a content or ad blocker, a DNS filter (AdGuard, NextDNS), a VPN or iCloud Private Relay. Try turning it off for a moment, or switch between Wi-Fi and mobile data.", "Найчастіше: блокувальник вмісту чи реклами, DNS-фільтр (AdGuard, NextDNS), VPN або Приватний вузол iCloud. Спробуйте на хвилину його вимкнути або перемкнутися між Wi-Fi і мобільними даними.")}</p><p class="muted" style="font-size:0.8rem">${UI.t("Szczegół techniczny", "Technical detail", "Технічна деталь")}: ${esc(tech)}</p></div>`;
  box.appendChild(d);
}

async function initMap() {
  if (!webglDostepny()) { pokazBrakMapy(); return; }
  const nowaMapaObietnica = window.NowaMapa?.wlaczona ? window.NowaMapa.wczytaj() : null;
  let style = FALLBACK_STYLE;
  for (const url of MAP_STYLES) {
    try { const r = await fetch(url, { method: "HEAD" }); if (r.ok) { style = url; break; } }
    catch {}
  }

  nowaMapa = await nowaMapaObietnica;
  if (nowaMapa && style !== FALLBACK_STYLE) style = nowaMapa.styl;   // bez kafelków zostaje styl zapasowy
  try {
    map = new maplibregl.Map({
      container: "map", style,
      bounds: FIT_BOUNDS, fitBoundsOptions: { padding: FIT_PAD }, pitch: is3d ? 45 : 0, bearing: is3d ? -8 : 0,
      antialias: !LEKKI, attributionControl: false, maxPitch: 70,
      ...(LEKKI ? { pixelRatio: Math.min(window.devicePixelRatio || 1, LEKKI_OSTROSC) } : {}),
    });
  } catch (e) {
    // WebGL bywa zgłaszany jako dostępny, a kontekst i tak się nie tworzy (np. zablokowany GPU)
    pokazBrakMapy(e); return;
  }
  nowaMapa?.przygotuj(map);
  const bledyMapy = [];
  map.on("error", (e) => {
    const m = e?.error?.message || e?.error?.status || e?.error || "błąd";
    if (bledyMapy.length < 4 && !bledyMapy.includes(String(m))) bledyMapy.push(String(m));
  });
  setTimeout(() => {
    if (!mapReady) pokazBrakMapy(`styl: ${typeof style === "string" ? style.replace(/^https?:\/\//, "") : "zapasowy"}`
      + (bledyMapy.length ? " · " + bledyMapy.join(" · ") : " · brak odpowiedzi"), true);
  }, 20000);
  // Zmiana rozmiaru okna w trakcie tworzenia mapy (obrót, podzielony ekran, składany
  // telefon) zostawiała płótno w starym rozmiarze — na tablecie mapa była czarna poza
  // paskiem u góry. MapLibre słucha tylko zdarzenia resize okna, więc pilnujemy kontenera.
  if (window.ResizeObserver) new ResizeObserver(() => map.resize()).observe(map.getContainer());

  map.on("load", async () => {
    ukryjLadowanieMapy();
    localiseMapLabels();
    // Granice państw: natywne linie stylu bazowego plus kontrastowe wypełnienia
    // krajów (kraje-fill). Białe obrysy z 1.7.41–1.7.42 wycofane 13.09.2026, bo
    // przy pochylonej mapie znikały odcinki granic.
    for (const [t, m] of Object.entries(TYPE_META)) {
      map.addImage("dart-" + t, makeThreatImage(t, m.color));
      map.addImage("dart-" + t + "-apx", makeThreatImage(t, m.color, false, true));
      if (NO_HEADING_TYPES.has(t)) continue;
      map.addImage("dart-" + t + "-unk", makeThreatImage(t, m.color, true));
      map.addImage("dart-" + t + "-unk-apx", makeThreatImage(t, m.color, true, true));
    }
    map.addImage("plane", makePlaneImage());
    map.addImage("heli", makeHeliImage());

    // Sąsiednie kraje mają wyraźnie różne barwy: granicę widać jako styk kolorów,
    // bez osobnej linii. Linie przy pochylonej mapie traciły odcinki pod bryłami
    // 3D (1.7.42), a wypełnienie leży płasko pod nimi i nie ma tego problemu.
    // Barwy stonowane, żeby nie konkurowały z żółtym i czerwonym alarmu.
    const COUNTRY_COLORS = {
      UKR: "#7a6230", BLR: "#7a3340", RUS: "#503a5e",
      LTU: "#2f7048", LVA: "#2d5f80", EST: "#7a6d34",
      SVK: "#3f7040", CZE: "#7a5234", DEU: "#48566a",
      HUN: "#624080", ROU: "#2d6e70", MDA: "#8a4d62", SWE: "#3d5c52",
    };
    // kraje-v2.geojson: Natural Earth admin-1, kraje ze wspólnymi krawędziami
    // (bez nakładek i szczelin), Krym w granicach Ukrainy. Wersja jest w NAZWIE
    // pliku: Cloudflare przy .geojson pomija ?v= (14.09.2026 nowy plik doszedł
    // dopiero po wygaśnięciu wpisu), więc przy zmianie danych → nowa nazwa.
    const kraje = await (await fetch("assets/kraje-v2.geojson?v=1.7.82")).json();
    /* Szwecja doszła 03.10.2026, razem z obserwacją sąsiadów. Nie wydajemy
       z tego powodu całego pliku pod nową nazwą (307 kB, a Cloudflare przy
       .geojson rozstrzyga po nazwie), tylko dokładamy 9 kB z jej konturem.
       Nieudane pobranie = mapa bez Szwecji, nic więcej się nie psuje. */
    try {
      const se = await (await fetch("assets/kraje-se-v1.geojson")).json();
      if (se?.features?.length) kraje.features = kraje.features.concat(se.features);
    } catch (err) { console.warn("kontur Szwecji niedostępny", err); }
    map.addSource("kraje", { type: "geojson", data: kraje, promoteId: "iso" });
    // Android WebView wyświetla ciemną mapę bardziej płasko niż przeglądarka
    // desktopowa, więc w aplikacji krycie jest trochę wyższe.
    const countryOpacity = IS_APP
      ? ["interpolate", ["linear"], ["zoom"], 3, 0.46, 6, 0.52, 9, 0.55]
      : ["interpolate", ["linear"], ["zoom"], 3, 0.42, 6, 0.48, 9, 0.50];
    map.addLayer({ id: "kraje-fill", type: "fill", source: "kraje",
      paint: { "fill-color": ["match", ["get", "iso"],
          ...Object.entries(COUNTRY_COLORS).flat(), "#333"],
        "fill-opacity": countryOpacity } });
    // Zdarzenie powietrzne u sąsiada z mediów: LT/LV/EE punktują ułamkami,
    // MD/RO/SK/CZ/SE/HU od 03.10.2026 na razie bez punktów (tryb cienia).
    map.addLayer({ id: "kraje-alert", type: "fill", source: "kraje",
      paint: { "fill-color": kd("alarm", "#ff4d5e"), "fill-antialias": false,   // brzeg rysuje kraje-alert-line
        "fill-opacity": ["case", ["boolean", ["feature-state", "alert"], false], 0.22, 0] } });
    map.addLayer({ id: "kraje-alert-line", type: "line", source: "kraje",
      paint: { "line-color": kd("alarm", "#ff4d5e"), "line-width": 1.2, "line-dasharray": [2, 2],
        "line-opacity": ["case", ["boolean", ["feature-state", "alert"], false], 0.7, 0] } });
    map.on("click", "kraje-alert", (e) => {
      const hit = map.queryRenderedFeatures(e.point,
        { layers: ["threats", "threats-glow", "slady", "adsb", "strefy-hit"].filter(l => map.getLayer(l)) });
      if (hit.length) return;   // obiekt albo strefa w tym kraju ma pierwszeństwo
      const iso = e.features?.[0]?.properties?.iso;
      if (countryAlerts.has(iso)) openCountryAlert(countryAlerts.get(iso));
    });
    /* Kontury krajów rysuje już styl bazowy (warstwy boundary). Własnej linii
       NIE dokładamy: wzdłuż granicy PL biegłaby obok linii województw i dawała
       efekt „podwójnego konturu". Zostaje samo wypełnienie (odcień kraju). */

    /* POLSKA: jeden spójny kształt scalony z 16 województw (assets/polska.geojson),
       więc jej granica idealnie pokrywa się z warstwami wojewódzkimi — koniec
       rozjazdu z zgrubnymi poligonami sąsiadów. Delikatny błękit + jeden czysty
       kontur = kraj czytelnie wyróżniony bez krzykliwości. */
    const pl = await (await fetch("assets/polska.geojson?v=1.7.82")).json();
    map.addSource("pl", { type: "geojson", data: pl });
    /* Stonowane: szeroka poświata (6–14 px z rozmyciem) robiła „futrzastą",
       poszarpaną krawędź i mapa wyglądała jak podgląd debugowy. Zostaje cienki,
       spokojny kontur i delikatne wypełnienie; wyraźna poświata jest zarezerwowana
       dla WYBRANEGO województwa (warstwa „my-voiv"), gdzie realnie coś znaczy. */
    map.addLayer({ id: "pl-fill", type: "fill", source: "pl",
      paint: { "fill-color": "#2f5a99", "fill-opacity": 0.15 } });
    map.addLayer({ id: "pl-line", type: "line", source: "pl",
      paint: { "line-color": "#8fb4ee", "line-opacity": 0.85,
        "line-width": ["interpolate", ["linear"], ["zoom"], 3, 0.9, 7, 1.6] } });

    const gj = await (await fetch("assets/wojewodztwa.geojson?v=1.7.82")).json();
    voivGeo = gj;
    map.addSource("voiv", { type: "geojson", data: gj, promoteId: "nazwa" });

    map.addLayer({
      id: "voiv-extrude", type: "fill-extrusion", source: "voiv",
      paint: {
        // Kolor z samych przeniesień jest przygaszony i niższy: to kontekst
        // sąsiedztwa, nie alarm w tym województwie.
        "fill-extrusion-color": ["case", ["boolean", ["feature-state", "spill"], false],
          ["match", ["coalesce", ["feature-state", "level"], "none"],
            "high", "#7d4f59", "elevated", "#7c6a45", nowaMapa ? "#35578f" : "#233252"],
          ["match", ["coalesce", ["feature-state", "level"], "none"],
            "high", kolorBryly("high", kd("czerwony", "#ff4d5e")), "elevated", kolorBryly("elevated", kd("zolty", "#ffb020")), nowaMapa ? "#35578f" : "#233252"]],
        "fill-extrusion-height": wysBryly("voiv-extrude"),
        "fill-extrusion-base": 0,
        "fill-extrusion-opacity": nowaMapa ? kryciePelnychBryl() : 0.55,
      },
    });
    map.addLayer({
      id: "voiv-line", type: "line", source: "voiv",
      // podziały WEWNĘTRZNE — cieńsze niż granica państwa (pl-line), żeby nie
      // konkurowały z nią wizualnie; ściana wschodnia nadal wyraźniejsza
      paint: { "line-color": ["case",
          ["in", ["get", "nazwa"], ["literal", PRIORITY]], "rgba(150,180,255,.55)",
          "rgba(125,150,205,.26)"],
        "line-width": ["case", ["in", ["get", "nazwa"], ["literal", PRIORITY]], 1.3, 0.7] },
    });
    // powiaty zaraz po województwach, bez czekania (plik pobiera się od startu skryptu)
    dodajWarstwePowiatow();


    /* ── strefy PAŻP: WYŁĄCZNIE informacyjnie ────────────────────────────────
       Nie dokładają punktów i nie wywołują alarmu. Pokazujemy je, bo bez tego
       zamknięcie kawałka nieba przez wojsko było w aplikacji niewidoczne — a to
       najbardziej namacalny ślad realnej reakcji na zagrożenie.
       Bryła strefy stoi na SWOIM pułapie (GND–F095 to ok. 0–2,9 km), więc tonie
       w bryle województwa (skala punktów · 16 km). Dlatego kontur i warstwa
       dotyku idą OSOBNO, nad bryłami — inaczej strefy nie dałoby się ani
       zobaczyć, ani kliknąć. */
    map.addSource("strefy", { type: "geojson", data: emptyFC() });
    map.addLayer({ id: "strefy-3d", type: "fill-extrusion", source: "strefy",
      filter: ["!", ZONE_QUIET],
      paint: { "fill-extrusion-color": ZONE_COLOR,
        "fill-extrusion-base": podstawaBryly("strefy-3d"), "fill-extrusion-height": wysBryly("strefy-3d"),
        "fill-extrusion-opacity": 0.34 } });

    /* Obwody UA z alarmem powietrznym, który liczy się do punktów. Płaskie,
       bardzo przezroczyste wypełnienie w odcieniu różu i przerywany kontur —
       województwa są wypukłe (3D) i żółte/czerwone, strefy PAŻP liliowe, więc
       obwód nie zlewa się z Polską. Granice z geoBoundaries (OpenStreetMap), czyli
       z tego samego źródła co podkład i odległości w punktacji. Stan przez
       feature-state: 1 MB geometrii ładujemy raz, a nie przy każdej zmianie. */
    /* Alarmy w całej Ukrainie co do rejonu (NEPTUN) — TYLKO do obserwacji, bez punktów
       (decyzja usera 15.09.2026). Pod warstwą obwodów punktowanych, żeby ich różowy
       obrys był na wierzchu. Kraje bałtyckie podświetlamy przez feature-state „kraje”. */
    try {
      // Źródło powstaje PUSTE, na swoim miejscu w kolejności warstw. Geometrię
      // (156 KB po gzipie) dociąga wczytajGeoUA() dopiero przy pierwszym alarmie
      // — patrz komentarz przy uaGeo. Dzięki temu kolejność warstw jest ustalona
      // raz, przy starcie, i nic nie może wylądować nad Polską.
      map.addSource("rejony", { type: "geojson", data: emptyFC(), promoteId: "k" });
      const lvl = ["coalesce", ["feature-state", "alert"], ""];
      const col = ["match", lvl, "red", kd("rejonCzerwony", "#ff4d5e"), kd("rejonZolty", "#ffb020")];
      map.addLayer({ id: "rejony-alert-fill", type: "fill", source: "rejony",
        paint: { "fill-color": col, "fill-antialias": false,   // brzeg rysuje rejony-alert-line
          "fill-opacity": ["match", lvl, "red", 0.2, "yellow", 0.16, 0] } });
      map.addLayer({ id: "rejony-alert-line", type: "line", source: "rejony",
        paint: { "line-color": col, "line-width": 0.8,
          "line-opacity": ["match", lvl, "red", 0.45, "yellow", 0.4, 0] } });
      map.on("click", "rejony-alert-fill", (e) => {
        const hit = map.queryRenderedFeatures(e.point,
          { layers: ["threats", "threats-glow", "slady", "adsb", "obwody-fill"].filter(l => map.getLayer(l)) })
          // obwody-fill ma geometrię zawsze — ustępujemy tylko obwodowi z punktowanym alarmem
          .filter(f => f.layer.id !== "obwody-fill" || oblastInfo.has(f.properties?.oblast));
        if (hit.length) return;
        const k = e.features?.[0]?.properties?.k;
        if (k && window.Zapas?.ma(k)) return;      // kartę otwiera zapas.js, z dopiskiem o alarmie
        if (k && raionAlertInfo.has(k)) openRaionAlert(raionAlertInfo.get(k), e.lngLat);
      });
      paintRaionAlerts(histMode ? [] : state?.neptun?.alert_areas);
    } catch (err) { console.warn("rejony UA", err); }
    try {
      map.addSource("obwody", { type: "geojson", data: emptyFC(), promoteId: "oblast" });
      const on = ["boolean", ["feature-state", "active"], false];
      const w = ["coalesce", ["feature-state", "w"], 0];
      map.addLayer({ id: "obwody-fill", type: "fill", source: "obwody",
        paint: { "fill-color": OBLAST_COLOR,
          "fill-opacity": ["case", on, ["+", 0.04, ["*", 0.08, w]], 0] } });
      map.addLayer({ id: "obwody-line", type: "line", source: "obwody",
        paint: { "line-color": OBLAST_COLOR, "line-width": 1.4, "line-dasharray": [3, 2],
          "line-opacity": ["case", on, ["+", 0.35, ["*", 0.4, w]], 0] } });
      map.on("click", "obwody-fill", (e) => {
        const hit = map.queryRenderedFeatures(e.point, { layers: ["threats", "threats-glow", "slady", "adsb"] });
        if (hit.length) return;
        const p = e.features?.[0]?.properties;
        if (p && oblastInfo.has(p.oblast)) openOblastCard(p);
      });
    } catch (err) { console.warn("obwody UA", err); }

    map.addSource("trails", { type: "geojson", data: emptyFC() });
    map.addLayer({ id: "trails", type: "line", source: "trails",
      paint: { "line-color": ["get", "color"], "line-width": 2.2, "line-opacity": 0.8,
               "line-dasharray": [1.5, 1.2] } });

    // kierunek lotu (opcja w ustawieniach): linia i kropki co 5 min
    map.addSource("course", { type: "geojson", data: emptyFC() });
    map.addLayer({ id: "course-line", type: "line", source: "course",
      filter: ["==", ["geometry-type"], "LineString"],
      paint: { "line-color": ["get", "color"], "line-width": 1.5, "line-opacity": 0.8 } });
    map.addLayer({ id: "course-ticks", type: "circle", source: "course",
      filter: ["==", ["geometry-type"], "Point"],
      paint: { "circle-radius": 2.6, "circle-color": ["get", "color"],
               "circle-stroke-color": "#0b0f18", "circle-stroke-width": 1 } });

    map.addSource("uncertainty", { type: "geojson", data: emptyFC() });
    // Sam kontur, bez wypełnienia. Przyciemniona plama ±4 km kładła się na
    // polskich wsiach po drugiej stronie granicy (Dorohusk, Turka, Istrów) i
    // ludzie czytali ją jako „zagrożenie jest nad nami". Przerywana linia mówi
    // to samo — „gdzieś w tym kole" — a niczego nie zasłania.
    const _filtrOkregow = okregiFiltr(okregiTryb(), null);
    map.addLayer({ id: "uncertainty-line", type: "line", source: "uncertainty",
      ...(_filtrOkregow ? { filter: _filtrOkregow } : {}),
      paint: { "line-color": ["get", "color"], "line-opacity": OKRAG_KRYCIE,
               "line-width": 1.6, "line-dasharray": [3, 3] } });

    map.addSource("threats", { type: "geojson", data: emptyFC() });
    // poświata pod ikoną = większy, czytelny obszar kliknięcia
    map.addLayer({ id: "threats-glow", type: "circle", source: "threats",
      paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 10, 8, 18],
        "circle-color": ["get", "color"],
        // coalesce: migawka bez wieku dawała null → wyrażenie się wywracało,
        // a MapLibre rysowało domyślną pełną krycie (żółty krążek zamiast poświaty)
        "circle-opacity": ["case", ["==", ["get", "historicalOnly"], true], 0.07,
          ["interpolate", ["linear"], ["coalesce", ["get", "age_min"], 0], 10, 0.16, 60, 0.06]],
        "circle-stroke-color": ["get", "color"], "circle-stroke-opacity": 0.45,
        "circle-stroke-width": 1 } });
    /* Puls: tylko obiekty, które w tej chwili wnoszą punkty do któregoś
       województwa (counted_points > 0 w fuzji). Pozostałe drony stoją spokojnie,
       więc wyróżnione naprawdę się odróżniają. Animację prowadzi pulseLoop. */
    map.addLayer({ id: "threats-pulse", type: "circle", source: "threats",
      filter: ["==", ["get", "counted"], true],
      paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 12, 8, 22],
        "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": kd("alarm", "#ff4d5e"),
        "circle-stroke-width": 2.5, "circle-stroke-opacity": 0 } });
    /* Zaznaczony obiekt: biały pierścień POD ikoną. Bez tego po dotknięciu
       kilku dronów obok siebie nie było wiadomo, którego dotyczy karta. */
    map.addLayer({ id: "threats-sel", type: "circle", source: "threats",
      filter: ["==", ["get", "tid"], "__none__"],
      paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 15, 8, 26],
        "circle-color": "rgba(0,0,0,0)",
        "circle-stroke-color": "#ffffff", "circle-stroke-width": 2.5,
        "circle-stroke-opacity": 0.95 } });
    map.addLayer({ id: "threats", type: "symbol", source: "threats",
      // dart-<typ>[-unk][-apx]: kurs nieznany i pozycja niepewna (19.10.2026) niezależnie
      layout: { "icon-image": ["concat", "dart-", ["get", "type"],
          ["case", ["all", ["==", ["get", "hdg_unknown"], true],
                   ["match", ["get", "type"], [...NO_HEADING_TYPES], false, true]], "-unk", ""],
          ["case", ["==", ["get", "apx"], true], "-apx", ""]],
        // 64 px zamiast 48 — skala zmniejszona tak, żeby sylwetka miała dawny rozmiar
        "icon-size": ["interpolate", ["linear"], ["zoom"], 4, 0.375, 8, 0.64],
        "icon-rotate": ["case", ["==", ["get", "hdg_unknown"], true], 0, ["get", "heading"]],
        "icon-rotation-alignment": "map",
        "icon-allow-overlap": true,
        "icon-ignore-placement": !!nowaMapa },   // ikona nie chowa nazw miejscowości (czytelneNazwyMapy)
      /* Wiek meldunku (17.09.2026): NEPTUN to zgłoszenia ludzi, nie radar — obiekt
         stoi w miejscu, dopóki ktoś go znowu nie zgłosi. Stary meldunek blednie,
         żeby nie wyglądał jak świeża, pewna pozycja. */
      paint: { "icon-opacity": ["case", ["==", ["get", "historicalOnly"], true], 0.48,
        ["interpolate", ["linear"], ["coalesce", ["get", "age_min"], 0], 10, 1, 60, 0.4]] },
    });
    // Ślad „ostatni meldunek” — pod aktywnymi obiektami (rysujSlady)
    map.addSource("slady", { type: "geojson", data: emptyFC() });
    map.addLayer({ id: "slady", type: "symbol", source: "slady",
      layout: { "icon-image": ["get", "ikona"], "icon-rotate": ["get", "kat"], "icon-rotation-alignment": "map",
        "icon-pitch-alignment": "viewport", "icon-allow-overlap": true, "icon-ignore-placement": true,
        "text-field": ["get", "godz"], "text-font": ["Noto Sans Regular"], "text-size": 12, "text-anchor": "top",
        "text-optional": true, ...(nowaMapa ? nowaMapa.ukladSladu : { "icon-size": 0.5, "text-offset": [0, 1.3] }) },
      paint: { "icon-opacity": nowaMapa ? 1 : 0.4, "text-color": "#d6e2f5", "text-halo-color": "#0b1526", "text-halo-width": 1.8 } }, "threats-glow");
    if (nowaMapa) map.addLayer({ id: "slady-oko", type: "symbol", source: "slady", layout: nowaMapa.ukladOka }, "threats-glow");
    map.on("click", "slady", (e) => {
      if (!map.queryRenderedFeatures(e.point, { layers: ["threats", "threats-glow"] }).length) openSladCard(e.features?.[0]?.properties?.sid);
    });
    map.on("mouseenter", "slady", () => map.getCanvas().style.cursor = "pointer");
    map.on("mouseleave", "slady", () => map.getCanvas().style.cursor = "");
    /* Podpis pod ikoną. Dwie rzeczy naraz, bo miejsce jest jedno:
       — wiek meldunku, gdy zrobił się stary (jak dotąd, od 5 minut);
       — ODLEGŁOŚĆ OD GRANICY dla obiektu przygranicznego (nowe w 1.7.84).
       Przy granicy sama ikona nie rozstrzyga, po której stronie jest obiekt:
       ma 30 px, co przy oddaleniu oznacza kilka kilometrów terenu, więc dron
       200 m za Bugiem wygląda jak dron nad Polską. Liczba rozstrzyga to,
       czego rysunek nie potrafi.

       Nachodzenie włączamy tylko dla obiektów bardzo bliskich (≤3 km): tam ta
       informacja jest najważniejsza i nie może przepaść przez kolizję z nazwą
       wsi, a takich obiektów są pojedyncze sztuki. Dalsze ustępują normalnie,
       żeby fala kilkunastu dronów nie zrobiła drabinki z napisów.

       Od zoomu 9 w górę, bo niżej podpisy zderzają się ze sobą i zakrywają
       własne ikony (zmierzone na fali ośmiu obiektów). UWAGA: MapLibre wylicza
       układ symboli na CAŁKOWITYM zoomie kafla, więc próg 9,5 zadziałałby
       dopiero od 10 — dlatego równo 9. */
    const _przyGranicy = ["<=", ["coalesce", ["get", "dist_km"], 9999], PODPIS_GRANICA_KM];
    const _stary = [">=", ["coalesce", ["get", "age_min"], 0], 5];
    // nowy wygląd pisze „6 min temu” — samą liczbę czytano jak czas dolotu (user 18.12.2026)
    const _wiek = ["case", _stary, nowaMapa ? ["concat", ["get", "age_label"], UI.t(" temu", " ago", " тому")]
      : ["get", "age_label"], ""];
    const _wspolne = {
      "text-size": 11,
      "text-max-width": 30,                  // bez zawijania „od / granicy"
      "text-offset": [0, 1.35], "text-anchor": "top", "text-optional": true,
      "text-font": ["Noto Sans Regular"],
    };
    const _malowanie = { "text-color": "#95a1b7", "text-halo-color": "#0b0f1a",
      "text-halo-width": 1.6,
      "text-opacity": ["interpolate", ["linear"], ["zoom"], 4, 0, 5, 1] };
    /* Wiek meldunku — jak dotąd. Od zoomu PODPIS_OD_ZOOMU obiekt przygraniczny
       oddaje to miejsce odległości (warstwa niżej), żeby oba podpisy nie
       pisały się jeden na drugim. */
    map.addLayer({ id: "threats-age", type: "symbol", source: "threats",
      filter: _stary,
      layout: { ..._wspolne,
        "text-field": ["step", ["zoom"], _wiek, PODPIS_OD_ZOOMU,
          ["case", _przyGranicy, "", _wiek]] },
      paint: _malowanie });
    /* ODLEGŁOŚĆ OD GRANICY dla obiektu przygranicznego (1.7.84).
       Osobna warstwa, nie gałąź poprzedniej, bo `text-allow-overlap` NIE przyjmuje
       wyrażeń zależnych od danych: MapLibre odrzuca wtedy całą warstwę zdarzeniem
       `error`, bez wyjątku i bez śladu w kodzie (przekonałem się 28.09.2026 —
       podpisy po prostu zniknęły). Tu nachodzenie jest stałą warstwy, więc wolno.

       Nachodzenie włączone, bo przy granicy właśnie ta liczba jest najważniejsza
       i nie może przepaść przez kolizję z nazwą wsi — a tam nazw jest gęsto
       (Berdyszcze, Świerże, Dorohusk). Sama ikona tego nie rozstrzyga: ma 30 px,
       co przy oddaleniu oznacza kilka kilometrów terenu, więc dron 200 m za
       Bugiem wygląda jak dron nad Polską.

       Od zoomu PODPIS_OD_ZOOMU w górę, bo niżej podpisy zderzają się ze sobą
       i zakrywają własne ikony (zmierzone na fali ośmiu obiektów). MapLibre
       wylicza układ symboli na CAŁKOWITYM zoomie kafla, więc próg 9,5
       zadziałałby dopiero od 10 — dlatego równo 9. */
    map.addLayer({ id: "threats-dist", type: "symbol", source: "threats",
      filter: _przyGranicy,
      layout: { ..._wspolne,
        "text-field": ["step", ["zoom"], "", PODPIS_OD_ZOOMU,
          ["concat", ["get", "distance_text"],
            UI.t(" od granicy", " from the border", " від кордону")]],
        "text-allow-overlap": true,
        "text-ignore-placement": true },
      paint: _malowanie });

    // ślad śledzonej maszyny — pod ikonami samolotów, żeby ich nie zasłaniał
    map.addSource("adsb-trail", { type: "geojson", data: emptyFC() });
    map.addSource("adsb-course", { type: "geojson", data: emptyFC() });
    map.addLayer({ id: "adsb-course-line", type: "line", source: "adsb-course",
      filter: ["==", ["geometry-type"], "LineString"],
      paint: { "line-color": "#39c5ec", "line-width": 1.3, "line-opacity": 0.75 } });
    map.addLayer({ id: "adsb-course-ticks", type: "circle", source: "adsb-course",
      filter: ["==", ["geometry-type"], "Point"],
      paint: { "circle-radius": 2.3, "circle-color": "#39c5ec",
               "circle-stroke-color": "#0b0f18", "circle-stroke-width": 1 } });
    map.addLayer({ id: "adsb-trail", type: "line", source: "adsb-trail",
      paint: { "line-color": "#39c5ec", "line-width": 2, "line-opacity": 0.7,
        "line-dasharray": [2, 1.5] } });

    map.addSource("adsb", { type: "geojson", data: emptyFC() });
    // obce (RU/BY) maszyny — czerwona poświata pod ikoną, żeby rzucały się w oczy
    map.addLayer({ id: "adsb-foreign", type: "circle", source: "adsb",
      filter: ["==", ["get", "foreign"], true],
      paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 10, 8, 20],
        // niepewna pozycja (11.12.2026, IŁ-62 „pod Winnicą”): szare kółko zamiast czerwonego
        "circle-color": ["case", ["==", ["get", "niepewna"], true], "#8a93a6", kd("alarm", "#ff4d5e")],
        "circle-opacity": ["case", ["==", ["get", "historicalOnly"], true], 0.08, 0.18],
        "circle-stroke-color": ["case", ["==", ["get", "niepewna"], true], "#8a93a6", kd("alarm", "#ff4d5e")],
        "circle-stroke-width": 1.6, "circle-stroke-opacity": 0.85 } });
    map.addLayer({ id: "adsb-sel", type: "circle", source: "adsb",
      filter: ["==", ["get", "hex"], "__none__"],
      paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 13, 8, 22],
        "circle-color": "rgba(0,0,0,0)",
        "circle-stroke-color": "#ffffff", "circle-stroke-width": 2.5,
        "circle-stroke-opacity": 0.95 } });
    map.addLayer({ id: "adsb", type: "symbol", source: "adsb",
      layout: { "icon-image": ["case", ["==", ["get", "heli"], true], "heli", "plane"],
        "icon-size": 0.62,
        "icon-rotate": ["get", "track"], "icon-rotation-alignment": "map",
        "icon-allow-overlap": true, "icon-ignore-placement": !!nowaMapa },
      paint: { "icon-opacity": ["case", ["==", ["get", "niepewna"], true], 0.4,
        ["==", ["get", "historicalOnly"], true], 0.5, 1] },
    });

    for (const layer of ["threats", "threats-glow"]) {
      map.on("click", layer, (e) => {
        // poświata to tylko większe pole dotyku: gdy palec trafił w samą ikonę albo kropkę, decyduje ona
        if (nowaMapa && layer === "threats-glow" && map.queryRenderedFeatures(e.point, { layers: ["threats"] }).length) return;
        return nowaMapa?.rozdziel(map, e.features?.[0], "threats", kartaGrupy) || openThreatPopup(e.lngLat, e.features?.[0]?.properties);
      });
      map.on("mouseenter", layer, () => map.getCanvas().style.cursor = "pointer");
      map.on("mouseleave", layer, () => map.getCanvas().style.cursor = "");
    }
    map.on("click", "adsb", (e) => nowaMapa?.rozdziel(map, e.features?.[0], "adsb", kartaGrupy) || openPlanePopup(e.lngLat, e.features?.[0]?.properties));
    map.on("mouseenter", "adsb", () => map.getCanvas().style.cursor = "pointer");
    map.on("mouseleave", "adsb", () => map.getCanvas().style.cursor = "");
    if (nowaMapa) dodajPoleDotyku("voiv", (p) => { if (p?.nazwa) openCard(p.nazwa); });
    map.on("click", "voiv-extrude", (e) => {
      // nie otwieraj karty województwa, gdy kliknięto obiekt
      const hit = map.queryRenderedFeatures(e.point,
        { layers: ["threats", "threats-glow", "slady", "adsb", "strefy-hit"] });
      if (hit.length) return;
      const name = e.features?.[0]?.properties?.nazwa;
      if (name) { openCard(name); }
    });

    /* Ciche strefy dostają ledwo widoczną plamę, zeby kształt dało się odczytac
       bez zalewania mapy; świeże aktywacje maja bryłę 3D warstwę wyżej.
       UWAGA: line-dasharray NIE przyjmuje wyrażeń sterowanych danymi (MapLibre
       rzuca błędem i cała warstwa nie powstaje) — różnicujemy samą grubością. */
    map.addLayer({ id: "strefy-tlo", type: "fill", source: "strefy",
      filter: ZONE_QUIET,
      paint: { "fill-color": "#b39ddb", "fill-opacity": 0.07 } });
    map.addLayer({ id: "strefy-podklad", type: "line", source: "strefy",      // kontrast na żółtym i czerwonym
      paint: { "line-color": "#081321", "line-opacity": ["case", ZONE_QUIET, 0.35, 0.8],
        "line-width": ["case", ZONE_QUIET, 2.4, 4.4] } });
    map.addLayer({ id: "strefy-line", type: "line", source: "strefy",
      paint: { "line-color": ZONE_COLOR,
        "line-opacity": ["case", ZONE_QUIET, 0.7, 0.95],
        "line-width": ["case", ZONE_QUIET, 1.2, 2.2] } });
    /* Przezroczysta warstwa dotyku: bryła strefy bywa schowana w bryle
       województwa, a w sam kontur (1,5 px) nikt palcem nie trafi. */
    map.addLayer({ id: "strefy-hit", type: "fill", source: "strefy",
      paint: { "fill-color": "#000000", "fill-opacity": 0.001 } });
    /* Strefy nakładają się na siebie, a mała strefa leży często w całości
       wewnątrz dużej (np. nad Warszawą w EPTS550). Pierwsza trafiona była
       zwykle ta duża, więc małej nie dało się otworzyć (zgłoszone 13.09.2026).
       Otwieramy NAJMNIEJSZĄ pod palcem, a pozostałe podajemy w karcie. */
    map.on("click", "strefy-hit", (e) => {
      const hit = map.queryRenderedFeatures(e.point,
        { layers: ["threats", "threats-glow", "slady", "adsb"] });
      if (hit.length) return;
      const names = [...new Set((e.features || []).map(f => f.properties?.designator).filter(Boolean))];
      const full = names.map(n => (aktywneStrefy()?.features || []).find(x => x.properties?.designator === n))
        .filter(Boolean).sort((a, b) => zoneArea(a) - zoneArea(b));
      if (!full.length) { openZoneCard(e.features?.[0]?.properties); return; }
      openZoneCard(full[0].properties, full.slice(1).map(f => f.properties.designator));
    });
    map.on("mouseenter", "strefy-hit", () => map.getCanvas().style.cursor = "pointer");
    map.on("mouseleave", "strefy-hit", () => map.getCanvas().style.cursor = "");

    // obrys mojego województwa
    /* Delikatna poświata TYLKO pod wybranym województwem — jedyne miejsce, gdzie
       glow niesie informację („to jest Twój region"), więc nie zaśmieca reszty. */
    map.addLayer({ id: "my-voiv-glow", type: "line", source: "voiv",
      filter: ["==", ["get", "nazwa"], myVoiv() || "—"],
      paint: { "line-color": "#7fb0ff", "line-opacity": 0.22, "line-width": obrysPoswiata(),
               "line-blur": 3 } });
    map.addLayer({ id: "my-voiv", type: "line", source: "voiv",
      filter: ["==", ["get", "nazwa"], myVoiv() || "—"],
      paint: { "line-color": "#8ec0ff", "line-width": obrysLinia(), "line-opacity": 0.9,
        "line-blur": 0.4 } });
    if (nowaMapa) {                // granice powiatów (województw) na dachach brył — odswiezGraniceNaDachach
      // tolerance: domyślne upraszczanie (0,375) wyrzucało taśmy cieńsze niż ok. 0,7 px i obrysy znikały przy oddaleniu
      map.addSource("dach-granice", { type: "geojson", data: emptyFC(), tolerance: 0.05 });
      map.addLayer({ id: "dach-granice", type: "fill-extrusion", source: "dach-granice",
        paint: { "fill-extrusion-color": ["interpolate", ["linear"], ["zoom"],
            DACH_Z_BLADY, ["match", ["get", "lvl"], "high", DACH_KOLOR_DALEKO.high, "elevated", DACH_KOLOR_DALEKO.elevated, DACH_KOLOR_DALEKO.none],
            DACH_Z_PELNY, ["match", ["get", "lvl"], ["high", "elevated"], OBRYS_KOLOR, DACH_KOLOR_SPOKOJNY]], "fill-extrusion-vertical-gradient": false, "fill-extrusion-opacity": 1,
          "fill-extrusion-base": ["get", "h"], "fill-extrusion-height": ["+", ["get", "h"], DACH_GRANICA_M] } });
    }
    // ten sam obrys w 3D: taśma na dachu bryły (odswiezObrysNaDachu)
    map.addSource("moje-dach", { type: "geojson", data: emptyFC() });
    map.addLayer({ id: "moje-dach", type: "fill-extrusion", source: "moje-dach",
      layout: { visibility: is3d ? "visible" : "none" },
      paint: { "fill-extrusion-color": OBRYS_KOLOR, "fill-extrusion-opacity": 0.9,
        "fill-extrusion-base": ["get", "h"],
        // słupek na schodku ma własny wierzch (g); taśma — dach + OBRYS_DACH_M
        "fill-extrusion-height": ["coalesce", ["get", "g"], ["+", ["get", "h"], OBRYS_DACH_M]] } });
    map.on("zoomend", odswiezObrysNaDachu);

    if (nowaMapa) { nowaMapa.zainstaluj(map); nowaMapa.pilnujWidoku(map, ustawDane); nowaMapa.przyciskGrup(UI); nowaMapa.legenda(UI, BRYLA_KOLOR); nowaMapa.ikonyLicznika(); window.NowaLegenda?.zainstaluj(UI, nowaMapa); window.NoweEkrany?.zainstaluj(UI, nowaMapa); renderPanel(); }
    czytelneNazwyMapy();   // nazwy nad wypełnieniami i bryłami, pod obiektami
    mapReady = true;
    // warstwa powiatów dokładana wyżej (zaraz po województwach); tu tylko widoczność po mapReady
    applyPodzialMapy();
    dopasujMapeDoPanelu();
    // komunikat „mapa się nie wczytała” mógł wyskoczyć, gdy start trwał dłużej (np. aplikacja w tle)
    document.getElementById("map-niedostepna")?.remove();
    syncZonesButton();
    refreshZones(true);
    if (state) { updateVoivStates(); updateAdsb(); }
    /* Ekran startowy jest ZAWSZE ten sam: Polska i cała Ukraina. Skok na zapisane
       województwo startował tak blisko, że nie było widać, skąd nadlatują obiekty —
       a to jest właśnie powód, dla którego ktoś otwiera tę mapę. Do swojego regionu
       wraca się przyciskiem „mój region". */
    fitAll(true);
    requestAnimationFrame(animate);
  });
}

const emptyFC = () => ({ type: "FeatureCollection", features: [] });

/* ══ strefy PAŻP — warstwa czysto informacyjna ═════════════════════════════
   Świadoma decyzja: strefy NIE wchodzą do punktacji i nie wywołują alarmu.
   Aktywacja strefy jest skutkiem decyzji wojska, a nie niezależnym pomiarem
   zagrożenia — dołożenie jej do sumy podwajałoby to samo zdarzenie. Ale bez
   niej użytkownik nie widział rzeczy najbardziej namacalnej: że właśnie
   zamknięto kawałek nieba nad jego głową. Stąd osobna warstwa i osobna karta. */
/* Strefa „cicha" to taka, której WŁĄCZENIA nie widzieliśmy: albo stoi tu od
   dawna, albo była już aktywna, gdy Strażnik startował. Nad Polską stoi
   codziennie ~30 takich stref (pomiar 12.09.2026) — wypełnione bryłami zalewały
   całą mapę i wyglądały jak alarm w każdym województwie. Dlatego tło dostaje
   sam kontur, a bryłę tylko to, co realnie właśnie włączono. */
const ZONE_QUIET = ["any", ["==", ["get", "standing"], true],
                           ["==", ["get", "atBoot"], true]];
/* Świeża strefa była żółta jak „podwyższona uwaga” i ginęła na żółtym powiecie (uwaga czytelnika
   21.12.2026). Teraz limonkowa z ciemną podkładką (wybór usera): tej barwy nie ma żaden poziom alarmu ani
   fioletowa strefa stała. */
const ZONE_COLOR = ["case", ZONE_QUIET, "#b39ddb", "#b8f135"];
const ZONE_TTL_MS = 4 * 60 * 1000;
let zonesData = null, zonesAt = 0, zonesPending = false;
/* Strefy w historii (10.10.2026). Migawka niesie listę [klucz, since, atBoot],
   a geometria i opis przychodzą raz w paczce (`zone_defs`) albo z żywego
   /api/zones. histZonesData = strefy wybranej chwili; null = z tej chwili nie
   mamy zapisu (migawki sprzed wdrożenia, tryb wbudowany) — wtedy warstwa jest
   ukryta, jak wcześniej, zamiast rysować bieżące strefy nad przeszłością.
   zoneRefMs = „teraz” dla karty strefy („aktywna od 3 godz.”) — w historii
   to chwila z suwaka, nie zegar telefonu. */
let srvZoneDefs = {}, histZonesData = null, zoneRefMs = null;
const aktywneStrefy = () => (histMode ? histZonesData : zonesData);
const ZONE_ZMIENNE = ["since", "atBoot", "standing", "baseM", "topM"];
function zapamietajDefinicjeStref(features) {
  for (const f of features || []) {
    const p = f?.properties;
    if (!p?.key || srvZoneDefs[p.key]) continue;
    const props = {};
    for (const [k, v] of Object.entries(p)) if (!ZONE_ZMIENNE.includes(k)) props[k] = v;
    srvZoneDefs[p.key] = { type: "Feature", geometry: f.geometry, properties: props };
  }
}
/* Migawki nagrane przez stronę ZANIM przyszły strefy (start aplikacji: stan
   z serwera bywa szybszy niż /api/zones) nie miały ich wcale — a to właśnie
   najnowsza chwila, którą w historii ogląda się najczęściej (sprawdzone na
   produkcji 10.10.2026). Uzupełniamy tylko świeże, najwyżej 5 min przed
   odczytem stref: zestaw zmienia się rzadko (raz na dobę o 6:00, a zniknięcie
   strefy serwer i tak trzyma przez karencję). Starszych nie ruszamy — dla nich
   zostaje „brak zapisu”, nie zgadujemy. */
const STREFY_UZUPELNIJ_MS = 5 * 60 * 1000;
function uzupelnijStrefyMigawek(features, odczytMs) {
  const zones = (features || []).filter(f => f.properties?.key)
    .map(f => [f.properties.key, f.properties.since || 0, !!f.properties.atBoot]);
  for (const sn of srvSnaps)
    if (!Array.isArray(sn.zones) && sn.t >= odczytMs - STREFY_UZUPELNIJ_MS && sn.t <= odczytMs)
      sn.zones = zones;
}
/* Warstwa stref dla migawki: null, gdy migawka nie ma pola `zones`. Klucz bez
   definicji pomijamy — lepiej brak jednej strefy niż wymyślony kształt. */
function strefyZMigawki(snap, whenMs) {
  if (!snap || !Array.isArray(snap.zones)) return null;
  const features = [];
  for (const [key, since, atBoot] of snap.zones) {
    const def = srvZoneDefs[key];
    if (!def) continue;
    const p = { ...def.properties, since, atBoot: !!atBoot,
                // jak na serwerze: strefa stojąca dłużej niż dobę to stan, nie zdarzenie
                standing: since > 0 && whenMs / 1000 - since > 24 * 3600 };
    p.baseM = zoneAltM(p.lower);
    p.topM = Math.max(zoneAltM(p.upper), p.baseM + 400);
    features.push({ type: "Feature", geometry: def.geometry, properties: p });
  }
  return { type: "FeatureCollection", features };
}

function zonesOn() {
  try { return localStorage.getItem("straznik_zones") !== "0"; } catch { return true; }
}

/* GND / A020 / F095 → metry. PAŻP podaje pułap tekstem: GND to ziemia,
   A0xx i F0xx to setki stóp (A = nad terenem, F = poziom lotu). */
function zoneAltM(v) {
  const t = String(v == null ? "" : v).trim().toUpperCase();
  if (!t || t === "GND" || t === "SFC") return 0;
  const m = t.match(/^[AF](\d+)$/);
  if (m) return +m[1] * 100 * 0.3048;
  const n = parseFloat(t);
  return isNaN(n) ? 0 : n * 0.3048;
}
function zoneAltText(v) {
  const t = String(v == null ? "" : v).trim().toUpperCase();
  if (!t) return "?";
  if (t === "GND" || t === "SFC") return UI.t("ziemia", "ground", "земля");
  const m = zoneAltM(t);
  return m ? `${t} (${(m / 1000).toFixed(1).replace(".", UI.t(",", ".", ","))} km)` : t;
}

async function refreshZones(force) {
  if (zonesPending) return;
  // W historii warstwa pokazuje strefy z migawki (applyZones), więc odpytywanie
  // serwera byłoby ruchem za nic. Po wyjściu exitHistory dociąga świeże.
  if (histMode) { applyZones(); return; }
  if (!force && Date.now() - zonesAt < ZONE_TTL_MS) return;
  syncZonesButton();
  if (!zonesOn()) return;
  const base = apiBase();
  // Tryb wbudowany liczy fuzję na telefonie, ale geometrii stref nie ma skąd
  // wziąć — endpoint jest tylko na serwerze. Warstwa po prostu zostaje pusta.
  if (!base || standalone) return;
  zonesPending = true;
  try {
    const r = await fetch(base + "/api/zones", { signal: timeoutSignal(12000), cache: "no-store" });
    if (!r.ok) throw new Error("zones unavailable");
    const j = await r.json();
    if (base !== apiBase() || standalone) return;   // serwer zmieniony w locie
    const fc = j.zones && Array.isArray(j.zones.features) ? j.zones : emptyFC();
    for (const f of fc.features) {
      const p = f.properties || (f.properties = {});
      p.baseM = zoneAltM(p.lower);
      // minimum 400 m grubości, inaczej płaska strefa znika przy pochyleniu mapy
      p.topM = Math.max(zoneAltM(p.upper), p.baseM + 400);
    }
    zonesData = fc; zonesAt = Date.now();
    zapamietajDefinicjeStref(fc.features);   // dla historii nagrywanej na żywo
    uzupelnijStrefyMigawek(fc.features, zonesAt);
    applyZones();
    /* Panel przerysowuje się dopiero przy następnym stanie z serwera, więc bez
       tego plakietki stref pojawiały się w kartach województw z opóźnieniem —
       po świeżym starcie aplikacji nie było ich wcale. */
    if (state) renderPanel();
  } catch { /* strefy są dodatkiem — ich brak niczego nie blokuje */ }
  finally { zonesPending = false; }
}

function applyZones() {
  if (!mapReady || !map.getSource("strefy")) return;
  /* W historii rysujemy strefy Z TAMTEJ CHWILI (histZonesData), a gdy migawka
     ich nie zapisała — warstwa jest UKRYTA. Nigdy bieżących.

     Do 07.10.2026 suwak rysował BIEŻĄCY zestaw nad przeszłą sytuacją. PAŻP rotuje
     cały zestaw raz na dobę o 06:00 UTC (pomiar 07.10.2026: 33 z 34 stref
     zaczynały dokładnie o tej godzinie), więc przez pół doby okno 12 h sięgało
     przed rotację. Gorzej: strefa zdjęta znika z bieżącego zestawu zupełnie —
     a to właśnie strefy doraźne, otwierane w trakcie zdarzenia, są w historii
     najważniejsze. Odtwarzany atak wyglądał więc na odbyty przy otwartym niebie.
     Od 10.10.2026 migawka zapisuje klucze stref (pansa.zones_snapshot). */
  const dane = aktywneStrefy();
  const on = zonesOn() && !!dane;
  map.getSource("strefy").setData(on ? dane : emptyFC());
  for (const id of ["strefy-3d", "strefy-tlo", "strefy-podklad", "strefy-line", "strefy-hit"])
    if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
}

function syncZonesButton() {
  const b = document.getElementById("btn-zones");
  if (!b) return;
  // W trybie wbudowanym nie ma czego pokazywać, więc przycisk znika zamiast
  // udawać, że działa. Tak samo w historii, gdy wybrana chwila nie ma zapisu
  // stref: warstwa jest wtedy ukryta i przełącznik nie miałby czego przełączyć.
  b.style.display = (standalone || !apiBase() || (histMode && !histZonesData)) ? "none" : "";
  const on = zonesOn();
  b.setAttribute("aria-pressed", on ? "true" : "false");
  const t = on ? (UI.t("Ukryj strefy PAŻP", "Hide PAŻP zones", "Сховати зони PAŻP"))
               : (UI.t("Pokaż strefy PAŻP", "Show PAŻP zones", "Показати зони PAŻP"));
  b.title = t; b.setAttribute("aria-label", t);
  const label = b.querySelector("span");
  if (label) label.textContent = UI.t("strefy", "zones", "зони");
}

/* ── karta strefy: po ludzku, bez żargonu lotniczego ─────────────────────── */
const ZONE_KIND = {
  D:     ["strefa niebezpieczna (D)", "danger area (D)", "небезпечна зона (D)"],
  R:     ["strefa ograniczona (R)", "restricted area (R)", "зона обмежень (R)"],
  P:     ["strefa zakazana (P)", "prohibited area (P)", "заборонена зона (P)"],
  NPZ:   ["strefa zakazu lotów (NPZ)", "no-flight zone (NPZ)", "зона заборони польотів (NPZ)"],
  ADHOC: ["strefa doraźna (ADHOC)", "ad-hoc zone (ADHOC)", "тимчасова зона (ADHOC)"],
  TSA:   ["strefa czasowo wydzielona (TSA)", "temporary segregated area (TSA)", "тимчасово виділена зона (TSA)"],
  TRA:   ["strefa czasowo rezerwowana (TRA)", "temporary reserved area (TRA)", "тимчасово зарезервована зона (TRA)"],
  MRT:   ["trasa lotów wojskowych (MRT)", "military training route (MRT)", "маршрут військових польотів (MRT)"],
};
const ZONE_MEANING = {
  D: ["Nad tym obszarem odbywa się działalność niebezpieczna dla lotnictwa — najczęściej strzelania albo ćwiczenia wojskowe.",
      "Activity hazardous to aircraft takes place here — usually live firing or military exercises.",
      "Над цією територією відбувається небезпечна для авіації діяльність — найчастіше стрільби або військові навчання."],
  R: ["Loty w tym obszarze są ograniczone: wejść może tylko ten, kto ma zgodę.",
      "Flights here are restricted: only aircraft with clearance may enter.",
      "Польоти тут обмежені: увійти може лише той, хто має дозвіл."],
  P: ["Loty w tym obszarze są zakazane.", "Flights here are prohibited.", "Польоти в цій зоні заборонені."],
  NPZ: ["Zakaz lotów — obszar zamknięty dla ruchu lotniczego.",
        "No-flight zone — the area is closed to air traffic.",
        "Заборона польотів — простір закритий для авіаційного руху."],
  ADHOC: ["Strefa powołana doraźnie, zwykle na kilka–kilkanaście godzin, decyzją podjętą tego samego dnia.",
          "A zone raised at short notice, usually for a few hours, on a same-day decision.",
          "Зона, створена нашвидкуруч, зазвичай на кілька годин, рішенням того самого дня."],
  TSA: ["Kawałek nieba wydzielony na czas ćwiczeń lub lotów wojskowych — na ten czas zwykły ruch go omija.",
        "A block of airspace segregated for military training or operations — ordinary traffic routes around it.",
        "Ділянка неба, виділена на час навчань або військових польотів — звичайний рух її тоді обходить."],
  TRA: ["Kawałek nieba zarezerwowany czasowo, najczęściej na loty wojskowe.",
        "A block of airspace reserved temporarily, most often for military flights.",
        "Ділянка неба, зарезервована тимчасово, найчастіше для військових польотів."],
};

function zoneClock(iso) {
  const t = Date.parse(iso);
  if (isNaN(t)) return "?";
  return new Date(t).toLocaleString(UI.t("pl-PL", "en-GB", "uk-UA"),
    { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}
function zoneSinceText(sinceEpochS) {
  const t = Number(sinceEpochS) * 1000;
  if (!t || isNaN(t)) return "";
  // w historii „temu” liczymy od chwili z suwaka, nie od zegara telefonu
  const h = ((histMode && zoneRefMs) || Date.now()) - t;
  if (h < 0) return "";
  return zoneAgoText(h / 3600000);
}
function zoneAgoText(h) {
  if (h < 1) return UI.t(`${Math.max(1, Math.round(h * 60))} min temu`, `${Math.max(1, Math.round(h * 60))} min ago`, `${Math.max(1, Math.round(h * 60))} хв тому`);
  if (h < 48) return UI.t(`${Math.round(h)} godz. temu`, `${Math.round(h)} h ago`, `${Math.round(h)} год тому`);
  return UI.t(`${Math.round(h / 24)} dni temu`, `${Math.round(h / 24)} days ago`, `${Math.round(h / 24)} дн. тому`);
}

/* Przybliżone pole strefy (stopnie² × cos szerokości) — tylko do porównania,
   która z nałożonych stref jest mniejsza. Liczone z pełnej geometrii z
   zonesData, bo geometria z warstwy mapy bywa przycięta do kafelka. */
function zoneArea(f) {
  const g = f?.geometry;
  const polys = g?.type === "Polygon" ? [g.coordinates] : g?.type === "MultiPolygon" ? g.coordinates : [];
  let area = 0;
  for (const poly of polys) {
    const ring = poly?.[0] || [];
    let s = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++)
      s += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    area += Math.abs(s) / 2 * Math.cos(((ring[0]?.[1]) || 52) * Math.PI / 180);
  }
  return area || Infinity;
}

function openZoneCard(p, overlapping = []) {
  if (!p) return;
  markSelected(null, null);
  const type = String(p.type || "").toUpperCase();
  const kind = UI.t(...(ZONE_KIND[type] || [type, type, type]));
  const standing = p.standing === true || p.standing === "true";
  const zastana = p.atBoot === true || p.atBoot === "true";
  let meaning = UI.t(...(ZONE_MEANING[type] || ["", "", ""]));
  /* Strefa doraźna, która stoi tygodniami, przestaje być doraźna — opis „zwykle
     na kilka godzin" kłóciłby się z wierszem o tym, że to stan (np. EPR134 nad
     pasem przygranicznym, przedłużana od 10.09.2026). */
  if (standing && type === "ADHOC")
    meaning = UI.t("Strefa powołana decyzją administracyjną. Ta akurat jest przedłużana, więc stoi tygodniami, a nie godzinami.", "A zone raised by an administrative decision. This one keeps being extended, so it stays up for weeks rather than hours.", "Зону створено адміністративним рішенням. Цю конкретну продовжують, тож вона стоїть тижнями, а не годинами.");
  /* Karta jest od v4 (14.10.2026) CIEMNA, jak reszta aplikacji — wcześniej była
     biała i te same barwy trzeba było przyciemniać. Na ciemnym szkle jasne wersje
     trzymają ponad 7:1. Predykat ten sam co na mapie (ZONE_QUIET), żeby kolor
     karty zgadzał się z kolorem konturu. */
  const color = (standing || zastana) ? "#b9a6ee" : "#b8f135";
  /* „Od kiedy” bierzemy z chwili, w której Strażnik zobaczył strefę po raz
     pierwszy, a nie z pola startDate — plan dobowy PAŻP przepisuje tę samą
     strefę codziennie od 06:00 UTC, więc startDate kłamałby o świeżości. */
  const since = zoneSinceText(p.since);
  const time = standing
    ? (UI.t(`Ta strefa stoi tu od dłuższego czasu — to stan, nie nowe zdarzenie.`, `This zone has been standing here for a long time — it is a state, not a new event.`, `Ця зона стоїть тут уже давно — це стан, а не нова подія.`))
    : (p.atBoot === true || p.atBoot === "true")
      ? (UI.t("Strefa była już aktywna, gdy Strażnik zaczął obserwację — mogła zostać włączona wcześniej.", "The zone was already active when Strażnik started watching — it may have been switched on earlier.", "Зона вже була активна, коли Strażnik почав спостереження — її могли ввімкнути раніше."))
      : (UI.t(`Strażnik zobaczył jej włączenie ${since || "niedawno"}.`, `Strażnik saw it switch on ${since || "recently"}.`, `Strażnik побачив її ввімкнення ${since || "нещодавно"}.`));
  /* PAŻP publikuje plan DOBOWY: pole „koniec" to koniec dzisiejszej rezerwacji,
     a nie koniec strefy. EPR134 nad pasem przygranicznym jest powołana NOTAM-em
     do grudnia 2026, a feed podawał dla niej 13.09 — karta obiecywała zniesienie,
     którego nie będzie (zgłoszone 12.09.2026). Nie nazywamy tego końcem strefy. */
  const untilRaw = zoneClock(p.end);
  const until = untilRaw === "?" ? ""
    : `${UI.t("Rezerwacja do", "Reserved until", "Резервація до")}: <b>${esc2(untilRaw)}</b>
       <span style="color:#9aa6be">${UI.t("(koniec dzisiejszej rezerwacji — PAŻP publikuje plan dobowy, strefa bywa przedłużana)", "(end of today’s slot — PAŻP publishes day by day and a zone can be renewed)", "(кінець сьогоднішньої резервації — PAŻP публікує добовий план, зону часто продовжують)")}</span><br>`;
  showCard(`
    <div class="zone-head"><b style="color:${color}">▦ ${esc2(String(p.designator || "—"))}</b>
      <span style="color:#8fa3c4"><span class="kropka">· </span>${esc2(kind)}</span></div>
    ${meaning ? `<span>${esc2(meaning)}</span><br>` : ""}
    <span style="color:#8fa3c4">${esc2(time)}</span><br>
    ${until}
    ${UI.t("Pułap", "Altitude band", "Стеля")}: <b>${esc2(zoneAltText(p.lower))} – ${esc2(zoneAltText(p.upper))}</b><br>
    ${p.voiv ? `<button type="button" class="chip btn-zone-voiv" data-voiv="${esc2(p.voiv)}"
        style="margin:5px 0 6px">${UI.t("Województwo", "Province", "Воєводство")}: ${esc2(UI.voiv(p.voiv))} ›</button><br>` : ""}
    ${p.remarks ? `<span style="color:#9aa6be">${UI.t("Adnotacja PAŻP", "PAŻP note", "Примітка PAŻP")}: ${esc2(String(p.remarks))}</span><br>` : ""}
    ${overlapping.length ? `<span style="color:#9aa6be">${UI.t("W tym miejscu są też", "Other zones at this spot", "У цьому місці є також")}:</span>
      ${overlapping.map(d => `<button type="button" class="chip btn-zone-other" data-zone="${esc2(d)}"
        style="margin:3px 4px 3px 0">${esc2(d)}</button>`).join("")}<br>` : ""}
    <span style="color:#9aa6be">${UI.t("To informacja, nie alarm. Sama warstwa stref nie dodaje punktów — punktuje tylko rzadka strefa D, R, NPZ albo ADHOC od ziemi nad ścianą wschodnią lub północą, niewidziana od 7 dni (0,5–1 pkt), i wtedy pojawia się w sygnałach. Źródło: PAŻP (AUP/UUP).", "This is information, not an alert. The zone layer itself adds no points — only a rare D, R, NPZ or ADHOC zone from the ground up over the eastern border or the north, not seen for 7 days, scores (0.5–1 pt) and then appears among the signals. Source: PAŻP (AUP/UUP).", "Це інформація, а не тривога. Сам шар зон балів не додає — бали дає лише рідкісна зона D, R, NPZ або ADHOC від землі над східною стіною чи північчю, не бачена 7 днів (0,5–1 бала), і тоді вона з'являється в сигналах. Джерело: PAŻP (AUP/UUP).")}</span>`, { big: true });
}

/* Dotknięcie wnętrza dużej strefy trafia w strefę, nie w województwo — bez tego
   przycisku województwo w całości przykryte strefą byłoby na mapie nieklikalne. */
document.addEventListener("click", (e) => {
  const z = e.target.closest?.(".btn-zone-other");
  if (z) { e.stopPropagation(); openZoneByName(z.dataset.zone); }
});
document.addEventListener("click", (e) => {
  const b = e.target.closest?.(".btn-zone-voiv");
  if (!b) return;
  hideCard();
  openCard(b.dataset.voiv);
});

document.getElementById("btn-zones")?.addEventListener("click", () => {
  const next = !zonesOn();
  try { localStorage.setItem("straznik_zones", next ? "1" : "0"); } catch {}
  syncZonesButton();
  if (next) refreshZones(true); else applyZones();
});


/* ── karta samolotu: kraj z zakresu hex, lokalne zdjęcie modelu, ślad ────── */
const adsbByHex = new Map();     // hex → pełny obiekt maszyny (właściwe typy)
const historyAdsbByHex = new Map();
let historyAdsbTime = null;
const adsbTrails = new Map();    // hex → [{lat,lon,t}] — własny zapis trasy
let followHex = null;            // śledzona maszyna (kamera + rysowany ślad)
let popupSeq = 0;

/* Zakresy adresów 24-bit ICAO → kraj rejestracji (pełny podział z załącznika 10 ICAO, tom III, rozdz. 9).
   Do 26.12.2026 było tu 26 krajów i np. algierski C-130 7T-WHO (hex 0a400e) miał kartę bez kraju —
   a ludzie z pustej karty wnioskowali „NATO”. Tabela powstała z dwóch publicznych zestawień tego załącznika
   (tar1090 i dump1090): zostały tylko zakresy zgodne w obu, a gdzie się różnią — część wspólna. Błędna flaga
   jest gorsza niż jej brak, więc adres spoza tabeli to „kraj rejestracji: nieustalony”. Zakresy zagnieżdżone
   (terytoria brytyjskie w zakresie Wielkiej Brytanii, Hongkong w zakresie Chin) — wygrywa węższy.
   Nazwy „Rosja” i „Białoruś” oraz ich zakresy czyta isForeign() (Obce maszyny, dziennik, licznik) — bez zmian,
   pilnuje test_kraj_rejestracji.cjs. [od, do, kod ISO, nazwa polska] */
const ICAO_RANGES = [
  [0x004000, 0x0043FF, "ZW", "Zimbabwe"], [0x006000, 0x006FFF, "MZ", "Mozambik"], [0x008000, 0x00FFFF, "ZA", "Republika Południowej Afryki"],
  [0x010000, 0x017FFF, "EG", "Egipt"], [0x018000, 0x01FFFF, "LY", "Libia"], [0x020000, 0x027FFF, "MA", "Maroko"],
  [0x028000, 0x02FFFF, "TN", "Tunezja"], [0x030000, 0x0303FF, "BW", "Botswana"], [0x032000, 0x032FFF, "BI", "Burundi"],
  [0x034000, 0x034FFF, "CM", "Kamerun"], [0x035000, 0x0353FF, "KM", "Komory"], [0x036000, 0x036FFF, "CG", "Kongo"],
  [0x038000, 0x038FFF, "CI", "Côte d’Ivoire"], [0x03E000, 0x03EFFF, "GA", "Gabon"], [0x040000, 0x040FFF, "ET", "Etiopia"],
  [0x042000, 0x042FFF, "GQ", "Gwinea Równikowa"], [0x044000, 0x044FFF, "GH", "Ghana"], [0x046000, 0x046FFF, "GN", "Gwinea"],
  [0x048000, 0x0483FF, "GW", "Gwinea Bissau"], [0x04A000, 0x04A3FF, "LS", "Lesotho"], [0x04C000, 0x04CFFF, "KE", "Kenia"],
  [0x050000, 0x050FFF, "LR", "Liberia"], [0x054000, 0x054FFF, "MG", "Madagaskar"], [0x058000, 0x058FFF, "MW", "Malawi"],
  [0x05A000, 0x05A3FF, "MV", "Malediwy"], [0x05C000, 0x05CFFF, "ML", "Mali"], [0x05E000, 0x05E3FF, "MR", "Mauretania"],
  [0x060000, 0x0603FF, "MU", "Mauritius"], [0x062000, 0x062FFF, "NE", "Niger"], [0x064000, 0x064FFF, "NG", "Nigeria"],
  [0x068000, 0x068FFF, "UG", "Uganda"], [0x06A000, 0x06A3FF, "QA", "Katar"], [0x06C000, 0x06CFFF, "CF", "Republika Środkowoafrykańska"],
  [0x06E000, 0x06EFFF, "RW", "Rwanda"], [0x070000, 0x070FFF, "SN", "Senegal"], [0x074000, 0x0743FF, "SC", "Seszele"],
  [0x076000, 0x0763FF, "SL", "Sierra Leone"], [0x078000, 0x078FFF, "SO", "Somalia"], [0x07A000, 0x07A3FF, "SZ", "Eswatini"],
  [0x07C000, 0x07CFFF, "SD", "Sudan"], [0x080000, 0x080FFF, "TZ", "Tanzania"], [0x084000, 0x084FFF, "TD", "Czad"],
  [0x088000, 0x088FFF, "TG", "Togo"], [0x08A000, 0x08AFFF, "ZM", "Zambia"], [0x08C000, 0x08CFFF, "CD", "Demokratyczna Republika Konga"],
  [0x090000, 0x090FFF, "AO", "Angola"], [0x094000, 0x0943FF, "BJ", "Benin"], [0x096000, 0x0963FF, "CV", "Republika Zielonego Przylądka"],
  [0x098000, 0x0983FF, "DJ", "Dżibuti"], [0x09A000, 0x09AFFF, "GM", "Gambia"], [0x09C000, 0x09CFFF, "BF", "Burkina Faso"],
  [0x09E000, 0x09E3FF, "ST", "Wyspy Świętego Tomasza i Książęca"], [0x0A0000, 0x0A7FFF, "DZ", "Algieria"], [0x0A8000, 0x0A8FFF, "BS", "Bahamy"],
  [0x0AA000, 0x0AA3FF, "BB", "Barbados"], [0x0AB000, 0x0AB3FF, "BZ", "Belize"], [0x0AC000, 0x0ACFFF, "CO", "Kolumbia"],
  [0x0AE000, 0x0AEFFF, "CR", "Kostaryka"], [0x0B0000, 0x0B0FFF, "CU", "Kuba"], [0x0B2000, 0x0B2FFF, "SV", "Salwador"],
  [0x0B4000, 0x0B4FFF, "GT", "Gwatemala"], [0x0B6000, 0x0B6FFF, "GY", "Gujana"], [0x0B8000, 0x0B8FFF, "HT", "Haiti"],
  [0x0BA000, 0x0BAFFF, "HN", "Honduras"], [0x0BC000, 0x0BC3FF, "VC", "Saint Vincent i Grenadyny"], [0x0BE000, 0x0BEFFF, "JM", "Jamajka"],
  [0x0C0000, 0x0C0FFF, "NI", "Nikaragua"], [0x0C2000, 0x0C2FFF, "PA", "Panama"], [0x0C4000, 0x0C4FFF, "DO", "Dominikana"],
  [0x0C6000, 0x0C6FFF, "TT", "Trynidad i Tobago"], [0x0C8000, 0x0C8FFF, "SR", "Surinam"], [0x0CA000, 0x0CA3FF, "AG", "Antigua i Barbuda"],
  [0x0CC000, 0x0CC3FF, "GD", "Grenada"], [0x0D0000, 0x0D7FFF, "MX", "Meksyk"], [0x0D8000, 0x0DFFFF, "VE", "Wenezuela"],
  [0x100000, 0x1FFFFF, "RU", "Rosja"], [0x201000, 0x2013FF, "NA", "Namibia"], [0x202000, 0x2023FF, "ER", "Erytrea"],
  [0x300000, 0x33FFFF, "IT", "Włochy"], [0x340000, 0x37FFFF, "ES", "Hiszpania"], [0x380000, 0x3BFFFF, "FR", "Francja"],
  [0x3C0000, 0x3FFFFF, "DE", "Niemcy"], [0x400000, 0x43FFFF, "GB", "Wielka Brytania"], [0x400000, 0x4001BF, "BM", "Bermudy"],
  [0x4001C0, 0x4001FF, "KY", "Kajmany"], [0x400300, 0x4003FF, "TC", "Turks i Caicos"], [0x424135, 0x4241F2, "KY", "Kajmany"],
  [0x424200, 0x4246FF, "BM", "Bermudy"], [0x424700, 0x424899, "KY", "Kajmany"], [0x424B00, 0x424BFF, "IM", "Wyspa Man"],
  [0x43BE00, 0x43BEFF, "BM", "Bermudy"], [0x43E700, 0x43EAFD, "IM", "Wyspa Man"], [0x43EAFE, 0x43EEFF, "GG", "Guernsey"],
  [0x440000, 0x447FFF, "AT", "Austria"], [0x448000, 0x44FFFF, "BE", "Belgia"], [0x450000, 0x457FFF, "BG", "Bułgaria"],
  [0x458000, 0x45FFFF, "DK", "Dania"], [0x460000, 0x467FFF, "FI", "Finlandia"], [0x468000, 0x46FFFF, "GR", "Grecja"],
  [0x470000, 0x477FFF, "HU", "Węgry"], [0x478000, 0x47FFFF, "NO", "Norwegia"], [0x480000, 0x487FFF, "NL", "Holandia"],
  [0x488000, 0x48FFFF, "PL", "Polska"], [0x490000, 0x497FFF, "PT", "Portugalia"], [0x498000, 0x49FFFF, "CZ", "Czechy"],
  [0x4A0000, 0x4A7FFF, "RO", "Rumunia"], [0x4A8000, 0x4AFFFF, "SE", "Szwecja"], [0x4B0000, 0x4B7FFF, "CH", "Szwajcaria"],
  [0x4B8000, 0x4BFFFF, "TR", "Turcja"], [0x4C0000, 0x4C7FFF, "RS", "Serbia"], [0x4C8000, 0x4C83FF, "CY", "Cypr"],
  [0x4CA000, 0x4CAFFF, "IE", "Irlandia"], [0x4CC000, 0x4CCFFF, "IS", "Islandia"], [0x4D0000, 0x4D03FF, "LU", "Luksemburg"],
  [0x4D2000, 0x4D23FF, "MT", "Malta"], [0x4D4000, 0x4D43FF, "MC", "Monako"], [0x500000, 0x5003FF, "SM", "San Marino"],
  [0x501000, 0x5013FF, "AL", "Albania"], [0x501C00, 0x501FFF, "HR", "Chorwacja"], [0x502C00, 0x502FFF, "LV", "Łotwa"],
  [0x503C00, 0x503FFF, "LT", "Litwa"], [0x504C00, 0x504FFF, "MD", "Mołdawia"], [0x505C00, 0x505FFF, "SK", "Słowacja"],
  [0x506C00, 0x506FFF, "SI", "Słowenia"], [0x507C00, 0x507FFF, "UZ", "Uzbekistan"], [0x508000, 0x50FFFF, "UA", "Ukraina"],
  [0x510000, 0x5103FF, "BY", "Białoruś"], [0x511000, 0x5113FF, "EE", "Estonia"], [0x513000, 0x5133FF, "BA", "Bośnia i Hercegowina"],
  [0x514000, 0x5143FF, "GE", "Gruzja"], [0x515000, 0x5153FF, "TJ", "Tadżykistan"], [0x516000, 0x5163FF, "ME", "Czarnogóra"],
  [0x600000, 0x6003FF, "AM", "Armenia"], [0x600800, 0x600BFF, "AZ", "Azerbejdżan"], [0x601000, 0x6013FF, "KG", "Kirgistan"],
  [0x601800, 0x601BFF, "TM", "Turkmenistan"], [0x680000, 0x6803FF, "BT", "Bhutan"], [0x681000, 0x6813FF, "FM", "Mikronezja"],
  [0x682000, 0x6823FF, "MN", "Mongolia"], [0x683000, 0x6833FF, "KZ", "Kazachstan"], [0x684000, 0x6843FF, "PW", "Palau"],
  [0x700000, 0x700FFF, "AF", "Afganistan"], [0x702000, 0x702FFF, "BD", "Bangladesz"], [0x704000, 0x704FFF, "MM", "Mjanma (Birma)"],
  [0x706000, 0x706FFF, "KW", "Kuwejt"], [0x708000, 0x708FFF, "LA", "Laos"], [0x70A000, 0x70AFFF, "NP", "Nepal"],
  [0x70C000, 0x70C3FF, "OM", "Oman"], [0x70E000, 0x70EFFF, "KH", "Kambodża"], [0x710000, 0x717FFF, "SA", "Arabia Saudyjska"],
  [0x718000, 0x71FFFF, "KR", "Korea Południowa"], [0x720000, 0x727FFF, "KP", "Korea Północna"], [0x728000, 0x72FFFF, "IQ", "Irak"],
  [0x730000, 0x737FFF, "IR", "Iran"], [0x738000, 0x73FFFF, "IL", "Izrael"], [0x740000, 0x747FFF, "JO", "Jordania"],
  [0x748000, 0x74FFFF, "LB", "Liban"], [0x750000, 0x757FFF, "MY", "Malezja"], [0x758000, 0x75FFFF, "PH", "Filipiny"],
  [0x760000, 0x767FFF, "PK", "Pakistan"], [0x768000, 0x76FFFF, "SG", "Singapur"], [0x770000, 0x777FFF, "LK", "Sri Lanka"],
  [0x778000, 0x77FFFF, "SY", "Syria"], [0x780000, 0x7BFFFF, "CN", "Chiny"], [0x789000, 0x789FFF, "HK", "Hongkong"],
  [0x7C0000, 0x7FFFFF, "AU", "Australia"], [0x800000, 0x83FFFF, "IN", "Indie"], [0x840000, 0x87FFFF, "JP", "Japonia"],
  [0x880000, 0x887FFF, "TH", "Tajlandia"], [0x888000, 0x88FFFF, "VN", "Wietnam"], [0x890000, 0x890FFF, "YE", "Jemen"],
  [0x894000, 0x894FFF, "BH", "Bahrajn"], [0x895000, 0x8953FF, "BN", "Brunei"], [0x896000, 0x896FFF, "AE", "Zjednoczone Emiraty Arabskie"],
  [0x897000, 0x8973FF, "SB", "Wyspy Salomona"], [0x898000, 0x898FFF, "PG", "Papua-Nowa Gwinea"], [0x8A0000, 0x8A7FFF, "ID", "Indonezja"],
  [0x900000, 0x9003FF, "MH", "Wyspy Marshalla"], [0x901000, 0x9013FF, "CK", "Wyspy Cooka"], [0x902000, 0x9023FF, "WS", "Samoa"],
  [0xA00000, 0xAFFFFF, "US", "USA"], [0xC00000, 0xC3FFFF, "CA", "Kanada"], [0xC80000, 0xC87FFF, "NZ", "Nowa Zelandia"],
  [0xC88000, 0xC88FFF, "FJ", "Fidżi"], [0xC8A000, 0xC8A3FF, "NR", "Nauru"], [0xC8C000, 0xC8C3FF, "LC", "Saint Lucia"],
  [0xC8D000, 0xC8D3FF, "TO", "Tonga"], [0xC8E000, 0xC8E3FF, "KI", "Kiribati"], [0xC90000, 0xC903FF, "VU", "Vanuatu"],
  [0xE00000, 0xE3FFFF, "AR", "Argentyna"], [0xE40000, 0xE7FFFF, "BR", "Brazylia"], [0xE80000, 0xE80FFF, "CL", "Chile"],
  [0xE84000, 0xE84FFF, "EC", "Ekwador"], [0xE88000, 0xE88FFF, "PY", "Paragwaj"], [0xE8C000, 0xE8CFFF, "PE", "Peru"],
  [0xE90000, 0xE90FFF, "UY", "Urugwaj"], [0xE94000, 0xE94FFF, "BO", "Boliwia"],
];
const COUNTRY_EN = {"Zimbabwe":"Zimbabwe", "Mozambik":"Mozambique", "Republika Południowej Afryki":"South Africa", "Egipt":"Egypt", "Libia":"Libya", "Maroko":"Morocco", "Tunezja":"Tunisia", "Botswana":"Botswana", "Burundi":"Burundi", "Kamerun":"Cameroon", "Komory":"Comoros", "Kongo":"Congo - Brazzaville", "Côte d’Ivoire":"Côte d’Ivoire", "Gabon":"Gabon", "Etiopia":"Ethiopia", "Gwinea Równikowa":"Equatorial Guinea", "Ghana":"Ghana", "Gwinea":"Guinea", "Gwinea Bissau":"Guinea-Bissau", "Lesotho":"Lesotho", "Kenia":"Kenya", "Liberia":"Liberia", "Madagaskar":"Madagascar", "Malawi":"Malawi", "Malediwy":"Maldives", "Mali":"Mali", "Mauretania":"Mauritania", "Mauritius":"Mauritius", "Niger":"Niger", "Nigeria":"Nigeria", "Uganda":"Uganda", "Katar":"Qatar", "Republika Środkowoafrykańska":"Central African Republic", "Rwanda":"Rwanda", "Senegal":"Senegal", "Seszele":"Seychelles", "Sierra Leone":"Sierra Leone", "Somalia":"Somalia", "Eswatini":"Eswatini", "Sudan":"Sudan", "Tanzania":"Tanzania", "Czad":"Chad", "Togo":"Togo", "Zambia":"Zambia", "Demokratyczna Republika Konga":"Congo - Kinshasa", "Angola":"Angola", "Benin":"Benin", "Republika Zielonego Przylądka":"Cape Verde", "Dżibuti":"Djibouti", "Gambia":"Gambia", "Burkina Faso":"Burkina Faso", "Wyspy Świętego Tomasza i Książęca":"São Tomé & Príncipe", "Algieria":"Algeria", "Bahamy":"Bahamas", "Barbados":"Barbados", "Belize":"Belize", "Kolumbia":"Colombia", "Kostaryka":"Costa Rica", "Kuba":"Cuba", "Salwador":"El Salvador", "Gwatemala":"Guatemala", "Gujana":"Guyana", "Haiti":"Haiti", "Honduras":"Honduras", "Saint Vincent i Grenadyny":"St. Vincent & Grenadines", "Jamajka":"Jamaica", "Nikaragua":"Nicaragua", "Panama":"Panama", "Dominikana":"Dominican Republic", "Trynidad i Tobago":"Trinidad & Tobago", "Surinam":"Suriname", "Antigua i Barbuda":"Antigua & Barbuda", "Grenada":"Grenada", "Meksyk":"Mexico", "Wenezuela":"Venezuela", "Rosja":"Russia", "Namibia":"Namibia", "Erytrea":"Eritrea", "Włochy":"Italy", "Hiszpania":"Spain", "Francja":"France", "Niemcy":"Germany", "Wielka Brytania":"United Kingdom", "Bermudy":"Bermuda", "Kajmany":"Cayman Islands", "Turks i Caicos":"Turks & Caicos Islands", "Wyspa Man":"Isle of Man", "Guernsey":"Guernsey", "Austria":"Austria", "Belgia":"Belgium", "Bułgaria":"Bulgaria", "Dania":"Denmark", "Finlandia":"Finland", "Grecja":"Greece", "Węgry":"Hungary", "Norwegia":"Norway", "Holandia":"Netherlands", "Polska":"Poland", "Portugalia":"Portugal", "Czechy":"Czechia", "Rumunia":"Romania", "Szwecja":"Sweden", "Szwajcaria":"Switzerland", "Turcja":"Türkiye", "Serbia":"Serbia", "Cypr":"Cyprus", "Irlandia":"Ireland", "Islandia":"Iceland", "Luksemburg":"Luxembourg", "Malta":"Malta", "Monako":"Monaco", "San Marino":"San Marino", "Albania":"Albania", "Chorwacja":"Croatia", "Łotwa":"Latvia", "Litwa":"Lithuania", "Mołdawia":"Moldova", "Słowacja":"Slovakia", "Słowenia":"Slovenia", "Uzbekistan":"Uzbekistan", "Ukraina":"Ukraine", "Białoruś":"Belarus", "Estonia":"Estonia", "Bośnia i Hercegowina":"Bosnia & Herzegovina", "Gruzja":"Georgia", "Tadżykistan":"Tajikistan", "Czarnogóra":"Montenegro", "Armenia":"Armenia", "Azerbejdżan":"Azerbaijan", "Kirgistan":"Kyrgyzstan", "Turkmenistan":"Turkmenistan", "Bhutan":"Bhutan", "Mikronezja":"Micronesia", "Mongolia":"Mongolia", "Kazachstan":"Kazakhstan", "Palau":"Palau", "Afganistan":"Afghanistan", "Bangladesz":"Bangladesh", "Mjanma (Birma)":"Myanmar (Burma)", "Kuwejt":"Kuwait", "Laos":"Laos", "Nepal":"Nepal", "Oman":"Oman", "Kambodża":"Cambodia", "Arabia Saudyjska":"Saudi Arabia", "Korea Południowa":"South Korea", "Korea Północna":"North Korea", "Irak":"Iraq", "Iran":"Iran", "Izrael":"Israel", "Jordania":"Jordan", "Liban":"Lebanon", "Malezja":"Malaysia", "Filipiny":"Philippines", "Pakistan":"Pakistan", "Singapur":"Singapore", "Sri Lanka":"Sri Lanka", "Syria":"Syria", "Chiny":"China", "Hongkong":"Hong Kong", "Australia":"Australia", "Indie":"India", "Japonia":"Japan", "Tajlandia":"Thailand", "Wietnam":"Vietnam", "Jemen":"Yemen", "Bahrajn":"Bahrain", "Brunei":"Brunei", "Zjednoczone Emiraty Arabskie":"United Arab Emirates", "Wyspy Salomona":"Solomon Islands", "Papua-Nowa Gwinea":"Papua New Guinea", "Indonezja":"Indonesia", "Wyspy Marshalla":"Marshall Islands", "Wyspy Cooka":"Cook Islands", "Samoa":"Samoa", "USA":"United States", "Kanada":"Canada", "Nowa Zelandia":"New Zealand", "Fidżi":"Fiji", "Nauru":"Nauru", "Saint Lucia":"St. Lucia", "Tonga":"Tonga", "Kiribati":"Kiribati", "Vanuatu":"Vanuatu", "Argentyna":"Argentina", "Brazylia":"Brazil", "Chile":"Chile", "Ekwador":"Ecuador", "Paragwaj":"Paraguay", "Peru":"Peru", "Urugwaj":"Uruguay", "Boliwia":"Bolivia"};
const COUNTRY_UK = {"Zimbabwe":"Зімбабве", "Mozambik":"Мозамбік", "Republika Południowej Afryki":"Південно-Африканська Республіка", "Egipt":"Єгипет", "Libia":"Лівія", "Maroko":"Марокко", "Tunezja":"Туніс", "Botswana":"Ботсвана", "Burundi":"Бурунді", "Kamerun":"Камерун", "Komory":"Комори", "Kongo":"Конго – Браззавіль", "Côte d’Ivoire":"Кот-дʼІвуар", "Gabon":"Габон", "Etiopia":"Ефіопія", "Gwinea Równikowa":"Екваторіальна Гвінея", "Ghana":"Гана", "Gwinea":"Гвінея", "Gwinea Bissau":"Гвінея-Бісау", "Lesotho":"Лесото", "Kenia":"Кенія", "Liberia":"Ліберія", "Madagaskar":"Мадагаскар", "Malawi":"Малаві", "Malediwy":"Мальдіви", "Mali":"Малі", "Mauretania":"Мавританія", "Mauritius":"Маврикій", "Niger":"Нігер", "Nigeria":"Нігерія", "Uganda":"Уганда", "Katar":"Катар", "Republika Środkowoafrykańska":"Центральноафриканська Республіка", "Rwanda":"Руанда", "Senegal":"Сенегал", "Seszele":"Сейшельські Острови", "Sierra Leone":"Сьєрра-Леоне", "Somalia":"Сомалі", "Eswatini":"Есватіні", "Sudan":"Судан", "Tanzania":"Танзанія", "Czad":"Чад", "Togo":"Того", "Zambia":"Замбія", "Demokratyczna Republika Konga":"Конго – Кіншаса", "Angola":"Ангола", "Benin":"Бенін", "Republika Zielonego Przylądka":"Кабо-Верде", "Dżibuti":"Джибуті", "Gambia":"Гамбія", "Burkina Faso":"Буркіна-Фасо", "Wyspy Świętego Tomasza i Książęca":"Сан-Томе і Принсіпі", "Algieria":"Алжир", "Bahamy":"Багамські Острови", "Barbados":"Барбадос", "Belize":"Беліз", "Kolumbia":"Колумбія", "Kostaryka":"Коста-Рика", "Kuba":"Куба", "Salwador":"Сальвадор", "Gwatemala":"Гватемала", "Gujana":"Гаяна", "Haiti":"Гаїті", "Honduras":"Гондурас", "Saint Vincent i Grenadyny":"Сент-Вінсент і Гренадіни", "Jamajka":"Ямайка", "Nikaragua":"Нікарагуа", "Panama":"Панама", "Dominikana":"Домініканська Республіка", "Trynidad i Tobago":"Тринідад і Тобаго", "Surinam":"Суринам", "Antigua i Barbuda":"Антигуа і Барбуда", "Grenada":"Гренада", "Meksyk":"Мексика", "Wenezuela":"Венесуела", "Rosja":"Росія", "Namibia":"Намібія", "Erytrea":"Еритрея", "Włochy":"Італія", "Hiszpania":"Іспанія", "Francja":"Франція", "Niemcy":"Німеччина", "Wielka Brytania":"Велика Британія", "Bermudy":"Бермудські Острови", "Kajmany":"Кайманові Острови", "Turks i Caicos":"Острови Теркс і Кайкос", "Wyspa Man":"Острів Мен", "Guernsey":"Гернсі", "Austria":"Австрія", "Belgia":"Бельгія", "Bułgaria":"Болгарія", "Dania":"Данія", "Finlandia":"Фінляндія", "Grecja":"Греція", "Węgry":"Угорщина", "Norwegia":"Норвегія", "Holandia":"Нідерланди", "Polska":"Польща", "Portugalia":"Португалія", "Czechy":"Чехія", "Rumunia":"Румунія", "Szwecja":"Швеція", "Szwajcaria":"Швейцарія", "Turcja":"Туреччина", "Serbia":"Сербія", "Cypr":"Кіпр", "Irlandia":"Ірландія", "Islandia":"Ісландія", "Luksemburg":"Люксембург", "Malta":"Мальта", "Monako":"Монако", "San Marino":"Сан-Марино", "Albania":"Албанія", "Chorwacja":"Хорватія", "Łotwa":"Латвія", "Litwa":"Литва", "Mołdawia":"Молдова", "Słowacja":"Словаччина", "Słowenia":"Словенія", "Uzbekistan":"Узбекистан", "Ukraina":"Україна", "Białoruś":"Білорусь", "Estonia":"Естонія", "Bośnia i Hercegowina":"Боснія і Герцеговина", "Gruzja":"Грузія", "Tadżykistan":"Таджикистан", "Czarnogóra":"Чорногорія", "Armenia":"Вірменія", "Azerbejdżan":"Азербайджан", "Kirgistan":"Киргизстан", "Turkmenistan":"Туркменістан", "Bhutan":"Бутан", "Mikronezja":"Мікронезія", "Mongolia":"Монголія", "Kazachstan":"Казахстан", "Palau":"Палау", "Afganistan":"Афганістан", "Bangladesz":"Бангладеш", "Mjanma (Birma)":"Мʼянма (Бірма)", "Kuwejt":"Кувейт", "Laos":"Лаос", "Nepal":"Непал", "Oman":"Оман", "Kambodża":"Камбоджа", "Arabia Saudyjska":"Саудівська Аравія", "Korea Południowa":"Південна Корея", "Korea Północna":"Північна Корея", "Irak":"Ірак", "Iran":"Іран", "Izrael":"Ізраїль", "Jordania":"Йорданія", "Liban":"Ліван", "Malezja":"Малайзія", "Filipiny":"Філіппіни", "Pakistan":"Пакистан", "Singapur":"Сінгапур", "Sri Lanka":"Шрі-Ланка", "Syria":"Сирія", "Chiny":"Китай", "Hongkong":"Гонконг", "Australia":"Австралія", "Indie":"Індія", "Japonia":"Японія", "Tajlandia":"Таїланд", "Wietnam":"Вʼєтнам", "Jemen":"Ємен", "Bahrajn":"Бахрейн", "Brunei":"Бруней", "Zjednoczone Emiraty Arabskie":"Обʼєднані Арабські Емірати", "Wyspy Salomona":"Соломонові Острови", "Papua-Nowa Gwinea":"Папуа-Нова Гвінея", "Indonezja":"Індонезія", "Wyspy Marshalla":"Маршаллові Острови", "Wyspy Cooka":"Острови Кука", "Samoa":"Самоа", "USA":"США", "Kanada":"Канада", "Nowa Zelandia":"Нова Зеландія", "Fidżi":"Фіджі", "Nauru":"Науру", "Saint Lucia":"Сент-Люсія", "Tonga":"Тонга", "Kiribati":"Кірибаті", "Vanuatu":"Вануату", "Argentyna":"Аргентина", "Brazylia":"Бразилія", "Chile":"Чилі", "Ekwador":"Еквадор", "Paragwaj":"Парагвай", "Peru":"Перу", "Urugwaj":"Уругвай", "Boliwia":"Болівія"};
function flagaISO(iso) {
  return /^[A-Z]{2}$/.test(iso) ? String.fromCodePoint(...[...iso].map((c) => 0x1F1E6 + c.charCodeAt(0) - 65)) : "";
}
function hexCountry(hex) {
  const n = parseInt(hex, 16);
  if (!isFinite(n)) return null;
  let wybrany = null;
  for (const r of ICAO_RANGES) if (n >= r[0] && n <= r[1] && (!wybrany || r[1] - r[0] < wybrany[1] - wybrany[0])) wybrany = r;
  return wybrany ? { name: wybrany[3], iso: wybrany[2], flag: flagaISO(wybrany[2]) } : null;
}
/* Flota NATO E-3A (AWACS) ma rejestrację luksemburską LX-N90442…N90459. Adresy sprawdzone 26.12.2026 na
   30 dniach archiwum mapy: LX-N90442 = 4d03c0 … LX-N90453 = 4d03cb (kolejno co jeden). Napis „NATO” tylko
   przy zgodnym adresie i — gdy źródło ją podaje — rejestracji LX-N; poza tym zwykły Luksemburg. */
function natoAwacs(p) {
  const n = parseInt(p?.hex, 16);
  return isFinite(n) && n >= 0x4D03C0 && n <= 0x4D03D1 && (!p.reg || /^LX-N/i.test(String(p.reg)));
}
const countryText = name => UI.t(name, COUNTRY_EN[name] || name, COUNTRY_UK[name] || COUNTRY_EN[name] || name);

/* Biblioteka modelu: lokalna, bez API wyszukującego po powtarzalnych numerach.
   Brak potwierdzonego wariantu oznacza brak fotografii, nie podobną maszynę. */
async function acPhoto(plane) {
  return window.AircraftPhotos?.select(plane, window.AircraftPhotoCatalog) || null;
}

/* Prędkość nad ziemią podajemy w km/h, bo tak myśli większość czytelników, ale
   w nawiasie zostawiamy węzły ze źródła — czytelnik z 23.09.2026 porównywał nasz
   odczyt z serwisem lotniczym i nie miał jak sprawdzić, czy przeliczyliśmy. */
function speedRow(p) {
  const parts = [];
  if (p.gs != null) parts.push(`${ktToKmh(p.gs)} km/h (${Math.round(p.gs)} kt)`);
  if (p.mach != null) parts.push(`Ma ${(+p.mach).toFixed(2)}`);
  return parts.join(" · ");
}
function headingRow(p) {
  const t = p.track != null ? `${Math.round(p.track)}° (${compass(p.track)})` : null;
  const mh = p.mag_heading != null ? `mag. ${Math.round(p.mag_heading)}°` : null;
  return [t, mh].filter(Boolean).join(" · ") || (UI.t("b.d.", "unavailable", "н/д"));
}

/* ── warstwa obserwacyjna: obce (RU/BY) maszyny nad wschodnią flanką ──────── */
/* Osobno od punktacji alarmów — czysty podgląd OSINT. „Obce" = rejestracja
   rosyjska lub białoruska (po zakresie adresu hex; Rosja 0x100000–0x1FFFFF,
   Białoruś 0x510000–0x5103FF). Wiele rosyjskich maszyn leci z wyłączonym
   transponderem i tu się nie pojawi — to obserwacja emisji, nie namierzanie. */
const WATCH_AREAS = [
  ["obw. królewiecki", 54.1, 19.4, 55.5, 23.1], ["Białoruś", 51.2, 23.1, 56.4, 32.9],
  ["Litwa", 53.8, 20.9, 56.5, 27.0], ["Łotwa", 55.6, 20.9, 58.1, 28.3],
  ["Estonia", 57.5, 21.7, 59.8, 28.3], ["Ukraina", 44.2, 22.0, 52.5, 40.4],
  ["Rumunia", 43.5, 20.2, 48.3, 29.8], ["Bałtyk", 54.0, 13.5, 60.6, 23.5],
];
function watchArea(lat, lon) {
  for (const [n, a, b, c, d] of WATCH_AREAS) if (lat >= a && lat <= c && lon >= b && lon <= d) return n;
  return null;
}
function isForeign(p) {
  const c = hexCountry(p.hex);
  return !!(c && (c.name === "Rosja" || c.name === "Białoruś"));
}
let watchEvents = [];
try { watchEvents = JSON.parse(localStorage.getItem("straznik_watch_events") || "[]"); } catch {}
let watchPrev = new Set();      // hex obcych maszyn z poprzedniego obiegu
const watchLast = new Map();    // hex → {label, flag, area} — do zdarzeń wyjścia
function logWatchEvent(kind, info) {
  watchEvents.unshift({ t: Date.now(), kind, hex: info.hex,
    label: info.label || info.hex, flag: info.flag || "", area: info.area || "",
    callsign: info.callsign, type: info.type, lat: info.lat, lon: info.lon,
    alt: info.alt, gs: info.gs, track: info.track, desc: info.desc, reg: info.reg,
    cat: info.cat, foreign: true });
  if (watchEvents.length > 60) watchEvents.length = 60;
  try { localStorage.setItem("straznik_watch_events", JSON.stringify(watchEvents)); } catch {}
}
function updateWatchBadge(n) {
  const b = document.getElementById("watch-badge");
  if (!b) return;
  b.textContent = n || "";
  b.style.display = n ? "" : "none";
  // Przycisk „Obce maszyny” jest w Menu (v4) — licznik musi być widać także na
  // zakładce, inaczej nikt nie zajrzy do menu, żeby się o maszynach dowiedzieć.
  const m = document.getElementById("menu-badge");
  if (m) { m.textContent = n || ""; m.style.display = n ? "" : "none"; }
}

/* Stała karta obiektu (bottom-sheet) — zawsze w tym samym miejscu, zamiast dymka
   MapLibre przyczepionego do pozycji na mapie (ten skakał po ekranie, uciekał za
   krawędź i przesuwał się razem z obiektem). */
/* Podświetlenie na mapie: biały pierścień pod ikoną wskazuje obiekt, którego
   dotyczy otwarta karta. Bez tego przy kilku dronach obok siebie nie było
   wiadomo, który został dotknięty. */
function markSelected(kind, id) {
  if (!mapReady) return;
  const none = "__none__";
  try {
    map.setFilter("threats-sel", ["==", ["get", "tid"], kind === "threat" ? String(id ?? none) : none]);
    map.setFilter("adsb-sel", ["==", ["get", "hex"], kind === "plane" ? String(id ?? none) : none]);
    okregiWybranego(kind === "threat" && id != null ? String(id) : null);
    nowaMapa?.zaznacz(id);                 // zaznaczony obiekt nie chowa się w grupie ani w kropce
  } catch {}
}
/* Okręgi niepewności przy kilku dronach obok siebie zlewały się w jedną plamę
   (uwaga usera 19.10.2026, Lwów). Po dotknięciu obiektu jego okrąg zostaje
   wyraźny i grubszy, a pozostałe bledną; po zamknięciu karty wszystko wraca. */
const OKRAG_KRYCIE = 0.85, OKRAG_KRYCIE_WYBRANY = 0.95, OKRAG_KRYCIE_INNE = 0.22;
/* Które okręgi rysujemy (19.10.2026, czytelnik: „apka mniej czytelna, zwłaszcza okręgi”;
   decyzja usera: warianty 1+2+4, próg 50 km). Okrąg każdego obiektu naraz — przy
   meldunkach „w kierunku X” po 40+ km każdy — zlewał się w jedną plamę. Domyślnie:
   obiekt dotknięty + obiekty z pozycją POTWIERDZONĄ do 50 km od granicy (tam okrąg
   rozstrzyga, czy obiekt może być już nad Polską). Pozycja niepewna ma okrąg dopiero
   po dotknięciu. „Wszystkie” = jak do 1.7.98, „Wyłączone” = żadnych. */
const OKREGI_KEY = "straznik_okregi", OKREGI_DOMYSLNE = "granica", OKREGI_GRANICA_KM = 50;
function okregiTryb() {
  try {
    const v = localStorage.getItem(OKREGI_KEY);
    return ["granica", "wszystkie", "off"].includes(v) ? v : OKREGI_DOMYSLNE;
  } catch { return OKREGI_DOMYSLNE; }
}
let _okragWybrany = null;
function okregiFiltr(tryb, tid) {
  const ten = ["==", ["get", "tid"], tid ?? "__none__"];
  if (tryb === "off") return ["==", ["get", "tid"], "__none__"];
  if (tryb === "wszystkie") return null;
  return ["any", ten, ["all", ["!=", ["get", "apx"], true],
    ["<=", ["coalesce", ["get", "dist_km"], 9999], OKREGI_GRANICA_KM]]];
}
function okregiWybranego(tid) {
  _okragWybrany = tid ?? null;
  if (!map.getLayer("uncertainty-line")) return;
  const ten = ["==", ["get", "tid"], tid ?? "__none__"];
  map.setFilter("uncertainty-line", okregiFiltr(okregiTryb(), tid));
  map.setPaintProperty("uncertainty-line", "line-opacity",
    tid == null ? OKRAG_KRYCIE : ["case", ten, OKRAG_KRYCIE_WYBRANY, OKRAG_KRYCIE_INNE]);
  map.setPaintProperty("uncertainty-line", "line-width",
    tid == null ? 1.6 : ["case", ten, 2.6, 1.2]);
}

/* Karta grupy (ikona z liczbą): rodzaj, wspólne stany i każdy obiekt osobno — odległość od
   granicy i wiek meldunku, przy samolotach znak wywoławczy i wysokość. Wiersz otwiera kartę obiektu. */
function kartaGrupy(zrodlo, p, obiekty, przybliz) {
  const sam = zrodlo === "adsb", maszyna = (x) => (histMode ? historyAdsbByHex : adsbByHex).get(x.hex) || x;
  const surowe = sam ? obiekty : [...obiekty].sort((a, b) => (a.dist_km ?? 1e4) - (b.dist_km ?? 1e4));
  const wszystkie = sam ? surowe.map(maszyna) : surowe, stany = nowaMapa.stanyGrupy(surowe, sam, histMode, UI);
  const meta = TYPE_META[p.type] || { label: p.type };
  const nazwa = sam ? acName(wszystkie[0]?.type, wszystkie[0]?.desc) || UI.t("Samoloty", "Aircraft", "Літаки")
    : p.nm_typ === "jet" ? UI.t("Dron odrzutowy", "Jet drone", "Реактивний дрон") : UI.type(p.type, meta.label);
  const wiersz = (x, i) => {
    const odl = x.distance_text ?? (x.dist_km != null ? x.dist_km + " km" : null);
    const [a, b] = sam ? [x.callsign || x.hex, x.alt != null ? Math.round(x.alt * 0.3048 / 100) * 100 + UI.t(" m", " m", " м") : ""]
      : [odl == null ? UI.t("odległość nieznana", "distance unknown", "відстань невідома")
        : odl === UI.t("nad Polską", "over Poland", "над Польщею") ? odl
        : odl.replace(/\s*\([^)]*\)\s*$/, "") + UI.t(" od granicy", " from the border", " від кордону"), ageAgoText(x.age_min)];
    return `<button type="button" class="nm-grupa-wiersz"><b>${esc2(String(a))}</b>${stany.wiersze[i]}<span>${esc2(String(b))}</span></button>`;
  };
  showCard(`<div class="nm-grupa"><div class="zone-head"><img class="ne-ik" alt="" width="64" height="64" src="${nowaMapa.ikonaURL(p.nm_typ)}"><b data-ne-ik="grupa">${
    esc2(nazwa)}</b><span class="nm-ile" aria-label="${UI.t("Liczba obiektów w grupie", "Number of objects in the group", "Кількість об'єктів у групі")}: ${wszystkie.length}">${wszystkie.length}</span></div>
    <div class="nm-cechy">${stany.naglowek}</div>
    <div class="nm-grupa-lista">${wszystkie.map(wiersz).join("")}</div>
    <button type="button" class="chip primary nm-rozdziel">${UI.t("Przybliż i rozdziel grupę", "Zoom in and split the group", "Наблизити й розділити групу")}</button></div>`);
  markSelected(null, null);
  const karta = document.querySelector("#ac-card .nm-grupa");
  karta.querySelector(".nm-rozdziel").addEventListener("click", () => { hideCard(); przybliz(); });
  karta.querySelectorAll(".nm-grupa-wiersz").forEach((b, i) => b.addEventListener("click", () =>
    sam ? openPlanePopup(null, { hex: wszystkie[i].hex }) : openThreatPopup(null, wszystkie[i])));
}
function showCard(html, opts) {
  const body = document.getElementById("ac-card-body");
  if (!body) return;
  body.innerHTML = html;
  const card = document.getElementById("ac-card");
  card.classList.remove("hidden");
  const nmKarta = body.querySelector(".nm-mala");         // mała karta nowego wyglądu
  card.classList.toggle("nm-karta", !!nmKarta);
  card.classList.toggle("nm-lista", !!body.querySelector(".nm-grupa"));   // nazwa i przycisk stoją, przewija się lista
  document.body.classList.toggle("nm-karta-otwarta", !!nmKarta);
  body.querySelector(".nm-do-legendy")?.addEventListener("click", () => { hideCard(); window.NowaLegenda?.pokaz("oznaczenia"); });
  nmKarta?.querySelector(".nm-powieksz").addEventListener("click", () => document.getElementById("ac-card-zoom")?.click());
  card.scrollTop = 0;
  applyCardSize(opts && opts.big === true);
  if (nowaMapa) NoweEkrany.karta(body);
}
/* Niskie i wąskie okna (zgłoszenie z FB 21.12.2026, laptop z podzielonym ekranem): mała karta stała
   na środku mapy i zasłaniała właśnie dotknięty obiekt. Gdy punkt jest pod kartą, mapa przesuwa się
   raz, przy otwarciu — nad kartę albo obok niej. Rozwiniętej karty to nie dotyczy (zasłania i tak
   prawie cały ekran), a ruchu mapy w trakcie animacji nie przerywamy. */
function odslonSpodKarty(lngLat, p) {
  requestAnimationFrame(() => {
    try {
      const card = document.getElementById("ac-card");
      if (!mapReady || !card || card.classList.contains("hidden") || card.classList.contains("big") || map.isMoving()) return;
      const lon = Number(p?.lon ?? p?.lng), lat = Number(p?.lat);
      const gdzie = Number.isFinite(lon) && Number.isFinite(lat) ? [lon, lat] : lngLat;
      if (!gdzie) return;
      const pt = map.project(gdzie), r = card.getBoundingClientRect(), m = map.getContainer().getBoundingClientRect();
      const x = pt.x + m.left, y = pt.y + m.top, zapas = 28;
      if (x < r.left - zapas || x > r.right + zapas || y < r.top - zapas || y > r.bottom + zapas) return;
      const gora = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--topbar-h")) || 70) + 30;
      const dy = y - (r.top - 44), dx = x - (r.right + 44);
      if (r.top - 44 >= gora) map.panBy([0, dy], { duration: 300 });          // nad kartę
      else if (r.right + 44 < innerWidth - 60) map.panBy([dx, 0], { duration: 300 });   // obok karty
    } catch {}
  });
}
/* Numer wersji aplikacji na starcie (1.8.24, zgłoszenie z FB 22.12.2026): w nagłówku okna
   „O aplikacji”, które otwiera się przy pierwszym uruchomieniu, i pod nagłówkiem Menu — oprócz
   dotychczasowego miejsca w Ustawieniach. Ostatnio odczytana wersja jest w pamięci, żeby napis był
   od pierwszej chwili; potem i tak czytamy ją z telefonu (po aktualizacji się zmienia). */
const WERSJA_KLUCZ = "straznik_wersja_apki";
function wpiszWersjeApki(w) {
  const ok = typeof w === "string" && /^\d{1,3}(\.\d{1,4}){1,3}$/.test(w);
  for (const el of document.querySelectorAll("[data-wersja-apki]")) {
    el.hidden = !ok;
    if (ok) el.textContent = UI.t(`wersja ${w}`, `version ${w}`, `версія ${w}`);
  }
}
if (IS_APP) {
  try { wpiszWersjeApki(localStorage.getItem(WERSJA_KLUCZ)); } catch {}
  setTimeout(async () => {
    try {
      const s = await BG()?.status();
      const w = s?.appVersion || s?.iosAppVersion;
      if (w) { try { localStorage.setItem(WERSJA_KLUCZ, w); } catch {} wpiszWersjeApki(w); }
    } catch {}
  }, 800);
}
function hideCard() {
  const card = document.getElementById("ac-card");
  if (card) { card.classList.add("hidden"); card.dataset.forceBig = ""; }
  document.body.classList.remove("nm-karta-otwarta");
  markSelected(null, null);
}

/* Karta obiektu ma dwa rozmiary: miniatura w rogu (domyślnie — nie zasłania mapy)
   i rozwinięta karta na niemal cały ekran. Wybór zostaje na urządzeniu. */
function cardBig() { try { return localStorage.getItem("straznik_card_big") === "1"; } catch { return false; } }
function applyCardSize(force) {
  const card = document.getElementById("ac-card");
  const btn = document.getElementById("ac-card-zoom");
  if (!card) return;
  /* Karta strefy to sam opis — w miniaturze wychodzi 10-punktowa ściana tekstu.
     Otwieramy ją rozwiniętą JEDNORAZOWO, nie zmieniając ustawienia zapisanego
     przez użytkownika dla kart obiektów; zwinięcie przyciskiem znosi wymuszenie. */
  if (force === true) card.dataset.forceBig = "1";
  const big = card.dataset.forceBig === "1" || cardBig();
  card.classList.toggle("big", big);
  if (nowaMapa) NoweEkrany.dopasujGrupe();
  if (btn) {
    const t = big ? (UI.t("Zwiń kartę", "Collapse card", "Згорнути картку"))
                  : (UI.t("Rozwiń kartę", "Expand card", "Розгорнути картку"));
    btn.title = t; btn.setAttribute("aria-label", t);
  }
}

/* Zdjęcie typu, które się nie wczytało, chowamy razem z podpisem. Dawniej robił to
   atrybut obsługi błędu wpisany w szablon — CSP bez 'unsafe-inline' go nie wykonuje (na stronie
   od 26.09.2026 po cichu nie działało). Błąd obrazka nie wypływa w górę, stąd faza
   przechwytywania. */
document.addEventListener("error", (e) => {
  const ramka = e.target?.tagName === "IMG" && e.target.closest(".thr-photo");
  if (ramka) ramka.hidden = true;
}, true);

/* Podsumowanie jednym zdaniem na górze karty obiektu (pomysł użytkownika 28.11.2026:
   „Obiekt jest 70 km od Chełma, nie leci w Pana stronę” — „namiar, wiarygodność, ±7 km”
   trudno szybko zrozumieć). Zdanie składamy WYŁĄCZNIE z tych samych wyliczeń co reszta
   karty — nie może powiedzieć niczego, czego karta niżej nie mówi:
   - miejsce: najbliższe zapisane z pozycją GPS, ta sama ocena co „Do zapisanych
     dokładnych lokalizacji” (Places.exactPoint, ta sama prędkość i zapas 2,5 min);
   - bez takiego miejsca: odległość od granicy i werdykt kursu jak courseVerdictHTML;
   - kurs nieznany albo domniemany (na cel) i pozycja przybliżona — mówimy to wprost,
     zamiast „nie leci w Twoją stronę”. Fałszywe uspokojenie jest gorsze niż jego brak. */
function skrotMiejscaProps(t) {
  if (histMode || t.historicalOnly || isApproxPosition(t) || !Places?.exactPoint) return {};
  if (t.lat == null || t.lon == null) return {};
  const kursNieznany = t.pl_assessment?.heading_known === false || kursDomniemany(t);
  const speed = kursNieznany ? null : alarmSpeedKmh(t);
  let naj = null;
  for (const place of savedPlaces) {
    if (place.precision !== "gps" || !place.gps) continue;
    const info = Places.exactPoint(place, t, speed, ETA_SOURCE_BUFFER_MIN);
    if (info && (!naj || info.distanceKm < naj.info.distanceKm)) naj = { place, info };
  }
  if (!naj) return {};
  const { place, info } = naj;
  return { sm_nazwa: place.name || "", sm_km: info.distanceKm,
    sm_eta: info.etaMin ?? null, sm_powod: kursNieznany ? "nieznany" : (info.reason || "") };
}
function skrotKartyHTML(p, typ) {
  const tak = (k) => p[k] === true || p[k] === "true";
  const n = (k) => p[k] == null || p[k] === "" ? null : Number(p[k]);
  const smKm = n("sm_km");
  const kmTxt = (km) => (km < 10 ? liczba1(km, true) : String(Math.round(km)));
  let gdzie;
  if (smKm != null && p.sm_nazwa)
    gdzie = UI.t(`${typ} jest ok. ${kmTxt(smKm)} km od miejsca „${esc2(p.sm_nazwa)}”`,
      `${typ} is about ${kmTxt(smKm)} km from “${esc2(p.sm_nazwa)}”`,
      `${typ} приблизно за ${kmTxt(smKm)} км від місця «${esc2(p.sm_nazwa)}»`);
  else {
    const dist = p.distance_text ?? (p.dist_km != null ? p.dist_km + " km" : null);
    if (dist == null) return "";
    gdzie = dist === UI.t("nad Polską", "over Poland", "над Польщею")
      ? `${typ} ${UI.t("jest nad Polską", "is over Poland", "над Польщею")}`
      : UI.t(`${typ} jest ${dist} od granicy Polski`, `${typ} is ${dist} from the Polish border`,
          `${typ} за ${dist} від кордону Польщі`);
  }
  let kurs = "";
  if (p.kurs_znany === false || p.kurs_znany === "false") kurs = "";
  else if (tak("apx")) kurs = UI.t("pozycja przybliżona, kierunek lotu niepewny", "approximate position, direction uncertain", "позиція приблизна, напрямок польоту непевний");
  // kurs domniemany (z celu): karta niżej pisze „Kierunek: nieznany” — zdanie mówi to samo
  else if (maKursDomniemany(p)) kurs = UI.t("kierunek lotu nieznany (zgłoszenie podaje tylko cel)", "direction unknown (the report gives only a target)", "напрямок польоту невідомий (повідомлення подає лише ціль)");
  else if (tak("hdg_unknown") || p.sm_powod === "nieznany") kurs = UI.t("kierunek lotu nieznany", "direction unknown", "напрямок польоту невідомий");
  else if (smKm != null && p.sm_nazwa) {
    const eta = n("sm_eta");
    // „na Polskę, ale nie na to miejsce” — samo „nie prowadzi w stronę miejsca” przy kursie
    // na Polskę brzmiało jak „spokój”, a obiekt może lecieć na sąsiedni powiat
    const naPL = tak("toward_pl") && !kursZRuchuNiepotwierdzony(p);
    kurs = p.sm_powod === "course"
      ? (naPL
          ? UI.t("leci w stronę Polski, ale obecny kurs nie prowadzi w stronę tego miejsca", "heading towards Poland, but its current heading does not lead towards this place", "летить у бік Польщі, але поточний курс не веде в бік цього місця")
          : UI.t("obecny kurs nie prowadzi w stronę tego miejsca", "its current heading does not lead towards this place", "поточний курс не веде в бік цього місця"))
      : eta != null
        ? UI.t(`leci w jego stronę — przy tym kursie ok. ${eta < 1 ? "<1" : eta} min`, `heading towards it — about ${eta < 1 ? "<1" : eta} min at this heading`, `летить у його бік — за цього курсу близько ${eta < 1 ? "<1" : eta} хв`)
        : UI.t("leci w jego stronę", "heading towards it", "летить у його бік");
  } else if (tak("toward_pl")) {
    kurs = kursZRuchuNiepotwierdzony(p)
      ? UI.t("kurs niepewny — nie zbliża się do granicy", "uncertain heading — not approaching the border", "курс непевний — не наближається до кордону")
      : UI.t("leci w stronę Polski", "heading towards Poland", "летить у бік Польщі");
  } else kurs = UI.t("nie leci w stronę Polski", "not heading towards Poland", "не летить у бік Польщі");
  const wiek = n("age_min");
  const stary = wiek != null && wiek >= 15
    ? UI.t(` (meldunek sprzed ${ageLabel(Math.round(wiek))})`, ` (report from ${ageLabel(Math.round(wiek))} ago)`, ` (повідомлення ${ageLabel(Math.round(wiek))} тому)`)
    : "";
  return `<div class="karta-skrot"><b>${UI.t("W skrócie", "In short", "Коротко")}:</b> ${gdzie}${kurs ? ", " + kurs : ""}${stary}.</div>`;
}

/* dymki — wspólne dla kliknięcia w mapę i w pozycję listy */
function openThreatPopup(lngLat, p) {
  if (!p) return;
  markSelected("threat", p.tid);
  const meta0 = TYPE_META[p.type] || { label: p.type, color: "#8a93a6" };
  const meta = { ...meta0, label: UI.type(p.type, meta0.label) };
  const nmTyp = nowaMapa ? nowaMapa.opiszStan(p, false, histMode).typ : null;
  if (nmTyp === "jet") Object.assign(meta, { label: UI.t("Dron odrzutowy", "Jet drone", "Реактивний дрон"), color: "#ff7a45" });
  const photo = THREAT_PHOTOS[p.type];
  const fallbackType = p.type === "cruise" ? "missile" : p.type;
  const img = nowaMapa ? nowaMapa.ilustracja(nmTyp, UI) : p.type ? (photo
    ? `<div class="thr-photo" style="margin:-2px 0 6px"><img src="assets/threats/${esc2(photo.file)}"
        alt="${UI.t("Ilustracja AI", "AI illustration", "Ілюстрація ШІ")}: ${esc2(meta.label)} — ${UI.t("nie śledzony obiekt", "not the tracked object", "не відстежуваний об'єкт")}" loading="lazy">
        <div class="thr-photo-note"><strong>${UI.t("Ilustracja poglądowa wygenerowana przez AI.", "Reference illustration generated by AI.", "Оглядова ілюстрація, згенерована ШІ.")}</strong><br>
          ${UI.t("Nie przedstawia śledzonego obiektu. Może zawierać uproszczenia; nie służy do identyfikacji modelu.", "It does not depict the tracked object. It may contain simplifications and must not be used to identify a model.", "Не зображує відстежуваного об'єкта. Може містити спрощення; не служить для визначення моделі.")}</div></div>`
    : `<div class="thr-photo" style="margin:-2px 0 6px"><img src="assets/threats/${esc2(fallbackType)}.svg"
        alt="Grafika poglądowa typu ${esc2(meta.label)}">
        <div class="thr-photo-note">${UI.t("grafika poglądowa typu — nie tego obiektu", "type reference — not this object", "оглядове зображення типу — не цього об'єкта")}</div></div>`)
    : "";
  // „W skrócie” nad zdjęciem: w małej karcie (domyślnej) zdjęcie zajmuje cały widok
  showCard(`${nowaMapa ? malaKartaObiektu(p, meta.label, nmTyp) : ""}${p.znikl ? zniklHTML(p, meta.label) : skrotKartyHTML(p, meta.label)}${img}
      <b style="color:${meta.color}">◆ ${meta.label}</b><br>
      ${p.opis ? esc2(p.opis) + "<br>" : ""}
      ${p.pkt !== undefined ? kartaPozycjaHTML(p) : ""}
      ${UI.t("wiarygodność", "confidence", "достовірність")}: <b>${esc2(UI.confidence(p.confidence, CONF_PL[p.confidence] || p.confidence))}</b>
        · ${UI.t("gdzie może być", "where it may be", "де може бути")}: <b>±${p.uncertainty} ${UI.t("km", "km", "км")}</b>${
          Number(p.unc_lot) > 0 && Number.isFinite(Number(p.uncertainty))
            ? ` <span style="color:#95a1b7">(${Number(p.uncertainty) - Number(p.unc_lot)} ${UI.t("km", "km", "км")} ${
                UI.t("zgłoszenia", "report", "повідомлення")} + ${Number(p.unc_lot)} ${UI.t("km", "km", "км")} ${
                UI.t("lotu od meldunku", "flown since", "польоту відтоді")})</span>` : ""}<br>
      ${p.heading != null && !p.hdg_unknown ? `${p.heading_measured ? UI.t("kurs z ruchu", "heading from movement", "курс із руху") : UI.t("kurs", "heading", "курс")}: ${Math.round(p.heading)}° (${compass(p.heading)})${p.heading_measured && p.heading_source != null && Math.abs(((p.heading - p.heading_source) % 360 + 540) % 360 - 180) > 45 ? ` <span style="color:#95a1b7">(${UI.t("NEPTUN podaje", "NEPTUN reports", "NEPTUN повідомляє")} ${Math.round(p.heading_source)}°)</span>` : ""}${kursZRuchuNotkaHTML(p)} · ` : ""}
      ${UI.t("odległość od granicy PL", "distance from the Polish border", "відстань від кордону Польщі")}: <b>${p.distance_text ?? ((p.dist_km ?? "?") + " km")}</b><br>
      ${UI.t("ostatni meldunek", "last report", "останнє повідомлення")}: <b>${ageAgoText(p.age_min)}</b>${Number(p.age_min) >= 15
        ? ` <span style="color:#95a1b7">${UI.t("— rejon przestał już rosnąć, obiekt może być dalej", "— the area has stopped growing; the object may be further away", " — район уже перестав зростати, об'єкт може бути далі")}</span>` : ""}<br>
      ${maKursDomniemany(p) ? kartaDomniemanyHTML(p) : courseVerdictHTML(p) + (p.eta || "")}
      ${kartaPunktyHTML(p)}
      <span style="color:#9aa6be">${UI.t("Dane: NEPTUN — agregator OSINT, nie radar wojskowy", "Data: NEPTUN — OSINT aggregator, not military radar", "Дані: NEPTUN — агрегатор OSINT, а не військовий радар")}</span>${nowaMapa ? nowaMapa.znakiKarty(p, false, histMode, UI) : ""}`);
  odslonSpodKarty(lngLat, p);
}

/* Mała karta nowego wyglądu: odległość od granicy i czas dolotu od razu, bez rozwijania.
   Te same liczby co w pełnej karcie (distance_text, etaInfo) — tu tylko krócej. */
function malaKartaObiektu(p, nazwa, typ) {
  const jest = (v) => v === true || v === "true";
  const smKm = p.sm_km == null || p.sm_km === "" ? null : Number(p.sm_km);
  // bez dopisku „(szacunek rejonowy)” — mówi to wiersz „Pozycja niepewna”
  const odl = (p.distance_text ?? (p.dist_km != null ? `${p.dist_km} km` : null))?.replace(/\s*\([^)]*\)\s*$/, "");
  const nadPL = odl === UI.t("nad Polską", "over Poland", "над Польщею");
  return nowaMapa.malaKarta(typ, esc2(nazwa), [
    odl && `<b class="nm-odl">${esc2(odl)}</b>${nadPL ? "" : " " + UI.t("od granicy", "from the border", "від кордону")}`,
    p.nm_eta && `${UI.t("dolot do granicy", "to the border in", "підліт до кордону")}: <b>${esc2(p.nm_eta)}</b>`,
    smKm != null && p.sm_nazwa && `„${esc2(p.sm_nazwa)}”: ${smKm < 10 ? liczba1(smKm) : Math.round(smKm)} ${UI.t("km", "km", "км")}`,
    p.znikl && `<b class="nm-znikl">${UI.t(`Zniknął o ${godzinaSladu(p.znikl)}`, `Lost at ${godzinaSladu(p.znikl)}`, `Зник о ${godzinaSladu(p.znikl)}`)}</b> · ${UI.t("nie wiadomo, gdzie jest teraz", "current position unknown", "де він зараз, невідомо")}`,
    `<span class="nm-cicho">${UI.t("meldunek", "report", "повідомлення")} ${ageAgoText(p.age_min)}</span>`,
    jest(p.counted) && `<span class="nm-punkty">${UI.t("Liczy się do punktów", "Counts towards the score", "Враховується в балах")}</span>`,
    jest(p.apx) && `<span class="nm-niepewna">${UI.t("Pozycja niepewna", "Uncertain position", "Позиція непевна")}</span>`,
    nowaMapa.kursNieznany(p, false, histMode) && nowaMapa.wierszKursu(UI),
  ], UI);
}

/* Werdykt kursu w karcie obiektu. Bez tego karta podawała same stopnie („kurs
   252°"), a lista sygnałów mówiła „0 pkt, kurs 86° od kierunku na Polskę" — te same
   dane, dwa różne wrażenia. Właściwości warstwy GL bywają tekstem, stąd rzutowania. */
function courseVerdictHTML(p) {
  /* Obiekt-duch z historii (ostatnia pozycja z sygnału, bez migawki) nie ma oceny
     kursu — karta pisała „0 pkt — kurs nie prowadzi na Polskę”, a wiersz punktów
     niżej pokazywał, że obiekt jednak punktował (19.10.2026). Bez oceny — bez werdyktu. */
  if (p.kurs_znany === false || p.kurs_znany === "false") return "";
  const toward = p.toward_pl === true || p.toward_pl === "true";
  const known = !(p.heading_known === false || p.heading_known === "false");
  const off = p.course_off == null || p.course_off === "" ? null : Math.round(Number(p.course_off));
  /* 18.10.2026: karta pisała „kursem na Kulykiw” i zarazem „kurs na Polskę (71° od
     kierunku na granicę)”. Dwie rzeczy naraz: (1) kurs był DOMNIEMANY — źródło wyznaczyło
     punkt z celu w Ukrainie, a Polska leży dopiero na przedłużeniu linii; (2) „na Polskę”
     znaczy „na jakikolwiek odcinek granicy”, a stopnie liczymy do NAJBLIŻSZEGO punktu. */
  const naCel = p.na_cel === true || p.na_cel === "true";
  if (toward && naCel) {
    const cel = p.cel ? `: ${esc(String(p.cel))}` : "";
    return `<span style="color:var(--dl-amber,#ffb020)"><b>${UI.t("kurs na cel", "heading to a target", "курс на ціль")}${cel}</b> — ${
      UI.t("przedłużenie trasy prowadzi w stronę Polski", "the extended track points towards Poland", "продовження траси веде в бік Польщі")}</span><br>`;
  }
  /* 20.11.2026: rakieta pod Lwowem miała „kurs z ruchu 335°” i czerwone „kurs na
     Polskę”, choć przez 50 min jej odległość od granicy skakała 57,2 → 60,0 → 57,7 →
     56,6 → 60,3 km — kurs wyliczono z szumu pozycji o ±4 km. Gdy ślad tego nie
     potwierdza, karta mówi to wprost. Punktacja serwera się nie zmienia. */
  const zb = kursZRuchuNiepotwierdzony(p);
  if (toward && zb) {
    return `<span style="color:var(--dl-amber,#ffb020)"><b>${UI.t("kurs niepewny", "uncertain heading", "курс непевний")}</b> — ${UI.t(
      `obiekt nie zbliża się do granicy (≈${liczba1(zb.a)} → ${liczba1(zb.b)} km w ${zb.min} min)`,
      `the object is not approaching the border (≈${liczba1(zb.a)} → ${liczba1(zb.b)} km in ${zb.min} min)`,
      `об'єкт не наближається до кордону (≈${liczba1(zb.a)} → ${liczba1(zb.b)} км за ${zb.min} хв)`)}</span><br>`;
  }
  if (toward) {
    const daleko = off != null && off > 50;
    return `<span style="color:#ff7b88"><b>${UI.t("kurs na Polskę", "heading towards Poland", "курс на Польщу")}</b>${
      off == null ? "" : daleko
        ? ` (${UI.t("w stronę dalszego odcinka granicy", "towards a farther part of the border", "у бік віддаленішої ділянки кордону")})`
        : ` (${off}° ${UI.t("od kierunku na granicę", "off the direction to the border", "від напрямку на кордон")})`}</span><br>`;
  }
  const why = !known
    ? (UI.t("kurs nieznany", "heading unknown", "курс невідомий"))
    : off != null
      ? (UI.t(`kurs ${off}° od kierunku na Polskę`, `heading ${off}° away from the direction to Poland`, `курс ${off}° від напрямку на Польщу`))
      : (UI.t("kurs nie prowadzi na Polskę", "not heading towards Poland", "курс не веде на Польщу"));
  return `<span style="color:#a3aec4"><b>${UI.t("0 pkt", "0 pts", "0 бал.")}</b> — ${why}</span><br>`;
}
/* Liczba z jednym miejscem po przecinku (bez „,0” przy całych), separator według
   języka — jak `odleglosc`. Rachunki na karcie muszą się dać sprawdzić na kartce. */
function liczba1(x, zawszeMiejsce = false) {
  const r = Math.round(Number(x) * 10) / 10;
  const s = Number.isInteger(r) && !zawszeMiejsce ? String(r) : r.toFixed(1);
  return UI.isEn ? s : s.replace(".", ",");
}
/* Ocena kursu z ruchu na podstawie śladu (właściwości zb_* liczy zblizanieDoGranicy
   przy budowie znacznika i przekazuje je tylko wtedy, gdy obiekt się NIE zbliża).
   Dotyczy wyłącznie kursu Z RUCHU przy ocenie „na Polskę” — kurs podany przez źródło
   zostaje opisany jak dotąd. */
function kursZRuchuNiepotwierdzony(p) {
  const n = (k) => p?.[k] == null || p[k] === "" ? null : Number(p[k]);
  const min = n("zb_min"), a = n("zb_a"), b = n("zb_b");
  if (min == null || a == null || b == null || ![min, a, b].every(Number.isFinite)) return null;
  const mierzony = p.heading_measured === true || p.heading_measured === "true";
  const toward = p.toward_pl === true || p.toward_pl === "true";
  if (!mierzony || !toward) return null;
  return { min, a, b, km: n("zb_km") ?? 0, unc: n("zb_unc") ?? 0 };
}
function kursZRuchuNotkaHTML(p) {
  const zb = kursZRuchuNiepotwierdzony(p);
  if (!zb) return "";
  return ` <span style="color:var(--dl-amber,#ffb020)">(${UI.t(
    `niepewny — w ciągu ${zb.min} min przesunięcie ${liczba1(zb.km)} km (niepewność ±${liczba1(zb.unc)} km), odległość od granicy ≈${liczba1(zb.a)} → ${liczba1(zb.b)} km`,
    `uncertain — in ${zb.min} min it moved ${liczba1(zb.km)} km (uncertainty ±${liczba1(zb.unc)} km), distance from the border ≈${liczba1(zb.a)} → ${liczba1(zb.b)} km`,
    `непевний — за ${zb.min} хв зміщення ${liczba1(zb.km)} км (невизначеність ±${liczba1(zb.unc)} км), відстань від кордону ≈${liczba1(zb.a)} → ${liczba1(zb.b)} км`)})</span>`;
}

/* Karta obiektu z kursem domniemanym (28.10.2026, treść uzgodniona z userem).
   „курсом на X” to prawdziwe zgłoszenie z kanałów monitoringu, ale podaje tylko CEL:
   ani położenia, ani skąd dron nadlatuje. NEPTUN stawia ikonę w umownym punkcie
   przed celem i liczy kąt z tego punktu na cel — ten kąt nie pochodzi ze zgłoszenia.
   Dawna karta mówiła „przedłużenie trasy prowadzi w stronę Polski” przy ikonie bez
   kierunku i „pozycja wyznaczona przez źródło” — dla czytelnika niejasne. */
const PRESUMPTIVE_MAX_KM = 150;   // lustro config.NEPTUN_PRESUMPTIVE_MAX_KM (wariant D)
const maKursDomniemany = (p) => p.kurs_domn != null && p.kurs_domn !== "";
function kartaDomniemanyHTML(p) {
  const naCel = p.na_cel === true || p.na_cel === "true";
  const cel = p.cel ? esc2(String(p.cel)) : "";
  const kat = Math.round(Number(p.kurs_domn));
  const kier = `${kat}°, ${compass(kat)}`;
  const n = Number(p.zgl) > 0 ? Number(p.zgl) : null;
  const okrag = esc2(String(p.uncertainty));
  const akapit = (tytul, tekst) => `<b>${tytul}</b> ${tekst}<br>`;
  const out = [];
  if (naCel) {
    out.push(akapit(UI.t("Co zgłoszono:", "What was reported:", "Що повідомили:"), UI.t(
      `kanały monitoringu podały, dokąd dron leci${n ? ` (zgłoszeń: ${n})` : ""}. Nie podały, gdzie był w chwili zgłoszenia ani skąd nadlatuje.`,
      `monitoring channels reported where the drone is heading${n ? ` (${n} reports)` : ""}. They did not say where it was at the time or where it is coming from.`,
      `канали моніторингу повідомили, куди летить дрон${n ? ` (повідомлень: ${n})` : ""}. Вони не вказали, де він був у момент повідомлення і звідки летить.`)));
    out.push(akapit(UI.t("Położenie: niepewne.", "Position: uncertain.", "Розташування: непевне."), UI.t(
      `Ikona stoi w punkcie, który NEPTUN umownie stawia przed celem. Dron może być w dowolnym miejscu w drodze do celu (okrąg ±${okrag} km).`,
      `The icon sits at a point NEPTUN places in front of the target by convention. The drone may be anywhere on its way to the target (circle ±${okrag} km).`,
      `Іконка стоїть у точці, яку NEPTUN умовно ставить перед ціллю. Дрон може бути будь-де на шляху до цілі (коло ±${okrag} км).`)));
    out.push(akapit(UI.t("Kierunek: nieznany.", "Heading: unknown.", "Напрямок: невідомий."), UI.t(
      `Wiadomo, dokąd leci, ale nie skąd, więc nie da się wyznaczyć kierunku lotu. Kąt ${kier}, który podaje NEPTUN, wynika tylko z położenia tego umownego punktu.`,
      `It is known where it is heading but not where from, so its flight direction cannot be determined. The angle ${kier} given by NEPTUN only follows from where that nominal point was placed.`,
      `Відомо, куди летить, але не звідки, тому напрямок польоту визначити неможливо. Кут ${kier}, який подає NEPTUN, випливає лише з розташування цієї умовної точки.`)));
  } else {
    const gdzie = p.miejsce ? ` (${esc2(String(p.miejsce))}).` : ".";
    out.push(akapit(UI.t(`Położenie: z meldunku${gdzie}`, `Position: from the report${gdzie}`,
      `Розташування: з повідомлення${gdzie}`), ""));
    out.push(akapit(UI.t("Kierunek: nieznany.", "Heading: unknown.", "Напрямок: невідомий."), UI.t(
      `Zgłoszenie mówi, dokąd dron leci, ale nie skąd. Kąt ${kier} podaje NEPTUN — nie pochodzi on ze zgłoszenia.`,
      `The report says where the drone is heading but not where from. The angle ${kier} comes from NEPTUN, not from the report.`,
      `Повідомлення каже, куди летить дрон, але не звідки. Кут ${kier} подає NEPTUN — він не походить із повідомлення.`)));
  }
  const toward = p.toward_pl === true || p.toward_pl === "true";
  const km = p.dist_km == null || p.dist_km === "" ? null : Number(p.dist_km);
  out.push(akapit(UI.t("Polska:", "Poland:", "Польща:"), !toward
    ? UI.t("cel nie leży w stronę Polski — obiekt nie daje punktów.",
        "the target is not in the direction of Poland — the object gives no points.",
        "ціль не лежить у бік Польщі — об'єкт не дає балів.")
    : km != null && km > PRESUMPTIVE_MAX_KM
    ? UI.t(`za daleko, żeby samo takie zgłoszenie liczyło się do alarmu (ponad ${PRESUMPTIVE_MAX_KM} km od granicy).`,
        `too far for such a report alone to count towards an alert (over ${PRESUMPTIVE_MAX_KM} km from the border).`,
        `надто далеко, щоб саме таке повідомлення враховувалося до тривоги (понад ${PRESUMPTIVE_MAX_KM} км від кордону).`)
    : UI.t(`dopóki obiekt jest bliżej niż ${PRESUMPTIVE_MAX_KM} km od granicy, liczy się do punktacji (niżej).`,
        `while the object is closer than ${PRESUMPTIVE_MAX_KM} km to the border, it counts towards the score (below).`,
        `поки об'єкт ближче ніж ${PRESUMPTIVE_MAX_KM} км від кордону, він враховується в балах (нижче).`)));
  out.push(akapit(UI.t("Czas dolotu:", "Arrival time:", "Час підльоту:"), naCel
    ? UI.t("nie liczymy, bo położenie i kierunek nie są znane.", "not estimated, because neither position nor heading is known.",
        "не рахуємо, бо розташування і напрямок невідомі.")
    : UI.t("nie liczymy, bo kierunek nie jest znany.", "not estimated, because the heading is unknown.",
        "не рахуємо, бо напрямок невідомий.")));
  return `<div class="karta-domn" style="color:#e8c37a">${out.join("")}</div>`;
}

/* Plakietka pewności pozycji w karcie (19.10.2026). Pewna = punkt ze źródła;
   niepewna = meldunek o kierunku lotu albo środek miejscowości. Opis, skąd wzięła
   się pozycja niepewna, karta ma już niżej (etaHtml → approxPositionNote) —
   tu sama plakietka, bez powtórzenia. */
function kartaPozycjaHTML(p) {
  const apx = p.apx === true || p.apx === "true";
  // Dopisek jako zwykły tekst w wierszu, nie osobny element: na 320 px przy dużym
  // tekście osobny <span> po ukraińsku zawijał się w trzy linie (test_responsywnosc).
  // „kursem na X”: sama plakietka — opis stoi tuż pod nią (kartaDomniemanyHTML), a krótki
  // dopisek po ukraińsku przy ×1,3 łamał się na 320 px w cztery linie (28.10.2026)
  if (apx && (p.na_cel === true || p.na_cel === "true"))
    return `<div class="poz-wiersz"><span class="poz-plak poz-niepewna">${UI.t("położenie umowne", "nominal position", "умовна позиція")}</span></div>`;
  if (apx) return `<div class="poz-wiersz"><span class="poz-plak poz-niepewna">${UI.t("pozycja niepewna", "uncertain position", "непевна позиція")}</span> ${
    UI.t("nie namiar, opis niżej", "not a fix, see below", "не координати, опис нижче")}</div>`;
  return `<div class="poz-wiersz"><span class="poz-plak poz-pewna">${UI.t("pozycja potwierdzona", "confirmed position", "підтверджена позиція")}</span> ${
    UI.t("namiar ze źródła", "fix from the source", "координати від джерела")}</div>`;
}
/* „Punkty teraz” — ile obiekt w tej chwili daje każdemu województwu, a przy zerze
   dlaczego (limit NEPTUN-a pełny albo ten sam punkt liczony z innego meldunku). */
function kartaPunktyHTML(p) {
  let d;
  try { d = JSON.parse(p.pkt || "null"); } catch { d = null; }
  if (!d || (!d.daje?.length && !d.zero?.length)) return "";
  const apx = p.apx === true || p.apx === "true";
  const waga = Math.round((POZYCJA_WAGA[p.apx_why] ?? POZYCJA_WAGA.source_approx) * 100);
  const lista = d.daje.map((e, i) => {
    const t = `${esc2(UI.voiv(e.v))} ${pktTxt(e.p)}`;
    return i < 2 ? `<b>${t}</b>` : t;
  }).join(" · ");
  const zera = ["limit", "ten_sam"].map(why => {
    const w = d.zero.filter(e => e.why === why).map(e => esc2(UI.voiv(e.v)));
    if (!w.length) return "";
    const pow = why === "limit"
      ? UI.t(`limit NEPTUN-a (${NEPTUN_LIMIT_PKT} pkt) w województwie jest już pełny`,
          `the NEPTUN limit (${NEPTUN_LIMIT_PKT} pts) in the province is already full`,
          `ліміт NEPTUN (${NEPTUN_LIMIT_PKT} бал.) у воєводстві вже вичерпано`)
      : UI.t("ten sam punkt liczy się już z innego meldunku",
          "the same point is already counted from another report",
          "ту саму точку вже враховано з іншого повідомлення");
    return `<div class="meta">${w.join(", ")}: ${UI.t("nie dolicza punktów", "adds no points", "не додає балів")} — ${pow}</div>`;
  }).join("");
  return `<div class="karta-pkt"><span style="color:#95a1b7">${UI.t("Punkty teraz:", "Points now:", "Бали зараз:")}</span> ${
    lista || UI.t("nie dolicza", "none added", "не додає")}${zera}<div class="meta">${apx
      ? UI.t(`Pozycja niepewna waży ${waga}% pewnej.`, `An uncertain position weighs ${waga}% of a confirmed one.`, `Непевна позиція важить ${waga}% підтвердженої.`)
      : UI.t("Pełna waga — pozycja potwierdzona.", "Full weight — confirmed position.", "Повна вага — підтверджена позиція.")}</div></div>`;
}

/* Karta samolotu: zdjęcie, kraj rejestracji, operator,
   pełna telemetria i przycisk śledzenia trasy. Pełne dane bierzemy z adsbByHex
   (właściwe typy), bo właściwości warstwy GL potrafią zamienić liczby w tekst. */
function planePopupHTML(p, heli, uid) {
  const c = hexCountry(p.hex);
  const role = acRole(p.type, p.desc);
  const vr = typeof p.vr === "number" ? p.vr : (p.vr != null ? +p.vr : null);
  const vrTxt = vr == null ? "" : vr > 100 ? ` · ↑ ${vr} ft/min`
    : vr < -100 ? ` · ↓ ${Math.abs(vr)} ft/min` : (UI.t(" · lot poziomy", " · level flight", " · горизонтальний політ"));
  const mil = (p.dbflags & 1)
    ? `<span style="background:#7a1d2b;color:#fff;border-radius:4px;padding:1px 5px;font-size:0.6667rem">${UI.t("WOJSKOWY", "MILITARY", "ВІЙСЬКОВИЙ")}</span> ` : "";
  const nav = Array.isArray(p.nav_modes) ? p.nav_modes.join(", ") : (p.nav_modes || "");
  const geom = p.alt_geom != null && p.alt_geom !== p.alt
    ? ` <span style="color:#9aa6be">(geom. ${ftToM(p.alt_geom)} m)</span>` : "";
  const row = (l, v) => (v == null || v === "") ? ""
    : `<tr><td style="color:#9aa6be;padding-right:8px;vertical-align:top">${l}</td><td><b>${v}</b></td></tr>`;
  return `<div>${nowaMapa ? nowaMapa.ilustracja(nowaMapa.kartaSamolotu(p.type, heli, role), UI) : `
    <div id="${uid}-box" class="ac-photo" style="display:none;margin:-2px 0 6px">
      <img id="${uid}" alt="" style="width:100%;max-height:220px;object-fit:contain;border-radius:6px;display:block">
      <div class="ph-cr" style="font-size:0.6667rem;color:#9aa6be;margin-top:2px"></div>
    </div>
    <div id="${uid}-missing" style="font-size:0.6667rem;color:#9aa6be;margin-bottom:6px">${UI.t("Brak zweryfikowanego zdjęcia tego modelu/wariantu.", "No verified photo for this model/variant.", "Немає перевіреного фото цієї моделі/варіанта.")}</div>`}
    <b style="font-size:0.9rem">${nowaMapa ? "" : heli ? "🚁 " : "✈ "}${esc2(p.callsign || p.hex || "?")}</b>
      ${p.reg ? ` · ${UI.t("rej.", "reg.", "реєстр.")} ${esc2(p.reg)}` : ""}<br>
    ${mil}<b>${esc2(acName(p.type, p.desc))}</b>${p.year ? ` (${esc2(p.year)})` : ""}<br>
    ${UI.t("kraj rejestracji", "country of registration", "країна реєстрації")}: ${c
      ? `<b>${c.flag} ${esc2(countryText(c.name))}</b>${natoAwacs(p) ? ` · <b>${UI.t("NATO — flota AWACS (E-3A)", "NATO — AWACS fleet (E-3A)", "НАТО — флот AWACS (E-3A)")}</b>` : ""}`
      : `<b>${UI.t("nieustalony", "not determined", "не встановлено")}</b>`}<br>
    ${role ? `${UI.t("przeznaczenie", "role", "призначення")}: <b>${esc2(roleText(role))}</b><br>` : ""}
    ${UI.t("operator", "operator", "оператор")}: ${p.op ? `<b>${esc2(p.op)}</b>` : `<span style="color:#9aa6be">${UI.t("brak danych", "no data", "немає даних")}</span>`}<br>
    <table style="margin:5px 0;border-collapse:collapse">
      ${row(UI.t("wysokość", "altitude", "висота"), altText(p.alt) + geom + vrTxt.replace(" · ", "&nbsp; "))}
      ${row(UI.t("prędkość", "speed", "швидкість"), speedRow(p))}
      ${row(UI.t("kurs", "heading", "курс"), headingRow(p))}
      ${row("squawk", p.squawk ? esc2(p.squawk) : "")}
      ${row(UI.t("wiatr", "wind", "вітер"), (p.ws != null && p.wd != null) ? `${ktToKmh(p.ws)} km/h ${UI.t("z", "from", "з")} ${Math.round(p.wd)}° (${compass(p.wd)})` : "")}
      ${row("temp.", p.oat != null ? `${Math.round(p.oat)} °C` : "")}
      ${row(UI.t("tryby nav", "nav modes", "режими навігації"), nav ? esc2(nav) : "")}
      ${row(UI.t("sygnał", "signal", "сигнал"), `${esc2(p.source || "ADS-B/MLAT")}${Number.isFinite(+p.rssi) && p.rssi !== null ? ` · ${+p.rssi} dBFS` : ""}${Number.isFinite(+p.messages) && p.messages !== null ? ` · ${+p.messages} msg/s` : ""}`)}
    </table>
    ${p.niepewna ? `<div style="color:var(--dl-amber,#ffb020);font-size:0.7333rem;margin-bottom:5px">${UI.t("Niepewna pozycja: przestrzeń powietrzna tego państwa jest zamknięta dla rosyjskich i białoruskich maszyn. Taka pozycja to zwykle błąd (zakłócony GPS maszyny albo odbiornika), ale nie da się wykluczyć nietypowego, uzgodnionego lotu. Inne źródła jej nie potwierdzają, dlatego ikona jest szara.", "Uncertain position: this country's airspace is closed to Russian and Belarusian aircraft. Such a position is usually an error (the aircraft's or a receiver's GPS being jammed), but an unusual, agreed flight cannot be ruled out. Other sources do not confirm it, so the icon is grey.", "Непевна позиція: повітряний простір цієї держави закритий для російських і білоруських літаків. Така позиція зазвичай є помилкою (заглушений GPS літака або приймача), але не можна виключити незвичний погоджений політ. Інші джерела її не підтверджують, тому значок сірий.")}</div>` : ""}
    ${p.held ? `<div style="color:var(--dl-amber,#ffb020);font-size:0.7333rem;margin-bottom:5px">${UI.t("Pozycja wstrzymana: ostatni meldunek odrzucony jako niemożliwy skok (maszyna nie przeleciałaby tego dystansu w tym czasie). Pokazujemy ostatnią wiarygodną pozycję do czasu poprawnego meldunku.", "Position held: the latest report was rejected as an impossible jump (the aircraft could not cover that distance in that time). We show the last credible position until a sound report arrives.", "Позицію утримано: останнє повідомлення відхилено як неможливий стрибок (машина не подолала б цю відстань за такий час). Показуємо останню достовірну позицію до коректного повідомлення.")}</div>` : ""}
    ${p.source === "MLAT" ? `<div style="color:var(--dl-amber,#ffb020);font-size:0.7333rem;margin-bottom:5px">${UI.t("Pozycja z MLAT: policzona przez odbiorniki z różnic czasu dotarcia sygnału, a nie podana przez maszynę. Poza zasięgiem odbiorników — nad Białorusią, Rosją, morzem — potrafi odbiec od prawdziwej o kilkadziesiąt kilometrów. Wysokość, prędkość i kurs schodzą z pokładu i są wiarygodne.", "MLAT position: computed by ground receivers from signal time differences, not reported by the aircraft. Outside receiver coverage — over Belarus, Russia, open sea — it can be tens of kilometres off. Altitude, speed and heading come from the aircraft itself and are reliable.", "Позиція з MLAT: обчислена приймачами з різниці часу надходження сигналу, а не передана самим літаком. Поза зоною приймачів — над Білоруссю, Росією, морем — вона може відхилятися на десятки кілометрів. Висота, швидкість і курс надходять з борту і є достовірними.")}</div>` : ""}
    ${p.source === "MLAT" && p.alt === "ground" ? `<div style="color:var(--dl-amber,#ffb020);font-size:0.7333rem;margin-bottom:5px">${UI.t("„Na ziemi” przy pozycji z MLAT: jeśli w tym miejscu nie ma lotniska, to najpewniej błąd wyliczenia pozycji, a nie lądowanie. Maszyna mogła stać na lotnisku albo być w powietrzu gdzie indziej.", "“On the ground” with an MLAT position: if there is no airfield at this spot, it is most likely a position computation error, not a landing. The aircraft may be parked at an airfield or airborne elsewhere.", "«На землі» при позиції з MLAT: якщо в цьому місці немає аеродрому, це найімовірніше помилка обчислення позиції, а не посадка. Літак міг стояти на аеродромі або бути в повітрі деінде.")}</div>` : ""}
    <button class="btn-follow chip" style="font-size:0.7333rem;padding:3px 8px;margin-bottom:4px">${followHex === p.hex
      ? (UI.t("■ przestań śledzić", "■ stop tracking", "■ припинити стеження")) : (UI.t("📍 śledź trasę", "📍 follow track", "📍 стежити за шляхом"))}</button>
    <div style="color:#9aa6be;font-size:0.7333rem">${UI.t("publiczny transponder ADS-B/MLAT — pozycja emisji, nie namierzanie. Telemetria: dostawcy ADS-B.", "public ADS-B/MLAT transponder — emitted position, not active tracking. Telemetry: ADS-B providers.", "відкритий транспондер ADS-B/MLAT — позиція випромінювання, а не радарне стеження. Телеметрія: постачальники ADS-B.")}${nowaMapa ? "" : " " + UI.t("Zdjęcie modelu: biblioteka lokalna; źródło i licencja powyżej.", "Model photo: local library; source and license above.", "Фото моделі: локальна бібліотека; джерело й ліцензія вище.")}</div>
  </div>`;
}

function openPlanePopup(lngLat, props) {
  const p = (histMode ? historyAdsbByHex : adsbByHex).get(props?.hex) || props;
  if (!p) return;
  markSelected("plane", p.hex);
  const heli = p.heli != null ? p.heli : isHeli(p.cat, p.type, p.desc);
  const uid = "pp" + (++popupSeq);
  const timeNote = histMode ? `<div class="hist-banner">${UI.t("PODGLĄD HISTORII", "HISTORY VIEW", "ПЕРЕГЛЯД ІСТОРІЇ")} — ${watchClock(historyAdsbTime)}<br>${p.historicalOnly
    ? (UI.t("Ostatnia obserwacja", "Last observation", "Останнє спостереження")) + " " + watchClock(p.observedAt) + (UI.t(" — brak pozycji w tej migawce", " — no position in this snapshot", " — немає позиції в цьому знімку"))
    : (UI.t("Pozycja zapisana w wybranej migawce", "Position recorded in the selected snapshot", "Позиція, збережена в обраному знімку"))}</div>` : "";
  const nmMaszyna = nowaMapa ? nowaMapa.malaKarta(nowaMapa.kartaSamolotu(p.type, heli, acRole(p.type, p.desc)), esc2(p.callsign || p.hex || "?"), [
    esc2(acName(p.type, p.desc)),
    acRole(p.type, p.desc) && `<span class="nm-cicho">${esc2(roleText(acRole(p.type, p.desc)))}</span>`,
    p.niepewna && `<span class="nm-niepewna">${UI.t("Pozycja niepewna", "Uncertain position", "Позиція непевна")}</span>`,
    nowaMapa.kursNieznany(p, true, histMode) && nowaMapa.wierszKursu(UI),
  ], UI) : "";
  const nmZnaki = nowaMapa ? nowaMapa.znakiKarty({ ...p, heli, nm_klasa: nowaMapa.klasaSamolotu(p.type, heli, acRole(p.type, p.desc)) }, true, histMode, UI) : "";
  showCard(nmMaszyna + timeNote + planePopupHTML(p, heli, uid) + nmZnaki);
  odslonSpodKarty(lngLat, p);
  if (histMode) document.querySelector("#ac-card .btn-follow")?.remove();
  document.querySelector("#ac-card .btn-follow")
    ?.addEventListener("click", () => { toggleFollow(p.hex); hideCard(); });
  if (nowaMapa) return;                    // nowy wygląd: własna ilustracja zamiast zdjęcia
  // Unikalne uid chroni przed wstawieniem zdjęcia do następnej otwartej karty.
  acPhoto(p).then(ph => {
    const img = document.getElementById(uid), box = document.getElementById(uid + "-box");
    if (ph && ph.src && img && box) {
      const missing = document.getElementById(uid + "-missing");
      img.onload = () => { box.style.display = ""; if (missing) missing.style.display = "none"; };
      img.onerror = () => { box.style.display = "none"; if (missing) missing.style.display = ""; };
      img.alt = ph.model;
      const cr = box.querySelector(".ph-cr");
      if (cr) {
        cr.textContent = window.AircraftPhotos.caption(ph, UI.t("pl", "en", "uk"));
        cr.append(document.createElement("br"), document.createTextNode("📷 " + ph.author + " · "));
        for (const [label, url] of [[UI.t("Źródło", "Source", "Джерело"), ph.sourceUrl], [ph.license, ph.licenseUrl]]) {
          // adres przychodzi z zewnętrznej bazy zdjęć — ten sam filtr co linki z RSS
          const bezp = safeUrl(url); if (!bezp) continue;
          const a = document.createElement("a"); a.textContent = label; a.href = bezp; a.target = "_blank"; a.rel = "noopener noreferrer";
          cr.append(a, document.createTextNode(" · "));
        }
        cr.append(document.createTextNode(ph.sourceCrop
          ? (UI.t("Kadrowanie źródłowe; bez dodatkowego retuszu.", "Source crop; no further retouching.", "Кадрування з оригіналу; без додаткового ретушування."))
          : (UI.t("Miniatura źródłowa; bez retuszu.", "Source thumbnail; no retouching.", "Мініатюра з оригіналу; без ретушування."))));
      }
      // Pierwsze żądanie nowego pliku mogło zostać zapamiętane przez CDN jako
      // 404 przed wdrożeniem. Osobny klucz wersji omija ten ujemny cache.
      img.src = ph.src === "assets/aircraft/b738-39116debcbe1.jpg"
        ? ph.src + "?v=1.7.19"
        : ph.src;
    }
  });
}

/* Ślad śledzonej maszyny + kamera podążająca za nią (jak „śledź samolot" u nich). */
function drawFollowTrail() {
  const src = map.getSource("adsb-trail"); if (!src) return;
  const mode = trailMode("adsb");
  const hexes = mode === "off" ? (followHex ? [followHex] : []) : [...adsbTrails.keys()];
  const features = [];
  for (const h of hexes) {
    // Odcinek dłuższy niż 60 km między sąsiednimi punktami to dziura w danych (maszyna
    // poza zasięgiem odbiorników, aplikacja uśpiona), nie przelot — tam linię przerywamy.
    // Przy odczycie co 2–15 s i zapisie serwera co minutę odrzutowiec robi kilkanaście km.
    const czesci = [];
    let biezaca = [];
    for (const q of adsbTrails.get(h) || []) {
      const pop = biezaca[biezaca.length - 1];
      if (pop && Math.hypot((q.lat - pop[1]) * 110.57,
          (q.lon - pop[0]) * 111.32 * Math.cos(q.lat * Math.PI / 180)) > 60) {
        czesci.push(biezaca); biezaca = [];
      }
      biezaca.push([q.lon, q.lat]);
    }
    czesci.push(biezaca);
    for (const c of czesci) if (c.length >= 2) features.push({ type: "Feature", properties: {},
      geometry: { type: "LineString", coordinates: c } });
  }
  ustawDane("adsb-trail", { type: "FeatureCollection", features });
  // kierunek: kurs i prędkość z transpondera są zmierzone, więc linia na 15 min
  const course = [];
  if (mode === "course" && !histMode) {
    for (const p of adsbByHex.values()) {
      const kmh = ktToKmh(p.gs);
      if (p.lat == null || p.track == null || !kmh || kmh < 60) continue;
      course.push(...courseFeatures(p.lat, p.lon, p.track, kmh, 15, "#39c5ec"));
    }
  }
  ustawDane("adsb-course", { type: "FeatureCollection", features: course });
}

/* ── trasy i kierunek lotu (opcja, 3 stany; osobno NEPTUN i ADS-B) ─────────── */
const TRAIL_KEYS = { neptun: "straznik_trail_neptun", adsb: "straznik_trail_adsb" };
const TRAIL_DEFAULT = { neptun: "trail", adsb: "off" };
function trailMode(kind) {
  try {
    const v = localStorage.getItem(TRAIL_KEYS[kind]);
    return ["off", "trail", "course"].includes(v) ? v : TRAIL_DEFAULT[kind];
  } catch { return TRAIL_DEFAULT[kind]; }
}
function movePoint(lat, lon, bearing, km) {
  const r = bearing * Math.PI / 180;
  const nlat = lat + (km / 110.57) * Math.cos(r);
  return [lon + (km / (111.32 * Math.cos(nlat * Math.PI / 180))) * Math.sin(r), nlat];
}
/* Linia kierunku z kropkami co 5 min — zakłada niezmieniony kurs i prędkość. */
function courseFeatures(lat, lon, bearing, kmh, minutes, color) {
  const coords = [[lon, lat]], ticks = [];
  for (let m = 5; m <= minutes; m += 5) {
    const pt = movePoint(lat, lon, bearing, kmh * m / 60);
    coords.push(pt);
    ticks.push({ type: "Feature", properties: { color, min: m },
      geometry: { type: "Point", coordinates: pt } });
  }
  return [{ type: "Feature", properties: { color },
    geometry: { type: "LineString", coordinates: coords } }, ...ticks];
}
/* Kurs NEPTUN tylko ZMIERZONY z ruchu: serwer (heading_estimated) albo własny ślad
   z przesunięciem ≥ 2 km. „Kursem na X” różnił się od faktycznego ruchu o medianę
   90° (audyt C6/G3), więc nie rysujemy dla niego kierunku. */
function measuredHeading(t) {
  if (isApproxPosition(t)) return null;
  if (t.heading_estimated != null) return +t.heading_estimated;
  const pts = trackPoints(t);
  if (pts.length < 2 || !Places?.bearingDeg) return null;
  const b = pts[pts.length - 1];
  if (Date.now() - b.ms > 20 * 60000) return null;       // stary ślad to nie kurs
  for (let i = pts.length - 2; i >= 0; i--) {
    const a = pts[i];
    // 20.11.2026 (lustro neptun.prog_ruchu_km): przesunięcie < niepewność to szum
    if (kmBetween(a, b) >= Math.max(2, Number(t.uncertaintyKm) || 0)) return Places.bearingDeg(a.lat, a.lon, b.lat, b.lon);
  }
  return null;
}
const kmBetween = (a, b) => Math.hypot((b.lat - a.lat) * 110.57,
  (b.lon - a.lon) * 111.32 * Math.cos(b.lat * Math.PI / 180));
/* Trasa z trzech źródeł: `trail` NEPTUN-a, krótka historia z serwera (dostępna od
   razu po otwarciu aplikacji) i własny zapis. Posortowana w czasie, bez duplikatów. */
const TRACK_MAX_AGE_MS = 45 * 60000;
function trackPoints(t) {
  if (isApproxPosition(t)) return [];
  const now = Date.now(), all = [];
  for (const q of cleanTrail(t)) all.push({ lat: q.lat, lon: q.lon, ms: Date.parse(q.t) || 0 });
  for (const q of t.straznik_trail || []) all.push({ lat: q.lat, lon: q.lon, ms: (q.t || 0) * 1000 });
  for (const q of localTrails.get(t.id) || []) all.push({ lat: q.lat, lon: q.lon, ms: q.t || 0 });
  all.sort((x, y) => x.ms - y.ms);
  const out = [];
  for (const q of all) {
    if (q.ms && now - q.ms > TRACK_MAX_AGE_MS) continue;
    const last = out[out.length - 1];
    if (last && kmBetween(last, q) < 0.3) continue;
    out.push(q);
  }
  return out;
}
/* Czy ślad potwierdza zbliżanie się do granicy (20.11.2026). Kurs z ruchu bierze się
   z dwóch pozycji oddalonych o ≥2 km — przy niepewności meldunku ±4 km sam szum daje
   „kurs”. Tu patrzymy na cały ślad (≤45 min): przesunięcie netto od najstarszego
   punktu do bieżącej pozycji rzutujemy na kierunek do najbliższego punktu granicy
   (bearing_to_border z serwera). Odległość na początku śladu to więc przybliżenie
   (≈): bieżąca odległość plus ta składowa. Werdykt dopiero od 10 min śladu. */
const ZBLIZANIE_MIN_SLAD_MIN = 10, ZBLIZANIE_MIN_KM = 2;
function zblizanieDoGranicy(t) {
  const a = t?.pl_assessment;
  if (!a || a.inside_pl || a.dist_km == null || a.bearing_to_border == null || !Places?.bearingDeg) return null;
  if (t.lat == null || t.lon == null) return null;
  const pts = trackPoints(t);
  if (!pts.length || !pts[0].ms) return null;
  const p0 = pts[0], teraz = { lat: +t.lat, lon: +t.lon };
  const msB = Math.max(Date.parse(t.confirmedAt || t.updatedAt || "") || 0, pts[pts.length - 1].ms || 0);
  const sladMin = (msB - p0.ms) / 60000;
  if (!(sladMin >= ZBLIZANIE_MIN_SLAD_MIN)) return null;
  const netKm = kmBetween(p0, teraz);
  const kurs = netKm > 0 ? Places.bearingDeg(p0.lat, p0.lon, teraz.lat, teraz.lon) : 0;
  const kuGranicyKm = netKm * Math.cos((kurs - Number(a.bearing_to_border)) * Math.PI / 180);
  const distB = Number(a.dist_km);
  return { min: Math.round(sladMin), netKm, kuGranicyKm, uncKm: Number(t.uncertaintyKm) || 0,
    distA: distB + kuGranicyKm, distB, nieZbliza: kuGranicyKm < ZBLIZANIE_MIN_KM };
}
function toggleFollow(hex) {
  followHex = followHex === hex ? null : hex;
  drawFollowTrail();
  if (followHex && adsbByHex.has(followHex)) {
    const p = adsbByHex.get(followHex);
    map.flyTo({ center: [p.lon, p.lat], zoom: Math.max(map.getZoom(), 7), duration: 800 });
  }
  toast(followHex
    ? UI.t("<b>Śledzę samolot.</b><br>Mapa podąża, trasa rysowana. Dotknij ponownie, by przestać.", "<b>Following the aircraft.</b><br>The map follows it and draws the track. Tap again to stop.", "<b>Стежу за літаком.</b><br>Мапа рухається за ним, маршрут малюється. Торкніться ще раз, щоб зупинити.")
    : UI.t("Śledzenie wyłączone.", "Following stopped.", "Стеження вимкнено."));
}

/* ── alarmy obwodów UA na mapie ─────────────────────────────────────────────
   Podświetlamy obwód, dopóki jego alarm daje punkty któremuś województwu —
   te same sygnały co w panelu, więc mapa i lista mówią to samo. Alarm liczy się
   do 60 min od ogłoszenia (serwer nie dostaje dziś jego zakończenia). */
const OBLAST_COLOR = kd("obwod", "#ff6f91");
let oblastInfo = new Map();
/* Stan obszarów, który mapa już ma (źródło → id → wartość jako tekst). Pomiar 26.11.2026:
   co aktualizację stanu (kilka razy na minutę) ustawialiśmy od nowa wszystkie rejony UA
   z alarmem, obwody, kraje i województwa, także bez zmian — każde ustawienie to
   przerysowanie mapy, ~4–5 na sekundę w spoczynku, ciężkie dla telewizorów. Teraz
   ustawiamy tylko to, co się zmieniło; wygląd ten sam. Gdy źródło dostaje nowe dane
   (setData), jego wpis czyścimy, żeby stan nałożyć jeszcze raz. */
const stanyMapy = { obwody: new Map(), rejony: new Map(), kraje: new Map(), voiv: new Map() };
function ustawStan(zrodlo, id, v) {
  const k = JSON.stringify(v), m = stanyMapy[zrodlo];
  if (m.get(id) === k) return;
  map.setFeatureState({ source: zrodlo, id }, v);
  m.set(id, k);
}
function oblastsFrom(sigs) {
  const m = new Map();
  for (const s of sigs || []) {
    const k = s.event_type === "ua_alert_border" && s.details?.oblast;
    // zakończony alarm gaśnie od razu; trwający dłużej niż 30 min świeci słabiej
    const weight = s.weight ?? 1;
    if (!k || !((s.points || 0) > 0) || s.alert_ended || weight <= 0) continue;
    const e = m.get(k) || { w: 0, since: null, per: [] };
    e.w = Math.max(e.w, Math.min(1, s.points * weight));
    const since = s.details.episode || s.ts;
    if (!e.since || since < e.since) e.since = since;
    e.per.push({ voiv: s.voivodeship, points: s.points * weight, counted: s.counted_points,
                 km: s.details.distance_km, half: weight < 1 });
    m.set(k, e);
  }
  return m;
}
function paintOblasts(sigs) {
  ostatnieObwodyUA = sigs;
  if (!mapReady || !map.getSource("obwody")) return;
  const next = oblastsFrom(sigs);
  if (next.size) wczytajGeoUA("obwody");        // jest co rysować — dociągnij granice
  for (const k of new Set([...oblastInfo.keys(), ...next.keys()]))
    ustawStan("obwody", k, { active: next.has(k), w: next.get(k)?.w || 0 });
  oblastInfo = next;
}

/* ── alarmy u sąsiadów tylko do obserwacji (bez punktów, 15.09.2026) ── */
let raionsByOblast = {};           // obwód (ukr., bez „область”) → klucze rejonów z mapy

/* Geometria Ukrainy: obwody 328 KB + rejony 156 KB po gzipie, razem prawie pół
   megabajta. Do 27.09.2026 pobierała się przy KAŻDYM wejściu na stronę, choć
   warstwa obwodów ma fill-opacity 0, dopóki nie ma alarmu — a 24.09.2026 było
   231 tys. odsłon w dobę. Płacili za to głównie ludzie na danych komórkowych
   w trakcie zdarzenia, czyli dokładnie ci, którym ma być lekko.

   Odkładamy WYŁĄCZNIE pobranie danych: warstwy i ich obsługa kliknięć powstają
   przy starcie, puste, więc kolejność rysowania jest ustalona raz na zawsze.
   Po nieudanym pobraniu wracamy do stanu „nie wczytane" i spróbujemy przy
   następnym alarmie. */
const uaGeo = { rejony: null, obwody: null };      // null | "wczytuje" | "gotowe"
const UA_GEO_PLIKI = {
  rejony: "assets/rejony-ua-v1.geojson?v=1.7.82",
  obwody: "assets/obwody-ua.geojson?v=1.7.82",
};
let ostatnieRejonyUA = null, ostatnieObwodyUA = null;   // do przemalowania po pobraniu

async function wczytajGeoUA(ktore) {
  if (uaGeo[ktore] || !mapReady) return;
  uaGeo[ktore] = "wczytuje";
  try {
    const gj = await (await fetch(UA_GEO_PLIKI[ktore])).json();
    const zrodlo = map.getSource(ktore);
    if (!zrodlo || !gj?.features?.length) { uaGeo[ktore] = null; return; }
    if (ktore === "rejony") {
      raionsByOblast = {};
      for (const f of gj.features)
        (raionsByOblast[f.properties.o] = raionsByOblast[f.properties.o] || []).push(f.properties.k);
    }
    zrodlo.setData(gj);
    stanyMapy[ktore].clear();
    uaGeo[ktore] = "gotowe";
    // alarm był wcześniej niż geometria — malujemy jeszcze raz, już po danych
    if (ktore === "rejony") { paintRaionAlerts(ostatnieRejonyUA); window.Zapas?.odswiez(); }
    else paintOblasts(ostatnieObwodyUA);
  } catch (err) {
    uaGeo[ktore] = null;
    console.warn("geometria UA", ktore, err);
  }
}
let raionAlertInfo = new Map();    // klucz rejonu → wpis alarmu NEPTUN-a
let countryAlerts = new Map();     // ISO3 kraju z trwającym alarmem -> opis do karty
const UA_LATIN = { а:"a",б:"b",в:"v",г:"h",ґ:"g",д:"d",е:"e",є:"ie",ж:"zh",з:"z",и:"y",і:"i",ї:"i",й:"i",
  к:"k",л:"l",м:"m",н:"n",о:"o",п:"p",р:"r",с:"s",т:"t",у:"u",ф:"f",х:"kh",ц:"ts",ч:"ch",ш:"sh",
  щ:"shch",ь:"",ю:"iu",я:"ia" };
const UA_LATIN_INITIAL = { є:"ye", ї:"yi", й:"y", ю:"yu", я:"ya" };
// Rejony przemianowane w 2024 r. (NEPTUN ma nowe nazwy, granice z 2022 — stare) i
// odmienna pisownia w źródle granic.
const RAION_ALIAS = { zviahelskyi:"novohradvolynskyi", volodymyrskyi:"volodymyrvolynskyi",
  sheptytskyi:"chervonohradskyi", berestynskyi:"krasnohradskyi", samarivskyi:"novomoskovskyi",
  kerchenskyi:"kerchynskyi" };
/* Ukraińska nazwa rejonu → klucz jak w rejony-ua-v1.geojson (transliteracja urzędowa). */
function raionKey(name) {
  const words = String(name || "").toLowerCase().replace(/[’ʼ'`]/g, "")
    .replace(/\s*(район|р-н)\s*$/, "").replace(/зг/g, "zgh").split(/[\s-]+/);
  const k = words.map(w => [...w].map((ch, i) =>
    (i === 0 && UA_LATIN_INITIAL[ch]) || (UA_LATIN[ch] ?? ch)).join("")).join("").replace(/[^a-z]/g, "");
  return RAION_ALIAS[k] || k;
}
const oblastShort = s => String(s || "").replace(/^м\.\s*/, "").replace(/\s+область$/i, "").trim();
function paintRaionAlerts(areas) {
  ostatnieRejonyUA = areas;
  if (!mapReady || !map.getSource("rejony")) return;
  if ((areas || []).length) wczytajGeoUA("rejony");
  const next = new Map();
  const rank = { red: 2, yellow: 1 };
  const put = (k, a) => { const prev = next.get(k);
    if (!prev || (rank[a.l] || 0) > (rank[prev.l] || 0)) next.set(k, a); };
  for (const a of areas || []) {
    if (a.w === "oblast") {
      for (const k of raionsByOblast[oblastShort(a.n)] || raionsByOblast[oblastShort(a.o)] || []) put(k, a);
    } else {
      const k = raionKey(a.k || a.n);
      if ((raionsByOblast[oblastShort(a.o)] || []).includes(k)) put(k, a);
      // Dopóki granice się nie wczytały, raionsByOblast jest puste i KAŻDY rejon
      // wyglądałby na nieznany — ostrzegamy dopiero, gdy jest z czym porównywać.
      else if (uaGeo.rejony === "gotowe" && !paintRaionAlerts.warned?.has(k)) {
        (paintRaionAlerts.warned = paintRaionAlerts.warned || new Set()).add(k);
        console.warn("Strażnik: rejon bez granic na mapie", a.n, a.o, k);
      }
    }
  }
  for (const k of new Set([...raionAlertInfo.keys(), ...next.keys()]))
    ustawStan("rejony", k, { alert: next.get(k)?.l === "red" ? "red"
      : next.has(k) ? "yellow" : "" });
  raionAlertInfo = next;
}
/* Powod alarmu przychodzi z NEPTUN-a po ukrainsku i POWTARZA poziom, ktory
   linijke wyzej mamy juz przetlumaczony („Ракетна загроза (червоний рівень)").
   Tlumaczymy sam rodzaj zagrozenia i ucinamy nawias. Tresci, ktorej nie znamy,
   NIE udajemy, ze rozumiemy — pokazujemy ja w cudzyslowie jako cytat ze zrodla. */
const RAION_REASON = [
  [/ракет/i, ["zagrożenie rakietowe", "missile threat", "ракетна загроза"]],
  [/дрон|бпла|шахед/i, ["zagrożenie dronowe", "drone threat", "дронова загроза"]],
  [/артилер|обстріл/i, ["ostrzał artyleryjski", "shelling", "артилерійський обстріл"]],
  [/авіа|літак/i, ["zagrożenie z powietrza", "air threat", "авіаційна загроза"]],
];
function raionReason(r) {
  const t = String(r || "").trim();
  if (!t) return "";
  const bez = t.replace(/\s*\([^)]*\)\s*$/, "");
  for (const [re, [pl, en, uk]] of RAION_REASON) if (re.test(bez)) return UI.t(pl, en, uk);
  return UI.isUk ? bez : `„${bez}"`;
}
/* „Конотопський район" zostawalo surowe w polskim i angielskim interfejsie.
   Nazwa wlasna nie ma polskiego odpowiednika, wiec transliterujemy rdzen
   i dokladamy przetlumaczone slowo „rejon". Po ukrainsku zostaje oryginal. */
function raionName(s) {
  const t = String(s || "").trim();
  if (!t || UI.isUk) return t;
  const rdzen = t.replace(/\s*район$/i, "");
  return UI.t(`rejon ${placeName(rdzen)}`, `${placeName(rdzen)} raion`, t);
}
function openRaionAlert(a) {
  markSelected(null, null);
  const since = Date.parse(a.s || "");
  const t = Number.isFinite(since) ? new Date(since).toLocaleTimeString(UI.t("pl-PL", "en-GB", "uk-UA"),
    { hour: "2-digit", minute: "2-digit" }) : "?";
  const where = a.w === "oblast" ? oblastPL(a.n)
    : `${raionName(a.n)}${a.o ? " · " + oblastPL(a.o) : ""}`;
  const lvl = a.l === "red" ? (UI.t("poziom czerwony", "red level", "червоний рівень")) : (UI.t("poziom żółty", "yellow level", "жовтий рівень"));
  showCard(`
    <div class="zone-head"><b style="color:${a.l === "red" ? "#ff6b78" : "#ffc04d"}">📢 ${esc2(where)}</b>
      <span style="color:#8fa3c4"><span class="kropka">· </span>${UI.t("alarm powietrzny w Ukrainie", "air-raid alert in Ukraine", "повітряна тривога в Україні")}</span></div>
    <span style="color:#8fa3c4">${UI.t(`Od ${t} · ${lvl}`, `Since ${t} · ${lvl}`, `Від ${t} · ${lvl}`)}${(() => { const r = raionReason(a.r); return r ? " · " + esc2(r) : ""; })()}</span><br>
    <span style="color:#9aa6be">${a.z === "zapas" ? UI.t("Alarm z zapasu: NEPTUN nie odpowiada, więc Strażnik czyta ukraiński kanał alarmów powietrznych. Taki alarm liczy się jak zwykle, ale zapas sam nie da czerwonego.", "Alert from the backup: NEPTUN is not responding, so Strażnik reads a Ukrainian air-raid alert channel. Such an alert counts as usual, but the backup alone never raises red.", "Тривога з резерву: NEPTUN не відповідає, тому Strażnik читає український канал повітряних тривог. Така тривога враховується як звичайно, але резерв сам не дає червоного.")
      : UI.t("Tylko do obserwacji — nie dolicza punktów. Punkty dają wyłącznie alarmy w obwodach blisko Polski (różowy obrys). Źródło: NEPTUN.", "Shown for information only — it adds no points. Points come only from alerts in the oblasts near Poland (pink outline). Source: NEPTUN.", "Лише для спостереження — балів не додає. Бали дають тільки тривоги в областях поблизу Польщі (рожевий контур). Джерело: NEPTUN.")}</span>`);
}
/* Kraje, które umiemy podświetlić: trzy bałtyckie (punktują) i sześć
   dołożonych 03.10.2026 w trybie cienia (karta i panel tak, punkty nie). */
const BALTIC_ISO3 = { LT: "LTU", LV: "LVA", EE: "EST",
  MD: "MDA", RO: "ROU", SK: "SVK", CZ: "CZE", SE: "SWE", HU: "HUN" };
function paintCountryAlerts(sigs) {
  if (!mapReady || !map.getSource("kraje")) return;
  const next = new Map();
  for (const s of sigs || []) {
    const iso = s.event_type === "baltic_alert" && BALTIC_ISO3[s.details?.country];
    if (!iso || s.cleared || (s.weight ?? 1) <= 0) continue;
    const e = next.get(iso) || { country: s.details.country, per: [], since: s.ts,
                                 sig: s, shadow: !!s.details.shadow };
    e.per.push({ voiv: s.voivodeship, points: Number(s.points) || 0,
                 wouldBe: Number(s.details.would_be) || 0 });
    if (s.ts < e.since) { e.since = s.ts; e.sig = s; }
    next.set(iso, e);
  }
  for (const iso of new Set([...countryAlerts.keys(), ...next.keys()]))
    ustawStan("kraje", iso, { alert: next.has(iso) });
  countryAlerts = next;
}
/* Karta podświetlonej Litwy, Łotwy albo Estonii — jak karta obwodu UA (22.09.2026). */
function openCountryAlert(e) {
  markSelected(null, null);
  const name = balticName(e.country);
  const since = new Date(e.since).toLocaleTimeString(UI.t("pl-PL", "en-GB", "uk-UA"),
    { hour: "2-digit", minute: "2-digit" });
  const quote = String(e.sig.title || "").replace(/^[^„]*/, "");
  const link = safeUrl(e.sig.details?.link);
  const art = link ? `<a href="${esc(link)}" target="_blank" rel="noopener">${esc2(quote)}</a>` : esc2(quote);
  // `en` bylo tu uzyte, ale zadeklarowane dopiero w openOblastCard — karta
  // sasiada rzucala „ReferenceError: en is not defined" i NIE OTWIERALA SIE
  // ANI RAZU od 22.09.2026. Potwierdzone na produkcji 03.10 przy alarmie na Litwie.
  const en = UI.isEn;
  const num = (v) => en ? Number(v).toFixed(2).replace(/0$/, "") : Number(v).toFixed(2).replace(/0$/, "").replace(".", ",");
  // W trybie cienia punkty są zerowe z założenia. Pokazywanie „+0 pkt" przy
  // każdym województwie wyglądałoby jak zepsuta punktacja, więc piszemy, czego
  // zdarzenie dotyczy, i osobno — ile BY dawało, gdyby było włączone.
  const rows = e.shadow
    ? `${UI.t("Dotyczy", "Applies to", "Стосується")}: ${
        e.per.map(r => esc2(UI.voiv(r.voiv))).join(", ")}<br><b>${
        UI.t("0 pkt — obserwacja", "0 pt — observation only", "0 балів — лише спостереження")}</b>`
    : e.per.sort((a, b) => b.points - a.points).map(r =>
      `${UI.t("woj. ", "", "воєв. ")}${esc2(UI.voiv(r.voiv))}: <b>+${num(r.points)} ${UI.t("pkt", "pt", "бал.")}</b>`).join("<br>");
  const naj = Math.max(0, ...e.per.map(r => r.wouldBe || 0));
  const stopka = e.shadow
    ? UI.t(`Od 3 października 2026 Strażnik czyta też media w Mołdawii, Rumunii, na Słowacji, w Czechach, Szwecji i na Węgrzech. Na razie tylko obserwuje: takie doniesienie widać na mapie i w panelu sygnałów, ale NIE dodaje punktów i samo nie może niczego podnieść. Czeskie i słowackie redakcje piszą o cudzej przestrzeni powietrznej częściej niż o własnej, więc najpierw przez kilka tygodni sprawdzamy, czy filtr się nie myli. Gdyby wagi były włączone, to doniesienie dałoby najwyżej ${num(naj)} pkt.`,
           `Since 3 October 2026 Strażnik also reads the media in Moldova, Romania, Slovakia, Czechia, Sweden and Hungary. For now it only watches: a report like this shows on the map and in the signal panel, but adds NO points and cannot raise anything by itself. Czech and Slovak newsrooms write about other countries' airspace more often than their own, so the filter is being checked for a few weeks first. With the weights switched on, this report would add at most ${num(naj)} pt.`,
           `З 3 жовтня 2026 року Strażnik читає також медіа Молдови, Румунії, Словаччини, Чехії, Швеції та Угорщини. Поки що лише спостерігає: таке повідомлення видно на карті та в панелі сигналів, але воно НЕ додає балів і саме нічого не підвищує. Чеські та словацькі редакції пишуть про чужий повітряний простір частіше, ніж про власний, тому спершу кілька тижнів перевіряємо фільтр. З увімкненими вагами це повідомлення дало б щонайбільше ${num(naj)} бала.`)
    : UI.t("Kraje bałtyckie nie mają publicznego kanału alarmów, więc Strażnik czyta ich portale informacyjne i liczy tylko świeży tytuł ogłaszający alarm. Waga maleje z odległością: Litwa 0,3 pkt, Łotwa 0,18, Estonia 0,12 (zachodniopomorskie połowę). Artykuł o odwołaniu alarmu gasi podświetlenie.",
           "The Baltic states have no public alert feed, so Strażnik reads their news portals and counts only a fresh headline announcing the alert. The weight falls with distance: Lithuania 0.3 pt, Latvia 0.18, Estonia 0.12 (half of that for West Pomerania). An article about the alert ending clears the highlight.",
           "Країни Балтії не мають відкритого каналу тривог, тому Strażnik читає їхні інформаційні портали й рахує лише свіжий заголовок, що оголошує тривогу. Вага спадає з відстанню: Литва 0,3 бала, Латвія 0,18, Естонія 0,12 (Західнопоморське — половину). Стаття про відбій гасить підсвічення.");
  showCard(`
    <div class="zone-head"><b style="color:${e.shadow ? "#ffc04d" : "#ff6b78"}">📢 ${esc2(name)}</b>
      <span style="color:#8fa3c4"><span class="kropka">· </span>${e.shadow
        ? UI.t("zdarzenie w przestrzeni powietrznej (doniesienie mediów)", "airspace event (media report)", "подія в повітряному просторі (за повідомленнями ЗМІ)")
        : UI.t("alarm powietrzny (doniesienie mediów)", "air-raid alert (media report)", "повітряна тривога (за повідомленнями ЗМІ)")}</span></div>
    <span style="color:#8fa3c4">${UI.t(`Doniesienie z ${since}:`, `Reported at ${since}:`, `Повідомлення від ${since}:`)}</span> ${art}<br>
    ${rows}<br>
    <span style="color:#9aa6be">${stopka}</span>`);
}
function openOblastCard(p) {
  const e = oblastInfo.get(p.oblast);
  if (!e) return;
  markSelected(null, null);
  const en = UI.isEn;
  const name = UI.t(`Obwód ${p.pl}`, `${p.en} oblast`, `Область ${p.pl}`);
  const since = e.since ? new Date(e.since).toLocaleTimeString(UI.t("pl-PL", "en-GB", "uk-UA"),
    { hour: "2-digit", minute: "2-digit" }) : "?";
  const rows = e.per.sort((a, b) => b.points - a.points).map(r => {
    const km = r.km == null ? "" : r.km <= 0 ? (UI.t(" (przy granicy)", " (at the border)", " (біля кордону)")) : ` — ${r.km} km`;
    const pts = Number(r.points).toFixed(2).replace(/0$/, "");
    const counted = r.counted != null && Math.abs(r.counted - r.points) >= 0.01
      ? ` <span style="color:#9aa6be">(${UI.t("wliczone", "counted", "враховано")} ${en ? Number(r.counted).toFixed(1) : Number(r.counted).toFixed(1).replace(".", ",")} — ${UI.t("limit klasy", "class cap", "ліміт класу")})</span>` : "";
    const half = r.half ? ` <span style="color:#9aa6be">(${UI.t("połowa wagi — alarm trwa ponad 30 min", "half weight — the alert has lasted over 30 min", "половина ваги — тривога триває понад 30 хв")})</span>` : "";
    return `${UI.t("woj. ", "", "воєв. ")}${esc2(UI.voiv(r.voiv))}${km}: <b>+${UI.isEn ? pts : pts.replace(".", ",")} ${UI.t("pkt", "pt", "бал.")}</b>${half}${counted}`;
  }).join("<br>");
  showCard(`
    <div class="zone-head"><b style="color:#ff8aa3">📢 ${esc2(name)}</b>
      <span style="color:#8fa3c4"><span class="kropka">· </span>${UI.t("alarm powietrzny", "air-raid alert", "повітряна тривога")}</span></div>
    <span style="color:#8fa3c4">${UI.t(`Alarm trwa od ${since}.`, `Alert in progress since ${since}.`, `Тривога триває від ${since}.`)}</span><br>
    ${rows}<br>
    <span style="color:#9aa6be">${UI.t("Alarm ogłasza ukraińska obrona cywilna dla całego obwodu. Waga maleje z odległością od województwa (tabela w instrukcji), a cała klasa ma limit 1 pkt. Przez pierwsze 30 minut alarm liczy się w pełni, potem w połowie, dopóki trwa; gdy się skończy, punkty i podświetlenie znikają od razu.", "Ukraine's civil defence declares the alert for the whole oblast. Its weight falls with the distance from the province (table in the user guide), and the whole class is capped at 1 pt. For the first 30 minutes the alert counts in full, then at half weight while it lasts; when it ends, the points and the highlight disappear at once.", "Тривогу оголошує українська цивільна оборона для всієї області. Вага спадає з відстанню від воєводства (таблиця в інструкції), а весь клас має ліміт 1 бал. Перші 30 хвилин тривога рахується повністю, потім наполовину, доки триває; коли вона закінчується, бали й підсвічення зникають одразу.")}</span>`, { big: true });
}

function updateVoivStates() {
  if (histMode) return;   // mapa pokazuje wtedy chwilę wybraną suwakiem
  const voivs = state?.fusion?.voivodeships || {};
  const allSigs = Object.values(voivs).flatMap(st => st.signals || []);
  paintOblasts(allSigs);
  paintCountryAlerts(allSigs);
  paintRaionAlerts(state?.neptun?.alert_areas);
  window.Zapas?.odswiez();
  for (const [name, st] of Object.entries(voivs)) {
    ustawStan("voiv", name, { score: Math.min(st.score, 8), level: st.level, spill: spillRaised(st) });
  }
  updatePowStates(state?.fusion?.powiaty, state?.fusion?.powiaty_pkt);
  applyPodzialMapy();     // tryb wbudowany (bez serwera) przełącza mapę na województwa i z powrotem
}

/* Który powiat pokazać w wierszu „mój region” (zgłoszenie usera 21.11.2026: przy spokoju
   pokazywał „powiat biłgorajski” — piąte miejsce — bo lista powiatów jest posortowana po
   TERYT). Przy spokoju: powiat PIERWSZEGO miejsca (jak dotąd województwo pierwszego
   miejsca). Przy alarmie: najwyższy poziom, potem punkty, potem kolejność miejsc. */
function wybierzPowiatBanera(lista, kolejnosc = []) {
  const kol = ["none", "elevated", "high"];
  const poz = t => { const i = kolejnosc.indexOf(t); return i < 0 ? 1e6 : i; };
  const lv = p => Math.max(0, kol.indexOf(p.level || "none"));
  const maks = Math.max(...lista.map(lv));
  const pula = lista.filter(p => lv(p) === maks);
  return pula.sort((a, b) => (maks > 0 ? (+b.score || 0) - (+a.score || 0) : 0) || poz(a.terc) - poz(b.terc))[0];
}
/* Powiat z najwyższym poziomem w migawce historii (rzadki słownik `powiaty`): poziom, potem
   punkty. null, gdy żaden nie miał żółtego ani czerwonego. `wiecej` — ile jeszcze z alarmem. */
function najwyzszyPowiatHistorii(pw) {
  const kol = ["none", "elevated", "high"];
  const lista = Object.entries(pw || {}).map(([terc, p]) => ({ terc, level: p?.level || "none", score: +p?.score || 0 }))
    .filter(p => p.level === "elevated" || p.level === "high")
    .sort((a, b) => kol.indexOf(b.level) - kol.indexOf(a.level) || b.score - a.score || a.terc.localeCompare(b.terc));
  return lista.length ? { ...lista[0], wiecej: lista.length - 1 } : null;
}
/* Powiaty miejsc z alarmami w kolejności miejsc (pierwsze miejsce = „mój region”). */
function kolejnoscPowiatowMiejsc() {
  const out = [];
  if (!granicePowiatow || !Powiaty) return out;
  for (const m of savedPlaces) {
    if (!m.alerts) continue;
    for (const t of (Powiaty.powiatMiejsca(granicePowiatow, m)?.powiaty || [])) if (!out.includes(t)) out.push(t);
  }
  return out;
}
const wielkaPierwsza = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
/* Pigułka „mój region” w torze powiatów — przewijana w pętli między powiatami miejsc
   (22.11.2026, user): strzałki po obu stronach i przesunięcie palcem, punkty zawsze widoczne
   jak dotąd przy województwie. Kolejność jak miejsca. Na start (i po każdym WZROŚCIE
   najwyższego poziomu wśród moich powiatów) pokazuje powiat wybrany przez
   wybierzPowiatBanera — alarm nie schowa się za ręcznie wybranym spokojnym powiatem. */
let banerPowWybor = null;      // { terc, maks } — ręczny wybór i najwyższy poziom w tamtej chwili
let banerPrzesuniety = 0;      // znacznik czasu przesunięcia palcem (tłumi klik po geście)
const POZIOMY_BANERA = ["none", "elevated", "high"];
function powiatyBanera(lista, kolejnosc = [], wybor = null) {
  const poz = t => { const i = kolejnosc.indexOf(t); return i < 0 ? 1e6 : i; };
  const uloz = [...lista].sort((a, b) => poz(a.terc) - poz(b.terc) || a.terc.localeCompare(b.terc));
  const maks = Math.max(...lista.map(p => Math.max(0, POZIOMY_BANERA.indexOf(p.level || "none"))));
  const reczny = wybor && maks <= wybor.maks ? uloz.find(p => p.terc === wybor.terc) : null;
  return { uloz, maks, biez: reczny || wybierzPowiatBanera(lista, kolejnosc), reczny: !!reczny };
}
function rysujBanerPowiatu(banner, powBaner, kierunek = 0) {
  const { uloz, maks, biez, reczny } = powiatyBanera(powBaner, kolejnoscPowiatowMiejsc(), banerPowWybor);
  if (!reczny) banerPowWybor = null;
  else if (maks < banerPowWybor.maks) banerPowWybor.maks = maks;   // spadek: następny wzrost znów pokaże alarm
  const n = uloz.length, i = uloz.indexOf(biez);
  const lvl = biez.level || "none";
  const pkt = +biez.score || 0;
  const strz = (kier, d, et) => `<button type="button" class="ban-strz" data-kier="${kier}" aria-label="${et}">`
    + `<svg viewBox="0 0 10 16" aria-hidden="true"><path d="${d}"/></svg></button>`;
  banner.className = "level-" + lvl + (n > 1 ? " z-strzalkami" : "");
  banner.innerHTML = (n > 1 ? strz(-1, "M7 2 2 8l5 6", UI.t("Poprzedni powiat", "Previous county", "Попередній повіт")) : "")
    + `<span class="znak" aria-hidden="true">${lvl === "high" ? "!" : ""}</span>`
    + `<span class="ban-tresc${kierunek ? (kierunek > 0 ? " wjazd-p" : " wjazd-l") : ""}"><b class="pow-nazwa">${
      esc(wielkaPierwsza(nazwaPowiatuMapy(biez.terc)))}</b> — <span class="lvl">${
      lvl === "none" ? (pkt > 0 ? UI.t("poniżej progu", "below threshold", "нижче порога") : UI.t("brak alarmu", "no alert", "немає тривоги"))
      : LEVEL_LABEL[lvl]}</span>
      <span class="muted">${pktTxt(pkt)}${lvl === "none" && pkt > 0 ? "/" + pktTxt(powProgZolty(biez.terc)) : ""} ${UI.t("pkt", "pts", "бал.")}${n > 1 ? ` · ${i + 1}/${n}` : ""}</span></span>`
    + (n > 1 ? strz(1, "M3 2l5 6-5 6", UI.t("Następny powiat", "Next county", "Наступний повіт")) : "");
  banner.querySelectorAll(".ban-strz").forEach(b => b.addEventListener("click", e => {
    e.stopPropagation();
    przesunBanerPowiatu(+b.dataset.kier);
  }));
  banner.onclick = () => {
    if (Date.now() - banerPrzesuniety < 500) return;
    if (powCecha(biez.terc)) openPowCard(biez.terc);
    else { setPanel(true); openCard(biez.woj || granicePowiatow?.pow?.[biez.terc]?.w); }
  };
}
function przesunBanerPowiatu(d) {
  const banner = document.getElementById("my-banner");
  const lista = powiatyBanera_();
  if (!banner || !lista || lista.length < 2) return;
  const { uloz, maks, biez } = powiatyBanera(lista, kolejnoscPowiatowMiejsc(), banerPowWybor);
  const j = (uloz.indexOf(biez) + d + uloz.length) % uloz.length;
  banerPowWybor = { terc: uloz[j].terc, maks };
  const fokus = document.activeElement?.classList?.contains("ban-strz");
  rysujBanerPowiatu(banner, lista, d);
  // przerysowanie podmienia strzałki — fokus klawiatury i czytnika ekranu wraca na tę samą
  if (fokus) banner.querySelector(`.ban-strz[data-kier="${d}"]`)?.focus({ preventScroll: true });
}
/* Przesunięcie palcem po pigułce: w lewo — następny powiat, w prawo — poprzedni. */
(() => {
  const b = document.getElementById("my-banner");
  if (!b) return;
  let x0 = null, y0 = 0;
  b.addEventListener("touchstart", e => {
    x0 = e.touches.length === 1 ? e.touches[0].clientX : null;
    y0 = e.touches.length === 1 ? e.touches[0].clientY : 0;
  }, { passive: true });
  b.addEventListener("touchend", e => {
    if (x0 == null || !b.querySelector(".ban-strz")) { x0 = null; return; }
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) < 36 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
    banerPrzesuniety = Date.now();
    przesunBanerPowiatu(dx < 0 ? 1 : -1);
  }, { passive: true });
})();
/* Karta powiatu (1.8.10): poziom i punkty powiatu, Twoje miejsca w nim i punktacja
   województwa z odnośnikiem do jego sygnałów. Powodów per powiat serwer nie publikuje —
   sygnały są te same co województwa, liczone z odległości do powiatu. */
let powKartaHtml = "";
/* Otwarta karta powiatu idzie za mapą: po ruchu suwaka historii i po nowym stanie na żywo.
   Bez tego mapa pokazywała już inną minutę niż karta (18.12.2026). */
function odswiezKartePowiatu() {
  const el = document.querySelector("#ac-card:not(.hidden) #ac-card-body [data-pow-karta]");
  if (el) openPowCard(el.dataset.powKarta, true);
}
function openPowCard(terc, odswiez) {
  const f = powCecha(terc);
  if (!f) return;
  const woj = f.properties.w;
  const zrodlo = histMode ? powHistoria : (state?.fusion?.powiaty || {});
  const pktPonizej = histMode ? (powHistoriaPkt?.[terc] ?? null) : state?.fusion?.powiaty_pkt?.[terc];
  const p = zrodlo?.[terc] || (pktPonizej != null ? { level: "none", score: pktPonizej } : null);
  const lvl = p?.level || "none";
  const pkt = Number(p?.score) || 0;
  const kolor = lvl === "high" ? "#ff8aa3" : lvl === "elevated" ? "#ffcf70" : "#cfe0ff";
  const etykieta = lvl === "none"
    ? (pkt > 0 ? UI.t(`poniżej progu powiatu (${pktTxt(powProgZolty(terc))})`, `below the county threshold (${pktTxt(powProgZolty(terc))})`,
        `нижче порога повіту (${pktTxt(powProgZolty(terc))})`) : UI.t("brak alarmu", "no alert", "немає тривоги"))
    : LEVEL_LABEL[lvl];
  const moje = IS_APP && granicePowiatow && Powiaty
    ? savedPlaces.filter(m => m.alerts && Powiaty.powiatMiejsca(granicePowiatow, m)?.powiaty?.includes(terc)).map(m => m.name)
    : [];
  // 22.11.2026 (user): w historii karta podawała samą nazwę województwa — punkty i poziom
  // bierzemy z wybranej chwili (histWoj), na żywo z bieżącego stanu
  const vst = histMode ? (histWoj?.[woj] || null) : state?.fusion?.voivodeships?.[woj];
  const wojLinia = vst
    ? `${UI.t("Województwo", "Province", "Воєводство")} ${esc(UI.voiv(woj))}: ${
        vst.level === "none" ? UI.t("brak alarmu", "no alert", "немає тривоги") : LEVEL_LABEL[vst.level]}, ${pktTxt(vst.score)} ${UI.t("pkt", "pts", "бал.")}`
    : `${UI.t("Województwo", "Province", "Воєводство")} ${esc(UI.voiv(woj))}`;
  const brakZapisu = histMode && powHistoria === null
    ? `<br><span style="color:#ffcf70">${UI.t(
        "Z tej chwili nie ma zapisu powiatów — historia zapisuje je od 21 listopada 2026.",
        "There is no county record for this moment — history stores counties from 21 November 2026.",
        "Для цього моменту немає запису повітів — історія зберігає їх від 21 листопада 2026 року.")}</span>`
    : "";
  const html = `
    <div class="zone-head" data-pow-karta="${esc(terc)}"><b style="color:${kolor}">${esc(nazwaPowiatuMapy(terc))}</b>
      <span style="color:#8fa3c4"><span class="kropka">· </span>${UI.t("woj.", "province", "воєв.")} ${esc(UI.voiv(woj))}</span></div>
    <b style="color:${kolor}">${etykieta}</b>${pkt > 0 ? ` · ${pktTxt(pkt)} ${UI.t("pkt", "pts", "бал.")}` : ""}${brakZapisu}<br>
    ${moje.length ? `${UI.t("Twoje miejsca w tym powiecie", "Your places in this county", "Ваші місця в цьому повіті")}: ${moje.map(esc).join(", ")}<br>` : ""}
    ${wojLinia}<br>
    <button type="button" class="chip" id="pow-karta-woj">${UI.t("Sygnały województwa", "Province signals", "Сигнали воєводства")}</button><br>
    <span style="color:#9aa6be">${UI.t(
      "Poziom powiatu serwer liczy z tych samych sygnałów co województwa, mierząc odległość obiektów do tego powiatu. Z tego poziomu aplikacja wysyła alarmy dla powiatów zapisanych miejsc.",
      "The server calculates the county level from the same signals as the provinces, measuring how far objects are from this county. The app sends county alerts for saved places from this level.",
      "Рівень повіту сервер рахує з тих самих сигналів, що й воєводства, вимірюючи відстань об'єктів до цього повіту. З цього рівня застосунок надсилає тривоги для повітів збережених місць.")}</span>`;
  if (odswiez && html === powKartaHtml) return;          // bez zmian: nie ruszamy przewinięcia ani fokusu
  const body = document.getElementById("ac-card-body"), gdzie = odswiez ? body.scrollTop : 0;
  powKartaHtml = html;
  showCard(html);
  body.scrollTop = gdzie;
  document.getElementById("pow-karta-woj")?.addEventListener("click", () => openCard(woj));
}

/* Audyt G10: NEPTUN przypisywał punktom katalogowym (centrum Kijowa, Łucka)
   promień 4 km, a pozycja „przybliżona” to w praktyce rejon miejscowości. Dla
   takich pozycji pokazujemy co najmniej 12 km — nie udajemy precyzji, której
   nie ma. Tylko wyświetlanie; punktacja używa pól źródła bez zmian. */
const APPROX_MIN_UNCERTAINTY_KM = 12;
/* Audyt G8: rakiety, KAB i balistyka mają w danych NEPTUN pozycję przybliżoną
   w 94–100% i nigdy kursu — to meldunek o rejonie, nie namiar. Pokazujemy szerszy
   rejon (25 km), żeby punkt na mapie nie udawał miejsca, w którym leci pocisk. */
const FAST_TYPES_AREA_KM = 25, FAST_TYPES = new Set(["missile", "cruise", "ballistic", "kab"]);
/* Meldunek „kursem na X" z pozycją przybliżoną: źródło stawia punkt ok. 40 km
   przed celem, na linii kursu (patrz naKursieDoCelu). Prawdziwe położenie to
   gdziekolwiek na tym korytarzu, więc 12 km zaniżało niepewność — decyzja
   usera 10.10.2026: 40 km, tyle, o ile źródło cofa punkt. */
const DESTINATION_AREA_KM = 40;
/* Dwie składowe rozbite osobno, bo karta obiektu ma je pokazać: sama suma
   zmienia się w czasie i bez rozbicia wyglądałaby na chwiejną daną ze źródła. */
function uncertaintyParts(t, nowMs) {
  const raw = Number(t?.uncertaintyKm);
  const km = Number.isFinite(raw) && raw > 0 ? raw : null;
  const rejon = Math.max(FAST_TYPES.has(t?.type) ? FAST_TYPES_AREA_KM : APPROX_MIN_UNCERTAINTY_KM,
    naKursieDoCelu(t) ? DESTINATION_AREA_KM : 0);
  const base = isApproxPosition(t) ? Math.max(km ?? 0, rejon) : km;
  if (base == null) return null;
  return { zgloszenie: Math.round(base), lot: Math.round(ageSlackKm(t, nowMs)) };
}
function shownUncertaintyKm(t, nowMs) {
  const p = uncertaintyParts(t, nowMs);
  return p == null ? null : p.zgloszenie + p.lot;
}
/* okrąg geograficzny (przybliżony) do wizualizacji uncertaintyKm */
function circleCoords(lat, lon, km) {
  const out = [];
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * 2 * Math.PI;
    out.push([lon + (km / (111.32 * Math.cos(lat * Math.PI / 180))) * Math.sin(a),
              lat + (km / 110.57) * Math.cos(a)]);
  }
  return [out];
}

/* Własny ślad obserwacyjny: `trail` z Neptuna zawiera zwykle 0–2 punkty, i to
   zduplikowane (sprawdzone na żywych danych), więc historia lotu z samego API
   praktycznie nie istnieje. Zapisujemy więc każdą zaobserwowaną zmianę pozycji
   i z tego rysujemy trajektorię. */
const localTrails = new Map();   // id -> [{lat, lon, t}]
const TRAIL_MIN_KM = 0.7, TRAIL_MAX_PTS = 60;

/* Audyt G9: identyfikator NEPTUN żyje zwykle ~6 min, a ten sam fizyczny obiekt
   wraca pod nowym id. Trasa urywała się przy każdej zmianie. Nowy obiekt tego
   samego typu, który pojawia się do 10 min po zniknięciu poprzednika w zasięgu
   „prędkość typowa × czas + niepewność + 10 km”, przejmuje jego trasę. Tylko
   rysowanie — punkty i sygnały dalej liczą się po identyfikatorach źródła. */
const endedTrails = new Map();   // id -> {type, pts, endedAt}
const endedType = new Map();     // id -> ostatni znany typ (znikający obiekt nie ma go już w paczce)
const TRAIL_JOIN_MS = 10 * 60000;
function inheritTrail(t, now) {
  let best = null;
  for (const [id, e] of endedTrails) {
    if (now - e.endedAt > TRAIL_JOIN_MS) { endedTrails.delete(id); continue; }
    if (e.type !== t.type || !e.pts.length) continue;
    const last = e.pts[e.pts.length - 1];
    const km = Math.hypot((t.lat - last.lat) * 110.57,
      (t.lon - last.lon) * 111.32 * Math.cos(t.lat * Math.PI / 180));
    const reach = (typeSpeedKmh(t) || 180) * (now - e.endedAt) / 3600000
      + (Number(t.uncertaintyKm) || 0) + 10;
    if (km <= reach && (!best || km < best.km)) best = { id, km, pts: e.pts };
  }
  if (!best) return null;
  endedTrails.delete(best.id);
  return best.pts.slice(-TRAIL_MAX_PTS);
}

function recordTrails(threats) {
  const alive = new Set();
  const now = Date.now();
  for (const t of threats) {
    if (t.lat == null || !t.id) continue;
    if (isApproxPosition(t)) {
      localTrails.delete(t.id);
      continue;
    }
    alive.add(t.id);
    if (!localTrails.has(t.id)) {
      const inherited = inheritTrail(t, now);
      if (inherited) localTrails.set(t.id, inherited);
    }
    const arr = localTrails.get(t.id) || [];
    const last = arr[arr.length - 1];
    const far = !last || Math.hypot((t.lat - last.lat) * 110.57,
      (t.lon - last.lon) * 111.32 * Math.cos(t.lat * Math.PI / 180)) > TRAIL_MIN_KM;
    if (far) {
      arr.push({ lat: t.lat, lon: t.lon, t: Date.now() });
      if (arr.length > TRAIL_MAX_PTS) arr.shift();
      localTrails.set(t.id, arr);
    }
  }
  const types = new Map(threats.map(t => [t.id, t.type]));
  for (const [id, pts] of localTrails) if (!alive.has(id)) {
    if (pts.length) endedTrails.set(id, { type: types.get(id) ?? endedType.get(id), pts, endedAt: now });
    localTrails.delete(id);
  }
  for (const t of threats) if (t.id) endedType.set(t.id, t.type);
  if (endedType.size > 2000) endedType.clear();
}

/* Ślad przelotu: Neptun powtarza w `trail` tę samą pozycję przy każdej
   aktualizacji, więc surowa lista daje zdegenerowaną linię (punkt).
   Zostawiamy tylko realnie różne pozycje. */
function cleanTrail(t) {
  if (isApproxPosition(t)) return [];
  const out = [];
  for (const p of t.trail || []) {
    if (p.lat == null || p.lon == null) continue;
    const last = out[out.length - 1];
    if (last && Math.abs(last.lat - p.lat) < 1e-4 && Math.abs(last.lon - p.lon) < 1e-4) continue;
    out.push(p);
  }
  return out;
}

/* Prędkość liczona z ostatniego realnego odcinka śladu — pole `velocity`
   w danych Neptuna praktycznie nie występuje (sprawdzone na żywym API),
   więc bez tego dead-reckoning nigdy by nie ruszył znacznika. */
const TYPE_SPEED_KMH = { uav: 180, shahed: 180, fpv: 100, missile: 800, cruise: 800,
  ballistic: 3000, kab: 900, mig31k: 900, recon: 180 };
/* JEDYNE wejście do tablicy prędkości. Pięć miejsc czytało `TYPE_SPEED_KMH[t.type]`
   wprost, bez sprowadzania do małych liter, podczas gdy backend i engine.js robią
   `.lower()` wszędzie. Dziś NEPTUN podaje `uav` / `fpv` / `kab` małymi literami,
   więc to działało — ale przy zmianie zapisu w źródle prędkość wyszłaby
   `undefined`, a czas dolotu zniknąłby z kart BEZ ŻADNEGO BŁĘDU, po cichu.
   Nie czytać tej tablicy wprost; pilnuje tego scripts/test_predkosci.cjs. */
const typeSpeedKmh = (t) => TYPE_SPEED_KMH[String(t?.type || "").toLowerCase()] ?? null;
function measuredTrackSpeed(t) {
  if (isApproxPosition(t)) return null;
  if (Number.isFinite(+t.velocity?.speedKmh) && +t.velocity.speedKmh > 0) return +t.velocity.speedKmh;
  const tr = cleanTrail(t);
  if (tr.length >= 2) {
    const a = tr[tr.length - 2], b = tr[tr.length - 1];
    const dt = (new Date(b.t).getTime() - new Date(a.t).getTime()) / 3600000;
    if (dt > 0.0008) {                       // ≥3 s różnicy — inaczej szum
      const dKm = Math.hypot((b.lat - a.lat) * 110.57,
        (b.lon - a.lon) * 111.32 * Math.cos(b.lat * Math.PI / 180));
      const v = dKm / dt;
      if (v > 20 && v < 4000) return v;      // odrzuć artefakty
    }
  }
  return null;
}
function trackSpeed(t) {
  return measuredTrackSpeed(t) ?? typeSpeedKmh(t); // zapas mapy: prędkość typowa dla klasy
}

/* Dead-reckoning USUNIĘTY 28.09.2026. Znacznik jechał zmierzonym kursem nawet
   18 km przed ostatni meldunek i pod Dorohuskiem wjeżdżał nad Polskę, choć sam
   meldunek został 0,2 km za granicą: karta pokazywała „odległość od granicy PL:
   0,2”, a ikona z okręgiem ±4 km stała 3 km w głębi kraju (nagranie czytelnika,
   zdarzenie z 28.09.2026). NEPTUN to zgłoszenia ludzi, nie radar — pozycji,
   której nikt nie zgłosił, nie wolno dorysowywać, a już na pewno nie po polskiej
   stronie granicy. Płynność ruchu daje glide między PRAWDZIWYMI meldunkami. */
/* Ile minut od ostatniego meldunku o obiekcie (NEPTUN potwierdza zgłoszeniami). */
function threatAgeMin(t, nowMs) {
  const seen = Date.parse(t.confirmedAt || t.updatedAt || "");
  if (seen) return Math.max(0, Math.round((nowMs - seen) / 60000));
  /* Migawka historii nie niesie czasów meldunku, tylko `age_min` z chwili zapisu.
     Bez tego w historii wiek był zawsze 0 i okrąg stał w miejscu od meldunku do
     zniknięcia obiektu (zgłoszone 18.10.2026: dron spod Rostania o 01:32 miał
     meldunek sprzed 5 min, a karta pokazywała ±4 km zamiast ±19 km). */
  return snapAgeMin(t);
}
/* Ile obiekt mógł przelecieć od ostatniego meldunku. Rysujemy ostatnią znaną
   pozycję, więc okrąg niepewności musi rosnąć razem z wiekiem tej wiedzy —
   inaczej obiecuje precyzję, której już nie ma. Zgłoszenie z 30.09.2026: dron
   zgłoszony 4 minuty wcześniej miał okrąg ±12 km, choć przy 180 km/h mógł być
   12 km dalej, po drugiej stronie granicy. Ten sam rachunek (niepewność plus
   droga od potwierdzenia) robi od dawna etaInfo — tutaj tylko go widać.

   Powyżej 15 minut nie doliczamy więcej. Tyle samo przyjmuje reszta kodu za
   granicę, po której z meldunku nie da się już nic wnioskować (wygaszanie
   punktów, ostrzeżenie na karcie), a rosnący bez końca okrąg zalałby mapę.

   Szybkie typy zostają przy swoim stałym rejonie z audytu G8: dla rakiet, KAB
   i balistyki NEPTUN podaje rejon, nie namiar, i nigdy kursu — doliczanie im
   drogi udawałoby wiedzę o locie, której nie mamy. */
const AGE_SLACK_MAX_MIN = 15;
function ageSlackKm(t, nowMs) {
  if (FAST_TYPES.has(t?.type)) return 0;
  const kmh = Math.max(measuredTrackSpeed(t) || 0, typeSpeedKmh(t) || 0);
  if (!kmh) return 0;
  const min = Math.min(threatAgeMin(t, nowMs ?? nowRefMs()), AGE_SLACK_MAX_MIN);
  return kmh * (min / 60);
}
function ageAgoText(min) {
  const m = Number(min);
  if (!Number.isFinite(m) || m < 1) return UI.t("przed chwilą", "just now", "щойно");
  return ageLabel(m) + (UI.t(" temu", " ago", " тому"));
}
function ageLabel(min) {
  // jednostki też są językowe: ukraiński pisze „хв" i „год"
  const jm = UI.t("min", "min", "хв"), jg = UI.t("h", "h", "год");
  if (min < 60) return `${min} ${jm}`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} ${jg} ${m} ${jm}` : `${h} ${jg}`;
}

/* Identyfikatory obiektów NEPTUN, które teraz wnoszą punkty (lustro panelu
   sygnałów: counted_points > 0). Zbiór liczony raz na stan, nie na klatkę. */
let countedTracks = new Set();
function refreshCountedTracks() {
  const ids = new Set();
  for (const st of Object.values(state?.fusion?.voivodeships || {}))
    for (const s of st.signals || [])
      if (s.source === "neptun" && (s.counted_points || 0) > 0 && s.details?.track_id != null)
        ids.add(String(s.details.track_id));
  countedTracks = ids;
}

/* Punkty w karcie obiektu (19.10.2026, pomysł usera po wieczorze, w którym 9 ikon
   wokół Lwowa było w większości meldunkami „w kierunku X”). Karta mówi, ile obiekt
   TERAZ daje każdemu województwu (counted_points z fuzji — po wygaszeniu wiekiem
   i limicie klasy źródła), a przy zerze: dlaczego. Zero ma dwa źródła, które
   trzeba rozróżnić, bo inaczej czytelnik uzna obiekt za zignorowany:
   - limit NEPTUN-a w województwie jest już pełny (SOURCE_CAPS.neptun = 8),
   - ten sam punkt rejonowy (physical_key) liczy się z innego meldunku.
   Indeks budujemy raz na stan (na żywo) albo raz na tablicę sygnałów (historia). */
const NEPTUN_LIMIT_PKT = 8;             // lustro config.SOURCE_CAPS["neptun"] i engine.js
const POZYCJA_WAGA = { source_approx: 0.6, locality_center: 0.5 };   // lustro NEPTUN_POSITION_MULT
const _indeksyPunktow = new WeakMap();
function fusionSignals(st) {
  const v = st?.fusion?.voivodeships;
  if (!v) return [];
  let lista = _indeksyPunktow.get(v);
  if (!lista) {
    lista = Object.values(v).flatMap(x => x.signals || []);
    _indeksyPunktow.set(v, lista);
  }
  return lista;
}
function indeksPunktow(sygnaly) {
  if (!Array.isArray(sygnaly)) return null;
  let ix = _indeksyPunktow.get(sygnaly);
  if (ix) return ix;
  ix = { tor: new Map(), neptun: new Map(), fiz: new Map() };
  for (const s of sygnaly) {
    if (s?.source !== "neptun" || !s.voivodeship || s.details?.wave) continue;
    const pkt = Number(s.counted_points) || 0;
    ix.neptun.set(s.voivodeship, (ix.neptun.get(s.voivodeship) || 0) + pkt);
    const tid = s.details?.track_id;
    if (tid == null) continue;
    const k = String(tid);
    if (!ix.tor.has(k)) ix.tor.set(k, []);
    ix.tor.get(k).push(s);
    const fiz = s.details?.physical_key;
    if (fiz && pkt > 0) ix.fiz.set(s.voivodeship + "|" + fiz, k);
  }
  _indeksyPunktow.set(sygnaly, ix);
  return ix;
}
/* [{v, p}] dla województw, którym obiekt daje punkty, i [{v, why}] dla tych,
   którym dawałby, ale nie dolicza (why: "limit" | "ten_sam"). Pomijamy wpisy,
   które i tak wygasły wiekiem (waga × punkty < 0,05). */
function punktyObiektu(tid, sygnaly) {
  const ix = indeksPunktow(sygnaly);
  const wpisy = ix?.tor.get(String(tid ?? "")) || [];
  const per = new Map();
  for (const s of wpisy) {
    const e = per.get(s.voivodeship) || { v: s.voivodeship, p: 0, mozliwe: 0, fiz: null };
    e.p += Number(s.counted_points) || 0;
    e.mozliwe = Math.max(e.mozliwe, (Number(s.points) || 0) * (Number(s.weight ?? 1) || 0));
    e.fiz = e.fiz || s.details?.physical_key || null;
    per.set(s.voivodeship, e);
  }
  const daje = [], zero = [];
  for (const e of per.values()) {
    if (e.p >= 0.05) { daje.push({ v: e.v, p: Math.round(e.p * 10) / 10 }); continue; }
    if (e.mozliwe < 0.05) continue;
    const inny = e.fiz && ix.fiz.get(e.v + "|" + e.fiz);
    const why = inny && inny !== String(tid) ? "ten_sam"
      : (ix.neptun.get(e.v) || 0) >= NEPTUN_LIMIT_PKT - 0.05 ? "limit" : null;
    if (why) zero.push({ v: e.v, why });
  }
  daje.sort((a, b) => b.p - a.p);
  return { daje, zero };
}
/* Dodatki dla nowego wyglądu: napęd odrzutowy (osobna ikona) i czas dolotu do małej karty. */
function nmProps(t) {
  if (!nowaMapa) return {};
  const e = etaInfo(t);
  return { nm_jet: isJetDrone(t), nm_pl: !!t.pl_assessment?.inside_pl, nm_eta: e && e.border != null ? etaRangeTxt(e.borderLo, e.border) : null };
}
/* Właściwości znacznika: pozycja niepewna (ikona -apx, plakietka w karcie)
   i punkty obiektu jako tekst JSON — właściwości warstwy GL nie przenoszą tablic. */
function pozycjaIPunkty(t, sygnaly) {
  const info = positionInfo(t);
  const apx = info.quality === "approx";
  return {
    apx, apx_why: apx ? info.reason || "source_approx" : "",
    pkt: JSON.stringify(punktyObiektu(t.id, sygnaly)),
  };
}
/* Nowy wygląd: pod znakiem „!” co 4 s zapala się i gaśnie miękka poświata (user 18.12.2026: „etykieta
   wykrzyknika mogłaby pulsować”). Jedno uderzenie, a nie ciągły ruch, bo każda klatka przerysowuje
   całą mapę. Stoi w historii, w tle, podczas przesuwania mapy, w lekkim trybie i przy „ogranicz ruch”. */
const PULS_CO_MS = 4000, PULS_TRWA_MS = 1200;
function pulsWykrzyknika(ts) {
  if (!mapReady || !map.getLayer("nm-puls")) return;
  const faza = ts % PULS_CO_MS;
  if (faza > PULS_TRWA_MS || document.hidden || histMode || !countedTracks.size || SPOKOJNY_RUCH || LEKKI || map.isMoving()) {
    if (!pulseOff) map.setPaintProperty("nm-puls", "icon-opacity", 0);   // raz, nie co klatkę
    pulseOff = true;
    return;
  }
  if (ts - lastPulse < 50) return;
  lastPulse = ts;
  pulseOff = false;
  map.setPaintProperty("nm-puls", "icon-opacity", 0.85 * Math.sin(Math.PI * faza / PULS_TRWA_MS));   // rozjaśnia się i gaśnie
}
const SPOKOJNY_RUCH = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const PULSE_MS = 1600;
let lastPulse = 0, pulseOff = false, lekkiPierscien = false;
function pulseLoop(ts) {
  requestAnimationFrame(pulseLoop);
  if (nowaMapa) { pulsWykrzyknika(ts); return; }
  // ~20 kl./s wystarcza; w tle, w historii i bez liczonych obiektów nic nie robimy
  if (!mapReady || ts - lastPulse < 50) return;
  lastPulse = ts;
  if (document.hidden || histMode || !countedTracks.size) {
    // wygaszamy raz, a nie co 50 ms — każde ustawienie to przerysowanie mapy
    if (!pulseOff && map.getLayer("threats-pulse")) map.setPaintProperty("threats-pulse", "circle-stroke-opacity", 0);
    pulseOff = true;
    lekkiPierscien = false;
    return;
  }
  // lekki tryb: stały pierścień ustawiony raz — puls przerysowuje całą mapę 20×/s
  if (LEKKI) {
    if (!lekkiPierscien && map.getLayer("threats-pulse")) {
      map.setPaintProperty("threats-pulse", "circle-radius", ["interpolate", ["linear"], ["zoom"], 4, 17, 8, 30]);
      map.setPaintProperty("threats-pulse", "circle-stroke-opacity", 0.6);
      lekkiPierscien = true;
    }
    pulseOff = false;
    return;
  }
  // Zgłoszenie 15.10.2026: przy wielu obiektach przesuwanie mapy w przeglądarce
  // przycinało. Puls przerysowuje mapę 20×/s, więc w trakcie przesuwania i przybliżania
  // stoi — wraca, gdy mapa się zatrzyma.
  if (map.isMoving()) return;
  pulseOff = false;
  const k = (ts % PULSE_MS) / PULSE_MS;
  // promień liczony tutaj z poziomu przybliżenia (liniowo 4→8, poza zakresem stały)
  // zamiast nowego wyrażenia „interpolate” 20×/s, które MapLibre musi za każdym
  // razem przetworzyć od nowa — wygląd ten sam
  const z = Math.min(1, Math.max(0, (map.getZoom() - 4) / 4));
  map.setPaintProperty("threats-pulse", "circle-radius", (11 + 12 * k) + ((20 + 20 * k) - (11 + 12 * k)) * z);
  map.setPaintProperty("threats-pulse", "circle-stroke-opacity", 0.9 * (1 - k));
}
requestAnimationFrame(pulseLoop);

/* Płynne przejście między meldunkami (1.7.53). Od 1.7.48 nie przesuwamy obiektu
   „na zapas” typową prędkością i domniemanym kursem (ikona odlatywała tam, gdzie drona
   nie było), więc bez tego stał do następnego meldunku i przeskakiwał — zgłoszenie
   użytkownika 16.09.2026 „drony stoją”. Teraz po nowej pozycji z NEPTUN-a ikona
   przejeżdża do niej przez GLIDE_MS po odcinku między dwoma prawdziwymi meldunkami:
   ruch jest widoczny, ale nigdy nie wyprzedza źródła. */
const GLIDE_MS = 45000, GLIDE_MAX_KM = 80;
const glides = new Map();   // id → { lat, lon (ostatni meldunek), dLat, dLon, start, shownLat, shownLon }
function glidePosition(t, target, now) {
  if (LEKKI) return { ...target, gliding: false };   // lekki tryb: bez przejazdu (przerysowanie co 200 ms)
  const id = String(t.id ?? "");
  const g = glides.get(id);
  if (!g) {
    glides.set(id, { lat: t.lat, lon: t.lon, dLat: 0, dLon: 0, start: 0, shownLat: target.lat, shownLon: target.lon, seen: now });
    return { ...target, gliding: false };
  }
  if (g.lat !== t.lat || g.lon !== t.lon) {           // nowy meldunek
    // po powrocie z tła lub z historii ikona od razu stoi w miejscu meldunku,
    // zamiast dojeżdżać ze starej pozycji
    const fresh = now - g.seen < 5000;
    const jump = kmBetween({ lat: g.shownLat, lon: g.shownLon }, target);
    const glide = fresh && jump <= GLIDE_MAX_KM;
    Object.assign(g, { lat: t.lat, lon: t.lon, start: glide ? now : 0,
      dLat: glide ? g.shownLat - target.lat : 0,
      dLon: glide ? g.shownLon - target.lon : 0 });
  }
  g.seen = now;
  const k = g.start ? Math.min(1, (now - g.start) / GLIDE_MS) : 1;
  const left = 1 - (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);   // ease-in-out
  const pos = { lat: target.lat + g.dLat * left, lon: target.lon + g.dLon * left, gliding: left > 0.001 };
  g.shownLat = pos.lat; g.shownLon = pos.lon;
  return pos;
}

/* Właściwości znacznika i karty obiektu — te same dla żywego obiektu i śladu „ostatni meldunek”. */
function cechyObiektu(t, now) {
  const meta = TYPE_META[t.type] || { color: "#8a93a6" };
  // Zgłoszenie 14.09.2026: dziób ikony (kurs NEPTUN-a „kursem na X”) pokazywał
  // w inną stronę niż trasa i linia kierunku liczone z ruchu. Kurs zmierzony
  // z ruchu ma pierwszeństwo — ikona, przesuwanie i karta mówią to samo.
  const mh = measuredHeading(t);
  const shownHdg = mh ?? t.heading;
  const ageMin = threatAgeMin(t, now);
  // kurs z ruchu „na Polskę”, którego ślad nie potwierdza (20.11.2026) — tylko opis karty
  const zb = mh != null && t.pl_assessment?.toward_pl === true ? zblizanieDoGranicy(t) : null;
  const zbProps = zb?.nieZbliza ? { zb_min: zb.min, zb_km: Math.round(zb.netKm * 10) / 10,
    zb_unc: zb.uncKm, zb_a: Math.round(zb.distA * 10) / 10, zb_b: zb.distB } : {};
  return { tid: String(t.id ?? ""), ...nmProps(t),
    type: TYPE_META[t.type] ? t.type : "unknown", heading: shownHdg ?? 0,
    hdg_unknown: mh == null && (t.heading == null || t.pl_assessment?.heading_known === false
      || kursDomniemany(t)),
    kurs_domn: mh == null && kursDomniemany(t) ? Math.round(t.heading) : null,
    zgl: t.sourceCount ?? null, miejsce: t.locality ? placeName(t.locality) : "",
    heading_measured: mh != null,
    heading_source: t.heading ?? null,
    color: meta.color,
    confidence: t.confidenceLevel || "?", uncertainty: shownUncertaintyKm(t, now) ?? "?",
    unc_lot: uncertaintyParts(t, now)?.lot ?? 0,
    opis: threatDesc(t), dist_km: t.pl_assessment?.dist_km,
    distance_text: threatDistanceText(t, t.pl_assessment?.dist_km),
    // werdykt kursu jedzie razem ze znacznikiem, żeby karta obiektu mówiła
    // to samo co lista sygnałów (zgłoszone 12.09.2026)
    toward_pl: t.pl_assessment?.toward_pl === true,
    heading_known: t.pl_assessment?.heading_known !== false,
    counted: countedTracks.has(String(t.id ?? "")),
    ...pozycjaIPunkty(t, fusionSignals(state)),
    age_min: ageMin, age_label: ageLabel(ageMin),
    course_off: courseOffsetDeg(t),
    na_cel: naKursieDoCelu(t), cel: naKursieDoCelu(t) && t.locality ? placeName(t.locality) : "",
    ...zbProps,
    ...skrotMiejscaProps(t),
    eta: etaHtml(t) };
}
let lastAnim = 0;
// Ostatnio narysowany stan warstw obiektów (zgłoszenie 15.10.2026 — przycinanie
// przy wielu obiektach). Cztery setData co 200 ms przebudowują i indeksują całe
// kolekcje GeoJSON, a potem mapa przelicza etykiety. Przebudowujemy tylko wtedy,
// gdy coś się zmieniło: nowy stan, trwające przejście ikony, upływ 15 s (wiek
// meldunku i okrąg niepewności rosną z czasem), inny tryb śladów albo nowe źródło.
let _animState = null, _animBucket = -1, _animMode = "", _animSrc = null;
function animate(ts) {
  requestAnimationFrame(animate);
  if (histMode) { _animState = null; return; }   // po wyjściu z historii rysujemy od nowa
  if (!mapReady || !state || ts - lastAnim < 200) return;
  // w trakcie przesuwania i przybliżania nie przebudowujemy warstw — to wtedy
  // najdroższe; ikony dojadą, gdy mapa się zatrzyma
  if (map.isMoving()) return;
  lastAnim = ts;
  const now = Date.now();
  const bucket = Math.floor(now / 15000), mode = trailMode("neptun"), src = map.getSource("threats");
  let glideActive = false;
  for (const g of glides.values()) if (g.start && now - g.start < GLIDE_MS) { glideActive = true; break; }
  if (!glideActive && _animState === state && _animBucket === bucket && _animMode === mode && _animSrc === src) return;
  _animState = state; _animBucket = bucket; _animMode = mode; _animSrc = src;
  const threats = state.neptun?.threats || [];
  const pts = [], trails = [], unc = [], course = [];
  const nMode = trailMode("neptun");
  const present = new Set();
  for (const t of threats) {
    if (t.lat == null || isNationalThreat(t)) continue;   // alarm ogólnokrajowy → komunikat
    const meta = TYPE_META[t.type] || { color: "#8a93a6" };
    present.add(String(t.id ?? ""));
    const p = glidePosition(t, { lat: t.lat, lon: t.lon }, now);
    pts.push({ type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: cechyObiektu(t, now) });
    const uncKm = shownUncertaintyKm(t, now);
    if (uncKm)
      unc.push({ type: "Feature", properties: { color: meta.color, tid: String(t.id ?? ""),
                   apx: isApproxPosition(t), dist_km: t.pl_assessment?.dist_km ?? null },
        geometry: { type: "Polygon", coordinates: circleCoords(p.lat, p.lon, uncKm) } });
    // ślad = to, co dało API + to, co sami zaobserwowaliśmy + pozycja bieżąca.
    // Dla przybliżonego rejonu nie łączymy kolejnych raportów w pozorną trasę.
    if (isApproxPosition(t) || nMode === "off") continue;
    if (nMode === "course") {
      const hdg = measuredHeading(t);
      const kmh = measuredTrackSpeed(t) || typeSpeedKmh(t);
      if (hdg != null && kmh) course.push(...courseFeatures(p.lat, p.lon, hdg, kmh, 30, meta.color));
    }
    const coords = trackPoints(t).map(q => [q.lon, q.lat]);
    // w trakcie przejścia linia kończy się na ikonie, a nie na nowym meldunku przed nią
    if (p.gliding && coords.length
        && kmBetween({ lat: coords[coords.length - 1][1], lon: coords[coords.length - 1][0] },
                     { lat: t.lat, lon: t.lon }) < 0.3) coords.pop();
    const lastC = coords[coords.length - 1];
    if (!lastC || kmBetween({ lat: lastC[1], lon: lastC[0] }, p) >= 0.3) coords.push([p.lon, p.lat]);
    if (coords.length >= 2)
      trails.push({ type: "Feature", properties: { color: meta.color },
        geometry: { type: "LineString", coordinates: coords } });
  }
  for (const id of glides.keys()) if (!present.has(id)) glides.delete(id);
  ustawDane("threats", { type: "FeatureCollection", features: pts });
  ustawDane("trails", { type: "FeatureCollection", features: trails });
  ustawDane("course", { type: "FeatureCollection", features: course });
  ustawDane("uncertainty", { type: "FeatureCollection", features: unc });
  rysujSlady(now);
}
/* Ślad „ostatni meldunek” (user 19.12.2026): obiekt, którego źródło przestało podawać blisko Polski,
   zostaje przez SLAD_MIN minut jako blada ikona ze znakiem przekreślonego oka i godziną. Czerwony nad
   pustą mapą wyglądał na błąd. Tylko rysunek: bez punktów, licznika, grup i alarmów. */
const SLAD_MIN = 10;
function sladyTeraz(now = Date.now()) {
  return (state?.neptun?.slady || []).filter(t => Number.isFinite(t.lat) && Number.isFinite(t.lon)
    && now - Date.parse(t.znikl) < SLAD_MIN * 60000);
}
/* Cechy jak u żywego obiektu, ale bez tego, co byłoby teraz nieprawdą: dolotu i „liczy się do punktów”. */
function cechySladu(t, now = Date.now()) {
  return { ...cechyObiektu(t, now), znikl: t.znikl, counted: false, nm_eta: null, eta: "", sm_eta: null };
}
function rysujSlady(now) {
  ustawDane("slady", { type: "FeatureCollection", features: sladyTeraz(now).map(t => {
    const p = cechySladu(t, now), znany = !p.hdg_unknown && p.heading != null;
    return { type: "Feature", geometry: { type: "Point", coordinates: [t.lon, t.lat] },
      properties: { sid: String(t.id), kat: znany ? p.heading : 0, godz: godzinaSladu(t.znikl),
        ikona: nowaMapa ? nowaMapa.obrazSladu(map, p) : `dart-${p.type}-unk`, ...(nowaMapa ? { oko: nowaMapa.obrazOka(map), sk: nowaMapa.skalaIkon() } : {}) } };
  }) });
}
function godzinaSladu(iso) {
  return new Date(iso).toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" });
}
function openSladCard(sid) {
  const t = sladyTeraz().find(x => String(x.id) === sid);
  if (t) openThreatPopup(null, cechySladu(t));
}
/* Pierwsze zdanie karty śladu: zamiast „leci w stronę…” mówi, kiedy źródło zamilkło. */
function zniklHTML(p, typ) {
  const g = godzinaSladu(p.znikl), temu = ageAgoText(Math.floor((Date.now() - Date.parse(p.znikl)) / 60000));
  const nad = p.distance_text === UI.t("nad Polską", "over Poland", "над Польщею");
  const gdzie = nad ? UI.t("nad Polską", "over Poland", "над Польщею") : p.distance_text
    ? UI.t(`${p.distance_text} od granicy Polski`, `${p.distance_text} from the Polish border`, `${p.distance_text} від кордону Польщі`) : "";
  return `<div class="karta-skrot karta-znikl"><b>${UI.t("Ostatni meldunek", "Last report", "Останнє повідомлення")}:</b> ${
    UI.t(`${typ} — ${gdzie}. Źródło przestało podawać ten obiekt o <b>${g}</b> (${temu}). <b>Nie wiadomo, gdzie jest teraz.</b> Opis niżej pochodzi z ostatniego meldunku.`,
      `${typ} — ${gdzie}. The source stopped reporting this object at <b>${g}</b> (${temu}). <b>Its current position is unknown.</b> The details below come from the last report.`,
      `${typ} — ${gdzie}. Джерело перестало повідомляти про цей об'єкт о <b>${g}</b> (${temu}). <b>Де він зараз, невідомо.</b> Опис нижче — з останнього повідомлення.`)}</div>`;
}

function updateAdsb() {
  if (histMode) return;   // pozycje maszyn pochodzą wtedy z migawki
  const planes = state?.adsb?.aircraft || [];
  const now = Date.now(), alive = new Set(), nowForeign = new Set();
  const PRZERWA_MS = 3 * 60e3;   // stan przychodzi co 2–15 s
  // Przerwa w odczytach (telefon zablokowany, aplikacja w tle) = stare ślady na śmietnik.
  // 22.12.2026: BRIO66 dostał prostą kreskę od pozycji sprzed 47 minut spod Garwolina
  // do bieżącej nad Bałtykiem, przez Królewiec, którędy wcale nie leciał. Po przerwie
  // ślad bierzemy od nowa z serwera, który trzyma tylko ostatnie 30 minut.
  if (now - (updateAdsb.ostatni || now) > PRZERWA_MS) adsbTrails.clear();
  updateAdsb.ostatni = now;
  adsbByHex.clear();
  for (const p of planes) {
    if (!p.hex) continue;
    p.heli = isHeli(p.cat, p.type, p.desc);
    p.foreign = isForeign(p);
    p.area = (p.lat != null && p.lon != null) ? watchArea(p.lat, p.lon) : null;
    adsbByHex.set(p.hex, p);              // pełny obiekt do dymka (właściwe typy)
    if (p.lat == null || p.lon == null) continue;
    alive.add(p.hex);
    if (p.foreign) {
      nowForeign.add(p.hex);
      const c = hexCountry(p.hex);
      watchLast.set(p.hex, { ...p,
        label: (p.callsign || p.hex) + (p.desc ? " · " + p.desc : ""),
        flag: c ? c.flag : "", area: p.area || "" });
    }
    // własny zapis trasy (jak dla obiektów NEPTUN): dopisujemy realne przesunięcia;
    // po otwarciu aplikacji zaczynamy od krótkiej historii z serwera
    let arr = adsbTrails.get(p.hex) || [];
    const srv = state?.adsb?.trails?.[p.hex];
    if (srv && srv.length > arr.length) {
      arr = srv.map(q => ({ lat: q.lat, lon: q.lon, t: (q.t || 0) * 1000 }));
      // Zapis od razu: ostatni punkt z serwera leży zwykle przy bieżącej pozycji, więc warunek
      // 0,5 km niżej nie zachodził i ślad przepadał przy każdym odczycie — od 13.09 do 19.12.2026
      // trasy samolotów (także „śledź trasę”) nie rysowały się wcale.
      adsbTrails.set(p.hex, arr);
    }
    const last = arr[arr.length - 1];
    if (!last || Math.hypot((p.lat - last.lat) * 110.57,
        (p.lon - last.lon) * 111.32 * Math.cos(p.lat * Math.PI / 180)) > 0.5) {
      arr.push({ lat: p.lat, lon: p.lon, t: now });
      if (arr.length > 80) arr.shift();
      adsbTrails.set(p.hex, arr);
    }
  }
  for (const h of adsbTrails.keys()) if (!alive.has(h)) adsbTrails.delete(h);
  // zdarzenia wejścia/wyjścia obcych maszyn z zasięgu (obserwacja, nie alarm)
  for (const h of nowForeign) if (!watchPrev.has(h))
    logWatchEvent("enter", { hex: h, ...(watchLast.get(h) || {}) });
  for (const h of watchPrev) if (!nowForeign.has(h)) {
    logWatchEvent("exit", { hex: h, ...(watchLast.get(h) || {}) });
    watchLast.delete(h);
  }
  watchPrev = nowForeign;
  updateWatchBadge(nowForeign.size);
  if (document.getElementById("watch")?.open) { fillWatch(); refreshWatchEvents(); }
  // warstwa GL trzyma tylko to, co potrzebne do rysowania — resztę czyta dymek z lookupu
  ustawDane("adsb", { type: "FeatureCollection",
    features: planes.filter(p => p.lat != null).map(p => ({ type: "Feature",
      geometry: { type: "Point", coordinates: [p.lon, p.lat] },
      properties: { ...(nowaMapa ? { hdg_unknown: p.track == null, nm_kod: p.type || "", nm_klasa: nowaMapa.klasaSamolotu(p.type, isHeli(p.cat, p.type, p.desc), acRole(p.type, p.desc)) } : {}),
                    track: p.track ?? 0, hex: p.hex, heli: p.heli, foreign: !!p.foreign,
                    niepewna: !!p.niepewna } })) });
  drawFollowTrail();
  if (followHex && adsbByHex.has(followHex)) {
    const p = adsbByHex.get(followHex);
    map.easeTo({ center: [p.lon, p.lat], duration: 800 });   // kamera podąża
  }
}

/* Karta obserwacji: obce maszyny w zasięgu teraz + dziennik wejść/wyjść. */
function fillWatch() {
  const at = histMode ? historyAdsbTime : Date.now();
  const cur = [...(histMode ? historyAdsbByHex : adsbByHex).values()].filter(p => p.foreign && p.lat != null)
    .sort((a, b) => (a.area || "zz").localeCompare(b.area || "zz"));
  const events = mergedWatchEvents(standalone ? [] : srvAdsbEvents, watchEvents, at);
  document.getElementById("watch-time").textContent = histMode
    ? `${UI.t("PODGLĄD HISTORII", "HISTORY VIEW", "ПЕРЕГЛЯД ІСТОРІЇ")} — ${watchClock(at)}`
    : (UI.t("NA ŻYWO — bieżące obserwacje", "LIVE — current observations", "НАЖИВО — поточні спостереження"));
  document.getElementById("watch-scope").textContent = histMode
    ? (UI.t("Maszyny w migawce i wcześniejsze ostatnie obserwacje", "Aircraft in the snapshot and earlier last observations", "Машини у знімку й раніші останні спостереження"))
    : (UI.t("W zasięgu teraz", "Currently in range", "Зараз у зоні"));
  document.getElementById("watch-sync").textContent = standalone
    ? (UI.t("Tryb awaryjny: wyłącznie dziennik lokalny.", "Fallback: local journal only.", "Аварійний режим: лише локальний журнал."))
    : watchSyncState === "error"
      ? (UI.t("Dziennik serwera niedostępny — pokazano dostępne wpisy z pamięci i lokalne.", "Server journal unavailable — showing available cached/local entries.", "Журнал сервера недоступний — показано доступні записи з пам'яті та локальні."))
      : watchSyncState === "loading"
        ? (UI.t("Pobieranie dziennika serwera…", "Loading server journal…", "Завантаження журналу сервера…"))
        : (UI.t("Dziennik serwera i lokalny · ostatnie 12 godzin · wpisy nie późniejsze niż wyświetlany czas", "Server and local journal · last 12 hours · entries no later than the displayed time", "Журнал сервера й локальний · останні 12 годин · записи не пізніші за показаний час"));
  document.getElementById("watch-current").innerHTML = cur.length ? cur.map(p => {
    const c = hexCountry(p.hex);
    return `<div class="watch-row clickable" data-hex="${esc(p.hex)}" data-lat="${p.lat}" data-lon="${p.lon}" data-kind="plane">${nowaMapa ? NoweEkrany.ikonaMaszyny(nowaMapa.klasaSamolotu(p.type, isHeli(p.cat, p.type, p.desc), acRole(p.type, p.desc))) : ""}
      <b>${c ? c.flag + " " : ""}${esc(p.callsign || p.hex)}</b>${p.reg ? ` · ${UI.t("rej.", "reg.", "реєстр.")} ` + esc(p.reg) : ""}
      <div class="meta">${esc(acName(p.type, p.desc))}${p.area ? ` · ${UI.t("nad", "over", "над")}: <b>` + esc(p.area) + "</b>" : ""}
        ${p.alt != null ? " · " + esc(altText(p.alt)) : ""}</div>
        ${p.historicalOnly ? `<div class="fineprint">${UI.t("Ostatnia obserwacja", "Last observation", "Останнє спостереження")} ${watchClock(p.observedAt)} — ${UI.t("brak w migawce", "not in snapshot", "немає у знімку")}</div>` : ""}</div>`;
  }).join("") : `<div class="fineprint">${UI.t("Brak maszyn RU/BY z pozycją w tym widoku. Brak danych nie oznacza braku maszyn w powietrzu.", "No RU/BY aircraft with a position in this view. No data does not imply an empty airspace.", "Немає машин РФ/РБ з позицією в цьому виді. Відсутність даних не означає, що в повітрі їх немає.")}</div>`;
  document.getElementById("watch-events").innerHTML = events.length ? events.map(e =>
    `<div class="watch-ev"><span class="${e.kind === "enter" ? "ev-in" : "ev-out"}">${e.kind === "enter"
      ? (UI.t("▲ w zasięgu", "▲ in range", "▲ у зоні")) : (UI.t("▼ zniknął", "▼ disappeared", "▼ зник"))}</span>
      ${e.flag ? e.flag + " " : ""}${esc(e.callsign || e.label || e.reg || e.hex)}${e.reg && e.reg !== (e.callsign || e.label || e.reg || e.hex) ? " · " + esc(e.reg) : ""}${e.area ? " · " + esc(e.area) : ""}
      <span class="ts">${watchClock(e.t)} · ${Math.max(0, Math.floor((at - e.t) / 60000))} min ${UI.t("przed wyświetlanym czasem", "before displayed time", "перед показаним часом")}</span></div>`).join("")
    : `<div class="fineprint">${UI.t("Brak zapisanych zdarzeń przed wyświetlanym czasem.", "No recorded events before the displayed time.", "Немає записаних подій перед показаним часом.")}</div>`;
  document.querySelectorAll("#watch-current .watch-row").forEach(el =>
    el.addEventListener("click", () => {
      const p = cur.find(p => p.hex === el.dataset.hex);
      document.getElementById("watch").close(); focusOnMap(el.dataset);
      if (p) openPlanePopup([p.lon, p.lat], p);
    }));
}
function watchClock(t) {
  return new Date(t).toLocaleTimeString(UI.t("pl-PL", "en-GB", "uk-UA"), {hour:"2-digit",minute:"2-digit",second:"2-digit"});
}
let watchSyncState = "loading", watchFetchAt = 0, watchFetchPending = false;
async function refreshWatchEvents() {
  if (standalone || watchFetchPending || Date.now() - watchFetchAt < 60000) return;
  const base = apiBase(); if (!base) return;
  watchFetchAt = Date.now(); watchFetchPending = true; watchSyncState = "loading";
  try {
    const r = await fetch(base + "/api/adsb/watch?hours=12", {signal: timeoutSignal(12000), cache: "no-store"});
    if (!r.ok) throw new Error("watch journal unavailable");
    const j = await r.json();
    if (!Array.isArray(j.events)) throw new Error("invalid journal");
    // Ignore responses from a backend that was replaced while the request ran.
    if (base !== apiBase() || standalone) return;
    srvAdsbEvents = j.events.map(e => ({...e, t: Date.parse(e.ts)}));
    watchSyncState = "ok";
    // The journal may arrive after the snapshot. Refresh the same selection,
    // never a remembered slider index and never a view that has returned live.
    if (histMode) {
      const idx = histTimes.findIndex(ts => Date.parse(ts) === historyAdsbTime);
      if (idx >= 0) showHistoryAt(idx);
    }
  } catch { watchSyncState = "error"; }
  finally {
    watchFetchPending = false;
    if (document.getElementById("watch")?.open) fillWatch();
  }
}
function showWatch({ zMenu = false } = {}) {
  const w = document.getElementById("watch");
  oznaczZMenu(w, zMenu); fillWatch(); w.showModal(); refreshWatchEvents();
}

/* ── panel boczny ────────────────────────────────────────────────────────── */
/* W trybie historii czas liczymy względem chwili wybranej suwakiem, nie teraz:
   „5 h 18 min temu" przy sygnale z przewijanej migawki myliło (zgłoszone
   13.09.2026). Obiekty z migawki nie mają pola updatedAt — wcześniej wychodziło
   „NaN h NaN min temu". */
function relTime(iso) {
  const t = new Date(iso).getTime();
  const hist = histMode && historyAdsbTime != null;
  if (!Number.isFinite(t)) return hist ? (UI.t("w tej migawce", "in this snapshot", "у цьому знімку")) : "";
  const d = ((hist ? historyAdsbTime : Date.now()) - t) / 60000;
  const ago = hist ? (UI.t("wcześniej", "earlier", "раніше")) : (UI.t("temu", "ago", "тому"));
  if (d < 1) return hist ? (UI.t("w tej chwili", "at this moment", "цієї миті")) : (UI.t("przed chwilą", "just now", "щойно"));
  if (d < 60) return `${Math.round(d)} min ${ago}`;
  return `${Math.floor(d / 60)} h ${Math.round(d % 60)} min ${ago}`;
}
const esc = (s) => String(s ?? "").replace(/[<>&"']/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" }[c]));
const esc2 = esc;
/* Adres z kanału RSS to treść z zewnątrz, a `esc` zamienia tylko znaki HTML —
   sam schemat przepuszczał. Dopuszczamy wyłącznie http(s), żeby „javascript:"
   z przejętego lub złośliwego kanału nie stało się klikalnym kodem w WebView.
   Odrzucamy też adresy WŁASNEGO originu: w aplikacji to `http://localhost`,
   a Capacitor do 8.4.2 ładował cudzą stronę w naszym originie po kliknięciu
   w `/_capacitor_http_interceptor_?u=…` (GHSA-rvm3-566m-v7fv, 10.10.2026).
   Link ze źródła zewnętrznego nie ma po co prowadzić do nas samych. */
const safeUrl = (u) => {
  const raw = String(u ?? "").trim();
  if (!raw) return "";
  try {
    const parsed = new URL(raw, location.href);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    if (parsed.origin === location.origin) return "";
    return parsed.href;
  } catch { return ""; }
};

/* Które karty województw są rozwinięte — stan trzymany poza DOM, bo listę
   przebudowujemy przy każdym odświeżeniu stanu. */
const openVoivs = new Set();

/* ── Licznik dronów i rakiet na mapie (14.10.2026) ──────────────────────────
   Decyzje usera: drony = uav, shahed, recon; rakiety = manewrujące, balistyczne
   i KAB (bomba szybująca, w opisie osobno); bez FPV, MiG-31K i nieznanych.
   Licznik liczy DOKŁADNIE to, co rysuje mapa. Próba z doliczaniem obiektów
   zgubionych z feedu (≤15 min) dawała na emulatorze ~2× więcej niż ikon
   (np. 86 przy 44) — zgubione prawie nigdy nie wracają pod tym samym numerem.
   User wybrał „tyle, ile ikon”; okno po dotknięciu mówi, dlaczego liczba skacze. */
const LICZNIK_DRONY = new Set(["uav", "shahed", "recon"]);
const LICZNIK_RAKIETY = new Set(["missile", "cruise", "ballistic", "kab"]);
/* Obiekty z pozycją (te rysuje mapa), bez alarmów ogólnokrajowych. Ta sama funkcja
   dla stanu na żywo i dla migawki historii. */
/* Podział w oknie licznika (user 29.11.2026, pomysł użytkownika z komentarza): te same
   obiekty co główna liczba, rozbite po typie. `bsp` = uav + shahed — źródło podaje zwykłe
   Shahedy jako „БпЛА” (30 dni do 28.11: 47 260 × uav, 0 × shahed), więc ich nie dzielimy.
   `jet` (w tym odrzutowe) to flaga serwera `straznik_jet` z opisu źródła — migawki historii
   jej nie zapisują, dlatego okno pokazuje ten wiersz tylko na żywo. `fpv` i `poza` (MiG-31K,
   obiekty bez rodzaju) są na mapie, ale nie w głównej liczbie. */
function licznikZObiektow(threats) {
  const l = { drony: 0, rakiety: 0, kab: 0, bsp: 0, jet: 0, recon: 0, manewr: 0, balist: 0, fpv: 0, poza: 0 };
  for (const t of threats || []) {
    if (t.lat == null || isNationalThreat(t)) continue;
    const typ = String(t.type || "").toLowerCase();
    if (LICZNIK_DRONY.has(typ)) {
      l.drony++;
      if (typ === "recon") l.recon++;
      else { l.bsp++; if (t.straznik_jet) l.jet++; }
    } else if (LICZNIK_RAKIETY.has(typ)) {
      l.rakiety++;
      if (typ === "kab") l.kab++;
      else if (typ === "ballistic") l.balist++;
      else l.manewr++;
    } else if (typ === "fpv") l.fpv++;
    else l.poza++;
  }
  return l;
}
/* Odmiana: PL i UK mają trzy formy (1 / 2–4 / 5+), EN dwie. */
function odmiana(n, pl, en, uk) {
  const d = n % 10, s = n % 100;
  const few = d >= 2 && d <= 4 && !(s >= 12 && s <= 14);
  if (UI.isEn) return `${n} ${n === 1 ? en[0] : en[1]}`;
  if (UI.isUk) return `${n} ${d === 1 && s !== 11 ? uk[0] : few ? uk[1] : uk[2]}`;
  return `${n} ${n === 1 ? pl[0] : few ? pl[1] : pl[2]}`;
}
function licznikDrony(n) { return odmiana(n, ["dron", "drony", "dronów"], ["drone", "drones"], ["дрон", "дрони", "дронів"]); }
function licznikRakiety(n) { return odmiana(n, ["rakieta", "rakiety", "rakiet"], ["missile", "missiles"], ["ракета", "ракети", "ракет"]); }
function licznikZdanie(l) {
  return `${UI.t("Na mapie", "On the map", "На мапі")}: ${licznikDrony(l.drony)} ${UI.t("i", "and", "і")} ${licznikRakiety(l.rakiety)}`
    + (l.kab ? ` (${UI.t("w tym", "incl.", "з них")} ${l.kab} KAB)` : "") + ".";
}
function licznikGodzina(d) {
  return d.toLocaleTimeString(UI.t("pl-PL", "en-GB", "uk-UA"), { hour: "2-digit", minute: "2-digit" });
}
let licznikStan = null, licznikChwila = null;
/* `chwila` = godzina migawki w historii; null = na żywo. */
function odswiezLicznik(l = licznikZObiektow(state?.neptun?.threats), chwila = null) {
  const el = document.getElementById("licznik");
  if (!el) return;
  licznikStan = l; licznikChwila = chwila;
  el.hidden = false;
  for (const [id, n] of [["lk-drony", l.drony], ["lk-rakiety", l.rakiety]]) {
    const poz = document.getElementById(id);
    poz.querySelector(".lk-n").textContent = n;
    poz.classList.toggle("zero", n === 0);
  }
  const zegar = el.querySelector(".lk-zegar");
  zegar.hidden = !chwila; zegar.textContent = chwila ? licznikGodzina(chwila) : "";
  el.classList.toggle("historyczny", !!chwila);
  /* Nazwa przycisku zawiera widoczne liczby (WCAG 2.5.3). Bez aria-live — liczby
     zmieniają się co kilka sekund; czytnik dostaje je w „sytuacji jednym zdaniem”. */
  el.setAttribute("aria-label", (chwila ? `${UI.t("O", "At", "О")} ${licznikGodzina(chwila)}. ` : "")
    + licznikZdanie(l) + " " + UI.t("Co liczymy?", "What is counted?", "Що враховано?"));
  el.title = UI.t("Drony i rakiety na mapie — dotknij, żeby zobaczyć, co liczymy",
    "Drones and missiles on the map — tap to see what is counted",
    "Дрони й ракети на мапі — торкніться, щоб побачити, що враховано");
  if (document.getElementById("licznik-okno")?.open) wypelnijOknoLicznika();
}
/* Lista „nazwa — liczba” pod wierszem okna licznika. Budowana z elementów (textContent),
   bez wstawiania HTML; zero przygaszone, wiersz podrzędny („w tym…”) wcięty. */
function podzialLicznika(id, wiersze) {
  const ul = document.getElementById(id);
  if (!ul) return;
  ul.replaceChildren(...wiersze.map(([nazwa, n, podrzedny, typ]) => {
    const li = document.createElement("li");
    if (podrzedny) li.className = "lk-pod";
    if (!n) li.classList.add("zero");
    const a = document.createElement("span"), b = document.createElement("span");
    a.textContent = nazwa; b.textContent = String(n || 0); b.className = "lk-pod-n";
    if (nowaMapa && typ) a.prepend(nowaMapa.malaIkona(typ, "nm-lk-pod"));
    li.append(a, b);
    return li;
  }));
}
/* Okno po dotknięciu: co jest liczone, czego nie liczymy i dlaczego liczba bywa
   większa niż ikon na mapie (uwaga usera: „ma być jasno wyjaśnione ludziom”). */
function wypelnijOknoLicznika() {
  const l = licznikStan;
  if (!l) return;
  const ustaw = (id, tekst) => { const e = document.getElementById(id); if (e) e.textContent = tekst; };
  ustaw("lk-x-t", UI.t("Zamknij", "Close", "Закрити"));
  ustaw("lk-h", UI.t("Drony i rakiety na mapie", "Drones and missiles on the map", "Дрони й ракети на мапі"));
  ustaw("lk-kiedy", licznikChwila
    ? UI.t("Historia — stan o ", "History — as of ", "Історія — стан о ") + licznikGodzina(licznikChwila)
    : UI.t("Na żywo — dane z ", "Live — data from ", "Наживо — дані з ") + licznikGodzina(new Date(threatsReceivedAt || Date.now())));
  ustaw("lk-o-drony", l.drony);
  ustaw("lk-o-drony-t", UI.t("Drony", "Drones", "Дрони"));
  /* Podział (29.11.2026) — liczby z tych samych obiektów co główna liczba. Wiersz
     „w tym odrzutowe” tylko na żywo: migawki historii nie zapisują tej flagi, a zero
     w historii byłoby nieprawdą. */
  podzialLicznika("lk-o-drony-p", [
    [UI.t("BpSP, w tym Shahedy", "UAVs, incl. Shaheds", "БпЛА, зокрема «шахеди»"), l.bsp, false, "uav"],
    ...(licznikChwila ? [] : [[UI.t("w tym odrzutowe", "of which jet-powered", "з них реактивні"), l.jet, true, "jet"]]),
    [UI.t("rozpoznawcze", "reconnaissance", "розвідувальні"), l.recon, false, "recon"],
  ]);
  ustaw("lk-o-drony-d", UI.t(
    "Źródło podaje zwykłe Shahedy razem z innymi dronami jako BpSP. Odrzutowe wyróżniamy, gdy źródło tak je opisze.",
    "The source reports ordinary Shaheds together with other drones as UAVs. Jet-powered ones are marked when the source describes them so.",
    "Джерело подає звичайні «шахеди» разом з іншими дронами як БпЛА. Реактивні виокремлюємо, коли джерело їх так описує."));
  ustaw("lk-o-rakiety", l.rakiety);
  ustaw("lk-o-rakiety-t", UI.t("Rakiety i bomby KAB", "Missiles and KAB bombs", "Ракети й бомби KAB"));
  podzialLicznika("lk-o-rakiety-p", [
    [UI.t("manewrujące", "cruise missiles", "крилаті ракети"), l.manewr, false, "cruise"],
    [UI.t("balistyczne", "ballistic missiles", "балістичні ракети"), l.balist, false, "ballistic"],
    [UI.t("bomby szybujące KAB", "KAB glide bombs", "керовані авіабомби KAB"), l.kab, false, "kab"],
  ]);
  ustaw("lk-uwaga-h", UI.t("Dlaczego liczba skacze?", "Why does the number jump?", "Чому число стрибає?"));
  ustaw("lk-uwaga-p", UI.t(
    "Licznik pokazuje dokładnie to, co mapa. Źródło danych (NEPTUN) usuwa obiekty kilka minut po ostatnim potwierdzeniu, często całymi grupami, a nowe meldunki też przychodzą paczkami. Dlatego liczba potrafi w kilka minut spaść i znów wzrosnąć — spadek nie musi oznaczać końca ataku.",
    "The counter shows exactly what the map shows. The data source (NEPTUN) removes objects a few minutes after their last confirmation, often in whole groups, and new reports also arrive in batches. So the number can drop and rise again within minutes — a drop does not necessarily mean the attack is over.",
    "Лічильник показує саме те, що й мапа. Джерело даних (NEPTUN) прибирає об'єкти через кілька хвилин після останнього підтвердження, часто цілими групами, а нові повідомлення теж надходять пачками. Тому число може за кілька хвилин упасти й знову зрости — спад не обов'язково означає кінець атаки."));
  ustaw("lk-nie", UI.t(
    `Na mapie, ale poza liczbami u góry: drony FPV przy linii frontu — ${l.fpv}, samoloty (np. MiG-31K) i obiekty bez określonego rodzaju — ${l.poza}.`,
    `On the map but not in the numbers at the top: FPV drones at the front line — ${l.fpv}, aircraft (e.g. MiG-31K) and objects of unknown type — ${l.poza}.`,
    `На мапі, але поза числами вгорі: FPV-дрони на лінії фронту — ${l.fpv}, літаки (напр. MiG-31K) та об'єкти невідомого типу — ${l.poza}.`));
  ustaw("lk-zrodlo", UI.t("Licznik pokazuje obiekty nad Ukrainą i przy granicy — to nie jest ostrzeżenie dla Twojego województwa. O zagrożeniu mówi poziom alarmu i kolor województwa.",
    "The counter shows objects over Ukraine and near the border — it is not a warning for your province. The alert level and province colour tell you about the threat.",
    "Лічильник показує об'єкти над Україною та біля кордону — це не попередження для вашого воєводства. Про загрозу говорять рівень тривоги та колір воєводства."));
  ustaw("lk-sygnaly", UI.t("Pokaż sygnały", "Show signals", "Показати сигнали"));
}
const oknoLicznika = document.getElementById("licznik-okno");
document.getElementById("licznik")?.addEventListener("click", () => {
  if (!licznikStan || !oknoLicznika) return;
  wypelnijOknoLicznika();
  oknoLicznika.showModal();
});
document.getElementById("lk-sygnaly")?.addEventListener("click", () => {
  oknoLicznika?.close();
  setPanel(true);
});

function renderPanel() {
  // w trybie historii panel należy do wybranej chwili — cykliczne odświeżanie
  // (co 30 s) i napływające stany nie mogą go podmienić na dane bieżące
  if (histMode) return;
  const f = state?.fusion; if (!f) return;
  document.getElementById("window-min").textContent = f.window_min;

  const mine = myVoiv();
  const voivs = Object.entries(f.voivodeships)
    .sort((a, b) => (b[1].score - a[1].score) ||
      (PRIORITY.indexOf(a[0]) + 99) - (PRIORITY.indexOf(b[0]) + 99));
  // zawsze: mój region + priorytetowe + wszystkie z jakimkolwiek sygnałem
  const show = voivs.filter(([n, st]) => st.score > 0 || PRIORITY.includes(n)
    || n === mine || forcedVoivs.has(n));
  if (mine) show.sort((a, b) => (b[0] === mine) - (a[0] === mine));
  // Rozwinięte karty i pozycja przewinięcia MUSZĄ przeżyć przebudowę listy:
  // panel odświeża się przy każdym stanie z serwera i co 30 s, więc rozwinięta
  // karta zwijała się sama, a treść „uciekała" spod palca (zgłoszone 12.09.2026).
  const panelEl = document.getElementById("panel");
  const keepScroll = panelEl?.scrollTop || 0;

  /* Nagłówek panelu: tytuł, progi RAZ i krzyżyk ze słowem. Progi stały
     wcześniej w każdej karcie z osobna — przy szesnastu województwach to
     szesnaście razy to samo zdanie na jednym ekranie. */
  document.getElementById("panel-title").textContent =
    UI.t("Województwa", "Provinces", "Воєводства");
  document.getElementById("panel-progi").textContent =
    `${UI.t("progi", "thresholds", "пороги")}: ≥${f.thresholds.elevated} ${
      UI.t("uwaga", "attention", "увага")}, ≥${f.thresholds.high} ${
      UI.t("priorytet", "priority", "пріоритет")}`;
  document.getElementById("panel-x-txt").textContent =
    UI.t("Zamknij", "Close", "Закрити");
  const xBtn = document.getElementById("panel-x");
  xBtn.title = UI.t("Zamknij panel województw", "Close the provinces panel",
                    "Закрити панель воєводств");
  xBtn.setAttribute("aria-label", xBtn.title);

  /* Pełną kartę dostaje mój region, wszystko z jakimkolwiek wynikiem i to, co
     użytkownik sam otworzył z mapy. Reszta — czyli województwa priorytetowe,
     w których akurat nic się nie dzieje — schodzi do jednej linii. Wcześniej
     każde z nich zajmowało pustą kartę z powtórzonymi progami. */
  const pelne = show.filter(([n, st]) => st.score > 0 || n === mine || forcedVoivs.has(n));
  const ciche = show.filter(([n, st]) => !(st.score > 0 || n === mine || forcedVoivs.has(n)));
  const quietEl = document.getElementById("voiv-quiet");
  /* Podpis idzie WŁASNĄ linią, nie w jednym wierszu z kafelkami: przy trzech
     nazwach pierwsza wchodziła na napis „Bez sygnałów:". */
  quietEl.innerHTML = ciche.length
    ? `<h2>${UI.t("Bez sygnałów", "No signals", "Без сигналів")}</h2>`
      + ciche.map(([n]) =>
        `<button type="button" class="vq-name" data-voiv="${esc(n)}">${esc(UI.voiv(n))}</button>`).join("")
    : "";
  document.getElementById("voiv-cards").innerHTML = pelne.map(([name, st]) => `
    <div class="voiv-card level-${spillRaised(st) ? "spill" : st.level}${name === mine ? " is-mine" : ""}${
      openVoivs.has(name) ? " open" : ""}" data-voiv="${esc(name)}">
      <button type="button" class="voiv-head" aria-expanded="${openVoivs.has(name)}">
        <span class="voiv-name">${esc(UI.voiv(name))}</span>
        <span class="voiv-score">${pktTxt(st.score)} ${UI.t("pkt", "pts", "бал.")}</span>
      </button>
      <div class="voiv-level">${spillRaised(st) ? SPILL_LABEL
        : st.level === "none" && st.score > 0
        ? (UI.t("poniżej progu", "below threshold", "нижче порога")) : LEVEL_LABEL[st.level]}</div>
      ${podtrzymanieHTML(st.podtrzymanie)}
      ${scoreBreakdown(st)}
      ${zonesRowHTML(name)}
      <div class="voiv-breakdown">${st.signals.length
        ? sigList(st.signals)
        : `<div class="fineprint">${UI.t("brak sygnałów w oknie", "no signals in the window", "у вікні немає сигналів")}</div>`}
        ${camIndex?.has(name)
          ? `<button class="chip btn-cams" data-voiv="${esc(name)}">${nowaMapa ? "" : "📷 "}${UI.t("Kamery w regionie", "Cameras in the region", "Камери в регіоні")}
               (${camData[name].filter(c => c.outdoor !== false).length})</button>`
          : ""}</div>
    </div>`).join("");
  /* Klik dalej łapiemy na całej karcie — dotykowo tak jest wygodniej i tak było
     dotąd. Nagłówek jest przyciskiem tylko po to, żeby dało się tu dojść
     klawiszem Tab: naciśnięcie Enter albo spacji wywołuje zwykły klik, który
     bąbelkuje do karty, więc obsługa jest jedna, nie dwie. */
  document.querySelectorAll(".voiv-card").forEach(el =>
    el.addEventListener("click", () => {
      const open = el.classList.toggle("open");
      const name = el.dataset.voiv;
      if (open) openVoivs.add(name); else openVoivs.delete(name);
      el.querySelector(".voiv-head")?.setAttribute("aria-expanded", String(open));
    }));
  document.querySelectorAll("#voiv-quiet .vq-name").forEach(el =>
    el.addEventListener("click", (e) => { e.stopPropagation(); openCard(el.dataset.voiv); }));
  if (panelEl && keepScroll) panelEl.scrollTop = keepScroll;
  document.querySelectorAll(".btn-cams").forEach(el =>
    el.addEventListener("click", (e) => { e.stopPropagation(); showCameras(el.dataset.voiv); }));
  document.querySelectorAll(".btn-zone").forEach(el =>
    el.addEventListener("click", (e) => { e.stopPropagation(); openZoneByName(el.dataset.zone); }));
  /* Klik w „Dane techniczne" nie może zwinąć całej karty — klik na karcie
     przełącza jej rozwinięcie, a to bąbelkuje z podsumowania. */
  document.querySelectorAll(".voiv-zones > summary").forEach(el =>
    el.addEventListener("click", (e) => e.stopPropagation()));

  // baner mojego regionu — zawsze widoczny, niezależnie od panelu
  const banner = document.getElementById("my-banner");
  /* 1.8.10: telefon na alarmach dla powiatów — wiersz pokazuje powiat moich miejsc
     z najwyższym poziomem (tak jak dzwoni alarm), a nie całe województwo. */
  const powBaner = powiatyBanera_();
  if (powBaner?.length) {
    rysujBanerPowiatu(banner, powBaner);
  } else if (mine && f.voivodeships[mine]) {
    const st = f.voivodeships[mine];
    const poziom = spillRaised(st) ? "spill" : st.level;
    banner.className = "level-" + poziom;
    // Znak przed tekstem zmienia KSZTAŁT razem z kolorem (kropka → trójkąt →
    // kwadrat z wykrzyknikiem), żeby stan dało się odczytać bez rozróżniania barw.
    // Sam kształt rysuje CSS; tutaj tylko wykrzyknik przy wysokim poziomie.
    // „brak sygnałów 1.9 pkt" przeczyło samo sobie (zgłoszone 13.09.2026) — przy
    // punktach poniżej progu baner mówi to samo co karta województwa
    banner.innerHTML = `<span class="znak" aria-hidden="true">${poziom === "high" ? "!" : ""}</span>`
      + `<span><b>${esc(UI.voiv(mine))}</b> — <span class="lvl">${
      spillRaised(st) ? SPILL_LABEL
      : st.level === "none" && st.score > 0 ? (UI.t("poniżej progu", "below threshold", "нижче порога"))
      : LEVEL_LABEL[st.level]}</span>
      <span class="muted">${pktTxt(st.score)} ${UI.t("pkt", "pts", "бал.")}${st.podtrzymanie?.do
        ? " · " + UI.t("podtrzymany do", "held until", "утримується до") + " "
          + new Date(st.podtrzymanie.do).toLocaleTimeString(UI.t("pl-PL", "en-GB", "uk-UA"), { hour: "2-digit", minute: "2-digit" })
        : ""}</span>${bezPotwierdzenia(st)}</span>`;
    banner.onclick = () => { setPanel(true); openCard(mine); };
  } else {
    banner.className = "hidden";
    banner.innerHTML = "";
  }
  if (!histMode) renderNationalBanner(state?.neptun?.threats);
  if (!histMode) odswiezLicznik();

  const sigs = [];
  for (const [name, st] of voivs) for (const s of st.signals) sigs.push(s);
  sigs.sort((a, b) => b.ts.localeCompare(a.ts));
  document.getElementById("signal-list").innerHTML = sigList(sigs);
  document.getElementById("signal-unscored").innerHTML = unscoredHTML(state);
  renderObservationLists(state);
  // strona „Powiaty” panelu (panel-powiaty.js, 1.8.12)
  if (typeof window.rysujPanelPowiatow === "function") window.rysujPanelPowiatow();
}

/* Zasięg obu list obiektów w panelu — ta sama liczba w nagłówku sekcji. */
const NEAR_LIST_KM = 250;

/** Kąt między kursem obiektu a azymutem na najbliższy punkt granicy (stopnie). */
function courseOffsetDeg(t) {
  const a = t.pl_assessment;
  if (!a || a.bearing_to_border == null || t.heading == null) return null;
  // `%` w JS zachowuje znak: kurs 1° i azymut 298° dawały „297° od kierunku na
  // granicę” zamiast 63° (karta drona pod Tokmakiem, 13.09.2026)
  const diff = ((t.heading - a.bearing_to_border) % 360 + 540) % 360 - 180;
  return Math.round(Math.abs(diff));
}

/* Obiekty blisko granicy, które NIE wnoszą punktów. Pokazujemy je razem z
   sygnałami — inaczej użytkownik widzi znacznik na mapie, nie znajduje go na
   liście i wygląda to, jakby aplikacja go przeoczyła (zgłoszone 12.09.2026).
   Powód braku punktów podajemy wprost, żeby zero dało się sprawdzić. */
function unscoredHTML(viewState) {
  const rows = (viewState?.neptun?.threats || [])
    .filter(t => t.pl_assessment && t.pl_assessment.dist_km <= NEAR_LIST_KM
                 && t.pl_assessment.toward_pl === false)
    .sort((a, b) => a.pl_assessment.dist_km - b.pl_assessment.dist_km);
  if (!rows.length) return "";
  const head = `<div class="unscored-head">${UI.t(`Na mapie, ale bez punktów (${rows.length})`, `On the map, but scoring 0 pts (${rows.length})`, `На мапі, але без балів (${rows.length})`)}</div>`;
  return head + rows.map(t => {
    const a = t.pl_assessment;
    const m = TYPE_META[t.type] || { label: t.type, color: "#8a93a6" };
    const off = courseOffsetDeg(t);
    const why = a.heading_known === false
      ? (UI.t("kurs nieznany — nie liczymy jako zbliżający się", "heading unknown — not counted as approaching", "курс невідомий — не рахуємо як наближення"))
      : off != null
        ? (UI.t(`kurs ${off}° od kierunku na Polskę`, `heading ${off}° away from the direction to Poland`, `курс ${off}° від напрямку на Польщу`))
        : (UI.t("kurs nie prowadzi na Polskę", "not heading towards Poland", "курс не веде на Польщу"));
    return `<div class="threat-row clickable unscored" data-lat="${t.lat}" data-lon="${t.lon}"
      data-kind="threat" data-id="${esc(t.id)}">${nowaMapa ? NoweEkrany.ikonaObiektu(t.type, isJetDrone(t)) : ""}
      <b style="color:${m.color}">${esc(UI.type(t.type, m.label))}</b>
      — ${threatDistanceText(t, a.dist_km)} ${UI.t("od granicy", "from the border", "від кордону")}
      <span class="zero">0 ${UI.t("pkt", "pts", "бал.")}</span>
      <div class="meta">${esc(why)} · ${UI.t("wiarygodność", "confidence", "достовірність")}: ${
        esc(UI.confidence(t.confidenceLevel, CONF_PL[t.confidenceLevel] || t.confidenceLevel))
      } · ${relTime(t.updatedAt)}</div>
    </div>`;
  }).join("");
}

function renderObservationLists(viewState) {
  const near = (viewState.neptun?.threats || [])
    .filter(t => t.pl_assessment && t.pl_assessment.dist_km <= NEAR_LIST_KM)
    .sort((a, b) => a.pl_assessment.dist_km - b.pl_assessment.dist_km);
  document.getElementById("threat-list").innerHTML = near.map(t => {
    const m = TYPE_META[t.type] || { label: t.type, color: "#8a93a6" };
    const a = t.pl_assessment;
    return `<div class="threat-row clickable" data-lat="${t.lat}" data-lon="${t.lon}"
      data-kind="threat" data-id="${esc(t.id)}">${nowaMapa ? NoweEkrany.ikonaObiektu(t.type, isJetDrone(t)) : ""}
      <b style="color:${m.color}">${esc(UI.type(t.type, m.label))}</b>
      — ${threatDistanceText(t, a.dist_km)} ${UI.t("od granicy", "from the border", "від кордону")} (${esc(UI.voiv(a.border_voiv))})${
        a.heading_known === false
          ? ` · <b style='color:var(--dl-amber,#ffb020)'>${UI.t("kurs nieznany", "unknown heading", "курс невідомий")}</b>`
          : (a.toward_pl ? ` · <b style='color:var(--dl-red,#ff4d5e)'>${UI.t("kurs na PL", "heading towards Poland", "курс на Польщу")}</b>` : "")}
      ${(() => { const e = etaInfo(t);
        return e && e.border != null
          ? `<div class="meta eta-row">${nowaMapa ? "" : "⏱ "}${UI.t("do granicy", "to border", "до кордону")} <b>${etaRangeTxt(e.borderLo, e.border)}</b>${
              e.voiv != null ? ` · ${UI.t("do woj.", "to", "до воєв.")} ${esc(UI.voiv(e.voivName))} <b>${etaRangeTxt(e.voivLo, e.voiv)}</b>` : ""}</div>`
          : ""; })()}
      ${localPlaceHtml(t)}
      ${isApproxPosition(t) ? `<div class="meta">${approxPositionNote(t)}</div>` : ""}
      <div class="meta">${UI.t("wiarygodność", "confidence", "достовірність")}: ${esc(UI.confidence(t.confidenceLevel, CONF_PL[t.confidenceLevel] || t.confidenceLevel))}
        · ±${esc(shownUncertaintyKm(t) ?? "?")} km · ${esc(threatDesc(t))} · ${relTime(t.updatedAt)}</div>
    </div>`;
  }).join("");

  const planes = viewState.adsb?.aircraft || [];
  document.getElementById("adsb-list").innerHTML = planes.map(p => {
    const role = acRole(p.type, p.desc);
    const heli = isHeli(p.cat, p.type, p.desc);
    const vr = typeof p.vr === "number" ? p.vr : null;
    return `
    <div class="threat-row clickable" style="background:rgba(57,197,236,.07)"
         data-lat="${p.lat}" data-lon="${p.lon}" data-kind="plane">${nowaMapa ? NoweEkrany.ikonaMaszyny(nowaMapa.klasaSamolotu(p.type, heli, role)) : ""}
      <b style="color:#39c5ec">${nowaMapa ? "" : heli ? "🚁 " : "✈ "}${esc(p.callsign || p.hex)}</b>
      ${esc(acName(p.type, p.desc))}${p.year ? ` <span class="meta">(${esc(p.year)})</span>` : ""}
      ${role ? `<div style="color:#9fd8ec;font-size:0.7333rem">${esc(roleText(role))}</div>` : ""}
      <div class="meta">
        ${UI.t("woj.", "province", "воєв.")} ${esc(UI.voiv(p.voivodeship))}
        · ${altText(p.alt)}
        ${vr ? (vr > 100 ? " ↑" : vr < -100 ? " ↓" : "") : ""}
        ${p.gs != null ? ` · ${ktToKmh(p.gs)} km/h` : ""}
        ${p.track != null ? ` · ${UI.t("kurs", "heading", "курс")} ${Math.round(p.track)}° (${compass(p.track)})` : ""}
      </div>
      <div class="meta">${p.reg ? (UI.t("rej. ", "reg. ", "реєстр. ")) + esc(p.reg) : ""}${p.op ? " · " + esc(p.op) : ""}</div>
      ${p.historicalOnly ? `<div class="fineprint">${UI.t("Ostatnia obserwacja", "Last observation", "Останнє спостереження")} ${watchClock(p.observedAt)} — ${UI.t("brak w migawce", "not in snapshot", "немає у знімку")}</div>` : ""}
    </div>`;
  }).join("");

  // listenery dopiero teraz — wcześniej listy nie istnieją jeszcze w DOM
  document.querySelectorAll(".threat-row.clickable").forEach(el =>
    el.addEventListener("click", () => focusOnMap(el.dataset)));
}

/* Lista sygnałów w panelu sortowana malejąco po REALNYM wkładzie
   (counted_points) — driver alertu na górze, a dogasające/zerowe (np. stare,
   zlimitowane strefy PAŻP) schodzą niżej. */
const byPts = (a, b) => (b.counted_points ?? b.points ?? 0) - (a.counted_points ?? a.points ?? 0);
/* Sygnał z ostatnich pięciu minut jest ŚWIEŻY i idzie na górę listy niezależnie od
   wkładu. Sama kolejność po punktach tłumaczyła wynik, ale nowy obiekt wart 0,1 pkt
   lądował pod wpisami sprzed godziny — na mapie coś się pojawiało, a na górze listy
   nic się nie zmieniało (zgłoszone 12.09.2026). Po pięciu minutach wpis wraca na
   swoje miejsce według wkładu, więc lista dalej wyjaśnia, skąd wziął się wynik. */
const FRESH_SIGNAL_MS = 5 * 60 * 1000;
const isFreshSignal = (s) => {
  const t = Date.parse(s?.ts || "");
  return Number.isFinite(t) && Date.now() - t < FRESH_SIGNAL_MS;
};
function sigList(arr, limit) {
  let a = (arr || []).slice().sort((x, y) =>
    (isFreshSignal(y) - isFreshSignal(x))
    || (isFreshSignal(x) ? Date.parse(y.ts) - Date.parse(x.ts) : 0)
    || byPts(x, y));
  if (limit) a = a.slice(0, limit);
  const html = a.map(sigHTML).join("");
  return nowaMapa ? NoweEkrany.bezZegara(html) : html;
}

/* Etykiety źródeł po polsku — „PANSA"/„NEIGHBOURS" nic nie mówiły użytkownikowi. */
const SRC_LABEL = { neptun: "NEPTUN", media: "MEDIA", rcb: "RCB", adsb: "ADS-B",
  pansa: "PAŻP",
  // w angielskim interfejsie polskie „SĄSIEDZTWO" zostawało nieprzetłumaczone
  neighbours: UI.t("SĄSIEDZI", "NEIGHBOUR ZONES", "СУСІДИ"),
  spillover: UI.t("SĄSIEDZTWO", "NEIGHBOURS", "СУСІДСТВО"),
  // osobna klasa od 1.7.22: oficjalny alarm powietrzny w przygranicznym obwodzie UA
  ua_alert: "ALARM UA", zapas: UI.t("ZAPAS", "BACKUP", "РЕЗЕРВ"), test: "TEST" };
const SRC_ICON = { neptun: "🎯", media: "📰", rcb: "🚨", adsb: "✈", pansa: "🛑",
  neighbours: "🌍", spillover: "↔", ua_alert: "📢", zapas: "📡", test: "🧪" };
/* Nazwy obwodów UA do tytułu sygnału — po polsku i po angielsku, żeby interfejs
   nie pokazywał cyrylicy ani polskiego tekstu w wersji angielskiej. */
const UA_OBLAST_PL_UI = { "Волинська": "wołyńskim", "Львівська": "lwowskim",
  "Закарпатська": "zakarpackim", "Рівненська": "rówieńskim", "Житомирська": "żytomierskim",
  "Тернопільська": "tarnopolskim", "Івано-Франківська": "iwanofrankowskim",
  "Хмельницька": "chmielnickim", "Чернівецька": "czerniowieckim", "Вінницька": "winnickim" };
const UA_OBLAST_EN = { "Волинська": "Volyn", "Львівська": "Lviv",
  "Закарпатська": "Zakarpattia", "Рівненська": "Rivne", "Житомирська": "Zhytomyr",
  "Тернопільська": "Ternopil", "Івано-Франківська": "Ivano-Frankivsk",
  "Хмельницька": "Khmelnytskyi", "Чернівецька": "Chernivtsi", "Вінницька": "Vinnytsia" };

/* Zapas na awarię NEPTUN-a (backend/app/zapas_punkty.py): kanał podał zwykle CEL lotu, nie miejsce drona. */
const zapasPrefiks = () => UI.t("[zapas, dane przybliżone] ", "[backup, approximate data] ", "[резерв, приблизні дані] ");
function tytulZapasu(d, woj) {
  const co = d.jet ? UI.t("Dron odrzutowy", "Jet drone", "Реактивний дрон") : d.typ === "uav" ? UI.t("Dron", "Drone", "Дрон")
    : d.typ === "missile" ? UI.t("Rakieta", "Missile", "Ракета") : d.typ === "ballistic" ? UI.t("Rakieta balistyczna", "Ballistic missile", "Балістична ракета")
    : UI.t("Obiekt", "Object", "Об'єкт");
  // rola „obwod” (30.12.2026): rakieta na obwód przy granicy bez miejscowości — nazwa to klucz obwodu
  const obw = d.rola === "obwod" && UA_OBLAST_PL_UI[d.nazwa];
  const nazwa = obw ? UI.t("obwód " + obw.replace(/m$/, ""), `${UA_OBLAST_EN[d.nazwa] || d.nazwa} oblast`, `${d.nazwa} область`)
    : UI.lang === "uk" ? d.nazwa : UI.isEn ? translitEn(d.nazwa) : translit(d.nazwa), km = Math.round(Number(d.dist_km) || 0);
  const gdzie = Number(d.dist_km) < 1 ? UI.t("przy granicy", "at the border", "біля кордону") : UI.t(`ok. ${km} km`, `about ${km} km`, `бл. ${km} км`);
  return zapasPrefiks() + co + ", " + (d.rola === "cel" || d.rola === "obwod" ? UI.t("kierunek lotu: ", "heading towards ", "напрямок польоту: ") : UI.t("w okolicy: ", "near ", "поблизу: "))
    + nazwa + (woj ? UI.t(` (woj. ${UI.voiv(woj)} — ${gdzie})`, ` (${UI.voiv(woj)} — ${gdzie})`, ` (воєв. ${UI.voiv(woj)} — ${gdzie})`) : "");
}

function sigHTML(s) {
  // adres u redakcji znaleziony przez czytnik artykułów ma pierwszeństwo przed
  // przekierowaniem Google News, które kończy się na stronie zgody Google
  const link = safeUrl(s.details?.article?.url || s.details?.link || s.details?.url);
  const cp = s.counted_points ?? s.points;
  const w = s.weight;                       // waga wygaszania z accumulate (1,0 = świeży)
  // Rozróżniamy powody, dla których liczy się mniej niż nominał:
  //  • wygaszanie w czasie (waga < 1) — naturalne starzenie sygnału,
  //  • limit klasy źródła (cap) — nadwyżka ponad wkład tej klasy w oknie.
  // Wcześniej oba pokazywały ten sam przekreślony nominał z podpowiedzią o limicie,
  // co przy zwykłym starzeniu wprowadzało w błąd.
  const expected = s.points * (w ?? 1);
  /* Plakietka bursztynowa znaczy w tej aplikacji UWAGĘ. Sygnał, który nie
     wnosi nic — bo alarm się skończył i waga spadła do zera — nosił ją mimo to,
     bo `cp` równało się `expected` (oba zerowe) i warunek limitu nie zaskakiwał.
     Zero jest zerem niezależnie od powodu i ma wyglądać na zero. */
  const capped = cp < expected - 0.005 || cp === 0;
  const repeatedOfficial = !!s.duplicate_of_official;
  const retrospective = !!s.retrospective;
  // odwołanie RCB/RSO: sam odwołany alert albo artykuł, który go potem opisuje
  const officialClear = s.official_clear || "";
  // wynik czytania całego artykułu (serwer): relacja z wcześniejszego zdarzenia
  // albo artykuł, którego nie dało się przeczytać — widoczny, 0 pkt
  const articleStatus = s.article_status || "";
  const articleInfo = s.details?.article || {};
  const src = s.source || "";
  // udział względem progu żółtego (2 pkt) — od razu widać, czy to drobiazg,
  // czy sygnał, który sam niemal domyka alarm
  const share = Math.max(0, Math.min(100, (cp / 2) * 100));
  const faded = w != null && w < 0.99;
  const d = s.details || {};
  const signalPosition = { lat:d.lat, lon:d.lon, positionQuality:d.position_quality,
    areaOnly:d.area_only, straznik_position:d.position_approximate
      ? { quality:"approx", reason:d.position_reason, locality:d.position_locality } : null };
  const signalApprox = src === "neptun" && isApproxPosition(signalPosition);
  /* Przypisanie wtórne (serwer od 1.7.91, tryb bez serwera od 1.7.97): ten sam obiekt
     punktuje każde województwo w zasięgu, a dist_km i czas dolotu liczone są do TEGO
     województwa, nie do granicy. Panel mówił „X km od granicy" i „kursem na granicę PL". */
  const secondary = src === "neptun" && !!d.voiv_secondary;
  const sigVoiv = UI.voiv(s.voivodeship);
  const secondaryWhere = (km) => km === 0
    ? UI.t(`nad woj. ${sigVoiv}`, `over ${sigVoiv} province`, `над воєв. ${sigVoiv}`)
    : UI.t(`${threatDistanceText(signalPosition, km)} od woj. ${sigVoiv}`,
           `${threatDistanceText(signalPosition, km)} from ${sigVoiv} province`,
           `${threatDistanceText(signalPosition, km)} від воєв. ${sigVoiv}`);
  // NEPTUN: odległość i pewność kursu wprost w wierszu — bez tego nie było
  // widać, że obiekt bez kursu w ogóle jest brany pod uwagę
  const extra = [];
  if (s.article_status && s.details?.article?.reason) extra.push(String(s.details.article.reason));
  if (d.dist_km != null) extra.push(secondary ? secondaryWhere(d.dist_km)
    : `${threatDistanceText(signalPosition, d.dist_km)} ${UI.t("od granicy", "from the border", "від кордону")}`);
  /* Odległość w sygnale to stan Z CHWILI JEGO POWSTANIA — obiekt leci dalej i po
     pół godzinie panel mówił „192,5 km", gdy na mapie ten sam dron był 130 km od
     granicy (zgłoszone 12.09.2026). Dopisujemy bieżącą odległość, dopóki obiekt
     jest jeszcze śledzony. W trybie historii tego nie robimy: tam panel należy do
     wybranej chwili, a nie do teraz. */
  const tracksNow = !histMode && src === "neptun" && d.track_id != null;
  const liveNow = tracksNow
    ? (state?.neptun?.threats || []).find(t => String(t.id) === String(d.track_id))
    : null;
  // bieżąca odległość to odległość od granicy — przy przypisaniu wtórnym nieporównywalna
  const nowKm = secondary ? null : liveNow?.pl_assessment?.dist_km;
  if (nowKm != null && d.dist_km != null && Math.abs(nowKm - d.dist_km) >= 5) {
    const closer = nowKm < d.dist_km;
    extra.push({ html: `<b style="color:${closer ? "#ff9f43" : "var(--muted)"}">${
      UI.t("teraz", "now", "зараз")} ${esc(threatDistanceText(liveNow, nowKm))}</b>` });
  } else if (tracksNow && !liveNow) {
    /* Obiekt zniknął z bieżącej migawki NEPTUN-a, a sygnał żyje jeszcze w oknie
       60 min. Bez tej adnotacji panel pokazywał odległość obiektu, którego nie ma
       już na mapie — „śledzenie i sygnały muszą być spójne" (zgłoszone 12.09.2026). */
    extra.push({ html: `<b style="color:var(--muted)">${
      UI.t("nieśledzony na mapie", "no longer tracked", "не відстежується на мапі")}</b>` });
  }
  if (src === "neptun") {
    if (d.course === "unknown") extra.push(UI.t("kurs nieznany", "unknown heading", "курс невідомий"));
    else if (d.course === "estimated") extra.push(UI.t("kurs szacowany z ruchu", "heading estimated from movement", "курс оцінено з руху"));
    else if (d.course === "presumptive") extra.push(UI.t("kurs domniemany (na cel)", "presumed heading (towards a target)", "курс припущений (на ціль)"));
    if (d.jet) extra.push(UI.t("dron odrzutowy", "jet drone", "реактивний дрон"));
    // podłoga przygraniczna (18.10.2026): skąd 2 pkt przy nieznanym kursie
    if (d.border_floor) extra.push({ html: `<b style="color:#ff9f43">${UI.t(
      "blisko granicy — co najmniej próg żółtego",
      "close to the border — at least the yellow threshold",
      "біля кордону — щонайменше жовтий поріг")}</b>` });
  }
  if (d.source_count) extra.push(`${d.source_count} ${UI.t("potw.", "conf.", "підтв.")}`);
  // czas dolotu policzony przy sygnale — dla regionu użytkownika, a gdy go brak,
  // to do granicy; „ile mam czasu" jest ważniejsze niż „ile to kilometrów"
  const mineV = myVoiv();
  // kurs domniemany (G3): czas dolotu byłby liczony w stronę celu, a nie ruchu
  const presumed = d.course === "presumptive";
  const etaV = presumed ? null : agedEta(mineV && d.eta_voiv_min ? d.eta_voiv_min[mineV] : null, s.ts);
  const etaB = presumed ? null : agedEta(d.eta_border_min, s.ts);
  if (!signalApprox && etaV != null) extra.push(`⏱ ${etaTxt(etaV)} ${UI.t("do woj.", "to", "до воєв.")} ${UI.voiv(mineV)}`);
  // przy przypisaniu wtórnym eta_border_min to czas do TEGO województwa
  else if (!signalApprox && etaB != null && secondary) extra.push(`⏱ ${etaTxt(etaB)} ${UI.t("do woj.", "to", "до воєв.")} ${sigVoiv}`);
  else if (!signalApprox && etaB != null) extra.push(`⏱ ${etaTxt(etaB)} ${UI.t("do granicy", "to border", "до кордону")}`);
  let shownTitle = s.title;
  // Tytuły, które PISZEMY SAMI (alarm obwodu UA, przeniesienie od sąsiada), muszą
  // iść za językiem interfejsu — serwer zapisuje je po polsku, więc w wersji
  // angielskiej zostawały polskie. Cytaty ze źródeł (NEPTUN, RCB, media) zostają
  // w oryginale, bo to przytoczenie cudzej treści.
  /* Alert RCB obowiązuje do odwołania, a odwołanie potrafi przyjść po godzinach
     (24/25.09.2026: alert o 22:01, odwołanie ok. 05:00). Nasze sygnały dawno
     wygasają i mapa wygląda spokojnie — ten wpis mówi wprost, że oficjalnie
     alert nadal stoi. Zero punktów: Strażnik punktuje to, co widzi. */
  if (s.event_type === "rcb_bez_odwolania") {
    const od = new Date(d.od).toLocaleTimeString(UI.t("pl-PL", "en-GB", "uk-UA"),
      { hour: "2-digit", minute: "2-digit" });
    shownTitle = UI.t(
      `Alert RCB z godz. ${od} nie został jeszcze odwołany`,
      `The RCB alert issued at ${od} has not been cancelled yet`,
      `Тривогу RCB, оголошену о ${od}, ще не скасовано`);
  }
  /* 21.10.2026 (decyzja usera): alert RSO z ważnością, który wygasł bez odwołania,
     znikał z panelu bez słowa. Przez godzinę po końcu ważności mówimy to wprost. */
  if (s.event_type === "rcb_wygasl") {
    const zegar = (iso) => new Date(iso).toLocaleTimeString(UI.t("pl-PL", "en-GB", "uk-UA"),
      { hour: "2-digit", minute: "2-digit" });
    const od = zegar(d.od), koniec = zegar(d.koniec);
    shownTitle = UI.t(
      `Alert RCB z godz. ${od} wygasł o ${koniec} (bez odwołania)`,
      `The RCB alert issued at ${od} expired at ${koniec} (not cancelled)`,
      `Тривога RCB, оголошена о ${od}, завершилася о ${koniec} (без скасування)`);
  }
  if (s.event_type === "ua_alert_border" && d.oblast) {
    const ob = UI.t(UA_OBLAST_PL_UI[d.oblast] || d.oblast, UA_OBLAST_EN[d.oblast] || d.oblast,
                    `${d.oblast} область`);
    // Odległość obwodu od województwa mówi, dlaczego ten alarm waży tyle, ile waży.
    // Wcześniej każdy obwód — także oddalony o 200 km — ogłaszał się jako graniczący.
    const km = d.distance_km;
    const where = km == null ? null
      : km <= 0 ? (UI.t("przy granicy", "at the border", "біля кордону")) : `${km} km`;
    const voivName = UI.voiv(s.voivodeship);
    shownTitle = UI.t(`Alarm powietrzny w obwodzie ${ob}${where ? ` (woj. ${voivName} — ${where})` : ""}`, `Air-raid alert in ${ob} oblast${where ? ` (${voivName} — ${where})` : ""}`, `Повітряна тривога: ${ob}${where ? ` (воєв. ${voivName} — ${where})` : ""}`);
    if (d.zapas) shownTitle = zapasPrefiks() + shownTitle;
    // Czas trwania (wariant B2): koniec gasi punkty, po 30 min trwający alarm waży połowę.
    const clock = (iso) => new Date(iso).toLocaleTimeString(UI.t("pl-PL", "en-GB", "uk-UA"),
      { hour: "2-digit", minute: "2-digit" });
    if (s.alert_ended)
      shownTitle += UI.t(` — zakończony o ${clock(s.alert_ended)}`, ` — ended at ${clock(s.alert_ended)}`, ` — завершено о ${clock(s.alert_ended)}`);
    else if (d.episode && (s.weight ?? 1) > 0 && (s.weight ?? 1) < 1)
      shownTitle += UI.t(` — trwa od ${clock(d.episode)}, połowa wagi`, ` — in progress since ${clock(d.episode)}, half weight`, ` — триває від ${clock(d.episode)}, половина ваги`);
  } else if (s.event_type === "zapas_obiekt" && d.nazwa) {
    shownTitle = tytulZapasu(d, s.powiat ? "" : s.voivodeship);
  } else if (s.event_type === "zapas_koniec") {
    shownTitle = UI.t("NEPTUN znów działa — koniec danych zapasowych", "NEPTUN is back — end of the backup data", "NEPTUN знову працює — кінець резервних даних");
  } else if (s.event_type === "ua_alert_end" && d.oblast) {
    const ob = UI.t(UA_OBLAST_PL_UI[d.oblast] || d.oblast, UA_OBLAST_EN[d.oblast] || d.oblast,
                    `${d.oblast} область`);
    shownTitle = UI.t(`Koniec alarmu powietrznego w obwodzie ${ob} (woj. ${UI.voiv(s.voivodeship)})`, `Air-raid alert in ${ob} oblast has ended (${UI.voiv(s.voivodeship)})`, `Відбій повітряної тривоги: ${ob} (воєв. ${UI.voiv(s.voivodeship)})`);
  } else if (s.event_type === "baltic_alert" && d.country) {
    // Prefiks piszemy sami, cytat tytułu zostaje w oryginale. Kraj w trybie
    // cienia NIE jest „alarmem powietrznym" — to zero punktów do obejrzenia,
    // a napis „Alarm powietrzny — Czechy" w panelu kłamałby.
    const quote = String(shownTitle || "").replace(/^[^„]*/, "");
    shownTitle = `${d.shadow
      ? UI.t("Obserwacja", "Observation", "Спостереження")
      : UI.t("Alarm powietrzny", "Air-raid alert", "Повітряна тривога")} — ${
      balticName(d.country)}: ${quote}`;
  } else if (s.event_type === "neptun_wave" && d.count) {
    shownTitle = tytulFali(s);
  } else if (s.event_type === "neighbour_spillover" && d.from) {
    const factor = `${d.from_score} × 0.4^${d.depth}`;
    shownTitle = UI.t(`Przeniesienie z woj. ${UI.voiv(d.from)} (${factor})`, `Carried over from ${UI.voiv(d.from)} (${factor})`, `Перенесення з воєв. ${UI.voiv(d.from)} (${factor})`);
  }
  // Polonizujemy także stare wpisy zapisane już w bazie, korzystając ze
  // stabilnego details.type zamiast ukraińskiego/rosyjskiego tytułu źródła.
  if (src === "neptun" && d.type) {
    const marker = secondary ? " w odległości " : " kursem na granicę PL";
    let at = String(shownTitle || "").indexOf(marker);
    // od 1.8.05 obiekt bez kursu ma tytuł „w odległości … od granicy PL”
    if (!secondary && at < 0) at = String(shownTitle || "").indexOf(" w odległości ");
    const bezKursu = d.course === "unknown" || d.course === "presumptive";
    const prefix = (Number(d.count) || 1) > 1 ? `${Number(d.count)}× ` : "";
    if (secondary) {
      // PL: dokładna pozycja — końcówka tytułu z serwera („[blisko granicy] (wiarygodność…)”);
      // pozycja rejonowa, „nad woj.” i EN/UK — składane z details
      const where = d.dist_km != null ? secondaryWhere(d.dist_km) : "";
      shownTitle = !UI.isEn && !UI.isUk && at >= 0 && !signalApprox && d.dist_km !== 0
        ? polskiTytulNeptun(prefix + threatLabelPL(d.type) + String(shownTitle).slice(at))
        : prefix + threatLabelPL(d.type) + (where
          ? (d.dist_km === 0 ? ` ${where}` : UI.t(` w odległości ${where}`, ` ${where}`, ` за ${where}`)) : "");
    } else {
      shownTitle = signalApprox && d.dist_km != null
        ? prefix + threatLabelPL(d.type) + (bezKursu
          ? (d.dist_km === 0 ? " nad Polską" : ` w odległości ${threatDistanceText(signalPosition, d.dist_km)} od granicy PL`)
          : ` kursem na granicę PL, ${threatDistanceText(signalPosition, d.dist_km)}`)
        : prefix + threatLabelPL(d.type) + (at >= 0 ? String(shownTitle).slice(at) : "");
      if (!UI.isEn && !UI.isUk) shownTitle = polskiTytulNeptun(shownTitle);
      else {
        const count = (Number(d.count) || 1) > 1 ? `${Number(d.count)}× ` : "";
        shownTitle = count + threatLabelPL(d.type)
          + (d.dist_km != null
            ? (bezKursu
              ? (d.dist_km === 0
                ? UI.t("", " over Poland", " над Польщею")
                : UI.t("", ` ${threatDistanceText(signalPosition, d.dist_km)} from the Polish border`,
                       ` за ${threatDistanceText(signalPosition, d.dist_km)} від кордону Польщі`))
              : UI.t("", ` heading towards the Polish border, ${threatDistanceText(signalPosition, d.dist_km)}`,
                     ` курсом на кордон Польщі, ${threatDistanceText(signalPosition, d.dist_km)}`))
            : "");
      }
    }
  }
  return `<div class="sig src-${esc(src)}">
    <div class="sig-head">
      <span class="src">${nowaMapa ? NoweEkrany.ikonaSygnalu(s) : SRC_ICON[src] || "•"} ${esc(SRC_LABEL[src] || src.toUpperCase())}${
        src === "media" && d.country ? " " + esc(d.country) : ""}</span>
      <span class="pts${capped ? " capped" : ""}"
        ${capped ? `title="${repeatedOfficial
          ? (UI.t("powtarza oficjalny alert — widoczne, bez dodatkowych punktów", "repeats an official alert — visible, with no extra points", "повторює офіційну тривогу — видно, без додаткових балів"))
          : retrospective
            ? (UI.t("materiał historyczny lub następstwa — widoczne, bez punktów zagrożenia", "historical report or aftermath — visible, with no threat points", "історичний матеріал або наслідки — видно, без балів загрози"))
          : officialClear
            ? (UI.t("RCB odwołało ten alert — widoczne, bez punktów zagrożenia", "RCB cancelled this alert — visible, with no threat points", "RCB скасувало цю тривогу — видно, без балів загрози"))
          : articleStatus
            ? (UI.t("sprawdzono cały artykuł — bez punktów", "article checked in full — no points", "перевірено всю статтю — без балів"))
          /* 1.8.18 (decyzja usera 05.12.2026): alert RCB 2./3. stopnia dodaje najwyżej
             1,5 pkt, bo zwykle opisuje te same drony; trzyma za to poziom jako podłoga */
          : s.rcb_podloga
            ? (UI.t("alert RCB 2. lub 3. stopnia dodaje najwyżej 1,5 pkt, ale wynik nie spada poniżej jego wagi", "a level 2 or 3 RCB alert adds at most 1.5, but the score does not drop below its weight", "тривога RCB 2-го чи 3-го рівня додає щонайбільше 1,5 бала, але оцінка не опускається нижче її ваги"))
          : (UI.t("ponad limit tej klasy źródła — nadwyżka nie liczy się do sumy", "above this source-class cap — excess points are not counted", "понад ліміт цього класу джерела — надлишок не рахується до суми"))}"` : ""}>
        +${nowaMapa && !UI.isEn ? String(cp).replace(".", ",") : cp}${capped ? ` <s>${nowaMapa && !UI.isEn ? String(s.points).replace(".", ",") : s.points}</s>` : ""}</span>
    </div>
    ${isFreshSignal(s) ? `<div class="sig-fresh">${UI.t("NOWY", "NEW", "НОВЕ")}</div>` : ""}
    <div class="sig-title">${repeatedOfficial ? `<b>${UI.t("Powtórzenie oficjalnego alertu:", "Repeated official alert:", "Повторення офіційної тривоги:")}</b> ` : ""}${retrospective ? `<b>${UI.t("Materiał historyczny / następstwa:", "Historical report / aftermath:", "Історичний матеріал / наслідки:")}</b> ` : ""}${
      officialClear === "alert" ? `<b>${UI.t("Odwołany przez RCB:", "Cancelled by RCB:", "Скасовано RCB:")}</b> `
      : officialClear ? `<b>${UI.t("Po odwołaniu alertu RCB:", "After RCB cancellation:", "Після скасування тривоги RCB:")}</b> ` : ""}${
      articleStatus === "past" ? `<b>${UI.t("Relacja z wcześniejszego zdarzenia:", "Report on an earlier event:", "Репортаж про попередню подію:")}</b> `
      : articleStatus === "unreadable" ? `<b>${UI.t("Nie udało się przeczytać artykułu — bez punktów:", "Article could not be read — no points:", "Не вдалося прочитати статтю — без балів:")}</b> ` : ""}${link
      ? `<a href="${esc(link)}" target="_blank" rel="noopener">${esc(shownTitle)}</a>`
      : esc(shownTitle)}</div>
    <div class="sig-bar"><i style="width:${share.toFixed(0)}%"></i></div>
    <div class="ts">${relTime(s.ts)} · ${UI.t("woj.", "province", "воєв.")} ${esc(UI.voiv(s.voivodeship))}${
      extra.length ? " · " + extra.map(x => typeof x === "object" ? x.html : esc(x)).join(" · ") : ""}${
      faded ? ` · <span title="${UI.t("sygnał starzeje się w oknie 60 min i traci wagę", "the signal ages within the 60-minute window and loses weight", "сигнал старіє у вікні 60 хв і втрачає вагу")}">${UI.t("waga", "weight", "вага")} ${Math.round(w * 100)}%</span>` : ""}</div>
  </div>`;
}

/* Rozpisanie wyniku województwa. Suma na karcie zgadza się co do dziesiątej z
   sygnałami, ale żeby to sprawdzić, trzeba było dodać w pamięci plakietki
   rozrzucone po przewijanej liście — a część wpisów ma wkład 0 (wygaszone wiekiem
   albo ucięte limitem klasy) i tylko myli rachunek (zgłoszone 12.09.2026). */
/* Punkty z jednym miejscem po przecinku: po polsku i ukraińsku przecinek, po angielsku
   kropka. Dotąd „1.9 pkt” stało obok „179,6 km” (przegląd UI 14.10.2026). */
function pktTxt(x) {
  const t = (Math.round((Number(x) || 0) * 10) / 10).toFixed(1);
  return UI.lang === "en" ? t : t.replace(".", ",");
}
function scoreBreakdown(st) {
  const byClass = new Map();
  let zeros = 0;
  for (const s of st.signals || []) {
    const cp = s.counted_points ?? s.points ?? 0;
    if (cp <= 0) { zeros++; continue; }
    const key = s.source || "?";
    byClass.set(key, (byClass.get(key) || 0) + cp);
  }
  const parts = [...byClass.entries()].sort((a, b) => b[1] - a[1])
    .map(([src, v]) => `${pktTxt(v)} ${esc(SRC_LABEL[src] || src.toUpperCase())}`);
  if (!parts.length) return "";
  const zeroNote = zeros
    ? ` · ${zeros} ${zeros === 1
        ? UI.t("sygnał bez wkładu", "signal adds nothing", "сигнал без внеску")
        : UI.t("sygnałów bez wkładu", "signals add nothing", "сигналів без внеску")}`
      + ` (${UI.t("wygaszone albo ponad limit klasy", "faded or over the source-class cap", "згашене або понад ліміт класу")})`
    : "";
  return `<div class="voiv-sum">${UI.t("składa się z", "adds up to", "складається з")}: ${
    parts.join(" + ")}${zeroNote}</div>`;
}

/* Strefy nad danym województwem — druga droga do karty strefy, niezależna od
   celowania palcem w mapę. Bez tego trzeba by trafić w konkretny wielokąt. */
function zonesForVoiv(name) {
  const dane = aktywneStrefy();
  if (!zonesOn() || !dane) return [];
  return dane.features
    .filter(f => f.properties?.voiv === name)
    .map(f => f.properties);
}
function zonesRowHTML(name) {
  const z = zonesForVoiv(name);
  if (!z.length) return "";
  const chips = z.map(p => `<button class="chip btn-zone" data-zone="${esc(String(p.designator))}"
      >${esc(String(p.designator))}</button>`).join(" ");
  /* Zwinięte pod „Dane techniczne": oznaczenia w rodzaju EPR134 są dla tego,
     kto wie, czym jest strefa PAŻP. Reszcie zajmowały wiersz w karcie
     własnego województwa. Liczba stref zostaje widoczna w podpisie. */
  return `<details class="voiv-zones fineprint"><summary>${
    UI.t("Dane techniczne", "Technical details", "Технічні дані")} · ${
    UI.t("strefy PAŻP", "PAŻP zones", "зони PAŻP")} ${z.length} <span class="muted">(${
    UI.t("bez punktów", "no points", "без балів")})</span></summary><div class="voiv-zones-lista">${chips}</div></details>`;
}
function openZoneByName(designator) {
  const f = (aktywneStrefy()?.features || []).find(x => x.properties?.designator === designator);
  if (f) openZoneCard(f.properties);
}

/* Województwa dotknięte na mapie, które nie zmieściłyby się w panelu z własnych
   powodów (zero punktów, poza ścianą wschodnią, nie moje). Bez tego dotknięcie
   spokojnego województwa otwierało pusty panel — karty po prostu nie było. */
const forcedVoivs = new Set();

function openCard(name) {
  setPanel(true);   // klasa "open" była pozostałością po starym układzie panelu
  if (name && !document.querySelector(`.voiv-card[data-voiv="${CSS.escape(name)}"]`)) {
    forcedVoivs.add(name);
    openVoivs.add(name);
    renderPanel();
  }
  const el = document.querySelector(`.voiv-card[data-voiv="${CSS.escape(name)}"]`);
  if (el) {
    el.classList.add("open"); openVoivs.add(name);
    /* 21.10.2026 (user): nagłówek karty chował się pod przypiętym nagłówkiem panelu
       („WOJEWÓDZTWA”, #panel-head, sticky top 0) i karta zaczynała się od sygnałów.
       Odsuwamy przewinięcie o jego wysokość — wysokość zmienia się z tekstem i językiem,
       więc liczymy ją przy każdym otwarciu. */
    const glowa = document.getElementById("panel-head");
    el.style.scrollMarginTop = ((glowa?.getBoundingClientRect().height || 0) + 8) + "px";
    /* Karta leży na stronie „Województwa” panelu (panel-powiaty.js). Gdy otwarta była
       „Powiaty”, przewijanie trafiało w ukrytą stronę i karta zostawała ucięta,
       bez możliwości dotknięcia (zgłoszenie 29.11.2026) — najpierw przełączamy stronę
       i czekamy na przejazd toru (.22 s), jak przycisk „Sygnały województwa”. */
    const przelaczono = window.pokazStroneWojewodztw?.() === true;
    const przewin = () => el.scrollIntoView({ behavior: "smooth", block: "start", inline: "nearest" });
    if (przelaczono) setTimeout(przewin, 260); else przewin();
  }
}

/* Co znaczy każda dioda i dlaczego bywa czerwona — czerwona kropka bez
   wyjaśnienia niepokoi bardziej niż powinna, bo najczęstsze przyczyny są
   niegroźne (źródło chwilowo nie odpowiada, warstwa jeszcze się nie rozgrzała). */
const SOURCE_INFO = {
  "NEPTUN": {
    co: "Agregator OSINT z Ukrainy — obiekty powietrzne (drony, rakiety, KAB) "
      + "zgłaszane w zasięgu granicy PL. Główne źródło wyprzedzenia. Pole „confirmed” może "
      + "potwierdzać meldunek, nie dokładność współrzędnych; rozpoznane punkty "
      + "miejscowości pokazujemy i punktujemy jako rejonowe.",
    coEn: "An OSINT aggregator from Ukraine — air objects (drones, missiles, glide "
      + "bombs) reported within range of the Polish border. The main source of early warning. "
      + "A “confirmed” field may confirm the report rather than the accuracy of the "
      + "coordinates; recognised locality points are shown and scored as areas.",
    czerwona: "Zerwane połączenie z serwerem NEPTUN albo brak internetu. "
      + "Aplikacja próbuje ponownie co minutę.",
    coUk: "Агрегатор OSINT з України — повітряні об\u2019єкти (дрони, ракети, КАБ) "
      + "у межах досяжності кордону Польщі. Головне джерело випередження. Поле «confirmed» може "
      + "підтверджувати повідомлення, а не точність координат; розпізнані точки населених "
      + "пунктів показуємо й оцінюємо як районні.",
    czerwonaUk: "Обірвано з\u2019єднання із сервером NEPTUN або немає інтернету. "
      + "Застосунок повторює спробу щохвилини.",
  },
  "Alarmy UA": {
    co: "Oficjalne alarmy powietrzne w zachodnich obwodach Ukrainy — sygnał "
      + "wyprzedzający. Waga zależy od odległości obwodu od województwa: "
      + "przy granicy (wołyński, lwowski, zakarpacki) liczy się w pełni, dalsze "
      + "(rówieński, tarnopolski, iwanofrankowski, chmielnicki, czerniowiecki, "
      + "żytomierski, winnicki) — proporcjonalnie mniej. "
      + "Docierają połączeniem NEPTUN (WebSocket w aplikacji lub przez serwer). "
      + "Przy zamkniętej aplikacji alarm Twojego regionu przychodzi osobno pushem.",
    coEn: "Official air-raid alerts in the western oblasts of Ukraine — an early "
      + "indicator. The weight depends on how far the oblast lies from the province: "
      + "those on the border (Volyn, Lviv, Zakarpattia) count in full, more distant "
      + "ones (Rivne, Ternopil, Ivano-Frankivsk, Khmelnytskyi, Chernivtsi, Zhytomyr, "
      + "Vinnytsia) proportionally less. They arrive over the NEPTUN connection "
      + "(a WebSocket in the app, or through the server). When the app is closed, an "
      + "alert for your region arrives separately as a push notification.",
    czerwona: "Połączenie NEPTUN nie potwierdza w tej chwili alarmów obwodowych. "
      + "Alarm w obwodzie UA może wtedy nie być pokazany na żywo — sprawdź "
      + "połączenie z internetem.",
    coUk: "Офіційні повітряні тривоги в західних областях України — сигнал випередження. "
      + "Вага залежить від відстані області до воєводства: при кордоні (Волинська, Львівська, "
      + "Закарпатська) рахується повністю, дальші (Рівненська, Тернопільська, Івано-Франківська, "
      + "Хмельницька, Чернівецька, Житомирська, Вінницька) — пропорційно менше. Вони надходять "
      + "з\u2019єднанням NEPTUN (WebSocket у застосунку або через сервер). При закритому застосунку "
      + "тривога вашого регіону приходить окремо push-сповіщенням.",
    czerwonaUk: "З\u2019єднання NEPTUN зараз не підтверджує обласних тривог. Тривогу в області "
      + "України може бути не показано наживо — перевірте з\u2019єднання з інтернетом.",
    czerwonaEn: "The NEPTUN connection is not confirming oblast alerts right now. "
      + "An alert in a Ukrainian oblast may then not be shown live — check your "
      + "internet connection.",
  },
  "ADS-B": {
    co: "Publiczne transpondery lotnicze — maszyny wojskowe nad Polską i regionem. "
      + "Dane pochodzą z adsb.lol (licencja ODbL) — pyta je serwer, a w trybie awaryjnym sam telefon. "
      + "Gdy adsb.lol nie odpowiada albo wyczerpie limit, serwer pyta FlyItalyADSB (licencja CC BY-SA 4.0). Warstwa jest informacyjna i nie daje "
      + "punktów: w danych z 41 dni wzmożony ruch okazywał się rutynowymi lotami. "
      + "Ruch ponad dwukrotnie wyższy niż zwykle o tej porze jest zaznaczany w panelu. "
      + "Karta samolotu pokazuje zdjęcie, kraj rejestracji i pełną telemetrię.",
    coEn: "Public aircraft transponders — military aircraft over Poland and the region. "
      + "The data comes from adsb.lol (ODbL licence) — queried by the server, and in emergency mode by the phone itself. "
      + "When adsb.lol does not respond or its limit runs out, the server asks FlyItalyADSB (CC BY-SA 4.0 licence). The layer is informational and "
      + "gives no points: over 41 days of data, increased traffic turned out to be "
      + "routine flights. Traffic more than twice the usual level for that time is "
      + "marked in the panel. The aircraft card shows a photograph, the country of "
      + "registration and full telemetry.",
    czerwona: "Serwis ADS-B (adsb.lol) nie odpowiada. Mapa nie pokaże wtedy lotnictwa "
      + "wojskowego; na punktację to nie wpływa.",
    coUk: "Відкриті авіаційні транспондери — військові машини над Польщею й регіоном. "
      + "Дані надходять з adsb.lol (ліцензія ODbL) — їх опитує сервер, а в аварійному режимі сам телефон. "
      + "Коли adsb.lol не відповідає або вичерпано ліміт, сервер запитує FlyItalyADSB (ліцензія CC BY-SA 4.0). Шар інформативний і балів не дає: у даних за 41 день "
      + "посилений рух виявлявся рутинними польотами. Рух, удвічі вищий за звичайний о цій порі, "
      + "позначаємо в панелі. Картка літака показує фото, країну реєстрації й повну телеметрію.",
    czerwonaUk: "Сервіс ADS-B (adsb.lol) не відповідає. Мапа тоді не покаже військової авіації; "
      + "на бали це не впливає.",
    czerwonaEn: "The ADS-B service (adsb.lol) is not responding. The map will not show military "
      + "aviation then; scoring is not affected.",
  },
  "RSS": {
    co: "Media lokalne i ogólnopolskie — nagłówki o syrenach, alarmach "
      + "i naruszeniach przestrzeni powietrznej.",
    coEn: "Local and national media — headlines about sirens, alerts and airspace "
      + "violations.",
    czerwona: "Żaden kanał nie odpowiedział. Zwykle chwilowe; bywa też, "
      + "że serwis zmienił format i wymaga poprawki.",
    coUk: "Місцеві та загальнонаціональні ЗМІ — заголовки про сирени, тривоги й порушення "
      + "повітряного простору.",
    czerwonaUk: "Жоден канал не відповів. Зазвичай тимчасово; буває й так, що сайт змінив "
      + "формат і потрібна правка.",
    czerwonaEn: "No feed responded. Usually temporary; sometimes a site has changed "
      + "its format and needs a fix.",
  },
  "RCB": {
    co: "Oficjalne Alerty RCB z Regionalnego Systemu Ostrzegania (RSO) — te same "
      + "komunikaty, które przychodzą SMS-em, z listą województw. Najważniejsze "
      + "oficjalne źródło w tym zestawie i jedyne, które samo podnosi poziom alarmu. Dioda "
      + "pokazuje, czy RSO odpowiedziało w ostatnich minutach. Czytamy też treść "
      + "komunikatu dnia na stronie gov.pl/rcb: RSO niesie czasem tylko część "
      + "odbiorców alertu, więc brakujące województwa dobieramy stamtąd.",
    coEn: "Official RCB alerts from the Regional Warning System (RSO) — the same "
      + "messages that arrive by text, with the list of provinces. The most important "
      + "official source in this set and the only one that raises the alert level on its own. "
      + "The light shows whether RSO has responded in the last few minutes. We also read "
      + "the text of the day's message on gov.pl/rcb: RSO sometimes carries only part of "
      + "the alert's recipients, so the missing provinces are taken from there.",
    czerwona: "RSO nie odpowiada od kilku minut albo zwróciło dane, których nie da "
      + "się odczytać. Strażnik nie zobaczy wtedy nowego Alertu RCB — alerty "
      + "docierają nadal SMS-em z systemu RCB.",
    coUk: "Офіційні Alert RCB із Регіональної системи оповіщення (RSO) — ті самі повідомлення, "
      + "що приходять SMS-ом, зі списком воєводств. Найважливіше офіційне джерело в цьому наборі "
      + "і єдине, яке само піднімає рівень тривоги. Діода показує, чи RSO відповіло за останні "
      + "хвилини. Читаємо також текст повідомлення дня на сторінці gov.pl/rcb: RSO іноді "
      + "передає лише частину отримувачів алерту, тож воєводства, яких бракує, беремо звідти.",
    czerwonaUk: "RSO не відповідає кілька хвилин або повернуло дані, яких не вдається прочитати. "
      + "Strażnik тоді не побачить нового Alert RCB — самі алерти й далі приходять SMS-ом із системи RCB.",
    czerwonaEn: "RSO has not responded for a few minutes, or returned data that "
      + "cannot be read. Strażnik will not see a new RCB alert then — alerts still "
      + "arrive by text from the RCB system.",
  },
  "PAŻP": {
    co: "Strefy przestrzeni powietrznej (AUP/UUP) z airspace.pansa.pl — "
      + "nowo aktywowana strefa nad regionem to sygnał pomocniczy.",
    coEn: "Airspace zones (AUP/UUP) from airspace.pansa.pl — a newly activated zone "
      + "over the region is a supporting signal.",
    czerwona: "Serwis PAŻP nie odpowiada. W trybie wbudowanym ta warstwa "
      + "bywa niedostępna — wtedy pozostałe źródła działają normalnie.",
    coUk: "Зони повітряного простору (AUP/UUP) з airspace.pansa.pl — щойно активована зона "
      + "над регіоном є допоміжним сигналом.",
    czerwonaUk: "Сервіс PAŻP не відповідає. У вбудованому режимі цей шар буває недоступним — "
      + "решта джерел тоді працює нормально.",
    czerwonaEn: "The PAŻP service is not responding. In built-in mode this layer is "
      + "sometimes unavailable — the remaining sources keep working normally.",
  },
};
/* Podpis diody. Klucz zostaje polski (jest też kluczem SOURCE_INFO i stanu
   zdrowia), więc nazwę do wyświetlenia trzymamy osobno. */
const SRC_TITLE_EN = { "Alarmy UA": "UA alerts", "RCB": "RCB/RSO" };
const SRC_TITLE_PL = { "RCB": "RCB/RSO" };
const SRC_TITLE_UK = { "Alarmy UA": "Тривоги UA", "RCB": "RCB/RSO", "Bałtyk": "Балтика",
  "Sąsiedzi": "Сусіди", "Media": "ЗМІ" };
const srcTitle = (name) => UI.t(SRC_TITLE_PL[name], SRC_TITLE_EN[name], SRC_TITLE_UK[name]) || name;

function ledItems() {
  const h = state?.health || {};
  const rssFeeds = h.rss ? Object.values(h.rss) : [];
  const rssOk = rssFeeds.some(Boolean);
  return [
    ["NEPTUN", !!h.neptun, ""],
    // osobna dioda alarmów obwodowych UA: docierają połączeniem NEPTUN
    // (WebSocket w aplikacji albo przez serwer), więc zasługują na własny
    // wskaźnik obok NEPTUN-a
    ["Alarmy UA", !!h.ua_alerts, ""],
    ["ADS-B", !!h.adsb, ""],
    ["RSS", rssOk, rssFeeds.length
      ? `${rssFeeds.filter(Boolean).length}/${rssFeeds.length} ${UI.t("kanałów", "feeds", "каналів")}` : ""],
    ["RCB", !!h.rcb, ""],
    ["PAŻP", !!h.pansa, ""],
  ];
}

/* Litwa, Łotwa, Estonia: nie mają osobnej diody (alarm tam jest daleko i daje
   dziesiąte części punktu), ale okno „Źródła” pokazuje, że kanały działają,
   kiedy przyszedł ostatni artykuł i ostatni alarm. */
const BALTIC_NAME_PL = { LT: "Litwa", LV: "Łotwa", EE: "Estonia",
  MD: "Mołdawia", RO: "Rumunia", SK: "Słowacja", CZ: "Czechy", SE: "Szwecja", HU: "Węgry" };
const BALTIC_NAME_EN = { LT: "Lithuania", LV: "Latvia", EE: "Estonia",
  MD: "Moldova", RO: "Romania", SK: "Slovakia", CZ: "Czechia", SE: "Sweden", HU: "Hungary" };
const BALTIC_NAME_UK = { LT: "Литва", LV: "Латвія", EE: "Естонія",
  MD: "Молдова", RO: "Румунія", SK: "Словаччина", CZ: "Чехія", SE: "Швеція", HU: "Угорщина" };
/* Kraje w trybie cienia — kolejność jak w oknie „Źródła”. */
const SHADOW_COUNTRIES = ["RO", "MD", "SK", "HU", "CZ", "SE"];
const SHADOW_FEEDS_TXT = {
  RO: "Digi24, HotNews", MD: "Moldova 1 (TRM), Ziarul de Gardă",
  SK: "TASR (teraz.sk), Aktuality", HU: "Telex, HVG",
  CZ: "ČT24, Český rozhlas", SE: "SVT, Sveriges Radio (Ekot)",
};
const balticName = (c) => UI.t(BALTIC_NAME_PL[c], BALTIC_NAME_EN[c], BALTIC_NAME_UK[c]) || c;
const BALTIC_FEEDS_TXT = { LT: "LRT (temat „oro pavojus”, „Lietuvoje”)", LV: "LSM (LV, EN)", EE: "ERR (ET, EN)" };
const BALTIC_ALERT_PTS = { LT: "0,3", LV: "0,18", EE: "0,12" };
function agoSec(sec) {
  const m = Math.max(0, Math.round((Date.now() / 1000 - sec) / 60));
  if (m < 1) return UI.t("przed chwilą", "just now", "щойно");
  if (m < 60) return `${m} min ${UI.t("temu", "ago", "тому")}`;
  return `${Math.floor(m / 60)} h ${m % 60} min ${UI.t("temu", "ago", "тому")}`;
}
function balticRows() {
  const b = state?.health?.baltic;
  if (!b) return "";
  const rows = ["LT", "LV", "EE"].filter(c => b[c]).map(c => {
    const x = b[c], ok = x.feeds_ok > 0;
    const name = balticName(c);
    const stateTxt = ok ? (UI.t("działa", "working", "працює")) : (UI.t("nie odpowiada", "not responding", "не відповідає"));
    const newest = x.newest_item ? ` · ${UI.t("ostatni artykuł", "latest article", "остання стаття")} ${agoSec(x.newest_item)}` : "";
    const zb = state?.health?.neighbour_zones;
    const zNew = (zb?.recent_new || []).filter(z => z.country === c);
    const zonesTxt = zb && zb.by_country?.[c] != null
      ? `<br>${UI.t("Czasowe strefy przestrzeni", "Temporary airspace zones", "Тимчасові зони простору")}: ${zb.by_country[c]}${
          c === "LV" ? (UI.t(" (rutynowe strefy dronowe, bez punktów)", " (routine drone zones, not scored)", " (рутинні дронові зони, без балів)")) : ""}${
          zNew.length ? ` · ${UI.t("nowe", "new", "нові")}: ${zNew.slice(0, 3).map(z =>
            `${esc(z.ident)} ${esc(z.kind)} ${agoSec(z.seen)}`).join(", ")}` : ""}`
      : "";
    const la = x.last_alert;
    const alertTxt = la
      ? `<br>${UI.t("Ostatni alarm", "Last alert", "Остання тривога")} ${agoSec(la.at)}: „${esc(la.title)}”${la.cleared
          ? ` — <b>${UI.t("odwołany", "cancelled", "скасовано")}</b> ${agoSec(la.cleared_at)}` : ""}`
      : `<br>${UI.t("Brak alarmu od uruchomienia serwera.", "No alert since the server started.", "Тривог не було від запуску сервера.")}`;
    return `<div class="src-row ${ok ? "ok" : "err"}">
      <div class="src-head"><i></i><b>${esc(name)}</b>
        <span class="src-state">${stateTxt} · ${x.feeds_ok}/${x.feeds} ${UI.t("kanałów", "feeds", "каналів")}${newest}</span></div>
      <p class="src-what">${esc(BALTIC_FEEDS_TXT[c])}. ${UI.t(`Ogłoszony alarm powietrzny daje +${BALTIC_ALERT_PTS[c]} pkt dla podlaskiego i warmińsko-mazurskiego — ślad, sam nigdy nie alarmuje w Polsce.`, `An announced air-raid alert adds +${BALTIC_ALERT_PTS[c].replace(",", ".")} to podlaskie and warmińsko-mazurskie — a trace, never an alert in Poland on its own.`, `Оголошена повітряна тривога дає +${BALTIC_ALERT_PTS[c]} бала для Підляського і Вармінсько-Мазурського — це лише слід, сам він у Польщі тривоги не вмикає.`)}${alertTxt}${zonesTxt}</p>
    </div>`;
  }).join("");
  // Pozostałych sześciu sąsiadów nie rozpisujemy na osobne karty: nic nie
  // punktują, więc wystarczy, że widać, czy kanały żyją.
  const cien = SHADOW_COUNTRIES.filter(c => b[c]).map(c => {
    const x = b[c], ok = x.feeds_ok > 0;
    const newest = x.newest_item ? ` · ${agoSec(x.newest_item)}` : "";
    return `<span class="led ${ok ? "ok" : "err"}"><i></i><span>${esc(balticName(c))} ${
      x.feeds_ok}/${x.feeds}${newest}</span></span>`;
  }).join(" ");
  const cienBlok = cien ? `<div class="src-row ok"><div class="src-head"><i></i><b>${
    UI.t("Pozostali sąsiedzi — obserwacja", "Other neighbours — observation", "Інші сусіди — спостереження")
    }</b></div><p class="src-what">${
    SHADOW_COUNTRIES.filter(c => b[c]).map(c => `${esc(balticName(c))}: ${esc(SHADOW_FEEDS_TXT[c])}`).join(" · ")
    }.<br>${UI.t("Te kanały nie dodają punktów. Zdarzenie w przestrzeni powietrznej u tych sąsiadów podświetla kraj na mapie i trafia do panelu sygnałów z zerem, dopóki nie sprawdzimy, czy filtr nie bierze cudzej przestrzeni za ich własną.", "These feeds add no points. An airspace event in these countries highlights the country on the map and enters the signal panel with zero, until the filter is proven not to mistake another country's airspace for theirs.", "Ці канали не додають балів. Подія в повітряному просторі цих сусідів підсвічує країну на карті й потрапляє в панель сигналів з нулем, поки ми не переконаємося, що фільтр не бере чужий простір за їхній власний.")
    }</p><div class="src-leds">${cien}</div></div>` : "";
  return `<p class="fineprint" style="margin:12px 0 6px">${UI.t("Sąsiedzi — brak publicznego API alarmów, więc śledzimy kanały mediów", "Neighbours — no public alert API exists, so media feeds are watched", "Сусіди — немає відкритого API тривог, тому стежимо за каналами медіа")}</p>${rows}${cienBlok}`;
}

/* Pasek „NEPTUN niedostępny” (17.10.2026, decyzja usera). Tego dnia NEPTUN leżał
   16 minut, a mapa pokazywała obiekty sprzed awarii; sygnałem była tylko czerwona
   dioda. Obiektów NIE ukrywamy (pusta mapa przy czerwonych diodach mówiłaby
   „spokój”) — pasek tylko wyjaśnia, od kiedy dane NEPTUN-a stoją. Krótkie
   przerwy (ponowne łączenie trwa sekundy) nie pokazują nic. */
const NEPTUN_DOWN_BADGE_MS = 120000;
let neptunDownSeen = 0;          // kiedy TA aplikacja zobaczyła awarię (tryb bez serwera nie zna last_msg)
function renderNeptunBadge() {
  const el = document.getElementById("src-badge");
  if (!el) return;
  const down = !!(state && !histMode && state.health && state.health.neptun === false);
  if (!down) neptunDownSeen = 0;
  else if (!neptunDownSeen) neptunDownSeen = Date.now();
  const lastRaw = Number(state?.neptun?.status?.last_msg);
  const last = lastRaw > 0 ? lastRaw * 1000 : NaN;
  const od_ = Number.isFinite(last) ? last : neptunDownSeen;
  const dlugo = down && Date.now() - od_ > NEPTUN_DOWN_BADGE_MS;
  // przy zerwanym połączeniu z NASZYM serwerem mówi już plakietka połączenia
  if (!dlugo || !connBadge.classList.contains("hidden")) {
    if (!el.classList.contains("hidden")) el.classList.add("hidden");
    return;
  }
  const od = Number.isFinite(last)
    ? new Date(od_).toLocaleTimeString(UI.t("pl-PL", "en-GB", "uk-UA"), { hour: "2-digit", minute: "2-digit" }) : "";
  const txt = window.Zapas?.pasek(od) || (od
    ? UI.t(`NEPTUN nie odpowiada od ${od} — drony i alarmy UA na mapie mogą być nieaktualne`,
           `NEPTUN not responding since ${od} — drones and UA alerts on the map may be out of date`,
           `NEPTUN не відповідає з ${od} — дрони й тривоги UA на мапі можуть бути застарілими`)
    : UI.t("NEPTUN nie odpowiada — drony i alarmy UA na mapie mogą być nieaktualne",
           "NEPTUN not responding — drones and UA alerts on the map may be out of date",
           "NEPTUN не відповідає — дрони й тривоги UA на мапі можуть бути застарілими"));
  if (el.textContent !== txt) {
    el.textContent = txt;
    if (el.classList.contains("hidden")) powiedz(a11yInfo, txt);
  }
  el.classList.remove("hidden");
}

function renderLeds() {
  renderNeptunBadge();
  document.getElementById("status-leds").innerHTML = ledItems().map(([n, ok]) =>
    `<span class="led ${ok ? "ok" : "err"}"><i></i><span>${esc(srcTitle(n))}<span class="sr-only">: ${ok ? UI.t("działa", "working", "працює") : UI.t("brak odpowiedzi", "not responding", "немає відповіді")}</span></span></span>`).join("");
  // okno źródeł bywa otwarte właśnie wtedy, gdy użytkownik czeka na powrót
  // połączenia — musi pokazywać stan na żywo, nie ten sprzed otwarcia
  if (document.getElementById("sources")?.open) fillSources();
}

function fillSources() {
  const rows = ledItems().map(([name, ok, extra]) => {
    const info = SOURCE_INFO[name] || {};
    const what = UI.t(info.co, info.coEn, info.coUk) || info.co || "";
    const why = UI.t(info.czerwona, info.czerwonaEn, info.czerwonaUk) || info.czerwona || "";
    return `<div class="src-row ${ok ? "ok" : "err"}">
      <div class="src-head"><i></i><b>${esc(srcTitle(name))}</b>
        <span class="src-state">${ok ? (UI.t("działa", "working", "працює"))
          : (UI.t("nie odpowiada", "not responding", "не відповідає"))}${extra ? " · " + esc(extra) : ""}</span></div>
      <p class="src-what">${what}</p>
      ${ok ? "" : `<p class="src-why">${UI.t("Dlaczego czerwona", "Why it is red", "Чому червона")}: ${why}</p>`}
    </div>`;
  }).join("");
  const anyErr = ledItems().some(([, ok]) => !ok);
  document.getElementById("src-list").innerHTML = rows + balticRows();
  document.getElementById("src-note").innerHTML = anyErr
    ? UI.t("Czerwona dioda nie oznacza awarii aplikacji — pozostałe źródła liczą się dalej, a ocena i tak wymaga zgodności kilku z nich. Jeśli czerwone są wszystkie, sprawdź połączenie z internetem.",
           "A red indicator does not mean the app has failed — the remaining sources keep counting, and the assessment needs several of them to agree anyway. If every indicator is red, check your internet connection.",
           "Червона діода не означає збою застосунку — решта джерел рахується далі, а для оцінки й так потрібна згода кількох із них. Якщо червоні всі, перевірте з’єднання з інтернетом.")
    : (UI.t("Wszystkie źródła odpowiadają.", "Every source is responding.", "Усі джерела відповідають."));
}

function showSources() {
  fillSources();
  document.getElementById("sources").showModal();
}
document.getElementById("src-badge")?.addEventListener("click", showSources);

/* Jeden nasłuch na wszystkie krzyżyki okien — dokładanie osobnego do każdego
   okna kończy się tym, że przy następnym oknie ktoś zapomni. Zamknięcie jest
   równoważne „Anuluj": formularze zapisują się własnym przyciskiem. */
document.addEventListener("click", (e) => {
  const x = e.target.closest(".dlg-x");
  if (x) x.closest("dialog")?.close();
});

document.getElementById("status-leds").onclick = () => { if (state) showSources(); };
/* role="button" bez Enter i Spacji był przyciskiem tylko dla myszy (przegląd UI 14.10.2026). */
document.getElementById("status-leds").addEventListener("keydown", (e) => {
  if ((e.key === "Enter" || e.key === " ") && state) { e.preventDefault(); showSources(); }
});

/* Popup „Strażnik": na desktopie pokazuje go hover (CSS), a na ekranach
   dotykowych sterujemy nim tapnięciem — dotknięcie marki przełącza, dotknięcie
   poza nią albo Escape chowa. Bez tego mobilny :hover zostawał „przyklejony"
   i popup nie znikał, zasłaniając interfejs. */
(() => {
  const brand = document.querySelector(".brand");
  if (!brand) return;
  brand.addEventListener("click", (e) => {
    if (e.target.closest("a")) return;   // link „Kod źródłowy" ma otworzyć GitHub
    brand.classList.toggle("brand-open");
  });
  brand.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); brand.classList.toggle("brand-open"); }
    else if (e.key === "Escape") brand.classList.remove("brand-open");
  });
  document.addEventListener("click", (e) => {
    if (!brand.contains(e.target)) brand.classList.remove("brand-open");
  });
})();
document.getElementById("src-close")?.addEventListener("click", () =>
  document.getElementById("sources").close());
document.getElementById("btn-watch")?.addEventListener("click", () => showWatch({ zMenu: true }));
document.getElementById("watch-close")?.addEventListener("click", () =>
  document.getElementById("watch").close());
document.getElementById("ac-card-x")?.addEventListener("click", () => hideCard());
document.getElementById("ac-card-zoom")?.addEventListener("click", () => {
  const card = document.getElementById("ac-card");
  const big = card?.dataset.forceBig === "1" || cardBig();
  if (card) card.dataset.forceBig = "";
  try { localStorage.setItem("straznik_card_big", big ? "0" : "1"); } catch {}
  applyCardSize();
  document.getElementById("ac-card-body").scrollTop = 0;
});

/* ── alarm dźwiękowy przy poziomie WYSOKI ────────────────────────────────── */
let lastMood = "none";
/* Wejście z ekranu alarmu Androida (1.8.23). Alarm potwierdzony nad blokadą jest już
   wyciszony przez człowieka, a otwierana aplikacja zaczyna z lastMood = "none", więc
   z samego stanu włączała syrenę drugi raz, zanim dało się przejść do GROTY.
   Przez 10 minut od potwierdzenia czerwony ZE STANU nie wyje ponownie; push z serwera
   (onForegroundPush) tego nie sprawdza i dzwoni jak zawsze. */
const PO_ALARMIE_CISZA_MS = 10 * 60000;
let poAlarmieDo = 0;          // do tej chwili alarm jest potwierdzony na ekranie natywnym
let poAlarmieCzeka = null;    // Promise, dopóki pytamy o to warstwę natywną (najwyżej 1,5 s)
const potwierdzonyNatywnie = () => Date.now() < poAlarmieDo;
/* Tor powiatów (etap 3): otwarta aplikacja alarmuje z poziomów POWIATÓW zapisanych
   miejsc (`fusion.powiaty` — serwer podaje tylko powiaty z poziomem), tak jak push.
   Bez tego otwarta aplikacja grałaby dla województwa, a push milczał dla powiatu. */
/* Powiaty miejsc z chwili wybranej w historii (28.12.2026, user: w historii strzałki ‹ › plakietki nie działały —
   plakietka pokazywała ostatni stan na żywo, a przełączanie było w historii wyłączone). Bez zapisu powiatów
   w migawce (przed 21.11.2026) — null, jak dotąd. */
function powiatyWHistorii() {
  if (torTematow() !== "pow" || standalone || !powHistoria) return null;
  const obs = powiatyDoTematow();
  if (!obs.length) return null;
  return obs.map(t => ({ terc: t, ...(powHistoria[t] || { level: "none", score: +(powHistoriaPkt?.[t]) || 0, woj: granicePowiatow?.pow?.[t]?.w }) }));
}
function powiatyBanera_() { return histMode ? powiatyWHistorii() : powiatyWStanie(); }
function powiatyWStanie() {
  // Tryb wbudowany (engine.js, serwer niedostępny) liczy tylko województwa — wtedy
  // otwarta aplikacja alarmuje jak dotąd z ich poziomów. Inaczej brak słownika
  // `powiaty` wyglądałby jak „wszystkie powiaty spokojne” i nie zadzwoniłoby nic.
  if (torTematow() !== "pow" || standalone) return null;
  const obs = powiatyDoTematow();
  if (!obs.length) return null;
  const pw = state?.fusion?.powiaty || {};
  const pkt = state?.fusion?.powiaty_pkt || {};   // punkty poniżej progu (serwer od 1.8.11)
  return obs.map(t => ({ terc: t, ...(pw[t] || { level: "none", score: +pkt[t] || 0, woj: granicePowiatow?.pow?.[t]?.w }) }));
}
function updateAlarmMoodPowiaty(lista) {
  const order = ["none", "elevated", "high"];
  const najw = lista.reduce((b, p) => order.indexOf(p.level) > order.indexOf(b.level) ? p : b, { level: "none" });
  const level = najw.level || "none";
  if (order.indexOf(level) > order.indexOf(lastMood) && !alertsOff()) {
    const gdzie = `${nazwaPowiatu(najw.terc)}, ${UI.t("woj.", "province", "воєв.")} ${UI.voiv(najw.woj || "")}`;
    if (level === "high") {
      const vst = state?.fusion?.voivodeships?.[najw.woj];
      if (potwierdzonyNatywnie()) { /* człowiek już go wyciszył */ }
      else if (czerwonyTryb() === "zwykle") czerwonyZwykly(najw.woj, najw.score, gdzie);
      else showAlarm(najw.woj, { ...(vst || { signals: [] }), score: najw.score }, gdzie, najw.terc);
      document.getElementById("disclaimer").classList.remove("hidden");
    } else if (level === "elevated") {
      chimeOnce();
      powiedz(a11yAlert, UI.t(`Uwaga: podniesiony poziom zagrożenia, ${gdzie}.`,
        `Attention: raised threat level, ${gdzie}.`, `Увага: підвищений рівень загрози, ${gdzie}.`));
    }
  } else if (level === "none" && lastMood !== "none" && !alertsOff()) {
    powiedz(a11yAlert, UI.t(
      "Poziom zagrożenia wrócił do zwykłego. To nie jest oficjalne odwołanie alarmu.",
      "The threat level is back to normal. This is not an official all-clear.",
      "Рівень загрози повернувся до звичайного. Це не офіційне скасування тривоги."));
  }
  lastMood = level;
}
/* Emulator 13.12.2026: na torze powiatów pierwszy stan z serwera przychodzi czasem PRZED
   granicami powiatów (plik ładowany przy starcie). powiatyWStanie() widziało wtedy „brak
   powiatów” i otwarta aplikacja włączała alarm WOJEWÓDZTWA — „woj. lubelskie, Twoje miejsce:
   Dom, Rodzice, Praca” przy czerwonym tylko w powiecie chełmskim. Teraz ocena czeka na
   granice; gdy się nie wczytają, zostaje województwo jak dotąd (żaden alarm nie przepada). */
let alarmCzekaNaGranice = false;
function updateAlarmMood() {
  if (poAlarmieCzeka) { poAlarmieCzeka.then(updateAlarmMood); return; }
  if (IS_APP && torTematow() === "pow" && !standalone && !granicePowiatow && Powiaty) {
    if (!alarmCzekaNaGranice) {
      alarmCzekaNaGranice = true;
      const dalej = () => { alarmCzekaNaGranice = false; ocenAlarmu(); };
      wczytajGranicePowiatow().then(dalej, dalej);
    }
    return;
  }
  ocenAlarmu();
}
function ocenAlarmu() {
  const powList = powiatyWStanie();
  if (powList) return updateAlarmMoodPowiaty(powList);
  const voivs = state?.fusion?.voivodeships || {};
  const mine = myVoiv();
  // Liczą się WSZYSTKIE obserwowane województwa (audyt B1: alarm dla rodziców
  // w innym województwie nie grał, gdy aplikacja była otwarta). Bez zapisanych
  // miejsc — najwyższy poziom w kraju, jak dotąd.
  const watched = (Places?.observedVoivodeships(savedPlaces) || []).filter(v => voivs[v]);
  const pool = watched.length ? watched : (mine && voivs[mine] ? [mine] : Object.keys(voivs));
  const order = ["none", "elevated", "high"];
  const level = pool.reduce((best, v) =>
    order.indexOf(alarmLevel(voivs[v])) > order.indexOf(best) ? alarmLevel(voivs[v]) : best, "none");
  if (order.indexOf(level) > order.indexOf(lastMood) && !alertsOff()) {
    if (level === "high") {
      const voiv = mine && pool.includes(mine) && alarmLevel(voivs[mine]) === "high" ? mine
        : pool.find(v => alarmLevel(voivs[v]) === "high");
      if (potwierdzonyNatywnie()) { /* człowiek już go wyciszył */ }
      else if (czerwonyTryb() === "zwykle") czerwonyZwykly(voiv, voivs[voiv]?.score?.toFixed(1));
      else showAlarm(voiv, voivs[voiv]);   // ciągła syrena + popup do potwierdzenia
      // ostrzeżenie o nieoficjalnym źródle musi wrócić, gdy robi się poważnie
      document.getElementById("disclaimer").classList.remove("hidden");
    } else if (level === "elevated") {
      chimeOnce();
      /* Żółty poziom nie otwiera ekranu alarmu. Widać go na karcie i banerze,
         ale czytnik ekranu nie ogłaszał zmiany — osoba niewidoma słyszała tylko
         krótki sygnał, bez informacji, co i gdzie. Teraz czytnik przerywa
         i mówi, co i gdzie. (To pomoc dla niewidomych; osoba głucha widziała
         te sygnały od zawsze, a mowa czytnika i tak jej nie dotyczy.) */
      const voiv = pool.find(v => alarmLevel(voivs[v]) === "elevated");
      powiedz(a11yAlert, UI.t(
        `Uwaga: podniesiony poziom zagrożenia, ${voiv ? UI.voiv(voiv) : ""}.`,
        `Attention: raised threat level, ${voiv ? UI.voiv(voiv) : ""}.`,
        `Увага: підвищений рівень загрози, ${voiv ? UI.voiv(voiv) : ""}.`));
    }
  } else if (level === "none" && lastMood !== "none" && !alertsOff()) {
    /* Spadek poziomu to NIE to samo co oficjalne odwołanie alarmu przez RCB —
       tu po prostu wygasły nasze sygnały. Mówimy dokładnie to i nic więcej,
       żeby nikt nie wyszedł ze schronienia na podstawie naszego wyliczenia. */
    powiedz(a11yAlert, UI.t(
      "Poziom zagrożenia wrócił do zwykłego. To nie jest oficjalne odwołanie alarmu.",
      "The threat level is back to normal. This is not an official all-clear.",
      "Рівень загрози повернувся до звичайного. Це не офіційне скасування тривоги."));
  }
  lastMood = level;
}

let lastChimeAt = 0;
function chimeOnce() {
  if (Date.now() - lastChimeAt < 20000) return;   // push i stan mogą przyjść razem
  lastChimeAt = Date.now();
  attentionChime();
}

/* Push przekazany przez warstwę natywną, gdy aplikacja jest na wierzchu (audyt B1).
   Deduplikacja po event_id: ten sam alarm może przyjść pushem i stanem z serwera. */
const fcmSeen = new Set();
function onForegroundPush(d) {
  if (!d || !d.voiv || !d.level || alertsOff()) return;
  const powiatowy = d.typ === "pow";
  // Zgłoszenie #15 (21.10.2026): push z tematu, który został na serwerach Google po
  // zmianie miejsc, nie może zawyć dla województwa spoza obserwowanych. Natywna część
  // odrzuca go wcześniej (BackgroundPlugin.obserwowane) — to drugie zabezpieczenie.
  // Etap 3: alarm powiatowy — powiat spoza zapisanych miejsc (powiaty.js).
  if (powiatowy) {
    const obsPow = powiatyDoTematow();
    if (obsPow.length && !obsPow.includes(d.pow)) return;
  } else {
    const obserwowane = Places?.observedVoivodeships?.(savedPlaces) || [];
    if (obserwowane.length && !obserwowane.includes(d.voiv)) return;
  }
  const id = d.event_id || `${d.voiv}|${d.level}|${d.sent_at || ""}`;
  if (fcmSeen.has(id)) return;
  fcmSeen.add(id);
  const score = parseFloat(d.score) || 0;
  const st = state?.fusion?.voivodeships?.[d.voiv];
  // „Lublin, woj. lubelskie” — po polsku z serwera; tłumaczymy tylko słowo „woj.”
  const gdzie = powiatowy && d.pow
    ? `${nazwaPowiatu(d.pow)}, ${UI.t("woj.", "province", "воєв.")} ${UI.voiv(d.voiv)}` : "";
  /* Kolejne miejsce tego samego zdarzenia (warstwa natywna łączy po kluczu zdarzenia):
     bez syreny i bez dźwięku, sam pasek — alarm już dzwonił. */
  if (d._dolacz === "1") {
    toast(`${d.level === "high" ? "🔴" : "⚠️"} <b>${UI.t("Także", "Also", "Також")}</b>: ${esc(gdzie || UI.voiv(d.voiv))}`
      + ` (${pktTxt(score)} ${UI.t("pkt", "pts", "бал.")})`, 9000);
    return;
  }
  if (d.level === "high" && czerwonyTryb() === "zwykle") {
    czerwonyZwykly(d.voiv, score, gdzie);
    document.getElementById("disclaimer").classList.remove("hidden");
  } else if (d.level === "high") {
    showAlarm(d.voiv, st && alarmLevel(st) === "high" ? { ...st, ...(powiatowy ? { score } : {}) }
      : { score, signals: [], reasonsText: [d.headline, d.reasons].filter(Boolean).join("\n") }, gdzie,
      powiatowy && d.pow ? d.pow : null);
    document.getElementById("disclaimer").classList.remove("hidden");
  } else {
    chimeOnce();
    toast(`⚠️ <b>${UI.t("Podwyższona uwaga", "Heightened attention", "Підвищена увага")}</b>: `
      + `${gdzie ? esc(gdzie) : `${UI.t("woj.", "province", "воєв.")} ${esc(UI.voiv(d.voiv))}`} (${pktTxt(score)} ${UI.t("pkt", "pts", "бал.")})`, 9000);
  }
}

/* Najbliższy obiekt i czas dolotu do województwa alarmu (audyt C11). */
function najblizszyObiekt(voiv) {
  let best = null;
  for (const t of state?.neptun?.threats || []) {
    if (t.lat == null || isApproxPosition(t) || !t.pl_assessment?.toward_pl) continue;
    const km = distToVoivKm(t.lat, t.lon, voiv);
    if (km == null || (best && km >= best.km)) continue;
    best = { t, km };
  }
  if (!best) return null;
  const v = best.t.pl_assessment?.heading_known === false ? null
    : (best.t.velocity?.speedKmh ?? trackSpeed(best.t));
  return {
    what: UI.type(best.t.type, (TYPE_META[best.t.type] || TYPE_META.unknown).label),
    km: Math.round(best.km),
    eta: v ? etaMin(best.km, v) : null,
  };
}
function nearestThreatLine(voiv) {
  const n = najblizszyObiekt(voiv);
  if (!n) return "";
  return `${UI.t("Najbliżej", "Nearest", "Найближче")}: <b>${esc(n.what)}</b> · ${n.km} km`
    + (n.eta != null ? ` · ${UI.t("ok.", "about", "бл.")} ${etaTxt(n.eta)}` : "");
}

/* ── Sytuacja jednym zdaniem — dla czytnika ekranu zamiast mapy ─────────────
   Obiecane publicznie w opisie 1.7.81. Mapa dla osoby niewidomej jest pustym
   obrazkiem: czytnik słyszał zmianę poziomu (pole `assertive`), ale nie miał
   jak sprawdzić, jak jest TERAZ. Niewidoczny nagłówek przed mapą mówi to jednym
   zdaniem: obserwowane województwa (jak alarm w updateAlarmMood), a bez nich
   województwa z sygnałami w kraju; poziom ALARMU, nie kolor mapy; najbliższy
   obiekt i godzina danych. Nie jest polem `aria-live` — nie przerywa co kilka
   sekund, czytnik czyta go, gdy człowiek do niego dojdzie (nagłówek: skok
   „następny nagłówek"). Osobna funkcja bez DOM, żeby test mógł ją uruchomić. */
function opisSytuacji(voivs, obserwowane, najblizszy, godzina, licznik = "") {
  const order = ["none", "elevated", "high"];
  const nazwa = { none: UI.t("brak sygnałów", "no signals", "немає сигналів"),
                  elevated: UI.t("podwyższona uwaga", "heightened attention", "підвищена увага"),
                  high: UI.t("wysoki priorytet", "high priority", "високий пріоритет") };
  const liczba = (x) => UI.t(x.toFixed(1).replace(".", ","), x.toFixed(1), x.toFixed(1).replace(".", ","));
  const poziom = (v) => alarmLevel(voivs[v]);
  const wazniejsze = (a, b) => order.indexOf(poziom(b)) - order.indexOf(poziom(a))
    || (voivs[b]?.score || 0) - (voivs[a]?.score || 0);
  const start = `${UI.t("Sytuacja o", "Situation at", "Ситуація о")} ${godzina}: `;
  const koniec = (licznik ? " " + licznik : "") + " " + UI.t("Strażnik to źródło nieoficjalne — kieruj się syrenami i komunikatami RCB.",
    "Strażnik is an unofficial source — follow sirens and RCB alerts.",
    "Strażnik — неофіційне джерело, орієнтуйтеся на сирени та повідомлення RCB.");
  let lista = (obserwowane || []).filter(v => voivs[v]);
  if (!lista.length) {
    lista = Object.keys(voivs).filter(v => poziom(v) !== "none").sort(wazniejsze).slice(0, 3);
    if (!lista.length)
      return start + UI.t("w całym kraju brak sygnałów.", "no signals anywhere in Poland.",
        "по всій Польщі сигналів немає.") + koniec;
  }
  const czesci = lista.map(v => {
    const lv = poziom(v);
    return `${UI.t("woj.", "", "воєв.")} ${UI.voiv(v)} — ${nazwa[lv]}`
      + (lv !== "none" ? `, ${liczba(voivs[v]?.score || 0)} ${UI.t("pkt", "pts", "бал.")}` : "");
  });
  let zdanie = start + czesci.join("; ") + ".";
  const glowne = [...lista].sort(wazniejsze)[0];
  const n = poziom(glowne) !== "none" ? najblizszy(glowne) : null;
  if (n) zdanie += ` ${UI.t("Najbliżej", "Nearest", "Найближче")}: ${n.what}, ${n.km} km`
    + (n.eta != null ? `, ${UI.t("około", "about", "близько")} ${n.eta < 1 ? 1 : n.eta} min` : "") + ".";
  return zdanie.replace(/ {2,}/g, " ") + koniec;
}
function odswiezOpisSytuacji() {
  const sytuacjaEl = document.getElementById("sytuacja");
  if (!sytuacjaEl) return;
  const voivs = state?.fusion?.voivodeships || {};
  const mine = myVoiv();
  const watched = Places?.observedVoivodeships(savedPlaces) || [];
  const godzina = new Date(threatsReceivedAt || Date.now())
    .toLocaleTimeString(UI.t("pl-PL", "en-GB", "uk-UA"), { hour: "2-digit", minute: "2-digit" });
  sytuacjaEl.textContent = opisSytuacji(voivs, watched.length ? watched : (mine ? [mine] : []),
    najblizszyObiekt, godzina, licznikZdanie(licznikZObiektow(state?.neptun?.threats)));
}

/* ── pełnoekranowy alarm z ręcznym potwierdzeniem ────────────────────────── */
const alarmOverlay = document.getElementById("alarm-overlay");

/* ── Czytnik ekranu ────────────────────────────────────────────────────────
   Dwa niewidoczne pola z `aria-live` w index.html. Wpisanie do nich tekstu
   każe czytnikowi go przeczytać. Ten sam tekst dwa razy pod rząd zostałby
   pominięty (czytnik widzi niezmienioną treść), dlatego najpierw czyścimy. */
const a11yAlert = document.getElementById("a11y-alert");
const a11yInfo = document.getElementById("a11y-info");
function powiedz(el, tekst) {
  if (!el || !tekst) return;
  el.textContent = "";
  setTimeout(() => { el.textContent = tekst; }, 60);
}

/* Fokus przy ekranie alarmu. Bez tego czytnik zostaje tam, gdzie był przed
   alarmem — czyli na mapie pod spodem, której i tak nie widać. */
let fokusPrzedAlarmem = null;
function alarmFokus() {
  fokusPrzedAlarmem = document.activeElement;
  alarmOverlay.querySelector(".alarm-box")?.focus();
}
function alarmFokusPowrot() {
  if (fokusPrzedAlarmem && document.contains(fokusPrzedAlarmem)) {
    try { fokusPrzedAlarmem.focus(); } catch {}
  }
  fokusPrzedAlarmem = null;
}
/* Dopóki alarm jest na wierzchu, Tab krąży po jego przyciskach i nie schodzi
   na zasłoniętą mapę. Inaczej człowiek obsługujący telefon klawiaturą albo
   przełącznikiem „wypada" z alarmu w nic. */
document.addEventListener("keydown", e => {
  if (e.key !== "Tab" || alarmOverlay.classList.contains("hidden")) return;
  const pola = [...alarmOverlay.querySelectorAll("button, [href], [tabindex]:not([tabindex='-1'])")]
    .filter(el => !el.disabled && el.offsetParent !== null);
  if (!pola.length) return;
  const pierwszy = pola[0], ostatni = pola[pola.length - 1];
  if (e.shiftKey && document.activeElement === pierwszy) { e.preventDefault(); ostatni.focus(); }
  else if (!e.shiftKey && document.activeElement === ostatni) { e.preventDefault(); pierwszy.focus(); }
});

/* Ekran alarmu musi leżeć NA WIERZCHU. Okno otwarte przez showModal() trafia do
   warstwy nad całą stroną, więc alarm przy otwartych Ustawieniach leżał POD
   oknem: syrena grała, a „POTWIERDZAM” było nie do dotknięcia (przegląd UI
   14.10.2026). Otwarta karta obiektu ma z-index 1200 i też go zasłaniała. */
function zdejmijZasloneAlarmu() {
  document.querySelectorAll("dialog[open]").forEach(d => { try { d.close(); } catch {} });
  hideCard();
}
/* To samo w drugą stronę: dopóki alarm jest na ekranie, żadne okno nie wchodzi
   nad niego. Okno otwierane po zamknięciu poprzedniego (ciąg okien powitania,
   prośby o zgody) przepada — wróci przy następnym uruchomieniu. */
const pokazOknoModalnie = HTMLDialogElement.prototype.showModal;
HTMLDialogElement.prototype.showModal = function () {
  if (!alarmOverlay.classList.contains("hidden")) return;
  return pokazOknoModalnie.call(this);
};

/* Zapisane miejsca, których dotyczy alarm (po powiecie, a bez niego po województwie),
   i stan pozostałych miejsc z alarmami — do nagłówka i przycisków ekranu alarmu. */
function miejscaAlarmu(voiv, terc) {
  const pw = state?.fusion?.powiaty || {};
  const vs = state?.fusion?.voivodeships || {};
  const tor = torTematow() === "pow" && !standalone && granicePowiatow && Powiaty;
  const trafione = [], pozostale = [];
  for (const pl of savedPlaces || []) {
    if (!pl?.alerts) continue;
    const pow = tor ? Powiaty.powiatMiejsca(granicePowiatow, pl).powiaty : [];
    const tutaj = terc ? pow.includes(terc) : pl.region === voiv;
    if (tutaj) { trafione.push(pl); continue; }
    const lv = pow.length
      ? pow.reduce((b, t) => ORDER_POZIOMOW.indexOf(pw[t]?.level || "none") > ORDER_POZIOMOW.indexOf(b) ? pw[t].level : b, "none")
      : alarmLevel(vs[pl.region] || {}) || "none";
    pozostale.push({ pl, level: lv });
  }
  return { trafione, pozostale };
}
let alarmMiejsce = null;          // zapisane miejsce z dokładną lokalizacją, którego dotyczy alarm
function pokazMiejscaAlarmu(voiv, terc) {
  const el = document.getElementById("alarm-miejsca");
  const { trafione, pozostale } = miejscaAlarmu(voiv, terc);
  alarmMiejsce = trafione.find(pl => pl.precision === "gps" && pl.gps) || null;
  if (!el) return;
  const opis = { none: UI.t("bez alarmu", "no alert", "без тривоги"),
                 elevated: UI.t("podwyższona uwaga", "heightened attention", "підвищена увага"),
                 high: UI.t("wysoki priorytet", "high priority", "високий пріоритет") };
  const linie = [];
  if (trafione.length)
    linie.push(`${UI.t("Twoje miejsce:", "Your place:", "Ваше місце:")} <b>${trafione.map(pl => esc(pl.name)).join(", ")}</b>`);
  if (pozostale.length)
    linie.push(pozostale.slice(0, 3).map(({ pl, level }) => `${esc(pl.name)}: ${opis[level] || opis.none}`).join(" · "));
  el.innerHTML = linie.map(l => `<div>${l}</div>`).join("");
  el.hidden = !linie.length;
}

/* `potwierdzony`: alarm wyciszony już na ekranie natywnym — bez syreny, od razu wybór. */
function showAlarm(voiv, st, gdzie = "", terc = null, potwierdzony = false) {
  if (!voiv || !st) return;
  zdejmijZasloneAlarmu();
  pokazMiejscaAlarmu(voiv, terc);
  // etap 3: alarm powiatowy — „Lublin, woj. lubelskie”
  document.getElementById("alarm-voiv").textContent = gdzie || ((UI.t("woj. ", "province ", "воєв. ")) + UI.voiv(voiv));
  const oknoMin = state?.fusion?.window_min ?? 60;
  // po ukraińsku „хв”, nie „min” (zrzuty 1.8.00); bez spacji na końcu w PL i UK
  document.getElementById("alarm-score").textContent = `${pktTxt(st.score)} ` +
    UI.t(`pkt w oknie ${oknoMin} min`, `pts in a ${oknoMin} min window`, `балів у вікні ${oknoMin} хв`);
  /* Najwyżej ALARM_POWODY_MAX powodów (21.10.2026, user): przy pięciu lista spychała
     przyciski pod krawędź ekranu. Resztę pokazuje panel — mówimy o tym wprost. */
  const wszystkie = (st.signals || []).filter(s => (s.counted_points ?? s.points ?? 0) > 0).length
    || (st.reasonsText ? st.reasonsText.split("\n").filter(Boolean).length : 0);
  document.getElementById("alarm-signals").innerHTML =
    sigList(st.signals, ALARM_POWODY_MAX)
    || (st.reasonsText ? st.reasonsText.split("\n").filter(Boolean).slice(0, ALARM_POWODY_MAX)
          .map(r => `<div>${esc(r)}</div>`).join("") : "");
  const wiecej = document.getElementById("alarm-wiecej");
  if (wiecej) {
    wiecej.hidden = wszystkie <= ALARM_POWODY_MAX;
    wiecej.textContent = UI.t("Pełna lista sygnałów w panelu", "The full list of signals is in the panel", "Повний список сигналів — на панелі");
  }
  const near = document.getElementById("alarm-nearest");
  if (near) { const html = nearestThreatLine(voiv); near.innerHTML = html; near.hidden = !html; }
  const todo = document.getElementById("alarm-todo");
  if (todo) todo.textContent = UI.t("Co zrobić: przejdź do miejsca schronienia albo pomieszczenia bez okien i śledź komunikaty RCB.", "What to do: go to a place of shelter or a room without windows and follow RCB messages.", "Що робити: перейдіть в укриття або в кімнату без вікон і стежте за повідомленнями RCB.");
  document.getElementById("alarm-time").textContent =
    (UI.t("alarm o ", "alert at ", "тривога о ")) + new Date().toLocaleTimeString(UI.t("pl-PL", "en-GB", "uk-UA"));
  alarmWyborReset();
  alarmOverlay.classList.remove("hidden");
  alarmFokus();                // czytnik przechodzi na treść alarmu, nie na mapę pod spodem
  if (potwierdzony) { przygotujGrote(); alarmAck.onclick(); return; }
  airRaidSiren(true);          // ciągła — milknie po potwierdzeniu albo po ALARM_MAX_MIN
  latarkaAlarmu(true);
  ustawLimitAlarmu();
  przygotujGrote();            // tylko wczytanie w tle; ekranu nie przejmuje
}

/* Limit czerwonego alarmu (21.10.2026, user: bateria, grzanie telefonu i ekranu).
   Po ALARM_MAX_MIN minutach od pokazania alarmu syrena, wibracja i miganie gasną
   same; ekran zostaje — z dopiskiem i przyciskami — żeby było widać, co się stało.
   Ten sam limit ma natywny ekran Androida (AlarmActivity.ALARM_MAX_MS) i powiadomienie
   (Alarms: setTimeoutAfter + wyciszenie). Pilnuje scripts/test_alarm_limit.cjs. */
const ALARM_MAX_MIN = 15, ALARM_POWODY_MAX = 3;
let alarmLimitTimer = null;
function ustawLimitAlarmu() {
  zdejmijLimitAlarmu();
  alarmOverlay.classList.remove("wyciszony");
  const auto = document.getElementById("alarm-auto");
  if (auto) auto.hidden = true;
  alarmLimitTimer = setTimeout(wyciszAlarmPoLimicie, ALARM_MAX_MIN * 60000);
}
function zdejmijLimitAlarmu() {
  if (alarmLimitTimer) { clearTimeout(alarmLimitTimer); alarmLimitTimer = null; }
}
function wyciszAlarmPoLimicie() {
  alarmLimitTimer = null;
  if (alarmOverlay.classList.contains("hidden")) return;
  stopSiren();
  alarmOverlay.classList.add("wyciszony");        // bez migania (style.css)
  const auto = document.getElementById("alarm-auto");
  if (auto) {
    auto.textContent = UI.t(`Wyciszono automatycznie po ${ALARM_MAX_MIN} min`,
      `Silenced automatically after ${ALARM_MAX_MIN} min`, `Автоматично вимкнено через ${ALARM_MAX_MIN} хв`);
    auto.hidden = false;
  }
}

/* Po potwierdzeniu alarmu: wybór zamiast natychmiastowego zamknięcia ekranu.
   Decyzja usera 20.09.2026 — aplikacja NIGDY sama nie przejmuje ekranu Grotą:
   człowiek patrzy właśnie na zagrożenie i sam wybiera, dokąd dalej. Przycisk
   schronienia jest tylko w aplikacji (klasa app-only), na stronie go nie ma. */
const alarmAck = document.getElementById("alarm-ack");
const alarmWybor = document.getElementById("alarm-choices");
function alarmWyborReset() {
  alarmAck.hidden = false;
  if (alarmWybor) alarmWybor.hidden = true;
  const t = (id, pl, en, uk) => { const el = document.getElementById(id); if (el) el.lastChild.textContent = UI.t(pl, en, uk); };
  const inne = document.getElementById("alarm-grota-inne");
  if (alarmMiejsce) {
    const n = alarmMiejsce.name;
    t("alarm-grota", `Jestem tu (${n}) — gdzie się schronić`, `I'm here (${n}) — where to shelter`, `Я тут (${n}) — де сховатися`);
    if (inne) { inne.textContent = UI.t("Jestem gdzie indziej", "I'm somewhere else", "Я в іншому місці"); inne.hidden = false; }
  } else {
    t("alarm-grota", "Gdzie się schronić", "Where to shelter", "Де сховатися");
    if (inne) inne.hidden = true;
  }
  t("alarm-map", "Obserwuj mapę", "Watch the map", "Спостерігати за мапою");
  // Trzeci język był pominięty i po ukraińsku ten przycisk był po angielsku.
  t("alarm-safe", "Jestem w bezpiecznym miejscu", "I'm in a safe place", "Я в безпечному місці");
}
function zamknijAlarm() {
  alarmOverlay.classList.add("hidden");
  alarmOverlay.classList.remove("wyciszony");
  zdejmijLimitAlarmu();
  alarmWyborReset();
  alarmFokusPowrot();          // fokus wraca tam, gdzie był przed alarmem
}
alarmAck.onclick = () => {
  stopSiren();
  zdejmijLimitAlarmu();
  alarmOverlay.classList.add("wyciszony");       // potwierdzony — ekran przestaje migać
  if (!alarmWybor) { zamknijAlarm(); setPanel(true); return; }
  alarmAck.hidden = true;
  alarmWybor.hidden = false;
  // Schowany przycisk miał fokus — bez tego fokus spadał na <body>, a Tab
  // wychodził z alarmu na zasłoniętą mapę.
  [...alarmWybor.querySelectorAll("button")].find(b => b.offsetParent !== null)?.focus();
};
document.getElementById("alarm-map")?.addEventListener("click", () => {
  zamknijAlarm();
  setPanel(false);             // sama mapa, bez panelu na wierzchu
});
document.getElementById("alarm-safe")?.addEventListener("click", zamknijAlarm);
/* Z alarmu od razu TERAZ (decyzja usera 22.09.2026). Od 12.12.2026 bez automatycznego GPS:
   „Jestem tu (…)” szuka od zapisanego miejsca, którego dotyczy alarm; w każdym innym
   przypadku GROTA pokazuje wybór — GPS, adres albo miejsce — i liczy czas dla tego miejsca. */
document.getElementById("alarm-grota")?.addEventListener("click", () => {
  const pl = alarmMiejsce;
  zamknijAlarm();
  otworzGrote(pl ? { zakladka: "teraz", pozycja: { lat: pl.gps.lat, lon: pl.gps.lon, acc: pl.gps.accuracy, label: pl.name } }
                 : { zakladka: "teraz", bezGps: true });
});
document.getElementById("alarm-grota-inne")?.addEventListener("click", () => {
  zamknijAlarm();
  otworzGrote({ zakladka: "teraz", bezGps: true });
});

/* Android: wybór z natywnego ekranu alarmu (PoAlarmie.java) — „Gdzie się schronić”,
   „Obserwuj mapę”, „Otwórz mapę i szczegóły”. Odbiera się raz. */
async function odbierzPoAlarmie() {
  if (!IS_APP || IS_IOS) return;
  const d = await BG()?.poAlarmie?.();
  if (!d?.cel) return;
  const wiek = Date.now() - Number(d.kiedy);
  if (!(wiek >= 0 && wiek < PO_ALARMIE_CISZA_MS)) return;
  // test z ustawień nie może uciszyć prawdziwego alarmu, który trwa w tym samym czasie
  if (!d.test) {
    poAlarmieDo = Number(d.kiedy) + PO_ALARMIE_CISZA_MS;
    if (!alarmOverlay.classList.contains("hidden")) { stopSiren(); zamknijAlarm(); }
  }
  przejdzPoAlarmie(d).catch(e => console.warn("po alarmie:", e));
}
async function przejdzPoAlarmie(d) {
  if (d.cel !== "grota") { ukryjGrote(); setPanel(d.cel === "szczegoly"); return; }
  if (grotaWylaczona()) { setPanel(false); return; }
  przygotujGrote();
  /* „Jestem tu (Dom)” wymaga stanu z serwera i granic powiatów. Czekamy krótko; bez nich
     GROTA sama pyta o pozycję — nigdy nie zgadujemy, gdzie jest człowiek (12.12.2026). */
  const koniec = Date.now() + 4000;
  if (d.pow && !granicePowiatow && Powiaty) wczytajGranicePowiatow().catch(() => {});
  while (Date.now() < koniec && (!state?.fusion || (d.pow && Powiaty && !granicePowiatow)))
    await new Promise(r => setTimeout(r, 100));
  if (!alarmOverlay.classList.contains("hidden")) return;      // przyszedł nowy alarm
  const f = state?.fusion;
  const zGps = f && miejscaAlarmu(d.voiv, d.pow || null).trafione.some(pl => pl.precision === "gps" && pl.gps);
  if (!zGps) return otworzGrote({ zakladka: "teraz", bezGps: true });
  const st = f.voivodeships?.[d.voiv] || { score: 0, signals: [] };
  const pow = d.pow ? f.powiaty?.[d.pow] : null;
  const gdzie = d.pow ? `${nazwaPowiatu(d.pow)}, ${UI.t("woj.", "province", "воєв.")} ${UI.voiv(d.voiv)}` : "";
  // punkty zdążyły spaść? Nad „WYSOKIM PRIORYTETEM” stoją te z chwili alarmu, nie bieżące
  const teraz = d.pow ? (pow?.level === "high" ? pow.score : null) : (alarmLevel(st) === "high" ? st.score : null);
  showAlarm(d.voiv, { ...st, score: teraz ?? (Number(d.score) || st.score || 0) }, gdzie, d.pow || null, true);
}

let audioCtx = null;
function ctx() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === "suspended") audioCtx.resume();
  return audioCtx;
}

/* żółty poziom — wyrazisty dwutonowy sygnał uwagi (jak gong ostrzegawczy):
   dwa naprzemienne tony w trzech powtórzeniach, słyszalne, ale bez charakteru alarmu.

   Wzmocnienie 0,20 zamiast dawnego 0,55. Pomiar z 24.09.2026: przy 0,55 sygnał
   uwagi miał −5,8 dBFS RMS, a syrena alarmu −10,1 — czyli ŻÓŁTY BYŁ O 4 dB
   GŁOŚNIEJSZY OD CZERWONEGO, choć w otwartej aplikacji oba grają na tym samym
   strumieniu multimediów. Fala prostokątna 740/988 Hz trafia przy tym harmonicznymi
   w najczulszy zakres słuchu, więc różnica była słyszalnie jeszcze większa.
   0,20 stawia żółty ok. 4,5 dB POD syreną. Pilnuje tego scripts/test_glosnosc_alarmow.cjs.
   Poziomy plików dla powiadomień są inne i celowo — patrz scripts/build_sounds.py. */
const CHIME_GAIN = 0.20, CHIME_OCTAVE_MIX = 0.35;
/* Trzy stopnie z ustawień: „ciszej" to −10 dB (tyle samo, co cichszy kanał
   powiadomień), „bez dźwięku" zostawia sam baner i wibrację. */
const CHIME_LEVELS = { normal: 1, quiet: 0.32, silent: 0 };
/* Wibracja alfabetem Morse'a (decyzja usera 10.10.2026): żółty „U U” (· · —),
   czerwony „A A A” (· —), kropka 150/200 ms, kreska ×3. Te same wzory mają
   kanały Androida (Alarms.WZOR_U / WZOR_A) i sw.js — pilnuje tego
   scripts/test_wibracje_morse.cjs. navigator.vibrate zaczyna od wibracji,
   więc bez wiodącego zera z tablic Androida. */
const WIBRACJA_U = [150, 150, 150, 150, 450, 450, 150, 150, 150, 150, 450];
const WIBRACJA_A = [200, 200, 600, 600, 200, 200, 600, 600, 200, 200, 600];
/* Pełny alarm powtarza „A A A” z przerwą słowa (1400 ms), jak ekran natywny. */
const WIBRACJA_A_CO_MS = WIBRACJA_A.reduce((a, b) => a + b, 0) + 1400;
function zawibruj(wzor) { try { if (navigator.vibrate) navigator.vibrate(wzor); } catch {} }
function chimeLevel() {
  try {
    const v = localStorage.getItem("straznik_zolty_poziom");
    if (v && Object.prototype.hasOwnProperty.call(CHIME_LEVELS, v)) return v;
  } catch {}
  return "normal";
}
function attentionChime() {
  try {
    // w godzinach ciszy bez dźwięku, jak kanał żółtego (Alarms.yellowLevelNow)
    const mnoznik = CHIME_LEVELS[godzinyCiszyTeraz() ? "silent" : chimeLevel()];
    zawibruj(WIBRACJA_U);   // także z dźwiękiem: osoba głucha przy otwartej aplikacji
    if (!mnoznik) return;
    const szczyt = CHIME_GAIN * mnoznik;
    const c = ctx(), t0 = c.currentTime;
    const SEQ = [740, 988, 740, 988, 740, 988];   // fis2 ↔ h2
    const DUR = 0.34, GAP = 0.06;
    SEQ.forEach((f, i) => {
      const s = t0 + i * (DUR + GAP);
      const o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain();
      o.type = "square"; o2.type = "sine";
      o.frequency.value = f; o2.frequency.value = f * 2;   // oktawa dla ostrości
      const g2 = c.createGain(); g2.gain.value = CHIME_OCTAVE_MIX;
      o.connect(g); o2.connect(g2); g2.connect(g); g.connect(c.destination);
      g.gain.setValueAtTime(0.0001, s);
      g.gain.exponentialRampToValueAtTime(szczyt, s + 0.015);
      g.gain.setValueAtTime(szczyt, s + DUR - 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, s + DUR);
      o.start(s); o.stop(s + DUR); o2.start(s); o2.stop(s + DUR);
    });
    if (navigator.vibrate) navigator.vibrate([220, 120, 220]);
  } catch {}
}

/* czerwony poziom — CIĄGŁA syrena alarmu powietrznego (modulacja 380↔860 Hz).
   Gra do momentu ręcznego potwierdzenia przez użytkownika (stopSiren()),
   tak jak prawdziwy sygnał „ogłoszenie alarmu" nie milknie sam z siebie. */
let sirenNodes = null, sirenTimer = null, vibrateTimer = null;
const SIREN_UP = 2.0, SIREN_DOWN = 2.0, SIREN_LO = 380, SIREN_HI = 860;
// 0,62 daje −10,1 dBFS RMS. Sygnał uwagi stoi wyraźnie niżej (CHIME_GAIN) —
// odwrotna kolejność była błędem wykrytym pomiarem 24.09.2026. Czerwonego nie
// ściszamy; hierarchię pilnuje scripts/test_glosnosc_alarmow.cjs.
const SIREN_GAIN = 0.62;

function scheduleSirenSweeps(o, fromTime, cycles) {
  for (let i = 0; i < cycles; i++) {
    const s = fromTime + i * (SIREN_UP + SIREN_DOWN);
    o.frequency.exponentialRampToValueAtTime(SIREN_HI, s + SIREN_UP);
    o.frequency.exponentialRampToValueAtTime(SIREN_LO, s + SIREN_UP + SIREN_DOWN);
  }
  return fromTime + cycles * (SIREN_UP + SIREN_DOWN);
}

/* iPhone wycisza dźwięk WebView przełącznikiem dzwonka, bo domyślna kategoria sesji
   audio to soloAmbient — przy wyciszonym telefonie milczały także testy syreny
   i alarm przy otwartej aplikacji (zgłoszenie czytelnika, iOS 26.7, 23.09.2026).
   Na czas syreny prosimy natywną część o kategorię playback i zwalniamy ją po
   wyciszeniu; żółty sygnał uwagi celowo zostaje przy domyślnej, żeby nie przebijał
   wyciszenia i nie przerywał muzyki bez powodu. Android i przeglądarka: bez efektu.
   Dźwięku samego powiadomienia push to nie zmienia — na to trzeba Critical Alerts. */
function sesjaAudioAlarmu(wlacz) {
  if (!IS_IOS) return;
  try { BG()?.dzwiekAlarmu?.({ wlacz }); } catch {}
}

/* NIE DA SIĘ sprawdzić z góry, czy część natywna ma `dzwiekAlarmu`, a więc nie
   da się tu postawić zabezpieczenia „jak nie ma natywnej, zagraj z Web Audio".
   Capacitor 8 podstawia pod `Plugins.StraznikBackground` proxy, którego handler
   `get` zwraca `createPluginMethodWrapper(prop)` dla DOWOLNEJ nazwy
   (@capacitor/core 8.4.2, dist/index.cjs.js ~l. 161), więc
   `typeof BG().dzwiekAlarmu === "function"` jest prawdą także wtedy, gdy metody
   natywnie nie ma — wywołanie kończy się dopiero odrzuconą obietnicą.
   Próbowaliśmy takiego strażnika 24.09.2026 i był martwy; nie dokładaj go
   ponownie. Jedyny wiarygodny sygnał to WYNIK wywołania (odrzucenie albo
   `gra: false` przy `wlacz: true`) — zrobienie z tego awaryjnego powrotu do
   Web Audio wymaga przebudowy `airRaidSiren` na tor asynchroniczny i testu na
   urządzeniu, więc nie robimy tego przy okazji wydania.
   Ryzyko realne tylko wtedy, gdy ktoś zbuduje iOS z tym frontendem, a bez
   metody natywnej — wtedy alarm w aplikacji byłby BEZ DŹWIĘKU. Warunek do
   sprawdzenia po stronie sesji iOS przed każdym zgłoszeniem do Apple. */

/* Czerwony alarm „tylko wibracja” (Android, prośba czytelnika 29.09.2026).
   Stan trzymamy lokalnie, bo syrenę w OTWARTEJ aplikacji gra strona, a nie
   warstwa natywna — samo przestawienie kanału powiadomień by jej nie wyciszyło.
   Wartość przychodzi z natywnego status() i jest tam zapisywana na stałe. */
function czerwonyBezSyreny() {
  // Przełącznik istnieje WYŁĄCZNIE na Androidzie: iOS nie pozwala wyciszyć
  // pojedynczego rodzaju powiadomienia, więc cisza w otwartej aplikacji przy
  // wyjącym pushu byłaby myląca. Dzięki temu zachowanie na iPhonie jest tu
  // nietknięte, co sprawdzają scripts/test_ios_wspolne.cjs i test_syrena_ios.cjs.
  // Godziny ciszy liczą się tak samo jak w Alarms.redModeNow.
  return czerwonyTrybTeraz() !== "syrena";
}
/* Godziny ciszy (13.10.2026, Android). Prawdę trzyma Alarms.java (redModeNow,
   yellowLevelNow); tu kopia dla otwartej aplikacji — syrenę i sygnał uwagi gra
   wtedy strona. Minuty od północy; od == do znaczy „nigdy”. */
const CISZA_KLUCZ = "straznik_godziny_ciszy";
const CISZA_DOMYSLNIE = { on: false, od: 22 * 60, do: 7 * 60, czerwony: "wibracja" };
function ciszaUstawienia() {
  try {
    const v = JSON.parse(localStorage.getItem(CISZA_KLUCZ) || "null");
    if (v && typeof v === "object") return {
      on: v.on === true,
      od: Number.isInteger(v.od) && v.od >= 0 && v.od < 1440 ? v.od : CISZA_DOMYSLNIE.od,
      do: Number.isInteger(v.do) && v.do >= 0 && v.do < 1440 ? v.do : CISZA_DOMYSLNIE.do,
      czerwony: v.czerwony === "syrena" ? "syrena" : "wibracja" };
  } catch {}
  return { ...CISZA_DOMYSLNIE };
}
function wOknieCiszy(od, doo, teraz) {
  if (od === doo) return false;
  return od < doo ? (teraz >= od && teraz < doo) : (teraz >= od || teraz < doo);
}
function godzinyCiszyTeraz(d = new Date()) {
  if (!IS_APP || IS_IOS) return false;
  const c = ciszaUstawienia();
  return c.on && wOknieCiszy(c.od, c.do, d.getHours() * 60 + d.getMinutes());
}
/* Tryb czerwonego obowiązujący TERAZ. Cisza nigdy nie robi alarmu głośniejszym:
   „zwykłe” i „wibracja” wybrane na stałe zostają (lustro Alarms.redModeNow). */
function czerwonyTrybTeraz() {
  const t = czerwonyTryb();
  // suwak „Głośność syreny” na 0 % = syrena milknie (lustro Alarms.redModeNow, 1.8.19)
  if (t === "syrena" && poziomSyreny() === 0) return "wibracja";
  return t === "syrena" && godzinyCiszyTeraz() && ciszaUstawienia().czerwony === "wibracja" ? "wibracja" : t;
}
/* „Głośność syreny Strażnika” 0–100 (1.8.19, Android). Prawdę trzyma Alarms.java
   (sirenLevel); tu kopia dla syreny otwartej aplikacji. Wzmocnienie jak
   GlosnoscAlarmu.wzmocnienie — kwadrat, żeby „50” brzmiało jak połowa. */
const SYRENA_POZIOM_KLUCZ = "straznik_syrena_poziom";
function poziomSyreny() {
  if (IS_IOS) return 100;
  try {
    const v = parseInt(localStorage.getItem(SYRENA_POZIOM_KLUCZ), 10);
    return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 100;
  } catch { return 100; }
}
function wzmocnienieSyreny(poziom = poziomSyreny()) {
  const x = Math.max(0, Math.min(100, poziom)) / 100;
  return x * x;
}
/* Poziom kanału banera: lustro GlosnoscAlarmu.poziomKanalu — najbliższy NIŻSZY
   (1–24 % → 25 %, cichszego pliku nie ma). */
function poziomKanaluSyreny(p) {
  if (p <= 0) return 0;
  return p >= 100 ? 100 : p >= 75 ? 75 : p >= 50 ? 50 : 25;
}
/* Tryb czerwonego z ustawień (10.10.2026): „syrena”, „wibracja” albo „zwykle”.
   Prawdę trzyma strona natywna; tu kopia dla otwartej aplikacji. Zapis sprzed
   tej zmiany (sam przełącznik ciszy) czytamy jako „wibracja”. Na iPhonie
   zawsze „syrena” — patrz wyżej. */
const TRYBY_CZERWONEGO = ["syrena", "wibracja", "zwykle"];
function czerwonyTryb() {
  if (IS_IOS) return "syrena";
  try {
    const v = localStorage.getItem("straznik_czerwony_tryb");
    if (TRYBY_CZERWONEGO.includes(v)) return v;
    return localStorage.getItem("straznik_czerwony_cisza") === "1" ? "wibracja" : "syrena";
  } catch { return "syrena"; }
}
/* Czerwony w trybie „zwykłe powiadomienie” przy otwartej aplikacji: tak samo
   jak powiadomienie przy zamkniętej — bez pełnego ekranu i syreny, ale z
   sygnałem, wibracją „A”, paskiem i komunikatem dla czytnika ekranu. */
function czerwonyZwykly(voiv, score, miejsce = "") {
  chimeOnce();
  zawibruj(WIBRACJA_A);
  const gdzie = miejsce || (voiv ? `${UI.t("woj.", "province", "воєв.")} ${UI.voiv(voiv)}` : "");
  toast(`🔴 <b>${UI.t("Wysoki priorytet", "High priority", "Високий пріоритет")}</b>: ${esc(gdzie)}`
    + (score ? ` (${pktTxt(score)} ${UI.t("pkt", "pts", "бал.")})` : ""), 15000);
  powiedz(a11yAlert, UI.t(`Wysoki priorytet zagrożenia, ${gdzie}.`,
    `High threat priority, ${gdzie}.`, `Високий пріоритет загрози, ${gdzie}.`));
}

/* Parametr mimoCiszy — przycisk „Test: syrena” to prośba „daj mi to usłyszeć”, a nie
   alarm. Bez tego wyjątku test przy włączonej ciszy nie grał nic i wyglądał na
   zepsuty. Pełny alarm i test natywny celowo ciszę SZANUJĄ: one pokazują, co
   naprawdę się stanie. */
function airRaidSiren(continuous = true, mimoCiszy = false) {
  try {
    stopSiren();
    sesjaAudioAlarmu(true);
    // Cisza zdejmuje SAM tor audio — wibracja, pełny ekran i miganie zostają,
    // dlatego nie wychodzimy z funkcji, tylko pomijamy oscylatory.
    const bezSyreny = czerwonyBezSyreny() && !mimoCiszy;
    const total = 3 * (SIREN_UP + SIREN_DOWN);
    /* Na iPhonie syrenę odtwarza CZĘŚĆ NATYWNA (24.09.2026): `dzwiekAlarmu({wlacz:true})`
       puszcza w pętli alarm_syrena.wav przez AVAudioPlayer w kategorii `playback`, co
       — inaczej niż Web Audio — przebija przełącznik wyciszenia. Strona nie tworzy tu
       wtedy własnych oscylatorów, bo przy NIEwyciszonym telefonie grałyby dwie syreny
       naraz. Prośba i pomiar od sesji iOS; wcześniejsza próba sterowania sesją audio
       z wtyczki nie działała, bo dla Web Audio w WKWebView robi to WebKit.
       Żółtego sygnału uwagi to nie dotyczy — zostaje w stronie i ma podlegać wyciszeniu. */
    let o = null, g = null, c = null, t0 = 0, until = 0, szczyt = SIREN_GAIN;
    const webAudio = !IS_IOS && !bezSyreny;   // cisza zdejmuje tor audio, nie wibrację
    if (webAudio) {
      c = ctx(); t0 = c.currentTime;
      o = c.createOscillator(); g = c.createGain();
      const filt = c.createBiquadFilter();
      filt.type = "lowpass"; filt.frequency.value = 2200;
      o.type = "sawtooth";
      o.connect(filt); filt.connect(g); g.connect(c.destination);
      o.frequency.setValueAtTime(SIREN_LO, t0);
      until = scheduleSirenSweeps(o, t0, 3);
      g.gain.setValueAtTime(0.0001, t0);
      // przycisk „Test: syrena” (mimoCiszy) gra też przy suwaku na 0 — wtedy pełną głośnością
      const poziom = mimoCiszy && poziomSyreny() === 0 ? 100 : poziomSyreny();
      szczyt = Math.max(0.0001, SIREN_GAIN * wzmocnienieSyreny(poziom));
      g.gain.exponentialRampToValueAtTime(szczyt, t0 + 0.3);
      o.start(t0);
      sirenNodes = { o, g, c };
    }

    if (continuous) {
      // dokładaj kolejne cykle, zanim zaplanowane się skończą (na iOS pętlą zajmuje
      // się strona natywna, więc nie ma czego dokładać)
      if (webAudio) {
        sirenTimer = setInterval(() => {
          if (!sirenNodes) return;
          until = scheduleSirenSweeps(o, Math.max(until, c.currentTime), 3);
        }, (SIREN_UP + SIREN_DOWN) * 2500);
      }
      if (navigator.vibrate) {
        const pulse = () => zawibruj(WIBRACJA_A);
        pulse(); vibrateTimer = setInterval(pulse, WIBRACJA_A_CO_MS);
      }
    } else {
      // tryb testowy — wycisz po trzech cyklach
      if (webAudio) {
        g.gain.setValueAtTime(szczyt, t0 + total - 0.6);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + total);
        o.stop(t0 + total + 0.1);
      }
      // Na iOS ten timeout jest JEDYNYM, co kończy test: natywna syrena gra w pętli
      // do polecenia „wyłącz", więc bez niego test nie skończyłby się sam.
      setTimeout(() => { sirenNodes = null; sesjaAudioAlarmu(false); }, total * 1000 + 200);
      zawibruj(WIBRACJA_A);
    }
  } catch {}
}

/* Miganie latarką w otwartej aplikacji (19.12.2026: działało tylko na ekranie nad blokadą).
   Czy opcja jest włączona, wie część natywna. Błąd nie może zatrzymać alarmu. */
function latarkaAlarmu(on) {
  if (!IS_APP || IS_IOS) return;
  try { BG()?.torchAlarm?.({ on })?.catch?.(() => {}); } catch {}
}
document.addEventListener("visibilitychange", () => {   // wyjście z aplikacji gasi latarkę (MainActivity.onStop)
  if (!document.hidden && !alarmOverlay.classList.contains("hidden") && !alarmOverlay.classList.contains("wyciszony"))
    latarkaAlarmu(true);
});

function stopSiren() {
  latarkaAlarmu(false);
  if (sirenTimer) { clearInterval(sirenTimer); sirenTimer = null; }
  if (vibrateTimer) { clearInterval(vibrateTimer); vibrateTimer = null; }
  if (navigator.vibrate) { try { navigator.vibrate(0); } catch {} }
  if (sirenNodes) {
    const { o, g, c } = sirenNodes;
    try {
      g.gain.cancelScheduledValues(c.currentTime);
      g.gain.setValueAtTime(Math.max(g.gain.value, 0.0001), c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.35);
      o.stop(c.currentTime + 0.4);
    } catch {}
    sirenNodes = null;
  }
  // POZA warunkiem: na iPhonie `sirenNodes` nigdy nie powstaje (syrenę gra część
  // natywna), a to wywołanie jest jedynym, co ją zatrzymuje i oddaje sesję audio.
  sesjaAudioAlarmu(false);
}
// przeglądarki blokują dźwięk do pierwszej interakcji — odblokuj przy kliknięciu
window.addEventListener("pointerdown", () => { try { ctx(); } catch {} }, { once: true });

/* ── web push ────────────────────────────────────────────────────────────── */
/* ── komunikaty (toast) ──────────────────────────────────────────────────── */
let toastTimer = null;
function toast(msg, ms = 3800) {
  const el = document.getElementById("toast");
  /* Okno otwarte przez showModal() leży w warstwie nad całą stroną — pasek
     w <body> był pod nim niewidoczny, choć „działał” (komunikat o trybie cichym
     z przycisku „Poczuj”, emulator 11.10.2026). Przenosimy go do otwartego okna. */
  const okno = [...document.querySelectorAll("dialog[open]")].pop();
  const cel = okno || document.body;
  if (el.parentElement !== cel) cel.appendChild(el);
  el.innerHTML = msg;
  el.classList.remove("hidden");
  /* Pasek znika sam po kilku sekundach, więc czytnik ekranu nie zdąży na niego
     trafić — dotąd te komunikaty po prostu do kogoś niewidomego nie docierały.
     Idą teraz do pola `polite`: czytnik przeczyta je, gdy skończy bieżące
     zdanie. Bierzemy sam tekst, bo `msg` bywa HTML-em. */
  powiedz(a11yInfo, el.textContent);
  // długie komunikaty (ścieżki w ustawieniach) wiszą kilkanaście sekund —
  // dotknięcie zamyka je wcześniej
  el.onclick = () => { clearTimeout(toastTimer); el.classList.add("hidden"); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), ms);
}

/* ── dzwonek: przełącznik powiadomień z czytelnym stanem ─────────────────── */
const NOTIF_KEY = "straznik_notif_on";
const notifWanted = () => localStorage.getItem(NOTIF_KEY) !== "0";

async function notifPermission() {
  const LN = window.Capacitor?.Plugins?.LocalNotifications;
  if (LN) {
    try { return (await LN.checkPermissions()).display; } catch { return "unknown"; }
  }
  if ("Notification" in window) return Notification.permission === "granted"
    ? "granted" : Notification.permission === "denied" ? "denied" : "prompt";
  return "unsupported";
}

async function refreshBell() {
  const btn = document.getElementById("btn-push");
  const perm = await notifPermission();
  const on = notifWanted() && perm === "granted";
  btn.classList.toggle("active", on);
  btn.title = on ? UI.t("Powiadomienia włączone — dotknij, aby wyciszyć", "Notifications on — tap to mute", "Сповіщення ввімкнено — торкніться, щоб вимкнути")
                 : UI.t("Powiadomienia wyciszone — dotknij, aby włączyć", "Notifications muted — tap to turn on", "Сповіщення вимкнено — торкніться, щоб увімкнути");
  return { perm, on };
}

async function toggleBell() {
  const { perm, on } = await refreshBell();
  if (on) {                       // wyłączamy — tylko lokalnie, bez ruszania systemu
    localStorage.setItem(NOTIF_KEY, "0");
    await refreshBell();
    toast(UI.t("<b>Powiadomienia wyciszone.</b><br>Alarmy dalej widać w aplikacji (kolory, syrena), ale nie dostaniesz powiadomień systemowych.",
               "<b>Notifications muted.</b><br>Alerts still show in the app (colours, siren), but you will not get system notifications.",
               "<b>Сповіщення вимкнено.</b><br>Тривоги й далі видно в застосунку (кольори, сирена), але системних сповіщень не буде."));
    return;
  }
  localStorage.setItem(NOTIF_KEY, "1");
  if (perm === "granted") {
    await refreshBell();
    toast(UI.t("<b>Powiadomienia włączone.</b><br>Dostaniesz je przy poziomie żółtym i czerwonym dla swojego województwa.",
               "<b>Notifications on.</b><br>You will get them at the yellow and red level for your province.",
               "<b>Сповіщення ввімкнено.</b><br>Ви отримаєте їх на жовтому й червоному рівні для свого воєводства."));
    return;
  }
  if (perm === "denied") {
    toast(UI.t("System blokuje powiadomienia dla Strażnika.<br>", "The system blocks notifications for Strażnik.<br>", "Система блокує сповіщення для Strażnika.<br>")
        + (IS_IOS ? UI.t("Włącz je w Ustawieniach iPhone'a (Menu → Ustawienia → Alarmy i zgody).", "Turn them on in iPhone Settings (Menu → Settings → Alerts and permissions).", "Увімкніть їх у Параметрах iPhone (Меню → Налаштування → Тривоги й дозволи).")
                  : UI.t("Włącz je w ustawieniach Androida (Menu → Ustawienia → Alarmy i zgody).", "Turn them on in Android settings (Menu → Settings → Alerts and permissions).", "Увімкніть їх у налаштуваннях Android (Меню → Налаштування → Тривоги й дозволи).")), 6000);
    await refreshBell();
    return;
  }
  // brak decyzji — poproś o zgodę
  const LN = window.Capacitor?.Plugins?.LocalNotifications;
  try {
    if (LN) await LN.requestPermissions();
    else if ("Notification" in window) await Notification.requestPermission();
  } catch {}
  const after = await refreshBell();
  toast(after.on
    ? UI.t("<b>Powiadomienia włączone.</b><br>Dostaniesz je przy poziomie żółtym i czerwonym.", "<b>Notifications on.</b><br>You will get them at the yellow and red level.", "<b>Сповіщення ввімкнено.</b><br>Ви отримаєте їх на жовтому й червоному рівні.")
    : UI.t("Bez zgody na powiadomienia — powiadomienia systemowe zostają wyłączone.", "No notification permission — system notifications stay off.", "Без дозволу на сповіщення — системні сповіщення лишаються вимкненими."));
}

async function enablePush() {
  if (standalone) return toggleBell();
  const base = apiBase(); if (!base) return openSettings(true);
  const voivodeships = Places?.observedVoivodeships(savedPlaces) || [];
  if (!voivodeships.length) {
    toast(UI.t("Najpierw wybierz województwo w ⚙ → Moje miejsca — powiadomienia idą według województwa.", "First choose a province in ⚙ → My places — notifications are sent per province.", "Спершу виберіть воєводство в ⚙ → Мої місця — сповіщення йдуть за воєводством."), 6000);
    openSettings();
    document.querySelector('#settings .set-tab[data-pane="miejsca"]')?.click();
    return;
  }
  if (!("serviceWorker" in navigator) || !("PushManager" in window))
    return toast(UI.t("Ta przeglądarka nie obsługuje powiadomień push.", "This browser does not support push notifications.", "Цей браузер не підтримує push-сповіщень."), 6000);
  const perm = await Notification.requestPermission();
  if (perm !== "granted") {
    // bez komunikatu dzwonek wyglądał, jakby nie reagował (zgłoszone 13.09.2026)
    toast((UI.t("🔕 Przeglądarka blokuje powiadomienia dla straznik.eu. Aby je dopuścić: ", "🔕 The browser blocks notifications for straznik.eu. To allow them: ", "🔕 Браузер блокує сповіщення для straznik.eu. Щоб їх дозволити: "))
      + esc(browserNotifPath(UI.lang, true))
      + `<br><span class="muted">${UI.t("Dotknij, aby zamknąć", "Tap to close", "Торкніться, щоб закрити")}</span>`, 20000);
    return;
  }
  const reg = await navigator.serviceWorker.register("sw.js");
  const { publicKey } = await (await fetch(base + "/api/push/key")).json();
  if (!publicKey) return alert("Backend nie ma skonfigurowanego Web Push.");
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: Uint8Array.from(atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")
      .padEnd(publicKey.length + (4 - publicKey.length % 4) % 4, "=")), c => c.charCodeAt(0)),
  });
  const saved = await fetch(base + "/api/push/subscribe", { method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...sub.toJSON(), voivodeships }) });
  if (!saved.ok) throw new Error("Nie udało się zapisać subskrypcji Web Push");
  document.getElementById("btn-push").classList.add("active");
  const names = voivodeships.map(v => UI.voiv(v)).join(", ");
  toast(UI.t(`🔔 <b>Powiadomienia włączone</b> dla: ${esc(names)}.<br>Przyjdą też przy zamkniętej karcie. Aby je wyłączyć, dotknij dzwonka ponownie.`, `🔔 <b>Notifications on</b> for: ${esc(names)}.<br>They arrive even with the tab closed. To turn them off, tap the bell again.`, `🔔 <b>Сповіщення увімкнено</b> для: ${esc(names)}.<br>Вони приходитимуть і при закритій вкладці. Щоб вимкнути, торкніться дзвіночка ще раз.`), 6000);
}

/* Strona WWW: stan powiadomień push w TEJ przeglądarce i przyciski do ich
   włączenia i wyłączenia. Wcześniej wyłączyć dało się je tylko w ustawieniach
   przeglądarki, a okno pisało nieprawdę, że w przeglądarce alarm widać wyłącznie
   przy otwartej karcie (13.09.2026: użytkowniczka nie wiedziała, jak to zatrzymać). */
/* Konkretna ścieżka do uprawnień witryny w przeglądarce, którą ktoś właśnie
   używa — ogólne „ikona obok adresu" nie wystarczało (prośba z 13.09.2026). */
function browserNotifPath(jezyk = UI.lang, allow = false) {
  const isEn = jezyk === "en", isUk = jezyk === "uk";
  const T = (pl, en, uk) => jezyk === "pl" ? pl : jezyk === "uk" ? (uk !== undefined ? uk : en) : en;
  const ua = navigator.userAgent || "";
  const site = location.host || "straznik.eu";
  const android = /Android/i.test(ua), ios = /iPhone|iPad|iPod/i.test(ua);
  const firefox = /Firefox|FxiOS/i.test(ua), edge = /Edg\//i.test(ua);
  const samsung = /SamsungBrowser/i.test(ua);
  const safari = /Safari/i.test(ua) && !/Chrome|CriOS|Edg|Firefox|FxiOS|SamsungBrowser/i.test(ua);
  // [ścieżka, słowo przy blokowaniu, słowo przy dopuszczaniu]
  const [path, block, permit] = isUk
    ? samsung ? [`Samsung Internet: ☰ → Налаштування → Сайти й завантаження → Сповіщення → ${site}`, "вимкнути", "увімкнути"]
      : android && firefox ? [`Firefox на Android: ⋮ → Налаштування → Дозволи сайтів → Сповіщення → ${site}`, "Заблоковано", "Дозволено"]
      : android ? [`Chrome на Android: ⋮ → Налаштування → Налаштування сайтів → Сповіщення → ${site}`, "Блокувати", "Дозволити"]
      : ios ? ["iPhone: Налаштування → Сповіщення → Strażnik (сайт, доданий на екран «Початок») → «Дозволити сповіщення»", "вимкнути", "увімкнути"]
      : firefox ? ["Firefox: замочок біля адреси → З\u2019єднання захищене → Докладніше → Дозволи → Показ сповіщень", "Блокувати", "Дозволити"]
      : safari ? [`Safari на Mac: Safari → Налаштування → Веб-сайти → Сповіщення → ${site}`, "Відхиляти", "Дозволяти"]
      : edge ? ["Edge: замочок біля адреси → Дозволи для цього сайту → Сповіщення", "Блокувати", "Дозволити"]
      : ["Chrome: іконка налаштувань сайту біля адреси → Налаштування сайту → Сповіщення", "Блокувати", "Дозволити"]
    : isEn
    ? samsung ? [`Samsung Internet: ☰ → Settings → Sites and downloads → Notifications → ${site}`, "off", "on"]
      : android && firefox ? [`Firefox on Android: ⋮ → Settings → Site permissions → Notifications → ${site}`, "Blocked", "Allowed"]
      : android ? [`Chrome on Android: ⋮ → Settings → Site settings → Notifications → ${site}`, "Block", "Allow"]
      : ios ? ["iPhone: Settings → Notifications → Strażnik (the site added to the Home Screen) → Allow Notifications", "off", "on"]
      : firefox ? ["Firefox: the padlock next to the address → Connection secure → More information → Permissions → Send notifications", "Block", "Allow"]
      : safari ? [`Safari on Mac: Safari → Settings → Websites → Notifications → ${site}`, "Deny", "Allow"]
      : edge ? ["Edge: the padlock next to the address → Permissions for this site → Notifications", "Block", "Allow"]
      : ["Chrome: the site settings icon next to the address → Site settings → Notifications", "Block", "Allow"]
    : samsung ? [`Samsung Internet: ☰ → Ustawienia → Witryny i pobieranie → Powiadomienia → ${site}`, "wyłącz", "włącz"]
      : android && firefox ? [`Firefox na Androidzie: ⋮ → Ustawienia → Uprawnienia witryn → Powiadomienia → ${site}`, "Zablokowane", "Dozwolone"]
      : android ? [`Chrome na Androidzie: ⋮ → Ustawienia → Ustawienia witryn → Powiadomienia → ${site}`, "Blokuj", "Zezwalaj"]
      : ios ? ["iPhone: Ustawienia → Powiadomienia → Strażnik (strona dodana do ekranu początkowego) → „Zezwalaj na powiadomienia”", "wyłącz", "włącz"]
      : firefox ? ["Firefox: kłódka obok adresu → Połączenie zabezpieczone → Więcej informacji → Uprawnienia → Wyświetlanie powiadomień", "Blokuj", "Zezwalaj"]
      : safari ? [`Safari na Macu: Safari → Ustawienia → Witryny → Powiadomienia → ${site}`, "Odmawiaj", "Zezwalaj"]
      : edge ? ["Edge: kłódka obok adresu → Uprawnienia dla tej witryny → Powiadomienia", "Blokuj", "Zezwalaj"]
      : ["Chrome: ikona ustawień witryny obok adresu → Ustawienia witryny → Powiadomienia", "Blokuj", "Zezwalaj"];
  // Ścieżka uniwersalna (podpowiedź użytkownika z 13.09.2026): w każdej przeglądarce
  // da się wyszukać „ustawienia witryn" w jej ustawieniach, nawet gdy nie rozpoznamy nazwy.
  const any = T(`W każdej przeglądarce: otwórz jej Ustawienia, w polu wyszukiwania wpisz „ustawienia witryn” (albo samo „witryn”) → Uprawnienia → odnajdź ${site} → Powiadomienia → ${allow ? "Zezwalaj" : "Blokuj"}.`, `In any browser: open its Settings, type “site settings” (or “site”) in the search field → Permissions → find ${site} → Notifications → ${allow ? "Allow" : "Block"}.`, `У будь-якому браузері: відкрийте його Налаштування, у полі пошуку введіть «налаштування сайтів» (або просто «сайт») → Дозволи → знайдіть ${site} → Сповіщення → ${allow ? "Дозволити" : "Блокувати"}.`);
  return `${path} → ${allow ? permit : block}. ${any}`;
}

async function browserPushSubscription() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

async function refreshWebPushStatus(jezyk = UI.lang) {
  const T = (pl, en, uk) => jezyk === "pl" ? pl : jezyk === "uk" ? (uk !== undefined ? uk : en) : en;
  const info = document.getElementById("bg-status");
  const on = document.getElementById("btn-web-push-on");
  const off = document.getElementById("btn-web-push-off");
  if (!on || !off) return;
  on.hidden = off.hidden = true;
  on.textContent = T("Włącz powiadomienia w tej przeglądarce", "Turn on notifications in this browser", "🔔 Увімкнути сповіщення в цьому браузері");
  off.textContent = T("Wyłącz powiadomienia w tej przeglądarce", "Turn off notifications in this browser", "🔕 Вимкнути сповіщення в цьому браузері");
  let text;
  const iosBrowser = /iPhone|iPad|iPod/i.test(navigator.userAgent || "")
    && !(window.matchMedia?.("(display-mode: standalone)")?.matches || navigator.standalone);
  if (iosBrowser) {
    // Audyt B9: iPhone dopuszcza push tylko dla strony dodanej do ekranu początkowego
    text = T("Na iPhonie powiadomienia działają dopiero po dodaniu Strażnika do ekranu początkowego: Udostępnij → Do ekranu początk., potem otwórz go z ikony i włącz powiadomienia tutaj.", "On iPhone, notifications work only after adding Strażnik to the Home Screen: Share → Add to Home Screen, then open it from the icon and turn notifications on here.", "На iPhone сповіщення працюють лише після додавання Strażnika на екран «Початок»: Поділитися → На екран «Початок», потім відкрийте його з іконки й увімкніть сповіщення тут.");
  } else if (standalone || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    text = T("Ta przeglądarka nie obsługuje powiadomień push — alarm widać tylko przy otwartej karcie.", "This browser does not support push notifications — alerts are visible only while the tab is open.", "Цей браузер не підтримує push-сповіщень — тривогу видно лише при відкритій вкладці.");
  } else if (Notification.permission === "denied") {
    text = (T("Powiadomienia dla straznik.eu są zablokowane w tej przeglądarce. Aby je dopuścić: ", "Notifications for straznik.eu are blocked in this browser. To allow them: ", "Сповіщення для straznik.eu заблоковані в цьому браузері. Щоб їх дозволити: "))
      + browserNotifPath(jezyk, true);
  } else {
    let sub = null;
    try { sub = Notification.permission === "granted" ? await browserPushSubscription() : null; } catch {}
    const regions = (Places?.observedVoivodeships(savedPlaces) || []).map(v => UI.voiv(v)).join(", ");
    if (sub) {
      off.hidden = false;
      text = (T(`Powiadomienia push są włączone${regions ? " dla: " + regions : ""}. Przychodzą także przy zamkniętej karcie — jedno powiadomienie na alarm.`, `Push notifications are on${regions ? " for: " + regions : ""}. They arrive even with the tab closed — one notification per alert.`, `Push-сповіщення увімкнено${regions ? " для: " + regions : ""}. Вони приходять і при закритій вкладці — одне сповіщення на тривогу.`));
    } else {
      on.hidden = false;
      text = T("Powiadomienia push są wyłączone. Alarm widać tylko przy otwartej karcie.", "Push notifications are off. Alerts are visible only while the tab is open.", "Push-сповіщення вимкнено. Тривогу видно лише при відкритій вкладці.");
      if (Notification.permission === "granted")
        text += (T(" Pozwolenie przeglądarki wciąż jest nadane — aby usunąć i je: ", " The browser permission is still granted — to remove it too: ", " Дозвіл браузера досі наданий — щоб зняти і його: ")) + browserNotifPath(jezyk);
    }
  }
  if (info) info.textContent = text;
}

async function disableBrowserPush() {
  const base = apiBase();
  let sub = null;
  try { sub = await browserPushSubscription(); } catch {}
  if (sub) {
    // najpierw serwer, żeby nie wysyłał już na ten adres; potem sama przeglądarka
    if (base) {
      try {
        await fetch(base + "/api/push/unsubscribe", { method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }) });
      } catch {}
    }
    try { await sub.unsubscribe(); } catch {}
  }
  localStorage.setItem(NOTIF_KEY, "0");
  document.getElementById("btn-push").classList.remove("active");
  await refreshWebPushStatus();
  toast((UI.t("🔕 <b>Powiadomienia w tej przeglądarce wyłączone.</b><br>Strażnik nie wyśle już tu push.<br>", "🔕 <b>Notifications turned off in this browser.</b><br>Strażnik will not send push here any more.<br>"
      + "To also remove the browser permission: ", "🔕 <b>Сповіщення в цьому браузері вимкнено.</b><br>Strażnik більше не надішле сюди push.<br>")
      + "Aby usunąć też samo pozwolenie przeglądarki: ") + esc(browserNotifPath())
    + `<br><span class="muted">${UI.t("Dotknij, aby zamknąć", "Tap to close", "Торкніться, щоб закрити")}</span>`, 20000);
}

async function syncBrowserPushRegion() {
  if (standalone || !("serviceWorker" in navigator) || !("PushManager" in window)
      || !("Notification" in window) || Notification.permission !== "granted") return;
  const base = apiBase();
  if (!base) return;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return;
  const voivodeships = Places?.observedVoivodeships(savedPlaces) || [];
  if (!voivodeships.length) {
    await fetch(base + "/api/push/unsubscribe", { method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: sub.endpoint }) });
    document.getElementById("btn-push").classList.remove("active");
    return;
  }
  const saved = await fetch(base + "/api/push/subscribe", { method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...sub.toJSON(), voivodeships }) });
  if (saved.ok) document.getElementById("btn-push").classList.add("active");
}

/* ── geometria: bbox i punkt-w-wielokącie dla GeoJSON województw ─────────── */
function featureFor(name) {
  return voivGeo?.features.find(f => f.properties.nazwa === name) || null;
}
function bboxOf(feature) {
  let minX = 180, minY = 90, maxX = -180, maxY = -90;
  const walk = (c) => {
    if (typeof c[0] === "number") {
      minX = Math.min(minX, c[0]); maxX = Math.max(maxX, c[0]);
      minY = Math.min(minY, c[1]); maxY = Math.max(maxY, c[1]);
    } else c.forEach(walk);
  };
  walk(feature.geometry.coordinates);
  return [[minX, minY], [maxX, maxY]];
}
function ringContains(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function voivAt(lon, lat) {
  for (const f of voivGeo?.features || []) {
    const polys = f.geometry.type === "Polygon"
      ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const poly of polys) {
      if (ringContains(poly[0], lon, lat) &&
          !poly.slice(1).some(hole => ringContains(hole, lon, lat)))
        return f.properties.nazwa;
    }
  }
  return null;
}

/* ── kamera ──────────────────────────────────────────────────────────────── */
/* Jednolite przybliżenie dla KAŻDEGO województwa: `fitBounds` dawał inny plan dla
   dużego mazowieckiego i małego opolskiego, więc „mój region" wyglądał za każdym
   razem inaczej. Stały zoom = ten sam kadr niezależnie od regionu. */
/* Kadr „mój region": województwo w kontekście — cała Polska plus przygraniczne obwody
   Ukrainy i Białorusi. Ciaśniejsze ustawienie (6,6 i wcześniej 7,15) wypełniało ekran
   samym obrysem i nie było widać, skąd nadlatują obiekty. Wartość dobrana na Pixelu 7
   pod zrzut zatwierdzony przez użytkownika. */
const VOIV_ZOOM = 5.3;
function goHome(instant) {
  const name = myVoiv();
  if (!name) {
    // Bez zapisanego miejsca przycisk robił to samo co „cała PL" i wyglądał na
    // zepsuty — mówimy wprost, czego brakuje.
    fitAll(instant);
    toast(UI.t("Najpierw ustaw miejsce: Ustawienia → Moje miejsca", "Set your place first: Settings → My places", "Спершу вкажіть місце: Налаштування → Мої місця"));
    return;
  }
  const f = featureFor(name);
  if (!f) return fitAll(instant);
  const [[minX, minY], [maxX, maxY]] = bboxOf(f);
  map.easeTo({ center: [(minX + maxX) / 2, (minY + maxY) / 2], zoom: VOIV_ZOOM,
    pitch: is3d ? 50 : 0, bearing: is3d ? -8 : 0, duration: instant ? 0 : 900 });
}
function fitAll(instant) {
  if (!map) return;
  map.fitBounds(FIT_BOUNDS, { padding: FIT_PAD, pitch: is3d ? 45 : 0,
    bearing: is3d ? -8 : 0, duration: instant ? 0 : 900 });
}

/* ── przelot mapy do obiektu wybranego z listy ───────────────────────────── */
function focusOnMap(d) {
  const lat = parseFloat(d.lat), lon = parseFloat(d.lon);
  if (!mapReady || !isFinite(lat) || !isFinite(lon)) return;
  map.flyTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), 7.6),
    speed: 1.2, essential: true });
  // Panel ZOSTAJE otwarty — samoczynne chowanie się po dotknięciu pozycji było
  // mylące (wyglądało jak „panel sam się zwija po kilku sekundach") i zabierało
  // kontekst listy. Zamykamy tylko przyciskiem ✕ lub ☰.
  map.once("moveend", () => {
    const layers = (d.kind === "plane" ? ["adsb"] : ["threats", "threats-glow"])
      .filter(l => map.getLayer(l));
    const pt = map.project([lon, lat]);
    const hits = map.queryRenderedFeatures(
      [[pt.x - 26, pt.y - 26], [pt.x + 26, pt.y + 26]], { layers });
    const props = hits[0]?.properties;
    if (!props) return;
    const at = hits[0].geometry?.coordinates || [lon, lat];
    if (d.kind === "plane") openPlanePopup(at, props); else openThreatPopup(at, props);
  });
}

/* ── kamery drogowe w regionie ───────────────────────────────────────────── */
let camData = null, camTimer = null, camIndex = null;

/* Adres miniatury składamy DOPIERO przy wyświetleniu, a w pliku danych trzymamy
   wyłącznie identyfikator kamery. Powodem jest awaria zgłoszona 03.10.2026: lista
   zbudowana 30.07.2026 miała w sobie gotowe adresy
   `…/webcams/400x225/2026-07-30/<id>.jpg` i tego dnia wszystkie zwracały 404.
   Zepsuły się w nich DWIE rzeczy, obie wpisane na sztywno:
     • rozmiar — worldcam wymienił `400x225` na `400x226`; stary rozmiar nie działa
       dziś dla żadnej daty, także dla tej, pod którą został zapisany,
     • data — serwis trzyma archiwum po dniach, więc zamrożona data z czasów budowy
       listy pokazywałaby zdjęcie z tamtego dnia jako bieżące (dopiero po wygaśnięciu
       archiwum ścieżka wraca do obrazu aktualnego — na tym nie wolno się opierać).
   Dlatego dzień bierzemy z zegara urządzenia przy każdym odrysowaniu (przejście
   północy przy otwartym okienku też), a rozmiarów próbujemy po kolei. */
const CAM_HOST = "https://www.img.worldcam.pl/webcams";
const CAM_SIZES = ["400x226", "400x225", "200x113"];
let camSizeIdx = 0;                 // rozmiar, który ostatnio realnie się pobrał
/* Czy wczytujemy miniatury wprost z worldcam.pl. WYŁĄCZONE decyzją użytkownika
   z 03.10.2026, po sprawdzeniu regulaminu serwisu (https://www.worldcam.pl/terms,
   ostatnia zmiana 22.12.2025): rozdział VI opisuje WYŁĄCZNIE własne użycie miniatur
   przez worldcam („przy wpisach i na mapie wyświetlamy…"), a zgody na pokazywanie
   ich w cudzym serwisie czy aplikacji nie ma tam wcale; stopka serwisu to „All
   Rights Reserved". Linkowanie do wpisów jest natomiast wprost w celu regulaminu,
   więc lista kamer z odnośnikami zostaje — znika sam obraz.

   Warunkiem powrotu na `true` jest PISEMNA ZGODA worldcam.pl, nie upływ czasu ani
   to, że technicznie nic nie blokuje (robots.txt wpuszcza wszystko, nagłówka
   Referer nie sprawdzają — brak blokady to nie zgoda).

   Przy powrocie na `true` w TYM SAMYM wydaniu musi pójść polityka prywatności:
   `docs/prywatnosc.html` i `docs/prywatnosc-en.html` wymieniają FOSSGIS,
   OpenFreeMap, Firebase i Cloudflare, ale nie worldcam.pl — a telefon łączy się
   z img.worldcam.pl bezpośrednio i pokazuje mu swój adres IP. Pilnuje tego
   scripts/test_kamery_miniatury.cjs. */
const CAM_THUMBS = false;

/* Dzień w formacie serwisu, z LOKALNEGO zegara — nie z `toISOString`, bo ten podaje
   UTC i wieczór w Polsce wypadałby jeszcze pod poprzednią datą. */
function camDay() {
  const d = new Date(), dwie = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + dwie(d.getMonth() + 1) + "-" + dwie(d.getDate());
}
function camThumb(id, size) {
  return CAM_HOST + "/" + (size || CAM_SIZES[camSizeIdx]) + "/" + camDay()
    + "/" + encodeURIComponent(id) + ".jpg";
}
/* Co zrobić po błędzie pobrania: wziąć kolejny rozmiar z listy, a gdy lista się
   skończy — pokazać zastępnik. Kafelka NIE ukrywamy: do 03.10.2026 martwa miniatura
   znikała (`display:none`), więc gdy padły wszystkie naraz, użytkownik dostawał okno
   z samymi nagłówkami miast i pustką pod nimi. */
function camNextStep(sizeIdx) {
  const next = sizeIdx + 1;
  return next < CAM_SIZES.length ? { idx: next, size: CAM_SIZES[next] } : { dead: true };
}

/* Lista województw z kamerami ładowana z danych, nie zaszyta na sztywno —
   dzięki temu przycisk pojawia się wszędzie tam, gdzie faktycznie coś jest. */
async function loadCams() {
  if (camData) return camData;
  try { camData = await (await fetch("assets/kamery.json?v=1.8.20a")).json(); }
  catch { camData = {}; }
  camIndex = new Set(Object.entries(camData).filter(([, l]) => l.length).map(([v]) => v));
  return camData;
}
loadCams().then(() => { if (state) renderPanel(); });

async function showCameras(voiv) {
  await loadCams();
  const list = camData[voiv] || [];
  const outdoor = list.filter(c => c.outdoor !== false);
  const indoor = list.filter(c => c.outdoor === false);
  const dlg = document.getElementById("cameras");
  document.getElementById("cam-title").textContent =
    UI.t(`Kamery — woj. ${UI.voiv(voiv)} (${outdoor.length} plenerowych)`, `Cameras — ${UI.voiv(voiv)} (${outdoor.length} outdoor)`, `Камери — ${UI.voiv(voiv)} (${outdoor.length} зовнішніх)`);

  /* Adres miniatury wstawia camShowThumbs() po wsadzeniu HTML — obsługa błędu
     wymaga nasłuchu w JS (walka o kolejny rozmiar), a atrybut `onerror` i tak
     odpadłby przy CSP. Zastępnik jest w kafelku od początku i odsłania go CSS,
     gdy kafelek dostanie klasę `cam-dead`. */
  const tile = (c) => `
    <a class="cam-tile${CAM_THUMBS ? "" : " cam-dead"}" href="${esc(safeUrl(c.url))}"
       target="_blank" rel="noopener" title="${esc(c.name)} — ${esc(c.city)}">
      ${CAM_THUMBS ? `<img alt="${esc(c.name)}" data-cam="${esc(c.id)}">` : ""}
      <span class="cam-fallback">${CAM_THUMBS
        ? UI.t("podgląd niedostępny — dotknij, aby otworzyć kamerę",
               "preview unavailable — tap to open the camera",
               "попередній перегляд недоступний — торкніться, щоб відкрити камеру")
        : UI.t("podgląd tylko u źródła — dotknij, aby otworzyć kamerę",
               "preview only at the source — tap to open the camera",
               "перегляд лише на джерелі — торкніться, щоб відкрити камеру")}</span>
      <span>${esc(c.name)}</span>
    </a>`;
  // grupowanie po miejscowości, żeby dało się szybko znaleźć swoją okolicę
  const groupBy = (arr) => {
    const by = {};
    for (const c of arr) (by[c.city] = by[c.city] || []).push(c);   // bez ||= (Chrome 85)
    return Object.entries(by).map(([city, cams]) =>
      `<div class="cam-city">${esc(city)}</div>
       <div class="cam-grid">${cams.map(tile).join("")}</div>`).join("");
  };

  document.getElementById("cam-list").innerHTML = list.length
    ? groupBy(outdoor) + (indoor.length ? `
        <details class="cam-indoor">
          <summary>${UI.t(`Kamery wnętrzowe (${indoor.length}) — transmisje z kościołów, mało przydatne do oceny sytuacji na zewnątrz`, `Indoor cameras (${indoor.length}) — church streams, of little use for judging the situation outside`, `Камери в приміщеннях (${indoor.length}) — трансляції з костелів, мало корисні для оцінки ситуації надворі`)}</summary>
          ${groupBy(indoor)}
        </details>` : "")
    : `<div class="fineprint">${UI.t("Brak zweryfikowanych kamer dla tego województwa.", "No verified cameras for this province.", "Немає перевірених камер для цього воєводства.")}</div>`;
  camShowThumbs();
  dlg.showModal();
  // odświeżanie miniatur, dopóki okno jest otwarte; przy CAM_THUMBS = false nie ma
  // czego odświeżać, więc timer w ogóle nie rusza
  clearInterval(camTimer);
  if (CAM_THUMBS) camTimer = setInterval(() => {
    if (!dlg.open) return clearInterval(camTimer);
    camShowThumbs(true);
  }, 30000);
}

/* Podpina (albo odświeża) miniatury w otwartym okienku. Adres liczymy od zera —
   dzięki temu po północy wchodzi nowa data, a nie stary adres z doklejonym `?t=`.
   Kafelek, który raz padł, zostaje przy swoim ostatnim rozmiarze: dalej próbuje,
   ale już jednym zapytaniem, a nie całą listą przy każdym odświeżeniu. */
function camShowThumbs(odswiez) {
  if (!CAM_THUMBS) return;
  document.querySelectorAll("#cam-list img[data-cam]").forEach(img => {
    if (!odswiez) {
      img.dataset.size = String(camSizeIdx);
      img.addEventListener("error", () => {
        const krok = camNextStep(+img.dataset.size);
        if (krok.dead) { img.closest(".cam-tile").classList.add("cam-dead"); return; }
        img.dataset.size = String(krok.idx);
        img.src = camThumb(img.dataset.cam, krok.size);
      });
      img.addEventListener("load", () => {
        camSizeIdx = +img.dataset.size;          // ten rozmiar działa — zacznij od niego
        img.closest(".cam-tile").classList.remove("cam-dead");
      });
    }
    // bez `||`: indeks 0 jest fałszywy i kafelek na pierwszym rozmiarze dostawałby
    // przy odświeżeniu cudzy, późniejszy rozmiar
    img.src = camThumb(img.dataset.cam, CAM_SIZES[+img.dataset.size])
      + (odswiez ? "?t=" + Date.now() : "");
  });
}
const camClose = document.getElementById("cam-close");
if (camClose) camClose.onclick = () => {
  clearInterval(camTimer);
  document.getElementById("cameras").close();
};

/* ── historia 12 h ───────────────────────────────────────────────────────── */
let histTimes = [], histMode = false;

/* ── bufor historii w PAMIĘCI (tryb serwerowy) ───────────────────────────────
   Przewijanie suwaka NIE pyta serwera o każdą pozycję (to przy wielu użytkownikach
   mnożyło zapytania i obciążało VPS). Zamiast tego trzymamy 12 h w RAM aplikacji:
   • seed RAZ z /api/history/bundle (backfill sprzed otwarcia apki),
   • odświeżanie z ŻYWEGO feedu (applyState) — te same dane, które i tak przychodzą
     do mapy na żywo, więc 6 h otwartej apki nie generuje dodatkowych pobrań.
   Bufor żyje tylko w pamięci — NIE zapisujemy go na dysk; zamknięcie apki czyści
   go, a nic się nie kumuluje. Fuzję dla każdej chwili liczy lokalnie ten sam
   `accumulate` co silnik offline (Engine.historyFrom/timelineFrom). */
let srvSnaps = [], srvSigs = [], srvAdsbEvents = [], srvSeeded = false, _srvSnapT = 0;
/* Dziura w buforze: aplikacja w tle nic nie nagrywa (system zamraża WebView), a po
   powrocie dopisuje migawkę z bieżącą godziną. Sam wiek najnowszej migawki niczego
   wtedy nie zdradza — historia wygląda na świeżą, a w środku brakuje całego okresu
   (zgłoszone 19.09.2026: przeskok ok. 19:25 i brak danych do 20:25). Zapamiętujemy
   przerwę i przy wejściu w historię dociągamy paczkę z serwera. */
let _srvHole = false;
const HIST_MS = 12 * 3600 * 1000;
const _sigKey = (s) => (s.source || "") + "|" + (s.ts || "") + "|" + (s.voivodeship || "") + "|" + (s.title || "");

function srvMergeSignals(list) {
  if (!list?.length) return;
  const have = new Set(srvSigs.map(_sigKey));
  for (const s of list) {
    if (!s || s.source === "spillover") continue;   // spillover jest wyliczany, nie surowy
    const k = _sigKey(s);
    if (have.has(k)) continue;
    have.add(k);
    srvSigs.push({ t: s.t ?? Date.parse(s.ts), ts: s.ts, source: s.source,
      event_type: s.event_type, voivodeship: s.voivodeship, points: s.points,
      title: s.title, details: s.details, url: s.url });
  }
  const cut = Date.now() - HIST_MS;
  srvSigs = srvSigs.filter(s => s.t >= cut);
}

/* Zapis żywego stanu do bufora: sygnały (od razu) + migawka pozycji co ~1 min. */
function srvRecord(s) {
  const voivs = s?.fusion?.voivodeships || {};
  const flat = [];
  for (const st of Object.values(voivs)) for (const sig of (st.signals || [])) flat.push(sig);
  srvMergeSignals(flat);
  const now = Date.now();
  if (now - _srvSnapT < 55000) return;              // migawki co ~1 min, jak na serwerze
  if (_srvSnapT && now - _srvSnapT > 3 * 60000) _srvHole = true;   // wypadły co najmniej dwie
  _srvSnapT = now;
  const threats = (s?.neptun?.threats || []).filter(t => t.lat != null).map(t => ({
    id: t.id, type: t.type, lat: +(+t.lat).toFixed(3), lon: +(+t.lon).toFixed(3),
    heading: t.heading, confidenceLevel: t.confidenceLevel, uncertaintyKm: t.uncertaintyKm,
    region: t.region, locality: t.locality, sourceCount: t.sourceCount,
    destination: t.destination, positionQuality: positionQuality(t),
    areaOnly: t.areaOnly, straznik_position: positionInfo(t),
    straznik_national: t.straznik_national, pl_assessment: t.pl_assessment }));
  const aircraft = (s?.adsb?.aircraft || []).map(a => ({ hex: a.hex, callsign: a.callsign,
    type: a.type, lat: +(+a.lat).toFixed(3), lon: +(+a.lon).toFixed(3), alt: a.alt, gs: a.gs,
    track: a.track, voivodeship: a.voivodeship, desc: a.desc, cat: a.cat,
    reg: a.reg, op: a.op, vr: a.vr, year: a.year }));
  const snap = { ts: new Date(now).toISOString(), t: now, threats, aircraft,
    // obiekty bez współrzędnych — historia nie może uznać ich za zgubione z feedu
    bezPozycji: (s?.neptun?.threats || []).filter(t => t.lat == null).map(t => t.id),
    // powiaty z poziomem (jak migawka serwera od 1.8.10) i punkty poniżej progu (od 28.11.2026);
    // stan liczony offline ich nie zna
    ...(standalone ? {} : { powiaty: s?.fusion?.powiaty || {}, powiaty_pkt: s?.fusion?.powiaty_pkt || {} }) };
  // strefy z tej chwili, jak w migawce serwera — tylko gdy znamy bieżące
  if (zonesData) snap.zones = zonesData.features
    .filter(f => f.properties?.key)
    .map(f => [f.properties.key, f.properties.since || 0, !!f.properties.atBoot]);
  srvSnaps.push(snap);
  const cut = now - HIST_MS;
  srvSnaps = srvSnaps.filter(sn => sn.t >= cut);
}

/* Jednorazowy backfill 12 h z serwera (pozycje sprzed otwarcia apki). Łagodnie
   znosi stary backend bez endpointu — wtedy historia jest krótsza (tylko to, co
   apka nagrała na żywo od otwarcia), ale apka działa. */
async function seedBundle() {
  const base = apiBase(); if (!base) return false;
  try {
    const r = await fetch(base + "/api/history/bundle?hours=12", { cache: "no-store" });
    if (!r.ok) return false;
    const j = await r.json();
    srvMergeSignals((j.signals || []).map(s => ({ ...s, t: Date.parse(s.ts) })));
    const have = new Set(srvSnaps.map(sn => sn.ts));
    for (const sn of (j.snaps || [])) {
      if (have.has(sn.ts)) continue;
      // migawki z archiwum idą osobnym pobraniem i omijają applyState
      normalizujTypy(sn.threats);
      srvSnaps.push({ ...sn, t: Date.parse(sn.ts) });
    }
    srvAdsbEvents = (j.adsb_watch_events || []).map(e => ({ ...e, t: Date.parse(e.ts) }));
    if (j.zone_defs && typeof j.zone_defs === "object") Object.assign(srvZoneDefs, j.zone_defs);
    watchSyncState = "ok";
    srvSnaps.sort((a, b) => a.t - b.t);
    srvSeeded = true;
    _srvHole = false;
    return true;
  } catch { return false; }
}
function needSeed() {
  if (!srvSeeded || _srvHole) return true;
  const newest = srvSnaps.length ? srvSnaps[srvSnaps.length - 1].t : 0;
  return (Date.now() - newest) > 5 * 60 * 1000;   // luka (np. milczący WS) → dociągnij świeże
}

/* Historia lokalnie (bez sieci): offline ⇒ silnik, serwer ⇒ bufor w RAM. */
function fetchHistory(at) {
  return standalone ? Engine.history(at) : Engine.historyFrom(srvSnaps, srvSigs, at);
}

function historicalAdsbGhosts(events, planes, whenMs) {
  const planeHexes = new Set(planes.map(p => p.hex).filter(Boolean));
  const nearest = new Map();
  for (const e of events || []) {
    const et = e.t ?? Date.parse(e.ts);
    const age = whenMs - et;
    if (!e.hex || e.lat == null || e.lon == null || !Number.isFinite(age) || age < 0 || age > 150000
        || planeHexes.has(e.hex)) continue;
    const prev = nearest.get(e.hex);
    if (!prev || Math.abs(et - whenMs) < Math.abs((prev.t ?? Date.parse(prev.ts)) - whenMs))
      nearest.set(e.hex, e);
  }
  return [...nearest.values()].map(e => ({ ...e, observedAt: e.t ?? Date.parse(e.ts), historicalOnly: true, foreign: true }));
}

function mergedWatchEvents(server, local, at) {
  const valid = list => (list || []).map(e => ({...e, t: e.t ?? Date.parse(e.ts)}))
    .filter(e => e.hex && Number.isFinite(e.t) && e.t <= at && e.t >= at - 12 * 3600000);
  const result = valid(server);
  for (const e of valid(local)) {
    // Only coalesce copies of the same transition, not successive enter/exit cycles.
    if (!result.some(s => s.hex === e.hex && s.kind === e.kind && Math.abs(s.t - e.t) <= 60000)) result.push(e);
  }
  const keys = new Set();
  return result.sort((a,b) => b.t-a.t).filter(e => {
    const key = `${e.hex}|${e.kind}|${e.t}`;
    if (keys.has(key)) return false;
    keys.add(key); return true;
  });
}

/* Kolorowanie osi czasu: tło suwaka odwzorowuje poziom zagrożenia w każdym
   momencie (szary → bursztyn → czerwony), żeby od razu było widać, kiedy coś
   się działo. */
/* ── Wykres 12 h w historii (14.10.2026) ───────────────────────────────────
   Te same reguły co licznik w pasku (licznikZObiektow), policzone dla każdej
   migawki. Surowa liczba skacze, bo źródło gasi obiekty paczkami — krzywa dronów
   to więc średnia z 30 min (decyzja usera), a surowe wartości stoją pod nią jako
   blade słupki. Rakiety i KAB to kropki u dołu (przy kilkudziesięciu dronach
   kilka rakiet byłoby płaską linią). Dziura w migawkach >10 min przerywa krzywą. */
const W12_W = 364, W12_H = 84, W12_SREDNIA_MS = 30 * 60000, W12_DZIURA_MS = 10 * 60000;
let _snapyLokalne = null, _snapyLokalneT = 0;
function snapyHistorii() {
  if (!standalone) return srvSnaps;
  if (!_snapyLokalne || Date.now() - _snapyLokalneT > 60000) {
    try { _snapyLokalne = JSON.parse(localStorage.getItem("eng_snaps") || "[]"); } catch { _snapyLokalne = []; }
    _snapyLokalneT = Date.now();
  }
  return _snapyLokalne;
}
/* Historia pokazuje to, co było wtedy na mapie (decyzja usera 19.12.2026). Do tej pory dorysowywaliśmy
   każdy obiekt, którego sygnał mieścił się w oknie 60 min, a którego w migawce już NIE było — w nocy
   z 18 na 19.12 o 6:08 stało tak 16 takich obiektów przy 12 prawdziwych, z podpisem „56 min temu”.
   Mechanizm (01.09.2026) uzupełniał luki między rzadkimi migawkami; dziś są co minutę i tej nocy każdy
   z 45 obiektów z sygnałem był w migawkach. Zostaje tylko dla obiektu, który nie trafił do ŻADNEJ
   migawki, i tylko przez 10 min. `poza` = ile obiektów z sygnałem z ostatniej godziny zniknęło z mapy. */
const DUCH_MAX_MS = 10 * 60000;
let _widziane = { snapy: null, ile: -1, id: new Set() };
function widzianeWHistorii(snapy) {
  if (_widziane.snapy !== snapy || _widziane.ile !== snapy.length) {
    const id = new Set();
    for (const sn of snapy) for (const t of sn.threats || []) if (t?.id != null) id.add(t.id);
    _widziane = { snapy, ile: snapy.length, id };
  }
  return _widziane.id;
}
function duchyHistorii(sigs, obecne, widziane, kiedy) {
  const ostatni = new Map();
  for (const s of sigs) {
    const d = s.details || {}, id = d.track_id;
    if (s.source !== "neptun" || !id || obecne.has(id) || d.lat == null || d.lon == null) continue;
    const prev = ostatni.get(id);
    if (!prev || Date.parse(s.ts) > Date.parse(prev.ts)) ostatni.set(id, s);
  }
  return { poza: ostatni.size,
    duchy: [...ostatni].filter(([id, s]) => !widziane.has(id) && kiedy - Date.parse(s.ts) <= DUCH_MAX_MS).map(([, s]) => s) };
}
/* [{t, drony, rakiety}] — po jednej migawce na minutę (bufor ma migawki serwera
   i własne aplikacji, czasem dwie w tej samej minucie). */
function seriaDronow(snaps) {
  const s = [...(snaps || [])].filter(x => Number.isFinite(x?.t)).sort((a, b) => a.t - b.t);
  const out = [];
  for (const x of s) {
    if (out.length && x.t - out[out.length - 1].t < 50000) continue;
    const l = licznikZObiektow(x.threats);
    out.push({ t: x.t, drony: l.drony, rakiety: l.rakiety });
  }
  /* Średnia z OSTATNICH 30 min do danej chwili, po czasie (migawki mają dziury).
     Do 15.10.2026 było okno ±15 min wokół chwili — w historii sięgało w przyszłość
     i o 15:36 dawało 3 przy 5 z poprzednich 30 min (zgłoszenie usera). */
  let a = 0, b = 0, suma = 0;
  for (let i = 0; i < out.length; i++) {
    while (b <= i) suma += out[b++].drony;
    while (out[a].t < out[i].t - W12_SREDNIA_MS) suma -= out[a++].drony;
    out[i].srednia = suma / (b - a);
  }
  return out;
}
function sciezkaGladka(pkt) {        // Catmull-Rom → krzywe Béziera
  if (!pkt.length) return "";
  let d = `M${pkt[0][0].toFixed(1)},${pkt[0][1].toFixed(1)}`;
  for (let i = 0; i < pkt.length - 1; i++) {
    const p0 = pkt[i - 1] || pkt[i], p1 = pkt[i], p2 = pkt[i + 1], p3 = pkt[i + 2] || p2;
    d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)},${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)}`
      + ` ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)},${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)}`
      + ` ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}
let w12 = null;   // { seria, t0, t1, max } dla bieżącego wejścia w historię
function wykres12Rysuj(svg, W, H, mini) {
  if (!w12 || !svg) return;
  const { seria, t0, t1, max } = w12;
  const x = t => (t - t0) / Math.max(1, t1 - t0) * W;
  const y = mini ? (v => H - 2 - v / max * (H - 4)) : (v => wykres12Y(v, H));
  let out = "";
  if (!mini) {
    for (let v = w12.krok; v <= max; v += w12.krok)
      out += `<line class="w12-siatka" x1="0" x2="${W}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/>`;
    for (let i = 0; i < seria.length; i += 2)
      out += `<line class="w12-slupek" x1="${x(seria[i].t).toFixed(1)}" x2="${x(seria[i].t).toFixed(1)}" y1="${H - 10}" y2="${y(seria[i].drony).toFixed(1)}"/>`;
  }
  // krzywa w kawałkach — dziura w migawkach przerywa linię zamiast ją zmyślać
  const kawalki = [[]];
  const krok = mini ? 10 : 4;
  for (let i = 0; i < seria.length; i++) {
    if (i && seria[i].t - seria[i - 1].t > W12_DZIURA_MS) kawalki.push([]);
    const k = kawalki[kawalki.length - 1];
    if (i % krok === 0 || i === seria.length - 1 || (i + 1 < seria.length && seria[i + 1].t - seria[i].t > W12_DZIURA_MS))
      k.push([x(seria[i].t), y(seria[i].srednia)]);
  }
  for (const k of kawalki) {
    if (k.length < 2) continue;
    const d = sciezkaGladka(k);
    if (!mini) out += `<path class="w12-pole" d="${d} L${k[k.length - 1][0].toFixed(1)},${H - 10} L${k[0][0].toFixed(1)},${H - 10} Z"/>`;
    out += `<path class="w12-linia" d="${d}"/>`;
  }
  // rakiety: kropka na każde 10 min z rakietą, większa przy większej liczbie
  if (!mini) {
    const kosze = new Map();
    for (const p of seria) if (p.rakiety > 0) {
      const k = Math.floor(p.t / 600000);
      kosze.set(k, Math.max(kosze.get(k) || 0, p.rakiety));
    }
    for (const [k, n] of kosze)
      out += `<circle class="w12-rakieta" cx="${x(k * 600000 + 300000).toFixed(1)}" cy="${H - 4}" r="${(2.4 + Math.min(n, 10) * 0.35).toFixed(1)}"/>`;
    out += `<line id="w12-kreska" class="w12-kreska" x1="${W}" x2="${W}" y1="0" y2="${H}"/>`;
    out += `<circle id="w12-punkt" class="w12-punkt" cx="${W}" cy="${H}" r="3.5"/>`;
  }
  svg.innerHTML = out;
}
/* Oś pionowa wspólna dla krzywej, siatki i etykiet: 10 px na dole zostaje na kropki rakiet. */
function wykres12Y(v, H = W12_H) { return H - 10 - v / w12.max * (H - 16); }
function wykres12Godz(t) {
  return new Date(t).toLocaleTimeString(UI.t("pl-PL", "en-GB", "uk-UA"), { hour: "2-digit", minute: "2-digit" });
}
function wykres12Odswiez() {
  const box = document.getElementById("wykres12");
  if (!box) return;
  const seria = seriaDronow(snapyHistorii());
  const t0 = Date.parse(histTimes[0]), t1 = Date.parse(histTimes[histTimes.length - 1]);
  if (!seria.length || !Number.isFinite(t0) || !Number.isFinite(t1) || t1 <= t0) { box.hidden = true; w12 = null; return; }
  box.hidden = false;
  const szczyt = seria.reduce((a, p) => p.drony > a.drony ? p : a, seria[0]);
  const szczytR = seria.reduce((a, p) => p.rakiety > a.rakiety ? p : a, seria[0]);
  // Podziałka (uwaga usera: „brakuje liczb na skali”): krok 1/2/5 × 10^n, najwyżej
  // cztery linie, a góra wykresu to pełna wielokrotność kroku.
  const surowy = Math.max(4, szczyt.drony, ...seria.map(p => p.srednia));
  const krok = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500].find(k => surowy / k <= 4) || 1000;
  w12 = { seria, t0, t1, krok, max: Math.ceil(surowy / krok) * krok };
  document.getElementById("w12-t").textContent = UI.t("Drony i rakiety · 12 h", "Drones and missiles · 12 h", "Дрони й ракети · 12 год");
  document.getElementById("w12-max").textContent = szczyt.drony
    ? `${UI.t("najwięcej naraz", "peak", "найбільше одночасно")}: ${szczyt.drony} ${UI.t("o", "at", "о")} ${wykres12Godz(szczyt.t)}` : "";
  document.getElementById("w12-l-d").textContent = UI.t("drony (średnia z ostatnich 30 min)", "drones (average of the last 30 min)", "дрони (середнє за останні 30 хв)");
  document.getElementById("w12-l-r").textContent = UI.t("rakiety i KAB", "missiles and KAB", "ракети й KAB");
  document.getElementById("w12-l-s").textContent = UI.t("liczba w danej minucie", "count at that minute", "кількість у ту хвилину");
  const osie = document.getElementById("w12-osie");
  osie.innerHTML = [0, 0.25, 0.5, 0.75, 1].map(f => `<span>${wykres12Godz(t0 + (t1 - t0) * f)}</span>`).join("");
  /* Dla czytnika: wykres to obrazek, więc mówimy wprost, co na nim jest. */
  const opis = (szczyt.drony
    ? UI.t(`W ostatnich 12 godzinach najwięcej dronów na mapie: ${szczyt.drony} o ${wykres12Godz(szczyt.t)}.`,
        `In the last 12 hours the most drones on the map: ${szczyt.drony} at ${wykres12Godz(szczyt.t)}.`,
        `За останні 12 годин найбільше дронів на мапі: ${szczyt.drony} о ${wykres12Godz(szczyt.t)}.`)
    : UI.t("W ostatnich 12 godzinach nie było dronów na mapie.", "No drones on the map in the last 12 hours.",
        "За останні 12 годин дронів на мапі не було."))
    + " " + (szczytR.rakiety
      ? UI.t(`Rakiet i bomb KAB najwięcej: ${szczytR.rakiety} o ${wykres12Godz(szczytR.t)}.`,
          `Most missiles and KAB bombs: ${szczytR.rakiety} at ${wykres12Godz(szczytR.t)}.`,
          `Найбільше ракет і бомб KAB: ${szczytR.rakiety} о ${wykres12Godz(szczytR.t)}.`)
      : UI.t("Rakiet i bomb KAB nie było.", "No missiles or KAB bombs.", "Ракет і бомб KAB не було."));
  const svg = document.getElementById("w12-svg");
  svg.setAttribute("aria-label", opis);
  const skala = document.getElementById("w12-skala");
  let etykiety = "";
  for (let v = 0; v <= w12.max; v += w12.krok)
    etykiety += `<span style="top:${(wykres12Y(v) / W12_H * 100).toFixed(1)}%">${v}</span>`;
  skala.innerHTML = etykiety;
  wykres12Rysuj(document.getElementById("w12-mini"), 110, 22, true);
  wykres12RysujDuzy();
  wykres12Os();
  let rozwiniety = false;
  try { rozwiniety = localStorage.getItem("straznik_wykres12") === "1"; } catch {}
  wykres12Ustaw(rozwiniety);
}
/* Rysunek w szerokości, jaką wykres ma NA EKRANIE. Stały viewBox 364 rozciągany na
   stronie do ~1800 px robił z kropek rakiet owale (zgłoszenie usera 15.10.2026).
   Zwinięty wykres ma szerokość 0 — wtedy rysujemy przy rozwinięciu. */
function wykres12RysujDuzy() {
  const svg = document.getElementById("w12-svg");
  if (!w12 || !svg) return;
  const W = Math.round(svg.getBoundingClientRect().width);
  if (!W) return;
  w12.W = W;
  svg.setAttribute("viewBox", `0 0 ${W} ${W12_H}`);
  wykres12Rysuj(svg, W, W12_H, false);
  wykres12Kreska(Date.parse(histTimes[+document.getElementById("tb-slider").value || 0]) || w12.t1);
}
let _w12Resize = 0;
window.addEventListener("resize", () => {
  clearTimeout(_w12Resize);
  _w12Resize = setTimeout(() => { if (histMode && !document.getElementById("w12-cialo")?.hidden) wykres12RysujDuzy(); }, 200);
});
/* Zgłoszenie 29.11.2026: wykres zostawiony rozwinięty był po ponownym wejściu
   w historię pusty, dopóki się go nie zwinęło i rozwinęło. wykres12Odswiez rysuje
   go w paintTimeline, ZANIM pasek historii przestanie być ukryty — szerokość 0,
   więc rysunek przepadał. Rysujemy, gdy wykres dostanie szerokość (lub ją zmieni). */
if (window.ResizeObserver) {
  const w12svg = document.getElementById("w12-svg");
  if (w12svg) new ResizeObserver(() => {
    const W = Math.round(w12svg.getBoundingClientRect().width);
    if (w12 && W && W !== w12.W) wykres12RysujDuzy();
  }).observe(w12svg);
}
function wykres12Ustaw(rozwiniety) {
  document.getElementById("w12-cialo").hidden = !rozwiniety;
  if (rozwiniety) wykres12RysujDuzy();
  document.getElementById("w12-mini").style.display = rozwiniety ? "none" : "";
  const b = document.getElementById("w12-przelacz");
  b.setAttribute("aria-expanded", String(rozwiniety));
  b.classList.toggle("otwarty", rozwiniety);
}
function wykres12Kreska(t) {
  const k = document.getElementById("w12-kreska");
  if (!k || !w12) return;
  const W = w12.W || W12_W;
  const x = ((t - w12.t0) / Math.max(1, w12.t1 - w12.t0) * W).toFixed(1);
  k.setAttribute("x1", x); k.setAttribute("x2", x);
  /* Przy kresce: kropka na krzywej i jej wartość — średnia z 30 min w tej chwili
     (uwaga usera: „nie widać na wykresie tej średniej, ile to jest”). */
  let p = w12.seria[0];
  for (const q of w12.seria) if (Math.abs(q.t - t) < Math.abs(p.t - t)) p = q;
  const sr = Math.round(p.srednia);
  const pkt = document.getElementById("w12-punkt");
  pkt?.setAttribute("cx", x); pkt?.setAttribute("cy", wykres12Y(p.srednia).toFixed(1));
  const w = document.getElementById("w12-wartosc");
  if (!w) return;
  /* Dwie miary obok siebie (zgłoszenie usera 15.10.2026: „max 30 o 12:58”, a przy
     12:58 dymek „17”): liczba w tej minucie — ta sama co w pasku i podpisie — oraz
     średnia z 30 min, którą rysuje krzywa. */
  w.textContent = `${p.drony} · ${UI.t("śr.", "avg", "сер.")} ${sr}`;
  w.title = UI.t(`${p.drony} dronów w tej minucie, średnio ${sr} w ostatnich 30 minutach`,
    `${p.drony} drones at this minute, ${sr} on average over the last 30 minutes`,
    `${p.drony} дронів у цю хвилину, у середньому ${sr} за останні 30 хвилин`);
  const fx = +x / W;
  w.style.left = (fx * 100).toFixed(2) + "%";
  w.style.top = (wykres12Y(p.srednia) / W12_H * 100).toFixed(1) + "%";
  // dymek po lewej stronie kreski, a przy lewym brzegu po prawej — nie wychodzi poza kartę
  w.classList.toggle("w-prawo", fx < 0.25);
}
document.getElementById("w12-przelacz")?.addEventListener("click", () => {
  const teraz = document.getElementById("w12-cialo").hidden;   // był zwinięty → rozwijamy
  wykres12Ustaw(teraz);
  try { localStorage.setItem("straznik_wykres12", teraz ? "1" : "0"); } catch {}
});
/* Dotknięcie wykresu przewija suwak do tej chwili — oś jest ta sama co suwaka. */
document.getElementById("w12-svg")?.addEventListener("click", (e) => {
  if (!w12 || !histTimes.length) return;
  const r = e.currentTarget.getBoundingClientRect();
  const t = w12.t0 + (e.clientX - r.left) / r.width * (w12.t1 - w12.t0);
  let najl = 0, roz = Infinity;
  histTimes.forEach((ts, i) => { const d = Math.abs(Date.parse(ts) - t); if (d < roz) { roz = d; najl = i; } });
  stopHistPlay();
  document.getElementById("tb-slider").value = String(najl);
  scrubTo(najl);
});

let timelinePoints = [];
function paintTimeline(points) {
  timelinePoints = points || [];
  wykres12Odswiez();
  const slider = document.getElementById("tb-slider");
  if (!points?.length) { slider.style.removeProperty("--tl"); return; }
  const color = (p) => p.level === "high" ? kd("czerwony", "#ff4d5e")
    : p.level === "elevated" ? kd("zolty", "#ffb020")
    : p.score > 0 ? "#4a5c86" : "#2a3550";
  const n = points.length;
  /* Zgłoszenie #8 (30.09.2026): Firefox 156 na Windows 11 zawieszał się albo
     wywalał przy wejściu w Historię. Pasek rysowaliśmy jako gradient z DWOMA
     przystankami na każdy punkt osi — przy 12 h migawek co minutę daje to
     1440 przystanków i 22 kB CSS-a w jednej właściwości, przeliczanej przy
     każdym odmalowaniu suwaka. Kolorów jest tymczasem tylko cztery, więc
     sklejamy sąsiednie punkty o tym samym kolorze w jeden pas: na danych
     z 30.09 schodzi to z 1440 przystanków do 28, czyli 52 razy krócej.
     Wygląd bez zmian — te same pasy, tylko opisane raz zamiast 51 razy. */
  const pasy = [];
  for (let i = 0; i < n; i++) {
    const c = color(points[i]);
    const ostatni = pasy[pasy.length - 1];
    if (ostatni && ostatni.c === c) ostatni.do = i + 1;
    else pasy.push({ c, od: i, do: i + 1 });
  }
  const stops = pasy.map(s => {
    const a = (s.od / n * 100).toFixed(2), b = (s.do / n * 100).toFixed(2);
    return `${s.c} ${a}%, ${s.c} ${b}%`;
  }).join(", ");
  slider.style.setProperty("--tl", `linear-gradient(90deg, ${stops})`);
}

function fetchTimeline() {
  if (standalone) return Engine.timeline();
  const pkt = Engine.timelineFrom(srvSnaps, srvSigs);
  return mapaPowiatow() ? poziomZapisanyNaOsi(pkt, srvSnaps) : pkt;
}
/* 29.12.2026 (Radar Wschodu, czerwony 28.12 18:52–19:14): w widoku powiatów mapa i opis pod suwakiem
   biorą poziom ZAPISANY w migawce (`powiaty` — to, co serwer wtedy liczył i rozsyłał), a pasek przeliczał
   chwilę od nowa w engine.js według reguł z dnia oglądania. Po zmianie klucza czerwonego (28.12) mapa
   świeciła na czerwono, a pasek pod nią na żółto. Historia pokazuje to, co było wtedy na mapie
   (decyzja usera 19.12.2026), więc pasek bierze ten sam zapisany poziom. Migawka bez pola `powiaty`
   (sprzed jego zapisu) zostaje przy przeliczeniu — tak samo robi wtedy mapa. Punktacja bez zmian. */
function poziomZapisanyNaOsi(pkt, snaps) {
  return pkt.map((p, i) => {
    const sn = snaps[i];
    if (!sn || sn.t !== p.t || !sn.powiaty || typeof sn.powiaty !== "object") return p;
    const level = najwyzszyPowiatHistorii(sn.powiaty)?.level || "none";
    return level === p.level ? p : { ...p, level, zapisany: true };
  });
}

async function toggleHistory() {
  const bar = document.getElementById("timebar");
  if (histMode) return exitHistory();
  /* Pobranie 12 h z serwera trwa kilka sekund (na emulatorze ~10) — przez ten czas
     nic się nie działo i nie było wiadomo, czy dotknięcie zadziałało (przegląd UI
     14.10.2026). Przy błędzie mówimy prawdę zamiast „brak zapisanej historii”. */
  let pobrana = true;
  if (!standalone && needSeed()) {
    const btnH = document.getElementById("btn-history");
    btnH?.classList.add("laduje"); btnH?.setAttribute("aria-busy", "true");
    toast(UI.t("Wczytuję historię 12 godzin…", "Loading 12 hours of history…", "Завантажую історію за 12 годин…"), 8000);
    pobrana = await seedBundle();   // jednorazowy backfill 12 h z serwera
    btnH?.classList.remove("laduje"); btnH?.removeAttribute("aria-busy");
    document.getElementById("toast")?.classList.add("hidden");   // komunikat o wczytywaniu już nieaktualny
  }
  const h = fetchHistory();
  histTimes = h?.times || [];
  paintTimeline(fetchTimeline());
  if (!histTimes.length) {
    document.getElementById("tb-info").textContent = !pobrana
      ? UI.t("Nie udało się pobrać historii z serwera — sprawdź internet i spróbuj ponownie.", "Could not download the history from the server — check your internet and try again.", "Не вдалося завантажити історію із сервера — перевірте інтернет і спробуйте ще раз.")
      : UI.t("Brak zapisanej historii — migawki powstają co minutę od uruchomienia.", "No saved history — snapshots are created every minute after startup.", "Немає збереженої історії — знімки створюються щохвилини від запуску.");
    bar.classList.remove("hidden");
    setTimeout(() => bar.classList.add("hidden"), 3500);
    return;
  }
  histMode = true;
  document.body.classList.add("history-mode");
  // strefy PAŻP: schować raz przy wejściu, nie przy każdym ruchu suwaka
  applyZones(); syncZonesButton();
  bar.classList.remove("hidden");
  wykres12RysujDuzy();   // paintTimeline rysował przy ukrytym pasku (szerokość 0) — zgłoszenie 29.11
  wykres12Os();
  const slider = document.getElementById("tb-slider");
  slider.max = String(histTimes.length - 1);
  slider.value = String(histTimes.length - 1);
  document.getElementById("btn-history").classList.add("active");
  syncTabs();
  labelTbControls();
  syncTbControls(histTimes.length - 1);
  showHistoryAt(histTimes.length - 1);
  refreshWatchEvents(); // one small journal request, never one per slider movement
}

function exitHistory() {
  tbMenuZamknij(false); tbWykres(false);
  stopHistPlay();
  if (_scrubRaf) { cancelAnimationFrame(_scrubRaf); _scrubRaf = 0; }
  histMode = false;
  historyAdsbByHex.clear(); historyAdsbTime = null; hideCard();
  document.body.classList.remove("history-mode");
  document.getElementById("timebar").classList.add("hidden");
  document.getElementById("btn-history").classList.remove("active");
  syncTabs();
  histZonesData = null; zoneRefMs = null;
  /* Strefy wracają. applyZones MUSI pójść osobno: refreshZones bez `force`
     wraca na TTL, zanim dojdzie do rysowania, więc samo wywołanie zostawiłoby
     warstwę ukrytą do wygaśnięcia TTL-a. */
  syncZonesButton(); applyZones(); refreshZones();
  if (state) { renderPanel(); if (mapReady) { updateVoivStates(); updateAdsb(); } }
  if (document.getElementById("watch")?.open) fillWatch();
}

/* ── Telefon poziomo w historii: pasek + małe menu w rogu (26.12.2026, wybór usera) ──────────
   W poziomie nagłówek, cztery wiersze historii i pasek kart zasłaniały prawie całą mapę. style.css
   (@media landscape + max-height 500px) zostawia jeden pasek z wykresem pod suwakiem; reszta jest w menu
   ☰. Menu NIE ma własnych funkcji: każda pozycja klika prawdziwy przycisk (skoki do alarmów w
   #tb-controls, karty w #tabbar), więc działa dokładnie jak dotąd. Dotknięcie obok menu zamyka TYLKO
   menu (tło #tb-menu-tlo łapie je, zanim dojdzie do mapy albo karty obiektu). */
const TB_POZIOMO = window.matchMedia ? window.matchMedia("(orientation: landscape) and (max-height: 500px)") : null;
const tbMenuBtn = document.getElementById("tb-menu");
const tbMenuLista = document.getElementById("tb-menu-lista");
const tbMenuTlo = document.getElementById("tb-menu-tlo");
const TBM_IKONY = {
  prev: '<path d="M10 7l-5 5 5 5"/><path d="M17 6v7M17 17.5v.5"/>',
  next: '<path d="M7 6v7M7 17.5v.5"/><path d="M14 7l5 5-5 5"/>',
  wykres: '<path d="M4 19h16"/><path d="M4 15l4-5 4 3 5-7 3 4"/>',
};
const tbMenuOtwarte = () => !!tbMenuLista && !tbMenuLista.hidden;
/* Menu i panel wykresu stoją tuż nad paskiem — jego wysokość zależy od tego, co jest otwarte obok
   (przy liście sygnałów pasek ma trzy wiersze), więc odstęp liczymy od jego górnej krawędzi. */
function tbNadPaskiem(el) {
  const bar = document.getElementById("timebar"), naglowek = document.getElementById("topbar")?.getBoundingClientRect();
  if (!el || !bar) return;
  const H = window.innerHeight, pasek = bar.getBoundingClientRect();
  // od góry zawsze pod licznikiem (w aplikacji jego widoczny prostokąt to cały #topbar)
  const gora = Math.round((naglowek && naglowek.height ? naglowek.bottom : 8) + 6);
  const nadPaskiem = Math.round(pasek.top - 8 - gora);
  Object.assign(el.style, { top: "", bottom: "", maxHeight: "" });
  if (el.id === "wykres12") {
    /* Zawsze nad paskiem (suwak zostaje widoczny i kreska idzie za nim). Treść panelu dopasowuje się do
       wysokości (style.css): nagłówek w jednej linii, wykres na resztę — mieści się już w ~110 px, czyli
       także w aplikacji przy dużej czcionce (WebView ~360 px, 26.12.2026). */
    Object.assign(el.style, { top: `${gora}px`, bottom: `${Math.round(H - pasek.top + 8)}px` });
    return;
  }
  // menu: nad ☰, jeśli się mieści; inaczej od licznika w dół — może przykryć pasek (zamyka je dotknięcie obok)
  const potrzeba = el.scrollHeight;
  if (potrzeba <= nadPaskiem) el.style.bottom = `${Math.round(H - pasek.top + 8)}px`;
  else Object.assign(el.style, { top: `${gora}px`, bottom: "auto", maxHeight: `${H - gora - 8}px` });
}
function tbMenuPozycje() {
  const idx = +document.getElementById("tb-slider").value || 0;
  const godz = i => (i >= 0 && histTimes[i]) ? wykres12Godz(Date.parse(histTimes[i])) : "";
  const prev = prevAlarmIdx(idx), next = nextAlarmIdx(idx);
  const klik = sel => () => document.querySelector(sel)?.click();
  const lista = [
    { ikona: TBM_IKONY.prev, tekst: UI.t("Poprzedni alarm", "Previous alert", "Попередня тривога"), czas: godz(prev),
      wyl: prev < 0, akcja: klik('#tb-controls [data-act="prev-alarm"]') },
    { ikona: TBM_IKONY.next, tekst: UI.t("Następny alarm", "Next alert", "Наступна тривога"), czas: godz(next),
      wyl: next < 0, akcja: klik('#tb-controls [data-act="next-alarm"]') },
    { ikona: TBM_IKONY.wykres, tekst: UI.t("Pełny wykres 12 h", "Full 12 h chart", "Повний графік 12 год"),
      wyl: !w12 || document.getElementById("wykres12")?.hidden, akcja: () => tbWykres(true) },
    null,
  ];
  // karty jak w dolnym pasku: ta sama ikona i podpis; GROTA tylko tam, gdzie jest (aplikacja, nie wyłączona)
  for (const id of ["tab-map", "btn-panel", "btn-grota", "tab-more"]) {
    const b = document.getElementById(id);
    if (!b || getComputedStyle(b).display === "none") continue;
    const svg = b.querySelector("svg")?.innerHTML || "";
    lista.push({ ikona: svg, tekst: (b.textContent || "").trim() || b.getAttribute("aria-label") || id, akcja: () => b.click() });
  }
  return lista;
}
function tbMenuOtworz() {
  if (!tbMenuLista || !histMode) return;
  tbWykres(false);
  const pozycje = tbMenuPozycje();
  tbMenuLista.innerHTML = "";
  // dwie kolumny (w poziomie brakuje wysokości): historia po lewej, karty po prawej
  const kolumny = [document.createElement("div"), document.createElement("div")];
  kolumny.forEach((k, i) => { k.className = "tbm-kol"; k.setAttribute("role", "group");
    k.setAttribute("aria-label", i ? UI.t("Karty", "Tabs", "Вкладки") : UI.t("Historia", "History", "Історія")); tbMenuLista.append(k); });
  let kol = 0;
  for (const p of pozycje) {
    if (!p) { kol = 1; continue; }
    const b = document.createElement("button");
    b.type = "button"; b.setAttribute("role", "menuitem"); b.disabled = !!p.wyl;
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${p.ikona}</svg><span></span>${p.czas ? '<span class="tbm-czas"></span>' : ""}`;
    b.querySelector("span").textContent = p.tekst;
    if (p.czas) b.querySelector(".tbm-czas").textContent = p.czas;
    b.addEventListener("click", e => { e.stopPropagation(); tbMenuZamknij(false); p.akcja(); });
    kolumny[kol].append(b);
  }
  tbMenuLista.setAttribute("aria-label", UI.t("Więcej w historii", "More in history", "Більше в історії"));
  tbMenuLista.hidden = false; tbMenuTlo.hidden = false;
  tbNadPaskiem(tbMenuLista);
  tbMenuBtn.setAttribute("aria-expanded", "true");
  document.body.classList.add("tb-menu-otwarte");
  tbMenuLista.querySelector("button:not(:disabled)")?.focus({ preventScroll: true });
}
function tbMenuZamknij(fokusNaPrzycisk) {
  if (!tbMenuLista || tbMenuLista.hidden) return;
  tbMenuLista.hidden = true; tbMenuTlo.hidden = true;
  tbMenuBtn.setAttribute("aria-expanded", "false");
  document.body.classList.remove("tb-menu-otwarte");
  if (fokusNaPrzycisk) tbMenuBtn.focus({ preventScroll: true });
}
/* „Pełny wykres 12 h” z menu: ten sam wykres co w pionie, w panelu nad paskiem po prawej. Po zamknięciu
   wraca stan rozwinięcia sprzed otwarcia (zapamiętany wybór w pionie się nie zmienia). */
let tbWykresByl = null;
function tbWykres(wl) {
  const otwarty = document.body.classList.contains("tb-wykres");
  if (wl && !otwarty) {
    tbWykresByl = !document.getElementById("w12-cialo").hidden;
    document.body.classList.add("tb-wykres");
    tbNadPaskiem(document.getElementById("wykres12"));
    wykres12Ustaw(true);
    document.getElementById("w12-zamknij")?.focus({ preventScroll: true });
  } else if (!wl && otwarty) {
    document.body.classList.remove("tb-wykres");
    Object.assign(document.getElementById("wykres12").style, { bottom: "", top: "", maxHeight: "" });
    wykres12Ustaw(!!tbWykresByl);
  }
}
/* Wykres pod suwakiem: pole i krzywa dronów (średnia 30 min) oraz kreski rakiet, w szerokości
   samego suwaka — oś czasu suwaka i wykresu jest ta sama. Rysowany tylko w układzie poziomym. */
function wykres12Os() {
  const svg = document.getElementById("tb-os"), suwak = document.getElementById("tb-slider");
  if (!svg || !suwak) return;
  if (!w12 || !histMode || !TB_POZIOMO?.matches) { svg.innerHTML = ""; return; }
  const rzad = svg.parentElement.getBoundingClientRect(), r = suwak.getBoundingClientRect();
  if (!r.width) return;
  svg.style.left = `${Math.round(r.left - rzad.left)}px`; svg.style.right = `${Math.round(rzad.right - r.right)}px`;
  const W = Math.round(r.width), H = 26, { seria, t0, t1, max } = w12;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const x = t => (t - t0) / Math.max(1, t1 - t0) * W, y = v => H - 3 - v / max * (H - 5);
  const kawalki = [[]];
  for (let i = 0; i < seria.length; i++) {
    if (i && seria[i].t - seria[i - 1].t > W12_DZIURA_MS) kawalki.push([]);
    if (i % 4 === 0 || i === seria.length - 1) kawalki[kawalki.length - 1].push([x(seria[i].t), y(seria[i].srednia)]);
  }
  let out = "";
  for (const k of kawalki) {
    if (k.length < 2) continue;
    const d = sciezkaGladka(k);
    out += `<path class="tbo-pole" d="${d} L${k[k.length - 1][0].toFixed(1)},${H} L${k[0][0].toFixed(1)},${H} Z"/><path class="tbo-linia" d="${d}"/>`;
  }
  const kosze = new Map();
  for (const p of seria) if (p.rakiety > 0) kosze.set(Math.floor(p.t / 600000), 1);
  for (const k of kosze.keys()) { const xx = x(k * 600000 + 300000).toFixed(1); out += `<line class="tbo-rak" x1="${xx}" x2="${xx}" y1="${H - 6}" y2="${H}"/>`; }
  svg.innerHTML = out;
}
if (tbMenuBtn) {
  tbMenuBtn.setAttribute("aria-label", UI.t("Więcej: skoki do alarmów, pełny wykres, karty", "More: alert jumps, full chart, tabs", "Більше: переходи до тривог, повний графік, вкладки"));
  tbMenuBtn.addEventListener("click", e => { e.stopPropagation(); tbMenuOtwarte() ? tbMenuZamknij(true) : tbMenuOtworz(); });
  // tło: dotknięcie obok menu nie może przejść do mapy (karta obiektu, przesunięcie) — tylko zamyka menu
  for (const typ of ["pointerdown", "mousedown", "touchstart"])
    tbMenuTlo.addEventListener(typ, e => { e.stopPropagation(); if (e.cancelable) e.preventDefault(); }, { passive: false });
  tbMenuTlo.addEventListener("click", e => { e.stopPropagation(); e.preventDefault(); tbMenuZamknij(false); });
  /* 27.12.2026 (zgłoszenie usera: drugie dotknięcie ☰ nie zamykało menu, tylko „otwierało je ponownie”): tło
     leży nad całym ekranem, także nad ☰, a preventDefault na touchstart (wyżej — żeby dotknięcie nie poszło do
     mapy) wyłącza na telefonie syntetyczny „click”, więc tło nie zamykało menu. Zamykamy przy podniesieniu
     palca; dotknięcie w miejscu ☰ zamyka menu i oddaje fokus przyciskowi, jak jego własny klik. */
  tbMenuTlo.addEventListener("pointerup", e => {
    e.stopPropagation(); if (e.cancelable) e.preventDefault();
    const r = tbMenuBtn.getBoundingClientRect();
    tbMenuZamknij(e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom);
  });
  /* Wspólny pointerdown dokumentu (niżej) zamyka kartę obiektu, listę sygnałów i legendę przy dotknięciu
     poza nimi. ☰, menu i panel wykresu są „obok” — nie mogą zamykać tego, co użytkownik ma otwarte;
     zamyka to dopiero wybrana akcja (np. skok do alarmu zmienia migawkę, „Mapa” wychodzi z historii). */
  for (const el of [tbMenuBtn, tbMenuLista, document.getElementById("wykres12")])
    el?.addEventListener("pointerdown", e => {
      if (el.id !== "wykres12" || document.body.classList.contains("tb-wykres")) e.stopPropagation();
    });
  document.getElementById("w12-zamknij")?.addEventListener("click", e => { e.stopPropagation(); tbWykres(false); tbMenuBtn.focus({ preventScroll: true }); });
  document.getElementById("w12-zamknij")?.setAttribute("aria-label", UI.t("Zamknij wykres", "Close chart", "Закрити графік"));
  // Esc: najpierw menu, potem panel wykresu — i nic więcej (karta obiektu zostaje)
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") {
      if (tbMenuOtwarte() && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        const b = [...tbMenuLista.querySelectorAll("button:not(:disabled)")], i = b.indexOf(document.activeElement);
        b[(i + (e.key === "ArrowDown" ? 1 : -1) + b.length) % b.length]?.focus(); e.preventDefault();
      }
      return;
    }
    if (tbMenuOtwarte()) { tbMenuZamknij(true); e.preventDefault(); e.stopImmediatePropagation(); }
    else if (document.body.classList.contains("tb-wykres")) { tbWykres(false); tbMenuBtn.focus({ preventScroll: true }); e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  // obrót do pionu: menu i panel znikają (w pionie wykres i przyciski są w pasku jak dotąd)
  TB_POZIOMO?.addEventListener?.("change", () => { if (!TB_POZIOMO.matches) { tbMenuZamknij(false); tbWykres(false); } wykres12Os(); });
  window.addEventListener("resize", () => requestAnimationFrame(wykres12Os));
  if (window.ResizeObserver) new ResizeObserver(() => wykres12Os()).observe(document.getElementById("tb-slider"));
}

/* Wiek meldunku z migawki: backend zapisuje `age_min` od 18.09.2026, a duchy
   z sygnałów liczą go z własnego znacznika czasu. Brak danych = 0 (obiekt jak
   świeży), bo w historii nie zgadujemy, jak stary był meldunek. */
function snapAgeMin(t) {
  const m = Number(t?.age_min);
  return Number.isFinite(m) && m > 0 ? Math.round(m) : 0;
}

function showHistoryAt(idx) {
  if (!histMode) return;
  const ts = histTimes[idx];
  if (!ts) return;
  const h = fetchHistory(ts);               // lokalnie, bez sieci — natychmiast
  if (!h) return;
  const snap = h?.snapshot;
  const when = new Date(snap?.ts || ts);
  const ageMin = Math.round((Date.now() - when.getTime()) / 60000);
  document.getElementById("tb-label").textContent =
    when.toLocaleTimeString(UI.t("pl-PL", "en-GB", "uk-UA"), { hour: "2-digit", minute: "2-digit" })
    + (ageMin > 1 ? ` (${histAgo(ageMin)})` : (UI.t(" (teraz)", " (now)", " (зараз)")));
  dopasujNaglowekHistorii();
  const sigs = h?.signals || [];
  paintOblasts(sigs);
  paintCountryAlerts(sigs);
  // alarmów rejonów nie ma w migawkach — w historii nie udajemy, że trwały wtedy
  paintRaionAlerts([]);
  window.Zapas?.odswiez();       // zapas jest tylko na żywo
  // strefy PAŻP z tamtej chwili (albo żadne, gdy migawka ich nie zapisała)
  histZonesData = strefyZMigawki(snap, when.getTime());
  zoneRefMs = when.getTime();
  syncZonesButton(); applyZones();
  // alarmy ogólnokrajowe z tamtej chwili jako komunikat, nie obiekt na mapie
  const snapThreats = snap?.threats || [];
  renderNationalChip(snapThreats);
  const licznikHist = licznikZObiektow(snapThreats);
  odswiezLicznik(licznikHist, when);
  wykres12Kreska(when.getTime());
  const threats = snapThreats.filter(t => !isNationalThreat(t));
  const planes = [...(snap?.aircraft || [])];
  // ADS-B jest odpytywane częściej niż powstają migawki. Zdarzenie wejścia lub
  // wyjścia z ostatnią pozycją wypełnia dwuminutową lukę jako półprzezroczysty
  // ślad. Nie jest sygnałem i nie wnosi punktów.
  const historyAdsbEvents = mergedWatchEvents(standalone ? [] : srvAdsbEvents, watchEvents, when.getTime());
  planes.push(...historicalAdsbGhosts(historyAdsbEvents, planes, when.getTime()));
  historyAdsbTime = when.getTime();
  historyAdsbByHex.clear();
  for (let i = 0; i < planes.length; i++) {
    const p = planes[i];
    planes[i] = {...p, foreign:isForeign(p), heli:isHeli(p.cat,p.type,p.desc),
      area:watchArea(p.lat,p.lon), observedAt:p.observedAt ?? historyAdsbTime};
    if (p.hex) historyAdsbByHex.set(p.hex, planes[i]);
  }
  hideCard();
  updateWatchBadge(planes.filter(p => p.foreign).length);
  if (document.getElementById("watch")?.open) fillWatch();
  // Obiekt, który pojawił się i zniknął między migawkami, dostaje przez chwilę półprzezroczysty
  // ślad — pozostałych nieobecnych w migawce nie dorysowujemy (duchyHistorii)
  const { duchy, poza } = duchyHistorii(sigs, new Set(threats.map(t => t.id).filter(Boolean)), widzianeWHistorii(snapyHistorii()), when.getTime());
  const historyThreats = threats.concat(duchy.map(s => {
    const d = s.details || {};
    return { id: d.track_id, type: d.type || "unknown", lat: d.lat, lon: d.lon,
      age_min: Math.max(0, Math.round((when.getTime() - Date.parse(s.ts)) / 60000)),
      heading: d.heading, confidenceLevel: d.confidence,
      uncertaintyKm: d.uncertainty_km, sourceCount: d.source_count,
      region: d.region, positionQuality: d.position_quality
        ?? d.source_metadata?.source_fields?.positionQuality, historicalOnly: true,
      areaOnly: d.area_only, straznik_position: d.position_approximate
        ? { quality:"approx", reason:d.position_reason, locality:d.position_locality } : null,
      pl_assessment: { dist_km: d.dist_km } };
  }));
  // punktacja z tamtej chwili — używa jej i mapa, i panel. Bierzemy gotowy wynik
  // z limitem klasy źródła (h.scores z backendu/silnika); fallback sumuje
  // counted_points, też limitowane — NIGDY surowe points (inaczej np. 4 rutynowe
  // strefy PAŻP dawały fałszywe 4.0 „WYSOKI PRIORYTET”).
  let perVoiv = h?.scores;
  if (!perVoiv) {
    perVoiv = {};
    for (const s of sigs)
      if (s.voivodeship) perVoiv[s.voivodeship] =
        (perVoiv[s.voivodeship] || 0) + (s.counted_points ?? s.points ?? 0);
  }
  /* Poziom województwa bierzemy Z OCENY SILNIKA (h.levels), a nie z progu
     punktowego. Od 1.7.74 czerwony wymaga klucza, więc 4+ pkt bez klucza to
     ŻÓŁTY — licząc z samych punktów historia malowała województwo na czerwono
     i pisała „WYSOKI PRIORYTET" tam, gdzie aplikacja pokazywała wtedy żółty
     (zgłoszenie czytelnika 24.09.2026). Zapas na starsze dane bez `levels`. */
  const poziomHist = (v, sc) => h?.levels?.[v]
    || (sc >= 4 ? "high" : sc >= 2 ? "elevated" : "none");
  histWoj = Object.fromEntries(ALL_VOIVS.map(v => [v, { score: perVoiv[v] || 0, level: poziomHist(v, perVoiv[v] || 0) }]));
  /* Widok powiatów (22.11.2026, user): gdy w tej chwili jakiś powiat miał żółty albo czerwony,
     wiersz pod suwakiem zaczyna się od powiatu z najwyższym poziomem — tak, jak liczy się alarm.
     Bez alarmu w powiatach (albo w widoku województw, albo migawka sprzed zapisu powiatów)
     zostaje dotychczasowe: województwo z najwyższą punktacją. */
  const powNaj = mapaPowiatow() ? najwyzszyPowiatHistorii(snap?.powiaty) : null;
  // poziom w wybranym momencie — kolor kciuka suwaka i podsumowanie
  const tp = timelinePoints[idx];
  const slider = document.getElementById("tb-slider");
  slider.dataset.level = tp?.level || "none";
  // liczba sygnałów jest klikalna: bez tego widać „12 sygnałów w oknie”, ale nie
  // sposób sprawdzić, jakie to były — a to najciekawsza część historii
  document.getElementById("tb-info").innerHTML =
    (powNaj
      ? `<b style="color:${powNaj.level === "high" ? "var(--red)" : "var(--amber)"}">`
        + `${LEVEL_LABEL[powNaj.level]} · ${esc(nazwaPowiatuMapy(powNaj.terc))}${powNaj.wiecej
          ? ` ${UI.t(`(+${powNaj.wiecej} pow.)`, `(+${powNaj.wiecej} counties)`, `(+${powNaj.wiecej} пов.)`)}` : ""}</b> · `
      : tp && tp.score > 0
      ? `<b style="color:${tp.level === "high" ? "var(--red)"
          : tp.level === "elevated" ? "var(--amber)" : "var(--muted)"}">`
        + `${pktTxt(tp.score)} ${UI.t("pkt", "pts", "бал.")}${tp.voiv ? ` · ${UI.t("woj.", "province", "воєв.")} ` + esc(UI.voiv(tp.voiv)) : ""}</b> · `
      : "")
    + `${licznikDrony(licznikHist.drony)} · ${licznikRakiety(licznikHist.rakiety)} · ${planes.filter(p => !p.historicalOnly).length} ${UI.t("maszyn w migawce", "aircraft in snapshot", "машин у знімку")}`
    + (planes.some(p => p.historicalOnly) ? ` + ${planes.filter(p => p.historicalOnly).length} ${UI.t("ostatnich obserwacji", "last observations", "останніх спостережень")}` : "") + " · "
    + (sigs.length
      ? `<button id="tb-sigs" class="linklike">${sigs.length} ${UI.t("sygnałów w oknie", "signals in the window", "сигналів у вікні")} ↗</button>`
      : (UI.t("brak sygnałów w oknie", "no signals in the window", "у вікні немає сигналів")))
    // czerwony powiat przy pustej mapie to nie błąd: sygnał liczy się jeszcze po zniknięciu obiektu
    + (poza ? ` · ${UI.t("z ostatniej godziny, już poza mapą", "from the last hour, already off the map", "за останню годину, вже не на мапі")}: ${poza}` : "");
  document.getElementById("tb-sigs")?.addEventListener("click", () => setPanel(true));

  if (mapReady) {   // dane lokalne (bufor w RAM) → mapę odświeżamy też podczas
                    // przewijania; scrubTo dławi do jednej klatki (rAF), więc płynnie
    // Never leave a live followed-aircraft track over historical positions.
    ustawDane("adsb-trail", emptyFC());
    ustawDane("slady", emptyFC());             // ślady „ostatni meldunek” są tylko na żywo
    // migawka nie zawiera śladów — rysujemy pozycje historyczne bez animacji
    ustawDane("threats", { type: "FeatureCollection",
      features: historyThreats.filter(t => t.lat != null).map(t => ({ type: "Feature",
        geometry: { type: "Point", coordinates: [t.lon, t.lat] },
        properties: { tid: String(t.id ?? ""), ...nmProps(t),
          type: TYPE_META[t.type] ? t.type : "unknown", heading: t.heading ?? 0,
          hdg_unknown: t.heading == null || t.pl_assessment?.heading_known === false || kursDomniemany(t),
          kurs_domn: kursDomniemany(t) ? Math.round(t.heading) : null,
          zgl: t.sourceCount ?? null, miejsce: t.locality ? placeName(t.locality) : "",
          color: (TYPE_META[t.type] || {}).color || "#8a93a6",
          confidence: t.confidenceLevel || "?", uncertainty: shownUncertaintyKm(t) ?? "?",
          unc_lot: uncertaintyParts(t)?.lot ?? 0,
          opis: t.historicalOnly
            ? `${threatLabelPL(t.type)} — ostatnia pozycja z sygnału; obiekt nie występował już w tej migawce`
            : threatDesc(t),
          historicalOnly: !!t.historicalOnly, dist_km: t.pl_assessment?.dist_km,
          ...pozycjaIPunkty(t, sigs),
          // nowy wygląd pokazuje „!” także w historii — według punktów z tamtej chwili
          ...(nowaMapa ? { counted: punktyObiektu(t.id, sigs).daje.length > 0 } : {}),
          // wiek meldunku zapisany w migawce (starsze migawki go nie mają — wtedy 0,
          // czyli obiekt rysuje się jak świeży, bez podpisu z wiekiem)
          age_min: snapAgeMin(t), age_label: ageLabel(snapAgeMin(t)),
          distance_text: threatDistanceText(t, t.pl_assessment?.dist_km),
          toward_pl: t.pl_assessment?.toward_pl === true,
          kurs_znany: t.pl_assessment?.toward_pl !== undefined,
          heading_known: t.pl_assessment?.heading_known !== false,
          course_off: courseOffsetDeg(t),
        na_cel: naKursieDoCelu(t), cel: naKursieDoCelu(t) && t.locality ? placeName(t.locality) : "",
          eta: etaHtml(t) } })) });
    ustawDane("trails", emptyFC());
    ustawDane("course", emptyFC());
    ustawDane("adsb-course", emptyFC());
    // Okrąg niepewności także w historii, z wiekiem meldunku z migawki — wcześniej
    // warstwa była tu czyszczona, więc w podglądzie historii okręgu nie było wcale.
    ustawDane("uncertainty", { type: "FeatureCollection",
      features: historyThreats.filter(t => t.lat != null).flatMap(t => {
        const km = shownUncertaintyKm(t);
        return km ? [{ type: "Feature", properties: { color: (TYPE_META[t.type] || {}).color || "#8a93a6",
                                                      tid: String(t.id ?? ""), apx: isApproxPosition(t),
                                                      dist_km: t.pl_assessment?.dist_km ?? null },
          geometry: { type: "Polygon", coordinates: circleCoords(t.lat, t.lon, km) } }] : [];
      }) });
    ustawDane("adsb", { type: "FeatureCollection",
      features: planes.map(p => ({ type: "Feature",
        geometry: { type: "Point", coordinates: [p.lon, p.lat] },
        properties: { ...(nowaMapa ? { hdg_unknown: p.track == null, nm_kod: p.type || "", nm_klasa: nowaMapa.klasaSamolotu(p.type, isHeli(p.cat, p.type, p.desc), acRole(p.type, p.desc)) } : {}),
          track: p.track ?? 0, callsign: p.callsign, hex: p.hex,
          actype: p.type, desc: p.desc, alt: p.alt, gs: p.gs, reg: p.reg,
          heli: isHeli(p.cat, p.type, p.desc), foreign: !!p.foreign,
          niepewna: !!p.niepewna, historicalOnly: !!p.historicalOnly } })) });
    // kolorowanie województw wg sygnałów z tamtego momentu
    for (const v of ALL_VOIVS) {
      const sc = perVoiv[v] || 0;
      ustawStan("voiv", v, { score: Math.min(sc, 8), level: poziomHist(v, sc), spill: !!h?.spill?.[v] });
    }
    // powiaty z tamtej chwili — migawki zapisują je od 1.8.10 (21.11.2026); starsze ich
    // nie mają (powHistoria = null) i karta powiatu mówi wtedy, że zapisu nie ma
    powHistoria = snap && Object.prototype.hasOwnProperty.call(snap, "powiaty") ? (snap.powiaty || {}) : null;
    powHistoriaPkt = snap?.powiaty_pkt && typeof snap.powiaty_pkt === "object" ? snap.powiaty_pkt : null;
    updatePowStates(powHistoria || {}, powHistoriaPkt);
    // plakietka poziomu z tej samej chwili co mapa (strzałki ‹ › przełączają powiaty z migawki)
    const banerHist = document.getElementById("my-banner"), powHist = powiatyWHistorii();
    if (banerHist && powHist?.length) rysujBanerPowiatu(banerHist, powHist);
  }

  renderHistoryPanel(sigs, perVoiv, when, ageMin, poziomHist, h?.podtrzymanie || {});
  renderObservationLists({neptun:{threats}, adsb:{aircraft:planes}});
}

/* Panel w trybie historii: karty województw i lista sygnałów z WYBRANEGO
   momentu, a nie z teraz. Bez tego karty pokazywałyby bieżącą punktację obok
   historycznej listy sygnałów — dwie różne chwile w jednym widoku. */
/* „−357 min” czytało się źle na suwaku historii — od godziny wzwyż „−5 h 57 min”. */
function histAgo(ageMin) {
  const h = Math.floor(ageMin / 60), m = ageMin % 60;
  return h ? `−${h} h${m ? ` ${m} min` : ""}` : `−${ageMin} min`;
}
/* Karty województw w historii zwijają się dotknięciem jak na żywo (zgłoszenie
   18.10.2026: w historii karta zostawała rozwinięta). Domyślnie rozwinięte —
   zapamiętujemy tylko zwinięte, żeby przesuwanie suwaka ich nie otwierało. */
const histZwiniete = new Set();
function renderHistoryPanel(sigs, perVoiv, when, ageMin,
                            poziom = (v, sc) => sc >= 4 ? "high" : sc >= 2 ? "elevated" : "none",
                            podtrzymanie = {}) {
  const banner = `<div class="hist-banner">${UI.t("PODGLĄD HISTORII", "HISTORY VIEW", "ПЕРЕГЛЯД ІСТОРІЇ")} —
    ${when.toLocaleTimeString(UI.t("pl-PL", "en-GB", "uk-UA"), { hour: "2-digit", minute: "2-digit" })}
    ${ageMin > 1 ? `(${histAgo(ageMin)})` : (UI.t("(teraz)", "(now)", "(зараз)"))}
    <span>${UI.t("dane sprzed chwili wybranej suwakiem, nie na żywo", "data from the time selected on the slider, not live", "дані з моменту, обраного повзунком, а не наживо")}${
    histZonesData
      ? UI.t(" · strefy PAŻP z tamtej chwili", " · PAŻP zones as they were then", " · зони PAŻP на той момент")
      : UI.t(" · z tej chwili nie mamy zapisu stref PAŻP, więc są ukryte", " · no PAŻP zone record for this moment, so they are hidden", " · для цього моменту немає запису зон PAŻP, тому вони приховані")}</span></div>`;

  const shown = Object.entries(perVoiv)
    .filter(([, sc]) => sc > 0)
    .sort((a, b) => b[1] - a[1]);
  const cards = shown.map(([name, sc]) => {
    const lvl = poziom(name, sc);
    const own = sigs.filter(s => s.voivodeship === name);
    const otwarta = !histZwiniete.has(name);
    return `<div class="voiv-card level-${lvl}${otwarta ? " open" : ""}" data-voiv="${esc(name)}">
      <button type="button" class="voiv-head" aria-expanded="${otwarta}"><span class="voiv-name">${esc(UI.voiv(name))}</span>
        <span class="voiv-score">${pktTxt(sc)} ${UI.t("pkt", "pts", "бал.")}</span></button>
      <div class="voiv-level">${lvl === "none" ? (UI.t("poniżej progu", "below threshold", "нижче порога")) : LEVEL_LABEL[lvl]}</div>
      ${podtrzymanieHTML(podtrzymanie[name])}
      <div class="voiv-breakdown">${sigList(own)}</div></div>`;
  }).join("");

  document.getElementById("voiv-cards").innerHTML = banner +
    (cards || `<div class="fineprint">${UI.t("W tej chwili żadne województwo nie miało punktów.", "No province had points at this time.", "Цієї миті жодне воєводство не мало балів.")}</div>`);
  document.getElementById("signal-list").innerHTML =
    sigList(sigs) || `<div class="fineprint">${UI.t("brak sygnałów w tym oknie", "no signals in this window", "у цьому вікні немає сигналів")}</div>`;
  // ta sama obsługa co na żywo: klik na całej karcie (Enter/spacja na nagłówku bąbelkuje)
  document.querySelectorAll("#voiv-cards .voiv-card[data-voiv]").forEach(el =>
    el.addEventListener("click", () => {
      const open = el.classList.toggle("open");
      if (open) histZwiniete.delete(el.dataset.voiv); else histZwiniete.add(el.dataset.voiv);
      el.querySelector(".voiv-head")?.setAttribute("aria-expanded", String(open));
    }));
  // strona „Powiaty” w historii — powiaty z wybranej chwili (panel-powiaty.js, 1.8.12)
  if (typeof window.rysujPanelPowiatow === "function") window.rysujPanelPowiatow();
}

document.getElementById("btn-history").onclick = () => toggleHistory();
document.getElementById("tb-live").onclick = () => exitHistory();
/* Etykieta czasu z PAMIĘCI (histTimes/timelinePoints, bez fetch/mapy) — dzięki
   temu sam suwak przesuwa się płynnie niezależnie od sieci i renderu. */
function quickLabel(idx) {
  const ts = histTimes[idx];
  if (!ts) return;
  const when = new Date(ts);
  const ageMin = Math.round((Date.now() - when.getTime()) / 60000);
  document.getElementById("tb-label").textContent =
    when.toLocaleTimeString(UI.t("pl-PL", "en-GB", "uk-UA"), { hour: "2-digit", minute: "2-digit" })
    + (ageMin > 1 ? ` (${histAgo(ageMin)})` : (UI.t(" (teraz)", " (now)", " (зараз)")));
  dopasujNaglowekHistorii();
  document.getElementById("tb-slider").setAttribute("aria-valuetext", document.getElementById("tb-label").textContent);
  document.getElementById("tb-slider").dataset.level = timelinePoints[idx]?.level || "none";
  syncTbControls(idx);
}

/* Przewijanie suwaka: dane są LOKALNE (bufor w RAM), więc render jest szybki i
   mapa może podążać na żywo. Żeby nie robić więcej niż jednej klatki na odświeżenie
   ekranu, dławimy przez requestAnimationFrame — etykieta rusza od razu (quickLabel),
   a mapa/panel dogania najświeższą pozycję raz na klatkę. Bez sieci per pozycja. */
let _scrubRaf = 0, _scrubIdx = -1;
function scrubTo(idx) {
  quickLabel(idx);
  _scrubIdx = idx;
  if (_scrubRaf) return;
  _scrubRaf = requestAnimationFrame(() => { _scrubRaf = 0; showHistoryAt(_scrubIdx); });
}
document.getElementById("tb-slider").addEventListener("input", (e) => { stopHistPlay(); scrubTo(+e.target.value); });

/* ── przyciski przewijania historii (17.09.2026) ─────────────────────────────
   Krok liczymy po czasie migawek, nie po indeksie: migawki bywają co minutę,
   ale po przerwie w działaniu aplikacji między nimi jest dziura. Skok do alarmu
   = początek najbliższego okresu z poziomem podwyższonym albo wysokim. */
const TB_LABELS = {
  pl: { start: ["−12 h", "Początek historii (12 godzin wstecz)"],
        "prev-alarm": ["alarm", "Poprzedni alarm"], back10: ["−10", "10 minut wstecz"],
        back1: ["−1", "1 minuta wstecz (przytrzymaj, aby przewijać)"],
        play: ["", "Odtwarzaj / pauza"], fwd1: ["+1", "1 minuta do przodu (przytrzymaj, aby przewijać)"],
        fwd10: ["+10", "10 minut do przodu"], "next-alarm": ["alarm", "Następny alarm"],
        end: ["koniec", "Najnowsza migawka"], group: "Sterowanie historią", speed: "Prędkość odtwarzania" },
  uk: { start: ["−12 год", "Початок історії (12 годин тому)"],
        "prev-alarm": ["тривога", "Попередня тривога"], back10: ["−10", "10 хвилин назад"],
        back1: ["−1", "1 хвилина назад (утримуйте, щоб прокручувати)"],
        play: ["", "Відтворення / пауза"], fwd1: ["+1", "1 хвилина вперед (утримуйте, щоб прокручувати)"],
        fwd10: ["+10", "10 хвилин вперед"], "next-alarm": ["тривога", "Наступна тривога"],
        end: ["кінець", "Найновіший знімок"], group: "Керування історією", speed: "Швидкість відтворення" },
  en: { start: ["−12 h", "Start of history (12 hours back)"],
        "prev-alarm": ["alert", "Previous alert"], back10: ["−10", "10 minutes back"],
        back1: ["−1", "1 minute back (hold to keep scrolling)"],
        play: ["", "Play / pause"], fwd1: ["+1", "1 minute forward (hold to keep scrolling)"],
        fwd10: ["+10", "10 minutes forward"], "next-alarm": ["alert", "Next alert"],
        end: ["end", "Latest snapshot"], group: "History controls", speed: "Playback speed" },
};
function labelTbControls() {
  const L = TB_LABELS[UI.t("pl", "en", "uk")];
  document.getElementById("tb-controls").setAttribute("aria-label", L.group);
  for (const b of document.querySelectorAll("#tb-controls .tb-btn")) {
    const [caption, title] = L[b.dataset.act];
    b.querySelector("small").textContent = caption;
    b.title = title; b.setAttribute("aria-label", title);
  }
  const sp = document.getElementById("tb-speed");
  sp.title = L.speed; sp.setAttribute("aria-label", `${L.speed}: ×${histSpeed}`);
}
function dopasujPodpisyHistorii() {
  const c = document.getElementById("tb-controls");
  if (!c || !c.offsetWidth) return;
  c.classList.remove("bez-podpisow");
  if ([...c.querySelectorAll(".tb-btn small")].some(s => s.offsetWidth && s.scrollWidth > s.clientWidth + 1))
    c.classList.add("bez-podpisow");
}
function histIdx() { return +document.getElementById("tb-slider").value || 0; }
function histGo(idx) {
  const last = histTimes.length - 1;
  if (last < 0) return;
  idx = Math.max(0, Math.min(last, idx));
  document.getElementById("tb-slider").value = String(idx);
  scrubTo(idx);
}
/* indeks migawki o `minutes` od bieżącej (co najmniej jedna migawka dalej).
   Liczymy w MINUTACH ETYKIETY, nie w sekundach (zgłoszenie usera 11.10.2026):
   najnowsza migawka bywa nagrana przez aplikację (np. 10:00:05), a serwer
   zapisuje je o pełnej minucie + kilkanaście sekund (09:59:16). Przy porównaniu
   co do sekundy 09:59:16 była „za późno” na cel 09:59:05 i pierwsze „−1 min”
   skakało z 10:00 na 09:58. */
function histStepIdx(idx, minutes) {
  const minuta = (i) => Math.floor(Date.parse(histTimes[i]) / 60000);
  const cel = minuta(idx) + minutes;
  if (minutes > 0) {
    for (let i = idx + 1; i < histTimes.length; i++) if (minuta(i) >= cel) return i;
    return histTimes.length - 1;
  }
  for (let i = idx - 1; i >= 0; i--) if (minuta(i) <= cel) return i;
  return 0;
}
function alarmStarts() {
  const lv = (i) => timelinePoints[i]?.level && timelinePoints[i].level !== "none";
  const out = [];
  for (let i = 0; i < timelinePoints.length; i++) if (lv(i) && !lv(i - 1)) out.push(i);
  return out;
}
function prevAlarmIdx(idx) { const s = alarmStarts().filter(i => i < idx); return s.length ? s[s.length - 1] : -1; }
function nextAlarmIdx(idx) { return alarmStarts().find(i => i > idx) ?? -1; }
function syncTbControls(idx) {
  const last = histTimes.length - 1;
  for (const b of document.querySelectorAll("#tb-controls .tb-btn")) {
    const a = b.dataset.act;
    b.disabled = (["start", "back10", "back1"].includes(a) && idx <= 0)
      || (["end", "fwd10", "fwd1"].includes(a) && idx >= last)
      || (a === "prev-alarm" && prevAlarmIdx(idx) < 0)
      || (a === "next-alarm" && nextAlarmIdx(idx) < 0);
  }
}
let histPlayTimer = null, histSpeed = 1;
const HIST_PLAY_MS = 500;       // ×1: minuta historii na pół sekundy
function stopHistPlay() {
  if (histPlayTimer) { clearInterval(histPlayTimer); histPlayTimer = null; }
  document.querySelector('#tb-controls [data-act="play"]')?.classList.remove("playing");
}
function startHistPlay() {
  stopHistPlay();
  if (histIdx() >= histTimes.length - 1) histGo(0);      // z końca odtwarzamy od początku
  document.querySelector('#tb-controls [data-act="play"]').classList.add("playing");
  histPlayTimer = setInterval(() => {
    const idx = histIdx();
    if (!histMode || idx >= histTimes.length - 1) return stopHistPlay();
    histGo(histStepIdx(idx, 1));
  }, HIST_PLAY_MS / histSpeed);
}
function tbAction(act) {
  const idx = histIdx();
  if (act === "play") return histPlayTimer ? stopHistPlay() : startHistPlay();
  stopHistPlay();
  const target = act === "start" ? 0
    : act === "end" ? histTimes.length - 1
    : act === "back1" ? histStepIdx(idx, -1) : act === "fwd1" ? histStepIdx(idx, 1)
    : act === "back10" ? histStepIdx(idx, -10) : act === "fwd10" ? histStepIdx(idx, 10)
    : act === "prev-alarm" ? prevAlarmIdx(idx) : act === "next-alarm" ? nextAlarmIdx(idx) : -1;
  if (target >= 0) histGo(target);
}
/* Przytrzymanie ±1 i ±10 przewija dalej. Pierwszy krok od razu na pointerdown,
   powtarzanie po 400 ms co 120 ms; klik z klawiatury (detail 0) idzie przez click. */
(() => {
  let holdTimer = null, repeatTimer = null, pressedAct = null;
  const REPEAT = ["back1", "fwd1", "back10", "fwd10"];
  const release = () => { clearTimeout(holdTimer); clearInterval(repeatTimer); holdTimer = repeatTimer = null; };
  const ctl = document.getElementById("tb-controls");
  ctl.addEventListener("pointerdown", (e) => {
    const b = e.target.closest(".tb-btn");
    if (!b || b.disabled || !REPEAT.includes(b.dataset.act)) return;
    pressedAct = b.dataset.act;
    tbAction(pressedAct);
    release();
    holdTimer = setTimeout(() => { repeatTimer = setInterval(() => tbAction(pressedAct), 120); }, 400);
  });
  for (const ev of ["pointerup", "pointercancel", "pointerleave"]) ctl.addEventListener(ev, release);
  ctl.addEventListener("click", (e) => {
    const b = e.target.closest(".tb-btn");
    if (!b || b.disabled) return;
    if (REPEAT.includes(b.dataset.act) && e.detail !== 0) return;   // obsłużone w pointerdown
    tbAction(b.dataset.act);
  });
  document.getElementById("tb-speed").addEventListener("click", () => {
    histSpeed = histSpeed === 1 ? 2 : histSpeed === 2 ? 4 : 1;
    const sp = document.getElementById("tb-speed");
    sp.textContent = `×${histSpeed}`;
    sp.setAttribute("aria-label", `${TB_LABELS[UI.t("pl", "en", "uk")].speed}: ×${histSpeed}`);
    if (histPlayTimer) startHistPlay();
  });
})();
document.getElementById("tb-slider").addEventListener("change", (e) => {
  if (_scrubRaf) { cancelAnimationFrame(_scrubRaf); _scrubRaf = 0; }
  showHistoryAt(+e.target.value);
});

/* ── UI: ustawienia (moja lokalizacja), 3D, panel ────────────────────────── */
const dlg = document.getElementById("settings");
/* Rezygnacja z alarmów na tym telefonie (zgłoszenie 14.09.2026): mapa działa,
   ale telefon wypisuje się ze wszystkich województw i nie pokazuje ostrzeżeń o zgodach. */
const ALERTS_OFF_KEY = "straznik_alerts_off", BGWARN_HIDDEN_KEY = "straznik_bgwarn_hidden";
function alertsOff() { try { return localStorage.getItem(ALERTS_OFF_KEY) === "1"; } catch { return false; } }
/* 1.8.08: zamknięcie Ustawień wysyłało synchronizację zawsze, także bez żadnej zmiany.
   Na Androidzie przy 0 miejsc było to wypisanie z 16 tematów, które nakładało się na
   zapis miejsca chwilę później (wyścig z 7.11.2026). Przy zamknięciu okna synchronizujemy
   więc tylko wtedy, gdy zmieniło się to, co idzie do warstwy natywnej. Start aplikacji,
   zgoda na powiadomienia i zmiana miejsc synchronizują zawsze. */
let ostatniaSynchronizacja = null;
function syncObservedRegions(opcje = {}) {
  const regions=alertsOff()?[]:(Places?.observedVoivodeships(savedPlaces)||[]);
  // etap 3: powiaty miejsc (same numery TERYT) i tor wskazany przez serwer
  const powiaty=alertsOff()?[]:powiatyDoTematow(), tematy=torTematow();
  const klucz=JSON.stringify([regions, alertsOff(), myVoiv()||"", powiaty, tematy]);
  if(opcje.tylkoPoZmianie && klucz===ostatniaSynchronizacja) return Promise.resolve();
  ostatniaSynchronizacja=klucz;
  if(!IS_APP) syncBrowserPushRegion().catch(()=>{});
  const plugin=BG();
  // alertsOff trafia też do usługi FCM (odrzuca alarmy, zanim wypisanie dotrze do Firebase)
  if(plugin?.setObservedVoivodeships) return plugin.setObservedVoivodeships({voivodeships:regions, powiaty, tematy, alertsOff:alertsOff()});
  return plugin?.setHomeVoivodeship?.({voivodeship:myVoiv()||""});
}
/* Zgłoszenie z Google Play (17.11.2026, Huawei P30 Pro, 1.8.08): „wyznaczyłem 7 miejsc,
   a program pokazuje tylko mój region i 4 miejsca”. Zapisanych było 8 — linia wymieniała
   tylko WOJEWÓDZTWA i tylko te z włączonymi alarmami, więc wyglądała jak lista miejsc,
   w której część zginęła. Teraz mówi wprost: ile miejsc, w ilu województwach, które
   miejsca dają alarmy i które są zapisane bez alarmów (nowe miejsce ma je wyłączone). */
function renderPlacesSummary() {
  const el=document.getElementById("places-summary"); if(!el)return;
  if(!savedPlaces.length){el.textContent=UI.t("Nie zapisano jeszcze żadnego miejsca.", "No saved places yet.", "Ще не збережено жодного місця.");return;}
  el.textContent=opisMiejsc(savedPlaces);
}
function opisMiejsc(miejsca) {
  const n=miejsca.length, k=new Set(miejsca.map(p=>p.region)).size;
  const alarmy=Places.observedVoivodeships(miejsca)
    .map(v=>`${UI.voiv(v)} (${miejsca.filter(p=>p.region===v&&p.alerts).map(p=>p.name).join(", ")})`).join("; ");
  const bez=miejsca.filter(p=>!p.alerts).map(p=>p.name).join(", ");
  return UI.t(
    `Zapisane miejsca: ${n} z 8, w ${k} ${k===1?"województwie":"województwach"}. Alarmy dla: ${alarmy||"brak"}.${bez?` Bez alarmów: ${bez}.`:""}`,
    `Saved places: ${n} of 8, in ${k} ${k===1?"province":"provinces"}. Alerts for: ${alarmy||"none"}.${bez?` No alerts: ${bez}.`:""}`,
    `Збережені місця: ${n} з 8, у ${k} ${k===1?"воєводстві":"воєводствах"}. Сповіщення для: ${alarmy||"немає"}.${bez?` Без сповіщень: ${bez}.`:""}`);
}
let wojPrzedUstawieniami = null;   // region sprzed otwarcia ustawień — mapa skacze tylko po zmianie
let ustawieniaZMenu = false;
function openSettings({ zMenu = false } = {}) {
  wojPrzedUstawieniami = myVoiv() || "";
  // „‹ Menu” tylko, gdy Ustawienia otwarto z Menu (zgłoszenie 17.10.2026)
  ustawieniaZMenu = zMenu;
  dlg.classList.toggle("z-menu", zMenu);
  const doMenu = document.getElementById("set-do-menu-t");
  if (doMenu) doMenu.textContent = UI.t("Menu", "Menu", "Меню");
  UI.previewSettings?.(UI.lang || "pl");
  const alertsBox = document.getElementById("set-alerts-on");
  if (alertsBox) alertsBox.checked = !alertsOff();
  refreshBgStatus();
  const sel = document.getElementById("set-voiv");
  sel.innerHTML = `<option value="">— ${UI.t("nie wybrano", "not selected", "не вибрано")} —</option>` +
    ALL_VOIVS.map(v => `<option value="${esc(v)}"${v === myVoiv() ? " selected" : ""}>${esc(UI.voiv(v))}</option>`).join("");
  const langSel = document.getElementById("set-lang"); if (langSel) langSel.value = UI.lang || "pl";
  document.getElementById("set-api").value = localStorage.getItem("straznik_api") || "";
  renderPlacesSummary();
  pokazStartUstawien();
  dlg.showModal();
}
document.getElementById("btn-settings").onclick = () => openSettings({ zMenu: true });
/* 1.7.98 (zgłoszenie usera 18.10.2026): każde okno otwarte z Menu ma na górze „‹ Menu”
   — Ustawienia, O aplikacji, Obce maszyny, Legenda. Klasa z-menu na oknie pokazuje
   przycisk; otwarcie z innego miejsca (link, skrót, panel) ją zdejmuje. */
function oznaczZMenu(el, zMenu) {
  if (!el) return;
  el.classList.toggle("z-menu", !!zMenu);
  el.querySelectorAll(".do-menu-t").forEach(s => { s.textContent = UI.t("Menu", "Menu", "Меню"); });
}
document.addEventListener("click", (e) => {
  const b = e.target.closest(".do-menu");
  if (!b) return;
  const okno = b.closest("dialog");
  if (okno) okno.close();
  // legenda to panel, nie okno; NIE przez btn-legend.click() — to wiersz Menu, który
  // po 60 ms sam zamyka arkusz Menu
  else if (b.closest("#legend")) {
    document.getElementById("legend").classList.add("hidden");
    document.getElementById("btn-legend").classList.remove("active");
  }
  const menu = document.getElementById("more-sheet");
  if (menu && !menu.open) menu.showModal();
});
function wrocDoMenu() {
  dlg.close();
  const menu = document.getElementById("more-sheet");
  if (menu && !menu.open) menu.showModal();
}
document.getElementById("set-do-menu")?.addEventListener("click", wrocDoMenu);

/* Ustawienia v4 (przegląd UI 14.10.2026): ekran startowy z gotowością alarmu
   i wierszami sekcji; sekcja otwiera się w tym samym arkuszu o stałej wysokości.
   Wiersze to dawne zakładki .set-tab — każde miejsce, które otwiera sekcję
   kliknięciem `.set-tab[data-pane=…]`, działa bez zmian. */
function pokazStartUstawien(jezyk = UI.lang) {
  dlg.classList.add("na-starcie"); dlg.classList.remove("w-sekcji");
  document.querySelectorAll("#settings .set-pane").forEach(p => p.hidden = true);
  dlg.scrollTop = 0;
  odswiezWartosciUstawien(jezyk);
  renderGotowosc(jezyk);
}
function pokazSekcjeUstawien(pane) {
  dlg.classList.remove("na-starcie"); dlg.classList.add("w-sekcji");
  document.querySelectorAll("#settings .set-pane").forEach(p => p.hidden = p.dataset.pane !== pane);
  dlg.scrollTop = 0;
  if (dlg.open) document.getElementById("set-wstecz")?.focus();
}
document.querySelectorAll("#settings .set-tab").forEach(tab =>
  tab.addEventListener("click", () => pokazSekcjeUstawien(tab.dataset.pane)));
document.getElementById("set-wstecz")?.addEventListener("click", () => {
  const byla = dlg.querySelector(".set-pane:not([hidden])")?.dataset.pane;
  pokazStartUstawien(document.getElementById("set-lang")?.value || UI.lang);
  dlg.querySelector(`.set-tab[data-pane="${byla}"]`)?.focus();   // fokus wraca do wiersza
});
/* Systemowe „wstecz” i Esc wysyłają „cancel”: z sekcji wracamy do ekranu
   startowego, dopiero z niego zamykamy okno. */
dlg.addEventListener("cancel", (e) => {
  if (!dlg.classList.contains("w-sekcji")) {
    // z ekranu startowego: jeśli przyszło się z Menu, „wstecz” wraca do Menu
    if (dlg.classList.contains("z-menu")) { e.preventDefault(); wrocDoMenu(); }
    return;
  }
  e.preventDefault();
  document.getElementById("set-wstecz")?.click();
});

/* Wartości przy wierszach ekranu startowego — co jest teraz ustawione. */
function odswiezWartosciUstawien(jezyk = UI.lang) {
  const T = (pl, en, uk) => jezyk === "pl" ? pl : jezyk === "uk" ? (uk !== undefined ? uk : en) : en;
  const wpisz = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
  wpisz("sv-alarmy", IS_APP && alertsOff() ? T("wyłączone", "off", "вимкнено") : T("włączone", "on", "увімкнено"));
  wpisz("sv-miejsca", `${savedPlaces.length} ${T("z", "of", "з")} 8`);
  const tryb = czerwonyTryb();
  wpisz("sv-dzwiek", !IS_APP || IS_IOS ? ""
    : tryb === "wibracja" ? T("wibracja", "vibration", "вібрація")
    : tryb === "zwykle" ? T("zwykłe", "normal", "звичайне") : T("syrena", "siren", "сирена"));
  // sekcja „Mapa”: jak rysujemy drony i rakiety (najczęściej zmieniane ustawienie trasy)
  const tr = trailMode("neptun");
  wpisz("sv-mapa", tr === "off" ? T("bez tras", "no tracks", "без шляхів")
    : tr === "course" ? T("trasa i kierunek", "track and heading", "шлях і напрямок")
    : T("przebyta trasa", "flown track", "пройдений шлях"));
  wpisz("sv-aplikacja", { pl: "Polski", en: "English", uk: "Українська" }[jezyk] || "");
}

/* Gotowość alarmu: lista warunków, od których zależy, czy alarm w ogóle może
   dotrzeć. Uczciwie: to są ZGODY i ustawienia, a nie obietnica, że alarm
   przyjdzie — dlatego „wszystko na miejscu”, a nie „alarm dotrze”. */
let gotowoscNr = 0;
async function renderGotowosc(jezyk = UI.lang) {
  const box = document.getElementById("gotowosc");
  if (!box) return;
  const nr = ++gotowoscNr;
  const T = (pl, en, uk) => jezyk === "pl" ? pl : jezyk === "uk" ? (uk !== undefined ? uk : en) : en;
  // Moduł natywny przy zimnym starcie odpowiada nawet kilka sekund — bez tego
  // karta wskakiwała znikąd, gdy człowiek już czytał wiersze pod nią.
  if (!box.innerHTML) box.innerHTML = `<p class="got-sprawdzam">${esc(T("Sprawdzam zgody i ustawienia…", "Checking permissions and settings…", "Перевіряю дозволи й налаштування…"))}</p>`;
  const punkty = [];
  const woj = Places.observedVoivodeships(savedPlaces).length > 0 || !!myVoiv();
  punkty.push({ ok: woj, tekst: T("Województwo do alarmów", "Province for alerts", "Воєводство для тривог"),
    napraw: () => pokazSekcjeUstawien("miejsca") });
  const plugin = BG();
  let s = null;
  if (plugin) { try { s = await plugin.status(); } catch {} }
  if (IS_APP) {
    punkty.push({ ok: !alertsOff(), tekst: T("Alarmy włączone na tym telefonie", "Alerts on for this phone", "Тривоги ввімкнено на цьому телефоні"),
      napraw: () => pokazSekcjeUstawien("alarmy") });
    punkty.push({ ok: s ? s.notificationsAllowed !== false : true, tekst: T("Zgoda na powiadomienia", "Notification permission", "Дозвіл на сповіщення"),
      napraw: () => document.getElementById("btn-notif-settings")?.click() });
    if (s && !IS_IOS && (s.sdk || 0) >= 34)
      punkty.push({ ok: s.fullScreenAllowed !== false, tekst: T("Alarm pełnoekranowy", "Full-screen alert", "Повноекранна тривога"),
        napraw: () => document.getElementById("btn-fullscreen")?.click() });
    if (s && !IS_IOS)
      punkty.push({ ok: !usypiaAplikacje(s), tekst: T("Bateria nie usypia Strażnika", "Battery does not put Strażnik to sleep", "Батарея не присипляє Strażnika"),
        napraw: () => document.getElementById("btn-battery")?.click() });
  } else {
    const perm = await notifPermission();
    punkty.push({ ok: perm === "granted" && notifWanted(), tekst: T("Powiadomienia w przeglądarce", "Browser notifications", "Сповіщення в браузері"),
      napraw: () => pokazSekcjeUstawien("alarmy") });
  }
  if (nr !== gotowoscNr) return;              // w międzyczasie przyszło nowsze wywołanie
  const ok = punkty.filter(p => p.ok).length;
  const wszystko = ok === punkty.length;
  const procent = Math.round(ok / punkty.length * 100);
  box.classList.toggle("komplet", wszystko);
  box.innerHTML = `<div class="got-glowa">
      <div class="got-pierscien" style="--got:${procent}%" aria-hidden="true"><span>${ok}/${punkty.length}</span></div>
      <div><b>${esc(wszystko ? T("Wszystko na miejscu", "All set", "Усе на місці") : T("Alarm może nie dotrzeć", "Alerts may not reach you", "Тривога може не дійти"))}</b>
      <p>${esc(wszystko ? T("Zgody i ustawienia potrzebne do alarmów są włączone.", "The permissions and settings alerts need are on.", "Дозволи й налаштування, потрібні для тривог, увімкнено.")
                        : T("Popraw zaznaczone niżej — bez tego alarm może nie przyjść.", "Fix the items below — without them an alert may not arrive.", "Виправте позначене нижче — без цього тривога може не надійти."))}</p></div>
    </div>
    <ul class="got-lista">${punkty.map((p, i) => `<li class="${p.ok ? "ok" : "brak"}">
      <svg viewBox="0 0 24 24" aria-hidden="true">${p.ok ? '<path d="M5 12.5l4.5 4.5L19 7.5"/>' : '<path d="M12 7v6M12 17h.01"/>'}</svg>
      <span>${esc(p.tekst)}<span class="sr-only">: ${esc(p.ok ? T("w porządku", "OK", "гаразд") : T("wymaga poprawy", "needs fixing", "потребує виправлення"))}</span></span>
      ${p.ok ? "" : `<button type="button" class="chip" data-got="${i}">${esc(T("Popraw", "Fix", "Виправити"))}</button>`}</li>`).join("")}</ul>`;
  box.querySelectorAll("[data-got]").forEach(b =>
    b.addEventListener("click", () => punkty[Number(b.dataset.got)].napraw()));
}

/* Język: podgląd w oknie od razu, zmiana całej aplikacji dopiero przyciskiem —
   wymaga ponownego uruchomienia (wcześniej robił to wspólny „Zapisz”). */
document.getElementById("set-lang")?.addEventListener("change", (event) => {
  UI.previewSettings?.(event.target.value);
  refreshBgStatus(event.target.value);
  odswiezWartosciUstawien(event.target.value);
  const btn = document.getElementById("set-lang-zastosuj");
  if (btn) btn.hidden = event.target.value === (UI.lang || "pl");
});
document.getElementById("set-lang-zastosuj")?.addEventListener("click", () => {
  const next = document.getElementById("set-lang")?.value || "pl";
  localStorage.setItem("straznik_lang", next);
  setTimeout(() => location.reload(), 100);
});
document.getElementById("set-api-zapisz")?.addEventListener("click", () => {
  const api = document.getElementById("set-api").value.trim();
  if (api && !validBackendUrl(api)) {
    alert("Własny serwer wymaga adresu HTTPS bez loginu, hasła, parametrów ani fragmentu. Wpisz bezpieczny adres lub wyczyść pole, aby wybrać serwer Strażnika.");
    return;
  }
  if (api === (localStorage.getItem("straznik_api") || "")) return;
  if (api) localStorage.setItem("straznik_api", api); else localStorage.removeItem("straznik_api");
  setTimeout(() => location.reload(), 100);
});
/* Zamknięcie okna robi to, co dawniej „Zapisz” poza językiem i serwerem:
   ustawienia działają od razu, więc mapa i panel muszą to zobaczyć. Podgląd
   języka, którego nie zatwierdzono przyciskiem, wraca do zapisanego. */
dlg.addEventListener("close", () => {
  UI.previewSettings?.(UI.lang || "pl");
  const v = myVoiv() || "";
  syncObservedRegions({ tylkoPoZmianie: true });
  if (mapReady) {
    for (const id of ["my-voiv", "my-voiv-glow"])
      if (map.getLayer(id)) map.setFilter(id, ["==", ["get", "nazwa"], v || "—"]);
    if (v !== wojPrzedUstawieniami) goHome();   // mapa skacze tylko, gdy region się zmienił
  }
  if (state) renderPanel();
});

/* ── Moje miejsca: zapis lokalny, bez geokodowania i ruchu w tle ── */
const placesDlg=document.getElementById("places-dialog");
let placeDraft=null, placeSnapshot="";
const placeEl=id=>document.getElementById(id);
const placeText=(pl,en,uk)=>UI.t(pl,en,uk);
function draftFromForm(){const pw=placeEl("place-powiat"),powiat=pw&&!pw.disabled&&!placeEl("place-powiat-row").hidden?pw.value:(placeDraft?.powiat||"");return Places.clean({id:placeEl("place-id").value,name:placeEl("place-name").value,precision:placeEl("place-precision").value,region:placeEl("place-region").value,gps:placeDraft?.gps||null,alerts:placeEl("place-alerts").checked,powiat});}
function placeDirty(){return placeSnapshot&&JSON.stringify(draftFromForm())!==placeSnapshot;}
function fillPlace(place){
  placeDraft=Places.clean(place); placeSnapshot=JSON.stringify(placeDraft);
  placeEl("place-id").value=placeDraft.id; placeEl("place-name").value=placeDraft.name; placeEl("place-precision").value=placeDraft.precision; placeEl("place-region").value=placeDraft.region; placeEl("place-alerts").checked=placeDraft.alerts; placeEl("place-feedback").textContent="";
  placeEl("place-delete").hidden=!savedPlaces.some(p=>p.id===placeDraft.id);
  // inne miejsce: pole powiatu bierze wybór z miejsca, nie z poprzednio pokazanego
  if(placeEl("place-powiat"))placeEl("place-powiat").dataset.region="";
  renderPlacePrecision(); renderPlaceTabs();
}
function renderPlaceTabs(){
  placeEl("places-tabs").innerHTML=savedPlaces.map(p=>`<button type="button" class="chip${p.id===placeDraft?.id?' active':''}" data-id="${esc(p.id)}">${esc(p.name)}</button>`).join("");
  placeEl("places-tabs").querySelectorAll("button").forEach(b=>b.onclick=()=>{if(placeDirty()&&!confirm(placeText("Odrzucić niezapisane zmiany?","Discard unsaved changes?","Скасувати незбережені зміни?")))return;fillPlace(savedPlaces.find(p=>p.id===b.dataset.id));});
}
/* Etap 3 (opcja a, decyzja usera 20.11.2026): powiat miejsca. Tylko w aplikacji (strona
   zostaje przy województwach). Dokładna lokalizacja wypełnia powiat sama i blokuje pole —
   przy granicy pokazuje oba powiaty. Bez współrzędnych (albo z pozycją zbyt przybliżoną)
   powiat wybiera się z listy powiatów województwa z PRG; wybór zostaje na urządzeniu. */
/* „Jak to działa” w Moich miejscach mówiło na sztywno „otrzymasz alert dla województwa”.
   Po przełączeniu serwera na powiaty (tor „pow”) i z powiatem dla każdego miejsca
   z alarmami telefon dostaje alert dla powiatu — wtedy tekst mówi o powiecie. W każdym
   innym przypadku (tor „woj”, brak powiatu choć jednego miejsca, strona) zostaje
   tekst z index.html / i18n.js, bo telefon naprawdę słucha województw. */
function powiatyAktywne() {
  if (torTematow() !== "pow" || !granicePowiatow || !Powiaty || alertsOff()) return false;
  return !Powiaty.planPowiatow(granicePowiatow, savedPlaces).bezPowiatu.length;
}
function renderPlacesAlertModel() {
  const el = placeEl("places-alert-model"); if (!el) return;
  if (el.dataset.woj === undefined) el.dataset.woj = el.innerHTML;
  if (!powiatyAktywne()) { el.innerHTML = el.dataset.woj; return; }
  const ogon = placeText(
    "Po jego otrzymaniu otwórz Strażnika i pozostaw na pierwszym planie — dla zapisanej dokładnej lokalizacji aplikacja lokalnie pokaże odległość i, jeśli kurs oraz prędkość na to pozwalają, orientacyjny czas dolotu.",
    "After it arrives, open Strażnik and keep it in the foreground — for a saved exact location the app locally shows distance and, when heading and speed allow it, an estimated arrival time.",
    "Після цього відкрийте Strażnika й тримайте його на передньому плані — для збереженого точного місця застосунок локально покаже відстань, а коли курс і швидкість це дозволяють, і орієнтовний час підльоту.");
  el.innerHTML = `<b>${esc(placeText("Jak to działa:", "How it works:", "Як це працює:"))}</b> ` + esc(placeText(
    "przy zamkniętej aplikacji, w tle lub zablokowanym ekranie otrzymasz alert dla powiatu tego miejsca (przy granicy powiatów — dla obu).",
    "when the app is closed, in the background or the screen is locked, you receive an alert for this place's county (at a county border — for both).",
    "коли застосунок закритий, у фоні або екран заблокований, ви отримуєте тривогу для повіту цього місця (біля межі повітів — для обох).")) + " " + esc(ogon);
}
function renderPlacePowiat(){
  renderPlacesAlertModel();
  const row=placeEl("place-powiat-row"), sel=placeEl("place-powiat"), info=placeEl("place-powiat-info");
  if(!row||!sel)return;
  if(!IS_APP||!Powiaty||!granicePowiatow){row.hidden=true;return;}
  const region=placeEl("place-region").value, lang=UI.lang==="en"?"en":UI.lang==="uk"?"uk":"pl";
  placeEl("place-powiat-t").textContent=placeText("Powiat","County","Повіт");
  const lista=Powiaty.listaPowiatow(granicePowiatow,region,lang);
  const chce=sel.dataset.region===region?sel.value:(placeDraft?.region===region?placeDraft?.powiat||"":"");
  sel.innerHTML=`<option value="">${esc(placeText("— wybierz powiat —","— choose a county —","— виберіть повіт —"))}</option>`
    +lista.map(p=>`<option value="${esc(p.terc)}">${esc(p.etykieta)}</option>`).join("");
  sel.dataset.region=region;
  const gps=placeEl("place-precision").value==="gps"?placeDraft?.gps:null;
  const z=gps?Powiaty.powiatMiejsca(granicePowiatow,{precision:"gps",region,gps,powiat:""}):null;
  const nazwy=t=>(lista.find(p=>p.terc===t)||{etykieta:t}).etykieta;
  if(z&&z.zrodlo==="gps"){
    sel.disabled=true; sel.value=z.powiaty.length===1?z.powiaty[0]:"";
    info.textContent=z.powiaty.length===1
      ?placeText("Powiat ustalony z zapisanej lokalizacji.","County set from the saved location.","Повіт визначено за збереженим місцеперебуванням.")
      :placeText(`Przy granicy powiatów — alarmy dla obu: ${z.powiaty.map(nazwy).join(", ")}.`,`At a county border — alerts for both: ${z.powiaty.map(nazwy).join(", ")}.`,`Біля межі повітів — тривоги для обох: ${z.powiaty.map(nazwy).join(", ")}.`);
  }else{
    sel.disabled=false; sel.value=lista.some(p=>p.terc===chce)?chce:"";
    info.textContent=sel.value?placeText("Powiat wybrany ręcznie — zostaje na tym urządzeniu.","County chosen by hand — it stays on this device.","Повіт вибрано вручну — він залишається на цьому пристрої.")
      :placeText("Bez wybranego powiatu telefon zostaje przy alarmach dla całego województwa — także wtedy, gdy alarmy przejdą na powiaty.","Without a chosen county the phone stays with alerts for the whole province — also once alerts switch to counties.","Без вибраного повіту телефон залишається з тривогами для всього воєводства — також після переходу тривог на повіти.");
  }
  row.hidden=false;
}
function renderPlacePrecision(){
  const precision=placeEl("place-precision").value;
  placeEl("place-gps-row").hidden=precision!=='gps';
  const gps=placeDraft?.gps; placeEl("place-gps-status").textContent=gps?`${placeText("Zapisano jednorazowo","Saved once","Збережено одноразово")}: ${gps.lat.toFixed(5)}, ${gps.lon.toFixed(5)} · ±${Math.round(gps.accuracy)} m · ${new Date(gps.capturedAt).toLocaleString(UI.t("pl-PL", "en-GB", "uk-UA"))}`:placeText("Lokalizacja jest wyłączona.","Location is off.","Місцеперебування вимкнено."); placeEl("place-gps-remove").hidden=!gps;
  renderPlacePowiat();
}
function openPlaces(){
  wczytajGranicePowiatow().then(()=>{if(placesDlg.open)renderPlacePowiat();}).catch(()=>{});
  placeEl("places-wstecz-t").textContent=placeText("Ustawienia","Settings","Налаштування");
  savedPlaces=Places.migrate(localStorage); placeEl("place-region").innerHTML=ALL_VOIVS.map(v=>`<option value="${esc(v)}">${esc(UI.voiv(v))}</option>`).join("");
  fillPlace(savedPlaces[0]||{id:crypto.randomUUID?.()||String(Date.now()),name:"",precision:"region",region:myVoiv()||"lubelskie",alerts:true}); placesDlg.showModal();
}
placeEl("btn-places").onclick=()=>{dlg.close();openPlaces();};
/* 1.7.98: „‹ Ustawienia” na górze Moich miejsc robi to samo co ✕ — wraca do sekcji. */
placeEl("places-wstecz").onclick=()=>placeEl("places-close").click();
/* „Moje miejsca" otwierają się Z Ustawień, więc po zamknięciu wracamy dokładnie tam,
   skąd użytkownik przyszedł — inaczej ląduje na mapie i musi klikać ⚙ od nowa. */
function backToPlacesTab(){
  // wracamy do Ustawień takich, jakie były — z „‹ Menu”, jeśli przyszło się z Menu
  openSettings({ zMenu: ustawieniaZMenu });
  document.querySelector('#settings .set-tab[data-pane="miejsca"]')?.click();
}
placeEl("places-close").onclick=()=>{if(!placeDirty()||confirm(placeText("Odrzucić niezapisane zmiany?","Discard unsaved changes?","Скасувати незбережені зміни?"))){placesDlg.close();backToPlacesTab();}};
placeEl("place-add").onclick=()=>{if(savedPlaces.length>=8)return alert(placeText("Możesz zapisać maksymalnie 8 miejsc.","You can save up to 8 places.","Можна зберегти щонайбільше 8 місць."));if(placeDirty()&&!confirm(placeText("Odrzucić niezapisane zmiany?","Discard unsaved changes?","Скасувати незбережені зміни?")))return;fillPlace({id:crypto.randomUUID?.()||String(Date.now()),name:"",precision:"region",region:myVoiv()||"lubelskie",alerts:false});};
placeEl("place-region").addEventListener("change",()=>renderPlacePowiat());
placeEl("place-powiat")?.addEventListener("change",()=>renderPlacePowiat());
placeEl("place-precision").onchange=()=>{placeDraft={...placeDraft,precision:placeEl("place-precision").value,gps:placeEl("place-precision").value==='gps'?placeDraft?.gps:null};renderPlacePrecision();};
placeEl("place-gps").onclick=()=>{
  if(!navigator.geolocation)return alert(placeText("Brak dostępu do lokalizacji w tym środowisku.","Location is unavailable in this environment.","Доступу до місцеперебування в цьому середовищі немає."));
  placeEl("place-gps-status").textContent=placeText("Oczekiwanie na zgodę i jednorazowy odczyt…","Waiting for permission and a one-time reading…","Очікую на дозвіл і одноразове зчитування…");
  navigator.geolocation.getCurrentPosition(pos=>{const region=voivAt(pos.coords.longitude,pos.coords.latitude);if(!region)return alert(placeText("Pozycja jest poza granicami Polski.","The position is outside Poland.","Позиція поза межами Польщі."));placeDraft={...placeDraft,region,gps:{lat:pos.coords.latitude,lon:pos.coords.longitude,accuracy:pos.coords.accuracy,capturedAt:new Date().toISOString()}};placeEl("place-region").value=region;renderPlacePrecision();},err=>{placeEl("place-gps-status").textContent=placeText("Nie udało się pobrać pozycji: ","Could not read the position: ","Не вдалося зчитати позицію: ")+err.message;},{enableHighAccuracy:true,timeout:15000,maximumAge:0});
};
placeEl("place-gps-remove").onclick=()=>{placeDraft={...placeDraft,gps:null};renderPlacePrecision();};
placeEl("place-cancel").onclick=()=>{const saved=savedPlaces.find(p=>p.id===placeDraft?.id);if(saved)fillPlace(saved);else placesDlg.close();};
placeEl("place-delete").onclick=()=>{const found=savedPlaces.some(p=>p.id===placeDraft?.id);if(!found)return placesDlg.close();if(!confirm(placeText("Usunąć to miejsce z urządzenia?","Delete this place from the device?")))return;savedPlaces=Places.save(localStorage,savedPlaces.filter(p=>p.id!==placeDraft.id));syncObservedRegions();if(savedPlaces.length)fillPlace(savedPlaces[0]);else placesDlg.close();renderPlacesSummary();};
/* Kliknięcie „Zapisz na urządzeniu" przy pustej nazwie wyglądało jak martwy przycisk:
   komunikat trafiał do #place-feedback pod przewiniętą treścią, więc nikt go nie widział.
   Teraz przewijamy go na ekran i ustawiamy kursor w brakującym polu. */
function placeFail(msg, fieldId) {
  const fb = placeEl("place-feedback");
  fb.textContent = msg;
  const field = document.getElementById(fieldId);
  try { (field || fb).scrollIntoView({ block: "center", behavior: "smooth" }); } catch {}
  try { field?.focus({ preventScroll: true }); } catch { field?.focus(); }
}
placeEl("places-form").onsubmit=event=>{event.preventDefault();const clean=draftFromForm();/* 22.11.2026 (zgłoszenie z Vivo Y33s): jeden komunikat na trzy różne braki — „Uzupełnij nazwę
   i wybraną lokalizację” przy wpisanej nazwie i wybranym powiecie wyglądał jak błąd aplikacji,
   a brakowało jednorazowej pozycji przy zakresie „Województwo + jednorazowa lokalizacja”.
   Teraz komunikat mówi, czego brakuje i jak to naprawić. */
if(!clean.name){placeFail(placeText("Wpisz nazwę miejsca, np. Dom.","Enter a name for the place, e.g. Home.","Введіть назву місця, напр. Дім."),"place-name");return;}
if(!clean.region){placeFail(placeText("Wybierz województwo.","Choose a province.","Виберіть воєводство."),"place-region");return;}
// pole „Powiat” jest tylko w aplikacji (granice powiatów na telefonie); strona zostaje przy województwie
if(clean.precision==='gps'&&!clean.gps){const zPow=!!(IS_APP&&Powiaty);placeFail(placeText(
  "Zakres „Województwo + jednorazowa lokalizacja” wymaga pozycji: dotknij „◎ Pobierz pozycję jeden raz” i poczekaj na „Zapisano jednorazowo”. Jeśli pozycji nie da się pobrać (lokalizacja wyłączona albo bez zgody dla Strażnika), zmień zakres na „Województwo”"+(zPow?" i wybierz powiat z listy.":"."),
  "The “Province + one-time location” scope needs a position: tap “◎ Read location once” and wait for “Saved once”. If the position cannot be read (location off or not allowed for Strażnik), change the scope to “Province”"+(zPow?" and choose the county from the list.":"."),
  "Обсяг «Воєводство + одноразове місцеперебування» потребує позиції: торкніться «◎ Зчитати місцеперебування один раз» і дочекайтеся «Збережено одноразово». Якщо позицію не вдається зчитати (місцеперебування вимкнено або Strażnik не має дозволу), змініть обсяг на «Воєводство»"+(zPow?" і виберіть повіт зі списку.":".")),"place-gps");return;}const idx=savedPlaces.findIndex(p=>p.id===clean.id);if(idx<0&&savedPlaces.length>=8){placeFail(placeText("Masz już 8 miejsc — usuń jedno, żeby dodać nowe.","You already have 8 places — delete one to add another."),"place-add");return;}savedPlaces=Places.save(localStorage,idx<0?[...savedPlaces,clean]:savedPlaces.map(p=>p.id===clean.id?clean:p));syncObservedRegions();fillPlace(clean);placeEl("place-feedback").textContent=placeText("Zapisano tylko na tym urządzeniu.","Saved on this device only.");renderPlacesSummary();/* Zapis kończy pracę w tym oknie — zostawianie go otwartego wyglądało, jakby nic się nie stało. Potwierdzenie idzie toastem nad mapą. */placesDlg.close();toast(placeText("Zapisano tylko na tym urządzeniu.","Saved on this device only."));backToPlacesTab();if(mapReady){for(const id of ["my-voiv","my-voiv-glow"])if(map.getLayer(id))map.setFilter(id,["==",["get","nazwa"],myVoiv()||"—"]);}};

/* ── widoczny stan nasłuchu w tle ────────────────────────────────────────── */
/* Nasłuch jest domyślnie wyłączony, a bez niego alarmy docierają wyłącznie przy
   otwartej aplikacji. Ukrycie tej informacji w ustawieniach sprawiało, że
   użytkownik był przekonany, że aplikacja pilnuje go w tle, choć nie pilnowała.
   Pasek pojawia się tylko wtedy, gdy jest realny problem. */
/* Ile razy z rzędu widzieliśmy problem. Świeża instalacja i powrót do aplikacji
   mają stan przejściowy: usługa dopiero się uruchamia (enabled=true, ale jeszcze
   nie ożyła), a zgoda na powiadomienia jest w trakcie przyznawania. Pokazanie
   ostrzeżenia od razu dawało fałszywy alarm „nasłuch wyłączony — napraw", który
   znikał po chwili, mimo że przełącznik był włączony. */
let bgWarnStrikes = 0;
/* Nakładki producentów, które usypiają aplikację tak głęboko, że push FCM nie
   dociera do niej wcale — do pierwszego ręcznego otwarcia. Na czystym Androidzie
   wiadomość o wysokim priorytecie przechodzi przez Doze i ostrzeżenie byłoby
   szumem, bo oszczędzanie baterii jest tam domyślnie włączone dla wszystkich.

   Samsung trafił na listę 06.10.2026 po dwóch zgłoszeniach naraz (Galaxy S24
   Ultra i S25+): „wszystkie uprawnienia włączone, alarm rusza dopiero po wejściu
   do aplikacji". Warstwa natywna zgłaszała batteryUnrestricted od zawsze —
   to aplikacja nigdy tego pola nie czytała i milczała.

   1.11.2026: lista producentów przepuściła OBLUE — karta mówiła „wszystko na miejscu”
   przy włączonej optymalizacji. Marek jest więcej, niż da się wyliczyć, więc odwracamy
   regułę: pomijamy tylko Google, reszta może mieć własną nakładkę. */
const CZYSTY_ANDROID = /^google$/i;
const usypiaAplikacje = (s) =>
  s?.batteryUnrestricted === false && !CZYSTY_ANDROID.test(String(s?.manufacturer || "").trim());

async function refreshBgWarning() {
  const el = document.getElementById("bg-warning");
  if (!el) return;
  const plugin = BG();
  if (!plugin) { el.classList.add("hidden"); return; }
  /* Nie strasz w oknie pierwszego uruchomienia (onboarding jeszcze nie
     zaproponował nasłuchu) ani gdy użytkownik jest właśnie w ustawieniach —
     wtedy sam nad tym panuje, a usługa może być w trakcie startu. */
  if (!localStorage.getItem("straznik_bg_offered")
      || document.querySelector("dialog[open]")) return;
  try {
    const s = await plugin.status();
    // Alarmy dostarcza push (FCM). Ostrzegamy tylko o rzeczach, które go blokują:
    // brak zgody na powiadomienia, a dla czerwonego — brak zgody na pełny ekran
    // (Android potrafi ją cofnąć po aktualizacji).
    // Zgłoszenie 14.09.2026: kto nie chce alarmów, nie mógł zamknąć tego banera.
    if (alertsOff()) { el.classList.add("hidden"); return; }
    let msg = null, fix = "settings";
    if (!s.notificationsAllowed) {
      msg = UI.t("Powiadomienia zablokowane — alarm nie dotrze. Włącz je w ustawieniach", "Notifications are blocked — alerts cannot arrive. Enable them in settings", "Сповіщення заблоковано — тривога не дійде. Увімкніть їх у налаштуваннях");
    } else if (s.fullScreenAllowed === false) {
      msg = UI.t("Zgoda na alarm pełnoekranowy wygasła — czerwony alarm nie zapali ekranu z blokady", "Full-screen alert permission expired — a red alert will not wake the locked screen", "Дозвіл на повноекранну тривогу минув — червона тривога не ввімкне екран із блокування");
      fix = "fullscreen";
    } else if (usypiaAplikacje(s)) {
      msg = UI.t("Oszczędzanie baterii może uśpić Strażnika — alarm ruszyłby dopiero po otwarciu aplikacji", "Battery saving may put Strażnik to sleep — an alert would start only after you open the app", "Економія батареї може приспати Strażnika — тривога запуститься аж після відкриття застосунку");
      fix = "battery";
    }
    if (!msg) { bgWarnStrikes = 0; el.classList.add("hidden"); return; }
    // Klucz ukrycia zostaje przy dotychczasowych nazwach: zmiana „notifications"
    // na „settings" odsłoniłaby baner wszystkim, którzy raz go zamknęli.
    const kind = fix === "fullscreen" ? "fullscreen" : fix === "battery" ? "battery" : "notifications";
    try { if (localStorage.getItem(BGWARN_HIDDEN_KEY) === kind) { el.classList.add("hidden"); return; } } catch {}
    // problem musi utrzymać się przez dwa sprawdzenia z rzędu — mniej fałszywych alarmów
    if (++bgWarnStrikes < 2) { setTimeout(refreshBgWarning, 5000); return; }
    el.innerHTML = `<span>⚠ ${esc(msg)}</span><button class="chip">${UI.t("Napraw", "Fix", "Виправити")}</button>`
      + `<button class="chip bgw-x" aria-label="${UI.t("Zamknij", "Close", "Закрити")}" title="${UI.t("Zamknij", "Close", "Закрити")}">✕</button>`;
    el.querySelector(".bgw-x").onclick = () => {
      try { localStorage.setItem(BGWARN_HIDDEN_KEY, kind); } catch {}
      el.classList.add("hidden");
      toast(UI.t("Ostrzeżenie ukryte. Alarmy wyłączysz albo przywrócisz w ⚙ → Alarmy.", "Warning hidden. You can turn alerts off or back on in ⚙ → Alerts.", "Попередження приховано. Тривоги вимкнете або повернете в ⚙ → Тривоги."), 6000);
    };
    el.querySelector("button").onclick = fix === "fullscreen"
      ? () => { BG()?.requestFullScreenPermission(); setTimeout(refreshBgWarning, 1500); }
      : fix === "battery"
      ? () => { BG()?.requestBatteryExemption(); setTimeout(refreshBgWarning, 1500); }
      : () => openSettings();
    el.classList.remove("hidden");
  } catch { el.classList.add("hidden"); }
}

/* ── sprawdzanie aktualizacji ────────────────────────────────────────────── */
/* Aplikacja jest rozprowadzana poza sklepem, więc sama musi powiedzieć, że
   wyszła nowsza wersja — inaczej użytkownik zostaje z wersją sprzed miesięcy,
   nieświadomy poprawek w czymś, co ma go ostrzegać.

   W wydaniu dla Google Play jest wyłączone: regulamin sklepu zabrania
   aktualizowania się z pominięciem Play. Decyduje `wariant.js`, nie ręczna
   edycja tej linii — patrz `scripts/test_wariant_sklepowy.cjs`. */
const UPDATE_CHECK = !SKLEP;
const UPDATE_API = DEFAULT_BACKEND + "/api/app-version";
/* Sprawdzamy przy każdym uruchomieniu aplikacji i przy powrocie z tła, a nie
   raz na dobę: wydania wychodzą nieregularnie, a poprawka w narzędziu
   ostrzegawczym ma dotrzeć tego samego dnia. Odstęp poniżej ogranicza wyłącznie
   powroty z tła, żeby przełączanie okien nie odpytywało serwera bez końca. */
const UPDATE_EVERY_MS = 30 * 60 * 1000;
// „Później” obowiązuje tylko do zamknięcia aplikacji/karty. Nie zapisujemy tego
// w localStorage, więc następna sesja ponownie pokaże nadal aktualną wersję.
const sessionSkippedUpdates = new Set();

/** Porównanie wersji typu „1.3.0” — zwraca true, gdy `remote` jest nowsza. */
function isNewer(remote, local) {
  const norm = (v) => String(v || "").replace(/^v/, "").split(".").map(n => parseInt(n) || 0);
  const r = norm(remote), l = norm(local);
  for (let i = 0; i < Math.max(r.length, l.length); i++) {
    const a = r[i] || 0, b = l[i] || 0;
    if (a !== b) return a > b;
  }
  return false;
}

/** `force` — sprawdzenie na żądanie z ustawień: pomija wcześniejsze
 *  „nie przypominaj” i melduje wynik również wtedy, gdy nowszej wersji nie ma.
 *  `throttled` — wywołanie z powrotu z tła: respektuje UPDATE_EVERY_MS.
 *  Start aplikacji sprawdza zawsze, bez odstępu. */
/* Komunikat trafia do okna ustawień, a nie do toasta: modalny <dialog> tworzy
   własną warstwę, nad którą zwykłe elementy się nie renderują — toast byłby
   pod spodem i użytkownik nie zobaczyłby żadnej odpowiedzi na kliknięcie. */
function updStatus(msg) {
  const el = document.getElementById("upd-status");
  if (el) el.textContent = msg;
  else toast(msg);
}

async function checkForUpdate(force = false, throttled = false) {
  if (!UPDATE_CHECK || !IS_APP) return;
  try {
    const last = +(localStorage.getItem("straznik_upd_check") || 0);
    if (throttled && !force && Date.now() - last < UPDATE_EVERY_MS) return;
    if (force) updStatus(UI.t("Sprawdzam…", "Checking…", "Перевіряю…"));
    const s = await BG()?.status();
    const local = s?.appVersion;
    if (!local) {
      if (force) updStatus(UI.t("Nie udało się odczytać wersji aplikacji.", "Could not read the app version.", "Не вдалося прочитати версію застосунку."));
      return;
    }
    const r = await fetch(UPDATE_API, { headers: { Accept: "application/vnd.github+json" }, cache: "no-store" });
    if (!r.ok) {
      if (force) updStatus(UI.t("Nie udało się sprawdzić — spróbuj później.", "Could not check — try again later.", "Не вдалося перевірити — спробуйте пізніше."));
      return;
    }
    const rel = await r.json();
    localStorage.setItem("straznik_upd_check", String(Date.now()));
    if (!isNewer(rel.version, local)) {
      if (force) updStatus(UI.t(`Masz najnowszą wersję (${local}).`, `You have the latest version (${local}).`, `У вас найновіша версія (${local}).`));
      return;
    }
    if (!force && !rel.critical && sessionSkippedUpdates.has(rel.version)) return;
    /* 1.8.04: na telefonie z Google Play odsyłamy do sklepu, i to dopiero wtedy, gdy ta
       wersja jest tam zatwierdzona (`play` z serwera, znacznik w notatkach wydania).
       Wcześniej telefon z Play czeka — sklep i tak nie miałby czego zaktualizować.
       Wyjątek: wydanie pilne idzie od razu z pliku. */
    const sklep = await sklepPlay();
    if (sklep && !rel.play && !rel.critical) {
      if (force) {
        showUpdateBanner(rel, local, { sklep, tryb: "plik" });
        updStatus(UI.t(`Wersja ${rel.version} wkrótce pojawi się w Google Play. Można ją też zainstalować z pliku — zamknij ustawienia.`, `Version ${rel.version} will appear in Google Play soon. It can also be installed from a file — close settings.`, `Версія ${rel.version} незабаром з'явиться в Google Play. Її також можна встановити з файлу — закрийте налаштування.`));
      }
      return;
    }
    showUpdateBanner(rel, local, { sklep, tryb: sklep && rel.play ? "play" : "plik" });
    if (force) {
      updStatus(UI.t(`Jest nowsza wersja ${rel.version} — zamknij ustawienia, żeby zaktualizować.`, `Version ${rel.version} is available — close settings to update.`, `Є новіша версія ${rel.version} — закрийте налаштування, щоб оновити.`));
    }
  } catch {
    if (force) updStatus(UI.t("Brak połączenia — spróbuj później.", "No connection — try again later.", "Немає з'єднання — спробуйте пізніше."));
  }
}

/* Czy jest Sklep Google Play (natywnie, od 1.8.04). Starsza warstwa natywna nie ma tej
   metody — wtedy zostaje dotychczasowa instalacja z pliku. Wynik się nie zmienia
   w trakcie działania aplikacji, więc pytamy raz. */
let _sklepPlay = null;
async function sklepPlay() {
  if (_sklepPlay === null) {
    try { _sklepPlay = !!(await BG()?.playStore?.())?.available; } catch { _sklepPlay = false; }
  }
  return _sklepPlay;
}

function showUpdateBanner(rel, local, { sklep = false, tryb = "plik" } = {}) {
  const ver = String(rel.version || "").replace(/^v/, "");
  const el = document.getElementById("update-banner");
  const size = rel.size ? ` · ${(rel.size / 1048576).toFixed(1)} MB` : "";
  const fallbackChanges = String(rel.notes || "").split(/\r?\n/)
    .map(x => x.replace(/^\s*(?:[-*+]|•|\d+[.)])\s*/, "").replace(/[*_`~]/g, "").trim())
    .filter(x => x && !x.startsWith("#") && !x.startsWith("<!--")).slice(0, 40);
  // Cała lista zmian, nie pierwsze osiem: pole tekstowe banera przewija się
  // samo (patrz #update-banner w style.css), a 1.7.37 miało 10 punktów.
  const changes = (Array.isArray(rel.changes) ? rel.changes : fallbackChanges)
    .map(x => String(x || "").trim()).filter(Boolean).slice(0, 40);
  const changesLabel = UI.t("Co się zmienia:", "What changes:", "Що змінюється:");
  const changesHtml = changes.length
    ? `<div class="upd-changes"><b>${changesLabel}</b><ul>${changes.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>`
    : `<div class="upd-changes"><b>${changesLabel}</b> ${UI.t("poprawki działania i aktualizacja danych aplikacji.", "operational fixes and updated app data.", "виправлення роботи й оновлення даних застосунку.")}</div>`;
  el.classList.toggle("critical", !!rel.critical);
  // Przyciski i status w osobnych rzędach — w jednym wierszu z tekstem ściskały go
  // przy dłuższej liście zmian, a status znikał poza przewijanym obszarem.
  const title = UI.t(`${rel.critical ? "Wymagana" : "Dostępna"} wersja ${esc(ver)}`, `${rel.critical ? "Required" : "Available"} version ${esc(ver)}`, `${rel.critical ? "Потрібна" : "Доступна"} версія ${esc(ver)}`);
  const przezPlay = tryb === "play";
  const have = przezPlay
    ? UI.t(`masz ${esc(local)} · aktualizacja przez Google Play`, `you have ${esc(local)} · update through Google Play`, `у вас ${esc(local)} · оновлення через Google Play`)
    : UI.t(`masz ${esc(local)}${esc(size)} · instalację potwierdzi Android`, `you have ${esc(local)}${esc(size)} · Android will confirm the install`, `у вас ${esc(local)}${esc(size)} · установлення підтвердить Android`);
  // Na telefonie z Play instalacja z pliku bywa blokowana przez Play Protect — mówimy to
  // wprost, zanim ktoś zobaczy czerwone ostrzeżenie (28.10.2026).
  const uwagaPlik = sklep && !przezPlay
    ? `<span class="upd-uwaga">${UI.t("Przy instalacji z pliku Google Play Protect może pokazać ostrzeżenie. Pewniej: aktualizacja w Google Play.", "Google Play Protect may show a warning when installing from a file. Safer: update in Google Play.", "Під час встановлення з файлу Google Play Protect може показати попередження. Надійніше: оновлення в Google Play.")}</span>`
    : "";
  const glowny = przezPlay
    ? `<button class="chip primary" id="upd-play">${UI.t("Otwórz Google Play", "Open Google Play", "Відкрити Google Play")}</button>`
    : `<button class="chip primary" id="upd-install">${UI.t("Aktualizuj", "Update", "Оновити")}</button>`;
  el.innerHTML = `<div class="upd-txt"><b>${title}</b>
      <span>${have}</span>
      ${uwagaPlik}
      ${changesHtml}</div>
    <span id="upd-progress"></span>
    <div class="upd-actions">
      ${glowny}
      ${rel.critical ? "" : `<button class="chip" id="upd-later">${UI.t("Później", "Later", "Пізніше")}</button>`}
    </div>
    ${przezPlay ? `<button class="upd-z-pliku" id="upd-install">${UI.t("Zainstaluj z pliku zamiast tego", "Install from a file instead", "Встановити з файлу натомість")}</button>` : ""}`;
  el.classList.remove("hidden");
  dopasujOknoAktualizacji();       // od razu, nie dopiero po reakcji obserwatora stosu
  document.getElementById("upd-later")?.addEventListener("click", () => {
    sessionSkippedUpdates.add(ver);
    el.classList.add("hidden");
  });
  const play = document.getElementById("upd-play");
  if (play) play.onclick = async () => {
    const progress = document.getElementById("upd-progress");
    try {
      await BG().openPlayStore();
      progress.textContent = UI.t("W Google Play dotknij „Aktualizuj”.", "In Google Play, tap “Update”.", "У Google Play торкніться «Оновити».");
    } catch (error) {
      progress.textContent = UI.t("Nie udało się otworzyć Google Play — zainstaluj z pliku poniżej.", "Could not open Google Play — install from a file below.", "Не вдалося відкрити Google Play — встановіть із файлу нижче.")
        + ` (${String(error?.message || error).slice(0, 120)})`;
    }
  };
  document.getElementById("upd-install").onclick = async (event) => {
    const btn = event.currentTarget;
    const progress = document.getElementById("upd-progress");
    const plugin = BG();
    if (!plugin?.installUpdate) {
      progress.textContent = UI.t("Aktualizator wymaga nowszej wersji aplikacji.", "The updater needs a newer version of the app.", "Оновлювач потребує новішої версії застосунку.");
      return;
    }
    try {
      const perm = await plugin.canInstallUpdates();
      if (!perm?.allowed) {
        await plugin.requestInstallPermission();
        progress.textContent = UI.t("Włącz zgodę „Zezwalaj z tego źródła”, wróć i dotknij Aktualizuj ponownie.", "Allow “Install from this source”, come back and tap Update again.", "Увімкніть дозвіл «Дозволити з цього джерела», поверніться й торкніться «Оновити» ще раз.");
        return;
      }
      btn.disabled = true;
      btn.textContent = UI.t("Pobieram…", "Downloading…", "Завантажую…");
      // aplikacja sprawdza sumę SHA-256 z wydania, pakiet i certyfikat podpisu (audyt 16.09.2026)
      progress.textContent = UI.t("Sprawdzam sumę kontrolną SHA-256 i podpis…", "Checking the SHA-256 checksum and signature…", "Перевіряю контрольну суму SHA-256 і підпис…");
      // size: górna granica pobierania (audyt 26.11.2026) — więcej aplikacja nie przyjmie
      await plugin.installUpdate({url: rel.url, sha256: rel.sha256, size: Number(rel.size) || 0});
      progress.textContent = UI.t("Potwierdź instalację w oknie Androida.", "Confirm the install in the Android dialog.", "Підтвердіть установлення у вікні Android.");
      btn.textContent = UI.t("Instalator otwarty", "Installer opened", "Інсталятор відкрито");
    } catch (error) {
      btn.disabled = false;
      btn.textContent = UI.t("Spróbuj ponownie", "Try again", "Спробувати ще раз");
      /* 1.8.04: przy prawie pełnym dysku Android kasował pobierany plik i użytkownik
         dostawał „nie jest poprawnym APK”. Teraz aplikacja sprawdza miejsce przed
         pobraniem i mówi, ile trzeba zwolnić. */
      if (error?.code === "NO_SPACE") {
        const mb = Math.max(1, Math.round(+(error?.data?.needMb) || 0));
        progress.textContent = UI.t(`Za mało miejsca na telefonie. Zwolnij około ${mb} MB i spróbuj ponownie.`, `Not enough storage on the phone. Free up about ${mb} MB and try again.`, `Недостатньо місця на телефоні. Звільніть приблизно ${mb} МБ і спробуйте ще раз.`);
        return;
      }
      /* Bez surowego wyjątku na pierwszym planie: co się stało i co zrobić,
         szczegół techniczny w nawiasie (do zrzutu ekranu). */
      progress.textContent = UI.t("Nie udało się zaktualizować. Spróbuj ponownie albo pobierz nową wersję ze strony wydania.", "The update failed. Try again or download the new version from the release page.", "Оновлення не вдалося. Спробуйте ще раз або завантажте нову версію зі сторінки випуску.")
        + ` (${String(error?.message || error).slice(0, 120)})`;
    }
  };
}

/* Skrót do strony na ekranie telefonu (WebAPK) niczym się nie różni od aplikacji:
   ta sama ikona, ta sama nazwa, brak paska adresu. Czytelnik z 23.09.2026 przez to
   szukał w nim GROTY i przycisku aktualizacji. W skrócie mówimy wprost, co to jest. */
(function paskSkrotu() {
  if (IS_APP) return;
  const stoi = window.matchMedia?.("(display-mode: standalone)")?.matches || window.navigator.standalone;
  const android = /Android/i.test(navigator.userAgent || "");
  if (!stoi || !android) return;
  try { if (localStorage.getItem("straznik_skrot_ukryty") === "1") return; } catch {}
  const pasek = document.getElementById("skrot-www");
  if (!pasek) return;
  pasek.hidden = false;
  document.getElementById("skrot-www-x")?.addEventListener("click", () => {
    pasek.hidden = true;
    try { localStorage.setItem("straznik_skrot_ukryty", "1"); } catch {}
  });
})();

/* ── nasłuch w tle (natywna usługa Androida) ─────────────────────────────── */
const BG = () => window.Capacitor?.Plugins?.StraznikBackground || null;

/* Dziennik alarmów (1.8.05). Po nocy z 1.11.2026 nie dało się ustalić, czy czerwony
   w ogóle dotarł, bo telefon pamiętał tylko ostatni push. Dane nie wychodzą z telefonu.
   Najnowsze na górze; `d.nieprzeszkadzac`: 1 = wyłączone, reszta to odmiany trybu. */
function renderDziennikAlarmow(wpisy, jezyk = UI.lang) {
  const el = document.getElementById("dziennik-alarmow");
  if (!el) return;
  const T = (pl, en, uk) => jezyk === "pl" ? pl : jezyk === "uk" ? (uk !== undefined ? uk : en) : en;
  if (!Array.isArray(wpisy) || !wpisy.length) {
    el.textContent = T("Brak wpisów. Pojawią się przy następnym alarmie. Dziennik zostaje w telefonie.",
      "No entries yet. They will appear with the next alert. The log stays on this phone.",
      "Записів немає. Вони з'являться під час наступної тривоги. Журнал залишається на телефоні.");
    return;
  }
  const loc = jezyk === "pl" ? "pl-PL" : jezyk === "uk" ? "uk-UA" : "en-GB";
  const poziom = (l) => l === "high" ? T("czerwony", "red", "червоний") : l === "elevated" ? T("żółty", "yellow", "жовтий") : (l || "");
  const opis = (w) => {
    const d = w.d || {};
    switch (w.e) {
      case "odebrano": {
        const sek = d.droga >= 0 ? Math.round(d.droga / 1000) : null;
        return T("Odebrano", "Received", "Отримано")
          + (sek != null ? T(`, droga ${sek} s`, `, took ${sek} s`, `, шлях ${sek} с`) : "")
          + (d.obnizony ? T(", Google obniżył priorytet", ", Google lowered the priority", ", Google знизив пріоритет") : "");
      }
      case "pokazano": {
        const czesci = [T("Pokazano", "Shown", "Показано")];
        if (d.ekran === false) czesci.push(T("ekran był zgaszony", "screen was off", "екран був вимкнений"));
        if (d.ekran === true) czesci.push(T("ekran był włączony", "screen was on", "екран був увімкнений"));
        if (d.nieprzeszkadzac > 1) czesci.push(T("włączone Nie przeszkadzać", "Do Not Disturb on", "увімкнено «Не турбувати»"));
        if (d.pelny === false) czesci.push(T("bez zgody na pełny ekran", "no full-screen permission", "без дозволу на повний екран"));
        if (d.glosnoscMax) czesci.push(T(`głośność alarmów ${d.glosnosc}/${d.glosnoscMax}`, `alarm volume ${d.glosnosc}/${d.glosnoscMax}`, `гучність тривог ${d.glosnosc}/${d.glosnoscMax}`));
        return czesci.join(", ");
      }
      case "ekran": return T("Otwarty ekran alarmu", "Alert screen opened", "Відкрито екран тривоги");
      case "syrena_blad": return T("Ekran alarmu nie mógł zagrać syreny", "The alert screen could not play the siren", "Екран тривоги не зміг відтворити сирену");
      case "wyciszono": return T("Wyciszony przez użytkownika", "Silenced by the user", "Вимкнено користувачем");
      case "limit": return T("Wyciszony po 15 min", "Silenced after 15 min", "Вимкнено через 15 хв");
      case "spozniony": return d.min != null
        ? T(`Spóźniony o ${d.min} min`, `${d.min} min late`, `Запізнення ${d.min} хв`)
        : T("Spóźniony ponad 10 min: pokazany bez dźwięku", "More than 10 min late: shown without sound", "Запізнення понад 10 хв: показано без звуку");
      case "w_aplikacji": return T("Pokazany w otwartej aplikacji", "Shown in the open app", "Показано у відкритому застосунку");
      case "pominiety_wylaczone": return T("Pominięty: alarmy wyłączone na tym telefonie", "Skipped: alerts are off on this phone", "Пропущено: тривоги вимкнені на цьому телефоні");
      case "pominiety_region": return T("Pominięty: województwo spoza obserwowanych", "Skipped: province not watched", "Пропущено: воєводство не відстежується");
      default: return String(w.e || "");
    }
  };
  el.innerHTML = wpisy.slice().reverse().map(w => {
    const kto = [w.v ? UI.voiv(w.v) : "", poziom(w.l)].filter(Boolean).join(", ");
    return `<div>${esc(new Date(w.t).toLocaleString(loc))} · ${kto ? esc(kto) + " · " : ""}${esc(opis(w))}</div>`;
  }).join("");
}

let odswiezStanTimer = 0, odswiezStanProby = 0;
async function refreshBgStatus(previewLang = UI.lang) {
  if (dlg.open && dlg.classList.contains("na-starcie")) renderGotowosc(previewLang);
  // Podglad w ustawieniach pokazuje wybrany jezyk jeszcze przed zapisem, dlatego
  // teksty w tym oknie skladamy przez lokalne T, a nie przez UI.t (jezyk zapisany).
  const T = (pl, en, uk) => previewLang === "pl" ? pl : previewLang === "uk" ? (uk !== undefined ? uk : en) : en;
  const plugin = BG();
  const info = document.getElementById("bg-status");
  if (!plugin) {
    document.getElementById("btn-battery").style.display = "none";
    document.getElementById("btn-notif-settings").style.display = "none";
    await refreshWebPushStatus(previewLang);
    return;
  }
  try {
    const s = await plugin.status();
    const warn = [];
    if (!s.notificationsAllowed)
      warn.push(T("⚠ Powiadomienia są zablokowane w ustawieniach systemu — bez nich alarm nie dotrze.", "⚠ Notifications are blocked in system settings — alerts cannot arrive.", "⚠ Сповіщення заблоковані в налаштуваннях системи — без них тривога не дійде."));
    if (s.fullScreenAllowed === false)
      warn.push(T("⚠ Brak zgody na alarm pełnoekranowy — czerwony alarm nie zapali wygaszonego ekranu. Włącz przyciskiem „Sprawdź zgodę na alarm pełnoekranowy” poniżej.", "⚠ Full-screen alert permission is missing — a red alert will not wake the screen. Enable it below.", "⚠ Немає дозволу на повноекранну тривогу — червона тривога не ввімкне згаслого екрана. Увімкніть кнопкою 🚨 нижче."));
    /* Potwierdzone na iPhonie 18.09.2026: w trybie Sen czerwony alarm nie dotarł
       do odblokowania telefonu, dopóki Strażnik nie został dopuszczony w
       Ustawienia → Skupienie → Sen → Aplikacje. iOS wymaga zgody na powiadomienia
       czasowo zależne osobno dla aplikacji i osobno dla trybu Skupienia. */
    if (s.platform === "ios" && s.notificationsAllowed && s.timeSensitiveAllowed === false)
      warn.push(T("⚠ „Powiadomienia czasowo zależne” są wyłączone dla Strażnika — czerwony alarm może nie przebić trybu Skupienia. Ustawienia → Strażnik → Powiadomienia.", "⚠ “Time Sensitive Notifications” are off for Strażnik — a red alert may stay silent in Focus mode. Settings → Strażnik → Notifications.", "⚠ «Сповіщення з урахуванням часу» вимкнені для Strażnika — червона тривога може не пробити режим Фокусування. Налаштування → Strażnik → Сповіщення."));
    if (usypiaAplikacje(s))
      warn.push(T(`⚠ Na telefonach ${esc(s.manufacturer)} oszczędzanie baterii potrafi uśpić Strażnika tak, że alarm nie dotrze wcale — ruszy dopiero po otwarciu aplikacji. Zdejmij ograniczenie przyciskiem „Wyłącz oszczędzanie baterii” poniżej, a w ustawieniach baterii telefonu wyjmij Strażnika z aplikacji usypianych.`, `⚠ On ${esc(s.manufacturer)} phones battery saving can put Strażnik to sleep so that an alert never arrives — it starts only after you open the app. Lift the restriction with the “Turn off battery saving” button below, and in the phone's battery settings take Strażnik out of the sleeping apps.`, `⚠ На телефонах ${esc(s.manufacturer)} економія батареї може приспати Strażnika так, що тривога не дійде взагалі — запуститься аж після відкриття застосунку. Зніміть обмеження кнопкою «Вимкнути економію батареї» нижче, а в налаштуваннях батареї приберіть Strażnika зі сплячих застосунків.`));
    if (s.topicsError)
      warn.push(T("⚠ Część subskrypcji alarmów nie została jeszcze potwierdzona — zostaw aplikację chwilę otwartą z internetem.", "⚠ Some alert subscriptions were not confirmed yet — keep the app open with internet for a moment.", "⚠ Частину підписок на тривоги ще не підтверджено — залиште застосунок ненадовго відкритим з інтернетом."));
    // Audyt B6: na tych nakładkach „wyczyść wszystko” działa jak wymuszone zatrzymanie
    if (/xiaomi|redmi|poco|huawei|honor|oppo|realme|vivo|oneplus|meizu|tecno|infinix/i.test(s.manufacturer || ""))
      warn.push(T(`⚠ Na telefonach ${esc(s.manufacturer)} usunięcie aplikacji z listy ostatnich potrafi zablokować alarmy do ponownego otwarcia Strażnika. Zablokuj ją na liście ostatnich (kłódka) i zezwól na autostart.`, `⚠ On ${esc(s.manufacturer)} phones, clearing the app from recent apps can block alerts until you open Strażnik again. Lock it in recent apps (padlock) and allow autostart.`, `⚠ На телефонах ${esc(s.manufacturer)} видалення застосунку зі списку останніх може заблокувати тривоги до повторного відкриття Strażnika. Закріпіть його у списку останніх (замочок) і дозвольте автозапуск.`));
    const verEl = document.getElementById("app-version");
    // iOS celowo zwraca pusty appVersion, żeby aplikacja nie proponowała APK
    // (Apple odrzuca aktualizacje spoza App Store) — wersję podaje iosAppVersion.
    const wersja = s.appVersion || s.iosAppVersion;
    if (verEl) verEl.textContent = wersja
      ? `${T("Zainstalowana wersja", "Installed version", "Встановлена версія")} ${wersja}` : "";
    const updBtn = document.getElementById("btn-update");
    if (updBtn) updBtn.style.display = UPDATE_CHECK && !IS_IOS ? "" : "none";
    /* canUseFullScreenIntent() bywa optymistyczne (zwraca „dozwolone", choć system
       i tak odrzuca alarm), a po aktualizacji zgoda potrafi się cofnąć — dlatego na
       Androidzie 14+ przycisk pokazujemy ZAWSZE, żeby dało się ją sprawdzić i włączyć. */
    const fsBtn = document.getElementById("btn-fullscreen");
    if (fsBtn) {
      const mayBeBlocked = (s.sdk || 0) >= 34;
      fsBtn.style.display = mayBeBlocked ? "" : "none";
      fsBtn.textContent = s.fullScreenAllowed === false
        ? (T("Zezwól na alarm pełnoekranowy", "Allow full-screen alerts", "Дозволити повноекранну тривогу"))
        : (T("Sprawdź zgodę na alarm pełnoekranowy", "Check full-screen alert permission", "Перевірити дозвіл на повноекранну тривогу"));
    }
    /* Przycisk baterii mówi, w jakim stanie jesteśmy. Bez tego po zdjęciu
       ograniczenia nic się na ekranie nie zmienia i nie wiadomo, czy zadziałało —
       a to jedyna rzecz, którą da się stąd sprawdzić bez czekania na alarm. */
    const batBtn = document.getElementById("btn-battery");
    if (batBtn) {
      batBtn.textContent = s.batteryUnrestricted
        ? T("Oszczędzanie baterii: wyłączone", "Battery saving: off", "Економія батареї: вимкнено")
        : T("Wyłącz oszczędzanie baterii", "Turn off battery saving", "Вимкнути економію батареї");
    }
    /* Dostęp do zasad Nie przeszkadzać. Przycisk pokazujemy tylko wtedy, gdy zgody
       NIE MA — po jej przyznaniu nie ma czego klikać, a dodatkowy przycisk w tym
       miejscu tylko odwracałby uwagę od zgody na pełny ekran, która jest ważniejsza. */
    const dndBtn = document.getElementById("btn-dnd-access");
    if (dndBtn) {
      const brak = IS_APP && !IS_IOS && s.dndAccess === false;
      dndBtn.style.display = brak ? "" : "none";
      dndBtn.textContent = T("Alarm mimo Nie przeszkadzać",
        "Alert despite Do Not Disturb", "Тривога попри «Не турбувати»");
    }
    /* Alarm krytyczny (iOS, entitlement Apple z 28.09.2026). Osobna zgoda,
       bez której uprawnienie jest martwe: iPhone pyta o nią raz i tylko wprost.
       Przycisk wymaga tylko tego, żeby warstwa natywna miała metodę pytania —
       starsze wydania ze sklepu jej nie mają. O resztę pyta warunek niżej. */
    /* Bez klasy ios-only: ta reguła ma !important, więc przykryłaby styl
       widoczności, a !important po naszej stronie z kolei zablokowałby ukrywanie.
       O tym guziku decyduje wyłącznie kod niżej. */
    const critBtn = document.getElementById("btn-critical");
    if (critBtn) {
      /* ZAPĘTLENIE, na które nadział się Adrian (29.09.2026): iOS zgłasza
         `criticalAlertSetting == .notSupported` dopóty, dopóki aplikacja ANI RAZU
         nie poprosi o tę zgodę. Warunek `criticalSupported !== false` chował więc
         przycisk, bez przycisku nikt nie pytał, a bez pytania system dalej mówił
         „nie obsługuję". Na ekranie wyglądało to identycznie jak brak uprawnienia.
         W wersji ze sklepu, która nigdy nie pyta sama, zgoda byłaby nieosiągalna
         dla wszystkich.

         Dlatego pytamy o `criticalAsked`, nie o samo wsparcie: przycisk jest
         widoczny, dopóki nikt nie pytał, a chowamy go dopiero wtedy, gdy system
         ODPOWIEDZIAŁ, że nie potrafi. Starsza warstwa natywna bez tego pola
         (undefined) też pokaże przycisk — lepiej dać spróbować raz, niż zamknąć
         kogoś w tym samym kole. */
      const juzPytano = s.criticalAsked === true;
      const umie = IS_APP && IS_IOS && typeof BG()?.zgodaKrytyczna === "function"
        && !(juzPytano && s.criticalSupported === false);
      critBtn.style.display = umie ? "" : "none";
      /* Bez przycisku akapit opisywałby funkcję, której nie da się włączyć —
         Adrian tak właśnie trafił (29.09.2026): przeczytał opis alarmu
         krytycznego i nie znalazł żadnego przełącznika. Reguła .ios-only ma
         !important, więc chowamy klasą o wyższej szczegółowości. */
      document.getElementById("krytyczny-ios-note")?.classList.toggle("schowane", !umie);
      critBtn.textContent = s.criticalAllowed
        ? T("Alarm mimo wyciszenia: włączony",
            "Alert despite silent mode: on", "Тривога попри вимкнений звук: увімкнено")
        : T("Włącz alarm mimo wyciszenia",
            "Turn on alert despite silent mode", "Увімкнути тривогу попри вимкнений звук");
    }
    renderNativeSound(s, previewLang);
    // Stan subskrypcji potwierdzony przez Firebase — dowód, że wyłączenie działa
    // (15.09.2026: sam przełącznik nic nie pokazywał, a test lokalny dalej grał).
    const slug = v => "voiv_" + v.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l");
    /* iPhone ze zgodą na alarm krytyczny jest zapisany na `voiv_X_krytyczne`
       (notify.py, CRITICAL_TOPIC_SUFFIX). Dokładne porównanie dawało mu
       „nie jest zapisany… (potwierdzone przez Firebase)", choć alarmy szły. */
    const subscribed = ALL_VOIVS.filter(v => {
      const baza = slug(v);
      return (s.topicsConfirmed || []).some(t => t === baza || t === baza + "_krytyczne");
    });
    // Świeża instalacja bez żadnego obserwowanego województwa też wypisuje z tematów —
    // „Wypisywanie…” wyglądało wtedy jak błąd, a użytkownik nie wiedział, co zrobić.
    const noRegion = !alertsOff() && !(s.observedVoivodeships || []).length && !s.homeVoivodeship;
    const loc = previewLang === "pl" ? "pl-PL" : previewLang === "uk" ? "uk-UA" : "en-GB";
    /* Etap 3 (19.11.2026): telefon na torze powiatów — potwierdzone tematy pow_<TERYT>
       (iPhone ze zgodą na alarm krytyczny: pow_<TERYT>_krytyczne). Starsza warstwa
       natywna nie podaje torAktywny — wtedy wiersz jak dotąd, o województwach. */
    const powPotw = [...new Set((s.topicsConfirmed || [])
      .map(t => (/^pow_(\d{4})(?:_krytyczne)?$/.exec(t) || [])[1]).filter(Boolean))];
    const naPowiatach = s.torAktywny === "pow" && powPotw.length > 0;
    const doPowiatow = s.tematyTryb === "pow";
    /* Kiedy Firebase ostatnio POTWIERDZIŁ zapis (Android topics_ok_at, iPhone
       Key.topicsOkAt — ustawiane tylko przy udanym zapisie albo wypisaniu).
       Zgłoszenie 3.11.2026: iPhone po aktualizacji iOS milczał, a ekran mówił
       „zapisany… (potwierdzone przez Firebase)” bez daty — nie było widać, czy
       to potwierdzenie sprzed tygodnia, czy z dziś. Brak pola (starsza warstwa
       natywna) albo 0 = bez daty, jak dotąd. */
    const okAt = Number(s.topicsOkAt) > 0
      ? new Date(Number(s.topicsOkAt)).toLocaleString(loc, { day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" })
      : "";
    const potw = okAt
      ? T(`potwierdzone przez Firebase ${okAt}`, `confirmed by Firebase on ${okAt}`, `підтверджено Firebase ${okAt}`)
      : T("potwierdzone przez Firebase", "confirmed by Firebase", "підтверджено Firebase");
    const subLine = noRegion && !subscribed.length
      ? (T("Nie wybrano jeszcze województwa do alarmów — dodaj miejsce z włączonym „Obserwuj alerty” w zakładce Moje miejsca.", "No province is selected for alerts yet — add a place with “Watch alerts” on in the My places tab.", "Ще не вибрано воєводства для тривог — додайте місце з увімкненим «Стежити за тривогами» у вкладці Мої місця."))
      : s.topicsUnsubscribing
      ? (T("⏳ Wypisywanie telefonu z województw…", "⏳ Unsubscribing this phone from provinces…", "⏳ Відписування телефону від воєводств…"))
      : s.topicsSyncing && doPowiatow
      ? (T("⏳ Zapisywanie telefonu do powiatów zapisanych miejsc…", "⏳ Subscribing this phone to the counties of saved places…", "⏳ Записування телефону на повіти збережених місць…"))
      : s.topicsSyncing
      ? (T("⏳ Zapisywanie telefonu do województw…", "⏳ Subscribing this phone to provinces…", "⏳ Записування телефону на воєводства…"))
      : naPowiatach
      ? (T(`Zapisany do alarmów dla powiatów: ${powPotw.map(t => esc(nazwaPowiatu(t))).join(", ")} (${potw}).`, `Subscribed to alerts for counties: ${powPotw.map(t => esc(nazwaPowiatu(t))).join(", ")} (${potw}).`, `Записано на тривоги для повітів: ${powPotw.map(t => esc(nazwaPowiatu(t))).join(", ")} (${potw}).`))
      : subscribed.length
      ? (T(`Zapisany do alarmów dla: ${subscribed.map(v => esc(UI.voiv(v))).join(", ")} (${potw}).`, `Subscribed to alerts for: ${subscribed.map(v => esc(UI.voiv(v))).join(", ")} (${potw}).`, `Записано на тривоги для: ${subscribed.map(v => esc(UI.voiv(v))).join(", ")} (${potw}).`))
      : (T(`Telefon nie jest zapisany do żadnego województwa (${potw}).`, `This phone is not subscribed to any province (${potw}).`, `Телефон не записаний на жодне воєводство (${potw}).`));
    if (alertsOff()) warn.splice(0, warn.length, T("🔕 Alarmy są wyłączone na tym telefonie — powiadomienia o alarmach nie przyjdą, nawet gdyby serwer je wysłał. Włącz suwak niżej, żeby je przywrócić.", "🔕 Alerts are turned off on this phone — no alert notifications will arrive, even if the server sends one. Turn the switch below back on to restore them.", "🔕 Тривоги вимкнено на цьому телефоні — сповіщення про тривоги не прийдуть, навіть якби сервер їх надіслав. Увімкніть перемикач нижче, щоб їх повернути."));
    /* Godzina ostatniego pusha. Bez niej przy zgłoszeniu „nic nie przychodzi"
       zostaje zgadywanie: uśpiona aplikacja i ciche powiadomienie wyglądają z
       zewnątrz tak samo, a naprawia się je zupełnie inaczej. Pusto na iPhonie
       i na stronie — tam tego nie zapisujemy. (`loc` wyżej, przy dacie zapisu.) */
    /* 11.10.2026: obok godziny — ile trwała droga od serwera i czy Google obniżył
       priorytet (wtedy uśpiony telefon dostaje alarm dopiero przy przebudzeniu;
       u usera 80 s). Opóźnienie do 15 s to zwykła droga przez sieć — nie straszymy. */
    const sek = s.lastPushDelayMs >= 0 ? Math.round(s.lastPushDelayMs / 1000) : null;
    const droga = sek == null ? ""
      : s.lastPushDeprioritized
      ? T(` Szedł ${sek} s — ⚠ Google obniżył mu priorytet, więc uśpiony telefon dostał go z opóźnieniem.`,
          ` It took ${sek} s — ⚠ Google lowered its priority, so a sleeping phone got it late.`,
          ` Він ішов ${sek} с — ⚠ Google знизив йому пріоритет, тож приспаний телефон отримав його із запізненням.`)
      : sek > 15
      ? T(` Szedł ${sek} s (priorytet bez zmian — opóźnienie po stronie sieci albo telefonu).`,
          ` It took ${sek} s (priority unchanged — the delay was in the network or the phone).`,
          ` Він ішов ${sek} с (пріоритет без змін — затримка в мережі або в телефоні).`)
      : T(` Szedł ${sek} s.`, ` It took ${sek} s.`, ` Він ішов ${sek} с.`);
    const pushLine = s.lastPushAt
      ? T(`Ostatni sygnał z serwera odebrany ${new Date(s.lastPushAt).toLocaleString(loc)}.`,
          `Last signal from the server received ${new Date(s.lastPushAt).toLocaleString(loc)}.`,
          `Останній сигнал із сервера отримано ${new Date(s.lastPushAt).toLocaleString(loc)}.`) + droga
      : s.lastPushAt === 0
      ? T("Ten telefon nie odebrał jeszcze żadnego sygnału z serwera — to normalne, dopóki nie było alarmu dla Twojego regionu.",
          "This phone has not received any signal from the server yet — that is normal until there has been an alert for your region.",
          "Цей телефон ще не отримав жодного сигналу з сервера — це нормально, доки не було тривоги для вашого регіону.")
      : "";
    renderDziennikAlarmow(s.alarmLog, previewLang);
    if (info) info.innerHTML = (warn.join("<br>")
      || (noRegion && !subscribed.length ? (T("Powiadomienia są dozwolone.", "Notifications are allowed.", "Сповіщення дозволені.")) : "")
      || (T("Powiadomienia gotowe. Alarmy dla Twojego regionu dotrą także przy zamkniętej aplikacji.", "Notifications ready. Alerts for your region will arrive even while the app is closed.", "Сповіщення готові. Тривоги для вашого регіону дійдуть також при закритому застосунку.")))
      + `<br>${subLine}`
      + (liniaBezPowiatu(previewLang) ? `<br>${liniaBezPowiatu(previewLang)}` : "")
      + (pushLine ? `<br>${pushLine}` : "")
      + `<br><span class="muted">${s.platform === "ios" ? `iOS ${esc(s.osVersion || "")}`
        : `Android ${s.sdk}, ${esc(s.manufacturer || "")}`}`
      + `${s.homeVoivodeship ? " · region: " + esc(UI.voiv(s.homeVoivodeship)) : ""}</span>`;
    /* 1.8.08: w trakcie zapisu albo wypisania wiersz sam się odświeża, póki Ustawienia
       są otwarte. Wcześniej stan „⏳” zostawał na ekranie do ponownego otwarcia okna. */
    clearTimeout(odswiezStanTimer);
    const wToku = s.topicsSyncing || s.topicsUnsubscribing;
    if (!wToku) odswiezStanProby = 0;
    else if (dlg.open && odswiezStanProby++ < 90)
      odswiezStanTimer = setTimeout(() => refreshBgStatus(previewLang), 2000);
  } catch (e) { if (info) info.textContent = (T("Nie udało się odczytać stanu: ", "Could not read status: ", "Не вдалося прочитати стан: ")) + e; }
}

/* Przygotowanie alarmów push: zgoda na powiadomienia i subskrypcja tematu regionu
   (setHomeVoivodeship natywnie subskrybuje voiv_<region> w FCM). Usługi w tle już
   nie ma — alarmy przy zamkniętej aplikacji dostarcza push z serwera. */
async function ensureAlarmPermissions() {
  const plugin = BG(); if (!plugin) return false;
  if (window.Capacitor?.Plugins?.LocalNotifications)
    await window.Capacitor.Plugins.LocalNotifications.requestPermissions();
  try { await syncObservedRegions(); } catch {}
  return true;
}

/* Rozdzielony onboarding: najpierw „o aplikacji", potem region, na końcu — tylko
   w aplikacji — propozycja nasłuchu w tle. Bez tego kroku świeża instalacja
   miała nasłuch wyłączony i alarmy dochodziły dopiero po otwarciu aplikacji. */
function dialogClosed(dlg) {
  return new Promise(res => {
    if (!dlg || !dlg.open) return res();
    dlg.addEventListener("close", () => res(), { once: true });
  });
}

async function maybeOfferBackground() {
  const plugin = BG();
  if (!plugin || localStorage.getItem("straznik_bg_offered")) return;
  localStorage.setItem("straznik_bg_offered", "1");
  document.getElementById("onboard-bg")?.showModal();
}

/* 17.09.2026: po aktualizacji do 1.7.54 zgoda na alarm pełnoekranowy była wyłączona,
   a aplikacja nic nie pokazała — canUseFullScreenIntent() bywa optymistyczne, baner
   pojawiał się dopiero po dwóch sprawdzeniach i raz zamknięty nie wracał. Po każdej
   aktualizacji na Androidzie 14+ prosimy więc raz o sprawdzenie zgody, niezależnie od
   odczytu, i przywracamy baner ostrzeżeń. Świeża instalacja przechodzi onboarding. */
const FS_CHECK_KEY = "straznik_fs_checked_version";
async function maybeCheckFullScreenAfterUpdate() {
  const plugin = BG();
  if (!plugin || alertsOff()) return;
  let s;
  try { s = await plugin.status(); } catch { return; }
  if ((s.sdk || 0) < 34 || !s.appVersion) return;
  let seen = null;
  try { seen = localStorage.getItem(FS_CHECK_KEY); } catch { return; }
  if (seen === s.appVersion || !localStorage.getItem("straznik_bg_offered")) return;
  if (document.querySelector("dialog[open]")) return;   // spróbujemy przy następnym sprawdzeniu
  localStorage.setItem(FS_CHECK_KEY, s.appVersion);
  try { localStorage.removeItem(BGWARN_HIDDEN_KEY); } catch {}
  document.getElementById("fs-check")?.showModal();
}
document.getElementById("fs-check-open")?.addEventListener("click", async () => {
  document.getElementById("fs-check").close();
  await BG()?.requestFullScreenPermission();
  setTimeout(() => { refreshBgStatus(); refreshBgWarning(); }, 1500);
});
document.getElementById("fs-check-skip")?.addEventListener("click", () =>
  document.getElementById("fs-check").close());

async function runOnboarding() {
  oznaczZMenu(aboutDlg, false);   // powitanie — nie z Menu, bez „‹ Menu”
  aboutDlg.showModal();
  await dialogClosed(aboutDlg);
  if (!myVoiv()) { openSettings(); await dialogClosed(document.getElementById("settings")); }
  await maybeOfferBackground();
}

document.getElementById("onboard-bg-enable")?.addEventListener("click", async () => {
  document.getElementById("onboard-bg").close();
  try { await ensureAlarmPermissions(); toast("🔔 <b>Powiadomienia włączone.</b><br>Alarmy dla Twojego regionu dotrą także przy zamkniętej aplikacji."); }
  catch (e) { toast("Nie udało się włączyć powiadomień: " + e); }
  refreshBgStatus(); refreshBgWarning();
});
document.getElementById("onboard-bg-skip")?.addEventListener("click", () =>
  document.getElementById("onboard-bg").close());
document.getElementById("btn-battery")?.addEventListener("click", async () => {
  await BG()?.requestBatteryExemption(); setTimeout(refreshBgStatus, 800);
});
document.getElementById("btn-notif-settings")?.addEventListener("click", () =>
  BG()?.openNotificationSettings());
document.getElementById("btn-fullscreen")?.addEventListener("click", async () => {
  await BG()?.requestFullScreenPermission(); setTimeout(refreshBgStatus, 800);
});
/* Zgoda na alarm krytyczny. iOS pokazuje swoje okno TYLKO RAZ — po odmowie
   jedyną drogą są Ustawienia telefonu, więc po nieudanej prośbie otwieramy je
   zamiast pytać drugi raz w próżnię. Warstwa natywna sama przepisuje telefon
   na właściwy temat FCM po udzieleniu zgody. */
document.getElementById("btn-critical")?.addEventListener("click", async (e) => {
  e.target.disabled = true;
  try {
    const r = await BG()?.zgodaKrytyczna?.();
    /* Kto odrzucił powiadomienia W OGÓLE, temu iOS nie pokaże żadnego okna
       i zgłosi WSZYSTKIE ustawienia jako nieobsługiwane — także krytyczne.
       Bez tego rozróżnienia otwieralibyśmy Ustawienia w ciszy, jakby to była
       odmowa zgody krytycznej; człowiek szukałby tam „Alertów krytycznych",
       których jeszcze nie ma, i wracał z niczym. Warstwa natywna sygnalizuje
       ten przypadek osobno i celowo NIE zapisuje go jako „pytaliśmy", więc
       przycisk zostaje widoczny. */
    if (r?.reason === "powiadomienia-odrzucone") {
      alert(UI.t(
        "Najpierw włącz powiadomienia Strażnika.\n\nBez nich iPhone nie pozwala na alarm krytyczny i nie pokaże nawet pytania o zgodę. Otworzę teraz Ustawienia — włącz tam „Włącz powiadomienia”, wróć i naciśnij ten przycisk jeszcze raz.",
        "Turn on notifications for Strażnik first.\n\nWithout them iPhone does not allow critical alerts and will not even show the permission prompt. I will open Settings now — turn on “Allow Notifications” there, come back and press this button again.",
        "Спершу увімкніть сповіщення Strażnika.\n\nБез них iPhone не дозволяє критичну тривогу і навіть не покаже запит на дозвіл. Зараз відкрию Налаштування — увімкніть там «Дозволити сповіщення», поверніться і натисніть цю кнопку ще раз."));
      await BG()?.openNotificationSettings?.();
    } else if (r && r.allowed === false) {
      await BG()?.openNotificationSettings?.();
    }
  } catch (err) {
    console.warn("zgoda na alarm krytyczny", err);
  } finally {
    e.target.disabled = false;
    setTimeout(refreshBgStatus, 800);
  }
});
/* Tryb czerwonego alarmu (10.10.2026): syrena / tylko wibracja / zwykłe
   powiadomienie. Zastąpił przełącznik „tylko wibracja” — czytelnik prosił
   o coś pośredniego między syreną a wyłączeniem alarmów w ogóle. */
const TRYB_OSTRZEZENIE = {
  wibracja: ["Wyłączyć syrenę czerwonego alarmu?\n\nZostanie sama wibracja, pełny ekran i miganie. Przy wygaszonym ekranie i telefonie w drugim pokoju możesz takiego alarmu nie zauważyć. Wrócisz do syreny w tym samym miejscu.",
    "Turn off the siren for red alerts?\n\nOnly vibration, the full screen and flashing will remain. With the screen off and the phone in another room you may not notice an alert like that. You can switch the siren back on in the same place.",
    "Вимкнути сирену червоної тривоги?\n\nЗалишиться лише вібрація, повний екран і миготіння. З вимкненим екраном і телефоном в іншій кімнаті ви можете такої тривоги не помітити. Повернути сирену можна в цьому ж місці."],
  zwykle: ["Czerwony alarm jako zwykłe powiadomienie?\n\nBez syreny i bez pełnego ekranu: baner, krótki dźwięk i wibracja, jak przy żółtym. Taki alarm SZANUJE tryb cichy i Nie przeszkadzać — w nocy możesz go nie dostać. Wrócisz do syreny w tym samym miejscu.",
    "Red alert as a regular notification?\n\nNo siren and no full screen: a banner, a short sound and vibration, like yellow. Such an alert RESPECTS silent mode and Do Not Disturb — at night it may not reach you. You can switch the siren back on in the same place.",
    "Червона тривога як звичайне сповіщення?\n\nБез сирени й повного екрана: банер, короткий звук і вібрація, як у жовтого. Така тривога ВРАХОВУЄ беззвучний режим і «Не турбувати» — уночі вона може до вас не дійти. Повернути сирену можна в цьому ж місці."],
};
function renderTrybCzerwonego() {
  const wybrany = czerwonyTryb();
  for (const b of document.querySelectorAll("#red-mode .chip")) {
    const on = b.dataset.tryb === wybrany;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on ? "true" : "false");   // czytnik ekranu
  }
}
function minutyNaCzas(m) { return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); }
function czasNaMinuty(s) {
  const m = /^(\d{1,2}):(\d{2})/.exec(s || "");
  return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null;
}
function renderGodzinyCiszy() {
  const c = ciszaUstawienia();
  const box = document.getElementById("set-quiet-on");
  if (!box) return;
  box.checked = c.on;
  document.getElementById("quiet-hours")?.classList.toggle("wylaczone", !c.on);
  const od = document.getElementById("qh-od"), doo = document.getElementById("qh-do");
  if (od && document.activeElement !== od) od.value = minutyNaCzas(c.od);
  if (doo && document.activeElement !== doo) doo.value = minutyNaCzas(c.do);
  for (const b of document.querySelectorAll("#quiet-hours .seg .chip")) {
    const on = b.dataset.czerwony === c.czerwony;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on ? "true" : "false");
  }
  const stan = document.getElementById("qh-stan");
  if (stan) {
    const teraz = godzinyCiszyTeraz();
    stan.hidden = !c.on;
    stan.textContent = !c.on ? "" : c.od === c.do
      ? UI.t("Początek i koniec są takie same — godziny ciszy nie obowiązują.", "Start and end are the same — quiet hours never apply.", "Початок і кінець однакові — години тиші не діють.")
      : teraz ? UI.t(`Teraz trwają godziny ciszy (do ${minutyNaCzas(c.do)}).`, `Quiet hours are on now (until ${minutyNaCzas(c.do)}).`, `Зараз тривають години тиші (до ${minutyNaCzas(c.do)}).`)
      : UI.t(`Godziny ciszy zaczną się o ${minutyNaCzas(c.od)}.`, `Quiet hours start at ${minutyNaCzas(c.od)}.`, `Години тиші почнуться о ${minutyNaCzas(c.od)}.`);
  }
}
/* Zapis DOPIERO po potwierdzeniu z warstwy natywnej (jak tryb czerwonego): inaczej
   otwarta aplikacja milczałaby w nocy, a powiadomienie przy zgaszonym ekranie wyło. */
async function zapiszGodzinyCiszy(zmiana) {
  const c = { ...ciszaUstawienia(), ...zmiana };
  let ok = false;
  try {
    const r = await BG()?.setQuietHours?.({ enabled: c.on, from: c.od, to: c.do, red: c.czerwony });
    ok = !!r && r.quietOn === c.on && r.quietFrom === c.od && r.quietTo === c.do && r.quietRed === c.czerwony;
  } catch (err) { console.warn("godziny ciszy", err); }
  if (!ok) {
    toast(UI.t("Nie udało się zapisać godzin ciszy — spróbuj jeszcze raz.", "Could not save quiet hours — please try again.", "Не вдалося зберегти години тиші — спробуйте ще раз."), 6000);
    renderGodzinyCiszy();
    return;
  }
  try { localStorage.setItem(CISZA_KLUCZ, JSON.stringify(c)); } catch {}
  renderGodzinyCiszy();
  const zakres = `${minutyNaCzas(c.od)}–${minutyNaCzas(c.do)}`;
  /* Komunikat mówi, co NAPRAWDĘ się stanie — z dziennego trybu czerwonego. Dawniej
     „Syrena jak w dzień” obiecywała syrenę także wtedy, gdy w dzień ustawiona była
     wibracja albo zwykłe powiadomienie (cisza nigdy nie robi alarmu głośniejszym). */
  const dzien = czerwonyTryb();
  const czerwonyOpis = c.czerwony === "wibracja" && dzien === "syrena"
    ? UI.t("czerwony tylko wibracją", "red vibration only", "червоний лише вібрацією")
    : dzien === "zwykle" ? UI.t("czerwony jako zwykłe powiadomienie, jak w dzień", "red as a normal notification, as in the daytime", "червоний як звичайне сповіщення, як удень")
    : dzien === "wibracja" ? UI.t("czerwony tylko wibracją, jak w dzień", "red vibration only, as in the daytime", "червоний лише вібрацією, як удень")
    : UI.t("czerwony z syreną, jak w dzień", "red with the siren, as in the daytime", "червоний із сиреною, як удень");
  toast(!c.on ? UI.t("Godziny ciszy wyłączone.", "Quiet hours off.", "Години тиші вимкнено.")
    : UI.t(`Godziny ciszy ${zakres}: żółty bez dźwięku, ${czerwonyOpis}.`, `Quiet hours ${zakres}: yellow without sound, ${czerwonyOpis}.`, `Години тиші ${zakres}: жовтий без звуку, ${czerwonyOpis}.`), 6000);
}
document.getElementById("set-quiet-on")?.addEventListener("change", async (e) => {
  const on = e.target.checked;
  if (on && ciszaUstawienia().czerwony === "wibracja" && !confirm(UI.t(
    "Włączyć godziny ciszy?\n\nW tych godzinach czerwony alarm przyjdzie bez syreny — pełny ekran i mocna wibracja zostają. Przy wygaszonym ekranie i telefonie w drugim pokoju możesz go nie zauważyć. Jeśli w nocy ma być tak samo jak w dzień, wybierz „Bez zmian”.",
    "Turn on quiet hours?\n\nDuring these hours a red alert arrives without the siren — the full screen and strong vibration stay. With the screen off and the phone in another room you may not notice it. To keep it the same as in the daytime, choose “Unchanged”.",
    "Увімкнути години тиші?\n\nУ ці години червона тривога прийде без сирени — повний екран і сильна вібрація лишаються. З вимкненим екраном і телефоном в іншій кімнаті ви можете її не помітити. Щоб уночі було так само, як удень, виберіть «Без змін»."))) {
    e.target.checked = false;
    return;
  }
  zapiszGodzinyCiszy({ on });
});
for (const [id, pole] of [["qh-od", "od"], ["qh-do", "do"]]) {
  document.getElementById(id)?.addEventListener("change", (e) => {
    const m = czasNaMinuty(e.target.value);
    if (m === null) { renderGodzinyCiszy(); return; }
    zapiszGodzinyCiszy({ [pole]: m });
  });
}
for (const b of document.querySelectorAll("#quiet-hours .seg .chip")) {
  b.addEventListener("click", () => {
    const czerwony = b.dataset.czerwony === "syrena" ? "syrena" : "wibracja";
    if (czerwony !== ciszaUstawienia().czerwony) zapiszGodzinyCiszy({ czerwony });
  });
}
renderGodzinyCiszy();
for (const b of document.querySelectorAll("#red-mode .chip")) {
  b.addEventListener("click", async () => {
    const tryb = b.dataset.tryb;
    if (!TRYBY_CZERWONEGO.includes(tryb) || tryb === czerwonyTryb()) return;
    // Sekcja „Zanim zmienisz” jest domyślnie zwinięta — przy odejściu od syreny
    // ostrzeżenie o nocy ma być na ekranie, a nie za podpisem.
    if (tryb !== "syrena") document.getElementById("det-natywny")?.setAttribute("open", "");
    if (tryb !== "syrena" && !confirm(UI.t(...TRYB_OSTRZEZENIE[tryb]))) return;
    /* Zapisujemy DOPIERO po potwierdzeniu z warstwy natywnej. Odwrotna kolejność
       przy nieudanym wywołaniu dawała rozjazd nie do zauważenia: otwarta
       aplikacja milczy, a powiadomienie przy zgaszonym ekranie dalej wyje. */
    let ok = false;
    try {
      const r = await BG()?.setRedMode?.({ mode: tryb });
      ok = !!r && r.redMode === tryb;
    } catch (err) { console.warn("tryb czerwonego", err); }
    if (!ok) {
      alert(UI.t("Nie udało się zmienić tego ustawienia. Spróbuj ponownie.",
                 "Could not change this setting. Please try again.",
                 "Не вдалося змінити це налаштування. Спробуйте ще раз."));
      return;
    }
    try {
      localStorage.setItem("straznik_czerwony_tryb", tryb);
      localStorage.setItem("straznik_czerwony_cisza", tryb === "syrena" ? "0" : "1");
    } catch {}
    renderTrybCzerwonego();
    setTimeout(refreshBgStatus, 400);
  });
}
renderTrybCzerwonego();
/* „Poczuj wibrację” — tylko tam, gdzie telefon umie wibrować ze strony
   (na iPhonie navigator.vibrate nie istnieje). */
/* W aplikacji na Androidzie wzór idzie natywnie, tą samą drogą co prawdziwy sygnał
   (Alarms.poczuj): wibracja ze strony to dla Androida „dotyk” i milczy w trybie
   cichym, choć alarm wtedy wibruje (zgłoszenie usera 11.10.2026). Na stronie
   i w starszym APK bez tej metody — navigator.vibrate. */
async function poczuj(poziom) {
  const bg = BG();
  if (IS_APP && !IS_IOS && bg) {
    try {
      const r = await bg.poczuj({ level: poziom });
      if (r?.wynik === "tryb_cichy")
        toast(UI.t("Telefon jest w trybie cichym, więc ten sygnał też nie zawibruje. Czerwony alarm w trybie Syrena albo Tylko wibracja wibruje mimo to.",
          "The phone is in silent mode, so this signal will not vibrate either. A red alert in Siren or Vibration only mode vibrates anyway.",
          "Телефон у беззвучному режимі, тож цей сигнал теж не завібрує. Червона тривога в режимі «Сирена» або «Лише вібрація» вібрує попри це."), 6000);
      if (r?.wynik === "kanal_bez_wibracji")
        toast(UI.t("Wibracja tego poziomu jest wyłączona w ustawieniach powiadomień Androida — prawdziwy sygnał też nie zawibruje.",
          "Vibration for this level is turned off in Android notification settings — the real alert will not vibrate either.",
          "Вібрацію цього рівня вимкнено в налаштуваннях сповіщень Android — справжній сигнал теж не завібрує."), 6000);
      if (r?.wynik) return;
    } catch {}
  }
  zawibruj(poziom === "high" ? WIBRACJA_A : WIBRACJA_U);
}
if (navigator.vibrate || (IS_APP && !IS_IOS)) {
  const rzad = document.getElementById("vib-row");
  if (rzad) rzad.hidden = false;
  const nota = document.getElementById("vib-note");
  if (nota) nota.hidden = false;
  document.getElementById("btn-vib-u")?.addEventListener("click", () => poczuj("elevated"));
  document.getElementById("btn-vib-a")?.addEventListener("click", () => poczuj("high"));
}
document.getElementById("btn-dnd-access")?.addEventListener("click", async () => {
  await BG()?.requestDndAccess?.(); setTimeout(refreshBgStatus, 800);
});
document.getElementById("btn-update")?.addEventListener("click", async (e) => {
  e.target.disabled = true;
  await checkForUpdate(true);
  e.target.disabled = false;
});

/* ── dźwięk natywny: podgląd głośności, opcja pełnej głośności, test ───────── */
function renderNativeSound(s, jezyk = UI.lang) {
  const T = (pl, en, uk) => jezyk === "pl" ? pl : jezyk === "uk" ? (uk !== undefined ? uk : en) : en;
  const vol = document.getElementById("ns-volume");
  const box = document.getElementById("set-force-volume");
  if (box) {
    box.checked = !!s.forceMaxVolume;
    // Przy ciszy „zawsze na pełnej głośności” nie ma czego podgłośnić. Zamiast
    // kasować wybór użytkownika, blokujemy przełącznik i piszemy dlaczego —
    // po wyłączeniu ciszy jego ustawienie wraca nietknięte.
    box.disabled = !!s.redSilent;
    box.closest("label")?.classList.toggle("wylaczone", !!s.redSilent);
  }
  renderPoziomSyreny(s);
  const lat = document.getElementById("set-torch"), latBlok = document.getElementById("torch-row");
  if (lat && latBlok) {
    latBlok.hidden = !s.torchAvailable;    // starsza warstwa natywna i telefon bez lampy: brak opcji
    lat.checked = !!s.torch;
    lat.disabled = s.redMode === "zwykle";   // bez pełnego ekranu nie ma kiedy migać
    lat.closest("label")?.classList.toggle("wylaczone", lat.disabled);
  }
  if (!vol) return;
  const pct = s.alarmVolumeMax ? Math.round(100 * (s.alarmVolume || 0) / s.alarmVolumeMax) : null;
  const lines = [];
  if (pct != null) lines.push(T(`Głośność „Alarmy” w Androidzie: <b>${pct}%</b>.`, `Android “Alarms” volume now: <b>${pct}%</b>.`, `Гучність «Будильники» в Android: <b>${pct}%</b>.`));
  // Od 1.8.19 Strażnik nie podnosi „Alarmy” do połowy — przy cichym suwaku mówimy to wprost.
  if (pct != null && pct > 0 && pct < 40 && s.redMode === "syrena" && !s.forceMaxVolume)
    lines.push(T("⚠ Suwak „Alarmy” jest nisko — syrena zagra cicho. Podgłośnij go w ustawieniach dźwięku albo włącz pełną głośność czerwonego alarmu.", "⚠ The “Alarms” volume is low — the siren will be quiet. Raise it in the sound settings or turn on full volume for red alerts.", "⚠ Гучність «Будильники» низька — сирена звучатиме тихо. Збільште її в налаштуваннях звуку або ввімкніть повну гучність червоної тривоги."));
  // Gdy ciszę wybrał SAM użytkownik, to nie jest usterka do zgłoszenia — tylko
  // przypomnienie, żeby nie zdziwił się w nocy.
  if (s.redMode === "zwykle") lines.push(T("🔕 Czerwony alarm masz ustawiony jako zwykłe powiadomienie — bez syreny i pełnego ekranu, a w trybie Nie przeszkadzać może nie dotrzeć. Dlatego „zawsze na pełnej głośności” jest nieczynne.", "🔕 The red alert is set to a regular notification — no siren and no full screen, and in Do Not Disturb it may not reach you. That is why “always at full volume” is inactive.", "🔕 Червону тривогу налаштовано як звичайне сповіщення — без сирени й повного екрана, а в режимі «Не турбувати» вона може не дійти. Тому «завжди на повній гучності» неактивне."));
  else if (s.redSilent) lines.push(T("🔕 Czerwony alarm masz ustawiony na samą wibrację — syrena nie zagra. Dlatego „zawsze na pełnej głośności” jest nieczynne, a przycisk „Test: pełny alarm” też będzie bez dźwięku. Samą syrenę usłyszysz przyciskiem „Test: syrena”.", "🔕 The red alert is set to vibration only — the siren will not sound. That is why “always at full volume” is inactive and “Test: full alert” will also be silent. To hear the siren itself, use “Test: siren”.", "🔕 Червона тривога налаштована лише на вібрацію — сирена не пролунає. Тому «завжди на повній гучності» неактивне, а «Тест: повна тривога» також буде без звуку. Щоб почути саму сирену, скористайтеся кнопкою «Тест: сирена»."));
  else if (s.redChannelSound === false) lines.push(T("⚠ Dźwięk kanału czerwonego alarmu jest wyłączony w ustawieniach powiadomień.", "⚠ Sound for the red alert channel is off in notification settings.", "⚠ Звук каналу червоної тривоги вимкнено в налаштуваннях сповіщень."));
  vol.innerHTML = lines.join(" ");
}
/* Suwak „Głośność syreny Strażnika” (1.8.19). Starsza warstwa natywna bez
   sirenLevel → suwak ukryty, bo zapis i tak by nie zadziałał. */
function renderPoziomSyreny(s) {
  const box = document.getElementById("siren-level");
  const r = document.getElementById("set-siren-level");
  if (!box || !r) return;
  if (typeof s?.sirenLevel !== "number") { box.hidden = true; return; }
  box.hidden = false;
  try { localStorage.setItem(SYRENA_POZIOM_KLUCZ, String(s.sirenLevel)); } catch {}
  r.dataset.zapisane = String(s.sirenLevel);
  if (document.activeElement !== r) r.value = String(s.sirenLevel);
  pokazPoziomSyreny(parseInt(r.value, 10));
  // Przy „wibracja” i „zwykłe” syreny nie ma — suwak nieczynny, wybór zostaje.
  const bezSyreny = s.redMode && s.redMode !== "syrena";
  r.disabled = !!bezSyreny;
  box.classList.toggle("wylaczone", !!bezSyreny);
}
function pokazPoziomSyreny(p) {
  const out = document.getElementById("sl-val");
  if (!out) return;
  const k = poziomKanaluSyreny(p);
  out.textContent = p === 0
    ? UI.t("0% — bez syreny", "0% — no siren", "0% — без сирени")
    : (k === p ? `${p}%` : UI.t(`${p}% (baner: ${k}%)`, `${p}% (banner: ${k}%)`, `${p}% (банер: ${k}%)`));
}
/* Przewijanie ustawień palcem, który zaczął na suwaku, przestawiało głośność
   (emulator 07.12.2026: pionowy ruch od suwaka dał 83%, przy lewej krawędzi
   byłoby 0% = syrena wyciszona). Gest głównie pionowy albo przerwany przez
   przewijanie strony przywraca wartość sprzed dotknięcia i nic nie zapisuje.
   Klawiatura i czytnik ekranu nie dają zdarzeń wskaźnika — zapis jak dotąd. */
const gestSyreny = { x: 0, y: 0, przed: null, pion: false };
function cofnijGestSyreny(r) {
  gestSyreny.pion = true;
  if (gestSyreny.przed != null) { r.value = gestSyreny.przed; pokazPoziomSyreny(parseInt(r.value, 10)); }
}
document.getElementById("set-siren-level")?.addEventListener("pointerdown", (e) => {
  Object.assign(gestSyreny, { x: e.clientX, y: e.clientY, przed: e.target.dataset.zapisane ?? e.target.value, pion: false });
});
document.getElementById("set-siren-level")?.addEventListener("pointermove", (e) => {
  if (gestSyreny.przed == null || gestSyreny.pion) return;
  const dx = Math.abs(e.clientX - gestSyreny.x), dy = Math.abs(e.clientY - gestSyreny.y);
  if (dy > 10 && dy > dx) cofnijGestSyreny(e.target);
});
// Koniec gestu: stan zerujemy dopiero po „change” z tego samego dotknięcia (setTimeout 0),
// żeby flaga nie została na później — czytnik ekranu nie daje zdarzeń wskaźnika.
function koniecGestuSyreny(e) {
  if (gestSyreny.pion) cofnijGestSyreny(e.target);
  setTimeout(() => { gestSyreny.pion = false; gestSyreny.przed = null; }, 0);
}
document.getElementById("set-siren-level")?.addEventListener("pointercancel", (e) => { cofnijGestSyreny(e.target); koniecGestuSyreny(e); });
document.getElementById("set-siren-level")?.addEventListener("pointerup", koniecGestuSyreny);
document.getElementById("set-siren-level")?.addEventListener("input", (e) => {
  if (gestSyreny.pion) { cofnijGestSyreny(e.target); return; }
  pokazPoziomSyreny(parseInt(e.target.value, 10));
});
document.getElementById("set-siren-level")?.addEventListener("change", async (e) => {
  if (gestSyreny.pion) { cofnijGestSyreny(e.target); return; }
  if (e.target.value === e.target.dataset.zapisane) return;  // np. „change” po cofniętym geście
  const plugin = BG(); if (!plugin?.setSirenLevel) return;
  const p = Math.max(0, Math.min(100, parseInt(e.target.value, 10) || 0));
  try {
    const r = await plugin.setSirenLevel({ level: p });
    if (!r || r.sirenLevel !== p) throw new Error("brak potwierdzenia");
    e.target.dataset.zapisane = String(p);
    try { localStorage.setItem(SYRENA_POZIOM_KLUCZ, String(p)); } catch {}
    toast(p === 0
      ? UI.t("🔕 Syrena wyciszona — czerwony alarm przyjdzie z pełnym ekranem i wibracją.", "🔕 Siren muted — a red alert will come with the full screen and vibration.", "🔕 Сирену вимкнено — червона тривога прийде з повним екраном і вібрацією.")
      : UI.t(`🔊 Głośność syreny: ${p}%. Budzik bez zmian.`, `🔊 Siren volume: ${p}%. Your alarm clock is unchanged.`, `🔊 Гучність сирени: ${p}%. Будильник без змін.`));
  } catch (err) {
    console.warn("głośność syreny", err);
    alert(UI.t("Nie udało się zmienić tego ustawienia. Spróbuj ponownie.",
               "Could not change this setting. Please try again.",
               "Не вдалося змінити це налаштування. Спробуйте ще раз."));
  }
  refreshNativeSound();
});
async function refreshNativeSound() {
  const plugin = BG(); if (!plugin) return;
  try {
    const s = await plugin.status();
    renderNativeSound(s);
    // Prawdę o ustawieniu trzyma strona natywna (powiadomienia z serwera składa
    // Alarms.java). localStorage to tylko kopia dla otwartej aplikacji i trybu
    // wbudowanego — przy starcie wyrównujemy ją do natywnej.
    if (s.yellowLevel) { try { localStorage.setItem("straznik_zolty_poziom", s.yellowLevel); } catch {} }
    if (s.redSilent !== undefined) {
      try { localStorage.setItem("straznik_czerwony_cisza", s.redSilent ? "1" : "0"); } catch {}
    }
    if (TRYBY_CZERWONEGO.includes(s.redMode)) {
      try { localStorage.setItem("straznik_czerwony_tryb", s.redMode); } catch {}
    }
    renderTrybCzerwonego();
    if (typeof s.quietOn === "boolean") {
      try { localStorage.setItem(CISZA_KLUCZ, JSON.stringify({ on: s.quietOn, od: s.quietFrom,
        do: s.quietTo, czerwony: s.quietRed })); } catch {}
    }
    renderGodzinyCiszy();
    renderYellowLevel();
  } catch {}
}

/* ── wysokość paska tytułu ───────────────────────────────────────────────
   Atrybucja, legenda i plakietka połączenia wisiały na `top: 60px + safe-t`.
   Po przebudowie paska w 1.7.89 pasek urósł do 90 px i atrybucja wjechała
   POD ikony: przez pierwsze pięć sekund, zanim zwinie się do (i), jej tekst
   prześwitywał między przyciskami (zgłoszenie użytkownika 04.10.2026).
   To nie była nakładka na „stary pasek" — to JEDEN element, który sam się
   zwija, tyle że stał w złym miejscu.
   Mierzymy pasek zamiast wpisywać liczbę, bo jego wysokość zależy od treści,
   od paska systemowego i — od teraz — od wybranej wielkości tekstu. */
/* Powiększenie tekstu z ustawień SYSTEMU (Android: „Rozmiar czcionki” → WebView textZoom).
   Mnoży każdy rozmiar czcionki niezależnie od CSS, więc przy 200% podpisy dolnego paska
   (5 zakładek po ~76 px) nachodziły na siebie. Mierzymy mnożnik, żeby CSS mógł przyciąć
   wzrost tam, gdzie miejsca nie przybywa — jak systemowe paski zakładek na iOS i Androidzie.
   (przegląd UI 14.10.2026) */
function zmierzPowiekszenieSystemu() {
  const t = document.createElement("div");
  t.style.cssText = "position:absolute;visibility:hidden;font-size:100px";
  document.documentElement.appendChild(t);
  const z = parseFloat(getComputedStyle(t).fontSize) / 100;
  t.remove();
  if (!(z > 0 && isFinite(z))) return;
  const html = document.documentElement;
  html.style.setProperty("--zoom-sys", String(z));
  /* Łącznie z wielkością tekstu wybraną w Strażniku: od ~160% wiersze ustawień
     układają wartość pod nazwą, zamiast ucinać ją do „S…”. */
  const skala = parseFloat(getComputedStyle(html).getPropertyValue("--skala-tekstu")) || 1;
  // …albo gdy ekran jest wąski względem tekstu: 320 dp przy skali 1,3 to jak 246 px
  // przy zwykłym tekście — po ukraińsku nazwa sekcji dostawała 59 px i łamała się
  // w słupek (analiza responsywności 18.10.2026)
  html.classList.toggle("tekst-duzy", z * skala >= 1.6 || innerWidth / (z * skala) < 280);
}
zmierzPowiekszenieSystemu();
addEventListener("resize", () => requestAnimationFrame(zmierzPowiekszenieSystemu));

function zmierzPasekTytulu() {
  const tb = document.getElementById("topbar");
  if (tb) {
    const h = Math.round(tb.getBoundingClientRect().bottom);
    if (h > 0) document.documentElement.style.setProperty("--topbar-h", h + "px");
  }
  /* Atrybucja schodzi jeszcze niżej, gdy nad nią wisi plakietka połączenia
     („łączenie…", „tryb awaryjny…"). Obie stały dotąd na tej samej wysokości
     i plakietka, z wyższym z-index, zasłaniała początek listy źródeł. */
  const cb = document.getElementById("conn-badge");
  const widoczna = cb && !cb.classList.contains("hidden") && cb.getBoundingClientRect().height > 0;
  document.documentElement.style.setProperty("--pod-plakietka",
    widoczna ? (Math.round(cb.getBoundingClientRect().height) + 6) + "px" : "0px");
}
zmierzPasekTytulu();
addEventListener("resize", zmierzPasekTytulu);
{
  const tb = document.getElementById("topbar");
  // ResizeObserver i MutationObserver są od Chrome 64 i 18 — obie poniżej
  // naszej podłogi zgodności (80), więc można na nich polegać.
  if (tb && window.ResizeObserver) new ResizeObserver(zmierzPasekTytulu).observe(tb);
  const cb = document.getElementById("conn-badge");
  if (cb && window.MutationObserver)
    new MutationObserver(zmierzPasekTytulu).observe(cb, { attributes: true, attributeFilter: ["class"] });
}

/* ── wielkość tekstu ──────────────────────────────────────────────────────
   Zgłoszenie #4 (filo4444, 22.09.2026) i obietnica z notatek wydania 1.7.81.
   Cała typografia siedzi w `rem`, więc wystarczy jeden mnożnik na :root.
   Odstępy, wysokości i pole dotykowe zostają w px CELOWO — przy skalowaniu
   wszystkiego razem rosłaby też wysokość paska zakładek i okna przestałyby
   się mieścić (ten sam problem, który łataliśmy przez `--dlg-max`).
   Wartość ustawia też skrypt w nagłówku strony, przed pierwszym odmalowaniem;
   tutaj jest druga połowa: sterowanie i zapis. */
const SKALE_TEKSTU = ["0.87", "1", "1.15", "1.3"];
/* „Mniejsza” i automat dla małych okien (1.8.24, zgłoszenie z FB: laptop z podzielonym ekranem).
   Dopóki nikt nie wybrał wielkości, w przeglądarce na komputerze (wskaźnik myszy) w oknie niższym niż
   700 px albo węższym niż 760 px napisy są „Mniejsze”. Ten sam warunek liczy start.js przed
   pierwszym odmalowaniem. W aplikacji i na telefonach bez zmian. */
function oknoMale() {
  try { return !IS_APP && matchMedia("(pointer: fine)").matches && (innerHeight < 700 || innerWidth < 760); } catch { return false; }
}
function skalaWybrana() {
  try { const v = localStorage.getItem("straznik_skala_tekstu"); return SKALE_TEKSTU.includes(v) ? v : null; } catch { return null; }
}
function skalaTekstu() { return skalaWybrana() || (oknoMale() ? "0.87" : "1"); }
function renderSkalaTekstu() {
  const wybrana = skalaTekstu();
  const auto = document.getElementById("ts-auto");
  if (auto) auto.hidden = !(skalaWybrana() === null && wybrana === "0.87");
  document.documentElement.style.setProperty("--skala-tekstu", wybrana);
  zmierzPasekTytulu();   // większy tekst = wyższy pasek = niżej atrybucja
  zmierzPowiekszenieSystemu();
  for (const b of document.querySelectorAll("#text-size .chip")) {
    const on = b.dataset.skala === wybrana;
    b.classList.toggle("active", on);
    // sama klasa jest wyłącznie wizualna — czytnik ekranu czyta aria-pressed
    b.setAttribute("aria-pressed", on ? "true" : "false");
  }
}
for (const b of document.querySelectorAll("#text-size .chip")) {
  b.addEventListener("click", () => {
    const skala = b.dataset.skala;
    if (!SKALE_TEKSTU.includes(skala)) return;
    try { localStorage.setItem("straznik_skala_tekstu", skala); } catch {}
    renderSkalaTekstu();
  });
}
renderSkalaTekstu();
{
  let czeka = false;   // zmiana rozmiaru okna włącza albo wyłącza automat — raz na klatkę
  addEventListener("resize", () => { if (skalaWybrana() !== null || czeka) return; czeka = true;
    requestAnimationFrame(() => { czeka = false; if (getComputedStyle(document.documentElement).getPropertyValue("--skala-tekstu").trim() !== skalaTekstu()) renderSkalaTekstu(); }); });
}

/* ── głośność żółtego sygnału uwagi ───────────────────────────────────────── */
function renderYellowLevel() {
  const wybrany = chimeLevel();
  for (const b of document.querySelectorAll("#yellow-volume .chip"))
    b.classList.toggle("active", b.dataset.poziom === wybrany);
}
for (const b of document.querySelectorAll("#yellow-volume .chip")) {
  b.addEventListener("click", async () => {
    const poziom = b.dataset.poziom;
    try { localStorage.setItem("straznik_zolty_poziom", poziom); } catch {}
    renderYellowLevel();
    // zapis natywny decyduje o kanale powiadomienia przy zgaszonym ekranie (Android).
    // Na iOS od 1.7.96 (B13, 17.10.2026) metoda zapisuje poziom do wspólnego kontenera,
    // z którego czyta go rozszerzenie powiadomień; starsze buildy iOS jej nie mają —
    // proxy Capacitora odrzuca wtedy obietnicę, stąd await w try.
    try { await BG()?.setYellowLevel?.({ level: poziom }); } catch {}
    if (poziom !== "silent" && !(IS_APP && blockedByAlertsOff())) attentionChime();
  });
}
renderYellowLevel();
/* ── kopia ustawień w pliku (1.8.27, zgłoszenie z FB) ─────────────────────────
   Ustawienia → Język, tekst i wersja → „Kopia ustawień”. Logika, allowlista kluczy
   i walidacja pliku: kopia.js (window.StraznikKopia). Tutaj: okna, zapis pliku
   i — najważniejsze — wyrównanie warstwy natywnej po wczytaniu. Same wpisy
   w localStorage nie wystarczą: alarm przy zamkniętej aplikacji składa Alarms.java
   z własnych SharedPreferences i przychodzi tylko dla tematów FCM, na które zapisał
   się telefon. Dlatego po imporcie: ustawienia alarmu przez wtyczkę (z potwierdzeniem,
   jak przy ręcznej zmianie), potem syncObservedRegions — dopiero wtedy przeładowanie. */
const Kopia = window.StraznikKopia || null;
/* Wtyczka natywna „StraznikKopia”: udostepnij({ nazwa, tresc, tytul }) → { ok: true } (zapis do pamięci
   podręcznej i systemowe okno udostępniania; ok:false = użytkownik zamknął okno). Android: KopiaPlugin.java
   (też zapiszWTelefonie), iOS od 1.8.27: StraznikKopiaPlugin.swift. Bez wtyczki (starsza aplikacja):
   Web Share z plikiem, na stronie pobranie. */
const kopiaNatywna = () => window.Capacitor?.Plugins?.StraznikKopia || null;
/* „Zapisz w telefonie” (28.12.2026): systemowe okno „Zapisz jako” — Pobrane albo inny folder,
   bez konta Google (telefony bez usług Google, np. Huawei, nie mają w udostępnianiu Dysku). */
const kopiaWTelefonie = () => IS_APP && !IS_IOS && !!kopiaNatywna()?.zapiszWTelefonie;
async function zapiszPlikKopii(nazwa, tresc, cel) {
  const nat = kopiaNatywna();
  if (cel === "telefon" && kopiaWTelefonie()) {
    const r = await nat.zapiszWTelefonie({ nazwa, tresc });
    return r?.ok === false ? "anulowano" : "zapisano";
  }
  if (IS_APP && nat?.udostepnij) {
    const r = await nat.udostepnij({ nazwa, tresc,
      tytul: UI.t("Zapisz kopię ustawień Strażnika", "Save the Strażnik settings backup", "Зберегти копію налаштувань Strażnik") });
    return r?.ok === false ? "anulowano" : "udostepniono";
  }
  if (IS_APP) {
    // WebView Androida nie pobiera plików blob:, więc bez wtyczki zostaje tylko Web Share (iOS)
    const plik = new File([tresc], nazwa, { type: "application/json" });
    if (navigator.canShare?.({ files: [plik] })) {
      try { await navigator.share({ files: [plik] }); return "udostepniono"; }
      catch (e) { if (e?.name === "AbortError") return "anulowano"; throw e; }
    }
    throw new Error("brak zapisu pliku w tej wersji aplikacji");
  }
  const adres = URL.createObjectURL(new Blob([tresc], { type: "application/json" }));   // blob: z tej strony, nie z danych zewnętrznych
  const a = document.createElement("a");
  a.href = adres; a.download = nazwa; a.rel = "noopener";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(adres), 60000);
  return "pobrano";
}
/* Ustawienia alarmu do pliku: w aplikacji na Androidzie prawda z warstwy natywnej,
   gdzie indziej kopie z localStorage — i tylko te, które ktoś ustawił, żeby kopia
   ze strony nie nadpisała telefonowi trybu czerwonego wartościami domyślnymi. */
async function alarmyDoKopii() {
  const bg = BG();
  if (IS_APP && !IS_IOS && bg?.status) {
    try {
      const s = await bg.status(), a = {};
      if (TRYBY_CZERWONEGO.includes(s.redMode)) a.czerwonyTryb = s.redMode;
      if (Object.prototype.hasOwnProperty.call(CHIME_LEVELS, s.yellowLevel)) a.zoltyPoziom = s.yellowLevel;
      if (Number.isInteger(s.sirenLevel)) a.syrenaPoziom = s.sirenLevel;
      if (typeof s.torch === "boolean") a.latarka = s.torch;
      if (typeof s.forceMaxVolume === "boolean") a.pelnaGlosnosc = s.forceMaxVolume;
      if (typeof s.quietOn === "boolean") a.cisza = { on: s.quietOn, od: s.quietFrom, do: s.quietTo, czerwony: s.quietRed };
      return a;
    } catch {}
  }
  const ma = (k) => { try { return localStorage.getItem(k) !== null; } catch { return false; } };
  const a = {};
  if (ma("straznik_zolty_poziom")) a.zoltyPoziom = chimeLevel();
  if (!IS_IOS) {
    if (ma("straznik_czerwony_tryb") || ma("straznik_czerwony_cisza")) a.czerwonyTryb = czerwonyTryb();
    if (ma(SYRENA_POZIOM_KLUCZ)) a.syrenaPoziom = poziomSyreny();
    if (ma(CISZA_KLUCZ)) a.cisza = ciszaUstawienia();
  }
  return a;
}
/* Ustawienia alarmu z pliku → warstwa natywna. Każda zmiana tą samą metodą co przełącznik
   w Ustawieniach i uznana dopiero po potwierdzeniu; tylko to, co różni się od obecnego
   stanu (np. latarka przy włączeniu błyska na próbę). Zwraca nazwy nieudanych kroków. */
async function alarmyZKopii(a) {
  const bg = BG(), bledy = [];
  if (!a || !IS_APP || !bg) return bledy;
  if (IS_IOS) {
    if (a.zoltyPoziom) { try { await bg.setYellowLevel?.({ level: a.zoltyPoziom }); } catch {} }
    return bledy;
  }
  let s = {};
  try { s = (await bg.status?.()) || {}; } catch {}
  const krok = async (nazwa, trzeba, wywolaj, potwierdzone) => {
    if (!trzeba) return;
    try { if (!potwierdzone(await wywolaj())) bledy.push(nazwa); } catch (err) { console.warn("kopia:", nazwa, err); bledy.push(nazwa); }
  };
  await krok("czerwony", a.czerwonyTryb && a.czerwonyTryb !== s.redMode && bg.setRedMode,
    () => bg.setRedMode({ mode: a.czerwonyTryb }), (r) => r?.redMode === a.czerwonyTryb);
  await krok("zolty", a.zoltyPoziom && a.zoltyPoziom !== s.yellowLevel && bg.setYellowLevel,
    () => bg.setYellowLevel({ level: a.zoltyPoziom }), (r) => r?.yellowLevel === a.zoltyPoziom);
  await krok("syrena", a.syrenaPoziom !== undefined && a.syrenaPoziom !== s.sirenLevel && bg.setSirenLevel,
    () => bg.setSirenLevel({ level: a.syrenaPoziom }), (r) => r?.sirenLevel === a.syrenaPoziom);
  await krok("latarka", typeof a.latarka === "boolean" && a.latarka !== s.torch && s.torchAvailable !== false && bg.setTorch,
    () => bg.setTorch({ enabled: a.latarka }), (r) => r?.torch === a.latarka);
  await krok("glosnosc", typeof a.pelnaGlosnosc === "boolean" && a.pelnaGlosnosc !== s.forceMaxVolume && bg.setForceMaxVolume,
    () => bg.setForceMaxVolume({ enabled: a.pelnaGlosnosc }), (r) => r?.forceMaxVolume === a.pelnaGlosnosc);
  const c = a.cisza;
  await krok("cisza", c && bg.setQuietHours && !(s.quietOn === c.on && s.quietFrom === c.od && s.quietTo === c.do && s.quietRed === c.czerwony),
    () => bg.setQuietHours({ enabled: c.on, from: c.od, to: c.do, red: c.czerwony }),
    (r) => !!r && r.quietOn === c.on && r.quietFrom === c.od && r.quietTo === c.do && r.quietRed === c.czerwony);
  return bledy;
}
/* Napisy samego okna kopii. Sekcję w Ustawieniach tłumaczy i18n.js po identyfikatorach
   (podgląd języka w oknie, przejście na EN i słownik EN→UK) — tak jak resztę ustawień. */
function kopiaTeksty() {
  const t = (id, pl, en, uk) => { const el = document.getElementById(id); if (el) el.textContent = UI.t(pl, en, uk); };
  t("kopia-okno-x", "Zamknij", "Close", "Закрити");
  t("kopia-okno-nie", "Anuluj", "Cancel", "Скасувати");
  t("kopia-okno-tel", "Zapisz w telefonie", "Save on the phone", "Зберегти на телефоні");
  t("kopia-trasy-t", "Dołącz nagrane trasy GPS z GROTY", "Include recorded GPS routes from GROTA", "Додати записані GPS-маршрути з GROTA");
}
kopiaTeksty();
function grotaWTejAplikacji() { return IS_APP && !grotaWylaczona(); }
function ileTrasGroty() {
  try {
    const m = JSON.parse(localStorage.getItem("grota_miejsca") || "[]");
    return Array.isArray(m) ? m.reduce((n, pl) => n + (pl?.routes && typeof pl.routes === "object" ? Object.keys(pl.routes).length : 0), 0) : 0;
  } catch { return 0; }
}
/* Jedno okno na oba kroki: ostrzeżenie przed zapisem i podgląd przed wczytaniem. */
function kopiaOkno({ tytul, html, tak, trasy = null, telefon = false }) {
  const okno = document.getElementById("kopia-okno");
  if (!okno) return Promise.resolve(false);
  document.getElementById("kopia-okno-h").textContent = tytul;
  document.getElementById("kopia-okno-tresc").innerHTML = html;
  document.getElementById("kopia-okno-tak").textContent = tak;
  const tl = document.getElementById("kopia-trasy-l"), tb = document.getElementById("kopia-trasy");
  tl.hidden = trasy === null;
  tb.checked = false;   // trasy pokazują codzienne drogi — dołączane tylko z wyboru
  const tel = document.getElementById("kopia-okno-tel");
  tel.hidden = !telefon;
  /* Przyciski kończą od razu, nie czekając na zdarzenie „close” — w Chrome 156 (podgląd
     28.12.2026) zamknięcie okna nie zawsze je wysyłało i obietnica wisiała. „close” zostaje
     dla ✕, Esc i systemowego „wstecz” (wtedy = Anuluj). */
  return new Promise((gotowe) => {
    let koniec = false;
    const tak = document.getElementById("kopia-okno-tak"), nie = document.getElementById("kopia-okno-nie");
    const zakoncz = (w) => {
      if (koniec) return;
      koniec = true;
      okno.removeEventListener("close", naZamkniecie);
      if (okno.open) okno.close();
      gotowe(w);
    };
    const naZamkniecie = () => zakoncz(false);
    tak.onclick = () => zakoncz({ trasy: tb.checked, cel: "udostepnij" });
    tel.onclick = () => zakoncz({ trasy: tb.checked, cel: "telefon" });
    nie.onclick = () => zakoncz(false);
    okno.addEventListener("close", naZamkniecie);
    okno.showModal();
  });
}
document.getElementById("kopia-zapisz")?.addEventListener("click", async (e) => {
  if (!Kopia) return;
  const zGrota = grotaWTejAplikacji(), trasy = zGrota ? ileTrasGroty() : 0;
  const p = (pl, en, uk) => `<p>${UI.t(pl, en, uk)}</p>`;
  const html = p("Plik zawiera <b>nazwy i położenia Twoich miejsc</b>" + (zGrota ? ", miejsca i notatki z GROTY" : "") + " oraz ustawienia alarmów. Zachowaj go dla siebie — np. na własnym Dysku Google albo w e-mailu do siebie. <b>Nie wysyłaj go innym osobom i nie publikuj.</b>",
      "The file contains <b>the names and locations of your places</b>" + (zGrota ? ", places and notes from GROTA" : "") + " and your alert settings. Keep it to yourself — e.g. on your own Google Drive or in an e-mail to yourself. <b>Do not send it to other people or publish it.</b>",
      "Файл містить <b>назви й розташування ваших місць</b>" + (zGrota ? ", місця й нотатки з GROTA" : "") + " та налаштування тривог. Зберігайте його для себе — наприклад, на власному Google Диску або в листі собі. <b>Не надсилайте його іншим і не публікуйте.</b>")
    + `<p class="fineprint">${UI.t("Strażnik niczego nie wysyła na serwer — plik powstaje na tym urządzeniu.", "Strażnik sends nothing to the server — the file is created on this device.", "Strażnik нічого не надсилає на сервер — файл створюється на цьому пристрої.")}</p>`;
  const wybor = await kopiaOkno({
    tytul: UI.t("Zapisz ustawienia do pliku", "Save settings to a file", "Зберегти налаштування у файл"),
    html, tak: kopiaWTelefonie() ? UI.t("Udostępnij", "Share", "Поділитися") : UI.t("Zapisz plik", "Save file", "Зберегти файл"),
    trasy: trasy > 0 ? trasy : null, telefon: kopiaWTelefonie() });
  if (!wybor) return;
  e.target.disabled = true;
  try {
    const plik = Kopia.zbuduj(localStorage, { alarmy: await alarmyDoKopii(), grota: zGrota, trasy: wybor.trasy,
      zrodlo: IS_IOS ? "ios" : IS_APP ? "android" : "www" });
    const wynik = await zapiszPlikKopii(Kopia.nazwaPliku(), JSON.stringify(plik, null, 1), wybor.cel);
    if (wynik === "zapisano") toast(UI.t("Plik z ustawieniami zapisano w telefonie.", "The settings file was saved on the phone.", "Файл із налаштуваннями збережено на телефоні."), 6000);
    if (wynik === "pobrano") toast(UI.t("Plik z ustawieniami jest w pobranych plikach.", "The settings file is in your downloads.", "Файл із налаштуваннями — у завантаженнях."), 6000);
  } catch (err) {
    console.warn("kopia: zapis", err);
    alert(UI.t("Nie udało się zapisać pliku z ustawieniami.", "Could not save the settings file.", "Не вдалося зберегти файл із налаштуваннями."));
  } finally { e.target.disabled = false; }
});
document.getElementById("kopia-wczytaj")?.addEventListener("click", () => document.getElementById("kopia-plik")?.click());
function kopiaBlad(w) {
  const s = String(w.szczegol || "").slice(0, 60);   // alert() to zwykły tekst — bez esc
  const T = {
    rozmiar: ["Plik jest za duży (ponad 2 MB) — to nie jest kopia ustawień Strażnika.", "The file is too large (over 2 MB) — it is not a Strażnik settings backup.", "Файл завеликий (понад 2 МБ) — це не копія налаштувань Strażnik."],
    json: ["To nie jest plik kopii ustawień Strażnika.", "This is not a Strażnik settings backup file.", "Це не файл копії налаштувань Strażnik."],
    format: ["To nie jest plik kopii ustawień Strażnika.", "This is not a Strażnik settings backup file.", "Це не файл копії налаштувань Strażnik."],
    wersja: Number(w.szczegol) > Kopia.WERSJA
      ? ["Plik pochodzi z nowszej wersji Strażnika — zaktualizuj aplikację i spróbuj ponownie.", "The file comes from a newer version of Strażnik — update the app and try again.", "Файл створено новішою версією Strażnik — оновіть застосунок і спробуйте ще раз."]
      : ["Nieznana wersja pliku kopii — nic nie wczytano.", "Unknown backup file version — nothing was loaded.", "Невідома версія файлу копії — нічого не завантажено."],
    klucz: [`Plik zawiera nieznane pole „${s}” — nic nie wczytano.`, `The file contains an unknown field “${s}” — nothing was loaded.`, `Файл містить невідоме поле «${s}» — нічого не завантажено.`],
    miejsca: [`Błędne miejsca w pliku${s ? ` („${s}”)` : ""}: więcej niż 8, złe województwo albo współrzędne — nic nie wczytano.`, `Invalid places in the file${s ? ` (“${s}”)` : ""}: more than 8, a wrong province or coordinates — nothing was loaded.`, `Помилкові місця у файлі${s ? ` («${s}»)` : ""}: понад 8, неправильне воєводство або координати — нічого не завантажено.`],
    ustawienie: [`Błędna wartość ustawienia „${s}” — nic nie wczytano.`, `Invalid value of the setting “${s}” — nothing was loaded.`, `Неправильне значення налаштування «${s}» — нічого не завантажено.`],
    alarmy: ["Błędne ustawienia alarmów w pliku — nic nie wczytano.", "Invalid alert settings in the file — nothing was loaded.", "Помилкові налаштування тривог у файлі — нічого не завантажено."],
    grota: ["Błędne dane GROTY w pliku — nic nie wczytano.", "Invalid GROTA data in the file — nothing was loaded.", "Помилкові дані GROTA у файлі — нічого не завантажено."],
  }[w.kod] || ["Nie udało się wczytać pliku.", "Could not load the file.", "Не вдалося завантажити файл."];
  return UI.t(...T);
}
function kopiaPodglad(plan) {
  const s = Kopia.podsumuj(plan), li = [];
  const data = (() => { const d = new Date(plan.utworzono); return isNaN(d) ? "" : d.toLocaleString(UI.lang === "en" ? "en-GB" : UI.lang === "uk" ? "uk-UA" : "pl-PL"); })();
  if (s.miejsca !== null) li.push(UI.t(
    `Moje miejsca: ${s.miejsca} z pliku zamiast obecnych ${savedPlaces.length} (alarmy dla ${s.miejscaAlarmy}, z zapisanym położeniem ${s.miejscaGps})`,
    `My places: ${s.miejsca} from the file instead of the current ${savedPlaces.length} (alerts for ${s.miejscaAlarmy}, with a saved location ${s.miejscaGps})`,
    `Мої місця: ${s.miejsca} з файлу замість поточних ${savedPlaces.length} (тривоги для ${s.miejscaAlarmy}, зі збереженим розташуванням ${s.miejscaGps})`));
  if (s.alarmy) {
    const a = s.alarmy, cz = { syrena: UI.t("z syreną", "with the siren", "із сиреною"), wibracja: UI.t("tylko wibracja", "vibration only", "лише вібрація"), zwykle: UI.t("zwykłe powiadomienie", "normal notification", "звичайне сповіщення") };
    const cz2 = a.czerwonyTryb ? UI.t(`czerwony ${cz[a.czerwonyTryb]}`, `red ${cz[a.czerwonyTryb]}`, `червоний ${cz[a.czerwonyTryb]}`) : "";
    const lat = typeof a.latarka === "boolean" ? (a.latarka ? UI.t("z latarką", "with the flashlight", "з ліхтариком") : UI.t("bez latarki", "no flashlight", "без ліхтарика")) : "";
    const ci = a.cisza ? (a.cisza.on ? UI.t(`godziny ciszy ${minutyNaCzas(a.cisza.od)}–${minutyNaCzas(a.cisza.do)}`, `quiet hours ${minutyNaCzas(a.cisza.od)}–${minutyNaCzas(a.cisza.do)}`, `години тиші ${minutyNaCzas(a.cisza.od)}–${minutyNaCzas(a.cisza.do)}`) : UI.t("bez godzin ciszy", "no quiet hours", "без годин тиші")) : "";
    const sy = a.syrenaPoziom !== undefined ? UI.t(`syrena ${a.syrenaPoziom}%`, `siren ${a.syrenaPoziom}%`, `сирена ${a.syrenaPoziom}%`) : "";
    const zp = { normal: UI.t("normalnie", "normal", "звичайно"), quiet: UI.t("ciszej", "quieter", "тихіше"), silent: UI.t("bez dźwięku", "silent", "без звуку") }[a.zoltyPoziom];
    const zo = zp ? UI.t(`żółty ${zp}`, `yellow ${zp}`, `жовтий ${zp}`) : "";
    const opis = [cz2, zo, sy, lat, ci].filter(Boolean).join(", ");
    li.push(UI.t("Ustawienia alarmów", "Alert settings", "Налаштування тривог") + (opis ? `: ${opis}` : ""));
  }
  if (s.ustawienia) li.push(UI.t("Ustawienia aplikacji i mapy (język, wielkość tekstu, wygląd mapy i ikon)", "App and map settings (language, text size, map and icon look)", "Налаштування застосунку й мапи (мова, розмір тексту, вигляд мапи й значків)"));
  if (s.grotaMiejsca !== null) li.push(UI.t(`GROTA: miejsca ${s.grotaMiejsca}, notatki ${s.grotaNotatki}, trasy ${s.grotaTrasy}`, `GROTA: places ${s.grotaMiejsca}, notes ${s.grotaNotatki}, routes ${s.grotaTrasy}`, `GROTA: місця ${s.grotaMiejsca}, нотатки ${s.grotaNotatki}, маршрути ${s.grotaTrasy}`));
  let html = `<p>${UI.t(`Plik${data ? ` z ${esc(data)}` : ""}. Po wczytaniu zostaną zastąpione:`, `File${data ? ` from ${esc(data)}` : ""}. Loading it will replace:`, `Файл${data ? ` від ${esc(data)}` : ""}. Після завантаження буде замінено:`)}</p>`
    + `<ul>${li.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
  if (s.grotaPominieta) html += `<p class="fineprint">${UI.t("Dane GROTY z pliku zostaną pominięte — GROTA działa tylko w aplikacji na telefon.", "GROTA data from the file will be skipped — GROTA only works in the phone app.", "Дані GROTA з файлу буде пропущено — GROTA працює лише в застосунку на телефоні.")}</p>`;
  html += `<p class="fineprint">${UI.t("Obecnych ustawień nie da się potem przywrócić — jeśli są potrzebne, najpierw zapisz je do pliku. Po wczytaniu aplikacja uruchomi się ponownie.", "The current settings cannot be restored afterwards — if you need them, save them to a file first. After loading, the app restarts.", "Поточні налаштування потім не відновити — якщо вони потрібні, спершу збережіть їх у файл. Після завантаження застосунок перезапуститься.")}</p>`;
  return html;
}
/* Wczytanie po potwierdzeniu: localStorage → warstwa natywna alarmu → tematy FCM
   (miejsca, powiaty) → przeładowanie. Kolejność ma znaczenie: synchronizacja tematów
   liczy powiaty z NOWYCH miejsc, więc savedPlaces musi być już podmienione. */
async function wczytajKopie(plan) {
  Kopia.zastosuj(localStorage, plan);
  const bledy = await alarmyZKopii(plan.alarmy);
  savedPlaces = Places?.load(localStorage) || [];
  renderPlacesSummary();
  try { await wczytajGranicePowiatow(); } catch {}
  let tematy = true;
  try { await syncObservedRegions(); } catch (err) { console.warn("kopia: tematy", err); tematy = false; }
  if (bledy.length || !tematy)
    alert(UI.t("Ustawienia wczytano, ale część ustawień alarmu nie została potwierdzona przez telefon. Sprawdź je w Ustawieniach → Sygnały dźwiękowe i Alarmy.",
      "Settings were loaded, but the phone did not confirm some alert settings. Check them in Settings → Alert sounds and Alerts.",
      "Налаштування завантажено, але телефон не підтвердив частину налаштувань тривог. Перевірте їх у Налаштуваннях → Звукові сигнали та Тривоги."));
  setTimeout(() => location.reload(), 300);
}
document.getElementById("kopia-plik")?.addEventListener("change", async (e) => {
  const input = e.target, plik = input.files?.[0];
  input.value = "";   // ten sam plik wybrany drugi raz też ma wywołać „change”
  if (!plik || !Kopia) return;
  if (plik.size > Kopia.MAKS_BAJTOW) { alert(kopiaBlad({ kod: "rozmiar" })); return; }
  let tresc;
  try { tresc = await plik.text(); } catch { alert(kopiaBlad({ kod: "json" })); return; }
  const w = Kopia.sprawdz(tresc, { grotaDostepna: grotaWTejAplikacji() });
  if (!w.ok) { alert(kopiaBlad(w)); return; }
  const tak = await kopiaOkno({ tytul: UI.t("Wczytać ustawienia z pliku?", "Load settings from the file?", "Завантажити налаштування з файлу?"),
    html: kopiaPodglad(w.plan), tak: UI.t("Wczytaj i zastąp", "Load and replace", "Завантажити й замінити") });
  if (!tak) return;
  await wczytajKopie(w.plan);
});
/* B13 (17.10.2026): rozszerzenie powiadomień iOS ma własny kontener i nie widzi
   ustawień aplikacji — czyta język i poziom żółtego ze wspólnej grupy, do której
   zapisuje wyłącznie ta strona. Przy starcie, bo kto nigdy nie zmienia ustawień,
   inaczej nie zapisałby nic; zmiana języka przeładowuje stronę, więc tu też trafia.
   Bez tego pierwszy push testowy NSE przyszedł po polsku i z dźwiękiem mimo „Bez
   dźwięku”. Starsze buildy iOS nie mają tych metod — obietnica odrzucona, łapiemy. */
if (IS_IOS) {
  const nse = BG();
  Promise.resolve().then(() => nse?.setPushLanguage?.({ lang: UI.lang || "pl" })).catch(() => {});
  Promise.resolve().then(() => nse?.setYellowLevel?.({ level: chimeLevel() })).catch(() => {});
} else if (IS_APP) {
  /* Android od 1.8.19 (push z danymi, 06.12.2026): natywny alarm składa nagłówek
     i stałe teksty w języku aplikacji — StraznikFcmService czyta język z ustawień
     zapisanych tutaj. Do pierwszego uruchomienia nowej wersji alarm jest po polsku.
     Starsze buildy nie mają metody — obietnica odrzucona, łapiemy. */
  Promise.resolve().then(() => BG()?.setPushLanguage?.({ lang: UI.lang || "pl" })).catch(() => {});
}
/* Suwak „Alarmy na tym telefonie” (15.09.2026 zamiast pola „Nie chcę alarmów”):
   włączony = alarmy przychodzą. Stan wypisania pokazuje status nad suwakiem —
   z potwierdzeniem z Firebase, a nie z samego zapisu w aplikacji. */
const alertsOnBox = document.getElementById("set-alerts-on");
if (alertsOnBox) {
  alertsOnBox.checked = !alertsOff();
  alertsOnBox.addEventListener("change", async (e) => {
    const off = !e.target.checked;
    if (off && !confirm(UI.t(`Wyłączyć alarmy na tym telefonie?\n\nTelefon zostanie wypisany ze wszystkich województw, więc powiadomienia o alarmach nie przyjdą, a Strażnik nie będzie przypominał o zgodach. Mapa działa dalej.\n\nZgody na powiadomienia w ustawieniach ${IS_IOS ? "iPhone'a" : "Androida"} zostają bez zmian — aplikacja nie może ich zmienić; wyłączysz je w ustawieniach systemu.`, `Turn off alerts on this phone?\n\nThis phone will be unsubscribed from every province, so no alert notifications will arrive and Strażnik will not remind you about permissions. The map keeps working.\n\n${IS_IOS ? "iPhone" : "Android"} notification permissions stay as they are — the app cannot change them; you can switch them off in system settings.`, `Вимкнути тривоги на цьому телефоні?\n\nТелефон буде відписано від усіх воєводств, тож сповіщення про тривоги не приходитимуть, а Strażnik не нагадуватиме про дозволи. Мапа працює далі.\n\nДозволи на сповіщення в налаштуваннях ${IS_IOS ? "iPhone" : "Android"} лишаються без змін — застосунок не може їх змінити; вимкнете їх у налаштуваннях системи.`))) {
      e.target.checked = true;
      return;
    }
    try {
      if (off) localStorage.setItem(ALERTS_OFF_KEY, "1");
      else { localStorage.removeItem(ALERTS_OFF_KEY); localStorage.removeItem(BGWARN_HIDDEN_KEY); }
    } catch {}
    try { await syncObservedRegions(); } catch {}
    refreshBgStatus(); refreshBgWarning();
    // potwierdzenie z Firebase przychodzi po chwili — odświeżamy status jeszcze dwa razy
    setTimeout(() => refreshBgStatus(), 3000); setTimeout(() => refreshBgStatus(), 9000);
    toast(off ? (UI.t("🔕 Alarmy wyłączone na tym telefonie. Mapa działa dalej.", "🔕 Alerts are off on this phone. The map keeps working.", "🔕 Тривоги вимкнено на цьому телефоні. Мапа працює далі."))
      : (UI.t("🔔 Alarmy znów włączone dla Twoich miejsc.", "🔔 Alerts are on again for your places.", "🔔 Тривоги знову ввімкнено для ваших місць.")), 6000);
  });
}
document.getElementById("set-force-volume")?.addEventListener("change", async (e) => {
  const plugin = BG(); if (!plugin) return;
  const want = e.target.checked;
  // świadoma zgoda: nie może wyć na maksa w nocy u kogoś, kto tego nie chce
  if (want && !confirm(UI.t("Włączyć pełną głośność czerwonego alarmu?\n\nPrzy czerwonym alarmie Strażnik ustawi głośność „Alarmy” w Androidzie na maksimum — także w nocy. Poprzednia głośność wróci po wyciszeniu alarmu. Wyłączysz to tym samym przełącznikiem.", "Turn on full volume for red alerts?\n\nDuring a red alert Strażnik will set the Android “Alarms” volume to maximum — also at night. The previous volume returns after you silence the alert. You can turn this off with the same switch.", "Увімкнути повну гучність червоної тривоги?\n\nПри червоній тривозі Strażnik встановить гучність «Будильники» в Android на максимум — також уночі. Попередня гучність повернеться після вимкнення тривоги. Вимкнете це тим самим перемикачем."))) {
    e.target.checked = false;
    return;
  }
  try {
    await plugin.setForceMaxVolume({ enabled: want });
    toast(want
      ? (UI.t("🔊 Czerwony alarm zagra na pełnej głośności.", "🔊 Red alerts will play at full volume.", "🔊 Червона тривога звучатиме на повній гучності."))
      : (UI.t("Czerwony alarm użyje obecnej głośności „Alarmy”.", "Red alerts use your current “Alarms” volume.", "Червона тривога використає поточну гучність «Будильники».")));
  } catch (err) { e.target.checked = !want; toast("Błąd: " + err); }
  refreshNativeSound();
});
document.getElementById("set-torch")?.addEventListener("change", async (e) => {
  const want = e.target.checked;
  try {
    const r = await BG()?.setTorch?.({ enabled: want });
    if (!r || r.torch !== want) throw new Error("brak potwierdzenia");
    toast(want
      ? UI.t("🔦 Latarka będzie migać przy czerwonym alarmie — teraz trzy błyski próby.", "🔦 The torch will flash on a red alert — three test flashes now.", "🔦 Ліхтарик блиматиме при червоній тривозі — зараз три пробні спалахи.")
      : UI.t("Latarka nie będzie migać przy alarmie.", "The torch will not flash on alerts.", "Ліхтарик не блиматиме при тривозі."));
  } catch (err) {
    console.warn("latarka", err);
    alert(UI.t("Nie udało się zmienić tego ustawienia. Spróbuj ponownie.",
               "Could not change this setting. Please try again.",
               "Не вдалося змінити це налаштування. Спробуйте ще раз."));
  }
  refreshNativeSound();
});
document.getElementById("btn-sound-settings")?.addEventListener("click", () => BG()?.openSoundSettings?.());
/* Przy wyłączonych alarmach test nie może udawać, że alarm zadziała (15.09.2026:
   „test 5 s przechodzi”, choć telefon był wypisany — test jest lokalny, bez FCM). */
function blockedByAlertsOff() {
  if (!alertsOff()) return false;
  // alert(), nie toast: toast chował się pod otwartym oknem ustawień (sprawdzone na emulatorze)
  alert(UI.t("🔕 Alarmy są wyłączone na tym telefonie, więc alarm by nie przyszedł.\n\nWłącz „Alarmy na tym telefonie” w zakładce Alarmy, żeby przetestować.", "🔕 Alerts are off on this phone, so no alert would arrive.\n\nTurn on “Alerts on this phone” in the Alerts tab to test.", "🔕 Тривоги вимкнено на цьому телефоні, тож тривога не прийшла б.\n\nУвімкніть «Тривоги на цьому телефоні» у вкладці Тривоги, щоб протестувати."));
  return true;
}
async function nativeTest(level) {
  const plugin = BG(); if (!plugin?.testNativeAlarm) return;
  if (blockedByAlertsOff()) return;
  document.getElementById("settings").close();
  // iOS zwraca {scheduled:false, reason:"denied"} przy zablokowanych powiadomieniach;
  // bez tego toast obiecywał alarm, który nigdy nie przyszedł. Android zwraca undefined.
  // `lang`: na iOS treść testu była zawsze po polsku; Android parametr pomija
  const r = await plugin.testNativeAlarm({ level, delayMs: 5000, voivodeship: myVoiv() || "lubelskie",
                                           lang: UI.lang });
  if (r && r.scheduled === false)
    return toast(UI.t("Powiadomienia są zablokowane — włącz je w Ustawienia → Strażnik → Powiadomienia.", "Notifications are blocked — enable them in Settings → Strażnik → Notifications.", "Сповіщення заблоковано — увімкніть їх у Налаштування → Strażnik → Сповіщення."), 6000);
  /* iOS (11.10.2026): czerwony test idzie jako alarm krytyczny tylko ze zgodą Apple.
     Bez niej wyciszony iPhone milczy — człowiek odkładał telefon, nie słyszał nic
     i uznawał aplikację za zepsutą. Mówimy to PRZED testem. Android zwraca
     undefined, więc oba warunki go omijają. */
  if (r?.silentRisk)
    return toast(UI.t("Test alarmu za 5 sekund. Przy wyciszonym iPhonie będzie cichy: bez zgody na alarm krytyczny system wycisza powiadomienia. Zgodę daje przycisk „Włącz alarm mimo wyciszenia” w ustawieniach.",
      "Test alert in 5 seconds. On a muted iPhone it will be silent: without the critical-alert permission iOS mutes notifications. The “Turn on alert despite silent mode” button in settings grants it.",
      "Тест тривоги за 5 секунд. На iPhone з вимкненим звуком він буде тихим: без дозволу на критичну тривогу система приглушує сповіщення. Дозвіл дає кнопка «Увімкнути тривогу попри вимкнений звук» у налаштуваннях."), 9000);
  if (r?.critical)
    return toast(UI.t("Test alarmu za 5 sekund — przyjdzie jak prawdziwy czerwony alarm, także przy wyciszonym telefonie.",
      "Test alert in 5 seconds — it arrives like a real red alert, even on a muted phone.",
      "Тест тривоги за 5 секунд — прийде як справжня червона тривога, навіть на телефоні з вимкненим звуком."), 7000);
  toast(UI.t("Test alarmu za 5 sekund — możesz teraz zablokować ekran.", "Test alert in 5 seconds — you can lock the screen now.", "Тест тривоги за 5 секунд — можете зараз заблокувати екран."), 5000);
}
document.getElementById("btn-native-test")?.addEventListener("click", () => nativeTest("high"));
document.getElementById("btn-native-test-yellow")?.addEventListener("click", () => nativeTest("elevated"));
// po deklaracji BG (const) — wcześniej byłby błąd strefy martwej
if (IS_APP) {
  try { BG()?.addListener?.("fcmAlarm", onForegroundPush); } catch (e) { console.warn("fcmAlarm", e); }
  if (!IS_IOS) {
    // przed pierwszą oceną poziomu; gdy warstwa natywna milczy, alarm rusza po 1,5 s
    poAlarmieCzeka = Promise.race([odbierzPoAlarmie(), new Promise(r => setTimeout(r, 1500))])
      .catch(e => console.warn("poAlarmie", e)).then(() => { poAlarmieCzeka = null; });
    try { BG()?.addListener?.("poAlarmie", () => odbierzPoAlarmie().catch(e => console.warn("poAlarmie", e))); }
    catch (e) { console.warn("poAlarmie", e); }
  }
}
for (const kind of ["neptun", "adsb"]) {
  const sel = document.getElementById(`set-trail-${kind}`);
  if (!sel) continue;
  sel.value = trailMode(kind);
  sel.addEventListener("change", () => {
    try { localStorage.setItem(TRAIL_KEYS[kind], sel.value); } catch {}
    if (kind === "adsb" && mapReady) drawFollowTrail();
    odswiezWartosciUstawien();
  });
}
{
  // Tryb dla daltonistów (1.8.24): kolory ustala wyglad.js przy starcie, więc zmiana przeładowuje
  const sel = document.getElementById("set-daltonizm");
  if (sel) {
    sel.value = window.STRAZNIK_DALTONIZM ? "1" : "0";
    sel.addEventListener("change", () => {
      try { if (sel.value === "1") localStorage.setItem("straznik_daltonizm", "1"); else localStorage.removeItem("straznik_daltonizm"); } catch {}
      location.reload();
    });
  }
}
{
  const sel = document.getElementById("set-lekki");
  if (sel) {
    // „Automatycznie” rozpoznaje przeglądarki telewizorów — w aplikacji jest tylko włączony albo wyłączony
    if (IS_APP) sel.querySelector('option[value="auto"]')?.remove();
    sel.value = lekkiWybor() === "1" ? "1" : IS_APP || lekkiWybor() === "0" ? "0" : "auto";
    sel.addEventListener("change", () => {
      try {
        if (sel.value === "auto") localStorage.removeItem(LEKKI_KEY); else localStorage.setItem(LEKKI_KEY, sel.value);
        // Dawny wybór „3D” albo „Powiaty” zostawiłby ciężką mapę mimo lekkiego trybu. Oba są domyślne
        // w zwykłym widoku, więc po wyłączeniu wracają same; wybór zrobiony JUŻ w lekkim trybie zostaje.
        if (sel.value === "1") {
          if (localStorage.getItem("straznik_widok") === "3d") localStorage.removeItem("straznik_widok");
          if (localStorage.getItem(PODZIAL_KEY) === "pow") localStorage.removeItem(PODZIAL_KEY);
        }
      } catch {}
      // rozdzielczość i wygładzanie ustawia się przy tworzeniu mapy — trzeba przeładować
      location.reload();
    });
  }
}
{
  const sel = document.getElementById("set-podzial");
  if (sel) {
    sel.value = podzialMapy();
    sel.addEventListener("change", () => {
      try { localStorage.setItem(PODZIAL_KEY, sel.value); } catch {}
      applyPodzialMapy();
      odswiezWartosciUstawien();
    });
  }
}
{
  const sel = document.getElementById("set-okregi");
  if (sel) {
    sel.value = okregiTryb();
    sel.addEventListener("change", () => {
      try { localStorage.setItem(OKREGI_KEY, sel.value); } catch {}
      if (mapReady) okregiWybranego(_okragWybrany);
    });
  }
}

const aboutDlg = document.getElementById("about");
document.getElementById("btn-about").onclick = () => { oznaczZMenu(aboutDlg, true); aboutDlg.showModal(); };
document.getElementById("about-close").onclick = () => aboutDlg.close();
document.getElementById("btn-test-chime").onclick = () => { if (IS_APP && blockedByAlertsOff()) return; attentionChime(); };
document.getElementById("btn-test-siren").onclick = () => { if (IS_APP && blockedByAlertsOff()) return; airRaidSiren(false, true); };
document.getElementById("btn-test-alarm").onclick = () => {
  if (IS_APP && blockedByAlertsOff()) return;
  document.getElementById("settings").close();
  const mine = myVoiv() || "lubelskie";
  showAlarm(mine, state?.fusion?.voivodeships?.[mine]
    || { score: 4.0, signals: [], level: "high" });
};
document.getElementById("btn-home").onclick = () => goHome();
document.getElementById("btn-fit").onclick = () => fitAll();
document.getElementById("panel-x").onclick = () => setPanel(false);
document.getElementById("disclaimer-x").onclick = () =>
  document.getElementById("disclaimer").classList.add("hidden");
/* Historia w poziomie (1.8.26, user 27.12.2026): plakietka poziomu i ostrzeżenie „źródło nieoficjalne”
   to ikony w lewej kolumnie mapy (style.css). Pierwsze dotknięcie rozwija treść; rozwinięta plakietka
   działa jak zawsze (karta powiatu, strzałki), dotknięcie znaku zwija ją, a po 8 s zwija się sama. */
const ikonyPoziomo = () => histMode && !!TB_POZIOMO?.matches;
/* 30.12.2026 (zgłoszenie usera): w historii w PIONIE plakietka powiatu pod paskiem miała raz 2 linie (czerwona), raz 1
   (zielona), więc cały pasek historii podnosił się i opadał pod palcem. Teraz jak w poziomie: kwadrat pod ⓘ, rozwijany
   dotknięciem (style.css, ten sam próg szerokości co tu). ⚠ w pionie zostaje paskiem nad zakładkami jak dotąd. */
const TB_PION = window.matchMedia ? window.matchMedia("(orientation: portrait) and (max-width: 600px)") : null;
const ikonyHistorii = () => ikonyPoziomo() || (histMode && !!TB_PION?.matches && document.body.classList.contains("nowa-mapa"));
let banZwinT = 0;
function banRozwin(tak) {
  document.body.classList.toggle("ban-rozwiniety", !!tak);
  clearTimeout(banZwinT);
  if (tak) banZwinT = setTimeout(() => banRozwin(false), 8000);
}
document.getElementById("my-banner")?.addEventListener("click", e => {
  if (!ikonyHistorii()) return;
  const b = e.currentTarget, rozwiniety = document.body.classList.contains("ban-rozwiniety");
  if (!rozwiniety) { e.stopImmediatePropagation(); e.preventDefault(); banRozwin(true); return; }
  // strzałki ‹ › przełączają powiat — plakietka zostaje rozwinięta
  if (e.target.closest(".ban-strz")) { banRozwin(true); return; }
  /* 28.12.2026 (user: „po rozwinięciu powinno dać się go zamknąć … jakoś trzeba go też chować do kwadratu”):
     znak „«” na prawym końcu (style.css) i znak poziomu zwijają bez otwierania karty; dotknięcie treści otwiera
     kartę powiatu jak dotąd i od razu zwija plakietkę do kwadratu. */
  const r = b.getBoundingClientRect();
  if (e.clientX >= r.right - 40 || e.target.closest(".znak")) {
    e.stopImmediatePropagation(); e.preventDefault(); banRozwin(false); return;
  }
  banRozwin(false);
}, true);
document.getElementById("disclaimer")?.addEventListener("click", e => {
  if (!ikonyPoziomo() || e.target.closest("#disclaimer-x")) return;
  e.currentTarget.classList.toggle("rozwiniete");
});
/* Dzwonek na stronie WWW: gdy push już działa, otwiera zakładkę „Alarmy" z przyciskiem
   wyłączenia — wcześniej ponowne dotknięcie tylko jeszcze raz zapisywało subskrypcję. */
document.getElementById("btn-push").onclick = async () => {
  // Audyt B9: w APK dzwonek próbował Web Push (WebView go nie obsługuje), a jego
  // „wyciszenie” nie wyłączało pushy FCM. Teraz otwiera prawdziwy stan powiadomień.
  if (IS_APP && BG()) {
    openSettings({ zMenu: true });   // przyszło się z Menu — „‹ Ustawienia” i dalej „‹ Menu”
    document.querySelector('#settings .set-tab[data-pane="alarmy"]')?.click();
    refreshBgStatus();
    return;
  }
  if (!IS_APP && !standalone) {
    let sub = null;
    try { sub = Notification.permission === "granted" ? await browserPushSubscription() : null; } catch {}
    if (sub) {
      openSettings({ zMenu: true });
      document.querySelector('#settings .set-tab[data-pane="alarmy"]')?.click();
      return;
    }
  }
  enablePush().then(() => refreshWebPushStatus()).catch(e => toast("Błąd: " + e));
};
document.getElementById("btn-web-push-off")?.addEventListener("click", () =>
  disableBrowserPush().catch(e => toast("Błąd: " + e)));
document.getElementById("btn-web-push-on")?.addEventListener("click", () => {
  localStorage.setItem(NOTIF_KEY, "1");
  enablePush().then(() => refreshWebPushStatus()).catch(e => toast("Błąd: " + e));
});
refreshBell();
function pokazStan3d() {
  // ikona w pasku bez podpisu: stan niesie podświetlenie i tytuł
  const b3 = document.getElementById("btn-3d");
  if (!b3) return;
  b3.classList.toggle("active", is3d);
  b3.setAttribute("aria-pressed", is3d ? "true" : "false");   // stan dla czytnika ekranu
  b3.title = is3d ? (UI.t("Przełącz na widok 2D", "Switch to 2D view", "Перемкнути на вигляд 2D"))
                  : (UI.t("Przełącz na widok 3D", "Switch to 3D view", "Перемкнути на вигляд 3D"));
}
document.getElementById("btn-3d").onclick = () => {
  is3d = !is3d;
  try { localStorage.setItem("straznik_widok", is3d ? "3d" : "2d"); } catch {}
  map?.easeTo({ pitch: is3d ? 45 : 0, bearing: is3d ? -8 : 0, duration: 700 });
  ustawWysokosciBryl();
  applyPodzialMapy();     // obrys moich miejsc: w 2D linia na ziemi, w 3D taśma na dachu
  pokazStan3d();
};
pokazStan3d();
/* „Klasyczny wygląd” (1.8.23): mapa, ikony i karty sprzed 1.8.22. Styl mapy i układ ekranu powstają
   przy starcie, więc zmiana przeładowuje aplikację. Alarmy i dane są w obu wyglądach te same. */
{
  const b = document.getElementById("btn-wyglad"), klasyczny = window.STRAZNIK_WYGLAD === "klasyczny";
  if (b) {
    b.classList.toggle("active", klasyczny);
    b.setAttribute("aria-pressed", String(klasyczny));
    b.title = UI.t("Mapa, ikony i karty jak przed wersją 1.8.22. Alarmy działają tak samo.",
      "Map, icons and cards as before version 1.8.22. Alerts work the same.",
      "Мапа, значки та картки як до версії 1.8.22. Тривоги працюють так само.");
    b.onclick = () => {
      try { localStorage.setItem("straznik_wyglad", klasyczny ? "nowy" : "klasyczny"); } catch {}
      const u = new URL(location.href);
      if (!u.searchParams.has("mapa")) return location.reload();
      u.searchParams.delete("mapa");       // adres z ?mapa=… ma pierwszeństwo przed zapisanym wyborem
      location.replace(u.href);
    };
  }
}

/* Dolne zakładki: „Mapa" jest stanem spoczynku — zamyka panel, historię i menu. */
function syncTabs() {
  const panelOpen = !document.getElementById("panel").classList.contains("collapsed");
  const histOn = document.body.classList.contains("history-mode");
  const mapTab = document.getElementById("tab-map");
  if (mapTab) {
    mapTab.classList.toggle("active", !panelOpen && !histOn);
    mapTab.setAttribute("aria-pressed", String(!panelOpen && !histOn));
  }
  document.getElementById("btn-panel")?.setAttribute("aria-pressed", String(panelOpen));
  document.getElementById("btn-history")?.setAttribute("aria-pressed", String(histOn));
  // widok modułu jest osobnym ekranem — zakładka, która przejmuje ekran, go zamyka
  if ((panelOpen || histOn) && window.Grota?.widoczny) ukryjGrote();
}

function setPanel(open) {
  const p = document.getElementById("panel");
  p.classList.toggle("collapsed", !open);
  document.getElementById("btn-panel").classList.toggle("active", open);
  document.body.classList.toggle("panel-open", open);
  syncTabs();
  requestAnimationFrame(fitMapActions);   // po zamknięciu panelu przyciski wracają
  // panel wysuwa się z animacją — mierzymy, gdy stanie (drugi raz na wolnym telefonie)
  setTimeout(dopasujMapeDoPanelu, 450);
  setTimeout(dopasujMapeDoPanelu, 1100);
}
document.getElementById("btn-panel").onclick = () =>
  setPanel(document.getElementById("panel").classList.contains("collapsed"));

/* Systemowy przycisk „wstecz” na Androidzie (17.09.2026). MainActivity pyta tę
   funkcję; true = coś zamknięte, false = nic do zamknięcia, aplikacja idzie w tło.
   Kolejność: od tego, co leży na wierzchu, do mapy. Czerwonego alarmu „wstecz”
   nie zamyka — do tego służą przyciski alarmu, przypadkowe dotknięcie nie może go uciszyć. */
window.straznikBack = function () {
  if (!document.getElementById("alarm-overlay")?.classList.contains("hidden")) return true;
  const open = [...document.querySelectorAll("dialog[open]")];
  if (open.length) {
    const d = open[open.length - 1];          // okno otwarte z innego leży później w DOM
    if (d.dispatchEvent(new Event("cancel", { cancelable: true }))) d.close();
    return true;
  }
  // telefon poziomo w historii: menu ☰ i panel pełnego wykresu leżą najwyżej — wstecz zamyka najpierw je
  if (tbMenuOtwarte()) { tbMenuZamknij(false); return true; }
  if (document.body.classList.contains("tb-wykres")) { tbWykres(false); return true; }
  // Grota leży nad mapą na cały ekran: najpierw cofa własne kroki (karta, zakładka),
  // a gdy nie ma już czego — wracamy do Strażnika. Bez wstecz() (starszy moduł) po prostu zamyka.
  if (window.Grota?.widoczny) {
    if (!window.Grota.wstecz?.()) ukryjGrote();
    return true;
  }
  const card = document.getElementById("ac-card");
  if (card && !card.classList.contains("hidden")) { hideCard(); return true; }
  const brand = document.querySelector(".brand-open");
  if (brand) { brand.classList.remove("brand-open"); return true; }
  if (!document.getElementById("legend")?.classList.contains("hidden")) {
    if (window.NowaLegenda?.wstecz()) return true;      // najpierw powiększenie, karta i szukanie
    document.getElementById("btn-legend").click(); return true;
  }
  if (histMode) { exitHistory(); return true; }
  if (!document.getElementById("panel").classList.contains("collapsed")) { setPanel(false); return true; }
  return false;
};
/* Esc robi na stronie to, co systemowe „wstecz” w aplikacji: zamyka kartę obiektu,
   legendę, historię i panel (przegląd UI 14.10.2026 — na stronie Esc nie działało).
   Otwarte okna obsługują Esc same (zdarzenie cancel), więc wtedy nie wchodzimy. */
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("dialog[open]")) return;
  if (window.straznikBack?.()) e.preventDefault();
});
/* Ten sam skutek co ponowne dotknięcie ikony na pasku — tylko widoczny. */
document.getElementById("legend-x")?.addEventListener("click", () =>
  document.getElementById("btn-legend").click());
document.getElementById("btn-legend").onclick = () => {
  const lg = document.getElementById("legend");
  // z Menu (arkusz jeszcze otwarty w chwili dotknięcia) — z „‹ Menu” na górze legendy
  if (lg.classList.contains("hidden")) oznaczZMenu(lg, !!document.getElementById("more-sheet")?.open);
  lg.classList.toggle("hidden");
  document.getElementById("btn-legend").classList.toggle("active");
};

/* Panel i przyciski mapy muszą wiedzieć, ile miejsca zajmuje dolny stos —
   inaczej pasek zastrzeżenia zasłaniał nagłówek listy sygnałów. */
/* Przyciski mapy: pełne kafelki, jeśli się mieszczą; inaczej same ikony; bez miejsca
   nawet na ikonę — ukryte (Android 12, 360×640, czcionka 130%, tryb historii). */
function fitMapActions() {
  const box = document.getElementById("map-actions");
  if (!box) return;
  box.classList.remove("compact", "no-room");
  const room = box.clientHeight;
  if (getComputedStyle(box).display === "none") return;   // ukryty (panel otwarty)
  // Zero wysokości przy WIDOCZNYM pudełku to brak miejsca, a nie ukrycie: w historii
  // przy czcionce 200 % każdy przycisk lądował w osobnej kolumnie, coraz dalej w lewo,
  // aż „cała PL” wyszło za lewą krawędź (analiza responsywności 18.10.2026).
  if (getComputedStyle(box).flexDirection.startsWith("row")) {   // nowy wygląd na telefonie: jeden rząd nad paskiem
    if (box.scrollWidth > box.clientWidth + 1) box.classList.add("compact");
    const pasek = document.getElementById("topbar");
    /* Historia w poziomie: od 1.8.28 rząd stoi tuż nad paskiem historii w prawym dolnym rogu (style.css,
       bottom z --stack-h) — wybór usera 29.12.2026; w 1.8.26–1.8.27 stał pod licznikiem u góry. Gdy przy
       bardzo niskim ekranie albo dużym tekście nie mieści się pod licznikiem, chowamy go jak dotąd. */
    box.style.top = "";
    if (pasek && box.getBoundingClientRect().top < pasek.getBoundingClientRect().bottom) box.classList.add("no-room");
    return;
  }
  if (room <= 0) { box.classList.add("compact", "no-room"); return; }
  const need = el => [...el.children].reduce((h, c) => h + c.offsetHeight + 8, -8);
  if (need(box) <= room) return;
  box.classList.add("compact");
  const one = box.firstElementChild?.offsetHeight || 0;
  if (one > room) box.classList.add("no-room");
  // Ikony przechodzą do kolejnych kolumn w lewo; przy czcionce 200 % w historii
  // trzecia kolumna lądowała za lewą krawędzią ekranu (analiza 18.10.2026).
  else if ([...box.children].some(c => c.offsetWidth && c.getBoundingClientRect().left < 4))
    box.classList.add("no-room");
}
addEventListener("resize", () => requestAnimationFrame(fitMapActions));

/* Nagłówek historii na wąskim ekranie albo przy dużej czcionce: gdy nazwa trybu,
   „NA ŻYWO”, „×1” i godzina się nie mieszczą, zostaje sama ikona ⏱ zamiast napisu
   „PODGLĄD HISTORII”. Przy czcionce 200 % „×1” wychodziło za prawą krawędź, a na
   320 dp godzina wystawała z ramki (analiza responsywności 18.10.2026). Mierzone
   przy każdej zmianie godziny, przed odmalowaniem — bez mrugania. */
function dopasujNaglowekHistorii() {
  const head = document.querySelector("#timebar .tb-head");
  dopasujPodpisyHistorii();
  if (!head || !head.offsetWidth) return;
  head.classList.remove("ciasno", "b-ciasno");
  const prawa = head.getBoundingClientRect().right + 1;
  const label = document.getElementById("tb-label");
  const za = head.scrollWidth > head.clientWidth + 1
    || [...head.children].some(c => c.offsetWidth && c.getBoundingClientRect().right > prawa)
    || (label && label.scrollWidth > label.clientWidth + 1);
  if (!za) return;
  head.classList.add("ciasno");
  // przy czcionce 200 % nawet bez napisu trybu godzina wystawała o kilka px
  if (label && label.scrollWidth > label.clientWidth + 1) head.classList.add("b-ciasno");
}
addEventListener("resize", () => requestAnimationFrame(dopasujNaglowekHistorii));

/* Chowane kafelki mapy (21.09.2026, próba): strzałka chowa je za prawą krawędź,
   dotknięcie paska albo strzałki wysuwa. Wybór zostaje na tym urządzeniu. */
(function kafelkiChowane() {
  const box = document.getElementById("map-actions");
  const btn = document.getElementById("btn-tiles");
  if (!box || !btn) return;
  const ustaw = (schowane, zapisz = true) => {
    box.classList.toggle("schowane", schowane);
    btn.setAttribute("aria-expanded", String(!schowane));
    btn.title = schowane ? (UI.t("Pokaż przyciski mapy", "Show map buttons", "Показати кнопки мапи"))
                         : (UI.t("Schowaj przyciski mapy", "Hide map buttons", "Сховати кнопки мапи"));
    if (zapisz) try { localStorage.setItem(KLUCZ, schowane ? "1" : "0"); } catch {}
  };
  // nowy wygląd: na telefonie przyciski startują schowane pod jednym (osobny zapis wyboru)
  const nowy = !!window.NowaMapa?.wlaczona;
  const KLUCZ = nowy ? "straznik_narzedzia_nm" : "straznik_kafelki_schowane";
  let start = nowy && innerWidth < 760;
  try { const z = localStorage.getItem(KLUCZ); if (z !== null) start = z === "1"; } catch {}
  ustaw(start, !nowy);      // nowy wygląd: domyślny stan zależy od ekranu, zapisujemy dopiero wybór
  btn.addEventListener("click", () => ustaw(!box.classList.contains("schowane")));
  // Schowany kafelek najpierw się wysuwa — dotknięcie paska nie może od razu przesunąć mapy.
  box.addEventListener("click", (e) => {
    if (!box.classList.contains("schowane") || e.target.closest("#btn-tiles")) return;
    if (e.target.closest(".map-btn")) { e.stopPropagation(); e.preventDefault(); ustaw(false); }
  }, true);
})();
/* Okno aktualizacji ma kończyć się POD górnym paskiem, a nie na nim.
   CSS liczył jego wysokość ze zmiennej --topbar-h, której nikt nie ustawia, więc
   zawsze zakładał pasek 52 px. Na wąskim telefonie pasek ma dwa rzędy przycisków
   i okno z dłuższą listą zmian wchodziło pod niego: tytuł znikał za ikonami,
   a przewinąć dało się tylko to, co wystawało z samego okna (zgłoszenie usera
   26.09.2026). Stos na dole jest przyklejony do dołu ekranu, a pod oknem są tylko
   atrybucja i zastrzeżenie — dolna krawędź okna nie zależy więc od jego wysokości
   i wystarczy odjąć od niej dół górnego paska. Resztę robi CSS: tekst przewija się
   w swoim wierszu, przyciski zostają widoczne.
   Pasek szukany po id, nie przez `topbarEl`: ta funkcja rusza już z obserwatora
   stosu, zanim niżej powstanie stała topbarEl. */
function dopasujOknoAktualizacji() {
  const el = document.getElementById("update-banner");
  const pasek = document.getElementById("topbar");
  if (!el || !pasek || el.classList.contains("hidden")) return;
  const r = el.getBoundingClientRect();
  if (!r.height) return;                 // schowane (np. otwarty panel) — policzymy, gdy wróci
  const gora = pasek.getBoundingClientRect().bottom + 10;
  // 170 px to tytuł, jedna linijka zmian i przyciski — mniej już się nie da czytać
  el.style.maxHeight = Math.max(170, Math.floor(r.bottom - gora)) + "px";
}

/* Mapa nad dolnym panelem (sugestia czytelnika 18.10.2026): po otwarciu historii czy
   panelu z dołu mapa się nie zmieniała i część obiektów chowała się pod panelem.
   Środek mapy przesuwamy do WIDOCZNEJ części ekranu (padding MapLibre) i lekko
   oddalamy tak, by widać było ten sam obszar co przed otwarciem; po zamknięciu
   wraca. Drobne zmiany (< 40 px: baner, godzina) nie ruszają mapy. */
function zaslonietyDol() {
  const m = map.getContainer().getBoundingClientRect();
  /* Historia w poziomie (1.8.26, zgłoszenie usera 27.12.2026 — mapa uciekała na Turcję, Polska pod
     górną krawędzią): ukryty pasek kart ma prostokąt z top = 0, a plakietka poziomu stoi wtedy
     w LEWYM GÓRNYM rogu (position: fixed), choć należy do dolnego stosu. Oba dawały „zasłonięty
     cały ekran” i środek mapy szedł pod górną krawędź. Liczymy tylko to, co naprawdę stoi na dole. */
  const tab = document.getElementById("tabbar");
  let gora = tab?.offsetHeight ? tab.getBoundingClientRect().top : m.bottom;
  for (const c of document.getElementById("bottom-stack")?.children || [])
    if (c.offsetHeight && !c.classList.contains("hidden") && getComputedStyle(c).position !== "fixed")
      gora = Math.min(gora, c.getBoundingClientRect().top);
  // panel Sygnały na telefonie wysuwa się z dołu nad mapę (na komputerze stoi z boku)
  const panel = document.getElementById("panel");
  if (document.body.classList.contains("panel-open") && panel) {
    // w trakcie wysuwania pomiar byłby przypadkowy — wtedy „jeszcze nie wiadomo”
    if (panel.getAnimations?.().some(a => a.playState === "running")) return null;
    const r = panel.getBoundingClientRect();
    /* „Panel z dołu” = sięga do paska zakładek albo dolnego stosu, a nie do dołu mapy:
       z widocznym paskiem „NIEOFICJALNE źródło” panel kończy się ~150 px nad dołem
       mapy i mapa nie przesuwała się wcale (zrzuty 1.7.97, 18.10.2026). */
    if (r.width > m.width * 0.8 && r.bottom >= gora - 60) gora = Math.min(gora, r.top);
  }
  return Math.max(0, Math.round(m.bottom - gora));
}
/* Oddalenie liczymy względem stanu WYJŚCIOWEGO (pierwszy pomiar), a nie przyrostami:
   po zamknięciu panelu mapa wraca dokładnie do poprzedniego przybliżenia, nawet gdy
   po drodze był pomiar w trakcie animacji albo ograniczenie do ±0,75 poziomu. */
let _mapaBaza = null, _mapaDol = null, _mapaDz = 0, _mapaDolT = 0;
function dopasujMapeDoPanelu() {
  if (typeof map === "undefined" || !mapReady) return;
  clearTimeout(_mapaDolT);
  _mapaDolT = setTimeout(() => {
    const nowy = zaslonietyDol(), H = map.getContainer().clientHeight;
    if (nowy === null) { _mapaDolT = setTimeout(dopasujMapeDoPanelu, 250); return; }
    if (_mapaBaza === null) { _mapaBaza = _mapaDol = nowy; map.setPadding({ ...map.getPadding(), bottom: nowy }); return; }
    if (Math.abs(nowy - _mapaDol) < 40) return;
    _mapaDol = nowy;
    // ten sam pionowy wycinek mapy co w stanie wyjściowym — ale „lekko”: na 360 dp
    // historia zasłania ~80 % ekranu i pełne wyrównanie oddalało mapę o 2 poziomy
    const cel = Math.max(-0.75, Math.min(0.75,
      Math.log2(Math.max(120, H - _mapaBaza) / Math.max(120, H - nowy))));
    const dz = cel - _mapaDz;
    _mapaDz = cel;
    map.easeTo({ padding: { ...map.getPadding(), bottom: nowy }, zoom: map.getZoom() - dz, duration: 350 });
  }, 150);
}
const stackEl = document.getElementById("bottom-stack");
if (stackEl && window.ResizeObserver) {
  const setStackH = () => { document.documentElement.style
    .setProperty("--stack-h", stackEl.offsetHeight + "px"); requestAnimationFrame(fitMapActions);
    dopasujOknoAktualizacji(); dopasujMapeDoPanelu(); };
  new ResizeObserver(setStackH).observe(stackEl);
  setStackH();
}
/* Dół górnego paska: kolumna przycisków mapy nie może na niego wejść (duża czcionka
   systemowa + komunikat MiG-31K wypychały „mój region” na przyciski paska). */
const topbarEl = document.getElementById("topbar");
if (topbarEl && window.ResizeObserver) {
  const setTopbarB = () => { document.documentElement.style
    .setProperty("--topbar-bottom", Math.round(topbarEl.getBoundingClientRect().bottom) + "px");
    requestAnimationFrame(fitMapActions); dopasujOknoAktualizacji(); };
  new ResizeObserver(setTopbarB).observe(topbarEl);
  addEventListener("resize", setTopbarB);
  setTopbarB();
}

/* Atrybucja: (i) i okienko obok niego (przegląd UI 14.10.2026). Okienko jest
   otwarte przy starcie i znika po pięciu sekundach, przy pierwszym dotknięciu
   albo przewinięciu mapy, po „Zamknij” albo klawiszem Esc. (i) przełącza TYLKO
   okienko — pełna lista źródeł jest pod diodami. Zgodne z wytyczną OSMF
   („Interactive maps”), patrz komentarz w index.html. */
const attrEl = document.getElementById("attribution");
if (attrEl) {
  const przycisk = document.getElementById("attr-i");
  let odliczanie = null;
  const ustaw = (otwarta) => {
    attrEl.classList.toggle("otwarta", otwarta);
    przycisk?.setAttribute("aria-expanded", otwarta ? "true" : "false");
    if (!otwarta) { attrEl.classList.remove("odliczanie"); clearTimeout(odliczanie); odliczanie = null; }
  };
  const zamknij = () => ustaw(false);
  attrEl.classList.add("odliczanie");
  odliczanie = setTimeout(zamknij, 5000);
  przycisk?.addEventListener("click", () => {
    const otworz = !attrEl.classList.contains("otwarta");
    ustaw(otworz);                       // ponowne otwarcie zostaje, aż ktoś je zamknie
  });
  document.getElementById("attr-x")?.addEventListener("click", () => { zamknij(); przycisk?.focus(); });
  attrEl.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && attrEl.classList.contains("otwarta")) { zamknij(); przycisk?.focus(); }
  });
  /* Dotknięcie albo przewinięcie mapy zwija okienko (tak, jak pozwala OSMF) —
     także otwarte ręcznie: na mapie nic nie ma zostawać na stałe. */
  const mapaEl = document.getElementById("map");
  const ruchMapy = () => { if (attrEl.classList.contains("otwarta")) zamknij(); };
  mapaEl?.addEventListener("pointerdown", ruchMapy, { passive: true });
  mapaEl?.addEventListener("wheel", ruchMapy, { passive: true });
}

/* ── moduł schronienia (GROTA) ───────────────────────────────────────────────
   Strażnik mówi, że jest zagrożenie; GROTA pokazuje, dokąd iść.

   Interfejs uzgodniony z sesją Groty 21.09.2026: globalny `window.Grota` z
   `otworz()`, `ukryj()` i getterem `widoczny` — zwykłe skrypty, bez modułów ES.
   `grota/widok.js` jest jedynym punktem wejścia i sam dociąga resztę swoich plików.

   Wczytujemy go dopiero przy pierwszym wejściu: to kilkaset KB kodu i 11 MB punktów,
   a aplikacja alarmowa ma startować natychmiast. Pliki są tylko w aplikacji —
   strona ich nie ma, więc tam przycisku nie widać (app-only), a gdyby ktoś jednak
   wywołał otwarcie, dostanie komunikat zamiast pustego ekranu. */
let grotaLadowanie = null;
function wczytajGrote() {
  if (window.Grota) return Promise.resolve(window.Grota);
  if (!grotaLadowanie) {
    grotaLadowanie = new Promise((ok, zle) => {
      const s = document.createElement("script");
      s.src = "grota/widok.js";
      s.onload = () => (window.Grota ? ok(window.Grota)
                                     : zle(new Error("grota/widok.js nie wystawił window.Grota")));
      s.onerror = () => zle(new Error("nie udało się wczytać grota/widok.js"));
      document.head.appendChild(s);
    }).catch(e => { grotaLadowanie = null; throw e; });   // pozwól spróbować ponownie
  }
  return grotaLadowanie;
}
async function otworzGrote(opcje) {
  if (grotaWylaczona()) return;
  granicePowiatowDlaGroty();
  setPanel(false);
  if (moreSheet?.open) moreSheet.close();
  if (document.body.classList.contains("history-mode")) toggleHistory();
  try {
    (await wczytajGrote()).otworz(opcje);
  } catch (e) {
    console.warn("GROTA:", e);
    toast(UI.t("Wyszukiwanie schronień nie jest dostępne w tej wersji.", "Shelter finder is not available in this version.", "Пошук укриттів недоступний у цій версії."));
  }
}
/* Przy alarmie wczytujemy moduł i punkty w tle, zanim człowiek potwierdzi alarm:
   pierwsze otwarcie na telefonie 2 GB trwało 14 s, po przygotowaniu ~0,1 s.
   Tylko w aplikacji (strona nie ma plików Groty) i bez błędów na zewnątrz. */
/* Granice powiatów są potrzebne GROCIE do alarmu dla jej pozycji (straznikAlarmDla, 12.12.2026).
   Gdyby doszły po otwarciu GROTY, zostałaby przy kontrakcie województwa — po wczytaniu
   wysyłamy zdarzenie, na które GROTA przelicza alarm dla swojej pozycji. */
function granicePowiatowDlaGroty() {
  if (granicePowiatow) return;
  wczytajGranicePowiatow().then(d => d && window.dispatchEvent(
    new CustomEvent("straznik:alert", { detail: window.straznikAlert }))).catch(() => {});
}
function przygotujGrote() {
  if (!document.documentElement.classList.contains("native-app") || grotaWylaczona()) return;
  granicePowiatowDlaGroty();
  wczytajGrote().then(g => g.przygotuj?.()).catch(e => console.warn("GROTA przygotuj:", e));
}
/* Każde przejście gdzie indziej zatrzymuje mapę modułu — bez tego jej renderowanie
   zjadałoby procesor w tle, obok mapy Strażnika. */
function ukryjGrote() { window.Grota?.ukryj(); }

/* Dostępność przy otwartej GROCIE (przegląd UI 14.10.2026): moduł zakrywa cały
   ekran (z-index 60), ale czytnik widział pod nim cały Strażnik, a fokus zostawał
   na zakładce pod spodem. Gdy moduł jest widoczny, reszta strony dostaje inert
   (Chrome 102+) i aria-hidden (starsze WebView — czytnik i tak ją pomija). Poza
   tym zostają: alarm (leży NAD Grotą i musi działać), okna, komunikaty i pola
   aria-live. Fokus idzie na nagłówek zakładki modułu (#g-tytul, zaczep z eksportu
   a149d8b983), a po zamknięciu wraca na przycisk GROTA — chyba że człowiek
   przeszedł już gdzie indziej (np. dotknął innej zakładki). */
const GROTA_TLO_ZOSTAJE = new Set(["grota-widok", "alarm-overlay", "toast", "a11y-alert", "a11y-info"]);
function grotaTlo(wylacz) {
  for (const el of document.body.children) {
    if (GROTA_TLO_ZOSTAJE.has(el.id) || el.tagName === "DIALOG" || el.tagName === "SCRIPT"
        || el.tagName === "STYLE" || el.getAttribute("aria-live")) continue;
    if (wylacz) {
      if (el.hasAttribute("aria-hidden") && !el.dataset.grotaTlo) continue;   // już ukryty z innego powodu
      el.dataset.grotaTlo = "1";
      el.setAttribute("aria-hidden", "true");
      el.inert = true;
    } else if (el.dataset.grotaTlo) {
      delete el.dataset.grotaTlo;
      el.removeAttribute("aria-hidden");
      el.inert = false;
    }
  }
}
const grotaWidokEl = document.getElementById("grota-widok");
if (grotaWidokEl && window.MutationObserver) {
  let grotaBylaWidoczna = false;
  new MutationObserver(() => {
    const widoczna = !grotaWidokEl.hidden;
    if (widoczna === grotaBylaWidoczna) return;
    grotaBylaWidoczna = widoczna;
    grotaTlo(widoczna);
    if (widoczna) {
      /* Nagłówek powstaje w render() modułu: przy pierwszym otwarciu dopiero po
         wczytaniu modułu i punktów (na emulatorze ~6,5 s), a potem moduł przerysowuje
         panel jeszcze raz. Stałe opóźnienia trafiały na styk, więc patrzymy na samą
         treść modułu: przez 10 s od otwarcia każde przerysowanie, po którym fokus
         nie jest w module, oddaje go nagłówkowi. Dalej nie wchodzimy w drogę. */
      const naglowek = () => {
        if (grotaWidokEl.hidden || grotaWidokEl.contains(document.activeElement)) return;
        document.getElementById("g-tytul")?.focus({ preventScroll: true });
      };
      const obs = new MutationObserver(naglowek);
      obs.observe(grotaWidokEl, { childList: true, subtree: true });
      setTimeout(() => obs.disconnect(), 10000);
      naglowek();
    } else {
      const a = document.activeElement;
      if (!a || a === document.body || grotaWidokEl.contains(a))
        document.getElementById("btn-grota")?.focus({ preventScroll: true });
    }
  }).observe(grotaWidokEl, { attributes: true, attributeFilter: ["hidden"] });
}

/* ── dolne zakładki i menu „Więcej” ── */
const moreSheet = document.getElementById("more-sheet");
document.getElementById("btn-grota")?.addEventListener("click", () => otworzGrote());
document.documentElement.classList.toggle("grota-off", grotaWylaczona());   // ostatnia znana wartość, zanim przyjdzie stan
document.getElementById("tab-more")?.addEventListener("click", () => {
  if (moreSheet?.open) moreSheet.close(); else moreSheet?.showModal();
});
document.getElementById("tab-map")?.addEventListener("click", () => {
  ukryjGrote();
  setPanel(false);
  if (moreSheet?.open) moreSheet.close();
  if (document.body.classList.contains("history-mode")) toggleHistory();
  document.getElementById("legend")?.classList.add("hidden");
  document.getElementById("btn-legend")?.classList.remove("active");
  syncTabs();
});
// Wybór z menu wykonuje akcję i zamyka arkusz — inaczej zasłaniałby to,
// co użytkownik przed chwilą włączył (legendę, widok 3D, listę maszyn).
moreSheet?.querySelectorAll(".sheet-row").forEach(row =>
  row.addEventListener("click", () => setTimeout(() => moreSheet.close(), 60)));

/* Jedno zachowanie dla myszy i dotyku: panel, legenda i karta obiektu zamykają
   się po wskazaniu dowolnego miejsca poza nimi. pointerdown działa przed
   mapowym clickiem, więc kliknięcie nowego obiektu może od razu otworzyć jego
   kartę zamiast zamknąć ją w tej samej akcji. */
document.addEventListener("pointerdown", (e) => {
  const path = e.composedPath();
  const panel = document.getElementById("panel");
  const panelBtn = document.getElementById("btn-panel");
  const karta = document.getElementById("ac-card");
  /* Karta obiektu i strefy NIE jest „poza panelem": otwiera się z listy sygnałów
     (plakietki stref w karcie województwa), a leży poza elementem #panel. Bez tego
     wyjątku dotknięcie ✕ na karcie zamykało listę sygnałów — i to zanim doszedł
     właściwy klik, bo zwinięcie panelu przesuwało kartę spod palca, więc samo okno
     zostawało otwarte (zgłoszone 12.09.2026). */
  const wKarcie = karta && !karta.classList.contains("hidden") && path.includes(karta);
  if (!panel.classList.contains("collapsed") && !wKarcie
      && !path.includes(panel) && !path.includes(panelBtn)) setPanel(false);

  const legend = document.getElementById("legend");
  const legendBtn = document.getElementById("btn-legend");
  if (!legend.classList.contains("hidden") && !wKarcie
      && !path.includes(legend) && !path.includes(legendBtn)) {
    legend.classList.add("hidden");
    legendBtn.classList.remove("active");
  }

  if (karta && !karta.classList.contains("hidden") && !path.includes(karta)) hideCard();
  // komunikat o starcie MiG-31K chowa się dotknięciem mapy obok (30.12.2026); otwarte okno z pełnym opisem go nie chowa
  const nat = document.getElementById("national-banner");
  const mapaEl = document.getElementById("map");
  if (nat && !nat.classList.contains("hidden") && !path.includes(nat) && mapaEl && path.includes(mapaEl)) schowajNarodowy();

  // Dla modalnych okien kliknięcie w przyciemnione tło ma ten sam sens.
  const dialog = e.target instanceof HTMLDialogElement ? e.target : null;
  if (dialog?.open) { dialog.close(); tloZamknieteAt = e.timeStamp; }
}, { passive: true });
/* 29.12.2026 (zgłoszenie usera: w pionie drugie dotknięcie „Menu” nie zamykało menu, tylko „otwierało je
   ponownie”; znikało dopiero po przytrzymaniu ok. sekundy). Okno zamyka się wyżej już przy PRZYŁOŻENIU palca
   do tła, a klik z tego samego dotknięcia przychodzi po podniesieniu — wtedy pod palcem nie ma już tła, tylko
   to, co leżało pod oknem (karta „Menu” na pasku), więc otwierało je od nowa. Przytrzymanie nie daje kliku,
   stąd „działało”. Klik zaraz po zamknięciu okna dotknięciem tła należy do tego samego dotknięcia — połykamy go. */
let tloZamknieteAt = -1e9;
const TLO_KLIK_MS = 700;
document.addEventListener("click", (e) => {
  if (e.timeStamp - tloZamknieteAt < TLO_KLIK_MS && !e.target?.closest?.("dialog[open]")) {
    e.stopPropagation(); e.preventDefault();
  }
  tloZamknieteAt = -1e9;
}, true);

/* W trybie backendu (apka na serwerze) alarmy przy zamkniętej aplikacji dostarcza
   FCM, a powiadomienie systemowe wymaga zgody POST_NOTIFICATIONS. Wbudowany silnik
   prosił o nią sam, ale w trybie backendu nie startuje — więc prosimy tutaj.
   Subskrypcję tematu FCM (per województwo) odświeża natywnie MainActivity. */
async function ensureAppNotifications() {
  if (!IS_APP) return;
  try {
    const LN = window.Capacitor?.Plugins?.LocalNotifications;
    if (LN) await LN.requestPermissions();
  } catch (e) { console.warn("prośba o zgodę na powiadomienia:", e); }
}

/* ── start ───────────────────────────────────────────────────────────────── */
initMap();
connect();
ensureAppNotifications();
// pierwsze uruchomienie: o aplikacji → region → nasłuch w tle
if (!localStorage.getItem("straznik_onboarded")) {
  localStorage.setItem("straznik_onboarded", "1");
  setTimeout(() => runOnboarding(), 700);
} else if (!myVoiv() && !localStorage.getItem("straznik_voiv_asked")) {
  localStorage.setItem("straznik_voiv_asked", "1");
  setTimeout(() => openSettings(), 1200);
} else {
  // istniejąca instalacja bez włączonego nasłuchu — zaproponuj raz
  setTimeout(maybeOfferBackground, 2500);
}
setInterval(() => { if (state) renderPanel(); }, 30000);  // odświeżaj "x min temu"
setInterval(() => refreshZones(), 60000);   // strefy: własny TTL 4 min w środku
setInterval(pollState, 60000);   // siatka bezpieczeństwa, gdyby zegar odpytywania padł
setTimeout(checkForUpdate, 6000);   // po starcie, gdy mapa i dane są już w drodze
// Powrót aplikacji na wierzch traktujemy jak kolejne otwarcie — z odstępem,
// żeby krótkie przełączenie na inną aplikację nie odpytywało GitHuba za każdym razem.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  checkForUpdate(false, true);
  // Audyt C11: po dotknięciu powiadomienia aplikacja pokazywała do minuty stary
  // stan. Pobieramy go od razu i wznawiamy zerwane połączenie.
  pollOnce();          // świeży stan od razu, bez czekania na kolejny obieg
  if (IS_APP) refreshNativeSound();
  // W historii dziurę widać od razu na suwaku, więc uzupełniamy ją bez czekania
  // na kolejne wejście w tryb historii.
  if (histMode && !standalone && needSeed()) seedBundle().then(() => {
    const h = fetchHistory();
    histTimes = h?.times || [];
    paintTimeline(fetchTimeline());
    syncTbControls(histIdx());
  });
});
setTimeout(refreshBgWarning, 3500);
setInterval(refreshBgWarning, 60000);
setTimeout(maybeCheckFullScreenAfterUpdate, 5000);
setInterval(maybeCheckFullScreenAfterUpdate, 60000);

/* Region trzeba podać warstwie natywnej przy KAŻDYM starcie, nie tylko przy
   zapisie ustawień — od niego zależy subskrypcja tematu FCM. Kto wybrał
   województwo we wcześniejszej wersji i po aktualizacji nie zajrzał do ustawień,
   miał pusty region — a wtedy telefon subskrybował tylko cztery tematy
   przygraniczne i nie dostawał pusha o własnym województwie. */
/* Stan „Alarmy na tym telefonie” najpierw z pamięci natywnej: localStorage WebView
   zapisuje się z opóźnieniem i przy zamknięciu aplikacji wyłączenie ginęło, a start
   zapisywał telefon z powrotem do województwa (zgłoszenie 15.09.2026). Wersje do
   1.7.49 nie miały flagi natywnej — wtedy przenosimy do niej stan z localStorage. */
async function restoreAlertsOff() {
  const plugin = IS_APP ? BG() : null;
  if (!plugin?.status) return;
  try {
    const s = await plugin.status();
    if (s.alertsOffSet) {
      if (s.alertsOff) localStorage.setItem(ALERTS_OFF_KEY, "1");
      else localStorage.removeItem(ALERTS_OFF_KEY);
    }
  } catch {}
  const box = document.getElementById("set-alerts-on");
  if (box) box.checked = !alertsOff();
}
/* Granice powiatów telefonu od razu przy starcie (wcześniej po 2,5 s): od nich zależą wiersz
   „mój region” i obrys moich powiatów — bez nich pierwsze rysowanie pokazywało województwo.
   Po wczytaniu przerysowujemy wiersz i obrys. Synchronizacja tematów zostaje po 2,5 s. */
wczytajGranicePowiatow().then(() => {
  try { if (state && !histMode) renderPanel(); } catch (e) { console.warn("wiersz powiatów", e); }
  applyPodzialMapy();
}).catch(() => {});
setTimeout(async () => { await restoreAlertsOff(); await wczytajGranicePowiatow(); syncObservedRegions(); }, 2500);
if ("serviceWorker" in navigator && !IS_APP)
  navigator.serviceWorker.register("sw.js").catch(() => {});
