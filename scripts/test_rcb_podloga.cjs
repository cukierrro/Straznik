// Lustro scripts/test_rcb_podloga.py dla silnika wbudowanego (tryb bez serwera):
// alert RCB 2. i 3. stopnia dodaje najwyżej 1,5 pkt i jest podłogą (decyzja usera 05.12.2026).
// Uruchomienie: node scripts/test_rcb_podloga.cjs
"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");

const kod = fs.readFileSync("frontend/engine.js", "utf8");
// koniec linii w kopii roboczej bywa CRLF — końce szukamy wyrażeniem, nie dosłownie
const linia = (od) => {
  const i = kod.indexOf(od);
  assert.ok(i >= 0, od);
  return kod.slice(i).split(/\r?\n/)[0];
};
const funkcja = (od) => {
  const i = kod.indexOf(od);
  assert.ok(i >= 0, od);
  const m = /\r?\n\}\r?\n/.exec(kod.slice(i));
  assert.ok(m, "koniec " + od);
  return kod.slice(i, i + m.index) + "\n}";
};
const ctx = vm.createContext({});
vm.runInContext([
  linia("const RCB_LEVEL_MARKERS"), linia("const RCB_LEVEL_POINTS"),
  funkcja("function rcbLevel(text)"), funkcja("function rcbPodloga(per)"),
  "this.rcbPodloga = rcbPodloga;",
].join("\n"), ctx);

function wynik(reszta, ...rcb) {
  const signals = rcb.map(([p, lvl]) => ({ event_type: "rcb_alert", counted_points: p, details: { rcb_level: lvl } }));
  signals.push({ event_type: "neptun_threat", counted_points: reszta });
  const per = { lubelskie: { score: reszta + rcb.reduce((a, [p]) => a + p, 0), signals } };
  ctx.rcbPodloga(per);
  return { score: Math.round(per.lubelskie.score * 100) / 100, signals };
}

test("3. stopień przy 7 pkt własnych: 8,5 zamiast 11,5", () => assert.equal(wynik(7, [4.5, 3]).score, 8.5));
test("sam 3. stopień trzyma pełne 4,5 pkt", () => assert.equal(wynik(0, [4.5, 3]).score, 4.5));
test("2 pkt + 3. stopień: podłoga 4,5", () => assert.equal(wynik(2, [4.5, 3]).score, 4.5));
test("1 pkt + 2. stopień: podłoga 3,0", () => assert.equal(wynik(1, [3, 2]).score, 3));
test("1. stopień dodaje się jak dotąd: 1,7 + 1,5 = 3,2", () => assert.equal(wynik(1.7, [1.5, 1]).score, 3.2));
test("stopień ze znacznika w treści, gdy brak pola", () => {
  const per = { m: { score: 11.5, signals: [
    { event_type: "rso_alert", counted_points: 4.5, title: "UWAGA! Znajdź bezpieczne miejsce" },
    { event_type: "x", counted_points: 7 }] } };
  ctx.rcbPodloga(per);
  assert.equal(Math.round(per.m.score * 10) / 10, 8.5);
});
test("rozbicie: alert pokazuje wkład 1,5 i znacznik, suma = wynik", () => {
  const w = wynik(7, [4.5, 3]);
  const a = w.signals.find(x => x.event_type === "rcb_alert");
  assert.equal(a.counted_points, 1.5);
  assert.equal(a.rcb_podloga, true);
  assert.ok(Math.abs(w.signals.reduce((s, x) => s + x.counted_points, 0) - w.score) < 0.11);
});
test("accumulate woła regułę na końcu", () => assert.ok(/ {2}rcbPodloga\(per\);\r?\n {2}return per;\r?\n\}/.test(kod)));
