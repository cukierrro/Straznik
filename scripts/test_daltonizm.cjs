// Tryb dla daltonistów (1.8.24): paleta z wyglad.js, rozróżnialność w symulacji, podpięcie w obu wyglądach.
// Uruchom: node scripts/test_daltonizm.cjs
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const F = path.join(__dirname, "..", "frontend");
const czytaj = (p) => fs.readFileSync(path.join(F, p), "utf8");
let ok = 0;
const sprawdz = (opis, f) => { f(); ok++; console.log("OK  " + opis); };

function wyglad(zapis, mapa) {
  const klasy = new Set(), body = new Set(["nowa-mapa"]);
  const window = {};
  vm.runInNewContext(czytaj("wyglad.js"), {
    window, URLSearchParams, location: { search: mapa ? "?mapa=" + mapa : "" },
    localStorage: { getItem: (k) => (k === "straznik_daltonizm" ? zapis : null) },
    document: { documentElement: { classList: { add: (k) => klasy.add(k) } }, body: { classList: { remove: (k) => body.delete(k) } } },
  });
  return { window, klasy, body };
}

sprawdz("domyślnie wyłączony: brak palety i klasy, nic się nie zmienia", () => {
  const w = wyglad(null);
  assert.strictEqual(w.window.STRAZNIK_DALTONIZM, false);
  assert.strictEqual(w.window.KOLORY_DALT, null);
  assert.ok(!w.klasy.has("daltonizm"));
});
const { window: W, klasy } = wyglad("1");
const P = W.KOLORY_DALT;
sprawdz("włączony: paleta i klasa „daltonizm” na <html>, także w klasycznym wyglądzie", () => {
  assert.ok(P && klasy.has("daltonizm"));
  const k = wyglad("1", "stara");
  assert.ok(k.window.KOLORY_DALT && k.klasy.has("daltonizm") && k.window.STRAZNIK_WYGLAD === "klasyczny");
  for (const v of Object.values(P).filter((x) => typeof x === "string")) assert.ok(/^#[0-9A-F]{6}$/i.test(v), v);
});

// Symulacja: macierze Machado (2009) dla pełnego nasilenia, różnica barw ΔE w CIELAB
const M = {
  prot: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deut: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
  trit: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]],
};
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const gam = (c) => { c = Math.max(0, Math.min(1, c)); return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055); };
const hx = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const sym = (rgb, t) => { const l = rgb.map(lin); return M[t].map((r) => gam(r[0] * l[0] + r[1] * l[1] + r[2] * l[2])); };
function lab(rgb) {
  const [r, g, b] = rgb.map(lin);
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
const dE = (a, b) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));
function najmniejsza(kolory) {
  let m = Infinity;
  for (const t of ["norm", "prot", "deut", "trit"]) {
    const s = kolory.map((k) => (t === "norm" ? hx(k) : sym(hx(k), t)));
    for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) m = Math.min(m, dE(s[i], s[j]));
  }
  return m;
}
sprawdz("poziomy spokojny / żółty / czerwony: w każdej symulacji ΔE ≥ 45 (było 37)", () => {
  assert.ok(najmniejsza(["#35578f", P.brylaZolta, P.brylaCzerwona]) >= 45, "nowy wygląd");
  assert.ok(najmniejsza(["#233252", P.zolty, P.czerwony]) >= 45, "klasyczny");
  assert.ok(najmniejsza(["#35578f", "#c98e2a", "#bd3b4f"]) < 45, "punkt odniesienia: dotychczasowe barwy są gorsze");
});
sprawdz("czerwony ciemniejszy od żółtego (poziomy różnią się jasnością, nie samą barwą)", () => {
  for (const [z, c] of [[P.brylaZolta, P.brylaCzerwona], [P.zolty, P.czerwony], [P.rejonZolty, P.rejonCzerwony]])
    assert.ok(lab(hx(z))[0] - lab(hx(c))[0] >= 30, z + " / " + c);
});
sprawdz("groty nowej mapy: stany rozróżnialne lepiej niż dotąd (ΔE ≥ 12, było 5)", () => {
  assert.ok(najmniejsza([P.grotPunkty, P.grotNiepewny, P.grotSwiezy, "#b3c2d5", P.grotHistoria]) >= 12);
});

const app = czytaj("app.js"), nm = czytaj("nowa-mapa.js"), html = czytaj("index.html"), css = czytaj("style.css"), i18n = czytaj("i18n.js");
sprawdz("app.js: bryły, rejony UA, sąsiedzi, puls, obce maszyny, obwody i oś czasu biorą kolory z trybu", () => {
  for (const r of [/BRYLA_KOLOR = \{ high: kd\("brylaCzerwona"/, /kolorBryly\("high", kd\("czerwony"/, /const col = \["match", lvl, "red", kd\("rejonCzerwony"/,
    /"fill-color": kd\("alarm"/, /"circle-stroke-color": kd\("alarm"/, /const OBLAST_COLOR = kd\("obwod"/, /p\.level === "high" \? kd\("czerwony"/])
    assert.ok(r.test(app), String(r));
  assert.ok(!/color:#ffb020|color:#ff4d5e/.test(app), "napisy w kartach przez zmienne --dl-*");
});
sprawdz("nowa-mapa.js: groty i plakietki z palety trybu", () => {
  assert.ok(/const KOLOR = DK\s*\?/.test(nm) && /punkty: DK \? DK\.plakietkaPunkty/.test(nm));
});
sprawdz("ustawienie w Ustawienia → Mapa, z tłumaczeniem EN i UK", () => {
  const pane = html.slice(html.indexOf('data-pane="mapa"'), html.indexOf('id="lekki-head"'));
  assert.ok(pane.includes('id="set-daltonizm"') && pane.includes('id="dalt-note"'));
  assert.ok(i18n.includes('"Colour-blind mode" : "Tryb dla daltonistów"') && i18n.includes('"Режим для дальтоніків"'));
  assert.ok(/getElementById\("set-daltonizm"\)[\s\S]{0,400}straznik_daltonizm[\s\S]{0,200}location\.reload\(\)/.test(app));
});
sprawdz("style: zmienne trybu ponad nowym wyglądem, dioda błędu kwadratowa", () => {
  assert.ok(/html\.daltonizm body, html\.daltonizm body\.nowa-mapa \{[^}]*--red:[^}]*--dl-red:/.test(css));
  assert.ok(/html\.daltonizm \.led\.err i[^{]*\{ border-radius: 1px; \}/.test(css));
});
sprawdz("okno „Ikony obiektów” i ustawienie to ten sam przełącznik (straznik_daltonizm)", () => {
  assert.ok(/DALT_KLUCZ = "straznik_daltonizm"/.test(czytaj("ikony-zestawy.js")));
});
console.log(`\n${ok} testów trybu dla daltonistów zaliczonych`);
