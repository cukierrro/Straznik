// „W skrócie” na górze karty obiektu (pomysł użytkownika 28.11.2026: „Obiekt jest 70 km
// od Chełma, nie leci w Pana stronę”). Zdanie ma mówić to samo co reszta karty i nigdy
// nie uspokajać bez podstaw: kurs nieznany, domniemany i pozycja przybliżona — wprost.
//
// Uruchomienie:  node scripts/test_karta_skrot.cjs
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const { test } = require("node:test");

const ROOT = path.join(__dirname, "..");
const APP = fs.readFileSync(path.join(ROOT, "frontend", "app.js"), "utf8");
const Places = require(path.join(ROOT, "frontend", "places.js"));

function wytnij(od, doZnacznika) {
  const a = APP.indexOf(od);
  assert.ok(a >= 0, `brak w app.js: ${od}`);
  const b = APP.indexOf(doZnacznika, a + od.length);
  assert.ok(b > a, `brak końca po: ${od}`);
  return APP.slice(a, b);
}

function srodowisko({ hist = false, miejsca = [] } = {}) {
  const ctx = {
    UI: { t: (pl) => pl, isEn: false },
    esc2: (s) => String(s).replace(/</g, "&lt;"),
    histMode: hist, Places, savedPlaces: miejsca,
    ETA_SOURCE_BUFFER_MIN: 2.5,
    isApproxPosition: (t) => !!t.apx,
    kursDomniemany: (t) => !!t.domn,
    alarmSpeedKmh: () => 180,
  };
  vm.createContext(ctx);
  vm.runInContext([
    wytnij("function liczba1(", "\n/* Ocena kursu z ruchu"),
    wytnij("function ageLabel(", "\n}") + "\n}",
    wytnij("function kursZRuchuNiepotwierdzony(", "\n}") + "\n}",
    wytnij("const maKursDomniemany =", "\n"),
    wytnij("function skrotMiejscaProps(", "\n/* dymki"),
    "this.skrotMiejscaProps = skrotMiejscaProps; this.skrotKartyHTML = skrotKartyHTML;",
  ].join("\n"), ctx);
  return ctx;
}

const tekst = (html) => html.replace(/<[^>]+>/g, "");
// Dom w Chełmie; dron ok. 70 km na wschód (nad Ukrainą)
const DOM = { name: "Dom", precision: "gps", gps: { lat: 51.13, lon: 23.47 } };
const dron = (o = {}) => ({ id: "d1", lat: 51.13, lon: 24.47, heading: 90, pl_assessment: { heading_known: true }, ...o });

test("miejsce z GPS, obiekt odlatuje — „obecny kurs nie prowadzi w stronę tego miejsca”", () => {
  const c = srodowisko({ miejsca: [DOM] });
  const sm = c.skrotMiejscaProps(dron({ heading: 90 }));
  assert.equal(sm.sm_nazwa, "Dom");
  assert.ok(sm.sm_km > 65 && sm.sm_km < 75, `odległość ${sm.sm_km}`);
  assert.equal(sm.sm_powod, "course");
  const z = tekst(c.skrotKartyHTML({ ...sm, toward_pl: false }, "Dron / BpSP"));
  assert.match(z, /^W skrócie: Dron \/ BpSP jest ok\. \d+ km od miejsca „Dom”, obecny kurs nie prowadzi w stronę tego miejsca\.$/);
  // kurs na Polskę, ale nie na to miejsce — mówimy obie rzeczy, nie samo „nie w Twoją stronę”
  const z2 = tekst(c.skrotKartyHTML({ ...sm, toward_pl: true }, "Dron"));
  assert.ok(z2.includes("leci w stronę Polski, ale obecny kurs nie prowadzi w stronę tego miejsca"), z2);
});

test("miejsce z GPS, obiekt leci w jego stronę — czas jak w sekcji miejsc (prędkość, −2,5 min)", () => {
  const c = srodowisko({ miejsca: [DOM] });
  const sm = c.skrotMiejscaProps(dron({ heading: 270 }));
  assert.equal(sm.sm_powod, "");
  const oczek = Math.floor(sm.sm_km / 180 * 60 - 2.5);
  assert.equal(sm.sm_eta, oczek);
  const z = tekst(c.skrotKartyHTML({ ...sm, toward_pl: true }, "Dron / BpSP"));
  assert.ok(z.includes(`leci w jego stronę — przy tym kursie ok. ${oczek} min`), z);
});

test("kurs nieznany albo domniemany — nigdy „nie leci w Twoją stronę”", () => {
  const c = srodowisko({ miejsca: [DOM] });
  const nz = c.skrotMiejscaProps(dron({ pl_assessment: { heading_known: false } }));
  assert.equal(nz.sm_powod, "nieznany");
  const z1 = tekst(c.skrotKartyHTML({ ...nz, hdg_unknown: true }, "Dron"));
  assert.ok(z1.includes("kierunek lotu nieznany") && !/nie prowadzi|nie leci/.test(z1), z1);
  const z2 = tekst(c.skrotKartyHTML({ kurs_domn: 270, hdg_unknown: true, distance_text: "80 km", toward_pl: true }, "Dron"));
  assert.ok(z2.includes("kierunek lotu nieznany (zgłoszenie podaje tylko cel)") && !/leci w stronę Polski/.test(z2), z2);
});

test("pozycja przybliżona — bez odległości do miejsca i z zastrzeżeniem kursu", () => {
  const c = srodowisko({ miejsca: [DOM] });
  assert.deepEqual({ ...c.skrotMiejscaProps(dron({ apx: true })) }, {});
  const z = tekst(c.skrotKartyHTML({ apx: true, distance_text: "około 90 km (szacunek rejonowy)", toward_pl: true }, "Dron"));
  assert.ok(z.includes("od granicy Polski") && z.includes("pozycja przybliżona, kierunek lotu niepewny"), z);
});

test("bez miejsca z GPS — granica i werdykt kursu jak w karcie", () => {
  const c = srodowisko();
  assert.deepEqual({ ...c.skrotMiejscaProps(dron()) }, {});
  assert.equal(tekst(c.skrotKartyHTML({ distance_text: "54,7 km", toward_pl: true }, "Dron")),
    "W skrócie: Dron jest 54,7 km od granicy Polski, leci w stronę Polski.");
  assert.equal(tekst(c.skrotKartyHTML({ distance_text: "120 km", toward_pl: false }, "Rakieta")),
    "W skrócie: Rakieta jest 120 km od granicy Polski, nie leci w stronę Polski.");
  assert.equal(tekst(c.skrotKartyHTML({ distance_text: "nad Polską", toward_pl: true }, "Dron")),
    "W skrócie: Dron jest nad Polską, leci w stronę Polski.");
  // kurs z ruchu „na Polskę”, którego ślad nie potwierdza (jak courseVerdictHTML)
  const zb = { distance_text: "57 km", toward_pl: true, heading_measured: true, zb_min: 50, zb_a: 57.2, zb_b: 60.3 };
  assert.ok(tekst(c.skrotKartyHTML(zb, "Rakieta")).includes("kurs niepewny — nie zbliża się do granicy"));
});

test("stary meldunek i obiekt-duch z historii", () => {
  const c = srodowisko();
  assert.ok(tekst(c.skrotKartyHTML({ distance_text: "60 km", toward_pl: false, age_min: 25 }, "Dron"))
    .endsWith("(meldunek sprzed 25 min)."));
  // duch z historii: bez oceny kursu — bez werdyktu (jak courseVerdictHTML)
  assert.equal(tekst(c.skrotKartyHTML({ distance_text: "60 km", kurs_znany: false }, "Dron")),
    "W skrócie: Dron jest 60 km od granicy Polski.");
  // historia: miejsca z GPS nie liczymy (jak sekcja „Do zapisanych dokładnych lokalizacji”)
  assert.deepEqual({ ...srodowisko({ hist: true, miejsca: [DOM] }).skrotMiejscaProps(dron()) }, {});
});

test("najbliższe z kilku miejsc; nazwa miejsca jest escapowana", () => {
  const DALEKO = { name: "Działka", precision: "gps", gps: { lat: 52.4, lon: 21.0 } };
  const ZLE = { name: "<b>x</b>", precision: "gps", gps: { lat: 51.13, lon: 24.0 } };
  const c = srodowisko({ miejsca: [DALEKO, DOM, ZLE, { name: "Bez GPS", precision: "woj" }] });
  const sm = c.skrotMiejscaProps(dron());
  assert.equal(sm.sm_nazwa, "<b>x</b>");
  assert.ok(!c.skrotKartyHTML({ ...sm }, "Dron").includes("<b>x</b>"), "nazwa nie może wstawić HTML");
});

test("karta zaczyna się od zdania (nad zdjęciem); znacznik na żywo niesie dane miejsca", () => {
  // w nowym wyglądzie (?mapa=nowa) przed „W skrócie” stoi jeszcze mała karta; bez niego pusty napis
  assert.match(APP, /showCard\(`(?:\$\{nowaMapa \? malaKartaObiektu\([^}]*\) : ""\})?\$\{p\.znikl \? zniklHTML\(p, meta\.label\) : skrotKartyHTML\(p, meta\.label\)\}\$\{img\}/,
    "żywy obiekt: „W skrócie”; ślad obiektu, który zniknął: „Ostatni meldunek” (19.12.2026)");
  assert.match(APP, /\.\.\.zbProps,\s*\.\.\.skrotMiejscaProps\(t\),\s*eta: etaHtml\(t\)/);
});
