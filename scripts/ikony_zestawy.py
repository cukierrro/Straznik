"""Zestawy ikon 1.8.24: z paczki graficznej (SVG + palety + atlasy cieniowania) robi pliki aplikacji.

Z paczki bierzemy WYŁĄCZNIE dane: kształty ścieżek, kolory i piksele. Każdy SVG jest
rozbierany i sprawdzany (tylko <svg> i <path>, wypełnienia w trzech kolorach zastępczych,
bez stylów, skryptów, odnośników i obrazów); do aplikacji trafiają same ciągi „d” —
aplikacja rysuje je przez Path2D, nie wczytuje SVG jako obrazów.

Użycie: py -I scripts/ikony_zestawy.py <katalog_paczki>
"""
import json, os, re, sys
import xml.etree.ElementTree as ET
from PIL import Image

NS = "{http://www.w3.org/2000/svg}"
SLOT = {"#FF00FF": 0, "#00FFFF": 1, "#FFFF00": 2}        # kadłub, akcent, detal
D_OK = re.compile(r"^[MmLlHhVvCcSsQqTtAaZz0-9.,\s\-eE+]+$")
HEX = re.compile(r"^#[0-9A-Fa-f]{6}$")
CEL = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "frontend", "assets", "nowa-mapa", "zestawy")
IKONY = ["uav", "shahed", "jet", "fpv", "recon", "cruise", "ballistic", "kab", "mig31k", "unknown",
         "aircraft", "helicopter", "fighter", "tanker", "awacs", "heli-attack", "trainer", "transport-jet",
         "transport-prop4", "transport-prop2", "patrol", "bizjet", "airliner", "light-prop", "heli-tandem", "uav-hale"]
PLIKI = [f"{i + 1:02d}_{n}" for i, n in enumerate(IKONY)]


def blad(t):
    raise SystemExit("BŁĄD: " + t)


def sciezki(plik):
    raw = open(plik, "rb").read()
    if len(raw) > 6144:
        blad(f"{plik}: {len(raw)} B")
    low = raw.decode("utf-8").lower()
    for zle in ("<!doctype", "<!entity", "<?xml-stylesheet"):
        if zle in low:
            blad(f"{plik}: {zle}")
    el = ET.fromstring(raw)
    if el.tag != NS + "svg" or el.get("viewBox") != "0 0 512 512":
        blad(f"{plik}: korzeń/viewBox")
    if set(el.attrib) - {"viewBox", "width", "height", "version"}:
        blad(f"{plik}: atrybuty svg {el.attrib}")
    wynik = []
    for e in el:
        if e.tag != NS + "path" or len(e) or (e.text or "").strip():
            blad(f"{plik}: element {e.tag}")
        if set(e.attrib) - {"d", "fill", "fill-rule"}:
            blad(f"{plik}: atrybuty path {e.attrib}")
        kolor, d, regula = (e.get("fill") or "").upper(), e.get("d") or "", e.get("fill-rule") or "nonzero"
        if kolor not in SLOT or not D_OK.match(d) or regula not in ("evenodd", "nonzero"):
            blad(f"{plik}: ścieżka {kolor} {regula}")
        wynik.append([SLOT[kolor], " ".join(d.split()), 1 if regula == "evenodd" else 0])
    if not wynik:
        blad(f"{plik}: brak ścieżek")
    return wynik


def main(paczka):
    meta = json.load(open(os.path.join(paczka, "zestawy.json"), encoding="utf-8"))
    palety = json.load(open(os.path.join(paczka, "palety.json"), encoding="utf-8"))
    atlas = json.load(open(os.path.join(paczka, "cieniowanie", "atlas.json"), encoding="utf-8"))
    if meta["ikony"] != PLIKI:
        blad("lista ikon w paczce inna niż w aplikacji")
    os.makedirs(CEL, exist_ok=True)
    zestawy = []
    for z in meta["zestawy"]:
        zid = z["id"]
        if not re.fullmatch(r"zestaw\d\d", zid):
            blad("id zestawu " + zid)
        nr = zid[-2:]
        dane = {n: sciezki(os.path.join(paczka, zid, p + ".svg")) for n, p in zip(IKONY, PLIKI)}
        json.dump(dane, open(os.path.join(CEL, f"z{nr}.json"), "w", encoding="utf-8"), separators=(",", ":"))
        wpis = {"id": nr, "nazwa": z["nazwa"]}
        if z.get("maski"):
            for rodzaj in ("maski", "swiatlo"):
                im = Image.open(os.path.join(paczka, z[rodzaj]))
                if im.size != (atlas["w"], atlas["h"]):
                    blad(f"{z[rodzaj]}: rozmiar {im.size}")
                im.convert("RGBA").save(os.path.join(CEL, f"z{nr}-{rodzaj}.webp"), lossless=True, quality=100, method=6)
            wpis["cieniowanie"] = True
        zestawy.append(wpis)
    klatki = {}
    for n, p in zip(IKONY, PLIKI):
        x, y, w, h = atlas["frames"][p]
        if w != 128 or h != 128:
            blad("klatka " + p)
        klatki[n] = [x, y]
    pal = []
    for p in meta["palety"]:
        src = palety[p["id"]]
        src = src.get("ikony", src)
        kolory = {}
        for n, f in zip(IKONY, PLIKI):
            k = [src[f][s] for s in ("kadlub", "akcent", "detal")]
            if not all(HEX.match(v) for v in k):
                blad(f"paleta {p['id']} {f}")
            kolory[n] = [v.upper() for v in k]
        pal.append({"id": p["id"], "nazwa": p["nazwa"], "kolory": kolory})
    out = {"wersja": 1, "zestawy": zestawy, "palety": pal, "klatki": klatki, "atlas": [atlas["w"], atlas["h"]]}
    json.dump(out, open(os.path.join(CEL, "zestawy.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("OK", len(zestawy), "zestawów,", len(pal), "palet ->", os.path.normpath(CEL))


if __name__ == "__main__":
    main(sys.argv[1])
