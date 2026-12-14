"""Świadek z kanałów — TRYB CIENIA (decyzja usera 11.12.2026).

Noc 10/11.12 o 03:30 czerwony dla Chełma i trzech powiatów wziął się z dwóch punktów
NEPTUN-a: „Стара Вижівка” — cel z wpisu „герань-5 НА Стару Вижівку ПОВЗ Камінь-Каширський”
(dron był wtedy ok. 90 km od granicy) — i „Володимир”, o którym nie pisał nikt; minutę
później dron był nad Kowlem. Przegląd 30 dni pokazał, że to główny błąd danych: miejscowość
docelowa trafia na mapę jako pozycja „potwierdzona”.

Kanały monitoringu piszą to precyzyjnie: „на X / в бік X / в напрямку X” to cel,
„повз X / біля X / над X / в районі X” to pozycja. Dla każdego punktu, który ocenia
weryfikator, świadek sprawdza wpisy z ostatnich minut:
  - pozycja_zgodna — kanał podał pozycję (albo samą nazwę) w promieniu SWIADEK_KM,
  - tylko_cel      — punkt leży w miejscu, które kanał podał wyłącznie jako CEL lotu,
  - inne_miejsca   — kanały piszą o okolicy, ale o innych miejscach,
  - brak           — nikt nie pisał o okolicy punktu.
Dodatkowo zapisuje „pozycję ze zgłoszenia” — ostatnie miejsce podane jako pozycja — pod
przyszły wariant mapy „dron w miejscu zgłoszenia, cień w celu”.

Nic tu NIE zmienia punktów ani powiadomień. Miejscowości: GeoNames (CC BY 4.0), wycinek
10 zachodnich obwodów w miejscowosci_ua_zachod.json (scripts/geonames_zachod.py).
Treść wpisów to niezaufany tekst: tylko proste reguły słownikowe, nic nie jest wykonywane
ani wstawiane jako HTML.
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from collections import deque
from pathlib import Path

from . import config, geo

log = logging.getLogger("swiadek")

status = {"enabled": config.SWIADEK_WLACZONY, "mode": "shadow", "ok": False, "last": None,
          "error": None, "wpisy": 0, "ze_wzmianka": 0, "kanaly": list(config.SWIADEK_KANALY),
          "miejscowosci": 0}

_KONCOWKI = ("ого", "ому", "ими", "ами", "ями", "ою", "ею", "ої", "ій", "ий", "ем", "ом", "ах", "ях",
             "а", "я", "у", "ю", "і", "и", "е", "о", "ь", "й", "ї", "є")
_APOSTROF = re.compile(r"[’'ʼ`]")
_SLOWO = re.compile(r"[A-Za-zА-ЩЬЮЯЄІЇҐа-щьюяєіїґ’'ʼ]+")
# słowa przed nazwą (małymi literami), sprawdzane od najdłuższych
_CEL = ("курсом на", "курс на", "в напрямку", "у напрямку", "напрямок", "в бік", "у бік", "в сторону",
        "на", "до")
_POZYCJA = ("в районі", "у районі", "в р-ні", "у р-ні", "р-н", "район", "поблизу", "повз", "біля",
            "над", "н.п.", "через", "пролітає", "в", "у")
_SKAD = ("з", "із", "від", "зі")
# nazwy obwodów i regionów — to nie miejscowości
_NIE_MIEJSCOWOSC = ("волин", "рівненщ", "львівщ", "житомирщ", "тернопільщ", "хмельниччин", "вінниччин",
                    "буковин", "закарпат", "прикарпат", "франківщ", "київщ", "чернігівщ", "поліс",
                    "польщ", "україн", "білорус", "росі")


def rdzen(slowo: str) -> str:
    s = _APOSTROF.sub("", slowo.lower())
    if len(s) >= 5:
        for k in _KONCOWKI:
            if s.endswith(k) and len(s) - len(k) >= 3:
                return s[: -len(k)]
    return s


def _warianty(rdzenie: tuple[str, ...]) -> set[tuple[str, ...]]:
    """Kamień/Kamienia, Łuków/Łukowa: ostatnie „і” w rdzeniu przechodzi w „е” albo „о”."""
    out = {rdzenie}
    ost = rdzenie[-1] if rdzenie else ""
    for i in range(len(rdzenie)):
        r = rdzenie[i]
        j = r.rfind("і")
        if j > 0:
            for z in ("е", "о"):
                out.add(rdzenie[:i] + (r[:j] + z + r[j + 1:],) + rdzenie[i + 1:])
    return {w for w in out if w and ost}


_indeks: dict[tuple[str, ...], list[tuple[str, float, float, int, str]]] | None = None
_DL_MAX = 3


def indeks() -> dict:
    global _indeks
    if _indeks is not None:
        return _indeks
    out: dict = {}
    try:
        p = Path(__file__).with_name("miejscowosci_ua_zachod.json")
        dane = json.loads(p.read_text(encoding="utf-8"))["miejscowosci"]
        for nazwy, lat, lon, lud, ob in dane:
            glowna = min(nazwy, key=lambda n: (not re.search("[іїєґь]", n.lower()), len(n), n))
            for n in nazwy:
                slowa = [w for w in re.split(r"[\s\-]+", n) if w]
                if not slowa or len(slowa) > _DL_MAX:
                    continue
                for w in _warianty(tuple(rdzen(s) for s in slowa)):
                    lst = out.setdefault(w, [])
                    if not any(x[1] == lat and x[2] == lon for x in lst):
                        lst.append((glowna, lat, lon, lud, ob))
        status["miejscowosci"] = len(dane)
    except Exception as exc:                          # noqa: BLE001
        log.warning("świadek: brak słownika miejscowości (%s)", exc)
    _indeks = out
    return out


def _rola(przed: str) -> str:
    p = przed.lower().rstrip(" :,.-–—/")
    for slowa, rola in ((_CEL, "cel"), (_POZYCJA, "pozycja"), (_SKAD, "skad")):
        for s in slowa:
            if p == s or p.endswith(" " + s) or p.endswith("/" + s):
                return rola
    return "wzmianka"


_WSCHOD = ("київщ", "київ", "чернігів", "сумщ", "харків", "полтав", "дніпр", "запоріж", "одещ", "одес",
           "миколаїв", "херсон", "черкащ", "черкас", "кіровоград", "кропивниц", "донеч", "луганщ", "крим",
           "чорн", "моря", "брянщ", "курщ", "білгород")
DUZE = 20000      # miejscowość tej wielkości wyznacza obwód wpisu sama


def kontekst(tekst: str) -> set[str]:
    """Obwody zachodniej Ukrainy wymienione we wpisie (nazwy obwodów i ich miast)."""
    from .collectors.telegram_pszsu import OBWODY
    t = tekst.lower()
    return {ob for r, ob in OBWODY.items() if r in t}


def wschod(tekst: str) -> bool:
    t = _APOSTROF.sub("", tekst.lower())
    return any(w in t for w in _WSCHOD)


def wzmianki(tekst: str, ctx_poprzedni: set[str] | None = None) -> list[dict]:
    """Miejscowości we wpisie z rolą: cel / pozycja / skad / wzmianka.

    Homonimy: kandydaci tylko z obwodów, o których mówi wpis (albo poprzedni wpis kanału
    sprzed kilku minut); bez takiego kontekstu tylko miasta od DUZE mieszkańców. Wpis
    wyłącznie o wschodzie Ukrainy nie daje wzmianek.
    """
    idx = indeks()
    ctx = kontekst(tekst)
    if not ctx and wschod(tekst):
        return []
    ctx = ctx or set(ctx_poprzedni or ())
    tokeny = [(m.group(0), m.start(), m.end()) for m in _SLOWO.finditer(tekst)]
    out, i = [], 0
    while i < len(tokeny):
        trafienie = None
        if tokeny[i][0][:1].isupper():
            for dl in range(min(_DL_MAX, len(tokeny) - i), 0, -1):
                kawalek = tokeny[i:i + dl]
                # słowa nazwy muszą stać obok siebie (spacja albo łącznik), każde wielką literą
                if any(tekst[a[2]:b[1]].strip(" -") for a, b in zip(kawalek, kawalek[1:])):
                    continue
                if not all(t[0][:1].isupper() for t in kawalek):
                    continue
                klucz = tuple(rdzen(t[0]) for t in kawalek)
                if dl == 1 and any(klucz[0].startswith(n) for n in _NIE_MIEJSCOWOSC):
                    break
                if klucz in idx:
                    trafienie = (dl, idx[klucz], tekst[kawalek[0][1]:kawalek[-1][2]])
                    break
        if trafienie:
            dl, kand, nazwa = trafienie
            duze = [k for k in kand if k[3] >= DUZE]
            if not ctx and len(duze) == 1:
                ctx = {duze[0][4]}
            # „поблизу Рівного” to miasto, nie wieś Рівне pod Lubomlem — jak reguła homonimów
            kand = duze or [k for k in kand if k[4] in ctx]
            start = tokeny[i][1]
            # początek wpisu albo linii „Ковель: …” — nagłówek miejsca to pozycja
            linia_od = tekst.rfind("\n", 0, start) + 1
            przed = tekst[max(linia_od, start - 25):start]
            rola = _rola(przed)
            if rola == "wzmianka" and tekst[tokeny[i + dl - 1][2]:tokeny[i + dl - 1][2] + 2].startswith(":"):
                rola = "pozycja"
            # „Луцький район”, „Ковельського району” — nazwa rejonu, nie miejsce drona
            nastepne = tokeny[i + dl][0].lower() if i + dl < len(tokeny) else ""
            if kand and not nastepne.startswith("район"):
                out.append({"nazwa": nazwa, "rola": rola, "kand": kand})
            i += dl
        else:
            i += 1
    return out


def _odl(m: dict, lat: float, lon: float) -> tuple[float, tuple]:
    """Najbliższy punktowi kandydat o tej nazwie (homonimy — wybór na korzyść punktu)."""
    return min(((geo.haversine_km(lat, lon, k[1], k[2]), k) for k in m["kand"]), key=lambda x: x[0])


def ocen_punkt(lat: float, lon: float, posty: list[dict], od: float, do: float,
               km: float | None = None) -> dict:
    """Werdykt dla punktu na podstawie wpisów opublikowanych w [od, do] (sekundy epoki)."""
    km = km or config.SWIADEK_KM
    blisko, cel_tu, okolica, pozycje = [], [], [], []
    for p in posty:
        if not (od <= p["t"] <= do):
            continue
        for m in p["wzmianki"]:
            d, k = _odl(m, lat, lon)
            if d > config.SWIADEK_OKOLICA_KM:
                continue
            opis = {"nazwa": k[0], "rola": m["rola"], "km": round(d, 1), "lat": k[1], "lon": k[2],
                    "post": p.get("post"), "t": p["t"]}
            okolica.append(opis)
            if m["rola"] == "cel":
                if d <= config.SWIADEK_CEL_KM:
                    cel_tu.append(opis)
            elif m["rola"] in ("pozycja", "wzmianka") and d <= km:
                blisko.append(opis)
            if m["rola"] == "pozycja":
                pozycje.append(opis)
    werdykt = ("pozycja_zgodna" if blisko else "tylko_cel" if cel_tu
               else "inne_miejsca" if okolica else "brak")
    poz = max(pozycje, key=lambda o: o["t"]) if pozycje else None
    return {"werdykt": werdykt, "pozycja_zgloszenia": poz, "cel": cel_tu[-1] if cel_tu else None,
            "wzmianki": sorted(okolica, key=lambda o: o["t"])[-8:]}


# ── kolektor: publiczne podglądy kanałów (t.me/s/…) ─────────────────────────────────
_posty: deque = deque(maxlen=600)


_kontekst_kanalu: dict[str, tuple[float, set]] = {}
KONTEKST_S = 10 * 60      # wpis „Знову на Володимир” dziedziczy obwód z poprzedniego wpisu kanału


def wzmianki_kanalu(kanal: str, tekst: str, t: float) -> list[dict]:
    """wzmianki() z kontekstem obwodu z poprzedniego wpisu tego kanału (do KONTEKST_S)."""
    pop = _kontekst_kanalu.get(kanal)
    wz = wzmianki(tekst, pop[1] if pop and 0 <= t - pop[0] <= KONTEKST_S else None)
    ctx = kontekst(tekst) or {k[4] for m in wz for k in m["kand"]} if wz else kontekst(tekst)
    if ctx and len(ctx) <= 2:
        _kontekst_kanalu[kanal] = (t, ctx)
    elif not ctx and wschod(tekst):
        _kontekst_kanalu.pop(kanal, None)
    return wz


def przetworz(strona: str, widziane: set, teraz: float) -> int:
    from .collectors.telegram_lt import _sekundy, wpisy
    nowe = 0
    for w in sorted(wpisy(strona), key=lambda x: x["id"]):
        klucz = (w["kanal"], w["id"])
        if klucz in widziane:
            continue
        widziane.add(klucz)
        status["wpisy"] += 1
        wz = wzmianki_kanalu(w["kanal"], w["tekst"], _sekundy(w["czas"]) or teraz)
        if not wz:
            continue
        status["ze_wzmianka"] += 1
        _posty.append({"post": f'{w["kanal"]}/{w["id"]}', "t": _sekundy(w["czas"]) or teraz,
                       "wzmianki": wz, "tekst": w["tekst"][:200]})
        nowe += 1
    granica = teraz - 45 * 60
    while _posty and _posty[0]["t"] < granica:
        _posty.popleft()
    if len(widziane) > 4000:
        widziane.clear()
    return nowe


def ocen(lat: float, lon: float, od: float, teraz: float | None = None) -> dict:
    """Dla weryfikatora: wpisy od 15 min przed punktem do teraz."""
    teraz = teraz or time.time()
    w = ocen_punkt(lat, lon, list(_posty), od - 15 * 60, teraz)
    for o in w["wzmianki"]:
        o.pop("lat", None), o.pop("lon", None)
    return w


async def run():
    if not config.SWIADEK_WLACZONY:
        status.update(enabled=False)
        while True:
            await asyncio.sleep(3600)
    import httpx
    from .collectors.telegram_lt import UA
    indeks()
    widziane: set = set()
    async with httpx.AsyncClient(timeout=20, follow_redirects=True) as client:
        while True:
            for kanal in config.SWIADEK_KANALY:
                try:
                    r = await client.get(f"https://t.me/s/{kanal}", headers={"User-Agent": UA})
                    r.raise_for_status()
                    if "tgme_widget_message" not in r.text:
                        raise ValueError(f"{kanal}: strona bez wpisów (zmiana formatu albo blokada)")
                    przetworz(r.text, widziane, time.time())
                    status.update(ok=True, last=time.time(), error=None)
                except Exception as exc:              # noqa: BLE001
                    status.update(ok=False, error=repr(exc)[:200])
                    log.warning("świadek: %r", exc)
            await asyncio.sleep(config.SWIADEK_INTERVAL)
