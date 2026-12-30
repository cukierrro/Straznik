#!/usr/bin/env python3
"""Zapas obiektów na awarię NEPTUN-a (21.12.2026).

Pilnuje zasad właściciela: działa tylko przy awarii, nigdy nie stawia drona w miejscowości
docelowej, nie daje punktów ani powiadomień (czerwony i żółty z zapasu są niemożliwe) i nie
wypuszcza cudzych tekstów. Wpisy są prawdziwe (scripts/dane_testowe/zapas_obiekty_wpisy.json).
Uruchomienie: py scripts/test_zapas_obiekty.py"""
import ast
import asyncio
import html
import json
import os
import sys
import tempfile
import time
import warnings
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
warnings.filterwarnings("ignore")
tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["STRAZNIK_DATA_DIR"] = tmp.name

from app import config, db, stealth  # noqa: E402

config.DB_PATH = Path(tmp.name) / "test.db"
db.init()
from app import fusion, main, notify, powiaty, swiadek, zapas_obiekty as Z, zapas_punkty  # noqa: E402
from app.collectors import neptun, telegram_lt, telegram_pszsu as ps  # noqa: E402

bledy = []


def ok(w, opis):
    print(("  OK   " if w else "  BŁĄD ") + opis)
    if not w:
        bledy.append(opis)


def ts(iso):
    return datetime.fromisoformat(iso).timestamp()


def czysto():
    Z._obiekty.clear(), Z._ostatni_typ.clear(), Z._widziane.clear()
    Z._zle_od = Z._dobrze_od = Z._aktywny_od = None
    Z.status.update(aktywny=False, od=None)


DANE = json.loads((ROOT / "scripts/dane_testowe/zapas_obiekty_wpisy.json").read_text(encoding="utf-8"))
WPIS = {(p["kanal"], p["id"]): p for p in DANE["pojedyncze"]}


def skrot(kanal, nr, domyslny=None):
    return [(o["typ"], o["jet"], o["obwod"], o["obwod_cel"], o["miejsce"] and o["miejsce"]["nazwa"],
             o["cel"] and o["cel"]["nazwa"], o["kurs"])
            for o in Z.obiekty(WPIS[kanal, nr]["x"], domyslny, Z.KANALY_OBWOD.get(kanal))]


print("1. poprawki wspólnego czytnika")
ok(ps.parsuj("🏍 Вінниччина: реактивний БпЛА повз Погребище курсом на захід")["obwody"] == ["Вінницька"],
   "„Вінниччина” to obwód winnicki")
ok(ps.parsuj("Ракети на Прикарпаття")["obwody"] == ["Івано-Франківська"], "„Прикарпаття” to iwanofrankiwski")
ok(ps.parsuj("Герань-5 на Ковель")["typ"] == "jet" and ps.parsuj("2 шахеди на Ковель")["typ"] == "uav",
   "„Герань-5” to dron odrzutowy, szahed zwykły")
ok([ps.liczba(x) for x in ("2х Реактивні БпЛА курсом на Запоріжжя", "2 шахеди на Варву", "БпЛА (3х) на Сарни",
                           "Х-101 на Вінниччину", "БпЛА курсом на Сарни", "Обстановка станом на 05:26")]
   == [2, 2, 3, None, None, None], "liczba: „2х”, „2 шахеди”, „(3х)”, ale nie „Х-101” ani godzina")
r = swiadek.wzmianki("Реакт від Бродів → Радехів, Львівщина")
ok([(max(m["kand"], key=lambda k: k[3])[0], m["rola"]) for m in r] == [("Броди", "pozycja"), ("Радехів", "cel")],
   "„від Бродів → Радехів”: miejsce i cel (strzałka to cel)")
r = swiadek.wzmianki("Кіровоградщина:\nРеактивний поблизу: Рівне\n\nЛьвівщина:\nРеактивний курсом на Раву-Руську")
ok([m["kand"][0][0] for m in r] == ["Рава-Руська"], "„Рівне” pod nagłówkiem Kirowohradzkiego to nie Równe; „Раву-Руську”")
strona = ('<div data-post="kpszsu/1"><div class="tgme_widget_message_text js-message_reply_text" dir="auto">старе: Львів</div>'
          '<div class="tgme_widget_message_text js-message_text" dir="auto"><b>Волинь:</b><br/>БпЛА на Ковель</div>'
          '<time datetime="2026-12-21T10:00:00+00:00"></time></div>')
ok(telegram_lt.wpisy(strona, linie=True)[0]["tekst"] == "Волинь:\nБпЛА на Ковель", "podział na linie i bez cytatu z odpowiedzi")
ok("\n" not in telegram_lt.wpisy(strona)[0]["tekst"], "bez `linie` tekst jak dotąd, w jednej linii")

print("\n2. prawdziwe wpisy")
J = ("uav", True)
ok(skrot("kpszsu", 106346) == [(*J, "Вінницька", None, "Погребище", None, 270)], "„повз Погребище курсом на захід” — miejsce i kurs")
ok(skrot("kpszsu", 106238) == [(*J, "Житомирська", "Рівненська", None, None, None)], "obwód → obwód, bez miejscowości")
ok(skrot("kpszsu", 106365) == [(*J, "Рівненська", None, None, "Рівне", None)], "„Рівне: … в напрямку міста” — cel")
ok(skrot("kpszsu", 106842) == [(*J, "Житомирська", None, None, "Народичі", None)], "„(Народичі/Овруч)” — jeden obiekt")
ok(skrot("kudy_letyt", 138022) == [(*J, "Вінницька", None, "Жмеринка", None, None)], "z długiej listy tylko zachód; „над Жмеринкою”")
ok([x[5] for x in skrot("kudy_letyt", 138161)] == ["Камінь-Каширський", "Сарни", "Ігнатпіль"], "trzy obwody, trzy obiekty")
ok(skrot("kudy_letyt", 138333) == [], "„дорозвідка” to nie obiekt")
ok(skrot("zahidnimonitoring", 13589) == [(*J, "Рівненська", "Волинська", "Рівне", "Луцьк", None)], "„від Рівного у бік Луцька”")
ok(skrot("rocket_danger_lviv", 16462)[0][2:6] == ("Рівненська", "Львівська", None, "Шептицький"), "nagłówek = gdzie, nazwa = dokąd")
ok(skrot("raketnanebespeka", 6017) == [] and skrot("raketnanebespeka", 6017, J)[0][5] == "Пустомити",
   "„Курсом на Пустомити” — tylko z rodzajem z poprzedniego wpisu")
ok(skrot("raketnanebespeka", 6063) == [], "„Ракетна небезпека” to nie rakieta na mapie")
o = Z.obiekty("Волинь:\n1 герань-5 на Стару Вижівку повз Камінь-Каширський")
ok(len(o) == 1 and o[0]["miejsce"]["nazwa"] == "Камінь-Каширський" and o[0]["cel"]["nazwa"] == "Стара Вижівка",
   "11.12: dron przy Kamieniu Koszyrskim, Stara Wyżiwka tylko jako cel")

o = Z.obiekty("🏍 Реактивний БпЛА на півдні від Рівного, курс на Волинь.")
ok(len(o) == 1 and o[0]["miejsce"]["obwod"] == "Рівненська" and o[0]["obwod_cel"] == "Волинська",
   "01.12: „від Рівного, курс на Волинь” to miasto Równe, nie wieś 5 km od Polski")
o = Z.obiekty("Волинь:\nРеактивний БпЛА курсом на Рівне")
ok(o[0]["cel"]["obwod"] == "Рівненська", "„Рівне” pod nagłówkiem Wołynia — też miasto")
o = Z.obiekty("Хмельниччина:\nРеактивний БпЛА курсом на Верхівці")
ok(len(o) == 1 and o[0]["cel"] is None and o[0]["obwod"] == "Хмельницька",
   "05.12: „Верхівці” z Chmielnickiego nie trafia do wsi pod Przemyślem — zostaje sam obwód")

o = Z.obiekty("🏍 Черкащина: реактивний БпЛА  повз н.п. Буки курсом на Вінниччину")
ok([(x["obwod"], x["miejsce"], x["cel"]) for x in o] == [("Вінницька", None, None)],
   "ze wschodu na Winnicę: tylko obwód, bez wsi o tej samej nazwie na zachodzie")
ok(Z.obiekty("🏍 Київщина: реактивні БпЛА курсом на Фастів з Житомирщини") == [], "lot na wschód nas nie dotyczy")

o = Z.obiekty("⚠️Рівненщина:\nКР Герань-5 курсом на Гощу.\n\n⚠️Волинь:\nКрилата малогабаритна ракета Герань-5К на Ковель")
ok([(x["typ"], x["jet"]) for x in o] == [J, J], "„КР Герань-5”, „ракета Герань-5К” to dron odrzutowy, nie rakieta")
ok(Z.obiekty("🚀 Крилаті ракети на Львів")[0]["typ"] == "missile", "prawdziwa rakieta zostaje rakietą")
ok(Z.obiekty("🟡🚨 Луцьк — жовта тривога (дронова небезпека)!") == [] and Z.obiekty("❗️Тривога у Луцьку через герань-5 на Рівненщині") == [],
   "wiadomość o alarmie to nie obiekt")
ok([Z.obiekty(x)[0]["z_daleka"] for x in ("🏍 Реактивний БпЛА з Рівненщини - на Волинь, курсом на Луцьк.",
                                          "Львівщина:\nРеактивний БпЛА курсом на Радехів з Волині",
                                          "Волинь:\nРеактивний БпЛА повз Цумань курсом на Рожище з Рівненщини",
                                          "🏍 Волинь: реактивний БпЛА курсом на Ківерці/Луцьк")] == [True, False, False, False],
   "„z Rówieńszczyzny na Łuck” — jeszcze daleko; z Wołynia, z podanym miejscem albo bez „skąd” — nie")

print("\n3. jeden dron odrzutowy 19.12 (Równe → Rawa Ruska) z czterech kanałów")
czysto()
Z._aktywny_od = ts(DANE["przelot_1912"][0]["t"])
naraz, cele, id_, zle = [], [], set(), []
for p in DANE["przelot_1912"]:
    t = ts(p["t"])
    Z.przyjmij(p["kanal"], p["x"], t)
    lista = Z.publiczne(t)["zapas_obiekty"]["obiekty"]
    naraz.append(len(lista))
    for x in lista:
        id_.add(x["id"])
        if x["cel"] and (not cele or cele[-1] != x["cel"]["nazwa"]):
            cele.append(x["cel"]["nazwa"])
        if x["miejsce"] and x["cel"] and x["miejsce"]["nazwa"] == x["cel"]["nazwa"]:
            zle.append(p)
ok(max(naraz) == 1, f"nigdy dwa naraz ({naraz})")
ok(len(id_) == 2, "drugi numer dopiero po meldunku o zestrzeleniu, który okazał się mylny")
ok(cele[:6] == ["Оржів", "Млинів", "Демидівка", "Берестечко", "Мар’янівка", "Радехів"] and "Рава-Руська" in cele,
   f"kolejne cele: {cele}")
ok(not zle and naraz[-1] == 0, "miejsce nigdy z celu; po „ВІДБІЙ” lista pusta")

print("\n4. znikanie i łączenie")
czysto()
T = 1_797_850_000.0
Z.przyjmij("kudy_letyt", "Волинь:\nБпЛА курсом на Ковель\nРеактивний БпЛА курсом на Луцьк", T)
ok(len(Z._obiekty) == 2, "dwa obiekty z jednego wpisu się nie łączą")
Z.przyjmij("kpszsu", "🛵 Волинь: БпЛА курсом на Ковель.", T + 60)
ok(len(Z._obiekty) == 2 and set(next(x for x in Z._obiekty if not x["jet"])["kanaly"]) == {"kudy_letyt", "kpszsu"},
   "ten sam z drugiego kanału odświeża, nie dokłada")
Z._sprzataj(T + 60 + Z.TTL_SZYBKIE_S)
ok([x["jet"] for x in Z._obiekty] == [False], "odrzutowy znika po 12 min bez wzmianki")
Z._sprzataj(T + 61 + Z.TTL_S)
ok(Z._obiekty == [], "zwykły po 20 min")
Z.przyjmij("kudy_letyt", "Волинь:\nБпЛА курсом на Ковель\n2х БпЛА курсом на Любомль\nЛьвівщина:\nБпЛА курсом на Броди", T)
Z.przyjmij("zahidnimonitoring", "📡 Волинь мінус", T + 30)
ok(len(Z._obiekty) == 3, "„мінус” przy dwóch obiektach w obwodzie nic nie gasi — nie wiadomo który")
Z.przyjmij("raketnanebespeka", "Відбій повітряної тривоги ✅", T + 40)
ok(sorted(x["obwod"] for x in Z._obiekty) == ["Волинська"] * 2, "odwołanie kanału lwowskiego gasi tylko Lwowskie")
czysto()
Z._aktywny_od = T
Z.przyjmij("kpszsu", "🏍 Житомирщина: реактивний БпЛА повз Коростень курсом на захід", T)
m0 = Z.publiczne(T)["zapas_obiekty"]["obiekty"][0]
m4 = Z.publiczne(T + 240)["zapas_obiekty"]["obiekty"][0]
m7 = Z.publiczne(T + 420)["zapas_obiekty"]["obiekty"][0]
ok((m0["miejsce"]["niepewnosc_km"], m4["miejsce"]["niepewnosc_km"]) == (15, 51), "koło niepewności rośnie z wiekiem")
ok(m7["pokaz"] == "kierunek" and m7["miejsce"] is None, "po kilku minutach odrzutowy traci miejsce, zostaje kierunek")

print("\n5. włączanie i wyłączanie")
czysto()
ok(not Z.ustaw_awarie(True, T) and Z.publiczne(T) == {}, "NEPTUN działa — pola w stanie nie ma")
ok(not Z.ustaw_awarie(False, T + 10) and not Z.ustaw_awarie(False, T + 99), "89 s awarii — jeszcze nie")
ok(Z.ustaw_awarie(False, T + 100) and Z._aktywny_od == T + 10, "90 s — włączony, `od` = początek awarii")
ok(Z.ustaw_awarie(True, T + 200) and Z.ustaw_awarie(False, T + 250) and Z.ustaw_awarie(True, T + 300)
   and Z.ustaw_awarie(True, T + 419), "krótki powrót NEPTUN-a nie wyłącza")
ok(not Z.ustaw_awarie(True, T + 420) and Z.publiczne(T + 420) == {}, "120 s pracy — wyłączony, pole znika")
ok(not Z.ustaw_awarie(False, T + 430) and not Z.ustaw_awarie(True, T + 440) and not Z.ustaw_awarie(False, T + 530),
   "przerywana awaria krótsza niż 90 s nie włącza")

print("\n6. pilnowanie kanałów")


def strona_kanalu(kanal, tytul, wpisy, t):
    return f'<meta property="og:title" content="{html.escape(tytul)}">' + "".join(
        f'<div class="tgme_widget_message" data-post="{kanal}/{nr}"><div class="tgme_widget_message_text js-message_text" '
        f'dir="auto">{x}</div><time datetime="{datetime.fromtimestamp(t).astimezone().isoformat()}"></time></div>'
        for nr, x in wpisy)


TYT = "Повітряні Сили ЗС України / Air Force"
x = "🏍 Волинь: реактивний БпЛА курсом на Ковель"
czysto()
ok(Z.przetworz({"kpszsu": strona_kanalu("kpszsu", TYT, [(200001, x)], T)}, T) == 1, "właściwy kanał — obiekt jest")
ok(Z.przetworz({"kpszsu": strona_kanalu("kpszsu", TYT, [(200001, x)], T)}, T + 5) == 0, "ten sam wpis drugi raz — nic")
TYT_Z = "Карта повітряних тривог ‼️ Вибухи"
for opis, kanal, s in (
        ("rezerwa z cudzym tytułem", "povitryanatrivogaaa", strona_kanalu("povitryanatrivogaaa", "Новини", [(300000, x)], T)),
        ("potwierdzający z numerami od 1", "Ukrainian_Intelligence", strona_kanalu("Ukrainian_Intelligence", "Розвідка України", [(12, x)], T)),
        ("przejęta nazwa z innym tytułem", "kpszsu", strona_kanalu("kpszsu", ".", [(200002, x)], T)),
        ("nowy kanał pod starą nazwą (numery od 1)", "kudy_letyt", strona_kanalu("kudy_letyt", "Ринда моніторить", [(7, x)], T)),
        ("numery cofnięte", "kpszsu", strona_kanalu("kpszsu", TYT, [(150000, x)], T)),
        ("strona bez wpisów", "kpszsu", "<html></html>"),
        ("wpisy obcego kanału", "kpszsu", strona_kanalu("inny_kanal", TYT, [(200003, x)], T))):
    n = Z.przetworz({kanal: s}, T + 10)
    ok(n == 0 and Z.status["kanaly"][kanal]["ok"] is False and Z.status["kanaly"][kanal]["blad"], f"{opis} — odrzucony")
# 30.12.2026, pierwsza minuta po wdrożeniu: t.me podaje w data-post nazwę z wielkimi literami
# („Ukrainian_Intelligence/168170”), a porównanie zamieniało na małe tylko jedną stronę — kanał odrzucany zawsze.
Z.przetworz({"Ukrainian_Intelligence": strona_kanalu("Ukrainian_Intelligence", "Розвідка України", [(168200, x)], T)}, T + 11)
ok(Z.status["kanaly"]["Ukrainian_Intelligence"]["ok"] is True and not Z.status["kanaly"]["Ukrainian_Intelligence"].get("blad"),
   "kanał z wielkimi literami w nazwie (Ukrainian_Intelligence) przyjęty")
Z._widziane.clear()
Z.przetworz({"kpszsu": strona_kanalu("kpszsu", TYT, [(200009, "Доброго ранку")], T - 13 * 3600)}, T)
ok(Z.status["kanaly"]["kpszsu"]["cisza"] is True, "kanał milczący od 13 h jest oznaczony")
Z._aktywny_od = T
Z.status["kanaly"]["kpszsu"].update(ok=False)
Z.status["kanaly"]["kudy_letyt"].update(ok=False)
ok(Z.publiczne(T)["zapas_obiekty"]["ok"] is False, "oba główne kanały nie działają → ok=false, pusta lista to nie spokój")

# Zmiana świadoma 21.12.2026: user zgodził się, żeby zapas punktował w awarii. Było „czerwony
# i żółty niemożliwe”, jest „czerwony niemożliwy, żółty tylko w awarii”. Sam moduł nadal nie zna
# fuzji ani powiadomień; punkty daje osobny app/zapas_punkty.py (scripts/test_zapas_punkty.py).
Z.status["kanaly"]["kpszsu"].update(ok=True)
ok(Z.do_odczytu(T, True, {}) == [k for k in Z.KANALY if k != Z.ZASTEPCZY], "w awarii NEPTUN-a wszystkie kanały oprócz zastępczego")
Z.status["kanaly"]["kpszsu"].update(ok=False)
ok(Z.glowne_padly() and Z.ZASTEPCZY in Z.do_odczytu(T, True, {}), "oba główne nie odpowiadają — dochodzi zastępczy")
ok(Z.ZASTEPCZY not in Z.do_odczytu(T, False, {}), "gdy NEPTUN działa, zastępczy nie jest czytany nigdy")
Z.przetworz({Z.ZASTEPCZY: strona_kanalu(Z.ZASTEPCZY, TYT_Z, [(300001, "✈️Волинь: <br/>→Рожище з Рівненщини.<br/>✈️Харківщина:<br/>→Чугуїв.")], T)}, T)
p = Z.publiczne(T)["zapas_obiekty"]
ok(p["ok"] and any(q["cel"] and q["cel"]["nazwa"] == "Рожище" and q["pokaz"] == "kierunek" for q in p["obiekty"])
   and any(q["kanal"] == Z.ZASTEPCZY for q in p["zrodla"]), "zastępczy działa: mapa ma dane, zapis „→Рожище” odczytany")
Z.status["kanaly"]["kpszsu"].update(ok=True, ostatni_odczyt=T + 600)
ok(Z.ZASTEPCZY not in Z.do_odczytu(T + 600, True, {}) and all(q["kanal"] != Z.ZASTEPCZY for q in Z.publiczne(T + 600)["zapas_obiekty"]["zrodla"]),
   "wrócił jeden główny — zastępczy znika")
ok(not {"monikppy", Z.ZASTEPCZY, *Z.POTWIERDZAJACE} & set(Z.KANALY_REGULY) and zapas_punkty.KANALY == Z.KANALY_REGULY,
   "rezerwa i kanały potwierdzające nie dają punktów")
ok("mon1tor_ua" not in Z.KANALY and all(k in Z.KANALY for k in Z.POTWIERDZAJACE),
   "30.12.2026: mon1tor_ua usunięty (fałszywe rakiety), potwierdzające są czytane")
ost = {k: T for k in Z.KANALY}
ok(Z.do_odczytu(T + 59, False, ost) == [] and
   set(Z.do_odczytu(T + 60, False, ost)) == {*Z.KANALY_REGULY, *Z.POTWIERDZAJACE},
   "NEPTUN działa: kanały reguły i potwierdzające najwyżej co 60 s, reszta co kwadrans")
config.ZAPAS_CZERWONY_CIEN = False
ok(Z.do_odczytu(T + 60, False, ost) == [], "STRAZNIK_ZAPAS_CZERWONY=0: bez odczytu co minutę")
config.ZAPAS_CZERWONY_CIEN = True

print("\n7. czerwony z zapasu niemożliwy, żółty tylko w awarii")
drzewo = ast.parse((ROOT / "backend/app/zapas_obiekty.py").read_text(encoding="utf-8"))
importy = {a.name.split(".")[-1] for w in ast.walk(drzewo) if isinstance(w, (ast.Import, ast.ImportFrom)) for a in w.names}
importy |= {(w.module or "").split(".")[-1] for w in ast.walk(drzewo) if isinstance(w, ast.ImportFrom)}
ok(not importy & {"fusion", "notify", "db", "powiaty", "alert_log", "push_tresc", "neptun", "main"},
   f"moduł nie zna fuzji, bazy sygnałów ani powiadomień ({sorted(importy)})")
kto = [p.name for p in (ROOT / "backend/app").rglob("*.py")
       if p.name != "zapas_obiekty.py" and "zapas_obiekty" in p.read_text(encoding="utf-8")]
# zapas_punkty: żółty w awarii; zapas_czerwony: tylko zapis do dziennika obserwacji
ok(set(kto) <= {"main.py", "config.py", "zapas_punkty.py", "zapas_czerwony.py"}, f"poza main.py nikt go nie używa: {kto}")
wyslane = []
fusion.on_level_change = lambda *a, **k: wyslane.append(a)
for n in ("notify_level", "send_fcm_pow"):
    if hasattr(notify, n):
        setattr(notify, n, lambda *a, _n=n, **k: wyslane.append(_n))
czysto()
teraz = time.time()
stan0 = {k: (v["level"], v["score"]) for k, v in fusion.compute_state()["voivodeships"].items()}
sygn0 = len(db.recent_signals())
Z.ustaw_awarie(False, teraz - 100)
Z.ustaw_awarie(False, teraz)
Z.przetworz({"kpszsu": strona_kanalu("kpszsu", TYT, [
    (200100, "🚀 50 крилатих ракет біля Устилуг курсом на захід (Волинь)"),
    (200101, "🏍 20х реактивних БпЛА над Рава-Руською, Львівщина, курсом на захід"),
    (200102, "🛵 100х БпЛА повз Любомль курсом на захід, Волинь")], teraz)}, teraz)
stan = main.build_state()
z = stan.get("zapas_obiekty") or {}
ok(len(z.get("obiekty", [])) == 3 and all(q["pokaz"] == "miejsce" for q in z["obiekty"]), "trzy groźne obiekty przy samej granicy są w stanie")
stan1 = {k: (v["level"], v["score"]) for k, v in fusion.compute_state()["voivodeships"].items()}
ok(stan0 == stan1, "poziomy i punkty województw bez zmian")
ok(all(v["level"] == "none" for v in stan["fusion"]["voivodeships"].values()) and not stan["fusion"].get("powiaty"),
   "żadne województwo ani powiat nie dostało poziomu")
ok(not wyslane, "żadne powiadomienie nie wyszło")
ok(len(db.recent_signals()) == sygn0, "w bazie sygnałów nic nie przybyło")
ok(stan["neptun"]["threats"] == [] and neptun.tracks == {}, "lista NEPTUN-a nietknięta")
# to samo z podłączonym zapas_punkty: bez awarii nic, w awarii żółty i nigdy czerwony
fusion.on_level_change = None
asyncio.run(zapas_punkty.krok(list(Z._meldunki), None, False, teraz))
ok(len(db.recent_signals()) == sygn0, "bez awarii te same meldunki nie dają sygnału")
asyncio.run(zapas_punkty.krok(list(Z._meldunki), Z._aktywny_od, False, teraz))
fus = fusion.compute_state()
ok(fus["voivodeships"]["lubelskie"]["level"] == "elevated", "w awarii: lubelskie żółte")
ok(all(v["level"] != "high" and v["red_key"] is None for v in fus["voivodeships"].values()),
   "50 rakiet i 120 dronów w zapasie przy samej granicy: nigdzie czerwonego")

print("\n8. kształt pola")
ok(all("lat" not in q and "lon" not in q for q in z["obiekty"]), "obiekt sam nie ma współrzędnych — są tylko w `miejsce` albo `cel`")
POLA = {"id", "typ", "jet", "liczba", "pokaz", "obwod", "obwod_cel", "miejsce", "cel", "kurs", "od", "t", "zrodla"}
ok(all(set(q) == POLA for q in z["obiekty"]), "pola obiektu bez niespodzianek")
tekst = json.dumps(z, ensure_ascii=False)
ok("курсом" not in tekst and "БпЛА" not in tekst and "ракет" not in tekst, "bez cudzych zdań w publicznym stanie")
a = json.dumps(Z.publiczne(teraz + 1), sort_keys=True)
ok(a == json.dumps(Z.publiczne(teraz + 9), sort_keys=True), "pole nie tyka samo z siebie (ETag)")
ok("zapas_obiekty" in main._health_payload(), "stan zapasu w /api/health")
config.ZAPAS_OBIEKTY = False
ok(Z.publiczne(teraz) == {} and "zapas_obiekty" not in main.build_state(), "wyłącznik STRAZNIK_ZAPAS_OBIEKTY=0 chowa pole")
config.ZAPAS_OBIEKTY = True
czysto()
ok("zapas_obiekty" not in main.build_state(), "zwykły dzień: paczka stanu bez nowego pola")
ok(stealth.RETENTION_DAYS.get("zapas_obiekt") == 365, "dziennik obserwacji ma ustawiony czas trzymania")

if bledy:
    print(f"\nBŁĘDY: {len(bledy)}")
    sys.exit(1)
print("\nOK: zapas obiektów działa tylko przy awarii, najwyżej żółty")
