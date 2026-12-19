// Historia pokazuje to, co było wtedy na mapie (19.12.2026, zgłoszenie usera z nagraniem nocy: „zostają
// obiekty nawet po 50 minut, alarmy w obwodach już wygaszone, a drony dalej się pokazują”).
// Ślad dostaje tylko obiekt, który nie trafił do ŻADNEJ migawki, i tylko przez 10 minut od sygnału.
'use strict';
const fs = require('fs'), path = require('path');
const app = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'app.js'), 'utf8');
let bledy = 0;
const ok = (w, opis) => { console.log((w ? '  OK   ' : '  BŁĄD ') + opis); if (!w) bledy++; };
const kod = app.slice(app.indexOf('const DUCH_MAX_MS'), app.indexOf('/* [{t, drony, rakiety}]'));
const { duchyHistorii, widzianeWHistorii } = new Function(kod + 'return { duchyHistorii, widzianeWHistorii };')();
const T = Date.parse('2026-12-19T05:38:00Z'), min = (m) => new Date(T - m * 60000).toISOString();
const syg = (id, m, x = {}) => ({ source: 'neptun', ts: min(m), details: { track_id: id, lat: 51, lon: 24, ...x } });
const snapy = [{ threats: [{ id: 'a' }, { id: 'b' }] }, { threats: [{ id: 'b' }, { id: 'c' }] }, {}];
const w = widzianeWHistorii(snapy), id = (r) => r.duchy.map((s) => s.details.track_id);

ok(w.size === 3 && widzianeWHistorii(snapy) === w, 'lista widzianych obiektów liczona raz na zestaw migawek');
snapy.push({ threats: [{ id: 'd' }] });
ok(widzianeWHistorii(snapy).has('d'), 'nowa migawka — lista policzona od nowa');
let r = duchyHistorii([syg('a', 56), syg('b', 41), syg('c', 3)], new Set(['c']), w, T);
ok(r.duchy.length === 0 && r.poza === 2, 'obiekty, które zniknęły z mapy (56 i 41 min temu), nie są dorysowane, tylko policzone');
r = duchyHistorii([syg('x', 4), syg('y', 11)], new Set(), w, T);
ok(id(r).join() === 'x' && r.poza === 2, 'obiekt, którego nie złapała żadna migawka: ślad przez 10 min, potem znika');
r = duchyHistorii([syg('x', 9), syg('x', 2), syg('z', 1, { lat: null }), { source: 'rcb', ts: min(1), details: { track_id: 'q', lat: 1, lon: 1 } }], new Set(), w, T);
ok(r.duchy.length === 1 && r.duchy[0].ts === min(2), 'jeden ślad na obiekt, z ostatniego sygnału; bez pozycji i spoza NEPTUN-a — nic');
const hist = app.slice(app.indexOf('function showHistoryAt('), app.indexOf('function histAgo('));
ok(/duchyHistorii\(sigs, new Set\(threats\.map\(t => t\.id\)/.test(hist) && /threats\.concat\(duchy\.map\(/.test(hist) && !/ghostByTrack/.test(app), 'mapa historii bierze ślady tylko stąd');
ok(/historyThreats\.filter\(t => t\.lat != null\)\.flatMap/.test(hist), 'okręgi niepewności z tej samej listy — bez okręgów po znikniętych');
ok(/\(poza \? ` · \$\{UI\.t\(/.test(hist), 'pod suwakiem liczba obiektów, których już nie ma na mapie (czerwony powiat przy pustej mapie to nie błąd)');
console.log(bledy ? `\n${bledy} błędów` : '\nOK - historia bez dorysowanych obiektów'); process.exit(bledy ? 1 : 0);
