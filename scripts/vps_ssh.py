# -*- coding: utf-8 -*-
"""Połączenie SSH z VPS Strażnika: tylko klucz i przypięty klucz hosta (audyt 16/17.09.2026).

Wcześniej skrypty logowały się na roota hasłem z pliku .env innego projektu i
przyjmowały dowolny klucz hosta (AutoAddPolicy). Teraz:
- klucz prywatny bez agenta i bez hasła,
- klucz hosta musi zgadzać się z ~/.ssh/known_hosts (RejectPolicy) — podmieniony
  serwer albo atak MITM kończy się błędem zamiast wysłaniem poleceń.

Adres serwera NIE jest w repozytorium (22.12.2026): repo jest publiczne, a nazwa
i port SSH wskazywały każdemu, gdzie stoi serwer alarmów. Dane leżą lokalnie
w ~/.straznik/vps.json, np. {"host": "...", "port": 22, "user": "root",
"key": "C:/Users/.../.ssh/klucz"}, albo w zmiennych STRAZNIK_VPS_HOST, _PORT,
_USER, _KEY (zmienne mają pierwszeństwo).
"""
import json
import os
from pathlib import Path

KONFIG = Path(os.getenv("STRAZNIK_VPS_CONFIG", str(Path.home() / ".straznik" / "vps.json")))
KNOWN_HOSTS = Path.home() / ".ssh" / "known_hosts"


def ustawienia() -> dict:
    """Host, port, użytkownik i klucz: zmienne środowiska, potem plik lokalny."""
    plik = {}
    if KONFIG.exists():
        plik = json.loads(KONFIG.read_text(encoding="utf-8"))
    u = {
        "host": os.getenv("STRAZNIK_VPS_HOST") or plik.get("host"),
        "port": int(os.getenv("STRAZNIK_VPS_PORT") or plik.get("port") or 22),
        "user": os.getenv("STRAZNIK_VPS_USER") or plik.get("user") or "root",
        "key": os.getenv("STRAZNIK_VPS_KEY") or plik.get("key"),
    }
    if not u["host"] or not u["key"]:
        raise SystemExit(f"brak adresu serwera albo klucza: uzupełnij {KONFIG} "
                         "albo zmienne STRAZNIK_VPS_HOST i STRAZNIK_VPS_KEY")
    return u


def connect(timeout: int = 30):
    import paramiko   # tu, nie na górze — samo zaimportowanie modułu nie wymaga paramiko
    u = ustawienia()
    key = Path(u["key"]).expanduser()
    if not key.exists():
        raise SystemExit(f"brak klucza SSH {key} (popraw {KONFIG} albo STRAZNIK_VPS_KEY)")
    cli = paramiko.SSHClient()
    cli.load_host_keys(str(KNOWN_HOSTS))
    cli.set_missing_host_key_policy(paramiko.RejectPolicy())
    cli.connect(u["host"], port=u["port"], username=u["user"], key_filename=str(key),
                allow_agent=False, look_for_keys=False, timeout=timeout)
    return cli
