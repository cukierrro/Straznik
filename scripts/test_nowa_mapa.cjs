// Nowy wygląd mapy, od 1.8.22 domyślny.
// Pilnuje: (1) włącza się sam, a ?mapa=stara i awaria oddają poprzedni wygląd, (2) reguł stanu znacznika, (3) kompletu
// plików, (4) że pełne bryły nie zakrywają spokojnych powiatów, (5) zabezpieczeń na awarię.
const fs = require('fs');
const path = require('path');
const FRONT = path.join(__dirname, '..', 'frontend');
const modul = fs.readFileSync(path.join(FRONT, 'nowa-mapa.js'), 'utf8');
const app = fs.readFileSync(path.join(FRONT, 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(FRONT, 'style.css'), 'utf8');
const html = fs.readFileSync(path.join(FRONT, 'index.html'), 'utf8');
let bledy = 0;
const ok = (w, o) => { console.log(w ? '  OK  ' : '  BŁĄD', o); if (!w) bledy++; };

function uruchom(search, fetchAtrapa) {
  const klasy = new Set(), pobrane = [];
  const win = {};
  const body = { classList: { add: (k) => klasy.add(k), remove: (k) => klasy.delete(k) } };
  const f = (u) => { pobrane.push(u); return fetchAtrapa ? fetchAtrapa(u) : Promise.reject(new Error('brak sieci')); };
  class Image { set src(u) { pobrane.push(u); queueMicrotask(() => this.onload?.()); } }
  new Function('window', 'location', 'document', 'fetch', 'Image', 'console', modul)(
    win, { search }, { body }, f, Image, { warn() {} });
  return { api: win.NowaMapa, klasy, pobrane };
}

(async () => {
  console.log('1. Przełącznik');
  const gradle = fs.readFileSync(path.join(__dirname, '..', 'android-app/android/app/build.gradle'), 'utf8');
  ok(/<body class="nowa-mapa">/.test(html) && /<link rel="stylesheet" href="nowe-ekrany\.css\?v=/.test(html.slice(0, html.indexOf('</head>'))),
    'klasa i arkusz są w stronie od początku — przy starcie nie miga poprzedni wygląd');
  ok(/if \(podglad\) \{\s*defaultConfig\.applicationIdSuffix "\.podglad"/.test(gradle) && /servicesJSON\.text && !podglad/.test(gradle),
    'aplikacja podglądowa: osobny identyfikator i bez Firebase');
  for (const q of ['', '?lekki=1', '?mapa=nowa']) ok(uruchom(q).api.wlaczona, `„${q || 'bez parametru'}” — włączona`);
  for (const q of ['?mapa=stara']) {
    const u = uruchom(q);
    ok(!u.api.wlaczona && !u.klasy.size && await u.api.wczytaj() === null && !u.pobrane.length,
      `„${q || 'bez parametru'}” — wyłączona, zero pobranych plików`);
  }
  const zla = uruchom('?mapa=nowa');
  ok(zla.api.wlaczona && zla.klasy.has('nowa-mapa'), '?mapa=nowa — włączona');
  ok(await zla.api.wczytaj() === null && !zla.klasy.has('nowa-mapa'), 'styl się nie wczytał → dotychczasowa mapa, klasa zdjęta');
  const pusty = uruchom('?mapa=nowa', async () => ({ ok: true, json: async () => ({ version: 8, layers: [] }) }));
  ok(await pusty.api.wczytaj() === null, 'niepełny styl → dotychczasowa mapa');

  console.log('2. Stan znacznika');
  const { opiszStan, kartaSamolotu } = zla.api;
  const s = (p, sam = false, hist = false) => opiszStan(p, sam, hist);
  const uav = { type: 'uav', heading: 90, age_min: 1 };
  ok(s(uav).stan === 'swiezy' && s(uav).znak === 'grot' && s(uav).kat === 90, 'świeży meldunek z kursem');
  ok(s({ ...uav, age_min: 9 }).stan === 'swiezy' && s({ ...uav, age_min: 10 }).stan === 'stary', 'stary od 10 minut');
  ok(s({ ...uav, age_min: null }).stan === 'swiezy', 'nieznany wiek nie robi z meldunku starego');
  ok(s({ ...uav, counted: true, age_min: 30 }).stan === 'punkty', 'liczony do punktów ma pierwszeństwo przed wiekiem');
  const co = (st, D, x = {}) => zla.api.ulozPlakietki({ ...st, ...x }, D).lista.map((p) => p.co).join('+');
  const oba = s({ ...uav, counted: true, apx: true, age_min: 30 });
  ok(co(oba, 32) === 'punkty+niepewny', 'liczy się + pozycja niepewna — obie plakietki; przy ≈ nie ma już zegara');
  ok(co(s({ ...uav, apx: true }), 32) === 'niepewny' && co(s({ ...uav, age_min: 30 }), 32) === 'stary' && co(s(uav), 32) === '',
    'sama niepewna, sam starszy, świeży bez plakietki');
  ok(co(oba, 25) === 'punkty' && co({ ...oba, znak: 'pytajnik' }, 25, { liczba: 3 }) === 'punkty+liczba', 'z daleka (25 px) zostają tylko „!” i liczba');
  const hist = s({ ...uav, counted: true, apx: true }, false, true);
  ok(hist.kolor === 'historia' && co(hist, 32) === 'punkty+niepewny', 'historia: fioletowy grot, a plakietki jak na żywo');
  ok(s({ ...uav, historicalOnly: 'true' }).kolor === 'historia', 'obiekt tylko z historii (wartość tekstowa z warstwy GL)');
  ok(s({ type: 'uav', heading: 0 }).znak === 'grot' && s({ type: 'uav', heading: 0 }).kat === 0, 'kurs 0° to prawdziwy kurs');
  ok(s({ type: 'uav', heading: 0, hdg_unknown: true }).znak === 'pytajnik', 'kurs nieznany → „?”');
  ok(s({ type: 'fpv', heading: null }).znak === '' && s({ type: 'unknown', heading: null }).znak === '', 'symetryczny FPV i romb nie dostają drugiego „?”');
  ok(s({ type: 'unknown', heading: 50 }).znak === 'grot' && s({ type: 'unknown', heading: 50 }).kat === 0 && s({ type: 'unknown', heading: 50 }).kurs === 50,
    'romb zostaje pionowo, kurs pokazuje sam grot');
  ok(s({ type: 'uav', nm_jet: true, heading: 1 }).typ === 'jet' && s({ type: 'cruise', nm_jet: true, heading: 1 }).typ === 'cruise',
    'ikona odrzutowego tylko dla drona');
  ok(s({ type: 'missile', heading: 1 }).typ === 'cruise' && s({ type: 'cosnowego', heading: 1 }).typ === 'unknown', 'rakieta bez podtypu i typ nieznany');
  ok(s({ heli: true, track: 10 }, true).typ === 'helicopter' && s({ track: 10, counted: true }, true).stan === 'swiezy',
    'samolot nigdy nie dostaje „!”');
  ok(s({ track: 10, niepewna: true }, true).stan === 'niepewny', 'samolot o niepewnej pozycji');
  ok(kartaSamolotu('E3TF') === 'modele/e3' && kartaSamolotu('SB39') === 'modele/sb39' && kartaSamolotu('C17') === 'modele/c17'
    && kartaSamolotu('XXXX') === 'aircraft' && kartaSamolotu('EC35', true) === 'helicopter' && kartaSamolotu('constructor') === 'aircraft',
    'ilustracja: model, a bez niego klasa maszyny');
  const klasa = zla.api.klasaSamolotu;
  ok(klasa('K35R') === 'tanker' && klasa('A332') === 'tanker' && klasa('RFAL') === 'fighter' && klasa('H64', true) === 'heli-attack'
    && klasa('H60', true) === 'helicopter', 'klasa maszyny z kodu typu');
  ok(klasa('', false, 'latający tankowiec') === 'tanker' && klasa(null, true, 'śmigłowiec szturmowy') === 'heli-attack'
    && klasa('ZZZZ', false, null) === 'aircraft' && klasa('ZZZZ', false, 'śmigłowiec szturmowy') === 'aircraft', 'bez kodu — klasa z roli, niczego nie zgadujemy');
  ok(s({ nm_klasa: 'awacs', track: 5 }, true).typ === 'awacs' && s({ nm_klasa: 'uav', track: 5 }, true).typ === 'aircraft', 'samolot nigdy nie dostaje ikony drona');

  console.log('2. Plakietki i grot — liczby ze specyfikacji projektu C');
  const R = (D, x) => zla.api.ulozPlakietki(x, D).R;
  for (const [x, kraj, region] of [[{}, 19, 22], [{ punkty: 1 }, 29, 33], [{ punkty: 1, liczba: 3 }, 29, 35], [{ punkty: 1, liczba: 12 }, 35, 41]])
    ok(R(25, x) === kraj && R(32, x) === region, `odległość grotu ${kraj}/${region} px (${JSON.stringify(x)})`);
  const pyt = (x) => zla.api.ulozPlakietki({ ...x, znak: 'pytajnik' }, 32).lista.find((p) => p.co === 'pytajnik').y;
  ok(pyt({}) === -25 && pyt({ liczba: 3 }) === -29, '„?” 25 px nad obiektem, 29 px nad grupą');
  let najblizej = 99, najmniejsza = 99;
  for (const D of [25, 28, 32, 42]) for (const punkty of [0, 1]) for (const niepewny of [0, 1]) for (const n of [0, 3, 12, 123]) {
    const { lista, R: r0 } = zla.api.ulozPlakietki({ punkty, niepewny, liczba: n, znak: 'grot' }, D);
    for (const p of lista) najmniejsza = Math.min(najmniejsza, p.h);
    for (let k = 0; k < 360; k++) {                 // narożniki obróconego grotu kontra każda plakietka
      const a = k * Math.PI / 180, cx = r0 * Math.sin(a), cy = -r0 * Math.cos(a);
      for (const [gx, gy] of [[-5.2, -4.5], [5.2, -4.5], [5.2, 4.5], [-5.2, 4.5], [0, 4.5]]) {
        const x = cx + gx * Math.cos(a) - gy * Math.sin(a), y = cy + gx * Math.sin(a) + gy * Math.cos(a);
        for (const p of lista) najblizej = Math.min(najblizej, Math.max(Math.abs(x - p.x) - p.w / 2, Math.abs(y - p.y) - p.h / 2));
      }
    }
  }
  ok(najblizej > 0, `grot nie wchodzi na plakietkę przy żadnym kursie (najbliżej ${najblizej.toFixed(1)} px)`);
  // 30.12.2026 (zgłoszenie usera): z daleka grot tuż przy sylwetce, nie za „!” — przy małych gęstych ikonach odsunięty
  // grot wyglądał jak samotna strzałka w pół drogi do sąsiedniego drona. Z bliska (D_REGION) bez zmian, jak wyżej.
  for (const x of [{ punkty: 1 }, { punkty: 1, liczba: 3 }, { punkty: 1, liczba: 12 }, { niepewny: 1, punkty: 1 }])
    ok(zla.api.ulozPlakietki(x, 25, { ciasny: true }).R === 19 && zla.api.ulozPlakietki(x, 32).R > 22,
      `z daleka grot 19 px od środka niezależnie od plakietek (${JSON.stringify(x)}), z bliska dalej omija plakietki`);
  ok(/ulozPlakietki\(\{[^)]*\}, tlo,\s*\{ ciasny: tlo === D_KRAJ \}\)/.test(modul), 'mapa: grot ciasny tylko przy widoku kraju (tło D_KRAJ)');
  const kolej = modul.indexOf('["nm-grot-", "nm_grot"'), kolejP = modul.indexOf('["nm-plak-", "nm_plak"');
  ok(kolej > 0 && kolejP > kolej, 'warstwa plakietek dodawana po warstwie grota — „!” leży nad grotem, gdy ten pod nim przechodzi');
  ok(najmniejsza >= 13, `plakietka na telefonie nie mniejsza niż 13 px (${najmniejsza})`);
  const wk = zla.api.wspolnyKurs;
  ok(Math.abs(wk([350, 10]) % 360) < 1e-6 || Math.abs(wk([350, 10]) - 360) < 1e-6, 'wspólny kurs grupy liczony przez północ');
  ok(wk([0, 90]) === null && wk([0, 180]) === null, 'grupa lecąca w różne strony — bez grotu');

  console.log('2a. Rozmiar przy oddalaniu');
  const r = zla.api.promienPrzy, srednica = (z) => 2 * r(z);
  let rosnie = true; for (let z = 3; z < 9; z += 0.25) if (!(r(z + 0.25) > r(z))) rosnie = false;
  ok(rosnie, 'znacznik maleje płynnie przy każdym oddaleniu, aż do widoku całego kraju');
  // 18.12.2026: przy 17 px user na telefonie prawie nie widział samolotów
  ok(srednica(4) >= 24 && srednica(4) <= 30 && srednica(3.25) >= 22, `z daleka mały, ale czytelny na telefonie (${srednica(4).toFixed(0)} px)`);
  // 27.12.2026 (user: przy największym oddaleniu obiekty zlewały się w plamę — „płynnie przeskalować”): poniżej
  // przybliżenia 3 (dalej niż Europa na telefonie) znacznik maleje dalej, płynnie, bez skoków przy żadnym kroku
  let maleje = true, skok = 0;
  for (let z = 1; z < 4; z += 0.25) { if (!(r(z + 0.25) > r(z))) maleje = false; skok = Math.max(skok, 2 * (r(z + 0.25) - r(z))); }
  // ścieśnianie: poniżej widoku startowego telefonu (3,2) znacznik maleje szybciej niż mapa (bok/2^z spada)
  const bokZ = (z) => 2 * r(z) / 1.1, wzgl = (z) => bokZ(z) / Math.pow(2, z);
  ok(wzgl(1) < wzgl(2) && wzgl(2) < wzgl(3) && wzgl(3) < wzgl(3.2), 'poniżej przybliżenia 3,2 znacznik maleje szybciej niż mapa — im dalej, tym mniej wystaje poza miejsce meldunku');
  ok(maleje && skok <= 5 && srednica(1) <= 5 && srednica(2) <= 10, `przy największym oddaleniu znacznik maleje płynnie (z1 ${srednica(1).toFixed(0)} px, z2 ${srednica(2).toFixed(0)} px, największy skok ${skok.toFixed(1)} px na 0,25)`);
  const skalaSam = new Function('return ' + modul.match(/const skalaSamolotu = ([^;]+);/)[1])();
  ok(skalaSam(3) === 1 && skalaSam(6) === 1 && Math.abs(skalaSam(9) - 0.8) < 1e-9 && skalaSam(7) < 1, 'samolot z daleka tak duży jak dron, dopiero z bliska mniejszy');

  console.log('2c. Przyciski mapy i objaśnienie znaków');
  ok(/body\.nowa-mapa #map-actions \{ bottom: calc\(var\(--tabbar-h\)/.test(css) && !/nm-karta-otwarta #map-actions/.test(css),
    'przyciski mapy stoją nad dolnym paskiem i nie przesuwa ich otwarta karta');
  ok(/--karta-dol: min\(calc\([^;]*var\(--nm-dok, 0px\)/.test(css) && /pilnujDoku\(\);/.test(modul), 'karta obiektu otwiera się nad przyciskami');
  ok((app.match(/nowaMapa\.znakiKarty\(/g) || []).length === 2 && (app.match(/nowaMapa\.kursNieznany\(/g) || []).length === 2,
    'karta drona i karta samolotu wyjaśniają „?” i pozostałe znaki');
  ok(/rysujSamZnak[\s\S]{0,700}rysujPlakietke\(g/.test(modul) && /obrazPlakietek[\s\S]{0,500}rysujPlakietke\(g, p, GESTOSC\)/.test(modul), 'znaki w karcie rysuje ten sam kod co mapę');
  ok(/rozdziel\(map, e\.features\?\.\[0\], "threats", kartaGrupy\)/.test(app) && /rozdziel\(map, e\.features\?\.\[0\], "adsb", kartaGrupy\)/.test(app),
    'dotknięcie liczby otwiera listę obiektów grupy');
  const kg = app.slice(app.indexOf('function kartaGrupy('), app.indexOf('function showCard('));
  ok(/distance_text/.test(kg) && /ageAgoText\(x\.age_min\)/.test(kg) && /przybliz\(\)/.test(kg) && /esc2\(String\(a\)\)/.test(kg),
    'karta grupy: odległość, wiek meldunku i przycisk rozdzielenia; dane zewnętrzne przez esc2');
  ok(/counted: punktyObiektu\(t\.id, sigs\)\.daje\.length > 0/.test(app), 'w historii „!” według punktów z tamtej chwili');
  ok(!/SAMOLOT|POSZYCIE/.test(modul) && /const k = Math\.max\(1, 0\.046875 \* bok\)/.test(modul),
    'ikony mają barwy z atlasu (bez przemalowania w locie), a wszystkie tę samą cienką obwódkę');
  ok(!/KRAZEK|OBWODKA/.test(modul), 'żadnego krążka ani obwódki wokół obiektów');
  ok(zla.api.bokPrzy(4) === 25 && zla.api.bokPrzy(9) >= 40 && r(12) === r(9), `sylwetka 25 px w widoku kraju, z bliska ${zla.api.bokPrzy(9)} px, dalej nie rośnie`);

  console.log('2b. Tłok przy oddaleniu');
  const ob = (tid, lon, lat, x = {}) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] },
    properties: { tid, nm_typ: 'shahed', nm_stan: 'swiezy', nm_ikona: 'x', nm_kat: 0, dist_km: 100, ...x } });
  const uloz = (fs, w = {}) => zla.api.ulozZnaczniki(fs, { zoom: 5, grupuj: true, wybrany: null, ...w }).features;
  const ilu = (fs) => fs.reduce((a, f) => a + (f.properties.nm_n || 1), 0);
  const rown = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const trzy = [ob('a', 25, 50), ob('b', 25.1, 50.05), ob('c', 25.05, 50.1)];
  ok(uloz(trzy).length === 1 && uloz(trzy)[0].properties.nm_n === 3, 'trzy takie same obok siebie → jedna ikona z liczbą 3');
  ok(uloz(trzy, { zoom: 7.5 }).length === 3 && !uloz(trzy, { zoom: 7.5 }).some((f) => f.properties.nm_n), 'po przybliżeniu rozłączone');
  ok(!uloz(trzy, { grupuj: false }).some((f) => f.properties.nm_n) && ilu(uloz(trzy, { grupuj: false })) === 3, 'wyłącznik grupowania');
  for (const [x, o] of [[{ nm_typ: 'uav' }, 'inny rodzaj'], [{ foreign: true }, 'obca maszyna'], [{ nm_pl: true }, 'obiekt nad Polską']])
    ok(!uloz([trzy[0], ob('d', 25.05, 50.02, x)]).some((f) => f.properties.nm_n), `${o} nie łączy się z resztą`);
  const zKursem = (a, b) => uloz([ob('a', 25, 50, { nm_znak: 'grot', nm_kurs: a }), ob('b', 25.05, 50.02, { nm_znak: 'grot', nm_kurs: b })])[0].properties;
  ok(zKursem(80, 100).nm_znak === 'grot' && Math.round(zKursem(80, 100).nm_kurs) === 90 && zKursem(0, 180).nm_znak === '',
    'grupa dostaje grot tylko przy wspólnym kierunku, a przy różnych nie udaje „kursu nieznanego”');
  // stany: pozycja 0 historia, 1 liczy się, 2 niepewna, 3 starszy, dalej k = kurs znany
  const st = (id, dx, stany, stan) => ob(id, 25 + dx, 50, { nm_stany: stany, nm_stan: stan, nm_znak: stany.endsWith('k') ? 'grot' : 'pytajnik', nm_kurs: 90 });
  const rozne = [st('a', 0, '0000k', 'swiezy'), st('b', 0.02, '0010k', 'niepewny')], blisko = [rozne[0], st('b', 0.002, '0010k', 'niepewny')];
  ok(uloz(rozne).length === 1 && uloz(rozne)[0].properties.nm_stany === '0000k' && uloz(rozne)[0].properties.nm_stan === 'swiezy',
    'z daleka grupa nie dzieli się według niewidocznych stanów i pokazuje tylko wspólne');
  // 23 px < odstęp < 31 px przy zoomie 5: takie same łączą się już z wyprzedzeniem, różne stoją osobno
  const obok = 0.6;
  ok(uloz([rozne[0], st('b', obok, '0000k', 'swiezy')]).length === 1 && uloz([rozne[0], st('p', obok, '0100k', 'punkty')]).every((f) => !f.properties.nm_n && !f.properties.nm_kropka),
    'póki jest miejsce na dwie ikony, liczony do punktów stoi osobno');
  const zlaczone = uloz(blisko, { zoom: 6.5 });
  ok(zlaczone.length === 1 && zlaczone[0].properties.nm_n === 2 && zlaczone[0].properties.nm_stany === '0000k', 'bez miejsca: ten sam rodzaj = jedna ikona z pełną liczbą i tylko wspólnymi znakami');
  // zgłoszenie usera 18.12.2026: ikona liczonego drona, obok sama „2”, a po przybliżeniu trzy drony
  const rowne = [st('p', 0, '0110-', 'punkty'), st('q', 0.15, '0010-', 'niepewny'), st('r', 0.3, '0010-', 'niepewny')];
  rowne[0].properties.counted = true;
  for (const zoom of [4, 5.2, 5.6]) {
    const u = uloz(rowne, { zoom }), p = u[0].properties;
    ok(u.length === 1 && p.nm_n === 3 && rown(JSON.parse(p.nm_ids).sort(), ['p', 'q', 'r']), `trzy drony przy Równem = jedna ikona z liczbą 3 (zoom ${zoom})`);
    ok(p.nm_stany[1] === '1' && p.nm_stan === 'punkty' && p.counted === true && rown(u[0].geometry.coordinates, [25, 50]),
      'liczony do punktów nie ginie w grupie: „!” zostaje, a ikona stoi w jego miejscu');
  }
  const wyb = uloz(rowne, { zoom: 5.2, wybrany: 'p' });
  ok(wyb.length === 2 && wyb.some((f) => f.properties.tid === 'p' && !f.properties.nm_n) && wyb.some((f) => f.properties.nm_n === 2 && f.properties.nm_kropka),
    'zaznaczony dron stoi sam, a pozostałe dwa są obok jako liczba');
  ok(/const t = "\+" \+ p\.nm_n, el =/.test(modul), 'liczba bez ikony ma plus, żeby nie wyglądała na licznik sąsiedniej ikony');
  ok(/licza && licza < l\.length/.test(modul), 'karta grupy podaje, ile obiektów z grupy liczy się do punktów');
  ok(!uloz(rowne, { zoom: 5.2, grupuj: false }).some((f) => f.properties.nm_n), 'wyłączone grupowanie: nic się nie łączy także przy braku miejsca');
  ok(uloz([rozne[0], st('c', 0.02, '0000-', 'swiezy')])[0].properties.nm_znak === '', 'część bez kursu — bez grotu i bez „?”');
  const dwie = uloz([...trzy, ...['x', 'y'].map((i, n) => ob(i, 25.1 + n / 100, 50.06, { nm_typ: 'kab' }))]);
  ok(ilu(dwie) === 5 && dwie.filter((f) => f.properties.nm_kropka && f.properties.nm_n === 2).length === 1, 'grupa bez miejsca = sama liczba, nic nie ginie');
  ok(/KRYCIE = \["step", \["coalesce", \["get", "age_min"\], 0\], 1, STARY_OD_MIN, 0\.6, 20, 0\.35\]/.test(modul)
    && /for \(const w of \["", "nm-grot-", "nm-plak-"\]\)\s*farba\(w \+ id, "icon-opacity"/.test(modul), 'stary meldunek blednie razem z grotem i plakietkami (od 10 i od 20 min)');
  ok(uloz(trzy.map((f, i) => ({ ...f, properties: { ...f.properties, age_min: [25, 4, 12][i] } })))[0].properties.age_min === 4, 'grupa jest tak wyraźna jak jej najświeższy meldunek');
  ok(rown(JSON.parse(uloz(trzy)[0].properties.nm_ids), ['a', 'b', 'c']), 'grupa pamięta swoje obiekty — karta pokazuje każdy z nich');
  ok(!uloz(trzy, { wybrany: 'b' }).some((f) => f.properties.tid === 'b' && (f.properties.nm_n || f.properties.nm_kropka))
    && uloz(trzy, { wybrany: 'b' }).some((f) => f.properties.tid === 'b'), 'zaznaczony obiekt zostaje osobno i z ikoną');
  const para = uloz([ob('a', 25, 50), ob('p', 25.1, 50, { nm_typ: 'cruise', nm_stan: 'punkty' })]);
  ok(para.find((f) => f.properties.tid === 'a').properties.nm_kropka && !para.find((f) => f.properties.tid === 'p').properties.nm_kropka,
    'przy kolizji ikoną zostaje obiekt liczony do punktów, drugi jest kropką');
  ok(rown(para.find((f) => f.properties.tid === 'a').geometry.coordinates, [25, 50]), 'kropka stoi w prawdziwym miejscu — nic nie jest rozsuwane');
  const wJednym = uloz(['uav', 'cruise', 'kab', 'recon'].map((t, i) => ob('m' + i, 25, 50, { nm_typ: t, nm_stan: i ? 'swiezy' : 'punkty' })));
  ok(rown(wJednym.map((f) => f.properties.nm_rog || 0).sort(), [0, 1, 2, 3])
    && !uloz([ob('a', 25, 50), ob('p', 25.4, 50, { nm_typ: 'cruise', nm_stan: 'punkty' })]).some((f) => f.properties.nm_rog),
    'kilka obiektów w tym samym punkcie: kropki przy brzegu ikony, każda w innym rogu, żadna jej nie zasłania');
  // fala losowa (stałe ziarno): nic nie ginie, a ikony pojedynczych obiektów nie zachodzą na siebie
  let z0 = 7; const los = () => (z0 = (z0 * 16807) % 2147483647) / 2147483647;
  const T = ['uav', 'shahed', 'cruise', 'recon'], S = ['swiezy', 'punkty', 'stary', 'niepewny'];
  const fala = Array.from({ length: 150 }, (_, i) => ob('f' + i, 23 + 6 * los(), 48 + 4 * los(), { nm_typ: T[i % 4], nm_stan: S[(i >> 2) % 4] }));
  const kopia = JSON.stringify(fala);
  let calosc = true, kolizje = 0, powtorne = true;
  for (let z = 3.5; z < 7.5; z += 0.5) {
    const u = uloz(fala, { zoom: z });
    if (ilu(u) !== 150) calosc = false;
    if (!rown(u, uloz([...fala].reverse(), { zoom: z }))) powtorne = false;
    const px = ([lon, lat]) => [512 * 2 ** z * lon / 360, -512 * 2 ** z * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI)];
    const ik = u.filter((f) => !f.properties.nm_kropka).map((f) => px(f.geometry.coordinates));
    ik.forEach((a, i) => ik.slice(i + 1).forEach((b) => { if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.84 * 2 * r(z)) kolizje++; }));
  }
  {
    // 21.12.2026: „+2” wchodziło pod liczbę sąsiedniej ikony
    const ROGI = JSON.parse(modul.match(/const ROGI = (\[\[[^;]*\]\]);/)[1]), z = 5, px = ([lon, lat]) => [512 * 2 ** z * lon / 360, -512 * 2 ** z * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI)];
    const u = uloz(fala.slice(0, 40), { zoom: z }), D = zla.api.bokPrzy(z);
    const pola = u.filter((f) => f.properties.nm_kropka || f.properties.nm_n > 1).map((f) => { const p = px(f.geometry.coordinates), q = f.properties, c = 3.5 * String(q.nm_n || 1).length;
      const o = q.nm_kropka ? ROGI[q.nm_rog || 0] : [0.4 * D, -0.4 * D]; return [p[0] + o[0], p[1] + o[1], q.nm_kropka ? (q.nm_n ? 9 + c : 5) : 4 + c, q.nm_kropka && !q.nm_n ? 5 : 8]; });
    let nad = 0; pola.forEach((a, i) => pola.slice(i + 1).forEach((b) => { if (Math.abs(a[0] - b[0]) < a[2] + b[2] - 1 && Math.abs(a[1] - b[1]) < a[3] + b[3] - 1) nad++; }));
    const wLewo = u.filter((f) => f.properties.nm_kropka && !f.properties.nm_pl && ROGI[f.properties.nm_rog || 0][0] < -14).length;
    ok(wLewo === 0, `znaki spoza Polski odsuwają się najpierw na wschód, nie na Polskę (w lewo: ${wLewo})`);
    ok(nad <= 2, `liczby i kropki grup nie nakładają się na siebie (${nad} par z ${pola.length} znaków)`);
  }
  ok(calosc, 'fala 150 obiektów: przy każdym przybliżeniu ikony, liczby i kropki dają razem 150');
  ok(kolizje === 0, 'ikony — także grup — nie zachodzą na siebie');
  ok(powtorne, 'układ nie zależy od kolejności danych (nic nie skacze między stanami)');
  ok(JSON.stringify(fala) === kopia, 'surowe obiekty nietknięte');

  console.log('2c. Grupowanie wyłączone: każdy obiekt osobną ikoną');
  const osob = (fs, w = {}) => zla.api.ulozOsobno(fs, { zoom: 5, wybrany: null, ...w }).features;
  const pxz = (z) => ([lon, lat]) => [512 * 2 ** z * lon / 360, -512 * 2 ** z * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI)];
  const odstep = (a, b, z) => Math.hypot(...[0, 1].map((i) => pxz(z)(a.geometry.coordinates)[i] - pxz(z)(b.geometry.coordinates)[i]));
  const skali = (f) => f.properties.nm_sk || 1;
  for (const z of [3.5, 4.2, 5, 6, 7, 9, 12]) {
    const u = osob(fala, { zoom: z }), rozm = new Set(u.map(skali)), sk = skali(u[0]);
    ok(u.length === 150 && !u.some((f) => f.properties.nm_n || f.properties.nm_kropka), `zoom ${z}: 150 obiektów = 150 ikon, bez kropek i liczb`);
    // 26.12.2026 (decyzja usera): bez grupowania pełny rozmiar zawsze, nakładanie dozwolone — do tego jest „grupuj”
    ok(rozm.size === 1 && sk === 1, `zoom ${z}: wszystkie ikony tej samej, pełnej wielkości (${Math.round(sk * zla.api.bokPrzy(z))} px)`);
    // przesunięty może być tylko obiekt zgłoszony „w tym samym punkcie” — od 29.12.2026 najwyżej 0,3 km W TERENIE
    // od innego (dotąd < 3 px na ekranie, co z daleka znaczyło ponad 100 km) — stoi wtedy w pierścieniu
    const zrodlo = (f) => fala.find((g) => g.properties.tid === f.properties.tid);
    const przesuniete = u.filter((f) => !rown(f.geometry.coordinates, zrodlo(f).geometry.coordinates));
    const kmMiedzy = (a, b) => Math.hypot((a.geometry.coordinates[0] - b.geometry.coordinates[0]) * 111.32 * Math.cos(a.geometry.coordinates[1] * Math.PI / 180),
      (a.geometry.coordinates[1] - b.geometry.coordinates[1]) * 110.57);
    const bezPowodu = przesuniete.filter((f) => !fala.some((g) => g !== zrodlo(f) && kmMiedzy(g, zrodlo(f)) <= 0.3));
    ok(bezPowodu.length === 0, `zoom ${z}: tłok nie przesuwa obiektów — tylko te z tego samego punktu stoją w pierścieniu (${przesuniete.length})`);
    ok(rown(u, osob([...fala].reverse(), { zoom: z })), `zoom ${z}: układ nie zależy od kolejności danych`);
  }
  {
    const para = [...Array(12)].map((_, i) => ob('s' + i, 20 + i * 2, 50)).concat(ob('t', 20.2, 50));
    ok(osob(para).every((f) => !f.properties.nm_sk), 'jedna ciasna para nie zmniejsza ikon na całej mapie');
    const samoloty = [...Array(8)].map((_, i) => ({ ...ob('x', 25 + i * 0.01, 50), properties: { hex: 'h' + i, nm_typ: 'jet' } }));
    ok(osob(samoloty, { zoom: 5, skala: 0.9 }).every((f) => !f.properties.nm_sk) && osob(trzy, { zoom: 5 }).every((f) => !f.properties.nm_sk),
      'samoloty i drony w ciasnocie — ta sama, pełna miara (bez zmniejszania)');
    ok(/nm_b: D_REGION \/ tlo \/ Math\.sqrt\(sk\)/.test(modul), 'znaczniki maleją wolniej niż ikona, żeby dało się je odczytać');
  }
  ok(osob([trzy[0], ob('d', 40, 50)]).every((f) => !f.properties.nm_sk), 'gdzie jest luźno, ikony mają pełny rozmiar');
  {
    // 26.12.2026 (decyzja usera): „?”, „≈” i zegar dopiero od przybliżenia 7 — przy pełnym rozmiarze gęsta fala
    // zamieniała się w las znaczków; „!”, liczba i grot zostają zawsze
    const ZN = Number(modul.match(/const ZNACZKI_OD = ([\d.]+);/)?.[1]);
    ok(ZN === 7 && /const tlo = zoom >= ZNACZKI_OD && /.test(modul) && /ubierz\(map, f, bokPrzy\(w\.zoom\) \* skala, w\.zoom\)/.test(modul),
      'znaczki „?”, „≈” i zegar dopiero od przybliżenia 7 (próg w ubierz, dostaje bieżący zoom)');
    const D_KRAJ = Number(modul.match(/D_KRAJ = (\d+)/)[1]);
    const male = zla.api.ulozPlakietki({ punkty: true, niepewny: true, stary: true, liczba: 3, znak: 'pytajnik' }, D_KRAJ).lista.map((p) => p.co);
    ok(male.includes('punkty') && male.includes('liczba') && !male.some((c) => ['pytajnik', 'niepewny', 'stary'].includes(c)),
      `poniżej progu zostają „!” i liczba, bez „?”, „≈” i zegara (${male.join(', ')})`);
    const pelne = zla.api.ulozPlakietki({ punkty: true, niepewny: true, liczba: 3, znak: 'pytajnik' }, Number(modul.match(/D_REGION = (\d+)/)[1])).lista.map((p) => p.co);
    ok(['punkty', 'niepewny', 'liczba', 'pytajnik'].every((c) => pelne.includes(c)), 'od progu wszystkie znaczki wracają');
    const niewidoczne = uloz([st('a', 0, '0000k', 'swiezy'), st('b', 0.002, '0010k', 'niepewny')], { zoom: 6.5 });
    ok(niewidoczne.length === 1 && niewidoczne[0].properties.nm_n === 2,
      'z grupowaniem przy 6,5 grupa nie dzieli się według „≈”, którego jeszcze nie widać');
  }
  ok(rown(osob(trzy, { zoom: 5.5 }).map((f) => f.geometry.coordinates), trzy.map((f) => f.geometry.coordinates)), 'obiekty z różnych miejsc nie są przesuwane');
  ok(osob(trzy, { wybrany: 'b' }).find((f) => f.properties.tid === 'b').properties.nm_sk === undefined, 'zaznaczony obiekt ma pełny rozmiar');
  const miasto = Array.from({ length: 20 }, (_, i) => ob('m' + String(i).padStart(2, '0'), 25, 50));
  for (const z of [4, 6, 8]) for (const bearing of [0, 70]) {
    const u = osob(miasto, { zoom: z, bearing });
    let nakryte = 0;
    u.forEach((a, i) => u.slice(i + 1).forEach((b) => { if (odstep(a, b, z) < 1.8 * r(z) * skali(a)) nakryte++; }));
    ok(nakryte === 0, `20 obiektów w jednym punkcie: każdy widać osobno (zoom ${z}, obrót ${bearing}°)`);
  }
  {
    // 29.12.2026 (zgłoszenie usera): przy oddaleniu obiekty skakały, bo „ten sam punkt” zależał od przybliżenia
    const blisko = [...Array(6)].map((_, i) => ob('b' + i, 30 + i * 0.03, 49 + i * 0.02));   // co ~2–3 km
    for (const z of [1, 1.5, 2, 3, 4]) ok(rown(osob(blisko, { zoom: z }).map((f) => f.geometry.coordinates), blisko.map((f) => f.geometry.coordinates)),
      `zoom ${z}: obiekty 2–3 km od siebie stoją w swoich miejscach (nie trafiają do pierścienia)`);
    const kowel = [...Array(10)].map((_, i) => ob('k' + i, 24.70077, 51.21548));
    const zbiorPrzes = (z) => osob(kowel.concat(blisko), { zoom: z }).filter((f) => !rown(f.geometry.coordinates, [24.70077, 51.21548])
      && f.properties.tid.startsWith('k')).map((f) => f.properties.tid).sort().join();
    ok([1, 2, 3, 4, 6, 8].every((z) => zbiorPrzes(z) === zbiorPrzes(5)), 'skład pierścienia nie zależy od przybliżenia');
    // przeskok między dwoma przeliczeniami co 0,05 przybliżenia (krok przy pierścieniu): najwyżej 4 px
    let skok = 0;
    for (let z = 3; z <= 8.5; z += 0.05) {
      const a = osob(kowel, { zoom: z }), b = osob(kowel, { zoom: z + 0.05 }), P = pxz(z + 0.05);
      a.forEach((f, i) => { const p = P(f.geometry.coordinates), q = P(b[i].geometry.coordinates); skok = Math.max(skok, Math.hypot(p[0] - q[0], p[1] - q[1])); });
    }
    ok(skok <= 4, `pierścień 10 obiektów w jednym punkcie: przeskok między przeliczeniami ≤ 4 px (${skok.toFixed(1)})`);
    ok(/const krokZoomu = \(\) => \(saPierscienie && !grupuj \? 20 : 4\);/.test(modul) && /Math\.floor\(map\.getZoom\(\) \* krokZoomu\(\)\) \/ krokZoomu\(\)/.test(modul),
      'układ z pierścieniem przeliczany co 0,05 przybliżenia, bez niego co 0,25');
    ok(osob(kowel, { zoom: 5 }).length === 10 && zla.api.ulozOsobno(kowel, { zoom: 5 }).pierscien === true
      && zla.api.ulozOsobno(blisko, { zoom: 2 }).pierscien === false, 'układ zgłasza, czy stoi w nim pierścień');
  }
  ok(JSON.stringify(fala) === kopia, 'surowe obiekty nadal nietknięte');
  ok(/grupuj = false, widok/.test(modul) && /getItem\("straznik_grupy_nm"\) === "1"/.test(modul), 'grupowanie jest domyślnie wyłączone, a wybór zostaje zapamiętany');

  console.log('2d. Puls „!”');
  {
    const a = app.indexOf('const PULS_CO_MS'), kod = app.slice(a, app.indexOf('const SPOKOJNY_RUCH = ', a));
    const puls = (x = {}) => {
      const ust = []; const o = { hidden: false, histMode: false, ile: 1, ruch: false, lekki: false, jedzie: false, ...x };
      const f = new Function('map', 'mapReady', 'document', 'histMode', 'countedTracks', 'SPOKOJNY_RUCH', 'LEKKI', 'nowaMapa',
        'let pulseOff = false, lastPulse = -100;' + kod + 'return pulsWykrzyknika;')({ getLayer: () => ({}), getZoom: () => 6, isMoving: () => o.jedzie,
        setPaintProperty: (id, k, v) => ust.push([k, v]) }, true, { hidden: o.hidden }, o.histMode, { size: o.ile }, o.ruch, o.lekki, { bokPrzy: () => 32 });
      for (let t = 0; t < 8000; t += 16) f(t);
      return ust;
    };
    const u = puls(), widac = u.filter(([k, v]) => k === 'icon-opacity' && v > 0).length;
    ok(widac > 30 && widac <= 50, `jedno uderzenie co 4 s: ${widac} klatek z 500 w 8 s — mapa nie przerysowuje się bez przerwy`);
    ok(u[u.length - 1][0] === 'icon-opacity' && u[u.length - 1][1] === 0, 'między uderzeniami poświata zgaszona');
    for (const [x, opis] of [[{ histMode: true }, 'historia'], [{ hidden: true }, 'aplikacja w tle'], [{ ile: 0 }, 'nic się nie liczy'], [{ ruch: true }, '„ogranicz ruch”'],
      [{ lekki: true }, 'lekki tryb'], [{ jedzie: true }, 'przesuwanie mapy']])
      ok(puls(x).length === 1, `${opis}: bez pulsu i bez przerysowywania`);
  }

  console.log('3. Pliki');
  const kat = path.join(FRONT, 'assets', 'nowa-mapa');
  const styl = JSON.parse(fs.readFileSync(path.join(kat, 'styl.json'), 'utf8'));
  const idy = styl.layers.map((l) => l.id);
  ok(idy.includes('mp-woods') && idy.includes('place_state') && styl.metadata['straznik:country-colors'].POL, 'styl: kotwica, nazwy regionów, kolory państw');
  ok(idy.indexOf('place_state') < idy.indexOf('mp-main-cities'), 'nazwy regionów ustępują nazwom miast');
  // Szybkość w 2D (19.12.2026, uwaga czytelnika ze słabym telefonem): klatka w 1.8.22 rysowała się o 30–70% dłużej niż w 1.8.21
  const warstwa = (id) => styl.layers.find((l) => l.id === id);
  {
    // 21.12.2026 (user): nazwa państwa ma się mieścić w jego granicach, a odległe państwa nie mogą przyciągać wzroku
    const k = warstwa('mp-country-names'), t = JSON.stringify(k.layout['text-size']);
    ok(/"min"/.test(t) && /iso_a2/.test(t) && /"length"/.test(t) && /"zoom"/.test(JSON.stringify(k.filter)), 'nazwa państwa dopasowana do jego szerokości; gdy się nie mieści, nie jest pokazywana');
    ok(k.paint['text-opacity'][3] > k.paint['text-opacity'][4], 'nazwy odległych państw bledsze');
    ok(['mp-main-cities', 'mp-cities'].every((id) => /"within"/.test(JSON.stringify(warstwa(id).paint['text-opacity']))), 'miasta poza obszarem Strażnika bledsze');
  }
  ok(['mp-woods', 'mp-urban'].every((id) => warstwa(id).paint['fill-antialias'] === false), 'lasy i zabudowa bez wygładzania brzegów (połowa kosztu tych warstw)');
  ok(styl.layers.filter((l) => l.type === 'line').every((l) => l.layout['line-join'] !== 'round' && l.layout['line-cap'] !== 'round'), 'linie tła bez zaokrąglanych łączeń');
  ok(/id: dotyk, type: "fill"[^\n]*"fill-opacity": 0 \}/.test(app), 'warstwa dotyku ma krycie dokładnie 0 — mapa jej nie rysuje');
  ok(['kraje-alert', 'rejony-alert-fill'].every((id) => new RegExp(`id: "${id}", type: "fill"[^}]*?"fill-antialias": false`).test(app.replace(/\r/g, ''))), 'wypełnienia alarmów bez drugiego rysowania brzegu');
  // Obrysy na dachach przy oddalonej mapie (19.12.2026: zlewały się w jasną plamę na pół Polski)
  {
    const kod = app.replace(/\r/g, ''), kawalek = (od, do_) => kod.slice(kod.indexOf(od), kod.indexOf(do_, kod.indexOf(od)));
    const licz = (nowa, dpr) => new Function('nowaMapa', 'window', kawalek('const OBRYS_DACH_PX', 'const OBRYS_DACH_M') + kod.match(/const DACH_GRANICA_PX = [^\n]*/)[0] + '\n'
      + kawalek('const DACH_Z_PELNY', 'let krawedziePamiec') + '; return { dachGranicaPx, obrysDachPx, obrysLinia, obrysPoswiata };')(nowa, { devicePixelRatio: dpr });
    const { dachGranicaPx: px, obrysDachPx: moje, obrysLinia } = licz(true, 2.6);
    ok(px(7.5) === 1 && px(9) === 1 && moje(7.5) === 1.7 && moje(9) === 1.7, 'obrysy z bliska: pełna grubość');
    ok(px(4) < 0.5 && px(5.4) > px(4) && px(6.2) > px(5.4) && px(6.2) < 1, 'granice powiatów z punktami przy oddaleniu: cieńsze, płynnie');
    ok(moje(4) <= 0.7 && moje(5.4) > moje(4) && moje(6.2) < 1.2 && moje(6.2) > px(6.2) && moje(4) > px(4), 'moje miejsca przy oddaleniu: cieńsze, ale nadal grubsze od granic obok');
    ok(licz(true, 1).dachGranicaPx(4) === 1, 'na zwykłym monitorze obrys nie schodzi poniżej piksela');
    ok(obrysLinia()[0] === 'interpolate' && licz(false, 2.6).obrysLinia() === 2 && licz(false, 2.6).obrysPoswiata() === 6 && licz(false, 2.6).obrysDachPx(4) === 1.7,
      'klasyczny wygląd: obrys moich miejsc bez zmian');
    ok(/addSource\("dach-granice", \{ type: "geojson", data: emptyFC\(\), tolerance: 0\.05 \}\)/.test(kod), 'cienkich obrysów mapa nie upraszcza (inaczej znikają)');
  }
  const zrodla = Object.values(styl.sources).map((z) => z.url || z.tiles?.[0]);
  ok(zrodla.every((u) => u.startsWith('https://tiles.openfreemap.org/')) && styl.glyphs.startsWith('https://tiles.openfreemap.org/'),
    'kafelki i czcionki wyłącznie z OpenFreeMap, jak dotąd');
  ok(!/https?:\/\//.test(modul), 'moduł nie zna żadnych zewnętrznych adresów');
  const ikony = modul.match(/const IKONY = \[([\s\S]*?)\]/)[1].match(/"([\w-]+)"/g).map((x) => x.slice(1, -1));
  ok(ikony.length === 26 && ikony.every((k) => fs.existsSync(path.join(kat, 'karty', k + '.webp'))), 'ilustracja dla każdej ikony i klasy');
  const kody = modul.match(/const MODEL = \{([\s\S]*?)\};/)[1].match(/\b([A-Z0-9]+):/g).map((x) => x.slice(0, -1));
  ok(kody.length > 24 && kody.every((k) => fs.existsSync(path.join(kat, 'karty', kartaSamolotu(k) + '.webp'))), `ilustracja każdego modelu (${kody.length} kodów)`);
  JSON.parse(fs.readFileSync(path.join(kat, 'kraje-tlo.geojson'), 'utf8'));
  ok(html.indexOf('nowa-mapa.js') > 0 && html.indexOf('nowa-mapa.js') < html.indexOf('<script src="app.js'), 'moduł wczytany przed app.js');

  console.log('4. Pełne bryły');
  const i = app.indexOf('function tylkoBrylyZPunktami()'), cialo = app.slice(i, app.indexOf('\n}', i) + 2);
  const filtry = {}; let ustawien = 0;
  const map = { getLayer: () => ({}), getFilter: (id) => filtry[id], setFilter: (id, f) => { filtry[id] = f; ustawien++; } };
  const pow = new Map([['0603', '5|high'], ['0601', '1.2|none'], ['0602', '0|none']]);
  const voiv = new Map([['lubelskie', '{"score":3}'], ['opolskie', '{"score":0}']]);
  const bryly = (nowa) => new Function('map', 'nowaMapa', 'mapReady', 'powStanyMapy', 'stanyMapy', cialo + ';tylkoBrylyZPunktami();')(map, nowa, true, pow, { voiv });
  bryly(null); ok(ustawien === 0, 'dotychczasowy wygląd: filtrów nie ruszamy');
  bryly({}); bryly({});
  ok(JSON.stringify(filtry['pow-extrude'][2][1]) === '["0601","0603"]' && JSON.stringify(filtry['voiv-extrude'][2][1]) === '["lubelskie"]',
    'bryły tylko tam, gdzie są punkty — spokojne nie zakrywają mapy');
  ok(ustawien === 2, 'bez zmian — filtr nie ustawiany ponownie');
  ok(/dodajPoleDotyku\("pow"/.test(app) && /dodajPoleDotyku\("voiv"/.test(app), 'spokojny powiat i województwo nadal da się dotknąć');

  console.log('4a. Licznik obiektów');
  ok(['lk-drony', 'lk-rakiety', 'lk-o-drony', 'lk-o-rakiety'].every((id) => modul.includes(`"${id}"`) && html.includes(`id="${id}"`)),
    'nowe sylwetki w liczniku u góry i w jego oknie');
  ok((html.match(/class="lk-ikona/g) || []).length === 4 && /ikonyLicznika\(\)/.test(app), 'cztery ikony licznika do podmiany, żadna pominięta');
  const podzial = app.slice(app.indexOf('function wypelnijOknoLicznika()'), app.indexOf('const oknoLicznika'));
  ok(['uav', 'jet', 'recon', 'cruise', 'ballistic', 'kab'].every((t) => new RegExp(`(false|true), "${t}"\\]`).test(podzial)), 'ikona przy każdym wierszu podziału');

  console.log('5. Zakres zmian');
  // sekcja nowego wyglądu kończy się na pierwszym nagłówku „/* ── …” bez „nowa-mapa” (np. telefon poziomo w historii
  // z 26.12.2026 — ten dotyczy OBU wyglądów i ma własny test, test_historia_poziomo.cjs)
  const odNowej = css.slice(css.indexOf('Nowy wygląd mapy — wersja testowa'));
  const naglowki = [...odNowej.matchAll(/\n\/\* ── ([^\n]*)/g)].filter((m) => !/nowa-mapa/.test(m[1]));
  const blok = naglowki.length ? odNowej.slice(0, naglowki[0].index) : odNowej;
  const reguly = blok.slice(blok.indexOf('*/') + 2).replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{/g, '').match(/[^{}]+(?=\{)/g).map((r) => r.trim()).filter(Boolean);
  ok(reguly.length > 10 && reguly.every((r) => r.split(',').every((x) => /nowa-mapa|nm-/.test(x))), `style tylko dla nowego wyglądu (${reguly.length} reguł)`);
  ok(/SB39: "myśliwiec \(Gripen\)"/.test(app) && /E737: "wczesne ostrzeganie/.test(app), 'Gripen i Wedgetail mają rolę pod kodami z danych');

  if (bledy) { console.log(`\n${bledy} błędów`); process.exit(1); }
  console.log('\nOK - nowy wygląd mapy za przełącznikiem');
})();
