// Ślad „ostatni meldunek” w aplikacji (19.12.2026): blada ikona obiektu, którego źródło już nie podaje.
const fs = require('fs'), path = require('path'), test = require('node:test'), assert = require('node:assert/strict');
const czytaj = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');
const app = czytaj('frontend/app.js'), mapa = czytaj('frontend/nowa-mapa.js');
const blok = app.slice(app.indexOf('const SLAD_MIN = '), app.indexOf('\n}\n', app.indexOf('function openSladCard(')) + 3);
const MIN = 60000;
function srodowisko({ slady, nowa = true, jezyk = 0 }) {
  const w = { dane: {}, karta: null };
  const api = new Function('state', 'ustawDane', 'nowaMapa', 'map', 'TYPE_META', 'UI', 'placeName', 'markSelected', 'showCard', 'esc2', 'ageAgoText',
    blok + '; return { sladyTeraz, rysujSlady, openSladCard, godzinaSladu };')(
    { neptun: slady === undefined ? undefined : { threats: [], slady } }, (id, fc) => { w.dane[id] = fc; }, nowa ? { obrazSladu: (_, p) => 'nm|slad|' + (p.nm_jet ? 'jet' : p.type) } : null, {},
    { uav: { label: 'Dron' }, unknown: { label: 'Obiekt' } }, { t: (...x) => x[jezyk], type: (_, l) => l }, (x) => 'm:' + x, () => {}, (h) => { w.karta = h; },
    (x) => String(x).replace(/</g, '&lt;'), (m) => `${m} min temu`);
  return { ...w, w, ...api };
}
const slad = (min, x = {}) => ({ id: 'a', type: 'uav', lat: 50.26, lon: 23.75, heading: 249, jet: false, locality: 'Rawa', dist_km: 8.8, inside_pl: false, znikl: new Date(Date.now() - min * MIN).toISOString(), ...x });

test('rysuje ikonę rodzaju obiektu z godziną; po 10 minutach znika', () => {
  const s = srodowisko({ slady: [slad(3), slad(9.9, { id: 'b', type: 'cos', heading: null }), slad(10.1, { id: 'c' }), slad(1, { id: 'd', jet: true })] });
  s.rysujSlady(Date.now());
  const f = s.w.dane.slady.features;
  assert.deepEqual(f.map((x) => [x.properties.sid, x.properties.ikona, x.properties.kat]), [['a', 'nm|slad|uav', 249], ['b', 'nm|slad|unknown', 0], ['d', 'nm|slad|jet', 249]]);
  assert.match(f[0].properties.godz, /^\d\d:\d\d$/);
  assert.deepEqual(f[0].geometry.coordinates, [23.75, 50.26]);
});
test('brak pola, brak sekcji i popsuty wpis nie wywracają mapy; dotychczasowy wygląd ma swoją ikonę', () => {
  for (const slady of [undefined, null, [], [{ id: 'x' }, slad(1, { lat: null }), slad(1, { znikl: 'abc' })]]) {
    const s = srodowisko({ slady }); s.rysujSlady(Date.now()); assert.equal(s.w.dane.slady.features.length, 0);
  }
  const s = srodowisko({ slady: [slad(1)], nowa: false }); s.rysujSlady(Date.now());
  assert.equal(s.w.dane.slady.features[0].properties.ikona, 'dart-uav-unk');
});
test('karta mówi wprost, że nie wiadomo, gdzie obiekt jest — w trzech językach', () => {
  for (const [jezyk, tekst] of [[0, 'Nie wiadomo, gdzie jest teraz.'], [1, 'Its current position is unknown.'], [2, 'Де він зараз, невідомо.']]) {
    const s = srodowisko({ slady: [slad(3, { locality: '<b>x' })], jezyk }); s.openSladCard('a');
    assert.ok(s.w.karta.includes(tekst), tekst); assert.ok(!s.w.karta.includes('m:<b>x'), 'nazwa ze źródła bez HTML');
    assert.match(s.w.karta, /9/);
  }
  const s = srodowisko({ slady: [slad(11)] }); s.openSladCard('a'); assert.equal(s.w.karta, null, 'wygasły ślad — bez karty');
});
test('tylko na żywo, pod aktywnymi obiektami i bez wpływu na licznik', () => {
  assert.match(app, /ustawDane\("adsb-trail", emptyFC\(\)\);\n\s*ustawDane\("slady", emptyFC\(\)\);/);
  assert.match(app, /id: "slady", type: "symbol"[\s\S]{0,900}\}, "threats-glow"\);/);
  assert.ok(!/licznikZObiektow\([^)]*slady/.test(app));
  for (const m of app.matchAll(/layers: \[("threats", "threats-glow"[^\]]*"adsb"[^\]]*)\]/g)) assert.ok(m[1].includes('"slady"'), 'dotknięcie śladu nie otwiera karty pod spodem: ' + m[1]);
});
test('rysunek i legenda', () => {
  assert.match(mapa, /"nm\|slad\|" \+ typ/);
  assert.ok(!/\.filter\s*=/.test(mapa), 'ctx.filter nie działa w Safari');
  assert.match(mapa, /slad: \[\["Ostatni meldunek", "Last report", "Останнє повідомлення"\]/);
  assert.match(czytaj('frontend/nowa-legenda.js'), /"stary", "slad", "historia"/);
});
