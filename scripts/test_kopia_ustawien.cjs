// Kopia ustawień w pliku (1.8.27, zgłoszenie z FB): frontend/kopia.js + wpięcie w app.js
// i wtyczka KopiaPlugin.java. Plik z zewnątrz to dane obce — pilnujemy allowlisty, limitów
// i tego, że po wczytaniu telefon naprawdę zapisze się na alarmy (warstwa natywna + FCM).
// Uruchom: node scripts/test_kopia_ustawien.cjs
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const czytaj = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8').replace(/\r\n/g, '\n');
require('../frontend/places.js');            // ustawia globalThis.StraznikPlaces, jak <script> na stronie
const Kopia = require('../frontend/kopia.js');

const pamiec = (start = {}) => {
  const m = new Map(Object.entries(start));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k), m };
};
const miejsce = (i, extra = {}) => ({ id: 'p' + i, name: 'Miejsce ' + i, precision: 'region', region: 'lubelskie', alerts: true, ...extra });
const trasa = { coords: [[22.5, 51.2], [22.501, 51.201]], distM: 140, durSec: 120, mode: 'walking', date: '2026-12-01' };
const grotaMiejsca = [{ id: 'm1', name: 'Dom', kind: 'dom', spot: 'piwnica', spotChecked: true, lat: 51.2, lon: 22.5, mode: 'walking',
  shelters: ['OZO-E8FD80E75762'], access: { 'OZO-E8FD80E75762': 'klucz u administratora' }, routes: { 'OZO-E8FD80E75762': trasa } }];
const telefon = () => pamiec({
  straznik_places_v1: JSON.stringify([miejsce(1, { precision: 'gps', gps: { lat: 51.25, lon: 22.57, accuracy: 12, capturedAt: '2026-12-01T10:00:00Z' } }), miejsce(2, { region: 'podlaskie', powiat: '2061' })]),
  straznik_lang: 'uk', straznik_skala_tekstu: '1.15', straznik_daltonizm: '1', straznik_mapa_podzial: 'woj',
  straznik_ikony: JSON.stringify({ zestaw: '03', paleta: '01-sygnal', paletaObecnych: 'oryginalne' }),
  // stan techniczny i tokeny — NIE mogą trafić do pliku
  straznik_api: 'https://prywatny.example', eng_snaps: '[1,2,3]', notice_seen_x: '1', straznik_upd_check: '123',
  straznik_alerts_off: '1', straznik_tematy: 'pow', straznik_grota_off: '1', straznik_voiv_asked: '1', fcm_token: 'tajny',
  grota_miejsca: JSON.stringify(grotaMiejsca), grota_przygotuj: JSON.stringify({ 'dom:0': true, 'dom:1': false }),
  grota_cel: JSON.stringify({ lat: 50.06, lon: 19.94, label: 'u babci' }), grota_srodek: JSON.stringify('bicycling'),
  grota_mapa: JSON.stringify('ciemna'), grota_lang: 'en', grota_paczki: '[{"x":1}]', grota_filtr2: '{}',
});
const alarmy = { czerwonyTryb: 'wibracja', zoltyPoziom: 'quiet', syrenaPoziom: 40, latarka: false, pelnaGlosnosc: false,
  cisza: { on: true, od: 1320, do: 420, czerwony: 'wibracja' } };
const eksport = (opcje = {}) => Kopia.zbuduj(telefon(), { alarmy, grota: true, trasy: true, zrodlo: 'android', ...opcje });
const json = (o) => JSON.stringify(o);

test('allowlista: same ustawienia użytkownika, żadnego stanu technicznego ani tokenów', () => {
  const klucze = Object.keys(Kopia.USTAWIENIA);
  for (const k of klucze) {
    assert.match(k, /^straznik_/, `${k}: tylko klucze Strażnika`);
    assert.doesNotMatch(k, /^(eng_|notice_seen_)|api|token|fcm|push|upd|_at$|seen|asked|offered|onboard|wersja|alerts_off|tematy|grota_off/i, `${k} wygląda na stan techniczny`);
  }
  for (const k of ['straznik_api', 'straznik_upd_check', 'straznik_alerts_off', 'straznik_tematy', 'straznik_grota_off', 'straznik_wersja_apki', 'straznik_notif_on'])
    assert.ok(!klucze.includes(k) && k in Kopia.POMIJANE, `${k} świadomie poza plikiem`);
  // każdy klucz z allowlisty naprawdę istnieje we frontendzie — literówka = ustawienie, które nigdy się nie przeniesie
  const front = ['app.js', 'i18n.js', 'wyglad.js', 'ikony-zestawy.js', 'nowa-legenda.js', 'nowa-mapa.js', 'start.js'].map((f) => czytaj('frontend', f)).join('\n');
  for (const k of klucze) assert.ok(front.includes(`"${k}"`) || front.includes(`'${k}'`), `${k} nie występuje we frontendzie`);
  // klucze GROTY zgodne z grota/grota.js i grota/jezyk.js (tylko czytamy — to eksport z innego repo)
  const grota = czytaj('grota', 'grota.js') + czytaj('grota', 'jezyk.js');
  for (const k of Object.values(Kopia.GROTA_KLUCZE)) assert.ok(grota.includes(`"${k}"`), `${k} nie występuje w GROCIE`);
});

test('eksport: format, wersja, data; tylko klucze z allowlisty, bez stanu technicznego', () => {
  const p = eksport();
  assert.equal(p.format, 'straznik-kopia-ustawien'); assert.equal(p.wersja, 1);
  assert.ok(!Number.isNaN(Date.parse(p.utworzono)));
  assert.equal(p.miejsca.length, 2); assert.equal(p.miejsca[0].gps.lat, 51.25); assert.equal(p.miejsca[1].powiat, '2061');
  assert.deepEqual(Object.keys(p.ustawienia).sort(), Object.keys(Kopia.USTAWIENIA).sort());
  assert.equal(p.ustawienia.straznik_lang, 'uk'); assert.equal(p.ustawienia.straznik_widok, null);
  const tekst = json(p);
  for (const zly of ['prywatny.example', 'eng_snaps', 'notice_seen', 'straznik_api', 'tajny', 'straznik_alerts_off', 'straznik_tematy', 'grota_paczki', 'grota_filtr2'])
    assert.ok(!tekst.includes(zly), `w pliku jest „${zly}”`);
  assert.deepEqual(p.alarmy, alarmy);
  assert.deepEqual(p.grota.przygotuj, { 'dom:0': true });
  assert.equal(p.grota.srodek, 'bicycling'); assert.equal(p.grota.jezyk, 'en'); assert.equal(p.grota.cel.label, 'u babci');
  assert.ok(p.grota.miejsca[0].routes, 'z trasami');
});

test('eksport bez tras GPS: trasy znikają, miejsca i notatki zostają', () => {
  const p = eksport({ trasy: false });
  assert.equal(p.grota.trasy, false);
  assert.ok(!json(p).includes('coords') && !json(p).includes('routes'), 'w pliku zostały trasy');
  assert.equal(p.grota.miejsca[0].access['OZO-E8FD80E75762'], 'klucz u administratora');
  // na stronie (bez GROTY) części GROTY w pliku nie ma wcale
  assert.equal(Kopia.zbuduj(telefon(), {}).grota, undefined);
});

test('import: pełny obieg eksport → nowy telefon odtwarza miejsca, ustawienia, alarmy i GROTĘ', () => {
  const plik = json(eksport());
  const w = Kopia.sprawdz(plik, { grotaDostepna: true });
  assert.ok(w.ok, json(w));
  const nowy = pamiec({ straznik_widok: '3d', straznik_alerts_off: '1' });
  Kopia.zastosuj(nowy, w.plan);
  assert.equal(JSON.parse(nowy.getItem('straznik_places_v1')).length, 2);
  assert.equal(nowy.getItem('straznik_voiv'), 'lubelskie', 'województwo główne z pierwszego miejsca (Places.save)');
  assert.equal(nowy.getItem('straznik_lang'), 'uk');
  assert.equal(nowy.getItem('straznik_widok'), null, 'null w pliku = ustawienie domyślne');
  assert.equal(nowy.getItem('straznik_alerts_off'), '1', 'import nie rusza przełącznika alarmów (ani go nie włącza po cichu, ani nie wyłącza)');
  assert.equal(nowy.getItem('straznik_czerwony_tryb'), 'wibracja'); assert.equal(nowy.getItem('straznik_czerwony_cisza'), '1');
  assert.deepEqual(JSON.parse(nowy.getItem('straznik_godziny_ciszy')), alarmy.cisza);
  assert.equal(JSON.parse(nowy.getItem('grota_miejsca'))[0].routes['OZO-E8FD80E75762'].coords.length, 2);
  assert.equal(JSON.parse(nowy.getItem('grota_srodek')), 'bicycling');
  const s = Kopia.podsumuj(w.plan);
  assert.equal(s.miejsca, 2); assert.equal(s.miejscaGps, 1); assert.equal(s.grotaTrasy, 1); assert.equal(s.grotaNotatki, 1);
});

test('import na stronie: GROTA pominięta i zgłoszona w podglądzie', () => {
  const w = Kopia.sprawdz(json(eksport()), { grotaDostepna: false });
  assert.ok(w.ok); assert.equal(w.plan.grota, null); assert.equal(w.plan.grotaPominieta, true);
  const s = pamiec(); Kopia.zastosuj(s, w.plan); assert.equal(s.getItem('grota_miejsca'), null);
});

test('import odrzuca: rozmiar, zły JSON, obcy format, inną wersję', () => {
  const ok = eksport();
  assert.equal(Kopia.sprawdz('x'.repeat(Kopia.MAKS_BAJTOW + 1)).kod, 'rozmiar');
  // limit liczony w bajtach UTF-8, nie w znakach (ą = 2 bajty)
  assert.equal(Kopia.sprawdz('ą'.repeat(Kopia.MAKS_BAJTOW / 2 + 1)).kod, 'rozmiar');
  assert.equal(Kopia.sprawdz('{nie json').kod, 'json');
  assert.equal(Kopia.sprawdz(null).kod, 'json');
  assert.equal(Kopia.sprawdz('[]').kod, 'format');
  assert.equal(Kopia.sprawdz(json({ ...ok, format: 'coś innego' })).kod, 'format');
  assert.equal(Kopia.sprawdz(json({ ...ok, wersja: 2 })).kod, 'wersja');
  assert.equal(Kopia.sprawdz(json({ ...ok, wersja: '1' })).kod, 'wersja');
});

test('import odrzuca obce klucze — na każdym poziomie, nie pomija ich po cichu', () => {
  const ok = eksport();
  assert.equal(Kopia.sprawdz(json({ ...ok, eng_snaps: [] })).kod, 'klucz');
  for (const k of ['straznik_api', 'straznik_alerts_off', 'straznik_tematy', 'eng_levels', '__proto__x', 'grota_miejsca']) {
    const w = Kopia.sprawdz(json({ ...ok, ustawienia: { ...ok.ustawienia, [k]: '1' } }));
    assert.equal(w.kod, 'klucz', k); assert.equal(w.szczegol, k);
  }
  assert.equal(Kopia.sprawdz(json({ ...ok, ustawienia: JSON.parse('{"__proto__":{"x":1}}') })).kod, 'klucz');
  assert.equal(Kopia.sprawdz(json({ ...ok, alarmy: { ...alarmy, wylacz: true } })).kod, 'alarmy');
  assert.equal(Kopia.sprawdz(json({ ...ok, grota: { ...ok.grota, paczki: [] } }), { grotaDostepna: true }).kod, 'klucz');
});

test('import odrzuca złe wartości ustawień i alarmów', () => {
  const ok = eksport();
  for (const [k, v] of [['straznik_lang', 'de'], ['straznik_skala_tekstu', '5'], ['straznik_ikony', '{"zestaw":"<img>"}'], ['straznik_ikony', 'nie json'], ['straznik_widok', 3]])
    assert.equal(Kopia.sprawdz(json({ ...ok, ustawienia: { [k]: v } })).kod, 'ustawienie', `${k}=${v}`);
  for (const a of [{ czerwonyTryb: 'glosno' }, { syrenaPoziom: 150 }, { syrenaPoziom: 2.5 }, { latarka: 'tak' }, { cisza: { on: true, od: 2000, do: 0, czerwony: 'wibracja' } }, { cisza: { on: true, od: 0, do: 0, czerwony: 'syrena', x: 1 } }, null, []])
    assert.equal(Kopia.sprawdz(json({ ...ok, alarmy: a })).kod, 'alarmy', json(a));
});

test('import odrzuca złe miejsca: ponad 8, złe współrzędne, obce województwo, powiat z innego województwa', () => {
  const ok = eksport();
  const z = (miejsca) => Kopia.sprawdz(json({ ...ok, miejsca })).kod;
  assert.equal(z(Array.from({ length: 9 }, (_, i) => miejsce(i))), 'miejsca');
  assert.equal(z([miejsce(1, { precision: 'gps', gps: { lat: 95, lon: 22 } })]), 'miejsca');
  assert.equal(z([miejsce(1, { precision: 'gps', gps: { lat: '51', lon: 22 } })]), 'miejsca');
  assert.equal(z([miejsce(1, { precision: 'gps' })]), 'miejsca', 'GPS bez współrzędnych nie staje się po cichu województwem');
  assert.equal(z([miejsce(1, { region: 'Bawaria' })]), 'miejsca');
  assert.equal(z([miejsce(1, { name: '' })]), 'miejsca');
  assert.equal(z([miejsce(1, { name: 'x'.repeat(41) })]), 'miejsca');
  assert.equal(z([miejsce(1, { powiat: '1261' })]), 'miejsca', 'powiat małopolski przy lubelskim');
  assert.equal(z('nie lista'), 'miejsca');
  // 8 miejsc przechodzi; zdublowane id dostają różne
  const w = Kopia.sprawdz(json({ ...ok, miejsca: Array.from({ length: 8 }, () => miejsce(1)) }));
  assert.ok(w.ok); assert.equal(new Set(w.plan.miejsca.map((p) => p.id)).size, 8);
});

test('import odrzuca złe dane GROTY', () => {
  const ok = eksport();
  const z = (g) => Kopia.sprawdz(json({ ...ok, grota: { ...ok.grota, ...g } }), { grotaDostepna: true }).kod;
  const pl = ok.grota.miejsca[0];
  assert.equal(z({ miejsca: [{ ...pl, lat: 200 }] }), 'grota');
  assert.equal(z({ miejsca: [{ ...pl, id: '<script>' }] }), 'grota');
  assert.equal(z({ miejsca: [{ ...pl, routes: { a: { coords: [[1, 2, 3]] } } }] }), 'grota');
  assert.equal(z({ miejsca: [{ ...pl, routes: { a: { coords: [[500, 2]] } } }] }), 'grota');
  assert.equal(z({ miejsca: [{ ...pl, access: { a: 5 } }] }), 'grota');
  assert.equal(z({ cel: { lat: 'x' } }), 'grota');
  assert.equal(z({ przygotuj: { 'dom:0': 'tak' } }), 'grota');
  assert.equal(z({ srodek: 'rakieta' }), 'grota');
  // nieznane pola miejsca GROTY są odrzucane (nie przenoszone)
  const w = Kopia.sprawdz(json({ ...ok, grota: { ...ok.grota, miejsca: [{ ...pl, zlosliwe: '<img onerror>' }] } }), { grotaDostepna: true });
  assert.ok(w.ok); assert.equal(w.plan.grota.miejsca[0].zlosliwe, undefined);
});

test('zastosuj zapisuje tylko klucze z allowlisty, nawet przy podrobionym planie', () => {
  const s = pamiec();
  Kopia.zastosuj(s, { ustawienia: { straznik_api: 'https://zly.example', straznik_lang: 'en' } });
  assert.equal(s.getItem('straznik_api'), null); assert.equal(s.getItem('straznik_lang'), 'en');
});

test('nazwa pliku z datą, bez nazw miejsc', () => {
  assert.equal(Kopia.nazwaPliku(new Date(2026, 11, 28, 9, 5)), 'straznik-ustawienia-2026-12-28.json');
});

test('app.js: po wczytaniu najpierw alarmy natywne i tematy FCM, dopiero potem przeładowanie', () => {
  const app = czytaj('frontend', 'app.js');
  const i = app.indexOf('async function wczytajKopie(');
  assert.ok(i > 0, 'brak wczytajKopie w app.js');
  const cialo = app.slice(i, app.indexOf('\n}\n', i));
  const poz = (re, opis) => { const m = cialo.search(re); assert.ok(m >= 0, opis); return m; };
  const zastosuj = poz(/Kopia\.zastosuj\(\s*localStorage/, 'zapis do localStorage');
  const natywne = poz(/await\s+alarmyZKopii\(/, 'ustawienia alarmu do warstwy natywnej (Alarms.java)');
  const miejsca = poz(/savedPlaces\s*=\s*Places\??\.load\(/, 'savedPlaces podmienione przed synchronizacją');
  const granice = poz(/await\s+wczytajGranicePowiatow\(/, 'granice powiatów przed tematami powiatów');
  const tematy = poz(/await\s+syncObservedRegions\(/, 'synchronizacja tematów FCM (województwa i powiaty)');
  const reload = poz(/location\.reload\(/, 'przeładowanie widoku');
  assert.ok(zastosuj < natywne && natywne < miejsca && miejsca < granice && granice < tematy && tematy < reload, 'zła kolejność kroków po imporcie');
  // ustawienia alarmu tymi samymi metodami wtyczki co przełączniki w Ustawieniach, z potwierdzeniem
  const j = app.indexOf('async function alarmyZKopii(');
  const az = app.slice(j, app.indexOf('\n}\n', j));
  for (const m of ['setRedMode', 'setYellowLevel', 'setSirenLevel', 'setTorch', 'setForceMaxVolume', 'setQuietHours'])
    assert.match(az, new RegExp(`bg\\.${m}\\(`), `alarmyZKopii nie woła ${m}`);
  assert.match(az, /r\?\.redMode === a\.czerwonyTryb/, 'tryb czerwonego uznany dopiero po potwierdzeniu');
  // wczytanie dopiero po podglądzie i potwierdzeniu
  const k = app.indexOf('getElementById("kopia-plik")?.addEventListener("change"');
  const zmiana = app.slice(k, app.indexOf('\n});', k));
  assert.ok(zmiana.search(/Kopia\.sprawdz\(/) < zmiana.search(/kopiaOkno\(/) && zmiana.search(/kopiaOkno\(/) < zmiana.search(/wczytajKopie\(/), 'sprawdzenie → podgląd → wczytanie');
  assert.match(zmiana, /plik\.size > Kopia\.MAKS_BAJTOW/, 'za duży plik odrzucony przed czytaniem');
});

test('strona: kopia.js przed app.js, przyciski i pole pliku w Ustawieniach, okno po oknie ustawień', () => {
  const html = czytaj('frontend', 'index.html');
  const iK = html.indexOf('<script src="kopia.js?v='), iP = html.indexOf('<script src="places.js?v='), iA = html.indexOf('<script src="app.js?v=');
  assert.ok(iP > 0 && iK > iP && iA > iK, 'kolejność: places.js → kopia.js → app.js');
  const panel = html.slice(html.indexOf('data-pane="aplikacja" aria-labelledby'), html.indexOf('</section>', html.indexOf('data-pane="aplikacja" aria-labelledby')));
  for (const id of ['kopia-zapisz', 'kopia-wczytaj', 'kopia-plik']) assert.ok(panel.includes(`id="${id}"`), `${id} w sekcji Język, tekst i wersja`);
  assert.match(panel, /<input type="file" id="kopia-plik" accept="[^"]*application\/json[^"]*"/);
  assert.ok(html.indexOf('<dialog id="kopia-okno"') > html.indexOf('<dialog id="settings"'), 'okno kopii po ustawieniach (wstecz zamyka najpierw je)');
  // ostrzeżenie o prywatności i opcja bez tras
  const app = czytaj('frontend', 'app.js');
  assert.match(app, /Nie wysyłaj go innym osobom i nie publikuj/);
  assert.match(app, /tb\.checked = false;/, 'trasy GPS domyślnie NIE są dołączane');
  // teksty sekcji w trzech językach — w i18n.js po identyfikatorach, jak reszta ustawień:
  // podgląd języka w oknie (button), przejście na EN (set) i słownik EN→UK (klucz = cały napis)
  const i18n = czytaj('frontend', 'i18n.js');
  const uk = i18n.slice(i18n.indexOf('const EN2UK = {'));
  const sekcja = html.slice(html.indexOf('id="kopia-h"'), html.indexOf('</details>', html.indexOf('id="jak-kopia"')));
  const idy = [...sekcja.matchAll(/id="(kopia-(?:h|opis|zapisz|wczytaj|note-\d)|jak-kopia)"/g)].map((m) => m[1]);
  assert.ok(idy.length >= 9, 'napisy sekcji mają identyfikatory');
  for (const id of idy) {
    const pv = new RegExp(`button\\("${id}", "([^"]+)", "([^"]+)"\\)`).exec(i18n);
    const en = new RegExp(`set\\("#${id}", "([^"]+)"\\)`).exec(i18n);
    assert.ok(pv && en, `${id}: brak w podglądzie języka albo w przejściu na EN`);
    assert.equal(pv[2], en[1], `${id}: dwa różne teksty angielskie`);
    assert.ok(uk.includes(`"${en[1].trim()}":`), `${id}: brak tłumaczenia UK w EN2UK`);
    assert.doesNotMatch(pv[1], /zapisałeś|zapisałaś|wybrałeś|wybrałaś|zaznaczyłeś|zaznaczyłaś/i, 'teksty bezosobowe');
  }
});

test('Android: wtyczka udostępniania z FileProvider, osobna ścieżka, zarejestrowana', () => {
  const j = czytaj('android-app', 'android', 'app', 'src', 'main', 'java', 'pl', 'straznik', 'app', 'KopiaPlugin.java');
  assert.match(j, /@CapacitorPlugin\(name = "StraznikKopia"\)/);
  assert.match(j, /public void udostepnij\(PluginCall call\)/);
  assert.match(j, /MAKS_BAJTOW = 2 \* 1024 \* 1024/);
  assert.match(j, /new File\(c\.getCacheDir\(\), KATALOG\)/);
  assert.match(j, /FileProvider\.getUriForFile\(c, c\.getPackageName\(\) \+ "\.fileprovider"/);
  assert.match(j, /Intent\.ACTION_SEND/); assert.match(j, /setType\("application\/json"\)/);
  assert.match(j, /Intent\.createChooser/); assert.match(j, /FLAG_GRANT_READ_URI_PERMISSION/);
  assert.match(j, /replaceAll\("\[\^A-Za-z0-9\._-\]", ""\)/, 'nazwa pliku oczyszczona');
  assert.match(czytaj('android-app', 'android', 'app', 'src', 'main', 'res', 'xml', 'file_paths.xml'), /<cache-path name="kopia" path="kopia\/" \/>/);
  assert.match(czytaj('android-app', 'android', 'app', 'src', 'main', 'java', 'pl', 'straznik', 'app', 'MainActivity.java'),
    /registerPlugin\(KopiaPlugin\.class\);[\s\S]*super\.onCreate/, 'wtyczka zarejestrowana przed super.onCreate');
  assert.match(czytaj('frontend', 'app.js'), /Capacitor\?\.Plugins\?\.StraznikKopia/);
});

test('okno kopii: pole „Dołącz trasy GPS” ukryte, gdy nie dotyczy (atrybut hidden wygrywa z display:flex)', () => {
  // 28.12.2026, emulator: przy WCZYTYWANIU pole było widoczne, bo dialog label.set-check { display:flex } zdejmował hidden
  const css = czytaj('frontend', 'style.css');
  assert.match(css, /dialog label\.set-check\[hidden\]\s*\{\s*display:\s*none/, 'reguła [hidden] dla pola w oknie');
  assert.match(czytaj('frontend', 'app.js'), /tl\.hidden = trasy === null;/, 'pole pokazywane tylko przy zapisie z trasami');
});

test('podgląd wczytania wymienia poziom żółtego', () => {
  assert.match(czytaj('frontend', 'app.js'), /\[cz2, zo, sy, lat, ci\]/);
});

test('„Zapisz w telefonie”: systemowe „Zapisz jako” bez konta Google (Android), przycisk tylko w aplikacji Android', () => {
  const java = czytaj('android-app', 'android', 'app', 'src', 'main', 'java', 'pl', 'straznik', 'app', 'KopiaPlugin.java');
  const m = java.match(/public void zapiszWTelefonie\(PluginCall call\) \{[\s\S]*?\n    \}/);
  assert.ok(m, 'metoda zapiszWTelefonie');
  assert.match(m[0], /MAKS_BAJTOW/, 'ten sam limit 2 MB');
  assert.match(m[0], /Intent\.ACTION_CREATE_DOCUMENT/);
  assert.match(m[0], /Intent\.CATEGORY_OPENABLE/);
  assert.match(m[0], /bezpiecznaNazwa\(/, 'nazwa pliku oczyszczona');
  assert.match(m[0], /startActivityForResult\(call, \w+, "poWyborzePliku"\)/);
  assert.match(java, /@ActivityCallback\s+private void poWyborzePliku\(PluginCall call, ActivityResult \w+\)/);
  assert.match(java, /RESULT_OK[\s\S]*ret\.put\("ok", false\)/, 'zamknięcie okna bez wyboru = ok:false, nie błąd');
  assert.match(java, /openOutputStream\(uri, "wt"\)/, 'nadpisanie całego pliku (wt), nie dopisanie');

  const html = czytaj('frontend', 'index.html');
  assert.match(html, /<button type="button" id="kopia-okno-tel" class="chip" hidden>/, 'przycisk domyślnie ukryty');
  const app = czytaj('frontend', 'app.js');
  assert.match(app, /const kopiaWTelefonie = \(\) => IS_APP && !IS_IOS && !!kopiaNatywna\(\)\?\.zapiszWTelefonie;/, 'tylko aplikacja Android z wtyczką');
  assert.match(app, /tel\.hidden = !telefon;/);
  assert.match(app, /telefon: kopiaWTelefonie\(\)/);
  assert.match(app, /tel\.onclick = \(\) => zakoncz\(\{ trasy: tb\.checked, cel: "telefon" \}\)/);
  assert.match(app, /cel === "telefon" && kopiaWTelefonie\(\)[\s\S]{0,80}nat\.zapiszWTelefonie\(\{ nazwa, tresc \}\)/);
  assert.match(app, /"Zapisz w telefonie", "Save on the phone", "Зберегти на телефоні"/, 'przycisk w trzech językach');
  assert.match(app, /"Plik z ustawieniami zapisano w telefonie\.", "The settings file was saved on the phone\.", "Файл із налаштуваннями збережено на телефоні\."/);
  for (const [plik, tekst] of [['index.html', 'Zapisz w telefonie'], ['en.html', 'Save on the phone'], ['uk.html', 'Зберегти на телефоні']])
    assert.ok(czytaj('docs', plik).includes(`<kbd>${tekst}</kbd>`), `instrukcja ${plik} opisuje „${tekst}”`);
});

