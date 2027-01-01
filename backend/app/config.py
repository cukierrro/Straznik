"""Konfiguracja aplikacji Strażnik — wczytywana z .env + wartości domyślne."""
import os
import re
import sys
from pathlib import Path

from dotenv import load_dotenv

# Windows: użyj systemowego magazynu certyfikatów zamiast certifi
# (bez tego httpx/websockets wywalają się na CERTIFICATE_VERIFY_FAILED,
# gdy ruch TLS przechodzi przez antywirus/proxy z własnym CA).
# Na Linuksie NIE WOLNO: truststore woła tam set_default_verify_paths() przy każdym
# połączeniu na wspólnym kontekście klienta, więc koszt uścisku TLS rośnie z liczbą
# połączeń. Pomiar 02.12.2026: 2 ms → 25 ms po 400; w writerze zacięcia pętli do 40 s.
if not sys.platform.startswith("linux"):
    import truststore
    truststore.inject_into_ssl()

BASE_DIR = Path(__file__).resolve().parent.parent          # backend/
PROJECT_DIR = BASE_DIR.parent                              # katalog projektu
# Katalog danych da się przestawić zmienną środowiskową — próbne uruchomienie
# (np. rozbicie na writera i readera) pracuje wtedy na KOPII bazy i nie dotyka
# produkcyjnej. Domyślnie bez zmian.
DATA_DIR = Path(os.getenv("STRAZNIK_DATA_DIR", str(BASE_DIR / "data")))
FRONTEND_DIR = PROJECT_DIR / "frontend"

load_dotenv(BASE_DIR / ".env")

# Paczki map Groty (ok. 2 GB) — poza katalogiem repozytorium, żeby `git clean`
# przy wdrożeniu ich nie skasował. Brak katalogu = Grota bez map offline.
GROTA_PACZKI_DIR = Path(os.getenv("STRAZNIK_GROTA_PACZKI",
                                  "/var/lib/straznik/grota-paczki"))
DB_PATH = DATA_DIR / "straznik.db"
VAPID_PATH = DATA_DIR / "vapid.json"

# Rola procesu (rozbicie z audytu Mikrusa, 20.09.2026):
#   "all"    — jak dotąd: jeden proces robi wszystko (domyślnie, produkcja),
#   "writer" — zbiera dane, liczy, zapisuje i WYSYŁA ALARMY; nie obsługuje ludzi,
#   "reader" — podaje gotowe bajty telefonom; nie liczy i nie alarmuje NIGDY.
# Powiadomienia wychodzą wyłącznie z writera — dwa procesy wysyłałyby je podwójnie.
ROLE = os.getenv("STRAZNIK_ROLE", "all").lower()
IS_WRITER = ROLE in ("all", "writer")
IS_READER = ROLE in ("all", "reader")
# Tryb próby: proces liczy i serwuje ze swojej kopii bazy, ale NIE odpytuje źródeł
# (nie dubluje ruchu produkcji pod limitami ADS-B) i NIE wysyła powiadomień
# (nikt nie dostanie alarmu z testowego procesu). Produkcja tego nie ustawia.
PROBA = os.getenv("STRAZNIK_PROBA", "") in ("1", "true", "yes")
HOST = os.getenv("HOST", "0.0.0.0")
PORT = int(os.getenv("PORT", "8600"))

# ── Neptun ────────────────────────────────────────────────────────────────────
NEPTUN_BASE = "https://neptun.in.ua"
NEPTUN_WS_URL = "wss://neptun.in.ua/api/v1/stream"
NEPTUN_REST_URL = f"{NEPTUN_BASE}/api/v1/threats"
# Ślad „ostatni meldunek” (decyzja usera 19.12.2026): sześć dronów przy Rawie Ruskiej i Lwowie zniknęło
# ze źródła minutę przed alertem RCB i czerwony świecił nad pustą mapą. Obiekt, który przestał być
# podawany blisko Polski, zostaje na mapie jako blada ikona z godziną. Bez wpływu na punkty i alarmy.
SLAD_KM = 100                      # najdalej od granicy
SLAD_MIN = 10                      # po tylu minutach znika
SLAD_MAX_NIEPEWNOSC_KM = 25        # „gdzieś w obwodzie” nie jest miejscem, w którym obiekt był
SLAD_BLISKO_KM = 25                # ten sam rodzaj obiektu tak blisko = zapewne ten sam pod nowym numerem
SLAD_MAX = 40
NEPTUN_REST_INTERVAL = 10          # s; REST tylko jako fallback gdy WS padnie
# 17.11.2026: przy zmasowanym nalocie gniazdo NEPTUN-a dawało 503 wszystkim, a REST
# (za pamięcią Cloudflare) działał. Alarmy obwodów są też w REST — bez nich dioda
# „Alarmy UA” gasła, a epizody zamarzały do powrotu gniazda.
NEPTUN_ALERTS_URL = f"{NEPTUN_BASE}/api/v1/alerts"
# REST uznajemy za żywe źródło, póki ostatni udany odczyt jest młodszy niż to
NEPTUN_REST_FRESH_S = 45
# Po tylu sekundach bez ramki na gnieździe pytamy REST, czy to cisza, czy zawieszenie.
# Mniej niż monitoring.NEPTUN_SILENCE_S (180 s), żeby spokojna noc nie dawała „down”.
NEPTUN_SILENCE_PROBE_S = 120
# ── Punktacja obiektów NEPTUN ────────────────────────────────────────────────
# Zamiast jednej stawki za „obiekt kursem na PL” liczymy iloczyn czynników,
# bo zagrożenie zależy od tego CO leci, ILE tego jest, JAK BLISKO jest i JAK
# PEWNA jest obserwacja. Model skalibrowano na żywych danych NEPTUN i sprawdzono
# na udokumentowanych zdarzeniach: masowe naruszenie granicy i rakieta tuż przy
# granicy przekraczają próg alarmu, a rutynowy nalot na zachodnią Ukrainę —
# który zdarza się regularnie i Polsce nie zagraża — pozostaje poniżej progu.
#
#   punkty = waga_typu × √liczba × k_odległości × k_wiarygodności
#            × k_potwierdzeń × k_cyklu_życia × k_jakości_pozycji
NEPTUN_TYPE_WEIGHTS = {
    "ballistic": 3.0,   # kilka minut lotu — brak czasu na reakcję
    "mig31k":    2.6,   # nosiciel Kindżałów, sam start bywa zapowiedzią
    "cruise":    2.4,   # Kalibr / Ch-101
    "missile":   2.4,
    "kab":       1.8,   # bomba kierowana: krótki zasięg, ale groźna przy granicy
    "shahed":    1.4,   # wolny, nadlatuje masowo
    "uav":       1.1,
    "recon":     0.15,  # rozpoznanie samo nie atakuje (decyzja usera 23.09.2026: było 0,5 —
                        # trzy takie drony dokładały 0,27 pkt do fałszywego czerwonego)
    "fpv":       0.0,   # zasięg kilkunastu km — dla Polski nieistotny
}
# Krzywa odległości od granicy PL (km → mnożnik), interpolowana LINIOWO.
# Wcześniej były półki ((30,1.6),(60,1.3),(100,1.0),(150,0.55),(250,0.25)) i dawały
# dwa artefakty: obiekt 99 km miał ×1,0, a 101 km już ×0,55 (utrata połowy punktów
# przez przekroczenie okrągłej liczby), a cały przedział 30–59 km liczył się
# identycznie, więc dron 31 km od granicy ważył tyle co 59 km. Punkty kontrolne
# dobrane tak, by środki dawnych półek zostały w tym samym miejscu — kalibracja
# się nie przesuwa, znikają tylko skoki.
NEPTUN_DIST_CURVE = ((0, 1.7), (15, 1.6), (45, 1.3), (80, 1.0), (110, 0.7),
                     (150, 0.4), (200, 0.25), (250, 0.10))

# Podłoga dla obiektów CIĘŻKICH tuż przy granicy: rakieta manewrująca 30 km od
# granicy przy „średniej" wiarygodności i 2 potwierdzeniach wychodziła 1,43 pkt,
# czyli poniżej progu — mnożniki niepewności (0,6 × 0,9 × 0,85) ścinały ją o ponad
# połowę. Przy TAKIM obiekcie i TAKIM dystansie to za mało: gwarantujemy minimum
# progu żółtego, skalowane pewnością kursu (nieznany kurs = połowa podłogi).
NEPTUN_NEAR_FLOOR_KM = 60.0
NEPTUN_NEAR_FLOOR_TYPES = ("ballistic", "mig31k", "cruise", "missile")
NEPTUN_NEAR_FLOOR_SOURCES = 2      # min. liczba niezależnych zgłoszeń
NEPTUN_NEAR_FLOOR_POINTS = 2.0     # = THRESHOLD_ELEVATED

# Podłoga dla DRONÓW tuż przy granicy (decyzja usera 18.10.2026). W nocy 17/18.10
# dron 10 km od granicy pod Rostaniem, bez kursu, miał 0,57 pkt (kurs nieznany ×0,5,
# świeży trop ×0,7) i lubelskie zostało na 1,6–1,8 pkt; ok. 02:00 mieszkańcy
# Lublina słyszeli przelatujący obiekt. Dron ze ZNANYM kursem ma już alarm ETA;
# ta podłoga domyka lukę dla kursu nieznanego i domniemanego. Bez skalowania
# kursem — przy granicy brak kursu to niepewność, a nie dowód, że nic nie leci.
# Liczona od odległości do KAŻDEGO województwa osobno (każde w promieniu 30 km
# dostaje próg żółtego). Dodatek z podłogi NIE przechodzi dalej do sąsiadów.
# Przeliczenie 2.08–18.10: jedyna zmiana to żółty 01:27 zamiast 02:03.
NEPTUN_BORDER_UAV_FLOOR_KM = 30.0
NEPTUN_BORDER_UAV_FLOOR_TYPES = ("uav", "shahed")
NEPTUN_BORDER_UAV_FLOOR_SOURCES = 2
NEPTUN_BORDER_UAV_FLOOR_POINTS = 2.0   # = THRESHOLD_ELEVATED

# Prędkości typowe klas obiektów (km/h) — do szacowania CZASU DOLOTU. NEPTUN nie
# podaje prędkości (sprawdzone na żywym API), więc czas liczymy z tej tablicy;
# gdy z kolejnych pozycji da się wyliczyć prędkość rzeczywistą, ma pierwszeństwo.
# Ta sama tablica jest w froncie (TYPE_SPEED_KMH) — musi się zgadzać, bo inaczej
# aplikacja pokazałaby inny czas niż ten w powiadomieniu.
NEPTUN_TYPE_SPEED_KMH = {"uav": 180, "shahed": 180, "fpv": 100, "missile": 800,
                         "cruise": 800, "ballistic": 3000, "kab": 900, "mig31k": 900,
                         "recon": 180}
NEPTUN_MAX_KM = 250.0              # dalej nie punktujemy: przy tej odległości kurs
                                   # jeszcze nic nie przesądza (obiekt może skręcić)
NEPTUN_CONF_MULT = {"high": 1.0, "medium": 0.6, "low": 0.35}
NEPTUN_LIFECYCLE_MULT = {"confirmed": 1.1, "uncertain": 0.85, "created": 0.7}
# liczba niezależnych zgłoszeń (sourceCount) → mnożnik; jedno zgłoszenie to
# jeszcze nie potwierdzenie, stąd kara poniżej 1.0
NEPTUN_SOURCE_MULT = ((1, 0.7), (2, 0.9), (4, 1.1))
NEPTUN_SOURCE_MULT_MAX = 1.25
# Punkt rejonowy nie może ważyć jak precyzyjny namiar. `source_approx` pochodzi
# wprost z API, a `locality_center` wykrywamy lokalnie, gdy współrzędne są
# kanonicznym punktem miejscowości. To nie zmienia danych źródłowych.
NEPTUN_POSITION_MULT = {"point": 1.0, "source_approx": 0.6,
                        "locality_center": 0.5}
NEPTUN_LOCALITY_ANCHOR_TOLERANCE_KM = 0.25
# Potwierdzony przypadek z 10–11.09.2026: kolejne ID miały dokładnie punkt
# katalogowy Łucka 50.7472,25.3254. Lista jest celowo audytowalna i nie udaje
# kompletnej bazy miast; nowe punkty dodajemy dopiero po potwierdzeniu w danych.
NEPTUN_LOCALITY_ANCHORS = (
    {"name": "Łuck", "lat": 50.7472, "lon": 25.3254,
     "aliases": ("Луцьк", "Луцк", "Łuck", "Lutsk")},
)
NEPTUN_HEADING_TOLERANCE = 50.0    # ± stopni od azymutu na najbliższy punkt granicy
# Twarde cięcie na 50° gubiło obiekty tuż za progiem (51° = 0 pkt), więc waga
# kursu spada LINIOWO od tolerancji do NEPTUN_HEADING_SOFT_DEG, dopiero potem 0.
NEPTUN_HEADING_SOFT_DEG = 70.0
# Mała premia za kurs NA KONKRETNE województwo (decyzja usera 25.10.2026, wariant B15):
# punkty obiektu dzielone wg odległości jak dotąd, ale województwo, w które celuje kurs,
# dostaje do +15%, a pozostałe oddają tyle samo — suma obiektu się nie zmienia, bo dron
# może zmienić kurs w każdej chwili. Kurs domniemany (na cel) — połowa. Przeliczenie
# 11–25.10: wejścia w żółty 137 → 136, minuty ≥ żółty +0,2%, czerwone bez zmian.
# Celowanie: kurs w wycinku obrysu województwa ±15° = pełne, 45° = zero (geo.celowanie_woj).
NEPTUN_KURS_WOJ_K = 0.15
NEPTUN_KURS_WOJ_PELNE_DEG = 15.0
NEPTUN_KURS_WOJ_ZERO_DEG = 45.0
# Obiekt BEZ pola heading (NEPTUN nie zawsze je podaje) był pomijany w ciszy —
# tak przepadła rakieta manewrująca 130 km od granicy. Teraz liczy się z karą
# i tylko blisko granicy: nieznany kurs to niepewność, nie dowód bezpieczeństwa.
NEPTUN_UNKNOWN_HEADING_MULT = 0.5
NEPTUN_UNKNOWN_HEADING_MAX_KM = 150.0
# Kurs domniemany („курсом на X” — namiar ze wstawionego punktu na cel) daje punkty
# tylko do tej odległości od granicy; bliżej — pełne, jak dotąd. Decyzja usera
# 28.10.2026 (wariant D): w zachodniej Ukrainie taki kurs wskazywał Polskę w 99%
# przypadków. Powtórka minutowa 30 dni (67 alertów RCB): 20 żółtych bez alertu RCB
# mniej, wyprzedzenie żółtym utracone raz (08.10 07:30), czerwonym — ani razu.
NEPTUN_PRESUMPTIVE_MAX_KM = 150.0
# Pomiar 27–30.08.2026: p90 opóźnienia źródła wyniósł ok. 125–135 s, a
# sporadyczne próbki 5–7 min. Czas pokazywany użytkownikowi i progi alarmowe
# pomniejszamy o 2,5 min, żeby nie obiecywać zapasu, który mógł już upłynąć.
NEPTUN_ETA_BUFFER_MIN = 2.5
NEPTUN_ETA_ELEVATED_MIN = 10.0
NEPTUN_ETA_HIGH_MIN = 5.0
NEPTUN_ETA_MIN_SOURCES = 2
NEPTUN_ETA_CONFIDENCE = ("medium", "high")
# obwody graniczące z PL — obiekty stamtąd zawsze obserwujemy
NEPTUN_BORDER_REGIONS = ("Волинська", "Львівська", "Закарпатська", "Рівненська")
# Alarm ogólnokrajowy NEPTUN-a (np. start MiG-31K): id „national-mig31k”, region
# „Загальнодержавна загроза” i stały punkt w środku Ukrainy (49,0 / 31,2) bez
# kursu. To nie jest pozycja samolotu — pokazujemy komunikat, nie ikonę, i nie
# liczymy odległości. Zgłoszony obiekt z własnym trk_* i obwodem zostaje zwykłym
# obiektem. Lustro: engine.js NEPTUN_NATIONAL_*.
# Audyt G6: drony odrzutowe (Geran-3 / Shahed-238) — NEPTUN pisze w opisie
# „Реактивний БпЛА”. Przelot 300–370 km/h, na końcowym odcinku 550–600 km/h
# (wywiad UA). Decyzja usera 14.09.2026: 450 km/h do czasu dolotu i alarmu ETA.
#
# 04.10.2026 — ZMIANA: podłoga podniesiona z 350 na 450, czyli pomiar z ruchu
# może prędkość tylko PODNIEŚĆ, nigdy obniżyć. Powód jest pomiarowy, nie
# teoretyczny: w próbce z produkcji 14 z 15 obiektów nie miało w ogóle drugiej
# pozycji, a jedyny obiekt ze śladem dał z ruchu 13–42 km/h. Taki pomiar nie
# jest prędkością obiektu, tylko szumem pozycji — i przy dawnym
# `max(zmierzona, 350)` mógł OPÓŹNIĆ alarm, obniżając założoną prędkość z 450
# do 350. Zasada ogólna: prędkość typowa jest PODŁOGĄ, pomiar bywa tylko
# dowodem, że obiekt leci SZYBCIEJ. Lustro: engine.js i app.js.
NEPTUN_JET_MARKERS = ("реактивн",)
NEPTUN_JET_SPEED_KMH = 450.0       # podłoga: do czasu dolotu i alarmu ETA
# Wartość opisowa, NIE używana do liczenia — prawdziwa prędkość przelotowa.
# Zostaje, bo tłumaczy ludziom w karcie, skąd biorą się granice przedziału.
NEPTUN_JET_CRUISE_KMH = 350.0
NEPTUN_JET_MAX_KMH = 600.0         # końcowy odcinek — krótszy koniec przedziału
NEPTUN_NATIONAL_ID_PREFIX = "national-"
NEPTUN_NATIONAL_REGION_MARKERS = ("загальнодержавн",)   # porównanie po lower()

# ── ADS-B ─────────────────────────────────────────────────────────────────────
ADSB_PROVIDER = os.getenv("ADSB_PROVIDER", "adsb.lol")   # jedyny dostawca od 26.10.2026
# Klucz adsb.lol (przyznany 27.10.2026 na wniosek, nagłówek x-api-key). Sekret — tylko w .env.
# Limitu klucza adsb.lol nie podaje w nagłówkach; tempo zostaje przy ADSB_INTERVAL, dopóki go nie poznamy.
ADSBLOL_API_KEY = os.getenv("ADSBLOL_API_KEY", "").strip()
# adsb.lol ma limit na adres: 4/s, 60/min i 500 na dobę (nagłówek x-ratelimit-limit, 26.10.2026).
# Co minutę /v2/mil + dwa koła bałtyckie to ~4300 zapytań na dobę — od co najmniej 20.10 około 80%
# odpowiedzi to było 429, a dziurę cicho łatał zapas adsb.fi, usunięty 26.10.
# Decyzja usera 26.10: pytać dokładnie tyle, ile pozwala limit, i równo rozłożyć — JEDNO zapytanie
# co 173 s (86400 / 500 = 172,8 → 499 na dobę), w stałej kolejności ADSB_PLAN: dwa razy lista
# /v2/mil, raz koło bałtyckie (jedno zbiorcze zapytanie, adsb.py). Lista wychodzi średnio co
# ~4,3 min (najdłużej 5,8 min), koło co ~8,7 min.
ADSB_LIMIT_DOBA = 500                                      # limit adsb.lol na adres i dobę
ADSB_INTERVAL = int(os.getenv("ADSB_INTERVAL", "173"))     # odstęp między KAŻDYMI dwoma zapytaniami
# Z kluczem (27.10.2026, decyzja usera): strona klucza pokazała 1% limitu godzinowego przy ~21 zap./h
# (limit ~2000/h) i 0% miesięcznego przy ~240 zapytaniach (limit ≥ 24 tys./mies.). Co 90 s = 960 na dobę,
# ~29,8 tys. w 31-dniowym miesiącu — mieści się przy każdym zaokrągleniu procentów. Szybciej (co minutę)
# dopiero po potwierdzeniu limitu przez adsb.lol: wielokrotne 429 może unieważnić klucz.
ADSB_LIMIT_DOBA_KLUCZ = int(os.getenv("ADSB_LIMIT_DOBA_KLUCZ", "960"))
ADSB_INTERVAL_KLUCZ = int(os.getenv("ADSB_INTERVAL_KLUCZ", "90"))
if ADSBLOL_API_KEY:
    ADSB_LIMIT_DOBA, ADSB_INTERVAL = ADSB_LIMIT_DOBA_KLUCZ, ADSB_INTERVAL_KLUCZ
# Doba adsb.lol to doba UTC: x-ratelimit-reset 26.10 o 17:21 UTC wskazywał dokładnie 00:00 UTC,
# a w logu 23–26.10 pierwsze 429 każdego dnia padało o 02:49–02:59 UTC, czyli po ~500 zapytaniach
# od północy UTC (stary kod pytał ~3 razy na minutę) — potem do północy UTC już tylko 429.
# Budżet liczy zapytania tej doby w pliku (adsb.py), więc restart serwera ani ręczny pomiar curl-em
# nie przepychają nas ponad limit: odstęp = czas do północy UTC / zapytania, które zostały,
# nie krócej niż ADSB_INTERVAL. ADSB_ZAPAS_DOBA zostaje na restarty i pomiary.
ADSB_ZAPAS_DOBA = 5
# Zapas, gdy adsb.lol odmawia albo pula jest pusta: FlyItalyADSB (Nesso Labs). 27.10.2026 pisemna zgoda
# (Riccardo): użycie informacyjne i publikacja obok danych ODbL w porządku, podpis „FlyItalyADSB, CC BY-SA 4.0”
# z linkiem w okienku źródeł. Zastąpił adsb.fi (warunki „personal use”, brak zgody) — decyzja usera 27.10.
# Klucz tylko w .env (FLYITALY_API_KEY). Bez klucza zapasu nie ma. Plan Free: 30 zap./min, 300 tys./mies.,
# promień ≤ 500 km — zapas pyta 2 razy co ADSB_ZAPAS_INTERVAL.
FLYITALY_API_KEY = os.getenv("FLYITALY_API_KEY", "").strip()
ADSB_ZAPAS = os.getenv("ADSB_ZAPAS", "flyitaly" if FLYITALY_API_KEY else "")
ADSB_ZAPAS_INTERVAL = 60
ADSB_AWARIA_S = 600          # po błędzie adsb.lol innym niż limit: tyle sekund na zapasie, potem nowa próba
ADSB_SERIA_429 = 3           # tyle krótkich 429 z rzędu traktujemy jak awarię (07.11.2026)
ADSB_PLAN = ("mil", "mil", "kolo0")
# Wyjście do adsb.lol przez NASZ adres (IPv6 serwera), nie przez IPv4. IPv4 Mikrusa to brama NAT
# wspólna z innymi klientami: druga pula 500 zapytań z innego adresu byłaby obejściem limitu
# adsb.lol i zjadałaby limit cudzym usługom. 26.10.2026 przez godzinę tak chodziło — cofnięte.
ADSB_IPV4 = os.getenv("ADSB_IPV4", "0") == "1"
ADSB_BASELINE_DAYS = 7
ADSB_SPIKE_FACTOR = 2.0            # sygnał gdy > 2x baseline
ADSB_MIN_COUNT = 3                 # ...i co najmniej tyle maszyn wojskowych

# ── PAŻP / RSS / RCB ─────────────────────────────────────────────────────────
PANSA_INTERVAL = int(os.getenv("PANSA_INTERVAL", "300"))
RSS_INTERVAL = int(os.getenv("RSS_INTERVAL", "60"))
OFFICIAL_ALERTS_INTERVAL = int(os.getenv("OFFICIAL_ALERTS_INTERVAL", "30"))
# Telegram LRT (rosyjskojęzyczny) — alarmy na Litwie, TRYB CIENIA od 11.11.2026 na tydzień
# (decyzja usera po nocy 10/11.11). Tylko dziennik obserwacji `lt_telegram`, bez punktów.
LT_TELEGRAM_ENABLED = os.getenv("LT_TELEGRAM_ENABLED", "1") == "1"
LT_TELEGRAM_URL = os.getenv("LT_TELEGRAM_URL", "https://t.me/s/lrtlt")
LT_TELEGRAM_INTERVAL = int(os.getenv("LT_TELEGRAM_INTERVAL", "60"))
# Komunikaty Sił Powietrznych ZSU — tryb cienia dla weryfikatora (decyzja usera 10.12.2026)
PSZSU_ENABLED = os.getenv("PSZSU_ENABLED", "1") == "1"
PSZSU_URL = os.getenv("PSZSU_URL", "https://t.me/s/kpszsu")
PSZSU_INTERVAL = int(os.getenv("PSZSU_INTERVAL", "30"))
# Świadek z kanałów — tryb cienia (decyzja usera 11.12.2026): cel lotu („на X”) kontra pozycja
# („повз/біля/над X”) w kanałach monitoringu, dla punktów ocenianych przez weryfikator.
SWIADEK_WLACZONY = os.getenv("STRAZNIK_SWIADEK", "1").strip() != "0"
SWIADEK_KANALY = tuple(k.strip() for k in os.getenv("SWIADEK_KANALY", "monitoring_zaxid,kpszsu").split(",")
                       if re.fullmatch(r"[A-Za-z0-9_]{4,40}", k.strip()))
SWIADEK_INTERVAL = int(os.getenv("SWIADEK_INTERVAL", "20"))
SWIADEK_KM = 25.0            # pozycja/wzmianka w tym promieniu = zgodna z punktem
SWIADEK_CEL_KM = 8.0         # punkt w tej odległości od miejsca podanego jako CEL = „tylko cel”
SWIADEK_OKOLICA_KM = 150.0   # dalsze wzmianki nie mówią nic o tym punkcie
SWIADEK_CZEKAJ_S = 120       # weryfikator zapisuje wynik po tylu sekundach od punktu
# Zapas obiektów na awarię NEPTUN-a (decyzja usera 21.12.2026): tylko mapa, 0 punktów, nigdy alarm.
ZAPAS_OBIEKTY = os.getenv("STRAZNIK_ZAPAS_OBIEKTY", "1").strip() != "0"
# puste = wszystkie kanały z zapas_obiekty.KANALY; lista zostawia tylko wymienione
ZAPAS_OBIEKTY_KANALY = tuple(k.strip() for k in os.getenv("STRAZNIK_ZAPAS_OBIEKTY_KANALY", "").split(",") if k.strip())
# Czerwony z zapasu obiektów — TYLKO ZAPIS do dziennika obserwacji, także gdy NEPTUN działa
# (decyzja usera 21.12.2026). Patrz app/zapas_czerwony.py i scripts/porownaj_zapas_czerwony.py.
# 0 wyłącza też odczyt kanałów co minutę poza awarią.
ZAPAS_CZERWONY_CIEN = os.getenv("STRAZNIK_ZAPAS_CZERWONY", "1").strip() != "0"
ZAPAS_CZERWONY_KM = 40.0
ZAPAS_CZERWONY_OKNO_S = 10 * 60
# Weryfikator punktów NEPTUN-a przy granicy (decyzja usera 10.12.2026): TRYB CIENIA.
# Do 21.12 pytał też PERUN-a (autor zamyka serwis). Patrz backend/app/weryfikator.py.
WERYF_WLACZONY = os.getenv("STRAZNIK_WERYFIKATOR", "1").strip() != "0"
WERYF_KM = 80.0                 # punkty dalej od granicy nie są sprawdzane
WERYF_OKNO_TRASY_S = 15 * 60
WERYF_TRASA_KM = 300.0
# „Możliwy odrzutowy” — TRYB CIENIA (decyzja usera 27.12.2026, przegląd 02.01.2027): prędkość
# z kolejnych meldunków NEPTUN-a, tylko zapis do dziennika obserwacji (rodzaj „cien_odrzutowy”).
# Nie zmienia punktów, czasu dolotu, ikon ani /api/state. Patrz backend/app/cien_odrzutowy.py.
CIEN_ODRZUTOWY = os.getenv("STRAZNIK_CIEN_ODRZUTOWY", "1").strip() != "0"
CIEN_ODRZ_TYPY = ("uav", "shahed")
CIEN_ODRZ_PROG_KMH = 250.0          # dolna granica prędkości: Shahed 150–200 km/h, Geran-3 300–600
CIEN_ODRZ_MAX_KMH = 1200.0          # powyżej to błąd pozycji, nie dron
CIEN_ODRZ_MIN_DT_S = 60             # krótszy odstęp między meldunkami nie jest odcinkiem
CIEN_ODRZ_MIN_LANCUCH_S = 180       # łańcuch trzech punktów: co najmniej tyle od pierwszego do ostatniego
CIEN_ODRZ_MIN_RUCH_KM = 1.0         # mniejsze przesunięcie = ta sama pozycja
CIEN_ODRZ_NIEP_DOMYSLNA_KM = 5.0    # meldunek bez uncertaintyKm
CIEN_ODRZ_NIEP_REJONOWA_KM = 10.0   # pozycja rejonowa: co najmniej tyle niepewności
CIEN_ODRZ_MAX_KURS_DEG = 60.0       # dwa szybkie odcinki muszą mieć zgodny kurs
CIEN_ODRZ_LACZ_OKNO_S = 15 * 60     # hipoteza „ten sam dron, nowy numer tropu”
CIEN_ODRZ_LACZ_KM = 150.0
CIEN_ODRZ_LACZ_KURS_DEG = 60.0
CIEN_ODRZ_PAMIEC_S = 45 * 60
CIEN_ODRZ_PO_S = 30 * 60            # po tylu minutach zapis „co było potem” (poziomy woj./powiatów)
CIEN_ODRZ_LIMIT_DOBA = 2000         # najwyżej tyle zapisów odcinków na dobę (UTC), ~1,5 KB każdy
CIEN_ODRZ_LIMIT_KANDYDACI_DOBA = 500   # osobno: kandydaci i „co było potem”
# Alarmy REJONÓW Ukrainy — TRYB CIENIA od 13.12.2026, próba na tydzień (decyzja usera
# 12.12): zapis początków/końców i porównanie wagi obwód kontra rejon, bez punktów.
# Patrz backend/app/rejony_ua.py. Przegląd wyników ~20.12.
REJONY_UA_WLACZONY = os.getenv("STRAZNIK_REJONY_UA", "1").strip() != "0"
REJONY_UA_INTERVAL = 15
# Zapas alarmów UA na czas awarii NEPTUN-a (decyzja usera 21.12.2026 po awarii 2 h 40 min).
# Źródło: publiczny podgląd kanału „єТривога”. Patrz backend/app/zapas_alarmy.py.
ZAPAS_ALARMY_WLACZONY = os.getenv("STRAZNIK_ZAPAS_ALARMY", "1").strip() != "0"
ZAPAS_ALARMY_KANAL = "UkraineAlarmSignal"
ZAPAS_ALARMY_TYTUL = "єТривога"      # inna nazwa kanału = zapas niedostępny (przejęcie)
# Ile punktów dają alarmy z zapasu, jako część punktów z NEPTUN-a: 1 = tyle samo (decyzja usera
# 21.12.2026 po porównaniu 31 dni: 974 z 974 alarmów obwodów), 0 = tylko mapa. Czerwonego nie
# dają nigdy (fusion.bez_zapasu).
ZAPAS_ALARMY_PUNKTY = min(1.0, max(0.0, float(os.getenv("ZAPAS_ALARMY_PUNKTY", "1"))))
# Początek tytułu każdego sygnału z zapasu, także w powiadomieniu
ZAPAS_PREFIKS = "[zapas, dane przybliżone] "
# Żółty z zapasu obiektów, tylko w awarii i tylko lubelskie/podkarpackie: app/zapas_punkty.py
ZAPAS_OBIEKTY_ZOLTY = os.getenv("STRAZNIK_ZAPAS_OBIEKTY_ZOLTY", "1").strip() != "0"
ZAPAS_OBIEKTY_KM = 100.0
# Ta sama reguła dla powiatów tych województw, liczona do granicy powiatu (decyzja usera
# 21.12.2026: telefony słuchają tematów powiatów). 80 km: druga połowa historii 85 z 212 żółtych,
# 27 z 27 czerwonych, 16 fałszywych na 150; przy 100 km (pierwsza wersja reguły) 42 na 221.
ZAPAS_POWIATY_KM = 80.0
# Rakieta na obwód przy granicy (decyzja usera 30.12.2026): pierwsza prawdziwa awaria NEPTUN-a na serwerze —
# kpszsu napisał 09:34 „Балістичні ракети на Львівщину” bez miejscowości, a zapas go pominął (reguła wymaga
# miejscowości). Teraz taki wpis daje żółty województwom, z którymi obwód graniczy (UA_ALERT_OBLASTS = 0 km),
# i powiatom do ZAPAS_POWIATY_KM od obwodu (powiaty.geometria, pole „obw”). Ważny jak rakieta na mapie zapasu
# (12 min), nigdy czerwony. Wyłącznik: STRAZNIK_ZAPAS_RAKIETY_OBWOD=0.
ZAPAS_RAKIETY_OBWOD = os.getenv("STRAZNIK_ZAPAS_RAKIETY_OBWOD", "1").strip() != "0"
ZAPAS_RAKIETY_OBWODY = ("Львівська", "Волинська", "Закарпатська")
# Oba progi takie same jak w app/zapas_obiekty.py (pilnuje tego scripts/test_zapas_alarmy.py)
ZAPAS_WLACZ_PO_S = 90            # tyle NEPTUN musi nie podawać alarmów
ZAPAS_ODDAJ_PO_S = 120           # tyle NEPTUN musi znów działać, zanim odda mu się alarmy
ZAPAS_INTERVAL = 15              # odpytywanie kanału w czasie awarii
ZAPAS_INTERVAL_SPOKOJ = 60       # poza awarią: tylko pilnowanie źródła i ciągłości wpisów
ZAPAS_SWIEZY_S = 90              # bez udanego odczytu dłużej = zapas niedostępny
ZAPAS_CISZA_S = 45 * 60          # najdłuższa cisza kanału w 31 dniach: 32 min; dłuższa = niedostępny
ZAPAS_ZAKLADKA_S = 180           # wpisy sprzed ostatniej listy NEPTUN-a, które nakładamy jeszcze raz
ZAPAS_COFNIJ_S = 15 * 60         # pierwszy odczyt, gdy NEPTUN działa
ZAPAS_COFNIJ_BEZ_LISTY_S = 12 * 3600  # bez listy NEPTUN-a (restart w awarii); najdłuższy alarm
                                 # zachodniego rejonu w próbie trwał 11,7 h
ZAPAS_STRON_MAX = 60             # po 20 wpisów; ok. doba zwykłego ruchu kanału
ZAPAS_PRZERWA_STRON_S = 1.0
ZAPAS_COFNIECIE_MAX = 50         # o tyle numery mogą się cofnąć po skasowaniu wpisów
ZAPAS_MAX_BYTES = 2_000_000
# PL-CAP / ALARM.SOIA (KG PSP) — TRYB CIENIA od 09.12.2026 (decyzja usera): tylko dziennik
# obserwacji `plcap_alert`, bez punktów, mapy i powiadomień. Publiczne API bez logowania;
# feed IoT (~5 KB, podpisywany co ~15 s, więc 304 rzadko), szczegóły tylko dla nowych komunikatów.
PLCAP_ENABLED = os.getenv("PLCAP_ENABLED", "1") == "1"
PLCAP_FEED_URL = os.getenv("PLCAP_FEED_URL", "https://alarm.soia.info/api/v1/iot/feed")
PLCAP_DETAIL_URL = os.getenv("PLCAP_DETAIL_URL", "https://alarm.soia.info/api/public/alerts/{id}")
PLCAP_INTERVAL = max(10, int(os.getenv("PLCAP_INTERVAL", "15")))
PLCAP_DETAIL_PAUSE = float(os.getenv("PLCAP_DETAIL_PAUSE", "1"))
PLCAP_MAX_BYTES = int(os.getenv("PLCAP_MAX_BYTES", "500000"))
# Decyzja usera 09.12.2026: zbieramy miesiąc, starsze niż 30 dni kasujemy automatycznie.
PLCAP_RETENTION_DAYS = int(os.getenv("PLCAP_RETENTION_DAYS", "30"))
# Rumunia i Białoruś w mediach (tryb cienia) — WYŁĄCZONE 22.09.2026: RO 4/19 trafień, ~2 h po RO-ALERT;
# BY 12 wpisów bez żadnej wczesnej informacji. Dane zostają w obserwacje.db.
RCB_INTERVAL = int(os.getenv("RCB_INTERVAL", "120"))
# Alert RCB obowiązuje do odwołania, a odwołanie potrafi przyjść po wielu
# godzinach (24/25.09.2026: alert o 22:01, odwołanie dopiero ok. 05:00).
# Przez ten czas mówimy wprost, że alert nie został odwołany — nasze własne
# sygnały dawno wygasły i mapa wygląda spokojnie, co myli. Po tym czasie
# przestajemy: brak odwołania bywa po prostu przeoczeniem po stronie RCB.
RCB_NIEODWOLANY_MAX_MIN = int(os.getenv("RCB_NIEODWOLANY_MAX_MIN", "720"))
# Alert RSO z ważnością (valid_to), który wygasł BEZ odwołania: przez tyle minut po
# końcu ważności panel mówi „Alert RCB z 09:30 wygasł o 10:59 (bez odwołania)” zamiast
# po cichu zniknąć (18.10.2026: podkarpackie, alert 09:28, ważny do 10:59; decyzja
# usera 21.10.2026). Informacja, zero punktów.
RCB_WYGASL_POKAZ_MIN = int(os.getenv("RCB_WYGASL_POKAZ_MIN", "60"))
RCB_URL = "https://www.gov.pl/web/rcb"
# RSO (Regionalny System Ostrzegania) przez TVP — realne alerty RCB/SPO (SMS-owe
# broadcasty), których scraping gov.pl nie łapie. Publiczne JSON bez tokenu.
RSO_URL = os.getenv("RSO_URL",
                    "https://komunikaty.tvp.pl/komunikatyxml/wszystkie/wszystkie/1?_format=json")
RSO_INTERVAL = int(os.getenv("RSO_INTERVAL", "60"))   # alerty są czasokrytyczne
# Migawki mapy do historii 12 h (main.snapshot_loop). 120 s dawało widoczne skoki.
SNAPSHOT_INTERVAL_S = int(os.getenv("SNAPSHOT_INTERVAL_S", "60"))

# ── Fuzja ─────────────────────────────────────────────────────────────────────
# Okno sumowania: 60 min, ale z wygaszaniem — sygnał zachowuje pełną wagę przez
# pierwsze FUSION_FULL_MIN minut, potem liniowo traci ją do zera. Dzięki temu
# system ma dłuższą pamięć (seria zdarzeń w ciągu godziny się sumuje), a stare
# pojedyncze zdarzenie samo nie utrzymuje alarmu.
FUSION_WINDOW_MIN = 60
FUSION_FULL_MIN = 30
# Obiekt NEPTUN, który zniknął z feedu (11.10.2026): pełna waga jeszcze przez
# NEPTUN_LOST_FULL_MIN od zniknięcia, potem liniowo do zera w NEPTUN_LOST_FADE_MIN —
# zamiast trzymać punkty do 60 min. Archiwum 13.09–11.10: obiekt wraca po przerwie
# >15 min w 3,3% przypadków, po >30 min nigdy. WYJĄTEK: zgubiony bliżej granicy
# niż NEPTUN_LOST_EXEMPT_KM — NEPTUN gubi obiekty wlatujące nad Polskę (28.09 0,2 km,
# 08.10 12,5 km przed alertem RCB), więc „zniknął” nie znaczy tam „odleciał”.
# Replay od 13.09: te same powiadomienia i to samo wyprzedzenie RCB co wcześniej.
NEPTUN_LOST_FULL_MIN = 15
NEPTUN_LOST_FADE_MIN = 15
NEPTUN_LOST_EXEMPT_KM = 50.0
# --- Alert RCB ma od 17.09.2026 trzy poziomy treści (potwierdzone na gov.pl/rcb
# i w Sejmie). Do 23.09 każdy ważył tyle samo (2,0), więc alert „sytuacja jest
# monitorowana" — czyli najniższy z trzech — wchodził w skład wszystkich siedmiu
# czerwonych alarmów w historii. Poziom rozpoznajemy po treści, nie po liczbie
# „UWAGA!": siedem alertów NAJNIŻSZEGO poziomu miało w bazie potrójne „UWAGA!".
RCB_LEVEL_MARKERS = {
    3: ("znajdź bezpieczne miejsce", "zagrożenie atakiem z powietrza"),
    2: ("zmasowany",),
}
RCB_LEVEL_POINTS = {1: 1.5, 2: 3.0, 3: 4.5}

# --- Klucz czerwonego alarmu (decyzja usera 23.09.2026) ---
# Sama suma punktów nie wystarcza: RCB 2,0 + obwody UA 1,0 + media 1,0 + strefa 1,0
# dawało 5,0 pkt i "WYSOKI PRIORYTET" przy pustej mapie. Czerwony wymaga teraz
# ALBO alertu RCB poziomu 3 (państwo mówi „znajdź bezpieczne miejsce"), ALBO
# realnego obiektu uderzeniowego kursem na Polskę: dolot ≤ 15 min albo ≤ 50 km.
# 50 km to bezpiecznik na wypadek drona odrzutowego (Geran-3/4), którego NEPTUN
# nie opisał jako odrzutowy — przy 450 km/h to niecałe 7 minut.
# Gdy RCB obniży stopień (np. po „znajdź bezpieczne miejsce" przychodzi „sytuacja jest
# monitorowana"), mocniejszy alert NIE jest odwołany — ale ma zgasnąć szybko, a nie
# trzymać pełnej wagi przez całe okno fuzji (decyzja usera 23.09.2026).
RCB_DOWNGRADE_FADE_MIN = 10.0

RED_GATE_ETA_MIN = 15.0
RED_GATE_KM = 50.0
# Fala obiektów: kilka niezależnych obiektów blisko naraz to przesłanka sama w sobie,
# niezależna od tego, jak słaby jest każdy z osobna. 23.09.2026 żółty zapalił się 8 min
# przed Alertem RCB tylko dzięki dwóm dronom ROZPOZNAWCZYM (2 × 0,08 pkt) — po obniżeniu
# ich wagi do 0,15 to wyprzedzenie by przepadło. Fala nie sprawdza kursu i przestała być
# rzadka: po przejściu na liczenie w 250 km zdarza się przy większości nalotów na Wołyń.
NEPTUN_WAVE_MIN = 3                # ile różnych obiektów naraz
NEPTUN_WAVE_KM = 150.0             # liczone tylko bliżej niż tyle od granicy
NEPTUN_WAVE_WINDOW_MIN = 15
NEPTUN_WAVE_POINTS = 0.5

RED_GATE_MAX_AGE_MIN = 25          # meldunek starszy niż 25 min nie otwiera czerwonego
# Pozycja tylko „rejonowa” (środek obwodu) z dużą niepewnością nie otwiera czerwonego —
# punkty daje dalej. 15.10.2026 lubelskie dostało czerwony od „2× dron, około 50 km”
# z pozycją w środku obwodu wołyńskiego, ±70 km, bez kursu, sprzed 14 minut; resztę
# dopchnął Alert RCB poziomu 1. W historii od 15.09 każdy prawdziwy czerwony otworzył
# obiekt z niepewnością 4–25 km, a ten próg zmienia wyłącznie 15.10 (decyzja usera).
RED_GATE_AREA_MAX_UNC_KM = 30.0
RED_GATE_TYPES = ("ballistic", "mig31k", "cruise", "missile", "kab", "shahed", "uav")
# Dron z NIEZNANYM kursem (wariant B', decyzja usera 1.11.2026). 1.11 o 9:03 czerwony dla
# dwóch województw otworzył jeden dron 36 km od granicy: wiarygodność średnia, 1 meldunek,
# bez kursu, bez RCB. Klucz daje dopiero wysoka wiarygodność i co najmniej 2 zgłoszenia
# albo pozycja do 30 km. Przeliczenie 2.08-1.11: znika 12 z 57 czerwonych (zostaje żółty,
# RCB najwyżej 1. stopnia), 2 opóźnione. Efektywnie tylko 19 dni danych i żaden alert
# 3. stopnia w tym czasie. Rakiet to nie dotyczy: 1 meldunek bywa tam wszystkim, co jest.
# Od 18.12.2026 ta sama reguła obejmuje kurs DOMNIEMANY (decyzja usera po czerwonym
# 18.12 10:53). Przeliczenie 15.09–18.12 (45 czerwonych z kluczem wg dzisiejszych reguł):
# znikają 2 (10.10 00:25 i 18.12 10:53 PL — po 1 meldunku, średnia wiarygodność, ruch od
# Polski, nic bliżej niż 60 km), żaden nie jest opóźniony; 28.09 (2,5 km) zostaje.
RED_GATE_BEZ_KURSU_TYPES = ("uav", "shahed")
RED_GATE_BEZ_KURSU_KM = 30.0
# Rakieta bez kursu (decyzja usera 28.12.2026): bez wysokiej wiarygodności i z najwyżej tyloma zgłoszeniami
# dalej niż RED_GATE_BEZ_KURSU_KM nie otwiera czerwonego. Średnia wiarygodność w NEPTUN-ie idzie z pozycją
# rejonową, także przy 4–6+ zgłoszeniach (18 meldunków o rakietach od 2.08) — tych reguła nie rusza.
# Przeliczenie 2.08–28.12: znika czerwony 05.12 03:54 lubelskie (rakieta 149 km, 1 zgłoszenie, bez RCB);
# 03.11 01:18 (3 zgłoszenia) i trzy pewne rakiety z 20.11 zostają.
RED_GATE_RAKIETA_SLABA_MAX_ZGLOSZEN = 2
# Wyjątek od V3 (decyzja usera 26.12.2026): punkt „na cel” (kurs domniemany, pozycja rejonowa) tuż przy
# granicy daje klucz — 26.12 dron ok. 10 km od granicy powiatu tomaszowskiego (dolot ~1 min) nie zapalał
# czerwonego przy 9 pkt, a dron spod Hrubieszowa leciał ok. 480 km/h (2,5 min od wlotu do upadku).
# Wdrożona sama odległość. Wariant z czasem dolotu ≤ 5 min (liczonym z kursu domniemanego) tylko w trybie
# cienia (stealth „czerwony_v3_eta”): przeliczenie 19.10–26.12 dało 11 dodatkowych czerwonych zamiast 3.
RED_GATE_V3_BLISKO_KM = 15.0
RED_GATE_V3_BLISKO_ETA_MIN = 5.0
RED_GATE_BEZ_KURSU_MIN_ZGLOSZEN = 2
# Rakieta (decyzja usera 20.11.2026, „pierwsza linia”). 15 min dolotu przy 800 km/h to
# ~230 km, więc rakieta bez kursu nad zachodnią Ukrainą otwierała czerwony także w głębi
# kraju: 20.11 05:54 małopolskie i świętokrzyskie od rakiet ~190 km, bez alertu RCB.
# Poza Polską i bez kursu na województwo klucz dostają tylko województwa pierwszej linii:
# odległość do województwa ≤ odległość do granicy PL + margines. Nad Polską albo z kursem
# na województwo — pełne 15 min jak dotąd. Przeliczenie 2.08–20.11 (56 czerwonych):
# znikają tylko te 2 (zostaje żółty), żaden inny nie znika ani się nie spóźnia;
# margines 40 / 60 / 80 km daje to samo, 40 skraca jeden epizod. 50 km odrzucone
# przez usera (przy 800 km/h to 4 min).
RED_GATE_RAKIETY_TYPES = ("ballistic", "mig31k", "cruise", "missile", "kab")
RED_GATE_RAKIETY_MARGINES_KM = 60.0
# Punkty katalogowe miejscowości (decyzja usera 24.11.2026). NEPTUN podaje czasem jako
# pozycję „potwierdzoną” środek miejscowości ze swojego katalogu: te same współrzędne
# co do metra u wielu różnych dronów. To nie pomiar, tylko „gdzieś w okolicy X”.
# Kowel (51.21548, 24.70077) leży 54,7 km od granicy, czyli równo na 15 min dolotu:
# od 2.08 do 20.11 otworzył 25 z 56 czerwonych, a 24.11 jeszcze dwa w pow. hrubieszowskim.
# RCB wysyłało w tym czasie najwyżej 1. stopień. Dron w takim punkcie DALEJ niż 50 km
# od regionu (województwa albo powiatu) nie otwiera czerwonego; punkty liczy jak dotąd.
# Bliżej (Rawa Ruska 4,7 km, Luboml 14,3 km) wszystko po staremu. Tylko drony:
# rakieta „we Lwowie” 57 km 20.11 to było prawdziwe zagrożenie. Lista ręczna — nowe
# punkty dopisujemy po sprawdzeniu w danych (scripts/punkty_katalogowe.py, przegląd
# tygodniowy). Lwów dla zwykłego drona daje 16 min, ale dron odrzutowy otwiera klucz
# do ~100 km, więc to samo złudzenie działałoby i tam.
RED_GATE_KATALOG_TYPES = ("uav", "shahed")
RED_GATE_KATALOG_KM = 50.0
RED_GATE_KATALOG_TOL_KM = 0.3
RED_GATE_PUNKTY_KATALOGOWE = (
    {"name": "Kowel", "lat": 51.21548, "lon": 24.70077},
    {"name": "Lwów", "lat": 49.8397, "lon": 24.0297},
    {"name": "Dublany", "lat": 49.90411, "lon": 24.08637},
    {"name": "Gródek", "lat": 49.78476, "lon": 23.6481},
    {"name": "Drohobycz", "lat": 49.35196, "lon": 23.51121},
    # 11.12.2026 03:30: „герань-5 НА Стару Вижівку повз Камінь-Каширський” (dron ok. 90 km
    # od granicy) — dane postawiły go w Starej Wyżiwce jako pozycję „potwierdzoną”, 50,9 km,
    # „14 min” → czerwony lubelskiego i 3 powiatów. Ten sam punkt w 4 tropach w 30 dni.
    {"name": "Stara Wyżiwka", "lat": 51.43661, "lon": 24.43958},
)
# Homonimy (10.12.2026, dron nad Wołyniem): punkt podpisany nazwą ważnego miasta, który leży
# dalej niż NEPTUN_HOMONIM_KM od tego miasta, nie punktuje — patrz neptun.homonim_miasta.
# Lista ręczna: miasta obwodowe i rejonowe zachodniej Ukrainy, których nazwy mają wsie
# bliżej Polski. Wyłącznik: STRAZNIK_HOMONIMY=0.
NEPTUN_HOMONIMY_WLACZONE = os.getenv("STRAZNIK_HOMONIMY", "1").strip() != "0"
# 75 km, nie 25: przeliczenie 10.11–10.12 przy 25 km łapało też okolice miast (Drohobycz
# 30–43 km, Iwano-Frankiwsk 37 km, Żółkiew 25 km — 17 i 20.11, prawdziwe ataki). Prawdziwe
# homonimy leżały 105 km (Радехів 20.11) i 176 km (Рівне 10.12) od miasta.
NEPTUN_HOMONIM_KM = 75.0
NEPTUN_MIASTA_HOMONIMY = {
    "Рівне": (50.6199, 26.2516), "Луцьк": (50.7472, 25.3254), "Ковель": (51.2155, 24.7008),
    "Львів": (49.8397, 24.0297), "Радехів": (50.2797, 24.6353), "Броди": (50.0864, 25.1500),
    "Володимир": (50.8476, 24.3226), "Нововолинськ": (50.7253, 24.1638),
    "Шептицький": (50.3870, 24.2306), "Червоноград": (50.3870, 24.2306),
    "Стрий": (49.2622, 23.8561), "Дрогобич": (49.3520, 23.5112), "Самбір": (49.5183, 23.1975),
    "Тернопіль": (49.5535, 25.5948), "Івано-Франківськ": (48.9226, 24.7111),
    "Ужгород": (48.6208, 22.2879), "Мукачево": (48.4394, 22.7178), "Сарни": (51.3373, 26.6019),
    "Вараш": (51.3509, 25.8474), "Дубно": (50.4167, 25.7333), "Кременець": (50.1036, 25.7253),
    "Золочів": (49.8073, 24.9031), "Жовква": (50.0573, 23.9719), "Яворів": (49.9387, 23.3825),
    "Камінь-Каширський": (51.6235, 24.9625), "Ківерці": (50.8333, 25.4667),
    "Маневичі": (51.2945, 25.5365), "Любомль": (51.2266, 24.0360), "Шацьк": (51.4900, 23.9300),
}
# Ponowienie czerwonego przy realnym zbliżeniu (decyzja usera 2.11.2026): ponowienie.py.
# Wyłącznik bez wydania: STRAZNIK_PONOWIENIE=0 i restart.
RED_PONOWIENIE_WLACZONE = os.getenv("STRAZNIK_PONOWIENIE", "1").strip() != "0"
RED_PONOWIENIE_KM = 30.0            # tylko dokładna pozycja przy samej granicy
RED_PONOWIENIE_BLIZEJ_KM = 10.0     # albo tyle bliżej niż najbliższy punkt dotąd
RED_PONOWIENIE_NOWY_PUNKT_KM = 5.0  # bliżej tego to ten sam punkt pod nowym numerem toru
RED_PONOWIENIE_MIN_ZGLOSZEN = 2     # i wysoka wiarygodność: pojedynczy meldunek nie budzi drugi raz
RED_PONOWIENIE_ODSTEP_MIN = 15      # syrena i tak gra tyle, co w tym czasie przyszło, ktoś usłyszał
RED_PONOWIENIE_LIMIT = 2            # bezpiecznik: w historii nie było 3 alarmów w sesji
RED_PONOWIENIE_RCB_STOPIEN = 2      # taki alert RCB idzie zawsze, poza odstępem i limitem
# ...chyba że przyszedł spóźniony (decyzja usera 05.12.2026): 04.12 alert z SMS-a o 21:11
# odczytaliśmy z gov.pl o 21:26 i ponowiliśmy czerwony w 9 miejscach, gdy ludzie mieli już
# syreny i odwołania. Alert starszy niż tyle minut od wysyłki nie ponawia czerwonego.
RED_PONOWIENIE_RCB_SPOZNIONY_MIN = 5.0

THRESHOLD_ELEVATED = 2.0           # "PODWYŻSZONA UWAGA"
THRESHOLD_HIGH = 4.0               # "WYSOKI PRIORYTET"
NOTIFY_COOLDOWN_MIN = 10           # min. odstęp między powiadomieniami tego samego poziomu/woj.

POINTS = {
    "neptun_high": 3.0,
    "neptun_medlow": 1.5,
    # E10 (audyt 11.09.2026, decyzja 13.09): w 41 dniach 27 skoków ruchu i same
    # rutynowe loty — informacja na mapie i w dzienniku, bez punktów. Północ nadal
    # domyka próg parą strefa + media / incydent bałtycki / fala QRA.
    "adsb_spike": 0.0,
    "pansa_zone": 0.5,
    # Północ (patrz NORTH_VOIVODESHIPS): ta sama strefa waży dwa razy tyle, bo
    # nie ma tam warstwy wyprzedzającej z NEPTUN-a. Nadal NIE domyka alarmu sama
    # (próg żółty 2,0) — musi spotkać się z drugim, niezależnym źródłem.
    "pansa_zone_north": 1.0,
    # Media czytamy dziś tylko z tytułu i zajawki, a z nagłówka nie da się
    # odróżnić nowego zdarzenia od relacji z poranka. 13.09.2026 artykuły
    # o porannych syrenach dawały 1,5 pkt godzinami później i razem z alarmami
    # obwodów UA domknęły fałszywy żółty dla lubelskiego (godz. 10.01). Dlatego
    # media są tylko potwierdzeniem (pół punktu albo punkt, limit klasy jeden
    # punkt). Na historii od 2 sierpnia żaden alert RCB ani RSO nie traci
    # powiadomienia.
    "media_keywords": 0.5,     # OBIEKT+ZDARZENIE: sygnał pomocniczy
    "media_critical": 1.0,     # jednoznaczna relacja operacyjna
    # fala QRA: kilka redakcji o poderwaniu lotnictwa (E3). 0 pkt od 22.09.2026 (decyzja
    # usera): 0 z 3 fal przed Alertem RCB (spóźnienie 10–81 min), a fale opisują sam
    # alert. Zostaje w panelu jako informacja i w dzienniku obserwacji.
    "media_qra_wave": 0.0,
    "rcb_alert": 2.0,          # RCB (oficjalny) nadal może alarmować sam
    "ua_alert_border": 1.0,    # oficjalny alarm powietrzny w przygranicznym obwodzie UA
    # Incydent powietrzny wg mediów LT/LV/EE. Było 1,0; decyzja usera 15.09.2026: media
    # sąsiadów 0,2–0,5 pkt, bo po alarmie w Wilnie komentarze dawały 1,0 pkt przez cały
    # dzień. Kilka dni obserwacji (stealth „baltic_media_decision”), potem korekta wag.
    "baltic_context": 0.5,
    # Ogłoszony alarm powietrzny na Litwie, Łotwie albo w Estonii (np. Wilno
    # 13.09.2026). Zdarzenie jest daleko, więc to ślad w panelu i dziesiąte części
    # punktu — mnożone jeszcze przez BALTIC_ALERT_COUNTRY_WEIGHTS i wagę celu.
    "baltic_alert": 0.3,
    "neighbour_zone": 0.3,     # zamknięcie przestrzeni u sąsiada (RO/EE/LT/LV) —
                               # sygnał POŚREDNI, niski: media 1,0 + sąsiad 0,3 = 1,3
                               # < próg 2,0, więc sam nie domyka alarmu ("bez flaszu")
}

# Maksymalny wkład punktowy JEDNEJ klasy źródła do sumy województwa w oknie.
# Wiele artykułów o tym samym zdarzeniu ≠ kilka niezależnych potwierdzeń —
# fuzja ma mierzyć NIEZALEŻNE klasy wskaźników. Neptun bez limitu (każdy track
# to osobny fizyczny obiekt). Wszystkie sygnały i tak są widoczne w UI.
# Neptun ma limit wyższy niż pozostałe źródła, bo każdy track to osobny fizyczny
# obiekt — ale nie nieograniczony: przy kilkudziesięciu obiektach suma i tak dawno
# przekroczyła próg alarmu, a trzycyfrowa punktacja tylko psułaby czytelność skali.
SOURCE_CAPS = {"media": 1.0, "rcb": 4.5,   # 4,5 = alert RCB poziomu 3 („znajdź bezpieczne miejsce”, 23.09.2026)
                "adsb": 1.0, "pansa": 1.0, "neptun": 8.0,
               "neighbours": 0.6,   # sąsiedzi: nawet kilka zamknięć = drobny wkład
               # Alarmy obwodowe UA to JEDNA informacja („na zachodniej Ukrainie
               # trwa alarm"), nie kilka niezależnych potwierdzeń — inaczej Wołyń
               # + Lwów + Równe dawały 3,0 pkt i żółty bez żadnego obiektu.
               # 18.11.2026 (decyzja usera): 1,0 → 0,5. Przy milczącym RCB (od 10.11)
               # sam alarm na Wołyniu + dron 80–150 km + fala dawały co noc żółty dla
               # całego lubelskiego. Odtworzenie 7–18.11 prawdziwą fuzją dało 27 → 21
               # powiadomień, wszystkie czerwone z nalotu 17.11 i żółty przy Alercie
               # RCB z 9.11 bez zmian. Przy 0 ten żółty by zniknął (RSO 1,5 < 2,0).
               "ua_alert": 0.5,
               # Zapas obiektów w awarii NEPTUN-a: najwyżej próg żółtego (app/zapas_punkty.py)
               "zapas": 2.0}

# ── Propagacja na resztę kraju ────────────────────────────────────────────────
# Zdarzenie na wschodzie dotyczy też regionów dalej na zachód (obiekt leci
# dalej, alarmy się rozszerzają). Do podstawy propagacji nie wchodzą regionalne
# Alerty RCB/RSO: urząd już wskazał ich obszar, a ten sam komunikat bywa wydany
# osobno dla kilku województw. Pozostały wynik >= progu "uwagi" przelewa ułamek
# punktów na sąsiadów.
SPILLOVER_FACTOR = 0.4
SPILLOVER_MIN_SOURCE_SCORE = 2.0
# Propagacja jest kaskadowa: każdy kolejny krąg sąsiedztwa dostaje SPILLOVER_FACTOR
# tego, co krąg poprzedni (0.4, 0.16, 0.064…), licząc po najkrótszej drodze od
# źródła. Dzięki temu zdarzenie na ścianie wschodniej daje wyraźny sygnał w
# centrum i słabszy — ale niezerowy — na zachodzie, zamiast urywać się na
# bezpośrednich sąsiadach. Wkłady poniżej progu odcinamy, żeby nie zaśmiecać
# panelu ułamkami bez znaczenia i żeby kaskada miała skończony zasięg.
SPILLOVER_MIN_CONTRIBUTION = 0.1
SPILLOVER_MAX_DEPTH = 5

# ── Kiedy BUDZIMY TELEFON (fusion.alert_level) ───────────────────────────────
# Kolor mapy liczy się z wyniku łącznego (własne + przeniesienie). Powiadomienie
# wymaga punktów własnych i przeniesienie może domknąć najwyżej jeden stopień
# ponad nie. Reguły sprawdzone 13.09.2026 na całej historii od 02.08: alerty RCB/RSO
# bez zmian, znikają powtórki i żółte zbudowane z tego samego zdarzenia liczonego
# dwa razy. Opis i przypadki: scripts/test_przeniesienia.py.
ALERT_OWN_MIN = 1.0              # min. punktów własnych, by przeniesienie mogło alarmować
# Powrót na ten sam poziom w ciągu tylu minut od powiadomienia tylko zmienia mapę,
# chyba że przyszedł NOWY alert RCB/RSO. Bez marginesu przy zejściu: poziom zawsze
# odpowiada bieżącym punktom. Margines 0,5 (13.09.2026 rano) trzymał lubelskie na
# żółtym przy 1,7 pkt, a wyjątek dla nowego obiektu NEPTUN przepuszczał powtórki
# co kilka minut w trakcie ataku. Na historii od 02.08: 36 powiadomień zamiast 37,
# każdy alert RCB/RSO nadal z powiadomieniem.
ALERT_REPEAT_QUIET_MIN = 60
# Podtrzymanie poziomu (mapa i powiadomienia) po ostatnim przekroczeniu progu —
# koniec migotania żółty/czerwony przy wyniku wahającym się wokół progu (16.09.2026).
# Czasowe, nie punktowe: po tylu minutach poziom znów odpowiada punktom. Odwołanie
# RCB/RSO zdejmuje je od razu (fusion.hold_level).
LEVEL_HOLD_MIN = 10

VOIV_NEIGHBORS = {
    "dolnośląskie": ["lubuskie", "wielkopolskie", "opolskie"],
    "kujawsko-pomorskie": ["pomorskie", "warmińsko-mazurskie", "mazowieckie", "łódzkie",
                           "wielkopolskie"],
    "lubelskie": ["podkarpackie", "świętokrzyskie", "mazowieckie", "podlaskie"],
    "lubuskie": ["zachodniopomorskie", "wielkopolskie", "dolnośląskie"],
    "łódzkie": ["mazowieckie", "kujawsko-pomorskie", "wielkopolskie", "opolskie",
                "śląskie", "świętokrzyskie"],
    "małopolskie": ["śląskie", "świętokrzyskie", "podkarpackie"],
    "mazowieckie": ["warmińsko-mazurskie", "podlaskie", "lubelskie", "świętokrzyskie",
                    "łódzkie", "kujawsko-pomorskie"],
    "opolskie": ["dolnośląskie", "wielkopolskie", "łódzkie", "śląskie"],
    "podkarpackie": ["małopolskie", "świętokrzyskie", "lubelskie"],
    "podlaskie": ["warmińsko-mazurskie", "mazowieckie", "lubelskie"],
    "pomorskie": ["zachodniopomorskie", "wielkopolskie", "kujawsko-pomorskie",
                  "warmińsko-mazurskie"],
    "śląskie": ["opolskie", "łódzkie", "świętokrzyskie", "małopolskie"],
    "świętokrzyskie": ["łódzkie", "mazowieckie", "lubelskie", "podkarpackie",
                       "małopolskie", "śląskie"],
    "warmińsko-mazurskie": ["pomorskie", "kujawsko-pomorskie", "mazowieckie", "podlaskie"],
    "wielkopolskie": ["zachodniopomorskie", "pomorskie", "kujawsko-pomorskie", "łódzkie",
                      "opolskie", "dolnośląskie", "lubuskie"],
    "zachodniopomorskie": ["pomorskie", "wielkopolskie", "lubuskie"],
}

# ── Powiadomienia ─────────────────────────────────────────────────────────────
# E4 (audyt 11.09.2026): 7 wysyłek z testów poszło na prawdziwe tematy województw.
# Na prawdziwe tematy (voiv_*) wysyła WYŁĄCZNIE serwer z STRAZNIK_ENV=production;
# każdy inny (kopia na PC, serwer testowy) dostaje przedrostek test_. Brak tej
# zmiennej na VPS zgłasza /api/health/critical, więc nie przejdzie niezauważony.
STRAZNIK_ENV = os.getenv("STRAZNIK_ENV", "development").strip().lower()
PRODUCTION = STRAZNIK_ENV == "production"
TEST_TOPIC_PREFIX = "test_"
# D1: adres „sygnału życia” (np. Healthchecks.io). Serwer pinguje go co minutę
# tylko wtedy, gdy krytyczne źródła naprawdę działają. Sekret — tylko w .env.
HEALTHCHECK_PING_URL = os.getenv("HEALTHCHECK_PING_URL", "").strip()
NTFY_ENABLED = os.getenv("NTFY_ENABLED", "true").lower() == "true"
NTFY_SERVER = os.getenv("NTFY_SERVER", "https://ntfy.sh")
NTFY_TOPIC = os.getenv("NTFY_TOPIC", "")                 # ustaw własny, trudny do zgadnięcia
TELEGRAM_ENABLED = os.getenv("TELEGRAM_ENABLED", "false").lower() == "true"
TELEGRAM_BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "")
TELEGRAM_CHAT_ID = os.getenv("TELEGRAM_CHAT_ID", "")
WEBPUSH_ENABLED = os.getenv("WEBPUSH_ENABLED", "true").lower() == "true"
# Górny limit subskrypcji Web Push (16.09.2026: ~200 prawdziwych) — ochrona przed zalewem.
PUSH_SUBS_MAX = int(os.getenv("PUSH_SUBS_MAX", "20000"))
VAPID_CONTACT = os.getenv("VAPID_CONTACT", "mailto:noweartykuly@gmail.com")

# ── FCM (push do aplikacji Android; tematy per województwo) ────────────────────
# Serwer liczy fuzję raz i przy wzroście poziomu wysyła wiadomość na temat
# voiv_<slug województwa>. Aplikacja subskrybuje temat swojego regionu i dostaje
# push nawet przy zamkniętej aplikacji / w trybie Doze — bez usługi
# pierwszoplanowej, którą producenci ubijają. Klucz konta serwisowego (sekret)
# trzymamy poza repo, domyślnie w backend/data/ (jest w .gitignore).
FCM_ENABLED = os.getenv("FCM_ENABLED", "true").lower() == "true"
FCM_CREDENTIALS_PATH = os.getenv("FCM_CREDENTIALS_PATH",
                                 str(DATA_DIR / "fcm-service-account.json"))

# Endpoint /api/test-signal wstrzykuje sygnały do fuzji i wyzwala powiadomienia
# (w tym push do WSZYSTKICH subskrybentów tematu) — publiczny byłby wektorem
# nadużyć. Domyślnie WYŁĄCZONY; do testów ustaw TEST_SIGNAL_ENABLED=true w .env.
TEST_SIGNAL_ENABLED = os.getenv("TEST_SIGNAL_ENABLED", "false").lower() == "true"

# Produkcyjna obserwacja kandydatów 1,5 oraz progresji 2,5 / 3,0 / 3,5. Ten tryb nie ma
# żadnego połączenia z kanałami powiadomień: zapisuje wyłącznie próbki i decyzje
# do SQLite/logów, żeby przed osobną zgodą ocenić reguły na prawdziwych danych.
ESCALATION_SHADOW_ENABLED = os.getenv("ESCALATION_SHADOW_ENABLED", "false").lower() == "true"

# Zakończone pomiary trybu cienia (decyzja usera 16.10.2026, po analizie danych
# z 13.09–16.10). Kod zostaje — przełącznik przywraca pomiar bez wdrażania kodu.
#   samoloty wsparcia: przed alertem RCB 3,7 maszyny / 90 min, tło 3,5 — brak związku;
#   artykuły o poderwaniu i fala QRA: fala 0 pkt od 22.09, 5 fal w miesiącu;
#   wloty na Białoruś: w 3 h przed alertem 26/27, w tle 222/238 — nic nie wyróżnia;
#   odnowienie / zawrócenie tropu NEPTUN: 11 i 2 przypadki po 0,1–1 pkt;
#   odwołania wojewódzkie: 8 razy ten sam wzór, fuzja go już obsługuje.
SHADOW_AIR_SUPPORT = False
SHADOW_QRA = False
SHADOW_BY_ENTRY = False
SHADOW_NEPTUN_RENEW = False
SHADOW_NEPTUN_TURNAWAY = False
SHADOW_ODWOLANIE_WOJ = False
# ETA z jednego zgłoszenia rakiety (decyzja usera 14.11.2026): przez dwa miesiące jeden
# wpis — 03.11 01:17 UTC, rakieta 57 km od lubelskiego, w tej samej sekundzie województwo
# dostało czerwony 4,1 z innych składników, a Alert RCB przyszedł o 05:02. Nic nie wnosi.
SHADOW_ETA_SINGLE = False

# Audyt referencyjny oficjalnych alertów RCB/RSO. Zachowuje 30 minut danych
# sprzed pierwszego wykrycia, ale nie zmienia punktacji ani powiadomień.
RCB_REFERENCE_AUDIT_ENABLED = os.getenv("RCB_REFERENCE_AUDIT_ENABLED", "true").lower() == "true"

# Nazwy tematów FCM muszą być ASCII ([a-zA-Z0-9-_.~%]), a województwa mają polskie
# znaki — mapujemy je na ASCII. Ten sam slug liczy natywna strona aplikacji
# (BackgroundPlugin.voivTopic), więc obie strony muszą się zgadzać.
_PL_ASCII = str.maketrans("ąćęłńóśźż", "acelnoszz")
def voiv_topic(voiv: str) -> str:
    return "voiv_" + voiv.translate(_PL_ASCII)


# ── Alarmy powiatowe (etap 2, decyzje usera 18.11.2026) — app/powiaty.py ─────────
# Serwer liczy poziom każdego z 380 powiatów (PRG GUGiK) tą samą fuzją co województwa
# i prowadzi dziennik przejść (alert_log_pow). Tor województw (voiv_*, Web Push, stare
# wersje aplikacji) zostaje bez zmian. Wysyłka na tematy powiatów jest DOMYŚLNIE
# WYŁĄCZONA: bez STRAZNIK_POWIATY_WYSYLKA=1 decyzja trafia tylko do dziennika
# („dziennik”) i nic nie wychodzi do ludzi. STRAZNIK_POWIATY=0 wyłącza samo liczenie.
POWIATY_LICZENIE = os.getenv("STRAZNIK_POWIATY", "1").strip() != "0"
POWIATY_WYSYLKA = os.getenv("STRAZNIK_POWIATY_WYSYLKA", "0").strip() == "1"
# Etap 3 (aplikacje, 19.11.2026). Aplikacja od tej wersji zna oba tory, a słucha tego,
# który wskaże serwer polem `tematy` w /api/state (tematy_aplikacji()): „woj” — tematy
# voiv_* jak dotąd, „pow” — tematy pow_<TERYT> powiatów zapisanych miejsc. Przełącza się
# najpierw zapisem do nowych tematów, a wypisuje ze starych dopiero po potwierdzeniu.
# „pow” idzie RAZEM z włączoną wysyłką powiatów — nie da się ustawić jednego bez drugiego.
#
# STRAZNIK_POWIATY_MOST=1 — wyłącznik awaryjny po przejściu: wraca na punktację
# województw. `tematy` = „woj” (otwarte aplikacje przepisują się z powrotem), wysyłka
# powiatowej punktacji milknie, a każdy alarm województwa idzie DODATKOWO na tematy
# wszystkich jego powiatów (notify.send_fcm_most) — telefon, który jeszcze nie zdążył
# wrócić na voiv_* (zamknięta aplikacja, iPhone), nie zostaje bez alarmów.
POWIATY_MOST = os.getenv("STRAZNIK_POWIATY_MOST", "0").strip() == "1"


def powiaty_wysylka_wlaczona() -> bool:
    """Czy alarmy z PUNKTACJI powiatów idą do ludzi (most je zastępuje)."""
    return POWIATY_WYSYLKA and not POWIATY_MOST


def tematy_aplikacji() -> str:
    """Tor tematów FCM dla aplikacji (pole `tematy` w /api/state): „pow” albo „woj”."""
    return "pow" if powiaty_wysylka_wlaczona() else "woj"
# Kalibracja 18.11.2026 (23.10–18.11, 380 powiatów co 5 min): próg 2,5 dał żółty przed
# każdym z 7 realnych zbliżeń (obiekt < 30 km od powiatu), Lublin 5 żółtych zamiast 37
# w 26 dni. Czerwony jak w województwach: 4,0 i klucz (fusion.red_key).
POWIATY_PROG_ZOLTY = 2.5
# Powiaty przy granicy (gleb ≤ 40 km od UA/BY/RU) — żółty od 2,0 jak województwa (decyzja usera
# 26.12.2026): o 19:12 lubelskie było żółte z 2,0 pkt, a hrubieszowski z tymi samymi punktami dopiero
# o 19:17, gdy dron był 22 km od powiatu. Przeliczenie migawek 26.11–26.12: 29 wcześniejszych żółtych
# przy prawdziwych zbliżeniach (mediana +2, max +19 min), 155 nowych epizodów bez zbliżenia, Lublin bez zmian.
POWIATY_PROG_ZOLTY_GRANICA = 2.0
POWIATY_GRANICA_KM = 40.0
POWIATY_PROG_CZERWONY = 4.0
# Sygnały bez własnej geometrii (media, ADS-B, PAŻP, sąsiedzi…) przechodzą z województwa
# na jego powiaty z mnożnikiem głębokości: km od granicy UA/BY/RU → mnożnik.
POWIATY_DEPTH_CURVE = ((0, 1.0), (40, 0.8), (80, 0.6), (130, 0.4), (200, 0.25), (300, 0.15))
# Lista powiatów z gov.pl dotyczy alertu, gdy pojawiła się najwcześniej tyle minut przed nim.
POWIATY_GOV_PRZED_MIN = 10
# Alert odczytany z samego artykułu gov.pl ma godzinę odczytu, nie wysłania — lista z bloku bywa starsza (26.12.2026).
POWIATY_GOV_ARTYKUL_MIN = 60
# Przeliczenie po nowym sygnale nie częściej niż co tyle sekund (przy nalocie NEPTUN
# melduje co kilka sekund), a bez sygnałów i tak co POWIATY_CO_S — wynik gaśnie z wiekiem.
POWIATY_ODSTEP_S = 5
POWIATY_CO_S = 30
POWIATY_TOPIC_PREFIX = "pow_"


def pow_topic(terc: str) -> str:
    """Temat FCM powiatu: pow_<TERYT 4 cyfry>, np. pow_0663 (Lublin)."""
    return POWIATY_TOPIC_PREFIX + terc

# ── Województwa ───────────────────────────────────────────────────────────────
VOIVODESHIPS = [
    "lubelskie", "podkarpackie", "podlaskie", "mazowieckie", "świętokrzyskie",
    "małopolskie", "warmińsko-mazurskie", "łódzkie", "śląskie", "kujawsko-pomorskie",
    "pomorskie", "zachodniopomorskie", "lubuskie", "wielkopolskie", "dolnośląskie",
    "opolskie",
]
PRIORITY_VOIVODESHIPS = ["lubelskie", "podkarpackie", "podlaskie", "warmińsko-mazurskie"]

# ── północ: Pomorze, Kaliningrad, Bałtyk ────────────────────────────────────
# Tu nie ma NEPTUN-a (pokrywa Ukrainę), więc jedyne sygnały wyprzedzające to
# strefy PAŻP, media (w tym fala QRA), media bałtyckie i zamknięcia u sąsiadów. Dlatego
# strefa PAŻP punktuje także tutaj, a nie tylko na ścianie wschodniej.
NORTH_VOIVODESHIPS = ["zachodniopomorskie", "pomorskie", "warmińsko-mazurskie",
                      "kujawsko-pomorskie"]

# Obwody UA, w których alarm powietrzny jest sygnałem dla polskich województw,
# wraz z NAJKRÓTSZĄ odległością wielokąta obwodu od wielokąta województwa (km).
#
# Do 1.7.25 była tu płaska lista „obwody graniczące", w której obwód rówieński i
# żytomierski dostawały tyle samo punktów co wołyński i miały w tytule nieprawdziwe
# „graniczy z woj. lubelskie" — żaden z nich nie ma z Polską wspólnej granicy
# (zgłoszone 12.09.2026). Teraz waga spada z odległością, a tytuł podaje dystans.
#
# Liczby pochodzą z geometrii ADM1 geoBoundaries (gbOpen), policzone
# `py scripts/ua_oblast_rings.py`; zaokrąglone do 5 km, bo granice z dwóch źródeł
# nie leżą idealnie na sobie. Polska graniczy TYLKO z obwodem wołyńskim, lwowskim
# i (krótkim odcinkiem w Bieszczadach) zakarpackim.
UA_ALERT_OBLASTS = {
    "Львівська":         {"lubelskie": 0,   "podkarpackie": 0},
    "Волинська":         {"lubelskie": 0,   "podkarpackie": 55},
    "Закарпатська":      {"lubelskie": 135, "podkarpackie": 0},
    "Івано-Франківська": {"lubelskie": 100, "podkarpackie": 50},
    "Рівненська":        {"lubelskie": 70,  "podkarpackie": 110},
    "Тернопільська":     {"lubelskie": 100, "podkarpackie": 115},
    "Хмельницька":       {"lubelskie": 160, "podkarpackie": 190},
    "Чернівецька":       {"lubelskie": 225, "podkarpackie": 180},
    # Żytomierski nie graniczy z Polską, ale to stamtąd (przez Białoruś) szły
    # drony 10.09.2026 — alarm w tym obwodzie jest wskaźnikiem wyprzedzającym.
    "Житомирська":       {"lubelskie": 220, "podkarpackie": 265},
    "Вінницька":         {"lubelskie": 280, "podkarpackie": 305},
}

# Krzywa odległości (km, mnożnik punktów), interpolowana LINIOWO jak
# NEPTUN_DIST_CURVE. Do 13.09.2026 były półki ((0,1.0),(120,0.6),(220,0.35),
# (320,0.2)): obwód rówieński 70 km i tarnopolski 115 km ważyły tyle samo, a
# żytomierski 220 km — 0,35, czyli ponad jedną trzecią obwodu przygranicznego.
# Pojedynczy daleki alarm dawał więcej niż dron 190 km od granicy. Teraz waga
# spada płynnie i dalekie obwody ważą o połowę mniej; bliskie (50–70 km) prawie
# bez zmian. Sprawdzone na historii od 02.08: te same powiadomienia, żółte przed
# alertem RCB nie tracą wyprzedzenia (12.09 o 3 min, 13.09 bez zmian).
UA_ALERT_CURVE = ((0, 1.0), (50, 0.7), (100, 0.5), (150, 0.3), (220, 0.15), (320, 0.08))

# Czas trwania alarmu obwodu (decyzja 13.09.2026, wariant B2). NEPTUN przy każdej
# zmianie wysyła PEŁNĄ listę aktywnych rejonów z polem `since` (prawdziwy początek
# alarmu), a zaraz po połączeniu — listę bieżącą. Do tej pory liczyliśmy tylko
# początek: 10-minutowy alarm dawał pełne punkty przez 30 min i gasł po 60, a
# 3-godzinny znikał z punktów po godzinie, choć trwał.
#   * pierwsze FUSION_FULL_MIN minut od `since` — pełna waga,
#   * dalej, dopóki alarm trwa — UA_ALERT_LONG_FACTOR,
#   * koniec alarmu (obwód znika z listy na UA_ALERT_END_GRACE_S) — od razu 0.
# Bezpiecznik UA_ALERT_MAX_MIN: epizod bez odnotowanego końca nie liczy się dłużej.
UA_ALERT_LONG_FACTOR = 0.5
UA_ALERT_END_GRACE_S = 180
UA_ALERT_MAX_MIN = 12 * 60


def ua_alert_weight(distance_km: float) -> float:
    """Mnożnik punktów dla alarmu w obwodzie oddalonym o `distance_km`."""
    if distance_km > UA_ALERT_CURVE[-1][0]:
        return 0.0
    for (km_a, w_a), (km_b, w_b) in zip(UA_ALERT_CURVE, UA_ALERT_CURVE[1:]):
        if distance_km <= km_b:
            return w_a + (w_b - w_a) * (max(distance_km, km_a) - km_a) / (km_b - km_a)
    return UA_ALERT_CURVE[-1][1]


# Nazwa obwodu w tytule sygnału po polsku — użytkownik nie ma czytać cyrylicy
# w polskim interfejsie (zgłoszone 12.09.2026).
UA_OBLAST_PL = {
    "Волинська": "wołyńskim",
    "Львівська": "lwowskim",
    "Закарпатська": "zakarpackim",
    "Рівненська": "rówieńskim",
    "Житомирська": "żytomierskim",
    "Тернопільська": "tarnopolskim",
    "Івано-Франківська": "iwanofrankowskim",
    "Хмельницька": "chmielnickim",
    "Чернівецька": "czerniowieckim",
    "Вінницька": "winnickim",
}

# Klasyfikacja RSS (patrz textmatch.py) ma trzy rozłączne wyniki:
#   0 pkt  — ćwiczenia, administracja, publicystyka, historia i następstwa prawne;
#   1,0 pkt — obiekt powietrzny + zdarzenie, wymagające innej klasy źródła;
#   1,5 pkt — jednoznaczna bieżąca reakcja operacyjna, nadal bez alarmu sama.
# Sama fraza „naruszenie przestrzeni powietrznej” jest niejednoznaczna czasowo:
# opisuje zarówno zdarzenie bieżące, jak i zarzuty za dawny lot. Dlatego należy
# do AIR+EVENT (1,0), a nie do silniejszej klasy CRITICAL.
ALERT_CRITICAL_KEYWORDS = [
    "alarm powietrzny", "zagrożenie z powietrza", "zawyły syreny", "zawyła syrena",
    "obiekt powietrzny spadł", "niezidentyfikowany obiekt spadł",
    "zestrzelono dron", "zestrzelono rakiet",
    "poderwano myśliwce", "poderwano lotnictwo", "schrony otwarte",
    # jednoznaczne zamknięcie przestrzeni / reakcja obronna
    "zamknięto przestrzeń powietrzn", "zamknięcie przestrzeni powietrzn",
    "zamknięta przestrzeń powietrzn", "operacja obrony powietrzn",
    "operację obrony powietrzn", "operacji obrony powietrzn",
    "poderwano f-16", "poderwano f-35", "poderwano samoloty",
    # E3 (13.09.2026): strona czynna. 8.09 o 01:17 fala „Polska poderwała
    # myśliwce" szła 65 min przed alertem RCB (02:22), a lista znała tylko
    # „poderwano”. „Operuje lotnictwo” to formuła komunikatu DORSZ, „atakiem
    # z powietrza” — standardowa treść alertu RCB cytowana w nagłówkach.
    "poderwała myśliwce", "poderwała samoloty", "poderwała lotnictwo",
    "poderwało myśliwce", "poderwało samoloty", "poderwało lotnictwo",
    "poderwali myśliwce", "podrywa myśliwce", "podrywa samoloty", "podrywa lotnictwo",
    "wojsko poderwało", "operuje lotnictwo", "operuje polskie lotnictwo",
    "lotnictwo operuje", "rozpoczęło się operowanie", "rozpoczęło operowanie",
    "atakiem z powietrza",
]
# obiekt, który może zagrażać z powietrza
ALERT_AIR_KEYWORDS = [
    "dron", "bezzałogow", "bsp", "shahed", "geran", "rakiet", "pocisk",
    "ch-101", "kalibr", "iskander", "kab", "bomb", "myśliwc", "mig-31",
    "obiekt powietrzny", "przestrzeni powietrznej", "przestrzeń powietrzną",
    "obrona powietrzna", "obiekt latając",
    # nowoczesny słownik zagrożeń (amunicja krążąca, pociski, obce lotnictwo)
    "lancet", "kindżał", "kinżał", "kh-101", "kh-47", "kh-59",
    "amunicja krążąc", "fpv", "kamikadze", "statek powietrzny",
    "pocisk manewrując", "pocisk balistyczn", "hipersoniczn",
    "f-16", "f-35", "su-24", "su-34", "su-35", "tu-95", "tu-160", "mig-29",
    "lotnictwo wojskow",
]
# zdarzenie związane z tym obiektem
ALERT_EVENT_KEYWORDS = [
    "spadł", "spadła", "spadło", "eksploz", "wybuch", "zestrzel", "przechwyc",
    "poderwan", "naruszen", "naruszył", "naruszyła", "wleciał", "wtargn",
    "uderzy", "trafił", "szczątki", "atak", "ostrzał", "zawył", "alarm",
    "ewakuac", "schron", "zagrożeni",
    "przekrocz", "wtargnięci", "detonac", "runął", "runęła", "runęło",
    "zestrzelen", "przechwycen",
    # E3: odmiany, których rdzenie wyżej nie łapały („eksplodował", „zaatakował")
    "poderwał", "poderwało", "poderwali", "podrywa", "eksplod", "zaatak", "uderza",
]

# E3: relacje, które same w sobie są słabym sygnałem (0,5), choć nie mają pary
# OBIEKT+ZDARZENIE: syreny w stronie czynnej, zgłoszenia wybuchów, wstrzymany
# ruch na lotnisku. Samo „syreny" dalej nie wystarcza — dlatego pełne frazy.
MEDIA_WEAK_PHRASES = [
    "syreny wyły", "rozległy się syreny", "usłyszeli syreny", "włączono syreny",
    "uruchomiono syreny", "zgłoszenia o wybuch", "zgłoszenia o huk",
    "wstrzymało operacje", "wstrzymano operacje", "wstrzymany ruch na lotnisku",
    "zamknięto część polskiego nieba", "lotnictwo w powietrzu", "myśliwce w powietrzu",
    "operowało lotnictwo",
]
# Nagłówek „alert RCB" jest słabym sygnałem tylko w kontekście powietrznym —
# RCB wysyła też alerty o wodzie, upałach i powodziach.
RCB_HEADLINE_WORDS = ["alert rcb", "alerty rcb", "alertu rcb", "rcb wydało alert",
                      "rcb wysłało alert"]
RCB_HEADLINE_CONTEXT = ["atak", "lotnictw", "obrony powietrznej", "myśliwc", "dron",
                        "rakiet", "z powietrza", "powietrzn"]

# Materiał o postępowaniu po zdarzeniu nie jest meldunkiem operacyjnym. Te
# sformułowania mają pierwszeństwo przed AIR/EVENT i CRITICAL. Nie stosujemy
# ogólnych słów „prokuratura” ani „policja”, bo instytucja może również jako
# pierwsza potwierdzić aktualny upadek obiektu.
# Alarm bombowy w szkole czy urzędzie przechodził bramkę OBIEKT+ZDARZENIE
# („alarm" + „ewakuowano") i punktował jak zagrożenie z powietrza. Frazy MUSZĄ
# być pełne — sam rdzeń „bombow" wyciąłby też „bombowiec".
BOMB_HOAX_KEYWORDS = [
    "alarm bombowy", "alarmy bombowe", "alarmu bombowego", "alarmów bombowych",
    "alarmie bombowym", "alarmem bombowym", "alarmów bombowych",
    "o podłożeniu ładunku", "podłożeniu bomby", "informacja o bombie",
]

# Kanał regionalny (zapytanie Google News) ma domyślne województwo dla artykułów,
# które nie nazywają miejsca wprost. Ale te kanały niosą też sporo depesz
# zagranicznych — „Kolejne drony spadły w Rumunii i Bułgarii" z Radia Szczecin
# dostawało domyślne zachodniopomorskie. Gdy tekst mówi o zagranicy, a żadne
# polskie hasło nie padło, domyślnego regionu NIE używamy.
# Formy przyimkowe, nie przymiotniki: „rosyjski dron nad Polską" ma zostać.
FOREIGN_PLACE_MARKERS = [
    "w rumunii", "nad rumunią", "do rumunii", "rumunia:", "rumunii",
    "w bułgarii", "nad bułgarią", "bułgarii",
    "w mołdawii", "nad mołdawią", "mołdawii",
    "na łotwie", "nad łotwą", "łotwy",
    "na litwie", "nad litwą", "litwy",
    "w estonii", "nad estonią", "estonii",
    "w finlandii", "nad finlandią", "finlandii",
    "na ukrainie", "nad ukrainą", "ukrainy", "charkow", "charków", "kijow", "kijów",
    "na białorusi", "białorusi", "w rosji", "rosji", "obwodzie kaliningradzkim",
    "w niemczech", "niemiec", "w czechach", "czech", "na słowacji", "słowacji",
    "na węgrzech", "węgier", "w danii", "danii", "w norwegii", "norwegii",
    "w szwecji", "szwecji", "w iranie", "iranu", "w izraelu", "izraela",
]

# Nazwy miejsc, które w tekście NIE umiejscawiają zdarzenia: relacja pociągu
# „Kijów–Warszawa" czy „loty do Warszawy wstrzymane" dawały mazowieckiemu punkty
# za atak na Ukrainie (E3, 13.09.2026). Wycinamy je przed rozpoznaniem regionu.
# Zdarzenie opisane przez regionalny portal, ale rozgrywające się gdzie indziej
# (23.09.2026: Ił-20 nad Bałtykiem w lubelskim portalu = 0,5 pkt dla lubelskiego).
# Przy tych słowach w tytule NIE dokładamy domyślnego regionu kanału.
MEDIA_ELSEWHERE_MARKERS = ("bałtyk", "bałtyckim", "bałtyku", "nad morzem", "wybrzeż",
                           "mierzej", "zalew wiślany", "kaliningrad", "królewiec")

REGION_NEUTRAL_PATTERNS = [
    r"(?:kij[oó]w|lw[oó]w|odes(?:sa|y)|wilno|mi[nń]sk|berlin|praga|wiede[nń])\s*[-–—]\s*warszaw\w*",
    r"warszaw\w*\s*[-–—]\s*(?:kij[oó]w|lw[oó]w|odes(?:sa|y)|wilno|mi[nń]sk|berlin|praga|wiede[nń])",
    r"(?<!\w)(?:do|z|ze)\s+warszawy(?!\w)",
    # Miesiąc, nie miasto Września (hasło „wrześni”): 14.09.2026 „na początku
    # września” w artykule Radia Lublin dało wielkopolskiemu 0,5 pkt. Miasto łapie
    # się dalej w formie „Wrześni” (we/z/do Wrześni). Lustro: engine.js.
    r"(?<!\w)wrze[sś]ni(?:a|u)(?!\w)",
]
# Odnośniki do INNYCH artykułów w opisie RSS („CZYTAJ: Wzmożona czujność na granicy
# po ataku dronów…”). 14.09.2026 dały artykułowi o oszuście słowa „dron” i „atak”.
# Wycinamy od znacznika do końca linii, myślnika albo 220 znaków. Lustro: engine.js.
MEDIA_TEASER_PATTERNS = [
    r"(?<!\w)(?:przeczytaj|czytaj|zobacz|posłuchaj|sprawdź)(?:\s+(?:także|też|również|więcej))?\s*:\s*[^\n–—]{0,220}",
]

MEDIA_NONCURRENT_KEYWORDS = [
    # Syreny na uroczystości i alarmy próbne. „Wybiła godzina W. Warszawa
    # stanęła, w mieście zawyły syreny" przechodziło bramkę i dawało
    # mazowieckiemu 1,0 pkt (pomiar 12.09.2026).
    "wybiła godzina", 'godzina "w"', 'godzinie "w"', 'godziny "w"',
    "oddali hołd", "oddał hołd", "oddano hołd", "hołd bohaterom", "hołd powstańcom",
    "uroczystoś", "próbny alarm", "alarm próbny", "próbnego alarmu",
    "próba syren alarmowych", "ogólnopolskie ćwiczenia",

    "są zarzuty", "usłyszał zarzut", "usłyszała zarzut", "usłyszeli zarzuty",
    "postawiono zarzut", "postawiono zarzuty", "zarzuty dla",
    "akt oskarżenia", "odpowie przed sądem", "stanął przed sądem",
    "stanęła przed sądem", "skazany za", "skazana za",
    "do zdarzenia miało dojść",
    # podsumowania minionego alarmu (13.09.2026: „Niespokojny poranek na
    # Lubelszczyźnie. W sześciu powiatach zawyły syreny…" dało 1,5 pkt trzy
    # godziny po odwołaniu)
    "po nocnym alarmie", "po porannym alarmie", "po wieczornym alarmie",
    "po nocnym ataku", "po porannym ataku", "po nocnych alarmach",
    # E3: zaprzeczenia, pomyłki i umorzenia („syreny nie zawyły", „fałszywy alarm")
    "nie zawyły", "nie zawyła", "pomyłk", "omyłkow", "fałszywy alarm", "umorzył",
    "umorzono", "przespał", "stado ptaków", "to ptaki", "wykrył ptaki",
    # testy i zapowiedzi — czas przyszły to nie meldunek
    "testy syren", "testy dron", "testuje", "testów", "rozpoczyna testy", "korytarz",
    "zawyją", "rozlegną się", "zabrzmią", "przelecą", "polecą", "będą latać",
    "dostaną alert", "wyją syreny",
    # 15.09.2026: poranna relacja i publicystyka po nocnym alercie RCB dały po 1,0 pkt
    # („Nocny alert RCB na wschodzie Polski… przestrzeń powietrzna nie została naruszona”,
    # „Alert RCB zamiast ostrzegać, usypia czujność? Co nie działa w systemie alarmowym?”)
    "nocny alert", "nocnego alertu", "nie została naruszona", "zakończyło operację", "znamy szczegóły", "usypia czujność", "co nie działa w systemie", "zakończyło działania",
    # 15.10.2026: „Jak reagować w sytuacji zagrożenia? Specjalne szkolenie w Lublinie”
    # dało lubelskiemu 0,8 pkt i z alarmem obwodu wołyńskiego (1,0) oraz dronami 250 km
    # (0,2) wysłało żółty. Szkolenie to zapowiedź, nie meldunek. Bez „jak reagować”
    # (bywa w relacji z trwającego alarmu) i bez „warsztat” (dron spadł na warsztat).
    "szkoleni",
    # 21.10.2026: „Jak reagować na zagrożenie? Bezpłatne spotkanie dla osób niesłyszących
    # i niedosłyszących” (Lublin112) dało lubelskiemu 1,0 pkt za „zagrożenie z powietrza”
    # z opisu. Zapowiedź wydarzenia, nie meldunek. Na 612 artykułach z historii te zwroty
    # były w tytule tylko tu. Bez gołego „spotkanie” (spotkanie sztabu po ataku) i bez
    # „dla mieszkańców” (stoi w prawdziwych relacjach: „Alert RCB dla mieszkańców…”).
    "bezpłatne spotkanie", "spotkanie dla osób", "spotkanie informacyjne", "warsztaty dla",
    "bezpłatne warsztaty", "zaprasza na", "zapisy na", "wykład", "prelekcj", "webinar",
    # 23.11.2026: „Gość Radia Lublin: pułkownik dr Dariusz Dachowicz” — zapowiedź rozmowy
    # „na temat wojny, wybuchów rosyjskich dronów i rakiet” dała lubelskiemu 0,5 pkt.
    # Rozmowa w studiu to komentarz, nie meldunek. Treść artykułu sprawdza też
    # article_reader (_ZAPOWIEDZ), bo w kanale RSS bywa sam tytuł.
    "porozmawia", "porozmawiamy", "gościem radia", "gość radia", "gościem programu",
    "gościem audycji",
]

# Tylko TYTUŁ, tylko fuzja (app/fusion.py i lustro w frontend/engine.js) — przegląd
# wszystkich 492 artykułów z punktami od 03.08 do 31.12.2026 (01.01.2027). Te słowa
# nie trafiają do EXCLUDE_KEYWORDS: tam weto działa na tytuł RAZEM z opisem RSS,
# a „prokuratura” czy „ekspert” w opisie świeżej relacji nie może jej skasować.
# W tytule mówią, że artykuł jest O NASTĘPSTWACH albo komentarzem. Po 20.11 (Ch-101
# w Nowym Lipowcu) i 26–28.12 (dron pod Hrubieszowem) takie tytuły punktowały
# lubelskie jeszcze dwa–trzy dni. Każde hasło sprawdzone na całej historii: łapie
# tylko tytuły ocenione jako błędne, żadnego trafnego. Tytuł z takim hasłem zostaje
# w panelu z linkiem, tylko nie podnosi wyniku.
MEDIA_TITLE_NONCURRENT = [
    # śledztwo i ustalenia — zawsze po zdarzeniu („Dron z pakunkiem spadł w Lubaczowie.
    # Komunikat Prokuratury…” dał 22.10 żółty w podkarpackim)
    "prokuratur", "śledztw", "ustalenia", "podsumował", "wyjaśnia", "nie zestrzelono",
    "nie zestrzelili", "znamy przyczyn", "przypadkowo uruchom", "wracają na miejsce",
    "zabezpieczony przez", "zneutralizowan", "dlaczego", "jak zareagował",
    # polityka i komentarz („Polska zmienia procedury. Obcy obiekt będzie można
    # zestrzelić…” dał 28.09 żółty w lubelskim; „Co dalej z alertami RCB?” — 20.11).
    # Samego „?” na końcu NIE bierzemy: „TERAZ! Zawyły syreny… Co zrobić, gdy słyszymy
    # taki sygnał?” to relacja na żywo.
    "procedur", "co dalej z", "prowokac", "kondolencj", "ekspert", "eksperci",
    "politolog", "spekulac", "czy na pewno", "instrukcj", "warto nauczyć", "co mają zrobić",
    # Ił-20 i samoloty rozpoznawcze przechwytuje się nad Bałtykiem — lubelskie
    # dostawało za nie punkty z regionalnych portali
    "samolot rozpoznawcz", "ił-20",
    # koniec zagrożenia w innym szyku niż _MEDIA_END_TITLE_MARKERS („Na Podkarpaciu
    # zawyły syreny odwołujące zagrożenie”, „Alarm w Rzeszowie odwołany”)
    "odwołując", "odwołany", "odwołane", "odwołało", "działania zakończyły",
    "bez naruszeń", "wznowiło operacje", "wznowiło loty",
    # syreny nie z powodu zagrożenia: awaria, hołd, rocznica z dzwonami, ćwiczenia
    "awaria", "w hołdzie", "dzwony", "ćwiczyli", "przećwiczy", "sprawdzała gotowość",
    "sprawdzano gotowość", "sprawdzali gotowość",
]
# „Niespokojna noc/poranek" nie jest już wetem (E3): podsumowanie nocy bywa
# relacją na żywo, a o świeżości decyduje article_reader po treści artykułu.

# Po ODWOŁANIU alertu RCB/RSO w województwie artykuły, które TYLKO relacjonują
# alarm (syreny, alert), to opis tego, co już się skończyło — o ile w tym czasie
# nie przyszedł nowy alert. Zerujemy je przez tyle minut po odwołaniu.
RSO_CLEAR_MEDIA_ECHO_MIN = 240
# Artykuł, który mówi O ALERCIE RCB (relacja, cytat alertu, „RCB: alert dla…”),
# nie daje punktów, jeśli w tylu minutach PRZED nim (albo RCB_MEDIA_ECHO_PO_MIN po
# nim — artykuł bywa szybszy niż nasz odczyt RSO) był alert RCB/RSO w dowolnym
# województwie: alert jest już policzony, a media tylko go powtarzają (decyzja
# usera 19.10.2026). Punkty zostają artykułom z informacją ponad alert.
RCB_MEDIA_ECHO_MIN = 240
RCB_MEDIA_ECHO_PO_MIN = 30
# Odwołanie o treści OGÓLNOKRAJOWEJ. RSO przypisuje taki komunikat do jednego
# województwa, choć SMS idzie do wszystkich, które miały alert — potwierdzone
# zrzutami z telefonu z Podkarpacia (24/25.09.2026: alert 21:45 i odwołanie
# 05:35, a RSO w obu wpisach podało wyłącznie lubelskie). Bez tego alert RCB
# wisiałby w województwie, w którym RCB już ogłosiło koniec zagrożenia.
RSO_CLEAR_KRAJOWE = ("brak zagrozenia na terenie polski", "brak zagrozenia dla polski",
                     "brak zagrozenia na terytorium polski")
RSO_CLEAR_ECHO_MARKERS = ("syren", "alert", "alarm", "rcb")
# Bez wyjątków na „znów" czy „wybuchy": 13.09.2026 wyjątki przepuściły „Na
# Lubelszczyźnie znów zawyły syreny alarmowe. Były zgłoszenia o wybuchach" —
# drugiego włączenia syren nie było, a artykuł dał fałszywy żółty o 10:01.
RSO_CLEAR_NOT_ECHO_MARKERS = ()

# weto — konteksty, w których powyższe słowa nie oznaczają zagrożenia
EXCLUDE_KEYWORDS = [
    # ćwiczenia i testy
    "ćwiczeni", "trening", "test syren", "próba syren", "próby syren",
    "głośna próba", "rocznic", "upamiętni", "minuta ciszy",
    # inwestycje i administracja (stąd "wymiana 50 syren", "nowe syreny")
    "wymian", "modernizac", "przetarg", "inwestycj", "zakup", "montaż",
    "zamontow", "instalac", "rozbudow", "dofinansow", "dotacj", "planowan",
    "potrwa", "konserwac", "remont", "pojawią się", "powstan", "wdroż",
    "komunikat głosowy", "system ostrzegania będzie", "nowe syreny", "nowych syren",
    # zdarzenia niezwiązane z zagrożeniem z powietrza
    "pożar bloku", "pożar domu", "pożar mieszkania", "pożar lasu", "wypadek drogow",
    "kolizja", "lpr lądował", "śmigłowiec lpr", "utonię", "potrąc", "dachowa",
    "karambol", "zderzenie samochod",
    # pożary/wybuchy naziemne: w teście „pożar ciężarówki, wybuch paliwa”
    # został błędnie połączony z fragmentem „kab” ukrytym w zwykłym słowie
    "pożar ciężarów", "pożar samochod", "pożar autobusu", "pożar cystern",
    "zapaliła się ciężarów", "zapalił się samoch", "zbiornik paliw", "wyciek paliw",
    # demografia/statystyka — skrót BSP pojawiał się jako fragment dłuższego słowa
    "demograf", "przyrost naturaln", "liczba mieszkańc", "wyludnia",
    # RETROSPEKTYWA: świeży artykuł o DAWNYM zdarzeniu (pubDate nie łapie, bo
    # data publikacji jest bieżąca, a zdarzenie sprzed dni/tygodni)
    "tydzień po", "tygodnie po", "tygodni po", "dzień po", "dni po",
    "miesiąc po", "miesiące po", "miesięcy po", "rok po", "lata po", "lat po",
    "rok temu", "lata temu", "lat temu", "ubiegłym roku", "ubiegłego roku",
    "godzin po", "godziny po", "kalendarium", "przypominamy", "wspomina",
    # publicystyka / analiza / reportaż (nie meldunek o zdarzeniu na żywo)
    "kulisy", "reportaż", "felieton", "czy na pewno", "co wiemy", "jak doszło",
    "śledztwo w sprawie", "śledztwo ws", "podsumowanie roku",
    # pytania hipotetyczne i poradniki, a nie meldunki o trwającym zdarzeniu
    "zawyły syreny?", "zawyła syrena?", "alarm powietrzny?",
    "co powinieneś zrobić", "co należy zrobić", "jak się zachować w razie",
    "co robić w razie", "co zrobić w razie", "poradnik bezpieczeństwa",
    "poznaj sygnały alarmowe", "co oznacza sygnał alarmowy",
    # kultura / fikcja / rozrywka („rakieta/dron/atak/bomba" w tytule dzieła)
    "film fabularn", "film dokumentaln", "serial", "premiera", "recenzja",
    "zwiastun", "gra wideo", "gry wideo", "powieść", "komiks", "cosplay", "spektakl",
    # historia (II wojna, rocznice, daty)
    "1939", "1944", "1945", "ii wojn", "powstanie warszawsk",
    # kosmos / nauka (rakieta = start rakiety nośnej, nie zagrożenie)
    "rakieta kosmiczn", "rakieta nośn", "start rakiety", "spacex", "falcon",
    "starship", "misja kosmiczn", "kosmodrom", "odbudow", "ma być gotow",
    # sport / potoczne „rakieta"
    "rakieta tenisow", "rakietka", "rakiety śnieżn",
    # metafory / nie-powietrzne
    "bomba atomow", "wybuchła afera",
    # drony cywilne / nagrania z drona (dron + zdarzenie, ale nie zagrożenie)
    "pokaz dron", "dron rolnicz", "dron dostawcz", "wyścig dron",
    "nagranie z drona", "zdjęcia z drona", "zdjęcie z drona", "widok z drona",
    # postępowania i następstwa prawne po wcześniejszym zdarzeniu
    *MEDIA_NONCURRENT_KEYWORDS,
    *BOMB_HOAX_KEYWORDS,
]

# Kolejność ma znaczenie: dopasowanie kończy się na pierwszym trafieniu, więc
# nazwy zawierające się w innych (pomorskie ⊂ kujawsko-pomorskie, zachodnio-)
# muszą być sprawdzane po tych bardziej szczegółowych. Świadomie pomijamy nazwy
# kolidujące ze słowami pospolitymi ("piła", "żary", "hel", "brzeg").
VOIV_KEYWORDS = {
    "dolnośląskie": [
        "dolnośląsk", "dolnoslask", "dolny śląsk", "dolnym śląsku", "dolnym śląskiem",
        "dolnego śląska", "dolnoślązak", "wrocław", "wroclaw", "legnic", "wałbrzych",
        "jelenia gór", "jeleniej gór", "lubin", "głogów", "świdnic", "bolesławiec", "oleśnic",
        "dzierżoniów", "zgorzelec", "polkowic", "kłodzk", "bielaw", "oława", "oławie",
        "brzeg dolny", "strzelin", "środa śląsk", "trzebnic", "złotoryj", "kamienna gór",
        "kamiennej gór", "lubań", "milicz", "syców", "chojnów", "karpacz", "szklarska poręb",
        "bogatyni", "zgorzelc"
    ],
    "kujawsko-pomorskie": [
        "kujawsko", "kujawach", "kujawy", "bydgoszcz", "toruń", "torun", "włocławek",
        "grudziądz", "inowrocław", "brodnic", "świeciu", "świecia", "świecie nad wisłą",
        "chełmn", "chełmż", "rypin", "lipno", "nakło", "żnin", "mogilno", "tuchol", "sępólno",
        "wąbrzeźno", "golub-dobrzyń", "aleksandrów kujawsk", "ciechocinek", "solec kujawsk",
        "kruszwic", "radziejów", "janikowo", "koronowo", "szubin"
    ],
    "lubelskie": [
        "lubelski", "lubelskie", "lubelskiem", "lubelszczy", "lublin", "chełm", "zamość",
        "zamoś", "hrubiesz", "włodaw", "terespol", "dorohusk", "świdnik", "puław", "kraśnik",
        "łęczn", "biała podlask", "białej podlask", "białą podlask", "bialskopodlask",
        "radzyń podlask", "radzyniu podlask", "radzynia podlask", "tomaszów lubelsk",
        "tomaszowie lubelsk", "janów lubelsk", "opole lubelsk", "opolu lubelsk", "opola lubelsk", "opolem lubelsk", "biłgoraj",
        "lubartów", "łuków", "parczew", "dęblin", "krasnystaw", "krasnymstaw", "szczebrzeszyn",
        "józefów", "poniatowa", "bychawa", "rejowiec", "międzyrzec podlask", "międzyrzecu podlask", "międzyrzeca podlask",
        # 21.10.2026: Janów Podlaski leży w lubelskim — bez tego „podlask” dawał podlaskie
        "janów podlask", "janowie podlask", "janowa podlask", "kock", "annopol",
        "tarnawa-kolonia", "wyryki", "czosnówka"
    ],
    "lubuskie": [
        "lubusk", "zielona gór", "zielonej gór", "gorzów", "gorzow", "nowa sól", "nowej soli",
        "świebodzin", "międzyrzecz", "słubic", "sulechów", "żagań", "kostrzyn", "gubin",
        "krosno odrzańsk", "krośnie odrzańsk", "drezdenko", "strzelce krajeńsk", "wschowa",
        "szprotawa", "lubsko", "skwierzyna", "sulęcin", "rzepin", "dobiegniew", "witnica",
        "międzyrzeck"
    ],
    "łódzkie": [
        "łódzk", "lodzk", "łódź", "piotrków trybunalsk", "pabianic", "bełchatów", "sieradz",
        "kutno", "zgierz", "radomsk", "skierniewic", "tomaszów mazowieck",
        "tomaszowie mazowieck", "tomaszowa mazowieck", "tomaszowem mazowieck", "zduńska wol",
        "zduńskiej wol", "wieluń", "opoczno", "rawa mazowieck", "rawie mazowieck", "rawy mazowieck", "łowicz", "kolusz",
        "aleksandrów łódzk", "konstantynów łódzk", "ozorków", "głowno", "poddębic", "łęczyc",
        "pajęczno", "wieruszów", "warta k. sieradza"
    ],
    "małopolskie": [
        "małopolsk", "malopolsk", "małopolsce", "kraków", "krakow", "tarnów", "nowy sącz",
        "nowym sączu", "nowego sącza", "oświęcim", "zakopane", "chrzanów", "olkusz", "bochni",
        "wadowic", "nowy targ", "nowym targu", "gorlic", "brzesk", "andrychów", "skawina",
        "myślenic", "limanow", "trzebini", "libiąż", "wieliczk", "sucha beskidzk",
        "krynic-zdrój", "muszyn", "dąbrowa tarnowsk", "proszowic", "miechów", "wolbrom",
        "kęty", "niepołomic", "bukowno", "chełmek", "chełmk", "szczawnic"
    ],
    "mazowieckie": [
        "mazowieck", "mazowsz", "warszaw", "radom", "siedlc", "płock", "ostrołęk", "pruszków",
        "legionow", "otwock", "żyrardów", "ciechanów", "mińsk mazowieck",
        "nowy dwór mazowieck", "grodzisk mazowieck", "maków mazowieck", "ostrów mazowieck",
        "ostrowie mazowieck", "sokołów podlask", "sokołowie podlask", "sokołowa podlask",
        "mińsku mazowieck", "grodzisku mazowieck", "makowie mazowieck",
        "wołomin", "piaseczno", "sochaczew", "wyszków", "garwolin", "węgrów", "płońsk",
        "mława", "żuromin", "gostynin", "sierpc", "przasnysz", "pułtusk", "łosic", "grójec",
        "kozienic", "zwoleń", "lipsko", "szydłowiec", "białobrzeg", "sulejówek", "konstancin",
        "modlin", "sochaczewsk"
    ],
    "opolskie": [
        "opolsk", "opole", "śląsk opolsk", "śląsku opolsk", "śląska opolsk", "opolu", "opolszczy", "kędzierzyn", "nysa", "nysie", "kluczbork",
        "prudnik", "strzelce opolsk", "namysłów", "krapkowic", "głubczyc", "olesno", "ozimek",
        "zdzieszowic", "praszka", "grodków", "niemodlin", "gogolin", "brzeg opolsk", "paczków",
        "biała prudnick"
    ],
    "podkarpackie": [
        "podkarpack", "podkarpaci", "rzeszów", "rzeszow", "przemyśl", "przemysl", "medyce", "medykę", "medyka-sz",
        "jarosław", "lubaczów", "sanok", "krosno", "krośni", "mielec", "stalowa wol",
        "stalowej woli", "tarnobrzeg", "dębic", "jasło", "jaśle", "łańcut", "ropczyc",
        "sędziszów", "leżajsk", "przeworsk", "ustrzyk", "lesko", "brzozów", "strzyżów",
        "kolbuszow", "głogów małopolsk", "nowa dęba", "radymno", "korczowa", "budomierz",
        "krościenko", "bieszczad", "nisku", "jasionka", "arłamów"
    ],
    "podlaskie": [
        "podlask", "podlasi", "białystok", "bialystok", "białymstok", "białegostok", "suwałk",
        "suwalk", "augustów", "sokółk", "kuźnic", "siemiatycz", "hajnówk", "bielsk podlask",
        "bielsku podlask", "wysokie mazowieck", "wysokiem mazowieck", "łomż", "grajewo",
        "zambrów", "mońk", "kolno", "sejny", "dąbrowa białostock", "czarna białostock",
        "supraśl", "michałowo", "narewk", "białowież", "krynk", "czeremch", "siemianówk",
        "wasilków", "zabłudów", "kuźnica białostock", "połowce"
    ],
    "pomorskie": [
        "woj. pomorsk", "pomorskiego", "pomorzu", "pomorza", "pomorze", "kaszub", "gdańsk",
        "gdansk", "gdyni", "sopot", "słupsk", "tczew", "malbork", "wejherow", "kwidzyn",
        "starogard gdańsk", "chojnic", "lębork", "puck", "pruszcz gdańsk", "kościerzyn",
        "kartuz", "bytów", "człuchów", "sztum", "nowy dwór gdańsk", "ustk", "półwysep hel",
        "władysławow", "jastarni", "krynica morsk", "skarszew", "żukowo", "trójmiast"
    ],
    "śląskie": [
        "śląski", "slaski", "śląsku", "śląska", "śląsk", "katowic", "częstochow", "gliwic",
        "sosnowiec", "zabrze", "bytom", "rybnik", "bielsko-biał", "bielsku-biał", "tychy",
        "tychach", "chorzów", "dąbrowa górnicz", "jastrzębie", "żywiec", "ruda śląsk",
        "tarnowskie gór", "tarnowskich gór", "mysłowic", "siemianowic", "piekary śląsk",
        "świętochłowic", "zawiercie", "będzin", "racibórz", "wodzisław", "mikołów",
        "czechowic", "cieszyn", "pszczyn", "lubliniec", "myszków", "kłobuck", "knurów", "żory",
        "jaworzno", "bieruń", "radzionków", "orzesze", "pyrzowic"
    ],
    "świętokrzyskie": [
        "świętokrzysk", "swietokrzysk", "kielc", "kielecczy", "ostrowiec świętokrzysk",
        "starachowic", "skarżysk", "sandomierz", "końskie", "jędrzejów", "busko", "staszów",
        "opatów", "pińczów", "włoszczow", "kazimierza wielk", "chmielnik", "suchedniów",
        "morawic", "daleszyc", "bodzentyn", "połaniec", "ćmielów"
    ],
    "warmińsko-mazurskie": [
        "warmińsko", "warminsko", "warmii", "warmia", "mazurach", "mazurskiego", "olsztyn",
        "elbląg", "ełk", "gołdap", "braniew", "ostróda", "iława", "kętrzyn", "giżyck",
        "mrągow", "szczytno", "działdow", "bartoszyc", "lidzbark", "węgorzew", "olecko",
        "nidzic", "nowe miasto lubawsk", "morąg", "orneta", "dobre miasto", "biskupiec",
        "mikołajk", "bezledy", "grzechotki", "gronowo", "pieniężno", "pasłęk", "piszu"
    ],
    "wielkopolskie": [
        "wielkopolsk", "wielkopolsce", "poznań", "poznan", "kalisz", "konin", "leszno",
        "gniezno", "ostrów wielkopolsk", "piła wielkopolsk", "grodzisk wielkopolsk",
        "środa wielkopolsk", "swarzędz", "śrem", "luboń", "kościan", "wrześni", "jarocin",
        "krotoszyn", "słupc", "oborniki", "szamotuł", "wągrowiec", "chodzież", "czarnków",
        "złotów", "rawicz", "gostyń", "pleszew", "wolsztyn", "nowy tomyśl", "murowana goślin",
        "puszczykowo", "opalenic", "krzesiny"
    ],
    "zachodniopomorskie": [
        "zachodniopomorsk", "pomorze zachodnie", "pomorzu zachodnim", "pomorza zachodniego",
        "zachodnim pomorzu", "zachodniego pomorza", "szczecin", "koszalin", "kołobrzeg",
        "świnoujści", "stargard", "police", "wałcz", "gryfin", "białogard", "szczecinek",
        "goleniów", "gryfic", "kamień pomorsk", "nowogard", "choszczno", "drawsko pomorsk",
        "świdwin", "myślibórz", "dębno", "barlinek", "trzebiatów", "darłowo", "sławno",
        "złocieniec", "połczyn", "mielno", "międzyzdroj"
    ],
}

# ── Odwołanie zagrożenia w mediach polskich ─────────────────────────────────
# Artykuł mówiący, że jest PO wszystkim, przechodził bramkę OBIEKT+ZDARZENIE
# i punktował jak zapowiedź zagrożenia: komunikat „DORSZ: zakończono operowanie
# lotnictwa" dał 12.09.2026 pełne +1,0. Teraz taki tekst nie punktuje i wygasza
# wcześniejsze doniesienia medialne w tym samym województwie — dokładnie tak, jak
# od dawna działa to dla mediów bałtyckich (BALTIC_CLEAR_KEYWORDS).
# Weta MIĘKKIE: frazy, które nie przeczą zdarzeniu, tylko mówią, że artykuł jest
# jego omówieniem, poradnikiem albo relacją o skutkach. Gdy w tekście jest fraza
# KRYTYCZNA, takie weto obniża ją do zwykłej pary OBIEKT+ZDARZENIE (1,0 zamiast
# 1,5) zamiast kasować cały sygnał. Bez frazy krytycznej działa jak dotąd — blokuje.
# Reszta EXCLUDE_KEYWORDS zostaje TWARDA: ćwiczenia, rocznice, retrospektywy,
# fikcja, kosmos, sport i alarmy bombowe muszą kasować także frazę krytyczną,
# bo przy teście syren one naprawdę zawyły.
SOFT_EXCLUDE_KEYWORDS = [
    "co wiemy", "co należy zrobić", "co powinieneś zrobić", "co robić w razie",
    "co zrobić w razie", "jak się zachować w razie", "poradnik bezpieczeństwa",
    "poznaj sygnały alarmowe", "co oznacza sygnał alarmowy", "przypominamy",
    "potrwa", "jak doszło", "kulisy", "czy na pewno", "felieton", "reportaż",
]

MEDIA_CLEAR_KEYWORDS = [
    "odwołano alarm", "odwołanie alarmu", "alarm odwołany", "koniec alarmu",
    "zakończono operowanie", "zakończyło operowanie", "zakończone operowanie",
    "powróciły do standardowej", "wrócił do standardowej", "powrót do standardowej",
    "zagrożenie minęło", "zagrożenie minelo", "niebezpieczeństwo minęło",
    "zakończono działania", "zakończyły się działania", "zakończono operację",
    "przestrzeń powietrzna została otwarta", "wznowiono ruch lotniczy",
    "lotniska wznowiły", "lotnisko wznowiło", "odwołano ostrzeżenie",
    "ostrzeżenie odwołane", "alert odwołany", "alert rcb odwołany",
    "sytuacja wróciła do normy", "po zagrożeniu",
    # E3
    "odwołano alert", "odwołuje alert", "odwołało alert", "zakończyło się operowanie",
]
# Odwołanie bez żadnej frazy alarmowej („Zakończono operowanie lotnictwa") też
# ma wygaszać — byle dotyczyło zagrożenia z powietrza, a nie np. objazdu.
MEDIA_CLEAR_CONTEXT = ["lotnictw", "operowani", "alert rcb", "alertu rcb", "syren",
                       "dron", "rakiet", "powietrz", "myśliwc", "alarm"]

# ── Kanały RSS (per województwo) ─────────────────────────────────────────────
# ── Kogo cytujemy w treści powiadomienia (audyt bezpieczeństwa 16.09.2026) ──────
# Zapytania Google News zbierają artykuły z dowolnych stron. Tytuł z takiego wyniku
# trafiał dosłownie do powiadomienia o prawdziwym alarmie, więc obcy portal mógł
# wstawić swój tekst do alarmu. Decyzja usera 17.09: cytujemy tylko redakcje
# z tej listy (agencja, nadawcy publiczni i komercyjni, ogólnopolskie dzienniki,
# tygodniki i portale oraz redakcje regionalne) i kanały RSS wpisane w RSS_FEEDS
# bezpośrednio. Inne doniesienia są w powiadomieniu jako „Doniesienie medialne”,
# a pełny tytuł zostaje w aplikacji. Porównanie po nazwie znormalizowanej
# (rss_media._norm_publisher), dokładne — bez dopasowania fragmentu.
MEDIA_PUSH_TRUSTED_PUBLISHERS = [
    "PAP", "Polska Agencja Prasowa", "TVP Info", "TVP3", "Polskie Radio", "Polskie Radio 24",
    "TVN24", "Polsat News", "PolsatNews.pl", "RMF24", "RMF FM", "Radio Zet", "Radio Lublin",
    "Radio Olsztyn", "Radio Białystok", "Radio Gdańsk", "Radio Szczecin", "Radio Rzeszów",
    "Rzeczpospolita", "Gazeta Wyborcza", "Wyborcza.pl", "lublin.wyborcza.pl", "Gazeta",
    "Gazeta.pl", "Gazeta Prawna", "gazetaprawna.pl", "Dziennik.pl", "wiadomosci.dziennik.pl",
    "Wiadomości Onet", "Onet", "wiadomosci.onet.pl", "Interia", "Interia Wydarzenia",
    "WP Wiadomości", "Wirtualna Polska", "Wprost", "Do Rzeczy", "Niezależna", "Tysol.pl",
    "Zero.pl", "Portal Obronny", "Portal Samorządowy", "Defence24", "Dziennik Wschodni",
    "Kurier Lubelski", "Lublin112", "Nowiny24", "Super Nowości", "Kurier Poranny",
    "Gazeta Współczesna", "Gazeta Olsztyńska", "wm.pl", "Trojmiasto.pl", "Dziennik Bałtycki",
    "Głos Szczeciński", "gs24.pl", "Dziennik Polski", "Gazeta Krakowska",
]

RSS_FEEDS = [
    # (url, województwo domyślne | None => wykryj po słowach kluczowych)
    #
    # DOMYŚLNY REGION MAJĄ TYLKO WŁASNE REDAKCJE LOKALNE. Zapytanie Google News to
    # agregator, nie źródło wiedzy o miejscu: pomiar z 12.09.2026 na żywych kanałach
    # pokazał, że domniemanie myli się częściej niż trafia — „Czosnówka. Pierwszy
    # dron odnaleziony" szło do podlaskiego (Czosnówka leży w lubelskim), a „Rumunia:
    # rosyjski dron spadł na blok" do zachodniopomorskiego (bo wydawcą było Radio
    # Szczecin). Kanały regionalne zostają — wyławiają artykuły, których ogólnopolskie
    # zapytanie nie widzi — ale województwo bierze się wyłącznie z treści.
    # Ma to znaczenie od 1.7.30: na północy media 1,0 + strefa PAŻP 1,0 = próg żółty.
    ("https://www.lublin112.pl/feed/", "lubelskie"),
    ("https://radio.lublin.pl/feed/", "lubelskie"),
    ("https://www.dziennikwschodni.pl/rss", "lubelskie"),
    # nowiny24/poranny blokują boty (403) — Google News jako niezależny agregator regionalny
    ("https://news.google.com/rss/search?q=(syreny%20OR%20alarm%20OR%20dron%20OR%20rakieta)%20podkarpackie&hl=pl&gl=PL&ceid=PL:pl", None),
    ("https://news.google.com/rss/search?q=(syreny%20OR%20alarm%20OR%20dron%20OR%20rakieta)%20podlaskie&hl=pl&gl=PL&ceid=PL:pl", None),
    ("https://news.google.com/rss/search?q=(syreny%20OR%20alarm%20OR%20dron%20OR%20rakieta)%20lubelskie&hl=pl&gl=PL&ceid=PL:pl", None),
    ("https://news.google.com/rss/search?q=(syreny%20OR%20alarm%20OR%20dron%20OR%20rakieta)%20(warmi%C5%84sko-mazurskie%20OR%20mazurskie%20OR%20olsztyn)&hl=pl&gl=PL&ceid=PL:pl", None),
    # Północ dostała punktację PAŻP (NORTH_VOIVODESHIPS), więc musi mieć czym
    # ją sparować — bez własnego kanału strefa 1,0 stałaby samotnie pod progiem.
    # Te same słowa co dla ściany wschodniej: filtr OBIEKT+ZDARZENIE bez zmian.
    ("https://news.google.com/rss/search?q=(syreny%20OR%20alarm%20OR%20dron%20OR%20rakieta)%20(pomorskie%20OR%20Gda%C5%84sk%20OR%20Gdynia%20OR%20S%C5%82upsk)&hl=pl&gl=PL&ceid=PL:pl", None),
    ("https://news.google.com/rss/search?q=(syreny%20OR%20alarm%20OR%20dron%20OR%20rakieta)%20(zachodniopomorskie%20OR%20Szczecin%20OR%20Ko%C5%82obrzeg)&hl=pl&gl=PL&ceid=PL:pl", None),
    # Ogólnopolski nasłuch bez domyślnego regionu — województwo rozpoznaje
    # VOIV_KEYWORDS. Jedno zapytanie pokrywa pozostałe 12 województw, zamiast
    # dokładać po osobnym kanale na każde.
    ("https://news.google.com/rss/search?q=(%22alarm%20powietrzny%22%20OR%20%22zawy%C5%82y%20syreny%22%20OR%20%22naruszenie%20przestrzeni%20powietrznej%22%20OR%20%22zestrzelono%20dron%22)&hl=pl&gl=PL&ceid=PL:pl", None),
    # E3: ogólnopolski nasłuch poderwań lotnictwa — materiał dla fali QRA.
    ("https://news.google.com/rss/search?q=%28%22poderwa%C5%82a%20my%C5%9Bliwce%22%20OR%20%22poderwa%C5%82o%20my%C5%9Bliwce%22%20OR%20%22poderwano%20my%C5%9Bliwce%22%20OR%20%22poderwane%20my%C5%9Bliwce%22%20OR%20%22poderwa%C5%82a%20samoloty%22%20OR%20%22poderwano%20samoloty%22%20OR%20%22operuje%20lotnictwo%22%20OR%20%22operowanie%20lotnictwa%22%20OR%20%22wojsko%20poderwa%C5%82o%22%29&hl=pl&gl=PL&ceid=PL:pl", None),
]

# ── Fala QRA (E3) ────────────────────────────────────────────────────────────
# Pojedynczy artykuł „Polska poderwała myśliwce" bez regionu nie daje nic, ale
# kilka RÓŻNYCH redakcji w krótkim czasie to niezależne potwierdzenie, że
# lotnictwo operuje teraz. 8.09.2026 taka fala szła 65 min przed alertem RCB.
QRA_WAVE_MIN_PUBLISHERS = 2
QRA_WAVE_WINDOW_MIN = 30
QRA_WAVE_COOLDOWN_MIN = 180       # fale ciągną się godzinami po zdarzeniu
QRA_WAVE_TARGETS = {
    "east": ["lubelskie", "podkarpackie"],
    # poderwanie nad Bałtykiem to sygnał dla północy, nie wschodu
    "north": ["pomorskie", "warmińsko-mazurskie", "zachodniopomorskie"],
}
QRA_BALTIC_MARKERS = ["bałtyk", "łeb", "kaliningrad", "królewc", "królewiec",
                      "zatoce gdańskiej", "zatoki gdańskiej"]
# Miejsca, które przesądzają o zagranicy nawet przy „polskie F-35" (Baltic Air
# Policing nad Litwą to nie zdarzenie nad Polską).
QRA_FOREIGN_STRONG = ["nad litwą", "nad łotwą", "nad estonią", "nad rumunią", "nad węgrami",
                      "nad słowacją", "nad mołdawią", "nad morzem czarnym", "nad finlandią",
                      "nad szwecją", "nad niemcami", "nad islandią", "korea", "korei", "japoni",
                      "tajwan", "węgry poderwały", "rumunia poderwała", "litwa poderwała",
                      "air policing", "baltic air policing"]
QRA_POLISH_MARKERS = ["polsk", "polsce", "dorsz", "dowództwo operacyjne", "nad polską"]
# Poderwanie przypisane NATO bez słowa o Polsce to zwykle misja nad krajami bałtyckimi.
# 15.09.2026 „NATO poderwało myśliwce i otworzyło ogień. Myśliwce zestrzeliły obcą
# maszynę” (Litwa) trafiło do grupy „east” — dwie takie redakcje dałyby fałszywą falę.
QRA_NATO_MARKERS = ["nato poderwało", "nato poderwał", "myśliwce nato", "samoloty nato",
                    "lotnictwo nato", "nato zestrzel"]

# ── Media bałtyckie (LT/LV/EE) — kontekst dla północno-wschodniej ściany ─────
# Incydent powietrzny u sąsiadów NATO nad Bałtykiem podnosi czujność dla
# podlaskiego i warmińsko-mazurskiego (kierunek Kaliningrad/Białoruś).
# Żaden z trzech krajów nie ma publicznego API alarmów (cell broadcast i aplikacje:
# LT NKVC, LV „112 Latvija”, EE EE-ALARM), a strony wojska i służb publikują
# komunikaty dopiero po fakcie. Najszybsze są kanały RSS mediów publicznych —
# sprawdzone 13.09.2026 na alarmie w Wilnie. Po dwa kanały na kraj: gdy jeden
# padnie albo przestanie podawać artykuły, drugi zostaje.
# delfi.lt/rss/feeds/daily.xml przekierowuje dziś na listę nazw działów bez
# artykułów — kolektor miał status „ok”, a Litwa była ślepa.
BALTIC_FEEDS = [
    ("https://www.lrt.lt/tema/oro-pavojus?rss", "LT"),   # temat „oro pavojus” LRT
    # 26.12.2026: 15min.lt od 02.12 zasłania RSS wyzwaniem Cloudflare dla robotów (403
    # „Just a moment…” także spod adresu domowego) — tego się nie obchodzi. Drugi kanał
    # litewski to wiadomości krajowe LRT (sprawdzone 26.12: 100 wpisów, kategorie, świeże).
    # Słabość: oba litewskie od jednego wydawcy; zapasem jest jeszcze telegram_lt.
    ("https://www.lrt.lt/naujienos/lietuvoje?rss", "LT"),
    ("https://www.lsm.lv/rss/", "LV"),
    ("https://eng.lsm.lv/rss/", "LV"),
    ("https://www.err.ee/rss", "EE"),
    ("https://news.err.ee/rss", "EE"),
]
BALTIC_COUNTRY_NAMES = {"LT": "Litwa", "LV": "Łotwa", "EE": "Estonia"}
# Im dalej od Polski, tym mniej: Wilno ~150 km od granicy, Łotwa ~300 km,
# Estonia ~550 km.
BALTIC_ALERT_COUNTRY_WEIGHTS = {"LT": 1.0, "LV": 0.6, "EE": 0.4}
# Ogłoszenie alarmu dla ludności. Sprawdzane PRZED listą incydentów: artykuł
# „tikėtinas oro pavojus” to alarm (0,3), a nie naruszenie przestrzeni (1,0).
BALTIC_ALERT_KEYWORDS = [
    # litewski
    "oro pavoj", "oro pavojus", "(geltona)", "(raudona)", "geltonas signalas",
    "raudonas signalas", "įspėjimas dėl galimai fiksuoto drono",
    "gyventojams išsiųsti įspėjimai",
    # łotewski
    "gaisa telpas apdraudējum", "apdraudējums gaisa telpā",
    "dzeltenās pakāpes brīdinājum", "oranžās pakāpes brīdinājum", "šūnu apraide",
    # estoński
    "õhuohu hoiatus", "võimalik õhuoht", "drooniohu hoiatus", "drooniohu teavitus",
    "ohuteavitus", "ee-alarm", "õhuoht",
    # 19.09.2026: ERR i samorządy piszą o nocnym alarmie wprost „anti õhuhäire”
    # („Öösel anti Eestis õhuhäire”) — bez tego hasła taki tytuł przechodził bokiem
    "õhuhäire", "ohuhäire",
    # angielski (eng.lsm.lv, news.err.ee, LRT English)
    "air alert", "air raid", "airspace alert", "air hazard alert", "air threat alert",
    "air danger alert", "drone threat warning", "drone warning", "air threat warning",
]
# Rdzenie „aplikacja / system” w złożeniach. Słowo z takim rdzeniem nie liczy się
# jako hasło alarmu („ohuteavitusrakendus” = aplikacja ostrzegawcza, „ohuteavitussüsteem”
# = system ostrzegania): to artykuł o narzędziu, nie ogłoszenie. Wycinane jest tylko
# samo złożenie, więc inne hasło w tym samym tytule nadal działa.
BALTIC_ALERT_THING_STEMS = ["rakendus", "süsteem", "lietotn", "sistēm", "programėl"]
# To samo po angielsku, gdzie narzędzie stoi osobnym słowem PO haśle: „air alert app”,
# „air raid warning system”. Hasło, po którym od razu pada jedno z tych słów, się nie
# liczy (13.11.2026 ERR News „Estonia developing Ukraine-inspired air alert app”).
BALTIC_ALERT_THING_NOUNS = ["app", "apps", "application", "applications",
                            "system", "systems"]
# Incydent powietrzny nad Bałtykiem dotyczy całego wybrzeża, nie tylko flanki
# wschodniej. Waga maleje z odległością od miejsca zdarzenia: podlaskie,
# warmińsko-mazurskie i pomorskie w pełni, zachodniopomorskie o połowę słabiej
# (Estonia leży od niego ~900 km).
BALTIC_TARGET_WEIGHTS = {"podlaskie": 1.0, "warmińsko-mazurskie": 1.0,
                         "pomorskie": 1.0, "zachodniopomorskie": 0.5}
BALTIC_TARGET_VOIVS = list(BALTIC_TARGET_WEIGHTS)
BALTIC_CRITICAL_KEYWORDS = [
    "airspace violation", "violated airspace", "airspace was violated",
    "airspace closed", "shot down a drone", "scrambled jets",
    "oro erdvės pažeid", "gaisa telpas pārkāp", "õhuruumi rikku",
]
BALTIC_AIR_KEYWORDS = [
    "airspace", "air space", "drone", "uav", "missile", "shahed", "air defence",
    "air defense", "oro erdv", "bepilot", "raket", "gaisa telp", "droon",
    "õhuruum", "military aircraft", "fighter jet", "jets",
]
BALTIC_EVENT_KEYWORDS = [
    "violat", "intercept", "shot down", "scrambl", "incursion", "crash", "fell",
    "explos", "struck", "entered", "closed", "alert", "debris",
]
BALTIC_EXCLUDE_KEYWORDS = ["exercise", "drill", "training", "anniversary",
                           "drone show", "festival", "pratyb", "mācīb", "õppus",
                           "delivery drone", "drone racing", "photo drone",
                           # 16.10.2026 (decyzja usera): w październiku 3 z 4 punktowanych
                           # „alarmów” z Bałtyku to nie były alarmy — informacja wyborcza (LV
                           # 02.10), test powiadomień (EE 14.10), ćwiczenia w szkole (LV 15.10).
                           # Na 66 tytułach z historii te rdzenie odcinają 5 wpisów, żadnego
                           # prawdziwego alarmu. „Szkoła” celowo poza listą: prawdziwy alarm
                           # bywa o zamkniętych szkołach.
                           "izmēģin", "vēlēšan", "testib", "testim", "testitakse",
                           "ruošia", "pasirengim", "pasiruoš", "rehearsal", "testing",
                           "test alert"]
# Komunikat kończący alarm nie jest kolejnym potwierdzeniem zagrożenia. Musi
# wyzerować odpowiadający mu aktywny kontekst (LSM/ERR często zmieniają tytuł
# i slug tego samego artykułu, zachowując jego numeryczny identyfikator).
BALTIC_CLEAR_KEYWORDS = [
    "alert over", "alert is over", "threat over", "threat is over",
    "warning over", "warning is over", "warning lifted", "alert lifted",
    "threat ended", "threat has ended", "danger has passed", "all clear",
    "no longer a threat", "cancelled", "canceled",
    # 01.01.2027 (przegląd historii): ERR News pisze czas teraźniejszy — „Defense Forces
    # lift drone threat warning for northeast Estonia” (22.11) i „…issue, lift drone threat
    # warning…” (21.11) szły jako ALARM, bo lista znała tylko „lifted”. LSM: „Possible air
    # threats in Latvia`s Balvi and Ludzas municipalities are over” (27.11).
    "lift drone", "lifts drone", "lift air", "lifts air", "lift the", ", lift ",
    "are over",
    # łotewski
    "apdraudējums noslēdzies", "apdraudējums beidzies", "brīdinājums atcelts",
    "draudi beigušies", "gaisa apdraudējums noslēdzies",
    # estoński
    "oht on möödas", "õhuoht on möödas", "ohu lõpp", "oht lõppenud",
    "ohuhoiatus tühistati", "ohuteade lõpetati",
    # litewski
    "pavojus baigėsi", "oro pavojus baigėsi", "perspėjimas atšauktas",
    "oro pavojus atšauktas", "oro pavojaus nebėra", "(balta)", "baltas signalas",
    "buvo skelbiamas oro pavojus", "atšauktas tikėtinas oro pavojus",
    # „Oro pavojus Lietuvoje atšauktas: …” — słowa rozdzielone, więc rdzeń
    # (BALTIC_CLEAR_CONTEXT pilnuje, że chodzi o powietrze albo alarm)
    "atšaukt", "atšauk", "lifted",
    # łotewski — LSM zmienia tytuł tego samego artykułu na „Beidzies…”
    "beidzies iespējamais gaisa telpas apdraudējums",
    "beidzies gaisa telpas apdraudējums", "brīdinājums atsaukts",
    # estoński
    "õhuhoiatus võeti maha", "ohu möödumisest", "ohuteavitus lõpetati",
    "drooniohtu ei tuvastatud",
    # Kaitsevägi ogłasza koniec słowami „häire lõpp” (kriis.ee, 19.09.2026)
    "häire lõpp", "häire on lõppenud", "õhuhäire lõppes",
]
# Samo „cancelled” czy „(balta)” to za mało: 02.09.2026 „Second round of
# Latvia's affordable housing programme cancelled” weszło jako odwołanie.
# Odwołanie musi dotyczyć powietrza albo alarmu.
# Relacja po fakcie („Dėl paskelbto oro pavojaus buvo stabdomi skrydžiai”) nie
# jest ogłoszeniem alarmu — 13.09.2026 taki tytuł wszedł jako alarm pół godziny
# po odwołaniu. Czas przeszły: LT „buvo”, LV „bija”, EE „oli”.
BALTIC_ALERT_PAST_MARKERS = ["buvo", "bija", "oli"]
# Artykuł O alarmach to nie ogłoszenie alarmu. 14.09.2026 „Po klausimų apie gyventojų
# perspėjimą, kariuomenės vadas sako, kad veikiama pagal išmėgintą sistemą” dostał
# 0,3 pkt, bo „oro pavoj” było tylko w zajawce. Alarm rozpoznajemy odtąd po TYTULE,
# a tytuł z rozmową, pytaniami czy krytyką odrzucamy.
BALTIC_DISCUSSION_MARKERS = [
    "klausim", " sako", "sakė", "kritik", "komentar", "interviu", "diskusij", "aiškina",
    "says", "said", "questions", "criticism", "interview", "debate", "explains",
    "saka", "jautājum", "skaidro", "ütles", "küsimus", "kriitik", "selgitab",
    # 14–15.09.2026: komentarze po nocnym alarmie na Litwie dawały 0,3 i 1,0 pkt
    # („Gaižauskas: nesutinku…”, „Oro pavojus naktį: neaišku, ar būtų atrakintos
    # priedangos”, „Juozas Olekas: turime visą spektrą priemonių”, „Estonian minister: …”)
    "neaišk", "nesutink", "įvertin", "reakcij", "neturėjome", "įstatym", "pasiruoš",
    # „ministerija:” (komunikat resortu o incydencie) zostaje — tylko osoba ministra
    "turime", "priemon", "ministras:", "ministrs:", "minister:", "a first for", "lessons", "pamok",
    # 22.09.2026 „Tartu mokyklas oro pavojui ruošia praktiškai: ko trūksta Lietuvos mokyklų
    # pasirengimui?” (15min.lt) zapaliło Litwę na czerwono — to tekst o przygotowaniach.
    "ruošia", "ruošias", "pasireng", "gatavīb", "sagatavo", "valmisolek", "ettevalmist",
    "preparedness", "prepare",
    # 11.11.2026 LRT „Oro pavojus, pagrobti vaikai ir automobilių rinka: mokiniai sprendė
    # suaugusiųjų problemas” (zadania uczniów) szło jako alarm. Samej szkoły nie bierzemy
    # (prawdziwy alarm bywa o zamkniętych szkołach) — „problem” w tytule to temat, nie meldunek.
    "problem",
]
# Incydent bałtycki ma się dziać nad krajami bałtyckimi. 14.09.2026 „Train carrying
# Estonian leaders crossed Ukraine border just before Russian drone strike” dało 1 pkt
# czterem województwom, choć atak był na Ukrainie.
BALTIC_FOREIGN_MARKERS = [
    "ukrain", "kyiv", "kiev", "kharkiv", "odesa", "lviv", "kijev", "kijiv",
    # 19.09.2026: „Saudo Arabijos sostinėje paskelbtas pirmasis oro pavojus po kovų
    # Jemene atsinaujinimo” (15min.lt) zapaliło Litwę na czerwono i dało 0,3 pkt
    # czterem województwom — litewska redakcja pisała o alarmie w Rijadzie.
    "saudo arabij", "saudi arab", "saūda arāb", "saudi araabia", "rijad", "riyadh",
    "jemen", "yemen", "jeemen", "hutl", "houthi",
    "izrael", "israel", "iisrael", "tel avi", "jeruzal", "jerusalem", "gaza", "gazos",
    "palestin", "iran", "irān", "teheran", "tehran",
    "libanas", "libanā", "lebanon", "sirij", "syria", "süüria", "damask",
    "maskv", "moscow", "moskva", "peterburg", "rostov", "krasnodar", "soči", "sotši",
    # alarm w Polsce opisujemy z RCB i RSO, a nie z litewskiej relacji o nim
    "lenkij", "polij", "poola", "poland",
    # 25.12.2026: ERR „Põhja- ja Baltimaad: julgeolekuriskide suurenemise eest
    # vastutab Venemaa” — opis mówił o naruszeniu przestrzeni FINLANDII („Soomele …
    # õhuruumi rikkumisega”), a lista znała Finlandię tylko po angielsku. Sąsiedzi
    # znad Bałtyku w językach LT/LV/EE i przymiotniki angielskie („Finnish airspace”).
    # Zatoka Fińska to akwen przy Estonii, nie zagranica — patrz BALTIC_SEA_AREA_PHRASES.
    "soome", "suomij", "somij", "finnish",
    "rootsi", "švedij", "svedij", "zviedrij", "swedish",
    "taani", "danij", "dānij", "danish",
    "saksa", "vokietij", "vācij", "vacij", "german",
    # bez estońskiego „norra”: po szwedzku „norra” to „północny” („norra Sverige”)
    "norvegij", "norvēģ", "norweg",
]
# Akwen obok kraju bałtyckiego nazwany od sąsiada. „Droon Soome lahe kohal” to
# zdarzenie przy Estonii, więc te frazy wycinamy przed szukaniem zagranicy.
BALTIC_SEA_AREA_PHRASES = [
    "soome lah", "soome laht", "gulf of finland", "somu līc", "somu lic",
    "suomijos įlank", "suomijos ilank", "riia lah", "rīgas līc", "rigas lic",
    "gulf of riga",
]
# Kategorie kanału RSS (25.12.2026). Spośród kanałów bałtyckich podaje je tylko
# ERR: „Välismaa” (zagranica), „Arvamus”/„Opinion” (publicystyka). LRT, 15min
# i LSM nie mają kategorii — dla nich nic się nie zmienia. Kategoria
# zagraniczna wyklucza zdarzenie w kraju KANAŁU. Artykuł z „Välismaa”, którego
# tytuł nazywa Łotwę („Läti andis öösel õhuohu hoiatused”), trafiał do Łotwy; od
# 01.01.2027 relacja redakcji z innego kraju bałtyckiego idzie tylko do dziennika
# (rss_media._baltic_entries, „relacja redakcji z innego kraju”).
BALTIC_FOREIGN_CATEGORIES = {"välismaa", "world"}
BALTIC_OPINION_CATEGORIES = {"arvamus", "opinion"}
# Wyjątek od powyższego: tytuł mówiący i o zagranicy, i o miejscu w kraju
# bałtyckim, to zwykle nasz alarm z zagranicznym kontekstem („Oro pavojus
# Vilniuje dėl smūgių Ukrainoje”). Stolice, większe miasta i formy nazwy kraju.
BALTIC_LOCAL_MARKERS = {
    "LT": ["lietuv", "vilni", "kaun", "klaipėd", "klaiped", "šiauli", "siauli",
           "panevėž", "paneve", "alytu", "marijampol", "utena", "telšia", "telsia",
           "taurag", "druskinink", "visagin", "kybart", "šalčinink", "salcinink",
           "trak", "elektrėn", "elektren", "jonav", "mažeiki", "mazeiki"],
    "LV": ["latvij", "latvia", "rīg", "riga", "daugavpil", "liepāj", "liepaj",
           "ventspil", "jelgav", "rēzekn", "rezekn", "jūrmal", "jurmal", "valmier",
           "ludz", "kārsav", "karsav", "jēkabpil", "jekabpil"],
    "EE": ["eesti", "estonia", "tallinn", "tartu", "narva", "pärnu", "parnu",
           "kohtla", "jõhvi", "johvi", "võru", "voru", "valga", "viljandi",
           "kuressaare", "saarema", "hiiumaa", "haapsalu", "rakvere"],
}
BALTIC_CLEAR_CONTEXT = [
    "air", "drone", "uav", "oro", "pavoj", "gaisa", "apdraud", "õhu", "droon",
    "ohu", "oht", "alert", "alarm", "warning", "threat",
]
# Odwołanie przychodzi zwykle jako NOWY tytuł starego artykułu, a data
# publikacji zostaje z chwili ogłoszenia (LRT: 13:08 → „nebėra (balta)” o 13:43).
# Dla odwołań patrzymy więc dalej wstecz niż dla nowych doniesień.
BALTIC_CLEAR_MAX_AGE_MIN = 6 * 60
# Alarm i incydent: tylko świeży wpis (15.09.2026 — ostrzej niż 45 min dla mediów PL)
# i bez oznak, że zdarzenie było wcześniej. Czas przeszły dnia („vakar”, „sekmadienį”)
# sprawdzamy po całych słowach tytułu i opisu, frazy angielskie po fragmencie.
BALTIC_MAX_AGE_MIN = 30
BALTIC_PAST_TIME_WORDS = [
    "vakar", "užvakar", "praėjusią", "praėjusį", "sekmadienį", "pirmadienį", "antradienį",
    "trečiadienį", "ketvirtadienį", "penktadienį", "šeštadienį", "savaitgalį",
    "aizvakar", "pagājušajā", "pagājušo", "svētdien", "pirmdien", "otrdien", "trešdien",
    "ceturtdien", "piektdien", "sestdien",
    "eile", "üleeile", "möödunud", "pühapäeval", "esmaspäeval", "teisipäeval", "kolmapäeval",
    "neljapäeval", "reedel", "laupäeval", "nädalavahetusel",
    # 25.12.2026: przymiotnik dnia („kolmapäevase õhuruumi rikkumisega” — „w związku
    # ze środowym naruszeniem”) i „wczorajszy” w odmianie; lista znała tylko „kolmapäeval”
    "eilne", "eilse", "eilsel", "eilset",
    "esmaspäevane", "esmaspäevase", "teisipäevane", "teisipäevase",
    "kolmapäevane", "kolmapäevase", "neljapäevane", "neljapäevase",
    "reedene", "reedese", "laupäevane", "laupäevase", "pühapäevane", "pühapäevase",
    "yesterday",
]
BALTIC_PAST_TIME_PHRASES = ["last night", "last week", "on sunday", "on monday", "on tuesday",
                            "on wednesday", "on thursday", "on friday", "on saturday",
                            "over the weekend", "earlier this week", "nedēļas nogalē",
                            # 01.01.2027 (przegląd historii): następstwa dawnego incydentu
                            # szły jako świeży incydent za 0,5–1,0 pkt — „Drone debris washes
                            # up on Estonia's beaches” (30.12, dwa razy), „Latvian armed forces
                            # outline reasons for multiple drone alerts” (11.11), „Controlled
                            # explosions destroy downed drone…” (15.08). Bez „was shot down”:
                            # „A drone was shot down over Latgale” bywa świeżą relacją.
                            "washes up", "wash up", "washed up", "outline reasons",
                            "reasons for", "more details", "details released",
                            "controlled explosion", "investigation"]
# Godzina zdarzenia w tekście („03.15 val.”, „plkst. 3:15”, „kell 3.15”, „at 03:15”)
# starsza niż tyle minut od teraz (czas bałtycki) = relacja po fakcie.
BALTIC_EVENT_TIME_MAX_MIN = 60
# ── Pozostali sąsiedzi: MD, RO, SK, CZ, SE, HU — od 03.10.2026, TRYB CIENIA ──
# Prośba użytkownika z 02.10.2026, po tym jak okazało się, że karta kraju
# działała (a raczej nie działała) tylko dla Litwy, Łotwy i Estonii.
#
# DLACZEGO ZERO PUNKTÓW NA START. Filtr bałtycki dochodził do dzisiejszego
# stanu przez dwa tygodnie poprawek na żywym ogniu: alarm w Rijadzie liczony
# jako alarm nad Litwą (19.09), tekst o przygotowaniach szkół w Tartu palący
# Litwę na czerwono (22.09), komentarze po nocnym alarmie w Wilnie dające
# 1,0 pkt przez cały dzień (14–15.09). Sześć nowych języków naraz to sześć
# nowych źródeł fałszywego alarmu — w językach, których nie czytamy codziennie.
# Dlatego te kraje wchodzą tak samo jak strefy rumuńskie i mapa.ua: zbierają
# sygnał, pokazują kartę na mapie, każdą decyzję zapisują w dzienniku
# obserwacji („baltic_media_decision”) i NIE DODAJĄ PUNKTÓW. Wagi niżej są
# policzone i gotowe; dopóki kraj jest w NEIGHBOUR_SHADOW, punkty wychodzą 0.
#
# RUMUNIA — decyzja usera 14.11.2026: zostaje NA STAŁE informacją bez punktów.
# Przez miesiąc 25 alarmów, wszystkie prawdziwe RO-Alert, ale Tulcza / Wyspa Węży
# (drony na porty Izmaił i Odessę) albo Jassy i Neamț — 400–800 km od Polski, kurs
# nie na nas. Waga w NEIGHBOUR_ALERT_COUNTRY_WEIGHTS zostaje tylko jako liczba
# „would_be” w dzienniku. Nie wyjmować RO z tego zbioru bez nowej decyzji.
NEIGHBOUR_SHADOW = {"MD", "RO", "SK", "CZ", "SE", "HU", "BG", "FI", "NO"}
NEIGHBOUR_COUNTRY_NAMES = {
    "MD": "Mołdawia", "RO": "Rumunia", "SK": "Słowacja",
    "CZ": "Czechy", "SE": "Szwecja", "HU": "Węgry",
    "BG": "Bułgaria", "FI": "Finlandia", "NO": "Norwegia",
}
# Po dwa kanały na kraj, jak przy Bałtyku: gdy jeden padnie albo przestanie
# podawać artykuły z datą, drugi zostaje. Wszystkie sprawdzone 03.10.2026 —
# kod 200, wpisy z datą, najnowszy z tego samego dnia. Gdzie jest nadawca
# publiczny, idzie pierwszy. Agerpres (RO) odpadł: 522. hirado.hu (HU): 500.
# ipn.md oddaje 200 bez wpisów — dokładnie tak wyglądał delfi.lt, który przez
# to świecił na zielono nad ślepą Litwą.
# Rozmiar kanalu ma znaczenie: pelny kanal digi24 to 454 kB, a kanal STVR
# 2,1 MB NA JEDNO POBRANIE. Przy odpytywaniu co minute byloby z tego 4 GB na
# dobe i 29 pobran na minute u wydawcow — dlatego Rumunia wchodzi przez dzial
# „actualitate" (55 kB), a slowacki nadawca publiczny odpada: jego jedyny
# dzialajacy kanal to te 2,1 MB. Zostaja agencja TASR i dzial krajowy Aktuality.
NEIGHBOUR_FEEDS = [
    ("https://www.digi24.ro/rss/actualitate", "RO"),  # najszybsi przy RO-Alert
    ("https://www.hotnews.ro/rss", "RO"),
    ("https://moldova1.md/rss", "MD"),                # TRM, nadawca publiczny
    ("https://www.zdg.md/feed/", "MD"),
    ("https://www.teraz.sk/rss/slovensko.rss", "SK"),  # TASR, agencja
    ("https://www.aktuality.sk/rss/domace/", "SK"),
    ("https://ct24.ceskatelevize.cz/rss", "CZ"),      # ČT24, nadawca publiczny
    ("https://www.irozhlas.cz/rss/irozhlas", "CZ"),   # Český rozhlas
    ("https://www.svt.se/nyheter/rss.xml", "SE"),     # SVT, nadawca publiczny
    ("https://api.sr.se/api/rss/program/83", "SE"),   # Sveriges Radio, Ekot
    ("https://telex.hu/rss", "HU"),
    ("https://hvg.hu/rss", "HU"),
    # 16.10.2026, tylko dziennik (NEIGHBOUR_JOURNAL_ONLY). Zmierzone tego dnia:
    # BNT 18,9 kB po gzip, Dnevnik 8,6, Yle 4,1, HS 15, NRK 8,6, NRK Troms og
    # Finnmark 6,9 — razem ok. 30 MB na dobę przy co trzecim cyklu. Odpadły:
    # BTA (99 kB bez kompresji), 24chasa (27 kB), NRK toppsaker (32 kB),
    # Iltalehti (30 kB bez kompresji), BNR (nie ma działającego kanału RSS).
    ("https://bntnews.bg/bg/rss/news", "BG"),          # BNT, nadawca publiczny
    ("https://www.dnevnik.bg/rss/", "BG"),
    ("https://yle.fi/rss/uutiset/tuoreimmat", "FI"),   # Yle, nadawca publiczny
    ("https://www.hs.fi/rss/tuoreimmat.xml", "FI"),
    ("https://www.nrk.no/nyheter/siste.rss", "NO"),    # NRK, nadawca publiczny
    ("https://www.nrk.no/tromsogfinnmark/siste.rss", "NO"),  # pogranicze z Kolą
]
# Odległość i wspólny kierunek zagrożenia. Słowacja i Węgry graniczą z Ukrainą,
# więc zdarzenie nad nimi znaczy, że coś przeszło przez tę samą ścianę co nad
# nami. Mołdawia i Rumunia to szlak szahedów nad Odessą i deltą Dunaju.
# Czechy leżą za nami, Szwecja za morzem — tam zdarzenie jest ciekawe, ale
# mówi o Polsce najmniej.
NEIGHBOUR_ALERT_COUNTRY_WEIGHTS = {
    "SK": 0.8, "MD": 0.5, "RO": 0.5, "HU": 0.5, "CZ": 0.3, "SE": 0.3,
    # Wstępne, nieużywane: te trzy kraje na razie nie trafiają nawet do fuzji.
    "FI": 0.3, "BG": 0.2, "NO": 0.2,
}
# Które województwa to w ogóle dotyczy. Alarm bałtycki świeci na północ,
# słowacki i węgierski na południe — wspólna lista czterech województw
# (BALTIC_TARGET_WEIGHTS) nie ma tu sensu.
NEIGHBOUR_TARGET_WEIGHTS = {
    "SK": {"podkarpackie": 1.0, "małopolskie": 1.0, "śląskie": 1.0,
           "świętokrzyskie": 0.5, "lubelskie": 0.5, "opolskie": 0.5},
    "HU": {"podkarpackie": 1.0, "małopolskie": 0.8, "śląskie": 0.5, "lubelskie": 0.5},
    "RO": {"podkarpackie": 1.0, "lubelskie": 0.8, "małopolskie": 0.5},
    "MD": {"podkarpackie": 1.0, "lubelskie": 1.0, "małopolskie": 0.5},
    "CZ": {"dolnośląskie": 1.0, "opolskie": 1.0, "śląskie": 1.0,
           "lubuskie": 0.5, "małopolskie": 0.5},
    "SE": {"pomorskie": 1.0, "zachodniopomorskie": 1.0, "warmińsko-mazurskie": 0.5},
    "FI": {"podlaskie": 1.0, "warmińsko-mazurskie": 1.0, "pomorskie": 0.5},
    "NO": {"pomorskie": 1.0, "zachodniopomorskie": 1.0},
    "BG": {"podkarpackie": 1.0, "lubelskie": 0.5, "małopolskie": 0.5},
}
# NAJWAŻNIEJSZY FILTR tej szóstki. Czeskie i słowackie media piszą o cudzej
# przestrzeni powietrznej częściej niż o własnej — pierwsze wyniki wyszukiwania
# 03.10.2026 to „Drony opět narušily dánský vzdušný prostor”, „V Litvě krátce
# platil vzdušný poplach”, „Ruské drony narušili poľský vzdušný priestor”,
# „Rumunsko oznámilo narušenie vzdušného priestoru”. Przy Bałtyku wystarczało
# „brak zagranicy w tytule ⇒ u siebie”, bo LRT pisze głównie o Litwie. Tutaj
# zasada jest odwrócona: tytuł MUSI nazwać miejsce w tym kraju, inaczej wpis
# nie jest sygnałem. Bez tego Czechy świeciłyby przy każdym zdarzeniu w Danii.
NEIGHBOUR_REQUIRE_LOCAL = {"MD", "RO", "SK", "CZ", "SE", "HU", "BG", "FI", "NO"}
# RO-Alert to jeden system na burze, powodzie, pożary i drony. Samo „mesaj
# RO-Alert” nic nie mówi o powietrzu, więc dla tych krajów ogłoszenie alarmu
# liczy się tylko razem ze słowem o powietrzu, dronie albo rakiecie.
NEIGHBOUR_ALERT_NEEDS_AIR = {"MD", "RO", "SK", "CZ", "SE", "HU", "BG", "FI", "NO"}
# Kraj, o którym MÓWI tytuł — dla par, które piszą o sobie w swoim języku:
# rumuńskie media o Mołdawii (ten sam język!), czeskie o Słowacji i odwrotnie.
# Grupy są rozdzielne: marker rumuński nie przeniesie zdarzenia na Szwecję.
NEIGHBOUR_COUNTRY_MARKERS = {
    "RO": ("român", "roman", "tulcea", "constanț", "dobrogea", "bucureșt", "bucurest"),
    "MD": ("moldov", "chișinău", "chisinau", "basarab", "transnistri", "tiraspol"),
    "SK": ("slovensk", "slováci", "slovaci", "bratislav", "košic", "kosic"),
    "CZ": ("česk", "cesk", "v čr", "praze", "praha", "brno", "brně"),
}
NEIGHBOUR_COUNTRY_GROUPS = [("RO", "MD"), ("SK", "CZ")]
# Te kanaly odpytujemy co tyle cykli RSS (3 x 60 s = 180 s). Nie ida
# co minute z dwoch powodow: w trybie cienia nie dodaja punktow, wiec
# sekundy nie maja znaczenia, a 441 kB na cykl to przy 60 s ponad
# 600 MB na dobe wyciagniete od cudzych redakcji za nic.
NEIGHBOUR_INTERVAL_MULT = 3

# ── Słownictwo sześciu języków ───────────────────────────────────────────────
# Wszystko potwierdzone na prawdziwych nagłówkach (wyszukiwanie 03.10.2026),
# nie wymyślone ze słownika. Formy z ogonkami i bez, bo nie każda redakcja
# pisze z diakrytykami.
NEIGHBOUR_ALERT_KEYWORDS = [
    # rumuński / mołdawski — RO-Alert i alarm powietrzny
    "ro-alert", "ro alert", "roalert", "avertizare ro-alert",
    "alertă aeriană", "alerta aeriana", "alarmă aeriană", "alarma aeriana",
    # słowacki i czeski — termin istnieje, choć systemu dla ludności nie ma
    "vzdušný poplach", "vzdusny poplach", "letecký poplach", "letecky poplach",
    # szwedzki
    "flyglarm", "luftlarm", "flyganfall",
    # węgierski
    "légiriadó", "legiriado", "légvédelmi riadó",
]
NEIGHBOUR_AIR_KEYWORDS = [
    # rumuński / mołdawski
    "spațiul aerian", "spatiul aerian", "spațiului aerian", "spatiului aerian",
    "dronă", "drona", "aeriană", "aeriene", "rachetă", "racheta",
    "ținte aeriene", "tinte aeriene", "țintă aeriană", "tinta aeriana", "f-16",
    # słowacki
    "vzdušný priestor", "vzdusny priestor", "vzdušného priestoru", "dron",
    "drony", "bezpilotn", "stíhač", "stihac", "letisko", "raketa",
    # czeski
    "vzdušný prostor", "vzdusny prostor", "vzdušného prostoru", "letiště", "letiste",
    # szwedzki
    "luftrum", "drönare", "dronare", "flygplats", "stridsflyg", "jaktplan",
    # węgierski
    "légtér", "legter", "légteré", "légterét", "drón", "repülőtér", "repuloter",
    "vadászgép", "vadaszgep",
]
NEIGHBOUR_EVENT_KEYWORDS = [
    # rumuński / mołdawski
    "a pătruns", "a patruns", "au pătruns", "au patruns", "a intrat", "au intrat",
    "închis", "inchis", "doborât", "doborat", "prăbușit", "prabusit", "căzut",
    "cazut", "a explodat", "ridicate de urgență", "ridicate de urgenta",
    "survolat", "încălcat", "incalcat", "detectat",
    # słowacki / czeski
    "narušil", "narušili", "narušily", "narušenie", "narušení", "narusil",
    "zostrelil", "sestřelil", "sestrelil", "uzavreli", "uzavreté", "uzavřeno",
    "uzavreno", "prenikol", "pronikl", "proniknul", "spadol", "spadl",
    "vzlietli", "vzlétl", "zasahoval", "poplach",
    # szwedzki
    "kränkt", "krankt", "kränkning", "stängd", "stangd", "stängde", "sköt ner",
    "skjutits ner", "intrång", "intrang", "observerades", "stoppades",
    # węgierski
    "megsértette", "megsertette", "megsértés", "lezárták", "lezartak", "lezárva",
    "lelőtték", "lelottek", "lezuhant", "behatolt", "riadó", "felszállt",
]
NEIGHBOUR_CRITICAL_KEYWORDS = [
    "spațiul aerian a fost închis", "spatiul aerian a fost inchis",
    "a pătruns în spațiul aerian", "a patruns in spatiul aerian",
    "narušil vzdušný priestor", "narušil vzdušný prostor",
    "kränkt svenskt luftrum", "megsértette a légteret", "megsertette a legteret",
]
NEIGHBOUR_EXCLUDE_KEYWORDS = [
    "exercițiu", "exercitiu", "aplicație militară", "simulare",
    "cvičenie", "cvičení", "cvicenie", "cviceni",
    "övning", "ovning", "flygövning", "gyakorlat", "hadgyakorlat",
    # pokazy i drony-zabawki: te same słowa, zupełnie inne zdarzenie
    "dronă de livrare", "drónshow", "dronshow",
]
NEIGHBOUR_CLEAR_KEYWORDS = [
    "alerta a fost ridicată", "alerta a fost ridicata", "alerta s-a încheiat",
    "alerta s-a incheiat", "fără pericol", "fara pericol", "spațiul aerian redeschis",
    "spatiul aerian redeschis", "a fost revocat", "poplach odvolaný", "odvolali poplach",
    "poplach skončil", "poplach skoncil", "poplach odvolán", "znovu otevřeno",
    "znovu otvorené", "faran över", "faran over", "larmet avblåst", "larmet avblast",
    "riadó véget ért", "riado veget ert", "feloldották", "feloldottak",
]
NEIGHBOUR_CLEAR_CONTEXT = [
    "aerian", "dronă", "drona", "rachet", "vzdušn", "vzdusn", "dron", "poplach",
    "luftrum", "drönare", "larm", "légtér", "legter", "riadó", "riado",
]
NEIGHBOUR_PAST_TIME_WORDS = [
    "ieri", "alaltăieri", "alaltaieri", "aseară", "aseara",
    "včera", "predvčerom", "predvčírom", "předevčírem", "minulý", "minulú",
    "igår", "igar", "förrgår", "forrgar", "förra", "forra",
    "tegnap", "tegnapelőtt", "tegnapelott", "múlt", "mult",
]
NEIGHBOUR_DISCUSSION_MARKERS = [
    # rumuński / mołdawski
    "a declarat", "declară", "interviu", "analiz", "comentar", "opinie",
    "ce se întâmplă dacă", "ce s-ar întâmpla",
    # słowacki / czeski
    "čo by sa dialo", "co by se stalo", "vysvetľuje", "vysvětluje", "komentár",
    "komentář", "rozhovor", "analýza", "analyza", "povedal", "řekl",
    # szwedzki
    "intervju", "analys", "kommentar", "säger", "sager", "sade",
    # węgierski
    "interjú", "interju", "elemzés", "elemzes", "vélemény", "velemeny",
    "mondta", "szerint",
]
# Tytuł mówiący o przestrzeni powietrznej CUDZEGO kraju. Lista długa, bo to
# właśnie treść większości takich artykułów w Pradze, Bratysławie i Budapeszcie.
NEIGHBOUR_FOREIGN_MARKERS = [
    # polski (o Polsce piszemy z RCB i RSO, nie z czeskiej relacji)
    "poľsk", "polsk", "polen", "lengyel", "polonia", "poloniei",
    # ukraiński i rosyjski kontekst
    "ukrajin", "ukrán", "ucrain", "rusk", "ryssland", "orosz", "rusesc", "rusă",
    # pozostali, o których te redakcje piszą najczęściej
    "dánsk", "dansk", "danmark", "dán", "danemarca", "dánie",
    "nemeck", "německ", "tyskland", "német", "germania",
    "litv", "litauen", "litván", "lituania", "lotyš", "lettland", "lett",
    "estón", "eston", "rumunsk", "románia",
    "maďarsk", "ungern",
    "norge", "norsk", "norvegia", "finland", "finsk", "finlanda",
]
# Miejsca, które przesądzają, że chodzi o TEN kraj. Stolica, większe miasta,
# bazy lotnicze i formy nazwy kraju.
NEIGHBOUR_LOCAL_MARKERS = {
    "RO": ["român", "roman", "tulcea", "galați", "galati", "constanț", "constant",
           "iași", "iasi", "suceava", "botoșani", "botosani", "bucureșt", "bucurest",
           "dobrogea", "brăila", "braila", "vaslui", "delta dunării", "delta dunarii",
           "mihail kogălniceanu", "mihail kogalniceanu", "fetești", "fetesti",
           "câmpia turzii", "campia turzii", "borcea", "sulina", "chilia"],
    "MD": ["moldov", "chișinău", "chisinau", "bălți", "balti", "cahul", "briceni",
           "ocnița", "ocnita", "florești", "floresti", "edineț", "edinet", "soroca",
           "orhei", "dubăsari", "dubasari", "transnistri", "tiraspol", "ungheni",
           "basarab", "raionul", "raioanele", "comrat", "găgăuzia", "gagauzia"],
    "SK": ["slovensk", "na slovensku", "slováci", "slovaci", "bratislav", "košic",
           "kosic", "prešov", "presov", "michalovc", "humenn", "vranov", "poprad",
           "žilin", "zilin", "sliač", "sliac", "kuchyň", "kuchyn", "malack",
           "trenčín", "trencin", "nitr", "banská bystric", "banska bystric",
           "ubľa", "ubla", "vyšné nemecké", "vysne nemecke"],
    "CZ": ["česk", "cesk", "v čr", "v cr", "praha", "praze", "pražsk", "prazsk",
           "ruzyn", "brno", "brně", "brne", "ostrav", "mošnov", "mosnov", "plzeň",
           "plzen", "pardubic", "náměšť", "namest", "čáslav", "caslav", "kbely",
           "karlovy vary", "liberec", "olomouc", "zlín", "zlin", "hradec králov",
           "hradec kralov", "vodochody"],
    "SE": ["svensk", "sverige", "stockholm", "arlanda", "bromma", "landvetter",
           "gotland", "visby", "karlskrona", "ronneby", "kallinge", "malmö",
           "malmo", "göteborg", "goteborg", "luleå", "lulea", "kallax", "såtenäs",
           "satenas", "uppsala", "norrköping", "norrkoping", "linköping",
           "linkoping", "skåne", "skane", "blekinge", "öland", "oland"],
    "HU": ["magyar", "magyarország", "magyarorszag", "budapest", "ferihegy",
           "kecskemét", "kecskemet", "pápa", "papa", "debrecen", "szeged",
           "szolnok", "záhony", "zahony", "nyírbátor", "nyirbator", "beregsurány",
           "beregsurany", "kelebia", "győr", "gyor", "miskolc", "pécs", "pecs",
           "szabolcs", "tisza"],
    # Bez krótkich rdzeni, które siedzą w zwykłych słowach: „oulu” jest
    # w „koulu” (szkoła), „salla” w „kassalla”, „sola” i „alta” w dziesiątkach
    # norweskich wyrazów. „въздушното ни пространство” to „nasza przestrzeń” —
    # tak bułgarskie MO pisało 08.08.2026 o dronie koło Kardam, bez nazwy kraju.
    "BG": ["българ", "въздушното ни простр", "софия", "варна", "варненск", "бургас",
           "добрич", "силистр", "русе", "кардам", "шабла", "каварн", "балчик",
           "крапец", "калиакра", "генерал тошево", "тутракан", "видин", "пловдив",
           "ямбол", "граф игнатиево", "безмер", "долна митрополия"],
    "FI": ["suome", "suomi", "helsin", "vantaa", "espoo", "porvoo", "kotka", "hamina",
           "virolah", "lappeenran", "imatra", "joensuu", "kuopio", "rovaniem",
           "ivalo", "sodankyl", "kajaani", "kuusamo", "savonlinna", "mikkeli",
           "turku", "tampere", "vaasa", "uusimaa", "uudenmaan", "uudellemaalle",
           "kymenlaak", "rissala", "pirkkala"],
    "NO": ["norsk", "norge", "noreg", "oslo", "gardermoen", "bergen", "stavanger",
           "trondheim", "bodø", "tromsø", "tromso", "kirkenes", "finnmark", "vardø",
           "vardo", "vadsø", "vadso", "sør-varanger", "sor-varanger", "hammerfest",
           "evenes", "ørland", "orland", "andøya", "andoya", "rygge", "bardufoss",
           "nordland", "svalbard", "kristiansand", "haugesund", "lofoten", "narvik",
           "harstad"],
}

# ── Bułgaria, Finlandia, Norwegia — od 16.10.2026, TYLKO DZIENNIK ────────────
# Prośba użytkownika z 16.10.2026, po atakach dronów na statki u wybrzeży
# Bułgarii i przy pytaniu o lukę między Rosją a Szwecją. To krok PRZED trybem
# cienia z 03.10: każda decyzja idzie do dziennika obserwacji
# („baltic_media_decision”), ale nic nie trafia do fuzji — ani karta, ani wpis
# w panelu sygnałów, ani zero punktów w historii. Powód: aplikacja nie zna
# jeszcze tych krajów (mapa nie ma ich konturów, okno „Źródła” i instrukcja ich
# nie opisują), a wpis „Obserwacja — Bułgaria” w panelu byłby zmianą widoczną
# dla ludzi bez wydania i bez dokumentacji. Gdy dziennik pokaże, że filtr się
# nie myli, przenosimy kraj do zwykłego trybu cienia (karta tak, punkty nie).
NEIGHBOUR_JOURNAL_ONLY = {"BG", "FI", "NO"}
# Słownictwo tych trzech języków trzymamy OSOBNO dla kraju kanału, a nie we
# wspólnych listach BALTIC_*. Wspólne listy czytają też Litwa, Łotwa i Estonia,
# które PUNKTUJĄ — a fińskie „drooni” to po estońsku dopełniacz od „droon”,
# norweskie „drone” trafia w angielskie tytuły LSM i ERR. Dopisanie tego do
# wspólnych list po cichu zmieniłoby punktację Bałtyku.
# Skąd słowa: prawdziwe nagłówki z 16.10.2026 i wcześniejszych zdarzeń —
# „Дрон навлезе във въздушното ни пространство край Кардам” (armymedia.bg,
# 08.08), „Epäilty ilmatilaloukkaus Virolahdella” i „Miehittämättömän lennokin
# epäillään loukanneen Suomen ilmatilaa” (defmin.fi, 03.05), vaaratiedote dla
# Uusimaa 15.05.2026 o dronach. Reszta ze znajomości języka, NIE sprawdzona na
# nagłówkach — dlatego właśnie zaczynamy od samego dziennika.
NEIGHBOUR_VOCAB = {
    "BG": {
        # BG-ALERT to, jak RO-Alert, system na wszystko — liczy się tylko ze
        # słowem o powietrzu (NEIGHBOUR_ALERT_NEEDS_AIR).
        "alert": ["въздушна тревога", "въздушна опасност", "bg-alert", "bg alert"],
        "air": ["въздушното пространство", "въздушно пространство", "дрон",
                "безпилот", "ракет", "изтребител", "летище", "миг-29"],
        "event": ["навлез", "навлязъл", "навлязл", "нарушен", "нарушиха", "наруши",
                  "свален", "сваля", "падна", "паднал", "взриви", "взрив", "засечен",
                  "засякоха", "прехван", "затвор", "вдигнат", "отломк", "удар"],
        "critical": ["навлезе в българското въздушно пространство",
                     "нарушение на въздушното пространство"],
        # „тест” — BG-ALERT testuje się zapowiadanymi seriami (02.06, 07–29.11);
        # tytuł o teście ma słowo alarmu i nie jest alarmem.
        "exclude": ["учение", "учения", "тренировка", "тест", "дрон шоу",
                    "доставка с дрон", "годишнин"],
        "clear": ["отбой", "опасността отмина", "тревогата е отменена",
                  "въздушното пространство е отворено"],
        "clear_context": ["дрон", "въздуш", "ракет", "тревог"],
        "past": ["вчера", "онзи", "снощи", "миналата", "миналия", "миналото"],
        "past_markers": ["беше", "имаше"],
        # 16.10.2026 kanały BG pełne były skutków ataku na „Chelsea 3”: śledztwo
        # prokuratury, zboże, NATO, „Moskwa twierdzi” — to nie zdarzenie teraz.
        "discussion": ["интервю", "анализ", "коментар", "мнение", "заяви", "каза",
                       "според", "разследва", "прокуратур", "досъдебно", "настоява",
                       "след атаки", "след нападени", "какво", "защо"],
        # 16.10.2026 24chasa: „Саудитска Арабия прехвана ракети и дронове над
        # Рияд” — dokładnie ten błąd, który 19.09 zapalił Litwę.
        "foreign": ["румъни", "констанц", "тулча", "галац", "украйн", "киев", "одес",
                    "измаил", "молдов", "турци", "истанбул", "гърци", "сърби",
                    "саудит", "рияд", "израел", "иран", "полша", "литва", "латви",
                    "естони", "дания", "германи", "финланд", "швеци", "норвеги"],
    },
    "FI": {
        # Vaaratiedote wychodzi też przy pożarach i wyciekach chemikaliów, więc
        # sam liczy się tylko ze słowem o powietrzu (NEIGHBOUR_ALERT_NEEDS_AIR).
        "alert": ["ilmahälytys", "ilmahalytys", "vaaratiedote", "yleinen vaaramerkki",
                  "fi-alert"],
        "air": ["ilmatila", "lennok", "miehittämätön", "miehittamaton", "ohjus",
                "hävittäjä", "havittaja", "lentoasema", "lentokenttä", "lentokentta",
                "ilmapuolustus", "rajoitusalue"],
        "event": ["loukka", "loukann", "ammuttiin", "pudotettiin", "putosi", "syöksyi",
                  "havait", "havainto", "suljett", "räjäh", "rajah", "tunkeutui",
                  "harhautu", "torjut"],
        "critical": ["ilmatilaloukkau", "loukannut suomen ilmatilaa",
                     "loukanneen suomen ilmatilaa"],
        "exclude": ["harjoitu", "sotaharjoitu", "vaaramerkin koe", "droonishow",
                    "valoshow"],
        "clear": ["vaara ohi", "vaaratilanne ohi", "vaaratiedote on peruttu",
                  "vaaratiedote peruttu", "purettu", "kumottu"],
        "clear_context": ["ilmatila", "ilmahäly", "droon", "lennok", "vaara"],
        "past": ["eilen", "toissapäivänä", "viime", "viikonloppuna", "sunnuntaina",
                 "maanantaina", "tiistaina", "keskiviikkona", "torstaina",
                 "perjantaina", "lauantaina"],
        "discussion": ["haastattelu", "analyysi", "kommentti", "kolumni", "sanoo",
                       "mielestä", "arvioi", "selittää", "pääkirjoitus", "miksi",
                       "kysymys"],
        "foreign": ["kiova", "viron", "virossa", "latvia", "liettua", "puolan",
                    "puolassa", "tanska", "ruotsi", "norja", "saksa", "romania",
                    "moldova", "venäjällä"],
    },
    "NO": {
        # Nødvarsel (komórkowy) to także ostrzeżenia o pogodzie i powodzi.
        "alert": ["flyalarm", "luftalarm", "nødvarsel", "nodvarsel", "flyangrep"],
        "air": ["luftrom", "droner", "missil", "kampfly", "jagerfly", "f-35",
                "flyplass", "lufthavn", "ubemannet", "luftvern", "luftforsvar"],
        "event": ["krenk", "skutt ned", "styrtet", "stengt", "observert",
                  "avskåret", "avskjær", "eksplo", "trengte inn", "identifiser",
                  "angrep"],
        "critical": ["krenket norsk luftrom", "krenkelse av norsk luftrom",
                     "stengte luftrommet"],
        "exclude": ["øvelse", "ovelse", "trening", "droneshow", "dronelevering",
                    "testvarsel", "test av nødvarsel"],
        "clear": ["faren er over", "avblåst", "avblast", "gjenåpnet", "åpnet igjen"],
        "clear_context": ["luft", "drone", "alarm", "varsel", "fly"],
        "past": ["forrige", "søndag", "mandag", "tirsdag", "onsdag", "torsdag",
                 "fredag", "lørdag"],
        "past_phrases": [" i går", "i helgen", "forrige uke"],
        "discussion": ["analyse", "sier", "mener", "hvorfor", "ekspert", "debatt",
                       "slik"],
        "foreign": ["sverige", "svensk", "estland", "latvia", "romania", "moldova",
                    "i russland"],
    },
}
# Rumuński (MD i RO, 14.11.2026). Przegląd 90 tytułów mołdawskich z miesiąca: obok
# prawdziwych przelotów dronów i rakiet jako karty „Obserwacja MD” szły reakcje MSZ
# (nota protestacyjna, wezwanie ambasadora, wydalenie dyplomaty), statystyki („încălcat
# de 67 de ori în 2026”, „al 95-lea caz”), felietony („Editorial/”, „Alina Radu/”),
# infografiki, zakupy ciężarówek i przeloty paralotni. Na mapie to szum.
_VOCAB_RO = {
    "discussion": ["notă de protest", "convocat", "expulzat", "persona non grata",
                   "condamnă", "expertiz", "infografic", "editorial", "reacți",
                   "mesajul", " despre ", "ce indică", "negocier", "legislați"],
    "exclude": ["motoparapant", "parapant", "camioane", "adăposturile"],
}
NEIGHBOUR_VOCAB["MD"] = _VOCAB_RO
NEIGHBOUR_VOCAB["RO"] = _VOCAB_RO
# Wzorce publicystyki w tytule (na małych literach), dla kanałów tych krajów:
# statystyka, przedział dat i „Autor/ ” jako rubryka. Znaczniki pilnych wiadomości
# z ukośnikiem („ULTIMA ORĂ/”, „UPDATE/”) zostają ogłoszeniami. Celowo BEZ „cytat na
# początku” i „al N-lea caz”: pierwszy zdejmował prawdziwy „„Posibilă incursiune de
# drone”. Nouă alertă aeriană … RO-Alert în Tulcea”, drugi „O nouă survolare … Ministrul
# Apărării: „Este al 95-lea caz”” (nowy przelot).
NEIGHBOUR_DISCUSSION_PATTERNS = {
    c: [r"\b\d+ (?:de )?ori\b", r"\b(?:din|în) 20\d\d\b", r"\bîntre \d+\s*[-–]\s*\d+ "]
    for c in ("MD", "RO")}
NEIGHBOUR_NEWS_TAGS = {"ultima oră", "ultima ora", "update", "live text", "live",
                       "foto", "video", "exclusiv", "breaking", "doc"}
NEIGHBOUR_TAG_COUNTRIES = {"MD", "RO"}

# Listy bałtyckie obsługują od 03.10.2026 wszystkich sąsiadów. Nazwy zostają
# z przedrostkiem BALTIC_, bo tak nazywają się typy zdarzeń w historii
# („baltic_alert”, „baltic_context”, „baltic_clear”) i zmiana nazwy
# zostawiłaby dwanaście godzin historii nie do odczytania. Scalenie w jednym
# miejscu, żeby było widać, co dokładnie doszło.
BALTIC_ALERT_KEYWORDS += NEIGHBOUR_ALERT_KEYWORDS
BALTIC_AIR_KEYWORDS += NEIGHBOUR_AIR_KEYWORDS
BALTIC_EVENT_KEYWORDS += NEIGHBOUR_EVENT_KEYWORDS
BALTIC_CRITICAL_KEYWORDS += NEIGHBOUR_CRITICAL_KEYWORDS
BALTIC_EXCLUDE_KEYWORDS += NEIGHBOUR_EXCLUDE_KEYWORDS
BALTIC_CLEAR_KEYWORDS += NEIGHBOUR_CLEAR_KEYWORDS
BALTIC_CLEAR_CONTEXT += NEIGHBOUR_CLEAR_CONTEXT
BALTIC_PAST_TIME_WORDS += NEIGHBOUR_PAST_TIME_WORDS
BALTIC_DISCUSSION_MARKERS += NEIGHBOUR_DISCUSSION_MARKERS
BALTIC_FOREIGN_MARKERS += NEIGHBOUR_FOREIGN_MARKERS
BALTIC_LOCAL_MARKERS.update(NEIGHBOUR_LOCAL_MARKERS)
BALTIC_COUNTRY_NAMES.update(NEIGHBOUR_COUNTRY_NAMES)
