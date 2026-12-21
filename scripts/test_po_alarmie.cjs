// Wybór po potwierdzeniu na natywnym ekranie czerwonego alarmu (Android, 1.8.23).
// Pytanie usera 19.12.2026: na zablokowanym telefonie po „POTWIERDZAM” ekran się zamykał i nie
// było przejścia do GROTY, a otwarta potem aplikacja z samego stanu włączała syrenę drugi raz.
// Pilnuje:
//   1. ekran natywny: wybór ukryty do potwierdzenia, syrena milknie PRZED pokazaniem wyboru,
//      obrót i nowy alarm nie mylą stanów, odblokowanie dopiero po wyborze,
//   2. przekazanie: w pamięci procesu (nie w Intencie dostępnej z zewnątrz aktywności), raz, 10 minut,
//   3. aplikacja: po potwierdzeniu czerwony ze stanu nie wyje, ale test, upływ czasu i push — tak,
//   4. GROTA: nigdy nie zgaduje pozycji; „Jestem tu” tylko przy zapisanym miejscu tego alarmu.
// Uruchomienie: node scripts/test_po_alarmie.cjs
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const test = require('node:test'), assert = require('node:assert/strict');
const czytaj = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');
const J = 'android-app/android/app/src/main/java/pl/straznik/app/';
const E = czytaj(J + 'AlarmActivity.java'), M = czytaj(J + 'MainActivity.java'), P = czytaj(J + 'PoAlarmie.java');
const B = czytaj(J + 'BackgroundPlugin.java'), F = czytaj(J + 'StraznikFcmService.java');
const app = czytaj('frontend/app.js'), SZ = JSON.parse(czytaj('frontend/push-teksty.json')).android;
const metoda = (s, n) => { const i = s.indexOf(n); assert.ok(i >= 0, 'brak: ' + n); return s.slice(i, s.indexOf('\n    }\n', i)); };
const cut = (a, b) => { const i = app.indexOf(a); assert.ok(i >= 0, 'brak: ' + a); const j = app.indexOf(b, i); assert.ok(j > i, 'brak: ' + b); return app.slice(i, j); };

test('ekran natywny: wybór dopiero po potwierdzeniu, syrena milknie najpierw', () => {
  assert.match(metoda(E, 'private View wyborPoPotwierdzeniu()'), /w\.setVisibility\(View\.GONE\);/);
  const ack = metoda(E, 'private void finishAlarm()');
  const kol = ['potwierdzony = true;', 'stopAlarmSignals();', 'silenceNotification();', 'pokazWybor();'].map(s => ack.indexOf(s));
  assert.ok(kol.every(i => i > 0) && kol.every((x, i) => !i || x > kol[i - 1]), 'kolejność: ' + kol);
  assert.doesNotMatch(ack, /finish\(\);/, 'ekran zostaje z wyborem');
  const w = metoda(E, 'private void pokazWybor()');
  assert.match(w, /pasPotwierdzenia\.setVisibility\(View\.GONE\)/);
  assert.match(w, /limit\.postDelayed\(this::finish, Alarms\.ALARM_MAX_MS\)/, 'nie zostaje nad blokadą na godziny');
  assert.ok(E.indexOf('info.addView(wybor') < E.indexOf('sc.addView(naSrodku(info))'), 'wybór u góry, nie w pasie potwierdzenia');
});
test('wyciszenie powiadomienia nie zamyka wyboru, obrót nie włącza syreny, nowy alarm zaczyna od zera', () => {
  const w = metoda(E, 'static void wyciszono(int voiv, boolean auto)');
  assert.ok(w.indexOf('if (a.potwierdzony) return;') > 0 && w.indexOf('if (a.potwierdzony) return;') < w.indexOf('a.finish()'));
  assert.match(metoda(E, 'protected void onSaveInstanceState'), /putBoolean\("potwierdzony", potwierdzony\)/);
  const c = metoda(E, 'protected void onCreate(Bundle saved)');
  const przed = c.slice(0, c.indexOf('wlaczSyrene()'));
  assert.match(przed, /saved\.getBoolean\("potwierdzony"\)[\s\S]*pokazWybor\(\);\s*return;/);
  const n = metoda(E, 'protected void onNewIntent(Intent intent)');
  assert.ok(n.indexOf('removeCallbacksAndMessages(null)') < n.indexOf('ustawLimit()'), 'stare odliczanie nie zamknie nowego alarmu');
  assert.ok(n.indexOf('potwierdzony = false;') < n.indexOf('wlaczSyrene()'));
  assert.match(E, /onBackPressed\(\) \{ if \(potwierdzony\) finish\(\); \}/);
});
test('odblokowanie dopiero po wyborze, a nazwy miejsc nie pokazują się nad blokadą', () => {
  assert.equal((E.match(/km\.requestDismissKeyguard\(/g) || []).length, 1);
  assert.match(metoda(E, 'private void otworzPoOdblokowaniu(String cel)'), /onDismissSucceeded\(\) \{ otworzAplikacje\(cel\); \}/);
  assert.doesNotMatch(metoda(E, 'private void otworzPoOdblokowaniu(String cel)'), /onDismissCancelled/, 'anulowanie zostawia wybór');
  assert.doesNotMatch(metoda(E, 'private View wyborPoPotwierdzeniu()'), /Jestem tu|getSharedPreferences/);
});
test('przekazanie w pamięci procesu, jednorazowe i z terminem', () => {
  assert.doesNotMatch(metoda(E, 'private void otworzAplikacje(String cel)'), /putExtra/, 'MainActivity jest dostępna z zewnątrz');
  assert.doesNotMatch(M, /getStringExtra|getIntent\(\)/);
  assert.match(metoda(P, 'static synchronized JSObject odbierz()'), /cel = null;\s*return o;/);
  const natywnie = eval(P.match(/WAZNE_MS = ([\d *]+)L;/)[1]), wApp = eval(app.match(/PO_ALARMIE_CISZA_MS = ([\d *]+);/)[1]);
  assert.equal(natywnie, 600000); assert.equal(wApp, natywnie);
  assert.match(B, /public void poAlarmie\(PluginCall call\) \{\s*call\.resolve\(PoAlarmie\.odbierz\(\)\);/);
  assert.match(M, /if \(PoAlarmie\.czeka\(\)\) BackgroundPlugin\.powiadomPoAlarmie\(\);/);
  assert.match(F, /Alarms\.postAlarm\([^;]*miejsce, terc\);/);
});
test('teksty w trzech językach, te same co w otwartej aplikacji', () => {
  for (const [klucz, id] of [['ekran_schronienie', 'alarm-grota'], ['ekran_obserwuj', 'alarm-map'], ['ekran_bezpiecznie', 'alarm-safe']]) {
    const { pl, en, uk } = SZ[klucz];
    assert.ok(app.includes(`t("${id}", "${pl}", "${en}", "${uk}")`), klucz);
    assert.ok(E.includes(`"android.${klucz}", "${pl}"`), klucz + ' w Javie');
  }
});

// ── aplikacja ──
const GPS = { lat: 51.2, lon: 23.1 };
function swiat({ natywnie = {}, tor = 'pow', miejsca = [], zawisa = false, grotaOff = false } = {}) {
  const log = [];
  const klasy = new Set(['hidden']);
  const ctx = {
    console, JSON, Math, Number, Array, Set, Promise, setTimeout, Date,
    IS_APP: true, IS_IOS: false, standalone: false, granicePowiatow: { pow: {} }, savedPlaces: miejsca,
    Powiaty: {}, Places: { observedVoivodeships: () => ['lubelskie'] },
    UI: { t: (pl) => pl, voiv: (v) => v },
    torTematow: () => tor, myVoiv: () => 'lubelskie', alertsOff: () => false, czerwonyTryb: () => 'syrena',
    alarmLevel: (s) => s?.level || 'none', nazwaPowiatu: (t) => t, powiatyDoTematow: () => ['0603'],
    BG: () => ({ poAlarmie: () => zawisa ? new Promise(() => {}) : Promise.resolve(natywnie) }),
    alarmOverlay: { classList: { contains: (k) => klasy.has(k) } },
    showAlarm: (voiv, st, gdzie, terc, potw) => log.push(potw ? `wybor:${terc}:${st.score}` : 'SYRENA'),
    otworzGrote: (o) => log.push('grota:' + JSON.stringify(o)),
    zamknijAlarm: () => { klasy.add('hidden'); log.push('zamkniety'); }, stopSiren: () => log.push('cisza'),
    setPanel: (o) => log.push('panel:' + o), ukryjGrote: () => {}, przygotujGrote: () => {}, grotaWylaczona: () => grotaOff,
    wczytajGranicePowiatow: () => Promise.resolve({}),
    miejscaAlarmu: (voiv, terc) => ({ trafione: miejsca.filter(m => m.terc === terc), pozostale: [] }),
    czerwonyZwykly: () => log.push('zwykly'), chimeOnce: () => {}, powiedz: () => {}, a11yAlert: null,
    document: { getElementById: () => ({ classList: { remove: () => {} } }) },
    state: { fusion: { voivodeships: { lubelskie: { level: 'high', score: 4.4, signals: [] } },
                       powiaty: { '0603': { level: 'high', score: 4.3, woj: 'lubelskie' } } } },
  };
  vm.createContext(ctx);
  vm.runInContext(cut('let lastMood = "none";', '\nlet lastChimeAt = 0;') + cut('async function odbierzPoAlarmie()', '\nlet audioCtx = null;')
    + '\nglobalThis.start = () => {' + app.match(/poAlarmieCzeka = Promise\.race\([\s\S]*?poAlarmieCzeka = null; \}\);/)[0] + '};', ctx);
  return { ctx, log, klasy };
}
const chwila = (ms = 20) => new Promise(r => setTimeout(r, ms));
const wybor = (o) => ({ cel: 'grota', voiv: 'lubelskie', pow: '0603', score: 4.1, test: false, kiedy: Date.now() - 2000, ...o });

test('bez wyboru z ekranu natywnego alarm gra jak dotąd', async () => {
  const s = swiat(); s.ctx.start(); s.ctx.updateAlarmMood(); await chwila();
  assert.deepEqual(s.log, ['SYRENA']);
});
test('warstwa natywna nie odpowiada: alarm rusza po 1,5 s, nie przepada', async () => {
  const s = swiat({ zawisa: true }); s.ctx.start(); s.ctx.updateAlarmMood(); await chwila();
  assert.deepEqual(s.log, []); await chwila(1600); assert.deepEqual(s.log, ['SYRENA']);
});
test('potwierdzony: czerwony ze stanu nie wyje drugi raz (powiaty i województwa)', async () => {
  for (const tor of ['pow', 'woj']) {
    const s = swiat({ tor, natywnie: wybor({ cel: 'mapa' }) }); s.ctx.start(); s.ctx.updateAlarmMood(); s.ctx.updateAlarmMood(); await chwila();
    assert.deepEqual(s.log, ['panel:false'], tor);
  }
});
test('test z ustawień i stare potwierdzenie nie uciszają prawdziwego alarmu', async () => {
  let s = swiat({ natywnie: wybor({ cel: 'mapa', test: true }) }); s.ctx.start(); s.ctx.updateAlarmMood(); await chwila();
  assert.ok(s.log.includes('SYRENA'));
  s = swiat({ natywnie: wybor({ kiedy: Date.now() - 11 * 60000 }) }); s.ctx.start(); s.ctx.updateAlarmMood(); await chwila();
  assert.deepEqual(s.log, ['SYRENA']);
});
test('push z serwera nie patrzy na potwierdzenie — nowy alarm zawsze dzwoni', () => {
  const p = cut('function onForegroundPush(', '\nfunction ');
  assert.match(p, /showAlarm\(d\.voiv/);
  assert.doesNotMatch(p, /potwierdzonyNatywnie|poAlarmieDo/);
});
test('GROTA: zapisane miejsce tego alarmu → pytanie „Jestem tu”, inaczej wybór pozycji bez GPS', async () => {
  let s = swiat({ natywnie: wybor(), miejsca: [{ terc: '0603', precision: 'gps', gps: GPS }] }); s.ctx.start(); await chwila();
  assert.deepEqual(s.log, ['wybor:0603:4.3']);
  for (const miejsca of [[], [{ terc: '0663', precision: 'gps', gps: GPS }], [{ terc: '0603', precision: 'region' }]]) {
    s = swiat({ natywnie: wybor(), miejsca }); s.ctx.start(); await chwila();
    assert.deepEqual(s.log, ['grota:{"zakladka":"teraz","bezGps":true}']);
  }
});
test('punkty spadły przed odblokowaniem: ekran pokazuje te z chwili alarmu', async () => {
  const s = swiat({ natywnie: wybor(), miejsca: [{ terc: '0603', precision: 'gps', gps: GPS }] });
  s.ctx.state.fusion.powiaty = {}; s.ctx.state.fusion.voivodeships.lubelskie = { level: 'none', score: 0.4, signals: [] };
  s.ctx.start(); await chwila(); assert.deepEqual(s.log, ['wybor:0603:4.1']);
});
test('alarm wisiał już w aplikacji w tle: milknie i ustępuje wyborowi; wyłączona GROTA → mapa', async () => {
  let s = swiat({ natywnie: wybor() }); s.klasy.delete('hidden'); await s.ctx.odbierzPoAlarmie(); await chwila();
  assert.deepEqual(s.log, ['cisza', 'zamkniety', 'grota:{"zakladka":"teraz","bezGps":true}']);
  s = swiat({ natywnie: wybor(), grotaOff: true }); s.ctx.start(); await chwila();
  assert.deepEqual(s.log, ['panel:false']);
});
test('showAlarm po potwierdzeniu natywnym nie włącza syreny ani limitu', () => {
  const f = cut('function showAlarm(', '\n}\n');
  assert.ok(f.indexOf('alarmAck.onclick(); return;') > 0 && f.indexOf('alarmAck.onclick(); return;') < f.indexOf('airRaidSiren(true)'));
});
