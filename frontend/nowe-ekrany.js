/* Nowe ekrany (18.12.2026, od 1.8.22 domyślne; razem z nowa-mapa.js) — układ z projektu Codexa,
   pozycje 01–32. Wygląd siedzi w nowe-ekrany.css; tutaj tylko to, czego arkusz nie potrafi:
   ikony zamiast emoji, wysokość panelu Sygnałów i dwa przyciski Historii obok suwaka.
   Moduł niczego nie liczy i nie zmienia danych: teksty, progi i akcje zostają w app.js. */
(function (host) {
  "use strict";
  const ZRODLA = { neptun: "neptun", media: "media", rcb: "rcb", adsb: "adsb", pansa: "pazp", neighbours: "sasiedzi",
    spillover: "sasiedzi", ua_alert: "alarm-ua" };
  const OBIEKTY = new Set(["uav", "shahed", "jet", "fpv", "recon", "cruise", "ballistic", "kab", "mig31k", "unknown"]);
  let mapa = null;

  const znak = (nazwa) => `<span class="ne-ik ne-z-${nazwa}" aria-hidden="true"></span>`;
  const obrazek = (typ) => `<img class="ne-ik" src="${mapa.ikonaURL(typ)}" alt="" width="64" height="64">`;
  function ikonaObiektu(typ, jet) {
    const t = jet && (typ === "uav" || typ === "shahed") ? "jet" : typ === "missile" ? "cruise" : typ;
    return mapa && OBIEKTY.has(t) ? obrazek(t) : znak("neptun");
  }
  /* RCB i RSO idą jedną klasą źródła „rcb”; rozróżnia je rodzaj zdarzenia. */
  function ikonaSygnalu(s) {
    const d = s.details || {};
    if (s.source === "neptun" && d.type) return ikonaObiektu(d.type, /odrzutow|реактивн|jet/i.test(s.title || ""));
    if (s.source === "rcb" && /^rso_/.test(s.event_type || "")) return znak("rso");
    return znak(ZRODLA[s.source] || "info");
  }
  const ikonaMaszyny = (klasa) => (mapa ? obrazek(klasa) : znak("adsb"));
  const bezZegara = (html) => html.replace(/⏱️?\s?/g, "");

  /* Karta powiatu, rejonu, kraju i strefy: emoji z nagłówka zamienione na ikonę, a przycisk
     „rozwiń” tylko wtedy, gdy jest co rozwijać. */
  function karta(body) {
    const b = body.querySelector(".zone-head b"), card = document.getElementById("ac-card");
    if (b && !b.dataset.neIk) {
      const t = b.textContent, nazwa = /^📢/.test(t) ? "alarm-ua" : /^▦/.test(t) ? "pazp" : "miejsce";
      const el = document.createElement("span");
      b.textContent = t.replace(/^(?:📢|▦)\s*/, "");
      b.dataset.neIk = nazwa;
      el.className = "ne-ik ne-z-" + nazwa; el.setAttribute("aria-hidden", "true");
      b.closest(".zone-head").prepend(el);
    }
    card?.classList.remove("ne-miesci");
    dopasujGrupe();
    const bezMalej = !body.querySelector(".nm-mala");
    card?.classList.toggle("ne-karta", bezMalej);
    if (bezMalej && !card.classList.contains("big")) {
      dopasujGrupe();                                               // klasa wyżej zmieniła wysokość karty
      const p = body.querySelector(".nm-grupa:not(.ciasno) .nm-grupa-lista") || body;   // w karcie grupy przewija się sama lista
      card.classList.toggle("ne-miesci", p.scrollHeight <= p.clientHeight + 2);
    }
  }

  /* Karta grupy w małej przestrzeni (historia z wykresem): najpierw znika opis znaczków — wiersze i tak
     je pokazują — żeby lista została widoczna między nazwą a przyciskiem. Gdy i to za mało (mały ekran,
     duży tekst), karta schodzi nad samo menu i na czas oglądania grupy zasłania panel historii.
     W ostateczności przewija się cała treść, a „Przybliż i rozdziel” zostaje przyklejone u dołu. */
  function dopasujGrupe() {
    const g = document.querySelector("#ac-card .nm-grupa"), b = document.getElementById("ac-card-body");
    const karta = document.getElementById("ac-card"), zaMalo = () => b.scrollHeight > b.clientHeight + 2;
    karta?.classList.remove("nm-nisko");
    if (!g || !b) return;
    g.classList.remove("skrot", "ciasno");
    if (zaMalo()) g.classList.add("skrot");
    if (zaMalo()) { g.classList.remove("skrot"); karta.classList.add("nm-nisko"); }
    for (const k of ["skrot", "ciasno"]) if (zaMalo()) g.classList.add(k);
  }

  /* Sygnały otwierają się niżej, z mapą nad panelem (decyzja usera); strzałka i przeciągnięcie
     nagłówka rozwijają je na cały ekran. Wyboru nie zapisujemy — zawsze start z mapą. */
  function panelSygnalow(UI) {
    const panel = document.getElementById("panel"), head = document.getElementById("panel-head"), x = document.getElementById("panel-x");
    if (!panel || !head || !x || document.getElementById("ne-rozwin")) return;
    const b = document.createElement("button");
    b.id = "ne-rozwin"; b.type = "button";
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 15l7-7 7 7"/></svg>';
    const ustaw = (wysoki) => {
      panel.classList.toggle("ne-wysoki", wysoki);
      const opis = wysoki ? UI.t("Pokaż mapę nad panelem", "Show the map above the panel", "Показати мапу над панеллю")
        : UI.t("Rozwiń panel na cały ekran", "Expand the panel to full height", "Розгорнути панель на весь екран");
      b.title = opis; b.setAttribute("aria-label", opis); b.setAttribute("aria-expanded", String(wysoki));
      if (typeof host.dopasujMapeDoPanelu === "function") setTimeout(host.dopasujMapeDoPanelu, 300);
    };
    b.addEventListener("click", () => ustaw(!panel.classList.contains("ne-wysoki")));
    x.before(b);
    let y0 = null;
    head.addEventListener("pointerdown", (e) => { if (!e.target.closest("button")) { y0 = e.clientY; head.setPointerCapture?.(e.pointerId); } });
    head.addEventListener("pointerup", (e) => {
      if (y0 === null) return;
      const dy = e.clientY - y0; y0 = null;
      if (Math.abs(dy) > 28) ustaw(dy < 0);
    });
    head.addEventListener("pointercancel", () => { y0 = null; });
    // zamknięcie panelu wraca do układu z mapą
    new MutationObserver(() => { if (panel.classList.contains("collapsed") && panel.classList.contains("ne-wysoki")) ustaw(false); })
      .observe(panel, { attributes: true, attributeFilter: ["class"] });
    ustaw(false);
  }

  /* Historia: „−12 h” i „koniec” przy końcach suwaka, siedem pozostałych przycisków pod nim.
     Te same elementy w innym miejscu; kliknięcia obsługuje app.js przez #tb-controls,
     więc przeniesione przyciski przekazują je dalej. */
  function historia() {
    const rzad = document.querySelector("#timebar .tb-row"), kontrolki = document.getElementById("tb-controls");
    const start = kontrolki?.querySelector('[data-act="start"]'), koniec = kontrolki?.querySelector('[data-act="end"]');
    if (!rzad || !start || !koniec || rzad.querySelector(".ne-skraj")) return;
    for (const [wzor, gdzie] of [[start, "prepend"], [koniec, "append"]]) {
      const b = wzor.cloneNode(true);
      b.classList.add("ne-skraj"); b.removeAttribute("data-act");
      b.addEventListener("click", () => wzor.click());
      const odbij = () => {
        b.disabled = wzor.disabled; b.title = wzor.title; b.setAttribute("aria-label", wzor.getAttribute("aria-label") || wzor.title);
        b.querySelector("small").textContent = wzor.querySelector("small").textContent;
      };
      new MutationObserver(odbij).observe(wzor, { attributes: true, childList: true, subtree: true, characterData: true });
      odbij(); rzad[gdzie](b);
    }
  }

  function zainstaluj(UI, kontroler) {
    mapa = kontroler;
    panelSygnalow(UI);
    historia();
  }
  host.NoweEkrany = { zainstaluj, ikonaSygnalu, ikonaObiektu, ikonaMaszyny, bezZegara, karta, dopasujGrupe };
})(window);
