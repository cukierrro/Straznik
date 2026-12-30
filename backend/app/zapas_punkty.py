"""Żółty z zapasu obiektów na czas awarii NEPTUN-a (decyzje usera 21.12.2026).

Reguła (przeliczona na 21.11–21.12.2026, dobrana na pierwszej połowie, sprawdzona na drugiej:
29 z 38 żółtych i 9 z 9 czerwonych, które dał wtedy NEPTUN, 3 z 39 włączeń fałszywych,
mediana 0,8 min przed nim, najgorzej 42 min po): jeden z kanałów KANALY podaje w bieżącym
wpisie miejscowość — cel lotu albo miejsce drona — do ZAPAS_OBIEKTY_KM od województwa. Sam cel
się nie liczy, gdy wpis mówi, że obiekt leci dopiero z dalszego obwodu („з Рівненщини”): dron
jest wtedy dużo dalej niż cel (dwa z pięciu fałszywych w pierwszej wersji reguły).
Tylko lubelskie i podkarpackie. Ważne tyle, ile obiekt na mapie zapasu: 20 min, odrzutowy
i rakieta 12 min; kolejny wpis przedłuża.

Rakieta na obwód przy granicy (decyzja usera 30.12.2026, po pierwszej prawdziwej awarii): wpis „rakiety na
Львівщину / Волинь / Закарпаття” bez miejscowości też daje żółty — województwu, z którym obwód graniczy,
i powiatom do ZAPAS_POWIATY_KM od obwodu. Rola „obwod”, nazwa = obwód (klucz jak w UA_ALERT_OBLASTS).

Cel to KIERUNEK, nie miejsce drona, więc:
  - sygnał ma stałe punkty równe progowi żółtego, bez czasu dolotu i bez współrzędnych,
  - nie otwiera czerwonego: ma znacznik `zapas`, a fusion.compute_state przy czerwonym liczy
    poziom drugi raz bez takich sygnałów (także razem z RCB, RSO i alarmami UA),
  - nie przechodzi do sąsiednich województw.

Powiaty (telefony słuchają tematów powiatów): ta sama reguła, ale do granicy POWIATU i do
ZAPAS_POWIATY_KM. Nie wynika z sygnału województwa — idzie osobnym sygnałem `zapas_pow` bez
województwa i bez punktów, z listą powiatów i odległości; punkty (próg żółtego powiatu, najwyżej
jeden taki sygnał naraz) nadaje dopiero powiaty.na_powiaty. Na wynik województwa nie wpływa.

Moduł dostaje meldunki od zapasu obiektów przez main — sam kanałów nie czyta. Bierze tylko
wpisy z czasu awarii: restart serwera nie może zamienić starych wpisów w nowe powiadomienie.
Wyłącznik: STRAZNIK_ZAPAS_OBIEKTY_ZOLTY=0 (sama mapa zostaje).
"""
from __future__ import annotations

import hashlib
import logging
from datetime import datetime, timezone

from . import config, db, fusion, geo, zapas_obiekty

log = logging.getLogger("zapas_punkty")

KANALY = zapas_obiekty.KANALY_REGULY
WOJ = ("lubelskie", "podkarpackie")
MARGINES_S = 120        # awarię widać z opóźnieniem, więc wpis sprzed chwili jeszcze się liczy
ODNOW_S = 20            # na tyle przed końcem ważności zapisujemy przedłużenie

status = {"enabled": config.ZAPAS_OBIEKTY_ZOLTY, "sygnaly": 0, "otwarte": {}, "sygnaly_pow": 0, "powiatow": 0}
_otwarte: dict[str, dict] | None = None      # województwo → {od, do} ważnego sygnału
_otwarte_pow: dict[str, dict] = {}           # TERYT → {od, do}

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


def _co(d: dict) -> str:
    if d["rola"] == "obwod":                  # rakieta na obwód przy granicy, bez miejscowości
        return f"{config.ZAPAS_PREFIKS}{rodzaj(d)}, kierunek lotu: {obwod_pl(d['nazwa'])}"
    co = "kierunek lotu" if d["rola"] == "cel" else "w okolicy"
    return f"{config.ZAPAS_PREFIKS}{rodzaj(d)}, {co}: {po_polsku(d['nazwa'])}"


def tytul(d: dict, woj: str) -> str:
    """Treść sygnału i pierwszej linii powiadomienia. `d` = details sygnału."""
    gdzie = "przy granicy" if d["dist_km"] < 1 else f"ok. {round(d['dist_km'])} km"
    return f"{_co(d)} (woj. {woj} — {gdzie})"


def tytul_pow(d: dict, km: float) -> str:
    """To samo dla powiatu. Układ rozpoznaje i tłumaczy frontend/panel-powiaty.js (tytulSygnalu)."""
    gdzie = "przy granicy powiatu" if km < 1 else f"ok. {round(km)} km od powiatu"
    return f"{_co(d)} ({gdzie})"


RAKIETY = ("missile", "ballistic")


def obwod_rakiety(m: dict) -> str | None:
    """Obwód przy granicy z wpisu o rakiecie, gdy wpis nie podaje miejscowości przy Polsce."""
    o = m["o"]
    if not config.ZAPAS_RAKIETY_OBWOD or o.get("typ") not in RAKIETY:
        return None
    ob = o.get("obwod_cel") or o.get("obwod")
    return ob if ob in config.ZAPAS_RAKIETY_OBWODY else None


def obwod_pl(ob: str) -> str:
    """„obwód lwowski” — mianownik z tabeli UA_OBLAST_PL („lwowskim”)."""
    return "obwód " + config.UA_OBLAST_PL.get(ob, ob).removesuffix("m")


def kandydat(m: dict, woj: str) -> dict | None:
    """Meldunek {kanal, nr, t, ttl, o} → najbliższa województwu miejscowość z TEGO wpisu."""
    if m["kanal"] not in KANALY:
        return None
    o, naj = m["o"], None
    for rola, p in zapas_obiekty.miejsca_wpisu(m):
        km = geo.dist_to_voiv_km(p["lat"], p["lon"], woj)
        if km is not None and km <= config.ZAPAS_OBIEKTY_KM and (naj is None or km < naj["dist_km"]):
            naj = {"rola": rola, "nazwa": p["nazwa"], "dist_km": round(km, 1)}
    if naj is None:
        ob = obwod_rakiety(m)
        if ob and config.UA_ALERT_OBLASTS.get(ob, {}).get(woj) == 0:
            naj = {"rola": "obwod", "nazwa": ob, "dist_km": 0.0}
    return naj and {**naj, "typ": o["typ"], "jet": bool(o["jet"]), "kanal": m["kanal"], "nr": m["nr"],
                    "t": m["t"], "do": m["t"] + m["ttl"]}


_tercs: tuple[str, ...] = ()


def _powiaty_w_zasiegu(p: dict) -> dict[str, float]:
    """TERYT → km dla powiatów lubelskiego i podkarpackiego do ZAPAS_POWIATY_KM od miejsca."""
    global _tercs
    from . import powiaty
    _tercs = _tercs or tuple(t for t, x in powiaty.powiaty().items() if x["woj"] in WOJ)
    odl = powiaty.odleglosci(p["lat"], p["lon"])
    return {t: round(odl[t], 1) for t in _tercs if odl.get(t, 999) <= config.ZAPAS_POWIATY_KM}


def kandydaci_pow(m: dict) -> list[dict]:
    """Meldunek → miejscowości z TEGO wpisu z powiatami w zasięgu."""
    if m["kanal"] not in KANALY:
        return []
    o, out = m["o"], []
    for rola, p in zapas_obiekty.miejsca_wpisu(m):
        pow_ = _powiaty_w_zasiegu(p)
        if pow_:
            out.append({"rola": rola, "nazwa": p["nazwa"], "typ": o["typ"], "jet": bool(o["jet"]), "kanal": m["kanal"],
                        "nr": m["nr"], "t": m["t"], "do": m["t"] + m["ttl"], "powiaty": pow_})
    ob = None if out else obwod_rakiety(m)
    if ob:
        pow_ = _powiaty_przy_obwodzie(ob)
        if pow_:
            out.append({"rola": "obwod", "nazwa": ob, "typ": o["typ"], "jet": bool(o["jet"]), "kanal": m["kanal"],
                        "nr": m["nr"], "t": m["t"], "do": m["t"] + m["ttl"], "powiaty": pow_})
    return out


def _powiaty_przy_obwodzie(ob: str) -> dict[str, float]:
    """TERYT → km od obwodu dla powiatów lubelskiego i podkarpackiego do ZAPAS_POWIATY_KM."""
    from . import powiaty
    return {t: round(x["obw"][ob], 1) for t, x in powiaty.powiaty().items()
            if x["woj"] in WOJ and (x.get("obw") or {}).get(ob, 999) <= config.ZAPAS_POWIATY_KM}


def _wczytaj(teraz: float) -> tuple[dict[str, dict], dict[str, dict]]:
    """Po restarcie: ważne sygnały z bazy, bez końca — (województwa, powiaty)."""
    woj: dict[str, dict] = {}
    pow_: dict[str, dict] = {}
    for s in sorted(db.events_since(60, ("zapas_obiekt", "zapas_pow", "zapas_koniec")), key=lambda x: (x["ts"], x["id"])):
        w, d = s.get("voivodeship"), s.get("details") or {}
        if s["event_type"] == "zapas_koniec":
            pow_.clear() if w is None else woj.pop(w, None)
            continue
        do = datetime.fromisoformat(d["do"]).timestamp()
        if do <= teraz:
            continue
        cele, klucze = (pow_, d.get("powiaty") or {}) if s["event_type"] == "zapas_pow" else (woj, (w,))
        for k in klucze:
            cele[k] = {"od": cele.get(k, {}).get("od") or datetime.fromisoformat(s["ts"]).timestamp(),
                       "do": max(do, cele.get(k, {}).get("do", 0))}
    return woj, pow_


async def _krok_pow(meldunki: list[dict], awaria_od: float, teraz: float) -> None:
    """Powiaty: jeden wpis kanału = najwyżej jeden sygnał na miejscowość, ze wszystkimi powiatami,
    które go teraz potrzebują (jeszcze bez żółtego albo tuż przed końcem ważności)."""
    naj: dict[str, tuple] = {}
    for m in meldunki:
        if m["t"] + m["ttl"] <= teraz:
            continue
        for k in kandydaci_pow(m):
            for t, km in k["powiaty"].items():
                x = _otwarte_pow.get(t)
                if x and (x["do"] - teraz > ODNOW_S or k["do"] <= x["do"]):
                    continue
                if m["t"] < (min(awaria_od, x["od"]) if x else awaria_od) - MARGINES_S:
                    continue
                if t not in naj or (k["do"], -km) > (naj[t][0]["do"], -naj[t][1]):
                    naj[t] = (k, km)
    grupy: dict[tuple, tuple[dict, dict]] = {}
    for t, (k, km) in naj.items():
        grupy.setdefault((k["kanal"], k["nr"], k["rola"], k["nazwa"]), (k, {}))[1][t] = km
    for (kanal, nr, rola, nazwa), (k, pow_) in grupy.items():
        for t in pow_:
            _otwarte_pow[t] = {"od": _otwarte_pow.get(t, {}).get("od") or teraz, "do": k["do"]}
        d = {"zapas": 1.0, "rola": rola, "nazwa": nazwa, "typ": k["typ"], "jet": k["jet"], "kanal": kanal,
             "post": nr, "meldunek": _iso(k["t"]), "do": _iso(k["do"]), "powiaty": dict(sorted(pow_.items()))}
        skrot = hashlib.sha256(",".join(sorted(pow_)).encode()).hexdigest()[:10]
        if await fusion.ingest(source="zapas", event_type="zapas_pow", voivodeship=None, points=0.0,
                               title=f"{_co(d)} (powiaty: {len(pow_)})", details=d,
                               dedup_key=f"zapas_pow:{kanal}/{nr}:{rola}:{nazwa}:{skrot}"):
            status["sygnaly_pow"] += 1


async def krok(meldunki: list[dict], awaria_od: float | None, neptun_wrocil: bool, teraz: float) -> None:
    """Wołane co kilka sekund. `awaria_od` = początek awarii, gdy zapas jest włączony."""
    global _otwarte, _otwarte_pow
    if _otwarte is None:
        _otwarte, _otwarte_pow = _wczytaj(teraz)
    for zbior in (_otwarte, _otwarte_pow):
        for w in [w for w, x in zbior.items() if x["do"] <= teraz]:
            del zbior[w]
    status["powiatow"] = len(_otwarte_pow)
    status["otwarte"] = {w: _iso(x["do"]) for w, x in _otwarte.items()}
    if awaria_od is None:
        if neptun_wrocil:                     # NEPTUN znów działa: jego obiekty punktują same
            for w in list(_otwarte):
                x = _otwarte.pop(w)
                await fusion.ingest(source="zapas", event_type="zapas_koniec", voivodeship=w, points=0.0,
                                    title="NEPTUN znów działa — koniec danych zapasowych", details={},
                                    dedup_key=f"zapas_koniec:{w}:{round(x['do'])}")
            if _otwarte_pow:
                do = max(x["do"] for x in _otwarte_pow.values())
                _otwarte_pow = {}
                await fusion.ingest(source="zapas", event_type="zapas_koniec", voivodeship=None, points=0.0,
                                    title="NEPTUN znów działa — koniec danych zapasowych (powiaty)", details={},
                                    dedup_key=f"zapas_koniec:pow:{round(do)}")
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
    await _krok_pow(meldunki, awaria_od, teraz)
