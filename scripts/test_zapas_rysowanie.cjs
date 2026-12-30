// Zapas na awarię NEPTUN-a w aplikacji (frontend/zapas.js, 21.12.2026): co wolno narysować, a czego nie.
'use strict';
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const F = (n) => fs.readFileSync(path.join(__dirname, '..', 'frontend', n), 'utf8').replace(/\r/g, '');
let bledy = 0;
const ok = (w, opis) => { console.log((w ? '  ok   ' : '  BŁĄD ') + opis); if (!w) bledy++; };
const kod = F('zapas.js'), app = F('app.js'), html = F('index.html');

function swiat(zapas, { nowa = true, lang = 'pl', hist = false } = {}) {
  const warstwy = new Map([['threats-glow', {}], ['threats', { 'icon-opacity': 0.77 }], ...(nowa ? [['nm-plak-threats', { 'icon-opacity': 0.66 }]] : [])]);
  const zrodla = new Map([['rejony', {}]]), stany = [], karty = [], klik = {};
  const map = {
    getSource: (id) => zrodla.get(id), getLayer: (id) => warstwy.get(id), addSource: (id) => zrodla.set(id, { setData(d) { this.d = d; } }),
    addLayer: (l) => warstwy.set(l.id, { ...l.paint, def: l }), on: (e, id, f) => { if (e === 'click') klik[id] = f; } /* kursor nie nadpisuje kliknięcia */, queryRenderedFeatures: () => [],
    getPaintProperty: (id, k) => warstwy.get(id)[k], setPaintProperty: (id, k, v) => { warstwy.get(id)[k] = v; },
    setFeatureState: (f, s) => stany.push([f.id, s.zapas]),
  };
  const g = { window: {}, map, mapReady: true, histMode: hist, state: zapas ? { zapas_obiekty: zapas } : {}, console,
    UI: { lang, isEn: lang === 'en', t: (p, e, u) => (lang === 'en' ? e : lang === 'uk' ? u : p) }, emptyFC: () => ({ type: 'FeatureCollection', features: [] }),
    translit: (s) => 'PL:' + s, translitEn: (s) => 'EN:' + s, oblastPL: (s) => s, oblastShort: (s) => s, esc: (s) => String(s).replace(/[<>&"]/g, '#'),
    raionsByOblast: { 'Тернопільська': ['t1', 't2'], 'Волинська': ['w1'] }, raionAlertInfo: new Map(), wczytajGeoUA: () => { g.geo = (g.geo || 0) + 1; },
    nowaMapa: nowa ? { ukladSladu: { 'icon-size': 1 }, obrazSladu: (m, p) => 'slad|' + p.type, skalaIkon: () => 0.7 } : null, markSelected: () => {}, showCard: (h) => karty.push(h) };
  vm.runInNewContext(kod, g);
  return { g, Z: g.window.Zapas, warstwy, zrodla, stany, karty, klik };
}
const t = Date.now() / 1000, zr = ['kpszsu'];
const wz = (id, x) => ({ id, typ: 'uav', jet: false, liczba: null, pokaz: 'kierunek', obwod: 'Волинська', obwod_cel: null, miejsce: null, cel: null, kurs: null, od: t - 300, t: t - 60, zrodla: zr, ...x });
const cel = { nazwa: 'Ковель', lat: 51.2, lon: 24.7, rejon: 'kovelskyi' }, miejsce = { nazwa: 'Оржів', lat: 50.75, lon: 26.1, t, niepewnosc_km: 24 };
const stan = (obiekty, x = {}) => ({ od: Math.round(t - 900), ok: true, ttl_s: 1200, zrodla: [], obiekty, ...x });

{ const s = swiat(null); s.Z.odswiez();
  ok(!s.zrodla.has('zapas') && !s.g.geo && s.warstwy.get('threats')['icon-opacity'] === 0.77 && s.Z.pasek('12:00') === '', 'zwykły dzień: żadnych warstw, pobierania granic ani zmian na mapie'); }
{ const s = swiat(stan([wz('a', { cel, liczba: 3 })])); s.Z.odswiez();
  const f = s.zrodla.get('zapas').d.features;
  ok(!f.some((x) => x.properties.ikona), 'sam cel lotu: NIE ma ikony drona w celu (błąd z 11.12.2026)');
  ok(f.length === 1 && f[0].properties.opis === '→ PL:Ковель ×3' && s.stany.some(([k, v]) => k === 'kovelskyi' && v), 'sam cel: podpis „→ miejscowość” i podświetlony rejon');
  ok(s.warstwy.get('threats')['icon-opacity'] === 0.3 && s.warstwy.get('nm-plak-threats')['icon-opacity'] === 0.3, 'zamrożone obiekty NEPTUN-a bledną');
  s.klik['zapas-rejon']({ features: [{ properties: { k: 'kovelskyi' } }] });
  ok(s.karty.length === 1 && /same nigdy nie dają czerwonego/.test(s.karty[0]) && /leci w stronę: <b>PL:Ковель/.test(s.karty[0]), 'karta mówi, że to cel, dane przybliżone i bez czerwonego');
  delete s.g.state.zapas_obiekty; s.Z.odswiez();
  ok(s.zrodla.get('zapas').d.features.length === 0 && s.stany.at(-1)[1] === false && s.warstwy.get('threats')['icon-opacity'] === 0.77 && s.warstwy.get('nm-plak-threats')['icon-opacity'] === 0.66,
    'po powrocie NEPTUN-a mapa wraca do poprzedniego wyglądu'); }
{ const s = swiat(stan([wz('a', { pokaz: 'miejsce', jet: true, miejsce, cel }), wz('b', { pokaz: 'miejsce', miejsce })])); s.Z.odswiez();
  const f = s.zrodla.get('zapas').d.features, ik = f.filter((x) => x.properties.ikona);
  ok(ik.length === 2 && ik.every((x) => x.geometry.coordinates[0] === 26.1) && ik[0].properties.ikona === 'slad|jet' && f.some((x) => x.geometry.type === 'LineString'),
    'podane miejsce: blada ikona w tym miejscu i linia do celu');
  ok(ik[0].properties.kat > 270 && ik[0].properties.kat < 320, 'ikona obrócona w stronę celu');
  // 30.12.2026 (user): przy pierwszej prawdziwej awarii szarych ikon z zapasu nie dało się dotknąć
  ok(ik.every((x) => typeof x.properties.zid === 'string') && typeof s.klik['zapas-ikony'] === 'function', 'ikona z zapasu ma id i reaguje na dotknięcie');
  s.klik['zapas-ikony']({ features: [{ properties: { zid: 'a' } }] });
  ok(s.karty.length === 1 && /Dron odrzutowy/.test(s.karty[0]) && /z zapasu — kanały ukraińskie/.test(s.karty[0]) && /przy: <b>PL:Оржів<\/b> \(±24 km\)/.test(s.karty[0])
    && /sam nigdy nie daje czerwonego/.test(s.karty[0]), 'karta ikony: rodzaj, „z zapasu”, miejsce z niepewnością, bez czerwonego');
  s.klik['zapas-ikony']({ features: [{ properties: { zid: 'nieznany' } }] });
  ok(s.karty.length === 1, 'nieznane id — żadnej karty');
  const rejonKlik = kod.match(/map\.on\("click", "zapas-rejon"[\s\S]{0,200}/)[0];
  ok(/"zapas-ikony"\]/.test(rejonKlik), 'dotknięcie ikony nie otwiera dodatkowo karty rejonu pod nią'); }
{ const s = swiat(stan([wz('a', { pokaz: 'obwod', obwod: 'Тернопільська' })])); s.Z.odswiez();
  ok(s.zrodla.get('zapas').d.features.length === 0 && s.stany.length === 2, 'bez miejscowości: sam podświetlony obwód'); }
{ const s = swiat(stan([wz('a', { cel, t: t - 1300 })])); s.Z.odswiez();
  ok(!s.zrodla.has('zapas'), 'stary meldunek (ponad 20 min) nie jest rysowany, nawet gdy serwer zamilkł'); }
{ const s = swiat(stan([wz('a', { cel })]), { hist: true }); s.Z.odswiez(); ok(!s.zrodla.has('zapas') && s.Z.pasek('12:00') === '', 'w podglądzie historii zapasu nie ma'); }
{ const zly = swiat(stan([wz('a', { cel: { ...cel, nazwa: '<img src=x>' } })]), { lang: 'uk' }); zly.Z.odswiez(); zly.klik['zapas-rejon']({ features: [{ properties: { k: 'kovelskyi' } }] });
  ok(!/<img/.test(zly.karty[0]), 'nazwa z kanału nie wstawi kodu do karty'); }
for (const [x, wzor, opis] of [[stan([wz('a', { cel })]), /przybliżone kierunki/, 'pasek: zapas działa'], [stan([]), /nie ma teraz meldunków z zachodniej Ukrainy/, 'pasek: zapas działa, brak meldunków'],
  [stan([], { ok: false }), /zapas też nie ma danych — pusta mapa nie znaczy, że jest spokojnie/, 'pasek: zapas też nie działa']])
  ok(wzor.test(swiat(x).Z.pasek('12:00')), opis);
{ const s = swiat(stan([wz('a', { pokaz: 'miejsce', miejsce })]), { nowa: false }); s.Z.odswiez(); ok(s.zrodla.get('zapas').d.features[0].properties.ikona === 'dart-uav-unk', 'klasyczny wygląd rysuje własnymi ikonami'); }
{ const s = swiat(null); s.g.state.neptun = { alerts_zapas: { od: 1, zrodlo: 'x' } };
  ok(/Alarmy w Ukrainie są z zapasu; drony na mapie mogą być nieaktualne/.test(s.Z.pasek('12:00')), 'pasek: same alarmy z zapasu, drony mogą być nieaktualne');
  s.g.state.zapas_obiekty = stan([wz('a', { cel })]); ok(/alarmy w Ukrainie i przybliżone kierunki lotu/.test(s.Z.pasek('12:00')), 'pasek: alarmy i kierunki z zapasu'); }
ok(/a\.z === "zapas" \? UI\.t\("Alarm z zapasu: NEPTUN nie odpowiada/.test(app), 'karta alarmu mówi, że to zapas');
ok(html.indexOf('<script src="zapas.js?v=') > html.indexOf('<script src="app.js?v='), 'zapas.js wczytywany po app.js, z kluczem wersji');
ok((app.match(/window\.Zapas\?\.odswiez\(\)/g) || []).length === 3 && /window\.Zapas\?\.pasek\(od\)/.test(app), 'mapa, historia, granice i pasek wołają zapas');
ok(!/alarm-overlay|syrena|vibrate|savedPlaces/.test(kod), 'zapas nie dotyka syreny ani alarmu');
console.log(bledy ? `\n${bledy} błędów` : 'OK - zapas NEPTUN-a na mapie'); process.exit(bledy ? 1 : 0);
