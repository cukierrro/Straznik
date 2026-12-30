"""Czerwony z zapasu obiektów — TYLKO ZAPIS (tryb cienia, decyzja usera 21.12.2026).

Pytanie na za kilka tygodni: czy w awarii NEPTUN-a zapas mógłby sam zapalić czerwony? Na historii
21.11–21.12.2026 warunek „dwa różne kanały w 10 minut podały miejscowość (cel lotu albo miejsce)
do 40 km od województwa” złapał 14 z 25 czerwonych i 2 razy na 16 włączył się bez czerwonego,
ale 25 czerwonych to tylko 12 nocy — za mało na decyzję.

Dlatego warunek liczy się cały czas, także gdy NEPTUN działa, a wynik idzie wyłącznie do
dziennika obserwacji (obserwacje.db, rodzaj „zapas_czerwony”). Bez punktów, powiadomień i pola
w publicznym stanie: moduł nie importuje fusion, notify, db ani powiaty. Porównanie z prawdziwymi
czerwonymi: scripts/porownaj_zapas_czerwony.py. Wyłącznik: STRAZNIK_ZAPAS_CZERWONY=0.
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone

from . import config, geo, stealth
from .zapas_obiekty import KANALY_REGULY, POTWIERDZAJACE, miejsca_wpisu

log = logging.getLogger("zapas_czerwony")

WOJ = ("lubelskie", "podkarpackie")

status = {"enabled": config.ZAPAS_CZERWONY_CIEN, "mode": "shadow", "epizody": 0, "ostatni": None, "otwarte": {}}
_widziane: dict[tuple, float] = {}               # (kanał, wpis, rola, nazwa) → czas wpisu
_blisko: dict[str, list[dict]] = {w: [] for w in WOJ}      # meldunki do ZAPAS_CZERWONY_KM z ostatnich minut
_otwarte: dict[str, dict] = {}                   # województwo → trwający epizod


def _iso(t: float) -> str:
    return datetime.fromtimestamp(t, timezone.utc).isoformat(timespec="seconds")


def _zamknij(woj: str, teraz: float) -> None:
    e = _otwarte.pop(woj)
    stealth.record("zapas_czerwony", f"{e['klucz']}:koniec",
                   {"woj": woj, "zdarzenie": "koniec", "klucz": e["klucz"], "od": _iso(e["od"]), "do": _iso(e["do"]),
                    "km": e["km"], "meldunkow": e["ile"]}, ts=teraz)


def krok(meldunki: list[dict], neptun_zyje: bool, teraz: float) -> None:
    """Wołane co kilka sekund z listą świeżych meldunków zapasu obiektów."""
    if not config.ZAPAS_CZERWONY_CIEN:
        return
    okno = config.ZAPAS_CZERWONY_OKNO_S
    # Para = dwa różne kanały, z których co najmniej jeden jest kanałem reguły; kanał potwierdzający
    # (30.12.2026) może być tylko drugim — dwa potwierdzające razem nie otwierają.
    for m in sorted((m for m in meldunki if m["kanal"] in KANALY_REGULY or m["kanal"] in POTWIERDZAJACE), key=lambda m: m["t"]):
        for rola, p in miejsca_wpisu(m):
            klucz = (m["kanal"], m["nr"], rola, p["nazwa"])
            if klucz in _widziane:
                continue
            _widziane[klucz] = m["t"]
            for w in WOJ:
                km = geo.dist_to_voiv_km(p["lat"], p["lon"], w)
                if km is None or km > config.ZAPAS_CZERWONY_KM:
                    continue
                n = {"t": m["t"], "do": m["t"] + m["ttl"], "kanal": m["kanal"], "nr": m["nr"], "rola": rola,
                     "nazwa": p["nazwa"], "km": round(km, 1)}
                drugi = [x for x in _blisko[w] if x["kanal"] != n["kanal"] and abs(n["t"] - x["t"]) <= okno
                         and (n["kanal"] in KANALY_REGULY or x["kanal"] in KANALY_REGULY)]
                _blisko[w].append(n)
                if drugi:
                    _epizod(w, n, max(drugi, key=lambda x: x["t"]), neptun_zyje, teraz)
    for w in [w for w, e in _otwarte.items() if e["do"] <= teraz]:
        _zamknij(w, teraz)
    for w in WOJ:
        _blisko[w][:] = [x for x in _blisko[w] if teraz - x["t"] <= okno + 60]
    for k in [k for k, t in _widziane.items() if teraz - t > 3600]:
        del _widziane[k]
    status["otwarte"] = {w: _iso(e["do"]) for w, e in _otwarte.items()}


def _epizod(woj: str, n: dict, drugi: dict, neptun_zyje: bool, teraz: float) -> None:
    pozny = max(n, drugi, key=lambda x: x["t"])      # warunek spełnia dopiero późniejszy wpis
    e = _otwarte.get(woj)
    if e and pozny["t"] <= e["do"]:
        e.update(do=max(e["do"], pozny["do"]), km=min(e["km"], n["km"]), ile=e["ile"] + 1)
        return
    if e:
        _zamknij(woj, teraz)
    klucz = f"{woj}:{pozny['kanal']}/{pozny['nr']}"
    _otwarte[woj] = {"klucz": klucz, "od": pozny["t"], "do": pozny["do"], "km": min(n["km"], drugi["km"]), "ile": 2}
    pola = ("kanal", "nr", "rola", "nazwa", "km")
    if stealth.record("zapas_czerwony", klucz,
                      {"woj": woj, "zdarzenie": "poczatek", "klucz": klucz, "od": _iso(pozny["t"]), "do": _iso(pozny["do"]),
                       "zauwazono": _iso(teraz), "neptun_dziala": bool(neptun_zyje),
                       "meldunki": [{**{k: x[k] for k in pola}, "t": _iso(x["t"])} for x in sorted((drugi, n), key=lambda x: x["t"])]},
                      ts=teraz):
        status["epizody"] += 1
        status["ostatni"] = {"woj": woj, "od": _iso(pozny["t"])}
        log.info("czerwony z zapasu (tylko zapis): %s", klucz)
