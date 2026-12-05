# -*- coding: utf-8 -*-
"""Sprawdza pliki blokad w bazie podatności OSV.

Pliki: `backend/requirements.lock` (Python), `android-app/package-lock.json`
i `ios-app/package-lock.json` (npm). Sprawdzane są wszystkie pakiety, także
te wciągnięte pośrednio.

Aplikacja iOS żyje na gałęziach `ios-*`, nie na main — do 05.12.2026 jej plik
blokad nie był sprawdzany wcale (leżało tam 30 zgłoszeń). Gdy katalogu
`ios-app` nie ma w checkoucie, plik bierzemy z najnowszej pobranej gałęzi
`origin/ios-X.Y.Z` (`git show`). Gdy i tej nie ma (np. płytki klon na VPS),
wydruk mówi wprost „NIE SPRAWDZONO”, ale kod wyjścia się nie zmienia — inaczej
cotygodniowy cron na serwerze świeciłby na czerwono zawsze.

Bez zewnętrznych bibliotek — sam `urllib` ze standardowej biblioteki.
Narzędzie pilnujące bezpieczeństwa nie powinno samo dokładać zależności.

Nazwa NIE zaczyna się od `test_`, więc skrypt nie wchodzi do zestawu
uruchamianego przed wydaniem. To celowe: wymaga sieci, a test zależny od
internetu prędzej czy później pada bez winy kodu i uczy ignorowania czerwieni.

Kod wyjścia: 0 gdy czysto, 1 gdy cokolwiek znaleziono LUB nie udało się
sprawdzić. Nieudane sprawdzenie nie jest wynikiem „czysto". Decyzja po kodzie
wyjścia, nie po treści wydruku.

Uruchomienie: python3 scripts/osv_sprawdz.py
"""
import json
import pathlib
import re
import subprocess
import sys
import urllib.error
import urllib.request

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

KORZEN = pathlib.Path(__file__).resolve().parent.parent
API = "https://api.osv.dev/v1/querybatch"
PACZKA = 100          # OSV przyjmuje wiele zapytań naraz
LIMIT_CZASU = 90


def pakiety_python(tekst: str):
    """Linie `nazwa==wersja` z pliku po `pip freeze`; komentarze pomijamy."""
    wynik = []
    for linia in tekst.splitlines():
        linia = linia.split("#")[0].strip()
        m = re.match(r"^([A-Za-z0-9._-]+)==([^\s;]+)", linia)
        if m:
            wynik.append(("PyPI", m.group(1), m.group(2)))
    return wynik


def pakiety_npm(tekst: str):
    """Wszystkie pakiety z `packages` w pliku blokad npm, razem z zagnieżdżonymi."""
    dane = json.loads(tekst)
    wynik = []
    for klucz, info in (dane.get("packages") or {}).items():
        if not klucz or not info.get("version"):
            continue            # pusty klucz to sam projekt, nie zależność
        nazwa = info.get("name") or klucz.split("node_modules/")[-1]
        wynik.append(("npm", nazwa, info["version"]))
    return wynik


def zapytaj_osv(paczki):
    trafienia = []
    for i in range(0, len(paczki), PACZKA):
        kawalek = paczki[i:i + PACZKA]
        tresc = {"queries": [
            {"package": {"ecosystem": e, "name": n}, "version": v} for e, n, v in kawalek
        ]}
        zadanie = urllib.request.Request(
            API,
            data=json.dumps(tresc).encode("utf-8"),
            headers={"Content-Type": "application/json"},
        )
        with urllib.request.urlopen(zadanie, timeout=LIMIT_CZASU) as odp:
            wyniki = json.load(odp)["results"]
        if len(wyniki) != len(kawalek):
            raise RuntimeError(
                f"OSV zwróciło {len(wyniki)} odpowiedzi na {len(kawalek)} zapytań")
        for (e, n, v), w in zip(kawalek, wyniki):
            for podatnosc in (w.get("vulns") or []):
                trafienia.append((e, n, v, podatnosc["id"]))
    return trafienia


DO_SPRAWDZENIA = (
    ("backend/requirements.lock", pakiety_python),
    ("android-app/package-lock.json", pakiety_npm),
)
IOS_LOCK = "ios-app/package-lock.json"


def wersja_galezi(nazwa: str):
    """`origin/ios-1.8.18` → (1, 8, 18); inne nazwy → None."""
    m = re.fullmatch(r"origin/ios-(\d+)\.(\d+)\.(\d+)", nazwa.strip())
    return tuple(int(x) for x in m.groups()) if m else None


def najnowsza_galaz_ios(nazwy):
    wersje = [(w, n.strip()) for n in nazwy if (w := wersja_galezi(n))]
    return max(wersje)[1] if wersje else None


def git(*argi) -> str:
    return subprocess.run(["git", "-C", str(KORZEN), *argi], capture_output=True,
                          text=True, encoding="utf-8", check=True, timeout=60).stdout


def plik_ios():
    """(opis, treść) pliku blokad iOS; treść None, gdy nie ma go skąd wziąć."""
    lokalny = KORZEN / IOS_LOCK
    if lokalny.exists():
        return IOS_LOCK, lokalny.read_text(encoding="utf-8")
    try:
        galaz = najnowsza_galaz_ios(git("branch", "-r", "--format=%(refname:short)").splitlines())
        if galaz:
            return f"{IOS_LOCK} z {galaz}", git("show", f"{galaz}:{IOS_LOCK}")
    except (OSError, subprocess.SubprocessError):
        pass
    return IOS_LOCK, None


def main() -> int:
    kod = 0
    pliki = []
    for wzgledna, czytaj in DO_SPRAWDZENIA:
        sciezka = KORZEN / wzgledna
        pliki.append((wzgledna, czytaj, sciezka.read_text(encoding="utf-8") if sciezka.exists() else None, True))
    opis_ios, tekst_ios = plik_ios()
    pliki.append((opis_ios, pakiety_npm, tekst_ios, False))

    for wzgledna, czytaj, tekst, wymagany in pliki:
        if tekst is None:
            if wymagany:
                print(f"{wzgledna}: BRAK PLIKU — sprawdzenie nie odbyło się")
                kod = 1
            else:
                print(f"{wzgledna}: NIE SPRAWDZONO — brak katalogu i gałęzi origin/ios-* w tym checkoucie"
                      " (sprawdź na komputerze po `git fetch`)")
            continue
        try:
            paczki = czytaj(tekst)
            trafienia = zapytaj_osv(paczki)
        except (urllib.error.URLError, OSError, ValueError, RuntimeError) as e:
            # Nieudane sprawdzenie to NIE jest wynik „czysto”.
            print(f"{wzgledna}: nie udało się sprawdzić — {type(e).__name__}: {e}")
            kod = 1
            continue

        if trafienia:
            print(f"{wzgledna}: {len(paczki)} pakietów, ZNALEZIONO {len(trafienia)}:")
            for e, n, v, vid in trafienia:
                print(f"    {e} {n} {v} -> {vid}  (https://osv.dev/vulnerability/{vid})")
            kod = 1
        else:
            print(f"{wzgledna}: {len(paczki)} pakietów, czysto")
    return kod


if __name__ == "__main__":
    sys.exit(main())
