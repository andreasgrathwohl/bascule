"""Bestand und Preis aller Bauteile bei JLCPCB abfragen (öffentliche Suche, ohne Anmeldung). Aufruf: python3 bestand.py [Stück]"""
import json, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from design import PARTS
n = int(sys.argv[1]) if len(sys.argv) > 1 else 5
teile = {}
for p in PARTS:
    if p["lcsc"]: teile.setdefault(p["lcsc"], [p["mpn"], []])[1].append(p["ref"])
def frage(c):
    r = subprocess.run(["curl", "-s", "-m", "30", "-A", "Mozilla/5.0", "-H", "Content-Type: application/json", "-X", "POST", "https://jlcpcb.com/api/overseas-pcb-order/v1/shoppingCart/smtGood/selectSmtComponentList/v2",
                        "-d", json.dumps({"keyword": c, "currentPage": 1, "pageSize": 25})], capture_output=True, text=True)
    try: return next((x for x in json.loads(r.stdout)["data"]["componentPageInfo"]["list"] if x["componentCode"] == c), None)
    except Exception: return None
with ThreadPoolExecutor(4) as ex: erg = dict(zip(teile, ex.map(frage, teile)))
summe = 0; fehlt = 0; erweitert = 0
for c, (mpn, refs) in teile.items():
    x = erg[c]
    if not x: print(f"{c:10} {mpn:28} NICHT GEFUNDEN"); fehlt += 1; continue
    need = n * len(refs); preis = x["componentPrices"][0]["productPrice"] if x.get("componentPrices") else 0
    for q in x.get("componentPrices", []):
        if need >= q["startNumber"]: preis = q["productPrice"]
    ok = x["stockCount"] >= need + 20; fehlt += not ok; erweitert += x["componentLibraryType"] != "base"; summe += preis * need
    print(f"{c:10} {x['componentModelEn']:28} {x['stockCount']:>9} {'Basic' if x['componentLibraryType'] == 'base' else 'Extended':9}{preis:8.4f} $ x {need:3} {'ok' if ok else 'ZU WENIG'}{'' if x['componentModelEn'] == mpn else '   Bezeichnung in design.py: ' + mpn}")
print(f"{len(teile)} Positionen, davon {erweitert} Extended; Bauteile für {n} Platinen {summe:.0f} $; Probleme: {fehlt}")
