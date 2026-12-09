# -*- coding: utf-8 -*-
"""PL-CAP / ALARM.SOIA w trybie cienia (09.12.2026).

Sprawdzamy przede wszystkim, czego kolektor NIE robi, i że oszczędza serwer KG PSP:
1. pierwszy obieg zapisuje okno feedu jako bootstrap (bez liczenia opóźnienia);
2. drugi obieg pyta z If-None-Match; 304 = nic nie pobiera i nic nie zapisuje;
3. nowy komunikat: szczegóły pobrane raz, czasy źródła i naszego odbioru, opóźnienie,
   kody TERYT i województwa, kontekst RSO;
4. „ALARM TESTOWY”, Exercise i Test są oznaczone jako testowe; Actual bez dopisku — prawdziwy;
5. zły identyfikator (wstrzyknięcie ścieżki), za duża odpowiedź, przekierowanie, 429;
6. po restarcie nie zapisuje drugi raz tego, co już jest w dzienniku;
7. nie powstaje ani jeden sygnał, punkt czy powiadomienie.

Uruchomienie: py scripts/test_plcap.py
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
config.DB_PATH = Path(tmp.name) / "straznik.db"
config.PLCAP_DETAIL_PAUSE = 0

import httpx  # noqa: E402
from app import db, stealth  # noqa: E402
from app.collectors import plcap  # noqa: E402

db.init()
stealth.DB_PATH = Path(tmp.name) / "obserwacje.db"
stealth._conn = None

bledy = []


def sprawdz(warunek, opis):
    print(("  OK   " if warunek else "  BŁĄD ") + opis)
    if not warunek:
        bledy.append(opis)


def wpis(ident, typ="Alert", status="Exercise", sent="2026-12-09T11:47:40.081Z"):
    return {"capIdentifier": ident, "capMsgType": typ, "capStatus": status, "sentAt": sent,
            "capReferences": None, "state": "Published", "commandIds": []}


def szczegoly(ident, status="Exercise", headline="ALARM TESTOWY - system w fazie testów! ĆWICZENIE — Zagrożenie z powietrza"):
    return {"identifier": ident, "capStatus": status, "msgType": "Alert", "state": "Published",
            "sentAt": "2026-12-09T11:47:40.081Z", "publishedAt": "2026-12-09T11:47:40.294Z",
            "effectiveAt": "2026-12-09T11:45:55.000Z", "priority": "P1", "eventCode": "SECURITY-AIR",
            "event": "Zagrożenie z powietrza", "severity": "Extreme", "urgency": "Immediate",
            "senderName": "KOMENDA POWIATOWA PSP W RADZYNIU PODLASKIM", "areaDesc": "gmina Wohyń, woj. lubelskie",
            "geocodes": [{"value": "0615082", "valueName": "PL-TERYT:TERC-GMI"},
                         {"value": "../../x", "valueName": "zły"}],
            "headline": headline, "shortMessage": "Uwaga! " + "x" * 2000,
            "polygon": "51.6,22.7 " * 5000}


class Serwer:
    def __init__(self):
        self.okno = [wpis("PL-CAP-A-1"), wpis("PL-CAP-A-2")]
        self.det = {"PL-CAP-A-1": szczegoly("PL-CAP-A-1"), "PL-CAP-A-2": szczegoly("PL-CAP-A-2")}
        self.etag = '"e1"'
        self.zapytania = []
        self.tryb = None

    def __call__(self, req: httpx.Request) -> httpx.Response:
        self.zapytania.append((req.url.path, req.headers.get("if-none-match")))
        if self.tryb == "429":
            return httpx.Response(429, headers={"retry-after": "120"})
        if self.tryb == "redirect":
            return httpx.Response(302, headers={"location": "https://gdzies.example/"})
        if req.url.path.endswith("/iot/feed"):
            if self.tryb == "duzy":
                return httpx.Response(200, content=b"{" + b" " * 600_000 + b"}")
            if req.headers.get("if-none-match") == self.etag:
                return httpx.Response(304)
            return httpx.Response(200, headers={"etag": self.etag},
                                  json={"environment": "production", "eventWindow": self.okno})
        ident = req.url.path.rsplit("/", 1)[-1]
        if ident in self.det:
            return httpx.Response(200, json=self.det[ident])
        return httpx.Response(404)


srv = Serwer()


async def obieg():
    async with httpx.AsyncClient(transport=httpx.MockTransport(srv), follow_redirects=False) as c:
        return await plcap.tick(c)


print("1. Konfiguracja")
sprawdz(plcap.configured(), "domyślnie włączony, adresy https")
stare = config.PLCAP_FEED_URL
config.PLCAP_FEED_URL = "http://alarm.soia.info/api/v1/iot/feed"
sprawdz(not plcap.configured(), "adres bez https → nie startuje")
config.PLCAP_FEED_URL = stare

sygnaly_przed = len(db.signals_since(10_000))

print("2. Pierwszy obieg — bootstrap")
asyncio.run(obieg())
zap = stealth.query("plcap_alert", 60)
sprawdz(len(zap) == 2, f"zapisane oba komunikaty z okna ({len(zap)})")
a1 = next((z for z in zap if z["key"] == "PL-CAP-A-1"), {})
sprawdz(a1.get("bootstrap") is True and "opoznienie_od_wyslania_s" not in a1,
        "bootstrap bez opóźnienia")
sprawdz(a1.get("published_at") == "2026-12-09T11:47:40.294+00:00" and a1.get("priority") == "P1"
        and a1.get("event_code") == "SECURITY-AIR", "czasy źródła, priorytet i kod zdarzenia")
sprawdz([g["teryt"] for g in a1.get("geocodes", [])] == ["0615082"] and a1.get("woj") == ["06"],
        "TERYT zwalidowany (zły kod odrzucony), województwo 06")
sprawdz(len(a1.get("short", "")) <= 400 and "polygon" not in json.dumps(a1),
        "treść przycięta, wielokąt obszaru pominięty")
sprawdz(a1.get("testowy") is True, "ALARM TESTOWY / Exercise oznaczony jako testowy")
sprawdz(plcap.status["environment"] == "production" and plcap.status["ok"], "status zdrowia")

print("3. Drugi obieg — warunkowo, bez pobierania")
srv.zapytania.clear()
asyncio.run(obieg())
sprawdz(srv.zapytania == [("/api/v1/iot/feed", '"e1"')], f"tylko feed z If-None-Match ({srv.zapytania})")
sprawdz(plcap.status["not_modified"] == 1 and len(stealth.query("plcap_alert", 60)) == 2,
        "304 → nic nowego")

print("4. Nowy prawdziwy komunikat")
srv.okno.append(wpis("PL-CAP-B-9", status="Actual"))
srv.det["PL-CAP-B-9"] = szczegoly("PL-CAP-B-9", status="Actual",
                                  headline="UWAGA! Zagrożenie z powietrza — powiat chełmski")
srv.etag = '"e2"'
srv.zapytania.clear()
db.add_signal("rcb", "rso_alert", "lubelskie", 1.5, "Alert RCB", {"rso_id": "23585305"}, "rso:23585305:l")
asyncio.run(obieg())
b9 = next((z for z in stealth.query("plcap_alert", 60) if z["key"] == "PL-CAP-B-9"), {})
sprawdz(sum(1 for p, _ in srv.zapytania if p.endswith("PL-CAP-B-9")) == 1
        and not any(p.endswith("PL-CAP-A-1") for p, _ in srv.zapytania),
        "szczegóły tylko dla nowego identyfikatora")
sprawdz(b9.get("bootstrap") is False and isinstance(b9.get("opoznienie_od_publikacji_s"), float),
        f"opóźnienie od publikacji policzone ({b9.get('opoznienie_od_publikacji_s')})")
sprawdz(b9.get("testowy") is False and plcap.status["actual_real_total"] == 1,
        "Actual bez dopisku = prawdziwy komunikat")
sprawdz(any(r.get("rso_id") == "23585305" for r in b9.get("rso_ostatnia_godzina", [])),
        "kontekst RSO z ostatniej godziny")
for status, headline, opis in (("Test", "Komunikat", "status Test"),
                               ("Actual", "ALARM TESTOWY - system w fazie testów! x", "Actual z dopiskiem testów")):
    sprawdz(plcap.is_test({"cap_status": status, "headline": headline}), f"{opis} → testowy")

print("5. Złe dane i błędy")
srv.okno.append(wpis("../../api/public/devices/x"))
srv.okno.append({"capIdentifier": 12345})
srv.etag = '"e3"'
srv.zapytania.clear()
odrzucone = plcap.status["rejected"]
asyncio.run(obieg())
sprawdz(plcap.status["rejected"] - odrzucone == 2 and not any("devices" in p for p, _ in srv.zapytania),
        "identyfikator ze ścieżką i zły typ odrzucone, bez zapytania")
srv.tryb = "duzy"
plcap._etag = None
czekaj = asyncio.run(obieg())
sprawdz(not plcap.status["ok"] and "za duża" in (plcap.status["error"] or ""), "za duża odpowiedź odrzucona")
srv.tryb = "redirect"
asyncio.run(obieg())
sprawdz(not plcap.status["ok"] and plcap.status["http"] == 302, "przekierowanie nie jest śledzone")
srv.tryb = "429"
czekaj = asyncio.run(obieg())
sprawdz(czekaj >= 120, f"429 + Retry-After 120 → przerwa ≥ 120 s ({czekaj})")
srv.tryb = None
asyncio.run(obieg())
sprawdz(plcap.status["ok"] and plcap.status["fail_streak"] == 0, "powrót po błędach")

print("6. Restart — bez ponownego zapisu")
plcap._seen.clear()
plcap._seeded = False
plcap._etag = None
srv.zapytania.clear()
przed = len(stealth.query("plcap_alert", 60))
asyncio.run(obieg())
sprawdz(len(stealth.query("plcap_alert", 60)) == przed
        and not any("/public/alerts/" in p for p, _ in srv.zapytania),
        "znane identyfikatory z dziennika nie są pobierane ani zapisywane drugi raz")

print("7. Retencja 30 dni")
sprawdz(stealth.RETENTION_DAYS.get("plcap_alert") == 30, "dziennik plcap_alert kasowany po 30 dniach")
from datetime import datetime, timedelta, timezone  # noqa: E402
stary = (datetime.now(timezone.utc) - timedelta(days=31)).isoformat().replace("+00:00", "Z")
srv.okno.append(wpis("PL-CAP-STARY-1", sent=stary))
srv.det["PL-CAP-STARY-1"] = szczegoly("PL-CAP-STARY-1")
srv.etag = '"e9"'
srv.zapytania.clear()
asyncio.run(obieg())
sprawdz(not any(z["key"] == "PL-CAP-STARY-1" for z in stealth.query("plcap_alert", 60))
        and not any(p.endswith("PL-CAP-STARY-1") for p, _ in srv.zapytania),
        "komunikat wysłany ponad 30 dni temu nie jest pobierany ani zapisywany")

print("8. Żadnych sygnałów ani punktów")
po = db.signals_since(10_000)
sprawdz(len(po) == sygnaly_przed + 1 and all(s.get("source") != "plcap" for s in po),
        "jedyny nowy sygnał to wstawiony przez test alert RSO")
zrodlo = (ROOT / "backend/app/collectors/plcap.py").read_text(encoding="utf-8")
for zakazane in ("add_signal", "fusion", "notify", "send_fcm"):
    sprawdz(zakazane not in zrodlo.split('"""', 2)[2], f"moduł nie używa {zakazane}")

print()
if bledy:
    print(f"BŁĘDY: {len(bledy)}")
    sys.exit(1)
print("OK — PL-CAP tylko w dzienniku obserwacji, warunkowe pytanie, odporność na złe dane")
