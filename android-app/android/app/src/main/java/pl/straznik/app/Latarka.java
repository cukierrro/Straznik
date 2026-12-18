package pl.straznik.app;

import android.content.Context;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.Log;

/**
 * Miganie latarką przy czerwonym alarmie (18.12.2026, pomysł usera) — opcja domyślnie
 * WYŁĄCZONA. Dla osób niesłyszących i na wypadek, gdy telefon leży ekranem do dołu:
 * migania ekranu wtedy nie widać.
 *
 * Raz na sekundę, celowo wolno: powyżej trzech błysków na sekundę światło bywa groźne dla
 * osób z padaczką światłoczułą. setTorchMode nie wymaga zgody na aparat i nie robi zdjęć.
 * Każdy błąd (aparat zajęty, brak lampy) kończy się brakiem błysku, nigdy brakiem alarmu.
 */
final class Latarka {

    private static final String TAG = "StraznikLatarka";
    static final long POL_CYKLU_MS = 500;
    private static final int BLYSKI_PROBY = 3;
    private static Latarka probna;

    private final CameraManager aparaty;
    private final String aparat;
    private HandlerThread watek;
    private Handler petla;
    private boolean swieci;
    private int zostaloZmian;   // < 0 = bez końca, aż do stop()

    private Latarka(CameraManager aparaty, String aparat) {
        this.aparaty = aparaty;
        this.aparat = aparat;
    }

    /** Aparat z lampą, najchętniej tylny; null = ten telefon latarki nie ma. */
    private static String znajdz(CameraManager m) {
        String inny = null;
        try {
            for (String id : m.getCameraIdList()) {
                CameraCharacteristics c = m.getCameraCharacteristics(id);
                if (!Boolean.TRUE.equals(c.get(CameraCharacteristics.FLASH_INFO_AVAILABLE))) continue;
                Integer strona = c.get(CameraCharacteristics.LENS_FACING);
                if (strona != null && strona == CameraCharacteristics.LENS_FACING_BACK) return id;
                if (inny == null) inny = id;
            }
        } catch (Exception e) {
            Log.w(TAG, "latarka: lista aparatów", e);
        }
        return inny;
    }

    static boolean dostepna(Context ctx) {
        CameraManager m = (CameraManager) ctx.getSystemService(Context.CAMERA_SERVICE);
        return m != null && znajdz(m) != null;
    }

    /** Miga aż do {@link #stop()}; null, gdy latarki nie ma. */
    static Latarka start(Context ctx) {
        return uruchom(ctx, -1);
    }

    /** Trzy błyski po włączeniu opcji — od razu widać, że działa i jak wygląda. */
    static synchronized void proba(Context ctx) {
        if (probna != null) probna.stop();
        probna = uruchom(ctx, BLYSKI_PROBY * 2);
    }

    private static Latarka uruchom(Context ctx, int zmian) {
        try {
            CameraManager m = (CameraManager) ctx.getApplicationContext().getSystemService(Context.CAMERA_SERVICE);
            String id = m == null ? null : znajdz(m);
            if (id == null) return null;
            Latarka l = new Latarka(m, id);
            l.zostaloZmian = zmian;
            l.watek = new HandlerThread("straznik-latarka");   // wywołania aparatu nie blokują ekranu
            l.watek.start();
            l.petla = new Handler(l.watek.getLooper());
            l.petla.post(l.krok);
            return l;
        } catch (Exception e) {
            Log.w(TAG, "latarka: start", e);
            return null;
        }
    }

    private final Runnable krok = new Runnable() {
        @Override public void run() {
            if (zostaloZmian == 0) { stop(); return; }
            if (zostaloZmian > 0) zostaloZmian--;
            ustaw(!swieci);
            petla.postDelayed(this, POL_CYKLU_MS);
        }
    };

    private void ustaw(boolean wlacz) {
        try {
            aparaty.setTorchMode(aparat, wlacz);
            swieci = wlacz;
        } catch (Exception e) {      // aparat zajęty przez inną aplikację — próbujemy dalej
            swieci = false;
        }
    }

    /** Gasi latarkę i kończy wątek; kolejne wywołania nic nie robią. */
    synchronized void stop() {
        if (watek == null) return;
        petla.removeCallbacks(krok);
        petla.post(() -> {
            petla.removeCallbacks(krok);
            ustaw(false);
        });
        watek.quitSafely();
        watek = null;
    }
}
