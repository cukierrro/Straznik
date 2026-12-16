"""Kamery dopisane ręcznie (build_cams.ZAWSZE) muszą być w kamery.json.

Zgłoszenie z 20.11.2026: siedem kamer z Bieszczadów przy granicy z UA. Przez
prawie miesiąc nie trafiły na listę, a skrypt budujący i tak by je pominął —
cztery nie mają miniatur (worldcam tylko linkuje do strony źródłowej), a dwa
katalogi nie były skanowane. Test pilnuje, żeby kolejna przebudowa ich nie zgubiła
i żeby wpis w pliku zgadzał się z wpisem w skrypcie.
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import build_cams  # noqa: E402

bledy = []
dane = json.load(open(os.path.join(ROOT, "frontend/assets/kamery.json"), encoding="utf-8"))

for woj, lista in build_cams.ZAWSZE.items():
    w_pliku = {c["id"]: c for c in dane.get(woj, [])}
    for cid, name, city, path in lista:
        c = w_pliku.get(cid)
        if not c:
            bledy.append(f"{woj}: brak kamery {cid} ({name})")
            continue
        url = f"{build_cams.BASE}/kamery/polska/{path}"
        if c["url"] != url:
            bledy.append(f"{cid}: adres {c['url']} ≠ {url}")
        if c["city"] != city:
            bledy.append(f"{cid}: miasto {c['city']} ≠ {city}")
        if c.get("outdoor") is not True:
            bledy.append(f"{cid}: nie jest oznaczona jako plenerowa")

# normalize() nie może przekręcić ręcznych nazw (np. przez WORD_FIX)
proba = {w: [{"id": cid, "name": n, "city": c, "url": ""} for cid, n, c, _ in l]
         for w, l in build_cams.ZAWSZE.items()}
for w, l in build_cams.normalize(proba).items():
    oryg = {cid: n for cid, n, *_ in build_cams.ZAWSZE[w]}
    for c in l:
        if c["name"] != oryg[c["id"]]:
            bledy.append(f"normalize zmienia nazwę {c['id']}: {oryg[c['id']]!r} → {c['name']!r}")
        if not c["outdoor"]:
            bledy.append(f"normalize uznaje {c['id']} za wnętrze")

# plik idzie z wersją w adresie (pamięć podręczna na rok) — wersja musi istnieć
app = open(os.path.join(ROOT, "frontend/app.js"), encoding="utf-8").read()
if not re.search(r'assets/kamery\.json\?v=[\w.]+', app):
    bledy.append("app.js pobiera kamery.json bez ?v= — nowa lista nie dotrze do przeglądarek")

if bledy:
    print("BŁĘDY:\n  " + "\n  ".join(bledy))
    sys.exit(1)
print(f"OK: {sum(len(l) for l in build_cams.ZAWSZE.values())} ręcznych kamer na liście")
