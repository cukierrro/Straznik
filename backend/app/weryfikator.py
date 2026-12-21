"""Weryfikator punktów NEPTUN-a przy granicy — TRYB CIENIA (decyzja usera 10.12.2026).

10.12 wieczorem dwa punkty NEPTUN-a dały wszystkie żółte, choć dron był najbliżej
~117 km od Polski: Kowel „potwierdzony” 68 km od miejsca, gdzie półtorej minuty
wcześniej był jedyny dron w okolicy, i „Рівне” postawione we wsi pod Lubomlem.
Do 21.12.2026 pytaliśmy też PERUN-a. Autor zamyka serwis, a jako potwierdzenie i tak zawiódł:
w ataku 18–19.12 nie miał prawie żadnego punktu przy granicy (za cały czas 13 z 73).

Dla każdego punktu, który daje punkty w PL i leży najwyżej WERYF_KM od granicy,
zapisujemy, co mówią niezależne (na ile się da) sprawdzenia:
  1. ciągłość trasy: najmniejsza prędkość potrzebna, żeby dolecieć tu z którejś
     świeżej obserwacji drona w okolicy, i z najświeższej z nich,
  2. alarmy na Ukrainie: rejon, w którym leży punkt, i aktywne alarmy obwodu/rejonów,
  3. komunikaty Sił Powietrznych (część obwodu) i świadek z kanałów (swiadek.py: czy
     kanały podały tu pozycję, czy tylko CEL lotu) — wynik zapisywany po SWIADEK_CZEKAJ_S.
Nic tu NIE zmienia punktów ani powiadomień. Wynik trafia do obserwacje.db
(rodzaj „weryfikator”), a podsumowanie do /api/health.
"""
from __future__ import annotations

import asyncio
import json
import logging
import time
from pathlib import Path

from . import config, geo, stealth

log = logging.getLogger("weryfikator")

TYPY = ("uav", "shahed")
_zgloszone: dict[str, float] = {}       # trop już oceniany — ten sam trop drugi raz pomijamy
_obwody: list[tuple[str, list, tuple]] | None = None      # (obwód, pierścienie, bbox)
_obserwacje: list[tuple[float, str, float, float]] = []   # (czas, trop, lat, lon) drony
_rejony: list[tuple[str, str, list]] | None = None          # (klucz, obwód, pierścienie)
status = {"enabled": True, "mode": "shadow", "zgloszone": 0, "zapisane": 0,
          "ostatni": None, "bledy": 0, "swiadek": {}}


def _wczytaj_rejony() -> list:
    global _rejony
    if _rejony is not None:
        return _rejony
    out = []
    try:
        p = Path(__file__).resolve().parents[2] / "frontend" / "assets" / "rejony-ua-v1.geojson"
        d = json.loads(p.read_text(encoding="utf-8"))
        for f in d.get("features") or []:
            g = f.get("geometry") or {}
            polys = ([g["coordinates"]] if g.get("type") == "Polygon"
                     else g.get("coordinates") or [] if g.get("type") == "MultiPolygon" else [])
            rings = [[(pt[1], pt[0]) for pt in poly[0]] for poly in polys if poly]
            pr = f.get("properties") or {}
            out.append((str(pr.get("k") or ""), str(pr.get("o") or ""), rings))
    except Exception as exc:                          # noqa: BLE001
        log.warning("weryfikator: brak granic rejonów UA (%s)", exc)
    _rejony = out
    return out


def rejon_punktu(lat: float, lon: float) -> tuple[str | None, str | None]:
    for klucz, obwod, rings in _wczytaj_rejony():
        if any(geo.point_in_ring(lat, lon, r) for r in rings):
            return klucz, obwod
    return None, None


def _wczytaj_obwody() -> list:
    global _obwody
    if _obwody is not None:
        return _obwody
    out = []
    try:
        p = Path(__file__).resolve().parents[2] / "frontend" / "assets" / "obwody-ua.geojson"
        for f in json.loads(p.read_text(encoding="utf-8")).get("features") or []:
            g = f.get("geometry") or {}
            polys = ([g["coordinates"]] if g.get("type") == "Polygon"
                     else g.get("coordinates") or [] if g.get("type") == "MultiPolygon" else [])
            rings = [[(pt[1], pt[0]) for pt in poly[0]] for poly in polys if poly]
            pts = [x for r in rings for x in r]
            if pts:
                bbox = (min(x[0] for x in pts), max(x[0] for x in pts), min(x[1] for x in pts), max(x[1] for x in pts))
                out.append((str((f.get("properties") or {}).get("oblast") or ""), rings, bbox))
    except Exception as exc:                          # noqa: BLE001
        log.warning("weryfikator: brak granic obwodów UA (%s)", exc)
    _obwody = out
    return out


def obwod_punktu(lat: float, lon: float) -> tuple[str | None, str | None]:
    """(obwód, część obwodu: N/S/E/W/C i połączenia jak NW) — tylko 10 zachodnich obwodów."""
    for nazwa, rings, (la0, la1, lo0, lo1) in _wczytaj_obwody():
        if any(geo.point_in_ring(lat, lon, r) for r in rings):
            y = (lat - la0) / max(la1 - la0, 1e-6)
            x = (lon - lo0) / max(lo1 - lo0, 1e-6)
            ns = "N" if y > 2 / 3 else "S" if y < 1 / 3 else ""
            ew = "E" if x > 2 / 3 else "W" if x < 1 / 3 else ""
            return nazwa, (ns + ew) or "C"
    return None, None


def sprzeczne_czesci(a: str | None, b: str | None) -> bool:
    """Wschód kontra zachód albo północ kontra południe; centrum nigdy nie jest sprzeczne."""
    if not a or not b:
        return False
    return (("E" in a and "W" in b) or ("W" in a and "E" in b)
            or ("N" in a and "S" in b) or ("S" in a and "N" in b))


def _pszsu(wpis: dict, now: float) -> None:
    """Komunikaty Sił Powietrznych o obwodzie punktu: od 15 min przed punktem do teraz."""
    try:
        from .collectors import telegram_pszsu
    except Exception:                                 # noqa: BLE001
        return
    ob = wpis.get("obwod")
    lista = telegram_pszsu.dla_obwodu(ob, now, okno_s=now - wpis["od"] + 15 * 60)
    wpis["pszsu"] = lista[-10:]
    czesci = [c["czesc"] for p in lista for c in (p.get("czesci") or []) if c.get("obwod") == ob]
    wpis["pszsu_sprzeczne"] = bool(czesci) and all(sprzeczne_czesci(wpis.get("czesc_obwodu"), c) for c in czesci)


def obserwuj(t: dict, now: float | None = None) -> None:
    """Każda pozycja drona z NEPTUN-a (do testu ciągłości trasy)."""
    if (t.get("type") or "").lower() not in TYPY:
        return
    lat, lon = t.get("lat"), t.get("lon")
    if not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)):
        return
    now = now or time.time()
    _obserwacje.append((now, str(t.get("id")), float(lat), float(lon)))
    granica = now - config.WERYF_OKNO_TRASY_S
    while _obserwacje and _obserwacje[0][0] < granica:
        _obserwacje.pop(0)
    if len(_obserwacje) > 20000:
        del _obserwacje[:5000]


def ciaglosc(tid: str, lat: float, lon: float, now: float) -> dict:
    """Prędkość potrzebna, żeby dolecieć do punktu z wcześniejszych obserwacji INNYCH tropów."""
    kand = []
    for ts, oid, la, lo in _obserwacje:
        if oid == tid or now - ts <= 0:
            continue
        km = geo.haversine_km(la, lo, lat, lon)
        if km > config.WERYF_TRASA_KM:
            continue
        dt_h = max(now - ts, 20.0) / 3600
        kand.append((km / dt_h, km, now - ts, oid))
    if not kand:
        return {"kontekst": 0}
    najm = min(kand)
    najsw = min(kand, key=lambda k: k[2])
    return {"kontekst": len({k[3] for k in kand}),
            "min_kmh": round(najm[0]), "min_km": round(najm[1], 1), "min_s": round(najm[2]),
            "swiezy_kmh": round(najsw[0]), "swiezy_km": round(najsw[1], 1), "swiezy_s": round(najsw[2]),
            "swiezy_trop": najsw[3]}


def _alarmy_ua(neptun_mod, obwod: str | None) -> dict:
    out = {"obwody": [], "rejony": []}
    for a in getattr(neptun_mod, "alert_areas", None) or []:
        if obwod and obwod.split()[0] not in (a.get("o") or "") + (a.get("n") or ""):
            continue
        (out["obwody"] if a.get("w") == "oblast" else out["rejony"]).append(
            {"n": a.get("n"), "k": a.get("k"), "l": a.get("l"), "s": a.get("s")})
    return out


def zglos(t: dict, a: dict, points: float, neptun_mod, now: float | None = None) -> None:
    """Wołane z neptun._maybe_signal przed wejściem sygnału do fuzji. Tylko zapis."""
    if not config.WERYF_WLACZONY:
        return
    if (t.get("type") or "").lower() not in TYPY or points <= 0:
        return
    km = a.get("dist_km")
    if km is None or km > config.WERYF_KM:
        return
    tid = str(t.get("id"))
    now = now or time.time()
    for stary in [k for k, ts in _zgloszone.items() if now - ts > 6 * 3600]:
        _zgloszone.pop(stary, None)
    if tid in _zgloszone:
        return
    lat, lon = float(t["lat"]), float(t["lon"])
    rejon, obwod = rejon_punktu(lat, lon)
    ob_geo, czesc = obwod_punktu(lat, lon)
    wpis = {
        "track_id": tid, "type": t.get("type"), "lat": lat, "lon": lon, "dist_km": km,
        "woj": a.get("border_voiv"), "pkt": round(points, 2),
        "poz": t.get("positionQuality"), "cel": t.get("destination"),
        "rejonowy": bool((t.get("straznik_position") or {}).get("quality") == "approx"),
        "kurs": t.get("heading_source"), "lok": t.get("locality"), "region": t.get("region"),
        "zrodla": t.get("sourceCount"), "pewnosc": t.get("confidenceLevel"),
        # opis NEPTUN-a („курсом на …”) — do sprawdzenia, skąd był meldunek
        "opis": str(t.get("explanationShort") or t.get("title") or "")[:200],
        "trasa": ciaglosc(tid, lat, lon, now),
        "rejon": rejon, "alarmy": _alarmy_ua(neptun_mod, obwod or t.get("region")),
        "obwod": ob_geo, "czesc_obwodu": czesc,
        "od": now,
    }
    _zgloszone[tid] = now
    status["zgloszone"] += 1
    # zapis dopiero po SWIADEK_CZEKAJ_S od punktu: kanały piszą czasem minutę po NEPTUN-ie
    _do_zapisu.append(wpis)


_do_zapisu: list[dict] = []


def krok(now: float | None = None) -> None:
    now = now or time.time()
    for wpis in [w for w in _do_zapisu if now - w["od"] >= config.SWIADEK_CZEKAJ_S]:
        _do_zapisu.remove(wpis)
        _pszsu(wpis, now)
        try:
            from . import swiadek
            if config.SWIADEK_WLACZONY:
                wpis["swiadek"] = swiadek.ocen(wpis["lat"], wpis["lon"], wpis["od"], now)
                w = wpis["swiadek"]["werdykt"]
                status["swiadek"][w] = status["swiadek"].get(w, 0) + 1
        except Exception as exc:                      # noqa: BLE001
            status["bledy"] += 1
            log.warning("weryfikator: świadek %s", exc)
        stealth.record("weryfikator", wpis["track_id"], wpis, ts=wpis["od"])
        status["zapisane"] += 1
        status["ostatni"] = {"trop": wpis["track_id"], "km": wpis["dist_km"], "at": now,
                             "swiadek": (wpis.get("swiadek") or {}).get("werdykt")}


async def run():
    log.info("weryfikator: tryb cienia, punkty do %d km od granicy", config.WERYF_KM)
    while True:
        try:
            krok()
        except Exception as exc:                      # noqa: BLE001
            status["bledy"] += 1
            log.warning("weryfikator: %s", exc)
        await asyncio.sleep(2)
