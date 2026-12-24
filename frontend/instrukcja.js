/* Przeniesione z index.html 31.10.2026 (1.8.04): CSP aplikacji i strony nie wpuszcza
   skryptów wpisanych w stronę ('unsafe-inline'), więc każdy skrypt jest osobnym plikiem.
   Wczytywany synchronicznie w <head> — wykonuje się przed pierwszym renderem jak dawniej. */
/* Instrukcja pasująca do telefonu i języka (21.09.2026). iPhone ma osobną, bo alarmy,
   zgody i aktualizacje działają tam inaczej. Tu, a nie w app.js: index.html nie jest
   trzymany w Cloudflare, więc zmiana dociera bez podbijania wersji skryptów. */
/* Ukraiński doszedł 22.12.2026 wraz z `iphone-uk.html`. Wcześniej ukraiński telefon
   dostawał z tych odnośników instrukcję POLSKĄ — bo liczył się tylko angielski.
   Nieznany język zostaje przy polskim, jak dotąd. */
(function () {
  var root = document.documentElement.classList;
  var ios = root.contains("ios-app") || root.contains("ua-ios");
  var lang = (window.I18N && window.I18N.lang) || "pl";
  var strony = { pl: "", en: "en.html", uk: "uk.html" };
  var iphone = { pl: "iphone.html", en: "iphone-en.html", uk: "iphone-uk.html" };
  var page = (ios ? iphone : strony)[lang];
  if (page === undefined) page = ios ? iphone.pl : strony.pl;
  if (!page) return;
  var links = document.querySelectorAll('a[href="https://cukierrro.github.io/Straznik/"]');
  for (var i = 0; i < links.length; i++) links[i].href = "https://cukierrro.github.io/Straznik/" + page;
})();
