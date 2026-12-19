// Miganie latarką przy czerwonym alarmie (18.12.2026): opcja domyślnie wyłączona, wolne
// błyski, zawsze gaśnie razem z alarmem i nigdy nie może zatrzymać samego alarmu.
const fs = require('fs'), path = require('path'), test = require('node:test'), assert = require('node:assert/strict');
const czytaj = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');
const J = 'android-app/android/app/src/main/java/pl/straznik/app/';
const L = czytaj(J + 'Latarka.java'), A = czytaj(J + 'Alarms.java'), E = czytaj(J + 'AlarmActivity.java'), P = czytaj(J + 'BackgroundPlugin.java');
const app = czytaj('frontend/app.js'), html = czytaj('frontend/index.html'), i18n = czytaj('frontend/i18n.js');
const metoda = (s, n) => { const i = s.indexOf(n); assert.ok(i >= 0, n); return s.slice(i, s.indexOf('\n    }\n', i)); };

test('domyślnie wyłączona', () => {
  assert.match(A, /getBoolean\(KEY_TORCH, false\)/);
  assert.match(metoda(L, 'static synchronized void alarm('), /if \(!Alarms\.latarka\(ctx\)\) return;/);
  assert.match(metoda(E, 'private void startLatarka()'), /Latarka\.alarm\(this, Latarka\.EKRAN, Alarms\.ALARM_MAX_MS\)/);
  assert.doesNotMatch(html.match(/<input[^>]*id="set-torch"[^>]*>/)[0], /checked/);
});
test('błyska wolniej niż 3 razy na sekundę (padaczka światłoczuła)', () => {
  const pol = Number(L.match(/POL_CYKLU_MS = (\d+)/)[1]);
  assert.ok(1000 / (2 * pol) <= 2, `${1000 / (2 * pol)} Hz`);
});
test('gaśnie razem z alarmem: potwierdzenie, limit, zamknięcie ekranu', () => {
  assert.match(metoda(E, 'private void stopAlarmSignals()'), /Latarka\.koniec\(Latarka\.EKRAN\);/);
  for (const n of ['private void wyciszPoLimicie()', 'private void finishAlarm()', 'protected void onDestroy()'])
    assert.match(metoda(E, n), /stopAlarmSignals\(\);/, n);
  assert.match(metoda(L, 'synchronized void stop()'), /ustaw\(false\);[\s\S]*quitSafely\(\)/);
});
test('otwarta aplikacja: miga razem z syreną, gaśnie z nią i wraca po powrocie do aplikacji', () => {
  assert.match(P, /public void torchAlarm\(PluginCall call\) \{[\s\S]{0,300}Latarka\.alarm\(getContext\(\), Latarka\.APLIKACJA, Alarms\.ALARM_MAX_MS\);\s*else Latarka\.koniec\(Latarka\.APLIKACJA\);/);
  const blok = app.slice(app.indexOf('function latarkaAlarmu(on)'), app.indexOf('function stopSiren()'));
  const proba = ({ IS_APP = true, IS_IOS = false, plugin = 'ok', ukryty = false, klasy = [] }) => {
    const w = []; let powrot = null;
    const BG = () => plugin === 'brak' ? {} : { torchAlarm: (a) => { w.push(a.on); return plugin === 'blad' ? Promise.reject(new Error('x')) : Promise.resolve(); } };
    const f = new Function('IS_APP', 'IS_IOS', 'BG', 'document', 'alarmOverlay', blok + '; return latarkaAlarmu;')(IS_APP, IS_IOS, BG,
      { hidden: ukryty, addEventListener: (_, h) => { powrot = h; } }, { classList: { contains: (k) => klasy.includes(k) } });
    return { f, w, powrot: () => powrot() };
  };
  let p = proba({}); p.f(true); p.f(false); assert.deepEqual(p.w, [true, false]);
  for (const x of [{ IS_APP: false }, { IS_IOS: true }]) { p = proba(x); p.f(true); assert.deepEqual(p.w, [], JSON.stringify(x)); }
  proba({ plugin: 'brak' }).f(true); proba({ plugin: 'blad' }).f(true);     // nie rzuca
  p = proba({}); p.powrot(); assert.deepEqual(p.w, [true], 'powrót w trakcie alarmu');
  for (const x of [{ klasy: ['hidden'] }, { klasy: ['wyciszony'] }, { ukryty: true }]) { p = proba(x); p.powrot(); assert.deepEqual(p.w, [], JSON.stringify(x)); }
  const pokaz = app.slice(app.indexOf('function showAlarm('), app.indexOf('const ALARM_MAX_MIN'));
  assert.match(pokaz, /alarmAck\.onclick\(\); return; \}\s*airRaidSiren\(true\);[^\n]*\n\s*latarkaAlarmu\(true\);/);
  assert.match(app, /function stopSiren\(\) \{\s*latarkaAlarmu\(false\);/);
  const M = czytaj(J + 'MainActivity.java');
  assert.match(M, /onStop\(\) \{[\s\S]{0,200}isInteractive\(\)\) Latarka\.koniec\(Latarka\.APLIKACJA\);/);
  assert.match(M, /onDestroy\(\) \{\s*Latarka\.koniec\(Latarka\.APLIKACJA\);/);
});
test('powiadomienie na używanym telefonie: krótko, tylko pełny alarm, gaśnie z „Wycisz alarm”', () => {
  assert.ok(Number(L.match(/POWIADOMIENIE_MS = ([\d_]+)L/)[1].replace(/_/g, '')) <= 8000);
  assert.match(A, /if \(pelnyAlarm\) Latarka\.alarm\(ctx, Latarka\.POWIADOMIENIE, Latarka\.POWIADOMIENIE_MS\);/);
  assert.match(metoda(A, 'static void silence(Context ctx, int voiv, boolean auto)'), /Latarka\.koniec\(Latarka\.POWIADOMIENIE\);/);
});
test('jedna latarka na wszystkich: gaśnie, gdy nikt nie prosi albo minie termin', () => {
  assert.match(metoda(L, 'static synchronized void koniec('), /prosza\.remove\(kto\);\s*if \(prosza\.isEmpty\(\)\) zgasAlarmowa\(\);/);
  assert.match(metoda(L, 'private static synchronized boolean poTerminie('), /removeIf\(doKiedy -> doKiedy <= teraz\);\s*if \(!prosza\.isEmpty\(\)\) return false;\s*zgasAlarmowa\(\);/);
  assert.match(L, /if \(zostaloZmian < 0 && poTerminie\(Latarka\.this\)\) return;/);
});
test('limit liczony po włączeniu latarki, więc spóźniony ekran od razu ją gasi', () => {
  for (const n of ['protected void onCreate(Bundle saved)', 'protected void onNewIntent(Intent intent)']) {
    const m = metoda(E, n); assert.ok(m.indexOf('startLatarka()') > 0 && m.indexOf('startLatarka()') < m.indexOf('ustawLimit()'), n);
  }
});
test('błąd aparatu nie zatrzymuje alarmu i nie trzeba zgody na aparat', () => {
  assert.match(metoda(L, 'private static Latarka uruchom('), /catch \(Exception e\)/);
  assert.match(metoda(L, 'private void ustaw(boolean wlacz)'), /catch \(Exception e\)/);
  assert.doesNotMatch(czytaj('android-app/android/app/src/main/AndroidManifest.xml'), /permission\.CAMERA/);
});
test('ustawienia: tylko Android z lampą, zapis po potwierdzeniu, trzy języki', () => {
  assert.match(html, /<div id="torch-row" class="android-only" hidden>/);
  assert.match(app, /latBlok\.hidden = !s\.torchAvailable;/);
  assert.match(app, /r\.torch !== want/);
  assert.match(P, /ret\.put\("torchAvailable", Latarka\.dostepna\(c\)\)/);
  for (const id of ['tr-label', 'tr-sub', 'jak-torch', 'tr-note']) {
    const pl = html.match(new RegExp(`id="${id}">([^<]+)<`))[1], m = i18n.match(new RegExp(`button\\("${id}", "([^"]+)", "([^"]+)"\\)`));
    assert.equal(m[1], pl, id);
    assert.ok(i18n.includes(`set("#${id}", "${m[2]}")`), id + ' EN');
    assert.match(i18n.slice(i18n.indexOf(`"${m[2]}": "`) + m[2].length + 5, i18n.length).slice(0, 12), /[а-яіїє]/i, id + ' UK');
  }
});
