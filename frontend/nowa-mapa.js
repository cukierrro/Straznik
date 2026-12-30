/* Nowy wygląd mapy — od 1.8.22 domyślny (klasa „nowa-mapa” jest na <body> od początku).
   Poprzedni wygląd zostaje jako zabezpieczenie: wraca sam, gdy styl albo ikony się nie
   wczytają, i z wyboru: Menu → „Klasyczny wygląd” albo ?mapa=stara (wyglad.js; wtedy plik
   nie pobiera żadnych grafik).

   Wygląd: projekt „Midnight Plus” i ikony B+C v3 przygotowane dla Strażnika (styl, atlas
   ikon i ilustracje w assets/nowa-mapa/). Ustalenia z użytkownikiem z 18.12.2026:
   — sylwetka z góry BEZ krążka (projekt C, 18.12.2026: obwódki zasłaniały mapę); kierunek lotu
     pokazuje osobny grot, stany — małe plakietki w stałych rogach, zawsze pionowe;
   — „!” = obiekt liczy się teraz do punktów; to nie jest osobny alarm;
   — bryły pełne, przyciski mapy schowane pod jednym, mała karta z odległością i czasem dolotu.
   Moduł tylko RYSUJE: nie liczy punktów, odległości ani czasu i nie zmienia danych obiektu. */
(function (host) {
  "use strict";
  const WERSJA = "nm41";
  const KATALOG = "assets/nowa-mapa/";
  const wlaczona = host.STRAZNIK_WYGLAD !== "klasyczny" && new URLSearchParams(location.search).get("mapa") !== "stara";
  const adres = (plik) => `${KATALOG}${plik}?v=${WERSJA}`;

  // kolejność pól w atlasie ikon (4 kolumny po 112 px)
  const IKONY = ["uav", "shahed", "jet", "fpv", "recon", "cruise", "ballistic", "kab", "mig31k", "unknown",
    "aircraft", "helicopter", "fighter", "tanker", "awacs", "heli-attack", "trainer", "transport-jet", "transport-prop4",
    "transport-prop2", "patrol", "bizjet", "airliner", "light-prop", "heli-tandem", "uav-hale"];
  const OBIEKTOW = 10;                                // tyle pierwszych pól to drony i rakiety, dalej lotnictwo
  const POLE = 128, KOLUMNY = 4;
  // kolor grotu i kropki; pierwszy pasujący stan od góry (projekt C, wartosci.json)
  /* Tryb dla daltonistów (wyglad.js): groty rozróżnialne przy protanopii, deuteranopii i tritanopii
     (najmniejsza różnica między stanami ΔE 5 → 15); stany mają też własne plakietki-znaki. */
  const DK = host.KOLORY_DALT;
  const KOLOR = DK
    ? { historia: DK.grotHistoria, punkty: DK.grotPunkty, niepewny: DK.grotNiepewny, stary: "#b3c2d5", swiezy: DK.grotSwiezy }
    : { historia: "#c4a9ff", punkty: "#ff6574", niepewny: "#ffca68", stary: "#b3c2d5", swiezy: "#77e4df" };
  const CIEMNY = "#081321";
  const STARY_OD_MIN = 10;
  /* Im starszy meldunek, tym bledsza ikona razem z grotem i plakietkami (uwaga usera 19.12.2026: „tylko
     lekko szary kolor”). Nie znika, dopóki źródło ją podaje: z 24 obiektów bez meldunku przez 20 min
     dziewięć dostało jeszcze nowy. Samoloty nie mają wieku meldunku — zostają w pełnym kolorze. */
  const KRYCIE = ["step", ["coalesce", ["get", "age_min"], 0], 1, STARY_OD_MIN, 0.6, 20, 0.35];

  const tak = (v) => v === true || v === "true" || v === 1;
  const liczba = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));
  const odZoomu = (a, b, c) => ["interpolate", ["linear"], ["zoom"], 4, a, 6, b, 9, c];

  /* Bok sylwetki D (px ekranu) przy danym przybliżeniu — JEDNA tabela dla sylwetki, grotu,
     plakietek, zaznaczenia, pulsu i podpisów. Widok kraju 25 px, region ok. 32, z bliska 42.
     Poniżej D = 28 zostają tylko „!”, liczba i grot — reszta plakietek dopiero po przybliżeniu.
     Od 26.12.2026 (decyzja usera, gęste fale przy pełnym rozmiarze ikon) „?”, „≈” i zegar dopiero od
     przybliżenia ZNACZKI_OD — niżej, nawet przy dużej ikonie, tylko „!”, liczba i grot. */
  const ZNACZKI_OD = 7;
  /* 27.12.2026 (zgłoszenie usera): przy największym oddaleniu ikony w pełnym rozmiarze zlewały się w plamę
     i wychodziły daleko poza Ukrainę — „ktoś powie, że obiekty są nad Rosją i nad morzem”. Do przybliżenia 3,2
     (widok startowy telefonu, czytelność z 18.12) bez zmian; dalej znacznik maleje SZYBCIEJ niż mapa
     (ok. 2^(1,25·Δz)), więc im dalej, tym mniej wystaje poza miejsce meldunku. Położenia się nie zmieniają. */
  const ROZMIAR = [[1, 3.3], [1.5, 5], [2, 7.8], [2.5, 12], [3, 18.6], [3.2, 22], [4, 25], [5, 27], [6, 31], [7, 35], [9, 42]];
  const SZCZEGOLY_OD = 28, SZCZEGOLY_MALE_OD = 19.5, D_REGION = 32, D_KRAJ = 25;
  // samoloty: z daleka tak duże jak drony, z bliska o piątą część mniejsze
  const skalaSamolotu = (z) => z <= 6 ? 1 : z >= 9 ? 0.8 : 1 - 0.2 * (z - 6) / 3;
  const PODPISY_OD = 5.5;                             // niżej „x min temu” tylko zaśmiecało mapę
  const wgRozmiaru = (f) => ["interpolate", ["linear"], ["zoom"], ...ROZMIAR.flatMap(([z, d]) => [z, f(d, z)])];
  function bokPrzy(zoom) {
    if (zoom <= ROZMIAR[0][0]) return ROZMIAR[0][1];
    for (let i = 1; i < ROZMIAR.length; i++) {
      const [z0, d0] = ROZMIAR[i - 1], [z1, d1] = ROZMIAR[i];
      if (zoom <= z1) return d0 + (d1 - d0) * (zoom - z0) / (z1 - z0);
    }
    return ROZMIAR[ROZMIAR.length - 1][1];
  }
  const promienPrzy = (zoom) => 0.55 * bokPrzy(zoom);  // miejsce, które znacznik zajmuje na ekranie

  function ikonaTypu(p, samolot) {
    if (samolot) return IKONY.indexOf(p.nm_klasa) >= OBIEKTOW ? p.nm_klasa : tak(p.heli) ? "helicopter" : "aircraft";
    if (p.type === "missile") return "cruise";
    if (tak(p.nm_jet) && (p.type === "uav" || p.type === "shahed")) return "jet";
    return IKONY.indexOf(p.type) >= 0 && IKONY.indexOf(p.type) < OBIEKTOW ? p.type : "unknown";
  }
  /* Stan znacznika. Stany są NIEZALEŻNE: obiekt może liczyć się do punktów i mieć niepewną
     pozycję — widać wtedy obie plakietki. `stan` to pierwszy pasujący (kolor grotu i kropki). */
  function opiszStan(p, samolot, historia) {
    const typ = ikonaTypu(p, samolot);
    const hist = !!historia || tak(p.historicalOnly);
    const punkty = !samolot && tak(p.counted), niepewny = tak(samolot ? p.niepewna : p.apx);
    const stary = liczba(p.age_min) && Number(p.age_min) >= STARY_OD_MIN;
    const kurs = samolot ? p.track : p.heading;
    const znany = liczba(kurs) && !tak(p.hdg_unknown);
    // romb ma już swój „?”, a FPV jest symetryczny i w żadną stronę nie celuje
    const znak = znany ? "grot" : typ === "unknown" || typ === "fpv" ? "" : "pytajnik";
    const kat = znany ? ((Number(kurs) % 360) + 360) % 360 : 0;
    const stan = punkty ? "punkty" : niepewny ? "niepewny" : stary ? "stary" : "swiezy";
    return { typ, historia: hist, punkty, niepewny, stary, znak, kat: typ === "unknown" ? 0 : kat, kurs: kat,
      stan, kolor: hist ? "historia" : stan };
  }
  /* Plakietki przy boku D: [{co, x, y, w, h}] od środka ikony, i odległość grotu R.
     Stałe rogi: „!” prawy dół, „≈” albo zegar lewy dół, liczba prawa góra, „?” nad ikoną.
     Grot krąży dalej niż najdalszy narożnik plakietki, więc przy żadnym kursie na nią nie wchodzi.
     `ciasny` (30.12.2026, zgłoszenie usera ze zrzutem z 29.12 22:43): z daleka, przy małych i gęstych ikonach,
     grot odsunięty za „!” (1,16 boku zamiast 0,76) lądował w pół drogi do sąsiedniego drona i wyglądał jak
     samotna strzałka. W widoku kraju grot krąży więc tuż przy sylwetce, jak bez plakietek; przy kursie
     na południowy wschód przechodzi POD „!” (warstwa plakietek leży nad grotem). Z bliska bez zmian. */
  function ulozPlakietki(s, D, { ciasny = false } = {}) {
    const x = 0.375 * D, b = Math.max(13, 0.4375 * D), l = Math.max(14, 0.5 * D), pelne = D >= SZCZEGOLY_OD, lista = [];
    if (s.punkty) lista.push({ co: "punkty", x, y: x, w: b, h: b });
    if (pelne && (s.niepewny || s.stary)) lista.push({ co: s.niepewny ? "niepewny" : "stary", x: -x, y: x, w: b, h: b });
    if (s.liczba) {
      const e = (String(s.liczba).length - 1) * Math.ceil(0.44 * l);
      lista.push({ co: "liczba", x: x + e / 2, y: -x, w: l + e, h: l, tekst: String(s.liczba) });
    }
    const daleko = Math.max(0, ...lista.map((p) => Math.hypot(Math.abs(p.x) + p.w / 2, Math.abs(p.y) + p.h / 2)));
    const R = Math.ceil(Math.max(D / 2, ciasny ? 0 : daleko) + 4.5 + 1.25);
    if (pelne && s.znak === "pytajnik")
      lista.push({ co: "pytajnik", x: 0, y: -Math.ceil(Math.max(D / 2, s.liczba ? x + l / 2 : 0) + b / 2 + 1.25), w: b, h: b });
    return { lista, R };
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

  /* Sylwetka z ciemnym konturem: srebrna ikona ma być czytelna na czerwonym, żółtym i niebieskim
     dachu bryły. Kontur = ciemna kopia odbita w 16 kierunkach, pod ikoną. */
  function rysujIkone(g, atlas, typ, x, y, bok) {
    const n = Math.max(0, IKONY.indexOf(typ)), zx = POLE * (n % KOLUMNY), zy = POLE * Math.floor(n / KOLUMNY);
    const c = plotno(Math.ceil(bok)), q = c.getContext("2d");
    q.imageSmoothingQuality = "high";
    q.drawImage(atlas, zx, zy, POLE, POLE, 0, 0, bok, bok);
    const cien = plotno(Math.ceil(bok)), s = cien.getContext("2d");
    s.drawImage(c, 0, 0);
    s.globalCompositeOperation = "source-in";
    s.fillStyle = CIEMNY; s.fillRect(0, 0, cien.width, cien.height);
    const k = Math.max(1, 0.046875 * bok), l = x - bok / 2, t = y - bok / 2;
    for (let i = 0; i < 16; i++) g.drawImage(cien, l + Math.cos(i * Math.PI / 8) * k, t + Math.sin(i * Math.PI / 8) * k);
    g.drawImage(c, l, t);
  }
  const sciezka = (d) => new Path2D(d);
  /* Grot: środek pola 10,4 × 9 w (x, y), obrócony o kąt kursu. */
  function rysujGrot(g, x, y, kat, kolor, skala) {
    g.save(); g.translate(x, y); g.rotate(kat * Math.PI / 180); g.scale(skala, skala); g.translate(-5.2, -4.5);
    const p = sciezka("M5.2 .6 9.8 8.4 5.2 7 .6 8.4Z");
    g.lineJoin = "round"; g.lineWidth = 1.2; g.strokeStyle = CIEMNY; g.fillStyle = kolor; g.fill(p); g.stroke(p);
    g.restore();
  }
  const PLAKIETKA = { punkty: DK ? DK.plakietkaPunkty : "#da2547", niepewny: DK ? DK.grotNiepewny : "#ffca68", stary: "#b3c2d5", pytajnik: "#f3eaff", liczba: "#dfebf7" };
  function rysujPlakietke(g, p, skala) {
    g.save(); g.translate(p.x * skala, p.y * skala); g.scale(skala, skala);
    const j = p.h / (p.co === "liczba" ? 16 : 14), w = p.w / j, h = p.h / j, o = 0.6, rr = p.co === "liczba" ? 4.8 : 4;
    g.scale(j, j); g.translate(-w / 2, -h / 2);        // dalej współrzędne jak w plikach SVG projektu
    g.beginPath();
    g.moveTo(o + rr, o); g.arcTo(w - o, o, w - o, h - o, rr); g.arcTo(w - o, h - o, o, h - o, rr);
    g.arcTo(o, h - o, o, o, rr); g.arcTo(o, o, w - o, o, rr); g.closePath();
    g.fillStyle = PLAKIETKA[p.co]; g.fill(); g.lineWidth = 1.2; g.strokeStyle = CIEMNY; g.stroke();
    g.lineCap = g.lineJoin = "round";
    if (p.co === "punkty") {
      g.fillStyle = "#fff"; g.fill(sciezka("M5.8 2.45h2.4L7.9 8H6.1Z")); g.beginPath(); g.arc(7, 10.25, 1.22, 0, 7); g.fill();
    } else if (p.co === "niepewny") {
      g.lineWidth = 1.6; g.stroke(sciezka("M3 5.65C5.7 2.7 8.3 7.7 11 4.65M3 9.3C5.7 6.35 8.3 11.35 11 8.3"));
    } else if (p.co === "stary") {
      g.lineWidth = 1.3; g.beginPath(); g.arc(7, 7, 4.25, 0, 7); g.stroke(); g.stroke(sciezka("M7 4.45V7L9 8.1"));
    } else if (p.co === "pytajnik") {
      g.lineWidth = 1.9; g.stroke(sciezka("M4.6 4.9C4.8 1.65 10.1 2.05 9.4 5.2 9.1 6.45 7 6.45 7 8.1"));
      g.fillStyle = CIEMNY; g.beginPath(); g.arc(7, 10.65, 1.13, 0, 7); g.fill();
    } else {
      g.fillStyle = CIEMNY; g.font = "700 11px 'Segoe UI', system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(p.tekst, w / 2, h / 2 + 0.6);
    }
    g.restore();
  }
  /* Osobne obrazki dla mapy: sylwetka i grot obracają się z kursem, plakietki stoją prosto. */
  const GESTOSC = 3;
  function obrazSylwetki(atlas, typ) {                 // bok 32 px ekranu w gęstości 4 = źródłowe 128 px
    const c = plotno(148); rysujIkone(c.getContext("2d"), atlas, typ, 74, 74, 128); return c;
  }
  /* Ślad „ostatni meldunek”: ta sama sylwetka, wyblakła, ze znakiem przekreślonego oka (wybór usera
     19.12.2026, bez okręgu) — tu obiekt był, źródło już go nie podaje. Oko stoi prosto w prawym dolnym
     rogu, na miejscu „!”, które przy śladzie nie występuje. */
  const OKO = { x: 14, y: 12, r: 9 };                  // px ekranu przy ikonie 32 px
  function rysujWyblakla(g, atlas, typ, x, y, bok) {
    const ikona = plotno(Math.ceil(bok)), q = ikona.getContext("2d");
    rysujIkone(q, atlas, typ, bok / 2, bok / 2, bok);
    const o = q.getImageData(0, 0, ikona.width, ikona.height), d = o.data;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3]) {   // bez barwy (filtr płótna nie działa w Safari)
      const j = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
      for (let k = 0; k < 3; k++) d[i + k] = Math.round(d[i + k] * 0.25 + j * 0.75);
      d[i + 3] = Math.round(d[i + 3] * 0.6);
    }
    q.putImageData(o, 0, 0); g.drawImage(ikona, x - bok / 2, y - bok / 2);
  }
  function rysujOko(g, x, y, skala) {
    g.save(); g.translate(x, y); g.scale(skala, skala); g.lineCap = g.lineJoin = "round";
    g.beginPath(); g.arc(0, 0, OKO.r, 0, 7); g.fillStyle = "#e9eef8"; g.fill(); g.lineWidth = 1.5; g.strokeStyle = CIEMNY; g.stroke();
    g.strokeStyle = g.fillStyle = "#22324e"; g.lineWidth = 1.6; g.stroke(sciezka("M-6 0Q0 -6.4 6 0Q0 6.4 -6 0Z"));
    g.beginPath(); g.arc(0, 0, 1.9, 0, 7); g.fill();
    g.strokeStyle = "#e9eef8"; g.lineWidth = 3.6; g.stroke(sciezka("M-4.3 4.7L4.3 -4.7"));
    g.strokeStyle = "#c2263a"; g.lineWidth = 1.9; g.stroke(sciezka("M-4.7 5.1L4.7 -5.1")); g.restore();
  }
  function obrazGrotu(kolor, R) {
    const n = 2 * (R + 7) * GESTOSC, c = plotno(n); rysujGrot(c.getContext("2d"), n / 2, n / 2 - R * GESTOSC, 0, kolor, GESTOSC); return c;
  }
  function obrazPlakietek(lista) {
    const pol = Math.ceil(Math.max(...lista.map((p) => Math.max(Math.abs(p.x) + p.w / 2, Math.abs(p.y) + p.h / 2)))) + 1;
    const c = plotno(2 * pol * GESTOSC), g = c.getContext("2d");
    g.translate(pol * GESTOSC, pol * GESTOSC);
    for (const p of lista) rysujPlakietke(g, p, GESTOSC);
    return c;
  }
  function obrazKropki(kolor) {                        // obiekt ustępujący miejsca ważniejszemu
    const c = plotno(48), g = c.getContext("2d");
    g.beginPath(); g.arc(24, 24, 15, 0, 7); g.fillStyle = kolor; g.fill(); g.lineWidth = 6; g.strokeStyle = CIEMNY; g.stroke();
    return c;
  }
  /* Cały znacznik na jednym płótnie — dla kart i legendy; ten sam kod co na mapie. */
  function rysujZnacznik(atlas, s, samaIkona) {
    const c = plotno(128), g = c.getContext("2d");
    if (s.kropka) { g.drawImage(obrazKropki(KOLOR[s.kolor || s.stan]), 40, 40); return c; }
    if (samaIkona) { rysujIkone(g, atlas, s.typ, 64, 64, 116); return c; }
    const st = { punkty: s.stan === "punkty", niepewny: s.stan === "niepewny", stary: s.stan === "stary", ...s };
    const { lista, R } = ulozPlakietki(st, D_REGION), k = 62 / (lista.some((p) => p.co === "pytajnik") ? 34 : R + 5);
    const kurs = s.kurs !== undefined ? s.kurs : s.kat || 0, rad = kurs * Math.PI / 180;
    g.translate(64, 64);
    g.save(); g.rotate((s.kat || 0) * Math.PI / 180); rysujIkone(g, atlas, s.typ, 0, 0, D_REGION * k); g.restore();
    if (s.znak === "grot") rysujGrot(g, R * k * Math.sin(rad), -R * k * Math.cos(rad), kurs, KOLOR[s.kolor || s.stan], k);
    for (const p of lista) rysujPlakietke(g, p, k);
    return c;
  }
  /* Pojedynczy znak w powiększeniu (legenda, objaśnienie w karcie). */
  function rysujSamZnak(atlas, id) {
    const c = plotno(128), g = c.getContext("2d");
    if (id === "kropka") g.drawImage(obrazKropki(KOLOR.swiezy), 28, 28, 72, 72);
    else if (id === "nieznany") rysujIkone(g, atlas, "unknown", 64, 64, 100);
    else if (id === "slad") { rysujWyblakla(g, atlas, "uav", 56, 56, 104); rysujOko(g, 56 + OKO.x * 3, 56 + OKO.y * 3.2, 3.1); }
    else if (PLAKIETKA[id]) {
      const bok = id === "liczba" ? 16 : 14;
      g.translate(64, 64); rysujPlakietke(g, { co: id, x: 0, y: 0, w: bok, h: bok, tekst: "3" }, 5.2);
    } else rysujGrot(g, 64, 64, 45, KOLOR[id] || KOLOR.swiezy, 6.4);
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
     Poniżej ROZLACZ_OD: 1) te same obiekty (rodzaj, przy samolotach też kod typu + WSZYSTKIE stany + strona granicy)
     leżące obok siebie = jedna ikona z liczbą; liczony do punktów łączy się ze zwykłym dopiero wtedy,
     gdy na dwie ikony nie ma miejsca — wtedy „!” zostaje, a karta podaje, ile z nich się liczy.
     (18.12.2026, zgłoszenie usera: obok ikony liczonego drona stała sama „2” dwóch zwykłych i wyglądała
     jak jej licznik, a po przybliżeniu były trzy.)
     Z daleka (bez plakietek ≈ i zegara) grupa nie dzieli się według stanów, których i tak nie
     widać — przy dużym ataku cztery grupy dronów leżały na sobie (pomiar 18.12.2026: 8 par); 2) gdy zachodzą na siebie RÓŻNE, ważniejszy zostaje
     ikoną, a drugi jest kropką w swoim prawdziwym miejscu. Nic nie jest rozsuwane na boki —
     przy granicy ikona mogłaby stanąć po złej stronie. Nic też nie znika: kropki i liczby
     dają razem wszystkie obiekty. Liczniki i punkty liczą się z danych, nie stąd. */
  const ROZLACZ_OD = 7.5;
  // zasięg łączenia w promieniach krążka: z daleka chętnie, z bliska dopiero przy nachodzeniu
  const zasieg = (zoom) => Math.max(1.7, Math.min(2.3, 2.3 - 0.4 * (zoom - 5.5)));
  const WAGA = { punkty: 50, swiezy: 30, niepewny: 20, stary: 10 };
  /* Wspólny kierunek grupy: średnia, gdy wszyscy lecą podobnie (do 30° od niej). Inaczej null —
     grupa nie dostaje wtedy ani grotu, ani „?” (kursy są znane, tylko różne). */
  function wspolnyKurs(katy) {
    const x = katy.reduce((a, k) => a + Math.sin(k * Math.PI / 180), 0), y = katy.reduce((a, k) => a + Math.cos(k * Math.PI / 180), 0);
    const sr = (Math.atan2(x, y) * 180 / Math.PI + 360) % 360;
    return katy.every((k) => Math.abs((k - sr + 540) % 360 - 180) <= 30) ? sr : null;
  }
  function rzutowanie(w) {                            // położenie na ekranie bez przesunięcia mapy
    const n = 512 * 2 ** w.zoom, b = (w.bearing || 0) * Math.PI / 180, splaszcz = Math.cos((w.pitch || 0) * Math.PI / 180);
    return ([lon, lat]) => {
      const x = n * lon / 360, y = -n * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI);
      return [x * Math.cos(b) + y * Math.sin(b), (y * Math.cos(b) - x * Math.sin(b)) * splaszcz];
    };
  }
  /* Czysta funkcja: wejście = obiekty z nm_* z ozdob(), wyjście = nowe obiekty do narysowania. */
  // przesunięcia kropki od jej miejsca, w px: 0 = w miejscu, dalej kolejne boki ikony
  const ROGI = [[0, 0], [-14, -14], [-19, 2], [19, 2], [0, 19], [-28, -10], [28, 14], [-26, 18], [0, 32], [34, -4], [-40, 4], [16, 34]];
  function ulozZnaczniki(features, w) {
    const { zoom, grupuj, wybrany, zajete = [], skala = 1 } = w;
    if (zoom >= ROZLACZ_OD) return { features, zajete: [] };
    const rzut = rzutowanie(w), promien = promienPrzy(zoom) * skala, zDala = zoom < ZNACZKI_OD || bokPrzy(zoom) * skala < SZCZEGOLY_OD;   // stany niewidoczne = nie dzielą grup
    const el = features.map((f) => {
      const p = f.properties, id = String(p.tid ?? p.hex ?? "");
      return { f, p, id, xy: rzut(f.geometry.coordinates), r: promien, sam: !!id && id === wybrany };
    }).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const odl = (a, b) => Math.hypot(a.xy[0] - b.xy[0], a.xy[1] - b.xy[1]);
    const zbior = [];
    // co wolno połączyć, gdy brakuje miejsca: ten sam rodzaj po tej samej stronie granicy
    const rodzaj = (p) => [p.nm_typ, p.nm_kod || "", p.nm_pl ? 1 : 0, p.foreign ? 1 : 0, String(p.nm_stany || "0")[0]].join("|");
    for (const e of el) {
      const stany = e.p.nm_stany || e.p.nm_stan;
      const klucz = [e.p.nm_typ, e.p.nm_kod || "", zDala && e.p.nm_stany ? stany.slice(0, 2) : stany, e.p.nm_pl ? 1 : 0, e.p.foreign ? 1 : 0].join("|");
      const g = grupuj && !e.sam && zbior.find((x) => x.klucz === klucz && !x.sam && odl(x.lista[0], e) < zasieg(zoom) * e.r);
      if (g) g.lista.push(e); else zbior.push({ klucz, rodzaj: rodzaj(e.p), lista: [e], sam: e.sam });
    }
    for (const g of zbior) {
      const [e] = g.lista, n = g.lista.length;
      g.r = e.r; g.waga = (g.sam ? 100 : 0) + WAGA[e.p.nm_stan] + (n > 1 ? 5 : 0);
      g.km = Math.min(...g.lista.map((x) => (liczba(x.p.dist_km) ? Number(x.p.dist_km) : 1e4)));
      g.sr = n === 1 ? e.f.geometry.coordinates : [0, 1].map((i) => g.lista.reduce((a, x) => a + x.f.geometry.coordinates[i], 0) / n);
      g.xy = n === 1 ? e.xy : rzut(g.sr);
    }
    /* Gotowy obiekt do narysowania: sam albo grupa z liczbą. */
    const narysuj = (g) => {
      const [e] = g.lista, n = g.lista.length, sr = g.sr;
      if (n === 1) return e.f;
      // przybliżenie, przy którym ktoś już odpada od grupy — tam prowadzi dotknięcie
      const rozpietosc = Math.max(...g.lista.map((x) => odl(e, x)));
      let z = zoom;
      while (z < ROZLACZ_OD && rozpietosc * 2 ** (z - zoom) < zasieg(z) * promienPrzy(z) * skala) z += 0.25;
      // grupa pokazuje tylko to, co wspólne WSZYSTKIM: stany, grot przy podobnym kierunku, „?” gdy nikt nie ma
      // kursu; wyjątek to „!” — zostaje, gdy liczy się choć jeden, bo tego nie wolno przeoczyć
      const znaki = new Set(g.lista.map((x) => x.p.nm_znak)), grot = znaki.size === 1 && znaki.has("grot");
      const kurs = grot ? wspolnyKurs(g.lista.map((x) => Number(x.p.nm_kurs) || 0)) : 0;
      const wazny = g.lista.reduce((a, x) => (WAGA[x.p.nm_stan] > WAGA[a.p.nm_stan] ? x : a), e).p;
      const wspolne = e.p.nm_stany && [0, 1, 2, 3].map((i) => (g.lista[i === 1 ? "some" : "every"]((x) => x.p.nm_stany[i] === "1") ? 1 : 0)).join("") + (grot ? "k" : "-");
      return { type: "Feature", geometry: { type: "Point", coordinates: sr }, properties: { ...e.p,
        ...(g.lista.some((x) => x.p.counted === true) ? { counted: true } : {}),
        // grupa jest tak wyraźna jak jej najświeższy meldunek
        ...(e.p.age_min !== undefined ? { age_min: Math.min(...g.lista.map((x) => Number(x.p.age_min) || 0)) } : {}),
        nm_stan: wazny.nm_stan, nm_kolor: wazny.nm_kolor, ...(wspolne ? { nm_stany: wspolne } : {}),
        tid: "grupa:" + e.id, ...(e.p.hex ? { hex: "grupa:" + e.id } : {}), age_label: "", nm_n: n, nm_zoom: Math.min(z, ROZLACZ_OD),
        nm_szer: rozpietosc * 2 ** -zoom, nm_ids: JSON.stringify(g.lista.map((x) => x.id)),
        nm_znak: kurs === null || znaki.size > 1 ? "" : e.p.nm_znak, nm_kurs: kurs || 0, nm_kat: e.p.nm_typ === "unknown" ? 0 : kurs || 0 } };
    };
    zbior.sort((a, b) => b.waga - a.waga || a.km - b.km || (a.lista[0].id < b.lista[0].id ? -1 : 1));
    const stoi = [...zajete], wynik = [];
    const dal = (x, g) => Math.hypot(x.xy[0] - g.xy[0], x.xy[1] - g.xy[1]), styka = (x, g) => dal(x, g) < 0.85 * (x.r + g.r);
    const osobne = [];
    for (const g of zbior) {
      // bez miejsca na drugą ikonę TEGO SAMEGO rodzaju: wchodzi do sąsiedniej, która stoi dalej w swoim miejscu
      const u = g.sam || !grupuj ? null : osobne.filter((x) => !x.kropka && !x.sam && x.rodzaj === g.rodzaj && styka(x, g))
        .sort((a, b) => dal(a, g) - dal(b, g))[0];
      if (u) { u.lista.push(...g.lista); continue; }
      osobne.push(g);
      g.kropka = !g.sam && stoi.some((x) => styka(x, g));
      if (!g.kropka) stoi.push(g);
    }
    /* Kropki i liczby bez ikony nie mogą się nakładać na siebie ani na liczbę sąsiedniej ikony (user
       21.12.2026: przy oddaleniu „+2” wchodziło pod „2”). Zajęte prostokąty na ekranie: [x, y, pół szer., pół wys.]. */
    const bok = promien / 0.55, cyfr = (g) => String(g.lista.length).length, pola = [];
    const zaslania = (p) => pola.reduce((a, q) => a + Math.max(0, p[2] + q[2] - Math.abs(p[0] - q[0])) * Math.max(0, p[3] + q[3] - Math.abs(p[1] - q[1])), 0);
    for (const g of osobne) if (!g.kropka && g.lista.length > 1) pola.push([g.xy[0] + 0.4 * bok, g.xy[1] - 0.4 * bok, 8 + 3.5 * (cyfr(g) - 1), 9]);
    for (const g of osobne) {
      const out = narysuj(g);
      if (g.kropka) {
        // dwa obiekty w TYM SAMYM miejscu (np. środek miasta): kropka na środku zasłaniałaby ikonę,
        // więc staje przy jej brzegu — wciąż w obrębie tej samej ikony, kolejne w kolejnych rogach
        const pod = stoi.find((x) => Math.hypot(x.xy[0] - g.xy[0], x.xy[1] - g.xy[1]) < 0.75 * x.r);
        const n = g.lista.length, pole = (i) => [g.xy[0] + ROGI[i][0], g.xy[1] + ROGI[i][1], n > 1 ? 10 + 3.5 * cyfr(g) : 6, n > 1 ? 9 : 6];
        const wybor = ROGI.map((_, i) => i).slice(pod ? Math.min((pod.rogi || 0) + 1, 3) : 0);
        // obiekty spoza Polski odsuwamy najpierw na prawo: „+8” znad Ukrainy nie może stanąć na Polsce
        if (!pod && !g.lista[0].p.nm_pl) wybor.sort((a, b) => (ROGI[a][0] < 0) - (ROGI[b][0] < 0));
        const rog = wybor.find((i) => !zaslania(pole(i))) ?? wybor.reduce((a, i) => (zaslania(pole(i)) < zaslania(pole(a)) ? i : a));
        if (pod) pod.rogi = Math.max(pod.rogi || 0, Math.min(rog, 3));
        pola.push(pole(rog));
        wynik.push({ ...out, properties: { ...out.properties, nm_kropka: true, nm_kat: 0, ...(rog ? { nm_rog: rog } : {}) } });
      }
      else wynik.push(out);
    }
    return { features: wynik, zajete: stoi.map(({ xy, r, rogi }) => ({ xy, r, ...(rogi ? { rogi } : {}) })) };
  }

  /* Grupowanie wyłączone (21.12.2026, uwagi czytelników i pomysł usera): każdy obiekt ma własną ikonę, bez
     kropek i liczb, zawsze w PEŁNYM rozmiarze — takim jak przy grupowaniu — i ikony mogą na siebie zachodzić.
     Do 26.12.2026 przy ciasnocie wszystkie malały do 62% (najwyżej 15 px), co dawało rozmiar niemonotoniczny
     z przybliżeniem: z daleka tłok zlewał się w jeden punkt i wracał pełny rozmiar, a w średnim przybliżeniu
     drony były mniejsze niż z daleka (zrzuty usera 25.12, trzy obiekty pod Zaporożem). User 26.12: unikanie
     nakładania to zadanie trybu „grupuj”, który je spełnia — tu rozmiar ma być pełny, nakładanie dozwolone.
     Żaden obiekt nie jest przesuwany; tylko zgłoszone w tym samym punkcie stoją obok siebie w pierścieniu. */
  /* Miejsce n-tego obiektu z tego samego punktu: środek, potem kolejne pierścienie po 6, 12, 18… */
  function wPierscieniu(n) {
    let m = 0;
    while (n > 3 * m * (m + 1)) m++;
    const kat = m ? (n - 3 * m * (m - 1) - 1) / (6 * m) * 2 * Math.PI : 0;
    return { m, dx: m * Math.cos(kat), dy: m * Math.sin(kat) };
  }
  function oPiksele([lon, lat], dx, dy, w) {          // przesunięcie o (dx, dy) px ekranu, także na obróconej mapie
    const st = 360 / (512 * 2 ** w.zoom), b = (w.bearing || 0) * Math.PI / 180;
    return [lon + (dx * Math.cos(b) - dy * Math.sin(b)) * st,
      lat - (dx * Math.sin(b) + dy * Math.cos(b)) * st * Math.cos(lat * Math.PI / 180)];
  }
  const TEN_SAM_PUNKT_KM = 0.3;                         // jak tolerancja punktu katalogowego na serwerze
  function ulozOsobno(features, w) {
    const { zoom, skala = 1 } = w, rzut = rzutowanie(w), r = promienPrzy(zoom) * skala, krok = 2 * r;
    const el = features.map((f) => ({ f, id: String(f.properties.tid ?? f.properties.hex ?? ""), xy: rzut(f.geometry.coordinates) }))
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));   // układ nie zależy od kolejności danych
    /* „Ten sam punkt” = łańcuch obiektów najwyżej TEN_SAM_PUNKT_KM od siebie W TERENIE (29.12.2026, zgłoszenie
       usera). Do 29.12 próg był 3 px na ekranie, więc zależał od przybliżenia: z daleka 3 px to ponad 100 km,
       obiekty z różnych miejsc lądowały we wspólnym pierścieniu daleko od siebie (także poza Ukrainą), a przy
       przybliżaniu wypadały z niego i skakały na swoje miejsce — wyglądało to jak szybki ruch (pomiar 29.12:
       przeskoki 12–58 px przy oddaleniu). Teraz przynależność nie zmienia się z przybliżeniem; obiekty z różnych
       miejsc zawsze stoją dokładnie w swoim miejscu i mogą na siebie zachodzić (decyzja usera 26.12.2026).
       Cały łańcuch to jedna grupa (od 26.12.2026), a pierścień stoi wokół jej pierwszego obiektu. */
    const grupy = [], kmLon = (lat) => 111.32 * Math.cos(lat * Math.PI / 180);
    const km = (a, b) => Math.hypot((a.f.geometry.coordinates[0] - b.f.geometry.coordinates[0]) * kmLon(a.f.geometry.coordinates[1]),
      (a.f.geometry.coordinates[1] - b.f.geometry.coordinates[1]) * 110.57);
    for (const e of el) {
      const blisko = grupy.filter((g) => g.some((c) => km(c, e) <= TEN_SAM_PUNKT_KM));
      if (!blisko.length) { grupy.push([e]); continue; }
      for (const g of blisko.slice(1)) { blisko[0].push(...g); grupy.splice(grupy.indexOf(g), 1); }
      blisko[0].push(e);
    }
    const miejsce = new Map();
    for (const g of grupy) {
      g.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      g.forEach((e, nr) => miejsce.set(e, { nr, kotwica: g[0].f.geometry.coordinates }));
    }
    return {
      features: el.map((e) => {
        const { nr, kotwica } = miejsce.get(e), { m, dx, dy } = wPierscieniu(nr);
        return m ? { ...e.f, geometry: { type: "Point", coordinates: oPiksele(kotwica, dx * krok, dy * krok, w) } } : e.f;
      }),
      zajete: [],
      pierscien: grupy.some((g) => g.length > 1),
    };
  }

  function kontroler(styl, atlas) {
    const kraje = styl.metadata["straznik:country-colors"];
    const kolorKraju = ["match", ["get", "iso"], ...Object.entries(kraje).flat(), "#192639"];
    const gotowe = new Set();

    /* Obrazek powstaje raz na kombinację (typ, kolor grotu, układ plakietek), nie na obiekt —
       przy fali stu dronów jest ich kilka. */
    function obraz(map, klucz, rysuj, gestosc) {
      if (!gotowe.has(klucz)) {
        if (!map.hasImage(klucz)) {
          const c = rysuj();
          map.addImage(klucz, c.getContext("2d").getImageData(0, 0, c.width, c.height), { pixelRatio: gestosc });
        }
        gotowe.add(klucz);
      }
      return klucz;
    }
    function ozdob(zrodlo, fc, historia) {
      for (const f of fc.features) {
        const s = opiszStan(f.properties, zrodlo === "adsb", historia);
        Object.assign(f.properties, { nm_typ: s.typ, nm_stan: s.stan, nm_kolor: s.kolor, nm_znak: s.znak, nm_kat: s.kat, nm_kurs: s.kurs,
          nm_stany: [s.historia, s.punkty, s.niepewny, s.stary].map(Number).join("") + (s.znak === "grot" ? "k" : "-") });
      }
    }
    /* Nazwy obrazków dla gotowego układu: sylwetka, grot i plakietki przy D kraju albo regionu. */
    function ubierz(map, f, D, zoom) {
      const p = f.properties, kolor = KOLOR[p.nm_kolor];
      // grupa, na którą brakuje miejsca (obok stoi inny rodzaj albo zaznaczony obiekt): sama liczba w jej
      // prawdziwym położeniu, z plusem — bez niego wyglądała jak licznik sąsiedniej ikony
      if (p.nm_kropka && p.nm_n) {
        const t = "+" + p.nm_n, el = { co: "liczba", x: 0, y: 0, w: 16 + (t.length - 1) * 7, h: 16, tekst: t };
        return { ...f, properties: { ...p, nm_ikona: obraz(map, "nm|sama|" + t, () => obrazPlakietek([el]), GESTOSC) } };
      }
      if (p.nm_kropka) return { ...f, properties: { ...p, nm_ikona: obraz(map, "nm|kropka|" + p.nm_kolor, () => obrazKropki(kolor), 3) } };
      const [, pkt, niep, st] = p.nm_stany, sk = p.nm_sk || 1;
      // nm_sk < 1 dziś nie występuje (od 26.12.2026 ikony bez grupowania mają pełny rozmiar); zostaje jako zabezpieczenie
      const tlo = zoom >= ZNACZKI_OD && D * sk >= (grupuj ? SZCZEGOLY_OD : SZCZEGOLY_MALE_OD) && D >= SZCZEGOLY_OD ? D_REGION : D_KRAJ;
      const { lista, R } = ulozPlakietki({ punkty: pkt === "1", niepewny: niep === "1", stary: st === "1", liczba: p.nm_n, znak: p.nm_znak }, tlo,
        { ciasny: tlo === D_KRAJ });
      const x = { nm_ikona: obraz(map, "nm|" + p.nm_typ, () => obrazSylwetki(atlas, p.nm_typ), 4), nm_b: D_REGION / tlo / Math.sqrt(sk) };
      if (p.nm_znak === "grot") x.nm_grot = obraz(map, ["nm|grot", p.nm_kolor, R].join("|"), () => obrazGrotu(kolor, R), GESTOSC);
      if (lista.length) x.nm_plak = obraz(map, ["nm|plak", tlo, ...lista.map((q) => q.co + (q.tekst || ""))].join("|"), () => obrazPlakietek(lista), GESTOSC);
      return { ...f, properties: { ...p, ...x } };
    }

    /* Układ znaczników dla bieżącego przybliżenia. Surowe dane zostają w `surowe`, żeby po
       przybliżeniu lub obrocie ułożyć je od nowa bez czekania na następny stan z serwera. */
    const surowe = new Map(), zajete = new Map(), pierscienie = new Map();
    let wybrany = null, grupuj = false, widok = "";   // domyślnie bez grupowania (decyzja usera 21.12.2026)
    try { grupuj = localStorage.getItem("straznik_grupy_nm") === "1"; } catch {}
    /* Krok przeliczania układu: 0,25 przybliżenia, a gdy na mapie stoi pierścień (kilka obiektów w jednym punkcie)
       — 0,05 (29.12.2026, zgłoszenie usera). Pierścień jest przesunięciem w terenie liczonym dla jednego
       przybliżenia, więc między przeliczeniami rozjeżdżał się albo ściskał względem ikon: przy 10 dronach
       w Kowlu przeskok 9–14 px co ćwierć stopnia. Przy 0,05 — około 2–3 px; bez pierścieni nic nie zależy
       od przybliżenia i zostaje rzadszy krok, żeby nie obciążać telefonu. */
    let saPierscienie = false;
    const krokZoomu = () => (saPierscienie && !grupuj ? 20 : 4);
    const stanWidoku = (map) => ({ zoom: Math.floor(map.getZoom() * krokZoomu()) / krokZoomu(), bearing: Math.round(map.getBearing() / 15) * 15,
      pitch: Math.round(map.getPitch() / 10) * 10 });
    function uloz(map, zrodlo, fc, historia) {
      surowe.set(zrodlo, fc);
      ozdob(zrodlo, fc, historia);
      const w = stanWidoku(map), skala = zrodlo === "adsb" ? skalaSamolotu(w.zoom) : 1;
      let features = fc.features;
      if (grupuj && w.zoom >= ROZLACZ_OD) zajete.delete(zrodlo);
      else {
        const u = (grupuj ? ulozZnaczniki : ulozOsobno)(features, { ...w, grupuj, wybrany, skala, zajete: zrodlo === "adsb" ? zajete.get("threats") : [] });
        zajete.set(zrodlo, u.zajete);
        if (!grupuj) pierscienie.set(zrodlo, !!u.pierscien);
        saPierscienie = [...pierscienie.values()].some(Boolean);
        features = u.features;
      }
      return { type: "FeatureCollection", features: features.map((f) => ubierz(map, f, bokPrzy(w.zoom) * skala, w.zoom)) };
    }
    const obrazSladu = (map, p) => { const typ = ikonaTypu(p, false);
      return obraz(map, "nm|slad|" + typ, () => { const c = plotno(148); rysujWyblakla(c.getContext("2d"), atlas, typ, 74, 74, 128); return c; }, 4); };
    const obrazOka = (map) => obraz(map, "nm|oko", () => { const n = 2 * (OKO.r + 2) * 4, c = plotno(n); rysujOko(c.getContext("2d"), n / 2, n / 2, 4); return c; }, 4);
    // blade ikony (ostatni meldunek, zapas) mają ten sam rozmiar co reszta mapy: cecha `sk` = skalaIkon();
    // od 26.12.2026 reszta mapy ma zawsze pełny rozmiar, więc i one
    const skalaIkon = () => 1;
    const ukladSladu = { "icon-size": wgRozmiaru((d) => ["*", d / D_REGION, ["coalesce", ["get", "sk"], 1]]),
      "text-offset": wgRozmiaru((d) => ["literal", [0, ((OKO.y + OKO.r) * d / D_REGION + 2) / 12]]) };
    // przesunięcie ikony MapLibre mnoży przez icon-size, więc oko trzyma się rogu przy każdym przybliżeniu
    const ukladOka = { "icon-image": ["get", "oko"], "icon-size": ukladSladu["icon-size"], "icon-offset": [OKO.x, OKO.y],
      "icon-rotation-alignment": "viewport", "icon-pitch-alignment": "viewport", "icon-allow-overlap": true, "icon-ignore-placement": true };
    let przelicz = () => {};
    function pilnujWidoku(map, ustaw) {
      przelicz = () => { for (const id of ["threats", "adsb"]) if (surowe.has(id)) ustaw(id, surowe.get(id)); };
      const sprawdz = () => {
        const w = stanWidoku(map), k = grupuj && w.zoom >= ROZLACZ_OD ? "blisko" : [w.zoom, w.bearing, w.pitch].join("|");
        if (k !== widok) { widok = k; przelicz(); }
      };
      map.on("zoom", sprawdz); map.on("moveend", sprawdz);
    }
    function zaznacz(id) {
      const n = id == null ? null : String(id);
      if (n !== wybrany) { wybrany = n; przelicz(); }
    }
    /* Dotknięcie ikony z liczbą: lista obiektów z grupy (kartę składa app.js) i przybliżenie, przy
       którym grupa rozkłada się na ok. 80% ekranu (nm_szer = promień grupy przy zoomie 0),
       najmniej tyle, żeby ktoś się oddzielił. */
    function rozdziel(map, f, zrodlo, pokaz) {
      const p = f?.properties;
      if (!(Number(p?.nm_n) > 1)) return false;
      const ids = new Set(JSON.parse(p.nm_ids)), srodek = f.geometry.coordinates;
      const czlonkowie = (surowe.get(zrodlo)?.features || []).map((x) => x.properties).filter((x) => ids.has(String(x.tid ?? x.hex ?? "")));
      pokaz(zrodlo, p, czlonkowie, () => {
        const ekran = map.getContainer(), bok = Math.min(ekran.clientWidth, ekran.clientHeight);
        const caly = Math.log2(0.4 * bok / Math.max(Number(p.nm_szer), 1e-9));
        map.easeTo({ center: srodek, zoom: Math.min(ROZLACZ_OD, Math.max(Number(p.nm_zoom), caly)) + 0.05, duration: 600 });
      });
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
        b.title = grupuj
          ? UI.t("Grupowanie włączone: te same obiekty mają jedną ikonę z liczbą. Dotknij, żeby pokazać każdy osobno", "Grouping is on: identical objects share one icon with a count. Tap to show each one separately",
            "Групування ввімкнено: однакові об'єкти мають один значок із числом. Торкніться, щоб показати кожен окремо")
          : UI.t("Każdy obiekt osobno, w pełnym rozmiarze — przy tłoku ikony mogą na siebie zachodzić. Dotknij, żeby połączyć te same obiekty w jedną ikonę z liczbą", "Each object separately, at full size — where it is crowded, icons may overlap. Tap to merge identical objects into one icon with a count",
            "Кожен об'єкт окремо, у повному розмірі — де тісно, значки можуть накладатися. Торкніться, щоб об'єднати однакові об'єкти в один значок із числом");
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
        if (e.id !== "nm-kropka" || map.hasImage(e.id)) return;
        const c = plotno(16), g = c.getContext("2d");
        g.beginPath(); g.arc(8, 8, 5.5, 0, Math.PI * 2); g.fillStyle = "#a9bace"; g.fill();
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
        const bok = (d, z) => d * (id === "adsb" ? skalaSamolotu(z) : 1) / D_REGION;
        const sk = ["coalesce", ["get", "nm_sk"], 1];
        uklad(id, "icon-size", wgRozmiaru((d, z) => ["case", ["has", "nm_kropka"], 1, ["*", bok(d, z), sk]]));
        uklad(id, "icon-offset", ["match", ["coalesce", ["get", "nm_rog"], 0], ...ROGI.slice(1).flatMap((o, i) => [i + 1, ["literal", o]]), ["literal", ROGI[0]]]);
        // grot (obraca się z kursem) i plakietki (zawsze prosto) — osobno nad sylwetką
        for (const [w, pole, obrot] of [["nm-grot-", "nm_grot", ["get", "nm_kurs"]], ["nm-plak-", "nm_plak", 0]])
          map.addLayer({ id: w + id, type: "symbol", source: id, filter: ["has", pole],
            layout: { "icon-image": ["get", pole], "icon-rotate": obrot, "icon-rotation-alignment": obrot ? "map" : "viewport",
              "icon-pitch-alignment": "viewport", "icon-allow-overlap": true, "icon-ignore-placement": true,
              "icon-size": wgRozmiaru((d, z) => ["*", bok(d, z), sk, ["coalesce", ["get", "nm_b"], 1]]) } });
        uklad(id, "icon-rotate", ["get", "nm_kat"]);
        uklad(id, "icon-pitch-alignment", "viewport");
        for (const w of ["", "nm-grot-", "nm-plak-"])
          farba(w + id, "icon-opacity", ["case", ["==", ["get", "historicalOnly"], true], 0.6, id === "threats" ? KRYCIE : 1]);
      }
      // gdy ikony na siebie zachodzą: liczone do punktów na wierzchu, stare pod spodem
      // kropka na samym wierzchu, inaczej ikona, której ustępuje, całkiem by ją zakryła
      uklad("adsb", "symbol-sort-key", ["case", ["has", "nm_kropka"], 3, 1]);
      uklad("threats", "symbol-sort-key", ["case", ["has", "nm_kropka"], 3, ["==", ["get", "counted"], true], 2,
        [">=", ["coalesce", ["get", "age_min"], 0], STARY_OD_MIN], 0, 1]);
      const promien = (plus, skala = () => 1, min = 0) => wgRozmiaru((d, z) => Math.max(min, 0.55 * d * skala(z) + plus));
      for (const id of ["threats-glow", "threats-pulse", "threats-sel", "adsb-sel", "adsb-foreign"]) {
        farba(id, "circle-pitch-alignment", "viewport"); farba(id, "circle-pitch-scale", "viewport");
      }
      // puls „!” (app.js, pulsWykrzyknika): czerwona poświata między sylwetką a plakietką. Obrazek, nie krąg:
      // przesunięcie kręgu jest wspólne dla warstwy, a zmniejszona ikona ma „!” bliżej środka
      if (map.getLayer("threats-pulse")) uklad("threats-pulse", "visibility", "none");
      if (map.getLayer("nm-plak-threats")) {
        obraz(map, "nm|puls", () => {
          const n = 128, c = plotno(n), g = c.getContext("2d"), s = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
          s.addColorStop(0, "rgba(255,77,94,1)"); s.addColorStop(0.55, "rgba(255,77,94,0.8)"); s.addColorStop(1, "rgba(255,77,94,0)");
          g.fillStyle = s; g.fillRect(0, 0, n, n);
          return c;
        }, 4);
        map.addLayer({ id: "nm-puls", type: "symbol", source: "threats", filter: ["all", ["==", ["get", "counted"], true], ["!", ["has", "nm_kropka"]]],
          layout: { "icon-image": "nm|puls", "icon-offset": [12, 12], "icon-rotation-alignment": "viewport", "icon-pitch-alignment": "viewport",
            "icon-allow-overlap": true, "icon-ignore-placement": true, "icon-size": wgRozmiaru((d) => ["*", d / D_REGION, ["coalesce", ["get", "nm_sk"], 1]]) },
          paint: { "icon-opacity": 0 } }, "nm-plak-threats");
      }
      // poświata zostaje jako niewidoczne, większe pole dotyku
      if (map.getLayer("threats-glow")) map.setFilter("threats-glow", ["!", ["has", "nm_rog"]]);
      farba("threats-glow", "circle-radius", promien(2, undefined, 16));
      farba("threats-glow", "circle-opacity", 0); farba("threats-glow", "circle-stroke-opacity", 0);
      farba("threats-sel", "circle-radius", promien(5)); farba("adsb-sel", "circle-radius", promien(5, skalaSamolotu));
      farba("adsb-foreign", "circle-radius", promien(3, skalaSamolotu));
      farba("uncertainty-line", "line-color", ["case", ["==", ["get", "apx"], true], KOLOR.niepewny, ["get", "color"]]);

      for (const id of ["threats-age", "threats-dist"]) {
        uklad(id, "text-offset", wgRozmiaru((d) => ["literal", [0, (0.6 * d + 3) / 11]]));
        farba(id, "text-color", "#e6eefb"); farba(id, "text-halo-width", 2);
        farba(id, "text-opacity", 1);
      }
      if (map.getLayer("threats-age")) {
        map.setLayerZoomRange("threats-age", PODPISY_OD, 24);
        map.setFilter("threats-age", ["all", map.getFilter("threats-age"), ["!", ["has", "nm_kropka"]], ["!", ["has", "nm_n"]]]);
      }
    }

    /* Znaczenie znaków — jedno źródło tekstów dla karty obiektu i legendy. */
    const ZNAKI = {
      swiezy: [["Świeży meldunek", "Recent report", "Свіже повідомлення"], ["turkusowy grot wskazuje kierunek lotu", "the turquoise arrowhead shows the direction of flight", "бірюзова стрілка показує напрямок польоту"]],
      punkty: [["Liczy się do punktów", "Counts towards the score", "Враховується в балах"],
        ["obiekt wpływa na punktację; to nie jest osobny alarm", "this object affects the score; it is not an alert by itself", "об'єкт впливає на бали; це не окрема тривога"]],
      niepewny: [["Pozycja niepewna", "Uncertain position", "Непевна позиція"],
        ["miejsce na mapie jest przybliżone; karta podaje, jak daleko od niego obiekt może być. Obiekt liczy się słabiej",
          "the place on the map is approximate; the card says how far from it the object might be. It counts less",
          "місце на мапі приблизне; у картці вказано, як далеко від нього може бути об'єкт. Він важить менше"]],
      stary: [["Starszy meldunek", "Older report", "Давніше повідомлення"], ["od 10 minut; ikona blednie, a od 20 minut jeszcze bardziej. Przy niepewnej pozycji zamiast zegara jest ≈", "10 minutes or more; the icon fades, and from 20 minutes even more. If the position is uncertain, ≈ replaces the clock", "від 10 хвилин; значок блідне, а від 20 хвилин ще більше. Якщо позиція непевна, замість годинника є ≈"]],
      historia: [["Podgląd historii", "History view", "Перегляд історії"], ["fioletowy grot; pozostałe znaki bez zmian", "purple arrowhead; other marks stay the same", "фіолетова стрілка; решта позначок без змін"]],
      grot: [["Kurs znany", "Known heading", "Курс відомий"],
        ["grot przy ikonie pokazuje kierunek lotu", "the arrowhead next to the icon shows the direction of flight", "стрілка біля значка показує напрямок польоту"]],
      pytajnik: [["Kurs nieznany", "Unknown heading", "Курс невідомий"],
        ["źródło nie podało, dokąd obiekt leci; ułożenie ikony nic nie znaczy", "the source did not say where the object is heading; the way the icon points means nothing",
          "джерело не повідомило, куди летить об'єкт; положення значка нічого не означає"]],
      nieznany: [["Nieznany rodzaj obiektu", "Unknown object type", "Невідомий тип об'єкта"],
        ["źródło nie podało, co to jest", "the source did not say what it is", "джерело не повідомило, що це"]],
      liczba: [["Grupa", "Group", "Група"],
        ["przy włączonym „grupuj”: tyle obiektów tego samego rodzaju; dotknij, żeby zobaczyć listę i je rozdzielić. „!” przy grupie: liczy się co najmniej jeden z nich. Liczba z plusem, np. +2, to osobna grupa, na którą z daleka brakuje miejsca",
          "with “group” on: that many objects of the same type; tap to see the list and split them. “!” on a group: at least one of them counts. A number with a plus, e.g. +2, is a separate group with no room at this zoom",
          "коли ввімкнено «групи»: стільки об'єктів одного типу; торкніться, щоб побачити список і розділити їх. «!» біля групи: враховується щонайменше один із них. Число з плюсом, напр. +2, — це окрема група, якій здалеку бракує місця"]],
      kropka: [["Kropka przy ikonie", "Dot next to an icon", "Крапка біля значка"],
        ["przy włączonym „grupuj”: osobny obiekt, na który z daleka brakuje miejsca — przybliż albo dotknij kropki", "with “group” on: a separate object with no room at this zoom — zoom in or tap the dot",
          "коли ввімкнено «групи»: окремий об'єкт, якому здалеку бракує місця — наблизьте або торкніться крапки"]],
      slad: [["Ostatni meldunek", "Last report", "Останнє повідомлення"],
        ["blada ikona z przekreślonym okiem: obiekt tu był, ale źródło już go nie podaje; pod spodem godzina. Tylko do 100 km od granicy Polski, przez 10 minut, bez wpływu na punkty",
          "a pale icon with a crossed-out eye: the object was here, but the source no longer reports it; the time is below. Only within 100 km of the Polish border, for 10 minutes, with no effect on the score",
          "бліда іконка з перекресленим оком: об'єкт був тут, але джерело вже про нього не повідомляє; під ним час. Лише до 100 км від кордону Польщі, протягом 10 хвилин, без впливу на бали"]],
      samolotNiepewny: [["Pozycja niepewna", "Uncertain position", "Непевна позиція"],
        ["sygnał położenia samolotu jest niewiarygodny, np. zakłócony", "the aircraft's position signal is unreliable, e.g. jammed",
          "сигнал положення літака ненадійний, напр. заглушений"]],
    };
    const opisZnaku = (id, UI) => ZNAKI[id].map((t) => UI.t(...t));
    const zDaleka = (UI) => UI.t("W widoku kraju widać tylko „!”, liczbę i grot. Przybliż, żeby zobaczyć pozostałe znaki.",
      "The country view shows only “!”, the number and the arrowhead. Zoom in to see the other marks.",
      "На мапі всієї країни видно лише «!», число та стрілку. Наблизьте, щоб побачити решту позначок.");
    /* Rysunki do kart i list: dokładnie ten sam kod, który rysuje mapę. */
    const rysunki = new Map();
    const zPamieci = (k, rysuj) => { if (!rysunki.has(k)) rysunki.set(k, rysuj().toDataURL("image/png")); return rysunki.get(k); };
    const samZnak = (id) => rysujSamZnak(atlas, id);
    const znakURL = (id) => zPamieci("znak|" + id, () => samZnak(id));
    const stanyObiektu = (s) => [s.punkty && "punkty", s.niepewny && "niepewny", s.stary && !s.niepewny && "stary"].filter(Boolean);
    /* Karta obiektu: jego znacznik, każdy znak, który teraz ma, a potem kropka i grupa. */
    function znakiKarty(p, samolot, historia, UI) {
      const s = opiszStan(p, samolot, historia);
      const wiersz = (src, [nazwa, opis]) => `<div class="nm-znak"><img alt="" width="64" height="64" src="${src}"><span><b>${nazwa}</b><small>${opis}</small></span></div>`;
      const znaki = [...(p.znikl ? ["slad"] : []), ...stanyObiektu(s)], kurs = s.znak === "pytajnik" ? "pytajnik" : s.typ === "unknown" ? "nieznany" : "";
      const ten = zPamieci(JSON.stringify(s), () => rysujZnacznik(atlas, s));
      return `<section class="nm-znaki"><h4>${UI.t("Co znaczą znaki na mapie", "What the map marks mean", "Що означають позначки на мапі")}</h4>${
        wiersz(ten, [UI.t("Ten obiekt na mapie", "This object on the map", "Цей об'єкт на мапі"),
          znaki.length || kurs ? UI.t("jego znaki są wyjaśnione niżej", "its marks are explained below", "його позначки пояснено нижче") : opisZnaku(s.historia ? "historia" : "swiezy", UI).join(" — ")])}${
        znaki.map((id) => wiersz(znakURL(id), opisZnaku(id === "niepewny" && samolot ? "samolotNiepewny" : id, UI))).join("")}${
        kurs ? wiersz(znakURL(kurs), opisZnaku(kurs, UI)) : ""}${grupuj ? wiersz(znakURL("kropka"), opisZnaku("kropka", UI)) + wiersz(znakURL("liczba"), opisZnaku("liczba", UI)) : ""
        }<button type="button" class="chip nm-do-legendy">${UI.t("Wszystkie oznaczenia", "All map marks", "Усі позначки")}</button></section>`;
    }
    /* Karta grupy: stany wspólne wszystkim w nagłówku, a przy wierszu tylko to, co wyróżnia obiekt. */
    function stanyGrupy(obiekty, samolot, historia, UI) {
      const l = obiekty.map((p) => { const s = opiszStan(p, samolot, historia); return [...stanyObiektu(s), ...(s.znak === "pytajnik" ? ["pytajnik"] : [])]; });
      const wspolne = (l[0] || []).filter((id) => l.every((x) => x.includes(id)));
      const licza = l.filter((x) => x.includes("punkty")).length;   // „!” na ikonie grupy: ile z nich się liczy
      const czesc = licza && licza < l.length ? `<span class="nm-cecha"><img alt="" width="64" height="64" src="${znakURL("punkty")}">${opisZnaku("punkty", UI)[0]}: ${licza} ${UI.t("z", "of", "з")} ${l.length}</span>` : "";
      return { naglowek: czesc + wspolne.map((id) => `<span class="nm-cecha"><img alt="" width="64" height="64" src="${znakURL(id)}">${opisZnaku(id, UI)[0]}</span>`).join(""),
        wiersze: l.map((x) => x.filter((id) => !wspolne.includes(id)).map((id) => `<img alt="${opisZnaku(id, UI)[0]}" title="${opisZnaku(id, UI)[0]}" width="64" height="64" src="${znakURL(id)}">`).join("")) };
    }
    const kursNieznany = (p, samolot, historia) => opiszStan(p, samolot, historia).znak === "pytajnik";
    const wierszKursu = (UI) => `<span class="nm-cicho nm-kurs"><img alt="" width="64" height="64" src="${znakURL("pytajnik")}">${UI.t("kurs nieznany", "unknown heading", "курс невідомий")}</span>`;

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
      // (w trybie dla daltonistów app.js zdążył już wpisać kolory klasyczne z palety trybu)
      for (const [dawny, lvl] of [["#ffb020", "elevated"], ["#ff4d5e", "high"], [DK?.zolty, "elevated"], [DK?.czerwony, "high"]])
        if (dawny) progi?.querySelector(`.sq[style*="${dawny}" i]`)?.style.setProperty("--c", bryly[lvl]);
      // spokojne województwo ma na nowej mapie jaśniejszy granat niż dotąd
      document.querySelector("details[data-legenda=regiony] .sq")?.style.setProperty("--c", "#35578f");
      const puls = document.querySelector(".lg-row .pulse-ic")?.closest(".lg-row");
      if (puls) {
        puls.before(
          wiersz(wzor, UI.t("Świeży meldunek", "Fresh report", "Свіже повідомлення")),
          wiersz({ ...wzor, stan: "punkty" }, UI.t("Liczy się do punktów", "Counts towards the score", "Враховується в балах"),
            opisZnaku("punkty", UI)[1]),
          wiersz({ ...wzor, stan: "stary" }, UI.t("Starszy meldunek", "Older report", "Давніше повідомлення"),
            UI.t(`od ${STARY_OD_MIN} minut`, `${STARY_OD_MIN} minutes or more`, `від ${STARY_OD_MIN} хвилин`)),
          wiersz({ ...wzor, stan: "historia" }, UI.t("Podgląd historii", "History view", "Перегляд історії")),
          wiersz({ ...wzor, kropka: true }, UI.t("Kropka przy ikonie", "Dot next to an icon", "Крапка біля значка"),
            UI.t("przy włączonym „grupuj”: osobny obiekt, na który z daleka brakuje miejsca — przybliż", "with “group” on: a separate object with no room at this zoom — zoom in",
              "коли ввімкнено «групи»: окремий об'єкт, якому здалеку бракує місця — наблизьте")),
          wiersz({ ...wzor, znak: "", liczba: 3 }, UI.t("Ikona z liczbą", "Icon with a number", "Значок із числом"),
            UI.t("przy włączonym „grupuj”: tyle takich samych obiektów; dotknij, żeby rozdzielić", "with “group” on: that many identical objects; tap to split them",
              "коли ввімкнено «групи»: стільки однакових об'єктів; торкніться, щоб розділити")));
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
    return { styl, skalaIkon, obrazSladu, obrazOka, ukladSladu, ukladOka, znacznik, ikonaURL, kodyKlasy, kodyModelu, adresKarty, adresPliku: adres, przygotuj, uloz, pilnujWidoku, zaznacz, rozdziel, przyciskGrup, zainstaluj, legenda, ikonyLicznika, malaIkona, ilustracja, malaKarta, bokPrzy, opisZnaku, samZnak, zDaleka, stanyGrupy, znakiKarty, kursNieznany, wierszKursu, kartaSamolotu, klasaSamolotu, opiszStan, promienPrzy };
  }

  /* Zestaw ikon wybrany w Menu → „Ikony obiektów” (ikony-zestawy.js, 1.8.24). Ten sam układ pól co
     ikony.webp. Gdy wybranego zestawu nie da się złożyć w 3 s — obecne ikony, nigdy brak mapy. */
  async function atlasIkon() {
    const z = host.IkonyZestawy;
    if (z && z.rysowany(z.wybor())) {
      try {
        const czas = new Promise((_, zle) => setTimeout(() => zle(new Error("zestaw ikon: przekroczony czas")), 3000));
        const a = await Promise.race([z.atlas(z.wybor()), czas]);
        if (a) return a;
      } catch (e) { console.warn("wybrany zestaw ikon niedostępny, zostają obecne:", e); }
    }
    return obrazek("ikony.webp");
  }
  /* Podgląd w oknie wyboru: sama sylwetka z tym samym obrysem co na mapie. */
  function podgladIkon(atlas, typ) {
    const c = plotno(96); rysujIkone(c.getContext("2d"), atlas, typ, 48, 48, 84); return c;
  }

  async function wczytaj() {
    if (!wlaczona) return null;
    try {
      const limit = new Promise((_, zle) => setTimeout(() => zle(new Error("przekroczony czas wczytywania")), 6000));
      const styl = fetch(adres("styl.json")).then((r) => { if (!r.ok) throw new Error("styl HTTP " + r.status); return r.json(); });
      const [s, atlas] = await Promise.race([Promise.all([styl, atlasIkon()]), limit]);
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
  host.NowaMapa = { wlaczona, wczytaj, podgladIkon, adresIkon: adres("ikony.webp"), opiszStan, ulozPlakietki, wspolnyKurs, kartaSamolotu, klasaSamolotu, bokPrzy, promienPrzy, ulozZnaczniki, ulozOsobno };
})(window);
