package pl.straznik.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import java.util.ArrayList;
import java.util.List;

/**
 * WYŁĄCZNIE w buildzie debug (katalog src/debug) — nie trafia do wydania.
 * Pozwala odpalić DOKŁADNIE tę samą ścieżkę alarmu, której używa usługa w tle,
 * bez czekania na realne zdarzenie. Dzięki temu da się zweryfikować migający
 * alarm pełnoekranowy i syrenę przy zamkniętej aplikacji i różnym stanie ekranu:
 *
 *   adb shell am broadcast -a pl.straznik.app.TEST_ALARM --es level high  --ei voiv 0 --ef score 5.5
 *   adb shell am broadcast -a pl.straznik.app.TEST_ALARM --es level elevated --ei voiv 0 --ef score 2.5
 */
public class TestReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent i) {
        if (i == null) return;
        Alarms.createChannels(ctx);
        String level = i.getStringExtra("level");
        if (level == null) level = "high";
        int voiv = i.getIntExtra("voiv", 0);
        double score = i.getDoubleExtra("score", "high".equals(level) ? 5.5 : 2.5);

        // direct=true: uruchom wprost migający ekran alarmu (podgląd UI + syrena),
        // gdy emulatora nie da się uśpić, by wywołać go przez full-screen intent
        if (i.getBooleanExtra("direct", false)) {
            ctx.startActivity(new Intent(ctx, AlarmActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP)
                .putExtra(AlarmActivity.EXTRA_VOIV, Alarms.VOIVS[voiv])
                .putExtra(AlarmActivity.EXTRA_SCORE, score)
                .putExtra(AlarmActivity.EXTRA_TEST, true)
                // --ei min 20: ekran po automatycznym wyciszeniu (limit 15 min)
                .putExtra(AlarmActivity.EXTRA_POSTED_AT, System.currentTimeMillis() - i.getIntExtra("min", 0) * 60000L)
                .putExtra(AlarmActivity.EXTRA_BODY, "• [test] Rakieta kursem na granicę PL, 60 km"));
            return;
        }

        // --ez przyklad true: treść jak z serwera (powiat, nagłówek, trzy powody, spóźnienie)
        if (i.getBooleanExtra("przyklad", false)) {
            List<String> p = new ArrayList<>();
            p.add("• Dron / BpSP — 10,2 km od granicy, kurs na Polskę (+1.2 pkt)");
            p.add("• Rakieta manewrująca — 82 km od granicy, dolot ok. 3 min (+1.7 pkt)");
            p.add("• Fala obiektów: 6 w 15 min bliżej niż 150 km od woj. lubelskiego (+0.6 pkt)");
            Alarms.postAlarm(ctx, voiv, level, 4.3, p, "Dron / BpSP 10,2 km od granicy, powiat chełmski",
                System.currentTimeMillis() - i.getIntExtra("min", 0) * 60000L, true, "powiat chełmski, woj. lubelskie");
            return;
        }

        List<String> reasons = new ArrayList<>();
        reasons.add("• [test] Rakieta kursem na granicę PL, 60 km");
        reasons.add("• [test] Sygnał testowy — weryfikacja alarmu w tle");
        Alarms.postAlarm(ctx, voiv, level, score, reasons);
    }
}
