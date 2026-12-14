#!/usr/bin/env python3
"""Świadek z kanałów — tryb cienia (11.12.2026).

Wpisy dosłownie z kanału monitoringu zachodniej Ukrainy i Sił Powietrznych z nocy 10/11.12
oraz z 05.12 (prawdziwe zagrożenie przy Włodzimierzu). Sprawdza: rozpoznanie miejscowości
w odmianie, rolę (cel / pozycja), homonimy, werdykty dla punktów z tamtych nocy i to, że
weryfikator zapisuje wynik dopiero po SWIADEK_CZEKAJ_S — bez wpływu na punkty."""
import os
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["STRAZNIK_DATA_DIR"] = tmp.name
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from app import config, stealth, swiadek as S, weryfikator  # noqa: E402

bledy = []


def ok(w, opis):
    print(("OK   " if w else "BLAD ") + opis)
    if not w:
        bledy.append(opis)


NAZWY = {(51.43661, 24.43958): "Стара Вижівка", (51.62514, 24.96276): "Камінь-Каширський",
         (50.85033, 24.32119): "Володимир", (51.21548, 24.70077): "Ковель", (51.47878, 24.20743): "Любохини",
         (51.04049, 24.08938): "Мосир"}


def role(tekst, ctx=None):
    """(miejscowość wg współrzędnych albo tekst wpisu, rola)"""
    return [(NAZWY.get((m["kand"][0][1], m["kand"][0][2]), m["nazwa"]) if len(m["kand"]) == 1 else m["nazwa"],
             m["rola"]) for m in S.wzmianki(tekst, ctx)]


print("1. miejscowości i role")
ok(role("Волинь: / 1 герань-5 на Стару Вижівку повз Камінь-Каширський")
   == [("Стара Вижівка", "cel"), ("Камінь-Каширський", "pozycja")], "„на Стару Вижівку повз Камінь-Каширський” — cel i pozycja")
ok(role("Волинь: 1 герань-5 в бік Володимир") == [("Володимир", "cel")], "„в бік Володимир” — cel")
ok(role("Над Ковелем ‼️") == [("Ковель", "pozycja")], "„Над Ковелем” — narzędnik, pozycja")
ok(role("💥Гучно в Ковелі!") == [("Ковель", "pozycja")], "„в Ковелі” — miejscownik, pozycja")
ok(role("Ковель: Вербка / Білин ❗️")[0] == ("Ковель", "pozycja"), "nagłówek „Ковель:” to pozycja")
ok(("Вербка" in [n for n, _ in role("Ковель: Вербка / Білин ❗️")])
   and "Верба" not in [n for n, _ in role("Ковель: Вербка / Білин ❗️")], "Wierbka (Kowel) to nie Wierba (Włodzimierz)")
ok(role("Пролітає Любохини на Шацьк") == [("Любохини", "pozycja"), ("Шацьк", "cel")], "„Пролітає X на Y”")
ok(role("Луцький район - дронова небезпека") == [], "„Луцький район” to rejon, nie miejsce drona")
ok(role("Рухається в бік Польщі, район Мосира", {"Волинська"}) == [("Мосир", "pozycja")],
   "„район Мосира” z kontekstem poprzedniego wpisu; Polska to nie miejscowość")
ok(role("Реактивний БпЛА на півночі Волині, курс на Ковель.") == [("Ковель", "cel")], "SP ZSU „курс на Ковель” — cel")
r = S.wzmianki("Луцький район - дронова небезпека по реактивній герані поблизу Рівного")
ok(len(r) == 1 and r[0]["kand"][0][3] > 200000, "„поблизу Рівного” to miasto Równe, nie wieś pod Lubomlem")
ok(S.wzmianki("Реактивні БпЛА на півночі Київщини, курс на Житомирщину.") == [] or
   all(k[4] == "Житомирська" for m in S.wzmianki("Реактивні БпЛА на півночі Київщини, курс на Житомирщину.") for k in m["kand"]),
   "wpis o Kijowszczyźnie nie daje zachodnich wsi")
ok(S.wzmianki("🚀КАБи на Запорізьку область.") == [], "wpis o wschodzie — bez wzmianek")
ok(S.wzmianki("Знову на Черкаси") == [], "Czerkasy bez kontekstu — małe homonimy na zachodzie odrzucone")

print("\n2. werdykty dla punktów z 11.12 i 05.12")
T0 = 1_797_000_000.0


def posty(*wpisy):
    out = []
    for i, (dt, kanal, tekst) in enumerate(wpisy):
        out.append({"post": f"{kanal}/{i}", "t": T0 + dt, "wzmianki": S.wzmianki_kanalu(kanal, tekst, T0 + dt)})
    return out


noc = posty((-19 * 60, "monitoring_zaxid", "Волинь: / 1 герань-5 на Стару Вижівку повз Камінь-Каширський"),
            (-17 * 60, "monitoring_zaxid", "Ковель: Вербка / Білин ❗️"),
            (-13 * 60, "monitoring_zaxid", "💥Гучно в Ковелі!"),
            (-4 * 60, "monitoring_zaxid", "Волинь: / 1 герань-5 на Стару Вижівку повз Камінь-Каширський"),
            (-4 * 60 + 30, "kpszsu", "🏍 Реактивний БпЛА на півночі Волині, курс на Ковель."),
            (60, "monitoring_zaxid", "Ковель наближення ❗️"))
w = S.ocen_punkt(51.43661, 24.43958, noc, T0 - 15 * 60, T0 + 120)
ok(w["werdykt"] == "tylko_cel", f"Stara Wyżiwka 03:30 — tylko cel ({w['werdykt']})")
ok(((w["pozycja_zgloszenia"] or {}).get("lat"), (w["pozycja_zgloszenia"] or {}).get("lon")) == (51.62514, 24.96276),
   "pozycja ze zgłoszenia: Kamień Koszyrski")
w = S.ocen_punkt(50.85033, 24.32119, noc, T0 - 15 * 60, T0 + 120)
ok(w["werdykt"] == "inne_miejsca", f"Włodzimierz 03:30 — kanały piszą o innych miejscach ({w['werdykt']})")
w = S.ocen_punkt(51.21548, 24.70077, noc, T0 - 15 * 60, T0 + 120)
ok(w["werdykt"] == "pozycja_zgodna", f"Kowel 03:32 — pozycja zgodna ({w['werdykt']})")
pt = posty((-5 * 60, "monitoring_zaxid", "Волинь: 1 герань-5 в бік Переспи"),
           (0, "monitoring_zaxid", "Волинь: / 1 герань-5 в бік Володимир"),
           (60, "monitoring_zaxid", "Знову на Володимир"))
w = S.ocen_punkt(50.85033, 24.32119, pt, T0 - 15 * 60, T0 + 120)
ok(w["werdykt"] == "tylko_cel", f"Włodzimierz 05.12 20:59 — cel, nie pozycja ({w['werdykt']})")
ok(S.ocen_punkt(50.85033, 24.32119, [], T0 - 900, T0)["werdykt"] == "brak", "bez wpisów — brak")

print("\n3. weryfikator zapisuje wynik świadka po SWIADEK_CZEKAJ_S, punkty bez zmian")
zapis = []
stealth.record = lambda kind, key, data, ts=None: zapis.append((kind, key, dict(data))) or True
S._posty.clear()
S._posty.extend(noc)
perun = SimpleNamespace(status={"ok": True, "last": T0}, ostatnie={"trk_00437411": {"lat": 50.85033, "lon": 24.32119}})
weryfikator._oczekujace.clear(), weryfikator._zamkniete.clear(), weryfikator._do_zapisu.clear()
t = {"id": "trk_00437411", "type": "uav", "lat": 50.85033, "lon": 24.32119, "locality": "Володимир"}
weryfikator.zglos(t, {"dist_km": 12.5, "border_voiv": "lubelskie"}, 2.0, SimpleNamespace(alert_areas=[]), perun, now=T0)
ok(zapis == [], "PERUN potwierdził od razu, ale zapis czeka na świadka")
weryfikator.krok(perun, now=T0 + config.SWIADEK_CZEKAJ_S + 1)
ok(len(zapis) == 1 and zapis[0][0] == "weryfikator", "zapis po SWIADEK_CZEKAJ_S")
ok(zapis and zapis[0][2]["werdykt"] == "potwierdzony" and zapis[0][2]["swiadek"]["werdykt"] == "inne_miejsca",
   "PERUN „potwierdzony”, świadek „inne_miejsca” — oba zapisane")
ok(weryfikator.status["swiadek"].get("inne_miejsca") == 1, "licznik w /api/health")

if bledy:
    print(f"\nBLEDY: {len(bledy)}")
    sys.exit(1)
print("\nOK: świadek z kanałów odróżnia cel od pozycji (tryb cienia)")
