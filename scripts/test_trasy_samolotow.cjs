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

// 22.12.2026, zrzut usera z 09:57: BRIO66 (Challenger, a0ec98) miał prostą kreskę przez Królewiec.
// Telefon spał 47 minut; ślad aplikacji zachował punkty spod Garwolina i połączył je z pozycją nad
// Bałtykiem. Serwer trzyma ślad 30 minut, aplikacja nie miała żadnej granicy.
const B = (lat, lon) => ({ hex: 'a0ec98', lat, lon, track: 270, gs: 350 });
const wspolrzedne = (s) => s.krok.ostatnie.flatMap(f => f.geometry.coordinates);
function krokPelny(s, samoloty, trails) { s.krok(samoloty, trails); s.krok.ostatnie = s.dane['adsb-trail'].features; }
test('po uśpieniu aplikacji stary ślad nie łączy się z nową pozycją (BRIO66, 22.12)', () => {
  const s = swiat(); s.dane = s.dane || {};
  for (let i = 0; i < 40; i++) s.krok([B(51.2 + i * 0.02, 21.7 + i * 0.004)], {});   // 08:00–08:10, nad Mazowszem
  assert.ok(s.adsbTrails.get('a0ec98').length > 30, 'ślad aplikacji dłuższy niż z serwera');
  s.updateAdsb.ostatni = Date.now() - 47 * 60e3;                                    // telefon zablokowany
  const teraz = Date.now() / 1000;
  const serwer = [[55.67, 21.68], [55.72, 21.42], [55.77, 20.9], [55.78, 20.64], [55.79, 20.12]]
    .map(([lat, lon], i) => ({ lat, lon, t: teraz - (4 - i) * 120 }));
  krokPelny(s, [B(55.79, 20.12)], { a0ec98: serwer });
  const pkt = wspolrzedne(s);
  assert.ok(pkt.length >= 5, 'ślad z serwera narysowany');
  assert.ok(pkt.every(([, lat]) => lat > 55.5), 'żadnego punktu spod Garwolina: ' + JSON.stringify(pkt.slice(0, 3)));
});
test('dziura w danych bez uśpienia: linia przerwana, bez kreski na 300 km', () => {
  const s = swiat(); s.dane = s.dane || {};
  s.krok([S(52)], {}); s.krok([S(52.1)], {}); s.krok([S(52.2)], {});
  krokPelny(s, [S(55)], {}); krokPelny(s, [S(55.1)], {});
  const odcinki = s.krok.ostatnie.map(f => f.geometry.coordinates);
  assert.deepEqual(Array.from(odcinki, o => o.length), [3, 2]);   // Array.from: tablice z vm to inny „świat”
  for (const o of odcinki) for (let i = 1; i < o.length; i++) assert.ok(Math.abs(o[i][1] - o[i - 1][1]) < 0.5, 'odcinek przez dziurę');
});
test('zwykła przerwa krótsza niż 3 minuty nie kasuje śladu', () => {
  const s = swiat(); s.krok([S(52)], { ae04b3: slad(12, 52) });
  s.updateAdsb.ostatni = Date.now() - 60e3;
  assert.deepEqual(s.krok([S(52.05)], { ae04b3: slad(12, 52.05) }), [13]);
});
