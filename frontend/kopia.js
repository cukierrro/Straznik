/* Kopia ustawień w pliku (1.8.27, zgłoszenie z FB: 8 miejsc, czerwony tylko wibracją,
   strach przed utratą przy zmianie telefonu). Bez kont i bez serwera: plik JSON powstaje
   na urządzeniu i tylko użytkownik decyduje, gdzie go zachowa.

   Ten moduł to sama logika — bez DOM, bez wtyczek — żeby dało się ją sprawdzić w Node
   (scripts/test_kopia_ustawien.cjs). Przyciski, zapis pliku i wywołania warstwy natywnej
   są w app.js (sekcja „kopia ustawień”).

   Zasady:
   - JAWNA lista kluczy (USTAWIENIA). Żadnego zrzutu całego localStorage: stan techniczny
     (eng_*, notice_seen_*, znaczniki czasu, adres serwera, tor tematów od serwera,
     wyłącznik GROTY z serwera) zostaje na urządzeniu.
   - Plik z zewnątrz to dane obce: limit rozmiaru, JSON w try/catch, sprawdzenie formatu
     i wersji, obcy klucz = odrzucenie CAŁEGO pliku (nie po cichu pominięty), miejsca przez
     te same reguły co w places.js, co najwyżej 8.
   - Import NIE wyłącza alarmów: przełącznik „Alarmy na tym telefonie” nie jest w pliku.
     Przywrócona kopia nie może po cichu zostawić telefonu bez alarmów. */
(function (root) {
  'use strict';
  const FORMAT = 'straznik-kopia-ustawien';
  const WERSJA = 1;
  const MAKS_BAJTOW = 2 * 1024 * 1024;
  const MAKS_MIEJSC = 8;

  const jedenZ = (...dozwolone) => (v) => (dozwolone.includes(v) ? v : undefined);
  const ID_PALETY = /^(0[1-9]|10)-[a-z-]{2,30}$/;
  /* Zestaw ikon i paleta (ikony-zestawy.js zapisuje JSON). Te same reguły co popraw() tam. */
  function ikony(v) {
    let o;
    try { o = typeof v === 'string' ? JSON.parse(v) : null; } catch { return undefined; }
    if (!o || typeof o !== 'object' || Array.isArray(o)) return undefined;
    const w = {};
    if (o.zestaw !== undefined) {
      if (o.zestaw !== 'obecny' && !(typeof o.zestaw === 'string' && /^(0[1-9]|10)$/.test(o.zestaw))) return undefined;
      w.zestaw = o.zestaw;
    }
    for (const k of ['paleta', 'paletaObecnych']) {
      if (o[k] === undefined) continue;
      if (!(typeof o[k] === 'string' && (ID_PALETY.test(o[k]) || (k === 'paletaObecnych' && o[k] === 'oryginalne')))) return undefined;
      w[k] = o[k];
    }
    for (const k of Object.keys(o)) if (!['zestaw', 'paleta', 'paletaObecnych'].includes(k)) return undefined;
    return JSON.stringify(w);
  }

  /* Klucz localStorage → walidator wartości (zwraca poprawny tekst albo undefined = błąd).
     null w pliku znaczy „ustawienie domyślne” (klucz usuwany). */
  const USTAWIENIA = {
    straznik_lang: jedenZ('pl', 'en', 'uk'),
    straznik_skala_tekstu: jedenZ('0.87', '1', '1.15', '1.3'),
    straznik_daltonizm: jedenZ('1'),
    straznik_wyglad: jedenZ('nowy', 'klasyczny'),
    straznik_ikony: ikony,
    straznik_mapa_podzial: jedenZ('woj', 'pow'),
    straznik_widok: jedenZ('2d', '3d'),
    straznik_zones: jedenZ('0', '1'),
    straznik_okregi: jedenZ('granica', 'wszystkie', 'off'),
    straznik_trail_neptun: jedenZ('off', 'trail', 'course'),
    straznik_trail_adsb: jedenZ('off', 'trail', 'course'),
    straznik_legenda_uklad: jedenZ('karty', 'lista'),
    straznik_grupy_nm: jedenZ('0', '1'),
    straznik_card_big: jedenZ('0', '1'),
    straznik_kafelki_schowane: jedenZ('0', '1'),
    straznik_narzedzia_nm: jedenZ('0', '1'),
  };
  /* Świadomie POZA plikiem — dla przeglądu i testu (nie jest używana przy imporcie:
     wszystko spoza USTAWIENIA i tak jest odrzucane). */
  const POMIJANE = {
    straznik_places_v1: 'osobna część „miejsca” (walidacja places.js)',
    straznik_voiv: 'liczone z miejsc (Places.save)',
    straznik_czerwony_tryb: 'część „alarmy” (prawdę trzyma warstwa natywna)',
    straznik_czerwony_cisza: 'część „alarmy”',
    straznik_zolty_poziom: 'część „alarmy”',
    straznik_godziny_ciszy: 'część „alarmy”',
    straznik_syrena_poziom: 'część „alarmy”',
    straznik_alerts_off: 'import nie może wyłączyć alarmów',
    straznik_notif_on: 'zależy od zgody przeglądarki na tym urządzeniu',
    straznik_tematy: 'tor tematów wskazuje serwer',
    straznik_grota_off: 'wyłącznik z serwera',
    straznik_api: 'adres serwera — zaawansowane, nie przenosimy',
    straznik_lekki: 'zależy od urządzenia (telewizor, słaby telefon)',
    straznik_panel_strona: 'stan widoku',
    straznik_wykres12: 'stan widoku',
    straznik_watch_events: 'dziennik zdarzeń',
    straznik_upd_check: 'stan techniczny', straznik_onboarded: 'stan techniczny',
    straznik_voiv_asked: 'stan techniczny', straznik_bg_offered: 'stan techniczny',
    straznik_bgwarn_hidden: 'stan techniczny', straznik_fs_checked_version: 'stan techniczny',
    straznik_wersja_apki: 'stan techniczny', straznik_skrot_ukryty: 'stan techniczny',
  };

  const TRYBY_CZERWONEGO = ['syrena', 'wibracja', 'zwykle'];
  const POZIOMY_ZOLTEGO = ['normal', 'quiet', 'silent'];
  const minuta = (m) => Number.isInteger(m) && m >= 0 && m < 1440;

  /* ── GROTA ─────────────────────────────────────────────────────────────────
     Klucze z grota/grota.js (PLACES_KEY, PREP_KEY, CEL_KEY, MODE_KEY, THEME_KEY)
     i grota/jezyk.js (grota_lang). Filtry widoku, paczki map offline i informacje
     „już widziane” zostają na urządzeniu. */
  const GROTA_KLUCZE = { miejsca: 'grota_miejsca', przygotuj: 'grota_przygotuj', cel: 'grota_cel',
    srodek: 'grota_srodek', mapa: 'grota_mapa', jezyk: 'grota_lang' };
  const GROTA_RODZAJE = ['dom', 'praca', 'szkola', 'przedszkole', 'bliscy', 'dzialka', 'inne'];
  const GROTA_TRYBY = ['walking', 'bicycling', 'driving', 'twowheeler', 'transit'];
  const GROTA_MAKS_MIEJSC = 50, GROTA_MAKS_PUNKTOW = 20000;
  const ID = /^[A-Za-z0-9_.:\/-]{1,80}$/;
  const tekst = (v, max) => typeof v === 'string' && v.length <= max;
  const wsp = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;

  function grotaTrasa(t) {
    if (!t || typeof t !== 'object' || !Array.isArray(t.coords) || t.coords.length > GROTA_MAKS_PUNKTOW) return null;
    const coords = [];
    for (const p of t.coords) {
      if (!Array.isArray(p) || p.length !== 2 || !wsp(p[1], p[0])) return null;
      coords.push([+p[0], +p[1]]);
    }
    const w = { coords };
    for (const k of ['distM', 'durSec']) if (t[k] !== undefined) { if (!Number.isFinite(t[k]) || t[k] < 0) return null; w[k] = t[k]; }
    if (t.mode !== undefined) { if (!GROTA_TRYBY.includes(t.mode)) return null; w.mode = t.mode; }
    if (t.date !== undefined) { if (!tekst(t.date, 40)) return null; w.date = t.date; }
    return w;
  }
  /* Miejsce GROTY: tylko znane pola, każde sprawdzone; błędne miejsce = odrzucenie pliku. */
  function grotaMiejsce(pl, zTrasami) {
    if (!pl || typeof pl !== 'object' || Array.isArray(pl)) return null;
    if (!(typeof pl.id === 'string' && ID.test(pl.id)) || !wsp(pl.lat, pl.lon)) return null;
    if (!tekst(pl.name, 200)) return null;
    const w = { id: pl.id, name: pl.name, lat: +pl.lat, lon: +pl.lon,
      kind: GROTA_RODZAJE.includes(pl.kind) ? pl.kind : 'inne',
      mode: GROTA_TRYBY.includes(pl.mode) ? pl.mode : 'walking',
      spot: '', spotChecked: pl.spotChecked === true, shelters: [] };
    if (pl.spot !== undefined) { if (!tekst(pl.spot, 2000)) return null; w.spot = pl.spot; }
    if (pl.addr !== undefined) { if (!tekst(pl.addr, 500)) return null; w.addr = pl.addr; }
    for (const k of ['approx', 'zGps']) if (pl[k] !== undefined) w[k] = pl[k] === true;
    if (pl.shelters !== undefined) {
      if (!Array.isArray(pl.shelters) || pl.shelters.length > 50 || !pl.shelters.every((s) => typeof s === 'string' && ID.test(s))) return null;
      w.shelters = [...pl.shelters];
    }
    if (pl.access !== undefined) {
      if (!pl.access || typeof pl.access !== 'object' || Array.isArray(pl.access)) return null;
      const a = {};
      for (const [k, v] of Object.entries(pl.access)) { if (!ID.test(k) || !tekst(v, 4000)) return null; a[k] = v; }
      w.access = a;
    }
    if (pl.routes !== undefined && zTrasami) {
      if (!pl.routes || typeof pl.routes !== 'object' || Array.isArray(pl.routes)) return null;
      const r = {};
      for (const [k, v] of Object.entries(pl.routes)) { const t = grotaTrasa(v); if (!ID.test(k) || !t) return null; r[k] = t; }
      w.routes = r;
    }
    return w;
  }
  function grotaPrzygotuj(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const w = {};
    for (const [k, b] of Object.entries(v)) {
      if (!/^[a-z0-9_-]{1,40}:\d{1,3}$/i.test(k) || typeof b !== 'boolean') return null;
      if (b) w[k] = true;
    }
    return w;
  }
  function grotaCel(v) {
    if (v === null) return null;
    if (!v || typeof v !== 'object' || !wsp(v.lat, v.lon)) return undefined;
    const w = { lat: +v.lat, lon: +v.lon };
    if (v.label !== undefined) { if (!tekst(v.label, 500)) return undefined; w.label = v.label; }
    return w;
  }
  const czytajJSON = (storage, k) => { try { const s = storage.getItem(k); return s ? JSON.parse(s) : null; } catch { return null; } };

  /* ── eksport ─────────────────────────────────────────────────────────────── */
  /* alarmy: { czerwonyTryb, zoltyPoziom, syrenaPoziom, latarka, pelnaGlosnosc, cisza:{on,od,do,czerwony} }
     — app.js podaje je z warstwy natywnej (w aplikacji) albo z kopii w localStorage (strona). */
  function zbuduj(storage, { alarmy = null, grota = false, trasy = true, zrodlo = 'www', teraz = new Date() } = {}) {
    const P = root.StraznikPlaces;
    const miejsca = P ? P.load(storage) : [];
    const ustawienia = {};
    for (const k of Object.keys(USTAWIENIA)) {
      let v = null;
      try { v = storage.getItem(k); } catch {}
      ustawienia[k] = v !== null && USTAWIENIA[k](v) !== undefined ? USTAWIENIA[k](v) : null;
    }
    const plik = { format: FORMAT, wersja: WERSJA, utworzono: teraz.toISOString(), zrodlo,
      miejsca, ustawienia };
    const a = alarmyPoprawne(alarmy);
    if (a && Object.keys(a).length) plik.alarmy = a;
    if (grota) {
      const g = { trasy: !!trasy };
      const m = czytajJSON(storage, GROTA_KLUCZE.miejsca);
      g.miejsca = Array.isArray(m) ? m.map((pl) => grotaMiejsce(pl, trasy)).filter(Boolean) : [];
      const p = grotaPrzygotuj(czytajJSON(storage, GROTA_KLUCZE.przygotuj));
      if (p && Object.keys(p).length) g.przygotuj = p;
      const c = grotaCel(czytajJSON(storage, GROTA_KLUCZE.cel));
      if (c) g.cel = c;
      const s = czytajJSON(storage, GROTA_KLUCZE.srodek);
      if (GROTA_TRYBY.includes(s)) g.srodek = s;
      const t = czytajJSON(storage, GROTA_KLUCZE.mapa);
      if (t === 'jasna' || t === 'ciemna') g.mapa = t;
      let j = null; try { j = storage.getItem(GROTA_KLUCZE.jezyk); } catch {}
      if (['pl', 'en', 'uk'].includes(j)) g.jezyk = j;
      plik.grota = g;
    }
    return plik;
  }
  /* Tylko poprawne pola; błędne pomijane przy eksporcie, przy imporcie — odrzucenie. */
  function alarmyPoprawne(a, scisle = false) {
    if (a === undefined || a === null) return null;
    if (typeof a !== 'object' || Array.isArray(a)) return scisle ? undefined : null;
    const w = {}, zle = () => (scisle ? undefined : null);
    for (const k of Object.keys(a)) if (!['czerwonyTryb', 'zoltyPoziom', 'syrenaPoziom', 'latarka', 'pelnaGlosnosc', 'cisza'].includes(k)) { if (scisle) return undefined; }
    if (a.czerwonyTryb !== undefined) { if (TRYBY_CZERWONEGO.includes(a.czerwonyTryb)) w.czerwonyTryb = a.czerwonyTryb; else if (scisle) return zle(); }
    if (a.zoltyPoziom !== undefined) { if (POZIOMY_ZOLTEGO.includes(a.zoltyPoziom)) w.zoltyPoziom = a.zoltyPoziom; else if (scisle) return zle(); }
    if (a.syrenaPoziom !== undefined) { if (Number.isInteger(a.syrenaPoziom) && a.syrenaPoziom >= 0 && a.syrenaPoziom <= 100) w.syrenaPoziom = a.syrenaPoziom; else if (scisle) return zle(); }
    for (const k of ['latarka', 'pelnaGlosnosc']) if (a[k] !== undefined) { if (typeof a[k] === 'boolean') w[k] = a[k]; else if (scisle) return zle(); }
    if (a.cisza !== undefined) {
      const c = a.cisza;
      const ok = c && typeof c === 'object' && typeof c.on === 'boolean' && minuta(c.od) && minuta(c.do)
        && (c.czerwony === 'wibracja' || c.czerwony === 'syrena') && Object.keys(c).every((k) => ['on', 'od', 'do', 'czerwony'].includes(k));
      if (ok) w.cisza = { on: c.on, od: c.od, do: c.do, czerwony: c.czerwony }; else if (scisle) return zle();
    }
    return w;
  }

  /* ── import ──────────────────────────────────────────────────────────────── */
  const BLAD = (kod, szczegol = '') => ({ ok: false, kod, szczegol });
  /* Zwraca { ok:true, plan } albo { ok:false, kod, szczegol }. kod: rozmiar | json | format
     | wersja | klucz | miejsca | ustawienie | alarmy | grota. Niczego nie zapisuje. */
  function sprawdz(tresc, { grotaDostepna = false } = {}) {
    if (typeof tresc !== 'string') return BLAD('json');
    // długość w bajtach UTF-8 (polskie litery to 2 bajty) — bez TextEncoder w starszych WebView
    const bajty = typeof Blob === 'function' ? new Blob([tresc]).size : unescape(encodeURIComponent(tresc)).length;
    if (bajty > MAKS_BAJTOW) return BLAD('rozmiar');
    let d;
    try { d = JSON.parse(tresc); } catch { return BLAD('json'); }
    if (!d || typeof d !== 'object' || Array.isArray(d) || d.format !== FORMAT) return BLAD('format');
    if (d.wersja !== WERSJA) return BLAD('wersja', String(d.wersja));
    const GORA = ['format', 'wersja', 'utworzono', 'zrodlo', 'miejsca', 'ustawienia', 'alarmy', 'grota'];
    for (const k of Object.keys(d)) if (!GORA.includes(k)) return BLAD('klucz', k);
    const plan = { utworzono: tekst(d.utworzono, 40) ? d.utworzono : '', miejsca: null, ustawienia: null, alarmy: null, grota: null, grotaPominieta: false };

    if (d.miejsca !== undefined) {
      const P = root.StraznikPlaces;
      if (!Array.isArray(d.miejsca) || !P) return BLAD('miejsca');
      if (d.miejsca.length > MAKS_MIEJSC) return BLAD('miejsca');   // komunikat mówi o limicie 8
      const miejsca = [], idy = new Set();
      for (const m of d.miejsca) {
        if (!m || typeof m !== 'object' || Array.isArray(m)) return BLAD('miejsca');
        if (!tekst(m.name, 40) || !m.name.trim() || !P.REGIONS.includes(m.region)) return BLAD('miejsca', String(m.name || ''));
        if (m.precision !== undefined && m.precision !== 'region' && m.precision !== 'gps') return BLAD('miejsca', m.name);
        // „gps” bez poprawnych współrzędnych nie przechodzi — places.js po cichu zrobiłby z niego województwo
        if (m.precision === 'gps' && !(m.gps && typeof m.gps === 'object' && wsp(m.gps.lat, m.gps.lon))) return BLAD('miejsca', m.name);
        if (m.gps != null && !(typeof m.gps === 'object' && wsp(m.gps.lat, m.gps.lon))) return BLAD('miejsca', m.name);
        if (m.powiat !== undefined && !(typeof m.powiat === 'string' && P.REGION_KOD[m.region] === m.powiat.slice(0, 2) && /^\d{4}$/.test(m.powiat))) return BLAD('miejsca', m.name);
        const c = P.clean(m);
        if (!c.name || !c.region) return BLAD('miejsca', m.name);
        while (idy.has(c.id)) c.id = (c.id + 'x').slice(-64);   // dwa miejsca z tym samym id nadpisywałyby się w oknie
        idy.add(c.id);
        miejsca.push(c);
      }
      plan.miejsca = miejsca;
    }

    if (d.ustawienia !== undefined) {
      if (!d.ustawienia || typeof d.ustawienia !== 'object' || Array.isArray(d.ustawienia)) return BLAD('ustawienie');
      const u = {};
      for (const [k, v] of Object.entries(d.ustawienia)) {
        if (!Object.prototype.hasOwnProperty.call(USTAWIENIA, k)) return BLAD('klucz', k);
        if (v === null) { u[k] = null; continue; }
        const w = typeof v === 'string' ? USTAWIENIA[k](v) : undefined;
        if (w === undefined) return BLAD('ustawienie', k);
        u[k] = w;
      }
      plan.ustawienia = u;
    }

    if (d.alarmy !== undefined) {
      const a = alarmyPoprawne(d.alarmy, true);
      if (a === undefined || a === null) return BLAD('alarmy');
      plan.alarmy = a;
    }

    if (d.grota !== undefined) {
      const g = d.grota;
      if (!g || typeof g !== 'object' || Array.isArray(g)) return BLAD('grota');
      for (const k of Object.keys(g)) if (!['trasy', 'miejsca', 'przygotuj', 'cel', 'srodek', 'mapa', 'jezyk'].includes(k)) return BLAD('klucz', 'grota.' + k);
      const w = { trasy: g.trasy !== false };
      if (g.miejsca !== undefined) {
        if (!Array.isArray(g.miejsca) || g.miejsca.length > GROTA_MAKS_MIEJSC) return BLAD('grota');
        w.miejsca = [];
        for (const pl of g.miejsca) { const c = grotaMiejsce(pl, true); if (!c) return BLAD('grota', String(pl?.name || '')); w.miejsca.push(c); }
      }
      if (g.przygotuj !== undefined) { const p = grotaPrzygotuj(g.przygotuj); if (!p) return BLAD('grota'); w.przygotuj = p; }
      if (g.cel !== undefined) { const c = grotaCel(g.cel); if (c === undefined) return BLAD('grota'); w.cel = c; }
      if (g.srodek !== undefined) { if (!GROTA_TRYBY.includes(g.srodek)) return BLAD('grota'); w.srodek = g.srodek; }
      if (g.mapa !== undefined) { if (g.mapa !== 'jasna' && g.mapa !== 'ciemna') return BLAD('grota'); w.mapa = g.mapa; }
      if (g.jezyk !== undefined) { if (!['pl', 'en', 'uk'].includes(g.jezyk)) return BLAD('grota'); w.jezyk = g.jezyk; }
      if (grotaDostepna) plan.grota = w; else plan.grotaPominieta = true;   // na stronie GROTY nie ma
    }
    return { ok: true, plan };
  }

  /* Liczby do podglądu przed nadpisaniem. */
  function podsumuj(plan) {
    const ust = plan.ustawienia ? Object.keys(plan.ustawienia) : [];
    const g = plan.grota;
    return {
      miejsca: plan.miejsca ? plan.miejsca.length : null,
      miejscaGps: plan.miejsca ? plan.miejsca.filter((p) => p.gps).length : 0,
      miejscaAlarmy: plan.miejsca ? plan.miejsca.filter((p) => p.alerts).length : 0,
      ustawienia: ust.length,
      alarmy: plan.alarmy || null,
      grotaMiejsca: g?.miejsca ? g.miejsca.length : null,
      grotaTrasy: g?.miejsca ? g.miejsca.reduce((n, pl) => n + (pl.routes ? Object.keys(pl.routes).length : 0), 0) : 0,
      grotaNotatki: g?.miejsca ? g.miejsca.reduce((n, pl) => n + (pl.access ? Object.values(pl.access).filter(Boolean).length : 0), 0) : 0,
      grotaPominieta: !!plan.grotaPominieta,
    };
  }

  /* Zapis do localStorage. Alarmów natywnych NIE ustawia — to robi app.js (wtyczka
     z potwierdzeniem), tu tylko kopie dla otwartej aplikacji. Zwraca listę zmienionych części. */
  function zastosuj(storage, plan) {
    const zmiany = [];
    if (plan.miejsca) { root.StraznikPlaces.save(storage, plan.miejsca); zmiany.push('miejsca'); }
    if (plan.ustawienia) {
      for (const [k, v] of Object.entries(plan.ustawienia)) {
        if (!Object.prototype.hasOwnProperty.call(USTAWIENIA, k)) continue;   // druga linia obrony
        if (v === null) storage.removeItem(k); else storage.setItem(k, v);
      }
      zmiany.push('ustawienia');
    }
    const a = plan.alarmy;
    if (a) {
      if (a.czerwonyTryb) {
        storage.setItem('straznik_czerwony_tryb', a.czerwonyTryb);
        storage.setItem('straznik_czerwony_cisza', a.czerwonyTryb === 'syrena' ? '0' : '1');
      }
      if (a.zoltyPoziom) storage.setItem('straznik_zolty_poziom', a.zoltyPoziom);
      if (a.syrenaPoziom !== undefined) storage.setItem('straznik_syrena_poziom', String(a.syrenaPoziom));
      if (a.cisza) storage.setItem('straznik_godziny_ciszy', JSON.stringify(a.cisza));
      zmiany.push('alarmy');
    }
    const g = plan.grota;
    if (g) {
      if (g.miejsca) storage.setItem(GROTA_KLUCZE.miejsca, JSON.stringify(g.miejsca));
      if (g.przygotuj) storage.setItem(GROTA_KLUCZE.przygotuj, JSON.stringify(g.przygotuj));
      if (g.cel !== undefined) storage.setItem(GROTA_KLUCZE.cel, JSON.stringify(g.cel));
      if (g.srodek) storage.setItem(GROTA_KLUCZE.srodek, JSON.stringify(g.srodek));
      if (g.mapa) storage.setItem(GROTA_KLUCZE.mapa, JSON.stringify(g.mapa));
      if (g.jezyk) storage.setItem(GROTA_KLUCZE.jezyk, g.jezyk);
      zmiany.push('grota');
    }
    return zmiany;
  }

  /* Nazwa pliku z datą: straznik-ustawienia-2026-12-28.json (bez nazw miejsc). */
  function nazwaPliku(teraz = new Date()) {
    const d = (n) => String(n).padStart(2, '0');
    return `straznik-ustawienia-${teraz.getFullYear()}-${d(teraz.getMonth() + 1)}-${d(teraz.getDate())}.json`;
  }

  const api = { FORMAT, WERSJA, MAKS_BAJTOW, MAKS_MIEJSC, USTAWIENIA, POMIJANE, GROTA_KLUCZE,
    zbuduj, sprawdz, podsumuj, zastosuj, nazwaPliku };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.StraznikKopia = Object.assign(root.StraznikKopia || {}, api);
})(globalThis);
