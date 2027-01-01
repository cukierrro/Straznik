// Lustro scripts/test_media_po_zdarzeniu.py na frontend/engine.js (przegląd 01.01.2027):
// tytuł o następstwach zeruje artykuł, a „W Lublinie zawyły syreny” już nie.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const storage = new Map();
const context = vm.createContext({
  console, URL, setTimeout, clearTimeout, setInterval, clearInterval,
  localStorage: {
    getItem: key => storage.has(key) ? storage.get(key) : null,
    setItem: (key, value) => storage.set(key, String(value)),
  },
});
const source = fs.readFileSync('frontend/engine.js', 'utf8');
vm.runInContext(source + '\nthis.TestEngine = Engine;', context);
const Engine = context.TestEngine;

const T = '2026-12-27T07:00:00Z';
function wynik(tytul) {
  const s = {
    id: 1, t: Date.parse(T), ts: T, source: 'media', event_type: 'media_keywords',
    voivodeship: 'lubelskie', points: 1.0, title: `Media: „${tytul}”`, details: {},
  };
  return Engine.accumulate([s], Date.parse(T) + 60000).lubelskie.score;
}

test('relacje po zdarzeniu nie podnoszą wyniku', () => {
  for (const tytul of [
    'Dron z pakunkiem spadł w Lubaczowie. Komunikat Prokuratury Okręgowej w Lublinie - Lublin112',
    'Polska zmienia procedury. Obcy obiekt będzie można zestrzelić bez wizualnej identyfikacji',
    'Upadek drona w powiecie hrubieszowskim. Dlaczego go nie zestrzelono? [ZDJĘCIA]',
    'Na Podkarpaciu zawyły syreny odwołujące zagrożenie z powietrza! - wBieszczady',
    'Poznań: Zawyły syreny, odezwały się kościelne dzwony',
    'Syreny nie zawyły w dziesięciu powiatach',
  ]) assert.equal(wynik(tytul), 0, tytul);
});

test('relacja z trwającego alarmu liczy się (miejscownik na -nie)', () => {
  for (const tytul of [
    'W Lublinie zawyły syreny. Jest alert RCB - TOK FM',
    'W Szczecinie zawyły syreny alarmowe',
    'TERAZ! Zawyły syreny alarmowe na Podkarpaciu. Co zrobić, gdy słyszymy taki sygnał?',
    'Dron spadł pod Hrubieszowem. Służby na miejscu',
  ]) assert.ok(wynik(tytul) > 0, tytul);
});
