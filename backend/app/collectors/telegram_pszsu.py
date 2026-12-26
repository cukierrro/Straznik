"""Komunikaty Sił Powietrznych ZSU (kanał Telegram) — TRYB CIENIA (decyzja usera 10.12.2026).

10.12 o 18:35 Siły Powietrzne pisały „Реактивний БпЛА на сході Волині, курс на захід”,
a NEPTUN dwie minuty później postawił „potwierdzony” punkt w Kowlu i chwilę potem
przy Lubomlu. Komunikat opisuje obszar, nie punkt, i przychodzi co kilka minut — ale
pozwala zauważyć sprzeczność: punkt na zachodzie obwodu, gdy jedyny komunikat mówi
o jego wschodzie.

Czytamy publiczny podgląd kanału (t.me/s/…), jak czytnik LRT. Tekst wpisu jest
niezaufany: tylko proste reguły (słowa, rdzenie nazw), nic nie jest wykonywane ani
wstawiane jako HTML. Rozpoznajemy tylko 10 obwodów zachodniej Ukrainy (te, z których
mamy granice). Zapis do obserwacje.db (rodzaj „pszsu”), ostatnie wpisy w pamięci dla
weryfikatora. Nic nie trafia do punktów ani powiadomień.
"""
from __future__ import annotations

import asyncio
import logging
import re
import time

import httpx

from .. import config, pobieranie, stealth
from .telegram_lt import UA, _sekundy, wpisy

log = logging.getLogger("telegram_pszsu")

status = {"enabled": config.PSZSU_ENABLED, "mode": "shadow", "ok": False, "last": None,
          "error": None, "wpisy": 0, "zachodnie": 0, "ostatni": None}

# rdzeń (małe litery) → obwód jak w frontend/assets/obwody-ua.geojson
OBWODY = {
    "волин": "Волинська", "луцьк": "Волинська", "ковел": "Волинська", "любомл": "Волинська",
    "шацьк": "Волинська", "володимир": "Волинська", "нововолинськ": "Волинська",
    "рівнен": "Рівненська", "рівне": "Рівненська", "рівног": "Рівненська", "сарн": "Рівненська", "вараш": "Рівненська",
    "дубн": "Рівненська",
    "житомир": "Житомирська", "коростен": "Житомирська",
    "львів": "Львівська", "львов": "Львівська", "стрий": "Львівська", "дрогобич": "Львівська", "самбір": "Львівська",
    "червоноград": "Львівська", "шептицьк": "Львівська",
    "франків": "Івано-Франківська", "прикарпат": "Івано-Франківська", "калуш": "Івано-Франківська", "бурштин": "Івано-Франківська",
    "закарпат": "Закарпатська", "ужгород": "Закарпатська", "мукачев": "Закарпатська",
    "тернопіл": "Тернопільська", "тернопол": "Тернопільська",
    "чернівец": "Чернівецька", "чернівц": "Чернівецька", "буковин": "Чернівецька",
    # „Вінниччина” ma dwa „ч” — rdzeń „вінничин” nigdy nie pasował (do 21.12.2026)
    "вінниц": "Вінницька", "вінничч": "Вінницька", "вінничин": "Вінницька",
    "хмельниц": "Хмельницька", "хмельниччин": "Хмельницька", "старокостянтинів": "Хмельницька",
}
CZESCI = {"північному заході": "NW", "північному сході": "NE", "південному заході": "SW",
          "південному сході": "SE", "півночі": "N", "півдні": "S", "сході": "E", "заході": "W",
          "центрі": "C", "центральн": "C",
          # „на північ Житомирщини” — w stronę północnej części obwodu (10.12, wpis 103830)
          "північний захід": "NW", "північний схід": "NE", "південний захід": "SW",
          "південний схід": "SE", "північ": "N", "південь": "S", "схід": "E", "захід": "W"}
KIERUNKI = {"північний захід": 315, "північний схід": 45, "південний захід": 225,
            "південний схід": 135, "північ": 0, "південь": 180, "схід": 90, "захід": 270}
_CZESC_RE = re.compile(r"на\s+(північному заході|північному сході|південному заході|південному сході|"
                       r"північний захід|північний схід|південний захід|південний схід|"
                       r"півночі|півдні|сході|заході|центрі|північ|південь|схід|захід)\s+([а-яіїєґ’'-]+)")
_KURS_RE = re.compile(r"курс(?:ом)?\s+на\s+(північний захід|північний схід|південний захід|"
                      r"південний схід|північ|південь|схід|захід)")
_Z_RE = re.compile(r"\bз\s+(північного заходу|північного сходу|південного заходу|південного сходу|"
                   r"півночі|півдня|сходу|заходу)")


def _obwod(slowo: str) -> str | None:
    s = slowo.lower()
    for rdzen, ob in OBWODY.items():
        if rdzen in s:
            return ob
    return None


# Герань-3, -4 i -5 mają silnik odrzutowy; „герань” bez numeru albo „герань-2” to zwykły Shahed
# (także „КР Герань-5”, „ракета Герань-К5”, „Герань-5К” — kanały nazywają ją rakietą)
_GERAN_JET = re.compile(r"геран[ьіию]\w*[\s-]*к?-?[345]к?\b")
_LICZBA_RE = (re.compile(r"(?<![\d:.,-])(\d{1,3})\s*[хx]\b(?!\s*-?\s*\d)"),            # „2х БпЛА” (nie „Х-101”)
              re.compile(r"\(\s*[хx]?\s*(\d{1,3})\s*[хx]?\s*\)"),                       # „БпЛА (2х)”
              re.compile(r"(?<![\d:.,-])(\d{1,3})\s+(?:реактивн|шахед|бпла|геран|ракет|крилат|дрон)"))


def typ_wpisu(tekst: str) -> str:
    """jet / rakieta / kab / uav / inne — z jednego wpisu albo jednej linii."""
    t = tekst.lower()
    if "реактивн" in t or re.search(r"\bреакт\b", t) or "🏍" in tekst or _GERAN_JET.search(t):
        return "jet"
    if "ракет" in t:
        return "rakieta"
    if "каб" in t:
        return "kab"
    if "бпла" in t or "шахед" in t or "герань" in t or "герані" in t or "🛵" in tekst:
        return "uav"
    return "inne"


def liczba(tekst: str) -> int | None:
    """„2х БпЛА”, „БпЛА (3х)”, „2 шахеди” → 2, 3, 2. Bez liczby — None, nie 1."""
    t = tekst.lower()
    for wzor in _LICZBA_RE:
        m = wzor.search(t)
        if m and 0 < int(m.group(1)) <= 200:
            return int(m.group(1))
    return None


def parsuj(tekst: str) -> dict:
    """Co mówi wpis: typ, obwody (zachodnie), część obwodu, kurs, kierunek nadejścia."""
    t = tekst.lower()
    typ = typ_wpisu(tekst)
    obwody = sorted({ob for rdzen, ob in OBWODY.items() if rdzen in t})
    czesci = []
    for m in _CZESC_RE.finditer(t):
        if re.search(r"курс(?:ом)?\s*$", t[:m.start()]):
            continue                 # „курс на захід …” to kurs, nie część obwodu
        ob = _obwod(m.group(2))
        if ob:
            czesci.append({"obwod": ob, "czesc": CZESCI[m.group(1)]})
    k = _KURS_RE.search(t)
    z = _Z_RE.search(t)
    return {"typ": typ, "liczba": liczba(tekst), "obwody": obwody, "czesci": czesci,
            "kurs_deg": KIERUNKI[k.group(1)] if k else None, "z": z.group(1) if z else None}


ostatnie: list[dict] = []          # wpisy o zachodnich obwodach z ostatnich 30 min
OSTATNIE_S = 30 * 60


def przetworz(strona: str, widziane: set[int], start: bool, teraz: float) -> int:
    nowe = 0
    for w in wpisy(strona):
        if w["id"] in widziane:
            continue
        widziane.add(w["id"])
        status["wpisy"] += 1
        p = parsuj(w["tekst"])
        if not p["obwody"]:
            continue                 # tylko zachodnia Ukraina
        opublikowano = _sekundy(w["czas"])
        dane = {**p, "post": f'{w["kanal"]}/{w["id"]}', "opublikowano": w["czas"],
                "opoznienie_s": None if start or opublikowano is None else round(teraz - opublikowano),
                "przy_starcie": start, "tekst": w["tekst"][:300]}
        ostatnie.append({**dane, "t": opublikowano or teraz})
        if stealth.record("pszsu", dane["post"], dane, ts=teraz):
            nowe += 1
            status["zachodnie"] += 1
            status["ostatni"] = {"post": dane["post"], "obwody": p["obwody"], "czesci": p["czesci"]}
    granica = teraz - OSTATNIE_S
    ostatnie[:] = [o for o in ostatnie if o["t"] >= granica][-200:]
    if len(widziane) > 1000:
        for stary in sorted(widziane)[:len(widziane) - 1000]:
            widziane.discard(stary)
    return nowe


def dla_obwodu(obwod: str | None, teraz: float, okno_s: float = 15 * 60) -> list[dict]:
    """Wpisy z ostatnich `okno_s` sekund, które wymieniają obwód (dla weryfikatora)."""
    if not obwod:
        return []
    return [{k: o.get(k) for k in ("post", "opublikowano", "typ", "czesci", "kurs_deg", "z", "tekst")}
            for o in ostatnie if obwod in o["obwody"] and teraz - o["t"] <= okno_s]


async def run():
    if not config.PSZSU_ENABLED:
        status.update(enabled=False)
        while True:
            await asyncio.sleep(3600)
    widziane: set[int] = set()
    start = True
    # bez przekierowań i z limitem rozmiaru (audyt 26.12.2026, app/pobieranie.py)
    async with httpx.AsyncClient(timeout=20, follow_redirects=False) as client:
        while True:
            try:
                tekst = await pobieranie.strona(client, config.PSZSU_URL, headers={"User-Agent": UA})
                if "tgme_widget_message" not in tekst:
                    raise ValueError("strona bez wpisów kanału (zmiana formatu albo blokada)")
                przetworz(tekst, widziane, start, time.time())
                start = False
                status.update(ok=True, last=time.time(), error=None)
            except Exception as exc:              # noqa: BLE001
                status.update(ok=False, error=repr(exc)[:200])
                log.warning("Telegram PS ZSU: %r", exc)
            await asyncio.sleep(config.PSZSU_INTERVAL)
