# -*- coding: utf-8 -*-
"""Push z danymi (docs/PROJEKT_PUSH_Z_DANYMI.md, app/push_tresc.py).

Czego pilnuje:
 1. Szablony `frontend/push-teksty.json`: każdy rodzaj nagłówka po polsku, angielsku
    i ukraińsku, ten sam zestaw pól we wszystkich językach; polskie etykiety poziomów,
    ogony, typy obiektów i nazwy obwodów takie same jak na serwerze.
 2. Polski szablon złożony z `tresc` = nagłówek serwera, ZNAK W ZNAK, dla każdego
    rodzaju: RCB (zwykły i spóźniony), NEPTUN (z km i bez, z ETA i bez, nieznany typ),
    alarm obwodu, media, „kilka”, ponowienia; powiaty z prawdziwego przeliczenia
    (powiaty.oblicz) i miasto otoczone powiatem (dziedzicz). Kto zmieni polskie
    zdanie na serwerze bez szablonu, ma tu czerwony test.
 3. Zapas zawsze obecny: `headline` niepusty w każdej wiadomości, pole `tresc`
    wyłącznie DODATKOWE; zepsute dane, nieznany rodzaj, niezgodny polski tekst
    i za duży ładunek — pole nie idzie, alarm idzie. Blok iOS z tytułem i treścią
    zostaje, rozmiar w budżecie APNs.
 4. Kopie `push-teksty.json` w repozytorium (paczka Androida, rozszerzenie iOS)
    identyczne ze źródłem.
 5. Wzorce dla telefonów `scripts/push_tresc_wzorce.json` (dane → PL/EN/UK) aktualne:
    z nich testy Androida (PushTeksty.java) i iOS sprawdzają, że składają to samo.

Uruchomienie:  py scripts/test_push_tresc.py   (po zmianie szablonów: --zapisz-wzorce)
"""
import asyncio
import json
import subprocess
import re
import sys
import tempfile
import types
import warnings
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
sys.stdout.reconfigure(encoding="utf-8")
warnings.filterwarnings("ignore")
sys.modules.setdefault("truststore", types.SimpleNamespace(inject_into_ssl=lambda: None))

from app import config, db  # noqa: E402

_tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
config.DB_PATH = Path(_tmp.name) / "straznik.db"
db.init()
from app import fusion, notify, powiaty, push_tresc, zapas_punkty  # noqa: E402
from app.collectors import neptun  # noqa: E402

bledy = []


def ok(warunek, opis):
    print(("  OK   " if warunek else "  BŁĄD ") + opis)
    if not warunek:
        bledy.append(opis)


ZRODLO = ROOT / "frontend" / "push-teksty.json"
SZ = json.loads(ZRODLO.read_text(encoding="utf-8"))
JEZ = ("pl", "en", "uk")
POLA = re.compile(r"\{(\w+)\}")

# ── 1. szablony ───────────────────────────────────────────────────────────────
print("1. Szablony push-teksty.json")
ok(SZ["v"] == push_tresc.WERSJA == 1, "wersja schematu 1")


def trzy(wpis, nazwa, pola_jak_pl=True):
    if not all(isinstance(wpis.get(j), str) and wpis[j].strip() for j in JEZ):
        ok(False, f"{nazwa}: brak któregoś z pl/en/uk")
        return
    pl = set(POLA.findall(wpis["pl"]))
    for j in ("en", "uk"):
        inne = set(POLA.findall(wpis[j]))
        if not (inne == pl if pola_jak_pl else inne <= pl):
            ok(False, f"{nazwa}/{j}: pola {sorted(inne)} ≠ pl {sorted(pl)}")


for k, w in SZ["naglowki"].items():
    trzy(w, f"naglowki.{k}", pola_jak_pl=not k.endswith("_wokol"))
for k, w in SZ["ponowienie"].items():
    trzy(w, f"ponowienie.{k}")
for grupa in ("poziom", "ogon", "obiekty", "obwody", "android"):
    for k, w in SZ[grupa].items():
        trzy(w, f"{grupa}.{k}")
for k in ("woj", "pkt", "test", "eta_uwaga"):
    trzy(SZ[k], k)
# 1.8.24: grupa „zapas” (przedrostek, rodzaje, kierunek, odległość); polskie = serwer
for k, w in SZ["zapas"].items():
    if k.startswith("_"):                       # opisy (_opis, _obwod_opis)
        continue
    for kk, ww in (w.items() if k in ("rodzaj", "obwod") else [(k, w)]):   # słowniki zagnieżdżone
        trzy(ww, f"zapas.{kk}")
# 1.8.29: nazwy obwodów dla rakiety na obwód przy granicy — te same co w regule serwera, polska = zapas_punkty.obwod_pl
ok(set(SZ["zapas"]["obwod"]) == set(config.ZAPAS_RAKIETY_OBWODY)
   and all(v["pl"] == zapas_punkty.obwod_pl(k) for k, v in SZ["zapas"]["obwod"].items()),
   "zapas.obwod: obwody reguły serwera, polska nazwa = zapas_punkty.obwod_pl")
# Zgłoszenie sesji iOS 30.12: serwer posyła ten sam klucz obwodu w obie strony, a brak klucza po stronie telefonu
# nie wywala niczego głośno — telefon po cichu pokazuje polski nagłówek. Każdy obwód zapasu musi być też w „obwody”.
ok(set(SZ["zapas"]["obwod"]) <= set(SZ["obwody"]), "zapas.obwod: każdy obwód jest też w słowniku obwody")
ok(SZ["zapas"]["prefiks"]["pl"] == config.ZAPAS_PREFIKS, "przedrostek zapasu = config.ZAPAS_PREFIKS")
ok({k: v["pl"] for k, v in SZ["zapas"]["rodzaj"].items()}
   == {"jet": zapas_punkty.rodzaj({"jet": True}), "uav": zapas_punkty.rodzaj({"typ": "uav"}),
       "missile": zapas_punkty.rodzaj({"typ": "missile"}), "ballistic": zapas_punkty.rodzaj({"typ": "ballistic"}),
       "_": zapas_punkty.rodzaj({})}, "rodzaje obiektów zapasu = zapas_punkty.rodzaj")
ok(not [b for b in bledy], "każdy szablon ma pl, en i uk z tymi samymi polami")
wymagane = {"rcb_woj", "rcb_pow", "rcb_spozniony", "neptun", "neptun_km", "neptun_eta", "neptun_pow_ile",
            "neptun_pow_nad", "neptun_pow_km", "neptun_pow_nad_wokol", "neptun_pow_km_wokol",
            "neptun_pow_eta", "ua_obwod", "media", "kilka", "zapas_obwod", "zapas_obiekt", "zapas_obiekt_pow"}
ok(wymagane <= set(SZ["naglowki"]), f"wszystkie szablony nagłówków ({sorted(wymagane - set(SZ['naglowki']))})")
ok({k: SZ["poziom"][k]["pl"] for k in ("high", "elevated")}
   == {k: fusion.LEVEL_LABELS[k] for k in ("high", "elevated")}, "etykiety poziomów = fusion.LEVEL_LABELS")
ok(SZ["ogon"]["high"]["pl"] == notify.OGON_CZERWONY and SZ["ogon"]["elevated"]["pl"] == notify.OGON_ZOLTY,
   "ogony = notify.OGON_CZERWONY / OGON_ZOLTY")
ok(all(SZ["obiekty"].get(k, {}).get("pl") == v for k, v in neptun.THREAT_LABELS_PL.items()),
   "każdy typ NEPTUN ma szablon, polski = THREAT_LABELS_PL")
ok(SZ["obiekty"]["_"]["pl"] == neptun.threat_label_pl("cos_nowego"), "nieznany typ = „Obiekt powietrzny”")
ok(all(SZ["obwody"].get(k, {}).get("pl") == v for k, v in config.UA_OBLAST_PL.items()),
   "każdy obwód z UA_OBLAST_PL ma szablon, polski = config")
eta_txt = "Szacunek czasu dolotu; dane źródłowe mogą być opóźnione o kilka minut."
ok(SZ["eta_uwaga"]["pl"] == eta_txt
   and eta_txt in (ROOT / "backend/app/notify.py").read_text(encoding="utf-8")
   and eta_txt in (ROOT / "backend/app/powiaty.py").read_text(encoding="utf-8"),
   "dopisek o czasie dolotu = tekst w notify.py i powiaty.py")

# ── 2. polski szablon = nagłówek serwera ──────────────────────────────────────
print("\n2. Województwa: polski szablon = alarm_headline")


def sygn(**kw):
    s = {"id": kw.pop("id", 1), "ts": kw.pop("ts", "2026-12-06T10:00:00+00:00"),
         "source": "neptun", "event_type": "neptun_threat", "voivodeship": "lubelskie",
         "points": 2.0, "counted_points": 2.0, "title": "x", "details": {}}
    s.update(kw)
    return s


def zgodny(opis, t, headline, eta=False):
    pole = push_tresc.pole(t, headline, eta_uwaga=eta)
    if pole is None:
        ok(False, f"{opis}: brak pola (t={t}, headline={headline!r})")
        return None
    d = json.loads(pole)
    pl = push_tresc.zloz(d, "pl")
    en, uk = push_tresc.zloz(d, "en"), push_tresc.zloz(d, "uk")
    ok(pl == headline and en and uk and "{" not in en + uk,
       f"{opis}: „{headline}” | EN „{en}” | UK „{uk}”")
    WZORCE.append({"opis": opis, "tresc": pole, "pl": pl, "en": en, "uk": uk})
    return d


WZORCE = []
SPOZN = config.RED_PONOWIENIE_RCB_SPOZNIONY_MIN
PRZYPADKI = [
    ("RCB zwykły", [sygn(source="rcb", event_type="rcb_alert", details={})]),
    ("RCB spóźniony", [sygn(source="rcb", event_type="rso_alert",
                            details={"wyslano_godz": "21:11", "opoznienie_min": SPOZN + 0.6})]),
    ("RCB tuż pod progiem spóźnienia", [sygn(source="rcb", event_type="rso_alert",
                                             details={"wyslano_godz": "21:11", "opoznienie_min": SPOZN})]),
    ("RCB wygrywa z NEPTUN", [sygn(counted_points=3.0, details={"type": "uav", "dist_km": 10}),
                              sygn(id=2, source="rcb", event_type="rcb_alert", counted_points=1.0)]),
    ("NEPTUN km + ETA", [sygn(details={"type": "SHAHED", "dist_km": 39.6, "eta_alarm": True,
                                       "eta_border_min": 12})]),
    ("NEPTUN km wyświetlane", [sygn(details={"type": "missile", "distance_display_km": 120.4,
                                             "dist_km": 118})]),
    ("NEPTUN ETA bez alarmu ETA", [sygn(details={"type": "uav", "dist_km": 40, "eta_border_min": 12})]),
    ("NEPTUN bez odległości, z ETA", [sygn(details={"type": "ballistic", "eta_alarm": True,
                                                    "eta_border_min": 3})]),
    ("NEPTUN odległość 0", [sygn(details={"type": "kab", "dist_km": 0})]),
    ("NEPTUN nieznany typ", [sygn(details={"type": "balon", "dist_km": 7.5})]),
    ("NEPTUN bez typu", [sygn(details={"dist_km": 22})]),
    ("NEPTUN ETA ułamkowe", [sygn(details={"type": "uav", "dist_km": 22, "eta_alarm": True,
                                           "eta_border_min": 7.0})]),
    ("obwód znany", [sygn(source="ua_alert", event_type="ua_alert_border",
                          details={"oblast": "Волинська"})]),
    ("obwód spoza listy", [sygn(source="ua_alert", event_type="ua_alert_border",
                                details={"oblast": "Київська"})]),
    # 1.8.24: zapas NEPTUN-a (alarm obwodu z kanału zapasowego, obiekt z zapasu) — przedrostek „[zapas…]”
    ("zapas: alarm obwodu", [sygn(source="ua_alert", event_type="ua_alert_border",
                                  details={"oblast": "Волинська", "zapas": 1.0})]),
    ("zapas: obiekt, kierunek lotu", [sygn(source="zapas", event_type="zapas_obiekt",
        title=zapas_punkty.tytul({"rola": "cel", "nazwa": "Ковель", "dist_km": 37.6, "typ": "uav", "jet": False}, "lubelskie"),
        details={"zapas": 1.0, "rola": "cel", "nazwa": "Ковель", "dist_km": 37.6, "typ": "uav", "jet": False})]),
    ("zapas: odrzutowy przy granicy", [sygn(source="zapas", event_type="zapas_obiekt", voivodeship="podkarpackie",
        title=zapas_punkty.tytul({"rola": "pozycja", "nazwa": "Шегині", "dist_km": 0.4, "typ": "uav", "jet": True}, "podkarpackie"),
        details={"zapas": 1.0, "rola": "pozycja", "nazwa": "Шегині", "dist_km": 0.4, "typ": "uav", "jet": True})]),
    ("zapas: powiat, rakieta 12,5 km", [sygn(source="zapas", event_type="zapas_pow", voivodeship="pow_0603",
        title=zapas_punkty.tytul_pow({"rola": "cel", "nazwa": "Луцьк", "typ": "missile", "jet": False}, 12.5),
        details={"zapas": 1.0, "rola": "cel", "nazwa": "Луцьк", "typ": "missile", "jet": False, "dist_km": 12.5})]),
    ("zapas: powiat, nieznany typ przy granicy", [sygn(source="zapas", event_type="zapas_pow", voivodeship="pow_0603",
        title=zapas_punkty.tytul_pow({"rola": "okolica", "nazwa": "Устилуг", "typ": "balon", "jet": False}, 0.2),
        details={"zapas": 1.0, "rola": "okolica", "nazwa": "Устилуг", "typ": "balon", "jet": False, "dist_km": 0.2})]),
    # 1.8.29: rakieta na obwód przy granicy bez miejscowości (rola „obwod”) — nazwa obwodu składana w telefonie
    ("zapas: rakieta na obwód lwowski", [sygn(source="zapas", event_type="zapas_obiekt", voivodeship="podkarpackie",
        title=zapas_punkty.tytul({"rola": "obwod", "nazwa": "Львівська", "dist_km": 0.0, "typ": "ballistic", "jet": False}, "podkarpackie"),
        details={"zapas": 1.0, "rola": "obwod", "nazwa": "Львівська", "dist_km": 0.0, "typ": "ballistic", "jet": False})]),
    ("zapas: powiat, rakieta na obwód wołyński", [sygn(source="zapas", event_type="zapas_pow", voivodeship="pow_0603",
        title=zapas_punkty.tytul_pow({"rola": "obwod", "nazwa": "Волинська", "typ": "missile", "jet": False}, 33.4),
        details={"zapas": 1.0, "rola": "obwod", "nazwa": "Волинська", "typ": "missile", "jet": False, "dist_km": 33.4})]),
    ("media", [sygn(source="media", event_type="media_alert")]),
    ("kilka sygnałów", [sygn(source="adsb", event_type="adsb_mil")]),
    ("nic nie liczone", [sygn(counted_points=0)]),
]
for opis, s in PRZYPADKI:
    zgodny(opis, push_tresc.naglowek_woj(s), notify.alarm_headline(s))

print("\n   Ponowienia")
baza = [sygn(details={"type": "uav", "dist_km": 40})]
for opis, powod in [("RCB 2. stopnia", {"rodzaj": "rcb", "stopien": 2}),
                    ("obiekt bliżej", {"rodzaj": "obiekt", "km": 34.6}),
                    ("inne", {"rodzaj": "sprawdzenie"})]:
    head = notify.naglowek_ponowienia(powod, notify.alarm_headline(baza))
    zgodny(f"ponowienie {opis}", push_tresc.ponowienie(powod, push_tresc.naglowek_woj(baza)), head)

print("\n   Powiaty z przeliczenia (powiaty.oblicz)")
REF = datetime(2026, 11, 17, 9, 36, tzinfo=timezone.utc)
DRON = {"id": 1, "ts": "2026-11-17T09:35:34+00:00", "source": "neptun", "event_type": "neptun_threat",
        "voivodeship": "podkarpackie", "points": 2.0, "title": "Dron 11,9 km od woj. podkarpackie",
        "details": {"track_id": "trk_00369483", "physical_key": "trk_00369483", "type": "uav",
                    "count": 1, "lat": 49.15355, "lon": 23.02934, "dist_km": 11.9,
                    "speed_kmh": 180, "eta_border_min": 1, "eta_buffer_min": 2.5,
                    "course": "unknown", "confidence": "high", "source_count": 2,
                    "position_approximate": False}}
ROJ = dict(DRON, id=2, details=dict(DRON["details"], track_id="t2", physical_key="t2", type="shahed",
                                    count=3, dist_km=0.4, lat=49.30, lon=22.55, eta_border_min=None))
RCB = {"id": 3, "ts": "2026-11-17T09:30:00+00:00", "source": "rcb", "event_type": "rcb_alert",
       "voivodeship": "lubelskie", "points": 3.0, "title": "Alert RCB", "details": {}}
wiad = []
for nazwa, wejscie in [("dron", [DRON]), ("rój nad powiatem", [ROJ]), ("RCB", [RCB])]:
    wynik, _ = powiaty.oblicz(wejscie, REF)
    zle = 0
    for terc, st in wynik.items():
        w = powiaty.wiadomosc(terc, "high" if st["level"] == "high" else "elevated", st, sesja_od="2026-11-17T09:10:00+00:00", sent_at=REF)
        wiad.append(w)
        t = json.loads(w["tresc"]) if w.get("tresc") else None
        if not t or push_tresc.zloz(t, "pl") != w["headline"]:
            zle += 1
            print(f"         {terc}: {w['headline']!r} / {w.get('tresc')}")
    ok(wynik and not zle, f"{nazwa}: {len(wynik)} powiatów z punktami, każdy z polem zgodnym z nagłówkiem")
przyk = next((w for w in wiad if '"neptun_pow"' in w.get("tresc", "")), None)
if przyk:
    d = json.loads(przyk["tresc"])
    print(f"         np. {przyk['headline']} | EN {push_tresc.zloz(d, 'en')}")
ok(any('"nad":"1"' in w.get("tresc", "") and '"ile":"3"' in w.get("tresc", "") for w in wiad),
   "rój 3× nad powiatem — pola `ile` i `nad`")
for w in [next(w for w in wiad if '"nad":"1"' in w.get("tresc", "")),
          next(w for w in wiad if '"neptun_pow"' in w.get("tresc", "") and '"km"' in w["tresc"]),
          next(w for w in wiad if '"rcb"' in w.get("tresc", ""))]:
    t = json.loads(w["tresc"])
    WZORCE.append({"opis": "powiat: " + w["headline"], "tresc": w["tresc"], "pl": w["headline"],
                   "en": push_tresc.zloz(t, "en"), "uk": push_tresc.zloz(t, "uk")})

print("\n   Miasto otoczone powiatem (dziedzicz)")
miasto, wokol = next(iter(powiaty.MIASTA_OTOCZONE.items()))
for km in (0.3, 12.4):
    d = dict(DRON["details"], dist_km=km, eta_border_min=4)
    x = dict(DRON, voivodeship=powiaty.klucz(wokol), counted_points=2.0,
             title=powiaty._tytul_neptun(d, km, 4), details={**d, "tresc": push_tresc.neptun_pow(d, km, 4)})
    wyn = powiaty.dziedzicz({wokol: {"score": 4.2, "level": "high", "red_key": "k", "signals": [x],
                                     "clear_at": None}})
    w = powiaty.wiadomosc(miasto, "high", wyn[miasto], sesja_od="s", sent_at=REF)
    t = json.loads(w["tresc"]) if w.get("tresc") else {}
    if w.get("tresc"):
        WZORCE.append({"opis": f"miasto otoczone powiatem, {km} km", "tresc": w["tresc"], "pl": w["headline"],
                       "en": push_tresc.zloz(t, "en"), "uk": push_tresc.zloz(t, "uk")})
    ok(t.get("wokol") and push_tresc.zloz(t, "pl") == w["headline"]
       and w["headline"] != powiaty._tytul_neptun(d, km, 4),
       f"{powiaty.powiaty()[miasto]['name']}: „{w['headline']}” | EN „{t and push_tresc.zloz(t, 'en')}”")
    ok("wokol" not in x["details"]["tresc"], "dane powiatu wokół nietknięte (kopia szczegółów)")

print("\n   Ponowienie powiatu")
wynik, _ = powiaty.oblicz([DRON], REF)
terc, st = next(iter(wynik.items()))
for powod in ({"rodzaj": "obiekt", "km": 8.0}, {"rodzaj": "rcb", "stopien": 3}, {"rodzaj": "x"}):
    w = powiaty.wiadomosc(terc, "high", st, sesja_od="s", ponowienie_powod=powod)
    t = json.loads(w["tresc"]) if w.get("tresc") else {}
    ok(t.get("p") and push_tresc.zloz(t, "pl") == w["headline"], f"{powod}: „{w['headline']}”")
    WZORCE.append({"opis": f"ponowienie powiatu {powod.get('rodzaj')}", "tresc": w["tresc"], "pl": w["headline"],
                   "en": push_tresc.zloz(t, "en"), "uk": push_tresc.zloz(t, "uk")})

# ── 3. zapas i odporność ──────────────────────────────────────────────────────
print("\n3. Zapas zawsze obecny, zepsute dane bez pola")
ok(all(w.get("headline") for w in wiad), "każda wiadomość powiatu ma niepusty `headline`")
ok(push_tresc.pole(None, "x") is None, "brak danych — bez pola")
ok(push_tresc.pole({"n": "media"}, "Inne brzmienie nagłówka") is None,
   "polski szablon ≠ nagłówek serwera — bez pola (telefon bierze headline)")
ok(push_tresc.pole({"n": "nowy_rodzaj"}, "x") is None, "nieznany rodzaj — bez pola, bez wyjątku")
ok(push_tresc.pole({"n": "rcb_spozniony", "godz": "21:11"}, "x") is None, "brak liczby w szablonie — bez pola")
ok(push_tresc.pole({"n": "ua_obwod", "obw": "Ж" * 400},
                   f"Alarm powietrzny w obwodzie {'Ж' * 400} (Ukraina)") is None, "ponad 400 B — bez pola")
for zle in ({"v": 2, "n": "media"}, {"v": 1, "n": "nowy"}, {"v": 1, "p": "nowe", "n": "media"}, "tekst", None):
    try:
        push_tresc.zloz(zle, "en")
        ok(False, f"zloz({zle!r}) powinno odmówić")
    except Exception:
        pass
ok(True, "zloz odmawia przy nieznanej wersji, rodzaju i ponowieniu (telefon bierze headline)")
oryg = push_tresc.naglowek_woj
push_tresc.naglowek_woj = lambda s: 1 / 0


async def dostarcz():
    zlapane = {}

    async def fcm(voiv, level, score, reasons, **kw):
        zlapane.update(kw, voiv=voiv)
        return True

    async def nic(*a, **k):
        return 0

    stare = (notify.send_fcm, notify.send_webpush, notify.send_ntfy, notify.send_telegram)
    notify.send_fcm, notify.send_webpush, notify.send_ntfy, notify.send_telegram = fcm, nic, nic, nic
    try:
        await notify._deliver_level("lubelskie", "high", 4.5, [sygn(details={"type": "uav", "dist_km": 9})])
        awaria = dict(zlapane)
        push_tresc.naglowek_woj = oryg
        zlapane.clear()
        await notify._deliver_level("lubelskie", "high", 4.5, [sygn(details={"type": "uav", "dist_km": 9})])
        return awaria, dict(zlapane)
    finally:
        notify.send_fcm, notify.send_webpush, notify.send_ntfy, notify.send_telegram = stare


awaria, dobrze = asyncio.run(dostarcz())
ok(awaria.get("headline") and awaria.get("tresc") is None,
   "błąd przy budowie danych — alarm wysłany z nagłówkiem, bez pola")
ok(dobrze.get("tresc") and json.loads(dobrze["tresc"])["n"] == "neptun", "zwykła wysyłka województwa niesie pole")

# send_fcm: pole dodatkowe, data same napisy, blok iOS z tytułem i treścią w budżecie
wyslane = []
notify._send_fcm_sync = lambda topic, data, critical=False: wyslane.append(dict(data)) or "id"
notify._fcm_ready, config.FCM_ENABLED = True, True
asyncio.run(notify.send_fcm("lubelskie", "high", 4.5, "• powód (+2 pkt)", headline="H", tresc='{"v":1}'))
asyncio.run(notify.send_fcm("lubelskie", "high", 4.5, "• powód (+2 pkt)", headline="H"))
ok(wyslane[0].get("tresc") == '{"v":1}' and "tresc" not in wyslane[-1],
   "send_fcm: pole tylko gdy jest, `headline` zawsze")
ok(all(isinstance(v, str) for d in wyslane for v in d.values()), "FCM data: same napisy")
notify._fcm_ready = False
try:
    from firebase_admin import messaging  # noqa: F401
    dane = {**wyslane[0], "reasons": "\n".join("• " + "ż" * 120 for _ in range(9)),
            "tresc": json.dumps({"v": 1, "n": "ua_obwod", "obw": "Ж" * 150}, ensure_ascii=False)}
    apns = notify._apns_config("voiv_lubelskie", dane)
    ok(apns is not None and apns.payload.aps.alert.title and apns.payload.aps.alert.body,
       "blok iOS z polskim tytułem i treścią — zapas dla iPhone'a bez rozszerzenia")
except ImportError:
    print("  POMINIĘTE: blok iOS (brak firebase-admin — sprawdza test_fcm_apns.py na serwerze)")
most = powiaty.wiadomosc_most(next(iter(powiaty.powiaty())), {**wyslane[0], "level": "high"})
ok(most.get("tresc") == '{"v":1}' and most.get("headline") == "H", "most województwo → powiat niesie pole i nagłówek")

# ── 4. kopie szablonów ────────────────────────────────────────────────────────
print("\n4. Kopie push-teksty.json")
kopie = [p for p in ROOT.rglob("push-teksty.json")
         if p != ZRODLO and not {"node_modules", ".git", "build", "worktrees"} & set(p.relative_to(ROOT).parts)]
# Zgłoszenie sesji iOS 30.12: kopie w katalogach ignorowanych przez gita (android-app/www, assets/public, ios-app/www)
# to artefakty budowania — odtwarza je każdy build (przygotuj_www_android.ps1 + cap copy, przygotuj.mjs). Stara kopia
# po dawnym lokalnym buildzie nie jest błędem kodu, więc tylko ostrzegamy; kopie śledzone przez gita (np. zasób
# rozszerzenia iOS na gałęzi iOS) muszą być identyczne.
def ignorowany(p):
    return subprocess.run(["git", "check-ignore", "-q", str(p)], cwd=ROOT).returncode == 0
for p in kopie:
    rowna = p.read_bytes() == ZRODLO.read_bytes()
    if ignorowany(p):
        if not rowna:
            print(f"  uwaga: {p.relative_to(ROOT)} różni się od źródła — artefakt budowania, odtworzy go najbliższy build")
    else:
        ok(rowna, f"{p.relative_to(ROOT)} = źródło")
print(f"  (kopii w drzewie: {len(kopie)}, w tym artefaktów budowania: {sum(map(ignorowany, kopie))})")

# ── 5. wzorce dla telefonów ───────────────────────────────────────────────────
print("\n5. Wzorce dla telefonów")
# Przypadki, w których telefon MA odmówić i pokazać polski `headline` (null = odmowa).
ODMOWY = [("zepsuty JSON", "{v:1"), ("nieznana wersja", '{"v":2,"n":"media"}'),
          ("nieznany rodzaj", '{"v":1,"n":"nowy_rodzaj"}'), ("nieznane ponowienie", '{"v":1,"p":"nowe","n":"media"}'),
          ("brak pola w szablonie", '{"v":1,"n":"rcb_spozniony","godz":"21:11"}'),
          ("RCB bez miejsca", '{"v":1,"n":"rcb"}'), ("pusty obiekt", "{}"), ("tablica", "[1]"), ("pusto", ""),
          ("zapas: obwód spoza listy", '{"v":1,"n":"zapas_obiekt","o":"missile","r":"obwod","obw":"Київська","woj":"lubelskie","przy":"1"}')]
wzorce = {"_opis": "Generowane przez scripts/test_push_tresc.py --zapisz-wzorce. Dane z pushu → nagłówek "
                   "PL/EN/UK; `odmowa`: telefon ma pokazać polski headline.",
          "zlozone": WZORCE, "odmowa": [{"opis": o, "tresc": t} for o, t in ODMOWY]}
for o, t in ODMOWY:
    try:
        push_tresc.zloz(json.loads(t), "en")
        ok(False, f"odmowa „{o}”: Python złożył zdanie")
    except Exception:
        pass
PLIK = ROOT / "scripts" / "push_tresc_wzorce.json"
nowe = json.dumps(wzorce, ensure_ascii=False, indent=1) + "\n"
if "--zapisz-wzorce" in sys.argv:
    PLIK.write_text(nowe, encoding="utf-8", newline="\n")
    print(f"  zapisano {PLIK.name}: {len(WZORCE)} złożonych, {len(ODMOWY)} odmów")
ok(PLIK.exists() and json.loads(PLIK.read_text(encoding="utf-8")) == wzorce,
   f"{PLIK.name} aktualny ({len(WZORCE)} wzorców) — po zmianie szablonów uruchom z --zapisz-wzorce")

print()
# 28.12.2026: powody województwa od najmocniejszego, bez sygnałów za +0 pkt (zgłoszenie usera:
# w pushu pierwszy był „dron ok. 200 km od granicy”, a meldunki, które dały poziom, dalej).
async def powody_woj():
    zlapane = {}

    async def fcm(voiv, level, score, reasons, **kw):
        zlapane["reasons"] = reasons
        return True

    async def nic(*a, **k):
        return 0

    stare = (notify.send_fcm, notify.send_webpush, notify.send_ntfy, notify.send_telegram)
    notify.send_fcm, notify.send_webpush, notify.send_ntfy, notify.send_telegram = fcm, nic, nic, nic
    try:
        await notify._deliver_level("lubelskie", "high", 4.5, [
            sygn(id=1, title="Dron ok. 200 km od granicy", counted_points=0.0, ts="2026-12-28T10:00:00+00:00"),
            sygn(id=2, title="Dron 30 km od granicy", counted_points=1.0, ts="2026-12-28T10:05:00+00:00"),
            sygn(id=3, title="Dron 8 km od granicy", counted_points=2.5, ts="2026-12-28T10:10:00+00:00",
                 details={"type": "uav", "dist_km": 8})])
        return zlapane.get("reasons") or ""
    finally:
        notify.send_fcm, notify.send_webpush, notify.send_ntfy, notify.send_telegram = stare


pw = asyncio.run(powody_woj())
linie = [l for l in pw.split("\n") if l.startswith("•")]
ok(len(linie) == 2 and "8 km" in linie[0] and "30 km" in linie[1],
   f"powody województwa od najmocniejszego (+2,5 przed +1,0): {linie}")
ok("200 km" not in pw, "sygnał za +0 pkt nie zajmuje linii w powiadomieniu")

if bledy:
    print(f"BŁĘDY ({len(bledy)}):")
    for b in bledy:
        print(" -", b)
    sys.exit(1)
print("OK: push z danymi — szablony kompletne, polski = serwer, zapas zawsze obecny.")
