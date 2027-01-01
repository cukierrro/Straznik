# -*- coding: utf-8 -*-
"""Słownik gmin TERC (7 cyfr) z Państwowego Rejestru Granic — 06.12.2026.

Wyjście: backend/app/gminy_terc.json — sam słownik, bez geometrii i bez miejscowości:
  {"zrodlo": …, "stan_na": …, "rodzaje": {…},
   "gminy": {"0662011": {"nazwa": "Chełm", "rodzaj": 1, "pow": "0662", "woj": "06"}, …}}

Po co: miasto Chełm (0662011, miasto na prawach powiatu 0662), gmina wiejska Chełm
(0603032) i powiat chełmski (0603) to trzy różne jednostki o tej samej nazwie.
Kluczem jest wyłącznie kod TERC, nigdy nazwa. Na razie z tego pliku NIE korzysta
żaden moduł serwera ani aplikacji (pilnuje scripts/test_gminy_terc.py).

Wejście: archiwum PRG GUGiK „00_jednostki_administracyjne.zip”, warstwa
A03_Granice_gmin.dbf. Czytana wprost z archiwum, bez rozpakowania i bez
geometrii (.shp). Kod gminy z pola JPT_KOD_JE — w 124 rekordach PRG z 10.11.2026
pole JPT_KJ_I_1 ma inną ostatnią cyfrę (np. Siedliszcze 0603113 / 0603112),
a JPT_KOD_JE zgadza się z rodzajem gminy w TERC.

Opcjonalnie --simc <SIMC.csv> (TERYT SIMC, GUS): sprawdzenie, że zbiór gmin
(WOJ+POW+GMI) z rejestru miejscowości jest ten sam co w PRG.

Zmiany z rozporządzeń (backend/app/gminy_zmiany.json, np. gmina Chełm → Pokrówka
i 12 gmin wiejskich → miejsko-wiejskie od 1.01.2027): ZANIM plik zostanie
zapisany, nowe dane muszą się zgadzać z oczekiwanym mapowaniem
(katalog_gmin.zgodnosc_ze_zmianami). Przy rozbieżności generator kończy się
kodem 1 i niczego nie zapisuje. --terc <TERC.csv> (TERC GUS, np. TERC 2027)
sprawdza tak samo plik TERC oraz to, że PRG i TERC mają te same gminy i nazwy.

Uruchomienie:
  py -3 scripts/build_gminy_terc.py <00_jednostki_administracyjne.zip> [--simc SIMC.csv] [--terc TERC.csv]
                                    [--stan-na RRRR-MM-DD]
Tylko biblioteka standardowa Pythona.
"""
import argparse
import csv
import json
import re
import struct
import sys
import zipfile
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from app import katalog_gmin                                        # noqa: E402
WYJSCIE = ROOT / "backend" / "app" / "gminy_terc.json"
WARSTWA = "A03_Granice_gmin"
RODZAJE = {"1": "gmina miejska", "2": "gmina wiejska", "3": "gmina miejsko-wiejska"}
KOD = re.compile(r"\d{7}")
# Znane różnice nazw PRG i TERC, niezwiązane z żadnym rozporządzeniem. GUS zmienił nazwę
# gminy 2602072 z „Słupia (Jędrzejowska)” na „Słupia” 9.05.2012, a PRG trzyma starą
# (sprawdzone 01.01.2027 na PRG z 23.12.2026 i TERC z 1.01.2027). Akceptowana tylko
# dokładnie ta para — każda inna różnica dalej zatrzymuje zapis.
ZNANE_ROZNICE_NAZW = {"2602072": ("Słupia (Jędrzejowska)", "Słupia")}


def czytaj_dbf(dane: bytes, kodowanie: str) -> list[dict]:
    """Minimalny czytnik dBASE III: nagłówek, opisy pól, rekordy o stałej długości."""
    liczba, dl_naglowka, dl_rekordu = struct.unpack("<IHH", dane[4:12])
    pola, o = [], 32
    while dane[o] != 0x0D:
        nazwa = dane[o:o + 11].split(b"\0")[0].decode("ascii")
        pola.append((nazwa, dane[o + 16]))
        o += 32
    rekordy = []
    for i in range(liczba):
        r = dane[dl_naglowka + i * dl_rekordu: dl_naglowka + (i + 1) * dl_rekordu]
        if r[:1] == b"*":                     # rekord usunięty
            continue
        p, rek = 1, {}
        for nazwa, dl in pola:
            rek[nazwa] = r[p:p + dl].decode(kodowanie).strip()
            p += dl
        rekordy.append(rek)
    return rekordy


def gminy_z_prg(archiwum: Path) -> tuple[dict, str]:
    with zipfile.ZipFile(archiwum) as z:
        cpg = z.read(WARSTWA + ".cpg").decode("ascii").strip().upper()
        kodowanie = "utf-8" if "UTF" in cpg else "cp1250"
        info = z.getinfo(WARSTWA + ".dbf")
        stan_na = date(*info.date_time[:3]).isoformat()
        rekordy = czytaj_dbf(z.read(WARSTWA + ".dbf"), kodowanie)
    gminy: dict[str, dict] = {}
    for r in rekordy:
        kod, nazwa = r["JPT_KOD_JE"], r["JPT_NAZWA_"]
        if not KOD.fullmatch(kod) or kod[-1] not in RODZAJE or not nazwa:
            raise SystemExit(f"PRG: nieoczekiwany rekord gminy {kod!r} {nazwa!r}")
        if kod in gminy:
            raise SystemExit(f"PRG: powtórzony kod gminy {kod}")
        gminy[kod] = {"nazwa": nazwa, "rodzaj": int(kod[-1]), "pow": kod[:4], "woj": kod[:2]}
    return gminy, stan_na


def sprawdz_simc(gminy: dict, simc: Path) -> None:
    """Zbiór gmin (6 cyfr bez rodzaju) z SIMC = zbiór z PRG. Dzielnice Warszawy i delegatury
    (rodzaj 8 i 9: Kraków, Łódź, Poznań, Wrocław) to w TERC części gminy miejskiej `…01`."""
    with open(simc, encoding="utf-8-sig", newline="") as f:
        z_simc = {w["WOJ"] + w["POW"] + ("01" if w["RODZ_GMI"] in ("8", "9") else w["GMI"])
                  for w in csv.DictReader(f, delimiter=";")}
    z_prg = {k[:6] for k in gminy}
    if z_simc != z_prg:
        raise SystemExit(f"SIMC ≠ PRG: tylko w SIMC {sorted(z_simc - z_prg)[:10]}, "
                         f"tylko w PRG {sorted(z_prg - z_simc)[:10]}")
    print(f"SIMC: zgodne ({len(z_simc)} gmin)")


def zapisz(gminy: dict, stan_na: str) -> None:
    """Jedna gmina w wierszu — czytelny diff przy aktualizacji."""
    glowa = {"zrodlo": "PRG GUGiK, warstwa jednostek administracyjnych (gminy), kod TERC z JPT_KOD_JE; "
                       "generator scripts/build_gminy_terc.py",
             "stan_na": stan_na, "rodzaje": RODZAJE}
    wiersze = [f"  {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}" for k, v in sorted(gminy.items())]
    tekst = json.dumps(glowa, ensure_ascii=False, indent=1)[:-2] + ',\n "gminy": {\n' + ",\n".join(wiersze) + "\n }\n}\n"
    json.loads(tekst)                          # zapisany plik musi się dać wczytać
    WYJSCIE.write_text(tekst, encoding="utf-8", newline="\n")


def main() -> int:
    a = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    a.add_argument("archiwum", type=Path, help="00_jednostki_administracyjne.zip (PRG GUGiK)")
    a.add_argument("--simc", type=Path, help="SIMC.csv (TERYT SIMC, GUS) do sprawdzenia")
    a.add_argument("--terc", type=Path, help="TERC.csv (TERC GUS, np. stan na 2027-01-01) do sprawdzenia")
    # GUGiK wpisuje zmiany do PRG przed dniem wejścia w życie: paczka z 23.12.2026 ma już
    # „Pokrówkę” i nowe kody gmin miejsko-wiejskich od 1.01.2027. Data pliku w archiwum to
    # wtedy zły stan — podaje się go wprost, a zgodność z TERC z tego dnia i tak sprawdzamy.
    a.add_argument("--stan-na", help="stan danych PRG (RRRR-MM-DD), gdy różny od daty pliku w archiwum")
    arg = a.parse_args()
    gminy, stan_na = gminy_z_prg(arg.archiwum)
    if arg.stan_na:
        date.fromisoformat(arg.stan_na)
        stan_na = arg.stan_na
    if arg.simc:
        sprawdz_simc(gminy, arg.simc)
    bledy = [f"PRG: {b}" for b in katalog_gmin.zgodnosc_ze_zmianami(gminy, stan_na)]
    if arg.terc:
        terc, terc_stan = katalog_gmin.gminy_z_terc(arg.terc.read_text(encoding="utf-8-sig"))
        bledy += [f"TERC {terc_stan}: {b}" for b in katalog_gmin.zgodnosc_ze_zmianami(terc, terc_stan)]
        rozne = sorted(k for k in set(gminy) | set(terc)
                       if (gminy.get(k) or {}).get("nazwa") != (terc.get(k) or {}).get("nazwa")
                       and ZNANE_ROZNICE_NAZW.get(k) != ((gminy.get(k) or {}).get("nazwa"),
                                                          (terc.get(k) or {}).get("nazwa")))
        if rozne:
            bledy.append(f"PRG ({stan_na}) i TERC ({terc_stan}) różnią się w {len(rozne)} gminach, "
                         f"np. {rozne[:8]}")
        else:
            print(f"TERC {terc_stan}: te same gminy i nazwy co PRG ({len(terc)})")
    if bledy:
        print("ROZBIEŻNOŚĆ z oczekiwanymi zmianami albo między źródłami — nic nie zapisano:")
        for b in bledy:
            print("  -", b)
        print("Sprawdzić z rozporządzeniem i TERC; dopiero potem poprawić backend/app/gminy_zmiany.json.")
        return 1
    zapisz(gminy, stan_na)
    licz = {r: sum(1 for g in gminy.values() if str(g["rodzaj"]) == r) for r in RODZAJE}
    print(f"{WYJSCIE.relative_to(ROOT)}: {len(gminy)} gmin, stan na {stan_na}, rodzaje {licz}")
    return 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main())
