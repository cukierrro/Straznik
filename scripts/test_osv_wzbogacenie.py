#!/usr/bin/env python3
"""osv_sprawdz.py: opis ryzyka z EPSS (FIRST) i KEV (CISA) — bez sieci (11.12.2026)."""
import sys
import urllib.error
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import osv_sprawdz as o  # noqa: E402

ODP = {
    o.OSV_VULN + "GHSA-jfh8-c2jp-5v3q": {"id": "GHSA-jfh8-c2jp-5v3q", "aliases": ["CVE-2021-44228"]},
    o.OSV_VULN + "PYSEC-2099-1": {"id": "PYSEC-2099-1", "aliases": ["GHSA-xxxx", "CVE-2099-12345"]},
    o.OSV_VULN + "GHSA-bez-cve": {"id": "GHSA-bez-cve", "aliases": []},
    o.KEV_URL: {"vulnerabilities": [{"cveID": "CVE-2021-44228"}, {"cveID": "CVE-2000-0001"}]},
}


def falszywe(url, limit=None):
    if url.startswith(o.EPSS_API):
        cve = url[len(o.EPSS_API):].split(",")
        tab = {"CVE-2021-44228": ("0.99999", "1.0"), "CVE-2099-12345": ("0.00042", "0.11")}
        return {"data": [{"cve": c, "epss": tab[c][0], "percentile": tab[c][1]} for c in cve if c in tab]}
    return ODP[url]


trafienia = [("npm", "log4j", "2.14", "GHSA-jfh8-c2jp-5v3q"), ("PyPI", "x", "1.0", "PYSEC-2099-1"),
             ("npm", "y", "2.0", "GHSA-bez-cve")]
r = o.wzbogac(trafienia, falszywe)
assert r["GHSA-jfh8-c2jp-5v3q"].startswith("CVE-2021-44228 · KEV: TAK"), r
assert "EPSS 100,00% (100. percentyl)" in r["GHSA-jfh8-c2jp-5v3q"], r
assert "KEV: nie" in r["PYSEC-2099-1"] and "EPSS 0,04% (11. percentyl)" in r["PYSEC-2099-1"], r
assert r["GHSA-bez-cve"] == "brak numeru CVE — EPSS/KEV nieznane", r

# Źródła niedostępne: raport mówi to wprost, nie udaje „nie”.
def padniete(url, limit=None):
    if url.startswith(o.OSV_VULN):
        return ODP[url]
    raise urllib.error.URLError("brak sieci")
r = o.wzbogac(trafienia[:1], padniete)
assert "KEV: nie udało się sprawdzić" in r["GHSA-jfh8-c2jp-5v3q"] and "EPSS: nie udało się sprawdzić" in r["GHSA-jfh8-c2jp-5v3q"], r

# Alias tylko w samym identyfikatorze (OSV niedostępne) — nadal znajdzie CVE.
assert o.cve_z_aliasow("CVE-2024-3094", {}) == ["CVE-2024-3094"]
assert o.cve_z_aliasow("GHSA-1", {"aliases": ["CVE-2024-1", "CVE-24-1"]}) == []
print("OK — osv_sprawdz: KEV i EPSS przy znaleziskach, brak danych zgłaszany wprost")
