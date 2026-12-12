#!/usr/bin/env python3
"""Alarmy rejonów UA — tryb cienia (decyzja usera 12.12.2026, próba na tydzień).

Odtwarza wieczór 12.12: alarm wołyński zaczął się o 18:59 w rejonie
kamieńsko-koszyrskim (przy Białorusi). Dziś Lubelskie dostaje wtedy pełną wagę
obwodu „przy granicy” (1,0); po rejonach byłoby to ~0,6 (70 km). Potem Łuck
(30 km) i Kowel (przy granicy) — dopiero Kowel daje pełną wagę."""
import json
import os
import sys
import tempfile
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["STRAZNIK_DATA_DIR"] = tmp.name
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from app import config, rejony_ua, stealth  # noqa: E402

zapis = []
stealth.record = lambda kind, key, data, ts=None: (
    (key not in {k for _, k, _ in zapis}) and (zapis.append((kind, key, dict(data))) or True))

# 1. Transliteracja jak raionKey w frontend/app.js, z nazwami przemianowanymi w 2024 r.
assert rejony_ua.raion_key("Камінь-Каширський район") == "kaminkashyrskyi"
assert rejony_ua.raion_key("Ковельський") == "kovelskyi"
assert rejony_ua.raion_key("Володимирський район") == "volodymyrvolynskyi"
assert rejony_ua.raion_key("Шептицький район") == "chervonohradskyi"
assert rejony_ua.raion_key("Звягельський район") == "novohradvolynskyi"
assert rejony_ua.raion_key("Яворівський р-н") == "yavorivskyi"
assert rejony_ua.raion_key("kovelskyi") == "kovelskyi"

# 2. Odległości: każdy rejon 10 obwodów z UA_ALERT_OBLASTS ma liczbę dla obu
#    województw, a najbliższy rejon obwodu = odległość obwodu z config.
odl = rejony_ua.odleglosci()
obwody = {d["o"] for d in odl.values()}
assert obwody == set(config.UA_ALERT_OBLASTS), obwody ^ set(config.UA_ALERT_OBLASTS)
for ob, d_ob in config.UA_ALERT_OBLASTS.items():
    for v in ("lubelskie", "podkarpackie"):
        najbl = min(d[v] for d in odl.values() if d["o"] == ob)
        assert abs(najbl - d_ob[v]) <= 5, (ob, v, najbl, d_ob[v])
assert odl["kaminkashyrskyi"]["lubelskie"] >= 50
assert odl["kovelskyi"]["lubelskie"] == 0 and odl["volodymyrvolynskyi"]["lubelskie"] == 0
# Każdy rejon tych obwodów w granicach mapy ma odległość — inaczej po cichu by wypadł.
gj = json.loads((ROOT / "frontend" / "assets" / "rejony-ua-v1.geojson").read_text(encoding="utf-8"))
mapa = {f["properties"]["k"] for f in gj["features"] if f["properties"]["o"] in config.UA_ALERT_OBLASTS}
assert mapa == set(odl), mapa ^ set(odl)

# 3. Wieczór 12.12 (czasy UTC).
T0 = 1_765_562_340.0                       # 17:59 UTC
kam = {"w": "raion", "k": "Камінь-Каширський", "n": "Камінь-Каширський район",
       "o": "Волинська область", "l": "yellow", "s": "2026-12-12T17:59:25+00:00", "r": ""}
luck = {"w": "raion", "k": "Луцький", "n": "Луцький район", "o": "Волинська область",
        "l": "yellow", "s": "2026-12-12T18:10:00+00:00", "r": ""}
kowel = {"w": "raion", "k": "Ковельський", "n": "Ковельський район", "o": "Волинська область",
         "l": "yellow", "s": "2026-12-12T18:14:00+00:00", "r": ""}
daleko = {"w": "raion", "k": "Харківський", "n": "Харківський район", "o": "Харківська область",
          "l": "red", "s": "2026-12-12T17:00:00+00:00", "r": ""}

rejony_ua.krok([kam, daleko], now=T0)
assert [z[2]["k"] for z in zapis] == ["kaminkashyrskyi"], zapis      # Charków pominięty
w = zapis[-1][2]
assert w["zd"] == "start" and w["odl"]["lubelskie"] == odl["kaminkashyrskyi"]["lubelskie"]
assert w["por"]["lubelskie"]["obwod"] == 1.0, w["por"]
assert w["por"]["lubelskie"]["rejon"] < 0.7, w["por"]                 # 70 km → ~0,6
assert w["por"]["podkarpackie"]["rejon"] < w["por"]["podkarpackie"]["obwod"]

rejony_ua.krok([kam, daleko], now=T0 + 15)                           # bez zmian — bez zapisu
assert len(zapis) == 1

rejony_ua.krok([kam, luck], now=T0 + 660)
assert zapis[-1][2]["k"] == "lutskyi"
assert 0.7 < zapis[-1][2]["por"]["lubelskie"]["rejon"] < 1.0

rejony_ua.krok([kam, luck, kowel], now=T0 + 900)
assert zapis[-1][2]["k"] == "kovelskyi" and zapis[-1][2]["por"]["lubelskie"]["rejon"] == 1.0
assert rejony_ua.status["aktywne"] == ["kaminkashyrskyi", "kovelskyi", "lutskyi"]

# 4. Koniec: rejon znika z listy — zapis dopiero po UA_ALERT_END_GRACE_S, z czasem
#    pierwszego zniknięcia; chwilowy brak (NEPTUN mrugnął) niczego nie zamyka.
g = config.UA_ALERT_END_GRACE_S
rejony_ua.krok([kam, luck], now=T0 + 3000)
rejony_ua.krok([kam, luck, kowel], now=T0 + 3030)
rejony_ua.krok([kam, luck], now=T0 + 3060)
assert len(zapis) == 3
rejony_ua.krok([kam, luck], now=T0 + 3060 + g)
k = zapis[-1][2]
assert k["zd"] == "koniec" and k["k"] == "kovelskyi" and k["t1"] == round(T0 + 3060), k
assert abs(k["min"] - (T0 + 3060 - rejony_ua._ts(kowel["s"])) / 60) < 0.2, k
assert k["por"]["lubelskie"]["rejon"] < 1.0 and k["por"]["lubelskie"]["obwod"] == 1.0

# 5. Restart: ten sam alarm z tym samym `since` nie dubluje początku.
rejony_ua._aktywne.clear()
przed = len(zapis)
rejony_ua.krok([kam, luck], now=T0 + 4000)
assert len(zapis) == przed, zapis[przed:]

# 6. Alarm całego obwodu (pole `oblasts`) = wszystkie jego rejony; rejon spoza mapy
#    trafia do status["nieznane"], a nie znika po cichu.
rejony_ua._aktywne.clear()
rejony_ua.krok([{"w": "oblast", "k": "", "n": "Волинська область", "o": "", "l": "red",
                 "s": "2026-12-12T20:00:00+00:00", "r": ""}], now=T0 + 5000)
assert set(rejony_ua.status["aktywne"]) == {k for k, d in odl.items() if d["o"] == "Волинська"}
rejony_ua.krok([{"w": "raion", "k": "Неіснуючий", "n": "Неіснуючий район", "o": "Львівська область",
                 "l": "red", "s": "2026-12-12T20:01:00+00:00", "r": ""}], now=T0 + 5100)
assert "neisnuiuchyi" in rejony_ua.status["nieznane"], rejony_ua.status["nieznane"]

# 7. Wyłącznik i rejestracja w serwerze.
main_src = (ROOT / "backend" / "app" / "main.py").read_text(encoding="utf-8")
assert '"rejony_ua": rejony_ua.status' in main_src and "rejony_ua.run(neptun)" in main_src
assert config.REJONY_UA_WLACZONY is True
assert "ua_rejon" in stealth.RETENTION_DAYS

print("OK test_rejony_ua_cien")
