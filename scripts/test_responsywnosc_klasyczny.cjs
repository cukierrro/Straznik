// Ten sam test szerokości ekranów co test_responsywnosc.cjs, ale w wyglądzie „Klasyczny”
// (przełącznik od 1.8.23). Osobny plik, żeby oba przebiegi szły w zestawie równolegle.
// Uruchomienie: node scripts/test_responsywnosc_klasyczny.cjs [--szybko]
"use strict";
process.env.STRAZNIK_TEST_WYGLAD = "klasyczny";
require("./test_responsywnosc.cjs");
