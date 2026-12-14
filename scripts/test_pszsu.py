#!/usr/bin/env python3
"""Komunikaty Sił Powietrznych ZSU w weryfikatorze — tryb cienia (10.12.2026).

Sformułowania wzięte z kanału (10 i 11.12). Scenariusz 10.12: „Реактивний БпЛА на сході
Волині, курс на захід” o 18:35, a punkt NEPTUN-a przy Lubomlu o 18:40 — sprzeczność."""
import os
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace

tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["STRAZNIK_DATA_DIR"] = tmp.name
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from app import config, stealth, weryfikator  # noqa: E402
from app.collectors import telegram_pszsu as ps  # noqa: E402

zapis = []
stealth.record = lambda kind, key, data, ts=None: zapis.append((kind, key, dict(data))) or True

p = ps.parsuj("🏍 Реактивний БпЛА на сході Волині, курс на захід")
assert p["typ"] == "jet" and p["obwody"] == ["Волинська"], p
assert p["czesci"] == [{"obwod": "Волинська", "czesc": "E"}] and p["kurs_deg"] == 270, p
p = ps.parsuj("Реактивний БпЛА на півночі Рівненщини, курс на захід.")
assert p["obwody"] == ["Рівненська"] and p["czesci"][0]["czesc"] == "N", p
p = ps.parsuj("🛵 БпЛА на північному заході Житомирщини курсом на північний захід")
assert p["czesci"][0] == {"obwod": "Житомирська", "czesc": "NW"} and p["kurs_deg"] == 315, p
p = ps.parsuj("🏍 Реактивний БпЛА на північ Житомирщини з Київщини.")
assert p["czesci"] == [{"obwod": "Житомирська", "czesc": "N"}], p
p = ps.parsuj("Реактивний БпЛА курс на захід Волині")
assert p["czesci"] == [] and p["kurs_deg"] == 270, p                     # kurs, nie część
p = ps.parsuj("🏍 Чернігів: реактивний БпЛА в напрямку міста з півночі")
assert p["obwody"] == [] and p["z"] == "півночі", p          # Czernihów to nie Czerniowce
p = ps.parsuj("💣 КАБи на Дніпропетровщину")
assert p["typ"] == "kab" and p["obwody"] == []
p = ps.parsuj("Ракета на Луцьк з півдня")
assert p["typ"] == "rakieta" and p["obwody"] == ["Волинська"] and p["z"] == "півдня", p

# Strona kanału: tylko wpisy o zachodnich obwodach trafiają do dziennika.
html = "".join(
    f'<div class="tgme_widget_message" data-post="kpszsu/{n}"><div class="tgme_widget_message_text js-message_text" dir="auto">'
    f'{t}</div><time datetime="2026-12-10T17:{m}:00+00:00"></time></div>'
    for n, t, m in ((103832, "Реактивний БпЛА на півночі Рівненщини, курс на захід", "24"),
                    (103835, "Реактивний БпЛА на сході Волині, курс на захід", "35"),
                    (103836, "КАБи на Харківщину", "36")))
T = 1796924400.0        # 10.12.2026 17:40 UTC
assert ps.przetworz(html, set(), False, T) == 2
assert [z[1] for z in zapis] == ["kpszsu/103832", "kpszsu/103835"]
assert len(ps.dla_obwodu("Волинська", T)) == 1 and ps.dla_obwodu(None, T) == []

# Położenie w obwodzie.
assert weryfikator.obwod_punktu(51.253, 23.957) == ("Волинська", "W")         # pod Lubomlem
ob, cz = weryfikator.obwod_punktu(51.2945, 25.5365)                          # Maniewicze
assert ob == "Волинська" and "E" in cz, cz
assert weryfikator.obwod_punktu(52.2297, 21.0122) == (None, None)            # Warszawa
assert weryfikator.sprzeczne_czesci("NW", "E") and not weryfikator.sprzeczne_czesci("C", "E")
assert not weryfikator.sprzeczne_czesci("NE", "E")

# 10.12: punkt przy Lubomlu, PERUN go nie ma, Siły Powietrzne mówią o wschodzie Wołynia.
nep = SimpleNamespace(alert_areas=[])
per = SimpleNamespace(status={"ok": True, "last": T}, ostatnie={})
luboml = {"id": "trk_00435984", "type": "uav", "lat": 51.253, "lon": 23.957, "locality": "Рівне"}
weryfikator.zglos(luboml, {"dist_km": 12.6, "border_voiv": "lubelskie"}, 0.49, nep, per, now=T + 51)
weryfikator.krok(per, now=T + 51 + config.WERYF_CZEKAJ_S)
w = [z for z in zapis if z[0] == "weryfikator"][-1][2]
assert w["werdykt"] == "niepotwierdzony" and w["obwod"] == "Волинська" and w["czesc_obwodu"] == "W", w
assert w["pszsu_sprzeczne"] is True and w["pszsu"][0]["post"] == "kpszsu/103835", w

# Ten sam trop drugi raz — bez nowej rejestracji (11.12 liczniki rosły od powtórek).
n = weryfikator.status["zgloszone"]
weryfikator.zglos(luboml, {"dist_km": 12.6}, 0.6, nep, per, now=T + 400)
assert weryfikator.status["zgloszone"] == n

# Punkt na wschodzie Wołynia przy tym samym komunikacie — zgodny, nie sprzeczny.
wsch = {"id": "trk_w", "type": "uav", "lat": 51.2945, "lon": 25.5365}
weryfikator.zglos(wsch, {"dist_km": 79.0}, 0.3, nep, per, now=T + 60)
weryfikator.krok(per, now=T + 60 + config.WERYF_CZEKAJ_S)
assert [z for z in zapis if z[0] == "weryfikator"][-1][2]["pszsu_sprzeczne"] is False

assert stealth.RETENTION_DAYS.get("pszsu") == 365
print("OK — komunikaty PS ZSU: 10.12 „wschód Wołynia” sprzeczny z punktem pod Lubomlem")
