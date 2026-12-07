// Test natywny alarmu uprzedza PRZED testem, czy zagra przy wyciszeniu (11.10.2026).
//
// Zgłoszenie z iPhone'a: „nie przychodzi alert”. Czerwony test szedł zawsze jako
// zwykłe powiadomienie, więc wyciszony iPhone milczał — także u ludzi ze zgodą na
// alarm krytyczny, u których prawdziwy czerwony zagrałby. Strona natywna iOS (sesja
// iOS) zwraca teraz {scheduled, critical, silentRisk}; wspólny app.js mówi to
// człowiekowi, zanim odłoży telefon, i przekazuje język treści testu.
// Android zwraca undefined — zachowanie bez zmian.
//
// Uruchomienie: node scripts/test_test_natywny_uprzedzenie.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const APP = fs.readFileSync('frontend/app.js', 'utf8');
// koniec funkcji = pierwsza klamra w kolumnie 0 (CRLF na Windows, LF w repo)
const kod = APP.slice(APP.indexOf('async function nativeTest(')).match(/^[\s\S]*?\r?\n\}/)[0];

function uruchom(wynik, lang = 'pl') {
  const z = { toasty: [], wywolania: [] };
  const ctx = vm.createContext({
    BG: () => ({ testNativeAlarm: async (o) => { z.wywolania.push(o); return wynik; } }),
    blockedByAlertsOff: () => false,
    document: { getElementById: () => ({ close() {} }) },
    myVoiv: () => 'podkarpackie',
    toast: (m) => z.toasty.push(m),
    UI: { lang, t: (pl, en, uk) => ({ pl, en, uk })[lang] },
  });
  vm.runInContext(kod + '\nthis.nativeTest = nativeTest;', ctx);
  return { nativeTest: ctx.nativeTest, z };
}

test('Android (undefined): jak dotąd — 5 sekund, można zablokować ekran', async () => {
  const { nativeTest, z } = uruchom(undefined);
  await nativeTest('high');
  assert.equal(z.toasty.length, 1);
  assert.match(z.toasty[0], /zablokować ekran/);
});

test('iOS bez zgody na alarm krytyczny: uprzedza o ciszy i wskazuje przycisk', async () => {
  const { nativeTest, z } = uruchom({ scheduled: true, silentRisk: true });
  await nativeTest('high');
  assert.equal(z.toasty.length, 1, 'jeden komunikat, nie dwa');
  assert.match(z.toasty[0], /wyciszonym iPhonie będzie cichy/);
  assert.match(z.toasty[0], /„Włącz alarm mimo wyciszenia”/);
  assert.match(APP, /T\("Włącz alarm mimo wyciszenia",/, 'nazwa przycisku zgodna z prawdziwą etykietą');
});

test('iOS ze zgodą: mówi, że zagra mimo wyciszenia', async () => {
  const { nativeTest, z } = uruchom({ scheduled: true, critical: true });
  await nativeTest('high');
  assert.equal(z.toasty.length, 1);
  assert.match(z.toasty[0], /także przy wyciszonym telefonie/);
});

test('zablokowane powiadomienia nadal mają pierwszeństwo', async () => {
  const { nativeTest, z } = uruchom({ scheduled: false, silentRisk: true });
  await nativeTest('high');
  assert.equal(z.toasty.length, 1);
  assert.match(z.toasty[0], /zablokowane/);
});

test('język trafia do strony natywnej; komunikaty w EN i UK', async () => {
  const en = uruchom({ scheduled: true, silentRisk: true }, 'en');
  await en.nativeTest('high');
  assert.equal(en.z.wywolania[0].lang, 'en');
  assert.match(en.z.toasty[0], /“Turn on alert despite silent mode”/);
  // 15.10.2026: etykieta bez „🔊” (jak PL, przyciski bez emoji) — komunikat cytuje ją dosłownie
  assert.match(APP, /"Turn on alert despite silent mode", "Увімкнути тривогу/, 'nazwa EN zgodna z etykietą przycisku');
  const uk = uruchom({ scheduled: true, critical: true }, 'uk');
  await uk.nativeTest('high');
  assert.equal(uk.z.wywolania[0].lang, 'uk');
  assert.match(uk.z.toasty[0], /справжня червона тривога/);
});

/* Do 1.8.18 alarm przychodził zawsze po polsku i aplikacja oraz instrukcje mówiły to wprost.
   Od 1.8.19 (push z danymi, pole `tresc`) tekst alarmu przychodzi w języku aplikacji,
   a powody (tytuły sygnałów) zostają po polsku. Pilnujemy, żeby obie strony mówiły
   to samo co kod — i żeby stare zdanie „zawsze po polsku” nie wróciło. */
test('język alarmu — powiedziany w aplikacji i w instrukcjach EN/UK/iPhone tak jak działa', () => {
  const I18N = fs.readFileSync('frontend/i18n.js', 'utf8');
  assert.ok(I18N.includes('From 1.8.19 the alert text comes in the app language; the reasons (signal titles) stay in Polish.'), 'nota EN przy teście');
  assert.ok(I18N.includes('Від 1.8.19 текст тривоги приходить мовою застосунку; причини (назви сигналів) залишаються польською.'), 'nota UK przy teście');
  assert.ok(!I18N.includes('Real alerts arrive in Polish, whatever the app language.'), 'bez starej noty EN');
  assert.ok(!I18N.includes('Справжні тривоги приходять польською, незалежно від мови застосунку.'), 'bez starej noty UK');
  for (const [plik, zdanie, stare] of [
    ['docs/en.html', '<b>Alerts in the app language (from 1.8.19).</b>', '<b>Alerts arrive in Polish.</b>'],
    ['docs/iphone-en.html', '<b>Alerts in the app language (from 1.8.19).</b>', '<b>Alerts arrive in Polish.</b>'],
    ['docs/uk.html', '<b>Тривоги мовою застосунку (від 1.8.19).</b>', '<b>Тривоги приходять польською.</b>']]) {
    const tekst = fs.readFileSync(plik, 'utf8');
    assert.ok(tekst.includes(zdanie), plik);
    assert.ok(!tekst.includes(stare), `${plik}: bez starego „zawsze po polsku”`);
  }
  // to, co instrukcje obiecują, robi kod: Android czyta teksty push w języku aplikacji
  const ALARMS = fs.readFileSync('android-app/android/app/src/main/java/pl/straznik/app/Alarms.java', 'utf8');
  assert.match(ALARMS, /public\/push-teksty\.json/, 'Alarms.java czyta push-teksty.json');
  assert.ok(fs.existsSync('frontend/push-teksty.json'), 'frontend/push-teksty.json istnieje');
});

test('instrukcja UK nazywa przycisk testu tak jak aplikacja', () => {
  const I18N = fs.readFileSync('frontend/i18n.js', 'utf8');
  const UK = fs.readFileSync('docs/uk.html', 'utf8');
  assert.ok(I18N.includes('"▶ Тест: червона системна (через 5 с)"'));
  assert.ok(!UK.includes('червоний нативний'), 'stara, nieistniejąca etykieta');
  assert.ok(UK.includes('<kbd>▶ Тест: червона системна</kbd>'));
});
