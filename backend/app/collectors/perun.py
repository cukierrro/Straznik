"""PERUN — zapasowe źródło dronów od partnera, TRYB CIENIA (05.12.2026).

Ustalenie z userem (14.11 i 05.12.2026): najpierw 2–3 tygodnie samego zapisu
i porównania z NEPTUN-em. Ten moduł NIGDY nie tworzy sygnałów, nie dokłada
punktów, nie rysuje niczego na mapie i nie wysyła powiadomień — pisze wyłącznie
do dziennika obserwacji (obserwacje.db, moduł stealth) i do /api/health.

Dane pochodzą od jednej osoby (parser wiadomości kanałów obserwacyjnych,
geokodowanie z nazw miejscowości), więc traktujemy je jak niezaufane:
- odpowiedź najwyżej PERUN_MAX_BYTES, czas 10 s, bez przekierowań, tylko https;
- każdy obiekt przechodzi walidację typów i zakresów, napisy są przycinane,
  obiekty spoza zakresu odrzucane i liczone;
- JSON parsujemy zwykłym json.loads — żadnego wykonywania treści.
Klucz idzie wyłącznie w nagłówku X-Api-Key i nie trafia do logu ani statusu.

Co zapisujemy:
- perun_obiekt          — pierwsze pojawienie się obiektu (pozycja, typ, odległość
                          od Polski, czy NEPTUN miał wtedy obiekt w pobliżu);
- perun_wyprzedzenie    — obiekt, którego NEPTUN nie miał, a potem pojawił się
                          w pobliżu: o ile sekund PERUN był wcześniej (albo że
                          NEPTUN nie dogonił go przez 45 min);
- perun_minuta          — raz na minutę: liczby obiektów obu źródeł, zgodność
                          i obiekty do 150 km od Polski.
"""
import asyncio
import json
import logging
import math
import time
from datetime import datetime, timezone

import httpx

from .. import config, geo, stealth
from . import neptun

log = logging.getLogger("perun")

LAT_RANGE = (40.0, 60.0)        # od Morza Czarnego po Bałtyk
LON_RANGE = (12.0, 45.0)        # od zachodu Polski po wschód Ukrainy
MAX_OBJECTS = 2000
SLAD_MAX = 10
NEAR_PL_KM = 150.0
PENDING_MAX_S = 45 * 60

status = {"enabled": False, "mode": "shadow", "ok": False, "last": None, "error": None, "wlasne": 0,
          "http": None, "fail_streak": 0, "objects": 0, "rejected": 0, "rejected_total": 0,
          "matched": 0, "unmatched": 0, "neptun_bez_perun": 0, "leads": 0}

_first_seen: dict[str, float] = {}
ostatnie: dict[str, dict] = {}      # ostatni odczyt po id — dla weryfikatora
_pending: dict[str, dict] = {}
_last_minute = ""


class PerunError(Exception):
    pass


def configured() -> bool:
    return bool(config.PERUN_ENABLED and config.PERUN_API_KEY
                and config.PERUN_URL.startswith("https://"))


def _scrub(text: str) -> str:
    key = config.PERUN_API_KEY
    return text.replace(key, "***") if key else text


def _num(v, lo: float, hi: float) -> float | None:
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return None
    v = float(v)
    return v if math.isfinite(v) and lo <= v <= hi else None


def _str(v, maxlen: int = 80) -> str | None:
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        v = str(v)
    if not isinstance(v, str):
        return None
    v = " ".join(v.split())
    return v[:maxlen] or None


POZYCJE = ("miejsce", "szacunek", "cel")


def _ms(v) -> int | None:
    """Milisekundy epoki (UTC). PERUN wysyła liczbę; napis z samych cyfr też przyjmujemy."""
    if isinstance(v, str) and v.strip().isdigit():
        v = int(v.strip())
    n = _num(v, 1.5e12, 2.5e12)        # 2017–2049 — nic poza tym nie jest czasem wiadomości
    return int(n) if n is not None else None


def _punkt(v) -> dict | None:
    """{lat, lon, t, t0, nazwa} z pól „miejsce” i „cel” (11.12.2026) — albo None.

    t  — czas OSTATNIEJ wiadomości o tym miejscu (ms UTC, czas publikacji w kanale),
    t0 — czas PIERWSZEJ; przy punkcie wstrzymanym do potwierdzenia t − t0 = koszt wstrzymania.
    """
    if not isinstance(v, dict):
        return None
    lat, lon = _num(v.get("lat"), *LAT_RANGE), _num(v.get("lon"), *LON_RANGE)
    if lat is None or lon is None:
        return None
    return {"lat": round(lat, 4), "lon": round(lon, 4), "t": _ms(v.get("t")), "t0": _ms(v.get("t0")),
            "nazwa": _str(v.get("nazwa"))}


def normalize(item) -> dict | None:
    """Jeden obiekt z API albo None, gdy nie przechodzi walidacji."""
    if not isinstance(item, dict):
        return None
    oid = _str(item.get("id"), 64)
    lat = _num(item.get("lat"), *LAT_RANGE)
    lon = _num(item.get("lon"), *LON_RANGE)
    if oid is None or lat is None or lon is None:
        return None
    ile = item.get("ile")
    ile = int(ile) if isinstance(ile, int) and not isinstance(ile, bool) and 1 <= ile <= 500 else 1
    slad = []
    surowy = item.get("slad")
    if isinstance(surowy, list):
        for p in surowy[-SLAD_MAX:]:
            if isinstance(p, dict):
                pl, po = _num(p.get("lat"), *LAT_RANGE), _num(p.get("lon"), *LON_RANGE)
                if pl is not None and po is not None:
                    slad.append([round(pl, 4), round(po, 4), _str(p.get("t") or p.get("ts"), 32)])
    zrodla = item.get("zrodla")
    if isinstance(zrodla, list):
        nazwy = [n for n in (_str(z, 60) for z in zrodla[:20]) if n]
        liczba = len(zrodla)
    else:
        nazwy = []
        liczba = int(zrodla) if isinstance(zrodla, int) and not isinstance(zrodla, bool) and 0 <= zrodla <= 1000 else None
    pewnosc = item.get("pewnosc")
    pewnosc = _str(pewnosc, 20) if not isinstance(pewnosc, (int, float)) else _num(pewnosc, 0, 100)
    return {
        "id": oid, "typ": _str(item.get("typ"), 40) or "nieznany",
        "lat": round(lat, 4), "lon": round(lon, 4),
        "kurs": _num(item.get("kurs"), 0, 360),
        "predkosc_kmh": _num(item.get("predkosc_kmh"), 0, 1500),
        "ile": ile, "obwod": _str(item.get("obwod")), "miejscowosc": _str(item.get("miejscowosc")),
        "pewnosc": pewnosc, "slad": slad, "zrodla": nazwy[:5], "zrodla_n": liczba,
        # 05.12.2026, pierwsza prawdziwa odpowiedź: 12 z 13 obiektów to tory NEPTUN-a
        # (ten sam id `trk_…`, w źródłach „NEPTUN”). Takie obiekty nie są niezależnym
        # potwierdzeniem ani zapasem na awarię NEPTUN-a — porównanie liczy je osobno.
        "z_neptuna": any("neptun" in n.lower() for n in nazwy),
        # znacznik źródła — weryfikator mierzy, jak świeże są dane PERUN-a
        "aktualizacja": _str(item.get("aktualizacja"), 40),
        # 11.12.2026 (Adam, po czerwonym 03:30): skąd jest lat/lon — „miejsce” = wiadomość podała,
        # gdzie dron JEST; „szacunek” = punkt po drodze do celu; „cel” = znamy tylko cel lotu.
        "pozycja": item.get("pozycja") if item.get("pozycja") in POZYCJE else None,
        "miejsce": _punkt(item.get("miejsce")), "cel": _punkt(item.get("cel")),
    }


def parse(raw: bytes) -> tuple[list[dict], int]:
    """(obiekty, ile odrzuconych). Zły format całości = PerunError."""
    try:
        payload = json.loads(raw)
    except (ValueError, UnicodeDecodeError) as exc:
        raise PerunError(f"nie JSON: {type(exc).__name__}") from None
    items = payload
    if isinstance(payload, dict):
        status["czas_zrodla"] = _str(payload.get("czas"), 40)
        items = next((payload[k] for k in ("drony", "data", "items") if isinstance(payload.get(k), list)), None)
    if not isinstance(items, list):
        raise PerunError("nieznany format odpowiedzi")
    if len(items) > MAX_OBJECTS:
        raise PerunError(f"za dużo obiektów ({len(items)})")
    out, rejected, ids = [], 0, set()
    for item in items:
        o = normalize(item)
        if o is None or o["id"] in ids:
            rejected += 1
            continue
        ids.add(o["id"])
        out.append(o)
    return out, rejected


async def fetch(client: httpx.AsyncClient) -> bytes:
    headers = {"X-Api-Key": config.PERUN_API_KEY, "Accept": "application/json",
               "User-Agent": "Straznik-cien/1.0"}
    async with client.stream("GET", config.PERUN_URL, headers=headers) as r:
        status["http"] = r.status_code
        if r.status_code != 200:
            raise PerunError(f"HTTP {r.status_code}")
        dlugosc = r.headers.get("content-length")
        if dlugosc and dlugosc.isdigit() and int(dlugosc) > config.PERUN_MAX_BYTES:
            raise PerunError("odpowiedź za duża")
        buf = bytearray()
        async for chunk in r.aiter_bytes():
            buf += chunk
            if len(buf) > config.PERUN_MAX_BYTES:
                raise PerunError("odpowiedź za duża")
        return bytes(buf)


def _dist_pl(lat: float, lon: float) -> float | None:
    try:
        return round(geo.nearest_outline_point(lat, lon)[0], 1)
    except Exception:                                  # noqa: BLE001
        return None


def _neptun_points() -> list[tuple[str, float, float]]:
    out = []
    for tid, t in list(neptun.tracks.items()):
        lat, lon = t.get("lat"), t.get("lon")
        if isinstance(lat, (int, float)) and isinstance(lon, (int, float)):
            out.append((str(t.get("id") or tid), float(lat), float(lon)))
    return out


def _nearest(lat: float, lon: float, points) -> tuple[str | None, float | None]:
    best = (None, None)
    for pid, plat, plon in points:
        d = geo.haversine_km(lat, lon, plat, plon)
        if best[1] is None or d < best[1]:
            best = (pid, d)
    return best


def compare(objs: list[dict], now: float | None = None) -> dict:
    """Porównanie z NEPTUN-em i zapis do dziennika. Zwraca podsumowanie ticku."""
    global _last_minute
    now = now or time.time()
    nep = _neptun_points()
    matched = unmatched = wlasne = wlasne_zgodne = 0
    blisko = []
    for o in objs:
        nid, d = _nearest(o["lat"], o["lon"], nep)
        trafiony = d is not None and d <= config.PERUN_MATCH_KM
        matched += trafiony
        unmatched += not trafiony
        if not o.get("z_neptuna"):
            wlasne += 1
            wlasne_zgodne += trafiony
        dist_pl = _dist_pl(o["lat"], o["lon"])
        o["dist_pl_km"] = dist_pl
        if o["id"] not in _first_seen:
            _first_seen[o["id"]] = now
            stealth.record("perun_obiekt", o["id"], {
                **{k: o.get(k) for k in ("typ", "lat", "lon", "kurs", "predkosc_kmh", "ile",
                                         "obwod", "miejscowosc", "pewnosc", "zrodla_n", "z_neptuna",
                                         "pozycja", "miejsce", "cel")},
                "dist_pl_km": dist_pl, "neptun_blisko": trafiony,
                "neptun_km": None if d is None else round(d, 1), "neptun_id": nid if trafiony else None,
            }, ts=now)
            # wyprzedzenie ma sens tylko dla obiektów z własnych źródeł PERUN-a
            if not trafiony and not o.get("z_neptuna"):
                _pending[o["id"]] = {"od": now, "typ": o["typ"], "dist_pl_km": dist_pl}
        elif o["id"] in _pending and trafiony:
            p = _pending.pop(o["id"])
            status["leads"] += 1
            stealth.record("perun_wyprzedzenie", o["id"], {
                "sekund": round(now - p["od"]), "typ": p["typ"], "dist_pl_km": p["dist_pl_km"],
                "neptun_id": nid, "neptun_km": round(d, 1)}, ts=now)
        if dist_pl is not None and dist_pl <= NEAR_PL_KM:
            blisko.append({"id": o["id"], "typ": o["typ"], "lat": o["lat"], "lon": o["lon"],
                           "dist_pl_km": dist_pl, "neptun": trafiony, "z_neptuna": bool(o.get("z_neptuna"))})
    for oid in [k for k, p in _pending.items() if now - p["od"] > PENDING_MAX_S]:
        p = _pending.pop(oid)
        stealth.record("perun_wyprzedzenie", oid, {"sekund": None, "bez_neptuna_min": PENDING_MAX_S // 60,
                                                   "typ": p["typ"], "dist_pl_km": p["dist_pl_km"]}, ts=now)
    # obiekty NEPTUN-a w zasięgu PERUN-a (te same widełki), których PERUN nie ma
    perun_pts = [(o["id"], o["lat"], o["lon"]) for o in objs]
    neptun_bez = sum(1 for _, la, lo in nep
                     if LON_RANGE[0] <= lo <= 34.0 and LAT_RANGE[0] <= la <= LAT_RANGE[1]
                     and (_nearest(la, lo, perun_pts)[1] or 1e9) > config.PERUN_MATCH_KM)
    # pamięć „widzianych” nie rośnie bez końca: zapominamy po dobie
    for oid in [k for k, t in _first_seen.items() if now - t > 86400]:
        _first_seen.pop(oid, None)
    podsumowanie = {"perun": len(objs), "neptun": len(nep), "zgodne": matched,
                    "tylko_perun": unmatched, "wlasne": wlasne, "wlasne_zgodne": wlasne_zgodne,
                    "neptun_bez_perun": neptun_bez, "blisko_pl": blisko[:50]}
    minuta = datetime.fromtimestamp(now, timezone.utc).strftime("%Y-%m-%dT%H:%M")
    if minuta != _last_minute:
        _last_minute = minuta
        stealth.record("perun_minuta", minuta, podsumowanie, ts=now)
    status.update(matched=matched, unmatched=unmatched, neptun_bez_perun=neptun_bez, wlasne=wlasne)
    return podsumowanie


def odstep() -> float:
    """Częściej, gdy NEPTUN ma obiekt blisko granicy (weryfikator czeka na PERUN-a)."""
    for t in list(neptun.tracks.values()):
        km = (t.get("pl_assessment") or {}).get("dist_km")
        if isinstance(km, (int, float)) and km <= config.PERUN_BLISKO_KM:
            return float(min(config.PERUN_INTERVAL_BLISKO, config.PERUN_INTERVAL))
    return float(config.PERUN_INTERVAL)


async def _tick(client: httpx.AsyncClient) -> float:
    """Jeden obieg; zwraca, ile sekund czekać do następnego."""
    try:
        objs, rejected = parse(await fetch(client))
        compare(objs)
        global ostatnie
        ostatnie = {o["id"]: o for o in objs}
        status.update(ok=True, last=time.time(), error=None, fail_streak=0,
                      objects=len(objs), rejected=rejected)
        status["rejected_total"] += rejected
        return odstep()
    except Exception as exc:                            # noqa: BLE001
        status["fail_streak"] += 1
        status.update(ok=False, error=_scrub(f"{type(exc).__name__}: {exc}")[:200])
        if status["fail_streak"] in (1, 10) or status["fail_streak"] % 240 == 0:
            log.warning("PERUN (cień) błąd #%d: %s", status["fail_streak"], status["error"])
        if status["http"] == 429:
            return 60.0
        return min(300.0, config.PERUN_INTERVAL * min(status["fail_streak"], 8))


async def run():
    if not configured():
        status.update(enabled=False, error="brak konfiguracji (PERUN_ENABLED, PERUN_URL https, PERUN_API_KEY)")
        return
    status["enabled"] = True
    log.info("PERUN: tryb cienia, co %d s (bez punktów i powiadomień)", config.PERUN_INTERVAL)
    async with httpx.AsyncClient(timeout=10, follow_redirects=False) as client:
        while True:
            await asyncio.sleep(await _tick(client))
