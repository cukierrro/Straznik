// Kraj rejestracji samolotu z adresu ICAO (26.12.2026, zgłoszenie usera: algierski C-130 7T-WHO, hex 0a400e,
// miał kartę bez kraju, a ludzie z pustej karty wnioskowali „NATO”).
// Pilnuje: pełnej tabeli z załącznika 10 ICAO (kraje regionu, Algieria), poprawności zakresów
// (bez częściowych nakładań — tylko zagnieżdżenia, gdzie wygrywa węższy), nazw PL/EN/UK dla każdego kraju,
// napisów karty („kraj rejestracji”, „nieustalony”, „operator: brak danych”), rozpoznania floty NATO AWACS
// i — najważniejsze — że rozpoznanie maszyn rosyjskich i białoruskich (isForeign, serwer _is_foreign_hex)
// się NIE zmieniło.
// Uruchomienie: node scripts/test_kraj_rejestracji.cjs
const fs = require('fs');
const path = require('path');
const R = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(R, 'frontend', 'app.js'), 'utf8');
const adsb = fs.readFileSync(path.join(R, 'backend', 'app', 'collectors', 'adsb.py'), 'utf8');
let bledy = 0;
const ok = (w, o) => { console.log(w ? '  OK  ' : '  BŁĄD', o); if (!w) bledy++; };

const kod = app.slice(app.indexOf('const ICAO_RANGES = ['), app.indexOf('const countryText = name =>'));
const { ICAO_RANGES, COUNTRY_EN, COUNTRY_UK, hexCountry, natoAwacs } =
  new Function(kod + '; return { ICAO_RANGES, COUNTRY_EN, COUNTRY_UK, hexCountry, natoAwacs };')();

console.log('1. Tabela');
ok(ICAO_RANGES.length >= 190, `pełny podział ICAO, nie wybrane kraje (${ICAO_RANGES.length} zakresów)`);
ok(ICAO_RANGES.every(([a, b, iso, n]) => Number.isInteger(a) && Number.isInteger(b) && a <= b && a >= 0 && b <= 0xFFFFFF
  && /^[A-Z]{2}$/.test(iso) && typeof n === 'string' && n.length > 1), 'każdy zakres: od ≤ do, 24 bity, kod ISO, nazwa');
const czesciowe = [];
for (const x of ICAO_RANGES) for (const y of ICAO_RANGES) {
  if (x === y || x[0] > y[1] || y[0] > x[1]) continue;
  const xwy = x[0] >= y[0] && x[1] <= y[1], ywx = y[0] >= x[0] && y[1] <= x[1];
  if (!xwy && !ywx) czesciowe.push(`${x[3]}/${y[3]}`);
}
ok(czesciowe.length === 0, `zakresy nakładają się tylko przez zagnieżdżenie (częściowych: ${czesciowe.length} ${czesciowe.slice(0, 3)})`);
const nazwy = [...new Set(ICAO_RANGES.map((r) => r[3]))];
ok(nazwy.every((n) => COUNTRY_EN[n] && COUNTRY_UK[n]), `każdy kraj ma nazwę angielską i ukraińską (${nazwy.length} krajów)`);

console.log('2. Kraje');
const kraj = (hex) => hexCountry(hex)?.name ?? null;
for (const [hex, n] of [['0a400e', 'Algieria'], ['489411', 'Polska'], ['508035', 'Ukraina'], ['3c6444', 'Niemcy'],
  ['ae1234', 'USA'], ['503c11', 'Litwa'], ['502c11', 'Łotwa'], ['511011', 'Estonia'], ['505c11', 'Słowacja'],
  ['450123', 'Bułgaria'], ['501c11', 'Chorwacja'], ['4d0011', 'Luksemburg'], ['480c45', 'Holandia'], ['504c11', 'Mołdawia']])
  ok(kraj(hex) === n, `${hex} → ${n} (${kraj(hex)})`);
ok(kraj('400100') === 'Bermudy' && kraj('406123') === 'Wielka Brytania', 'zagnieżdżone: Bermudy w zakresie Wielkiej Brytanii, reszta brytyjska');
ok(kraj('789123') === 'Hongkong' && kraj('780123') === 'Chiny', 'zagnieżdżone: Hongkong w zakresie Chin');
ok(kraj('f00001') === null && kraj('899100') === null && kraj('zzz') === null,
  'adres nieprzydzielony, sporny (Tajwan) albo błędny → brak kraju, nie zgadujemy');
ok(hexCountry('0a400e').flag === '🇩🇿' && hexCountry('489411').flag === '🇵🇱', 'flaga z kodu ISO');

console.log('3. Rosja i Białoruś — bez zmian (Obce maszyny, dziennik, licznik, serwer)');
const ru = ICAO_RANGES.filter((r) => r[2] === 'RU'), by = ICAO_RANGES.filter((r) => r[2] === 'BY');
ok(ru.length === 1 && ru[0][0] === 0x100000 && ru[0][1] === 0x1FFFFF && ru[0][3] === 'Rosja', 'Rosja: 100000–1FFFFF, nazwa „Rosja”');
ok(by.length === 1 && by[0][0] === 0x510000 && by[0][1] === 0x5103FF && by[0][3] === 'Białoruś', 'Białoruś: 510000–5103FF, nazwa „Białoruś”');
ok(/function isForeign\(p\) \{\s*const c = hexCountry\(p\.hex\);\s*return !!\(c && \(c\.name === "Rosja" \|\| c\.name === "Białoruś"\)\);/.test(app),
  'isForeign rozpoznaje po nazwach „Rosja” i „Białoruś”');
ok(/0x100000 <= n <= 0x1FFFFF or 0x510000 <= n <= 0x5103FF/.test(adsb), 'serwer (_is_foreign_hex) ma te same zakresy');
const isForeign = (hex) => { const c = hexCountry(hex); return !!(c && (c.name === 'Rosja' || c.name === 'Białoruś')); };
let zgodne = true;
for (let n = 0; n <= 0xFFFFFF; n += 0x3FF) {
  const h = n.toString(16).padStart(6, '0'), srv = (0x100000 <= n && n <= 0x1FFFFF) || (0x510000 <= n && n <= 0x5103FF);
  if (isForeign(h) !== srv) { zgodne = false; break; }
}
ok(zgodne && !isForeign('5105ff') && !isForeign('20ffff') && isForeign('1500a0') && isForeign('510200'),
  'aplikacja i serwer uznają za obce dokładnie te same adresy');

console.log('4. NATO AWACS i karta');
ok(['4d03c0', '4d03c2', '4d03c4', '4d03cb'].every((h) => natoAwacs({ hex: h, reg: 'LX-N9044' + h.slice(-1) }) && kraj(h) === 'Luksemburg'),
  'E-3A LX-N90442…N90453 (adresy z archiwum) → Luksemburg + NATO');
ok(!natoAwacs({ hex: '4d0011' }) && !natoAwacs({ hex: '4d03c4', reg: 'LX-ABC' }) && natoAwacs({ hex: '4d03c4' }),
  'NATO tylko przy zgodnym adresie i rejestracji LX-N (albo jej braku)');
const karta = app.slice(app.indexOf('function planePopupHTML('), app.indexOf('function openPlanePopup('));
ok(/UI\.t\("kraj rejestracji", "country of registration", "країна реєстрації"\)/.test(karta), 'karta: „kraj rejestracji: …” (nie „czyj”)');
ok(/UI\.t\("nieustalony", "not determined", "не встановлено"\)/.test(karta), 'karta: nieznany kraj → „nieustalony”');
ok(/UI\.t\("brak danych", "no data", "немає даних"\)/.test(karta), 'karta: brak operatora w źródle → „operator: brak danych”');
ok(/natoAwacs\(p\)/.test(karta) && /NATO — flota AWACS \(E-3A\)/.test(karta), 'karta: flota NATO AWACS podpisana osobno');
ok(/esc2\(countryText\(c\.name\)\)/.test(karta) && /esc2\(p\.op\)/.test(karta), 'nazwy w karcie przez esc2');

if (bledy) { console.log(`\nBŁĘDY: ${bledy}`); process.exit(1); }
console.log('\nOK - kraj rejestracji samolotu');
