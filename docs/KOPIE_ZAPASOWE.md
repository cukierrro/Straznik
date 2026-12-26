# Kopie zapasowe Strażnika

Od 13.09.2026. Wcześniej nie było żadnej kopii.

## Jak działa

| Gdzie | Co | Kiedy |
|---|---|---|
| VPS `/var/backups/straznik/` | `straznik-RRRRMMDD-GGMM.tar.zst` | co 6 h (00:17, 06:17, 12:17, 18:17 UTC), `/etc/cron.d/straznik-backup` |
| Ten komputer `Dokumenty\Straznik-kopie\` | te same pliki | codziennie i przy logowaniu — zadanie „Straznik - kopie zapasowe” |

Przechowywanie: wszystkie z 48 h, jedna dziennie przez 30 dni, jedna tygodniowo
przez 90 dni, jedna miesięcznie przez rok — około 57 kopii po kilka MB.

W kopii: spójna baza `straznik.db` (sprawdzona `PRAGMA integrity_check`),
`obserwacje.db`, pliki stanu stref i alertów, `MANIFEST.json` z liczbą sygnałów
i subskrypcji oraz **`sekrety.tar.gpg`** — zaszyfrowany **cały układ serwera**:

- `vapid.json`, `fcm-service-account.json`, `backend/.env`,
- obie usługi (`straznik.service`, `straznik-reader.service`), dwa łączniki tunelu
  (`straznik-tunnel.service`, od 02.12.2026 także `straznik-tunnel2.service`)
  i dozorca (`straznik-watchdog.service` + `.timer`),
- nakładki z `*.service.d/` wszystkich czterech usług (do 02.12.2026 tylko
  `straznik.service.d/`) — w tym `rola.conf`, który decyduje, że główny proces jest
  **writerem**, i utwardzenie readera,
- `cloudflared-config.yml` (kierowanie po ścieżkach) i poświadczenia tunelu,
- `cron-straznik-backup`, czyli harmonogram samych kopii.

Do 20.09.2026 był tu **jeden** plik usługi. Po rozbiciu na dwa procesy sama baza nie
wystarcza: odtworzona leżałaby na maszynie, do której nikt nie trafi, bo domena nie
wie, dokąd kierować. Odtwarzanie ma być przepisaniem plików, nie składaniem układu
z pamięci.

**Szyfrowanie sekretów (od 17.09.2026, audyt bezpieczeństwa).** Kopia sekretów jest
szyfrowana kluczem publicznym `/opt/straznik/kopie-klucz-publiczny.asc`. Klucz
prywatny („Straznik kopie”) jest tylko u autora, chroniony hasłem — nie na VPS. Klucz
FCM pozwala wysłać powiadomienie do wszystkich telefonów, więc skradziona kopia bez
klucza prywatnego nie może posłużyć do fałszywego alarmu. Baza i pliki stanu nie są
szyfrowane, żeby dało się je odtworzyć także bez klucza. Bez pliku klucza publicznego
skrypt zapisuje sekrety jawnie (jak przed 17.09) i ustawia `secrets_encrypted: false`.
Kopie sprzed włączenia szyfrowania nadal zawierają sekrety jawnym tekstem.

Nie wrzucać kopii do repozytorium ani nie wysyłać dalej.

Stan ostatniej kopii: `curl -s http://127.0.0.1:40141/api/health` na VPS → `backup`
(`stale: true`, gdy ostatnia kopia jest starsza niż 7 h; publiczny `/api/health`
od 17.09 zwraca tylko `{"ok": true}`). Log na VPS:
`/var/log/straznik-backup.log`, na komputerze: `Straznik-kopie\pobieranie.log`.

## Odtworzenie

1. Wybrać kopię (najnowsza sprzed awarii) i skopiować ją na VPS, jeśli jej tam nie ma.
2. Na VPS:

   ```bash
   systemctl stop straznik straznik-reader
   mkdir -p /tmp/odtw && tar --zstd -xf /var/backups/straznik/straznik-RRRRMMDD-GGMM.tar.zst -C /tmp/odtw
   cat /tmp/odtw/straznik/MANIFEST.json
   cp /tmp/odtw/straznik/straznik.db /opt/straznik/backend/data/straznik.db
   rm -f /opt/straznik/backend/data/straznik.db-wal /opt/straznik/backend/data/straznik.db-shm
   cp /tmp/odtw/straznik/{pansa_seen.json,zones_since.json,official_alerts_seen.json} /opt/straznik/backend/data/
   ```

   Sekrety rozszyfrować NA KOMPUTERZE z kluczem prywatnym (nie kopiować klucza na VPS),
   w Git Bash:

   ```bash
   gpg -d sekrety.tar.gpg > sekrety.tar      # zapyta o hasło klucza „Straznik kopie”
   ```

   wgrać `sekrety.tar` na VPS do `/tmp/odtw/` (np. `scp -P <port SSH> … <serwer>:/tmp/odtw/`; adres i port w ~/.straznik/vps.json), a po odtworzeniu usunąć
   go z obu miejsc. Na VPS:

   ```bash
   tar -xf /tmp/odtw/sekrety.tar -C /tmp/odtw/straznik
   cp /tmp/odtw/straznik/{vapid.json,fcm-service-account.json} /opt/straznik/backend/data/
   cp /tmp/odtw/straznik/.env /opt/straznik/backend/.env
   chown root:straznik /opt/straznik/backend/.env && chmod 640 /opt/straznik/backend/.env
   chmod 600 /opt/straznik/backend/data/vapid.json /opt/straznik/backend/data/fcm-service-account.json
   systemctl start straznik straznik-reader
   ```

   Gdy odtwarzasz na **pustej maszynie**, z tej samej paczki wgraj też układ usług
   (nazwy w archiwum są spłaszczone, stąd `--`):

   ```bash
   cp /tmp/odtw/straznik/straznik*.service /tmp/odtw/straznik/straznik-watchdog.timer /etc/systemd/system/
   for f in /tmp/odtw/straznik/*.service.d--*.conf; do
       n="${f##*/}"; mkdir -p "/etc/systemd/system/${n%%--*}"
       cp "$f" "/etc/systemd/system/${n%%--*}/${n#*--}"
   done
   mkdir -p /etc/cloudflared-straznik /root/.cloudflared
   cp /tmp/odtw/straznik/cloudflared-config.yml /etc/cloudflared-straznik/config.yml
   for f in /tmp/odtw/straznik/cloudflared-poswiadczenia-*; do
       cp "$f" "/root/.cloudflared/${f##*poswiadczenia-}"
   done
   chmod 600 /root/.cloudflared/*.json
   cp /tmp/odtw/straznik/cron-straznik-backup /etc/cron.d/straznik-backup
   systemctl daemon-reload && systemctl enable --now straznik straznik-reader straznik-tunnel straznik-tunnel2 straznik-watchdog.timer
   ```

   Od 14.09.2026 usługa działa jako użytkownik `straznik` (audyt D9). Właściciela
   plików w `data/` poprawia sama przy starcie (`ExecStartPre` w drop-inie), ale `.env`
   leży poza `data/` i musi być czytelny dla grupy `straznik`.

3. Sprawdzić `/api/health` (u **writera**, port 40141) i czy strona pokazuje mapę.
   Od rozbicia 20.09.2026 stronę podaje reader z portu 40142, a tunel kieruje do
   writera tylko `^/ws$`, `^/api/push/` i `^/api/health` — jeśli po odtworzeniu zapis
   na powiadomienia albo monitoring zwracają dziwne rzeczy, sprawdź najpierw te ścieżki.

`vapid.json` jest najważniejszy: bez tych samych kluczy żadna zapisana subskrypcja
powiadomień w przeglądarce nie zadziała i każdy musiałby włączyć je od nowa.

Na nowym VPS trzeba jeszcze sklonować repozytorium do `/opt/straznik`, utworzyć
`backend/.venv`, wgrać `straznik.service` z kopii, utworzyć użytkownika
(`useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin straznik`),
skopiować `scripts/systemd/straznik-d9-hardening.conf` do
`/etc/systemd/system/straznik.service.d/d9-hardening.conf` (`systemctl daemon-reload`)
i ponownie skonfigurować tunel Cloudflare.

Kopia z przed 17.09.2026 ma sekrety jawnie (bez `sekrety.tar.gpg`) — wtedy wystarczy
`cp /tmp/odtw/straznik/{vapid.json,fcm-service-account.json} …` jak wyżej, bez gpg.

Utrata klucza prywatnego „Straznik kopie” nie blokuje odtworzenia bazy. Klucz FCM
wygenerujesz od nowa w konsoli Firebase (konto serwisowe), a VAPID — nowy klucz oznacza,
że użytkownicy przeglądarki muszą włączyć powiadomienia ponownie. Kopię klucza
prywatnego trzymaj poza tym komputerem (menedżer haseł albo pendrive).

Na Windows kopię rozpakowuje wbudowany tar (tar z Git Bash nie zna zstd):
`C:\Windows\System32\tar.exe -xf straznik-RRRRMMDD-GGMM.tar.zst -C <katalog>`.
Odtworzenie sprawdzone 13.09.2026: `integrity_check` ok, 1088 sygnałów, 175 subskrypcji.
Sprawdzone ponownie 20.09.2026 z najnowszej kopii: `integrity_check` ok, liczby z bazy
zgodne z `MANIFEST.json` co do sztuki (1811 sygnałów, 1298 subskrypcji, 718 migawek),
dane aktualne na moment kopii. Zaszyfrowana paczka sekretów rozpakowana kluczem
tymczasowym — 14 plików, cały układ; produkcyjne kopie nietknięte.

Od 26.12.2026 do zaszyfrowanej paczki trafiają też pliki innych usług z tej samej
maszyny, wskazane w `/etc/straznik-backup/dodatkowe.txt` na serwerze (wzorce glob,
jeden na linię; listy nie ma w repozytorium). W `sekrety.tar` mają nazwy
`dodatkowe--<ścieżka z „--” zamiast „/”>` — przy odtwarzaniu każdy plik wraca na
ścieżkę zapisaną w nazwie. Ich liczba jest w `MANIFEST.json` (`extra_files`).

Kopia na VPS działa z najniższym priorytetem (`nice`/`ionice`), żeby kompresja
nie konkurowała z serwerem w trakcie ataku.

## Czego te kopie NIE obejmują

Klucza podpisu aplikacji `android-app/android/straznik-release.jks` i haseł
z `keystore.properties`. Leżą tylko na tym komputerze. Utrata klucza oznacza,
że nie da się wydać aktualizacji istniejącym użytkownikom — trzymaj kopię
w menedżerze haseł albo na dysku zewnętrznym.
