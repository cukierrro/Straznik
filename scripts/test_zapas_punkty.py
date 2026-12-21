# -*- coding: utf-8 -*-
"""Punkty z obu zapasów w awarii NEPTUN-a — cała droga, od wpisu kanału do powiadomienia.

Decyzja usera 21.12.2026: zapas punktuje, ale czerwony z zapasu jest niemożliwy. Prawdziwa
baza (tymczasowa), prawdziwa fuzja, atrapa wysyłki:
 1. reguła: główny kanał, miejscowość z bieżącego wpisu do 100 km, lubelskie i podkarpackie;
 2. awaria + zapas bez RCB: żółty, jedno powiadomienie, tytuł mówi o zapasie;
 3. ważność i przedłużanie, limit jednego progu żółtego;
 4. awaria + zapas + RCB 1., 2. i 3. stopnia: czerwony dokładnie wtedy, co bez zapasu;
 5. restart w trakcie awarii: żadnego nowego sygnału ani powiadomienia;
 6. powrót NEPTUN-a: sygnał gaśnie, żadnego drugiego powiadomienia;
 7. powiaty: reguła ich nie dotyka; wyłączniki.

Uruchomienie: py scripts/test_zapas_punkty.py
"""
import asyncio
import os
import sys
import tempfile
import time
import types
from datetime import datetime, timezone
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["STRAZNIK_DATA_DIR"] = tmp.name
for zmienna in ("STRAZNIK_ZAPAS_OBIEKTY_ZOLTY", "ZAPAS_ALARMY_PUNKTY"):
    os.environ.pop(zmienna, None)
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
sys.modules.setdefault("dotenv", types.SimpleNamespace(load_dotenv=lambda *a, **k: None))
from app import (config, db, fusion, notify, powiaty, push_tresc, stealth,        # noqa: E402
                 zapas_alarmy as za, zapas_obiekty as zo, zapas_punkty as zp)
from app.collectors import neptun                                                 # noqa: E402

bledy = []


def ok(warunek, opis):
    print(("  OK   " if warunek else "  BŁĄD ") + opis)
    if not warunek:
        bledy.append(opis)


stealth.record = lambda *a, **k: True
db.init()
wyslane = []


async def _zmiana(voiv, level, score, signals, **kw):
    wyslane.append((voiv, level, score, notify.alarm_headline(signals)))
    db.log_notif(voiv, level)
fusion.on_level_change = _zmiana

przesuniecie = 0.0           # sztuczny zegar bazy i fuzji
_dt = datetime


class Zegar(datetime):
    @classmethod
    def now(cls, tz=None):
        return _dt.fromtimestamp(time.time() + przesuniecie, tz)


fusion.datetime = Zegar
fusion.time = types.SimpleNamespace(time=lambda: time.time() + przesuniecie, monotonic=time.monotonic)
db.datetime = Zegar
db.now_iso = lambda: Zegar.now(timezone.utc).isoformat(timespec="seconds")


def teraz():
    return time.time() + przesuniecie


def od_nowa(t=0.0):
    global przesuniecie
    przesuniecie = t
    for tab in ("signals", "notif_log"):
        db._conn.execute(f"DELETE FROM {tab}")
    db._conn.commit()
    fusion._qualified_at.clear()
    poziomy = fusion._levels()
    for v in list(poziomy):
        poziomy[v] = "none"
        db.save_level(v, "none")
    restart_modulow()
    wyslane.clear()


def restart_modulow():
    """To, co ginie z pamięci przy restarcie serwera. Baza zostaje."""
    zo._obiekty.clear(), zo._meldunki.clear(), zo._widziane.clear(), zo._ostatni_typ.clear()
    zo._zle_od = zo._dobrze_od = zo._aktywny_od = None
    zp._otwarte = None
    za._bufor.clear()
    za._alarmy = za.Alarmy()
    za._baza = za._padl_od = za._wrocil_od = None
    za._zniknal.clear()
    za.status.update(aktywny=False, od=None, gotowy=False, last=None, ostatni_id=None, ostatni_wpis=None, od_zera=False)
    neptun._episodes.clear(), neptun._absent_since.clear()
    fusion._qualified_at.clear()


def wpis(kanal, nr, tekst, t=None):
    """Wpis kanału → obiekty i meldunki, tak jak w zapas_obiekty.przetworz."""
    t = teraz() if t is None else t
    for o in zo.przyjmij(kanal, tekst, t):
        zo._meldunki.append({"kanal": kanal, "nr": nr, "t": t, "ttl": zo._ttl(o), "o": o})


async def krok():
    await zp.krok(zo._meldunki, zo._aktywny_od, zo.wrocil(teraz()), teraz())
    await fusion.reevaluate()
    await asyncio.sleep(0)


def awaria():
    zo.ustaw_awarie(False, teraz() - 100)
    zo.ustaw_awarie(False, teraz())


def rcb(stopien, voiv="lubelskie"):
    db.add_signal("rcb", "rso_alert", voiv, config.RCB_LEVEL_POINTS[stopien], f"Alert RCB {stopien}. stopnia",
                  {"rso_id": f"r{stopien}", "rcb_level": stopien}, f"rcb{stopien}{teraz()}")


def woj(v="lubelskie"):
    return fusion.compute_state()["voivodeships"][v]


def zapasowe(typ="zapas_obiekt"):
    return [s for s in db.signals_since(60) if s["event_type"] == typ]


KOWEL = "🏍 Волинь: реактивний БпЛА курсом на Ковель"
LUBOML = "🛵 Волинь: БпЛА курсом на Любомль"

print("1. reguła")
od_nowa()
T = teraz()
for opis, kanal, tekst, chce in (
        ("cel do 100 km, kpszsu", "kpszsu", LUBOML, {"lubelskie"}),
        ("cel do 100 km, kudy_letyt", "kudy_letyt", LUBOML, {"lubelskie"}),
        ("kanał pomocniczy nie wystarcza", "monikppy", LUBOML, set()),
        ("cel daleko (Żytomierz)", "kpszsu", "🛵 Житомирщина: БпЛА курсом на Житомир", set()),
        ("sam obwód bez miejscowości", "kpszsu", "🛵 БпЛА на Волині", set())):
    zo._obiekty.clear(), zo._meldunki.clear()
    wpis(kanal, 1, tekst, T)
    jest = {w for w in config.VOIVODESHIPS if any(zp.kandydat(m, w) for m in zo._meldunki)} & set(zp.WOJ)
    ok(jest == chce, f"{opis}: {sorted(jest) or 'nic'}")
zo._obiekty.clear(), zo._meldunki.clear()
wpis("kpszsu", 1, LUBOML, T)
wpis("kpszsu", 2, "🛵 БпЛА на Волині", T + 60)
ok(zp.kandydat(zo._meldunki[-1], "lubelskie") is None, "stary cel obiektu się nie liczy, tylko miejscowość z bieżącego wpisu")
ok(zp.po_polsku("Ковель") == "Kowel" and zp.po_polsku("Любомль") == "Ljuboml", "nazwy łacinką, jak w aplikacji")


async def scenariusz():
    global przesuniecie
    print("2. awaria + zapas, bez RCB")
    od_nowa()
    wpis("kpszsu", 10, KOWEL)
    await krok()
    ok(not zapasowe() and woj()["level"] == "none", "NEPTUN działa: ten sam wpis nic nie daje")
    zo.ustaw_awarie(False, teraz() - 30)
    zo.ustaw_awarie(False, teraz())
    await krok()
    ok(not zapasowe(), "30 s awarii: jeszcze nic")
    od_nowa()
    wpis("kpszsu", 9, KOWEL, teraz() - 100 - zp.MARGINES_S - 30)
    awaria()
    await krok()
    ok(not zapasowe(), "wpis sprzed awarii nie zapala żółtego")
    wpis("kpszsu", 10, KOWEL)
    await krok()
    s = woj()
    ok(s["level"] == s["alert_level"] == "elevated" and s["own_score"] == config.THRESHOLD_ELEVATED and s["red_key"] is None,
       f"żółty, dokładnie {s['own_score']} pkt")
    ok(wyslane == [("lubelskie", "elevated", 2.0, "[zapas, dane przybliżone] Dron odrzutowy, kierunek lotu: Kowel "
                    f"(woj. lubelskie — ok. {round(zapasowe()[0]['details']['dist_km'])} km)")], f"jedno powiadomienie: {wyslane}")
    d = zapasowe()[0]["details"]
    ok(not {"lat", "lon", "eta_border_min", "track_id"} & set(d), "sygnał bez współrzędnych i czasu dolotu")
    inne = {k: v["level"] for k, v in fusion.compute_state()["voivodeships"].items() if k != "lubelskie"}
    ok(set(inne.values()) == {"none"}, "sąsiednie województwa bez zmian (nic nie przechodzi dalej)")
    ok(push_tresc.naglowek_woj(s["signals"]) is None, "telefon w innym języku dostaje polski nagłówek, nie „Kilka sygnałów”")

    print("3. ważność, przedłużanie, limit")
    wpis("kudy_letyt", 11, KOWEL)
    await krok()
    ok(len(zapasowe()) == 1, "kolejny wpis w czasie ważności nie dokłada sygnału")
    przesuniecie += 6 * 60
    wpis("kudy_letyt", 12, KOWEL)
    przesuniecie += 5 * 60 + 50
    await krok()
    s = woj()
    ok(len(zapasowe()) == 2 and s["own_score"] == 2.0, "przedłużenie tuż przed końcem; dwa sygnały to nadal 2,0 pkt")
    przesuniecie += 5 * 60
    await krok()
    ok(woj()["own_score"] == 2.0, "drugi sygnał trzyma do 12 min od swojego wpisu")
    przesuniecie += 90
    await krok()
    ok(woj()["own_score"] == 0.0, "bez nowych wpisów punkty gasną od razu, bez godzinnego wygaszania")
    ok(len(wyslane) == 1, "nadal jedno powiadomienie")

    print("4. zapas razem z RCB")
    za_alarm = {"oblast": "Волинська", "distance_km": 0, "episode": None, "zapas": 1.0}
    for stopien in (1, 2, 3):
        wynik = {}
        for z_zapasem in (False, True):
            od_nowa()
            rcb(stopien)
            awaria()
            if z_zapasem:
                wpis("kpszsu", 20, KOWEL)
                za_alarm["episode"] = zp._iso(teraz())
                db.add_signal("ua_alert", "ua_alert_border", "lubelskie", 1.0, "[zapas, dane przybliżone] Alarm", dict(za_alarm), f"a{stopien}")
            await krok()
            s = woj()
            wynik[z_zapasem] = (s["level"], s["alert_level"], bool(s["red_key"]))
            punkty = s["own_score"]
        ok((wynik[True][0] == "high") == (wynik[False][0] == "high") and wynik[True][2] == wynik[False][2],
           f"RCB {stopien}. stopnia: bez zapasu {wynik[False][0]}, z oboma zapasami {wynik[True][0]} ({punkty} pkt)")
        ok(wynik[True][0] == ("high" if stopien == 3 else "elevated"), "  czerwony tylko przy 3. stopniu")
        ok([w[1] for w in wyslane] == ["high" if stopien == 3 else "elevated"], "  jedno powiadomienie, właściwy poziom")
    # stary obiekt NEPTUN-a sprzed awarii nadal ma klucz czerwonego: punktów brakuje, zapas ich nie dołoży
    od_nowa()
    db.add_signal("neptun", "neptun_threat", "lubelskie", 3.0, "Dron", {"track_id": "t1", "type": "shahed", "lat": 51.15,
                  "lon": 23.9, "dist_km": 15.0, "course": "known", "heading": 270, "eta_border_min": 6, "confidence": "high",
                  "source_count": 3, "speed_kmh": 180}, "nep1")
    awaria()
    wpis("kpszsu", 21, KOWEL)
    await krok()
    s = woj()
    ok(fusion.red_key(s["signals"]) is not None and s["own_score"] == 5.0 and s["level"] == s["alert_level"] == "elevated",
       "obiekt NEPTUN-a 3,0 + zapas 2,0 = 5,0 pkt i jest klucz, a mimo to żółty")

    print("5. restart w trakcie awarii")
    od_nowa()
    awaria()
    wpis("kpszsu", 30, KOWEL)
    za.przyjmij([{"kanal": "UkraineAlarmSignal", "id": 1, "t": teraz() - 200, "tekst": "🟡 Ковельський район (Волинська обл.)\nЖовтий рівень тривоги."}], teraz())
    N = types.SimpleNamespace(alerts_live=lambda now=None: False, alert_areas=[], status={"alerts_at": None}, _episodes=neptun._episodes,
                              _norm_since=neptun._norm_since, _alert_start=neptun._alert_start, _alert_end=neptun._alert_end)
    za.przelacz(N, teraz() - 95)
    za.przyjmij([], teraz())
    za.przelacz(N, teraz())
    await za.punkty(N, teraz())
    await krok()
    przed = len(db.signals_since(60)), len(wyslane)
    ok(woj()["own_score"] == 2.5 and przed == (3, 1), f"przed restartem 2,5 pkt, jedno powiadomienie {przed}")
    restart_modulow()
    przesuniecie += 40
    neptun.restore_episodes()
    ok(neptun._episodes.get("Волинська", {}).get("zapas") is True, "epizod z zapasu odtworzony z bazy")
    # ten sam kanał czytany od nowa: stary wpis i wpis, którego poprzedni proces nie użył
    wpis("kpszsu", 29, LUBOML, teraz() - 400)
    wpis("kpszsu", 30, KOWEL, teraz() - 40)
    awaria()
    za.przyjmij([{"kanal": "UkraineAlarmSignal", "id": 1, "t": teraz() - 240, "tekst": "🟡 Ковельський район (Волинська обл.)\nЖовтий рівень тривоги."}], teraz())
    za.przelacz(N, teraz() - 95)
    za.przelacz(N, teraz())
    await za.punkty(N, teraz())
    for _ in range(3):
        await krok()
    ok((len(db.signals_since(60)), len(wyslane)) == przed and woj()["level"] == "elevated", "po restarcie: zero nowych sygnałów i powiadomień, żółty trwa")
    od_nowa()
    wpis("kpszsu", 31, KOWEL, teraz() - 600)
    awaria()
    await krok()
    ok(not zapasowe() and not wyslane, "zimny start: 10-minutowy wpis z kanału nie robi powiadomienia")

    print("6. powrót NEPTUN-a")
    od_nowa()
    awaria()
    wpis("kpszsu", 40, KOWEL)
    await krok()
    zo.ustaw_awarie(True, teraz())
    await krok()
    ok(woj()["own_score"] == 2.0, "pierwsze 2 min działania NEPTUN-a: zapas jeszcze trwa")
    przesuniecie += 121
    zo.ustaw_awarie(True, teraz())
    await krok()
    await krok()
    s = woj()
    ok(s["own_score"] == 0.0 and len(zapasowe("zapas_koniec")) == 1, "potem punkty z zapasu gasną od razu")
    ok(s["level"] == "elevated" and s.get("podtrzymanie"), "poziom schodzi po zwykłym podtrzymaniu 10 min")
    db.add_signal("neptun", "neptun_threat", "lubelskie", 2.2, "Dron", {"track_id": "t2", "type": "shahed", "lat": 51.2, "lon": 24.7,
                  "dist_km": 60.0, "course": "known", "confidence": "medium", "source_count": 1}, "nep2")
    await krok()
    ok(len(wyslane) == 1, "NEPTUN widzi tego samego drona: drugiego powiadomienia nie ma")
    restart_modulow()
    db._conn.execute("DELETE FROM signals WHERE event_type='zapas_koniec' OR source='neptun'")
    ok(woj()["own_score"] == 2.0, "(NEPTUN wrócił w trakcie restartu: sygnał z bazy jeszcze ważny)")
    zo.ustaw_awarie(True, teraz() - 130)
    zo.ustaw_awarie(True, teraz())
    await krok()
    ok(woj()["own_score"] == 0.0, "po restarcie z działającym NEPTUN-em zapas też jest zamykany")

    print("7. powiaty i wyłączniki")
    od_nowa()
    awaria()
    wpis("kpszsu", 50, KOWEL)
    await krok()
    wynik, _ = powiaty.oblicz(db.signals_since(60), Zegar.now(timezone.utc).replace(microsecond=0))
    ok(wynik == {}, "żaden powiat nie dostaje punktów z reguły wojewódzkiej")
    od_nowa()
    config.ZAPAS_OBIEKTY_ZOLTY = False
    awaria()
    wpis("kpszsu", 51, KOWEL)
    await krok()
    ok(not zapasowe() and len(zo.publiczne(teraz())["zapas_obiekty"]["obiekty"]) == 1, "STRAZNIK_ZAPAS_OBIEKTY_ZOLTY=0: mapa zapasu działa, punktów nie ma")
    config.ZAPAS_OBIEKTY_ZOLTY = True

asyncio.run(scenariusz())
src = Path(config.__file__).read_text(encoding="utf-8")
ok('getenv("STRAZNIK_ZAPAS_OBIEKTY_ZOLTY", "1").strip() != "0"' in src and config.ZAPAS_ALARMY_PUNKTY == 1.0, "oba wyłączniki w .env, domyślnie włączone")
ok("zapas_obiekty.run(neptun.threats_live, zapas_punkty.krok)" in (Path(config.__file__).parent / "main.py").read_text(encoding="utf-8"), "podłączone w main.py")

print(f"\n{'BŁĘDY: ' + str(len(bledy)) if bledy else 'OK: zapas daje najwyżej żółty, tylko w awarii'}")
sys.exit(1 if bledy else 0)
