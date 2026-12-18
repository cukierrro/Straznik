/* Nowy wygląd mapy — od 1.8.22 domyślny (klasa „nowa-mapa” jest na <body> od początku).
   Poprzedni wygląd zostaje jako zabezpieczenie: wraca sam, gdy styl albo ikony się nie
   wczytają, i na żądanie adresem ?mapa=stara (wtedy plik nie pobiera żadnych grafik).

   Wygląd: projekt „Midnight Plus” i ikony B+C v3 przygotowane dla Strażnika (styl, atlas
   ikon i ilustracje w assets/nowa-mapa/). Ustalenia z użytkownikiem z 18.12.2026:
   — ikona zawsze pełna, na PÓŁPRZEZROCZYSTYM krążku; stan pokazuje obwódka, nie blaknięcie;
   — podwójna czerwona obwódka = obiekt liczy się teraz do punktów (dotąd pulsowanie);
   — bryły pełne, przyciski mapy schowane pod jednym, mała karta z odległością i czasem dolotu.
   Moduł tylko RYSUJE: nie liczy punktów, odległości ani czasu i nie zmienia danych obiektu. */
(function (host) {
  "use strict";
  const WERSJA = "nm19";
  const KATALOG = "assets/nowa-mapa/";
  const wlaczona = new URLSearchParams(location.search).get("mapa") !== "stara";
  const adres = (plik) => `${KATALOG}${plik}?v=${WERSJA}`;

  // kolejność pól w atlasie ikon (4 kolumny po 112 px)
  const IKONY = ["uav", "shahed", "jet", "fpv", "recon", "cruise", "ballistic", "kab", "mig31k", "unknown",
    "aircraft", "helicopter", "fighter", "tanker", "awacs", "heli-attack", "trainer", "transport-jet", "transport-prop4",
    "transport-prop2", "patrol", "bizjet", "airliner", "light-prop", "heli-tandem", "uav-hale"];
  const OBIEKTOW = 10;                                // tyle pierwszych pól to drony i rakiety, dalej lotnictwo
  const POLE = 112, KOLUMNY = 4;
  const OBWODKA = { swiezy: "#4ae0c5", punkty: "#ff5366", stary: "#a1b0c6", niepewny: "#ffc052", historia: "#c4a5ff" };
  const STARY_OD_MIN = 10;
  const BEZ_PRZODU = new Set(["fpv", "unknown"]);     // symetryczne — bez grotu kursu i bez „?”
  const KRAZEK = "rgba(11,15,26,.48)";                // przez krążek widać mapę (wybór usera)

  const tak = (v) => v === true || v === "true" || v === 1;
  const liczba = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));
  const odZoomu = (a, b, c) => ["interpolate", ["linear"], ["zoom"], 4, a, 6, b, 9, c];

  /* Rozmiar znacznika przy danym przybliżeniu — JEDNA tabela dla ikony, pierścienia
     zaznaczenia, pulsu i podpisów. Przy widoku całego kraju krążek ma ok. 25 px, z bliska
     53 px. Pierwsza wersja (18 px) była na telefonie nieczytelna — samolotów prawie nie było
     widać (uwaga usera 18.12.2026); tłok rozwiązuje grupowanie, a nie drobne ikony. */
  const ROZMIAR = [[3, 0.48], [4, 0.53], [5, 0.63], [6, 0.78], [7, 0.94], [9, 1.15]];
  // samoloty: z daleka tak duże jak drony, z bliska o piątą część mniejsze
  const skalaSamolotu = (z) => z <= 6 ? 1 : z >= 9 ? 0.8 : 1 - 0.2 * (z - 6) / 3;
  const PROMIEN = 23;                                 // krążek przy skali 1, w px ekranu
  const PODPISY_OD = 5.5;                             // niżej „x min temu” tylko zaśmiecało mapę
  const wgRozmiaru = (f) => ["interpolate", ["linear"], ["zoom"], ...ROZMIAR.flatMap(([z, s]) => [z, f(s, z)])];
  // obiekt liczony do punktów przy oddaleniu odrobinę większy — ma się wyróżniać
  const wyroznienie = (z) => z <= 5 ? 1.12 : z <= 6 ? 1.06 : 1;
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
    if (samolot) return IKONY.indexOf(p.nm_klasa) >= OBIEKTOW ? p.nm_klasa : tak(p.heli) ? "helicopter" : "aircraft";
    if (p.type === "missile") return "cruise";
    if (tak(p.nm_jet) && (p.type === "uav" || p.type === "shahed")) return "jet";
    return IKONY.indexOf(p.type) >= 0 && IKONY.indexOf(p.type) < OBIEKTOW ? p.type : "unknown";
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
    if (s.kropka) {                                  // obiekt ustępujący miejsca ważniejszemu
      g.beginPath(); g.arc(64, 64, 19, 0, Math.PI * 2); g.fillStyle = OBWODKA[s.stan]; g.fill();
      g.lineWidth = 8; g.strokeStyle = "#0b0f1a"; g.stroke();
      return c;
    }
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
    if (s.liczba) {                                  // tylko legenda; na mapie liczbę rysuje osobna warstwa
      g.beginPath(); g.arc(99, 29, 21, 0, Math.PI * 2); g.fillStyle = "#f2f7ff"; g.fill();
      g.lineWidth = 4; g.strokeStyle = "#0b0f1a"; g.stroke();
      g.fillStyle = "#0b0f1a"; g.font = "bold 30px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(String(s.liczba), 99, 31);
    }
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

  /* Klasa maszyny → ikona na mapie. Kody ICAO z opisu paczki MP2 i z typów, które naprawdę
     przychodzą w naszych danych. Nieznany kod: klasa z roli (acRole), a bez niej ogólny samolot. */
  const KLASA = {
    fighter: "EUFI SB39 GRIP F16 F35 F15 F18 F18S F18H F22 RFAL MG29 SU22 SU24 SU27 SU30 SU34 SU35 TOR MIR2 A10 F5 AMX",
    trainer: "PC7 PC9 PC21 PZ3T G12T L39 Z42 TEX2 HAWK M346 T38 G115 Z242",
    "transport-jet": "C17 C5M C5 IL76 A124 C141 E390",
    "transport-prop4": "A400 C130 C30J AN12",
    "transport-prop2": "C295 C27J CN35 AN24 AN26 AN30 AN32 C160 M28 AN28 L410 C212 D228",
    tanker: "K35R K35E KC46 A332 A333",
    awacs: "E3TF E3CF E3 E7 E737 E2 A50",
    patrol: "R135 P8 P3 ATLA E8",
    bizjet: "GLF4 GLF5 GLF6 GLEX GL5T GL7T CL30 CL35 CL60 F900 F2TH FA50 FA7X FA8X LJ35 LJ45 LJ60 C56X C680 C700 C750 E35L E50P E55P G280 H25B",
    airliner: "A318 A319 A320 A321 A20N A21N A310 A343 A359 B737 B738 B739 B744 B752 B762 B763 B772 B788 IL62 IL96 T134 T154 T204 SU95 E170 E190",
    "light-prop": "BE20 B350 BE9L PC12 TBM7 TBM9 P180 PC6T C172 C182 C208 DA40 DA42",
    "heli-attack": "H64 MI24 MI28 KA52 TIGR AH1",
    "heli-tandem": "H47 H46",
    "uav-hale": "Q4 Q9 RQ4D MQ9",
  };
  const KLASA_Z_KODU = new Map(Object.entries(KLASA).flatMap(([k, v]) => v.split(" ").map((kod) => [kod, k])));
  // rola po polsku z acRole() w app.js — ta sama, którą pokazuje karta
  const KLASA_Z_ROLI = [[/tankow/, "tanker"], [/wczesne ostrzeganie/, "awacs"], [/patrolow/, "patrol"], [/dron/, "uav-hale"],
    [/szturmowy/, "heli-attack"], [/Chinook/, "heli-tandem"], [/myśliw/, "fighter"], [/szkoln/, "trainer"]];
  function klasaSamolotu(kod, heli, rola) {
    const k = KLASA_Z_KODU.get(kod) || (KLASA_Z_ROLI.find(([re]) => re.test(rola || "")) || [])[1];
    if (heli) return k && k.startsWith("heli-") ? k : "helicopter";
    return k && !k.startsWith("heli-") ? k : "aircraft";
  }
  /* Ilustracja w karcie: najpierw model (24 maszyny), potem klasa. */
  const MODEL = { C17: "c17", C5M: "c5m", IL76: "il76", A400: "a400", C130: "c130", C295: "c295", C27J: "c27j", M28: "m28",
    K35R: "k35r", A332: "a332", A333: "a332", E3TF: "e3", E3CF: "e3", E3: "e3", E7: "e737", E737: "e737", R135: "r135", P8: "p8",
    GLF5: "glf5", EUFI: "eufi", F16: "f16", F35: "f35", SB39: "sb39", GRIP: "sb39", H60: "h60", S70: "h60", H64: "h64",
    H47: "h47", MI8: "mi8", MI17: "mi8", W3: "w3", W3A: "w3" };
  const kartaSamolotu = (kod, heli, rola) =>
    Object.prototype.hasOwnProperty.call(MODEL, kod) ? "modele/" + MODEL[kod] : klasaSamolotu(kod, heli, rola);
  const KARTY = new Set([...IKONY, ...Object.values(MODEL).map((m) => "modele/" + m)]);

  /* ── Tłok przy oddaleniu (uwagi usera 18.12.2026) ────────────────────────────────
     Poniżej ROZLACZ_OD: 1) te same obiekty (rodzaj, przy samolotach też kod typu + stan + strona granicy) leżące obok
     siebie = jedna ikona z liczbą; 2) gdy zachodzą na siebie RÓŻNE, ważniejszy zostaje
     ikoną, a drugi jest kropką w swoim prawdziwym miejscu. Nic nie jest rozsuwane na boki —
     przy granicy ikona mogłaby stanąć po złej stronie. Nic też nie znika: kropki i liczby
     dają razem wszystkie obiekty. Liczniki i punkty liczą się z danych, nie stąd. */
  const ROZLACZ_OD = 7.5;
  // zasięg łączenia w promieniach krążka: z daleka chętnie, z bliska dopiero przy nachodzeniu
  const zasieg = (zoom) => Math.max(1.7, Math.min(2.3, 2.3 - 0.4 * (zoom - 5.5)));
  const WAGA = { punkty: 50, swiezy: 30, niepewny: 20, historia: 15, stary: 10 };
  function rzutowanie(w) {                            // położenie na ekranie bez przesunięcia mapy
    const n = 512 * 2 ** w.zoom, b = (w.bearing || 0) * Math.PI / 180, splaszcz = Math.cos((w.pitch || 0) * Math.PI / 180);
    return ([lon, lat]) => {
      const x = n * lon / 360, y = -n * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI);
      return [x * Math.cos(b) + y * Math.sin(b), (y * Math.cos(b) - x * Math.sin(b)) * splaszcz];
    };
  }
  /* Czysta funkcja: wejście = obiekty z nm_* z ozdob(), wyjście = nowe obiekty do narysowania. */
  function ulozZnaczniki(features, w) {
    const { zoom, grupuj, wybrany, zajete = [], skala = 1 } = w;
    if (zoom >= ROZLACZ_OD) return { features, zajete: [] };
    const rzut = rzutowanie(w), promien = promienPrzy(zoom) * skala;
    const el = features.map((f) => {
      const p = f.properties, id = String(p.tid ?? p.hex ?? "");
      return { f, p, id, xy: rzut(f.geometry.coordinates), r: promien * (p.nm_stan === "punkty" ? wyroznienie(zoom) : 1), sam: !!id && id === wybrany };
    }).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const odl = (a, b) => Math.hypot(a.xy[0] - b.xy[0], a.xy[1] - b.xy[1]);
    const zbior = [];
    for (const e of el) {
      const klucz = [e.p.nm_typ, e.p.nm_kod || "", e.p.nm_stan, e.p.nm_pl ? 1 : 0, e.p.foreign ? 1 : 0].join("|");
      const g = grupuj && !e.sam && zbior.find((x) => x.klucz === klucz && !x.sam && odl(x.lista[0], e) < zasieg(zoom) * e.r);
      if (g) g.lista.push(e); else zbior.push({ klucz, lista: [e], sam: e.sam });
    }
    for (const g of zbior) {
      const [e] = g.lista, n = g.lista.length;
      g.r = e.r; g.waga = (g.sam ? 100 : 0) + WAGA[e.p.nm_stan] + (n > 1 ? 5 : 0);
      g.km = Math.min(...g.lista.map((x) => (liczba(x.p.dist_km) ? Number(x.p.dist_km) : 1e4)));
      if (n === 1) { g.xy = e.xy; g.out = e.f; continue; }
      const sr = [0, 1].map((i) => g.lista.reduce((a, x) => a + x.f.geometry.coordinates[i], 0) / n);
      g.xy = rzut(sr);
      // przybliżenie, przy którym ktoś już odpada od grupy — tam prowadzi dotknięcie
      const rozpietosc = Math.max(...g.lista.map((x) => odl(e, x)));
      let z = zoom;
      while (z < ROZLACZ_OD && rozpietosc * 2 ** (z - zoom) < zasieg(z) * promienPrzy(z) * skala) z += 0.25;
      g.out = { type: "Feature", geometry: { type: "Point", coordinates: sr }, properties: { ...e.p,
        tid: "grupa:" + e.id, ...(e.p.hex ? { hex: "grupa:" + e.id } : {}), age_label: "", nm_n: n, nm_zoom: Math.min(z, ROZLACZ_OD),
        nm_szer: rozpietosc * 2 ** -zoom, nm_kat: 0,
        nm_ikona: ["nm", e.p.nm_typ, e.p.nm_stan, "-", 0].join("|") } };
    }
    zbior.sort((a, b) => b.waga - a.waga || a.km - b.km || (a.lista[0].id < b.lista[0].id ? -1 : 1));
    const stoi = [...zajete], wynik = [];
    for (const g of zbior) {
      const ciasno = !g.sam && g.lista.length === 1 && stoi.some((x) => Math.hypot(x.xy[0] - g.xy[0], x.xy[1] - g.xy[1]) < 0.85 * (x.r + g.r));
      if (ciasno) wynik.push({ ...g.out, properties: { ...g.out.properties, nm_kropka: true, nm_kat: 0, nm_ikona: "nm|kropka|" + g.lista[0].p.nm_stan } });
      else { stoi.push({ xy: g.xy, r: g.r }); wynik.push(g.out); }
    }
    return { features: wynik, zajete: stoi };
  }

  function kontroler(styl, atlas) {
    const kraje = styl.metadata["straznik:country-colors"];
    const kolorKraju = ["match", ["get", "iso"], ...Object.entries(kraje).flat(), "#192639"];
    const gotowe = new Set();

    /* Dopisuje do obiektów GeoJSON (tworzonych tylko do rysowania) nazwę obrazka i kąt.
       Obrazek zależy od typu i stanu, nie od obiektu — przy fali stu dronów powstaje kilka. */
    function obraz(map, klucz, s) {
      if (gotowe.has(klucz)) return;
      if (!map.hasImage(klucz))
        map.addImage(klucz, rysujZnacznik(atlas, s).getContext("2d").getImageData(0, 0, 128, 128), { pixelRatio: 2 });
      gotowe.add(klucz);
    }
    function ozdob(map, zrodlo, fc, historia) {
      for (const f of fc.features) {
        const s = opiszStan(f.properties, zrodlo === "adsb", historia);
        obraz(map, s.klucz, s);
        Object.assign(f.properties, { nm_ikona: s.klucz, nm_kat: s.kat, nm_typ: s.typ, nm_stan: s.stan });
      }
    }

    /* Układ znaczników dla bieżącego przybliżenia. Surowe dane zostają w `surowe`, żeby po
       przybliżeniu lub obrocie ułożyć je od nowa bez czekania na następny stan z serwera. */
    const surowe = new Map(), zajete = new Map();
    let wybrany = null, grupuj = true, widok = "";
    try { grupuj = localStorage.getItem("straznik_grupy_nm") !== "0"; } catch {}
    const stanWidoku = (map) => ({ zoom: Math.floor(map.getZoom() * 4) / 4, bearing: Math.round(map.getBearing() / 15) * 15,
      pitch: Math.round(map.getPitch() / 10) * 10 });
    function uloz(map, zrodlo, fc, historia) {
      surowe.set(zrodlo, fc);
      ozdob(map, zrodlo, fc, historia);
      const w = stanWidoku(map);
      if (w.zoom >= ROZLACZ_OD) { zajete.delete(zrodlo); return fc; }
      const u = ulozZnaczniki(fc.features, { ...w, grupuj, wybrany, skala: zrodlo === "adsb" ? skalaSamolotu(w.zoom) : 1,
        zajete: zrodlo === "adsb" ? zajete.get("threats") : [] });
      zajete.set(zrodlo, u.zajete);
      for (const f of u.features) {
        const { nm_ikona: k, nm_typ: typ, nm_stan: stan, nm_kropka: kropka, nm_n: n } = f.properties;
        if (kropka || n) obraz(map, k, { typ, stan, kropka, znak: "", podwojny: false });
      }
      return { type: "FeatureCollection", features: u.features };
    }
    let przelicz = () => {};
    function pilnujWidoku(map, ustaw) {
      przelicz = () => { for (const id of ["threats", "adsb"]) if (surowe.has(id)) ustaw(id, surowe.get(id)); };
      const sprawdz = () => {
        const w = stanWidoku(map), k = w.zoom >= ROZLACZ_OD ? "blisko" : [w.zoom, w.bearing, w.pitch].join("|");
        if (k !== widok) { widok = k; przelicz(); }
      };
      map.on("zoom", sprawdz); map.on("moveend", sprawdz);
    }
    function zaznacz(id) {
      const n = id == null ? null : String(id);
      if (n !== wybrany) { wybrany = n; przelicz(); }
    }
    /* Dotknięcie ikony z liczbą: przybliżenie, przy którym grupa rozkłada się na ok. 80% ekranu
       (nm_szer = promień grupy przy zoomie 0), najmniej tyle, żeby ktoś się oddzielił. */
    function rozdziel(map, f, powiedz) {
      if (!(Number(f?.properties?.nm_n) > 1)) return false;
      const p = f.properties, ekran = map.getContainer(), bok = Math.min(ekran.clientWidth, ekran.clientHeight);
      const caly = Math.log2(0.4 * bok / Math.max(Number(p.nm_szer), 1e-9));
      powiedz?.(Number(p.nm_n));
      map.easeTo({ center: f.geometry.coordinates, zoom: Math.min(ROZLACZ_OD, Math.max(Number(p.nm_zoom), caly)) + 0.05, duration: 600 });
      return true;
    }
    function przyciskGrup(UI) {
      const box = document.getElementById("map-actions");
      if (!box || document.getElementById("btn-grupy")) return;
      const b = document.createElement("button");
      b.id = "btn-grupy"; b.type = "button"; b.className = "map-btn";
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="8" r="4"/><circle cx="16" cy="8" r="4"/><circle cx="12" cy="15.5" r="4"/></svg><span></span>';
      b.lastElementChild.textContent = UI.t("grupuj", "group", "групи");
      const opisz = () => {
        b.setAttribute("aria-pressed", String(grupuj));
        b.title = UI.t("Łącz te same obiekty w jedną ikonę z liczbą", "Merge identical objects into one icon with a count",
          "Об'єднувати однакові об'єкти в один значок із числом");
      };
      b.addEventListener("click", () => {
        grupuj = !grupuj;
        try { localStorage.setItem("straznik_grupy_nm", grupuj ? "1" : "0"); } catch {}
        opisz(); przelicz();
      });
      opisz(); box.append(b);
      pilnujDoku();
    }

    // kropka przy nazwie miasta — rysowana tutaj, bo styl nie ma własnego zestawu obrazków
    function przygotuj(map) {
      map.on("styleimagemissing", (e) => {
        if (e.id === "nm-liczba-tlo" && !map.hasImage(e.id)) {
          const c = plotno(40), g = c.getContext("2d");
          g.beginPath(); g.arc(20, 20, 17, 0, Math.PI * 2); g.fillStyle = "#f2f7ff"; g.fill();
          g.lineWidth = 3; g.strokeStyle = "#0b0f1a"; g.stroke();
          map.addImage(e.id, g.getImageData(0, 0, 40, 40), { pixelRatio: 2 });
        }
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

      for (const id of ["threats", "adsb"]) {
        uklad(id, "icon-image", ["get", "nm_ikona"]);
        uklad(id, "icon-size", wgRozmiaru((s, z) => id === "adsb" ? s * skalaSamolotu(z)
          : ["case", ["==", ["get", "counted"], true], s * wyroznienie(z), s]));
        uklad(id, "icon-rotate", ["get", "nm_kat"]);
        uklad(id, "icon-pitch-alignment", "viewport");
        farba(id, "icon-opacity", 1);
      }
      // gdy ikony na siebie zachodzą: liczone do punktów na wierzchu, stare pod spodem
      // kropka na samym wierzchu, inaczej ikona, której ustępuje, całkiem by ją zakryła
      uklad("adsb", "symbol-sort-key", ["case", ["has", "nm_kropka"], 3, 1]);
      uklad("threats", "symbol-sort-key", ["case", ["has", "nm_kropka"], 3, ["==", ["get", "counted"], true], 2,
        [">=", ["coalesce", ["get", "age_min"], 0], STARY_OD_MIN], 0, 1]);
      const promien = (plus, skala = () => 1, min = 0) => wgRozmiaru((s, z) => Math.max(min, PROMIEN * s * skala(z) + plus));
      for (const id of ["threats-glow", "threats-pulse", "threats-sel", "adsb-sel", "adsb-foreign"]) {
        farba(id, "circle-pitch-alignment", "viewport"); farba(id, "circle-pitch-scale", "viewport");
      }
      // poświata zostaje jako niewidoczne, większe pole dotyku
      farba("threats-glow", "circle-radius", promien(2, undefined, 16));
      farba("threats-glow", "circle-opacity", 0); farba("threats-glow", "circle-stroke-opacity", 0);
      farba("threats-sel", "circle-radius", promien(5)); farba("adsb-sel", "circle-radius", promien(5, skalaSamolotu));
      farba("adsb-foreign", "circle-radius", promien(3, skalaSamolotu));
      farba("uncertainty-line", "line-color", ["case", ["==", ["get", "apx"], true], OBWODKA.niepewny, ["get", "color"]]);

      for (const id of ["threats-age", "threats-dist"]) {
        uklad(id, "text-offset", wgRozmiaru((s) => ["literal", [0, (PROMIEN * s + 2) / 11]]));
        farba(id, "text-color", "#e6eefb"); farba(id, "text-halo-width", 2);
        farba(id, "text-opacity", 1);
      }
      if (map.getLayer("threats-age")) {
        map.setLayerZoomRange("threats-age", PODPISY_OD, 24);
        map.setFilter("threats-age", ["all", map.getFilter("threats-age"), ["!", ["has", "nm_kropka"]], ["!", ["has", "nm_n"]]]);
      }
      // liczba przy ikonie grupy: prawy górny róg krążka, zawsze pionowo
      for (const [id, skala] of [["threats", () => 1], ["adsb", skalaSamolotu]]) {
        const rog = (s, z) => PROMIEN * s * skala(z) * 0.78 + 2;
        map.addLayer({ id: "nm-liczba-" + id, type: "symbol", source: id, filter: ["has", "nm_n"],
          layout: { "icon-image": "nm-liczba-tlo", "icon-offset": wgRozmiaru((s, z) => ["literal", [rog(s, z), -rog(s, z)]]),
            "icon-allow-overlap": true, "icon-ignore-placement": true, "text-allow-overlap": true, "text-ignore-placement": true,
            "text-field": ["to-string", ["get", "nm_n"]], "text-font": ["Noto Sans Bold"], "text-size": 12,
            "text-offset": wgRozmiaru((s, z) => ["literal", [rog(s, z) / 12, -rog(s, z) / 12]]) },
          paint: { "text-color": "#0b0f1a" } });
      }
    }

    /* Znaczenie znaków — jedno źródło tekstów dla karty obiektu i legendy. */
    const ZNAKI = {
      swiezy: [["Świeży meldunek", "Fresh report", "Свіже повідомлення"], ["turkusowa obwódka", "turquoise ring", "бірюзова обводка"]],
      punkty: [["Liczy się do punktów", "Counts towards the score", "Враховується в балах"],
        ["podwójna czerwona obwódka; nie jest osobnym alarmem", "double red ring; not an alert by itself", "подвійна червона обводка; це не окрема тривога"]],
      niepewny: [["Pozycja niepewna", "Uncertain position", "Непевна позиція"],
        ["meldunek o kierunku lotu, nie namiar — liczy się słabiej", "a report of the flight direction, not a fix — counts less",
          "повідомлення про напрямок польоту, а не координати — важить менше"]],
      stary: [["Starszy meldunek", "Older report", "Давніше повідомлення"], ["od 10 minut", "10 minutes or more", "від 10 хвилин"]],
      historia: [["Podgląd historii", "History view", "Перегляд історії"], ["stan z wybranej chwili", "as of the chosen moment", "стан на обраний момент"]],
      grot: [["Kurs znany", "Known heading", "Курс відомий"],
        ["grot na obwódce pokazuje kierunek lotu", "the arrow on the ring shows the direction of flight", "стрілка на обводці показує напрямок польоту"]],
      pytajnik: [["Kurs nieznany", "Unknown heading", "Курс невідомий"],
        ["źródło nie podało, dokąd obiekt leci; ułożenie ikony nic nie znaczy", "the source did not say where the object is heading; the way the icon points means nothing",
          "джерело не повідомило, куди летить об'єкт; положення значка нічого не означає"]],
      liczba: [["Ikona z liczbą", "Icon with a number", "Значок із числом"],
        ["tyle takich samych obiektów blisko siebie; dotknij, żeby rozdzielić", "that many identical objects close together; tap to split them",
          "стільки однакових об'єктів поруч; торкніться, щоб розділити"]],
      kropka: [["Kropka przy ikonie", "Dot next to an icon", "Крапка біля значка"],
        ["osobny obiekt, na który z daleka brakuje miejsca — przybliż albo dotknij kropki", "a separate object with no room at this zoom — zoom in or tap the dot",
          "окремий об'єкт, якому здалеку бракує місця — наблизьте або торкніться крапки"]],
      samolotNiepewny: [["Pozycja niepewna", "Uncertain position", "Непевна позиція"],
        ["sygnał położenia samolotu jest niewiarygodny, np. zakłócony", "the aircraft's position signal is unreliable, e.g. jammed",
          "сигнал положення літака ненадійний, напр. заглушений"]],
    };
    const opisZnaku = (id, UI) => ZNAKI[id].map((t) => UI.t(...t));
    /* Rysunek znaku jako obraz do karty: dokładnie ten sam kod, który rysuje mapę.
       `rog` = wycinek z samym „?” albo liczbą, żeby było widać, o który znak chodzi. */
    const rysunki = new Map();
    function obrazZnaku(s, rog) {
      const k = [s.typ, s.stan, s.znak, s.podwojny, s.kropka, s.liczba, rog].join("|");
      if (!rysunki.has(k)) {
        let c = rysujZnacznik(atlas, s);
        if (rog) {                                  // tylko samo kółko znaku, bez kawałka obwódki pod nim
          const m = plotno(64), g = m.getContext("2d");
          g.beginPath(); g.arc(32, 32, 31, 0, Math.PI * 2); g.clip();
          g.drawImage(c, 83.5, 13.5, 31, 31, 0, 0, 64, 64); c = m;
        }
        rysunki.set(k, c.toDataURL("image/png"));
      }
      return rysunki.get(k);
    }
    const pytajnikURL = () => obrazZnaku({ typ: "uav", stan: "swiezy", znak: "pytajnik", podwojny: false }, true);
    /* Karta obiektu: co znaczy jego własny znacznik, potem znaki, które stoją obok na mapie. */
    function znakiKarty(p, samolot, historia, UI) {
      const s = opiszStan(p, samolot, historia), wzor = { typ: s.typ, stan: s.stan, znak: "", podwojny: false };
      const wiersz = (src, id) => {
        const [nazwa, opis] = opisZnaku(id, UI);
        return `<div class="nm-znak"><img alt="" width="64" height="64" src="${src}"><span><b>${nazwa}</b><small>${opis}</small></span></div>`;
      };
      const stanId = s.stan === "niepewny" && samolot ? "samolotNiepewny" : s.stan;
      return `<section class="nm-znaki"><h4>${UI.t("Co znaczą znaki na mapie", "What the map marks mean", "Що означають позначки на мапі")}</h4>${
        wiersz(obrazZnaku(s), stanId)}${s.znak === "pytajnik" ? wiersz(pytajnikURL(), "pytajnik") : s.znak === "grot" ? wiersz(obrazZnaku(s), "grot") : ""}${
        wiersz(obrazZnaku({ ...wzor, kropka: true }), "kropka")}${wiersz(obrazZnaku({ ...wzor, liczba: 3 }), "liczba")
        }<button type="button" class="chip nm-do-legendy">${UI.t("Wszystkie oznaczenia", "All map marks", "Усі позначки")}</button></section>`;
    }
    const kursNieznany = (p, samolot, historia) => opiszStan(p, samolot, historia).znak === "pytajnik";
    const wierszKursu = (UI) => `<span class="nm-cicho nm-kurs"><img alt="" width="64" height="64" src="${pytajnikURL()}">${UI.t("kurs nieznany", "unknown heading", "курс невідомий")}</span>`;

    /* Przyciski mapy stoją na stałe nad dolnym paskiem, a karta obiektu nad nimi (uwaga usera
       18.12.2026: „dokowane”, nie mają chodzić). Arkusz potrzebuje ich wysokości. */
    function pilnujDoku() {
      const box = document.getElementById("map-actions");
      if (!box) return;
      let byla = -1;
      const mierz = () => {
        const h = box.classList.contains("no-room") ? 0 : Math.round(box.getBoundingClientRect().height);
        if (h !== byla) { byla = h; document.documentElement.style.setProperty("--nm-dok", (h ? h + 8 : 0) + "px"); }
      };
      if (host.ResizeObserver) new ResizeObserver(mierz).observe(box);
      new MutationObserver(mierz).observe(box, { attributes: true, attributeFilter: ["class"] });
      mierz();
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
    // dla nowej legendy (nowa-legenda.js): znacznik z krążkiem, kody typów i adresy plików
    const znacznik = (s) => rysujZnacznik(atlas, s);
    const kodyKlasy = (id) => (KLASA[id] || "").split(" ").filter(Boolean);
    const kodyModelu = (id) => Object.keys(MODEL).filter((k) => MODEL[k] === id);
    const adresKarty = (k) => adres("karty/" + (KARTY.has(k) ? k : "unknown") + ".webp");
    const adresyIkon = new Map();                    // ta sama sylwetka jako obraz do list (Sygnały, karty)
    function ikonaURL(typ) {
      if (!adresyIkon.has(typ)) adresyIkon.set(typ, rysujZnacznik(atlas, { typ }, true).toDataURL("image/png"));
      return adresyIkon.get(typ);
    }
    function ikonyLicznika() {
      for (const [id, typ] of [["lk-drony", "uav"], ["lk-rakiety", "cruise"], ["lk-o-drony", "uav"], ["lk-o-rakiety", "cruise"]]) {
        const miejsce = document.getElementById(id)?.closest(".lk-poz, .lk-wiersz");
        miejsce?.querySelector(".lk-ikona")?.replaceWith(malaIkona(typ, "lk-ikona nm-lk"));
      }
    }
    function legenda(UI, bryly) {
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
      // kolory poziomów dokładnie takie jak bryły na mapie
      const progi = document.querySelector("details[data-legenda=regiony]");
      for (const [dawny, lvl] of [["#ffb020", "elevated"], ["#ff4d5e", "high"]])
        progi?.querySelector(`.sq[style*="${dawny}"]`)?.style.setProperty("--c", bryly[lvl]);
      // spokojne województwo ma na nowej mapie jaśniejszy granat niż dotąd
      document.querySelector("details[data-legenda=regiony] .sq")?.style.setProperty("--c", "#35578f");
      const puls = document.querySelector(".lg-row .pulse-ic")?.closest(".lg-row");
      if (puls) {
        puls.before(
          wiersz(wzor, UI.t("Świeży meldunek", "Fresh report", "Свіже повідомлення")),
          wiersz({ ...wzor, stan: "punkty" }, UI.t("Liczy się do punktów", "Counts towards the score", "Враховується в балах"),
            UI.t("podwójna czerwona obwódka; nie jest osobnym alarmem", "double red ring; not an alert by itself",
              "подвійна червона обводка; це не окрема тривога")),
          wiersz({ ...wzor, stan: "stary" }, UI.t("Starszy meldunek", "Older report", "Давніше повідомлення"),
            UI.t(`od ${STARY_OD_MIN} minut`, `${STARY_OD_MIN} minutes or more`, `від ${STARY_OD_MIN} хвилин`)),
          wiersz({ ...wzor, stan: "historia" }, UI.t("Podgląd historii", "History view", "Перегляд історії")),
          wiersz({ ...wzor, kropka: true }, UI.t("Kropka przy ikonie", "Dot next to an icon", "Крапка біля значка"),
            UI.t("osobny obiekt, na który z daleka brakuje miejsca — przybliż", "a separate object with no room at this zoom — zoom in",
              "окремий об'єкт, якому здалеку бракує місця — наблизьте")),
          wiersz({ ...wzor, znak: "", liczba: 3 }, UI.t("Ikona z liczbą", "Icon with a number", "Значок із числом"),
            UI.t("tyle takich samych obiektów; dotknij, żeby rozdzielić", "that many identical objects; tap to split them",
              "стільки однакових об'єктів; торкніться, щоб розділити")));
        puls.remove();
      }
      const heli = document.querySelector(".lg-air[data-air=heli]")?.closest(".lg-row");
      if (heli) {
        const siatka = document.createElement("div");
        siatka.className = "nm-klasy";
        for (const [typ, ...n] of [["fighter", "Myśliwiec", "Fighter", "Винищувач"], ["trainer", "Szkolny", "Trainer", "Навчальний"],
          ["transport-jet", "Transportowy, odrzutowy", "Transport, jet", "Транспортний, реактивний"],
          ["transport-prop4", "Transportowy, 4 śmigła", "Transport, 4 propellers", "Транспортний, 4 гвинти"],
          ["transport-prop2", "Transportowy, 2 śmigła", "Transport, 2 propellers", "Транспортний, 2 гвинти"],
          ["tanker", "Tankowiec", "Tanker", "Заправник"], ["awacs", "Wczesne ostrzeganie", "Early warning", "Раннє попередження"],
          ["patrol", "Patrol i rozpoznanie", "Patrol and recon", "Патруль і розвідка"], ["bizjet", "Dyspozycyjny", "Business jet", "Бізнес-джет"],
          ["airliner", "Pasażerski", "Airliner", "Пасажирський"], ["light-prop", "Lekki śmigłowy", "Light propeller", "Легкий гвинтовий"],
          ["uav-hale", "Duży dron", "Large drone", "Великий дрон"], ["heli-attack", "Śmigłowiec szturmowy", "Attack helicopter", "Ударний гелікоптер"],
          ["heli-tandem", "Śmigłowiec dwuwirnikowy", "Tandem helicopter", "Двогвинтовий гелікоптер"]])
          siatka.append(wiersz({ typ, sama: true }, UI.t(...n)));
        heli.after(siatka);
      }
    }
    return { styl, znacznik, ikonaURL, kodyKlasy, kodyModelu, adresKarty, adresPliku: adres, przygotuj, uloz, pilnujWidoku, zaznacz, rozdziel, przyciskGrup, zainstaluj, legenda, ikonyLicznika, malaIkona, ilustracja, malaKarta, opisZnaku, znakiKarty, kursNieznany, wierszKursu, kartaSamolotu, klasaSamolotu, opiszStan, promienPrzy };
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

  document.body?.classList[wlaczona ? "add" : "remove"]("nowa-mapa");
  host.NowaMapa = { wlaczona, wczytaj, opiszStan, kartaSamolotu, klasaSamolotu, promienPrzy, ulozZnaczniki };
})(window);
