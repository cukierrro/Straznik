"""Alarmy rejonów Ukrainy — TRYB CIENIA (decyzja usera 12.12.2026, próba na tydzień).

Dziś alarm obwodu UA liczy się z odległością CAŁEGO obwodu: obwód „wyje”, dopóki
trwa alarm w którymkolwiek jego rejonie (neptun._active_alerts). 12.12 o 18:59
alarm wołyński zaczął się w rejonie kamieńsko-koszyrskim (przy Białorusi, ~70 km
od Lubelskiego), a Lubelskie od razu dostało pełny punkt „przy granicy”. W 30 dniach
do 12.12 Wołyń miał 40 h alarmów, rówieńskie 115 h.

NEPTUN podaje alarmy co do rejonu (ramka `alerts`, pole `raions`) — mamy je w
neptun.alert_areas i do tej pory tylko malujemy na mapie (decyzja z 15.09). Ten
moduł zapisuje każdy alarm rejonu w obwodach z config.UA_ALERT_OBLASTS (początek,
koniec, odległość rejonu od województw) oraz przy każdej zmianie porównanie wagi:
  * „obwod” — jak liczymy dziś (najbliższy aktywny OBWÓD),
  * „rejon” — jak liczylibyśmy po rejonach (najbliższy aktywny REJON),
obie z config.ua_alert_weight, bez wygaszania wiekiem (to da się dołożyć przy
analizie, bo początki i końce są zapisane).
Nic tu NIE zmienia punktów ani powiadomień. Zapis: obserwacje.db, rodzaj „ua_rejon”;
podsumowanie w /api/health. Wyłącznik STRAZNIK_REJONY_UA=0.

Klucze: NEPTUN podaje rejon po ukraińsku („Камінь-Каширський”), granice mają
transliterację („kaminkashyrskyi”) — ta sama funkcja co raionKey w frontend/app.js.
Odległości: scripts/ua_raion_rings.py → rejony_ua_odleglosci.json.
Po restarcie trwające alarmy zapisują się ponownie z tym samym `since` — klucz
obserwacji (rejon + since) sprawia, że wpis początku się nie dubluje.
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from pathlib import Path

from . import config, stealth

log = logging.getLogger("rejony_ua")

UA_LATIN = {"а": "a", "б": "b", "в": "v", "г": "h", "ґ": "g", "д": "d", "е": "e", "є": "ie",
            "ж": "zh", "з": "z", "и": "y", "і": "i", "ї": "i", "й": "i", "к": "k", "л": "l",
            "м": "m", "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u",
            "ф": "f", "х": "kh", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "shch", "ь": "",
            "ю": "iu", "я": "ia"}
UA_LATIN_INITIAL = {"є": "ye", "ї": "yi", "й": "y", "ю": "yu", "я": "ya"}
# Rejony przemianowane w 2024 r. (NEPTUN ma nowe nazwy, granice z 2022 — stare).
RAION_ALIAS = {"zviahelskyi": "novohradvolynskyi", "volodymyrskyi": "volodymyrvolynskyi",
               "sheptytskyi": "chervonohradskyi", "berestynskyi": "krasnohradskyi",
               "samarivskyi": "novomoskovskyi", "kerchenskyi": "kerchynskyi"}
VOIVS = ("lubelskie", "podkarpackie")

_odl: dict | None = None
_aktywne: dict[str, dict] = {}      # klucz rejonu → wpis początku
_zniknal: dict[str, float] = {}     # klucz → kiedy pierwszy raz go nie było
status = {"enabled": True, "mode": "shadow", "aktywne": [], "poczatki": 0, "konce": 0,
          "nieznane": [], "ostatni": None, "bledy": 0}


def raion_key(nazwa: str) -> str:
    s = re.sub(r"[’ʼ'`]", "", str(nazwa or "").lower())
    s = re.sub(r"\s*(район|р-н)\s*$", "", s).replace("зг", "zgh")
    slowa = [w for w in re.split(r"[\s-]+", s) if w]
    k = "".join("".join((i == 0 and UA_LATIN_INITIAL.get(ch)) or UA_LATIN.get(ch, ch)
                        for i, ch in enumerate(w)) for w in slowa)
    k = re.sub(r"[^a-z]", "", k)
    return RAION_ALIAS.get(k, k)


def _obwod(s: str) -> str:
    return re.sub(r"\s+область$", "", re.sub(r"^м\.\s*", "", str(s or "")), flags=re.I).strip()


def _ts(s) -> float | None:
    try:
        from datetime import datetime
        return datetime.fromisoformat(str(s).replace("Z", "+00:00")).timestamp()
    except Exception:                                 # noqa: BLE001
        return None


def odleglosci() -> dict:
    global _odl
    if _odl is None:
        try:
            p = Path(__file__).with_name("rejony_ua_odleglosci.json")
            _odl = json.loads(p.read_text(encoding="utf-8"))
        except Exception as exc:                      # noqa: BLE001
            log.warning("rejony UA: brak odległości (%s)", exc)
            _odl = {}
    return _odl


def aktywne_rejony(areas: list[dict]) -> dict[str, dict]:
    """Aktywne rejony w obwodach z UA_ALERT_OBLASTS: klucz → {n, o, l, s, r}.
    Alarm całego obwodu (pole `oblasts`) rozkłada się na wszystkie jego rejony."""
    odl = odleglosci()
    out: dict[str, dict] = {}
    for a in areas or []:
        ob = _obwod(a.get("o") or (a.get("n") if a.get("w") == "oblast" else ""))
        if ob not in config.UA_ALERT_OBLASTS:
            continue
        wpis = {"n": a.get("n"), "o": ob, "l": a.get("l"), "s": a.get("s"), "r": a.get("r")}
        if a.get("w") == "oblast":
            for k, d in odl.items():
                if d.get("o") == ob:
                    out.setdefault(k, {**wpis, "caly_obwod": True})
            continue
        k = raion_key(a.get("k") or a.get("n"))
        if k not in odl and k not in status["nieznane"]:
            status["nieznane"] = (status["nieznane"] + [k])[-20:]
            log.warning("rejony UA: rejon bez odległości %r (%s)", a.get("n"), ob)
        out[k] = wpis
    return out


def porownanie(rejony: dict[str, dict]) -> dict:
    """Waga dla województw: po obwodach (jak dziś) i po rejonach (próba)."""
    odl = odleglosci()
    obwody = {d["o"] for d in rejony.values()}
    out = {}
    for v in VOIVS:
        w_ob = max((config.ua_alert_weight(config.UA_ALERT_OBLASTS[o][v]) for o in obwody), default=0.0)
        w_rej = max((config.ua_alert_weight(odl[k][v]) for k in rejony if k in odl), default=0.0)
        out[v] = {"obwod": round(w_ob, 2), "rejon": round(w_rej, 2)}
    return out


def krok(areas: list[dict], now: float | None = None) -> None:
    """Jedno porównanie z poprzednim stanem: zapis początków i końców."""
    now = now or time.time()
    teraz = aktywne_rejony(areas)
    zmiany = []
    for k, a in teraz.items():
        _zniknal.pop(k, None)
        if k not in _aktywne:
            _aktywne[k] = {**a, "t0": now}
            zmiany.append(("start", k, _aktywne[k]))
    for k in list(_aktywne):
        if k in teraz:
            continue
        t = _zniknal.setdefault(k, now)
        if now - t >= config.UA_ALERT_END_GRACE_S:
            # koniec = chwila, w której rejon PIERWSZY raz zniknął z listy
            zmiany.append(("koniec", k, {**_aktywne.pop(k), "t1": _zniknal.pop(k)}))
    if not zmiany:
        return
    por = porownanie(_aktywne)
    odl = odleglosci()
    for zd, k, a in zmiany:
        d = odl.get(k) or {}
        wpis = {"zd": zd, "k": k, "n": a.get("n"), "o": a.get("o"), "l": a.get("l"),
                "s": a.get("s"), "r": a.get("r"), "caly_obwod": bool(a.get("caly_obwod")),
                "odl": {v: d.get(v) for v in VOIVS}, "por": por,
                "aktywne": sorted(_aktywne)}
        if zd == "koniec":
            wpis["t1"] = round(a["t1"])
            # czas trwania od `since` NEPTUN-a; bez niego — od naszego pierwszego zapisu
            wpis["min"] = round((a["t1"] - (_ts(a.get("s")) or a["t0"])) / 60, 1)
        if stealth.record("ua_rejon", f"{k}:{a.get('s') or round(a['t0'])}:{zd}", wpis, now):
            status["poczatki" if zd == "start" else "konce"] += 1
    status.update(aktywne=sorted(_aktywne), ostatni=now, por=por)


async def run(neptun_mod):
    if not config.REJONY_UA_WLACZONY:
        status.update(enabled=False)
        while True:
            await asyncio.sleep(3600)
    odleglosci()
    while True:
        try:
            krok(list(getattr(neptun_mod, "alert_areas", None) or []))
        except Exception as exc:                      # noqa: BLE001
            status["bledy"] += 1
            log.warning("rejony UA: %r", exc)
        await asyncio.sleep(config.REJONY_UA_INTERVAL)
