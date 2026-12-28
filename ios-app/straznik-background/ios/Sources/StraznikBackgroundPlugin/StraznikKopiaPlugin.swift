import Foundation
import UIKit
import Capacitor

/// Kopia ustawień w pliku (1.8.27) — strona iOS tego samego mostu co `KopiaPlugin.java`
/// na Androidzie: ta sama nazwa w JS („StraznikKopia”) i ta sama metoda `udostepnij`,
/// żeby wspólny `app.js` nie musiał rozróżniać systemów.
///
/// Dlaczego wtyczka, skoro `app.js` ma zapas przez `navigator.share`: Web Share z plikiem
/// wymaga świeżego dotknięcia, a kopia powstaje dopiero po potwierdzeniu w oknie „Zapisać
/// ustawienia do pliku?” — gest z tamtego przycisku bywa w WKWebView uznany za zużyty
/// i okno udostępniania się nie otwiera. `UIActivityViewController` nie ma tego warunku.
/// Zapas w `app.js` zostaje: starsze wydanie aplikacji nadal zadziała tą drogą.
///
/// Treść składa i sprawdza frontend (`kopia.js`); tutaj tylko twarde granice: rozmiar,
/// bezpieczna nazwa pliku i jeden plik w katalogu — poprzednia kopia jest kasowana przy
/// następnym zapisie, żeby adresy miejsc nie zalegały w pamięci podręcznej (tak jak
/// `KopiaPlugin.java`; katalogu `tmp/` nie czyścimy po udostępnieniu, bo „Zapisz w Plikach”
/// i poczta czytają plik już po zamknięciu okna).
///
/// Odczyt pliku nie potrzebuje wtyczki: `<input type="file">` otwiera w WKWebView
/// systemowy wybór plików.
///
/// Nic nie idzie na serwer: plik powstaje i zostaje na telefonie, a dokąd trafi, decyduje
/// wyłącznie użytkownik w systemowym oknie.
///
/// UWAGA: Capacitor CLI rozpoznaje klasę pluginu po PIERWSZYM wystąpieniu `@objc(`
/// w pliku — nie dodawać wyżej innych adnotacji tego typu.
@objc(StraznikKopiaPlugin)
public class StraznikKopiaPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "StraznikKopiaPlugin"
    public let jsName = "StraznikKopia"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "udostepnij", returnType: CAPPluginReturnPromise)
    ]

    /// Ten sam limit co przy wczytywaniu (`kopia.js` MAKS_BAJTOW) i co na Androidzie.
    static let maksBajtow = 2 * 1024 * 1024
    static let katalog = "kopia"

    /// Nazwa pliku: tylko litery ASCII, cyfry, kropka, myślnik i podkreślenie; zawsze .json.
    /// Te same reguły co `KopiaPlugin.bezpiecznaNazwa` na Androidzie.
    static func bezpiecznaNazwa(_ nazwa: String?) -> String {
        var n = String((nazwa ?? "").unicodeScalars.filter { s in
            (s >= "a" && s <= "z") || (s >= "A" && s <= "Z") || (s >= "0" && s <= "9")
                || s == "." || s == "-" || s == "_"
        })
        while n.hasPrefix(".") { n.removeFirst() }
        if n.lowercased().hasSuffix(".json") { n = String(n.dropLast(5)) }
        if n.isEmpty { n = "straznik-ustawienia" }
        if n.count > 80 { n = String(n.prefix(80)) }
        return n + ".json"
    }

    @objc func udostepnij(_ call: CAPPluginCall) {
        guard let tresc = call.getString("tresc"), !tresc.isEmpty else {
            call.reject("brak treści kopii")
            return
        }
        let bajty = Data(tresc.utf8)
        guard bajty.count <= Self.maksBajtow else {
            call.reject("kopia większa niż 2 MB")
            return
        }
        let nazwa = Self.bezpiecznaNazwa(call.getString("nazwa"))
        let tytul = call.getString("tytul") ?? "Strażnik"

        let katalog = FileManager.default.temporaryDirectory
            .appendingPathComponent(Self.katalog, isDirectory: true)
        let plik = katalog.appendingPathComponent(nazwa)
        do {
            try? FileManager.default.removeItem(at: katalog)
            try FileManager.default.createDirectory(at: katalog, withIntermediateDirectories: true)
            try bajty.write(to: plik, options: .atomic)
        } catch {
            call.reject("Nie udało się zapisać kopii", nil, error)
            return
        }

        DispatchQueue.main.async { [weak self] in
            guard let widok = self?.bridge?.viewController else {
                call.reject("brak okna aplikacji")
                return
            }
            let okno = UIActivityViewController(
                activityItems: [PlikKopiiDoUdostepnienia(adres: plik, temat: tytul)],
                applicationActivities: nil)
            // iPad: bez źródła okno wyskakujące nie ma się od czego zaczepić i system kończy proces.
            if let pop = okno.popoverPresentationController {
                pop.sourceView = widok.view
                pop.sourceRect = CGRect(x: widok.view.bounds.midX, y: widok.view.bounds.midY,
                                        width: 0, height: 0)
                pop.permittedArrowDirections = []
            }
            okno.completionWithItemsHandler = { _, wybrano, _, blad in
                if let blad {
                    call.reject("Nie udało się udostępnić kopii", nil, blad)
                    return
                }
                // wybrano == false, gdy okno zamknięto bez wyboru — app.js pokazuje „anulowano”
                call.resolve(["ok": wybrano, "nazwa": nazwa])
            }
            widok.present(okno, animated: true)
        }
    }
}

/// Plik do okna udostępniania wraz z tematem dla poczty. Przez `UIActivityItemSource`,
/// a nie `setValue(_:forKey:)` na kontrolerze — tamta droga opiera się na nieudokumentowanym
/// kluczu, a aplikacja idzie do App Review.
private final class PlikKopiiDoUdostepnienia: NSObject, UIActivityItemSource {
    private let adres: URL
    private let temat: String

    init(adres: URL, temat: String) {
        self.adres = adres
        self.temat = temat
    }

    func activityViewControllerPlaceholderItem(_ kontroler: UIActivityViewController) -> Any {
        adres
    }

    func activityViewController(_ kontroler: UIActivityViewController,
                                itemForActivityType rodzaj: UIActivity.ActivityType?) -> Any? {
        adres
    }

    func activityViewController(_ kontroler: UIActivityViewController,
                                subjectForActivityType rodzaj: UIActivity.ActivityType?) -> String {
        temat
    }
}
