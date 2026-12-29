// Dotknięcie przyciemnionego tła okna zamyka je i NIE klika tego, co leżało pod spodem (29.12.2026).
// Zgłoszenie usera: w pionie drugie dotknięcie „Menu” na pasku nie zamykało menu, tylko otwierało je ponownie —
// okno zamykało się przy przyłożeniu palca (pointerdown), a klik z tego samego dotknięcia trafiał w kartę „Menu”.
// Uruchomienie: node scripts/test_tlo_okna.cjs
const fs = require('fs');
const app = fs.readFileSync('frontend/app.js', 'utf8');
let bledy = 0;
const ok = (w, opis) => { console.log((w ? 'OK   ' : 'BLAD ') + opis); if (!w) bledy++; };

ok(/if \(dialog\?\.open\) \{ dialog\.close\(\); tloZamknieteAt = e\.timeStamp; \}/.test(app),
  'zamknięcie okna dotknięciem tła zapamiętuje chwilę dotknięcia');
const a = app.indexOf('let tloZamknieteAt'), kod = app.slice(a, app.indexOf('}, true);', a) + 9);
ok(a > 0 && /document\.addEventListener\("click", \(e\) => \{/.test(kod) && /\}, true\);$/.test(kod),
  'klik łapany w fazie przechwytywania (zanim dojdzie do karty „Menu” i innych przycisków)');

// zachowanie: odtworzenie z prawdziwego kodu
function symuluj(kroki) {
  const sluchacze = [];
  const document = { addEventListener: (typ, f, cap) => sluchacze.push({ typ, f, cap }) };
  const f = new Function('document', kod + '\nreturn { ustaw: (t) => { tloZamknieteAt = t; } };');
  const api = f(document);
  const klik = sluchacze.find((s) => s.typ === 'click' && s.cap).f;
  return kroki.map(([co, t, wDialogu]) => {
    if (co === 'zamknij') { api.ustaw(t); return null; }
    let zatrzymany = false;
    klik({ timeStamp: t, target: { closest: (sel) => (wDialogu && sel === 'dialog[open]' ? {} : null) },
      stopPropagation: () => { zatrzymany = true; }, preventDefault: () => {} });
    return zatrzymany;
  });
}
const [, pierwszy] = symuluj([['zamknij', 1000], ['klik', 1180]]);
ok(pierwszy === true, 'klik 180 ms po zamknięciu tłem (to samo dotknięcie) nie dociera do przycisku pod spodem');
const [, , drugi] = symuluj([['zamknij', 1000], ['klik', 1180], ['klik', 1500]]);
ok(drugi === false, 'następne dotknięcie działa normalnie (połykany jest tylko jeden klik)');
const [, pozno] = symuluj([['zamknij', 1000], ['klik', 1900]]);
ok(pozno === false, 'klik po 900 ms to już nowe dotknięcie — przechodzi');
const [bez] = symuluj([['klik', 50]]);
ok(bez === false, 'bez zamknięcia tłem kliki działają jak dotąd');
const [, wOknie] = symuluj([['zamknij', 1000], ['klik', 1100, true]]);
ok(wOknie === false, 'klik w otwartym oknie (np. kolejne okno) nie jest blokowany');

if (bledy) { console.log(`\nBŁĘDY: ${bledy}`); process.exit(1); }
console.log('\nOK - dotknięcie tła zamyka okno bez klikania tego, co pod nim');
