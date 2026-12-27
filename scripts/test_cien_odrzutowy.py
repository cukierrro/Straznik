# -*- coding: utf-8 -*-
"""„Możliwy odrzutowy” w trybie cienia (27.12.2026) — backend/app/cien_odrzutowy.py.

Tło: 26.12.2026 dron pod Hrubieszowem leciał ok. 400–600 km/h, a Strażnik liczył 180 km/h.
Cień liczy prędkość z kolejnych meldunków i tylko zapisuje kandydatów. Sprawdzamy:
1. Zwykły Shahed 180 km/h z szumem pozycji ±4–10 km (uncertaintyKm zgodne z szumem)
   NIE daje kandydata — w wielu losowaniach i przy nierównych odstępach meldunków.
2. Sekwencja ~450 km/h na kilku meldunkach daje kandydata (meldunki co 2 i co 3 min).
3. Jeden skok pozycji rejonowej (do przodu, i skok z powrotem) nie daje kandydata;
   pozycje wstawione („курсом на X”, sam obszar) nie są punktami trasy.
4. Jeden spóźniony meldunek nie daje kandydata.
5. Hipoteza połączenia tropów: nowy numer tropu na przedłużeniu szybkiego tropu.
6. Cień nie zmienia obiektu (straznik_speed, straznik_jet), sygnałów do fuzji (punktacja)
   ani stanu NEPTUN-a w /api/state — porównanie przebiegu z cieniem i bez.
7. Limit zapisów na dobę, wyłącznik, retencja, zapis „co było potem”.

Uruchomienie: py -I scripts/test_cien_odrzutowy.py
"""
import asyncio
import copy
import json
import math
import random
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
sys.stdout.reconfigure(encoding="utf-8")

from app import cien_odrzutowy as co, config, fusion, stealth  # noqa: E402
from app.collectors import neptun  # noqa: E402

zapisy = []
stealth.record = lambda kind, key, data, ts=None: (zapisy.append((kind, key, copy.deepcopy(data), ts)) or True)
ingested = []


async def fake_ingest(**kw):
    ingested.append(copy.deepcopy(kw))
    return True

fusion.ingest = fake_ingest
fusion.on_state_change = None
bledy = []


def sprawdz(warunek, opis):
    print(("  OK   " if warunek else "  BŁĄD ") + opis)
    if not warunek:
        bledy.append(opis)


def przesun(lat, lon, km, kurs):
    """Punkt o `km` w kierunku `kurs` (rzut płaski — na kilkadziesiąt km wystarcza)."""
    r = math.radians(kurs)
    return (lat + km * math.cos(r) / 111.2,
            lon + km * math.sin(r) / (111.2 * math.cos(math.radians(lat))))


def reset():
    zapisy.clear()
    for d in (co._punkty, co._typ, co._polaczenie, co._lancuch_szybki, co._kandydaci):
        d.clear()
    co._po.clear()
    co._doba.update(dzien=None, zapisy=0, kandydaci=0, sprzatanie=0.0)


def kandydaci():
    return [d for k, key, d, ts in zapisy if k == co.KIND and d["faza"] == "kandydat"]


def lot(tid, kmh, odstepy_s, start=(50.95, 26.2), kurs=265.0, niep=4.0, szum=0.0, rng=None,
        t0=1_800_000_000.0, extra=None):
    """Meldunki tropu lecącego `kmh` z szumem pozycji w kole o promieniu `szum`."""
    lat, lon = start
    t = t0
    co.obserwuj({"id": tid, "type": "uav", "lat": lat, "lon": lon, "uncertaintyKm": niep}, t)
    for i, dt in enumerate(odstepy_s):
        lat, lon = przesun(lat, lon, kmh * dt / 3600.0, kurs)
        t += dt
        la, lo = lat, lon
        if szum:
            r = szum * math.sqrt(rng.random())
            la, lo = przesun(lat, lon, r, rng.uniform(0, 360))
        rec = {"id": tid, "type": "uav", "lat": la, "lon": lo,
               "uncertaintyKm": niep if not callable(niep) else niep(i)}
        if extra:
            rec.update(extra(i) or {})
        co.obserwuj(rec, t)
    return t


print("1. Shahed 180 km/h z szumem ±4–10 km nie daje kandydata")
rng = random.Random(2612)
odcinki_szybkie = 0
for proba in range(300):
    reset()
    niep = rng.choice([4.0, 6.0, 8.0, 10.0])
    odst = [rng.choice([60, 90, 120, 180, 240]) for _ in range(20)]
    lot(f"trk_s{proba}", 180, odst, niep=niep, szum=niep, rng=rng)
    if kandydaci():
        sprawdz(False, f"próba {proba}: kandydat przy 180 km/h ({kandydaci()[0]['odcinek']})")
        break
    odcinki_szybkie += sum(1 for k, key, d, ts in zapisy if d["faza"] == "odcinek")
else:
    sprawdz(True, f"300 losowań, 0 kandydatów (odcinków szybszych niż próg „na środku”: {odcinki_szybkie})")
sprawdz(odcinki_szybkie > 0, "szum daje odcinki > 250 km/h „na środku” — zapisywane do analizy, ale bez kandydata")
# bez uncertaintyKm: domyślna niepewność 5 km, szum 4 km
reset()
lot("trk_bez_niep", 180, [120] * 15, niep=None, szum=4.0, rng=random.Random(7))
sprawdz(not kandydaci(), "meldunki bez uncertaintyKm (domyślne 5 km) — bez kandydata")

print("2. ~450 km/h na kilku meldunkach")
for odstep in (120, 180):
    reset()
    lot(f"trk_j{odstep}", 450, [odstep] * 4, niep=4.0)
    k = kandydaci()
    sprawdz(len(k) == 1, f"meldunki co {odstep} s: jeden kandydat ({len(k)})")
    if k:
        d = k[0]
        sprawdz(d["odcinek"]["kmh"] > 400 and (d["lancuch"] or {}).get("kmh_dolna", 0) >= config.CIEN_ODRZ_PROG_KMH,
                f"  prędkość {d['odcinek']['kmh']} km/h, łańcuch dolna {(d['lancuch'] or {}).get('kmh_dolna')}, "
                f"powód {d['powod']}")
        sprawdz(d["woj"] and isinstance(d["dist_pl_km"], float) and d["eta_180_min"] > d["eta_dolna_min"],
                f"  odległość od PL {d['dist_pl_km']} km ({d['woj']}), ETA 180: {d['eta_180_min']} min, "
                f"z dolnej: {d['eta_dolna_min']} min")
        sprawdz(len(d["punkty"]) >= 3 and all("niep_km" in p for p in d["punkty"]), "  zapisane punkty z niepewnością")
sprawdz(kandydaci()[0]["powod"] == "dwa_odcinki", "co 3 min: dwa szybkie odcinki z rzędu")
# kandydat zapisany raz na trop
reset()
lot("trk_dlugi", 450, [180] * 8, niep=4.0)
sprawdz(len(kandydaci()) == 1, f"8 meldunków: kandydat zapisany raz ({len(kandydaci())})")
# rakieta nie jest dronem
reset()
for i in range(5):
    co.obserwuj({"id": "trk_r", "type": "missile", "lat": 50.9, "lon": 26.0 - i * 0.3, "uncertaintyKm": 2}, 1e9 + i * 120)
sprawdz(not zapisy, "rakiety i inne klasy — bez zapisu")

print("3. Skok pozycji rejonowej")
reset()
# lot 180 km/h, meldunki co 2 min, punkty dokładne (±2 km); 5. meldunek — punkt
# miejscowości 40 km dalej (pozycja rejonowa), potem znowu prawdziwe pozycje
t0 = 1_800_100_000.0
lat, lon = 50.95, 26.2
pts = []
for i in range(10):
    pts.append((lat, lon))
    lat, lon = przesun(lat, lon, 6.0, 265)
for i, (la, lo) in enumerate(pts):
    rec = {"id": "trk_skok", "type": "uav", "lat": la, "lon": lo, "uncertaintyKm": 2}
    if i == 4:
        la2, lo2 = przesun(la, lo, 40, 265)
        rec.update(lat=la2, lon=lo2, positionQuality="approx")
    co.obserwuj(rec, t0 + i * 120)
sprawdz(not kandydaci(), "skok do przodu i dalej zwykły lot — bez kandydata")
sprawdz(any(d["faza"] == "odcinek" for k, key, d, ts in zapisy), "szybki odcinek skoku zapisany do analizy")
reset()
# skok i powrót (punkt rejonowy 30 km w bok, minutę później z powrotem na trasie)
for i, (la, lo) in enumerate(pts):
    rec = {"id": "trk_skok2", "type": "uav", "lat": la, "lon": lo, "uncertaintyKm": 2}
    if i == 4:
        la2, lo2 = przesun(la, lo, 30, 0)
        rec.update(lat=la2, lon=lo2, straznik_position={"quality": "approx", "reason": "locality_center"})
    co.obserwuj(rec, t0 + i * 120)
sprawdz(not kandydaci(), "skok w bok i powrót — bez kandydata")
reset()
# nawet bez flagi „rejonowa”: skok do przodu i powrót
for i, (la, lo) in enumerate(pts):
    rec = {"id": "trk_skok3", "type": "uav", "lat": la, "lon": lo, "uncertaintyKm": 2}
    if i == 4:
        la2, lo2 = przesun(la, lo, 45, 265)
        rec.update(lat=la2, lon=lo2)
    co.obserwuj(rec, t0 + i * 120)
sprawdz(not kandydaci(), "skok do przodu i powrót (punkt bez flagi) — bez kandydata")
reset()
for i, (la, lo) in enumerate(pts):
    rec = {"id": "trk_cel", "type": "uav", "lat": la, "lon": lo, "uncertaintyKm": 2}
    if i in (4, 5):
        la2, lo2 = przesun(la, lo, 60 + 20 * i, 265)
        rec.update(lat=la2, lon=lo2, **({"destination": True} if i == 4 else {"areaOnly": True}))
    co.obserwuj(rec, t0 + i * 120)
sprawdz(not kandydaci() and len(co._punkty["trk_cel"]) == 8,
        f"„курсом на X” i sam obszar nie są punktami trasy ({len(co._punkty['trk_cel'])} z 10)")

print("4. Spóźniony meldunek")
reset()
for i, (la, lo) in enumerate(pts):
    opoznienie = 150 if i == 5 else 0          # meldunek 5 przychodzi 2,5 min później
    co.obserwuj({"id": "trk_spozn", "type": "uav", "lat": la, "lon": lo, "uncertaintyKm": 3}, t0 + i * 180 + opoznienie)
sprawdz(not kandydaci(), "jeden spóźniony meldunek (180 km/h, co 3 min) — bez kandydata")

print("5. Hipoteza połączenia tropów")
reset()
t1 = lot("trk_a", 450, [180, 180], niep=4.0, t0=1_800_200_000.0)
la, lo = co._punkty["trk_a"][-1]["lat"], co._punkty["trk_a"][-1]["lon"]
for i in range(1, 3):
    la, lo = przesun(la, lo, 450 * 180 / 3600, 265)
    co.obserwuj({"id": "trk_b", "type": "uav", "lat": la, "lon": lo, "uncertaintyKm": 4}, t1 + i * 180)
k = kandydaci()
sprawdz(co._polaczenie.get("trk_b", {}).get("z") == "trk_a", f"trk_b połączony z trk_a ({co._polaczenie.get('trk_b')})")
sprawdz(any(d["trop"] == "trk_b" and d["hipoteza_polaczenia"] for d in k),
        f"kandydat na trk_b z hipotezą połączenia ({[(d['trop'], d['hipoteza_polaczenia']) for d in k]})")
# poprzednik z przeciwnym kursem nie jest łączony
reset()
lot("trk_c", 180, [180, 180], niep=2.0, kurs=85, t0=1_800_300_000.0)
lc = co._punkty["trk_c"][-1]
la, lo = przesun(lc["lat"], lc["lon"], 20, 265)
co.obserwuj({"id": "trk_d", "type": "uav", "lat": la, "lon": lo, "uncertaintyKm": 2}, lc["t"] + 180)
sprawdz("trk_d" not in co._polaczenie, "poprzednik lecący w przeciwną stronę — bez połączenia")

print("6. Cień nie zmienia obiektu, punktacji ani stanu")
reset()
t = {"id": "trk_x", "type": "uav", "lat": 50.9, "lon": 25.0, "uncertaintyKm": 3,
     "straznik_speed": {"kmh": 180.0, "source": "typical", "jet": False, "fast_kmh": 180.0, "slow_kmh": 180.0},
     "straznik_position": {"quality": "point", "reason": "source_point"}, "pl_assessment": {"dist_km": 80}}
przed = copy.deepcopy(t)
for i in range(5):
    t["lat"], t["lon"] = przesun(t["lat"], t["lon"], 22.5, 265)
    przed["lat"], przed["lon"] = t["lat"], t["lon"]
    co.obserwuj(t, 1_800_400_000.0 + i * 180)
sprawdz(kandydaci() and t == przed, "obiekt po obserwuj identyczny (straznik_speed, straznik_jet bez zmian)")
zrodlo = (ROOT / "backend/app/cien_odrzutowy.py").read_text(encoding="utf-8")
sprawdz(not re.search(r"\bt\[[^\]]+\]\s*=(?!=)|\bt\.(update|setdefault|pop)\(", zrodlo),
        "moduł nie przypisuje pól obiektu NEPTUN-a")
sprawdz("ingest" not in zrodlo and "notify" not in zrodlo and "straznik_jet\"] =" not in zrodlo,
        "moduł nie woła fuzji ani powiadomień")
for plik in ("backend/app/public_cache.py", "backend/app/fusion.py", "backend/app/powiaty.py", "backend/app/notify.py"):
    sprawdz("cien_odrzutowy" not in (ROOT / plik).read_text(encoding="utf-8"), f"{plik} nie zna cienia")

# Pełny przebieg przez kolektor: z cieniem i bez — te same sygnały i ten sam stan.
zegar = [1_800_500_000.0]
prawdziwy_time = time.time
time.time = lambda: zegar[0]


def stan_kolektora():
    for nazwa in ("tracks", "_last_pos", "_last_est", "_trail", "_signalled", "_away_streak",
                  "_away_counted", "_zgubione", "_slady"):
        getattr(neptun, nazwa).clear()


async def przebieg():
    lat, lon = 50.95, 24.9          # ~70 km od granicy, kursem na lubelskie
    for i in range(6):
        zegar[0] = 1_800_500_000.0 + i * 180
        rec = {"id": "trk_00474719", "type": "uav", "lat": round(lat, 5), "lon": round(lon, 5),
               "uncertaintyKm": 4, "heading": 265, "confidenceLevel": "high", "sourceCount": 2,
               "positionQuality": "confirmed", "updatedAt": zegar[0]}
        await neptun._handle_threats([rec], replace=False, received_at=zegar[0], transport="ws",
                                     message_type="upsert")
        lat, lon = przesun(lat, lon, 450 * 180 / 3600, 265)


wyniki = {}
for wlaczony in (False, True):
    reset()
    ingested.clear()
    stan_kolektora()
    config.CIEN_ODRZUTOWY = wlaczony
    asyncio.run(przebieg())
    wyniki[wlaczony] = (json.dumps(neptun.public_state(), sort_keys=True, default=str),
                        json.dumps(ingested, sort_keys=True, default=str),
                        [d for k, key, d, ts in zapisy if k == co.KIND])
time.time = prawdziwy_time
sprawdz(wyniki[True][2] and not wyniki[False][2],
        f"z cieniem są zapisy ({len(wyniki[True][2])}), bez cienia — żadnego")
sprawdz(any(d["faza"] == "kandydat" for d in wyniki[True][2]), "kolektor przekazuje meldunki do cienia (kandydat)")
sprawdz(wyniki[True][0] == wyniki[False][0], "stan NEPTUN-a dla /api/state identyczny z cieniem i bez")
sprawdz(wyniki[True][1] == wyniki[False][1] and ingested,
        f"sygnały do fuzji (punktacja) identyczne ({len(ingested)} wywołań)")
ost = json.loads(wyniki[True][0])["threats"][0]
sprawdz(ost["straznik_speed"]["source"] != "jet_floor" and not ost.get("straznik_jet"),
        f"straznik_speed/straznik_jet nie od cienia ({ost['straznik_speed']}, jet={ost.get('straznik_jet')})")
kand = next(d for d in wyniki[True][2] if d["faza"] == "kandydat")
sprawdz(kand["straznik"]["kmh"] == ost["straznik_speed"]["kmh"] and kand["straznik"]["jet"] is False,
        f"kandydat zapisuje, co założył Strażnik ({kand['straznik']})")
# wyjątek w cieniu nie psuje kolektora
config.CIEN_ODRZUTOWY = True
stary = co._obserwuj
co._obserwuj = lambda *a, **k: 1 / 0
stan_kolektora()
asyncio.run(neptun._handle_threats([{"id": "trk_err", "type": "uav", "lat": 50.9, "lon": 24.9}], replace=False))
co._obserwuj = stary
sprawdz("trk_err" in neptun.tracks and co.status["bledy"] >= 1, "błąd cienia nie usuwa obiektu z kolektora")

print("7. Limit, wyłącznik, retencja, „co było potem”")
reset()
config.CIEN_ODRZ_LIMIT_DOBA, stary_limit = 2, config.CIEN_ODRZ_LIMIT_DOBA
for n in range(4):
    lot(f"trk_l{n}", 450, [180] * 3, niep=4.0, t0=1_800_600_000.0 + n * 7)
odc = [d for k, key, d, ts in zapisy if d["faza"] == "odcinek"]
sprawdz(len(odc) == 2 and co.status["pominiete_limit"] > 0, f"limit odcinków na dobę ({len(odc)} zapisy)")
sprawdz(len(kandydaci()) == 4, f"limit odcinków nie blokuje kandydatów ({len(kandydaci())})")
config.CIEN_ODRZ_LIMIT_DOBA = stary_limit
reset()
config.CIEN_ODRZUTOWY = False
lot("trk_off", 450, [180] * 4, niep=4.0)
sprawdz(not zapisy and not co._punkty, "wyłącznik: nic nie liczy i nie zapisuje")
config.CIEN_ODRZUTOWY = True
sprawdz(stealth.RETENTION_DAYS.get(co.KIND) == 180, "retencja w dzienniku obserwacji: 180 dni")
reset()
fusion._last_levels["lubelskie"] = "none"
tk = lot("trk_po", 450, [180] * 4, niep=4.0, start=(50.95, 24.9), t0=1_800_700_000.0)
w = kandydaci()[0]["woj"] if kandydaci() else None
if w:
    fusion._last_levels[w] = "high"
co.krok(tk + 60)
sprawdz(not [d for k, key, d, ts in zapisy if d["faza"] == "po"], "„co było potem” nie od razu")
co.krok(tk + config.CIEN_ODRZ_PO_S + 1)
po = [d for k, key, d, ts in zapisy if d["faza"] == "po"]
sprawdz(len(po) == 1 and po[0]["poziom_max"] == "high" and po[0]["poziom_na_starcie"] in (None, "none"),
        f"po {config.CIEN_ODRZ_PO_S // 60} min: najwyższy poziom województwa ({po[:1]})")
fusion._last_levels.clear()

if bledy:
    print(f"\n{len(bledy)} błędów")
    sys.exit(1)
print("\nOK - „możliwy odrzutowy” tylko w dzienniku, bez wpływu na punkty, czas dolotu i stan")
