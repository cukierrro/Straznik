// Historia w PIONIE na telefonie: plakietka powiatu jako kwadrat pod ⓘ, jak w poziomie (30.12.2026, zgłoszenie usera:
// plakietka pod paskiem zmieniała wysokość 1↔2 linie i pasek historii skakał pod palcem). Uruchomienie: node scripts/test_historia_pion.cjs
const fs = require('fs');
const css = fs.readFileSync('frontend/style.css', 'utf8'), app = fs.readFileSync('frontend/app.js', 'utf8');
let bledy = 0;
const ok = (w, opis) => { console.log((w ? 'OK   ' : 'BLAD ') + opis); if (!w) bledy++; };
const NAGL = '@media (orientation: portrait) and (max-width: 600px) {';
let blok = '';
for (let i = css.indexOf(NAGL); i >= 0; i = css.indexOf(NAGL, i + 1)) {
  const b = css.slice(i, css.indexOf('\n}\n', i)); if (b.includes('body.nowa-mapa.history-mode #status-row')) { blok = b; break; }
}
ok(!!blok, 'blok historii w pionie (telefon, nowy wygląd)');
ok(/body\.nowa-mapa\.history-mode #status-row \{ position: fixed; top: calc\(var\(--topbar-h, 64px\) \+ 58px\); left: calc\(10px \+ var\(--safe-l\)\);/.test(blok),
  'plakietka wyjęta z dolnego stosu (fixed) — pod ⓘ w lewej kolumnie, pasek historii nie zależy od jej wysokości');
ok(/body\.nowa-mapa\.history-mode:not\(\.ban-rozwiniety\) #status-row > #my-banner \{[^}]*width: 44px; height: 44px;/.test(blok)
  && /body\.nowa-mapa\.history-mode:not\(\.ban-rozwiniety\) #my-banner > span:not\(\.znak\) \{ position: absolute; width: 1px; height: 1px; overflow: hidden; clip:/.test(blok),
  'zwinięta: kwadrat 44 px ze znakiem poziomu, treść tylko dla czytnika ekranu');
ok(/body\.nowa-mapa\.history-mode #my-banner \{[^}]*white-space: nowrap; overflow: hidden;/.test(blok), 'rozwinięta: jedna linia (wielokropek), stała wysokość');
ok(/body\.nowa-mapa\.history-mode\.ban-rozwiniety #my-banner::after \{ content: "«";/.test(blok), '„«” zwija z powrotem do kwadratu, jak w poziomie');
ok(/const TB_PION = window\.matchMedia \? window\.matchMedia\("\(orientation: portrait\) and \(max-width: 600px\)"\)/.test(app),
  'ten sam próg w app.js co w style.css');
ok(/const ikonyHistorii = \(\) => ikonyPoziomo\(\) \|\| \(histMode && !!TB_PION\?\.matches && document\.body\.classList\.contains\("nowa-mapa"\)\);/.test(app)
  && /addEventListener\("click", e => \{\s*if \(!ikonyHistorii\(\)\) return;/.test(app), 'dotknięcie rozwija/zwija także w pionie (ten sam kod co w poziomie)');
ok(/document\.getElementById\("disclaimer"\)\?\.addEventListener\("click", e => \{\s*if \(!ikonyPoziomo\(\)/.test(app), '⚠ w pionie bez zmian (pasek nad zakładkami)');
if (bledy) { console.log(`\nBŁĘDY: ${bledy}`); process.exit(1); }
console.log('\nOK - historia w pionie: plakietka powiatu jako kwadrat pod ⓘ');
