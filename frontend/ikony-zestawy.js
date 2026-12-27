/* Zestawy ikon obiektów (1.8.24): wybór zestawu, palety i trybu dla daltonistów.
   Menu → Mapa → „Ikony obiektów”. Dotyczy tylko nowego wyglądu (w klasycznym wiersz jest ukryty).

   Zasady (user 24.12.2026):
   — ta sama grafika przy każdym powiększeniu: zmienia się tylko rozmiar i dotychczasowe grupowanie;
   — domyślnie „Obecne” = atlas assets/nowa-mapa/ikony.webp, nic się nie pobiera i nic się nie zmienia;
   — tryb dla daltonistów zastępuje paletę, a po wyłączeniu wraca poprzednia.
   1.8.25 (prośba usera 24.12.2026): palety także dla „Obecnych”. Maski zo-maski/zo-swiatlo.webp liczy
   scripts/ikony_obecne_maski.py z samego ikony.webp; z kolorami odniesienia dają dokładnie ikony.webp.
   Paleta „Obecnych” zapisuje się OSOBNO (paletaObecnych, domyślnie „oryginalne” = ikony.webp bez zmian),
   bo w 1.8.24 okno zapisywało „01-sygnal” każdemu, kto je otworzył — nikt nie dostanie nowych kolorów
   bez własnego wyboru. Daltonizm przy „Obecnych” zostawia obecne kształty (wcześniej brał zestaw 01 MIX,
   który zostaje zapasem, gdy masek nie uda się wczytać).

   Moduł składa ZWYKŁY atlas w układzie, który zna nowa-mapa.js (4 kolumny po 128 px, kolejność IKONY),
   więc obrys, obrót, wyblakłe ślady, karty, legenda i grupowanie działają bez zmian. Kształty
   przychodzą jako ciągi ścieżek (scripts/ikony_zestawy.py sprawdza paczkę) i są rysowane przez Path2D —
   żadnych plików SVG jako obrazów. Zestawy 01–04 mają też maski cieniowania; gdy się nie wczytają,
   zostają te same kształty w trzech płaskich kolorach. Wybór jest tylko w localStorage. */
(function (host) {
  "use strict";
  const KLUCZ = "straznik_ikony";
  const KATALOG = "assets/nowa-mapa/zestawy/";
  const WERSJA = "iz2";
  const IKONY = ["uav", "shahed", "jet", "fpv", "recon", "cruise", "ballistic", "kab", "mig31k", "unknown",
    "aircraft", "helicopter", "fighter", "tanker", "awacs", "heli-attack", "trainer", "transport-jet", "transport-prop4",
    "transport-prop2", "patrol", "bizjet", "airliner", "light-prop", "heli-tandem", "uav-hale"];
  const POLE = 128, KOLUMNY = 4, ZRODLO = 512;
  const OBECNY = "obecny", PALETA = "01-sygnal", DALTONIZM = "daltonizm", ZESTAW_DALTONIZMU = "01", ORYGINALNE = "oryginalne";
  const ID_PALETY = /^(0[1-9]|10)-[a-z-]{2,30}$/;
  const adres = (plik) => `${KATALOG}${plik}?v=${WERSJA}`;

  /* Wybór zawsze w poprawnej postaci — uszkodzony zapis to „Obecne”, nie błąd mapy. */
  function popraw(v) {
    v = v && typeof v === "object" ? v : {};
    return {
      zestaw: typeof v.zestaw === "string" && /^(0[1-9]|10)$/.test(v.zestaw) ? v.zestaw : OBECNY,
      paleta: typeof v.paleta === "string" && ID_PALETY.test(v.paleta) ? v.paleta : PALETA,
      paletaObecnych: typeof v.paletaObecnych === "string" && ID_PALETY.test(v.paletaObecnych) ? v.paletaObecnych : ORYGINALNE,
      daltonizm: v.daltonizm === true,
    };
  }
  /* Tryb dla daltonistów to JEDNO ustawienie aplikacji (straznik_daltonizm, Ustawienia → Mapa), nie część zestawu. */
  const DALT_KLUCZ = "straznik_daltonizm";
  function wybor() {
    let v = {};
    try { v = JSON.parse(host.localStorage?.getItem(KLUCZ) || "{}") || {}; } catch {}
    let d = false;
    try { d = host.localStorage?.getItem(DALT_KLUCZ) === "1"; } catch {}
    return popraw({ ...(typeof v === "object" ? v : {}), daltonizm: d });
  }
  function zapisz(v) {
    const w = popraw(v);
    try {
      host.localStorage?.setItem(KLUCZ, JSON.stringify({ zestaw: w.zestaw, paleta: w.paleta, paletaObecnych: w.paletaObecnych }));
      if (w.daltonizm) host.localStorage?.setItem(DALT_KLUCZ, "1"); else host.localStorage?.removeItem(DALT_KLUCZ);
    } catch {}
    return w;
  }
  /* Co naprawdę rysujemy. null = obecny atlas bez zmian. */
  function rysowany(v) {
    v = popraw(v);
    if (v.zestaw === OBECNY) {
      if (v.daltonizm) return { zestaw: OBECNY, paleta: DALTONIZM };
      return v.paletaObecnych === ORYGINALNE ? null : { zestaw: OBECNY, paleta: v.paletaObecnych };
    }
    return { zestaw: v.zestaw, paleta: v.daltonizm ? DALTONIZM : v.paleta };
  }
  /* Paleta pokazywana w oknie przy danym zestawie. */
  const paletaZestawu = (v, zestaw) => (zestaw === OBECNY ? v.paletaObecnych : v.paleta);
  const klucz = (v) => { const r = rysowany(v); return r ? `${WERSJA}|${r.zestaw}|${r.paleta}` : OBECNY; };

  let metaObietnica = null;
  function meta() {
    if (!metaObietnica) metaObietnica = fetch(adres("zestawy.json")).then((r) => {
      if (!r.ok) throw new Error("zestawy HTTP " + r.status);
      return r.json();
    }).catch((e) => { metaObietnica = null; throw e; });
    return metaObietnica;
  }
  const json = (plik) => fetch(adres(plik)).then((r) => { if (!r.ok) throw new Error(plik + " HTTP " + r.status); return r.json(); });
  function obrazek(plik) {
    return new Promise((ok, zle) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => zle(new Error("brak " + plik));
      i.src = adres(plik);
    });
  }
  const plotno = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h || w; return c; };
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const miejsce = (n) => [POLE * (n % KOLUMNY), POLE * Math.floor(n / KOLUMNY)];

  /* Płaskie wypełnienia: ścieżki w kolejności z pliku, zachowane otwory (evenodd). */
  function rysujPlaskie(g, sciezki, kolory, x, y) {
    g.save(); g.translate(x, y); g.scale(POLE / ZRODLO, POLE / ZRODLO);
    for (const [slot, d, nieparzyste] of sciezki) {
      g.fillStyle = kolory[slot] || kolory[0];
      g.fill(new Path2D(d), nieparzyste ? "evenodd" : "nonzero");
    }
    g.restore();
  }
  /* Cieniowanie 01–04: wynik = światło + maska.R·kadłub + maska.G·akcent + maska.B·detal (÷255), alfa ze światła.
     Liczone raz, przy składaniu atlasu — nie przy rysowaniu klatek mapy. */
  function cieniuj(g, maski, swiatlo, klatki, paleta) {
    const [w, h] = [maski.naturalWidth || maski.width, maski.naturalHeight || maski.height];
    const odczyt = (img) => { const c = plotno(w, h), q = c.getContext("2d", { willReadFrequently: true }); q.drawImage(img, 0, 0); return q.getImageData(0, 0, w, h).data; };
    const M = odczyt(maski), S = odczyt(swiatlo);
    const wyj = g.createImageData(POLE, POLE), o = wyj.data;
    IKONY.forEach((typ, n) => {
      const [fx, fy] = klatki[typ], k = paleta[typ].map(rgb);
      for (let y = 0; y < POLE; y++) for (let x = 0; x < POLE; x++) {
        const i = ((fy + y) * w + fx + x) * 4, j = (y * POLE + x) * 4, a = S[i + 3];
        if (!a) { o[j] = o[j + 1] = o[j + 2] = o[j + 3] = 0; continue; }
        for (let c = 0; c < 3; c++)
          o[j + c] = Math.min(255, Math.round(S[i + c] + (M[i] * k[0][c] + M[i + 1] * k[1][c] + M[i + 2] * k[2][c]) / 255));
        o[j + 3] = a;
      }
      const [ax, ay] = miejsce(n);
      g.putImageData(wyj, ax, ay);
    });
  }
  const zPamieci = new Map();
  /* Atlas dla wyboru albo null (= obecny ikony.webp). Błąd cieniowania → płaskie kolory tego samego zestawu. */
  function atlas(v) {
    const r = rysowany(v);
    if (!r) return Promise.resolve(null);
    const k = klucz(v);
    if (!zPamieci.has(k)) zPamieci.set(k, (async () => {
      const m = await meta();
      const p = m.palety.find((x) => x.id === r.paleta);
      const c = plotno(POLE * KOLUMNY, POLE * Math.ceil(IKONY.length / KOLUMNY)), g = c.getContext("2d");
      if (r.zestaw === OBECNY) {
        if (!p) throw new Error("nieznana paleta");
        try {
          const [zo, mk, sw] = await Promise.all([json("zo.json"), obrazek("zo-maski.webp"), obrazek("zo-swiatlo.webp")]);
          cieniuj(g, mk, sw, zo.klatki, p.kolory);
          return c;
        } catch (e) {
          // bez masek: daltonizm musi mieć swoje kolory — kształty zestawu 01 jak w 1.8.24; inna paleta — obecne ikony
          if (r.paleta !== DALTONIZM) throw e;
          console.warn("maski obecnych ikon niedostępne, daltonizm na zestawie 01:", e);
          return atlasZestawu(m, ZESTAW_DALTONIZMU, p, c, g);
        }
      }
      return atlasZestawu(m, r.zestaw, p, c, g);
    })().catch((e) => { zPamieci.delete(k); throw e; }));
    return zPamieci.get(k);
  }
  /* Atlas zestawu 01–10: cieniowanie (01–04), a gdy się nie wczyta — płaskie kolory tych samych kształtów. */
  async function atlasZestawu(m, id, p, c, g) {
    const z = m.zestawy.find((x) => x.id === id);
    if (!z || !p) throw new Error("nieznany zestaw albo paleta");
    if (z.cieniowanie) {
      try {
        const [mk, sw] = await Promise.all([obrazek(`z${z.id}-maski.webp`), obrazek(`z${z.id}-swiatlo.webp`)]);
        cieniuj(g, mk, sw, m.klatki, p.kolory);
        return c;
      } catch (e) { console.warn("cieniowanie ikon niedostępne, płaskie kolory:", e); g.clearRect(0, 0, c.width, c.height); }
    }
    const sciezki = await json(`z${z.id}.json`);
    IKONY.forEach((typ, n) => { const [x, y] = miejsce(n); rysujPlaskie(g, sciezki[typ] || sciezki.unknown, p.kolory[typ], x, y); });
    return c;
  }

  /* ——— okno wyboru ——— */
  // Tłumaczenia: window.I18N z i18n.js (w app.js to samo jest stałą UI, której NIE ma w window — na
  // emulatorze 24.12.2026 okno po angielsku i ukraińsku miało przez to polskie nazwy). Bez I18N — po polsku.
  const T = (pl, en, uk) => (host.I18N && typeof host.I18N.t === "function" ? host.I18N.t(pl, en, uk) : pl);
  const NAZWY = {
    "MIX": ["Mix", "Мікс"], "Stal i kolor": ["Steel and colour", "Сталь і колір"],
    "Rysunek techniczny": ["Technical drawing", "Технічне креслення"], "Szeroki kadłub": ["Wide body", "Широкий фюзеляж"],
    "Strategia": ["Strategy", "Стратегія"], "Szlif 3D": ["3D cut", "3D-шліф"], "Kokpit": ["Cockpit", "Кокпіт"],
    "Drogowskazy": ["Signposts", "Дороговкази"], "Prześwit": ["Cut-out", "Просвіт"], "Znaki B": ["Signs B", "Знаки B"],
    "Sygnał": ["Signal", "Сигнал"], "Bursztyn": ["Amber", "Бурштин"], "Zmierzch": ["Dusk", "Сутінки"],
    "Atrament": ["Ink", "Чорнило"], "Limonka": ["Lime", "Лайм"], "Szron": ["Frost", "Іній"], "Lawenda": ["Lavender", "Лаванда"],
    "Srebro": ["Silver", "Срібло"], "Północ": ["Midnight", "Північ"], "Jasne i ciemne": ["Light and dark", "Світле й темне"],
  };
  const nazwa = (pl) => (NAZWY[pl] ? T(pl, NAZWY[pl][0], NAZWY[pl][1]) : pl);
  const PODGLAD = ["uav", "shahed", "cruise", "ballistic", "kab", "airliner"];

  function radio(grupa, wartosc, etykieta, zaznaczone) {
    const l = document.createElement("label"); l.className = "iz-opcja";
    const i = document.createElement("input"); i.type = "radio"; i.name = grupa; i.value = wartosc; i.checked = zaznaczone;
    const s = document.createElement("span"); s.textContent = etykieta;
    l.append(i, s); return l;
  }
  let poczatek = null;
  async function pokazOkno({ zMenu = false } = {}) {
    const okno = document.getElementById("ikony-okno");
    if (!okno) return;
    okno.classList.toggle("z-menu", !!zMenu);
    okno.querySelectorAll(".do-menu-t").forEach((s) => { s.textContent = T("Menu", "Menu", "Меню"); });
    const v = wybor(); poczatek = klucz(v);
    const lz = okno.querySelector("#iz-zestawy"), lp = okno.querySelector("#iz-palety"), info = okno.querySelector("#iz-blad");
    info.textContent = "";
    lz.replaceChildren(radio("iz-z", OBECNY, T("Obecne", "Current", "Поточні"), v.zestaw === OBECNY));
    lp.replaceChildren(radio("iz-p", ORYGINALNE, T("Oryginalne kolory", "Original colours", "Оригінальні кольори"), false));
    okno.querySelector("#iz-daltonizm").checked = v.daltonizm;
    if (!okno.open) okno.showModal();
    try {
      const m = await meta();
      for (const z of m.zestawy) lz.append(radio("iz-z", z.id, `${z.id} · ${nazwa(z.nazwa)}`, v.zestaw === z.id));
      for (const p of m.palety) if (p.id !== DALTONIZM) lp.append(radio("iz-p", p.id, nazwa(p.nazwa), false));
    } catch (e) {
      info.textContent = T("Nie udało się pobrać zestawów ikon. Zostają obecne.", "Could not load the icon sets. The current icons stay.",
        "Не вдалося завантажити набори значків. Залишаються поточні.");
    }
    zaznaczPalete(okno, v, v.zestaw);
    odswiez(okno);
  }
  /* Każdy zestaw pamięta swoją paletę: „Obecne” — osobno (domyślnie oryginalne kolory), reszta — wspólną.
     „Oryginalne kolory” są tylko przy „Obecnych” (inne zestawy nie mają koloru, do którego można wrócić). */
  function zaznaczPalete(okno, v, zestaw) {
    const p = paletaZestawu(v, zestaw);
    okno.querySelectorAll("input[name=iz-p]").forEach((i) => {
      const oryg = i.value === ORYGINALNE;
      i.closest(".iz-opcja").hidden = oryg && zestaw !== OBECNY;
      i.checked = i.value === p;
    });
    okno.dataset.zestaw = zestaw;
  }
  async function odswiez(okno) {
    const z = okno.querySelector("input[name=iz-z]:checked")?.value || OBECNY;
    const stary = wybor();
    if (okno.dataset.zestaw !== z) zaznaczPalete(okno, stary, z);   // zmiana zestawu: jego własna paleta
    const p = okno.querySelector("input[name=iz-p]:checked")?.value || paletaZestawu(stary, z);
    const v = zapisz({ ...stary, zestaw: z, ...(z === OBECNY ? { paletaObecnych: p } : { paleta: p === ORYGINALNE ? stary.paleta : p }),
      daltonizm: okno.querySelector("#iz-daltonizm").checked });
    const palety = okno.querySelector("#iz-palety-blok");
    palety.classList.toggle("iz-wylaczone", v.daltonizm);
    okno.querySelectorAll("input[name=iz-p]").forEach((i) => { i.disabled = v.daltonizm; });
    okno.querySelector("#iz-palety-uwaga").textContent = v.daltonizm
      ? T("Tryb dla daltonistów ma własne kolory. Po wyłączeniu wraca wybrana paleta.", "Colour-blind mode has its own colours. Turning it off brings back the chosen palette.",
        "Режим для дальтоніків має власні кольори. Після вимкнення повертається вибрана палітра.")
      : "";
    const pod = okno.querySelector("#iz-podglad"), k = klucz(v);
    pod.dataset.klucz = k;
    try {
      const a = (await atlas(v)) || (await obecnyAtlas());
      if (pod.dataset.klucz !== k) return;           // w międzyczasie wybrano coś innego
      const rysuj = host.NowaMapa?.podgladIkon;
      pod.replaceChildren(...PODGLAD.map((typ) => rysuj ? rysuj(a, typ) : plotno(1)));
    } catch (e) {
      okno.querySelector("#iz-blad").textContent = T("Tego zestawu nie udało się wczytać. Mapa zostanie przy obecnych ikonach.",
        "This set could not be loaded. The map will keep the current icons.", "Цей набір не вдалося завантажити. Мапа залишить поточні значки.");
    }
  }
  let obecny = null;
  function obecnyAtlas() {
    if (!obecny) obecny = new Promise((ok, zle) => {
      const i = new Image(); i.onload = () => ok(i); i.onerror = () => { obecny = null; zle(new Error("brak ikony.webp")); };
      i.src = host.NowaMapa?.adresIkon || "assets/nowa-mapa/ikony.webp";
    });
    return obecny;
  }
  function zainstalujOkno() {
    const okno = document.getElementById("ikony-okno"), b = document.getElementById("btn-ikony");
    if (!okno || !b) return;
    if (host.STRAZNIK_WYGLAD === "klasyczny" || !host.NowaMapa?.wlaczona) { b.hidden = true; return; }
    b.title = T("Kształt i kolory ikon dronów, rakiet i samolotów na mapie. Punkty i alarmy się nie zmieniają.",
      "Shape and colours of drone, missile and aircraft icons on the map. Points and alerts do not change.",
      "Форма й кольори значків дронів, ракет і літаків на мапі. Бали й тривоги не змінюються.");
    b.addEventListener("click", () => pokazOkno({ zMenu: true }));
    okno.addEventListener("change", () => odswiez(okno));
    // zmiana działa od nowego wczytania mapy (tak jak „Klasyczny wygląd”): ikony są w pamięci mapy i kart
    okno.addEventListener("close", () => { if (poczatek !== null && klucz(wybor()) !== poczatek) host.location.reload(); poczatek = null; });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", zainstalujOkno);
  else zainstalujOkno();

  host.IkonyZestawy = { wybor, zapisz, popraw, rysowany, klucz, atlas, meta, pokazOkno, IKONY, ORYGINALNE };
})(window);
