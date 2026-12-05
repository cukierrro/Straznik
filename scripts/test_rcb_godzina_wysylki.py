# -*- coding: utf-8 -*-
"""Godzina wysyłki alertu RCB z artykułu gov.pl (05.12.2026).

04.12.2026 alert 3. stopnia wysłany SMS-em o 21:11 RSO pominęło, a gov.pl opublikowało
go ok. 21:25 z nagłówkiem „Aktualizacja - godz. 21:11”. Dawny wzór nie znał „godz.”
(listy powiatów dostały chwilę odczytu), a sygnał w ogóle nie zapisywał godziny.
Sprawdzamy: oba zapisy nagłówka, sensowność czasu, meldunek niesie godzinę, listy
powiatów i punkty korzystają z tego samego wzoru, wiek liczony od wysyłki.

Uruchomienie: py scripts/test_rcb_godzina_wysylki.py
"""
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
sys.stdout.reconfigure(encoding="utf-8")

from app import fusion  # noqa: E402
from app.collectors import rcb  # noqa: E402

bledy = []


def sprawdz(ok, opis):
    print(("  OK   " if ok else "  BŁĄD ") + opis)
    if not ok:
        bledy.append(opis)


print("1. Nagłówek aktualizacji")
for tekst, oczek in [("Aktualizacja - godz. 21:11", "21:11"), ("Aktualizacja! — 18:23", "18:23"),
                     ("Aktualizacja – godz.7.05", "07:05"), ("AKTUALIZACJA: 9:40", "09:40"),
                     ("Aktualizacja - godz. 25:10", None), ("Aktualizacja bez godziny", None)]:
    g = rcb.godzina_aktualizacji(tekst)
    sprawdz(g == oczek, f"„{tekst}” → {g}")

print("2. Chwila wysyłki")
teraz = datetime(2026, 12, 4, 20, 26, 31, tzinfo=timezone.utc)          # 21:26:31 PL
t = rcb.czas_wyslania("2026-12-04", "21:11", teraz)
sprawdz(t == datetime(2026, 12, 4, 20, 11, tzinfo=timezone.utc), f"21:11 PL 04.12 → {t}")
sprawdz(rcb.czas_wyslania("2026-12-04", "21:40", teraz) is None, "godzina z przyszłości (>5 min) odrzucona")
sprawdz(rcb.czas_wyslania("2026-12-04", "08:00", teraz) is None, "starsza niż 6 h odrzucona")
sprawdz(rcb.czas_wyslania("", "21:11", teraz) is None and rcb.czas_wyslania("2026-12-04", None, teraz) is None,
        "bez daty albo godziny — brak")
lato = rcb.czas_wyslania("2026-07-01", "12:00", datetime(2026, 7, 1, 10, 30, tzinfo=timezone.utc))
sprawdz(lato == datetime(2026, 7, 1, 10, 0, tzinfo=timezone.utc), f"czas letni: 12:00 PL = 10:00 UTC ({lato})")

print("3. Meldunek z artykułu niesie godzinę")
artykul = ("Alert RCB - zagrożenie atakiem z powietrza (04.12) 04.12.2026 "
           "„UWAGA! UWAGA! UWAGA! Zagrożenie atakiem z powietrza. Znajdź bezpieczne miejsce.” "
           "----- Aktualizacja - godz. 21:11 „UWAGA! UWAGA! UWAGA! Zagrożenie atakiem z powietrza. "
           "Znajdź bezpieczne miejsce. Stosuj się do poleceń służb.” Alert RCB został wysłany do odbiorców "
           "na terenie części województwa lubelskiego - powiaty: włodawski, chełmski.")
m = rcb.najnowszy_meldunek(rcb.meldunki(artykul))
sprawdz(m is not None and m.get("godzina") == "21:11" and m["poziom"] == 3, f"najnowszy meldunek: godzina {m and m.get('godzina')}")

print("4. Jeden wzór dla punktów i list powiatów")
pow_src = (ROOT / "backend/app/powiaty.py").read_text(encoding="utf-8")
sprawdz("rcb.godzina_aktualizacji(" in pow_src and "_GODZINA_RE" not in pow_src, "powiaty korzystają ze wspólnego wzoru")

print("5. Wiek alertu od wysyłki")
ref = teraz
sygnal = {"id": 1, "ts": teraz.isoformat(timespec="seconds"), "source": "rcb", "event_type": "rcb_alert",
          "voivodeship": "lubelskie", "points": 4.5, "title": "x",
          "details": {"rcb_level": 3, "wyslano_at": (teraz - timedelta(minutes=60)).isoformat(timespec="seconds")}}
bez = dict(sygnal, id=2, voivodeship="podkarpackie", details={"rcb_level": 3})
per = fusion.accumulate([sygnal, bez], ref + timedelta(minutes=30))
w_wysl = per["lubelskie"]["signals"][0]["weight"]
w_odczyt = per["podkarpackie"]["signals"][0]["weight"]
sprawdz(w_wysl < w_odczyt, f"waga liczona od wysyłki jest mniejsza niż od odczytu ({w_wysl} < {w_odczyt})")

print("6. Nagłówek powiadomienia nie udaje nowego alarmu")
from app import notify, powiaty  # noqa: E402
spozn = {"event_type": "rcb_alert", "ts": "2026-12-04T20:26:31+00:00", "counted_points": 1.5,
         "details": {"rcb_level": 3, "wyslano_godz": "21:11", "opoznienie_min": 15.5}}
na_czas = {"event_type": "rso_alert", "ts": "2026-12-04T20:06:29+00:00", "counted_points": 1.5,
           "details": {"rcb_level": 1}}
h = powiaty.naglowek([spozn])
sprawdz(h == "RCB wysłało alert o 21:11 — dotarł do nas 16 min później", f"powiat, spóźniony: „{h}”")
h = notify.alarm_headline([spozn])
sprawdz(h.startswith("RCB wysłało alert o 21:11"), f"województwo, spóźniony: „{h}”")
sprawdz(powiaty.naglowek([na_czas]) == "Oficjalny Alert RCB dla powiatu", "alert na czas — dawny nagłówek (powiat)")
sprawdz(notify.alarm_headline([na_czas]) == "Oficjalny Alert RCB dla województwa", "alert na czas — dawny nagłówek (województwo)")
lekko = dict(spozn, details={**spozn["details"], "opoznienie_min": 3.0})
sprawdz(powiaty.naglowek([lekko]) == "Oficjalny Alert RCB dla powiatu", "opóźnienie do 5 min — dawny nagłówek")
sprawdz(notify.naglowek_rcb([na_czas, spozn], "powiatu").startswith("RCB wysłało"),
        "liczy się najnowszy alert (spóźniony z gov.pl po RSO na czas)")

print()
if bledy:
    print("BŁĘDY:", len(bledy))
    for b in bledy:
        print(" -", b)
    sys.exit(1)
print("OK: godzina wysyłki RCB odczytana, sprawdzona i użyta.")
