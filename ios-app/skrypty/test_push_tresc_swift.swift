// Składanie nagłówka alarmu w Swifcie na wzorcach z serwera.
//
// `scripts/push_tresc_wzorce.json` generuje `scripts/test_push_tresc.py` z tych samych
// danych, które serwer naprawdę wysyła. Ten test sprawdza, że `PushTresc.naglowek`
// daje DOKŁADNIE te same zdania po polsku, angielsku i ukraińsku — i że przypadki
// z listy `odmowa` odmawia, czyli telefon pokaże polski `headline`.
//
// Po co osobny test w Swifcie: Python i Swift mają inne biblioteki tekstu i inny
// rozbiór JSON-a. Zgodność „na oko” potrafi się rozjechać na ułamkach, pustych
// polach i znakach spoza ASCII, a tego na iPhonie nikt nie zobaczy wcześniej niż
// użytkownik przy alarmie.
//
// Uruchamia go build iOS (krok „Test składania nagłówka”), bo swiftc jest tylko
// na maszynie z macOS. Ręcznie, z katalogu `ios-app`:
//
//     swiftc -swift-version 5 ios/App/NotificationService/PushTresc.swift \
//            skrypty/test_push_tresc_swift.swift -o /tmp/test_push_tresc
//     /tmp/test_push_tresc ..
//
// Całość siedzi w `@main`, bo instrukcje na poziomie pliku Swift dopuszcza wyłącznie
// w `main.swift` — a takiej nazwy w katalogu skryptów nie chcemy.
//
// Gdy padnie, poprawne reakcje to: dociągnąć `PushTresc.swift` do `push_tresc.zloz`
// albo przegenerować wzorce (`py scripts/test_push_tresc.py --zapisz-wzorce`), jeśli
// szablony zmieniły się świadomie. Nie „poprawiać" testu.

import Foundation

@main
struct TestPushTresc {

    static let jezyki = ["pl", "en", "uk"]

    static func wczytaj(_ korzen: String, _ sciezka: String) -> [String: Any] {
        guard let dane = FileManager.default.contents(atPath: korzen + "/" + sciezka),
              let json = try? JSONSerialization.jsonObject(with: dane) as? [String: Any] else {
            print("BŁĄD: nie wczytałem \(sciezka) (korzeń: \(korzen))")
            exit(1)
        }
        return json
    }

    static func main() {
        let korzen = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : ".."
        let szablony = wczytaj(korzen, "frontend/push-teksty.json")
        let wzorce = wczytaj(korzen, "scripts/push_tresc_wzorce.json")

        guard let zlozone = wzorce["zlozone"] as? [[String: Any]],
              let odmowa = wzorce["odmowa"] as? [[String: Any]],
              !zlozone.isEmpty, !odmowa.isEmpty else {
            print("BŁĄD: wzorce bez list `zlozone` i `odmowa` — test przestałby cokolwiek sprawdzać.")
            exit(1)
        }

        var bledy: [String] = []
        var sprawdzonych = 0

        for w in zlozone {
            let opis = (w["opis"] as? String) ?? "?"
            guard let tresc = w["tresc"] as? String else {
                bledy.append("\(opis): wzorzec bez pola `tresc`")
                continue
            }
            for jezyk in jezyki {
                guard let oczekiwane = w[jezyk] as? String else {
                    bledy.append("\(opis): wzorzec bez \(jezyk)")
                    continue
                }
                sprawdzonych += 1
                let wynik = PushTresc.naglowek(tresc: tresc, jezyk: jezyk, szablony: szablony)
                if wynik != oczekiwane {
                    bledy.append("""
                        \(opis) [\(jezyk)]
                              dane:        \(tresc)
                              oczekiwane:  \(oczekiwane)
                              otrzymane:   \(wynik ?? "<odmowa>")
                        """)
                }
            }
        }

        for w in odmowa {
            let opis = (w["opis"] as? String) ?? "?"
            let tresc = w["tresc"] as? String
            for jezyk in jezyki {
                sprawdzonych += 1
                if let wynik = PushTresc.naglowek(tresc: tresc, jezyk: jezyk, szablony: szablony) {
                    bledy.append("\(opis) [\(jezyk)]: miała być odmowa, złożyło „\(wynik)”")
                }
            }
        }

        // Nieznany język też jest odmową: telefon bez ustawionego języka dostaje polski tekst.
        for jezyk in ["de", "", "PL"] {
            sprawdzonych += 1
            if let w = PushTresc.naglowek(tresc: #"{"v":1,"n":"media"}"#, jezyk: jezyk, szablony: szablony) {
                bledy.append("nieznany język „\(jezyk)”: miała być odmowa, złożyło „\(w)”")
            }
        }

        print("Sprawdzonych złożeń: \(sprawdzonych) (wzorców: \(zlozone.count), odmów: \(odmowa.count))")
        if bledy.isEmpty {
            print("OK — Swift składa nagłówki tak samo jak serwer.")
            exit(0)
        }
        print("\nROZJAZD ZE WZORCAMI SERWERA:\n")
        for b in bledy { print("  • \(b)") }
        print("\nDo poprawienia: ios-app/ios/App/NotificationService/PushTresc.swift")
        print("(wzorzec: backend/app/push_tresc.py, funkcja `zloz`)")
        exit(1)
    }
}
