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
const wys = app.match(/"fill-extrusion-height":[^\n]*/g) || [];
ok(wys.length === BRYLY.length && wys.every((w) => /wysBryly\("[\w-]+"\)/.test(w)),
  `wszystkie ${wys.length} wysokości przez wysBryly (bez wpisanych na sztywno)`);
const pods = app.match(/"fill-extrusion-base":[^,\n]*/g) || [];
ok(pods.every((w) => /podstawaBryly\("[\w-]+"\)|"fill-extrusion-base": 0$/.test(w)),
  'podstawy: 0 albo podstawaBryly');
const typy = (app.match(/type: "fill-extrusion"/g) || []).length;
ok(typy === BRYLY.length, `${typy} warstw fill-extrusion = lista BRYLY w teście (nowa bryła? dopisz ją do wysBryly)`);
ok(/const BRYLY = \["voiv-extrude", "pow-extrude", "strefy-3d"\];/.test(app),
  'ustawWysokosciBryl obejmuje wszystkie trzy warstwy');

console.log('4. Przełącznik 2D/3D przelicza wysokości');
const klik = app.slice(app.indexOf('document.getElementById("btn-3d").onclick'));
const cialo = klik.slice(0, klik.indexOf('\n};') + 3);
ok(/is3d = !is3d;[\s\S]*ustawWysokosciBryl\(\);/.test(cialo), 'po zmianie is3d woła ustawWysokosciBryl()');

if (bledy) { console.log(`\n${bledy} błędów`); process.exit(1); }
console.log('\nOK - bryły płaskie w 2D, wysokie w 3D');
