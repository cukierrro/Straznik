// Zestawy ikon (1.8.24): wybór, tryb dla daltonistów, zgodność z nową mapą i czystość plików.
// Uruchom: node scripts/test_ikony_zestawy.cjs
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const F = path.join(__dirname, "..", "frontend");
const czytaj = (p) => fs.readFileSync(path.join(F, p), "utf8");
let ok = 0;
const sprawdz = (opis, f) => { f(); ok++; console.log("OK  " + opis); };

// moduł w piaskownicy: localStorage w pamięci, bez DOM
function zaladuj(zapis) {
  const pamiec = new Map(zapis === undefined ? [] : [["straznik_ikony", zapis]]);
  const window = {
    localStorage: { getItem: (k) => (pamiec.has(k) ? pamiec.get(k) : null), setItem: (k, v) => pamiec.set(k, String(v)), removeItem: (k) => pamiec.delete(k) },
  };
  const document = { readyState: "complete", getElementById: () => null, addEventListener() {} };
  vm.runInNewContext(czytaj("ikony-zestawy.js"), { window, document, console, fetch: () => Promise.reject(new Error("bez sieci")) });
  return { Z: window.IkonyZestawy, pamiec };
}

sprawdz("brak zapisu = obecne ikony, nic się nie składa ani nie pobiera", () => {
  const { Z } = zaladuj();
  assert.deepStrictEqual({ ...Z.wybor() }, { zestaw: "obecny", paleta: "01-sygnal", paletaObecnych: "oryginalne", daltonizm: false });
  assert.strictEqual(Z.rysowany(Z.wybor()), null);
  assert.strictEqual(Z.klucz(Z.wybor()), "obecny");
});
sprawdz("uszkodzony albo obcy zapis nie psuje mapy", () => {
  for (const zly of ["{", "null", "[]", '{"zestaw":"11"}', '{"zestaw":"../x","paleta":"<b>"}', '{"daltonizm":"tak"}'])
    assert.strictEqual(zaladuj(zly).Z.rysowany(zaladuj(zly).Z.wybor()), null, zly);
});
sprawdz("tryb dla daltonistów zastępuje paletę i nie kasuje wybranej", () => {
  const { Z, pamiec } = zaladuj();
  Z.zapisz({ zestaw: "07", paleta: "05-limonka", daltonizm: true });
  assert.deepStrictEqual({ ...Z.rysowany(Z.wybor()) }, { zestaw: "07", paleta: "daltonizm" });
  Z.zapisz({ ...Z.wybor(), daltonizm: false });
  assert.deepStrictEqual({ ...Z.rysowany(Z.wybor()) }, { zestaw: "07", paleta: "05-limonka" });
  assert.ok(JSON.parse(pamiec.get("straznik_ikony")).paleta === "05-limonka");
});
// 1.8.25: maski obecnych ikon (zo-*.webp) — daltonizm zostawia obecne kształty; zestaw 01 tylko jako zapas bez masek
sprawdz("daltonizm przy „Obecnych” zostawia obecne kształty, a bez masek bierze zestaw 01 MIX", () => {
  const { Z } = zaladuj();
  assert.deepStrictEqual({ ...Z.rysowany({ zestaw: "obecny", paleta: "03-zmierzch", daltonizm: true }) }, { zestaw: "obecny", paleta: "daltonizm" });
  assert.ok(/if \(r\.paleta !== DALTONIZM\) throw e;[\s\S]{0,160}atlasZestawu\(m, ZESTAW_DALTONIZMU, p, c, g\)/.test(czytaj("ikony-zestawy.js")),
    "zapas: daltonizm na zestawie 01, inna paleta → obecne ikony (błąd → ikony.webp w nowa-mapa.js)");
});
sprawdz("zapis z 1.8.24 (okno zapisywało „01-sygnal” każdemu) nie przemalowuje „Obecnych”", () => {
  const { Z } = zaladuj('{"zestaw":"obecny","paleta":"01-sygnal"}');
  assert.strictEqual(Z.rysowany(Z.wybor()), null);
  assert.strictEqual(Z.klucz(Z.wybor()), "obecny");
});
sprawdz("„Obecne” mają własną paletę, inne zestawy swoją — zapis trzyma obie", () => {
  const { Z, pamiec } = zaladuj();
  Z.zapisz({ zestaw: "obecny", paleta: "05-limonka", paletaObecnych: "03-zmierzch" });
  assert.deepStrictEqual({ ...Z.rysowany(Z.wybor()) }, { zestaw: "obecny", paleta: "03-zmierzch" });
  Z.zapisz({ ...Z.wybor(), zestaw: "02" });
  assert.deepStrictEqual({ ...Z.rysowany(Z.wybor()) }, { zestaw: "02", paleta: "05-limonka" });
  assert.deepStrictEqual(JSON.parse(pamiec.get("straznik_ikony")), { zestaw: "02", paleta: "05-limonka", paletaObecnych: "03-zmierzch" });
  Z.zapisz({ ...Z.wybor(), zestaw: "obecny", paletaObecnych: "oryginalne" });
  assert.strictEqual(Z.rysowany(Z.wybor()), null, "„Oryginalne kolory” = ikony.webp bez zmian");
  for (const zly of ["<b>", "../x", "daltonizm", 7, null]) assert.strictEqual(Z.popraw({ paletaObecnych: zly }).paletaObecnych, "oryginalne", String(zly));
});
sprawdz("klucz pamięci rozróżnia zestaw, paletę i daltonizm", () => {
  const { Z } = zaladuj();
  const k = new Set([{ zestaw: "04" }, { zestaw: "04", paleta: "02-bursztyn" }, { zestaw: "04", daltonizm: true }, { zestaw: "05" },
    { zestaw: "obecny", paletaObecnych: "02-bursztyn" }, { zestaw: "obecny", daltonizm: true }, { zestaw: "obecny" }].map((v) => Z.klucz(v)));
  assert.strictEqual(k.size, 7);
});

const { Z } = zaladuj();
sprawdz("kolejność ikon taka sama jak w nowa-mapa.js", () => {
  const m = czytaj("nowa-mapa.js").match(/const IKONY = (\[[\s\S]*?\]);/);
  assert.ok(m, "brak IKONY w nowa-mapa.js");
  assert.deepStrictEqual(Array.from(Z.IKONY), Array.from(vm.runInNewContext(m[1])));
});
sprawdz("index.html: moduł przed nowa-mapa.js, okno i wiersz w Menu na miejscu", () => {
  const h = czytaj("index.html");
  const a = h.indexOf('src="ikony-zestawy.js'), b = h.indexOf('src="nowa-mapa.js');
  assert.ok(a > 0 && b > a, "kolejność skryptów");
  for (const id of ["ikony-okno", "btn-ikony", "iz-zestawy", "iz-palety", "iz-palety-blok", "iz-palety-uwaga", "iz-daltonizm", "iz-podglad", "iz-blad"])
    assert.ok(h.includes(`id="${id}"`), id);
  assert.ok(h.indexOf('id="btn-ikony"') > h.indexOf('id="btn-wyglad"') && h.indexOf('id="btn-ikony"') < h.indexOf('id="btn-watch"'), "wiersz pod Klasycznym wyglądem");
});
sprawdz("nowa-mapa.js: wybrany zestaw z limitem czasu i powrotem do ikony.webp", () => {
  const s = czytaj("nowa-mapa.js");
  assert.ok(/async function atlasIkon\(\)[\s\S]*?IkonyZestawy[\s\S]*?catch[\s\S]*?return obrazek\("ikony\.webp"\)/.test(s));
  assert.ok(/Promise\.all\(\[\s*styl,\s*atlasIkon\(\)\s*\]\)/.test(s));
});

const K = path.join(F, "assets", "nowa-mapa", "zestawy");
const meta = JSON.parse(fs.readFileSync(path.join(K, "zestawy.json"), "utf8"));
sprawdz("zestawy.json: 10 zestawów, 10 palet + daltonizm, każda z 26 typami po 3 kolory", () => {
  assert.deepStrictEqual(meta.zestawy.map((z) => z.id), ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10"]);
  assert.strictEqual(meta.palety.length, 11);
  assert.ok(meta.palety.some((p) => p.id === "daltonizm") && meta.palety.some((p) => p.id === "01-sygnal"));
  for (const p of meta.palety) {
    assert.ok(/^((0[1-9]|10)-[a-z-]{2,30}|daltonizm)$/.test(p.id), p.id);
    for (const t of Z.IKONY) {
      assert.ok(Array.isArray(p.kolory[t]) && p.kolory[t].length === 3, p.id + " " + t);
      for (const k of p.kolory[t]) assert.ok(/^#[0-9A-F]{6}$/.test(k), p.id + " " + t + " " + k);
    }
  }
  for (const t of Z.IKONY) assert.ok(Array.isArray(meta.klatki[t]) && meta.klatki[t].length === 2, "klatka " + t);
});
sprawdz("KAB nie jest żółty w żadnej palecie (żółty = stan „niepewny”)", () => {
  for (const p of meta.palety) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(p.kolory.kab[0].slice(i, i + 2), 16));
    assert.ok(!(r > 180 && g > 150 && b < 110), p.id + " " + p.kolory.kab[0]);
  }
});
sprawdz("ścieżki zestawów: tylko [kolor 0–2, polecenia ścieżki, reguła 0/1], bez obcych znaków", () => {
  for (const z of meta.zestawy) {
    const d = JSON.parse(fs.readFileSync(path.join(K, `z${z.id}.json`), "utf8"));
    assert.deepStrictEqual(Object.keys(d).sort(), Array.from(Z.IKONY).sort(), z.id);
    for (const t of Z.IKONY) {
      assert.ok(d[t].length >= 1, z.id + t);
      for (const s of d[t]) {
        assert.ok(s.length === 3 && [0, 1, 2].includes(s[0]) && [0, 1].includes(s[2]), z.id + t);
        assert.ok(/^[MmLlHhVvCcSsQqTtAaZz0-9.,\s\-eE+]+$/.test(s[1]), z.id + t);
      }
    }
    if (z.cieniowanie) for (const r of ["maski", "swiatlo"]) {
      const b = fs.readFileSync(path.join(K, `z${z.id}-${r}.webp`));
      assert.ok(b.slice(0, 4).toString() === "RIFF" && b.slice(8, 12).toString() === "WEBP", z.id + r);
    }
  }
  assert.deepStrictEqual(meta.zestawy.filter((z) => z.cieniowanie).map((z) => z.id), ["01", "02", "03", "04"]);
});
sprawdz("maski „Obecnych”: zo.json z klatkami wszystkich ikon i dwa pliki WebP (dokładność — test_ikony_obecne.py)", () => {
  const zo = JSON.parse(fs.readFileSync(path.join(K, "zo.json"), "utf8"));
  assert.deepStrictEqual(Object.keys(zo.klatki), Array.from(Z.IKONY));
  Z.IKONY.forEach((t, n) => assert.deepStrictEqual(zo.klatki[t], [128 * (n % 4), 128 * Math.floor(n / 4)], t));
  for (const r of ["maski", "swiatlo"]) {
    const b = fs.readFileSync(path.join(K, `zo-${r}.webp`));
    assert.ok(b.slice(0, 4).toString() === "RIFF" && b.slice(8, 12).toString() === "WEBP", r);
  }
  const src = czytaj("ikony-zestawy.js");
  assert.ok(/json\("zo\.json"\), obrazek\("zo-maski\.webp"\), obrazek\("zo-swiatlo\.webp"\)/.test(src) && /cieniuj\(g, mk, sw, zo\.klatki, p\.kolory\)/.test(src));
});
sprawdz("okno: „Oryginalne kolory” tylko przy „Obecnych”, każdy zestaw pokazuje swoją paletę, napis o stałych kolorach usunięty", () => {
  const src = czytaj("ikony-zestawy.js");
  assert.ok(/radio\("iz-p", ORYGINALNE, T\("Oryginalne kolory", "Original colours", "Оригінальні кольори"\)/.test(src));
  assert.ok(/i\.closest\("\.iz-opcja"\)\.hidden = oryg && zestaw !== OBECNY/.test(src));
  assert.ok(/if \(okno\.dataset\.zestaw !== z\) zaznaczPalete\(okno, stary, z\)/.test(src));
  assert.ok(!/stałe kolory|fixed colours/.test(src.replace(/\/\*[\s\S]*?\*\//g, "")));
});
sprawdz("tłumaczenia okna: EN w i18n.js i UK w słowniku", () => {
  const s = czytaj("i18n.js");
  for (const t of ['set("#m-ikony", "Object icons")', 'set("#iz-dalt-t", "Colour-blind mode")', '"Object icons": "Значки', '"Colour-blind mode": "Режим'])
    assert.ok(s.includes(t), t);
});
sprawdz("okno tłumaczy przez window.I18N, nie window.UI (na emulatorze 24.12 EN/UK miały polskie nazwy)", () => {
  const src = czytaj("ikony-zestawy.js");
  assert.ok(/host\.I18N\.t\(pl, en, uk\)/.test(src) && !/host\.UI\b/.test(src));
  assert.ok(/window\.I18N\s*=/.test(czytaj("i18n.js")), "i18n.js ustawia window.I18N");
  const h = czytaj("index.html");
  assert.ok(h.indexOf('src="i18n.js') > 0 && h.indexOf('src="i18n.js') < h.indexOf('src="ikony-zestawy.js'), "i18n.js przed modułem");
});
console.log(`\n${ok} testów zestawów ikon zaliczonych`);
