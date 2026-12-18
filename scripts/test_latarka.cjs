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
  assert.match(metoda(E, 'private void startLatarka()'), /Alarms\.latarka\(this\)/);
  assert.doesNotMatch(html.match(/<input[^>]*id="set-torch"[^>]*>/)[0], /checked/);
});
test('błyska wolniej niż 3 razy na sekundę (padaczka światłoczuła)', () => {
  const pol = Number(L.match(/POL_CYKLU_MS = (\d+)/)[1]);
  assert.ok(1000 / (2 * pol) <= 2, `${1000 / (2 * pol)} Hz`);
});
test('gaśnie razem z alarmem: potwierdzenie, limit, zamknięcie ekranu', () => {
  assert.match(metoda(E, 'private void stopAlarmSignals()'), /latarka\.stop\(\); latarka = null;/);
  for (const n of ['private void wyciszPoLimicie()', 'private void finishAlarm()', 'protected void onDestroy()'])
    assert.match(metoda(E, n), /stopAlarmSignals\(\);/, n);
  assert.match(metoda(L, 'synchronized void stop()'), /ustaw\(false\);[\s\S]*quitSafely\(\)/);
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
