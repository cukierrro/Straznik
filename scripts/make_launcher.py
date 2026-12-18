"""Ikona Strażnika „Horyzont” (18.12.2026) we wszystkich rozmiarach.

Źródła w scripts/ikona/: znak-1024.png (sama tarcza, przezroczyste tło), icon-1024.png
(tarcza na granatowym tle), maly-48.png (wariant do małych rozmiarów) i pliki SVG.

Użycie (z katalogu repo): py scripts/make_launcher.py
Zapisuje:
  - ic_launcher.png / ic_launcher_round.png — starsze Androidy (bez maski),
  - ic_launcher_foreground.png — ikona adaptacyjna; tarcza mieści się w okręgu 66/108,
    którego żaden ekran główny nie przycina (tło: drawable/ic_launcher_tlo.xml),
  - frontend/assets/icon-192.png, icon-512.png — strona, zakładki i powiadomienia.
"""
import math
from pathlib import Path

from PIL import Image, ImageDraw

REPO = Path(__file__).resolve().parent.parent
ZRODLA = REPO / "scripts" / "ikona"
RES = REPO / "android-app" / "android" / "app" / "src" / "main" / "res"
ASSETS = REPO / "frontend" / "assets"
GESTOSCI = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
WYSOKOSC_TARCZY = 58          # dp z 108; narożniki tarczy wypadają ok. 32 dp od środka


def wczytaj(nazwa):
    return Image.open(ZRODLA / nazwa).convert("RGBA")


def przytnij_znak():
    z = wczytaj("znak-1024.png")
    return z.crop(z.getchannel("A").getbbox())


def pierwszy_plan(znak, bok):
    """Tarcza na środku przezroczystego kwadratu 108 dp."""
    h = round(bok * WYSOKOSC_TARCZY / 108)
    w = round(h * znak.width / znak.height)
    im = Image.new("RGBA", (bok, bok), (0, 0, 0, 0))
    im.alpha_composite(znak.resize((w, h), Image.LANCZOS), ((bok - w) // 2, (bok - h) // 2))
    return im


def najdalszy_punkt(im):
    """Odległość najdalszego nieprzezroczystego piksela od środka, w dp (bok = 108 dp)."""
    a, s = im.getchannel("A"), im.width / 2
    px = a.load()
    r = max(math.hypot(x + .5 - s, y + .5 - s) for y in range(im.height) for x in range(im.width) if px[x, y] > 40)
    return r * 108 / im.width


def z_maska(im, promien):
    bok, k = im.width, 4
    m = Image.new("L", (bok * k, bok * k), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, bok * k - 1, bok * k - 1), radius=promien * k, fill=255)
    out = im.copy()
    out.putalpha(m.resize((bok, bok), Image.LANCZOS))
    return out


def main():
    znak, pelna, mala = przytnij_znak(), wczytaj("icon-1024.png"), wczytaj("maly-48.png")
    for nazwa, k in GESTOSCI.items():
        d = RES / f"mipmap-{nazwa}"
        bok = round(48 * k)
        kw = mala if bok == 48 else pelna.resize((bok, bok), Image.LANCZOS)
        z_maska(kw, bok * 0.2).save(d / "ic_launcher.png", optimize=True)
        z_maska(kw, bok / 2).save(d / "ic_launcher_round.png", optimize=True)
        fg = pierwszy_plan(znak, round(108 * k))
        assert najdalszy_punkt(fg) <= 33, "tarcza wychodzi poza bezpieczny okrąg 66/108"
        fg.save(d / "ic_launcher_foreground.png", optimize=True)
    for bok in (192, 512):
        pelna.resize((bok, bok), Image.LANCZOS).convert("RGB").save(ASSETS / f"icon-{bok}.png", optimize=True)
    print("ikona zapisana")


if __name__ == "__main__":
    main()
