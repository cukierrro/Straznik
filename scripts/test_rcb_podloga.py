# -*- coding: utf-8 -*-
"""Alert RCB 2. i 3. stopnia: dodaje najwyżej 1,5 pkt i jest podłogą (05.12.2026).

Decyzja usera po przeliczeniu archiwum 05.11–05.12 (wariant „NOWY2”): alert RCB
i nasze punkty opisują zwykle te same drony, więc pełna suma liczyła je dwa razy
(04.12 lubelskie 14,0 pkt). Wynik = max(reszta + min(RCB; 1,5), RCB).
Pilnujemy też, czego zasada NIE robi: 1. stopień dodaje się jak dotąd, a sam alert
bez innych sygnałów trzyma pełne punkty swojego stopnia (podłoga do odwołania).
Lustro w JS: scripts/test_rcb_podloga.cjs.

Uruchomienie: py scripts/test_rcb_podloga.py
"""
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
sys.stdout.reconfigure(encoding="utf-8")

from app import config, fusion  # noqa: E402

bledy = []


def sprawdz(ok, opis):
    print(("  OK   " if ok else "  BŁĄD ") + opis)
    if not ok:
        bledy.append(opis)


def st(reszta, *rcb):
    """Stan województwa po zsumowaniu: `reszta` z innych źródeł + alerty RCB (pkt, stopień)."""
    sig = [{"event_type": "rcb_alert", "counted_points": p, "details": {"rcb_level": lvl}} for p, lvl in rcb]
    sig.append({"event_type": "neptun_threat", "counted_points": reszta})
    return {"score": reszta + sum(p for p, _ in rcb), "signals": sig}


def wynik(reszta, *rcb):
    per = {"lubelskie": st(reszta, *rcb)}
    fusion._rcb_podloga(per)
    return round(per["lubelskie"]["score"], 2), per["lubelskie"]["signals"]


P1, P2, P3 = (config.RCB_LEVEL_POINTS[k] for k in (1, 2, 3))
print("1. Reguła")
sprawdz(wynik(7.0, (P3, 3))[0] == 8.5, f"3. stopień przy 7 pkt własnych: 7 + 1,5 = 8,5 (było 11,5) → {wynik(7.0, (P3, 3))[0]}")
sprawdz(wynik(0.0, (P3, 3))[0] == P3, f"sam 3. stopień trzyma pełne {P3} pkt (podłoga) → {wynik(0.0, (P3, 3))[0]}")
sprawdz(wynik(2.0, (P3, 3))[0] == P3, f"2 pkt + 3. stopień: podłoga {P3} > 3,5 → {wynik(2.0, (P3, 3))[0]}")
sprawdz(wynik(1.0, (P2, 2))[0] == P2, f"1 pkt + 2. stopień: podłoga {P2} → {wynik(1.0, (P2, 2))[0]}")
sprawdz(wynik(1.7, (P1, 1))[0] == 3.2, f"1. stopień dodaje się jak dotąd (04.10: 1,7 + 1,5 = 3,2) → {wynik(1.7, (P1, 1))[0]}")
sprawdz(wynik(7.0, (P1, 1), (P3, 3))[0] == 8.5,
        f"stopień 1 → 3 nie obniża wyniku (04.12 21:26) → {wynik(7.0, (P1, 1), (P3, 3))[0]}")
s, sig = wynik(7.0, (P3, 3))
rcb = [x for x in sig if x["event_type"] == "rcb_alert"][0]
sprawdz(rcb["counted_points"] == 1.5 and rcb.get("rcb_podloga"), "w rozbiciu alert pokazuje faktyczny wkład 1,5 pkt i znacznik")
sprawdz(abs(sum(x["counted_points"] for x in sig) - s) < 0.11, "rozbicie sumuje się do wyniku")
_, sig0 = wynik(0.0, (P3, 3))
sprawdz([x for x in sig0 if x["event_type"] == "rcb_alert"][0]["counted_points"] == P3, "sam alert w rozbiciu: pełne punkty")

print("2. Przez prawdziwe fusion.accumulate")
ref = datetime(2026, 12, 4, 20, 30, tzinfo=timezone.utc)
ts = ref.isoformat(timespec="seconds")
sygnaly = [
    {"id": 1, "ts": ts, "source": "rcb", "event_type": "rcb_alert", "voivodeship": "lubelskie",
     "points": P3, "title": "Alert RCB: Znajdź bezpieczne miejsce", "details": {"rcb_level": 3}},
    {"id": 2, "ts": ts, "source": "rcb", "event_type": "rso_alert", "voivodeship": "podkarpackie",
     "points": P1, "title": "Alert RCB: sytuacja monitorowana", "details": {"rcb_level": 1}},
]
per = fusion.accumulate(sygnaly, ref)
sprawdz(round(per["lubelskie"]["score"], 1) == P3, f"accumulate: sam 3. stopień = {P3} ({per['lubelskie']['score']:.1f})")
sprawdz(round(per["podkarpackie"]["score"], 1) == P1, f"accumulate: sam 1. stopień = {P1} ({per['podkarpackie']['score']:.1f})")
src = (Path(__file__).resolve().parents[1] / "backend/app/fusion.py").read_text(encoding="utf-8")
sprawdz("    _rcb_podloga(per_voiv)\n    return per_voiv" in src, "accumulate (województwa i powiaty) woła regułę na końcu")

print()
if bledy:
    print("BŁĘDY:", len(bledy))
    for b in bledy:
        print(" -", b)
    sys.exit(1)
print("OK: RCB 2./3. stopnia dodaje najwyżej 1,5 pkt i trzyma poziom jako podłoga.")
