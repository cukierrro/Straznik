# -*- coding: utf-8 -*-
"""Słownik gmin TERC (backend/app/gminy_terc.json) — 06.12.2026.

Miasto Chełm (gmina 0662011, miasto na prawach powiatu 0662), gmina wiejska Chełm
(0603032) i powiat chełmski (0603) to różne jednostki o tej samej nazwie. Test pilnuje,
że słownik je rozróżnia, że każda gmina wskazuje istniejący powiat z geometrii PRG
oraz że na razie NIC w serwerze ani w aplikacji z tego słownika nie korzysta
(zmiana bez wpływu na alarmy i tematy push).

Świadoma aktualizacja danych PRG (scripts/build_gminy_terc.py) może zmienić liczby
w sekcji 1 — wtedy poprawić je tutaj, nie usuwać asercji.

Uruchomienie:  py scripts/test_gminy_terc.py
"""
import json
import os
import re
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.stdout.reconfigure(encoding="utf-8")
APP = ROOT / "backend" / "app"
bledy = []


def sprawdz(warunek, opis):
    print(("  OK   " if warunek else "  BLAD ") + opis)
    if not warunek:
        bledy.append(opis)


slownik = json.loads((APP / "gminy_terc.json").read_text(encoding="utf-8"))
gminy: dict = slownik["gminy"]
powiaty: dict = json.loads((APP / "powiaty_prg.json").read_text(encoding="utf-8"))["powiaty"]

# ── 1. kształt i liczby ────────────────────────────────────────────────────────
# 01.01.2027: słownik ma stan 2027-01-01 (Dz.U. 2026 poz. 1023: gmina Chełm → Pokrówka,
# 12 gmin wiejskich → miejsko-wiejskie). Liczby i nazwy poniżej zależą od stanu danych.
DANE_2027 = slownik.get("stan_na", "") >= "2027-01-01"
print(f"1. Kształt słownika (PRG GUGiK, stan na {slownik.get('stan_na')})")
sprawdz(slownik.get("zrodlo", "").startswith("PRG GUGiK"), "pole zrodlo wskazuje PRG GUGiK")
sprawdz(re.fullmatch(r"\d{4}-\d{2}-\d{2}", slownik.get("stan_na", "")) is not None, "pole stan_na to data")
sprawdz(len(gminy) == 2479, f"2479 gmin (jest {len(gminy)})")
licz = {r: sum(1 for g in gminy.values() if g["rodzaj"] == r) for r in (1, 2, 3)}
_licz = {1: 302, 2: 1441, 3: 736} if DANE_2027 else {1: 302, 2: 1453, 3: 724}
sprawdz(licz == _licz, f"rodzaje 1/2/3 = {_licz[1]}/{_licz[2]}/{_licz[3]} (jest {licz})")
zle = [k for k, g in gminy.items()
       if not re.fullmatch(r"\d{7}", k) or g["rodzaj"] not in (1, 2, 3) or int(k[-1]) != g["rodzaj"]
       or g["pow"] != k[:4] or g["woj"] != k[:2] or not g["nazwa"].strip()
       or set(g) != {"nazwa", "rodzaj", "pow", "woj"}]
sprawdz(not zle, f"każdy wpis: kod 7 cyfr, rodzaj = ostatnia cyfra, pow = kod[:4], woj = kod[:2] ({zle[:5]})")

# ── 2. zgodność z powiatami ────────────────────────────────────────────────────
print("2. Gminy ↔ powiaty z powiaty_prg.json")
bez_powiatu = sorted({g["pow"] for g in gminy.values()} - set(powiaty))
sprawdz(not bez_powiatu, f"każda gmina wskazuje istniejący powiat ({bez_powiatu[:5]})")
pusty = sorted(set(powiaty) - {g["pow"] for g in gminy.values()})
sprawdz(not pusty, f"każdy z {len(powiaty)} powiatów ma co najmniej jedną gminę ({pusty[:5]})")
po_pow = defaultdict(list)
for k, g in gminy.items():
    po_pow[g["pow"]].append(k)
miasta_npp = sorted(t for t in powiaty if int(t[2:]) >= 61)
sprawdz(len(miasta_npp) == 66, f"66 miast na prawach powiatu (jest {len(miasta_npp)})")
zle_miasta = [t for t in miasta_npp if po_pow[t] != [t + "011"]]
sprawdz(not zle_miasta, f"miasto na prawach powiatu = dokładnie jedna gmina miejska <TERC>011 ({zle_miasta[:5]})")
zle_ziemskie = [t for t in powiaty if int(t[2:]) < 61 and any(k[2:4] != t[2:] for k in po_pow[t])]
sprawdz(not zle_ziemskie, "gminy powiatu ziemskiego mają jego kod")

# ── 3. Chełm, Lublin, Rejowiec Fabryczny ──────────────────────────────────────
print("3. Te same nazwy, różne jednostki")
miasto, wiejska = gminy.get("0662011", {}), gminy.get("0603032", {})
sprawdz(miasto.get("nazwa") == "Chełm" and miasto.get("rodzaj") == 1 and miasto.get("pow") == "0662",
        "0662011 — miasto Chełm, gmina miejska w powiecie 0662")
_wiejska = "Pokrówka" if DANE_2027 else "Chełm"
sprawdz(wiejska.get("nazwa") == _wiejska and wiejska.get("rodzaj") == 2 and wiejska.get("pow") == "0603",
        f"0603032 — gmina wiejska {_wiejska} w powiecie 0603")
sprawdz(powiaty["0662"]["name"] == "powiat Chełm" and powiaty["0603"]["name"] == "powiat chełmski",
        "powiat 0662 = Chełm (miasto), 0603 = chełmski (ziemski)")
sprawdz(len({"terc:0662011", "terc:0603032", "terc:0603", "terc:0662"}) == 4
        and "0603" not in gminy and "0662" not in gminy,
        "miasto Chełm ≠ gmina Chełm ≠ powiat chełmski ≠ powiat Chełm (osobne kody, różna długość)")
sprawdz(gminy.get("0663011", {}).get("nazwa") == "Lublin" and gminy["0663011"]["pow"] == "0663"
        and powiaty["0609"]["name"] == "powiat lubelski"
        and all(gminy[k]["pow"] == "0609" for k in po_pow["0609"]) and "0663011" not in po_pow["0609"],
        "miasto Lublin (0663011, powiat 0663) nie należy do powiatu lubelskiego 0609")
rf = {k: g for k, g in gminy.items() if g["nazwa"] == "Rejowiec Fabryczny"}
sprawdz(set(rf) == {"0603011", "0603082"} and rf["0603011"]["rodzaj"] == 1 and rf["0603082"]["rodzaj"] == 2,
        "Rejowiec Fabryczny: miasto 0603011 ≠ gmina wiejska 0603082 w tym samym powiecie")
sprawdz(gminy.get("0619082", {}).get("nazwa") == "Wyryki" and gminy.get("0603042", {}).get("nazwa") == "Dorohusk",
        "Wyryki 0619082 i Dorohusk 0603042 (gminy przy granicy w lubelskim)")

# ── 4. nazwa nie jest kluczem ─────────────────────────────────────────────────
print("4. Nazwy powtarzają się — kluczem jest kod")
po_nazwie = defaultdict(list)
for k, g in gminy.items():
    po_nazwie[(g["woj"], g["nazwa"])].append(k)
powt = {n: ks for n, ks in po_nazwie.items() if len(ks) > 1}
# od 2027 „Chełm” nie powtarza się w lubelskim (gmina wiejska to Pokrówka)
_powt = 161 if DANE_2027 else 162
sprawdz(len(powt) == _powt, f"{_powt} nazwy gmin powtarzają się w obrębie województwa (jest {len(powt)})")
z_miastem = {n: ks for n, ks in powt.items() if any(int(k[2:4]) >= 61 for k in ks)}
oczekiwane = {"Grudziądz", "Włocławek", "Biała Podlaska", "Chełm", "Zamość", "Skierniewice",
              "Tarnów", "Siedlce", "Przemyśl", "Suwałki", "Łomża", "Elbląg"} - ({"Chełm"} if DANE_2027 else set())
sprawdz({n for _, n in z_miastem} == oczekiwane,
        f"{len(oczekiwane)} par miasto na prawach powiatu + gmina o tej samej nazwie ({sorted(n for _, n in z_miastem)})")
sprawdz(all(len({gminy[k]["pow"] for k in ks}) == len(ks) for ks in z_miastem.values()),
        "w każdej takiej parze miasto i gmina leżą w różnych powiatach")

# ── 5. słownik nie wpływa na działanie ────────────────────────────────────────
print("5. Nikt jeszcze nie korzysta ze słownika (bez wpływu na alarmy i push)")
# Słownik czyta wyłącznie katalog_gmin.py (06.12.2026, zmiany od 1.01.2027), a katalogu
# nie importuje żaden moduł serwera ani aplikacji — o użyciu zdecyduje autor.
POMIN = {"node_modules", "build", ".gradle", ".git", "dist", "www", "__pycache__", ".idea"}
ROZSZ = {".py", ".js", ".cjs", ".mjs", ".java", ".kt", ".swift", ".html", ".xml", ".gradle", ".json"}
WLASNE = {"gminy_terc.json", "gminy_zmiany.json", "katalog_gmin.py"}
odwolania = []
for baza in (APP, ROOT / "frontend", ROOT / "android-app"):
    for kat, podkat, pliki in os.walk(baza):
        podkat[:] = [d for d in podkat if d not in POMIN]
        for p in pliki:
            sciezka = Path(kat) / p
            if sciezka.suffix not in ROZSZ or sciezka.name in WLASNE:
                continue
            try:
                tekst = sciezka.read_text(encoding="utf-8", errors="ignore")
            except OSError:
                continue
            if any(n in tekst for n in ("gminy_terc", "gminy_zmiany", "katalog_gmin")):
                odwolania.append(str(sciezka.relative_to(ROOT)))
sprawdz(not odwolania, "backend/app, frontend/, android-app/ nie odwołują się do gminy_terc, gminy_zmiany "
        f"ani katalog_gmin ({odwolania[:5]})")
kat_src = (APP / "katalog_gmin.py").read_text(encoding="utf-8")
sprawdz(not re.search(r"^\s*(from|import)\s+\.?\s*(\w+\s+import\s+)?(config|db|fusion|notify|powiaty)\b",
                      kat_src, re.M),
        "katalog_gmin.py nie importuje modułów alarmowych (config, db, fusion, notify, powiaty)")

print()
if bledy:
    print(f"BŁĘDY: {len(bledy)}")
    for b_ in bledy:
        print("  -", b_)
    sys.exit(1)
print("Wszystko OK")
