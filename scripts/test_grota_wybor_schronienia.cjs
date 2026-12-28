// GROTA 1.8.25 — dwa błędy znalezione przy przeglądzie wyglądu 26.12.2026:
//  1. „Wybierz nowe schronienie” (ostrzeżenie o zmianie wykazu PSP) przewijało do .place-card .place-details —
//     elementów sprzed przebudowy ekranu miejsca z 21.12. Przycisk nic widocznego nie robił, a przy 3/3
//     wybór był ukryty, więc z ostrzeżenia nie dało się dojść do nowego schronienia. Punkt, którego nie ma
//     już w wykazie, zajmował miejsce na liście, ale nie było go widać i nie dało się go zwolnić.
//  2. Nagłówek propozycji w TERAZ mówił „Najbliższe sprawdzone miejsce schronienia” także wtedy, gdy w pobliżu
//     były same punkty o wątpliwym położeniu (liveBest → doubtfulOnly).
// Uruchom: node scripts/test_grota_wybor_schronienia.cjs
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
function akcja(warunek) {
  const od = G.indexOf(warunek);
  assert.ok(od > 0, "brak akcji " + warunek);
  return G.slice(od, G.indexOf("} else if (act", od + warunek.length));
}

sprawdz("„Wybierz nowe schronienie” otwiera wybór i ustawia na nim fokus — bez martwych selektorów", () => {
  const a = akcja('act === "wybierz-schronienie"');
  const kod = a.replace(/^\s*\/\/.*$/gm, "");          // komentarz może wspominać stary selektor
  assert.ok(!/place-details/.test(kod), "selektor sprzed przebudowy z 21.12");
  assert.ok(/S\.wyborOtwarty\s*=\s*b\.dataset\.id/.test(a), "wybór ma się otworzyć");
  assert.ok(/getElementById\(`wybor-\$\{b\.dataset\.id\}`\)/.test(a) && /\.focus\(/.test(a));
  // cel fokusu istnieje w widoku wyboru
  assert.ok(/<h3 id="wybor-\$\{esc\(pl\.id\)\}" tabindex="-1">/.test(funkcja("wyborSchronien")));
});

sprawdz("wybór widać także przy pełnej liście; limit liczony po zapisanych identyfikatorach", () => {
  const e = funkcja("ekranMiejsca");
  assert.ok(/const wybor = S\.wyborOtwarty === pl\.id \|\| !saved\.length;/.test(e), "nie ukrywać wyboru przy 3/3");
  assert.ok(/\(\{n\}\/3\)", \{ n: pl\.shelters\.length \}/.test(e), "licznik obejmuje punkt, którego nie ma w wykazie");
  assert.ok(/saved\.length && pl\.shelters\.length < 3 \?/.test(e), "„Dodaj kolejne” tylko, gdy jest wolne miejsce");
  assert.ok(/pl\.shelters\.length >= 3 \? zwolnijMiejsce\(pl\)/.test(funkcja("wyborSchronien")));
});

sprawdz("„Zwolnij” obejmuje też punkt spoza wykazu, zmienione idą pierwsze, nic nie znika samo", () => {
  const z = funkcja("zwolnijMiejsce");
  assert.ok(/pl\.shelters\]\.sort/.test(z) && /zmienioneSchronienia\(pl, S\.byId/.test(z), "lista z pl.shelters, nie z S.byId");
  assert.ok(/esc\(p \? p\.adres : (z\?\.adres \|\| )?sid\)/.test(z), "punkt spoza paczki pokazany adresem, gdy go znamy, inaczej numerem — bezpiecznie");
  assert.ok(/data-act="zwolnij-schronienie"/.test(z));
  const a = akcja('act === "zwolnij-schronienie"');
  assert.ok(/pl\.shelters = pl\.shelters\.filter\(\(x\) => x !== sid\)/.test(a));
  // nagrana trasa ginie tylko po potwierdzeniu; notatka zostaje jak przy „Usuń z listy”
  assert.ok(/if \(pl\.routes\?\.\[sid\]\) zapytaj\(\{[^}]*grozne: true, akcja: zwolnij/.test(a), "trasa — tylko po pytaniu");
  assert.ok(!/delete pl\.access/.test(a), "notatki o wejściu nie kasujemy");
  assert.ok(/zapomnijWykaz\(pl, sid\)/.test(a) && /savePlaces\(\)/.test(a));
  // tekst pytania musi być w słowniku (przekazywany jako napis do zapytaj())
  for (const j of ["jezyk-en.js", "jezyk-uk.js"]) {
    const s = fs.readFileSync(path.join(KAT, j), "utf8");
    for (const k of ["Zwolnić to miejsce? Nagrana do niego trasa zostanie usunięta.", "Lista ma już 3 schronienia.", "Zwolnij"])
      assert.ok(s.includes(`"${k}":`), `${j}: brak „${k}”`);
  }
});

sprawdz("TERAZ: nagłówek propozycji zgodny z położeniem punktu; ostrzeżenie przy samych wątpliwych", () => {
  const m = funkcja("mainOption");
  assert.ok(/t\.level === "watpliwe" \? T\("Najbliższy punkt — położenie wątpliwe"\)/.test(m));
  assert.ok(/t\.level === "uwaga" \? T\("Najbliższe miejsce schronienia — położenie do sprawdzenia"\)/.test(m));
  // „sprawdzone” zostaje tylko jako ostatnia gałąź — dla położenia sprawdzonego
  const i = m.indexOf('T("Najbliższe sprawdzone miejsce schronienia")');
  assert.ok(i > m.indexOf('t.level === "uwaga"'), "„sprawdzone” nie może być domyślną etykietą przed sprawdzeniem poziomu");
  assert.ok(/L\.doubtfulOnly && L\.options\.length \? `<p class="sim">\$\{T\("W pobliżu są tylko punkty o wątpliwym położeniu/.test(G));
  for (const j of ["jezyk-en.js", "jezyk-uk.js"]) {
    const s = fs.readFileSync(path.join(KAT, j), "utf8");
    for (const k of ["Najbliższy punkt — położenie wątpliwe", "Najbliższe miejsce schronienia — położenie do sprawdzenia",
      "W pobliżu są tylko punkty o wątpliwym położeniu — szukaj w terenie budynku, nie szpilki."])
      assert.ok(s.includes(`"${k}":`), `${j}: brak „${k}”`);
  }
});

console.log(`\nwszystko w porządku (${ok} sprawdzeń)`);
