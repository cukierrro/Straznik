# -*- coding: utf-8 -*-
"""Przyciszone wersje syreny dla kanałów 75 / 50 / 25 % (1.8.19).

„Głośność syreny Strażnika” w ustawieniach Androida: pełny ekran gra syrenę
własnym odtwarzaczem z wzmocnieniem (poziom/100)², a baner przy telefonie w użyciu
gra system z kanału powiadomień — kanałowi nie da się zmienić głośności, tylko
plik. Dlatego obok `alarm_syrena.wav` leżą trzy kopie (`syrena_75/50/25.wav`) przemnożone przez to samo
wzmocnienie co w GlosnoscAlarmu.wzmocnienie: 0,5625 / 0,25 / 0,0625.

Źródłem jest WYDANY plik `alarm_syrena.wav` (nie generator z build_sounds.py —
jego wynik różni się szczytem od wydanego, patrz uwaga w tamtym skrypcie).
Wynik jest powtarzalny bajt w bajt; scripts/test_glosnosc_syreny.py to sprawdza.

Uruchomienie: py scripts/build_syrena_poziomy.py
"""
import array
import sys
import wave
from pathlib import Path

RAW = Path(__file__).resolve().parents[1] / "android-app/android/app/src/main/res/raw"
POZIOMY = (75, 50, 25)


def wzmocnienie(poziom: int) -> float:
    x = max(0, min(100, poziom)) / 100
    return x * x


def przycisz(zrodlo: Path, cel: Path, g: float) -> None:
    with wave.open(str(zrodlo), "rb") as w:
        par = w.getparams()
        if par.sampwidth != 2:
            raise SystemExit(f"{zrodlo.name}: oczekiwane 16 bitów, jest {par.sampwidth * 8}")
        ramki = w.readframes(par.nframes)
    probki = array.array("h", ramki)
    if sys.byteorder == "big":
        probki.byteswap()
    wynik = array.array("h", (int(round(p * g)) for p in probki))
    if sys.byteorder == "big":
        wynik.byteswap()
    with wave.open(str(cel), "wb") as w:
        w.setparams(par)
        w.writeframes(wynik.tobytes())


def main() -> None:
    zrodlo = RAW / "alarm_syrena.wav"
    for p in POZIOMY:
        cel = RAW / f"syrena_{p}.wav"
        przycisz(zrodlo, cel, wzmocnienie(p))
        print(f"{cel.name}: wzmocnienie {wzmocnienie(p):.4f}")


if __name__ == "__main__":
    main()
