# -*- coding: utf-8 -*-
"""Punkty GROTY, które stoją nie tam, gdzie mówi ich adres.

Dlaczego ten test istnieje
--------------------------
28.12.2026 wykaz PSP poprawił punkt OZO-187068C855E3 (ul. Babiogórska 15,
Bielsko-Biała), który dotąd leżał na 52.215933 / 19.134422 — w gminie
Krośniewice w łódzkiem, 268 km od własnego adresu i poza własnym
województwem. Nasza paczka niosła ten błąd w KAŻDYM wydaniu od 14.09.2026:
potok oznaczał go flagami `inne_woj` i `inna_gmina`, aplikacja pokazywała go
jako „Wątpliwy” — i nic nie zatrzymało go przed wydaniem, bo nikt tych flag
nie czytał. Komuś pod Krośniewicami GROTA pokazywała schronienie, którego tam
nie ma; komuś w Bielsku-Białej nie pokazywała go wcale.

Przy okazji wyszło, że 52.215933 / 19.134422 to u PSP pozycja zastępcza:
w wykazie z 28.12 siedzi na niej 18 punktów o adresach z siedmiu województw
(Lubawka, Gubin, Grójec, Oława, Nidzica, Krosno, Elbląg, Jabłoń Kościelna,
Choszczno). Żadne inne skupisko w wykazie nie miesza województw — pozostałe
to jeden duży obiekt z kilkoma wejściami.

Co sprawdza
-----------
1. Każdy punkt z flagą `inne_woj` musi być na liście ZNANE poniżej.
2. Każda pozycja, na której stoi co najmniej PROG_SKUPISKA punktów z więcej
   niż jedną podaną gminą, musi być na liście POZYCJE_ZASTEPCZE.

Flaga `inne_woj` musi przetrwać scalanie województw (tools/cala_polska.py w repo
Groty). Do 28.12.2026 ginęła 21 punktom, m.in. z Lubawki i Oławy, bo wygrywał zapis
z województwa podanego w wykazie, a nie z tego, w którym punkt leży.

Test pada też wtedy, gdy wpis z listy zniknął z paczki — żeby lista nie
zarastała i żeby poprawka PSP wymusiła spojrzenie. To nie jest ocena urzędu,
tylko kontrola danych, które wydajemy ludziom.

Uruchomienie:
  py scripts/test_grota_polozenie.py
"""
import json
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PACZKA = ROOT / "grota" / "data" / "polska.min.json"

PROG_SKUPISKA = 5

# Punkty, które PSP umieściło w innym województwie, niż same podają.
# Lista z wykazu z 28.12.2026, porównana tego dnia z mapą gdziesieukryc.pl — tam stoją
# w tych samych miejscach. Wpis zostaje, dopóki wykaz go nie poprawi.
ZNANE = {
    "OZO-07E494D83B72": "ul. Szkolna 2, Maniowy (Czorsztyn) — pozycja zastępcza PSP",
    "OZO-124CCD991D54": "ul. Plac Wolności 13, Lubawka (Lubawka) — pozycja zastępcza PSP",
    "OZO-202CF5EE8025": "ul. Plac Wolności 12, Lubawka (Lubawka) — pozycja zastępcza PSP",
    "OZO-2354B3FF972E": "ul. Poranna 12, Oława (Oława) — pozycja zastępcza PSP",
    "OZO-2E187758E3E7": "ul. Bolesława Chrobrego 16, Choszczno (Choszczno) — pozycja zastępcza PSP",
    "OZO-3235AA18AB9C": "ul. Naftowa 12, Krosno (Krosno) — pozycja zastępcza PSP",
    "OZO-4964B26A763A": "ul. Kolejowa 11, Jabłoń Kościelna (Nowe Piekuty) — pozycja zastępcza PSP",
    "OZO-4AA03872F11F": "ul. Bolesława Chrobrego 16, Choszczno (Choszczno) — pozycja zastępcza PSP",
    "OZO-4E3B71CB94F3": "ul. Konopnickiej Marii 2, Żychlin (Żychlin) — stoi w: gmina Nowy Duninów",
    "OZO-54F385ED5F26": "ul. Telefoniczna 15, Łódź-Widzew (Nieznana) — stoi w: gmina Glinojeck",
    "OZO-567CCDF12425": "ul. Malinowa 53, Barniewice (Żukowo) — stoi w: gmina Wiśniewo",
    "OZO-57BE0DA46A06": "ul. Widokowa 7, Nidzica (Nidzica) — pozycja zastępcza PSP",
    "OZO-65CB4829B530": "ul. Klonowa 8, Trzebnica (Trzebnica) — stoi w: gmina Tłuchowo",
    "OZO-6611AD3B3E1A": "ul. Bora-Komorowskiego Generała Tadeusza 3A, Tarnów (Tarnów) — stoi w: gmina Morawica",
    "OZO-6AF480AE1C26": "ul. Karowa 30, Elbląg (Elbląg) — pozycja zastępcza PSP",
    "OZO-6CC3445E9EA2": "ul. Bolesława Chrobrego 16, Choszczno (Choszczno) — pozycja zastępcza PSP",
    "OZO-808747C3B79C": "11, Bielica (Godkowo) — stoi w: gmina Sochaczew",
    "OZO-84C41DF91D51": "65, Żębocin (Proszowice) — stoi w: gmina Pawłów",
    "OZO-8BD1C9017A4B": "ul. Kosynierów 12, Gubin (Gubin) — pozycja zastępcza PSP",
    "OZO-917EC64BC5F7": "ul. Dworcowa 27, Lubawka (Lubawka) — pozycja zastępcza PSP",
    "OZO-92A56F83C112": "21, Wyżegi (Wielbark) — stoi poza granicami gmin z mapy",
    "OZO-937E24040287": "ul. Leśna 1, Dąbrówka (Kamień Krajeński) — stoi w: gmina Oborniki",
    "OZO-9E25923CE429": "ul. Dworcowa 27, Lubawka (Lubawka) — pozycja zastępcza PSP",
    "OZO-A0566B7D4D45": "ul. Dolna 6, Lubawka (Lubawka) — pozycja zastępcza PSP",
    "OZO-B1C0C188760E": "67, Rogowo (Rogowo) — stoi w: gmina Staroźreby",
    "OZO-B4FC13465ADC": "ul. Porzeczkowa 10, Zielona Góra (Zielona Góra) — stoi w: gmina Andrespol",
    "OZO-B55B3C7029A8": "ul. Bohaterów Getta 1, Siedlce (Siedlce) — stoi w: gmina Końskie",
    "OZO-BA36D964F885": "ul. Jantarowa 2, Koszalin (Koszalin) — stoi w: gmina Strzegowo",
    "OZO-BD383B29E289": "ul. Polna 3, Grójec (Grójec) — pozycja zastępcza PSP",
    "OZO-CAE1BFDEE222": "ul. Łagodna 13, Oława (Oława) — pozycja zastępcza PSP",
    "OZO-CE8F368FC8F6": "ul. Kusocińskiego 4, Wolsztyn (Wolsztyn) — stoi w: gmina Świeszyno",
    "OZO-E0AD8592FA1D": "31, Glinka (Braniewo) — stoi w: gmina Góra",
    "OZO-E0CDF24A666D": "ul. Dworcowa 8, Szczyrk (Szczyrk) — stoi w: gmina Niepołomice",
    "OZO-E121558208B0": "ul. Wspólna 3, Łaziska (Orońsko) — stoi w: Łaziska Górne",
    "OZO-E194CAFBF323": "ul. Świętego Ducha 6, Szczecin (Szczecin) — stoi w: gmina Stoczek",
    "OZO-E6CFDFBCC829": "26, Bielany (Błędów) — pozycja zastępcza PSP",
    "OZO-E8FD80E75762": "ul. Aleja Wojska Polskiego 4, Lubawka (Lubawka) — pozycja zastępcza PSP",
    "OZO-F44864F5AEFE": "117, Świniary (Drwinia) — stoi w: gmina Sorkwity",
}

# Pozycje, na których PSP stawia punkty, gdy nie umie znaleźć adresu.
# Klucz: (szerokość, długość) zaokrąglone do sześciu miejsc, jak w paczce.
POZYCJE_ZASTEPCZE = {
    (52.215933, 19.134422): "pozycja zastępcza PSP (gmina Krośniewice, łódzkie)",
}


def main():
    if not PACZKA.exists():
        print("BŁĄD: nie ma %s" % PACZKA)
        return 1
    d = json.loads(PACZKA.read_text(encoding="utf-8"))
    pola, flagi = d["pola"], d["flagi"]
    i_id, i_lat, i_lon = pola.index("id"), pola.index("lat"), pola.index("lon")
    i_adres, i_gmina, i_flagi = pola.index("adres"), pola.index("gmina"), pola.index("flagi")
    bit = flagi.index("inne_woj")

    bledy = []

    # 1. punkty w innym województwie niż podane
    widziane = set()
    for p in d["punkty"]:
        if not (p[i_flagi] >> bit & 1):
            continue
        ident = p[i_id]
        widziane.add(ident)
        if ident not in ZNANE:
            bledy.append(
                "NOWY punkt w innym województwie niż podaje: %s | %s | podana gmina: %s | "
                "pozycja %.6f %.6f\n    Obejrzyj go i dopisz do ZNANE albo ustal, czy paczka "
                "nie powinna go pominąć." % (ident, p[i_adres], p[i_gmina], p[i_lat] / 1e6, p[i_lon] / 1e6)
            )
    for ident, opis in sorted(ZNANE.items()):
        if ident not in widziane:
            bledy.append(
                "Znany punkt %s (%s) nie ma już flagi inne_woj — wykaz go poprawił albo "
                "punkt zniknął. Usuń go z ZNANE." % (ident, opis)
            )

    # 2. pozycje zastępcze: wiele punktów na jednej współrzędnej, różne gminy
    skupiska = defaultdict(list)
    for p in d["punkty"]:
        skupiska[(round(p[i_lat] / 1e6, 6), round(p[i_lon] / 1e6, 6))].append(p)
    znalezione = set()
    for poz, punkty in skupiska.items():
        if len(punkty) < PROG_SKUPISKA:
            continue
        gminy = {p[i_gmina] for p in punkty}
        if len(gminy) < 2:
            continue
        znalezione.add(poz)
        if poz not in POZYCJE_ZASTEPCZE:
            bledy.append(
                "NOWA pozycja zastępcza: %.6f %.6f — %d punktów z %d różnych gmin (%s).\n"
                "    Tak wygląda współrzędna, którą PSP wstawia zamiast nieznanego adresu. "
                "Sprawdź i dopisz do POZYCJE_ZASTEPCZE." % (
                    poz[0], poz[1], len(punkty), len(gminy),
                    ", ".join(sorted(gminy)[:5]))
            )
    for poz, opis in POZYCJE_ZASTEPCZE.items():
        if poz not in znalezione:
            bledy.append(
                "Znana pozycja zastępcza %.6f %.6f (%s) już nie zbiera punktów z wielu gmin. "
                "Usuń ją z POZYCJE_ZASTEPCZE." % (poz[0], poz[1], opis)
            )

    if bledy:
        print("ŹLE: położenie punktów w paczce z %s" % d.get("data_danych"))
        for b in bledy:
            print("  - %s" % b)
        return 1

    zastepcze = sum(len(skupiska[p]) for p in POZYCJE_ZASTEPCZE if p in skupiska)
    print("OK: paczka z %s — %d punktów; %d w innym województwie niż podane (znane), "
          "%d na znanych pozycjach zastępczych." % (
              d.get("data_danych"), len(d["punkty"]), len(widziane), zastepcze))
    return 0


if __name__ == "__main__":
    sys.exit(main())
