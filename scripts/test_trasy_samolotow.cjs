// Trasy samolotów (ADS-B) naprawdę trafiają na mapę (zgłoszenie usera 19.12.2026: „mam w menu włączone,
// ale nie widzę tras”). Ślad z serwera był brany do zmiennej i nie zapisywany, bo jego ostatni punkt
// leży przy samolocie, a zapis zależał od przesunięcia o 0,5 km. Na emulatorze: 7 samolotów, serwer
// 8–14 punktów na każdy, aplikacja 0 śladów. Test puszcza prawdziwe updateAdsb() i drawFollowTrail().
// Uruchomienie: node scripts/test_trasy_samolotow.cjs
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const test = require('node:test'), assert = require('node:assert/strict');
const src = fs.readFileSync(path.join(__dirname, '..', 'frontend/app.js'), 'utf8').replace(/\r\n/g, '\n');
const funkcja = (n) => { const i = src.indexOf(`\nfunction ${n}(`); assert.ok(i > 0, 'brak ' + n); return src.slice(i, src.indexOf('\n}\n', i) + 3); };

function swiat(tryb = 'trail') {
  const dane = {};
  const ctx = {
    console, Math, Date, Map, Set, JSON, dane, state: null, followHex: null, histMode: false, nowaMapa: null,
    adsbTrails: new Map(), adsbByHex: new Map(), watchLast: new Map(), watchPrev: new Set(),
    isHeli: () => false, isForeign: () => false, watchArea: () => null, hexCountry: () => null, logWatchEvent: () => {},
    updateWatchBadge: () => {}, fillWatch: () => {}, refreshWatchEvents: () => {}, acRole: () => '',
    trailMode: () => tryb, ktToKmh: (x) => x * 1.852, courseFeatures: () => [],
    ustawDane: (id, d) => { dane[id] = d; }, map: { getSource: () => ({}), easeTo: () => {} },
    document: { getElementById: () => null },
  };
  vm.createContext(ctx);
  vm.runInContext(funkcja('updateAdsb') + funkcja('drawFollowTrail'), ctx);
  ctx.krok = (samoloty, trails) => { ctx.state = { adsb: { aircraft: samoloty, trails } }; ctx.updateAdsb(); return Array.from(dane['adsb-trail']?.features || [], f => f.geometry.coordinates.length); };
  return ctx;
}
const S = (lat, lon = 21) => ({ hex: 'ae04b3', lat, lon, track: 0, gs: 400 });
const slad = (n, do_) => Array.from({ length: n }, (_, i) => ({ lat: do_ - (n - 1 - i) * 0.05, lon: 21, t: 1000 + i * 60 }));

test('ślad z serwera widać od razu, choć kończy się dokładnie na samolocie', () => {
  const s = swiat(); assert.deepEqual(s.krok([S(52)], { ae04b3: slad(12, 52) }), [12]);
});
test('kolejne odczyty wydłużają ślad i nie gubią początku z serwera', () => {
  const s = swiat(); s.krok([S(52)], { ae04b3: slad(12, 52) });
  for (let i = 1; i <= 5; i++) s.krok([S(52 + i * 0.05)], { ae04b3: slad(12, 52 + i * 0.05) });
  assert.deepEqual(s.krok([S(52.3)], { ae04b3: slad(12, 52.3) }), [18]);
});
test('bez śladu z serwera aplikacja zbiera własny; postój nie dokłada punktów', () => {
  const s = swiat(); assert.deepEqual(s.krok([S(52)], {}), []); s.krok([S(52)], {});
  assert.deepEqual(s.krok([S(52.1)], {}), [2]); assert.deepEqual(s.krok([S(52.1)], {}), [2]);
});
test('wyłączone trasy: rysuje się tylko ślad śledzonego samolotu', () => {
  const s = swiat('off'); assert.deepEqual(s.krok([S(52)], { ae04b3: slad(12, 52) }), []);
  s.followHex = 'ae04b3'; assert.deepEqual(s.krok([S(52)], { ae04b3: slad(12, 52) }), [12]);
});
test('samolot, który zniknął, nie zostawia linii', () => {
  const s = swiat(); s.krok([S(52)], { ae04b3: slad(12, 52) }); assert.deepEqual(s.krok([], {}), []);
});
