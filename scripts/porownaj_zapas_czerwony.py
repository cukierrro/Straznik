#!/usr/bin/env python3
"""Czerwony z zapasu (tylko zapisywany) kontra prawdziwe czerwone Strażnika. Tylko odczyt.

Do użycia za kilka tygodni, najlepiej po ok. 15 nowych nocach z czerwonym (na historii
21.11–21.12.2026: 14 z 25 złapanych, 2 z 16 bez czerwonego, ale tylko 12 nocy).

    py scripts/porownaj_zapas_czerwony.py <baza.db> <obserwacje.db> [--od 2026-12-22]

Kod wyjścia: 0 = policzone, 1 = brak zapisów albo błąd odczytu.
"""
import argparse
import json
import sqlite3
import statistics
import sys
from datetime import datetime, timedelta

WOJ = ("lubelskie", "podkarpackie")
PRZED = timedelta(minutes=15)       # tyle może minąć od wygaśnięcia zapisu do czerwonego
PO = timedelta(minutes=30)          # i od końca czerwonego do zapisu


def czas(s: str) -> datetime:
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def baza(sciezka: str) -> sqlite3.Connection:
    return sqlite3.connect(f"file:{sciezka}?mode=ro", uri=True)


def czerwone(con: sqlite3.Connection, od: str) -> list[dict]:
    """Okresy czerwonego z dziennika decyzji, z informacją, czy były w nich punkty z RCB/RSO."""
    out, otwarte = [], {}
    for ts, w, poziom, sklad in con.execute(
            "SELECT ts, voivodeship, new_level, composition FROM alert_log WHERE ts>=? ORDER BY id", (od,)):
        if w not in WOJ:
            continue
        if poziom == "high":
            e = otwarte.setdefault(w, {"woj": w, "od": czas(ts), "do": None, "rcb": False})
            e["rcb"] = e["rcb"] or any(s.get("source") == "rcb" and (s.get("counted") or 0) > 0 for s in json.loads(sklad or "[]"))
        elif w in otwarte:
            out.append({**otwarte.pop(w), "do": czas(ts)})
    return sorted(out + [{**e, "do": e["od"] + timedelta(hours=1)} for e in otwarte.values()], key=lambda e: e["od"])


def zapisy(con: sqlite3.Connection, od: str) -> list[dict]:
    """Epizody z dziennika obserwacji. Po restarcie serwera ten sam lot bywa zapisany dwa razy — łączymy."""
    ep = {}
    for (dane,) in con.execute("SELECT data FROM obs WHERE kind='zapas_czerwony' AND ts>=? ORDER BY ts", (od,)):
        d = json.loads(dane)
        e = ep.setdefault(d["klucz"], {"woj": d["woj"], "od": czas(d["od"]), "do": czas(d["do"]), "meldunki": [], "neptun": True})
        e["do"] = max(e["do"], czas(d["do"]))
        if d["zdarzenie"] == "poczatek":
            e.update(meldunki=d["meldunki"], neptun=d["neptun_dziala"])
    out = []
    for e in sorted(ep.values(), key=lambda e: (e["woj"], e["od"])):
        if out and out[-1]["woj"] == e["woj"] and e["od"] <= out[-1]["do"] + timedelta(minutes=20):
            out[-1]["do"] = max(out[-1]["do"], e["do"])
        else:
            out.append(e)
    return sorted(out, key=lambda e: e["od"])


def porownaj(cz: list[dict], zap: list[dict]) -> dict:
    zlapane, opoznienia = [], []
    for c in cz:
        h = [z for z in zap if z["woj"] == c["woj"] and z["od"] <= c["do"] and z["do"] >= c["od"] - timedelta(minutes=1)]
        if h:
            zlapane.append(c)
            opoznienia.append((h[0]["od"] - c["od"]).total_seconds() / 60)
    falszywe = [z for z in zap if not any(c["woj"] == z["woj"] and c["od"] - PRZED <= z["do"] and z["od"] <= c["do"] + PO for c in cz)]
    return {"zlapane": zlapane, "pominiete": [c for c in cz if c not in zlapane], "falszywe": falszywe, "opoznienia": opoznienia,
            "noce": len({(c["od"] - timedelta(hours=12)).date() for c in cz})}


def main(argv=None) -> int:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("baza"), p.add_argument("obserwacje"), p.add_argument("--od", default=None)
    a = p.parse_args(argv)
    try:
        obs = baza(a.obserwacje)
        pierwszy = obs.execute("SELECT MIN(ts) FROM obs WHERE kind='zapas_czerwony'").fetchone()[0]
        if not pierwszy:
            print("Brak zapisów „zapas_czerwony” w dzienniku obserwacji.")
            return 1
        od = max(a.od, pierwszy) if a.od else pierwszy
        cz, zap = czerwone(baza(a.baza), od), zapisy(obs, od)
    except (sqlite3.Error, KeyError, ValueError) as exc:
        print(f"Nie udało się odczytać: {exc!r}")
        return 1
    w = porownaj(cz, zap)
    print(f"Od {od[:16]}: czerwonych {len(cz)} w {w['noce']} nocach, zapisów z zapasu {len(zap)}")
    print(f"  złapane:   {len(w['zlapane'])} z {len(cz)} (z RCB/RSO: {sum(c['rcb'] for c in w['zlapane'])} z {sum(c['rcb'] for c in cz)})")
    print(f"  fałszywe:  {len(w['falszywe'])} z {len(zap)}")
    if w["opoznienia"]:
        o = w["opoznienia"]
        print(f"  czas wobec czerwonego (minus = wcześniej): mediana {statistics.median(o):+.1f} min, od {min(o):+.0f} do {max(o):+.0f}")
    for tytul, lista in (("Pominięte czerwone", w["pominiete"]), ("Zapisy bez czerwonego (UTC)", w["falszywe"])):
        print(f"{tytul}:" + ("" if lista else " brak"))
        for e in lista:
            opis = "RCB/RSO" if e.get("rcb") else ", ".join(f"{m['kanal']} {m['rola']} {m['nazwa']} {m['km']} km" for m in e.get("meldunki", []))
            print(f"  {e['od']:%d.%m %H:%M}–{e['do']:%H:%M} {e['woj']} {opis}{'' if e.get('neptun', True) else ' [awaria NEPTUN-a]'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
