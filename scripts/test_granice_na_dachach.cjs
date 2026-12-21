// Granice powiatów na dachach brył (18.12.2026, zrzuty usera): sąsiednie powiaty o tym samym
// poziomie zlewały się w jedną plamę, a linie z ziemi prześwitywały przez bryły.
// Logika wycięta z app.js, uruchomiona na PRAWDZIWYCH granicach z pliku mapy.
const fs = require('fs'), path = require('path'), test = require('node:test'), assert = require('node:assert/strict');
const F = path.join(__dirname, '..', 'frontend');
const app = fs.readFileSync(path.join(F, 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const geo = JSON.parse(fs.readFileSync(path.join(F, 'assets', 'powiaty-mapa-v1.geojson'), 'utf8'));
const wytnij = (od, doK) => { const i = app.indexOf(od), j = app.indexOf(doK, i); assert.ok(i >= 0 && j > i, od); return app.slice(i, j); };
const kod = wytnij('const odcinkiPamiec = new Map();', '/* Granica województwa pocięta') + wytnij('let krawedziePamiec = new Map();', 'let graniceDachKlucz');
function zbuduj(stan, { is3d = true, nowaMapa = {} } = {}) {
  return new Function('nowaMapa', 'is3d', 'powStanyMapy', 'powGeo', 'POW_M_NA_PKT', 'mapaPowiatow', 'map', 'stanyMapy', 'voivGeo',
    kod + '\nreturn { graniceNaDachach, krawedzieWspolne };')(nowaMapa, is3d, new Map(Object.entries(stan)), geo, 8000, () => true,
    { getLayer: () => ({}) }, { voiv: new Map() }, null);
}
const pk = ([x, y]) => x.toFixed(5) + ',' + y.toFixed(5);
const klucz = ([a, b]) => [pk(a), pk(b)].sort().join('|');

test('wspólna granica dwóch czerwonych powiatów jest narysowana dokładnie raz', () => {
  const m = zbuduj({ '0603': '5|high', '0606': '5|high' });      // chełmski i krasnostawski
  const g = m.graniceNaDachach();
  assert.equal(g.length, 1, 'ten sam dach = jedna grupa');
  const k = g[0].odcinki.map(klucz);
  assert.equal(new Set(k).size, k.length, 'bez powtórek');
  const wspolne = m.krawedzieWspolne('p', geo.features, 't').filter((e) => e.kto.includes('0603') && e.kto.includes('0606'));
  assert.ok(wspolne.length > 5, `powiaty sąsiadują (${wspolne.length} odcinków)`);
  for (const e of wspolne) assert.ok(k.includes(klucz(e.o)), 'granica MIĘDZY nimi jest na dachu');
});
test('na różnych wysokościach granica leży na wyższym dachu', () => {
  const m = zbuduj({ '0603': '5|high', '0606': '2.6|elevated' });
  const wyz = m.graniceNaDachach().find((g) => g.lvl === 'high'), niz = m.graniceNaDachach().find((g) => g.lvl === 'elevated');
  assert.equal(wyz.h, 40000); assert.equal(niz.h, 20800);
  const a = new Set(wyz.odcinki.map(klucz));
  assert.ok(niz.odcinki.every((o) => !a.has(klucz(o))), 'bez drugiej kreski pod ścianą');
});
test('spokojna mapa, widok 2D i stary wygląd: nic do narysowania', () => {
  assert.deepEqual(zbuduj({ '0603': '0|none' }).graniceNaDachach(), []);
  assert.deepEqual(zbuduj({ '0603': '5|high' }, { is3d: false }).graniceNaDachach(), []);
  assert.deepEqual(zbuduj({ '0603': '5|high' }, { nowaMapa: null }).graniceNaDachach(), []);
});
test('cała Polska w alarmie liczy się szybko', () => {
  const m = zbuduj(Object.fromEntries(geo.features.map((f, i) => [f.properties.t, (1 + (i % 9) / 2) + '|high'])));
  m.graniceNaDachach();                                          // pierwsze: budowa listy krawędzi (raz na uruchomienie)
  const t = process.hrtime.bigint(); const g = m.graniceNaDachach(); const ms = Number(process.hrtime.bigint() - t) / 1e6;
  const ile = g.reduce((a, x) => a + x.odcinki.length, 0);
  console.log(`   ${ile} odcinków, ${ms.toFixed(1)} ms`);
  assert.ok(ile > 5000 && ms < 400);
});
test('obrysy żółtych i czerwonych dachów mają z bliska jeden kolor, spokojne są przygaszone', () => {
  // 19.12.2026: przy oddalonej mapie granice powiatów (nie obrys moich miejsc) są spokojniejsze
  assert.equal((app.match(/"fill-extrusion-color": OBRYS_KOLOR/g) || []).length, 1, 'obrys moich miejsc');
  assert.match(app, /"fill-extrusion-color": \["interpolate", \["linear"\], \["zoom"\],\s*DACH_Z_BLADY, \["match"[^\n]*\],\s*DACH_Z_PELNY, \["match", \["get", "lvl"\], \["high", "elevated"\], OBRYS_KOLOR, DACH_KOLOR_SPOKOJNY\]\]/, 'granice powiatów z bliska');
  // 21.12.2026, uwagi czytelników: spokojne powiaty mają ciemniejszą linię, żółte i czerwone pełną
  assert.match(app, /const DACH_KOLOR_SPOKOJNY = "#6388c4";/, 'spokojne powiaty przygaszone');
});
test('w 3D bryły leżą nad płaskimi liniami, w 2D pod granicami; przebudowa tylko po zmianie', () => {
  const u = wytnij('function ulozBrylyNadLiniami()', '/* Nazwa „woj');
  assert.match(u, /if \(k === brylyUlozone\) return;/);
  assert.match(u, /\["voiv-extrude", "pow-extrude", "dach-granice", "moje-dach"\]/);
  assert.match(u, /map\.moveLayer\("pow-extrude", "pow-line"\)/);
  assert.match(app, /if \(klucz === graniceDachKlucz\) return;/);
});
