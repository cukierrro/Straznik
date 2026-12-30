"""Zapas obiektów na awarię NEPTUN-a (decyzja usera 21.12.2026).

21.12.2026 NEPTUN nie działał 2 h 40 min i mapa nie pokazywała niczego nowego nad Ukrainą.
Zapas czyta wtedy publiczne kanały monitoringu (te same, z których korzysta NEPTUN) i podaje
obiekty nad 10 zachodnimi obwodami.

Zasady właściciela:
  - działa TYLKO przy awarii NEPTUN-a (WLACZ_PO_S), gaśnie po jego powrocie (WYLACZ_PO_S);
  - osobne pole `zapas_obiekty` w stanie, nigdy w `neptun.threats` — listy się nie mieszają;
  - czerwony z zapasu niemożliwy (app/zapas_czerwony.py tylko go zapisuje), żółty tylko w awarii. Punkty daje osobno app/zapas_punkty.py;
    ten moduł nie importuje fusion, notify, db ani powiaty (pilnuje tego scripts/test_zapas_obiekty.py).

Sprawdzenie na 30 dniach (21.11–21.12.2026, 18,5 tys. wpisów, 3948 torów NEPTUN-a nad zachodem):
97% torów miało w zapasie obiekt w tym samym obwodzie, 92% w tym samym rejonie, 95% do 60 km.
To zgodność z NEPTUN-em, a nie z prawdą — on czyta te same kanały. Rakiety: tylko 14 torów,
zgodność 21%, więc brak rakiety w zapasie nic nie znaczy.

Kanały prawie zawsze podają CEL lotu („курсом на Сарни”), nie miejsce drona. Postawienie drona
w celu dało fałszywy czerwony 11.12.2026, dlatego:
  - `miejsce` jest tylko przy „над / повз / біля / поблизу / від X”, z niepewnością rosnącą z wiekiem;
  - sam cel to `pokaz: "kierunek"` — strzałka albo podświetlony rejon, bez ikony drona;
  - bez miejscowości — `pokaz: "obwod"`.
Współrzędne celu są wyłącznie w `cel`, obiekt sam nie ma pól lat/lon.

Treść wpisów to niezaufany tekst: tylko reguły słownikowe, nic nie jest wykonywane, a do
publicznego stanu nie trafia ani jedno zdanie z kanału (tylko nazwy miejscowości ze słownika).
"""
from __future__ import annotations

import asyncio
import html
import logging
import re
import time

from . import config, geo, pobieranie, stealth, swiadek
from .swiadek import SRODKI
from .collectors.telegram_pszsu import _GERAN_JET, _KURS_RE, KIERUNKI, liczba, typ_wpisu

log = logging.getLogger("zapas_obiekty")

# ── 1. czytanie wpisu ───────────────────────────────────────────────────────────────
# Zdania o czymś innym niż lecący obiekt: poszukiwanie, zestrzelenie, wybuch, podsumowanie, start.
_POMIN = re.compile(r"дорозвід|вибух|гучно|станом на|всього|загалом|пуск|обстановк|фальшстарт|підписат|"
                    r"\bзбит|\bзбил|збитт|мінус|знищен|чисто|відбій|не фіксу|втрачен|ракетн\w* небезпек|"
                    r"загроз|тривог|дронов\w* небезпек|обстріл|влучан|дякуєм|донат|збір|картк|https?:|\bвчора\b|за добу|за ніч")
_KONIEC = re.compile(r"\bзбит|\bзбил|збитт|мінус|знищен|чисто|відбій|не фіксу|втрачен")
_KULA = re.compile(r"повітрян\w* кул|аеростат|зонд")
# „дрон jest przy tym miejscu” — węziej niż rola „pozycja” świadka: samo „в/у” i „через”
# (plan lotu: „буде заходити через Брюховичі”) to za mało, żeby stawiać obiekt na mapie
_PRZY = re.compile(r"(?<!/)(?:\bнад|\bповз|\bбіля|\bпоблизу|\bнеподалік(?: від)?|\bв районі|\bу районі|\bв р-ні|\bу р-ні|"
                   r"\bвід|\b(?:північ|півден|схід|захід)ніше(?: від)?|\bпролітає|\bминув|\bминає|\bпройшов)"
                   r"\s*:?\s*(?:н\.\s?п\.?|м\.|с\.|міста|села)?\s*$")
_SLOWO_OBW = re.compile(r"[А-ЩЬЮЯЄІЇҐа-щьюяєіїґ’'ʼ-]{5,}")
_SKAD_OBW = re.compile(r"\b(?:з|із|зі)(?:\s+(?:півночі|півдня|сходу|заходу|центру|боку|сторони|північн\w+|південн\w+))*$")
_DO_OBW = re.compile(r"(?:напрямку|\bбік|\bкурс(?:ом)?|\bдо|→|➡|->|—>|у сторону|в сторону|/)$")
_NAGL_MIASTO = re.compile(r"^[^А-ЩЬЮЯЄІЇҐа-щьюяєіїґA-Za-z]*([А-ЩЬЮЯЄІЇҐ][а-щьюяєіїґ’'ʼ -]{2,28}):")
LINIA_MAX = 170          # dłuższe linie to artykuły i reklamy, nie meldunki
TYPY = {"jet": ("uav", True), "uav": ("uav", False), "rakieta": ("missile", False)}


def _typ(linia: str) -> tuple[str, bool] | None:
    t = linia.lower()
    # Kindżał (aerobalistyczny), Iskander-M i Cyrkon jak balistyczna (30.12.2026: kpszsu „Кинджал Львівщина!”
    # 13:32 i „Кинджал на Стрий” z kanałów — zapas nie znał tego słowa i pomijał wpis)
    if "баліст" in t or re.search(r"к[иі]нд?жал|іскандер-м|циркон", t):
        return "ballistic", False
    if _GERAN_JET.search(t):                 # „КР Герань-5”, „ракета Герань-5” to dron odrzutowy
        return "uav", True
    if re.search(r"крилат|\bкр\b|х-101|калібр|іскандер-к|хашк", t):
        return "missile", False
    w = typ_wpisu(linia)
    if w == "inne" and ("🚀" in linia or "✈" in linia and "ракет" in t):
        w = "rakieta"
    if w == "inne" and re.search(r"\bдрон|\bмопед|\bшах\b", t):
        w = "uav"
    return TYPY.get(w)


def _punkt(kand: list, obwody: set[str] | None, skad: set[str] | None = None) -> dict | None:
    """Jedno miejsce z kandydatów o tej samej nazwie albo None, gdy nie wiadomo które."""
    k = swiadek.wazniejsze([x for x in kand if not obwody or x[4] in obwody], kand) or list(kand)
    if len(k) > 1:
        k.sort(key=lambda x: -(x[3] or 0))
        # dwie wsie o tej samej nazwie: bierzemy większą tylko, gdy jest wyraźnie większa albo
        # gdy leżą obok siebie; „Підкамінь з Тернопільщини” — bliższą obwodu, z którego leci
        if (k[0][3] or 0) < 3 * max(k[1][3] or 0, 300) and geo.haversine_km(k[0][1], k[0][2], k[1][1], k[1][2]) > 15:
            srodki = [SRODKI[o] for o in skad or () if o in SRODKI]
            if not srodki:
                return None
            k.sort(key=lambda x: min(geo.haversine_km(x[1], x[2], *s) for s in srodki))
    return {"nazwa": k[0][0], "lat": k[0][1], "lon": k[0][2], "obwod": k[0][4]}


def _obwody_roli(linia: str) -> tuple[set[str], set[str], set[str]]:
    """(tu, dokąd, skąd) — „на Волині” / „на Волинь”, „у напрямку Вінниччини” / „з Київщини”."""
    tu, do, skad = set(), set(), set()
    for m in _SLOWO_OBW.finditer(linia):
        w = m.group(0).lower()
        ob = next((v for r, v in swiadek._NAGL_ZACHOD.items() if r in w), None)
        if not ob:
            continue
        przed = linia[max(0, m.start() - 32):m.start()].lower().replace("\ufe0f", "").rstrip(" (")
        if _SKAD_OBW.search(przed):
            skad.add(ob)
        elif _DO_OBW.search(przed) or (w.endswith(("щину", "ччину", "волинь", "буковину"))
                                       or (w.endswith(("тя",)) and przed.endswith("на"))):
            do.add(ob)
        else:
            tu.add(ob)
    return tu, do - tu, skad - tu - do


def obiekty(tekst: str, domyslny: tuple[str, bool] | None = None, obwod_kanalu: str | None = None) -> list[dict]:
    """Obiekty z jednego wpisu (tylko 10 zachodnich obwodów).

    Każdy: typ, jet, n (None = nie podano), obwod (gdzie jest), obwod_cel (dokąd),
    miejsce / cel ({nazwa, lat, lon, obwod} albo None), kurs (stopnie albo None).
    z_daleka — obiekt leci dopiero z dalszego obwodu („з Рівненщини … на Луцьк”), więc jest od
    celu daleko; taki sam cel nie liczy się do punktów (na mapie zostaje jako kierunek).
    `domyslny` — rodzaj obiektu z poprzedniego wpisu kanału („Курсом на Пустомити”),
    `obwod_kanalu` — kanał lwowski pisze „на Поморяни” bez nazwy obwodu."""
    out: list[dict] = []
    miasto = None                        # „Житомир:” i pod spodem dzielnice jako cele
    for ob_nagl, _wsch, linia in swiadek.sekcje(tekst):
        ze_wschodu = ob_nagl is not None and not ob_nagl
        if ob_nagl is not None:
            miasto = None
        if ze_wschodu:
            # „Київщина: … повз Красятичі курсом на Житомирщину” — liczy się tylko, że leci na zachód
            if not _obwody_roli(linia)[1]:
                continue
            ob_nagl = None
        t = linia.lower()
        nagl = _NAGL_MIASTO.match(linia)
        if nagl and ob_nagl is None:
            wz = [w for w in swiadek._wzmianki(nagl.group(1)) if w["kand"]]
            miasto = _punkt(wz[0]["kand"], None) if len(wz) == 1 else None
            if linia.endswith(":"):
                continue
        if len(linia) > LINIA_MAX or _POMIN.search(t) or _KULA.search(t):
            continue
        typ = _typ(linia)
        if typ is None and domyslny and re.search(r"\bкурс|напрямку|\bбік\b|\bйде на\b|\bлетить на\b", t):
            typ = domyslny
        if typ is None:
            continue
        tu, do, skad = _obwody_roli(linia)
        if ob_nagl:
            tu = set(ob_nagl)
        ctx = tu | do
        if not ctx and not skad and not miasto and swiadek.wschod(linia) and not swiadek.kontekst(linia):
            continue
        wzm = swiadek._wzmianki(linia, None, (tu if ob_nagl else set(SRODKI)) if (ctx or skad) else None)
        if not wzm and obwod_kanalu and not (ctx or skad or miasto):
            wzm = swiadek._wzmianki(linia, None, {obwod_kanalu})
        miejsca, cele, szukaj = [], [], 0
        for w in wzm:
            i = linia.find(w["nazwa"], szukaj)
            szukaj = i + len(w["nazwa"])
            przy = bool(_PRZY.search(linia[max(0, i - 28):i].lower()))
            # „на півдні від Рівного, курс на Волинь” — Wołyń to dokąd, więc nie zawęża miejsca
            p = _punkt(w["kand"], (tu or skad or None) if przy else (ctx or None), skad)
            if not p or w["rola"] == "skad":
                continue
            if ze_wschodu and (przy or p["obwod"] not in do):
                continue                 # miejscowość jest po tamtej stronie, nazwa może się powtarzać
            if przy:
                miejsca.append(p)
                continue
            if nagl and i < nagl.end():
                continue                 # samo miasto z nagłówka — niżej
            po = linia[szukaj:].lstrip(" \ufe0f")
            # „Іваничі —> Сокаль”: liczy się koniec strzałki
            if po.startswith(swiadek._STRZALKI) and w is not wzm[-1]:
                continue
            nowy = not cele or bool(re.fullmatch(r"\s*(?:,|та|і|й)\s*", linia[cele[-1][1]:i]))
            if nowy:
                cele.append([p, szukaj])
            else:
                cele[-1][1] = szukaj     # „Млинів/Демидівку” to jeden obiekt, bierzemy pierwszą nazwę
        m = miejsca[0] if miejsca else None
        if miasto and not m and not cele:
            if "над міст" in t:
                m = miasto
            else:
                cele = [[miasto, 0]]     # „Рівне: реактивний БпЛА в напрямку міста”
        cele = [c for c, _ in cele]
        c = cele[0] if cele else None
        if tu:
            obw = tu
        elif do or m or c:
            obw = {(m or c)["obwod"]} if (m or c) else do
        elif skad:
            obw = skad
        else:
            continue
        kurs = _KURS_RE.search(t)
        baza = {"typ": typ[0], "jet": typ[1], "z_daleka": bool(skad - PRZYGRANICZNE) and not m, "kurs": KIERUNKI[kurs.group(1)] if kurs else None}
        if len(cele) >= 2 and not m:
            # „БпЛА курсом на Коростень, Олевськ, Городницю” — kilka obiektów, każdy ze swoim celem
            out += [{**baza, "n": None, "obwod": p["obwod"], "obwod_cel": None, "miejsce": None, "cel": p} for p in cele]
            continue
        dokad = c["obwod"] if c else min(do, default=None)
        for ob in sorted(obw):           # „на півночі Рівненщини та Житомирщини” — po jednym na obwód
            if m and len(obw) > 1 and ob != m["obwod"]:
                continue
            out.append({**baza, "n": liczba(linia) if len(obw) == 1 else None, "obwod": ob,
                        "obwod_cel": dokad if dokad != ob else None, "miejsce": m, "cel": c})
    return out


# kanały jednego miasta: „Відбій повітряної тривоги” bez nazwy obwodu dotyczy Lwowskiego
KANALY_OBWOD = {"rocket_danger_lviv": "Львівська", "raketnanebespeka": "Львівська"}


# Obwody stykające się z Polską; „z Wołynia na Lwów” to nadal blisko
PRZYGRANICZNE = {"Волинська", "Львівська", "Закарпатська"}


def _zapis_kanalu(kanal: str, tekst: str) -> str:
    """povitryanatrivogaaa pisze „→Рожище з Рівненщини.” bez rodzaju obiektu."""
    return re.sub(r"(?m)^\s*→", "БпЛА курсом на ", tekst) if kanal == ZASTEPCZY else tekst


def miejsca_wpisu(m: dict) -> list[tuple[str, dict]]:
    """Meldunek {kanal, nr, t, ttl, o} → [(rola, miejscowość)] tylko z TEGO wpisu: starszy cel
    tego samego obiektu się nie liczy ani sam cel, gdy obiekt leci dopiero z dalszego obwodu."""
    o = m["o"]
    return [(r, o[r]) for r in ("miejsce", "cel")
            if o.get(r) and o[r]["t"] == m["t"] and not (r == "cel" and o.get("z_daleka"))]


# ── 2. lista obiektów składana z wpisów ─────────────────────────────────────────────
# Bez nowej wzmianki obiekt znika. Odrzutowy w 20 minut przelatuje ~180 km, czyli jest już w innym
# obwodzie. Na historii 7–21.12.2026 obwód podświetlony przez zapas miał w tej samej minucie
# obiekt NEPTUN-a w 73% minut przy 20 min dla wszystkich i w 84% przy 12 min dla szybkich.
TTL_S = 20 * 60
TTL_SZYBKIE_S = 12 * 60
NIEPEWNOSC_KM = 15              # tyle zostaje nawet przy świeżym „повз Коростень”
NIEPEWNOSC_MAX_KM = 60          # większe koło nic nie mówi — zostaje kierunek albo sam obwód
KM_MIN = {"uav": 3.0, "jet": 9.0, "missile": 12.0, "ballistic": 30.0}     # km na minutę
_obiekty: list[dict] = []
_ostatni_typ: dict[str, tuple[float, tuple[str, bool]]] = {}
_nr = 0


def _predkosc(o: dict) -> float:
    return KM_MIN["jet" if o["jet"] else o["typ"]]


def _ttl(o: dict) -> float:
    return TTL_SZYBKIE_S if o["jet"] or o["typ"] in ("missile", "ballistic") else TTL_S


def _niepewnosc(o: dict, m: dict, teraz: float) -> int:
    """Promień wokół podanego miejsca: rośnie o drogę, którą obiekt mógł od tego czasu przebyć.
    Pełne minuty — inaczej paczka stanu zmieniałaby się co kilka sekund."""
    return round(NIEPEWNOSC_KM + _predkosc(o) * int(max(0, teraz - m["t"]) / 60))


def _miejsce(o: dict, teraz: float) -> dict | None:
    """Podane miejsce, dopóki coś jeszcze mówi (odrzutowy 5 min, Shahed 15 min)."""
    m = o["miejsce"]
    return m if m and _niepewnosc(o, m, teraz) <= NIEPEWNOSC_MAX_KM else None


def _pasuje(o: dict, n: dict, t: float) -> float | None:
    """Czy meldunek `n` mówi o znanym obiekcie `o`: „odległość” (im mniej, tym lepiej) albo None."""
    dt = (t - o["t"]) / 60
    if o["typ"] != n["typ"] or not -2 <= dt <= _ttl(o) / 60:
        return None
    a = [p for p in (_miejsce(o, t), o["cel"]) if p]
    b = [p for p in (n["miejsce"], n["cel"]) if p]
    if a and b:
        d = min(geo.haversine_km(p["lat"], p["lon"], q["lat"], q["lon"]) for p in a for q in b)
        v = max(_predkosc(o), _predkosc(n))
        # cel leży PRZED dronem, więc między „повз Оржів” a „на Млинів” wolno więcej niż sam przelot
        return d if d <= (35 if n["miejsce"] else 60) + v * max(dt, 0) else None
    wspolne = {o["obwod"], o["obwod_cel"]} & {n["obwod"], n["obwod_cel"]} - {None}
    return 60 + dt if wspolne else None


def przyjmij(kanal: str, tekst: str, t: float) -> list[dict]:
    """Wpis kanału → nowe albo odświeżone obiekty. Zwraca obiekty z tego wpisu (kopie)."""
    global _nr
    _sprzataj(t)
    _odwolaj(kanal, tekst, t)
    tekst = _zapis_kanalu(kanal, tekst)
    pop = _ostatni_typ.get(kanal)
    nowe = obiekty(tekst, pop[1] if pop and 0 <= t - pop[0] <= 10 * 60 else None, KANALY_OBWOD.get(kanal))
    if nowe:
        _ostatni_typ[kanal] = (t, (nowe[-1]["typ"], nowe[-1]["jet"]))
    zajete: set[str] = set()
    out = []
    for n in nowe:
        for k in ("miejsce", "cel"):
            if n[k]:
                n[k] = {**n[k], "t": t}
        kand = [(d, o) for o in _obiekty if o["id"] not in zajete
                for d in [_pasuje(o, n, t)] if d is not None]
        if kand:
            o = min(kand, key=lambda x: x[0])[1]
            o["t"] = max(o["t"], t)
            o["jet"] = o["jet"] or n["jet"]
            o["z_daleka"] = n["z_daleka"]        # mówi o tym wpisie, nie o całym locie
            o["n"] = n["n"] or (o["n"] if n["cel"] is None else n["n"]) or o["n"]
            o["obwod"], o["obwod_cel"] = n["obwod"], n["obwod_cel"]
            o["miejsce"] = n["miejsce"] or _miejsce(o, t)
            if o["miejsce"] and not n["miejsce"] and o["miejsce"]["obwod"] != n["obwod"]:
                o["miejsce"] = None      # jest już w innym obwodzie niż tamto miejsce
            o["cel"] = n["cel"] or (None if n["miejsce"] or n["kurs"] is not None else o["cel"])
            o["kurs"] = n["kurs"]
        else:
            _nr += 1
            o = {**n, "id": f"z{_nr}", "od": t, "t": t, "kanaly": {}}
            _obiekty.append(o)
        o["kanaly"][kanal] = t
        zajete.add(o["id"])
        out.append({**o, "kanaly": dict(o["kanaly"])})
    return out


def _sprzataj(t: float) -> None:
    _obiekty[:] = [o for o in _obiekty if t - o["t"] <= _ttl(o)]


_ODBOJ = re.compile(r"відбій\s+(?:повітряної\s+)?тривог|^\W*відбій\W*$|\bчисто\b")


def _odwolaj(kanal: str, tekst: str, t: float) -> int:
    """„Львівщина: чисто / відбій тривоги” gasi obwód; „збито / мінус” — tylko gdy jest tam
    dokładnie jeden obiekt, bo nie wiadomo, który zestrzelono."""
    ile = 0
    for ob_nagl, _wsch, linia in swiadek.sekcje(tekst):
        s = linia.lower()
        if len(linia) > LINIA_MAX or not _KONIEC.search(s) or "баліст" in s or "дорозвід" in s:
            continue
        tu, do, _ = _obwody_roli(linia)
        ob = set(ob_nagl or ()) or tu | do or ({KANALY_OBWOD[kanal]} if kanal in KANALY_OBWOD else set())
        for x in ob:
            tam = [o for o in _obiekty if o["obwod"] == x and o["t"] <= t]
            if tam and (_ODBOJ.search(s) or len(tam) == 1):
                for o in tam:
                    _obiekty.remove(o)
                ile += len(tam)
    return ile




# ── 3. kanały i pilnowanie, czy to nadal te same kanały ─────────────────────────────
# `tytul` — fragment nazwy wyświetlanej (małe litery), `od_id` — numer wpisu z 21.12.2026:
# przejęta nazwa (monitoring_zaxid, 19.12.2026) to nowy kanał, który numeruje od 1.
# Kanałów przepisujących kudy_letyt (rozvidkaneba, raketa_trevoga, sectorv666, rlsukr) nie
# dodawać: to nie jest osobne potwierdzenie.
KANALY = {
    "kpszsu": {"nazwa": "Siły Powietrzne Ukrainy", "tytul": "повітряні сили", "od_id": 106800},
    "kudy_letyt": {"nazwa": "kudy_letyt", "tytul": "ринда", "od_id": 138500},
    "monikppy": {"nazwa": "monikppy", "tytul": "повітряний простір", "od_id": 111800},
    "zahidnimonitoring": {"nazwa": "zahidnimonitoring", "tytul": "західний моніторинг", "od_id": 13600},
    "raketnanebespeka": {"nazwa": "raketnanebespeka", "tytul": "ракетна небезпека", "od_id": 6080},
    "rocket_danger_lviv": {"nazwa": "rocket_danger_lviv", "tytul": "ракетна небезпека", "od_id": 16500},
    # rezerwa: tylko mapa i zapis, nigdy punkty (nie ma ich w KANALY_REGULY).
    # mon1tor_ua usunięty 30.12.2026 (decyzja usera po ocenie na źródłach oficjalnych z 8 dni):
    # 11% wpisów sprzecznych z OFIC, m.in. fałszywa „балістична ракета на Рівне”; Герань-5 nazywa rakietą.
    # Potwierdzające (30.12.2026): 97–98% wpisów potwierdzonych, 0 sprzecznych, ale ok. 20 min za
    # najszybszymi — tylko drugi kanał czerwonego w tle (zapas_czerwony), nigdy punkty ani pierwszy kanał.
    "Ukrainian_Intelligence": {"nazwa": "Ukrainian_Intelligence", "tytul": "розвідка україни", "od_id": 168100},
    "ua_radar_raket": {"nazwa": "ua_radar_raket", "tytul": "радар ракет", "od_id": 64500},
    "povitryanatrivogaaa": {"nazwa": "povitryanatrivogaaa", "tytul": "карта повітряних тривог", "od_id": 251400},
}
PODSTAWOWE = ("kpszsu", "kudy_letyt")   # przynajmniej jeden musi działać, żeby cisza coś znaczyła
# Kanały, które dają żółty (zapas_punkty) i czerwony w tle (zapas_czerwony). Lokalny lwowski liczy
# się jak główny: druga połowa historii 29 zamiast 25 z 38 żółtych, fałszywych 3 zamiast 2.
KANALY_REGULY = ("kpszsu", "kudy_letyt", "rocket_danger_lviv")
POTWIERDZAJACE = ("Ukrainian_Intelligence", "ua_radar_raket")   # tylko drugi kanał czerwonego w tle
# W 2/3 powtarza kudy_letyt ok. minutę później, więc nic nie dokłada, dopóki działa którykolwiek
# główny; czytany w awarii NEPTUN-a dopiero, gdy oba główne nie odpowiadają.
ZASTEPCZY = "povitryanatrivogaaa"
WLACZ_PO_S = 90
WYLACZ_PO_S = 120
CO_ILE_S = 20                   # podczas awarii
SPOCZYNEK_S = 15 * 60           # gdy NEPTUN działa: tylko kontrola, czy kanały żyją
TLO_S = 60                      # gdy NEPTUN działa, a czerwony w tle jest włączony: kanały reguły
CISZA_S = 12 * 3600             # najdłuższa przerwa kudy_letyt w 30 dniach: 10,9 h
SWIEZY_S = 3 * 60
STRONA_MAX = 3_000_000
UA = "Mozilla/5.0 (compatible; feed-reader)"     # bez nazwy projektu i kontaktu

_TYTUL_RE = re.compile(r'<meta property="og:title" content="([^"]*)"')
_widziane: dict[str, int] = {}          # kanał → najwyższy przetworzony numer wpisu
_meldunki: list[dict] = []              # obiekty z ostatnich wpisów, dla app/zapas_punkty.py
_zle_od: float | None = None
_dobrze_od: float | None = None
_aktywny_od: float | None = None        # początek awarii (nie chwila włączenia)

status = {"enabled": config.ZAPAS_OBIEKTY, "aktywny": False, "od": None, "ok": None, "obiekty": 0,
          "wlaczenia": 0, "ostatnio": None, "kanaly": {k: {"ok": None} for k in KANALY}, "bledy": 0}


def kanaly() -> list[str]:
    wybrane = config.ZAPAS_OBIEKTY_KANALY
    return [k for k in KANALY if not wybrane or k in wybrane]


def glowne_padly() -> bool:
    """Żaden główny kanał nie odpowiada (albo nie jest już tym samym kanałem)."""
    return all(k not in kanaly() or (status["kanaly"].get(k) or {}).get("ok") is False for k in PODSTAWOWE)


def do_odczytu(teraz: float, pilne: bool, ostatnio: dict[str, float]) -> list[str]:
    """Kanały, na które przyszła pora. `pilne` = NEPTUN nie odpowiada."""
    out = []
    for k in kanaly():
        if k == ZASTEPCZY and not (pilne and glowne_padly()):
            continue
        co = (CO_ILE_S if pilne else
              TLO_S if config.ZAPAS_CZERWONY_CIEN and k in (*KANALY_REGULY, *POTWIERDZAJACE) else SPOCZYNEK_S)
        if teraz - ostatnio.get(k, 0.0) >= co:
            out.append(k)
    return out


def sprawdz_kanal(kanal: str, strona: str, wpisy: list[dict], teraz: float) -> str | None:
    """Powód, dla którego strony kanału nie wolno użyć, albo None."""
    from .collectors.telegram_lt import _sekundy
    wzor = KANALY[kanal]
    if not wpisy:
        return "strona bez wpisów"
    if any(w["kanal"].lower() != kanal.lower() for w in wpisy):   # t.me podaje nazwę z wielkimi literami (Ukrainian_Intelligence)
        return "wpisy innego kanału"
    m = _TYTUL_RE.search(strona)
    tytul = html.unescape(m.group(1)) if m else ""
    if wzor["tytul"] not in tytul.lower():
        return f"inny tytuł: {tytul[:60]!r}"
    if max(w["id"] for w in wpisy) < max(wzor["od_id"], _widziane.get(kanal, 0)):
        return "numery wpisów cofnęły się"
    st = status["kanaly"].setdefault(kanal, {})
    st["ostatni_wpis"] = max((_sekundy(w["czas"]) or 0 for w in wpisy), default=None)
    st["cisza"] = bool(st["ostatni_wpis"] and teraz - st["ostatni_wpis"] > CISZA_S)
    return None


def przetworz(strony: dict[str, str], teraz: float) -> int:
    """Pobrane strony kanałów → obiekty. Wpisy wszystkich kanałów idą w kolejności czasu."""
    from .collectors.telegram_lt import _sekundy, wpisy
    nowe = []
    for kanal, strona in strony.items():
        st = status["kanaly"].setdefault(kanal, {})
        lista = wpisy(strona, linie=True)
        powod = sprawdz_kanal(kanal, strona, lista, teraz)
        if powod:
            st.update(ok=False, blad=powod)
            log.warning("zapas: %s pominięty (%s)", kanal, powod)
            continue
        st.update(ok=True, blad=None, ostatni_odczyt=round(teraz))
        for w in lista:
            t = _sekundy(w["czas"])
            if w["id"] <= _widziane.get(kanal, 0) or t is None or not teraz - TTL_S <= t <= teraz + 60:
                continue
            nowe.append((t, w["id"], kanal, w["tekst"]))
        _widziane[kanal] = max(_widziane.get(kanal, 0), max(w["id"] for w in lista))
    ile = 0
    for t, nr, kanal, tekst in sorted(nowe):
        try:
            for o in przyjmij(kanal, tekst, t):
                ile += 1
                _meldunki.append({"kanal": kanal, "nr": nr, "t": t, "ttl": _ttl(o), "o": o})
                if status["aktywny"]:
                    stealth.record("zapas_obiekt", f"{kanal}/{nr}/{o['id']}",
                                   {k: o[k] for k in ("typ", "jet", "n", "obwod", "obwod_cel", "miejsce", "cel", "kurs")},
                                   ts=teraz)
        except Exception as exc:                      # noqa: BLE001
            status["bledy"] += 1
            log.warning("zapas: wpis %s/%s: %r", kanal, nr, exc)
    _sprzataj(teraz)
    _meldunki[:] = [m for m in _meldunki if teraz - m["t"] <= m["ttl"]]
    status["obiekty"] = len(_obiekty)
    return ile


def ustaw_awarie(neptun_zyje: bool, teraz: float) -> bool:
    """Włącza po WLACZ_PO_S ciągłej awarii NEPTUN-a, wyłącza po WYLACZ_PO_S ciągłej pracy."""
    global _zle_od, _dobrze_od, _aktywny_od
    if neptun_zyje:
        _dobrze_od = _dobrze_od or teraz
        if _aktywny_od is None or teraz - _dobrze_od >= WYLACZ_PO_S:
            if _aktywny_od is not None:
                log.info("zapas obiektów wyłączony — NEPTUN działa")
                status["ostatnio"] = {"od": round(_aktywny_od), "do": round(_dobrze_od)}
            _aktywny_od = _zle_od = None
    else:
        _dobrze_od = None
        _zle_od = _zle_od or teraz
        if _aktywny_od is None and teraz - _zle_od >= WLACZ_PO_S:
            _aktywny_od = _zle_od
            status["wlaczenia"] += 1
            log.warning("zapas obiektów włączony — NEPTUN nie odpowiada od %d s", teraz - _zle_od)
    status.update(aktywny=_aktywny_od is not None, od=_aktywny_od and round(_aktywny_od))
    return status["aktywny"]


# ── 4. wynik dla mapy ───────────────────────────────────────────────────────────────

def _publiczny(o: dict, teraz: float) -> dict:
    from . import weryfikator
    m = _miejsce(o, teraz)
    c = o["cel"]
    out = {"id": o["id"], "typ": o["typ"], "jet": bool(o["jet"]), "liczba": o["n"],
           "pokaz": "miejsce" if m else "kierunek" if c or o["kurs"] is not None else "obwod",
           "obwod": o["obwod"], "obwod_cel": o["obwod_cel"], "miejsce": None, "cel": None, "kurs": o["kurs"],
           "od": round(o["od"]), "t": round(o["t"]), "zrodla": sorted(o["kanaly"])}
    if m:
        out["miejsce"] = {"nazwa": m["nazwa"], "lat": m["lat"], "lon": m["lon"], "t": round(m["t"]),
                          "niepewnosc_km": _niepewnosc(o, m, teraz)}
    if c:
        out["cel"] = {"nazwa": c["nazwa"], "lat": c["lat"], "lon": c["lon"],
                      "rejon": weryfikator.rejon_punktu(c["lat"], c["lon"])[0]}
    return out


def publiczne(teraz: float | None = None) -> dict:
    """{} gdy NEPTUN działa; inaczej {"zapas_obiekty": {...}} do publicznego stanu."""
    if not config.ZAPAS_OBIEKTY or _aktywny_od is None:
        return {}
    teraz = teraz or time.time()
    _sprzataj(teraz)
    zrodla = []
    for k in kanaly():
        st = status["kanaly"].get(k) or {}
        zyje = bool(st.get("ok")) and teraz - (st.get("ostatni_odczyt") or 0) <= SWIEZY_S
        if k != ZASTEPCZY or zyje:
            zrodla.append({"kanal": k, "nazwa": KANALY[k]["nazwa"], "ok": zyje})
    ok = any(z["ok"] for z in zrodla if z["kanal"] in (*PODSTAWOWE, ZASTEPCZY))
    status["ok"] = ok
    return {"zapas_obiekty": {
        "od": round(_aktywny_od),       # od kiedy NEPTUN nie odpowiada
        "ok": ok,                       # False: zapas też nie ma danych — pusta lista NIE znaczy „spokój”
        "zasieg": "zachodnia_ukraina", "ttl_s": TTL_S, "zrodla": zrodla,
        "obiekty": [_publiczny(o, teraz) for o in sorted(_obiekty, key=lambda o: -o["t"])[:120]]}}


async def _pobierz(client, kanal: str) -> str | None:
    try:
        # limit w trakcie pobierania, nie po nim (audyt 26.12.2026, app/pobieranie.py)
        return await pobieranie.strona(client, f"https://t.me/s/{kanal}", max_bajtow=STRONA_MAX,
                                       headers={"User-Agent": UA})
    except Exception as exc:                          # noqa: BLE001
        status["kanaly"].setdefault(kanal, {}).update(ok=False, blad=repr(exc)[:160])
        log.warning("zapas: %s: %r", kanal, exc)
        return None


def wrocil(teraz: float) -> bool:
    """NEPTUN działa bez przerwy od WYLACZ_PO_S i zapas jest wyłączony."""
    return bool(_aktywny_od is None and _dobrze_od and teraz - _dobrze_od >= WYLACZ_PO_S)


async def run(neptun_zyje, punkty=None):
    """`punkty` — zapas_punkty.krok, wołane po każdym odczycie i co kilka sekund.
    `neptun_zyje` — neptun.threats_live. Przy działającym NEPTUN-ie kanały reguły są pytane co
    TLO_S (czerwony w tle), a reszta raz na kwadrans, czy żyje; odczyt co CO_ILE_S rusza od
    pierwszej sekundy awarii, więc po WLACZ_PO_S lista jest gotowa."""
    import httpx
    from . import zapas_czerwony
    swiadek.indeks()
    ostatnio: dict[str, float] = {}
    async with httpx.AsyncClient(timeout=15, follow_redirects=False) as client:
        while True:
            teraz = time.time()
            zyje = bool(neptun_zyje())
            aktywny = ustaw_awarie(zyje, teraz)
            pilne = aktywny or not zyje
            pora = do_odczytu(teraz, pilne, ostatnio)
            if pora:
                strony = {}
                for k in pora:
                    ostatnio[k] = time.time()
                    s = await _pobierz(client, k)
                    if s:
                        strony[k] = s
                    await asyncio.sleep(0.3)
                przetworz(strony, time.time())
            try:
                zapas_czerwony.krok(_meldunki, zyje, time.time())
            except Exception as exc:                  # noqa: BLE001
                status["bledy"] += 1
                log.warning("zapas, czerwony w tle: %r", exc)
            if punkty:
                try:
                    await punkty(_meldunki, _aktywny_od, wrocil(time.time()), time.time())
                except Exception as exc:              # noqa: BLE001
                    status["bledy"] += 1
                    log.warning("zapas, punkty: %r", exc)
            await asyncio.sleep(5)
