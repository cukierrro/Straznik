/* GROTA — prototyp interfejsu. Dane i ranking: grota-core.js. */
(function () {
  "use strict";
  const C = window.GrotaCore;
  const P = window.GrotaPoradnik;
  /* W Strażniku Grota jest modułem (grota/widok.js): pliki leżą w katalogu grota/, a historię przeglądarki
     i przycisk „wstecz” obsługuje Strażnik. Samodzielnie (podgląd, testowe APK) obie wartości są puste. */
  const BAZA = window.GROTA_BAZA || "";
  const MODUL = !!window.GROTA_MODUL;
  const NA_IOS = (() => { try { return window.Capacitor?.getPlatform?.() === "ios"; } catch { return false; } })();
  const I = window.GrotaIcons.icon;
  // Tłumaczenia (jezyk.js): T(polski tekst, zmienne), TN(liczba, formy liczby mnogiej po polsku)
  const J = window.GrotaJezyk, T = J.t, TN = J.tn;
  const PLACES_KEY = "grota_miejsca", MODE_KEY = "grota_srodek", PREP_KEY = "grota_przygotuj", THEME_KEY = "grota_mapa", INFO_KEY = "grota_info_schrony", CEL_KEY = "grota_cel", FILTER_KEY = "grota_filtr2", LIVE_FILTER_KEY = "grota_filtr_teraz2", PICK_FILTER_KEY = "grota_filtr_miejsca2";

  // Wygląd rodzajów miejsc (etykiety są w poradnik.js). Kolory rozróżnialne także przy daltonizmie czerwono-zielonym.
  const KIND_LOOK = {
    dom: { icon: "house", color: "#2563eb" },
    praca: { icon: "briefcase-business", color: "#b45309" },
    szkola: { icon: "school", color: "#7c3aed" },
    przedszkole: { icon: "baby", color: "#db2777" },
    bliscy: { icon: "house-heart", color: "#0f766e" },
    dzialka: { icon: "trees", color: "#4d7c0f" },
    inne: { icon: "map-pin", color: "#475569" },
  };
  const kindLook = (k) => KIND_LOOK[k] || KIND_LOOK.inne;
  const kindBadge = (k, cls = "") => `<span class="kind-ic ${cls}" style="background:${kindLook(k).color}">${I(kindLook(k).icon)}</span>`;

  // Podkład OpenFreeMap: jasny czytelniejszy w dzień i na słabszym ekranie, ciemny zostaje do wyboru.
  const MAP_STYLES = { jasna: "https://tiles.openfreemap.org/styles/liberty", ciemna: "https://tiles.openfreemap.org/styles/dark" };

  /* Bez internetu podkład OpenFreeMap się nie wczyta (Poradnik s. 16: sieć i GPS mogą nie działać).
     Wtedy prosty podkład z plików w aplikacji — granice województw i sąsiednich krajów. Punkty, zapisane
     miejsca, nagrane trasy, lista i zasady działają dalej; nie działają: wyszukiwarka adresów GUGiK
     (zostaje spis miejscowości), wstępna trasa i zdjęcia z góry. */
  const OFFLINE_STYLE = {
    version: 8, name: "grota-offline",
    sources: {
      kraje: { type: "geojson", data: BAZA + "data/granice/kraje-v2.geojson", attribution: "Natural Earth" },
      woj: { type: "geojson", data: BAZA + "data/granice/wojewodztwa.geojson", attribution: "© OpenStreetMap" },
    },
    layers: [
      { id: "tlo", type: "background", paint: { "background-color": "#d9e3ea" } },
      { id: "kraje", type: "fill", source: "kraje", paint: { "fill-color": "#ece9e2", "fill-outline-color": "#a3adb8" } },
      { id: "woj-fill", type: "fill", source: "woj", paint: { "fill-color": "#f6f4ee" } },
      { id: "woj-line", type: "line", source: "woj", paint: { "line-color": "#8a95a1", "line-width": ["interpolate", ["linear"], ["zoom"], 5, 0.6, 10, 1.6] } },
    ],
  };
  const panel = document.getElementById("g-panel");
  const root = document.getElementById("grota");
  // panel mapy na telefonie (ustawArkusz) — tu, bo pierwsze render() przychodzi, zanim wykonanie dojdzie do jego kodu
  const POZIOMY = ["niski", "sredni", "wysoki"];
  const NAZWA_POZIOMU = { niski: "niski", sredni: "średni", wysoki: "wysoki" };
  let uchwyt = null, arkuszResize = 0, gest = null;
  let zaznaczenie = ["==", ["get", "id"], ""];     // filtr zaznaczonego punktu (ustawZaznaczenie)
  // TERAZ na telefonie (MIX B+C, etap 3): mapa jako karta w treści — między dwiema częściami panelu
  const MAPA_W_TRESCI = "<!--g-mapa-->";
  const mapWrap = document.getElementById("g-map").parentNode;
  const telefonMq = window.matchMedia ? window.matchMedia("(max-width: 760px)") : null;
  let czescA = null, czescB = null;
  const liveBox = document.getElementById("g-live");

  /* Komunikat dla czytnika ekranu. Kiedyś `aria-live` wisiało na całym panelu, a render() podmienia
     jego wnętrze w całości — czytnik czytał więc cały ekran po każdym filtrze i po każdym kawałku mapy.
     Teraz mówimy tylko to, co naprawdę trzeba usłyszeć. */
  function powiedz(tekst) {
    if (!liveBox || !tekst) return;
    if (liveBox.textContent === tekst) liveBox.textContent = "";   // ten sam tekst drugi raz czytnik pominie
    liveBox.textContent = tekst;
  }

  /* ---------- pytania i komunikaty bez natywnego alert()/confirm() ----------
     Systemowe okno zatrzymuje cały WebView: przy alarmie zasłania ekran Strażnika, który leży nad Grotą,
     i nie da się go ani przewinąć, ani przeczytać czytnikiem razem z resztą panelu. Zamiast tego karta
     na górze panelu — zwykły HTML, więc alarm Strażnika nadal jest na wierzchu. */
  let pytanieAkcja = null;
  function zapytaj({ tekst, tak, nie, grozne = false, akcja }) {
    S.pytanie = { tekst, tak: tak || "Tak", nie: nie || "Anuluj", grozne };
    pytanieAkcja = typeof akcja === "function" ? akcja : null;
    render();
    panel.scrollTop = 0;
    powiedz(T(tekst));
    // fokus na wyjściu, nie na akcji — przy usuwaniu „Anuluj” ma być pod palcem i pod Enterem
    panel.querySelector('[data-act="pytanie-nie"]')?.focus({ preventScroll: true });
  }
  function komunikat(tekst) {
    S.komunikat = tekst;
    render();
    panel.scrollTop = 0;
    powiedz(T(tekst));
    panel.querySelector('[data-act="komunikat-ok"]')?.focus({ preventScroll: true });
  }
  /* Wyjątek silnika w zdanie, które coś mówi. „Failed to fetch” i „QuotaExceededError” to teksty
     przeglądarki: nie tłumaczą się, nie mówią, co robić, a użytkownik widział je wprost. */
  function poLudzku(e) {
    const nazwa = e && e.name ? String(e.name) : "";
    const tekst = String((e && e.message) || e || "");
    if (nazwa === "QuotaExceededError" || /quota/i.test(tekst) || /quota/i.test(nazwa))
      return T("Brak miejsca na telefonie — zwolnij miejsce albo pobierz mniejszy obszar.");
    if (nazwa === "AbortError" || /timeout|timed out/i.test(tekst))
      return T("Serwer nie odpowiedział na czas — spróbuj ponownie.");
    if (/Failed to fetch|NetworkError|Load failed|network error/i.test(tekst))
      return T("Brak połączenia — sprawdź internet i spróbuj ponownie.");
    return T(tekst);
  }

  function kartaPytania() {
    const q = S.pytanie;
    if (!q) return "";
    return `<div class="card pytanie${q.grozne ? " grozne" : ""}" role="group" aria-label="${esc(T("Pytanie"))}">
      <p>${esc(T(q.tekst)).replace(/\n/g, "<br>")}</p>
      <div class="row">
        <button type="button" class="btn${q.grozne ? " danger-ghost" : ""}" data-act="pytanie-tak">${esc(T(q.tak))}</button>
        <button type="button" class="btn ghost" data-act="pytanie-nie">${esc(T(q.nie))}</button>
      </div></div>`;
  }
  function kartaKomunikatu() {
    if (!S.komunikat) return "";
    return `<div class="card komunikat" role="group" aria-label="${esc(T("Komunikat"))}">
      <p>${esc(T(S.komunikat)).replace(/\n/g, "<br>")}</p>
      <button type="button" class="btn" data-act="komunikat-ok">${esc(T("Rozumiem"))}</button></div>`;
  }

  /* Środki transportu, których już nie ma: „Komunikacja” (Grota nie zna rozkładów) i osobny
     „Skuter / motocykl” (ta sama trasa i ten sam czas co samochód). Telefony, które mają je
     zapisane, przechodzą tam, gdzie to ma sens — jednoślad na samochód, reszta na pieszo. */
  const STARE_TRYBY = { twowheeler: "driving", transit: "walking" };
  const trybOK = (m) => (C.MODES[m] ? m : STARE_TRYBY[m] || "walking");
  const trybNazwa = (m) => T(C.MODES[m]?.label || "");
  const trybKrotko = (m) => T((C.MODES[m]?.label || "").split(" /")[0]);

  const S = {
    points: [], byId: new Map(), meta: null,
    tab: "mapa", selectedId: null,
    mode: trybOK(readLS(MODE_KEY, "walking")),
    places: readLS(PLACES_KEY, []).map((pl) => ({ kind: "dom", spot: "", spotChecked: false, ...pl, mode: trybOK(pl.mode) })),
    prep: readLS(PREP_KEY, {}),          // { "dom:0": true, ... } — postęp list kontrolnych
    openList: null,
    pick: null,            // { purpose: "place", name } | { purpose: "live" }
    userPos: null, etaMin: null,
    alarm: null,             // stan ze Strażnika, gdy Grota działa w jego wnętrzu
    live: null, liveError: null, locating: false,
    pytanie: null, komunikat: null,   // karty zamiast systemowych confirm()/alert()
    openPlace: null,
    theme: readLS(THEME_KEY, "jasna"),
    localities: null,                    // spis miejscowości (wyszukiwanie bez GPS)
    addr: { q: "" },                     // { q, loading, items, offline, notFound }
    addrPlace: { q: "" },                // to samo dla „Dodaj miejsce”
    addrEdit: { q: "" },                 // zmiana położenia zapisanego miejsca
    addrCel: { q: "" },                  // adres umówionego miejsca spotkania
    addrSpr: { q: "" },                  // „Trasa do adresu” na ekranie Mapa (1.8.24) — sprawdzenie, nic się nie zapisuje
    spr: null, sprOpen: false, sprSzuka: false, sprBlad: null,
    addrSprZ: { q: "" },                 // „Skąd” (1.8.25) — adres, od którego szukamy najbliższych schronień
    sprKier: "dokad",                    // „dokad” = z mojej pozycji pod adres (1.8.24), „skad” = od adresu do schronień
    sprZ: null,                          // { lat, lon, label, wybrany, recznie } — nie zapisuje się, nie zmienia S.userPos
    wybraneRecznie: null,                // punkt wskazany ręcznie z „Innych opcji" — stoi wtedy pierwszy
    rysujeTrase: false,                  // ustalamy pozycję pod trasę rysowaną z karty punktu na mapie
    trasaBlad: null,
    cel: readLS(CEL_KEY, null),          // { lat, lon, label } — miejsce umówione z bliskimi, nie z bazy PSP
    celOpen: false, celWarnClosed: false, celKroki: false,
    paczka: { rodzaj: "promien", promienKm: 50, woj: "", zPunktu: "pozycja", zestaw: "trasy" },   // wybierak map offline
    pobieranie: null,        // { etap, zrobione, razem, etykieta } — bajty ze spisu paczek
    locatingPaczka: false, paczkaBlad: null,   // ustalanie pozycji na potrzeby pobrania mapy
    pobranieWynik: null,     // podsumowanie po pobraniu: ile kafelków, ile nieudanych
    zasoby: null,            // co jest w telefonie: styl, ikony, czcionki
    spis: null, spisBlad: null, spisLaduje: false,   // spis paczek map z serwera — z niego dokładne rozmiary
    stanMap: null,           // { kafelkow, paczki, miejsce } — odświeżane po zmianach
    route: null,                         // { key, id, mode, loading, coords, distM, durMin, failed, own, from }
    rec: null,                           // nagrywanie trasy: { placeId, shelterId, coords, distM, ... }
    addrOpen: false,
    posLabel: null,                      // skąd pozycja: null = GPS, inaczej tekst („Marszałkowska 100, Warszawa”)
    posSeq: 0,                           // ręczny wybór pozycji unieważnia spóźniony wynik GPS
    newName: "",
    adding: null,            // rodzaj miejsca, którego formularz dodawania jest otwarty (np. "dom")
    editPlace: null,         // id miejsca w trybie edycji danych (nazwa, położenie, rodzaj, notatka)
    savedFlash: null,        // { field, at } — „Zapisano” przy polu tekstowym
    pickFilter: { dostep: ["24h", "godziny", "na_zadanie"], grupy: null, ...readLS(PICK_FILTER_KEY, {}) },
    pickTypesOpen: false,
    // co widać na mapie (legenda = filtr); ranking „Teraz” zawsze bierze wszystkie punkty
    filter: { dostep: ["24h", "godziny", "na_zadanie"], trust: [0, 1, 2], grupy: null, ...readLS(FILTER_KEY, {}) },   // grupy: null = wszystkie
    counts: null,
    // filtr ekranu „Teraz” — osobny od mapy: tu decyduje, dokąd Grota prowadzi (np. dalej, ale całodobowo)
    liveFilter: { dostep: ["24h", "godziny", "na_zadanie"], grupy: null, ...readLS(LIVE_FILTER_KEY, {}) },
    liveNear: null,          // najbliższy sprawdzony punkt dla każdego rodzaju dostępu (przy obecnym filtrze rodzaju budynku)
    liveTypesOpen: false,
    listaOpen: false,      // lista najbliższych punktów na ekranie Mapa: dla czytnika ekranu i klawiatury
    mapToolsOpen: false,     // na ekranie Mapa filtry i ustawienia są zwinięte, żeby mapa miała 2/3 ekranu
    arkusz: null,            // ręcznie ustawiona wysokość panelu mapy na telefonie: { ktx, poziom } — tylko wygląd
    pokazMape: false,        // Miejsca / Przygotuj / Zasady na telefonie: mapa odsłonięta na chwilę (miejsce, trasa) — tylko wygląd
    dodajOtwarte: false,     // Miejsca: rozwinięty wybór rodzaju nowego miejsca
    przWidok: null,          // Przygotuj: null = przegląd, "offline" = mapy w telefonie (lista otwiera się przez S.openList)
    cofnijListe: null,       // Przygotuj: { id, prev } — ostatnie „Wyczyść zaznaczenia”, do cofnięcia
    zasadyWidok: "poradnik", // Zasady: poradnik / instrukcja / dane
    zasadyQ: "",             // Zasady: wpisane hasło (niczego nie zapisuje)
    prevTab: "mapa",
    infoSchrony: !readLS(INFO_KEY, false),   // krótka informacja na starcie: dlaczego nie ma kategorii „schron”
  };

  function readLS(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } }
  function writeLS(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // jednostki też się tłumaczą (po ukraińsku „м”, „км”, „хв”)
  const fmtDist = (m) => (m < 1000 ? T("{x} m", { x: Math.round(m) }) : T("{x} km", { x: J.ulamek(m / 1000, m < 10000 ? 1 : 0) }));
  const plural = TN;
  const estText = (min) => (min == null ? T("czas: sprawdź w Google Maps") : T("ok. {m} min (szacunek)", { m: min }));

  /* ---------- mapa ---------- */
  /* Dane map i tras pochodzą z OpenStreetMap (ODbL), więc podpis jest wymagany zawsze:
     online, z pobranej paczki i na podkładzie uproszczonym. Trasy liczone w telefonie to też
     dzieło pochodne z OSM — stąd osobna wzmianka. */
  const PODPIS_OSM = `© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>`;
  const PODPIS_MAPY = `<a href="https://openfreemap.org/" target="_blank" rel="noopener">OpenFreeMap</a> · <a href="https://openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> · ${PODPIS_OSM}`;
  const PODPIS_TRAS = () => T("trasy i punkty: {osm} · schronienia: KG PSP, CC BY 4.0", { osm: PODPIS_OSM });

  const O = window.GrotaOffline;
  O.rejestruj(maplibregl);

  /* Kafelki, ikony i czcionki idą przez własny protokół `grota://`, który najpierw zagląda do pamięci
     telefonu, a dopiero potem do sieci. Bez tego pobrane mapy byłyby tylko plikami na dysku. */
  async function stylMapy(motyw) {
    const nazwa = motyw === "ciemna" ? "ciemny" : "jasny";
    const zapamietany = await O.stylZPamieci(nazwa).catch(() => null);
    if (zapamietany) return przerobStyl(zapamietany, nazwa, true);
    if (O.udaje()) return null;
    try { return przerobStyl(await (await fetch(MAP_STYLES[motyw] || MAP_STYLES.jasna)).json(), nazwa, false); } catch { return null; }
  }

  /* Ikony i czcionki podmieniamy na własny protokół TYLKO wtedy, gdy styl pochodzi z pamięci telefonu —
     czyli gdy razem z nim pobraliśmy te pliki. Przy stylu z sieci zostają adresy OpenFreeMap: pusty sprite
     podany przez protokół zatrzymywał wczytywanie całego stylu. */
  function przerobStyl(styl, nazwa, zPamieci) {
    const s = JSON.parse(JSON.stringify(styl));
    const zr = s.sources?.openmaptiles;
    if (zr) {
      // adres kafelków z TileJSON przychodzi asynchronicznie — offline.js czeka na niego przy pierwszych kafelkach
      if (zr.tiles?.[0]) O.ustawZrodloOFM(zr.tiles[0]);
      else if (zr.url) O.ustawZrodloOFM(fetch(zr.url).then((r) => r.json()).then((tj) => tj.tiles?.[0] || null));
      // klucz z wartością undefined wywraca walidację stylu i MapLibre po cichu przerywa wczytywanie
      s.sources.openmaptiles = { type: "vector", tiles: ["grota://kafelek/{z}/{x}/{y}"], minzoom: 0, maxzoom: zr.maxzoom || 14 };
      /* Atrybucja MUSI zostać: ODbL wymaga jej wszędzie tam, gdzie pokazujemy dane OSM, także
         z paczki offline. Liberty trzyma ją w TileJSON, a my podstawiamy własną listę adresów,
         więc bez tej linijki podpis znikał razem z przejściem na protokół grota://. */
      s.sources.openmaptiles.attribution = zr.attribution || PODPIS_MAPY;
    }
    const sprite = typeof s.sprite === "string" ? s.sprite : s.sprite?.[0]?.url;
    if (sprite) {
      for (const koniec of [".json", ".png", "@2x.json", "@2x.png"]) O.zapiszMeta(`adres:sprite:${nazwa}${koniec}`, sprite + koniec);
      if (zPamieci) s.sprite = `grota://sprite/${nazwa}`;
    }
    if (s.glyphs) {
      const szablon = s.glyphs;
      // szablon czcionek dla zakresów znaków, których paczka nie ma (offline.js, zrodlo)
      if (!szablon.startsWith("grota:")) O.zapiszMeta("adres:glyphs", szablon);
      (s.layers || []).forEach((l) => {
        const f = l.layout?.["text-font"];
        if (Array.isArray(f) && f.length) for (const zakres of ["0-255", "256-511"])
          O.zapiszMeta(`adres:glyph:${f.join(",")}:${zakres}`, szablon.replace("{fontstack}", encodeURIComponent(f.join(","))).replace("{range}", zakres));
      });
      if (zPamieci) s.glyphs = "grota://glyph/{fontstack}/{range}";
    }
    return s;
  }

  /* Mapa powstaje przy wejściu do Groty i jest zdejmowana przy wyjściu (w Strażniku obok działa jego
     własna mapa, a dwa konteksty WebGL naraz to dużo pamięci na starszym telefonie). Wszystko, co trzeba
     podpiąć do mapy, idzie przez przyMapie() — wtedy trafia też do każdej następnej mapy. Po zdjęciu
     `map` wskazuje na mapę-atrapę, żeby wywołania z tła (postęp pobierania, alarm, powrót sieci) nie
     wywracały się na nieistniejącej mapie; po powrocie wszystko rysuje się od nowa. */
  const MAPA_ATRAPA = new Proxy({}, {
    get: (_, k) => ({
      getCanvas: () => ({ style: {} }), project: () => ({ x: -1e6, y: -1e6 }), getCenter: () => ({ lng: 0, lat: 0 }),
      getZoom: () => 0, isStyleLoaded: () => false, getStyle: () => ({ layers: [], sources: {} }), loaded: () => false,
      queryRenderedFeatures: () => [], querySourceFeatures: () => [],
    })[k] || (() => undefined),
  });
  let map = MAPA_ATRAPA, atrybucja = null;
  const mapaJest = () => map !== MAPA_ATRAPA;
  const podpiecia = [];
  const przyMapie = (fn) => { podpiecia.push(fn); if (mapaJest()) fn(map); };
  let widokMapy = { center: [19.4, 52.0], zoom: 5.4 };
  let styleTimeout = null;

  function utworzMape() {
    map = new maplibregl.Map({
      container: "g-map", style: OFFLINE_STYLE,
      center: widokMapy.center, zoom: widokMapy.zoom, attributionControl: false,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left");
    mapOffline = true; styleSwitching = false;
    map.on("style.load", () => { styleSwitching = false; });
    // Dopiero po wczytaniu podkładu awaryjnego sięgamy po właściwy — dwa setStyle naraz przy starcie
    // zostawiały mapę bez stylu (czarny ekran).
    map.once("load", () => tryOnlineMap());
    /* Nie przełączamy się na mapę uproszczoną z powodu błędów zasobów. Bez sieci zawsze czegoś zabraknie
       (ikona, zakres czcionki, kafelek spoza paczki), a wcześniej każdy taki błąd kasował mapę z pamięci
       telefonu i zostawał biały podkład z kropkami. O braku podkładu decyduje tylko to, czy udało się
       zbudować styl. */
    map.on("error", (e) => {
      if (e?.error) console.warn("Grota: mapa —", e.error.message || e.error);
    });
    // podkład bywa nie tyle niedostępny, co bardzo wolny (słaby zasięg) — po 12 s pokazujemy mapę uproszczoną
    clearTimeout(styleTimeout);
    styleTimeout = setTimeout(() => { if (mapaJest() && !map.style?.stylesheet) useOfflineMap(); }, 12000);
    map.once("style.load", () => clearTimeout(styleTimeout));
    // podpis zawsze, niezależnie od tego, czy styl przyszedł z sieci, z pamięci, czy jest uproszczony
    atrybucja = new maplibregl.AttributionControl({ compact: true, customAttribution: PODPIS_TRAS() });
    map.addControl(atrybucja, "bottom-left");
    for (const fn of podpiecia) fn(map);
  }

  let mapOffline = true;      // startujemy od podkładu z plików w aplikacji, żeby mapa była od razu
  const offlineBanner = document.getElementById("map-offline");
  // Pasek „bez internetu”: także gdy podkład wczytał się z pamięci telefonu, a sieci nie ma — nowe fragmenty mapy się nie pojawią.
  function showOfflineBanner() {
    const noNet = navigator.onLine === false;
    offlineBanner.hidden = !mapOffline && !noNet;
    const tip = esc(T("Punkty, Twoje miejsca i nagrane trasy działają. Wyszukiwarka adresów, wstępne trasy i zdjęcia z góry wrócą z siecią."));
    const udaje = O.udaje();
    offlineBanner.hidden = !mapOffline && !noNet && !udaje;
    offlineBanner.innerHTML = mapOffline
      ? `<span title="${tip}">${T("Bez internetu · mapa uproszczona")}</span><button type="button" data-map="retry">${T("Odśwież")}</button>`
      : (noNet || udaje) ? `<span title="${tip}">${udaje ? T("Test bez internetu · mapa z pamięci telefonu") : T("Bez internetu · mapa z pamięci telefonu")}</span>${udaje ? `<button type="button" data-map="koniec-testu">${T("Zakończ test")}</button>` : ""}` : "";
  }
  // W trakcie przełączania stylu mapa jest „niewczytana” i sypie błędami — bez tej blokady wpadała w pętlę setStyle.
  let styleSwitching = false;
  function useOfflineMap() {
    if (mapOffline || styleSwitching || !mapaJest()) return;
    mapOffline = true; styleSwitching = true;
    map.setStyle(OFFLINE_STYLE, { diff: false });
    showOfflineBanner();
  }
  async function tryOnlineMap() {
    if (styleSwitching || !mapaJest()) return;
    styleSwitching = true;
    let styl = null;
    try { styl = await stylMapy(S.theme); } catch (e) { console.error("Grota: nie udało się zbudować stylu mapy", e); }
    if (!styl) { styleSwitching = false; mapOffline = true; showOfflineBanner(); return; }
    if (!mapaJest()) { styleSwitching = false; return; }     // Grotę zamknięto, gdy styl się budował
    mapOffline = false;
    showOfflineBanner();
    try { map.setStyle(styl, { diff: false }); }
    catch (e) { console.error("Grota: setStyle odrzucił styl", e); styleSwitching = false; mapOffline = true; showOfflineBanner(); }
  }
  window.addEventListener("online", () => {
    if (mapOffline) tryOnlineMap(); else showOfflineBanner();
    // trasa do umówionego miejsca nie wylicza się bez sieci — po jej powrocie próbujemy sami
    if (S.cel && S.route?.id === "cel" && !S.route.coords && !S.route.loading) showRoute("cel");
  });
  window.addEventListener("offline", showOfflineBanner);
  offlineBanner.addEventListener("click", (e) => {
    if (e.target.closest("[data-map=retry]")) tryOnlineMap();
    if (e.target.closest("[data-map=koniec-testu]")) testBezSieci(false);
  });
  showOfflineBanner();
  /* W Strażniku mapę tworzy dopiero pokaz(): moduł bywa wczytywany w tle, zanim ktokolwiek go otworzy
     (Grota.przygotuj() przy alarmie), a niewidoczna mapa to tylko zajęta pamięć. */
  if (!MODUL) utworzMape();
  let userMarker = null, placeMarkers = [], pickDoneAt = 0;

  // Kolory dostępności czytelne na jasnym i ciemnym podkładzie (legenda w viewMapa korzysta z tych samych).
  const ACCESS_COLORS = { "24h": "#16a34a", godziny: "#ea9a0c", na_zadanie: "#4f6bed" };
  /* Kolor + kształt (wygląd MIX B+C, decyzja usera 26.12.2026: „kolory zostaw, dodaj ikony z makiety”):
     całodobowo romb, w godzinach zaokrąglony kwadrat, na żądanie klucz. Sam kolor nie wystarcza osobom
     z zaburzeniami widzenia barw ani na wyblakłym ekranie w słońcu. Ten sam znak w filtrach, plakietkach
     i na mapie (warstwa ps-znak przy dużym przybliżeniu). */
  const znakDostepu = (k) => `<i class="znak-dostepu zd-${esc(k)}" style="--zc:${ACCESS_COLORS[k] || ACCESS_COLORS.na_zadanie}" aria-hidden="true"></i>`;

  // Rodzaje obiektów z OSM zebrane w grupy — 21 typów na mapie telefonu byłoby nieczytelne.
  const TYPE_GROUPS = [
    ["podziemne", "Parkingi podziemne i garaże", "square-parking", ["parking_podziemny", "garaze"]],
    ["galeria", "Centra handlowe", "store", ["centrum_handlowe"]],
    ["transport", "Dworce, stacje, metro", "train-front", ["transport"]],
    ["blok", "Bloki mieszkalne", "building", ["blok"]],
    ["dom", "Domy i zabudowa wiejska", "house", ["dom", "gospodarczy"]],
    ["edukacja", "Szkoły, przedszkola, uczelnie", "school", ["szkola", "przedszkole", "uczelnia"]],
    ["zdrowie", "Szpitale i przychodnie", "hospital", ["zdrowie"]],
    ["urzad", "Urzędy i służby", "landmark", ["urzad", "sluzby", "publiczny"]],
    ["praca", "Biura, sklepy, hotele, zakłady", "briefcase-business", ["biuro", "handel", "hotel", "przemysl"]],
    ["kultura", "Kultura, sport, świątynie", "library", ["kultura", "sport", "swiatynia"]],
    ["inne", "Rodzaj nieznany", "building-2", ["budynek"]],
  ];
  const GROUP_OF = Object.fromEntries(TYPE_GROUPS.flatMap(([g, , , kody]) => kody.map((k) => [k, g])));
  const groupOf = (p) => GROUP_OF[p.obiekt?.kod] || "inne";
  const ALL_GROUPS = TYPE_GROUPS.map(([g]) => g);
  const activeGroups = (grupy = S.filter.grupy) => grupy || ALL_GROUPS;   // null = wszystkie rodzaje
  const toggleIn = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const groupsToggle = (grupy, v) => { const next = toggleIn(activeGroups(grupy), v); return next.length === ALL_GROUPS.length ? null : next; };
  const groupsAll = (grupy) => (activeGroups(grupy).length === ALL_GROUPS.length ? [] : null);

  /* „Pokaż wszystkie” w pasku dostępności: gdy cokolwiek jest wyłączone (także rodzaj budynku) — włącza wszystko,
     żeby jednym dotknięciem wrócić do pełnej mapy. Gdy już wszystko jest włączone — czyści tylko swoją sekcję,
     nie rusza rodzajów budynku (mają własny przycisk). */
  function accessAll(F, items) {
    const full = F.dostep.length === items.length && (!("trust" in F) || F.trust.length === TRUST_ITEMS.length) && !F.grupy;
    F.dostep = full ? [] : items.map(([k]) => k);
    if ("trust" in F) F.trust = full ? [] : TRUST_ITEMS.map(([k]) => k);
    if (!full) F.grupy = null;
  }

  const trustOf = (p) => (C.isDoubtful(p) ? 2 : C.flagMessages(p).length ? 1 : 0);   // 0 sprawdzone, 1 do sprawdzenia, 2 wątpliwe

  /* 86 tys. punktów przerabiamy porcjami, oddając sterowanie przeglądarce — na telefonie robienie tego
     jednym ciągiem blokowało ekran na kilka sekund (Android potrafi wtedy pokazać „aplikacja nie odpowiada”). */
  const CHUNK = 4000;
  const yieldToUI = () => new Promise((ok) => setTimeout(ok, 0));

  // Komunikat na mapie trzymamy jako klucz i zmienne — po zmianie języka rysuje się od nowa w nowym języku.
  let loadMsg = null;
  function setLoadMsg(klucz, zmienne) {
    loadMsg = klucz ? { klucz, zmienne } : null;
    const el = document.getElementById("map-load");
    if (!el) return;
    el.hidden = !klucz;
    if (klucz) el.textContent = T(klucz, zmienne);
  }

  async function geojson() {
    const counts = { dostep: {}, trust: {}, grupa: {} };
    const features = new Array(S.points.length);
    for (let i = 0; i < S.points.length; i++) {
      const p = S.points[i], t = trustOf(p), gr = groupOf(p);
      counts.dostep[p.dostep] = (counts.dostep[p.dostep] || 0) + 1;
      counts.trust[t] = (counts.trust[t] || 0) + 1;
      counts.grupa[gr] = (counts.grupa[gr] || 0) + 1;
      features[i] = { type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: { id: p.id, dostep: p.dostep, watpliwy: t, grupa: gr } };
      if (i % CHUNK === CHUNK - 1) {
        setLoadMsg("Przygotowuję mapę… {p}%", { p: Math.round((100 * i) / S.points.length) });
        await yieldToUI();
      }
    }
    S.counts = counts;
    return { type: "FeatureCollection", features };
  }

  function filterExpr() {
    const dostep = S.filter.dostep.includes("na_zadanie") ? [...S.filter.dostep, "nieznany"] : S.filter.dostep;
    return ["all", ["in", ["get", "dostep"], ["literal", dostep]], ["in", ["get", "watpliwy"], ["literal", S.filter.trust]],
      ["in", ["get", "grupa"], ["literal", activeGroups()]]];
  }

  // znak tylko tam, gdzie dostęp jest znany — „nieznany” ma kolor „na żądanie”, ale nie dostaje klucza
  const filterZnakow = () => ["all", filterExpr(), ["!=", ["get", "dostep"], "nieznany"]];
  // pierścień zaznaczenia (ps-sel) i znak zaznaczonego punktu nad sąsiadami (ps-znak-sel) zawsze razem
  function ustawZaznaczenie(expr) {
    zaznaczenie = expr;
    if (map.getLayer("ps-sel")) map.setFilter("ps-sel", expr);
    if (map.getLayer("ps-znak-sel")) map.setFilter("ps-znak-sel", ["all", filterZnakow(), expr]);
  }

  function applyFilter() {
    writeLS(FILTER_KEY, S.filter);
    for (const id of ["ps", "ps-hit"]) if (map.getLayer(id)) map.setFilter(id, filterExpr());
    if (map.getLayer("ps-znak")) map.setFilter("ps-znak", filterZnakow());
    if (map.getLayer("ps-znak-sel")) map.setFilter("ps-znak-sel", ["all", filterZnakow(), zaznaczenie]);
  }

  /* Obrazy znaków rysowane na płótnie — bez plików i bez sieci; po każdej zmianie stylu mapy trzeba je
     dodać od nowa (MapLibre czyści obrazy razem ze stylem). Biały znak z ciemnym obrysem na kolorowej kropce. */
  function dodajObrazyZnakow() {
    const R = 2, B = 18;                        // 18 px przy icon-size 1, rysowane w podwójnej gęstości
    const klucz = new Path2D("M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z");
    const rysuj = (id, f) => {
      if (map.hasImage(id)) return;
      const c = document.createElement("canvas"); c.width = c.height = B * R;
      const x = c.getContext("2d"); x.scale(R, R); f(x);
      map.addImage(id, x.getImageData(0, 0, B * R, B * R), { pixelRatio: R });
    };
    const obrys = (x, sciezka) => { x.lineJoin = "round"; x.strokeStyle = "rgba(6,20,32,.85)"; x.lineWidth = 2.4; x.stroke(sciezka); x.fillStyle = "#fff"; x.fill(sciezka); };
    rysuj("zd-24h", (x) => { const p = new Path2D(); p.moveTo(9, 3.2); p.lineTo(14.8, 9); p.lineTo(9, 14.8); p.lineTo(3.2, 9); p.closePath(); obrys(x, p); });
    rysuj("zd-godziny", (x) => {
      const p = new Path2D(), a = 4.6, b = 13.4, rr = 2.2;
      p.moveTo(a + rr, a); p.arcTo(b, a, b, b, rr); p.arcTo(b, b, a, b, rr); p.arcTo(a, b, a, a, rr); p.arcTo(a, a, b, a, rr); p.closePath(); obrys(x, p);
    });
    rysuj("zd-na_zadanie", (x) => {
      x.translate(2.4, 2.4); x.scale(0.55, 0.55);
      x.lineCap = "round"; x.lineJoin = "round";
      x.strokeStyle = "rgba(6,20,32,.85)"; x.lineWidth = 6; x.stroke(klucz);
      x.strokeStyle = "#fff"; x.lineWidth = 2.6; x.stroke(klucz);
      x.fillStyle = "rgba(6,20,32,.85)"; x.beginPath(); x.arc(16.5, 7.5, 1.6, 0, 7); x.fill();
    });
  }

  /* Liczymy z samych punktów, bez oglądania się na S.counts. Dawniej przy pustym S.counts wychodziło
     zero, a S.counts powstaje dopiero przy budowaniu warstwy mapy — więc komuś z zawężonym filtrem
     pasek „Filtry i widok” pokazywał „0 pkt”, choć punkty były już wczytane (najłatwiej zobaczyć
     bez internetu). Bez punktów obie drogi i tak dają zero. */
  function visibleCount() {
    // kategorie są niezależne, więc liczymy wprost po punktach tylko przy zawężonym filtrze
    const full = S.filter.dostep.length === 3 && S.filter.trust.length === 3 && !S.filter.grupy;
    if (full) return S.points.length;
    const gr = activeGroups();
    return S.points.reduce((n, p) => n + (S.filter.dostep.includes(p.dostep) && S.filter.trust.includes(trustOf(p)) && gr.includes(groupOf(p)) ? 1 : 0), 0);
  }

  // Dane nie mogą czekać na podkład mapy — bez sieci lista i alarm muszą działać.
  async function loadData(attempt = 1) {
    try {
      const r = await fetch(BAZA + "data/polska.min.json");
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setLoadMsg("Wczytuję punkty schronienia z całej Polski…");
      const meta = await r.json();
      S.meta = meta;
      S.points = await unpackPoints(meta);
      delete meta.punkty;
      S.points.forEach((p) => S.byId.set(p.id, p));
      /* Podzbiory liczone, zanim punkty doszły, są puste — bez wyczyszczenia filtr „Prowadź do punktów”
         pokazywał „brak w pobliżu” przy każdym rodzaju dostępu, choć punkt był kilkaset metrów dalej
         (test alarmu na emulatorze: pozycja ustaliła się szybciej niż punkty). */
      subsetCache.clear();
      watpliwychIle = null;
      S.dataError = null;
    } catch (err) {
      if (attempt < 3) { await new Promise((ok) => setTimeout(ok, 1500 * attempt)); return loadData(attempt + 1); }
      S.dataError = "Nie udało się wczytać punktów schronienia. Zasady i listy „Przygotuj się” działają bez nich.";
      powiedz(T(S.dataError));
    }
    /* Ktoś zdążył nacisnąć TERAZ (albo wszedł z alarmu), zanim punkty się wczytały — liczymy wynik od razu
       po wczytaniu, razem z trasą do pierwszej propozycji. Bez fitLive() zostawał sam szacunek z linii prostej
       (znalezione testem alarmu na emulatorze: pozycja ustaliła się szybciej niż punkty i trasy nie było). */
    if (S.points.length && S.userPos && S.tab === "teraz") { computeLive(); fitLive(); }
    render();
  }
  let dataReady = loadData();

  // Wiersze tablic (tools/paczka_aplikacji.py) → obiekty, których oczekuje grota-core.js.
  async function unpackPoints(m) {
    const rows = m.punkty, out = new Array(rows.length);
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      out[i] = {
        id: r[0], lat: r[1] / 1e6, lon: r[2] / 1e6, adres: r[3], gmina: r[4], gmina_z_polozenia: r[5],
        dostep: m.dostep[r[6]], budynek_m: r[7], adres_m: r[8], miejscowosc_km: r[9],
        flagi: r[10] ? m.flagi.filter((_, i2) => r[10] & (1 << i2)) : [],
        obiekt: m.typy && r[11] != null ? { ...m.typy[r[11]], nazwa: r[12] || "" } : null,   // { kod, etykieta, ikona, nazwa } z OSM
        // co stoi najbliżej, gdy szpilka nie stoi na żadnym budynku (tools/obiekt_typ.py)
        obok: m.typy && r[13] != null ? m.typy[r[13]] : null, obok_m: r[14] ?? null,
      };
      if (i % CHUNK === CHUNK - 1) {
        setLoadMsg("Wczytuję punkty… {p}%", { p: Math.round((100 * i) / rows.length) });
        await yieldToUI();
      }
    }
    return out;
  }

  // Spis miejscowości nie blokuje startu — potrzebny dopiero, gdy ktoś wpisuje adres.
  (async function loadLocalities(attempt = 1) {
    try {
      const r = await fetch(BAZA + "data/miejscowosci.json");
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      S.localities = C.localityIndex(await r.json());
    } catch {
      if (attempt < 3) setTimeout(() => loadLocalities(attempt + 1), 3000 * attempt);
    }
  })();

  /* Napisy stałe z szablonu (index.html, w Strażniku grota/widok.js) — zakładki, podtytuł, przyciski mapy.
     Oznaczamy je tu, a nie w dwóch szablonach: polski tekst z szablonu staje się kluczem tłumaczenia. */
  function oznaczStale() {
    root.querySelectorAll("button[data-tab], .g-brand small, .g-powrot span").forEach((el) => {
      if (el.dataset.t) return;
      const tekst = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();
      if (!tekst) return;
      [...el.childNodes].filter((n) => n.nodeType === 3).forEach((n) => n.remove());
      const s = document.createElement("span"); s.dataset.tTekst = ""; s.textContent = tekst;
      el.appendChild(s); el.dataset.t = tekst;
    });
    const powrot = root.querySelector(".g-powrot[aria-label]");
    if (powrot && !powrot.dataset.tAria) powrot.dataset.tAria = powrot.getAttribute("aria-label");
    // podpis paska zakładek czytany przez czytnik ekranu — też ma być w języku interfejsu
    const nawigacja = root.querySelector(".g-bottom[aria-label]");
    if (nawigacja && !nawigacja.dataset.tAria) nawigacja.dataset.tAria = nawigacja.getAttribute("aria-label");
    root.querySelectorAll(".map-btn[title]").forEach((el) => {
      if (!el.dataset.tTitle) el.dataset.tTitle = el.title;
      if (!el.dataset.tAria && el.getAttribute("aria-label")) el.dataset.tAria = el.getAttribute("aria-label");
    });
  }
  root.querySelectorAll("[data-icon]").forEach((el) => el.insertAdjacentHTML("afterbegin", I(el.dataset.icon)));
  oznaczStale();
  root.lang = J.jezyk;
  J.przetlumaczStale(root);
  const themeBtn = document.getElementById("btn-theme");
  const setThemeIcon = () => { themeBtn.innerHTML = I(S.theme === "jasna" ? "moon" : "sun"); };
  setThemeIcon();

  /* Podpis mapy musi zostać (licencje OpenStreetMap/OpenFreeMap), ale zwinięty do przycisku „i”.
     MapLibre sam go rozwija — po wczytaniu stylu, zmianie rozmiaru i przełączeniu jasna/ciemna — więc pilnujemy
     klasy na bieżąco; rozwinięcie zostaje tylko wtedy, gdy użytkownik przed chwilą dotknął „i”. */
  let attribTouchedAt = 0;
  const foldAttribution = () => {
    if (Date.now() - attribTouchedAt < 1500) return;
    root.querySelectorAll(".maplibregl-ctrl-attrib.maplibregl-compact-show")
      .forEach((el) => el.classList.remove("maplibregl-compact-show"));
  };
  // pojemnik mapy jest podmieniany przy każdym zdjęciu mapy (niżej, w schowaj), więc nasłuch podpinamy do każdego
  przyMapie((m) => m.getContainer().addEventListener("click", (e) => {
    if (e.target.closest(".maplibregl-ctrl-attrib-button")) attribTouchedAt = Date.now();
  }, true));
  const attribObserver = new MutationObserver(foldAttribution);
  const pilnujPodpisu = () => root.querySelectorAll(".maplibregl-ctrl-attrib").forEach((el) => attribObserver.observe(el, { attributes: true, attributeFilter: ["class"] }));
  przyMapie((m) => {
    pilnujPodpisu();
    m.on("load", foldAttribution);
  });

  /* Nazwy na mapie po polsku (jak w Strażniku): kafelki OpenMapTiles niosą name:pl.
     Zmieniamy tylko etykiety oparte na nazwie — numery dróg (ref) zostają. */
  function localiseLabels() {
    // nazwy miejscowości w języku interfejsu, a gdy ich brak — polska (po ukraińsku bez zapisu łacińskiego)
    const field = J.jezyk === "uk" ? ["coalesce", ["get", "name:uk"], ["get", "name:pl"], ["get", "name"]]
      : J.jezyk === "en" ? ["coalesce", ["get", "name:en"], ["get", "name:pl"], ["get", "name:latin"], ["get", "name"]]
      : ["coalesce", ["get", "name:pl"], ["get", "name:latin"], ["get", "name"]];
    for (const lyr of map.getStyle().layers || []) {
      if (lyr.type !== "symbol") continue;
      const tf = map.getLayoutProperty(lyr.id, "text-field");
      if (tf !== undefined && JSON.stringify(tf).includes("name")) map.setLayoutProperty(lyr.id, "text-field", field);
    }
  }

  let pointsGeojson = null, layersAdding = false;
  /* Warstwy wolno dodać, gdy wczytany jest sam styl — nie trzeba czekać na kafelki. Wcześniej czekaliśmy na
     isStyleLoaded(), a to znaczy „styl i wszystkie widoczne kafelki”: na wolnym połączeniu trwało to dłużej niż
     8 s i punkty w ogóle się nie pojawiały (wyszło w Strażniku na emulatorze, ale dotyczyło też samodzielnej Groty).
     Dlatego też ponawiamy dodanie, dopóki warstwy nie ma — z limitem, żeby nie kręcić się bez końca. */
  const stylGotowy = () => mapaJest() && !!(map.style && map.style._loaded);
  let probyWarstw = 0;
  przyMapie(() => { probyWarstw = 0; });

  async function addLayers() {
    localiseLabels();
    if (layersAdding || map.getSource("ps")) return;   // blokada ustawiona zanim cokolwiek zaczekamy
    layersAdding = true;
    try {
      await addLayersInner();
    } catch (e) {
      console.error("Grota: nie udało się dodać warstw punktów", e);
    } finally {
      layersAdding = false;
    }
    // Styl bywa podmieniany (motyw, przejście na podkład z sieci) dokładnie wtedy, gdy rozpakowujemy punkty.
    // Wywołanie ze zdarzenia stylu trafia wtedy na blokadę, więc po zakończeniu sprawdzamy i dokładamy warstwy.
    if (!map.getSource("ps") && mapaJest() && ++probyWarstw < 30) setTimeout(addLayers, stylGotowy() ? 0 : 1000);
  }

  async function addLayersInner() {
    await dataReady;
    // punkty rozpakowują się kilkanaście sekund; w tym czasie styl mógł zacząć się przeładowywać
    if (!stylGotowy()) await Promise.race([new Promise((r) => map.once("style.load", r)), new Promise((r) => setTimeout(r, 8000))]);
    if (!stylGotowy() || map.getSource("ps")) return;
    pointsGeojson = pointsGeojson || await geojson();
    setLoadMsg("");
    render();                      // liczniki przy filtrach są znane dopiero po przeliczeniu punktów
    if (map.getSource("ps")) return;      // styl mógł się przeładować, gdy liczyliśmy punkty
    const light = S.theme === "jasna";
    map.addSource("ps", { type: "geojson", data: pointsGeojson });
    /* Punkty muszą być nad KAŻDYM wypełnieniem i linią — budynkami, drogami, torami — inaczej przy dużym
       zbliżeniu z kropki widać tylko strzępy wystające poza budynek. Szukanie „pierwszej etykiety za budynkami"
       zawodziło: w ciemnym stylu warstwa `water_name` leży jeszcze przed budynkami, więc punkty lądowały pod nimi.
       Dlatego cofamy się od końca przez blok etykiet i wchodzimy tuż przed nim — nad wszystkim innym. */
    const styleLayers = map.getStyle().layers;
    let ostatnia = styleLayers.length - 1;
    while (ostatnia >= 0 && styleLayers[ostatnia].type === "symbol") ostatnia--;
    const firstLabel = styleLayers[ostatnia + 1]?.id;
    map.addLayer({ id: "ps", type: "circle", source: "ps", filter: filterExpr(), paint: {
      // od przybliżenia 13 kropka rośnie, żeby zmieścił się w niej znak dostępu (ps-znak)
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, 1.4, 8, 3, 12, 6, 13, 7.5, 16, 12, 18, 13],
      "circle-color": ["match", ["get", "dostep"], "24h", ACCESS_COLORS["24h"], "godziny", ACCESS_COLORS.godziny, ACCESS_COLORS.na_zadanie],
      "circle-stroke-color": ["match", ["get", "watpliwy"], 2, "#dc2626", 1, "#d97706", light ? "#ffffff" : "#0b0d12"],
      "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 6, ["match", ["get", "watpliwy"], 2, 1, 0.5],
        12, ["match", ["get", "watpliwy"], 2, 2.5, 1, 2, 1]],
    } }, firstLabel);
    dodajObrazyZnakow();
    map.addLayer({ id: "ps-znak", type: "symbol", source: "ps", minzoom: 13, filter: filterZnakow(), layout: {
      "icon-image": ["match", ["get", "dostep"], "24h", "zd-24h", "godziny", "zd-godziny", "zd-na_zadanie"],
      "icon-size": ["interpolate", ["linear"], ["zoom"], 13, 0.62, 16, 1, 18, 1.08],
      "icon-allow-overlap": true, "icon-ignore-placement": true,
    } }, firstLabel);
    lastDim = "";
    updateLiveDim();
    // niewidoczne, większe pole trafienia — palcem trudno trafić w kropkę o promieniu kilku pikseli
    map.addLayer({ id: "ps-hit", type: "circle", source: "ps", filter: filterExpr(), paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, 8, 12, 14, 16, 18], "circle-color": "#000", "circle-opacity": 0,
    } });
    map.addLayer({ id: "ps-sel", type: "circle", source: "ps", filter: ["==", ["get", "id"], S.selectedId || ""], paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, 7, 13, 10, 16, 16, 18, 17], "circle-color": "rgba(0,0,0,0)",
      "circle-stroke-color": "#16a34a", "circle-stroke-width": 4,
    } });
    /* Znak zaznaczonego punktu jeszcze raz, nad wszystkimi (przegląd 27.12.2026): z bliska znak sąsiada sprzed
       47 m przykrywał znak zaznaczonego — w zielonym pierścieniu „Całodobowo” stał klucz „Na żądanie”. */
    map.addLayer({ id: "ps-znak-sel", type: "symbol", source: "ps", minzoom: 13,
      filter: ["all", filterZnakow(), zaznaczenie = ["==", ["get", "id"], S.selectedId || ""]], layout: {
      "icon-image": ["match", ["get", "dostep"], "24h", "zd-24h", "godziny", "zd-godziny", "zd-na_zadanie"],
      "icon-size": ["interpolate", ["linear"], ["zoom"], 13, 0.62, 16, 1, 18, 1.08],
      "icon-allow-overlap": true, "icon-ignore-placement": true,
    } });
    map.addSource("route", { type: "geojson", data: routeGeojson() });
    map.addLayer({ id: "route-straight", type: "line", source: "route", filter: ["==", ["get", "kind"], "prosta"],
      paint: { "line-color": light ? "#334155" : "#cbd5e1", "line-width": 2, "line-opacity": 0.55, "line-dasharray": [2, 2] } }, "ps");
    map.addLayer({ id: "route-casing", type: "line", source: "route", filter: ["==", ["get", "kind"], "trasa"],
      layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": light ? "#ffffff" : "#0b0d12", "line-width": 9 } }, "ps");
    map.addLayer({ id: "route-line", type: "line", source: "route", filter: ["==", ["get", "kind"], "trasa"],
      layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": 5 } }, "ps");
    map.addSource("rec", { type: "geojson", data: recGeojson() });
    map.addLayer({ id: "rec-line", type: "line", source: "rec", layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#dc2626", "line-width": 4, "line-dasharray": [1, 1.2] } }, "ps");
    if (S.userPos) setUserPos(S.userPos, false);
    // obsługa kliknięć w punkty jest podpinana do każdej mapy przez przyMapie — niżej
    drawPlaces();
    render();
  }

  // Obsługa kliknięć w punkty — raz na każdą mapę (MapLibre przyjmuje ją, zanim warstwa powstanie).
  function registerPointHandlers() {
    map.on("click", "ps-hit", (e) => {
      // kliknięcie przy wskazywaniu pozycji nie może jednocześnie wybrać punktu
      if (S.pick || Date.now() - pickDoneAt < 400) return;
      select(e.features[0].properties.id, false);
    });
    map.on("mouseenter", "ps-hit", () => (map.getCanvas().style.cursor = "pointer"));
    map.on("mouseleave", "ps-hit", () => (map.getCanvas().style.cursor = ""));
  }

  przyMapie((m) => m.on("style.load", addLayers));
  przyMapie(() => registerPointHandlers());

  /* ---------- nagrywanie własnej trasy (ćwiczenie dojścia) ----------
     „Poradnik” (s. 34) zaleca iść do schronienia ustaloną wcześniej drogą. Użytkownik przechodzi ją na próbę,
     a Grota zapisuje ślad GPS — skróty między blokami, przejścia, bramy, których nie ma w żadnym wyznaczaniu tras.
     W przeglądarce nagrywanie działa tylko przy włączonym ekranie (Wake Lock, jeśli dostępny). */
  const recBar = document.getElementById("rec-bar");
  const REC_MAX_ACC = 35;       // gorsze odczyty pomijamy
  const fmtDur = (sec) => (sec < 60 ? T("{s} s", { s: Math.round(sec) }) : T("{m} min {s} s", { m: Math.floor(sec / 60), s: String(Math.floor(sec % 60)).padStart(2, "0") }));
  const fmtClock = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
  const localDate = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const fmtDate = (iso) => iso.split("-").reverse().join(".");

  function recGeojson() {
    const R = S.rec;
    return { type: "FeatureCollection", features: R && R.coords.length > 1
      ? [{ type: "Feature", geometry: { type: "LineString", coordinates: R.coords }, properties: {} }] : [] };
  }
  const drawRec = () => map.getSource("rec")?.setData(recGeojson());

  function renderRecBar() {
    const R = S.rec;
    recBar.hidden = !R;
    if (!R) { recBar.innerHTML = ""; return; }
    const pl = S.places.find((x) => x.id === R.placeId), p = S.byId.get(R.shelterId);
    const toGoal = R.last && p ? C.distanceM(R.last.lat, R.last.lon, p.lat, p.lon) : null;
    recBar.innerHTML = `<div class="rec-head"><span class="rec-dot"></span><b>${T("Nagrywam trasę")}</b>
        <span class="small muted rec-where">${esc(pl?.name || "")} → ${esc(p?.adres || "")}</span></div>
      <div class="rec-stats"><span>${I("timer")}${fmtClock((Date.now() - R.startedAt) / 1000)}</span><span>${I("footprints")}${fmtDist(R.distM)}</span>
        <span>${R.lastAcc == null ? T("czekam na GPS…") : `GPS ${fmtAcc(R.lastAcc)}`}</span>${toGoal != null ? `<span>${T("do celu {d}", { d: fmtDist(toGoal) })}</span>` : ""}</div>
      ${R.error ? `<p class="small rec-warn">${esc(T(R.error))}</p>`
        : R.lastAcc > REC_MAX_ACC ? `<p class="small rec-warn">${T("Słaby sygnał GPS — punkty pomijam, dopóki dokładność nie będzie lepsza niż {m} m.", { m: REC_MAX_ACC })}</p>` : ""}
      <div class="row"><button class="btn" data-rec="save">${I("save")}${T("Zakończ i zapisz")}</button><button class="btn ghost" data-rec="cancel">${T("Anuluj")}</button></div>`;
  }

  function recStart(placeId, shelterId) {
    const pl = S.places.find((x) => x.id === placeId), p = S.byId.get(shelterId);
    if (S.rec || !pl || !p) return;
    if (!window.isSecureContext || !navigator.geolocation) { komunikat("Nagrywanie trasy wymaga lokalizacji (strona https albo localhost)."); return; }
    zapytaj({
      tekst: T("Nagrywanie trasy z „{n}” do: {a}.", { n: pl.name, a: p.adres }) + "\n\n"
        + T("Idź tak, jak szedłbyś w czasie alarmu — najkrótszą bezpieczną drogą, którą znasz. Nagrywanie działa tylko przy włączonym ekranie."),
      tak: "Zacznij nagrywanie", nie: "Anuluj",
      akcja: () => recStartTeraz(pl, p),
    });
  }

  async function recStartTeraz(pl, p) {
    const R = S.rec = { placeId: pl.id, shelterId: p.id, mode: pl.mode, startedAt: Date.now(), coords: [], distM: 0, last: null, lastAcc: null, error: null };
    R.watchId = navigator.geolocation.watchPosition(recPoint, recError, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    R.timer = setInterval(renderRecBar, 1000);
    try { R.wake = await navigator.wakeLock?.request("screen"); } catch { R.wake = null; }
    try { window.GrotaNative?.keepScreenOn(true); } catch { /* tylko w aplikacji testowej Android */ }
    renderRecBar(); drawRec(); render();
  }

  function recPoint(pos) {
    const R = S.rec; if (!R) return;
    const { latitude: lat, longitude: lon, accuracy: acc } = pos.coords;
    R.lastAcc = acc; R.error = null;
    if (acc > REC_MAX_ACC) { renderRecBar(); return; }
    if (R.last) {
      const d = C.distanceM(R.last.lat, R.last.lon, lat, lon), dt = Math.max(1, (pos.timestamp - R.last.t) / 1000);
      if (d < Math.max(4, acc / 3)) { renderRecBar(); return; }   // stoisz — to szum GPS, nie ruch
      if (d / dt > 45) { renderRecBar(); return; }                 // skok pozycji, niemożliwy w marszu ani jeździe
      R.distM += d;
    }
    R.last = { lat, lon, t: pos.timestamp };
    R.coords.push([+lon.toFixed(6), +lat.toFixed(6)]);
    // mapa idzie za nagrywającym: na starcie zbliżenie, potem tylko gdy wyjdzie poza widok
    if (R.coords.length === 1) map.flyTo({ center: [lon, lat], zoom: 17 });
    else if (!map.getBounds().contains([lon, lat])) map.easeTo({ center: [lon, lat], duration: 500 });
    drawRec(); renderRecBar();
  }

  function recError(e) {
    if (!S.rec) return;
    S.rec.error = e.code === 1 ? GEO_HELP[1] : "Chwilowo brak pozycji GPS — nagrywanie trwa.";   // tłumaczone przy rysowaniu
    renderRecBar();
  }

  function recStop() {
    const R = S.rec; if (!R) return null;
    navigator.geolocation.clearWatch(R.watchId);
    clearInterval(R.timer);
    try { R.wake?.release(); } catch { /* ekran i tak wróci do normalnego wygaszania */ }
    try { window.GrotaNative?.keepScreenOn(false); } catch { /* tylko w aplikacji testowej Android */ }
    S.rec = null; drawRec(); renderRecBar();
    return R;
  }

  function recSave() {
    const R = S.rec; if (!R) return;
    const pl = S.places.find((x) => x.id === R.placeId), p = S.byId.get(R.shelterId);
    if (R.coords.length < 2 || R.distM < 20) {
      zapytaj({ tekst: "Nagrano za mało drogi, żeby zapisać trasę. Przerwać nagrywanie?",
        tak: "Przerwij nagrywanie", nie: "Nagrywaj dalej", grozne: true,
        akcja: () => { recStop(); render(); } });
      return;
    }
    const start = R.coords[0], end = R.coords[R.coords.length - 1];
    const startGap = C.distanceM(start[1], start[0], pl.lat, pl.lon), endGap = C.distanceM(end[1], end[0], p.lat, p.lon);
    const warn = [startGap > 150 ? T("początek jest {d} od miejsca „{n}”", { d: fmtDist(startGap), n: pl.name }) : "", endGap > 100 ? T("koniec jest {d} od schronienia", { d: fmtDist(endGap) }) : ""].filter(Boolean);
    if (warn.length) {
      zapytaj({ tekst: T("Uwaga: {w}. Zapisać trasę mimo to?", { w: warn.join(", ") }),
        tak: "Zapisz mimo to", nie: "Anuluj", akcja: () => recZapisz(R, pl) });
      return;
    }
    recZapisz(R, pl);
  }

  function recZapisz(R, pl) {
    recStop();
    const coords = C.simplifyLine(R.coords, 3);
    pl.routes = { ...(pl.routes || {}), [R.shelterId]: {
      coords, distM: Math.round(C.lineLengthM(coords)), durSec: Math.round((Date.now() - R.startedAt) / 1000), mode: R.mode, date: localDate() } };
    savePlaces();
    S.tab = "miejsca"; S.openPlace = pl.id;
    showOwnRoute(pl, R.shelterId); render();
  }

  recBar.addEventListener("click", (e) => {
    const b = e.target.closest("[data-rec]"); if (!b) return;
    if (b.dataset.rec === "save") recSave();
    else zapytaj({ tekst: "Przerwać nagrywanie bez zapisu?", tak: "Przerwij bez zapisu", nie: "Nagrywaj dalej",
      grozne: true, akcja: () => { recStop(); render(); } });
  });

  function recBlock(pl, p) {
    const own = pl.routes?.[p.id];
    if (S.rec && S.rec.placeId === pl.id && S.rec.shelterId === p.id)
      return `<div class="own-route"><p class="small rec-warn">${I("circle-dot")} ${T("Trwa nagrywanie tej trasy — pasek nagrywania jest na mapie.")}</p></div>`;
    const ids = `data-place="${esc(pl.id)}" data-id="${esc(p.id)}"`;
    return `<div class="own-route${own ? " jest" : ""}">
      ${own ? `<p class="route-info own">${I("footprints")}<span><b>${T("Twoja trasa: {d} · {t}", { d: fmtDist(own.distM), t: fmtDur(own.durSec) })}</b>
          <span class="small muted">${T("nagrana {data} · {tryb} · w alarmie Grota pokaże ją zamiast wyliczonej", { data: esc(fmtDate(own.date)), tryb: esc(trybNazwa(own.mode).toLowerCase()) })}</span></span></p>
      <div class="row">
        <button class="btn" data-act="rec-show" ${ids}>${I("eye")}${T("Pokaż na mapie")}</button>
        <button class="btn ghost" data-act="rec-start" ${ids}${S.rec ? " disabled" : ""}>${I("circle-dot")}${T("Nagraj ponownie")}</button>
        <button class="btn ghost danger-ghost icon-only" data-act="rec-del" ${ids} title="${T("Usuń nagraną trasę")}" aria-label="${T("Usuń nagraną trasę")}">${I("trash-2")}</button></div>`
        : `<button class="btn szeroki trasa" data-act="rec-start" ${ids}${S.rec ? " disabled" : ""}>${I("footprints")}${T("Nagraj swoją trasę")}</button>
      <p class="small muted">${T("Przejdź tę drogę na próbę i nagraj ją. W alarmie Grota pokaże Twoją sprawdzoną trasę zamiast wyliczonej — także skróty, których nie ma w mapach.")}</p>`}
    </div>`;
  }

  /* ---------- wstępna trasa ---------- */
  /* Zieleń i czerwień trasy są zarezerwowane dla „zdążysz / nie zdążysz” (kolorTrasy). Pieszo było kiedyś
     zielone — przy alarmie ze źródeł pośrednich wyglądało to jak „zdążysz”, choć Grota niczego nie porównywała. */
  const MODE_COLORS = { walking: "#9333ea", bicycling: "#0891b2", driving: "#2563eb" };
  const OWN_COLOR = "#ea580c";   // trasa nagrana przez użytkownika

  /* Celem trasy może być punkt PSP albo miejsce umówione przez użytkownika („cel”) —
     to drugie nie istnieje w bazie, więc podstawiamy je tu, a reszta rysowania działa bez zmian. */
  const celPunkt = () => (S.cel ? { id: "cel", lat: S.cel.lat, lon: S.cel.lon, adres: S.cel.label } : null);
  const sprPunkt = () => (S.spr ? { id: "spr", lat: S.spr.lat, lon: S.spr.lon, adres: S.spr.label } : null);
  const punktCelu = (id) => (id === "cel" ? celPunkt() : id === "spr" ? sprPunkt() : S.byId.get(id));

  /* Przy znanym czasie do zagrożenia trasa mówi to samo co komunikat na ekranie: czerwona — nie zdążysz,
     zielona — zdążysz. Liczymy z czasu tej samej trasy, który pokazują ostrzeżenie i karta, więc kolor
     i słowa nie mogą się rozjechać. Bez czasu (nie ma alarmu albo Strażnik go nie podaje) trasa ma kolor
     środka transportu albo nagranej trasy, jak dotąd. */
  const KOLOR_NIE_ZDAZYSZ = "#dc2626", KOLOR_ZDAZYSZ = "#16a34a";
  /* Porównujemy czas dojścia z czasem do zagrożenia tylko wtedy, gdy alarm stoi na źródłach twardych
     (RCB/RSO, obiekt w powietrzu) — albo w prototypie bez Strażnika, gdzie czas ustawia się ręcznie. Przy
     sygnałach pośrednich (decyzja usera 21.09): zwykły kolor trasy i żadnego „zdążysz / nie zdążysz”,
     bo czerwień przy niepotwierdzonym alarmie działa jak alarm. */
  const porownujCzas = () => S.etaMin != null && (!alarmTrwa() || S.alarm.hard !== false) && !S.live?.pozaZasiegiem;

  /* Czas do zagrożenia Strażnik liczy z obiektów, które SAM widzi (NEPTUN i inne źródła). Alert RCB może
     dotyczyć zagrożenia, którego Strażnik nie widzi — np. wojsko ma coś na radarze, a NEPTUN nie. Wtedy
     realny czas bywa krótszy niż ten na ekranie. Mówimy to przy każdym porównaniu czasu. */
  const uwagaWidoczne = () => T("Czas do zagrożenia to wyliczenie z zagrożeń widocznych w Strażniku. Alert RCB może dotyczyć czegoś, czego Strażnik nie widzi — wtedy realnie jest mniej czasu. Gdy przyszedł alert RCB albo słychać syreny, nie licz minut: działaj według komunikatu.");

  function kolorTrasy(R) {
    // trasa od wpisanego adresu („Skąd”): czas do zagrożenia dotyczy Twojego miejsca, nie tego adresu
    if (R.zAdresu || !porownujCzas()) return R.own ? OWN_COLOR : MODE_COLORS[R.mode];
    const eta = S.etaMin;
    if (eta != null && R.durMin != null && !R.loading && !R.failed) return R.durMin > eta ? KOLOR_NIE_ZDAZYSZ : KOLOR_ZDAZYSZ;
    return R.own ? OWN_COLOR : MODE_COLORS[R.mode];
  }

  function routeGeojson() {
    const R = S.route, from = R?.from || S.userPos, p = R && punktCelu(R.id);
    if (!R || !from || !p) return { type: "FeatureCollection", features: [] };
    const line = (coords, kind) => ({ type: "Feature", geometry: { type: "LineString", coordinates: coords }, properties: { kind, color: kolorTrasy(R) } });
    // linia prosta przerywana zawsze pokazuje kierunek do celu; trasa (gdy jest) idzie wzdłuż dróg i ścieżek z mapy
    const straight = line([[from.lon, from.lat], [p.lon, p.lat]], "prosta");
    return { type: "FeatureCollection", features: R.coords ? [straight, line(R.coords, "trasa")] : [straight] };
  }

  let goalMarker = null, startMarker = null;
  function drawRoute() {
    const src = map.getSource("route");
    if (src) src.setData(routeGeojson());
    const p = S.route && punktCelu(S.route.id);
    // „Skąd”: początek trasy to wpisany adres, nie „Tu jesteś” — oznaczamy go osobno
    if (p && mapaJest() && S.route.zAdresu && S.route.from) {
      if (!startMarker) {
        const el = document.createElement("div"); el.className = "goal start";
        el.innerHTML = `<span class="map-tag start-tag">${T("Start")}</span>`;
        startMarker = new maplibregl.Marker({ element: el });
      }
      startMarker.setLngLat([S.route.from.lon, S.route.from.lat]).addTo(map);
    } else startMarker?.remove();
    if (!p || !mapaJest()) { goalMarker?.remove(); return; }
    if (!goalMarker) {
      const el = document.createElement("div"); el.className = "goal";
      el.innerHTML = `<span class="map-tag goal-tag">${T("Cel")}</span>`;
      goalMarker = new maplibregl.Marker({ element: el });
    }
    goalMarker.setLngLat([p.lon, p.lat]).addTo(map);
  }

  const ownRouteState = (pl, id, from) => {
    const own = pl.routes[id];
    return { key: `own|${pl.id}|${id}|${own.date}|${from.lat.toFixed(5)},${from.lon.toFixed(5)}`, id, mode: own.mode, own, from,
      coords: own.coords, distM: own.distM, durMin: Math.max(1, Math.round(own.durSec / 60)) };
  };


  // Nagrana trasa z zapisanego miejsca (np. z Moich miejsc: „Pokaż na mapie”) — rysowana od tego miejsca.
  function showOwnRoute(pl, id) {
    if (!pl.routes?.[id]) return;
    /* Punkt pod tym numerem bywa po aktualizacji wykazu innym obiektem — wtedy nagrana trasa prowadzi
       donikąd i prowadzenie nią byłoby gorsze niż jej brak. Mówimy o tym i nie rysujemy. */
    if (trasaDoStarego(pl, id)) {
      S.route = null; drawRoute();
      S.openPlace = pl.id; S.tab = "miejsca"; render();
      powiedz(T("Nagrana trasa kończy się gdzie indziej niż dzisiejsze położenie punktu — jest nieaktualna."));
      return;
    }
    S.route = ownRouteState(pl, id, { lat: pl.lat, lon: pl.lon });
    S.selectedId = id;
    if (map.getLayer("ps-sel")) ustawZaznaczenie(["==", ["get", "id"], id]);
    drawRoute(); fitRoute();
  }

  /* skad — początek trasy inny niż Twoja pozycja („Skąd” na ekranie Mapa, 1.8.25). Bez niego jak dotąd: S.userPos. */
  async function showRoute(id, skad = null) {
    const from = skad || S.userPos, p = punktCelu(id);
    if (!from || !p) return;
    const zAdresu = skad ? { from: skad, zAdresu: true } : {};
    // jesteś przy zapisanym miejscu, z którego nagrałeś trasę do tego schronienia → pokazujemy Twoją trasę
    const ownPl = S.places.find((pl) => pl.routes?.[id] && C.distanceM(pl.lat, pl.lon, from.lat, from.lon) <= 300);
    if (ownPl) {
      const st = { ...ownRouteState(ownPl, id, from), ...zAdresu };
      if (S.route?.key === st.key) return;
      S.route = st; drawRoute(); fitRoute(); render();
      return;
    }
    const key = `${skad ? "z|" : ""}${from.lat.toFixed(5)},${from.lon.toFixed(5)}|${id}|${S.mode}`;
    if (S.route?.key === key) return;
    S.route = { key, id, mode: S.mode, loading: !!C.ROUTE_PROFILE[S.mode], ...zAdresu };
    drawRoute(); render();
    if (!C.ROUTE_PROFILE[S.mode]) return;
    let res = null;
    if (navigator.onLine !== false && !O.udaje()) {
      try { res = await C.fetchRoute(from, p, S.mode); } catch { res = null; }
    }
    if (S.route?.key !== key) return;                 // w międzyczasie zmieniono cel, pozycję albo środek transportu
    if (!res) {
      // bez sieci trasa z serwera nie powstanie, a to jest właśnie moment, w którym linia „którędy iść”
      // jest najbardziej potrzebna — liczymy ją z siatki dróg w pobranych kafelkach
      fitCel(from, p);
      await new Promise((r) => { const t = setTimeout(r, 2500); map.once("idle", () => { clearTimeout(t); r(); }); });
      if (S.route?.key !== key) return;
      res = mapaJest() ? await window.GrotaTrasa.lokalna(map, from, p, S.mode, C.estimateMin, (A, B) => O.grafDlaKorytarza(A, B)) : null;
    }
    S.route = { ...S.route, loading: false, failed: !res, ...(res || {}) };
    drawRoute(); fitRoute(); render();
  }

  function routeInfo(p) {
    const R = S.route;
    if (!R || R.id !== p.id) return "";
    if (R.own) return `<p class="route-info own">${I("footprints")}<span><b>${T("Twoja nagrana trasa {d} · {t}", { d: fmtDist(R.distM), t: fmtDur(R.own.durSec) })}</b>
      <span class="small muted">${T("przećwiczona {data} ({tryb}) · pomarańczowa linia na mapie", { data: esc(fmtDate(R.own.date)), tryb: esc(trybNazwa(R.own.mode).toLowerCase()) })}</span></span></p>`;
    if (R.loading) return `<p class="small muted route-info">${I("route")}${T("Wyznaczam wstępną trasę…")}</p>`;
    if (R.lokalna) return `<p class="route-info">${I("route")}<span><b>${T("Trasa {d} · ok. {m} min", { d: fmtDist(R.distM), m: R.durMin })}</b>
      <span class="small muted">${T("policzona z mapy w telefonie — bez internetu, więc przybliżona")}</span></span></p>`;
    if (R.failed) return `<p class="small muted route-info">${I("route")}${navigator.onLine === false || O.udaje()
      ? T("Bez internetu nie da się wyznaczyć trasy po ulicach, a w pobranej mapie nie ma tu połączenia. Na mapie kierunek i odległość w linii prostej.")
      : T("Nie udało się wyznaczyć trasy (brak sieci?). Na mapie linia prosta — trasę pokaże Google Maps.")}</p>`;
    return `<p class="route-info">${I("route")}<span><b>${T("Trasa {d} · ok. {m} min", { d: fmtDist(R.distM), m: R.durMin })}</b>
      <span class="small muted">${T("po drogach i ścieżkach z mapy, bez korków i utrudnień · linia przerywana: kierunek w linii prostej · © OpenStreetMap, serwer tras FOSSGIS")}</span></span></p>`;
  }

  przyMapie((m) => m.on("load", addLayers));

  // Kliknięcie w mapę poza punktem zamyka rozwinięte panele i zdejmuje zaznaczenie — jak zamknięcie okna „poza obszarem”.
  function closePopups() {
    const was = S.mapToolsOpen || S.liveTypesOpen || S.pickTypesOpen || S.addrOpen;
    S.mapToolsOpen = false; S.liveTypesOpen = false; S.pickTypesOpen = false; S.addrOpen = false;
    return was;
  }

  przyMapie((m) => m.on("click", (e) => {
    if (!S.pick) {
      if (Date.now() - pickDoneAt < 400) return;
      const onPoint = map.getLayer("ps-hit") && map.queryRenderedFeatures(e.point, { layers: ["ps-hit"] }).length;
      if (onPoint) return;                       // wybór punktu obsługuje osobny listener
      const zmiana = closePopups();
      if (S.selectedId) { select(null, false); return; }
      if (zmiana) render();
      return;
    }
    const pos = { lat: e.lngLat.lat, lon: e.lngLat.lng };
    const pick = S.pick; S.pick = null; pickDoneAt = Date.now(); map.getCanvas().style.cursor = "";
    if (pick.purpose === "place") addPlace(pick.name, pos, pick.kind);
    else if (pick.purpose === "move") { const pl = S.places.find((x) => x.id === pick.id); if (pl) movePlace(pl, pos, { addr: "wskazane na mapie", approx: false, zGps: false }); return; }
    else if (pick.purpose === "live") { useManualPos(pos, "punkt wskazany na mapie"); return; }
    else if (pick.purpose === "cel") { ustawCel({ ...pos, label: "miejsce wskazane na mapie" }); S.tab = "teraz"; return; }
    else if (pick.purpose === "paczka") { setUserPos(pos, false); S.posLabel = "punkt wskazany na mapie"; S.tab = "przygotuj"; render(); return; }
    render();
  }));

  function select(id, fly) {
    S.selectedId = id;
    if (map.getLayer("ps-sel")) ustawZaznaczenie(["==", ["get", "id"], id || ""]);
    const p = S.byId.get(id);
    if (p && fly) map.flyTo({ center: [p.lon, p.lat], zoom: Math.max(map.getZoom(), 15) });
    if (S.tab !== "mapa" && (S.tab !== "teraz" || !S.live)) S.tab = "mapa";
    render();
    if (id && S.tab === "mapa") panel.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Powyżej tej niepewności pozycja pochodzi zwykle z adresu IP albo sieci — nie prowadzimy według niej bez potwierdzenia.
  const COARSE_M = 1000;

  function accuracyCircle(pos) {
    const r = Math.min(pos.acc || 0, 100000), pts = [];
    const dLat = r / 111320, dLon = r / (111320 * Math.cos(pos.lat * Math.PI / 180));
    for (let i = 0; i <= 64; i++) { const a = (i / 64) * 2 * Math.PI; pts.push([pos.lon + dLon * Math.cos(a), pos.lat + dLat * Math.sin(a)]); }
    return { type: "Feature", geometry: { type: "Polygon", coordinates: [pts] }, properties: {} };
  }

  /* Zmiana języka w locie, bez przeładowania (w Strażniku przeładowanie strony zabrałoby i jego stan):
     panel rysuje się od nowa z T(), a napisy poza panelem — zakładki, znaczniki na mapie, pasek bez internetu,
     nazwy miejscowości na mapie — odświeżamy tu. */
  /* Zmiana języka: przycisk w Zasadach woła J.ustaw(), a J.ustaw() ogłasza zdarzenie „grota:jezyk”. Odświeżamy
     wszystko w odpowiedzi na zdarzenie — także gdy język zmienił ktoś z zewnątrz (Strażnik, testy): wcześniej
     taka zmiana przestawiała panel, ale nazwy na mapie zostawały w poprzednim języku do ponownego otwarcia. */
  function zmienJezyk(j) { J.ustaw(j); }
  window.addEventListener("grota:jezyk", () => odswiezJezyk());

  function odswiezJezyk() {
    root.lang = J.jezyk;
    J.przetlumaczStale(root);
    const tag = (m) => m?.getElement().querySelector(".map-tag");
    if (tag(userMarker)) tag(userMarker).textContent = T("Tu jesteś");
    if (tag(goalMarker)) tag(goalMarker).textContent = T("Cel");
    if (tag(startMarker)) tag(startMarker).textContent = T("Start");
    if (mapaJest() && stylGotowy()) localiseLabels();
    // podpis mapy ma stały tekst, podany przy tworzeniu kontrolki — wymieniamy ją na nową
    if (mapaJest() && atrybucja) {
      map.removeControl(atrybucja);
      atrybucja = new maplibregl.AttributionControl({ compact: true, customAttribution: PODPIS_TRAS() });
      map.addControl(atrybucja, "bottom-left");
      pilnujPodpisu(); foldAttribution();
    }
    if (loadMsg) setLoadMsg(loadMsg.klucz, loadMsg.zmienne);
    showOfflineBanner();
    renderRecBar();
    render();
  }

  function setUserPos(pos, fly = true) {
    S.userPos = pos;
    alarmDlaMiejsca(false);                // czas i poziom POWIATU tej pozycji, nie województwa z alarmu
    S.coarse = pos.acc != null && pos.acc > COARSE_M;
    if (!userMarker) {
      const el = document.createElement("div"); el.className = "pin";
      el.innerHTML = `<span class="map-tag me">${T("Tu jesteś")}</span>`;
      userMarker = new maplibregl.Marker({ element: el });
    }
    if (!mapaJest()) return;               // Grota zamknięta — pozycja zapamiętana, narysujemy ją przy powrocie
    userMarker.setLngLat([pos.lon, pos.lat]).addTo(map);
    updatePlaceLabels();
    if (stylGotowy()) {
      const data = pos.acc ? accuracyCircle(pos) : { type: "FeatureCollection", features: [] };
      if (map.getSource("acc")) map.getSource("acc").setData(data);
      else {
        map.addSource("acc", { type: "geojson", data });
        map.addLayer({ id: "acc-fill", type: "fill", source: "acc", paint: { "fill-color": "#c81e30", "fill-opacity": 0.12 } });
        map.addLayer({ id: "acc-line", type: "line", source: "acc", paint: { "line-color": "#c81e30", "line-width": 1.5 } });
      }
    }
    if (fly) {
      if (pos.acc && pos.acc > 300) {
        const c = accuracyCircle(pos).geometry.coordinates[0];
        const b = new maplibregl.LngLatBounds(c[0], c[0]); c.forEach((p) => b.extend(p));
        map.fitBounds(b, { padding: 40, maxZoom: 15 });
      } else map.flyTo({ center: [pos.lon, pos.lat], zoom: 15 });
    }
  }

  const fmtAcc = (m) => (m >= 1000 ? "±" + T("{x} km", { x: Math.round(m / 1000) }) : "±" + T("{x} m", { x: Math.round(m) }));
  const COARSE_TEXT = (acc) => MODUL
    ? T("Pozycja jest bardzo przybliżona ({acc}). Wskaż swoje miejsce na mapie albo wybierz, gdzie jesteś.", { acc: fmtAcc(acc) })
    : T("Pozycja jest bardzo przybliżona ({acc}). Na komputerze bez GPS i Wi-Fi przeglądarka zgaduje miejsce z adresu internetowego — często wychodzi np. Warszawa. Wskaż swoje miejsce na mapie albo wybierz, gdzie jesteś.", { acc: fmtAcc(acc) });

  function drawPlaces() {
    placeMarkers.forEach((m) => m.remove());
    if (!mapaJest()) { placeMarkers = []; return; }
    placeMarkers = S.places.map((pl) => {
      const el = document.createElement("div");
      el.className = "place-pin"; el.title = pl.name;
      el.innerHTML = `${kindBadge(pl.kind)}<span class="place-name">${esc(pl.name)}</span>`;
      el.addEventListener("click", (e) => { e.stopPropagation(); S.openPlace = pl.id; S.tab = "miejsca"; render(); });
      return new maplibregl.Marker({ element: el, anchor: "top" }).setLngLat([pl.lon, pl.lat]).addTo(map);
    });
    updatePlaceLabels();
  }

  // Gdy znacznik miejsca leży na ekranie tuż przy „Tu jesteś”, chowamy jego podpis (ikona zostaje) — liczone w pikselach,
  // bo przy oddalonej mapie nachodzą na siebie także punkty odległe o kilkaset metrów.
  let labelsFrame = 0;
  function updatePlaceLabels() {
    labelsFrame = 0;
    const u = S.userPos && map.project([S.userPos.lon, S.userPos.lat]);
    placeMarkers.forEach((m, i) => {
      const pl = S.places[i];
      const p = u && pl && map.project([pl.lon, pl.lat]);
      m.getElement().classList.toggle("near-me", !!p && Math.abs(p.x - u.x) < 80 && Math.abs(p.y - u.y) < 60);
    });
  }
  przyMapie((m) => m.on("move", () => { if (!labelsFrame) labelsFrame = requestAnimationFrame(updatePlaceLabels); }));

  /* Pozycja: najpierw dokładna (GPS), potem przybliżona (Wi-Fi/sieć) z dłuższym czasem.
     Komputer bez GPS zwykle dostaje tylko przybliżoną — i tylko gdy system ma włączoną lokalizację. */
  function geoOnce(opts) {
    return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(
      (g) => resolve({ lat: g.coords.latitude, lon: g.coords.longitude, acc: g.coords.accuracy }), reject, opts));
  }

  async function locate() {
    if (!window.isSecureContext) throw new Error("Lokalizacja działa tylko na stronie https albo localhost.");
    if (!navigator.geolocation) throw new Error("Ta przeglądarka nie udostępnia lokalizacji.");
    try {
      return await geoOnce({ enableHighAccuracy: true, timeout: 7000, maximumAge: 60000 });
    } catch (e1) {
      if (e1.code === 1) throw new Error(GEO_HELP[1]);
      try { return await geoOnce({ enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 }); }
      catch (e2) { throw new Error(GEO_HELP[e2.code] || GEO_HELP[2]); }
    }
  }

  /* W Strażniku Grota jest w aplikacji na telefonie — wskazówki o kłódce przy adresie strony i o Windows
     (z samodzielnej wersji przeglądarkowej) nic by tam nie mówiły. Droga do ustawień jest inna na Androidzie
     i na iPhonie, więc wybieramy ją po platformie z Capacitora. */
  const GEO_HELP = MODUL && NA_IOS ? {
    1: "Brak zgody na lokalizację. Włącz ją w Ustawieniach iPhone'a: Ustawienia → Strażnik → Lokalizacja → „Podczas używania aplikacji”. Możesz też wybrać, gdzie jesteś, poniżej.",
    2: "Telefon nie ustalił pozycji. Sprawdź, czy usługi lokalizacji są włączone (Ustawienia → Prywatność i ochrona → Usługi lokalizacji), albo wybierz, gdzie jesteś, poniżej.",
    3: "Ustalanie pozycji trwało zbyt długo. Spróbuj jeszcze raz albo wskaż miejsce na mapie.",
  } : MODUL ? {
    1: "Brak zgody na lokalizację. Włącz ją w ustawieniach telefonu: Aplikacje → Strażnik → Uprawnienia → Lokalizacja. Możesz też wybrać, gdzie jesteś, poniżej.",
    2: "Telefon nie ustalił pozycji. Sprawdź, czy lokalizacja jest włączona (szybkie ustawienia u góry ekranu), albo wybierz, gdzie jesteś, poniżej.",
    3: "Ustalanie pozycji trwało zbyt długo. Spróbuj jeszcze raz albo wskaż miejsce na mapie.",
  } : {
    1: "Brak zgody na lokalizację. Kliknij ikonę kłódki przy adresie strony i zezwól na lokalizację. Na komputerze z Windows sprawdź też: Ustawienia → Prywatność i zabezpieczenia → Lokalizacja (włączona, także dla przeglądarki).",
    2: "Urządzenie nie ustaliło pozycji. Komputer bez GPS korzysta z sieci Wi-Fi — sprawdź, czy lokalizacja jest włączona w systemie.",
    3: "Ustalanie pozycji trwało zbyt długo. Spróbuj jeszcze raz albo wskaż miejsce na mapie.",
  };

  /* ---------- miejsca ---------- */
  /* Schronienia zapisane do miejsca mają być w zasięgu dojścia. Po przeprowadzce te, które zostały
     w starym mieście, nie są już niczyim schronieniem — trzymanie ich kończy się „155 km" na karcie.
     Próg jest luźny: poprawka adresu w obrębie tej samej okolicy niczego nie kasuje. */
  const DALEKIE_SCHRONIENIE_M = 3000;

  const schronieniaWTyle = (pl, pos) => pl.shelters.filter((id) => {
    const p = S.byId.get(id);
    return p && C.distanceM(pos.lat, pos.lon, p.lat, p.lon) > DALEKIE_SCHRONIENIE_M;
  });

  /* Skąd jest położenie miejsca. „wskazane na mapie” bywa zapisane wprost w `addr` (przeniesienie na mapie) —
     tłumaczymy je przy wyświetlaniu, żeby nie zostało po polsku w EN/UK; z GPS pisze „pozycja z telefonu”
     (przegląd 27.12.2026: dom zapisany „Moją pozycją” był opisany „wskazane na mapie”). */
  function opisPolozenia(pl) {
    if (pl.addr && pl.addr !== "wskazane na mapie") return esc(pl.addr);
    return pl.zGps && !pl.addr ? T("pozycja z telefonu") : T("wskazane na mapie");
  }

  function movePlace(pl, pos, extra = {}) {
    const wTyle = schronieniaWTyle(pl, pos);
    if (wTyle.length) {
      const ile = wTyle.length;
      const ileTras = pl.routes ? wTyle.filter((id) => pl.routes[id]).length : 0;
      const najblizsze = Math.min(...wTyle.map((id) => {
        const p = S.byId.get(id); return C.distanceM(pos.lat, pos.lon, p.lat, p.lon);
      }));
      zapytaj({
        tekst: T("Nowe położenie miejsca „{n}” jest daleko od zapisanych tu schronień (najbliższe {d} stąd).", { n: pl.name, d: fmtDist(najblizsze) })
          + "\n\n"
          + (ile === 1 ? T("To schronienie zostanie usunięte z tego miejsca") : T("Zapisane schronienia ({n}) zostaną usunięte z tego miejsca", { n: ile }))
          + (ileTras ? (ileTras === 1 ? T(", razem z nagraną trasą") : T(", razem z nagranymi trasami ({n})", { n: ileTras })) : "") + ". "
          + T("Punkty zostają na mapie — do nowego adresu wybierzesz schronienia na nowo."),
        tak: "Zmień położenie", nie: "Zostaw jak było", grozne: true,
        akcja: () => {
          pl.shelters = pl.shelters.filter((id) => !wTyle.includes(id));
          if (pl.routes) for (const id of wTyle) delete pl.routes[id];
          if (S.route?.own && wTyle.includes(S.route.id)) { S.route = null; drawRoute(); }
          // Notatkę „moje miejsce w tym budynku" zostawiamy — to tekst użytkownika — ale dotyczy starego
          // budynku, więc przestaje być sprawdzona.
          if (pl.spotChecked) pl.spotChecked = false;
          przeniesMiejsce(pl, pos, extra);
        },
      });
      return;
    }
    przeniesMiejsce(pl, pos, extra);
  }

  function przeniesMiejsce(pl, pos, extra) {
    Object.assign(pl, { lat: pos.lat, lon: pos.lon }, extra);
    savePlaces();
    map.flyTo({ center: [pos.lon, pos.lat], zoom: extra.approx ? 14 : 17 });
    render();
  }

  /* Przy zapisie schronienia zapamiętujemy, z którego wykazu PSP pochodziło — wtedy po zmianie
     wykazu wiadomo, czy człowiek wybrał stary obiekt (i trzeba go ostrzec), czy już nowy (i nie
     ma o czym mówić). Zapisy sprzed 1.8.01 tej daty nie mają i wtedy mówimy warunkowo. */
  function zapamietajWykaz(pl, id) {
    if (!S.meta?.data_danych) return;
    pl.wykaz = { ...(pl.wykaz || {}), [id]: S.meta.data_danych };
  }

  function zapomnijWykaz(pl, id) {
    if (pl.wykaz) delete pl.wykaz[id];
  }

  function savePlaces() { writeLS(PLACES_KEY, S.places); drawPlaces(); }
  function guessKind(name) {
    const n = name || "";
    return /przedszk|żłob|zlob/i.test(n) ? "przedszkole" : /szko|uczel|studia|liceum|technikum/i.test(n) ? "szkola"
      : /prac|biur|firm|zakład|zaklad/i.test(n) ? "praca" : /działk|dzialk|domek|altan/i.test(n) ? "dzialka"
      : /mam|tat|rodzic|babc|dziad|brat|siostr|teści|tesci/i.test(n) ? "bliscy" : /dom|mieszk/i.test(n) ? "dom" : "inne";
  }

  function addPlace(name, pos, kind, extra = {}) {
    const k = kind || guessKind(name);
    const pl = { id: "m" + Date.now(), name: name || T(P.PLACE_KINDS[k].label), kind: k, spot: "", spotChecked: false, lat: pos.lat, lon: pos.lon, mode: S.mode, shelters: [], ...extra };
    S.places.push(pl); S.openPlace = pl.id; S.editPlace = null; S.adding = null; S.dodajOtwarte = false; S.newName = ""; savePlaces(); S.tab = "miejsca";
    map.flyTo({ center: [pos.lon, pos.lat], zoom: 14 });
  }

  /* ---------- widoki ---------- */
  // kolor paska przy cytacie zależy od działu poradnika — łatwiej odróżnić zalecenia o tej samej nazwie
  const RULE_COLORS = { "atak-z-powietrza": "#dc2626", schronienia: "#16a34a", ewakuacja: "#2563eb",
    "sygnaly-alarmowe-i-komunikaty-ostrzegawcze": "#d97706", "przygotuj-swoje-otoczenie": "#7c3aed", "plan-na-kryzys": "#0f766e" };
  const KOLOR_INSTRUKCJI = "#0891b2";      // cytaty z „Instrukcji reagowania” — własny kolor paska

  const duzaLitera = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  function rule(id, alert = false, wSekcji = false) {
    const r = C.RULES[id];
    // temat bywa końcówką tytułu („Przygotuj się, zanim wystąpi zagrożenie — zanim wystąpi zagrożenie”)
    const temat = r.temat && !(!wSekcji && C.fold(T(r.title)).includes(C.fold(T(r.temat)))) && T(r.temat);
    const naglowek = wSekcji && temat
      ? esc(duzaLitera(temat))
      : `${esc(T(r.title))}${temat ? ` <span class="rule-temat">— ${esc(temat)}</span>` : ""}`;
    return `<div class="rule${alert ? " alert" : ""}" style="--rc:${RULE_COLORS[r.slug] || KOLOR_INSTRUKCJI}">
      <b>${naglowek}</b>${esc(T("„{tekst}”", { tekst: T(r.text) }))}
      <div class="src">${zrodlo(r)}</div></div>`;
  }

  /* Odnośnik pod cytatem — do „Poradnika bezpieczeństwa” albo do „Instrukcji reagowania” MSWiA, zależnie
     od tego, skąd cytat pochodzi. W języku innym niż polski dopisujemy, że cytat to nasze tłumaczenie:
     oba materiały są tylko po polsku i odnośnik prowadzi do polskiego oryginału. */
  const naszeTlumaczenie = () => (J.jezyk === "pl" ? "" : ` <span class="tl-nasze">· ${esc(T("tłumaczenie nasze, oryginał po polsku"))}</span>`);

  function zrodlo(r) {
    return r.zrodlo === "instrukcja" ? zrodloInstrukcji(r.page) : zrodloPoradnika(r.slug, r.page);
  }

  function zrodloPoradnika(slug, page) {
    return `<a href="${esc(P.url(slug))}" target="_blank" rel="noopener">${esc(T("„Poradnik bezpieczeństwa”, s. {s}", { s: page }))}</a>` + naszeTlumaczenie();
  }

  function zrodloInstrukcji(page) {
    return `<a href="${esc(P.urlInstrukcji())}" target="_blank" rel="noopener">${esc(T("„Instrukcja reagowania” MSWiA, s. {s}", { s: page }))}</a>` + naszeTlumaczenie();
  }

  // Miejsce w budynku zapisane przez użytkownika — jego własna notatka, nie zalecenie Groty.
  function spotCard(pl, alert = false) {
    if (!pl.spot) return "";
    return `<div class="card${alert ? " sel" : ""}"><b>${esc(T("{n}: moje miejsce w budynku", { n: pl.name }))}</b>
      <p>${esc(pl.spot)}</p>
      <p class="small ${pl.spotChecked ? "trust-ok" : "trust-uwaga"}">${pl.spotChecked ? T("Sprawdzone przez Ciebie.") : T("Jeszcze nie sprawdzone na miejscu.")}</p></div>`;
  }

  /* Trzy poziomy zamiast samej liczby: czerwony, póki listy praktycznie nie ma, żółty w trakcie,
     zielony dopiero przy komplecie. Stan przygotowania ma być widoczny, a nie do policzenia w głowie. */
  const PROG_ZOLTY = 0.4;
  const poziomListy = (done, ile) => (!ile ? "pusta" : done >= ile ? "pelna" : done / ile < PROG_ZOLTY ? "pusta" : "wpol");

  // Pozycja listy: sam tekst albo { tekst, ikona } — ikona idzie przed polem wyboru, jak w menu i na kartach.
  const trescPozycji = (x) => (typeof x === "string" ? x : x.tekst);

  function checklist(id, compact = false, ekran = false) {
    const L = P.CHECKLISTS.find((x) => x.id === id); if (!L) return "";
    const done = L.items.filter((_, i) => S.prep[`${id}:${i}`]).length;
    const open = compact || ekran || S.openList === id;
    return `<div class="card lista-${poziomListy(done, L.items.length)}${open && !compact && !ekran ? " sel" : ""}${ekran ? " lista-ekran" : ""}">
      <div class="row">${L.ikona ? I(L.ikona, "lista-ic") : ""}${ekran ? `<h2 class="grow">${esc(T(L.title))}</h2>` : `<b class="grow">${esc(T(L.title))}</b>`}<span class="badge lista-licznik">${done}/${L.items.length}</span>
        ${compact || ekran ? "" : `<button class="btn ghost" data-act="toggle-list" data-id="${esc(id)}">${open ? T("Zwiń") : T("Otwórz")}</button>`}</div>
      ${open ? `${L.intro ? `<p class="small muted">${esc(T("„{tekst}”", { tekst: T(L.intro) }))}</p>` : ""}
        ${L.items.map((x, i) => `<label class="chk chk-lista" style="margin:6px 0"><input type="checkbox" data-act="prep" data-key="${esc(id)}:${i}"${S.prep[`${id}:${i}`] ? " checked" : ""}>${typeof x === "object" && x.ikona ? I(x.ikona, "poz-ic") : `<span class="poz-ic"></span>`}<span>${esc(T("„{tekst}”", { tekst: T(trescPozycji(x)) }))}</span></label>`).join("")}
        <div class="src small muted">${L.zrodlo === "instrukcja" ? zrodloInstrukcji(L.page) : zrodloPoradnika(L.slug, L.page)}</div>` : ""}
    </div>`;
  }


  function addToPlace(p) {
    if (!S.places.length) return "";
    return `<div class="add-to"><span class="small muted">${T("Zapisz jako schronienie dla:")}</span><div class="chips">${S.places.map((pl) => {
      const has = pl.shelters.includes(p.id), full = !has && pl.shelters.length >= 3;
      return `<button type="button" class="chip${has ? " on" : ""}" data-act="toggle-shelter" data-place="${esc(pl.id)}" data-id="${esc(p.id)}"${full ? ` disabled title="${esc(T("To miejsce ma już 3 schronienia"))}"` : ""}>
        ${kindBadge(pl.kind, "sm")}${esc(pl.name)}${has ? I("check", "chip-check") : ""}</button>`;
    }).join("")}</div></div>`;
  }

  /* ---------- zdjęcie z góry (ortofotomapa GUGiK) ----------
     Usługa GUGiK zawodzi na dwa sposoby (22.09.2026): StandardResolution część zapytań zbywa 404 (losowo, zależnie
     od serwera za równoważeniem ruchu), a HighResolution odpowiada, ale po 5–20 s. Dlatego: do PROB_ORTO szybkich
     prób StandardResolution (każda z innym adresem, żeby nie dostać zapamiętanego 404), potem jedna próba
     HighResolution z limitem czasu. Adres, który zadziałał, zapamiętujemy dla punktu — panel jest przerysowywany
     często i bez tego każde przerysowanie zaczynałoby próby od nowa. Warunki usługi wykluczają pobieranie hurtowe
     i kolekcjonowanie obrazów: to wciąż jedno zdjęcie oglądane przez człowieka, niczego nie zapisujemy.
     Starsze Androidy nie znały korzenia certyfikatu serwera — to naprawia network_security_config w aplikacji. */
  const PROB_ORTO = 5, LIMIT_WOLNEGO_MS = 25000;
  const ortoDziala = new Map();                  // id punktu → adres, który się wczytał
  const ortoPadlo = new Set();                   // id punktów, dla których wszystkie próby zawiodły (do końca sesji)

  function zdjecieZGory(p, podpis) {
    const blad = ortoPadlo.has(p.id);
    const src = ortoDziala.get(p.id) || C.orthoUrl(p);
    return `<figure class="ortho${blad ? " err" : ""}" data-orto="${esc(p.id)}">${blad ? "" : `<img loading="lazy" alt="${esc(T("Zdjęcie z góry okolicy punktu"))}" src="${esc(src)}" data-proba="0">`}<span class="ortho-dot"></span>
      <figcaption><span class="ortho-err">${esc(T("Zdjęcie z góry niedostępne (brak sieci albo usługa GUGiK nie odpowiada)."))} </span>${esc(T(podpis))}</figcaption></figure>`;
  }

  function ortoNastepnaProba(img) {
    const fig = img.closest("figure.ortho"), id = fig?.dataset.orto, p = id && S.byId.get(id);
    if (!p) return;
    const proba = Number(img.dataset.proba || 0) + 1;
    img.dataset.proba = String(proba);
    if (proba < PROB_ORTO) { img.src = C.orthoUrl(p, { proba }); return; }
    if (proba === PROB_ORTO) {
      img.src = C.orthoUrl(p, { proba, wolny: true });
      // wolny serwer nie może trzymać karty w nieskończoność — po limicie uznajemy, że zdjęcia nie ma
      setTimeout(() => { if (img.isConnected && !img.complete) { img.removeAttribute("src"); ortoNastepnaProba(img); } }, LIMIT_WOLNEGO_MS);
      return;
    }
    ortoPadlo.add(id);
    fig.classList.add("err");
  }

  // Zdarzenia load/error obrazków nie bąbelkują — łapiemy je w fazie przechwytywania na panelu.
  panel.addEventListener("error", (e) => { if (e.target.matches?.("figure.ortho img")) ortoNastepnaProba(e.target); }, true);
  panel.addEventListener("load", (e) => {
    const img = e.target;
    if (!img.matches?.("figure.ortho img")) return;
    const id = img.closest("figure.ortho").dataset.orto;
    if (id && img.naturalWidth) ortoDziala.set(id, img.currentSrc || img.src);
  }, true);

  function shelterCard(p, o = {}) {
    const acc = C.ACCESS[p.dostep] || C.ACCESS.nieznany;
    const t = C.trustLabel(p);
    const mode = o.mode || S.mode;
    const from = o.origin || S.userPos || o.distFrom;
    const dist = from ? C.distanceM(from.lat, from.lon, p.lat, p.lon) : null;
    return `<div class="card${o.sel ? " sel" : ""}">
      <div class="row"><div class="grow"><b>${esc(p.adres)}</b><div class="muted small">${esc(T("gm. {g}", { g: p.gmina }))} · ${esc(p.id)}</div></div>
        ${o.num ? `<span class="badge">${o.num}</span>` : ""}</div>
      ${objectLine(p)}
      <p><span class="badge b${esc(p.dostep)}">${esc(T(acc.label))}</span> <span class="muted small">${esc(acc.note && T(acc.note))}</span></p>
      ${dist != null ? `<p>${o.origin || (!S.userPos && o.distFrom) ? T("{d} od miejsca", { d: fmtDist(dist) }) : T("{d} od Ciebie", { d: fmtDist(dist) })} · ${esc(trybNazwa(mode).toLowerCase())}: ${estText(C.estimateMin(dist, mode))}</p>` : ""}
      <p class="small trust-${t.level}">${esc(t.text)}</p>
      ${warunkiPodziemia(p, "podziemia-karta")}
      ${C.flagMessages(p).length ? notkaOBledach("bledy-karta") : ""}
      ${o.photo === false ? "" : zdjecieZGory(p, "Zdjęcie z góry, ok. 140 m szerokości · punkt w środku · ortofotomapa GUGiK")}
      <div class="row">
        <a class="btn" target="_blank" rel="noopener" href="${esc(C.directionsUrl(p, mode, o.origin || navOrigin()))}">${o.origin ? T("Przećwicz trasę") : T("Prowadź")}</a>
        <a class="btn ghost" target="_blank" rel="noopener" href="${esc(svUrl(p))}">Street View</a>
        ${o.extra || ""}
      </div>
      ${o.trasa ? `<button class="btn ghost szeroki" data-act="rysuj-trase" data-id="${esc(p.id)}"${S.rysujeTrase ? " disabled" : ""}>
          ${I("route")}${S.rysujeTrase ? T("Ustalam pozycję…") : T("Narysuj trasę tutaj, na mapie Groty")}</button>
        <p class="small muted">${T("„Prowadź\" otwiera nawigację w telefonie. Bez internetu albo bez tej aplikacji nawigacja nie ruszy — wtedy ten guzik rysuje trasę orientacyjną na mapie Groty, z tego, co telefon ma u siebie.")}</p>
        ${S.trasaBlad ? `<p class="sim">${esc(T(S.trasaBlad))}</p>` : ""}
        ${routeInfo(p)}` : ""}
      ${o.after || ""}
    </div>`;
  }

  const ACCESS_ITEMS = [["24h", "Całodobowo"], ["godziny", "W godzinach"], ["na_zadanie", "Na żądanie"]];
  const TRUST_ITEMS = [[0, "Sprawdzone", "#94a3b8"], [1, "Do sprawdzenia", "#d97706"], [2, "Wątpliwe", "#dc2626"]];

  /* Część szpilek w zbiorze PSP stoi obok budynku, a pojedyncze poza miejscowością z adresu. To błąd
     źródła, powielany przez każdego, kto ten zbiór przetwarza — mówimy o tym wprost przy punkcie,
     przy filtrze i w „Zasadach", zamiast po cichu przesuwać punkty albo je chować. */
  let watpliwychIle = null;      // liczymy raz na wczytanie danych, nie przy każdym rysowaniu panelu
  function ileWatpliwych() {
    const c = S.counts && S.counts.trust;
    if (c && c[2]) return c[2];
    if (watpliwychIle == null) watpliwychIle = S.points.reduce((n, p) => n + (C.isDoubtful(p) ? 1 : 0), 0);
    return watpliwychIle;
  }

  /* Rozwijane sekcje (<details>) pamiętają, czy są otwarte. Panel jest przerysowywany w całości przy każdej
     zmianie stanu — pozycja, trasa, alarm, wczytanie mapy — i bez tego sekcja zwijała się sama po kilku
     sekundach, choć człowiek jej nie dotknął (zgłoszenie usera 22.09). Zwija się tylko po dotknięciu. */
  const otwarteSekcje = new Set();
  const rozwin = (klucz) => ` data-sekcja="${klucz}"${otwarteSekcje.has(klucz) ? " open" : ""}`;
  // zdarzenie toggle nie bąbelkuje — łapiemy je w fazie przechwytywania
  panel.addEventListener("toggle", (e) => {
    const k = e.target.dataset?.sekcja;
    if (!k) return;
    if (e.target.open) otwarteSekcje.add(k); else otwarteSekcje.delete(k);
  }, true);

  function notkaOBledach(klucz) {
    return `<details class="bledy small"${rozwin(klucz)}>
      <summary>${T("Skąd biorą się przesunięte punkty?")}</summary>
      <p>${T("Adresy i współrzędne pochodzą z publicznego zbioru Komendy Głównej PSP — tego samego, z którego korzystają inne aplikacje i serwisy. {ile} z {wszystkie} punktów ma oznaczone wątpliwe położenie: najczęściej szpilka stoi obok budynku — na podwórku, parkingu albo trawniku — rzadziej wskazuje miejsce poza miejscowością z adresu albo w innej gminie. <b>To błąd w danych źródłowych</b> i w tym, jak są dalej przetwarzane — nie w Grocie.",
        { ile: J.liczba(ileWatpliwych()), wszystkie: J.liczba(S.points.length) })}</p>
      <p>${T("Grota takich punktów nie przesuwa po cichu ani nie ukrywa: oznacza je obwódką, nie poleca jako pierwszych i pisze, co stoi najbliżej szpilki. Szukaj w terenie tego budynku, nie samej szpilki.")}</p>
    </details>`;
  }

  // krótkie podsumowanie na przycisku: ile punktów widać i jakim środkiem liczymy czas
  function filterSummary() {
    const F = S.filter, gr = activeGroups(F.grupy);
    const all = F.dostep.length === ACCESS_ITEMS.length && F.trust.length === TRUST_ITEMS.length && gr.length === ALL_GROUPS.length;
    const vis = all ? S.points.length : visibleCount();
    return `<span class="small muted">${T("{n} pkt", { n: J.liczba(vis) })} · ${esc(trybKrotko(S.mode).toLowerCase())}</span>`;
  }

  function legendFilter() {
    const F = S.filter, c = S.counts || { dostep: {}, trust: {}, grupa: {} };
    const all = F.dostep.length === 3 && F.trust.length === 3 && !F.grupy;
    const topAll = F.dostep.length === 3 && F.trust.length === 3;
    const gr = activeGroups();
    const fmt = (x) => J.liczba(x || 0);
    const vis = visibleCount();
    return `<div class="filter">
      <div class="filter-head"><span class="small muted">${T("Pokaż na mapie")}</span>
        <button type="button" class="chip${topAll ? " on" : ""}" data-act="filter-all" aria-pressed="${topAll}">${T("Pokaż wszystkie")}</button></div>
      <div class="filter-row">${ACCESS_ITEMS.map(([k, label]) => `<button type="button" class="fchip${F.dostep.includes(k) ? " on" : ""}" data-act="filter" data-group="dostep" data-val="${k}" aria-pressed="${F.dostep.includes(k)}">
        ${znakDostepu(k)}<span>${T(label)}</span><small>${fmt(c.dostep[k])}</small></button>`).join("")}</div>
      <div class="filter-row">${TRUST_ITEMS.map(([k, label, color]) => `<button type="button" class="fchip${F.trust.includes(k) ? " on" : ""}" data-act="filter" data-group="trust" data-val="${k}" aria-pressed="${F.trust.includes(k)}">
        <i class="ring" style="border-color:${color}"></i><span>${T(label)}</span><small>${fmt(c.trust[k])}</small></button>`).join("")}</div>
      ${notkaOBledach("bledy-filtr")}
      <div class="filter-head filter-sub"><span class="small muted">${T("Rodzaj budynku (wg OpenStreetMap)")}</span>
        <button type="button" class="chip${F.grupy ? "" : " on"}" data-act="filter-groups-all" aria-pressed="${!F.grupy}">${T("Pokaż wszystkie")}</button></div>
      <div class="type-row">${TYPE_GROUPS.map(([k, label, icon]) => `<button type="button" class="tchip${gr.includes(k) ? " on" : ""}" data-act="filter-group" data-val="${k}" aria-pressed="${gr.includes(k)}" title="${esc(T(label))}">
        ${I(icon)}<span>${esc(T(label))}</span><small>${fmt(c.grupa[k])}</small></button>`).join("")}</div>
      <p class="small muted">${T("Każdy przycisk włącza lub wyłącza swoją grupę. „Pokaż wszystkie” zaznacza wszystko, a naciśnięte ponownie — odznacza.")}</p>
      <p class="small muted">${all ? T("Widać wszystkie punkty.") : vis ? T("Widać {n} z {wszystkie} punktów.", { n: fmt(vis), wszystkie: fmt(S.points.length) }) : `<b>${T("Nic nie jest zaznaczone — mapa nie pokazuje żadnego punktu.")}</b>`} ${T("Filtr dotyczy tylko mapy — „Teraz” zawsze szuka wśród wszystkich sprawdzonych punktów.")}</p>
    </div>`;
  }

  /* Lista najbliższych punktów. Mapy nie da się przejść czytnikiem ekranu ani klawiaturą: szpilki nie
     mają fokusu i nie mają tekstu. Ta sama zawartość musi być do przeczytania i do wybrania z listy,
     z tymi samymi filtrami i w tej samej kolejności co na mapie — inaczej lista mówiłaby co innego
     niż to, co widzi obok osoba widząca. */
  function listaPunktow() {
    const F = S.filter, c = map.getCenter();
    const skad = S.userPos
      ? { lat: S.userPos.lat, lon: S.userPos.lon, opis: S.posLabel || T("Twoja pozycja") }
      : { lat: c.lat, lon: c.lng, opis: T("środek mapy") };
    const poziom = (p) => (C.isDoubtful(p) ? 2 : C.flagMessages(p).length ? 1 : 0);
    const widoczne = pointsFor(F.dostep, F.grupy).filter((p) => F.trust.includes(poziom(p)));
    if (!widoczne.length) return `<p class="sim">${T("Filtr nie przepuszcza żadnego punktu — zaznacz więcej rodzajów w „Filtry i widok”.")}</p>`;
    const lista = C.nearest(widoczne, skad.lat, skad.lon, { limit: 15, mode: S.mode });
    return `<p class="small muted">${T("Odległości liczone od: {skad}. Od najbliższego. To te same punkty, które widać na mapie.", { skad: esc(skad.opis) })}</p>
      <ul class="lista-punktow" aria-labelledby="lista-naglowek">${lista.map((k, i) => {
        const p = k.p, acc = C.ACCESS[p.dostep] || C.ACCESS.nieznany, t = C.trustLabel(p);
        const rodzaj = p.obiekt && p.obiekt.kod !== "budynek" ? T(p.obiekt.etykieta) : "";
        const czyta = T("{a}. Odległość {d}, {czas}. Dostęp: {dostep}.{rodzaj} {pewnosc}", {
          a: p.adres, d: fmtDist(k.distM), czas: estText(k.estMin), dostep: T(acc.label),
          rodzaj: rodzaj ? " " + T("Rodzaj: {r}.", { r: rodzaj }) : "", pewnosc: t.text });
        return `<li><button type="button" class="opt-open lista-poz" data-act="lista-wybierz" data-id="${esc(p.id)}" aria-label="${esc(czyta)}">
          <span class="badge">${i + 1}</span>
          <span class="grow"><b>${esc(p.adres)}</b><span class="small muted">${fmtDist(k.distM)} · ${estText(k.estMin)} · ${esc(T(acc.label))}${rodzaj ? ` · ${esc(rodzaj)}` : ""}</span></span>
          ${t.level === "watpliwe" ? `<span class="badge bwatpliwe">${T("wątpliwe")}</span>`
            : t.level === "uwaga" ? `<span class="badge buwaga">${T("do sprawdzenia")}</span>` : ""}
        </button></li>`;
      }).join("")}</ul>
      <p class="small muted">${T("Wybranie punktu z listy otwiera jego kartę z adresem, trasą i ostrzeżeniami — tak samo jak dotknięcie szpilki.")}</p>`;
  }

  /* Karta wybranego punktu na ekranie Mapa (MIX B+C). Kolejność pod trzy wysokości panelu: na niskim widać
     adres, odległość i — dla punktu z uwagą — poziom pewności; na średnim rodzaj obiektu, dostęp i akcje;
     na wysokim zdjęcie z góry, gminę i ID oraz zapis do miejsca. Treść ta sama co w shelterCard. */
  function kartaPunktuMapy(p) {
    const acc = C.ACCESS[p.dostep] || C.ACCESS.nieznany, t = C.trustLabel(p), mode = S.mode;
    const dist = S.userPos ? C.distanceM(S.userPos.lat, S.userPos.lon, p.lat, p.lon) : null;
    const wysoki = poziomArkusza() === "wysoki";
    return `<div class="sel-point karta-punktu">
      <div class="row karta-gora"><span class="grow karta-etykieta">${I("map-pin")}${T("Wybrany punkt")}</span>
        <button type="button" class="btn ghost place-btn icon-only tylko-telefon" data-act="arkusz" data-poziom="${wysoki ? "sredni" : "wysoki"}"
          aria-label="${esc(wysoki ? T("Zmniejsz panel") : T("Powiększ panel"))}" title="${esc(wysoki ? T("Zmniejsz panel") : T("Powiększ panel"))}">${I(wysoki ? "chevron-down" : "chevron-up")}</button>
        <button type="button" class="btn ghost place-btn icon-only" data-act="clear-sel" title="${T("Zamknij")}" aria-label="${T("Zamknij kartę punktu")}">${I("x")}</button></div>
      <h2 class="karta-adres">${esc(p.adres)}</h2>
      ${dist != null ? `<p class="karta-odl">${I(MODE_ICONS[mode])}<span><b>${T("{d} od Ciebie", { d: fmtDist(dist) })}</b> · ${esc(trybNazwa(mode).toLowerCase())}: ${estText(C.estimateMin(dist, mode))}</span></p>` : ""}
      ${t.level !== "ok" ? `<p class="small trust-${t.level}">${esc(t.text)}</p>` : ""}
      <div class="karta-obiekt">${objectLine(p) || `<span></span>`}<span class="badge b${esc(p.dostep)}">${esc(T(acc.label))}</span></div>
      ${acc.note ? `<p class="small karta-dostep">${esc(T(acc.note))}</p>` : ""}
      ${t.level === "ok" ? `<p class="small trust-ok">${I("shield-check")} ${esc(t.text)}</p>` : ""}
      ${warunkiPodziemia(p, "podziemia-karta")}
      ${C.flagMessages(p).length ? notkaOBledach("bledy-karta") : ""}
      <div class="row karta-akcje">
        <a class="btn" target="_blank" rel="noopener" href="${esc(C.directionsUrl(p, mode, navOrigin()))}">${I("navigation")}${T("Prowadź")}</a>
        <a class="btn ghost" target="_blank" rel="noopener" href="${esc(svUrl(p))}">${I("eye")}Street View</a>
      </div>
      <button class="btn ghost szeroki" data-act="rysuj-trase" data-id="${esc(p.id)}"${S.rysujeTrase ? " disabled" : ""}>
        ${I("route")}${S.rysujeTrase ? T("Ustalam pozycję…") : T("Narysuj trasę tutaj, na mapie Groty")}</button>
      ${S.trasaBlad ? `<p class="sim">${esc(T(S.trasaBlad))}</p>` : ""}
      ${routeInfo(p)}
      <p class="small muted">${T("„Prowadź\" otwiera nawigację w telefonie. Bez internetu albo bez tej aplikacji nawigacja nie ruszy — wtedy ten guzik rysuje trasę orientacyjną na mapie Groty, z tego, co telefon ma u siebie.")}</p>
      ${zdjecieZGory(p, "Zdjęcie z góry, ok. 140 m szerokości · punkt w środku · ortofotomapa GUGiK")}
      <p class="muted small">${esc(T("gm. {g}", { g: p.gmina }))} · ${esc(p.id)}</p>
      ${addToPlace(p)}
    </div>`;
  }

  /* Kafle narzędzi pod mapą: Sprawdź trasę, Filtry i widok, Lista. Otwarte narzędzie zastępuje kafle
     własną sekcją z „Schowaj” — panel ma wtedy wysoką wysokość (kontekstArkusza). */
  function kafleMapy(bezTrasy) {
    const kafel = (act, ikona, tekst, otw, extra = "") => `<button type="button" class="kafel" data-act="${act}" aria-expanded="${otw}"${extra}>${I(ikona)}<span>${T(tekst)}</span></button>`;
    return `<div class="kafle-mapy${bezTrasy ? " dwa" : ""}">
      ${bezTrasy ? "" : kafel("spr-open", "route", "Sprawdź trasę", S.sprOpen)}
      ${kafel("map-tools", "sliders-horizontal", "Filtry i widok", S.mapToolsOpen)}
      ${kafel("lista-toggle", "list", "Lista", S.listaOpen, ` aria-label="${esc(T("Najbliższe punkty jako lista"))}"`)}
    </div>`;
  }

  function sekcjaNarzedzia(tytul, act, tresc, id = "") {
    return `<div class="sekcja-narzedzia">
      <div class="row sekcja-gora"><h2 class="grow"${id ? ` id="${id}" tabindex="-1"` : ""}>${T(tytul)}</h2>
        <button type="button" class="btn ghost place-btn" data-act="${act}" aria-expanded="true">${I("x")}${T("Schowaj")}</button></div>
      ${tresc}</div>`;
  }

  function viewMapa() {
    const p = S.selectedId && S.byId.get(S.selectedId);
    const n = S.points.length;
    const sprWidac = !!(S.sprOpen || S.spr || S.sprZ), otwarte = S.mapToolsOpen || S.listaOpen;
    const start = !p && !otwarte && !sprWidac;
    return `${p ? kartaPunktuMapy(p) : ""}
      ${S.dataError ? `<div class="warn-box"><b>${esc(T(S.dataError))}</b>
        <button type="button" class="btn" data-act="dane-ponow">${I("refresh-cw")}${T("Spróbuj ponownie")}</button></div>` : ""}
      ${start ? `<div class="row mapa-naglowek"><h2 class="grow">${T("Mapa punktów")}</h2>${filterSummary()}</div>` : ""}
      ${sprWidac && !otwarte ? sprCard() : ""}
      ${S.mapToolsOpen ? sekcjaNarzedzia("Filtry i widok", "map-tools", `${n ? legendFilter() : ""}
        <h3>${T("Środek transportu")}</h3>${modeButtons()}
        ${S.mode === "driving" ? rule("P-AUTO") : ""}
        <p class="muted small">${T("Źródło: {zrodlo}; dane z {data}. Dane nie zawierają liczby miejsc ani rodzaju obiektu (schron / ukrycie / miejsce doraźne).", { zrodlo: esc(T(S.meta?.zrodlo || "")), data: esc(S.meta?.data_danych || "") })}</p>
        <button type="button" class="btn ghost szeroki" data-act="lista-toggle" aria-expanded="false">${I("list")}<span class="grow">${T("Lista")}</span></button>`) : ""}
      ${S.listaOpen && !S.mapToolsOpen ? sekcjaNarzedzia("Najbliższe punkty", "lista-toggle", listaPunktow(), "lista-naglowek") : ""}
      ${otwarte ? "" : kafleMapy(sprWidac)}
      ${start ? `<p class="muted small">${n ? T("Dotknij punktu na mapie — jego karta pojawi się tutaj.") : T("Wczytuję dane…")}</p>` : ""}
      ${S.infoSchrony && !p && !otwarte ? `<div class="card info-card">
        <div class="row"><b class="grow">${T("Czemu nie ma tu „schronów”?")}</b>
          <button class="btn ghost place-btn icon-only" data-act="info-off" title="${T("Zamknij")}" aria-label="${T("Zamknij informację")}">${I("x")}</button></div>
        <p class="small">${T("Publiczne dane PSP nie rozróżniają schronu, ukrycia i miejsca doraźnego schronienia — pełna ewidencja (CEOZO) z mocy ustawy nie jest informacją publiczną.")}</p>
        <button class="btn ghost" data-act="info-more">${I("book-open")}${T("Wyjaśnienie i źródła")}</button>
      </div>` : ""}`;
  }

  /* Pola tekstowe zapisują się same: pół sekundy po ostatnim znaku i w chwili opuszczenia pola.
     Był przy nich przycisk „Zapisz”, ale niczego nie dodawał — użytkownicy brali go za zatwierdzenie
     sąsiedniego pola wyboru. Potwierdzeniem jest wskaźnik przy nagłówku. */
  function saveState(field) {
    const f = S.savedFlash;
    return `<span class="save-state" id="st-${esc(field)}">${f && f.field === field && Date.now() - f.at < 4000 ? `${I("check")}${T("Zapisano")}` : ""}</span>`;
  }

  function placeSummary(pl, saved) {
    // zmiana w wykazie musi być widać na zwiniętej karcie — inaczej człowiek nie ma powodu jej otworzyć
    const zmian = S.points.length ? C.zmienioneSchronienia(pl, S.byId, S.meta?.przeniesione || {}, S.meta?.pominiete || {})
      .filter((z) => !uznane(pl).has(kluczZmiany(z))).length : 0;
    // schronienia i trasy są wypisane pod spodem; liczba zostaje tylko do czasu wczytania punktów
    return `${esc(pl.addr || T(P.PLACE_KINDS[pl.kind]?.label || ""))} · ${esc(trybNazwa(pl.mode))}${S.points.length ? "" : ` · ${T("schronienia: {n}/3", { n: pl.shelters.length })}`}${
      zmian ? `<br><span class="trust-uwaga">${I("triangle-alert")}${zmian === 1 ? T("zapisane schronienie wymaga sprawdzenia") : T("zapisane schronienia wymagają sprawdzenia ({n})", { n: zmian })}</span>` : ""}`;
  }

  /* Ostrzeżenie o zapisanym schronieniu, które po nowym wykazie PSP jest czym innym. Pokazujemy je
     przy miejscu, którego dotyczy, i nie znika samo: dopóki człowiek nie wybierze nowego schronienia
     albo świadomie nie potwierdzi, że zostawia stare. Niczego nie kasujemy za niego — to jego wybór
     i jego plan na alarm. Tekst ma mówić wprost, skąd się to wzięło i co trzeba zrobić. */
  /* „Zostawiam jak jest” dotyczy KONKRETNEJ zmiany, nie punktu na zawsze: w kluczu jest data wykazu,
     w którym punkt się przesunął. Gdy PSP przepisze go jeszcze raz, klucz będzie inny i ostrzeżenie
     wróci — wcześniej obiecywał to komentarz, a kod zapamiętywał sam identyfikator i milczał już zawsze. */
  const kluczZmiany = (z) => `${z.id}|${z.zmienionyWWykazie || z.powod}`;
  function uznane(pl) { return new Set(pl.uznaneZmiany || []); }

  /* Nagrana trasa jest nieaktualna, gdy punkt się przesunął, a ona kończy się tam, gdzie był.
     Dwa warunki, oba potrzebne:
       • coś się w wykazie zmieniło — bo nagrywanie pozwala świadomie zapisać trasę kończącą się
         dalej niż 100 m od schronienia („Zapisz mimo to” w recSave) i taka trasa jest w porządku,
         dopóki punkt stoi w miejscu; bez tego warunku nazwalibyśmy ją nieaktualną bez powodu,
       • koniec trasy leży daleko od dzisiejszego położenia punktu — bo trasa nagrana już PO
         przesunięciu jest dobra i blokowanie jej byłoby stratą dla kogoś, kto ją przeszedł. */
  const TRASA_PRZY_CELU_M = 300;
  function trasaDoStarego(pl, id) {
    const tr = pl.routes?.[id], p = S.byId.get(id);
    if (!tr) return false;
    if (!p) return true;                                   // punktu nie ma — trasa prowadzi donikąd
    if (!S.meta?.przeniesione?.[id]) return false;          // wykaz niczego tu nie zmienił
    const koniec = tr.coords?.[tr.coords.length - 1];
    if (!koniec) return false;
    return C.distanceM(koniec[1], koniec[0], p.lat, p.lon) > TRASA_PRZY_CELU_M;
  }

  function ostrzezenieZmian(pl) {
    const zmiany = C.zmienioneSchronienia(pl, S.byId, S.meta?.przeniesione || {}, S.meta?.pominiete || {}).filter((z) => !uznane(pl).has(kluczZmiany(z)));
    if (!zmiany.length) return "";
    const data = S.meta?.data_danych ? ` ${T("z {d}", { d: esc(S.meta.data_danych) })}` : "";
    const pozycje = zmiany.map((z) => {
      const maTrase = trasaDoStarego(pl, z.id);
      if (z.powod === "znikl") {
        return `<li><b>${T("Tego punktu nie ma już w wykazie PSP{d}.", { d: data })}</b> ${T("Musisz wybrać inne miejsce schronienia.")}
          ${maTrase ? " " + T("Nagrana do niego trasa jest nieaktualna.") : ""}</li>`;
      }
      if (z.powod === "pominiety") {
        return `<li><b>${esc(z.adres)}.</b> ${T("Ten punkt jest pominięty: współrzędne z wykazu PSP prowadzą do innego województwa niż jego adres.")} ${T("Musisz wybrać inne miejsce schronienia.")}
          ${maTrase ? " " + T("Nagrana do niego trasa jest nieaktualna.") : ""}</li>`;
      }
      const gdzieByl = z.byl ? (z.bylaGmina ? `${esc(z.byl)}, ${T("gm. {g}", { g: esc(z.bylaGmina) })}` : esc(z.byl)) : null;
      const ile = fmtDist(z.przesuniecieM ?? z.odMiejscaM);
      const kiedy = z.zmienionyWWykazie ? esc(z.zmienionyWWykazie) : null;
      /* Dwie różne daty: `zWykazu` to wykaz, w którym pod tym numerem stał jeszcze stary adres,
         a `zmienionyWWykazie` to ten, w którym stanął nowy. Pomylenie ich dawało zdanie
         „w wykazie z 26.10 był X. W wykazie z 26.10 jest Y”, czyli ten sam wykaz po obu stronach. */
      const kiedyByl = z.zWykazu ? esc(z.zWykazu) : null;
      /* Wiemy, z którego wykazu pochodzi zapis (od 1.8.01), czy nie wiemy (starsze zapisy) — i tylko
         w pierwszym przypadku wolno powiedzieć wprost „zapisane tu było X”. Bez tej wiedzy mówimy
         warunkowo, bo punkt mógł zostać wybrany już po zmianie i wtedy nic się dla człowieka nie stało. */
      const pewne = !!z.zapisanoZWykazu;
      const trescPrzeniesiony = pewne
        ? `<b>${T("Zapisane tu schronienie: {stary}.", { stary: gdzieByl })}</b> ${T("W wykazie PSP{d} pod tym samym numerem jest teraz inny obiekt: {nowy} — {ile} dalej.", { d: data, nowy: esc(z.punkt.adres), ile })}`
        : `${kiedyByl
            ? T("W wykazie PSP z {kiedy} pod tym numerem był: {stary}.", { kiedy: kiedyByl, stary: gdzieByl })
            : T("Pod tym numerem był wcześniej: {stary}.", { stary: gdzieByl })} ${T("W wykazie{d} jest tu: {nowy} — {ile} dalej.", { d: data, nowy: esc(z.punkt.adres), ile })} <b>${T("Jeśli zapisano tu {stary}, wybór nowego miejsca schronienia jest konieczny.", { stary: gdzieByl })}</b>`;
      const trescPoprawiony = pewne
        ? `<b>${T("Zapisane tu schronienie: {nowy}.", { nowy: esc(z.punkt.adres) })}</b> ${T("PSP poprawiło w wykazie{d} jego położenie — punkt jest teraz {ile} od miejsca, w którym był przy zapisie.", { d: data, ile })}`
        : `${T("PSP poprawiło w wykazie z {kiedy} położenie tego punktu — stał {ile} stąd, a adres pozostał ten sam: {nowy}.", { kiedy, ile, nowy: esc(z.punkt.adres) })} <b>${T("Jeśli zapisano go wcześniej, sprawdź na mapie, czy to wciąż właściwe miejsce.")}</b>`;
      return `<li>${z.powod === "przeniesiony" ? trescPrzeniesiony : trescPoprawiony}
        ${z.zamkniete ? " " + (z.powod === "przeniesiony"
            ? T("Nowy obiekt jest <b>zamknięty („Na żądanie”)</b> — otwiera go zarządca.")
            : T("Ten punkt jest <b>zamknięty („Na żądanie”)</b> — otwiera go zarządca.")) : ""}
        ${maTrase ? " " + T("Nagrana trasa kończy się gdzie indziej niż dzisiejsze położenie punktu — jest nieaktualna.") : ""}
        ${pewne ? `<br><b>${T("Wybór nowego miejsca schronienia jest konieczny.")}</b>` : ""}</li>`;
    }).join("");
    return `<div class="card sim zmiana-psp" role="alert">
      <b>${I("triangle-alert")}${T("Zmienił się wykaz PSP — sprawdź zapisane schronienia")}</b>
      <ul class="small">${pozycje}</ul>
      <div class="row">
        <button class="btn" data-act="wybierz-schronienie" data-id="${esc(pl.id)}">${I("shield-alert")}${T("Wybierz nowe schronienie")}</button>
        <button class="btn ghost" data-act="zmiany-uznane" data-id="${esc(pl.id)}">${T("Zostawiam jak jest")}</button></div>
      <p class="small muted">${T("Nic nie usunęliśmy — decyzja należy do Ciebie. To ostrzeżenie zostanie, dopóki nie wybierzesz nowego schronienia albo nie potwierdzisz, że zostawiasz dotychczasowe.")}</p>
    </div>`;
  }

  /* Schronienie zapisane przy miejscu (przebudowa 21.12.2026, zgłoszenie: „zniknęła opcja własnej trasy”).
     Na wierzchu to, co potrzebne w alarmie: adres, dostęp, odległość, własna trasa. Notatka, zdjęcie
     i uwagi do punktu są o jedno dotknięcie dalej. */
  function kartaMojego(pl, p, i) {
    const acc = C.ACCESS[p.dostep] || C.ACCESS.nieznany, t = C.trustLabel(p);
    const dist = C.distanceM(pl.lat, pl.lon, p.lat, p.lon), klucz = `${pl.id}|${p.id}`, otwarte = S.mojeOtwarte === klucz;
    const nota = `note-${esc(pl.id)}-${esc(p.id)}`, ids = `data-place="${esc(pl.id)}" data-id="${esc(p.id)}"`;
    return `<div class="card moje">
      <div class="moje-gora"><span class="moje-nr">${i + 1}</span><div class="grow"><b>${esc(p.adres)}</b>
        <span class="small muted">${T("{d} od miejsca", { d: fmtDist(dist) })} · ${esc(trybNazwa(pl.mode).toLowerCase())}: ${estText(C.estimateMin(dist, pl.mode))}</span>
        <span><span class="badge b${esc(p.dostep)}">${esc(T(acc.label))}</span></span></div></div>
      ${objectLine(p)}
      ${recBlock(pl, p)}
      <div class="row">
        <a class="btn ghost" target="_blank" rel="noopener" href="${esc(C.directionsUrl(p, pl.mode, pl))}">${T("Prowadź")}</a>
        <button type="button" class="btn ghost" data-act="moje-wiecej" ${ids} aria-expanded="${otwarte}">${T("Notatka i szczegóły")}${I(otwarte ? "chevron-up" : "chevron-down")}</button></div>
      ${otwarte ? `<div class="moje-wiecej">
        <label class="small muted" for="${nota}">${I("key-round")} ${T("Jak wejść — godziny, kto otwiera, kontakt do zarządcy (Twoja notatka)")} ${saveState(`note-${pl.id}-${p.id}`)}</label>
        <textarea id="${nota}" data-note-place="${esc(pl.id)}" data-note-id="${esc(p.id)}" rows="2" style="width:100%"
          placeholder="${esc(T("np. administrator osiedla, tel. …; otwarte 7–15"))}">${esc(pl.access?.[p.id] || "")}</textarea>
        <p class="small muted">${esc(T("gm. {g}", { g: p.gmina }))} · ${esc(p.id)}${acc.note ? ` · ${esc(T(acc.note))}` : ""}</p>
        <p class="small trust-${t.level}">${esc(t.text)}</p>
        ${warunkiPodziemia(p, "podziemia-karta")}
        ${C.flagMessages(p).length ? notkaOBledach("bledy-karta") : ""}
        ${zdjecieZGory(p, "Zdjęcie z góry, ok. 140 m szerokości · punkt w środku · ortofotomapa GUGiK")}
        <div class="row"><a class="btn ghost" target="_blank" rel="noopener" href="${esc(svUrl(p))}">Street View</a>
          <button class="btn ghost danger-ghost" data-act="unsave" ${ids}>${T("Usuń z listy")}</button></div></div>` : ""}
    </div>`;
  }

  /* Ekran jednego miejsca (po dotknięciu kafla). Wcześniej rozwijał się w środku listy: karta w karcie,
     a schronienia i trasa były dopiero pod cytatem, danymi i przyciskami edycji. */
  function ekranMiejsca(pl) {
    const saved = pl.shelters.map((id) => S.byId.get(id)).filter(Boolean), edit = S.editPlace === pl.id, id = esc(pl.id);
    /* Limit liczymy po zapisanych identyfikatorach, nie po tych, które są dziś w wykazie: punkt, który zniknął
       z wykazu PSP, nadal zajmuje miejsce na liście, dopóki człowiek go świadomie nie zwolni. Przy pełnej
       liście wybór otwiera się z blokiem „zwolnij jedno” (wyborSchronien) — wcześniej był ukryty, a lista
       punktów wyszarzona, więc z ostrzeżenia o zmianie wykazu nie dało się dojść do nowego schronienia. */
    const wybor = S.wyborOtwarty === pl.id || !saved.length;
    const gora = `<div class="miejsce-gora">
        <button type="button" class="btn ghost wroc" data-act="${edit ? "edit-done" : "miejsca-lista"}" data-id="${id}">${I("chevron-left")}${edit ? esc(pl.name) : T("Moje miejsca")}</button>
        ${edit ? "" : `<button type="button" class="btn ghost" data-act="edit-place" data-id="${id}">${I("pencil")}${T("Edytuj")}</button>`}</div>`;
    if (edit) return `${gora}<h2>${T("Edytuj dane miejsca")}</h2>${placeEdit(pl)}`;
    return `${gora}
      <div class="miejsce-tytul">${kindBadge(pl.kind, "lg")}<div class="grow"><h2>${esc(pl.name)}</h2>
        <span class="small muted">${opisPolozenia(pl)} · ${esc(trybNazwa(pl.mode))}</span>
        ${pl.approx ? `<span class="trust-uwaga small">${T("(przybliżone — popraw w „Edytuj”)")}</span>` : ""}</div>
        <button type="button" class="btn ghost icon-only" data-act="place-on-map" data-id="${id}" title="${esc(T("Pokaż na mapie"))}" aria-label="${esc(T("Pokaż na mapie"))}">${I("map-pin")}</button></div>
      ${ostrzezenieZmian(pl)}
      <h3>${T("Moje miejsca schronienia ({n}/3)", { n: pl.shelters.length })}</h3>
      ${saved.map((p, i) => kartaMojego(pl, p, i)).join("")}
      ${saved.length ? "" : `<p class="muted">${T("Wybierz do trzech poniżej i przećwicz drogę — poradnik zaleca iść „ustaloną wcześniej drogą” (s. 34).")}</p>`}
      ${saved.length && pl.shelters.length < 3 ? `<button type="button" class="btn ghost szeroki" data-act="wybor-schronien" data-id="${id}" aria-expanded="${wybor}">${I("shield-alert")}<span class="grow">${T("Dodaj kolejne schronienie")}</span>${I(wybor ? "chevron-up" : "chevron-down")}</button>` : ""}
      ${wybor ? wyborSchronien(pl) : ""}
      <h3>${T("Moje miejsce w budynku")}</h3>
      <div class="card"><p>${pl.spot ? `${esc(pl.spot)} <span class="small ${pl.spotChecked ? "trust-ok" : "trust-uwaga"}">${pl.spotChecked ? T("· sprawdzone") : T("· jeszcze nie sprawdzone")}</span>` : `<span class="muted">${T("nie zapisano")}</span>`}</p>
        <button type="button" class="btn ghost" data-act="edit-place" data-id="${id}">${I("pencil")}${pl.spot ? T("Zmień") : T("Zapisz miejsce")}</button></div>`;
  }

  /* Pełna lista (3/3), a trzeba wybrać nowe schronienie — np. po zmianie wykazu PSP. Zamiast wyszarzonej
     listy: które miejsce zwolnić. Najpierw te, które się zmieniły, także punkt, którego w wykazie już nie ma
     (nie ma go w S.byId, więc nie widać go wśród kart). Nic nie znika samo; trasa nagrana do zwalnianego
     punktu wymaga potwierdzenia, bo jej utrata jest nieodwracalna. Notatka zostaje, jak przy „Usuń z listy”. */
  function zwolnijMiejsce(pl) {
    const zmienione = new Map(C.zmienioneSchronienia(pl, S.byId, S.meta?.przeniesione || {}, S.meta?.pominiete || {}).map((z) => [z.id, z]));
    const kolej = [...pl.shelters].sort((a, b) => (zmienione.has(b) ? 1 : 0) - (zmienione.has(a) ? 1 : 0));
    return `<div class="card sim zwolnij">
      <p><b>${T("Lista ma już 3 schronienia.")}</b> ${T("Aby wybrać nowe, najpierw zwolnij jedno z zapisanych.")}</p>
      <ul class="lista-punktow">${kolej.map((sid) => {
        const p = S.byId.get(sid), z = zmienione.get(sid);
        const nazwa = esc(p ? p.adres : z?.adres || sid);
        const opis = z?.powod === "pominiety" ? T("pominięty: złe współrzędne w wykazie PSP") : !p ? T("nie ma go już w wykazie PSP") : z ? (z.powod === "przeniesiony" ? T("pod tym numerem jest teraz inny obiekt") : T("PSP poprawiło położenie")) : "";
        return `<li class="row"><span class="grow"><b>${nazwa}</b>${opis ? `<span class="small trust-uwaga"> · ${opis}</span>` : ""}</span>
          <button type="button" class="btn ghost" data-act="zwolnij-schronienie" data-place="${esc(pl.id)}" data-id="${esc(sid)}">${I("x")}${T("Zwolnij")}</button></li>`;
      }).join("")}</ul></div>`;
  }

  function wyborSchronien(pl) {
    const F = S.pickFilter;
    const near = C.nearest(pointsFor(F.dostep, F.grupy), pl.lat, pl.lon, { limit: 8, mode: pl.mode });
    const byAccess = nearestByAccess(pl.lat, pl.lon, F.grupy, pl.mode);
    return `<div class="wybor">
      <h3 id="wybor-${esc(pl.id)}" tabindex="-1">${T("Wybierz miejsca schronienia")}</h3>
      ${pl.shelters.length >= 3 ? zwolnijMiejsce(pl) : ""}
      ${rule("I-PRZYGOTUJ")}
      ${accessFilterBar({ F, near: byAccess, prefix: "pf", typesOpen: S.pickTypesOpen, title: "Pokaż punkty",
        note: "Filtr włączony — lista pokazuje tylko zaznaczone punkty. Odległości przy przyciskach liczone są od tego miejsca." })}
      ${near.length ? near.map((c) => {
        const t = C.trustLabel(c.p), has = pl.shelters.includes(c.p.id);
        return `<label class="chk card pick${has ? " sel" : ""}"><input type="checkbox" data-act="save" data-place="${esc(pl.id)}" data-id="${esc(c.p.id)}"${has ? " checked" : ""}${!has && pl.shelters.length >= 3 ? " disabled" : ""}>
          <span class="grow"><b>${esc(c.p.adres)}</b><br><span class="small">${fmtDist(c.distM)} · ${estText(c.estMin)} · <span class="badge b${esc(c.p.dostep)}">${esc(T(C.ACCESS[c.p.dostep].label))}</span>${c.p.obiekt && c.p.obiekt.kod !== "budynek" ? ` · ${esc(c.p.obiekt.nazwa || T(c.p.obiekt.etykieta))}` : ""}</span>
          <br><span class="small trust-${t.level}">${esc(t.text)}</span></span></label>`;
      }).join("") : `<p class="sim">${T("Brak punktów spełniających filtr w pobliżu. Zaznacz więcej rodzajów powyżej.")}</p>`}
    </div>`;
  }

  // Edycja danych miejsca — tylko pola, bez list schronień.
  function placeEdit(pl) {
    const id = esc(pl.id);
    return `<div class="miejsce-edycja">
      <h3>${T("Nazwa")} ${saveState(`place-name-${pl.id}`)}</h3>
      <input type="text" id="place-name-${id}" data-autosave value="${esc(pl.name)}" style="width:100%" enterkeyhint="done">
      <h3>${T("Położenie")}</h3>
      ${pl.approx ? `<p class="sim">${pl.addr ? T("Położenie przybliżone („{a}”) — wpisz dokładny adres albo wskaż budynek na mapie.", { a: esc(pl.addr) }) : T("Położenie przybliżone — wpisz dokładny adres albo wskaż budynek na mapie.")}</p>`
        : pl.addr ? `<p class="small muted">${I("map-pin")} ${esc(pl.addr)}</p>` : ""}
      ${addrBox("Nowy adres", "edit")}
      <div class="row" style="margin-top:6px">
        <button class="btn ghost" data-act="place-move-gps" data-id="${id}">${I("locate-fixed")}${T("Moja pozycja")}</button>
        <button class="btn ghost" data-act="place-move-map" data-id="${id}">${I("map-pin")}${T("Wskaż na mapie")}</button></div>
      ${S.pick?.purpose === "move" && S.pick.id === pl.id ? `<p class="sim">${T("Kliknij na mapie nowe położenie miejsca „{n}”.", { n: esc(pl.name) })}</p>` : ""}
      <h3>${T("Rodzaj miejsca")}</h3>
      ${kindPicker(pl.kind, `data-act="place-kind" data-id="${id}"`)}
      <h3>${T("Moje miejsce w tym budynku")} ${saveState(`place-spot-${pl.id}`)}</h3>
      ${P.PLACE_KINDS[pl.kind]?.rule ? rule(P.PLACE_KINDS[pl.kind].rule) : rule("P-POZA-DOMEM")}
      ${rule("I-DWIE-SCIANY")}${rule("I-POMIESZCZENIE")}${rule("I-POKOJE")}
      <label class="tylko-czytnik" for="place-spot-${id}">${esc(T("Moje miejsce w tym budynku"))}</label>
      <textarea id="place-spot-${id}" data-autosave rows="2" style="width:100%" placeholder="${esc(T("Twoja notatka, np. „korytarz na parterze, bez okien”"))}">${esc(pl.spot)}</textarea>
      <label class="chk small"><input type="checkbox" id="place-spotok-${id}"${pl.spotChecked ? " checked" : ""}> ${T("Sprawdzone na miejscu")}</label>
      ${P.PLACE_KINDS[pl.kind]?.checklist ? checklist(P.PLACE_KINDS[pl.kind].checklist, true) : ""}
      <h3>${T("Środek transportu z tego miejsca")}</h3>${modeButtons(pl.mode, pl.id)}
      ${pl.mode === "driving" ? rule("P-AUTO") : ""}
      <div class="row" style="margin-top:12px"><button class="btn" data-act="edit-done" data-id="${id}">${I("check")}${T("Gotowe")}</button>
        <button class="btn ghost danger-ghost" data-act="del-place" data-id="${id}">${I("trash-2")}${T("Usuń miejsce")}</button></div>
    </div>`;
  }

  /* Wiersz schronienia na kaflu miejsca: adres, odległość i trasa — bez otwierania czegokolwiek. */
  function wierszMojego(pl, p, i) {
    const dist = C.distanceM(pl.lat, pl.lon, p.lat, p.lon), own = pl.routes?.[p.id], ids = `data-place="${esc(pl.id)}" data-id="${esc(p.id)}"`;
    return `<li><span class="moje-nr">${i + 1}</span><span class="grow"><b>${esc(p.adres)}</b><span class="small muted">${fmtDist(dist)} · ${estText(C.estimateMin(dist, pl.mode))}</span></span>
      <span class="moje-skroty">${own ? `<button type="button" class="btn ghost trasa-jest" data-act="rec-show" ${ids}>${I("route")}${T("Twoja trasa")}</button>`
        : `<button type="button" class="btn trasa" data-act="rec-start" ${ids}${S.rec ? " disabled" : ""}>${I("footprints")}${T("Nagraj trasę")}</button>`}
        <button type="button" class="btn ghost" data-act="moje-notatka" ${ids} aria-label="${esc(T("Notatka do: {a}", { a: p.adres }))}">${I("file-text")}${T("Notatka")}</button></span></li>`;
  }

  function viewMiejsca() {
    const otwarte = S.places.find((pl) => pl.id === (S.editPlace || S.openPlace));
    if (otwarte) return ekranMiejsca(otwarte);
    const list = S.places.map((pl) => {
      const saved = pl.shelters.map((id) => S.byId.get(id)).filter(Boolean);
      return `<div class="card place-card" data-id="${esc(pl.id)}">
        <div class="row place-head">${S.places.length > 1 ? `<button type="button" class="drag-handle" data-id="${esc(pl.id)}"
            title="${esc(T("Przeciągnij, aby zmienić kolejność"))}" aria-label="${esc(T("Zmień kolejność: {n} (strzałki w górę i w dół)", { n: pl.name }))}">${I("grip-vertical")}</button>` : ""}
          <button type="button" class="place-open grow" data-act="open-place" data-id="${esc(pl.id)}">
            ${kindBadge(pl.kind, "lg")}<span class="grow"><b>${esc(pl.name)}</b><span class="small muted">${placeSummary(pl, saved)}</span></span>${I("chevron-right")}</button></div>
        ${saved.length ? `<ol class="moje-lista">${saved.map((p, i) => wierszMojego(pl, p, i)).join("")}</ol>`
          : S.points.length ? `<button type="button" class="btn szeroki" data-act="open-place" data-id="${esc(pl.id)}">${I("shield-alert")}${T("Wybierz miejsca schronienia")}</button>` : ""}
      </div>`;
    }).join("");
    const used = new Set(S.places.map((pl) => pl.kind));
    const A = S.adding;
    // MIX B+C: „Dodaj miejsce” to główny przycisk na górze; bez zapisanych miejsc wybór rodzaju jest od razu otwarty
    const dodaj = !S.places.length || S.dodajOtwarte || !!A;
    return `<h2>${T("Moje stałe miejsca")}</h2>
      <p class="muted small">${T("Miejsca są zapisywane tylko na tym urządzeniu.")}</p>
      ${S.places.length ? `<button type="button" class="btn big szeroki-glowny" data-act="dodaj-otworz" aria-expanded="${dodaj}">${I("map-pin-house")}${T("Dodaj miejsce")}</button>` : ""}
      ${dodaj ? kartaDodawania(used, A) : ""}
      ${list ? `<div class="place-list">${list}</div>
        <p class="muted small">${T("Dotknij miejsca, aby zobaczyć szczegóły.")}${S.places.length > 1 ? " " + T("Kolejność zmienisz, przeciągając kafel za uchwyt ⋮⋮.") : ""}</p>`
        : `<p class="muted">${T("Nie masz jeszcze zapisanych miejsc — dodaj dom, pracę albo szkołę dziecka powyżej.")}</p>`}
      ${rule("P-DEKALOG")}`;
  }

  function kartaDodawania(used, A) {
    return `<div class="card add-place">
        <h3>${T("Dodaj miejsce")}</h3>
        <p class="small muted">${T("Wybierz rodzaj. Pełny kolor — takie miejsce już masz.")}</p>
        <div class="kinds add">${Object.entries(P.PLACE_KINDS).map(([k, v]) =>
          `<button type="button" data-act="add-kind" data-kind="${k}" class="${used.has(k) ? "used" : ""}${A === k ? " on" : ""}" style="--kc:${kindLook(k).color}" aria-expanded="${A === k}">${kindBadge(k)}<span>${esc(T(v.label))}</span></button>`).join("")}</div>
        ${A ? `<div class="add-form">
          <h3>${T("Nowe miejsce: {rodzaj}", { rodzaj: esc(T(P.PLACE_KINDS[A].label)) })}</h3>
          <label class="small muted" for="new-place-name">${T("Nazwa")}</label>
          <div class="row"><input type="text" id="new-place-name" placeholder="${esc(T(P.PLACE_KINDS[A].label))}" value="${esc(S.newName)}" class="grow"></div>
          ${addrBox("Adres miejsca", "place")}
          <p class="small muted" style="margin:8px 0 4px">${T("albo")}</p>
          <div class="row">
            <button class="btn ghost" data-act="place-gps">${I("locate-fixed")}${T("Moja pozycja")}</button>
            <button class="btn ghost" data-act="place-map">${I("map-pin")}${T("Wskaż na mapie")}</button>
            <button class="btn ghost" data-act="add-cancel">${T("Anuluj")}</button></div>
          ${S.pick?.purpose === "place" ? `<p class="sim">${T("Kliknij na mapie położenie miejsca „{n}”.", { n: esc(S.pick.name || T(P.PLACE_KINDS[S.pick.kind || "inne"].label)) })}</p>` : ""}
        </div>` : ""}
      </div>`;
  }

  const MODE_ICONS = { walking: "footprints", bicycling: "bike", driving: "car" };

  function kindPicker(current, attrs) {
    return `<div class="kinds">${Object.entries(P.PLACE_KINDS).map(([k, v]) =>
      `<button type="button" ${attrs} data-kind="${k}" class="${k === current ? "on" : ""}" style="--kc:${kindLook(k).color}">${kindBadge(k)}<span>${esc(T(v.label))}</span></button>`).join("")}</div>`;
  }

  // placeId: wybór dla zapisanego miejsca; bez niego — ustawienie ogólne (Teraz, Mapa)
  function modeButtons(current = S.mode, placeId = null) {
    const attrs = placeId ? `data-act="place-mode" data-id="${esc(placeId)}"` : `data-act="mode"`;
    /* Zwykłe przyciski z aria-pressed, nie role="radio": grupa radiowa wymaga obsługi strzałek,
       której tu nie było — czytnik zapowiadał „1 z 3”, a strzałki nic nie robiły. */
    return `<div class="seg" role="group" aria-label="${esc(T("Środek transportu"))}">${Object.keys(C.MODES).map((k) =>
      `<button type="button" ${attrs} data-mode="${k}" class="${k === current ? "on" : ""}" aria-pressed="${k === current}" title="${esc(trybNazwa(k))}">${I(MODE_ICONS[k])}<span>${esc(trybKrotko(k))}</span></button>`).join("")}</div>`;
  }

  /* Start trasy w Google Maps. Gdy pozycja pochodzi z GPS — bez punktu startowego (Google Maps użyje
     bieżącej lokalizacji telefonu i od razu włączy nawigację). Gdy wpisano adres, wybrano zapisane miejsce
     albo wskazano punkt na mapie — przekazujemy go, inaczej Google liczy trasę od złej pozycji. */
  const navOrigin = () => (S.userPos && S.posLabel ? S.userPos : null);

  /* Skąd otworzyć Street View: jeśli mamy wyznaczoną trasę do tego punktu, bierzemy miejsce na niej ~20 m
     przed celem (czyli z ulicy). Bez trasy zostaje sam punkt — wtedy Google czasem pokaże wnętrze lokalu. */
  function svUrl(p) {
    const R = S.route;
    const from = R && R.id === p.id && R.coords?.length > 1 ? C.pointBeforeEnd(R.coords, 20) : null;
    return C.streetViewUrl(p, { from });
  }

  function mainOption(c) {
    const p = c.p, acc = C.ACCESS[p.dostep] || C.ACCESS.nieznany, t = C.trustLabel(p);
    const recznie = S.wybraneRecznie === p.id;
    /* Nagłówek mówi tyle, ile wiadomo o położeniu (zgłoszenie z przeglądu UI 26.12.2026): gdy w pobliżu są
       same punkty wątpliwe, liveBest podaje je jako propozycję — a nagłówek wciąż obiecywał „sprawdzone”. */
    const naglowek = recznie ? T("Wybrane przez Ciebie miejsce schronienia")
      : t.level === "watpliwe" ? T("Najbliższy punkt — położenie wątpliwe")
      : t.level === "uwaga" ? T("Najbliższe miejsce schronienia — położenie do sprawdzenia")
      : T("Najbliższe sprawdzone miejsce schronienia");
    const d = dojscie(c);
    /* MIX B+C: adres i czas na samej górze, pod nimi mała mapa (znacznik MAPA_W_TRESCI — na telefonie
       wstawTresc stawia tu .map-wrap; gdzie indziej znacznik znika), dalej obiekt, dostęp, trasa i PROWADŹ. */
    return `<div class="main-opt">
      <div class="small naglowek-propozycji${t.level === "ok" || recznie ? "" : ` trust-${t.level}`}">${I(t.level === "ok" && !recznie ? "shield-check" : "map-pin")}<span>${naglowek}</span></div>
      <div class="big-addr">${esc(p.adres)}</div>
      <p class="wynik-odl">${I(MODE_ICONS[S.mode])}<b>${fmtDist(d.distM)}</b><span>· ${d.zTrasy ? T("ok. {m} min trasą", { m: d.min }) : estText(c.estMin)}</span></p>
      ${MAPA_W_TRESCI}
      <div class="card karta-obiektu">
        <div class="karta-obiekt">${objectLine(p) || "<span></span>"}<span class="badge b${esc(p.dostep)}">${esc(T(acc.label))}</span></div>
        ${acc.note ? `<p class="small karta-dostep">${esc(T(acc.note))}</p>` : ""}
      </div>
      ${routeInfo(p)}
      <a class="btn go" target="_blank" rel="noopener" href="${esc(C.directionsUrl(p, S.mode, navOrigin()))}">${I("navigation")}${T("PROWADŹ ➜")}</a>
      <p class="small trust-${t.level}">${esc(t.text)}</p>
      ${warunkiPodziemia(p, "podziemia-propozycja")}
      ${C.flagMessages(p).length ? notkaOBledach("bledy-propozycja") : ""}
      ${zdjecieZGory(p, "Zdjęcie z góry · punkt w środku · ortofotomapa GUGiK")}
      <div class="row"><a class="btn ghost" target="_blank" rel="noopener" href="${esc(svUrl(p))}">${I("eye")}Street View</a>
        <button class="btn ghost" data-act="show-on-map" data-id="${esc(p.id)}">${I("map")}${T("Pokaż na mapie")}</button></div>
    </div>`;
  }

  function otherOption(c, i) {
    const p = c.p, acc = C.ACCESS[p.dostep] || C.ACCESS.nieznany;
    const on = S.route?.id === p.id;
    return `<div class="card other-opt${on ? " sel" : ""}"><div class="row">
      <button type="button" class="opt-open grow" data-act="wybierz-opcje" data-id="${esc(p.id)}"
        aria-label="${esc(T("Wybierz to miejsce: {a}", { a: p.adres }))}">
        <span class="badge">${i + 2}</span>
        <span class="grow"><b>${esc(p.adres)}</b><span class="small muted">${fmtDist(c.distM)} · ${estText(c.estMin)} · ${esc(T(acc.label))}${p.obiekt && p.obiekt.kod !== "budynek" ? ` · ${esc(T(p.obiekt.etykieta))}` : ""}</span></span></button>
      <a class="btn" target="_blank" rel="noopener" href="${esc(C.directionsUrl(p, S.mode, navOrigin()))}">${T("Prowadź")}</a></div>
      ${on ? routeInfo(p) : ""}</div>`;
  }

  /* Piwnica i garaż podziemny to w wykazie PSP częsty rodzaj punktu, a „Instrukcja reagowania” mówi wprost,
     że nie każde podziemie jest bezpieczne. Przy takim punkcie pokazujemy warunki z instrukcji — zwinięte,
     żeby nie zasłaniały adresu i trasy, ale pod ręką, gdy ktoś tam wchodzi pierwszy raz. */
  const WARUNKI_PODZIEMIA = [
    ["brick-wall", "Solidne ściany i stropy, bez widocznych uszkodzeń."],
    ["door-open", "Drożne wejście."],
    ["fan", "Sprawna wentylacja."],
    ["lightbulb", "Oświetlenie awaryjne."],
    ["log-out", "Bezpieczna droga wyjścia."],
  ];

  function warunkiPodziemia(p, klucz) {
    if (groupOf(p) !== "podziemne") return "";
    return `<details class="warunki small"${rozwin(klucz)}>
      <summary>${T("Piwnica lub garaż — na co patrzeć na miejscu")}</summary>
      <ul class="warunki-lista">${WARUNKI_PODZIEMIA.map(([ik, t]) => `<li>${I(ik, "poz-ic")}<span>${esc(T(t))}</span></li>`).join("")}</ul>
      ${rule("I-PIWNICA-NIE")}${rule("I-GARAZ")}</details>`;
  }

  // Czym jest obiekt — z OpenStreetMap, nie z danych PSP
  function objectLine(p) {
    const o = p.obiekt;
    if (!o || (o.kod === "budynek" && !o.nazwa)) return "";     // „jakiś budynek” nic nie mówi — nie zaśmiecamy karty
    const named = o.nazwa && o.nazwa !== p.adres;
    return `<p class="obj-line">${I(o.ikona || "building")}<span><b>${esc(named ? o.nazwa : T(o.etykieta))}</b>
      <span class="small muted">${named ? `${esc(T(o.etykieta))} · ` : ""}${T("wg OpenStreetMap")}</span></span></p>`;
  }

  /* „Jestem w:” — zapisane miejsca, adres i wskazanie na mapie w jednej karcie (MIX B+C). Te same akcje
     co dotąd: at-place, formularz adresu (ctx live), live-map. */
  function jestemW(tytulAdresu = "Wpisz, gdzie jesteś") {
    return `<div class="card jestem-w">
      ${S.places.length ? `<b>${T("Jestem w:")}</b><div class="jestem-miejsca">${S.places.map((pl) =>
        `<button type="button" class="btn ghost" data-act="at-place" data-id="${esc(pl.id)}">${kindBadge(pl.kind, "sm")}<span>${esc(pl.name)}</span></button>`).join("")}</div>` : ""}
      ${addrBox(tytulAdresu)}
      <button type="button" class="wiersz-akcji" data-act="live-map">${I("map-pin")}<span class="grow">${T("Wskaż na mapie")}</span>${I("chevron-right")}</button>
    </div>`;
  }

  function placeChips() {
    if (!S.places.length) return "";
    return `<div class="chips"><span class="small muted">${T("Jestem w:")}</span>${S.places.map((pl) =>
      `<button class="chip" data-act="at-place" data-id="${esc(pl.id)}">${kindBadge(pl.kind, "sm")}${esc(pl.name)}</button>`).join("")}</div>`;
  }

  /* Skąd Grota liczy. Po naciśnięciu TERAZ pozycja bierze się z GPS, ale zmiana na zapisane miejsce
     musi być pod ręką — wcześniej ten wybór leżał na samym dole, za całą listą schronień. */
  function skadSzukam() {
    return `<div class="skad">
      <div class="row">
        <button class="btn ghost" data-act="retry-locate">${I("locate-fixed")}${T("Pozycja z GPS")}</button>
        <button class="btn ghost" data-act="addr-toggle">${I("search")}${T("Wpisz adres")}</button>
      </div>
      ${placeChips()}
      ${S.addrOpen ? addrBox() : ""}
    </div>`;
  }

  const ADDR_SRC = { gugik: "adres z bazy GUGiK", spis: "środek miejscowości (spis OpenStreetMap)" };

  const ADDR_STATE = { live: "addr", place: "addrPlace", edit: "addrEdit", cel: "addrCel", spr: "addrSpr", sprz: "addrSprZ" };

  function addrBox(title = "Wpisz, gdzie jesteś", ctx = "live") {
    const A = S[ADDR_STATE[ctx]];
    const results = A.items ? (A.items.length
      ? `<div class="addr-list">${A.items.map((it, i) => `<button class="addr-item" data-act="addr-pick" data-ctx="${ctx}" data-i="${i}">${I(it.source === "gugik" && it.acc <= 25 ? "map-pin" : "map")}
          <span class="grow"><b>${esc(it.label)}</b><span class="small muted">${esc(it.detail || "")}</span></span></button>`).join("")}</div>`
      : `<p class="small muted">${T("Nic nie znaleziono. Spróbuj: „Miejscowość, ulica numer” albo samą miejscowość.")}</p>`) : "";
    const note = A.offline ? `<p class="sim">${T("Brak połączenia z wyszukiwarką adresów. Pokazuję miejscowości zapisane w aplikacji — pozycja to środek miejscowości.")}</p>`
      : A.notFound && A.items?.length ? `<p class="sim">${ctx === "live" ? T("Nie znaleziono tego adresu ani ulicy. Miejscowości o tej nazwie — to tylko środek miejscowości:") : T("Nie znaleziono tego adresu ani ulicy. Miejscowości o tej nazwie — to tylko środek miejscowości, po wyborze popraw położenie na mapie:")}</p>`
      : A.approx && A.items?.length ? `<p class="sim">${ctx === "live" ? T("Dokładnego adresu nie ma w bazie adresów (np. numer mieszkania albo litera). Wyniki są przybliżone.") : T("Dokładnego adresu nie ma w bazie adresów (np. numer mieszkania albo litera). Wyniki są przybliżone — po wyborze popraw położenie na mapie.")}</p>` : "";
    return `<form class="addr" data-form="addr" data-ctx="${ctx}"><label class="small muted" for="addr-q-${ctx}">${esc(T(title))}</label>
      <div class="row"><input type="text" id="addr-q-${ctx}" data-ctx="${ctx}" class="grow addr-q" autocomplete="street-address" enterkeyhint="search"
        placeholder="${esc(T("np. Warszawa, Marszałkowska 100 · Zalesie Górne"))}" value="${esc(A.q)}">
        <button class="btn" type="submit"${A.loading ? " disabled" : ""}>${I("search")}${A.loading ? T("Szukam…") : T("Szukaj")}</button></div>
      <div class="addr-podp" id="addr-podp-${ctx}"></div>
      ${note}${results}</form>`;
  }

  /* Podpowiedzi miejscowości w trakcie pisania (1.8.24, user 24.12.2026: „tylko z telefonu”).
     Z wbudowanego spisu — wpisywane litery NIE wychodzą z telefonu; ulica i numer idą do GUGiK
     dopiero po „Szukaj”, jak dotąd. Nazwę miejscowości bierzemy z początku albo z końca wpisu,
     bo ludzie piszą „Lublin Narutowicza 5” i „Narutowicza 5 Lublin”. Gmina i województwo przy każdej,
     żeby odróżnić miejscowości o tej samej nazwie (powiatu spis w telefonie nie zna). */
  const PODP_MAX = 5;
  function kandydaciMiejscowosci(q) {
    if (q.includes(",")) return [];                           // „Miejscowość, ulica” — już rozdzielone
    const t = q.split(" ").filter(Boolean), cyfra = t.findIndex((x) => /\d/.test(x));
    if (cyfra < 0) return [t.join(" "), ...[3, 2, 1].filter((n) => n < t.length).map((n) => t.slice(0, n).join(" "))];
    const ostatnia = t.length - 1 - [...t].reverse().findIndex((x) => /\d/.test(x));
    const przed = t.slice(0, cyfra), po = t.slice(ostatnia + 1);
    return [po.join(" "), przed.join(" "), ...[2, 1].filter((n) => n < przed.length).map((n) => przed.slice(0, n).join(" "))];
  }
  function podpowiedzi(el) {
    const ctx = el.dataset.ctx, box = document.getElementById(`addr-podp-${ctx}`);
    if (!box) return;
    let lista = [];
    if (S.localities && el.value.trim().length >= 2) {
      const ref = S.userPos || (S.places[0] ? { lat: S.places[0].lat, lon: S.places[0].lon } : null);
      for (const k of kandydaciMiejscowosci(el.value.trim().replace(/\s+/g, " "))) {
        if (k.length < 2) continue;
        lista = C.findLocalities(S.localities, k, ref, PODP_MAX);
        if (lista.length) break;
      }
    }
    S.podp = { ctx, lista, q: el.value };
    box.innerHTML = lista.length ? `<p class="small muted podp-tytul">${T("Miejscowości (podpowiedzi z telefonu):")}</p>`
      + lista.map((it, i) => `<button type="button" class="addr-item podp" data-act="addr-podp" data-ctx="${ctx}" data-i="${i}">${I("map")}
          <span class="grow"><b>${esc(it.label)}</b><span class="small muted">${esc(it.woj ? it.detail.replace(` · ${it.woj}`, "") : it.detail)}${it.woj ? ` · ${esc(T("woj. {w}", { w: it.woj }))}` : ""}</span></span></button>`).join("") : "";
  }
  function wybierzPodpowiedz(b) {
    const ctx = b.dataset.ctx, it = S.podp?.ctx === ctx ? S.podp.lista[Number(b.dataset.i)] : null;
    const el = document.getElementById(`addr-q-${ctx}`);
    if (!it || !el) return;
    // reszta wpisu (ulica i numer) zostaje, miejscowość idzie na początek: „Lublin, Narutowicza 5”
    const q = el.value.trim().replace(/\s+/g, " "), f = C.fold(it.label);
    const slowa = q.split(" ").filter((w) => !C.fold(it.label).split(" ").includes(C.fold(w)));
    const reszta = C.fold(q).includes(f) ? slowa.join(" ") : "";
    el.value = `${it.label}, ${reszta}`.replace(/,\s*$/, ", ");
    S[ADDR_STATE[ctx]] = { ...S[ADDR_STATE[ctx]], q: el.value, miejscowosc: { lat: it.lat, lon: it.lon, label: it.label } };
    document.getElementById(`addr-podp-${ctx}`).innerHTML = "";
    el.focus(); el.setSelectionRange?.(el.value.length, el.value.length);
  }

  /* „Trasa do adresu” na ekranie Mapa (1.8.24, user 24.12.2026): z miejsca, w którym jesteś, pod dowolny
     adres — jako zwykłe sprawdzenie. Nic się nie zapisuje (inaczej niż „Umówione miejsce”) i nie zmienia
     alarmu; pozycja jak przy „Rysuj trasę”: ustalona już wcześniej albo GPS po naciśnięciu przycisku. */
  /* 1.8.25 (user 26.12.2026: „nie tyle że na odwrót, a dwie opcje niech będą dla użytkownika”): obok „Dokąd”
     z 1.8.24 jest „Skąd” — wpisany adres → najbliższe schronienia od niego i trasa do wybranego. „Skąd” nie
     używa GPS i nie rusza S.userPos: pozycja z TERAZ, alarm dla miejsca i zapisane miejsca zostają bez zmian,
     nic się nie zapisuje. Trasę po ulicach liczy ten sam serwer FOSSGIS co zawsze — dostaje wpisany adres. */
  const sprKierunek = () => {
    const skad = S.sprKier === "skad";
    return `<div class="seg spr-kier" role="group" aria-label="${esc(T("Kierunek trasy"))}">
      <button type="button" data-act="spr-kier" data-kier="dokad" class="${skad ? "" : "on"}" aria-pressed="${!skad}">${I("navigation")}<span>${T("Dokąd: pod adres")}</span></button>
      <button type="button" data-act="spr-kier" data-kier="skad" class="${skad ? "on" : ""}" aria-pressed="${skad}">${I("shield-alert")}<span>${T("Skąd: od adresu")}</span></button></div>`;
  };

  function sprCard() {
    if (S.sprKier === "skad") return sprZCard();
    if (!S.spr) return `<div class="card spr-card">
        <div class="row"><b class="grow">${T("Sprawdź trasę")}</b>
          <button class="btn ghost" data-act="spr-open" aria-expanded="${S.sprOpen}">${I(S.sprOpen ? "x" : "route")}${S.sprOpen ? T("Schowaj") : T("Wpisz adres")}</button></div>
        ${S.sprOpen ? `${sprKierunek()}<p class="small muted">${T("Sprawdzenie drogi z miejsca, w którym jesteś, pod dowolny adres. Nic się nie zapisuje i nie zmienia alarmów.")}</p>
          ${addrBox("Dokąd — adres albo miejscowość", "spr")}` : ""}
      </div>`;
    const R = S.route?.id === "spr" ? S.route : null;
    const odl = S.userPos ? C.distanceM(S.userPos.lat, S.userPos.lon, S.spr.lat, S.spr.lon) : null;
    return `<div class="card sel spr-card">
      <div class="row"><b class="grow">${T("Sprawdź trasę")}</b>
        <button class="btn ghost place-btn" data-act="spr-clear">${I("x")}${T("Zakończ")}</button></div>
      ${sprKierunek()}
      <p class="cel-adres">${I("map-pin")}<span>${esc(T(S.spr.label))}</span></p>
      ${odl != null ? `<div class="row"><b>${fmtDist(odl)}</b><span class="small">· ${T("w linii prostej")}</span></div>` : `<p class="small muted">${T("Ustal swoją pozycję, żeby wyznaczyć trasę.")}</p>`}
      ${R?.loading ? `<p class="small muted route-info">${I("route")}${T("Wyznaczam wstępną trasę…")}</p>` : ""}
      ${R && !R.loading && R.failed ? `<p class="small muted route-info">${I("route")}${T("Nie udało się wyznaczyć trasy (brak sieci?). Na mapie linia prosta.")}</p>` : ""}
      ${R && !R.loading && !R.failed && R.coords ? `<p class="route-info">${I("route")}<b>${T("Trasa {d} · ok. {m} min", { d: fmtDist(R.distM), m: R.durMin })}</b>${R.lokalna ? ` <span class="small muted">${T("— z mapy w telefonie")}</span>` : ""}</p>` : ""}
      ${S.sprBlad ? `<p class="sim">${esc(S.sprBlad)}</p>` : ""}
      <div class="row">
        <button class="btn ghost" data-act="spr-route"${S.sprSzuka ? " disabled" : ""}>${I("route")}${S.sprSzuka ? T("Ustalam pozycję…") : S.userPos ? T("Pokaż trasę") : T("Ustal pozycję i pokaż trasę")}</button>
        <a class="btn" href="${esc(C.directionsUrl(S.spr, S.mode, S.userPos))}" target="_blank" rel="noopener">${I("navigation")}${T("Prowadź")}</a>
      </div>
      <p class="small muted">${T("Sprawdzenie — nic się nie zapisuje.")}</p>
    </div>`;
  }

  /* Najbliższe od wpisanego adresu — ta sama reguła co na TERAZ (C.liveBest: tylko sprawdzone położenie,
     przy podobnym czasie wyżej całodobowe) i ten sam filtr „Prowadź do punktów”. Bez czasu do zagrożenia:
     ten dotyczy miejsca, w którym jesteś, nie wpisanego adresu. Liczone przy rysowaniu — filtr i środek
     transportu mogą się zmienić w międzyczasie, a wybór zostaje, dopóki punkt jest na liście. */
  function sprZLicz() {
    const Z = S.sprZ, F = S.liveFilter;
    if (!Z) return null;
    const L = C.liveBest(pointsFor(F.dostep, F.grupy), Z.lat, Z.lon, { mode: S.mode });
    // wybór z listy zostaje; bez niego pierwszy jest zawsze ten najlepszy przy obecnym środku transportu i filtrze
    if (!Z.recznie || !L.options.some((o) => o.p.id === Z.wybrany)) { Z.wybrany = L.options[0]?.p.id || null; Z.recznie = false; }
    return L;
  }

  function sprZCard() {
    const Z = S.sprZ;
    if (!Z) return `<div class="card spr-card">
        <div class="row"><b class="grow">${T("Sprawdź trasę")}</b>
          <button class="btn ghost" data-act="spr-open" aria-expanded="${S.sprOpen}">${I(S.sprOpen ? "x" : "route")}${S.sprOpen ? T("Schowaj") : T("Wpisz adres")}</button></div>
        ${S.sprOpen ? `${sprKierunek()}<p class="small muted">${T("Najbliższe schronienia od dowolnego adresu w Polsce i trasa do nich — np. dla bliskich albo przed wyjazdem. Bez GPS: Twoja pozycja, alarmy i zapisane miejsca zostają bez zmian, nic się nie zapisuje.")}</p>
          ${addrBox("Skąd — adres albo miejscowość", "sprz")}` : ""}
      </div>`;
    const L = sprZLicz(), wyb = L.options.find((o) => o.p.id === Z.wybrany) || null, p = wyb?.p;
    const R = p && S.route?.zAdresu && S.route.id === p.id ? S.route : null;
    const F = S.liveFilter, filtr = F.dostep.length !== ACCESS_ITEMS.length || activeGroups(F.grupy).length !== ALL_GROUPS.length;
    const daleko = L.options[0] && L.options[0].distM > ZASIEG_M;
    return `<div class="card sel spr-card">
      <div class="row"><b class="grow">${T("Sprawdź trasę")}</b>
        <button class="btn ghost place-btn" data-act="spr-clear">${I("x")}${T("Zakończ")}</button></div>
      ${sprKierunek()}
      <p class="cel-adres">${I("map-pin")}<span>${T("Skąd: {a}", { a: esc(T(Z.label)) })}</span></p>
      ${!L.options.length ? `<p class="sim">${T("Filtr nie przepuszcza żadnego punktu — zaznacz więcej rodzajów w „Filtry i widok”.")}</p>` : ""}
      ${L.doubtfulOnly ? `<p class="sim">${T("W pobliżu tego adresu są tylko punkty o wątpliwym położeniu — szukaj w terenie budynku, nie szpilki.")}</p>` : ""}
      ${daleko ? `<p class="sim">${T("Najbliższy punkt jest dalej niż 50 km od tego adresu.")}</p>` : ""}
      ${L.options.length ? `<h3 id="sprz-naglowek">${T("Najbliższe od tego adresu")}</h3>
      <ul class="lista-punktow spr-lista" aria-labelledby="sprz-naglowek">${L.options.map((k, i) => {
        const q = k.p, acc = C.ACCESS[q.dostep] || C.ACCESS.nieznany, on = q.id === Z.wybrany;
        return `<li><button type="button" class="opt-open lista-poz${on ? " on" : ""}" data-act="sprz-wybierz" data-id="${esc(q.id)}" aria-pressed="${on}">
          <span class="badge">${i + 1}</span>
          <span class="grow"><b>${esc(q.adres)}</b><span class="small muted">${fmtDist(k.distM)} · ${estText(k.estMin)} · ${esc(T(acc.label))}</span></span>
          ${on ? I("check") : ""}</button></li>`;
      }).join("")}</ul>` : ""}
      ${p ? `<p class="small trust-${C.trustLabel(p).level}">${esc(C.trustLabel(p).text)}</p>
        ${R ? routeInfo(p) : ""}
        <div class="row">
          ${R ? "" : `<button class="btn ghost" data-act="sprz-trasa" data-id="${esc(p.id)}">${I("route")}${T("Pokaż trasę")}</button>`}
          <a class="btn" href="${esc(C.directionsUrl(p, S.mode, Z))}" target="_blank" rel="noopener">${I("navigation")}${T("Trasa w Google Maps")}</a>
        </div>` : ""}
      ${!L.doubtfulOnly && L.closerDoubtful?.length ? `<p class="small muted">${T("Bliżej jest {ile} o wątpliwym położeniu (najbliższy {d}) — Grota do nich nie prowadzi, bo szpilka stoi obok budynku albo w innym miejscu niż adres.", { ile: plural(L.closerDoubtful.length, "punkt", "punkty", "punktów"), d: fmtDist(L.closerDoubtful[0].distM) })}</p>` : ""}
      ${filtr ? `<p class="small sim">${T("Filtr z ekranu TERAZ jest włączony — lista pokazuje tylko zaznaczone punkty.")}</p>` : ""}
      <p class="small muted">${T("Sprawdzenie — odległości i trasa liczone od wpisanego adresu, nie od Twojej pozycji. Nic się nie zapisuje i nie zmienia alarmów.")}</p>
    </div>`;
  }

  function sprZPokaz(id) {
    const Z = S.sprZ; if (!Z) return;
    Z.wybrany = id;
    if (map.getLayer("ps-sel")) ustawZaznaczenie(["==", ["get", "id"], id || ""]);
    if (id) showRoute(id, { lat: Z.lat, lon: Z.lon }); else render();
  }

  function sprZDopasuj() {
    const Z = S.sprZ, L = sprZLicz();
    if (!Z || !L || !mapaJest()) return;
    const b = new maplibregl.LngLatBounds([Z.lon, Z.lat], [Z.lon, Z.lat]);
    L.options.forEach((c) => b.extend([c.p.lon, c.p.lat]));
    map.fitBounds(b, { padding: fitPadding(), maxZoom: 16, duration: 600 });
  }

  function posLine() {
    if (!S.userPos) return "";
    // posLabel bywa stałym napisem („punkt wskazany na mapie”) albo nazwą czy adresem — T() tłumaczy tylko to pierwsze
    const what = S.posLabel ? esc(T(S.posLabel)) : `GPS${S.userPos.acc ? ` ${fmtAcc(S.userPos.acc)}` : ""}`;
    return `<div class="pos-row"><p class="small muted pos-line">${I("navigation")}${T("Szukam od:")} <b>${what}</b></p>
      <button type="button" class="btn ghost close-live" data-act="live-close">${I("x")}${T("Zakończ")}</button></div>`;
  }

  // „Zakończ”: czyści pozycję, trasę i cel z mapy — wraca do zwykłej mapy.
  function liveClose() {
    S.posSeq++;
    S.live = null; S.liveError = null; S.locating = false; S.route = null; S.addrOpen = false;
    S.userPos = null; S.posLabel = null; S.coarse = false; S.addr = { q: "" };
    S.selectedId = null;
    alarmDlaMiejsca(false);
    drawRoute();
    userMarker?.remove();
    map.getSource("acc")?.setData({ type: "FeatureCollection", features: [] });
    if (map.getLayer("ps-sel")) ustawZaznaczenie(["==", ["get", "id"], ""]);
    updatePlaceLabels();
    S.tab = "mapa";
    render();
  }

  /* Most do Strażnika. Gdy Grota działa w jego wnętrzu, czasu do zagrożenia NIE liczymy sami —
     bierzemy ten, który Strażnik pokazuje na swoim ekranie. On odejmuje wiek sygnału (po 15 minutach
     nie podaje go wcale) i pomija obiekty o domniemanym kursie. Gdyby Grota wzięła surowe minimum
     z sygnałów, sąsiednie ekrany tej samej aplikacji pokazywałyby różne minuty — a to najgorszy
     rodzaj niezgodności w chwili alarmu. Brak wartości znaczy „nie wiadomo” i tak to mówimy. */
  function przyjmijAlarm(a, rysuj = true) {
    const bylAlarm = !!S.alarm;
    S.alarm = a && typeof a === "object" ? a : null;
    if (S.alarm) S.etaMin = Number.isFinite(S.alarm.etaVoivMin) ? S.alarm.etaVoivMin : null;
    else if (bylAlarm) S.etaMin = null;    // alarm odwołany — nie zostawiamy po nim czasu na ekranie
    if (rysuj) { drawRoute(); render(); }  // kolor trasy idzie za czasem do zagrożenia
  }
  /* Alarm, który trwał już przed wejściem do Groty (wejście z przycisku „Gdzie się schronić”), przyjmujemy
     bez rysowania — reszta Groty jeszcze nie jest gotowa, a render() w tym miejscu wywracał cały start
     (znalezione testem alarmu na emulatorze: Grota zostawała na „Wczytuję punkty… 98%”). Rysuje koniec startu. */
  /* Alarm dla miejsca, z którego Grota szuka (12.12.2026). Czerwony był dla powiatu chełmskiego, człowiek
     stał w Lublinie, a Grota porównała dojście w Lublinie z czasem dolotu do województwa i pokazała
     „nie zdążysz”. Strażnik podaje teraz window.straznikAlarmDla(lat, lon) — poziom, czas i twardość
     POWIATU tego punktu (liczone w telefonie; pozycja nigdzie nie wychodzi). Bez pozycji albo w starszym
     Strażniku zostaje dotychczasowy kontrakt województwa. */
  function alarmDlaMiejsca(rysuj) {
    const p = S.userPos;
    const a = p && typeof window.straznikAlarmDla === "function" ? window.straznikAlarmDla(p.lat, p.lon) : undefined;
    przyjmijAlarm(a === undefined ? window.straznikAlert : a, rysuj);
  }
  if (window.straznikAlert) przyjmijAlarm(window.straznikAlert, false);
  window.addEventListener("straznik:alert", () => alarmDlaMiejsca(true));

  /* Alarm jest gdzie indziej niż miejsce, z którego Grota szuka — mówimy to wprost, zamiast milczeć
     albo straszyć cudzym czasem dolotu. */
  function alarmGdzieIndziej() {
    const a = S.alarm;
    if (!a || !S.userPos || alarmTrwa() || !Array.isArray(a.inne) || !a.inne.length) return "";
    return `<div class="card"><p class="small"><b>${T("W tym miejscu nie ma alarmu.")}</b> ${T("Alarm dotyczy: {gdzie}. Grota pokazuje najbliższe schronienia, ale nie porównuje czasu dojścia z cudzym czasem dolotu.", { gdzie: a.inne.map((n) => esc(n)).join(", ") })}</p></div>`;
  }

  const zeStraznika = () => !!S.alarm;
  // Strażnik publikuje stan także przy spokoju (`level: "none"`, `hard: false`) — to nie jest alarm.
  const alarmTrwa = () => !!S.alarm && S.alarm.level && S.alarm.level !== "none";

  /* `hard` mówi, czy poziom alarmu utrzymuje się po odjęciu źródeł miękkich — czyli czy stoi
     na oficjalnym alercie RCB/RSO albo na obiekcie w powietrzu. Tylko wtedy Grota wzywa do
     schronienia. Przy źródłach pośrednich pokazuje to samo co zwykle (mapę, odległości, kierunki),
     ale bez ponaglania: decyzję o schronieniu podejmuje się na podstawie komunikatów służb. */
  const wzywacDoSchronienia = () => !alarmTrwa() || S.alarm.hard !== false;

  function notkaOZrodle() {
    if (!alarmTrwa() || S.alarm.hard !== false) return "";
    return `<div class="card"><b>${T("Poziom alarmu opiera się na źródłach pośrednich")}</b>
      <p class="small">${T("Nie ma teraz oficjalnego alertu RCB ani obiektu w powietrzu nad Polską. Grota pokazuje mapę, odległości i kierunki, ale <b>nie wzywa do schronienia</b> — kieruj się komunikatami służb, a jeśli ich nie ma, potraktuj to jako sygnał do uważności, nie do biegu.")}</p></div>`;
  }

  /* Dwa progi ostrzeżenia o odległym celu:
     - twardy: znany czas do zagrożenia (z alarmu albo z symulacji) jest krótszy niż szacowane dojście,
     - miękki: alarmu nie ma, ale dojście przekracza DALEKO_MIN — wtedy tylko „sprawdź, czy zdążysz”.
     Obie oceny są nasze, nie urzędowe — mówimy o tym wprost przy każdym ostrzeżeniu. */
  const DALEKO_MIN = 20;

  let celPozaMapa = false, celSprawdzanyDla = null;   // ustalane asynchronicznie, bo sprawdzenie idzie do bazy w telefonie
  async function sprawdzCelWMapie() {
    if (!S.cel || !S.stanMap?.paczki?.length) { celPozaMapa = false; return; }
    const z = 14, x = O.xT(S.cel.lon, z), y = O.yT(S.cel.lat, z);
    const ma = await O.maKafelek(z, x, y).catch(() => true);
    if (celPozaMapa !== !ma) { celPozaMapa = !ma; render(); }
  }

  function celOcena() {
    if (!S.cel || !S.userPos) return null;
    const distM = C.distanceM(S.userPos.lat, S.userPos.lon, S.cel.lat, S.cel.lon);
    const R = S.route?.id === "cel" && !S.route.loading && !S.route.failed ? S.route : null;
    // Zawsze pokazujemy oba szacunki — sam czas pieszo przy dalekim celu to liczba, która nic nie mówi.
    const pieszo = C.estimateMin(distM, "walking");
    const autem = C.estimateMin(distM, "driving");
    const estMin = R?.durMin ?? C.estimateMin(distM, S.mode);
    const eta = porownujCzas() ? S.etaMin : null;
    let poziom = null;
    if (eta != null) {
      if (autem != null && autem > eta) poziom = "twardy";           // nawet samochodem nie zdążysz
      else if (pieszo != null && pieszo > eta) poziom = "mieszany";  // pieszo nie, samochodem może tak
    } else if (pieszo != null && pieszo > DALEKO_MIN) poziom = "miekki";
    return { distM, estMin, pieszo, autem, eta, poziom, pozaMapa: celPozaMapa };
  }

  const czasy = (o) => T("pieszo ok. {p} min · samochodem ok. {s} min", { p: o.pieszo, s: o.autem });

  const zastrzezenie = () => `<p class="small muted">${T("To wyliczenie Groty, <b>nieoficjalne</b> — nie zastępuje komunikatów służb. Kieruj się w pierwszej kolejności oficjalnymi komunikatami (Alert RCB, RSO, radio, polecenia służb). Jeśli ich nie ma, potraktuj to jako podpowiedź.")}</p>`;

  function celCard() {
    if (S.cel) {
      const klucz = `${S.cel.lat},${S.cel.lon}|${S.stanMap?.kafelkow ?? ""}`;
      if (celSprawdzanyDla !== klucz) { celSprawdzanyDla = klucz; sprawdzCelWMapie(); }
    }
    if (!S.cel) {
      return `<div class="card">
        <div class="row"><b class="grow">${T("Umówione miejsce")}</b>
          <button class="btn ghost" data-act="cel-open">${I(S.celOpen ? "x" : "map-pin")}${S.celOpen ? T("Schowaj") : T("Wskaż miejsce")}</button></div>
        <p class="small muted">${T("Jeśli umówiliście się z bliskimi na konkretne miejsce, wpisz je — Grota poprowadzi tam tak samo jak do schronienia i powie, czy zdążysz.")}</p>
        ${S.celOpen ? addrBox("Adres albo miejscowość miejsca spotkania", "cel") +
          `<button class="btn ghost" data-act="cel-map">${I("map")}${T("Wskaż na mapie")}</button>` : ""}
      </div>`;
    }
    const o = celOcena(), R = S.route?.id === "cel" ? S.route : null;
    const ostrzezenie = (o?.poziom || (o?.pozaMapa && S.stanMap?.paczki?.length)) && !S.celWarnClosed ? `<div class="warn-box${o.poziom === "twardy" ? "" : " miekki"}">
        <div class="row"><b class="grow">${o.poziom === "twardy"
          ? T("To miejsce jest za daleko — {czasy}, a zagrożenie za {eta} min.", { czasy: czasy(o), eta: o.eta })
          : o.poziom === "mieszany" ? T("Pieszo nie zdążysz — ok. {p} min przy zagrożeniu za {eta} min. Samochodem ok. {s} min.", { p: o.pieszo, eta: o.eta, s: o.autem })
          : o.poziom === "miekki" ? T("To daleko — {czasy}. Sprawdź, czy zdążysz.", { czasy: czasy(o) })
          : T("To miejsce jest poza pobraną mapą.")}</b>
          <button class="btn ghost place-btn icon-only" data-act="cel-warn-close" title="${T("Zamknij")}" aria-label="${T("Zamknij ostrzeżenie")}">${I("x")}</button></div>
        ${o.pozaMapa ? `<p class="small">${T("To miejsce jest <b>poza pobraną mapą</b> — bez internetu zobaczysz tam sam kierunek i odległość.")}</p>` : ""}
        ${alarmTrwa() && o.eta == null ? `<p class="small">${T("Strażnik nie podaje teraz czasu do zagrożenia (sygnały są za stare albo kurs jest niepewny), więc Grota go nie zgaduje — porównaj sam z komunikatami służb.")}</p>` : ""}
        ${zastrzezenie()}
        ${alarmTrwa() && o.eta != null ? `<p class="small muted">${uwagaWidoczne()}</p>` : ""}
        <button class="btn ghost" data-act="cel-kroki">${I("book-open")}${S.celKroki ? T("Schowaj kroki") : T("Co robić teraz")}</button>
        ${S.celKroki ? rule("P-NIE-ZDAZE", true) + rule("P-POZA-DOMEM", true) + (o.poziom === "mieszany" ? rule("P-AUTO") : "") : ""}
      </div>` : "";
    return `<div class="card sel">
      <div class="row"><b class="grow">${T("Umówione miejsce")}</b>
        <button class="btn ghost place-btn" data-act="cel-clear">${I("trash-2")}${T("Usuń")}</button></div>
      <p class="cel-adres">${I("map-pin")}<span>${esc(T(S.cel.label))}</span></p>
      ${o ? `<div class="row"><b>${fmtDist(o.distM)}</b><span class="small">· ${esc(czasy(o))}</span></div>` : `<p class="small muted">${T("Ustal swoją pozycję, żeby poznać odległość.")}</p>`}
      ${ostrzezenie}
      ${R?.loading ? `<p class="small muted route-info">${I("route")}${T("Wyznaczam wstępną trasę…")}</p>` : ""}
      ${R && !R.loading && R.failed ? `<p class="small muted route-info">${I("route")}${navigator.onLine === false || O.udaje()
        ? T("Bez internetu i bez połączenia w pobranej mapie — na mapie kierunek i odległość w linii prostej.")
        : T("Nie udało się wyznaczyć trasy (brak sieci?). Na mapie linia prosta.")}</p>` : ""}
      ${R && !R.loading && !R.failed && R.coords ? `<p class="route-info">${I("route")}<b>${T("Trasa {d} · ok. {m} min", { d: fmtDist(R.distM), m: R.durMin })}</b>${R.lokalna ? ` <span class="small muted">${T("— z mapy w telefonie")}</span>` : ""}</p>` : ""}
      <div class="row">
        <button class="btn ghost" data-act="cel-route"${S.userPos ? "" : " disabled"}>${I("route")}${T("Pokaż trasę")}</button>
        <a class="btn" href="${esc(C.directionsUrl(S.cel, S.mode, S.userPos))}" target="_blank" rel="noopener">${I("navigation")}${T("Prowadź")}</a>
      </div>
    </div>`;
  }

  /* ---------- mapy offline ---------- */

  const mb = (x) => (x >= 1000 ? T("{x} GB", { x: J.ulamek(x / 1000) }) : T("{x} MB", { x: x < 10 ? J.ulamek(x) : Math.round(x) }));
  // daty pobrania zapisujemy jako RRRR-MM-DD, więc wersję spisu pokazujemy w tej samej postaci
  const dzien = (iso) => esc(String(iso || "").slice(0, 10));

  function punktPaczki() {
    if (S.paczka.zPunktu === "pozycja") return S.userPos;
    return S.places.find((pl) => pl.id === S.paczka.zPunktu) || null;
  }

  /* Spis paczek pobieramy raz na wejście w kartę (żyje dwie minuty, tak jak na serwerze). Bez spisu
     nie wiemy, co jest do pobrania ani ile to waży — wtedy mówimy to wprost, zamiast zgadywać. */
  function wczytajSpis(wymus = false) {
    if (S.spisLaduje) return;
    S.spisLaduje = true; S.spisBlad = null;
    O.spis(wymus)
      .then((s) => { S.spis = s; })
      .catch((e) => { S.spisBlad = poLudzku(e); })
      .finally(() => { S.spisLaduje = false; render(); });
  }

  // Co i skąd pobieramy — z wyboru w karcie. Rozmiar liczy się z samego spisu, przed zgodą człowieka.
  function wyborPaczki() {
    const W = S.paczka, trasy = W.zestaw === "trasy";
    if (W.rodzaj === "promien") {
      const p = punktPaczki();
      if (!p) return null;
      const miejsce = S.places.find((x) => x.id === W.zPunktu)?.name;
      const nazwa = W.zPunktu === "pozycja" ? T("{km} km wokół Twojej pozycji", { km: W.promienKm })
        : miejsce ? T("{km} km wokół: {n}", { km: W.promienKm, n: miejsce }) : T("{km} km wokół miejsca", { km: W.promienKm });
      return { id: `promien:${p.lat.toFixed(3)},${p.lon.toFixed(3)}:${W.promienKm}`, nazwa,
        opcje: { obszary: null, komorki: O.komorkiPromien(p.lat, p.lon, W.promienKm), trasy } };
    }
    if (W.rodzaj === "woj") return W.woj ? { id: `woj:${W.woj}`, nazwa: T("województwo {w}", { w: W.woj }), opcje: { obszary: [W.woj], komorki: null, trasy } } : null;
    return { id: "polska", nazwa: T("cała Polska"), opcje: { obszary: null, komorki: null, trasy } };
  }

  const dostepneObszary = () => (S.spis ? Object.keys(S.spis.obszary).sort((a, b) => a.localeCompare(b, "pl")) : []);

  async function odswiezStanMap() {
    S.stanMap = await O.stan().catch(() => null);
    S.zasoby = await O.stanZasobow().catch(() => null);
    render();
  }

  async function pobierzPaczke() {
    const w = wyborPaczki();
    if (!w) { S.pobieranie = { blad: "Najpierw ustal pozycję albo wybierz zapisane miejsce." }; render(); return; }   // tłumaczone przy rysowaniu
    S.pobranieWynik = null;
    S.pobieranie = { zrobione: 0, razem: 0, etykieta: w.nazwa, etap: "spis" }; render();
    try {
      const s = await O.spis(true);           // świeży spis tuż przed pobraniem — to on mówi, które paczki są aktualne
      S.spis = s;
      const plan = O.planuj(s, w.opcje);
      if (!plan.czesci.length) throw new Error("Dla tego obszaru nie ma jeszcze mapy do pobrania.");
      // bez stylu, ikon i czcionek pobrane kafelki nie narysują mapy bez sieci
      S.pobieranie = { ...S.pobieranie, etap: "styl" }; render();
      for (const [nazwa, adres] of Object.entries({ jasny: MAP_STYLES.jasna, ciemny: MAP_STYLES.ciemna })) {
        try { await O.pobierzStyl(nazwa, adres); } catch { /* styl dociągniemy przy okazji */ }
      }
      S.pobieranie = { ...S.pobieranie, etap: "mapa", razem: plan.bajty }; render();
      // opcje zapisujemy razem z paczką — po nich wiadomo później, co dokładnie odświeżyć przy nowszej mapie
      const opcje = { obszary: w.opcje.obszary || null, komorki: w.opcje.komorki ? [...w.opcje.komorki] : null };
      const wynik = await O.pobierzPlan({ id: w.id, nazwa: w.nazwa, opcje }, plan, (x) => { S.pobieranie = { ...S.pobieranie, ...x }; render(); });
      S.pobranieWynik = { ...wynik, trasy: plan.trasy };
    } catch (e) {
      S.pobieranie = { blad: poLudzku(e) };
      O.zakoncz();
      await odswiezStanMap();
      return;
    }
    O.zakoncz();
    S.pobieranie = null;
    await odswiezStanMap();
  }

  /* Odświeżenie pobranej mapy, gdy serwer ma nowszą. Pobieramy tylko części, których telefon nie ma
     w tej wersji, i nadpisujemy kafelki w miejscu — stara mapa działa do chwili, gdy nowa wejdzie
     na jej miejsce. Przerwanie w połowie nie psuje mapy: zapisane zostaje to, co weszło w całości,
     a następne podejście dobiera resztę. Nic nie rusza się samo — tylko z tego przycisku. */
  async function aktualizujMape(id) {
    const biezaca = (S.stanMap?.paczki || []).find((p) => p.id === id);
    if (!biezaca) return;
    S.pobranieWynik = null;
    S.pobieranie = { zrobione: 0, razem: 0, etykieta: biezaca.nazwa, etap: "spis", odswiezanie: true }; render();
    try {
      const s = await O.spis(true);
      S.spis = s;
      const stan = O.stanPaczki(s, biezaca);
      if (!stan) { S.pobieranie = null; S.pobranieWynik = { aktualna: true }; await odswiezStanMap(); return; }
      S.pobieranie = { ...S.pobieranie, etap: "mapa", razem: stan.plan.bajty }; render();
      const wynik = await O.pobierzPlan({ id, nazwa: biezaca.nazwa, opcje: biezaca.opcje || null }, stan.plan,
        (x) => { S.pobieranie = { ...S.pobieranie, ...x }; render(); }, { nadpisz: true, zachowaj: stan.zachowaj });
      S.pobranieWynik = { ...wynik, trasy: stan.plan.trasy, odswiezone: true };
    } catch (e) {
      S.pobieranie = { blad: poLudzku(e) };
      O.zakoncz();
      await odswiezStanMap();
      return;
    }
    O.zakoncz();
    S.pobieranie = null;
    await odswiezStanMap();
  }

  function testBezSieci(wl) {
    O.ustawUdawanie(wl);
    styleSwitching = false;
    tryOnlineMap();          // przy udawaniu styl powstanie tylko z tego, co pobrane — czyli tak, jak bez zasięgu
    showOfflineBanner();
    render();
  }

  /* Jedna liczba obejmująca wszystko, co poleci przez łącze, i druga — ile to zajmie w telefonie.
     Obie są dokładne: liczone ze spisu paczek, a nie z szacunku na kafelek. */
  function rozmiarPaczki(plan) {
    if (!plan.czesci.length) return "";
    const rozbicie = plan.trasy ? " " + T("(mapa {m} + trasy {t})", { m: mb(plan.mapa / 1e6), t: mb(plan.graf / 1e6) }) : "";
    return `<p class="small muted"><b>${T("pobierze {x}", { x: mb(plan.bajty / 1e6) })}</b>${rozbicie} · ${T("zajmie w telefonie ok. {x}.", { x: mb(plan.zajmie / 1e6) })}
      ${T("To, co już masz w telefonie, nie pobierze się drugi raz.")}</p>`;
  }

  function paczkiCard() {
    const st = S.stanMap, pob = S.pobieranie, W = S.paczka;
    if (!S.spis && !S.spisBlad && !S.spisLaduje && !O.udaje()) wczytajSpis();
    const maPaczki = st?.paczki?.length;
    /* Mapa w telefonie się nie odświeża sama, więc po przebudowie paczek trzeba o tym powiedzieć —
       spokojnie, przy liście pobranych map, bez okna na pół ekranu i bez pobierania z własnej woli. */
    const nowsze = S.spis ? O.doAktualizacji(S.spis) : [];
    const nowszaDla = new Map(nowsze.map((n) => [n.id, n]));
    const lista = maPaczki ? st.paczki.map((x) => {
      const n = nowszaDla.get(x.id);
      return `<li>${esc(x.nazwa)}${x.trasy === false ? " " + T("(sama mapa)") : ""} — ${mb((x.bajtow || 0) / 1e6)}, ${esc(x.data)}${
        n ? `<br><span class="small">${n.powod === "niepelna"
            ? T("Ta mapa pobrała się nie w całości.")    // zerwane połączenie, nie nowsza wersja — nie mylmy tego
            : dzien(n.wersjaSerwera) === esc(x.data)
              ? T("Jest nowsza wersja tej mapy.")        // przebudowa tego samego dnia — dwie takie same daty tylko myliłyby
              : T("Jest nowsza mapa (z {data}). Twoja jest z {moja}.", { data: dzien(n.wersjaSerwera), moja: esc(x.data) })}
          <button class="btn ghost place-btn" data-act="mapa-odswiez" data-val="${esc(x.id)}"${pob ? " disabled" : ""}>${I("refresh-cw")}${
            n.powod === "niepelna" ? T("Dokończ pobieranie") : T("Zaktualizuj")} · ${mb(n.bajty / 1e6)}</button></span>` : ""}</li>`;
    }).join("") : "";
    const opcja = (rodzaj, etykieta) => `<button type="button" class="chip${W.rodzaj === rodzaj ? " on" : ""}" data-act="paczka-rodzaj" data-val="${rodzaj}">${T(etykieta)}</button>`;
    const obszary = dostepneObszary();
    const w = S.spis ? wyborPaczki() : null;
    const plan = w ? O.planuj(S.spis, w.opcje) : null;
    let wybor = "";
    if (S.spisLaduje && !S.spis) {
      wybor = `<p class="small muted">${T("Sprawdzam, jakie mapy są do pobrania…")}</p>`;
    } else if (!S.spis) {
      wybor = `<p class="sim">${esc(T(S.spisBlad || "Bez internetu nie sprawdzę, jakie mapy są do pobrania."))}</p>
        <button class="btn ghost" data-act="paczka-spis">${I("refresh-cw")}${T("Spróbuj ponownie")}</button>`;
    } else if (W.rodzaj === "promien") {
      wybor = `<div class="chips">${[25, 50, 75].map((r) => `<button type="button" class="chip${W.promienKm === r ? " on" : ""}" data-act="paczka-promien" data-val="${r}">${r} km</button>`).join("")}</div>
        <label class="small muted" for="paczka-punkt">${T("Wokół czego")}</label>
        <select id="paczka-punkt" data-sel="paczka-punkt">
          <option value="pozycja"${W.zPunktu === "pozycja" ? " selected" : ""}>${S.userPos ? T("mojej pozycji") : T("mojej pozycji (najpierw ustal pozycję)")}</option>
          ${S.places.map((pl) => `<option value="${esc(pl.id)}"${W.zPunktu === pl.id ? " selected" : ""}>${esc(pl.name || T(P.PLACE_KINDS?.[pl.kind]?.label || "miejsce"))}</option>`).join("")}
        </select>
        ${plan ? (plan.czesci.length ? rozmiarPaczki(plan)
          : `<p class="sim">${T("Dla tego miejsca nie ma jeszcze mapy do pobrania. Na razie dostępne: {lista}.", { lista: esc(obszary.join(", ")) })}</p>`) : ""}
        ${W.zPunktu === "pozycja" && !S.userPos ? `<div class="row">
            <button class="btn ghost" data-act="paczka-gps"${S.locatingPaczka ? " disabled" : ""}>${I("locate-fixed")}${S.locatingPaczka ? T("Ustalam…") : T("Ustal pozycję")}</button>
            <button class="btn ghost" data-act="paczka-mapa">${I("map")}${T("Wskaż na mapie")}</button></div>
          <p class="small muted">${T("Albo wybierz wyżej jedno z zapisanych miejsc.")}</p>` : ""}
        ${S.paczkaBlad ? `<p class="sim">${esc(T(S.paczkaBlad))}</p>` : ""}`;
    } else if (W.rodzaj === "woj") {
      const wszystkie = 16;
      wybor = `<label class="small muted" for="paczka-woj">${T("Województwo")}</label>
        <select id="paczka-woj" data-sel="paczka-woj"><option value="">${T("— wybierz —")}</option>
          ${obszary.map((n) => `<option value="${esc(n)}"${W.woj === n ? " selected" : ""}>${esc(n)} — ${mb(S.spis.obszary[n].bajty / 1e6)}</option>`).join("")}</select>
        ${obszary.length < wszystkie ? `<p class="small muted">${T("Na razie do pobrania: {n} z {w} województw. Pozostałe dochodzą.", { n: obszary.length, w: wszystkie })}</p>` : ""}
        ${plan ? rozmiarPaczki(plan) : ""}`;
    } else {
      wybor = `${plan ? rozmiarPaczki(plan) : ""}
        <p class="sim">${T("Pobieraj całą Polskę tylko przez wifi i tylko wtedy, gdy masz tyle wolnego miejsca w telefonie.")}</p>
        ${obszary.length < 16 ? `<p class="small muted">${T("Na razie w paczkach: {lista}.", { lista: esc(obszary.join(", ")) })}</p>` : ""}`;
    }
    const procent = pob && pob.razem ? Math.round((100 * pob.zrobione) / pob.razem) : 0;
    const wynik = !pob && S.pobranieWynik ? (() => {
      const r = S.pobranieWynik;
      if (r.aktualna) return `<p class="small trust-ok">${T("Ta mapa jest już aktualna.")}</p>`;
      if (r.anulowane) return `<p class="small muted">${r.odswiezone
        ? T("Przerwane. Mapa dalej działa — zaktualizowane fragmenty są już nowe, reszta została stara. Następna próba dobierze resztę.")
        : T("Przerwane. To, co zdążyło się pobrać, zostaje w telefonie — następna próba dobierze tylko resztę.")}</p>`;
      const kafelki = plural(r.kafelkow || 0, "kafelek mapy", "kafelki mapy", "kafelków mapy");
      if (r.odswiezone) return `<p class="small trust-ok">${T("Mapa zaktualizowana: {mb}, {kafelki}.", { mb: mb((r.pobrane || 0) / 1e6), kafelki })}</p>`;
      return `<p class="small trust-ok">${r.trasy
        ? T("Pobrano {mb}: {kafelki} i dane do tras dla {obszary}.", { mb: mb((r.pobrane || 0) / 1e6), kafelki, obszary: plural(r.komorekGrafu || 0, "obszaru", "obszarów", "obszarów") })
        : T("Pobrano {mb}: {kafelki}.", { mb: mb((r.pobrane || 0) / 1e6), kafelki })}${!r.pobrane ? " " + T("Wszystko było już w telefonie.") : ""}</p>`;
    })() : "";
    const styl = S.zasoby && (S.zasoby.styl.jasny && S.zasoby.styl.ciemny ? T("oba motywy") : S.zasoby.styl.jasny || S.zasoby.styl.ciemny ? T("jeden motyw") : T("brak"));
    return `<div class="card${maPaczki ? " sel" : ""}">
      <div class="row"><b class="grow">${T("Mapa offline")}${maPaczki ? " ✓" : ""}</b>
        ${maPaczki ? `<button class="btn ghost place-btn danger-ghost" data-act="mapy-usun">${I("trash-2")}${T("Usuń wszystkie mapy")}</button>` : ""}</div>
      ${maPaczki
        ? `<p class="small">${T("Pobrane:")} <b>${plural(st.kafelkow, "kafelek mapy", "kafelki mapy", "kafelków mapy")}</b>${S.zasoby
            ? ` · ${T("styl mapy: {s}", { s: styl })} · ${S.zasoby.trasy ? T("dane do tras: {n}", { n: plural(S.zasoby.trasy, "obszar", "obszary", "obszarów") }) : `<b>${T("bez danych do tras")}</b>`}` : ""}</p><ul class="small muted">${lista}</ul>`
        : `<p class="small muted">${T("Przy alarmie sieć bywa przeciążona. Mapa pobrana wcześniej działa bez internetu — punkty schronienia i odległości działają zawsze, offline dochodzą do nich ulice.")}</p>
           <p class="small muted">${T("<b>Mapa offline to też miejsce dla innych.</b> W czasie alarmu z Groty korzystają tysiące osób naraz, a serwer jest jeden. Każdy, kto ma mapę w telefonie, zwalnia łącze komuś, kto nie zdążył jej pobrać.")}</p>
           ${rule("P-AUTO")}`}
      <div class="chips">${opcja("promien", "Wokół miejsca")}${opcja("woj", "Województwo")}${opcja("polska", "Cała Polska")}</div>
      ${wybor}
      <h3>${T("Co pobrać")}</h3>
      <div class="chips">
        <button type="button" class="chip${W.zestaw === "trasy" ? " on" : ""}" data-act="paczka-zestaw" data-val="trasy">${T("Mapa i trasy")}</button>
        <button type="button" class="chip${W.zestaw === "mapa" ? " on" : ""}" data-act="paczka-zestaw" data-val="mapa">${T("Sama mapa")}</button>
      </div>
      ${W.zestaw === "trasy"
        ? `<p class="small muted">${T("<b>Mapa i trasy.</b> Bez internetu Grota poprowadzi Cię ulicami i chodnikami do schronienia albo do umówionego miejsca. To jedyny wariant, który działa poza miastem: sama mapa ma jakąś trzecią część ścieżek, więc bez danych do tras na wsi zwykle nie ma z czego policzyć drogi.")}</p>`
        : `<p class="small muted">${T("<b>Sama mapa — mniejsza paczka.</b> Zobaczysz mapę, punkty schronienia i odległości, ale bez internetu Grota <b>nie wyznaczy trasy</b> — pokaże kierunek w linii prostej i budynki po drodze. W mieście to zwykle wystarcza, na wsi bywa za mało.")}</p>`}
      ${pob?.blad ? `<p class="sim">${esc(T(pob.blad))}</p>` : ""}
      ${wynik}
      ${pob && !pob.blad
        ? `<p class="small">${pob.przerywam ? T("Przerywam…")
             : pob.etap === "spis" ? (pob.odswiezanie ? T("Sprawdzam, co się zmieniło na mapie…") : T("Sprawdzam, co jest do pobrania…"))
             : pob.etap === "styl" ? T("Pobieram wygląd mapy (kolory, ikony, napisy)…")
             : pob.odswiezanie ? T("Aktualizuję „{n}”: {x} z {razem}", { n: esc(pob.etykieta), x: mb((pob.zrobione || 0) / 1e6), razem: mb((pob.razem || 0) / 1e6) })
             : T("Pobieram „{n}”: {x} z {razem}", { n: esc(pob.etykieta), x: mb((pob.zrobione || 0) / 1e6), razem: mb((pob.razem || 0) / 1e6) })}</p>
           <div class="pasek"><i style="width:${procent}%"></i></div>
           <p class="small muted">${T("Możesz zamknąć tę kartę, ale nie aplikację. Po zerwaniu połączenia pobieranie samo spróbuje jeszcze raz.")}</p>
           <button class="btn ghost" data-act="paczka-anuluj">${T("Przerwij")}</button>`
        : `<div class="row"><button class="btn" data-act="paczka-pobierz"${plan && plan.czesci.length ? "" : " disabled"}>${I("map")}${T("Pobierz mapę")}</button>
             <button class="btn ghost" data-act="test-offline">${I("timer")}${T("Sprawdź bez internetu")}</button></div>`}
    </div>`;
  }

  /* Dwie liczby, które muszą być identyczne w komunikacie na górze ekranu i w pasku na dole:
     czas dojścia do najbliższego schronienia i czas do zagrożenia z alarmu Strażnika. */
  /* Czas dojścia do punktu: z wyznaczonej trasy, gdy już jest (także z Twojej nagranej), a do tego czasu
     szacunek z odległości. Na jednym ekranie nie może być dwóch różnych minut — test alarmu na emulatorze
     pokazał „ok. 7 min (szacunek)” i „Trasa 767 m · ok. 10 min” na tej samej karcie, a ostrzeżenie liczyło
     z 7. Trasa po ulicach bywa dużo dłuższa niż linia prosta, więc szacunek potrafi powiedzieć „zdążysz”,
     gdy prawdziwa droga mówi „nie zdążysz”. */
  function dojscie(c) {
    const R = S.route;
    if (c && R && R.id === c.p.id && !R.loading && !R.failed && R.durMin != null) return { min: R.durMin, distM: R.distM, zTrasy: true };
    return { min: c ? c.estMin : null, distM: c ? c.distM : null, zTrasy: false };
  }

  // Czy według najlepszej wiedzy (trasa, a bez niej szacunek) nie zdążysz do pierwszej propozycji.
  function nieZdazysz() {
    if (!porownujCzas()) return false;
    const o = S.live?.options?.[0], eta = S.etaMin, d = dojscie(o);
    return !!o && eta != null && d.min != null && d.min > eta;
  }

  function liczbyCzasu() {
    if (!porownujCzas()) return null;
    const o = S.live?.options?.[0], eta = S.etaMin, d = dojscie(o);
    return o && d.min != null && eta != null ? { dojscie: d.min, eta, zTrasy: d.zTrasy } : null;
  }

  /* „Nie zdążysz” (MIX B+C): wynik dużymi literami, dwie liczby obok siebie, zastrzeżenie i — w alarmie —
     pełna uwaga o tym, czego Strażnik nie widzi. Te same liczby co w pasku na dole (liczbyCzasu → dojscie). */
  function ramkaNieZdazysz() {
    const p = liczbyCzasu(), a = alarmTrwa() ? S.alarm : null;
    return `<div class="warn-box ramka-alarmu">
      <div class="row ramka-gora"><span class="grow">${I("siren")}${a ? T("Czas z alarmu Strażnika") : T("Czas do zagrożenia")}</span>${a && (a.miejsce || a.voiv) ? `<span class="small">${esc(a.miejsce || a.voiv)}</span>` : ""}</div>
      <p class="wynik-alarmu">${T("Według szacunku nie zdążysz:")}</p>
      ${p ? `<dl class="liczby-czasu">
          <div><dt>${I(MODE_ICONS[S.mode])}${p.zTrasy ? T("dojście trasą") : T("dojście")}</dt><dd>${T("ok. {m} min", { m: p.dojscie })}</dd></div>
          <div><dt>${I("timer")}${T("zagrożenie za")}</dt><dd class="eta">${T("{m} min", { m: p.eta })}</dd></div></dl>`
        : `<p><b>${T("zagrożenie może być bliżej niż czas dojścia")}</b></p>`}
      <p class="small"><b>${T("To szacunek Groty, nie gwarancja — te same minuty pokazuje pasek na dole ekranu.")}</b></p>
      ${a ? `<p class="small">${uwagaWidoczne()}</p>` : ""}
    </div>`;
  }

  const zdanieCzasu = (p) => p.zTrasy
    ? T("dojście trasą ok. {d} min, zagrożenie za {eta} min", { d: p.dojscie, eta: p.eta })
    : T("dojście ok. {d} min, zagrożenie za {eta} min", { d: p.dojscie, eta: p.eta });

  function simBox() {
    const L = S.live, o = L?.options?.[0], eta = S.etaMin;
    // W Strażniku bez alarmu nie ma czego pokazywać — symulacja czasu to narzędzie prototypu, nie dla ludzi
    if (MODUL && !alarmTrwa()) return "";
    let result = "";
    if (porownujCzas()) {
      if (!L) result = `<p class="small sim">${T("Najpierw ustal pozycję (przycisk TERAZ, adres albo „Jestem w”) — wtedy symulacja porówna czas dojścia z czasem do zagrożenia.")}</p>`;
      else if (!o) result = "";
      else if (dojscie(o).min == null) result = "";
      else if (nieZdazysz()) result = `<div class="warn-box small"><b>${T("Według szacunku nie zdążysz:")}</b> ${zdanieCzasu(liczbyCzasu())}. ${T("Na górze ekranu są zasady z poradnika na taką sytuację.")}</div>`;
      else result = `<p class="small trust-ok">${T("Według szacunku zdążysz: {zdanie}. To szacunek, nie gwarancja.", { zdanie: zdanieCzasu(liczbyCzasu()) })}</p>`;
      if (result && alarmTrwa()) result += `<p class="small muted">${uwagaWidoczne()}</p>`;
    }
    if (alarmTrwa()) {
      const a = S.alarm;
      return `<div class="card sim-box">
        <div class="row"><b class="grow">${T("Czas z alarmu Strażnika")}</b>${a.miejsce || a.voiv ? `<span class="badge">${esc(a.miejsce || a.voiv)}</span>` : ""}</div>
        <p class="small">${a.etaVoivMin != null
          ? T("Zagrożenie za <b>{eta} min</b> — ta sama wartość, którą pokazuje Strażnik.", { eta: a.etaVoivMin }) + (a.hard === false
              ? " " + T("Alarm opiera się na źródłach pośrednich, więc Grota nie porównuje go z czasem dojścia.") : "")
          : T("Strażnik nie podaje teraz czasu do zagrożenia. Grota go nie zgaduje — pokazuje odległości i kierunek.")}</p>
        ${result}
      </div>`;
    }
    return `<div class="card sim-box">
      <div class="row"><b class="grow">${T("Symulacja ostrzeżenia Strażnika")}</b><span class="badge">${T("prototyp")}</span></div>
      <p class="small muted">${T("Po połączeniu ze Strażnikiem czas przyjdzie z alarmu. Grota porówna go z czasem dojścia — jeśli nie zdążysz, zamiast prowadzić pokaże zasady z „Poradnika” (s. 29). Wybierz, za ile minut zagrożenie:")}</p>
      <div class="chips">${[null, 2, 5, 10, 15, 30].map((v) =>
        `<button type="button" class="chip${eta === v ? " on" : ""}" data-act="eta" data-val="${v ?? ""}">${v == null ? T("brak") : T("{m} min", { m: v })}</button>`).join("")}</div>
      ${result}
    </div>`;
  }

  function viewTeraz() {
    let body;
    if (S.locating) {
      body = `<div class="card ustalam"><b>${I("locate-fixed")}${T("Ustalam Twoją pozycję…")}</b><p class="small muted">${T("Nie chcesz czekać? Wybierz, gdzie jesteś:")}</p></div>
        ${jestemW("albo wpisz adres / miejscowość")}`;
    } else if (S.pick?.purpose === "live") {
      body = `<p class="sim">${T("Dotknij mapy w miejscu, w którym jesteś.")}</p>`;
    } else if (S.liveError) {
      body = `<p class="sim">${esc(T(S.liveError))}</p>
        <button class="btn ghost szeroki" data-act="retry-locate">${I("refresh-cw")}${T("Spróbuj ponownie")}</button>
        ${jestemW()}`;
    } else if (S.live && S.live.pozaZasiegiem) {
      body = posLine() + `<div class="card"><p><b>${T("Jesteś poza zasięgiem danych Groty.")}</b></p>
        <p class="small">${S.posLabel ? T("Wybrane miejsce leży poza Polską.") : T("Według pozycji z telefonu jesteś poza Polską.")}
        ${T("Grota zna miejsca schronienia tylko w Polsce — najbliższe jest {d} stąd, więc nie wyznacza trasy. Poza Polską stosuj się do komunikatów tamtejszych służb.", { d: fmtDist(S.live.pozaZasiegiem) })}</p>
        <p class="small muted">${T("Jesteś w Polsce, tuż przy granicy? Telefon mógł podać złą pozycję — wybierz, gdzie jesteś:")}</p>
        <button class="btn ghost szeroki" data-act="retry-locate">${I("refresh-cw")}${T("Spróbuj ponownie")}</button></div>
        ${jestemW()}`;
    } else if (S.live && S.coarse && !S.coarseOk) {
      body = `<p class="sim">${esc(COARSE_TEXT(S.userPos.acc))}</p>
        <button class="btn ghost szeroki" data-act="coarse-ok">${I("eye")}${T("Pokaż mimo to")}</button>
        ${jestemW()}`;
    } else if (S.live) {
      const L = S.live;
      const here = S.userPos && S.places.find((pl) => C.distanceM(pl.lat, pl.lon, S.userPos.lat, S.userPos.lon) <= 300);
      const late = nieZdazysz();
      /* MIX B+C: najpierw to, co najważniejsze w tej chwili — przy „nie zdążysz” porównanie i zasady,
         w zwykłym wyniku od razu propozycja (adres, czas, mapa, PROWADŹ). Pozycja, środek transportu,
         filtr i reszta niżej; nic nie znika. Ta sama treść co wcześniej, inna kolejność. */
      const pozycja = posLine() + (S.coarse && !S.posLabel ? `<p class="sim">${esc(T("Pozycja przybliżona ({acc}) — wynik może dotyczyć innego miejsca.", { acc: fmtAcc(S.userPos.acc) }))}</p>` : "")
        + skadSzukam();
      const wynik = (L.doubtfulOnly && L.options.length ? `<p class="sim">${T("W pobliżu są tylko punkty o wątpliwym położeniu — szukaj w terenie budynku, nie szpilki.")}</p>` : "")
        + (L.options.length ? mainOption(L.options[0])
          /* Punkty się nie wczytały (brak sieci przy pierwszym wejściu, uszkodzony plik). Bez tego TERAZ
             w kółko pisało „Wczytuję punkty — za chwilę pokażę najbliższe”, choć nic już się nie wczytywało. */
          : S.dataError ? `<div class="warn-box"><b>${esc(T(S.dataError))}</b>
              <p class="small">${T("Sprawdź połączenie i spróbuj ponownie — albo kieruj się zasadami niżej.")}</p>
              <button type="button" class="btn" data-act="dane-ponow">${I("refresh-cw")}${T("Spróbuj ponownie")}</button></div>`
          // Punkty jeszcze się wczytują (pierwsze wejście albo powrót na słabszym telefonie) — nie wolno wtedy
          // powiedzieć „brak punktów w pobliżu”, bo przy alarmie ktoś uwierzy i nie będzie szukał dalej.
          : !S.points.length ? `<p class="sim">${T("Wczytuję punkty schronienia — za chwilę pokażę najbliższe. Zasady niżej działają już teraz.")}</p>`
          : S.liveFilter.dostep.length ? `<p class="sim">${T("Brak punktów spełniających filtr w pobliżu. Zaznacz więcej rodzajów poniżej.")}</p>`
          : `<p class="sim">${T("Nie zaznaczono żadnego rodzaju dostępu — zaznacz co najmniej jeden poniżej.")}</p>`)
        + (L.closerDoubtful?.length ? `<div class="card"><p class="small muted">${T("Bliżej jest {ile} o wątpliwym położeniu (najbliższy {d}) — Grota do nich nie prowadzi, bo szpilka stoi obok budynku albo w innym miejscu niż adres.", { ile: plural(L.closerDoubtful.length, "punkt", "punkty", "punktów"), d: fmtDist(L.closerDoubtful[0].distM) })}</p>${notkaOBledach("bledy-blizej")}</div>` : "")
        + (L.options.length > 1 ? `<h3>${T("Inne opcje")}</h3>${L.options.slice(1).map(otherOption).join("")}` : "");
      const ustawienia = modeButtons()
        + (S.mode === "driving" ? rule("I-SAMOCHOD") + rule("P-AUTO") : "")
        + liveFilterBar();
      body = late
        ? ramkaNieZdazysz() + rule("I-NIE-RYZYKUJ", true) + rule("P-NIE-ZDAZE", true)
          + pozycja + (here && here.spot ? spotCard(here, late) : "")
          + rule("P-POZA-DOMEM", true) + rule("I-DWIE-SCIANY", true) + rule("I-PODZIEMIA", true)
          + ustawienia + wynik + celCard()
        : wynik + pozycja + (here && here.spot ? spotCard(here, late) : "") + ustawienia + celCard();
    } else {
      body = `<button class="btn huge red" data-act="teraz">${T("GDZIE SIĘ SCHRONIĆ TERAZ")}</button>
        <p class="small muted">${T("Ustalę Twoją pozycję i wskażę najbliższe sprawdzone miejsce schronienia. Trasę poprowadzi Google Maps.")}</p>
        ${jestemW("GPS nie działa? Wpisz adres albo miejscowość")}
        ${modeButtons()}
        ${celCard()}`;
    }
    /* MIX B+C: „Sygnały alarmowe” (P-ALARM) pod wynikiem — pierwsza na ekranie jest propozycja albo
       „nie zdążysz” z zasadami. Uwaga o źródłach pośrednich zostaje na górze, bo zmienia znaczenie wyniku. */
    return `${wzywacDoSchronienia() ? "" : notkaOZrodle()}
      ${alarmGdzieIndziej()}
      ${body}
      ${wzywacDoSchronienia() ? rule("P-ALARM", true) : ""}
      <details class="card"${rozwin("zasady-teraz")}><summary>${T("Pamiętaj — zasady z poradnika i instrukcji")}</summary>${rule("I-PUNKT")}${rule("P-POWIETRZE")}${rule("P-OTWARTY-TEREN")}${rule("P-NIE-WYCHODZ")}${rule("P-EWAKUACJA")}</details>
      ${simBox()}`;
  }

  /* Przygotuj (MIX B+C): przegląd z kaflem „Mapa offline” i listami jako wierszami; mapa offline i każda
     lista to osobny ekran z powrotem. Te same dane i akcje: paczkiCard(), checklist(), toggle-list, prep. */
  function stanMapOffline() {
    const st = S.stanMap, pob = S.pobieranie;
    if (pob) return { ok: false, tekst: T("Pobieram… {p}%", { p: pob.razem ? Math.round((100 * pob.zrobione) / pob.razem) : 0 }) };
    if (st?.paczki?.length) return { ok: true, tekst: T("Pobrana"), opis: `${st.paczki.map((x) => esc(x.nazwa)).join(", ")} · ${mb(st.paczki.reduce((n, x) => n + (x.bajtow || 0), 0) / 1e6)}` };
    return { ok: false, tekst: T("Nie pobrano") };
  }
  const wrocPrzygotuj = () => `<button type="button" class="btn ghost wroc" data-act="prz-wstecz">${I("chevron-left")}${T("Przygotuj się")}</button>`;
  function viewPrzygotuj() {
    if (S.przWidok === "offline") return `${wrocPrzygotuj()}${paczkiCard()}`;
    const otwarta = S.openList && P.CHECKLISTS.find((L) => L.id === S.openList);
    if (otwarta) {
      const klucze = otwarta.items.map((_, i) => `${otwarta.id}:${i}`), cos = klucze.some((k) => S.prep[k]);
      return `${wrocPrzygotuj()}${checklist(otwarta.id, false, true)}
        ${S.cofnijListe?.id === otwarta.id ? `<div class="card komunikat"><p class="small">${T("Zaznaczenia tej listy wyczyszczone.")}</p>
          <button type="button" class="btn ghost" data-act="lista-cofnij">${I("refresh-cw")}${T("Cofnij")}</button></div>` : ""}
        ${cos ? `<button type="button" class="btn ghost danger-ghost szeroki" data-act="lista-wyczysc" data-id="${esc(otwarta.id)}">${I("trash-2")}<span class="grow">${T("Wyczyść zaznaczenia tej listy")}</span></button>` : ""}`;
    }
    const total = P.CHECKLISTS.reduce((n, L) => n + L.items.length, 0);
    const done = Object.values(S.prep).filter(Boolean).length;
    const m = stanMapOffline();
    return `<div class="row view-head"><h2 class="grow">${T("Przygotuj się")}</h2>
        <button class="btn ghost place-btn" data-act="close-view">${I("x")}${T("Zamknij")}</button></div>
      <button type="button" class="kafel-offline" data-act="prz-widok" data-val="offline">
        <span class="kafel-offline-ic">${I("map")}</span>
        <span class="grow"><b>${T("Mapa offline")}</b>
          <span class="small ${m.ok ? "trust-ok" : "muted"}">${m.ok ? I("check") : ""}${m.tekst}</span>
          ${m.opis ? `<span class="small muted">${m.opis}</span>` : ""}</span>${I("chevron-right")}</button>
      <div class="row listy-gora"><h3 class="grow">${T("Listy przygotowań")}</h3><span class="small listy-licznik">${T("{n} z {razem}", { n: done, razem: total })}</span></div>
      <div class="pasek" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}" aria-label="${esc(T("Zrobione: {n} z {razem}.", { n: done, razem: total }))}"><i style="width:${total ? Math.round((100 * done) / total) : 0}%"></i></div>
      <ul class="listy-wiersze">${P.CHECKLISTS.map((L) => {
        const z = L.items.filter((_, i) => S.prep[`${L.id}:${i}`]).length;
        return `<li><button type="button" class="wiersz-listy lista-${poziomListy(z, L.items.length)}" data-act="toggle-list" data-id="${esc(L.id)}">
          ${L.ikona ? I(L.ikona, "lista-ic") : `<span class="lista-ic"></span>`}<span class="grow">${esc(T(L.title))}</span>
          <span class="lista-licznik">${z}/${L.items.length}</span>${I("chevron-right")}</button></li>`;
      }).join("")}</ul>
      <p class="small muted">${T("Listy są cytatem z „Poradnika bezpieczeństwa”. Zaznaczaj, co już masz — postęp zostaje tylko na tym urządzeniu.")}</p>
      ${rule("P-DOM")}
      <p class="small">${S.places.length ? T("Miejsce w budynku dla domu, pracy i szkoły zapiszesz w zakładce „Moje miejsca”.") : T("Dodaj dom, pracę lub szkołę w zakładce „Moje miejsca” — zapiszesz tam też swoje miejsce w budynku.")}</p>`;
  }

  const RULE_SECTIONS = [
    ["sygnaly-alarmowe-i-komunikaty-ostrzegawcze", "Sygnały alarmowe", "siren"],
    ["atak-z-powietrza", "Atak z powietrza", "rocket"],
    ["schronienia", "Schronienia", "shield-check"],
    ["ewakuacja", "Ewakuacja", "footprints"],
    ["przygotuj-swoje-otoczenie", "Przygotuj swoje otoczenie", "house"],
    ["plan-na-kryzys", "Plan na kryzys", "clipboard-list"],
  ];

  const link = (href, tekst) => `<a href="${href}" target="_blank" rel="noopener">${tekst}</a>`;

  /* Wybór języka. Napis nad przyciskami jest we wszystkich trzech językach naraz — ktoś, kto przypadkiem
     przełączył na nieznany sobie język, musi móc wrócić bez czytania. */
  function wyborJezyka() {
    return `<div class="card jezyki"><b>Język · Language · Мова</b>
      <div class="chips">${J.JEZYKI.map((j) => `<button type="button" class="chip${J.jezyk === j ? " on" : ""}" data-act="jezyk" data-val="${j}" lang="${j}">${J.NAZWY[j]}</button>`).join("")}</div>
      ${J.jezyk === "pl" ? "" : `<p class="small muted">${T("Grota jest przetłumaczona przez autora aplikacji. Cytaty z „Poradnika bezpieczeństwa” to nasze tłumaczenie — oficjalny Poradnik jest tylko po polsku, a odnośniki prowadzą do polskiego oryginału. Adresy i nazwy miejsc zostają po polsku, tak jak na tabliczkach.")}</p>`}
    </div>`;
  }

  // data zbioru PSP w zapisie 21.09.2026 — cyfry są takie same we wszystkich trzech językach
  function dataDanych() {
    const d = S.meta?.data_danych || "";
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
    return m ? `${m[3]}.${m[2]}.${m[1]}` : d;
  }

  /* Zasady (MIX B+C): trzy części — Poradnik, Instrukcja MSWiA, Dane — i wyszukiwarka w bieżącej części.
     Szukanie działa na gotowej treści w panelu (filtrujZasady), łącznie ze zwiniętymi sekcjami, i niczego
     nie zapisuje; panel nie jest przerysowywany przy każdej literze. Treść bez zmian, tylko podzielona. */
  const ZASADY_CZESCI = [["poradnik", "Poradnik", "Szukaj w poradniku"], ["instrukcja", "Instrukcja MSWiA", "Szukaj w instrukcji"], ["dane", "Dane", "Szukaj w danych"]];
  function viewZasady() {
    const ids = Object.keys(C.RULES), W = S.zasadyWidok || "poradnik";
    const czesc = ZASADY_CZESCI.find((c) => c[0] === W);
    return `<div class="row view-head"><h2 class="grow">${T("Zasady Groty")}</h2>
        <button class="btn ghost place-btn" data-act="close-view">${I("x")}${T("Zamknij")}</button></div>
      ${wyborJezyka()}
      <div class="seg zasady-czesci" role="group" aria-label="${esc(T("Część zasad"))}">${ZASADY_CZESCI.map(([k, nazwa]) =>
        `<button type="button" data-act="zasady-czesc" data-val="${k}" class="${k === W ? "on" : ""}" aria-pressed="${k === W}"><span>${T(nazwa)}</span></button>`).join("")}</div>
      <div class="zasady-szukaj"><label class="tylko-czytnik" for="zasady-szukaj">${T(czesc[2])}</label>${I("search")}
        <input type="search" id="zasady-szukaj" placeholder="${esc(T(czesc[2]))}" value="${esc(S.zasadyQ || "")}" enterkeyhint="search" autocomplete="off"></div>
      <p id="zasady-status" class="small muted" role="status" aria-live="polite"></p>
      ${W === "poradnik" ? `<p>${T("Grota nie tworzy własnych procedur. Każde zalecenie pochodzi z „Poradnika bezpieczeństwa” (Rząd RP, nr publikacji 1/2025) i ma numer strony. Nazwy rozdziałów są z poradnika, podtytuły dodaliśmy sami, żeby odróżnić zalecenia z tego samego rozdziału.")}</p>
      ${RULE_SECTIONS.map(([slug, label, ikona]) => {
        const grupa = ids.filter((id) => C.RULES[id].slug === slug && C.RULES[id].zrodlo !== "instrukcja");
        return grupa.length ? `<details class="card sekcja-zasad" data-szukaj style="--rc:${RULE_COLORS[slug]}"${rozwin(`zs-${slug}`)}><summary>${I(ikona, "sekcja-ic")}<span>${esc(T(label))}</span></summary>${grupa.map((id) => rule(id, false, true)).join("")}</details>` : "";
      }).join("")}` : ""}
      ${W === "instrukcja" ? `<h3 class="rule-section" style="--rc:${KOLOR_INSTRUKCJI}">${I("book-open", "sekcja-ic")}${T("Instrukcja reagowania MSWiA")}</h3>
      <p class="small muted">${T("Osobny materiał MSWiA i Państwowej Straży Pożarnej z 25 września 2026, nazwany przez ministerstwo rozwinięciem „Poradnika bezpieczeństwa”. Mówi to, czego w Poradniku nie ma: jak wybrać pomieszczenie i czego szukać w piwnicy albo garażu.")}</p>
      ${ids.filter((id) => C.RULES[id].zrodlo === "instrukcja").map((id) => `<div data-szukaj>${rule(id, false, true)}</div>`).join("")}` : ""}
      ${W === "dane" ? `
      <details class="card sekcja-zasad" data-szukaj${rozwin("zd-0")}><summary>${T("Czego poradnik nie określa")}</summary>
      <p>${T("Poradnik nie podaje progu minut, po którym nie zdążysz dojść do schronienia, ani nie wskazuje środka transportu na czas ataku. Grota tego nie dopowiada: pokazuje szacunki i cytuje zasady.")}</p>
      </details>
      <details class="card sekcja-zasad" data-szukaj${rozwin("zd-1")}><summary>${T("Dlaczego w Grocie nie ma „schronów”")}</summary>
      <p>${T("Inwentaryzacja Państwowej Straży Pożarnej z lat 2022–2023 wykazała w Polsce 1 903 schrony, 8 719 ukryć i 224 113 miejsc doraźnego schronienia. Publiczny zbiór „Punkty schronienia w Polsce”, na którym opiera się Grota, <b>nie rozróżnia tych kategorii</b> — wszystkie rekordy mają ten sam rodzaj.")}</p>
      <p>${T("Pełne dane, w tym rodzaj obiektu, pojemność i stan techniczny, trafiają do Centralnej Ewidencji Obiektów Zbiorowej Ochrony (CEOZO), którą prowadzi Komendant Główny PSP. Zgodnie z {a113} dane z tej ewidencji <b>nie są informacją publiczną</b>, a część z nich ma klauzulę „zastrzeżone”. {a114} przewiduje do wiadomości publicznej tylko ogólne dane dla województw i powiatów oraz informowanie o położeniu obiektów.", {
        a113: link("https://lexlege.pl/ochr-ludn-i-oc/art-113/", T("art. 113 ustawy o ochronie ludności i obronie cywilnej")),
        a114: link("https://lexlege.pl/ochr-ludn-i-oc/art-114/", T("Art. 114")) })}</p>
      <p>${T("Komenda Główna PSP potwierdziła nam na piśmie (odpowiedź z 25 września 2026 na wniosek o informację publiczną), że rejestr obejmuje także obiekty, wobec których trwa postępowanie o uznanie za budowlę ochronną, obiekty pełniące taką funkcję wcześniej i planowane miejsca doraźnego schronienia, a aplikacja „Gdzie się ukryć” publikuje je „bez wskazywania ostatecznej kategorii obiektów”. Kategorię ustalają organy ochrony ludności, a straż pożarna wykonuje ich polecenia.")}</p>
      <p>${T("Dlatego Grota pokazuje punkty schronienia bez etykiety „schron”. Oznaczanie ich na podstawie map społecznościowych byłoby zgadywaniem: obiekty opisane w OpenStreetMap jako bunkry to w większości fortyfikacje z wojen i ruiny. Rodzaj obiektu należy do danych rejestru (art. 108 ust. 5 ustawy), ale w publikowanym zbiorze go nie ma; jeśli PSP go udostępni, dodamy go. Daty weryfikacji nie dodamy: Komenda Główna PSP odpowiedziała nam, że rejestr jej nie prowadzi i nie planuje jej udostępniania.")}</p>
      <p class="small">${T("Źródła:")} ${link("https://isap.sejm.gov.pl/isap.nsf/DocDetails.xsp?id=WDU20240001907", T("ustawa z 5.12.2024 o ochronie ludności i obronie cywilnej"))} ·
      ${link("https://isap.sejm.gov.pl/isap.nsf/DocDetails.xsp?id=WDU20250000922", T("rozporządzenie MSWiA z 7.07.2025 o CEOZO"))} ·
      ${link("https://dane.gov.pl/pl/dataset/28058", T("zbiór „Punkty schronienia w Polsce” na dane.gov.pl"))}.</p>

      </details>
      <details class="card sekcja-zasad" data-szukaj${rozwin("zd-2")}><summary>${T("Twoje dane")}</summary>
      <p>${T("Miejsca, notatki, nagrane trasy i ustawienia zapisują się <b>tylko w pamięci tego urządzenia</b>. Autor aplikacji ich nie widzi i nigdzie nie wysyła.")} ${NA_IOS ? T("Kopia zapasowa iCloud może przenieść je na Twoje konto Apple.") : T("Kopia zapasowa Androida ich nie obejmuje (w Strażniku jest wyłączona) — po zmianie telefonu albo odinstalowaniu aplikacji trzeba je zapisać od nowa.")}</p>
      <p>${T("Co opuszcza telefon i kiedy: wpisany adres trafia do wyszukiwarki GUGiK; po naciśnięciu TERAZ — od razu, bez osobnego pytania — Twoja dokładna pozycja i współrzędne proponowanego punktu idą do serwera tras FOSSGIS, który rysuje drogę; współrzędne punktu do usługi zdjęć GUGiK; oglądany fragment mapy do OpenFreeMap; po naciśnięciu „Prowadź” albo „Street View” — do Google. Bez tych czynności nic nie wychodzi z telefonu.")}</p>
      <p>${T("Mapa offline: paczki mapy pobierasz z serwera Strażnika. Prosimy o fragmenty pokrywające wybrany przez Ciebie obszar, więc serwer (i Cloudflare, przez który działa) widzi, o które kwadraty siatki pytasz — każdy ma około 12 na 20 kilometrów. Z samego pobierania da się więc wyczytać okolicę, dla której chcesz mieć mapę bez internetu — z dokładnością do takiego kwadratu, nie do adresu. Jeśli wolisz tego uniknąć, wybierz „Województwo” albo „Cała Polska” zamiast „Wokół miejsca”.")}</p>

      </details>
      <details class="card sekcja-zasad" data-szukaj${rozwin("zd-3")}><summary>${T("Z kiedy są punkty")}</summary>
      <p>${T("Punkty schronienia pochodzą z publicznego wykazu Komendy Głównej PSP — <b>stan na {data}</b>. W tej wersji aplikacji jest ich {ile}; wykaz jest wpisany w aplikację i działa bez internetu.", {
        data: esc(dataDanych()), ile: J.liczba(S.points.length) })}</p>
      <p>${T("Wykaz się zmienia: obiekty dochodzą, znikają, dostają poprawione współrzędne. Grota nie dociąga go w tle — nowszy wykaz dostajesz razem z aktualizacją aplikacji. Jeśli data powyżej jest stara, sprawdź, czy nie ma nowszej wersji Groty.")}</p>
      <p>${T("Komenda Główna PSP aktualizuje zbiór na dane.gov.pl raz w tygodniu i nie udostępnia API — pisemnie potwierdziła, że nie planuje go uruchomić. Ta cotygodniowa publikacja to jedyne źródło, z którego bierzemy punkty.")}</p>
      </details>
      <details class="card sekcja-zasad" data-szukaj${rozwin("zd-4")}><summary>${T("Ograniczenia danych")}</summary>
      <p>${T("Publiczny zbiór PSP nie podaje rodzaju obiektu, liczby miejsc ani tego, czy obiekt jest teraz otwarty. „Na żądanie” oznacza, że ktoś musi go otworzyć.")}</p>
      <p>${T("Położenie sprawdzamy automatycznie: czy punkt stoi na budynku, czy zgadza się z adresem, czy leży we właściwej gminie i województwie. Punkty wątpliwe (czerwona obwódka) nie są polecane jako pierwsze; „do sprawdzenia” (żółta) to drobniejsze rozbieżności. To nie jest kontrola obiektu przez urząd.")}</p>
      ${Object.keys(S.meta?.pominiete || {}).length ? `<p>${T("Punkty pominięte w tej wersji: {n}. Ich współrzędne z wykazu PSP leżą ponad 5 km poza województwem z adresu, więc prowadziłyby w złe miejsce. Wrócą, gdy PSP je poprawi.", { n: J.liczba(Object.keys(S.meta.pominiete).length) })}</p>` : ""}
      </details>
      <details class="card sekcja-zasad" data-szukaj${rozwin("zd-5")}><summary>${T("Przesunięte szpilki — błąd źródła, nie Groty")}</summary>
      <p>${T("W publicznym zbiorze PSP część punktów ma współrzędne postawione obok budynku, którego dotyczą. Sprawdziliśmy to na danych z całej Polski: <b>967 punktów</b> (1,1%) nie stoi na żadnym budynku. Przy 603 z nich budynek jest w promieniu 30 m (najczęściej blok — szpilka wylądowała na podwórku, parkingu albo trawniku), przy 246 w 30–60 m, przy 94 w 60–150 m, a <b>24 punkty nie mają żadnego budynku w promieniu 150 m</b> — tam szpilka wskazuje pole, las albo miejsce poza miejscowością z adresu.")}</p>
      <p>${T("To błąd danych źródłowych i ich dalszego przetwarzania, nie Groty. Nie przesuwamy punktów po cichu, bo nie mamy czym potwierdzić, gdzie naprawdę jest schronienie. Zamiast tego: oznaczamy je, nie polecamy jako pierwszych i przy każdym piszemy, co stoi najbliżej szpilki i jak daleko — żeby w terenie szukać budynku, a nie kropki na mapie.")}</p>
      <p>${T("Jeśli widzisz punkt postawiony w złym miejscu, zgłoś to gminie albo komendzie PSP, która przekazuje dane do zbioru — poprawka u źródła naprawia go we wszystkich aplikacjach naraz.")}</p>
      <p>${T("Czas dojścia to szacunek: zanim trasa się wyznaczy — z odległości w linii prostej, potem z trasy po drogach i ścieżkach (bez korków i utrudnień). Nie jest gwarancją.")}</p>
      </details>
      <details class="card sekcja-zasad" data-szukaj${rozwin("zd-6")}><summary>${T("Źródła")}</summary>
      <p class="small">${T("Zasady i listy kontrolne: {autorzy}, „{tytul}”, {wydanie}, {wersja}, licencja {licencja}.", {
        autorzy: esc(P.SOURCE.authors), tytul: esc(P.SOURCE.title), wydanie: esc(T(P.SOURCE.edition)),
        wersja: link(esc(P.SOURCE.url), T("wersja internetowa na gov.pl")), licencja: link(esc(P.SOURCE.licenseUrl), esc(P.SOURCE.license)) })} ${esc(T(P.SOURCE.note))}</p>
      <p class="small">${T("Zasady oznaczone jako „Instrukcja reagowania”: {autorzy}, „{tytul}”, {wydanie}, {wersja}, licencja {licencja}. Cytaty przepisane zwykłym pismem — oryginał jest złożony wersalikami, słowa są bez zmian.", {
        autorzy: esc(P.SOURCE_INSTRUKCJA.authors), tytul: esc(P.SOURCE_INSTRUKCJA.title), wydanie: esc(T(P.SOURCE_INSTRUKCJA.edition)),
        wersja: link(esc(P.SOURCE_INSTRUKCJA.url), T("plik PDF na gov.pl")), licencja: link(esc(P.SOURCE_INSTRUKCJA.licenseUrl), esc(P.SOURCE_INSTRUKCJA.license)) })}</p>
      <p class="small">${T("Instrukcja MSWiA odsyła po lokalizacje punktów schronienia do urzędowej aplikacji {app}, prowadzonej przez Komendę Główną Państwowej Straży Pożarnej. Grota korzysta z tego samego wykazu PSP — różni się tym, że działa bez internetu, liczy czas dojścia i sprawdza położenie punktów.", {
        app: link("https://gdziesieukryc.pl", "gdziesieukryc.pl") })}</p>
      <p class="small">${T("{zrodlo}; dane z {data}. Kontrola budynków: {kontrola}. Mapa: OpenFreeMap, © OpenStreetMap. Zdjęcia z góry: ortofotomapa GUGiK (usługa WMS, pobierana na bieżąco, bez zapisywania). Biblioteka mapy: MapLibre (BSD).", {
        zrodlo: esc(T(S.meta?.zrodlo || "Komenda Główna PSP, dane.gov.pl, CC BY 4.0")), data: esc(S.meta?.data_danych || ""), kontrola: esc(S.meta?.kontrola_budynkow || "OpenStreetMap, ODbL") })}</p>
      <p class="small">${T("Wyszukiwanie adresów: usługa geokodowania GUGiK (zapytanie wysyłane dopiero po naciśnięciu „Szukaj”). Spis miejscowości do wyszukiwania bez internetu: OpenStreetMap (© współtwórcy OSM, ODbL). Ikony: Lucide (licencja ISC).")}</p>
      <p class="small">${T("Wstępna trasa na mapie: serwer tras FOSSGIS (OSRM, dane © współtwórcy OpenStreetMap) — pozycja i cel są wysyłane do tego serwera; trasa nie uwzględnia korków ani utrudnień.")} ${link("https://www.openstreetmap.org/fixthemap", T("Popraw mapę"))}. ${T("Rodzaj budynku (szkoła, blok, parking podziemny…): OpenStreetMap, nie dane PSP.")}</p>
      </details>
      <details class="card sekcja-zasad" data-szukaj${rozwin("zd-7")}><summary>${T("„W określonych godzinach” i „na żądanie”")}</summary>
      <p>${T("Według komunikatów PSP i samorządów o aplikacji „Gdzie się ukryć”: obiekty z godzinami są dostępne w czasie pracy placówki lub obecności obsługi, a obiekty „na żądanie” są zamknięte (np. piwnice bloków, garaże wspólnot) i w razie zagrożenia powinni je otworzyć zarządcy lub mieszkańcy w ramach wzajemnej pomocy. Publiczne dane nie podają godzin ani kontaktu — zapytaj zarządcę budynku zawczasu i zapisz odpowiedź przy swoim miejscu schronienia.")}</p>
      <p>${T("Komenda Główna PSP wyjaśniła nam (odpowiedź z 25 września 2026), że „Dostępność” to parametr pomocniczy z etapu rozpoznania obiektu i może się zmienić razem ze sposobem użytkowania budynku: całodobowa dotyczy zwykle obiektów z obsługą przez całą dobę, na przykład ochroną, „określone godziny” — urzędów czy szkół, a „na żądanie” najczęściej obiektów zamieszkania zbiorowego. Na pytanie, kto i w jakim trybie otwiera taki punkt w czasie alarmu i czy godziny są gdziekolwiek publikowane, odpowiedzi nie dostaliśmy.")}</p></details>` : ""}`;
  }

  function filtrujZasady() {
    const pole = document.getElementById("zasady-szukaj"), st = document.getElementById("zasady-status");
    if (!pole) return;
    const q = C.fold(pole.value || "").trim();
    /* Po rdzeniu: „piwnica” ma znaleźć „piwnice”, „schronienia” — „schronienie” (przegląd 27.12.2026).
       Słowo od 5 liter traci samogłoski z końca; wszystkie słowa muszą wystąpić. */
    const rdzenie = q.split(/\s+/).filter(Boolean).map((w) => (w.length >= 5 ? w.replace(/[aeiouy]+$/, "") : w));
    let ile = 0;
    for (const el of panel.querySelectorAll("[data-szukaj]")) {
      const tekst = q.length < 2 ? "" : C.fold(el.textContent);
      const pasuje = q.length < 2 || rdzenie.every((w) => tekst.includes(w));
      el.hidden = !pasuje;
      if (pasuje) ile++;
      if (pasuje && q.length >= 2 && el.tagName === "DETAILS") el.open = true;
    }
    if (st) st.textContent = q.length < 2 ? "" : ile ? T("Znaleziono: {n}", { n: ile }) : T("Nic nie znaleziono w tej części. Sprawdź pozostałe albo zmień słowo.");
  }

  let ostatniaZakladka = null;
  function render() {
    /* Nazwy zakładek do nagłówka-zaczepu. Wewnątrz render(), a nie jako stała modułu: pierwsze render()
       wychodzi z loadData() z góry pliku, zanim wykonanie dojdzie do stałych na dole — stała byłaby wtedy
       w martwej strefie i Grota wywracała się tuż po wczytaniu punktów (pasek stawał na 97%). */
    const TYTUL_ZAKLADKI = { mapa: "Mapa", miejsca: "Miejsca", teraz: "TERAZ", przygotuj: "Przygotuj", zasady: "Zasady" };
    root.querySelectorAll("[data-tab]").forEach((b) => {
      const tu = b.dataset.tab === S.tab;
      b.classList.toggle("on", tu);
      // sam kolor nie mówi czytnikowi, na której zakładce jesteśmy
      if (tu) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    const view = S.tab;
    if (root.dataset.view !== view) { root.dataset.view = view; requestAnimationFrame(() => map.resize()); }
    // duży tekst (od ok. 140% bazy 15 px): dolny pasek w dwóch rzędach po bokach TERAZ — inaczej etykiety nie mieszczą się w 1/5 szerokości
    // …także przy powiększeniu tekstu w Strażniku (130% zmienia czcionkę samej Groty, nie strony — przegląd
    // 27.12.2026: „Підготовка” łamało się w środku słowa już przy 115%); 16 px Groty = 115% (baza 14 px)
    const duzy = parseFloat(getComputedStyle(document.documentElement).fontSize) >= 21 || parseFloat(getComputedStyle(root).fontSize) >= 16;
    if (root.classList.contains("g-duzy-tekst") !== duzy) { root.classList.toggle("g-duzy-tekst", duzy); requestAnimationFrame(() => map.resize()); }
    ustawArkusz();
    /* Panel przerysowujemy w całości, więc bez tego przewinięcie skakało — najbardziej widać to było
       po ustaleniu pozycji i po pobraniu mapy, gdy karta zmienia wysokość. */
    const przewiniecie = panel.scrollTop, tabPrzed = ostatniaZakladka;
    // lista miejsc, ekran miejsca i jego edycja to osobne widoki — każdy zaczyna się od góry
    const widok = S.tab === "miejsca" ? `miejsca|${S.editPlace ? "e" : ""}${S.editPlace || S.openPlace || ""}`
      : S.tab === "przygotuj" ? `przygotuj|${S.przWidok || ""}|${S.openList || ""}`
      : S.tab === "zasady" ? `zasady|${S.zasadyWidok}` : S.tab;
    const wrocFokus = zapamietajFokus();
    /* Zaczep dla fokusu: Strażnik po otwarciu Groty przenosi tu fokus, a czytnik zapowiada, na której
       zakładce jesteśmy. Nagłówek jest tylko dla czytnika — na ekranie nazwę zakładki widać w pasku na dole. */
    wstawTresc(`<h2 id="g-tytul" tabindex="-1" class="tylko-czytnik">${esc(T(TYTUL_ZAKLADKI[S.tab] || "GROTA"))}</h2>`
      + kartaKomunikatu() + kartaPytania()
      + (S.pokazMape && S.tab !== "mapa" && S.tab !== "teraz" ? `<button type="button" class="btn ghost szeroki tylko-telefon" data-act="schowaj-mape">${I("chevron-up")}<span class="grow">${T("Schowaj mapę")}</span></button>` : "")
      + { teraz: viewTeraz, mapa: viewMapa, miejsca: viewMiejsca, przygotuj: viewPrzygotuj, zasady: viewZasady }[S.tab]());
    panel.scrollTop = tabPrzed === widok ? przewiniecie : 0;
    wrocFokus();
    if (S.tab === "zasady") filtrujZasady();
    ostatniaZakladka = widok;
    updateLiveDim();
  }

  /* ---------- panel mapy na telefonie: trzy wysokości (wygląd MIX B+C, etap 2) ----------
     Mapa zajmuje ekran, panel jest pod nią i ma trzy wysokości: niski (adres i odległość), średni (karta
     z akcjami — domyślny po wybraniu punktu) i wysoki (wszystko; domyślny dla filtrów, listy i „Sprawdź
     trasę”). Wysokość to TYLKO wygląd: zsunięcie niczego nie odznacza, nie liczy od nowa i nie rusza trasy.
     Uchwyt stoi poza przewijaną treścią (#g-panel jest przerysowywany w całości). Ręczny wybór wysokości
     obowiązuje, dopóki nie zmieni się to, co panel pokazuje (inny punkt, otwarte filtry). Na szerokim
     ekranie panel jest z boku i uchwytu nie ma (CSS). Mapa zawsze zna swój prawdziwy prostokąt —
     panel jej nie zasłania, tylko ją zmniejsza; po zmianie map.resize(). */
  function kontekstArkusza() {
    if (S.selectedId) return `p:${S.selectedId}`;
    if (S.mapToolsOpen || S.listaOpen || S.sprOpen) return "narz";
    if (S.spr || S.sprZ) return "wynik";
    return "start";
  }
  function poziomArkusza(ktx = kontekstArkusza()) {
    if (S.arkusz && S.arkusz.ktx === ktx) return S.arkusz.poziom;
    return ktx === "narz" ? "wysoki" : "sredni";
  }
  function ustawArkusz() {
    if (!uchwyt) utworzUchwyt();
    if (S.tab !== "mapa") { delete root.dataset.arkusz; delete root.dataset.arkuszKtx; return; }
    const ktx = kontekstArkusza();
    if (S.arkusz && S.arkusz.ktx !== ktx) S.arkusz = null;     // panel pokazuje co innego — wraca domyślna wysokość
    const poziom = poziomArkusza(ktx);
    const rodzaj = ktx.startsWith("p:") ? "punkt" : ktx;
    if (root.dataset.arkusz === poziom && root.dataset.arkuszKtx === rodzaj) return;
    root.dataset.arkusz = poziom; root.dataset.arkuszKtx = rodzaj;
    const nast = POZIOMY[(POZIOMY.indexOf(poziom) + 1) % POZIOMY.length];
    uchwyt.setAttribute("aria-label", T("Wysokość panelu: {teraz}. Dotknij, aby ustawić: {nast}. Strzałki w górę i w dół zmieniają wysokość.",
      { teraz: T(NAZWA_POZIOMU[poziom]), nast: T(NAZWA_POZIOMU[nast]) }));
    // mapa dopasowuje się po animacji (180 ms); setTimeout także tam, gdzie transitionend nie przychodzi
    clearTimeout(arkuszResize); arkuszResize = setTimeout(() => { map.resize(); pokazWybranyNaMapie(); }, 220);
  }
  // Panel urósł i przykrył wybrany punkt? Przesuwamy mapę (bez zmiany przybliżenia), nic więcej się nie dzieje.
  function pokazWybranyNaMapie() {
    const p = S.tab === "mapa" && S.selectedId && S.byId.get(S.selectedId);
    if (!p || !mapaJest()) return;
    const c = map.getCanvas(), xy = map.project([p.lon, p.lat]), m = 28, zakryte = zakrytaMapa();
    if (xy.x < m || xy.y < m || xy.x > c.clientWidth - m || xy.y > c.clientHeight - zakryte - m)
      map.easeTo({ center: [p.lon, p.lat], offset: [0, -zakryte / 2], duration: 300 });
  }
  function zmienArkusz(poziom) {
    S.arkusz = { ktx: kontekstArkusza(), poziom };
    ustawArkusz();
    // aktywny element nie może zniknąć pod mapą
    setTimeout(() => { const a = document.activeElement; if (a && panel.contains(a)) a.scrollIntoView({ block: "nearest" }); }, 230);
  }
  function krokArkusza(o) { const i = POZIOMY.indexOf(poziomArkusza()); return POZIOMY[Math.max(0, Math.min(2, i + o))]; }
  function utworzUchwyt() {
  uchwyt = document.createElement("button");
  uchwyt.type = "button"; uchwyt.className = "arkusz-uchwyt"; uchwyt.setAttribute("aria-controls", "g-panel");
  uchwyt.innerHTML = `<span class="arkusz-kreska" aria-hidden="true"></span>`;
  panel.parentNode.insertBefore(uchwyt, panel);
  uchwyt.addEventListener("keydown", (e) => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); zmienArkusz(krokArkusza(e.key === "ArrowUp" ? 1 : -1)); }
  });
  /* Przeciąganie tylko na uchwycie (Pointer Events); krótki ruch to dotknięcie = następny poziom.
     W trakcie gestu wysokość idzie za palcem (styl w linii), po puszczeniu — najbliższy poziom. */
  uchwyt.addEventListener("pointerdown", (e) => {
    if (e.button > 0) return;
    gest = { y: e.clientY, h: panel.getBoundingClientRect().height, ruch: false, id: e.pointerId };
    try { uchwyt.setPointerCapture(e.pointerId); } catch { /* starsze WebView */ }
  });
  uchwyt.addEventListener("pointermove", (e) => {
    if (!gest || e.pointerId !== gest.id) return;
    const dy = gest.y - e.clientY;
    if (!gest.ruch && Math.abs(dy) < 8) return;
    gest.ruch = true; root.classList.add("arkusz-ciagniety");
    const body = panel.parentNode.getBoundingClientRect().height;
    panel.style.height = `${Math.max(90, Math.min(body * 0.9, gest.h + dy))}px`;
  });
  const koniecGestu = (e, anuluj) => {
    if (!gest || e.pointerId !== gest.id) return;
    const g = gest; gest = null; root.classList.remove("arkusz-ciagniety");
    if (!g.ruch) { panel.style.height = ""; return; }          // dotknięcie obsłuży „click”
    const ulamek = panel.getBoundingClientRect().height / panel.parentNode.getBoundingClientRect().height;
    panel.style.height = "";
    if (anuluj) { ustawArkusz(); return; }
    uchwyt.dataset.poGescie = "1";
    // najbliższy poziom według tych samych ułamków co w grota.css (średni zależy od tego, co panel pokazuje)
    const ktx = root.dataset.arkuszKtx, cel = { niski: 0.22, sredni: ktx === "punkt" || ktx === "wynik" ? 0.62 : 0.36, wysoki: 0.82 };
    zmienArkusz(POZIOMY.reduce((a, b) => (Math.abs(cel[b] - ulamek) < Math.abs(cel[a] - ulamek) ? b : a)));
  };
  uchwyt.addEventListener("pointerup", (e) => koniecGestu(e, false));
  uchwyt.addEventListener("pointercancel", (e) => koniecGestu(e, true));
  uchwyt.addEventListener("click", () => {
    if (uchwyt.dataset.poGescie) { delete uchwyt.dataset.poGescie; return; }     // po przeciągnięciu nie przeskakujemy dalej
    const i = POZIOMY.indexOf(poziomArkusza());
    zmienArkusz(POZIOMY[(i + 1) % POZIOMY.length]);
  });
  }

  /* TERAZ na telefonie: mapa jest kartą w środku wyniku (pod adresem i odległością), a nie paskiem nad
     panelem. Jedna mapa i jeden #g-map: element .map-wrap przenosimy między .g-body a panelem TYLKO przy
     zmianie układu, a treść panelu idzie do dwóch części — przed i za mapą — więc zwykłe przerysowanie
     jej nie dotyka (MapLibre, warstwy, zdarzenia i kadr zostają). Delegacja zdarzeń jest na panelu,
     więc działa w obu częściach. Bez wyniku (start, ustalanie pozycji, błąd GPS) mapy na TERAZ nie
     widać — chyba że trzeba ją dotknąć (wskazanie miejsca) albo trwa nagrywanie. */
  function wstawTresc(html) {
    const telefon = !!telefonMq?.matches, mapaPotrzebna = !!(S.pick || S.rec);
    const teraz = S.tab === "teraz" && telefon && !mapaPotrzebna;
    const wTresci = teraz && html.includes(MAPA_W_TRESCI);
    /* Miejsca, Przygotuj i Zasady na telefonie to pełne strony (MIX B+C, etap 4). Mapa wraca, gdy jest
       potrzebna: wskazanie na mapie, nagrywanie, pokazanie miejsca albo trasy (S.pokazMape), test bez sieci. */
    const pelnaStrona = telefon && ["miejsca", "przygotuj", "zasady"].includes(S.tab) && !mapaPotrzebna && !S.pokazMape && !O.udaje();
    const ukryta = (teraz && !wTresci) || pelnaStrona;
    if (root.classList.contains("mapa-ukryta") !== ukryta) { root.classList.toggle("mapa-ukryta", ukryta); if (!ukryta) requestAnimationFrame(() => map.resize()); }
    if (wTresci) {
      if (!czescA) { czescA = document.createElement("div"); czescB = document.createElement("div"); czescA.className = czescB.className = "g-tresc"; }
      const [a, b] = html.split(MAPA_W_TRESCI);
      if (mapWrap.parentNode !== panel) {
        panel.textContent = ""; panel.append(czescA, mapWrap, czescB); root.classList.add("mapa-w-tresci");
        requestAnimationFrame(() => { map.resize(); dopasujMapeTeraz(); });
      }
      czescA.innerHTML = a; czescB.innerHTML = b;
      return;
    }
    if (mapWrap.parentNode === panel) {
      const body = panel.parentNode;
      body.insertBefore(mapWrap, body.firstChild); root.classList.remove("mapa-w-tresci");
      requestAnimationFrame(() => map.resize());
    }
    panel.innerHTML = html.replace(MAPA_W_TRESCI, "");
  }
  if (telefonMq) {
    const naZmiane = () => render();
    if (telefonMq.addEventListener) telefonMq.addEventListener("change", naZmiane); else telefonMq.addListener(naZmiane);
  }
  // Kadr małej mapy na TERAZ: Ty i pierwsza propozycja (albo trasa) — bez zmiany wyboru i bez nowej trasy.
  function dopasujMapeTeraz() {
    const o = S.live?.options?.[0];
    if (!S.userPos || !o || S.live.pozaZasiegiem || !mapaJest()) return;
    const b = new maplibregl.LngLatBounds([S.userPos.lon, S.userPos.lat], [S.userPos.lon, S.userPos.lat]);
    b.extend([o.p.lon, o.p.lat]);
    if (S.route?.coords && S.route.id === o.p.id) S.route.coords.forEach((xy) => b.extend(xy));
    map.fitBounds(b, { padding: 36, maxZoom: 17, duration: 0 });
  }

  /* Panel jest przerysowywany w całości, więc po każdym kliknięciu fokus spadał na <body> — klawiatura
     i czytnik ekranu zaczynały od początku. Zapamiętujemy, co było aktywne, i oddajemy fokus temu samemu
     przyciskowi (po akcji, która go usuwa — sąsiadowi z tego samego miejsca w panelu). */
  const KLIKALNE = "button, a[href], summary, input, select, textarea, [tabindex]";
  function podpis(el) {
    return [el.tagName, el.dataset.act || "", el.dataset.tab || "", el.dataset.id || "", el.dataset.val || "", el.id || ""].join("|");
  }
  function zapamietajFokus() {
    const byl = document.activeElement;
    if (!byl || !panel.contains(byl)) return () => {};
    const lista = Array.from(panel.querySelectorAll(KLIKALNE));
    const szukany = podpis(byl), gdzie = lista.indexOf(byl);
    /* Pole tekstowe, w którym ktoś pisze (27.12.2026, zgłoszenie usera: „kursor przeskakuje na początek”).
       Strażnik co kilka sekund podaje świeży stan alarmu i panel rysuje się od nowa — nowe pole dostawało
       fokus z kursorem na początku, a „Nazwa” traciła spację na końcu, bo wartość brała się z zapisanego,
       przyciętego miejsca. Wpisany tekst i położenie kursora przenosimy więc do nowego pola. */
    const pisze = byl.tagName === "TEXTAREA" || (byl.tagName === "INPUT" && /^(text|search|email|tel|url|number)$/i.test(byl.type || "text"));
    const wpis = pisze ? { value: byl.value, start: byl.selectionStart, end: byl.selectionEnd, dir: byl.selectionDirection, left: byl.scrollLeft, top: byl.scrollTop } : null;
    return () => {
      const po = Array.from(panel.querySelectorAll(KLIKALNE));
      const tenSam = po.find((el) => podpis(el) === szukany);
      const cel = tenSam || po[Math.min(gdzie, po.length - 1)];
      // preventScroll: inaczej panel przeskakiwał do odzyskanego elementu i gubił przewinięcie
      if (cel) try { cel.focus({ preventScroll: true }); } catch { cel.focus(); }
      if (wpis && tenSam && tenSam.tagName === byl.tagName) {
        if (tenSam.value !== wpis.value) tenSam.value = wpis.value;
        try { if (wpis.start != null) tenSam.setSelectionRange(wpis.start, wpis.end ?? wpis.start, wpis.dir || "none"); } catch { /* pole bez zaznaczenia (np. number) */ }
        tenSam.scrollLeft = wpis.left; tenSam.scrollTop = wpis.top;
      }
    };
  }

  // Na ekranie „Teraz” z włączonym filtrem punkty spoza filtra są przygaszone — widać, że istnieją, ale Grota do nich nie prowadzi.
  let lastDim = "";
  function updateLiveDim() {
    if (!map.getLayer("ps")) return;
    const F = S.liveFilter, gr = activeGroups(F.grupy);
    const active = S.tab === "teraz" && (F.dostep.length !== ACCESS_ITEMS.length || gr.length !== ALL_GROUPS.length);
    const dostep = F.dostep.includes("na_zadanie") ? [...F.dostep, "nieznany"] : F.dostep;
    const op = active
      ? ["case", ["all", ["in", ["get", "dostep"], ["literal", dostep]], ["in", ["get", "grupa"], ["literal", gr]]], 1, 0.15]
      : 1;
    const key = JSON.stringify(op);
    if (key === lastDim) return;
    lastDim = key;
    map.setPaintProperty("ps", "circle-opacity", op);
    map.setPaintProperty("ps", "circle-stroke-opacity", op);
    if (map.getLayer("ps-znak")) map.setPaintProperty("ps-znak", "icon-opacity", op);
    if (map.getLayer("ps-znak-sel")) map.setPaintProperty("ps-znak-sel", "icon-opacity", op);
  }

  // Podzbiory punktów trzymamy w pamięci — siatka do wyszukiwania budowana jest raz na każdy zestaw filtrów.
  const subsetCache = new Map();
  function pointsFor(dostep, grupy) {
    const gr = activeGroups(grupy);
    if (dostep.length === ACCESS_ITEMS.length && gr.length === ALL_GROUPS.length) return S.points;
    const key = `${[...dostep].sort()}|${[...gr].sort()}`;
    let arr = subsetCache.get(key);
    if (!arr) {
      arr = S.points.filter((p) => dostep.includes(p.dostep === "nieznany" ? "na_zadanie" : p.dostep) && gr.includes(groupOf(p)));
      subsetCache.set(key, arr);
    }
    return arr;
  }

  function computeLive() {
    if (!S.userPos) return;
    const { lat, lon } = S.userPos, F = S.liveFilter;
    S.live = C.liveBest(pointsFor(F.dostep, F.grupy), lat, lon, { mode: S.mode, etaMin: S.etaMin });
    S.live.pozaZasiegiem = pozaZasiegiem(lat, lon, S.live);
    S.wybraneRecznie = null;          // nowa pozycja albo inny filtr — pierwszy jest znów ten najbliższy
    // ile trzeba iść do najbliższego sprawdzonego punktu każdego rodzaju — żeby świadomie wybrać „dalej, ale całodobowo”
    S.liveNear = nearestByAccess(lat, lon, F.grupy, S.mode);
  }

  /* Grota zna tylko punkty w Polsce. Kto jest za granicą (albo telefon podaje fałszywą pozycję — emulator
     stoi domyślnie w Kalifornii), dostawał linię przez ocean: „9029 km · 140855 min”. Rozstrzyga granica
     Polski (decyzja usera 22.09: Frankfurt nad Odrą nie dostaje trasy, choć Słubice są kilometr dalej):
     kontur z 16 województw, ten sam co warstwa na mapie.
     - Tolerancja na błąd odbiornika: tyle, ile podaje sam telefon, najwyżej 1 km. Dobry GPS (kilkanaście
       metrów) nie przerzuci Frankfurtu do Polski, a pozycja przybliżona przy granicy nie odetnie Słubic.
     - Morze i plaże: kontur biegnie uproszczoną linią brzegu (plaża w Sopocie wypada poza nim), więc punkt
       na północ od wybrzeża między granicą z Niemcami na Uznamie a Mierzeją Wiślaną liczymy jako Polskę.
     - Zanim kontur się wczyta: najbliższy punkt z całego wykazu dalej niż 50 km.
     Zwraca odległość do najbliższego punktu schronienia, gdy pozycja jest poza zasięgiem, albo null. */
  const ZASIEG_M = 50000, TOLERANCJA_MAX_M = 1000;
  let granicaPL = null;                                   // [[pierścień zewnętrzny, ...dziury], ...]
  (async function wczytajGranice(proba = 1) {
    try {
      const r = await fetch(BAZA + "data/granice/wojewodztwa.geojson");
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const g = await r.json(), wielokaty = [];
      for (const f of g.features) {
        const G = f.geometry;
        for (const w of G.type === "Polygon" ? [G.coordinates] : G.coordinates) wielokaty.push(w);
      }
      granicaPL = wielokaty;
      if (S.live && S.userPos) { computeLive(); fitLive(); render(); }
    } catch {
      if (proba < 3) setTimeout(() => wczytajGranice(proba + 1), 3000 * proba);
    }
  })();

  function wPierscieniu(x, y, r) {
    let w = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) w = !w;
    }
    return w;
  }
  const wPolsce = (lon, lat) => granicaPL.some((w) => wPierscieniu(lon, lat, w[0]) && !w.slice(1).some((d) => wPierscieniu(lon, lat, d)));

  function odGranicyM(lon, lat) {
    const kx = Math.cos((lat * Math.PI) / 180) * 111320, ky = 110540;
    let min = Infinity;
    for (const w of granicaPL) for (const r of w) for (let i = 1; i < r.length; i++) {
      const ax = (r[i - 1][0] - lon) * kx, ay = (r[i - 1][1] - lat) * ky, dx = (r[i][0] - lon) * kx - ax, dy = (r[i][1] - lat) * ky - ay;
      const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      min = Math.min(min, Math.hypot(ax + t * dx, ay + t * dy));
    }
    return min;
  }

  // Na północ od polskiego wybrzeża: kilka do kilkudziesięciu kilometrów na południe zaczyna się ląd w konturze.
  function naMorzuPrzyPolsce(lon, lat) {
    if (lon < 14.235 || lon > 19.63 || lat < 53.9) return false;
    for (let km = 1; km <= 40; km++) if (wPolsce(lon, lat - km / 111)) return true;
    return false;
  }

  function najblizszyPunktM(lat, lon) {
    let min = Infinity;
    for (const p of S.points) { const d = C.distanceM(lat, lon, p.lat, p.lon); if (d < min) min = d; }
    return min;
  }

  function pozaZasiegiem(lat, lon, L) {
    if (!S.points.length) return null;
    if (!granicaPL) {
      const pierwszy = L.options[0]?.distM;
      if (pierwszy != null && pierwszy <= ZASIEG_M) return null;
      const min = najblizszyPunktM(lat, lon);
      return min > ZASIEG_M ? min : null;
    }
    if (wPolsce(lon, lat) || naMorzuPrzyPolsce(lon, lat)) return null;
    const tolerancja = S.posLabel ? 0 : Math.min(S.userPos?.acc || 0, TOLERANCJA_MAX_M);
    if (tolerancja && odGranicyM(lon, lat) <= tolerancja) return null;
    return najblizszyPunktM(lat, lon);
  }

  /* Pierwsza karta to domyślnie punkt najbliższy, ale wybór należy do człowieka: bywa zamknięty,
     po drugiej stronie ruchliwej drogi albo po prostu nie budzi zaufania. Dotknięcie innej karty
     stawia ją na pierwszym miejscu — z trasą i zieloną ramką — a dotychczasowa pierwsza schodzi
     do „Innych opcji". Nowa pozycja albo zmiana filtra liczy wszystko od nowa i wybór znika. */
  function wybierzOpcje(id) {
    const L = S.live;
    const i = L?.options.findIndex((c) => c.p.id === id) ?? -1;
    if (i < 0) return;
    if (i > 0) {
      const [c] = L.options.splice(i, 1);
      L.options.unshift(c);
      // ostrzeżenie „nie zdążysz" ma dotyczyć tego miejsca, do którego naprawdę idziemy
      L.tooFar = S.etaMin == null || c.estMin == null ? null : c.estMin > S.etaMin;
    }
    S.wybraneRecznie = id;
    S.selectedId = id;
    if (map.getLayer("ps-sel")) ustawZaznaczenie(["==", ["get", "id"], id]);
    showRoute(id);
    render();
    // karta urosła do pełnej i stoi wyżej — pokazujemy jej POCZĄTEK (adres i czas), zamiast zostawiać człowieka
    // w połowie listy. Od nowego wyglądu propozycja ma kilka ekranów wysokości, więc „center” lądowało na zdjęciu.
    panel.querySelector(".main-opt")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function liveFilterChanged() {
    writeLS(LIVE_FILTER_KEY, S.liveFilter);
    S.route = null; drawRoute();
    computeLive(); fitLive(); render();
  }

  // Najbliższy sprawdzony punkt każdego rodzaju dostępu (przy danym filtrze rodzaju budynku) — odległości przy przyciskach filtra.
  function nearestByAccess(lat, lon, grupy, mode) {
    return Object.fromEntries(ACCESS_ITEMS.map(([k]) => {
      const c = C.nearest(pointsFor([k], grupy), lat, lon, { limit: 15, mode }).find((x) => !C.isDoubtful(x.p));
      return [k, c || null];
    }));
  }

  /* Trzy rodzaje widoczne bez rozwijania: najpierw te, które użytkownik sam zaznaczył, a gdy filtr jest
     wyłączony — te, w których najczęściej szuka się schronienia (parkingi podziemne, bloki, szkoły). */
  const RODZAJE_NA_SKROT = ["podziemne", "blok", "edukacja"];

  function skrotRodzajow(gr) {
    const wybrane = gr.length === ALL_GROUPS.length ? [] : gr;
    const kolejnosc = [...wybrane, ...RODZAJE_NA_SKROT.filter((k) => !wybrane.includes(k))].slice(0, 3);
    return kolejnosc.map((k) => TYPE_GROUPS.find((g) => g[0] === k)).filter(Boolean);
  }

  /* Pasek filtra dostępności i rodzaju budynku. Ten sam wygląd na „Teraz” (prefix lf) i przy wyborze schronień
     dla zapisanego miejsca (prefix pf) — o: { F, near, prefix, typesOpen, title, note } */
  function accessFilterBar(o) {
    const { F, near, prefix: px } = o;
    const gr = activeGroups(F.grupy);
    const allAccess = F.dostep.length === ACCESS_ITEMS.length, allTypes = gr.length === ALL_GROUPS.length;
    return `<div class="live-filter">
      <div class="filter-head"><span class="small muted">${esc(T(o.title))}</span>
        <button type="button" class="chip${allAccess ? " on" : ""}" data-act="${px}-all" aria-pressed="${allAccess}">${T("Pokaż wszystkie")}</button></div>
      <div class="filter-row">${ACCESS_ITEMS.map(([k, label]) => {
        const c = near[k], on = F.dostep.includes(k);
        // do punktu z wyznaczoną trasą — długość i czas trasy, jak w nagłówku propozycji (przegląd 27.12.2026:
        // kafelek „3,3 km · 51 min” obok nagłówka „5,5 km · ok. 79 min trasą” dla tego samego punktu)
        const d = c && px === "lf" ? dojscie(c) : c && { distM: c.distM, min: c.estMin };
        return `<button type="button" class="fchip${on ? " on" : ""}" data-act="${px}" data-val="${k}" aria-pressed="${on}">
          ${znakDostepu(k)}<span>${T(label)}</span><small>${d ? `${fmtDist(d.distM)}${d.min ? ` · ${T("{m} min", { m: d.min })}` : ""}` : T("brak w pobliżu")}</small></button>`;
      }).join("")}</div>
      ${o.typesOpen ? "" : `<div class="type-row skrot">${skrotRodzajow(gr).map(([k, label, icon]) =>
        `<button type="button" class="tchip${gr.includes(k) ? " on" : ""}" data-act="${px}-group" data-val="${k}" aria-pressed="${gr.includes(k)}">
          ${I(icon)}<span>${esc(T(label))}</span></button>`).join("")}</div>`}
      <button type="button" class="btn ghost szeroki" data-act="${px}-types" aria-expanded="${o.typesOpen}">
        ${I(o.typesOpen ? "chevron-up" : "chevron-down")}${allTypes ? T("Rodzaj budynku: wszystkie") : T("Rodzaj budynku: {n} z {w}", { n: gr.length, w: ALL_GROUPS.length })}</button>
      ${o.typesOpen ? `<div class="filter-head filter-sub"><span class="small muted">${T("Rodzaj budynku (wg OpenStreetMap)")}</span>
          <button type="button" class="chip${allTypes ? " on" : ""}" data-act="${px}-groups-all" aria-pressed="${allTypes}">${T("Pokaż wszystkie")}</button></div>
        <div class="type-row">${TYPE_GROUPS.map(([k, label, icon]) => `<button type="button" class="tchip${gr.includes(k) ? " on" : ""}" data-act="${px}-group" data-val="${k}" aria-pressed="${gr.includes(k)}">
          ${I(icon)}<span>${esc(T(label))}</span></button>`).join("")}</div>` : ""}
      ${o.always ? `<p class="small muted">${esc(T(o.always))}</p>` : ""}
      ${!allAccess || !allTypes ? `<p class="small sim">${esc(T(o.note))}</p>` : ""}
    </div>`;
  }

  function liveFilterBar() {
    return accessFilterBar({ F: S.liveFilter, near: S.liveNear || {}, prefix: "lf", typesOpen: S.liveTypesOpen, title: "Prowadź do punktów",
      note: "Filtr włączony — Grota prowadzi tylko do zaznaczonych punktów. Odległości przy przyciskach pokazują, ile dzieli Cię od najbliższego punktu każdego rodzaju.",
      always: "Grota prowadzi tylko do punktów o sprawdzonym położeniu. Punkty wątpliwe pomija i pisze o nich pod propozycją. Odległości przy przyciskach liczone są w linii prostej, a do punktu z wyznaczoną trasą — trasą." });
  }

  // Jedno dotknięcie: pozycja → najbliższe miejsce. Świeża pozycja (do 2 min) nie jest pobierana ponownie.
  async function runLive(force = false) {
    S.tab = "teraz"; S.live = null; S.liveError = null;
    if (force || !S.userPos || Date.now() - (S.userPosAt || 0) > 120000) {
      const seq = ++S.posSeq;
      S.locating = true; S.addrOpen = false; render();
      let pos;
      try { pos = await locate(); }
      catch (e) { if (seq !== S.posSeq) return; S.locating = false; S.liveError = poLudzku(e); render(); return; }
      if (seq !== S.posSeq) return;                     // w międzyczasie wybrano adres, miejsce albo punkt na mapie
      S.coarseOk = false; S.posLabel = null; setUserPos(pos, false); S.userPosAt = Date.now();
      S.locating = false;
    }
    computeLive(); fitLive(); render();
  }

  // Pozycja wybrana ręcznie (adres, zapisane miejsce, mapa) — od razu wynik, bez czekania na GPS.
  function ustawCel(cel) {
    S.cel = cel; S.celWarnClosed = false; S.celKroki = false; celPozaMapa = false;
    sprawdzCelWMapie();
    writeLS(CEL_KEY, cel);
    if (S.route?.id === "cel") { S.route = null; drawRoute(); }
    if (cel && S.userPos) showRoute("cel"); else render();
    if (cel) map.flyTo({ center: [cel.lon, cel.lat], zoom: 15 });
  }

  function useManualPos(pos, label) {
    S.posSeq++; S.locating = false; S.liveError = null; S.pick = null; S.tab = "teraz";
    S.coarseOk = true; S.posLabel = label; S.addrOpen = false;
    setUserPos(pos, false); S.userPosAt = Date.now();
    computeLive(); fitLive(); render();
  }

  /* Ile mapy od dołu przykrywa panel (przegląd na emulatorze 27.12.2026). W układzie telefonu z etapu 2 kanwa
     sięga pod panel — na średniej wysokości panel zasłania ok. 140 px — i trasa kończyła się „Celem” pod nim.
     Panel obok mapy (komputer) albo mapa w treści panelu (TERAZ) niczego nie zasłania. */
  function zakrytaMapa() {
    const el = document.getElementById("g-map");
    if (!el || !panel.getClientRects().length) return 0;
    const m = el.getBoundingClientRect(), g = (uchwyt && uchwyt.getClientRects().length ? uchwyt : panel).getBoundingClientRect();
    if (g.top <= m.top || g.left >= m.right || g.right <= m.left) return 0;
    return Math.max(0, Math.min(m.bottom - g.top, m.height * 0.85));
  }
  function fitPadding() {
    const el = document.getElementById("g-map"), zakryte = zakrytaMapa();
    const p = Math.round(Math.max(30, Math.min(90, Math.min(el.clientWidth, el.clientHeight - zakryte) * 0.14)));
    // podpisy „Tu jesteś” i „Cel” stoją obok punktu (ok. 40 px w bok, 30 px w pionie) — margines musi je zmieścić;
    // prawy dół: przyciski mapy
    return { top: Math.max(p, 44), bottom: Math.max(p + 20, 56) + zakryte, left: Math.max(p, 48), right: Math.max(p + 30, 60) };
  }

  function fitLive() {
    if (!S.live || !S.userPos) return;
    if (S.live.pozaZasiegiem) {
      S.selectedId = null; S.route = null; drawRoute();
      map.flyTo({ center: [S.userPos.lon, S.userPos.lat], zoom: 6, duration: 600 });
      return;
    }
    const b = new maplibregl.LngLatBounds([S.userPos.lon, S.userPos.lat], [S.userPos.lon, S.userPos.lat]);
    S.live.options.slice(0, 3).forEach((c) => b.extend([c.p.lon, c.p.lat]));
    map.fitBounds(b, { padding: fitPadding(), maxZoom: 16, duration: 600 });
    const id = S.live.options[0]?.p.id || "";
    S.selectedId = id;
    if (map.getLayer("ps-sel")) ustawZaznaczenie(["==", ["get", "id"], id]);
    if (id) showRoute(id);
  }

  // Router lokalny widzi tylko kafelki wczytane w bieżącym widoku, więc najpierw pokazujemy oba końce.
  function fitCel(from, p) {
    const b = new maplibregl.LngLatBounds([from.lon, from.lat], [from.lon, from.lat]);
    b.extend([p.lon, p.lat]);
    map.fitBounds(b, { padding: fitPadding(), maxZoom: 15, duration: 0 });
  }

  function fitRoute() {
    const R = S.route, from = R?.from || S.userPos;
    if (!R?.coords || !from) return;
    const b = new maplibregl.LngLatBounds([from.lon, from.lat], [from.lon, from.lat]);
    R.coords.forEach((xy) => b.extend(xy));
    if (S.tab === "teraz" && S.live) S.live.options.slice(0, 3).forEach((c) => b.extend([c.p.lon, c.p.lat]));
    map.fitBounds(b, { padding: fitPadding(), maxZoom: 16, duration: 600 });
  }

  /* ---------- zdarzenia ---------- */
  root.querySelectorAll(".g-bottom").forEach((nav) => nav.addEventListener("click", (e) => {
    const t = e.target.closest("button[data-tab]"); if (!t) return;
    if (t.dataset.tab === "teraz") { runLive(); return; }       // czerwony przycisk = od razu szukaj
    if (t.dataset.tab === "mapa") closePopups();                // wracamy do mapy, nie do ustawień
    if (t.dataset.tab === "miejsca") { S.openPlace = null; S.editPlace = null; }   // zakładka zawsze zaczyna od listy
    S.pokazMape = false;
    if (t.dataset.tab === "przygotuj") { S.przWidok = null; S.openList = null; S.cofnijListe = null; }   // jak Miejsca: od przeglądu
    S.prevTab = S.tab; S.tab = t.dataset.tab; render();
  }));

  document.getElementById("btn-locate").addEventListener("click", async () => {
    const btn = document.getElementById("btn-locate");
    btn.classList.add("busy");
    try {
      const pos = await locate(); S.posSeq++; S.coarseOk = false; S.posLabel = null; setUserPos(pos, true); S.userPosAt = Date.now();
      if (S.tab === "teraz") computeLive();
      // Komunikat kartą, nie systemowym alertem: ten przycisk bywa naciskany przy alarmie, a alert()
      // zatrzymuje cały WebView razem z ekranem alarmu Strażnika.
      if (S.coarse) komunikat(COARSE_TEXT(pos.acc)); else render();
    } catch (e) { S.tab = "teraz"; S.live = null; S.liveError = poLudzku(e); render(); }
    finally { btn.classList.remove("busy"); }
  });

  themeBtn.addEventListener("click", () => {
    S.theme = S.theme === "jasna" ? "ciemna" : "jasna"; writeLS(THEME_KEY, S.theme); setThemeIcon();
    root.dataset.map = S.theme;
    tryOnlineMap();   // pełne przeładowanie → style.load → addLayers przywraca własne warstwy; bez sieci wróci mapa uproszczona
  });
  root.dataset.map = S.theme;

  panel.addEventListener("change", (e) => {
    const sel = e.target.dataset?.sel;
    if (sel === "paczka-punkt") { S.paczka = { ...S.paczka, zPunktu: e.target.value }; render(); }
    if (sel === "paczka-woj") { S.paczka = { ...S.paczka, woj: e.target.value }; render(); }
  });

  // Enter w polu adresu = Szukaj (niektóre klawiatury ekranowe nie wysyłają formularza same)
  panel.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !e.target.classList.contains("addr-q")) return;
    e.preventDefault();
    e.target.form?.requestSubmit();
  });

  panel.addEventListener("input", (e) => {
    if (e.target.id === "zasady-szukaj") { S.zasadyQ = e.target.value; filtrujZasady(); return; }
    if (e.target.classList.contains("addr-q")) {
      const A = S[ADDR_STATE[e.target.dataset.ctx]];
      A.q = e.target.value;
      // wybrana podpowiedź obowiązuje, dopóki wpis zaczyna się od jej nazwy („Lublin, Narut…”)
      if (A.miejscowosc && !A.q.trim().startsWith(`${A.miejscowosc.label},`)) delete A.miejscowosc;
      podpowiedzi(e.target);
    }
    else if (e.target.id === "new-place-name") S.newName = e.target.value;
  });

  /* ---------- kolejność miejsc: przeciąganie za uchwyt ----------
     Pointer Events działają tak samo dla myszy i dotyku (zwykłe HTML5 drag & drop nie działa na telefonach).
     W trakcie przeciągania nie wywołujemy render() — przesuwamy tylko kafle transformacją. */
  let drag = null;

  function movePlaceOrder(id, to) {
    const from = S.places.findIndex((x) => x.id === id);
    if (from < 0 || to === from || to < 0 || to >= S.places.length) return false;
    const [pl] = S.places.splice(from, 1);
    S.places.splice(to, 0, pl);
    savePlaces();
    return true;
  }

  panel.addEventListener("pointerdown", (e) => {
    const h = e.target.closest(".drag-handle");
    if (!h || (e.pointerType === "mouse" && e.button !== 0)) return;
    const card = h.closest(".place-card"), list = card.parentElement;
    const cards = [...list.children].filter((c) => c.classList.contains("place-card"));
    const rects = cards.map((c) => c.getBoundingClientRect());
    const from = cards.indexOf(card);
    const gap = cards.length > 1 ? rects[1].top - rects[0].bottom : 8;
    e.preventDefault();
    h.setPointerCapture(e.pointerId);
    drag = { id: card.dataset.id, card, cards, rects, from, to: from, gap, startY: e.clientY, lastY: e.clientY, startScroll: panel.scrollTop, pointerId: e.pointerId };
    card.classList.add("dragging");
    list.classList.add("sorting");
    drag.timer = setInterval(autoScroll, 16);
  });

  function autoScroll() {
    if (!drag) return;
    const r = panel.getBoundingClientRect(), edge = 60;
    const v = drag.lastY < r.top + edge ? -(r.top + edge - drag.lastY) / 4 : drag.lastY > r.bottom - edge ? (drag.lastY - (r.bottom - edge)) / 4 : 0;
    if (v) { panel.scrollTop += Math.max(-18, Math.min(18, v)); layoutDrag(); }
  }

  function layoutDrag() {
    const d = drag, dy = d.lastY - d.startY + (panel.scrollTop - d.startScroll);
    d.card.style.transform = `translateY(${dy}px)`;
    const r = d.rects[d.from], mid = r.top + r.height / 2 + dy;
    let to = d.from;
    d.rects.forEach((rr, i) => {
      const m = rr.top + rr.height / 2;
      if (i < d.from && mid < m) to = Math.min(to, i);
      if (i > d.from && mid > m) to = Math.max(to, i);
    });
    d.to = to;
    const shift = r.height + d.gap;
    d.cards.forEach((c, i) => {
      if (c === d.card) return;
      const t = d.from < to && i > d.from && i <= to ? -shift : d.from > to && i >= to && i < d.from ? shift : 0;
      c.style.transform = t ? `translateY(${t}px)` : "";
    });
  }

  panel.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    drag.lastY = e.clientY;
    layoutDrag();
  });

  function endDrag(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const d = drag;
    drag = null;
    clearInterval(d.timer);
    d.cards.forEach((c) => { c.style.transform = ""; c.classList.remove("dragging"); });
    d.card.parentElement?.classList.remove("sorting");
    if (e.type === "pointerup" && movePlaceOrder(d.id, d.to)) render();
  }
  panel.addEventListener("pointerup", endDrag);
  panel.addEventListener("pointercancel", endDrag);

  // klawiatura: uchwyt + strzałki
  panel.addEventListener("keydown", (e) => {
    const h = e.target.closest?.(".drag-handle");
    if (!h || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    const from = S.places.findIndex((x) => x.id === h.dataset.id);
    if (movePlaceOrder(h.dataset.id, from + (e.key === "ArrowUp" ? -1 : 1))) {
      render();
      panel.querySelector(`.drag-handle[data-id="${h.dataset.id}"]`)?.focus();
    }
  });

  panel.addEventListener("submit", async (e) => {
    if (e.target.dataset.form !== "addr") return;
    e.preventDefault();
    const ctx = e.target.dataset.ctx, key = ADDR_STATE[ctx];
    const q = (document.getElementById(`addr-q-${ctx}`)?.value || "").trim();
    if (q.length < 2) return;
    document.activeElement?.blur?.();                  // chowa klawiaturę na telefonie
    const wybrana = S[key]?.miejscowosc;
    S[key] = { q, loading: true }; render();
    // miejscowość wybrana z podpowiedzi rozstrzyga, która o tej nazwie (GUGiK układa je od najbliższej)
    const ref = wybrana || S.userPos || (S.places[0] ? { lat: S.places[0].lat, lon: S.places[0].lon } : null);
    const res = await C.geocode(q, S.localities, ref);
    if (S[key].q !== q) return;
    S[key] = { q, ...res }; render();
  });

  // Nazwa, notatka „miejsce w budynku” i notatka „jak wejść” zapisują się w trakcie pisania (bez przerysowania ekranu,
  // żeby nie gubić kursora); obok pola pojawia się „Zapisano”.
  let saveTimer = 0;
  function commitField(el) {
    const id = el.id;
    let pl = null;
    if (id.startsWith("place-spot-") && !id.startsWith("place-spotok-")) {
      pl = S.places.find((x) => x.id === id.slice(11)); if (pl) pl.spot = el.value.trim();
    } else if (id.startsWith("place-name-")) {
      pl = S.places.find((x) => x.id === id.slice(11)); if (pl && el.value.trim()) pl.name = el.value.trim();
    } else if (el.dataset.notePlace) {
      pl = S.places.find((x) => x.id === el.dataset.notePlace);
      if (pl) pl.access = { ...(pl.access || {}), [el.dataset.noteId]: el.value.trim() };
    }
    if (!pl) return false;
    clearTimeout(saveTimer); savePlaces();
    S.savedFlash = { field: id, at: Date.now() };
    const st = document.getElementById(`st-${id}`);
    if (st) st.innerHTML = `${I("check")}${T("Zapisano")}`;
    return true;
  }

  panel.addEventListener("input", (e) => {
    const el = e.target;
    if (!(el.hasAttribute("data-autosave") || el.dataset.notePlace)) return;
    const st = document.getElementById(`st-${el.id}`);
    if (st) st.textContent = T("zapisuję…");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => commitField(el), 500);
  });

  panel.addEventListener("keydown", (e) => {
    // Enter w nazwie = gotowe (chowa klawiaturę); w notatkach Enter dalej robi nową linię
    if (e.key === "Enter" && e.target.id?.startsWith("place-name-")) { e.preventDefault(); commitField(e.target); e.target.blur(); }
  });

  panel.addEventListener("change", (e) => {
    const el = e.target;
    if (el.dataset.act === "prep") {
      if (el.checked) S.prep[el.dataset.key] = true; else delete S.prep[el.dataset.key];
      writeLS(PREP_KEY, S.prep); render();
    } else if (el.id.startsWith("place-spotok-")) {
      const pl = S.places.find((x) => x.id === el.id.slice(13)); if (pl) { pl.spotChecked = el.checked; savePlaces(); render(); }
    } else if (el.id.startsWith("place-spot-") || el.id.startsWith("place-name-") || el.dataset.notePlace) {
      commitField(el);   // opuszczenie pola — zapis bez przerysowania
    } else if (el.dataset.act === "save") {
      const pl = S.places.find((x) => x.id === el.dataset.place); if (!pl) return;
      if (el.checked && pl.shelters.length < 3 && !pl.shelters.includes(el.dataset.id)) {
        pl.shelters.push(el.dataset.id); zapamietajWykaz(pl, el.dataset.id);
      }
      if (!el.checked) { pl.shelters = pl.shelters.filter((id) => id !== el.dataset.id); zapomnijWykaz(pl, el.dataset.id); }
      savePlaces(); render();
    }
  });

  panel.addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-act]"); if (!b) return;
    const act = b.dataset.act;
    if (act === "addr-pick" && b.dataset.ctx === "place") {
      const it = S.addrPlace.items?.[Number(b.dataset.i)]; if (!it) return;
      S.addrPlace = { q: "" };
      const name = document.getElementById("new-place-name")?.value.trim() || S.newName;
      addPlace(name, { lat: it.lat, lon: it.lon }, S.adding, { addr: it.label, approx: it.acc > 25 });
      map.flyTo({ center: [it.lon, it.lat], zoom: it.acc >= 300 ? 14 : 17 });
      render();
    } else if (act === "addr-pick" && b.dataset.ctx === "edit") {
      const it = S.addrEdit.items?.[Number(b.dataset.i)], pl = S.places.find((x) => x.id === (S.editPlace || S.openPlace));
      if (!it || !pl) return;
      S.addrEdit = { q: "" };
      movePlace(pl, { lat: it.lat, lon: it.lon }, { addr: it.label, approx: it.acc > 25 });
    } else if (act === "place-move-gps") {
      const pl = S.places.find((x) => x.id === b.dataset.id); if (!pl) return;
      try { const pos = await locate(); movePlace(pl, pos, { addr: "", approx: pos.acc > 300, zGps: true }); }
      catch (err) { komunikat(T(err.message) + " " + T("Wpisz adres albo wskaż miejsce na mapie.")); }
    } else if (act === "place-move-map") {
      S.pick = { purpose: "move", id: b.dataset.id }; map.getCanvas().style.cursor = "crosshair"; render();
    } else if (act === "rec-start") {
      await recStart(b.dataset.place, b.dataset.id);
    } else if (act === "rec-show") {
      const pl = S.places.find((x) => x.id === b.dataset.place);
      if (pl) { showOwnRoute(pl, b.dataset.id); S.pokazMape = true; render(); document.getElementById("g-map").scrollIntoView({ behavior: "smooth" }); }
    } else if (act === "rec-del") {
      const pl = S.places.find((x) => x.id === b.dataset.place), idTrasy = b.dataset.id;
      if (!pl?.routes?.[idTrasy]) return;
      zapytaj({ tekst: "Usunąć nagraną trasę?", tak: "Usuń", nie: "Anuluj", grozne: true, akcja: () => {
        delete pl.routes[idTrasy];
        if (S.route?.own && S.route.id === idTrasy) { S.route = null; drawRoute(); }
        savePlaces(); render();
      } });
    } else if (act === "paczka-rodzaj") {
      S.paczka = { ...S.paczka, rodzaj: b.dataset.val }; S.pobieranie = null; render();
    } else if (act === "paczka-zestaw") {
      S.paczka = { ...S.paczka, zestaw: b.dataset.val }; render();
    } else if (act === "paczka-promien") {
      S.paczka = { ...S.paczka, promienKm: Number(b.dataset.val) }; render();
    } else if (act === "rysuj-trase") {
      S.trasaBlad = null;
      if (!S.userPos) {
        S.rysujeTrase = true; render();
        try { setUserPos(await locate(), false); S.posLabel = null; S.userPosAt = Date.now(); }
        catch (e) { S.trasaBlad = `${poLudzku(e)} ${T("Możesz też ustalić pozycję na ekranie TERAZ albo wskazać ją na mapie.")}`; }
        S.rysujeTrase = false;
      }
      if (S.userPos) showRoute(b.dataset.id);
      render();
    } else if (act === "paczka-gps") {
      S.locatingPaczka = true; S.paczkaBlad = null; render();
      try { setUserPos(await locate()); S.posLabel = null; }
      catch (e) { S.paczkaBlad = poLudzku(e); }
      S.locatingPaczka = false; render();
    } else if (act === "paczka-mapa") {
      S.paczkaBlad = null; S.pick = { purpose: "paczka" }; map.getCanvas().style.cursor = "crosshair"; S.tab = "mapa"; render();
    } else if (act === "paczka-spis") {
      wczytajSpis(true); render();
    } else if (act === "paczka-pobierz") {
      pobierzPaczke();
    } else if (act === "wybierz-schronienie") {
      // otwieramy miejsce i prowadzimy prosto do listy wyboru — żeby nie zostawiać człowieka z samym ostrzeżeniem
      // Wcześniej przewijało do .place-card .place-details — elementów sprzed przebudowy z 21.12, których
      // na ekranie miejsca już nie ma, więc przycisk nic widocznego nie robił. Teraz otwiera sam wybór.
      S.openPlace = b.dataset.id; S.editPlace = null; S.wyborOtwarty = b.dataset.id; S.mojeOtwarte = null; S.tab = "miejsca"; render();
      setTimeout(() => {
        const h = document.getElementById(`wybor-${b.dataset.id}`);
        if (h) { h.scrollIntoView({ block: "start" }); h.focus({ preventScroll: true }); }
      }, 60);
    } else if (act === "zwolnij-schronienie") {
      const pl = S.places.find((x) => x.id === b.dataset.place), sid = b.dataset.id;
      if (pl) {
        const zwolnij = () => {
          pl.shelters = pl.shelters.filter((x) => x !== sid);
          if (pl.routes) delete pl.routes[sid];
          zapomnijWykaz(pl, sid);
          savePlaces(); S.wyborOtwarty = pl.id; render();
          document.getElementById(`wybor-${pl.id}`)?.focus({ preventScroll: true });
        };
        if (pl.routes?.[sid]) zapytaj({ tekst: "Zwolnić to miejsce? Nagrana do niego trasa zostanie usunięta.", tak: "Zwolnij", grozne: true, akcja: zwolnij });
        else zwolnij();
      }
    } else if (act === "zmiany-uznane") {
      const pl = S.places.find((x) => x.id === b.dataset.id);
      if (pl) {
        // świadome „zostawiam jak jest" zapamiętujemy przy TYCH identyfikatorach — przy następnej zmianie
        // wykazu ostrzeżenie pojawi się znowu, bo to będzie już inna zmiana
        const zmiany = C.zmienioneSchronienia(pl, S.byId, S.meta?.przeniesione || {}, S.meta?.pominiete || {});
        pl.uznaneZmiany = [...new Set([...(pl.uznaneZmiany || []), ...zmiany.map(kluczZmiany)])];
        savePlaces(); render();
      }
    } else if (act === "mapa-odswiez") {
      aktualizujMape(b.dataset.val);
    } else if (act === "paczka-anuluj") {
      O.anuluj();
      S.pobieranie = { ...S.pobieranie, przerywam: true }; render();
    } else if (act === "mapy-usun") {
      // usuwa CAŁY zbiór map w telefonie (wszystkie pobrane obszary i trasy) — dlatego pytamy, mówiąc wprost o zakresie
      zapytaj({ tekst: "Usunąć wszystkie mapy z telefonu? Zniknie każdy pobrany obszar razem z trasami — bez internetu zostanie mapa uproszczona.",
        tak: "Usuń wszystkie mapy", grozne: true,
        akcja: () => O.wyczysc().then(() => { O.paczki().forEach((p) => O.usunPaczke(p.id)); odswiezStanMap(); }) });
    } else if (act === "pytanie-tak") {
      const akcja = pytanieAkcja;
      S.pytanie = null; pytanieAkcja = null; render();
      if (akcja) akcja();
    } else if (act === "pytanie-nie") {
      S.pytanie = null; pytanieAkcja = null; render();
    } else if (act === "komunikat-ok") {
      S.komunikat = null; render();
    } else if (act === "dane-ponow") {
      // Ponowne pobranie punktów po nieudanym starcie — loadData sama przerysuje panel, gdy skończy.
      S.dataError = null; powiedz(T("Wczytuję punkty schronienia — za chwilę pokażę najbliższe. Zasady niżej działają już teraz.")); render();
      dataReady = loadData();
    } else if (act === "test-offline") {
      testBezSieci(!O.udaje());
    } else if (act === "cel-open") {
      S.celOpen = !S.celOpen; render();
    } else if (act === "cel-map") {
      S.celOpen = false; S.pick = { purpose: "cel" }; map.getCanvas().style.cursor = "crosshair"; S.tab = "mapa"; render();
    } else if (act === "cel-clear") {
      ustawCel(null);
    } else if (act === "cel-warn-close") {
      S.celWarnClosed = true; render();
    } else if (act === "cel-kroki") {
      S.celKroki = !S.celKroki; render();
    } else if (act === "cel-route") {
      showRoute("cel");
    } else if (act === "addr-podp") {
      wybierzPodpowiedz(b);
    } else if (act === "spr-open") {
      S.sprOpen = !S.sprOpen; render();
      if (S.sprOpen) document.getElementById(S.sprKier === "skad" ? "addr-q-sprz" : "addr-q-spr")?.focus();
    } else if (act === "spr-clear") {
      if (S.sprKier === "skad") {
        S.sprZ = null; S.addrSprZ = { q: "" };
        if (S.route?.zAdresu) { S.route = null; drawRoute(); }
        if (map.getLayer("ps-sel")) ustawZaznaczenie(["==", ["get", "id"], S.selectedId || ""]);
      } else {
        S.spr = null; S.sprBlad = null; S.addrSpr = { q: "" };
        if (S.route?.id === "spr") { S.route = null; drawRoute(); }
      }
      render();
    } else if (act === "spr-kier") {
      const k = b.dataset.kier === "skad" ? "skad" : "dokad";
      if (k === S.sprKier) return;
      S.sprKier = k; S.sprBlad = null;
      // opcja bez wyniku od razu z polem adresu — inaczej karta zwijała się razem z przełącznikiem
      S.sprOpen = !(k === "skad" ? S.sprZ : S.spr);
      // trasa drugiej opcji schodzi z mapy; wynik tej, na którą przełączono, wraca (każda pamięta swój adres)
      if (S.route && (S.route.id === "spr" || S.route.zAdresu)) { S.route = null; drawRoute(); }
      if (map.getLayer("ps-sel")) ustawZaznaczenie(["==", ["get", "id"], (k === "skad" && S.sprZ?.wybrany) || S.selectedId || ""]);
      if (k === "skad" && S.sprZ?.wybrany) sprZPokaz(S.sprZ.wybrany);
      else if (k === "dokad" && S.spr && S.userPos) showRoute("spr");
      render();
      if (S.sprOpen) document.getElementById(k === "skad" ? "addr-q-sprz" : "addr-q-spr")?.focus();
    } else if (act === "sprz-wybierz" || act === "sprz-trasa") {
      if (S.sprZ && act === "sprz-wybierz") S.sprZ.recznie = true;
      sprZPokaz(b.dataset.id);
      render();
    } else if (act === "addr-pick" && b.dataset.ctx === "sprz") {
      const it = S.addrSprZ.items?.[Number(b.dataset.i)]; if (!it) return;
      S.addrSprZ = { q: "" }; S.sprOpen = false;
      S.sprZ = { lat: it.lat, lon: it.lon, label: it.label, wybrany: null, recznie: false };
      if (S.route?.zAdresu) { S.route = null; drawRoute(); }
      sprZLicz();
      sprZDopasuj();
      sprZPokaz(S.sprZ.wybrany);
      render();
    } else if (act === "spr-route") {
      S.sprBlad = null;
      if (!S.userPos) {
        S.sprSzuka = true; render();
        try { setUserPos(await locate(), false); S.posLabel = null; S.userPosAt = Date.now(); }
        catch (e) { S.sprBlad = `${poLudzku(e)} ${T("Możesz też ustalić pozycję na ekranie TERAZ albo wskazać ją na mapie.")}`; }
        S.sprSzuka = false;
      }
      if (S.userPos) showRoute("spr");
      render();
    } else if (act === "addr-pick" && b.dataset.ctx === "spr") {
      const it = S.addrSpr.items?.[Number(b.dataset.i)]; if (!it) return;
      S.addrSpr = { q: "" }; S.sprOpen = false; S.sprBlad = null;
      S.spr = { lat: it.lat, lon: it.lon, label: it.label };
      if (S.route?.id === "spr") { S.route = null; drawRoute(); }
      if (S.userPos) showRoute("spr"); else render();
      map.flyTo({ center: [it.lon, it.lat], zoom: 14 });
    } else if (act === "addr-pick" && b.dataset.ctx === "cel") {
      const it = S.addrCel.items?.[Number(b.dataset.i)]; if (!it) return;
      S.addrCel = { q: "" }; S.celOpen = false;
      ustawCel({ lat: it.lat, lon: it.lon, label: it.label });
    } else if (act === "jezyk") {
      zmienJezyk(b.dataset.val);
    } else if (act === "info-off") {
      S.infoSchrony = false; writeLS(INFO_KEY, true); render();
    } else if (act === "info-more") {
      // „Wyjaśnienie i źródła”: część Dane, rozwinięta sekcja zd-1 (dlaczego punkty nie mają etykiety rodzaju obiektu)
      S.infoSchrony = false; writeLS(INFO_KEY, true); S.tab = "zasady"; S.zasadyWidok = "dane"; S.zasadyQ = ""; otwarteSekcje.add("zd-1"); render();
      panel.querySelector('[data-sekcja="zd-1"]')?.scrollIntoView({ block: "start" });
    } else if (act === "close-view") {
      closePopups(); S.tab = S.prevTab && S.prevTab !== S.tab ? S.prevTab : "mapa"; render();
    } else if (act === "map-tools") {
      S.mapToolsOpen = !S.mapToolsOpen; if (S.mapToolsOpen) S.listaOpen = false; render();
    } else if (act === "lista-toggle") {
      // „Lista” na dole filtrów przechodzi do listy (makieta MIX B+C) — oba naraz się nie mieszczą
      S.listaOpen = !S.listaOpen; if (S.listaOpen) S.mapToolsOpen = false; render();
      if (S.listaOpen) panel.querySelector("#lista-naglowek")?.scrollIntoView({ block: "start" });
    } else if (act === "lista-wybierz") {
      select(b.dataset.id, true);
    } else if (act === "zasady-czesc") {
      S.zasadyWidok = b.dataset.val; render(); panel.scrollTop = 0;
    } else if (act === "schowaj-mape") {
      S.pokazMape = false; render();
    } else if (act === "dodaj-otworz") {
      S.dodajOtwarte = !S.dodajOtwarte; if (!S.dodajOtwarte) { S.adding = null; S.pick = null; } render();
    } else if (act === "moje-notatka") {
      // skrót z kafla: ekran miejsca z rozwiniętą notatką do tego schronienia
      S.openPlace = b.dataset.place; S.editPlace = null; S.mojeOtwarte = `${b.dataset.place}|${b.dataset.id}`; render();
      document.getElementById(`note-${b.dataset.place}-${b.dataset.id}`)?.focus();
    } else if (act === "arkusz") {
      zmienArkusz(b.dataset.poziom); render();
    } else if (act === "clear-sel") {
      select(null, false);
    } else if (act === "wybierz-opcje") {
      wybierzOpcje(b.dataset.id);
    } else if (act === "addr-pick") {
      const it = S.addr.items?.[Number(b.dataset.i)]; if (!it) return;
      S.addr = { q: "" };
      useManualPos({ lat: it.lat, lon: it.lon, acc: it.acc }, `${it.label}${it.detail && it.source === "spis" ? ` (${it.detail})` : ""} — ${T(ADDR_SRC[it.source])}`);
    } else if (act === "addr-toggle") {
      S.addrOpen = !S.addrOpen; render();
      // pole ma id z kontekstem (addr-q-live, addr-q-place…) — samo „addr-q” nie trafiało w nic
      if (S.addrOpen) (panel.querySelector(`#addr-q-${b.dataset.ctx || "live"}`) || panel.querySelector(".addr-q"))?.focus();
    } else if (act === "filter") {
      const group = b.dataset.group, val = group === "trust" ? Number(b.dataset.val) : b.dataset.val;
      S.filter[group] = toggleIn(S.filter[group], val);
      applyFilter(); render();
    } else if (act === "filter-all") {
      accessAll(S.filter, ACCESS_ITEMS); applyFilter(); render();
    } else if (act === "filter-group") {
      S.filter.grupy = groupsToggle(S.filter.grupy, b.dataset.val);
      applyFilter(); render();
    } else if (act === "filter-groups-all") {
      S.filter.grupy = groupsAll(S.filter.grupy); applyFilter(); render();
    } else if (act === "lf") {
      S.liveFilter.dostep = toggleIn(S.liveFilter.dostep, b.dataset.val); liveFilterChanged();
    } else if (act === "lf-all") {
      accessAll(S.liveFilter, ACCESS_ITEMS); liveFilterChanged();
    } else if (act === "lf-group") {
      S.liveFilter.grupy = groupsToggle(S.liveFilter.grupy, b.dataset.val); liveFilterChanged();
    } else if (act === "lf-groups-all") {
      S.liveFilter.grupy = groupsAll(S.liveFilter.grupy); liveFilterChanged();
    } else if (act === "lf-types") {
      S.liveTypesOpen = !S.liveTypesOpen; render();
    } else if (act === "pf") {
      S.pickFilter.dostep = toggleIn(S.pickFilter.dostep, b.dataset.val); writeLS(PICK_FILTER_KEY, S.pickFilter); render();
    } else if (act === "pf-all") {
      accessAll(S.pickFilter, ACCESS_ITEMS); writeLS(PICK_FILTER_KEY, S.pickFilter); render();
    } else if (act === "pf-group") {
      S.pickFilter.grupy = groupsToggle(S.pickFilter.grupy, b.dataset.val); writeLS(PICK_FILTER_KEY, S.pickFilter); render();
    } else if (act === "pf-groups-all") {
      S.pickFilter.grupy = groupsAll(S.pickFilter.grupy); writeLS(PICK_FILTER_KEY, S.pickFilter); render();
    } else if (act === "pf-types") {
      S.pickTypesOpen = !S.pickTypesOpen; render();
    } else if (act === "live-close") {
      liveClose();
    } else if (act === "eta") {
      S.etaMin = b.dataset.val === "" ? null : Number(b.dataset.val);
      if (S.live) computeLive();
      drawRoute();
      render();
      if (nieZdazysz()) panel.scrollTo({ top: 0, behavior: "smooth" });
    } else if (act === "place-mode") {
      const pl = S.places.find((x) => x.id === b.dataset.id); if (pl) { pl.mode = b.dataset.mode; savePlaces(); render(); }
    } else if (act === "toggle-shelter") {
      const pl = S.places.find((x) => x.id === b.dataset.place); if (!pl) return;
      if (pl.shelters.includes(b.dataset.id)) { pl.shelters = pl.shelters.filter((id) => id !== b.dataset.id); zapomnijWykaz(pl, b.dataset.id); }
      else if (pl.shelters.length < 3) { pl.shelters.push(b.dataset.id); zapamietajWykaz(pl, b.dataset.id); }
      savePlaces(); render();
    } else if (act === "place-kind") {
      const pl = S.places.find((x) => x.id === b.dataset.id); if (pl) { pl.kind = b.dataset.kind; savePlaces(); render(); }
    } else if (act === "add-kind") {
      S.adding = S.adding === b.dataset.kind ? null : b.dataset.kind; S.newName = ""; S.addrPlace = { q: "" }; render();
      if (S.adding) document.getElementById("new-place-name")?.scrollIntoView({ behavior: "smooth", block: "center" });
    } else if (act === "add-cancel") {
      S.dodajOtwarte = false; S.adding = null; S.pick = null; S.newName = ""; S.addrPlace = { q: "" }; render();
    } else if (act === "open-place") {
      S.openPlace = b.dataset.id; S.editPlace = null; S.wyborOtwarty = null; S.mojeOtwarte = null;
      const pl = S.places.find((x) => x.id === S.openPlace);
      render();
      if (pl) map.flyTo({ center: [pl.lon, pl.lat], zoom: 15, duration: 700 });     // mapa pokazuje to miejsce, nie całą Polskę
    } else if (act === "miejsca-lista") {
      S.openPlace = null; S.editPlace = null; render();
    } else if (act === "wybor-schronien") {
      S.wyborOtwarty = S.wyborOtwarty === b.dataset.id ? null : b.dataset.id; render();
    } else if (act === "moje-wiecej") {
      const klucz = `${b.dataset.place}|${b.dataset.id}`;
      S.mojeOtwarte = S.mojeOtwarte === klucz ? null : klucz; render();
    } else if (act === "edit-place") {
      const id = b.dataset.id;
      const leaving = S.editPlace === id;
      S.openPlace = id; S.editPlace = leaving ? null : id; S.addrEdit = { q: "" };
      render();
    } else if (act === "edit-done") {
      S.editPlace = null; S.pick = null; render();
    } else if (act === "place-on-map") {
      const pl = S.places.find((x) => x.id === b.dataset.id);
      if (pl) { S.pokazMape = true; render(); map.flyTo({ center: [pl.lon, pl.lat], zoom: 16 }); document.getElementById("g-map").scrollIntoView({ behavior: "smooth" }); }
    } else if (act === "toggle-list") {
      S.openList = S.openList === b.dataset.id ? null : b.dataset.id; S.cofnijListe = null; render();
      if (S.tab === "przygotuj") { panel.scrollTop = 0; panel.querySelector(".lista-ekran h2")?.setAttribute("tabindex", "-1"); panel.querySelector(".lista-ekran h2")?.focus({ preventScroll: true }); }
    } else if (act === "prz-widok") {
      S.przWidok = b.dataset.val; render(); panel.scrollTop = 0;
    } else if (act === "prz-wstecz") {
      S.przWidok = null; S.openList = null; S.cofnijListe = null; render();
    } else if (act === "lista-wyczysc") {
      // tylko ta jedna lista, po pytaniu i z możliwością cofnięcia (dodatek z makiety MIX B+C)
      const id = b.dataset.id, L = P.CHECKLISTS.find((x) => x.id === id);
      if (L) zapytaj({ tekst: "Wyczyścić zaznaczenia tej listy?", tak: "Wyczyść", grozne: true, akcja: () => {
        const prev = {};
        L.items.forEach((_, i) => { const k = `${id}:${i}`; if (S.prep[k]) prev[k] = S.prep[k]; delete S.prep[k]; });
        writeLS(PREP_KEY, S.prep); S.cofnijListe = { id, prev }; render();
      } });
    } else if (act === "lista-cofnij") {
      const c = S.cofnijListe;
      if (c) { Object.assign(S.prep, c.prev); writeLS(PREP_KEY, S.prep); S.cofnijListe = null; render(); }
    } else if (act === "toggle-place") {
      S.openPlace = S.openPlace === b.dataset.id ? null : b.dataset.id; S.editPlace = null;
      render();
    } else if (act === "unsave") {
      const pl = S.places.find((x) => x.id === b.dataset.place);
      if (pl) { pl.shelters = pl.shelters.filter((id) => id !== b.dataset.id); if (pl.routes) delete pl.routes[b.dataset.id]; savePlaces(); render(); }
    } else if (act === "del-place") {
      const pl = S.places.find((x) => x.id === b.dataset.id);
      if (!pl) return;
      zapytaj({ tekst: T("Usunąć miejsce „{n}” razem z zapisanymi schronieniami i notatkami?", { n: pl.name }),
        tak: "Usuń", nie: "Anuluj", grozne: true, akcja: () => {
          S.places = S.places.filter((x) => x.id !== pl.id);
          if (S.openPlace === pl.id) S.openPlace = null;
          if (S.editPlace === pl.id) S.editPlace = null;
          savePlaces(); render();
        } });
    } else if (act === "place-gps") {
      const name = document.getElementById("new-place-name").value.trim();
      try { const pos = await locate(); addPlace(name, pos, S.adding, { zGps: true }); map.flyTo({ center: [pos.lon, pos.lat], zoom: 14 }); }
      catch (err) { komunikat(T(err.message) + " " + T("Wskaż miejsce na mapie.")); }
      render();
    } else if (act === "place-map") {
      S.pick = { purpose: "place", name: document.getElementById("new-place-name").value.trim(), kind: S.adding };
      map.getCanvas().style.cursor = "crosshair"; render();
    } else if (act === "teraz") {
      await runLive();
    } else if (act === "retry-locate") {
      await runLive(true);
    } else if (act === "mode") {
      S.mode = b.dataset.mode; writeLS(MODE_KEY, S.mode);
      const keep = S.route?.id;
      if (S.route?.zAdresu && S.sprZ) { computeLive(); sprZLicz(); sprZPokaz(S.sprZ.wybrany); render(); return; }
      computeLive(); render();
      if (S.userPos && (keep || S.live?.options[0])) showRoute(keep && S.live?.options.some((o) => o.p.id === keep) ? keep : S.live?.options[0]?.p.id || keep);
    } else if (act === "at-place") {
      const pl = S.places.find((x) => x.id === b.dataset.id); if (!pl) return;
      useManualPos({ lat: pl.lat, lon: pl.lon }, T("zapisane miejsce „{n}”", { n: pl.name }));
    } else if (act === "coarse-ok") {
      S.coarseOk = true; render();
    } else if (act === "show-on-map") {
      select(b.dataset.id, true); document.getElementById("g-map").scrollIntoView({ behavior: "smooth" });
    } else if (act === "live-map") {
      S.locating = false; S.liveError = null; S.pick = { purpose: "live" }; map.getCanvas().style.cursor = "crosshair"; render();
    }
  });

  /* Systemowy przycisk „wstecz”: zamyka po kolei to, co otwarte (wskazywanie na mapie, edycja miejsca,
     karta punktu, rozwinięte panele), potem wraca na mapę. Zwraca false, gdy nie ma już czego zamykać —
     wtedy natywna aktywność zamyka aplikację. Capacitor sam tego nie obsługuje, stąd most GrotaWstecz. */
  function wsteczKrok() {
    if (S.pick) { S.pick = null; map.getCanvas().style.cursor = ""; }
    else if (S.rec) { /* nagrywanie kończymy świadomie, nie „wstecz” */ }
    else if (S.editPlace) S.editPlace = null;
    else if (S.openPlace) S.openPlace = null;
    else if (S.tab === "przygotuj" && (S.przWidok || S.openList)) { S.przWidok = null; S.openList = null; S.cofnijListe = null; }
    else if (S.selectedId) select(null, false);
    else if (closePopups()) { /* zamknięte panele */ }
    else if (S.tab !== "mapa") S.tab = "mapa";
    else return false;
    render();
    return true;
  }

  /* Samodzielnie: most natywny GrotaWstecz i wartownik w historii przeglądarki. W Strażniku nie ruszamy
     ani historii, ani jego obsługi „wstecz” — Strażnik woła Grota.wstecz() (grota/widok.js). */
  function pushHistory() { if (MODUL) return; try { history.pushState({ grota: true }, ""); } catch { /* bez historii po prostu działa jak dotąd */ } }
  if (!MODUL) {
    window.GrotaWstecz = wsteczKrok;
    window.addEventListener("popstate", () => { if (wsteczKrok()) pushHistory(); });
    pushHistory();
  }

  /* Wyjście z Groty w Strażniku: zapamiętujemy, gdzie była mapa, i zdejmujemy ją razem z kopią punktów
     przygotowaną dla mapy (odbudowuje się w sekundę). Same punkty są drogie — zmierzone na emulatorze:
     Strażnik sam ok. 260 MB w procesie przeglądarki, po zamknięciu Groty z punktami w pamięci ok. 470 MB.
     Na telefonie z mniej niż 4 GB pamięci zwalniamy więc i je: przeglądarka ubita przez system zabrałaby
     ze sobą Strażnika, a on ma działać zawsze. Na mocniejszym zostają — drugie wejście (najczęściej przy
     alarmie) jest wtedy natychmiastowe. Pobieranie map w tle nie jest przerywane. */
  const zwalniacPunkty = () => !(navigator.deviceMemory >= 4);     // brak informacji = ostrożnie, jak słaby telefon
  let punktyZwolnione = false;

  function zwolnijPunkty() {
    S.points = []; S.byId = new Map(); S.counts = null; S.live = null; S.liveNear = null; S.selectedId = null;
    subsetCache.clear();                      // podzbiory trzymają te same punkty — bez tego pamięć by nie zeszła
    watpliwychIle = null;
    dataReady = new Promise(() => {});        // do czasu ponownego wczytania nikt nie dostanie pustych danych
    punktyZwolnione = true;
  }

  function schowaj() {
    widocznyModul = false;
    if (!mapaJest()) return;
    const c = map.getCenter();
    widokMapy = { center: [c.lng, c.lat], zoom: map.getZoom() };
    clearTimeout(styleTimeout);
    /* Obserwator podpisu trzyma elementy kontrolki, a przez ich zdarzenia całą mapę — bez odpięcia każda zdjęta
       mapa zostawała w pamięci (na emulatorze ok. 10 MB na każde wejście i wyjście, 7 martwych map po 7 wejściach). */
    attribObserver.disconnect();
    map.remove();
    /* Nowa mapa dostaje czysty pojemnik. Na tym samym elemencie zdjęte mapy nie znikały z pamięci
       (5 martwych map po 4 wejściach) — pojemnik trzymał po nich nasłuchy, a przez nie całe mapy. */
    const stary = document.getElementById("g-map");
    stary.replaceWith(stary.cloneNode(false));
    map = MAPA_ATRAPA;
    placeMarkers = [];
    layersAdding = false;      // gdyby zdjęcie przyszło w trakcie dodawania warstw
    lastDim = null;            // nowa mapa ma domyślną przezroczystość punktów — trzeba ją nadać od nowa
    pointsGeojson = null;
    if (zwalniacPunkty()) zwolnijPunkty();
  }

  // Ekran TERAZ z od razu ustalaną pozycją — człowiek wchodzący z alarmu pyta tylko o to, dokąd iść.
  function doTeraz() {
    if (S.tab !== "teraz") S.tab = "teraz";
    if (!S.locating && (!S.userPos || Date.now() - (S.userPosAt || 0) > 120000)) runLive();
    else if (S.userPos && !S.live) { computeLive(); fitLive(); }
  }

  /* Grota otwierana z przycisku przy alarmie dostaje { zakladka: "teraz" } — w stresie o jedno dotknięcie mniej.
     Bez zakładki (wejście z „Więcej”) zawsze Mapa, także w trakcie alarmu — decyzja usera 22.09. */
  const ZAKLADKI = ["mapa", "miejsca", "teraz", "przygotuj", "zasady"];
  function wybierzZakladke(opcje) {
    const z = opcje && opcje.zakladka;
    const poz = opcje && opcje.pozycja;
    /* Z ekranu alarmu (12.12.2026): „Jestem tu: <miejsce>” — szukamy od zapisanego miejsca, bez GPS;
       „Jestem gdzie indziej” — bez automatycznego GPS: człowiek sam wybiera GPS, adres albo miejsce. */
    if (z === "teraz" && poz && Number.isFinite(+poz.lat) && Number.isFinite(+poz.lon)) {
      useManualPos({ lat: +poz.lat, lon: +poz.lon, acc: Number.isFinite(+poz.acc) && +poz.acc > 0 ? +poz.acc : null },
        String(poz.label || "zapisane miejsce").slice(0, 60));
    } else if (z === "teraz" && opcje.bezGps) {
      S.posSeq++; S.locating = false; S.live = null; S.liveError = null; S.route = null;
      S.userPos = null; S.posLabel = null; S.coarse = false; S.selectedId = null;
      userMarker?.remove();
      alarmDlaMiejsca(false);
      S.tab = "teraz";
    } else if (z === "teraz") doTeraz();
    else S.tab = ZAKLADKI.includes(z) ? z : "mapa";
  }

  let widocznyModul = false, zwolnienieTimer = null;

  function pokaz(opcje) {
    widocznyModul = true;
    clearTimeout(zwolnienieTimer);
    if (mapaJest()) { map.resize(); wybierzZakladke(opcje); render(); return; }
    if (punktyZwolnione) {
      punktyZwolnione = false;
      setLoadMsg("Wczytuję punkty schronienia…");
      dataReady = loadData();         // po wczytaniu sam przeliczy wynik „Teraz”, jeśli jest otwarty
    }
    utworzMape();
    wybierzZakladke(opcje);
    map.once("load", () => {
      drawPlaces();
      if (S.userPos) setUserPos(S.userPos, false);
      drawRoute();
      if (S.selectedId && map.getLayer("ps-sel")) ustawZaznaczenie(["==", ["get", "id"], S.selectedId]);
    });
    render();
  }

  /* Wczytanie w tle, gdy przychodzi alarm (Grota.przygotuj() w widok.js): punkty mają być gotowe, zanim
     człowiek dotknie „Gdzie się schronić” — zmierzone na emulatorze z 2 GB: pierwsze wejście 14 s, kolejne
     ok. 8 s, bo na słabym telefonie punkty są zwalniane. Bez mapy i bez pokazywania czegokolwiek. Jeśli po
     5 minutach nikt Groty nie otworzył, słaby telefon znów je zwalnia — ta sama zasada co przy schowaj(). */
  const PRZYGOTOWANE_MS = 5 * 60 * 1000;
  function przygotuj() {
    if (punktyZwolnione) {
      punktyZwolnione = false;
      dataReady = loadData();
    }
    if (!widocznyModul && zwalniacPunkty()) {
      clearTimeout(zwolnienieTimer);
      zwolnienieTimer = setTimeout(() => {
        if (!widocznyModul && S.points.length) zwolnijPunkty();
      }, PRZYGOTOWANE_MS);
    }
    return dataReady.then(() => S.points.length > 0, () => false);
  }

  render();
  odswiezStanMap();          // ile map jest już w telefonie — potrzebne w „Przygotuj” i przy ocenie celu
  sprawdzCelWMapie();
  window.GrotaModul = { pokaz, schowaj, przygotuj, wstecz: wsteczKrok };
  // do testów w podglądzie i na emulatorze — w Strażniku publicznym interfejsem jest window.Grota z widok.js
  window.GrotaDebug = { state: S, get map() { return map; }, select, render, runLive, offline: O };
})();
