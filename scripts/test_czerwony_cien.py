# -*- coding: utf-8 -*-
"""Czerwony od MIEJSCA drona, nie od celu — tryb cienia (zgoda usera 13.12.2026).

Przypadek z życia: 12.12 21:04 PL czerwony lubelskiego i chełmskiego od punktu NEPTUN
„Любомль” 14,3 km (trk_00442032). PERUN: pozycja „szacunek”, ostatnie miejsce Zariczne
(~174 km od granicy), cel Luboml. Kanały: 20:56 „повз Зарічне курсом на Волинь”,
21:06 „далі в бік Шацька” — prawdziwy dron odrzutowy. Reguła liczy czas dolotu od
miejsca, postarzonego o czas od zgłoszenia, a nie od celu.

Uruchomienie:  py scripts/test_czerwony_cien.py
"""
import os
import sys
import tempfile
import types
from datetime import datetime, timezone
from pathlib import Path

KORZEN = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(KORZEN / "backend"))
tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["STRAZNIK_DATA_DIR"] = tmp.name
sys.modules.setdefault("truststore", types.SimpleNamespace(inject_into_ssl=lambda: None))
dotenv_stub = types.ModuleType("dotenv")
dotenv_stub.load_dotenv = lambda *_a, **_k: None
sys.modules.setdefault("dotenv", dotenv_stub)
from app import config, czerwony_cien as cc, fusion, stealth  # noqa: E402
sys.stdout.reconfigure(encoding="utf-8")

bledy = []


def ok(warunek, opis):
    print(("OK   " if warunek else "BLAD ") + opis)
    if not warunek:
        bledy.append(opis)


zapis = []
stealth.record = lambda kind, key, data, ts=None: zapis.append((kind, key, data)) or True
cc._swiadek_pozycja = lambda lat, lon, now: None        # świadek osobno w punkcie 6

NOW = datetime(2026, 12, 12, 20, 2, 0, tzinfo=timezone.utc).timestamp()
LUBOML = {"lat": 51.2254, "lon": 24.0323}
ZARICZNE = {"lat": 51.8139, "lon": 26.1308}


def dron(tid="trk_00442032", ts_s=NOW - 36, **zmiany):
    d = {"type": "uav", "jet": True, "speed_kmh": 450.0, "course": "known", "heading_source": "source",
         **LUBOML, "dist_km": 14.3, "eta_border_min": 0, "confidence": "medium", "source_count": 1,
         "uncertainty_km": 4, "position_approximate": False, "track_id": tid,
         "eta_buffer_min": config.NEPTUN_ETA_BUFFER_MIN}
    d.update(zmiany)
    ts = datetime.fromtimestamp(ts_s, timezone.utc).isoformat(timespec="seconds")
    return {"id": 1, "ts": ts, "source": "neptun", "event_type": "neptun_threat",
            "voivodeship": "lubelskie", "points": 0.57, "title": "Dron", "details": d}


def perun(obiekty, ok_=True, last=None):
    return types.SimpleNamespace(status={"ok": ok_, "last": NOW - 2 if last is None else last},
                                 ostatnie=obiekty)


def obj(pozycja, miejsce=None, t_s=None):
    o = {"pozycja": pozycja, "cel": {**LUBOML, "t": int(NOW * 1000), "nazwa": "Luboml"}}
    if miejsce:
        o["miejsce"] = {**miejsce, "t": int((t_s or NOW) * 1000), "nazwa": "Zariczne"}
    return o


def kl(perun_mod, sygn=None, now=NOW, region="lubelskie", typ="woj"):
    cc._pierwszy.clear()
    r = cc.klucze(typ, region, sygn or [dron()], now, perun_mod)
    return {w: bool(k) for w, k in r["klucze"].items()}, r["slad"]


print("1. dzisiejszy klucz bez zmian")
ok(fusion.red_key([dron()], datetime.fromtimestamp(NOW, timezone.utc)) is not None, "punkt Luboml 14,3 km daje dziś czerwony")

print("2. PERUN „szacunek”, miejsce Zariczne")
w, slad = kl(perun({"trk_00442032": obj("szacunek", ZARICZNE, NOW - 60)}))
ok(w == {"dzis": True, "A": False, "B": False}, f"świeże miejsce 174 km → A i B bez czerwonego {w}")
ok(slad["trk_00442032"]["stan"] == "z_miejsca" and slad["trk_00442032"]["km"] > 100, f"ślad: {slad}")
w, slad = kl(perun({"trk_00442032": obj("szacunek", ZARICZNE, NOW - 20 * 60)}))
ok(w == {"dzis": True, "A": True, "B": True}, f"miejsce sprzed 20 min, 450 km/h → dolot ≤ 15 min, czerwony {w}")
w, _ = kl(perun({"trk_00442032": obj("cel")}))
ok(w == {"dzis": True, "A": False, "B": False}, f"PERUN zna tylko cel, bez miejsca → bez czerwonego {w}")

print("3. PERUN „miejsce”")
blisko = {"lat": 51.30, "lon": 23.95}
w, slad = kl(perun({"trk_00442032": obj("miejsce", blisko, NOW - 30)}))
ok(w == {"dzis": True, "A": True, "B": True}, f"świeże miejsce przy granicy → czerwony {w}")
ok(slad["trk_00442032"]["stan"] == "miejsce", "stan „miejsce”")
w, slad = kl(perun({"trk_00442032": obj("miejsce", ZARICZNE, NOW - 10 * 60)}))
ok(slad["trk_00442032"]["stan"] == "z_miejsca", "„miejsce” starsze niż 5 min liczone jak szacunek")

print("4. tropu brak w PERUN")
w, slad = kl(perun({}), sygn=[dron(ts_s=NOW - 20)])
ok(w == {"dzis": True, "A": False, "B": False} and slad["trk_00442032"]["stan"] == "czeka",
   f"pierwsze 60 s: oba warianty czekają {w}")
w, slad = kl(perun({}), sygn=[dron(ts_s=NOW - 61)])
ok(w == {"dzis": True, "A": True, "B": False} and slad["trk_00442032"]["stan"] == "brak_w_perun",
   f"po 60 s: A jak dziś, B wstrzymuje {w}")

print("5. PERUN niedostępny albo stary format — jak dziś")
w, _ = kl(perun({}, ok_=False))
ok(w == {"dzis": True, "A": True, "B": True}, f"PERUN nie działa {w}")
w, _ = kl(perun({}, last=NOW - config.WERYF_PERUN_SWIEZY_S - 5))
ok(w == {"dzis": True, "A": True, "B": True}, f"PERUN bez odczytu od minuty {w}")
w, _ = kl(perun({"trk_00442032": {"lat": 1, "lon": 1}}))
ok(w == {"dzis": True, "A": True, "B": True}, f"PERUN bez pola pozycja {w}")

print("6. świadek: nowsza pozycja ze zgłoszenia wygrywa z PERUN")
stary = cc._swiadek_pozycja
cc._swiadek_pozycja = lambda lat, lon, now: {"lat": 51.30, "lon": 23.95, "t": NOW - 20, "zrodlo": "swiadek",
                                              "nazwa": "Шацьк"}
w, slad = kl(perun({"trk_00442032": obj("szacunek", ZARICZNE, NOW - 60)}))
ok(w == {"dzis": True, "A": True, "B": True} and slad["trk_00442032"]["baza"]["zrodlo"] == "swiadek",
   f"kanał: dron pod Szackiem → czerwony {w}")
cc._swiadek_pozycja = stary

print("7. RCB 3. stopnia — bez zmian")
rcb3 = {"id": 9, "ts": datetime.fromtimestamp(NOW - 60, timezone.utc).isoformat(), "source": "rcb",
        "event_type": "rso_alert", "voivodeship": "lubelskie", "points": 3.0,
        "details": {"rcb_level": 3, "level": 3}, "title": "Alert RCB: znajdź bezpieczne miejsce"}
if fusion.red_key([rcb3], datetime.fromtimestamp(NOW, timezone.utc)):
    w, _ = kl(perun({"trk_00442032": obj("cel")}), sygn=[dron(), rcb3])
    ok(w == {"dzis": True, "A": True, "B": True}, f"RCB 3 trzyma czerwony we wszystkich wariantach {w}")
else:
    ok(False, "sygnał RCB 3. stopnia w teście nie daje klucza — popraw budowę sygnału")

print("8. powiat: odległość do powiatu, nie do województwa")
w, slad = kl(perun({"trk_00442032": obj("szacunek", ZARICZNE, NOW - 60)}), region="0603", typ="pow")
ok(w["A"] is False and (slad["trk_00442032"].get("km") or 0) > 100, f"powiat chełmski, Zariczne → bez czerwonego {w}")

print("9. zapis tylko zmian, koniec epizodu, rola procesu")
zapis.clear()
cc._stan.clear()
pm = perun({"trk_00442032": obj("szacunek", ZARICZNE, NOW - 60)})
sygn = [dron()]
k = fusion.red_key(sygn, datetime.fromtimestamp(NOW, timezone.utc))
cc.ocen_regiony("woj", {"lubelskie": (sygn, k), "mazowieckie": ([], None)}, NOW, pm)
cc.ocen_regiony("woj", {"lubelskie": (sygn, k)}, NOW + 5, pm)
ok(len(zapis) == 1 and zapis[0][0] == "czerwony_cien", f"jeden wpis przy pierwszej różnicy ({len(zapis)})")
d = zapis[0][2]
ok(d["czerwony"] == {"dzis": True, "A": False, "B": False} and d["rozne"], f"zapis: {d['czerwony']}")
ok(d["klucze"]["dzis"]["track_id"] == "trk_00442032" and "trk_00442032" in d["tropy"], "zapis z tropem i śladem")
cc.ocen_regiony("woj", {"lubelskie": (sygn, None)}, NOW + 10, pm)
ok(len(zapis) == 2 and zapis[1][2]["czerwony"] == {"dzis": False, "A": False, "B": False}, "koniec epizodu zapisany")
cc.ocen_regiony("woj", {}, NOW + 15, pm)
ok(len(zapis) == 2, "bez zmian — bez zapisu")
stary_w = config.IS_WRITER
config.IS_WRITER = False
cc._stan.clear()
cc.ocen_regiony("woj", {"lubelskie": (sygn, k)}, NOW + 20, pm)
ok(len(zapis) == 2, "proces czytający niczego nie zapisuje")
config.IS_WRITER = stary_w
bl = cc.status["bledy"]
cc.ocen_regiony("woj", {"lubelskie": ([{"source": "neptun", "details": None}], k)}, NOW + 25, pm)
ok(cc.status["bledy"] >= bl, "zły sygnał nie wywraca przeliczenia")

print("10. wpięcie")
src = {p: (KORZEN / "backend/app" / p).read_text(encoding="utf-8") for p in ("fusion.py", "powiaty.py", "main.py", "stealth.py")}
ok('czerwony_cien.ocen_regiony("woj"' in src["fusion.py"] and "if live:" in src["fusion.py"], "fusion: tylko na żywo")
ok('czerwony_cien.ocen_regiony("pow"' in src["powiaty.py"], "powiaty: po przeliczeniu na żywo")
ok('"czerwony_cien": czerwony_cien.status' in src["main.py"], "/api/health czerwony_cien")
ok('"czerwony_cien":' in src["stealth.py"], "retencja czerwony_cien")
ok(config.CZERWONY_CIEN_WLACZONY and config.CZERWONY_CIEN_CZEKAJ_S == 60, "włączone, czekanie 60 s")

tmp.cleanup()
if bledy:
    print(f"\n{len(bledy)} błędów")
    sys.exit(1)
print("\nwszystko OK")
