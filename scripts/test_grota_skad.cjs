// GROTA 1.8.25: „Sprawdź trasę” na ekranie Mapa ma DWIE opcje (user 26.12.2026: „nie tyle że na odwrót,
// a dwie opcje niech będą dla użytkownika”):
//   Dokąd — z mojej pozycji pod adres (jak w 1.8.24),
//   Skąd  — od wpisanego adresu do najbliższych schronień i trasa do wybranego.
// Pilnujemy, że „Skąd”: nie używa GPS, nie rusza pozycji z TERAZ (S.userPos) ani alarmu dla miejsca, niczego nie
// zapisuje, szuka tą samą regułą co TERAZ, rysuje trasę OD ADRESU i nie porównuje jej z czasem do zagrożenia.
// Uruchom: node scripts/test_grota_skad.cjs
"use strict";
const fs = require("fs"), path = require("path"), assert = require("assert");
const KAT = path.join(__dirname, "..", "grota");
const G = fs.readFileSync(path.join(KAT, "grota.js"), "utf8");
let ok = 0;
const sprawdz = (opis, f) => { f(); ok++; console.log("OK  " + opis); };
function funkcja(nazwa) {
  const od = G.search(new RegExp(`(?:async )?function ${nazwa}\\(`));
  assert.ok(od > 0, "brak " + nazwa);
  let i = G.indexOf("{", G.indexOf(")", od)), g = 0;
  for (; i < G.length; i++) { if (G[i] === "{") g++; else if (G[i] === "}" && --g === 0) break; }
  return G.slice(od, i + 1);
}
// gałąź obsługi kliknięcia: od `act === "<nazwa>"` do następnego `} else if (act`
function akcja(warunek) {
  const od = G.indexOf(warunek);
  assert.ok(od > 0, "brak akcji " + warunek);
  return G.slice(od, G.indexOf("} else if (act", od + warunek.length));
}
const ZAKAZANE = /setUserPos|locate\(|S\.userPos\s*=|S\.posLabel\s*=|writeLS|localStorage|savePlaces|alarmDlaMiejsca|navigator\.geolocation/;

sprawdz("dwie opcje w jednej karcie: Dokąd i Skąd, zwykłe przyciski z aria-pressed", () => {
  const k = G.slice(G.indexOf("const sprKierunek"), G.indexOf("function sprCard("));
  assert.ok(/data-act="spr-kier" data-kier="dokad"/.test(k) && /data-act="spr-kier" data-kier="skad"/.test(k));
  assert.ok(/aria-pressed="\$\{!skad\}"/.test(k) && /aria-pressed="\$\{skad\}"/.test(k));
  assert.ok(/role="group"/.test(k));
  const karta = funkcja("sprCard");
  assert.ok(/if \(S\.sprKier === "skad"\) return sprZCard\(\)/.test(karta), "Skąd ma własną kartę");
  assert.ok(/addrBox\("Dokąd — adres albo miejscowość", "spr"\)/.test(karta), "Dokąd zostaje jak w 1.8.24");
  assert.ok(/addrBox\("Skąd — adres albo miejscowość", "sprz"\)/.test(funkcja("sprZCard")));
  // domyślnie to, co ludzie znają z 1.8.24
  assert.ok(/sprKier: "dokad"/.test(G));
  // karta na ekranie Mapa: stale (do 1.8.25) albo — w wyglądzie MIX B+C — po dotknięciu kafla „Sprawdź trasę”
  const vm = funkcja("viewMapa");
  assert.ok(/sprCard\(\)/.test(vm), "karta na ekranie Mapa");
  assert.ok(/\$\{sprCard\(\)\}/.test(vm) || (/kafleMapy\(/.test(vm) && /kafel\("spr-open"/.test(funkcja("kafleMapy"))),
    "karta widoczna albo do otwarcia kaflem spr-open");
});

sprawdz("Skąd: bez GPS, bez zmiany pozycji z TERAZ i alarmu, bez zapisu", () => {
  for (const f of ["sprZLicz", "sprZCard", "sprZPokaz", "sprZDopasuj"]) assert.ok(!ZAKAZANE.test(funkcja(f)), f);
  for (const w of ['act === "spr-kier"', 'act === "sprz-wybierz"', 'act === "addr-pick" && b.dataset.ctx === "sprz"'])
    assert.ok(!ZAKAZANE.test(akcja(w)), w);
  // „Zakończ” w trybie Skąd czyści tylko jego stan
  const koniec = akcja('act === "spr-clear"');
  assert.ok(/S\.sprZ = null/.test(koniec) && !ZAKAZANE.test(koniec));
  // stan „Skąd” nie trafia do pamięci telefonu
  assert.ok(!/writeLS\([^)]*sprZ/.test(G) && !/readLS\([^)]*sprZ/.test(G));
});

sprawdz("Skąd szuka jak TERAZ: C.liveBest z filtrem „Prowadź do punktów”, bez czasu do zagrożenia", () => {
  const L = funkcja("sprZLicz");
  assert.ok(/C\.liveBest\(pointsFor\(F\.dostep, F\.grupy\), Z\.lat, Z\.lon, \{ mode: S\.mode \}\)/.test(L));
  assert.ok(/F = S\.liveFilter/.test(L));
  assert.ok(!/etaMin/.test(L), "czas do zagrożenia dotyczy miejsca użytkownika, nie wpisanego adresu");
  // wybór z listy zostaje, bez wyboru pierwszy jest najlepszy przy obecnym środku transportu
  assert.ok(/!Z\.recznie \|\| !L\.options\.some/.test(L));
  assert.ok(/S\.sprZ\.recznie = true/.test(akcja('act === "sprz-wybierz"')));
});

sprawdz("trasa od wpisanego adresu: showRoute z punktem startu, osobny klucz, znacznik Start", () => {
  const R = funkcja("showRoute");
  assert.ok(/async function showRoute\(id, skad = null\)/.test(R));
  assert.ok(/const from = skad \|\| S\.userPos/.test(R), "bez startu — jak dotąd z Twojej pozycji");
  assert.ok(/\$\{skad \? "z\|" : ""\}/.test(R), "trasa od adresu nie myli się z trasą od pozycji");
  assert.ok(/zAdresu: true/.test(R) && /from: skad/.test(R));
  assert.ok(/showRoute\(id, \{ lat: Z\.lat, lon: Z\.lon \}\)/.test(funkcja("sprZPokaz")));
  // linia i dopasowanie widoku biorą początek z trasy
  assert.ok(/from = R\?\.from \|\| S\.userPos/.test(funkcja("routeGeojson")));
  assert.ok(/from = R\?\.from \|\| S\.userPos/.test(funkcja("fitRoute")));
  const D = funkcja("drawRoute");
  assert.ok(/S\.route\.zAdresu && S\.route\.from/.test(D) && /start-tag/.test(D) && /startMarker\?\.remove\(\)/.test(D));
});

sprawdz("trasa od adresu nie mówi „zdążysz / nie zdążysz”", () => {
  assert.ok(/if \(R\.zAdresu \|\| !porownujCzas\(\)\) return/.test(funkcja("kolorTrasy")));
});

sprawdz("Google Maps planuje od wpisanego adresu (origin), nie od telefonu", () => {
  assert.ok(/C\.directionsUrl\(p, S\.mode, Z\)/.test(funkcja("sprZCard")));
  const core = fs.readFileSync(path.join(KAT, "grota-core.js"), "utf8");
  assert.ok(/if \(origin\) q\.set\("origin"/.test(core));
});

sprawdz("zmiana środka transportu przelicza Skąd od adresu, nie przeskakuje na trasę od pozycji", () => {
  const m = akcja('act === "mode"');
  assert.ok(/if \(S\.route\?\.zAdresu && S\.sprZ\) \{[^}]*sprZLicz\(\); sprZPokaz\(S\.sprZ\.wybrany\);[^}]*return; \}/.test(m));
});

sprawdz("przełączenie opcji: trasa drugiej schodzi z mapy, pusta opcja od razu z polem adresu", () => {
  const k = akcja('act === "spr-kier"');
  assert.ok(/S\.route\.id === "spr" \|\| S\.route\.zAdresu\)\) \{ S\.route = null; drawRoute\(\); \}/.test(k));
  assert.ok(/S\.sprOpen = !\(k === "skad" \? S\.sprZ : S\.spr\)/.test(k));
});

for (const j of ["en", "uk"]) sprawdz(`tłumaczenia ${j}`, () => {
  global.GROTA_SLOWNIK = {};
  const s = fs.readFileSync(path.join(KAT, `jezyk-${j}.js`), "utf8");
  for (const k of ["Sprawdź trasę", "Kierunek trasy", "Dokąd: pod adres", "Skąd: od adresu", "Skąd — adres albo miejscowość", "Skąd: {a}",
    "Najbliższe od tego adresu", "Trasa w Google Maps", "Start",
    "Sprawdzenie — odległości i trasa liczone od wpisanego adresu, nie od Twojej pozycji. Nic się nie zapisuje i nie zmienia alarmów."])
    assert.ok(s.includes(JSON.stringify(k) + ":"), `${j}: ${k}`);
});

console.log(`\n${ok} testów „Skąd” zaliczonych`);
