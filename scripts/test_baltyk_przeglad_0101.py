# -*- coding: utf-8 -*-
"""Media bałtyckie — przypadki z przeglądu całej historii (01.01.2027).

Z 67 artykułów LT/LV/EE, które dały punkty od 03.08.2026, 39 było błędnych. Dzisiejszy
filtr odrzucał 29 z nich; ten test pilnuje pozostałych:
  • ERR News pisze odwołanie w czasie teraźniejszym („Defense Forces lift drone threat
    warning…”, 21–22.11) — szło jako ALARM; LSM „…municipalities are over” (27.11),
  • relacja LRT o alarmie na Łotwie dawała Łotwie punkty drugi raz (21.09) i po
    łotewskim odwołaniu (02.11, „…objektas nukrito”),
  • zadanie uczniów „Oro pavojus, pagrobti vaikai…: mokiniai sprendė… problemas” (11.11),
  • następstwa jako świeży incydent („Drone debris washes up on Estonia's beaches”
    30.12 — dwa razy, bo ERR zmienił słowa w adresie, a numer artykułu został).

Uruchomienie: py scripts/test_baltyk_przeglad_0101.py
"""
import asyncio
import calendar
import sys
import time
import types
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))
sys.modules.setdefault("truststore", types.SimpleNamespace(inject_into_ssl=lambda: None))
_dotenv = types.ModuleType("dotenv")
_dotenv.load_dotenv = lambda *_a, **_k: None
sys.modules.setdefault("dotenv", _dotenv)
from app import fusion  # noqa: E402
from app.collectors import rss_media as rm  # noqa: E402

sys.stdout.reconfigure(encoding="utf-8")
bledy = []
zapis, decyzje = [], []


def ok(warunek, opis):
    print(("OK   " if warunek else "BLAD ") + opis)
    if not warunek:
        bledy.append(opis)


async def fake_ingest(**kw):
    zapis.append(kw)


fusion.ingest = fake_ingest
rm.stealth.record = lambda kind, key, data, ts=None: decyzje.append(data)
T0 = calendar.timegm((2026, 11, 22, 4, 0, 0, 0, 0, 0))


def reset():
    zapis.clear()
    decyzje.clear()
    for s in (rm._baltic_active, rm._baltic_clears_seen, rm._baltic_alerted,
              rm._baltic_cleared_at, rm._baltic_wersje):
        s.clear()


def wpis(tytul, link, minut_przed=1):
    return {"title": tytul, "summary": "", "link": link,
            "published_parsed": time.gmtime(T0 - minut_przed * 60)}


def przepusc(tytul, link, kraj, reset_przed=True):
    if reset_przed:
        reset()
    asyncio.run(rm._baltic_entries([wpis(tytul, link)], "test", kraj, T0))
    return [z for z in zapis if z["points"] > 0]


def powody():
    return [d.get("reason") or "" for d in decyzje]


print("1. odwołanie po angielsku w czasie teraźniejszym")
for kraj, tytul in [
    ("EE", "Defense Forces lift drone threat warning for northeast Estonia"),
    ("EE", "Defense Forces issue, lift drone threat warning for northeast Estonia"),
    ("LV", "Possible air threats in Latvia`s Balvi and Ludzas municipalities are over"),
]:
    ok(rm._is_baltic_clear(tytul.lower(), kraj), f"odwołanie: {tytul[:60]}")
    ok(not przepusc(tytul, "https://news.err.ee/1610202574/x", kraj), "…i żadnych punktów")
# odwołanie gasi trwający alarm kraju
reset()
rm._baltic_active["EE"] = {"incident_key": "EE:1610202559", "at": T0 - 600}
rm._baltic_alerted.add("EE:1610202559")
asyncio.run(rm._baltic_entries([wpis("Defense Forces lift drone threat warning for northeast Estonia",
                                     "https://news.err.ee/1610202574/defense-forces-lift")], "err", "EE", T0))
ok(any(z["event_type"] == "baltic_clear" for z in zapis), "„lift” wygasza aktywny alarm Estonii")
ok("EE" not in rm._baltic_active, "…i zdejmuje go ze stanu")

print("2. relacja redakcji z innego kraju bałtyckiego — tylko dziennik")
for tytul in ["Dviejuose Latvijos rajonuose paskelbtas oro pavojus, objektas nukrito",
              "Latvijos kariuomenė įspėja apie galimą oro pavojų šalies oro erdvėje"]:
    ok(not przepusc(tytul, "https://www.lrt.lt/naujienos/pasaulyje/6/3101210/x", "LT"),
       f"LRT o Łotwie bez punktów: {tytul[:55]}")
    ok("relacja redakcji z innego kraju" in powody(), f"…powód w dzienniku ({powody()})")
    ok("LT" not in rm._baltic_active, "…i Litwa nie dostaje stanu alarmu")

print("3. artykuły, które nie są meldunkiem")
ok(not przepusc("Oro pavojus, pagrobti vaikai ir automobilių rinka: mokiniai sprendė suaugusiųjų problemas",
                "https://www.lrt.lt/naujienos/svietimas/45/3110375/x", "LT"), "zadanie uczniów (11.11)")
ok(not przepusc("Drone debris washes up on Estonia's beaches",
                "https://news.err.ee/1610236735/drone-debris-washes-up-on-estonia-s-beaches", "EE"),
   "szczątki na plaży (30.12)")
ok(not przepusc("Latvian armed forces outline reasons for multiple drone alerts",
                "https://eng.lsm.lv/article/society/defence/x.a671452/", "LV"), "wyjaśnienia po fakcie (11.11)")
ok(not przepusc("Controlled explosions destroy downed drone in northern Latvia",
                "https://eng.lsm.lv/article/society/defence/x.a658965/", "LV"), "detonacja zestrzelonego drona (15.08)")

print("4. ten sam artykuł pod nowym adresem nie punktuje drugi raz")
reset()
asyncio.run(rm._baltic_entries([wpis("Drone entered Estonian airspace near Narva",
                                     "https://news.err.ee/1610999999/drone-entered-estonian-airspace")], "err", "EE", T0))
n = len([z for z in zapis if z["event_type"] == "baltic_context"])
asyncio.run(rm._baltic_entries([wpis("Russian drone entered Estonian airspace near Narva",
                                     "https://news.err.ee/1610999999/russian-drone-entered-estonian-airspace")],
                               "err", "EE", T0 + 120))
klucze = {z["dedup_key"] for z in zapis if z["event_type"] == "baltic_context"}
ok(n > 0, f"pierwsza wersja daje incydent ({n})")
ok(len(klucze) == n, f"druga wersja ma te same klucze deduplikacji ({len(klucze)} vs {n})")

print("5. prawdziwe alarmy z historii przechodzą dalej")
for kraj, tytul, link in [
    ("EE", "Kaitsevägi andis võimaliku drooniohu hoiatuse Lääne- ja Ida-Virumaale", "https://www.err.ee/1610202559/x"),
    ("LV", "Izsludināts gaisa telpas apdraudējums Ludzas novadā", "https://www.lsm.lv/raksts/x.a673685/"),
    ("LV", "Air threat alert in Ludza municipality of Latvia", "https://eng.lsm.lv/article/x.a671412/"),
    ("LT", "Dėl dronų pavojaus Utenos ir Vilniaus apskrityse paskelbtas tikėtinas oro pavojus",
     "https://www.lrt.lt/naujienos/verslo-pozicija/692/3007328/x"),
    ("LT", "Panevėžio ir Šiaulių apskrityse – raudonas oro pavojus, Kaune stabdomi skrydžiai",
     "https://www.15min.lt/naujiena/aktualu/lietuva/x-56-2787174"),
]:
    z = przepusc(tytul, link, kraj)
    ok(bool(z) and all(x["event_type"] == "baltic_alert" for x in z), f"alarm {kraj}: {tytul[:55]}")

print()
if bledy:
    print(f"BŁĘDY: {len(bledy)}")
    sys.exit(1)
print("Wszystko OK")
