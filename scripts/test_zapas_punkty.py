# -*- coding: utf-8 -*-
"""Punkty z obu zapasów w awarii NEPTUN-a — cała droga, od wpisu kanału do powiadomienia.

Decyzja usera 21.12.2026: zapas punktuje, ale czerwony z zapasu jest niemożliwy. Prawdziwa
baza (tymczasowa), prawdziwa fuzja, atrapa wysyłki:
 1. reguła: kanał główny albo lokalny lwowski, miejscowość z bieżącego wpisu do 100 km, lubelskie
    i podkarpackie; sam cel się nie liczy, gdy obiekt leci dopiero z dalszego obwodu;
 2. awaria + zapas bez RCB: żółty, jedno powiadomienie, tytuł mówi o zapasie;
 3. ważność i przedłużanie, limit jednego progu żółtego;
 4. awaria + zapas + RCB 1., 2. i 3. stopnia: czerwony dokładnie wtedy, co bez zapasu;
 5. restart w trakcie awarii: żadnego nowego sygnału ani powiadomienia;
 6. powrót NEPTUN-a: sygnał gaśnie, żadnego drugiego powiadomienia;
 7. powiaty: do 80 km, próg żółtego powiatu, własny tytuł, ta sama blokada czerwonego, jedno
    powiadomienie, restart i powrót NEPTUN-a bez nowych, miasto otoczone powiatem dziedziczy;
 8. wyłączniki.

Uruchomienie: py scripts/test_zapas_punkty.py
"""
import asyncio
import os
import re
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
wyslane_pow = []


async def _wyslij_pow(terc, data, test):
    wyslane_pow.append((terc, data["level"], data["headline"]))
    return True
powiaty.on_send = _wyslij_pow
config.POWIATY_WYSYLKA, config.PRODUCTION = True, True      # wysyłka to atrapy powyżej, nic nie wychodzi

przesuniecie = 0.0           # sztuczny zegar bazy i fuzji
_dt = datetime


class Zegar(datetime):
    @classmethod
    def now(cls, tz=None):
        return _dt.fromtimestamp(time.time() + przesuniecie, tz)


fusion.datetime = Zegar
fusion.time = types.SimpleNamespace(time=lambda: time.time() + przesuniecie, monotonic=time.monotonic)
db.datetime = powiaty.datetime = Zegar
powiaty.time = fusion.time
db.now_iso = lambda: Zegar.now(timezone.utc).isoformat(timespec="seconds")


def teraz():
    return time.time() + przesuniecie


def od_nowa(t=0.0):
    global przesuniecie
    przesuniecie = t
    powiaty._levels().clear()
    powiaty._sesja_od = None
    wyslane_pow.clear()
    for tab in ("signals", "notif_log", "notif_log_pow", "level_state_pow"):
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
        ("lokalny kanał lwowski liczy się jak główny", "rocket_danger_lviv", "Волинська:\n🛵 Любомль 5 хв", {"lubelskie"}),
        ("kanał pomocniczy nie wystarcza", "monikppy", LUBOML, set()),
        ("potwierdzający Ukrainian_Intelligence nie daje punktów", "Ukrainian_Intelligence", LUBOML, set()),
        ("rezerwa povitryanatrivogaaa nie daje punktów", "povitryanatrivogaaa", "✈️Волинь:\n→Любомль.", set()),
        ("cel, ale dron dopiero z rówieńskiego", "kudy_letyt", "Львівщина:\nРеактивний БпЛА курсом на Шептицький з Рівненщини", set()),
        ("cel, dron z sąsiedniego Wołynia", "kudy_letyt", "Львівщина:\nРеактивний БпЛА курсом на Шептицький з Волині", {"lubelskie", "podkarpackie"}),
        ("cel daleko (Żytomierz)", "kpszsu", "🛵 Житомирщина: БпЛА курсом на Житомир", set()),
        ("sam obwód bez miejscowości", "kpszsu", "🛵 БпЛА на Волині", set()),
        # 30.12.2026 (decyzja usera): rakieta na obwód przy granicy bez miejscowości — żółty sąsiednim województwom
        ("rakiety balistyczne na Lwowszczyznę (30.12, 09:34)", "kpszsu", "🚀 Балістичні ракети на Львівщину", {"lubelskie", "podkarpackie"}),
        ("rakiety na Wołyń — tylko lubelskie", "kpszsu", "🚀 Ракети на Волинь", {"lubelskie"}),
        ("rakiety na Zakarpacie — tylko podkarpackie", "kpszsu", "🚀 Крилаті ракети курсом на Закарпаття", {"podkarpackie"}),
        ("rakiety na Tarnopolszczyznę (nie graniczy) — nic", "kpszsu", "🚀 Балістичні ракети на Тернопільщину", set()),
        ("rakieta z dalszego obwodu NA Lwowszczyznę — liczy się cel", "kpszsu", "🚀 Ракети з Хмельниччини на Львівщину", {"lubelskie", "podkarpackie"}),
        ("rakieta na Lwowszczyznę z kanału pomocniczego — nic", "monikppy", "🚀 Балістичні ракети на Львівщину", set()),
        # Kindżał (30.12.2026 13:32 kpszsu „Кинджал Львівщина!” — zapas nie znał słowa) jak balistyczna
        ("Kindżał na Lwowszczyznę (30.12, 13:32)", "kpszsu", "Кинджал Львівщина!", {"lubelskie", "podkarpackie"}),
        ("Kindżał na Stryj — cel 72 km od podkarpackiego, lubelskie z reguły obwodu", "rocket_danger_lviv", "🚀 Кинджал на Стрий", {"lubelskie", "podkarpackie"}),
        ("zestrzelony Kindżał — nic", "kpszsu", "Ракета Кинджал збита", set())):
    zo._obiekty.clear(), zo._meldunki.clear()
    wpis(kanal, 1, tekst, T)
    jest = {w for w in config.VOIVODESHIPS if any(zp.kandydat(m, w) for m in zo._meldunki)} & set(zp.WOJ)
    ok(jest == chce, f"{opis}: {sorted(jest) or 'nic'}")
zo._obiekty.clear(), zo._meldunki.clear()
wpis("kpszsu", 1, "🚀 Балістичні ракети на Львівщину", T)
k = zp.kandydat(zo._meldunki[-1], "podkarpackie")
ok(k and k["rola"] == "obwod" and k["dist_km"] == 0.0 and k["typ"] == "ballistic" and k["do"] - k["t"] == zo.TTL_SZYBKIE_S,
   "rakieta na obwód: rola „obwod”, przy granicy, ważna jak szybki obiekt (12 min)")
d = {"zapas": 1.0, **{x: k[x] for x in ("rola", "nazwa", "dist_km", "typ", "jet")}}
ok(zp.tytul(d, "podkarpackie") == "[zapas, dane przybliżone] Rakieta balistyczna, kierunek lotu: obwód lwowski (woj. podkarpackie — przy granicy)",
   f"tytuł sygnału: {zp.tytul(d, 'podkarpackie')}")
kp = zp.kandydaci_pow(zo._meldunki[-1])
ok(len(kp) == 1 and kp[0]["rola"] == "obwod" and 10 <= len(kp[0]["powiaty"]) <= 40
   and all(km <= config.ZAPAS_POWIATY_KM for km in kp[0]["powiaty"].values()), f"powiaty do {config.ZAPAS_POWIATY_KM:g} km od obwodu: {len(kp[0]['powiaty']) if kp else 0}")
from app import push_tresc
# Zmiana świadoma (bce6af6, 30.12.2026, prośba usera przed wdrożeniem): push ma szablon r=obwod,
# telefon składa nagłówek EN/UK z nazwą obwodu (scripts/test_push_tresc.py sprawdza tłumaczenia).
tp = push_tresc.zapas_obiekt({"event_type": "zapas_obiekt", "voivodeship": "podkarpackie", "details": d})
ok(tp is not None and tp.get("r") == "obwod" and tp.get("obw") == "Львівська",
   f"push: szablon dla obwodu (r=obwod, obw=Львівська): {tp}")
config.ZAPAS_RAKIETY_OBWOD = False
ok(zp.kandydat(zo._meldunki[-1], "podkarpackie") is None and not zp.kandydaci_pow(zo._meldunki[-1]), "wyłącznik STRAZNIK_ZAPAS_RAKIETY_OBWOD=0")
config.ZAPAS_RAKIETY_OBWOD = True
zo._obiekty.clear(), zo._meldunki.clear()
wpis("kpszsu", 1, LUBOML, T)
wpis("kpszsu", 2, "🛵 БпЛА на Волині", T + 60)
ok(zp.kandydat(zo._meldunki[-1], "lubelskie") is None, "stary cel obiektu się nie liczy, tylko miejscowość z bieżącego wpisu")
zo._obiekty.clear(), zo._meldunki.clear()
wpis("kudy_letyt", 3, "Львівщина:\nРеактивний БпЛА курсом на Шептицький з Рівненщини", T)
wpis("kudy_letyt", 4, "Львівщина:\nРеактивний БпЛА курсом на Шептицький", T + 90)
ok([bool(zp.kandydaci_pow(m)) for m in zo._meldunki] == [False, True] and zp.kandydat(zo._meldunki[-1], "lubelskie"),
   "powiaty tak samo; następny wpis o tym samym dronie, już bez „z rówieńskiego”, się liczy")
ok(zp.po_polsku("Ковель") == "Kowel" and zp.po_polsku("Любомль") == "Ljuboml", "nazwy łacinką, jak w aplikacji")


CHELMSKI = next(t for t, p in powiaty.powiaty().items() if p["name"] == "powiat chełmski")
MIASTO_CHELM = next(m for m, w in powiaty.MIASTA_OTOCZONE.items() if w == CHELMSKI)


async def pow_krok():
    """Jak powiaty.przelicz, bez trybu cienia: odczyt bazy, przejścia, wysyłka."""
    await krok()
    wynik, _ = powiaty._stan_na_zywo()
    powiaty._przejscia(wynik, teraz())
    for _ in range(4):
        await asyncio.sleep(0)
    return wynik


async def powiaty_test():
    global przesuniecie
    od_nowa()
    wpis("kpszsu", 60, KOWEL)
    ok(await pow_krok() == {}, "NEPTUN działa: nic")
    od_nowa()
    wpis("kpszsu", 60, KOWEL, teraz() - 100 - zp.MARGINES_S - 30)
    awaria()
    ok(await pow_krok() == {}, "wpis sprzed awarii: nic")
    wpis("kpszsu", 61, KOWEL)
    w = await pow_krok()
    p = powiaty.powiaty()
    ok(w and all(p[t]["woj"] in zp.WOJ for t in w) and all(x["level"] == "elevated" and x["score"] == 2.5 and not x["red_key"] for x in w.values()),
       f"w awarii {len(w)} powiatów żółtych, każdy dokładnie 2,5 pkt")
    d = zapasowe("zapas_pow")[0]
    ok(len(zapasowe("zapas_pow")) == 1 and d["voivodeship"] is None and d["points"] == 0 and max(d["details"]["powiaty"].values()) <= 80,
       "jeden wpis kanału = jeden sygnał z listą powiatów do 80 km, bez punktów dla województwa")
    ok(woj()["own_score"] == 2.0, "wynik województwa bez zmian")
    km = d["details"]["powiaty"][CHELMSKI]
    ok(w[CHELMSKI]["signals"][0]["title"] == f"[zapas, dane przybliżone] Dron odrzutowy, kierunek lotu: Kowel (ok. {round(km)} km od powiatu)",
       w[CHELMSKI]["signals"][0]["title"])
    # wzorzec tłumaczenia EN/UK z aplikacji musi łapać każdy układ tytułu, także miasta z powiatem wokół
    js = (Path(__file__).resolve().parents[1] / "frontend" / "panel-powiaty.js").read_text(encoding="utf-8")
    wzor = re.search(r"t\.match\(/(\^\(\[\^,\]\+\), \(kierunek lotu.*?\$)/\)", js).group(1)
    tytuly = [w[CHELMSKI]["signals"][0]["title"], w[MIASTO_CHELM]["signals"][0]["title"],
              zp.tytul_pow({"rola": "miejsce", "nazwa": "Любомль", "typ": "uav", "jet": False}, 0.4)]
    ok(all(re.match(wzor, x.removeprefix(config.ZAPAS_PREFIKS)) for x in tytuly), f"aplikacja przetłumaczy te tytuły: {tytuly[1:]}")
    ok(w[MIASTO_CHELM]["level"] == "elevated" and w[MIASTO_CHELM]["score"] == 2.5, "miasto Chełm żółte razem z powiatem chełmskim")
    ok(sorted(t for t, *_ in wyslane_pow) == sorted(w) and all(l == "elevated" and h.startswith("[zapas, dane przybliżone] Dron odrzutowy") for _, l, h in wyslane_pow),
       f"po jednym powiadomieniu na powiat ({len(wyslane_pow)}), nagłówek mówi o zapasie")
    ile = len(wyslane_pow)
    # ten sam lot, kolejne wpisy przez pół godziny
    for i in range(5):
        przesuniecie += 6 * 60
        wpis("kudy_letyt" if i % 2 else "kpszsu", 70 + i, KOWEL)
        await pow_krok()
    ok(len(wyslane_pow) == ile, "pół godziny kolejnych wpisów: żadnego następnego powiadomienia")
    wpis("kudy_letyt", 79, KOWEL)
    w = await pow_krok()
    ok(max(x["score"] for x in w.values()) == 2.5, "kilka sygnałów naraz to nadal 2,5 pkt")
    # restart
    przed = len(db.signals_since(120))
    restart_modulow()
    wpis("kpszsu", 60, LUBOML, teraz() - 500)
    wpis("kudy_letyt", 79, KOWEL, teraz() - 20)
    awaria()
    w = await pow_krok()
    ok(len(wyslane_pow) == ile and len(db.signals_since(120)) == przed and w[CHELMSKI]["level"] == "elevated", "restart w awarii: zero nowych sygnałów i powiadomień, żółty trwa")
    # powrót NEPTUN-a
    zo.ustaw_awarie(True, teraz())
    przesuniecie += 121
    zo.ustaw_awarie(True, teraz())
    w = await pow_krok()
    w = await pow_krok()
    ok(not any(x["score"] for x in w.values()) and len(wyslane_pow) == ile, "powrót NEPTUN-a: punkty z zapasu gasną, nic nowego nie wychodzi")
    db.add_signal("neptun", "neptun_threat", "lubelskie", 3.0, "Dron", {"track_id": "t9", "type": "shahed", "lat": 51.2, "lon": 24.3, "dist_km": 40.0,
                  "course": "known", "heading": 270, "confidence": "high", "source_count": 3}, "nep9")
    w = await pow_krok()
    ok(w[CHELMSKI]["level"] == "elevated" and not [x for x in wyslane_pow[ile:] if x[0] in d["details"]["powiaty"]], "NEPTUN widzi tego samego drona: powiaty z żółtym z zapasu nie dzwonią drugi raz")
    # RCB
    for stopien in (1, 2, 3):
        cz = {}
        for z_zapasem in (False, True):
            od_nowa()
            rcb(stopien)
            awaria()
            if z_zapasem:
                wpis("kpszsu", 80, KOWEL)
                db.add_signal("ua_alert", "ua_alert_border", "lubelskie", 1.0, "[zapas, dane przybliżone] Alarm powietrzny w obwodzie wołyńskim (woj. lubelskie — przy granicy)",
                              {"oblast": "Волинська", "distance_km": 0, "episode": zp._iso(teraz()), "zapas": 1.0}, f"pa{stopien}")
            w = await pow_krok()
            cz[z_zapasem] = {t for t, x in w.items() if x["level"] == "high"}, {t for t, l, _ in wyslane_pow if l == "high"}
        ok(cz[True] == cz[False] and bool(cz[True][0]) == (stopien == 3),
           f"RCB {stopien}. stopnia + oba zapasy: czerwonych powiatów {len(cz[True][0])}, bez zapasu {len(cz[False][0])}, te same (najwyżej {max(x['score'] for x in w.values())} pkt)")
    od_nowa()
    db.add_signal("neptun", "neptun_threat", "lubelskie", 3.0, "Dron", {"track_id": "t1", "type": "shahed", "lat": 51.15,
                  "lon": 23.9, "dist_km": 15.0, "course": "known", "heading": 270, "eta_border_min": 6, "confidence": "high",
                  "source_count": 3, "speed_kmh": 180}, "nep8")
    awaria()
    wpis("kpszsu", 81, KOWEL)
    w = await pow_krok()
    ponad = [x for x in w.values() if x["score"] >= config.POWIATY_PROG_CZERWONY]
    ok(ponad and any(fusion.red_key(x["signals"], Zegar.now(timezone.utc)) for x in ponad) and not any(x["level"] == "high" for x in w.values()),
       f"obiekt NEPTUN-a sprzed awarii + zapas: {len(ponad)} powiatów ponad 4 pkt i z kluczem, żaden czerwony")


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
    # od 1.8.24 nagłówek z zapasu ma własny rodzaj (przedtem: brak pola = polski); nigdy „Kilka sygnałów”
    t = push_tresc.naglowek_woj(s["signals"])
    ok(t is not None and t.get("n") == "zapas_obiekt" and push_tresc.zloz({"v": 1, **t}, "pl") == wyslane[0][3]
       and push_tresc.zloz({"v": 1, **t}, "en").startswith("[backup, approximate data] "),
       f"telefon w innym języku: nagłówek z zapasu w swoim języku, polski = wysłany, nie „Kilka sygnałów” ({t})")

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
    ok(woj()["own_score"] == 2.5 and przed == (4, 1), f"przed restartem 2,5 pkt, jedno powiadomienie {przed}")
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
    ok(s["own_score"] == 0.0 and {x["voivodeship"] for x in zapasowe("zapas_koniec")} == {"lubelskie", None}, "potem punkty z zapasu gasną od razu")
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

    print("7. powiaty")
    await powiaty_test()

    print("8. wyłączniki")
    od_nowa()
    config.ZAPAS_OBIEKTY_ZOLTY = False
    awaria()
    wpis("kpszsu", 51, KOWEL)
    await krok()
    ok(not zapasowe() and len(zo.publiczne(teraz())["zapas_obiekty"]["obiekty"]) == 1, "STRAZNIK_ZAPAS_OBIEKTY_ZOLTY=0: mapa zapasu działa, punktów nie ma")
    ok(not zapasowe("zapas_pow"), "  ten sam wyłącznik dla powiatów")
    config.ZAPAS_OBIEKTY_ZOLTY = True

asyncio.run(scenariusz())
src = Path(config.__file__).read_text(encoding="utf-8")
ok('getenv("STRAZNIK_ZAPAS_OBIEKTY_ZOLTY", "1").strip() != "0"' in src and config.ZAPAS_ALARMY_PUNKTY == 1.0, "oba wyłączniki w .env, domyślnie włączone")
ok("zapas_obiekty.run(neptun.threats_live, zapas_punkty.krok)" in (Path(config.__file__).parent / "main.py").read_text(encoding="utf-8"), "podłączone w main.py")

print(f"\n{'BŁĘDY: ' + str(len(bledy)) if bledy else 'OK: zapas daje najwyżej żółty, tylko w awarii'}")
sys.exit(1 if bledy else 0)
