// Tłumaczenie statyczne nie nadpisuje napisu „Jestem tu (…)” przycisku GROTY (emulator 13.12.2026).
// Po angielsku i ukraińsku alarm otwarty jeszcze przed DOMContentLoaded miał z app.js napis
// „I'm here (Rodzice) — where to shelter”, a translateStatic() z i18n.js zamieniał go potem na
// ogólne „Where to shelter”. Po polsku translateStatic nic nie robi, więc tam błędu nie było.
// Test uruchamia prawdziwy translateStatic na makiecie dokumentu.
// Uruchomienie: node scripts/test_i18n_alarm_grota.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'frontend/i18n.js'), 'utf8');

const bledy = [];
function sprawdz(warunek, opis) {
  console.log((warunek ? '  OK   ' : '  BŁĄD ') + opis);
  if (!warunek) bledy.push(opis);
}

function uruchom(jezyk, napis) {
  const span = { textContent: napis };
  const pusty = () => null;
  const el = () => ({ setAttribute() {}, hasAttribute: () => false, removeAttribute() {}, style: {}, classList: { add() {}, remove() {}, toggle() {} },
                      querySelector: pusty, querySelectorAll: () => [], closest: pusty, textContent: '', innerHTML: '', firstChild: null });
  let gotowe = null;
  const document = {
    documentElement: {}, title: '', body: {},
    createTreeWalker: () => ({ nextNode: () => false, currentNode: null }),
    getElementById: pusty,
    querySelector: (s) => (s === '#alarm-grota span' ? span : null),
    querySelectorAll: () => [],
    addEventListener: (typ, f) => { if (typ === 'DOMContentLoaded') gotowe = f; },
    createElement: el,
  };
  const ctx = { document, window: {}, console, navigator: { languages: [jezyk], language: jezyk },
                localStorage: { getItem: (k) => (k === 'straznik_lang' ? jezyk : null), setItem() {} },
                NodeFilter: { SHOW_TEXT: 4 }, setTimeout, Intl, Date, JSON, Math, Object, Array, String, RegExp };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  try { gotowe && gotowe(); } catch (e) { /* makieta nie ma reszty elementów — liczy się nasz przycisk */
    if (!/Cannot read|is not a function|null/.test(String(e))) throw e; }
  return span.textContent;
}

console.log('1. Napis z app.js zostaje');
sprawdz(uruchom('en', "I'm here (Rodzice) — where to shelter") === "I'm here (Rodzice) — where to shelter",
  'EN: „I\'m here (Rodzice) — where to shelter” nie jest nadpisywany');
console.log('2. Polski oryginał z index.html jest tłumaczony');
sprawdz(uruchom('en', 'Gdzie się schronić') === 'Where to shelter', 'EN: „Gdzie się schronić” → „Where to shelter”');
console.log('3. Źródło');
sprawdz(!/set\("#alarm-grota span"/.test(src), 'i18n.js nie ustawia #alarm-grota span bezwarunkowo');

if (bledy.length) { console.log(`\n${bledy.length} błędów`); process.exit(1); }
console.log('\nWszystko OK');
