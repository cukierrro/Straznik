// GROTA: pole tekstowe nie traci kursora ani wpisu, gdy panel rysuje się od nowa.
// Zgłoszenie usera 27.12.2026: „przy wpisywaniu adresu i nazwy w Moich miejscach kursor przeskakuje
// na początek” — „wystarczy kilka sekund kursor zostawić i wraca na początek”. Strażnik co kilka sekund
// podaje świeży stan alarmu (pole ts), GROTA robi render(), a pole powstaje od nowa: fokus wracał
// z kursorem na początku, a „Nazwa” dostawała wartość z zapisanego, przyciętego miejsca (bez spacji).
// Test składa zapamietajFokus() z grota/grota.js na atrapie DOM i sprawdza samo zachowanie.
// Uruchom: node scripts/test_grota_fokus_pisania.cjs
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
const klikalne = (G.match(/const KLIKALNE = ("[^"]+");/) || [])[1];
assert.ok(klikalne, "brak listy KLIKALNE");

// atrapa: element z wartością, zaznaczeniem i fokusem
function pole({ tag = "INPUT", type = "text", id = "", value = "", start = 0, end = start, act = "" } = {}) {
  return {
    tagName: tag, type, id, value, selectionStart: start, selectionEnd: end, selectionDirection: "none",
    scrollLeft: 0, scrollTop: 0, dataset: act ? { act } : {},
    focus() { swiat.aktywny = this; this.selectionStart = 0; this.selectionEnd = 0; },  // jak WebView: kursor na początku
    setSelectionRange(s, e) { this.selectionStart = s; this.selectionEnd = e; },
  };
}
const swiat = { aktywny: null, elementy: [] };
const panel = { contains: (el) => swiat.elementy.includes(el), querySelectorAll: () => swiat.elementy };
const zrob = new Function("panel", "document", `const KLIKALNE = ${klikalne};\n${funkcja("podpis")}\n${funkcja("zapamietajFokus")}\nreturn zapamietajFokus;`);
const zapamietajFokus = zrob(panel, { get activeElement() { return swiat.aktywny; } });

function przerysuj(stare, nowe) {
  swiat.elementy = stare; swiat.aktywny = stare.find((e) => e.aktywny) || null;
  const wroc = zapamietajFokus();
  swiat.elementy = nowe; swiat.aktywny = null;   // render(): panel.innerHTML od nowa, fokus na <body>
  wroc();
}

sprawdz("„Nazwa”: spacja na końcu i kursor zostają po przerysowaniu", () => {
  const stare = pole({ id: "place-name-m1", value: "Dom ", start: 4 }); stare.aktywny = true;
  const nowe = pole({ id: "place-name-m1", value: "Dom" });     // wartość z zapisanego, przyciętego miejsca
  przerysuj([pole({ tag: "BUTTON", act: "x" }), stare], [pole({ tag: "BUTTON", act: "x" }), nowe]);
  assert.strictEqual(swiat.aktywny, nowe, "fokus wraca do tego samego pola");
  assert.strictEqual(nowe.value, "Dom ", "wpisany tekst ze spacją");
  assert.strictEqual(nowe.selectionStart, 4, "kursor tam, gdzie był, a nie na początku");
});
sprawdz("pole adresu: kursor w środku wpisu i zaznaczenie zostają", () => {
  const stare = pole({ id: "addr-q-edit", value: "Lublin Narutowicza 5", start: 7, end: 18 }); stare.aktywny = true;
  const nowe = pole({ id: "addr-q-edit", value: "Lublin Narutowicza 5" });
  przerysuj([stare], [nowe]);
  assert.deepStrictEqual([nowe.selectionStart, nowe.selectionEnd], [7, 18]);
});
sprawdz("notatka (textarea) zachowuje wpis i kursor", () => {
  const stare = pole({ tag: "TEXTAREA", id: "note-m1-p2", value: "klucz u sąsiada\n", start: 16 }); stare.aktywny = true;
  const nowe = pole({ tag: "TEXTAREA", id: "note-m1-p2", value: "klucz u sąsiada" });
  przerysuj([stare], [nowe]);
  assert.strictEqual(nowe.value, "klucz u sąsiada\n");
  assert.strictEqual(nowe.selectionStart, 16);
});
sprawdz("pole zniknęło — fokus idzie do sąsiada, ale wpis nie trafia do innego pola", () => {
  const stare = pole({ id: "new-place-name", value: "Szkoła", start: 6 }); stare.aktywny = true;
  const inne = pole({ id: "addr-q-place", value: "" });
  przerysuj([stare], [inne]);
  assert.strictEqual(swiat.aktywny, inne);
  assert.strictEqual(inne.value, "", "tekst z innego pola nie może się przenieść");
});
sprawdz("przycisk: tylko fokus, jak dotąd", () => {
  const stary = pole({ tag: "BUTTON", act: "open-place" }); stary.aktywny = true;
  const nowy = pole({ tag: "BUTTON", act: "open-place" });
  przerysuj([stary], [nowy]);
  assert.strictEqual(swiat.aktywny, nowy);
});

console.log(`\n${ok} sprawdzeń OK`);
