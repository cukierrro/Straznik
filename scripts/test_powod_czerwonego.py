# -*- coding: utf-8 -*-
"""Powód czerwonego w dzienniku decyzji (audyt 9.12.2026).

Audyt dwóch czerwonych z 9.12.2026 musiał odtwarzać przyczynę z reguły `fusion.red_key`
na zapisanych polach, bo `alert_log` i `alert_log_pow` trzymały tylko skład punktów.
Teraz każdy zapis przejścia na czerwony niesie `powod_czerwonego`: rodzaj klucza
(rcb3 / eta / blisko) i wpis, który go dał (id sygnału, alert RSO albo trop NEPTUN-a).
Kolumna musi też dojść do ISTNIEJĄCEJ bazy na serwerze — tam tabele już są.

Uruchomienie:  py scripts/test_powod_czerwonego.py
"""
import asyncio
import sqlite3
import sys
import tempfile
import types
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
sys.modules.setdefault("truststore", types.SimpleNamespace(inject_into_ssl=lambda: None))
sys.stdout.reconfigure(encoding="utf-8")
from app import config, db                                          # noqa: E402

bledy = []


def ok(warunek, opis):
    print(("  OK   " if warunek else "  BLAD ") + opis)
    if not warunek:
        bledy.append(opis)


_tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)

print("1. kolumna dochodzi do bazy sprzed zmiany")
STARA = Path(_tmp.name) / "stara.db"
c = sqlite3.connect(STARA)
c.executescript("""
CREATE TABLE alert_log (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL,
  voivodeship TEXT NOT NULL, old_level TEXT NOT NULL, new_level TEXT NOT NULL, score REAL,
  own_score REAL, decision TEXT NOT NULL, composition TEXT NOT NULL, rso_ids TEXT,
  delivery TEXT, version TEXT);
CREATE TABLE alert_log_pow (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL,
  terc TEXT NOT NULL, nazwa TEXT, woj TEXT, old_level TEXT NOT NULL, new_level TEXT NOT NULL,
  score REAL, decision TEXT NOT NULL, klucz TEXT, ponowienie TEXT, composition TEXT NOT NULL,
  delivery TEXT, version TEXT);
INSERT INTO alert_log_pow (ts, terc, old_level, new_level, decision, composition)
  VALUES ('2026-12-09T09:39:15+00:00', '0662', 'none', 'high', 'sent', '[]');
""")
c.commit()
c.close()
config.DB_PATH = STARA
db.init()
for tabela in ("alert_log", "alert_log_pow"):
    kolumny = {r[1] for r in db._conn.execute(f"PRAGMA table_info({tabela})")}
    ok("powod_czerwonego" in kolumny, f"{tabela}: kolumna powod_czerwonego dopisana")
ok(db._conn.execute("SELECT count(*) FROM alert_log_pow").fetchone()[0] == 1, "stary wiersz zachowany")
db.init()
ok(True, "drugie uruchomienie nie próbuje dopisać kolumny jeszcze raz")
db._conn.close()

config.DB_PATH = Path(_tmp.name) / "straznik.db"
db.init()
from app import alert_log, fusion, notify, powiaty                 # noqa: E402

alert_log.ARCHIVE_PATH = Path(_tmp.name) / "archiwum.db"

print("2. red_key wskazuje wpis, który dał klucz")
REF = datetime(2026, 12, 9, 15, 11, 52, tzinfo=timezone.utc)
dron = {"id": 25063, "ts": "2026-12-09T15:11:47+00:00", "source": "neptun", "event_type": "neptun_threat",
        "voivodeship": "lubelskie", "points": 0.5, "title": "Dron",
        "details": {"type": "uav", "course": "known", "heading_source": "source", "dist_km": 50.9,
                    "eta_border_min": 14, "confidence": "high", "source_count": 2,
                    "position_approximate": False, "track_id": "trk_00432894"}}
k = fusion.red_key([dron], REF) or {}
ok(k.get("powod") == "eta", f"powód eta ({k.get('powod')})")
ok(k.get("sygnal_id") == 25063 and k.get("track_id") == "trk_00432894" and k.get("zrodlo") == "neptun",
   f"wpis i trop NEPTUN-a ({k})")
rcb3 = {"id": 9, "ts": "2026-12-09T09:39:10+00:00", "source": "rcb", "event_type": "rso_alert",
        "voivodeship": "lubelskie", "points": 4.5, "title": "Alert RCB",
        "details": {"rcb_level": 3, "rso_id": "23584742"}}
k = fusion.red_key([dron, rcb3], REF) or {}
ok(k.get("powod") == "rcb3" and k.get("rso_id") == "23584742" and k.get("sygnal_id") == 9,
   f"alert RSO wskazany numerem ({k})")
ok(fusion.red_key([dict(rcb3, details={"rcb_level": 1, "rso_id": "1"})], REF) is None,
   "RCB 1. stopnia nadal bez klucza")

print("3. dziennik województw: czerwony z powodem")


async def _fcm(*a, **k):
    return True


async def _web(*a, **k):
    return 1


async def _nic(*a, **k):
    return None

notify.send_fcm, notify.send_webpush = _fcm, _web
notify.send_ntfy = notify.send_telegram = _nic
config.PRODUCTION = True
fusion.on_level_change = notify.notify_level
fusion.on_state_change = None


async def scenariusz():
    db.add_signal("rcb", "rso_alert", "lubelskie", 4.5, "Alert RCB (RSO): znajdź bezpieczne miejsce",
                  {"rso_id": "23584742", "rcb_level": 3}, "rso:23584742:lubelskie")
    await fusion.reevaluate()
    for _ in range(20):
        await asyncio.sleep(0)

asyncio.run(scenariusz())
czerwone = [w for w in db.alert_log_since(1) if w["voivodeship"] == "lubelskie" and w["new_level"] == "high"]
ok(len(czerwone) == 1, f"jeden wpis czerwonego dla lubelskiego ({len(czerwone)})")
p = (czerwone[0] if czerwone else {}).get("powod_czerwonego") or {}
ok(p.get("powod") == "rcb3" and p.get("rso_id") == "23584742" and p.get("sygnal_id"),
   f"powód zapisany z numerem RSO i wpisem ({p})")
st = {"score": 0.4, "own_score": 0.4, "signals": [], "red_key": None}
rid = alert_log.record_transition("lubelskie", "high", "none", st, "falling")
w = {x["id"]: x for x in db.alert_log_since(1)}.get(rid) or {}
ok(rid and w.get("powod_czerwonego") is None, "spadek bez powodu czerwonego")
st = {"score": 3.0, "own_score": 3.0, "signals": [], "red_key": {"powod": "eta"}}
rid = alert_log.record_transition("podlaskie", "none", "elevated", st, "pending")
w = {x["id"]: x for x in db.alert_log_since(1)}.get(rid) or {}
ok(rid and w.get("powod_czerwonego") is None, "żółty nie zapisuje klucza, nawet gdy stan go ma")

print("4. dziennik powiatów: czerwony z powodem")
terc = next(iter(powiaty.powiaty()))
klucz = {"powod": "eta", "opis": "obiekt 14 min od granicy", "sygnal_id": 25063, "track_id": "trk_00432894"}
lid = powiaty._zapisz(terc, "elevated", "high", {"score": 4.4, "signals": [dron], "red_key": klucz}, "dziennik")
r = {x["id"]: x for x in db.alert_log_pow_since(1)}.get(lid) or {}
ok(r.get("powod_czerwonego") == klucz, f"powód w alert_log_pow ({r.get('powod_czerwonego')})")
lid = powiaty._zapisz(terc, "high", "elevated", {"score": 3.0, "signals": [], "red_key": klucz}, "falling")
r = {x["id"]: x for x in db.alert_log_pow_since(1)}.get(lid) or {}
ok(lid and r.get("powod_czerwonego") is None, "zejście z czerwonego bez powodu")

print()
if bledy:
    print(f"BŁĘDY: {len(bledy)}")
    sys.exit(1)
print("OK — powód czerwonego zapisany w obu dziennikach, także w starej bazie")
