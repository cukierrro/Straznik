"use strict";
/* Zapas na awarię NEPTUN-a (21.12.2026: 2 h 40 min bez danych, mapa stała w miejscu).
   Serwer dokłada wtedy pole `zapas_obiekty` z meldunkami ukraińskich kanałów monitoringu.

   Kanały podają zwykle CEL lotu („курсом на Млинів”), nie miejsce drona, dlatego:
     - ikona stoi na mapie tylko tam, gdzie kanał podał miejsce, i jest blada;
     - sam cel to turkusowy rejon i podpis „→ Młynów”, bez drona postawionego w celu;
     - bez miejscowości podświetlamy cały obwód.
   Żółty z zapasu liczy serwer (backend/app/zapas_punkty.py); czerwonego sam zapas nie daje nigdy.
   Warstwy powstają dopiero przy pierwszej awarii, więc na co dzień ten plik nic nie rysuje. */
window.Zapas = (() => {
  const KOLOR = "#77e4df";
  const RODZAJ = { uav: "uav", missile: "cruise", ballistic: "ballistic" };
  let rejony = new Map(), bylo = false, krycie = null, poId = new Map();

  const dane = () => (typeof histMode !== "undefined" && histMode) ? null : state?.zapas_obiekty || null;
  function obiekty(now = Date.now()) {
    const z = dane();
    return (z?.obiekty || []).filter((o) => o && o.id && Number.isFinite(o.t) && now - o.t * 1000 <= (Number(z.ttl_s) || 1200) * 1000);
  }
  const nazwa = (s) => (UI.lang === "uk" ? String(s || "") : UI.isEn ? translitEn(s) : translit(s));
  const typMapy = (o) => (o.jet ? "jet" : RODZAJ[o.typ] || "unknown");
  const rodzaj = (o) => (o.jet ? UI.t("Dron odrzutowy", "Jet drone", "Реактивний дрон")
    : o.typ === "uav" ? UI.t("Dron", "Drone", "Дрон")
    : o.typ === "missile" ? UI.t("Rakieta", "Missile", "Ракета")
    : o.typ === "ballistic" ? UI.t("Rakieta balistyczna", "Ballistic missile", "Балістична ракета")
    : UI.t("Obiekt", "Object", "Об'єкт"));
  const ile = (o) => (Number(o.liczba) > 1 ? ` ×${Math.round(Number(o.liczba))}` : "");
  const punkt = (p) => (p && Number.isFinite(p.lat) && Number.isFinite(p.lon) ? [p.lon, p.lat] : null);
  function kat(a, b) {                                // kierunek z miejsca do celu, w stopniach
    const r = Math.PI / 180, dl = (b[0] - a[0]) * r, f1 = a[1] * r, f2 = b[1] * r;
    return (Math.atan2(Math.sin(dl) * Math.cos(f2), Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl)) / r + 360) % 360;
  }

  function warstwy() {
    if (map.getSource("zapas")) return true;
    if (!map.getSource("rejony") || !map.getLayer("threats-glow")) return false;
    const jest = ["boolean", ["feature-state", "zapas"], false];
    map.addLayer({ id: "zapas-rejon", type: "fill", source: "rejony",
      paint: { "fill-color": KOLOR, "fill-antialias": false, "fill-opacity": ["case", jest, 0.16, 0] } }, "threats-glow");
    map.addLayer({ id: "zapas-rejon-linia", type: "line", source: "rejony",
      paint: { "line-color": KOLOR, "line-width": 1.6, "line-dasharray": [3, 2], "line-opacity": ["case", jest, 0.95, 0] } }, "threats-glow");
    map.addSource("zapas", { type: "geojson", data: emptyFC() });
    map.addLayer({ id: "zapas-kurs", type: "line", source: "zapas", filter: ["==", ["geometry-type"], "LineString"],
      paint: { "line-color": KOLOR, "line-width": 1.6, "line-dasharray": [2, 2], "line-opacity": 0.8 } }, "threats-glow");
    map.addLayer({ id: "zapas-ikony", type: "symbol", source: "zapas", filter: ["has", "ikona"],
      layout: { "icon-image": ["get", "ikona"], "icon-rotate": ["get", "kat"], "icon-rotation-alignment": "map",
        "icon-pitch-alignment": "viewport", "icon-allow-overlap": true, "icon-ignore-placement": true,
        "icon-size": nowaMapa ? nowaMapa.ukladSladu["icon-size"] : 0.5 },
      paint: { "icon-opacity": nowaMapa ? 1 : 0.5 } }, "threats-glow");
    map.addLayer({ id: "zapas-cel", type: "symbol", source: "zapas", filter: ["has", "opis"], minzoom: 4.4,
      layout: { "text-field": ["get", "opis"], "text-font": ["Noto Sans Regular"], "text-size": 13, "text-max-width": 12,
        "text-anchor": "center" },
      paint: { "text-color": "#d9fffb", "text-halo-color": "#081321", "text-halo-width": 2 } }, "threats-glow");
    /* 30.12.2026 (user: przy pierwszej prawdziwej awarii szarych ikon z zapasu nie dało się dotknąć): ikona otwiera
       kartę tego meldunku — skąd jest, jak przybliżony i że sam nigdy nie daje czerwonego. */
    map.on("click", "zapas-ikony", (e) => {
      const o = poId.get(e.features?.[0]?.properties?.zid);
      if (o) kartaObiektu(o);
    });
    map.on("mouseenter", "zapas-ikony", () => { map.getCanvas().style.cursor = "pointer"; });
    map.on("mouseleave", "zapas-ikony", () => { map.getCanvas().style.cursor = ""; });
    map.on("click", "zapas-rejon", (e) => {
      const nad = ["threats", "threats-glow", "slady", "adsb", "zapas-ikony"].filter((l) => map.getLayer(l));
      if (map.queryRenderedFeatures(e.point, { layers: nad }).length) return;
      const k = e.features?.[0]?.properties?.k;
      if (k && rejony.has(k)) karta(rejony.get(k), k);
    });
    return true;
  }

  /* Obiekty NEPTUN-a stoją od początku awarii w miejscu — bledną, żeby nie mieszały się z zapasem. */
  function przygasStare(tak) {
    if (tak === !!krycie) return;
    if (tak) {
      krycie = ["threats", "nm-grot-threats", "nm-plak-threats"].filter((id) => map.getLayer(id)).map((id) => [id, map.getPaintProperty(id, "icon-opacity") ?? 1]);
      for (const [id] of krycie) map.setPaintProperty(id, "icon-opacity", 0.3);
    } else {
      for (const [id, k] of krycie) map.setPaintProperty(id, "icon-opacity", k);
      krycie = null;
    }
  }

  function odswiez() {
    if (typeof mapReady === "undefined" || !mapReady) return;
    przygasStare(!!dane());
    const l = obiekty();
    if (!l.length && !bylo) return;                   // zwykły dzień: nic nie tworzymy
    if (!warstwy()) return;
    bylo = true;
    if (l.length) wczytajGeoUA("rejony");
    const next = new Map(), dodaj = (k, o) => { if (!next.has(k)) next.set(k, []); next.get(k).push(o); }, cechy = [], cele = new Map();
    poId = new Map(l.map((o) => [String(o.id), o]));
    for (const o of l) {
      const m = o.pokaz === "miejsce" ? punkt(o.miejsce) : null, c = punkt(o.cel);
      if (c && o.cel.rejon) dodaj(o.cel.rejon, o);
      else if (!m) for (const k of raionsByOblast[oblastShort(o.obwod_cel || o.obwod)] || []) dodaj(k, o);
      if (m) {
        const p = { type: typMapy(o), hdg_unknown: !c && o.kurs == null };
        cechy.push({ type: "Feature", geometry: { type: "Point", coordinates: m },
          properties: { zid: String(o.id), kat: c ? kat(m, c) : o.kurs ?? 0, ikona: nowaMapa ? nowaMapa.obrazSladu(map, p) : `dart-${p.type}-unk`, ...(nowaMapa ? { sk: nowaMapa.skalaIkon() } : {}) } });
        if (c) cechy.push({ type: "Feature", geometry: { type: "LineString", coordinates: [m, c] }, properties: {} });
      }
      if (c) {
        const klucz = o.cel.nazwa;
        if (!cele.has(klucz)) cele.set(klucz, { c, n: 0 });
        cele.get(klucz).n += Math.max(1, Math.round(Number(o.liczba) || 1));
      }
    }
    for (const [n, { c, n: razem }] of cele)
      cechy.push({ type: "Feature", geometry: { type: "Point", coordinates: c }, properties: { opis: `→ ${nazwa(n)}${razem > 1 ? ` ×${razem}` : ""}` } });
    for (const k of new Set([...rejony.keys(), ...next.keys()]))
      if (rejony.has(k) !== next.has(k)) map.setFeatureState({ source: "rejony", id: k }, { zapas: next.has(k) });
    rejony = next;
    map.getSource("zapas").setData({ type: "FeatureCollection", features: cechy });
  }

  function opisObiektu(o) {
    const g = new Date(o.t * 1000).toLocaleTimeString(UI.t("pl-PL", "en-GB", "uk-UA"), { hour: "2-digit", minute: "2-digit" });
    const m = o.pokaz === "miejsce" && o.miejsce, c = o.cel;
    const co = [
      m ? UI.t(`przy: <b>${esc(nazwa(m.nazwa))}</b> (±${Math.round(m.niepewnosc_km)} km)`, `near <b>${esc(nazwa(m.nazwa))}</b> (±${Math.round(m.niepewnosc_km)} km)`, `біля: <b>${esc(nazwa(m.nazwa))}</b> (±${Math.round(m.niepewnosc_km)} км)`) : "",
      c ? UI.t(`leci w stronę: <b>${esc(nazwa(c.nazwa))}</b>`, `heading towards <b>${esc(nazwa(c.nazwa))}</b>`, `летить у бік: <b>${esc(nazwa(c.nazwa))}</b>`) : "",
      !m ? esc(oblastPL(o.obwod)) : "",
    ].filter(Boolean).join(" · ");
    return `<div style="margin:6px 0"><b>${esc(rodzaj(o))}${ile(o)}</b> — ${co}<br><small style="color:#9aa6be">${
      UI.t("meldunek", "report", "повідомлення")} ${g} · ${esc((o.zrodla || []).map((k) => "t.me/" + k).join(", "))}</small></div>`;
  }
  function karta(l, k) {
    markSelected(null, null);
    showCard(`
      <div class="zone-head"><b style="color:${KOLOR}">${UI.t("Kierunki lotu z kanałów ukraińskich", "Flight directions from Ukrainian channels", "Напрямки польоту з українських каналів")}</b>
        <span style="color:#8fa3c4"><span class="kropka">· </span>${UI.t("zapas na czas awarii NEPTUN-a", "backup during the NEPTUN outage", "резерв на час збою NEPTUN")}</span></div>
      ${l.slice(0, 12).map(opisObiektu).join("")}
      ${raionAlertInfo.has(k) ? `<div>${UI.t("W tym rejonie trwał też alarm powietrzny.", "An air-raid alert was also in progress in this district.", "У цьому районі також тривала повітряна тривога.")}</div>` : ""}
      <span style="color:#9aa6be">${UI.t("Kanały podają zwykle cel lotu, a nie położenie drona, więc podświetlony jest rejon celu. To dane przybliżone: mogą dać żółty ostrzegawczy, ale same nigdy nie dają czerwonego.",
        "The channels usually give the target of the flight, not the drone's position, so the target district is highlighted. This is approximate: it can raise a yellow warning but never red on its own.",
        "Канали зазвичай подають ціль польоту, а не місце дрона, тому підсвічено район цілі. Це приблизні дані: вони можуть дати жовте попередження, але самі ніколи не дають червоного.")}</span>`);
  }

  function kartaObiektu(o) {
    markSelected(null, null);
    showCard(`
      <div class="zone-head"><b style="color:${KOLOR}">${esc(rodzaj(o))}${ile(o)}</b>
        <span style="color:#8fa3c4"><span class="kropka">· </span>${UI.t("z zapasu — kanały ukraińskie", "from the backup — Ukrainian channels", "з резерву — українські канали")}</span></div>
      ${opisObiektu(o)}
      <span style="color:#9aa6be">${UI.t("NEPTUN chwilowo nie odpowiada, więc Strażnik pokazuje meldunki z ukraińskich kanałów monitoringu. Położenie jest przybliżone do miejscowości z meldunku, a ikona jest blada, bo nie wiadomo, gdzie obiekt jest teraz. Taki meldunek może dać żółty ostrzegawczy w lubelskim i podkarpackim, ale sam nigdy nie daje czerwonego.",
        "NEPTUN is temporarily not responding, so Strażnik shows reports from Ukrainian monitoring channels. The position is approximate, at the town named in the report, and the icon is faded because it is not known where the object is now. Such a report can raise a yellow warning in Lubelskie and Podkarpackie, but never red on its own.",
        "NEPTUN тимчасово не відповідає, тому Strażnik показує повідомлення українських каналів моніторингу. Положення приблизне — населений пункт із повідомлення, а значок блідий, бо невідомо, де об'єкт зараз. Таке повідомлення може дати жовте попередження в Люблінському й Підкарпатському, але само ніколи не дає червоного.")}</span>`);
  }

  /* Dopisek do paska „NEPTUN nie odpowiada od …” albo "" — wtedy pasek zostaje bez zmian. */
  function pasek(od) {
    const z = dane(), al = (typeof histMode === "undefined" || !histMode) && !!state?.neptun?.alerts_zapas;
    if (!od || (!z && !al)) return "";
    if (al && !(z?.ok && obiekty().length)) return UI.t(`NEPTUN nie odpowiada od ${od}. Alarmy w Ukrainie są z zapasu; drony na mapie mogą być nieaktualne`,
      `NEPTUN not responding since ${od}. Alerts in Ukraine come from the backup; drones on the map may be out of date`,
      `NEPTUN не відповідає з ${od}. Тривоги в Україні — з резерву; дрони на мапі можуть бути застарілими`);
    if (al) return UI.t(`NEPTUN nie odpowiada od ${od}. Z zapasu: alarmy w Ukrainie i przybliżone kierunki lotu (turkusowe) na jej zachodzie`,
      `NEPTUN not responding since ${od}. From the backup: alerts in Ukraine and approximate flight directions (turquoise) in its west`,
      `NEPTUN не відповідає з ${od}. З резерву: тривоги в Україні та приблизні напрямки польоту (бірюзові) на заході`);
    if (!z.ok) return UI.t(`NEPTUN nie odpowiada od ${od}, a zapas też nie ma danych — pusta mapa nie znaczy, że jest spokojnie`,
      `NEPTUN not responding since ${od} and the backup has no data either — an empty map does not mean it is calm`,
      `NEPTUN не відповідає з ${od}, і резерв теж не має даних — порожня мапа не означає, що спокійно`);
    const n = obiekty().length;
    return n
      ? UI.t(`NEPTUN nie odpowiada od ${od}. Zapas z kanałów ukraińskich: przybliżone kierunki lotu (turkusowe), tylko zachodnia Ukraina`,
        `NEPTUN not responding since ${od}. Backup from Ukrainian channels: approximate flight directions (turquoise), western Ukraine only`,
        `NEPTUN не відповідає з ${od}. Резерв з українських каналів: приблизні напрямки польоту (бірюзові), лише захід України`)
      : UI.t(`NEPTUN nie odpowiada od ${od}. Zapas z kanałów ukraińskich działa i nie ma teraz meldunków z zachodniej Ukrainy`,
        `NEPTUN not responding since ${od}. The backup from Ukrainian channels is working and has no reports from western Ukraine now`,
        `NEPTUN не відповідає з ${od}. Резерв з українських каналів працює й зараз не має повідомлень із заходу України`);
  }
  return { odswiez, pasek, ma: (k) => rejony.has(k), obiekty };
})();
