// Przełącznik wyglądu „Nowy / Klasyczny” (1.8.23): wybór przed pierwszym rysowaniem, zapis, trzy języki.
// Uruchomienie: node scripts/test_wyglad.cjs
"use strict";
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const F = path.join(__dirname, "..", "frontend"), czytaj = (p) => fs.readFileSync(path.join(F, p), "utf8").replace(/\r\n/g, "\n");
let bledy = 0;
const ok = (w, co) => { console.log(`${w ? "OK  " : "BŁĄD"} ${co}`); if (!w) bledy++; };
const html = czytaj("index.html"), app = czytaj("app.js"), i18n = czytaj("i18n.js"), mapa = czytaj("nowa-mapa.js");

function start(search, zapis, psuj) {
  const klasy = new Set(["nowa-mapa"]);
  const s = { location: { search }, URLSearchParams, localStorage: { getItem: () => { if (psuj) throw new Error("brak"); return zapis; } },
    document: { body: { classList: { remove: (k) => klasy.delete(k), add: (k) => klasy.add(k) } } } };
  s.window = s;
  vm.runInNewContext(czytaj("wyglad.js"), s);
  return { w: s.STRAZNIK_WYGLAD, nowaKlasa: klasy.has("nowa-mapa") };
}
for (const [q, z, w, co] of [["", null, "nowy", "bez wyboru — nowy"], ["", "klasyczny", "klasyczny", "zapisany klasyczny"],
  ["", "nowy", "nowy", "zapisany nowy"], ["", "cokolwiek", "nowy", "nieznana wartość — nowy"],
  ["?mapa=stara", "nowy", "klasyczny", "adres ?mapa=stara wygrywa z zapisem"], ["?mapa=nowa", "klasyczny", "nowy", "adres ?mapa=nowa wygrywa z zapisem"]]) {
  const r = start(q, z);
  ok(r.w === w && r.nowaKlasa === (w === "nowy"), co);
}
ok(start("", null, true).w === "nowy", "zablokowana pamięć przeglądarki nie zatrzymuje startu");
ok(!/setItem/.test(czytaj("wyglad.js")), "adres niczego nie zapisuje");
ok(/<body class="nowa-mapa">\n<script src="wyglad\.js\?v=[^"]+"><\/script>\n/.test(html), "wczytany zaraz po <body>, przed treścią");
ok(/const wlaczona = host\.STRAZNIK_WYGLAD !== "klasyczny" &&/.test(mapa), "nowa mapa słucha wyboru");

// wiersz w Menu: zapis i przeładowanie, także gdy adres ma ?mapa=
const blok = app.match(/const b = document\.getElementById\("btn-wyglad"\)[\s\S]*?location\.replace\(u\.href\);\n    \};\n  \}/)?.[0];
ok(!!blok, "obsługa przełącznika istnieje");
function klik(href, teraz) {
  const pam = {}, z = {}, stan = {};
  const b = { classList: { toggle: (_, w) => { stan.aktywny = w; } }, setAttribute: (n, w) => { stan[n] = w; } };
  const lok = { href, reload: () => { z.reload = 1; }, replace: (u) => { z.replace = u; } };
  new Function("document", "window", "localStorage", "location", "URL", "UI", blok)({ getElementById: () => b }, { STRAZNIK_WYGLAD: teraz },
    { setItem: (k, v) => { pam[k] = v; } }, lok, URL, { t: (pl) => pl });
  b.onclick();
  return { stan, pam, z };
}
let r = klik("https://x.pl/", "nowy");
ok(r.stan["aria-pressed"] === "false" && r.pam.straznik_wyglad === "klasyczny" && r.z.reload === 1, "nowy → klasyczny: zapis i przeładowanie");
r = klik("https://x.pl/?mapa=stara&a=1", "klasyczny");
ok(r.stan.aktywny === true && r.stan["aria-pressed"] === "true" && r.pam.straznik_wyglad === "nowy" && r.z.replace === "https://x.pl/?a=1" && !r.z.reload,
  "klasyczny → nowy: zdejmuje ?mapa= z adresu");
const menu = html.slice(html.indexOf('id="more-sheet"'), html.indexOf("</dialog>", html.indexOf('id="more-sheet"')));
ok(menu.indexOf('id="btn-3d"') > 0 && menu.indexOf('id="btn-wyglad"') > menu.indexOf('id="btn-3d"') && menu.indexOf('id="btn-wyglad"') < menu.indexOf('id="btn-watch"'),
  "w Menu, zaraz pod „Widok 3D”");
ok(/"#m-wyglad", "Classic look"/.test(i18n) && /"Classic look": "Класичний вигляд"/.test(i18n), "nazwa po angielsku i ukraińsku");
console.log(bledy ? `\nBŁĘDY: ${bledy}` : "\nOK: wygląd");
process.exit(bledy ? 1 : 0);
