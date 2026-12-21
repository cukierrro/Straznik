# -*- coding: utf-8 -*-
"""Miniatura linku (og:image) strony straznik.eu i instrukcji: 1200x630.

Uniwersalna (decyzja usera z 29.09.2026): bez numeru wersji, daty i zrzutu ekranu, żeby nie
starzała się przy wydaniach. Poprzednia (share-panel-v2.jpg) miała zrzut z 12 września i po
zmianie wyglądu w 1.8.22 pokazywała nieistniejący już ekran. Łuki w tle to motyw ikony, a nie
interfejs aplikacji. Nowa treść = nowa nazwa pliku, bo Facebook i X pamiętają obrazek po adresie.

Uruchomienie (Windows, czcionka Segoe UI):  py scripts/build_share_straznik.py <tarcza.png>
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
NAZWA = "share-straznik-v3.jpg"
W, H, S = 1200, 630, 2


def czcionka(rozmiar, plik="segoeuib.ttf"):
    return ImageFont.truetype("C:/Windows/Fonts/" + plik, rozmiar * S)


def main():
    im = Image.new("RGB", (W * S, H * S))
    d = ImageDraw.Draw(im)
    for y in range(H * S):
        t = y / (H * S)
        d.line([(0, y), (W * S, y)], fill=(int(20 - 11 * t), int(40 - 23 * t), int(72 - 42 * t)))
    # łuki z ikony, rozchodzące się od tarczy
    luki = Image.new("RGBA", im.size, (0, 0, 0, 0))
    ld = ImageDraw.Draw(luki)
    cx, cy = 925 * S, 330 * S
    for i, r in enumerate(range(250, 900, 92)):
        ld.ellipse([cx - r * S, cy - r * S, cx + r * S, cy + r * S],
                   outline=(120, 190, 255, max(10, 58 - 9 * i)), width=3 * S)
    im.paste(luki, (0, 0), luki)
    tarcza = Image.open(sys.argv[1]).convert("RGBA")
    tarcza = tarcza.crop(tarcza.getchannel("A").getbbox())
    h = 430 * S
    tarcza = tarcza.resize((round(tarcza.width * h / tarcza.height), h), Image.LANCZOS)
    poswiata = Image.new("RGBA", im.size, (0, 0, 0, 0))
    ImageDraw.Draw(poswiata).ellipse([cx - 250 * S, cy - 250 * S, cx + 250 * S, cy + 250 * S], fill=(70, 150, 255, 90))
    poswiata = poswiata.filter(ImageFilter.GaussianBlur(70 * S))
    im.paste(poswiata, (0, 0), poswiata)
    im.paste(tarcza, (cx - tarcza.width // 2, cy - h // 2), tarcza)
    d = ImageDraw.Draw(im)
    x, jasny, blekit, szary, bursztyn = 68 * S, (244, 248, 255), (143, 216, 255), (176, 194, 222), (255, 190, 90)
    d.text((x, 64 * S), "STRAŻNIK", font=czcionka(92), fill=jasny)
    d.text((x, 196 * S), "Mapa zagrożeń z powietrza", font=czcionka(44), fill=jasny)
    d.text((x, 252 * S), "i alarmy dla Twojego powiatu", font=czcionka(44), fill=jasny)
    d.text((x, 344 * S), "Android · iPhone · przeglądarka", font=czcionka(31, "segoeui.ttf"), fill=szary)
    d.text((x, 400 * S), "straznik.eu", font=czcionka(46), fill=blekit)
    d.text((x, 532 * S), "Źródło nieoficjalne. Nie zastępuje syren ani RCB.", font=czcionka(25, "segoeui.ttf"), fill=bursztyn)
    im = im.resize((W, H), Image.LANCZOS)
    for katalog in ("frontend/assets", "docs"):
        im.save(ROOT / katalog / NAZWA, quality=90, optimize=True, progressive=False)
    print(NAZWA, im.size, (ROOT / "docs" / NAZWA).stat().st_size, "B")


if __name__ == "__main__":
    main()
