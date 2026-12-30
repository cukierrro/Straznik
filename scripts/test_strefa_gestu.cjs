// iPhone: machnięcie od dolnej krawędzi (wyjście do ekranu głównego) nie przewija mapy (30.12.2026, zgłoszenie użytkownika).
// Przezroczysty pas o wysokości wcięcia u dołu przejmuje dotyk, zanim trafi do mapy. Uruchomienie: node scripts/test_strefa_gestu.cjs
const fs = require('fs');
const html = fs.readFileSync('frontend/index.html', 'utf8'), css = fs.readFileSync('frontend/style.css', 'utf8');
let bledy = 0;
const ok = (w, opis) => { console.log((w ? 'OK   ' : 'BLAD ') + opis); if (!w) bledy++; };
const iMapa = html.indexOf('<div id="map"></div>'), iPas = html.indexOf('<div id="strefa-gestu" aria-hidden="true"></div>');
ok(iMapa > 0 && iPas > iMapa, 'pas gestu w dokumencie za mapą (nad nią), ukryty przed czytnikiem ekranu');
ok(/#strefa-gestu \{ display: none; \}/.test(css), 'domyślnie (Android, komputer) pasa nie ma');
const r = css.match(/\.ios-app #strefa-gestu, \.ua-ios #strefa-gestu \{([^}]*)\}/);
ok(!!r, 'pas tylko na iPhonie/iPadzie — w aplikacji i w Safari');
if (r) {
  ok(/position: fixed; left: 0; right: 0; bottom: 0;/.test(r[1]), 'przy samej dolnej krawędzi, na całą szerokość');
  ok(/height: var\(--safe-b\);/.test(r[1]), 'wysokość = wcięcie u dołu (kreska gestu); nie wchodzi na pasek zakładek ani historię w poziomie');
  ok(/touch-action: none;/.test(r[1]) && /z-index: 39;/.test(r[1]), 'przejmuje dotyk (touch-action none), pod paskiem zakładek (z-index 40)');
}
const tab = css.match(/#tabbar \{\s*position: fixed;[^}]*z-index: (\d+)/);
ok(tab && +tab[1] > 39, `pasek zakładek nad pasem gestu (z-index ${tab && tab[1]})`);
if (bledy) { console.log(`\nBŁĘDY: ${bledy}`); process.exit(1); }
console.log('\nOK - pas gestu na dole iPhone’a nie przewija mapy');
