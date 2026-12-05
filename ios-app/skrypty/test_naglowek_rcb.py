"""Pilnuje tłumaczenia nagłówka SPÓŹNIONEGO alertu RCB w rozszerzeniu iOS.

`notify.naglowek_rcb` (05.12.2026) buduje pierwszą linię alarmu z godziny wysyłki
i liczby minut opóźnienia. Reszta stałych zdań jedzie przez dosłowne dopasowanie
(`test_zdania_rozszerzenia.py`), ale tego nagłówka dosłownie dopasować się nie da,
więc `NotificationService.swift` tłumaczy go JEDYNYM wzorcem w całym pliku.

Ryzyko jest takie samo jak przy tabeli ZDANIA, tylko cichsze: gdy serwer zmieni
brzmienie, wzorzec przestanie pasować i alarm przyjdzie po polsku mimo ustawionego
języka — bez żadnego sygnału. Ten test zamienia tę ciszę w błąd.

Uruchamiać z korzenia repozytorium:

    python ios-app/skrypty/test_naglowek_rcb.py

Gdy padnie, poprawne reakcje to: dopasować wzorzec i tłumaczenia w Swifcie do
nowego brzmienia serwera albo świadomie uznać, że tego nagłówka nie tłumaczymy
(i wtedy usunąć wzorzec razem z tym testem). Nie „poprawiać” testu.
"""
import pathlib
import re
import sys

# Test wypisuje tłumaczenie ukraińskie, a konsola Windows stoi na cp1250 — bez tego
# padałby na cyrylicy zamiast na tym, co sprawdza. Tak samo robią skrypty w scripts/.
sys.stdout.reconfigure(encoding="utf-8")

KORZEN = pathlib.Path(__file__).resolve().parents[2]
NOTIFY = KORZEN / "backend" / "app" / "notify.py"
NSE = KORZEN / "ios-app" / "ios" / "App" / "NotificationService" / "NotificationService.swift"

GODZINA, MINUTY = "21:11", "16"          # prawdziwy przypadek z 04.12.2026
bledy: list[str] = []


def czytaj(sciezka: pathlib.Path) -> str:
    if not sciezka.exists():
        print(f"POMIJAM: brak {sciezka.relative_to(KORZEN)}")
        sys.exit(0)
    return sciezka.read_text(encoding="utf-8")


def naglowek_serwera(tresc: str) -> str:
    """Nagłówek, jaki serwer naprawdę wyśle — z f-stringu w `naglowek_rcb`."""
    i = tresc.find("def naglowek_rcb(")
    if i < 0:
        print("BŁĄD: nie ma `naglowek_rcb` w notify.py. Albo serwer przestał wysyłać ten")
        print("      nagłówek (usuń wzorzec i ten test), albo zmienił się kształt kodu.")
        sys.exit(1)
    blok = tresc[i:tresc.find("\ndef ", i + 1)]
    m = re.search(r'return f"(RCB [^"]+)"', blok)
    if not m:
        print("BŁĄD: w `naglowek_rcb` nie ma już f-stringu zaczynającego się od „RCB”.")
        print("      Test przestałby cokolwiek sprawdzać, więc pada zamiast przejść.")
        sys.exit(1)
    # Pola f-stringu zastępujemy konkretnymi wartościami: {d['wyslano_godz']} i {round(opozn)}.
    szkielet = m.group(1)
    pola = re.findall(r"\{[^}]+\}", szkielet)
    if len(pola) != 2:
        print(f"BŁĄD: spodziewałem się dwóch pól w nagłówku, jest {len(pola)}: {szkielet}")
        sys.exit(1)
    return szkielet.replace(pola[0], GODZINA).replace(pola[1], MINUTY)


def wzor_rozszerzenia(tresc: str) -> str:
    m = re.search(r'WZOR_SPOZNIONY_RCB\s*=\s*#"(.+?)"#', tresc, re.S)
    if not m:
        print("BŁĄD: nie znalazłem `WZOR_SPOZNIONY_RCB` jako surowego literału #\"…\"# .")
        print(r"      W zwykłym literale Swift odrzuci „\d” — wzorzec MUSI być surowy.")
        sys.exit(1)
    return m.group(1)


def tlumaczenia(tresc: str) -> dict[str, str]:
    """Tabela SPOZNIONY_RCB ze Swifta.

    Uwaga na pierwszy „]” po nazwie — należy do adnotacji [String: String],
    nie do tablicy. Tabela kończy się nawiasem w osobnej linii."""
    i = tresc.find("SPOZNIONY_RCB: [String: String] = [")
    if i < 0:
        print("BŁĄD: nie ma tabeli SPOZNIONY_RCB w rozszerzeniu.")
        sys.exit(1)
    blok = tresc[i:tresc.index("\n    ]", i)]
    return dict(re.findall(r'"(en|uk)":\s*"([^"]+)"', blok))


def main() -> int:
    naglowek = naglowek_serwera(czytaj(NOTIFY))
    swift = czytaj(NSE)
    wzor = wzor_rozszerzenia(swift)

    print(f"Nagłówek serwera: „{naglowek}”")
    print(f"Wzorzec iOS:      {wzor}")

    dopasowanie = re.fullmatch(wzor, naglowek)
    if not dopasowanie:
        bledy.append("WZORZEC NIE PASUJE do nagłówka serwera — alarm przyjdzie po polsku\n"
                     "  mimo ustawionego języka, i nic o tym nie powie.")
    elif list(dopasowanie.groups()) != [GODZINA, MINUTY]:
        bledy.append(f"Wzorzec pasuje, ale wyciąga {dopasowanie.groups()} zamiast "
                     f"({GODZINA!r}, {MINUTY!r}) — tłumaczenie wstawi złe wartości.")

    szablony = tlumaczenia(swift)
    for jezyk in ("en", "uk"):
        szablon = szablony.get(jezyk)
        if not szablon:
            bledy.append(f"Brak tłumaczenia na „{jezyk}” w tabeli SPOZNIONY_RCB.")
            continue
        if "$1" not in szablon or "$2" not in szablon:
            bledy.append(f"Tłumaczenie „{jezyk}” nie używa $1 i $2, więc zgubi godzinę "
                         f"albo opóźnienie: {szablon}")
            continue
        gotowe = szablon.replace("$1", GODZINA).replace("$2", MINUTY)
        print(f"  {jezyk}: „{gotowe}”")
        if re.search(r"[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]", gotowe):
            bledy.append(f"Tłumaczenie „{jezyk}” zostało po polsku: {gotowe}")

    # Nieznany nagłówek ma przejść bez zmian — tego pilnuje brak dopasowania.
    for obcy in ("Oficjalny Alert RCB dla powiatu",
                 "PONOWNY ALARM: Alert RCB 3. stopnia",
                 "RCB wysłało alert — dotarł do nas później"):
        if re.search(wzor, obcy):
            bledy.append(f"Wzorzec łapie tekst, którego nie powinien: „{obcy}”")

    if bledy:
        print("\nBŁĘDY:\n")
        for b in bledy:
            print(f"  • {b}")
        print(f"\nDo poprawienia w {NSE.relative_to(KORZEN)} "
              f"(WZOR_SPOZNIONY_RCB / SPOZNIONY_RCB).")
        return 1

    print("\nOK — rozszerzenie tłumaczy nagłówek spóźnionego alertu RCB.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
