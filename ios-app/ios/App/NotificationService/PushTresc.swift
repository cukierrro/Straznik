import Foundation

/// Składanie nagłówka alarmu z pola `tresc` (docs/PROJEKT_PUSH_Z_DANYMI.md).
///
/// Serwer wysyła obok polskiego `headline` zwarty JSON z DANYMI nagłówka
/// (`{"v":1,"n":"neptun","o":"shahed","km":"40"}`). Telefon w innym języku składa
/// z nich zdanie sam, według szablonów z `push-teksty.json`. Dzięki temu zmiana
/// brzmienia polskiego zdania na serwerze nie wyłącza już po cichu tłumaczenia:
/// rozszerzenie niczego w tekście nie rozpoznaje.
///
/// Wzorzec: `backend/app/push_tresc.py`, funkcja `zloz`. Ten plik ma iść za nią
/// KROK W KROK — zgodności pilnują wektory `scripts/push_tresc_wzorce.json`
/// (`skrypty/test_push_tresc_swift.swift`, uruchamiany w buildzie).
///
/// ZASADA NADRZĘDNA, ta sama co w całym rozszerzeniu: przy jakiejkolwiek
/// wątpliwości zwracamy błąd, a wołający zostawia polski tekst z serwera.
/// Nieznana wersja, nieznany rodzaj, brak szablonu albo brak pola `{…}` to NIE
/// jest powód, żeby cokolwiek zgadywać.
enum PushTresc {

    enum Blad: Error {
        case nieznane(String)
    }

    static let WERSJA = 1
    static let JEZYKI: Set<String> = ["pl", "en", "uk"]

    /// Szablony z zasobów rozszerzenia. Kopia `frontend/push-teksty.json` ma być
    /// identyczna ze źródłem — pilnuje tego `scripts/test_push_tresc.py`.
    static let szablony: [String: Any]? = {
        guard let url = Bundle.main.url(forResource: "push-teksty", withExtension: "json"),
              let dane = try? Data(contentsOf: url),
              let json = try? JSONSerialization.jsonObject(with: dane) as? [String: Any]
        else { return nil }
        return json
    }()

    /// Nagłówek złożony z napisu `tresc` prosto z `userInfo`. `nil` = cokolwiek
    /// nieznane, czyli wołający pokazuje `headline` z serwera.
    ///
    /// `szablony` podaje się wprost tylko w teście (`skrypty/test_push_tresc_swift.swift`),
    /// który biegnie poza paczką aplikacji i `Bundle.main` nic by mu nie dał.
    static func naglowek(tresc: String?, jezyk: String, szablony sz: [String: Any]? = szablony) -> String? {
        guard let tresc, let sz,
              let dane = tresc.data(using: .utf8),
              let obiekt = try? JSONSerialization.jsonObject(with: dane),
              let t = obiekt as? [String: Any]
        else { return nil }
        return try? zloz(t, jezyk: jezyk, szablony: sz)
    }

    static func zloz(_ t: [String: Any], jezyk: String, szablony sz: [String: Any]) throws -> String {
        // `v` ma być liczbą, nie napisem: `{"v":"1"}` to inny nadawca, nie nasz serwer.
        //
        // NIE sprawdzamy tu, czy to przypadkiem nie wartość logiczna. JSONSerialization
        // oddaje liczby jako NSNumber, a NSNumber(1) odpowiada twierdząco także na
        // `is Bool` — taki strażnik odrzucał WSZYSTKO (bieg 47658985144, 114 odmów na
        // 114 prób). Python zresztą zachowuje się tak samo: `True == 1`.
        guard JEZYKI.contains(jezyk), (t["v"] as? Int) == WERSJA else {
            throw Blad.nieznane("wersja albo język")
        }
        let pon = try slownik(sz, "ponowienie")
        guard let p = t["p"] else { return try baza(t, jezyk: jezyk, sz: sz) }
        let prefiks = try tekst(pon, "prefiks", jezyk)
        switch p as? String {
        case "rcb":    return prefiks + (try wstaw(tekst(pon, "rcb", jezyk), t))
        case "blizej": return prefiks + (try wstaw(tekst(pon, "blizej", jezyk), t))
        case "inne":   return prefiks + (try baza(t, jezyk: jezyk, sz: sz))
        default:       throw Blad.nieznane("ponowienie")
        }
    }

    // MARK: - nagłówek bazowy

    private static func baza(_ t: [String: Any], jezyk: String, sz: [String: Any]) throws -> String {
        let ng = try slownik(sz, "naglowki")
        switch t["n"] as? String {
        case "rcb":
            // Brak albo nieznane `gdzie` to błąd, nie „domyślnie województwo”.
            guard let gdzie = t["gdzie"] as? String, gdzie == "woj" || gdzie == "pow" else {
                throw Blad.nieznane("gdzie")
            }
            return try tekst(ng, "rcb_" + gdzie, jezyk)

        case "rcb_spozniony":
            return try wstaw(tekst(ng, "rcb_spozniony", jezyk), t)

        case "neptun", "neptun_pow":
            let obiekty = try slownik(sz, "obiekty")
            let klucz = (t["o"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "_"
            // Nieznany typ obiektu to nie błąd — serwer robi tak samo i bierze „_”.
            // Brak samego „_” już błędem jest: szablony są wtedy niekompletne.
            let nazwa = try (try? tekst(obiekty, klucz, jezyk)) ?? tekst(obiekty, "_", jezyk)
            var par = t
            par["o"] = nazwa

            if (t["n"] as? String) == "neptun" {
                var s = try wstaw(tekst(ng, t["km"] != nil ? "neptun_km" : "neptun", jezyk), par)
                if t["eta"] != nil { s += try wstaw(tekst(ng, "neptun_eta", jezyk), par) }
                return s
            }
            let nad = (t["nad"] as? String) == "1"
            let nazwaSzablonu = "neptun_pow_" + (nad ? "nad" : "km") + (t["wokol"] != nil ? "_wokol" : "")
            var s = ""
            if t["ile"] != nil { s += try wstaw(tekst(ng, "neptun_pow_ile", jezyk), par) }
            s += try wstaw(tekst(ng, nazwaSzablonu, jezyk), par)
            if t["eta"] != nil { s += try wstaw(tekst(ng, "neptun_pow_eta", jezyk), par) }
            return s

        case "ua_obwod":
            guard let zrodlowa = t["obw"] as? String else { throw Blad.nieznane("obw") }
            // Obwód spoza listy zostaje w zapisie źródłowym — tak samo jak na serwerze.
            let obwody = try slownik(sz, "obwody")
            let obw = (try? tekst(obwody, zrodlowa, jezyk)) ?? zrodlowa
            return try wstaw(tekst(ng, "ua_obwod", jezyk), ["obw": obw])

        case "media":  return try tekst(ng, "media", jezyk)
        case "kilka":  return try tekst(ng, "kilka", jezyk)

        // Zapas NEPTUN-a (1.8.24): nagłówek z własnym przedrostkiem „[zapas, dane
        // przybliżone]”, bo dane są z kanałów, nie z NEPTUN-a. Gałąź `zapas_*`
        // w `push_tresc._baza`. Nazwa miejscowości (`m`) przychodzi łacinką
        // z serwera i NIE jest tłumaczona — zapisu nie zmieniamy.
        case "zapas_obwod":
            let z = try slownik(sz, "zapas")
            guard let zrodlowa = t["obw"] as? String else { throw Blad.nieznane("obw") }
            // Obwód spoza listy zostaje w zapisie źródłowym, jak przy `ua_obwod`.
            let obwody = try slownik(sz, "obwody")
            let obw = (try? tekst(obwody, zrodlowa, jezyk)) ?? zrodlowa
            return try tekst(z, "prefiks", jezyk)
                + (try wstaw(tekst(ng, "zapas_obwod", jezyk), ["obw": obw]))

        case "zapas_obiekt", "zapas_obiekt_pow":
            let z = try slownik(sz, "zapas")
            let doPowiatu = (t["n"] as? String) == "zapas_obiekt_pow"
            let rodzajNaglowka = doPowiatu ? "zapas_obiekt_pow" : "zapas_obiekt"
            // Rola spoza znanych to błąd, nie „domyślnie w okolicy”.
            // 1.8.29: „obwod” — rakieta z zapasu na obwód przy granicy, bez miejscowości.
            // Zdanie jest to samo co przy „cel”, tyle że w miejsce `m` wchodzi nazwa
            // obwodu w mianowniku (`zapas.obwod`, nie `obwody` — tamte są w miejscowniku).
            guard let r = t["r"] as? String, r == "cel" || r == "okol" || r == "obwod" else {
                throw Blad.nieznane("r")
            }
            let naObwod = r == "obwod"
            // Nieznany typ obiektu bierze „_”, jak przy NEPTUN-ie.
            let rodzaje = try slownik(z, "rodzaj")
            let klucz = (t["o"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "_"
            // Bez `przy` szablon odległości ma `{km}`; brak `km` to odmowa (`wstaw`).
            let gdzie = (doPowiatu ? "pow_" : "woj_")
                + ((t["przy"] as? String) == "1" ? "przy" : "km")
            var par = t
            par["rodzaj"] = try (try? tekst(rodzaje, klucz, jezyk)) ?? tekst(rodzaje, "_", jezyk)
            par["co"] = try tekst(z, naObwod ? "cel" : r, jezyk)
            if naObwod {
                guard let zrodlowy = t["obw"] as? String else { throw Blad.nieznane("obw") }
                // Obwód spoza listy to ODMOWA, nie zapis źródłowy jak przy `zapas_obwod`:
                // tam nazwa stoi w zdaniu osobno, a tu wchodzi w miejsce miejscowości,
                // więc cyrylica w polskim zdaniu wyglądałaby na błąd. Wtedy polski nagłówek.
                par["m"] = try tekst(slownik(z, "obwod"), zrodlowy, jezyk)
            }
            par["gdzie"] = try wstaw(tekst(z, gdzie, jezyk), t)
            return try tekst(z, "prefiks", jezyk)
                + (try wstaw(tekst(ng, rodzajNaglowka, jezyk), par))

        default:       throw Blad.nieznane("rodzaj nagłówka")
        }
    }

    // MARK: - podstawianie pól

    private static let POLE = try? NSRegularExpression(pattern: #"\{(\w+)\}"#)

    /// `{pole}` → wartość z danych. Brak pola to BŁĄD, nie puste miejsce: lepszy
    /// polski nagłówek niż zdanie z dziurą.
    private static func wstaw(_ szablon: String, _ par: [String: Any]) throws -> String {
        guard let wzor = POLE else { throw Blad.nieznane("wzorzec pól") }
        let zakres = NSRange(szablon.startIndex..., in: szablon)
        var wynik = ""
        var koniecPoprzedniego = szablon.startIndex
        for m in wzor.matches(in: szablon, range: zakres) {
            guard let calosc = Range(m.range, in: szablon),
                  let nazwaZakres = Range(m.range(at: 1), in: szablon) else {
                throw Blad.nieznane("zakres pola")
            }
            let nazwa = String(szablon[nazwaZakres])
            guard let tekstPola = wartosc(par[nazwa]) else { throw Blad.nieznane("pole " + nazwa) }
            wynik += String(szablon[koniecPoprzedniego..<calosc.lowerBound]) + tekstPola
            koniecPoprzedniego = calosc.upperBound
        }
        return wynik + String(szablon[koniecPoprzedniego...])
    }

    /// Wszystkie pola `tresc` poza `v` są NAPISAMI — serwer formatuje liczby u siebie,
    /// żeby Python, Java i Swift dały ten sam wynik (docs/PROJEKT_PUSH_Z_DANYMI.md).
    /// Cokolwiek innego w polu znaczy, że dane nie są tym, czym je uważamy, więc
    /// odmawiamy i zostaje polski nagłówek — zamiast wstawiać w zdanie „1” albo „true”.
    private static func wartosc(_ w: Any?) -> String? {
        w as? String
    }

    // MARK: - dostęp do szablonów

    private static func slownik(_ d: [String: Any], _ k: String) throws -> [String: Any] {
        guard let w = d[k] as? [String: Any] else { throw Blad.nieznane("brak sekcji " + k) }
        return w
    }

    private static func tekst(_ d: [String: Any], _ k: String, _ jezyk: String) throws -> String {
        guard let w = (d[k] as? [String: Any])?[jezyk] as? String else {
            throw Blad.nieznane("brak szablonu " + k + "/" + jezyk)
        }
        return w
    }
}
