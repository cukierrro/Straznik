#!/usr/bin/env python3
"""Niepewna pozycja rosyjskiej/białoruskiej maszyny nad innym państwem (11.12.2026).

IŁ-62 RA-86561 (hex 155221, lot RFF15403) „schodził” na 533 m pod Winnicą. Mapa ma go
pokazać wyszarzonego z opisem, a nie jak prawdziwą rosyjską maszynę nad Ukrainą."""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from app.collectors import adsb  # noqa: E402

IL62 = {"hex": "155221", "flight": "15403", "t": "IL62", "r": "RA-86561",
        "lat": 49.525669, "lon": 28.149348, "alt_baro": 1750}

n = adsb.niepewna_pozycja
assert n(IL62, 49.525669, 28.149348) == "obca_nad_panstwem"          # pod Winnicą
assert n(IL62, 50.552192, 29.503265) == "obca_nad_panstwem"          # pierwsza pozycja 13:30
assert n(IL62, 55.75, 37.62) is None                                 # Moskwa
assert n(IL62, 44.95, 34.10) is None                                 # okupowany Krym
assert n(IL62, 48.0, 37.8) is None                                   # wschód Ukrainy (front)
assert n(IL62, 54.72, 20.50) is None                                 # obwód królewiecki
assert n(IL62, 55.5, 19.0) is None                                   # Bałtyk, wody międzynarodowe
assert n(IL62, 52.23, 21.01) == "obca_nad_panstwem"                  # Warszawa
assert n({"hex": "510123", "r": "EW-001PA"}, 54.69, 25.28) == "obca_nad_panstwem"   # BY nad Wilnem
assert n({"hex": "510123", "r": "EW-001PA"}, 53.9, 27.56) is None                   # Mińsk
assert n({"hex": "ae1238", "r": "03-3127"}, 49.5, 28.1) is None                    # C-17 USA
assert n({"hex": "zzz", "r": "RA-12345"}, 49.5, 28.1) == "obca_nad_panstwem"        # sama rejestracja

c = adsb._classify(dict(IL62))
assert c is not None and c["niepewna"] == "obca_nad_panstwem", c
c = adsb._classify({"hex": "ae1238", "flight": "RCH130", "t": "C17", "lat": 50.1, "lon": 22.0})
assert c is not None and "niepewna" not in c, c

# Mapa: szara ikona i kółko, opis w karcie po polsku, angielsku i ukraińsku.
js = (ROOT / "frontend" / "app.js").read_text(encoding="utf-8")
assert re.search(r'"icon-opacity":\s*\["case",\s*\["==",\s*\["get",\s*"niepewna"\],\s*true\],\s*0\.4', js)
assert re.search(r'"circle-color":\s*\["case",\s*\["==",\s*\["get",\s*"niepewna"\]', js)
assert js.count("niepewna: !!p.niepewna") == 2                     # na żywo i w historii
assert "Niepewna pozycja: przestrzeń powietrzna tego państwa jest zamknięta" in js
assert "Uncertain position: this country's airspace is closed" in js
assert "Непевна позиція" in js
print("OK — IŁ-62 nad Ukrainą wyszarzony, Krym/Rosja/Bałtyk bez zmian")
