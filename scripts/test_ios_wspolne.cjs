// Wspólny kod dla iPhone'a (18.09.2026): co ma zniknąć na iOS i co ma zostać.
// Zmiany zgłosiła sesja iOS w ios-app/POTRZEBNE_ZMIANY_WSPOLNE.md; tu pilnujemy,
// żeby nie wróciły przy kolejnej edycji frontendu.
// Uruchomienie: node scripts/test_ios_wspolne.cjs
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const R = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
// Od 1.8.04 (CSP) skrypty z <head> są osobnymi plikami. Wstawiamy ich treść w miejsce
// <script src>, tak jak wykonuje je przeglądarka — kolejność i „przed pierwszym renderem”
// sprawdzamy dalej na całości.
const html = R('frontend/index.html').replace(/<script src="([\w.-]+\.js)(?:\?[^"]*)?"><\/script>/g,
  (m, f) => fs.existsSync(path.join(__dirname, '..', 'frontend', f)) ? `<script>\n${R('frontend/' + f)}</script>` : m);
const css = R('frontend/style.css');
const app = R('frontend/app.js');

const bledy = [];
function sprawdz(warunek, opis) {
  console.log((warunek ? '  OK   ' : '  BŁĄD ') + opis);
  if (!warunek) bledy.push(opis);
}

console.log('1. Rozpoznanie iPhone’a');
sprawdz(/getPlatform\(\)\s*===\s*"ios"[\s\S]{0,80}classList\.add\("ios-app"\)/.test(html),
  'index.html ustawia klasę ios-app przed pierwszym renderem');
sprawdz(/const IS_IOS = IS_APP && window\.Capacitor\?\.getPlatform\?\.\(\) === "ios"/.test(app),
  'app.js zna IS_IOS');
sprawdz(/\.ios-app \.no-ios[^}]*display: none/.test(css) && /\.ios-app \.android-only|\.ios-app \.no-ios, \.ios-app \.android-only/.test(css),
  'style.css ukrywa .no-ios i .android-only na iOS');

console.log('2. Wsparcie autora poza aplikacją na iOS (App Store 3.1.1a)');
const kawy = [...html.matchAll(/<a[^>]*buycoffee[^>]*>/g)].map(m => m[0]);
// 14.10.2026 (wygląd v4): kawa zeszła z górnego paska do Menu — były trzy linki.
// 27.10.2026 (prośba usera): wróciła na pasek STRONY (#btn-kawa, web-only + no-ios + no-sklep) — są cztery.
sprawdz(kawy.length === 4, `wszystkie linki do kawy odnalezione (${kawy.length})`);
sprawdz(kawy.every(a => /class="[^"]*no-ios/.test(a)), 'każdy link do kawy ma klasę no-ios');
sprawdz(!/no-ios[^>]*>\s*Instrukcja użytkownika/.test(html),
  'neutralny link do instrukcji zostaje w aplikacji');

console.log('3. Rzeczy, których iOS nie potrafi');
for (const id of ['fs-check', 'btn-fullscreen', 'btn-battery', 'ns-volume', 'ns-note', 'btn-sound-settings']) {
  const re = new RegExp(`<[^>]*id="${id}"[^>]*>`);
  const tag = (html.match(re) || [''])[0];
  sprawdz(/class="[^"]*android-only/.test(tag), `#${id} ukryty na iOS`);
}
sprawdz(/<label class="set-switch android-only" for="set-force-volume">/.test(html),
  'przełącznik pełnej głośności ukryty na iOS (plugin zgłasza supported: false)');
for (const id of ['btn-native-test', 'btn-native-test-yellow']) {
  const tag = (html.match(new RegExp(`<[^>]*id="${id}"[^>]*>`)) || [''])[0];
  sprawdz(tag && !/android-only/.test(tag), `#${id} zostaje — na iOS działa`);
}

/* Od 1.7.90 typografia jest w `rem` (regulacja wielkości tekstu, zgłoszenie #4),
   więc pole formularza zapisujemy jako `max(16px, …)`: rośnie razem z ustawieniem,
   ale NIGDY nie spada poniżej 16 px. Test przyjmuje oba zapisy — goły `16px`
   i `max(16px, …)` — i dalej odrzuca każdą wartość mniejszą. */
sprawdz(/@supports \(-webkit-touch-callout: none\)[^}]*\{[\s\S]{0,200}input, select, textarea \{ font-size: (?:16px|max\(\s*16px\s*,)/.test(css),
  'pola formularzy mają co najmniej 16 px na iOS — mniejsze pole przybliża cały ekran i nie da się tego cofnąć');
// Strona WWW nie blokuje powiększania (dostępność). Aplikacja blokuje je od 1.7.72 (czytelnik przypadkiem
// powiększał cały interfejs dwoma palcami), bo tam systemowe Powiększenie/Lupa Androida i iOS działa dalej.
const metaViewport = (html.match(/<meta name="viewport" content="([^"]+)"/) || [])[1] || '';
sprawdz(!/maximum-scale|user-scalable=no/.test(metaViewport),
  'strona WWW nie blokuje powiększania — to psuje dostępność');
sprawdz(/if \(document\.documentElement\.classList\.contains\("native-app"\)\)\s*\n\s*document\.querySelector\('meta\[name="viewport"\]'\)\?\.setAttribute\("content",\s*\n\s*"[^"]*user-scalable=no/.test(html),
  'blokada powiększania tylko w aplikacji');

console.log('4. Wersja, aktualizacje i ostrzeżenia');
sprawdz(/s\.appVersion \|\| s\.iosAppVersion/.test(app), 'wersja iOS brana z iosAppVersion');
sprawdz(/updBtn\.style\.display = UPDATE_CHECK && !IS_IOS/.test(app),
  'przycisk aktualizacji APK ukryty na iOS');
sprawdz(/timeSensitiveAllowed === false/.test(app) && /czasowo zależne/.test(app),
  'ostrzeżenie o powiadomieniach czasowo zależnych (tryb Sen, potwierdzone na urządzeniu)');
sprawdz(/s\.platform === "ios" \? `iOS \$\{esc\(s\.osVersion/.test(app),
  'stopka stanu pokazuje iOS zamiast wersji Androida');
sprawdz(/r\.scheduled === false/.test(app),
  'test natywny nie obiecuje alarmu, gdy powiadomienia są zablokowane');

console.log('4a-bis. Sesja audio przy syrenie (23.09.2026)');
// iPhone wycisza dzwiek WebView przelacznikiem dzwonka (domyslne soloAmbient),
// wiec na czas syreny natywna czesc dostaje sygnal do ustawienia kategorii playback.
// Zolty sygnal uwagi celowo tego nie robi — nie ma przebijac wyciszenia.
sprawdz(/function sesjaAudioAlarmu\(wlacz\)[\s\S]{0,60}if \(!IS_IOS\) return;/.test(app),
  'sesjaAudioAlarmu dziala tylko na iPhonie');
sprawdz(/stopSiren\(\);[\s\S]{0,20}sesjaAudioAlarmu\(true\);/.test(app),
  'syrena prosi o sesje audio przed startem');
sprawdz((app.match(/sesjaAudioAlarmu\(false\)/g) || []).length === 2,
  'sesja zwalniana i po wyciszeniu, i po tescie');
sprawdz(/BG\(\)\?\.dzwiekAlarmu\?\.\(\{ wlacz \}\)/.test(app),
  'wywolanie idzie przez wtyczke natywna, opcjonalnie — bez niej nic sie nie dzieje');

console.log('4b. Teksty w wariancie iOS (B6)');
const i18n = R('frontend/i18n.js');
for (const id of ['onboard-bg-ios', 'alarmy-intro-ios', 'alarm-ios-note', 'dzwiek-ios-note']) {
  const tag = (html.match(new RegExp('<[^>]*id="' + id + '"[^>]*>')) || [''])[0];
  sprawdz(/class="[^"]*ios-only/.test(tag), '#' + id + ' pokazuje się tylko na iPhonie');
  sprawdz(i18n.includes('"#' + id + '"') || i18n.includes('"' + id + '"'), '#' + id + ' ma wersję angielską');
}
sprawdz(/\.ios-only \{ display: none !important; \}/.test(css), 'wariant iOS ukryty poza aplikacją na iPhonie');
// 03.10.2026: akapity w ustawieniach NIE są już tłumaczone po kolejności —
// każdy ma identyfikator. Wcześniej wariant iOS musiał wypadać z selektora
// pozycyjnego, inaczej angielskie teksty szły o jeden akapit za daleko;
// schowanie jednego akapitu pod sekcję rozwijaną dokładnie to wywołało.
// Pilnujemy teraz warunku mocniejszego: żadnego selektora pozycyjnego.
// Komplet tłumaczeń po id sprawdza scripts/test_ustawienia_tlumaczenia.cjs.
sprawdz((i18n.match(/\.set-pane > p\.fineprint/g) || []).length === 0,
  'akapity ustawień tłumaczone po identyfikatorach, nie po kolejności');
sprawdz(/#onboard-bg \.about-body > p:not\(\.ios-only\)/.test(i18n),
  'ekran powitalny też pomija wariant iOS');
sprawdz(/IS_IOS \? "iPhone'a" : "Androida"/.test(app),
  'komunikat o ustawieniach systemu zna obie platformy');

console.log('5. Instrukcja bez zachęty do zapłaty');
for (const p of ['docs/index.html', 'docs/en.html', 'docs/zmiany.html', 'docs/zmiany-en.html']) {
  sprawdz(!R(p).includes('buycoffee'), `${p} bez linku do kawy`);
}
sprawdz(!R('scripts/build_changelog.py').includes('buycoffee'),
  'generator historii zmian też go nie wstawia');
sprawdz(R('docs/index.html').includes('prywatnosc.html'),
  'instrukcja linkuje politykę prywatności (adres wymagany przez App Store)');

console.log('6. Android bez zmian');
sprawdz(/direct_boot_ok=True/.test(R('backend/app/notify.py')),
  'wiadomość dla Androida nadal data-only z direct_boot_ok');
// 28.09.2026: osłona przyjmuje trzeci argument (alarm krytyczny iOS). Pilnujemy
// tego, o co tu chodzi — że blok apns idzie przez _apns_safe, a nie wprost.
sprawdz(/apns=_apns_safe\(topic, data(, critical)?\)/.test(R('backend/app/notify.py')),
  'blok apns dołączony do wiadomości FCM przez osłonę, która nie zabierze alarmu Androidowi');
// Od 1.8.19 build woła scripts/przygotuj_www_android.ps1 (lustro CAŁEGO frontend/ + GROTA
// + sprawdzenie wyniku) — liczy się skutek: wszystkie skrypty strony trafiają do APK.
const bat = R('1_buduj_i_testuj.bat');
const ps1 = R('scripts/przygotuj_www_android.ps1');
sprawdz(bat.includes('copy /y "%REPO%\\frontend\\*.js"')
  || (bat.includes('scripts\\przygotuj_www_android.ps1')
      && /robocopy \(Join-Path \$repo "frontend"\) \$www \/MIR/.test(ps1)),
  'build APK kopiuje wszystkie skrypty strony, w tym kontur Polski');

console.log();
if (bledy.length) {
  console.log('BŁĘDY:', bledy.length);
  bledy.forEach(b => console.log(' -', b));
  process.exit(1);
}
console.log('OK: iOS bez elementów Androida i bez linków do płatności, Android nietknięty.');
