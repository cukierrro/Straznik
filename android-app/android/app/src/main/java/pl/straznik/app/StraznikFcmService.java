package pl.straznik.app;

import android.util.Log;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Odbiór pushy FCM. Serwer liczy fuzję raz i przy wzroście poziomu wysyła
 * wiadomość `data` na temat voiv_&lt;region&gt;. Telefon subskrybuje tematy
 * obserwowanych województw, więc dostaje tylko ich alarmy — nawet przy zamkniętej
 * aplikacji, w trybie Doze i przed pierwszym odblokowaniem po restarcie (direct boot).
 *
 * Celowo wiadomości są `data-only`: dzięki temu ZAWSZE trafiają tutaj (system nie
 * wyświetla ich sam), a my sami budujemy powiadomienie —
 * {@link Alarms#postAlarm}, z pełnoekranowym alarmem dla czerwonego.
 */
public class StraznikFcmService extends FirebaseMessagingService {
    private static final String TAG = "StraznikFcm";
    /** Stały dopisek serwera do powodów (notify.py, powiaty.py). */
    static final String ETA_PL = "Szacunek czasu dolotu; dane źródłowe mogą być opóźnione o kilka minut.";

    @Override
    public void onMessageReceived(RemoteMessage remoteMessage) {
        /* Dowód dostarczenia. Zapisujemy KAŻDĄ wiadomość, zanim cokolwiek ją
           odrzuci — także przy wyłączonych alarmach i nieznanym województwie.
           Pytanie, na które to odpowiada, brzmi „czy push w ogóle dotarł do tego
           telefonu", a nie „czy zagrał alarm". Bez tego przy zgłoszeniu „nic nie
           przychodzi" nie da się odróżnić uśpionej aplikacji (push nie dociera)
           od cichego powiadomienia (dociera, ale nie słychać) — a to są dwie
           zupełnie różne naprawy. Zgłoszenia z 06.10.2026, Galaxy S24 i S25+. */
        long odebrano = System.currentTimeMillis();
        Map<String, String> data = remoteMessage.getData();
        long sentAtMs = 0;
        try {
            // „2026-09-13T17:09:16+00:00" — SimpleDateFormat zamiast java.time (minSdk 24)
            sentAtMs = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssXXX", Locale.ROOT)
                .parse(data.get("sent_at")).getTime();
        } catch (Exception ignored) {}
        /* 11.10.2026: alarm wysłany 09:50:56 dotarł na telefon usera 09:52:16 — 80 s.
           Google obniża priorytet pilnym wiadomościom, które nie kończą się widocznym
           powiadomieniem (ocena z 7 dni, osobno dla każdego telefonu), a wtedy uśpiony
           telefon dostaje je dopiero przy przebudzeniu. Zapisujemy, czy to się stało
           (priorytet wysłany vs dostarczony) i ile trwała droga — żeby nie zgadywać. */
        try {
            android.content.SharedPreferences fcm =
                getSharedPreferences("straznik_fcm", android.content.Context.MODE_PRIVATE);
            boolean obnizony = remoteMessage.getOriginalPriority() == RemoteMessage.PRIORITY_HIGH
                && remoteMessage.getPriority() != RemoteMessage.PRIORITY_HIGH;
            fcm.edit()
                .putLong("last_push_at", odebrano)
                .putInt("push_count", fcm.getInt("push_count", 0) + 1)
                .putLong("last_push_delay_ms", sentAtMs > 0 ? Math.max(0, odebrano - sentAtMs) : -1)
                .putBoolean("last_push_deprioritized", obnizony)
                .putInt("deprioritized_count", fcm.getInt("deprioritized_count", 0) + (obnizony ? 1 : 0))
                .apply();
        } catch (Exception ignored) {}

        if (data.isEmpty()) return;

        String voivName = data.get("voiv");
        String level = data.get("level");
        if (voivName == null || level == null) return;
        try {
            Alarms.dziennik(this, "odebrano", voivName, level, new org.json.JSONObject()
                .put("droga", sentAtMs > 0 ? Math.max(0, odebrano - sentAtMs) : -1)
                .put("obnizony", remoteMessage.getOriginalPriority() == RemoteMessage.PRIORITY_HIGH
                    && remoteMessage.getPriority() != RemoteMessage.PRIORITY_HIGH));
        } catch (Exception ignored) {}
        // Użytkownik wyłączył alarmy na tym telefonie. Wypisanie z tematów FCM dociera
        // z opóźnieniem (albo wcale bez internetu), więc sprawdzamy to także tutaj.
        if (Alarms.prefs(this).getBoolean(Alarms.KEY_ALERTS_OFF, false)) {
            Log.i(TAG, "alarmy wyłączone na tym telefonie — pomijam " + voivName + "/" + level);
            Alarms.dziennik(this, "pominiety_wylaczone", voivName, level, null);
            return;
        }

        int voiv = -1;
        for (int i = 0; i < Alarms.VOIVS.length; i++)
            if (Alarms.VOIVS[i].equalsIgnoreCase(voivName)) { voiv = i; break; }
        if (voiv < 0) { Log.w(TAG, "nieznane województwo: " + voivName); return; }

        /* Etap 3 (19.11.2026): dwa tory. Alarm powiatowy (typ=pow, temat pow_<TERYT>)
           albo województwa (temat voiv_*). Telefon przyjmuje wyłącznie tor AKTYWNY —
           ten, którego tematy Firebase potwierdził w całości (BackgroundPlugin.torAktywny).
           W chwili przechodzenia telefon jest zapisany do obu, a serwer wysyła oba, więc
           bez tego każde zdarzenie zadzwoniłoby dwa razy. Gdy toru nie da się odczytać —
           przepuszczamy (lepiej alarm za dużo niż cisza). */
        boolean powiatowy = "pow".equals(data.get("typ"));
        String terc = powiatowy ? data.get("pow") : null;
        String tor = BackgroundPlugin.torAktywny(this);
        if (tor != null && powiatowy != BackgroundPlugin.TOR_POW.equals(tor)) {
            Log.i(TAG, "tor nieaktywny (" + tor + ") — pomijam " + (powiatowy ? "pow_" + terc : voivName) + "/" + level);
            Alarms.dziennik(this, "pominiety_tor", powiatowy ? "pow_" + terc : voivName, level, null);
            return;
        }
        // Zgłoszenie #15: alarm z tematu, który został na serwerach Google po zmianie
        // miejsc, nie może zawyć dla województwa (powiatu), którego użytkownik nie obserwuje.
        if (powiatowy ? (terc == null || !BackgroundPlugin.obserwowanyPowiat(this, terc))
                      : !BackgroundPlugin.obserwowane(this, Alarms.VOIVS[voiv])) {
            Log.i(TAG, "region spoza obserwowanych — pomijam " + (powiatowy ? "pow_" + terc : voivName) + "/" + level);
            Alarms.dziennik(this, "pominiety_region", powiatowy ? "pow_" + terc : voivName, level, null);
            BackgroundPlugin.syncFcmSubscription(this);   // i jeszcze raz wypisz
            return;
        }
        String miejsce = powiatowy ? data.get("miejsce") : null;

        boolean stale = sentAtMs > 0 && System.currentTimeMillis() - sentAtMs > Alarms.STALE_AFTER_MS;

        double score = 0;
        try { score = Double.parseDouble(data.get("score")); } catch (Exception ignored) {}

        /* Kilka miejsc w różnych powiatach = kilka wiadomości jednego zdarzenia. Pierwsza
           dzwoni, kolejne tego samego poziomu w 10 min dopisują się bez dźwięku, wyższy
           poziom i ponowienie dzwonią (Laczenie, po kluczu zdarzenia z serwera).
           Wiadomości województw klucza nie mają — dzwonią jak dotąd. Dopisanie kończy się
           WIDOCZNYM cichym powiadomieniem: pilny push bez powiadomienia obniża priorytet
           następnych (11.10.2026, fcm-obnizony-priorytet). */
        // Nagłówek w języku aplikacji z pola `tresc`; przy czymkolwiek nieznanym — polski
        // `headline` z serwera (Alarms.naglowek nie rzuca). Polski telefon: bez zmian.
        String headline = Alarms.naglowek(this, data);

        Laczenie.Wynik laczenie = Alarms.laczenie(this, data.get("klucz_zdarzenia"), level,
            "1".equals(data.get("ponowienie")), miejsce != null ? miejsce : voivName);
        if (!laczenie.dzwoni) {
            Alarms.createChannels(this);
            if (!stale && MainActivity.isForeground()) {
                java.util.Map<String, String> cichy = new java.util.HashMap<>(data);
                cichy.put("_dolacz", "1");
                BackgroundPlugin.forwardAlarm(cichy);
            }
            Alarms.postDolaczone(this, laczenie, level, headline, sentAtMs);
            Alarms.dziennik(this, "dolaczono", powiatowy ? "pow_" + terc : voivName, level, null);
            return;
        }

        // Audyt B1: przy aplikacji na wierzchu wiadomość była po cichu porzucana, a
        // WebView alarmował tylko o głównym miejscu — alarm dla drugiego miejsca
        // (np. rodzice w innym województwie) przepadał. Teraz świeżą wiadomość
        // przekazujemy do aplikacji, a gdy ta jej nie odbierze — pokazujemy natywnie.
        // 11.10.2026: także wtedy zostawiamy CICHE powiadomienie systemowe. Bez niego
        // pilna wiadomość nie kończyła się niczym widocznym dla Google, a kto często ma
        // otwartą aplikację, dostawał potem alarmy z obniżonym priorytetem (80 s).
        if (!stale && MainActivity.isForeground() && BackgroundPlugin.forwardAlarm(data)) {
            Alarms.createChannels(this);
            Alarms.postShownInApp(this, voiv, level, score, headline, sentAtMs, miejsce);
            Alarms.dziennik(this, "w_aplikacji", voivName, level, null);
            return;
        }

        List<String> reasons = new ArrayList<>();
        String r = data.get("reasons");
        if (r != null && !r.isEmpty())
            for (String line : r.split("\n"))
                if (!line.trim().isEmpty())
                    // powody zostają po polsku (decyzja usera) — poza stałym dopiskiem o czasie dolotu
                    reasons.add(ETA_PL.equals(line.trim()) ? Alarms.t(this, "eta_uwaga", ETA_PL) : line.trim());

        Alarms.createChannels(this);
        Alarms.postAlarm(this, voiv, level, score, reasons, headline, sentAtMs, false, miejsce, terc);
    }

    @Override
    public void onNewToken(String token) {
        // Audyt B3: nowy token (np. po wyczyszczeniu danych Usług Google Play) nie ma
        // żadnych tematów, a aplikacja dalej uważała je za subskrybowane. Zapisujemy
        // wszystkie tematy od nowa.
        Log.i(TAG, "odświeżono token FCM — ponowna subskrypcja tematów");
        try {
            BackgroundPlugin.syncFcmSubscription(getApplicationContext(), true);
        } catch (Exception e) {
            // przed pierwszym odblokowaniem zapis ustawień jest niedostępny — nadrobi to start aplikacji
            Log.w(TAG, "subskrypcja po nowym tokenie", e);
        }
    }
}
