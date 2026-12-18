// Nowe Menu i legenda (18.12.2026, od 1.8.22 domyślne). Pilnuje: kompletu tekstów PL/EN/UK i plików,
// zgodności z klasami na mapie, zachowania wszystkich pozycji Menu, tekstów Regionów ze
// starej legendy (bez drugiej kopii) i bezpiecznego składania treści.
const fs = require('fs');
const path = require('path');
const FRONT = path.join(__dirname, '..', 'frontend');
const czytaj = (p) => fs.readFileSync(path.join(FRONT, p), 'utf8').replace(/\r\n/g, '\n');
const leg = czytaj('nowa-legenda.js'), mapa = czytaj('nowa-mapa.js'), app = czytaj('app.js'), html = czytaj('index.html'), css = czytaj('style.css');
const dane = JSON.parse(czytaj('assets/nowa-mapa/legenda.json'));
let bledy = 0;
const ok = (w, o) => { console.log(w ? '  OK  ' : '  BŁĄD', o); if (!w) bledy++; };

console.log('1. Dane');
const wszystkie = [...dane.klasy, ...dane.modele, ...dane.obiekty];
ok(dane.klasy.length === 16 && dane.modele.length === 24 && dane.obiekty.length === 10, '16 klas, 24 modele, 10 obiektów');
ok(wszystkie.every((w) => [w.n, w.o].every((t) => t.length === 3 && t.every((x) => typeof x === 'string' && x.trim()))), 'nazwa i opis każdej pozycji w trzech językach');
ok(wszystkie.every((w) => /[а-яіїє]/i.test(w.o[2]) && !/[а-яіїє]/i.test(w.o[0] + w.o[1])), 'opis ukraiński cyrylicą, polski i angielski nie');
ok(!/вертол/i.test(JSON.stringify(dane)) && !/Potwierdź|wymaga/.test(JSON.stringify(dane)), 'słownictwo jak w aplikacji, bez uwag technicznych');
const ikony = mapa.match(/const IKONY = \[([\s\S]*?)\]/)[1].match(/"([\w-]+)"/g).map((x) => x.slice(1, -1));
ok(JSON.stringify([...dane.obiekty, ...dane.klasy].map((x) => x.id).sort()) === JSON.stringify([...ikony].sort()), 'legenda opisuje dokładnie te ikony, które są na mapie');
const model = Object.fromEntries([...mapa.match(/const MODEL = \{([\s\S]*?)\};/)[1].matchAll(/(\w+): "(\w+)"/g)].map((m) => [m[1], m[2]]));
const klasa = new Map([...mapa.match(/const KLASA = \{([\s\S]*?)\n {2}\};/)[1].matchAll(/"?([\w-]+)"?: "([^"]+)"/g)].flatMap((m) => m[2].split(' ').map((k) => [k, m[1]])));
ok(dane.modele.every((m) => Object.values(model).includes(m.id) && fs.existsSync(path.join(FRONT, 'assets/nowa-mapa/karty/modele', m.id + '.webp'))), 'każdy model ma kod typu i ilustrację');
ok(dane.modele.every((m) => Object.entries(model).filter(([, id]) => id === m.id).every(([kod]) => (klasa.get(kod) || 'helicopter') === m.klasa)),
  'model w legendzie należy do tej samej klasy, którą pokazuje mapa');

console.log('2. Menu');
const menu = html.slice(html.indexOf('<dialog id="more-sheet"'), html.indexOf('</dialog>', html.indexOf('<dialog id="more-sheet"')));
const kolej = ['btn-settings', 'btn-push', 'btn-legend', 'btn-3d', 'btn-watch', 'btn-about', 'm-instrukcja-a', 'btn-grota-web', 'm-kawa-a'].map((id) => menu.indexOf(`id="${id}"`));
ok(kolej.every((x, i) => x > 0 && (!i || x > kolej[i - 1])), 'wszystkie pozycje, Ustawienia i Powiadomienia na górze');
ok(/class="sheet-row web-only" id="btn-grota-web"/.test(menu) && /class="sheet-row no-ios no-sklep" id="m-kawa-a"/.test(menu), 'GROTA tylko na stronie, wsparcie nie na iPhonie i nie ze sklepu');
ok(/--nm-dol: min\(calc\(var\(--tabbar-h\)[^;]*var\(--stack-h/.test(css) && /#more-sheet\[open\] \{[^}]*var\(--nm-dol\)/.test(css) && /#legend\.nm-l-aktywna \{[^}]*bottom: var\(--nm-dol\)/.test(css),
  'Menu i legenda kończą się nad stanem województwa i zastrzeżeniem');

console.log('3. Legenda');
ok((html.match(/data-legenda="regiony"/g) || []).length === 3 && /details\[data-legenda=regiony\]/.test(leg), 'Regiony: trzy sekcje dotychczasowej legendy jako źródło');
ok(!/pkt z potwierdzeniem|ADHOC|suma punktów/.test(leg), 'progi i opisy stref nie są przepisane drugi raz');
ok(!/innerHTML|insertAdjacentHTML|document\.write|eval\(/.test(leg), 'treść (także wpisana w szukaniu) składana z elementów, bez HTML');
const wywolania = [...leg.matchAll(/UI\.t\(((?:"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`|[^()"`]|\((?:[^()"`]|"(?:[^"\\]|\\.)*")*\))*)\)/g)].map((m) => m[1]);
const czlony = (t) => { let n = 1, g = 0, c = null; for (let i = 0; i < t.length; i++) { const z = t[i]; if (c) { if (z === '\\') i++; else if (z === c) c = null; } else if ('"`'.includes(z)) c = z; else if ('([{'.includes(z)) g++; else if (')]}'.includes(z)) g--; else if (z === ',' && !g) n++; } return n; };
// 18.12.2026: opisy znaków (stan, kurs, liczba, kropka) są w nowa-mapa.js — wspólne z kartą obiektu
const znaki = new Function('return ' + mapa.match(/const ZNAKI = (\{[\s\S]*?\n    \});/)[1])();
const uzyte = [...leg.matchAll(/\.\.\.\[((?:"\w+"(?:, )?)+)\]\.map\(znak\)/g)].flatMap((m) => m[1].match(/\w+/g));
ok(uzyte.length === 10 && new Set(uzyte).size === 10 && /mapa\.samZnak\(id\)/.test(leg) && uzyte.every((id) => znaki[id]) && Object.values(znaki).every((z) => z.length === 2 && z.every((t) => t.length === 3 && t.every((x) => x.trim()))),
  `legenda i karta mają te same opisy znaków, w trzech językach (${Object.keys(znaki).length})`);
ok(wywolania.length + 2 * uzyte.length > 45 && wywolania.every((t) => czlony(t) === 3), `każdy napis w trzech językach (${wywolania.length})`);
ok(/localStorage\.getItem\(UKLAD_KEY\) === "lista"/.test(leg) && /let uklad = "karty"/.test(leg), 'domyślnie karty, zapamiętany wybór listy');
ok(/role", "tablist"/.test(leg) && /aria-selected/.test(leg) && /ArrowRight/.test(leg) && /role", "status"/.test(leg), 'zakładki i wyniki szukania dla klawiatury i czytnika');
ok(/if \(teraz\) rysuj\(\); else podmien\(tresc\);/.test(leg), 'zamknięta legenda nie trzyma ani nie pobiera ilustracji');
const wstecz = app.slice(app.indexOf('window.straznikBack = function'), app.indexOf('\n};', app.indexOf('window.straznikBack = function')));
ok(wstecz.indexOf('NowaLegenda?.wstecz()') > wstecz.indexOf('alarm-overlay') && wstecz.indexOf('NowaLegenda?.wstecz()') < wstecz.indexOf('getElementById("btn-legend").click()'),
  '„wstecz” najpierw cofa w legendzie, potem ją zamyka; alarm zawsze pierwszy');
ok(/if \(nowaMapa\) \{[^\n]*NowaLegenda\?\.zainstaluj\(UI, nowaMapa\)/.test(app), 'przy ?mapa=stara i po awarii legenda zostaje dotychczasowa');

// wyszukiwarka: to samo uproszczenie po obu stronach
const uprosc = new Function('return ' + leg.match(/const uprosc = (.*);/)[1])();
ok(uprosc('F-16') === uprosc('f16') && uprosc('Śmigłowiec') === 'smiglowiec' && uprosc('„”') === '', 'szukanie bez kresek, wielkości liter i polskich znaków');

if (bledy) { console.log(`\n${bledy} błędów`); process.exit(1); }
console.log('\nOK - nowe Menu i legenda');
