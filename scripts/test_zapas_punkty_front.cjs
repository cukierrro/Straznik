// Punkty z zapasu na awarię NEPTUN-a po stronie aplikacji (lustro serwera w engine.js) i tytuły w trzech językach.
'use strict';
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const F = (n) => fs.readFileSync(path.join(__dirname, '..', 'frontend', n), 'utf8').replace(/\r/g, '');
let bledy = 0;
const ok = (w, opis) => { console.log((w ? '  ok   ' : '  BŁĄD ') + opis); if (!w) bledy++; };
const ctx = { window: {}, console, setInterval: () => 0, setTimeout: () => 0, clearInterval() {}, clearTimeout() {}, localStorage: { getItem: () => null, setItem() {} },
  location: { protocol: 'https:', host: 'x' }, navigator: {}, document: { addEventListener() {}, hidden: false }, fetch: async () => { throw new Error('bez sieci'); }, Date, Math, URL, WebSocket: function () {} };
ctx.window = Object.assign(ctx, { addEventListener() {} }); ctx.self = ctx;
vm.createContext(ctx); vm.runInContext(F('engine.js') + ';globalThis.__E = typeof Engine !== "undefined" ? Engine : window.Engine;', ctx);
const E = ctx.__E, T = Date.parse('2026-12-21T12:30:00Z'), iso = (m) => new Date(T + m * 60000).toISOString();
const zap = (m, x = {}) => ({ id: 'z' + m, t: T + m * 60000, ts: iso(m), source: 'zapas', event_type: 'zapas_obiekt', voivodeship: 'lubelskie', points: 2, title: 'x',
  details: { zapas: 1, rola: 'cel', nazwa: 'Ковель', dist_km: 55, typ: 'uav', do: iso(m + 20) }, ...x });
const rcb = (st) => ({ id: 'r' + st, t: T - 60000, ts: iso(-1), source: 'rcb', event_type: 'rcb_alert', voivodeship: 'lubelskie', points: { 1: 1.5, 2: 3, 3: 4.5 }[st],
  title: st === 3 ? 'Uwaga! Atak z powietrza. Znajdź bezpieczne miejsce' : 'Uwaga! Zagrożenie', details: { rcb_level: st, issued: iso(-1) } });
const st = (s, m = 0) => E.stateFrom(s, T + m * 60000).voivodeships;
ok(st([zap(-1)]).lubelskie.level === 'elevated', 'sam zapas: żółty');
ok(st([zap(-1), zap(-2), zap(-3)]).lubelskie.score === 2, 'kilka meldunków zapasu nie sumuje się ponad próg żółtego');
ok(st([zap(-1)], 25).lubelskie.level === 'none', 'po końcu ważności meldunku zapas gaśnie');
ok(st([zap(-3), { ...zap(-1), id: 'k', event_type: 'zapas_koniec', points: 0, details: {} }]).lubelskie.level === 'none', 'powrót NEPTUN-a gasi zapas od razu');
ok(Object.entries(st([zap(-1)])).every(([v, x]) => v === 'lubelskie' || x.score === 0), 'zapas nie przechodzi do sąsiednich województw');
for (const n of [1, 2, 3]) {
  const bez = st([rcb(n)]).lubelskie, z = st([rcb(n), zap(-1)]).lubelskie;
  ok((z.level === 'high') === (bez.level === 'high') && (z.alert_level === 'high') === (bez.alert_level === 'high'), `RCB ${n}. stopnia: czerwony z zapasem wtedy i tylko wtedy, gdy bez niego (${bez.level} → ${z.level})`);
}
const app = F('app.js'), a = app.indexOf('const zapasPrefiks'), kod = app.slice(a, app.indexOf('\nfunction sigHTML(s)'));
const tyt = (lang) => new Function('UI', 'translit', 'translitEn', kod + ';return tytulZapasu;')({ lang, isEn: lang === 'en', t: (p, e, u) => ({ pl: p, en: e, uk: u })[lang], voiv: (v) => v }, () => 'Kowel', () => 'Kovel');
const d = zap(0).details;
ok(tyt('pl')(d, 'lubelskie') === '[zapas, dane przybliżone] Dron, kierunek lotu: Kowel (woj. lubelskie — ok. 55 km)', 'tytuł po polsku taki sam jak z serwera');
ok(tyt('en')(d, 'lubelskie') === '[backup, approximate data] Drone, heading towards Kovel (lubelskie — about 55 km)' && /^\[резерв, приблизні дані\] Дрон, напрямок польоту: Ковель/.test(tyt('uk')(d, 'lubelskie')), 'tytuł po angielsku i ukraińsku');
console.log(bledy ? `\n${bledy} błędów` : 'OK - punkty z zapasu w aplikacji'); process.exit(bledy ? 1 : 0);
