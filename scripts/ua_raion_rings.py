#!/usr/bin/env python3
"""Odległość rejonów zachodniej Ukrainy od woj. lubelskiego i podkarpackiego (km).

Do kolektora cienia `backend/app/rejony_ua.py` (decyzja usera 12.12.2026, próba
na tydzień). Dziś alarm obwodu liczy się z odległością CAŁEGO obwodu: 12.12 o 18:59
alarm w rejonie kamieńsko-koszyrskim (przy Białorusi) dał Lubelskiemu pełny punkt
„przy granicy”, choć do Polski było kilkadziesiąt kilometrów. Ten skrypt liczy
najkrótszą odległość wielokąta każdego rejonu od wielokąta województwa.

Dane z repozytorium, bez pobierania: frontend/assets/rejony-ua-v1.geojson
(geoBoundaries ADM2, uproszczone ~300–400 m) i frontend/assets/wojewodztwa.geojson.
Zaokrąglenie do 5 km jak w config.UA_ALERT_OBLASTS — granice z dwóch źródeł nie
leżą idealnie na sobie, więc „0” znaczy „styka się albo prawie”.
Wymaga `shapely`.

    py scripts/ua_raion_rings.py            # zapisuje backend/app/rejony_ua_odleglosci.json
    py scripts/ua_raion_rings.py --check    # porównuje z plikiem (kod wyjścia 1 przy różnicy)
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

from shapely.geometry import shape
from shapely.ops import transform, unary_union

ROOT = Path(__file__).resolve().parent.parent
REJONY = ROOT / "frontend" / "assets" / "rejony-ua-v1.geojson"
WOJ = ROOT / "frontend" / "assets" / "wojewodztwa.geojson"
OUT = ROOT / "backend" / "app" / "rejony_ua_odleglosci.json"
VOIVS = ("lubelskie", "podkarpackie")
LAT0 = 50.0
KM_LON = 111.32 * math.cos(math.radians(LAT0))


def _km(a, b) -> float:
    to_km = lambda x, y: (x * KM_LON, y * 111.32)
    return transform(to_km, a).distance(transform(to_km, b))


def zmierz() -> dict:
    sys.path.insert(0, str(ROOT / "backend"))
    from app import config  # noqa: E402

    woj = {}
    for f in json.loads(WOJ.read_text(encoding="utf-8"))["features"]:
        n = f["properties"].get("nazwa")
        if n in VOIVS:
            g = shape(f["geometry"]).buffer(0)
            woj[n] = unary_union([woj[n], g]) if n in woj else g
    out = {}
    for f in json.loads(REJONY.read_text(encoding="utf-8"))["features"]:
        pr = f["properties"]
        if pr.get("o") not in config.UA_ALERT_OBLASTS:
            continue
        g = shape(f["geometry"]).buffer(0)
        out[pr["k"]] = {"o": pr["o"], **{v: int(round(_km(woj[v], g) / 5) * 5) for v in VOIVS}}
    return dict(sorted(out.items(), key=lambda kv: (kv[1]["o"], kv[0])))


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    nowe = zmierz()
    if "--check" in sys.argv:
        stare = json.loads(OUT.read_text(encoding="utf-8"))
        if stare != nowe:
            print("RÓŻNICA między plikiem a geometrią — uruchom bez --check")
            return 1
        print(f"OK, {len(nowe)} rejonów")
        return 0
    OUT.write_text(json.dumps(nowe, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    for k, d in nowe.items():
        print(f"{d['o']:18} {k:22} {d['lubelskie']:5d} {d['podkarpackie']:5d}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
