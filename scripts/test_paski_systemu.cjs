// Paski systemu Androida — zalecenie Google Play dla wersji 155 („wyświetlanie bez ramki”), 26.12.2026.
// Sprawdzone na emulatorze Android 16 (WebView 133, tryb jasny): pod paskiem stanu i gestów były dwa
// białe pasy, a ikony paska stanu ciemne na ciemnej mapie.
//   1. AlarmActivity woła przestarzałe setNavigationBarColor tylko poniżej Androida 15 (SDK 35);
//   2. motyw aplikacji ma ciemne tło okna — to ono jest pod paskami, gdy Capacitor odsuwa treść
//      (WebView < 140);
//   3. Capacitor SystemBars ma styl DARK: jasne ikony paska stanu niezależnie od trybu systemu.
// Uruchomienie: node scripts/test_paski_systemu.cjs
const fs = require('fs');
const path = require('path');
const A = path.join(__dirname, '..', 'android-app');
let bledy = 0;
const ok = (w, o) => { console.log(w ? '  OK  ' : '  BŁĄD', o); if (!w) bledy++; };

const alarm = fs.readFileSync(path.join(A, 'android/app/src/main/java/pl/straznik/app/AlarmActivity.java'), 'utf8');
const wywolania = alarm.split('\n').filter((l) => /setNavigationBarColor\(/.test(l) && !/^\s*\/\//.test(l));
ok(wywolania.length > 0 && wywolania.every((l) => /Build\.VERSION\.SDK_INT < Build\.VERSION_CODES\.VANILLA_ICE_CREAM/.test(l)),
  'AlarmActivity: setNavigationBarColor tylko poniżej Androida 15');
ok(!/setStatusBarColor\(/.test(alarm), 'AlarmActivity: bez przestarzałego setStatusBarColor');
const javy = fs.readdirSync(path.join(A, 'android/app/src/main/java/pl/straznik/app')).filter((f) => f.endsWith('.java'));
const inne = javy.filter((f) => f !== 'AlarmActivity.java' && /set(Navigation|Status)BarColor\(/.test(fs.readFileSync(path.join(A, 'android/app/src/main/java/pl/straznik/app', f), 'utf8')));
ok(inne.length === 0, `żadna inna klasa nie ustawia koloru pasków (${inne.join(', ') || 'brak'})`);

const style = fs.readFileSync(path.join(A, 'android/app/src/main/res/values/styles.xml'), 'utf8');
const motyw = style.match(/<style name="AppTheme\.NoActionBar"[\s\S]*?<\/style>/)?.[0] || '';
ok(/<item name="android:windowBackground">@color\/tlo_startowe<\/item>/.test(motyw), 'motyw aplikacji: ciemne tło okna pod paskami systemu');
const kolory = fs.readFileSync(path.join(A, 'android/app/src/main/res/values/kolory_startowe.xml'), 'utf8');
ok(/<color name="tlo_startowe">#0B162A<\/color>/i.test(kolory), 'tło okna = granat planszy startowej (#0B162A)');

const cfg = JSON.parse(fs.readFileSync(path.join(A, 'capacitor.config.json'), 'utf8'));
ok(cfg.plugins?.SystemBars?.style === 'DARK', 'Capacitor SystemBars: styl DARK (jasne ikony paska stanu)');
ok(cfg.android?.backgroundColor?.toUpperCase() === '#0B162A', 'tło WebView w tym samym granacie');

if (bledy) { console.log(`\nBŁĘDY: ${bledy}`); process.exit(1); }
console.log('\nOK - paski systemu Androida');
