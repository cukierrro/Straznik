#!/usr/bin/env python3
"""Czerwony z zapasu — tylko zapis (21.12.2026). Warunek, brak wpływu na cokolwiek poza
dziennikiem obserwacji i skrypt porównujący zapisy z prawdziwymi czerwonymi.

Uruchomienie: py scripts/test_zapas_czerwony.py"""
import ast
import json
import os
import sqlite3
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "backend"), str(ROOT / "scripts")]
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["STRAZNIK_DATA_DIR"] = tmp.name
os.environ.pop("STRAZNIK_ZAPAS_CZERWONY", None)

from app import config, stealth, zapas_czerwony as C, zapas_obiekty as Z  # noqa: E402
import porownaj_zapas_czerwony as P  # noqa: E402

bledy, zapis = [], []
T = 1_797_850_000.0
prawdziwy_zapis = stealth.record


def ok(w, opis):
    print(("  OK   " if w else "  BŁĄD ") + opis)
    if not w:
        bledy.append(opis)


def nagraj(kind, key, data, ts=None):
    zapis.append((kind, key, data))
    return True


stealth.record = nagraj


def od_nowa():
    Z._obiekty.clear(), Z._meldunki.clear(), Z._ostatni_typ.clear()
    C._widziane.clear(), C._otwarte.clear(), [x.clear() for x in C._blisko.values()], zapis.clear()


def wpis(kanal, nr, tekst, t):
    for o in Z.przyjmij(kanal, tekst, t):
        Z._meldunki.append({"kanal": kanal, "nr": nr, "t": t, "ttl": Z._ttl(o), "o": o})


def przebieg(*wpisy, zyje=True, po=0):
    od_nowa()
    for i, (kanal, tekst, dt) in enumerate(wpisy):
        wpis(kanal, i, tekst, T + dt)
        C.krok(Z._meldunki, zyje, T + dt + 20)
    if po:
        Z._meldunki.clear()
        C.krok([], zyje, T + po)
    return [d for _, _, d in zapis]


RAWA = "🏍 Львівщина: реактивний БпЛА курсом на Раву-Руську"
LUBOML = "🏍 Волинь: реактивний БпЛА курсом на Любомль"
print("1. warunek")
w = przebieg(("kpszsu", LUBOML, 0), ("kudy_letyt", LUBOML, 300))
ok([(d["woj"], d["zdarzenie"], d["od"]) for d in w] == [("lubelskie", "poczatek", C._iso(T + 300))],
   "dwa kanały w 5 min, cel do 40 km: zapis od drugiego wpisu, także gdy NEPTUN działa")
ok(w[0]["neptun_dziala"] is True and [m["kanal"] for m in w[0]["meldunki"]] == ["kpszsu", "kudy_letyt"], "w zapisie kto, co i czy NEPTUN działał")
ok({d["woj"] for d in przebieg(("rocket_danger_lviv", RAWA, 0), ("kudy_letyt", RAWA, 60))} == {"lubelskie", "podkarpackie"},
   "lokalny kanał lwowski liczy się jako źródło; Rawa Ruska dla obu województw")
for opis, wpisy in (("jeden kanał dwa razy", (("kpszsu", LUBOML, 0), ("kpszsu", LUBOML, 60))),
                    ("drugi kanał po 11 min", (("kpszsu", LUBOML, 0), ("kudy_letyt", LUBOML, 660))),
                    ("Kowel, dalej niż 40 km", (("kpszsu", LUBOML.replace("Любомль", "Ковель"), 0), ("kudy_letyt", LUBOML.replace("Любомль", "Ковель"), 60))),
                    ("kanał rezerwowy nie jest źródłem", (("kpszsu", LUBOML, 0), ("mon1tor_ua", LUBOML, 60), ("monikppy", LUBOML, 70), ("povitryanatrivogaaa", LUBOML, 80))),
                    ("dwa potwierdzające bez kanału reguły", (("Ukrainian_Intelligence", LUBOML, 0), ("ua_radar_raket", LUBOML, 60))),
                    ("dopiero z dalszego obwodu", (("kpszsu", LUBOML, 0), ("kudy_letyt", "Волинь:\nРеактивний БпЛА курсом на Любомль з Рівненщини", 60)))):
    ok(przebieg(*wpisy) == [], f"{opis}: nic")
# 30.12.2026 (decyzja usera po ocenie kanałów na źródłach oficjalnych): kanał potwierdzający
# wystarcza jako drugi, w obu kolejnościach
for kol in ((("kpszsu", LUBOML, 0), ("Ukrainian_Intelligence", LUBOML, 120)), (("ua_radar_raket", LUBOML, 0), ("kudy_letyt", LUBOML, 120))):
    w = przebieg(*kol)
    ok([d["woj"] for d in w] == ["lubelskie"] and [m["kanal"] for m in w[0]["meldunki"]] == [kol[0][0], kol[1][0]],
       f"kanał reguły + potwierdzający ({kol[0][0]} → {kol[1][0]}): zapis")
w = przebieg(("kpszsu", LUBOML, 0), ("kudy_letyt", LUBOML, 60), ("kpszsu", LUBOML, 400), po=2000)
ok([d["zdarzenie"] for d in w] == ["poczatek", "koniec"] and w[1]["do"] == C._iso(T + 400 + Z.TTL_SZYBKIE_S), "kolejny wpis przedłuża, na końcu jeden zapis „koniec”")
config.ZAPAS_CZERWONY_CIEN = False
ok(przebieg(("kpszsu", LUBOML, 0), ("kudy_letyt", LUBOML, 60)) == [], "wyłącznik: żadnego zapisu")
config.ZAPAS_CZERWONY_CIEN = True

print("2. nic poza dziennikiem obserwacji")
drzewo = ast.parse(Path(C.__file__).read_text(encoding="utf-8"))
importy = {a.name for w in ast.walk(drzewo) if isinstance(w, (ast.Import, ast.ImportFrom)) for a in w.names}
ok(importy == {"annotations", "logging", "datetime", "timezone", "config", "geo", "stealth", "KANALY_REGULY", "POTWIERDZAJACE", "miejsca_wpisu"},
   "moduł nie zna fuzji, bazy sygnałów, powiadomień ani publicznego stanu")
kto = sorted(p.name for p in (ROOT / "backend/app").rglob("*.py") if "zapas_czerwony" in p.read_text(encoding="utf-8") and p.name != "zapas_czerwony.py")
ok(kto == ["config.py", "main.py", "stealth.py", "zapas_obiekty.py"], f"kto o nim wie: {kto}")
glowny = (ROOT / "backend/app/main.py").read_text(encoding="utf-8")
ok(glowny.count("zapas_czerwony") == 3 and '"zapas_czerwony": zapas_czerwony.status' in glowny.split("def _health_payload")[1].split("\ndef ")[0],
   "w main.py tylko import i wewnętrzne /api/health")
ok(stealth.RETENTION_DAYS.get("zapas_czerwony") == 365, "zapisy trzymane rok")

print("3. skrypt porównujący")
stealth.record = prawdziwy_zapis
od_nowa()
for baza_t, tekst in ((0, LUBOML), (4 * 3600, LUBOML)):          # pierwszy z czerwonym, drugi bez
    wpis("kpszsu", int(baza_t), tekst, T + baza_t)
    wpis("kudy_letyt", int(baza_t), tekst, T + baza_t + 60)
    C.krok(Z._meldunki, True, T + baza_t + 80)
    Z._meldunki.clear()
    C.krok([], True, T + baza_t + 1500)
glowna = Path(tmp.name) / "glowna.db"
con = sqlite3.connect(glowna)
con.execute("CREATE TABLE alert_log (id INTEGER PRIMARY KEY, ts TEXT, voivodeship TEXT, new_level TEXT, composition TEXT)")
rcb = json.dumps([{"source": "rcb", "counted": 4.5}])
for dt, woj, poziom, sklad in ((180, "lubelskie", "high", rcb), (1800, "lubelskie", "none", "[]"),
                               (9000, "podkarpackie", "high", "[]"), (9600, "podkarpackie", "elevated", "[]"),
                               (9000, "mazowieckie", "high", "[]")):
    con.execute("INSERT INTO alert_log (ts, voivodeship, new_level, composition) VALUES (?,?,?,?)", (C._iso(T + dt), woj, poziom, sklad))
con.commit(), con.close()
obs = P.baza(str(stealth.DB_PATH))
cz, zap = P.czerwone(P.baza(str(glowna)), "2026"), P.zapisy(obs, "2026")
w = P.porownaj(cz, zap)
ok((len(cz), len(zap), len(w["zlapane"]), len(w["falszywe"]), [c["woj"] for c in w["pominiete"]]) == (2, 2, 1, 1, ["podkarpackie"]),
   "2 czerwone (mazowieckie poza zakresem), 1 złapany, 1 fałszywy, 1 pominięty")
ok(w["opoznienia"] == [-2.0] and cz[0]["rcb"] and not cz[1]["rcb"], "zapas 2 min wcześniej; RCB rozpoznane")
ok(P.main([str(glowna), str(stealth.DB_PATH)]) == 0 and P.main([str(glowna), str(glowna)]) == 1, "kod wyjścia 0 / 1")
obs.close()

print(f"\nBŁĘDY: {len(bledy)}" if bledy else "\nOK: czerwony z zapasu jest tylko zapisywany")
sys.exit(1 if bledy else 0)
