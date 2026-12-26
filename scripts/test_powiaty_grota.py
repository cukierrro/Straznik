#!/usr/bin/env python3
"""Czas dolotu i twardość powiatu dla modułu GROTA (12.12.2026).

21:05 czerwony dla powiatu chełmskiego, człowiek w Lublinie: GROTA porównała dojście
w Lublinie z czasem dolotu do WOJEWÓDZTWA. Serwer podaje teraz w /api/state dla każdego
powiatu z poziomem `eta` (do granicy powiatu) i `twardy` — telefon bierze je dla
powiatu miejsca, z którego GROTA szuka (test_grota_miejsce_alarmu.cjs)."""
import os
import re
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["STRAZNIK_DATA_DIR"] = tmp.name
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from app import config, powiaty  # noqa: E402

bledy = []


def ok(warunek, opis):
    print(("  OK   " if warunek else "  BŁĄD ") + opis)
    if not warunek:
        bledy.append(opis)


TERAZ = datetime(2026, 12, 12, 20, 5, tzinfo=timezone.utc).timestamp()


def sygnal(source, pkt, eta=None, wiek_min=1.0, kurs=None):
    ts = datetime.fromtimestamp(TERAZ, timezone.utc) - timedelta(minutes=wiek_min)
    return {"source": source, "points": pkt, "counted_points": pkt, "ts": ts.isoformat(timespec="seconds"),
            "details": {"eta_border_min": eta, "course": kurs}}


g = powiaty.dla_groty
w = g({"signals": [sygnal("neptun", 0.6, eta=9), sygnal("neptun", 0.3, eta=14, wiek_min=4)],
       "red_key": {"powod": "eta"}}, "high", TERAZ)
ok(w == {"eta": 8, "twardy": True}, f"najkrótszy czas, postarzony o wiek sygnału; czerwony z kluczem = twardy ({w})")
w = g({"signals": [sygnal("neptun", 0.6, eta=9, kurs="presumptive")], "red_key": None}, "high", TERAZ)
ok(w == {"eta": None, "twardy": False}, f"kurs domniemany bez czasu; czerwony bez klucza nie jest twardy ({w})")
w = g({"signals": [sygnal("neptun", 2.0, eta=6, wiek_min=16)]}, "elevated", TERAZ)
ok(w["eta"] is None, "sygnał starszy niż 15 min czasu nie daje")
w = g({"signals": [sygnal("neptun", 2.0, eta=3, wiek_min=5)]}, "elevated", TERAZ)
ok(w["eta"] == 0, "czas nie schodzi poniżej zera")
w = g({"signals": [sygnal("neptun", 1.5), sygnal("rcb", 1.0), sygnal("rss", 3.0)]}, "elevated", TERAZ)
ok(w["twardy"] is (2.5 >= config.POWIATY_PROG_ZOLTY), "żółty: twarde tylko RCB/RSO i obiekty NEPTUN-a wobec progu")
w = g({"signals": [sygnal("neptun", 1.0), sygnal("rss", 3.0)]}, "elevated", TERAZ)
ok(w["twardy"] is False, "żółty z mediów nie jest twardy")
# 26.12.2026: przy granicy próg żółtego 2,0 — twarde 2,0 wystarczają w hrubieszowskim, w Lublinie nie
dwa = {"signals": [sygnal("neptun", 1.0), sygnal("rcb", 1.0), sygnal("rss", 3.0)]}
ok(g(dwa, "elevated", TERAZ, "0604")["twardy"] is True, "przy granicy: twarde 2,0 wobec progu 2,0 — twardy")
ok(g(dwa, "elevated", TERAZ, "0663")["twardy"] is False, "Lublin: twarde 2,0 wobec progu 2,5 — nie twardy")
ok(g(None, "none", TERAZ) == {"eta": None, "twardy": False}, "brak stanu — puste pola")

src = (Path(__file__).resolve().parent.parent / "backend" / "app" / "powiaty.py").read_text(encoding="utf-8")
ok(re.search(r"\*\*dla_groty\(wynik\.get\(t\), l, teraz(, t)?\)", src) is not None,
   "pola trafiają do publicznego słownika powiatów")

if bledy:
    print(f"\nBŁĘDY: {len(bledy)}")
    sys.exit(1)
print("\nWszystko OK")
