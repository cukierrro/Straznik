// Ślad „ostatni meldunek” w aplikacji (19.12.2026): blada ikona obiektu, którego źródło już nie podaje.
const fs = require('fs'), path = require('path'), test = require('node:test'), assert = require('node:assert/strict');
const czytaj = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');
const app = czytaj('frontend/app.js'), mapa = czytaj('frontend/nowa-mapa.js');
const blok = app.slice(app.indexOf('const SLAD_MIN = '), app.indexOf('\n}\n', app.indexOf('function zniklHTML(')) + 3);
const MIN = 60000;
function srodowisko({ slady, nowa = true, jezyk = 0, cechy = {} }) {
  const w = { dane: {}, karta: null };
  const api = new Function('state', 'ustawDane', 'nowaMapa', 'map', 'UI', 'cechyObiektu', 'openThreatPopup', 'ageAgoText',
    blok + '; return { sladyTeraz, cechySladu, rysujSlady, openSladCard, godzinaSladu, zniklHTML };')(
    { neptun: slady === undefined ? undefined : { threats: [], slady } }, (id, fc) => { w.dane[id] = fc; },
    nowa ? { obrazSladu: (_, p) => 'nm|slad|' + (p.nm_jet ? 'jet' : p.type), obrazOka: () => 'nm|oko', skalaIkon: () => 0.7 } : null, {}, { t: (...x) => x[jezyk] },
    // jak w aplikacji: cechy żywego obiektu, z dolotem i punktami
    (t) => ({ tid: String(t.id), type: t.type, heading: t.heading ?? 0, hdg_unknown: t.heading == null, counted: true, nm_eta: '5–9 min', eta: '<b>dolot</b>', sm_eta: 7,
      opis: 'opis', zgl: 3, distance_text: '9 km', ...cechy }),
    (_, p) => { w.karta = p; }, (m) => `${m} min temu`);
  return { w, ...api };
}
const slad = (min, x = {}) => ({ id: 'a', type: 'uav', lat: 50.26, lon: 23.75, heading: 249, znikl: new Date(Date.now() - min * MIN).toISOString(), ...x });

test('rysuje ikonę rodzaju obiektu, przekreślone oko i godzinę; po 10 minutach znika', () => {
  const s = srodowisko({ slady: [slad(3), slad(9.9, { id: 'b', heading: null }), slad(10.1, { id: 'c' })] });
  s.rysujSlady(Date.now());
  const f = s.w.dane.slady.features;
  assert.deepEqual(f.map((x) => [x.properties.sid, x.properties.ikona, x.properties.oko, x.properties.kat]), [['a', 'nm|slad|uav', 'nm|oko', 249], ['b', 'nm|slad|uav', 'nm|oko', 0]]);
  assert.match(f[0].properties.godz, /^\d\d:\d\d$/);
  assert.deepEqual(f[0].geometry.coordinates, [23.75, 50.26]);
});
test('brak pola i popsuty wpis nie wywracają mapy; dotychczasowy wygląd ma swoją ikonę', () => {
  for (const slady of [undefined, null, [], [{ id: 'x' }, slad(1, { lat: null }), slad(1, { znikl: 'abc' })]]) {
    const s = srodowisko({ slady }); s.rysujSlady(Date.now()); assert.equal(s.w.dane.slady.features.length, 0);
  }
  const s = srodowisko({ slady: [slad(1)], nowa: false }); s.rysujSlady(Date.now());
  assert.equal(s.w.dane.slady.features[0].properties.ikona, 'dart-uav-unk');
});
test('dotknięcie otwiera pełną kartę obiektu, bez dolotu i bez „liczy się do punktów”', () => {
  let s = srodowisko({ slady: [slad(3)] }); s.openSladCard('a');
  const k = s.w.karta; assert.ok(k && k.znikl); assert.equal(k.opis, 'opis'); assert.equal(k.zgl, 3); assert.equal(k.distance_text, '9 km');
  assert.deepEqual([k.counted, k.nm_eta, k.eta, k.sm_eta], [false, null, '', null]);
  s = srodowisko({ slady: [slad(11)] }); s.openSladCard('a'); assert.equal(s.w.karta, null, 'wygasły ślad — bez karty');
  // ta sama funkcja buduje cechy żywego obiektu
  assert.equal((app.match(/properties: cechyObiektu\(t, now\)/g) || []).length, 1);
});
test('karta mówi wprost, że nie wiadomo, gdzie obiekt jest — w trzech językach i w małej karcie', () => {
  for (const [jezyk, tekst] of [[0, 'Nie wiadomo, gdzie jest teraz.'], [1, 'Its current position is unknown.'], [2, 'Де він зараз, невідомо.']]) {
    const s = srodowisko({ slady: [], jezyk }), h = s.zniklHTML({ znikl: slad(3).znikl, distance_text: '9 km' }, 'Dron');
    assert.ok(h.includes(tekst) && h.includes('9 km') && h.includes('3 min temu'), h);
  }
  assert.match(app, /\$\{p\.znikl \? zniklHTML\(p, meta\.label\) : skrotKartyHTML\(p, meta\.label\)\}/);
  assert.match(app, /p\.znikl && `<b class="nm-znikl">/);
  assert.match(mapa, /znaki = \[\.\.\.\(p\.znikl \? \["slad"\] : \[\]\), \.\.\.stanyObiektu\(s\)\]/, 'objaśnienie znaku w karcie');
});
test('tylko na żywo, pod aktywnymi obiektami i bez wpływu na licznik', () => {
  assert.match(app, /ustawDane\("adsb-trail", emptyFC\(\)\);\n\s*ustawDane\("slady", emptyFC\(\)\);/);
  assert.match(app, /id: "slady", type: "symbol"[\s\S]{0,900}\}, "threats-glow"\);/);
  assert.match(app, /id: "slady-oko", type: "symbol", source: "slady", layout: nowaMapa\.ukladOka \}, "threats-glow"\)/);
  assert.ok(!/licznikZObiektow\([^)]*slady/.test(app));
  for (const m of app.matchAll(/layers: \[("threats", "threats-glow"[^\]]*"adsb"[^\]]*)\]/g)) assert.ok(m[1].includes('"slady"'), 'dotknięcie śladu nie otwiera karty pod spodem: ' + m[1]);
});
test('rysunek i legenda', () => {
  assert.match(mapa, /"nm\|slad\|" \+ typ/);
  assert.ok(!/\.filter\s*=/.test(mapa), 'ctx.filter nie działa w Safari');
  assert.match(mapa, /slad: \[\["Ostatni meldunek", "Last report", "Останнє повідомлення"\]/);
  assert.match(czytaj('frontend/nowa-legenda.js'), /"stary", "slad", "historia"/);
});
