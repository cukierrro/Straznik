/* Wygląd aplikacji: „nowy” (od 1.8.22) albo „klasyczny” (jak do 1.8.21) — 21.12.2026, prośba wielu
   czytelników. Wczytywany synchronicznie zaraz po <body>, żeby klasyczny nie mignął nowym wyglądem.
   Wybór: Menu → „Klasyczny wygląd”. Adres ?mapa=stara / ?mapa=nowa działa jednorazowo i niczego nie zapisuje.
   Alarmy, punkty i dane są w obu takie same — zmienia się tylko rysowanie. */
(function () {
  var wybor = null;
  try {
    var q = new URLSearchParams(location.search).get("mapa");
    wybor = q === "stara" ? "klasyczny" : q === "nowa" ? "nowy" : localStorage.getItem("straznik_wyglad");
  } catch (e) {}
  window.STRAZNIK_WYGLAD = wybor === "klasyczny" ? "klasyczny" : "nowy";
  if (window.STRAZNIK_WYGLAD === "klasyczny") document.body.classList.remove("nowa-mapa");
})();

/* Tryb dla daltonistów (1.8.24): Ustawienia → Mapa albo okno „Ikony obiektów”. Działa w OBU wyglądach.
   Kolory dobrane symulacją protanopii, deuteranopii i tritanopii (macierze Machado 2009): najmniejsza
   różnica między poziomami spokojny / żółty / czerwony wzrosła z ΔE 37 do 53–57. Czerwony jest ciemny,
   żółty jasny — poziomy różnią się jasnością, nie samą barwą. Banery i diody mają też kształty
   (koło / trójkąt / kwadrat). Wczytywane synchronicznie, przed rysowaniem mapy. */
(function () {
  var wl = false;
  try { wl = localStorage.getItem("straznik_daltonizm") === "1"; } catch (e) {}
  window.STRAZNIK_DALTONIZM = wl;
  window.KOLORY_DALT = wl ? {
    brylaCzerwona: "#A0300C", brylaZolta: "#F0CC1E",        // nowy wygląd (pełne bryły)
    czerwony: "#B23000", zolty: "#FFE81A",                  // klasyczny: bryły i wypełnienia
    rejonCzerwony: "#C23B12", rejonZolty: "#FFE14D",        // alarmy w Ukrainie
    alarm: "#E0561B", obwod: "#CC79A7",                     // sąsiedzi, puls, obce maszyny; obwody z punktami
    grotPunkty: "#E0561B", grotNiepewny: "#FFE14D", grotSwiezy: "#56B4E9", grotHistoria: "#CC79A7",
    plakietkaPunkty: "#C9440F",
    typy: { uav: "#E69F00", shahed: "#D55E00", missile: "#56B4E9", cruise: "#56B4E9", ballistic: "#CC79A7",
      kab: "#F0E442", mig31k: "#009E73" },
  } : null;
  if (wl) document.documentElement.classList.add("daltonizm");
})();
