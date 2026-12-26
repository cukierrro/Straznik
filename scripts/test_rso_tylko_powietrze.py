"""Alert RCB z RSO podbija powiaty TYLKO przy zagrożeniu z powietrza (user 26.12.2026: „upewnij się,
że będzie łapał tylko zagrożenia z nalotów, żeby nie złapał innych, jak ostrzeżenie o opadach”).

RSO niesie wszystkie komunikaty RCB: opady, burze, upał, smog, powódź. Lista powiatów jest czytana
(powiaty.zapisz_rso) wyłącznie z wpisów, które przeszły filtr alertu powietrznego albo jego odwołania
(rso._process_item → _record_text). Tu pilnujemy:
  1. filtra: komunikaty pogodowe i inne z listą powiatów NIE są alertem powietrznym,
  2. tego, że dla nich nie powstaje lista powiatów ani sygnał,
  3. stopnia z treści (1 / 2 / 3) dla prawdziwych alertów w różnych zapisach listy.
Uruchom: python scripts/test_rso_tylko_powietrze.py
"""
import asyncio
import os
import sys
import tempfile

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
os.environ.setdefault("STRAZNIK_DATA_DIR", tempfile.mkdtemp())
sys.stdout.reconfigure(encoding="utf-8")

from app.collectors import rso  # noqa: E402

bledy = 0


def ok(war, opis):
    global bledy
    print(("  OK   " if war else "  BŁĄD ") + opis)
    if not war:
        bledy += 1


LISTA = "DOTYCZY: włodawski, łęczyński, świdnicki, Chełm, chełmski, krasnostawski, hrubieszowski"
INNE = [
    "UWAGA! UWAGA! UWAGA! Intensywne opady deszczu. Możliwe podtopienia. " + LISTA,
    "UWAGA! UWAGA! UWAGA! Ostrzeżenie przed burzami z gradem i silnym wiatrem. " + LISTA,
    "Alert RCB: upał do 35°C. Pij dużo wody, unikaj słońca. " + LISTA,
    "UWAGA! Zła jakość powietrza. Ogranicz przebywanie na zewnątrz. " + LISTA,
    "UWAGA! UWAGA! UWAGA! Wysoki stan wód na rzekach. Zagrożenie powodziowe. " + LISTA,
    "Alert RCB: intensywne opady śniegu i zawieje. Unikaj podróży. Dotyczy powiatów: chełmski, hrubieszowski",
]
print("1. Komunikaty RCB inne niż zagrożenie z powietrza — nie są alertem powietrznym")
for t in INNE:
    # z tytułem „ALERT RCB”, jak w kanale RSO — pochodzenie spełnione, brak kontekstu powietrznego
    ok(not rso._is_rcb_air_alert(f"ALERT RCB ALERT RCB {t}", "ALERT RCB ALERT RCB"), "nie alert powietrzny: „" + t[:46] + "…”")

PRAWDZIWE = [
    ("UWAGA! UWAGA! UWAGA! Zagrożenie atakiem z powietrza. Znajdź bezpieczne miejsce.\r\n"
     "Stosuj się do poleceń służb. Oczekuj dalszych komunikatów. " + LISTA, 3),
    ("UWAGA! Rosyjski atak powietrzny na Ukrainie. Sytuacja jest monitorowana. Podniesiono gotowość "
     "Systemu Obrony Powietrznej RP. Oczekuj dalszych komunikatów. " + LISTA + ".", 1),
    ("Alert RCB: zmasowany atak z powietrza na Ukrainę. Dotyczy powiatów: chełmski, hrubieszowski.", 2),
]
print("2. Prawdziwe alerty powietrzne — rozpoznane, stopień z treści")
for t, st in PRAWDZIWE:
    # kolektor sprawdza pochodzenie na tytule + skrócie + treści (rso._process_item), tak samo tutaj
    ok(rso._is_rcb_air_alert(f"ALERT RCB - ROZPOCZĘCIE ALERT RCB - ROZPOCZĘCIE {t}", "ALERT RCB - ROZPOCZĘCIE ALERT RCB - ROZPOCZĘCIE"),
       "alert powietrzny: „" + t[:46] + "…”")
    ok(rso.rcb_level(f"ALERT RCB - ROZPOCZĘCIE {t}") == st, f"stopień {st}: „{t[:40]}…”")

print("3. Pogodowy wpis z listą powiatów nie zostawia listy ani sygnału")
zapisane = []
rso._record_text = lambda it, kind: zapisane.append((it.get("id"), kind))     # tu woła się powiaty.zapisz_rso


async def przebieg():
    wyniki = []
    for n, t in enumerate(INNE):
        it = {"id": 900000 + n, "title": "ALERT RCB", "shortcut": "ALERT RCB", "content": t,
              "provinces": {"3": {"name": "Lubelskie"}}, "valid_from": "2026-12-26 21:00:00", "valid_to": "2099-12-31 23:59:00"}
        wyniki.append(await rso._process_item(it))
    return wyniki


wyniki = asyncio.run(przebieg())
ok(not any(wyniki), "żaden wpis pogodowy nie jest aktywnym alertem powietrznym")
ok(zapisane == [], "dla wpisów pogodowych nie odczytano treści ani listy powiatów (powiaty.zapisz_rso)")

print("\nWszystko OK" if not bledy else f"\nBŁĘDY: {bledy}")
sys.exit(1 if bledy else 0)
