// Pasek historii w widoku powiatów bierze poziom ZAPISANY w migawce, jak mapa (29.12.2026).
// Czerwony 28.12 18:52–19:14: mapa i opis czerwone (zapis z tamtej chwili), pasek żółty (przeliczony
// według reguł klucza zmienionych tego samego wieczoru). Uruchomienie: node scripts/test_os_zapisany_poziom.cjs
const fs = require('fs');
const app = fs.readFileSync('frontend/app.js', 'utf8');
let bledy = 0;
const ok = (w, opis) => { console.log((w ? 'OK   ' : 'BLAD ') + opis); if (!w) bledy++; };
const wytnij = (nazwa) => {
  const a = app.indexOf(`function ${nazwa}(`); if (a < 0) throw new Error('brak ' + nazwa);
  let i = app.indexOf('{', a), g = 0;
  for (; i < app.length; i++) { if (app[i] === '{') g++; else if (app[i] === '}' && --g === 0) break; }
  return app.slice(a, i + 1);
};
const f = new Function(wytnij('najwyzszyPowiatHistorii') + '\n' + wytnij('poziomZapisanyNaOsi') + '\nreturn poziomZapisanyNaOsi;')();

ok(/if \(standalone\) return Engine\.timeline\(\);[\s\S]{0,120}mapaPowiatow\(\) \? poziomZapisanyNaOsi\(pkt, srvSnaps\) : pkt/.test(wytnij('fetchTimeline')),
  'fetchTimeline: w widoku powiatów (serwer) pasek z zapisanego poziomu, poza nim jak dotąd');

const pkt = [
  { t: 1, level: 'elevated', score: 3.2 },   // przeliczone po nowych regułach: żółty
  { t: 2, level: 'elevated', score: 3.0 },
  { t: 3, level: 'none', score: 0.5 },
  { t: 4, level: 'elevated', score: 2.4 },
];
const snaps = [
  { t: 1, powiaty: { '0601': { level: 'high', score: 4.1 }, '0602': { level: 'elevated', score: 2.2 } } },
  { t: 2, powiaty: { '0601': { level: 'elevated', score: 2.5 } } },
  { t: 3, powiaty: {} },
  { t: 4 },                                    // migawka sprzed zapisu powiatów
];
const w = f(pkt, snaps);
ok(w[0].level === 'high' && w[0].zapisany === true, 'czerwony zapisany w migawce → czerwony na pasku (jak mapa)');
ok(w[0].score === 3.2, 'punktacja na pasku bez zmian');
ok(w[1] === pkt[1], 'ten sam poziom → punkt nietknięty');
ok(w[2] === pkt[2], 'puste powiaty i brak poziomu → bez zmian');
ok(w[3] === pkt[3], 'migawka bez pola powiaty → zostaje przeliczenie');
const z = f([{ t: 5, level: 'elevated', score: 2 }], [{ t: 5, powiaty: {} }]);
ok(z[0].level === 'none', 'żaden powiat bez alarmu w zapisie → pasek bez koloru (jak mapa)');
const rozjazd = f([{ t: 6, level: 'none', score: 0 }], [{ t: 7, powiaty: { '0601': { level: 'high' } } }]);
ok(rozjazd[0].level === 'none', 'inna chwila migawki niż punktu → nic nie podmieniamy');

if (bledy) { console.log(`\nBŁĘDY: ${bledy}`); process.exit(1); }
console.log('\nOK - pasek historii zgodny z zapisanym poziomem na mapie');
