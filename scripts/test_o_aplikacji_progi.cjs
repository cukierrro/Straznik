// Okno „O aplikacji”: progi i reguły czerwonego zgodne z backend/app/config.py (29.12.2026, prośba usera
// o sprawdzenie — opis poziomów nie znał progów powiatów ani reguł klucza z 26 i 28.12). Liczby czytane
// z konfiguracji, więc zmiana progu bez poprawy tekstu wywraca test. Uruchomienie: node scripts/test_o_aplikacji_progi.cjs
const fs = require('fs');
const cfg = fs.readFileSync('backend/app/config.py', 'utf8');
const html = fs.readFileSync('frontend/index.html', 'utf8');
const i18n = fs.readFileSync('frontend/i18n.js', 'utf8');
let bledy = 0;
const ok = (w, opis) => { console.log((w ? 'OK   ' : 'BLAD ') + opis); if (!w) bledy++; };
const v = (k) => { const m = cfg.match(new RegExp('^' + k + '\\s*=\\s*([0-9.]+)', 'm')); if (!m) throw new Error('brak ' + k); return +m[1]; };
const pl = (x) => String(x).replace('.', ','), en = String;
const blok = (id) => { const a = html.indexOf(`id="${id}"`); return html.slice(a, html.indexOf('</', html.indexOf('</b>', a) + 4)); };
const czerwonyPL = html.slice(html.indexOf('id="ab-czerwony"'), html.indexOf('</div>', html.indexOf('id="ab-czerwony"')));
const lvlPL = blok('ab-lvl-1');
const enRed = i18n.slice(i18n.indexOf('redNote.innerHTML'), i18n.indexOf(';', i18n.indexOf('could turn a region red')));
const ukRed = i18n.slice(i18n.indexOf('redUk.innerHTML'), i18n.indexOf(';', i18n.indexOf('червоним із порожньою мапою')));
const lvl = (lang) => { const i = i18n.indexOf('getElementById("ab-lvl-1")', lang === 'en' ? 0 : i18n.indexOf('redUk')); return i18n.slice(i, i18n.indexOf('}', i)); };

const progPow = v('POWIATY_PROG_ZOLTY'), progGr = v('POWIATY_PROG_ZOLTY_GRANICA'), grKm = v('POWIATY_GRANICA_KM');
for (const [jez, t, f] of [['PL', lvlPL, pl], ['EN', lvl('en'), en], ['UK', lvl('uk'), pl]])
  ok(t.includes(` ${f(progPow)} `) && t.includes(` ${grKm} `) && new RegExp(`(od|from|від) ${f(progGr)} `).test(t),
    `${jez}: próg żółtego powiatu ${progPow} / ${progGr} przy granicy (${grKm} km)`);
const eta = v('RED_GATE_ETA_MIN'), km = v('RED_GATE_KM'), wiek = v('RED_GATE_MAX_AGE_MIN'), unc = v('RED_GATE_AREA_MAX_UNC_KM');
const bezKursu = v('RED_GATE_BEZ_KURSU_KM'), katalog = v('RED_GATE_KATALOG_KM'), slabaMax = v('RED_GATE_RAKIETA_SLABA_MAX_ZGLOSZEN');
for (const [jez, t] of [['PL', czerwonyPL], ['EN', enRed], ['UK', ukRed]]) {
  ok(t.includes(`${eta} `) && new RegExp(`${km} (km|км)`).test(t), `${jez}: klucz czerwonego ${eta} min / ${km} km`);
  ok(t.includes(`${wiek} `) && t.includes(`${unc} `), `${jez}: wiek meldunku ${wiek} min, niepewność rejonu ${unc} km`);
  ok(t.includes('26.12.2026') && t.includes('28.12.2026'), `${jez}: zmiany klucza z 26.12 (punkt „na cel” ≤15 km) i 28.12 (słabe meldunki)`);
  ok(new RegExp(`${bezKursu} (km|км)`).test(t) && new RegExp(`${katalog} (km|км)`).test(t) && t.includes(`${slabaMax} `),
    `${jez}: dron/rakieta bez kursu > ${bezKursu} km, punkt katalogowy i zgubiony obiekt > ${katalog} km, słaba rakieta ≤ ${slabaMax} zgłoszenia`);
  ok(/Kowel|Kovel|Ковель/.test(t), `${jez}: przykład punktu katalogowego`);
}
if (bledy) { console.log(`\nBŁĘDY: ${bledy}`); process.exit(1); }
console.log('\nOK - okno „O aplikacji” zgodne z progami i kluczem czerwonego');
