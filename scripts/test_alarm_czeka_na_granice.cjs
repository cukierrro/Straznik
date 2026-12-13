// Otwarta aplikacja na torze powiatów czeka z alarmem na granice powiatów (emulator 13.12.2026).
// Odtworzenie 12.12 21:05: czerwony w powiecie chełmskim (miejsce „Rodzice”), Lublin i zamojski
// żółte, województwo lubelskie czerwone. Pierwszy stan z serwera przyszedł przed plikiem granic,
// powiatyWStanie() zwróciło „brak powiatów” i aplikacja pokazała alarm WOJEWÓDZTWA
// („woj. lubelskie, Twoje miejsce: Dom, Rodzice, Praca”). Test pilnuje:
//   1. bez granic na torze powiatów: żadnego alarmu, dopóki granice się nie wczytają,
//   2. po wczytaniu: alarm POWIATU chełmskiego (z TERYT), nie województwa,
//   3. granice nie wczytały się: alarm województwa jak dotąd (nic nie przepada),
//   4. tor województw: bez czekania, jak dotąd.
// Uruchomienie: node scripts/test_alarm_czeka_na_granice.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'frontend/app.js'), 'utf8');
const cut = (a, b) => {
  const i = src.indexOf(a);
  if (i < 0) throw new Error('brak w app.js: ' + a);
  return src.slice(i, src.indexOf(b, i));
};

const bledy = [];
function sprawdz(warunek, opis) {
  console.log((warunek ? '  OK   ' : '  BŁĄD ') + opis);
  if (!warunek) bledy.push(opis);
}

function srodowisko({ tor = 'pow', granice = 'ok' } = {}) {
  const wywolania = [];
  let rozwiaz;
  const ctx = {
    console, JSON, Math, Date, Number, Array, Set, Promise,
    IS_APP: true, standalone: false, granicePowiatow: null,
    Powiaty: {}, savedPlaces: [], Places: { observedVoivodeships: () => ['lubelskie'] },
    UI: { t: (pl) => pl, voiv: (v) => v },
    torTematow: () => tor, myVoiv: () => 'lubelskie', alertsOff: () => false, czerwonyTryb: () => 'syrena',
    alarmLevel: (st) => st?.alert_level || st?.level || 'none',
    nazwaPowiatu: (t) => ({ '0603': 'powiat chełmski' })[t] || t,
    showAlarm: (voiv, st, gdzie = '', terc = null) => wywolania.push({ voiv, gdzie, terc }),
    czerwonyZwykly: () => {}, chimeOnce: () => {}, powiedz: () => {}, a11yAlert: null,
    document: { getElementById: () => ({ classList: { remove: () => {}, add: () => {} } }) },
    state: { fusion: {
      voivodeships: { lubelskie: { level: 'high', alert_level: 'high', score: 4.4, signals: [] } },
      powiaty: { '0603': { level: 'high', score: 4.3, woj: 'lubelskie' },
                 '0663': { level: 'elevated', score: 2.8, woj: 'lubelskie' },
                 '0620': { level: 'elevated', score: 3.3, woj: 'lubelskie' } } } },
  };
  ctx.wczytajGranicePowiatow = () => new Promise((ok) => { rozwiaz = ok; });
  ctx.powiatyDoTematow = () => (ctx.granicePowiatow ? ['0663', '0603', '0620'] : []);
  vm.createContext(ctx);
  vm.runInContext(cut('let lastMood = "none";', '\nlet lastChimeAt = 0;'), ctx);
  const wczytaj = async () => {
    if (granice === 'ok') ctx.granicePowiatow = { gotowe: true };
    rozwiaz(ctx.granicePowiatow);
    await new Promise((r) => setTimeout(r, 0));
  };
  return { ctx, wywolania, wczytaj };
}

(async () => {
  console.log('1–2. Tor powiatów: stan przed granicami');
  let s = srodowisko();
  s.ctx.updateAlarmMood();
  s.ctx.updateAlarmMood();                       // drugi stan w czasie czekania — bez podwójnego alarmu
  sprawdz(s.wywolania.length === 0, `bez granic: żadnego alarmu (${s.wywolania.length})`);
  await s.wczytaj();
  sprawdz(s.wywolania.length === 1, `po wczytaniu granic: jeden alarm (${s.wywolania.length})`);
  const a = s.wywolania[0] || {};
  sprawdz(a.terc === '0603', `alarm POWIATU chełmskiego, TERYT ${a.terc}`);
  sprawdz(/^powiat chełmski, woj\. lubelskie$/.test(a.gdzie), `nagłówek „${a.gdzie}”`);

  console.log('3. Granice się nie wczytały');
  s = srodowisko({ granice: 'brak' });
  s.ctx.updateAlarmMood();
  sprawdz(s.wywolania.length === 0, 'czekanie na próbę wczytania');
  await s.wczytaj();
  sprawdz(s.wywolania.length === 1 && s.wywolania[0].terc === null && s.wywolania[0].voiv === 'lubelskie',
    'po nieudanym wczytaniu: alarm województwa jak dotąd (nic nie przepada)');

  console.log('4. Tor województw');
  s = srodowisko({ tor: 'woj' });
  s.ctx.updateAlarmMood();
  sprawdz(s.wywolania.length === 1 && s.wywolania[0].voiv === 'lubelskie' && s.wywolania[0].terc === null,
    'tor województw: alarm od razu, bez czekania');

  console.log('5. Wpięcie');
  sprawdz(/\n {2}updateAlarmMood\(\);/.test(src), 'applyState woła updateAlarmMood()');
  sprawdz(/function updateAlarmMood\(\) \{[\s\S]{0,600}wczytajGranicePowiatow\(\)\.then\(dalej, dalej\)/.test(src),
    'updateAlarmMood czeka na wczytajGranicePowiatow() i po porażce też idzie dalej');

  if (bledy.length) { console.log(`\n${bledy.length} błędów`); process.exit(1); }
  console.log('\nWszystko OK');
})();
