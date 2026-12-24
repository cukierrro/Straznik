// Karta obiektu nie zasłania dotkniętego obiektu (1.8.24, zgłoszenie z FB: niskie okno na laptopie).
// Uruchom: node scripts/test_karta_nie_zaslania.cjs
"use strict";
const fs = require("fs"), path = require("path"), assert = require("assert");
const app = fs.readFileSync(path.join(__dirname, "..", "frontend", "app.js"), "utf8");
let ok = 0;
const sprawdz = (opis, f) => { f(); ok++; console.log("OK  " + opis); };

const od = app.indexOf("function odslonSpodKarty(");
assert.ok(od > 0, "brak odslonSpodKarty");
let i = app.indexOf("{", od), g = 0;
for (; i < app.length; i++) { if (app[i] === "{") g++; else if (app[i] === "}" && --g === 0) break; }
const zrodlo = app.slice(od, i + 1);

function proba({ punkt, karta, duza = false, ukryta = false, ruch = false, szer = 683, topbar = 70 }) {
  const przesuniecia = [];
  const map = { isMoving: () => ruch, project: () => ({ x: punkt[0], y: punkt[1] }), getContainer: () => ({ getBoundingClientRect: () => ({ left: 0, top: 0 }) }),
    panBy: (d) => przesuniecia.push(d) };
  const card = { classList: { contains: (k) => (k === "big" ? duza : k === "hidden" ? ukryta : false) },
    getBoundingClientRect: () => ({ left: karta[0], top: karta[1], right: karta[2], bottom: karta[3] }) };
  const document = { getElementById: () => card, documentElement: {} };
  const fn = new Function("map", "mapReady", "document", "getComputedStyle", "innerWidth", "requestAnimationFrame",
    zrodlo + "\nreturn odslonSpodKarty;")(map, true, document, () => ({ getPropertyValue: () => topbar + "px" }), szer, (f) => f());
  fn(null, { lon: 24, lat: 51 });
  return przesuniecia;
}
// okno 683 × 560: karta 8–437 × 212–344 (zmierzona w przeglądarce 24.12.2026)
const KARTA = [8, 212, 437, 344];
sprawdz("obiekt pod kartą → mapa przesuwa się raz, obiekt staje nad kartą", () => {
  const p = proba({ punkt: [289, 268], karta: KARTA });
  assert.strictEqual(p.length, 1);
  assert.strictEqual(p[0][0], 0);
  assert.strictEqual(268 - p[0][1], KARTA[1] - 44);
});
sprawdz("obiekt poza kartą → mapa stoi", () => {
  assert.strictEqual(proba({ punkt: [560, 120], karta: KARTA }).length, 0);
  assert.strictEqual(proba({ punkt: [289, 150], karta: KARTA }).length, 0);
});
sprawdz("brak miejsca nad kartą → obiekt na prawo od niej", () => {
  const p = proba({ punkt: [200, 140], karta: [8, 110, 437, 300], topbar: 70 });
  assert.strictEqual(p.length, 1);
  assert.strictEqual(p[0][1], 0);
  assert.strictEqual(200 - p[0][0], 437 + 44);
});
sprawdz("karta rozwinięta, ukryta albo mapa w ruchu → nic nie robi", () => {
  for (const o of [{ duza: true }, { ukryta: true }, { ruch: true }])
    assert.strictEqual(proba({ punkt: [289, 268], karta: KARTA, ...o }).length, 0, JSON.stringify(o));
});
sprawdz("wywoływane przy karcie obiektu i karcie samolotu", () => {
  assert.strictEqual((app.match(/odslonSpodKarty\(lngLat, p\);/g) || []).length, 2);
});
console.log(`\n${ok} testów karty zaliczonych`);
