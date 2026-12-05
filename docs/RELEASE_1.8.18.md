# Wydanie 1.8.18 — punktacja RCB bez podwójnego liczenia, spóźnione alerty RCB, mniej komunikatów „duży ruch”

versionCode 149, versionName 1.8.18. 5 grudnia 2026. Wspólny numer dla Androida i iPhone'a.

<!-- zmiany -->
- Alert RCB 2. i 3. stopnia dodaje do pozostałych sygnałów najwyżej 1,5 pkt, ale wynik nie spada poniżej jego wagi. Dotąd ten sam dron liczył się dwa razy: raz z naszych danych, raz z alertu.
- Alert RCB, który dotarł do nas z opóźnieniem (np. tylko przez gov.pl), w powiadomieniu podaje godzinę wysłania i nie ponawia czerwonego, który już trwa.
- Rzadziej pojawia się komunikat „duży ruch na serwerze”: gdy przeciążony jest Cloudflare, a nie nasz serwer, aplikacja od razu pyta ponownie.
- Źródła: PERUN jako zapasowe źródło w trybie testowym — porównywany z NEPTUN-em, bez wpływu na mapę i alarmy.
- Polityka prywatności z 3 grudnia 2026 opisuje nagrywanie własnej trasy w GROCIE i to, kiedy aplikacja czyta lokalizację.
<!-- /zmiany -->

## Punktacja alertu RCB

RCB wysyła trzy rodzaje komunikatu, które ważą u nas 1,5, 3 i 4,5 pkt. Alert 2. i 3. stopnia zwykle opisuje te same drony, które już widzimy w danych — pełna suma liczyła je dwa razy (4 grudnia 2026 lubelskie miało 14,0 pkt). Teraz:

- alert 2. i 3. stopnia dodaje do pozostałych sygnałów najwyżej 1,5 pkt,
- ale wynik województwa lub powiatu nie jest niższy niż waga alertu — gdy drony odlecą, alert nadal trzyma poziom,
- alert 1. stopnia („sytuacja jest monitorowana”) dodaje się jak dotąd.

Przeliczenie archiwum z 5 listopada – 5 grudnia 2026 tymi zasadami: te same powiadomienia co dotąd, żaden żółty ani czerwony nie zaczyna się później ani nie kończy wcześniej; najwyższy wynik lubelskiego spada z 14,0 do 11,0 pkt. W panelu Sygnały alert pokazuje swój faktyczny wkład, z podpowiedzią.

## Spóźnione alerty RCB

4 grudnia 2026 alert 3. stopnia z SMS-a o 21:11 nie trafił do RSO, a na gov.pl pojawił się ok. 21:25. Strażnik przeczytał go o 21:26 i ponowił czerwony w 9 miejscach, gdy ludzie mieli już syreny. Teraz:

- serwer odczytuje z artykułu godzinę wysyłki („Aktualizacja – godz. 21:11”),
- punkty takiego alertu liczą się od godziny wysyłki, nie od chwili odczytu,
- alert spóźniony o ponad 5 minut nie ponawia czerwonego tam, gdzie już trwa,
- gdy zapala nowy alarm, pierwsza linia powiadomienia brzmi „RCB wysłało alert o 21:11 — dotarł do nas 16 min później”.

Przy okazji poprawione: listy powiatów z gov.pl nie rozpoznawały zapisu „godz.” i dostawały godzinę odczytu.

## Komunikat „duży ruch na serwerze”

Przy nalocie 4 grudnia 2026 komunikat pojawiał się co 2–3 minuty, choć nasz serwer był obciążony w kilku procentach. Przyczyna: odpowiedź 503 z kodem 1200 od Cloudflare („Cache connection limit”) — przy alarmie stan zmienia się co kilka sekund i tysiące telefonów czekało w kolejce na brzegu na tę samą nową wersję. Cloudflare oddał tego dnia 271 893 takich odpowiedzi.

Teraz aplikacja odróżnia odmowę Cloudflare od odmowy naszego serwera. Po odmowie Cloudflare od razu pyta o adres, który Cloudflare ma zawsze w pamięci, a komunikat pokazuje dopiero po trzech odmowach z rzędu. Odmowa naszego serwera działa jak dotąd. Strona straznik.eu ma tę poprawkę od 5 grudnia 2026; aplikacje dostają ją z tym wydaniem.

## PERUN

PERUN (perunsys.pl) to zapasowe źródło obiektów powietrznych. Na razie działa w trybie testowym: serwer zapisuje jego dane i porównuje je z NEPTUN-em, ale niczego z niego nie rysuje na mapie i nie liczy z niego punktów. Okna „Źródła mapy” i „Źródła danych” wymieniają go z odnośnikiem.

## Serwer

- Połączenia WebSocket pod adresem innym niż `/ws` są zamykane od razu (zostawiały ślad błędu w dzienniku).
- Wspólny wzór godziny z nagłówka aktualizacji RCB dla punktów i list powiatów.
