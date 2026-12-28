# -*- coding: utf-8 -*-
"""Klucz czerwonego a obiekt, który zniknął z mapy (decyzja usera 28.12.2026).

28.12 17:52 UTC czerwony w lubelskim dała „rakieta manewrująca” z jednego meldunku (Kowel, 54,7 km,
pozycja rejonowa), której NEPTUN już nie pokazywał; 05.12 03:51 i 03:53 to samo 11–13 min po zniknięciu.
Obiekt zgubiony dalej niż NEPTUN_LOST_EXEMPT_KM od granicy nie otwiera czerwonego. Bliżej zostaje,
bo NEPTUN gubi obiekty wlatujące nad Polskę (27.12 06:54 dron 12,5 km). Obiekt na mapie — po staremu.
Sprawdza też, że produkcyjne ścieżki (compute_state, powiaty.oblicz, ponowienie) podają `lost`.

Uruchomienie:  py scripts/test_czerwony_zgubiony.py
"""
import re
import sys
import types
from datetime import datetime, timezone
from pathlib import Path

KORZEN = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(KORZEN / "backend"))
sys.modules.setdefault("truststore", types.SimpleNamespace(inject_into_ssl=lambda: None))
dotenv_stub = types.ModuleType("dotenv")
dotenv_stub.load_dotenv = lambda *_a, **_k: None
sys.modules.setdefault("dotenv", dotenv_stub)
from app import config, fusion  # noqa: E402
sys.stdout.reconfigure(encoding="utf-8")

bledy = []


def ok(warunek, opis):
    print(("OK   " if warunek else "BLAD ") + opis)
    if not warunek:
        bledy.append(opis)


REF = datetime(2026, 12, 28, 17, 52, 6, tzinfo=timezone.utc)
ZNIKNAL = datetime(2026, 12, 28, 17, 44, 0, tzinfo=timezone.utc).timestamp()


def sygnal(tid="trk_00480755", **zmiany):
    d = {"track_id": tid, "type": "missile", "course": "unknown", "heading_source": "unknown",
         "lat": 51.0, "lon": 24.4, "dist_km": 40.0, "eta_border_min": 1, "confidence": "high",
         "source_count": 3, "uncertainty_km": 4, "position_approximate": False, "position_quality": "confirmed"}
    d.update(zmiany)
    return {"id": 29958, "ts": "2026-12-28T17:41:07+00:00", "source": "neptun", "event_type": "neptun_threat",
            "voivodeship": "lubelskie", "points": 0.3, "title": "Rakieta", "details": d}


def zgubiony(km):
    return lambda tid: (ZNIKNAL, km) if tid == "trk_00480755" else None


bazowy = sygnal()
ok(fusion.red_key([bazowy], REF) is not None, "bez dostawcy `lost` (historia, testy) — po staremu: klucz jest")
ok(fusion.red_key([bazowy], REF, lost=lambda tid: None) is not None, "obiekt na mapie — klucz jest")
ok(fusion.red_key([bazowy], REF, lost=zgubiony(54.7)) is None,
   "28.12: zniknął 54,7 km od granicy — bez klucza")
ok(fusion.red_key([bazowy], REF, lost=zgubiony(148.9)) is None, "05.12: zniknął ok. 150 km od granicy — bez klucza")
ok(fusion.red_key([bazowy], REF, lost=zgubiony(None)) is None, "zniknął, odległość nieznana — bez klucza (jak lost_weight)")
ok(fusion.red_key([sygnal(type="uav", dist_km=12.5)], REF, lost=zgubiony(12.5)) is not None,
   "27.12 06:54: dron zgubiony 12,5 km od granicy — klucz zostaje (wyjątek)")
ok(fusion.red_key([bazowy], REF, lost=zgubiony(config.NEPTUN_LOST_EXEMPT_KM)) is not None,
   f"zgubiony równo {config.NEPTUN_LOST_EXEMPT_KM:g} km — klucz zostaje")
ok(fusion.red_key([bazowy, sygnal(tid="trk_inny", dist_km=30.0)], REF, lost=zgubiony(54.7)) is not None,
   "inny obiekt na mapie nadal daje klucz")


def wybuch(tid):
    raise RuntimeError("awaria dostawcy")


ok(fusion.red_key([bazowy], REF, lost=wybuch) is not None, "awaria dostawcy `lost` nie gasi czerwonego")

# Produkcyjne ścieżki podają dostawcę (na żywo) — inaczej reguła nie działałaby nigdzie poza testem.
kod = (KORZEN / "backend" / "app" / "fusion.py").read_text(encoding="utf-8")
pow_ = (KORZEN / "backend" / "app" / "powiaty.py").read_text(encoding="utf-8")
ok(re.search(r"klucz = \(red_key\(st\[\"signals\"\], ref, lost=lost_provider if live else None\)", kod) is not None,
   "compute_state: województwa liczą klucz z `lost` na żywo")
ok(re.search(r"red_key\(\[s\], teraz, lost=lost_provider\)", kod) is not None, "ponowienie alarmu: obiekty z `lost`")
ok(re.search(r"fusion\.red_key\(st\[\"signals\"\], ref, lost=lost\)", pow_) is not None, "powiaty: klucz z `lost`")
ok("lost=fusion.lost_provider" in pow_, "powiaty na żywo dostają neptun.zgubiony")

if bledy:
    print(f"\nBLĘDY ({len(bledy)})")
    sys.exit(1)
print("\nOK: zgubiony obiekt dalej niż wyjątek nie otwiera czerwonego, bliżej i na mapie — po staremu.")
