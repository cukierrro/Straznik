# Wydanie 1.8.23 — z ekranu czerwonego alarmu prosto do miejsca schronienia

versionCode 154, versionName 1.8.23. Grudzień 2026. Wspólny numer dla Androida i iPhone'a.

<!-- zmiany -->
- Czerwony alarm na zablokowanym telefonie: po „POTWIERDZAM” można od razu wybrać „Gdzie się schronić”, „Obserwuj mapę” albo „Jestem w bezpiecznym miejscu”.
- Po potwierdzeniu alarmu i przejściu do aplikacji syrena nie włącza się drugi raz.
- GROTA: wiersze na liście „Najbliższe punkty” nie nachodzą już na siebie.
<!-- /zmiany -->

## Czerwony alarm na zablokowanym telefonie (Android)

Do 1.8.22 ekran mówił „przejdź do miejsca schronienia”, a po potwierdzeniu po prostu się zamykał. GROTĘ trzeba było otworzyć samemu. W otwartej aplikacji taki wybór już był.

- Wybór pojawia się dopiero po „POTWIERDZAM”, u góry ekranu. Dopóki gra syrena, jest jeden duży przycisk wyciszenia.
- O odblokowanie telefon prosi dopiero po wybraniu GROTY albo mapy. Cofnięcie wraca do wyboru.
- Gdy alarm dotyczy zapisanego miejsca z dokładną lokalizacją, aplikacja pyta „Jestem tu (Dom)” albo „Jestem gdzie indziej”. W pozostałych przypadkach GROTA pyta o pozycję. GPS nie włącza się sam.
- Nazwy zapisanych miejsc nie pokazują się na zablokowanym ekranie.
- Wybór znika sam po 15 minutach.

## Jedna syrena zamiast dwóch (Android)

Po przejściu z ekranu alarmu do aplikacji przycisk „Otwórz mapę i szczegóły” włączał syrenę drugi raz, bo aplikacja oceniała poziom od nowa. Teraz przez 10 minut od potwierdzenia ten sam stan nie włącza jej ponownie. Nowy alarm z serwera dzwoni zawsze, a alarm testowy niczego nie wycisza.
