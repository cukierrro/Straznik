// Klucz ?v= w index.html musi być nie starszy niż plik, który opisuje.
//
// 24.09.2026: `frontend/aircraft-photos.js` zmienił się 23.09 (ukraiński podpis
// pod zdjęciem maszyny), ale w index.html został przy `?v=1.7.19` z 9 września.
// Cloudflare i przeglądarki serwowały więc wersję sprzed poprawki i ukraiński
// użytkownik widział polski podpis. Tego samego dnia ta sama pułapka złapała
// `app.js` — klucz podbity raz przy wydaniu, a frontend zmieniał się jeszcze
// trzy razy po nim. Dwa razy w jeden dzień to za dużo, żeby pilnować tego z głowy.
//
// 26.09.2026: ta sama regresja, tylko rozłożona na dwie gałęzie. `origin/main`
// podbił `app.js` i `engine.js` na `?v=1.7.79a` przy poprawkach RCB i to poszło
// na produkcję — Cloudflare i przeglądarki ten klucz już widziały. Niezależnie
// gałąź z poprawkami MLAT ruszyła te same pliki i też ustawiła `?v=1.7.79a`.
// Po scaleniu pliki mają obie zmiany pod kluczem, który jest już rozdany, czyli
// znowu stara treść u użytkownika. Reguła przodka tego nie widzi: oba commity
// są przodkami scalenia, więc przechodzi. Kolizję wyłapało wtedy ręczne
// porównanie gałęzi, zanim doszło do scalenia.
//
// Zasada pierwsza: dla każdego pliku z katalogu frontend/ podpiętego w index.html
// commit, który ostatnio ruszył TEN PLIK, musi być przodkiem commitu, który
// ostatnio ruszył JEGO LINIĘ w index.html (albo być tym samym commitem). Inaczej
// znaczy, że plik zmieniono, a klucza nie podbito.
//
// Zasada druga: jeżeli treść zasobu różni się od tej z `origin/main`, to jego
// klucz musi się różnić od klucza, który ma `origin/main`. Klucz raz wypuszczony
// opisuje dokładnie jedną treść i nie wolno pod niego podłożyć innej.
//
// Nie wymagamy jednego wspólnego klucza dla wszystkich plików — pliki, które się
// nie zmieniają (katalog zdjęć, miejsca), nie mają po co być pobierane od nowa
// przy każdym wydaniu.
//
// Uruchomienie: node scripts/test_klucze_cache.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const INDEX = 'frontend/index.html';
/* Zasoby z ?v= wiszą nie tylko w index.html. Od 27.09.2026 wersję w adresie mają też
   pliki .geojson i lista kamer, pobierane z app.js i engine.js — dostały przez to roczny
   cache w przeglądarce. Gdyby test ich nie pilnował, zapomniany klucz oznaczałby starą
   mapę granic u użytkownika przez rok: ta sama pułapka, dla której ten test powstał,
   tylko znacznie dotkliwsza niż przy pliku .js. */
const ZRODLA = [INDEX, 'frontend/app.js', 'frontend/engine.js'];
const WZOR_ZASOBU = /["']((?:[A-Za-z0-9._-]+\/)*[A-Za-z0-9._-]+)\?v=([A-Za-z0-9._-]*)["']/g;

function git(...args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
}

/* Git, który na brak referencji odpowiada null zamiast wywracać test. */
function gitCiche(...args) {
  try { return git(...args); } catch { return null; }
}

/* Wszystkie lokalne zasoby podpięte w index.html razem z ich kluczem. */
function podpiete() {
  const out = [];
  for (const zrodlo of ZRODLA) {
    const tekst = fs.readFileSync(path.join(ROOT, zrodlo), 'utf8');
    for (const m of tekst.matchAll(WZOR_ZASOBU)) {
      const plik = `frontend/${m[1]}`;
      if (fs.existsSync(path.join(ROOT, plik))) out.push({ nazwa: m[1], plik, klucz: m[2], zrodlo });
    }
  }
  return out;
}

/* Stan origin/main: to, co Cloudflare i przeglądarki już widziały.
   Brak tej referencji (świeży klon, brak sieci) to stan środowiska, nie błąd
   wydania — wtedy drugiej zasady po prostu nie da się sprawdzić. Nie pobieramy
   niczego z sieci, bo test ma działać offline. */
function stanMain() {
  const ref = gitCiche('rev-parse', '--verify', 'origin/main^{commit}');
  if (!ref) return null;
  // Gałąź, która nie wyprzedza origin/main (świeży klon, praca tuż po wydaniu),
  // nie wnosi własnej treści — nie ma czego porównywać.
  let wyprzedzamy = true;
  try { git('merge-base', '--is-ancestor', 'HEAD', ref); wyprzedzamy = false; } catch { /* wyprzedzamy */ }
  const klucze = new Map();   // "plik źródłowy|nazwa zasobu" -> klucz
  for (const zrodlo of ZRODLA) {
    const tekst = gitCiche('show', `${ref}:${zrodlo}`);
    if (tekst) for (const m of tekst.matchAll(WZOR_ZASOBU)) klucze.set(`${zrodlo}|${m[1]}`, m[2]);
  }
  return { ref, wyprzedzamy, klucze };
}

/* Skrót treści pliku w danej rewizji — null, gdy rewizja go nie zna. */
function tresc(rewizja, plik) {
  return gitCiche('rev-parse', `${rewizja}:${plik}`);
}

const ZASOBY = podpiete();
const MAIN = stanMain();

test('index.html w ogóle podpina zasoby z kluczem (test nie zjada sam siebie)', () => {
  assert.ok(ZASOBY.length >= 5, `znalazłem tylko ${ZASOBY.length} zasobów z ?v= — zmienił się zapis w index.html?`);
});

for (const { nazwa, plik, klucz, zrodlo } of ZASOBY) {
  test(`${nazwa} (z ${zrodlo}): klucz ?v=${klucz} nie jest starszy od pliku`, () => {
    if (git('status', '--porcelain', '--', plik)) {
      // Plik ma niezacommitowane zmiany — klucz podbija się przy commicie, nie teraz.
      return;
    }
    const cPlik = git('log', '-1', '--format=%H', '--', plik);
    // -G: ostatni commit, który ruszył linię pasującą do wzorca w index.html
    const wzor = nazwa.split('.').join('[.]') + '[?]v=';
    // --diff-merges=first-parent: klucz podbity przy rozwiązywaniu konfliktu w commicie SCALENIA
    // (27.12.2026, scalenie main do 1.8.25 — app.js?v=1.8.25a) bez tego jest niewidoczny dla -G,
    // bo git log domyślnie nie porównuje scaleń z rodzicami; test wskazywał wtedy starszy commit z main.
    const cKlucz = git('log', '-1', '--format=%H', '--no-patch', '--diff-merges=first-parent', '-G', wzor, '--', zrodlo);
    // Klucz dopiero wpisany i jeszcze niezacommitowany: w historii źródła nie ma go
    // z czym porównać. Sprawdzi się przy następnym uruchomieniu, już po commicie.
    if (!cKlucz && git('status', '--porcelain', '--', zrodlo)) return;
    assert.ok(cPlik, `brak historii dla ${plik}`);
    /* Commit SCALENIA liczy sie jako zmiana pliku, choc nie wnosi tresci ponad
       to, co bylo juz na scalanych galeziach — a tam klucz byl podbity jak
       trzeba. Ta asercja jest dyscyplina „na commit" i z natury nie przezywa
       scalenia; prawdziwego niezmiennika (klucz nie moze powtarzac klucza, pod
       ktorym Cloudflare rozdalo juz INNA tresc) pilnuje druga asercja,
       porownujaca z origin/main. Dlatego tu przepuszczamy scalenia — na samych
       galeziach, przed scaleniem, sprawdzenie dziala bez zmian. */
    const rodzice = git('rev-list', '--parents', '-n', '1', cPlik).trim().split(/[ ]+/).length - 1;
    if (rodzice > 1) return;
    assert.ok(cKlucz, `nie znalazłem w historii ${zrodlo} linii z ${nazwa}?v=`);
    let ok = true;
    try { git('merge-base', '--is-ancestor', cPlik, cKlucz); } catch { ok = false; }
    /* Rodzeństwo z przeszczepu. Ta sama zmiana bywa na dwóch gałęziach jako DWA
       commity o różnych identyfikatorach — `acbce4f` i `6bd0877` z 20.11.2026 mają
       ten sam opis i tę samą treść. Gałąź iOS ma w historii oba, więc
       `git log -1 -- plik` trafia w ten, który nie jest przodkiem commitu klucza,
       choć klucz podbito dokładnie dla TEJ treści i rozdano ją już użytkownikom.
       Przepuszczamy wyłącznie wtedy, gdy plik ma IDENTYCZNY blob w obu commitach
       i żaden z nich nie jest przodkiem drugiego. Prawdziwy pad — klucz starszy od
       NOWEJ treści pliku — zostaje czerwony: tam commit klucza JEST przodkiem
       commitu pliku, a bloby się różnią. (Dopisane 24.12.2026 przy iOS 1.8.24,
       uzgodnione z sesją główną; asercja bez zmian.) */
    if (!ok) {
      let kluczPrzodkiem = true;
      try { git('merge-base', '--is-ancestor', cKlucz, cPlik); } catch { kluczPrzodkiem = false; }
      const blobPliku = tresc(cPlik, plik);
      if (!kluczPrzodkiem && blobPliku && blobPliku === tresc(cKlucz, plik)) return;
    }
    assert.ok(ok,
      `${plik} zmieniono w ${cPlik.slice(0, 7)} (${git('log', '-1', '--format=%ad', '--date=short', cPlik)}), `
      + `a klucz ?v=${klucz} ostatnio ruszono w ${cKlucz.slice(0, 7)} `
      + `(${git('log', '-1', '--format=%ad', '--date=short', cKlucz)}) — podbij klucz w ${zrodlo}`);
  });

  test(`${nazwa} (z ${zrodlo}): klucz ?v=${klucz} nie powtarza klucza z origin/main`, (t) => {
    if (!MAIN) return t.skip('brak origin/main lokalnie — nie ma z czym porównać');
    if (!MAIN.wyprzedzamy) return t.skip('gałąź nie wyprzedza origin/main — nie wnosi własnej treści');
    if (git('status', '--porcelain', '--', plik)) {
      return t.skip('niezacommitowane zmiany — klucz podbija się przy commicie');
    }
    const zMain = tresc(MAIN.ref, plik);
    if (!zMain) return;                        // plik dodany na gałęzi, main go nie zna
    if (tresc('HEAD', plik) === zMain) return; // ta sama treść może mieć ten sam klucz
    const kluczMain = MAIN.klucze.get(`${zrodlo}|${nazwa}`);
    if (kluczMain === undefined) return;       // main nie podpina tego pliku w tym źródle
    assert.notEqual(klucz, kluczMain,
      `${plik} różni się od wersji z origin/main (${MAIN.ref.slice(0, 7)}), `
      + `a klucz ?v=${klucz} jest dokładnie ten sam co tam — ten klucz Cloudflare i przeglądarki `
      + 'już rozdały dla treści z main, więc po scaleniu użytkownik dostanie starą. '
      + `Nadaj na gałęzi własny klucz (np. ?v=${klucz}-${nazwa.split('.')[0]}) albo od razu klucz wydania.`);
  });
}
