# -*- coding: utf-8 -*-
"""Poprawki z audytu bezpieczeństwa 26.12.2026.

1. Czytniki t.me/s/ (telegram_lt, telegram_pszsu, świadek, zapas obiektów, zapas alarmów)
   pobierają przez app/pobieranie.py: bez przekierowań, limit rozmiaru W TRAKCIE pobierania.
2. PL-CAP: zbiór widzianych identyfikatorów nie rośnie bez końca.
3. PL-CAP: identyfikator musi zaczynać się od litery albo cyfry („..” odpada).
4. Aplikacja podglądowa / debug: odbiornik TEST_ALARM tylko z uprawnieniem DUMP (adb),
   żeby inna aplikacja na telefonie nie mogła odpalić alarmu z syreną. Wydanie go nie ma.

Uruchomienie: py scripts/test_audyt_2612.py
"""
import asyncio
import re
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
config.DB_PATH = Path(tmp.name) / "straznik.db"
config.PLCAP_DETAIL_PAUSE = 0

import httpx  # noqa: E402
from app import db, pobieranie, stealth  # noqa: E402
from app.collectors import plcap  # noqa: E402

db.init()
stealth.DB_PATH = Path(tmp.name) / "obserwacje.db"
stealth._conn = None

bledy = []


def sprawdz(warunek, opis):
    print(("  OK   " if warunek else "  BŁĄD ") + opis)
    if not warunek:
        bledy.append(opis)


print("1. Wspólne pobieranie stron t.me/s/")


class Strumien(httpx.AsyncByteStream):
    """Odpowiedź w kawałkach po 64 KB; liczy, ile przeczytano."""
    def __init__(self, kawalkow):
        self.kawalkow, self.wydane = kawalkow, 0

    async def __aiter__(self):
        for _ in range(self.kawalkow):
            self.wydane += 1
            yield b"x" * 65536


strumienie = {}


def serwer(req: httpx.Request) -> httpx.Response:
    if req.url.path == "/s/przekierowanie":
        return httpx.Response(302, headers={"location": "https://obcy.example/duzo"})
    if req.url.path == "/s/blad":
        return httpx.Response(404, text="nie ma")
    if req.url.path == "/s/ogromna":
        strumienie["ogromna"] = Strumien(10_000)      # 640 MB, gdyby czytać do końca
        return httpx.Response(200, stream=strumienie["ogromna"])
    return httpx.Response(200, text='<div class="tgme_widget_message">wpis ąę</div>')


async def pobierz(sciezka, **kw):
    async with httpx.AsyncClient(transport=httpx.MockTransport(serwer), follow_redirects=False) as c:
        return await pobieranie.strona(c, "https://t.me" + sciezka, **kw)


sprawdz("tgme_widget_message" in asyncio.run(pobierz("/s/kanal")) and "ąę" in asyncio.run(pobierz("/s/kanal")),
        "zwykła strona: tekst w UTF-8")
for sciezka, opis in (("/s/przekierowanie", "przekierowanie na obcy serwer"), ("/s/blad", "HTTP 404")):
    try:
        asyncio.run(pobierz(sciezka))
        sprawdz(False, f"{opis} = błąd źródła")
    except ValueError as e:
        sprawdz(True, f"{opis} = błąd źródła ({e})")
try:
    asyncio.run(pobierz("/s/ogromna", max_bajtow=200_000))
    sprawdz(False, "ogromna strona przerwana")
except pobieranie.ZaDuzaStrona:
    sprawdz(strumienie["ogromna"].wydane <= 5,
            f"ogromna strona przerwana w trakcie (przeczytane {strumienie['ogromna'].wydane} z 10000 kawałków)")

# Każdy czytnik t.me idzie przez wspólną funkcję i klienta bez przekierowań.
pliki = {"collectors/telegram_lt.py": "config.LT_TELEGRAM_URL", "collectors/telegram_pszsu.py": "config.PSZSU_URL",
         "swiadek.py": "https://t.me/s/{kanal}", "zapas_obiekty.py": "https://t.me/s/{kanal}",
         "zapas_alarmy.py": "adres"}
for p, adres in pliki.items():
    src = (ROOT / "backend" / "app" / p).read_text(encoding="utf-8")
    sprawdz("follow_redirects=True" not in src and "pobieranie.strona(client, " in src and adres in src,
            f"{p}: pobiera przez pobieranie.strona, bez follow_redirects=True")
    sprawdz(not re.search(r"client\.get\([^)]*t\.me", src) and not re.search(r"\.get\(config\.(LT_TELEGRAM|PSZSU)_URL", src),
            f"{p}: żadnego bezpośredniego client.get na t.me")
sprawdz("max_bajtow=STRONA_MAX" in (ROOT / "backend/app/zapas_obiekty.py").read_text(encoding="utf-8")
        and "len(r.content) > STRONA_MAX" not in (ROOT / "backend/app/zapas_obiekty.py").read_text(encoding="utf-8"),
        "zapas obiektów: limit w trakcie pobierania, nie po r.content")

print("2–3. PL-CAP: identyfikatory i pamięć")
for zly in ("..", ".", ".ukryty", "-x", ":x", "a/b", "", "x" * 121):
    sprawdz(not plcap.ID_RE.match(zly), f"zły identyfikator odrzucony: {zly[:12]!r}")
for dobry in ("PL-CAP-GM-1419112-20261209T091613-4162EBFD", "PL-CAP-A-1", "a", "9.x:y_z-1"):
    sprawdz(bool(plcap.ID_RE.match(dobry)), f"prawdziwy identyfikator przechodzi: {dobry[:24]}")


def wpis(ident):
    return {"capIdentifier": ident, "capMsgType": "Alert", "capStatus": "Exercise",
            "sentAt": "2026-12-26T09:00:00.000Z", "capReferences": None, "state": "Published", "commandIds": []}


okno = [wpis("PL-CAP-B-1"), wpis("PL-CAP-B-2")]


def feed(req: httpx.Request) -> httpx.Response:
    if req.url.path.endswith("/iot/feed"):
        return httpx.Response(200, json={"environment": "production", "eventWindow": okno})
    return httpx.Response(200, json={"identifier": req.url.path.rsplit("/", 1)[-1], "capStatus": "Exercise",
                                     "msgType": "Alert", "headline": "ALARM TESTOWY"})


async def obieg():
    async with httpx.AsyncClient(transport=httpx.MockTransport(feed), follow_redirects=False) as c:
        return await plcap.tick(c)


plcap._seen.clear()
plcap._seeded = True
plcap._seen.update(f"PL-CAP-STARY-{i}" for i in range(plcap.MAX_SEEN + 300))
plcap._etag = None
asyncio.run(obieg())
sprawdz(plcap.status["ok"] and plcap._seen == {"PL-CAP-B-1", "PL-CAP-B-2"},
        f"po przekroczeniu {plcap.MAX_SEEN} zostają tylko identyfikatory z bieżącego okna ({len(plcap._seen)})")
zapisane = {o["key"] for o in stealth.query("plcap_alert", 60)}
sprawdz(zapisane == {"PL-CAP-B-1", "PL-CAP-B-2"}, "nowe z okna zapisane w dzienniku")
plcap._seen.clear()
plcap._etag = None
asyncio.run(obieg())
sprawdz({o["key"] for o in stealth.query("plcap_alert", 60)} == zapisane
        and len(stealth.query("plcap_alert", 60)) == 2,
        "gdy identyfikator wypadł z pamięci i wrócił, dziennik nie ma go drugi raz")
plcap._seen.update(f"X-{i}" for i in range(10))
plcap._etag = None
asyncio.run(obieg())
sprawdz({"X-1", "X-9"} <= plcap._seen, "poniżej progu nic nie jest przycinane")

print("4. Odbiornik testowy aplikacji debug / podglądowej")
debug = (ROOT / "android-app/android/app/src/debug/AndroidManifest.xml").read_text(encoding="utf-8")
odbiornik = re.search(r"<receiver\b[^>]*\.TestReceiver[^>]*>", debug, re.S)
sprawdz(bool(odbiornik) and 'android:permission="android.permission.DUMP"' in odbiornik.group(0),
        "TestReceiver wymaga uprawnienia DUMP (ma je tylko adb shell i system)")
glowny = (ROOT / "android-app/android/app/src/main/AndroidManifest.xml").read_text(encoding="utf-8")
sprawdz("TestReceiver" not in glowny and "TEST_ALARM" not in glowny,
        "główny manifest (wydanie) nie ma odbiornika testowego")
eksport = [m.group(0) for m in re.finditer(r"<receiver\b[^>]*>", glowny, re.S)
           if 'android:exported="true"' in m.group(0) and "android:permission=" not in m.group(0)]
sprawdz(not eksport, f"w wydaniu żaden odbiornik nie jest eksportowany bez uprawnienia ({len(eksport)})")

if bledy:
    print(f"\nBŁĘDY: {len(bledy)}")
    sys.exit(1)
print("\nOK - poprawki z audytu 26.12.2026")
