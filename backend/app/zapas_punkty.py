"""Żółty z zapasu obiektów na czas awarii NEPTUN-a (decyzja usera 21.12.2026).

Reguła (przeliczona na 21.11–21.12.2026, dobrana na pierwszej połowie, sprawdzona na drugiej:
25 z 38 żółtych i 9 z 9 czerwonych, które dał wtedy NEPTUN, 5 z 36 włączeń fałszywych,
mediana 0,7 min przed nim): jeden główny kanał (kpszsu albo kudy_letyt) podaje w bieżącym
wpisie miejscowość — cel lotu albo miejsce drona — do ZAPAS_OBIEKTY_KM od województwa.
Tylko lubelskie i podkarpackie. Ważne tyle, ile obiekt na mapie zapasu: 20 min, odrzutowy
i rakieta 12 min; kolejny wpis przedłuża.

Cel to KIERUNEK, nie miejsce drona, więc:
  - sygnał ma stałe punkty równe progowi żółtego, bez czasu dolotu i bez współrzędnych,
  - nie otwiera czerwonego: ma znacznik `zapas`, a fusion.compute_state przy czerwonym liczy
    poziom drugi raz bez takich sygnałów (także razem z RCB, RSO i alarmami UA),
  - nie przechodzi do sąsiednich województw ani na powiaty (powiaty.na_powiaty).

Moduł dostaje meldunki od zapasu obiektów przez main — sam kanałów nie czyta. Bierze tylko
wpisy z czasu awarii: restart serwera nie może zamienić starych wpisów w nowe powiadomienie.
Wyłącznik: STRAZNIK_ZAPAS_OBIEKTY_ZOLTY=0 (sama mapa zostaje).
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone

from . import config, db, fusion, geo

log = logging.getLogger("zapas_punkty")

KANALY = ("kpszsu", "kudy_letyt")
WOJ = ("lubelskie", "podkarpackie")
MARGINES_S = 120        # awarię widać z opóźnieniem, więc wpis sprzed chwili jeszcze się liczy
ODNOW_S = 20            # na tyle przed końcem ważności zapisujemy przedłużenie

status = {"enabled": config.ZAPAS_OBIEKTY_ZOLTY, "sygnaly": 0, "otwarte": {}}
_otwarte: dict[str, dict] | None = None      # województwo → {od, do} ważnego sygnału

_TR = {"а": "a", "б": "b", "в": "w", "г": "h", "ґ": "g", "д": "d", "е": "e", "є": "je", "ж": "ż",
       "з": "z", "и": "y", "і": "i", "ї": "ji", "й": "j", "к": "k", "л": "l", "м": "m", "н": "n",
       "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u", "ф": "f", "х": "ch", "ц": "c",
       "ч": "cz", "ш": "sz", "щ": "szcz", "ь": "", "ю": "ju", "я": "ja", "'": "", "’": "", "ʼ": ""}


def _iso(t: float) -> str:
    return datetime.fromtimestamp(t, timezone.utc).isoformat(timespec="seconds")


def po_polsku(nazwa: str) -> str:
    """Nazwa miejscowości łacinką — ta sama tabela co translit() w frontend/app.js."""
    out = ""
    for ch in nazwa or "":
        t = _TR.get(ch.lower())
        out += ch if t is None else t if ch == ch.lower() else t[:1].upper() + t[1:]
    return out


def rodzaj(o: dict) -> str:
    return ("Dron odrzutowy" if o.get("jet") else
            {"uav": "Dron", "missile": "Rakieta", "ballistic": "Rakieta balistyczna"}.get(o.get("typ"), "Obiekt"))


def tytul(d: dict, woj: str) -> str:
    """Treść sygnału i pierwszej linii powiadomienia. `d` = details sygnału."""
    co = "kierunek lotu" if d["rola"] == "cel" else "w okolicy"
    gdzie = "przy granicy" if d["dist_km"] < 1 else f"ok. {round(d['dist_km'])} km"
    return f"{config.ZAPAS_PREFIKS}{rodzaj(d)}, {co}: {po_polsku(d['nazwa'])} (woj. {woj} — {gdzie})"


def kandydat(m: dict, woj: str) -> dict | None:
    """Meldunek {kanal, nr, t, ttl, o} → najbliższa województwu miejscowość z TEGO wpisu."""
    if m["kanal"] not in KANALY:
        return None
    o, naj = m["o"], None
    for rola in ("miejsce", "cel"):
        p = o.get(rola)
        if not p or p["t"] != m["t"]:         # starszy cel tego samego obiektu się nie liczy
            continue
        km = geo.dist_to_voiv_km(p["lat"], p["lon"], woj)
        if km is not None and km <= config.ZAPAS_OBIEKTY_KM and (naj is None or km < naj["dist_km"]):
            naj = {"rola": rola, "nazwa": p["nazwa"], "dist_km": round(km, 1)}
    return naj and {**naj, "typ": o["typ"], "jet": bool(o["jet"]), "kanal": m["kanal"], "nr": m["nr"],
                    "t": m["t"], "do": m["t"] + m["ttl"]}


def _wczytaj(teraz: float) -> dict[str, dict]:
    """Po restarcie: ważne sygnały z bazy, bez końca."""
    out: dict[str, dict] = {}
    for s in sorted(db.events_since(60, ("zapas_obiekt", "zapas_koniec")), key=lambda x: (x["ts"], x["id"])):
        w, d = s.get("voivodeship"), s.get("details") or {}
        if s["event_type"] == "zapas_koniec":
            out.pop(w, None)
            continue
        do = datetime.fromisoformat(d["do"]).timestamp()
        if do > teraz:
            out[w] = {"od": out.get(w, {}).get("od") or datetime.fromisoformat(s["ts"]).timestamp(), "do": do}
    return out


async def krok(meldunki: list[dict], awaria_od: float | None, neptun_wrocil: bool, teraz: float) -> None:
    """Wołane co kilka sekund. `awaria_od` = początek awarii, gdy zapas jest włączony."""
    global _otwarte
    if _otwarte is None:
        _otwarte = _wczytaj(teraz)
    for w in [w for w, x in _otwarte.items() if x["do"] <= teraz]:
        del _otwarte[w]
    status["otwarte"] = {w: _iso(x["do"]) for w, x in _otwarte.items()}
    if awaria_od is None:
        if neptun_wrocil:                     # NEPTUN znów działa: jego obiekty punktują same
            for w in list(_otwarte):
                x = _otwarte.pop(w)
                await fusion.ingest(source="zapas", event_type="zapas_koniec", voivodeship=w, points=0.0,
                                    title="NEPTUN znów działa — koniec danych zapasowych", details={},
                                    dedup_key=f"zapas_koniec:{w}:{round(x['do'])}")
        return
    if not config.ZAPAS_OBIEKTY_ZOLTY:
        return
    for w in WOJ:
        x = _otwarte.get(w)
        if x and x["do"] - teraz > ODNOW_S:
            continue
        # ważny sygnał z bazy = awaria trwała już przed restartem, więc starsze wpisy
        # mogą go przedłużyć (ale nie mogą zacząć nowego)
        od = min(awaria_od, x["od"]) if x else awaria_od
        kand = [k for m in meldunki if m["t"] >= od - MARGINES_S and m["t"] + m["ttl"] > teraz
                for k in [kandydat(m, w)] if k]
        if not kand:
            continue
        k = max(kand, key=lambda c: (c["do"], -c["dist_km"]))
        if x and k["do"] <= x["do"]:
            continue
        d = {"zapas": 1.0, "rola": k["rola"], "nazwa": k["nazwa"], "dist_km": k["dist_km"],
             "typ": k["typ"], "jet": k["jet"], "kanal": k["kanal"], "post": k["nr"],
             "meldunek": _iso(k["t"]), "do": _iso(k["do"])}
        _otwarte[w] = {"od": x["od"] if x else teraz, "do": k["do"]}
        if await fusion.ingest(source="zapas", event_type="zapas_obiekt", voivodeship=w,
                               points=config.THRESHOLD_ELEVATED, title=tytul(d, w), details=d,
                               dedup_key=f"zapas_obiekt:{w}:{k['kanal']}/{k['nr']}"):
            status["sygnaly"] += 1
            log.warning("zapas obiektów: żółty dla woj. %s (%s)", w, d["nazwa"])
