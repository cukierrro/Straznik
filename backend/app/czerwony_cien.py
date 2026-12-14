"""Czerwony od MIEJSCA drona, nie od celu — TRYB CIENIA (zgoda usera 13.12.2026, próba 7 dni).

Skąd: zestawienie weryfikatora 13.12. Każdy czerwony z NEPTUN-a od 10.12 otworzył punkt,
który był CELEM albo szacunkiem (pole PERUN `pozycja`), a nie zgłoszonym miejscem drona.
12.12 21:04 (Luboml) był to jednak prawdziwy dron odrzutowy lecący w stronę Szacka, więc
samo blokowanie „cel/szacunek” uciszyłoby prawdziwy alarm. Propozycja: czas dolotu liczyć
od ostatniego znanego MIEJSCA drona (PERUN `miejsce` albo pozycja ze zgłoszenia u świadka),
postarzonego o czas od zgłoszenia, zamiast od celu.

Moduł niczego nie zmienia w alarmach. Gdy dzisiejsza reguła daje klucz czerwonego, liczy
obok klucz według dwóch wariantów i zapisuje ZMIANY stanu w obserwacje.db (kind
`czerwony_cien`):
  - „dzis”: obecny `fusion.red_key`,
  - „A”: nowa reguła; tropu brak w PERUN po CZERWONY_CIEN_CZEKAJ_S → jak dziś,
  - „B”: nowa reguła; tropu brak w PERUN po CZERWONY_CIEN_CZEKAJ_S → bez czerwonego z tego punktu.
Oba warianty: przez pierwsze CZERWONY_CIEN_CZEKAJ_S od punktu czekają na PERUN; PERUN
niedostępny → jak dziś; alert RCB 3. stopnia działa bez zmian (red_key sprawdza go pierwszy).
"""
from __future__ import annotations

import logging
import time
from datetime import datetime, timezone

from . import config, geo, stealth

log = logging.getLogger("czerwony_cien")

WARIANTY = ("dzis", "A", "B")

status = {"enabled": config.CZERWONY_CIEN_WLACZONY, "mode": "shadow", "zmiany": 0, "rozne": 0,
          "ostatni": None, "bledy": 0}

_stan: dict[tuple[str, str, str], bool] = {}         # (typ, region, wariant) → czerwony?
_pierwszy: dict[str, float] = {}                     # track_id → pierwszy punkt (s epoki)


def _perun():
    from .collectors import perun
    return perun


def _swiadek_pozycja(lat: float, lon: float, now: float) -> dict | None:
    """Najnowsza pozycja ze zgłoszenia w kanałach (z lat/lon) w okolicy punktu."""
    if not config.SWIADEK_WLACZONY:
        return None
    from . import swiadek
    w = swiadek.ocen_punkt(lat, lon, list(swiadek._posty), now - 15 * 60, now)
    p = w.get("pozycja_zgloszenia")
    if not p or p.get("lat") is None:
        return None
    return {"lat": p["lat"], "lon": p["lon"], "t": float(p["t"]), "zrodlo": "swiadek",
            "nazwa": p.get("nazwa"), "post": p.get("post")}


def _punkt_perun(p: dict | None, zrodlo: str) -> dict | None:
    if not isinstance(p, dict) or p.get("lat") is None or not isinstance(p.get("t"), (int, float)):
        return None
    return {"lat": float(p["lat"]), "lon": float(p["lon"]), "t": p["t"] / 1000.0, "zrodlo": zrodlo,
            "nazwa": p.get("nazwa")}


def baza(tid: str, lat: float, lon: float, od: float, now: float, perun_mod=None) -> tuple[str, dict | None]:
    """Skąd liczyć czas dolotu dla tropu. Zwraca (stan, pozycja odniesienia).

    stan: perun_niedostepny | czeka | brak_w_perun | miejsce | z_miejsca | bez_miejsca | perun_bez_pola
    """
    perun_mod = perun_mod or _perun()
    st = getattr(perun_mod, "status", {}) or {}
    if not (st.get("ok") and now - (st.get("last") or 0) <= config.WERYF_PERUN_SWIEZY_S):
        return "perun_niedostepny", None
    obj = (getattr(perun_mod, "ostatnie", None) or {}).get(tid)
    if not obj:
        return ("czeka" if now - od < config.CZERWONY_CIEN_CZEKAJ_S else "brak_w_perun"), None
    poz = obj.get("pozycja")
    if poz is None:
        return "perun_bez_pola", None            # stary format PERUN-a — jak dziś
    miejsce = _punkt_perun(obj.get("miejsce"), "perun_miejsce")
    if poz == "miejsce" and miejsce and now - miejsce["t"] <= config.CZERWONY_CIEN_MIEJSCE_MAX_S:
        return "miejsce", miejsce
    kandydaci = [p for p in (miejsce, _swiadek_pozycja(lat, lon, now)) if p]
    if not kandydaci:
        return "bez_miejsca", None
    return "z_miejsca", max(kandydaci, key=lambda p: p["t"])


def _odl_regionu(typ: str, region: str, lat: float, lon: float) -> float | None:
    if typ == "woj":
        return geo.dist_to_voiv_km(lat, lon, region)
    from . import powiaty
    return powiaty.odleglosci(lat, lon).get(region)


def _predkosc(d: dict) -> float:
    if d.get("speed_kmh"):
        return float(d["speed_kmh"])
    if d.get("jet"):
        return config.NEPTUN_JET_SPEED_KMH
    return float(config.NEPTUN_TYPE_SPEED_KMH.get((d.get("type") or "").lower(), 180))


def przeksztalc(s: dict, typ: str, region: str, wariant: str, now: float, slad: dict,
                perun_mod=None) -> dict | None:
    """Sygnał według wariantu: ten sam (jak dziś), kopia z odległością i ETA od miejsca drona,
    albo None (punkt w tym wariancie nie otwiera czerwonego)."""
    if wariant == "dzis" or s.get("source") != "neptun" or s.get("event_type") == "neptun_wave":
        return s
    from . import fusion
    d = s.get("details") or {}
    tid = d.get("track_id")
    if not tid or d.get("lat") is None or not fusion.red_key([s], datetime.fromtimestamp(now, timezone.utc)):
        return s                                 # tylko punkty, które dziś same otwierają czerwony
    ts = fusion._parse_ts(s.get("ts"))
    od = min(_pierwszy.setdefault(tid, now), ts.timestamp() if ts else now)
    stan, b = baza(tid, float(d["lat"]), float(d["lon"]), od, now, perun_mod)
    slad[tid] = {"stan": stan, **({"baza": {k: b[k] for k in ("zrodlo", "nazwa", "lat", "lon", "t") if k in b}}
                                   if b else {})}
    if stan in ("perun_niedostepny", "perun_bez_pola"):
        return s
    if stan == "czeka":
        return None
    if stan == "brak_w_perun":
        return s if wariant == "A" else None
    if stan == "bez_miejsca":
        return None
    km0 = _odl_regionu(typ, region, b["lat"], b["lon"])
    if km0 is None:
        return s
    v = _predkosc(d)
    km = round(max(0.0, km0 - v * max(0.0, now - b["t"]) / 3600.0), 1)
    eta = geo.eta_minutes(km, v, d.get("eta_buffer_min", config.NEPTUN_ETA_BUFFER_MIN))
    slad[tid].update(km=km, eta=eta, km_punktu=d.get("dist_km"))
    return {**s, "details": {**d, "dist_km": km, "eta_border_min": eta,
                             # od miejsca drona — nie „pozycja rejonowa na cel”
                             "position_approximate": False, "area_only": False}}


def klucze(typ: str, region: str, signals: list[dict], now: float, perun_mod=None) -> dict:
    """{wariant: klucz czerwonego albo None} oraz ślad decyzji po tropach."""
    from . import fusion
    ref = datetime.fromtimestamp(now, timezone.utc)
    wynik, slad = {}, {}
    for w in WARIANTY:
        sygn = [x for x in (przeksztalc(s, typ, region, w, now, slad, perun_mod) for s in signals) if x]
        wynik[w] = fusion.red_key(sygn, ref)
    return {"klucze": wynik, "slad": slad}


def ocen_regiony(typ: str, regiony: dict[str, tuple[list[dict], dict | None]], now: float | None = None,
                 perun_mod=None) -> None:
    """Wywoływane po każdym przeliczeniu na żywo: {region: (sygnały, klucz dzisiejszy)}."""
    if not (config.CZERWONY_CIEN_WLACZONY and config.IS_WRITER):
        return
    now = now or time.time()
    try:
        aktywne = {r for r, (_, k) in regiony.items() if k}
        sledzone = {r for (t, r, _) in _stan if t == typ and _stan[(t, r, "dzis")]}
        for region in aktywne | sledzone:
            sygn, k = regiony.get(region, ([], None))
            if k:
                ocena = klucze(typ, region, sygn, now, perun_mod)
            else:
                ocena = {"klucze": {w: None for w in WARIANTY}, "slad": {}}
            _zapisz_zmiany(typ, region, ocena, now)
        for tid in [t for t, x in _pierwszy.items() if now - x > 3600]:
            _pierwszy.pop(tid, None)
    except Exception as exc:                     # noqa: BLE001 — cień nie może psuć alarmów
        status["bledy"] += 1
        log.warning("czerwony_cien: %r", exc)


def _zapisz_zmiany(typ: str, region: str, ocena: dict, now: float) -> None:
    kl = ocena["klucze"]
    stany = {w: bool(kl[w]) for w in WARIANTY}
    if all(_stan.get((typ, region, w), False) == stany[w] for w in WARIANTY):
        return
    for w in WARIANTY:
        _stan[(typ, region, w)] = stany[w]
    rozne = len(set(stany.values())) > 1
    status["zmiany"] += 1
    status["rozne"] += int(rozne)
    status["ostatni"] = {"typ": typ, "region": region, **stany, "at": now}
    dane = {"typ": typ, "region": region, "czerwony": stany, "rozne": rozne,
            "klucze": {w: ({k: kl[w].get(k) for k in ("powod", "track_id", "km", "eta_min", "zrodlo")}
                           if kl[w] else None) for w in WARIANTY},
            "tropy": ocena["slad"]}
    stealth.record("czerwony_cien", f"{typ}:{region}:{int(now)}", dane, ts=now)
