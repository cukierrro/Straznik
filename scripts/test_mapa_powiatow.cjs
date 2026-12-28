/* Mapa powiatów (wydanie 1.8.10, decyzja usera 21.11.2026).

   Alarmy przychodzą dla powiatu, więc mapa umie pokazać powiaty zamiast województw
   (Ustawienia → Mapa → „Podział mapy”, domyślnie powiaty, także na stronie), dotknięcie
   powiatu otwiera jego kartę, wiersz „mój region” pokazuje powiaty moich miejsc, a historia
   koloruje powiaty z migawek (od 21.11.2026).

   Pilnuje:
    1. pliku granic do rysowania: 380 powiatów, te same TERYT i województwa co plik telefonu,
       rozmiar w budżecie;
    2. updatePowStates — powiat, który zniknął ze stanu, wraca do „brak” (inaczej zostałby
       czerwony po końcu alarmu);
    3. applyPodzialMapy — przełącznik, tryb wbudowany i brak pliku granic → województwa;
    4. nazw powiatów (miasto / powiat, EN z wielkiej litery);
    5. historii: migawka bez pola `powiaty` (sprzed zmiany) ≠ migawka z pustym słownikiem;
    6. ustawienia i tłumaczeń PL/EN/UK.

   Wykonuje PRAWDZIWE funkcje z frontend/app.js (wycięte ze źródła) na atrapach.

   Uruchomienie:  node scripts/test_mapa_powiatow.cjs */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
// Końce linii: checkout na Windows (core.autocrlf) zapisuje pliki z CRLF, a testy szukają
// fragmentów z \n — 22.11.2026 test padł tylko przez to, po `git checkout` app.js
const app = fs.readFileSync(path.join(ROOT, 'frontend', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const html = fs.readFileSync(path.join(ROOT, 'frontend', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const i18n = fs.readFileSync(path.join(ROOT, 'frontend', 'i18n.js'), 'utf8').replace(/\r\n/g, '\n');
const plikMapy = path.join(ROOT, 'frontend', 'assets', 'powiaty-mapa-v1.geojson');
const mapa = JSON.parse(fs.readFileSync(plikMapy, 'utf8'));
const telefon = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend', 'assets', 'powiaty-telefon-v1.json'), 'utf8'));

let bledy = 0;
function ok(w, opis) { console.log((w ? '  OK   ' : '  BLAD ') + opis); if (!w) bledy++; }

console.log('1. Plik granic do rysowania');
const tercy = mapa.features.map(f => f.properties.t);
ok(mapa.features.length === 380 && new Set(tercy).size === 380, `380 różnych powiatów (${mapa.features.length})`);
ok(tercy.every(t => telefon.pow[t] && telefon.pow[t].w === mapa.features.find(f => f.properties.t === t).properties.w),
  'te same TERYT i województwa co plik telefonu');
ok(mapa.features.every(f => /^(Multi)?Polygon$/.test(f.geometry.type) && f.properties.k), 'wielokąty i nazwa krótka w każdym');
const kb = fs.statSync(plikMapy).size / 1024;
ok(kb < 800, `rozmiar ${Math.round(kb)} KB < 800 KB (strona pobiera go przy każdym pierwszym wejściu)`);
ok(new RegExp('powiaty-mapa-v1\\.geojson\\?v=').test(app), 'plik ładowany z wersją w adresie (cache przeglądarki)');

// ── wycięcie funkcji ze źródła ────────────────────────────────────────────────
const od = app.indexOf('const PODZIAL_KEY');
const doK = app.indexOf('let granicePowiatow = null');
ok(od > 0 && doK > od, 'blok mapy powiatów stoi przed granicePowiatow');
const blok = app.slice(od, doK);

function srodowisko({ podzial = 'pow', standalone = false, geo = true, isApp = false, moje = [], lekki = false, is3d = false } = {}) {
  // Początkowa widoczność jak w app.js: warstwy powiatów dodawane z visibility "none",
  // województw bez ustawienia (= widoczne). Od 28.11.2026 applyPodzialMapy ustawia tylko
  // zmiany, więc atrapa musi umieć oddać bieżącą wartość (getLayoutProperty, getFilter).
  const stany = new Map(), filtry = {};
  const surowa = { 'pow-extrude': 'none', 'pow-line': 'none', 'my-pow': 'none', 'my-pow-glow': 'none', 'moje-dach': 'none' };
  const widocznosc = new Proxy(surowa, { get: (o, k) => o[k] ?? 'visible' });
  const wywolania = { layout: 0, filtr: 0, karta: 0 };
  const warstwy = new Set(['voiv-extrude', 'pow-extrude', 'pow-line', 'my-pow', 'my-pow-glow', 'my-voiv', 'my-voiv-glow', 'moje-dach']);
  const map = {
    getSource: id => (id === 'pow' ? {} : null),
    getLayer: id => (warstwy.has(id) ? {} : null),
    setFeatureState: (k, v) => stany.set(k.id, v),
    setLayoutProperty: (id, p, v) => { surowa[id] = v; wywolania.layout++; },
    getLayoutProperty: (id, p) => surowa[id],
    setFilter: (id, f) => { filtry[id] = f; wywolania.filtr++; },
    getFilter: id => filtry[id],
  };
  const ls = new Map(podzial ? [['straznik_mapa_podzial', podzial]] : []);
  const localStorage = { getItem: k => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, v) };
  const UI = { lang: 'pl', t(pl, en, uk) { return this.lang === 'en' ? en : this.lang === 'uk' ? uk : pl; } };
  const powGeoDane = geo ? mapa : null;
  // is3d: od 18.12.2026 obrys moich miejsc w 3D leży na dachu bryły (warstwa moje-dach), w 2D — linia
  // kd: kolory trybu dla daltonistów (1.8.24); tryb wyłączony = dotychczasowe barwy
  const fn = new Function('map', 'mapReady', 'localStorage', 'UI', 'standalone', 'IS_APP', 'powiatyDoTematow', 'powGeoStart', 'LEKKI', 'is3d', 'odswiezKartePowiatu', 'kd',
    `${blok}
     powGeo = powGeoStart;
     return { updatePowStates, applyPodzialMapy, podzialMapy, mapaPowiatow, nazwaPowiatuMapy,
              get powStanyMapy() { return powStanyMapy; } };`);
  const api = fn(map, true, localStorage, UI, standalone, isApp, () => moje, powGeoDane, lekki, is3d, () => { wywolania.karta++; }, (k, z) => z);
  return { api, stany, widocznosc, filtry, UI, wywolania };
}

console.log('\n2. Stan brył powiatów');
let s = srodowisko();
s.api.updatePowStates({ '0663': { level: 'high', score: 5.2 }, '0604': { level: 'elevated', score: 11 } });
ok(s.wywolania.karta === 1, 'zmiana stanu mapy odświeża też otwartą kartę powiatu (18.12.2026)');
ok(s.stany.get('0663').level === 'high' && s.stany.get('0663').score === 5, 'Lublin czerwony, 5,2 pkt → wysokość jak przy 5 pkt');
ok(s.stany.get('0604').score === 5, 'wysokość przycięta do 5 pkt (40 km; user 23.11.2026 — przy 8 pkt powiat był wieżą)');
s.api.updatePowStates({ '0604': { level: 'elevated', score: 2.4 } });
ok(s.stany.get('0663').level === 'none' && s.stany.get('0663').score === 0, 'Lublin, który zniknął ze stanu, wraca do „brak”');
s.api.updatePowStates(undefined);
ok(s.stany.get('0604').level === 'none' && s.api.powStanyMapy.size === 0, 'brak słownika (cisza) — wszystko gaśnie');

// Zgłoszenie usera 23.11.2026: włodawski z 1,2 pkt poniżej progu leżał płasko — mapa brała
// tylko powiaty z poziomem. Bryła rośnie jak u województw, kolor zostaje „brak”.
s = srodowisko();
s.api.updatePowStates({ '0663': { level: 'elevated', score: 2.6 } }, { '0619': 1.2, '0663': 0.4, '0607': 0, '0604': 20 });
ok(s.stany.get('0619').score === 1.2 && s.stany.get('0619').level === 'none', 'poniżej progu: bryła 1,2 pkt, kolor „brak” (powiat włodawski)');
ok(s.stany.get('0663').level === 'elevated' && s.stany.get('0663').score === 2.6, 'powiat z poziomem bierze punkty i poziom z alarmu, nie z listy poniżej progu');
ok(!s.stany.has('0607'), '0 pkt — bez wpisu (płasko jak dotąd)');
ok(s.stany.get('0604').score === 5, 'poniżej progu też przycięte do 5');
let zapisy = 0; const set0 = s.stany.set.bind(s.stany); s.stany.set = (k, v) => { zapisy++; return set0(k, v); };
s.api.updatePowStates({ '0663': { level: 'elevated', score: 2.6 } }, { '0619': 1.2, '0663': 0.4, '0604': 20 });
ok(zapisy === 0, `ten sam stan — bez ponownego ustawiania 380 powiatów (${zapisy} zapisów)`);
s.api.updatePowStates({}, { '0663': 0.4 });
ok(s.stany.get('0619').score === 0 && s.stany.get('0663').level === 'none' && s.stany.get('0663').score === 0.4,
  'włodawski zgasł — wraca na 0; Lublin po końcu alarmu zostaje z punktami poniżej progu');
ok(/updatePowStates\(state\?\.fusion\?\.powiaty, state\?\.fusion\?\.powiaty_pkt\);\s*\n\s*applyPodzialMapy\(\);/.test(app),
  'stan na żywo podaje mapie punkty poniżej progu');
ok(/if \(histMode\) updatePowStates\(powHistoria \|\| \{\}, powHistoriaPkt\);\s*\n\s*else updatePowStates\(state\?\.fusion\?\.powiaty, state\?\.fusion\?\.powiaty_pkt\);/.test(app),
  'po wczytaniu warstwy: historia z migawki (z jej punktami poniżej progu), na żywo ze stanu');

// Wygląd brył (user 23.11.2026: „dopiero mocne przybliżenie pozwala zauważyć różnicę”):
// 8 km na punkt i odcień jaśniejący z punktami. Korony na szczycie nie ma (rozjaśniała dachy).
// Od 17.12.2026 wysokość liczy wysBryly() (w 2D bryły są płaskie — test_bryly_2d.cjs).
ok(/const POW_M_NA_PKT = 8000;/.test(app) && /const pkt = \["coalesce", \["feature-state", "score"\], 0\];/.test(app)
   && /if \(id === "pow-extrude"\) return \["\*", pkt, POW_M_NA_PKT\];/.test(app),
  'wysokość powiatu 8 km na punkt (połowa skali województw)');
ok(/const POW_MAX_PKT = 5;/.test(app) && (app.match(/Math\.min\(Number\(p(?:\?\.score)?\) \|\| 0, POW_MAX_PKT\)/g) || []).length === 2,
  'maksimum bryły powiatu 5 pkt (40 km) — przy poziomie i poniżej progu');
ok(/"fill-extrusion-height": wysBryly\("pow-extrude"\),\s*\n\s*"fill-extrusion-base": 0,/.test(app) && !/pow-korona/.test(app),
  'bryła powiatu od ziemi do pełnej wysokości, bez dodatkowej warstwy na szczycie');
ok(/\["interpolate", \["linear"\], \["coalesce", \["feature-state", "score"\], 0\],\s*\n\s*0, (?:nowaMapa \? "#264377" : )?"#233252", 2\.5, (?:nowaMapa \? "#3d5fa3" : )?"#3a5288"\]/.test(app),
  'poniżej progu odcień jaśnieje z punktami (0 → jak dotąd #233252)');

console.log('\n3. Przełącznik podziału');
s = srodowisko({ podzial: null });
s.api.applyPodzialMapy();
{ // 28.11.2026: drugie wywołanie bez zmian niczego nie ustawia (każde ustawienie przerysowywało mapę)
  const s2 = srodowisko();
  s2.api.applyPodzialMapy();
  const po1 = { ...s2.wywolania };
  s2.api.applyPodzialMapy(); s2.api.applyPodzialMapy();
  ok(s2.wywolania.layout === po1.layout && s2.wywolania.filtr === po1.filtr && po1.layout > 0,
     `bez zmian: 0 ponownych ustawień widoczności i filtra (pierwsze: ${po1.layout} + ${po1.filtr})`);
}
{ // lekki tryb bez własnego wyboru: województwa; zapisany wybór „pow” wygrywa
  ok(srodowisko({ podzial: null, lekki: true }).api.podzialMapy() === 'woj', 'lekki tryb bez wyboru — województwa');
  ok(srodowisko({ podzial: 'pow', lekki: true }).api.podzialMapy() === 'pow', 'lekki tryb, wybór „Powiaty” — zostaje');
  ok(srodowisko({ podzial: null }).api.podzialMapy() === 'pow', 'zwykła przeglądarka bez wyboru — powiaty jak dotąd');
}
ok(s.api.podzialMapy() === 'pow' && s.widocznosc['pow-extrude'] === 'visible' && s.widocznosc['voiv-extrude'] === 'none',
  'domyślnie powiaty: bryły powiatów widoczne, województw ukryte');
s = srodowisko({ podzial: 'woj' });
s.api.applyPodzialMapy();
ok(s.widocznosc['pow-extrude'] === 'none' && s.widocznosc['pow-line'] === 'none' && s.widocznosc['voiv-extrude'] === 'visible',
  '„Województwa” — jak do 1.8.09');
s = srodowisko({ standalone: true });
s.api.applyPodzialMapy();
ok(s.widocznosc['voiv-extrude'] === 'visible' && !s.api.mapaPowiatow(), 'tryb wbudowany (bez serwera) — województwa');
s = srodowisko({ geo: false });
s.api.applyPodzialMapy();
ok(s.widocznosc['voiv-extrude'] === 'visible', 'plik granic się nie wczytał — województwa');
s = srodowisko({ isApp: true, moje: ['0663', '1862'] });
s.api.applyPodzialMapy();
ok(s.widocznosc['my-pow'] === 'visible' && s.widocznosc['my-voiv'] === 'none'
   && JSON.stringify(s.filtry['my-pow']) === JSON.stringify(['in', ['get', 't'], ['literal', ['0663', '1862']]]),
  'aplikacja z powiatami miejsc — obrys moich powiatów zamiast województwa');
s = srodowisko({ isApp: false });
s.api.applyPodzialMapy();
ok(s.widocznosc['my-pow'] === 'none' && s.widocznosc['my-voiv'] === 'visible', 'strona — obrys województwa jak dotąd');
// 3D (18.12.2026): obrys niesie taśma na dachu bryły, linie na ziemi znikają
s = srodowisko({ isApp: true, moje: ['0663'], is3d: true });
s.api.applyPodzialMapy();
ok(s.widocznosc['my-pow'] === 'none' && s.widocznosc['my-pow-glow'] === 'none' && s.widocznosc['moje-dach'] === 'visible',
  '3D, aplikacja z powiatami miejsc — obrys na dachu zamiast linii na ziemi');
s = srodowisko({ isApp: false, is3d: true });
s.api.applyPodzialMapy();
ok(s.widocznosc['my-voiv'] === 'none' && s.widocznosc['moje-dach'] === 'visible', '3D, strona — obrys województwa na dachach powiatów');
s = srodowisko({ isApp: true, moje: ['0663'] });
s.api.applyPodzialMapy();
ok(s.widocznosc['moje-dach'] === 'none', '2D — taśma na dachu ukryta');

console.log('\n4. Nazwy');
s = srodowisko();
ok(s.api.nazwaPowiatuMapy('0663') === 'Lublin', 'miasto na prawach powiatu: „Lublin”');
ok(s.api.nazwaPowiatuMapy('0610') === 'powiat łęczyński', 'powiat ziemski: „powiat łęczyński”');
s.UI.lang = 'en';
ok(s.api.nazwaPowiatuMapy('0610') === 'Łęczyński County', 'EN: „Łęczyński County” (z wielkiej litery)');
s.UI.lang = 'uk';
ok(s.api.nazwaPowiatuMapy('0610') === 'повіт łęczyński', 'UK: „повіт łęczyński” (nazwa własna po polsku, jak na mapie)');

console.log('\n5. Historia');
ok(/powHistoria = snap && Object\.prototype\.hasOwnProperty\.call\(snap, "powiaty"\) \? \(snap\.powiaty \|\| \{\}\) : null;/.test(app),
  'migawka bez pola `powiaty` → null (karta: brak zapisu), z polem → kolory z tamtej chwili');
// 28.11.2026 (user): w historii karta powiatu mówiła „brak alarmu” bez liczby — migawka
// niesie teraz `powiaty_pkt`; starsza (bez pola) → null, bez liczby jak dotąd
ok(/powHistoriaPkt = snap\?\.powiaty_pkt && typeof snap\.powiaty_pkt === "object" \? snap\.powiaty_pkt : null;\s*updatePowStates\(powHistoria \|\| \{\}, powHistoriaPkt\);/.test(app),
  'historia: bryły i kolory z poziomów ORAZ punktów poniżej progu z tamtej chwili');
{
  const s2 = srodowisko();
  s2.api.updatePowStates({ '0663': { level: 'elevated', score: 2.6 } }, { '0618': 2.0 });
  ok(s2.stany.get('0618').score === 2 && s2.stany.get('0618').level === 'none',
    'punkty z migawki (hrubieszowski 2,0 poniżej progu) podnoszą bryłę bez koloru alarmu');
}
ok(/const pktPonizej = histMode \? \(powHistoriaPkt\?\.\[terc\] \?\? null\) : state\?\.fusion\?\.powiaty_pkt\?\.\[terc\];/.test(app),
  'karta powiatu w historii podaje punkty poniżej progu z migawki');
ok(/powiaty: s\?\.fusion\?\.powiaty \|\| \{\}, powiaty_pkt: s\?\.fusion\?\.powiaty_pkt \|\| \{\}/.test(app),
  'migawki nagrywane w aplikacji też niosą powiaty i ich punkty (pola zawsze)');
ok(/histMode \? powHistoria : \(state\?\.fusion\?\.powiaty \|\| \{\}\)/.test(app), 'karta powiatu w historii czyta migawkę, nie stan na żywo');

console.log('\n5a. Wiersz „mój region”: który powiat (zgłoszenie usera 21.11.2026)');
{
  const od2 = app.indexOf('function wybierzPowiatBanera(');
  const do2 = app.indexOf('/* Powiaty miejsc z alarmami w kolejności miejsc');
  ok(od2 > 0 && do2 > od2, 'funkcja wyboru stoi w app.js');
  const wybierz = new Function(app.slice(od2, do2) + '\nreturn wybierzPowiatBanera;')();
  // kolejność miejsc usera: Dom (Lublin), …, piąte — biłgorajski; lista z TERYT posortowana
  const kolejnosc = ['0663', '1465', '1862', '1809', '0602', '0619', '2661', '1863'];
  const spokoj = ['0602', '0619', '0663', '1465', '1809', '1862', '1863', '2661'].map(t => ({ terc: t, level: 'none', score: 0 }));
  ok(wybierz(spokoj, kolejnosc).terc === '0663', 'spokój — powiat pierwszego miejsca (Lublin), nie pierwszy po TERYT (biłgorajski)');
  const ponizej = spokoj.map(p => p.terc === '0602' ? { ...p, score: 1.4 } : p);
  ok(wybierz(ponizej, kolejnosc).terc === '0663', 'punkty poniżej progu gdzie indziej nie zabierają wiersza pierwszemu miejscu');
  const zolty = spokoj.map(p => p.terc === '0602' ? { ...p, level: 'elevated', score: 2.4 } : p);
  ok(wybierz(zolty, kolejnosc).terc === '0602', 'żółty w biłgorajskim — wiersz pokazuje biłgorajski');
  const dwa = spokoj.map(p => p.terc === '1862' ? { ...p, level: 'high', score: 4.5 } : p.terc === '1809' ? { ...p, level: 'high', score: 6 } : p);
  ok(wybierz(dwa, kolejnosc).terc === '1809', 'dwa czerwone — ten z większą liczbą punktów');
  const remis = spokoj.map(p => ['1862', '1809'].includes(p.terc) ? { ...p, level: 'high', score: 5 } : p);
  ok(wybierz(remis, kolejnosc).terc === '1862', 'remis — wcześniejsze miejsce (Przemyśl przed lubaczowskim)');
  ok(wybierz(spokoj, []).terc === '0602', 'bez kolejności miejsc (granice niewczytane) — pierwszy z listy, bez błędu');
  ok(/b class="pow-nazwa">\$\{\s*esc\(wielkaPierwsza\(nazwaPowiatuMapy/.test(app), 'nazwa: „Powiat biłgorajski” (wielka tylko pierwsza litera)');
  ok(/#my-banner b\.pow-nazwa \{ text-transform: none; \}/.test(fs.readFileSync(path.join(ROOT, 'frontend', 'style.css'), 'utf8')),
    'styl wiersza nie robi „Powiat Biłgorajski”');
  // 28.11.2026: między punktami a „pkt” może stać próg powiatu („2,0/2,5 pkt”) — niżej osobno
  ok(/<span class="muted">\$\{pktTxt\(pkt\)\}(?:\$\{[^\n]*?\})? \$\{UI\.t\("pkt", "pts", "бал\."\)\}\$\{n > 1 \? ` · \$\{i \+ 1\}\/\$\{n\}` : ""\}/.test(app),
    'punkty zawsze (także 0 i poniżej progu, jak przy województwie), potem pozycja „2/8” (od 1.8.11)');
  { // user 28.11.2026: hrubieszowski 2,0 pkt „poniżej progu” obok żółtego województwa z 2,0 pkt
    // wyglądał na błąd — powiat ma żółty od 2,5. Pigułka, karta i panel podają ten próg.
    const cfg = fs.readFileSync(path.join(ROOT, 'backend', 'app', 'config.py'), 'utf8');
    const panel = fs.readFileSync(path.join(ROOT, 'frontend', 'panel-powiaty.js'), 'utf8');
    const zBackendu = +(cfg.match(/^POWIATY_PROG_ZOLTY = ([\d.]+)/m) || [])[1];
    const zApp = +(app.match(/^const POW_PROG_ZOLTY = ([\d.]+);/m) || [])[1];
    const zPanelu = +(panel.match(/const PROG = \{ elevated: ([\d.]+),/) || [])[1];
    ok(zBackendu > 0 && zApp === zBackendu && zPanelu === zBackendu,
      `próg żółtego powiatu ten sam w serwerze, app.js i panelu (${zBackendu} / ${zApp} / ${zPanelu})`);
    // 26.12.2026: powiaty przy granicy żółty od 2,0 (lista zgodna z serwerem: test_prog_powiatu_granica.py)
    const gBackend = +(cfg.match(/^POWIATY_PROG_ZOLTY_GRANICA = ([\d.]+)/m) || [])[1];
    const gApp = +(app.match(/^const POW_PROG_ZOLTY_GRANICA = ([\d.]+);/m) || [])[1];
    const gPanel = +(panel.match(/const PROG = \{[^}]*granica: ([\d.]+)/) || [])[1];
    ok(gBackend > 0 && gApp === gBackend && gPanel === gBackend,
      `próg przy granicy ten sam w serwerze, app.js i panelu (${gBackend} / ${gApp} / ${gPanel})`);
    // pigułka: próg tylko przy punktach poniżej progu (przy 0 i przy poziomie — bez niego)
    // próg może być stałą albo funkcją powiatu (od 26.12.2026 powProgZolty(terc))
    const fn0 = new Function('lvl', 'pkt', 'pktTxt', 'POW_PROG_ZOLTY', 'powProgZolty', 'biez',
      'return `' + (app.match(/<span class="muted">\$\{pktTxt\(pkt\)\}(\$\{[^\n]*?\}) \$\{UI\.t/) || [, ''])[1] + '`;');
    const prog = t => (t === '0604' ? 2.0 : 2.5);
    const fn = (lvl, pkt, pt, P, terc = '0663') => fn0(lvl, pkt, pt, P, prog, { terc });
    const pt = x => x.toFixed(1).replace('.', ',');
    ok(fn('none', 2, pt, 2.5) === '/2,5' && fn('none', 0, pt, 2.5) === '' && fn('elevated', 2.6, pt, 2.5) === '',
      'pigułka: „2,0/2,5 pkt” poniżej progu; bez progu przy 0 pkt i przy alarmie');
    ok(/powProgZolty\(biez\.terc\)/.test(app) ? fn('none', 1.8, pt, 2.5, '0604') === '/2,0' : true,
      'pigułka: powiat przy granicy pokazuje swój próg („1,8/2,0 pkt”)');
    const PR = String.raw`(?:POW_PROG_ZOLTY|powProgZolty\(terc\))`;
    ok(new RegExp(String.raw`const etykieta = lvl === "none"\s*\?\s*\(pkt > 0 \? UI\.t\(\x60poniżej progu powiatu \(\$\{pktTxt\(${PR}\)\}\)\x60, \x60below the county threshold \(\$\{pktTxt\(${PR}\)\}\)\x60,\s*\x60нижче порога повіту \(\$\{pktTxt\(${PR}\)\}\)\x60\)`).test(app),
      'karta powiatu: „poniżej progu powiatu (2,5)” w trzech językach');
    const PP = String.raw`(?:PROG\.elevated|progZolty\(p\.terc\))`;
    ok(new RegExp(String.raw`const poziomTxt = p => p\.level === "none"[\s\S]{0,300}?t3\(\x60poniżej progu \(\$\{pktTxt\(${PP}\)\}\)\x60, \x60below threshold \(\$\{pktTxt\(${PP}\)\}\)\x60,\s*\x60нижче порога \(\$\{pktTxt\(${PP}\)\}\)\x60\)`).test(panel),
      'panel „Twoje powiaty”: „poniżej progu (2,5)” w trzech językach');
  }
}

console.log('\n5d. Pigułka przewijana między powiatami miejsc (user 22.11.2026, do 1.8.11)');
{
  const od = app.indexOf('function wybierzPowiatBanera(');
  const doW = app.indexOf('function najwyzszyPowiatHistorii(');
  const od4 = app.indexOf('const POZIOMY_BANERA =');
  const do4 = app.indexOf('function rysujBanerPowiatu(');
  ok(od > 0 && doW > od && od4 > 0 && do4 > od4, 'funkcje pigułki stoją w app.js');
  const pb = new Function(app.slice(od, doW) + app.slice(od4, do4) + '\nreturn powiatyBanera;')();
  const kolejnosc = ['0663', '1465', '1862', '1809', '0602'];
  const spokoj = ['0602', '0663', '1465', '1809', '1862'].map(t => ({ terc: t, level: 'none', score: 0 }));
  let r = pb(spokoj, kolejnosc, null);
  ok(r.uloz.map(p => p.terc).join() === kolejnosc.join(), 'kolejność przewijania jak kolejność miejsc, nie po TERYT');
  ok(r.biez.terc === '0663' && !r.reczny, 'na start — powiat pierwszego miejsca');
  r = pb(spokoj, kolejnosc, { terc: '1809', maks: 0 });
  ok(r.biez.terc === '1809' && r.reczny, 'ręczny wybór trzyma się przy spokoju');
  const zolty = spokoj.map(p => p.terc === '0602' ? { ...p, level: 'elevated', score: 2.6 } : p);
  r = pb(zolty, kolejnosc, { terc: '1809', maks: 0 });
  ok(r.biez.terc === '0602' && !r.reczny, 'wzrost poziomu w moich powiatach — pigułka wraca do powiatu z alarmem');
  r = pb(zolty, kolejnosc, { terc: '1465', maks: 1 });
  ok(r.biez.terc === '1465' && r.reczny, 'przy trwającym żółtym można przejrzeć inne powiaty');
  r = pb(spokoj, kolejnosc, { terc: 'XXXX', maks: 0 });
  ok(r.biez.terc === '0663' && !r.reczny, 'wybrany powiat zniknął z listy (usunięte miejsce) — wybór domyślny');
  ok(/if \(!reczny\) banerPowWybor = null;\s*\n\s*else if \(maks < banerPowWybor\.maks\) banerPowWybor\.maks = maks;/.test(app),
    'po spadku poziomu następny wzrost znów przełącza na alarm');
  ok(/const j = \(uloz\.indexOf\(biez\) \+ d \+ uloz\.length\) % uloz\.length;/.test(app), 'przewijanie w pętli w obie strony');
  ok(/aria-label="\$\{et\}"/.test(app) && /"Poprzedni powiat", "Previous county", "Попередній повіт"/.test(app)
    && /"Następny powiat", "Next county", "Наступний повіт"/.test(app), 'strzałki to przyciski z opisem w trzech językach');
  ok(/b\.addEventListener\("touchend"[\s\S]{0,400}przesunBanerPowiatu\(dx < 0 \? 1 : -1\)/.test(app), 'przesunięcie palcem: w lewo następny, w prawo poprzedni');
  ok(/if \(Date\.now\(\) - banerPrzesuniety < 500\) return;/.test(app), 'gest nie otwiera przy okazji karty powiatu');
  ok(/const pkt = state\?\.fusion\?\.powiaty_pkt \|\| \{\};/.test(app) && /score: \+pkt\[t\] \|\| 0/.test(app),
    'powiaty bez poziomu biorą punkty z `powiaty_pkt` (serwer od 1.8.11)');
  ok(/const pktPonizej = histMode \? [^\n]*? : state\?\.fusion\?\.powiaty_pkt\?\.\[terc\];/.test(app), 'karta powiatu na żywo też pokazuje punkty poniżej progu');
  const css = fs.readFileSync(path.join(ROOT, 'frontend', 'style.css'), 'utf8');
  {
    // pole dotyku = przycisk + ::after z ujemnym inset (Apple HIG 44 pt; uwaga sesji iOS 22.11.2026)
    const w = +(css.match(/#my-banner \.ban-strz \{[^}]*width: (\d+)px;/) || [])[1];
    const h = +(css.match(/#my-banner \.ban-strz \{[^}]*height: (\d+)px;/) || [])[1];
    const ins = css.match(/#my-banner \.ban-strz::after \{[^}]*position: absolute; inset: -(\d+)px -(\d+)px;/);
    ok(/#my-banner \.ban-strz \{[^}]*position: relative;/.test(css) && ins && w + 2 * +ins[2] >= 44 && h + 2 * +ins[1] >= 44,
      `pole dotyku strzałki co najmniej 44×44 px (${w}+2·${ins?.[2]} × ${h}+2·${ins?.[1]})`);
  }
  ok(/prefers-reduced-motion: reduce\) \{ #my-banner \.ban-tresc \{ animation: none !important; \} \}/.test(css), 'bez animacji wjazdu przy ograniczonym ruchu');
}

console.log('\n5b. Start bez „mignięcia” województw (zgłoszenie usera 22.11.2026)');
{
  const pobranie = app.indexOf('const powGeoPobranie = fetch("assets/powiaty-mapa-v1.geojson');
  const mapaStart = app.indexOf('async function initMap(');
  ok(pobranie > 0 && pobranie < mapaStart, 'plik granic mapy pobierany przy starcie skryptu, przed tworzeniem mapy');
  ok(/const gj = await powGeoPobranie;/.test(app), 'warstwa korzysta z pobranego zawczasu pliku');
  const liniaWoj = app.indexOf('id: "voiv-line", type: "line", source: "voiv"');
  const wolanie = app.indexOf('dodajWarstwePowiatow();', liniaWoj);
  const gotowa = app.indexOf('mapReady = true;', liniaWoj);
  ok(liniaWoj > 0 && wolanie > liniaWoj && wolanie < gotowa, 'warstwa powiatów dokładana zaraz po liniach województw, przed mapReady');
  const gr = app.indexOf('wczytajGranicePowiatow().then(() => {\n  try { if (state && !histMode) renderPanel();');
  const odlozone = app.indexOf('setTimeout(async () => { await restoreAlertsOff(); await wczytajGranicePowiatow();');
  ok(gr > 0 && odlozone > gr, 'granice telefonu wczytywane od razu (nie po 2,5 s) i potem przerysowanie wiersza „mój region”');
}

console.log('\n5c. Historia w widoku powiatów (user 22.11.2026, do 1.8.11)');
{
  const od3 = app.indexOf('function najwyzszyPowiatHistorii(');
  const do3 = app.indexOf('/* Powiaty miejsc z alarmami w kolejności miejsc');
  ok(od3 > 0 && do3 > od3, 'funkcja wyboru powiatu do wiersza pod suwakiem stoi w app.js');
  const naj = new Function(app.slice(od3, do3) + '\nreturn najwyzszyPowiatHistorii;')();
  ok(naj({}) === null && naj(undefined) === null, 'brak powiatów z alarmem (albo migawka bez zapisu) — null, wiersz jak dotąd');
  ok(naj({ '0663': { level: 'none', score: 1.2 } }) === null, 'punkty poniżej progu to nie alarm');
  const r = naj({ '0610': { level: 'elevated', score: 3 }, '0604': { level: 'high', score: 5 }, '0663': { level: 'high', score: 6.5 } });
  ok(r.terc === '0663' && r.level === 'high' && r.wiecej === 2, 'najwyższy poziom, potem punkty; liczba pozostałych z alarmem');
  ok(/const powNaj = mapaPowiatow\(\) \? najwyzszyPowiatHistorii\(snap\?\.powiaty\) : null;/.test(app),
    'wiersz pod suwakiem bierze powiat tylko w widoku powiatów');
  ok(/\(powNaj\s*\n\s*\? `<b style/.test(app), 'gdy powiat miał alarm, wiersz zaczyna się od niego, inaczej województwo jak dotąd');
  ok(/histWoj = Object\.fromEntries\(ALL_VOIVS\.map\(v => \[v, \{ score: perVoiv\[v\] \|\| 0, level: poziomHist\(v, perVoiv\[v\] \|\| 0\) \}\]\)\);/.test(app),
    'historia zapamiętuje punkty i poziom województw z wybranej chwili');
  ok(/const vst = histMode \? \(histWoj\?\.\[woj\] \|\| null\) : state\?\.fusion\?\.voivodeships\?\.\[woj\];/.test(app),
    'karta powiatu w historii podaje województwo z tamtej chwili (punkty i poziom)');
}

console.log('\n6. Ustawienie i tłumaczenia');
ok(/<select id="set-podzial">\s*<option value="pow">Powiaty<\/option>\s*<option value="woj">Województwa<\/option>/.test(html),
  'Ustawienia → Mapa: „Powiaty” pierwsze (domyślne), „Województwa”');
ok(i18n.includes('["Counties", "Provinces"]') && i18n.includes('["Повіти", "Воєводства"]'), 'opcje po angielsku i ukraińsku');
ok(i18n.includes('"Map division"') && i18n.includes('"Поділ мапи"'), 'nagłówek po angielsku i ukraińsku');
ok(/map\.on\("click", "pow-extrude"/.test(app) && /function openPowCard\(terc[,)]/.test(app), 'dotknięcie powiatu otwiera jego kartę');
// 28.12.2026: w historii plakietka bierze powiaty z wybranej chwili (powiatyWHistorii), na żywo — powiatyWStanie
ok(/const powBaner = powiatyBanera_\(\);/.test(app) && /function powiatyBanera_\(\) \{ return histMode \? powiatyWHistorii\(\) : powiatyWStanie\(\); \}/.test(app)
  && /function powiatyWHistorii\(\) \{\s*if \(torTematow\(\) !== "pow" \|\| standalone \|\| !powHistoria\) return null;/.test(app),
  'wiersz „mój region” z powiatów moich miejsc (tor powiatów; w historii z wybranej chwili)');

if (bledy) { console.log(`\nBLEDY: ${bledy}`); process.exit(1); }
console.log('\nOK - mapa powiatów: granice, stan, przełącznik, nazwy, historia i tłumaczenia');
