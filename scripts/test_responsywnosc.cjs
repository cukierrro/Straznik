// Stały test responsywności (18.10.2026, przed 1.7.97).
//
// Po co: zgłoszenia userów wracały pojedynczo — karta obiektu nad ekranem bez
// przycisku zamknięcia, tytuł wykresu łamany w słupek, godzina historii za
// krawędzią, okno zgody ściśnięte do kolumny — a każda łatka mogła psuć inny
// ekran. Analiza na emulatorze (Pixel 7, 320/360/411 dp, czcionka 100–200 %,
// PL/EN/UK) potwierdziła je wszystkie. Ten test robi to samo w przeglądarce
// przy każdym uruchomieniu zestawu: przegląda 15 widoków na kilku szerokościach,
// w trzech językach i przy dużym tekście i pada, gdy coś wyjdzie za ekran,
// z ramki albo złamie się w słupek (scripts/responsywnosc/przeglad.js).
// Do tego sprawdza, że mapa przesuwa się nad otwarty panel Sygnały (od 1.7.97)
// i że okna z Menu i sekcje Ustawień mają na górze działający przycisk powrotu (1.7.98).
//
// Dane są syntetyczne (scripts/responsywnosc/dane.cjs) i podawane przez lokalny
// serwer na losowym porcie. Kafelki tła mapy nie są potrzebne.
// Przeglądarka: Edge albo Chrome (STRAZNIK_PRZEGLADARKA = ścieżka, żeby wskazać
// inną). Bez przeglądarki test PADA — chyba że ustawisz STRAZNIK_BEZ_PRZEGLADARKI=1
// (np. na serwerze), wtedy wypisuje POMINIĘTO.
//
// Uruchomienie: node scripts/test_responsywnosc.cjs [--szybko]
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");

const KORZEN = path.resolve(__dirname, "..");
const PRZEGLAD = fs.readFileSync(path.join(__dirname, "responsywnosc", "przeglad.js"), "utf8");

// Szerokość × język × wielkość tekstu. 1,6 to obciążenie zbliżone do czcionki
// systemowej 200 % (w przeglądarce nie da się jej ustawić — zmieniamy mnożnik
// --skala-tekstu, tak jak robi to powiększenie w aplikacji).
const KONFIGURACJE = [
  { nazwa: "320 pl", w: 320, h: 646, jezyk: "pl", skala: "1" },
  { nazwa: "360 pl", w: 360, h: 730, jezyk: "pl", skala: "1" },
  { nazwa: "360 uk", w: 360, h: 730, jezyk: "uk", skala: "1" },
  { nazwa: "360 en", w: 360, h: 730, jezyk: "en", skala: "1" },
  { nazwa: "411 pl", w: 411, h: 838, jezyk: "pl", skala: "1" },
  { nazwa: "320 uk ×1,3", w: 320, h: 646, jezyk: "uk", skala: "1.3" },
  { nazwa: "360 pl ×1,6", w: 360, h: 730, jezyk: "pl", skala: "1.6" },
];
const SZYBKO = process.argv.includes("--szybko");
/* Bez parametrów test dzieli szerokości na cztery części i puszcza je naraz, każdą w osobnej przeglądarce
   (21.12.2026: jeden przebieg trwał kilka minut). Każda konfiguracja jest w dokładnie jednej części. */
const CZESC = process.argv.find(a => a.startsWith("--czesc="))?.slice(8);
if (!SZYBKO && !CZESC) {
  const { spawn: start } = require("node:child_process");
  Promise.all(["0", "1", "2", "3"].map(n => new Promise((ok) => {
    let tekst = "";
    const p = start(process.execPath, [__filename, "--czesc=" + n], { env: process.env });
    p.stdout.on("data", d => { tekst += d; }); p.stderr.on("data", d => { tekst += d; });
    p.on("close", kod => ok({ kod, tekst }));
  }))).then(w => { for (const x of w) process.stdout.write(x.tekst); process.exit(w.every(x => x.kod === 0) ? 0 : 1); });
  return;
}
// wygląd „nowy” albo „klasyczny” (1.8.23); klasyczny puszcza test_responsywnosc_klasyczny.cjs
const WYGLAD = process.env.STRAZNIK_TEST_WYGLAD === "klasyczny" ? "klasyczny" : "nowy";

// Znane i ŚWIADOME wyjątki — każdy z uzasadnieniem. Nowy wpis wymaga powodu.
const DOZWOLONE = [
  // kolumna punktów w tabeli „O aplikacji” łamie się celowo (<br> między stopniami RCB)
  { t: /^E /, el: /ab-tab-punkty > td\.pts/ },
  // przy obciążeniu ×1,6 wiersze ustawień i nagłówki łamią się w 3 linie — czytelnie,
  // w ramce; zakazane jest tylko wychodzenie poza ekran (A/B/C/D/F)
  { t: /^E /, konf: /×1,6/ },
];
const dozwolony = (p, konf) => DOZWOLONE.some(d => d.t.test(p.t) && (!d.el || d.el.test(p.el))
  && (!d.konf || d.konf.test(konf)));

const { serwer } = require("./responsywnosc/serwer.cjs");

// ── przeglądarka i DevTools ───────────────────────────────────────────────────
function znajdzPrzegladarke() {
  const kandydaci = [process.env.STRAZNIK_PRZEGLADARKA,
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].filter(Boolean);
  return kandydaci.find(p => fs.existsSync(p));
}
const czekaj = (ms) => new Promise(r => setTimeout(r, ms));

async function uruchomPrzegladarke(exe) {
  const profil = fs.mkdtempSync(path.join(os.tmpdir(), "straznik-resp-"));
  const proc = spawn(exe, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profil}`,
    "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--mute-audio",
    "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
  const plikPortu = path.join(profil, "DevToolsActivePort");
  for (let i = 0; i < 100 && !fs.existsSync(plikPortu); i++) await czekaj(100);
  if (!fs.existsSync(plikPortu)) throw new Error("przeglądarka nie wystawiła portu DevTools");
  const port = fs.readFileSync(plikPortu, "utf8").split("\n")[0].trim();
  let strona, wersja;
  for (let i = 0; i < 50 && !strona; i++) {
    try { strona = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === "page"); }
    catch { await czekaj(100); }
  }
  try { wersja = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch {}
  return { proc, profil, ws: strona.webSocketDebuggerUrl, wsPrzegladarki: wersja && wersja.webSocketDebuggerUrl };
}

// Procesy przeglądarki z NASZYM profilem tymczasowym (po ścieżce profilu w wierszu poleceń).
function procesyProfilu(profil) {
  const znak = path.basename(profil);
  if (process.platform === "win32") {
    const r = spawnSync("powershell", ["-NoProfile", "-Command",
      `@(Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*${znak}*' } | ForEach-Object { $_.ProcessId }) -join ','`],
      { encoding: "utf8" });
    return (r.stdout || "").trim().split(",").filter(Boolean).map(Number);
  }
  const r = spawnSync("pgrep", ["-f", znak], { encoding: "utf8" });
  return (r.stdout || "").trim().split(/\s+/).filter(Boolean).map(Number);
}

// 11.12.2026: samo proc.kill() zostawiało na Windows główny proces Edge (ok. 90 procesów
// msedge po kilku przebiegach). Najpierw zamknięcie przez DevTools, potem całe drzewo,
// na końcu wszystko, co jeszcze ma nasz profil. Zwraca listę procesów, które przeżyły.
async function zamknijPrzegladarke({ proc, profil, wsPrzegladarki }) {
  if (wsPrzegladarki) {
    await new Promise((ok) => {
      const t = setTimeout(ok, 3000);
      try {
        const ws = new WebSocket(wsPrzegladarki);
        ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: "Browser.close" }));
        ws.onclose = ws.onerror = () => { clearTimeout(t); ok(); };
      } catch { clearTimeout(t); ok(); }
    });
  }
  try { proc.kill(); } catch {}
  if (process.platform === "win32" && proc.pid)
    spawnSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
  for (let i = 0; i < 20; i++) {
    const zywe = procesyProfilu(profil);
    if (!zywe.length) break;
    if (i === 5) for (const pid of zywe) {
      if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
      else try { process.kill(pid, "SIGKILL"); } catch {}
    }
    await czekaj(250);
  }
  const zostaly = procesyProfilu(profil);
  for (let i = 0; i < 10; i++) {
    try { fs.rmSync(profil, { recursive: true, force: true }); break; } catch { await czekaj(300); }
  }
  return zostaly;
}

function polacz(url) {
  return new Promise((ok, zle) => {
    const ws = new WebSocket(url);
    let id = 0; const czeka = new Map();
    ws.onmessage = (m) => { const d = JSON.parse(m.data); const c = czeka.get(d.id);
      if (c) { czeka.delete(d.id); d.error ? c.zle(new Error(d.error.message)) : c.ok(d.result); } };
    ws.onerror = () => zle(new Error("WebSocket DevTools"));
    ws.onopen = () => ok({
      wyslij: (method, params = {}) => new Promise((o, z) => { const n = ++id; czeka.set(n, { ok: o, zle: z });
        ws.send(JSON.stringify({ id: n, method, params })); }),
      zamknij: () => ws.close(),
    });
  });
}

async function ocen(cdp, wyrazenie, limitMs = 120000) {
  const r = await Promise.race([
    cdp.wyslij("Runtime.evaluate", { expression: wyrazenie, awaitPromise: true, returnByValue: true }),
    czekaj(limitMs).then(() => { throw new Error("przekroczony czas"); })]);
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}

const GOTOWE = `(async () => {
  for (let i = 0; i < 90; i++) {
    // Kafelki tła (OpenFreeMap) nie są potrzebne: detektor sprawdza panele i okna.
    // Wystarczy stan z serwera i obiekty w warstwie mapy (z nich otwiera się karta).
    try { if (typeof state !== "undefined" && state && state.fusion
          && (map.getSource("threats")?._data?.features || []).length) { await new Promise(r => setTimeout(r, 1500)); return "ok"; } } catch {}
    await new Promise(r => setTimeout(r, 500));
  }
  // przyczyna zamiast ogólnika — żeby było wiadomo, czy brak WebGL, kafelków czy danych
  const c = document.createElement("canvas");
  const d = { webgl: !!(c.getContext("webgl2") || c.getContext("webgl")),
    stan: typeof state !== "undefined" && !!(state && state.fusion) };
  try { d.mapa = typeof map; d.zaladowana = map.loaded(); d.styl = map.isStyleLoaded();
        d.obiekty = (map.getSource("threats")?._data?.features || []).length; } catch (e) { d.blad = String(e).slice(0, 80); }
  return "brak mapy albo danych " + JSON.stringify(d);
})()`;

const MAPA_NAD_PANELEM = `(async () => {
  const pauza = (ms) => new Promise(r => setTimeout(r, ms));
  try { exitHistory(); } catch {}
  try { hideCard(); } catch {}
  setPanel(false);
  document.getElementById("disclaimer")?.classList.remove("hidden");
  await pauza(1200);
  const baza = zaslonietyDol();
  setPanel(true);
  await pauza(1500);
  const panel = zaslonietyDol();
  const pasekPrzyPanelu = !!document.getElementById("disclaimer")?.offsetHeight;
  setPanel(false);
  // pasek widoczny PRZY otwartym panelu — na ekranach niższych niż 780 px CSS go
  // wtedy chowa i usterki nie widać; dlatego w zestawie jest ekran 411×838
  return JSON.stringify({ baza, panel, pasek: pasekPrzyPanelu });
})()`;

/* Przyciski powrotu (1.7.98, zgłoszenie usera 18.10.2026: „nie na wszystkich kartach
   pojawia się ten guzik, powinien być na górze”). Każde okno otwarte z Menu ma NA GÓRZE
   „‹ Menu” (w rzędzie z „Zamknij”), każda sekcja Ustawień i Moje miejsca — „‹ Ustawienia”;
   przycisk naprawdę wraca, a etykieta jest w języku interfejsu. Zwraca listę problemów. */
const POWROTY = `(async () => {
  const P = (ms) => new Promise(r => setTimeout(r, ms));
  const lang = UI.lang || "pl";
  const MENU = { pl: "Menu", en: "Menu", uk: "Меню" }[lang];
  const USTAW = { pl: "Ustawienia", en: "Settings", uk: "Налаштування" }[lang];
  const vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== "none";
  const menu = document.getElementById("more-sheet"), set = document.getElementById("settings");
  const zle = [];
  const zamknijWszystko = () => { document.querySelectorAll("dialog[open]").forEach(d => d.close());
    document.getElementById("legend").classList.add("hidden"); };
  // przycisk powrotu: jeden widoczny, z etykietą, na górze okna, nie niżej niż „Zamknij”
  const sprawdz = (gdzie, root, etykieta, zamknij) => {
    const b = [...root.querySelectorAll(".set-wstecz, .nm-l-zmenu")].filter(vis);
    if (b.length !== 1) { zle.push(gdzie + ": widocznych przycisków powrotu " + b.length); return null; }
    const txt = b[0].innerText.trim();
    if (txt !== etykieta) zle.push(gdzie + ": etykieta «" + txt + "», oczekiwano «" + etykieta + "»");
    const r = b[0].getBoundingClientRect(), rr = root.getBoundingClientRect();
    // w rzędzie z „Zamknij” albo — gdy przy dużym tekście oba się nie mieszczą — tuż pod nim
    const zb = zamknij && vis(zamknij) ? zamknij.getBoundingClientRect() : null;
    const wRzedzie = zb && Math.abs(zb.top - r.top) <= 12;
    const podSpodem = zb && r.top >= zb.bottom - 4 && r.top - zb.bottom <= 16;
    if (r.top - rr.top > 30 && !podSpodem)
      zle.push(gdzie + ": przycisk nie na górze (" + Math.round(r.top - rr.top) + " px od góry)");
    if (zb && !wRzedzie && !podSpodem) zle.push(gdzie + ": przycisk ani w rzędzie z «Zamknij», ani tuż pod nim");
    return b[0];
  };
  const zMenu = async (id) => { zamknijWszystko(); document.getElementById("tab-more").click(); await P(350);
    document.getElementById(id).click(); await P(650); };
  // Ustawienia z Menu: start i pięć sekcji
  await zMenu("btn-settings");
  sprawdz("Ustawienia (start)", set, MENU, set.querySelector(".dlg-x"));
  for (const pane of ["alarmy", "miejsca", "dzwiek", "mapa", "aplikacja"]) {
    set.querySelector('.set-tab[data-pane="' + pane + '"]').click(); await P(200);
    const b = sprawdz("Ustawienia → " + pane, set, USTAW, set.querySelector(".dlg-x"));
    b?.click(); await P(200);
    if (!set.classList.contains("na-starcie")) zle.push("Ustawienia → " + pane + ": «‹ " + USTAW + "» nie wraca do startu");
  }
  document.getElementById("set-do-menu").click(); await P(350);
  if (!menu.open || set.open) zle.push("Ustawienia: «‹ " + MENU + "» nie otwiera Menu");
  // pozostałe okna z Menu
  for (const [btn, id] of [["btn-about", "about"], ["btn-watch", "watch"], ["btn-legend", "legend"]]) {
    await zMenu(btn);
    const o = document.getElementById(id);
    const b = sprawdz(id + " z Menu", o, MENU, id === "legend" ? [...document.querySelectorAll("#legend-x, #legend .nm-l-glowa .nm-l-kolo:last-child")].find(vis) : o.querySelector(".dlg-x"));
    if (b) { b.click(); await P(350);
      const nadal = id === "legend" ? !o.classList.contains("hidden") : o.open;
      if (!menu.open || nadal) zle.push(id + ": «‹ " + MENU + "» nie wraca do Menu"); }
  }
  // Moje miejsca: «‹ Ustawienia» wraca do sekcji, a Ustawienia zachowują «‹ Menu»
  await zMenu("btn-settings");
  set.querySelector('.set-tab[data-pane="miejsca"]').click(); await P(200);
  document.getElementById("btn-places").click(); await P(450);
  const pd = document.getElementById("places-dialog");
  sprawdz("Moje miejsca", pd, USTAW, null)?.click(); await P(450);
  if (!set.open || set.querySelector(".set-pane:not([hidden])")?.dataset.pane !== "miejsca")
    zle.push("Moje miejsca: «‹ " + USTAW + "» nie wraca do sekcji Moje miejsca");
  document.getElementById("set-wstecz").click(); await P(200);
  if (!vis(document.getElementById("set-do-menu"))) zle.push("Ustawienia po Moich miejscach: zniknęło «‹ " + MENU + "»");
  // okna otwarte NIE z Menu nie mają «‹ Menu»
  zamknijWszystko(); openSettings(); await P(300);
  if (vis(document.getElementById("set-do-menu"))) zle.push("Ustawienia nie z Menu: widać «‹ " + MENU + "»");
  zamknijWszystko(); showWatch(); await P(300);
  if ([...document.querySelectorAll("#watch .do-menu")].some(vis)) zle.push("Obce maszyny nie z Menu: widać «‹ " + MENU + "»");
  zamknijWszystko();
  return JSON.stringify(zle);
})()`;

/* Karty nowego wyglądu (uwagi usera z telefonu, 18.12.2026): opis w małej karcie nie wchodzi pod
   przyciski, a w karcie grupy nazwa i „rozdziel” są zawsze widoczne — przewija się sama lista. */
const KARTY = `(async () => {
  const P = (ms) => new Promise(r => setTimeout(r, ms)), zle = [], el = (s) => document.querySelector(s);
  const R = (e) => e.getBoundingClientRect(), card = document.getElementById("ac-card");
  const mala = () => { if (card.classList.contains("big")) document.getElementById("ac-card-zoom").click(); };
  const p = { ...map.getSource("threats")._data.features[0].properties, apx: true, hdg_unknown: true, counted: true, distance_text: "około 1 630 km" };
  openThreatPopup(null, p); await P(250); mala(); await P(250);
  const guziki = [...document.querySelectorAll("#ac-card-tools button")].filter(b => b.offsetWidth).map(R);
  const zakres = document.createRange();
  for (const w of document.querySelectorAll("#ac-card .nm-opis, #ac-card .nm-opis *")) for (const t of w.childNodes) if (t.nodeType === 3 && t.data.trim()) {
    zakres.selectNodeContents(t);
    for (const r of zakres.getClientRects()) if (guziki.some(g => r.right > g.left + 1 && r.left < g.right - 1 && r.bottom > g.top + 1 && r.top < g.bottom - 1))
      zle.push("mała karta: «" + t.data.trim().slice(0, 30) + "» pod przyciskiem");
  }
  if (guziki.length < 2) zle.push("mała karta: brak przycisku zamknij albo rozwiń");
  const b = document.getElementById("ac-card-body");
  const nowy = document.body.classList.contains("nowa-mapa");   // grupy i mała karta są tylko w nowym wyglądzie
  if (!nowy) {
    if (!b.textContent.trim()) zle.push("klasyczny: pusta karta obiektu");
    if (b.scrollWidth > b.clientWidth) zle.push("klasyczny: karta obiektu przewija się w poziomie");
    hideCard(); toggleHistory(); await P(1500);
  } else {
  if (R(el(".nm-mala")).bottom > R(card).bottom + 1 && b.scrollHeight <= b.clientHeight + 2) zle.push("mała karta: treść ucięta");
  for (const duza of [false, true]) {
    const obiekty = Array.from({ length: 30 }, (_, i) => ({ ...p, tid: "g" + i, age_min: i, counted: i > 3 }));
    kartaGrupy("threats", { ...p, nm_typ: "uav", nm_n: 30 }, obiekty, () => {}); await P(250);
    if (card.classList.contains("big") !== duza) { document.getElementById("ac-card-zoom").click(); await P(250); }
    const lista = el(".nm-grupa-lista"), g = "grupa" + (duza ? " rozwinięta" : "");
    for (const gdzie of [0, 1e6]) {
      lista.scrollTop = gdzie; await P(60);
      const k = R(card), q = R(el(".nm-rozdziel")), n = R(el(".nm-grupa .zone-head b"));
      const widac = (r) => { const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return t && el(".nm-grupa").contains(t); };
      if (q.top < k.top || q.bottom > k.bottom || !widac(q)) zle.push(g + ": przycisk rozdzielenia poza kartą");
      if (n.top < k.top || n.bottom > k.bottom || !widac(n)) zle.push(g + ": nazwa poza kartą");
    }
    if (lista.scrollHeight <= lista.clientHeight) zle.push(g + ": 30 obiektów, a lista się nie przewija");
    if (b.scrollWidth > b.clientWidth) zle.push(g + ": poziomy pasek przewijania (" + (b.scrollWidth - b.clientWidth) + " px)");
    if (card.classList.contains("big")) document.getElementById("ac-card-zoom").click();
  }
  // najciaśniej: historia z rozwiniętym wykresem — przycisk widoczny przy każdym przewinięciu
  hideCard(); toggleHistory(); await P(1500);
  const w = document.getElementById("w12-przelacz");
  if (w && w.getAttribute("aria-expanded") !== "true") { w.click(); await P(500); }
  kartaGrupy("threats", { ...p, nm_typ: "uav", nm_n: 9 }, Array.from({ length: 9 }, (_, i) => ({ ...p, tid: "h" + i, age_min: i })), () => {}); await P(300);
  for (const gdzie of [0, 1e6]) {
    b.scrollTop = gdzie; el(".nm-grupa-lista").scrollTop = gdzie; await P(60);
    const k = R(card), q = R(el(".nm-rozdziel"));
    if (q.top < k.top || q.bottom > k.bottom + 1) zle.push("grupa w historii z wykresem: przycisk rozdzielenia poza kartą");
    const nad = [...document.querySelectorAll(".nm-grupa-wiersz")].some(x => R(x).top + R(x).height / 2 < q.top && R(x).top + R(x).height / 2 > k.top);
    if (!nad) zle.push("grupa w historii z wykresem: nad przyciskiem nie widać żadnego obiektu");
  }
  }
  // karta powiatu idzie za suwakiem: nowe punkty na mapie = nowe punkty w otwartej karcie
  const bylo = [powHistoria, powHistoriaPkt];
  for (let i = 0; i < 40 && !powCecha("1007"); i++) await P(100);
  powHistoria = {}; powHistoriaPkt = {}; updatePowStates({}, {});
  openPowCard("1007"); await P(100);
  const tekst = () => el("#ac-card-body").textContent, przed = tekst();
  powHistoriaPkt = { "1007": 1.2 }; updatePowStates({}, powHistoriaPkt); await P(100);
  if (!el("#ac-card-body [data-pow-karta]") || /1[.,]2/.test(przed) || !/1[.,]2/.test(tekst()))
    zle.push("karta powiatu: po zmianie chwili w historii pokazuje stare punkty");
  const wezel = el("#ac-card-body [data-pow-karta]");
  updatePowStates({}, powHistoriaPkt);
  if (wezel !== el("#ac-card-body [data-pow-karta]")) zle.push("karta powiatu: rysowana od nowa mimo braku zmian");
  hideCard(); updatePowStates({}, {});
  if (!card.classList.contains("hidden")) zle.push("karta powiatu: zamknięta wraca sama");
  [powHistoria, powHistoriaPkt] = bylo;
  exitHistory(); await P(300);
  return JSON.stringify(zle);
})()`;

/* Górna belka w APLIKACJI stoi w jednym wierszu (uwaga czytelnika z 19.12.2026: na węższym ekranie
   licznik spadał do drugiego wiersza i belka rosła z 64 do 114 px). Sprawdzane też przy trzycyfrowej liczbie. */
const BELKA = `(async () => {
  const zle = [], h = document.documentElement, R = (e) => e.getBoundingClientRect();
  const el = (id) => document.getElementById(id), mial = h.classList.contains("native-app"), l = el("licznik"), ukryty = l.hidden;
  h.classList.add("native-app"); l.hidden = false;
  const pola = [...l.querySelectorAll(".lk-poz")].map(p => [...p.childNodes].reverse().find(n => n.textContent.trim()));
  if (pola.length !== 2 || pola.some(p => !p)) zle.push("nie znaleziono liczb w liczniku");
  else for (const [a, b] of [["14", "0"], ["138", "27"]]) {
    const bylo = pola.map(p => p.textContent);
    pola[0].textContent = a; pola[1].textContent = b;
    await new Promise(r => setTimeout(r, 80));
    const t = R(el("topbar")), m = R(document.querySelector("#topbar .brand")), d = R(el("status-leds")), k = R(l), ile = a + "/" + b;
    if (k.top >= m.bottom - 2 || d.top >= m.bottom - 2) zle.push(ile + ": belka w dwóch wierszach, " + Math.round(t.height) + " px");
    if (k.right > t.right + 1) zle.push(ile + ": licznik wychodzi poza belkę");
    if (d.left < R(document.querySelector("#topbar .brand-name")).right - 4) zle.push(ile + ": diody na nazwie");
    if (k.left < d.right - 1) zle.push(ile + ": licznik na diodach");
    pola.forEach((p, i) => { p.textContent = bylo[i]; });
  }
  l.hidden = ukryty; if (!mial) h.classList.remove("native-app");
  return JSON.stringify(zle);
})()`;

// ── przebieg ─────────────────────────────────────────────────────────────────
(async () => {
  const exe = znajdzPrzegladarke();
  if (!exe) {
    if (process.env.STRAZNIK_BEZ_PRZEGLADARKI === "1") { console.log("POMINIĘTO: brak przeglądarki"); return; }
    console.error("BŁĄD: nie znaleziono Edge ani Chrome (ustaw STRAZNIK_PRZEGLADARKA)"); process.exit(1);
  }
  const srv = await serwer();
  const adres = `http://127.0.0.1:${srv.address().port}/`;
  const przegladarka = await uruchomPrzegladarke(exe);
  const { ws } = przegladarka;
  const cdp = await polacz(ws);
  const bledy = [];
  try {
    await cdp.wyslij("Page.enable");
    await cdp.wyslij("Runtime.enable");
    for (const k of (SZYBKO ? KONFIGURACJE.filter(k => ["320 pl", "411 pl"].includes(k.nazwa)) : KONFIGURACJE.filter((_, i) => i % 4 === Number(CZESC)))) {
      await cdp.wyslij("Emulation.setDeviceMetricsOverride", { width: k.w, height: k.h, deviceScaleFactor: 2.625, mobile: true });
      await cdp.wyslij("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
      // ustawienia przed pierwszym odmalowaniem: język, wielkość tekstu, bez okna powitalnego
      const skalaZapis = ["1", "1.15", "1.3"].includes(k.skala) ? k.skala : "1";
      const { identifier } = await cdp.wyslij("Page.addScriptToEvaluateOnNewDocument", { source:
        `try { localStorage.setItem("straznik_lang", ${JSON.stringify(k.jezyk)});
               localStorage.setItem("straznik_skala_tekstu", ${JSON.stringify(skalaZapis)});
               localStorage.setItem("straznik_wyglad", ${JSON.stringify(WYGLAD)}); } catch {}` });
      await cdp.wyslij("Page.navigate", { url: adres });
      const gotowe = await ocen(cdp, GOTOWE, 60000).catch(e => String(e.message));
      const maNowy = gotowe === "ok" && await ocen(cdp, `document.body.classList.contains("nowa-mapa")`);
      if (gotowe === "ok" && maNowy !== (WYGLAD === "nowy")) bledy.push(`${k.nazwa}: KONTROLA — strona nie ma wyglądu „${WYGLAD}”`);
      if (gotowe !== "ok") { bledy.push(`${k.nazwa}: nie udało się sprawdzić — ${gotowe}`); continue; }
      if (!["1", "1.15", "1.3"].includes(k.skala))
        await ocen(cdp, `document.documentElement.style.setProperty("--skala-tekstu", ${JSON.stringify(k.skala)});
          try { zmierzPowiekszenieSystemu(); } catch {} ; "ok"`);
      // Kontrola ujemna (1.8.12): detektor musi nadal łapać element wystający za ekran.
      // Pomijanie elementów obciętych przez rodzica (tor panelu Sygnały) nie może go
      // rozbroić — html i body też mają overflow: hidden.
      if (k === KONFIGURACJE[0] || (SZYBKO && k.nazwa === "320 pl")) {
        await ocen(cdp, `(() => { const d = document.createElement("div"); d.id = "kontrola-wystaje";
          d.style.cssText = "position:fixed;top:120px;left:" + (innerWidth - 40) + "px;width:200px;height:24px;background:#f0f;z-index:9";
          document.body.append(d); return "ok"; })()`);
        const kontrola = JSON.parse(await ocen(cdp, "window.__przegladTempo = 0.4; " + PRZEGLAD));
        await ocen(cdp, `document.getElementById("kontrola-wystaje")?.remove(), "ok"`);
        const zlapany = kontrola.wyniki.some(w => (w.problemy || []).some(p => /kontrola-wystaje/.test(p.el) && /^A /.test(p.t)));
        if (!zlapany) bledy.push(`${k.nazwa}: KONTROLA — detektor nie zgłosił elementu celowo wystającego za ekran`);
        else console.log(`OK   ${k.nazwa}: kontrola — detektor łapie element wystający za ekran`);
      }
      const wynik = JSON.parse(await ocen(cdp, "window.__przegladTempo = 0.4; " + PRZEGLAD));
      let ile = 0;
      for (const w of wynik.wyniki) {
        if (w.blad) { bledy.push(`${k.nazwa} · ${w.widok}: widok się nie otworzył — ${w.blad}`); continue; }
        for (const p of w.problemy) {
          if (dozwolony(p, k.nazwa)) continue;
          ile++;
          bledy.push(`${k.nazwa} · ${w.widok}: ${p.t} | ${p.el}${p.txt ? " «" + p.txt + "»" : ""}`
            + `${p.o ? " +" + p.o + " px" : ""}${p.x ? " x " + p.x : ""}${p.y ? " y " + p.y : ""}${p.linie ? " " + p.linie + " linii" : ""}`);
        }
      }
      // Mapa przesuwa się nad otwarty panel Sygnały — także przy widocznym pasku
      // „NIEOFICJALNE źródło” (18.10.2026: z paskiem panel kończył się nad dołem mapy
      // i warunek „panel z dołu” nie łapał, więc mapa stała pod panelem).
      const mapa = JSON.parse(await ocen(cdp, MAPA_NAD_PANELEM));
      const powroty = JSON.parse(await ocen(cdp, POWROTY));
      for (const z of powroty) bledy.push(`${k.nazwa} · przyciski powrotu: ${z}`);
      const karty = JSON.parse(await ocen(cdp, KARTY));
      for (const z of karty) bledy.push(`${k.nazwa} · karty: ${z}`);
      const belka = JSON.parse(await ocen(cdp, BELKA));
      for (const z of belka) bledy.push(`${k.nazwa} · górna belka: ${z}`);
      const mapaZle = !(mapa.panel - mapa.baza > 150);
      if (mapaZle)
        bledy.push(`${k.nazwa} · mapa nad panelem: dolny margines mapy ${mapa.baza} → ${mapa.panel} px po otwarciu Sygnałów (pasek ostrzeżenia widoczny: ${mapa.pasek})`);
      console.log(`${ile || mapaZle || powroty.length || karty.length || belka.length ? "BŁĄD" : "OK  "} ${k.nazwa} (${wynik.W}×${wynik.H}): ${wynik.wyniki.length} widoków, problemów: ${ile}; `
        + `mapa nad panelem ${mapa.baza}→${mapa.panel} px${mapa.pasek ? " (z paskiem ostrzeżenia)" : ""}`);
      await cdp.wyslij("Page.removeScriptToEvaluateOnNewDocument", { identifier });
    }
  } finally {
    cdp.zamknij(); srv.close();
    const zostaly = await zamknijPrzegladarke(przegladarka);
    if (zostaly.length) bledy.push(`przeglądarka testowa nie zamknęła się (procesy ${zostaly.join(", ")})`);
    else console.log("OK   przeglądarka testowa zamknięta, profil tymczasowy usunięty");
  }
  if (bledy.length) {
    console.log("\nPROBLEMY:"); for (const b of bledy) console.log("  " + b);
    process.exit(1);
  }
  console.log("\nOK - układ mieści się na ekranach 320–411 px w PL/EN/UK i przy dużym tekście");
})().catch(e => { console.error("BŁĄD:", e.message); process.exit(1); });
