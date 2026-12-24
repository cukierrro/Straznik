/* Tekst alarmu Androida w języku aplikacji (push z danymi, 06.12.2026,
   docs/PROJEKT_PUSH_Z_DANYMI.md).

   Warunek usera przed wydaniem: całe składanie zdania na telefonie w try/catch, przy
   każdym błędzie polski `headline`. Czego pilnuje:

   1. TekstAlarmu.java — kompilowana javakiem (JAVA_HOME albo JBR z Android Studio)
      z org.json z cache Gradle i puszczana na wzorcach scripts/push_tresc_wzorce.json
      (te same co serwer i iOS): EN/UK znak w znak, PL → null (polski z serwera),
      każda odmowa (zepsuty JSON, nieznana wersja/rodzaj/ponowienie, brak pola, pusto)
      → null; brak szablonu albo brak pliku szablonów → null / tekst polski.
      Bez javaca albo org.json ta część jest POMIJANA z wyraźnym komunikatem.
   2. Polskie napisy w Javie (Alarms.t(…, "ścieżka", "polski")) = polskie szablony
      w push-teksty.json, a polski render szablonów = dawne zdania Androida — więc
      telefon po polsku pokazuje dokładnie to, co przed zmianą.
   3. Wpięcie: StraznikFcmService bierze nagłówek z Alarms.naglowek (polski zapas),
      setPushLanguage na Androidzie (zapis w pamięci przed odblokowaniem) i wywołanie
      w app.js także poza iOS, szablony w paczce (przygotuj_www_android.ps1).

   Uruchomienie:  node scripts/test_tekst_alarmu_android.cjs */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const JAVA = path.join(ROOT, 'android-app', 'android', 'app', 'src', 'main', 'java', 'pl', 'straznik', 'app');
const SZ_PLIK = path.join(ROOT, 'frontend', 'push-teksty.json');
const SZ = JSON.parse(fs.readFileSync(SZ_PLIK, 'utf8'));
const WZ = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'push_tresc_wzorce.json'), 'utf8'));
const czytaj = f => fs.readFileSync(path.join(JAVA, f), 'utf8');

let bledy = 0;
function ok(w, opis) { console.log((w ? '  OK   ' : '  BLAD ') + opis); if (!w) bledy++; }

/* ── 1. TekstAlarmu.java na wzorcach ── */
console.log('1. TekstAlarmu.java na wzorcach');
function javac() {
  const kandydaci = [process.env.JAVA_HOME && path.join(process.env.JAVA_HOME, 'bin'),
    'C:/Program Files/Android/Android Studio/jbr/bin', '/Applications/Android Studio.app/Contents/jbr/Contents/Home/bin']
    .filter(Boolean);
  for (const k of kandydaci) {
    const exe = path.join(k, process.platform === 'win32' ? 'javac.exe' : 'javac');
    if (fs.existsSync(exe)) return { javac: exe, java: path.join(k, process.platform === 'win32' ? 'java.exe' : 'java') };
  }
  return null;
}
function orgJson() {
  // STRAZNIK_ORG_JSON albo kopia z Android Studio (24.12.2026: w cache Gradle jej nie ma, bo Android
  // ma org.json w systemie — bez tego cała część 1 była pomijana)
  for (const p of [process.env.STRAZNIK_ORG_JSON, 'C:/Program Files/Android/Android Studio/plugins/grazie/lib/org.json-json.jar'])
    if (p && fs.existsSync(p)) return p;
  const baza = path.join(os.homedir(), '.gradle', 'caches', 'modules-2', 'files-2.1', 'org.json', 'json');
  if (!fs.existsSync(baza)) return null;
  for (const wersja of fs.readdirSync(baza).sort().reverse())
    for (const hash of fs.readdirSync(path.join(baza, wersja))) {
      const jar = fs.readdirSync(path.join(baza, wersja, hash)).find(f => /^json-.*\.jar$/.test(f) && !/sources/.test(f));
      if (jar) return path.join(baza, wersja, hash, jar);
    }
  return null;
}

const HARNESS = `
package pl.straznik.app;
import org.json.*;
import java.nio.file.*;
public class Proba {
  public static void main(String[] a) throws Exception {
    JSONObject sz = new JSONObject(new String(Files.readAllBytes(Paths.get(a[0])), "UTF-8"));
    JSONObject wz = new JSONObject(new String(Files.readAllBytes(Paths.get(a[1])), "UTF-8"));
    JSONObject out = new JSONObject();
    JSONArray z = wz.getJSONArray("zlozone"), zo = new JSONArray();
    JSONObject bezNaglowkow = new JSONObject(sz.toString());
    bezNaglowkow.remove("naglowki"); bezNaglowkow.remove("ponowienie");
    JSONObject bezEn = new JSONObject(sz.toString());
    for (String g : new String[] {"naglowki", "ponowienie"})
      for (String k : bezEn.getJSONObject(g).keySet()) bezEn.getJSONObject(g).getJSONObject(k).remove("en");
    for (int i = 0; i < z.length(); i++) {
      String t = z.getJSONObject(i).getString("tresc");
      zo.put(new JSONObject().put("en", String.valueOf(TekstAlarmu.naglowek(t, "en", sz)))
        .put("uk", String.valueOf(TekstAlarmu.naglowek(t, "uk", sz)))
        .put("pl", String.valueOf(TekstAlarmu.naglowek(t, "pl", sz)))
        .put("de", String.valueOf(TekstAlarmu.naglowek(t, "de", sz)))
        .put("bezNaglowkow", String.valueOf(TekstAlarmu.naglowek(t, "en", bezNaglowkow)))
        .put("bezEn", String.valueOf(TekstAlarmu.naglowek(t, "en", bezEn)))
        .put("bezSzablonow", String.valueOf(TekstAlarmu.naglowek(t, "en", null))));
    }
    out.put("zlozone", zo);
    JSONArray o = wz.getJSONArray("odmowa"), oo = new JSONArray();
    for (int i = 0; i < o.length(); i++) {
      String t = o.getJSONObject(i).getString("tresc");
      oo.put(new JSONObject().put("en", String.valueOf(TekstAlarmu.naglowek(t, "en", sz)))
        .put("uk", String.valueOf(TekstAlarmu.naglowek(t, "uk", sz))));
    }
    out.put("odmowa", oo);
    out.put("null", String.valueOf(TekstAlarmu.naglowek(null, "en", sz)));
    out.put("v_napis", String.valueOf(TekstAlarmu.naglowek("{\\"v\\":\\"1\\",\\"n\\":\\"media\\"}", "en", sz)));
    // stałe teksty: polski dosłownie, tłumaczenie, brak klucza i brak pola → polski
    out.put("t_pl", TekstAlarmu.t(sz, "pl", "android.notka_spozniony_wysoki",
        "SPÓŹNIONY ALARM. Zagrożenie z godz. {godz}, opóźnienie {min} min.", "min", "12", "godz", "21:11"));
    out.put("t_en", TekstAlarmu.t(sz, "en", "android.notka_spozniony_wysoki",
        "SPÓŹNIONY ALARM. Zagrożenie z godz. {godz}, opóźnienie {min} min.", "min", "12", "godz", "21:11"));
    out.put("t_brak", TekstAlarmu.t(sz, "uk", "android.nie_ma_takiego", "Polski {x}", "x", "1"));
    out.put("t_brak_pola", TekstAlarmu.t(sz, "en", "android.takze_tresc", "Ten sam alarm co o {godz}."));
    out.put("t_null", TekstAlarmu.t(null, "en", "pkt", "pkt"));
    out.put("t_de", TekstAlarmu.t(sz, "de", "pkt", "pkt"));
    System.out.println(out.toString());
  }
}`;

const jdk = javac(), jar = orgJson();
if (!jdk || !jar) {
  console.log(`  POMINIĘTE: brak ${!jdk ? 'javaca (JAVA_HOME / JBR Android Studio)' : 'org.json w cache Gradle'} — `
    + 'część 1 sprawdza się na komputerze z Android Studio');
} else {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tekst-alarmu-'));
  try {
    const src = path.join(tmp, 'src', 'pl', 'straznik', 'app');
    fs.mkdirSync(src, { recursive: true });
    fs.copyFileSync(path.join(JAVA, 'TekstAlarmu.java'), path.join(src, 'TekstAlarmu.java'));
    fs.writeFileSync(path.join(src, 'Proba.java'), HARNESS);
    const cls = path.join(tmp, 'cls');
    execFileSync(jdk.javac, ['-encoding', 'UTF-8', '-nowarn', '-cp', jar, '-d', cls,
      path.join(src, 'TekstAlarmu.java'), path.join(src, 'Proba.java')], { stdio: 'pipe' });
    const wynik = JSON.parse(execFileSync(jdk.java, ['-Dfile.encoding=UTF-8', '-Dstdout.encoding=UTF-8',
      '-cp', cls + path.delimiter + jar, 'pl.straznik.app.Proba', SZ_PLIK,
      path.join(ROOT, 'scripts', 'push_tresc_wzorce.json')], { encoding: 'utf8' }));
    let zle = 0;
    WZ.zlozone.forEach((w, i) => {
      const r = wynik.zlozone[i];
      if (r.en !== w.en || r.uk !== w.uk) { zle++; console.log(`         ${w.opis}: EN „${r.en}” ≠ „${w.en}”; UK „${r.uk}” ≠ „${w.uk}”`); }
    });
    ok(!zle, `${WZ.zlozone.length} wzorców: EN i UK znak w znak jak serwer (push_tresc.zloz)`);
    ok(wynik.zlozone.every(r => r.pl === 'null' && r.de === 'null'),
      'polski i nieznany język → null (telefon pokazuje polski headline z serwera)');
    ok(wynik.zlozone.every(r => r.bezNaglowkow === 'null' && r.bezEn === 'null' && r.bezSzablonow === 'null'),
      'brak szablonu, brak tłumaczenia, brak pliku szablonów → null, bez wyjątku');
    const odm = WZ.odmowa.filter((w, i) => wynik.odmowa[i].en !== 'null' || wynik.odmowa[i].uk !== 'null');
    ok(!odm.length, `${WZ.odmowa.length} odmów → null (${WZ.odmowa.map(w => w.opis).join(', ')})`
      + (odm.length ? ` — złożono mimo to: ${odm.map(w => w.opis).join(', ')}` : ''));
    ok(wynik.null === 'null' && wynik.v_napis === 'null', 'brak pola i wersja jako napis → null');
    ok(wynik.t_pl === 'SPÓŹNIONY ALARM. Zagrożenie z godz. 21:11, opóźnienie 12 min.', `stały tekst PL: ${wynik.t_pl}`);
    ok(wynik.t_en === 'LATE ALERT. Threat as of 21:11, 12 min delay.', `stały tekst EN: ${wynik.t_en}`);
    ok(wynik.t_brak === 'Polski 1' && wynik.t_null === 'pkt' && wynik.t_de === 'pkt',
      'brak klucza, brak szablonów, nieznany język → polski');
    ok(wynik.t_brak_pola === 'Ten sam alarm co o {godz}.', 'brak wartości pola → polski bez zmian, bez wyjątku');
  } catch (e) {
    ok(false, 'kompilacja/uruchomienie TekstAlarmu.java: ' + String(e.stderr || e.message).slice(0, 800));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/* ── 2. polskie napisy = szablony = dawne zdania ── */
console.log('\n2. Polski bez zmian');
const ZRODLA = ['Alarms.java', 'AlarmActivity.java', 'BackgroundPlugin.java', 'StraznikFcmService.java'];
const WYWOLANIE = /\bt\((?:ctx|this|c), "([\w.]+)", ((?:"(?:[^"\\]|\\.)*"\s*\+?\s*)+)/g;
const wywolania = [];
for (const f of ZRODLA) {
  for (const m of czytaj(f).matchAll(WYWOLANIE)) {
    const pl = [...m[2].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(x => x[1]).join('');
    wywolania.push({ f, sciezka: m[1], pl });
  }
}
const zSzablonu = s => s.split('.').reduce((o, k) => o && o[k], SZ);
const rozne = wywolania.filter(w => !zSzablonu(w.sciezka) || zSzablonu(w.sciezka).pl !== w.pl);
ok(wywolania.length >= 25 && !rozne.length, `${wywolania.length} wywołań Alarms.t: polski w Javie = szablon PL`
  + (rozne.length ? ` — różne: ${rozne.map(w => `${w.f} ${w.sciezka} „${w.pl}”`).join('; ')}` : ''));
const brakTlum = Object.entries(SZ.android).filter(([, v]) => !v.en || !v.uk);
ok(!brakTlum.length, `sekcja android: każdy tekst ma EN i UK (${Object.keys(SZ.android).length})`);
// notki o opóźnieniu: klucz składany w Alarms.notkaOpoznienia ("android." + klucz), polski obok
const A0 = czytaj('Alarms.java');
for (const k of Object.keys(SZ.android).filter(k => k.startsWith('notka_')))
  if (A0.includes(`"${k}"`) && A0.includes(JSON.stringify(SZ.android[k].pl))) wywolania.push({ f: 'Alarms.java', sciezka: 'android.' + k, pl: SZ.android[k].pl });
const nieuzywane = Object.keys(SZ.android).filter(k => !wywolania.some(w => w.sciezka === 'android.' + k));
ok(!nieuzywane.length, 'każdy tekst sekcji android jest użyty' + (nieuzywane.length ? `: ${nieuzywane}` : ''));
const wstaw = (s, par) => s.replace(/\{(\w+)\}/g, (_, k) => par[k]);
const DAWNE = [  // zdania sprzed 06.12.2026, złożone dawnymi konkatenacjami
  [SZ.android.notka_opozniony_wysoki.pl, 'Alarm dotarł z opóźnieniem ' + 7 + ' min. ' + 'Zagrożenie' + ' z godz. ' + '21:11' + '.'],
  [SZ.android.notka_opozniony_niski.pl, 'Alarm dotarł z opóźnieniem ' + 7 + ' min. ' + 'Sytuacja' + ' z godz. ' + '21:11' + '.'],
  [SZ.android.notka_spozniony_wysoki.pl, 'SPÓŹNIONY ALARM. Zagrożenie z godz. ' + '21:11' + ', opóźnienie ' + 7 + ' min.'],
  [SZ.android.notka_spozniony_niski.pl, 'Spóźnione o ' + 7 + ' min. Sytuacja z godz. ' + '21:11' + '.'],
  [SZ.android.spoznione_tytul.pl, ' — spóźnione o ' + 7 + ' min'],
  [SZ.android.takze_tresc.pl, 'Ten sam alarm co o ' + '21:11' + ' — dopisane bez dźwięku.'],
  [SZ.android.ekran_godz.pl, 'godz. ' + '21:11'],
  [SZ.android.ekran_co_zrobic.pl, 'Co zrobić: przejdź do miejsca schronienia albo pomieszczenia bez okien '
    + 'i śledź komunikaty RCB.'],
  [SZ.android.ekran_nieoficjalny.pl, 'To sygnał NIEOFICJALNY. Sprawdź syreny, RCB i RSO — '
    + 'one są źródłem rozstrzygającym.'],
];
const inne = DAWNE.filter(([sz, dawne]) => wstaw(sz, { min: 7, godz: '21:11' }) !== dawne);
ok(!inne.length, 'polski render szablonów = dawne zdania Androida' + (inne.length ? `: ${inne.map(x => x[1])}` : ''));
const A = czytaj('Alarms.java');
ok(/pl\.startsWith\("woj\. "\)/.test(A) && /if \("woj\."\.equals\(woj\)\) return pl;/.test(A),
  'miejsce: po polsku bez zmian, tłumaczone wyłącznie słowo „woj.”');

/* ── 3. wpięcie ── */
console.log('\n3. Wpięcie');
const F = czytaj('StraznikFcmService.java');
ok(/String headline = Alarms\.naglowek\(this, data\);/.test(F)
  && !/post(?:Alarm|ShownInApp|Dolaczone)\([^;]*data\.get\("headline"\)/.test(F),
  'StraznikFcmService: nagłówek z Alarms.naglowek we wszystkich trzech ścieżkach');
const naglowek = A.slice(A.indexOf('static String naglowek(Context ctx'), A.indexOf('static String gdzie(Context ctx'));
ok(/String pl = data\.get\("headline"\);/.test(naglowek) && /catch \(Throwable t\) \{\s*return pl;/.test(naglowek)
  && /return s != null \? s : pl;/.test(naglowek) && /if \("pl"\.equals\(j\)\) return pl;/.test(naglowek),
  'Alarms.naglowek: polski telefon — headline; null albo wyjątek — headline');
const tekstyF = A.slice(A.indexOf('static synchronized org.json.JSONObject teksty'), A.indexOf('static String t(Context ctx'));
ok(/catch \(Throwable t\)/.test(tekstyF) && /public\/push-teksty\.json/.test(tekstyF), 'szablony z paczki, brak pliku nie rzuca');
const T = czytaj('TekstAlarmu.java');
const naglT = T.slice(T.indexOf('static String naglowek('), T.indexOf('static String t('));
ok(/catch \(Throwable t\) \{\s*return null;/.test(naglT) && /catch \(Throwable t\)/.test(T.slice(T.indexOf('static String t('))),
  'TekstAlarmu: metody publiczne łapią Throwable');
const P = czytaj('BackgroundPlugin.java');
ok(/public void setPushLanguage\(PluginCall call\)[\s\S]{0,300}Alarms\.prefs\(getContext\(\)\)\.edit\(\)\.putString\(Alarms\.KEY_PUSH_LANG/.test(P),
  'setPushLanguage na Androidzie zapisuje język w Alarms.prefs');
ok(/createDeviceProtectedStorageContext/.test(A.slice(A.indexOf('static SharedPreferences prefs'), A.indexOf('static SharedPreferences prefs') + 400)),
  'Alarms.prefs w pamięci dostępnej przed pierwszym odblokowaniem');
const APP = fs.readFileSync(path.join(ROOT, 'frontend', 'app.js'), 'utf8');
ok(/\} else if \(IS_APP\) \{[\s\S]{0,500}setPushLanguage\?\.\(\{ lang: UI\.lang \|\| "pl" \}\)\)\.catch/.test(APP),
  'app.js: setPushLanguage także na Androidzie, odrzucenie złapane');
const PS = fs.readFileSync(path.join(ROOT, 'scripts', 'przygotuj_www_android.ps1'), 'utf8');
ok(/push-teksty\.json/.test(PS), 'przygotuj_www_android.ps1 sprawdza, że szablony są w paczce');

console.log(bledy ? `\n${bledy} BŁĘDÓW` : '\nOK: alarm Androida w języku aplikacji, przy każdym błędzie po polsku.');
process.exit(bledy ? 1 : 0);
