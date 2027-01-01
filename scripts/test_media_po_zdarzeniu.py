# -*- coding: utf-8 -*-
"""Tytuł o następstwach albo komentarz nie podnosi wyniku (przegląd 01.01.2027).

Przegląd wszystkich 492 polskich artykułów z punktami (03.08–31.12.2026). Sześć żółtych
powiadomień nie wyszłoby bez błędnego artykułu. Dwa z nich (szkolenie 15.10, spotkanie
21.10) fuzja zerowała już wcześniej, reszta przechodziła:
  • 22.10 podkarpackie — „Dron z pakunkiem spadł w Lubaczowie. Komunikat Prokuratury…”,
  • 28.09 lubelskie    — „Polska zmienia procedury. Obcy obiekt będzie można zestrzelić…”,
  • 20.11 lubelskie    — „Nie do wszystkich przychodzą lub są opóźnione. Co dalej z alertami RCB?”.
Po prawdziwych zdarzeniach (20.11 Ch-101 w Nowym Lipowcu, 26–28.12 dron pod Hrubieszowem)
relacje z prokuratury, śledztwa i „dlaczego nie zestrzelono” punktowały lubelskie
jeszcze dwa–trzy dni.

Przy okazji wyszedł błąd w drugą stronę: znaczniki szukano jako zwykły podciąg, więc
„nie zawyly” trafiało w środek „w Lubli-NIE ZAWYLY syreny” i prawdziwa relacja
z alarmu w Lublinie liczyła się za 0 (17.09 TOK FM, 20.11 Kurier Lubelski).

Sprawdza też, że lista w frontend/engine.js jest taka sama jak w fuzji.

Uruchomienie: py scripts/test_media_po_zdarzeniu.py
"""
import json
import re
import sys
import types
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
sys.modules.setdefault("truststore", types.SimpleNamespace(inject_into_ssl=lambda: None))
_dotenv = types.ModuleType("dotenv")
_dotenv.load_dotenv = lambda *_a, **_k: None
sys.modules.setdefault("dotenv", _dotenv)
from app import fusion  # noqa: E402

sys.stdout.reconfigure(encoding="utf-8")
bledy = []


def sprawdz(warunek, opis):
    print(("  OK   " if warunek else "  BŁĄD ") + opis)
    if not warunek:
        bledy.append(opis)


def retro(tytul):
    return fusion._media_retrospective(
        {"source": "media", "event_type": "media_keywords", "title": f"Media: „{tytul}”"})


print("1. relacje po zdarzeniu i komentarze — zero (prawdziwe tytuły z historii)")
ZERO = [
    ("22.10 żółty podkarpackie", "Dron z pakunkiem spadł w Lubaczowie. Komunikat Prokuratury Okręgowej w Lublinie - Lublin112"),
    ("28.09 żółty lubelskie", "Polska zmienia procedury. Obcy obiekt będzie można zestrzelić bez wizualnej identyfikacji"),
    ("20.11 żółty lubelskie", "Nie do wszystkich przychodzą lub są opóźnione. Co dalej z alertami RCB?"),
    ("20.11", "Rosyjskie rakiety i dron wleciały do Polski. Wojsko wyjaśnia, dlaczego ich nie zestrzelono"),
    ("22.11", "Szczątki pocisków w trzech lokalizacjach. Prokuratura podsumowała działania służb"),
    ("23.11", "Trzy rosyjskie pociski spadły na terenie Polski. Prokuratura wszczęła śledztwo"),
    ("20.11", "Trzy rosyjskie obiekty spadły na Polskę. Donald Tusk mówi o możliwej prowokacji"),
    ("21.11", "Służby wracają na miejsce upadku rosyjskiej rakiety w Nowym Lipowcu"),
    ("27.12", "Upadek drona w powiecie hrubieszowskim. Na miejscu pracuje prokuratura [AKTUALIZACJA]"),
    ("28.12", "Upadek drona w powiecie hrubieszowskim. Dlaczego go nie zestrzelono? [ZDJĘCIA]"),
    ("22.10", "Obiekt latający znaleziony w Lubaczowie. Żandarmeria Wojskowa przekazała wstępne ustalenia"),
    ("16.09", "Dron zabezpieczony przez Żandarmerię Wojskową. Niebezpieczne elementy zostały zneutralizowane"),
    ("23.08", "Lubelskie. Przypadkowo uruchomiono syreny alarmowe. Urząd Wojewódzki wyjaśnia - Lublin24.pl"),
    ("23.08", "W Zamościu i kilku powiatach zawyły syreny alarmowe. Znamy przyczynę - Gazeta"),
    ("17.09", "630 syren zawyło na Lubelszczyźnie, ewakuowano 120 budynków. Wojewoda zapewnia, że procedury zadziałały"),
    ("04.08", "Nowa aplikacja to nie wszystko. Ekspertka radzi, jak przygotować się na sytuację kryzysową"),
    ("03.08", "Nie tylko syreny. Eksperci wskazują, jak powinno wyglądać ostrzeganie mieszkańców"),
    ("29.09", "Rosyjska presja na Polskę. Politolog o mapie potencjalnych celów ataków dronowych"),
    ("25.09", "Zagrożenie z powietrza – jak się zachować? Jest nowa instrukcja MSWiA"),
    ("29.10", "Rosyjski atak na dworzec. Konsulat Generalny Ukrainy w Lublinie złożył kondolencje"),
    ("01.09 Łeba → lubelskie", "Polskie myśliwce przechwyciły rosyjski samolot Ił-20. Maszyna pojawiła się w pobliżu Łeby"),
    ("23.12 Bałtyk", "Szef MON: rosyjski samolot rozpoznawczy przechwycony przez polskie myśliwce"),
    ("29.11 odwołanie", "Na Podkarpaciu zawyły syreny odwołujące zagrożenie z powietrza! - wBieszczady"),
    ("26.12 odwołanie", "PILNE! Rosyjski dron naruszył polską przestrzeń powietrzną. Alarm w Rzeszowie odwołany - Rzeszów Info"),
    ("20.11 odwołanie", "RCB odwołało zagrożenie atakiem z powietrza. Nowy alert trafił do mieszkańców Lubelszczyzny"),
    ("06.09", "Wojsko sprawdzało teren na wschód od Lublina do granicy państwa. Działania zakończyły się"),
    ("08.09", "Polska przestrzeń powietrzna bez naruszeń. Lotnisko w Lublinie wznowiło operacje"),
    ("13.11 awaria", "W Sokółce zawyły syreny. Prawdopodobnie to tylko awaria - iSokolka.eu"),
    ("16.10 hołd", "O godz. 18 zawyły syreny. Strażacy z Podkarpacia w hołdzie kolegom z Niska"),
    ("27.12 rocznica", "Poznań: Zawyły syreny, odezwały się kościelne dzwony"),
    ("18.11 ćwiczenia", "Zagrożenie bombowe w lubelskim szpitalu. Żołnierze i policjanci ćwiczyli ewakuację oddziału"),
    ("03.12 ćwiczenia", "Poznański „Mechanik” przećwiczył alarm powietrzny"),
    ("08.12 ćwiczenia", "Zawyły syreny, ewakuowano urząd. Gmina Braniewo sprawdzała gotowość"),
]
for kiedy, tytul in ZERO:
    sprawdz(retro(tytul), f"{kiedy}: {tytul[:70]}")

print("2. relacje z trwającego zdarzenia — liczą się dalej")
LICZY = [
    ("17.09 TOK FM — był 0 przez „lubli-NIE ZAWYLY”", "W Lublinie zawyły syreny. Jest alert RCB - TOK FM"),
    ("20.11 Kurier Lubelski — jak wyżej", "Ataki Rosji blisko Polski. W Lublinie zawyły syreny alarmowe - Kurier Lubelski"),
    ("miejscownik na -nie", "W Szczecinie zawyły syreny alarmowe"),
    ("miejscownik na -nie", "W Koszalinie zawyła syrena. Dron nad miastem"),
    ("pytanie w relacji na żywo", "TERAZ! Zawyły syreny alarmowe na Podkarpaciu. Co zrobić, gdy słyszymy taki sygnał?"),
    ("świeży upadek", "Niezidentyfikowany obiekt spadł w Nowym Lipowcu i zapalił się. Na miejsce udają się policyjni kontrterroryści"),
    ("świeży upadek", "Dron spadł pod Hrubieszowem. Służby na miejscu"),
    ("gołe „spotkanie” w relacji", "Spotkanie sztabu kryzysowego po ataku dronów na Lubelszczyznę"),
    ("„cwiczeni” nie w „ćwiczyli”", "Wojsko poderwało myśliwce. Zawyły syreny w Przemyślu"),
]
for kiedy, tytul in LICZY:
    sprawdz(not retro(tytul), f"{kiedy}: {tytul[:70]}")
# stare zaprzeczenia działają dalej — od początku słowa
sprawdz(retro("Syreny nie zawyły w dziesięciu powiatach"), "„nie zawyły” jako osobne słowa dalej zeruje")

print("3. frontend/engine.js ma te same listy")
js = (ROOT / "frontend" / "engine.js").read_text(encoding="utf-8")
m = re.search(r"^const MEDIA_RETROSPECTIVE_TITLE_MARKERS = (\[.*\]);$", js, re.M)
sprawdz(m is not None, "lista MEDIA_RETROSPECTIVE_TITLE_MARKERS w engine.js")
if m:
    lista_js = json.loads(m.group(1))
    brak = [x for x in fusion._MEDIA_RETROSPECTIVE_TITLE_MARKERS if x not in lista_js]
    nadmiar = [x for x in lista_js if x not in fusion._MEDIA_RETROSPECTIVE_TITLE_MARKERS]
    sprawdz(not brak and not nadmiar,
            f"lista identyczna (brak w JS: {brak[:5]}, nadmiar w JS: {nadmiar[:5]})")
m = re.search(r"^const MEDIA_END_TITLE_MARKERS = (\[.*?\]);", js, re.M | re.S)
if m:
    lista_js = json.loads(re.sub(r"\s+", " ", m.group(1)))
    sprawdz(sorted(lista_js) == sorted(fusion._MEDIA_END_TITLE_MARKERS), "MEDIA_END_TITLE_MARKERS identyczne")
else:
    sprawdz(False, "lista MEDIA_END_TITLE_MARKERS w engine.js")
sprawdz("title.includes(marker)" not in js, "engine.js nie szuka znaczników jako podciągu")

print()
if bledy:
    print(f"BŁĘDY: {len(bledy)}")
    sys.exit(1)
print("Wszystko OK")
