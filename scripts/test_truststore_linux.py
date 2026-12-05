"""truststore tylko poza Linuksem (02.12.2026: zacięcia pętli writera do 40 s).

Na Linuksie truststore dokłada ścieżki CA do wspólnego kontekstu przy każdym
połączeniu TLS i każdy następny uścisk jest droższy. Test wczytuje app.config
w osobnych procesach z podmienioną platformą i liczy wstrzyknięcia.
"""
import os
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
KOD = r'''
import sys, types
sys.path.insert(0, sys.argv[1])
ile = []
sys.modules["truststore"] = types.SimpleNamespace(inject_into_ssl=lambda: ile.append(1))
import dotenv                      # przed podmianą platformy
dotenv.load_dotenv = lambda *a, **k: None
sys.platform = sys.argv[2]
import app.config
print(len(ile))
'''


def wstrzykniecia(platforma: str) -> int:
    with tempfile.TemporaryDirectory() as dane:
        env = {**os.environ, "STRAZNIK_DATA_DIR": dane}
        r = subprocess.run([sys.executable, "-c", KOD, str(ROOT / "backend"), platforma],
                           capture_output=True, text=True, encoding="utf-8", env=env, timeout=60)
    assert r.returncode == 0, r.stderr
    return int(r.stdout.strip().splitlines()[-1])


assert wstrzykniecia("linux") == 0, "na Linuksie truststore nie może być wstrzyknięty"
assert wstrzykniecia("win32") == 1, "na Windows truststore jest potrzebny (antywirus z własnym CA)"

# nikt inny w backendzie nie wstrzykuje go po cichu
for plik in (ROOT / "backend" / "app").rglob("*.py"):
    if plik.name != "config.py":
        assert "truststore" not in plik.read_text(encoding="utf-8"), plik

print("OK: truststore tylko poza Linuksem")
