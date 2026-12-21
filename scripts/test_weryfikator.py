#!/usr/bin/env python3
"""Weryfikator punktów przy granicy — tryb cienia (10.12.2026, dron nad Wołyniem).

Odtwarza wieczór 10.12: dron w Maniewiczach (117 km od PL) o 18:35, półtorej minuty
później „potwierdzony” punkt w Kowlu. Od 21.12.2026 bez PERUN-a (autor zamyka serwis):
zostają ciągłość trasy, alarmy rejonów, komunikaty Sił Powietrznych i świadek z kanałów."""
import os
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace

tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["STRAZNIK_DATA_DIR"] = tmp.name
KORZEN = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(KORZEN / "backend"))

from app import config, stealth, weryfikator  # noqa: E402

zapis = []
stealth.record = lambda kind, key, data, ts=None: zapis.append((kind, key, dict(data), ts)) or True

T0 = 1_000_000.0
nep = SimpleNamespace(alert_areas=[
    {"w": "raion", "k": "kovelskyi", "n": "Ковельський район", "o": "Волинська область", "l": "red", "s": "x"},
    {"w": "raion", "k": "rivnenskyi", "n": "Рівненський район", "o": "Рівненська область", "l": "red", "s": "x"},
])

maniewicze = {"id": "trk_00435954", "type": "uav", "lat": 51.2945, "lon": 25.5365}
weryfikator.obserwuj(maniewicze, now=T0)
kowel = {"id": "trk_00435963", "type": "uav", "lat": 51.21548, "lon": 24.70077,
         "positionQuality": "confirmed", "heading_source": "reported", "locality": "Ковель",
         "region": "Волинська область", "sourceCount": 2, "confidenceLevel": "high"}
a = {"dist_km": 54.7, "border_voiv": "lubelskie"}
weryfikator.zglos(kowel, a, 0.86, nep, now=T0 + 85)
w = weryfikator._do_zapisu[-1]
assert w["rejon"] == "kovelskyi", w["rejon"]
assert [r["k"] for r in w["alarmy"]["rejony"]] == ["kovelskyi"], w["alarmy"]
assert w["trasa"]["swiezy_trop"] == "trk_00435954"
assert w["trasa"]["swiezy_kmh"] > 2000, w["trasa"]        # 58 km w 85 s

# Ten sam trop drugi raz — bez nowego wpisu.
weryfikator.zglos(kowel, a, 0.9, nep, now=T0 + 90)
assert weryfikator.status["zgloszone"] == 1 and len(weryfikator._do_zapisu) == 1

# Zapis dopiero po SWIADEK_CZEKAJ_S, raz, z czasem punktu, a nie zapisu.
weryfikator.krok(now=T0 + 85 + config.SWIADEK_CZEKAJ_S - 1)
assert zapis == []
weryfikator.krok(now=T0 + 85 + config.SWIADEK_CZEKAJ_S)
weryfikator.krok(now=T0 + 85 + config.SWIADEK_CZEKAJ_S + 60)
assert len(zapis) == 1 and zapis[0][0] == "weryfikator" and zapis[0][3] == T0 + 85, zapis
assert "swiadek" in zapis[0][2] and "pszsu" in zapis[0][2], zapis[0][2]
assert weryfikator.status["zapisane"] == 1 and weryfikator.status["bledy"] == 0

# Poza zakresem: dalej niż WERYF_KM, rakieta, zero punktów — nic nie rejestrujemy.
wlodz = {"id": "trk_00423334", "type": "uav", "lat": 50.85, "lon": 24.32}
n = weryfikator.status["zgloszone"]
weryfikator.zglos({**wlodz, "id": "trk_d"}, {"dist_km": config.WERYF_KM + 1}, 0.5, nep, now=T0 + 1000)
weryfikator.zglos({**wlodz, "id": "trk_r", "type": "missile"}, {"dist_km": 20}, 2.0, nep, now=T0 + 1000)
weryfikator.zglos({**wlodz, "id": "trk_z"}, {"dist_km": 20}, 0.0, nep, now=T0 + 1000)
assert weryfikator.status["zgloszone"] == n

# Wyłącznik.
config.WERYF_WLACZONY = False
weryfikator.zglos({**wlodz, "id": "trk_w"}, {"dist_km": 20}, 0.5, nep, now=T0 + 1100)
assert weryfikator.status["zgloszone"] == n
config.WERYF_WLACZONY = True

# Pamięć ocenionych tropów nie rośnie bez końca, a po 6 godzinach trop można ocenić od nowa.
weryfikator.zglos(kowel, a, 0.9, nep, now=T0 + 85 + 7 * 3600)
assert weryfikator.status["zgloszone"] == n + 1 and len(weryfikator._zgloszone) == 1

# PERUN wycofany 21.12.2026: ani kolektora, ani ustawień, ani podpisu w aplikacji i instrukcjach.
assert not (KORZEN / "backend/app/collectors/perun.py").exists()
assert not [x for x in vars(config) if "PERUN" in x]
for plik in ["backend/app/main.py", "backend/app/collectors/neptun.py", "frontend/index.html", "frontend/i18n.js",
             "docs/index.html", "docs/en.html", "docs/uk.html", "docs/iphone.html", "docs/iphone-en.html"]:
    assert "perun" not in (KORZEN / plik).read_text(encoding="utf-8").lower(), plik

assert stealth.RETENTION_DAYS.get("weryfikator") == 365
print("OK — weryfikator w cieniu bez PERUN-a: Kowel 10.12, zapis po świadku, limity i wyłącznik")
