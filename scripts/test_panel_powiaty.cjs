// Panel Sygnały z powiatami (1.8.12, frontend/panel-powiaty.js + serwer `state_pow`).
// Decyzja usera 22.11.2026 po prototypie na emulatorze: strony „Powiaty” / „Województwa”
// (zakładki, strzałki, przesunięcie palcem), na szerokim ekranie dwie kolumny; rozbicie
// punktów powiatu pobierane DOPIERO po rozwinięciu powiatu.
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const czytaj = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const app = czytaj('frontend', 'app.js');
const mod = czytaj('frontend', 'panel-powiaty.js');
const html = czytaj('frontend', 'index.html');
const css = czytaj('frontend', 'style.css');
let bledy = 0;
const ok = (w, opis) => { console.log((w ? '  OK   ' : '  BLAD ') + opis); if (!w) bledy++; };

console.log('1. Wczytanie i podpięcie');
const iApp = html.indexOf('<script src="app.js?v='), iMod = html.indexOf('<script src="panel-powiaty.js?v=');
ok(iApp > 0 && iMod > iApp, 'panel-powiaty.js wczytywany po app.js, z kluczem wersji');
const rp = app.slice(app.indexOf('function renderPanel()'), app.indexOf('/* Zasięg obu list obiektów w panelu'));
ok(/renderObservationLists\(state\);\s*\n\s*\/\/[^\n]*\n\s*if \(typeof window\.rysujPanelPowiatow === "function"\) window\.rysujPanelPowiatow\(\);\s*\n\}/.test(rp),
  'renderPanel kończy się dorysowaniem strony „Powiaty”');
const rh = app.slice(app.indexOf('function renderHistoryPanel('), app.indexOf('document.getElementById("btn-history").onclick'));
ok(/window\.rysujPanelPowiatow\(\);\s*\n\}\s*$/.test(rh.trim() + '\n'), 'renderHistoryPanel też (powiaty z wybranej chwili)');
ok(/window\.rysujPanelPowiatow = rysujPanelPowiatow;/.test(mod), 'moduł wystawia rysujPanelPowiatow');
ok(!/window\.renderPanel\s*=/.test(mod), 'moduł nie podmienia renderPanel (jak prototyp) — app.js woła go wprost');

console.log('\n2. Dane i ruch sieciowy');
ok(/fetch\(base \+ "\/api\/state\?part=pow"/.test(mod), 'rozbicie z /api/state?part=pow (ścieżka objęta cache Cloudflare)');
const wywolania = [...mod.matchAll(/pobierzRozbicie\(\)/g)].length;
const def = mod.indexOf('function pobierzRozbicie()');
const syg = mod.slice(mod.indexOf('function sygnalyHTML('), mod.indexOf('const przyciskWoj'));
ok(def > 0 && wywolania === 2 && /pobierzRozbicie\(\);/.test(syg),
  'rozbicie pobierane tylko z rozwiniętego powiatu (sygnalyHTML), nie przy każdym rysowaniu');
ok(/if \(!v \|\| pobieranie \|\| \(rozbicie && rozbicieV === v\)\) return;/.test(mod), 'bez ponownego pobierania tej samej wersji (pow_v) i bez równoległych zapytań');
ok(/if \(histMode\) return `<p class="fineprint">/.test(syg), 'w historii bez rozbicia — tylko na żywo (serwer liczy je dla bieżącej chwili)');
ok(/const dostepne = \(\) => !\(typeof standalone !== "undefined" && standalone\);/.test(mod)
  && /if \(!dost\) \{ strona = 1; ustawStrone\(1\); return; \}/.test(mod), 'bez serwera (tryb wbudowany) panel zostaje przy województwach');
ok(/histMode \? \(powHistoria \|\| \{\}\) : \(state\?\.fusion\?\.powiaty \|\| \{\}\)/.test(mod), 'historia bierze powiaty z migawki, na żywo ze stanu');
// 28.11.2026: migawki niosą punkty poniżej progu (`powiaty_pkt`); bez liczby tylko starsze migawki
ok(/const pkt = histMode \? powHistoriaPkt : \(state\?\.fusion\?\.powiaty_pkt \|\| \{\}\);/.test(mod)
  && /score: pkt \? \(\+pkt\[t\] \|\| 0\) : null/.test(mod) && /p\.score == null \? "" :/.test(mod),
  'w historii punkty poniżej progu z migawki; migawka bez nich — bez liczby (nie „0,0 pkt”)');

console.log('\n3. Strony, gest, dostępność');
ok(/podzialMapy\(\) === "woj" \? 1 : 0/.test(mod), 'strona startowa idzie za podziałem mapy');
ok(/\.pp-strony \{[^}]*touch-action: pan-y;/.test(css), 'pion przewija się natywnie, poziom obsługuje skrypt');
ok(/Math\.abs\(dx\) > strony\.clientWidth \* 0\.15 \|\| szybki/.test(mod) && /Math\.abs\(dx\) > 30 && Date\.now\(\) - t0 < 300/.test(mod),
  'przeskok po 15% szerokości albo po szybkim ruchu (na emulatorze natywne przewijanie łapało tylko wolny)');
ok(/poziomy = Math\.abs\(dx\) > Math\.abs\(dy\)/.test(mod), 'kierunek gestu rozstrzygany na początku — ruch w pionie nie przełącza strony');
ok(/if \(poziomy === null\) poziomy = Math\.abs\(dx\) > 8 && Math\.abs\(dx\) > Math\.abs\(dy\);/.test(mod),
  'gest bez touchmove (szybki ruch na wolnym urządzeniu) też przełącza — kierunek z końca gestu');
ok(/sPow\.toggleAttribute\("inert"/.test(mod) && /sWoj\.toggleAttribute\("inert"/.test(mod), 'niewidoczna strona poza klawiaturą i czytnikiem ekranu');
ok(/role="tablist"/.test(mod) && /role="tab"/.test(mod) && /role="tabpanel"/.test(mod) && /ArrowLeft/.test(mod), 'wzorzec zakładek: role i strzałki klawiatury');
for (const [sel, opis] of [['.pp-zakl', 'zakładka'], ['.pp-strz', 'strzałka'], ['.pp-grupa-head', 'grupa województwa']]) {
  const re = new RegExp(sel.replace('.', '\\.') + ' \\{[^}]*(?:min-)?height: (\\d+)px');
  const m = css.match(re);
  ok(m && +m[1] >= 44, `${opis}: pole dotyku ≥ 44 px (${m ? m[1] : '—'})`);
}
ok(/@media \(prefers-reduced-motion: reduce\) \{ \.pp-strony, \.pp-tor/.test(css), 'bez animacji przy ograniczonym ruchu');
ok(/#panel\.pp-szeroki \{ width: 720px; \}/.test(css) && /const SZEROKI_PX = 1100;/.test(mod), 'szeroki ekran (≥ 1100 px): dwie kolumny');
ok(/body\.panel-open:has\(#panel\.pp-szeroki\) #map-actions \{ right: calc\(720px \+ 22px\); \}/.test(css), 'przyciski mapy nie wchodzą pod szeroki panel');

// Gest wykonany naprawdę: blok obsługi dotyku z modułu uruchomiony na atrapie strony
// (od „let x0” do obsługi resize). Zgłoszenie sesji iOS 22.11.2026: przerwany gest
// (touchcancel zamiast touchend) zostawiał tor przesunięty w pół drogi.
{
  const pocz = mod.indexOf('let x0 = null'), kon = mod.indexOf('window.addEventListener("resize"');
  ok(pocz > 0 && kon > pocz, 'blok gestu odnaleziony w module');
  const blok = mod.slice(pocz, kon);
  const gest = () => {
    const h = {}, wywolane = [];
    const strony = { clientWidth: 400, addEventListener: (n, f) => { h[n] = f; } };
    const tor = { style: {} };
    const ustawStrone = (s, o) => wywolane.push([s, !!(o && o.zapisz)]);
    new Function('strony', 'tor', 'strona', 'ustawStrone', 'szeroki', blok)(strony, tor, 0, ustawStrone, () => false);
    const dotyk = (x, y) => ({ touches: [{ clientX: x, clientY: y }], changedTouches: [{ clientX: x, clientY: y }] });
    return { h, tor, wywolane, dotyk };
  };
  // przerwany w pół drogi: wraca na tę samą stronę, bez zapamiętania wyboru
  let g = gest();
  g.h.touchstart(g.dotyk(300, 100)); g.h.touchmove(g.dotyk(180, 102));
  ok(/translateX/.test(g.tor.style.transform || '') && g.tor.style.transition === 'none', 'w trakcie gestu tor jedzie za palcem');
  ok(typeof g.h.touchcancel === 'function', 'obsługa touchcancel jest');
  if (g.h.touchcancel) g.h.touchcancel({ touches: [], changedTouches: [] });
  ok(g.wywolane.length === 1 && g.wywolane[0][0] === 0 && !g.wywolane[0][1] && g.tor.style.transition === '',
    `przerwany gest: tor wraca od razu na stronę 0, bez zapisu (${JSON.stringify(g.wywolane)})`);
  g.h.touchend(g.dotyk(100, 102));
  ok(g.wywolane.length === 1, 'spóźniony touchend po przerwaniu nie przełącza strony');
  // kontrola: zwykły gest dalej przełącza i zapamiętuje
  g = gest();
  g.h.touchstart(g.dotyk(300, 100)); g.h.touchmove(g.dotyk(180, 102)); g.h.touchend(g.dotyk(180, 102));
  ok(g.wywolane.length === 1 && g.wywolane[0][0] === 1 && g.wywolane[0][1], 'kontrola: dokończony gest w lewo przechodzi na stronę 1 i ją zapamiętuje');
  // ruch w pionie nie przełącza
  g = gest();
  g.h.touchstart(g.dotyk(300, 100)); g.h.touchmove(g.dotyk(296, 200)); g.h.touchend(g.dotyk(290, 260));
  ok(g.wywolane.length === 1 && g.wywolane[0][0] === 0, 'kontrola: przewijanie w pionie zostawia stronę');
}

// Zgłoszenie 29.11.2026: dotknięcie województwa (mapa, pigułka „mój region”, „Sygnały
// województwa” w karcie powiatu) przy otwartej stronie „Powiaty” przewijało ukryty kontener
// stron w bok — karta województwa ucięta wysokością listy powiatów i nieklikalna (inert).
{
  const oc = app.slice(app.indexOf('function openCard('), app.indexOf('const SOURCE_INFO'));
  const iPrzel = oc.indexOf('pokazStroneWojewodztw'), iPrzew = oc.indexOf('scrollIntoView');
  ok(iPrzel > 0 && iPrzew > iPrzel, 'openCard najpierw przełącza panel na „Województwa”, potem przewija do karty');
  ok(/setTimeout\(\s*przewin\s*,\s*\d+\s*\)/.test(oc), 'po przełączeniu przewijanie czeka na przejazd toru');
  ok(/window\.pokazStroneWojewodztw = \(\) => \{/.test(mod) && /ustawStrone\(1\);\s*\n\s*return true;/.test(mod),
    'moduł wystawia przełączenie na „Województwa” (bez zapisu wyboru)');
  ok(/\.pp-strony \{[^}]*overflow: hidden;[^}]*overflow: clip;/.test(css), 'kontener stron: overflow clip (z hidden dla starszych WebView)');
  ok(/strony\.addEventListener\("scroll"[^\n]*strony\.scrollLeft = 0/.test(mod), 'przewinięcie kontenera w bok cofane od razu');
  const us = mod.slice(mod.indexOf('function ustawStrone('), mod.indexOf('function dopasujWysokosc('));
  ok(/strony\.scrollLeft = 0;/.test(us), 'ustawStrone zeruje przesunięcie kontenera');
}

console.log('\n4. Teksty');
const t3 = [...mod.matchAll(/t3\(((?:"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`)\s*,\s*(?:"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`)\s*,\s*(?:"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`))\)/g)].length;
const wszystkie = [...mod.matchAll(/\bt3\(/g)].length;   // definicja „const t3 = (” do wzorca nie pasuje
ok(t3 === wszystkie && t3 > 20, `każdy tekst w trzech językach (${t3}/${wszystkie})`);
ok(!/[ąćęłńóśźż]/i.test(mod.match(/"Previous panel page"[^)]*/)?.[0] || ''), 'angielski bez polskich znaków (próbka)');

console.log(bledy ? `\nBLEDY: ${bledy}` : '\nWszystko OK');
process.exit(bledy ? 1 : 0);
