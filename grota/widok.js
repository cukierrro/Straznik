/* GROTA jako moduł Strażnika — jedyny punkt wejścia (kontrakt: grota/README.md).

   Strażnik wstawia <script src="grota/widok.js"> dopiero przy pierwszym wejściu i woła:
     window.Grota.otworz()   — pokazuje moduł; przy pierwszym razie dociąga resztę plików;
                               otworz({ zakladka: "teraz" }) otwiera od razu ekran TERAZ (wejście z alarmu); bez zakładki zawsze Mapa,
     window.Grota.przygotuj() — wczytuje moduł i punkty w tle, bez pokazywania i bez mapy (przy alarmie,
                               żeby „Gdzie się schronić” otwierało się od razu); można wołać wiele razy,
                               nigdy nie rzuca — zwraca Promise<boolean>: true, gdy punkty są gotowe,
     window.Grota.ukryj()    — chowa moduł i zdejmuje jego mapę (punkty i stan zostają w pamięci),
     window.Grota.widoczny   — czy moduł jest teraz na ekranie,
     window.Grota.wstecz()   — jeden krok „wstecz” wewnątrz Groty; false, gdy nie ma już czego cofać
                               (wtedy Strażnik chowa moduł).
   Plik powstaje w repo Groty (modul/widok.js) i trafia do Strażnika przez tools/eksport_modulu.cjs. */
(function () {
  "use strict";
  if (window.Grota) return;

  const BAZA = "grota/";
  const WERSJA = "511c29ad7c";                 // podmieniane przy eksporcie — świeże pliki po aktualizacji aplikacji
  const SKRYPTY = ["jezyk.js", "jezyk-en.js", "jezyk-uk.js", "ikony.js", "poradnik.js", "grota-core.js", "trasa-lokalna.js", "vendor/fflate.min.js", "offline.js", "grota.js"];

  // Szkielet widoku — ten sam układ co samodzielna Grota, plus powrót do Strażnika w nagłówku.
  const SZABLON = `
<div id="grota" class="w-strazniku">
  <header class="g-top">
    <button type="button" class="g-powrot" data-grota="powrot" aria-label="Wróć do Strażnika">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg><span>Wróć do Strażnika</span></button>
    <div class="g-brand"><span class="g-logo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg></span><div><b>GROTA</b><small>gdzie się schronić</small></div></div>
  </header>
  <div class="g-body">
    <div class="map-wrap">
      <div id="g-map"></div>
      <div id="rec-bar" class="rec-bar" hidden aria-live="polite"></div>
      <div id="map-offline" class="map-offline" hidden role="status"></div>
      <div id="map-load" class="map-load" role="status">Wczytuję punkty schronienia…</div>
      <button id="btn-theme" class="map-btn theme" title="Jasna / ciemna mapa" aria-label="Jasna albo ciemna mapa" data-icon="moon"></button>
      <button id="btn-locate" class="map-btn" title="Moja pozycja" aria-label="Moja pozycja" data-icon="locate-fixed"></button>
    </div>
    <aside id="g-panel"></aside>
  </div>
  <p id="g-live" class="tylko-czytnik" role="status" aria-live="polite"></p>
  <nav class="g-bottom" aria-label="Sekcje">
    <button data-tab="mapa" class="on" data-icon="map">Mapa</button>
    <button data-tab="miejsca" data-icon="map-pin-house">Miejsca</button>
    <button data-tab="teraz" class="danger" data-icon="shield-alert">TERAZ</button>
    <button data-tab="przygotuj" data-icon="backpack">Przygotuj</button>
    <button data-tab="zasady" data-icon="book-open">Zasady</button>
  </nav>
</div>`;

  let wczytywanie = null, widoczny = false, chceOtwarte = false;
  const pojemnik = () => document.getElementById("grota-widok");

  /* Grota używa składni, której nie zna WebView starszy niż Chrome 80 (m.in. `?.`). Na takim telefonie
     lepiej jasno powiedzieć, co się dzieje, niż pokazać pusty ekran. */
  function webviewWystarczy() {
    /* Wynik testu z silnik.js Strażnika (1.8.04) — bez eval, którego CSP nie wpuszcza.
       Poza Strażnikiem flagi nie ma; wtedy nie blokujemy. */
    return window.STRAZNIK_SILNIK_NOWY !== false;
  }

  function skrypt(src) {
    return new Promise(function (ok, zle) {
      const s = document.createElement("script");
      s.src = src + "?v=" + WERSJA;
      s.async = false;
      s.onload = ok;
      s.onerror = function () { zle(new Error("nie wczytał się " + src)); };
      document.head.appendChild(s);
    });
  }

  function styl(href) {
    if (document.querySelector('link[data-grota-styl]')) return;
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = href + "?v=" + WERSJA; l.setAttribute("data-grota-styl", "");
    document.head.appendChild(l);
  }

  function wczytaj() {
    if (!wczytywanie) {
      wczytywanie = (async function () {
        const p = pojemnik();
        if (!p) throw new Error("brak pojemnika #grota-widok");
        if (!window.maplibregl) throw new Error("brak MapLibre na stronie");
        window.GROTA_BAZA = BAZA;
        window.GROTA_MODUL = true;
        styl(BAZA + "grota.css");
        p.innerHTML = SZABLON;
        p.addEventListener("click", function (e) {
          if (e.target.closest('[data-grota="powrot"]')) window.Grota.ukryj();
        });
        for (const s of SKRYPTY) await skrypt(BAZA + s);
        if (!window.GrotaModul) throw new Error("grota.js nie wystawił GrotaModul");
      })().catch(function (e) { wczytywanie = null; throw e; });
    }
    return wczytywanie;
  }

  window.Grota = {
    async otworz(opcje) {
      const p = pojemnik();
      if (!p) throw new Error("brak pojemnika #grota-widok");
      chceOtwarte = true;
      if (!webviewWystarczy()) {
        // Na iPhonie przeglądarka systemowa idzie razem z iOS — tam jedyną drogą jest aktualizacja systemu.
        const ios = (function () { try { return window.Capacitor && window.Capacitor.getPlatform && window.Capacitor.getPlatform() === "ios"; } catch (e) { return false; } })();
        p.innerHTML = '<div class="grota-za-stary">'
          + (ios
            ? "<p><b>Wyszukiwanie schronień wymaga nowszej wersji iOS.</b></p>"
              + "<p>Zaktualizuj system (Ustawienia → Ogólne → Uaktualnienia) i otwórz Grotę jeszcze raz. Alarmy Strażnika działają bez zmian.</p>"
            : "<p><b>Wyszukiwanie schronień wymaga nowszej wersji przeglądarki systemowej (Android System WebView).</b></p>"
              + "<p>Zaktualizuj ją w Sklepie Play i otwórz Grotę jeszcze raz. Alarmy Strażnika działają bez zmian.</p>")
          + '<button type="button" data-grota="powrot">Wróć do Strażnika</button></div>';
        p.onclick = function (e) { if (e.target.closest('[data-grota="powrot"]')) window.Grota.ukryj(); };
        p.hidden = false; widoczny = true;
        return;
      }
      // pokazujemy od razu — pierwsze wczytanie trwa chwilę, a mapa MapLibre potrzebuje widocznego pojemnika
      p.hidden = false; widoczny = true;
      await wczytaj();
      if (!chceOtwarte) { p.hidden = true; widoczny = false; return; }   // w międzyczasie ktoś zamknął
      window.GrotaModul.pokaz(opcje);
    },
    async przygotuj() {
      try {
        if (!pojemnik() || !webviewWystarczy()) return false;
        await wczytaj();
        return await window.GrotaModul.przygotuj();
      } catch (e) {
        return false;
      }
    },
    ukryj() {
      chceOtwarte = false;
      const p = pojemnik();
      if (p) p.hidden = true;
      if (!widoczny) return;
      widoczny = false;
      if (window.GrotaModul) window.GrotaModul.schowaj();
    },
    get widoczny() { return widoczny; },
    wstecz() {
      if (!widoczny || !window.GrotaModul) return false;
      return window.GrotaModul.wstecz();
    },
  };
})();
