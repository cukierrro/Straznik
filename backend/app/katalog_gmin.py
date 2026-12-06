# -*- coding: utf-8 -*-
"""Katalog gmin z datą obowiązywania — 06.12.2026.

Słownik gmin (gminy_terc.json, PRG) + zmiany z rozporządzeń (gminy_zmiany.json).
Na razie NIE korzysta z niego żaden moduł serwera ani aplikacji; pilnuje tego
scripts/test_gminy_terc.py. Służy testom i przyszłemu wyborowi gminy w aplikacji.

Zasady:
  * Zapisany wybór to kod TERC z dnia zapisu. Jednostka pozostaje ta sama, gdy zmienia
    nazwę (gmina Chełm → Pokrówka od 1.01.2027) albo kod (gmina wiejska → miejsko-
    wiejska: zmienia się 7. cyfra). `kod_na_dzien` prowadzi stary kod do aktualnego.
  * Nazwa i rodzaj zależą od dnia: przed zmianą dawne, od dnia zmiany nowe.
  * Wyszukiwarka zna dawne nazwy i kody jako aliasy, ale wynik zawsze pokazuje
    aktualną nazwę i rodzaj jednostki — dawna „gmina Chełm” nie udaje miasta Chełm.
  * Katalog działa na obu wersjach danych: sprzed aktualizacji (PRG 2026) i po niej
    (TERC/PRG 2027). Brakujący wpis po jednej stronie zmiany jest odtwarzany z drugiej.
"""
import csv
import io
import json
import unicodedata
from datetime import date
from functools import lru_cache
from pathlib import Path

KATALOG = Path(__file__).resolve().parent
RODZAJE = {1: "gmina miejska", 2: "gmina wiejska", 3: "gmina miejsko-wiejska"}


@lru_cache(maxsize=1)
def dane() -> dict:
    """{"gminy": …, "stan_na": …, "zmiany": […], "powiaty": {TERC4: nazwa}}"""
    g = json.loads((KATALOG / "gminy_terc.json").read_text(encoding="utf-8"))
    z = json.loads((KATALOG / "gminy_zmiany.json").read_text(encoding="utf-8"))
    p = json.loads((KATALOG / "powiaty_prg.json").read_text(encoding="utf-8"))["powiaty"]
    return {"gminy": g["gminy"], "stan_na": g["stan_na"], "zmiany": z["zmiany"],
            "powiaty": {t: v["name"] for t, v in p.items()}}


def _dzien(d) -> date:
    if d is None:
        return date.today()
    return d if isinstance(d, date) else date.fromisoformat(d)


def fold(s: str) -> str:
    s = unicodedata.normalize("NFD", (s or "").lower())
    return " ".join("".join(c for c in s if not unicodedata.combining(c)).replace("ł", "l").split())


def _obowiazuje(z: dict, d: date) -> bool:
    return d >= date.fromisoformat(z["od"])


def kod_na_dzien(kod: str, dzien=None, d: dict | None = None) -> str:
    """Kod jednostki obowiązujący w danym dniu — także dla kodu zapisanego przed zmianą
    (albo po niej, gdy pytamy o dzień wcześniejszy)."""
    d, dz = d or dane(), _dzien(dzien)
    for z in d["zmiany"]:
        if kod in (z["kod_przed"], z["kod_po"]):
            kod = z["kod_po"] if _obowiazuje(z, dz) else z["kod_przed"]
    return kod


def ten_sam(kod_a: str, kod_b: str, d: dict | None = None) -> bool:
    """Czy dwa kody to ta sama jednostka (z uwzględnieniem zmian kodu)."""
    dz = date(2000, 1, 1)                        # sprowadzenie obu do najstarszej postaci
    return kod_na_dzien(kod_a, dz, d) == kod_na_dzien(kod_b, dz, d)


def gmina(kod: str, dzien=None, d: dict | None = None) -> dict | None:
    """Wpis jednostki w danym dniu: kod, nazwa, rodzaj, pow, woj (+ dawne nazwy/kody)."""
    d, dz = d or dane(), _dzien(dzien)
    kod = kod_na_dzien(kod, dz, d)
    zm = [z for z in d["zmiany"] if kod in (z["kod_przed"], z["kod_po"])]
    baza = d["gminy"].get(kod)
    if baza is None:                              # dane z drugiej strony zmiany
        for z in zm:
            inny = z["kod_przed"] if kod == z["kod_po"] else z["kod_po"]
            baza = d["gminy"].get(inny)
            if baza:
                break
    if baza is None:
        return None
    w = {"kod": kod, "nazwa": baza["nazwa"], "rodzaj": int(kod[-1]), "pow": kod[:4], "woj": kod[:2],
         "dawne_nazwy": [], "dawne_kody": [], "zmiany": []}
    for z in zm:
        if _obowiazuje(z, dz):
            w["nazwa"], w["rodzaj"] = z["nazwa_po"], z["rodzaj_po"]
            if z["nazwa_przed"] != z["nazwa_po"]:
                w["dawne_nazwy"].append(z["nazwa_przed"])
            if z["kod_przed"] != z["kod_po"]:
                w["dawne_kody"].append(z["kod_przed"])
        else:
            w["nazwa"], w["rodzaj"] = z["nazwa_przed"], z["rodzaj_przed"]
        w["zmiany"].append({k: z[k] for k in ("od", "podstawa", "zmiana", "potwierdzone")})
    return w


def etykieta(kod: str, dzien=None, d: dict | None = None) -> str:
    """„miasto Chełm (miasto na prawach powiatu)”, „gmina Pokrówka (gmina wiejska, pow. chełmski)”."""
    d = d or dane()
    w = gmina(kod, dzien, d)
    if w is None:
        return f"nieznana jednostka {kod}"
    pow_nazwa = d["powiaty"].get(w["pow"], w["pow"])
    if int(w["pow"][2:]) >= 61:
        return f"miasto {w['nazwa']} (miasto na prawach powiatu)"
    pow_krotko = pow_nazwa.replace("powiat ", "pow. ", 1)
    if w["rodzaj"] == 1:
        return f"miasto {w['nazwa']} ({pow_krotko})"
    return f"gmina {w['nazwa']} ({RODZAJE[w['rodzaj']]}, {pow_krotko})"


def szukaj(tekst: str, dzien=None, d: dict | None = None) -> list[dict]:
    """Gminy po nazwie (bez znaków diakrytycznych) albo po kodzie TERC (od 4 cyfr).
    Dawne nazwy i kody (zmiany już obowiązujące) też trafiają, z adnotacją „dawniej”.
    Kolejność: pełna nazwa, pełna dawna nazwa, początek nazwy, początek dawnej nazwy —
    „Chełm” daje najpierw miasto Chełm, potem gminę Pokrówka (dawniej Chełm), a dopiero
    dalej Chełmno, Chełmżę… Wynik: [{kod, etykieta, trafienie, dokladne, dawniej?}],
    trafienie: nazwa | dawna nazwa | kod | dawny kod."""
    d, dz = d or dane(), _dzien(dzien)
    q = fold(tekst)
    if not q or (q.isdigit() and len(q) < 4) or (not q.isdigit() and len(q) < 3):
        return []
    kody = set(d["gminy"]) | {z[k] for z in d["zmiany"] for k in ("kod_przed", "kod_po")}
    wyniki, widziane = [], set()
    for kod in sorted(kody):
        w = gmina(kod, dz, d)
        if w is None or w["kod"] in widziane:
            continue
        if q.isdigit():
            kandydaci = [("kod", w["kod"])] + [("dawny kod", k) for k in w["dawne_kody"]]
        else:
            kandydaci = [("nazwa", fold(w["nazwa"]))] + [("dawna nazwa", fold(n)) for n in w["dawne_nazwy"]]
        traf = [((0 if t == q else 2) + (0 if rodz in ("nazwa", "kod") else 1), rodz)
                for rodz, t in kandydaci if t.startswith(q)]
        if not traf:
            continue
        ranga, rodz = min(traf)
        widziane.add(w["kod"])
        r = {"kod": w["kod"], "etykieta": etykieta(w["kod"], dz, d), "trafienie": rodz,
             "dokladne": ranga < 2, "_ranga": ranga}
        if rodz == "dawna nazwa":
            r["dawniej"] = "dawniej: gmina " + ", ".join(w["dawne_nazwy"])
        elif rodz == "dawny kod":
            r["dawniej"] = "dawny kod TERC: " + ", ".join(w["dawne_kody"])
        wyniki.append(r)
    wyniki.sort(key=lambda r: (r["_ranga"], r["etykieta"]))
    for r in wyniki:
        del r["_ranga"]
    return wyniki


def zgodnosc_ze_zmianami(gminy: dict, stan_na: str, d: dict | None = None) -> list[str]:
    """Rozbieżności między nowymi danymi (słownik gmin w kształcie gminy_terc.json albo
    wczytany TERC) a zmianami oczekiwanymi z rozporządzeń. Pusta lista = zgodne.
    Dane ze stanem sprzed zmiany muszą mieć jednostkę w postaci „przed”, ze stanem od
    dnia zmiany — w postaci „po” (i nie mieć już starego kodu, gdy kod się zmienia)."""
    d = d or dane()
    dz, bledy = date.fromisoformat(stan_na), []
    for z in d["zmiany"]:
        po = _obowiazuje(z, dz)
        kod, nazwa, rodzaj = ((z["kod_po"], z["nazwa_po"], z["rodzaj_po"]) if po
                              else (z["kod_przed"], z["nazwa_przed"], z["rodzaj_przed"]))
        w = gminy.get(kod)
        opis = f"{z['podstawa']} {z['nazwa_przed']}"
        if w is None:
            bledy.append(f"{opis}: brak kodu {kod} w danych ze stanem {stan_na}")
            continue
        if w["nazwa"] != nazwa:
            bledy.append(f"{opis}: {kod} ma nazwę {w['nazwa']!r}, oczekiwano {nazwa!r}")
        if int(w["rodzaj"]) != rodzaj:
            bledy.append(f"{opis}: {kod} ma rodzaj {w['rodzaj']}, oczekiwano {rodzaj}")
        stary = z["kod_przed"] if po else z["kod_po"]
        if stary != kod and stary in gminy:
            bledy.append(f"{opis}: w danych ze stanem {stan_na} jest jeszcze kod {stary}")
    return bledy


def gminy_z_terc(tekst_csv: str) -> tuple[dict, str]:
    """Plik TERC GUS (CSV „;”, kolumny WOJ;POW;GMI;RODZ;NAZWA;NAZWA_DOD;STAN_NA) →
    słownik gmin rodzajów 1–3 w kształcie gminy_terc.json oraz data STAN_NA."""
    gminy, stany = {}, set()
    for w in csv.DictReader(io.StringIO(tekst_csv.lstrip("﻿")), delimiter=";"):
        if not (w.get("GMI") or "").strip() or (w.get("RODZ") or "").strip() not in ("1", "2", "3"):
            continue
        kod = w["WOJ"].strip() + w["POW"].strip() + w["GMI"].strip() + w["RODZ"].strip()
        gminy[kod] = {"nazwa": w["NAZWA"].strip(), "rodzaj": int(w["RODZ"]), "pow": kod[:4], "woj": kod[:2]}
        stany.add((w.get("STAN_NA") or "").strip())
    if len(stany) != 1:
        raise ValueError(f"TERC: oczekiwano jednej daty STAN_NA, jest {sorted(stany)}")
    return gminy, stany.pop()
