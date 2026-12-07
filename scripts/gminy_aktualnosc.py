# -*- coding: utf-8 -*-
"""Czy słownik gmin nadąża za zmianami z rozporządzeń — do przeglądu tygodniowego.

Tylko odczyt, bez sieci. Kod wyjścia:
  0 — żadna oczekiwana zmiana jeszcze nie obowiązuje albo słownik ma już dane ze stanem
      od dnia zmiany i zmiana jest potwierdzona w TERC;
  1 — zmiana już obowiązuje (np. od 1.01.2027), a słownik ma dane sprzed niej albo
      mapowanie nie jest potwierdzone: pobrać TERC GUS ze stanem na ten dzień i PRG,
      uruchomić scripts/build_gminy_terc.py … --terc <TERC.csv>, potwierdzić zmiany
      w backend/app/gminy_zmiany.json i uruchomić scripts/test_gminy_zmiany_2027.py.

Celowo NIE jest to test (scripts/test_*): wynik zależy od dzisiejszej daty, a pełny
zestaw testów nie może zacząć padać sam z siebie 1 stycznia.

Uruchomienie:  py scripts/gminy_aktualnosc.py [--dzien RRRR-MM-DD]
"""
import argparse
import json
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "backend" / "app"


def main() -> int:
    a = argparse.ArgumentParser()
    a.add_argument("--dzien", type=date.fromisoformat, default=date.today())
    dzien = a.parse_args().dzien
    stan = date.fromisoformat(json.loads((APP / "gminy_terc.json").read_text(encoding="utf-8"))["stan_na"])
    zmiany = json.loads((APP / "gminy_zmiany.json").read_text(encoding="utf-8"))["zmiany"]
    zalegle = [z for z in zmiany if date.fromisoformat(z["od"]) <= dzien
               and (stan < date.fromisoformat(z["od"]) or not z["potwierdzone"])]
    if not zalegle:
        przyszle = sorted({z["od"] for z in zmiany if date.fromisoformat(z["od"]) > dzien})
        print(f"OK: słownik gmin ze stanem {stan}; oczekujące zmiany od {', '.join(przyszle) or '—'}")
        return 0
    print(f"ZALEGŁE: {len(zalegle)} zmian obowiązuje już na {dzien}, słownik ma stan {stan}:")
    for z in zalegle:
        print(f"  - od {z['od']} {z['podstawa']}: {z['nazwa_przed']} {z['kod_przed']} → "
              f"{z['nazwa_po']} {z['kod_po']} (potwierdzone w TERC: {'tak' if z['potwierdzone'] else 'NIE'})")
    print("Pobrać TERC GUS i PRG ze stanem po zmianie, przebudować słownik z --terc, potwierdzić mapowanie.")
    return 1


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main())
