# -*- coding: utf-8 -*-
"""Kopia push-teksty.json dla rozszerzenia powiadomień iOS.

Plik `frontend/push-teksty.json` jest źródłem, a rozszerzenie powiadomień (NSE)
czyta WŁASNĄ kopię ze swoich zasobów — Capacitor jej nie wgrywa, bo NSE to osobny
cel w Xcode, który nie widzi `www`. Kopię robi się RĘCZNIE przy każdej zmianie
tekstów i właśnie dlatego łatwo o niej zapomnieć: aplikacja wygląda wtedy dobrze,
a powiadomienie przy zamkniętym telefonie pokazuje polski nagłówek Anglikowi.

Ten test pilnuje trzech rzeczy:

1. obie kopie są identyczne co do bajtu;
2. nowy słownik `zapas.obwod` (1.8.29) zna te same obwody co słownik najwyższego
   poziomu — serwer wysyła klucz obwodu jeden dla obu miejsc;
3. każdy wpis obu słowników ma wszystkie trzy języki.

Punkt 2 i 3 są tu, bo brak klucza nie wywala niczego głośno: po prostu odmawia
złożenia nagłówka i użytkownik dostaje polski tekst (PushTresc.swift,
TekstAlarmu.java). Cicha odmowa to dokładnie ten rodzaj błędu, który stoi
miesiącami.
"""
import json
import pathlib
import sys
import unittest

KORZEN = pathlib.Path(__file__).resolve().parent.parent
ZRODLO = KORZEN / "frontend" / "push-teksty.json"
KOPIA = KORZEN / "ios-app" / "ios" / "App" / "NotificationService" / "push-teksty.json"
JEZYKI = ("pl", "en", "uk")


class KopiaDlaNSE(unittest.TestCase):
    def test_kopia_identyczna(self):
        self.assertTrue(ZRODLO.is_file(), f"brak {ZRODLO}")
        self.assertTrue(KOPIA.is_file(), f"brak {KOPIA}")
        self.assertEqual(
            ZRODLO.read_bytes(),
            KOPIA.read_bytes(),
            "kopia dla rozszerzenia powiadomień iOS rozjechała się ze źródłem — "
            "skopiuj frontend/push-teksty.json do "
            "ios-app/ios/App/NotificationService/push-teksty.json",
        )

    def test_obwody_zapasu_znane(self):
        d = json.loads(ZRODLO.read_text(encoding="utf-8"))
        zapas_obwod = d["zapas"]["obwod"]
        obwody = d["obwody"]
        for klucz in zapas_obwod:
            self.assertIn(
                klucz, obwody,
                f"obwód {klucz!r} jest w zapas.obwod, ale nie w obwody — "
                "serwer posyła ten sam klucz w obie strony",
            )

    def test_wszystkie_jezyki(self):
        d = json.loads(ZRODLO.read_text(encoding="utf-8"))
        for nazwa, slownik in (("zapas.obwod", d["zapas"]["obwod"]), ("obwody", d["obwody"])):
            for klucz, wpis in slownik.items():
                for jezyk in JEZYKI:
                    self.assertIsInstance(
                        wpis.get(jezyk), str,
                        f"{nazwa}[{klucz!r}] nie ma tekstu dla języka {jezyk}",
                    )
                    self.assertTrue(wpis[jezyk].strip(), f"{nazwa}[{klucz!r}][{jezyk}] jest puste")


if __name__ == "__main__":
    sys.exit(0 if unittest.main(exit=False, verbosity=2).result.wasSuccessful() else 1)
