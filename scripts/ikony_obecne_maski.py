"""Maski cieniowania dla „Obecnych” ikon (1.8.25) — żeby i do nich dało się wybrać paletę.

Prośba usera 24.12.2026: przy „Obecne (bez zmian)” nie da się zmienić palety, bo ikony.webp to gotowy
raster ze stałymi kolorami. Zestawy 01–04 mają maski: kolor = światło + R·kadłub + G·akcent + B·detal
(ikony-zestawy.js, cieniuj()). Ten skrypt robi takie same pliki z samego ikony.webp:

  1. Dla każdej ikony trzy kolory odniesienia: kadłub = najczystszy kolor przeważającego odcienia
     (albo średnia szarość, gdy ikona jest prawie bez koloru), akcent = najciemniejsze piksele,
     detal = najjaśniejsze bezbarwne.
  2. Każdy piksel to nieujemna mieszanka tych trzech kolorów (najmniejsze kwadraty z wagami >= 0,
     sprawdzone wszystkie zbiory aktywne). Wagi przycięte do 1 i zmniejszone tak, żeby mieszanka
     nigdzie nie przekroczyła piksela; RESZTA idzie do „światła”. Dzięki temu kolory, których z trzech
     nie da się złożyć (żółte końcówki KAB, fiolet MiG-31K, znaczniki), zostają jak są, a z kolorami
     odniesienia wychodzi DOKŁADNIE ikony.webp (sprawdza scripts/test_ikony_obecne.py).

Wynik: frontend/assets/nowa-mapa/zestawy/zo-maski.webp, zo-swiatlo.webp (bezstratnie) i zo.json
(kolory odniesienia, klatki, skrót ikony.webp). Po każdej zmianie ikony.webp uruchomić ponownie —
test wykrywa niezgodny skrót.

Użycie: py -I scripts/ikony_obecne_maski.py
"""
import colorsys, hashlib, itertools, json, os
import numpy as np
from PIL import Image

KAT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "frontend", "assets", "nowa-mapa")
IKONY = ["uav", "shahed", "jet", "fpv", "recon", "cruise", "ballistic", "kab", "mig31k", "unknown",
         "aircraft", "helicopter", "fighter", "tanker", "awacs", "heli-attack", "trainer", "transport-jet",
         "transport-prop4", "transport-prop2", "patrol", "bizjet", "airliner", "light-prop", "heli-tandem", "uav-hale"]
POLE, KOLUMNY = 128, 4


def odniesienie(px):
    """px: N×3 w 0..1 → (kadłub, akcent, detal)."""
    hsv = np.array([colorsys.rgb_to_hsv(*p) for p in px])
    nas = (hsv[:, 1] > 0.35) & (hsv[:, 2] > 0.35)
    if nas.mean() > 0.12:
        odc = hsv[nas, 0]
        hist, kr = np.histogram(odc, 36, (0, 1))
        b = hist.argmax()
        w = nas.copy()
        w[nas] = (odc >= kr[b] - 0.04) & (odc <= kr[b + 1] + 0.04)
        s, v = hsv[w, 1], hsv[w, 2]
        czyste = (s >= np.percentile(s, 80)) & (v >= np.median(v))
        k0 = np.median(px[w][czyste], 0)
    else:
        sr = (hsv[:, 2] > 0.35) & (hsv[:, 2] < 0.85)
        k0 = np.median(px[sr], 0) if sr.any() else np.array([0.6, 0.6, 0.6])
    ciem = hsv[:, 2] < 0.28
    k1 = np.median(px[ciem], 0) if ciem.sum() > 20 else np.array([0.16, 0.16, 0.16])
    jas = (hsv[:, 1] < 0.15) & (hsv[:, 2] > 0.82)
    k2 = np.median(px[jas], 0) if jas.sum() > 20 else np.array([0.96, 0.96, 0.96])
    return [np.round(k * 255) for k in (k0, k1, k2)]


def wagi(K, P):
    """Nieujemne najmniejsze kwadraty dla 3 kolorów: K 3×3 (kolumny = kolory), P N×3 → W N×3."""
    najl = np.full(len(P), np.inf)
    W = np.zeros((len(P), 3))
    for r in (1, 2, 3):
        for zb in itertools.combinations(range(3), r):
            Ks = K[:, zb]
            w = P @ np.linalg.pinv(Ks).T                     # N×r
            dop = (w >= -1e-9).all(1)
            blad = ((P - w @ Ks.T) ** 2).sum(1)
            lep = dop & (blad < najl)
            najl[lep] = blad[lep]
            W[lep] = 0
            W[np.ix_(lep, zb)] = np.maximum(w[lep], 0)
    W = np.clip(W, 0, 1)
    mies = W @ K.T                                            # nigdzie ponad piksel — reszta to światło
    with np.errstate(divide="ignore", invalid="ignore"):
        f = np.where(mies > 0, P / mies, 1.0).min(1)
    return W * np.clip(f, 0, 1)[:, None]


def main():
    plik = os.path.join(KAT, "ikony.webp")
    A = np.array(Image.open(plik).convert("RGBA")).astype(float)
    M = np.zeros(A.shape, np.uint8)
    S = np.zeros(A.shape, np.uint8)
    M[..., 3] = 255
    kolory, klatki = {}, {}
    for n, typ in enumerate(IKONY):
        x0, y0 = POLE * (n % KOLUMNY), POLE * (n // KOLUMNY)
        klatki[typ] = [x0, y0]
        c = A[y0:y0 + POLE, x0:x0 + POLE]
        widac = c[..., 3] > 0
        k = odniesienie(c[c[..., 3] > 8][:, :3] / 255)
        kolory[typ] = ["#%02X%02X%02X" % tuple(int(v) for v in x) for x in k]
        K = np.stack(k, 1)
        P = c[widac][:, :3]
        W = wagi(K, P)
        reszta = np.clip(np.round(P - W @ K.T), 0, 255)
        m = np.zeros((POLE, POLE, 3)); s = np.zeros((POLE, POLE, 3))
        m[widac] = np.round(W * 255); s[widac] = reszta
        M[y0:y0 + POLE, x0:x0 + POLE, :3] = m
        S[y0:y0 + POLE, x0:x0 + POLE, :3] = s
        S[y0:y0 + POLE, x0:x0 + POLE, 3] = c[..., 3]
    cel = os.path.join(KAT, "zestawy")
    Image.fromarray(M, "RGBA").save(os.path.join(cel, "zo-maski.webp"), lossless=True, exact=True, method=6)
    Image.fromarray(S, "RGBA").save(os.path.join(cel, "zo-swiatlo.webp"), lossless=True, exact=True, method=6)
    skrot = hashlib.sha256(open(plik, "rb").read()).hexdigest()
    with open(os.path.join(cel, "zo.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump({"wersja": 1, "ikony_sha256": skrot, "atlas": [A.shape[1], A.shape[0]], "klatki": klatki, "kolory": kolory},
                  f, ensure_ascii=False, indent=1)
        f.write("\n")
    print("zapisano zo-maski.webp, zo-swiatlo.webp, zo.json; ikony.webp", skrot[:12])


if __name__ == "__main__":
    main()
