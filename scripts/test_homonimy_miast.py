#!/usr/bin/env python3
"""Homonimy miast w punktacji NEPTUN-a (10.12.2026, dron nad Wołyniem).

Odtwarza dwa punkty NEPTUN-a z 10.12 wieczorem, które dały wszystkie żółte:
Kowel „potwierdzony” (trk_00435963) i „Рівне” we wsi pod Lubomlem (trk_00435984)."""
import asyncio
import os
import sys
import tempfile
from pathlib import Path

tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["STRAZNIK_DATA_DIR"] = tmp.name
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from app import config, fusion, stealth  # noqa: E402
from app.collectors import neptun  # noqa: E402

zapis = []
stealth.record = lambda kind, key, data, ts=None: zapis.append((kind, key, data)) or True
wejscia = []


async def ingest(**k):
    wejscia.append(k)
    return True

fusion.ingest = ingest

kowel = {"id": "trk_00435963", "type": "uav", "lat": 51.21548, "lon": 24.70077, "heading": 270,
         "positionQuality": "confirmed", "confidenceLevel": "high", "sourceCount": 2,
         "lifecycle": "active", "count": 1, "locality": "Ковель", "region": "Волинська область"}
rivne_wies = {"id": "trk_00435984", "type": "uav", "lat": 51.253, "lon": 23.957, "heading": 259,
              "positionQuality": "approx", "destination": True, "confidenceLevel": "high",
              "sourceCount": 2, "lifecycle": "active", "count": 1, "uncertaintyKm": 25,
              "locality": "Рівне", "region": "Волинська область"}
rivne_miasto = {**rivne_wies, "id": "trk_miasto", "lat": 50.6199, "lon": 26.2516,
                "region": "Рівненська область", "positionQuality": "confirmed", "destination": None}

# Kowel „potwierdzony” zostaje dokładnym punktem: ×0,5 dla punktów katalogowych
# opóźniało w przeliczeniu 10.11–10.12 czerwony 04.12 o 4 min i 57 żółtych powiatów (mediana 4 min).
k = neptun._evaluate(dict(kowel))
assert k["straznik_position"]["quality"] == "point", k["straznik_position"]
assert neptun.homonim_miasta(kowel) is None

# B. Homonim: „Рівне” 170 km od miasta → bez punktów, wpis w cieniu.
assert neptun.homonim_miasta(rivne_wies)["nazwa"] == "Рівне"
assert neptun.homonim_miasta(rivne_wies)["km_od_miasta"] > 150
assert neptun.homonim_miasta(rivne_miasto) is None          # samo miasto — w porządku
assert neptun.homonim_miasta({**rivne_wies, "locality": "Любомль"}) is None   # Luboml jest obok
assert neptun.homonim_miasta({**rivne_wies, "locality": None}) is None
# Okolica miasta to nie homonim: punkt „Дрогобич” 35 km od miasta (17.11, prawdziwy atak).
assert neptun.homonim_miasta({"locality": "Дрогобич", "lat": 49.35196 - 0.315, "lon": 23.51121}) is None
assert neptun.homonim_miasta({**rivne_wies, "locality": 123}) is None

w = neptun._evaluate(dict(rivne_wies))
assert w["pl_assessment"] and w["pl_assessment"]["toward_pl"], w["pl_assessment"]
asyncio.run(neptun._maybe_signal(w))
assert wejscia == [], wejscia
assert [z[0] for z in zapis] == ["neptun_homonim"], zapis
assert zapis[0][2]["track_id"] == "trk_00435984" and zapis[0][2]["nazwa"] == "Рівне"
assert neptun.status.get("homonimy") == 1

# Wyłącznik: ten sam punkt znów punktuje.
config.NEPTUN_HOMONIMY_WLACZONE = False
assert neptun.homonim_miasta(rivne_wies) is None
asyncio.run(neptun._maybe_signal(neptun._evaluate(dict(rivne_wies, id="trk_x"))))
assert wejscia, "bez wyłącznika homonimów punkt powinien wejść do fuzji"
# Ten punkt (12,6 km od granicy) przechodzi przez weryfikator w cieniu — bez błędów.
from app import weryfikator  # noqa: E402
assert weryfikator.status["zgloszone"] == 1 and weryfikator.status["bledy"] == 0, weryfikator.status
assert wejscia[-1]["points"] > 0
config.NEPTUN_HOMONIMY_WLACZONE = True

# Retencja cienia ustawiona (nie domyślne dwa lata).
assert stealth.RETENTION_DAYS.get("neptun_homonim") == 365

print("OK — homonim miasta bez punktów, Kowel bez zmian (10.12.2026)")
