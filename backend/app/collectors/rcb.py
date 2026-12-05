"""Warstwa 2d — komunikaty RCB (gov.pl/web/rcb): lista wpisów i treść alertu.

gov.pl nie wystawia działającego RSS dla RCB (przekierowanie na portal główny),
więc parsujemy HTML listy wpisów. Przypisanie województwa: po słowach
kluczowych w tytule; jeśli brak — województwa priorytetowe.

Sama LISTA wpisów to od E3 (13.09.2026) punkt odniesienia czasowego (0 pkt):
alerty RCB przychodzą szybciej i z regionem przez RSO (rso.py). Wcześniej
kolektor czytał tylko pierwsze 20 linków — a to samo menu nawigacji, więc
komunikaty „Alert RCB - zagrożenie atakiem z powietrza" (pozycje 36+) nigdy nie
były widziane.

Od 24.09.2026 czytamy dodatkowo TREŚĆ artykułu z bieżącego dnia i z niej bierzemy
województwa. Powód: RSO/TVP niesie czasem tylko część odbiorców alertu. 24.09
komunikat poszedł „do odbiorców na terenie woj. podkarpackiego i lubelskiego",
a punktowało się samo lubelskie; 17.09 tak samo przepadło podkarpackie przy
alercie 3. poziomu („znajdź bezpieczne miejsce"). Odtworzenie 31 artykułów
z 1–24.09.2026 (11 powietrznych) nie dało ani jednego fałszywego dodania —
różnica była wyłącznie tam, gdzie RSO gubiło województwo.
"""
import asyncio
import hashlib
import html as html_mod
import logging
import re
import time
import unicodedata
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import httpx

from .. import config, fusion, rcb_reference, slownik_woj
from ..textmatch import match_keywords
from .rso import RSO_AIR, RSO_CONTINUES, RSO_END, rcb_level

log = logging.getLogger("rcb")
status = {"ok": False, "last": None, "error": None}

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/126.0 Safari/537.36")

# linki artykułów RCB: <a href="/web/rcb/tytul-wpisu">...>tytuł<...</a>
LINK_RE = re.compile(
    r'href="(/web/rcb/[a-z0-9-]{8,})"[^>]*>(.*?)</a>', re.IGNORECASE | re.DOTALL)
TAG_RE = re.compile(r"<[^>]+>")
# 20.11.2026: rano RCB wezwało do schronienia (lubelskie i podkarpackie), a wpis na
# gov.pl nazywał się „Alert RCB - atak z powietrza (20.11)”. Reguła słów kluczowych
# mediów zna „zagrożenie z powietrza” i „atakiem z powietrza”, ale nie „atak z
# powietrza” — artykuł w ogóle nie był czytany. Na liście RCB wpis „Alert RCB …
# z powietrza / powietrzny / lotniczy” to zawsze alert o zagrożeniu z powietrza;
# słów mediów nie poszerzamy, bo „atak powietrzny” w mediach to zwykle Ukraina.
TYTUL_RCB_POWIETRZE = re.compile(
    r"\balert\s+rcb\b.*?(z\s+powietrza|powietrzn|lotnicz)", re.IGNORECASE)


def tytul_alertu(title: str) -> bool:
    """Czy wpis z listy gov.pl/web/rcb dotyczy zagrożenia z powietrza."""
    if TYTUL_RCB_POWIETRZE.search(title or ""):
        return True
    return bool(match_keywords(title, config.ALERT_CRITICAL_KEYWORDS,
                               config.ALERT_AIR_KEYWORDS, config.ALERT_EVENT_KEYWORDS,
                               config.EXCLUDE_KEYWORDS))


_seen_bootstrap = False
# artykuły przeczytane w tym procesie: href → data wpisu („2026-09-24" albo "")
_artykuly: dict[str, str] = {}
# meldunki, które już obsłużyliśmy (klucz z treści i listy województw)
_meldunki: set[str] = set()
# …i te, które zastaliśmy w artykule przy pierwszym otwarciu: mogą być sprzed
# godzin, więc punktują tylko przy żywym alercie RSO, a odwołania z nich nie biorą
_zastane: set[str] = set()
# artykuły z listy, których nie dało się przeczytać (09.11.2026: adres przekierowywał
# na stronę główną gov.pl): href → chwila pierwszej nieudanej próby
_nieczytelne: dict[str, float] = {}
NIECZYTELNY_LOG_CO_S = 30 * 60
# 20.11.2026: artykuł o nocnym alercie dawał serwerowi 301 na stronę główną przez
# ponad 4 h (co 2 min ta sama odpowiedź), a curl z nowym połączeniem dostał go
# za 3. razem w 6 min — gov.pl podaje artykuł tylko z części węzłów, a klient
# httpx trzyma otwarte połączenie z tym samym. Przy przekierowaniu ponawiamy więc
# od razu, każdą próbę NOWYM połączeniem.
PRZEKIEROWANIE_PROBY = 3
PRZEKIEROWANIE_PRZERWA_S = 4.0
NIECZYTELNY_PONAWIAJ_S = 6 * 3600   # potem odkładamy jak historię, żeby nie zajmował miejsca w obiegu
_ostrzezone: dict[str, float] = {}  # href → chwila ostatniego ostrzeżenia w logu
OSTRZEZONE_MAX = 500                # audyt 26.11.2026: słownik nie rośnie bez końca
# Audyt 26.11.2026: po przekierowaniu sprawdzamy także HOST, nie tylko ścieżkę — treść
# z innej domeny z tą samą ścieżką `/web/rcb/...` nie może udawać artykułu RCB. Strona
# gov.pl ma kilkaset KB; większa odpowiedź to nie komunikat RCB.
GOVPL_HOST = "www.gov.pl"
GOVPL_MAX_ZNAKOW = 3_000_000


def _fold(s: str) -> str:
    """Bez diakrytyków i wielkości liter. „ł" nie ma rozkładu NFD, więc osobno —
    bez tego „odwołano" nie pasowało do rdzenia „odwol" i odwołanie alertu
    wychodziło z artykułu jako nowy alert."""
    s = unicodedata.normalize("NFD", (s or "").lower().replace("ł", "l"))
    return "".join(c for c in s if not unicodedata.combining(c))


def _match_voivs(text: str) -> list[str]:
    """Województwa z tytułu wpisu (0 pkt, odniesienie czasowe). Pełne formy, całe słowa
    (app/slownik_woj.py, 23.10.2026) — wcześniej podciąg rdzenia: „Biała Podlaska”
    dawała podlaskie."""
    return slownik_woj.wojewodztwa(text) or list(config.PRIORITY_VOIVODESHIPS)


# ── Treść artykułu: województwa i poziom prosto z komunikatu ─────────────────
# Artykuł ma blok na każdą wysyłkę, oddzielone linią myślników, NAJNOWSZY NA GÓRZE:
#   „UWAGA! Rosyjski atak powietrzny…”  ← treść alertu w cudzysłowie
#   Alert RCB został wysłany do odbiorców na terenie woj. podkarpackiego i lubelskiego.
BLOK_SEP = re.compile(r"-{5,}")
CYTAT_RE = re.compile(r"[„\"]([^”\"]{25,600})[”\"]")
NAWIAS_RE = re.compile(r"\([^)]*\)")
# 23.10.2026 RCB zmieniło układ wpisu: „Alert RCB został wysłany do odbiorców na terenie części
# województwa: - lubelskiego - powiaty: …, Biała Podlaska, …” — lista POWIATÓW bez nawiasu.
# „Biała Podlaska” dawało woj. podlaskie (fałszywy alert 18:24, żółte powiadomienie w podlaskim).
# Wycinamy listę od „powiat…:” do następnego „ - ” (kolejne województwo), kropki albo końca.
POWIATY_RE = re.compile(r"powiat\w*\s*:.*?(?=\s[-–]\s|[.;]|$)")
# Wpisy z aktualizacjami („Aktualizacja! — 18:23”) mają je OD NAJNOWSZEJ, rozdzielone <hr />,
# a na górze strony zostaje cytat PIERWSZEGO alertu (23.10.2026).
AKTUALIZACJA_RE = re.compile(r"aktualizacja\s*!?", re.I)
# Godzina wysyłki z nagłówka aktualizacji. Dwa zapisy spotkane na gov.pl:
# „Aktualizacja! — 18:23” (23.10.2026) i „Aktualizacja - godz. 21:11” (04.12.2026).
# Wcześniejszy wzór nie znał „godz.”, więc 04.12 lista powiatów dostała chwilę
# odczytu (21:26) zamiast wysyłki (21:11). Wspólny dla punktów i list powiatów.
AKTUALIZACJA_GODZ_RE = re.compile(r"aktualizacja\s*!?\s*[—–:-]?\s*(?:godz\.?\s*)?(\d{1,2})[:.](\d{2})\b", re.I)


def godzina_aktualizacji(blok: str) -> str | None:
    """„HH:MM” z nagłówka aktualizacji albo None."""
    m = AKTUALIZACJA_GODZ_RE.search(blok)
    if not m:
        return None
    hh, mm = int(m.group(1)), int(m.group(2))
    return f"{hh:02d}:{mm:02d}" if hh < 24 and mm < 60 else None
HR_RE = re.compile(r"<hr\b[^>]*>", re.I)
DATA_RE = re.compile(r"\b(\d{2})\.(\d{2})\.(20\d{2})\b")
# Kotwica listy odbiorców. Samo „wysłany" NIE wystarczało: RCB pisze też
# „zostały wysłane" i „wysłano", a liczby mnogiej używa właśnie wtedy, gdy alert
# idzie do KILKU województw. Wtedy nie znajdowaliśmy ani jednego województwa
# i cały blok przepadał — alert bez punktów, po cichu. Dlatego rdzeń „wyslan"
# i zapasowo „odbiorc" („do odbiorców na terenie …"), niezależne od czasownika.
WYSYLKA_RE = re.compile(r"wyslan|odbiorc")
# 16 nazw w dopełniaczu to ~290 znaków — przy 260 ostatnie województwo z listy
# wypadało. Blok opisuje JEDNĄ wysyłkę, więc szerszy zakres nie wciąga cudzych
# odbiorców; artykuł jest wcześniej dzielony na bloki po linii myślników.
ZAKRES_ZNAKOW = 600
ARTYKULY_NA_CYKL = 2         # ile artykułów z bieżącego dnia otwieramy w jednym obiegu

AIR_FOLD = tuple(_fold(a) for a in RSO_AIR)
END_FOLD = tuple(_fold(a) for a in RSO_END)
CONT_FOLD = tuple(_fold(a) for a in RSO_CONTINUES)


def _rdzenie_wojewodztw() -> list[tuple[str, tuple[str, ...]]]:
    """Rdzenie nazw do dopasowania w odmianie („lubelskiego", „podkarpackiego").
    Od najdłuższych, żeby „dolnośląskiego" nie wpadło jako „śląskie"."""
    out = []
    for v in config.VOIVODESHIPS:
        r = _fold(v)
        r = r[:-2] if r.endswith("ie") else r
        out.append((v, (r, r.replace("-", " ")) if "-" in r else (r,)))
    return sorted(out, key=lambda x: -len(x[1][0]))


VOIV_RDZENIE = _rdzenie_wojewodztw()


def wojewodztwa_alertu(blok: str) -> list[str]:
    """Odbiorcy z jednego bloku artykułu.

    Nawiasy wycinamy, bo RCB wylicza w nich POWIATY: „województwa lubelskiego
    (powiaty: puławski, opolski, …)" dokładało woj. opolskie (21.09.2026)."""
    t = POWIATY_RE.sub(" ", NAWIAS_RE.sub(" ", _fold(blok)))
    m = WYSYLKA_RE.search(t)
    if not m:
        return []
    zakres = t[m.start():m.start() + ZAKRES_ZNAKOW]
    out = []
    for nazwa, warianty in VOIV_RDZENIE:
        for r in warianty:
            if r in zakres:
                out.append(nazwa)
                zakres = zakres.replace(r, "·")
                break
    return out


def _czy_odwolanie(tresc: str) -> bool:
    t = _fold(tresc)
    for cont in CONT_FOLD:          # „obowiązuje do odwołania" to trwający alert
        t = t.replace(cont, " ")
    return any(w in t for w in END_FOLD)


def meldunki(tresc_artykulu: str) -> list[dict]:
    """Bloki artykułu od najnowszego: treść komunikatu, odbiorcy, poziom."""
    out = []
    for blok in BLOK_SEP.split(tresc_artykulu):
        akt = list(AKTUALIZACJA_RE.finditer(blok))
        if akt:
            # blok aktualizacji zaczyna się od „Aktualizacja!”; to, co przed nią (na górze
            # strony), to cytat pierwszego alertu — nie bieżący komunikat
            blok = blok[akt[-1].start():]
        cytaty = CYTAT_RE.findall(blok)
        if not cytaty:
            continue
        tresc = max(cytaty, key=len)          # w bloku bywa też krótki cytat z nagłówka
        if not any(a in _fold(tresc) for a in AIR_FOLD):
            continue
        out.append({"tresc": tresc.strip(), "wojewodztwa": wojewodztwa_alertu(blok),
                    "odwolanie": _czy_odwolanie(tresc), "poziom": rcb_level(tresc),
                    "aktualizacja": bool(akt),
                    "godzina": godzina_aktualizacji(blok) if akt else None})
    return out


def najnowszy_meldunek(lista: list[dict]) -> dict | None:
    """Pierwszy blok artykułu z odbiorcami — pod warunkiem, że niesie tę samą
    treść co lead. Lead bywa samym cytatem (10.09, 12.09.2026), a zdanie
    „Alert RCB został wysłany…" stoi dopiero przy jego powtórzeniu niżej.
    Gdy treść się różni, blok jest starszy i nie wolno go brać za bieżący."""
    if not lista:
        return None
    # Wpis z aktualizacjami: najnowsza jest PIERWSZA aktualizacja z odbiorcami (23.10.2026 —
    # lead był cytatem alertu z 03:54, a o 18:23 przyszło odwołanie; braliśmy alert z 17:57).
    aktualizacje = [m for m in lista if m.get("aktualizacja") and m["wojewodztwa"]]
    if aktualizacje:
        return aktualizacje[0]
    lead = lista[0]
    if lead["wojewodztwa"]:
        return lead
    for m in lista[1:]:
        if m["wojewodztwa"] and _fold(m["tresc"]) == _fold(lead["tresc"]):
            return m
    return None


def tresc_artykulu(strona: str, tytul: str) -> str:
    """Sam wpis: od tytułu do bloku danych strony. Bez tego cudzysłowy z teaserów
    innych komunikatów i daty z menu trafiałyby do parsera jako treść alertu."""
    czysty = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", strona, flags=re.S | re.I)
    czysty = HR_RE.sub(" ----- ", czysty)          # bloki aktualizacji rozdziela <hr />
    czysty = html_mod.unescape(re.sub(r"\s+", " ", TAG_RE.sub(" ", czysty)))
    i = czysty.find(tytul)
    j = czysty.find('{"register"')
    return czysty[max(i, 0):j if j > i else len(czysty)][:8000]


def _data_artykulu(tekst: str) -> str:
    """Data wpisu spod tytułu („24.09.2026") jako „2026-09-24"."""
    m = DATA_RE.search(tekst)
    return f"{m.group(3)}-{m.group(2)}-{m.group(1)}" if m else ""


def czas_wyslania(dzien: str, godzina: str | None, teraz: datetime | None = None) -> datetime | None:
    """Chwila wysyłki alertu (UTC) z daty artykułu i godziny aktualizacji.

    Odrzucamy wartości bez sensu: z przyszłości (ponad 5 min — zegar RCB lub
    nasz) albo starsze niż 6 h (to już nie jest bieżąca wysyłka)."""
    if not dzien or not godzina:
        return None
    try:
        y, mo, d = map(int, dzien.split("-"))
        hh, mm = map(int, godzina.split(":"))
        t = datetime(y, mo, d, hh, mm, tzinfo=ZoneInfo("Europe/Warsaw")).astimezone(timezone.utc)
    except (ValueError, TypeError):
        return None
    teraz = teraz or datetime.now(timezone.utc)
    if t - teraz > timedelta(minutes=5) or teraz - t > timedelta(hours=6):
        return None
    return t


def _dzis() -> str:
    return datetime.now(ZoneInfo("Europe/Warsaw")).strftime("%Y-%m-%d")


def _rso_pokrycie(okno_min: int) -> dict[str, int]:
    """Województwa z żywym alertem RSO i najwyższym jego poziomem. Dla nich
    artykuł nie dokłada nic — ten sam komunikat mamy już z szybszego źródła."""
    out: dict[str, int] = {}
    for s in fusion.db.signals_since(okno_min):
        if (s.get("source") != "rcb" or s.get("event_type") != "rso_alert"
                or (s.get("points") or 0) <= 0 or not s.get("voivodeship")):
            continue
        lvl = (s.get("details") or {}).get("rcb_level")
        lvl = lvl if isinstance(lvl, int) else 1
        out[s["voivodeship"]] = max(out.get(s["voivodeship"], 0), lvl)
    return out


# 18.10.2026: artykuł o alercie z 06:27 dostał listę odbiorców dopiero ok. 08:13,
# gdy alert RSO wypadł już z okna fuzji (a o 06:54 RSO go odwołało). Kolektor
# uznał go za alert, którego „RSO nie niosło", i dał fałszywy żółty. Dlatego
# patrzymy dłużej wstecz niż okno fuzji — do początku poprzedniej nocy.
ODWOLANIE_OKNO_MIN = 18 * 60


def _odwolane_w_rso(okno_min: int = ODWOLANIE_OKNO_MIN) -> set[str]:
    """Województwa, w których RSO odwołało alert i od tego czasu NIGDZIE nie
    wydało nowego. Meldunek z artykułu dla takiego województwa to ten sam,
    już zakończony alert, opisany z opóźnieniem — a nie brakujący w RSO.

    Nowy alert RSO w jakimkolwiek województwie po odwołaniu znosi tę blokadę:
    wtedy trwa nowe zdarzenie i artykuł może uzupełniać odbiorców jak dotąd."""
    ostatni_alert: dict[str, str] = {}
    ostatnie_odwolanie: dict[str, str] = {}
    najnowszy_alert = ""
    for s in fusion.db.signals_since(okno_min):
        if s.get("source") != "rcb" or not s.get("voivodeship"):
            continue
        v, ts = s["voivodeship"], s.get("ts") or ""
        if s.get("event_type") == "rso_alert" and (s.get("points") or 0) > 0:
            ostatni_alert[v] = max(ostatni_alert.get(v, ""), ts)
            najnowszy_alert = max(najnowszy_alert, ts)
        elif s.get("event_type") == "rso_clear":
            ostatnie_odwolanie[v] = max(ostatnie_odwolanie.get(v, ""), ts)
    return {v for v, t in ostatnie_odwolanie.items()
            if t > ostatni_alert.get(v, "") and t > najnowszy_alert}


def _nieczytelny(href: str, powod: str) -> None:
    """Artykuł do ponownej próby: bez wpisu w `_artykuly` kolejny obieg otworzy go
    znowu. Ostrzeżenie w logu najwyżej co NIECZYTELNY_LOG_CO_S; po
    NIECZYTELNY_PONAWIAJ_S odkładamy go jak historię (data pusta)."""
    teraz = time.time()
    pierwsza = _nieczytelne.setdefault(href, teraz)
    if teraz - pierwsza >= NIECZYTELNY_PONAWIAJ_S:
        _artykuly[href] = ""
        log.warning("RCB: artykuł %s nadal nieczytelny (%s) — przestaję ponawiać", href, powod)
        _nieczytelne.pop(href, None)
    else:
        _artykuly.pop(href, None)
        _ostrzez(href, powod)
    status["nieczytelne"] = len(_nieczytelne)


def _ostrzez(href: str, powod: str) -> None:
    """Ostrzeżenie w logu o artykule, najwyżej co NIECZYTELNY_LOG_CO_S na adres."""
    teraz = time.time()
    if teraz - _ostrzezone.get(href, 0.0) >= NIECZYTELNY_LOG_CO_S:
        _ostrzezone[href] = teraz
        if len(_ostrzezone) > OSTRZEZONE_MAX:     # najstarsze ostrzeżenia odpadają pierwsze
            for stary in sorted(_ostrzezone, key=_ostrzezone.get)[:len(_ostrzezone) - OSTRZEZONE_MAX]:
                _ostrzezone.pop(stary, None)
        log.warning("RCB: artykuł %s nieczytelny (%s) — spróbuję w kolejnym obiegu", href, powod)


def _nowy_klient() -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=20)


def _przekierowany(r, href: str) -> bool:
    return r.url.host != GOVPL_HOST or r.url.path.rstrip("/") != href.rstrip("/")


def _za_duza(r) -> bool:
    return len(r.text or "") > GOVPL_MAX_ZNAKOW


async def _ponow_nowym_polaczeniem(url: str, href: str):
    """Kilka prób, każda przez świeże połączenie; zwraca odpowiedź z artykułem albo None."""
    for _ in range(PRZEKIEROWANIE_PROBY):
        await asyncio.sleep(PRZEKIEROWANIE_PRZERWA_S)
        try:
            async with _nowy_klient() as c:
                r = await c.get(url, headers={"User-Agent": UA, "Connection": "close",
                                              "Cache-Control": "no-cache"},
                                follow_redirects=True)
                r.raise_for_status()
        except Exception:                       # noqa: BLE001
            continue
        if not _przekierowany(r, href):
            status["przekierowanie_ponowione"] = status.get("przekierowanie_ponowione", 0) + 1
            return r
    return None


async def _czytaj_artykul(client: httpx.AsyncClient, href: str, tytul: str):
    """Otwiera artykuł z bieżącego dnia i punktuje województwa spoza RSO."""
    url = f"https://www.gov.pl{href}"
    znany = href in _artykuly          # czytaliśmy go już w tym procesie
    try:
        r = await client.get(url, headers={"User-Agent": UA}, follow_redirects=True)
        r.raise_for_status()
        if _przekierowany(r, href):
            r = await _ponow_nowym_polaczeniem(url, href) or r
        if _za_duza(r):
            _nieczytelny(href, f"odpowiedź większa niż {GOVPL_MAX_ZNAKOW} znaków")
            return
        tekst = tresc_artykulu(r.text, tytul)
    except Exception as e:                       # noqa: BLE001
        log.warning("RCB: nie udało się przeczytać %s: %s", url, e)
        return
    # 09.11.2026: artykuł o alercie dla lubelskiego i podlaskiego był na liście, ale
    # jego adres zwracał 301 na stronę główną gov.pl. Czytaliśmy stronę główną, brali
    # jej datę (04.11) za datę artykułu i odkładali go na zawsze jako „historię” —
    # bez słowa w logu. Podlaskiego nie niosło RSO, więc ten artykuł był jedyną drogą.
    # Teraz przekierowanie poza artykuł albo brak meldunku w artykule z dziś to
    # „nieczytelny”: ostrzeżenie w logu i ponowna próba w kolejnym obiegu.
    if _przekierowany(r, href):
        _nieczytelny(href, f"przekierowanie na {r.url}")
        return
    dzien = _data_artykulu(tekst)
    _artykuly[href] = dzien
    if dzien != _dzis():
        return                                   # historia: sama lista, bez punktów
    # Listy powiatów odbiorców (ścisły parser rcb_odbiorcy) — dla alarmów powiatowych
    # (app/powiaty.py). Punktacji województw nie zmienia, a błąd tu jej nie zatrzyma.
    try:
        from .. import powiaty
        powiaty.zapisz_govpl(href, tekst)
    except Exception as exc:                     # noqa: BLE001
        log.warning("RCB: listy powiatów z %s: %s", url, exc)
    m = najnowszy_meldunek(meldunki(tekst))      # najnowsza wysyłka jest na górze
    if m is None:
        # Artykuł z dziś i tak czytamy w każdym obiegu (data zostaje w `_artykuly`,
        # więc nie staje się „zastany”) — tu wystarczy ślad w logu.
        _ostrzez(href, "artykuł z dziś bez rozpoznanego meldunku")
        return
    _nieczytelne.pop(href, None)
    klucz = "rcb-art:" + hashlib.sha1(
        f"{href}|{m['tresc']}|{','.join(m['wojewodztwa'])}|{m['odwolanie']}".encode()
    ).hexdigest()[:16]
    if klucz in _meldunki:
        return
    if not znany:
        _zastane.add(klucz)
    zastany = klucz in _zastane
    pokrycie = _rso_pokrycie(config.FUSION_WINDOW_MIN)

    if m["odwolanie"]:
        # Odwołanie gasi alert, więc bierzemy je tylko wtedy, gdy POJAWIŁO SIĘ przy
        # nas. Zastane przy pierwszym otwarciu może być starsze od trwającego
        # alertu — a wtedy wyciszyłoby żywe zagrożenie.
        if zastany:
            return
        _meldunki.add(klucz)
        for voiv in m["wojewodztwa"]:
            await fusion.ingest(
                source="rcb", event_type="rso_clear", voivodeship=voiv, points=0.0,
                title=f"RCB (gov.pl): odwołanie — „{m['tresc'][:110]}”",
                details={"url": url, "clear": True, "cleared_at": fusion.db.now_iso(),
                         "govpl": True},
                dedup_key=f"{klucz}:{voiv}")
        log.info("RCB: odwołanie z artykułu %s dla %s", url, ", ".join(m["wojewodztwa"]))
        return

    poziom = m["poziom"]
    odwolane = _odwolane_w_rso()
    brakujace = [v for v in m["wojewodztwa"]
                 if pokrycie.get(v, 0) < poziom and v not in odwolane]
    for voiv in m["wojewodztwa"]:
        if voiv in odwolane and pokrycie.get(voiv, 0) < poziom:
            fusion.db.add_signal(
                "rcb", "rcb_art_seen", voiv, 0.0,
                f"RCB (gov.pl, alert już odwołany w RSO): „{m['tresc'][:110]}”",
                {"url": url, "rcb_level": poziom, "odwolany_w_rso": True},
                f"{klucz}:odwolany:{voiv}")
    # Meldunek zastany przy pierwszym otwarciu bywa sprzed godzin. Punktuje dopiero,
    # gdy RSO ma żywy alert — wtedy wiadomo, że komunikat trwa. Sprawdzamy to w
    # każdym obiegu, bo alert RSO może wejść chwilę po starcie.
    if zastany and not pokrycie:
        for voiv in brakujace:
            fusion.db.add_signal(
                "rcb", "rcb_art_seen", voiv, 0.0,
                f"RCB (gov.pl, bez żywego alertu RSO): „{m['tresc'][:110]}”",
                {"url": url, "rcb_level": poziom}, f"{klucz}:seen:{voiv}")
        return
    _meldunki.add(klucz)
    # 04.12.2026: alert 3. stopnia z 21:11 RSO nie opublikowało wcale, a gov.pl dopiero
    # ok. 21:25 — odczytaliśmy go o 21:26:31. Zapisujemy więc godzinę WYSYŁKI z nagłówka
    # aktualizacji i opóźnienie: punkty liczą wiek od wysyłki (fusion), a spóźniony
    # alert nie ponawia czerwonego tam, gdzie już jest (ponowienie) — ludzie mają SMS.
    wyslano = czas_wyslania(dzien, m.get("godzina"))
    czas = {}
    if wyslano is not None:
        czas = {"wyslano_godz": m["godzina"], "wyslano_at": wyslano.isoformat(timespec="seconds"),
                "opoznienie_min": round(max(0.0, (datetime.now(timezone.utc) - wyslano).total_seconds() / 60), 1)}
    kiedy = f", wysłany o {m['godzina']}" if wyslano is not None else ""
    for voiv in brakujace:
        await fusion.ingest(
            source="rcb", event_type="rcb_alert", voivodeship=voiv,
            points=config.RCB_LEVEL_POINTS[poziom],
            title=f"Alert RCB (gov.pl{kiedy}): „{m['tresc'][:110]}”",
            details={"url": url, "rcb_level": poziom, "govpl": True,
                     "wojewodztwa": m["wojewodztwa"], **czas},
            dedup_key=f"{klucz}:{voiv}")
    if brakujace:
        log.warning("RCB: alert %d. poziomu z artykułu dla %s (RSO ich nie niosło)",
                    poziom, ", ".join(brakujace))
        rcb_reference.capture(
            source="govpl-tresc", source_event_id=url, title=tytul,
            voivodeships=brakujace, source_time_raw=None, bootstrap=False)


async def _check(client: httpx.AsyncClient):
    global _seen_bootstrap
    try:
        r = await client.get(config.RCB_URL, headers={"User-Agent": UA},
                             follow_redirects=True)
        r.raise_for_status()
        if r.url.host != GOVPL_HOST or _za_duza(r):
            raise ValueError(f"lista RCB: nieoczekiwana odpowiedź z {r.url.host}")
        status.update(ok=True, last=time.time(), error=None)
    except Exception as e:
        status.update(ok=False, error=str(e))
        return

    found = []
    seen_hrefs = set()
    for href, raw_title in LINK_RE.findall(r.text):
        title = TAG_RE.sub(" ", raw_title)
        title = re.sub(r"\s+", " ", title).strip()
        if not title or len(title) < 8 or href in seen_hrefs:
            continue
        seen_hrefs.add(href)
        found.append((href, title))

    do_przeczytania = []
    for href, title in found:
        # reguła mediów (słowo krytyczne albo para obiekt+zdarzenie) albo tytuł
        # „Alert RCB … z powietrza” (20.11.2026, tytul_alertu)
        if not tytul_alertu(title):
            continue
        # artykuły starsze niż dziś odpadają po pierwszym otwarciu (mamy ich datę)
        if _artykuly.get(href, _dzis()) == _dzis():
            do_przeczytania.append((href, title))
        dedup = "rcb:" + hashlib.sha1(href.encode()).hexdigest()[:16]
        voivodeships = _match_voivs(title)
        reference_new = False
        if _seen_bootstrap:
            for voiv in voivodeships:
                inserted = await fusion.ingest(
                    source="rcb", event_type="rcb_govpl", voivodeship=voiv,
                    points=0.0,
                    title=f"RCB (gov.pl, odniesienie): „{title[:120]}”",
                    details={"url": f"https://www.gov.pl{href}", "reference_only": True},
                    dedup_key=f"{dedup}:{voiv}",
                )
                reference_new = reference_new or inserted
        else:
            # pierwszy przebieg: zapisz istniejące wpisy bez punktów,
            # żeby stare komunikaty nie generowały fałszywego alarmu na starcie
            for voiv in voivodeships:
                inserted = fusion.db.add_signal(
                    "rcb", "rcb_alert_seen", voiv, 0.0,
                    f"RCB (istniejący przy starcie): „{title[:120]}”",
                    {"url": f"https://www.gov.pl{href}"}, f"{dedup}:{voiv}")
                reference_new = reference_new or inserted
        if reference_new:
            rcb_reference.capture(
                source="govpl", source_event_id=f"https://www.gov.pl{href}",
                title=title, voivodeships=voivodeships,
                source_time_raw=None, bootstrap=not _seen_bootstrap,
            )
    _seen_bootstrap = True
    for href, title in do_przeczytania[:ARTYKULY_NA_CYKL]:
        await _czytaj_artykul(client, href, title)


async def run():
    async with httpx.AsyncClient(timeout=20) as client:
        while True:
            await _check(client)
            await asyncio.sleep(config.RCB_INTERVAL)
