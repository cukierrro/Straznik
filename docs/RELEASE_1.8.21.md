# Wydanie 1.8.21 — płaska mapa 2D, kamery z Bieszczadów

versionCode 152, versionName 1.8.21. 18 grudnia 2026. Wspólny numer dla Androida i iPhone'a.

<!-- zmiany -->
- Mapa 2D: po wyłączeniu widoku 3D kolor powiatu lub województwa leży w jego granicach i nie wychodzi przy przybliżeniu na sąsiednie obszary.
- Kamery: siedem kamer z Bieszczadów przy granicy z Ukrainą — Czaszyn, Arłamów, Lutowiska, Połonina Wetlińska, Muczne i Cisna.
<!-- /zmiany -->

Obie zmiany przyszły w zgłoszeniach od użytkowników. Strona straznik.eu działa tak od 16–17 grudnia 2026; aplikacja dostaje to w tym wydaniu.

## Mapa 2D

Zgłoszenie z 17 grudnia 2026: po wyłączeniu widoku 3D kolor strefy „zachodził” przy przesuwaniu mapy na sąsiednie obszary, najmocniej przy dużym przybliżeniu na granicy.

Przyczyna: przycisk 2D ustawiał tylko kamerę pionowo, a województwa, powiaty i strefy PAŻP były dalej rysowane jako bryły o wysokości zależnej od punktów (16 km na punkt województwa, 8 km powiatu). Wierzch wysokiej bryły oglądanej z góry wychodzi powiększony i przesunięty od środka ekranu, a przy przybliżeniu bywa wyżej niż sama kamera.

Teraz w widoku 2D bryły mają wysokość 0 — zostaje płaskie wypełnienie w prawdziwych granicach. Widok 3D wygląda jak dotąd. Lekki tryb strony (domyślnie płaski) zyskuje na tym tak samo.

## Kamery z Bieszczadów

Zgłoszenie z 20 listopada 2026: kamery, które pokazują duży kawałek nieba blisko granicy z Ukrainą. W województwie podkarpackim doszły: Czaszyn (dwie), Arłamów, Lutowiska — punkt widokowy, Połonina Wetlińska — Chatka Puchatka, Muczne — Bukowe Berdo i Cisna — panorama.

Jak pozostałe kamery są to odnośniki bez podglądu: regulamin worldcam.pl nie pozwala pokazywać ich miniatur w cudzej aplikacji. Cztery z nich (Lutowiska, Połonina, Muczne, Cisna) worldcam.pl tylko podlinkowuje — obraz jest na stronie źródłowej. Opis w okienku kamer mówi teraz, że lista to kamery, które nadawały przy budowie, oraz kilka zgłoszonych przez użytkowników, i że „większość” kamer pokazuje ziemię, nie niebo. Kamery nadal nie są sposobem wypatrywania obiektów.
