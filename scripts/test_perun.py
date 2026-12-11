# -*- coding: utf-8 -*-
"""PERUN w trybie cienia (05.12.2026).

Źródło od jednej osoby, więc sprawdzamy przede wszystkim, czego NIE robi:
1. bez pełnej konfiguracji (włącznik, adres https, klucz) się nie uruchamia;
2. obiekty spoza zakresów i złych typów są odrzucane, napisy przycinane,
   ślad skracany, duplikaty i nadmiar obiektów odrzucane;
3. odpowiedź za duża, przekierowanie i błąd HTTP nie przechodzą; 429 = dłuższa przerwa;
4. klucz idzie tylko w nagłówku i nie trafia do statusu;
5. porównanie z NEPTUN-em: zgodne, tylko w PERUN-ie, wyprzedzenie — zapisane
   w dzienniku obserwacji;
6. moduł nie tworzy sygnałów, punktów ani powiadomień.

Uruchomienie: py scripts/test_perun.py
"""
import asyncio
import json
import sys
import tempfile
import warnings
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
sys.stdout.reconfigure(encoding="utf-8")
warnings.filterwarnings("ignore")

from app import config  # noqa: E402

tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
config.DATA_DIR = Path(tmp.name)

import httpx  # noqa: E402
from app import stealth  # noqa: E402
from app.collectors import neptun, perun  # noqa: E402

stealth.DB_PATH = Path(tmp.name) / "obserwacje.db"
stealth._conn = None

bledy = []


def sprawdz(warunek, opis):
    print(("  OK   " if warunek else "  BŁĄD ") + opis)
    if not warunek:
        bledy.append(opis)


KLUCZ = "TESTOWY-klucz-123"
DOBRY = {"id": "p1", "typ": "shahed", "lat": 51.2, "lon": 24.7, "kurs": 255, "predkosc_kmh": 180,
         "ile": 2, "obwod": "Wołyński", "miejscowosc": "Kowel", "pewnosc": "średnia",
         "slad": [{"lat": 51.3, "lon": 25.0, "t": "2026-12-05T10:00:00Z"}], "zrodla": ["kanał A", "kanał B"]}


def ustaw(enabled=True, url="https://perun.example/api/partner/v1/drony", key=KLUCZ):
    config.PERUN_ENABLED, config.PERUN_URL, config.PERUN_API_KEY = enabled, url, key


print("1. Konfiguracja")
ustaw(enabled=False); sprawdz(not perun.configured(), "wyłączony włącznik → nie startuje")
ustaw(key=""); sprawdz(not perun.configured(), "bez klucza → nie startuje")
ustaw(url="http://perun.example/x"); sprawdz(not perun.configured(), "adres bez https → nie startuje")
ustaw(url=""); sprawdz(not perun.configured(), "bez adresu → nie startuje")
ustaw(); sprawdz(perun.configured(), "pełna konfiguracja → startuje")
main_src = (ROOT / "backend/app/main.py").read_text(encoding="utf-8")
sprawdz('**({"perun": perun.run} if perun.configured() else {})' in main_src,
        "zadanie rejestrowane tylko przy pełnej konfiguracji")

print("2. Walidacja obiektów")
o = perun.normalize(DOBRY)
sprawdz(o and o["id"] == "p1" and o["typ"] == "shahed" and o["zrodla_n"] == 2, "poprawny obiekt przechodzi")
for nazwa, zmiana in [("szerokość poza zakresem", {"lat": 70}), ("długość jako tekst", {"lon": "24.7"}),
                      ("brak id", {"id": None}), ("id-słownik", {"id": {"x": 1}}),
                      ("szerokość NaN", {"lat": float("nan")}), ("szerokość jako bool", {"lat": True})]:
    sprawdz(perun.normalize({**DOBRY, **zmiana}) is None, f"odrzucony: {nazwa}")
dlugi = perun.normalize({**DOBRY, "miejscowosc": "x" * 5000, "typ": "<script>" * 50})
sprawdz(len(dlugi["miejscowosc"]) <= 80 and len(dlugi["typ"]) <= 40, "długie napisy przycięte")
slad = perun.normalize({**DOBRY, "slad": [{"lat": 50 + i / 100, "lon": 25} for i in range(50)]})
sprawdz(len(slad["slad"]) == 10, f"ślad skrócony do 10 ({len(slad['slad'])})")
sprawdz(perun.normalize({**DOBRY, "kurs": 999})["kurs"] is None, "kurs poza zakresem → brak kursu")
# pola z 11.12.2026: pozycja / miejsce / cel
nowe = perun.normalize({**DOBRY, "pozycja": "miejsce",
                        "miejsce": {"lat": 51.6251, "lon": 24.9628, "t": 1797017160000, "nazwa": "Камінь-Каширський"},
                        "cel": {"lat": 51.4366, "lon": 24.4396, "t": 1797017160000, "nazwa": "Стара Вижівка"}})
sprawdz(nowe["pozycja"] == "miejsce" and nowe["miejsce"]["nazwa"] == "Камінь-Каширський"
        and nowe["cel"]["lat"] == 51.4366, "pozycja „miejsce” z miejscem i celem")
sprawdz(perun.normalize(DOBRY)["pozycja"] is None and perun.normalize(DOBRY)["miejsce"] is None,
        "stare API bez nowych pól → None")
zle = perun.normalize({**DOBRY, "pozycja": "<b>x</b>", "miejsce": {"lat": 99, "lon": 24}, "cel": "Ковель"})
sprawdz(zle and zle["pozycja"] is None and zle["miejsce"] is None and zle["cel"] is None,
        "nieznana pozycja, miejsce poza zakresem, cel-napis → odrzucone pola, obiekt zostaje")
sprawdz(len(perun.normalize({**DOBRY, "cel": {"lat": 50, "lon": 25, "nazwa": "x" * 5000}})["cel"]["nazwa"]) <= 80,
        "długa nazwa celu przycięta")
czas = perun.normalize({**DOBRY, "pozycja": "miejsce",
                        "miejsce": {"lat": 50.85, "lon": 24.32, "t": 1797017886000, "t0": 1797017836000, "nazwa": "Володимир"},
                        "cel": {"lat": 51.2, "lon": 24.7, "t": "1797017886000", "nazwa": "Ковель"}})
sprawdz(czas["miejsce"]["t"] == 1797017886000 and czas["miejsce"]["t0"] == 1797017836000,
        "miejsce.t i t0 jako liczby (ms UTC)")
sprawdz(czas["miejsce"]["t"] - czas["miejsce"]["t0"] == 50000, "t − t0 = koszt wstrzymania (50 s)")
sprawdz(czas["cel"]["t"] == 1797017886000 and czas["cel"]["t0"] is None, "napis z cyfr też przyjęty; brak t0 → None")
zly_czas = perun.normalize({**DOBRY, "miejsce": {"lat": 50, "lon": 25, "t": "jutro", "t0": 12}})
sprawdz(zly_czas["miejsce"]["t"] is None and zly_czas["miejsce"]["t0"] is None, "czas nie-liczbowy albo spoza zakresu → None")
objs, odrz = perun.parse(json.dumps({"drony": [DOBRY, DOBRY, {**DOBRY, "id": "p2", "lat": 99}, "śmieć"]}).encode())
sprawdz(len(objs) == 1 and odrz == 3, f"duplikat, zły obiekt i śmieć odrzucone ({len(objs)}/{odrz})")
for nazwa, raw in [("nie JSON", b"<html>"), ("nieznany format", b'{"x": 1}'),
                   ("za dużo obiektów", json.dumps([DOBRY] * (perun.MAX_OBJECTS + 1)).encode())]:
    try:
        perun.parse(raw); ok = False
    except perun.PerunError:
        ok = True
    sprawdz(ok, f"odrzucona cała odpowiedź: {nazwa}")

print("3. Pobieranie")
widziane = {}


def serwer(tryb):
    def handler(request: httpx.Request):
        widziane["naglowek"] = request.headers.get("x-api-key")
        widziane["url"] = str(request.url)
        if tryb == "ok":
            return httpx.Response(200, json=[DOBRY])
        if tryb == "duzy":
            return httpx.Response(200, content=b"[" + b" " * (config.PERUN_MAX_BYTES + 10) + b"]")
        if tryb == "redirect":
            return httpx.Response(302, headers={"location": "https://inny.example/"})
        if tryb == "429":
            return httpx.Response(429)
        return httpx.Response(500, text=f"błąd {KLUCZ}")
    return handler


async def tick(tryb):
    async with httpx.AsyncClient(transport=httpx.MockTransport(serwer(tryb)), follow_redirects=False) as c:
        return await perun._tick(c)


neptun.tracks.clear()
perun.status.update(fail_streak=0, http=None)
czekaj = asyncio.run(tick("ok"))
sprawdz(perun.status["ok"] and perun.status["objects"] == 1 and czekaj == config.PERUN_INTERVAL,
        "poprawna odpowiedź przyjęta, następny obieg za PERUN_INTERVAL")
sprawdz(widziane["naglowek"] == KLUCZ and KLUCZ not in widziane["url"], "klucz tylko w nagłówku, nie w adresie")
for tryb, opis in [("duzy", "odpowiedź ponad limit"), ("redirect", "przekierowanie"), ("500", "błąd serwera")]:
    asyncio.run(tick(tryb))
    sprawdz(not perun.status["ok"], f"nie przechodzi: {opis} ({perun.status['error']})")
sprawdz(KLUCZ not in json.dumps(perun.status, ensure_ascii=False), "klucz nie trafia do statusu")
perun.status["error"] = None
sprawdz(KLUCZ not in perun._scrub(f"x {KLUCZ} y"), "klucz wycinany z komunikatów błędów")
sprawdz(asyncio.run(tick("429")) == 60.0, "429 → przerwa 60 s")

print("4. Porównanie z NEPTUN-em i dziennik")
perun._first_seen.clear(); perun._pending.clear(); perun._last_minute = ""
neptun.tracks.clear()
neptun.tracks["trk_a"] = {"id": "trk_a", "lat": 51.21, "lon": 24.72, "type": "uav"}
t0 = 1_800_000_000.0
pod = perun.compare([perun.normalize(DOBRY), perun.normalize({**DOBRY, "id": "p9", "lat": 50.0, "lon": 30.5})], now=t0)
sprawdz(pod["zgodne"] == 1 and pod["tylko_perun"] == 1, f"zgodne 1, tylko w PERUN-ie 1 ({pod['zgodne']}/{pod['tylko_perun']})")
sprawdz("p9" in perun._pending and "p1" not in perun._pending, "obiekt bez NEPTUN-a czeka na porównanie wyprzedzenia")
neptun.tracks["trk_b"] = {"id": "trk_b", "lat": 50.05, "lon": 30.55, "type": "uav"}
perun.compare([perun.normalize({**DOBRY, "id": "p9", "lat": 50.0, "lon": 30.5})], now=t0 + 240)
wyp = stealth.query("perun_wyprzedzenie", 10 ** 7)
sprawdz(len(wyp) == 1 and wyp[0]["sekund"] == 240, f"wyprzedzenie zapisane: {wyp[0]['sekund'] if wyp else None} s")
sprawdz(len(stealth.query("perun_obiekt", 10 ** 7)) == 2, "pierwsze pojawienia obiektów zapisane")
sprawdz(len(stealth.query("perun_minuta", 10 ** 7)) >= 1, "podsumowanie minutowe zapisane")
blisko = pod["blisko_pl"]
sprawdz(any(b["id"] == "p1" for b in blisko) and not any(b["id"] == "p9" for b in blisko),
        "obiekty do 150 km od Polski wyróżnione (Kowel tak, Kijów nie)")
perun.compare([], now=t0 + 240 + perun.PENDING_MAX_S + 60)
sprawdz(not perun._pending, "oczekujące wygasają po 45 min")

print("4a. Obiekty przejęte z NEPTUN-a (kształt prawdziwej odpowiedzi z 05.12.2026)")
odp = {"wersja": 1, "czas": 1796471614000, "zrodlo_ok": True, "drony": [
    {"id": "trk_00422134", "typ": "shahed", "typ_opis": "Dron uderzeniowy", "lat": 50.87, "lon": 30.24,
     "kurs": 326, "predkosc_kmh": 180, "ile": 1, "miejscowosc": "X", "miejscowosc_ua": "Х", "obwod": "Kijowski",
     "pewnosc": "medium", "zrodla": ["PERUN", "NEPTUN"], "aktualizacja": 1796471614000,
     "slad": [{"lat": 50.8, "lon": 30.3}]},
    {"id": "perun-4e2dd8a0c7", "typ": "shahed", "lat": 50.20, "lon": 36.10, "ile": 1, "zrodla": ["PERUN"]}]}
objs, odrz = perun.parse(json.dumps(odp).encode())
sprawdz(len(objs) == 2 and odrz == 0, f"prawdziwy format przyjęty ({len(objs)}/{odrz})")
sprawdz(objs[0]["z_neptuna"] is True and objs[1]["z_neptuna"] is False, "rozpoznaje obiekt przejęty z NEPTUN-a")
perun._first_seen.clear(); perun._pending.clear(); perun._last_minute = ""
neptun.tracks.clear()
pod = perun.compare(objs, now=t0 + 10_000)
sprawdz(pod["wlasne"] == 1, f"podsumowanie liczy własne obiekty PERUN-a osobno ({pod['wlasne']})")
sprawdz("trk_00422134" not in perun._pending and "perun-4e2dd8a0c7" in perun._pending,
        "wyprzedzenie liczone tylko dla obiektów z własnych źródeł PERUN-a")

print("5. Moduł nie wpływa na alarmy")
src = (ROOT / "backend/app/collectors/perun.py").read_text(encoding="utf-8")
for zakazane in ("from .. import db", "db.add", "insert_signal", "fusion", "notify", "add_signal", "eval(", "exec("):
    sprawdz(zakazane not in src, f"brak odwołania: {zakazane}")

print()
if bledy:
    print("BŁĘDY:", len(bledy))
    for b in bledy:
        print(" -", b)
    sys.exit(1)
print("OK: PERUN — tylko dziennik cienia, walidacja wejścia, klucz poza logiem.")
