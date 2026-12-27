"""„Możliwy odrzutowy” — TRYB CIENIA (decyzja usera 27.12.2026, przegląd 02.01.2027).

26.12.2026 dron pod Hrubieszowem leciał, sądząc po meldunkach i kamerach, ok. 400–600 km/h,
a Strażnik liczył mu czas dolotu przy 180 km/h (opis NEPTUN-a nie miał znacznika
„реактивн”, więc `is_jet()` go nie rozpoznał). Ten moduł liczy prędkość z kolejnych
meldunków tego samego tropu i TYLKO ZAPISUJE kandydatów na drona szybszego niż Shahed
do dziennika obserwacji (obserwacje.db, rodzaj „cien_odrzutowy”). Po tygodniu analiza,
a dopiero potem osobne decyzje o ikonie/karcie i o czasach dolotu.

Czego moduł NIE robi (pilnuje scripts/test_cien_odrzutowy.py):
  - nie zmienia obiektu NEPTUN-a (żadnego `straznik_jet`, `straznik_speed`, `velocity`),
    czyta wyłącznie pojedyncze pola i trzyma własne kopie liczb,
  - nie woła fuzji, punktacji ani powiadomień, nie dodaje nic do /api/state.

Pułapki z analizy z 08.10.2026 (ok. 15% odcinków „szybszych niż 180 km/h” to spóźnione
meldunki i skoki pozycji rejonowej), więc:
  - liczymy DOLNĄ granicę prędkości: (dystans − niepewność A − niepewność B) / Δt,
    przy czym pozycja rejonowa dostaje niepewność co najmniej CIEN_ODRZ_NIEP_REJONOWA_KM,
    a pozycje wstawione („курсом на X”, sam obszar) w ogóle nie są punktami trasy,
  - kandydat wymaga trwałości: dwóch kolejnych szybkich odcinków o zgodnym kursie albo
    szybkiego łańcucha (pierwszy → ostatni z trzech punktów) w dwóch kolejnych ocenach.
    Jeden skok pozycji (także skok i powrót) i jeden spóźniony meldunek tego nie spełnią,
  - ten sam dron bywa pod kilkoma numerami tropu: nowy trop może zostać połączony
    z poprzednikiem — jako ZAPISANA HIPOTEZA (pole `polaczenie`), tropy zostają nietknięte.
    Spośród pasujących poprzedników bierzemy ten, który wymaga NAJMNIEJSZEJ prędkości
    (ostrożnie: inny, wolny dron w pobliżu raczej gasi kandydata, niż go tworzy).

Czas punktu to chwila odebrania meldunku przez serwer (pola źródła updatedAt/confirmedAt
nie są czasem obserwacji — neptun_archive.py); dla porównania zapisujemy też prędkość
liczoną z `updatedAt`, gdy źródło je podaje.
"""
from __future__ import annotations

import asyncio
import logging
import math
import time
from datetime import datetime

from . import config, geo, stealth

log = logging.getLogger("cien_odrzutowy")

KIND = "cien_odrzutowy"
_MAX_PUNKTOW = 12                 # na trop; starsze odpadają
_MAX_TROPOW = 3000

# trop → lista punktów {t, lat, lon, u, rej, zrodlo_t}
_punkty: dict[str, list[dict]] = {}
_typ: dict[str, str] = {}
_polaczenie: dict[str, dict] = {}          # nowy trop → hipoteza połączenia z poprzednikiem
_lancuch_szybki: dict[str, float] = {}     # trop → czas punktu, przy którym łańcuch był szybki
_kandydaci: dict[str, float] = {}          # trop → chwila zapisu kandydata
_po: list[dict] = []                       # kandydaci czekający na zapis „co było potem”
_doba = {"dzien": None, "zapisy": 0, "kandydaci": 0}
status = {"enabled": config.CIEN_ODRZUTOWY, "mode": "shadow", "punkty": 0, "odcinki": 0,
          "kandydaci": 0, "polaczenia": 0, "po": 0, "pominiete_limit": 0, "bledy": 0,
          "ostatni": None, "error": None}


# ── pomocnicze ────────────────────────────────────────────────────────────────

def _liczba(x) -> float | None:
    if isinstance(x, bool) or not isinstance(x, (int, float)):
        return None
    x = float(x)
    return x if math.isfinite(x) else None


def _epoka(v) -> float | None:
    if v is None:
        return None
    try:
        if isinstance(v, (int, float)):
            return float(v) / (1000.0 if v > 1e11 else 1.0)
        return datetime.fromisoformat(str(v).replace("Z", "+00:00")).timestamp()
    except (TypeError, ValueError, OverflowError):
        return None


def _pozycja_wstawiona(t: dict) -> bool:
    """„курсом на X” albo sam obszar — tej pozycji nikt nie zaobserwował (jak w neptun.py)."""
    return t.get("destination") is True or t.get("areaOnly") is True


def _rejonowa(t: dict) -> bool:
    """Pozycja rejonowa: jawna w źródle albo rozpoznana przez kolektor (punkt miejscowości)."""
    q = t.get("positionQuality") or ((t.get("source_metadata") or {}).get("source_fields") or {}) \
        .get("positionQuality")
    if str(q or "").lower() == "approx":
        return True
    return (t.get("straznik_position") or {}).get("quality") == "approx"


def _niepewnosc(t: dict, rejonowa: bool) -> float:
    u = _liczba(t.get("uncertaintyKm"))
    u = config.CIEN_ODRZ_NIEP_DOMYSLNA_KM if u is None or u < 0 else u
    if rejonowa:
        u = max(u, config.CIEN_ODRZ_NIEP_REJONOWA_KM)
    return u


def odcinek(a: dict, b: dict) -> dict | None:
    """Prędkość środkowa i dolna granica między dwoma punktami (Δt ≥ CIEN_ODRZ_MIN_DT_S)."""
    dt = b["t"] - a["t"]
    if dt < config.CIEN_ODRZ_MIN_DT_S:
        return None
    km = geo.haversine_km(a["lat"], a["lon"], b["lat"], b["lon"])
    h = dt / 3600.0
    dolna = max(0.0, km - a["u"] - b["u"]) / h
    wynik = {"km": round(km, 2), "dt_s": round(dt, 1), "kmh": round(km / h, 1),
             "kmh_dolna": round(dolna, 1), "niep_km": [a["u"], b["u"]],
             "kurs": round(geo.bearing_deg(a["lat"], a["lon"], b["lat"], b["lon"]), 1),
             # kurs ma sens, gdy przesunięcie przekracza sumę niepewności
             "kurs_pewny": km > a["u"] + b["u"]}
    za, zb = a.get("zrodlo_t"), b.get("zrodlo_t")
    if za is not None and zb is not None and zb - za >= config.CIEN_ODRZ_MIN_DT_S:
        hz = (zb - za) / 3600.0
        wynik["kmh_zrodlo"] = round(km / hz, 1)
        wynik["kmh_dolna_zrodlo"] = round(max(0.0, km - a["u"] - b["u"]) / hz, 1)
    return wynik


def _szybki(o: dict | None) -> bool:
    return bool(o) and config.CIEN_ODRZ_PROG_KMH <= o["kmh_dolna"] and o["kmh"] <= config.CIEN_ODRZ_MAX_KMH


def _kursy_zgodne(o1: dict, o2: dict, maks: float) -> bool:
    if not (o1["kurs_pewny"] and o2["kurs_pewny"]):
        return False
    return geo.angle_diff(o1["kurs"], o2["kurs"]) <= maks


def _lancuch(ch: list[dict]) -> dict | None:
    """Dolna granica z pierwszego do ostatniego z trzech punktów (bez zawracania po drodze)."""
    if len(ch) < 3:
        return None
    a, m, b = ch[-3], ch[-2], ch[-1]
    if b["t"] - a["t"] < config.CIEN_ODRZ_MIN_LANCUCH_S:
        return None
    o = odcinek(a, b)
    if not o:
        return None
    o1, o2 = odcinek(a, m), odcinek(m, b)
    # zawrócenie (skok i powrót) — tylko gdy oba kursy są pewne
    zawraca = bool(o1 and o2 and o1["kurs_pewny"] and o2["kurs_pewny"]
                   and geo.angle_diff(o1["kurs"], o2["kurs"]) > 90)
    o["zawraca"] = zawraca
    o["szybki"] = (not zawraca) and _szybki(o)
    return o


def _lancuch_tropu(tid: str) -> list[dict]:
    """Własne punkty tropu, a przy hipotezie połączenia — poprzedzone punktami poprzednika."""
    own = _punkty.get(tid) or []
    link = _polaczenie.get(tid)
    if link and own:
        pred = [p for p in (_punkty.get(link["z"]) or []) if p["t"] < own[0]["t"]]
        return (pred + own)[-4:]
    return own[-4:]


def _znajdz_poprzednika(tid: str, p: dict) -> dict | None:
    best = None
    for oid, pts in _punkty.items():
        if oid == tid or not pts or _typ.get(oid) != _typ.get(tid):
            continue
        last = pts[-1]
        dt = p["t"] - last["t"]
        if dt < config.CIEN_ODRZ_MIN_DT_S or dt > config.CIEN_ODRZ_LACZ_OKNO_S:
            continue
        km = geo.haversine_km(last["lat"], last["lon"], p["lat"], p["lon"])
        if km > config.CIEN_ODRZ_LACZ_KM:
            continue
        o = odcinek(last, p)
        if not o or o["kmh"] > config.CIEN_ODRZ_MAX_KMH:
            continue
        if len(pts) >= 2:
            ostatni = odcinek(pts[-2], last)
            if ostatni and ostatni["kurs_pewny"] and o["kurs_pewny"] \
                    and geo.angle_diff(ostatni["kurs"], o["kurs"]) > config.CIEN_ODRZ_LACZ_KURS_DEG:
                continue
        if best is None or o["kmh"] < best["odcinek"]["kmh"]:
            best = {"z": oid, "odcinek": o}
    return best


def _poziom_woj(woj: str | None) -> str | None:
    if not woj:
        return None
    try:
        from . import fusion
        return fusion._last_levels.get(woj)      # tylko odczyt
    except Exception:                              # noqa: BLE001
        return None


def _powiaty_woj(woj: str | None) -> dict[str, str]:
    if not woj:
        return {}
    try:
        from . import powiaty
        return {t: v.get("level") for t, v in (powiaty.publiczne() or {}).items() if v.get("woj") == woj}
    except Exception:                              # noqa: BLE001
        return {}


_RANGA = {None: -1, "none": 0, "elevated": 1, "high": 2}


def _wyzszy(a: str | None, b: str | None) -> str | None:
    return a if _RANGA.get(a, -1) >= _RANGA.get(b, -1) else b


def _zapisz(klucz: str, dane: dict, ts: float) -> bool:
    """Zapis z limitem na dobę (UTC). Odcinki i kandydaci mają osobne liczniki, żeby szum
    pozycji w dużym ataku nie wyczerpał miejsca na kandydatów."""
    dzien = time.strftime("%Y-%m-%d", time.gmtime(ts))
    if _doba["dzien"] != dzien:
        _doba.update(dzien=dzien, zapisy=0, kandydaci=0)
    licznik, limit = (("zapisy", config.CIEN_ODRZ_LIMIT_DOBA) if dane.get("faza") == "odcinek"
                      else ("kandydaci", config.CIEN_ODRZ_LIMIT_KANDYDACI_DOBA))
    if _doba[licznik] >= limit:
        status["pominiete_limit"] += 1
        return False
    if stealth.record(KIND, klucz, dane, ts=ts):
        _doba[licznik] += 1
        return True
    return False


def _kontekst(p: dict) -> dict:
    km, plat, plon, woj = geo.nearest_outline_point(p["lat"], p["lon"])
    return {"dist_pl_km": round(km, 1), "woj": woj,
            "namiar_pl": round(geo.bearing_deg(p["lat"], p["lon"], plat, plon), 1)}


def _kopia_straznika(t: dict) -> dict:
    """Co Strażnik w tej chwili zakłada (kopia liczb, bez referencji do obiektu)."""
    sp = t.get("straznik_speed") or {}
    return {"kmh": _liczba(sp.get("kmh")), "zrodlo": sp.get("source") if isinstance(sp.get("source"), str) else None,
            "jet": bool(t.get("straznik_jet"))}


def _punkty_zapisu(ch: list[dict]) -> list[dict]:
    return [{"lat": round(p["lat"], 4), "lon": round(p["lon"], 4), "t": stealth._iso(p["t"]),
             "niep_km": p["u"], "rejonowa": p["rej"], "trop": p["trop"]} for p in ch]


# ── wejście z kolektora ───────────────────────────────────────────────────────

def obserwuj(t: dict, now: float | None = None) -> None:
    """Każda aktualizacja tropu NEPTUN-a (po _evaluate). Tylko odczyt pól, tylko zapis do dziennika."""
    if not config.CIEN_ODRZUTOWY:
        return
    try:
        _obserwuj(t, now if now is not None else time.time())
    except Exception as exc:                       # noqa: BLE001 — cień nie może psuć kolektora
        status["bledy"] += 1
        status["error"] = repr(exc)[:200]


def _obserwuj(t: dict, now: float) -> None:
    typ = str(t.get("type") or "").lower()
    if typ not in config.CIEN_ODRZ_TYPY or t.get("straznik_national"):
        return
    lat, lon = _liczba(t.get("lat")), _liczba(t.get("lon"))
    if lat is None or lon is None or _pozycja_wstawiona(t):
        return
    tid = str(t.get("id"))
    rej = _rejonowa(t)
    p = {"t": float(now), "lat": lat, "lon": lon, "u": round(_niepewnosc(t, rej), 2), "rej": rej,
         "zrodlo_t": _epoka(t.get("updatedAt")), "trop": tid}
    pts = _punkty.get(tid)
    if pts:
        last = pts[-1]
        if geo.haversine_km(last["lat"], last["lon"], lat, lon) < config.CIEN_ODRZ_MIN_RUCH_KM:
            return                                  # ta sama pozycja (powtórka w snapshocie)
        if now - last["t"] < config.CIEN_ODRZ_MIN_DT_S:
            return                                  # za krótki odstęp — czekamy na następny meldunek
    nowy_trop = not pts
    _typ[tid] = typ
    if nowy_trop:
        link = _znajdz_poprzednika(tid, p)
        if link:
            _polaczenie[tid] = {"z": link["z"], "kmh": link["odcinek"]["kmh"],
                                "kmh_dolna": link["odcinek"]["kmh_dolna"], "km": link["odcinek"]["km"],
                                "dt_s": link["odcinek"]["dt_s"]}
            status["polaczenia"] += 1
    _punkty.setdefault(tid, []).append(p)
    del _punkty[tid][:-_MAX_PUNKTOW]
    status["punkty"] += 1
    _sprzataj(now)
    _ocen(tid, t, now)
    krok(now)


def _ocen(tid: str, t: dict, now: float) -> None:
    ch = _lancuch_tropu(tid)
    if len(ch) < 2:
        return
    o = odcinek(ch[-2], ch[-1])
    lan = _lancuch(ch)
    lan_szybki = bool(lan and lan["szybki"])
    poprzedni_szybki = _lancuch_szybki.get(tid) == ch[-2]["t"] if len(ch) >= 2 else False
    if lan_szybki:
        _lancuch_szybki[tid] = ch[-1]["t"]
    if not o:
        return
    o_prev = odcinek(ch[-3], ch[-2]) if len(ch) >= 3 else None
    dwa = bool(_szybki(o) and _szybki(o_prev) and _kursy_zgodne(o_prev, o, config.CIEN_ODRZ_MAX_KURS_DEG))
    trwaly = lan_szybki and poprzedni_szybki
    link = _polaczenie.get(tid)
    hipoteza = bool(link and any(pp["trop"] != tid for pp in ch))
    if o["kmh"] < config.CIEN_ODRZ_PROG_KMH and not (dwa or trwaly):
        return
    ctx = _kontekst(ch[-1])
    pl_namiar = ctx["namiar_pl"]
    dane = {"faza": "odcinek", "trop": tid, "typ": _typ.get(tid), "odcinek": o, "odcinek_poprzedni": o_prev,
            "lancuch": lan, "szybki_dolna": _szybki(o), "dwa_szybkie": dwa, "lancuch_trwaly": trwaly,
            "polaczenie": link if hipoteza else None, "punkty": _punkty_zapisu(ch),
            "kurs_na_pl": geo.angle_diff(o["kurs"], pl_namiar) <= 60 if o["kurs_pewny"] else None,
            **ctx, "straznik": _kopia_straznika(t), "poziom_woj": _poziom_woj(ctx["woj"]),
            "eta_180_min": round(ctx["dist_pl_km"] / 180 * 60, 1),
            "eta_dolna_min": round(ctx["dist_pl_km"] / o["kmh_dolna"] * 60, 1) if o["kmh_dolna"] > 0 else None,
            "opis": str(t.get("explanationShort") or t.get("title") or "")[:160],
            "zrodla": _liczba(t.get("sourceCount")), "pewnosc": t.get("confidenceLevel")}
    if _zapisz(f"odcinek:{tid}:{int(ch[-1]['t'])}", dane, ch[-1]["t"]):
        status["odcinki"] += 1
    if (dwa or trwaly) and tid not in _kandydaci:
        _kandydaci[tid] = now
        kand = {**dane, "faza": "kandydat", "powod": "dwa_odcinki" if dwa else "lancuch_trwaly",
                "hipoteza_polaczenia": hipoteza, "powiaty": _powiaty_woj(ctx["woj"])}
        if _zapisz(f"kandydat:{tid}", kand, ch[-1]["t"]):
            status["kandydaci"] += 1
            status["ostatni"] = {"trop": tid, "kmh_dolna": o["kmh_dolna"], "kmh": o["kmh"],
                                 "dist_pl_km": ctx["dist_pl_km"], "woj": ctx["woj"], "at": stealth._iso(now),
                                 "hipoteza": hipoteza}
            log.info("cień odrzutowy: kandydat %s %.0f km/h (dolna %.0f), %s km od PL (%s)%s",
                     tid, o["kmh"], o["kmh_dolna"], ctx["dist_pl_km"], ctx["woj"],
                     f", hipoteza połączenia z {link['z']}" if hipoteza else "")
            _po.append({"trop": tid, "od": now, "woj": ctx["woj"], "poziom_na_starcie": dane["poziom_woj"],
                        "poziom_max": dane["poziom_woj"], "powiaty_max": dict(kand["powiaty"]),
                        "dist_start_km": ctx["dist_pl_km"], "dist_min_km": ctx["dist_pl_km"]})


def krok(now: float | None = None) -> None:
    """Próbkuje poziomy województwa/powiatów dla kandydatów; po CIEN_ODRZ_PO_S zapisuje „co było potem”."""
    if not _po:
        return
    now = now if now is not None else time.time()
    for w in list(_po):
        w["poziom_max"] = _wyzszy(_poziom_woj(w["woj"]), w["poziom_max"])
        for terc, lvl in _powiaty_woj(w["woj"]).items():
            w["powiaty_max"][terc] = _wyzszy(lvl, w["powiaty_max"].get(terc))
        pts = _punkty.get(w["trop"]) or []
        if pts and pts[-1]["t"] > w.get("_ostatni_t", 0):
            w["_ostatni_t"] = pts[-1]["t"]
            w["dist_min_km"] = min(w["dist_min_km"], _kontekst(pts[-1])["dist_pl_km"])
        if now - w["od"] >= config.CIEN_ODRZ_PO_S:
            _po.remove(w)
            dane = {k: v for k, v in w.items() if not k.startswith("_")}
            dane.update(faza="po", po_min=round((now - w["od"]) / 60, 1))
            if _zapisz(f"po:{w['trop']}", dane, w["od"]):
                status["po"] += 1


def _zapomnij(tid: str) -> None:
    for d in (_punkty, _typ, _polaczenie, _lancuch_szybki):
        d.pop(tid, None)


def _sprzataj(now: float) -> None:
    """Co minutę: tropy bez nowego punktu od CIEN_ODRZ_PAMIEC_S i stare znaczniki kandydatów."""
    if now - _doba.get("sprzatanie", 0.0) < 60 and len(_punkty) <= _MAX_TROPOW:
        return
    _doba["sprzatanie"] = now
    granica = now - config.CIEN_ODRZ_PAMIEC_S
    for tid in [k for k, v in _punkty.items() if not v or v[-1]["t"] < granica]:
        _zapomnij(tid)
    for tid in [k for k, at in _kandydaci.items() if now - at > 6 * 3600]:
        _kandydaci.pop(tid, None)
    if len(_punkty) > _MAX_TROPOW:                 # awaryjnie: najstarsze tropy
        for tid in sorted(_punkty, key=lambda k: _punkty[k][-1]["t"])[:len(_punkty) - _MAX_TROPOW]:
            _zapomnij(tid)


async def run():
    """Pętla próbkowania poziomów dla kandydatów (gdy NEPTUN milknie, krok nie przychodzi z kolektora)."""
    log.info("cień odrzutowy: tryb cienia, próg dolnej granicy %.0f km/h", config.CIEN_ODRZ_PROG_KMH)
    while True:
        try:
            krok()
        except Exception as exc:                   # noqa: BLE001
            status["bledy"] += 1
            status["error"] = repr(exc)[:200]
        await asyncio.sleep(15)
