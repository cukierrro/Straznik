"""Check the PL/EN/UK static guide, local links and current screenshot assets."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

from PIL import Image

ROOT = Path(__file__).resolve().parents[1] / "docs"
HISTORICAL = {}   # instrukcja od 1.7.37 używa wyłącznie bieżących zrzutów
# nie-zrzuty (logo hostingu): własny rozmiar i nie liczą się do puli zrzutów
OTHER_IMAGES = {"mikrus-logo.svg": (86, 14)}
# odrębne zrzuty: instrukcja 1.7.95 (wygląd v4) — 28 ekranów × PL/EN/UK, wszystkie
# z 15.10.2026 w docs/screens/1795 (ukraińska ma już własne kadry zamiast angielskich)
# + 7 archiwalnych w historii zmian
# 1.7.96 (16.10.2026): nowa sekcja „Mapa” w ustawieniach — +3 zrzuty set-mapa (PL/EN/UK)
# w docs/screens/1796; set-start i set-aplikacja zastąpione kadrami z 1796 (bez zmiany liczby)
# 1.8.05: +3 zrzuty dziennika alarmów (docs/screens/1805, PL/EN/UK)
# 1.8.07: set-alarmy PL/EN/UK zastąpione kadrami z docs/screens/1807 (data potwierdzenia
#         zapisu do województw) — bez zmiany liczby; stare pliki 1795 zostają w repo
# 1.8.10: places i set-miejsca PL/EN/UK zastąpione kadrami z docs/screens/1810 (pole „Powiat”,
#         pełna lista zapisanych miejsc) — bez zmiany liczby; stare pliki 1795 zostają w repo
# 1.8.10 (mapa powiatów): +6 — mapa-powiaty i karta-powiatu PL/EN/UK; set-mapa zastąpione kadrami z 1810
# 1.8.11: mapa-powiaty i karta-powiatu PL/EN/UK zastąpione kadrami z docs/screens/1811 (pigułka ze
#         strzałkami i punktami powiatu) — bez zmiany liczby; pliki 1810 zostają w repo
# 1.8.12: panel Sygnały — panel i history-panel PL/EN/UK zastąpione kadrami z 1812, +6: panel-powiat
#         i panel-woj PL/EN/UK; pliki 1799 zostają w repo
# 1.8.13: mapa-powiaty PL/EN/UK zastąpione kadrami z docs/screens/1813 (bryły powiatów poniżej
#         progu) — bez zmiany liczby; pliki 1811 zostają w repo
# 1.8.14: set-mapa PL/EN/UK zastąpione kadrami z docs/screens/1814 (wskazówka dla słabszego
#         telefonu) — bez zmiany liczby; pliki 1810 zostają w repo
# 1.8.15: licznik, legend2, object-presumed→object-card, map-uncertain, history-panel,
#         karta-powiatu, mapa-powiaty, panel-powiaty PL/EN/UK zastąpione kadrami z docs/screens/1815
#         — bez zmiany liczby; stare pliki zostają w repo
# 1.8.23: seria docs/screens/1823, nowe klasyczny i alarm-wybor (+6); z 1822 zostają set-alarmy, dziennik, history-panel
# 1.8.24: menu, about, set-mapa, set-aplikacja z docs/screens/1824; nowe ikony, ikony-wybor, ikony-mapa, daltonizm (+12);
#         instrukcje iPhone’a (iOS 1.8.24 jeszcze nie wyszło) dalej pokazują menu i about z 1823 — razem +18
# 1.8.18: attr PL/EN/UK (okienko „Źródła mapy” z PERUN-em) zastąpione kadrami z docs/screens/1818 —
#         bez zmiany liczby; pliki 1795 zostają w repo. Emulator do zrzutów (Pixel_7_zrzuty) ma
#         ekran 1080×2340, nie 2400 — rozmiar jest tu wpisany jawnie dla każdego takiego kadru.
# 1.8.19: sekcja „Dźwięk i godziny ciszy” z suwakiem „Głośność syreny Strażnika” — set-dzwiek
#         i set-dzwiek2 PL/EN/UK zastąpione kadrami z docs/screens/1819 (podpisany APK 1.8.19,
#         Pixel_7, 1080×2400), +3: set-dzwiek3 (godziny ciszy zjechały niżej pod suwak);
#         pliki 1795 zostają w repo
SIZE = {f"screens/1818/attr-{lang}.jpg": (1080, 2340) for lang in ("pl", "en", "uk")}
# 1.8.25: historia na telefonie obróconym poziomo — dwa kadry 2400×1080 (screencap w poziomie) × PL/EN/UK
SIZE.update({f"screens/1825/{n}-{lang}.jpg": (2400, 1080)
             for n in ("historia-poziomo", "historia-poziomo-menu") for lang in ("pl", "en", "uk")})
# 1.8.26: historia w poziomie po zmianach z 27.12 (kolumna ikon) — trzy kadry 2400×1080 × PL/EN/UK w docs/screens/1826
SIZE.update({f"screens/1826/{n}-{lang}.jpg": (2400, 1080)
             for n in ("historia-poziomo", "historia-poziomo-ikony", "historia-poziomo-menu") for lang in ("pl", "en", "uk")})
# 1.8.27: rozwinięta plakietka z « i strzałkami w historii w poziomie (2400×1080), a w pionie Język, tekst i wersja
#         z kopią ustawień i nowe okno zapisu kopii (1080×2400) — docs/screens/1827
SIZE.update({f"screens/1827/historia-poziomo-ikony-{lang}.jpg": (2400, 1080) for lang in ("pl", "en", "uk")})
# 1.8.28: historia w poziomie z przyciskami mapy tuż nad paskiem (2400×1080) — docs/screens/1828
SIZE.update({f"screens/1828/historia-poziomo-{lang}.jpg": (2400, 1080) for lang in ("pl", "en", "uk")})
# 1.8.22 (nowy wygląd): cała seria nowa — 38 ekranów × PL/EN/UK w docs/screens/1822, w tym trzy nowe
#         (karta grupy, „Co znaczą znaki na mapie”, zakładka Oznaczenia); z dawnych serii w instrukcji nic
#         nie zostało, 7 archiwalnych jest tylko w historii zmian. Stare pliki zostają w repo (iPhone).
# 1.8.24: osiem nowych ekranów × PL/EN/UK w docs/screens/1824. Instrukcje iPhone'a przeszły z 1823/menu
#         i 1823/about na 1824 (te same ekrany się zmieniły), więc sześć plików 1823 przestało być
#         używane i liczba spadła ze 145 do 139. Pliki zostają w repo, jak setki starszych.
# 1.8.25: osiem ekranów × PL/EN/UK w docs/screens/1825 (menu, about, set-aplikacja, ikony, ikony-wybor, legend2,
#         historia-poziomo, historia-poziomo-menu); instrukcje Androida przeszły z 1824/1823 na 1825, iPhone zostaje
#         przy starszych (iOS wychodzi osobno), więc przestały być używane tylko trzy pliki — 139 + 24 − 3 = 160.
# iOS 1.8.25: instrukcje iPhone'a też przeszły na 1825 (menu, about, ikony, ikony-wybor, legend2) i wzięły
#         historia-poziomo oraz historia-poziomo-menu, już policzone przy Androidzie. Ostatnimi stronami, które
#         używały 1824/menu, 1824/about, 1824/ikony, 1824/ikony-wybor i 1823/legend2, były właśnie instrukcje
#         iPhone'a, więc tych piętnaście plików wypadło z użycia: 160 − 15 = 145. Pliki zostają w repo.
# 1.8.26: historia w poziomie — instrukcje Androida przeszły z 1825/historia-poziomo(-menu) na trzy kadry 1826
#         (doszła historia-poziomo-ikony): +9 plików w użyciu. Na gałęzi Androida dawało to 163; tutaj liczba
#         startowa jest inna (145), bo instrukcje iPhone'a są już na serii 1825.
# iOS 1.8.26: instrukcje iPhone'a też przeszły na kadry 1826 (trzy zamiast dwóch), więc sześć plików
#         1825/historia-poziomo(-menu) PL/EN/UK przestało być używanych: 145 + 9 − 6 = 148. Pliki zostają w repo.
# 1.8.27: 1825/set-aplikacja i 1826/historia-poziomo-ikony zastąpione kadrami 1827, doszło okno kopii-zapis.
#         Na gałęzi Androida dawało to 163 − 6 + 9 = 166; tutaj inaczej, bo 1826/historia-poziomo-ikony było
#         w użyciu DWA razy (instrukcje Androida i iPhone'a), a 1825/set-aplikacja ani razu w iphone*.html:
#         148 + 9 (kadry 1827) − 3 (1825/set-aplikacja) = 154.
# iOS 1.8.27: instrukcje iPhone'a też przeszły na 1827/historia-poziomo-ikony i pokazują okno kopii (kadr już
#         liczony), więc trzy pliki 1826/historia-poziomo-ikony PL/EN/UK wypadły z użycia: 154 − 3 = 151.
# 1.8.28: 1826/historia-poziomo zastąpione kadrami 1828 (przyciski mapy nad paskiem). Na gałęzi Androida
#         wyszło 166 − 3 + 3 = 166; tutaj kadr 1826 był w użyciu DWA razy (instrukcje Androida i iPhone'a),
#         więc po samym scaleniu byłoby 151 + 3 = 154, a po przeniesieniu instrukcji iPhone'a na 1828
#         trzy pliki 1826/historia-poziomo PL/EN/UK wypadły z użycia: 154 − 3 = 151. Pliki zostają w repo.
# 1.8.29: historia w pionie — instrukcje Androida przeszły z 1823/history i 1823/history-zwiniety na kadry 1829,
#         doszła historia-pion-plakietka. Na gałęzi Androida dało to 166 + 9 = 175, bo kadry 1823 zostały w użyciu
#         w instrukcjach iPhone'a; tutaj instrukcje iPhone'a też przeszły na 1829, więc sześć plików 1823 wypadło
#         z użycia: 151 + 9 − 6 = 154. Pliki zostają w repo.
EXPECTED_SHOTS = 154


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.path, self.ids, self.refs, self.images = path, set(), [], []
        self.sections = []
        self.feed(path.read_text(encoding="utf-8"))

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            assert attrs["id"] not in self.ids, (self.path, "duplicate id", attrs["id"])
            self.ids.add(attrs["id"])
        if tag == "section":
            self.sections.append(attrs["id"])
        for name in ("src", "href"):
            if name in attrs:
                self.refs.append(attrs[name])
        if tag == "img":
            assert attrs.get("alt", "").strip(), (self.path, "missing alt")
            src = attrs["src"]
            expected = OTHER_IMAGES.get(src) or SIZE.get(src) or HISTORICAL.get(src, (1080, 2400))
            assert (int(attrs.get("width", 0)), int(attrs.get("height", 0))) == expected
            if src not in OTHER_IMAGES:
                self.images.append(src)


def main():
    pages = {name: Page(ROOT / name)
             for name in ("index.html", "en.html", "uk.html", "zmiany.html", "zmiany-en.html",
                          "iphone.html", "iphone-en.html", "iphone-uk.html")}
    # trzy języki instrukcji: polski (źródło), angielski, ukraiński (od 23.09.2026)
    assert pages["index.html"].sections == pages["en.html"].sections
    assert pages["index.html"].sections == pages["uk.html"].sections
    # instrukcja iPhone'a: te same rozdziały w trzech językach (ukraińska od 22.12.2026)
    assert pages["iphone.html"].sections == pages["iphone-en.html"].sections
    assert pages["iphone.html"].sections == pages["iphone-uk.html"].sections
    # historia zmian: te same wydania w obu językach, każde z własną sekcją
    assert pages["zmiany.html"].sections == pages["zmiany-en.html"].sections
    assert len(pages["zmiany.html"].sections) >= 12, pages["zmiany.html"].sections
    images = set()
    for page in pages.values():
        images.update(page.images)
        for ref in page.refs:
            url = urlsplit(ref)
            if url.scheme or url.netloc:
                continue
            target = ROOT / unquote(url.path) if url.path else page.path
            assert target.is_file(), (page.path, "missing file", ref)
            if url.fragment and target.name in pages:
                assert unquote(url.fragment) in pages[target.name].ids, (page.path, ref)
    for path in images:
        with Image.open(ROOT / path) as shot:
            fmt = "PNG" if path.endswith(".png") else "JPEG"
            assert shot.format == fmt and shot.size == (SIZE.get(path) or HISTORICAL.get(path, (1080, 2400))), path
            shot.verify()
    assert len(images) == EXPECTED_SHOTS and set(HISTORICAL).issubset(images), images
    share = ROOT / "share-straznik-v3.jpg"
    assert share.read_bytes() == (ROOT.parent / "frontend/assets/share-straznik-v3.jpg").read_bytes()
    with Image.open(share) as card:
        assert card.format == "JPEG" and card.size == (1200, 630)
    for file, expected in [(ROOT / "index.html", "https://cukierrro.github.io/Straznik/share-straznik-v3.jpg"),
                           (ROOT / "en.html", "https://cukierrro.github.io/Straznik/share-straznik-v3.jpg"),
                           (ROOT / "uk.html", "https://cukierrro.github.io/Straznik/share-straznik-v3.jpg"),
                           (ROOT / "iphone.html", "https://cukierrro.github.io/Straznik/share-straznik-v3.jpg"),
                           (ROOT / "iphone-en.html", "https://cukierrro.github.io/Straznik/share-straznik-v3.jpg"),
                           (ROOT / "iphone-uk.html", "https://cukierrro.github.io/Straznik/share-straznik-v3.jpg"),
                           (ROOT.parent / "frontend/index.html", "https://straznik.eu/assets/share-straznik-v3.jpg")]:
        html = file.read_text(encoding="utf-8")
        assert f'property="og:image" content="{expected}"' in html
        assert f'name="twitter:image" content="{expected}"' in html
    print(f"OK: 3 languages, {len(pages['index.html'].sections)} matching sections "
          f"+ iPhone guide in 3 languages ({len(pages['iphone.html'].sections)} sections), "
          f"{EXPECTED_SHOTS} screenshots, local links, alt text and shared 1200x630 preview.")


if __name__ == "__main__":
    main()
