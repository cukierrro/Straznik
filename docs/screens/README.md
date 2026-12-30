# Guide screenshots — release 1.8.29 (changes on top of 1.8.28)

`1829/history-{pl,en,uk}.jpg`, `1829/history-zwiniety-{pl,en,uk}.jpg` and the new `1829/historia-pion-plakietka-{pl,en,uk}.jpg` —
history on a phone held upright (1080 x 2400) with the level sign as a square under (i), new in 1.8.29 (before, the region badge
stood under the history bar): the 12-hour chart expanded, collapsed, and the badge expanded into one line with a real tap.

- Where: Pixel 7 emulator (AVD Pixel_7_API_36), Android 16, 1080 x 2400, 30 December 2026, 20:51 to 20:55 (Europe/Warsaw).
  Unchanged `screencap` frames, only encoded as JPEG (quality 90). The status bar shows a 12-hour clock.
- What: debug build of 1.8.29 (code 160) from branch `wydanie-1.8.29`, the same interface code as the release; live data. The history
  moment (30 December 2026, 13:36–13:37) was set by moving the slider over DevTools; the chart row and the level sign were tapped
  for real (positions read over DevTools). Example places Dom/Home/Дім (Kraków) and Praca/Work/Робота already in the app's storage,
  names changed per language (data only). Language switched with `localStorage` plus `cmd locale set-app-locales`.
- Not captured: the new MiG-31K banner and the backup object card — they appear only during a real MiG-31K take-off and a NEPTUN outage.
- Substitutions: in the Android guides the frames replace `1823/history` and `1823/history-zwiniety`; those files stay in the repository.

With iOS 1.8.29 the iPhone guides moved to the 1829 frames as well, so `1823/history` and `1823/history-zwiniety`
PL/EN/UK are no longer used anywhere and stay in the repository, like the older unused frames. `EXPECTED_SHOTS`
goes 151 → 154 on the iOS branch: +9 frames of 1829, −6 of 1823 (which, before this release, the iPhone guides
were the last to use).

Two things the iPhone guides deliberately do NOT describe yet:

- **The gesture strip** (`#strefa-gestu`, new in 1.8.29) is the one change in this release that exists only on
  iPhone, and nobody has tried it on a device — a swipe up from the bottom edge should no longer drag the map.
  Describing it before someone has felt it would be guessing, so it waits for a TestFlight run.
- **The MiG-31K banner and the backup object card** have no frame in any guide, Android included: they appear
  only during a real MiG-31K take-off and a NEPTUN outage, and we do not stage mock-ups. The iPhone guides say
  so in their own note, the same way the Android ones do.


# Guide screenshots — release 1.8.28 (changes on top of 1.8.27)

`1828/historia-poziomo-{pl,en,uk}.jpg` — history on a phone turned sideways (2400 x 1080) with the map buttons in a row just
above the history bar (new in 1.8.28; before, the row stood under the object counter).

- Where: Pixel 7 emulator (AVD Pixel_7_API_36), Android 16, 1080 x 2400 rotated to landscape, 29 December 2026,
  20:17 to 20:18 (Europe/Warsaw). Unchanged `screencap` frames, only encoded as JPEG (quality 90).
- What: debug build of 1.8.28 (code 159) from branch `wydanie-1.8.28` (commit 0da10fe, apk sha256 d63df3249314a3bc…),
  the same interface code as the release; live data. Example places Dom/Home/Дім (Kraków) and Praca/Work/Робота
  (Wieliczka) in the app's storage, names changed per language (data only). Language switched with `localStorage` plus
  `cmd locale set-app-locales`. The emulator reports a top safe-area inset of 0, so the counter position fixed in 1.8.28
  (the inset was counted twice) looks the same as before here.
- Substitutions: in the Android guides the frames replace `1826/historia-poziomo`; those files stay in the repository.

With iOS 1.8.28 the iPhone guides moved to this frame as well, so `1826/historia-poziomo` PL/EN/UK is no longer used
anywhere and stays in the repository, like the older unused frames. `EXPECTED_SHOTS` stays 151 on the iOS branch:
+3 frames of 1828, −3 of 1826 (which, before this release, the iPhone guides were the last to use).

The counter fix is the one thing this frame does NOT show, and on iPhone it is the one place it would be visible:
the emulator's top inset is 0, an iPhone's is not. Taking an iPhone frame would need a Mac or a simulator, which the
iOS branch does not have, so the guides describe the new position in words and show the Android frame, as their own
note says.

# Guide screenshots — release 1.8.27 (changes on top of 1.8.26)

`1827/*-{pl,en,uk}.jpg` — 3 screens in three languages: `set-aplikacja` (Language, text and version with the new
Settings backup part, installed version 1.8.27), the new `kopia-zapis` (the “Save settings to a file” window with
Cancel / Save on the phone / Share, opened with a real tap) and `historia-poziomo-ikony` (history on a phone turned
sideways, 2400 x 1080: the level banner expanded with the ‹ › arrows and the new « button, and the unofficial-source
warning expanded, all with real taps; in Polish the › arrow was tapped once, so the banner shows the second place).

- Where: Pixel 7 emulator (AVD Pixel_7_API_36), Android 16, 1080 x 2400, 28 December 2026, 17:54 to 17:57
  (Europe/Warsaw). Unchanged `screencap` frames, only encoded as JPEG (quality 90).
- What: debug build of 1.8.27 (code 158) from branch `wydanie-1.8.27` (apk sha256 \560b3c6cd0c92af…), the same interface code
  as the release; live data. Example places Dom/Home/Дім (Kraków) and Praca/Work/Робота (Wieliczka) were written to
  the app's storage; the place names were changed per language in storage (data only). Language switched with
  `localStorage` plus `cmd locale set-app-locales`.
- Substitutions: in the Android guides the frames replace `1825/set-aplikacja` and `1826/historia-poziomo-ikony`;
  those files stay in the repository.

With iOS 1.8.27 the iPhone guides moved to `1827/historia-poziomo-ikony` as well and show `1827/kopia-zapis` in the
new “Settings backup in a file” part — that frame is an Android one and its caption says so, because the window has
two buttons on iPhone (Cancel / Save file), not three. `1826/historia-poziomo-ikony` PL/EN/UK is then no longer used
anywhere and stays in the repository, like the older unused frames. On the iOS branch `EXPECTED_SHOTS` goes 148 → 151:
+9 frames of 1827, −3 of `1825/set-aplikacja` (which the iPhone guides never used), −3 of
`1826/historia-poziomo-ikony` (which, before this release, they were the last to use). There is no iPhone frame of the
save window: this branch has no Mac or simulator for screenshots, so the text names the difference instead.

`grota/g11-mapa*`, `grota/g13-mapa-filtry*`, `grota/g29-zasady-dane*`, `grota/g31-zmiana-wykazu*` (PL, `-en`, `-uk`)
were retaken after the PSP register of 28 December 2026 (90 147 points in the register, 90 110 in the pack: 37 points
whose coordinates lie more than 5 km outside the province of their address are left out).

- Where: Pixel 7 emulator (AVD Pixel_7_grota, the one kept for GROTA series), Android 14, the `wm size` override
  removed for the run (1080 x 2400, `innerHeight` 839) and put back afterwards; scaled to 720 x 1600 (LANCZOS,
  JPEG 88). 28 December 2026, 18:03 to 18:14 (Europe/Warsaw). The status bar shows a 12-hour clock.
- What: the same debug build of 1.8.27 (GROTA module f9ff29c244, register of 28 December).
- `g11`: one place Dom/Home/Дім in Lublin's Old Town written to storage; “You are here” is an emulator GPS fix
  (`emu geo fix`) taken with the locate button — location permission was granted for the run and revoked afterwards;
  the view was set with `map.jumpTo` (zoom 15). `g13`: opened with a real tap; the counters are the ones the pack holds
  (19 510 / 7971 / 62 629 by access, 88 046 / 907 / 1157 by location certainty; 287 / 211 / 139 for the first three
  building types). `g29`: the Data tab and the section opened over DevTools (click + exact `scrollTop`), focus removed.
- `g31`: one place Dom/Home/Дім with the shelter OZO-D7703FC7B89F and the register date 2026-12-21 recorded at saving
  was written to storage, as someone who saved it before this update has it. The register of 28 December moved that
  number from “7, Ostrzeszów” to “55, Torzeniec” (15 km, “On request”), the only number moved by more than 3 km between
  the two registers, so the warning comes in its certain wording. The places that were on the emulator before the run
  were written back afterwards. Nothing in the frames is retouched.

# Guide screenshots — release 1.8.26 (changes on top of 1.8.25)

`1826/*-{pl,en,uk}.jpg` — 3 screens in three languages, history on a phone turned sideways (2400 x 1080):
`historia-poziomo` (the new left column of icons: level sign, ⓘ, ⚠; map buttons in a row under the counter; the lower bar),
`historia-poziomo-ikony` (the level banner and the unofficial-source warning expanded with real taps) and
`historia-poziomo-menu` (the ☰ menu opened with a real tap).

- Where: Pixel 7 emulator (AVD Pixel_7_API_36), Android 16, 1080 x 2400 rotated to landscape, 27 December 2026,
  17:46 to 17:49 (Europe/Warsaw). Unchanged `screencap` frames, only encoded as JPEG (quality 88).
- What: debug build of 1.8.26 (code 157) from branch `wydanie-1.8.26`, the same interface code as the release, live data
  shortly after the evening alert (residual red in Lubelskie and Podkarpackie). Example places Dom and Praca were set to
  Kraków so that the full-screen alarm for Lubelskie would not cover the frames; no alerts were subscribed.
- Substitutions: the frames in the Android guides replace `1825/historia-poziomo(-menu)`; those files stay in the repository.

With iOS 1.8.26 the iPhone guides moved to this series too: three `1826/historia-poziomo*` frames instead of the two
`1825/historia-poziomo(-menu)`. Those six files are then no longer used anywhere and stay in the repository, like the
older unused frames (`EXPECTED_SHOTS` 145 → 148 on the iOS branch: +9 frames of 1826, −6 of 1825). The iPhone guides
keep the 1825 frames for the other screens; the landscape frames come from Android, as their own note says.

# Guide screenshots — release 1.8.25 (changes on top of 1.8.24)

`1825/*-{pl,en,uk}.jpg` — 8 screens in three languages: `menu` and `about` (version 1.8.25), `set-aplikacja`
(installed version 1.8.25), `ikony` (the Object icons window, set “Current”/„Obecne”), `ikony-wybor` (the Current set
with the Signal palette chosen with a real tap — new in 1.8.25), `legend2` (the Regions tab with the new line about
county thresholds: 2.5 pts, 2 pts near the border), and the new `historia-poziomo` and `historia-poziomo-menu`
(history on a phone turned sideways, 2400 x 1080, the ☰ menu opened with a real tap).

- Where: Pixel 7 emulator (AVD Pixel_7_zrzuty_1213, the same one as 1.8.24), Android 14, 1080 x 2400,
  27 December 2026, 13:00 to 13:15 (Europe/Warsaw). Unchanged `screencap` frames, only encoded as JPEG (quality 88).
- What: debug build of 1.8.25 (code 156) from branch `poprawki-audyt-2612`, the same interface code as the release,
  installed over 1.8.24 (the update kept the example places).
- Data: live server data. The landscape frames: the map view was moved to Poland and Ukraine with `map.jumpTo` after
  the rotation (the rotation itself left the view over the Mediterranean); everything else by real taps.

`grota/g03…g39-*.jpg` — the whole GROTA series again (new look MIX B+C), 35 screens x PL/EN/UK (720 x 1600, like
the earlier series), plus the new `g39-skad` (Check a route → From: an address). `g01` and `g33` are Strażnik screens
and did not change.

- Where: Pixel 7 emulator (AVD Pixel_7), Android 14, 1080 x 2400 scaled to 720 x 1600 (LANCZOS, JPEG 88),
  27 December 2026, 12:10 to 13:00 (Europe/Warsaw). Debug build of 1.8.25 from `poprawki-audyt-2612` (GROTA 344b03d).
- State built through the interface: the places Dom/Home/Дім (Lublin, ul. Królewska 4, shelters ul. Złota 2 and
  ul. Bernardyńska 14), Praca/Work/Робота and Rodzice (Siedliszcze); the route Dom → ul. Złota 2 recorded with emulator
  GPS points along the street; the note on ul. Złota 2; the agreed place Kolejowa 1, Chełm; the offline map 25 km around
  Dom downloaded from the server; `g32` with Wi-Fi and mobile data switched off on the emulator. Place names were changed
  for EN/UK in the app's storage (data only), and back.
- Substituted locally (nobody received a notification): on `g07`, `g08`, `g34`, `g36` and the first `g10` attempt the
  WebView function `straznikAlarmDla` returned red with 0 minutes for Chełmski County and elevated (indirect sources) for
  Lublin; the real function was restored before `g10`. `g35` comes from `otworzGrote({zakladka:"teraz", bezGps:true})`,
  the same call the alert screen's “I'm somewhere else” button makes.
- `g31` (replaced on 28 December 2026, see the 1.8.27 section above): one place “Dom” near Rosnowo with the shelter OZO-974226E07ED0 and the save date 07.12.2026 (before the list of
  14.12.2026 moved that number to Koszalin) was written to the app's storage, as someone who saved it earlier has it,
  and removed after the frame.
- The emulator review before the series found and fixed (GROTA 2d41e7e, 913a05b, 8e59f17, 344b03d): the route's goal
  under the map panel, the address search after a suggestion (Zamość → districts in Warsaw and Dynów), the bottom bar at
  115% text in Ukrainian, the search in Rules by word stem, the counts on the offline map and a few texts.

With iOS 1.8.25 the iPhone guides moved to this series too (`1825/menu`, `1825/about`, `1825/ikony`, `1825/ikony-wybor`,
`1825/legend2`) and took the new `1825/historia-poziomo` and `1825/historia-poziomo-menu`; they keep `1824/daltonizm`,
`1824/ikony-mapa` and `1824/set-mapa`, which did not change. The frames come from Android, as the guides say in their
own note — the app screens are the same on iPhone, the system bar and the typeface differ. `1824/menu`, `1824/about`,
`1824/ikony`, `1824/ikony-wybor` and `1823/legend2` are no longer used anywhere and stay in the repository, like the
older unused frames (`EXPECTED_SHOTS` 160 → 145).

# Guide screenshots — release 1.8.24 (changes on top of 1.8.23)

`1824/*-{pl,en,uk}.jpg` — 8 screens in three languages: `menu` (version under the heading, the new Object icons row),
`about` (version under the subtitle), `set-mapa` (Colour-blind mode at the top), `set-aplikacja` (text size Smaller),
and the new `ikony`, `ikony-wybor` (set 04 and the Signal palette chosen with real taps), `ikony-mapa` (the map
after the window closed and the app reloaded) and `daltonizm` (colour-blind mode switched on). GROTA: `grota/g37-trasa-adres`
and `grota/g38-podpowiedzi` (720 x 1600 like the rest of the GROTA series).

- Where: Pixel 7 emulator (AVD Pixel_7_zrzuty_1213), Android 14, 1080 x 2400, 24 December 2026, 16:40 to 17:00 (Europe/Warsaw).
  Unchanged `screencap` frames, only encoded as JPEG (quality 88); GROTA frames scaled to 720 x 1600.
- What: debug build of 1.8.24 (code 155) from branch `ikony-zestawy-1824`, the same interface code as the release.
- Data: live server data. The GROTA route uses the emulator's test GPS position on the Old Town in Lublin; the destination
  (Krakowskie Przedmieście 5) came from the GUGiK address search, the route from the routing service, as in the app.
- The emulator found one bug before the series: the Object icons window showed Polish set names in English and Ukrainian
  (fixed in 53305a9, all frames come from the fixed build).
- The other 1.8.23 frames did not change and stay in `1823/`. The iPhone guides moved to `1824/menu` and `1824/about`
  with iOS 1.8.24 and also took `1824/ikony`, `1824/ikony-wybor` and `1824/daltonizm`; `1823/menu-*` and `1823/about-*`
  are no longer used anywhere and stay in the repository, like the older unused frames (`EXPECTED_SHOTS` 145 → 139).

# Guide screenshots — release 1.8.23 (current series)

`1823/*-{pl,en,uk}.jpg` — 37 screens in three languages used by `docs/index.html`, `docs/en.html` and `docs/uk.html`
(the iPhone guides use the Polish and English ones). From `1822/` the guides keep only `set-alarmy`, `dziennik`
and `history-panel`: those screens did not change.

- Where: Pixel 7 emulator, Android 14, 1080 x 2400, 21 December 2026, 17:33 to 17:46 (Europe/Warsaw).
  Unchanged `screencap` frames, only encoded as JPEG (quality 88).
- What: debug build of 1.8.23 with the same interface code as the release.
- Data: live server data, except `alarm`, `alarm2`, `mapa-powiaty`, `karta-powiatu`, `panel-powiaty`, `panel-powiat`
  and `panel-woj` — a server state replayed from 12 December 2026, 21:05, served from a local server.
- New: `klasyczny` (Menu → Classic look, switched on with a real tap) and `alarm-wybor` (the choice after acknowledging
  a red alert over the lock screen; a local test alert on the emulator, nobody received a notification).
- Places Home/Dom, Work/Praca, Cabin/Działka and Parents/Rodzice are examples. Live data changed between languages, so
  every language describes its own frame in the alt text.

# Release 1.8.22

`1822/*-{pl,en,uk}.jpg` — 38 screens in three languages, the complete set used by `docs/index.html`,
`docs/en.html` and `docs/uk.html`. The older directories below are history: they stay in the repository
because the changelog still uses some of them. Since 19 December 2026 the iPhone guides use this series too, with a note that the frames come from Android.

- Where: Pixel 7 emulator, Android 14, physical 1080 x 2400, 18 December 2026 23:46 to 19 December 00:07
  and 19 December 10:05 to 10:13 (Europe/Warsaw). Unchanged `screencap` frames, only encoded as JPEG (quality 88).
- What: debug build of 1.8.22, the same code as the release. `set-alarmy` and `dziennik` come from the SIGNED APK,
  because Firebase confirms the subscription only for a signed build (a debug build gets FIS_AUTH_ERROR).
- Data: live server data, except `alarm`, `alarm2`, `mapa-powiaty`, `karta-powiatu`, `panel-powiaty`, `panel-powiat`
  and `panel-woj`. Those show a server state replayed from 12 December 2026, 21:05, served from a local server
  (one source indicator is red there). `history-panel` shows 18 December, 22:53.
- The log entries come from one local alarm test on the emulator. Nobody received a notification; no production data was written.
- Places Home/Dom, Work/Praca, Cabin/Działka and Parents/Rodzice are examples.
- Live data changed between languages, so every language describes its own frame in the alt text.

# Older series

The Polish and English guides retain 12 real captures from Strażnik 1.7.16
(version code 46), running on a Pixel 7 emulator with Android 14.
Captured on 6 September 2026. These are observations of the application,
not fabricated alert scenarios. No public test notifications were sent.

The four history captures now used are `history-map-pl.png`,
`history-watch-pl.png`, `history-map-en.png`, `history-watch-en.png`.
They are unchanged 1080 × 2400 PNG screenshots of release 1.7.17 (code 47),
captured on 7 September 2026 on Pixel 7 / Android 14, using real server history.
They were captured after reloading the app to discard the in-memory regression
fixture. The SUM9125 replay is a separate local test, not the guide screenshot
source. No public push notifications or production signal writes were used.
The previous `history-*.jpg` and `past-*.jpg` remain as unused historical assets.

Current Polish captures: `01_start.jpg`, `04_legenda.jpg`, `settings-pl.jpg`,
`updates-pl.jpg`, `panel-pl.jpg`, `object-pl.jpg`.

Current English captures: `start-en.jpg`, `legend-en.jpg`, `settings-en.jpg`,
`updates-en.jpg`, `panel-en.jpg`,
`object-en.jpg`.

The “My places” captures are `places-pl.png` and `places-en.png`: unchanged
1080 × 2400 PNG screenshots of signed release 1.7.19 (code 49), Pixel 7 /
Android 14, captured 9 September 2026. They show a voluntary one-time test
position in Warsaw, stored only in the emulator, and the foreground/background
explanation. No public test alerts were sent.

The approximate-position captures are `approx-position-pl.png` and
`approx-position-en.png`: unchanged 1080 × 2400 PNG screenshots of signed
release 1.7.21 (code 51), Pixel 7 / Android 14, captured 11 September 2026.
They use an isolated in-memory replay of the real archived NEPTUN entry
`trk_00178131` solely to verify the card. They are not presented as a current
object or alert. The test uses source quality `confirmed`, but coordinates at
the recognised centre of Lutsk; it confirms that the derived area position
shows only rounded distance and no route, arrival time or saved-place ETA. It
performs no production writes or public notifications.

The aircraft cards are `aircraft-pl.png` and `aircraft-en.png`: unchanged
1080 × 2400 screenshots of signed release 1.7.18 (code 48), Pixel 7 / Android 14,
captured 8 September 2026. They show real RCH5078 / 10-0213 / hex ae4d66
observations, with a photograph of another C-17 from the model library.
The capture test used actual server-backed snapshots, not synthetic aircraft.
The photo captions and license links are part of the app. Cards scroll for
additional telemetry. The initial HTTPS certificate failure was resolved by
the user disabling the interfering host shield temporarily; app certificate
validation was never bypassed. No public test alerts were sent.
The older `aircraft-en.jpg` remains an unused historical asset.

The alarm section also includes two explicitly labelled historical test
captures: `30_alert_zolty_tlo.jpg` (1440 × 3200) and
`32_alarm_pelnoekranowy.jpg` (720 × 1600). They illustrate the expanded yellow
notification and native red full-screen alarm. Both retain their original
Polish UI, including in the English guide. They are not presented as captures
of 1.7.16 or as current incidents, and their example scores are not a reference
for today's scoring rules. Other image files remain unused historical assets.

The GROTA captures `g25-przygotuj-listy*`, `g26-lista-otwarta*`, `g27-zasady*` and the new
`g28-zasady-instrukcja*`, `g29-zasady-dane*` (Polish, `-en`, `-uk`) come from release 1.7.80
and were taken on 26 September 2026 on a Pixel-sized emulator (1080 x 2340, Android 12,
Test_API31), then downscaled to 720 x 1560 JPEG like the rest of the GROTA set. Nothing in
them is retouched. Two items in the new "Basement or garage" checklist were ticked by hand
before the capture so the counter shows 2/8; everything else is the app's own state with the
shelter pack from the PSP register of 21 September 2026 (86,388 points), which is why
`g29-*` reads "21.09.2026". No alerts were sent and no production data was written.

The GROTA map and rules captures `g11-mapa*`, `g13-mapa-filtry*`, `g14-mapa-rodzaje*`,
`g15-mapa-ciemna*`, `g29-zasady-dane*` and `g30-lista*` (Polish, `-en`, `-uk`) were retaken
on 19 October 2026 for release 1.7.99, from a debug build of that release (module abd4d376c3,
PSP register of 19 October), on a Pixel-sized emulator (1080 x 2340, Android 12, Test_API31),
then downscaled to 720 x 1560 JPEG like the rest of the GROTA set. Nothing in them is retouched.
The position is a fake GPS fix in Lublin's Old Town, the same spot as the older captures, so the
figures still line up with the text. They show the counts the app really holds (87 316 points,
19 658 / 7 504 / 60 154 by access, 85 146 / 895 / 1 275 by location certainty). The route and the
"Goal" marker come from opening the NOW tab before the captures.

Two things about these captures are worth stating plainly. First, a real Russian drone attack was
under way that evening (Lublin province 9.5 pts, Subcarpathian 9.9 — both above the red threshold),
and the test phone sits in Lublin, so the app opened on a genuine red alert screen. We acknowledged
it and then turned off "Alerts on this phone" in Settings, so that a new alert would not cover the
app mid-series; that switch is not visible in any of the frames and changes nothing about GROTA
itself. No alerts were sent and no production data was written. Second, the previous set (15 October,
release 1.7.95) was built before `cap copy`, so it still showed the module from 1.7.94: the numbers
on it matched the shipped pack, but the look predated the 14 October contrast and touch-target work.
This set is the first one built with the assets actually synchronised, and it replaces those frames.

The GROTA captures `g13-mapa-filtry*` and `g29-zasady-dane*` were retaken, and
`g32-adres-imiennicy*` is new (Polish, `-en`, `-uk`), on
26 October 2026 between 15:28 and 16:03 Europe/Warsaw. They come from a debug build of the
`grota-zmiana-wykazu` branch (module 66b55272b6, shelter pack from the PSP register
of 26 October 2026, 87,835 points). That module differs from the one in release 1.8.02 by one
sentence of the register-change warning, which none of these three screens shows, and by
nothing else; the counts, the register date and the offline search are the same code. They were
taken on the Pixel 7 emulator with Android 14, with the screen
set to `wm size 1080x2340` so the frames match the rest of the GROTA set, then downscaled to
720 x 1560 JPEG. Nothing in them is retouched. The position is the same fake GPS fix in
Lublin's Old Town as the earlier sets. `g13-*` shows the counts the pack really holds
(87 835 points, 19 591 / 7 578 / 60 666 by access, 85 668 / 897 / 1 270 by location
certainty), and `g29-*` the register date that goes with them.

`g32-adres-imiennicy*` was taken with the emulator's Wi-Fi switched off, so the offline town
list really is what answers; the province names in the results stay Polish in all three
languages, as they are in the register. The screen first appears in release 1.8.01.

`g31-zmiana-wykazu*` (Polish, `-en`, `-uk`) was taken on 26 October 2026 between 17:37 and
18:46 Europe/Warsaw from the signed release APK `Straznik-1.8.02-131.apk` (sha256 0d9769aa…,
module f48f4eb0c6, same shelter pack), on the Pixel 7 emulator with Android 14 at
`wm size 1080x2340`, then downscaled to 720 x 1560 JPEG. Nothing in it is retouched.

The state it shows was not written into the app's storage: it was produced by walking the
update a real person walks. Release 1.8.00 (129) was installed clean, a place "Dom" was added
in Kromolice through the address search, the shelter "51a, Kromolice" (221 m, open 24 hours in
that register) was ticked, and then 1.8.02 was installed over it with `adb install -r`, which
keeps the app's data. The warning appeared by itself. Everything in it — the old address, the
new one, the 23 km, the "On request" lock and both dates — is what the app computed from the
two packs.

The frames show the conditional wording ("if what was saved here is …"), which is what the app
says when it does not know which register a save came from. That is every save made before
1.8.01, so it is what anyone updating from an older release sees. The unconditional wording
("The shelter saved here: …") needs a save whose recorded register date is older than the
change; 1.8.01 is the first version that records such a date and it shipped with the register
of 26 October, so measured against this pack a 1.8.01 save produces no warning for any of its
76 rewritten points, while a save carrying no date produces the conditional one for all 76.
The unconditional wording becomes the ordinary case with the next PSP register, and there is
deliberately no screenshot of it until a device can reach it honestly.

An earlier version of these frames, taken on 26 October from a debug build with a test place
written straight into the app's storage, was withdrawn: it showed the unconditional wording,
and the sentence naming the old register carried the date of the change instead of the register
that still held the old address, so the same date stood on both sides of it. That defect was in
release 1.8.01 and is fixed in 1.8.02; finding it on screen is why these frames were retaken
from the release build.

The GROTA captures `g13-mapa-filtry*`, `g29-zasady-dane*` and `g31-zmiana-wykazu*` (Polish,
`-en`, `-uk`) were retaken again on 21 December 2026 between 19:45 and 19:51 Europe/Warsaw, after
the PSP register of 21 December came in (90,044 points, up from 89,611). These three screens are
the only GROTA frames from this run: the other 33 frames of the 1.8.23 GROTA series were captured
separately in the main release session, on its own emulator and its own build, and this file does
not speak for how they were made.

All nine frames come from one debug build of branch `grota-wykaz-2112` (`app-github-debug.apk`,
sha256 0b6ff292d9452d5e…), carrying the module 511c29ad7c and the register of 21 December, on a
Pixel 7 emulator with Android 14. Unlike every earlier GROTA run, the display was left at the
physical 1080 x 2400 with no `wm size` override, so the frames are downscaled by exactly 2/3 to
720 x 1600 JPEG (quality 88) and sit beside the rest of the 1.8.23 series rather than beside the
older 720 x 1560 GROTA frames. `innerHeight` is 839, not the 817 of the earlier runs. Nothing in
them is retouched.

The counters in `g13-*` were read out of the live DOM in the same run that produced the frame, in
all three languages, and they agree with the guide text: 19,490 / 7,993 / 62,561 by access,
87,955 / 902 / 1,187 by location certainty, and 274 / 184 / 132 for the three building types the
frame reaches. `g31-*` looks different from the frame of 14 December because the interface
changed, not the warning: a saved place now opens on a screen of its own instead of expanding in
the list, so the frame shows the place header, the warning and the heading of the shelter list
below it. Its map needed about fifteen seconds for the tiles to arrive; the first attempt was
discarded because the map was still blank, and the kept frame is an ordinary capture of the same
screen, not an edited one.

The status bar reads 7:45-7:51 because the emulator shows a 12-hour clock; that is the same time
as the file stamps. The emulator is the one made for the GROTA runs, kept with its data; nothing
on it was wiped. Notification permission is still denied there, no alarms were enabled, and
location was never granted — the position on the map comes from the saved place. The views were
driven through DevTools (element clicks and an exact `scrollTop`), and the language was set in
`localStorage` with the app already running, because a run on 14 December set it with the app
stopped, the call was lost and the whole Polish series came out in Ukrainian with correct numbers.

The GROTA captures `g13-mapa-filtry*`, `g29-zasady-dane*` and `g31-zmiana-wykazu*` (Polish,
`-en`, `-uk`) were retaken on 14 December 2026 between 18:58 and 19:02 Europe/Warsaw, after the
PSP register of 14 December came in (89,611 points, up from 89,179). All nine frames come from
one debug build of branch `grota-wykaz-1412` (`app-github-debug.apk`, sha256 eeaf21f711e7…),
carrying the module 12a84d06ce and the register of 14 December, on a Pixel 7 emulator with
Android 14 at `wm size 1080x2340`, then downscaled to 720 x 1560 JPEG. Nothing in them is
retouched. The counters in `g13-*` are the ones the pack really holds and were cross-checked
against the pack before the capture: 19,495 / 7,905 / 62,211 by access and 87,520 / 896 / 1,195
by location certainty, with 275 / 184 / 137 for the three building types the frame reaches.
The status bar reads 6:58-7:02 because the emulator shows a 12-hour clock; that is the same
time as the file stamps.

The frames of 7 December were replaced rather than kept beside these: the figures and the date
they show are no longer the ones in the app.

This series ran on the same Pixel 7 emulator that was made for the one of 7 December, with
Android 14, `wm size 1080x2340` and the same display cutout, which gives the status bar height
(`innerHeight` 817) the earlier frames have. The debug build was installed over the debug build
of 7 December, so the emulator kept its data and nothing on it was wiped. The system
notification permission is still denied and fixed there, so no system dialog appeared; no
alarms were enabled; and location was never granted — the position on the map comes from the
saved place, not from the device. The emulator the frames of 30 November used still carries a
signed 1.8.18 that another session installed, and a debug build cannot be put over a signed
one. An emulator with Android 16 remains unusable for this guide: its status bar is drawn
differently, so its frames would not sit beside the rest.

The views were driven through DevTools (element clicks and an exact `scrollTop`) rather than
by `adb shell input tap`, as in the preceding series. Before every capture
`document.activeElement.blur()` was called, so no button carries a focus ring that a finger
would not have left. The Polish series was run twice: its first run set the language
before the app had started, so that call never reached the app and the three frames came out in
Ukrainian, left over from the series of 7 December. They were discarded and the series was
repeated with the app running. The Ukrainian `g13`, which needed a second attempt a week ago,
drew its point layer in time here.

What is written below about `g31-zmiana-wykazu*` holds for this series too: the same place
"Dom" with the same shelter `OZO-77191AD48DDA` and the same recorded register date 2026-10-26
was written into the app's storage, and the warning the app then computed names the register
of 14 December. The register of 14 December did not touch that point either, so the card says
what it said a week ago apart from the register date. Its map shows the whole-country view rather than
the close-up of the older series, because no position was set before the capture; the alt
text describes the card, which is what the screen is there to show.

Two things about this series differ from the one of 26 October and are worth stating.

First, these frames come from a **debug** build, not from the signed one. The signed test build
has no WebView DevTools, and on this emulator the release build could not be driven reliably:
with 88 thousand points it hung ("Strażnik isn't responding") on almost every longer scroll,
even after the emulator was restarted with 3 GB instead of 2 GB. The debug build allows exact
scrolling through DevTools in one call instead of thirty swipes, and from 23 November on it has
been the only way to reach the three screens at all, because the hang took every tap. A debug and a
signed build made from the same commit carry the same GROTA module and the same pack; nothing
in these three screens depends on the build type. No signed build was made for this series.

Second, the state behind `g31-zmiana-wykazu*` was written into the app's storage instead of
being walked through the interface. The warning in its unconditional wording needs a shelter
saved while the app still carried an older register; the attempt to produce that by installing
release 1.8.05, saving the shelter and updating over it failed three times, because the app
hung while recomputing after the selection and the save was lost. What was written is one
place, "Dom", at the coordinates of the shelter `OZO-77191AD48DDA` in Pęczniew, with that
shelter selected and the register date 2026-10-26 recorded against it — the state every person
has who saved this point while running 1.8.01 through 1.8.05, all of which shipped the register
of 26 October. Everything the warning says is what the app computed from the two packs: that
the number now points to ul. Polna 13/15 in Poddębice, 19 km away, and that a new shelter must
be chosen. The place itself is made up; the change is real.

On 3 November 2026 the same path was walked on the signed files, on the same emulator with 4 GB:
release 1.8.05, a saved shelter at ul. Spacerowa 51, then an update to the signed 1.8.06. It did not
hang, the shelter stayed, and the app showed this same warning with the same text. The frames
above were not retaken.

`g32-adres-imiennicy*` was not retaken. The list of localities does not come from the PSP
register — it is built from OpenStreetMap and TERYT — and this rebuild produced a
byte-identical file, so the screen it shows has not changed.

There is deliberately no screenshot for "When the map gets old": the offline map packs have not
been rebuilt since that code was written, so no device can honestly show the "There is a newer
map" line yet. The section is described in words until a newer pack exists.

No alerts were sent and no production data was written.

## Updating

`history-lubelskie-user.png` is an unchanged 1440 × 3200 screenshot supplied
by the user on 6 September 2026 (capture date and app version unverified).
It shows history at 15:11 with 2.2 points in Lublin province, not a current
warning. Both guides retain its Polish UI and identify it as a historical
example. The original file's contents must not be retouched.

Since 19 December 2026 the shared link-preview image is `share-straznik-v3.jpg` in `docs/` and
`frontend/assets/`, built by `scripts/build_share_straznik.py`: no version, date or screenshot.

The previous link-preview image was `docs/share-panel-v2.jpg`, copied byte for
byte to `frontend/assets/share-panel-v2.jpg`. Its 1200 × 630 composition comes
from rendering `docs/social-card.html`; the screen is `screens/share-app-2026-09-12.png`
inside a CSS phone shell. Render it at twice the size and downscale, so the text
on the phone stays readable:

    msedge --headless=new --disable-gpu --hide-scrollbars       --force-device-scale-factor=2 --window-size=1200,630       --screenshot=card.png file:///…/docs/social-card.html

then resize 2400 × 1260 → 1200 × 630 and save as JPEG. The rendered file is JPEG;
check the actual format rather than assuming screenshot bytes are PNG.

The phone screen must show a state that is **below the alert threshold** and the
caption must say when it was captured. A live red or yellow level would be cached
by link previews for weeks after the situation passed. The superseded `share-history-v1.jpg`
was removed on 29 September 2026: nothing had referenced it since 12 September,
it showed an interface two months out of date, and the only cost of dropping it
is a broken preview on a third-party page that cached that exact image URL.
`git show e3e0ad5^:docs/share-history-v1.jpg` brings it back if that turns out
to matter.

Use a new versioned filename for future preview revisions, and update the
Open Graph / Twitter metadata (`docs/index.html`, `docs/en.html`,
`frontend/index.html`, `scripts/build_changelog.py`) and `scripts/test_guide.py`
together.

Capture PNG files with `adb shell screencap -p /sdcard/<name>.png` and
`adb pull`, not PowerShell output redirection. Inspect each capture before
publishing. The source filenames used by `scripts/prepare_guide_screens.py`
are in that script; PNG inputs belong in the ignored `test-out` directory.
The helper requires Pillow and encodes full-size 1080 × 2400 JPEGs without
cropping or replacing any screen content.

`docs/guide.css` adds the slightly angled phone shell at display time.
Clicking a screen opens the original image without that shell. Perspective
does not change the stored screenshot. Some labels in the English APK are
still Polish; guide captions explicitly note this instead of retouching them.

The settings captures `set-alarmy-*.jpg`, `set-dzwiek-*.jpg` and
`set-aplikacja-*.jpg` (pl/en/uk) were replaced on 24 September 2026: 1080 × 2400
screenshots of the **signed** release 1.7.78 (code 107) on a Pixel 7 emulator
with Android 14, taken through the app's own interface in each language. They
show a fresh installation, so the Alerts tab states that no province has been
chosen yet — that is the real state of the app, not a staged one. The Sound tab
shows the new "Attention sound volume (yellow)" section and the Alerts tab the
optional "Alert despite Do Not Disturb" button, which the app displays only
while that permission is missing. No public test alerts were sent; the local
alarm tests used during the same session are not part of these captures.

The start screen and object cards were refreshed for release 1.7.84 on
28 September 2026: `start-pl.jpg`, `start-en.jpg`, `start-uk.jpg`,
`object-pl.jpg`, `object-en.jpg`, `card-mini-pl.jpg`, `card-mini-en.jpg`.
All are 1080 × 2400 captures of the signed 1.7.84 APK on a Pixel 7 emulator
with Android 14, on live server data. They were replaced because 1.7.84
stopped shading the position-uncertainty circle: it is now a dashed outline
only, which is visible on every screenshot that shows a NEPTUN object. The
objects visible on them are whatever the sources reported at that moment over
Ukraine; they are observations, not staged alert scenarios, and no public test
notifications were sent. The Ukrainian guide reuses the English object cards,
as before. Screens without a NEPTUN object (`panel-*`, the settings tabs, the
ADS-B and zone captures) were deliberately NOT replaced — the change is not
visible on them.

## 1797 — release 1.7.97 (18 October 2026)

`1797/` holds 21 captures (pl/en/uk): `set-start`, `panel`, `card-mini`, `object`,
`history`, `history-zwiniety`, `history-panel`. They replace the 1795/1796 files
of the same names in the PL/EN/UK and iPhone guides, because 1.7.97 changed what
these screens look like: the map moves above the open bottom panel, the object
card has a new height and the "heading to a target" line, history province cards
collapse and the bar buttons have labels, and Settings opened from the Menu have
a "‹ Menu" button.

All are unchanged 1080 × 2400 screenshots of a 1.7.97 debug build (code 126,
the same web code as the release) on the Pixel 7 emulator with Android 14,
default density, taken on the afternoon of 18 October 2026 (PL ~15:18–15:25,
EN ~15:27–15:30, UK ~15:35–15:38, Europe/Warsaw) on live server data. Screens
were opened with real taps (`adb shell input tap`); the map was only framed
(moved and zoomed) to put a drone in view before tapping it. The drones over
Rivne oblast and the Lublin scores (below threshold in PL, elevated attention
in EN/UK a few minutes later) are what the sources reported at that moment, not
staged scenarios. No public test notifications were sent.

On the Ukrainian history screens the labels under the history buttons are
hidden: that is the app's own behaviour when the labels do not fit (1.7.97).

## 1798 — release 1.7.98 (18 October 2026)

`1798/set-start-{pl,en,uk}.jpg` replace the 1797 settings start screens: in 1.7.98
the "‹ Menu" button moved from below the list of sections to the top, next to
"Close". Unchanged 1080 × 2400 screenshots of a 1.7.98 debug build (code 127) on
the Pixel 7 emulator with Android 14, taken on the evening of 18 October 2026 with
real taps (Menu → Settings). The same run tapped through every Menu window and
Settings section in all three languages to check the back buttons; only the
settings start screens are used in the guides. No public test notifications were sent.

## 1799 — release 1.7.99 (19 October 2026)

`1799/panel-{pl,en,uk}.jpg` and `1799/history-panel-{pl,en,uk}.jpg` replace the
1797 files: 1.7.99 stopped passing NEPTUN objects to neighbouring provinces and
shows NEPTUN signal titles in Polish, both visible on these panels. Unchanged
1080 × 2400 screenshots of a 1.7.99 debug build (code 128) on the Pixel 7
emulator with Android 14, taken on the evening of 19 October 2026 (PL ~20:15,
EN ~20:18, UK ~20:22 Europe/Warsaw), after the server had been deployed with the
new scoring, during a real drone attack — the scores are live data from that
moment. The emulator is subscribed to Lublin alerts, so a real red alert screen
appeared on start; it was acknowledged before the screenshots. No test
notifications were sent; the emulator sound was muted.

`1799/map-uncertain-{pl,en,uk}.jpg`, `1799/object-points-{pl,en,uk}.jpg` and
`1799/set-mapa-{pl,en,uk}.jpg` were taken on 19 October 2026 between 23:24 and 23:34 Polish
time on the Pixel 7 emulator (1080 x 2400, Android 14) from a debug build of release 1.7.99,
with the production server's data. The map and card shots use the history view at 21:39
Polish time, when a drone was circling Lviv and most of the icons were "heading towards …"
reports: they show the dimmed, dashed icon for an uncertain position, the default circles
(only the tapped object and confirmed positions within 50 km of the border), the position
badge and the "Points now" row with the reason a province gets nothing. They replace
`1797/card-mini-*`, `1797/object-*` and `1796/set-mapa-*` in the guides. During the series a
real red alert was in force for Lubelskie and Podkarpackie; it was acknowledged on the
emulator and "Alerts on this phone" was switched off there so it would not cover the app
again — that setting is not visible in any shot. No alerts were sent and nothing was written
to production. Nothing in the images is retouched.

## 1820 — alert for the place, not the province (13 December 2026)

`1820/alarm-{pl,en,uk}.jpg` and `1820/alarm2-{pl,en,uk}.jpg` replace the `1800` alert screens in
all guides (the iPhone guides use `alarm-{pl,en}.jpg`). In the GROTA guides `grota/g33-alarm-miejsce`
replaces the cropped `g02-alarm`, and `g34-teraz-tu`, `g35-teraz-bez-gps` and
`g36-teraz-inny-powiat` are new (PL without a suffix, `-en`, `-uk`; scaled to 720 × 1600, not cropped).
They show the change after the bug report of 12 December 2026: the alert screen names the saved
place with the alert ("Twoje miejsce: Rodzice") and the status of the other places; after
acknowledging it offers "Jestem tu (Rodzice) — gdzie się schronić" and "Jestem gdzie indziej";
GROTA no longer takes a GPS position on its own from the alert and counts the time for the county
of the place it searches from.

Unchanged 1080 × 2400 screenshots (13 December 2026, about 14:43–14:53 CET; the status bar shows a
12-hour clock) of a debug build from commit `2d45056` on a new `Pixel_7_zrzuty_1213` emulator
(Android 14). The build had one temporary, uncommitted change that let it use a local server on
`http://localhost:8650` (`adb reverse`). That server gave the state of **12 December 2026, 20:05:30
UTC (21:05 CET)** replayed with the server code of `c2ef302` on a read-only copy of the production
database in `/tmp` on the VPS (deleted afterwards): province and county fusion with the new county
fields `eta`/`twardy`, the county breakdown and the archived NEPTUN snapshot of 20:05:20 UTC, with
all timestamps shifted to "now" so the state stands still. Chełmski, włodawski and Chełm counties
were red, Lublin and Zamojski counties yellow — as they were that evening. The three Volyn raions
with an air-raid alert are the ones the verifier logged at that moment (the archive does not store
raion alerts). Places: Dom (Lublin, exact location), Rodzice (Siedliszcze, powiat chełmski, exact
location) and Praca (powiat zamojski, chosen by hand). The alert overlay opened by itself from the
state, as in the open app; the emulator had no audio and notifications were denied, so nothing was
sent and no test alert went to anyone. Screens were opened with real taps (`adb shell input tap`);
WebView DevTools were used to wait, read state, seed the places and the server address in
`localStorage`, and to scroll GROTA's panel to the alert card for `g36`. "Lublin" was typed with
`adb shell input text` and chosen from GROTA's address list. The emulator run found two bugs that
the release fixes: a province alert instead of a county alert when the state arrived before the
county boundaries (`4526d25`) and, in English and Ukrainian, the generic "Where to shelter" label
written over "I'm here (Rodzice)…" (`2d45056`). In GROTA's `g34` the "Tu jesteś" and "Cel" labels
overlap because the nearest point is next to the place — that is how GROTA drew it. Nothing on
screen was edited.

## 1800 — release 1.8.00 (21 October 2026)

`1800/alarm-{pl,en,uk}.jpg` and `1800/alarm2-{pl,en,uk}.jpg` replace the 1795
alert screens in all guides (the iPhone guides use `alarm-{pl,en}.jpg`): in 1.8.00
the acknowledge button and the choices moved to the top, the alert shows at most
3 reasons with “The full list of signals is in the panel”, and siren, vibration and
flashing stop after 15 minutes. Unchanged 1080 × 2400 screenshots of a 1.8.00 debug
build (code 129) on the Pixel 7 emulator with Android 14, taken on the evening of
21 October 2026 (PL ~21:53, EN ~21:55, UK ~22:00 Europe/Warsaw; the UK pair was
retaken after the score line got “хв” instead of “min”, so the UK pair shows the Lublin signals of ~22:00 — two NEPTUN drones and the RCB alert — rather than the PL/EN set). In the UK signal lines the units “km” and “min” are still shown untranslated; that is how 1.8.00 renders them. The alert is the local
test (▶ Test: full alert) on the live Lublin signals of that moment, during a real
drone alert in Lublin province; the RCB alert text is quoted in Polish in every
language because that is how the source publishes it. No notifications were sent;
the emulator sound was muted.

## 1803 — release 1.8.03 (28 October 2026)

`1803/object-presumed-{pl,en,uk}.jpg` replace `1799/object-points-{pl,en,uk}.jpg` in all
guides (also the iPhone guides): in 1.8.03 the card of a drone reported only with a target
(“flying towards: …”) shows a “nominal position” badge and one block — what was reported,
position, heading (unknown; the angle comes from NEPTUN), Poland and arrival time — instead
of “heading to a target … the extended track points towards Poland”, and its map icon is no
longer rotated. Unchanged 1080 × 2400 screenshots of a 1.8.03 GitHub debug build (code 132)
on the Pixel 7 emulator with Android 14, taken on the evening of 28 October 2026 (PL ~21:26,
EN ~21:29, UK ~21:31 Europe/Warsaw) on live data: a drone reported towards Barvinkove,
Kharkiv oblast, about 960 km from the border, so the card says it is too far to count. The
three shots show the same track; the age, report count and circle size differ because the
data changed between the captures. The card was opened by a real tap on the icon and
expanded with the card's own button; its body was scrolled by script so the whole block is
visible. The old `1799/object-points-*` files stay as unused historical assets. Nothing in
the images is retouched.

## 1805 — release 1.8.05 (1 November 2026)

`1805/dziennik-{pl,en,uk}.jpg`: the new alert log in the alerts tab. Unchanged 1080 × 2400 screenshots of a 1.8.05 GitHub
debug build (code 135) on the Pixel 7 emulator with Android 14, taken on 1 November 2026 around 10:25 Europe/Warsaw.
The entries are real records from local test alerts injected on that emulator through the app's own FCM receiver;
no notification was sent to any user. The tab was opened and scrolled by script, so the system status bar still
shows the emulator's UTC clock. Nothing in the images is retouched.

## 1807 — release 1.8.07 (7 November 2026)

`1807/set-alarmy-{pl,en,uk}.jpg` replace `1795/set-alarmy-*` (the old files stay as unused
historical assets). They show the new confirmation date in the status line, e.g. “Zapisany do
alarmów dla: lubelskie (potwierdzone przez Firebase 7.11.2026, 09:02)”. Unchanged 1080 × 2400
screenshots of the **signed release APK 1.8.07** (code 137, R8, the same file as the release)
on the Pixel 7 emulator with Android 14, installed as an update over 1.8.06, taken on
7 November 2026 between 08:57 and 09:06 Europe/Warsaw on live data (EN 08:58, PL 09:03,
UK 09:06). Every screen was opened by real taps (the release build has no DevTools); the
language was changed with the app's own “change language and restart” button. For the shots
the emulator had one place, “Dom” in Lubelskie, with alerts watched, so it was really
subscribed to `voiv_lubelskie`; the place was deleted afterwards and the unsubscription was
confirmed by Firebase. “Last signal from the server … 6.11.2026, 19:37:40” is the local test
message of `FcmPathReleaseTest` from the day before, delivered through the app's own FCM
receiver; no notification was sent to any user. Nothing in the images is retouched.

Release 1.8.10 (21 November 2026): `1810/places-{pl,en,uk}.jpg` and
`1810/set-miejsca-{pl,en,uk}.jpg` replace the 1.7.95 captures of the My places window and the
My places section of Settings. Unchanged 1080 × 2400 screenshots of a 1.8.10 debug build
(same web code as the release), Pixel 7 emulator, Android 14. The three places (Dom, Praca,
Działka) and the manually chosen county were written to the emulator's local storage through
DevTools to reach this state; the app itself rendered every element. Notifications were denied on
the emulator and no test alerts were sent. The server was already on the county track (STRAZNIK_POWIATY_WYSYLKA=1 since
21 November 2026, 15:35 UTC), so the window shows the county wording of How it works. The Alerts and
permissions capture stays from 1.8.07: in this debug build the emulator never received a Firebase
topic confirmation, so a county subscription row could not be captured honestly; the caption
describes it in words.

Signals panel (1.8.12, 22 November 2026, evening): `1812/panel-powiaty-{pl,en,uk}.jpg` (Counties
page; replaces `1799/panel`), `1812/panel-powiat-{pl,en,uk}.jpg` (expanded county) and
`1812/panel-woj-{pl,en,uk}.jpg` (Provinces page after a real sideways swipe) — 1.8.12 debug build on the
Pixel 7 emulator with a temporary, uncommitted change that let it use a local server; that server gave
the state replayed from the attack of 20 November 2026, 05:35 (backend code of 1.8.12 on a copy of the
database). The open-app alarm overlay was dismissed with the app's own buttons (POTWIERDZAM, Obserwuj
mapę); the emulator has no audio. Places: Dom (0663), Praca (0617), Działka (1862). `1812/history-panel-*`
(replaces `1799/history-panel`) — the same build on the production server, live data.

County map and county card (1.8.11, 22 November 2026, afternoon): `1811/mapa-powiaty-{pl,en,uk}.jpg`
and `1811/karta-powiatu-{pl,en,uk}.jpg` replace the 1.8.10 frames — debug build 1.8.11 on the Pixel 7
emulator, live server data, places Dom (powiat 0663 Lublin) and Praca (0617 świdnicki) with alerts,
so the banner shows its arrows and „1/2”; the PAŻP zones layer is off (`straznik_zones=0`) as on the
1.8.10 frames. The 1.8.10 map frame was taken before the county layer had loaded (the start-up
flicker fixed in 1.8.11), so it showed province blocks.

Release 1.8.15 (29 November 2026, morning): `1815/{licznik,legend2,object-card,map-uncertain,history-panel,karta-powiatu,mapa-powiaty,panel-powiaty}-{pl,en,uk}.jpg` replace `1795/licznik`, `1795/legend2`, `1803/object-presumed`, `1799/map-uncertain`, `1812/history-panel`, `1811/karta-powiatu`, `1813/mapa-powiaty` and `1812/panel-powiaty` (the old files stay in the repository). They come from debug build 1.8.15 (versionCode 146) on the Pixel 7 emulator at its physical 1080x2400. The 1080x2340 override was reset for the series and restored afterwards; the time zone was set to Europe/Warsaw. Places: Dom (0663), Praca (0617), Działka (podkarpackie, no county). For the object card Dom temporarily had a one-off GPS position in Lublin, read through "Pobierz pozycję jeden raz" after `geo fix`, so the new "W skrócie" sentence speaks about the place. Counter, legend and object card were captured on live data; live objects changed between languages, so each language shows a different drone. `map-uncertain` (08:41) and `history-panel` (05:05) come from the 12 h history on the production server. The history panel shows county points below the threshold, which snapshots store from 28 November 2026, 21:46 UTC. The county card, county map and Signals panel use the state replayed from the attack of 20 November 2026, 05:35, served by a local server on 127.0.0.1 (hence one red source light). The build had a temporary, uncommitted change that let it use that server. Unlike the 1.8.12 setup, synthetic ADS-B aircraft from `scripts/responsywnosc/dane.cjs` were removed from that state. Captured with real taps (`adb shell input tap`), with WebView DevTools used only for waiting, reading state and camera positions.

Map settings (1.8.14, 25 November 2026, morning): `1814/set-mapa-{pl,en,uk}.jpg` replace
`1810/set-mapa` — debug build 1.8.14 (versionCode 145) on the Pixel 7 emulator at its physical
1080x2400 (the 1080x2340 override was reset for the series and restored afterwards), the same places
as the 1.8.11 frames. New: the tip for weaker phones under Map division (Provinces and turning off
the 3D view). Captured with the same WebView devtools automation as in 1.8.10.

County map (1.8.13, 23 November 2026, evening): `1813/mapa-powiaty-{pl,en,uk}.jpg` replace
`1811/mapa-powiaty` — debug build 1.8.13 (versionCode 144) on the Pixel 7 emulator at its physical
1080x2400 (an override to 1080x2340 left on the emulator was reset for the series and restored
afterwards), live server data at a quiet time (counties 0.1–0.5 pts below the threshold), the same
places as the 1.8.11 frames, zones layer off. The view is tilted (pitch 58°) over the Lublin region
so the county heights from 1.8.13 (8 km per point, below the threshold too) are visible; the
1.8.11 county card frames stay.

County map (1.8.10, 21 November 2026, evening): `1810/mapa-powiaty-{pl,en,uk}.jpg`,
`1810/karta-powiatu-{pl,en,uk}.jpg` and `1810/set-mapa-{pl,en,uk}.jpg` (the last replaces the
1.7.99 Map-settings capture, which had no Map division setting). Same debug build and emulator, live
server data (no county had an alert at that time, so the map shows borders and the outline of the
county of saved places only). The notifications-blocked warning was dismissed through the app's own
close setting, as a user would; nothing on screen was edited.

Sound settings (1.8.19, 7 December 2026, evening, about 21:23–21:28 CET): `1819/set-dzwiek-{pl,en,uk}.jpg`
and `1819/set-dzwiek2-{pl,en,uk}.jpg` replace `1795/set-dzwiek` and `1795/set-dzwiek2` (the old files
stay in the repository); `1819/set-dzwiek3-{pl,en,uk}.jpg` are new, because quiet hours moved further
down under the new “Strażnik siren volume” slider. Unchanged 1080 × 2400 screenshots of the **signed
release APK 1.8.19** (versionCode 150, the same file as the release) on the `Pixel_7` emulator with
Android 14, installed as an update over 1.8.17. The release build has no DevTools, so every screen was
opened with real taps and scrolled with `adb shell input swipe` over text. The siren slider was dragged
by hand to 61% so the banner level (50%) is visible, and set back to 100% after the series. For the
series the app had the notification permission (granted with `pm grant`), otherwise the section shows a
warning about the red channel sound that a configured phone does not see; the permission was revoked
again afterwards. No province was chosen, so no alerts could arrive. The language was switched with
`cmd locale set-app-locales` (pl-PL, en-GB, uk-UA), which also gives the 24-hour clock. The status bar
shows a 12-hour clock (9:23–9:28), as on that emulator; the navigation bar is the gesture bar of the
current system image, while the 1.7.95 frames still showed three buttons. Nothing on screen was edited.

## 1.8.23 — final series, 21 December 2026 (evening)

All `docs/screens/1823/*` frames (37 screens in Polish, English and Ukrainian) and 32 GROTA screens in
three languages (every GROTA screen except `g13`, `g29` and `g31`, described above) were captured on
21 December 2026 on the Pixel 7 emulator (Android 14, 1080 x 2400, no `wm size` override) from the debug
build of the release branch with the final map look: new object icons, grouping off by default, lime
green recently activated zones and country names fitted to the country size. Real taps through `adb`, the
state of the page checked over DevTools; nothing in the interface was retouched. Strażnik frames are
JPEG q88 at full size, GROTA frames are scaled to 720 x 1600 (JPEG q88).

Most frames show live data from about 20:00–20:30. `alarm*`, `alarm2*`, `mapa-powiaty*`,
`karta-powiatu*`, `panel-powiat*`, `panel-powiaty*`, `panel-woj*`, `group*` and the GROTA alert frames
(`g07`–`g09`, `g33`–`g36`) use the server state recorded on 12 December 2026, replayed locally;
no alert was sent to anyone. `alarm-wybor*` is the built-in test alert. The saved places, the note and the
recorded route in GROTA are sample data at public addresses in Lublin.
