"""Ślad „ostatni meldunek” (19.12.2026): obiekt, którego źródło przestało podawać blisko Polski, zostaje
na mapie przez 10 minut. Tylko rysunek — nie może dodać punktu ani trafić na listę aktywnych obiektów.

Uruchomienie: python scripts/test_slad_meldunku.py
"""
import asyncio
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
sys.stdout.reconfigure(encoding="utf-8")

from app import config, fusion  # noqa: E402
from app.collectors import neptun  # noqa: E402

fusion.on_state_change = None
bledy = []


def ok(warunek, opis):
    print(("  OK   " if warunek else "  BŁĄD ") + opis)
    if not warunek:
        bledy.append(opis)


TERAZ = time.time()


def obiekt(i, lat=50.2645, lon=23.7531, km=8.8, **kw):
    return {"id": i, "type": "uav", "lat": lat, "lon": lon, "heading": 249, "locality": "Рава-Руська",
            "uncertaintyKm": 4, "straznik_speed": {"jet": False},
            "pl_assessment": {"dist_km": km, "heading_known": True, "inside_pl": False}, **kw}


def czysto():
    neptun.tracks.clear(); neptun._slady.clear(); neptun._zgubione.clear()


czysto()
ok("slady" not in neptun.public_state(), "bez śladów stan nie ma dodatkowego pola")
neptun._zgub(obiekt("a"), TERAZ)
s = neptun.slady(TERAZ)
ok(len(s) == 1 and s[0]["type"] == "uav" and s[0]["lat"] == 50.2645 and s[0]["pl_assessment"]["dist_km"] == 8.8
   and s[0]["locality"] == "Рава-Руська", "ślad ma cały ostatni meldunek — na pełną kartę")
stan = neptun.public_state()
ok(stan["threats"] == [] and len(stan["slady"]) == 1, "ślad NIE jest na liście aktywnych obiektów")
ok(neptun.zgubiony("a") == (TERAZ, 8.8), "wygaszanie punktów liczy się jak dotąd")
ok(len(neptun.slady(TERAZ + 9.9 * 60)) == 1 and neptun.slady(TERAZ + 10.1 * 60) == [], "znika po 10 minutach")

print("Czego nie rysujemy")
for nazwa, o in (("dalej niż 100 km", obiekt("b", km=100.1)), ("sam rejon (areaOnly)", obiekt("b", areaOnly=True)),
                 ("niepewność ponad 25 km („gdzieś w obwodzie”)", obiekt("b", uncertaintyKm=70)),
                 ("bez pozycji", obiekt("b", lat=None)), ("bez odległości", obiekt("b", km=None)),
                 ("uszkodzony rekord", obiekt("b", uncertaintyKm="x"))):
    czysto(); neptun._zgub(o, TERAZ)
    ok(neptun.slady(TERAZ) == [], nazwa)
czysto(); neptun._zgub(None, TERAZ); ok(neptun.slady(TERAZ) == [], "brak obiektu")
czysto(); neptun._zgub(obiekt("c", km=99.9), TERAZ); ok(len(neptun.slady(TERAZ)) == 1, "99,9 km — jest")
czysto(); neptun._zgub(obiekt("d", _receipt={"transport": "ws"}, source_metadata={"x": 1}), TERAZ)
ok(not {"_receipt", "source_metadata"} & set(neptun.slady(TERAZ)[0]), "bez danych technicznych odbioru")

print("Ten sam obiekt pod nowym numerem")
czysto(); neptun._zgub(obiekt("e"), TERAZ); neptun.tracks["f"] = obiekt("f", lat=50.14, lon=23.83)
ok(neptun.slady(TERAZ) == [], "aktywny obiekt tego samego rodzaju 15 km dalej — ślad ukryty")
neptun.tracks["f"] = obiekt("f", lat=50.9, lon=24.8)
ok(len(neptun.slady(TERAZ)) == 1, "aktywny daleko — ślad zostaje")
neptun.tracks["f"] = {**obiekt("f", lat=50.26, lon=23.75), "type": "cruise"}
ok(len(neptun.slady(TERAZ)) == 1, "inny rodzaj obiektu obok — ślad zostaje")

print("Cała droga: wiadomości źródła")
czysto()


async def droga():
    await neptun._dispatch({"type": "remove", "data": {"id": "nieznany"}}, TERAZ)
    neptun.tracks["g"] = obiekt("g")
    await neptun._dispatch({"type": "remove", "data": {"id": "g"}}, TERAZ)
    po = neptun.slady()
    neptun._slady["g"] = neptun._slady["g"]
    neptun._zgubione.pop("g", None); neptun._slady.pop("g", None)     # to samo robi powrót do feedu
    return po

ok([x["id"] for x in asyncio.run(droga())] == ["g"], "„remove” zostawia ślad")
zrodlo = (ROOT / "backend/app/collectors/neptun.py").read_text(encoding="utf-8")
ok('_zgubione.pop(t.get("id"), None)       # wrócił do feedu\n            _slady.pop(t.get("id"), None)' in zrodlo.replace("\r\n", "\n"), "powrót do feedu usuwa ślad")
for plik in ("fusion.py", "powiaty.py", "notify.py"):
    ok("slady" not in (ROOT / "backend/app" / plik).read_text(encoding="utf-8").replace("śladów", ""), f"{plik}: punkty i alarmy nie znają śladów")
app = (ROOT / "frontend/app.js").read_text(encoding="utf-8")
ok(f"const SLAD_MIN = {config.SLAD_MIN};" in app, "ten sam czas w aplikacji i na serwerze")

print("\nBŁĘDY: " + "; ".join(bledy) if bledy else "\nOK: ślad „ostatni meldunek”")
sys.exit(1 if bledy else 0)
