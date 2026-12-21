# -*- coding: utf-8 -*-
"""Zapas alarmów UA na czas awarii NEPTUN-a (app/zapas_alarmy.py, decyzja usera 21.12.2026).

Na prawdziwych wpisach kanału z awarii 21.12 (scripts/dane_testowe/zapas_alarmy_wpisy.json):
 1. czytanie: początek, koniec, zmiana poziomu, miasto kontra rejon, Kijów, wpisy bez alarmu;
 2. przełączenie na zapas i z powrotem w trakcie alarmu: ten sam epizod, zero drugich sygnałów;
 3. cisza, błąd i przejęty kanał = zapas niedostępny, a nie „brak alarmów”;
 4. przerwa w odczytach: doczytanie starszych wpisów, odwołanie nie ginie;
 5. punkty jak z NEPTUN-a (decyzja usera 21.12), wyłączalne; czerwony z zapasu niemożliwy (województwa i powiaty);
 6. wyłącznik, oznaczenie w stanie publicznym, stan bez zapasu bez zmian.

Uruchomienie: py scripts/test_zapas_alarmy.py
"""
import asyncio
import json
import os
import re
import sys
import tempfile
import types
from datetime import datetime, timezone
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["STRAZNIK_DATA_DIR"] = tmp.name
for zmienna in ("STRAZNIK_ZAPAS_ALARMY", "ZAPAS_ALARMY_PUNKTY"):
    os.environ.pop(zmienna, None)
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
sys.modules.setdefault("dotenv", types.SimpleNamespace(load_dotenv=lambda *a, **k: None))
from app import config, fusion, powiaty, stealth, zapas_alarmy as z        # noqa: E402
from app.collectors import neptun                                         # noqa: E402

bledy = []
DOMYSLNE_PUNKTY = config.ZAPAS_ALARMY_PUNKTY


def sprawdz(warunek, opis):
    print(("  OK   " if warunek else "  BLAD ") + opis)
    if not warunek:
        bledy.append(opis)


DANE = json.loads((ROOT / "scripts" / "dane_testowe" / "zapas_alarmy_wpisy.json").read_text(encoding="utf-8"))
AWARIA, OSOBNE = DANE["awaria"], DANE["osobne"]
ts = lambda x: datetime.fromisoformat(x.replace("Z", "+00:00")).timestamp()      # noqa: E731
o = lambda s: ts(f"2026-12-21T{s}+00:00")                                          # noqa: E731
stealth.record = lambda *a, **k: True


def strona(surowe, tytul="єТривога", kanal="UkraineAlarmSignal"):
    """Podgląd kanału w układzie, jaki oddaje t.me/s/."""
    return (f'<html><head><meta property="og:title" content="{tytul}"></head><body>' + "".join(
        f'<div class="tgme_widget_message_wrap"><div class="tgme_widget_message" data-post="{kanal}/{w["id"]}">'
        f'<div class="tgme_widget_message_text js-message_text" dir="auto">{w["h"]}</div>'
        f'<a class="tgme_widget_message_date" href="#"><time datetime="{w["t"]}" class="time">x</time></a></div></div>'
        for w in surowe) + "</body></html>")


def wpis(surowy):
    return z.wpisy(strona([surowy]))[0]


WPISY = [wpis(w) for w in AWARIA]


class Neptun:
    """Atrapa: prawdziwe funkcje epizodów, sztuczna dostępność i lista alarmów."""
    def __init__(self):
        self.zywy, self.alert_areas, self._episodes = True, [], neptun._episodes
        self.status = {"alerts_at": 1.0}
        self._norm_since, self._alert_start, self._alert_end = (
            neptun._norm_since, neptun._alert_start, neptun._alert_end)

    def alerts_live(self, now=None):
        return self.zywy


sygnaly = []


async def _ingest(**kw):
    sygnaly.append(kw)
    return True


def od_nowa():
    z._bufor.clear()
    z._alarmy = z.Alarmy()
    z._baza = z._padl_od = z._wrocil_od = None
    z._zniknal.clear()
    z.status.update(aktywny=False, od=None, gotowy=False, last=None, ostatni_id=None, ostatni_wpis=None,
                    error=None, luki=0, od_zera=False)
    neptun._episodes.clear()
    neptun._absent_since.clear()
    sygnaly.clear()
    config.ZAPAS_ALARMY_PUNKTY = 0.0


def rejony():
    return {(a["o"], a["n"]): a["l"] for a in z.obszary()}


KOR = {"w": "raion", "k": "коростенський", "n": "Коростенський район", "o": "Житомирська область",
       "l": "yellow", "s": "2026-12-21T11:10:10.123456Z", "r": ""}

print("1. czytanie wpisów")
tekst = {w["id"]: w["tekst"] for w in WPISY}
sprawdz(z.zdarzenia(tekst[733769]) == [("yellow", "raion", "Рівненська", "Сарненський район")], "początek alarmu rejonu")
sprawdz(z.zdarzenia(tekst[733790]) == [("koniec", "raion", "Волинська", "Камінь-Каширський район"),
                                       ("koniec", "raion", "Волинська", "Луцький район")], "odwołanie dla listy rejonów")
sprawdz({e[0] for e in z.zdarzenia(wpis(OSOBNE["obnizony"])["tekst"])} == {"yellow"},
        "„відбій червоної, жовта ще триває” = nadal alarm (żółty), nie odwołanie")
sprawdz([e[0] for e in z.zdarzenia(wpis(OSOBNE["obnizony_lista"])["tekst"])] == ["red", "yellow"], "dwa poziomy w jednym wpisie, po kolei")
d = z.zdarzenia(wpis(OSOBNE["dwa_akapity"])["tekst"])
sprawdz([e[0] for e in d if e[2] == "Чернігівська"] == ["yellow"] * 2 and {e[0] for e in d if e[2] == "Запорізька"} == {"koniec"},
        "początki i odwołania w osobnych akapitach jednego wpisu")
sprawdz(z.zdarzenia(wpis(OSOBNE["kijow"])["tekst"]) == [("yellow", "oblast", "Київ", "м. Київ")], "Kijów bez nazwy obwodu")
sprawdz(z.zdarzenia(wpis(OSOBNE["obwod_kab"])["tekst"]) == [], "zagrożenie bombami dla obwodu to nie alarm")
sprawdz(all(not z.zdarzenia(t) for t in tekst.values() if "Загроза" in t), "zagrożenia dla miejscowości to nie alarmy")
sprawdz(z.zdarzenia(tekst[733798]) == [] and z.liczby_z_mapy(tekst[733798]) == (20, 14), "wpis z mapą co godzinę: tylko liczby")
for zly in ("🔴 <script>alert(1)</script> (Волинська обл.)\nЧервоний рівень тривоги", "🔴 Ковельський район (Мордорська обл.)\nтривоги",
            "Відбій тривоги", "", "🟢 Відбій тривоги\n• " + "А" * 5000 + " (Волинська обл.)"):
    sprawdz(z.zdarzenia(zly) == [], f"odrzucone: {zly[:40]!r}")

A = z.Alarmy()
A.zastosuj({"t": 0, "tekst": "🔴 Харківський район (Харківська обл.)\nЧервоний рівень тривоги."})
A.zastosuj(wpis(OSOBNE["miasto_poczatek"]))
sprawdz(len(A.czynne) == 1, "alarm miasta nie tworzy drugiego alarmu")
A.zastosuj(wpis(OSOBNE["miasto_koniec"]))
sprawdz(len(A.czynne) == 1, "odwołanie dla MIASTA nie gasi alarmu rejonu")
s0 = A.obszary()[0]["s"]
A.zastosuj({"t": 900, "tekst": "🟡 Харківський район (Харківська обл.)\nВідбій червоної тривоги, жовта тривога ще триває."})
sprawdz(A.obszary()[0]["l"] == "yellow" and A.obszary()[0]["s"] == s0, "zmiana poziomu: ten sam alarm, ten sam początek")
A.zastosuj({"t": 950, "tekst": "🟢 Харківська обл.\nВідбій тривоги."})
sprawdz(not A.czynne, "odwołanie obwodu gasi jego rejony")
oba = wpis(OSOBNE["koniec_i_poczatek"])
sprawdz({e[0] for e in z.zdarzenia(oba["tekst"])} == {"yellow", "koniec"} and len({e[3] for e in z.zdarzenia(oba["tekst"])}) == 1,
        "19.12 10:34: ten sam rejon w początkach i odwołaniach jednego wpisu")
A = z.Alarmy()
A.zastosuj({"t": 0, "tekst": "🟡 Хмільницький район (Вінницька обл.)\nЖовтий рівень тривоги."})
A.zastosuj(oba)
sprawdz(len(A.czynne) == 1, "trwał: odwołano i ogłoszono znowu, więc trwa dalej")
A = z.Alarmy()
A.zastosuj(oba)
sprawdz(not A.czynne, "nie trwał: ogłoszono i odwołano, więc nie wisi")
W = z.wpisy(strona(AWARIA[:20]))
sprawdz([w["id"] for w in W] == [w["id"] for w in AWARIA[:20]] and W[0]["tekst"] == WPISY[0]["tekst"], "strona kanału → wpisy z zachowanymi liniami")

print("2. przełączenie w trakcie alarmu (awaria 21.12, 11:17–12:46 UTC)")
for czesc in (0.0, 1.0):
    od_nowa()
    config.ZAPAS_ALARMY_PUNKTY = czesc
    fusion.ingest = _ingest
    N = Neptun()

    async def przebieg():
        N.alert_areas = [dict(KOR)]
        await neptun._handle_alerts({"raions": [{"name": KOR["n"], "oblast": KOR["o"], "level": "yellow", "since": KOR["s"]}]}, o("11:12:00"))
        przed = len(sygnaly)
        z.przyjmij([w for w in WPISY if w["t"] <= o("11:16:30")], o("11:16:30"))
        z.przelacz(N, o("11:16:57"))
        N.zywy = False
        zapis = {}
        t = o("11:17:00")
        while t < o("12:46:00"):
            z.przyjmij([w for w in WPISY if t - 40 < w["t"] <= t], t)
            z.przelacz(N, t)
            await z.punkty(N, t)
            zapis[t] = (z.dziala(t), rejony())
            t += 15
        return przed, zapis
    przed, zapis = asyncio.run(przebieg())
    if not czesc:
        sprawdz(not zapis[o("11:18:15")][0] and zapis[o("11:18:30")][0], "zapas włącza się po 90 s bez NEPTUN-a, nie wcześniej")
        sprawdz(z._iso(z.status["od"])[11:19] == "11:17:00", "stan mówi, od kiedy nie ma alarmów z NEPTUN-a")
        sprawdz(list(zapis[o("11:18:30")][1]) == [(KOR["o"], KOR["n"])], "alarm sprzed awarii trwa dalej")
        sprawdz(("Волинська область", "Луцький район") in zapis[o("11:33:00")][1]
                and ("Волинська область", "Камінь-Каширський район") in zapis[o("11:38:00")][1], "Wołyń 11:32–11:43: zapas widzi alarm przy granicy")
        sprawdz(not any("Волинська" in k[0] or "Рівненська" in k[0] for k in zapis[o("11:44:30")][1]), "po odwołaniu alarm znika")
        sprawdz(not any("Житомирська" in k[0] for k in zapis[o("12:16:30")][1]), "odwołanie alarmu, który zaczął się przed awarią, też działa")
        sprawdz(len(sygnaly) == przed == 2, "punkty = 0: zapas nie dodał żadnego sygnału")
        sprawdz("Житомирська" in neptun._episodes, "zapas nie zamyka epizodu NEPTUN-a (zrobi to NEPTUN)")
    else:
        nowe = [s for s in sygnaly[przed:]]
        st = [s for s in nowe if s["event_type"] == "ua_alert_border"]
        sprawdz(sorted({s["details"]["oblast"] for s in st}) == ["Волинська", "Рівненська"] and len(st) == 4,
                "punkty = 1: po jednym sygnale na nowy obwód, bez powtórki trwającego Żytomierza")
        sprawdz(all(s["details"]["zapas"] == 1.0 and s["title"].startswith("[zapas, dane przybliżone] Alarm powietrzny w obwodzie ") for s in st), "sygnały są podpisane jako zapas")
        sprawdz({s["details"]["oblast"] for s in nowe if s["event_type"] == "ua_alert_end"} == {"Волинська", "Рівненська"}, "zapas kończy epizody, które sam zaczął")
        sprawdz("Житомирська" in neptun._episodes, "epizod zaczęty przez NEPTUN zostaje jemu")

print("   powrót NEPTUN-a w trakcie alarmu zaczętego w awarii")
od_nowa()
config.ZAPAS_ALARMY_PUNKTY = 1.0
N = Neptun()


async def powrot():
    z.przyjmij(WPISY[:1], o("11:16:00"))
    z.przelacz(N, o("11:16:00"))
    N.zywy = False
    z.przelacz(N, o("11:17:00"))
    z.przyjmij([w for w in WPISY if w["t"] <= o("11:33:00")], o("11:33:00"))
    z.przelacz(N, o("11:33:00"))
    await z.punkty(N, o("11:33:00"))
    ile = len(sygnaly)
    ep = {k: v["episode"] for k, v in neptun._episodes.items()}
    N.zywy = True
    ramka = {"raions": [{"name": "Луцький район", "oblast": "Волинська область", "level": "yellow", "since": "2026-12-21T11:32:12Z"},
                        {"name": "Сарненський район", "oblast": "Рівненська область", "level": "yellow", "since": "2026-12-21T11:20:24Z"}]}
    neptun._set_alert_areas(ramka)
    z.przelacz(N, o("11:33:30"))
    bez_listy = z._wrocil_od              # połączony, ale lista jeszcze sprzed awarii
    N.alert_areas = neptun.alert_areas
    await neptun._handle_alerts(ramka, o("11:34:00"))
    N.status["alerts_at"] = neptun.status["alerts_at"]
    z.przelacz(N, o("11:34:00"))
    w_trakcie = z.status["aktywny"]
    z.przelacz(N, o("11:35:45"))
    przed_czasem = z.status["aktywny"]
    z.przelacz(N, o("11:36:00"))
    return ile, ep, w_trakcie, przed_czasem, bez_listy
ile, ep, w_trakcie, przed_czasem, bez_listy = asyncio.run(powrot())
sprawdz(bez_listy is None, "samo połączenie bez świeżej listy to jeszcze nie powrót NEPTUN-a")
sprawdz(w_trakcie and przed_czasem and not z.status["aktywny"], "zapas oddaje alarmy po 2 min działania NEPTUN-a, nie wcześniej")
sprawdz(ile == len(sygnaly) == 6 and {k: v["episode"] for k, v in neptun._episodes.items()} == ep, "NEPTUN zastaje ten sam epizod: żadnego drugiego sygnału")
sprawdz(z._baza[1] == N.alert_areas, "po oddaniu punktem wyjścia jest znów lista NEPTUN-a")
N.zywy = True
z.przelacz(N, o("11:37:00"))
N.zywy = False
z.przelacz(N, o("11:37:03"))
z.przelacz(N, o("11:37:50"))
N.zywy = True
N.status["alerts_at"] = o("11:37:59")
z.przelacz(N, o("11:38:00"))
N.zywy = False
z.przelacz(N, o("11:38:03"))
z.przelacz(N, o("11:39:00"))
sprawdz(not z.status["aktywny"], "krótkie potknięcia NEPTUN-a (poniżej 90 s) nie włączają zapasu")

print("3. kiedy kanałowi nie wolno wierzyć")
od_nowa()
N = Neptun()
N.alert_areas = [dict(KOR)]
z.przyjmij(WPISY[:3], o("11:21:20"))
z.przelacz(N, o("11:21:20"))
N.zywy = False
z.przelacz(N, o("11:21:23"))
z.przyjmij(WPISY[:4], o("11:22:50"))
z.przelacz(N, o("11:23:00"))
sprawdz(z.dziala(o("11:23:00")), "zapas działa")
NEP = {"status": {}, "threats": [], "alert_oblasts": ["Житомирська"], "alert_areas": [dict(KOR)]}
sprawdz(not z.dziala(o("11:23:00") + config.ZAPAS_SWIEZY_S), "brak udanego odczytu przez 90 s = niedostępny")
sprawdz(z.dla_stanu(NEP, o("11:23:00") + config.ZAPAS_SWIEZY_S) == NEP, "niedostępny zapas oddaje ostatnią listę NEPTUN-a, a nie pustą mapę")
z.status["last"] = o("11:23:40") + config.ZAPAS_CISZA_S + 30
sprawdz(not z.dziala(z.status["last"]), "kanał odpowiada, ale milczy dłużej niż zwykle = niedostępny")

od_nowa()
N = Neptun()
N.zywy = False
z.przelacz(N, o("11:20:00"))
z.przelacz(N, o("11:30:00"))
sprawdz(not z.status["aktywny"], "bez sprawdzonego kanału zapas się nie włącza")

z.status["ostatni_id"] = AWARIA[19]["id"]
przypadki = {
    "inna nazwa kanału": strona(AWARIA[:20], tytul="."), "strona bez nazwy": strona(AWARIA[:20]).replace("og:title", "x"),
    "strona bez wpisów": strona([]), "wpisy z innego kanału": strona(AWARIA[:20], kanal="kto_inny"),
    "numeracja od początku": strona([{**w, "id": i + 1} for i, w in enumerate(AWARIA[:20])]),
}
for opis, s in przypadki.items():
    try:
        z.sprawdz_kanal(s, z.wpisy(s))
        sprawdz(False, opis)
    except z.ObceZrodlo as e:
        sprawdz(True, f"przejęty kanał, {opis}: {e}")
z.sprawdz_kanal(strona(AWARIA[:20]), z.wpisy(strona(AWARIA[:20])))
sprawdz(True, "prawdziwy kanał przechodzi")


class Klient:
    """Atrapa httpx: strony po 20 wpisów, jak t.me/s/ z ?before=."""
    def __init__(self, surowe, **kw):
        self.surowe, self.kw, self.zapytania, self.kod = surowe, kw, [], 200

    def stream(self, metoda, adres, headers=None):
        self.zapytania.append(adres)
        self.naglowki = dict(headers or {})
        m = re.search(r"before=(\d+)", adres)
        lista = [w for w in self.surowe if not m or w["id"] < int(m.group(1))][-20:]
        tresc, kod = strona(lista, **self.kw).encode(), self.kod

        class Odp:
            status_code = kod

            async def __aenter__(self):
                return self

            async def __aexit__(self, *a):
                return False

            async def aiter_bytes(self):
                yield tresc
        return Odp()


print("4. przerwa w odczytach i doczytanie")
config.ZAPAS_PRZERWA_STRON_S = 0
od_nowa()
N = Neptun()
N.alert_areas = [dict(KOR)]


async def przerwa():
    k = Klient([w for w in AWARIA if ts(w["t"]) <= o("11:16:00")])
    z._baza = (o("11:16:00"), [dict(KOR)])
    await z.pobierz(k, o("11:16:00"))
    z.przelacz(N, o("11:16:00"))
    N.zywy = False
    z.przelacz(N, o("11:16:03"))
    k.surowe = [w for w in AWARIA if ts(w["t"]) <= o("11:33:00")]
    await z.pobierz(k, o("11:33:00"))
    z.przelacz(N, o("11:33:00"))
    byl = ("Волинська область", "Луцький район") in rejony()
    # 40 min bez odczytu: odwołanie z 11:43 nie mieści się już na najnowszej stronie
    k.surowe, k.zapytania = AWARIA, []
    await z.pobierz(k, ts(AWARIA[-1]["t"]) + 5)
    return byl, k
byl, k = asyncio.run(przerwa())
sprawdz(min(w["id"] for w in AWARIA[-20:]) > 733790, "odwołanie Wołynia leży poza najnowszą stroną")
sprawdz(byl and len(k.zapytania) >= 2 and "before=" in k.zapytania[1], f"po przerwie doczytane starsze strony ({len(k.zapytania)})")
sprawdz(not any("Волинська" in x[0] for x in rejony()), "odwołanie z przerwy nie zginęło, alarm nie wisi")
sprawdz("strażnik" not in json.dumps([k.zapytania, k.naglowki], ensure_ascii=False).lower()
        and "straznik" not in json.dumps([k.zapytania, k.naglowki]).lower(), "żądanie nie podaje nazwy projektu")
sprawdz(z.status["luki"] == 0 and sorted(z._bufor) == list(range(733767, 733813)), "wpisy bez dziury")


async def luka():
    config.ZAPAS_STRON_MAX = 0
    dalej = [{**w, "id": w["id"] + 500, "t": w["t"].replace("T11", "T13").replace("T12", "T14")} for w in AWARIA]
    await z.pobierz(Klient(dalej), ts(dalej[-1]["t"]) + 5)
    config.ZAPAS_STRON_MAX = 60
asyncio.run(luka())
sprawdz(z.status["luki"] == 1 and z.status["od_zera"] and "niepelny" in z.dla_stanu(NEP, z.status["last"])["alerts_zapas"],
        "luka nie do zamknięcia: stan od nowa i oznaczony jako niepełny")

od_nowa()


async def obcy():
    k = Klient(AWARIA, tytul="Новини")
    try:
        await z.pobierz(k, o("12:20:00"))
        return False
    except z.ObceZrodlo:
        pass
    k = Klient(AWARIA)
    k.kod = 302
    try:
        await z.pobierz(k, o("12:20:00"))
        return False
    except ValueError:
        return not z._bufor
sprawdz(asyncio.run(obcy()), "obca nazwa i przekierowanie: nic nie wczytane")
config.ZAPAS_MAX_BYTES, stary = 500, config.ZAPAS_MAX_BYTES
try:
    asyncio.run(z.pobierz(Klient(AWARIA), o("12:20:00")))
    sprawdz(False, "limit rozmiaru")
except ValueError as e:
    sprawdz("za duża" in str(e), "limit rozmiaru odpowiedzi")
config.ZAPAS_MAX_BYTES = stary

od_nowa()
N = Neptun()
N.zywy = False


async def restart():
    z.przelacz(N, o("11:31:00"))
    await z.pobierz(Klient([w for w in AWARIA if ts(w["t"]) <= o("11:33:00")]), o("11:33:00"))
    z.przelacz(N, o("11:33:00"))
asyncio.run(restart())
sprawdz(z.dziala(o("11:33:00")) and z.status["od_zera"] and ("Волинська область", "Луцький район") in rejony(),
        "restart serwera w trakcie awarii: stan z samego kanału, oznaczony jako niepełny")

print("5. punkty i czerwony")
sprawdz(DOMYSLNE_PUNKTY == 1.0 and re.search(r'getenv\("ZAPAS_ALARMY_PUNKTY", "1"\)', Path(config.__file__).read_text(encoding="utf-8")) is not None,
        "domyślnie tyle punktów co z NEPTUN-a (decyzja usera 21.12.2026), ZAPAS_ALARMY_PUNKTY=0 wyłącza")
REF = datetime(2026, 12, 21, 11, 40, tzinfo=timezone.utc)
db_conn = getattr(fusion.db, "_conn", None)
sprawdz(db_conn is None, "test liczy na samych sygnałach, bez bazy")


def syg(i, source, typ, pts, details, voiv="lubelskie", tytul="x"):
    return {"id": i, "ts": "2026-12-21T11:35:00+00:00", "source": source, "event_type": typ, "voivodeship": voiv,
            "points": pts, "title": tytul, "details": details}


def ua(i, zapas):
    return syg(i, "ua_alert", "ua_alert_border", 1.0, {"oblast": "Волинська", "episode": "2026-12-21T11:32:26+00:00", "distance_km": 0,
               **({"zapas": 1.0} if zapas else {})}, tytul="Alarm powietrzny w obwodzie wołyńskim (woj. lubelskie — przy granicy)")


def dron(pts):
    return syg(1, "neptun", "neptun_threat", pts, {"track_id": "t1", "type": "shahed", "lat": 51.15, "lon": 23.9, "dist_km": 15.0, "course": "known",
               "heading": 270, "eta_border_min": 6, "confidence": "high", "source_count": 3, "speed_kmh": 180})


def poziom(*s):
    v = fusion.compute_state(list(s), REF)["voivodeships"]["lubelskie"]
    return v["level"], v["alert_level"], v["own_score"], v["red_key"]


bez, z_nep, z_zap = poziom(dron(3.7)), poziom(dron(3.7), ua(2, False)), poziom(dron(3.7), ua(2, True))
sprawdz(bez[:2] == ("elevated", "elevated"), f"sam obiekt 3,7 pkt = żółty ({bez[:3]})")
sprawdz(z_nep[:2] == ("high", "high") and z_nep[3], f"z alarmem od NEPTUN-a 4,2 pkt = czerwony ({z_nep[:3]})")
sprawdz(z_zap[:2] == ("elevated", "elevated") and z_zap[2] == z_nep[2] and z_zap[3] is None, f"te same 4,2 pkt z zapasu = żółty ({z_zap[:3]})")
mocny = poziom(dron(4.5), ua(2, True))
sprawdz(mocny[:2] == ("high", "high") and mocny[3], "czerwony, który wychodzi bez zapasu, zapas nie psuje")
oba = poziom(dron(3.7), ua(2, True), ua(3, False))
sprawdz(oba[:2] == ("high", "high"), "alarm potwierdzony przez NEPTUN liczy się normalnie, mimo zapasu obok")
sprawdz(poziom(ua(2, True))[:2] == ("none", "none"), "sam zapas nie daje nawet żółtego")
sasiad = fusion.compute_state([dron(3.9), ua(2, True), {**ua(3, True), "voivodeship": "podkarpackie"}], REF)["voivodeships"]
sprawdz(not any(v["level"] == "high" for v in sasiad.values()), "przeniesienie do sąsiadów też nie robi czerwonego")

for czesc, chce in ((1.0, True), (0.25, True)):
    for baza in (2.6, 3.0, 3.3, 3.6, 3.9):
        bez_, _ = powiaty.oblicz([dron(baza)], REF)
        zap_, _ = powiaty.oblicz([dron(baza), {**ua(2, True), "details": {**ua(2, True)["details"], "zapas": czesc}}], REF)
        cz = lambda w: {t for t, x in w.items() if x["level"] == "high"}                  # noqa: E731
        if cz(bez_) != cz(zap_):
            sprawdz(False, f"powiaty: zapas zmienił czerwone przy {baza} pkt")
nep_, _ = powiaty.oblicz([dron(3.7), ua(2, False)], REF)
zap_, _ = powiaty.oblicz([dron(3.7), ua(2, True)], REF)
bez_, _ = powiaty.oblicz([dron(3.7)], REF)
sprawdz(cz(nep_) > cz(bez_) and cz(zap_) == cz(bez_), f"powiaty czerwone: z NEPTUN-em {len(cz(nep_))}, z zapasem {len(cz(zap_))} = bez alarmu {len(cz(bez_))}")
polowa, _ = powiaty.oblicz([{**ua(2, True), "details": {**ua(2, True)["details"], "zapas": 0.25}}], REF)
sprawdz(max(w["score"] for w in polowa.values()) <= 0.3, "część punktów z zapasu działa też w powiatach")

print("6. stan publiczny i wyłącznik")
od_nowa()
sprawdz(z.dla_stanu(NEP) is NEP, "bez awarii stan jest dokładnie taki jak dotąd")
N = Neptun()
N.alert_areas = [dict(KOR)]
z.przyjmij(WPISY[:1], o("11:16:00"))
z.przelacz(N, o("11:16:00"))
N.zywy = False
z.przelacz(N, o("11:17:00"))
z.przyjmij([w for w in WPISY if w["t"] <= o("11:33:00")], o("11:33:00"))
z.przelacz(N, o("11:33:00"))
st = z.dla_stanu(NEP, o("11:33:00"))
sprawdz(st["alerts_zapas"] == {"od": round(o("11:17:00")), "zrodlo": "UkraineAlarmSignal"}, "pole mówi, że działa zapas i od kiedy (sekundy, jak w zapas_obiekty)")
from app import zapas_obiekty                                             # noqa: E402
sprawdz((config.ZAPAS_WLACZ_PO_S, config.ZAPAS_ODDAJ_PO_S) == (zapas_obiekty.WLACZ_PO_S, zapas_obiekty.WYLACZ_PO_S)
        and config.ZAPAS_ALARMY_KANAL.lower() not in zapas_obiekty.KANALY, "progi wspólne z zapasem obiektów, żaden kanał nie jest czytany dwa razy")
sprawdz(all(set(a) == set(KOR) | {"z"} and a["z"] == "zapas" for a in st["alert_areas"]), "obszary w kształcie alert_areas, każdy z dopiskiem zapas")
sprawdz(st["alert_oblasts"] == ["Волинська", "Житомирська", "Рівненська"], "obwody w kształcie alert_oblasts")
sprawdz(next(a for a in st["alert_areas"] if a["n"] == KOR["n"])["s"] == KOR["s"], "trwający alarm zachowuje początek z NEPTUN-a")
sprawdz(NEP["alert_areas"] == [KOR], "lista NEPTUN-a nietknięta")
json.dumps(st)
main_src = (ROOT / "backend" / "app" / "main.py").read_text(encoding="utf-8")
sprawdz("zapas_alarmy.dla_stanu(neptun.public_state())" in main_src and '"ua_alerts": neptun.alerts_live()' in main_src,
        "stan publiczny bierze zapas, a dioda alarmów UA nadal mówi prawdę o NEPTUN-ie")
sprawdz('"zapas_alarmy": {**zapas_alarmy.status' in main_src, "status w /api/health")

config.ZAPAS_ALARMY_WLACZONY = False


async def wylaczony():
    try:
        await asyncio.wait_for(z.run(N), 0.2)
    except asyncio.TimeoutError:
        return z.status["enabled"]
sprawdz(asyncio.run(wylaczony()) is False, "STRAZNIK_ZAPAS_ALARMY=0: zadanie nic nie robi")
sprawdz('getenv("STRAZNIK_ZAPAS_ALARMY", "1").strip() != "0"' in Path(config.__file__).read_text(encoding="utf-8"), "nazwa wyłącznika")

print(f"\n{'BLEDY: ' + str(len(bledy)) if bledy else 'OK: zapas alarmów UA'}")
sys.exit(1 if bledy else 0)
