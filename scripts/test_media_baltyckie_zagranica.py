# -*- coding: utf-8 -*-
"""Media bałtyckie: zdarzenie za granicą nie punktuje jak zdarzenie w kraju (25.12.2026).

Tego dnia ERR (Estonia) dał 0,3 pkt województwom północnym za artykuł
„Põhja- ja Baltimaad: julgeolekuriskide suurenemise eest vastutab Venemaa”
(„Kraje nordyckie i bałtyckie: za wzrost zagrożeń odpowiada Rosja”). Tytuł był
polityczny, a słowa incydentu („õhuruumi rikkumine”) stały w OPISIE — o środowym
naruszeniu przestrzeni powietrznej Finlandii. Przeszedł przez trzy dziury:

  1. kategoria wpisu „Välismaa” (zagranica) nie była czytana,
  2. zagranicy szukano tylko w tytule, a lista nie znała estońskiego „Soome”,
  3. „kolmapäevase” (środowego) nie było na liście czasu przeszłego.

Przy okazji: od 03.10 wspólna lista znaczników zagranicy ma „eston”, więc
angielski tytuł ERR News „… Estonian airspace” wypadał jako zagraniczny dla
samej Estonii. Test pilnuje obu kierunków: zagranica odpada, Estonia zostaje.

Uruchomienie:  py scripts/test_media_baltyckie_zagranica.py
"""
import asyncio
import sys
import time
import types
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))
sys.modules.setdefault("truststore", types.SimpleNamespace(inject_into_ssl=lambda: None))
dotenv_stub = types.ModuleType("dotenv")
dotenv_stub.load_dotenv = lambda *_a, **_k: None
sys.modules.setdefault("dotenv", dotenv_stub)
from app import config, fusion  # noqa: E402
from app.collectors import rss_media as rm  # noqa: E402
sys.stdout.reconfigure(encoding="utf-8")

bledy = []


def ok(warunek, opis):
    print(("OK   " if warunek else "BLAD ") + opis)
    if not warunek:
        bledy.append(opis)


zapis, decyzje = [], []


async def fake_ingest(**kw):
    zapis.append(kw)


def fake_decision(country, kind, stale, title, *_a, **_k):
    decyzje.append((country, kind, stale, title))


fusion.ingest = fake_ingest
rm._baltic_decision = fake_decision


def wpis(tytul, opis="", kategorie=(), link=None):
    e = {"title": tytul, "summary": opis, "link": link or f"https://x.test/{abs(hash(tytul + opis))}",
         "published_parsed": time.gmtime(time.time() - 120)}
    if kategorie:
        e["tags"] = [{"term": k} for k in kategorie]
    return e


def przepusc(e, url, kraj):
    zapis.clear()
    decyzje.clear()
    rm._baltic_active.clear()
    rm._baltic_clears_seen.clear()
    rm._baltic_alerted.clear()
    rm._baltic_cleared_at.clear()
    rm._baltic_wersje.clear()
    asyncio.run(rm._baltic_entries([e], url, kraj, time.time()))
    return zapis, decyzje


def powody():
    return [d[2] or "" for d in decyzje]


ERR, ERR_EN = "https://www.err.ee/rss", "https://news.err.ee/rss"
TYTUL = "Põhja- ja Baltimaad: julgeolekuriskide suurenemise eest vastutab Venemaa"
OPIS = ("Põhja- ja Baltimaade liidrid väljendasid toetust Soomele seoses kolmapäevase "
        "õhuruumi rikkumisega ja märkisid, et julgeolekuriskide suurenemise eest kannab "
        "ainuvastutust Venemaa.")

# 1. Wpis dokładnie jak z kanału 25.12.2026: kategoria „Välismaa”.
z, _ = przepusc(wpis(TYTUL, OPIS, ["Välismaa"]), ERR, "EE")
ok(not z, "artykuł z 25.12 (Välismaa) nie daje punktów")
ok(any(p.startswith("kategoria") for p in powody()), "decyzja w dzienniku: kategoria")

# 2. Ten sam opis bez kategorii (inny kanał): odpada po zagranicy w opisie albo czasie przeszłym.
z, _ = przepusc(wpis(TYTUL, OPIS), ERR, "EE")
ok(not z, "bez kategorii też nie daje punktów")

# 3. Sama zagranica w opisie (bez „kolmapäevase”).
z, _ = przepusc(wpis(TYTUL, OPIS.replace("kolmapäevase ", "")), ERR, "EE")
ok(not z, "opis o Finlandii („Soomele”) nie daje punktów")
ok(any(p.startswith("zagranica w opisie") for p in powody()), "decyzja: zagranica w opisie")

# 4. Sam czas przeszły w opisie (bez Finlandii).
z, _ = przepusc(wpis(TYTUL, OPIS.replace("toetust Soomele seoses ", "")), ERR, "EE")
ok(not z, "„kolmapäevase” (środowego) = relacja po fakcie")
ok(any(p.startswith("czas przeszły") for p in powody()), "decyzja: czas przeszły")

# 5. Estonia zostaje Estonią: angielski tytuł o naruszeniu ESTOŃSKIEJ przestrzeni.
ok("eston" not in rm._foreign_markers("EE"), "„eston” nie jest zagranicą dla Estonii")
# Wycinamy tylko NAZWĘ kraju, nie miejscowości: „Vyšné Nemecké” (SK) i Druskienniki (LT)
# nie mogą zabrać „nemeck” (niemiecki) ani „rusk” z listy zagranicy.
ok("nemeck" in rm._foreign_markers("SK"), "„nemeck” zostaje zagranicą dla Słowacji")
ok("rusk" in rm._foreign_markers("LT"), "„rusk” zostaje na liście dla Litwy (bez zmian)")
z, _ = przepusc(wpis("Russian aircraft violates Estonian airspace near Vaindloo"), ERR_EN, "EE")
ok(bool(z), "„Estonian airspace” daje sygnał Estonii")

# 6. Zatoka Fińska to akwen przy Estonii, nie Finlandia.
ok(not rm._zagranica("vene hävitaja rikkus õhuruumi soome lahe kohal", "EE"),
   "„Soome lahe” nie jest zagranicą")
ok(not rm._zagranica("drone spotted over the gulf of finland", "EE"),
   "„Gulf of Finland” nie jest zagranicą")
ok(bool(rm._zagranica("soome õhuruumi rikkumine", "EE")), "„Soome” sama w sobie to zagranica")

# 7. „Välismaa” z tytułem nazywającym Łotwę: kraj rozpoznany jako Łotwa, ale od 01.01.2027
#    (przegląd historii) relacja estońskiej redakcji o łotewskim alarmie nie daje punktów —
#    Łotwa ma własne kanały (LSM), a cudza relacja liczyła ten sam alarm drugi raz, także
#    po łotewskim odwołaniu (LRT 02.11). Zostaje w dzienniku decyzji.
z, _ = przepusc(wpis("Läti andis öösel ajutised õhuohu hoiatused", kategorie=["Välismaa"]), ERR, "EE")
ok(not z, "Välismaa + Łotwa w tytule: bez punktów (relacja z innego kraju)")
ok("relacja redakcji z innego kraju" in powody(), f"…i powód w dzienniku ({powody()})")

# 8. Publicystyka odpada zawsze, nawet z hasłem alarmu.
z, _ = przepusc(wpis("Kaitsevägi andis Kagu-Eestile õhuohu hoiatuse", kategorie=["Arvamus"]), ERR, "EE")
ok(not z, "kategoria Arvamus nie daje alarmu")

# 9. Prawdziwy alarm z ERR (z dziennika 27.11.2026) przechodzi jak dotąd.
z, _ = przepusc(wpis("Kaitsevägi andis Kagu- ja Lõuna-Eestile õhuohu hoiatuse", kategorie=["Eesti"]),
                ERR, "EE")
ok(bool(z) and z[0]["event_type"] == "baltic_alert", "alarm 27.11 (kategoria Eesti) przechodzi")

# 10. Szwedzkie „norra” (północny) nie jest znacznikiem zagranicy.
ok("norra" not in config.BALTIC_FOREIGN_MARKERS, "brak „norra” na liście zagranicy")

print(f"\n{len(bledy)} błędów")
sys.exit(1 if bledy else 0)
