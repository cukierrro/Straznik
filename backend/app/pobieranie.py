"""Pobieranie stron z zewnątrz z limitem rozmiaru — wspólne dla czytników t.me/s/.

Audyt 26.12.2026: telegram_lt, telegram_pszsu i świadek pobierały podgląd kanału bez limitu
rozmiaru i szły za przekierowaniem na dowolny serwer; zapas obiektów sprawdzał rozmiar
dopiero po pobraniu całej odpowiedzi. Ich odpowiedź siedzi w pamięci writera, tego samego
procesu, który wysyła alarmy. Wzorem był `zapas_alarmy._strona`: strumień z limitem.

Klient ma być tworzony z `follow_redirects=False`. Przekierowanie i tak nie przejdzie:
liczy się tylko odpowiedź 200. t.me/s/ przekierowuje, gdy kanał nie ma już publicznego
podglądu — to awaria źródła, a nie strona do czytania.
"""

TELEGRAM_MAX_BYTES = 2_000_000      # podgląd kanału ma 20–150 KB (pomiar 26.12.2026)


class ZaDuzaStrona(ValueError):
    pass


async def strona(client, adres: str, *, max_bajtow: int = TELEGRAM_MAX_BYTES,
                 headers: dict | None = None) -> str:
    """Treść strony jako tekst. Wyjątek przy kodzie innym niż 200 i po przekroczeniu
    `max_bajtow` — przerywa pobieranie w trakcie, zanim całość trafi do pamięci."""
    dane = bytearray()
    async with client.stream("GET", adres, headers=headers) as r:
        if r.status_code != 200:
            raise ValueError(f"HTTP {r.status_code}")
        async for kawalek in r.aiter_bytes():
            dane += kawalek
            if len(dane) > max_bajtow:
                raise ZaDuzaStrona(f"za duża odpowiedź (> {max_bajtow} B)")
    return dane.decode("utf-8", "replace")
