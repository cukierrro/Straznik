#!/usr/bin/env python3
"""Weryfikator punktów przy granicy — tryb cienia (10.12.2026, dron nad Wołyniem).

Odtwarza wieczór 10.12: dron w Maniewiczach (117 km od PL) o 18:35, półtorej minuty
później „potwierdzony” punkt w Kowlu, którego PERUN nie miał."""
import os
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace

tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["STRAZNIK_DATA_DIR"] = tmp.name
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from app import config, stealth, weryfikator  # noqa: E402
from app.collectors import perun  # noqa: E402

# Wynik weryfikatora czeka na świadka z kanałów (SWIADEK_CZEKAJ_S) — to opóźnienie sprawdza
# test_swiadek.py; tu liczą się werdykty, więc zapis od razu.
config.SWIADEK_CZEKAJ_S = 0
zapis = []
stealth.record = lambda kind, key, data, ts=None: zapis.append((kind, key, dict(data))) or True

T0 = 1_000_000.0
nep = SimpleNamespace(alert_areas=[
    {"w": "raion", "k": "kovelskyi", "n": "Ковельський район", "o": "Волинська область", "l": "red", "s": "x"},
    {"w": "raion", "k": "rivnenskyi", "n": "Рівненський район", "o": "Рівненська область", "l": "red", "s": "x"},
])
per = SimpleNamespace(status={"ok": True, "last": T0}, ostatnie={})

maniewicze = {"id": "trk_00435954", "type": "uav", "lat": 51.2945, "lon": 25.5365}
weryfikator.obserwuj(maniewicze, now=T0)
kowel = {"id": "trk_00435963", "type": "uav", "lat": 51.21548, "lon": 24.70077,
         "positionQuality": "confirmed", "heading_source": "reported", "locality": "Ковель",
         "region": "Волинська область", "sourceCount": 2, "confidenceLevel": "high"}
a = {"dist_km": 54.7, "border_voiv": "lubelskie"}
per.status["last"] = T0 + 85
weryfikator.zglos(kowel, a, 0.86, nep, per, now=T0 + 85)
w = weryfikator._oczekujace["trk_00435963"]
assert w["rejon"] == "kovelskyi", w["rejon"]
assert [r["k"] for r in w["alarmy"]["rejony"]] == ["kovelskyi"], w["alarmy"]
assert w["trasa"]["swiezy_trop"] == "trk_00435954"
assert w["trasa"]["swiezy_kmh"] > 2000, w["trasa"]        # 58 km w 85 s
assert w["perun_dostepny"] is True

# Ten sam trop drugi raz — bez nowego wpisu.
weryfikator.zglos(kowel, a, 0.9, nep, per, now=T0 + 90)
assert weryfikator.status["zgloszone"] == 1

# PERUN nie ma Kowla przez 180 s → niepotwierdzony.
weryfikator.krok(per, now=T0 + 85 + 100)
assert "trk_00435963" in weryfikator._oczekujace
weryfikator.krok(per, now=T0 + 85 + config.WERYF_CZEKAJ_S)
assert zapis[-1][0] == "weryfikator" and zapis[-1][2]["werdykt"] == "niepotwierdzony", zapis[-1]
assert weryfikator.status["niepotwierdzone"] == 1

# Prawdziwy dron przy Włodzimierzu (05.12): PERUN ma go po 20 s, 10 km dalej → potwierdzony.
wlodz = {"id": "trk_00423334", "type": "uav", "lat": 50.85, "lon": 24.32}
weryfikator.zglos(wlodz, {"dist_km": 22.0, "border_voiv": "lubelskie"}, 0.57, nep, per, now=T0 + 400)
per.ostatnie = {"trk_00423334": {"lat": 50.90, "lon": 24.45, "miejscowosc": "Włodzimierz", "dist_pl_km": 12.5}}
weryfikator.krok(per, now=T0 + 420)
v = zapis[-1][2]
assert v["werdykt"] == "potwierdzony" and v["perun_s"] == 20.0 and 5 < v["perun_km"] < 15, v

# PERUN ma ten trop, ale daleko → sprzeczny.
weryfikator.zglos({**wlodz, "id": "trk_s"}, {"dist_km": 22.0}, 0.5, nep, per, now=T0 + 500)
per.ostatnie["trk_s"] = {"lat": 51.29, "lon": 25.53}
weryfikator.krok(per, now=T0 + 505)
assert zapis[-1][2]["werdykt"] == "sprzeczny"

# PERUN niedostępny w chwili zgłoszenia → osobny werdykt, nie „niepotwierdzony”.
per.status = {"ok": False, "last": T0}
weryfikator.zglos({**wlodz, "id": "trk_n"}, {"dist_km": 22.0}, 0.5, nep, per, now=T0 + 900)
weryfikator.krok(per, now=T0 + 900 + config.WERYF_CZEKAJ_S)
assert zapis[-1][2]["werdykt"] == "perun_niedostepny"

# Poza zakresem: dalej niż WERYF_KM, rakieta, zero punktów — nic nie rejestrujemy.
n = weryfikator.status["zgloszone"]
weryfikator.zglos({**wlodz, "id": "trk_d"}, {"dist_km": config.WERYF_KM + 1}, 0.5, nep, per, now=T0 + 1000)
weryfikator.zglos({**wlodz, "id": "trk_r", "type": "missile"}, {"dist_km": 20}, 2.0, nep, per, now=T0 + 1000)
weryfikator.zglos({**wlodz, "id": "trk_z"}, {"dist_km": 20}, 0.0, nep, per, now=T0 + 1000)
assert weryfikator.status["zgloszone"] == n

# Wyłącznik.
config.WERYF_WLACZONY = False
weryfikator.zglos({**wlodz, "id": "trk_w"}, {"dist_km": 20}, 0.5, nep, per, now=T0 + 1100)
assert weryfikator.status["zgloszone"] == n
config.WERYF_WLACZONY = True

# PERUN odpytywany częściej, gdy NEPTUN ma obiekt blisko granicy.
from app.collectors import neptun  # noqa: E402
neptun.tracks.clear()
assert perun.odstep() == config.PERUN_INTERVAL
neptun.tracks["x"] = {"pl_assessment": {"dist_km": 120.0}}
assert perun.odstep() == min(config.PERUN_INTERVAL_BLISKO, config.PERUN_INTERVAL)
assert config.PERUN_INTERVAL_BLISKO >= 2          # limit PERUN-a 60/min — nie na samej granicy

assert stealth.RETENTION_DAYS.get("weryfikator") == 365
print("OK — weryfikator w cieniu: Kowel 10.12 niepotwierdzony, Włodzimierz 05.12 potwierdzony")
