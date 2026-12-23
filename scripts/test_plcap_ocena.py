# -*- coding: utf-8 -*-
"""Komunikaty nowego systemu RCB (alarm.gov.pl, PL-CAP) — ocena w cieniu i reguły RSO (23.12.2026).

Treści to prawdziwe komunikaty RCB z 20–21.12.2026 (skrócone listy powiatów). Reguły RSO
zgadują po słowach i na tych komunikatach przegapiały „Możliwe zagrożenie z powietrza
(drony)” oraz WSZYSTKIE odwołania, a odwołanie „ODWOŁANIE: Zagrożenie atakiem z powietrza”
dostawało etap „action”. PL-CAP czytamy więc po polach. Sprawdzamy:
1. P1 alert = poziom 3 (4,5 pkt), P2 „drony” = poziom 1 (1,5 pkt);
2. oba rodzaje odwołań (Cancel z `references` i osobny Alert „Odwołanie ostrzeżenia…”
   ze spo13Closure=notice) = odwołanie, 0 pkt — nigdy poziom 3;
3. województwa i powiaty z kodów TERYT, odwoływany identyfikator z `references`;
4. inne zdarzenia (burza, zagrożenie militarne) — bez oceny powietrznej;
5. reguły RSO: odwołanie z pełną nazwą nadawcy rozpoznane, etap „clear”, a żywy alert
   z „obowiązuje do odwołania” nie dostaje etapu „clear”;
6. ocena NIE tworzy sygnałów — kolektor zostaje w trybie cienia.

Uruchomienie: py scripts/test_plcap_ocena.py
"""
import json
import logging
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
sys.stdout.reconfigure(encoding="utf-8")
logging.disable(logging.CRITICAL)

from app.collectors import plcap, rso  # noqa: E402

POWIATY = [{"valueName": "TERC-POW", "value": "1801"}, {"valueName": "TERC-POW", "value": "1802"},
           {"valueName": "TERC-GMI", "value": "1861011"}]
RCB = "RZĄDOWE CENTRUM BEZPIECZEŃSTWA"
P1 = {"identifier": "PL-CAP-RCB-20261221T093435-C411B49D", "capStatus": "Actual", "msgType": "Alert",
      "priority": "P1", "eventCode": "SECURITY-AIR", "event": "Zagrożenie atakiem z powietrza",
      "headline": "Zagrożenie atakiem z powietrza", "senderName": RCB, "geocodes": POWIATY,
      "shortMessage": "podkarpackie (25 powiatow). Zagrozenie z powietrza. Natychmiast schron sie w budynku, z dala od okien.",
      "description": "UWAGA! UWAGA! UWAGA! Zagrożenie atakiem z powietrza. Znajdź bezpieczne miejsce. "
                     "Stosuj się do poleceń służb. Oczekuj dalszych komunikatów. Obszar: podkarpackie.",
      "instruction": "Jesteś w budynku: • Jeżeli jest punkt schronienia, idź tam."}
P1_CANCEL = {**P1, "identifier": "PL-CAP-RCB-20261221T093715-DADF1543", "msgType": "Cancel", "priority": "P4",
             "spo13Closure": "sync", "headline": "ODWOŁANIE: Zagrożenie atakiem z powietrza",
             "shortMessage": "ODWOLANIE: podkarpackie (25 powiatow). Zagrozenie z powietrza. Natychmiast schron sie w budynku, z dala od okien.",
             "description": "Komunikat odwołany przez nadawcę.",
             "instruction": "Zagrożenie ustąpiło. Odwołanie wcześniejszego komunikatu.",
             "references": "rcb-pl.alarm.gov.pl,PL-CAP-RCB-20261221T093435-C411B49D,2026-12-21T09:34:35+01:00"}
P1_NOTICE = {**P1, "identifier": "PL-CAP-RCB-20261221T093717-E60F5AAF", "priority": "P2",
             "spo13Closure": "notice", "event": "Odwołanie ostrzeżenia przed atakiem z powietrza",
             "headline": "Odwołanie ostrzeżenia przed atakiem z powietrza",
             "shortMessage": "podkarpackie (25 powiatow). Odwolano ostrzezenie przed atakiem z powietrza.",
             "description": "UWAGA! Odwołano ostrzeżenie przed atakiem z powietrza tylko na wskazanym obszarze.",
             "instruction": "Wróć do swoich zwykłych zajęć, o ile służby nie przekazały innych instrukcji."}
P2 = {**P1, "identifier": "PL-CAP-RCB-20261220T193353-0AE7A36A", "priority": "P2",
      "event": "Możliwe zagrożenie z powietrza (drony)", "headline": "Możliwe zagrożenie z powietrza (drony)",
      "geocodes": [{"valueName": "TERC-POW", "value": "1401"}],
      "shortMessage": "mazowieckie (42 powiaty). Mozliwe zagrozenie z powietrza. Reaguj na sygnaly alarmowe i komunikaty sluzb.",
      "description": "UWAGA! Rosyjski atak powietrzny na Ukrainie. Sytuacja jest monitorowana. Podniesiono "
                     "gotowość Systemu Obrony Powietrznej RP. Oczekuj dalszych komunikatów.",
      "instruction": "• Przygotuj się na kolejne informacje. • Możesz usłyszeć sygnał alarmowy."}
P2_CANCEL = {**P2, "msgType": "Cancel", "priority": "P4", "spo13Closure": "sync",
             "headline": "ODWOŁANIE: Możliwe zagrożenie z powietrza (drony)",
             "description": "Komunikat odwołany przez nadawcę.",
             "instruction": "Zagrożenie ustąpiło. Odwołanie wcześniejszego komunikatu.",
             "references": "rcb-pl.alarm.gov.pl,PL-CAP-RCB-20261220T193353-0AE7A36A,2026-12-20T19:33:53+01:00"}
BURZA = {**P1, "eventCode": "MET-BURZA", "priority": "P2", "headline": "Burza — województwo mazowieckie"}
MILITARNE = {**P1, "eventCode": "SECURITY-MIL", "headline": "Zagrożenie militarne — gmina Drohiczyn"}

bledy = []


def ok(warunek, opis):
    print(("OK   " if warunek else "BŁĄD ") + opis)
    if not warunek:
        bledy.append(opis)


def ocen(surowy):
    w = plcap.parse_detail(json.dumps(surowy).encode())
    w["testowy"] = plcap.is_test(w)
    return plcap.ocena(w)


o = ocen(P1)
ok(o["rodzaj"] == "alert" and o["poziom"] == 3 and o["punkty"] == 4.5, "P1 „Zagrożenie atakiem” = poziom 3, 4,5 pkt")
ok(o["wojewodztwa"] == ["podkarpackie"] and o["powiaty"] == ["1801", "1802", "1861"],
   "województwo i powiaty z kodów TERYT (kod gminy też wskazuje swój powiat)")
o = ocen(P2)
ok(o["rodzaj"] == "alert" and o["poziom"] == 1 and o["punkty"] == 1.5, "P2 „Możliwe zagrożenie (drony)” = poziom 1")
ok(o["wojewodztwa"] == ["mazowieckie"], "P2: mazowieckie")
for nazwa, sur, odwoluje in (("Cancel P1", P1_CANCEL, ["PL-CAP-RCB-20261221T093435-C411B49D"]),
                             ("osobne „Odwołanie ostrzeżenia…”", P1_NOTICE, []),
                             ("Cancel P2", P2_CANCEL, ["PL-CAP-RCB-20261220T193353-0AE7A36A"])):
    o = ocen(sur)
    ok(o["rodzaj"] == "odwolanie" and o["poziom"] == 0 and o["punkty"] == 0.0, f"{nazwa} = odwołanie, 0 pkt")
    ok(o["odwoluje"] == odwoluje, f"{nazwa}: odwoływany identyfikator z `references`")
ok(ocen({**P1, "headline": "ODWOŁANIE: Zagrożenie atakiem z powietrza"})["poziom"] == 0,
   "nagłówek „ODWOŁANIE: …” bez pól odwołania i tak nie daje poziomu 3")
ok(ocen(BURZA) is None and ocen(MILITARNE) is None, "burza i zagrożenie militarne — bez oceny powietrznej")
ok(ocen({**P1, "capStatus": "Exercise"})["testowy"] is True, "ćwiczenie oznaczone jako testowe")
ok(plcap.odwolywane("a,b c,PL-X,2026 zle") == ["b", "PL-X"], "references: kilka trójek, śmieci pominięte")


def rso_item(sur, z_nadawca=True):
    return {"title": sur["headline"], "shortcut": sur["shortMessage"],
            "content": f"{sur['description']} {sur['instruction']}" + (f" {RCB}" if z_nadawca else "")}


for nazwa, sur in (("Cancel P1", P1_CANCEL), ("osobne odwołanie", P1_NOTICE), ("Cancel P2", P2_CANCEL)):
    it = rso_item(sur)
    pelny = " ".join(it.values())
    ok(rso._is_rcb_air_cancellation(it), f"RSO: {nazwa} z nazwą nadawcy = odwołanie")
    ok(not rso._is_rcb_air_alert(pelny, f"{it['title']} {it['shortcut']}"), f"RSO: {nazwa} nie jest nowym alertem")
    ok(rso.alert_stage(pelny) == "clear", f"RSO: {nazwa} ma etap „clear”, nie „action”")
it = rso_item(P2)
ok(rso._is_rcb_air_alert(" ".join(it.values()), f"{it['title']} {it['shortcut']}"),
   "RSO: „Możliwe zagrożenie (drony)” z nazwą nadawcy = alert RCB")
ok(rso.alert_stage(" ".join(it.values())) == "monitor", "RSO: „Możliwe zagrożenie” ma etap „monitor”")
ok(rso.alert_stage("alert rcb. uwaga! zagrożenie atakiem z powietrza. obowiązuje do odwołania.") == "action",
   "RSO: żywy alert z „obowiązuje do odwołania” nie dostaje etapu „clear”")
it = rso_item(P1)
ok(rso._is_rcb_air_alert(" ".join(it.values()), f"{it['title']} {it['shortcut']}")
   and rso.rcb_level(" ".join(it.values())) == 3, "RSO: P1 nadal alert poziomu 3")

zrodlo = (ROOT / "backend/app/collectors/plcap.py").read_text(encoding="utf-8")
ok("db.insert" not in zrodlo and "add_signal" not in zrodlo and "notify" not in zrodlo,
   "kolektor PL-CAP nie tworzy sygnałów ani powiadomień (tryb cienia)")

print(f"\n{'Wszystko OK' if not bledy else f'BŁĘDY: {len(bledy)}'}")
sys.exit(1 if bledy else 0)
