# Wydanie 1.8.19 — własna głośność syreny, alarmy w języku aplikacji, nowy wykaz GROTY

versionCode 150, versionName 1.8.19. 7 grudnia 2026. Wspólny numer dla Androida i iPhone'a.

<!-- zmiany -->
- Android: nowy suwak „Głośność syreny Strażnika” (0–100%) w ustawieniach dźwięku. Strażnik nie przestawia już głośności „Alarmy” w Androidzie, więc budzik zostaje taki, jaki ustawiono.
- Alarm przychodzi w języku aplikacji (angielski, ukraiński): tytuł, główne zdanie, „co zrobić” i przyciski. Powody (tytuły sygnałów) oraz nazwy województw i powiatów zostają po polsku.
- GROTA: wykaz punktów schronienia PSP z 7 grudnia 2026 — 89 179 punktów.
<!-- /zmiany -->

## Głośność syreny Strażnika (Android)

Suwak „Alarmy” w Androidzie jest wspólny dla budzika i Strażnika. Do 1.8.18 czerwony alarm podnosił go co najmniej do połowy, a po ściszeniu syreny ściszał się też budzik (zgłoszenie z opinii w Google Play). Teraz:

- w <kbd>Ustawienia</kbd> → <kbd>Dźwięk i godziny ciszy</kbd>, pod wyborem „Czerwony alarm”, jest suwak 0–100% co 1%;
- na ekranie alarmu syrena gra dokładnie na ustawionym poziomie, względem głośności „Alarmy”;
- przy banerze (telefon w użyciu) dźwięk odtwarza Android z kanału powiadomień, którego głośności aplikacja nie może zmienić — dlatego baner gra najbliższy niższy z poziomów 100, 75, 50 i 25% (poniżej 25% gra 25%, bo cichszego nie ma);
- 0% wycisza samą syrenę: pełny ekran i wibracja zostają, jak przy „Tylko wibracja”;
- Strażnik nie przestawia już głośności „Alarmy”. Wyjątki, oba z przywróceniem po alarmie: „Alarmy” ustawione na zero (na czas alarmu ok. ¼) oraz świadomie włączona opcja „Czerwony alarm zawsze na pełnej głośności”;
- przy niskiej głośności „Alarmy” ustawienia ostrzegają, że syrena zagra cicho;
- pionowe przewijanie ustawień palcem, który zaczął na suwaku, nie zmienia głośności.

Sprawdzone na emulatorze Pixel 7 (Android 16): przy 40% odtwarzacz gra z −16 dB, a „Alarmy” zostają na 6/7; przy 0% alarm przychodzi samą wibracją. Na iPhonie suwaka nie ma — głośnością alarmu steruje tam system.

## Alarmy w języku aplikacji

Serwer dokłada do alarmu dane (rodzaj komunikatu i liczby), a telefon składa z nich tekst w języku wybranym w aplikacji. Polski telefon pokazuje tekst serwera jak dotąd. Każdy błąd składania kończy się polskim tekstem z serwera — alarm nigdy nie przychodzi pusty.

Zaraz po aktualizacji, dopóki nowa wersja nie zostanie raz otwarta, alarmy przychodzą jeszcze po polsku. Tak samo alarm rodzaju, którego zainstalowana wersja jeszcze nie zna.

## GROTA

Wykaz punktów schronienia PSP z 7 grudnia 2026: 89 179 punktów (było 89 157). Wobec 30 listopada: 415 nowych, 393 usunięte (korekty PSP), 461 zmian adresu, położenia lub dostępności; 124 punkty przeniesione. Instrukcja GROTY PL/EN/UK ma nową datę wykazu, liczby i zrzuty.

## Budowanie i zależności

- Pliki strony do APK kopiuje teraz `scripts/przygotuj_www_android.ps1` (lustro `frontend/`, GROTA, sprawdzenie wyniku). Stary skrypt pomijał `push-teksty.json`.
- npm (Android): `minimatch` 11.0.10 i `glob` 14.0.7 (alert OSV GHSA-3924-r96c-gp9w).
