# -*- coding: utf-8 -*-
"""Punkty GROTY, które stoją nie tam, gdzie mówi ich adres, nie mogą trafić do wydania.

Dlaczego: do 28.12.2026 wydawaliśmy m.in. OZO-187068C855E3 (ul. Babiogórska 15, Bielsko-Biała),
który stał pod Krośniewicami, 268 km od swojego adresu. Potok oznaczał takie punkty flagą
`inne_woj`, ale nic ich nie zatrzymywało. 18 z nich stoi na jednej współrzędnej, 52.215933 / 19.134422,
którą PSP wstawia, gdy nie zna położenia. Od wykazu z 28.12.2026 potok (tools/cala_polska.py w repo
Groty) pomija punkty leżące ponad 5 km poza podanym województwem, a paczka niesie ich listę
w kluczu `pominiete`, żeby aplikacja umiała powiedzieć prawdę komuś, kto taki punkt zapisał.

Co sprawdza:
  1. w paczce nie ma punktu z flagą `inne_woj` spoza listy PRZY_GRANICY,
  2. żadna współrzędna nie zbiera wielu punktów z różnych gmin (nowa pozycja zastępcza),
  3. lista pominiętych istnieje, jest rozłączna z paczką i nie urosła nagle: skok znaczy, że
     pomylił się potok albo wykaz, i trzeba spojrzeć, zanim zniknie kawałek Polski.

Po każdym nowym wykazie obejrzeć docs/pominiete_polozenie.json w repo Groty.
"""
import json
import sys
from collections import defaultdict
from pathlib import Path

PACZKA = Path(__file__).resolve().parents[1] / "grota" / "data" / "polska.min.json"
PROG_SKUPISKA = 5
NAJWIECEJ_POMINIETYCH = 60          # 28.12.2026: 37

# Punkty z flagą inne_woj, które stoją dobrze: tuż przy granicy województw.
PRZY_GRANICY = {
    "OZO-92A56F83C112": "21, Wyżegi (Wielbark) — na budynku, 5 m od własnego adresu, na samej granicy",
}


def bledy_paczki(d):
    pola, flagi = d["pola"], d["flagi"]
    i = {n: pola.index(n) for n in ("id", "lat", "lon", "adres", "gmina", "flagi")}
    bit = flagi.index("inne_woj")
    bledy = []

    obce = {p[i["id"]]: p for p in d["punkty"] if p[i["flagi"]] >> bit & 1}
    for ident, p in obce.items():
        if ident not in PRZY_GRANICY:
            bledy.append(f"punkt w innym województwie niż podane: {ident} | {p[i['adres']]} | "
                         f"{p[i['lat']] / 1e6:.6f} {p[i['lon']] / 1e6:.6f} — pominąć w potoku albo, "
                         "jeśli stoi dobrze przy granicy, dopisać do PRZY_GRANICY")
    for ident, opis in PRZY_GRANICY.items():
        if ident not in obce:
            bledy.append(f"{ident} ({opis}) nie ma już flagi inne_woj — usunąć z PRZY_GRANICY")

    skupiska = defaultdict(list)
    for p in d["punkty"]:
        skupiska[(p[i["lat"]], p[i["lon"]])].append(p[i["gmina"]])
    for (lat, lon), gminy in skupiska.items():
        if len(gminy) >= PROG_SKUPISKA and len(set(gminy)) > 1:
            bledy.append(f"pozycja zastępcza {lat / 1e6:.6f} {lon / 1e6:.6f}: {len(gminy)} punktów "
                         f"z różnych gmin ({', '.join(sorted(set(gminy))[:5])})")

    pominiete = d.get("pominiete")
    if not isinstance(pominiete, dict):
        bledy.append("paczka nie ma listy `pominiete`")
    else:
        wspolne = set(pominiete) & {p[i["id"]] for p in d["punkty"]}
        if wspolne:
            bledy.append(f"punkty jednocześnie w paczce i na liście pominiętych: {sorted(wspolne)}")
        if len(pominiete) > NAJWIECEJ_POMINIETYCH:
            bledy.append(f"pominiętych {len(pominiete)}, dotąd najwyżej {NAJWIECEJ_POMINIETYCH} — obejrzeć listę")
        if any(not a for a in pominiete.values()):
            bledy.append("pominięty punkt bez adresu")
    return bledy


def main():
    d = json.loads(PACZKA.read_text(encoding="utf-8"))

    # test musi umieć paść: ta sama paczka z punktem z Bielska-Białej sprzed poprawki
    zly = [None] * len(d["pola"])
    for nazwa, w in (("id", "OZO-PROBA"), ("lat", 52215933), ("lon", 19134422), ("adres", "ul. Babiogórska 15, Bielsko-Biała"),
                     ("gmina", "Bielsko-Biała"), ("flagi", 1 << d["flagi"].index("inne_woj"))):
        zly[d["pola"].index(nazwa)] = w
    assert any("OZO-PROBA" in b for b in bledy_paczki({**d, "punkty": d["punkty"] + [zly]})), "test nie wykrywa błędnego punktu"

    bledy = bledy_paczki(d)
    if bledy:
        print(f"ŹLE: położenie punktów w paczce z {d.get('data_danych')}")
        for b in bledy:
            print("  -", b)
        return 1
    print(f"OK: paczka z {d['data_danych']}: {len(d['punkty'])} punktów, pominiętych {len(d['pominiete'])}, "
          f"przy granicy województw {len(PRZY_GRANICY)}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
