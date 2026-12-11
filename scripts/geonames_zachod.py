"""Wycina z GeoNames (plik UA.zip) miejscowości 10 zachodnich obwodów Ukrainy dla świadka z kanałów.

Użycie:  py scripts/geonames_zachod.py <ścieżka do UA.zip>
Wynik:   backend/app/miejscowosci_ua_zachod.json

Źródło: GeoNames (geonames.org), licencja CC BY 4.0 — podpis źródła w pliku wyniku i w docs.
Bierzemy tylko miejscowości (klasa P) leżące w granicach frontend/assets/obwody-ua.geojson
i tylko nazwy pisane ukraińskim alfabetem (bez ы/э/ъ/ё, czyli bez form rosyjskich).
Plik wejściowy to dane z zewnątrz: czytamy go jako tekst, nic z niego nie jest wykonywane.
"""
from __future__ import annotations

import io
import json
import re
import sys
import zipfile
from pathlib import Path

KORZEN = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(KORZEN / "backend"))
from app import geo  # noqa: E402

CYRYLICA_UA = re.compile(r"^[А-ЩЬЮЯЄІЇҐа-щьюяєіїґ’'ʼ\- ]+$")


def obwody():
    d = json.loads((KORZEN / "frontend/assets/obwody-ua.geojson").read_text(encoding="utf-8"))
    out = []
    for f in d["features"]:
        g = f["geometry"]
        polys = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
        rings = [[(p[1], p[0]) for p in poly[0]] for poly in polys]
        pts = [x for r in rings for x in r]
        bbox = (min(x[0] for x in pts), max(x[0] for x in pts), min(x[1] for x in pts), max(x[1] for x in pts))
        out.append((f["properties"]["oblast"], rings, bbox))
    return out


def main(zip_path: str) -> None:
    OB = obwody()
    z = zipfile.ZipFile(zip_path)
    wynik = []
    with z.open("UA.txt") as fh:
        for linia in io.TextIOWrapper(fh, encoding="utf-8"):
            k = linia.rstrip("\n").split("\t")
            if len(k) < 15 or k[6] != "P":
                continue
            lat, lon = float(k[4]), float(k[5])
            ob = next((n for n, rings, (a, b, c, d) in OB
                       if a <= lat <= b and c <= lon <= d and any(geo.point_in_ring(lat, lon, r) for r in rings)), None)
            if not ob:
                continue
            nazwy = sorted({n.strip() for n in [k[1]] + k[3].split(",") if n.strip() and CYRYLICA_UA.match(n.strip())})
            if not nazwy:
                continue
            wynik.append([nazwy, round(lat, 5), round(lon, 5), int(k[14] or 0), ob])
    wynik.sort(key=lambda w: (w[4], w[0][0]))
    out = {"zrodlo": "GeoNames (geonames.org), CC BY 4.0; wycinek: scripts/geonames_zachod.py",
           "pola": ["nazwy", "lat", "lon", "ludnosc", "obwod"], "miejscowosci": wynik}
    cel = KORZEN / "backend/app/miejscowosci_ua_zachod.json"
    cel.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(wynik)} miejscowości, {cel.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main(sys.argv[1])
