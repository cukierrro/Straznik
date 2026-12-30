// Telefon poziomo w historii (26.12.2026, wybór usera: pasek + małe menu w rogu).
// W poziomie nagłówek, cztery wiersze historii i pasek kart zasłaniały prawie całą mapę. Pilnuje:
//  1. układ działa TYLKO w poziomie na niskim ekranie i tylko w historii (w pionie i na komputerze bez zmian);
//  2. menu nie ma własnych funkcji — klika prawdziwe przyciski (skoki do alarmów, karty), więc działa jak dotąd,
//     a wyłączone pozycje odpowiadają wyłączonym przyciskom;
//  3. dotknięcie obok menu zamyka TYLKO menu (tło łapie je przed mapą i przed wspólnym zamykaniem karty),
//     ☰/menu/panel wykresu nie zamykają otwartej karty ani listy sygnałów;
//  4. Esc, przycisk „wstecz” Androida, obrót do pionu i wyjście z historii zamykają menu i panel wykresu;
//  5. ☰ i ✕ w tej samej ramce co „×1”, ikony symetryczne; wykres 12 h pod suwakiem.
// Sprawdzone ręcznie w przeglądarce (915×412, 863×360) i w aplikacji na emulatorze Android 16 (duża czcionka).
// Uruchomienie: node scripts/test_historia_poziomo.cjs
const fs = require('fs');
const path = require('path');
const F = path.join(__dirname, '..', 'frontend');
// końce wierszy ujednolicone: w kopii wyjętej na Windowsie (core.autocrlf) pliki mają CRLF i wzorce z \n nie trafiały
const czytaj = (n) => fs.readFileSync(path.join(F, n), 'utf8').replace(/\r\n/g, '\n');
const html = czytaj('index.html');
const css = czytaj('style.css');
const app = czytaj('app.js');
let bledy = 0;
const ok = (w, o) => { console.log(w ? '  OK  ' : '  BŁĄD', o); if (!w) bledy++; };

console.log('1. Znaczniki');
const glowa = html.slice(html.indexOf('<div class="tb-head">'), html.indexOf('</div>', html.indexOf('<div class="tb-head">')));
ok(/<button type="button" id="tb-menu" class="tb-menu" aria-haspopup="menu" aria-expanded="false" aria-controls="tb-menu-lista">/.test(glowa),
  '☰ w nagłówku paska historii, z aria-haspopup, aria-expanded i aria-controls');
ok(/<div id="tb-menu-lista" class="tb-menu-lista" role="menu" hidden><\/div>/.test(html) && /<div id="tb-menu-tlo" class="tb-menu-tlo" hidden><\/div>/.test(html),
  'menu (role=menu) i jego tło domyślnie ukryte');
ok(/<div class="tb-row">\s*<!--[^>]*-->\s*<svg id="tb-os" class="tb-os"[^>]*aria-hidden="true"><\/svg>\s*<input id="tb-slider"/.test(html), 'wykres pod suwakiem w rzędzie osi czasu, przed suwakiem, ukryty dla czytnika');
ok(/id="w12-zamknij"/.test(html), 'panel wykresu ma własny ✕');
const ikona = html.match(/<path class="ico-menu" d="([^"]+)"\/><path class="ico-zamknij" d="([^"]+)"\/>/);
ok(ikona && ikona[1] === 'M5.5 7h13M5.5 12h13M5.5 17h13' && ikona[2] === 'M7 7l10 10M17 7L7 17',
  '☰: trzy kreski równej długości, ✕: krzyżyk o tym samym zasięgu, obie wyśrodkowane (12, 12)');

console.log('2. Styl tylko w poziomie i w historii');
// blok historii poziomo: ten nagłówek @media, którego treść zawiera reguły licznika (nagłówek może poprzedzać komentarz)
const NAGL = '@media (orientation: landscape) and (max-height: 500px) {';
let m = -1;
for (let i = css.indexOf(NAGL); i >= 0; i = css.indexOf(NAGL, i + 1))
  if (css.slice(i, css.indexOf('\n}\n', i)).includes('body.history-mode #topbar .brand')) { m = i; break; }
const blok = m >= 0 ? css.slice(m, css.indexOf('\n}\n', m)) : '';
ok(m >= 0, 'blok @media (orientation: landscape) and (max-height: 500px)');
ok(/\.tb-menu, \.tb-os, \.w12-zamknij \{ display: none; \}/.test(css.slice(0, m)), 'poza tym układem ☰, wykres pod suwakiem i ✕ wykresu są ukryte');
const reguly = blok.split('\n').filter((l) => /\{/.test(l) && !/^\s*\/\*/.test(l) && !/@media/.test(l));
const obce = reguly.filter((l) => !/(\.history-mode|body\.tb-menu-otwarte|\.tb-menu|\.w12-zamknij)/.test(l.split("{")[0]));
ok(reguly.length > 20 && obce.length === 0, `każda reguła bloku dotyczy trybu historii albo samego menu (${reguly.length} reguł, obcych: ${obce.length} ${obce.slice(0, 2).join(' | ')})`);
ok(/body\.history-mode #tabbar[^{]*\{ display: none !important; \}|body\.history-mode #tabbar, body\.history-mode #timebar \.tb-mode/.test(blok), 'pasek kart schowany w historii poziomo (karty są w menu)');
// 1.8.26: ☰ ma wysokość „×1” (#timebar .tb-speed, 36 px) — porównujemy z regułą „×1”, nie z wpisaną liczbą
// „×1” w poziomie ma własną, niższą wysokość (1.8.26) — wtedy ona jest wzorcem
const wysX1 = (blok.match(/body\.history-mode #timebar \.tb-speed \{[^}]*?height: (\d+)px/) || css.match(/#timebar \.tb-speed \{[^}]*?height: (\d+)px/) || [])[1];
const wysMenu = (blok.match(/body\.history-mode \.tb-menu \{[^}]*?width: \d+px; height: (\d+)px;[^}]*border: 1px solid #3a4765; background: #222d47;/) || [])[1];
ok(wysX1 && wysMenu === wysX1, `☰ w tej samej ramce co „×1” (wysokość ${wysMenu}, „×1” ma ${wysX1} px; ta sama obwódka i tło)`);
// 1.8.26 (zgłoszenie usera 27.12): przyciski mapy w rzędzie pod licznikiem, plakietka w jednej linii, opis chwili w jednej linii
ok(/body\.history-mode #map-actions \{[^}]*flex-direction: row;/.test(blok), 'przyciski mapy w rzędzie w prawym górnym rogu (kolumna wchodziła pod pasek)');
// 1.8.28 (wybór usera 29.12): rząd tuż nad paskiem historii w prawym dolnym rogu, nie pod licznikiem
ok(/body\.history-mode #map-actions \{ top: auto; bottom: calc\(var\(--stack-h, 106px\) \+ 14px \+ var\(--safe-b\)\);/.test(blok)
  && /box\.style\.top = "";\s*if \(pasek && box\.getBoundingClientRect\(\)\.top < pasek\.getBoundingClientRect\(\)\.bottom\) box\.classList\.add\("no-room"\);/.test(app),
  'rząd przycisków mapy tuż nad paskiem historii; gdy nie mieści się pod licznikiem — schowany');
// 1.8.28 (zgłoszenie usera 29.12): margines u góry liczony raz — w nowym wyglądzie pasek ma już top: 6px + --safe-t
const ne = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'nowe-ekrany.css'), 'utf8');
ok(/body\.nowa-mapa #topbar \{ top: calc\(6px \+ var\(--safe-t\)\);/.test(ne)
  && /body\.nowa-mapa\.history-mode #topbar \{[^}]*top: calc\(6px \+ var\(--safe-t\)\); padding: 0 /.test(blok)
  && !/body\.nowa-mapa\.history-mode #topbar \{[^}]*padding: calc\([^)]*--safe-t/.test(blok),
  'licznik w historii poziomo: margines paska stanu liczony raz (do 1.8.27 dwa razy — licznik za nisko)');
ok(/body\.history-mode #my-banner \{[^}]*white-space: nowrap; overflow: hidden;/.test(blok), 'plakietka poziomu w jednej linii');
// 1.8.26 (user 27.12: „rząd ikon na pasku bocznym, rozwijany, razem z ostrzeżeniem, że nieoficjalne źródło”)
ok(/body\.history-mode:not\(\.ban-rozwiniety\) (#status-row > )?#my-banner \{[^}]*width: 44px; height: 44px;/.test(blok)
  && /body\.history-mode:not\(\.ban-rozwiniety\) #my-banner > span:not\(\.znak\) \{ position: absolute; width: 1px; height: 1px; overflow: hidden; clip:/.test(blok),
  'plakietka zwinięta do ikony znaku; treść schowana tylko wizualnie (czytnik ekranu ją czyta)');
ok(/body\.history-mode #disclaimer:not\(\.hidden\) \{ position: fixed !important;[^}]*top: calc\(122px \+ var\(--safe-t\)\);[^}]*width: 44px; height: 44px;/.test(blok)
  && /body\.history-mode #disclaimer::before \{ content: "⚠"/.test(blok)
  && /body\.history-mode #disclaimer:not\(\.rozwiniete\) > span \{ position: absolute; width: 1px; height: 1px; overflow: hidden; clip:/.test(blok),
  'ostrzeżenie „źródło nieoficjalne” to ikona ⚠ pod ⓘ — nie znika, tekst zostaje dla czytnika');
// od definicji do końca obsługi ⚠ (stałe okno 1500 znaków przestało sięgać, gdy doszedł komentarz o pionie, 30.12.2026)
const iIk = app.indexOf('const ikonyPoziomo = () =>'), iDis = app.indexOf('getElementById("disclaimer")?.addEventListener("click"', iIk);
const ikony = app.slice(iIk, app.indexOf('});', iDis) + 3);
ok(/const ikonyPoziomo = \(\) => histMode && !!TB_POZIOMO\?\.matches;/.test(ikony)
  && /getElementById\("my-banner"\)\?\.addEventListener\("click", e => \{\s*if \(!ikony(Poziomo|Historii)\(\)\) return;/.test(ikony)
  && /const ikonyHistorii = \(\) => ikonyPoziomo\(\) \|\|/.test(ikony) && /\}, true\);/.test(ikony),   // od 30.12.2026 także w pionie (test_historia_pion)
  'pierwsze dotknięcie plakietki tylko ją rozwija (przechwycone przed kartą powiatu), poza historią poziomo bez zmian');
ok(/banZwinT = setTimeout\(\(\) => banRozwin\(false\), 8000\)/.test(ikony), 'rozwinięta plakietka zwija się sama po 8 s');
// 28.12.2026 (user): rozwiniętą plakietkę da się zwinąć samemu — „«” na prawym końcu albo znak; dotknięcie treści otwiera kartę i zwija
ok(/if \(e\.clientX >= r\.right - 40 \|\| e\.target\.closest\("\.znak"\)\) \{\s*e\.stopImmediatePropagation\(\); e\.preventDefault\(\); banRozwin\(false\); return;/.test(ikony)
  && /if \(e\.target\.closest\("\.ban-strz"\)\) \{ banRozwin\(true\); return; \}/.test(ikony) && /banRozwin\(false\);\s*\}, true\);/.test(ikony)
  && /body\.history-mode\.ban-rozwiniety #my-banner::after \{ content: "«"/.test(blok),
  'rozwinięta plakietka: „«” i znak zwijają, strzałki przełączają powiat, treść otwiera kartę i zwija do kwadratu');
ok(/getElementById\("disclaimer"\)\?\.addEventListener\("click", e => \{\s*if \(!ikonyPoziomo\(\) \|\| e\.target\.closest\("#disclaimer-x"\)\) return;/.test(ikony),
  'ikona ostrzeżenia rozwija się dotknięciem, ✕ dalej je chowa');
ok(/getComputedStyle\(c\)\.position !== "fixed"/.test(app) && /let gora = tab\?\.offsetHeight \? tab\.getBoundingClientRect\(\)\.top : m\.bottom;/.test(app),
  'mapa nie liczy ikon w rogu ani ukrytego paska kart jako zasłoniętego dołu (środek uciekał na Turcję)');
ok(/body\.history-mode #tb-info \{[^}]*-webkit-line-clamp: 1;/.test(blok), 'opis chwili w jednej linii');
ok(!/bottom: calc\(118px/.test(blok) && /\.tb-menu-lista \{[^}]*bottom: calc\(var\(--stack-h/.test(blok), 'menu ☰ nad paskiem według jego prawdziwej wysokości (--stack-h)');
ok(/\.tb-menu-tlo \{ position: fixed; inset: 0; z-index: 1250;/.test(blok) && /\.tb-menu-lista \{ position: fixed; z-index: 1260;/.test(blok),
  'tło menu na całym ekranie pod menu, nad mapą i kartą obiektu (karta ma 1200)');
ok(/body\.history-mode\.panel-open #timebar/.test(blok), 'przy otwartej liście sygnałów pasek przechodzi na trzy wiersze (nie wychodzi poza ekran)');
ok(/body\.history-mode #disclaimer \{[^}]*font-size: max\(11px, 0\.55rem\) !important/.test(blok) && !/body\.history-mode #disclaimer \{[^}]*display: none/.test(blok),
  'ostrzeżenie „źródło nieoficjalne” zostaje, tylko mniejsze');

console.log('3. Menu przekazuje kliknięcia prawdziwym przyciskom');
const kod = app.slice(app.indexOf('const TB_POZIOMO ='), app.indexOf('/* Wiek meldunku z migawki'));
ok(/akcja: klik\('#tb-controls \[data-act="prev-alarm"\]'\)/.test(kod) && /akcja: klik\('#tb-controls \[data-act="next-alarm"\]'\)/.test(kod),
  'skoki do alarmów klikają przyciski z #tb-controls');
ok(/wyl: prev < 0/.test(kod) && /wyl: next < 0/.test(kod) && /prevAlarmIdx\(idx\)/.test(kod), 'wyłączone, gdy alarmu przed/po nie ma (jak oryginalne przyciski)');
ok(/for \(const id of \["tab-map", "btn-panel", "btn-grota", "tab-more"\]\)/.test(kod) && /getComputedStyle\(b\)\.display === "none"\) continue/.test(kod)
  && /akcja: \(\) => b\.click\(\)/.test(kod), 'karty z dolnego paska, ukryte (GROTA na stronie) pominięte, klik w prawdziwą kartę');
ok(/b\.addEventListener\("click", e => \{ e\.stopPropagation\(\); tbMenuZamknij\(false\); p\.akcja\(\); \}\)/.test(kod), 'wybór zamyka menu i dopiero potem wykonuje akcję');

console.log('4. Zamykanie — tylko to, co trzeba');
ok(/for \(const typ of \["pointerdown", "mousedown", "touchstart"\]\)\s*tbMenuTlo\.addEventListener\(typ, e => \{ e\.stopPropagation\(\); if \(e\.cancelable\) e\.preventDefault\(\); \}/.test(kod)
  && /tbMenuTlo\.addEventListener\("click", e => \{ e\.stopPropagation\(\); e\.preventDefault\(\); tbMenuZamknij\(false\); \}\)/.test(kod),
  'dotknięcie tła nie dochodzi do mapy (karta obiektu, przesunięcie) — tylko zamyka menu');
// 27.12.2026: drugie dotknięcie ☰ na telefonie nie zamykało menu — preventDefault na touchstart tła wyłącza „click”
ok(/tbMenuTlo\.addEventListener\("pointerup", e => \{[\s\S]{0,200}tbMenuBtn\.getBoundingClientRect\(\);\s*tbMenuZamknij\(/.test(kod),
  'tło zamyka menu przy podniesieniu palca (pointerup), także dotknięciem w miejscu ☰');
ok(/for \(const el of \[tbMenuBtn, tbMenuLista, document\.getElementById\("wykres12"\)\]\)\s*el\?\.addEventListener\("pointerdown"/.test(kod),
  '☰, menu i panel wykresu nie uruchamiają wspólnego zamykania karty i listy sygnałów');
ok(/if \(e\.key !== "Escape"\)/.test(kod) && /if \(tbMenuOtwarte\(\)\) \{ tbMenuZamknij\(true\); e\.preventDefault\(\); e\.stopImmediatePropagation\(\); \}/.test(kod) && /\}, true\);/.test(kod),
  'Esc zamyka najpierw menu, potem panel wykresu — i nic więcej (przechwycony przed innymi)');
ok(/ArrowDown/.test(kod) && /ArrowUp/.test(kod), 'strzałki przechodzą po pozycjach menu');
ok(/TB_POZIOMO\?\.addEventListener\?\.\("change", \(\) => \{ if \(!TB_POZIOMO\.matches\) \{ tbMenuZamknij\(false\); tbWykres\(false\); \}/.test(kod), 'obrót do pionu zamyka menu i panel wykresu');
ok(/function exitHistory\(\) \{\s*tbMenuZamknij\(false\); tbWykres\(false\);/.test(app), 'wyjście z historii zamyka menu i panel wykresu');
const wstecz = app.slice(app.indexOf('window.straznikBack = function'), app.indexOf('window.straznikBack = function') + 1500);
ok(/if \(tbMenuOtwarte\(\)\) \{ tbMenuZamknij\(false\); return true; \}\s*if \(document\.body\.classList\.contains\("tb-wykres"\)\) \{ tbWykres\(false\); return true; \}/.test(wstecz)
  && wstecz.indexOf('tbMenuOtwarte()') < wstecz.indexOf('window.Grota?.widoczny'), '„wstecz” Androida zamyka menu i panel wykresu, zanim zajmie się Grotą i kartą');
ok(/tbWykresByl = !document\.getElementById\("w12-cialo"\)\.hidden/.test(kod) && /wykres12Ustaw\(!!tbWykresByl\)/.test(kod) && !/localStorage\.setItem\("straznik_wykres12"/.test(kod),
  'panel wykresu po zamknięciu przywraca stan sprzed otwarcia i nie zmienia zapamiętanego wyboru');

console.log('5. Wykres pod suwakiem');
ok(/function wykres12Os\(\)/.test(kod) && /if \(!w12 \|\| !histMode \|\| !TB_POZIOMO\?\.matches\) \{ svg\.innerHTML = ""; return; \}/.test(kod), 'rysowany tylko w historii w poziomie');
ok(/svg\.style\.left = `\$\{Math\.round\(r\.left - rzad\.left\)\}px`/.test(kod), 'w szerokości samego suwaka — ta sama oś czasu');
ok(/wykres12Rysuj\(document\.getElementById\("w12-mini"\), 110, 22, true\);\s*wykres12RysujDuzy\(\);\s*wykres12Os\(\);/.test(app), 'odświeżany razem z wykresem 12 h');

if (bledy) { console.log(`\nBŁĘDY: ${bledy}`); process.exit(1); }
console.log('\nOK - historia w poziomie: pasek i menu w rogu');
