"""Warstwa 2c — media regionalne (RSS) per województwo.

RSS jest źródłem pomocniczym: 0,5 pkt za obiekt+zdarzenie albo 1 pkt za
jednoznaczną relację operacyjną, limit klasy 1 pkt. Punkty dostaje wyłącznie
artykuł przeczytany w całości, który opisuje coś świeżego (article_reader).
Wykluczamy m.in. ćwiczenia, historię i następstwa prawne.
"""
import asyncio
import calendar
import hashlib
import html
import logging
import re
import time
import unicodedata
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

import feedparser
import httpx

from .. import article_reader, config, fusion, slownik_woj, stealth
from ..textmatch import _hits, classify_level, match_keywords


async def _get_with_retry(client: httpx.AsyncClient, url: str, tries: int = 2):
    """GET z jednym ponowieniem — feedy CDN (Google News, portale) bywają
    chwilowo niedostępne; pojedyncza próba za często dawała `ok:false`. Błąd
    zapisujemy przez repr(), bo część wyjątków httpx ma pusty str() (stąd
    wcześniej „error: ''" bez wskazówki, co pada)."""
    last = None
    for i in range(tries):
        try:
            # łączny limit czasu — timeout httpx liczy się na pojedynczą operację, więc
            # wolno sączona odpowiedź mogłaby trzymać połączenie w nieskończoność
            return await asyncio.wait_for(_pobierz_z_limitem(client, url), RSS_MAX_CZAS_S), None
        except Exception as e:
            last = repr(e) or e.__class__.__name__
            if i + 1 < tries:
                await asyncio.sleep(1.5)
    return None, last


# Limit odpowiedzi kanału (audyt 26.10.2026): pobieranie kończy się po RSS_MAX_BAJTOW zamiast
# wczytywać całość do pamięci writera — od września doszło 18 kanałów zagranicznych, a awaria
# 13.09 pokazała, ile kosztuje brak pamięci. Pomiar 26.10 (35 kanałów): mediana 45 KB, max 134 KB.
RSS_MAX_BAJTOW = 2 * 1024 * 1024
RSS_MAX_CZAS_S = 45


class _Odp:
    def __init__(self, content: bytes):
        self.content = content


async def _pobierz_z_limitem(client: httpx.AsyncClient, url: str) -> _Odp:
    async with client.stream("GET", url, headers={"User-Agent": UA}, follow_redirects=True) as r:
        if r.url.scheme not in ("http", "https"):
            raise ValueError(f"przekierowanie na nieobsługiwany schemat: {r.url.scheme}")
        r.raise_for_status()
        deklarowana = r.headers.get("content-length", "")
        if deklarowana.isdigit() and int(deklarowana) > RSS_MAX_BAJTOW:
            raise ValueError(f"kanał za duży: {deklarowana} B")
        tresc = bytearray()
        async for kawalek in r.aiter_bytes():
            tresc += kawalek
            if len(tresc) > RSS_MAX_BAJTOW:
                raise ValueError(f"kanał przekroczył {RSS_MAX_BAJTOW} B")
        return _Odp(bytes(tresc))

log = logging.getLogger("rss")

status = {"feeds": {}}  # url -> {"ok": bool, "last": ts, "error": str}

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/126.0 Safari/537.36")

MAX_AGE_S = 45 * 60   # ignoruj wpisy starsze niż 45 min (stare newsy ≠ sygnał "teraz")


def _vocab(country: str, kind: str, base) -> list[str]:
    """Wspólna lista plus słowa języka tego kanału (NEIGHBOUR_VOCAB, 16.10.2026).

    Kraje spoza NEIGHBOUR_VOCAB dostają wspólną listę bez zmian — Litwa, Łotwa
    i Estonia punktują, więc ich zachowanie nie może zależeć od tego, że doszedł
    fiński czy norweski.
    """
    extra = config.NEIGHBOUR_VOCAB.get(country, {}).get(kind)
    return list(base) + extra if extra else base


def _foreign_markers(country: str) -> list[str]:
    """Znaczniki zagranicy dla kanału z tego kraju.

    Wspólna lista ma „norge”, „norsk”, „finland” — dla czeskiej redakcji to
    zagranica, dla NRK to ON SAM. Bez wycięcia każdy norweski tytuł o „norsk
    luftrom” wypadałby jako zagraniczny.

    Do 25.12.2026 wycinanie dotyczyło tylko krajów z NEIGHBOUR_VOCAB. Ale od 03.10
    wspólna lista ma też znaczniki szóstki sąsiadów, w tym „eston” — i angielski
    tytuł ERR News „… violates Estonian airspace” wypadał jako ZAGRANICZNY dla
    Estonii. Krajom bałtyckim wycinamy więc ich własną NAZWĘ kraju — tylko nazwę,
    nie miejscowości: „druskinink” zawiera „rusk”, a słowackie przejście „Vyšné
    Nemecké” zawiera „nemeck” (niemiecki), i to musi zostać znacznikiem zagranicy.
    """
    markers = _vocab(country, "foreign", config.BALTIC_FOREIGN_MARKERS)
    if country in config.NEIGHBOUR_VOCAB:
        own = config.BALTIC_LOCAL_MARKERS.get(country, ())
    else:
        own = _BALTIC_COUNTRY_MARKERS.get(country, ())
    if not own:
        return markers
    return [m for m in markers if not any(m in loc for loc in own)]


def _bez_akwenow(tl: str) -> str:
    """Tekst bez nazw akwenów od sąsiada („Soome laht”, „Gulf of Finland”)."""
    for fraza in config.BALTIC_SEA_AREA_PHRASES:
        tl = tl.replace(fraza, " ")
    return tl


def _zagranica(tl: str, country: str) -> list[str]:
    """Znaczniki zagranicy w tekście (po wycięciu akwenów przy kraju)."""
    tl = _bez_akwenow(tl)
    return [m for m in _foreign_markers(country) if m in tl]


def _w_kraju(tl: str, country: str) -> bool:
    """Czy tekst nazywa miejsce albo sam kraj `country`."""
    return any(m in tl for m in (*config.BALTIC_LOCAL_MARKERS.get(country, ()),
                                 *_ALL_COUNTRY_MARKERS.get(country, ())))


def _kategorie(entry) -> set[str]:
    """Kategorie wpisu RSS („Välismaa”, „Arvamus”) małymi literami."""
    return {(t.get("term") or "").strip().lower()
            for t in (entry.get("tags") or ()) if t.get("term")}


def _journal_only(*countries: str) -> bool:
    """Kraj na etapie „tylko dziennik”: decyzja do obserwacji, nic do fuzji."""
    return any(c in config.NEIGHBOUR_JOURNAL_ONLY for c in countries)


def _is_baltic_clear(text: str, country: str = "") -> bool:
    tl = text.lower()
    return (any(word in tl for word in _vocab(country, "clear", config.BALTIC_CLEAR_KEYWORDS))
            and any(word in tl for word in
                    _vocab(country, "clear_context", config.BALTIC_CLEAR_CONTEXT)))


def _speaker_quote(title_l: str, country: str = "") -> bool:
    """Tytuł „Osoba: cytat” („KOP vadas: neturėjome…”, „Gaižauskas: nesutinku…”) to
    wypowiedź o alarmie, nie jego ogłoszenie. Przedrostek z hasłem alarmu („Oro pavojus
    Vilniuje: …”) zostaje ogłoszeniem."""
    m = re.match(r"^([^:–—]{2,80}):\s", title_l)
    if not m:
        return False
    prefix = m.group(1)
    alert_words = _vocab(country, "alert", config.BALTIC_ALERT_KEYWORDS)
    # „Osoba apie temat: cytat”. 11.11.2026 LRT „Pulkininkas apie Baltarusijos skambutį
    # dėl oro pavojaus: jie mus įspėjo vos antrą kartą” dało Litwie alarm, bo hasło
    # alarmu stało w przedrostku — ale po „apie”, czyli jako temat wypowiedzi pułkownika.
    # Liczy się to, co stoi PRZED „apie”: „Įspėjimas apie oro pavojų: …” zostaje ogłoszeniem.
    kto, apie, _ = prefix.partition(" apie ")
    if apie and kto.strip() and not any(w in kto for w in alert_words) \
            and not any(w in kto for w in ("įspėj", "perspėj", "pranešim")):
        return True
    return len(prefix) <= 40 and not any(w in prefix for w in alert_words)


def _publicystyka(title_l: str, country: str) -> bool:
    """Statystyka, cytat na początku albo rubryka „Autor/ ” — dla kanałów MD i RO
    (14.11.2026: takie tytuły szły na mapę jako karty „Obserwacja MD”)."""
    if any(re.search(p, title_l)
           for p in config.NEIGHBOUR_DISCUSSION_PATTERNS.get(country, ())):
        return True
    if country in config.NEIGHBOUR_TAG_COUNTRIES:
        m = re.match(r"^([^/|:]{2,30})/\s", title_l)
        if m and m.group(1).strip() not in config.NEIGHBOUR_NEWS_TAGS:
            return True
    return False


_BALTIC_TZ = ZoneInfo("Europe/Vilnius")      # LT, LV i EE mają ten sam czas
_BALTIC_TIME_RE = re.compile(
    r"(?:\b(\d{1,2})[:.](\d{2})\s*val\b)|(?:\b(?:plkst\.?|kell|at|apie)\s*(\d{1,2})[:.](\d{2})\b)")


def _baltic_stale(text: str, age: float, now: float, country: str = "") -> str | None:
    """Powód, dla którego wpis to nie „teraz” — albo None, gdy jest świeży."""
    if age > config.BALTIC_MAX_AGE_MIN * 60:
        return f"wiek {int(age // 60)} min"
    words = set(re.findall(r"\w+", text))
    past = sorted(words & set(_vocab(country, "past", config.BALTIC_PAST_TIME_WORDS)))
    past += [p for p in _vocab(country, "past_phrases", config.BALTIC_PAST_TIME_PHRASES)
             if p in text]
    if past:
        return "czas przeszły: " + ", ".join(past[:3])
    local = datetime.fromtimestamp(now, _BALTIC_TZ)
    olds, found = [], 0
    for m in _BALTIC_TIME_RE.finditer(text):
        hh, mm = (m.group(1), m.group(2)) if m.group(1) else (m.group(3), m.group(4))
        if int(hh) > 23 or int(mm) > 59:
            continue
        found += 1
        ev = local.replace(hour=int(hh), minute=int(mm), second=0, microsecond=0)
        if ev > local + timedelta(minutes=10):       # godzina „z przyszłości” = wczoraj
            ev -= timedelta(days=1)
        if (local - ev).total_seconds() > config.BALTIC_EVENT_TIME_MAX_MIN * 60:
            olds.append(f"{int(hh):02d}:{mm}")
    if found and len(olds) == found:
        return "godzina zdarzenia " + ", ".join(olds[:3])
    return None


def _baltic_decision(country: str, kind: str, stale: str | None, title: str, link: str,
                     feed: str, age: float, now: float) -> None:
    # z tytułem: żywy artykuł (ten sam link) ma w nocy kilka brzmień, każde to osobna decyzja
    key = hashlib.sha1(f"{kind}|{link or title}|{title}".encode()).hexdigest()[:16]
    stealth.record("baltic_media_decision", key, {
        "country": country, "kind": kind, "decision": "skip" if stale else "signal",
        "reason": stale, "title": title[:200], "link": link, "feed": feed,
        "age_min": round(age / 60, 1)}, ts=now)


def _targets(country: str) -> dict[str, float]:
    """Województwa, których dotyczy zdarzenie w tym kraju, z wagą odległości.

    Bałtyk świeci na północ, Słowacja i Węgry na południe, Czechy na zachód —
    jedna wspólna lista czterech województw (BALTIC_TARGET_WEIGHTS) pasowała
    tylko do trzech pierwszych krajów.
    """
    return config.NEIGHBOUR_TARGET_WEIGHTS.get(country, config.BALTIC_TARGET_WEIGHTS)


def _shadow(country: str) -> bool:
    """Czy kraj jest w trybie cienia: sygnał i karta tak, punkty nie."""
    return country in config.NEIGHBOUR_SHADOW


def _local_hit(title_l: str, country: str) -> bool:
    """Czy tytuł nazywa miejsce w TYM kraju."""
    return any(m in title_l for m in config.BALTIC_LOCAL_MARKERS.get(country, ()))


def _baltic_abroad(title: str, country: str) -> bool:
    """Czy tytuł mówi o alarmie GDZIE INDZIEJ niż w tym kraju bałtyckim.

    Sprawdzenie zagranicy działało dotąd tylko dla incydentów; alarm przechodził
    po samym słowie kluczowym, więc litewska relacja o alarmie w Rijadzie liczyła
    się jak alarm nad Litwą (19.09.2026). Tytuł, który obok zagranicy wymienia
    miejsce w kraju, zostaje — to nasz alarm z zagranicznym kontekstem.
    """
    tl = title.lower()
    if not _zagranica(tl, country):
        return False
    return not any(m in tl for m in config.BALTIC_LOCAL_MARKERS.get(country, ()))


_ALERT_THING_WORD_RE = re.compile(
    r"\w*(?:" + "|".join(map(re.escape, config.BALTIC_ALERT_THING_STEMS)) + r")\w*")
# reszta słowa hasła („air alert|s”), ewentualnie „warning / notification” („air raid
# warning system”), i zaraz po tym rzeczownik „app / system”
_ALERT_THING_AFTER_RE = re.compile(
    r"\w*(?:\s+(?:warning|warnings|alert|alerts|notification|notifications|siren|sirens))?"
    r"\s+(?:" + "|".join(map(re.escape, config.BALTIC_ALERT_THING_NOUNS)) + r")\b")


def _alert_word_counts(word: str, tl: str) -> bool:
    """Czy hasło występuje choć raz jako ogłoszenie, a nie nazwa narzędzia."""
    return any(not _ALERT_THING_AFTER_RE.match(tl, m.end())
               for m in re.finditer(re.escape(word), tl))


def _is_baltic_alert(text: str, country: str = "") -> list[str]:
    tl = text.lower()
    if any(word in tl for word in _vocab(country, "exclude", config.BALTIC_EXCLUDE_KEYWORDS)):
        return []
    words = set(re.findall(r"\w+", tl))
    if words & set(_vocab(country, "past_markers", config.BALTIC_ALERT_PAST_MARKERS)):
        return []
    # Hasło wewnątrz nazwy aplikacji lub systemu to temat, nie ogłoszenie. 12.11.2026
    # ERR „Eesti töötab … välja uut ohuteavitusrakendust” (nowa aplikacja ostrzegawcza)
    # dało Estonii alarm, bo „ohuteavitus” siedzi w „ohuteavitusrakendust”. Wycinamy
    # tylko to jedno słowo: „Õhuoht …: ohuteavitusrakendus saatis hoiatuse” dalej
    # trafia przez „õhuoht”.
    tl = _ALERT_THING_WORD_RE.sub(" ", tl)
    # Po angielsku narzędzie to osobne słowo po haśle: 13.11.2026 ERR News „Estonia
    # developing Ukraine-inspired air alert app” znów dało Estonii alarm.
    hits = [word for word in _vocab(country, "alert", config.BALTIC_ALERT_KEYWORDS)
            if word in tl and _alert_word_counts(word, tl)]
    # RO-Alert to JEDEN system na burze, powodzie, pożary i drony. Samo
    # „mesaj RO-Alert" nie mówi nic o powietrzu, więc dla krajów z
    # NEIGHBOUR_ALERT_NEEDS_AIR ogłoszenie liczy się tylko razem ze słowem
    # o przestrzeni, dronie albo rakiecie.
    if hits and country in config.NEIGHBOUR_ALERT_NEEDS_AIR:
        if not any(word in tl for word in _vocab(country, "air", config.BALTIC_AIR_KEYWORDS)):
            return []
    return hits


# Stan per kraj do okna „Źródła” w aplikacji i do łączenia doniesień z kilku
# redakcji: ten sam alarm w LRT i 15min to jedno zdarzenie, nie dwa.
# Kraje „tylko dziennik” (BG/FI/NO) celowo poza tym słownikiem: trafia on do
# sekcji `health` w /api/state, której ETag nie zmienił się przez 3 minuty
# pomiaru z 27.09.2026. „Ostatni artykuł” sześciu nowych kanałów zmieniałby go
# co kilka minut i każdy klient dobierałby 2,4 KB na darmo. Ich zdrowie widać
# w pełnym /api/health (status["feeds"]).
baltic = {c: {"feeds_ok": 0, "feeds": 0, "newest_item": None, "last_alert": None}
          for c in config.BALTIC_COUNTRY_NAMES if c not in config.NEIGHBOUR_JOURNAL_ONLY}
_baltic_active: dict[str, dict] = {}     # kraj -> {"incident_key", "at"}
_baltic_clears_seen: set[str] = set()
_baltic_alerted: set[str] = set()        # incident_key, za które coś przyznano
# kraj -> chwila pierwszego zobaczenia odwołania. 18.10.2026: angielski LSM
# opublikował „Possible air threat alert…” o 07:53, a my przeczytaliśmy go o 08:21,
# w tym samym obiegu co łotewskie „Beidzies…” (koniec 08:12). Odwołanie zdjęło
# aktywny alarm, więc spóźniony artykuł wszedł jako NOWY alarm na godzinę.
_baltic_cleared_at: dict[str, float] = {}
BALTIC_ACTIVE_S = 3 * 3600
# incident_key -> (wersja tytułu, chwila pierwszego zobaczenia tej wersji albo None).
# 10/11.11.2026: LRT prowadzi JEDEN żywy artykuł o alarmach (nr 3007328) — zmienia
# mu tytuł i ścieżkę, a `pubDate` zostaje z pierwszego alarmu nocy. Złapaliśmy go
# o 20:58 UTC jako prawdopodobny alarm Wilno/Uciana, ale zmiana tytułu na czerwony
# alarm w Druskienikach i Łoździejach (22:45, tuż przy Polsce) przepadła po cichu:
# wiek liczony od `pubDate` miał 109 min przy limicie MAX_AGE_S, a ten sam artykuł
# nie mógł dać drugiego alarmu. Teraz nowy tytuł znanego artykułu to nowa wersja:
# wiek liczymy od chwili, w której ją zobaczyliśmy. Pierwsze zobaczenie artykułu
# (także po restarcie) zostaje przy `pubDate` — stary artykuł nie udaje świeżego.
_baltic_wersje: dict[str, tuple[str, float | None]] = {}
BALTIC_WERSJE_MAX = 2000


def _wersja_tytulu(title: str) -> str:
    return hashlib.sha1(re.sub(r"\s+", " ", title.strip().lower()).encode()).hexdigest()[:10]


def _wiek_wersji(incident_key: str, title: str, age: float, now: float) -> tuple[str, float]:
    """(wersja tytułu, wiek do decyzji). Patrz `_baltic_wersje`."""
    wersja = _wersja_tytulu(title)
    poprzednia = _baltic_wersje.get(incident_key)
    if poprzednia is None:
        if len(_baltic_wersje) >= BALTIC_WERSJE_MAX:
            _baltic_wersje.pop(next(iter(_baltic_wersje)))
        _baltic_wersje[incident_key] = (wersja, None)
    elif poprzednia[0] != wersja:
        _baltic_wersje[incident_key] = (wersja, now)
    od = _baltic_wersje[incident_key][1]
    return wersja, (now - od if od is not None else age)


def _baltic_incident_key(link: str, title: str, country: str) -> str:
    """Stabilny identyfikator rozwijanego artykułu/zdarzenia.

    LSM zmienia slug przy przejściu „alarm” → „alarm zakończony”, ale zostawia
    końcowe ``a661158``. ERR analogicznie zachowuje numer artykułu. Dzięki temu
    odwołanie wygasza właściwy sygnał, a nie wszystkie równoległe alerty kraju.
    """
    for pattern in (r"(?:^|[./-])(a\d{5,})(?:[/?#.-]|$)",
                    r"(?:^|[./-])(\d{7,})(?:[/?#.-]|$)"):
        m = re.search(pattern, link, re.I)
        if m:
            return f"{country}:{m.group(1).lower()}"
    path = urlparse(link).path.rstrip("/").lower()
    basis = path.rsplit("/", 1)[-1] if path else title.lower()
    # Fallback służy tylko deduplikacji. Nie próbujemy agresywnie łączyć różnych
    # regionów jednego kraju, bo odwołanie jednego alarmu mogłoby skasować drugi.
    return f"{country}:fallback:{hashlib.sha1(basis.encode()).hexdigest()[:12]}"


def _match_keywords(text: str) -> list[str]:
    return match_keywords(text, config.ALERT_CRITICAL_KEYWORDS,
                          config.ALERT_AIR_KEYWORDS, config.ALERT_EVENT_KEYWORDS,
                          config.EXCLUDE_KEYWORDS, config.SOFT_EXCLUDE_KEYWORDS)


def _fold(s: str) -> str:
    """Małe litery bez znaków diakrytycznych — część źródeł pisze „Chelm", nie „Chełm"."""
    s = unicodedata.normalize("NFD", s.lower())
    s = "".join(c for c in s if not unicodedata.combining(c))
    # ł/Ł nie rozkładają się w NFD, trzeba je podmienić osobno
    return s.replace("ł", "l").replace("Ł", "l")


def _mentions_abroad(text: str) -> bool:
    """Czy tekst umiejscawia zdarzenie poza Polską."""
    tl = _fold(text)
    return any(_fold(k) in tl for k in config.FOREIGN_PLACE_MARKERS)


def _is_media_clear(text: str) -> bool:
    """Czy artykuł ogłasza koniec zagrożenia, a nie zagrożenie."""
    tl = _fold(text)
    return any(_fold(k) in tl for k in config.MEDIA_CLEAR_KEYWORDS)


def _match_voivs(text: str, regions_only: bool = False) -> list[str]:
    """WSZYSTKIE województwa wymienione w tekście, w kolejności wystąpienia.

    Do 1.7.28 zwracaliśmy jedno — z najdłuższym hasłem — i alert RCB „dla województw
    lubelskiego i podkarpackiego” trafiał tylko do podkarpackiego (12.09.2026).
    Od 23.10.2026 rozpoznanie idzie po pełnych formach z PoliMorf i TERYT, całymi
    słowami (app/slownik_woj.py): rdzenie dawały „Biała Podlaska” → podlaskie
    i „Augustówka” → podlaskie. regions_only — tylko regiony nazwane wprost
    („…i podkarpackiego”, „na Opolszczyźnie”), bez miast."""
    return slownik_woj.wojewodztwa(text, tylko_regiony=regions_only)


def _gdzie_indziej(title: str) -> bool:
    """Czy TYTUŁ umiejscawia zdarzenie poza regionem kanału (morze, inny kraniec Polski)."""
    t = (title or "").lower()
    return any(m in t for m in config.MEDIA_ELSEWHERE_MARKERS)


def _article_voivs(title: str, text: str) -> list[str]:
    """Województwa artykułu (21.09.2026).

    Gdy TYTUŁ wskazuje województwo („Alert RCB w Lubelskiem!”), z opisu dokładamy
    tylko regiony nazwane wprost („…i podkarpackiego”, „na Opolszczyźnie”), a nie
    pojedyncze miasta. Opisy RSS Radia Lublin zawierały zapowiedzi innych artykułów
    („Wrocławskie sparingi Startu Lublin”) — alert dla lubelskiego dostawał po 1 pkt
    także w opolskim i dolnośląskim (21.09 i 13.09). Bez województwa w tytule
    działa jak dotąd: cały tekst, łącznie z miastami.
    """
    in_title = _match_voivs(_neutralize_places(title))
    if not in_title:
        return _match_voivs(_neutralize_places(text))
    extra = _match_voivs(_neutralize_places(text), regions_only=True)
    return in_title + [v for v in extra if v not in in_title]


_REGION_NEUTRAL = [re.compile(p, re.I | re.UNICODE) for p in config.REGION_NEUTRAL_PATTERNS]


_TEASERS = [re.compile(p, re.I | re.UNICODE) for p in config.MEDIA_TEASER_PATTERNS]


def _strip_teasers(summary: str) -> str:
    """Opis RSS bez odnośników do innych artykułów („CZYTAJ: …”) i encji HTML."""
    text = html.unescape(summary or "")
    for pattern in _TEASERS:
        text = pattern.sub(" ", text)
    return text


def _neutralize_places(text: str) -> str:
    """Wycina nazwy miejsc, które nie umiejscawiają zdarzenia („Kijów–Warszawa")."""
    for pattern in _REGION_NEUTRAL:
        text = pattern.sub(" ", text)
    return text


def _clear_in_context(text: str) -> bool:
    """Odwołanie zagrożenia z powietrza, także bez frazy alarmowej w tytule."""
    return _is_media_clear(text) and bool(_hits(text.lower(), config.MEDIA_CLEAR_CONTEXT))


def _strip_publisher(text: str, publisher: str) -> str:
    """Usuwa nazwę redakcji z tekstu poddawanego dopasowaniu.

    Wydawca mówi, KTO napisał, a nie GDZIE się stało. „Radio Szczecin" czy
    „MiastoKolobrzeg.pl" przypisywały artykuł o Rumunii do zachodniopomorskiego.
    Wyświetlany tytuł zostaje nietknięty — tam nazwa źródła jest przydatna.
    """
    p = (publisher or "").strip()
    if len(p) < 3:
        return text
    out = text.replace(" - " + p, " ").replace(p, " ")
    return out if out.strip() else text


def _title_publisher(title: str) -> str:
    """Google News dopisuje redakcję po „ - " na końcu tytułu."""
    return title.rsplit(" - ", 1)[1].strip() if " - " in title else ""


def _classify(text: str):
    return classify_level(text, config.ALERT_CRITICAL_KEYWORDS,
                          config.ALERT_AIR_KEYWORDS, config.ALERT_EVENT_KEYWORDS,
                          config.EXCLUDE_KEYWORDS, config.SOFT_EXCLUDE_KEYWORDS,
                          weak_phrases=config.MEDIA_WEAK_PHRASES,
                          pair_words=config.RCB_HEADLINE_WORDS,
                          pair_context=config.RCB_HEADLINE_CONTEXT)


# ── Fala QRA ────────────────────────────────────────────────────────────────────
QRA_RE = re.compile(
    r"(?<!\w)(poderwa(ła|ło|li|ły|no|ne|ny|nie|nych)|podrywa|operuje (polskie )?lotnictwo|"
    r"lotnictwo operuje|operowanie (polskiego |wojskowego )?lotnictwa|rozpoczęło (się )?operowanie|"
    r"myśliwce w powietrzu|lotnictwo w powietrzu|uruchomiło lotnictwo)", re.I | re.UNICODE)
QRA_AIR_RE = re.compile(r"myśliwc|samolot|lotnictw|f-16|f-35|f-15|mig|eurofighter|gripen|"
                        r"dyżurn|operowani", re.I | re.UNICODE)

_qra_articles: dict[str, dict] = {}      # klucz artykułu -> dane (w pamięci, 6 h)
_qra_last_wave: dict[str, float] = {}    # grupa -> czas wykrycia fali
_qra_restored = False


def _norm_publisher(name: str) -> str:
    n = _fold(name or "").strip()
    # „Onet" i „Onet Wiadomości" to jedna redakcja
    n = re.sub(r"(?<![a-z])(wiadomosci|wydarzenia|informacje|news|portal|serwis)(?![a-z])", " ", n)
    n = re.sub(r"\.(pl|com|eu|info|net)$", "", n)
    return re.sub(r"[^a-z0-9]+", "", n)


def _qra_group(text: str) -> str:
    """'north' | 'east' | 'foreign' — gdzie dzieje się poderwanie."""
    tl = text.lower()
    if _hits(tl, config.QRA_FOREIGN_STRONG):
        return "foreign"
    if _hits(tl, config.QRA_BALTIC_MARKERS):
        return "north"
    polish = bool(_hits(tl, config.QRA_POLISH_MARKERS)) or bool(_match_voivs(text))
    if (_mentions_abroad(text) or _hits(tl, config.QRA_NATO_MARKERS)) and not polish:
        return "foreign"
    return "east"


def _qra_observe(title: str, text: str, publisher: str, link: str, feed: str,
                 pub_ts: float | None, now: float) -> None:
    """Zapamiętuje artykuł o poderwaniu lotnictwa (także zagraniczny) i loguje stealth."""
    if not QRA_RE.search(text) or not QRA_AIR_RE.search(text):
        return
    key = hashlib.sha1((link or title).encode()).hexdigest()[:16]
    if key in _qra_articles:
        return
    art = {
        "title": title[:200], "publisher": publisher, "pub_norm": _norm_publisher(publisher),
        "link": link, "feed": feed, "pub_ts": pub_ts, "seen_ts": now,
        "group": _qra_group(text),
        "clear": _is_media_clear(text) or bool(re.search(r"zakończ|odwoł", text, re.I)),
        "vetoed": _hits(text.lower(), config.EXCLUDE_KEYWORDS)[:3],
    }
    _qra_articles[key] = art
    stealth.record("qra_article", key, {
        **{k: v for k, v in art.items() if k not in ("pub_norm", "pub_ts", "seen_ts")},
        "pub": stealth._iso(pub_ts) if pub_ts else None,
        "seen": stealth._iso(now),
        "delay_s": round(now - pub_ts) if pub_ts else None,
    }, pub_ts or now)


def _polish_count(n: int) -> str:
    if n == 1:
        return "1 redakcja"
    if n % 10 in (2, 3, 4) and n % 100 not in (12, 13, 14):
        return f"{n} redakcje"
    return f"{n} redakcji"


def _qra_restore() -> None:
    """Po restarcie odtwarza okres karencji z dziennika, żeby fala nie wróciła."""
    global _qra_restored
    if _qra_restored:
        return
    _qra_restored = True
    for row in stealth.query("qra_wave", config.QRA_WAVE_COOLDOWN_MIN):
        try:
            ts = datetime.fromisoformat(row["ts"]).timestamp()
        except (KeyError, TypeError, ValueError):
            continue
        g = row.get("group")
        if g and ts > _qra_last_wave.get(g, 0):
            _qra_last_wave[g] = ts


async def _qra_evaluate(now: float) -> list[dict]:
    """Fala = co najmniej N różnych redakcji w oknie, świeże, bez odwołania.

    Krajowa (wschód) i bałtycka (północ) dają sygnał mediów 1,0; zagraniczna
    trafia wyłącznie do dziennika stealth."""
    _qra_restore()
    window = config.QRA_WAVE_WINDOW_MIN * 60
    for k, a in list(_qra_articles.items()):
        if now - a["seen_ts"] > 6 * 3600:
            _qra_articles.pop(k, None)
    fresh = [a for a in _qra_articles.values()
             if a["pub_ts"] and -300 <= now - a["pub_ts"] <= window]
    waves = []
    for group in ("east", "north", "foreign"):
        arts = sorted((a for a in fresh if a["group"] == group and not a["clear"]
                       and not a["vetoed"] and a["pub_norm"]), key=lambda a: a["pub_ts"])
        by_pub: dict[str, dict] = {}
        for a in arts:
            by_pub.setdefault(a["pub_norm"], a)
        if len(by_pub) < config.QRA_WAVE_MIN_PUBLISHERS:
            continue
        latest_clear = max((a["pub_ts"] for a in fresh if a["clear"] and a["group"] == group),
                           default=0)
        if latest_clear and latest_clear >= arts[-1]["pub_ts"]:
            continue
        if now - _qra_last_wave.get(group, 0) < config.QRA_WAVE_COOLDOWN_MIN * 60:
            continue
        _qra_last_wave[group] = now
        first = min(a["pub_ts"] for a in by_pub.values())
        confirm = sorted(a["pub_ts"] for a in by_pub.values())[config.QRA_WAVE_MIN_PUBLISHERS - 1]
        n = len(by_pub)
        scored = group in config.QRA_WAVE_TARGETS
        try:
            support = stealth.air_support_summary(90)
        except Exception:                          # noqa: BLE001
            support = {}
        wave = {
            "group": group, "publishers": [a["publisher"] for a in by_pub.values()],
            "count": n, "first_pub": stealth._iso(first), "confirm_pub": stealth._iso(confirm),
            "detected": stealth._iso(now), "scored": scored,
            "targets": config.QRA_WAVE_TARGETS.get(group, []),
            "articles": [{"title": a["title"], "publisher": a["publisher"], "link": a["link"],
                          "pub": stealth._iso(a["pub_ts"])} for a in by_pub.values()],
            "air_support_90min": support,
        }
        stealth.record("qra_wave", f"{group}:{int(first)}", wave, now)
        waves.append(wave)
        log.info("fala QRA %s: %s (%s)", group, _polish_count(n), ", ".join(wave["publishers"]))
        if not scored:
            continue
        where = "nad Bałtykiem " if group == "north" else ""
        for voiv in config.QRA_WAVE_TARGETS[group]:
            await fusion.ingest(
                source="media", event_type="media_qra_wave", voivodeship=voiv,
                points=config.POINTS["media_qra_wave"],
                title=(f"Media: wojsko poderwało lotnictwo {where}— potwierdziły "
                       f"{_polish_count(n)}"),
                details={"qra_wave": True, "group": group, "publishers": wave["publishers"],
                         "articles": wave["articles"], "first_pub": wave["first_pub"],
                         "link": wave["articles"][0]["link"]},
                dedup_key=f"qra-wave:{group}:{int(first)}:{voiv}",
            )
    return waves


async def _check_feed(client: httpx.AsyncClient, url: str, default_voiv: str | None):
    st = status["feeds"].setdefault(url, {})
    r, err = await _get_with_retry(client, url)
    if err is not None:
        st.update(ok=False, error=err)
        return
    parsed = feedparser.parse(r.content)
    st.update(ok=True, last=time.time(), error=None)
    feed_title = ((parsed.get("feed") or {}).get("title") or "").strip()

    now = time.time()
    for entry in parsed.entries[:30]:
        title = entry.get("title", "")
        summary = _strip_teasers(entry.get("summary", "") or entry.get("description", ""))
        publisher = (((entry.get("source") or {}) or {}).get("title")
                     or _title_publisher(title) or feed_title)
        # Nazwa redakcji nie mówi, GDZIE się stało — wycinamy ją z każdego kanału
        # (dopisek w tytule Google News i nazwa kanału redakcji lokalnej).
        text = _strip_publisher(f"{title} {summary}", publisher)
        if feed_title and feed_title != publisher:
            text = _strip_publisher(text, feed_title)
        link = entry.get("link", "")
        t = entry.get("published_parsed") or entry.get("updated_parsed")
        pub_ts = calendar.timegm(t) if t else None
        # Fala QRA i dziennik stealth widzą też artykuły starsze i zagraniczne.
        if config.SHADOW_QRA:
            try:
                _qra_observe(title, text, publisher, link, url, pub_ts, now)
            except Exception as exc:               # noqa: BLE001
                log.warning("QRA: %s", exc)
        # wiek wpisu
        if pub_ts and now - pub_ts > MAX_AGE_S:
            continue
        # SIŁA trafienia decyduje o wadze: relacja operacyjna = 1,5, a słabsze
        # obiekt+zdarzenie = 1,0. Obie wartości wymagają innej klasy źródła.
        level, hits = _classify(text)
        clear = _is_media_clear(text)
        # Odwołanie bez frazy alarmowej („Zakończono operowanie lotnictwa") też
        # wygasza — pod warunkiem kontekstu powietrznego i braku twardego weta.
        if not level and not (clear and _clear_in_context(text)
                              and not _hits(text.lower(), config.EXCLUDE_KEYWORDS)):
            continue
        pts = config.POINTS["media_critical"] if level == "critical" else config.POINTS["media_keywords"]
        voivs = _article_voivs(_strip_publisher(title, publisher), text)
        if not voivs and default_voiv and not _mentions_abroad(text) and not _gdzie_indziej(title):
            # Domyślny region kanału jest DOMNIEMANIEM, nie faktem: stosujemy go
            # tylko wtedy, gdy tekst nie umiejscawia zdarzenia za granicą ANI
            # w innej części Polski (23.09.2026: „Polskie myśliwce przechwyciły
            # rosyjski Ił-20 nad Bałtykiem" z lubelskiego portalu dało 0,5 pkt
            # lubelskiemu, choć zdarzenie było 500 km dalej).
            voivs = [default_voiv]
        if not voivs:
            continue
        dedup = "media:" + hashlib.sha1((link or title).encode()).hexdigest()[:16]
        # Tekst mówiący, że jest PO wszystkim, nie jest dowodem zagrożenia.
        # Punkty 0 są celowe: wpis zostaje w historii i wygasza wcześniejsze
        # doniesienia medialne w tym województwie (patrz fusion.accumulate).
        if clear:
            for voiv in voivs:
                await fusion.ingest(
                    source="media", event_type="media_clear", voivodeship=voiv,
                    points=0.0, title=f"Media: odwołanie — „{title[:110]}”",
                    details={"link": link, "clear": True, "feed": url, "publisher": publisher},
                    dedup_key=f"media-clear:{dedup}:{voiv}",
                )
            continue
        # Punkty tylko za artykuł PRZECZYTANY w całości i opisujący coś świeżego
        # (article_reader). Relacja z wcześniejszego zdarzenia albo artykuł, którego
        # nie da się przeczytać, zostaje w panelu z linkiem — fuzja liczy go za 0.
        source = entry.get("source") or {}
        published = (datetime.fromtimestamp(calendar.timegm(t), timezone.utc) if t else None)
        article = await article_reader.read_article(
            client, link, title, source.get("title", "") or publisher,
            source.get("href", ""), published)
        # Województwo w kluczu deduplikacji: jeden artykuł o dwóch regionach ma
        # dać sygnał w każdym z nich, a nie zniknąć po pierwszym zapisie.
        for voiv in voivs:
            await fusion.ingest(
                source="media", event_type="media_keywords", voivodeship=voiv,
                points=pts,
                title=f"Media: „{title[:120]}”",
                details={"link": link, "keywords": hits, "feed": url, "level": level,
                         "voivodeships": voivs, "article": article, "publisher": publisher},
                dedup_key=f"{dedup}:{voiv}",
            )


KANAL_MARTWY_S = 3 * 3600       # po tylu godzinach błędów kanał trafia do logu jako martwy
KANAL_MARTWY_LOG_CO_S = 6 * 3600


def _kanal_nie_dziala(st: dict, url: str) -> None:
    """11.11.2026: 15min.lt odpowiadał 403 od tygodni (ostatni sygnał 18.10), a błąd
    był widoczny tylko w /api/health, którego nikt nie czytał. Kanał niedziałający
    dłużej niż KANAL_MARTWY_S zostawia ostrzeżenie w logu (co KANAL_MARTWY_LOG_CO_S)
    i znacznik `dead_h` w statusie — do tygodniowego przeglądu."""
    teraz = time.time()
    od = st.setdefault("fail_since", teraz)
    if teraz - od < KANAL_MARTWY_S:
        return
    st["dead_h"] = round((teraz - od) / 3600, 1)
    if teraz - st.get("dead_logged", 0) >= KANAL_MARTWY_LOG_CO_S:
        st["dead_logged"] = teraz
        log.warning("Kanał %s nie działa od %.1f h: %s", url, st["dead_h"], st.get("error"))


async def _check_baltic_feed(client: httpx.AsyncClient, url: str, country: str):
    """Media sąsiada: incydent albo ogłoszony alarm powietrzny u sąsiada.

    LT/LV/EE punktują (kontekst dla północy, nie potwierdzenie). MD/RO/SK/CZ/SE/HU
    od 03.10.2026 chodzą w trybie cienia — karta i dziennik tak, punkty nie.
    BG/FI/NO od 16.10.2026 tylko do dziennika (NEIGHBOUR_JOURNAL_ONLY).
    """
    st = status["feeds"].setdefault(url, {})
    st["country"] = country
    r, err = await _get_with_retry(client, url)
    if err is not None:
        st.update(ok=False, error=err)
        _kanal_nie_dziala(st, url)
        return
    st.pop("fail_since", None)
    parsed = feedparser.parse(r.content)
    dated = [e for e in parsed.entries
             if e.get("published_parsed") or e.get("updated_parsed")]
    if not dated:
        # Odpowiedź 200 bez artykułów to nie działający kanał — tak wyglądał
        # delfi.lt po zmianie adresu (same nazwy działów).
        st.update(ok=False, error="kanał nie zawiera artykułów z datą")
        return
    newest = max(calendar.timegm(e.get("published_parsed") or e.get("updated_parsed"))
                 for e in dated)
    now = time.time()
    st.update(ok=True, last=now, error=None, newest_item=newest)
    await _baltic_entries(parsed.entries[:40], url, country, now)


# Kraj, o którym MÓWI tytuł (22.09.2026): portal litewski opisujący alarm na Łotwie
# był liczony jako alarm litewski (waga 0,3 zamiast 0,18). Nazwy w językach LT/LV/EE,
# angielskim, rosyjskim i polskim — dopasowanie po rdzeniu, bez wielkich liter.
_BALTIC_COUNTRY_MARKERS = {
    "LT": ("lietuv", "lithuan", "leedu", "литв", "litw"),
    "LV": ("latvij", "läti", "latvia", "латви", "łotw", "lotw"),
    "EE": ("estij", "igaunij", "eesti", "estonia", "эстон", "estoni"),
}


# Te same przeniesienia poza Bałtykiem: rumuńskie media piszą o Mołdawii TYM
# SAMYM językiem, czeskie o Słowacji i odwrotnie. Grupy są rozdzielne, więc
# marker rumuński nie przeniesie zdarzenia na Szwecję.
_COUNTRY_GROUPS = [("LT", "LV", "EE")] + [tuple(g) for g in config.NEIGHBOUR_COUNTRY_GROUPS]
_ALL_COUNTRY_MARKERS = {**_BALTIC_COUNTRY_MARKERS, **config.NEIGHBOUR_COUNTRY_MARKERS}


def _baltic_other_named(title_l: str, feed_country: str) -> set[str]:
    """Inne kraje z grupy wymienione w tytule, gdy tytuł NIE wymienia kraju redakcji.

    18.10.2026: ERR (Estonia) „Läti ja Leedu andsid öösel õhuohu hoiatuse” —
    „Łotwa i Litwa ogłosiły w nocy alarm” — liczył się jako alarm nad Estonią,
    bo przy dwóch innych krajach _baltic_named_country zostawia kraj redakcji."""
    grupa = next((g for g in _COUNTRY_GROUPS if feed_country in g), (feed_country,))
    named = {c for c in grupa
             if any(m in title_l for m in _ALL_COUNTRY_MARKERS.get(c, ()))}
    return set() if feed_country in named else named - {feed_country}


def _baltic_named_country(title_l: str, feed_country: str) -> str:
    """Kraj z tytułu, gdy tytuł wprost nazywa JEDEN inny kraj z tej samej grupy."""
    grupa = next((g for g in _COUNTRY_GROUPS if feed_country in g), (feed_country,))
    named = {c for c in grupa
             if any(m in title_l for m in _ALL_COUNTRY_MARKERS.get(c, ()))}
    others = named - {feed_country}
    return next(iter(others)) if len(others) == 1 and feed_country not in named else feed_country


async def _baltic_entries(entries, url: str, country: str, now: float):
    for entry in entries:
        title = entry.get("title", "")
        text = f"{title} {entry.get('summary', '')}".lower()
        t = entry.get("published_parsed") or entry.get("updated_parsed")
        age = now - calendar.timegm(t) if t else 0
        link = entry.get("link", "")
        incident_key = _baltic_incident_key(link, title, country)
        # wersję liczymy PRZED progiem wieku: końcowe odwołanie z 07:17 miało
        # `pubDate` sprzed 10 h i bez tego odpadało, zanim ktokolwiek spojrzał na tytuł
        wersja, age = _wiek_wersji(incident_key, title, age, now)
        if age > config.BALTIC_CLEAR_MAX_AGE_MIN * 60:
            continue
        # 18.10.2026: 15min zmienił tytuł z „Panevėžio ir Šiaulių apskrityse –
        # raudonas oro pavojus” na „Panevėžio apskrityje – raudonas oro pavojus”, a opis
        # mówił o odwołaniu w Szawlach. Tytuł nadal OGŁASZA alarm, więc to zawężenie,
        # nie koniec — odwołanie bierzemy tylko wtedy, gdy tytuł sam alarmu nie głosi.
        tytul_l = title.lower()
        tytul_alarm = (bool(_is_baltic_alert(tytul_l, country))
                       and not _is_baltic_clear(tytul_l, country))
        if _is_baltic_clear(text, country) and not tytul_alarm:
            # Punkty 0 są celowe: wpis zostaje w historii i natychmiast wymusza
            # reevaluację, a fusion.accumulate wygasza wcześniejszy kontekst o
            # tym samym incident_key. Nigdy nie może podbić wyniku. Odwołanie
            # z innej redakcji niż ogłoszenie gasi też aktywny alarm kraju.
            # Aktywny alarm kraju gasi tylko PIERWSZE zobaczenie odwołania. Kanał
            # trzyma stare „(balta)” godzinami, a bez tego gasiłoby ono co minutę
            # każdy późniejszy, nowy alarm.
            # Wpis odwołania powstaje tylko wtedy, gdy jest co odwołać: aktywny
            # alarm kraju albo wcześniejszy sygnał o tym samym artykule. Inaczej
            # każdy artykuł „oro pavojaus nebėra” dawał 4 puste wiersze w panelu.
            # Klucz z wersją tytułu: żywy artykuł LRT odwołuje alarm kilka razy
            # w nocy (21:44 Wilno, 07:17 cała Litwa), a każde z tych odwołań jest inne.
            klucz_odwolania = f"{incident_key}|{wersja}"
            first_seen = klucz_odwolania not in _baltic_clears_seen
            _baltic_clears_seen.add(klucz_odwolania)
            if not first_seen:
                continue
            _baltic_cleared_at[country] = now
            keys = {incident_key} & _baltic_alerted
            active = _baltic_active.pop(country, None)
            if active and now - active["at"] < BALTIC_ACTIVE_S:
                keys.add(active["incident_key"])
                baltic[country]["last_alert"] = {
                    **(baltic[country]["last_alert"] or {}), "cleared": True,
                    "cleared_title": title[:160], "cleared_at": now}
            for key in sorted(keys):
                for voiv in _targets(country):
                    await fusion.ingest(
                        source="media", event_type="baltic_clear", voivodeship=voiv,
                        points=0.0, title=f"Media {country}: odwołanie — „{title[:100]}”",
                        details={"link": link, "country": country,
                                 "incident_key": key, "clear": True},
                        dedup_key=f"baltic-clear:{key}:{wersja}:{voiv}",
                    )
            continue
        if age > MAX_AGE_S:
            # Dawniej po cichu. Alarm pominięty za wiek trafia do dziennika decyzji —
            # 10/11.11 ta luka trwała osiem godzin i nie zostawiła żadnego śladu.
            if _is_baltic_alert(title.lower(), country):
                _baltic_decision(country, "alert", f"wiek {round(age / 60)} min",
                                 title, link, url, age, now)
            continue
        title_l = title.lower()
        # Kraj, O KTÓRYM mówi tytuł, wyliczamy PRZED bramą „miejsce w kraju".
        # Rumuńskie media piszą o Mołdawii po rumuńsku, czeskie o Słowacji po
        # czesku — brama pytająca o markery kraju KANAŁU odrzucałaby te wpisy,
        # zanim doszłoby do przypisania. 03.10.2026: „O dronă a intrat în
        # spațiul aerian al Republicii Moldova" z digi24.ro.
        where = _baltic_named_country(title_l, country)
        # tytuł-pytanie („ko trūksta…?”) to publicystyka, nie ogłoszenie alarmu (22.09.2026)
        discussion = (any(m in f" {title_l}" for m in
                          _vocab(country, "discussion", config.BALTIC_DISCUSSION_MARKERS))
                      or title_l.rstrip().endswith("?")
                      or _publicystyka(title_l, country))
        alert_hits = ([] if discussion or _speaker_quote(title_l, country)
                      else _is_baltic_alert(title_l, country))
        # Słowa incydentu w języku kanału (dla Bałtyku i szóstki — wspólne listy).
        kw = [_vocab(country, k, base) for k, base in (
            ("critical", config.BALTIC_CRITICAL_KEYWORDS), ("air", config.BALTIC_AIR_KEYWORDS),
            ("event", config.BALTIC_EVENT_KEYWORDS), ("exclude", config.BALTIC_EXCLUDE_KEYWORDS))]
        # Czeskie i słowackie media piszą o cudzej przestrzeni powietrznej
        # częściej niż o własnej („Drony opět narušily dánský vzdušný prostor",
        # „V Litvě krátce platil vzdušný poplach", „Ruské drony narušili poľský
        # vzdušný priestor"). Przy Bałtyku wystarczało „brak zagranicy ⇒ u siebie",
        # bo LRT pisze głównie o Litwie. Tutaj tytuł MUSI nazwać miejsce w tym
        # kraju — inaczej Czechy świeciłyby przy każdym zdarzeniu w Danii.
        inne = _baltic_other_named(title_l, country)
        if len(inne) >= 2:
            if alert_hits or match_keywords(text, *kw):
                _baltic_decision(country, "alert" if alert_hits else "context",
                                 "inne kraje: " + ", ".join(sorted(inne)), title, link, url, age, now)
            continue
        if where in config.NEIGHBOUR_REQUIRE_LOCAL and not _local_hit(title_l, where):
            if alert_hits or match_keywords(text, *kw):
                _baltic_decision(where, "alert" if alert_hits else "context",
                                 "brak miejsca w kraju", title, link, url, age, now)
            continue
        # Kategoria kanału (25.12.2026, tylko ERR ją podaje): publicystyka odpada
        # zawsze, „Välismaa” — gdy zdarzenie miałoby trafić do kraju KANAŁU.
        kategorie = _kategorie(entry)
        powod_kat = None
        if kategorie & config.BALTIC_OPINION_CATEGORIES:
            powod_kat = "kategoria: " + ", ".join(sorted(kategorie & config.BALTIC_OPINION_CATEGORIES))
        elif kategorie & config.BALTIC_FOREIGN_CATEGORIES and where == country:
            powod_kat = "kategoria: " + ", ".join(sorted(kategorie & config.BALTIC_FOREIGN_CATEGORIES))
        if powod_kat:
            if alert_hits or match_keywords(text, *kw):
                _baltic_decision(where, "alert" if alert_hits else "context",
                                 powod_kat, title, link, url, age, now)
            continue
        if alert_hits and _baltic_abroad(title_l, country):
            _baltic_decision(country, "alert", "zagranica", title, link, url, age, now)
            alert_hits = []
        hits = ([] if alert_hits or discussion or _zagranica(title_l, country)
                else match_keywords(text, *kw))
        # Incydent tylko z OPISU: 25.12.2026 tytuł ERR był polityczny, a słowa
        # „õhuruumi rikkumine” stały w opisie o Finlandii. Gdy opis nazywa zagranicę,
        # a ani tytuł, ani opis nie nazywa miejsca w kraju — to nie nasze zdarzenie.
        if hits:
            opis_l = entry.get("summary", "").lower()
            obce = _zagranica(opis_l, country)
            if obce and not _w_kraju(text, where):
                _baltic_decision(where, "context", "zagranica w opisie: " + ", ".join(obce[:3]),
                                 title, link, url, age, now)
                hits = []
        if not (alert_hits or hits):
            continue
        # 15.09.2026: tylko świeże doniesienie o zdarzeniu teraz; każda decyzja do
        # dziennika, żeby po kilku dniach dobrać wagi na danych, a nie na oko.
        stale = _baltic_stale(text, age, now, country)
        # Relacja redakcji z INNEGO kraju bałtyckiego o alarmie u sąsiada (01.01.2027,
        # przegląd historii). LRT o Łotwie dawał Łotwie punkty drugi raz — 21.09 obok
        # LSM-u, 02.11 „Dviejuose Latvijos rajonuose paskelbtas oro pavojus, objektas
        # nukrito” 47 min PO łotewskim odwołaniu. Stan alarmu (_baltic_active) jest
        # trzymany według kraju KANAŁU, więc ani dedup, ani odwołanie go nie łapały.
        # Kraj ma własne redakcje; cudza relacja trafia tylko do dziennika.
        if (not stale and where != country and where in config.BALTIC_ALERT_COUNTRY_WEIGHTS
                and country in config.BALTIC_ALERT_COUNTRY_WEIGHTS):
            stale = "relacja redakcji z innego kraju"
        _baltic_decision(country, "alert" if alert_hits else "context", stale,
                         title, link, url, age, now)
        if stale:
            continue
        # BG/FI/NO (16.10.2026): decyzja jest już w dzienniku i na tym koniec —
        # bez karty, bez wpisu w panelu, bez zera w historii. Patrz
        # NEIGHBOUR_JOURNAL_ONLY w config.py.
        if _journal_only(country, where):
            continue
        if alert_hits:
            odwolano = _baltic_cleared_at.get(where) or _baltic_cleared_at.get(country)
            if odwolano and t and now - age <= odwolano:
                _baltic_decision(where, "alert", "opublikowany przed odwołaniem",
                                 title, link, url, age, now)
                continue
            active = _baltic_active.get(country)
            if (active and now - active["at"] < BALTIC_ACTIVE_S
                    and active["incident_key"] != incident_key):
                continue          # to samo ogłoszenie z drugiej redakcji
            if (active and now - active["at"] < BALTIC_ACTIVE_S
                    and active["incident_key"] == incident_key
                    and incident_key in _baltic_alerted):
                # Nowy tytuł trwającego, nieodwołanego alarmu (np. żółty → czerwony
                # w tym samym żywym artykule). Punkty już są — nie sumujemy drugi
                # raz; okno źródeł pokazuje najnowsze brzmienie.
                baltic[country]["last_alert"] = {
                    **(baltic[country]["last_alert"] or {}), "title": title[:160], "updated_at": now}
                continue
            if not active:
                _baltic_active[country] = {"incident_key": incident_key, "at": now}
                baltic[country]["last_alert"] = {"title": title[:160], "at": now,
                                                 "link": link, "incident_key": incident_key}
            weight = (config.NEIGHBOUR_ALERT_COUNTRY_WEIGHTS.get(where)
                      or config.BALTIC_ALERT_COUNTRY_WEIGHTS.get(where, 0.4))
            name = config.BALTIC_COUNTRY_NAMES.get(where, where)
            cien = _shadow(where)
            for voiv, waga in _targets(where).items():
                await fusion.ingest(
                    source="media", event_type="baltic_alert", voivodeship=voiv,
                    points=0.0 if cien else round(
                        config.POINTS["baltic_alert"] * weight * waga, 2),
                    title=(f"Obserwacja — {name}: „{title[:110]}”" if cien
                           else f"Alarm powietrzny — {name}: „{title[:110]}”"),
                    details={"link": link, "keywords": alert_hits, "country": where,
                             "feed_country": country, "incident_key": incident_key,
                             "feed": url, "shadow": cien,
                             "would_be": round(config.POINTS["baltic_alert"]
                                               * weight * waga, 2) if cien else None},
                    dedup_key=f"baltic-alert:{incident_key}:{wersja}:{voiv}",
                )
            _baltic_alerted.add(incident_key)
            continue
        # tu zostają tylko incydenty: bez zagranicy (BALTIC_FOREIGN_MARKERS) i bez
        # rozmów o incydencie (15.09.2026: 1,0 pkt za komentarz) — patrz `hits` wyżej
        # Klucz od numeru artykułu, nie od pełnego adresu: ERR zmienia w nim słowa tytułu
        # („drone-debris-washes-up…” → „drone-debris-continues-to-wash-up…”), a numer
        # 1610236735 zostaje — 30.12.2026 ten sam incydent dostał punkty dwa razy.
        h = hashlib.sha1(incident_key.encode()).hexdigest()[:16]
        cien = _shadow(where)
        for voiv, waga in _targets(where).items():
            await fusion.ingest(
                source="media", event_type="baltic_context", voivodeship=voiv,
                points=0.0 if cien else config.POINTS["baltic_context"] * waga,
                title=(f"Obserwacja {where}: „{title[:110]}”" if cien
                       else f"Media {where}: „{title[:110]}”"),
                details={"link": link, "keywords": hits, "country": where,
                         "feed_country": country,
                         "incident_key": incident_key, "shadow": cien,
                         "would_be": round(config.POINTS["baltic_context"] * waga, 2)
                                     if cien else None},
                dedup_key=f"baltic:{h}:{voiv}",
            )
        _baltic_alerted.add(incident_key)


def _baltic_summary() -> None:
    for country, st in baltic.items():
        feeds = [f for f in status["feeds"].values() if f.get("country") == country]
        st["feeds"] = len(feeds)
        st["feeds_ok"] = sum(1 for f in feeds if f.get("ok"))
        newest = [f["newest_item"] for f in feeds if f.get("ok") and f.get("newest_item")]
        st["newest_item"] = max(newest) if newest else None


async def _rozlozone(opoznienie: float, zadanie):
    await asyncio.sleep(opoznienie)
    return await zadanie


async def run():
    # 22.09.2026: pętla zdarzeń stawała na 1,5–2,8 s co minutę, zawsze w ssl.do_handshake
    # pod _get_with_retry. Domyślnie httpx zamyka bezczynne połączenie po 5 s, więc co cykl
    # (60 s) 17 kanałów zestawiało TLS od nowa — i to naraz. Połączenia trzymamy dłużej niż
    # jeden cykl, a start zapytań rozkładamy o 0,4 s, żeby uzgodnienia TLS nie szły jednym blokiem.
    limity = httpx.Limits(keepalive_expiry=config.RSS_INTERVAL + 60)
    cykl = 0
    async with httpx.AsyncClient(timeout=20, limits=limity) as client:
        while True:
            zadania = [_check_feed(client, url, voiv) for url, voiv in config.RSS_FEEDS]
            zadania += [_check_baltic_feed(client, url, c) for url, c in config.BALTIC_FEEDS]
            # Pozostali sąsiedzi rzadziej: w trybie cienia nie dodają punktów,
            # a 441 kB na cykl to przy 60 s ponad pół giga na dobę wyciągnięte
            # od cudzych redakcji za nic.
            if cykl % config.NEIGHBOUR_INTERVAL_MULT == 0:
                zadania += [_check_baltic_feed(client, url, c)
                            for url, c in config.NEIGHBOUR_FEEDS]
            cykl += 1
            await asyncio.gather(
                *[_rozlozone(i * 0.4, z) for i, z in enumerate(zadania)],
                return_exceptions=True,
            )
            _baltic_summary()
            if config.SHADOW_QRA:
                try:
                    await _qra_evaluate(time.time())
                except Exception as exc:           # noqa: BLE001
                    log.warning("fala QRA: %s", exc)
            await asyncio.sleep(config.RSS_INTERVAL)
