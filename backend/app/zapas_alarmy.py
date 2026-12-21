"""Zapas alarmów UA na czas awarii NEPTUN-a (decyzja usera 21.12.2026).

21.12.2026 NEPTUN nie działał ok. 2 h 40 min i alarmy obwodów oraz rejonów Ukrainy
zniknęły, bo bierzemy je tylko z niego. Zapasem jest publiczny podgląd kanału
„єТривога” (t.me/s/UkraineAlarmSignal), który ogłasza początek, zmianę poziomu
i odwołanie alarmu dla każdego rejonu.

Zasady ustalone z userem:
  * zapas działa TYLKO, gdy NEPTUN nie podaje alarmów (neptun.alerts_live()) przez
    ZAPAS_WLACZ_PO_S, i oddaje mu alarmy po ZAPAS_ODDAJ_PO_S nieprzerwanego działania;
  * wszystko, co podaje, jest oznaczone jako zapas;
  * sam nigdy nie daje czerwonego (fusion.compute_state i powiaty.oblicz liczą wtedy
    poziom drugi raz bez niego), a domyślnie nie daje żadnych punktów
    (config.ZAPAS_ALARMY_PUNKTY = 0).

Kanał podaje tylko ZMIANY, nie pełną listę. Dlatego punktem wyjścia jest ostatnia lista
NEPTUN-a sprzed awarii, a na nią nakładamy wpisy kanału od tej chwili. Alarm trwający
w chwili awarii zostaje więc tym samym alarmem, z tym samym początkiem. Bez listy
NEPTUN-a (restart serwera w trakcie awarii) stan odtwarzamy z ostatnich wpisów kanału.

Brak wiadomości to nie brak alarmów. Gdy kanał milczy dłużej niż zwykle, nie odpowiada,
zmienił nazwę albo numeracja wpisów się cofnęła (przejęty kanał), zapas jest NIEDOSTĘPNY
i mapa wraca do ostatniej listy NEPTUN-a, tak jak przed tą zmianą.

Treść wpisów to niezaufany tekst: przyjmujemy wyłącznie nazwy rejonów i obwodów
o oczekiwanym kształcie, nic nie jest wykonywane ani wstawiane jako HTML.
Wyłącznik: STRAZNIK_ZAPAS_ALARMY=0.
"""
from __future__ import annotations

import asyncio
import html
import logging
import re
import time
from datetime import datetime, timezone

from . import config, stealth
from .rejony_ua import odleglosci, raion_key

log = logging.getLogger("zapas_alarmy")

# Ogólny nagłówek: bez nazwy projektu i danych kontaktowych.
UA = "Mozilla/5.0"

# ── czytanie wpisów ───────────────────────────────────────────────────────────
OBWODY = frozenset((
    "Вінницька", "Волинська", "Дніпропетровська", "Донецька", "Житомирська", "Закарпатська",
    "Запорізька", "Івано-Франківська", "Київська", "Кіровоградська", "Луганська", "Львівська",
    "Миколаївська", "Одеська", "Полтавська", "Рівненська", "Сумська", "Тернопільська",
    "Харківська", "Херсонська", "Хмельницька", "Черкаська", "Чернівецька", "Чернігівська"))
_POZIOM = {"🔴": "red", "🟡": "yellow", "🟢": "koniec"}

_POST_RE = re.compile(r'data-post="([A-Za-z0-9_]{1,64})/(\d{1,12})"')
_TEKST_RE = re.compile(r'<div class="tgme_widget_message_text[^"]*"[^>]*>(.*?)</div>', re.S)
_CZAS_RE = re.compile(r'<time[^>]*datetime="([^"]{10,40})"')
_BR_RE = re.compile(r"<br\s*/?>")
_TAG_RE = re.compile(r"<[^>]*>")
_TYTUL_RE = re.compile(r'<meta property="og:title" content="([^"]{0,200})"')
# „Ковельський район (Волинська обл.)”, także po „• ” w liście
_REGION_RE = re.compile(r"^([А-ЩЬЮЯЄІЇҐа-щьюяєіїґ'’ʼ\- ]{2,50}?)\s*\(([А-ЩЬЮЯЄІЇҐа-щьюяєіїґ\-]{4,30}) обл\.?\)$")
_OBWOD_RE = re.compile(r"^([А-ЩЬЮЯЄІЇҐа-щьюяєіїґ\-]{4,30}) обл(?:\.|асть)$")
_MAPA_RE = re.compile(r"(Червона|Жовта) тривога у (\d{1,3}) район")


def _sekundy(iso: str | None) -> float | None:
    try:
        return datetime.fromisoformat(str(iso).replace("Z", "+00:00")).timestamp()
    except ValueError:
        return None


def _iso(ts: float) -> str:
    return datetime.fromtimestamp(ts, timezone.utc).isoformat(timespec="seconds")


def czysty(fragment: str) -> str:
    """HTML wpisu → tekst z zachowanymi liniami (układ linii niesie znaczenie)."""
    return html.unescape(_TAG_RE.sub("", _BR_RE.sub("\n", fragment or ""))).strip()


def wpisy(strona: str) -> list[dict]:
    """Wpisy z podglądu kanału, rosnąco po numerze: {kanal, id, t, tekst}."""
    out = []
    starty = list(_POST_RE.finditer(strona))
    for i, m in enumerate(starty):
        blok = strona[m.end():starty[i + 1].start() if i + 1 < len(starty) else len(strona)]
        t, c = _TEKST_RE.search(blok), _CZAS_RE.search(blok)
        czas = _sekundy(c.group(1)) if c else None
        if czas is None:
            continue
        out.append({"kanal": m.group(1), "id": int(m.group(2)), "t": czas,
                    "tekst": czysty(t.group(1)) if t else ""})
    return sorted(out, key=lambda w: w["id"])


def tytul(strona: str) -> str | None:
    m = _TYTUL_RE.search(strona)
    return html.unescape(m.group(1)).strip() if m else None


def _region(linia: str) -> tuple[str, str, str] | None:
    """Linia z nazwą → (rodzaj, obwód, nazwa); rodzaj: raion, oblast, miasto."""
    s = linia.strip().lstrip("•").strip()
    if s in ("Київ", "м. Київ"):
        return "oblast", "Київ", "м. Київ"
    m = _OBWOD_RE.match(s)
    if m and m.group(1) in OBWODY:
        return "oblast", m.group(1), f"{m.group(1)} область"
    m = _REGION_RE.match(s)
    if not m or m.group(2) not in OBWODY:
        return None
    nazwa = re.sub(r"\s+", " ", m.group(1)).strip()
    if nazwa.endswith(" район"):
        return "raion", m.group(2), nazwa
    # Osobny alarm miasta (Харків, Нікополь…). NEPTUN ich nie podaje, a alarm miasta
    # NIE jest alarmem ani odwołaniem całego rejonu, więc go nie przepisujemy.
    return "miasto", m.group(2), nazwa


def zdarzenia(tekst: str) -> list[tuple[str, str, str, str]]:
    """Co ogłasza wpis: lista (poziom, rodzaj, obwód, nazwa), po kolei jak w tekście.

    poziom: „yellow”, „red” albo „koniec”. O poziomie decyduje kółko na początku wpisu
    lub akapitu: 🔴 czerwony, 🟡 żółty (także „відбій червоної, жовта ще триває”),
    🟢 odwołanie. Zagrożenia dla miejscowości (🛸 💣 🚀 …) to nie alarmy i ich nie bierzemy.
    """
    if "тривог" not in tekst.lower() or _MAPA_RE.search(tekst):
        return []
    out: list[tuple[str, str, str, str]] = []
    poziom = None
    for linia in tekst.split("\n"):
        linia = linia.strip()
        if not linia:
            continue
        if not (linia[0].isalpha() or linia[0] == "•"):
            poziom = _POZIOM.get(linia[0])          # nowy akapit; obcy znak = nie alarm
            linia = linia[1:].lstrip("\ufe0f ").strip()
        if poziom is None:
            continue
        r = _region(linia)
        if r:
            out.append((poziom, *r))
    return out


def liczby_z_mapy(tekst: str) -> tuple[int, int] | None:
    """Wpis co godzinę „Мапа тривог станом на …” → (czerwone, żółte) rejony w kraju."""
    if "Мапа тривог" not in tekst:
        return None
    d = {k: int(n) for k, n in _MAPA_RE.findall(tekst)}
    return d.get("Червона", 0), d.get("Жовта", 0)


# ── stan alarmów ──────────────────────────────────────────────────────────────
class Alarmy:
    """Trwające alarmy: punkt wyjścia (lista NEPTUN-a) + zmiany z wpisów kanału."""

    def __init__(self, z_neptuna: list[dict] | None = None):
        self.czynne: dict[tuple[str, str], dict] = {}
        for a in z_neptuna or []:
            caly = a.get("w") == "oblast"
            # Севастополь ma w polu `oblast` Krym, więc dla całego obwodu bierzemy jego nazwę
            ob = _obwod((a.get("n") if caly else a.get("o")) or a.get("o") or a.get("n"))
            k = "" if caly or ob == "Київ" else raion_key(a.get("k") or a.get("n"))
            self.czynne[(ob, k)] = {**a, "ob": ob}

    def zastosuj(self, wpis: dict) -> int:
        """Nakłada jeden wpis; zwraca liczbę rozpoznanych zmian.

        Kanał łączy w jeden wpis zmiany z kilkunastu sekund i układa je według rodzaju,
        nie według czasu. 19.12.2026 10:34 rejon chmielnicki winnickiego był tam naraz
        w początkach i odwołaniach: alarm odwołano i od razu ogłoszono znowu, na 27 min.
        Kolejność wynika ze stanu sprzed wpisu: trwający alarm mógł się tylko skończyć
        i zacząć (trwa dalej), a nowy tylko zacząć i skończyć (już go nie ma)."""
        zmian = 0
        lista = [(p, r, ob, n, (ob, "" if r == "oblast" else raion_key(n)))
                 for p, r, ob, n in zdarzenia(wpis["tekst"]) if r != "miasto"]
        poziomy: dict[tuple, set] = {}
        for p, *_, kl in lista:
            poziomy.setdefault(kl, set()).add(p)
        trwaly = {kl for kl in poziomy if kl in self.czynne}
        for poziom, rodzaj, ob, nazwa, kl in lista:
            k = kl[1]
            if "koniec" in poziomy[kl] and len(poziomy[kl]) > 1 and (poziom == "koniec") == (kl in trwaly):
                continue
            zmian += 1
            if poziom == "koniec":
                self.czynne.pop((ob, k), None)
                if rodzaj == "oblast":               # odwołanie obwodu gasi też jego rejony
                    for x in [x for x in self.czynne if x[0] == ob]:
                        self.czynne.pop(x)
                continue
            stary = self.czynne.get((ob, k))
            if stary:
                # zmiana poziomu to ten sam alarm — początek zostaje
                stary["l"] = poziom
                continue
            krotka = re.sub(r"\s*район$", "", nazwa).lower()
            self.czynne[(ob, k)] = {
                "w": rodzaj, "k": krotka[:60], "n": nazwa[:80], "ob": ob,
                "o": ("м. Київ" if ob == "Київ" else f"{ob} область"), "l": poziom,
                "s": _iso(wpis["t"]), "r": ""}
        return zmian

    def obszary(self) -> list[dict]:
        """Ten sam kształt co neptun.alert_areas, z dopiskiem `z` = zapas."""
        return [{**{x: a.get(x) for x in ("w", "k", "n", "o", "l", "s", "r")}, "z": "zapas"}
                for _, a in sorted(self.czynne.items())]

    def obwody(self) -> dict[str, str | None]:
        """Obwody z config.UA_ALERT_OBLASTS z alarmem → najwcześniejszy początek
        (jak neptun._active_alerts: obwód ma alarm, gdy ma go którykolwiek rejon)."""
        out: dict[str, str | None] = {}
        for (ob, _), a in self.czynne.items():
            if ob in config.UA_ALERT_OBLASTS:
                kand = [x for x in (out.get(ob), a.get("s")) if x]
                out[ob] = min(kand, key=lambda x: _sekundy(x) or 9e18) if kand else None
        return out


def _obwod(s: str | None) -> str:
    return re.sub(r"\s+область$", "", re.sub(r"^м\.\s*", "", str(s or "")), flags=re.I).strip()


# ── stan modułu ───────────────────────────────────────────────────────────────
status = {"enabled": config.ZAPAS_ALARMY_WLACZONY, "aktywny": False, "od": None, "powod": None,
          "gotowy": False, "error": None, "last": None, "ostatni_id": None, "ostatni_wpis": None,
          "wpisy": 0, "zmiany": 0, "wlaczen": 0, "zrodlo": config.ZAPAS_ALARMY_KANAL,
          "punkty": config.ZAPAS_ALARMY_PUNKTY, "nieznane": [], "mapa_kanalu": None,
          "luki": 0, "od_zera": False}

_bufor: dict[int, dict] = {}           # wpisy z ostatnich godzin, numer → wpis
BUFOR_MAX = 1500
_alarmy = Alarmy()
_baza: tuple[float, list[dict]] | None = None     # ostatnia lista NEPTUN-a i jej chwila
_padl_od: float | None = None                     # od kiedy NEPTUN nie podaje alarmów
_wrocil_od: float | None = None                   # od kiedy znów podaje (gdy zapas działa)
_ostatnie_pobranie = 0.0
_zniknal: dict[str, float] = {}                   # obwód z epizodem zapasu → kiedy zgasł


def zrodlo_ok(now: float | None = None) -> bool:
    """Czy kanałowi można teraz wierzyć. Błąd, cisza albo obcy kanał = nie."""
    now = now or time.time()
    s = status
    return bool(s["gotowy"] and s["last"] and now - s["last"] <= config.ZAPAS_SWIEZY_S
                and s["ostatni_wpis"] and now - s["ostatni_wpis"] <= config.ZAPAS_CISZA_S)


def dziala(now: float | None = None) -> bool:
    """Zapas podaje teraz alarmy (włączony i źródło wiarygodne)."""
    return bool(status["aktywny"] and zrodlo_ok(now))


def obszary() -> list[dict]:
    return _alarmy.obszary()


def dla_stanu(neptun_stan: dict, now: float | None = None) -> dict:
    """Dokłada zapas do publicznego stanu NEPTUN-a (main.build_state).

    Bez zapasu stan zostaje dokładnie taki jak dotąd. Z zapasem alert_areas
    i alert_oblasts pochodzą z kanału, a `alerts_zapas` mówi, że to zapas i od kiedy."""
    if not dziala(now):
        return neptun_stan
    return {**neptun_stan, "alert_areas": _alarmy.obszary(),
            "alert_oblasts": sorted(_alarmy.obwody()),
            "alerts_zapas": {"od": _iso(status["od"]), "zrodlo": status["zrodlo"],
                             **({"niepelny": True} if status["od_zera"] else {})}}


class ObceZrodlo(Exception):
    """Kanał nie wygląda jak ten, który sprawdziliśmy."""


def sprawdz_kanal(strona: str, lista: list[dict]) -> None:
    """Nazwa, adres i numeracja. 19.12.2026 kanał monitoring_zaxid zamilkł, a jego
    adres przejął ktoś inny — taki kanał mógłby ogłaszać, co zechce."""
    nazwa = tytul(strona)
    if nazwa is None or nazwa.casefold() != config.ZAPAS_ALARMY_TYTUL.casefold():
        raise ObceZrodlo(f"inna nazwa kanału: {str(nazwa)[:60]!r}")
    if not lista:
        raise ObceZrodlo("strona bez wpisów (zmiana formatu albo blokada)")
    if any(w["kanal"].casefold() != config.ZAPAS_ALARMY_KANAL.casefold() for w in lista):
        raise ObceZrodlo("wpisy z innego kanału")
    ost = status["ostatni_id"]
    # skasowanie kilku wpisów jest normalne; numery nowego kanału zaczynają się od małych
    if ost and lista[-1]["id"] < ost - config.ZAPAS_COFNIECIE_MAX:
        raise ObceZrodlo(f"numery wpisów cofnęły się: {ost} → {lista[-1]['id']}")
    if any(b["t"] < a["t"] - 60 for a, b in zip(lista, lista[1:])):
        raise ObceZrodlo("czasy wpisów nie rosną razem z numerami")


def _dopisz(lista: list[dict]) -> list[dict]:
    """Nowe wpisy do bufora (rosnąco); zwraca te, których jeszcze nie było."""
    nowe = [w for w in lista if w["id"] not in _bufor]
    for w in nowe:
        _bufor[w["id"]] = w
    if len(_bufor) > BUFOR_MAX:
        for i in sorted(_bufor)[:len(_bufor) - BUFOR_MAX]:
            del _bufor[i]
    return sorted(nowe, key=lambda w: w["id"])


def przyjmij(lista: list[dict], now: float) -> int:
    """Wpisy (już sprawdzone) → bufor, a gdy zapas działa, także zmiany alarmów."""
    nowe = _dopisz(lista)
    ost = status["ostatni_id"] or 0
    zmian = 0
    for w in nowe:
        status["wpisy"] += 1
        liczby = liczby_z_mapy(w["tekst"])
        if liczby:
            status["mapa_kanalu"] = {"t": _iso(w["t"]), "czerwone": liczby[0], "zolte": liczby[1]}
        for _, rodzaj, ob, nazwa in zdarzenia(w["tekst"]):
            if (rodzaj == "raion" and ob in config.UA_ALERT_OBLASTS
                    and raion_key(nazwa) not in odleglosci() and nazwa not in status["nieznane"]):
                status["nieznane"] = (status["nieznane"] + [nazwa])[-20:]
                log.warning("zapas alarmów: nieznany rejon %r (%s)", nazwa, ob)
        if status["aktywny"]:
            if w["id"] < ost:
                continue                             # spóźniony starszy wpis już nic nie zmienia
            zmian += _alarmy.zastosuj(w)
    status["zmiany"] += zmian
    if _bufor:
        naj = max(_bufor)
        status.update(ostatni_id=naj, ostatni_wpis=_bufor[naj]["t"])
    status.update(gotowy=True, last=now, error=None)
    return zmian


def _odtworz(now: float) -> None:
    """Stan w chwili włączenia: lista NEPTUN-a + wpisy od jej chwili (z zakładką)."""
    global _alarmy
    # bufor jest ciągły (luka go czyści), więc wystarczy, że sięga chwili tej listy
    if _baza and _bufor and _bufor[min(_bufor)]["t"] <= _baza[0]:
        _alarmy = Alarmy(_baza[1])
        od = _baza[0] - config.ZAPAS_ZAKLADKA_S
        status["od_zera"] = False
    else:
        # Restart w trakcie awarii: sam kanał. Alarmy starsze niż pobrane wpisy są nieznane,
        # więc stan jest oznaczony jako niepełny.
        _alarmy = Alarmy()
        od = 0.0
        status["od_zera"] = True
    for i in sorted(_bufor):
        if _bufor[i]["t"] >= od:
            _alarmy.zastosuj(_bufor[i])


def _wlacz(now: float) -> None:
    _odtworz(now)
    status.update(aktywny=True, od=now, powod="NEPTUN nie podaje alarmów",
                  wlaczen=status["wlaczen"] + 1)
    log.warning("ZAPAS ALARMÓW UA włączony (%s), trwa %d alarmów%s", status["zrodlo"],
                len(_alarmy.czynne), ", stan niepełny" if status["od_zera"] else "")
    stealth.record("zapas_alarmy", f"wlaczony:{round(now)}",
                   {"zd": "wlaczony", "alarmy": len(_alarmy.czynne), "od_zera": status["od_zera"],
                    "obwody": sorted(_alarmy.obwody())}, now)


def _wylacz(now: float, powod: str) -> None:
    od = status["od"] or now
    status.update(aktywny=False, od=None, powod=powod)
    log.warning("ZAPAS ALARMÓW UA wyłączony po %.0f min (%s)", (now - od) / 60, powod)
    stealth.record("zapas_alarmy", f"wylaczony:{round(now)}",
                   {"zd": "wylaczony", "min": round((now - od) / 60, 1),
                    "obwody": sorted(_alarmy.obwody())}, now)


def neptun_podaje(neptun_mod, now: float) -> bool:
    """NEPTUN działa I po ostatniej przerwie przysłał już listę alarmów.

    Samo połączenie nie wystarcza: tuż po nim lista jest jeszcze sprzed awarii, a wzięta
    za świeżą zgubiłaby wszystko, co stało się w przerwie."""
    lista = neptun_mod.status.get("alerts_at")
    return bool(neptun_mod.alerts_live(now) and lista and (_padl_od is None or lista > _padl_od))


def przelacz(neptun_mod, now: float | None = None) -> None:
    """Kto podaje alarmy: NEPTUN czy zapas. Wołane co kilka sekund."""
    global _baza, _padl_od, _wrocil_od
    now = now or time.time()
    if neptun_podaje(neptun_mod, now):
        _padl_od = None
        if not status["aktywny"]:
            _baza = (now, [dict(a) for a in neptun_mod.alert_areas or []])
            return
        _wrocil_od = _wrocil_od or now
        if now - _wrocil_od >= config.ZAPAS_ODDAJ_PO_S:
            _wrocil_od = None
            _wylacz(now, "NEPTUN działa")
            _baza = (now, [dict(a) for a in neptun_mod.alert_areas or []])
        return
    _wrocil_od = None
    _padl_od = _padl_od or now
    if not status["aktywny"] and now - _padl_od >= config.ZAPAS_WLACZ_PO_S and zrodlo_ok(now):
        _wlacz(now)


# ── punkty (domyślnie wyłączone) ──────────────────────────────────────────────
async def punkty(neptun_mod, now: float | None = None) -> None:
    """Alarmy z zapasu w punktacji — tylko przy config.ZAPAS_ALARMY_PUNKTY > 0.

    Epizody są WSPÓLNE z NEPTUN-em (neptun._episodes): alarm znany przed awarią nie
    dostaje drugiego sygnału, a alarm zaczęty w czasie awarii NEPTUN po powrocie
    zastaje jako trwający. Zapas kończy tylko epizody, które sam zaczął; alarm zaczęty
    przez NEPTUN kończy NEPTUN, bo awaria nie może sama gasić alarmów."""
    if config.ZAPAS_ALARMY_PUNKTY <= 0 or not dziala(now) or _padl_od is None:
        return
    now = now or time.time()
    czynne = _alarmy.obwody()
    for ob, since in czynne.items():
        _zniknal.pop(ob, None)
        if ob not in neptun_mod._episodes:
            epizod = neptun_mod._norm_since(since)
            neptun_mod._episodes[ob] = {"episode": epizod, "zapas": True}
            await neptun_mod._alert_start(ob, epizod, zapas=config.ZAPAS_ALARMY_PUNKTY)
    for ob, ep in list(neptun_mod._episodes.items()):
        if not ep.get("zapas") or ob in czynne:
            continue
        t = _zniknal.setdefault(ob, now)
        if now - t >= config.UA_ALERT_END_GRACE_S:
            _zniknal.pop(ob, None)
            neptun_mod._episodes.pop(ob, None)
            await neptun_mod._alert_end(ob, ep["episode"], t)


# ── pobieranie ────────────────────────────────────────────────────────────────
async def _strona(client, przed: int | None = None) -> str:
    """Jedna strona podglądu, z limitem rozmiaru. Bez przekierowań: t.me/s/ przekierowuje,
    gdy kanał nie ma już publicznego podglądu — to też jest awaria źródła."""
    adres = f"https://t.me/s/{config.ZAPAS_ALARMY_KANAL}" + (f"?before={int(przed)}" if przed else "")
    dane = bytearray()
    async with client.stream("GET", adres, headers={"User-Agent": UA}) as r:
        if r.status_code != 200:
            raise ValueError(f"HTTP {r.status_code}")
        async for kawalek in r.aiter_bytes():
            dane += kawalek
            if len(dane) > config.ZAPAS_MAX_BYTES:
                raise ValueError("za duża odpowiedź")
    return dane.decode("utf-8", "replace")


async def pobierz(client, now: float | None = None) -> None:
    """Najnowsza strona kanału i — po przerwie — starsze, aż do ostatniego znanego wpisu.

    Bez doczytania przepadłoby odwołanie z przerwy i alarm wisiałby na mapie. Gdy luki
    nie da się zamknąć w ZAPAS_STRON_MAX stronach, stan liczymy od nowa z tego, co jest."""
    global _ostatnie_pobranie, _baza
    teraz = now or time.time()
    _ostatnie_pobranie = teraz
    znany = max(_bufor) if _bufor else None
    # Adres ze stronicowaniem (?before=) pokazuje nowe wpisy szybciej niż główny:
    # pomiar 21.12.2026 mediana 18 s zamiast 54 s od publikacji.
    s = await _strona(client, znany + 1000 if znany else None)
    lista = wpisy(s)
    sprawdz_kanal(s, lista)
    # Pierwszy odczyt: z listą NEPTUN-a wystarczy kilkanaście minut wstecz, bez niej
    # (restart w trakcie awarii) trzeba odtworzyć trwające alarmy z ostatnich godzin.
    cel = teraz - (config.ZAPAS_COFNIJ_S if _baza else config.ZAPAS_COFNIJ_BEZ_LISTY_S)
    zebrane = {w["id"]: w for w in lista}
    for _ in range(config.ZAPAS_STRON_MAX):
        najst = min(zebrane)
        if (najst <= znany + 1) if znany is not None else (zebrane[najst]["t"] <= cel):
            break
        await asyncio.sleep(config.ZAPAS_PRZERWA_STRON_S)
        nowe = [w for w in wpisy(await _strona(client, najst))
                if w["id"] < najst and w["kanal"] == lista[-1]["kanal"]]
        if not nowe:
            break
        zebrane.update({w["id"]: w for w in nowe})
    luka = znany is not None and min(zebrane) > znany + 1
    if luka:
        status["luki"] += 1
        log.warning("zapas alarmów: luka %d → %d, stan od nowa", znany, min(zebrane))
        _bufor.clear()
        _baza = None
    przyjmij(list(zebrane.values()), teraz)
    if luka and status["aktywny"]:
        _odtworz(teraz)


async def run(neptun_mod) -> None:
    if not config.ZAPAS_ALARMY_WLACZONY:
        status.update(enabled=False)
        while True:                       # nadzorca nie wznawia zadania co kilka sekund
            await asyncio.sleep(3600)
    import httpx
    # po starcie serwera chwila na połączenie z NEPTUN-em: z jego listą nie trzeba
    # doczytywać godzin wpisów kanału
    kolejny = time.time() + 20
    async with httpx.AsyncClient(timeout=15, follow_redirects=False) as client:
        while True:
            now = time.time()
            if now >= kolejny:
                try:
                    await pobierz(client)
                except ObceZrodlo as exc:
                    # obcy kanał: natychmiast niedostępny, bez czekania na ZAPAS_SWIEZY_S
                    status.update(gotowy=False, error=str(exc)[:200])
                    log.warning("zapas alarmów niedostępny: %s", exc)
                except Exception as exc:              # noqa: BLE001
                    status.update(error=repr(exc)[:200])
                    log.warning("zapas alarmów: %r", exc)
                # w czasie awarii często, poza nią rzadziej (tylko pilnowanie źródła)
                kolejny = time.time() + (config.ZAPAS_INTERVAL if _padl_od or status["aktywny"]
                                         else config.ZAPAS_INTERVAL_SPOKOJ)
            przelacz(neptun_mod)
            if _padl_od:
                kolejny = min(kolejny, _ostatnie_pobranie + config.ZAPAS_INTERVAL)
            try:
                await punkty(neptun_mod)
            except Exception as exc:                  # noqa: BLE001
                log.warning("zapas alarmów, punkty: %r", exc)
            await asyncio.sleep(3)
