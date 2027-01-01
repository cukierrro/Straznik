"""Silnik fuzji sygnałów — przejrzysty system punktowy per województwo.

Zasada: żaden pojedynczy sygnał nie jest rozstrzygający; suma punktów z okna
ostatnich FUSION_WINDOW_MIN minut wyznacza poziom. Zawsze zwracamy pełne
rozbicie, żeby użytkownik widział DLACZEGO wynik jest taki, a nie inny.
"""
import asyncio
import logging
import math
import re
import time
import unicodedata
from datetime import datetime, timedelta, timezone

from . import config, db, ponowienie, slownik_woj, stealth

log = logging.getLogger("fusion")


def round1(x: float) -> float:
    """Zaokrąglenie do 0,1 identyczne jak w engine.js (Math.round(x*10)/10).

    Wbudowane round() zaokrąglało 1,95 do 1,9 („brak”), a aplikacja offline do
    2,0 („uwaga”) — przy samym progu silniki dawały inny poziom (audyt C14)."""
    return math.floor(x * 10 + 0.5) / 10

# callbacki: notyfikacje i broadcast do frontendów (ustawiane w main)
on_level_change = None   # async def (voiv, level, score, breakdown, *, log_id)
on_state_change = None   # async def ()
# def () — po każdej reewaluacji województw; alarmy powiatowe (powiaty.zglos) liczą
# się wtedy osobno, we własnym rytmie, i nie opóźniają toru województw
on_reevaluated = None
# def (track_id) -> (chwila zniknięcia, km od granicy | None) | None — ustawia
# collectors.neptun; tylko stan na żywo (patrz lost_weight)
lost_provider = None

_last_levels: dict[str, str] = {}
_levels_loaded = False


def _levels() -> dict[str, str]:
    """Ostatnio zgłoszone poziomy, wczytane z bazy przy pierwszym użyciu.

    Stan tylko w pamięci gubił się przy restarcie (trwający alarm szedł drugi raz),
    a bez okresowej reewaluacji nie widział też spadku wyniku z wiekiem — wtedy
    kolejny wzrost do tego samego poziomu nie wysyłał już nic.
    """
    global _levels_loaded
    if not _levels_loaded:
        try:
            _last_levels.update(db.load_levels())
        except Exception:
            pass                     # brak tabeli/bazy nie może blokować fuzji
        _levels_loaded = True
    return _last_levels

_RCB_RELAY_WINDOW_MIN = 45
_RELAY_STOP_WORDS = {
    "alert", "rcb", "uwaga", "media", "woj", "wojewodztwo", "sytuacja",
    "monitorowana", "terenie", "teren", "oraz", "jest", "przez", "dla",
    "polskie", "polski", "polska", "ktory", "ktora", "ktore", "przed",
}

# Druga bariera dla rekordów zapisanych przed poprawą klasyfikatora RSS.
# Jednoznaczny materiał historyczny lub o następstwach zostaje w historii,
# ale nie podnosi bieżącego wyniku zagrożenia.
_MEDIA_RETROSPECTIVE_TITLE_MARKERS = (
    "rok temu", "lata temu", "lat temu", "sledztwo ws",
    "odbudow", "ma byc gotow",
)


def _fold_text(value: str) -> str:
    value = unicodedata.normalize("NFD", (value or "").lower()).replace("ł", "l")
    return "".join(c for c in value if not unicodedata.combining(c))


# Ta sama polityka obowiązuje rekordy zapisane przed poprawą kolektora. Fusion
# widzi tylko zachowany tytuł, dlatego normalizuje wspólną listę z config.py.
_MEDIA_RETROSPECTIVE_TITLE_MARKERS += tuple(
    _fold_text(marker) for marker in config.MEDIA_NONCURRENT_KEYWORDS
)
_MEDIA_RETROSPECTIVE_TITLE_MARKERS += tuple(
    _fold_text(marker) for marker in config.MEDIA_TITLE_NONCURRENT
)


def _relay_tokens(value: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]+", _fold_text(value))
            if len(w) >= 4 and w not in _RELAY_STOP_WORDS}


def _woj(s: dict) -> str | None:
    """Województwo sygnału. Kopia sygnału na powiat (app/powiaty.py) ma w `voivodeship`
    klucz powiatu, a województwo pierwotne w `_woj` — rozpoznanie artykułu o alercie RCB
    ma działać tak samo jak w województwie. Sygnały województw pola `_woj` nie mają."""
    return s.get("_woj") or s.get("voivodeship")


def _minutes_apart(a: dict, b: dict) -> float:
    try:
        return abs((datetime.fromisoformat(a["ts"]) -
                    datetime.fromisoformat(b["ts"])).total_seconds()) / 60
    except Exception:
        return float("inf")


# Artykuł, który mówi o czymś PONAD treść alertu — liczy się zawsze (21.09.2026).
# 19.10.2026: także poszukiwania i niezidentyfikowany obiekt (Lublin 18.10).
_RELAY_ESCALATION_MARKERS = (
    "dron nad", "drony nad", "dronow nad", "nad polsk", "nad lubel", "nad podkarp",
    "narusz", "wlecia", "zestrzel", "eksploz", "wybuch", "spadl", "spadly", "szczatk",
    "syren", "poszukiw", "niezidentyf",
)
# Artykuł O ALERCIE RCB (19.10.2026, decyzja usera): tytuł nazywa RCB albo alert
# dla regionu, albo cytuje alert. Reguła z 21–23.09 łapała tylko „alert RCB” w tej
# kolejności i podobieństwo słów — przechodziły „RCB: alert dla województwa
# lubelskiego i podkarpackiego” (19.10, po 1,0 pkt w obu), „„Atak powietrzny na
# terenie Ukrainy”. Alert dla Lubelskiego”, „„Sytuacja jest monitorowana”…”.
_MEDIA_ABOUT_RCB_MARKERS = (
    "rzadowe centrum bezpieczenstwa", "rzadowego centrum bezpieczenstwa",
    "alert dla", "alertu dla", "alert w wojewodztw", "alert w lubelsk", "alert na lubelszczy",
    "alert na podkarpaciu", "alert w podkarpack",
    "sytuacja jest monitorowana", "atak powietrzny na terenie ukrainy",
    "operuje polskie lotnictwo",
)
_MEDIA_ABOUT_RCB_RE = re.compile(r"\brcb\b")
# Artykuł o KOŃCU zagrożenia nie podnosi wyniku (19.10.2026: „Wojsko zakończyło
# kolejne działania po ataku na Ukrainę. RCB: brak zagrożenia w Polsce” — 0,5 pkt).
_MEDIA_END_TITLE_MARKERS = (
    "brak zagrozenia", "koniec zagrozenia", "zagrozenie minelo", "zakonczyl sie atak",
    "zakonczyla sie", "zakonczono alert", "alert odwolany", "odwolano alert",
    "zakonczono poszukiwania", "zakonczyly sie poszukiwania",
)


def _relay_stems(value: str) -> set[str]:
    """Rdzenie słów (5 liter): „Ukrainę”/„Ukrainy”, „powietrzny”/„powietrzna” to jedno."""
    return {w[:5] for w in _relay_tokens(value)}


def _media_about_rcb(media: dict) -> bool:
    """Czy artykuł mówi O alercie RCB i nie wnosi nic ponad niego (19.10.2026)."""
    if media.get("source") != "media" or media.get("event_type") != "media_keywords":
        return False
    folded = _fold_text(media.get("title", ""))
    if any(m in folded for m in _RELAY_ESCALATION_MARKERS):
        return False
    return bool(_MEDIA_ABOUT_RCB_RE.search(folded)) or any(m in folded for m in _MEDIA_ABOUT_RCB_MARKERS)


def _media_echo_of_rcb(media: dict, officials: list[dict]) -> dict | None:
    """Alert RCB/RSO (dowolne województwo), który artykuł o alercie tylko powtarza.

    Bez wymogu tego samego województwa: relacja o alercie dla lubelskiego trafiała
    też do podkarpackiego i opolskiego (Radio Lublin, 15.10 — po 1,0 pkt)."""
    if not _media_about_rcb(media):
        return None
    mt = _parse_ts(media.get("ts"))
    if mt is None:
        return None
    w_oknie = []
    for o in sorted(officials, key=lambda x: x.get("ts", ""), reverse=True):
        ot = _parse_ts(o.get("ts"))
        if ot is None:
            continue
        roznica = (mt - ot).total_seconds() / 60
        if -config.RCB_MEDIA_ECHO_PO_MIN <= roznica <= config.RCB_MEDIA_ECHO_MIN:
            w_oknie.append(o)
    if not w_oknie:
        return None
    # 09.11.2026: Alert RCB poszedł do lubelskiego I podlaskiego, a RSO niosło tylko
    # lubelskie. Radio Lublin „Alert RCB dla województw lubelskiego i podlaskiego”
    # dało podlaskiemu 0,5 pkt, a ta reguła wyzerowała je jako echo alertu
    # lubelskiego — jedyny ślad alertu w podlaskim. Echo zeruje więc województwo
    # NAZWANE w tytule tylko wtedy, gdy ma ono własny oficjalny alert w oknie.
    # Ochrona z 19.10 zostaje: województwo, którego tytuł nie nazywa (relacja
    # o lubelskim w opolskim), dalej dostaje 0.
    wlasne = _woj(media)
    if (wlasne in slownik_woj.wojewodztwa(_tytul_mediow(media))
            and not any(_woj(o) == wlasne for o in w_oknie)):
        return None
    return next((o for o in w_oknie if _woj(o) == wlasne), w_oknie[0])


def _tytul_mediow(media: dict) -> str:
    """Tytuł artykułu bez naszej otoczki „Media: „…””."""
    t = media.get("title", "") or ""
    m = re.match(r"^Media:\s*[„\"](.*)[”\"]\s*$", t, re.S)
    return m.group(1) if m else t


def _media_relay_of_official(media: dict, officials: list[dict]) -> dict | None:
    """Wykrywa artykuł, który tylko relacjonuje świeży Alert RCB.

    Sama wzmianka o RCB nie wystarcza: wymagamy tego samego województwa,
    bliskiego czasu oraz wyraźnego podobieństwa treści. Artykuł zostaje w
    rozbiciu, ale nie udaje niezależnego potwierdzenia.

    21.09.2026: przy aktywnym alercie dla lubelskiego (2 pkt) media dały drugie
    1,0 pkt za tę samą treść — „Rosyjski atak powietrzny na Ukrainę. Polskie
    lotnictwo rozpoczęło działania…” i „wojsko poderwało lotnictwo”, choć alert
    mówi wprost „W przestrzeni RP operuje polskie lotnictwo”. Wynik 3,8 przy pustej
    mapie. Dlatego powtórzeniem jest też artykuł BEZ słów „alert RCB”, jeśli ma
    prawie tę samą treść (rdzenie słów) i nie mówi o niczym ponad alert, a fala QRA
    — gdy alert sam mówi o lotnictwie.
    """
    if media.get("source") != "media":
        return None
    kind = media.get("event_type")
    if kind not in ("media_keywords", "media_qra_wave"):
        return None
    echo = _media_echo_of_rcb(media, officials)
    if echo is not None:
        return echo
    folded = _fold_text(media.get("title", ""))
    close = [o for o in officials
             if _woj(o) == _woj(media)
             and _minutes_apart(media, o) <= _RCB_RELAY_WINDOW_MIN]
    if kind == "media_qra_wave":
        return next((o for o in close if "lotnict" in _fold_text(o.get("title", ""))), None)
    if "alert rcb" in folded:
        # 23.09.2026: „Alert RCB w województwie lubelskim. Polskie lotnictwo operuje
        # w przestrzeni powietrznej" dało 1,0 pkt obok alertu (2,0) — porównanie
        # słów znalazło tylko dwa wspólne („operuje", „przestrzeni"), bo alert pisze
        # „polskie lotnictwo", a artykuł „lotnictwo operuje". Od teraz sam tytuł
        # z „Alert RCB", ten sam region i 45 minut wystarczą; artykuł mówiący
        # o czymś WIĘCEJ niż alert zostaje niezależnym sygnałem (markery niżej).
        if any(m in folded for m in _RELAY_ESCALATION_MARKERS):
            return None
        ms = _relay_stems(media.get("title", ""))
        for official in close:
            os_ = _relay_stems(official.get("title", ""))
            shared = ms & os_
            if len(shared) >= 3 and len(shared) / max(1, min(len(ms), len(os_))) >= 0.3:
                return official
        return None
    if any(m in folded for m in _RELAY_ESCALATION_MARKERS):
        return None
    ms = _relay_stems(media.get("title", ""))
    for official in close:
        os_ = _relay_stems(official.get("title", ""))
        shared = ms & os_
        if len(shared) >= 4 and len(shared) / max(1, min(len(ms), len(os_))) >= 0.5:
            return official
    return None


def _media_article_status(media: dict) -> str | None:
    """Wynik czytania artykułu, gdy odbiera punkty: "past" albo "unreadable".

    Starsze wpisy (sprzed czytnika) nie mają pola `article` i liczą się jak
    dotąd — zmiana nie przepisuje historii."""
    if media.get("source") != "media" or media.get("event_type") != "media_keywords":
        return None
    st = ((media.get("details") or {}).get("article") or {}).get("status")
    return st if st in ("past", "unreadable") else None


def _media_retrospective(media: dict) -> bool:
    if media.get("source") != "media" or media.get("event_type") != "media_keywords":
        return False
    title = _fold_text(media.get("title", ""))
    return _MEDIA_RETRO_RE.search(title) is not None


# Hasło musi zaczynać się na GRANICY SŁOWA, jak w textmatch._wzorzec. Do 01.01.2027
# było zwykłe „marker in title” i „nie zawyly” trafiało w środek „w Lubli-NIE ZAWYLY
# syreny” — prawdziwa relacja z alarmu w Lublinie liczyła się za 0 (17.09 TOK FM,
# 20.11 Kurier Lubelski). To samo czekało Szczecin, Koszalin i każdy miejscownik na -nie.
_MEDIA_RETRO_RE = re.compile(
    r"(?<!\w)(?:" + "|".join(re.escape(m) for m in sorted(
        {*_MEDIA_RETROSPECTIVE_TITLE_MARKERS, *_MEDIA_END_TITLE_MARKERS}, key=len, reverse=True))
    + r")", re.UNICODE)


def level_for(score: float) -> str:
    if score >= config.THRESHOLD_HIGH:
        return "high"
    if score >= config.THRESHOLD_ELEVATED:
        return "elevated"
    return "none"


_ORDER = ["none", "elevated", "high"]


def alert_level(own: float, total: float, prev: str = "none") -> str:
    """Poziom, który BUDZI TELEFON. Mapa nadal pokazuje `level` z wyniku łącznego.

    1. Przeniesienie od sąsiadów może domknąć próg, ale tylko o jeden stopień
       ponad poziom z punktów własnych: własny żółty + sąsiad → może być
       czerwony; własne poniżej progu żółtego + sąsiad → najwyżej żółty.
    2. Bez co najmniej ALERT_OWN_MIN punktów własnych przeniesienie nie wysyła
       nic. Wcześniej wystarczało 0,05 pkt (dron 240 km od granicy), żeby
       sąsiad dopchnął województwo do powiadomienia.
    Poziom nie ma marginesu przy zejściu — zawsze odpowiada bieżącym punktom.
    Powtórki przy wahaniu wokół progu zatrzymuje reevaluate (ALERT_REPEAT_QUIET_MIN).
    `prev` zostaje w sygnaturze dla zgodności wywołań.
    """
    own, total = round1(own), round1(total)
    if own < config.ALERT_OWN_MIN:
        return "none"
    cap = min(len(_ORDER) - 1, _ORDER.index(level_for(own)) + 1)
    return _ORDER[min(_ORDER.index(level_for(total)), cap)]


# (klucz, poziom) → ostatnia chwila, gdy punkty sięgały progu tego poziomu
_qualified_at: dict[tuple[str, str], float] = {}


def hold_level(key: str, computed: str, now: float, clear_at: float | None = None) -> str:
    """Poziom nie spada przez LEVEL_HOLD_MIN od chwili, gdy ostatnio sięgał progu.

    16.09.2026 podkarpackie skakało co kilka minut: żółty 07:12 → brak 07:16 →
    czerwony 07:19 → żółty 07:21 → czerwony 07:29 → żółty 07:36 → czerwony 07:38,
    bo wynik wahał się wokół 2,0 i 4,0. Margines punktowy (0,5) wycofano 13.09, bo
    trzymał żółty przy 1,7 pkt bez końca — tu trzymamy CZASOWO, więc po 10 min
    poziom znów odpowiada punktom. Odwołanie RCB/RSO po ostatnim przekroczeniu
    zdejmuje podtrzymanie od razu. Wzrost zawsze natychmiast."""
    idx = _ORDER.index(computed)
    for lvl in ("elevated", "high"):
        if _ORDER.index(lvl) <= idx:
            _qualified_at[(key, lvl)] = now
    for lvl in ("high", "elevated"):
        if _ORDER.index(lvl) <= idx:
            break
        q = _qualified_at.get((key, lvl))
        if q and now - q < config.LEVEL_HOLD_MIN * 60 and not (clear_at and clear_at >= q):
            return lvl
    return computed


def _last_clear_ts(signals: list[dict]) -> float | None:
    ts = [_parse_ts(s.get("ts")) for s in signals if s.get("event_type") == "rso_clear"]
    ts = [t for t in ts if t]
    return max(ts).timestamp() if ts else None


def rcb_nieodwolane(zdarzenia: list[dict], ref: datetime | None = None) -> dict[str, dict]:
    """Województwa, w których alert RCB trwa, bo nikt go nie odwołał.

    Alert RCB obowiązuje DO ODWOŁANIA, a odwołanie potrafi przyjść po wielu
    godzinach — 24/25.09.2026 alert dla podkarpackiego wyszedł o 22:01, a RCB
    odwołało go dopiero około 05:00. Nasze sygnały wygasają po oknie fuzji, więc
    przez te kilka godzin mapa wyglądała spokojnie, choć oficjalnie alert stał.
    Zwracamy więc czas ostatniego nieodwołanego alertu, żeby powiedzieć to wprost.

    To informacja, nie punkty: Strażnik punktuje to, co widzi, a tutaj nie widzi
    nic nowego — wie tylko, że odwołanie nie przyszło.

    18.10.2026: alert RSO dla podkarpackiego z 09:28 miał ważność do 10:59 i bez
    odwołania wygasł — RCB często kończy tak alerty dla podkarpackiego (archiwum
    rso_message od 16.09). Wieczorem nadal pisaliśmy „nie został jeszcze odwołany”.
    Alert z `valid_to` (czas lokalny PL) po upływie ważności traktujemy jak zakończony.
    Alert bez `valid_to` (artykuł gov.pl) dalej czeka na odwołanie.
    """
    r = ref or datetime.now(timezone.utc)
    alerty, waznosc, odwolania = _rcb_ostatnie(zdarzenia, r)
    out: dict[str, dict] = {}
    for voiv, ts in alerty.items():
        if voiv in odwolania and odwolania[voiv] >= ts:
            continue
        koniec = _parse_ts(_pl_local_to_utc(waznosc.get(voiv))) if waznosc.get(voiv) else None
        if koniec is not None and koniec <= r:
            continue            # wpis RSO wygasł — RCB zakończyło alert ważnością
        out[voiv] = {"od": ts, "minut": int((r - ts).total_seconds() // 60)}
    return out


def rcb_wygasle(zdarzenia: list[dict], ref: datetime | None = None) -> dict[str, dict]:
    """Województwa, w których NAJNOWSZY alert RCB/RSO wygasł z końcem ważności
    (`valid_to`) bez odwołania, najwyżej RCB_WYGASL_POKAZ_MIN minut temu.

    Uzupełnienie rcb_nieodwolane (decyzja usera 21.10.2026): po końcu ważności
    przypomnienie „nie został jeszcze odwołany” znikało bez słowa. Teraz przez
    godzinę panel mówi „Alert RCB z 09:30 wygasł o 10:59 (bez odwołania)”.
    Alert odwołany przed końcem ważności nie jest „wygasły”."""
    r = ref or datetime.now(timezone.utc)
    alerty, waznosc, odwolania = _rcb_ostatnie(zdarzenia, r)
    out: dict[str, dict] = {}
    for voiv, ts in alerty.items():
        if voiv in odwolania and odwolania[voiv] >= ts:
            continue
        koniec = _parse_ts(_pl_local_to_utc(waznosc.get(voiv))) if waznosc.get(voiv) else None
        if koniec is None or koniec > r or koniec < ts:
            continue
        if (r - koniec).total_seconds() > config.RCB_WYGASL_POKAZ_MIN * 60:
            continue
        out[voiv] = {"od": ts, "koniec": koniec}
    return out


def _rcb_ostatnie(zdarzenia: list[dict], r: datetime):
    """Najnowszy alert RCB/RSO (z jego valid_to) i najnowsze odwołanie w każdym
    województwie, wszystko nie później niż `r`. Wspólne dla rcb_nieodwolane
    i rcb_wygasle."""
    alerty: dict[str, datetime] = {}
    waznosc: dict[str, str | None] = {}
    odwolania: dict[str, datetime] = {}
    for z in zdarzenia:
        voiv, ts = z.get("voivodeship"), _parse_ts(z.get("ts"))
        if not voiv or not ts or ts > r:
            continue
        typ = z.get("event_type")
        if typ in ("rso_alert", "rcb_alert") and (z.get("points") or 0) > 0:
            if ts > alerty.get(voiv, ts - timedelta(seconds=1)):
                alerty[voiv] = ts
                waznosc[voiv] = (z.get("details") or {}).get("valid_to")
        elif typ == "rso_clear":
            # Odwołanie ogólnokrajowe liczy się dla KAŻDEGO województwa — inaczej
            # mówilibyśmy „nie odwołano" tam, gdzie RCB wysłało SMS o końcu
            # zagrożenia, a RSO wpisało tylko jedno województwo.
            for w in (config.VOIVODESHIPS if _clear_krajowe(z) else (voiv,)):
                if ts > odwolania.get(w, ts - timedelta(seconds=1)):
                    odwolania[w] = ts
    return alerty, waznosc, odwolania


def _fresh_strong_signal(signals: list[dict], since_iso: str) -> bool:
    """Czy od ostatniego powiadomienia przyszedł NOWY alert RCB/RSO.

    Nowe obiekty NEPTUN już nie przełamują ciszy: w trakcie ataku pojawiają się
    co minutę i przepuszczały powtórki co kilka minut (podkarpackie 13.09.2026:
    czerwony o 06:44 i znów o 06:47)."""
    return any(s.get("ts", "") > since_iso and s.get("counted_points", 0) > 0
               and s.get("source") == "rcb" for s in signals)


LEVEL_LABELS = {
    "none": "BRAK SYGNAŁÓW",
    "elevated": "PODWYŻSZONA UWAGA",
    "high": "WYSOKI PRIORYTET",
}


def _cascade_targets(src: str) -> list[tuple[str, int]]:
    """Województwa osiągalne z `src`, z odległością w krokach sąsiedztwa (BFS).

    Zwraca każdy region raz, po najkrótszej drodze — to ona decyduje o tym,
    jak mocno słabnie sygnał, zanim tam dotrze.
    """
    seen = {src}
    frontier = [src]
    out: list[tuple[str, int]] = []
    for depth in range(1, config.SPILLOVER_MAX_DEPTH + 1):
        nxt = []
        for node in frontier:
            for nb in config.VOIV_NEIGHBORS.get(node, []):
                if nb in seen:
                    continue
                seen.add(nb)
                nxt.append(nb)
                out.append((nb, depth))
        if not nxt:
            break
        frontier = nxt
    return out


def _event_key(s: dict) -> tuple:
    """Tożsamość zdarzenia NIEZALEŻNA od województwa.

    Ten sam artykuł (link), alarm obwodu UA (oblast), kontekst bałtycki
    (incident_key) czy strefa sąsiada (ident) trafia jako osobny wpis do każdego
    województwa, którego dotyczy. Klucz pozwala rozpoznać, że to jedno zdarzenie.
    """
    d = s.get("details") or {}
    for field in ("link", "incident_key", "oblast", "designator"):
        if d.get(field):
            return (s.get("source"), field, str(d[field]))
    if d.get("ident"):
        return (s.get("source"), "ident", f"{d.get('country')}:{d['ident']}")
    return (s.get("source"), "id", str(s.get("id")))


def _age_weight(ts: str, ref: datetime | None = None) -> float:
    """1.0 do FUSION_FULL_MIN, potem liniowy zjazd do 0 na końcu okna.

    `ref` to moment odniesienia (domyślnie teraz; dla rekonstrukcji historii —
    czas wybranej migawki), żeby wygaszanie liczyło się względem tamtej chwili.
    """
    try:
        r = ref or datetime.now(timezone.utc)
        age_min = (r - datetime.fromisoformat(ts)).total_seconds() / 60
    except Exception:
        return 1.0
    if age_min <= config.FUSION_FULL_MIN:
        return 1.0
    span = max(config.FUSION_WINDOW_MIN - config.FUSION_FULL_MIN, 1)
    return max(0.0, 1.0 - (age_min - config.FUSION_FULL_MIN) / span)


def lost_weight(info: tuple | None, sig_ts: str, ref: datetime | None = None) -> float:
    """Waga sygnału obiektu, który zniknął z feedu NEPTUN-a (11.10.2026).

    `info` = (chwila zniknięcia w sekundach epoki, ostatnia odległość od granicy
    w km albo None); None = obiekt śledzony albo nieznany (np. po restarcie) —
    wtedy bez zmian. Obiekt zgubiony bliżej granicy niż NEPTUN_LOST_EXEMPT_KM
    też bez zmian: mógł właśnie wlecieć nad Polskę."""
    if not info:
        return 1.0
    lost_at, km = info
    if km is not None and km <= config.NEPTUN_LOST_EXEMPT_KM:
        return 1.0
    r = (ref or datetime.now(timezone.utc)).timestamp()
    sig = _parse_ts(sig_ts)
    od = max(lost_at, sig.timestamp()) if sig else lost_at
    gone_min = (r - od) / 60
    if gone_min <= config.NEPTUN_LOST_FULL_MIN:
        return 1.0
    if config.NEPTUN_LOST_FADE_MIN <= 0:
        return 0.0
    return max(0.0, 1.0 - (gone_min - config.NEPTUN_LOST_FULL_MIN) / config.NEPTUN_LOST_FADE_MIN)


def _kurs_fali(details: dict) -> str:
    """known / presumptive / unknown; stare wpisy bez pola course — po samym kursie."""
    kurs = details.get("course")
    if kurs in ("presumptive", "unknown"):
        return kurs
    return "known" if kurs or details.get("heading") is not None else "unknown"


def _kursy_fali(obiekty: list) -> dict:
    """Ile obiektów fali ma jaki kurs, np. {"presumptive": 5, "unknown": 1}."""
    kursy = list({klucz: kurs for klucz, _, kurs in obiekty}.values())
    return {k: kursy.count(k) for k in ("known", "presumptive", "unknown") if k in kursy}


def _tytul_fali(ile: int, voiv: str, kursy: dict) -> str:
    """Tytuł po tym, co wiadomo: odległość i liczba. Lustro w engine.js (tytulFali)."""
    d, s = ile % 10, ile % 100
    slowo = ("obiekt" if ile == 1 else "obiekty" if 2 <= d <= 4 and not 12 <= s <= 14 else "obiektów")
    nazwy = (("known", "znany"), ("presumptive", "domniemany"), ("unknown", "nieznany"))
    kurs = ", ".join(f"{nazwa}: {kursy[k]}" for k, nazwa in nazwy if kursy.get(k))
    return (f"Fala obiektów: {ile} {slowo} w {config.NEPTUN_WAVE_WINDOW_MIN} min bliżej niż "
            f"{int(config.NEPTUN_WAVE_KM)} km od woj. {voiv} (kurs {kurs})")


def _parse_ts(value) -> datetime | None:
    try:
        t = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return t if t.tzinfo else t.replace(tzinfo=timezone.utc)
    except Exception:
        return None


def ua_alert_ends(signals: list[dict]) -> dict[tuple, datetime]:
    """(województwo, obwód, epizod) → chwila końca alarmu (sygnał ua_alert_end)."""
    ends: dict[tuple, datetime] = {}
    for s in signals:
        if s.get("event_type") != "ua_alert_end":
            continue
        d = s.get("details") or {}
        at = _parse_ts(d.get("ended_at") or s.get("ts"))
        key = (s.get("voivodeship"), d.get("oblast"), d.get("episode"))
        if at and (key not in ends or at < ends[key]):
            ends[key] = at
    return ends


def ua_alert_factor(s: dict, ends: dict, ref: datetime | None = None) -> tuple[float, datetime | None]:
    """Waga alarmu obwodu UA w chwili `ref` (wariant B2) i ewentualny koniec.

    Sygnały sprzed 13.09.2026 nie mają `episode` ani końca — liczą się po staremu
    (wygaszanie wiekiem), inaczej każdy dawny alarm „trwałby” 12 godzin."""
    d = s.get("details") or {}
    episode = d.get("episode")
    if not episode:
        return _age_weight(s["ts"], ref), None
    r = ref or datetime.now(timezone.utc)
    end = ends.get((s.get("voivodeship"), d.get("oblast"), episode))
    if end and end <= r:
        return 0.0, end
    start = _parse_ts(episode) or _parse_ts(s.get("ts")) or r
    age_min = max(0.0, (r - start).total_seconds() / 60)
    if age_min <= config.FUSION_FULL_MIN:
        return 1.0, None
    if age_min <= config.UA_ALERT_MAX_MIN:
        return config.UA_ALERT_LONG_FACTOR, None
    return 0.0, None


def active_ua_alerts(candidates: list[dict], ref: datetime | None = None) -> list[dict]:
    """Starty alarmów STARSZE niż okno fuzji, które w chwili `ref` wciąż trwają.

    Okno fuzji ma 60 min, a alarm może trwać godzinami — bez tego trwający alarm
    wypadałby z punktów i z mapy po godzinie."""
    r = ref or datetime.now(timezone.utc)
    window_start = r - timedelta(minutes=config.FUSION_WINDOW_MIN)
    ends = ua_alert_ends([s for s in candidates if (_parse_ts(s.get("ts")) or r) <= r])
    out = []
    for s in candidates:
        if s.get("event_type") != "ua_alert_border" or not (s.get("details") or {}).get("episode"):
            continue
        ts = _parse_ts(s.get("ts"))
        if not ts or ts >= window_start or ts > r:
            continue
        w, end = ua_alert_factor(s, ends, r)
        if w > 0 and end is None:
            out.append(s)
    return out


def zapas_konce(signals: list[dict]) -> dict[str, str]:
    """Województwo → ostatnia chwila, gdy NEPTUN wrócił i zapas obiektów przestał się liczyć."""
    out: dict[str, str] = {}
    for s in signals:
        if s.get("event_type") == "zapas_koniec":
            out[s.get("voivodeship")] = max(out.get(s.get("voivodeship"), ""), s.get("ts") or "")
    return out


def zapas_waga(s: dict, konce: dict[str, str], ref: datetime | None = None) -> float:
    """Sygnał z zapasu obiektów: cała waga do końca ważności meldunku, potem od razu zero."""
    do = _parse_ts((s.get("details") or {}).get("do"))
    if not do or (ref or datetime.now(timezone.utc)) >= do:
        return 0.0
    return 0.0 if konce.get(s.get("voivodeship"), "") >= (s.get("ts") or "") else 1.0


def bez_zapasu(signals: list[dict]) -> list[dict] | None:
    """Sygnały bez tych ze źródła zapasowego (app/zapas_alarmy.py) albo None, gdy ich nie ma.

    Decyzja usera 21.12.2026: zapas nigdy nie daje czerwonego. Dlatego przy czerwonym
    poziom liczymy drugi raz bez niego i czerwony zostaje tylko, gdy wychodzi także wtedy."""
    out = [s for s in signals if not (s.get("details") or {}).get("zapas")]
    return out if len(out) < len(signals) else None


def _is_official(s: dict) -> bool:
    return (s.get("source") == "rcb" and s.get("event_type") in {"rso_alert", "rcb_alert"}
            and s.get("points", 0) > 0)


def _pl_local_to_utc(value) -> str | None:
    """Czas RSO (lokalny PL, bez strefy) → ISO UTC w formacie znaczników sygnałów."""
    try:
        from zoneinfo import ZoneInfo
        local = datetime.strptime(str(value)[:19], "%Y-%m-%d %H:%M:%S")
        return (local.replace(tzinfo=ZoneInfo("Europe/Warsaw"))
                .astimezone(timezone.utc).isoformat(timespec="seconds"))
    except Exception:
        return None


def _issued_at(s: dict) -> str:
    """Kiedy RCB wydało alert: późniejsze z `valid_from` i chwili pojawienia się
    w RSO (`issued_rso`), a bez nich chwila zapisu.

    17.10.2026 (zgłoszenie #12): `valid_from` jest zaokrąglone do minuty i bywa
    WCZEŚNIEJSZE niż wpis w RSO — mediana 1,2 min, maksimum 9 min na 46 alertach.
    Odwołanie innego wpisu z tego okna gasiło nowszy alert, bo porównanie
    `issued <= odwołanie` widziało alert jako starszy. Na historii 0 kolizji."""
    d = s.get("details") or {}
    czasy = [t for t in (_pl_local_to_utc(d.get("valid_from")), _pl_local_to_utc(d.get("issued_rso"))) if t]
    return max(czasy) if czasy else s.get("ts", "")


def _clear_krajowe(s: dict) -> bool:
    """Czy to odwołanie mówi o CAŁEJ POLSCE, a nie o jednym województwie.

    RSO tagguje taki komunikat jednym województwem, choć RCB rozsyła go do
    wszystkich, które dostały alert. 24/25.09.2026 czytelniczka z Podkarpacia
    pokazała SMS-y: alert o 21:45 i odwołanie o 05:35 — a RSO w obu wpisach
    podało wyłącznie lubelskie. Bez tego alert wisiałby w województwie, w którym
    RCB już ogłosiło koniec zagrożenia.
    """
    if s.get("event_type") != "rso_clear":
        return False
    d = s.get("details") or {}
    t = _fold_text(f"{s.get('title', '')} {d.get('tresc', '')} {d.get('content', '')}")
    return any(m in t for m in config.RSO_CLEAR_KRAJOWE)


def _official_cleared(s: dict, rso_clears: dict[str, list[dict]]) -> bool:
    """Alert jest odwołany, gdy RSO odwołało TEN wpis (edycja w miejscu) albo
    województwo dostało odwołanie wydane po nim. Nowszy alert zostaje w mocy."""
    rso_id = str((s.get("details") or {}).get("rso_id") or "")
    issued = _issued_at(s)
    return any((rso_id and c["rso_id"] == rso_id) or issued <= c["at"]
               for c in rso_clears.get(s.get("voivodeship"), []))


def _media_after_official_clear(media: dict, clears: list[dict],
                                active_issued: list[str]) -> str | None:
    """Artykuł o alarmie w województwie, w którym RCB alarm odwołało.

    Wcześniejsze doniesienia gasną razem z odwołaniem. Późniejsze, przez
    RSO_CLEAR_MEDIA_ECHO_MIN, uznajemy za relację z tego, co się skończyło
    (13.09.2026: „W sześciu powiatach zawyły syreny" o 07:39 po odwołaniu
    o 04:58 dało 1,5 pkt) — chyba że w międzyczasie RCB wydało nowy alert.
    """
    ts = media.get("ts", "")
    if any(c["at"] >= ts for c in clears):
        return "before_clear"
    last = max(c["at"] for c in clears)
    try:
        gap = (datetime.fromisoformat(ts) - datetime.fromisoformat(last)).total_seconds() / 60
    except Exception:
        return None
    if gap > config.RSO_CLEAR_MEDIA_ECHO_MIN or any(i > last for i in active_issued):
        return None
    title = _fold_text(media.get("title", ""))
    if any(m in title for m in config.RSO_CLEAR_NOT_ECHO_MARKERS):
        return None
    if any(m in title for m in config.RSO_CLEAR_ECHO_MARKERS):
        return "after_clear"
    return None


def accumulate(signals: list[dict], ref: datetime | None = None, lost=None,
               officials_extra: list[dict] | None = None,
               regions: list[str] | None = None) -> dict:
    """Per województwo {score, signals[]} z limitem klasy źródła (config.SOURCE_CAPS)
    i wygaszaniem wiekiem względem `ref`.

    `regions` — inne regiony niż województwa (alarmy powiatowe, app/powiaty.py: klucze
    powiatów w `voivodeship` kopii sygnałów). Bez niego, jak dotąd, config.VOIVODESHIPS.

    `lost(track_id)` (opcjonalnie) mówi, kiedy obiekt NEPTUN zniknął z feedu —
    wtedy jego sygnały gasną szybciej (lost_weight). Bez niego jak dotąd.

    Wspólne dla fuzji na żywo (compute_state) i rekonstrukcji historii. Bez tego
    historia sumowała SUROWE punkty bez limitu — np. 4 rutynowe strefy PAŻP
    (każda 1 pkt, cap klasy = 1) dawały fałszywe 4.0 „WYSOKI PRIORYTET”, choć na
    żywo dawały 1.0. NIE stosuje kaskady sąsiedzkiej — tę dokłada compute_state.
    """
    wojewodztwa = regions is None
    regiony = config.VOIVODESHIPS if wojewodztwa else regions
    per_voiv: dict[str, dict] = {
        v: {"score": 0.0, "signals": [], "_spillover_score": 0.0, "_spill_parts": {}}
        for v in regiony
    }
    per_source: dict[tuple, float] = {}
    officials = [s for s in signals if _is_official(s)]
    # Alerty RCB/RSO sprzed okna fuzji — tylko do rozpoznania artykułów o alercie
    # (RCB_MEDIA_ECHO_MIN); same nie punktują i nie trafiają do rozbicia.
    if officials_extra:
        znane = {s.get("id") for s in officials}
        teraz_ = ref or datetime.now(timezone.utc)
        officials += [s for s in officials_extra
                      if _is_official(s) and s.get("id") not in znane
                      and (_parse_ts(s.get("ts")) or teraz_) <= teraz_]
    ua_ends = ua_alert_ends(signals)
    konce_zapasu = zapas_konce(signals)

    # Odwołanie alertu u sąsiada wygasza tylko wcześniejszy wpis tego samego
    # zdarzenia (stabilny incident_key z numeru artykułu). Sygnału nie kasujemy
    # z bazy — historia nadal pokazuje, że alarm istniał przed odwołaniem.
    baltic_clears: dict[tuple, str] = {}
    for s in signals:
        if s.get("event_type") != "baltic_clear":
            continue
        incident = (s.get("details") or {}).get("incident_key")
        if not incident:
            continue
        key = (s.get("voivodeship"), incident)
        baltic_clears[key] = max(baltic_clears.get(key, ""), s.get("ts", ""))

    # Kolejny tier tego samego track_id jest aktualizacją jednego fizycznego
    # obiektu, nie nowym obiektem. Dla pozycji rejonowej korzystamy z
    # `physical_key`, więc także nowe ID w identycznym punkcie miejscowości nie
    # udaje automatycznie kolejnego drona. Do wyniku wybieramy najmocniejszy wpis.
    # Alerty RCB w jednym województwie NIE sumują się (23.09.2026 — trzy poziomy treści).
    # Bieżącą ocenę państwa opisuje NAJNOWSZY alert i to on wyznacza poziom. Gdy poprzedni
    # był mocniejszy, jego nadwyżka gaśnie przez RCB_DOWNGRADE_FADE_MIN: punktacja schodzi
    # płynnie do poziomu nowego komunikatu, zamiast spadać do zera albo trzymać się starego.
    rcb_winners: dict[str, dict] = {}
    for s in signals:
        if s.get("event_type") not in ("rso_alert", "rcb_alert") or not s.get("voivodeship"):
            continue
        prev = rcb_winners.get(s["voivodeship"])
        if prev is None or (s.get("ts") or "") > (prev.get("ts") or ""):
            rcb_winners[s["voivodeship"]] = s

    neptun_winners: dict[tuple, dict] = {}
    for s in signals:
        if s.get("source") != "neptun":
            continue
        details = s.get("details") or {}
        track_id = details.get("track_id")
        physical_id = details.get("physical_key") or track_id
        if not physical_id:
            continue
        winner_key = (s.get("voivodeship"), physical_id)
        prev = neptun_winners.get(winner_key)
        if (prev is None
                or (s.get("points", 0), s.get("ts", ""))
                > (prev.get("points", 0), prev.get("ts", ""))):
            neptun_winners[winner_key] = s

    # Limit klasy źródła przydzielamy PO wygaszeniu wiekiem i od NAJMOCNIEJSZEGO
    # wkładu, nie od najstarszego sygnału. Wcześniej limit liczył się na surowych
    # punktach w kolejności czasu, więc w ataku dłuższym niż FUSION_FULL_MIN stare,
    # już wygaszone wpisy wypełniały limit klasy, a świeży obiekt tuż przy granicy
    # wnosił 0 pkt (audyt 11.09.2026: 4 tory sprzed 55 min + świeży alarm ETA dawały
    # 1,33 zamiast 4,0; nowy alert RSO obok starego — 0,67 zamiast 2,0).
    media_clears: dict[str, str] = {}
    for s in signals:
        if s.get("event_type") != "media_clear":
            continue
        v = s.get("voivodeship")
        if v and s.get("ts", "") > media_clears.get(v, ""):
            media_clears[v] = s["ts"]

    # Odwołania alertów RCB/RSO. Wpis RSO bywa edytowany W MIEJSCU: 13.09.2026
    # alert 23329799 dla lubelskiego o 04:58 zmienił treść na „Odwołano
    # zagrożenie atakiem z powietrza", a Strażnik liczył go dalej jako alert.
    rso_clears: dict[str, list[dict]] = {}
    for s in signals:
        if s.get("event_type") != "rso_clear" or not s.get("voivodeship"):
            continue
        d = s.get("details") or {}
        wpis = {"at": d.get("cleared_at") or s.get("ts", ""), "rso_id": str(d.get("rso_id") or "")}
        # Odwołanie ogólnokrajowe gasi alert wszędzie, nie tylko tam, gdzie RSO je wpisało.
        krajowe = _clear_krajowe(s)
        gdzie = regiony if krajowe else (s["voivodeship"],)
        for voiv in gdzie:
            rso_clears.setdefault(voiv, []).append(dict(wpis))
        if not krajowe and wojewodztwa:
            # Odwołanie bez słów o całej Polsce zostawiamy przy jego województwie —
            # 13.09.2026 podkarpackie miało wtedy własny alert i zaraz dostało
            # kolejny, więc rozsyłanie mogłoby wyciszyć trwający alarm. Ale czy RCB
            # NAPRAWDĘ odwołuje wojewódzko, wiedzą tylko ludzie, do których poszedł
            # SMS. Zapisujemy więc każdy taki przypadek razem z województwami,
            # które zostają z alertem — żeby następnym razem dało się o to zapytać
            # od razu, a nie odtwarzać po tygodniu z nieistniejących już wiadomości.
            inne = sorted({o.get("voivodeship") for o in officials
                           if o.get("voivodeship") != s["voivodeship"]
                           and _issued_at(o) <= wpis["at"]} - {None})
            if inne and config.SHADOW_ODWOLANIE_WOJ:
                stealth.record("odwolanie_wojewodzkie", str(wpis["rso_id"] or s.get("ts")), {
                    "odwolanie_dla": s["voivodeship"], "o": wpis["at"],
                    "tresc": (s.get("title") or "")[:200],
                    "zostaja_z_alertem": inne,
                })
    uncleared_officials: dict[str, list[str]] = {}
    for s in officials:
        if not _official_cleared(s, rso_clears):
            uncleared_officials.setdefault(s.get("voivodeship"), []).append(_issued_at(s))

    # Nadwyżka po obniżeniu stopnia: starszy, MOCNIEJSZY alert dopłaca różnicę, która
    # gaśnie liniowo przez RCB_DOWNGRADE_FADE_MIN. Po tym czasie zostaje sam nowy poziom.
    rcb_residual: dict[str, dict] = {}
    for voiv, nowy in rcb_winners.items():
        nowy_ts = _parse_ts(nowy.get("ts"))
        mocniejsze = [x for x in signals
                      if x.get("event_type") in ("rso_alert", "rcb_alert")
                      and x.get("voivodeship") == voiv and x is not nowy
                      and x["points"] > nowy["points"]
                      and (x.get("ts") or "") < (nowy.get("ts") or "")]
        if mocniejsze and nowy_ts is not None:
            rcb_residual[voiv] = {"od": nowy_ts, "nowe_pkt": nowy["points"],
                                  "stary": max(mocniejsze, key=lambda x: x["points"])}

    prepared: list[dict] = []
    for s in sorted(signals, key=lambda x: x["ts"]):
        voiv = s.get("voivodeship")
        if voiv not in per_voiv or s["points"] <= 0:
            continue
        details = s.get("details") or {}
        track_id = details.get("track_id") if s.get("source") == "neptun" else None
        physical_id = ((details.get("physical_key") or track_id) if track_id else None)
        superseded = bool(physical_id
                          and neptun_winners.get((voiv, physical_id)) is not s)
        if s.get("event_type") in ("rso_alert", "rcb_alert"):
            superseded = superseded or rcb_winners.get(voiv) is not s
        incident = (details.get("incident_key")
                    if s.get("event_type") in ("baltic_context", "baltic_alert") else None)
        clear_ts = baltic_clears.get((voiv, incident)) if incident else None
        cleared = bool(clear_ts and clear_ts >= s.get("ts", ""))
        # Odwołanie w mediach polskich nie ma wspólnego klucza zdarzenia z
        # artykułem alarmowym (to zwykle inny adres), więc wygasza WSZYSTKIE
        # wcześniejsze doniesienia medialne w tym województwie. Świadomie
        # asymetryczne: media i tak nigdy nie alarmują same, a błąd w tę stronę
        # daje ciszę zamiast fałszywego alarmu.
        if not cleared and s.get("source") == "media":
            mc = media_clears.get(voiv)
            cleared = bool(mc and mc >= s.get("ts", ""))
        official_clear = None
        if _is_official(s) and _official_cleared(s, rso_clears):
            official_clear = "alert"
        elif s.get("event_type") == "media_keywords" and rso_clears.get(voiv):
            official_clear = _media_after_official_clear(
                s, rso_clears[voiv], uncleared_officials.get(voiv, []))
        cleared = cleared or bool(official_clear)
        relay_of = _media_relay_of_official(s, officials)
        retrospective = _media_retrospective(s)
        article_status = _media_article_status(s)
        ua_end = None
        if s.get("event_type") == "ua_alert_border":
            w, ua_end = ua_alert_factor(s, ua_ends, ref)
        elif s.get("event_type") in ("zapas_obiekt", "zapas_pow"):
            w = zapas_waga(s, konce_zapasu, ref)
        elif s.get("event_type") == "rcb_alert" and details.get("wyslano_at"):
            # spóźniony alert z gov.pl liczy wiek od wysyłki SMS, nie od naszego odczytu
            # (decyzja usera 05.12.2026; 04.12 wysyłka 21:11, odczyt 21:26)
            w = _age_weight(min(details["wyslano_at"], s["ts"]), ref)
        else:
            w = _age_weight(s["ts"], ref)
        lost_w = 1.0
        if lost is not None and track_id:
            try:
                lost_w = lost_weight(lost(track_id), s["ts"], ref)
            except Exception as exc:              # noqa: BLE001
                log.debug("zgubiony obiekt %s: %s", track_id, exc)
            w = min(w, lost_w)
        if s.get("event_type") in ("rso_alert", "rcb_alert"):
            res = rcb_residual.get(voiv)
            if res and res["stary"] is s:
                minely = ((ref or datetime.now(timezone.utc)) - res["od"]).total_seconds() / 60
                zanik = max(0.0, 1.0 - minely / config.RCB_DOWNGRADE_FADE_MIN)
                nadwyzka = max(0.0, s["points"] * zanik - res["nowe_pkt"])
                w = min(w, nadwyzka / s["points"] if s["points"] else 0.0)
                superseded = False
        zeroed = bool(superseded or cleared or relay_of or retrospective or article_status)
        prepared.append({
            "s": s, "voiv": voiv, "w": w, "counted": 0.0,
            "weighted": 0.0 if zeroed else s["points"] * w,
            "cleared": cleared, "relay_of": relay_of, "retrospective": retrospective,
            "official_clear": official_clear, "article_status": article_status,
            "ua_end": ua_end, "lost": lost_w < 1.0,
        })

    for e in sorted(prepared, key=lambda x: (-x["weighted"], x["s"]["ts"])):
        cap = config.SOURCE_CAPS.get(e["s"]["source"])
        if e["s"]["source"] == "zapas" and not wojewodztwa:
            cap = config.POWIATY_PROG_ZOLTY       # na powiecie: jeden sygnał z zapasu = próg żółtego
        key = (e["voiv"], e["s"]["source"])
        already = per_source.get(key, 0.0)
        e["counted"] = (e["weighted"] if cap is None
                        else max(0.0, min(cap - already, e["weighted"])))
        per_source[key] = already + e["counted"]

    # Fala obiektów (23.09.2026): kilka różnych obiektów blisko w krótkim oknie.
    # Liczymy TORY, nie meldunki, żeby powtórzenia tego samego obiektu nie robiły fali.
    # Sygnał jest syntetyczny — widać go w panelu i w historii. Fala NIE sprawdza kursu,
    # więc tytuł nie może mówić „kursem na Polskę”: mówi, ile kursów naprawdę znamy (2.11.2026).
    teraz = ref or datetime.now(timezone.utc)
    fale: dict[str, list] = {}
    for e in prepared:
        s_ = e["s"]
        if s_.get("source") != "neptun" or e["weighted"] <= 0:
            continue
        d = s_.get("details") or {}
        km = d.get("dist_km")
        ts = _parse_ts(s_.get("ts"))
        if km is None or km > config.NEPTUN_WAVE_KM or ts is None:
            continue
        if (teraz - ts).total_seconds() > config.NEPTUN_WAVE_WINDOW_MIN * 60:
            continue
        fale.setdefault(e["voiv"], []).append(
            (d.get("physical_key") or d.get("track_id") or s_.get("id"), ts, _kurs_fali(d)))
    for voiv, obiekty in fale.items():
        ile = len({k for k, _, _ in obiekty})
        if ile < config.NEPTUN_WAVE_MIN:
            continue
        ostatni = max(ts for _, ts, _ in obiekty)
        kursy = _kursy_fali(obiekty)
        per_voiv[voiv]["score"] += config.NEPTUN_WAVE_POINTS
        # fala to obiekty NEPTUN — do sąsiadów nie przechodzi (W1, 19.10.2026)
        per_voiv[voiv]["signals"].append({
            "source": "neptun", "event_type": "neptun_wave", "voivodeship": voiv,
            "ts": ostatni.isoformat(timespec="seconds"),
            "points": config.NEPTUN_WAVE_POINTS,
            "counted_points": config.NEPTUN_WAVE_POINTS, "weight": 1.0,
            "title": _tytul_fali(ile, voiv, kursy),
            "details": {"count": ile, "wave": True, "kursy": kursy},
        })

    for e in prepared:          # do wyniku i rozbicia — w kolejności czasu
        s, voiv, counted, relay_of = e["s"], e["voiv"], e["counted"], e["relay_of"]
        per_voiv[voiv]["score"] += counted
        # Oficjalny alert jest już przypisany do województwa przez RCB/RSO.
        # Nie przelewamy go ponownie do sąsiadów, zwłaszcza gdy ten sam komunikat
        # został wydany osobno dla kilku regionów.
        # Obiekty NEPTUN też nie (W1, decyzja usera 19.10.2026): od 1.7.91 obiekt
        # punktuje KAŻDE województwo w 250 km od własnej odległości, a przeniesienie
        # dokładało jeszcze 40% wyniku sąsiada złożonego z tych samych dronów —
        # 19.10 05:10 świętokrzyskie 1,1 własne → 9,5 łącznie (czerwone), podlaskie
        # 0,1 → 6,0. Przeliczone 11.10–19.10: mapa czerwona przez przeniesienie
        # 1510 → 0 min, żółta 3742 → 96 min; żaden czerwony alarm nie znika
        # (jeden 4 min później). Do sąsiadów idą alarmy obwodów, media, ADS-B, PAŻP.
        # Zapas obiektów (21.12.2026) też nie: reguła jest policzona dla dwóch województw.
        if s.get("source") not in ("rcb", "neptun"):
            # Dodatek z podłogi przygranicznej dla drona (18.10.2026) zostaje
            # w województwie przy granicy — sąsiad dostaje tylko część „zwykłą”.
            bez = (s.get("details") or {}).get("bez_przeniesienia_pkt") or 0.0
            do_sasiadow = (counted * max(0.0, 1.0 - bez / s["points"])
                           if bez and s.get("points") else counted)
            if s.get("source") == "zapas":
                do_sasiadow = 0.0
            per_voiv[voiv]["_spillover_score"] += do_sasiadow
            if do_sasiadow > 0:
                parts = per_voiv[voiv]["_spill_parts"]
                key = _event_key(s)
                parts[key] = parts.get(key, 0.0) + do_sasiadow
        per_voiv[voiv]["signals"].append(
            {**s, "counted_points": round1(counted), "weight": round(e["w"], 2),
             **({"cleared": True} if e["cleared"] else {}),
             **({"duplicate_of_official":
                 (relay_of.get("details") or {}).get("rso_id") or relay_of.get("id")}
                if relay_of else {}),
             **({"retrospective": True} if e["retrospective"] else {}),
             **({"official_clear": e["official_clear"]} if e["official_clear"] else {}),
             **({"article_status": e["article_status"]} if e["article_status"] else {}),
             **({"alert_ended": e["ua_end"].isoformat(timespec="seconds")} if e["ua_end"] else {}),
             **({"lost_feed": True} if e["lost"] else {})})
    _rcb_podloga(per_voiv)
    return per_voiv


def _rcb_podloga(per_voiv: dict) -> None:
    """Alert RCB 2. i 3. stopnia: dodaje NAJWYŻEJ tyle co 1. stopień i jest podłogą.

    Decyzja usera 05.12.2026 po przeliczeniu archiwum 05.11–05.12 (wariant „NOWY2”).
    Alert RCB i nasze punkty zwykle opisują te same drony, więc pełna suma liczyła je
    dwa razy (04.12: lubelskie 14,0 pkt). Teraz wynik = max(reszta + min(RCB; 1,5), RCB):
    nie zawyża, a gdy drony odlecą, alert nadal trzyma poziom do odwołania. Czysty
    „max” odrzucony — w replayu skracał czerwony i żółty w 6 powiatach (23.11) i
    obniżał wynik przy podniesieniu stopnia z 1. na 3. Tutaj powiadomienia bez zmian,
    żaden poziom nie zaczyna się później. 1. stopień dodaje się jak dotąd.
    Lustro: frontend/engine.js (rcbPodloga).
    """
    limit = config.RCB_LEVEL_POINTS[1]
    for st in per_voiv.values():
        rcb = [x for x in st["signals"]
               if x.get("event_type") in ("rso_alert", "rcb_alert") and (x.get("counted_points") or 0) > 0]
        if not rcb or max(rcb_level_of(x) for x in rcb) < 2:
            continue
        tot = sum(x["counted_points"] for x in rcb)
        reszta = st["score"] - tot
        nowy = max(reszta + min(tot, limit), tot)
        st["score"] = nowy
        wklad = nowy - reszta
        # rozbicie w panelu sumuje się do wyniku: wkład RCB dzielimy proporcjonalnie
        for x in rcb:
            x["counted_points"] = round1(x["counted_points"] * wklad / tot)
            x["rcb_podloga"] = True


def apply_spillover(per_voiv: dict, ref: datetime | None = None) -> dict:
    """Dokłada do wyniku `accumulate` przeniesienia od sąsiadów (w miejscu).

    Propagacja kaskadowa: zdarzenie podnosi czujność najpierw u sąsiadów,
    potem — słabiej — u ich sąsiadów, aż wkład zejdzie poniżej progu. Region
    dostaje wkład po najkrótszej drodze od źródła, a podstawą przeniesienia jest
    wynik WŁASNY źródła, więc przeniesienie nigdy nie przenosi przeniesienia.

    Wspólne dla fuzji na żywo i audytu referencji RCB — wcześniej audyt miał
    własną kopię tej pętli, która rozjechałaby się przy pierwszej zmianie.
    """
    base = {v: st.pop("_spillover_score", 0.0) for v, st in per_voiv.items()}
    parts = {v: st.pop("_spill_parts", {}) for v, st in per_voiv.items()}
    # Zdarzenia, które województwo ma już BEZPOŚREDNIO. Jeden artykuł albo jeden
    # alarm obwodu UA bywa przypisany do dwóch sąsiadów naraz; przed 13.09.2026
    # liczył się wtedy w każdym z nich w całości i JESZCZE RAZ jako 40% przeniesienia
    # od drugiego. Lubelskie i podkarpackie podbijały się tak wzajemnie tym samym
    # materiałem (artykuł o alercie RCB 07:02 dawał lubelskiemu 1,0 + część z 1,0).
    own_keys = {v: set(p) for v, p in parts.items()}
    # Wynik WŁASNY — przed przeniesieniem od sąsiadów. Tylko on decyduje o tym,
    # czy budzimy telefon: przeniesienie pokazujemy na mapie i w panelu, ale nie
    # wysyłamy z niego powiadomienia. Bez tego jedno zdarzenie mnożyło się w kilka
    # pushy (audyt 11.09.2026: mazowieckie 5,2 = czerwony z dwóch sąsiadów).
    for st in per_voiv.values():
        st["own_score"] = round1(st["score"])
        st["own_level"] = level_for(st["own_score"])
    now_iso = (ref or datetime.now(timezone.utc)).isoformat(timespec="seconds")
    for src, score in base.items():
        if score < config.SPILLOVER_MIN_SOURCE_SCORE:
            continue
        for target, depth in _cascade_targets(src):
            shared = sum(pts for key, pts in parts[src].items() if key in own_keys[target])
            effective = score - shared
            if effective < config.SPILLOVER_MIN_SOURCE_SCORE:
                continue
            spill = round1(effective * config.SPILLOVER_FACTOR ** depth)
            if spill < config.SPILLOVER_MIN_CONTRIBUTION:
                continue
            hop = "sąsiad" if depth == 1 else f"{depth}. krąg"
            eff = round1(effective)
            per_voiv[target]["score"] += spill
            per_voiv[target]["signals"].append({
                "id": f"spill-{src}-{target}", "ts": now_iso,
                "source": "spillover", "event_type": "neighbour_spillover",
                "voivodeship": target, "points": spill, "counted_points": spill,
                "title": (f"Przeniesienie z woj. {src} ({eff} pkt × "
                          f"{config.SPILLOVER_FACTOR}^{depth}, {hop}"
                          + (", bez zdarzeń wspólnych" if shared > 0 else "") + ")"),
                "details": {"from": src, "from_score": eff, "depth": depth,
                            **({"shared_excluded": round(shared, 2)} if shared > 0 else {})},
            })
    for st in per_voiv.values():
        st["score"] = round1(st["score"])
        st["level"] = level_for(st["score"])
    return per_voiv


def rcb_level_of(s: dict) -> int:
    """Poziom alertu RCB: z zapisanego pola, a dla starszych wpisów z treści."""
    lvl = (s.get("details") or {}).get("rcb_level")
    if isinstance(lvl, int):
        return lvl
    t = (s.get("title") or "").lower()
    for poziom in (3, 2):
        if any(m in t for m in config.RCB_LEVEL_MARKERS[poziom]):
            return poziom
    return 1


_dist_pl_cache: dict[tuple, float] = {}


def rakieta_pierwsza_linia(s: dict) -> bool:
    """Czy rakieta może otworzyć klucz czerwonego w regionie sygnału (config.RED_GATE_RAKIETY_*).

    Inne typy i sygnały bez pozycji — tak jak dotąd. Region to województwo albo
    powiat (app/powiaty.py, „P<TERYT>”): `dist_km` jest zawsze do regionu sygnału.
    """
    d = s.get("details") or {}
    if (d.get("type") or "").lower() not in config.RED_GATE_RAKIETY_TYPES:
        return True
    lat, lon, km = d.get("lat"), d.get("lon"), d.get("dist_km")
    if lat is None or lon is None or km is None:
        return True
    from . import geo
    klucz = (round(lat, 3), round(lon, 3))
    do_pl = _dist_pl_cache.get(klucz)
    if do_pl is None:
        if len(_dist_pl_cache) > 5000:
            _dist_pl_cache.clear()
        do_pl = _dist_pl_cache[klucz] = geo.nearest_outline_point(lat, lon)[0]
    if do_pl <= 0.0:                           # już nad Polską
        return True
    h = d.get("heading")
    if h is not None and d.get("course") == "known":
        c = geo.celowanie_woj(lat, lon, h, s.get("voivodeship") or "",
                              config.NEPTUN_KURS_WOJ_PELNE_DEG, config.NEPTUN_KURS_WOJ_ZERO_DEG)
        if c is not None and c >= 0.5:
            return True
    # Powiat („P<TERYT>”): pierwsza linia jak dla JEGO województwa. Licząc od samego
    # powiatu, 20.11 Lublin (≈147 km od rakiet spod Lwowa, 57 km od granicy) tracił
    # czerwony, choć RCB wezwało tam do schronienia, a lubelskie było pierwszą linią.
    reg = s.get("voivodeship") or ""
    if reg[:1] == "P" and reg[1:].isdigit():
        from . import powiaty
        woj = (powiaty.powiaty().get(reg[1:]) or {}).get("woj")
        km_woj = geo.dist_to_voiv_km(lat, lon, woj) if woj else None
        if km_woj is not None:
            return km_woj <= do_pl + config.RED_GATE_RAKIETY_MARGINES_KM
    return km <= do_pl + config.RED_GATE_RAKIETY_MARGINES_KM


def punkt_katalogowy(d: dict) -> str | None:
    """Nazwa punktu katalogowego miejscowości, w którym stoi obiekt (config.RED_GATE_PUNKTY_KATALOGOWE)."""
    lat, lon = d.get("lat"), d.get("lon")
    if lat is None or lon is None:
        return None
    from . import geo
    for p in config.RED_GATE_PUNKTY_KATALOGOWE:
        if geo.haversine_km(lat, lon, p["lat"], p["lon"]) <= config.RED_GATE_KATALOG_TOL_KM:
            return p["name"]
    return None


def katalog_blokuje(s: dict) -> bool:
    """Dron w punkcie katalogowym dalej niż RED_GATE_KATALOG_KM od regionu nie otwiera czerwonego
    (decyzja usera 24.11.2026). `dist_km` jest zawsze do regionu sygnału (województwo albo powiat).

    Rakieta tak samo, ale tylko ze SŁABEGO meldunku — bez wysokiej wiarygodności z co najmniej
    RED_GATE_BEZ_KURSU_MIN_ZGLOSZEN zgłoszeniami (decyzja usera 28.12.2026): 28.12 17:52 UTC czerwony
    w lubelskim dała „rakieta” w Kowlu z 1 meldunku o średniej wiarygodności. Pewna rakieta w punkcie
    zostaje kluczem — 20.11 04:33 „we Lwowie” 57 km (wysoka, 2–20 zgłoszeń) była prawdziwym zagrożeniem;
    wariant dla wszystkich rakiet opóźniał ten czerwony o 6 min (przeliczenie 2.08–28.12)."""
    d = s.get("details") or {}
    typ = (d.get("type") or "").lower()
    slaba_rakieta = (typ in config.RED_GATE_RAKIETY_TYPES
                     and not (d.get("confidence") == "high"
                              and (d.get("source_count") or 0) >= config.RED_GATE_BEZ_KURSU_MIN_ZGLOSZEN))
    if typ not in config.RED_GATE_KATALOG_TYPES and not slaba_rakieta:
        return False
    km = d.get("dist_km")
    if km is None or km <= config.RED_GATE_KATALOG_KM:
        return False
    return punkt_katalogowy(d) is not None


def red_key(signals: list[dict], ref: datetime | None = None, *, v3_eta: bool = False, lost=None) -> dict | None:
    """Czy wolno zapalić czerwony — i dlaczego (decyzja usera 23.09.2026).

    Suma punktów nie wystarcza, bo pośrednie sygnały (alert RCB o monitorowaniu,
    alarmy obwodów UA, media, strefy) potrafią zsumować się do 5 pkt przy pustej
    mapie — tak powstało wszystkie siedem czerwonych alarmów do 23.09.2026.
    Czerwony wymaga jednego z dwóch: oficjalnego wezwania do schronienia albo
    obiektu uderzeniowego, który leci na Polskę i jest blisko.

    `lost(track_id)` (jak w accumulate; na żywo neptun.zgubiony) — obiekt, który zniknął z mapy
    dalej niż NEPTUN_LOST_EXEMPT_KM od granicy, nie otwiera czerwonego (decyzja usera 28.12.2026).
    """
    teraz = ref or datetime.now(timezone.utc)
    najnowszy = None
    for s in signals:
        if s.get("event_type") in ("rso_alert", "rcb_alert") and s.get("counted_points", 1) is not None:
            if najnowszy is None or (s.get("ts") or "") > (najnowszy.get("ts") or ""):
                najnowszy = s
    # Liczy się BIEŻĄCA ocena państwa: gdy RCB obniżyło stopień, stary alert 3. poziomu
    # dopłaca jeszcze zanikającą nadwyżkę punktów, ale nie trzyma już czerwonego.
    if najnowszy is not None and rcb_level_of(najnowszy) == 3:
        return {"powod": "rcb3", "opis": "Alert RCB: znajdź bezpieczne miejsce",
                **_wpis_klucza(najnowszy)}
    for s in signals:
        if s.get("source") != "neptun":
            continue
        ts = _parse_ts(s.get("ts"))
        if ts is None or (teraz - ts).total_seconds() > config.RED_GATE_MAX_AGE_MIN * 60:
            continue
        d = s.get("details") or {}
        if (d.get("type") or "").lower() not in config.RED_GATE_TYPES:
            continue
        if d.get("area_only") and (d.get("uncertainty_km") or 0) > config.RED_GATE_AREA_MAX_UNC_KM:
            continue
        # Obiekt zgubiony z mapy (decyzja usera 28.12.2026): 28.12 17:52 UTC czerwony w lubelskim dała
        # „rakieta” z jednego meldunku, której NEPTUN już nie pokazywał; 05.12 03:51 i 03:53 to samo
        # 11–13 min po zniknięciu. Wyjątek jak przy wygaszaniu punktów (lost_weight): zgubiony
        # ≤ NEPTUN_LOST_EXEMPT_KM od granicy zostaje — NEPTUN gubi obiekty wlatujące nad Polskę
        # (27.12 06:54 dron 12,5 km). Przeliczenie 28.11–28.12: znikają tylko te trzy czerwone.
        if lost is not None and d.get("track_id"):
            try:
                zgub = lost(d["track_id"])
            except Exception as exc:              # noqa: BLE001
                log.debug("zgubiony obiekt %s: %s", d.get("track_id"), exc)
                zgub = None
            if zgub and (zgub[1] is None or zgub[1] > config.NEPTUN_LOST_EXEMPT_KM):
                continue
        # V3 (decyzja usera 18.10.2026): punkt „na cel” — kurs DOMNIEMANY przy pozycji
        # rejonowej — wyznacza źródło z celu i kursu (ok. 40 km przed celem), nie jest
        # obserwacją. 18.10 09:20 taki punkt „kursem na Kulików” (cel w Ukrainie) dał
        # czerwony w lubelskim. Przeliczenie 2.08–18.10: znikają 4 z 19 czerwonych,
        # wszystkie bez obiektu z pewnym kursem bliżej niż 57 km i bez RCB powyżej
        # 1. stopnia; 28.09 (dron 2,5 km od granicy) bez opóźnienia.
        eta, km = d.get("eta_border_min"), d.get("dist_km")
        # Wyjątek (decyzja usera 26.12.2026): taki punkt najwyżej 15 km od regionu to już nie odległe
        # przypuszczenie, tylko obiekt przy granicy — przy dronach ~480 km/h czekanie na pozycję punktową
        # zabierało cały czas na reakcję. Dalej od granicy V3 bez zmian. Czas dolotu liczy się z tego samego
        # domniemanego kursu, więc wariant „≤ 5 min” (v3_eta) działa tylko w trybie cienia.
        przy_granicy = ((km is not None and km <= config.RED_GATE_V3_BLISKO_KM)
                        or (v3_eta and eta is not None and eta <= config.RED_GATE_V3_BLISKO_ETA_MIN))
        if (d.get("position_approximate") and "presumptive" in (d.get("course"), d.get("heading_source"))
                and not przy_granicy):
            continue
        # B' (decyzja usera 1.11.2026): słaby meldunek o dronie bez kursu nie budzi syreną.
        # Od 18.12.2026 także z kursem DOMNIEMANYM (wyliczonym z celu, nie z meldunku):
        # 18.12 10:53 i 10.10 00:25 PL czerwony otworzył 1 meldunek o średniej wiarygodności,
        # 36–48 km od granicy, z ruchem od Polski. Pozycja do 30 km albo wysoka wiarygodność
        # z ≥2 zgłoszeniami nadal daje klucz (28.09: dron 18,5 km → 2,5 km od granicy).
        if ((d.get("course") == "unknown" or "presumptive" in (d.get("course"), d.get("heading_source")))
                and (d.get("type") or "").lower() in config.RED_GATE_BEZ_KURSU_TYPES
                and not (d.get("confidence") == "high"
                         and (d.get("source_count") or 0) >= config.RED_GATE_BEZ_KURSU_MIN_ZGLOSZEN)
                and not (km is not None and km <= config.RED_GATE_BEZ_KURSU_KM)):
            continue
        # Rakieta bez kursu ze słabego meldunku (decyzja usera 28.12.2026): bez wysokiej wiarygodności
        # i z najwyżej RED_GATE_RAKIETA_SLABA_MAX_ZGLOSZEN zgłoszeniami dalej niż 30 km — bez klucza.
        if ((d.get("course") == "unknown" or "presumptive" in (d.get("course"), d.get("heading_source")))
                and (d.get("type") or "").lower() in config.RED_GATE_RAKIETY_TYPES
                and d.get("confidence") != "high"
                and (d.get("source_count") or 0) <= config.RED_GATE_RAKIETA_SLABA_MAX_ZGLOSZEN
                and not (km is not None and km <= config.RED_GATE_BEZ_KURSU_KM)):
            continue
        # „Pierwsza linia” dla rakiet (decyzja usera 20.11.2026, config.RED_GATE_RAKIETY_*)
        if not rakieta_pierwsza_linia(s):
            continue
        # Punkt katalogowy miejscowości > 50 km (decyzja usera 24.11.2026, „Kowel”)
        if katalog_blokuje(s):
            continue
        if eta is not None and eta <= config.RED_GATE_ETA_MIN:
            return {"powod": "eta", "opis": f"obiekt {int(eta)} min od granicy", "eta_min": eta, "km": km,
                    **_wpis_klucza(s)}
        if km is not None and km <= config.RED_GATE_KM:
            return {"powod": "blisko", "opis": f"obiekt {round(km)} km od granicy", "eta_min": eta, "km": km,
                    **_wpis_klucza(s)}
    return None


def _cien_v3_eta(voiv: str, st: dict, ref: datetime | None) -> None:
    """Tryb cienia (decyzja usera 26.12.2026): czy wariant „punkt na cel ≤ 5 min od granicy” dałby
    czerwony tam, gdzie wdrożona reguła (sama odległość ≤ 15 km) go nie daje. Tylko zapis, bez skutków.
    Przegląd i decyzja ok. 09.01.2027."""
    try:
        k = red_key(st["signals"], ref, v3_eta=True, lost=lost_provider if ref is None else None)
        if not k:
            return
        teraz = ref or datetime.now(timezone.utc)
        stealth.record("czerwony_v3_eta", f"{voiv}:{k.get('track_id') or k.get('sygnal_id')}", {
            "woj": voiv, "pkt": round1(st.get("own_score") or 0), "eta_min": k.get("eta_min"),
            "km": k.get("km"), **k}, ts=teraz)
    except Exception as exc:                      # noqa: BLE001 — cień nie może psuć oceny
        log.warning("cień v3_eta: %s", exc)


def _wpis_klucza(s: dict) -> dict:
    """Który wpis dał klucz czerwonego — do dziennika decyzji (audyt 9.12.2026: przyczynę
    czerwonego trzeba było odtwarzać z reguły, bo dziennik zapisywał tylko skład punktów)."""
    d = s.get("details") or {}
    out = {"sygnal_id": s.get("id"), "sygnal_ts": s.get("ts"), "zrodlo": s.get("source")}
    for k_src, k_out in (("rso_id", "rso_id"), ("track_id", "track_id"), ("type", "typ")):
        if d.get(k_src) not in (None, ""):
            out[k_out] = d.get(k_src)
    return {k: v for k, v in out.items() if v not in (None, "")}


def compute_state(signals: list[dict] | None = None, ref: datetime | None = None) -> dict:
    """Stan fuzji: per województwo suma punktów + lista sygnałów składowych.

    `level` (z wyniku łącznego) jest do wyświetlania, `own_level` (bez
    przeniesień) — do powiadomień. `signals`/`ref` służą odtwarzaniu przeszłej
    chwili w testach; na żywo oba zostają puste.
    """
    live = signals is None and ref is None     # podtrzymanie poziomu tylko na żywo
    if signals is None:
        signals = db.signals_since(config.FUSION_WINDOW_MIN)
    if getattr(db, "_conn", None) is not None:
        # Odwołania RCB z dłuższego okresu: gaszą też artykuły, które opisują
        # odwołany alarm godzinami później.
        try:
            seen = {s.get("id") for s in signals}
            signals = signals + [s for s in db.events_since(
                config.RSO_CLEAR_MEDIA_ECHO_MIN + config.FUSION_WINDOW_MIN, ("rso_clear",))
                if s.get("id") not in seen]
        except Exception as e:
            log.warning("odwołania RSO spoza okna: %s", e)
        # Alarmy obwodów UA trwające dłużej niż okno fuzji (wariant B2).
        try:
            seen = {s.get("id") for s in signals}
            signals = signals + [s for s in active_ua_alerts(db.events_since(
                config.UA_ALERT_MAX_MIN + config.FUSION_WINDOW_MIN,
                ("ua_alert_border", "ua_alert_end")), ref) if s.get("id") not in seen]
        except Exception as e:
            log.warning("trwające alarmy obwodów spoza okna: %s", e)
    # limit klasy źródła + wygaszanie wiekiem — wspólne z rekonstrukcją historii
    # obiekty zgubione z feedu NEPTUN-a gasną szybciej — tylko na żywo, bo tylko
    # wtedy wiadomo, kiedy zniknęły (historię liczy aplikacja z migawek)
    # Alerty RCB/RSO z ostatnich godzin — do rozpoznania artykułów o alercie.
    oficjalne_wczesniej = None
    if getattr(db, "_conn", None) is not None and signals is not None:
        try:
            oficjalne_wczesniej = db.events_since(
                config.RCB_MEDIA_ECHO_MIN + config.FUSION_WINDOW_MIN, ("rso_alert", "rcb_alert"))
        except Exception as e:
            log.warning("alerty RCB spoza okna (media): %s", e)
    per_voiv = apply_spillover(accumulate(signals, ref, lost_provider if live else None,
                                          oficjalne_wczesniej), ref)
    levels = _levels()
    now = time.time()
    bez = bez_zapasu(signals)
    czysty = (apply_spillover(accumulate(bez, ref, lost_provider if live else None,
                                         oficjalne_wczesniej), ref) if bez is not None else None)
    for voiv, st in per_voiv.items():
        # Kolor mapy podniesiony WYŁĄCZNIE przez sąsiadów (telefon w tym
        # województwie nie dzwoni) — aplikacja rysuje go inaczej niż własny alarm,
        # żeby żółte świętokrzyskie z samych przeniesień nie wyglądało jak alarm.
        st["alert_level"] = alert_level(st["own_score"], st["score"], levels.get(voiv, "none"))
        # Czerwony tylko z kluczem: oficjalne wezwanie do schronienia albo bliski obiekt.
        klucz = (red_key(st["signals"], ref, lost=lost_provider if live else None)
                 if "high" in (st["level"], st["alert_level"]) else None)
        if klucz and czysty is not None:
            c = czysty[voiv]
            if st["level"] == "high" and c["level"] != "high":
                st["level"] = "elevated"
            if (st["alert_level"] == "high"
                    and alert_level(c["own_score"], c["score"], levels.get(voiv, "none")) != "high"):
                st["alert_level"] = "elevated"
            if "high" not in (st["level"], st["alert_level"]):
                klucz = None
        if live and klucz is None and "high" in (st["level"], st["alert_level"]):
            _cien_v3_eta(voiv, st, ref)
        st["red_key"] = klucz
        if not klucz:
            if st["level"] == "high":
                st["level"] = "elevated"
            if st["alert_level"] == "high":
                st["alert_level"] = "elevated"
        if live:
            clear_at = _last_clear_ts([s for s in signals
                                       if s.get("voivodeship") == voiv or _clear_krajowe(s)])
            surowy = st["level"]
            st["alert_level"] = hold_level(f"alert:{voiv}", st["alert_level"], now, clear_at)
            st["level"] = hold_level(f"map:{voiv}", st["level"], now, clear_at)
            if _ORDER.index(st["alert_level"]) > _ORDER.index(st["level"]):
                st["level"] = st["alert_level"]
            # 11.10.2026: karta mówiła „PODWYŻSZONA UWAGA” przy 1,7 pkt bez słowa
            # wyjaśnienia. Gdy poziom trzyma podtrzymanie, a nie punkty — mówimy
            # wprost, do kiedy (aplikacja pisze to w karcie i baner).
            if _ORDER.index(st["level"]) > _ORDER.index(surowy):
                q = max(_qualified_at.get((f"{k}:{voiv}", st["level"]), 0) for k in ("map", "alert"))
                if q:
                    st["podtrzymanie"] = {
                        "poziom": st["level"],
                        "do": datetime.fromtimestamp(q + config.LEVEL_HOLD_MIN * 60,
                                                     timezone.utc).isoformat(timespec="seconds")}
        st["spill_raised"] = _ORDER.index(st["level"]) > _ORDER.index(st["alert_level"])

    # Alert RCB bez odwołania — dopisywany PO całej punktacji i po ustaleniu
    # poziomów, żeby nie mógł na nie wpłynąć. Zero punktów: Strażnik punktuje to,
    # co widzi, a tutaj tylko przypomina, że oficjalny alert nadal obowiązuje.
    if getattr(db, "_conn", None) is not None:
        try:
            zdarzenia_rcb = db.events_since(
                config.RCB_NIEODWOLANY_MAX_MIN,
                ("rso_alert", "rcb_alert", "rso_clear"))
            trwajace = rcb_nieodwolane(zdarzenia_rcb, ref)
            # wygasły bez odwołania (21.10.2026) — przez godzinę po końcu ważności
            for voiv, info in rcb_wygasle(zdarzenia_rcb, ref).items():
                st = per_voiv.get(voiv)
                if st is None:
                    continue
                st["signals"].append({
                    "source": "rcb", "event_type": "rcb_wygasl", "voivodeship": voiv,
                    "ts": info["koniec"].isoformat(timespec="seconds"),
                    "points": 0.0, "counted_points": 0.0, "weight": 0.0,
                    "title": "Alert RCB wygasł bez odwołania",
                    "details": {"od": info["od"].isoformat(timespec="seconds"),
                                "koniec": info["koniec"].isoformat(timespec="seconds"),
                                "informacyjny": True},
                })
            for voiv, info in trwajace.items():
                st = per_voiv.get(voiv)
                if st is None:
                    continue
                st["rcb_nieodwolany"] = {"od": info["od"].isoformat(timespec="seconds"),
                                         "minut": info["minut"]}
                st["signals"].append({
                    "source": "rcb", "event_type": "rcb_bez_odwolania", "voivodeship": voiv,
                    "ts": info["od"].isoformat(timespec="seconds"),
                    "points": 0.0, "counted_points": 0.0, "weight": 0.0,
                    "title": "Alert RCB nie został jeszcze odwołany",
                    "details": {"od": info["od"].isoformat(timespec="seconds"),
                                "minut": info["minut"], "informacyjny": True},
                })
        except Exception as e:
            log.warning("nieodwołane alerty RCB: %s", e)

    return {
        "ts": (ref or datetime.now(timezone.utc)).isoformat(timespec="seconds"),
        "window_min": config.FUSION_WINDOW_MIN,
        "thresholds": {"elevated": config.THRESHOLD_ELEVATED, "high": config.THRESHOLD_HIGH},
        "voivodeships": per_voiv,
    }


async def ingest(source: str, event_type: str, voivodeship: str | None, points: float,
                 title: str, details: dict, dedup_key: str):
    """Dodaje sygnał (z deduplikacją) i odpala reewaluację progów."""
    is_new = db.add_signal(source, event_type, voivodeship, points, title, details, dedup_key)
    if is_new:
        await reevaluate()
    return is_new


def _dane_ponowienia(st: dict) -> tuple[list[dict], tuple]:
    """Obiekty, które same dałyby klucz czerwonego, i bieżący alert RCB."""
    teraz = datetime.now(timezone.utc)
    obiekty, najnowszy = [], None
    for s in st.get("signals") or []:
        if s.get("event_type") in ("rso_alert", "rcb_alert") and s.get("counted_points", 1) is not None:
            if najnowszy is None or (s.get("ts") or "") > (najnowszy.get("ts") or ""):
                najnowszy = s
        if s.get("source") == "neptun" and s.get("event_type") != "neptun_wave" and red_key([s], teraz, lost=lost_provider):
            d = s.get("details") or {}
            lat, lon = d.get("lat"), d.get("lon")
            obiekty.append({"tor": d.get("track_id"), "km": d.get("dist_km"), "rejon": bool(d.get("position_approximate")),
                            "jakosc": d.get("confidence"), "zgloszenia": d.get("source_count"),
                            "wsp": (lat, lon) if lat is not None and lon is not None else None})
    rcb = (0, None, False)
    if najnowszy:
        opozn = (najnowszy.get("details") or {}).get("opoznienie_min")
        spozniony = isinstance(opozn, (int, float)) and opozn > config.RED_PONOWIENIE_RCB_SPOZNIONY_MIN
        rcb = (rcb_level_of(najnowszy), najnowszy.get("id"), spozniony)
    return obiekty, rcb


def _sprawdz_ponowienie(voiv: str, st: dict) -> None:
    if not (config.RED_PONOWIENIE_WLACZONE and on_level_change):
        return
    obiekty, rcb = _dane_ponowienia(st)
    powod = ponowienie.krok(voiv, obiekty, rcb, datetime.now(timezone.utc))
    if not powod:
        return
    from . import alert_log
    log.warning("woj. %s: ponowienie czerwonego: %s", voiv, powod)
    log_id = alert_log.record_transition(voiv, "high", "high", st, "pending")
    asyncio.create_task(on_level_change(voiv, "high", st["score"], st["signals"],
                                        log_id=log_id, ponowienie=powod))


async def reevaluate():
    """Sprawdź przekroczenia progów (rising edge).

    Wołane po nowym sygnale ORAZ okresowo z `main.level_loop`, bo wynik spada
    z wiekiem sam, bez żadnego nowego sygnału.
    """
    state = compute_state()
    levels = _levels()
    for voiv, st in state["voivodeships"].items():
        old_level = levels.get(voiv, "none")
        # Zapamiętany poziom to poziom POWIADOMIEŃ (alert_level), nie kolor mapy —
        # z compute_state, razem z podtrzymaniem (hold_level), a nie liczony od nowa.
        new_level = st["alert_level"]
        if new_level == old_level:
            if st["level"] != new_level and _ORDER.index(st["level"]) > _ORDER.index(new_level):
                log.debug("woj. %s: na mapie %s (%s pkt, własne %s) — bez powiadomienia",
                          voiv, st["level"], st["score"], st["own_score"])
            if new_level == "high":
                _sprawdz_ponowienie(voiv, st)
            continue
        if new_level != "high":
            ponowienie.zakoncz(voiv)
        rising = _ORDER.index(new_level) > _ORDER.index(old_level)
        levels[voiv] = new_level
        try:
            db.save_level(voiv, new_level)
        except Exception as e:
            log.warning("zapis poziomu %s: %s", voiv, e)
        from . import alert_log
        if not (rising and on_level_change):
            alert_log.record_transition(voiv, old_level, new_level, st,
                                        "falling" if not rising else "no_channel")
            continue
        # Powrót na ten sam poziom krótko po powiadomieniu to zwykle to samo
        # zdarzenie po chwilowym spadku — aktualizujemy mapę, telefon milczy.
        # Nowy alert RCB/RSO albo nowy obiekt NEPTUN przełamuje tę ciszę.
        try:
            last = db.last_notif(voiv, new_level)
        except Exception:
            last = None
        if last:
            age_min = (datetime.now(timezone.utc)
                       - datetime.fromisoformat(last)).total_seconds() / 60
            if (age_min < config.ALERT_REPEAT_QUIET_MIN
                    and not _fresh_strong_signal(st["signals"], last)):
                log.info("woj. %s: ponownie %s po %.0f min bez nowego mocnego źródła — "
                         "bez powiadomienia", voiv, new_level, age_min)
                alert_log.record_transition(voiv, old_level, new_level, st, "quiet_repeat")
                continue
        if new_level == "high":
            ponowienie.rozpocznij(voiv, *_dane_ponowienia(st), datetime.now(timezone.utc))
        log_id = alert_log.record_transition(voiv, old_level, new_level, st, "pending")
        asyncio.create_task(on_level_change(voiv, new_level, st["score"], st["signals"],
                                            log_id=log_id))
    if on_state_change:
        asyncio.create_task(on_state_change())
    if on_reevaluated:
        try:
            on_reevaluated()
        except Exception as e:                     # noqa: BLE001
            log.warning("po reewaluacji (powiaty): %s", e)


def breakdown_text(signals: list[dict]) -> str:
    """Czytelne rozbicie punktacji do powiadomienia."""
    parts = []
    for s in signals:
        points = s.get("counted_points", s["points"])
        note = " — powtórzenie oficjalnego alertu" if s.get("duplicate_of_official") else ""
        if s.get("retrospective"):
            note = " — materiał historyczny/następstwa, bez punktów"
        parts.append(f"• [{s['source']}] {s['title']} (+{points} pkt{note})")
    return "\n".join(parts[:8])
