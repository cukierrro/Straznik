package pl.straznik.app;

import org.json.JSONObject;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Tekst alarmu w języku aplikacji (docs/PROJEKT_PUSH_Z_DANYMI.md, 06.12.2026).
 *
 * Serwer wysyła obok polskiego {@code headline} pole {@code tresc}: rodzaj nagłówka
 * i liczby. Tu składamy z nich zdanie według {@code push-teksty.json} (z paczki,
 * {@code public/push-teksty.json}) — tak samo jak {@code push_tresc.zloz} na serwerze
 * i rozszerzenie iOS. Telefon nie rozpoznaje polskich zdań, więc zmiana ich brzmienia
 * na serwerze niczego tu nie psuje.
 *
 * ZASADA NADRZĘDNA (warunek usera przed wydaniem): przy KAŻDYM błędzie — zepsute dane,
 * nieznana wersja albo rodzaj, brak szablonu, brak pliku — polski tekst. Metody
 * publiczne nie rzucają nigdy. Alarm po polsku jest nieskończenie lepszy od alarmu,
 * który się nie pokazał.
 *
 * Bez zależności od Androida (poza org.json), żeby test mógł ją skompilować
 * zwykłym javakiem: scripts/test_tekst_alarmu_android.cjs.
 */
final class TekstAlarmu {
    static final int WERSJA = 1;
    private static final Pattern POLE = Pattern.compile("\\{(\\w+)\\}");

    private TekstAlarmu() {}

    /** „en”/„uk” albo „pl” dla wszystkiego innego. */
    static String jezyk(String zapisany) {
        return "en".equals(zapisany) || "uk".equals(zapisany) ? zapisany : "pl";
    }

    /**
     * Nagłówek w języku {@code jezyk} złożony z pola {@code tresc}; {@code null}, gdy nie
     * da się go złożyć — wtedy wołający pokazuje polski {@code headline} z serwera.
     * Dla polskiego zawsze {@code null}: polski tekst serwera jest źródłem prawdy.
     */
    static String naglowek(String trescJson, String jezyk, JSONObject sz) {
        if ("pl".equals(jezyk(jezyk)) || trescJson == null || trescJson.isEmpty() || sz == null) return null;
        try {
            String s = zloz(new JSONObject(trescJson), jezyk(jezyk), sz);
            return s == null || s.trim().isEmpty() ? null : s;
        } catch (Throwable t) {
            return null;
        }
    }

    /** Stały tekst w języku {@code jezyk}; przy czymkolwiek nieznanym — {@code pl}.
     *  {@code par}: pary nazwa, wartość do pól {@code {nazwa}}. */
    static String t(JSONObject sz, String jezyk, String sciezka, String pl, String... par) {
        String polski;
        try {
            polski = wstaw(pl, par);
        } catch (Throwable t) {
            return pl;
        }
        if ("pl".equals(jezyk(jezyk)) || sz == null) return polski;
        try {
            Object o = sz;
            for (String k : sciezka.split("\\.")) o = ((JSONObject) o).getJSONObject(k);
            String s = wstaw(((JSONObject) o).getString(jezyk(jezyk)), par);
            return s.trim().isEmpty() ? polski : s;
        } catch (Throwable t) {
            return polski;
        }
    }

    /* ── składanie nagłówka (wzorzec: backend/app/push_tresc.py, zloz) ── */

    static String zloz(JSONObject t, String j, JSONObject sz) throws Exception {
        Object v = t.opt("v");
        if (!(v instanceof Integer) || (Integer) v != WERSJA) throw new IllegalArgumentException("wersja");
        JSONObject pon = sz.getJSONObject("ponowienie");
        String p = t.has("p") ? t.getString("p") : null;
        if (p == null) return baza(t, j, sz);
        String prefiks = pon.getJSONObject("prefiks").getString(j);
        switch (p) {
            case "rcb": return prefiks + wstaw(pon.getJSONObject("rcb").getString(j), t, null, null);
            case "blizej": return prefiks + wstaw(pon.getJSONObject("blizej").getString(j), t, null, null);
            case "inne": return prefiks + baza(t, j, sz);
            default: throw new IllegalArgumentException("ponowienie " + p);
        }
    }

    private static String sz(JSONObject ng, String klucz, String j) throws Exception {
        return ng.getJSONObject(klucz).getString(j);
    }

    private static String baza(JSONObject t, String j, JSONObject sz) throws Exception {
        JSONObject ng = sz.getJSONObject("naglowki");
        String n = t.getString("n");
        switch (n) {
            case "rcb": {
                String g = t.getString("gdzie");
                if (!"woj".equals(g) && !"pow".equals(g)) throw new IllegalArgumentException("gdzie");
                return sz(ng, "rcb_" + g, j);
            }
            case "rcb_spozniony":
                return wstaw(sz(ng, "rcb_spozniony", j), t, null, null);
            case "neptun":
            case "neptun_pow": {
                JSONObject ob = sz.getJSONObject("obiekty");
                String typ = t.optString("o", "");
                String nazwa = (ob.has(typ) ? ob.getJSONObject(typ) : ob.getJSONObject("_")).getString(j);
                StringBuilder s = new StringBuilder();
                if ("neptun".equals(n)) {
                    s.append(wstaw(sz(ng, t.has("km") ? "neptun_km" : "neptun", j), t, "o", nazwa));
                    if (t.has("eta")) s.append(wstaw(sz(ng, "neptun_eta", j), t, "o", nazwa));
                    return s.toString();
                }
                String klucz = "neptun_pow_" + ("1".equals(t.optString("nad")) ? "nad" : "km")
                    + (t.has("wokol") ? "_wokol" : "");
                if (t.has("ile")) s.append(wstaw(sz(ng, "neptun_pow_ile", j), t, "o", nazwa));
                s.append(wstaw(sz(ng, klucz, j), t, "o", nazwa));
                if (t.has("eta")) s.append(wstaw(sz(ng, "neptun_pow_eta", j), t, "o", nazwa));
                return s.toString();
            }
            case "ua_obwod": {
                String obw = t.getString("obw");
                JSONObject obwody = sz.getJSONObject("obwody");
                String nazwa = obwody.has(obw) ? obwody.getJSONObject(obw).getString(j) : obw;
                return wstaw(sz(ng, "ua_obwod", j), new JSONObject(), "obw", nazwa);
            }
            case "media":
            case "kilka":
                return sz(ng, n, j);
            // 1.8.24: zapas NEPTUN-a — przedrostek „[zapas, dane przybliżone]”, jak push_tresc._baza
            case "zapas_obwod": {
                JSONObject z = sz.getJSONObject("zapas");
                String obw = t.getString("obw");
                JSONObject obwody = sz.getJSONObject("obwody");
                String nazwa = obwody.has(obw) ? obwody.getJSONObject(obw).getString(j) : obw;
                return z.getJSONObject("prefiks").getString(j) + wstaw(sz(ng, n, j), new JSONObject(), "obw", nazwa);
            }
            case "zapas_obiekt":
            case "zapas_obiekt_pow": {
                JSONObject z = sz.getJSONObject("zapas");
                String r = t.getString("r");
                // 1.8.29: „obwod” — rakieta na obwód przy granicy, nazwa obwodu z zapas.obwod zamiast m
                boolean obwod = "obwod".equals(r);
                if (!"cel".equals(r) && !"okol".equals(r) && !obwod) throw new IllegalArgumentException("r");
                JSONObject rodzaje = z.getJSONObject("rodzaj");
                String o = t.optString("o", "");
                String gdzie = ("zapas_obiekt".equals(n) ? "woj_" : "pow_") + ("1".equals(t.optString("przy")) ? "przy" : "km");
                JSONObject par = new JSONObject(t.toString());
                par.put("rodzaj", (rodzaje.has(o) ? rodzaje.getJSONObject(o) : rodzaje.getJSONObject("_")).getString(j));
                par.put("co", z.getJSONObject(obwod ? "cel" : r).getString(j));
                if (obwod) par.put("m", z.getJSONObject("obwod").getJSONObject(t.getString("obw")).getString(j));
                par.put("gdzie", wstaw(z.getJSONObject(gdzie).getString(j), t, null, null));
                return z.getJSONObject("prefiks").getString(j) + wstaw(sz(ng, n, j), par, null, null);
            }
            default:
                throw new IllegalArgumentException("rodzaj " + n);
        }
    }

    /** Pola {x} z {@code t} (napisy), pole {@code zamiana} — wartością {@code wartosc}.
     *  Brak pola = wyjątek (wtedy polski tekst). */
    private static String wstaw(String szablon, JSONObject t, String zamiana, String wartosc) throws Exception {
        Matcher m = POLE.matcher(szablon);
        StringBuffer out = new StringBuffer();
        while (m.find()) {
            String k = m.group(1);
            String v;
            if (k.equals(zamiana)) v = wartosc;
            else if (t.has(k)) v = t.getString(k);
            else throw new IllegalArgumentException("brak pola " + k);
            m.appendReplacement(out, Matcher.quoteReplacement(v));
        }
        m.appendTail(out);
        return out.toString();
    }

    private static String wstaw(String szablon, String... par) throws Exception {
        JSONObject t = new JSONObject();
        for (int i = 0; i + 1 < par.length; i += 2) t.put(par[i], par[i + 1] == null ? "" : par[i + 1]);
        return wstaw(szablon, t, null, null);
    }
}
