package pl.straznik.app;

import com.getcapacitor.JSObject;

/**
 * Co człowiek wybrał na ekranie alarmu PO potwierdzeniu (1.8.23) — do odebrania przez
 * otwieraną aplikację: dokąd ma przejść i że ten alarm jest już potwierdzony, więc nie
 * ma wyć drugi raz.
 *
 * Trzymane w pamięci procesu, a nie w Intencie do MainActivity: ta aktywność jest
 * dostępna z zewnątrz, więc obca aplikacja mogłaby takim Intentem wmówić Strażnikowi
 * potwierdzenie i uciszyć prawdziwy alarm. Odbiera się raz i tylko przez WAZNE_MS.
 */
final class PoAlarmie {
    static final String GROTA = "grota";
    static final String MAPA = "mapa";
    static final String SZCZEGOLY = "szczegoly";
    static final long WAZNE_MS = 10 * 60 * 1000L;

    private static String cel, voiv, pow;
    private static boolean test;
    private static double score;
    private static long kiedy;

    private PoAlarmie() {}

    static synchronized void ustaw(String nowyCel, String nowyVoiv, String nowyPow, double punkty, boolean czyTest) {
        cel = nowyCel; voiv = nowyVoiv; pow = nowyPow; score = punkty; test = czyTest;
        kiedy = System.currentTimeMillis();
    }

    static synchronized boolean czeka() {
        long wiek = System.currentTimeMillis() - kiedy;
        return cel != null && wiek >= 0 && wiek < WAZNE_MS;
    }

    /** Wybór albo pusty obiekt; drugi odczyt zwraca już pusty. */
    static synchronized JSObject odbierz() {
        JSObject o = new JSObject();
        if (czeka()) {
            o.put("cel", cel);
            o.put("voiv", voiv);
            o.put("pow", pow);
            o.put("score", score);
            o.put("test", test);
            o.put("kiedy", kiedy);
        }
        cel = null;
        return o;
    }
}
