# -*- coding: utf-8 -*-
"""WebSocket pod obcym adresem (04.12.2026).

Skanery otwierały WebSocket pod adresami innymi niż /ws. Połączenie trafiało do
serwowania plików strony (StaticFiles), które przyjmuje tylko HTTP, i w dzienniku
lądował AssertionError z pełnym śladem. Sprawdzamy:
1. obcy adres jest zamykany kodem 1008, zanim dotrze do aplikacji, bez błędu w logu;
2. /ws działa jak dotąd;
3. zwykła strona i /api/state działają;
4. licznik odmów rośnie (widać go w /api/health).

Uruchomienie: py scripts/test_ws_obcy_adres.py
"""
import logging
import sys
import tempfile
import warnings
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
sys.stdout.reconfigure(encoding="utf-8")
warnings.filterwarnings("ignore")

from app import config, db  # noqa: E402

tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
config.DATA_DIR = Path(tmp.name)
config.DB_PATH = Path(tmp.name) / "straznik.db"
db.init()

from starlette.testclient import TestClient  # noqa: E402
from starlette.websockets import WebSocketDisconnect  # noqa: E402
from app import main, request_limits  # noqa: E402

bledy = []


def sprawdz(warunek, opis):
    print(("  OK   " if warunek else "  BŁĄD ") + opis)
    if not warunek:
        bledy.append(opis)


class Zbieracz(logging.Handler):
    def __init__(self):
        super().__init__(level=logging.DEBUG)
        self.wpisy = []

    def emit(self, record):
        self.wpisy.append(record)


zbieracz = Zbieracz()
logging.getLogger().addHandler(zbieracz)

client = TestClient(main.app, raise_server_exceptions=False)

print("1. Obcy adres: zamknięcie 1008, bez śladu błędu")
przed = request_limits.status.get("ws_rejected", 0)
for adres in ("/", "/ws/", "/socket.io/?EIO=4&transport=websocket", "/index.html", "/api/state"):
    kod = None
    try:
        with client.websocket_connect(adres) as ws:
            ws.receive_text()
    except WebSocketDisconnect as exc:
        kod = exc.code
    except Exception as exc:              # noqa: BLE001
        kod = f"{type(exc).__name__}: {exc}"
    sprawdz(kod == 1008, f"{adres} → {kod}")
sprawdz(request_limits.status.get("ws_rejected", 0) - przed == 5,
        f"licznik odmów +5 ({request_limits.status.get('ws_rejected', 0) - przed})")
slady = [r for r in zbieracz.wpisy if r.exc_info or "AssertionError" in r.getMessage()]
sprawdz(not slady, f"w dzienniku brak AssertionError i śladów wyjątków ({len(slady)})")

print("2. /ws działa jak dotąd")
ok = False
try:
    with client.websocket_connect("/ws") as ws:
        ws.receive_text()                 # pierwsza ramka: stan albo zamknięcie 1013
        ok = True
except WebSocketDisconnect as exc:
    ok = exc.code == 1013                 # odmowa „spróbuj później” to też poprawne gniazdo
sprawdz(ok, "połączenie z /ws przyjęte (stan albo 1013)")

print("3. HTTP bez zmian")
sprawdz(client.get("/").status_code == 200, "strona główna 200")
sprawdz(client.get("/api/health").status_code == 200, "/api/health 200")

print()
if bledy:
    print("BŁĘDY:", len(bledy))
    for b in bledy:
        print(" -", b)
    sys.exit(1)
print("OK: WebSocket tylko pod /ws, obce adresy zamykane bez śladu w dzienniku.")
