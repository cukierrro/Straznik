"""PL-CAP / ALARM.SOIA (KG PSP) — rządowy system ostrzeżeń, TRYB CIENIA (09.12.2026).

Decyzja usera 09.12.2026 („można uruchomić już teraz”): zbieramy komunikaty, zanim
system ruszy produkcyjnie, żeby mieć czasy i obszary do porównania z RSO i gov.pl.
Ten moduł NIGDY nie tworzy sygnałów, nie dokłada punktów, nie rysuje niczego na
mapie i nie wysyła powiadomień — pisze wyłącznie do dziennika obserwacji
(obserwacje.db, moduł stealth) i do /api/health.

Źródło jest publiczne i bez logowania (OpenAPI „PL-CAP API”, „powierzchnia publiczna
tylko do odczytu”). Licencja danych: „Do ustalenia” — dlatego nic z tego nie trafia
do aplikacji ani do publicznych plików.

Jak pytamy, żeby nie obciążać serwera KG PSP:
- co PLCAP_INTERVAL s feed IoT (`/api/v1/iot/feed`, ok. 5 KB) z If-None-Match.
  Uwaga (pomiar 09.12): feed jest podpisywany na nowo co ~15 s (generatedAt, sequence,
  signature), więc ETag zmienia się prawie zawsze i 304 to rzadkość — ok. 29 MB/dobę;
- szczegóły (`/api/public/alerts/{id}`, ok. 3 KB) tylko dla nowych identyfikatorów;
- 429 i błędy: przerwa rośnie do 10 min, Retry-After respektowany.

Dane traktujemy jak niezaufane: tylko https, bez przekierowań, limit rozmiaru i czasu,
identyfikator sprawdzany wzorcem przed wstawieniem do adresu, napisy przycinane,
JSON parsowany zwykłym json.loads.

Co zapisujemy (stealth `plcap_alert`, klucz = identyfikator CAP): czasy źródła
(sentAt, publishedAt, effectiveAt) i NASZEGO pierwszego odbioru, rodzaj (Alert/Update/
Cancel, odwołania), status CAP, znacznik „ALARM TESTOWY”, priorytet P1–P4, kod
zdarzenia, nadawcę, obszar (kody TERYT) i treść, a do porównania — alerty RSO
z ostatniej godziny, które Strażnik miał w chwili odbioru.
"""
import asyncio
import json
import logging
import re
import time
from datetime import datetime, timedelta, timezone

import httpx

from .. import config, db, stealth

log = logging.getLogger("plcap")

# Pierwszy znak litera albo cyfra (audyt 26.12.2026): identyfikator „..” dawał adres
# szczegółów /alerts/.. — bez skutku, ale nie ma po co go wysyłać. 360/360 prawdziwych
# identyfikatorów z dziennika (PL-CAP-GM-…) spełnia ten wzorzec.
ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$")
TERC_RE = re.compile(r"^\d{2,7}$")
MAX_GEOCODES = 60
MAX_WINDOW = 500
# `_seen` rósł przez cały czas życia procesu (audyt 26.12.2026). Powyżej tego progu zostają
# tylko identyfikatory z bieżącego okna feedu — reszty feed już nie pokazuje, a gdyby wróciła,
# dziennik i tak nie zapisze drugi raz tego samego klucza.
MAX_SEEN = 2 * MAX_WINDOW
SEED_DAYS = 31
TEST_PREFIX = "ALARM TESTOWY"

status = {"enabled": False, "mode": "shadow", "ok": False, "last": None, "error": None,
          "http": None, "fail_streak": 0, "not_modified": 0, "alerts_seen": 0,
          "new_total": 0, "actual_real_total": 0, "last_new": None, "last_actual_real": None,
          "environment": None, "rejected": 0}

_etag: str | None = None
_retry_after: int | None = None
_seen: set[str] = set()
_seeded = False


class PlcapError(Exception):
    pass


def configured() -> bool:
    return bool(config.PLCAP_ENABLED and config.PLCAP_FEED_URL.startswith("https://")
                and config.PLCAP_DETAIL_URL.startswith("https://"))


def _txt(v, maxlen: int) -> str | None:
    if isinstance(v, bool) or v is None:
        return None
    if isinstance(v, (int, float)):
        v = str(v)
    if not isinstance(v, str):
        return None
    v = " ".join(v.split())
    return v[:maxlen] if v else None


def _iso(v) -> str | None:
    """Czas źródła → ISO UTC; nieczytelny = None (nie zgadujemy strefy)."""
    s = _txt(v, 40)
    if not s:
        return None
    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
    except ValueError:
        return None
    if dt.tzinfo is None:
        return None
    return dt.astimezone(timezone.utc).isoformat(timespec="milliseconds")


def _seconds_between(earlier: str | None, later: str) -> float | None:
    if not earlier:
        return None
    try:
        return round((datetime.fromisoformat(later) - datetime.fromisoformat(earlier)).total_seconds(), 1)
    except ValueError:
        return None


async def _get(client: httpx.AsyncClient, url: str, headers: dict | None = None) -> tuple[int, bytes, dict]:
    h = {"Accept": "application/json", "User-Agent": "Straznik-cien/1.0"}
    h.update(headers or {})
    async with client.stream("GET", url, headers=h) as r:
        status["http"] = r.status_code
        if r.status_code == 304:
            return 304, b"", dict(r.headers)
        if r.status_code == 429:
            global _retry_after
            ra = (r.headers.get("retry-after") or "").strip()
            _retry_after = int(ra) if ra.isdigit() else None
        if r.status_code != 200:
            return r.status_code, b"", dict(r.headers)
        dlugosc = r.headers.get("content-length")
        if dlugosc and dlugosc.isdigit() and int(dlugosc) > config.PLCAP_MAX_BYTES:
            raise PlcapError("odpowiedź za duża")
        buf = bytearray()
        async for chunk in r.aiter_bytes():
            buf += chunk
            if len(buf) > config.PLCAP_MAX_BYTES:
                raise PlcapError("odpowiedź za duża")
        return 200, bytes(buf), dict(r.headers)


def parse_feed(raw: bytes) -> tuple[list[dict], str | None]:
    """Okno zdarzeń feedu IoT → [{id, msg_type, cap_status, sent_at, references}]."""
    d = json.loads(raw)
    if not isinstance(d, dict):
        raise PlcapError("feed: nie obiekt")
    okno = d.get("eventWindow")
    if not isinstance(okno, list):
        raise PlcapError("feed: brak eventWindow")
    out = []
    for e in okno[:MAX_WINDOW]:
        if not isinstance(e, dict):
            status["rejected"] += 1
            continue
        surowy = e.get("capIdentifier")
        ident = _txt(surowy, 120) if isinstance(surowy, str) else None
        if not ident or not ID_RE.match(ident):
            status["rejected"] += 1
            continue
        out.append({"id": ident, "msg_type": _txt(e.get("capMsgType"), 20),
                    "cap_status": _txt(e.get("capStatus"), 20), "sent_at": _iso(e.get("sentAt")),
                    "references": _txt(e.get("capReferences"), 400)})
    return out, _txt(d.get("environment"), 30)


def parse_detail(raw: bytes) -> dict:
    """Szczegóły komunikatu → przycięty, zwalidowany słownik (bez wielokąta obszaru)."""
    d = json.loads(raw)
    if not isinstance(d, dict):
        raise PlcapError("szczegóły: nie obiekt")
    geo = []
    for g in (d.get("geocodes") or [])[:MAX_GEOCODES] if isinstance(d.get("geocodes"), list) else []:
        if not isinstance(g, dict):
            continue
        val, rodzaj = _txt(g.get("value"), 12), _txt(g.get("valueName"), 40)
        if val and TERC_RE.match(val):
            geo.append({"teryt": val, "rodzaj": rodzaj})
    headline = _txt(d.get("headline"), 300)
    out = {
        "cap_status": _txt(d.get("capStatus"), 20), "state": _txt(d.get("state"), 20),
        "msg_type": _txt(d.get("msgType"), 20), "references": _txt(d.get("references"), 400),
        # „notice” = osobny komunikat kończący, „sync” = odwołanie wysłane razem z Cancel (23.12)
        "spo13_closure": _txt(d.get("spo13Closure"), 20),
        "sent_at": _iso(d.get("sentAt")), "published_at": _iso(d.get("publishedAt")),
        "effective_at": _iso(d.get("effectiveAt")), "expires_at": _iso(d.get("expiresAt")),
        "priority": _txt(d.get("priority"), 4), "event_code": _txt(d.get("eventCode"), 40),
        "event": _txt(d.get("event"), 80), "severity": _txt(d.get("severity"), 20),
        "urgency": _txt(d.get("urgency"), 20), "certainty": _txt(d.get("certainty"), 20),
        "sender": _txt(d.get("sender"), 160), "sender_name": _txt(d.get("senderName"), 160),
        "area": _txt(d.get("areaDesc"), 300), "geocodes": geo,
        "woj": sorted({g["teryt"][:2] for g in geo}),
        "headline": headline, "short": _txt(d.get("shortMessage"), 400),
        "instruction": _txt(d.get("instruction"), 400),
    }
    return {k: v for k, v in out.items() if v not in (None, "", [])}


def is_test(e: dict) -> bool:
    """Ćwiczenie, test albo komunikat z dopiskiem fazy testów — nie prawdziwe ostrzeżenie."""
    if (e.get("cap_status") or "") != "Actual":
        return True
    tekst = " ".join(str(e.get(k) or "") for k in ("headline", "short"))
    return TEST_PREFIX in tekst.upper() or "ĆWICZENIE" in tekst.upper()


# ── Ocena komunikatu na poziom Strażnika — W CIENIU (zgoda usera 23.12.2026) ──────────
# Z PÓL komunikatu, nie ze słów. Reguły RSO zgadują po treści i na prawdziwych
# komunikatach PL-CAP z 20–21.12 przegapiłyby „Możliwe zagrożenie z powietrza (drony)”
# i WSZYSTKIE odwołania (zarówno Cancel „ODWOŁANIE: …”, jak i osobny Alert
# „Odwołanie ostrzeżenia przed atakiem z powietrza”). Wynik trafia wyłącznie do
# dziennika obserwacji — żadnych punktów, sygnałów ani powiadomień.
# Priorytet → poziom RCB (config.RCB_LEVEL_POINTS): P1 to „Zagrożenie atakiem z powietrza.
# Znajdź bezpieczne miejsce” = poziom 3; P2 „Możliwe zagrożenie z powietrza (drony)” ma
# opis słowo w słowo jak RSO „Sytuacja jest monitorowana…” = poziom 1.
_POZIOM_Z_PRIORYTETU = {"P1": 3, "P2": 1, "P3": 1, "P4": 1}
_KOD_WOJ = {v: k for k, v in {"dolnośląskie": "02", "kujawsko-pomorskie": "04", "lubelskie": "06",
            "lubuskie": "08", "łódzkie": "10", "małopolskie": "12", "mazowieckie": "14",
            "opolskie": "16", "podkarpackie": "18", "podlaskie": "20", "pomorskie": "22",
            "śląskie": "24", "świętokrzyskie": "26", "warmińsko-mazurskie": "28",
            "wielkopolskie": "30", "zachodniopomorskie": "32"}.items()}


def odwolywane(references: str | None) -> list[str]:
    """Identyfikatory z pola CAP `references` („nadawca,identyfikator,czas” rozdzielone spacją)."""
    out = []
    for trojka in (references or "").split():
        czesci = trojka.split(",")
        if len(czesci) >= 2 and ID_RE.match(czesci[1]):
            out.append(czesci[1])
    return out


def ocena(w: dict) -> dict | None:
    """Poziom Strażnika dla komunikatu o zagrożeniu z powietrza; None dla innych zdarzeń.

    rodzaj: „alert” albo „odwolanie”. Odwołanie rozpoznajemy po polach (Cancel,
    spo13Closure, odwołania w `references`) i dopiero na końcu po nagłówku zaczynającym
    się od „Odwołanie”/„ODWOŁANIE” — nagłówek „Zagrożenie atakiem z powietrza” zawiera
    słowa poziomu 3 także w odwołaniu „ODWOŁANIE: Zagrożenie atakiem z powietrza”."""
    if (w.get("event_code") or "") != "SECURITY-AIR":
        return None
    naglowek = (w.get("headline") or "").strip().lower()
    odwolanie = ((w.get("msg_type") or "") == "Cancel"
                 or (w.get("spo13_closure") or "") in ("notice", "sync")
                 or naglowek.startswith("odwołani") or naglowek.startswith("odwolani"))
    poziom = 0 if odwolanie else _POZIOM_Z_PRIORYTETU.get(w.get("priority") or "", 1)
    if not odwolanie and any(m in naglowek for m in config.RCB_LEVEL_MARKERS[2]):
        poziom = max(poziom, 2)
    powiaty = sorted({g["teryt"][:4] for g in w.get("geocodes") or [] if len(g.get("teryt", "")) >= 4})
    return {"rodzaj": "odwolanie" if odwolanie else "alert", "poziom": poziom,
            "punkty": 0.0 if odwolanie else config.RCB_LEVEL_POINTS.get(poziom, 1.5),
            "wojewodztwa": sorted({_KOD_WOJ[k] for k in w.get("woj") or [] if k in _KOD_WOJ}),
            "powiaty": powiaty, "odwoluje": odwolywane(w.get("references")),
            "testowy": bool(w.get("testowy"))}


def _rso_context() -> list[dict]:
    """Alerty RSO, które Strażnik miał w ostatniej godzinie — do porównania czasów."""
    try:
        evs = db.events_since(60, ("rso_alert", "rso_clear"))
    except Exception:                                  # noqa: BLE001
        return []
    out = []
    for s in evs[-20:]:
        d = s.get("details") or {}
        out.append({"ts": s.get("ts"), "typ": s.get("event_type"), "woj": s.get("voivodeship"),
                    "rso_id": d.get("rso_id")})
    return out


def _seed() -> None:
    """Po restarcie nie zapisujemy drugi raz tego, co już jest w dzienniku."""
    global _seeded
    for o in stealth.query("plcap_alert", SEED_DAYS * 24 * 60):
        if o.get("key"):
            _seen.add(o["key"])
    _seeded = True


async def record_new(client: httpx.AsyncClient, e: dict, odebrano: str, bootstrap: bool) -> bool:
    det, blad = {}, None
    try:
        kod, raw, _ = await _get(client, config.PLCAP_DETAIL_URL.format(id=e["id"]))
        if kod == 200:
            det = parse_detail(raw)
        else:
            blad = f"HTTP {kod}"
    except (PlcapError, ValueError, httpx.HTTPError) as exc:
        blad = repr(exc)[:160]
    wpis = {**{k: v for k, v in e.items() if k != "id" and v not in (None, "")}, **det,
            "odebrano": odebrano, "bootstrap": bootstrap}
    wpis["testowy"] = is_test(wpis)
    try:
        oc = ocena(wpis)
    except Exception as exc:                           # noqa: BLE001 — cień nie może psuć zapisu
        oc = {"blad": repr(exc)[:120]}
    if oc:
        wpis["ocena"] = oc
    if not bootstrap:
        wpis["opoznienie_od_wyslania_s"] = _seconds_between(wpis.get("sent_at"), odebrano)
        wpis["opoznienie_od_publikacji_s"] = _seconds_between(wpis.get("published_at"), odebrano)
    if blad:
        wpis["blad_szczegolow"] = blad
    wpis["rso_ostatnia_godzina"] = _rso_context()
    nowy = stealth.record("plcap_alert", e["id"], wpis)
    _seen.add(e["id"])
    if nowy:
        status["new_total"] += 1
        status["last_new"] = odebrano
        if not wpis["testowy"]:
            status["actual_real_total"] += 1
            status["last_actual_real"] = odebrano
            log.warning("PL-CAP (cień): PRAWDZIWY komunikat %s %s %s — %s; ocena %s",
                        wpis.get("priority"), wpis.get("msg_type"), wpis.get("event_code"),
                        wpis.get("area"), wpis.get("ocena"))
    return nowy


async def tick(client: httpx.AsyncClient) -> float:
    """Jeden obieg. Zwraca, ile sekund czekać do następnego."""
    global _etag
    if not _seeded:
        _seed()
    try:
        kod, raw, naglowki = await _get(client, config.PLCAP_FEED_URL,
                                        {"If-None-Match": _etag} if _etag else None)
        if kod == 304:
            status["not_modified"] += 1
        elif kod == 200:
            okno, srodowisko = parse_feed(raw)
            status["environment"] = srodowisko
            # Pierwszy obieg po starcie: to, czego nie znamy, mogło przyjść dawno temu —
            # zapis tak, ale bez liczenia opóźnienia (bootstrap).
            bootstrap = _etag is None
            odebrano = datetime.now(timezone.utc).isoformat(timespec="milliseconds")
            granica = datetime.now(timezone.utc) - timedelta(days=config.PLCAP_RETENTION_DAYS)
            for e in okno:
                if e["id"] in _seen:
                    continue
                # Feed trzyma też komunikaty sprzed miesiąca; po skasowaniu z dziennika
                # (retencja) nie zapisujemy ich drugi raz jako „nowych”.
                if e.get("sent_at") and datetime.fromisoformat(e["sent_at"]) < granica:
                    _seen.add(e["id"])
                    continue
                await record_new(client, e, odebrano, bootstrap)
                await asyncio.sleep(config.PLCAP_DETAIL_PAUSE)
            status["alerts_seen"] = len(okno)
            if len(_seen) > MAX_SEEN:
                _seen.intersection_update(e["id"] for e in okno)
            et = naglowki.get("etag")
            _etag = et if et and len(et) <= 200 else None
        else:
            raise PlcapError(f"HTTP {kod}")
        status.update(ok=True, last=time.time(), error=None, fail_streak=0)
        return config.PLCAP_INTERVAL
    except (PlcapError, ValueError, httpx.HTTPError) as exc:
        status.update(ok=False, error=repr(exc)[:200])
        status["fail_streak"] += 1
        if status["fail_streak"] in (1, 10) or status["fail_streak"] % 240 == 0:
            log.warning("PL-CAP (cień) błąd #%d: %s", status["fail_streak"], status["error"])
        czekaj = min(600.0, config.PLCAP_INTERVAL * 2 ** min(status["fail_streak"], 6))
        if status["http"] == 429:
            czekaj = max(czekaj, 60.0, float(min(_retry_after or 0, 3600)))
        return czekaj


async def run():
    if not configured():
        log.info("PL-CAP (cień) wyłączony")
        return
    status["enabled"] = True
    log.info("PL-CAP (cień) start: feed co %ss, tylko dziennik obserwacji", config.PLCAP_INTERVAL)
    async with httpx.AsyncClient(timeout=10, follow_redirects=False) as client:
        while True:
            await asyncio.sleep(await tick(client))
