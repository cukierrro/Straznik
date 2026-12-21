package pl.straznik.app;

import android.app.NotificationManager;
import android.content.Context;
import android.media.AudioManager;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.google.firebase.messaging.FirebaseMessaging;

import com.getcapacitor.JSObject;
import com.getcapacitor.JSArray;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * Most JS ↔ warstwa natywna: stan powiadomień, subskrypcja tematu FCM regionu,
 * zgody systemowe (powiadomienia, alarm pełnoekranowy, wyjątek baterii).
 *
 * Usługa pierwszoplanowa w tle została WYCOFANA (Android 15/16 ubijał `dataSync`
 * FGS) — alarmy przy zamkniętej aplikacji dostarcza push FCM per województwo,
 * więc ten plugin nie steruje już żadną usługą.
 */
@CapacitorPlugin(name = "StraznikBackground")
public class BackgroundPlugin extends Plugin {

    /** Prefs współdzielone z resztą warstwy natywnej — trzymamy tu wybrany region. */
    private static final String PREFS = "straznik_bg";
    private static final String KEY_HOME = "home_voiv";
    private static final String KEY_REGIONS = "observed_voivs";

    /** Żywa instancja pluginu (WebView działa) — do przekazania pusha otwartej aplikacji. */
    private static volatile BackgroundPlugin instance;

    @Override
    public void load() {
        instance = this;
    }

    /**
     * Audyt B1: aplikacja na wierzchu dostaje push jako zdarzenie „fcmAlarm” i sama
     * pokazuje alarm dla KAŻDEGO obserwowanego województwa (z deduplikacją po
     * event_id). Zwraca false, gdy WebView nie nasłuchuje — wtedy alarm pokazuje
     * warstwa natywna, więc wiadomość nigdy nie przepada.
     */
    static boolean forwardAlarm(java.util.Map<String, String> data) {
        BackgroundPlugin p = instance;
        if (p == null || !p.hasListeners("fcmAlarm")) return false;
        try {
            JSObject ev = new JSObject();
            for (java.util.Map.Entry<String, String> e : data.entrySet()) ev.put(e.getKey(), e.getValue());
            p.notifyListeners("fcmAlarm", ev);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /** Ekran alarmu oddał wybór, a aplikacja już działa — niech go odbierze (1.8.23). */
    static void powiadomPoAlarmie() {
        BackgroundPlugin p = instance;
        if (p == null || !p.hasListeners("poAlarmie")) return;
        try { p.notifyListeners("poAlarmie", new JSObject()); } catch (Exception ignored) {}
    }

    /** Co wybrano na ekranie alarmu po potwierdzeniu; pusty obiekt — nic nie czeka. */
    @PluginMethod
    public void poAlarmie(PluginCall call) {
        call.resolve(PoAlarmie.odbierz());
    }

    /**
     * Województwo wybrane w ustawieniach. Nazwa regionu wyznacza temat FCM
     * (voiv_&lt;region&gt;), więc po każdej zmianie przepinamy subskrypcję.
     */
    @PluginMethod
    public void setHomeVoivodeship(PluginCall call) {
        String v = call.getString("voivodeship");
        java.util.Set<String> regions = new java.util.HashSet<>();
        if (isKnownVoivodeship(v)) regions.add(v);
        getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString(KEY_HOME, v == null ? "" : v).putStringSet(KEY_REGIONS, regions).apply();
        syncFcmSubscription(getContext());
        call.resolve();
    }

    /** Otrzymuje wyłącznie zbiór województw obserwowanych przez użytkownika.
     * Nazwy profili, miasta, adresy i współrzędne nigdy nie przechodzą do FCM. */
    @PluginMethod
    public void setObservedVoivodeships(PluginCall call) {
        JSArray input = call.getArray("voivodeships", new JSArray());
        java.util.Set<String> regions = new java.util.LinkedHashSet<>();
        String home = "";
        for (int i = 0; i < input.length(); i++) {
            String value = input.optString(i, "");
            if (isKnownVoivodeship(value)) {
                if (home.isEmpty()) home = value;
                regions.add(value);
            }
        }
        android.content.SharedPreferences.Editor ed = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString(KEY_HOME, home).putStringSet(KEY_REGIONS, regions);
        // Etap 3 (19.11.2026): powiaty zapisanych miejsc — same numery TERYT, policzone
        // w aplikacji z miejsc (frontend/powiaty.js) — i tor wskazany przez serwer.
        // Starsza warstwa JS ich nie podaje: wtedy zostaje to, co było.
        JSArray pow = call.getArray("powiaty", null);
        if (pow != null) {
            java.util.Set<String> powiaty = new java.util.LinkedHashSet<>();
            for (int i = 0; i < pow.length(); i++) {
                String t = pow.optString(i, "");
                if (t.matches("\\d{4}")) powiaty.add(t);
            }
            ed.putStringSet(KEY_POWIATY, powiaty);
        }
        String tryb = call.getString("tematy", null);
        if (TOR_POW.equals(tryb) || TOR_WOJ.equals(tryb)) ed.putString(KEY_TRYB, tryb);
        ed.commit();
        // „Alarmy na tym telefonie” wyłączone (zgłoszenie 14–15.09.2026): flaga w pamięci
        // dostępnej przed odblokowaniem, żeby usługa FCM odrzucała alarmy także wtedy,
        // gdy wypisanie z tematu jeszcze nie dotarło do Firebase.
        // commit(), nie apply(): localStorage WebView zapisuje się z opóźnieniem i ginął
        // przy zamknięciu aplikacji (sprawdzone na emulatorze 15.09.2026) — ta flaga jest
        // źródłem prawdy, więc musi być na dysku, zanim wrócimy do JS.
        Alarms.prefs(getContext()).edit()
            .putBoolean(Alarms.KEY_ALERTS_OFF, Boolean.TRUE.equals(call.getBoolean("alertsOff", false))).commit();
        syncFcmSubscription(getContext());
        call.resolve();
    }

    /**
     * Czy telefon obserwuje to województwo (zgłoszenie #15, 21.10.2026). Drugie
     * zabezpieczenie obok wypisania z tematów: alarm z tematu, który został na serwerach
     * Google, nie może zawyć dla województwa spoza miejsc użytkownika. Gdy ustawień nie da
     * się odczytać (np. przed odblokowaniem telefonu) — przepuszczamy: lepiej alarm za dużo
     * niż cisza. Bez zapisanej listy obowiązuje dawny domyślny zestaw z syncFcmSubscription.
     */
    static boolean obserwowane(Context c, String voiv) {
        try {
            android.content.SharedPreferences bg = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            if (bg.contains(KEY_REGIONS))
                return bg.getStringSet(KEY_REGIONS, java.util.Collections.<String>emptySet()).contains(voiv);
            String home = bg.getString(KEY_HOME, "");
            if (isKnownVoivodeship(home)) return home.equals(voiv);
            for (int i : new int[]{0, 1, 2, 6}) if (Alarms.VOIVS[i].equals(voiv)) return true;
            return false;
        } catch (Exception e) {
            return true;
        }
    }

    /* ── Etap 3: tor tematów (19.11.2026) ─────────────────────────────────────────
       KEY_TRYB — tor wskazany przez serwer (pole `tematy` w /api/state), zapisany przez JS.
       „tor_aktywny” (prefs straznik_fcm) — tor, którego wiadomości telefon PRZYJMUJE.
       Zmienia się dopiero, gdy Firebase potwierdzi zapis do WSZYSTKICH tematów nowego toru;
       wypis ze starego idzie dopiero po tej chwili. Do tego czasu telefon słucha starego
       toru, a wiadomości nowego odrzuca — więc ani przerwy, ani podwójnego alarmu. */
    static final String KEY_POWIATY = "observed_powiaty";
    static final String KEY_TRYB = "tematy_tryb";
    static final String KEY_TOR_AKTYWNY = "tor_aktywny";
    /** Tematy pow_* kiedykolwiek zlecone — z nich wypisujemy (nie z 380 naraz). */
    static final String KEY_POW_ZNANE = "pow_znane";
    static final String TOR_WOJ = "woj", TOR_POW = "pow";

    static String torAktywny(Context c) {
        try {
            return TOR_POW.equals(c.getSharedPreferences("straznik_fcm", Context.MODE_PRIVATE)
                .getString(KEY_TOR_AKTYWNY, TOR_WOJ)) ? TOR_POW : TOR_WOJ;
        } catch (Exception e) {
            return null;    // nie wiadomo — odbiór przepuszcza oba tory (lepiej za dużo niż cisza)
        }
    }

    /** Czy powiat jest wśród powiatów zapisanych miejsc. Błąd odczytu — przepuszczamy. */
    static boolean obserwowanyPowiat(Context c, String terc) {
        try {
            return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .getStringSet(KEY_POWIATY, java.util.Collections.<String>emptySet()).contains(terc);
        } catch (Exception e) {
            return true;
        }
    }

    static String powTopic(String terc) { return "pow_" + terc; }

    private static boolean isKnownVoivodeship(String value) {
        if (value == null) return false;
        for (String v : Alarms.VOIVS) if (v.equals(value)) return true;
        return false;
    }

    /**
     * Temat FCM dla województwa. Nazwy tematów muszą być ASCII, a województwa mają
     * polskie znaki — mapujemy je 1:1 na ASCII. Ten sam slug liczy backend
     * (config.voiv_topic), więc obie strony trafiają w ten sam temat.
     */
    static String voivTopic(String name) {
        String s = name.toLowerCase()
            .replace('ą', 'a').replace('ć', 'c').replace('ę', 'e').replace('ł', 'l')
            .replace('ń', 'n').replace('ó', 'o').replace('ś', 's').replace('ź', 'z')
            .replace('ż', 'z');
        return "voiv_" + s;
    }

    /**
     * Dopasowuje subskrypcje tematów FCM do obserwowanych województw. Dla starej
     * instalacji bez nowego ustawienia zachowuje dotychczasowy region albo ścianę
     * wschodnią. Wywoływane przy starcie aplikacji i po każdej zmianie miejsc.
     */
    static void syncFcmSubscription(Context c) {
        syncFcmSubscription(c, false);
    }

    /**
     * Audyt B3: subskrypcje były różnicowe i zapisywane bez sprawdzenia wyniku, więc
     * nowy token bez tematów albo nieudane zapisanie tematu dawały trwałą ciszę przy
     * komunikacie „Powiadomienia gotowe”. Teraz przy każdym starcie zapisujemy
     * WSZYSTKIE docelowe tematy (operacja idempotentna), a stan utrwalamy dopiero po
     * potwierdzeniu przez FCM.
     */
    static void syncFcmSubscription(Context c, boolean forceAll) {
        syncFcmSubscription(c, forceAll, 0);
    }

    /**
     * 1.8.08 — wyścig synchronizacji (znaleziony 7.11.2026 na emulatorze): zamknięcie
     * ustawień przy 0 miejsc uruchamiało wypisanie z 16 tematów, a zapis miejsca chwilę
     * później drugą synchronizację. Starsza mogła zapisać stan po nowszej albo nie zapisać
     * go wcale, więc wiersz w ustawieniach pokazywał „Wypisywanie…” albo stan sprzed
     * zmiany aż do ponownego uruchomienia, choć Firebase zapisał tematy poprawnie.
     * Dlatego:
     *  - każda synchronizacja ma numer pokolenia (jak syncGeneration na iPhonie) i stan
     *    zapisuje tylko najnowsza;
     *  - flagi „w toku” ustawiamy od nowa na starcie każdej synchronizacji, więc nowsza
     *    zdejmuje „Wypisywanie…” po starszej;
     *  - nie zakładamy, że każde zadanie Firebase się zakończy. Firebase nie scala
     *    operacji, ale (firebase-messaging, TopicsSubscriber/TopicsSyncTask) operacja
     *    dodana dokładnie w chwili, gdy jego kolejka się opróżnia, czeka do następnego
     *    startu synchronizacji, a odmowy „za dużo zapytań” ponawia po 30 s, 60 s… do 8 h.
     *    Bez potwierdzenia po SYNC_RETRY_MS powtarzamy synchronizację (operacje są
     *    idempotentne), co przy okazji budzi utkniętą kolejkę Firebase.
     */
    private static final java.util.concurrent.atomic.AtomicLong SYNC_GEN =
        new java.util.concurrent.atomic.AtomicLong();
    /** Chwila ostatniego potwierdzenia JAKIEJKOLWIEK operacji tematu (dowolnego pokolenia).
     * Pomiar 9.11.2026 (emulator, podpis wydania): jedna operacja trwa ok. 0,6 s, więc pięć
     * szybkich zmian to ok. 85 operacji i prawie minuta pracy Firebase. Straż ponawiająca
     * po 45 s bez względu na postęp dokładała wtedy kolejne operacje i wydłużała całość
     * do 2 min. Ponawiamy więc tylko wtedy, gdy Firebase od SYNC_RETRY_MS nic nie potwierdził. */
    private static final java.util.concurrent.atomic.AtomicLong OSTATNI_POSTEP =
        new java.util.concurrent.atomic.AtomicLong();
    static final long SYNC_RETRY_MS = 45_000;
    static final int SYNC_MAX_RETRY = 2;
    /** Ile razy straż może odłożyć ponowienie, bo Firebase wciąż robi postępy (ok. 15 min). */
    static final int SYNC_MAX_ODLOZEN = 20;

    private static void straz(Context app, boolean forceAll, int retry, long gen,
                              java.util.concurrent.atomic.AtomicBoolean done, int odlozenia) {
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> {
            if (done.get() || SYNC_GEN.get() != gen) return;
            long cisza = System.currentTimeMillis() - OSTATNI_POSTEP.get();
            if (cisza < SYNC_RETRY_MS && odlozenia < SYNC_MAX_ODLOZEN) {
                // Firebase pracuje (potwierdził coś niedawno) — czekamy dalej, nie dokładamy operacji
                straz(app, forceAll, retry, gen, done, odlozenia + 1);
                return;
            }
            if (retry >= SYNC_MAX_RETRY) return;
            android.util.Log.w("Straznik", "FCM nic nie potwierdził od " + cisza
                + " ms — ponawiam synchronizację (" + (retry + 1) + "/" + SYNC_MAX_RETRY + ")");
            syncFcmSubscription(app, forceAll, retry + 1);
        }, SYNC_RETRY_MS);
    }

    private static void syncFcmSubscription(Context c, boolean forceAll, int retry) {
        if (com.google.firebase.FirebaseApp.getApps(c).isEmpty()) {   // aplikacja podglądowa
            c.getSharedPreferences("straznik_fcm", Context.MODE_PRIVATE).edit()
                .putString("topics_error", "brak Firebase").apply();
            return;
        }
        final Context app = c.getApplicationContext() != null ? c.getApplicationContext() : c;
        final long gen = SYNC_GEN.incrementAndGet();
        final java.util.concurrent.atomic.AtomicBoolean done = new java.util.concurrent.atomic.AtomicBoolean(false);
        java.util.Set<String> voivTarget = new java.util.HashSet<>();
        android.content.SharedPreferences bg = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        if (bg.contains(KEY_REGIONS)) {
            for (String region : bg.getStringSet(KEY_REGIONS, java.util.Collections.<String>emptySet()))
                if (isKnownVoivodeship(region)) voivTarget.add(voivTopic(region));
        } else {
            String home = bg.getString(KEY_HOME, "");
            if (isKnownVoivodeship(home)) voivTarget.add(voivTopic(home));
            else for (int i : new int[]{0, 1, 2, 6}) voivTarget.add(voivTopic(Alarms.VOIVS[i]));
        }
        // Etap 3: tor powiatów, gdy serwer go wskazał I aplikacja policzyła powiaty miejsc.
        // Bez policzonych powiatów (np. nie wczytały się granice) zostajemy na
        // województwach — przejście na pusty zestaw tematów oznaczałoby ciszę.
        // Bez żadnego województwa (alarmy wyłączone, brak miejsc) cel jest pusty w obu torach.
        java.util.Set<String> powTarget = new java.util.HashSet<>();
        for (String t : bg.getStringSet(KEY_POWIATY, java.util.Collections.<String>emptySet()))
            if (t.matches("\\d{4}")) powTarget.add(powTopic(t));
        final String tryb = TOR_POW.equals(bg.getString(KEY_TRYB, TOR_WOJ)) ? TOR_POW : TOR_WOJ;
        final boolean naPow = TOR_POW.equals(tryb) && !powTarget.isEmpty();
        final java.util.Set<String> target = voivTarget.isEmpty() ? voivTarget : (naPow ? powTarget : voivTarget);
        final String torDocelowy = target.isEmpty() ? tryb : (naPow ? TOR_POW : TOR_WOJ);
        android.content.SharedPreferences p =
            c.getSharedPreferences("straznik_fcm", Context.MODE_PRIVATE);
        java.util.Set<String> current = new java.util.HashSet<>(
            p.getStringSet("topics", java.util.Collections.<String>emptySet()));
        java.util.Set<String> znane = new java.util.HashSet<>(
            p.getStringSet(KEY_POW_ZNANE, java.util.Collections.<String>emptySet()));
        for (String t : target) if (t.startsWith("pow_")) znane.add(t);
        // Wszystko, z czego trzeba się wypisać, gdy cel zostanie potwierdzony: każde
        // województwo i każdy powiat kiedykolwiek zlecony (zgłoszenie #15: własna lista
        // bywa niepełna, więc województwa wszystkie; powiatów nie zgadujemy z 380).
        final java.util.Set<String> doWypisania = new java.util.HashSet<>(current);
        for (String v : Alarms.VOIVS) doWypisania.add(voivTopic(v));
        doWypisania.addAll(znane);
        doWypisania.removeAll(target);
        FirebaseMessaging fm = FirebaseMessaging.getInstance();
        final java.util.Set<String> confirmed = java.util.Collections.synchronizedSet(new java.util.HashSet<>());
        final java.util.concurrent.atomic.AtomicInteger pending =
            new java.util.concurrent.atomic.AtomicInteger(target.size());
        long teraz = System.currentTimeMillis();
        p.edit().putString("topics_error", "").putStringSet(KEY_POW_ZNANE, znane)
            .putBoolean("topics_unsubscribing", target.isEmpty()).putLong("topics_unsub_at", teraz)
            .putBoolean("topics_syncing", !target.isEmpty()).putLong("topics_sync_at", teraz).apply();
        // Straż: Firebase ucichł bez potwierdzenia → ta sama synchronizacja jeszcze raz
        // (najwyżej SYNC_MAX_RETRY). Nowsza synchronizacja albo potwierdzenie unieważniają straż tej.
        OSTATNI_POSTEP.set(teraz);
        straz(app, forceAll, retry, gen, done, 0);
        if (target.isEmpty()) {
            // Wypisujemy ze WSZYSTKICH województw i znanych powiatów, nie tylko z zapamiętanych:
            // starsze wersje zapisywały tematy bez utrwalenia listy. Stan „0 tematów” zapisujemy
            // dopiero po potwierdzeniu przez FCM — ustawienia pokazują wtedy prawdę.
            final java.util.concurrent.atomic.AtomicInteger left =
                new java.util.concurrent.atomic.AtomicInteger(doWypisania.size());
            final java.util.concurrent.atomic.AtomicInteger failed = new java.util.concurrent.atomic.AtomicInteger();
            for (String t : doWypisania) {
                fm.unsubscribeFromTopic(t).addOnCompleteListener(task -> {
                    OSTATNI_POSTEP.set(System.currentTimeMillis());
                    if (!task.isSuccessful()) failed.incrementAndGet();
                    else if (t.startsWith("pow_")) zapomnijPowiat(p, t);
                    if (left.decrementAndGet() == 0) {
                        if (SYNC_GEN.get() != gen) return;   // nowsza synchronizacja zapisze swój stan
                        done.set(true);
                        android.content.SharedPreferences.Editor ed = p.edit().putBoolean("topics_unsubscribing", false)
                            .putBoolean("topics_syncing", false);
                        if (failed.get() == 0)
                            ed.putStringSet("topics", target).putLong("topics_ok_at", System.currentTimeMillis())
                              .putString("topics_error", "").putString(KEY_TOR_AKTYWNY, torDocelowy);
                        else ed.putString("topics_error", "nie potwierdzono wypisania z " + failed.get() + " tematów");
                        ed.apply();
                    }
                });
            }
            return;
        }
        // Najpierw ZAPIS do wszystkich tematów celu, wypis dopiero po potwierdzeniu
        // (etap 3, 19.11.2026). Wcześniej wypis szedł równolegle z zapisem — przy zmianie
        // toru (województwa → powiaty i z powrotem) dawało to chwilę bez żadnego tematu,
        // a przy zerwanej sieci telefon zostawał wypisany ze starych, a niezapisany do nowych.
        // Dopóki stare tematy zostają, ich wiadomości odrzuca odbiór: województwo spoza
        // miejsc (obserwowane) albo tor nieaktywny (torAktywny).
        for (String t : target) {
            fm.subscribeToTopic(t).addOnCompleteListener(task -> {
                OSTATNI_POSTEP.set(System.currentTimeMillis());
                if (task.isSuccessful()) confirmed.add(t);
                if (pending.decrementAndGet() == 0) {
                    if (SYNC_GEN.get() != gen) return;   // nowsza synchronizacja zapisze swój stan
                    done.set(true);
                    boolean all = confirmed.size() == target.size();
                    android.content.SharedPreferences.Editor ed = p.edit()
                        .putBoolean("topics_syncing", false).putBoolean("topics_unsubscribing", false);
                    if (all) {
                        // Cel potwierdzony w całości: od tej chwili telefon słucha nowego toru,
                        // a stare tematy wypisujemy. `topics` = cel (wypis dochodzi w tle;
                        // wiadomości ze starych tematów odbiór i tak odrzuca).
                        ed.putStringSet("topics", new java.util.HashSet<>(confirmed))
                          .putString(KEY_TOR_AKTYWNY, torDocelowy)
                          .putLong("topics_ok_at", System.currentTimeMillis()).putString("topics_error", "");
                        ed.apply();
                        for (String s : doWypisania)
                            fm.unsubscribeFromTopic(s).addOnCompleteListener(u -> {
                                OSTATNI_POSTEP.set(System.currentTimeMillis());
                                if (u.isSuccessful() && s.startsWith("pow_")) zapomnijPowiat(p, s);
                            });
                        return;
                    }
                    // Część celu niepotwierdzona: NIC nie wypisujemy, tor zostaje stary.
                    // `topics` = SUMA dotychczasowych i nowo potwierdzonych — tak jak na iPhonie
                    // (1.8.09). Do 1.8.09 Android zapisywał tu samo `confirmed`, więc po zerwanej
                    // sieci ustawienia mówiły „nie jest zapisany do żadnego województwa”, choć
                    // subskrypcje u Google zostały. Teraz suma jest prawdą: wypisu nie było.
                    java.util.Set<String> suma = new java.util.HashSet<>(
                        p.getStringSet("topics", java.util.Collections.<String>emptySet()));
                    suma.addAll(confirmed);
                    ed.putStringSet("topics", suma)
                      .putString("topics_error", "nie potwierdzono " + (target.size() - confirmed.size())
                        + " z " + target.size() + " tematów");
                    ed.apply();
                }
            });
        }
    }

    /** Wypis z powiatu potwierdzony — nie trzeba go już pamiętać. */
    private static synchronized void zapomnijPowiat(android.content.SharedPreferences p, String topic) {
        java.util.Set<String> z = new java.util.HashSet<>(
            p.getStringSet(KEY_POW_ZNANE, java.util.Collections.<String>emptySet()));
        if (z.remove(topic)) p.edit().putStringSet(KEY_POW_ZNANE, z).commit();
    }

    @PluginMethod
    public void status(PluginCall call) {
        Context c = getContext();
        JSObject ret = new JSObject();
        ret.put("batteryUnrestricted", isIgnoringBattery(c));
        ret.put("notificationsAllowed", notificationsAllowed(c));
        ret.put("fullScreenAllowed", fullScreenAllowed(c));
        ret.put("dndAccess", dndAccessGranted(c));
        ret.put("sdk", Build.VERSION.SDK_INT);
        ret.put("manufacturer", Build.MANUFACTURER);
        ret.put("appVersion", appVersion(c));
        ret.put("homeVoivodeship",
            c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_HOME, ""));
        ret.put("observedVoivodeships", new JSArray(c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getStringSet(KEY_REGIONS, java.util.Collections.<String>emptySet())));
        android.content.SharedPreferences fcm = c.getSharedPreferences("straznik_fcm", Context.MODE_PRIVATE);
        ret.put("topicsConfirmed", new JSArray(fcm.getStringSet("topics", java.util.Collections.<String>emptySet())));
        // etap 3: tor wskazany przez serwer, tor, którego wiadomości telefon przyjmuje,
        // i powiaty zapisanych miejsc (same numery TERYT)
        ret.put("tematyTryb", c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_TRYB, TOR_WOJ));
        ret.put("torAktywny", fcm.getString(KEY_TOR_AKTYWNY, TOR_WOJ));
        ret.put("observedPowiaty", new JSArray(c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getStringSet(KEY_POWIATY, java.util.Collections.<String>emptySet())));
        ret.put("topicsOkAt", fcm.getLong("topics_ok_at", 0));
        // Kiedy ten telefon ostatni raz dostał cokolwiek z FCM — zapisuje
        // StraznikFcmService, zanim wiadomość zostanie gdziekolwiek odrzucona.
        ret.put("lastPushAt", fcm.getLong("last_push_at", 0));
        ret.put("pushCount", fcm.getInt("push_count", 0));
        // 11.10.2026: droga ostatniego alarmu i to, czy Google obniżył mu priorytet
        ret.put("lastPushDelayMs", fcm.getLong("last_push_delay_ms", -1));
        ret.put("lastPushDeprioritized", fcm.getBoolean("last_push_deprioritized", false));
        ret.put("deprioritizedCount", fcm.getInt("deprioritized_count", 0));
        try {
            ret.put("alarmLog", new JSArray(Alarms.prefs(c).getString(Alarms.KEY_DZIENNIK, "[]")));
        } catch (Exception ignored) {}
        ret.put("topicsError", fcm.getString("topics_error", ""));
        // Bez odpowiedzi FCM (brak Usług Google, proces zabity w trakcie) flaga zostawała
        // na zawsze i ustawienia wisiały na „Wypisywanie…”. Po 2 min uznajemy, że się nie udało.
        boolean unsub = fcm.getBoolean("topics_unsubscribing", false)
            && System.currentTimeMillis() - fcm.getLong("topics_unsub_at", 0) < 120_000;
        ret.put("topicsUnsubscribing", unsub);
        if (fcm.getBoolean("topics_unsubscribing", false) && !unsub && fcm.getString("topics_error", "").isEmpty())
            ret.put("topicsError", "Firebase nie potwierdził wypisania");
        // 1.8.08: zapis do województw w toku — ten sam limit 2 min co przy wypisywaniu
        // (każda ponowiona próba odnawia znacznik czasu).
        boolean syncing = fcm.getBoolean("topics_syncing", false)
            && System.currentTimeMillis() - fcm.getLong("topics_sync_at", 0) < 120_000;
        ret.put("topicsSyncing", syncing);
        if (fcm.getBoolean("topics_syncing", false) && !syncing && fcm.getString("topics_error", "").isEmpty())
            ret.put("topicsError", "Firebase nie potwierdził zapisu");
        ret.put("alertsOff", Alarms.prefs(c).getBoolean(Alarms.KEY_ALERTS_OFF, false));
        // czy flaga była kiedykolwiek zapisana (wersje do 1.7.49 trzymały ją tylko w localStorage)
        ret.put("alertsOffSet", Alarms.prefs(c).contains(Alarms.KEY_ALERTS_OFF));
        // głośność alarmów i stan kanału czerwonego — do podglądu w ustawieniach
        try {
            AudioManager am = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
            if (am != null) {
                ret.put("alarmVolume", am.getStreamVolume(AudioManager.STREAM_ALARM));
                ret.put("alarmVolumeMax", am.getStreamMaxVolume(AudioManager.STREAM_ALARM));
            }
        } catch (Exception ignored) {}
        ret.put("forceMaxVolume", Alarms.forceVolumeEnabled(c));
        ret.put("sirenLevel", Alarms.sirenLevel(c));
        ret.put("redChannelSound", Alarms.highChannelPlaysSound(c));
        ret.put("torch", Alarms.latarka(c));
        ret.put("torchAvailable", Latarka.dostepna(c));
        // ZAPISANY wybór, nie stan „teraz” — inaczej w godzinach ciszy ustawienia
        // pokazywałyby „masz tylko wibrację”, choć użytkownik wybrał syrenę
        ret.put("redSilent", !Alarms.RED_SIREN.equals(Alarms.redMode(c)));
        ret.put("redMode", Alarms.redMode(c));
        ret.put("yellowLevel", Alarms.yellowLevel(c));
        putQuiet(ret, c);
        call.resolve(ret);
    }

    /**
     * Głośność żółtego sygnału uwagi: „normal”, „quiet” albo „silent”. Android nie
     * pozwala ustawić głośności pojedynczego powiadomienia, więc wybór sprowadza się
     * do kanału z innym plikiem. Czerwonego alarmu to nie dotyka.
     */
    /**
     * Język alarmu natywnego: „pl”, „en” albo „uk” (push z danymi, 06.12.2026). Zapis
     * w pamięci dostępnej przed pierwszym odblokowaniem — tam czyta go StraznikFcmService.
     * Ta sama metoda co na iOS (zapis dla rozszerzenia powiadomień).
     */
    @PluginMethod
    public void setPushLanguage(PluginCall call) {
        String lang = TekstAlarmu.jezyk(call.getString("lang", "pl"));
        Alarms.prefs(getContext()).edit().putString(Alarms.KEY_PUSH_LANG, lang).apply();
        JSObject ret = new JSObject();
        ret.put("lang", lang);
        call.resolve(ret);
    }

    @PluginMethod
    public void setYellowLevel(PluginCall call) {
        String level = call.getString("level", "normal");
        Context c = getContext();
        Alarms.prefs(c).edit().putString(Alarms.KEY_YELLOW_LEVEL, level).apply();
        Alarms.createChannels(c);
        JSObject ret = new JSObject();
        ret.put("yellowLevel", Alarms.yellowLevel(c));
        call.resolve(ret);
    }

    /**
     * Tryb czerwonego alarmu: „syrena” (domyślnie), „wibracja” albo „zwykle”.
     *
     * „wibracja” — prośba czytelnika z 29.09.2026: „niech zamiast syreny zawibruje
     * zegarek”. Świadomie NIE obniżamy ważności kanału ani nie zdejmujemy obejścia
     * trybu Nie przeszkadzać: alarm ma nadal wyskoczyć nad blokadą i zawibrować
     * w nocy. Zdejmujemy wyłącznie dźwięk. Na zegarek trafia dopiero od 10.10.2026,
     * gdy czerwony przestał być powiadomieniem stałym (Wear OS takich nie przekazuje).
     *
     * „zwykle” — prośba czytelnika z 10.10.2026: czerwony jak żółty, sam baner,
     * bez pełnego ekranu i syreny. Pośrednio między syreną a wyłączeniem alarmów.
     */
    @PluginMethod
    public void setRedMode(PluginCall call) {
        String mode = call.getString("mode", Alarms.RED_SIREN);
        if (!Alarms.RED_VIBRATION.equals(mode) && !Alarms.RED_NORMAL.equals(mode)) mode = Alarms.RED_SIREN;
        Context c = getContext();
        Alarms.prefs(c).edit()
            .putString(Alarms.KEY_RED_MODE, mode)
            .putBoolean(Alarms.KEY_RED_SILENT, !Alarms.RED_SIREN.equals(mode))
            .apply();
        Alarms.createChannels(c);
        JSObject ret = new JSObject();
        ret.put("redMode", Alarms.redMode(c));
        ret.put("redSilent", !Alarms.RED_SIREN.equals(Alarms.redMode(c)));
        call.resolve(ret);
    }

    /** Dawny przełącznik ciszy (do 1.7.92) — zostaje jako „wibracja” / „syrena”. */
    @PluginMethod
    public void setRedSilent(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        Context c = getContext();
        Alarms.prefs(c).edit()
            .putString(Alarms.KEY_RED_MODE, enabled ? Alarms.RED_VIBRATION : Alarms.RED_SIREN)
            .putBoolean(Alarms.KEY_RED_SILENT, enabled).apply();
        Alarms.createChannels(c);
        JSObject ret = new JSObject();
        ret.put("redSilent", !Alarms.RED_SIREN.equals(Alarms.redMode(c)));
        ret.put("redMode", Alarms.redMode(c));
        call.resolve(ret);
    }

    /**
     * „Głośność syreny Strażnika” 0–100 (1.8.19). Względem suwaka „Alarmy”, którego nie
     * ruszamy — jest wspólny z budzikiem. Pełny ekran gra dokładnie tę wartość, baner
     * najbliższy z kanałów 100 / 75 / 50 / 25 %; 0 = syrena milknie, reszta alarmu zostaje.
     */
    @PluginMethod
    public void setSirenLevel(PluginCall call) {
        Integer raw = call.getInt("level", 100);
        int level = GlosnoscAlarmu.przytnij(raw == null ? 100 : raw);
        Context c = getContext();
        Alarms.prefs(c).edit().putInt(Alarms.KEY_SIREN_LEVEL, level).apply();
        Alarms.createChannels(c);
        JSObject ret = new JSObject();
        ret.put("sirenLevel", Alarms.sirenLevel(c));
        ret.put("channelLevel", GlosnoscAlarmu.poziomKanalu(level));
        call.resolve(ret);
    }

    /** Miganie latarką na ekranie czerwonego alarmu; włączenie pokazuje trzy błyski. */
    @PluginMethod
    public void setTorch(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        Context c = getContext();
        Alarms.prefs(c).edit().putBoolean(Alarms.KEY_TORCH, enabled).apply();
        if (enabled) Latarka.proba(c);
        JSObject ret = new JSObject();
        ret.put("torch", Alarms.latarka(c));
        call.resolve(ret);
    }

    /** Czerwony alarm w OTWARTEJ aplikacji: start i koniec migania (opcja z ustawień decyduje tutaj). */
    @PluginMethod
    public void torchAlarm(PluginCall call) {
        if (Boolean.TRUE.equals(call.getBoolean("on", false)))
            Latarka.alarm(getContext(), Latarka.APLIKACJA, Alarms.ALARM_MAX_MS);
        else Latarka.koniec(Latarka.APLIKACJA);
        call.resolve();
    }

    /** Opcja „czerwony alarm zawsze na pełnej głośności” — tylko po świadomym włączeniu. */
    @PluginMethod
    public void setForceMaxVolume(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        Alarms.prefs(getContext()).edit().putBoolean(Alarms.KEY_FORCE_VOLUME, enabled).apply();
        JSObject ret = new JSObject();
        ret.put("forceMaxVolume", enabled);
        call.resolve(ret);
    }

    /**
     * Audyt B12: test przechodzi PRAWDZIWĄ ścieżką natywną (kanał, pełny ekran,
     * pętla syreny, wyciszenie), a nie nakładką WebView. Opóźniony o kilka sekund,
     * żeby dało się zablokować ekran i sprawdzić alarm nad blokadą.
     */
    @PluginMethod
    public void testNativeAlarm(PluginCall call) {
        String level = "elevated".equals(call.getString("level")) ? "elevated" : "high";
        int delayMs = Math.max(0, Math.min(call.getInt("delayMs", 0), 30000));
        String voivName = call.getString("voivodeship", Alarms.VOIVS[0]);
        int voiv = 0;
        for (int i = 0; i < Alarms.VOIVS.length; i++) if (Alarms.VOIVS[i].equals(voivName)) voiv = i;
        final int v = voiv;
        final Context c = getContext().getApplicationContext();
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> {
            Alarms.createChannels(c);
            java.util.List<String> reasons = new java.util.ArrayList<>();
            reasons.add(Alarms.t(c, "android.test_powod", "To jest test alarmu — nie ma zagrożenia."));
            // Czas wysyłki jak w prawdziwym pushu — inaczej test nie pokazywałby
            // godziny, którą od 1.7.78 wypisujemy na początku treści i na ekranie
            // alarmu, więc nie dałoby się jej sprawdzić tą drogą.
            Alarms.postAlarm(c, v, level, "high".equals(level) ? 4.0 : 2.0, reasons,
                Alarms.t(c, "android.test_naglowek", "TEST: sprawdzenie dźwięku i ekranu alarmu"),
                System.currentTimeMillis(), true);
        }, delayMs);
        call.resolve();
    }

    /**
     * Godziny ciszy (13.10.2026): od/do w minutach od północy, `red` = "wibracja" albo
     * "syrena" (czerwony w tych godzinach). Kanały tworzymy od nowa, bo wybór kanału
     * zależy od pory — same kanały już istnieją.
     */
    @PluginMethod
    public void setQuietHours(PluginCall call) {
        Context c = getContext();
        int od = clampMinute(call.getInt("from", Alarms.QUIET_FROM_DEFAULT));
        int doo = clampMinute(call.getInt("to", Alarms.QUIET_TO_DEFAULT));
        String red = Alarms.RED_SIREN.equals(call.getString("red")) ? Alarms.RED_SIREN : Alarms.RED_VIBRATION;
        Alarms.prefs(c).edit()
            .putBoolean(Alarms.KEY_QUIET_ON, Boolean.TRUE.equals(call.getBoolean("enabled", false)))
            .putInt(Alarms.KEY_QUIET_FROM, od)
            .putInt(Alarms.KEY_QUIET_TO, doo)
            .putString(Alarms.KEY_QUIET_RED, red)
            .apply();
        JSObject ret = new JSObject();
        putQuiet(ret, c);
        call.resolve(ret);
    }

    private static int clampMinute(Integer m) {
        if (m == null) return 0;
        return Math.max(0, Math.min(24 * 60 - 1, m));
    }

    static void putQuiet(JSObject ret, Context c) {
        ret.put("quietOn", Alarms.quietEnabled(c));
        ret.put("quietFrom", Alarms.quietFrom(c));
        ret.put("quietTo", Alarms.quietTo(c));
        ret.put("quietRed", Alarms.quietRed(c));
        ret.put("quietNow", Alarms.quietNow(c));
    }

    /** Przyciski „Poczuj”: wzór wibracji tą samą drogą co prawdziwy sygnał (Alarms.poczuj). */
    @PluginMethod
    public void poczuj(PluginCall call) {
        boolean czerwony = "high".equals(call.getString("level"));
        String wynik;
        try {
            wynik = Alarms.poczuj(getContext(), czerwony);
        } catch (Exception e) {
            call.reject("wibracja: " + e.getMessage());
            return;
        }
        JSObject ret = new JSObject();
        ret.put("wynik", wynik);
        call.resolve(ret);
    }

    /** Wersja aplikacji — potrzebna, by porównać ją z najnowszym wydaniem. */
    private String appVersion(Context c) {
        try {
            return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionName;
        } catch (Exception e) {
            return "";
        }
    }

    /** Czy Strażnik może otworzyć instalator pobranego APK. Na Androidzie 8+
     * użytkownik przyznaje tę zgodę osobno dla każdej aplikacji-źródła. */
    @PluginMethod
    public void canInstallUpdates(PluginCall call) {
        boolean allowed = Build.VERSION.SDK_INT < Build.VERSION_CODES.O
            || getContext().getPackageManager().canRequestPackageInstalls();
        JSObject ret = new JSObject();
        ret.put("allowed", allowed);
        call.resolve(ret);
    }

    static final String PLAY_PACKAGE = "com.android.vending";

    /** Czy na telefonie jest działający Sklep Google Play.
     *
     * 1.8.04: samoaktualizacja z pliku na telefonie z Google Play dostawała od Play
     * Protect czerwone „Zablokowano szkodliwą aplikację” (28.10.2026, instalatorem był
     * aktualizator Strażnika), a ten sam plik z Dysku czy przeglądarki przechodził czysto.
     * Na takim telefonie aktualizator odsyła więc do sklepu; sam instaluje tylko tam,
     * gdzie sklepu nie ma (np. Huawei). Widoczność pakietu sklepu daje <queries>
     * w manifeście — bez niej Android 11+ udaje, że go nie ma. */
    @PluginMethod
    public void playStore(PluginCall call) {
        boolean available = false;
        try {
            available = getContext().getPackageManager()
                .getApplicationInfo(PLAY_PACKAGE, 0).enabled;
        } catch (PackageManager.NameNotFoundException ignored) {
            // brak sklepu — zostaje instalacja z pliku
        }
        JSObject ret = new JSObject();
        ret.put("available", available);
        call.resolve(ret);
    }

    /** Strona Strażnika w Sklepie Google Play; bez aplikacji sklepu — w przeglądarce. */
    @PluginMethod
    public void openPlayStore(PluginCall call) {
        String pkg = getContext().getPackageName();
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + pkg))
                .setPackage(PLAY_PACKAGE)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
            return;
        } catch (Exception ignored) {
            // sklep wyłączony albo nie obsługuje market:// — strona WWW
        }
        try {
            Intent i = new Intent(Intent.ACTION_VIEW,
                Uri.parse("https://play.google.com/store/apps/details?id=" + pkg))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("Nie udało się otworzyć Google Play", e);
        }
    }

    /** Otwiera systemowy ekran „Instaluj nieznane aplikacje” dla Strażnika. */
    @PluginMethod
    public void requestInstallPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O
                || getContext().getPackageManager().canRequestPackageInstalls()) {
            call.resolve();
            return;
        }
        try {
            Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("Nie udało się otworzyć ustawień instalacji", e);
        }
    }

    /** Pobiera APK do prywatnego cache, sprawdza SHA-256, pakiet i certyfikat podpisu,
     * i dopiero wtedy otwiera systemowy instalator. Adres jest ograniczony do wydań
     * repozytorium na GitHubie; przekierowania GitHuba są dozwolone przez HTTPS.
     *
     * Audyt bezpieczeństwa 16.09.2026: adres i sumę SHA-256 podaje ten sam serwer, więc
     * przejęty serwer mógł podsunąć dowolny plik z pasującą sumą. Android sam odrzuci
     * aktualizację podpisaną innym kluczem, ale APK z INNĄ nazwą pakietu zainstalowałby
     * jako nową aplikację. Dlatego pobrany plik musi mieć nasz pakiet i ten sam
     * certyfikat podpisu co zainstalowany Strażnik. */
    @PluginMethod
    public void installUpdate(PluginCall call) {
        String rawUrl = call.getString("url");
        String expected = call.getString("sha256");
        // górna granica pobierania (audyt 26.11.2026, LimitAktualizacji)
        Double rozmiarZSerwera = call.getDouble("size");
        final long limitBajtow = LimitAktualizacji.limit(
            rozmiarZSerwera == null ? 0L : rozmiarZSerwera.longValue());
        if (rawUrl == null || expected == null || !expected.matches("(?i)[0-9a-f]{64}")) {
            call.reject("Nieprawidłowe dane aktualizacji");
            return;
        }
        try {
            URL parsed = new URL(rawUrl);
            String host = parsed.getHost().toLowerCase(Locale.ROOT);
            if (!"github.com".equals(host)
                    || !parsed.getPath().startsWith(RELEASE_PATH)
                    || !"https".equalsIgnoreCase(parsed.getProtocol())) {
                call.reject("Niedozwolone źródło aktualizacji");
                return;
            }
        } catch (Exception e) {
            call.reject("Nieprawidłowy adres aktualizacji");
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && !getContext().getPackageManager().canRequestPackageInstalls()) {
            call.reject("Najpierw zezwól Strażnikowi na instalowanie aktualizacji", "INSTALL_PERMISSION");
            return;
        }

        new Thread(() -> {
            // Pamięć aplikacji, nie cache: przy prawie pełnym dysku Android czyścił cache
            // W TRAKCIE pobierania i aktualizator meldował „plik nie jest poprawnym APK”
            // (emulator z 6% wolnego miejsca, 26.10.2026). Plik nadpisuje następna
            // aktualizacja; po instalacji nie jest już potrzebny, więc sprzątamy stare.
            File dir = new File(getContext().getFilesDir(), "aktualizacja");
            File apk = new File(dir, "Straznik-update.apk");
            try {
                if (!dir.isDirectory() && !dir.mkdirs())
                    throw new IllegalStateException("Nie udało się utworzyć katalogu aktualizacji");
                File stary = new File(getContext().getCacheDir(), "Straznik-update.apk");
                if (stary.exists()) stary.delete();
                if (apk.exists()) apk.delete();
                HttpURLConnection conn = (HttpURLConnection) new URL(rawUrl).openConnection();
                conn.setConnectTimeout(20000);
                conn.setReadTimeout(60000);
                conn.setInstanceFollowRedirects(true);
                conn.setRequestProperty("User-Agent", "Straznik-Android-Updater");
                if (conn.getResponseCode() < 200 || conn.getResponseCode() >= 300)
                    throw new IllegalStateException("HTTP " + conn.getResponseCode());
                // Plik + rozpakowanie przez instalator Androida — zapas na drugie tyle.
                long rozmiar = conn.getContentLengthLong();
                if (LimitAktualizacji.zaDuzyZNaglowka(rozmiar, limitBajtow))
                    throw new SecurityException("Plik aktualizacji większy niż zapowiedziany");
                long potrzeba = (rozmiar > 0 ? rozmiar : 40L << 20) * 2 + (20L << 20);
                long wolne = dir.getUsableSpace();
                if (wolne < potrzeba) {
                    conn.disconnect();
                    JSObject brak = new JSObject();
                    brak.put("needMb", (potrzeba - wolne + (1L << 20) - 1) >> 20);
                    call.reject("Za mało miejsca na telefonie", "NO_SPACE", brak);
                    return;
                }
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                try (InputStream in = conn.getInputStream();
                     FileOutputStream out = new FileOutputStream(apk)) {
                    byte[] buf = new byte[32768];
                    int n;
                    long pobrano = 0;
                    while ((n = in.read(buf)) != -1) {
                        pobrano += n;
                        if (pobrano > limitBajtow)
                            throw new SecurityException("Plik aktualizacji większy niż zapowiedziany");
                        out.write(buf, 0, n);
                        digest.update(buf, 0, n);
                    }
                } finally {
                    conn.disconnect();
                }
                StringBuilder actual = new StringBuilder();
                for (byte b : digest.digest()) actual.append(String.format(Locale.ROOT, "%02x", b));
                if (!actual.toString().equalsIgnoreCase(expected)) {
                    apk.delete();
                    throw new SecurityException("Suma SHA-256 nie zgadza się");
                }
                String problem = signatureProblem(apk);
                if (problem != null) {
                    apk.delete();
                    throw new SecurityException(problem);
                }
                getActivity().runOnUiThread(() -> {
                    try {
                        Uri uri = FileProvider.getUriForFile(getContext(),
                            getContext().getPackageName() + ".fileprovider", apk);
                        Intent i = new Intent(Intent.ACTION_VIEW)
                            .setDataAndType(uri, "application/vnd.android.package-archive")
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                                | Intent.FLAG_ACTIVITY_NEW_TASK);
                        getContext().startActivity(i);
                        call.resolve();
                    } catch (Exception e) {
                        call.reject("Nie udało się uruchomić instalatora", e);
                    }
                });
            } catch (Exception e) {
                apk.delete();
                call.reject("Pobieranie aktualizacji nie powiodło się: " + e.getMessage(), e);
            }
        }, "straznik-updater").start();
    }

    static final String RELEASE_PATH = "/cukierrro/Straznik/releases/download/";

    /** null, gdy pobrany APK to Strażnik podpisany tym samym certyfikatem co ta instalacja. */
    @SuppressWarnings("deprecation")
    private String signatureProblem(File apk) {
        try {
            PackageManager pm = getContext().getPackageManager();
            String own = getContext().getPackageName();
            int flags = Build.VERSION.SDK_INT >= 28
                ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
            // Android 9 i 10 czytają certyfikaty z PLIKU APK tylko przy GET_SIGNATURES —
            // w getPackageArchiveInfo stoi tam `if ((flags & GET_SIGNATURES) != 0)
            // collectCertificates(...)`, a sama GET_SIGNING_CERTIFICATES zostawia signingInfo
            // puste. Poprawił to dopiero Android 11. Bez tej flagi każdy telefon z Androidem
            // 9 lub 10 porównywał prawdziwy certyfikat z pustym zbiorem i odrzucał każdą
            // aktualizację jako „podpis się nie zgadza" (zgłoszenie z Huawei P20 Pro, 21.09.2026).
            int archiveFlags = Build.VERSION.SDK_INT >= 28
                ? flags | PackageManager.GET_SIGNATURES : flags;
            PackageInfo downloaded = pm.getPackageArchiveInfo(apk.getAbsolutePath(), archiveFlags);
            if (downloaded == null) return "Plik aktualizacji nie jest poprawnym APK";
            if (!own.equals(downloaded.packageName))
                return "Plik aktualizacji jest inną aplikacją (" + downloaded.packageName + ")";
            Set<String> have = certDigests(pm.getPackageInfo(own, flags));
            Set<String> got = certDigests(downloaded);
            if (have.isEmpty() || !have.equals(got))
                return "Podpis aktualizacji nie zgadza się z zainstalowaną aplikacją";
            return null;
        } catch (Exception e) {
            return "Nie udało się sprawdzić podpisu aktualizacji: " + e.getMessage();
        }
    }

    @SuppressWarnings("deprecation")
    private static Set<String> certDigests(PackageInfo info) throws Exception {
        Signature[] sigs;
        if (Build.VERSION.SDK_INT >= 28 && info.signingInfo != null) {
            sigs = info.signingInfo.hasMultipleSigners()
                ? info.signingInfo.getApkContentsSigners()
                : info.signingInfo.getSigningCertificateHistory();
        } else {
            // Starsze Androidy, a na 9/10 także pobrany plik, gdyby producent zostawił
            // signingInfo puste mimo GET_SIGNATURES — wtedy certyfikat jest tutaj.
            sigs = info.signatures;
        }
        Set<String> out = new HashSet<>();
        if (sigs == null) return out;
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        for (Signature s : sigs) out.add(Arrays.toString(md.digest(s.toByteArray())));
        return out;
    }

    /**
     * Android 14 przestał przyznawać pełnoekranowe powiadomienia z automatu —
     * bez tej zgody czerwony alarm przy wygaszonym ekranie nie zapali ekranu,
     * a zostanie zwykłym powiadomieniem.
     */
    /**
     * Czy system pozwala Strażnikowi przebić tryb Nie przeszkadzać.
     *
     * Bez tej zgody wywołanie {@code setBypassDnd(true)} na kanale czerwonego jest
     * po cichu ignorowane (zmierzone na Pixel 7 / Android 14: kanał zostaje z
     * {@code mBypassDnd=false}). Przy DOMYŚLNYM Nie przeszkadzać nie ma to znaczenia,
     * bo alarm przechodzi dzięki kategorii CATEGORY_ALARM. Znaczenie ma dopiero wtedy,
     * gdy użytkownik wyłączy w wyjątkach DND pozycję „Alarmy”: wtedy bez zgody alarm
     * przepada w całości, a ze zgodą pokazuje się pełnoekranowo i zapala ekran.
     * DŹWIĘKU to nie przywraca — strumień alarmów jest wtedy wyciszony przez system —
     * a przy „Całkowitej ciszy” nie pomaga w ogóle.
     */
    private boolean dndAccessGranted(Context c) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        try {
            return nm != null && nm.isNotificationPolicyAccessGranted();
        } catch (Exception e) {
            return false;
        }
    }

    /** Systemowy ekran „Dostęp do trybu Nie przeszkadzać”. Zgoda jest dobrowolna. */
    @PluginMethod
    public void requestDndAccess(PluginCall call) {
        Context c = getContext();
        try {
            Intent i = new Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(i);
        } catch (Exception ignored) {}
        // Po powrocie z ustawień kanał musi dostać bypass — inaczej zgoda nic nie zmieni,
        // bo flagę ustawia dopiero createChannels().
        Alarms.createChannels(c);
        JSObject ret = new JSObject();
        ret.put("dndAccess", dndAccessGranted(c));
        call.resolve(ret);
    }

    private boolean fullScreenAllowed(Context c) {
        if (Build.VERSION.SDK_INT < 34) return true;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        return nm != null && nm.canUseFullScreenIntent();
    }

    /**
     * Otwiera systemowy ekran zgody na alarm pełnoekranowy.
     *
     * Celowo BEZ sprawdzania canUseFullScreenIntent() — ta metoda przy domyślnym
     * trybie uprawnienia zwraca „dozwolone”, choć system i tak odrzuca alarm.
     * Wcześniejsze wyjście na jej podstawie sprawiało, że przycisk nie robił nic.
     * Użytkownik musi móc zajrzeć w ustawienia i zobaczyć stan przełącznika.
     */
    @PluginMethod
    public void requestFullScreenPermission(PluginCall call) {
        Context c = getContext();
        try {
            Intent i = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
                Uri.parse("package:" + c.getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(i);
        } catch (Exception e) {
            try {
                Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, c.getPackageName());
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                c.startActivity(i);
            } catch (Exception ignored) {}
        }
        call.resolve();
    }

    private boolean isIgnoringBattery(Context c) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
        return pm != null && pm.isIgnoringBatteryOptimizations(c.getPackageName());
    }

    private boolean notificationsAllowed(Context c) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) return nm.areNotificationsEnabled();
        return true;
    }

    /**
     * Prośba o zdjęcie ograniczeń baterii. Bez tego producenci (Xiaomi, Samsung,
     * Huawei, Oppo) potrafią uśpić proces i opóźnić dostarczenie pusha.
     */
    @PluginMethod
    public void requestBatteryExemption(PluginCall call) {
        Context c = getContext();
        if (isIgnoringBattery(c)) { call.resolve(); return; }
        try {
            Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                Uri.parse("package:" + c.getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(i);
        } catch (Exception e) {
            try {
                Intent i = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                c.startActivity(i);
            } catch (Exception ignored) {}
        }
        call.resolve();
    }

    /** Systemowy ekran dźwięku — tam jest suwak „Alarmy”, którego używa syrena. */
    @PluginMethod
    public void openSoundSettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_SOUND_SETTINGS);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
        } catch (Exception ignored) {}
        call.resolve();
    }

    /** Ekran ustawień powiadomień aplikacji (kanały, tryb Nie przeszkadzać). */
    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        Context c = getContext();
        try {
            Intent i;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, c.getPackageName());
            } else {
                i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + c.getPackageName()));
            }
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(i);
        } catch (Exception ignored) {}
        call.resolve();
    }
}
