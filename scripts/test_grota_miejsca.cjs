// GROTA → „Moje miejsca” w przeglądarce: schronienia i „Nagraj trasę” na liście, nagranie trasy z udawanym
// GPS, ekran jednego miejsca, notatka, edycja, usuwanie i powrót. Zgłoszenie usera z 20.12.2026:
// „w grocie zniknęła opcja własnej trasy” — przycisk był trzy poziomy w głąb.
// Uruchomienie: node scripts/test_grota_miejsca.cjs (Edge albo Chrome, jak test_responsywnosc.cjs)
"use strict";
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const { serwer } = require("./responsywnosc/serwer.cjs");
const exe = [process.env.STRAZNIK_PRZEGLADARKA, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].filter(Boolean).find((p) => fs.existsSync(p));
if (!exe) {
  if (process.env.STRAZNIK_BEZ_PRZEGLADARKI === "1") { console.log("POMINIĘTO: brak przeglądarki"); process.exit(0); }
  console.error("BŁĄD: nie znaleziono Edge ani Chrome (ustaw STRAZNIK_PRZEGLADARKA)"); process.exit(1);
}
const P = (ms) => new Promise((r) => setTimeout(r, ms));

/* Miejsce w środku Lublina i dwa najbliższe mu punkty z aktualnego wykazu — bez wpisanych na sztywno
   numerów PSP, bo te potrafią zniknąć w następnej paczce. */
function miejsca() {
  const d = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "grota", "data", "polska.min.json"), "utf8"));
  const lat = 51.2478, lon = 22.5602, k = (n) => d.pola.indexOf(n), byl = new Set();
  const blisko = d.punkty.map((p) => [Math.hypot((p[k("lat")] / 1e6 - lat) * 111, (p[k("lon")] / 1e6 - lon) * 70), p]).sort((a, b) => a[0] - b[0])
    .filter(([, p]) => !byl.has(p[k("adres")]) && byl.add(p[k("adres")])).slice(4, 6).map(([, p]) => p[k("id")]);
  return [{ id: "m1", name: "Dom", kind: "dom", spot: "", spotChecked: false, lat, lon, mode: "walking", shelters: blisko, addr: "Lublin" },
    { id: "m2", name: "Praca", kind: "praca", spot: "", spotChecked: false, lat: 51.2301, lon: 22.5405, mode: "walking", shelters: [], addr: "Lublin" }];
}

const DROGA = `(async () => {
  const P = (ms) => new Promise((r) => setTimeout(r, ms)), w = {}, $ = (s) => document.querySelector("#grota-widok " + s), $$ = (s) => document.querySelectorAll("#grota-widok " + s);
  for (let i = 0; i < 100; i++) { try { if (state?.fusion && mapReady) break; } catch {} await P(200); }
  document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.getElementById("alarm-ack")?.click(); document.getElementById("alarm-map")?.click();
  document.documentElement.classList.remove("web-app"); document.documentElement.classList.add("native-app");
  let gps; Object.defineProperty(navigator, "geolocation", { configurable: true, value: { watchPosition: (f) => { gps = f; return 1; }, clearWatch() {}, getCurrentPosition() {} } });
  await new Promise((ok, zle) => { const s = document.createElement("script"); s.src = "grota/widok.js"; s.onload = ok; s.onerror = zle; document.head.append(s); });
  Grota.otworz({ zakladka: "miejsca" });
  for (let i = 0; i < 150 && !$(".moje-lista"); i++) await P(200);
  const klik = async (s, i = 0) => { const e = $$(s)[i]; if (!e) throw new Error("brak " + s); e.click(); await P(350); };
  const pam = () => JSON.parse(localStorage.grota_miejsca);
  w.nagrajNaLiscie = $$(".moje-lista [data-act=rec-start]").length;
  w.wyborDlaPustego = !!$(".place-card[data-id=m2] [data-act=open-place].szeroki");
  await klik(".moje-lista [data-act=rec-start]"); w.pytanie = !!$(".pytanie") && document.getElementById("g-panel").scrollTop === 0;
  await klik("[data-act=pytanie-tak]"); w.pasek = !document.getElementById("rec-bar").hidden;
  for (let i = 0; i <= 12; i++) { gps({ coords: { latitude: 51.2478 + i * 9e-5, longitude: 22.5602 + i * 5e-5, accuracy: 6 }, timestamp: Date.now() + i * 3000 }); await P(40); }
  document.querySelector("[data-rec=save]").click(); await P(500); if ($("[data-act=pytanie-tak]")) await klik("[data-act=pytanie-tak]");
  w.trasa = Object.values(pam()[0].routes || {}).map((r) => r.coords.length > 1 && r.distM > 50); w.ekranPoZapisie = $(".miejsce-tytul h2")?.textContent; w.trasaNaEkranie = !!$(".own-route.jest");
  w.wstecz = Grota.wstecz() && !!$(".moje-lista"); w.twojaTrasa = $$(".trasa-jest").length;
  await klik(".place-open"); await klik("[data-act=moje-wiecej]");
  const n = $(".moje-wiecej textarea"); n.value = "kod 12"; n.dispatchEvent(new Event("input", { bubbles: true })); await P(800); w.notatka = Object.values(pam()[0].access || {});
  await klik("[data-act=wybor-schronien]"); $(".wybor [data-act=save]:not(:checked)").click(); await P(350); w.trzecie = pam()[0].shelters.length;
  await klik("[data-act=edit-place]"); w.edycja = !!$(".miejsce-edycja"); w.wsteczZEdycji = Grota.wstecz() && !!$(".miejsce-tytul");
  await klik("[data-tab=miejsca]"); w.zakladkaToLista = !!$(".place-list");
  await klik(".place-open", 1); w.pusteOdRazuWybor = !!$(".wybor");
  await klik("[data-act=edit-place]"); await klik("[data-act=del-place]"); await klik("[data-act=pytanie-tak]"); w.poUsunieciu = [pam().length, !!$(".place-list")];
  const b = $(".g-powrot").getBoundingClientRect(); w.powrotDuzy = b.height >= 44 && b.width >= 120; w.ikona = $(".g-logo svg path").getAttribute("d") === document.querySelector("#btn-grota svg path").getAttribute("d");
  $("[data-grota=powrot]").click(); await P(200); w.zamknieta = document.getElementById("grota-widok").hidden;
  return JSON.stringify(w);
})()`;

(async () => {
  const srv = await serwer(), profil = fs.mkdtempSync(path.join(os.tmpdir(), "straznik-grota-"));
  const proc = spawn(exe, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profil}`, "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--mute-audio", "about:blank"], { stdio: "ignore" });
  let w, blad;
  try {
    const plik = path.join(profil, "DevToolsActivePort");
    for (let i = 0; i < 150 && !fs.existsSync(plik); i++) await P(100);
    const port = fs.readFileSync(plik, "utf8").split("\n")[0].trim();
    const strona = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page");
    const ws = new WebSocket(strona.webSocketDebuggerUrl); await new Promise((ok, zle) => { ws.onopen = ok; ws.onerror = zle; });
    let nr = 0; const czeka = new Map();
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (czeka.has(m.id)) { czeka.get(m.id)(m); czeka.delete(m.id); } };
    const wyslij = (method, params = {}) => new Promise((ok) => { const id = ++nr; czeka.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
    await wyslij("Page.enable");
    await wyslij("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await wyslij("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem("straznik_onboarded","1");localStorage.setItem("grota_info_schrony","true");`
      + `if(!localStorage.grota_miejsca)localStorage.grota_miejsca=${JSON.stringify(JSON.stringify(miejsca()))}` });
    await wyslij("Page.navigate", { url: `http://127.0.0.1:${srv.address().port}/` });
    await P(500);
    const m = await Promise.race([wyslij("Runtime.evaluate", { expression: DROGA, awaitPromise: true, returnByValue: true }), P(100000).then(() => ({ czas: true }))]);
    if (m.czas) throw new Error("przekroczony czas 100 s");
    if (m.result?.exceptionDetails) throw new Error(m.result.exceptionDetails.exception?.description || m.result.exceptionDetails.text);
    w = JSON.parse(m.result.result.value);
    await Promise.race([wyslij("Browser.close"), P(2000)]);
  } catch (e) { blad = e; }
  srv.close();
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(proc.pid), "/t", "/f"], { stdio: "ignore" }); else proc.kill();
  await P(300); try { fs.rmSync(profil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  if (blad) { console.error("BŁĄD:", blad.message); process.exit(1); }
  const CZEKAMY = { nagrajNaLiscie: 2, wyborDlaPustego: true, pytanie: true, pasek: true, trasa: [true], ekranPoZapisie: "Dom", trasaNaEkranie: true,
    wstecz: true, twojaTrasa: 1, notatka: ["kod 12"], trzecie: 3, edycja: true, wsteczZEdycji: true, zakladkaToLista: true, pusteOdRazuWybor: true,
    poUsunieciu: [1, true], powrotDuzy: true, ikona: true, zamknieta: true };
  let zle = 0;
  for (const [k, v] of Object.entries(CZEKAMY)) { const ok = JSON.stringify(w[k]) === JSON.stringify(v); if (!ok) zle++; console.log(`${ok ? "OK  " : "BŁĄD"} ${k}: ${JSON.stringify(w[k])}`); }
  console.log(zle ? `\nBŁĘDY: ${zle}` : "\nOK: „Moje miejsca” w GROCIE i własna trasa");
  process.exit(zle ? 1 : 0);
})();
