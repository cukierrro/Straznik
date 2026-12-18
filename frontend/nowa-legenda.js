/* Nowa legenda (wersja testowa, razem z ?mapa=nowa, 18.12.2026). Układ z projektu MP2.2:
   zakładki Lotnictwo / Obiekty / Oznaczenia / Regiony, karty z ilustracjami albo lista
   zwarta, wyszukiwarka i karta modelu z powiększeniem.

   Żyje W #legend obok dotychczasowych sekcji — te zostają w dokumencie: są źródłem tekstów
   zakładki Regiony (już przetłumaczonych przez i18n.js) i zapasem, gdyby dane się nie
   wczytały. Otwieranie, zamykanie i „‹ Menu” obsługuje dalej app.js.
   Ilustracje pobierają się dopiero po otwarciu legendy i tylko z bieżącej zakładki. */
(function (host) {
  "use strict";
  const UKLAD_KEY = "straznik_legenda_uklad";          // "karty" (domyślnie) albo "lista"
  const ZAKLADKI = [["lotnictwo", "Lotnictwo", "Aircraft", "Авіація"], ["obiekty", "Obiekty", "Objects", "Об'єкти"],
    ["oznaczenia", "Oznaczenia", "Markings", "Позначки"], ["regiony", "Regiony", "Regions", "Регіони"]];
  const RYSUNKI = {
    wstecz: "M19 12H5M11 6l-6 6 6 6", zamknij: "M6 6l12 12M18 6L6 18",
    szukaj: "M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13M15.5 15.5 20 20",
    lista: "M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1", karty: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
    dalej: "M9 5l7 7-7 7", powieksz: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5",
  };
  // do porównań: małe litery, bez znaków diakrytycznych i bez kresek („f16” znajduje „F-16”)
  const uprosc = (s) => String(s).toLowerCase().replace(/ł/g, "l").normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "");

  function el(tag, klasa, ...dzieci) {
    const e = document.createElement(tag);
    if (klasa) e.className = klasa;
    e.append(...dzieci.filter((d) => d != null && d !== false));
    return e;
  }
  // replaceChildren jest od Chrome 86, a podłogą aplikacji jest 80
  function podmien(e, ...dzieci) { e.textContent = ""; e.append(...dzieci); }
  function rysunek(nazwa) {
    const ns = "http://www.w3.org/2000/svg", s = document.createElementNS(ns, "svg"), p = document.createElementNS(ns, "path");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.setAttribute("class", "nm-l-ryc");
    p.setAttribute("d", RYSUNKI[nazwa]); s.append(p);
    return s;
  }
  function przycisk(klasa, klik, ...dzieci) {
    const b = el("button", klasa, ...dzieci);
    b.type = "button"; b.addEventListener("click", klik);
    return b;
  }

  function zamontuj(UI, mapa, dane) {
    const panel = document.getElementById("legend");
    if (!panel || document.getElementById("nm-legenda")) return null;
    const j = (t) => UI.t(t[0], t[1], t[2]);
    const wpisy = new Map();                          // "klasa:fighter" → dane
    for (const [rodzaj, lista] of [["klasa", dane.klasy], ["model", dane.modele], ["obiekt", dane.obiekty]])
      for (const w of lista) wpisy.set(rodzaj + ":" + w.id, { ...w, rodzaj,
        kody: rodzaj === "klasa" ? mapa.kodyKlasy(w.id) : rodzaj === "model" ? mapa.kodyModelu(w.id) : [],
        ikona: rodzaj === "model" ? w.klasa : w.id, obraz: rodzaj === "model" ? "modele/" + w.id : w.id });
    const modeleKlasy = (id) => dane.modele.filter((m) => m.klasa === id);

    let uklad = "karty";
    try { if (localStorage.getItem(UKLAD_KEY) === "lista") uklad = "lista"; } catch {}
    const stan = { zakladka: "lotnictwo", karta: null, szukaj: null, zoom: false, przewin: {} };

    const korzen = el("div", "nm-l"); korzen.id = "nm-legenda";
    const glowa = el("div", "nm-l-glowa"), paski = el("div", "nm-l-zakladki"), tresc = el("div", "nm-l-tresc");
    paski.setAttribute("role", "tablist"); paski.setAttribute("aria-label", UI.t("Legenda", "Legend", "Легенда"));
    tresc.id = "nm-l-tresc"; tresc.tabIndex = -1;
    korzen.append(glowa, paski, tresc);

    const ikona = (typ) => mapa.malaIkona(typ, "nm-l-ikona");
    const zdjecie = (w, klasa) => {
      const i = el("img", klasa);
      i.width = 900; i.height = 600; i.alt = ""; i.loading = "lazy"; i.decoding = "async"; i.src = mapa.adresKarty(w.obraz);
      i.addEventListener("error", () => i.classList.add("nm-l-brak"));   // bez obrazu zostaje tekst
      return i;
    };
    const kilka = (n) => n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14);
    const ileModeli = (n) => UI.t(`${n} ${n === 1 ? "model" : kilka(n) ? "modele" : "modeli"}`, `${n} ${n === 1 ? "model" : "models"}`,
      `${n} ${n % 10 === 1 && n % 100 !== 11 ? "модель" : kilka(n) ? "моделі" : "моделей"}`);
    const klucz = () => (stan.szukaj !== null ? "szukaj" : stan.zakladka);

    function otworz(id) { stan.przewin[klucz()] = tresc.scrollTop; stan.karta = id; stan.zoom = false; rysuj(true); }
    function zakladka(id, fokus) {
      if (!stan.karta && stan.szukaj === null) stan.przewin[stan.zakladka] = tresc.scrollTop;
      Object.assign(stan, { zakladka: id, karta: null, szukaj: null, zoom: false });
      rysuj();
      if (fokus) document.getElementById("nm-l-tab-" + id)?.focus();
    }
    /* Jeden krok wstecz; false = jesteśmy na liście i cofać ma już app.js (Menu albo mapa). */
    function wstecz() {
      if (stan.zoom) stan.zoom = false;
      else if (stan.karta) stan.karta = null;
      else if (stan.szukaj !== null) stan.szukaj = null;
      else return false;
      rysuj(true);
      return true;
    }
    const zamknijPanel = () => document.getElementById("legend-x")?.click();

    function rysujGlowe() {
      const w = stan.karta && wpisy.get(stan.karta);
      const zamknij = przycisk("nm-l-kolo", stan.zoom ? wstecz : zamknijPanel, rysunek("zamknij"));
      zamknij.setAttribute("aria-label", stan.zoom ? UI.t("Zamknij powiększenie", "Close the enlarged image", "Закрити збільшене зображення")
        : UI.t("Zamknij legendę", "Close the legend", "Закрити легенду"));
      if (stan.szukaj !== null && !w) {
        const pole = el("input", "nm-l-pole");
        pole.type = "search"; pole.value = stan.szukaj; pole.autocomplete = "off"; pole.maxLength = 40;
        pole.placeholder = UI.t("Nazwa albo kod, np. F-16", "Name or code, e.g. F-16", "Назва або код, напр. F-16");
        pole.setAttribute("aria-label", UI.t("Szukaj w legendzie", "Search the legend", "Пошук у легенді"));
        pole.addEventListener("input", () => { stan.szukaj = pole.value; stan.przewin.szukaj = 0; rysujTresc(); });
        const cofnij = przycisk("nm-l-kolo nm-l-cofnij", wstecz, rysunek("wstecz"));
        cofnij.setAttribute("aria-label", UI.t("Wróć do legendy", "Back to the legend", "Назад до легенди"));
        podmien(glowa, cofnij, pole, zamknij);
        return;
      }
      const zMenu = panel.classList.contains("z-menu");
      const cofnij = (w || zMenu) && przycisk("nm-l-kolo nm-l-cofnij",
        () => { if (!wstecz()) panel.querySelector(".lg-head .do-menu")?.click(); }, rysunek("wstecz"));
      if (cofnij) cofnij.setAttribute("aria-label", w ? UI.t("Wróć", "Back", "Назад") : UI.t("Wróć do Menu", "Back to the Menu", "Назад до меню"));
      const klasa = w && w.rodzaj === "model" ? wpisy.get("klasa:" + w.klasa) : w;
      const tytul = el("h3", "nm-l-tytul", w ? j(klasa.n) : UI.t("Legenda", "Legend", "Легенда"));
      const lupa = !w && przycisk("nm-l-kolo nm-l-lupa", () => {
        stan.przewin[stan.zakladka] = tresc.scrollTop; stan.szukaj = ""; rysuj(); glowa.querySelector("input")?.focus();
      }, rysunek("szukaj"));
      if (lupa) lupa.setAttribute("aria-label", UI.t("Szukaj w legendzie", "Search the legend", "Пошук у легенді"));
      podmien(glowa, ...[cofnij, tytul, lupa, zamknij].filter(Boolean));
    }
    function rysujZakladki() {
      paski.hidden = !!stan.karta || stan.szukaj !== null;
      podmien(paski, ...ZAKLADKI.map(([id, ...n], i) => {
        const wybrana = id === stan.zakladka, b = przycisk("nm-l-tab", () => zakladka(id, true), j(n));
        b.id = "nm-l-tab-" + id; b.setAttribute("role", "tab"); b.setAttribute("aria-selected", String(wybrana));
        b.setAttribute("aria-controls", "nm-l-tresc"); b.tabIndex = wybrana ? 0 : -1;
        b.addEventListener("keydown", (e) => {
          const krok = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
          const cel = e.key === "Home" ? 0 : e.key === "End" ? ZAKLADKI.length - 1
            : krok ? (i + krok + ZAKLADKI.length) % ZAKLADKI.length : -1;
          if (cel >= 0) { e.preventDefault(); zakladka(ZAKLADKI[cel][0], true); }
        });
        return b;
      }));
    }

    function wykaz(lista, rodzaj, opis) {
      const karty = uklad === "karty";
      const zmien = przycisk("nm-l-uklad", () => {
        uklad = karty ? "lista" : "karty";
        try { localStorage.setItem(UKLAD_KEY, uklad); } catch {}      // bez pamięci wybór trwa do końca sesji
        rysujTresc(); tresc.querySelector(".nm-l-uklad")?.focus();
      }, rysunek(karty ? "lista" : "karty"), karty ? UI.t("Lista zwarta", "Compact list", "Стислий список")
        : UI.t("Ilustracje", "Illustrations", "Ілюстрації"));
      const siatka = el("div", karty ? "nm-l-karty" : "nm-l-lista");
      for (const w of lista) {
        const id = rodzaj + ":" + w.id, n = rodzaj === "klasa" ? modeleKlasy(w.id).length : 0;
        siatka.append(przycisk(karty ? "nm-l-karta" : "nm-l-kafel", () => otworz(id), ...(karty
          ? [el("span", "nm-l-okno", zdjecie(wpisy.get(id), "nm-l-mini"), ikona(w.id)),
             el("span", "nm-l-podpis", el("span", "", el("b", "", j(w.n)), n ? el("small", "", ileModeli(n)) : null), rysunek("dalej"))]
          : [ikona(w.id), el("b", "", j(w.n))])));
      }
      return [el("div", "nm-l-pasek", opis, zmien), siatka];
    }

    function grupaWierszy(tytul, uwaga, wiersze) {
      return el("section", "nm-l-grupa", el("h4", "", tytul, uwaga ? el("small", "", uwaga) : null), el("div", "nm-l-wiersze", ...wiersze));
    }
    const wiersz = (znak, nazwa, opis) => el("div", "nm-l-wiersz", znak, el("span", "", el("b", "", nazwa), opis ? el("small", "", opis) : null));
    function oznaczenia() {
      const z = (x) => {
        const c = mapa.znacznik({ typ: "uav", stan: "swiezy", znak: "grot", kat: 0, ...x });
        c.className = "nm-l-znak"; c.setAttribute("aria-hidden", "true");
        return c;
      };
      // okrąg i linia: rysunek i tekst z dotychczasowej legendy (już przetłumaczone)
      const zLegendy = (sel) => {
        const r = panel.querySelector(".lg-sec " + sel)?.closest(".lg-row");
        if (!r) return null;
        const t = r.querySelector("span"), m = t.querySelector("small");
        return wiersz(el("span", "nm-l-znak nm-l-linia lg-row", r.querySelector("i").cloneNode(true)), t.firstChild.textContent, m && m.textContent);
      };
      return [
        grupaWierszy(UI.t("Stan obiektu", "Object status", "Стан об'єкта"), "", [
          wiersz(z({}), UI.t("Świeży meldunek", "Fresh report", "Свіже повідомлення"), UI.t("turkusowa obwódka", "turquoise ring", "бірюзова обводка")),
          wiersz(z({ stan: "punkty" }), UI.t("Liczy się do punktów", "Counts towards the score", "Враховується в балах"),
            UI.t("podwójna czerwona obwódka; nie jest osobnym alarmem", "double red ring; not an alert by itself", "подвійна червона обводка; це не окрема тривога")),
          wiersz(z({ stan: "niepewny" }), UI.t("Pozycja niepewna", "Uncertain position", "Непевна позиція"),
            UI.t("meldunek o kierunku lotu, nie namiar — liczy się słabiej", "a report of the flight direction, not a fix — counts less",
              "повідомлення про напрямок польоту, а не координати — важить менше")),
          wiersz(z({ stan: "stary" }), UI.t("Starszy meldunek", "Older report", "Давніше повідомлення"), UI.t("od 10 minut", "10 minutes or more", "від 10 хвилин")),
          wiersz(z({ stan: "historia" }), UI.t("Podgląd historii", "History view", "Перегляд історії"), UI.t("stan z wybranej chwili", "as of the chosen moment", "стан на обраний момент")),
        ]),
        grupaWierszy(UI.t("Grupy i kurs", "Groups and heading", "Групи й курс"), "", [
          wiersz(z({ znak: "", liczba: 3 }), UI.t("Ikona z liczbą", "Icon with a number", "Значок із числом"),
            UI.t("tyle takich samych obiektów; dotknij, żeby rozdzielić", "that many identical objects; tap to split them",
              "стільки однакових об'єктів; торкніться, щоб розділити")),
          wiersz(z({ kropka: true }), UI.t("Kropka przy ikonie", "Dot next to an icon", "Крапка біля значка"),
            UI.t("osobny obiekt, na który z daleka brakuje miejsca — przybliż", "a separate object with no room at this zoom — zoom in",
              "окремий об'єкт, якому здалеку бракує місця — наблизьте")),
          wiersz(z({}), UI.t("Kurs znany", "Known heading", "Курс відомий"),
            UI.t("grot na obwódce pokazuje kierunek lotu", "the arrow on the ring shows the direction of flight", "стрілка на обводці показує напрямок польоту")),
          wiersz(z({ znak: "pytajnik" }), UI.t("Kurs nieznany", "Unknown heading", "Курс невідомий"),
            UI.t("ikona nie jest obracana", "the icon is not rotated", "значок не повертається")),
        ]),
        grupaWierszy(UI.t("Trasy i obszary", "Tracks and areas", "Маршрути й області"), "", [zLegendy(".ring"), zLegendy(".trail")].filter(Boolean)),
      ];
    }
    /* Progi, alarmy u sąsiadów i strefy: teksty wprost z dotychczasowej legendy, bez przepisywania. */
    function regiony() {
      return [...panel.querySelectorAll("details[data-legenda=regiony]")].map((d) => {
        const t = d.querySelector("summary > span"), m = t.querySelector("small");
        return grupaWierszy(t.firstChild.textContent, m && m.textContent, [...d.querySelectorAll(".lg-row")].map((r) => {
          const s = r.querySelector("span"), i = r.querySelector("i");
          if (!s || !i) return el("p", "nm-l-uwaga", r.textContent.trim());
          const sm = s.querySelector("small");
          return wiersz(el("span", "nm-l-znak nm-l-linia lg-row", i.cloneNode(true)), s.firstChild.textContent, sm && sm.textContent);
        }));
      });
    }

    function kartaWpisu(w) {
      const klasa = w.rodzaj === "model" ? wpisy.get("klasa:" + w.klasa) : w.rodzaj === "klasa" ? w : null;
      const nazwa = j(w.n);
      if (stan.zoom) {
        const b = przycisk("nm-l-zoom", wstecz, zdjecie(w, ""), el("b", "", nazwa));
        b.setAttribute("aria-label", nazwa + ". " + UI.t("Zamknij powiększenie", "Close the enlarged image", "Закрити збільшене зображення"));
        return [b];
      }
      const obraz = przycisk("nm-l-duze", () => { stan.zoom = true; rysuj(true); }, zdjecie(w, ""), el("span", "nm-l-rog", rysunek("powieksz")));
      obraz.setAttribute("aria-label", UI.t("Powiększ ilustrację", "Enlarge the illustration", "Збільшити ілюстрацію") + ": " + nazwa);
      const modele = klasa ? modeleKlasy(klasa.id) : [];
      const podpis = w.rodzaj === "obiekt" ? UI.t("Obiekt z danych NEPTUN", "Object from NEPTUN data", "Об'єкт із даних NEPTUN")
        : w.rodzaj === "model" ? j(klasa.n) : modele.length ? ileModeli(modele.length) : UI.t("Lotnictwo, ADS-B", "Aircraft, ADS-B", "Авіація, ADS-B");
      return [
        el("div", "nm-l-model", obraz, el("div", "nm-l-opis", ikona(w.ikona), el("span", "", el("b", "", nazwa), el("small", "", podpis)))),
        el("p", "nm-l-cechy", j(w.o)),
        modele.length ? el("section", "nm-l-grupa",
          el("h4", "", UI.t("Modele w tej klasie", "Models in this class", "Моделі цього класу"), el("small", "", String(modele.length))),
          el("div", "nm-l-modele", ...modele.map((m) => {
            const id = "model:" + m.id;
            const b = przycisk("nm-l-kafel", () => { stan.karta = id; rysuj(true); }, zdjecie(wpisy.get(id), ""), el("b", "", j(m.n)));
            if (id === stan.karta) b.setAttribute("aria-current", "true");
            return b;
          }))) : null,
        w.kody.length ? el("section", "nm-l-grupa", el("h4", "", UI.t("Kody typu w danych lotu", "Type codes in flight data", "Коди типу в даних польоту")),
          el("p", "nm-l-kody", ...w.kody.map((k) => el("span", "", k)))) : null,
        w.rodzaj === "model" ? przycisk("nm-l-uklad", () => { stan.karta = "klasa:" + w.klasa; rysuj(true); }, rysunek("wstecz"),
          UI.t("Cała klasa", "Whole class", "Увесь клас")) : null,
        el("p", "nm-l-uwaga", UI.t("Ilustracja poglądowa. Nie służy do rozpoznawania prawdziwych maszyn.",
          "Illustration only. Do not use it to identify real aircraft.", "Оглядова ілюстрація. Не служить для розпізнавання справжніх машин.")),
      ].filter(Boolean);
    }
    function wyniki() {
      const q = uprosc(stan.szukaj);
      if (!q) return [el("p", "nm-l-uwaga", UI.t("Wpisz nazwę maszyny, rodzaj obiektu albo kod typu, np. Apache, rakieta, C17.",
        "Type an aircraft name, object type or type code, e.g. Apache, missile, C17.",
        "Введіть назву машини, тип об'єкта або код, напр. Apache, ракета, C17."))];
      const trafione = [...wpisy].filter(([, w]) => [...w.n, w.id, ...w.kody].some((t) => uprosc(t).includes(q)))
        .sort((a, b) => Number(b[1].rodzaj === "model") - Number(a[1].rodzaj === "model"));
      const ile = el("p", "nm-l-ile", UI.t("Wyniki", "Results", "Результати") + ": " + trafione.length);
      ile.setAttribute("role", "status");
      if (!trafione.length) return [ile, el("p", "nm-l-uwaga", UI.t("Nic nie pasuje. Spróbuj krótszej nazwy albo kodu typu.",
        "No match. Try a shorter name or a type code.", "Нічого не знайдено. Спробуйте коротшу назву або код типу."))];
      return [ile, el("div", "nm-l-wiersze", ...trafione.map(([id, w]) => przycisk("nm-l-wiersz", () => otworz(id), ikona(w.ikona),
        el("span", "", el("b", "", j(w.n)), el("small", "", w.rodzaj === "model" ? j(wpisy.get("klasa:" + w.klasa).n) + " · " + w.kody.join(", ")
          : w.rodzaj === "klasa" ? UI.t("klasa maszyn", "aircraft class", "клас машин") : UI.t("obiekt", "object", "об'єкт"))), rysunek("dalej"))))];
    }
    function rysujTresc() {
      const w = stan.karta && wpisy.get(stan.karta);
      korzen.classList.toggle("nm-l-powiekszone", !!stan.zoom);
      if (w || stan.szukaj !== null) { tresc.removeAttribute("role"); tresc.removeAttribute("aria-labelledby"); }
      else { tresc.setAttribute("role", "tabpanel"); tresc.setAttribute("aria-labelledby", "nm-l-tab-" + stan.zakladka); }
      let nowa;
      if (w) nowa = kartaWpisu(w);
      else if (stan.szukaj !== null) nowa = wyniki();
      else if (stan.zakladka === "lotnictwo") {
        const n = dane.klasy.length;
        nowa = wykaz(dane.klasy, "klasa", el("span", "", el("b", "", UI.t(`${n} klas`, `${n} classes`, `${n} класів`)), " · " + ileModeli(dane.modele.length)));
      } else if (stan.zakladka === "obiekty") {
        const n = dane.obiekty.length, uwaga = panel.querySelector("#lg-drony-zbiorczo");
        nowa = wykaz(dane.obiekty, "obiekt", el("span", "", el("b", "", UI.t(`${n} rodzajów`, `${n} types`, `${n} типів`)), " · NEPTUN"));
        if (uwaga) nowa.push(el("p", "nm-l-uwaga", uwaga.textContent.trim()));
      } else nowa = stan.zakladka === "oznaczenia" ? oznaczenia() : regiony();
      podmien(tresc, ...nowa);
    }
    function rysuj(fokus) {
      rysujGlowe(); rysujZakladki(); rysujTresc();
      tresc.scrollTop = stan.karta ? 0 : stan.przewin[klucz()] || 0;
      if (fokus) (glowa.querySelector(".nm-l-cofnij") || glowa.querySelector("button"))?.focus({ preventScroll: true });
    }

    panel.append(korzen);
    panel.classList.add("nm-l-aktywna");
    /* Duża czcionka na wąskim telefonie: między górnym paskiem a komunikatami zostaje za mało
       miejsca na treść — legenda zajmuje wtedy także górny pasek. Komunikatów nie zasłania. */
    const stos = document.getElementById("bottom-stack"), pasek = document.getElementById("topbar");
    function zmierz() {
      if (!otwarta || !stos || !pasek) return;
      const poziomo = matchMedia("(max-height: 520px) and (min-width: 560px)").matches;
      panel.classList.toggle("nm-l-ciasno", !poziomo && stos.getBoundingClientRect().top - pasek.getBoundingClientRect().bottom < 300);
    }
    addEventListener("resize", zmierz);
    if (stos && host.ResizeObserver) new ResizeObserver(zmierz).observe(stos);
    // treść powstaje przy otwarciu, więc zamknięta legenda nie pobiera żadnej ilustracji
    let otwarta = false;
    const sprawdz = () => {
      const teraz = !panel.classList.contains("hidden");
      if (teraz === otwarta) return;
      otwarta = teraz;
      document.body.classList.toggle("nm-l-otwarta", teraz);
      Object.assign(stan, { karta: null, szukaj: null, zoom: false });
      if (teraz) rysuj(); else podmien(tresc);
      zmierz();
    };
    new MutationObserver(sprawdz).observe(panel, { attributes: true, attributeFilter: ["class"] });
    sprawdz();
    return { wstecz };
  }

  let kontroler = null;
  async function zainstaluj(UI, mapa) {
    if (kontroler) return;
    try {
      const r = await fetch(mapa.adresPliku("legenda.json"));
      if (!r.ok) throw new Error("HTTP " + r.status);
      kontroler = zamontuj(UI, mapa, await r.json());
    } catch (e) { console.warn("nowa legenda niedostępna, zostaje dotychczasowa:", e); }
  }
  host.NowaLegenda = { zainstaluj, wstecz: () => !!kontroler?.wstecz() };
})(window);
