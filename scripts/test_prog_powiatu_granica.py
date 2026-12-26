# -*- coding: utf-8 -*-
"""Próg żółtego powiatu przy granicy (decyzja usera 26.12.2026).

26.12.2026 o 19:12 woj. lubelskie było żółte z 2,0 pkt, a powiat hrubieszowski z tymi
samymi punktami dopiero o 19:17 (próg powiatu 2,5), gdy dron był 22 km od powiatu.
Od tej zmiany powiaty do POWIATY_GRANICA_KM od granicy UA/BY/RU mają żółty od 2,0.

Aplikacja nie zna odległości powiatów od granicy, więc trzyma ich stałą listę
(frontend/app.js, POW_GRANICA). Ten test pilnuje, że lista jest dokładnie ta, którą
wylicza serwer — inaczej karta powiatu podawałaby zły próg.

Uruchomienie:  py scripts/test_prog_powiatu_granica.py
"""
import re
import sys
import types
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
sys.modules.setdefault("truststore", types.SimpleNamespace(inject_into_ssl=lambda: None))
dotenv_stub = types.ModuleType("dotenv")
dotenv_stub.load_dotenv = lambda *_a, **_k: None
sys.modules.setdefault("dotenv", dotenv_stub)
from app import config, powiaty  # noqa: E402
sys.stdout.reconfigure(encoding="utf-8")

bledy = []


def ok(warunek, opis):
    print(("OK   " if warunek else "BLAD ") + opis)
    if not warunek:
        bledy.append(opis)


P = powiaty.powiaty()
serwer = {t for t in P if powiaty.prog_zolty(t) == config.POWIATY_PROG_ZOLTY_GRANICA}
app = (ROOT / "frontend" / "app.js").read_text(encoding="utf-8")
m = re.search(r"const POW_GRANICA = new Set\(\[([^\]]*)\]\);", app)
ok(m is not None, "app.js ma listę POW_GRANICA")
w_app = set(re.findall(r'"(\d{4})"', m.group(1))) if m else set()

ok(w_app == serwer, f"lista w app.js = wyliczenie serwera ({len(w_app)} / {len(serwer)}; "
   f"tylko w app: {sorted(w_app - serwer)}, tylko na serwerze: {sorted(serwer - w_app)})")
ok(all(t in P for t in w_app), "każdy TERYT z listy istnieje")

# punkty kontrolne: przy granicy i w głębi
for t, nazwa, przy in (("0604", "hrubieszowski", True), ("0603", "chełmski", True),
                       ("0618", "tomaszowski", True), ("1809", "lubaczowski", True),
                       ("0663", "Lublin", False), ("1465", "Warszawa", False), ("1261", "Kraków", False)):
    if t in P:
        ok((t in serwer) is przy, f"{nazwa}: {'przy granicy (2,0)' if przy else 'w głębi (2,5)'}")
ok(config.POWIATY_PROG_ZOLTY == 2.5 and config.POWIATY_PROG_ZOLTY_GRANICA == 2.0
   and config.POWIATY_GRANICA_KM == 40.0, "progi i zasięg w config: 2,5 / 2,0 / 40 km")
ok(config.POWIATY_PROG_ZOLTY_GRANICA == config.THRESHOLD_ELEVATED,
   "przy granicy próg jak województwa")

if bledy:
    print(f"\nBLEDY: {len(bledy)}")
    sys.exit(1)
print("\nOK - próg powiatu przy granicy zgodny w serwerze i aplikacji")
