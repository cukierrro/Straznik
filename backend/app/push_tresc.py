"""Pole `tresc` w pushu: dane nagłówka zamiast gotowego zdania (docs/PROJEKT_PUSH_Z_DANYMI.md).

Serwer dalej wysyła polski `headline` — zapas dla starszych aplikacji, iPhone'ów bez
rozszerzenia i telefonów ustawionych na polski. Obok idzie zwarty JSON z rodzajem
nagłówka i liczbami, z którego telefon w innym języku składa zdanie według
`frontend/push-teksty.json`. Zmiana brzmienia polskiego zdania na serwerze nie wyłącza
już po cichu tłumaczenia, bo telefon zdań nie rozpoznaje.

Funkcje `naglowek_woj`, `naglowek_pow`, `rcb` i `ponowienie` idą krok w krok za
`notify.alarm_headline`, `powiaty.naglowek`, `notify.naglowek_rcb` i
`notify.naglowek_ponowienia`. Przed wysyłką `pole` składa z danych polski szablon
i porównuje go z nagłówkiem serwera znak w znak — przy różnicy pole nie idzie,
a telefon pokazuje polski nagłówek (jak dotąd). Pilnuje tego też
scripts/test_push_tresc.py, zanim cokolwiek trafi na serwer.

Schemat zmieniamy WYŁĄCZNIE addytywnie w `v: 1` (nowe klucze, nowe rodzaje `n`):
telefon nieznający rodzaju pokazuje polski nagłówek. `v: 2` tylko przy zmianie
znaczenia istniejących pól — inaczej wszystkie starsze telefony wracają do polskiego.
"""
import json
import logging
import re

from . import config

log = logging.getLogger("push_tresc")

WERSJA = 1
MAX_B = 400
JEZYKI = ("pl", "en", "uk")
RODZAJE = ("rcb", "rcb_spozniony", "neptun", "neptun_pow", "ua_obwod", "media", "kilka",
           "zapas_obwod", "zapas_obiekt", "zapas_obiekt_pow")   # zapas_*: od 1.8.24
PONOWIENIA = ("rcb", "blizej", "inne")

_szablony: dict | None = None


def szablony() -> dict:
    global _szablony
    if _szablony is None:
        _szablony = json.loads((config.FRONTEND_DIR / "push-teksty.json").read_text(encoding="utf-8"))
    return _szablony


_POLE = re.compile(r"\{(\w+)\}")


def _wstaw(szablon: str, par: dict) -> str:
    def podstaw(m):
        if m.group(1) not in par:
            raise KeyError(m.group(1))
        return str(par[m.group(1)])
    return _POLE.sub(podstaw, szablon)


def _baza(t: dict, jezyk: str, sz: dict) -> str:
    n, ng = t.get("n"), sz["naglowki"]
    if n == "rcb":
        return ng["rcb_" + {"woj": "woj", "pow": "pow"}[t["gdzie"]]][jezyk]
    if n == "rcb_spozniony":
        return _wstaw(ng["rcb_spozniony"][jezyk], t)
    if n in ("neptun", "neptun_pow"):
        ob = sz["obiekty"].get(t.get("o") or "", sz["obiekty"]["_"])[jezyk]
        par = {**t, "o": ob}
        if n == "neptun":
            s = _wstaw(ng["neptun_km" if "km" in t else "neptun"][jezyk], par)
            return s + (_wstaw(ng["neptun_eta"][jezyk], par) if "eta" in t else "")
        klucz = "neptun_pow_" + ("nad" if t.get("nad") == "1" else "km") + ("_wokol" if "wokol" in t else "")
        s = (_wstaw(ng["neptun_pow_ile"][jezyk], par) if "ile" in t else "") + _wstaw(ng[klucz][jezyk], par)
        return s + (_wstaw(ng["neptun_pow_eta"][jezyk], par) if "eta" in t else "")
    if n == "ua_obwod":
        obw = sz["obwody"].get(t["obw"], {}).get(jezyk, t["obw"])
        return _wstaw(ng["ua_obwod"][jezyk], {"obw": obw})
    if n in ("media", "kilka"):
        return ng[n][jezyk]
    if n in ("zapas_obwod", "zapas_obiekt", "zapas_obiekt_pow"):
        z = sz["zapas"]
        if n == "zapas_obwod":
            obw = sz["obwody"].get(t["obw"], {}).get(jezyk, t["obw"])
            return z["prefiks"][jezyk] + _wstaw(ng[n][jezyk], {"obw": obw})
        r = {"cel": "cel", "okol": "okol", "obwod": "cel"}[t["r"]]
        gdzie = ("woj_" if n == "zapas_obiekt" else "pow_") + ("przy" if t.get("przy") == "1" else "km")
        par = {**t, "rodzaj": z["rodzaj"].get(t.get("o") or "", z["rodzaj"]["_"])[jezyk], "co": z[r][jezyk],
               "gdzie": _wstaw(z[gdzie][jezyk], t)}
        if t["r"] == "obwod":
            par["m"] = z["obwod"][t["obw"]][jezyk]          # nieznany obwód = wyjątek → polski nagłówek
        return z["prefiks"][jezyk] + _wstaw(ng[n][jezyk], par)
    raise ValueError(f"nieznany rodzaj nagłówka: {n!r}")


def zloz(t: dict, jezyk: str, sz: dict | None = None) -> str:
    """Nagłówek złożony z `tresc` — to samo, co robi telefon. Wyjątek przy czymkolwiek
    nieznanym (telefon wtedy bierze `headline`)."""
    sz = sz or szablony()
    if not isinstance(t, dict) or t.get("v") != WERSJA or jezyk not in JEZYKI:
        raise ValueError("nieznana wersja albo język")
    p, pon = t.get("p"), sz["ponowienie"]
    if p == "rcb":
        return pon["prefiks"][jezyk] + _wstaw(pon["rcb"][jezyk], t)
    if p == "blizej":
        return pon["prefiks"][jezyk] + _wstaw(pon["blizej"][jezyk], t)
    if p == "inne":
        return pon["prefiks"][jezyk] + _baza(t, jezyk, sz)
    if p is not None:
        raise ValueError(f"nieznane ponowienie: {p!r}")
    return _baza(t, jezyk, sz)


# ── dane nagłówka, krok w krok za polskimi funkcjami ───────────────────────────
def _oficjalne(x: dict) -> bool:
    return x.get("event_type") in ("rso_alert", "rcb_alert")


def rcb(signals: list[dict], gdzie: str) -> dict:
    """Jak notify.naglowek_rcb; `gdzie` jak tam: „województwa” albo „powiatu”."""
    lista = [x for x in signals or [] if _oficjalne(x) and (x.get("counted_points") or 0) > 0]
    najnowszy = max(lista, key=lambda x: x.get("ts") or "", default=None)
    d = (najnowszy or {}).get("details") or {}
    opozn = d.get("opoznienie_min")
    if d.get("wyslano_godz") and isinstance(opozn, (int, float)) \
            and opozn > config.RED_PONOWIENIE_RCB_SPOZNIONY_MIN:
        return {"n": "rcb_spozniony", "godz": str(d["wyslano_godz"]), "min": str(round(opozn))}
    return {"n": "rcb", "gdzie": "pow" if gdzie == "powiatu" else "woj"}


def naglowek_woj(signals: list[dict]) -> dict | None:
    """Jak notify.alarm_headline."""
    counted = [x for x in signals or [] if (x.get("counted_points") or 0) > 0]
    counted.sort(key=lambda x: x.get("counted_points") or 0, reverse=True)
    if any(_oficjalne(x) for x in counted):
        return rcb(counted, "województwa")
    for x in counted:
        d = x.get("details") or {}
        if x.get("source") == "neptun":
            t = {"n": "neptun", "o": (d.get("type") or "").lower()}
            dist = d.get("distance_display_km") or d.get("dist_km")
            if dist:
                t["km"] = str(round(dist))
            if d.get("eta_alarm") and d.get("eta_border_min") is not None:
                t["eta"] = str(d["eta_border_min"])
            return t
        if x.get("event_type") in ("zapas_obiekt", "zapas_pow"):
            return zapas_obiekt(x)      # notify: tytuł sygnału (zapas_punkty.tytul / tytul_pow)
        if x.get("event_type") == "ua_alert_border" and d.get("oblast"):
            return {"n": "zapas_obwod" if d.get("zapas") else "ua_obwod", "obw": d["oblast"]}
        if x.get("source") == "media":
            return {"n": "media"}
    return {"n": "kilka"}


def zapas_obiekt(x: dict) -> dict | None:
    """Jak zapas_punkty.tytul (województwo) i tytul_pow (kopia sygnału na powiat, `dist_km` = km do
    powiatu). Bez rozpoznanego układu — brak pola (polski nagłówek, jak przed 1.8.24)."""
    from .zapas_punkty import po_polsku
    d = x.get("details") or {}
    if not d.get("rola") or d.get("dist_km") is None or not d.get("nazwa"):
        return None
    o = "jet" if d.get("jet") else d.get("typ") if d.get("typ") in ("uav", "missile", "ballistic") else "_"
    t = {"n": "zapas_obiekt" if x.get("event_type") == "zapas_obiekt" else "zapas_obiekt_pow", "o": o}
    if d["rola"] == "obwod":
        # rakieta na obwód przy granicy (1.8.29): klucz obwodu, nazwę w mianowniku składa telefon
        # (push-teksty.json → zapas.obwod); starsza aplikacja nie zna r = "obwod" i bierze polski nagłówek
        t.update(r="obwod", obw=d["nazwa"])
    else:
        t.update(r="cel" if d["rola"] == "cel" else "okol", m=po_polsku(d["nazwa"]))   # jak zapas_punkty._co
    if t["n"] == "zapas_obiekt":
        if not x.get("voivodeship"):
            return None
        t["woj"] = x["voivodeship"]
    if d["dist_km"] < 1:
        t["przy"] = "1"
    else:
        t["km"] = str(round(d["dist_km"]))
    return t


def neptun_pow(d: dict, km: float, eta) -> dict:
    """Jak powiaty._tytul_neptun — zapisywane przy kopii sygnału na powiat."""
    t = {"n": "neptun_pow", "o": (d.get("type") or "").lower()}
    if (d.get("count") or 1) > 1:
        t["ile"] = str(d["count"])
    if km <= 0.5:
        t["nad"] = "1"
    else:
        t["km"] = str(round(km))
    if eta is not None:
        t["eta"] = str(eta)
    return t


def naglowek_pow(signals: list[dict]) -> dict | None:
    """Jak powiaty.naglowek. Nagłówek z tytułu sygnału NEPTUN bierze dane zapisane
    przy jego kopii (`details.tresc`); bez nich — brak pola."""
    licz = sorted([x for x in signals or [] if (x.get("counted_points") or 0) > 0],
                  key=lambda x: x.get("counted_points") or 0, reverse=True)
    if any(_oficjalne(x) for x in licz):
        return rcb(licz, "powiatu")
    for x in licz:
        if x.get("source") == "neptun" and x.get("event_type") != "neptun_wave":
            if x.get("title"):
                t = (x.get("details") or {}).get("tresc")
                return dict(t) if isinstance(t, dict) else None
            return naglowek_woj([x])
    return naglowek_woj(signals)


def ponowienie(powod: dict, wew: dict | None) -> dict | None:
    """Jak notify.naglowek_ponowienia."""
    if powod.get("rodzaj") == "rcb":
        return {"p": "rcb", "st": str(powod.get("stopien"))}
    if powod.get("km") is not None:
        return {"p": "blizej", "pkm": str(round(powod["km"]))}
    return {**wew, "p": "inne"} if wew else None


def pole(t: dict | None, headline: str, eta_uwaga: bool = False) -> str | None:
    """Napis do `data["tresc"]` albo None. Nigdy nie rzuca: alarm idzie zawsze,
    najwyżej bez tego pola. Warunek: polski szablon = nagłówek serwera, znak w znak."""
    try:
        if not t:
            return None
        t = {"v": WERSJA, **t}
        if eta_uwaga:
            t["eta_uwaga"] = "1"
        pl = zloz(t, "pl")
        if pl != headline:
            log.warning("tresc: polski szablon ≠ nagłówek (%r ≠ %r) — bez pola", pl, headline)
            return None
        s = json.dumps(t, ensure_ascii=False, separators=(",", ":"))
        if len(s.encode()) > MAX_B:
            log.warning("tresc: %d B > %d — bez pola", len(s.encode()), MAX_B)
            return None
        return s
    except Exception as exc:                       # noqa: BLE001
        log.warning("tresc: %r — bez pola", exc)
        return None
