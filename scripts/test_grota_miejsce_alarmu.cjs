// GROTA liczy czas dla miejsca, z którego szuka (12.12.2026).
// 21:05 czerwony dla powiatu chełmskiego (zapisane miejsce), człowiek był w Lublinie.
// GROTA wzięła pozycję z GPS (Lublin) i czas dolotu z kontraktu WOJEWÓDZTWA, liczony od
// drona przy Chełmie, i pokazała „nie zdążysz”. Test pilnuje trzech rzeczy:
//   1. window.straznikAlarmDla(lat, lon) — poziom, czas i twardość POWIATU punktu,
//   2. ekran alarmu: „Jestem tu (…)” od zapisanego miejsca, „Jestem gdzie indziej” bez GPS,
//   3. GROTA przelicza alarm przy każdej zmianie pozycji i przy każdym nowym stanie.
// Uruchomienie: node scripts/test_grota_miejsce_alarmu.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'frontend/app.js'), 'utf8');
const html = fs.readFileSync(path.join(ROOT, 'frontend/index.html'), 'utf8');
const grota = fs.readFileSync(path.join(ROOT, 'grota/grota.js'), 'utf8');
const cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
const Powiaty = require(path.join(ROOT, 'frontend/powiaty.js'));
const granice = Powiaty.przygotuj(JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/assets/powiaty-telefon-v1.json'), 'utf8')));

const bledy = [];
function sprawdz(warunek, opis) {
  console.log((warunek ? '  OK   ' : '  BŁĄD ') + opis);
  if (!warunek) bledy.push(opis);
}

const LUBLIN = [51.2465, 22.5684];
const CHELMSKI = [51.196, 23.163];          // Siedliszcze, powiat chełmski (0603)
const TERAZ = Date.now();
const iso = (minTemu) => new Date(TERAZ - minTemu * 60000).toISOString();

const ctx = {
  console, JSON, Math, Date, Number, Array, Set,
  histMode: false, historyAdsbTime: null, state: null, standalone: false,
  myVoiv: () => 'lubelskie', tor: 'pow',
  Powiaty, granicePowiatow: granice,
  UI: { t: (pl) => pl, voiv: (v) => v },
  CustomEvent: class { constructor(typ, o) { this.type = typ; this.detail = o?.detail; } },
  window: { dispatchEvent: () => {} },
};
ctx.torTematow = () => ctx.tor;
ctx.powiatyDoTematow = () => ['0603', '0663'];          // Chełm (rodzice) i Lublin (dom)
ctx.nazwaPowiatu = (t) => Powiaty.nazwa(granice, t);
vm.createContext(ctx);
vm.runInContext(cut('function nowRefMs', '\n/* „Przybliżony rejon'), ctx);
vm.runInContext(cut('function agedEta', '\nfunction localPlaceHtml'), ctx);
vm.runInContext(cut('const HARD_SOURCES', '\nfunction applyState'), ctx);
const dla = (p) => ctx.window.straznikAlarmDla(p[0], p[1]);
const stan = (powiaty, voivLevel = 'high') => ({
  fusion: { ts: iso(1), thresholds: { elevated: 2, high: 4 }, ...(powiaty ? { powiaty } : {}),
            voivodeships: { lubelskie: { alert_level: voivLevel, level: voivLevel, red_key: { powod: 'eta' },
              signals: [{ source: 'neptun', counted_points: 4.3, ts: iso(1),
                          details: { eta_voiv_min: { lubelskie: 6 }, course: null } }] } } },
});

console.log('1. Alarm dla punktu, z którego GROTA szuka');
sprawdz(typeof ctx.window.straznikAlarmDla === 'function', 'Strażnik wystawia window.straznikAlarmDla');
ctx.state = stan({ '0603': { level: 'high', score: 4.3, name: 'powiat chełmski', woj: 'lubelskie', eta: 9, twardy: true } });
let k = dla(LUBLIN);
sprawdz(k.level === 'none', `Lublin przy czerwonym chełmskim: bez alarmu (${k.level})`);
sprawdz(k.etaVoivMin === null, 'Lublin: bez cudzego czasu dolotu — GROTA nie powie „nie zdążysz”');
sprawdz(k.miejsce === 'Lublin' && k.powiat === '0663', `miejsce to powiat punktu (${k.miejsce})`);
sprawdz(JSON.stringify(k.inne) === JSON.stringify(['powiat chełmski']), `alarm gdzie indziej nazwany (${k.inne})`);
k = dla(CHELMSKI);
sprawdz(k.level === 'high' && k.hard === true, 'w powiecie chełmskim: czerwony, twardy');
sprawdz(k.etaVoivMin === 8, `czas do granicy POWIATU, postarzony o minutę (9 → ${k.etaVoivMin})`);
sprawdz(k.inne.length === 0, 'alarm tutaj — nic „gdzie indziej”');
const woj = ctx.buildAlertContract();
sprawdz(woj.level === 'high' && woj.etaVoivMin === 5, 'kontrakt województwa (bez pozycji) bez zmian');

console.log('2. Stary serwer, tor województw, punkt poza Polską');
ctx.state = stan({ '0603': { level: 'high', score: 4.3, name: 'powiat chełmski', woj: 'lubelskie' } });
k = dla(CHELMSKI);
sprawdz(k.level === 'high' && k.etaVoivMin === null && k.hard === false,
  'serwer bez pól eta/twardy: czasu nie zgadujemy i nie wzywamy do schronienia');
ctx.state = stan(null, 'none');
k = dla(CHELMSKI);
sprawdz(k.level === 'none', 'brak słownika powiatów przy torze powiatów = wszystkie spokojne');
ctx.tor = 'woj'; ctx.state = stan(null, 'high');
k = dla(LUBLIN);
sprawdz(k.level === 'high' && k.miejsce === 'woj. lubelskie', 'tor województw: województwo PUNKTU, jak dotąd');
ctx.tor = 'pow';
sprawdz(dla([52.52, 13.4]) === undefined, 'poza Polską: undefined — GROTA zostaje przy dawnym kontrakcie');
ctx.granicePowiatow = null;
sprawdz(dla(LUBLIN) === undefined, 'bez granic powiatów: undefined');
ctx.granicePowiatow = granice;

console.log('3. Ekran alarmu');
sprawdz(/id="alarm-miejsca"/.test(html), 'wiersz „Twoje miejsce” pod nazwą powiatu');
sprawdz(/id="alarm-grota-inne"[^>]*class="[^"]*app-only/.test(html), '„Jestem gdzie indziej” tylko w aplikacji');
{ // 27.12.2026: przy alarmie bez zapisanego miejsca przycisk ma być ukryty — własne display .alarm-choice przebijało [hidden]
  const css = require('fs').readFileSync(require('path').join(__dirname, '..', 'frontend', 'style.css'), 'utf8');
  sprawdz(/\.alarm-choice\[hidden\]\s*\{\s*display:\s*none/.test(css), '„Jestem gdzie indziej” naprawdę znika, gdy ma atrybut hidden (alarm bez zapisanego miejsca)');
}
const klik = cut('document.getElementById("alarm-grota")?.addEventListener', '\n/* Android: wybór z natywnego');   // dalej: wejście z ekranu natywnego (test_po_alarmie.cjs)
sprawdz(/pozycja: \{ lat: pl\.gps\.lat, lon: pl\.gps\.lon/.test(klik), '„Jestem tu (…)” szuka od zapisanego miejsca');
sprawdz((klik.match(/bezGps: true/g) || []).length === 2, 'bez zapisanego miejsca i „gdzie indziej” — bez automatycznego GPS');
const reset = cut('function alarmWyborReset', '\nfunction zamknijAlarm');
sprawdz(/Jestem tu \(\$\{n\}\)/.test(reset) && /I'm here/.test(reset) && /Я тут/.test(reset), 'etykieta „Jestem tu (…)” w trzech językach');
sprawdz(/showAlarm\(najw\.woj, [^\n]*najw\.terc\)/.test(src), 'otwarta aplikacja podaje powiat alarmu');
sprawdz(/powiatowy && d\.pow \? d\.pow : null\)/.test(src), 'push podaje powiat alarmu');

console.log('4. GROTA przelicza alarm dla swojej pozycji');
const setUser = grota.slice(grota.indexOf('function setUserPos'), grota.indexOf('function setUserPos') + 200);
sprawdz(/alarmDlaMiejsca\(false\)/.test(setUser), 'każda nowa pozycja = alarm dla tej pozycji');
sprawdz(/addEventListener\("straznik:alert", \(\) => alarmDlaMiejsca\(true\)\)/.test(grota), 'nowy stan Strażnika przeliczany dla bieżącej pozycji');
const wybierz = grota.slice(grota.indexOf('function wybierzZakladke'), grota.indexOf('let widocznyModul'));
sprawdz(/useManualPos\(/.test(wybierz) && /opcje\.bezGps/.test(wybierz), 'otwarcie z pozycją albo bez GPS');
const bezGps = wybierz.slice(wybierz.indexOf('opcje.bezGps'), wybierz.indexOf('} else if (z === "teraz") doTeraz()'));
sprawdz(!/runLive|locate\(/.test(bezGps), '„gdzie indziej” nie włącza GPS sam');
sprawdz(/alarmGdzieIndziej\(\)/.test(grota) && /W tym miejscu nie ma alarmu\./.test(grota), 'GROTA mówi wprost, że alarm jest gdzie indziej');
for (const j of ['en', 'uk']) {
  const t = fs.readFileSync(path.join(ROOT, `grota/jezyk-${j}.js`), 'utf8');
  sprawdz(t.includes('"W tym miejscu nie ma alarmu."'), `tłumaczenie ${j}`);
}

if (bledy.length) { console.log(`\nBŁĘDY: ${bledy.length}`); process.exit(1); }
console.log('\nWszystko OK');
