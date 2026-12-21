#!/usr/bin/env python3
"""Spójność dwóch silników fuzji: backend (Python, config.py) i aplikacja (engine.js).

Ta sama logika punktacji żyje w DWÓCH miejscach: na serwerze (domyślnie liczy
fuzję i wysyła push) oraz we wbudowanym silniku aplikacji (fallback, gdy serwer
jest niedostępny). Muszą liczyć identycznie — inaczej to samo zdarzenie dałoby
inny wynik na serwerze i w apce po przełączeniu na tryb wbudowany. KAŻDA różnica
progów, okna, wygaszania, kaskady, limitów źródeł czy punktów je rozjedzie.

Wcześniej test obejmował też natywną usługę pierwszoplanową w tle (Java:
Fusion.java/Sources.java) — WYCOFANĄ w 1.5.0 (alarmy przy zamkniętej aplikacji
dostarcza teraz push FCM, bez własnej fuzji po stronie natywnej).

Uruchomienie:  python scripts/test_spojnosc.py
"""
from __future__ import annotations

import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
ENGINE = (ROOT / "frontend/engine.js").read_text(encoding="utf-8")
CONFIG = (ROOT / "backend/app/config.py").read_text(encoding="utf-8")

bledy: list[str] = []


def sprawdz(nazwa: str, a, b) -> None:
    if a != b:
        bledy.append(f"{nazwa}: engine.js={a!r} ≠ config.py={b!r}")


def num(wzorzec: str, tekst: str, nazwa: str) -> float | None:
    m = re.search(wzorzec, tekst)
    if not m:
        bledy.append(f"nie znaleziono {nazwa} (wzorzec {wzorzec!r})")
        return None
    return float(m.group(1))


def slownik(wzorzec: str, tekst: str, nazwa: str) -> dict:
    m = re.search(wzorzec, tekst, re.S)
    if not m:
        bledy.append(f"nie znaleziono {nazwa}")
        return {}
    # klucz (z cudzysłowem lub bez) : liczba — pomija komentarze po wartości
    return {k: float(v) for k, v in re.findall(r'"?(\w+)"?\s*:\s*([\d.]+)', m.group(1))}


def lista(wzorzec: str, tekst: str, nazwa: str) -> list:
    m = re.search(wzorzec, tekst, re.S)
    if not m:
        bledy.append(f"nie znaleziono {nazwa}")
        return []
    return re.findall(r'"([^"]+)"', m.group(1))


# ── progi, okno, wygaszanie, kaskada ─────────────────────────────────────────
sprawdz("WINDOW", num(r"\bWINDOW_MIN\s*=\s*(\d+)", ENGINE, "WINDOW js"),
        num(r"FUSION_WINDOW_MIN\s*=\s*(\d+)", CONFIG, "WINDOW py"))
sprawdz("FULL_MIN", num(r"\bFULL_MIN\s*=\s*(\d+)", ENGINE, "FULL js"),
        num(r"FUSION_FULL_MIN\s*=\s*(\d+)", CONFIG, "FULL py"))
sprawdz("TH_ELEVATED", num(r"TH_ELEVATED\s*=\s*([\d.]+)", ENGINE, "elev js"),
        num(r"THRESHOLD_ELEVATED\s*=\s*([\d.]+)", CONFIG, "elev py"))
sprawdz("TH_HIGH", num(r"TH_HIGH\s*=\s*([\d.]+)", ENGINE, "high js"),
        num(r"THRESHOLD_HIGH\s*=\s*([\d.]+)", CONFIG, "high py"))
sprawdz("LEVEL_HOLD_MIN", num(r"\bLEVEL_HOLD_MIN\s*=\s*(\d+)", ENGINE, "hold js"),
        num(r"\nLEVEL_HOLD_MIN\s*=\s*(\d+)", CONFIG, "hold py"))
sprawdz("ETA_BUFFER", num(r"ETA_BUFFER_MIN\s*=\s*([\d.]+)", ENGINE, "eta buffer js"),
        num(r"NEPTUN_ETA_BUFFER_MIN\s*=\s*([\d.]+)", CONFIG, "eta buffer py"))
sprawdz("ETA_ELEVATED", num(r"ETA_ELEVATED_MIN\s*=\s*([\d.]+)", ENGINE, "eta yellow js"),
        num(r"NEPTUN_ETA_ELEVATED_MIN\s*=\s*([\d.]+)", CONFIG, "eta yellow py"))
sprawdz("ETA_HIGH", num(r"ETA_HIGH_MIN\s*=\s*([\d.]+)", ENGINE, "eta red js"),
        num(r"NEPTUN_ETA_HIGH_MIN\s*=\s*([\d.]+)", CONFIG, "eta red py"))
sprawdz("ETA_MIN_SOURCES", num(r"ETA_MIN_SOURCES\s*=\s*([\d.]+)", ENGINE, "eta src js"),
        num(r"NEPTUN_ETA_MIN_SOURCES\s*=\s*([\d.]+)", CONFIG, "eta src py"))
sprawdz("SPILLOVER_FACTOR", num(r"SPILLOVER_FACTOR\s*=\s*([\d.]+)", ENGINE, "spill js"),
        num(r"SPILLOVER_FACTOR\s*=\s*([\d.]+)", CONFIG, "spill py"))
sprawdz("SPILLOVER_MIN", num(r"SPILLOVER_MIN\s*=\s*([\d.]+)", ENGINE, "spillmin js"),
        num(r"SPILLOVER_MIN_SOURCE_SCORE\s*=\s*([\d.]+)", CONFIG, "spillmin py"))
sprawdz("SPILLOVER_MIN_CONTRIB",
        num(r"SPILLOVER_MIN_CONTRIB\s*=\s*([\d.]+)", ENGINE, "spillc js"),
        num(r"SPILLOVER_MIN_CONTRIBUTION\s*=\s*([\d.]+)", CONFIG, "spillc py"))
sprawdz("SPILLOVER_MAX_DEPTH", num(r"SPILLOVER_MAX_DEPTH\s*=\s*(\d+)", ENGINE, "depth js"),
        num(r"SPILLOVER_MAX_DEPTH\s*=\s*(\d+)", CONFIG, "depth py"))

# Źródła wyłącznie backendowe (brak kolektora w standalone/engine.js) — nie
# porównujemy ich w synchronie backend↔engine.
# „zapas” — żółty z zapasu obiektów w awarii NEPTUN-a (app/zapas_punkty.py), liczy go tylko serwer
_BACKEND_ONLY_CAPS = {"neighbours", "zapas"}
_BACKEND_ONLY_POINTS = {"neighbour_zone", "media_qra_wave"}

# ── limity wkładu jednej klasy źródła (kluczowe: bez tego historia i fuzja
#    sumowałyby surowe punkty, np. 4 rutynowe strefy PAŻP = fałszywe 4.0) ──────
sprawdz("SOURCE_CAPS", slownik(r"SOURCE_CAPS = \{(.*?)\}", ENGINE, "SOURCE_CAPS js"),
        {k: v for k, v in slownik(r"SOURCE_CAPS = \{(.*?)\}", CONFIG, "SOURCE_CAPS py").items()
         if k not in _BACKEND_ONLY_CAPS})

# ── punkty za sygnał ─────────────────────────────────────────────────────────
# 23.09.2026: poziomy alertu RCB, klucz czerwonego alarmu i fala obiektów muszą być
# takie same po obu stronach — inaczej tryb awaryjny zapalałby czerwony inaczej niż serwer.
sprawdz("RCB_LEVEL_POINTS", slownik(r"const RCB_LEVEL_POINTS = \{(.*?)\}", ENGINE, "poziomy js"),
        slownik(r"RCB_LEVEL_POINTS = \{(.*?)\}", CONFIG, "poziomy py"))
sprawdz("klucz czerwonego: ETA", num(r"RED_GATE_ETA_MIN = ([\d.]+)", ENGINE, "eta js"),
        num(r"RED_GATE_ETA_MIN = ([\d.]+)", CONFIG, "eta py"))
sprawdz("klucz czerwonego: km", num(r"RED_GATE_KM = ([\d.]+)", ENGINE, "km js"),
        num(r"RED_GATE_KM = ([\d.]+)", CONFIG, "km py"))
sprawdz("klucz czerwonego: niepewność pozycji rejonowej",
        num(r"RED_GATE_AREA_MAX_UNC_KM = ([\d.]+)", ENGINE, "rejonowa js"),
        num(r"RED_GATE_AREA_MAX_UNC_KM = ([\d.]+)", CONFIG, "rejonowa py"))
sprawdz("fala: liczba obiektów", num(r"WAVE_MIN = ([\d.]+)", ENGINE, "fala js"),
        num(r"NEPTUN_WAVE_MIN = ([\d.]+)", CONFIG, "fala py"))
sprawdz("fala: punkty", num(r"WAVE_POINTS = ([\d.]+)", ENGINE, "fala pkt js"),
        num(r"NEPTUN_WAVE_POINTS = ([\d.]+)", CONFIG, "fala pkt py"))
sprawdz("fala: zasięg km", num(r"WAVE_KM = ([\d.]+)", ENGINE, "fala km js"),
        num(r"NEPTUN_WAVE_KM = ([\d.]+)", CONFIG, "fala km py"))

sprawdz("POINTS", slownik(r"const POINTS = \{(.*?)\}", ENGINE, "POINTS js"),
        {k: v for k, v in slownik(r"\nPOINTS = \{(.*?)\n\}", CONFIG, "POINTS py").items()
         if k not in _BACKEND_ONLY_POINTS})

# ── kolejność województw (kaskada i indeksowanie zależą od kolejności) ────────
sprawdz("VOIVODESHIPS", lista(r"const VOIVODESHIPS = \[(.*?)\];", ENGINE, "voivs js"),
        lista(r"VOIVODESHIPS\s*=\s*\[(.*?)\]", CONFIG, "voivs py"))

# ── ściana wschodnia jako domyślny cel ───────────────────────────────────────
sprawdz("PRIORITY", sorted(lista(r"const PRIORITY_VOIVS = \[(.*?)\]", ENGINE, "prio js")),
        sorted(lista(r"PRIORITY_VOIVODESHIPS\s*=\s*\[(.*?)\]", CONFIG, "prio py")))

# ── korroboracja: cała klasa RSS NIE może sama osiągnąć progu ─────────────────
# Nawet wiele artykułów może opisywać jedno zdarzenie lub przepisywać tę samą
# depeszę. Żółty wymaga sygnału z innej klasy (RCB/RSO, NEPTUN, ADS-B, PAŻP…).
_th = num(r"THRESHOLD_ELEVATED\s*=\s*([\d.]+)", CONFIG, "próg elevated")
_media_pts = slownik(r"\nPOINTS = \{(.*?)\n\}", CONFIG, "POINTS py").get("media_keywords")
_media_cap = slownik(r"SOURCE_CAPS = \{(.*?)\}", CONFIG, "SOURCE_CAPS py").get("media")
if _th is not None and _media_pts is not None and _media_pts >= _th:
    bledy.append(f"media_keywords={_media_pts} ≥ próg {_th}: samotny artykuł "
                 "zaalarmuje (brak korroboracji)")
if _th is not None and _media_cap is not None and _media_cap >= _th:
    bledy.append(f"cap media={_media_cap} ≥ próg {_th}: same artykuły RSS mogą zaalarmować")

# ── krzywa odległości i podłoga przy granicy (obie strony muszą liczyć tak samo)
# Rozjazd tutaj oznaczałby, że ten sam obiekt dostaje inne punkty na serwerze
# i w trybie wbudowanym — a to wprost przekłada się na to, czy alarm padnie.
def _pary(wzorzec, tekst, nazwa):
    m = re.search(wzorzec, tekst, re.S)
    if not m:
        bledy.append(f"nie znaleziono {nazwa}")
        return []
    return [(float(a), float(b)) for a, b in
            re.findall(r"[\(\[]\s*([\d.]+)\s*,\s*([\d.]+)\s*[\)\]]", m.group(1))]

sprawdz("NEPTUN_DIST_CURVE",
        _pary(r"NEPTUN_DIST_CURVE = \[(.*?)\];", ENGINE, "krzywa js"),
        _pary(r"NEPTUN_DIST_CURVE = \((.*?)\)\s", CONFIG, "krzywa py"))
sprawdz("podłoga przy granicy (km)",
        num(r"NEAR_FLOOR_KM\s*=\s*([\d.]+)", ENGINE, "floor km js"),
        num(r"NEPTUN_NEAR_FLOOR_KM\s*=\s*([\d.]+)", CONFIG, "floor km py"))
sprawdz("podłoga przy granicy (pkt)",
        num(r"NEAR_FLOOR_POINTS\s*=\s*([\d.]+)", ENGINE, "floor pkt js"),
        num(r"NEPTUN_NEAR_FLOOR_POINTS\s*=\s*([\d.]+)", CONFIG, "floor pkt py"))
sprawdz("podłoga przy granicy (min. potwierdzeń)",
        num(r"NEAR_FLOOR_SOURCES\s*=\s*([\d.]+)", ENGINE, "floor src js"),
        num(r"NEPTUN_NEAR_FLOOR_SOURCES\s*=\s*([\d.]+)", CONFIG, "floor src py"))
sprawdz("podłoga dla dronów przy granicy (km)",
        num(r"BORDER_UAV_FLOOR_KM\s*=\s*([\d.]+)", ENGINE, "dron floor km js"),
        num(r"NEPTUN_BORDER_UAV_FLOOR_KM\s*=\s*([\d.]+)", CONFIG, "dron floor km py"))
sprawdz("podłoga dla dronów przy granicy (pkt)",
        num(r"BORDER_UAV_FLOOR_POINTS\s*=\s*([\d.]+)", ENGINE, "dron floor pkt js"),
        num(r"NEPTUN_BORDER_UAV_FLOOR_POINTS\s*=\s*([\d.]+)", CONFIG, "dron floor pkt py"))
sprawdz("podłoga dla dronów przy granicy (min. zgłoszeń)",
        num(r"BORDER_UAV_FLOOR_SOURCES\s*=\s*([\d.]+)", ENGINE, "dron floor src js"),
        num(r"NEPTUN_BORDER_UAV_FLOOR_SOURCES\s*=\s*([\d.]+)", CONFIG, "dron floor src py"))
sprawdz("podłoga dla dronów przy granicy (typy)",
        sorted(re.findall(r'"(\w+)"', re.search(r"BORDER_UAV_FLOOR_TYPES = \[(.*?)\]", ENGINE).group(1))),
        sorted(re.findall(r'"(\w+)"', re.search(r"NEPTUN_BORDER_UAV_FLOOR_TYPES = \((.*?)\)", CONFIG).group(1))))

# ── nazwy krajów bałtyckich w tytułach (18.10.2026: relacja ERR o Łotwie i
# Litwie liczyła się jako alarm w Estonii) — ta sama lista w rss_media i engine.js
RSS_MEDIA = (ROOT / "backend/app/collectors/rss_media.py").read_text(encoding="utf-8")
def _kraje(wzorzec, tekst, nazwa):
    m = re.search(wzorzec, tekst, re.S)
    if not m:
        bledy.append(f"nie znaleziono {nazwa}")
        return {}
    return {k: sorted(re.findall(r'"([^"]+)"', v)) for k, v in
            re.findall(r'"?(LT|LV|EE)"?\s*:\s*[\(\[]([^\)\]]*)[\)\]]', m.group(1))}
sprawdz("nazwy krajów bałtyckich",
        _kraje(r"const BALTIC_COUNTRY_MARKERS = \{(.*?)\};", ENGINE, "markery js"),
        _kraje(r"_BALTIC_COUNTRY_MARKERS = \{(.*?)\n\}", RSS_MEDIA, "markery py"))

# ── obrysy województw: silnik aplikacji przypisuje obiekt do każdego województwa
# w zasięgu tak jak serwer (1.7.97) — obrysy muszą być identyczne
import json as _json
sys.path.insert(0, str(ROOT / "backend"))
from app.voiv_points import VOIV_OUTLINE as _VO  # noqa: E402
_m = re.search(r"const VOIV_OUTLINE = (\{.*\});", (ROOT / "frontend/voiv-outline.js").read_text(encoding="utf-8"), re.S)
if not _m:
    bledy.append("nie znaleziono VOIV_OUTLINE w frontend/voiv-outline.js")
else:
    sprawdz("obrysy województw (voiv-outline.js ↔ voiv_points.py)",
            {k: [list(p) for p in v] for k, v in _json.loads(_m.group(1)).items()},
            {k: [list(p) for p in v] for k, v in _VO.items()})

# ── alarmy w obwodach UA: te same odległości i te same pasy wag ──────────────
def _oblasty(tekst, nazwa):
    """{obwód: {województwo: km}} z config.py albo engine.js."""
    m = re.search(r"UA_ALERT_OBLASTS = \{(.*?)\n\}", tekst, re.S)
    if not m:
        bledy.append(f"nie znaleziono UA_ALERT_OBLASTS ({nazwa})")
        return {}
    out = {}
    for oblast, cialo in re.findall(r'"([^"]+)":\s*\{([^}]*)\}', m.group(1)):
        out[oblast] = {v: float(km) for v, km in
                       re.findall(r'"?([a-z\u0105\u0107\u0119\u0142\u0144\u00f3\u015b\u017a\u017c-]+)"?:\s*(\d+)', cialo)}
    return out


sprawdz("UA_ALERT_OBLASTS", _oblasty(ENGINE, "engine.js"), _oblasty(CONFIG, "config.py"))
sprawdz("UA_ALERT_CURVE",
        _pary(r"UA_ALERT_CURVE = \[(.*?)\];", ENGINE, "krzywa UA js"),
        _pary(r"UA_ALERT_CURVE = \((.*?)\)\n", CONFIG, "krzywa UA py"))

# ── słowniki mediów: rozjazd = inne przypisanie artykułu na serwerze i w telefonie
def _hasla_woj(tekst, wzorzec, nazwa):
    """{województwo: posortowane hasła} z config.py albo engine.js."""
    m = re.search(wzorzec, tekst, re.S)
    if not m:
        bledy.append(f"nie znaleziono VOIV_KEYWORDS ({nazwa})")
        return {}
    return {woj: sorted(re.findall(r'"([^"]+)"', cialo))
            for woj, cialo in re.findall(r'"([^"]+)":\s*\[(.*?)\]', m.group(1), re.S)}


sprawdz("VOIV_KEYWORDS",
        _hasla_woj(ENGINE, r"const VOIV_KEYWORDS = \{(.*?)\};", "engine.js"),
        _hasla_woj(CONFIG, "VOIV_KEYWORDS = \\{(.*?)\\n\\}", "config.py"))
# Listy haseł (EXCLUDE/CRITICAL/AIR/EVENT) składają się w config.py z kilku
# pod-list przez `*SPLAT` i mają komentarze w środku, więc wyrażenie regularne
# ich nie ogarnie. Porównuje je dokładnie scripts/test_media_clear.py, który
# IMPORTUJE config zamiast czytać go jako tekst.
sprawdz("MEDIA_CLEAR",
        sorted(lista(r"const MEDIA_CLEAR = \[(.*?)\];", ENGINE, "odwołania js")),
        sorted(lista(r"MEDIA_CLEAR_KEYWORDS = \[(.*?)\]", CONFIG, "odwołania py")))
# 16.10.2026: weto bałtyckie (ćwiczenia, testy, wybory) — bez lustra tryb awaryjny
# punktowałby ćwiczenia w szkole, które serwer już odrzuca. Porównujemy listę
# z dosłownego przypisania; dopisek NEIGHBOUR_EXCLUDE_KEYWORDS dotyczy tylko serwera.
sprawdz("BALTIC_EXCLUDE",
        sorted(lista(r"const B_EXCLUDE = \[(.*?)\];", ENGINE, "weto bałtyckie js")),
        sorted(lista(r"BALTIC_EXCLUDE_KEYWORDS = \[(.*?)\]", CONFIG, "weto bałtyckie py")))

# 19.10.2026: artykuł O ALERCIE RCB i artykuł o końcu zagrożenia nie dają punktów,
# a informacja ponad alert (markery eskalacji) zostaje. Bez lustra tryb bez serwera
# i historia w aplikacji liczyłyby echa alertu, które serwer już zeruje.
FUSION = (ROOT / "backend/app/fusion.py").read_text(encoding="utf-8")
for nazwa, js, py in (
        ("RELAY_ESCALATION_MARKERS", r"const RELAY_ESCALATION_MARKERS = \[(.*?)\];",
         r"_RELAY_ESCALATION_MARKERS = \((.*?)\n\)"),
        ("MEDIA_ABOUT_RCB_MARKERS", r"const MEDIA_ABOUT_RCB_MARKERS = \[(.*?)\];",
         r"_MEDIA_ABOUT_RCB_MARKERS = \((.*?)\n\)"),
        ("MEDIA_END_TITLE_MARKERS", r"const MEDIA_END_TITLE_MARKERS = \[(.*?)\];",
         r"_MEDIA_END_TITLE_MARKERS = \((.*?)\n\)")):
    sprawdz(nazwa, sorted(lista(js, ENGINE, nazwa + " js")), sorted(lista(py, FUSION, nazwa + " py")))
for nazwa in ("RCB_MEDIA_ECHO_MIN", "RCB_MEDIA_ECHO_PO_MIN"):
    mj = re.search(nazwa + r" = (\d+)", ENGINE)
    mp = re.search(r"^" + nazwa + r" = (\d+)", CONFIG, re.M)
    sprawdz(nazwa, mj and mj.group(1), mp and mp.group(1))
# W1 (19.10.2026): obiekty NEPTUN nie wchodzą do podstawy przeniesienia — po obu stronach
sprawdz("W1: NEPTUN poza podstawą przeniesienia",
        'if (s.source !== "rcb" && s.source !== "neptun")' in ENGINE,
        'if s.get("source") not in ("rcb", "neptun"):' in FUSION)

# ── wynik ────────────────────────────────────────────────────────────────────
if bledy:
    print("ROZJAZD MIĘDZY SILNIKAMI (backend ↔ engine.js):")
    for b in bledy:
        print("  ✕", b)
    sys.exit(1)
print("OK — config.py (backend) i engine.js są spójne")
print("     (progi, okno, wygaszanie, kaskada, limity źródeł, punkty,")
print("      kolejność województw, ściana wschodnia, obwody UA)")
