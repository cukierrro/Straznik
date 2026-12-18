// Czytelne nazwy na mapie (zgłoszenie użytkownika z 18.12.2026).
//
// Nazwy województw, obwodów i miejscowości ze stylu bazowego były szare (rgb 101,101,101),
// leżały POD naszymi półprzezroczystymi wypełnieniami i znikały przy ikonach obiektów.
// Test pilnuje trzech rzeczy: nazwy idą nad wypełnienia, ale pod obiekty; dostają jaśniejszy
// kolor i obwódkę; ikony dronów i samolotów nie chowają nazw (icon-ignore-placement).
const fs = require('fs');
const path = require('path');

const app = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'app.js'), 'utf8');
let bledy = 0;
function ok(war, opis) {
  if (war) console.log('  OK  ', opis);
  else { console.log('  BŁĄD', opis); bledy++; }
}

const i = app.indexOf('function czytelneNazwyMapy()');
ok(i >= 0, 'jest czytelneNazwyMapy');
const ciało = app.slice(i, app.indexOf('\n}', i) + 2);

// Symulacja na makiecie mapy: kolejność warstw jak w stylu „dark” + nasze warstwy.
const warstwy = [
  { id: 'background', type: 'background' },
  { id: 'place_village', type: 'symbol', 'source-layer': 'place' },
  { id: 'place_city', type: 'symbol', 'source-layer': 'place' },
  { id: 'place_state', type: 'symbol', 'source-layer': 'place', filter: ['==', ['get', 'class'], 'state'] },
  { id: 'highway_name_other', type: 'symbol', 'source-layer': 'transportation_name' },
  { id: 'kraje-fill', type: 'fill' }, { id: 'pl-fill', type: 'fill' }, { id: 'voiv-extrude', type: 'fill-extrusion' },
  { id: 'trails', type: 'line' }, { id: 'threats', type: 'symbol' }, { id: 'adsb', type: 'symbol' },
];
const farba = {};
const map = {
  getStyle: () => ({ layers: warstwy.slice() }),
  getLayer: (id) => warstwy.find((l) => l.id === id),
  moveLayer(id, przed) {
    const w = warstwy.splice(warstwy.findIndex((l) => l.id === id), 1)[0];
    warstwy.splice(warstwy.findIndex((l) => l.id === przed), 0, w);
  },
  setPaintProperty(id, k, v) { (farba[id] = farba[id] || {})[k] = v; },
  getFilter: (id) => warstwy.find((l) => l.id === id)?.filter,
  setFilter(id, f) { warstwy.find((l) => l.id === id).filter = f; ustawienFiltra++; },
};
let ustawienFiltra = 0;
const stałe = app.slice(app.indexOf('const NAZWY_KOLOR'), app.indexOf('};', app.indexOf('const NAZWY_KOLOR')) + 2);
const nw = app.indexOf('function nazwyWojewodztw(pow)');
const ciałoNW = app.slice(nw, app.indexOf('\n}', nw) + 2);
const zoomNW = app.match(/const NAZWY_WOJ_DO_ZOOMU = [\d.]+;/)[0];
const uruchomNazwy = (nowaMapa) => new Function('map', 'nowaMapa', 'let filtrNazwWoj;\n' + zoomNW + '\n' + stałe + '\n' + ciało + '\n' + ciałoNW
  + '\nczytelneNazwyMapy(); return { nazwyWojewodztw };')(map, nowaMapa);
const api = uruchomNazwy(null);             // dotychczasowy wygląd

const poz = (id) => warstwy.findIndex((l) => l.id === id);
ok(['place_village', 'place_city', 'place_state'].every((id) => poz(id) > poz('voiv-extrude') && poz(id) < poz('trails')),
  'nazwy miejscowości i województw nad wypełnieniami i bryłami, pod śladami i ikonami');
ok(poz('place_village') < poz('place_city') && poz('place_city') < poz('place_state'), 'kolejność nazw zachowana');
ok(poz('highway_name_other') < poz('kraje-fill'), 'nazwy dróg zostają na miejscu');
ok(farba.place_city?.['text-color'] === '#dbe3ef' && farba.place_village?.['text-color'] === '#a6b1c4',
  'jaśniejszy kolor, miasta jaśniej niż wsie');
ok(Object.keys(farba).every((id) => farba[id]['text-halo-width'] >= 1.6), 'wyraźna obwódka');

for (const id of ['threats', 'adsb']) {
  const s = app.slice(app.indexOf(`map.addLayer({ id: "${id}", type: "symbol"`));
  const układ = s.slice(0, s.indexOf('paint:'));
  ok(/"icon-ignore-placement": true/.test(układ), `ikony ${id} nie chowają nazw`);
}
ok(/czytelneNazwyMapy\(\);[^\n]*\n\s*mapReady = true;/.test(app), 'wołane po dodaniu wszystkich warstw, przed mapReady');

console.log('Nazwy województw przy podziale na powiaty (18.12.2026)');
const oryg = JSON.stringify(['==', ['get', 'class'], 'state']);
api.nazwyWojewodztw(true);
const fPow = JSON.stringify(map.getFilter('place_state'));
ok(fPow.includes(oryg) && fPow.includes('["<",["zoom"],6]') && fPow.includes('"województwo"'),
  'powiaty: polskie województwa tylko na widoku ogólnym, filtr stylu zachowany');
const n1 = ustawienFiltra; api.nazwyWojewodztw(true);
ok(ustawienFiltra === n1, 'bez zmian — filtr nie ustawiany ponownie (przerysowanie)');
api.nazwyWojewodztw(false);
ok(JSON.stringify(map.getFilter('place_state')) === oryg, 'województwa — oryginalny filtr stylu');
ok(/nazwyWojewodztw\(pow\);/.test(app.slice(app.indexOf('function applyPodzialMapy()'), app.indexOf('function nazwyWojewodztw'))),
  'applyPodzialMapy przestawia nazwy razem z podziałem');

if (bledy) { console.log(`\n${bledy} błędów`); process.exit(1); }
console.log('\nOK - nazwy na mapie czytelne i nad wypełnieniami');
