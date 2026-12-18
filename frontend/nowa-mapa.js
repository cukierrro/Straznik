/* Nowy wygląd mapy — WERSJA TESTOWA (18.12.2026), włączana adresem ?mapa=nowa.
   Bez tego parametru aplikacja działa jak dotąd, a plik nie pobiera żadnych grafik.

   Wygląd: projekt „Midnight Plus” i ikony B+C v3 przygotowane dla Strażnika (styl, atlas
   ikon i ilustracje w assets/nowa-mapa/). Ustalenia z użytkownikiem z 18.12.2026:
   — ikona zawsze pełna, na PÓŁPRZEZROCZYSTYM krążku; stan pokazuje obwódka, nie blaknięcie;
   — podwójna czerwona obwódka = obiekt liczy się teraz do punktów (dotąd pulsowanie);
   — bryły pełne, przyciski mapy schowane pod jednym, mała karta z odległością i czasem dolotu.
   Moduł tylko RYSUJE: nie liczy punktów, odległości ani czasu i nie zmienia danych obiektu. */
(function (host) {
  "use strict";
  const WERSJA = "nm3";
  const KATALOG = "assets/nowa-mapa/";
  const wlaczona = new URLSearchParams(location.search).get("mapa") === "nowa";
  const adres = (plik) => `${KATALOG}${plik}?v=${WERSJA}`;

  // kolejność pól w atlasie ikon (4 kolumny po 112 px)
  const IKONY = ["uav", "shahed", "jet", "fpv", "recon", "cruise", "ballistic", "kab", "mig31k", "unknown",
    "aircraft", "helicopter"];
  const POLE = 112, KOLUMNY = 4;
  const OBWODKA = { swiezy: "#4ae0c5", punkty: "#ff5366", stary: "#a1b0c6", niepewny: "#ffc052", historia: "#c4a5ff" };
  const STARY_OD_MIN = 10;
  const BEZ_PRZODU = new Set(["fpv", "unknown"]);     // symetryczne — bez grotu kursu i bez „?”
  const KRAZEK = "rgba(11,15,26,.48)";                // przez krążek widać mapę (wybór usera)

  const tak = (v) => v === true || v === "true" || v === 1;
  const liczba = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));
  const odZoomu = (a, b, c) => ["interpolate", ["linear"], ["zoom"], 4, a, 6, b, 9, c];

  /* Rozmiar znacznika przy danym przybliżeniu — JEDNA tabela dla ikony, pierścienia
     zaznaczenia, pulsu i podpisów. Przy widoku całego kraju krążek ma ok. 20 px, żeby
     obiekty nie zasłaniały granicy i siebie nawzajem (uwaga usera 18.12.2026), z bliska 53 px. */
  const ROZMIAR = [[3, 0.36], [4, 0.44], [5, 0.56], [6, 0.76], [7, 0.94], [9, 1.15]];
  const PROMIEN = 23;                                 // krążek przy skali 1, w px ekranu
  const PODPISY_OD = 5.5;                             // niżej „x min temu” tylko zaśmiecało mapę
  const wgRozmiaru = (f) => ["interpolate", ["linear"], ["zoom"], ...ROZMIAR.flatMap(([z, s]) => [z, f(s, z)])];
  // obiekt liczony do punktów przy oddaleniu odrobinę większy — ma się wyróżniać
  const wyroznienie = (z) => z <= 5 ? 1.18 : z <= 6 ? 1.08 : 1;
  function skalaPrzy(zoom) {
    if (zoom <= ROZMIAR[0][0]) return ROZMIAR[0][1];
    for (let i = 1; i < ROZMIAR.length; i++) {
      const [z0, s0] = ROZMIAR[i - 1], [z1, s1] = ROZMIAR[i];
      if (zoom <= z1) return s0 + (s1 - s0) * (zoom - z0) / (z1 - z0);
    }
    return ROZMIAR[ROZMIAR.length - 1][1];
  }
  const promienPrzy = (zoom) => PROMIEN * skalaPrzy(zoom);

  function ikonaTypu(p, samolot) {
    if (samolot) return tak(p.heli) ? "helicopter" : "aircraft";
    if (p.type === "missile") return "cruise";
    if (tak(p.nm_jet) && (p.type === "uav" || p.type === "shahed")) return "jet";
    return IKONY.indexOf(p.type) >= 0 && IKONY.indexOf(p.type) < 10 ? p.type : "unknown";
  }
  /* Stan znacznika. Kolejność ma znaczenie: historia → liczy się do punktów → pozycja
     niepewna → stary → świeży. Niepewność przy dwóch pierwszych dostaje drugą, wewnętrzną
     obwódkę, żeby nie znikała pod ważniejszym stanem. */
  function opiszStan(p, samolot, historia) {
    const typ = ikonaTypu(p, samolot);
    const niepewny = tak(samolot ? p.niepewna : p.apx);
    const stan = historia || tak(p.historicalOnly) ? "historia"
      : !samolot && tak(p.counted) ? "punkty"
      : niepewny ? "niepewny"
      : liczba(p.age_min) && Number(p.age_min) >= STARY_OD_MIN ? "stary" : "swiezy";
    const kurs = samolot ? p.track : p.heading;
    const znany = liczba(kurs) && !tak(p.hdg_unknown) && typ !== "unknown";
    const znak = BEZ_PRZODU.has(typ) ? "" : znany ? "grot" : "pytajnik";
    const podwojny = niepewny && (stan === "historia" || stan === "punkty");
    return { typ, stan, znak, podwojny, kat: znany ? ((Number(kurs) % 360) + 360) % 360 : 0,
      klucz: ["nm", typ, stan, znak || "-", podwojny ? 1 : 0].join("|") };
  }

  function obrazek(plik) {
    return new Promise((ok, zle) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => zle(new Error("brak grafiki " + plik));
      i.src = adres(plik);
    });
  }
  const plotno = (n) => { const c = document.createElement("canvas"); c.width = c.height = n; return c; };

  /* Ikona z cienkim ciemnym konturem: na półprzezroczystym krążku jasna sylwetka ginęłaby
     na żółtej i czerwonej bryle. Kontur = przyciemniona kopia odbita w 8 kierunkach. */
  function rysujIkone(g, atlas, typ, srodek, bok, kontur) {
    const n = IKONY.indexOf(typ), x = POLE * (n % KOLUMNY), y = POLE * Math.floor(n / KOLUMNY);
    const c = plotno(bok), w = c.getContext("2d");
    w.imageSmoothingQuality = "high";
    w.drawImage(atlas, x, y, POLE, POLE, 0, 0, bok, bok);
    const cien = plotno(bok), s = cien.getContext("2d");
    s.drawImage(c, 0, 0);
    s.globalCompositeOperation = "source-in";
    s.fillStyle = "#0b0f1a"; s.fillRect(0, 0, bok, bok);
    const o = srodek - bok / 2;
    for (let i = 0; i < 8; i++)
      g.drawImage(cien, o + Math.cos(i * Math.PI / 4) * kontur, o + Math.sin(i * Math.PI / 4) * kontur);
    g.drawImage(c, o, o);
  }
  function rysujZnacznik(atlas, s, samaIkona) {
    const c = plotno(128), g = c.getContext("2d");
    if (samaIkona) { rysujIkone(g, atlas, s.typ, 64, 120, 2); return c; }
    const okrag = (r, grubosc, kolor, kreski) => {
      g.beginPath(); g.arc(64, 64, r, 0, Math.PI * 2);
      g.setLineDash(kreski || []); g.lineWidth = grubosc; g.strokeStyle = kolor; g.stroke(); g.setLineDash([]);
    };
    const dziel = (r, ile, kreska) => [kreska, 2 * Math.PI * r / ile - kreska];
    g.lineCap = "round";
    g.fillStyle = KRAZEK; g.beginPath(); g.arc(64, 64, 46, 0, Math.PI * 2); g.fill();
    okrag(44, 8, "rgba(11,15,26,.55)");             // ciemna podkładka pod kolorową obwódką
    const kolor = OBWODKA[s.stan];
    if (s.stan === "punkty") { okrag(44, 5.2, kolor); if (!s.podwojny) okrag(37.5, 2.2, kolor); }
    else if (s.stan === "historia") okrag(44, 5, kolor, dziel(44, 22, 0.2));
    else if (s.stan === "niepewny") okrag(44, 4.8, kolor, dziel(44, 14, 8));
    else okrag(44, s.stan === "stary" ? 3 : 4.2, kolor);
    if (s.podwojny) okrag(37.5, 3.6, OBWODKA.niepewny, dziel(37.5, 14, 6));
    rysujIkone(g, atlas, s.typ, 64, 80, 1.8);
    if (s.znak === "grot") {
      g.beginPath(); g.moveTo(64, 1.5); g.lineTo(73.5, 14.5); g.lineTo(54.5, 14.5); g.closePath();
      g.lineJoin = "round"; g.lineWidth = 3; g.strokeStyle = "#0b0f1a"; g.stroke();
      g.fillStyle = s.stan === "punkty" ? kolor : "#eef5ff"; g.fill();
    } else if (s.znak === "pytajnik") {
      g.beginPath(); g.arc(99, 29, 14, 0, Math.PI * 2); g.fillStyle = "#0b0f1a"; g.fill();
      g.lineWidth = 2; g.strokeStyle = "#eef5ff"; g.stroke();
      g.fillStyle = "#fff"; g.font = "bold 21px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("?", 99, 30);
    }
    return c;
  }

  /* Ilustracja w karcie samolotu: na razie sześć gotowych klas; kolejne dojdą razem
     z ikonami klas na mapę. Kod typu bez klasy → ogólny samolot. */
  const KARTA_SAMOLOTU = {
    awacs: ["E3TF", "E3CF", "E3", "E7", "E737"],
    fighter: ["EUFI", "F16", "F15", "F18", "F35", "RFAL", "GRIP", "SB39", "MG29", "SU22"],
    transport: ["C17", "C5M", "IL76", "A124", "A400", "C130", "C30J", "C160", "C295", "C27J", "CN35", "AN26", "AN30"],
    "uav-hale": ["Q4", "RQ4D", "MQ9"],
  };
  const KARTY = new Set([...IKONY, ...Object.keys(KARTA_SAMOLOTU)]);
  function kartaSamolotu(kod, heli) {
    if (heli) return "helicopter";
    return Object.keys(KARTA_SAMOLOTU).find((k) => KARTA_SAMOLOTU[k].includes(kod)) || "aircraft";
  }

  function kontroler(styl, atlas) {
    const kraje = styl.metadata["straznik:country-colors"];
    const kolorKraju = ["match", ["get", "iso"], ...Object.entries(kraje).flat(), "#192639"];
    const gotowe = new Set();

    /* Dopisuje do obiektów GeoJSON (tworzonych tylko do rysowania) nazwę obrazka i kąt.
       Obrazek zależy od typu i stanu, nie od obiektu — przy fali stu dronów powstaje kilka. */
    function ozdob(map, zrodlo, fc, historia) {
      for (const f of fc.features) {
        const s = opiszStan(f.properties, zrodlo === "adsb", historia);
        if (!gotowe.has(s.klucz)) {
          if (!map.hasImage(s.klucz))
            map.addImage(s.klucz, rysujZnacznik(atlas, s).getContext("2d").getImageData(0, 0, 128, 128), { pixelRatio: 2 });
          gotowe.add(s.klucz);
        }
        f.properties.nm_ikona = s.klucz;
        f.properties.nm_kat = s.kat;
      }
    }

    // kropka przy nazwie miasta — rysowana tutaj, bo styl nie ma własnego zestawu obrazków
    function przygotuj(map) {
      map.on("styleimagemissing", (e) => {
        if (e.id !== "nm-kropka" || map.hasImage(e.id)) return;
        const c = plotno(16), g = c.getContext("2d");
        g.beginPath(); g.arc(8, 8, 5.5, 0, Math.PI * 2); g.fillStyle = "#dbe8f8"; g.fill();
        g.lineWidth = 2.5; g.strokeStyle = "#090f1b"; g.stroke();
        map.addImage(e.id, g.getImageData(0, 0, 16, 16), { pixelRatio: 2 });
      });
    }
    function zainstaluj(map) {
      const farba = (id, k, v) => { if (map.getLayer(id)) map.setPaintProperty(id, k, v); };
      const uklad = (id, k, v) => { if (map.getLayer(id)) map.setLayoutProperty(id, k, v); };
      // kraje i Polska POD lasami, wodą i drogami stylu; przy stylu zapasowym tej kotwicy nie ma
      const kotwica = map.getLayer("mp-woods") ? "mp-woods" : null;
      if (kotwica) {
        map.addSource("nm-kraje-tlo", { type: "geojson", data: adres("kraje-tlo.geojson"), attribution: "Natural Earth" });
        map.addLayer({ id: "nm-kraje-tlo", type: "fill", source: "nm-kraje-tlo", paint: { "fill-color": kolorKraju } }, kotwica);
      }
      for (const [id, kolor] of [["kraje-fill", kolorKraju], ["pl-fill", kraje.POL]]) {
        farba(id, "fill-color", kolor); farba(id, "fill-opacity", 1);
        if (kotwica && map.getLayer(id)) map.moveLayer(id, kotwica);
      }
      farba("pl-line", "line-color", "#a6cafe");
      farba("pl-line", "line-width", odZoomu(1.3, 1.7, 2.25));
      farba("voiv-line", "line-color", "rgba(136,169,215,.55)");
      farba("voiv-line", "line-width", odZoomu(0.6, 0.95, 1.5));

      // samoloty o piątą część mniejsze od dronów i rakiet
      for (const [id, skala] of [["threats", 1], ["adsb", 0.8]]) {
        uklad(id, "icon-image", ["get", "nm_ikona"]);
        uklad(id, "icon-size", wgRozmiaru((s, z) => id === "adsb" ? s * skala
          : ["case", ["==", ["get", "counted"], true], s * wyroznienie(z), s]));
        uklad(id, "icon-rotate", ["get", "nm_kat"]);
        uklad(id, "icon-pitch-alignment", "viewport");
        farba(id, "icon-opacity", 1);
      }
      // gdy ikony na siebie zachodzą: liczone do punktów na wierzchu, stare pod spodem
      uklad("threats", "symbol-sort-key", ["case", ["==", ["get", "counted"], true], 2,
        [">=", ["coalesce", ["get", "age_min"], 0], STARY_OD_MIN], 0, 1]);
      const promien = (plus, skala = 1, min = 0) => wgRozmiaru((s) => Math.max(min, PROMIEN * s * skala + plus));
      for (const id of ["threats-glow", "threats-pulse", "threats-sel", "adsb-sel", "adsb-foreign"]) {
        farba(id, "circle-pitch-alignment", "viewport"); farba(id, "circle-pitch-scale", "viewport");
      }
      // poświata zostaje jako niewidoczne, większe pole dotyku
      farba("threats-glow", "circle-radius", promien(2, 1, 16));
      farba("threats-glow", "circle-opacity", 0); farba("threats-glow", "circle-stroke-opacity", 0);
      farba("threats-sel", "circle-radius", promien(5)); farba("adsb-sel", "circle-radius", promien(5, 0.8));
      farba("adsb-foreign", "circle-radius", promien(3, 0.8));
      farba("uncertainty-line", "line-color", ["case", ["==", ["get", "apx"], true], OBWODKA.niepewny, ["get", "color"]]);

      for (const id of ["threats-age", "threats-dist"]) {
        uklad(id, "text-offset", wgRozmiaru((s) => ["literal", [0, (PROMIEN * s + 2) / 11]]));
        farba(id, "text-color", "#e6eefb"); farba(id, "text-halo-width", 2);
        farba(id, "text-opacity", 1);
      }
      if (map.getLayer("threats-age")) map.setLayerZoomRange("threats-age", PODPISY_OD, 24);
    }

    function ilustracja(klucz, UI) {
      const k = KARTY.has(klucz) ? klucz : "unknown";
      return `<div class="thr-photo nm-ilustracja"><img width="900" height="600" alt="" loading="lazy" decoding="async" src="${
        adres("karty/" + k + ".webp")}"><div class="thr-photo-note">${UI.t(
        "Ilustracja poglądowa — nie przedstawia tego obiektu i nie służy do rozpoznania modelu.",
        "Illustration only — it does not show this object and must not be used to identify a model.",
        "Оглядова ілюстрація — не зображує цей об'єкт і не служить для визначення моделі.")}</div></div>`;
    }
    /* Mała karta: ilustracja i najważniejsze liczby. Wiersze są gotowym, bezpiecznym HTML-em. */
    function malaKarta(klucz, tytul, wiersze, UI) {
      const k = KARTY.has(klucz) ? klucz : "unknown";
      return `<div class="nm-mala"><button type="button" class="nm-powieksz" aria-label="${
        UI.t("Pokaż całą kartę", "Show the full card", "Показати всю картку")}"><img width="900" height="600" alt="" src="${
        adres("karty/" + k + ".webp")}"></button><div class="nm-opis"><b class="nm-tytul">${tytul}</b>${
        wiersze.filter(Boolean).map((w) => `<div>${w}</div>`).join("")}</div></div>`;
    }

    /* Sama sylwetka typu do interfejsu (licznik u góry i jego okno) — ten sam rysunek co na mapie. */
    function malaIkona(typ, klasa) {
      const c = rysujZnacznik(atlas, { typ }, true);
      c.className = klasa; c.setAttribute("aria-hidden", "true");
      return c;
    }
    function ikonyLicznika() {
      for (const [id, typ] of [["lk-drony", "uav"], ["lk-rakiety", "cruise"], ["lk-o-drony", "uav"], ["lk-o-rakiety", "cruise"]]) {
        const miejsce = document.getElementById(id)?.closest(".lk-poz, .lk-wiersz");
        miejsce?.querySelector(".lk-ikona")?.replaceWith(malaIkona(typ, "lk-ikona nm-lk"));
      }
    }
    function legenda(UI) {
      const wiersz = (stan, nazwa, opis) => {
        const d = document.createElement("div"), i = document.createElement("i"), t = document.createElement("span");
        d.className = "lg-row"; i.className = "lg-threat nm-lg";
        i.append(rysujZnacznik(atlas, stan, stan.sama));
        t.textContent = nazwa;
        if (opis) { const m = document.createElement("small"); m.textContent = opis; t.append(m); }
        d.append(i, t);
        return d;
      };
      const wzor = { typ: "uav", stan: "swiezy", znak: "grot", podwojny: false };
      for (const el of document.querySelectorAll(".lg-threat[data-type], .lg-air[data-air]")) {
        const sam = !!el.dataset.air, nieznany = el.dataset.headingUnknown === "1", niepewny = el.dataset.approx === "1";
        const s = opiszStan({ type: el.dataset.type, heli: el.dataset.air === "heli", heading: nieznany ? null : 0,
          track: 0, apx: niepewny }, sam, false);
        el.textContent = ""; el.classList.add("nm-lg");
        el.append(rysujZnacznik(atlas, s, !nieznany && !niepewny));
      }
      document.querySelector(".lg-threat[data-type=shahed]")?.closest(".lg-row")
        ?.after(wiersz({ ...wzor, typ: "jet", sama: true }, UI.t("Dron odrzutowy", "Jet drone", "Реактивний дрон"),
          UI.t("gdy źródło tak go oznaczy", "when the source marks it", "якщо джерело так його позначить")));
      const puls = document.querySelector(".lg-row .pulse-ic")?.closest(".lg-row");
      if (puls) {
        puls.before(
          wiersz(wzor, UI.t("Świeży meldunek", "Fresh report", "Свіже повідомлення")),
          wiersz({ ...wzor, stan: "punkty" }, UI.t("Liczy się do punktów", "Counts towards the score", "Враховується в балах"),
            UI.t("podwójna czerwona obwódka; nie jest osobnym alarmem", "double red ring; not an alert by itself",
              "подвійна червона обводка; це не окрема тривога")),
          wiersz({ ...wzor, stan: "stary" }, UI.t("Starszy meldunek", "Older report", "Давніше повідомлення"),
            UI.t(`od ${STARY_OD_MIN} minut`, `${STARY_OD_MIN} minutes or more`, `від ${STARY_OD_MIN} хвилин`)),
          wiersz({ ...wzor, stan: "historia" }, UI.t("Podgląd historii", "History view", "Перегляд історії")));
        puls.remove();
      }
    }
    return { styl, przygotuj, ozdob, zainstaluj, legenda, ikonyLicznika, malaIkona, ilustracja, malaKarta, kartaSamolotu, opiszStan, promienPrzy };
  }

  async function wczytaj() {
    if (!wlaczona) return null;
    try {
      const limit = new Promise((_, zle) => setTimeout(() => zle(new Error("przekroczony czas wczytywania")), 6000));
      const styl = fetch(adres("styl.json")).then((r) => { if (!r.ok) throw new Error("styl HTTP " + r.status); return r.json(); });
      const [s, atlas] = await Promise.race([Promise.all([styl, obrazek("ikony.webp")]), limit]);
      if (s.version !== 8 || !s.metadata?.["straznik:country-colors"]) throw new Error("niepełny styl");
      return kontroler(s, atlas);
    } catch (e) {
      // nowy wygląd się nie wczytał → dotychczasowa mapa, nigdy pusty ekran
      console.warn("nowa mapa niedostępna, zostaje dotychczasowa:", e);
      document.body.classList.remove("nowa-mapa");
      return null;
    }
  }

  if (wlaczona && document.body) document.body.classList.add("nowa-mapa");
  host.NowaMapa = { wlaczona, wczytaj, opiszStan, kartaSamolotu, promienPrzy };
})(window);
