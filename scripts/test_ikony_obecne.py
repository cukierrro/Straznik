"""Palety dla „Obecnych” ikon (1.8.25): maski z scripts/ikony_obecne_maski.py muszą odtwarzać ikony.webp.

Sprawdza: skrót ikony.webp zgodny z zo.json (po zmianie ikon trzeba przeliczyć maski), pliki bezstratne
tej samej wielkości co atlas, odtworzenie wzorem z ikony-zestawy.js (światło + R·kadłub + G·akcent + B·detal)
z kolorami odniesienia = ikony.webp (różnica najwyżej 3/255, przezroczystość identyczna), a każda paleta
zmienia kolor kadłuba każdej ikony (czyli paleta naprawdę działa, nie tylko przechodzi przez filtr).

Uruchom: py -X utf8 scripts/test_ikony_obecne.py
"""
import hashlib, json, os, sys
import numpy as np
from PIL import Image

KAT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "frontend", "assets", "nowa-mapa")
Z = os.path.join(KAT, "zestawy")
bledy = 0


def ok(war, opis):
    global bledy
    print(("  OK   " if war else "  BŁĄD ") + opis)
    if not war:
        bledy += 1


rgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float)
zo = json.load(open(os.path.join(Z, "zo.json"), encoding="utf-8"))
meta = json.load(open(os.path.join(Z, "zestawy.json"), encoding="utf-8"))
ik = os.path.join(KAT, "ikony.webp")
ok(hashlib.sha256(open(ik, "rb").read()).hexdigest() == zo["ikony_sha256"],
   "zo.json pasuje do obecnego ikony.webp (inaczej: py -I scripts/ikony_obecne_maski.py)")

A = np.array(Image.open(ik).convert("RGBA")).astype(float)
pliki = {}
for r in ("maski", "swiatlo"):
    p = os.path.join(Z, f"zo-{r}.webp")
    b = open(p, "rb").read()
    ok(b[:4] == b"RIFF" and b[8:12] == b"WEBP" and b[12:16] == b"VP8L", f"zo-{r}.webp to bezstratny WebP")
    pliki[r] = np.array(Image.open(p).convert("RGBA")).astype(float)
    ok(pliki[r].shape == A.shape, f"zo-{r}.webp ma wymiary atlasu {A.shape[1]}×{A.shape[0]}")
M, S = pliki["maski"], pliki["swiatlo"]
ok(list(zo["atlas"]) == [A.shape[1], A.shape[0]], "zo.json: wymiary atlasu")

typy = list(zo["klatki"])
ok(len(typy) == 26 and all(t in meta["klatki"] for t in typy), "26 typów, te same co w zestawach")


def rysuj(kolory):
    o = np.zeros_like(A)
    for t in typy:
        x, y = zo["klatki"][t]
        k = [rgb(h) for h in kolory[t]]
        m, s = M[y:y + 128, x:x + 128], S[y:y + 128, x:x + 128]
        o[y:y + 128, x:x + 128, :3] = np.minimum(255, np.round(s[..., :3] + (m[..., 0:1] * k[0] + m[..., 1:2] * k[1] + m[..., 2:3] * k[2]) / 255))
        o[y:y + 128, x:x + 128, 3] = s[..., 3]
    return o


odt = rysuj(zo["kolory"])
widac = A[..., 3] > 0
roz = np.abs(odt[widac][:, :3] - A[widac][:, :3]).max() if widac.any() else 0
ok(roz <= 3, f"z kolorami odniesienia wychodzi ikony.webp (największa różnica {roz:.0f}/255)")
ok(np.array_equal(odt[..., 3], A[..., 3]), "przezroczystość bez zmian")
for p in meta["palety"]:
    o = rysuj(p["kolory"])
    zmienione = []
    for t in typy:
        x, y = zo["klatki"][t]
        w = M[y:y + 128, x:x + 128, 0] > 128              # piksele głównie z kadłuba
        if w.sum() and np.abs(o[y:y + 128, x:x + 128, :3][w] - A[y:y + 128, x:x + 128, :3][w]).mean() > 6:
            zmienione.append(t)
    ok(len(zmienione) >= 20, f"paleta {p['id']}: zmienia kadłub {len(zmienione)}/26 ikon")

if bledy:
    print(f"\nBŁĘDY: {bledy}")
    sys.exit(1)
print("\nOK - maski „Obecnych” ikon")
