package pl.straznik.app;

import android.animation.ObjectAnimator;
import android.animation.ValueAnimator;
import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/**
 * Pełnoekranowy alarm przy WYSOKIM PRIORYTECIE — uruchamiany przez full-screen
 * intent alarmu zbudowanego z pusha FCM (patrz {@link Alarms#postAlarm}).
 *
 * Dlaczego natywnie, a nie w WebView: alarm musi pokazać się natychmiast, także
 * gdy proces WebView nie żyje (aplikacja zamknięta) i gdy ekran jest wygaszony.
 * Ładowanie WebView zajęłoby sekundy, a przy zablokowanym ekranie w ogóle nie
 * wyszłoby na wierzch.
 *
 * showWhenLocked + turnScreenOn (manifest i programowo dla API < 27) sprawiają,
 * że ekran się zapala i alarm pokazuje się NAD blokadą — bez odblokowywania
 * telefonu, czyli bez ujawniania czegokolwiek innego z zawartości urządzenia.
 */
public class AlarmActivity extends Activity {

    static final String EXTRA_TITLE = "title";
    static final String EXTRA_BODY = "body";
    static final String EXTRA_VOIV = "voiv";
    /** Etap 3: „Lublin, woj. lubelskie” — alarm powiatowy; bez niego „woj. X” jak dotąd. */
    static final String EXTRA_MIEJSCE = "miejsce";
    /** TERYT powiatu alarmu powiatowego — aplikacja dobiera po nim zapisane miejsce. */
    static final String EXTRA_POW = "pow";
    static final String EXTRA_SCORE = "score";
    static final String EXTRA_VOIV_INDEX = "voiv_index";
    static final String EXTRA_TEST = "test";
    /** Czas wysyłki z serwera (ms). Ekran alarmu nie pokazywał żadnej godziny. */
    static final String EXTRA_SENT_AT = "sent_at";
    /** Chwila wystawienia alarmu na telefonie (ms) — od niej liczymy ALARM_MAX_MS. */
    static final String EXTRA_POSTED_AT = "posted_at";
    /** Tekst o spóźnieniu alarmu albo null (decyzja usera 2.11.2026). */
    static final String EXTRA_NOTKA = "notka";

    // Układ i barwy z nowych ekranów (18.12.2026, frontend/nowe-ekrany.css, sekcja „Ekran
    // alarmu”), żeby alarm w tle wyglądał jak w otwartej aplikacji. Miga tło pod treścią;
    // pas z „POTWIERDZAM” stoi w miejscu i w jednym kolorze.
    private static final int FLASH_DARK = Color.parseColor("#191520");
    private static final int FLASH_BRIGHT = Color.parseColor("#5a1020");
    private static final int PASEK = Color.parseColor("#211621");
    private static final long FLASH_HALF_CYCLE_MS = 550;

    private MediaPlayer player;
    private Vibrator vibrator;
    private ValueAnimator blink;
    private PowerManager.WakeLock screenLock;
    private View root;
    private TextView autoNote;
    private View wybor, pasPotwierdzenia, otworzMape;
    private ScrollView przewijana;
    private final Handler limit = new Handler(Looper.getMainLooper());
    private final Runnable poLimicie = this::wyciszPoLimicie;
    /** Alarm skończony świadomie albo po limicie — syrena nie wraca do powiadomienia. */
    private boolean zakonczone;
    /** „POTWIERDZAM” dotknięte: syrena milczy, na ekranie zostaje wybór, dokąd dalej. */
    private boolean potwierdzony;
    private static final long WYBOR_SWIECI_MS = 60_000L;
    private static java.lang.ref.WeakReference<AlarmActivity> biezacy;

    /** Wyciszenie spoza tego ekranu: „Wycisz alarm”, zsunięcie powiadomienia, limit. */
    static void wyciszono(int voiv, boolean auto) {
        AlarmActivity a = biezacy != null ? biezacy.get() : null;
        if (a == null) return;
        a.runOnUiThread(() -> {
            Intent in = a.getIntent();
            if (in == null || in.getIntExtra(EXTRA_VOIV_INDEX, -1) != voiv) return;
            if (a.potwierdzony) return;   // to nasze własne potwierdzenie — wybór ma zostać
            if (auto) { a.wyciszPoLimicie(); return; }
            a.zakonczone = true;
            a.stopAlarmSignals();
            a.finish();
        });
    }

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        wakeAndShowOverLockscreen();
        setContentView(buildUi());
        biezacy = new java.lang.ref.WeakReference<>(this);
        // obrót telefonu tworzy ekran od nowa — potwierdzony alarm nie może znów zawyć
        if (saved != null && saved.getBoolean("potwierdzony")) {
            zakonczone = true;
            potwierdzony = true;
            pokazWybor();
            return;
        }
        Intent in = getIntent();
        int v = in != null ? in.getIntExtra(EXTRA_VOIV_INDEX, -1) : -1;
        Alarms.dziennik(this, "ekran", v >= 0 && v < Alarms.VOIVS.length ? Alarms.VOIVS[v] : null, "high", null);
        wlaczSyrene();
        startVibration();
        startBlinking();
        startLatarka();
        ustawLimit();
    }

    /**
     * Syrena gra stąd, a nie z powiadomienia (1.8.05): tylko „POTWIERDZAM” i limit mają ją
     * gasić. Dwie syreny się nie nakładają (audyt B11), bo powiadomienie przechodzi na kanał
     * bez dźwięku — dopiero gdy własny odtwarzacz już gra, żeby nie było przerwy.
     */
    private void wlaczSyrene() {
        if (Alarms.redSilent(this)) return;
        if (player == null) startSiren();
        if (player == null) return;   // nie wystartował: zostaje syrena z powiadomienia
        Intent in = getIntent();
        Alarms.przejmijDzwiek(this, in != null ? in.getIntExtra(EXTRA_VOIV_INDEX, -1) : -1,
            in != null ? in.getLongExtra(EXTRA_POSTED_AT, 0L) : 0L);
    }

    /** Przyciski głośności nie wyciszają alarmu — ani przez przypadek, ani w półśnie. */
    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (czyPrzyciskGlosnosci(keyCode) && player != null) return true;
        return super.onKeyDown(keyCode, event);
    }

    @Override
    public boolean onKeyUp(int keyCode, KeyEvent event) {
        if (czyPrzyciskGlosnosci(keyCode) && player != null) return true;
        return super.onKeyUp(keyCode, event);
    }

    private static boolean czyPrzyciskGlosnosci(int keyCode) {
        return keyCode == KeyEvent.KEYCODE_VOLUME_UP || keyCode == KeyEvent.KEYCODE_VOLUME_DOWN
            || keyCode == KeyEvent.KEYCODE_VOLUME_MUTE;
    }

    /**
     * Limit głośnego alarmu (decyzja usera 21.10.2026: bateria, grzanie telefonu
     * i ekranu): po Alarms.ALARM_MAX_MS od WYSTAWIENIA alarmu syrena, wibracja
     * i miganie gasną same. Ekran otwarty później (np. z powiadomienia) liczy się
     * od tej samej chwili, nie od otwarcia.
     */
    private void ustawLimit() {
        limit.removeCallbacks(poLimicie);
        Intent in = getIntent();
        long posted = in != null ? in.getLongExtra(EXTRA_POSTED_AT, 0L) : 0L;
        if (posted <= 0) posted = System.currentTimeMillis();
        long zostalo = posted + Alarms.ALARM_MAX_MS - System.currentTimeMillis();
        if (zostalo <= 0) wyciszPoLimicie();
        else limit.postDelayed(poLimicie, zostalo);
    }

    private void wyciszPoLimicie() {
        if (zakonczone) return;
        zakonczone = true;
        stopAlarmSignals();
        if (root != null) root.setBackgroundColor(FLASH_DARK);
        if (autoNote != null) ((View) autoNote.getParent()).setVisibility(View.VISIBLE);
        // ekran może już zgasnąć — tylko komunikat zostaje nad blokadą
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (screenLock != null && screenLock.isHeld()) {
            try { screenLock.release(); } catch (Exception ignored) {}
        }
        Intent in = getIntent();
        int voiv = in != null ? in.getIntExtra(EXTRA_VOIV_INDEX, -1) : -1;
        long posted = in != null ? in.getLongExtra(EXTRA_POSTED_AT, 0L) : 0L;
        if (voiv >= 0 && posted > 0) Alarms.autoSilence(this, voiv, posted);
        else Alarms.restoreAlarmVolume(this);
    }

    /**
     * Alarm pokazuje się NAD blokadą (jak budzik / połączenie), bez proszenia o PIN.
     *
     * Świadomie NIE wołamy requestDismissKeyguard(): na zabezpieczonej blokadzie
     * wywołałoby to systemowy ekran odblokowania (użytkownik widziałby najpierw
     * prośbę o PIN, a nie alarm). setShowWhenLocked+setTurnScreenOn wystarczą, by
     * ekran się zapalił i alarm był w całości widoczny nad blokadą — nic innego z
     * zawartości telefonu się nie ujawnia. Odblokowanie następuje dopiero, gdy
     * użytkownik sam wybierze „Otwórz mapę" (uruchomienie MainActivity).
     */
    private void wakeAndShowOverLockscreen() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                screenLock = pm.newWakeLock(
                    PowerManager.SCREEN_BRIGHT_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP,
                    "straznik:alarm");
                screenLock.acquire(3 * 60 * 1000L);
            }
        } catch (Exception ignored) {}
    }

    /**
     * Układ (18.12.2026): przewija się tylko treść, a „POTWIERDZAM” stoi na stałe u dołu —
     * widoczne od razu na małym ekranie i przy największej czcionce; telefon poziomo: po
     * prawej. Kolejność treści: co się dzieje i gdzie, co zrobić, mapa, powody.
     */
    private View buildUi() {
        Intent in = getIntent();
        String title = in != null ? in.getStringExtra(EXTRA_TITLE) : null;
        String body = in != null ? in.getStringExtra(EXTRA_BODY) : null;
        String voiv = in != null ? in.getStringExtra(EXTRA_VOIV) : null;
        double score = in != null ? in.getDoubleExtra(EXTRA_SCORE, 0) : 0;
        boolean test = in != null && in.getBooleanExtra(EXTRA_TEST, false);
        Configuration ekran = getResources().getConfiguration();
        boolean poziomo = ekran.screenWidthDp >= 560 && ekran.screenHeightDp <= 520;

        LinearLayout back = new LinearLayout(this);
        back.setOrientation(LinearLayout.VERTICAL);
        back.setBackgroundColor(FLASH_DARK);
        root = back;
        View gora = new View(this);
        gora.setBackgroundColor(Color.parseColor("#ff576d"));
        back.addView(gora, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(5)));

        LinearLayout uklad = new LinearLayout(this);
        uklad.setOrientation(poziomo ? LinearLayout.HORIZONTAL : LinearLayout.VERTICAL);
        back.addView(uklad, new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));

        // ── przewijana treść ──
        LinearLayout info = new LinearLayout(this);
        info.setOrientation(LinearLayout.VERTICAL);
        info.setPadding(dp(16), dp(16), dp(16), dp(18));

        TextView poziom = text((test ? Alarms.t(this, "test", "TEST — ") : "") + Alarms.poziom(this, true), 16,
            Color.parseColor("#ff97a3"), true);
        poziom.setLetterSpacing(0.09f);
        ikona(poziom, R.drawable.ic_alarm_trojkat, 30);
        info.addView(poziom, srodek(dp(8)));

        String miejsce = in != null ? in.getStringExtra(EXTRA_MIEJSCE) : null;
        TextView gdzie = text(zDuzej(miejsce != null && !miejsce.isEmpty() ? Alarms.miejsce(this, miejsce)
                : (voiv != null ? Alarms.miejsce(this, "woj. " + voiv) : "")),
            26, Color.WHITE, true);
        gdzie.setId(View.generateViewId());
        info.addView(gdzie, lp(dp(4)));

        String czas = Alarms.godzina(in != null ? in.getLongExtra(EXTRA_SENT_AT, 0L) : 0L);
        String podpis = (score > 0 ? punkty(score) + " " + Alarms.t(this, "pkt", "pkt") : "")
            + (czas.isEmpty() ? "" : (score > 0 ? " · " : "")
               + Alarms.t(this, "android.ekran_godz", "godz. {godz}", "godz", czas));
        if (!podpis.isEmpty()) info.addView(text(podpis, 15, Color.parseColor("#d1c9da"), false), lp(dp(12)));
        String notka = in != null ? in.getStringExtra(EXTRA_NOTKA) : null;
        wybor = wyborPoPotwierdzeniu();
        info.addView(wybor, lp(dp(12)));

        if (notka != null) info.addView(text(notka, 16, Color.parseColor("#ffd98a"), true), lp(dp(12)));

        // Audyt B10: człowiek wybudzony w nocy ma wiedzieć, co zrobić — krótko.
        TextView todo = text(Alarms.t(this, "android.ekran_co_zrobic", "Co zrobić: przejdź do miejsca "
            + "schronienia albo pomieszczenia bez okien i śledź komunikaty RCB."), 15, Color.parseColor("#fff4f5"), true);
        todo.setGravity(Gravity.START);
        todo.setPadding(dp(14), dp(12), dp(14), dp(12));
        todo.setBackground(ramka("#381d29", "#764152", 12));
        todo.setId(View.generateViewId());
        info.addView(todo, lp(dp(10)));

        Button open = przycisk(Alarms.t(this, "android.ekran_otworz", "Otwórz mapę i szczegóły"),
            15, "#e6f2ff", "#1a2e49", "#3c5371", 50);
        open.setOnClickListener(v -> {
            zakonczone = true;
            stopAlarmSignals();
            silenceNotification();
            otworzAplikacje(PoAlarmie.SZCZEGOLY);
        });
        otworzMape = open;
        info.addView(open, lp(dp(14)));

        if (title != null && !title.isEmpty()) {
            TextView naglowek = text(title, 15, Color.WHITE, true);
            naglowek.setGravity(Gravity.START);
            info.addView(naglowek, lp(dp(8)));
        }
        // najwyżej Alarms.POWODY_MAX powodów, każdy w osobnym wierszu karty
        LinearLayout powody = new LinearLayout(this);
        powody.setOrientation(LinearLayout.VERTICAL);
        powody.setBackground(ramka("#142137", "#324562", 15));
        for (String linia : (body != null ? body : "").split("\n")) {
            String l = linia.trim();
            if (l.startsWith("•")) l = l.substring(1).trim();
            if (l.isEmpty()) continue;
            if (powody.getChildCount() > 0) {
                View kreska = new View(this);
                kreska.setBackgroundColor(Color.parseColor("#324562"));
                powody.addView(kreska, new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT, Math.max(1, dp(1))));
            }
            TextView wiersz = text(l, 14, Color.parseColor("#e6edf8"), false);
            wiersz.setGravity(Gravity.START);
            wiersz.setPadding(dp(14), dp(11), dp(14), dp(11));
            powody.addView(wiersz, lp(0));
        }
        if (powody.getChildCount() > 0) info.addView(powody, lp(dp(10)));
        info.addView(text(Alarms.t(this, "android.ekran_pelna_lista", "Pełna lista sygnałów w aplikacji."), 13, Color.parseColor("#d1c9da"), false), lp(dp(10)));
        View linia = new View(this);
        linia.setBackgroundColor(Color.parseColor("#6b4453"));
        info.addView(linia, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, Math.max(1, dp(1))));
        TextView warn = text(Alarms.t(this, "android.ekran_nieoficjalny", "To sygnał NIEOFICJALNY. "
            + "Sprawdź syreny, RCB i RSO — one są źródłem rozstrzygającym."), 13, Color.parseColor("#e6dfec"), false);
        warn.setPadding(0, dp(12), 0, 0);
        info.addView(warn, lp(0));

        ScrollView sc = new ScrollView(this);
        sc.addView(naSrodku(info));
        przewijana = sc;
        uklad.addView(sc, poziomo
            ? new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 58f)
            : new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));

        // ── stały pas z potwierdzeniem ──
        LinearLayout pas = new LinearLayout(this);
        pas.setOrientation(LinearLayout.VERTICAL);
        pas.setGravity(Gravity.CENTER);
        // tablet: pasek aplikacji systemu potrafi wejść na dół ekranu — przycisk stoi wyżej
        pas.setPadding(dp(14), dp(12), dp(14), dp(ekran.smallestScreenWidthDp >= 600 ? 88 : 14));
        LinearLayout wyciszono = new LinearLayout(this);
        wyciszono.setGravity(Gravity.CENTER);
        wyciszono.setVisibility(View.GONE);
        autoNote = text(Alarms.t(this, "android.ekran_wyciszono_auto", "Wyciszono automatycznie po 15 min"), 15, Color.WHITE, true);
        ikona(autoNote, R.drawable.ic_alarm_wyciszony, 20);
        wyciszono.addView(autoNote, new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        wyciszono.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        pas.addView(wyciszono, lp(dp(10)));

        Button ack = przycisk(Alarms.t(this, "android.ekran_potwierdzam", "POTWIERDZAM — wycisz alarm"),
            18, "#ffffff", "#bf1634", "#ff7488", 68);   // kontrast z bielą ≥ 4,5:1 (audyt C11)
        ack.setTypeface(Typeface.DEFAULT_BOLD);
        ack.setOnClickListener(v -> finishAlarm());
        // czytnik ekranu: zaraz po miejscu alarmu, przed resztą treści
        ack.setAccessibilityTraversalAfter(gdzie.getId());
        ack.setAccessibilityTraversalBefore(todo.getId());
        pas.addView(ack, lp(0));

        View zPasem = naSrodku(pas);
        zPasem.setBackgroundColor(PASEK);
        pasPotwierdzenia = zPasem;
        uklad.addView(zPasem, poziomo
            ? new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 42f)
            : new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        // tło sięga pod wycięcie aparatu, treść nie: odstęp dają wcięcia poniżej
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams okno = getWindow().getAttributes();
            okno.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(okno);
        }
        // Od Androida 15 (SDK 35, aplikacja celuje w 36) okno jest zawsze „bez ramki”, a setNavigationBarColor
        // jest przestarzałe i nic nie robi (zalecenie Google Play dla wersji 155). Kolor pod paskiem daje wtedy
        // tło okna poniżej — ten sam PASEK — więc wygląd się nie zmienia.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) getWindow().setNavigationBarColor(PASEK);
        getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(PASEK));
        back.setOnApplyWindowInsetsListener((v, insets) -> {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                android.graphics.Insets i = insets.getInsets(
                    android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.displayCutout());
                v.setPadding(i.left, i.top, i.right, i.bottom);
            } else {
                v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            }
            return insets;
        });
        return back;   // migające tło jest korzeniem
    }

    /** Na tablecie treść i przycisk nie rozciągają się na całą szerokość. */
    private View naSrodku(LinearLayout tresc) {
        final int max = dp(572);
        LinearLayout ramka = new LinearLayout(this) {
            @Override
            protected void onMeasure(int w, int h) {
                int szer = View.MeasureSpec.getSize(w);
                View v = getChildAt(0);
                v.getLayoutParams().width = szer > max ? max : LinearLayout.LayoutParams.MATCH_PARENT;
                super.onMeasure(w, h);
            }
        };
        ramka.setGravity(Gravity.CENTER);
        ramka.addView(tresc, new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        return ramka;
    }

    private Button przycisk(String napis, int sp, String kolor, String tlo, String obrys, int wysokosc) {
        Button b = new Button(this);
        b.setText(napis);
        b.setAllCaps(false);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        b.setTextColor(Color.parseColor(kolor));
        b.setStateListAnimator(null);
        b.setMinHeight(dp(wysokosc));
        b.setMinimumHeight(dp(wysokosc));
        b.setPadding(dp(14), dp(10), dp(14), dp(10));
        b.setBackground(new android.graphics.drawable.RippleDrawable(
            android.content.res.ColorStateList.valueOf(Color.parseColor("#55ffffff")), ramka(tlo, obrys, 12), null));
        return b;
    }

    private android.graphics.drawable.GradientDrawable ramka(String tlo, String obrys, int promien) {
        android.graphics.drawable.GradientDrawable g = new android.graphics.drawable.GradientDrawable();
        g.setColor(Color.parseColor(tlo));
        g.setCornerRadius(dp(promien));
        g.setStroke(Math.max(1, dp(1)), Color.parseColor(obrys));
        return g;
    }

    /** Znak przed napisem; brak rysunku nie może zatrzymać ekranu alarmu. */
    private void ikona(TextView t, int rysunek, int bok) {
        try {
            android.graphics.drawable.Drawable d = getDrawable(rysunek);
            if (d == null) return;
            d.setBounds(0, 0, dp(bok), dp(bok));
            t.setCompoundDrawablesRelative(d, null, null, null);
            t.setCompoundDrawablePadding(dp(8));
        } catch (Exception ignored) {}
    }

    private static String zDuzej(String s) {
        return s.isEmpty() ? s : s.substring(0, 1).toUpperCase(java.util.Locale.ROOT) + s.substring(1);
    }

    /** 4,3 po polsku i ukraińsku, 4.3 po angielsku — jak w aplikacji. */
    private String punkty(double score) {
        String s = String.valueOf(score);
        return "en".equals(Alarms.jezyk(this)) ? s : s.replace('.', ',');
    }

    /** Miganie całego ekranu — alarm musi zwrócić uwagę też bez dźwięku (tryb cichy). */
    private void startBlinking() {
        if (blink != null) blink.cancel();
        blink = ObjectAnimator.ofArgb(root, "backgroundColor", FLASH_DARK, FLASH_BRIGHT);
        blink.setDuration(FLASH_HALF_CYCLE_MS);
        blink.setRepeatCount(ValueAnimator.INFINITE);
        blink.setRepeatMode(ValueAnimator.REVERSE);
        blink.start();
    }

    /** Opcja z ustawień; działa też przy „tylko wibracja” i w godzinach ciszy. */
    private void startLatarka() {
        Latarka.alarm(this, Latarka.EKRAN, Alarms.ALARM_MAX_MS);
    }

    private void startSiren() {
        // Opcja „tylko wibracja” (29.09.2026): pełny ekran, miganie i wibracja
        // zostają, milknie sam dźwięk. Bez tego warunku syrena i tak by zagrała,
        // bo pełnoekranowy alarm ma własny odtwarzacz, niezależny od kanału.
        if (Alarms.redSilent(this)) return;
        try {
            // ta sama modulowana syrena, którą gra otwarta aplikacja (scripts/build_sounds.py)
            Uri uri = Alarms.soundUri(this, R.raw.alarm_syrena);
            player = new MediaPlayer();
            player.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            player.setDataSource(this, uri);
            player.setLooping(true);   // gra bez przerwy, aż użytkownik potwierdzi
            player.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK);   // także po zgaszeniu ekranu
            // „Głośność syreny Strażnika” (1.8.19): dokładnie według suwaka 0–100, ciszej
            // niż „Alarmy”, bez ruszania tego suwaka — jest wspólny z budzikiem.
            float g = GlosnoscAlarmu.wzmocnienie(Alarms.sirenLevel(this));
            player.setVolume(g, g);
            player.prepare();
            player.start();
            // alarm musi być słyszalny nawet przy wyciszonym telefonie: przy „Alarmy” na
            // zerze podnosimy je na czas alarmu, z zapamiętaniem poprzedniej głośności
            // (do 1.8.18 ten fragment ustawiał połowę bez zapisu — budzik zostawał głośniej)
            Alarms.raiseAlarmVolume(this);
        } catch (Exception e) {
            if (player != null) { try { player.release(); } catch (Exception ignored) {} }
            player = null;
            Alarms.dziennik(this, "syrena_blad", null, "high", null);
        }
    }

    private void startVibration() {
        try {
            vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (vibrator == null || !vibrator.hasVibrator()) return;
            long[] pattern = Alarms.WZOR_A_PETLA;   // „A A A” Morse'a, w pętli
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
                vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0),
                    new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            else
                vibrator.vibrate(pattern, 0);
        } catch (Exception ignored) {}
    }

    private void stopAlarmSignals() {
        if (player != null) {
            try { player.stop(); player.release(); } catch (Exception ignored) {}
            player = null;
        }
        if (vibrator != null) {
            try { vibrator.cancel(); } catch (Exception ignored) {}
            vibrator = null;
        }
        if (blink != null) { blink.cancel(); blink = null; }
        Latarka.koniec(Latarka.EKRAN);
    }

    private void finishAlarm() {
        zakonczone = true;
        potwierdzony = true;
        stopAlarmSignals();
        silenceNotification();
        pokazWybor();
    }

    /**
     * Wybór po potwierdzeniu (1.8.23) — ten sam co w otwartej aplikacji: przedtem ekran
     * mówił „przejdź do miejsca schronienia” i po prostu się zamykał. Ukryty, dopóki gra
     * alarm: człowiek wyrwany ze snu ma przed sobą jeden duży przycisk wyciszenia. Stoi
     * u góry, daleko od „POTWIERDZAM”, żeby drugie dotknięcie niczego nie wybrało.
     * Nazw zapisanych miejsc tu nie ma — ekran widać nad blokadą.
     */
    private View wyborPoPotwierdzeniu() {
        LinearLayout w = new LinearLayout(this);
        w.setOrientation(LinearLayout.VERTICAL);
        w.setVisibility(View.GONE);
        Button schron = przycisk(Alarms.t(this, "android.ekran_schronienie", "Gdzie się schronić"),
            17, "#0b1424", "#8fd8ff", "#c4eaff", 58);
        schron.setTypeface(Typeface.DEFAULT_BOLD);
        schron.setOnClickListener(v -> otworzPoOdblokowaniu(PoAlarmie.GROTA));
        w.addView(schron, lp(dp(8)));
        Button mapa = przycisk(Alarms.t(this, "android.ekran_obserwuj", "Obserwuj mapę"),
            15, "#e6f2ff", "#1a2e49", "#3c5371", 50);
        mapa.setOnClickListener(v -> otworzPoOdblokowaniu(PoAlarmie.MAPA));
        w.addView(mapa, lp(dp(8)));
        Button bezpieczny = przycisk(Alarms.t(this, "android.ekran_bezpiecznie", "Jestem w bezpiecznym miejscu"),
            15, "#e6f2ff", "#1a2e49", "#3c5371", 50);
        bezpieczny.setOnClickListener(v -> finish());
        w.addView(bezpieczny, lp(0));
        return w;
    }

    private void pokazWybor() {
        limit.removeCallbacks(poLimicie);
        if (wybor == null) { finish(); return; }
        if (root != null) root.setBackgroundColor(FLASH_DARK);
        if (pasPotwierdzenia != null) pasPotwierdzenia.setVisibility(View.GONE);
        if (otworzMape != null) otworzMape.setVisibility(View.GONE);   // zastępuje ją „Obserwuj mapę”
        wybor.setVisibility(View.VISIBLE);
        if (przewijana != null) przewijana.scrollTo(0, 0);
        ((LinearLayout) wybor).getChildAt(0).sendAccessibilityEvent(AccessibilityEvent.TYPE_VIEW_FOCUSED);
        // minuta na decyzję przy zapalonym ekranie, potem gaśnie jak zwykle; a po kwadransie
        // ekran alarmu znika znad blokady sam
        limit.postDelayed(() -> getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON), WYBOR_SWIECI_MS);
        limit.postDelayed(this::finish, Alarms.ALARM_MAX_MS);
    }

    /** O odblokowanie prosimy dopiero po świadomym wyborze; anulowanie wraca do wyboru. */
    private void otworzPoOdblokowaniu(String cel) {
        KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || km == null || !km.isKeyguardLocked()) {
            otworzAplikacje(cel);
            return;
        }
        km.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
            @Override public void onDismissSucceeded() { otworzAplikacje(cel); }
            @Override public void onDismissError() { otworzAplikacje(cel); }
        });
    }

    private void otworzAplikacje(String cel) {
        Intent in = getIntent();
        PoAlarmie.ustaw(cel, in != null ? in.getStringExtra(EXTRA_VOIV) : null,
            in != null ? in.getStringExtra(EXTRA_POW) : null,
            in != null ? in.getDoubleExtra(EXTRA_SCORE, 0) : 0,
            in != null && in.getBooleanExtra(EXTRA_TEST, false));
        startActivity(new Intent(this, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP));
        finish();
    }

    /** Wycisza pętlę syreny w powiadomieniu i przywraca głośność sprzed alarmu. */
    private void silenceNotification() {
        Intent in = getIntent();
        int voiv = in != null ? in.getIntExtra(EXTRA_VOIV_INDEX, -1) : -1;
        if (voiv >= 0) Alarms.silence(this, voiv);
        else Alarms.restoreAlarmVolume(this);
    }

    /** Cofnięcie nie może wyciszyć alarmu — musi być świadome potwierdzenie. */
    @Override
    public void onBackPressed() { if (potwierdzony) finish(); }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        limit.removeCallbacksAndMessages(null);   // także odliczanie wyboru po poprzednim alarmie
        setContentView(buildUi());
        // nowy alarm: znów pełne sygnały i nowy limit liczony od jego wystawienia
        zakonczone = false;
        potwierdzony = false;
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        wlaczSyrene();
        if (vibrator == null) startVibration();
        startBlinking();
        startLatarka();
        ustawLimit();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        out.putBoolean("potwierdzony", potwierdzony);
    }

    @Override
    protected void onDestroy() {
        limit.removeCallbacksAndMessages(null);
        boolean gralaStad = player != null;
        stopAlarmSignals();
        // Ekran zniknął bez potwierdzenia (system go zamknął): alarm nie może zamilknąć.
        if (gralaStad && !zakonczone && !isChangingConfigurations()) {
            Intent in = getIntent();
            Alarms.oddajDzwiek(this, in != null ? in.getIntExtra(EXTRA_VOIV_INDEX, -1) : -1,
                in != null ? in.getLongExtra(EXTRA_POSTED_AT, 0L) : 0L);
        }
        if (biezacy != null && biezacy.get() == this) biezacy = null;
        if (screenLock != null && screenLock.isHeld()) {
            try { screenLock.release(); } catch (Exception ignored) {}
        }
        super.onDestroy();
    }

    private TextView text(String s, int sp, int color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setTextColor(color);
        t.setGravity(Gravity.CENTER);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }

    private LinearLayout.LayoutParams lp(int bottomMargin) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        p.bottomMargin = bottomMargin;
        return p;
    }

    /** Szerokość według napisu — znak stoi tuż przy nim, a nie przy krawędzi ekranu. */
    private LinearLayout.LayoutParams srodek(int bottomMargin) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        p.gravity = Gravity.CENTER_HORIZONTAL;
        p.bottomMargin = bottomMargin;
        return p;
    }

    private int dp(int v) {
        return (int) (v * getResources().getDisplayMetrics().density);
    }
}
