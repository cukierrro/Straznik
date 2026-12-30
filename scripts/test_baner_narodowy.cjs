// Komunikat o starcie MiG-31K (#national-banner): krótki, z ✕, pełny opis po dotknięciu, chowany dotknięciem mapy obok
// (30.12.2026, zgłoszenie użytkownika z Motoroli: pełny tekst „monitoring, nie alarm” zajmował pół ekranu i nie dało się go zamknąć).
// Uruchomienie: node scripts/test_baner_narodowy.cjs
const fs = require('fs');
const app = fs.readFileSync('frontend/app.js', 'utf8'), css = fs.readFileSync('frontend/style.css', 'utf8');
let bledy = 0;
const ok = (w, opis) => { console.log((w ? 'OK   ' : 'BLAD ') + opis); if (!w) bledy++; };
const wytnij = (nazwa) => { const a = app.indexOf(`function ${nazwa}(`); let i = app.indexOf('{', a), g = 0;
  for (; i < app.length; i++) { if (app[i] === '{') g++; else if (app[i] === '}' && --g === 0) break; } return app.slice(a, i + 1); };
const r = wytnij('renderNationalBanner'), t = wytnij('nationalText');
ok(/const krotko = UI\.t\("Pozycja nieznana, nie ma go na mapie · dla Polski 0 pkt"/.test(t) && /krotko \}/.test(t), 'krótkie zdanie na baner (PL/EN/UK), pełny opis zostaje w body');
ok(/esc\(x\.krotko\)/.test(r) && !/esc\(x\.body\)/.test(r), 'baner pokazuje krótkie zdanie, nie pełny opis');
ok(/openNationalInfo\(list\[\+b\.dataset\.i\]\)/.test(r), 'dotknięcie komunikatu otwiera okno z pełnym opisem');
ok(/class="nat-x" aria-label=/.test(r) && /querySelector\("\.nat-x"\)\.addEventListener\("click", schowajNarodowy\)/.test(r), 'przycisk ✕ z opisem dla czytnika chowa baner');
ok(/natSchowany\(klucz\)/.test(r) && /sessionStorage\.setItem\(NAT_SCHOWANY/.test(wytnij('schowajNarodowy')), 'schowany komunikat nie wraca przy kolejnych stanach (klucz w sessionStorage)');
ok(/`\$\{t\.id\}@\$\{t\.straznik_national\?\.since \|\| ""\}`/.test(app), 'nowy komunikat (inny obiekt albo inny początek) pokazuje się znowu');
ok(/!path\.includes\(nat\) && mapaEl && path\.includes\(mapaEl\)\) schowajNarodowy\(\)/.test(app), 'dotknięcie mapy obok chowa baner (okno z opisem nie)');
ok(/#national-banner \.nat-x \{ position: absolute; top: 4px; right: 4px; width: 36px; height: 36px;/.test(css) && /#national-banner \{ position: relative; padding-right: 46px; \}/.test(css),
  '✕ w prawym górnym rogu, 36 px pola dotyku, tekst nie wchodzi pod ✕');
ok(/body\.history-mode #national-banner \{ display: none; \}/.test(css), 'w historii baner schowany (jest plakietka w nagłówku paska)');
if (bledy) { console.log(`\nBŁĘDY: ${bledy}`); process.exit(1); }
console.log('\nOK - komunikat o starcie MiG-31K zwięzły i do zamknięcia');
