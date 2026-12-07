package pl.straznik.app;

/**
 * Decyzje o głośności „Alarmy” wokół czerwonego alarmu — bez Androida, żeby dało się
 * je sprawdzić testem (scripts/test_glosnosc_budzika.py).
 *
 * Zgłoszenie z opinii w Google Play (20.11.2026, Motorola edge 70, 1.8.09): po wyciszeniu
 * alarmu w aplikacji systemowy budzik został wyciszony. Do 1.8.13 zapisana głośność „sprzed
 * alarmu” zostawała w pamięci, gdy jej przywrócenie nie doszło do skutku (np. system zamknął
 * aplikację w trakcie alarmu). Następny alarm jej nie nadpisywał, a po nim aplikacja
 * ustawiała głośność sprzed wielu godzin — choćby 0 z nocy — choć użytkownik zdążył ją
 * w międzyczasie zmienić.
 *
 * Od 1.8.14 zapisujemy też głośność, którą ustawiła aplikacja, i porównujemy z nią:
 * jeżeli obecna jest inna, ktoś ją zmienił ręcznie i jego wybór wygrywa.
 */
final class GlosnoscAlarmu {
    private GlosnoscAlarmu() {}

    static final int BRAK = -1;

    /**
     * Przy podnoszeniu głośności: czy zapisać obecną jako „sprzed alarmu”.
     * Stary zapis zostaje tylko wtedy, gdy obecna głośność to wciąż ta ustawiona przez
     * aplikację (alarm za alarmem, bez przywrócenia pomiędzy). Zapis bez znanej głośności
     * ustawionej przez aplikację (z wersji do 1.8.13) traktujemy jak nieaktualny.
     */
    static boolean zapisac(int zapisana, int ustawionaPrzezNas, int obecna) {
        return zapisana == BRAK || ustawionaPrzezNas == BRAK || obecna != ustawionaPrzezNas;
    }

    /**
     * Przy wyciszeniu: czy przywrócić zapisaną głośność. Tylko gdy obecna to wciąż ta
     * ustawiona przez aplikację — inaczej użytkownik zmienił ją sam i tak zostaje.
     */
    static boolean przywrocic(int zapisana, int ustawionaPrzezNas, int obecna) {
        return zapisana != BRAK && ustawionaPrzezNas != BRAK && obecna == ustawionaPrzezNas;
    }

    // ── Głośność syreny Strażnika (1.8.19, prośba usera po opinii z 20.11.2026) ──────
    // Android ma jeden suwak „Alarmy” wspólny dla budzika i Strażnika. Aplikacja może
    // grać CICHEJ niż ten suwak, nie ruszając go — i to robi suwak 0–100 w ustawieniach.
    // Pełny ekran (AlarmActivity) gra własnym odtwarzaczem, więc dostaje dokładną
    // wartość; baner przy telefonie w użyciu gra system z kanału, a kanał ma stały plik
    // dźwięku — stąd cztery kanały z syreną 100 / 75 / 50 / 25 % i zaokrąglenie.

    /** Poziomy kanałów z gotową, przyciszoną syreną (pliki res/raw/syrena_75/50/25 — nazwy na końcu alfabetu, patrz keep.xml). */
    static final int[] POZIOMY_KANALU = {100, 75, 50, 25};

    static int przytnij(int poziom) {
        return Math.max(0, Math.min(100, poziom));
    }

    /**
     * Poziom kanału dla wybranej głośności: 0 = bez syreny, inaczej NAJBLIŻSZY NIŻSZY
     * z czterech — baner nie gra głośniej, niż ustawiono (prośba usera 07.12.2026;
     * wcześniej 90 % dawało pełną syrenę). Wyjątek: 1–24 % → 25 %, bo cichszego pliku
     * nie ma, a cisza przy wybranym poziomie > 0 byłaby gorsza niż lekko głośniej.
     */
    static int poziomKanalu(int poziom) {
        int p = przytnij(poziom);
        if (p == 0) return 0;
        if (p >= 100) return 100;
        if (p >= 75) return 75;
        if (p >= 50) return 50;
        return 25;
    }

    /**
     * Wzmocnienie odtwarzacza dla poziomu 0–100. Kwadrat, nie liniowo: słuch odbiera
     * głośność logarytmicznie, więc „50” brzmi jak połowa (−12 dB), a nie prawie pełna.
     * Te same wartości mają przyciszone pliki syreny (scripts/build_syrena_poziomy.py).
     */
    static float wzmocnienie(int poziom) {
        float x = przytnij(poziom) / 100f;
        return x * x;
    }

    /**
     * Docelowa głośność „Alarmy” przy czerwonym alarmie (od 1.8.19). Systemowego suwaka,
     * którego używa też budzik, nie ruszamy — poza dwoma przypadkami:
     *  - opcja „zawsze pełna głośność” (świadomy wybór użytkownika) → maksimum;
     *  - suwak na zerze → syrena byłaby niesłyszalna, więc na czas alarmu ok. 25 %.
     * Do 1.8.18 alarm podnosił suwak co najmniej do połowy przy każdym czerwonym.
     * Po wyciszeniu wraca poprzednia głośność (zapisac / przywrocic wyżej).
     */
    static int docelowaGlosnosc(int obecna, int max, boolean pelna) {
        if (pelna) return max;
        if (obecna <= 0) return Math.max(1, (max + 3) / 4);
        return obecna;
    }
}
