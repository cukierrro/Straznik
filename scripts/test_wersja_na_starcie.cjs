// Numer wersji aplikacji na starcie (1.8.24, zgłoszenie z FB 22.12.2026). Uruchom: node scripts/test_wersja_na_starcie.cjs
"use strict";
const fs = require("fs"), path = require("path"), assert = require("assert");
const F = (p) => fs.readFileSync(path.join(__dirname, "..", "frontend", p), "utf8");
const app = F("app.js"), html = F("index.html");
let ok = 0;
const sprawdz = (opis, f) => { f(); ok++; console.log("OK  " + opis); };
// Koniec funkcji wzorcem, nie dosłownym "\n}\n": przy core.autocrlf=true (domyślne w Git for
// Windows) plik ma CRLF, indexOf dawał -1, wycinek był pusty i test padał na „wpiszWersjeApki
// is not defined” — czyli nie sprawdzał nic. Test, nie kod (AGENTS.md pkt 7).
const od = app.indexOf("function wpiszWersjeApki(");
const zamkniecie = /\r?\n\}\r?\n/.exec(app.slice(od));
assert.ok(od >= 0 && zamkniecie, "nie znalazłem funkcji wpiszWersjeApki w app.js");
const zrodlo = app.slice(od, od + zamkniecie.index + zamkniecie[0].indexOf("}") + 1);
function proba(w, jezyk = "pl") {
  const el = [{ hidden: true, textContent: "" }, { hidden: true, textContent: "" }];
  const UI = { t: (pl, en, uk) => (jezyk === "en" ? en : jezyk === "uk" ? uk : pl) };
  new Function("document", "UI", zrodlo + "\nwpiszWersjeApki(" + JSON.stringify(w) + ");")({ querySelectorAll: () => el }, UI);
  return el;
}
sprawdz("poprawny numer: oba napisy widoczne, w trzech językach", () => {
  assert.ok(proba("1.8.24").every((e) => !e.hidden && e.textContent === "wersja 1.8.24"));
  assert.strictEqual(proba("1.8.24", "en")[0].textContent, "version 1.8.24");
  assert.strictEqual(proba("1.8.24", "uk")[0].textContent, "версія 1.8.24");
});
sprawdz("brak albo dziwny zapis: napisy ukryte (nic nie wstawiamy z pamięci bez sprawdzenia)", () => {
  for (const w of [null, "", "abc", "1.8.24<b>", "1", "9999.1"]) assert.ok(proba(w).every((e) => e.hidden), String(w));
});
sprawdz("miejsca: okno „O aplikacji” (otwiera się na starcie) i Menu; tylko w aplikacji, ukryte do odczytu", () => {
  const m = (html.match(/<p class="(about|menu)-wersja app-only"[^>]*>/g) || []).filter((t) => /data-wersja-apki/.test(t) && /\shidden[\s>]/.test(t));
  assert.strictEqual(m.length, 2);
  assert.ok(html.indexOf('class="about-wersja') > html.indexOf('id="about"') && html.indexOf('class="menu-wersja') > html.indexOf('id="more-h"'));
});
sprawdz("wersja z telefonu (jak w Ustawieniach), zapamiętana na następny start", () => {
  assert.ok(/if \(IS_APP\) \{[\s\S]{0,200}wpiszWersjeApki\(localStorage\.getItem\(WERSJA_KLUCZ\)\)[\s\S]{0,200}BG\(\)\?\.status\(\)[\s\S]{0,120}s\?\.appVersion \|\| s\?\.iosAppVersion/.test(app));
});
console.log(`\n${ok} testów numeru wersji zaliczonych`);
