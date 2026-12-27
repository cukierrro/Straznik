// GROTA mówi w Zasadach → „Twoje dane”, co dzieje się z miejscami, notatkami i trasami. Do 26.12.2026 obiecywała,
// że „kopia zapasowa Androida może przenieść je na Twoje konto Google”, choć aplikacja ma android:allowBackup="false"
// (wyszło przy prośbie użytkownika o kopię ustawień). Pilnujemy, żeby zdanie w GROTCIE zgadzało się z manifestem.
// Uruchom: node scripts/test_grota_kopia_zapasowa.cjs
"use strict";
const fs = require("fs"), path = require("path"), assert = require("assert");
const KORZEN = path.join(__dirname, "..");
const czytaj = (p) => fs.readFileSync(path.join(KORZEN, p), "utf8").replace(/\r\n/g, "\n");
const manifest = czytaj("android-app/android/app/src/main/AndroidManifest.xml");
const G = czytaj("grota/grota.js");
const m = manifest.match(/android:allowBackup="(true|false)"/);
assert.ok(m, "w manifeście brak android:allowBackup — ustal świadomie, co z kopią zapasową");
const kopiaWlaczona = m[1] === "true";

// zdanie dla Androida to druga gałąź warunku NA_IOS w akapicie „Twoje dane”
const z = G.match(/NA_IOS \? T\("[^"]*"\) : T\("([^"]*)"\)/);
assert.ok(z, "nie znaleziono zdania o kopii zapasowej (NA_IOS ? … : …) w grota.js");
const zdanie = z[1];
const obiecuje = /może przenieść|przenosi|na Twoje konto Google/.test(zdanie) && !/nie obejmuje|wyłączona/.test(zdanie);
if (kopiaWlaczona) assert.ok(!/nie obejmuje|wyłączona/.test(zdanie), `allowBackup=true, a GROTA mówi, że kopii nie ma: „${zdanie}”`);
else assert.ok(!obiecuje && /nie obejmuje|wyłączona/.test(zdanie), `allowBackup=false, a GROTA mówi: „${zdanie}”`);

for (const j of ["grota/jezyk-en.js", "grota/jezyk-uk.js"]) {
  const s = czytaj(j);
  assert.ok(s.includes(`"${zdanie}":`), `${j}: brak tłumaczenia zdania o kopii zapasowej`);
}
console.log(`OK  zdanie o kopii zapasowej Androida zgodne z manifestem (allowBackup=${m[1]}): „${zdanie}”`);
