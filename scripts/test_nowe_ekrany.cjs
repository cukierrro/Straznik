// Nowe ekrany (18.12.2026, projekt Codexa 01–32, od 1.8.22 domyślne). Pilnuje: że nic z nich nie
// działa bez przełącznika, że żadna opcja nie znika, że „POTWIERDZAM” jest widoczne od razu
// i że kolory zostają przy swoich znaczeniach.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const FRONT = path.join(__dirname, '..', 'frontend');
const czytaj = (p) => fs.readFileSync(path.join(FRONT, p), 'utf8').replace(/\r\n/g, '\n');
const css = czytaj('nowe-ekrany.css'), js = czytaj('nowe-ekrany.js'), app = czytaj('app.js'), html = czytaj('index.html'), mapa = czytaj('nowa-mapa.js');
let bledy = 0;
const ok = (w, o) => { console.log(w ? '  OK  ' : '  BŁĄD', o); if (!w) bledy++; };
const bez = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes [\w-]+ \{(?:[^{}]*\{[^{}]*\})*\s*\}/g, '').replace(/url\("[^"]*"\)/g, 'url()');
const reguly = [...bez.matchAll(/([^{};@]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]]);
const regula = (sel) => reguly.filter(([s]) => s.split(',').some((x) => x.trim() === sel)).map(([, t]) => t).join(';');

console.log('1. Tylko za przełącznikiem');
ok(/<link rel="stylesheet" href="nowe-ekrany\.css\?v=/.test(html) && /classList\[wlaczona \? "add" : "remove"\]\("nowa-mapa"\)/.test(mapa),
  'arkusz jest w stronie, a działa tylko pod klasą nowa-mapa');
ok(reguly.length > 250 && reguly.every(([s]) => s.split(',').every((x) => /body\.nowa-mapa/.test(x))), `każda reguła pod body.nowa-mapa (${reguly.length})`);
const uzycia = app.split('\n').filter((l) => /NoweEkrany/.test(l));
ok(uzycia.length >= 8 && uzycia.every((l) => /nowaMapa/.test(l)), 'app.js sięga po nowe ikony wyłącznie przy włączonej nowej mapie');
ok(/if \(nowaMapa\) \{[^\n]*NoweEkrany\?\.zainstaluj\(UI, nowaMapa\); renderPanel\(\); \}/.test(app), 'moduł instalowany razem z nową mapą');

console.log('2. Nic nie znika');
const ukryte = reguly.filter(([, t]) => /display:\s*none/.test(t)).map(([s]) => s.replace(/body\.nowa-mapa(\.[\w-]+)*\s*/g, ''));
const wolno = [/^\.src-head i$/, /set-wstecz::before/, /#about \.about-logo::before/, /about-logo::after/, /places-head \.eyebrow/, /places-actions > span/, /about-tab td:first-child:empty/, /#watch-h > span/,
  /\.tb-mode \.tb-ico/, /data-act="(start|end)"/, /#ne-rozwin/, /#my-banner\.hidden/, /\.lk-zegar/, /\.logo-dot/, /alarm-signals:empty/, /ne-miesci/, /brand-host span/];
const obce = ukryte.flatMap((s) => s.split(',')).map((x) => x.trim()).filter((x) => !wolno.some((re) => re.test(x)));
ok(obce.length === 0, 'arkusz chowa tylko ozdoby i dublety' + (obce.length ? ': ' + obce.join(' | ') : ''));
ok(/wzor\.click\(\)/.test(js) && /odbij/.test(js), '„−12 h” i „koniec” przy suwaku wołają te same przyciski Historii');

console.log('3. Ekran alarmu');
const ack = regula('body.nowa-mapa #alarm-ack');
ok(/position: sticky/.test(ack) && /bottom: 0/.test(ack) && /min-height: 68px/.test(ack) && /background: #bf1634/.test(ack), '„POTWIERDZAM” przyklejone u dołu, duże, białe na czerwonym');
ok(html.indexOf('id="alarm-ack"') < html.indexOf('id="alarm-signals"'), 'w dokumencie stoi przed listą sygnałów — czytnik trafia na nie od razu');
ok(/@media \(max-height: 520px\)[\s\S]*#alarm-ack \{ position: fixed/.test(bez), 'telefon poziomo: przycisk stale widoczny po prawej');

ok(/ne-alarm 1\.1s infinite/.test(regula('body.nowa-mapa .alarm-box')) && /animation: none/.test(regula('body.nowa-mapa #alarm-overlay.wyciszony .alarm-box')),
  'ekran alarmu miga (widać go bez dźwięku), po wyciszeniu przestaje');

console.log('4. Znaczenie kolorów');
ok(/\.led \{ --green: #3ddc84; --red: #ff4d5e; \}/.test(css) && !/\.led\.(ok|err) i/.test(css), 'diody źródeł bez zmian: zielone i czerwone kółka');
ok(/level-high \.znak \{ --ik: var\(--ik-alarm\)/.test(css) && /level-elevated \.znak \{ --ik: var\(--ik-uwaga\)/.test(css), 'poziom: znak razem z kolorem, nie sam kolor');
ok(/#timebar \{[^}]*#554f79/.test(css) && /--ne-hist: #bca6ff/.test(css), 'historia ma własny kolor');
const brakIkon = [...new Set([...css.matchAll(/var\(--ik-([\w-]+)\)/g)].map((m) => m[1]))].filter((n) => !css.includes(`--ik-${n}: url("data:image/svg+xml,`));
ok(brakIkon.length === 0, 'każda użyta ikona jest w arkuszu' + (brakIkon.length ? ': ' + brakIkon : ''));
ok(!/https?:\/\/(?!www\.w3\.org)/.test(css.replace(/%3A%2F%2F/g, '://')) && !/@import/.test(css), 'bez adresów zewnętrznych');

console.log('5. Starsze telefony (Chrome 80)');
ok(!/\binset:|aspect-ratio|color-mix|@layer|@container/.test(bez), 'bez inset, aspect-ratio i color-mix');
ok(!/backdrop-filter:\s*blur/.test(bez), 'bez rozmycia tła');
ok(!/\.replaceChildren\(|\.replaceAll\(|structuredClone|\.at\(/.test(js + czytaj('nowa-legenda.js')), 'nowe moduły bez metod nowszych niż Chrome 80');

console.log('6. Ikony źródeł');
const okno = { document: { getElementById: () => null, querySelector: () => null }, setTimeout };
vm.createContext(okno); vm.runInContext('var window = this;\n' + js, okno);
const N = okno.NoweEkrany, zr = (s) => (N.ikonaSygnalu(s).match(/ne-z-([\w-]+)/) || [])[1];
ok(zr({ source: 'rcb', event_type: 'rcb_alert' }) === 'rcb' && zr({ source: 'rcb', event_type: 'rso_alert' }) === 'rso' && zr({ source: 'rcb' }) === 'rcb', 'RCB i RSO mają osobne znaki');
ok(['media', 'adsb', 'pansa', 'neighbours', 'spillover', 'ua_alert', 'neptun', 'test', ''].every((s) => css.includes(`.ne-z-${zr({ source: s })} `)), 'każde źródło ma znak, nieznane też');
ok(N.bezZegara('⏱ <1 min · ⏱ 5') === '<1 min · 5', 'emoji zegara znika, liczby zostają');

if (bledy) { console.log(`\n${bledy} błędów`); process.exit(1); }
console.log('\nOK - nowe ekrany');
