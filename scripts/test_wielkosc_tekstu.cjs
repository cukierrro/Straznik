/* Regulacja wielkości tekstu (zgłoszenie #4, filo4444, 22.09.2026).
   Cała typografia musi zostać w `rem`: wystarczy JEDNA deklaracja w px,
   żeby przy powiększeniu ten jeden napis został mały i rozjechał wiersz.
   Test pilnuje też, żeby napisy nowego ustawienia były w OBU ścieżkach
   tłumaczeń (kontrakt z 1.7.89) i żeby nie wrócił selektor pozycyjny po h3. */
const fs = require("fs");
const path = require("path");

// Końce linii normalizujemy ZARAZ po odczycie: przy core.autocrlf=true wzorce
// z \n nie trafiają i test przewraca się zamiast sprawdzać (lekcja z 28.09).
const czytaj = (p) => fs.readFileSync(path.join(__dirname, "..", p), "utf8").replace(/\r\n/g, "\n");
const css = czytaj("frontend/style.css");
const html = czytaj("frontend/index.html");
const app = czytaj("frontend/app.js");
const i18n = czytaj("frontend/i18n.js");

let bledy = 0;
const sprawdz = (ok, opis) => { console.log((ok ? "  OK  " : "  BŁĄD") + "  " + opis); if (!ok) bledy++; };

console.log("1. Typografia w rem, nie w px");
// `font-size: 0` to sztuczka chowania napisu, a `max(16px, …)` to podłoga dla
// pól formularzy na iOS (mniejsze pole przybliża ekran i nie da się cofnąć).
const pxWCss = [...css.matchAll(/font-size:\s*([0-9.]+)px/g)]
  .filter(m => m[1] !== "0" && !css.slice(Math.max(0, m.index - 12), m.index + 2).includes("max("));
sprawdz(pxWCss.length === 0, `style.css bez font-size w px (znaleziono: ${pxWCss.map(m => m[1] + "px").join(", ") || "brak"})`);
// Wyjątek (14.10.2026): próbnik w zmierzPowiekszenieSystemu() ma 100px, bo MIERZY
// mnożnik systemowego powiększenia tekstu (Android textZoom) — nie jest typografią
// i nigdy nie jest widoczny. Wyłączamy tylko wnętrze tej jednej funkcji.
const probnik = (() => {
  const i = app.indexOf("function zmierzPowiekszenieSystemu()");
  return i < 0 ? [0, 0] : [i, app.indexOf("\n}", i)];
})();
const pxWApp = [...app.matchAll(/font-size:\s*([0-9.]+)px/g)]
  .filter(m => m[1] !== "0" && !(m.index > probnik[0] && m.index < probnik[1]));
sprawdz(pxWApp.length === 0, `app.js bez font-size w px (znaleziono: ${pxWApp.map(m => m[1] + "px").join(", ") || "brak"})`);
const pxWHtml = [...html.matchAll(/font-size:\s*([0-9.]+)px/g)].filter(m => m[1] !== "0");
sprawdz(pxWHtml.length === 0, `index.html bez font-size w px (znaleziono: ${pxWHtml.map(m => m[1] + "px").join(", ") || "brak"})`);
// Dolny pasek: pięć zakładek po ~76 px. Przy 200% w systemie podpisy nachodziły na
// siebie — rosną z tekstem, ale najwyżej do 18 px na ekranie (przegląd UI 14.10.2026).
sprawdz(/function zmierzPowiekszenieSystemu\(\)[\s\S]*?--zoom-sys/.test(app), "app.js mierzy systemowe powiększenie tekstu (--zoom-sys)");
sprawdz(/#tabbar > \.tab-btn > span[^{]*\{[^}]*font-size:\s*min\([^;]*var\(--zoom-sys/.test(css),
  "podpisy zakładek przycięte względem --zoom-sys");

// Skrót `font:` też niesie rozmiar — pierwsze podejście go przeoczyło
// i trzynaście napisów (pasek czasu, legenda, atrybucja) zostałoby małych.
const skrotFont = [...css.matchAll(/(?<![-\w])font:\s*[^;]*?([0-9.]+)px/g)];
sprawdz(skrotFont.length === 0,
  `style.css bez skrótu font: z px (znaleziono: ${skrotFont.map(m => m[1] + "px").join(", ") || "brak"})`);

console.log("2. Mnożnik na :root");
sprawdz(/--skala-tekstu:\s*1;/.test(css), ":root ma --skala-tekstu z wartością domyślną 1");
sprawdz(/font-size:\s*calc\(15px\s*\*\s*var\(--skala-tekstu/.test(css), "rozmiar bazowy liczony z mnożnika");
sprawdz(/input, select, textarea \{ font-size: max\(\s*16px\s*,/.test(css),
  "pola formularzy nigdy poniżej 16 px — inaczej iPhone przybliża ekran bezpowrotnie");

console.log("2b. Nic pod paskiem tytułu nie ma wpisanej wysokości");
// Pasek rośnie z treści, z paska systemowego i z wielkości tekstu. Do 1.7.89
// stało tu `top: calc(60px + var(--safe-t))` i po przebudowie paska atrybucja
// wjechała POD ikony — jej tekst prześwitywał między przyciskami przez pięć
// sekund, zanim zwinęła się do (i). Zgłoszenie użytkownika z 04.10.2026.
sprawdz(!/top:\s*calc\(60px \+ var\(--safe-t\)\)/.test(css),
  "żaden element nie wisi na wpisanej na sztywno wysokości paska");
for (const sel of ["#attribution", "#legend", "#conn-badge"]) {
  // bez wyrażeń regularnych: bierzemy blok reguły i patrzymy, co w nim stoi
  const i = css.indexOf(sel + " {");
  const blok = i < 0 ? "" : css.slice(i, css.indexOf("}", i));
  sprawdz(blok.includes("var(--topbar-h"), `${sel} ustawia się względem zmierzonego paska`);
}
sprawdz(/function zmierzPasekTytulu\(\)/.test(app) && /ResizeObserver/.test(app),
  "app.js mierzy pasek i nadąża za zmianą jego wysokości");
sprawdz(/--pod-plakietka/.test(css) && /--pod-plakietka/.test(app),
  "atrybucja ustępuje plakietce połączenia, zamiast chować się pod nią");

console.log("3. Sterowanie");
for (const id of ["ts-0", "ts-1", "ts-2", "ts-3"])   // ts-0 „Mniejsza” od 1.8.24
  sprawdz(new RegExp('id="' + id + '"[^>]*data-skala="').test(html), `#${id} istnieje i ma data-skala`);
sprawdz(/id="ts-1"[^>]*aria-pressed=/.test(html), "przyciski mają aria-pressed — sama klasa .active jest tylko wizualna");
sprawdz(/aria-pressed["'],\s*on \? "true" : "false"/.test(app) || /setAttribute\("aria-pressed"/.test(app),
  "app.js uaktualnia aria-pressed przy zmianie");
sprawdz(/SKALE_TEKSTU\s*=\s*\["0.87",\s*"1",\s*"1.15",\s*"1.3"\]/.test(app), "lista dozwolonych wartości w app.js");
// 1.8.24 (zgłoszenie z FB, laptop z podzielonym ekranem): bez wyboru małe okno przeglądarki na komputerze = „Mniejsza”
sprawdz(/function oknoMale\(\)[\s\S]{0,160}!IS_APP && matchMedia\("\(pointer: fine\)"\)\.matches && \(innerHeight < 700 \|\| innerWidth < 760\)/.test(app)
  && /skalaWybrana\(\) \|\| \(oknoMale\(\) \? "0.87" : "1"\)/.test(app), "automat tylko poza aplikacją, z myszą, w oknie < 700 × 760 px i tylko bez wyboru");
sprawdz(/_ts === null && !window\.Capacitor[\s\S]{0,200}\(pointer: fine\)[\s\S]{0,80}innerHeight < 700 \|\| innerWidth < 760/.test(czytaj("frontend/start.js")),
  "start.js liczy ten sam warunek przed pierwszym odmalowaniem");
sprawdz(/id="ts-auto"[^>]*hidden/.test(html) && /set\("#ts-auto"/.test(i18n) && /"Smaller": "Менший"/.test(i18n), "objaśnienie automatu i „Mniejsza” w trzech językach");
// od 1.8.04 skrypt z nagłówka jest w start.js (CSP nie wpuszcza skryptów wpisanych w stronę)
sprawdz(/_ts === "0.87" \|\| _ts === "1.15" \|\| _ts === "1.3"/.test(czytaj("frontend/start.js"))
    && html.indexOf('src="start.js') > 0 && html.indexOf('src="start.js') < html.indexOf("</head>"),
  "skrypt w nagłówku wpuszcza do CSS tylko znane wartości, nie to, co stoi w pamięci przeglądarki");

console.log("4. Tłumaczenia w obu ścieżkach (kontrakt 1.7.89)");
for (const id of ["ts-head", "ts-1", "ts-2", "ts-3", "jak-ts"]) {
  sprawdz(i18n.includes(`button("${id}"`), `#${id} w podglądzie okna ustawień`);
  sprawdz(i18n.includes(`set("#${id}"`), `#${id} w globalnym przejściu na angielski`);
}
sprawdz(/getElementById\("ts-note"\)/.test(i18n), "#ts-note podmieniany wprost (ma pogrubienia, słownik go nie złapie)");
for (const k of ['"Text size":', '"Larger":', '"Largest":'])
  sprawdz(i18n.includes(k), `EN2UK zna ${k.replace(/[":]/g, "")}`);
// „Normal" znaczy w słowniku „Звичайна" (rodzaj żeński, od głośności).
// Przy „розмір" potrzebny jest rodzaj męski, więc ten przycisk ma wyjątek.
const ukr = i18n.slice(i18n.indexOf("function ukrainize"));
sprawdz(/ts1\.textContent = "Звичайний"/.test(ukr), "wyjątek rodzaju dla ts-1 stoi w ukrainize, nie w ścieżce angielskiej");

console.log("5. Nagłówki ustawień po identyfikatorach, nie po kolejności");
sprawdz(!/many\(":scope \.set-pane > h3/.test(i18n.replace(/\/\*[\s\S]*?\*\//g, "")),
  "brak selektora pozycyjnego po h3 — dołożenie nagłówka nie przesuwa tłumaczeń");
for (const id of ["set-h-alarmy", "set-h-miejsca", "set-h-dzwiek", "set-h-jezyk", "set-h-wersja"])
  sprawdz(html.includes(`id="${id}"`) && i18n.includes(`button("${id}"`), `#${id} ma identyfikator i tłumaczenie`);

console.log("\nBŁĘDY: " + bledy);
process.exit(bledy ? 1 : 0);
