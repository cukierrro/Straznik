"""Warstwa 1 — Neptun (neptun.in.ua): WebSocket real-time + REST fallback.

Protokół WS: koperty {type, ts, data}, type ∈ snapshot|upsert|remove|heartbeat|alerts.
Warunek API: widoczna atrybucja "Dane: NEPTUN" w UI (jest w frontendzie).

Neptun to agregator crowdsourcingowy/OSINT — nie wojskowy radar. Zawsze
przekazujemy dalej confidenceLevel i uncertaintyKm, niczego nie "uściślamy".
"""
import asyncio
import json
import logging
import math
import random
import sys
import time
from datetime import datetime, timezone

import httpx
import websockets

from .. import by_entry_shadow, cien_odrzutowy, config, db, fusion, geo, stealth, weryfikator
from ..neptun_archive import source_metadata

log = logging.getLogger("neptun")

# Nazwy źródłowe bywają ukraińskie/rosyjskie (np. „БпЛА”). Tytuł sygnału jest
# informacją dla polskiego użytkownika, więc opieramy go na stabilnym polu `type`.
THREAT_LABELS_PL = {
    "uav": "Dron / BpSP", "shahed": "Dron Shahed",
    "fpv": "Dron FPV (lokalny)", "missile": "Rakieta manewrująca",
    "cruise": "Rakieta manewrująca", "ballistic": "Rakieta balistyczna",
    "kab": "Kierowana bomba lotnicza (KAB)", "mig31k": "MiG-31K (nosiciel)",
    "recon": "Dron rozpoznawczy",
}


def threat_label_pl(threat_type: str) -> str:
    return THREAT_LABELS_PL.get((threat_type or "").lower(), "Obiekt powietrzny")

# stan: aktywne tracki wg id (dla frontendu i CLI)
tracks: dict[str, dict] = {}
# Obiekty, które zniknęły z feedu (11.10.2026): track_id -> (chwila zniknięcia,
# ostatnia odległość od granicy). Fuzja na żywo gasi ich punkty szybciej —
# fusion.lost_weight. Po restarcie pusto, więc stare sygnały liczą się jak dotąd.
_zgubione: dict[str, tuple[float, float | None]] = {}
_ZGUBIONE_TTL_S = (config.FUSION_WINDOW_MIN + 10) * 60
# Ślady „ostatni meldunek” dla mapy: track_id -> (chwila zniknięcia, dane ikony). Patrz config.SLAD_KM.
_slady: dict[str, tuple[float, dict]] = {}
status = {"connected": False, "mode": "ws", "last_msg": None, "error": None,
          # ostatnie potwierdzenie z REST, że cisza na gnieździe to brak zdarzeń, nie awaria
          "last_alive": None, "silence_probe": None,
          # D8: rekordy pominięte, bo rzuciły wyjątkiem (np. tekst zamiast liczby)
          "bad_records": 0, "last_bad": None,
          # 17.11.2026: ostatnie udane odczyty REST, gdy gniazdo leży
          "rest_threats_at": None, "rest_alerts_at": None,
          # ostatnia odebrana lista alarmów UA (gniazdo albo REST) — dla app/zapas_alarmy.py
          "alerts_at": None}


def _rest_fresh(key: str, now: float | None = None) -> bool:
    at = status.get(key)
    return bool(at) and (now or time.time()) - at < config.NEPTUN_REST_FRESH_S


def threats_live(now: float | None = None) -> bool:
    """Zagrożenia płyną: gniazdo połączone albo świeży odczyt REST w trybie zapasowym."""
    return bool(status.get("connected")) or _rest_fresh("rest_threats_at", now)


def alerts_live(now: float | None = None) -> bool:
    """Lista alarmów UA jest aktualna: gniazdo albo świeży odczyt /api/v1/alerts."""
    return bool(status.get("connected")) or _rest_fresh("rest_alerts_at", now)

# aktywne oficjalne alarmy powietrzne w obwodach UA (z ramek "alerts")
alert_oblasts: set[str] = set()
# Epizody alarmów obwodów (wariant B2): obwód → {"episode": ISO początku}. Koniec
# zapisujemy, gdy obwód zniknie z listy na UA_ALERT_END_GRACE_S przy działającym
# połączeniu — chwilowy brak po zerwaniu połączenia nie może zgasić alarmu.
_episodes: dict[str, dict] = {}
_absent_since: dict[str, float] = {}


_ALERT_LEVELS_OFF = {"none", "green", "off", "clear", "no", "false"}


def _extract_oblast_names(data) -> set[str]:
    """Obwody z aktywnym alarmem powietrznym — z pól `oblasts` ORAZ `raions`.

    Samo `oblasts` nie dawało nic: NEPTUN trzyma tam wyłącznie obwody okupowane
    (Krym i Ługańsk mają alarm od 2022), więc od 02.08.2026 nie powstał ani jeden
    sygnał `ua_alert_border`. Alarmy zachodniej Ukrainy przychodzą w tej samej
    ramce jako `raions` — rejon z poziomem i powodem („Ракетна загроза”) — i
    niosą nazwę swojego obwodu w polu `oblast` (audyt 11.09.2026).
    """
    out = set()
    for field in ("oblasts", "raions"):
        for item in (data or {}).get(field) or []:
            if isinstance(item, str):
                out.add(item)
                continue
            if not isinstance(item, dict):
                continue
            if str(item.get("level") or "").lower() in _ALERT_LEVELS_OFF:
                continue
            # „oblast" pierwsze: dla rejonu chcemy nazwę OBWODU, nie rejonu
            for k in ("oblast", "name", "region", "title", "key"):
                if isinstance(item.get(k), str) and item[k]:
                    out.add(item[k])
                    break
    return out


def _alert_title(oblast: str, voiv: str, km: int) -> str:
    """Tytuł mówi PRAWDĘ o położeniu: „graniczy" tylko dla wspólnej granicy, w
    pozostałych przypadkach odległość. Wcześniej obwód rówieński i żytomierski
    ogłaszały się jako graniczące z Lubelskiem, czym nie są."""
    name = config.UA_OBLAST_PL.get(oblast, oblast)
    # Nazwa województwa zostaje w mianowniku, a odległość idzie po myślniku —
    # inaczej trzeba by odmieniać szesnaście nazw przez przypadki.
    where = "przy granicy" if km <= 0 else f"{km} km"
    return f"Alarm powietrzny w obwodzie {name} (woj. {voiv} — {where})"


def _active_alerts(data) -> dict[str, str | None]:
    """Obwody z `config.UA_ALERT_OBLASTS` z aktywnym alarmem → najwcześniejsze `since`.

    `since` to prawdziwy początek alarmu w rejonie (NEPTUN, ramka `alerts`); alarm
    obwodu trwa od najwcześniejszego z jego aktywnych rejonów."""
    out: dict[str, str | None] = {}
    for field in ("oblasts", "raions"):
        for item in (data or {}).get(field) or []:
            if isinstance(item, str):
                name, since = item, None
            elif isinstance(item, dict):
                if str(item.get("level") or "").lower() in _ALERT_LEVELS_OFF:
                    continue
                name = next((item[k] for k in ("oblast", "name", "region", "title", "key")
                             if isinstance(item.get(k), str) and item[k]), "")
                since = item.get("since") if isinstance(item.get("since"), str) else None
            else:
                continue
            for oblast in config.UA_ALERT_OBLASTS:
                if oblast in name:
                    prev = out.get(oblast)
                    out[oblast] = min(x for x in (prev, since) if x) if (prev or since) else None
    return out


def _iso(ts: float) -> str:
    return datetime.fromtimestamp(ts, timezone.utc).isoformat(timespec="seconds")


def _norm_since(since: str | None) -> str:
    """`since` z NEPTUN-a (…Z, mikrosekundy) → ISO UTC do sekundy, jak `ts` sygnałów."""
    try:
        t = datetime.fromisoformat(str(since).replace("Z", "+00:00"))
        return t.astimezone(timezone.utc).isoformat(timespec="seconds")
    except Exception:
        return _iso(time.time())


async def _alert_start(oblast: str, episode: str, zapas: float | None = None):
    """`zapas` (app/zapas_alarmy.py) = część zwykłych punktów dla alarmu ze źródła zapasowego;
    sygnał ma wtedy znacznik, po którym fuzja pilnuje, że nie dołoży się do czerwonego."""
    for voiv, km in config.UA_ALERT_OBLASTS[oblast].items():
        weight = config.ua_alert_weight(km)
        if weight <= 0:
            continue
        await fusion.ingest(
            # OSOBNA klasa źródła: w klasie „neptun" (limit 8,0) trzy obwody naraz
            # dawały 3,0 pkt i żółty alarm bez obiektu na mapie (audyt 11.09.2026).
            source="ua_alert", event_type="ua_alert_border", voivodeship=voiv,
            points=round(config.POINTS["ua_alert_border"] * weight * (1.0 if zapas is None else zapas), 2),
            title=("" if zapas is None else config.ZAPAS_PREFIKS) + _alert_title(oblast, voiv, km),
            details={"oblast": oblast, "distance_km": km, "episode": episode,
                     **({} if zapas is None else {"zapas": zapas})},
            # klucz epizodu: restart serwera w trakcie alarmu nie tworzy drugiego wpisu
            dedup_key=f"neptun_alert:{oblast}:{voiv}:{episode}",
        )


async def _alert_end(oblast: str, episode: str, ended_at: float):
    name = config.UA_OBLAST_PL.get(oblast, oblast)
    for voiv, km in config.UA_ALERT_OBLASTS[oblast].items():
        if config.ua_alert_weight(km) <= 0:
            continue
        await fusion.ingest(
            source="ua_alert", event_type="ua_alert_end", voivodeship=voiv, points=0.0,
            title=f"Koniec alarmu powietrznego w obwodzie {name} (woj. {voiv})",
            details={"oblast": oblast, "episode": episode, "ended_at": _iso(ended_at)},
            dedup_key=f"neptun_alert_end:{oblast}:{voiv}:{episode}",
        )


async def _finish_ended(now: float | None = None):
    """Zamyka epizody, których obwód zniknął z listy na dłużej niż UA_ALERT_END_GRACE_S.
    Tylko przy aktualnej liście (gniazdo albo świeży REST): bez niej nie wiemy,
    czy alarm się skończył."""
    now = now or time.time()
    if not alerts_live(now):
        return
    for oblast, gone_at in list(_absent_since.items()):
        if now - gone_at < config.UA_ALERT_END_GRACE_S:
            continue
        _absent_since.pop(oblast, None)
        ep = _episodes.pop(oblast, None)
        if ep:
            log.info("koniec alarmu w obwodzie %s (od %s)", oblast, ep["episode"])
            await _alert_end(oblast, ep["episode"], gone_at)


async def _handle_alerts(data, now: float | None = None):
    """Pełna lista aktywnych alarmów z NEPTUN-a ⇒ początki i końce epizodów.

    Alarm w obwodzie po ukraińskiej stronie daje punkty polskim województwom, tym
    mniejsze, im dalej leży obwód; wiek liczy się od `since`, a koniec alarmu
    od razu gasi punkty (fusion.ua_alert_factor)."""
    global alert_oblasts
    now = now or time.time()
    status["alerts_at"] = now
    active = _active_alerts(data)
    for oblast, since in active.items():
        _absent_since.pop(oblast, None)
        if oblast not in _episodes:
            episode = _norm_since(since)
            _episodes[oblast] = {"episode": episode}
            await _alert_start(oblast, episode)
    for oblast in _episodes:
        if oblast not in active:
            _absent_since.setdefault(oblast, now)
    alert_oblasts = set(active)
    _set_alert_areas(data)
    await _finish_ended(now)


# Wszystkie aktywne alarmy z ramki `alerts` (cała Ukraina, rejony i obwody) — tylko
# do podświetlenia na mapie, BEZ punktów (decyzja usera 15.09.2026). Punktowane są
# nadal wyłącznie obwody z config.UA_ALERT_OBLASTS przez _active_alerts.
alert_areas: list[dict] = []


def _set_alert_areas(data) -> None:
    global alert_areas
    out = []
    for field, kind in (("raions", "raion"), ("oblasts", "oblast")):
        for item in (data or {}).get(field) or []:
            if not isinstance(item, dict):
                continue
            level = str(item.get("level") or "").lower()
            if level in _ALERT_LEVELS_OFF:
                continue
            reasons = item.get("reasons") if isinstance(item.get("reasons"), list) else []
            out.append({"w": kind, "k": str(item.get("key") or "")[:60],
                        "n": str(item.get("name") or "")[:80], "o": str(item.get("oblast") or "")[:60],
                        "l": level[:10], "s": item.get("since") if isinstance(item.get("since"), str) else None,
                        "r": str(reasons[0])[:80] if reasons else ""})
    alert_areas = out


def restore_episodes(now: datetime | None = None):
    """Po restarcie: otwarte epizody z bazy (start bez końca, młodsze niż UA_ALERT_MAX_MIN).
    Pierwsza ramka `alerts` po połączeniu (NEPTUN wysyła ją od razu) potwierdzi,
    które trwają; pozostałe zamknie _finish_ended po okresie łaski."""
    rows = db.events_since(config.UA_ALERT_MAX_MIN, ("ua_alert_border", "ua_alert_end"))
    ended = {((s.get("details") or {}).get("oblast"), (s.get("details") or {}).get("episode"))
             for s in rows if s.get("event_type") == "ua_alert_end"}
    for s in sorted(rows, key=lambda x: x.get("ts", "")):
        d = s.get("details") or {}
        if (s.get("event_type") == "ua_alert_border" and d.get("episode")
                and d.get("oblast") in config.UA_ALERT_OBLASTS
                and (d["oblast"], d["episode"]) not in ended):
            _episodes[d["oblast"]] = {"episode": d["episode"], **({"zapas": True} if d.get("zapas") else {})}
    if _episodes:
        log.info("otwarte epizody alarmów obwodów po restarcie: %s", _episodes)


async def _end_loop():
    while True:
        await asyncio.sleep(30)
        try:
            await _finish_ended()
        except Exception as e:
            log.warning("koniec alarmów obwodów: %s", e)


# Ostatnia znana pozycja tracka — do wyliczenia kursu, gdy NEPTUN go nie podaje.
_last_pos: dict[str, tuple[float, float]] = {}
_MIN_MOVE_KM = 2.0   # mniejsze przesunięcia to szum pozycji (±km niepewności)


def prog_ruchu_km(t: dict) -> float:
    """Od jakiego przesunięcia kotwicy liczymy kurs z ruchu (decyzja usera 20.11.2026).

    Przesunięcie mniejsze niż niepewność meldunku to szum pozycji. 20.11 rakieta
    pod Lwowem przez godzinę skakała o 2,6–3,4 km przy ±4 km i co kilka minut
    dostawała „kurs z ruchu na Polskę” (pełne punkty, czas dolotu 0–1 min).
    Przeliczenie 21.10–20.11 (migawki): 0 zmian powiadomień. Kotwica przesuwa się
    dopiero po takim ruchu, więc lecący obiekt i tak dostaje kurs po kilku minutach.
    """
    try:
        niep = float(t.get("uncertaintyKm") or 0)
    except (TypeError, ValueError):
        niep = 0.0
    return max(_MIN_MOVE_KM, niep)
# ostatni kurs z ruchu: kolejne małe kroki (< 2 km) nie kasują go od razu
_last_est: dict[str, tuple[float, float]] = {}
_EST_KEEP_S = 600
# Krótka historia pozycji dla mapy (opcja „trasy obiektów”). Aplikacja zbierała
# ślad dopiero od otwarcia, więc przez pierwsze minuty nie było czego rysować.
# Nie trafia do migawek historii — tylko do stanu na żywo.
_trail: dict[str, list] = {}
TRAIL_MIN_KM, TRAIL_MAX_PTS, TRAIL_MAX_AGE_S = 0.7, 20, 45 * 60


def _pozycja_wstawiona(t: dict) -> bool:
    """Pozycja, której nikt nie zaobserwował: „курсом на X” (NEPTUN stawia punkt
    kilka km przed X i kieruje go na X) albo pozycja przybliżona w źródle.

    28.10.2026: przeskok z takiego punktu do potwierdzenia „w X” dawał „kurs
    z ruchu” równy dokładnie kursowi domniemanemu (Opisznia 229° → 229°)."""
    if t.get("destination") is True or t.get("areaOnly") is True:
        return True
    info = t.get("straznik_position") or _position_info(t)
    return info.get("reason") == "source_approx"


def _movement_heading(t: dict) -> float | None:
    """Kurs z przesunięcia względem poprzedniej obserwacji tego samego obiektu
    (kotwica po ruchu ≥ 2 km, pamięć 10 min). Liczony zawsze, także gdy NEPTUN
    podaje własny kurs — alarm ETA potrzebuje kursu z ruchu (audyt G3).
    Pozycja wstawiona nie jest ruchem: ani kotwicą, ani końcem odcinka."""
    tid, lat, lon = t.get("id"), t.get("lat"), t.get("lon")
    prev = _last_pos.get(tid)
    if prev and not _pozycja_wstawiona(t) \
            and geo.haversine_km(prev[0], prev[1], lat, lon) >= prog_ruchu_km(t):
        est = geo.bearing_deg(prev[0], prev[1], lat, lon)
        _last_est[tid] = (est, time.time())
        t["heading_movement"] = round(est, 1)
        return est
    kept = _last_est.get(tid)
    if kept and time.time() - kept[1] <= _EST_KEEP_S:
        t["heading_movement"] = round(kept[0], 1)
        return kept[0]
    return None


def _heading_of(t: dict) -> float | None:
    """Kurs z danych, a gdy go brak — wyliczony z przesunięcia względem
    poprzedniej obserwacji tego samego obiektu. NEPTUN często nie podaje
    `heading` (tak przepadła rakieta 130 km od granicy), a kierunek lotu da się
    odtworzyć z kolejnych pozycji — to samo robi UI, rysując ślad."""
    h = t.get("heading")
    moved = _movement_heading(t)
    if h is not None:
        return h
    if moved is not None:
        t["heading_estimated"] = round(moved, 1)
        return moved
    return None


def heading_source(t: dict) -> str:
    """Skąd jest kurs: presumptive (NEPTUN „kursem na X”, pole presumptiveCourse),
    reported (kurs podany przez źródło), measured (z ruchu), unknown.

    Audyt G3: kurs domniemany różnił się od faktycznego ruchu o medianę 90°, a mimo
    to uruchamiał alarm ETA. Punkty liczymy po staremu; alarm ETA tylko bez
    domniemania albo przy kursie z ruchu."""
    if t.get("heading") is not None:
        return "presumptive" if t.get("presumptiveCourse") is True else "reported"
    return "measured" if t.get("heading_estimated") is not None else "unknown"


# Audyt G2 (punkty katalogowe miejscowości) — tryb cienia WYŁĄCZONY 22.09.2026:
# 2000 wpisów w 8 dni, najbliższy 180 km od PL (tracki przy granicy mają pozycje
# rejonowe, wykluczane wcześniej). Po kilku godzinach pracy słownik dochodził do
# 5000 kluczy i przy KAŻDEJ aktualizacji tracka sortował je wszystkie — zacięcia
# pętli po 3–7 s co ~70 s, rosnące z czasem działania procesu. Dane zostają
# w obserwacje.db (kind `catalog_point_shadow`).


def domniemany_za_daleko(t: dict, a: dict) -> bool:
    """Kurs domniemany dalej niż NEPTUN_PRESUMPTIVE_MAX_KM od granicy — bez punktów."""
    return ((t.get("heading_source") or heading_source(t)) == "presumptive"
            and (a.get("dist_km") or 0) > config.NEPTUN_PRESUMPTIVE_MAX_KM)


def is_jet(t: dict) -> bool:
    """Dron odrzutowy (Geran-3 / Shahed-238) rozpoznany z opisu NEPTUN-a (audyt G6)."""
    text = f"{t.get('title') or ''} {t.get('explanationShort') or ''}".lower()
    return any(m in text for m in config.NEPTUN_JET_MARKERS)


def _position_info(t: dict) -> dict:
    """Konserwatywna ocena precyzji bez nadpisywania pól NEPTUN-a.

    `confirmed` może potwierdzać sam meldunek, nie pomiar współrzędnych. Dlatego
    znany punkt katalogowy miejscowości klasyfikujemy osobno jako rejonowy.
    """
    quality = (t.get("positionQuality")
               or ((t.get("source_metadata") or {}).get("source_fields") or {})
               .get("positionQuality"))
    if str(quality or "").lower() == "approx" or t.get("areaOnly") is True:
        return {"quality": "approx", "reason": "source_approx"}
    lat, lon = t.get("lat"), t.get("lon")
    if isinstance(lat, (int, float)) and isinstance(lon, (int, float)):
        for anchor in config.NEPTUN_LOCALITY_ANCHORS:
            if geo.haversine_km(lat, lon, anchor["lat"], anchor["lon"]) \
                    <= config.NEPTUN_LOCALITY_ANCHOR_TOLERANCE_KM:
                return {"quality": "approx", "reason": "locality_center",
                        "locality": anchor["name"]}
    return {"quality": "point", "reason": "source_point"}


def homonim_miasta(t: dict) -> dict | None:
    """Nazwa ważnego miasta przy punkcie, który leży daleko od tego miasta.

    10.12.2026: komunikat „на Рівне” (miasto obwodowe) NEPTUN postawił we wsi
    Рівне pod Lubomlem, 12 km od granicy, a 20.11 „Радехів” trafił do wsi
    w obwodzie wołyńskim, 15 km od granicy. Taki punkt nie mówi, gdzie jest
    obiekt — tylko że źródło wymieniło miasto, które leży 150–200 km dalej."""
    if not config.NEPTUN_HOMONIMY_WLACZONE:
        return None
    nazwa = t.get("locality")
    miasto = config.NEPTUN_MIASTA_HOMONIMY.get(nazwa) if isinstance(nazwa, str) else None
    lat, lon = t.get("lat"), t.get("lon")
    if not miasto or not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)):
        return None
    km = geo.haversine_km(lat, lon, miasto[0], miasto[1])
    if km <= config.NEPTUN_HOMONIM_KM:
        return None
    return {"nazwa": nazwa, "km_od_miasta": round(km, 1)}


def _is_approx_position(t: dict) -> bool:
    """Pozycja rejonowa jawna w źródle albo rozpoznana lokalnie."""
    derived = t.get("straznik_position")
    return (derived or _position_info(t)).get("quality") == "approx"


def _position_factor(t: dict) -> float:
    info = t.get("straznik_position") or _position_info(t)
    return config.NEPTUN_POSITION_MULT.get(info.get("reason", "point"), 1.0)


def _physical_key(t: dict) -> str:
    """Nie traktuj nowego ID w tym samym rejonowym punkcie jak nowego obiektu."""
    if _is_approx_position(t) and t.get("lat") is not None and t.get("lon") is not None:
        return (f"area:{(t.get('type') or 'unknown').lower()}:"
                f"{float(t['lat']):.3f}:{float(t['lon']):.3f}")
    return f"track:{t.get('id')}"


def _area_distance_label(km: float) -> str:
    if km < 10:
        return "mniej niż 10 km"
    return f"około {int(round(km / 10.0) * 10)} km"


# Tytuł sygnału jest polski (panel PL, rozbicie w powiadomieniu); EN i UK aplikacja
# składa sama z `details`. Lustro w engine.js (kmPL, wiarygodnoscPL, potwierdzeniaPL)
# — zgodność pilnuje scripts/test_tytuly_neptun.cjs.
_CONF_PL = {"high": "wysoka", "medium": "średnia", "low": "niska"}


def _km_pl(km) -> str:
    """180.9 → „180,9”, 180.0 → „180”; nieliczbowe (np. „?”) bez zmian."""
    if isinstance(km, bool) or not isinstance(km, (int, float)):
        return str(km)
    if float(km).is_integer():
        return str(int(km))
    return str(km).replace(".", ",")


def _conf_pl(conf: str) -> str:
    return _CONF_PL.get(conf, conf)


def _potwierdzenia_pl(n: int) -> str:
    if n == 1:
        return "1 potwierdzenie"
    if 2 <= n % 10 <= 4 and not 12 <= n % 100 <= 14:
        return f"{n} potwierdzenia"
    return f"{n} potwierdzeń"


def is_national(t: dict) -> bool:
    """Alarm ogólnokrajowy NEPTUN-a (np. „national-mig31k”), a nie obiekt z pozycją."""
    if str(t.get("id") or "").startswith(config.NEPTUN_NATIONAL_ID_PREFIX):
        return True
    region = str(t.get("region") or "").lower()
    return any(m in region for m in config.NEPTUN_NATIONAL_REGION_MARKERS)


def _evaluate(t: dict) -> dict:
    """Dokleja do tracka ocenę względem granicy PL."""
    if is_national(t):
        # Punkt w środku Ukrainy jest umowny: bez oceny odległości, kursu, trasy,
        # ETA i cieni. Brak pl_assessment zatrzymuje też _maybe_signal i tryb
        # cienia progresji. 14.09.2026 „national-mig31k” stał 35 min na mapie
        # jak samolot. Czas startu dla komunikatu w aplikacji.
        t["straznik_national"] = {"since": t.get("confirmedAt") or t.get("createdAt")
                                  or t.get("updatedAt")}
        # „advisory”: NEPTUN pokazuje start jako „моніторинг, не тривога” — bez alarmu
        # dla całego kraju (15.09.2026 aplikacja pisała wtedy „alarm w całej Ukrainie”).
        if "advisory" in t:
            t["straznik_national"]["advisory"] = bool(t.get("advisory"))
        t["straznik_position"] = {"quality": "approx", "reason": "national_alert"}
        t["pl_assessment"] = None
        t["border_region"] = False
        return t
    lat, lon = t.get("lat"), t.get("lon")
    if lat is None or lon is None:
        return t
    t["straznik_position"] = _position_info(t)
    heading = _heading_of(t)
    t["heading_source"] = heading_source(t)
    if is_jet(t):
        t["straznik_jet"] = True
    a = geo.assess_for_scoring(lat, lon, heading, config.NEPTUN_HEADING_TOLERANCE,
                          config.NEPTUN_HEADING_SOFT_DEG,
                          config.NEPTUN_UNKNOWN_HEADING_MULT,
                          config.NEPTUN_UNKNOWN_HEADING_MAX_KM)
    # A5 (audyt 11.09.2026): kotwica kursu przesuwa się dopiero po ruchu o co
    # najmniej _MIN_MOVE_KM. Nadpisywana przy każdej aktualizacji nie pozwalała
    # policzyć kursu z ruchu, gdy kolejne pozycje różniły się o mniej niż 2 km.
    tid = t.get("id")
    if tid is not None:
        prev = _last_pos.get(tid)
        if _pozycja_wstawiona(t):
            pass        # kotwica zostaje na ostatniej zaobserwowanej pozycji
        elif prev is None or geo.haversine_km(prev[0], prev[1], lat, lon) >= prog_ruchu_km(t):
            _last_pos[tid] = (lat, lon)
        if not _is_approx_position(t):
            now = time.time()
            pts = [p for p in _trail.get(tid, []) if now - p["t"] <= TRAIL_MAX_AGE_S]
            if not pts or geo.haversine_km(pts[-1]["lat"], pts[-1]["lon"], lat, lon) >= TRAIL_MIN_KM:
                pts.append({"lat": round(lat, 4), "lon": round(lon, 4), "t": int(now)})
            _trail[tid] = pts[-TRAIL_MAX_PTS:]
            t["straznik_trail"] = _trail[tid]
    t["pl_assessment"] = a
    # Prędkość UŻYTA do czasu dolotu jedzie z KAŻDYM obiektem, nie tylko z tym,
    # który punktuje. Karta pokazuje czas także dla obiektu kursem na PL dalej
    # niż 250 km (zero punktów), a ma pokazywać TĘ SAMĄ liczbę co serwer —
    # inaczej wraca rozjazd, który tu właśnie usuwamy. Liczone po `straznik_trail`,
    # więc musi stać PO zapisie śladu.
    speed = _speed_of(t)
    if speed:
        jet = bool(t.get("straznik_jet") or is_jet(t))
        t["straznik_speed"] = {
            "kmh": round(speed, 1),
            "source": ("source" if (t.get("velocity") or {}).get("speedKmh")
                       else "measured" if (_measured_speed(t) or 0) > speed - 0.01
                       else "jet_floor" if jet else "typical"),
            "jet": jet,
            # szybki koniec przedziału to końcowy odcinek drona odrzutowego;
            # wolny koniec NIGDY nie jest wolniejszy niż prędkość alarmu
            "fast_kmh": max(speed, config.NEPTUN_JET_MAX_KMH) if jet else speed,
            "slow_kmh": speed,
        }
    region = t.get("region") or ""
    t["border_region"] = any(r in region for r in config.NEPTUN_BORDER_REGIONS)
    return t


def _dist_mult(km: float) -> float:
    """Mnożnik odległości z interpolacji liniowej po NEPTUN_DIST_CURVE —
    bez skoków na okrągłych kilometrach (patrz komentarz przy krzywej)."""
    pts = config.NEPTUN_DIST_CURVE
    if km <= pts[0][0]:
        return pts[0][1]
    for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
        if km <= x2:
            return round(y1 + (y2 - y1) * (km - x1) / (x2 - x1), 4)
    return 0.0


def _source_mult(n: int) -> float:
    for limit, mult in config.NEPTUN_SOURCE_MULT:
        if n <= limit:
            return mult
    return config.NEPTUN_SOURCE_MULT_MAX


def score_threat(t: dict, dist_km: float, course_factor: float = 1.0) -> float:
    """Punkty za pojedynczy track: co leci, ile tego, jak blisko, jak pewnie.

    Zwraca 0 dla typów nieistotnych dla Polski (FPV) i dla obiektów spoza
    zasięgu. Wzór i kalibrację opisuje komentarz przy NEPTUN_TYPE_WEIGHTS.
    """
    weight = config.NEPTUN_TYPE_WEIGHTS.get((t.get("type") or "").lower(), 0.0)
    if weight <= 0 or dist_km >= config.NEPTUN_MAX_KM:
        return 0.0
    count = max(int(t.get("count") or 1), 1)
    conf = (t.get("confidenceLevel") or "low").lower()
    life = (t.get("lifecycle") or "uncertain").lower()
    sources = max(int(t.get("sourceCount") or 1), 1)
    points = (weight
              * math.sqrt(count)
              * _dist_mult(dist_km)
              * config.NEPTUN_CONF_MULT.get(conf, 0.35)
              * _source_mult(sources)
              * config.NEPTUN_LIFECYCLE_MULT.get(life, 0.85)
              * _position_factor(t)
              # waga kursu: 1,0 przy locie na granicę, mniej przy skosie,
              # kara przy nieznanym kursie (patrz geo.course_factor)
              * course_factor)
    # Podłoga dla ciężkich typów tuż przy granicy — patrz NEPTUN_NEAR_FLOOR_*.
    # Skalowana pewnością kursu: przy nieznanym kursie (×0,5) podłoga też jest
    # połową, więc sam brak danych nie wywoła alarmu.
    if (not _is_approx_position(t)
            and (t.get("type") or "").lower() in config.NEPTUN_NEAR_FLOOR_TYPES
            and dist_km <= config.NEPTUN_NEAR_FLOOR_KM
            and sources >= config.NEPTUN_NEAR_FLOOR_SOURCES):
        points = max(points, config.NEPTUN_NEAR_FLOOR_POINTS * course_factor)
    return round(points, 2)


def _celowanie(t: dict, voiv: str) -> float | None:
    if t.get("lat") is None or t.get("lon") is None:
        return None
    return geo.celowanie_woj(t["lat"], t["lon"], _heading_of(t), voiv,
                             config.NEPTUN_KURS_WOJ_PELNE_DEG, config.NEPTUN_KURS_WOJ_ZERO_DEG)


def wagi_kursu_woj(t: dict, a: dict) -> dict[str, float]:
    """Mnożniki punktów obiektu dla województw w zasięgu — premia za kurs (B15, 25.10.2026).

    Województwo, w które celuje kurs, dostaje do +K, pozostałe oddają tyle, że ważona
    punktami suma obiektu się nie zmienia (dron może zmienić kurs w każdej chwili, więc
    kurs tylko PRZESUWA część punktów, nie dokłada). Bez znanego kursu — {} (mnożnik 1)."""
    if _heading_of(t) is None or t.get("lat") is None or t.get("lon") is None:
        return {}
    cf = a.get("course_factor", 1.0)
    baza, cel = {}, {}
    for voiv in config.VOIVODESHIPS:
        dist = a["dist_km"] if voiv == a.get("border_voiv") else geo.dist_to_voiv_km(t["lat"], t["lon"], voiv)
        if dist is None or dist >= config.NEPTUN_MAX_KM:
            continue
        p = score_threat(t, dist, cf)
        c = _celowanie(t, voiv)
        if p > 0 and c is not None:
            baza[voiv], cel[voiv] = p, c
    if len(baza) < 2:
        return {}
    srednia = sum(baza[v] * cel[v] for v in baza) / sum(baza.values())
    k = config.NEPTUN_KURS_WOJ_K * (0.5 if heading_source(t) == "presumptive" else 1.0)
    return {v: round(1.0 + k * (cel[v] - srednia), 4) for v in baza}


def _kurs_obok_woj(t: dict, a: dict) -> bool:
    """Kurs znany, a województwo z najbliższą granicą leży całkiem poza nim (≥ 45°)."""
    c = _celowanie(t, a.get("border_voiv"))
    return c is not None and c == 0.0 and not a.get("inside_pl")


def border_uav_floor(t: dict, dist_km: float) -> float:
    """Minimum punktów dla drona tuż przy granicy — patrz NEPTUN_BORDER_UAV_FLOOR_*.
    Zero, gdy obiekt się nie kwalifikuje. Liczona osobno dla KAŻDEGO województwa
    od odległości do niego (_maybe_signal i _signal_sasiednie); przeniesienie do
    sąsiadów pomija ten dodatek (fusion.accumulate)."""
    if (not _is_approx_position(t)
            and (t.get("type") or "").lower() in config.NEPTUN_BORDER_UAV_FLOOR_TYPES
            and dist_km <= config.NEPTUN_BORDER_UAV_FLOOR_KM
            and max(int(t.get("sourceCount") or 1), 1) >= config.NEPTUN_BORDER_UAV_FLOOR_SOURCES):
        return config.NEPTUN_BORDER_UAV_FLOOR_POINTS
    return 0.0


def _measured_speed(t: dict) -> float | None:
    """Prędkość z dwóch ostatnich punktów śladu (ruch ≥ 0,7 km, odstęp ≥ 30 s)."""
    pts = t.get("straznik_trail") or []
    if len(pts) < 2:
        return None
    a, b = pts[-2], pts[-1]
    dt_h = (b["t"] - a["t"]) / 3600
    if dt_h < 30 / 3600:
        return None
    v = geo.haversine_km(a["lat"], a["lon"], b["lat"], b["lon"]) / dt_h
    return v if 20 < v < 4000 else None


def _speed_of(t: dict) -> float | None:
    """Prędkość obiektu: podana przez źródło, a gdy jej brak — typowa dla klasy.
    NEPTUN prędkości praktycznie nie podaje (sprawdzone na żywym API), więc
    w praktyce niemal zawsze pracujemy na wartości typowej. Dlatego czas dolotu
    prezentujemy jako SZACUNEK, nigdy jako pomiar."""
    v = (t.get("velocity") or {}).get("speedKmh")
    if isinstance(v, (int, float)) and v > 0:
        return float(v)
    if t.get("straznik_jet") or is_jet(t):
        # Geran-3: przelot 300–370 km/h, na końcowym odcinku do 550–600 km/h.
        # Pomiar z ruchu może prędkość tylko PODNIEŚĆ — patrz komentarz przy
        # NEPTUN_JET_SPEED_KMH. Dawniej `max(zmierzona, 350)` pozwalał szumowi
        # pozycji zejść poniżej podłogi alarmu i opóźnić ostrzeżenie.
        return max(_measured_speed(t) or 0.0, config.NEPTUN_JET_SPEED_KMH)
    return config.NEPTUN_TYPE_SPEED_KMH.get((t.get("type") or "").lower())


def _eta_per_voiv(t: dict) -> dict:
    """Czas dolotu do każdego województwa (minuty). Liczone raz przy sygnale,
    żeby powiadomienie dla danego regionu mogło podać JEGO czas."""
    if _is_approx_position(t):
        return {}
    sp = _speed_of(t)
    lat, lon = t.get("lat"), t.get("lon")
    if not sp or lat is None or lon is None:
        return {}
    out = {}
    for v in config.VOIVODESHIPS:
        d = geo.dist_to_voiv_km(lat, lon, v)
        e = geo.eta_minutes(d, sp, config.NEPTUN_ETA_BUFFER_MIN)
        if e is not None:
            out[v] = e
    return out


def _eta_alarm_level(a: dict, sources: int, confidence: str,
                     eta_safe: float | None, *, approximate: bool = False) -> str | None:
    """Poziom ETA po wszystkich bezpiecznikach jakości danych.

    `a` to ocena z kursem, któremu wierzymy dla alarmu: przy kursie domniemanym
    (G3) — ocena z kursu z ruchu albo brak kursu."""
    eligible = (not approximate and a.get("heading_known") and a.get("toward_pl", True)
                and sources >= config.NEPTUN_ETA_MIN_SOURCES
                and confidence in config.NEPTUN_ETA_CONFIDENCE and eta_safe is not None)
    if not eligible:
        return None
    if eta_safe <= config.NEPTUN_ETA_HIGH_MIN:
        return "high"
    if eta_safe <= config.NEPTUN_ETA_ELEVATED_MIN:
        return "elevated"
    return None


# A5 (audyt 11.09.2026), TRYB CIENIA: rakieta 45 km od granicy z jednym zgłoszeniem
# ma dziś 0,5–0,9 pkt, bo alarm ETA wymaga dwóch zgłoszeń i znanego kursu — a rakiety
# w danych NEPTUN-a nigdy nie mają kursu. Zanim dopuścimy żółty z jednego zgłoszenia,
# zapisujemy (bez punktów), kiedy by zadziałał, i porównamy to z alertami RCB.
ETA_SHADOW_TYPES = ("ballistic", "cruise", "missile", "mig31k")


def _eta_single_source_shadow(t: dict, a: dict, sources: int, conf: str,
                              eta_conservative: float | None, approximate: bool,
                              eta_level: str | None) -> None:
    ttype = (t.get("type") or "").lower()
    if (eta_level or approximate or ttype not in ETA_SHADOW_TYPES or sources != 1
            or conf not in config.NEPTUN_ETA_CONFIDENCE or eta_conservative is None
            or eta_conservative > config.NEPTUN_ETA_ELEVATED_MIN):
        return
    level = "high" if eta_conservative <= config.NEPTUN_ETA_HIGH_MIN else "elevated"
    try:
        stealth.record("eta_single_source_shadow", f"{t.get('id')}:{level}", {
            "track_id": t.get("id"), "type": ttype, "would_be": level,
            "eta_conservative_min": round(eta_conservative, 1), "dist_km": a.get("dist_km"),
            "voivodeship": a.get("border_voiv"), "confidence": conf,
            "heading_known": a.get("heading_known"), "lat": t.get("lat"), "lon": t.get("lon"),
        })
    except Exception as exc:                      # noqa: BLE001
        log.debug("cień ETA: %s", exc)


# A4 i A10 (audyt 11.09.2026) — TRYB CIENIA. Historia sygnałów nie pozwala ich
# sprawdzić wstecz (sygnał zapisuje się tylko przy zmianie punktów, więc nie widać,
# czy obiekt dalej leciał albo zawrócił). Zanim zmienią punktację, zapisujemy do
# dziennika stealth, co by zrobiły; pełne migawki zbiera archiwum 30 dni.
#   A4: trwające zagrożenie traci wagę po 30 min, bo sygnał się nie odnawia —
#       „odnowiłbym", gdy obiekt nadal leci na PL, ostatni sygnał ma > 30 min,
#       pozycja nie jest katalogowa/rejonowa i obiekt przesunął się o ≥ 2 km;
#   A10: zawrócony obiekt trzyma wynik do godziny — „wyzerowałbym", gdy kurs
#       z ruchu dwa razy z rzędu wskazuje od Polski.
_signalled: dict[str, dict] = {}     # track_id -> ostatni zapisany sygnał (czas, pozycja, pkt)
_away_streak: dict[str, int] = {}
RENEW_AFTER_S = config.FUSION_FULL_MIN * 60
TURNAWAY_STREAK = 2


def _renewal_shadow(t: dict, a: dict, points: float, approximate: bool,
                    now: float | None = None) -> None:
    tid = t.get("id")
    last = _signalled.get(tid)
    if not last or approximate:
        return
    now = now or time.time()
    if now - last["at"] < RENEW_AFTER_S:
        return
    moved = geo.haversine_km(last["lat"], last["lon"], t["lat"], t["lon"])
    if moved < _MIN_MOVE_KM:
        return
    bucket = int((now - last["first"]) // RENEW_AFTER_S)
    stealth.record("neptun_renew_shadow", f"{tid}:{bucket}", {
        "track_id": tid, "type": t.get("type"), "voivodeship": a.get("border_voiv"),
        "points": round(points, 2), "last_signal_age_min": round((now - last["at"]) / 60, 1),
        "active_min": round((now - last["first"]) / 60, 1), "moved_km": round(moved, 1),
        "dist_km": a.get("dist_km"), "lat": t.get("lat"), "lon": t.get("lon"),
    }, now)


_away_counted: dict[str, float] = {}   # track_id -> czas pomiaru ruchu już policzonego


def _turnaway_shadow(t: dict, now: float | None = None) -> None:
    """Wołane dla każdej aktualizacji tracka (także gdy już nie leci na PL).

    10.10.2026: do tej pory „kurs zmierzony” znaczył `heading_estimated`, który
    ustawiamy WYŁĄCZNIE, gdy NEPTUN nie poda własnego kursu — a podaje go przy
    70–80% obserwacji (archiwum 27.09–10.10), zwykle jako kurs „na cel”. Do tego
    „od Polski” brane było z pl_assessment, czyli z tego samego kursu NEPTUN-a.
    Mechanizm był więc ślepy: zero wpisów od 11.09. Teraz kurs bierzemy z ruchu
    (`heading_movement`), kierunek względem Polski liczymy z niego, a dwa odczyty
    z rzędu to dwa RÓŻNE pomiary ruchu — nie ten sam zachowany szacunek."""
    tid = t.get("id")
    if tid not in _signalled:
        return
    moved = t.get("heading_movement")
    pomiar = (_last_est.get(tid) or (None, None))[1]
    if moved is None or t.get("lat") is None or pomiar is None:
        _away_streak[tid] = 0
        return
    if _away_counted.get(tid) == pomiar:
        return                        # ten sam pomiar ruchu — nic nowego
    _away_counted[tid] = pomiar
    ruch = geo.assess_for_scoring(t["lat"], t["lon"], moved, config.NEPTUN_HEADING_TOLERANCE,
                                  config.NEPTUN_HEADING_SOFT_DEG,
                                  config.NEPTUN_UNKNOWN_HEADING_MULT,
                                  config.NEPTUN_UNKNOWN_HEADING_MAX_KM)
    if ruch.get("toward_pl") is False:
        _away_streak[tid] = _away_streak.get(tid, 0) + 1
    else:
        _away_streak[tid] = 0
        return
    if _away_streak[tid] == TURNAWAY_STREAK:
        last = _signalled[tid]
        stealth.record("neptun_turnaway_shadow", f"{tid}:{int(last['at'])}", {
            "track_id": tid, "type": t.get("type"), "voivodeship": last.get("voiv"),
            "points_held": last.get("points"), "heading_movement": moved,
            "heading_neptun": t.get("heading"), "heading_source": t.get("heading_source"),
            "dist_km": ruch.get("dist_km"), "lat": t.get("lat"), "lon": t.get("lon"),
            "since_signal_min": round(((now or time.time()) - last["at"]) / 60, 1),
        }, now)


def _remember_signal(t: dict, a: dict, points: float, now: float | None = None) -> None:
    now = now or time.time()
    tid = t.get("id")
    prev = _signalled.get(tid)
    _signalled[tid] = {"at": now, "first": prev["first"] if prev else now,
                       "lat": t.get("lat"), "lon": t.get("lon"),
                       "points": round(points, 2), "voiv": a.get("border_voiv")}


def _reconnect_wait(exc: Exception, backoff: float) -> tuple[float, float]:
    """(czas oczekiwania, następny backoff); 1013 dostaje 15–30 s jitteru."""
    overloaded = getattr(exc, "code", None) == 1013 or "server full" in str(exc).lower()
    if overloaded:
        return random.uniform(15, 30), 30
    return backoff, min(backoff * 2, 60)


async def _signal_sasiednie(t: dict, a: dict, ttype: str, count: int, conf: str,
                            sources: int, approximate: bool, speed, course_src: str,
                            position: dict, wagi: dict | None = None):
    """Ten sam obiekt punktuje KAŻDE województwo w zasięgu, z wagą od odległości
    do TEGO województwa — tak jak od dawna robimy z alarmami obwodów UA.

    Dlaczego (zgłoszenie Małgorzaty Urbańskiej, 08.10.2026): województwo brało
    się dotąd z NAJBLIŻSZEGO punktu konturu Polski, a kurs nie miał na nie
    żadnego wpływu. Dron nad Lwowem lecący prosto na Przemyśl punktował
    LUBELSKIE, bo granica wybrzusza się na wschód pod Hrebennem i Lwów ma tam
    57 km, a do podkarpackiego 79 km. Skutkiem była systemowa głuchota:
    od 12.09 do 08.10 lubelskie dostało 574 sygnały o dronach, podkarpackie 18.
    Przeniesienia tego nie ratowały, bo nie wysyłają powiadomień.

    Przeliczenie historii (2.08–8.10, produkcyjny kod fuzji) dało dla
    podkarpackiego 17 → 27 żółtych i 610 → 1030 minut nad progiem, przy
    lubelskim bez zmian i BEZ ani jednego czerwonego więcej.

    PUŁAPKA, w którą sam wpadłem przy przeliczaniu: trzeba przeliczyć nie tylko
    odległość, ale i CZAS DOLOTU. Klucz czerwonego czyta `eta_border_min`;
    zostawienie w nim czasu do granicy państwa sprawia, że każde województwo
    dziedziczy cudzą bliskość i dostaje klucz za obiekt, który leci nie na nie.
    W przeliczeniu dawało to cztery czerwone naraz zamiast jednego.
    """
    lat, lon = t.get("lat"), t.get("lon")
    if lat is None or lon is None:
        return
    cf = a.get("course_factor", 1.0)
    for voiv in config.VOIVODESHIPS:
        if voiv == a.get("border_voiv"):
            continue                      # pierwotne przypisanie już poszło
        dist = geo.dist_to_voiv_km(lat, lon, voiv)
        if dist is None or dist >= config.NEPTUN_MAX_KM:
            continue
        punkty = score_threat(t, dist, cf)
        if punkty <= 0:
            continue
        punkty = round(punkty * (wagi or {}).get(voiv, 1.0), 2)
        # Podłoga przygraniczna liczona od odległości do TEGO województwa (decyzja
        # usera 18.10.2026): dron 10 km od lubelskiego i 25 km od podkarpackiego
        # ostrzega oba. Dodatek z podłogi nie przechodzi dalej do sąsiadów.
        bazowe = punkty
        podloga = border_uav_floor(t, dist)
        punkty = max(punkty, podloga)
        eta_raw = geo.eta_raw_minutes(dist, speed)
        eta_cons = (max(0.0, eta_raw - config.NEPTUN_ETA_BUFFER_MIN)
                    if eta_raw is not None else None)
        eta_safe = geo.eta_minutes(dist, speed, config.NEPTUN_ETA_BUFFER_MIN)
        eta_level = _eta_alarm_level({**a, "dist_km": dist}, sources, conf, eta_cons,
                                     approximate=approximate)
        if eta_level == "high":
            punkty = max(punkty, config.THRESHOLD_HIGH)
        elif eta_level == "elevated":
            punkty = max(punkty, config.THRESHOLD_ELEVATED)
        z_podlogi = round(podloga - bazowe, 2) if podloga > bazowe and punkty == podloga else 0.0
        ile = f"{count}× " if count > 1 else ""
        odl = (_area_distance_label(dist) + " [pozycja rejonowa]"
               if approximate else f"{_km_pl(dist)} km")
        tytul = (f"{ile}{threat_label_pl(ttype)} w odległości {odl} od woj. {voiv}"
                 f"{' [blisko granicy]' if z_podlogi else ''} "
                 f"(wiarygodność: {_conf_pl(conf)}, {_potwierdzenia_pl(sources)})")
        await fusion.ingest(
            source="neptun", event_type="neptun_threat", voivodeship=voiv,
            points=punkty, title=tytul,
            details={"track_id": t.get("id"), "type": ttype, "count": count,
                     "lat": lat, "lon": lon, "heading": t.get("heading"),
                     "confidence": conf, "source_count": sources,
                     "lifecycle": t.get("lifecycle"),
                     "uncertainty_km": t.get("uncertaintyKm"),
                     "position_quality": t.get("positionQuality"),
                     "area_only": t.get("areaOnly"),
                     "position_approximate": approximate,
                     "position_reason": position.get("reason"),
                     "position_locality": position.get("locality"),
                     "distance_display_km": (int(round(dist / 10.0) * 10)
                                             if approximate else dist),
                     "physical_key": _physical_key(t),
                     "dist_km": dist, "region": t.get("region"),
                     # te same pola opisowe co przy wpisie pierwotnym — inaczej
                     # karta i panel pokazywałyby dla tego samego obiektu raz
                     # „kurs domniemany", a raz nic
                     "course": ("presumptive" if course_src == "presumptive" else
                                "known" if a.get("heading_known") else
                                "estimated" if t.get("heading_estimated") is not None
                                else "unknown"),
                     "heading_source": course_src,
                     "jet": bool(t.get("straznik_jet")),
                     "course_factor": cf,
                     "waga_kursu_woj": (wagi or {}).get(voiv, 1.0),
                     "speed_kmh": speed,
                     "eta_approx": approximate,
                     "eta_raw_border_min": round(eta_raw, 1) if eta_raw is not None else None,
                     "eta_border_min": eta_safe,
                     "eta_buffer_min": config.NEPTUN_ETA_BUFFER_MIN,
                     "eta_alarm": eta_level,
                     # znacznik: to przypisanie „po odległości do regionu",
                     # nie pierwotne „najbliższy punkt granicy"
                     "voiv_secondary": True,
                     **({"border_floor": True, "bez_przeniesienia_pkt": z_podlogi}
                        if z_podlogi else {})},
            dedup_key=f"neptun:{t.get('id')}:{voiv}:t{int(punkty * 2)}",
        )


async def _maybe_signal(t: dict):
    """Reguła fuzji dla Neptuna: obiekt kursem na PL, punktowany wg wagi zagrożenia."""
    a = t.get("pl_assessment")
    if not a or not a["toward_pl"]:
        return
    if domniemany_za_daleko(t, a):
        return              # także bez przypisań do sąsiednich województw
    hom = homonim_miasta(t)
    if hom:
        # Bez punktów i bez przypisań do sąsiednich województw; obiekt zostaje
        # na mapie, a zdarzenie trafia do cienia, żeby dało się je przejrzeć.
        status["homonimy"] = status.get("homonimy", 0) + 1
        stealth.record("neptun_homonim", str(t.get("id")), {
            "track_id": t.get("id"), "type": t.get("type"), **hom,
            "region": t.get("region"), "lat": t.get("lat"), "lon": t.get("lon"),
            "dist_km": a.get("dist_km"), "voivodeship": a.get("border_voiv"),
            "position_quality": t.get("positionQuality"), "destination": t.get("destination"),
        })
        return
    points = score_threat(t, a["dist_km"], a.get("course_factor", 1.0))
    if points <= 0:
        return
    wagi = wagi_kursu_woj(t, a)
    points = round(points * wagi.get(a["border_voiv"], 1.0), 2)
    bazowe = points
    podloga = border_uav_floor(t, a["dist_km"])
    points = max(points, podloga)

    ttype = (t.get("type") or "").lower()
    count = max(int(t.get("count") or 1), 1)
    conf = (t.get("confidenceLevel") or "low").lower()
    sources = max(int(t.get("sourceCount") or 1), 1)
    approximate = _is_approx_position(t)
    # Czas dolotu liczymy TAKŻE dla pozycji rejonowej (decyzja usera 23.09.2026).
    # Wcześniej sześć z siedmiu obiektów w poranek 23.09 nie miało go w ogóle, więc
    # klucz czerwonego alarmu nie miałby się o co oprzeć. Pozycja rejonowa zostaje
    # oznaczona (`eta_approx`), a alarm ETA nadal jej nie podnosi — patrz _eta_alarm_level.
    speed = _speed_of(t)
    eta_raw = geo.eta_raw_minutes(a["dist_km"], speed)
    eta_conservative = (max(0.0, eta_raw - config.NEPTUN_ETA_BUFFER_MIN)
                        if eta_raw is not None else None)
    eta_safe = geo.eta_minutes(a["dist_km"], speed, config.NEPTUN_ETA_BUFFER_MIN)
    # Alarm ETA jest niezależnym zabezpieczeniem dla bliskiego, wiarygodnego
    # obiektu. Nie działa przy nieznanym kursie, pojedynczym zgłoszeniu ani niskiej
    # pewności. Punkty podnosimy najwyżej do progu danego alarmu; deduplikacja po
    # track_id sprawia, że nie sumuje się on drugi raz ze zwykłą punktacją obiektu.
    course_src = t.get("heading_source") or heading_source(t)
    eta_a = a
    if course_src == "presumptive":
        moved = t.get("heading_movement")
        eta_a = (geo.assess_for_scoring(t["lat"], t["lon"], moved, config.NEPTUN_HEADING_TOLERANCE,
                                   config.NEPTUN_HEADING_SOFT_DEG,
                                   config.NEPTUN_UNKNOWN_HEADING_MULT,
                                   config.NEPTUN_UNKNOWN_HEADING_MAX_KM)
                 if moved is not None else {"heading_known": False})
    eta_level = _eta_alarm_level(eta_a, sources, conf, eta_conservative,
                                 approximate=approximate)
    if config.SHADOW_ETA_SINGLE:
        _eta_single_source_shadow(t, a, sources, conf, eta_conservative, approximate, eta_level)
    if eta_level == "high":
        points = max(points, config.THRESHOLD_HIGH)
    elif eta_level == "elevated":
        points = max(points, config.THRESHOLD_ELEVATED)
    # Część punktów, którą dała sama podłoga przygraniczna — nie przechodzi do
    # sąsiadów. Gdy alarm ETA podniósł punkty wyżej, działa jak dotąd (0).
    z_podlogi = round(podloga - bazowe, 2) if podloga > bazowe and points == podloga else 0.0
    ile = f"{count}× " if count > 1 else ""
    blisko_info = " [blisko granicy]" if z_podlogi else ""
    kurs_info = (" [kurs domniemany — na cel]" if course_src == "presumptive"
                 else "" if a.get("heading_known") else
                 (" [kurs szacowany z ruchu]" if t.get("heading_estimated") is not None
                  else " [kurs nieznany]"))
    eta_info = (f", konserwatywny czas dolotu ~{eta_safe} min" if eta_level else "")
    position = t.get("straznik_position") or _position_info(t)
    distance_info = (_area_distance_label(a["dist_km"]) + " [pozycja rejonowa]"
                     if approximate else f"{_km_pl(a['dist_km'])} km")
    # „Kursem na granicę” tylko wtedy, gdy kurs celuje w TO województwo (25.10.2026).
    # Dron pod Tarnopolem z kursem 233° (na południowy zachód) był opisany w lubelskim
    # „kursem na granicę PL”, bo lubelskie ma tam najbliższą granicę — a kurs lubelskiego
    # nie dotyka. Wtedy opis jak przy pozostałych województwach: „w odległości … od woj.”.
    kurs_obok = _kurs_obok_woj(t, a)
    if kurs_obok:
        title = (f"{ile}{threat_label_pl(ttype)} w odległości {distance_info} od woj. {a['border_voiv']}"
                 f"{blisko_info}{eta_info} "
                 f"(wiarygodność: {_conf_pl(conf)}, {_potwierdzenia_pl(sources)})")
    elif kurs_info in (" [kurs nieznany]", " [kurs domniemany — na cel]"):
        # „Kursem na granicę PL [kurs nieznany]” przeczyło samo sobie (1.11.2026).
        # Kurs domniemany też nie mówi o Polsce: to namiar źródła na miejscowość, zwykle
        # na Ukrainie („курсом на Луцьк”), a nie obserwacja lotu (2.11.2026).
        gdzie = "nad Polską" if a["dist_km"] == 0 else f"w odległości {distance_info} od granicy PL"
        title = (f"{ile}{threat_label_pl(ttype)} {gdzie}{kurs_info}{blisko_info}{eta_info} "
                 f"(woj. {a['border_voiv']}, wiarygodność: {_conf_pl(conf)}, {_potwierdzenia_pl(sources)}, "
                 f"±{_km_pl(t.get('uncertaintyKm', '?'))} km)")
    else:
        title = (f"{ile}{threat_label_pl(ttype)} kursem na granicę PL, {distance_info}{kurs_info}{blisko_info}{eta_info} "
                 f"(woj. {a['border_voiv']}, wiarygodność: {_conf_pl(conf)}, {_potwierdzenia_pl(sources)}, "
                 f"±{_km_pl(t.get('uncertaintyKm', '?'))} km)")
    # Poziom w kluczu deduplikacji: gdy obiekt się zbliży albo zyska potwierdzenia,
    # jego waga rośnie i sygnał ma prawo wejść ponownie z wyższą punktacją.
    tier = int(points * 2)
    if config.SHADOW_NEPTUN_RENEW:
        try:
            _renewal_shadow(t, a, points, approximate)
        except Exception as exc:                  # noqa: BLE001
            log.debug("cień odnowienia: %s", exc)
    try:
        weryfikator.zglos(t, a, points, sys.modules[__name__])   # tylko cień
    except Exception as exc:                      # noqa: BLE001
        weryfikator.status["bledy"] += 1
        log.debug("weryfikator: %s", exc)
    inserted = await fusion.ingest(
        source="neptun", event_type="neptun_threat", voivodeship=a["border_voiv"],
        points=points, title=title,
        details={"track_id": t.get("id"), "type": ttype, "count": count,
                 "source_metadata": source_metadata(t),
                 "lat": t.get("lat"), "lon": t.get("lon"), "heading": t.get("heading"),
                 "confidence": conf, "source_count": sources,
                 "lifecycle": t.get("lifecycle"),
                 "uncertainty_km": t.get("uncertaintyKm"),
                 "position_quality": t.get("positionQuality"),
                 "area_only": t.get("areaOnly"),
                 "position_approximate": approximate,
                 "position_reason": position.get("reason"),
                 "position_locality": position.get("locality"),
                 "distance_display_km": (int(round(a["dist_km"] / 10.0) * 10)
                                         if approximate else a["dist_km"]),
                 "physical_key": _physical_key(t),
                 "dist_km": a["dist_km"], "region": t.get("region"),
                 "course": ("presumptive" if course_src == "presumptive" else
                            "known" if a.get("heading_known") else
                            "estimated" if t.get("heading_estimated") is not None else "unknown"),
                 "heading_source": course_src,
                 "jet": bool(t.get("straznik_jet")),
                 "course_factor": a.get("course_factor"),
                 # czas dolotu: do granicy PL i do KAŻDEGO województwa (użytkownicy
                 # wybierają różne regiony, a „130 km" znaczy co innego dla kogoś
                 # przy granicy niż dla kogoś w centrum kraju)
                 "speed_kmh": speed,
                 "eta_approx": approximate,
                 "eta_raw_border_min": round(eta_raw, 1) if eta_raw is not None else None,
                 "eta_border_min": eta_safe,
                 "eta_buffer_min": config.NEPTUN_ETA_BUFFER_MIN,
                 "eta_alarm": eta_level,
                 "eta_voiv_min": _eta_per_voiv(t),
                 "waga_kursu_woj": wagi.get(a["border_voiv"], 1.0),
                 # kurs nie celuje w to województwo — panel opisuje go jak przypisanie
                 # po odległości (aplikacje od 1.7.91 rozumieją ten znacznik)
                 **({"voiv_secondary": True, "kurs_obok_woj": True} if kurs_obok else {}),
                 **({"border_floor": True, "bez_przeniesienia_pkt": z_podlogi}
                    if z_podlogi else {})},
        dedup_key=f"neptun:{t.get('id')}:t{tier}",
    )
    if inserted or t.get("id") not in _signalled:
        # po restarcie duplikat z bazy też ustawia punkt odniesienia (bez „first" sprzed restartu)
        _remember_signal(t, a, points)
    # Pozostałe województwa w zasięgu — patrz _signal_sasiednie. Osobno i po
    # pierwotnym wpisie, żeby błąd tutaj nie mógł zabrać punktów temu
    # województwu, które obiekt ma najbliżej.
    try:
        await _signal_sasiednie(t, a, ttype, count, conf, sources, approximate,
                                speed, course_src, position, wagi)
    except Exception as exc:                      # noqa: BLE001
        log.warning("przypisanie do sąsiednich województw: %s", exc)


async def _handle_threats(threats: list[dict], replace: bool, *,
                          received_at: float | None = None, transport: str = "unknown",
                          message_type: str = "unknown", source_message_ts=None):
    # Receipt time belongs to the incoming batch, never to the later snapshot.
    received_iso = datetime.fromtimestamp(
        time.time() if received_at is None else received_at, timezone.utc,
    ).isoformat(timespec="milliseconds")
    before = set(tracks) if replace else set()
    old = dict(tracks) if replace else {}
    if replace:
        tracks.clear()
    for t in threats:
        # D8 (audyt 11.09.2026): jeden zepsuty obiekt („count": "dużo") rzucał
        # wyjątek, który zamykał połączenie — a po ponownym połączeniu snapshot
        # zawierał ten sam rekord, więc NEPTUN leżał, dopóki obiekt był aktywny.
        # Zły rekord pomijamy i liczymy; reszta paczki idzie dalej.
        try:
            t = dict(t)
            # Always overwrite this reserved field; the source cannot claim local receipt.
            t["_receipt"] = {"received_at": received_iso, "transport": transport,
                             "message_type": message_type, "source_message_ts": source_message_ts}
            t = _evaluate(t)
            tracks[t.get("id")] = t
            weryfikator.obserwuj(t)
            _zgubione.pop(t.get("id"), None)       # wrócił do feedu
            _slady.pop(t.get("id"), None)
            if config.SHADOW_NEPTUN_TURNAWAY:
                _turnaway_shadow(t)
            if config.SHADOW_BY_ENTRY:
                by_entry_shadow.observe(t)
            await _maybe_signal(t)
        except Exception as exc:                  # noqa: BLE001
            _bad_record(t, exc)
        # „Możliwy odrzutowy”: tylko zapis do dziennika, PO punktacji i z własną osłoną —
        # błąd cienia nie może usunąć obiektu (_bad_record) ani zatrzymać sygnału.
        try:
            cien_odrzutowy.obserwuj(t, received_at)
        except Exception as exc:                  # noqa: BLE001
            log.debug("cień odrzutowy: %r", exc)
    for tid in before - set(tracks):
        if config.SHADOW_BY_ENTRY:
            by_entry_shadow.removed(tid)
        _zgub(old.get(tid))
    if replace:
        # pełny snapshot: zapominamy kotwice obiektów, których już nie ma
        for cache in (_last_pos, _last_est, _signalled, _away_streak, _away_counted, _trail):
            for tid in [k for k in cache if k not in tracks]:
                cache.pop(tid, None)
    if fusion.on_state_change:
        asyncio.create_task(fusion.on_state_change())


def _zgub(t: dict | None, now: float | None = None) -> None:
    """Zapamiętuje obiekt, który właśnie zniknął z feedu."""
    if not t or t.get("id") is None:
        return
    now = now or time.time()
    km = (t.get("pl_assessment") or {}).get("dist_km")
    _zgubione[t["id"]] = (now, km if isinstance(km, (int, float)) else None)
    for tid in [k for k, (at, _) in _zgubione.items() if now - at > _ZGUBIONE_TTL_S]:
        _zgubione.pop(tid, None)
    try:
        _zapisz_slad(t, now)
    except Exception as exc:                       # noqa: BLE001 — to tylko rysunek
        log.warning("ślad obiektu %s: %r", t.get("id"), exc)


def _zapisz_slad(t: dict, now: float) -> None:
    a = t.get("pl_assessment") or {}
    km, lat, lon = a.get("dist_km"), t.get("lat"), t.get("lon")
    if not all(isinstance(x, (int, float)) for x in (km, lat, lon)) or km > config.SLAD_KM:
        return
    if t.get("areaOnly") is True or float(t.get("uncertaintyKm") or 0) > config.SLAD_MAX_NIEPEWNOSC_KM:
        return
    # cały ostatni meldunek, żeby dotknięcie śladu otwierało tę samą kartę co żywy obiekt
    _slady[t["id"]] = (now, {**{k: v for k, v in t.items() if k not in ("_receipt", "source_metadata")},
                             "znikl": datetime.fromtimestamp(now, timezone.utc).isoformat(timespec="seconds")})


def slady(now: float | None = None) -> list[dict]:
    """Obiekty, których źródło niedawno przestało podawać — tylko do narysowania."""
    now = now or time.time()
    for tid in [k for k, (at, _) in _slady.items() if now - at > config.SLAD_MIN * 60]:
        _slady.pop(tid, None)
    zywe = [(t.get("type"), t["lat"], t["lon"]) for t in tracks.values()
            if isinstance(t.get("lat"), (int, float)) and isinstance(t.get("lon"), (int, float))]
    wynik = [s for _, s in sorted(_slady.values(), key=lambda x: -x[0])
             if not any(typ == s["type"] and geo.haversine_km(s["lat"], s["lon"], la, lo) <= config.SLAD_BLISKO_KM
                        for typ, la, lo in zywe)]
    return wynik[:config.SLAD_MAX]


def zgubiony(track_id) -> tuple[float, float | None] | None:
    """Dla fuzji: (chwila zniknięcia, km od granicy) albo None, gdy obiekt jest
    w feedzie albo nic o nim nie wiemy."""
    if track_id in tracks:
        return None
    return _zgubione.get(track_id)


fusion.lost_provider = zgubiony


def _bad_record(record, exc: Exception) -> None:
    status["bad_records"] = status.get("bad_records", 0) + 1
    rid = record.get("id") if isinstance(record, dict) else None
    status["last_bad"] = {"at": time.time(), "id": rid, "error": repr(exc)[:200]}
    tracks.pop(rid, None) if rid is not None else None
    log.warning("NEPTUN: pominięty rekord %r (%s)", rid, exc)


async def _dispatch(env: dict, received_at: float) -> None:
    etype = env.get("type")
    data = env.get("data") or {}
    if etype == "snapshot":
        await _handle_threats(data.get("threats") or [], replace=True,
                             received_at=received_at, transport="ws",
                             message_type=etype, source_message_ts=env.get("ts"))
    elif etype == "upsert":
        await _handle_threats([data], replace=False,
                             received_at=received_at, transport="ws",
                             message_type=etype, source_message_ts=env.get("ts"))
    elif etype == "remove":
        rid = (data or {}).get("id")
        _zgub(tracks.pop(rid, None))
        if config.SHADOW_BY_ENTRY:
            by_entry_shadow.removed(rid)
        if fusion.on_state_change:
            asyncio.create_task(fusion.on_state_change())
    elif etype == "alerts":
        await _handle_alerts(data)
    # heartbeat — ignorujemy


async def _ws_loop():
    backoff = 1
    while True:
        try:
            async with websockets.connect(
                config.NEPTUN_WS_URL, ping_interval=25, ping_timeout=15, max_size=8 * 2**20,
            ) as ws:
                status.update(connected=True, mode="ws", error=None)
                log.info("Neptun WS połączony")
                backoff = 1
                while True:
                    # 15.09.2026 21:29–22:10 UTC NEPTUN nie wysłał przez otwarte gniazdo
                    # ani jednej ramki (także heartbeatu) — monitoring uznał go za martwego
                    # i UptimeRobot/Healthchecks słały „down”. Cisza → pytamy REST: jeśli
                    # ma nowsze dane, gniazdo wisi i łączymy od nowa; jeśli nie, źródło żyje.
                    try:
                        raw = await asyncio.wait_for(ws.recv(), timeout=config.NEPTUN_SILENCE_PROBE_S)
                    except asyncio.TimeoutError:
                        if await _silence_probe():
                            raise ConnectionError("cisza WebSocketu, a REST ma nowsze dane")
                        continue
                    status["last_msg"] = time.time()
                    try:
                        env = json.loads(raw)
                    except json.JSONDecodeError:
                        continue
                    try:
                        await _dispatch(env, status["last_msg"])
                    except Exception as exc:          # noqa: BLE001
                        # D8: błąd obróbki jednej ramki nie może zerwać połączenia
                        _bad_record(env.get("data") if isinstance(env, dict) else None, exc)
        except Exception as e:
            status.update(connected=False, error=str(e))
            # Kod 1013 / „server full” oznacza przeciążenie źródła. Natychmiastowe
            # reconnecty tylko je pogarszały (15 takich zdarzeń w teście), więc
            # stosujemy 15–30 s losowego rozrzutu. Inne awarie zachowują szybki
            # wykładniczy powrót 1,2,4…60 s.
            wait, backoff = _reconnect_wait(e, backoff)
            log.warning("Neptun WS rozłączony (%s), reconnect za %.1fs", e, wait)
            await _rest_poll_for(wait)


def _epoch(value) -> float | None:
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00")).timestamp()
    except (TypeError, ValueError):
        return None


def ws_stale(rest_threats: list[dict], known: dict[str, dict], slack_s: float = 30) -> bool:
    """Czy REST zna zagrożenia, których gniazdo nie dostarczyło (nowy id albo świeższy updatedAt)."""
    for t in rest_threats:
        tid = t.get("id")
        if not tid:
            continue
        if tid not in known:
            return True
        rest_upd, our_upd = _epoch(t.get("updatedAt")), _epoch(known[tid].get("updatedAt"))
        if rest_upd and (not our_upd or rest_upd - our_upd > slack_s):
            return True
    return False


async def _silence_probe() -> bool:
    """Po ciszy na gnieździe: True, gdy gniazdo jest nieaktualne (dane z REST już wczytane)."""
    now = time.time()
    try:
        async with httpx.AsyncClient(timeout=15) as c:
            r = await c.get(config.NEPTUN_REST_URL)
            r.raise_for_status()
            data = r.json()
    except Exception as e:                       # noqa: BLE001
        status["silence_probe"] = {"at": now, "ok": False, "error": repr(e)[:160]}
        log.warning("Neptun: cisza na WS i REST nie odpowiada: %r", e)
        return False
    threats = data.get("threats") or []
    stale = ws_stale(threats, tracks)
    status["silence_probe"] = {"at": now, "ok": True, "stale": stale, "rest_threats": len(threats)}
    if stale:
        log.warning("Neptun: WS milczy, a REST ma nowsze dane (%d zagrożeń) — wczytuję REST i łączę ponownie",
                    len(threats))
        await _handle_threats(threats, replace=True, received_at=time.time(), transport="rest",
                              message_type="snapshot", source_message_ts=data.get("serverTime"))
        status["last_msg"] = time.time()
    else:
        status["last_alive"] = now               # źródło żyje, po prostu nie ma czego wysłać
    return stale


def _alerts_payload_ok(data) -> bool:
    """Odpowiedź /api/v1/alerts wygląda jak ramka `alerts` (listy rejonów/obwodów).
    Inaczej NIE podajemy jej dalej — pusta lub obca odpowiedź zakończyłaby alarmy."""
    return isinstance(data, dict) and any(isinstance(data.get(k), list) for k in ("raions", "oblasts"))


async def _rest_fallback_once():
    """Snapshot REST zagrożeń i alarmów, gdy WS leży (nie częściej niż co 5 s wg API).
    Oba odczyty są niezależne: awaria jednego nie wstrzymuje drugiego."""
    async with httpx.AsyncClient(timeout=15) as c:
        try:
            r = await c.get(config.NEPTUN_REST_URL)
            received_at = time.time()
            r.raise_for_status()
            data = r.json()
            await _handle_threats(data.get("threats") or [], replace=True,
                                 received_at=received_at, transport="rest",
                                 message_type="snapshot", source_message_ts=data.get("ts"))
            status["mode"] = "rest-fallback"
            status["last_msg"] = status["rest_threats_at"] = time.time()
        except Exception as e:
            log.warning("Neptun REST fallback błąd: %r", e)
        try:
            r = await c.get(config.NEPTUN_ALERTS_URL)
            r.raise_for_status()
            data = r.json()
            if not _alerts_payload_ok(data):
                raise ValueError(f"nieoczekiwany kształt: {str(data)[:80]}")
            status["rest_alerts_at"] = time.time()
            await _handle_alerts(data)
        except Exception as e:
            log.warning("Neptun REST alarmy błąd: %r", e)


async def _rest_poll_for(seconds: float):
    """Przez czas oczekiwania na ponowne połączenie gniazda odpytuje REST co
    NEPTUN_REST_INTERVAL. Wcześniej był jeden odczyt na próbę, czyli przy przerwie
    60 s mapa i alarmy odświeżały się raz na minutę albo rzadziej."""
    deadline = time.monotonic() + seconds
    while True:
        await _rest_fallback_once()
        left = deadline - time.monotonic()
        if left <= 0:
            return
        await asyncio.sleep(min(config.NEPTUN_REST_INTERVAL, left))


_end_task: asyncio.Task | None = None


async def run():
    global _end_task
    try:
        restore_episodes()
    except Exception as e:
        log.warning("odtwarzanie epizodów alarmów: %s", e)
    # nadzorca (main._supervise) może wołać run() ponownie — pętla końców jedna
    if _end_task is None or _end_task.done():
        _end_task = asyncio.create_task(_end_loop())
    await _ws_loop()


def public_state() -> dict:
    """Stan dla frontendu: wszystkie aktywne tracki + ocena PL."""
    stan = {
        "status": {k: status[k] for k in ("connected", "mode", "last_msg")},
        "threats": list(tracks.values()),
        "alert_oblasts": sorted(alert_oblasts),
        "alert_areas": alert_areas,
    }
    sl = slady()
    if sl:                       # pole tylko, gdy jest co pokazać; starsze wydania je pomijają
        stan["slady"] = sl
    return stan
