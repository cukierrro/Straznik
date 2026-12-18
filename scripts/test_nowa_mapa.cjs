// Nowy wygląd mapy (?mapa=nowa), wersja testowa z 18.12.2026.
// Pilnuje: (1) bez parametru nic się nie włącza, (2) reguł stanu znacznika, (3) kompletu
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
  for (const q of ['', '?mapa=stara', '?lekki=1']) {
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
  const oba = s({ ...uav, counted: true, apx: true });
  ok(oba.stan === 'punkty' && oba.podwojny, 'punkty + pozycja niepewna — obie informacje widoczne');
  ok(s({ ...uav, apx: true }).stan === 'niepewny' && !s({ ...uav, apx: true }).podwojny, 'sama pozycja niepewna');
  ok(s({ ...uav, counted: true }, false, true).stan === 'historia', 'w historii nie zostaje czerwona obwódka');
  ok(s({ ...uav, historicalOnly: 'true' }).stan === 'historia', 'obiekt tylko z historii (wartość tekstowa z warstwy GL)');
  ok(s({ type: 'uav', heading: 0 }).znak === 'grot' && s({ type: 'uav', heading: 0 }).kat === 0, 'kurs 0° to prawdziwy kurs');
  ok(s({ type: 'uav', heading: 0, hdg_unknown: true }).znak === 'pytajnik', 'kurs nieznany → „?”');
  ok(s({ type: 'fpv', heading: null }).znak === '' && s({ type: 'unknown', heading: 50 }).znak === '', 'FPV i nieznany bez grotu i „?”');
  ok(s({ type: 'uav', nm_jet: true, heading: 1 }).typ === 'jet' && s({ type: 'cruise', nm_jet: true, heading: 1 }).typ === 'cruise',
    'ikona odrzutowego tylko dla drona');
  ok(s({ type: 'missile', heading: 1 }).typ === 'cruise' && s({ type: 'cosnowego', heading: 1 }).typ === 'unknown', 'rakieta bez podtypu i typ nieznany');
  ok(s({ heli: true, track: 10 }, true).typ === 'helicopter' && s({ track: 10, counted: true }, true).stan === 'swiezy',
    'samolot nigdy nie dostaje obwódki punktów');
  ok(s({ track: 10, niepewna: true }, true).stan === 'niepewny', 'samolot o niepewnej pozycji');
  ok(kartaSamolotu('E3TF') === 'awacs' && kartaSamolotu('SB39') === 'fighter' && kartaSamolotu('C17') === 'transport'
    && kartaSamolotu('XXXX') === 'aircraft' && kartaSamolotu('H60', true) === 'helicopter', 'ilustracja klasy maszyny');

  console.log('2a. Rozmiar przy oddalaniu');
  const r = zla.api.promienPrzy, srednica = (z) => 2 * r(z);
  let rosnie = true; for (let z = 3; z < 9; z += 0.25) if (!(r(z + 0.25) > r(z))) rosnie = false;
  ok(rosnie, 'znacznik maleje płynnie przy każdym oddaleniu, aż do widoku całego kraju');
  ok(srednica(4) >= 18 && srednica(4) <= 24 && srednica(2) >= 16, `z daleka mały, ale czytelny (${srednica(4).toFixed(0)} px)`);
  ok(srednica(9) >= 50 && r(12) === r(9), `z bliska pełny rozmiar (${srednica(9).toFixed(0)} px), dalej nie rośnie`);

  console.log('3. Pliki');
  const kat = path.join(FRONT, 'assets', 'nowa-mapa');
  const styl = JSON.parse(fs.readFileSync(path.join(kat, 'styl.json'), 'utf8'));
  const idy = styl.layers.map((l) => l.id);
  ok(idy.includes('mp-woods') && idy.includes('place_state') && styl.metadata['straznik:country-colors'].POL, 'styl: kotwica, nazwy regionów, kolory państw');
  ok(idy.indexOf('place_state') < idy.indexOf('mp-main-cities'), 'nazwy regionów ustępują nazwom miast');
  const zrodla = Object.values(styl.sources).map((z) => z.url || z.tiles?.[0]);
  ok(zrodla.every((u) => u.startsWith('https://tiles.openfreemap.org/')) && styl.glyphs.startsWith('https://tiles.openfreemap.org/'),
    'kafelki i czcionki wyłącznie z OpenFreeMap, jak dotąd');
  ok(!/https?:\/\//.test(modul), 'moduł nie zna żadnych zewnętrznych adresów');
  const ikony = modul.match(/const IKONY = \[([\s\S]*?)\]/)[1].match(/"([\w-]+)"/g).map((x) => x.slice(1, -1));
  ok([...ikony, 'awacs', 'fighter', 'transport', 'uav-hale'].every((k) => fs.existsSync(path.join(kat, 'karty', k + '.webp'))), 'ilustracja dla każdej ikony i klasy');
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
  const blok = css.slice(css.indexOf('Nowy wygląd mapy — wersja testowa'));
  const reguly = blok.slice(blok.indexOf('*/') + 2).replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{/g, '').match(/[^{}]+(?=\{)/g).map((r) => r.trim()).filter(Boolean);
  ok(reguly.length > 10 && reguly.every((r) => r.split(',').every((x) => /nowa-mapa|nm-/.test(x))), `style tylko dla nowego wyglądu (${reguly.length} reguł)`);
  ok(/SB39: "myśliwiec \(Gripen\)"/.test(app) && /E737: "wczesne ostrzeganie/.test(app), 'Gripen i Wedgetail mają rolę pod kodami z danych');

  if (bledy) { console.log(`\n${bledy} błędów`); process.exit(1); }
  console.log('\nOK - nowy wygląd mapy za przełącznikiem');
})();
