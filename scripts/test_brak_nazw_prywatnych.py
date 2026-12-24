# -*- coding: utf-8 -*-
"""Nic prywatnego w publicznym repozytorium: nazwy i adresy serwerów, porty, adresy i usługi
stacji (prośba usera 24.12.2026: „upewnij się, że nic nie wychodzi poza lokalne repo ze stacjami
i panelem, w tym nazwy VPS”).

Lista zakazanych wzorców jest w IGNOROWANYM pliku lokalnym `~/.straznik/zakazane.txt` (jeden
wzorzec — wyrażenie regularne — w wierszu, `#` to komentarz), a do tego host z `~/.straznik/vps.json`.
Sam test niczego nie publikuje: w repozytorium nie ma ani jednej z tych nazw.

Sprawdza:
 1. wszystkie śledzone pliki tekstowe (git ls-files) — w drzewie roboczym, czyli to, co pójdzie
    w następnym commicie i wydaniu;
 2. opisy commitów, których nie ma jeszcze na origin/main (idą na GitHub przy wypchnięciu);
 3. teksty, które wychodzą na zewnątrz SPOZA repozytorium (prośba usera 24.12: „opisy i komentarze też”):
    notatki wydania `notatki_wydania_*.md` i `notatki_wydania_tytul.json` w katalogu głównym — ignorowane
    przez git, a stają się opisem wydania na GitHubie — oraz pliki z listy wzorców ścieżek w ignorowanym
    `~/.straznik/sprawdzaj.txt` (np. teksty „Co nowego” do Google Play, posty);
 4. opisy i tytuły 20 ostatnich wydań na GitHubie (przez `gh`; gdy `gh` niedostępny — wypisuje, że NIE
    sprawdzono, i nie przerywa).

Bez pliku z wzorcami (np. inny komputer) — POMINIĘTE z kodem 0, wyraźnie na wyjściu.
Wypisuje plik i numer wiersza, ale NIE sam znaleziony tekst (log też bywa wklejany dalej).

Uruchomienie: py scripts/test_brak_nazw_prywatnych.py
"""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CFG = Path(os.path.expanduser("~/.straznik"))
sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def wzorce() -> list[re.Pattern]:
    out = []
    plik = CFG / "zakazane.txt"
    if plik.is_file():
        for w in plik.read_text(encoding="utf-8").splitlines():
            w = w.strip()
            if w and not w.startswith("#"):
                out.append(re.compile(w, re.I))
    vps = CFG / "vps.json"
    if vps.is_file():
        try:
            host = json.loads(vps.read_text(encoding="utf-8")).get("host")
            if host:
                out.append(re.compile(re.escape(host), re.I))
        except ValueError:
            pass
    return out


def git(*a) -> str:
    return subprocess.run(["git", *a], cwd=ROOT, capture_output=True, text=True, encoding="utf-8",
                          errors="replace").stdout


def main() -> int:
    W = wzorce()
    if not W:
        print("POMINIĘTE: brak ~/.straznik/zakazane.txt i vps.json — nie ma czego szukać na tym komputerze")
        return 0
    znalezione = []
    pliki = [p for p in git("ls-files", "-z").split("\0") if p]
    for p in pliki:
        f = ROOT / p
        try:
            if not f.is_file() or f.stat().st_size > 30_000_000:
                continue
            b = f.read_bytes()
        except OSError:
            continue
        if b"\0" in b[:8192]:
            continue                                  # binarny
        t = b.decode("utf-8", errors="replace")
        for i, linia in enumerate(t.splitlines(), 1):
            for n, w in enumerate(W):
                if w.search(linia):
                    znalezione.append(f"{p}:{i} (wzorzec nr {n + 1})")
    # 3. teksty spoza repozytorium, które i tak trafiają na zewnątrz
    import glob
    zewn = [Path(x) for x in glob.glob(str(ROOT / "notatki_wydania_*.md")) + glob.glob(str(ROOT / "notatki_wydania_tytul.json"))]
    lista = CFG / "sprawdzaj.txt"
    if lista.is_file():
        for w in lista.read_text(encoding="utf-8").splitlines():
            w = w.strip()
            if w and not w.startswith("#"):
                zewn += [Path(x) for x in glob.glob(os.path.expanduser(w), recursive=True)]
    for f in sorted(set(zewn)):
        try:
            t = f.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        for i, linia in enumerate(t.splitlines(), 1):
            for n, w in enumerate(W):
                if w.search(linia):
                    znalezione.append(f"{f.name} (poza repozytorium):{i} (wzorzec nr {n + 1})")
    # 4. opublikowane opisy wydań na GitHubie
    wydania = "NIE sprawdzono (brak gh albo sieci)"
    try:
        r = subprocess.run(["gh", "release", "list", "--limit", "20", "--json", "tagName"], cwd=ROOT, capture_output=True,
                           text=True, encoding="utf-8", timeout=40)
        tagi = [x["tagName"] for x in json.loads(r.stdout or "[]")] if r.returncode == 0 else []
        for tag in tagi:
            v = subprocess.run(["gh", "release", "view", tag, "--json", "name,body"], cwd=ROOT, capture_output=True,
                               text=True, encoding="utf-8", timeout=40)
            if v.returncode != 0:
                continue
            d = json.loads(v.stdout)
            for n, w in enumerate(W):
                if w.search((d.get("name") or "") + "\n" + (d.get("body") or "")):
                    znalezione.append(f"opis wydania {tag} na GitHubie (wzorzec nr {n + 1})")
        if tagi:
            wydania = f"{len(tagi)} opisów wydań na GitHubie"
    except (OSError, ValueError, subprocess.TimeoutExpired):
        pass
    baza = "origin/main" if git("rev-parse", "--verify", "-q", "origin/main").strip() else None
    if baza:
        for blok in git("log", "--format=%h%x00%B%x01", f"{baza}..HEAD").split("\x01"):
            if "\x00" not in blok:
                continue
            h, opis = blok.strip("\n").split("\x00", 1)
            for n, w in enumerate(W):
                if w.search(opis):
                    znalezione.append(f"opis commita {h} (wzorzec nr {n + 1})")
    print(f"Sprawdzone: {len(pliki)} śledzonych plików, {len(set(zewn))} plików spoza repozytorium, {wydania}, "
          f"{len(W)} wzorców, opisy commitów od {baza or '—'}")
    if znalezione:
        print("BŁĄD — prywatne nazwy albo adresy w repozytorium (tekst celowo niewypisany):")
        for z in znalezione[:80]:
            print("  " + z)
        if len(znalezione) > 80:
            print(f"  … i {len(znalezione) - 80} więcej")
        return 1
    print("OK: żadnej prywatnej nazwy ani adresu w plikach i w niewypchniętych opisach commitów")
    return 0


if __name__ == "__main__":
    sys.exit(main())
