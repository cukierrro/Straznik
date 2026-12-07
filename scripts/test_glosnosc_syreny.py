# -*- coding: utf-8 -*-
"""Głośność syreny Strażnika niezależna od budzika (1.8.19).

Zgłoszenie z opinii w Google Play (20.11.2026) i prośba usera z 07.12.2026: suwak
„Alarmy” w Androidzie jest wspólny dla budzika i Strażnika. Od 1.8.19:
  * Strażnik ma własny suwak 0–100; pełny ekran gra dokładnie tyle (MediaPlayer.setVolume),
    baner — kanał z najbliższym NIŻSZYM przyciszonym plikiem (100 / 75 / 50 / 25 %);
  * systemowego suwaka nie rusza, poza „Alarmy na zerze” (ok. ¼ na czas alarmu)
    i świadomą opcją pełnej głośności — oba z przywróceniem po alarmie.

Sprawdza:
1. decyzje GlosnoscAlarmu (javac): progi kanałów, wzmocnienie, docelowa głośność;
2. przyciszone pliki = przeliczenie wydanej syreny tym samym wzmocnieniem, bajt w bajt;
3. KOLEJNOŚĆ zasobów res/raw: kanał pamięta dźwięk jako NUMER zasobu, a numery idą
   alfabetycznie — nowy plik przed starym przesunąłby numer np. alert_uwaga
   i żółty sygnał u obecnych użytkowników zagrałby przyciszoną syrenę;
4. Alarms.java, AlarmActivity.java i BackgroundPlugin.java korzystają z tych decyzji;
5. kopia w app.js liczy to samo co Java; opis PL w index.html = i18n.js.

Uruchomienie: py scripts/test_glosnosc_syreny.py
"""
import array
import importlib.util
import json
import math
import re
import shutil
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "android-app/android/app/src/main"
JAVA = APP / "java/pl/straznik/app"
RAW = APP / "res/raw"
bledy = []


def ok(warunek, opis):
    print(("  OK   " if warunek else "  BLAD ") + opis)
    if not warunek:
        bledy.append(opis)


def znajdz(nazwa):
    kandydaci = []
    import os
    for zm in ("JAVA_HOME",):
        if os.environ.get(zm):
            kandydaci.append(Path(os.environ[zm]) / "bin")
    kandydaci += [Path(r"C:\Program Files\Android\Android Studio\jbr\bin")]
    for k in kandydaci:
        for n in (nazwa + ".exe", nazwa):
            if (k / n).exists():
                return str(k / n)
    return shutil.which(nazwa)


HARNESS = r"""
package pl.straznik.app;
public class TestSyreny {
    public static void main(String[] a) {
        StringBuilder sb = new StringBuilder();
        for (int p : new int[]{-5, 0, 1, 24, 25, 37, 38, 49, 50, 62, 63, 74, 75, 87, 88, 90, 99, 100, 150})
            sb.append(p).append('=').append(GlosnoscAlarmu.poziomKanalu(p)).append(' ');
        System.out.println("kanal " + sb.toString().trim());
        System.out.println("wzm " + GlosnoscAlarmu.wzmocnienie(100) + " " + GlosnoscAlarmu.wzmocnienie(75)
            + " " + GlosnoscAlarmu.wzmocnienie(50) + " " + GlosnoscAlarmu.wzmocnienie(25)
            + " " + GlosnoscAlarmu.wzmocnienie(0) + " " + GlosnoscAlarmu.wzmocnienie(120));
        // docelowa głośność „Alarmy”: (obecna, max, pełna)
        System.out.println("cel " + GlosnoscAlarmu.docelowaGlosnosc(3, 7, false)
            + " " + GlosnoscAlarmu.docelowaGlosnosc(0, 7, false)
            + " " + GlosnoscAlarmu.docelowaGlosnosc(0, 15, false)
            + " " + GlosnoscAlarmu.docelowaGlosnosc(1, 15, false)
            + " " + GlosnoscAlarmu.docelowaGlosnosc(3, 7, true)
            + " " + GlosnoscAlarmu.docelowaGlosnosc(0, 1, false));
    }
}
"""

print("1. decyzje GlosnoscAlarmu (javac)")
javac, java = znajdz("javac"), znajdz("java")
ok(javac is not None and java is not None, f"javac i java znalezione ({javac})")
wyn = {}
if javac and java:
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp)
        (t / "TestSyreny.java").write_text(HARNESS, encoding="utf-8")
        r = subprocess.run([javac, "-encoding", "UTF-8", "-d", str(t / "out"),
                            str(JAVA / "GlosnoscAlarmu.java"), str(t / "TestSyreny.java")],
                           capture_output=True, text=True, encoding="utf-8", errors="replace")
        ok(r.returncode == 0, "kompilacja " + r.stderr[:300])
        if r.returncode == 0:
            r = subprocess.run([java, "-cp", str(t / "out"), "pl.straznik.app.TestSyreny"],
                               capture_output=True, text=True, encoding="utf-8", errors="replace")
            wyn = dict(l.split(" ", 1) for l in r.stdout.strip().splitlines())
kanal = dict(x.split("=") for x in wyn.get("kanal", "").split()) if wyn else {}
ok(kanal.get("0") == "0" and kanal.get("-5") == "0", "0 % (i mniej) = bez syreny")
# 07.12.2026: baner zaokrągla W DÓŁ — nigdy głośniej, niż ustawiono (do tej zmiany 90 % → 100 %).
# Jedyny wyjątek: 1–24 % → 25 %, bo cichszego pliku nie ma.
ok(all(kanal.get(p) == "25" for p in ("1", "24", "25", "37", "38", "49")), "1–49 % → kanał 25 %")
ok(all(kanal.get(p) == "50" for p in ("50", "62", "63", "74")), "50–74 % → kanał 50 %")
ok(all(kanal.get(p) == "75" for p in ("75", "87", "88", "90", "99")), "75–99 % → kanał 75 % (90 % już nie daje pełnej)")
ok(kanal.get("100") == "100" and kanal.get("150") == "100", "tylko 100 % → pełna syrena")
ok(all(int(v) <= max(int(p), 25) for p, v in kanal.items() if int(p) > 0),
   "baner nigdy głośniej niż suwak (poza najniższym plikiem 25 %)")
wzm = [float(x) for x in wyn.get("wzm", "").split()] if wyn else []
ok(wzm[:5] == [1.0, 0.5625, 0.25, 0.0625, 0.0] if wzm else False, f"wzmocnienie (p/100)²: {wzm[:5]}")
ok(wzm[5:] == [1.0] if wzm else False, "wzmocnienie przycięte do 100 %")
cel = wyn.get("cel", "").split()
ok(cel[:1] == ["3"], "„Alarmy” 3/7 bez opcji: zostaje 3 — budzik nietknięty (do 1.8.18: połowa)")
ok(cel[1:2] == ["2"] and cel[2:3] == ["4"], f"„Alarmy” na zerze: na czas alarmu ok. ¼ ({cel[1:3]})")
ok(cel[3:4] == ["1"], "„Alarmy” 1/15: zostaje 1 — cicho, ale to wybór użytkownika")
ok(cel[4:5] == ["7"], "opcja pełnej głośności: maksimum")
ok(cel[5:6] == ["1"], "skala z jednym krokiem: co najmniej 1")

print("\n2. przyciszone pliki syreny")
spec = importlib.util.spec_from_file_location("bsp", ROOT / "scripts/build_syrena_poziomy.py")
bsp = importlib.util.module_from_spec(spec); spec.loader.exec_module(bsp)


def rms(path):
    with wave.open(str(path)) as w:
        s = array.array("h", w.readframes(w.getnframes()))
    return math.sqrt(sum(x * x for x in s) / len(s))


r100 = rms(RAW / "alarm_syrena.wav")
with tempfile.TemporaryDirectory() as tmp:
    for p in (75, 50, 25):
        plik = RAW / f"syrena_{p}.wav"
        ok(plik.exists(), f"res/raw/syrena_{p}.wav istnieje")
        if not plik.exists():
            continue
        nowy = Path(tmp) / f"syrena_{p}.wav"
        bsp.przycisz(RAW / "alarm_syrena.wav", nowy, bsp.wzmocnienie(p))
        ok(nowy.read_bytes() == plik.read_bytes(), f"syrena_{p}.wav = przeliczenie wydanej syreny (bajt w bajt)")
        stos = rms(plik) / r100
        ok(abs(stos - (p / 100) ** 2) < 0.002, f"syrena_{p}: RMS {stos:.4f} wydanej (oczekiwane {(p / 100) ** 2:.4f})")

print("\n3. numery zasobów res/raw nie przesuwają się")
# Kolejność z wydania 1.8.18 — numery tych zasobów pamiętają kanały u użytkowników.
DAWNE = ["alarm_syrena", "alert_uwaga", "alert_uwaga_cicho", "certum_trusted_root_ca"]
nazwy = sorted(f.stem for f in RAW.iterdir() if f.is_file() and f.name != "keep.xml")
ok(nazwy[:len(DAWNE)] == DAWNE, f"pierwsze w alfabecie to dawne zasoby, w tej samej kolejności: {nazwy[:len(DAWNE)]}")
nowe = [n for n in nazwy if n not in DAWNE]
ok(all(n > DAWNE[-1] for n in nowe), f"nowe zasoby sortują się za „{DAWNE[-1]}”: {nowe}")
keep = (RAW / "keep.xml").read_text(encoding="utf-8")
ok(all(f"@raw/{n}" in keep for n in nazwy), "każdy zasób raw w keep.xml (shrinkResources)")

print("\n4. kod natywny korzysta z tych decyzji")
src = (JAVA / "Alarms.java").read_text(encoding="utf-8")
for ch in ("CH_HIGH_75", "CH_HIGH_50", "CH_HIGH_25"):
    ok(re.search(ch + r'\s*=\s*"straznik-high-\d+-v\d+"', src) is not None, f"{ch} zdefiniowany")
ok("R.raw.syrena_75, R.raw.syrena_50, R.raw.syrena_25" in src, "kanały 75/50/25 dostają przyciszone pliki")
m_kanal = re.search(r"static String highChannel\(Context ctx\) \{(.*?)\n    \}\n", src, re.S)
ok(m_kanal is not None and "GlosnoscAlarmu.poziomKanalu(sirenLevel(ctx))" in m_kanal.group(1),
   "highChannel wybiera kanał według suwaka")
m_teraz = re.search(r"static String redModeNow\(Context ctx\) \{(.*?)\n    \}\n", src, re.S)
ok(m_teraz is not None and re.search(r"sirenLevel\(ctx\)\s*==\s*0\)\s*return RED_VIBRATION", m_teraz.group(1)),
   "suwak na 0 % = jak „tylko wibracja”")
ok(re.search(r"targetAlarmVolume\(int cur, int max, boolean forceMax\) \{\s*return GlosnoscAlarmu\.docelowaGlosnosc", src)
   is not None, "targetAlarmVolume pyta GlosnoscAlarmu.docelowaGlosnosc (bez dawnej połowy)")
ok("(max + 1) / 2" not in src, "w Alarms.java nie ma już podnoszenia do połowy")
akt = (JAVA / "AlarmActivity.java").read_text(encoding="utf-8")
ok(re.search(r"GlosnoscAlarmu\.wzmocnienie\(Alarms\.sirenLevel\(this\)\)", akt) is not None
   and "player.setVolume(g, g)" in akt, "pełny ekran: odtwarzacz gra z wzmocnieniem suwaka")
ok(akt.index("player.setVolume(g, g)") < akt.index("player.start()"), "wzmocnienie ustawione przed startem syreny")
ok("getStreamMaxVolume(AudioManager.STREAM_ALARM) / 2" not in akt,
   "pełny ekran nie ustawia już połowy bez zapisu (budzik zostawał głośniej)")
ok("Alarms.raiseAlarmVolume(this)" in akt, "„Alarmy” na zerze: podniesienie z zapisem i przywróceniem")
wt = (JAVA / "BackgroundPlugin.java").read_text(encoding="utf-8")
ok(re.search(r"@PluginMethod\s+public void setSirenLevel\(PluginCall call\)", wt) is not None, "wtyczka: setSirenLevel")
ok('ret.put("sirenLevel", Alarms.sirenLevel(c))' in wt, "status zwraca sirenLevel")

print("\n5. kopia w aplikacji i teksty")
app = (ROOT / "frontend/app.js").read_text(encoding="utf-8")
fun = {}
for nazwa in ("wzmocnienieSyreny", "poziomKanaluSyreny"):
    # parametr domyślny bywa wywołaniem funkcji (nawiasy w nawiasach) — szukamy do końca bloku
    m = re.search(r"function " + nazwa + r"\(.*?\n\}", app, re.S)
    ok(m is not None, f"app.js: {nazwa}")
    if m:
        fun[nazwa] = m.group(0)
node = shutil.which("node")
if node and len(fun) == 2:
    js = ("const poziomSyreny=()=>100;" + fun["wzmocnienieSyreny"] + fun["poziomKanaluSyreny"]
          + "console.log(JSON.stringify({k:[0,1,49,50,74,75,90,99,100].map(poziomKanaluSyreny),"
          + "w:[100,75,50,25,0].map(p=>wzmocnienieSyreny(p))}))")
    r = subprocess.run([node, "-e", js], capture_output=True, text=True, encoding="utf-8")
    d = json.loads(r.stdout or "{}")
    ok(d.get("k") == [0, 25, 25, 50, 50, 75, 75, 75, 100], f"app.js: progi kanałów jak w Javie {d.get('k')}")
    ok(d.get("k") == [int(kanal.get(str(p), -1)) for p in (0, 1, 49, 50, 74, 75, 90, 99, 100)],
       "app.js i Java dają te same kanały dla tych samych poziomów")
    ok(d.get("w") == [1, 0.5625, 0.25, 0.0625, 0], f"app.js: wzmocnienie jak w Javie {d.get('w')}")
# 07.12.2026 (emulator): przewijanie ustawień palcem, który zaczął na suwaku, przestawiało
# głośność (83%, przy lewej krawędzi byłoby 0% = syrena wyciszona). Odtwarzamy gesty
# na prawdziwym kodzie obsługi suwaka z app.js i patrzymy, co trafia do warstwy natywnej.
m_gest = re.search(r"const gestSyreny = .*?\n  refreshNativeSound\(\);\n\}\);", app, re.S)
ok(m_gest is not None, "app.js: obsługa gestów suwaka syreny")
if node and m_gest:
    js = r"""
const L = {}, el = { value: "83", dataset: { zapisane: "83" },
  addEventListener: (t, f) => { (L[t] = L[t] || []).push(f); } };
const document = { getElementById: (id) => id === "set-siren-level" ? el : null };
const zapisy = [];
const BG = () => ({ setSirenLevel: async ({ level }) => { zapisy.push(level); return { sirenLevel: level }; } });
const UI = { t: (a) => a }, toast = () => {}, alert = () => {}, refreshNativeSound = () => {};
const pokazPoziomSyreny = () => {}, SYRENA_POZIOM_KLUCZ = "k", localStorage = { setItem() {} };
""" + m_gest.group(0) + r"""
const ev = (t, o = {}) => Promise.all((L[t] || []).map(f => f({ target: el, ...o })));
const tik = () => new Promise(r => setTimeout(r, 5));
(async () => {
  const wynik = {};
  // 1) pionowy ruch zaczęty na suwaku: przeglądarka ustawia wartość pod palcem
  await ev("pointerdown", { clientX: 200, clientY: 400 }); el.value = "13"; await ev("input");
  await ev("pointermove", { clientX: 205, clientY: 700 }); el.value = "9"; await ev("input");
  await ev("pointerup"); await ev("change"); await tik();
  wynik.pion = { value: el.value, zapisy: zapisy.slice() };
  // 2) przewijanie strony przerywa gest (pointercancel); „change” może przyjść i po chwili
  await ev("pointerdown", { clientX: 30, clientY: 400 }); el.value = "0"; await ev("input");
  await ev("pointercancel"); await tik(); await ev("change");
  wynik.anulowany = { value: el.value, zapisy: zapisy.slice() };
  // 3) czytnik ekranu PO przerwanym geście (bez zdarzeń wskaźnika) — zapis, flaga nie zostaje
  el.value = "60"; await ev("input"); await ev("change");
  // 4) poziome przeciągnięcie — zapis
  await ev("pointerdown", { clientX: 800, clientY: 400 }); el.value = "27";
  await ev("pointermove", { clientX: 330, clientY: 410 }); await ev("input");
  await ev("pointerup"); await ev("change"); await tik();
  // 5) klawiatura — zapis
  el.value = "40"; await ev("input"); await ev("change");
  wynik.zapisy = zapisy;
  console.log(JSON.stringify(wynik));
})();
"""
    r = subprocess.run([node, "-e", js], capture_output=True, text=True, encoding="utf-8")
    d = json.loads(r.stdout or "{}")
    ok(d.get("pion") == {"value": "83", "zapisy": []},
       f"pionowy gest od suwaka nie zmienia głośności {d.get('pion')} {r.stderr[:200]}")
    ok(d.get("anulowany") == {"value": "83", "zapisy": []},
       f"gest przerwany przewijaniem nie zmienia głośności {d.get('anulowany')}")
    ok(d.get("zapisy") == [60, 27, 40],
       f"czytnik ekranu po przerwanym geście, przeciągnięcie i klawiatura zapisują {d.get('zapisy')}")
css = (ROOT / "frontend/style.css").read_text(encoding="utf-8")
ok(re.search(r'#siren-level input\[type="range"\] \{[^}]*touch-action: pan-y', css) is not None,
   "suwak przepuszcza pionowe przewijanie (touch-action: pan-y)")
ok(re.search(r'if \(t === "syrena" && poziomSyreny\(\) === 0\) return "wibracja";', app) is not None,
   "app.js: suwak na 0 % = jak „tylko wibracja” (lustro redModeNow)")
html = (ROOT / "frontend/index.html").read_text(encoding="utf-8")
i18n = (ROOT / "frontend/i18n.js").read_text(encoding="utf-8")
m_pl = re.search(r'<div class="fineprint" id="sl-note">(.*?)</div>', html, re.S)
m_i18 = re.search(r'const SL_NOTE_PL = "(.*?)";', i18n)
ok(m_pl and m_i18 and m_pl.group(1).strip() == m_i18.group(1), "opis suwaka PL: index.html = i18n.js")
ok('id="set-siren-level" min="0" max="100" step="1"' in html, "suwak 0–100 co 1")
ok("co najmniej do połowy" not in html and "at least half" not in i18n
   and "щонайменше до половини" not in i18n, "w aplikacji nie ma już „co najmniej do połowy”")

if bledy:
    print(f"\nBLEDY: {len(bledy)}")
    sys.exit(1)
print("\nOK: syrena Strażnika ma własną głośność, a budzik zostaje nietknięty")
