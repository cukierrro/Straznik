// Wielkość i położenie ikon na PRAWDZIWYCH układach obiektów z archiwum mapy (26.12.2026).
//
// Zgłoszenie usera 25.12: bez grupowania ikony w średnim przybliżeniu były mniejsze niż z daleka
// (kurczenie do 62% przy ciasnocie). Decyzja 26.12: bez grupowania pełny rozmiar, ikony mogą
// zachodzić — unikanie nakładania to zadanie trybu „grupuj”. Warunek usera: gruntowne testy
// na historycznych zapisach. Ten test bierze migawki z archiwum (najciaśniejsze, najliczniejsze
// i tło co tysięczną migawkę z 30 dni) i na siatce przybliżeń 3–10, przy dwóch obrotach mapy,
// w obu trybach sprawdza:
//   bez grupowania — każdy obiekt ma ikonę, wszystkie w pełnym rozmiarze (żadnego nm_sk), rozmiar
//     rośnie z przybliżeniem, nic nie jest przesuwane poza obiektami z tego samego punktu
//     (od 29.12.2026 najwyżej 0,3 km W TERENIE — dotąd < 3 px na ekranie, co z daleka znaczyło
//     ponad 100 km i dawało przeskoki przy zmianie przybliżenia; pierścień o kroku pełnej średnicy),
//     układ nie zależy od kolejności danych;
//   z grupowaniem — nic nie ginie (suma liczb = liczba obiektów), nic się nie zmniejsza,
//     pojedyncze ikony nie zachodzą na siebie.
//
// Migawki to dane NEPTUN-a i ADS-B, więc NIE leżą w publicznym repozytorium: plik w
// D:\Straznik\_materialy\Mapa-ikony-testy (albo ścieżka w STRAZNIK_MIGAWKI_IKON). Bez pliku
// test mówi POMINIĘTE i kończy się kodem 0 — jak test prywatnych nazw.
//
// Uruchomienie: node scripts/test_ikony_archiwum.cjs
const fs = require('fs');
const path = require('path');

const PLIK = process.env.STRAZNIK_MIGAWKI_IKON
  || 'D:/Straznik/_materialy/Mapa-ikony-testy/migawki_2026-11-26_2026-12-26.json';
if (!fs.existsSync(PLIK)) {
  console.log(`POMINIĘTE: brak pliku migawek (${PLIK}) — test działa tylko na komputerze z archiwum.`);
  process.exit(0);
}
const migawki = JSON.parse(fs.readFileSync(PLIK, 'utf8'));
const modul = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'nowa-mapa.js'), 'utf8');
const win = {};
new Function('window', 'location', 'document', 'fetch', 'Image', 'console', modul)(
  win, { search: '' }, { body: { classList: { add() {}, remove() {} } } }, () => Promise.reject(new Error('x')),
  class { set src(_) {} }, { warn() {} });
const NM = win.NowaMapa;
const skalaSamolotu = new Function('return ' + modul.match(/const skalaSamolotu = ([^;]+);/)[1])();
const ROZLACZ_OD = Number(modul.match(/const ROZLACZ_OD = ([\d.]+);/)[1]);

let bledy = 0, sprawdzen = 0;
const przyklady = new Map();
const ok = (w, o, przyklad) => {
  sprawdzen++;
  if (w) return;
  bledy++;
  if (!przyklady.has(o)) przyklady.set(o, przyklad);
};

/* Cechy jak w app.js → nowa-mapa.js `ozdob`: rodzaj ikony, stan, kurs. */
function cechy(o, samolot) {
  const p = samolot ? { hex: o.hex, type: o.type, track: o.track }
    : { tid: o.id, type: o.type, heading: o.heading, hdg_unknown: o.heading == null, age_min: 0 };
  const s = NM.opiszStan(p, samolot, false);
  Object.assign(p, { nm_typ: s.typ, nm_stan: s.stan, nm_kolor: s.kolor, nm_znak: s.znak, nm_kat: s.kat, nm_kurs: s.kurs,
    nm_stany: [s.historia, s.punkty, s.niepewny, s.stary].map(Number).join('') + (s.znak === 'grot' ? 'k' : '-') });
  return { type: 'Feature', geometry: { type: 'Point', coordinates: [o.lon, o.lat] }, properties: p };
}
const px = (z) => ([lon, lat]) => [512 * 2 ** z * lon / 360, -512 * 2 ** z * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI)];
const odl = (a, b, z) => Math.hypot(px(z)(a)[0] - px(z)(b)[0], px(z)(a)[1] - px(z)(b)[1]);
const klucz = (f) => String(f.properties.tid ?? f.properties.hex);
const rown = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Rozmiar sylwetki (px) w danym przybliżeniu — taki sam dla wszystkich, bo nm_sk nie występuje.
const bok = (z, samolot) => NM.bokPrzy(z) * (samolot ? skalaSamolotu(z) : 1);
for (const samolot of [false, true]) {
  let rosnie = true;
  for (let z = 3; z < 10; z += 0.25) if (bok(z + 0.25, samolot) < bok(z, samolot) - 1e-9) rosnie = false;
  ok(rosnie, `rozmiar ${samolot ? 'samolotu' : 'drona'} nigdy nie maleje przy przybliżaniu`, null);
}

const ZOOMY = [];
for (let z = 3; z <= 10; z += 0.25) ZOOMY.push(z);
let ikonOsobno = 0, przesunietych = 0, grupyMin = Infinity, maksTlok = 0;
for (const m of migawki) {
  const zrodla = [['threats', m.threats.map((o) => cechy(o, false)), 1], ['adsb', m.aircraft.map((o) => cechy(o, true)), null]];
  for (const z of ZOOMY) for (const bearing of [0, 70]) {
    const w = { zoom: z, bearing, pitch: 0, wybrany: null };
    let zajete = [];
    for (const [zrodlo, fs0, sk] of zrodla) {
      if (!fs0.length) continue;
      const skala = sk ?? skalaSamolotu(z), opis = `${m.ts} ${zrodlo} z=${z} obrót ${bearing}`;
      const kopia = JSON.stringify(fs0);
      // 1) bez grupowania
      const u = NM.ulozOsobno(fs0, { ...w, grupuj: false, skala, zajete: [] }).features;
      ikonOsobno += u.length;
      ok(u.length === fs0.length && !u.some((f) => f.properties.nm_n || f.properties.nm_kropka),
        'bez grupowania: każdy obiekt ma własną ikonę, bez liczb i kropek', opis);
      ok(!u.some((f) => f.properties.nm_sk), 'bez grupowania: wszystkie ikony w pełnym rozmiarze (żadnego zmniejszania)', opis);
      const r = NM.promienPrzy(z) * skala, wg = new Map(fs0.map((f) => [klucz(f), f]));
      // grupa „tego samego punktu” liczona niezależnie od kodu: spójna składowa grafu „najwyżej 0,3 km w terenie”
      const kmM = (a, b) => Math.hypot((a[0] - b[0]) * 111.32 * Math.cos(a[1] * Math.PI / 180), (a[1] - b[1]) * 110.57);
      const tenSam = (a, b) => kmM(a.geometry.coordinates, b.geometry.coordinates) <= 0.3;
      const grupaOd = (f0) => {
        const g = new Set([f0]), kolejka = [f0];
        while (kolejka.length) { const a = kolejka.pop();
          for (const b of fs0) if (!g.has(b) && tenSam(a, b)) { g.add(b); kolejka.push(b); } }
        return [...g];
      };
      for (const f of u) {
        const zr = wg.get(klucz(f));
        if (rown(f.geometry.coordinates, zr.geometry.coordinates)) continue;
        przesunietych++;
        const grupa = grupaOd(zr);
        ok(grupa.length > 1, 'przesunięty tylko obiekt zgłoszony w tym samym punkcie (≤ 0,3 km od innego)', `${opis} ${klucz(f)}`);
        let m = 0; while (grupa.length - 1 > 3 * m * (m + 1)) m++;          // liczba pierścieni dla tej grupy
        let rozpietosc = 0;
        for (const a of grupa) for (const b of grupa) rozpietosc = Math.max(rozpietosc, odl(a.geometry.coordinates, b.geometry.coordinates, z));
        ok(odl(f.geometry.coordinates, zr.geometry.coordinates, z) <= m * 2 * r + rozpietosc + 1,
          'przesunięcie nie większe niż promień pierścienia grupy i jej rozpiętość', `${opis} ${klucz(f)}`);
      }
      // ten sam punkt: każdy widoczny osobno — środki co najmniej o średnicę ikony od siebie
      const wPunkcie = u.filter((f) => fs0.some((g) => klucz(g) !== klucz(f) && tenSam(g, wg.get(klucz(f)))));
      for (let i = 0; i < wPunkcie.length; i++) for (let j = i + 1; j < wPunkcie.length; j++) {
        const a = wPunkcie[i], b = wPunkcie[j];
        if (!tenSam(wg.get(klucz(a)), wg.get(klucz(b)))) continue;
        ok(odl(a.geometry.coordinates, b.geometry.coordinates, z) >= 1.9 * r, 'obiekty z tego samego punktu nie zakrywają się nawzajem', `${opis} ${klucz(a)}/${klucz(b)}`);
      }
      ok(rown(u, NM.ulozOsobno([...fs0].reverse(), { ...w, grupuj: false, skala, zajete: [] }).features),
        'bez grupowania: układ nie zależy od kolejności danych', opis);
      // 2) z grupowaniem (jak nowa-mapa.js `uloz`: od ROZLACZ_OD bez łączenia)
      const g = z >= ROZLACZ_OD ? { features: fs0, zajete: [] } : NM.ulozZnaczniki(fs0, { ...w, grupuj: true, skala, zajete });
      if (zrodlo === 'threats') zajete = g.zajete;
      const suma = g.features.reduce((a, f) => a + (f.properties.nm_n || 1), 0);
      ok(suma === fs0.length, 'z grupowaniem: nic nie ginie (suma liczb = liczba obiektów)', `${opis} ${suma}/${fs0.length}`);
      ok(!g.features.some((f) => f.properties.nm_sk), 'z grupowaniem: nic się nie zmniejsza', opis);
      if (z < ROZLACZ_OD) {
        const ik = g.features.filter((f) => !f.properties.nm_kropka).map((f) => f.geometry.coordinates);
        let kol = 0;
        for (let i = 0; i < ik.length; i++) for (let j = i + 1; j < ik.length; j++) if (odl(ik[i], ik[j], z) < 0.84 * 2 * r) kol++;
        ok(kol === 0, 'z grupowaniem: ikony nie zachodzą na siebie', `${opis} kolizji ${kol}`);
        grupyMin = Math.min(grupyMin, g.features.length);
      }
      ok(JSON.stringify(fs0) === kopia, 'surowe obiekty nietknięte', opis);
      maksTlok = Math.max(maksTlok, fs0.length);
    }
  }
}

console.log(`Migawki: ${migawki.length} (${[...new Set(migawki.map((m) => m.powod))].join(', ')}), najwięcej obiektów w jednym źródle: ${maksTlok}`);
console.log(`Przybliżenia ${ZOOMY[0]}–${ZOOMY[ZOOMY.length - 1]} co 0,25, obroty 0° i 70°: ${sprawdzen} sprawdzeń, ${ikonOsobno} ikon bez grupowania, z czego w pierścieniu ${przesunietych}`);
if (bledy) {
  for (const [o, p] of przyklady) console.log('  BŁĄD', o, p ? `(np. ${p})` : '');
  console.log(`\nBŁĘDY: ${bledy}`);
  process.exit(1);
}
console.log('\nOK - wielkość i położenie ikon na prawdziwych układach z archiwum');
