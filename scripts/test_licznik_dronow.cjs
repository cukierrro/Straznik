// Licznik dronów i rakiet na mapie (14.10.2026).
// Pilnuje decyzji usera: co jest dronem, a co rakietą (KAB z rakietami, bez FPV,
// MiG-31K i nieznanych), że licznik liczy DOKŁADNIE to, co rysuje mapa (obiekty
// z pozycją, bez alarmów ogólnokrajowych, bez doliczania zgubionych z feedu —
// próba z oknem 15 min dawała ~2× więcej niż ikon), odmiany PL/EN/UK, historii
// z tej samej funkcji i tego, że licznik nie gada co tick (bez aria-live).
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const ROOT = path.join(__dirname, "..");
const app = fs.readFileSync(path.join(ROOT, "frontend", "app.js"), "utf8").replace(/\r\n/g, "\n");
const html = fs.readFileSync(path.join(ROOT, "frontend", "index.html"), "utf8").replace(/\r\n/g, "\n");

let bledy = 0;
function sprawdz(warunek, opis) {
  console.log(`  ${warunek ? "OK  " : "BŁĄD"}  ${opis}`);
  if (!warunek) bledy++;
}

// Wycinamy z app.js blok licznika: od stałych do licznikZdanie włącznie.
const od = app.indexOf("const LICZNIK_DRONY");
const doK = app.indexOf("function licznikGodzina");
assert(od > 0 && doK > od, "nie znaleziono bloku licznika w app.js");
const blok = app.slice(od, doK);

function piaskownica(jezyk) {
  const UI = { isEn: jezyk === "en", isUk: jezyk === "uk",
    t: (pl, en, uk) => (jezyk === "en" ? en : jezyk === "uk" ? uk : pl) };
  const ctx = { UI, isNationalThreat: t => !!t.straznik_national };
  vm.createContext(ctx);
  vm.runInContext(blok + "\nthis.f = { licznikZObiektow, licznikDrony, licznikRakiety, licznikZdanie };", ctx);
  return ctx.f;
}

console.log("1. Co jest liczone");
const f = piaskownica("pl");
const obiekty = [
  { type: "uav", lat: 50, lon: 30 }, { type: "shahed", lat: 50, lon: 30 }, { type: "recon", lat: 50, lon: 30 },
  { type: "UAV", lat: 50, lon: 30 },                          // typ wielkimi literami też
  { type: "missile", lat: 50, lon: 30 }, { type: "cruise", lat: 50, lon: 30 },
  { type: "ballistic", lat: 50, lon: 30 }, { type: "kab", lat: 50, lon: 30 },
  { type: "fpv", lat: 50, lon: 30 }, { type: "mig31k", lat: 50, lon: 30 }, { type: "unknown", lat: 50, lon: 30 },
  { type: "uav", lat: null, lon: null },                      // bez pozycji — mapa go nie rysuje
  { type: "ballistic", lat: 50, lon: 30, straznik_national: true },   // alarm ogólnokrajowy
];
const l = f.licznikZObiektow(obiekty);
sprawdz(l.drony === 4, `drony = uav + shahed + recon (4), jest ${l.drony}`);
sprawdz(l.rakiety === 4, `rakiety = missile + cruise + ballistic + kab (4), jest ${l.rakiety}`);
sprawdz(l.kab === 1, "KAB policzony osobno do opisu");
// 29.11.2026: podział w oknie — te same obiekty co główna liczba
sprawdz(l.bsp === 3 && l.recon === 1 && l.bsp + l.recon === l.drony, `drony: BpSP i Shahedy 3 + rozpoznawcze 1 = ${l.drony}`);
sprawdz(l.manewr === 2 && l.balist === 1 && l.kab === 1 && l.manewr + l.balist + l.kab === l.rakiety,
  "rakiety: manewrujące 2 (missile + cruise) + balistyczne 1 + KAB 1 = główna liczba");
sprawdz(l.fpv === 1 && l.poza === 2, "poza liczbą: FPV 1, MiG-31K i nieznany 2 (alarm ogólnokrajowy i obiekt bez pozycji pominięte)");
{
  const j = f.licznikZObiektow([{ type: "uav", lat: 1, lon: 1, straznik_jet: true }, { type: "uav", lat: 1, lon: 1 },
    { type: "recon", lat: 1, lon: 1, straznik_jet: true }]);
  sprawdz(j.jet === 1 && j.bsp === 2, "w tym odrzutowe: tylko BpSP z flagą serwera (rozpoznawczy się nie liczy)");
}
sprawdz(f.licznikZObiektow([]).drony === 0 && f.licznikZObiektow(undefined).rakiety === 0, "brak danych = zera, bez błędu");

console.log("2. Tylko to, co mapa — bez doliczania zgubionych");
const zLost = f.licznikZObiektow(Object.assign([{ type: "uav", lat: 1, lon: 1 }], {}));
sprawdz(zLost.drony === 1, "jeden obiekt na mapie = 1");
sprawdz(!/lost_counts/.test(app), "app.js nie czyta neptun.lost_counts");
sprawdz(/odswiezLicznik\(l = licznikZObiektow\(state\?\.neptun\?\.threats\)/.test(app),
  "na żywo: licznik z obiektów, które rysuje mapa");
sprawdz(/const licznikHist = licznikZObiektow\(snapThreats\)/.test(app),
  "historia: ta sama funkcja na obiektach z migawki");

console.log("3. Odmiana");
sprawdz(f.licznikDrony(1) === "1 dron" && f.licznikDrony(3) === "3 drony" && f.licznikDrony(5) === "5 dronów"
  && f.licznikDrony(12) === "12 dronów" && f.licznikDrony(22) === "22 drony", "PL: dron / drony / dronów (z 12–14)");
sprawdz(f.licznikRakiety(1) === "1 rakieta" && f.licznikRakiety(4) === "4 rakiety" && f.licznikRakiety(0) === "0 rakiet",
  "PL: rakieta / rakiety / rakiet");
const en = piaskownica("en");
sprawdz(en.licznikDrony(1) === "1 drone" && en.licznikDrony(2) === "2 drones", "EN: drone / drones");
const uk = piaskownica("uk");
sprawdz(uk.licznikDrony(21) === "21 дрон" && uk.licznikDrony(3) === "3 дрони" && uk.licznikDrony(11) === "11 дронів",
  "UK: дрон / дрони / дронів (z 11)");
sprawdz(f.licznikZdanie({ drony: 2, rakiety: 1, kab: 1 }) === "Na mapie: 2 drony i 1 rakieta (w tym 1 KAB).",
  "zdanie z rozbiciem KAB");

console.log("4. Przycisk i okno");
const przycisk = (html.match(/<button[^>]*id="licznik"[^>]*>/) || [""])[0];
sprawdz(!!przycisk, "przycisk #licznik w pasku");
sprawdz(!/aria-live/.test(przycisk), "licznik bez aria-live (nie gada co kilka sekund)");
sprawdz(/<dialog id="licznik-okno"[^>]*aria-labelledby="lk-h"/.test(html), "okno wyjaśnienia ma nazwę dla czytnika");
sprawdz(/function wypelnijOknoLicznika/.test(app) && /Dlaczego liczba skacze\?/.test(app),
  "okno wyjaśnia, dlaczego liczba skacze");
// 29.11.2026: zamiast „Nie liczymy” okno podaje, ile jest na mapie poza liczbami u góry
sprawdz(/Na mapie, ale poza liczbami u góry: drony FPV przy linii frontu — \$\{l\.fpv\}, samoloty \(np\. MiG-31K\) i obiekty bez określonego rodzaju — \$\{l\.poza\}/.test(app),
  "okno mówi, co jest na mapie poza licznikiem, z liczbami");
sprawdz(/\.\.\.\(licznikChwila \? \[\] : \[\[UI\.t\("w tym odrzutowe"/.test(app),
  "„w tym odrzutowe” tylko na żywo (migawki historii nie zapisują flagi)");
sprawdz(/<ul class="lk-podzial" id="lk-o-drony-p"><\/ul>/.test(html) && /<ul class="lk-podzial" id="lk-o-rakiety-p"><\/ul>/.test(html),
  "okno ma listy podziału dronów i rakiet");
sprawdz(/function podzialLicznika[\s\S]{0,600}textContent/.test(app) && !/function podzialLicznika[\s\S]{0,600}innerHTML/.test(app),
  "podział budowany przez textContent, bez wstawiania HTML");
sprawdz(/opisSytuacji\(voivs, watched\.length[\s\S]{0,120}licznikZdanie\(/.test(app),
  "liczby trafiają do „sytuacji jednym zdaniem” dla czytnika");

console.log("5. Wykres 12 h w historii");
{
  // seriaDronow: jedna migawka na minutę i średnia z OSTATNICH 30 min po CZASIE.
  // 15.10.2026: okno ±15 min sięgało w przyszłość (o 15:36 „śr. 3” przy 5 z poprzednich 30 min).
  const a = app.indexOf("function seriaDronow");
  const b = app.indexOf("function sciezkaGladka");
  assert(a > 0 && b > a, "nie znaleziono seriaDronow");
  const okno = +(app.match(/W12_SREDNIA_MS = (\d+) \* 60000/) || [])[1];
  sprawdz(okno === 30, `okno średniej 30 min (jest ${okno})`);
  const ctx = { isNationalThreat: t => !!t.straznik_national, W12_SREDNIA_MS: okno * 60000 };
  vm.createContext(ctx);
  vm.runInContext(blok + "\n" + app.slice(a, b) + "\nthis.seria = seriaDronow;", ctx);
  const t0 = Date.UTC(2026, 9, 14, 18, 0);
  const snap = (min, n, ile = 0) => ({ t: t0 + min * 60000,
    threats: Array.from({ length: n }, () => ({ type: "uav", lat: 50, lon: 30 }))
      .concat(Array.from({ length: ile }, () => ({ type: "cruise", lat: 50, lon: 30 }))) });
  const snaps = [];
  for (let m = 0; m < 60; m++) snaps.push(snap(m, m < 30 ? 10 : 40, m === 45 ? 2 : 0));
  snaps.push({ ...snap(10, 99), t: t0 + 10 * 60000 + 20000 });   // druga migawka w tej samej minucie
  const s = ctx.seria(snaps);
  sprawdz(s.length === 60, `podwójna migawka w minucie sklejona (60 punktów, jest ${s.length})`);
  sprawdz(Math.abs(s[0].srednia - 10) < 0.01, "średnia na początku = 10 (tylko przeszłe/bieżące 10)");
  sprawdz(Math.abs(s[29].srednia - 10) < 0.01, "tuż przed skokiem 10 → 40 średnia = 10 — nie widzi przyszłości");
  sprawdz(s[30].srednia > 10 && s[30].srednia < 12, "pierwsza minuta po skoku podnosi średnią tylko trochę");
  sprawdz(Math.abs(s[59].srednia - (10 + 30 * 40) / 31) < 0.01, "na końcu: minuty 29–59 (30 min wstecz)");
  sprawdz(s[45].rakiety === 2 && s[45].drony === 40, "rakiety liczone osobno (kropki), drony bez nich");
}
sprawdz(/id="w12-przelacz"[^>]*aria-expanded="false"/.test(html) && /id="w12-cialo"[^>]*hidden/.test(html),
  "wykres domyślnie zwinięty (decyzja usera), przełącznik z aria-expanded");
sprawdz(/straznik_wykres12/.test(app), "rozwinięcie zapamiętane na telefonie");
sprawdz(/svg\.setAttribute\("aria-label", opis\)/.test(app), "wykres ma opis dla czytnika ekranu");
// Zgłoszenie 29.11.2026: wykres zostawiony rozwinięty był po ponownym wejściu w historię
// pusty (paintTimeline rysuje go, zanim pasek historii przestanie być ukryty — szerokość 0).
{
  const start = app.indexOf("async function toggleHistory(");
  const koniec = app.indexOf("\nfunction exitHistory(", start);
  const cialo = start >= 0 && koniec > start ? app.slice(start, koniec) : "";
  const wejscie = cialo.indexOf("histMode = true");
  const pokaz = cialo.indexOf('bar.classList.remove("hidden")', wejscie);
  const rysuj = cialo.indexOf("wykres12RysujDuzy(", pokaz);
  sprawdz(wejscie > 0 && pokaz > wejscie && rysuj > pokaz,
    "wejście w historię rysuje wykres PO pokazaniu paska (nie przy szerokości 0)");
  sprawdz(/new ResizeObserver\([\s\S]{0,200}?wykres12RysujDuzy\(\)[\s\S]{0,40}?\}\)\.observe\(w12svg\)/.test(app)
    && /const w12svg = document\.getElementById\("w12-svg"\)/.test(app),
    "wykres przerysowuje się, gdy dostanie szerokość (ResizeObserver na w12-svg)");
}

console.log("6. Punkty z przecinkiem po PL i UK");
// 15.10.2026: podpis paska historii miał „0.1 pkt”, a karta w tym samym kadrze „0,1 pkt”
// (58bf074 wprowadził pktTxt, ale nie wszędzie). Liczba przed „pkt/pts/бал.” ma iść przez pktTxt.
{
  const surowe = [...app.matchAll(/\$\{([\w.?]*score[\w.?]*)\} \$\{UI\.t\("pkt"/g)].map(m => m[1]);
  sprawdz(surowe.length === 0, `wynik w punktach zawsze przez pktTxt (surowe: ${surowe.join(", ") || "brak"})`);
  sprawdz(/\$\{pktTxt\(tp\.score\)\} \$\{UI\.t\("pkt"/.test(app), "podpis paska historii przez pktTxt");
}

console.log(`\nBŁĘDY: ${bledy}`);
process.exit(bledy ? 1 : 0);
