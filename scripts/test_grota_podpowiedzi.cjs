// GROTA 1.8.24: podpowiedzi miejscowości z telefonu i „Trasa do adresu” na ekranie Mapa.
// Decyzje usera 24.12.2026: podpowiedzi TYLKO z wbudowanego spisu (wpisywane litery nie wychodzą
// z telefonu), trasa z mojej pozycji do dowolnego adresu jako sprawdzenie — nic się nie zapisuje.
// Uruchom: node scripts/test_grota_podpowiedzi.cjs
"use strict";
const fs = require("fs"), path = require("path"), assert = require("assert");
const G = fs.readFileSync(path.join(__dirname, "..", "grota", "grota.js"), "utf8");
let ok = 0;
const sprawdz = (opis, f) => { f(); ok++; console.log("OK  " + opis); };
function funkcja(nazwa) {
  const od = G.indexOf(`function ${nazwa}(`);
  assert.ok(od > 0, "brak " + nazwa);
  let i = G.indexOf("{", od), g = 0;
  for (; i < G.length; i++) { if (G[i] === "{") g++; else if (G[i] === "}" && --g === 0) break; }
  return G.slice(od, i + 1);
}

const kandydaci = new Function(funkcja("kandydaciMiejscowosci") + "\nreturn kandydaciMiejscowosci;")();
sprawdz("miejscowość z początku albo z końca wpisu, w różnej kolejności", () => {
  assert.strictEqual(kandydaci("Lublin Narutowicza 5")[1], "Lublin Narutowicza");
  assert.ok(kandydaci("Lublin Narutowicza 5").includes("Lublin"));
  assert.strictEqual(kandydaci("Narutowicza 5 Lublin")[0], "Lublin");
  assert.strictEqual(kandydaci("Zalesie Górne")[0], "Zalesie Górne");
  assert.deepStrictEqual(kandydaci("Lublin, Narutowicza 5"), [], "z przecinkiem wpis jest już rozdzielony");
});
sprawdz("podpowiedzi bez sieci: tylko spis w telefonie, żadnego zapytania w trakcie pisania", () => {
  for (const f of ["kandydaciMiejscowosci", "podpowiedzi", "wybierzPodpowiedz"]) {
    const src = funkcja(f);
    assert.ok(!/fetch\(|geocode\(|XMLHttpRequest|sendBeacon|new Image/.test(src), f + " nie może sięgać do sieci");
  }
  assert.ok(/C\.findLocalities\(S\.localities/.test(funkcja("podpowiedzi")));
  // wpis pola uruchamia wyłącznie podpowiedzi; GUGiK dalej dopiero w obsłudze „submit”
  const wejscie = G.slice(G.indexOf('if (e.target.classList.contains("addr-q")) {'), G.indexOf('else if (e.target.id === "new-place-name")'));
  assert.ok(/podpowiedzi\(e\.target\)/.test(wejscie) && !/geocode|fetch/.test(wejscie));
});
sprawdz("każde pole adresu ma miejsce na podpowiedzi (TERAZ, Miejsca, umówione miejsce, Mapa)", () => {
  assert.ok(/<div class="addr-podp" id="addr-podp-\$\{ctx\}"><\/div>/.test(funkcja("addrBox")));
  // lista pól rośnie (1.8.25: „Skąd” na ekranie Mapa) — sprawdzamy każde pole, nie dosłowny zapis całej listy
  const lista = (G.match(/const ADDR_STATE = \{([^}]*)\}/) || [])[1] || "";
  for (const [ctx, stan] of [["live", "addr"], ["place", "addrPlace"], ["edit", "addrEdit"], ["cel", "addrCel"], ["spr", "addrSpr"], ["sprz", "addrSprZ"]])
    assert.ok(new RegExp(`\\b${ctx}: "${stan}"`).test(lista), `pole ${ctx} w ADDR_STATE`);
});
sprawdz("podpowiedź z województwem; wybrana miejscowość rozstrzyga wynik wyszukiwania", () => {
  assert.ok(/T\("woj\. \{w\}", \{ w: it\.woj \}\)/.test(funkcja("podpowiedzi")));
  assert.ok(/const ref = wybrana \|\| S\.userPos/.test(G));
});
sprawdz("„Trasa do adresu”: nic nie zapisuje i nie rusza alarmu", () => {
  const karta = funkcja("sprCard");
  const akcje = G.slice(G.indexOf('} else if (act === "spr-open") {'), G.indexOf('} else if (act === "addr-pick" && b.dataset.ctx === "cel") {'));
  for (const src of [karta, akcje]) {
    assert.ok(!/writeLS|localStorage|savePlaces|alarmDlaMiejsca\(true/.test(src), "sprawdzenie bez zapisu i bez alarmu");
  }
  assert.ok(/showRoute\("spr"\)/.test(akcje) && /id === "spr" \? sprPunkt\(\)/.test(G));
  // karta na ekranie Mapa: stale (do 1.8.25) albo — w wyglądzie MIX B+C — po dotknięciu kafla „Sprawdź trasę”
  const vm = funkcja("viewMapa");
  assert.ok(/sprCard\(\)/.test(vm), "karta na ekranie Mapa");
  assert.ok(/\$\{sprCard\(\)\}/.test(vm) || (/kafleMapy\(/.test(vm) && /kafel\("spr-open"/.test(funkcja("kafleMapy"))),
    "karta widoczna albo do otwarcia kaflem spr-open");
});
for (const j of ["en", "uk"]) sprawdz(`tłumaczenia ${j}`, () => {
  const s = fs.readFileSync(path.join(__dirname, "..", "grota", `jezyk-${j}.js`), "utf8");
  // 1.8.25: tytuł karty „Trasa do adresu” → „Sprawdź trasę” (karta ma teraz dwie opcje: Dokąd i Skąd)
  for (const k of ["Sprawdź trasę", "Miejscowości (podpowiedzi z telefonu):", "Dokąd — adres albo miejscowość", "Sprawdzenie — nic się nie zapisuje."])
    assert.ok(s.includes(JSON.stringify(k) + ":"), k);
});
console.log(`\n${ok} testów podpowiedzi i trasy do adresu zaliczonych`);
