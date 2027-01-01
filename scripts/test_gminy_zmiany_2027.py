# -*- coding: utf-8 -*-
"""Katalog gmin przed i po 1.01.2027 (Dz.U. 2026 poz. 1023) — 06.12.2026.

  * § 5: gmina wiejska Chełm (0603032) → gmina Pokrówka. Zapisany wybór wskazuje tę samą
    jednostkę, po zmianie wyświetla „gmina Pokrówka”; dawna nazwa nadal ją znajduje
    w wyszukiwarce, bez mylenia z miastem Chełm (0662011) ani powiatem chełmskim.
  * § 3: 12 gmin wiejskich dostaje miasto → miejsko-wiejskie, 7. cyfra TERC 2 → 3.
    Zapisany kod 2026 prowadzi do jednostki 2027; dawny kod i nazwa są aliasami.

Kody 2027 były PRZEWIDYWANE (gminy_zmiany.json, „potwierdzone”: false). 01.01.2027 słownik
gmin podmieniono na dane ze stanem 2027-01-01 (PRG GUGiK z 23.12.2026, zgodny z TERC GUS
z 1.01.2027) i zmiany oznaczono jako potwierdzone. Sekcja 2 sprawdza dane z oczekiwanym
mapowaniem; wersję z drugiego roku test odtwarza z mapowania. Daty w teście są stałe i nic nie zależy od dzisiejszego dnia.

Uruchomienie:  py scripts/test_gminy_zmiany_2027.py
"""
import copy
import json
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
sys.stdout.reconfigure(encoding="utf-8")
from app import katalog_gmin as K                                    # noqa: E402

bledy = []
PRZED, PO = date(2026, 12, 31), date(2027, 1, 1)


def sprawdz(warunek, opis):
    print(("  OK   " if warunek else "  BLAD ") + opis)
    if not warunek:
        bledy.append(opis)


D = K.dane()
ZM = json.loads((ROOT / "backend/app/gminy_zmiany.json").read_text(encoding="utf-8"))
zmiany = ZM["zmiany"]
DWANASCIE = {"0418052": "Choceń", "0610042": "Milejów", "1415102": "Rzekuń", "1819012": "Czudec",
             "1820022": "Gorzyce", "1815052": "Wielopole Skrzyńskie", "1810072": "Żołynia",
             "2012012": "Bakałarzewo", "2012022": "Filipów", "2010052": "Mielnik",
             "3010032": "Kazimierz Biskupi", "3018042": "Kobyla Góra"}


def wersja_2027(gminy: dict) -> dict:
    """Słownik gmin taki, jakiego oczekujemy po aktualizacji danych na stan 2027."""
    g = copy.deepcopy(gminy)
    for z in zmiany:
        wpis = g.pop(z["kod_przed"])
        g[z["kod_po"]] = {**wpis, "nazwa": z["nazwa_po"], "rodzaj": z["rodzaj_po"]}
    return g


def wersja_2026(gminy: dict) -> dict:
    """Odwrotność wersja_2027: słownik ze stanem sprzed 1.01.2027 odtworzony z danych 2027."""
    g = copy.deepcopy(gminy)
    for z in zmiany:
        wpis = g.pop(z["kod_po"])
        g[z["kod_przed"]] = {**wpis, "nazwa": z["nazwa_przed"], "rodzaj": z["rodzaj_przed"]}
    return g


# 01.01.2027 słownik podmieniono na stan 2027 (PRG z 23.12.2026, TERC z 1.01.2027). Test
# działa na obu wersjach danych: wersję drugiego roku wylicza z mapowania zmian.
DANE_2027 = date.fromisoformat(D["stan_na"]) >= date(2027, 1, 1)
G26 = wersja_2026(D["gminy"]) if DANE_2027 else D["gminy"]


# ── 1. dane zmian ─────────────────────────────────────────────────────────────
print("1. Zmiany z rozporządzenia (gminy_zmiany.json)")
_potw = all(z["potwierdzone"] for z in zmiany)
sprawdz("poz. 1023" in ZM["zrodlo"]
        and (("POTWIERDZONE" in ZM["uwaga"]) if _potw else ("do potwierdzenia w TERC 2027" in ZM["uwaga"])),
        "źródło: Dz.U. 2026 poz. 1023; uwaga o kodach zgodna z polami „potwierdzone”")
sprawdz(len(zmiany) == 13 and all(z["od"] == "2027-01-01" for z in zmiany),
        "13 zmian (1 nazwa + 12 statusów), każda z datą obowiązywania 2027-01-01")
st = {z["kod_przed"]: z for z in zmiany if z["zmiana"] == "status"}
sprawdz({k: z["nazwa_przed"] for k, z in st.items()} == DWANASCIE, "12 gmin z § 3 pod właściwymi kodami")
sprawdz(all(z["kod_po"] == k[:6] + "3" and z["rodzaj_przed"] == 2 and z["rodzaj_po"] == 3
            and z["nazwa_po"] == z["nazwa_przed"] for k, z in st.items()),
        "§ 3: ten sam numer gminy, rodzaj 2 → 3, nazwa bez zmian")
ch = [z for z in zmiany if z["zmiana"] == "nazwa"]
sprawdz(len(ch) == 1 and ch[0]["kod_przed"] == ch[0]["kod_po"] == "0603032"
        and (ch[0]["nazwa_przed"], ch[0]["nazwa_po"]) == ("Chełm", "Pokrówka"),
        "§ 5: 0603032 Chełm → Pokrówka, kod bez zmian")
sprawdz(len({z["kod_przed"] for z in zmiany}) == 13 and len({z["kod_po"] for z in zmiany}) == 13,
        "żaden kod nie występuje w dwóch zmianach")
_kody12 = set(DWANASCIE) | {k[:6] + "3" for k in DWANASCIE}
sprawdz(sum(1 for k in D["gminy"] if k in _kody12) == 12
        and all(v["pow"] == k[:4] for k, v in D["gminy"].items() if k in _kody12),
        "gminy z § 3 nie zmieniają powiatu (12 w danych, każda w swoim powiecie)")
sprawdz("2415062" not in st and D["gminy"]["2415062"]["nazwa"] == "Gorzyce",
        "Gorzyce w pow. wodzisławskim (2415062) nie są objęte zmianą — tylko tarnobrzeskie 1820022")
sprawdz(len(ZM["granice_miedzy_powiatami"]["lista"]) == 4,
        "4 przesunięcia granic między powiatami odnotowane (geometria, nie przynależność gmin)")

# ── 2. zgodność danych z oczekiwanym mapowaniem ───────────────────────────────
print(f"2. Słownik gmin (stan na {D['stan_na']}) zgodny z oczekiwanym mapowaniem")
b = K.zgodnosc_ze_zmianami(D["gminy"], D["stan_na"])
sprawdz(not b, f"brak rozbieżności ({b[:3]})")
if date.fromisoformat(D["stan_na"]) >= PO:
    nie = [z["podstawa"] for z in zmiany if not z["potwierdzone"]]
    sprawdz(not nie, f"dane ze stanem 2027: każda zmiana potwierdzona w TERC 2027 ({nie})")
g27 = wersja_2027(G26)
if DANE_2027:
    sprawdz(g27 == D["gminy"], "dane 2027 = słownik 2026 po zastosowaniu mapowania zmian")
sprawdz(not K.zgodnosc_ze_zmianami(g27, "2027-01-01"), "oczekiwany słownik 2027 przechodzi sprawdzenie")
zly = copy.deepcopy(g27)
zly["0418054"] = zly.pop("0418053")
sprawdz(any("Choceń" in x for x in K.zgodnosc_ze_zmianami(zly, "2027-01-01")),
        "inny kod Chocenia w danych 2027 → rozbieżność wykryta")
zly = copy.deepcopy(g27)
zly["0603032"]["nazwa"] = "Pokrowka"
sprawdz(any("Pokrówka" in x for x in K.zgodnosc_ze_zmianami(zly, "2027-01-01")),
        "inna nazwa gminy 0603032 w danych 2027 → rozbieżność wykryta")
zly = copy.deepcopy(g27)
zly["1820022"] = G26["1820022"]
sprawdz(any("1820022" in x for x in K.zgodnosc_ze_zmianami(zly, "2027-01-01")),
        "stary kod Gorzyc obok nowego w danych 2027 → rozbieżność wykryta")
sprawdz(any("brak kodu" in x for x in K.zgodnosc_ze_zmianami(g27, "2026-12-31")),
        "dane po zmianie oznaczone stanem sprzed zmiany → rozbieżność wykryta")

# ── 3. TERC GUS (format CSV) ──────────────────────────────────────────────────
print("3. Odczyt pliku TERC GUS")
probka = ("﻿WOJ;POW;GMI;RODZ;NAZWA;NAZWA_DOD;STAN_NA\n06;;;;LUBELSKIE;województwo;2027-01-01\n"
          "06;03;;;chełmski;powiat;2027-01-01\n06;03;03;2;Pokrówka;gmina wiejska;2027-01-01\n"
          "06;62;;;Chełm;miasto na prawach powiatu;2027-01-01\n06;62;01;1;Chełm;gmina miejska;2027-01-01\n"
          "04;18;05;3;Choceń;gmina miejsko-wiejska;2027-01-01\n04;18;05;4;Choceń;miasto;2027-01-01\n"
          "04;18;05;5;Choceń;obszar wiejski;2027-01-01\n")
t, stan = K.gminy_z_terc(probka)
sprawdz(stan == "2027-01-01" and set(t) == {"0603032", "0662011", "0418053"}
        and t["0603032"]["nazwa"] == "Pokrówka" and t["0418053"]["rodzaj"] == 3,
        "TERC: gminy rodzajów 1–3, bez województw, powiatów i części 4/5")

# ── 4. Chełm przed i po 1.01.2027 — na obu wersjach danych ────────────────────
for nazwa_danych, dd in (("dane 2026", {**D, "gminy": G26, "stan_na": "2026-11-10"}),
                         ("dane 2027", {**D, "gminy": g27, "stan_na": "2027-01-01"})):
    print(f"4. Gmina Chełm → Pokrówka ({nazwa_danych})")
    sprawdz(K.kod_na_dzien("0603032", PO, dd) == "0603032" and K.ten_sam("0603032", "0603032", dd),
            "zapisany wybór 0603032 wskazuje tę samą jednostkę po zmianie")
    sprawdz(K.gmina("0603032", PRZED, dd)["nazwa"] == "Chełm"
            and K.etykieta("0603032", PRZED, dd) == "gmina Chełm (gmina wiejska, pow. chełmski)",
            "31.12.2026: „gmina Chełm (gmina wiejska, pow. chełmski)”")
    sprawdz(K.gmina("0603032", PO, dd)["nazwa"] == "Pokrówka"
            and K.etykieta("0603032", PO, dd) == "gmina Pokrówka (gmina wiejska, pow. chełmski)",
            "1.01.2027: „gmina Pokrówka (gmina wiejska, pow. chełmski)”")
    sprawdz(all(K.etykieta("0662011", d_, dd) == "miasto Chełm (miasto na prawach powiatu)" for d_ in (PRZED, PO)),
            "miasto Chełm 0662011 bez zmian przed i po")
    w = K.szukaj("Chełm", PO, dd)
    dokl = [(r["kod"], r["trafienie"]) for r in w if r["dokladne"]]
    sprawdz(dokl == [("0662011", "nazwa"), ("0603032", "dawna nazwa")]
            and [(r["kod"], r["trafienie"]) for r in w[:2]] == dokl,
            f"szukaj „Chełm” po zmianie: na górze miasto (nazwa), potem Pokrówka (dawna nazwa) — {dokl}")
    sprawdz(all(not r["dokladne"] and r["trafienie"] == "nazwa" for r in w[2:])
            and "Chełmno" in " ".join(r["etykieta"] for r in w[2:]),
            "dalej tylko gminy zaczynające się od „Chełm” (Chełmno, Chełmża…), bez aliasów")
    al = next((r for r in w if r["kod"] == "0603032"), {})
    sprawdz(al.get("etykieta", "").startswith("gmina Pokrówka") and al.get("dawniej") == "dawniej: gmina Chełm"
            and "miasto" not in al.get("etykieta", ""),
            "trafienie po dawnej nazwie pokazuje „gmina Pokrówka … dawniej: gmina Chełm”, nie miasto")
    sprawdz([r["kod"] for r in K.szukaj("chelm", PO, dd) if r["dokladne"]] == ["0662011", "0603032"],
            "„chelm” bez polskich znaków znajduje to samo")
    sprawdz(K.szukaj("chełmski", PO, dd) == [] and K.szukaj("powiat chełmski", PO, dd) == [],
            "nazwa powiatu nie trafia w żadną gminę")
    sprawdz([r["kod"] for r in K.szukaj("Pokrówka", PO, dd)] == ["0603032"]
            and K.szukaj("Pokrówka", PO, dd)[0]["trafienie"] == "nazwa",
            "„Pokrówka” po zmianie znajduje 0603032 jako nazwę")
    sprawdz(K.szukaj("Pokrówka", PRZED, dd) == [], "„Pokrówka” przed zmianą nic nie znajduje")
    sprawdz(sorted((r["kod"], r["trafienie"]) for r in K.szukaj("Chełm", PRZED, dd) if r["dokladne"])
            == [("0603032", "nazwa"), ("0662011", "nazwa")]
            and not any(r["trafienie"].startswith("dawn") for r in K.szukaj("Chełm", PRZED, dd)),
            "przed zmianą „Chełm” to dwie gminy pod własnymi nazwami, bez aliasów")

    # ── 5. dwanaście gmin z § 3 ────────────────────────────────────────────────
    print(f"5. Gminy wiejskie → miejsko-wiejskie ({nazwa_danych})")
    zle = []
    for stary, nazwa in DWANASCIE.items():
        nowy = stary[:6] + "3"
        ok = (K.kod_na_dzien(stary, PO, dd) == nowy and K.kod_na_dzien(nowy, PRZED, dd) == stary
              and K.kod_na_dzien(stary, PRZED, dd) == stary and K.ten_sam(stary, nowy, dd)
              and K.gmina(stary, PO, dd)["rodzaj"] == 3 and K.gmina(nowy, PRZED, dd)["rodzaj"] == 2
              and K.etykieta(stary, PO, dd).startswith(f"gmina {nazwa} (gmina miejsko-wiejska, pow. ")
              and K.etykieta(stary, PRZED, dd).startswith(f"gmina {nazwa} (gmina wiejska, pow. "))
        po_kodzie = K.szukaj(stary, PO, dd)
        ok = ok and [(r["kod"], r["trafienie"]) for r in po_kodzie] == [(nowy, "dawny kod")] \
            and po_kodzie[0]["dawniej"] == f"dawny kod TERC: {stary}"
        ok = ok and (nowy, "nazwa") in [(r["kod"], r["trafienie"]) for r in K.szukaj(nazwa, PO, dd)]
        ok = ok and K.szukaj(nowy, PRZED, dd) == []
        if not ok:
            zle.append(nazwa)
    sprawdz(not zle, f"zapisany kod 2026 → jednostka 2027, rodzaj i etykieta wg dnia, dawny kod jako alias ({zle})")
    gorz = K.szukaj("Gorzyce", PO, dd)
    sprawdz(sorted(r["kod"] for r in gorz) == ["1820023", "2415062"]
            and K.etykieta("2415062", PO, dd) == "gmina Gorzyce (gmina wiejska, pow. wodzisławski)",
            "Gorzyce: tarnobrzeskie miejsko-wiejskie (1820023), wodzisławskie dalej wiejskie (2415062)")

print()
if bledy:
    print(f"BŁĘDY: {len(bledy)}")
    for b_ in bledy:
        print("  -", b_)
    sys.exit(1)
print("Wszystko OK")
