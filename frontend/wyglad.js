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
