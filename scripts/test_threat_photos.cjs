const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const code = fs.readFileSync(path.join(root, 'frontend/app.js'), 'utf8');
const context = { esc2: value => String(value), CONF_PL: {}, compass: () => '',
  markSelected: () => {},            // podświetlenie na mapie — poza zakresem tego testu
  odslonSpodKarty: () => {},         // przesunięcie mapy spod karty (1.8.24) — test_karta_nie_zaslania.cjs
  nowaMapa: null, histMode: false,        // dotychczasowy wygląd (bez ?mapa=nowa)
  showCard: html => { context.html = html; } };
context.window = {};
vm.createContext(context);
vm.runInContext(code.slice(code.indexOf('const TYPE_META ='), code.indexOf('const threatLabelPL')) + '\nglobalThis.photos = THREAT_PHOTOS;', context);
// wiek meldunku w karcie obiektu korzysta z ageAgoText/ageLabel
vm.runInContext(code.slice(code.indexOf('function ageAgoText('), code.indexOf('/* Identyfikatory')), context);
// od 28.11.2026 karta zaczyna się od „W skrócie” (skrotKartyHTML stoi tuż przed openThreatPopup)
vm.runInContext(code.slice(code.indexOf('function skrotMiejscaProps('), code.indexOf('/* Karta samolotu')), context);
for (const type of ['uav', 'recon', 'shahed', 'missile', 'cruise', 'kab', 'ballistic', 'fpv', 'mig31k']) {
  const photo = context.photos[type];
  // od 1.7.82 ilustracje jadą w WebP — 12,4 MB PNG na instalację było
  // największą pojedynczą pozycją transferu (127 GB obrazków na dobę w Cloudflare)
  assert.ok(photo.file.endsWith('.webp'), `${type}: ilustracja w WebP`);
  const bytes = fs.readFileSync(path.join(root, 'frontend/assets/threats', photo.file));
  assert.equal(bytes.subarray(0, 4).toString(), 'RIFF', `${type}: poprawny WebP (RIFF)`);
  assert.equal(bytes.subarray(8, 12).toString(), 'WEBP', `${type}: poprawny WebP`);
  context.openThreatPopup(null, { type });
  assert.ok(context.html.includes('Ilustracja poglądowa wygenerowana przez AI'));
  assert.ok(context.html.includes('Nie przedstawia śledzonego obiektu'));
  assert.ok(!context.html.includes('commons.wikimedia.org'));
}
assert.equal(context.photos.unknown, undefined);

// Werdykt kursu w karcie obiektu musi mówić to samo co lista sygnałów: obiekt
// lecący w bok ma jawne „0 pkt" z powodem, a nie same stopnie kursu.
context.openThreatPopup(null, { type: 'uav', toward_pl: false, heading_known: true, course_off: 86 });
assert.ok(context.html.includes('0 pkt'), 'karta obiektu bez punktów musi pokazać 0 pkt');
assert.ok(context.html.includes('86° od kierunku na Polskę'), 'i podać, o ile kurs mija Polskę');
context.openThreatPopup(null, { type: 'uav', toward_pl: false, heading_known: false });
assert.ok(context.html.includes('kurs nieznany'), 'nieznany kurs ma być nazwany wprost');
context.openThreatPopup(null, { type: 'uav', toward_pl: true, course_off: 12 });
assert.ok(context.html.includes('kurs na Polskę'), 'obiekt kursem na PL ma to napisane');
assert.ok(!context.html.includes('0 pkt'), 'obiekt kursem na PL nie może się ogłaszać jako zerowy');
// „W skrócie” na górze karty mówi to samo co werdykt kursu niżej
context.openThreatPopup(null, { type: 'uav', toward_pl: true, course_off: 12, distance_text: '54 km' });
assert.ok(context.html.indexOf('W skrócie') >= 0 && context.html.indexOf('W skrócie') < context.html.indexOf('Ilustracja poglądowa'),
  'zdanie „W skrócie” stoi nad zdjęciem');
assert.ok(context.html.includes('leci w stronę Polski') && context.html.includes('kurs na Polskę'), 'zdanie i werdykt zgodne');

console.log('OK: 9 typów/aliasów, WebP AI, jawne oznaczenie ilustracji, werdykt kursu w karcie');
