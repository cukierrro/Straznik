"""SQLite: log sygnałów, próbki ADS-B, subskrypcje push, log powiadomień.

sqlite3 w trybie WAL + krótkie transakcje; wywołania z asyncio przez
asyncio.to_thread nie są konieczne przy tej skali (pojedyncze inserty)."""
import json
import sqlite3
import threading
import time
from datetime import datetime, timedelta, timezone

from . import config

_lock = threading.Lock()
_conn: sqlite3.Connection | None = None

SCHEMA = """
CREATE TABLE IF NOT EXISTS signals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL,
    source TEXT NOT NULL,          -- neptun|adsb|pansa|media|rcb
    event_type TEXT NOT NULL,
    voivodeship TEXT,
    points REAL NOT NULL,
    title TEXT,
    details TEXT,                  -- JSON
    dedup_key TEXT UNIQUE
);
CREATE INDEX IF NOT EXISTS idx_signals_ts ON signals(ts);
CREATE TABLE IF NOT EXISTS adsb_samples (
    ts TEXT NOT NULL,
    voivodeship TEXT NOT NULL,
    mil_count INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_adsb_ts ON adsb_samples(ts);
CREATE TABLE IF NOT EXISTS push_subs (
    endpoint TEXT PRIMARY KEY,
    sub_json TEXT NOT NULL,
    created TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notif_log (
    ts TEXT NOT NULL,
    voivodeship TEXT NOT NULL,
    level TEXT NOT NULL
);
-- ostatnio zgłoszony poziom per województwo. Trwały, bo stan tylko w pamięci
-- powodował po restarcie powtórny alarm trwającego zdarzenia, a po cichym
-- wygaszeniu wyniku — brak alarmu przy kolejnym wzroście (audyt 11.09.2026).
CREATE TABLE IF NOT EXISTS level_state (
    voivodeship TEXT PRIMARY KEY,
    level TEXT NOT NULL,
    ts TEXT NOT NULL
);
-- migawki mapy do przeglądania wstecz (12 h)
CREATE TABLE IF NOT EXISTS snapshots (
    ts TEXT PRIMARY KEY,
    payload TEXT NOT NULL         -- JSON: {threats:[...], aircraft:[...]}
);
CREATE INDEX IF NOT EXISTS idx_snap_ts ON snapshots(ts);
-- strefy PAŻP do odtwarzania w historii (10.10.2026): migawka trzyma tylko
-- klucze aktywnych stref, a geometria i opis leżą tu raz, nie co minutę
CREATE TABLE IF NOT EXISTS zone_defs (
    key TEXT PRIMARY KEY,
    feature TEXT NOT NULL,        -- JSON: Feature bez pól zależnych od chwili
    first_seen TEXT NOT NULL,
    last_seen TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_zone_defs_last ON zone_defs(last_seen);
-- krótkotrwałe obce maszyny mogą pojawić się między migawkami mapy
CREATE TABLE IF NOT EXISTS adsb_watch_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL,
    kind TEXT NOT NULL,
    hex TEXT NOT NULL,
    payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_adsb_watch_ts ON adsb_watch_events(ts);
CREATE TABLE IF NOT EXISTS escalation_shadow_state (
    voivodeship TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    updated TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS escalation_shadow_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL,
    voivodeship TEXT NOT NULL,
    kind TEXT NOT NULL,
    band REAL,
    score REAL NOT NULL,
    qualified REAL,
    payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_escalation_shadow_ts ON escalation_shadow_events(ts);
CREATE TABLE IF NOT EXISTS rcb_reference_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source TEXT NOT NULL,
    source_event_id TEXT NOT NULL,
    detected_at TEXT NOT NULL,
    source_time_raw TEXT,
    source_time_iso TEXT,
    bootstrap INTEGER NOT NULL,
    payload TEXT NOT NULL,
    UNIQUE(source, source_event_id)
);
CREATE INDEX IF NOT EXISTS idx_rcb_reference_detected ON rcb_reference_events(detected_at);
-- G1 (audyt 11.09.2026): każda zmiana poziomu powiadomień ze składem punktów,
-- decyzją i wynikiem doręczenia. notif_log zostaje — z niego liczy się cooldown.
CREATE TABLE IF NOT EXISTS alert_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL,
    voivodeship TEXT NOT NULL,
    old_level TEXT NOT NULL,
    new_level TEXT NOT NULL,
    score REAL,
    own_score REAL,
    decision TEXT NOT NULL,        -- pending|sent|undelivered|cooldown|quiet_repeat|falling|test
    composition TEXT NOT NULL,     -- JSON: skład punktów
    rso_ids TEXT,                  -- JSON: powiązane alerty RSO
    delivery TEXT,                 -- JSON: FCM, Web Push, czasy
    version TEXT,
    powod_czerwonego TEXT          -- JSON fusion.red_key przy czerwonym (od 9.12.2026)
);
CREATE INDEX IF NOT EXISTS idx_alert_log_ts ON alert_log(ts);
-- Alarmy powiatowe (etap 2, 18.11.2026; app/powiaty.py). Osobne tabele, żeby tor
-- województw (level_state, notif_log, alert_log) został nietknięty.
CREATE TABLE IF NOT EXISTS alert_log_pow (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL,
    terc TEXT NOT NULL,            -- TERYT powiatu (4 cyfry)
    nazwa TEXT,
    woj TEXT,
    old_level TEXT NOT NULL,
    new_level TEXT NOT NULL,
    score REAL,
    decision TEXT NOT NULL,        -- dziennik|pending|sent|undelivered|cooldown|quiet_repeat|falling|test
    klucz TEXT,                    -- klucz zdarzenia: poziom|początek sesji alarmowej
    ponowienie TEXT,               -- JSON powodu ponowienia czerwonego albo NULL
    composition TEXT NOT NULL,
    delivery TEXT,
    version TEXT,
    powod_czerwonego TEXT          -- JSON fusion.red_key przy czerwonym (od 9.12.2026)
);
CREATE INDEX IF NOT EXISTS idx_alert_log_pow_ts ON alert_log_pow(ts);
CREATE TABLE IF NOT EXISTS level_state_pow (
    terc TEXT PRIMARY KEY,
    level TEXT NOT NULL,
    ts TEXT NOT NULL
);
-- Chwile powiadomień (albo, przy wyłączonej wysyłce, decyzji „dziennik”) — z nich
-- liczy się cisza powtórki i odstęp, dokładnie jak notif_log województw.
CREATE TABLE IF NOT EXISTS notif_log_pow (
    ts TEXT NOT NULL,
    terc TEXT NOT NULL,
    level TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notif_log_pow ON notif_log_pow(terc, level, ts);
-- Listy powiatów Alertu RCB: z treści RSO (po rso_id) i z gov.pl (po województwie).
CREATE TABLE IF NOT EXISTS rcb_listy_pow (
    klucz TEXT PRIMARY KEY,
    ts TEXT NOT NULL,
    zrodlo TEXT NOT NULL,          -- rso|govpl
    rso_id TEXT,
    woj TEXT,
    powiaty TEXT,                  -- JSON lista TERYT; NULL = całe województwo (gov.pl)
    odwolanie INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_rcb_listy_pow_ts ON rcb_listy_pow(ts);
"""


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def init():
    global _conn
    config.DATA_DIR.mkdir(parents=True, exist_ok=True)
    _conn = sqlite3.connect(config.DB_PATH, check_same_thread=False, timeout=10)
    # Audyt Mikrusa 20.09.2026: jechaliśmy na domyślnych ustawieniach. WAL mieliśmy,
    # reszta to pamięć podręczna i tryb zapisu — przy bazie 26 MB mieści się w RAM,
    # a `synchronous=NORMAL` w trybie WAL nie grozi utratą danych przy awarii
    # aplikacji (tylko przy nagłym zaniku zasilania, i to ostatnich sekund).
    _conn.execute("PRAGMA journal_mode=WAL")
    _conn.execute("PRAGMA synchronous=NORMAL")
    _conn.execute("PRAGMA cache_size=-65536")      # 64 MB
    _conn.execute("PRAGMA mmap_size=268435456")    # 256 MB
    _conn.execute("PRAGMA busy_timeout=10000")
    _conn.execute("PRAGMA temp_store=MEMORY")
    _conn.executescript(SCHEMA)
    _dodaj_kolumny()
    _conn.commit()


# Kolumny dodane po utworzeniu tabel: CREATE TABLE IF NOT EXISTS nie zmienia istniejącej
# tabeli, więc w działającej bazie trzeba je dopisać. ADD COLUMN bez wartości domyślnej
# nie przepisuje wierszy — w SQLite to zmiana samego schematu, natychmiastowa.
_DODANE_KOLUMNY = (
    ("alert_log", "powod_czerwonego", "TEXT"),
    ("alert_log_pow", "powod_czerwonego", "TEXT"),
)


def _dodaj_kolumny() -> None:
    for tabela, kolumna, typ in _DODANE_KOLUMNY:
        jest = {r[1] for r in _conn.execute(f"PRAGMA table_info({tabela})")}
        if kolumna not in jest:
            _conn.execute(f"ALTER TABLE {tabela} ADD COLUMN {kolumna} {typ}")


def add_signal(source: str, event_type: str, voivodeship: str | None, points: float,
               title: str, details: dict, dedup_key: str) -> bool:
    """Zwraca True, jeśli sygnał jest nowy (nie było duplikatu)."""
    with _lock:
        try:
            _conn.execute(
                "INSERT INTO signals (ts, source, event_type, voivodeship, points, title, details, dedup_key)"
                " VALUES (?,?,?,?,?,?,?,?)",
                (now_iso(), source, event_type, voivodeship, points, title,
                 json.dumps(details, ensure_ascii=False), dedup_key),
            )
            _conn.commit()
            return True
        except sqlite3.IntegrityError:
            return False


def last_rso_level(rso_id: str, voivodeship: str) -> int | None:
    """Ostatnio ZAPISANY poziom wpisu RSO w województwie (None = nigdy nie zapisany).

    RSO zmienia stopień alertu w miejscu, pod tym samym id (16.10.2026). Kolektor
    porównuje z tym poziomem, żeby po restarcie nie zgubić zmiany ani jej nie dublować."""
    if _conn is None:
        return None
    with _lock:
        row = _conn.execute(
            "SELECT details FROM signals WHERE source='rcb' AND event_type='rso_alert'"
            " AND voivodeship=? AND (dedup_key=? OR dedup_key LIKE ?)"
            " ORDER BY ts DESC, id DESC LIMIT 1",
            (voivodeship, f"rso:{rso_id}:{voivodeship}", f"rso:{rso_id}:{voivodeship}:%"),
        ).fetchone()
    if not row:
        return None
    try:
        return int((json.loads(row[0]) if row[0] else {}).get("rcb_level") or 1)
    except (ValueError, TypeError):
        return 1


def signals_since(minutes: int) -> list[dict]:
    cutoff = (datetime.now(timezone.utc) - timedelta(minutes=minutes)).isoformat(timespec="seconds")
    with _lock:
        rows = _conn.execute(
            "SELECT id, ts, source, event_type, voivodeship, points, title, details"
            " FROM signals WHERE ts >= ? ORDER BY ts DESC", (cutoff,),
        ).fetchall()
    out = []
    for r in rows:
        out.append({
            "id": r[0], "ts": r[1], "source": r[2], "event_type": r[3],
            "voivodeship": r[4], "points": r[5], "title": r[6],
            "details": json.loads(r[7]) if r[7] else {},
        })
    return out


def events_since(minutes: int, event_types: tuple[str, ...]) -> list[dict]:
    """Sygnały wybranych typów z dłuższego okresu niż okno fuzji.

    Odwołanie alertu RCB działa dłużej niż 60 minut: artykuły opisujące
    odwołany alarm przychodzą godzinami później (13.09.2026 Kurier Lubelski
    o 07:39 o syrenach odwołanych o 04:58)."""
    cutoff = (datetime.now(timezone.utc) - timedelta(minutes=minutes)).isoformat(timespec="seconds")
    marks = ",".join("?" * len(event_types))
    with _lock:
        rows = _conn.execute(
            "SELECT id, ts, source, event_type, voivodeship, points, title, details"
            f" FROM signals WHERE ts >= ? AND event_type IN ({marks}) ORDER BY ts DESC",
            (cutoff, *event_types),
        ).fetchall()
    return [{"id": r[0], "ts": r[1], "source": r[2], "event_type": r[3],
             "voivodeship": r[4], "points": r[5], "title": r[6],
             "details": json.loads(r[7]) if r[7] else {}} for r in rows]


def events_since_between(start: str, end: str, event_types: tuple[str, ...]) -> list[dict]:
    """Sygnały wybranych typów z przedziału [start, end) — do paczki historii."""
    marks = ",".join("?" * len(event_types))
    with _lock:
        rows = _conn.execute(
            "SELECT id, ts, source, event_type, voivodeship, points, title, details"
            f" FROM signals WHERE ts >= ? AND ts < ? AND event_type IN ({marks}) ORDER BY ts DESC",
            (start, end, *event_types),
        ).fetchall()
    return [{"id": r[0], "ts": r[1], "source": r[2], "event_type": r[3],
             "voivodeship": r[4], "points": r[5], "title": r[6],
             "details": json.loads(r[7]) if r[7] else {}} for r in rows]


def recent_signals(limit: int = 200) -> list[dict]:
    with _lock:
        rows = _conn.execute(
            "SELECT id, ts, source, event_type, voivodeship, points, title, details"
            " FROM signals ORDER BY id DESC LIMIT ?", (limit,),
        ).fetchall()
    return [{
        "id": r[0], "ts": r[1], "source": r[2], "event_type": r[3],
        "voivodeship": r[4], "points": r[5], "title": r[6],
        "details": json.loads(r[7]) if r[7] else {},
    } for r in rows]


_adsb_prune_at = 0.0


def add_adsb_samples(probki: list[tuple[str, int]]) -> None:
    """Próbki wszystkich województw jednym zapisem.

    Audyt Mikrusa 20.09.2026: każde województwo miało własny INSERT, własne
    przeszukanie tabeli w poszukiwaniu starych wpisów i własny commit — szesnaście
    zapisów na dysk tam, gdzie wystarczy jeden. Sprzątanie starszych niż 14 dni nie
    musi chodzić co obieg; raz na godzinę wystarczy, bo i tak usuwa te same wiersze.
    """
    global _adsb_prune_at
    if not probki:
        return
    ts = now_iso()
    with _lock:
        _conn.executemany("INSERT INTO adsb_samples (ts, voivodeship, mil_count) VALUES (?,?,?)",
                          [(ts, voiv, count) for voiv, count in probki])
        teraz = time.time()
        if teraz - _adsb_prune_at > 3600:
            _adsb_prune_at = teraz
            cutoff = (datetime.now(timezone.utc) - timedelta(days=14)).isoformat(timespec="seconds")
            _conn.execute("DELETE FROM adsb_samples WHERE ts < ?", (cutoff,))
        _conn.commit()


def add_adsb_sample(voiv: str, count: int):
    add_adsb_samples([(voiv, count)])


def adsb_baseline(voiv: str, days: int) -> float:
    """Średni ruch wojskowy o TEJ PORZE DOBY z ostatnich `days` dni.

    Średnia z całej doby myliłaby noc z dniem: gdy nocą nad regionem nie ma nic,
    a po południu lata kilka maszyn, dobowa średnia wypada tak nisko, że każde
    normalne popołudnie przekracza próg „dwukrotnie więcej niż zwykle”. Porównanie
    godziny z tymi samymi godzinami z poprzednich dni usuwa ten fałszywy alarm.

    Gdy dla danej godziny nie ma jeszcze próbek (świeża instalacja), schodzimy do
    średniej dobowej — lepsza zgrubna wartość niż brak porównania.
    """
    now = datetime.now(timezone.utc)
    cutoff = (now - timedelta(days=days)).isoformat(timespec="seconds")
    hour = f"{now.hour:02d}"
    with _lock:
        row = _conn.execute(
            "SELECT AVG(mil_count) FROM adsb_samples "
            "WHERE voivodeship=? AND ts >= ? AND substr(ts, 12, 2) = ?",
            (voiv, cutoff, hour),
        ).fetchone()
        if row and row[0] is not None:
            return float(row[0])
        row = _conn.execute(
            "SELECT AVG(mil_count) FROM adsb_samples WHERE voivodeship=? AND ts >= ?",
            (voiv, cutoff),
        ).fetchone()
    return float(row[0]) if row and row[0] is not None else 0.0


def add_snapshot(payload: dict, keep_hours: int = 12):
    with _lock:
        _conn.execute("INSERT OR REPLACE INTO snapshots (ts, payload) VALUES (?,?)",
                      (now_iso(), json.dumps(payload, ensure_ascii=False)))
        cutoff = (datetime.now(timezone.utc) - timedelta(hours=keep_hours)).isoformat(timespec="seconds")
        _conn.execute("DELETE FROM snapshots WHERE ts < ?", (cutoff,))
        _conn.commit()


# Definicje stref żyją dłużej niż 12 h historii, bo te same klucze ma archiwum
# migawek (30 dni) — bez definicji nie dałoby się go potem odczytać.
ZONE_DEFS_KEEP_DAYS = 31


def save_zone_defs(defs: dict[str, dict]) -> None:
    """Zapisuje nowe definicje stref i odświeża `last_seen` dla obecnych."""
    if not defs:
        return
    ts = now_iso()
    cutoff = (datetime.now(timezone.utc) - timedelta(days=ZONE_DEFS_KEEP_DAYS)).isoformat(timespec="seconds")
    with _lock:
        _conn.executemany(
            "INSERT OR IGNORE INTO zone_defs (key, feature, first_seen, last_seen) VALUES (?,?,?,?)",
            [(k, json.dumps(f, ensure_ascii=False, separators=(",", ":")), ts, ts)
             for k, f in defs.items()])
        _conn.executemany("UPDATE zone_defs SET last_seen=? WHERE key=?", [(ts, k) for k in defs])
        _conn.execute("DELETE FROM zone_defs WHERE last_seen < ?", (cutoff,))
        _conn.commit()


def zone_defs_since(since_iso: str) -> dict[str, dict]:
    """Definicje stref widzianych od `since_iso` — dla paczki historii."""
    with _lock:
        rows = _conn.execute("SELECT key, feature FROM zone_defs WHERE last_seen >= ?",
                             (since_iso,)).fetchall()
    return {k: json.loads(f) for k, f in rows}


def add_adsb_watch_event(kind: str, aircraft: dict, keep_hours: int = 12):
    """Trwały ślad wejścia/wyjścia obcej maszyny; zero wpływu na punktację."""
    ts = now_iso()
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=keep_hours)).isoformat(timespec="seconds")
    with _lock:
        _conn.execute("INSERT INTO adsb_watch_events (ts, kind, hex, payload) VALUES (?,?,?,?)",
                      (ts, kind, str(aircraft.get("hex") or ""),
                       json.dumps(aircraft, ensure_ascii=False)))
        _conn.execute("DELETE FROM adsb_watch_events WHERE ts < ?", (cutoff,))
        _conn.commit()


def adsb_watch_events(hours: int = 12) -> list[dict]:
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat(timespec="seconds")
    with _lock:
        rows = _conn.execute(
            "SELECT ts, kind, hex, payload FROM adsb_watch_events WHERE ts >= ? ORDER BY ts",
            (cutoff,)).fetchall()
    return [{"ts": r[0], "kind": r[1], "hex": r[2], **json.loads(r[3])} for r in rows]


def snapshot_times(hours: int = 12) -> list[str]:
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat(timespec="seconds")
    with _lock:
        rows = _conn.execute("SELECT ts FROM snapshots WHERE ts >= ? ORDER BY ts",
                             (cutoff,)).fetchall()
    return [r[0] for r in rows]


def snapshot_rows(hours: int = 12) -> list[tuple[str, str]]:
    """Migawki jako surowy tekst JSON — do sklejenia paczki historii bez
    rozpakowywania każdej migawki do obiektów Pythona (public_cache)."""
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat(timespec="seconds")
    with _lock:
        return _conn.execute("SELECT ts, payload FROM snapshots WHERE ts >= ? ORDER BY ts",
                             (cutoff,)).fetchall()


def all_snapshots(hours: int = 12) -> list[dict]:
    """Wszystkie migawki z ostatnich N h w JEDNYM zapytaniu — pod pobranie hurtem
    (`/api/history/bundle`), żeby klient przewijał historię lokalnie zamiast pytać
    serwer o każdą pozycję suwaka."""
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat(timespec="seconds")
    with _lock:
        rows = _conn.execute("SELECT ts, payload FROM snapshots WHERE ts >= ? ORDER BY ts",
                             (cutoff,)).fetchall()
    return [{"ts": r[0], **json.loads(r[1])} for r in rows]


def snapshot_at(ts: str) -> dict | None:
    """Najbliższa migawka nie późniejsza niż podany moment."""
    with _lock:
        row = _conn.execute(
            "SELECT ts, payload FROM snapshots WHERE ts <= ? ORDER BY ts DESC LIMIT 1",
            (ts,)).fetchone()
        if row is None:
            row = _conn.execute(
                "SELECT ts, payload FROM snapshots ORDER BY ts LIMIT 1").fetchone()
    if row is None:
        return None
    return {"ts": row[0], **json.loads(row[1])}


def signals_between(start: str, end: str) -> list[dict]:
    with _lock:
        rows = _conn.execute(
            "SELECT id, ts, source, event_type, voivodeship, points, title, details"
            " FROM signals WHERE ts >= ? AND ts <= ? ORDER BY ts DESC", (start, end)).fetchall()
    return [{"id": r[0], "ts": r[1], "source": r[2], "event_type": r[3],
             "voivodeship": r[4], "points": r[5], "title": r[6],
             "details": json.loads(r[7]) if r[7] else {}} for r in rows]


def add_push_sub(sub: dict, voivodeships: list[str]):
    stored = {**sub, "_voivodeships": sorted(set(voivodeships))}
    with _lock:
        _conn.execute(
            "INSERT OR REPLACE INTO push_subs (endpoint, sub_json, created) VALUES (?,?,?)",
            (sub.get("endpoint", ""), json.dumps(stored), now_iso()),
        )
        _conn.commit()


def remove_push_sub(endpoint: str):
    with _lock:
        _conn.execute("DELETE FROM push_subs WHERE endpoint=?", (endpoint,))
        _conn.commit()


def count_push_subs() -> int:
    with _lock:
        return _conn.execute("SELECT count(*) FROM push_subs").fetchone()[0]


def push_sub_exists(endpoint: str) -> bool:
    with _lock:
        return _conn.execute("SELECT 1 FROM push_subs WHERE endpoint=?", (endpoint,)).fetchone() is not None


def all_push_subs(voivodeship: str | None = None) -> list[dict]:
    with _lock:
        if voivodeship is None:
            rows = _conn.execute("SELECT sub_json FROM push_subs").fetchall()
        else:
            # wstępny filtr w SQL (nazwa w cudzysłowie: „pomorskie” ≠ „zachodniopomorskie”)
            rows = _conn.execute("SELECT sub_json FROM push_subs WHERE instr(sub_json, ?) > 0",
                                 (json.dumps(voivodeship),)).fetchall()
    out = []
    for row in rows:
        sub = json.loads(row[0])
        assigned = sub.pop("_voivodeships", None)
        # Legacy records had no region and must not receive nationwide alerts.
        # The frontend upgrades an existing browser subscription on its next
        # visit, without asking the user for notification permission again.
        if voivodeship is None or (isinstance(assigned, list) and voivodeship in assigned):
            out.append(sub)
    return out


def last_notif(voiv: str, level: str):
    with _lock:
        row = _conn.execute(
            "SELECT MAX(ts) FROM notif_log WHERE voivodeship=? AND level=?",
            (voiv, level),
        ).fetchone()
    return row[0] if row else None


def add_alert_log(*, voivodeship: str, old_level: str, new_level: str, score, own_score,
                  decision: str, composition: list, rso_ids: list, version: str,
                  powod_czerwonego: dict | None = None) -> int:
    with _lock:
        cur = _conn.execute(
            "INSERT INTO alert_log (ts, voivodeship, old_level, new_level, score, own_score,"
            " decision, composition, rso_ids, version, powod_czerwonego)"
            " VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (now_iso(), voivodeship, old_level, new_level, score, own_score, decision,
             json.dumps(composition, ensure_ascii=False), json.dumps(rso_ids), version,
             json.dumps(powod_czerwonego, ensure_ascii=False) if powod_czerwonego else None))
        _conn.commit()
        return cur.lastrowid


def update_alert_log(log_id: int, decision: str, delivery: dict) -> None:
    with _lock:
        _conn.execute("UPDATE alert_log SET decision=?, delivery=? WHERE id=?",
                      (decision, json.dumps(delivery, ensure_ascii=False), log_id))
        _conn.commit()


def alert_log_since(hours: int = 48) -> list[dict]:
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat(timespec="seconds")
    with _lock:
        rows = _conn.execute(
            "SELECT id, ts, voivodeship, old_level, new_level, score, own_score, decision,"
            " composition, rso_ids, delivery, version, powod_czerwonego FROM alert_log"
            " WHERE ts >= ? ORDER BY ts", (cutoff,)).fetchall()
    keys = ("id", "ts", "voivodeship", "old_level", "new_level", "score", "own_score",
            "decision", "composition", "rso_ids", "delivery", "version", "powod_czerwonego")
    out = []
    for r in rows:
        d = dict(zip(keys, r))
        for k in ("composition", "rso_ids", "delivery", "powod_czerwonego"):
            d[k] = json.loads(d[k]) if d[k] else None
        out.append(d)
    return out


def log_notif(voiv: str, level: str):
    with _lock:
        _conn.execute("INSERT INTO notif_log (ts, voivodeship, level) VALUES (?,?,?)",
                      (now_iso(), voiv, level))
        _conn.commit()


def load_levels() -> dict[str, str]:
    """Ostatnio zgłoszone poziomy — odtwarzane po restarcie usługi."""
    with _lock:
        rows = _conn.execute("SELECT voivodeship, level FROM level_state").fetchall()
    return {r[0]: r[1] for r in rows}


def save_level(voiv: str, level: str):
    with _lock:
        _conn.execute(
            "INSERT INTO level_state (voivodeship, level, ts) VALUES (?,?,?)"
            " ON CONFLICT(voivodeship) DO UPDATE SET level=excluded.level, ts=excluded.ts",
            (voiv, level, now_iso()),
        )
        _conn.commit()


# ── powiaty (app/powiaty.py) ─────────────────────────────────────────────────────
def load_levels_pow() -> dict[str, str]:
    with _lock:
        rows = _conn.execute("SELECT terc, level FROM level_state_pow").fetchall()
    return {r[0]: r[1] for r in rows}


def save_level_pow(terc: str, level: str):
    with _lock:
        _conn.execute(
            "INSERT INTO level_state_pow (terc, level, ts) VALUES (?,?,?)"
            " ON CONFLICT(terc) DO UPDATE SET level=excluded.level, ts=excluded.ts",
            (terc, level, now_iso()))
        _conn.commit()


def last_notif_pow(terc: str, level: str):
    with _lock:
        row = _conn.execute("SELECT MAX(ts) FROM notif_log_pow WHERE terc=? AND level=?",
                            (terc, level)).fetchone()
    return row[0] if row else None


def log_notif_pow(terc: str, level: str):
    with _lock:
        _conn.execute("INSERT INTO notif_log_pow (ts, terc, level) VALUES (?,?,?)",
                      (now_iso(), terc, level))
        _conn.commit()


def add_alert_log_pow(*, terc: str, nazwa: str, woj: str, old_level: str, new_level: str,
                      score, decision: str, klucz: str | None, ponowienie: dict | None,
                      composition: list, version: str, powod_czerwonego: dict | None = None) -> int:
    with _lock:
        cur = _conn.execute(
            "INSERT INTO alert_log_pow (ts, terc, nazwa, woj, old_level, new_level, score,"
            " decision, klucz, ponowienie, composition, version, powod_czerwonego)"
            " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (now_iso(), terc, nazwa, woj, old_level, new_level, score, decision, klucz,
             json.dumps(ponowienie, ensure_ascii=False) if ponowienie else None,
             json.dumps(composition, ensure_ascii=False), version,
             json.dumps(powod_czerwonego, ensure_ascii=False) if powod_czerwonego else None))
        _conn.commit()
        return cur.lastrowid


def update_alert_log_pow(log_id: int, decision: str, delivery: dict) -> None:
    with _lock:
        _conn.execute("UPDATE alert_log_pow SET decision=?, delivery=? WHERE id=?",
                      (decision, json.dumps(delivery, ensure_ascii=False), log_id))
        _conn.commit()


def alert_log_pow_since(hours: int = 48) -> list[dict]:
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat(timespec="seconds")
    keys = ("id", "ts", "terc", "nazwa", "woj", "old_level", "new_level", "score", "decision",
            "klucz", "ponowienie", "composition", "delivery", "version", "powod_czerwonego")
    with _lock:
        rows = _conn.execute(f"SELECT {', '.join(keys)} FROM alert_log_pow WHERE ts >= ?"
                             " ORDER BY ts, id", (cutoff,)).fetchall()
    out = []
    for r in rows:
        d = dict(zip(keys, r))
        for k in ("ponowienie", "composition", "delivery", "powod_czerwonego"):
            d[k] = json.loads(d[k]) if d[k] else None
        out.append(d)
    return out


def add_rcb_lista_pow(klucz: str, ts: str, zrodlo: str, rso_id: str | None, woj: str | None,
                      powiaty: list[str] | None, odwolanie: bool) -> bool:
    """Lista powiatów Alertu RCB. False, gdy taki wpis już był (ten sam klucz)."""
    with _lock:
        cur = _conn.execute(
            "INSERT OR IGNORE INTO rcb_listy_pow (klucz, ts, zrodlo, rso_id, woj, powiaty, odwolanie)"
            " VALUES (?,?,?,?,?,?,?)",
            (klucz, ts, zrodlo, rso_id, woj,
             json.dumps(powiaty) if powiaty is not None else None, int(bool(odwolanie))))
        _conn.commit()
        return cur.rowcount > 0


def rcb_listy_pow_since(since_iso: str) -> list[dict]:
    with _lock:
        rows = _conn.execute(
            "SELECT ts, zrodlo, rso_id, woj, powiaty, odwolanie FROM rcb_listy_pow"
            " WHERE ts >= ? ORDER BY ts", (since_iso,)).fetchall()
    return [{"ts": r[0], "zrodlo": r[1], "rso_id": r[2], "woj": r[3],
             "powiaty": json.loads(r[4]) if r[4] else None, "odwolanie": bool(r[5])}
            for r in rows]


def load_escalation_shadow_state(voiv: str) -> dict | None:
    with _lock:
        row = _conn.execute(
            "SELECT payload FROM escalation_shadow_state WHERE voivodeship=?", (voiv,),
        ).fetchone()
    if not row:
        return None
    try:
        return json.loads(row[0])
    except (TypeError, json.JSONDecodeError):
        return None


def save_escalation_shadow_state(voiv: str, payload: dict):
    with _lock:
        _conn.execute(
            "INSERT OR REPLACE INTO escalation_shadow_state"
            " (voivodeship,payload,updated) VALUES (?,?,?)",
            (voiv, json.dumps(payload, ensure_ascii=False), now_iso()),
        )
        _conn.commit()


def log_escalation_shadow_event(voiv: str, kind: str, score: float,
                                qualified: float | None, band: float | None,
                                payload: dict, keep_days: int = 14):
    cutoff = (datetime.now(timezone.utc) - timedelta(days=keep_days)).isoformat(timespec="seconds")
    with _lock:
        _conn.execute(
            "INSERT INTO escalation_shadow_events"
            " (ts,voivodeship,kind,band,score,qualified,payload) VALUES (?,?,?,?,?,?,?)",
            (now_iso(), voiv, kind, band, score, qualified,
             json.dumps(payload, ensure_ascii=False)),
        )
        _conn.execute("DELETE FROM escalation_shadow_events WHERE ts < ?", (cutoff,))
        _conn.commit()


def escalation_shadow_events(hours: int = 48) -> list[dict]:
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat(timespec="seconds")
    with _lock:
        rows = _conn.execute(
            "SELECT ts,voivodeship,kind,band,score,qualified,payload"
            " FROM escalation_shadow_events WHERE ts >= ? ORDER BY ts", (cutoff,),
        ).fetchall()
    return [{"ts": r[0], "voivodeship": r[1], "kind": r[2], "band": r[3],
             "score": r[4], "qualified": r[5], "payload": json.loads(r[6])}
            for r in rows]


def escalation_shadow_events_between(start: str, end: str) -> list[dict]:
    with _lock:
        rows = _conn.execute(
            "SELECT ts,voivodeship,kind,band,score,qualified,payload"
            " FROM escalation_shadow_events WHERE ts >= ? AND ts < ? ORDER BY ts",
            (start, end),
        ).fetchall()
    return [{"ts": r[0], "voivodeship": r[1], "kind": r[2], "band": r[3],
             "score": r[4], "qualified": r[5], "payload": json.loads(r[6])}
            for r in rows]


def snapshots_between(start: str, end: str) -> list[dict]:
    with _lock:
        rows = _conn.execute(
            "SELECT ts,payload FROM snapshots WHERE ts >= ? AND ts < ? ORDER BY ts",
            (start, end),
        ).fetchall()
    return [{"ts": r[0], **json.loads(r[1])} for r in rows]


def add_rcb_reference_event(source: str, source_event_id: str, detected_at: str,
                            source_time_raw: str | None, source_time_iso: str | None,
                            bootstrap: bool, payload: dict, keep_days: int = 30) -> bool:
    cutoff = (datetime.now(timezone.utc) - timedelta(days=keep_days)).isoformat(timespec="seconds")
    with _lock:
        try:
            _conn.execute(
                "INSERT INTO rcb_reference_events"
                " (source,source_event_id,detected_at,source_time_raw,source_time_iso,bootstrap,payload)"
                " VALUES (?,?,?,?,?,?,?)",
                (source, source_event_id, detected_at, source_time_raw, source_time_iso,
                 int(bootstrap), json.dumps(payload, ensure_ascii=False)),
            )
            _conn.execute("DELETE FROM rcb_reference_events WHERE detected_at < ?", (cutoff,))
            _conn.commit()
            return True
        except sqlite3.IntegrityError:
            return False


def rcb_reference_events(hours: int = 24 * 30) -> list[dict]:
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat(timespec="seconds")
    with _lock:
        rows = _conn.execute(
            "SELECT source,source_event_id,detected_at,source_time_raw,source_time_iso,"
            "bootstrap,payload FROM rcb_reference_events WHERE detected_at >= ?"
            " ORDER BY detected_at", (cutoff,),
        ).fetchall()
    return [{"source": r[0], "source_event_id": r[1], "detected_at": r[2],
             "source_time_raw": r[3], "source_time_iso": r[4],
             "bootstrap": bool(r[5]), "payload": json.loads(r[6])} for r in rows]
