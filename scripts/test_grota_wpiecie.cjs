// Wpięcie GROTY w Strażnika — czy trzyma się decyzji usera (21.09.2026).
//
// Pilnujemy rzeczy, które łatwo „poprawić" przy okazji i które user rozstrzygnął wprost:
//   1. alarm NIGDY sam nie otwiera Groty — po potwierdzeniu człowiek wybiera,
//   2. przycisk Groty ma tę samą tarczę (shield-alert) co zakładka TERAZ w Grocie,
//   3. Groty nie ma na stronie WWW — ani przycisku, ani plików w frontend/,
//   4. moduł wczytuje się dopiero przy pierwszym wejściu, przez uzgodniony `window.Grota`.
//
// Uruchomienie: node scripts/test_grota_wpiecie.cjs
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
// Od 1.8.04 (CSP) skrypty z <head> są osobnymi plikami. Wstawiamy ich treść w miejsce
// <script src>, tak jak wykonuje je przeglądarka — kolejność i „przed pierwszym renderem”
// sprawdzamy dalej na całości.
const html = fs.readFileSync(path.join(root, "frontend/index.html"), "utf8")
  .replace(/<script src="([\w.-]+\.js)(?:\?[^"]*)?"><\/script>/g, (m, f) => {
    const p = path.join(root, "frontend", f);
    return fs.existsSync(p) ? `<script>\n${fs.readFileSync(p, "utf8")}</script>` : m;
  });
const js = fs.readFileSync(path.join(root, "frontend/app.js"), "utf8");
const css = fs.readFileSync(path.join(root, "frontend/style.css"), "utf8");

let bledy = 0;
function sprawdz(warunek, opis) {
  console.log((warunek ? "  OK   " : "  BŁĄD ") + opis);
  if (!warunek) bledy++;
}
const element = (id) => (html.match(new RegExp(`<[^>]+id="${id}"[^>]*>`)) || [""])[0];
const TARCZA = "M20 13c0 5-3.5 7.5-7.66 8.95";   // ścieżka shield-alert z ikony Groty

console.log("1. Alarm nie przejmuje ekranu");
const pokazAlarm = js.slice(js.indexOf("airRaidSiren(true);") - 400, js.indexOf("airRaidSiren(true);") + 60);
sprawdz(!/otworzGrote\(/.test(pokazAlarm), "pokazanie alarmu nie otwiera Groty");
const wywolania = [...js.matchAll(/(?<!function )otworzGrote\(/g)].length;   // bez samej definicji
/* Każde wywołanie musi leżeć w obsłudze kliknięcia. Od 12.12.2026 w alarmie są dwa przyciski
   („Jestem tu (…)” i „Jestem gdzie indziej”), a otwarcie dostaje pozycję albo bezGps — dlatego
   liczymy wywołania WEWNĄTRZ bloków addEventListener("click", …), a nie dosłowny tekst wywołania. */
const bloki = [...js.matchAll(/addEventListener\("click",\s*\(\) => otworzGrote\(\)\)|addEventListener\("click",\s*\(\) => \{((?:(?!addEventListener)[\s\S])*?)\r?\n\}\);/g)];
const wKliknieciach = bloki.reduce((n, m) => n + (m[1] === undefined ? 1 : (m[1].match(/otworzGrote\(/g) || []).length), 0);
const alarmowe = bloki.filter(m => m[1] && /zamknijAlarm\(\);/.test(m[1]) && /otworzGrote\(/.test(m[1]));
/* Czwarta droga (1.8.23): „Gdzie się schronić” na natywnym ekranie alarmu Androida. Kliknięcie jest
   w Javie, więc pilnujemy całego łańcucha: cel „grota” ustawia wyłącznie obsługa tego przycisku,
   a aplikacja otwiera Grotę tylko z niego — nie z alarmu, stanu ani pusha. */
const java = fs.readFileSync(path.join(__dirname, "..", "android-app/android/app/src/main/java/pl/straznik/app/AlarmActivity.java"), "utf8").replace(/\r\n/g, "\n");
const jsN = js.replace(/\r\n/g, "\n");
const natywne = jsN.slice(jsN.indexOf("async function przejdzPoAlarmie("), jsN.indexOf("\n}\n", jsN.indexOf("async function przejdzPoAlarmie(")));
sprawdz((java.match(/PoAlarmie\.GROTA/g) || []).length === 1
    && /schron\.setOnClickListener\(v -> otworzPoOdblokowaniu\(PoAlarmie\.GROTA\)\);/.test(java)
    && /if \(d\.cel !== "grota"\) \{[^}]*return; \}/.test(natywne) && (natywne.match(/otworzGrote\(/g) || []).length === 1
    && [...jsN.matchAll(/(?<!function )przejdzPoAlarmie\(/g)].length === 1 && /if \(!d\?\.cel\) return;/.test(jsN),
  "z ekranu natywnego Grota tylko po dotknięciu „Gdzie się schronić”");
sprawdz(wywolania === 4 && wKliknieciach === 3 && alarmowe.length === 2,
  "Grota otwiera się tylko z kliknięcia człowieka (dwa przyciski w alarmie lub „Więcej”)");
sprawdz(alarmowe.every(m => /zakladka: "teraz"/.test(m[1])),
  "z alarmu zawsze od razu ekran TERAZ");
sprawdz(/bezGps: true/.test(alarmowe.map(m => m[1]).join("")) && !/navigator\.geolocation/.test(alarmowe.map(m => m[1]).join("")),
  "z alarmu bez automatycznego GPS (12.12.2026): zapisane miejsce albo wybór w GROCIE");
// 21.10.2026: między syreną a wczytaniem GROTY stoi limit 15 min (ustawLimitAlarmu) —
// sprawdzamy kolejność w showAlarm, nie sąsiedztwo linii.
sprawdz(/airRaidSiren\(true\);[^\n]*\n(?:\s*[A-Za-z]+\((?:true)?\);[^\n]*\n){0,3}\s*przygotujGrote\(\);/.test(js) &&
        /function przygotujGrote\(\) \{\s*\n\s*if \(!document\.documentElement\.classList\.contains\("native-app"\)[^\n]*\) return;/.test(js),
  "przy alarmie Grota tylko wczytuje się w tle (i tylko w aplikacji)");
sprawdz(/alarmAck\.hidden = true;\s*\n\s*alarmWybor\.hidden = false;/.test(js),
  "potwierdzenie alarmu pokazuje wybór zamiast zamykać ekran");
for (const id of ["alarm-grota", "alarm-map", "alarm-safe"]) {
  sprawdz(element(id) !== "", `jest przycisk ${id}`);
}
sprawdz(/function alarmWyborReset[\s\S]{0,120}alarmAck\.hidden = false/.test(js) &&
        /alarmWyborReset\(\);\s*\n\s*alarmOverlay\.classList\.remove\("hidden"\)/.test(js),
  "każdy nowy alarm zaczyna od przycisku potwierdzenia, nie od wyboru z poprzedniego");

console.log("2. Ta sama tarcza co zakładka TERAZ w Grocie");
const btnGrota = html.slice(html.indexOf('id="btn-grota"'), html.indexOf('id="btn-grota"') + 700);
const alarmGrota = html.slice(html.indexOf('id="alarm-grota"'), html.indexOf('id="alarm-grota"') + 700);
sprawdz(btnGrota.includes(TARCZA), "wpis w „Więcej” ma ikonę shield-alert");
sprawdz(alarmGrota.includes(TARCZA), "przycisk w alarmie ma ikonę shield-alert");

console.log("3. Groty nie ma na stronie WWW");
sprawdz(/class="[^"]*\bapp-only\b/.test(element("btn-grota")), "wpis w „Więcej” tylko w aplikacji");
sprawdz(/class="[^"]*\bapp-only\b/.test(element("alarm-grota")), "przycisk w alarmie tylko w aplikacji");
sprawdz(/class="[^"]*\bapp-only\b/.test(element("grota-widok")), "pojemnik widoku tylko w aplikacji");
sprawdz(/\.web-app \.app-only\s*\{\s*display:\s*none/.test(css), "strona ukrywa .app-only");
sprawdz(/classList\.add\(\s*\n?\s*location\.protocol === "capacitor:"[\s\S]{0,160}"native-app" : "web-app"/.test(html),
  "klasa strony nadawana przed pierwszym renderem");
sprawdz(!fs.existsSync(path.join(root, "frontend/grota")),
  "brak frontend/grota/ — strona straznik.eu podaje frontend/, więc 11 MB punktów nie może tam leżeć");

console.log("4. Ładowanie na żądanie przez window.Grota");
sprawdz(!/GrotaWidok/.test(js), "żadnych odwołań do starej nazwy GrotaWidok");
sprawdz(/s\.src = "grota\/widok\.js"/.test(js), "jeden punkt wejścia: grota/widok.js");
sprawdz(!/<script[^>]+grota\//.test(html), "index.html nie wczytuje Groty przy starcie");
sprawdz(/grotaLadowanie = null; throw e;/.test(js), "nieudane wczytanie można ponowić");
sprawdz(/toast\(UI\.t\("Wyszukiwanie schronień nie jest dostępne/.test(js),
  "brak modułu = komunikat, a nie pusty ekran");

console.log("4b. Wyłącznik z serwera (22.09.2026)");
sprawdz(/function applySwitches[\s\S]{0,400}"grota-off"/.test(js) && /applySwitches\(s\?\.wylaczniki\)/.test(js),
  "stan z serwera może schować Grotę");
sprawdz(/\.grota-off #btn-grota, \.grota-off #alarm-grota \{ display: none/.test(css),
  "wyłączona Grota znika z „Więcej” i z ekranu alarmu");
sprawdz(/async function otworzGrote\(opcje\) \{\s*\n\s*if \(grotaWylaczona\(\)\) return;/.test(js) &&
        /"native-app"\) \|\| grotaWylaczona\(\)\) return;/.test(js),
  "wyłączona Grota ani się nie otwiera, ani nie wczytuje w tle");

console.log("4c. Menu „More” po angielsku (22.09.2026)");
const i18n = fs.readFileSync(path.join(root, "frontend/i18n.js"), "utf8");
// 14.10.2026 (wygląd v4): GROTA jest zakładką w dolnym pasku, a Menu tłumaczy się
// w CAŁOŚCI po identyfikatorach — po kolejności rozjechało się już dwa razy.
sprawdz(/getElementById\("btn-grota"\)\?\.setAttribute\("aria-label", "GROTA — places of shelter"\)/.test(i18n) &&
        /set\("#btn-grota-web span", "GROTA — places of shelter in the app"\)/.test(i18n) &&
        !/setMany\("#more-sheet/.test(i18n) && !/setMany\("#tabbar/.test(i18n),
  "oba wpisy GROTY tłumaczone po id, a Menu i zakładki bez tłumaczenia po kolejności");
// Strona WWW nie ma modułu, więc zamiast pustego miejsca pokazuje, gdzie go szukać
// (czytelnik 23.09.2026 szukał schronienia na stronie i w ustawieniach).
sprawdz(/<a class="sheet-row web-only" id="btn-grota-web"/.test(html),
  "na stronie wiersz kieruje do aplikacji zamiast znikać bez słowa");
sprawdz(/id="btn-update" class="chip app-only"/.test(html) && /id="www-wersja"/.test(html),
  "przycisk aktualizacji APK tylko w aplikacji; strona mówi, że jest zawsze aktualna");

console.log("5. Systemowe „wstecz” (uzgodnione 21.09.2026)");
const wstecz = js.slice(js.indexOf("window.straznikBack = function"), js.indexOf("window.straznikBack = function") + 1600);
const poz = (s) => wstecz.indexOf(s);
sprawdz(poz("alarm-overlay") >= 0 && poz("dialog[open]") > poz("alarm-overlay") &&
        poz("window.Grota?.widoczny") > poz("dialog[open]") && poz("ac-card") > poz("window.Grota?.widoczny"),
  "kolejność: alarm → okna Strażnika → Grota → karta/historia/panel");
sprawdz(/if \(!window\.Grota\.wstecz\?\.\(\)\) ukryjGrote\(\);\s*\n\s*return true;/.test(wstecz),
  "Grota najpierw cofa sama, przy false wracamy do Strażnika; starszy moduł bez wstecz() też się zamyka");

console.log("6. Lista najbliższych punktów");
/* 19.12.2026: wiersz listy ma też klasę opt-open, a ta ma margines -8px (dla wyboru w jednym rzędzie).
   Wiersze nachodziły na siebie od 4.10 — widać to było dopiero na zrzucie do App Store. */
const stylGroty = fs.readFileSync(path.join(__dirname, "..", "grota/grota.css"), "utf8");
const reguly = (k) => [...stylGroty.matchAll(new RegExp(`#grota-widok \\.${k} \\{([^}]*)\\}`, "g"))];
const wiersz = reguly("lista-poz")[0], wspolna = reguly("opt-open")[0];
sprawdz(wiersz && wspolna && /margin:\s*0\s*;/.test(wiersz[1]) && wiersz.index > wspolna.index,
  "wiersze nie dziedziczą ujemnego marginesu i nie nachodzą na siebie");

console.log();
if (bledy) { console.log("BŁĘDY:", bledy); process.exit(1); }
console.log("OK: Grota tylko z kliknięcia, ta sama tarcza, tylko w aplikacji, ładowana na żądanie.");
