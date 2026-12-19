// Bryły województw, powiatów i stref PAŻP mają wysokość tylko w widoku 3D.
//
// Zgłoszenie użytkownika z 17.12.2026: w widoku 2D kolor województwa/powiatu
// „zachodził” na sąsiednie obszary przy przesuwaniu mapy, najmocniej przy dużym
// przybliżeniu na granicy. Przyczyna: przycisk 2D kładł tylko kamerę pionowo, a bryły
// stały dalej na wysokości punktów (16 km na punkt). Wierzch wysokiej bryły rzutuje
// się z perspektywą — powiększony i odsunięty od środka ekranu.
//
// Test wycina z app.js funkcje wysBryly/podstawaBryly i sprawdza je w obu trybach,
// a do tego, że KAŻDA wysokość i podstawa bryły idzie przez nie i że przełącznik
// 2D/3D je przelicza.
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const app = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'app.js'), 'utf8');
let bledy = 0;
function ok(war, opis) {
  if (war) console.log('  OK  ', opis);
  else { console.log('  BŁĄD', opis); bledy++; }
}

function wytnij(nazwa) {
  const i = app.indexOf('function ' + nazwa + '(');
  assert.ok(i >= 0, 'brak funkcji ' + nazwa + ' w app.js');
  // do pierwszego "\n}" na początku wiersza albo do końca jednowierszowej funkcji
  const jednow = app.slice(i, app.indexOf('\n', i));
  if (/\}\s*$/.test(jednow) && (jednow.match(/\{/g) || []).length === (jednow.match(/\}/g) || []).length) return jednow;
  return app.slice(i, app.indexOf('\n}', i) + 2);
}

const kod = wytnij('wysBryly') + '\n' + wytnij('podstawaBryly');
function zbuduj(is3d) {
  // eslint-disable-next-line no-new-func
  return new Function('is3d', 'POW_M_NA_PKT', kod + '\nreturn { wysBryly, podstawaBryly };')(is3d, 8000);
}

const BRYLY = ['voiv-extrude', 'pow-extrude', 'strefy-3d'];

console.log('1. Widok 2D — wszystko płasko');
const p = zbuduj(false);
for (const id of BRYLY) {
  ok(p.wysBryly(id) === 0, `${id}: wysokość 0`);
  ok(p.podstawaBryly(id) === 0, `${id}: podstawa 0`);
}

console.log('2. Widok 3D — wysokości jak dotąd');
const t = zbuduj(true);
const s = (x) => JSON.stringify(x);
ok(s(t.wysBryly('voiv-extrude')) === s(['*', ['coalesce', ['feature-state', 'score'], 0],
  ['case', ['boolean', ['feature-state', 'spill'], false], 7000, 16000]]),
  'województwo: 16 km na punkt, 7 km przy samym przeniesieniu');
ok(s(t.wysBryly('pow-extrude')) === s(['*', ['coalesce', ['feature-state', 'score'], 0], 8000]),
  'powiat: 8 km na punkt');
ok(s(t.wysBryly('strefy-3d')) === s(['get', 'topM']) && s(t.podstawaBryly('strefy-3d')) === s(['get', 'baseM']),
  'strefa PAŻP na swoim pułapie');
ok(t.podstawaBryly('voiv-extrude') === 0 && t.podstawaBryly('pow-extrude') === 0,
  'województwo i powiat od ziemi');

console.log('3. Każda bryła liczy wysokość przez te funkcje');
// Wyjątki: obrys moich miejsc na dachu (moje-dach) i granice na dachach (dach-granice,
// oba 18.12.2026) — wysokość z danych taśmy; w 2D pierwsza jest ukryta (sekcja 5), druga pusta.
const bezDachu = app.replace(/id: "moje-dach"[\s\S]*?\} \}\);/, '').replace(/id: "dach-granice"[\s\S]*?\} \}\);/, '');
ok(/function graniceNaDachach\(\) \{\s*if \(!nowaMapa \|\| !is3d\) return \[\];/.test(app), 'granice na dachach tylko w 3D');
const wys = bezDachu.match(/"fill-extrusion-height":[^\n]*/g) || [];
ok(wys.length === BRYLY.length && wys.every((w) => /wysBryly\("[\w-]+"\)/.test(w)),
  `wszystkie ${wys.length} wysokości przez wysBryly (bez wpisanych na sztywno)`);
const pods = bezDachu.match(/"fill-extrusion-base":[^,\n]*/g) || [];
ok(pods.every((w) => /podstawaBryly\("[\w-]+"\)|"fill-extrusion-base": 0$/.test(w)),
  'podstawy: 0 albo podstawaBryly');
const typy = (bezDachu.match(/type: "fill-extrusion"/g) || []).length;
ok(typy === BRYLY.length, `${typy} warstw fill-extrusion = lista BRYLY w teście (nowa bryła? dopisz ją do wysBryly)`);
ok(/const BRYLY = \["voiv-extrude", "pow-extrude", "strefy-3d"\];/.test(app),
  'ustawWysokosciBryl obejmuje wszystkie trzy warstwy');

console.log('4. Przełącznik 2D/3D przelicza wysokości');
const klik = app.slice(app.indexOf('document.getElementById("btn-3d").onclick'));
const cialo = klik.slice(0, klik.indexOf('\n};') + 3);
ok(/is3d = !is3d;[\s\S]*ustawWysokosciBryl\(\);/.test(cialo), 'po zmianie is3d woła ustawWysokosciBryl()');

console.log('5. Obrys moich miejsc: w 2D linia na ziemi, w 3D taśma na dachu (18.12.2026)');
const podzial = app.slice(app.indexOf('function applyPodzialMapy()'));
const cialoP = podzial.slice(0, podzial.indexOf('\n}') + 2);
ok(/vis\(id, moje\.length > 0 && !is3d\)/.test(cialoP), 'linie my-pow tylko w 2D');
ok(/vis\("moje-dach", is3d\)/.test(cialoP), 'taśma na dachu tylko w 3D');
ok(/odswiezObrysNaDachu\(\);/.test(cialoP), 'applyPodzialMapy odświeża taśmę');
ok(/ustawWysokosciBryl\(\);\s*applyPodzialMapy\(\);/.test(cialo), 'przełącznik 2D/3D przestawia też obrysy');
const O = new Function('powGeo', 'odcinkiPamiec',
  ['odcinkiGeom', 'odcinkiZPamieci', 'brzegWojewodztwa', 'tasmaOdcinkow', 'tasmaObrysu', 'slupekObrysu'].map(wytnij).join('\n')
  + '\nreturn { brzegWojewodztwa, tasmaObrysu, slupekObrysu };');
const GEO = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'frontend', 'assets', 'powiaty-mapa-v1.geojson'), 'utf8'));
const OB = O(GEO, new Map());
const tasma = OB.tasmaObrysu;
// kwadrat ~1 km przy 51° N: 4 boki → 4 taśmy, każda o szerokości 2·hw
const kw = { type: 'Polygon', coordinates: [[[23, 51], [23.0143, 51], [23.0143, 51.009], [23, 51.009], [23, 51]]] };
const tk = tasma(kw, 100);
ok(tk.type === "MultiPolygon" && tk.coordinates.length === 4, `4 boki → 4 taśmy (${tk.coordinates.length})`);
const [p0, , , p3] = tk.coordinates[0][0];   // pierwszy bok (poziomy): róg przy +n i przy −n
const szer = Math.abs(p0[1] - p3[1]) * 110540;
ok(Math.abs(szer - 200) < 1, `szerokość taśmy 2·hw = 200 m (${szer.toFixed(1)})`);
ok(tk.coordinates.every((q) => q[0].length === 5 && q[0][0][0] === q[0][4][0] && q[0][0][1] === q[0][4][1]),
  'każda taśma to zamknięty czworokąt');
ok(tasma({ type: 'MultiPolygon', coordinates: [kw.coordinates, kw.coordinates] }, 100).coordinates.length === 8,
  'MultiPolygon: taśmy ze wszystkich części');


console.log('6. Obrys województwa przy powiatach: każdy kawałek na dachu swojego powiatu');
const { brzeg, styki } = OB.brzegWojewodztwa('lubelskie');
const nBrzeg = Object.values(brzeg).reduce((a, x) => a + x.length, 0);
ok(nBrzeg === 539, `lubelskie: 539 odcinków granicy województwa (${nBrzeg}) — reszta wspólna dla dwóch powiatów`);
ok(Object.keys(brzeg).every((t) => t.startsWith('06')), 'tylko powiaty lubelskie');
ok(!brzeg['0663'], 'Lublin (miasto w środku województwa) nie ma kawałka granicy');
ok(styki.length >= 10 && styki.every((s) => s.t.length >= 2), `styki powiatów na granicy (${styki.length})`);
const sl = OB.slupekObrysu([23, 51], 100).coordinates[0][0];
ok(sl.length === 5 && Math.abs((sl[2][1] - sl[0][1]) * 110540 - 200) < 1, 'słupek na schodku: kwadrat 2·hw');
ok(/"fill-extrusion-height": \["coalesce", \["get", "g"\]/.test(app), 'wierzch słupka z pola g, taśmy: dach + OBRYS_DACH_M');
ok(/const wojNaDachu = is3d;/.test(app), 'obrys województwa w 3D na dachach także przy powiatach');

if (bledy) { console.log(`\n${bledy} błędów`); process.exit(1); }
console.log('\nOK - bryły płaskie w 2D, wysokie w 3D');
