# -*- coding: utf-8 -*-
"""Podgląd trybu cienia „możliwy odrzutowy” (27.12.2026) — TYLKO ODCZYT dziennika obserwacji.

Uruchomienie: python3 scripts/raport_cien_odrzutowy.py <obserwacje.db> [dni=7]
Baza otwierana w trybie read-only (URI mode=ro), nic nie jest zapisywane.
Kod wyjścia: 0 — odczyt udany (także gdy brak wpisów), 1 — błąd odczytu.
"""
import json
import sqlite3
import sys
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    if len(sys.argv) < 2:
        print(__doc__)
        return 1
    sciezka = Path(sys.argv[1]).resolve()
    dni = float(sys.argv[2]) if len(sys.argv) > 2 else 7.0
    od = (datetime.now(timezone.utc) - timedelta(days=dni)).isoformat(timespec="seconds")
    try:
        conn = sqlite3.connect(f"{sciezka.as_uri()}?mode=ro", uri=True)
        rows = conn.execute("SELECT ts, key, data FROM obs WHERE kind='cien_odrzutowy' AND ts>=? ORDER BY ts",
                            (od,)).fetchall()
    except sqlite3.Error as exc:
        print(f"błąd odczytu: {exc}")
        return 1
    fazy = Counter(k.split(":", 1)[0] for _, k, _ in rows)
    print(f"Wpisy z {dni:g} dni: {dict(fazy)}")
    po = {}
    for ts, key, data in rows:
        d = json.loads(data)
        if d.get("faza") == "po":
            po[d.get("trop")] = d
    for ts, key, data in rows:
        d = json.loads(data)
        if d.get("faza") != "kandydat":
            continue
        o, lan = d.get("odcinek") or {}, d.get("lancuch") or {}
        p = po.get(d.get("trop")) or {}
        print(f"{ts} {d.get('trop')} {d.get('powod')}: {o.get('kmh')} km/h (dolna {o.get('kmh_dolna')}),"
              f" łańcuch dolna {lan.get('kmh_dolna')}, {d.get('dist_pl_km')} km od PL ({d.get('woj')}),"
              f" Strażnik {d.get('straznik')}, hipoteza={d.get('hipoteza_polaczenia')},"
              f" potem: {p.get('poziom_na_starcie')} → {p.get('poziom_max')}, najbliżej {p.get('dist_min_km')} km")
    return 0


if __name__ == "__main__":
    sys.exit(main())
