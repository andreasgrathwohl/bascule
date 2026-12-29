"""Stückliste und Bestückungsplan für JLCPCB aus dem fertigen Board.

Die Drehwinkel zählt JLCPCB ab der Lage im LCSC-Gehäuse, nicht ab der in KiCad. Deshalb wird jedes Bauteil
über seine Padlagen eingepasst (lcsc/pads.json) statt über eine Tabelle von Korrekturwinkeln.
"""
import csv, json, math, os, sys
import pcbnew
from design import PARTS
H = os.path.dirname(os.path.abspath(__file__)); board, out = sys.argv[1:3]
b = pcbnew.LoadBoard(board); EE = json.load(open(os.path.join(H, "lcsc", "pads.json"))); mm = 1e6
rows, bom, schlecht = [], {}, 0
for p in PARTS:
    if not p["lcsc"]: continue
    f = b.FindFootprintByReference(p["ref"]); assert f and f.GetFieldText("LCSC") == p["lcsc"], p["ref"]
    bot = f.IsFlipped(); assert bot == (p["side"] == "B")
    pos = f.GetPosition(); X, Y = pos.x / mm, -pos.y / mm
    s = -1 if bot else 1                      # Ansicht von der bestückten Seite
    mine = {}
    for q in f.Pads():
        if q.GetNumber(): mine.setdefault(q.GetNumber(), []).append((s * (q.GetPosition().x / mm - X), -q.GetPosition().y / mm - Y))
    e = {}
    for n, x, y in EE.get(p["lcsc"], []): e.setdefault(n, []).append((x, -y))
    if p["sym"] == "LED": e = {{"1": "2", "2": "1"}[k]: v for k, v in e.items()}  # bei LCSC ist 2 die Kathode, bei KiCad 1
    gem = [n for n in mine if len(mine[n]) == 1 and len(e.get(n, [])) == 1]
    if len(gem) >= 2:
        best = None
        for w in (0, 90, 180, 270):
            c, d = math.cos(math.radians(w)), math.sin(math.radians(w))
            r = {n: (e[n][0][0] * c - e[n][0][1] * d, e[n][0][0] * d + e[n][0][1] * c) for n in gem}
            tx = sum(mine[n][0][0] - r[n][0] for n in gem) / len(gem); ty = sum(mine[n][0][1] - r[n][1] for n in gem) / len(gem)
            err = max(math.hypot(mine[n][0][0] - r[n][0] - tx, mine[n][0][1] - r[n][1] - ty) for n in gem)
            if best is None or err < best[0]: best = (err, w, tx, ty)
        err, w, tx, ty = best
        if err > 0.3: schlecht += 1
        note = f"{len(gem)} Pads, Abweichung {err:.2f} mm"
    else:
        w, tx, ty, note = (0 if p["ref"] == "J1" else None), 0, 0, "kein LCSC-Gehäuse: Lage in der Vorschau prüfen"
        if p["ref"] == "J1": ty = 3.5         # Mitte des Steckerkörpers
        else: schlecht += 1
    rows.append((p["ref"], X + s * tx, Y + ty, "Bottom" if bot else "Top", w, note))
    bom.setdefault((p["lcsc"], p["val"], p["fp"].split(":")[1], p["mpn"]), []).append(p["ref"])
with open(os.path.join(out, "bascule-cpl.csv"), "w", newline="") as h:
    c = csv.writer(h); c.writerow(["Designator", "Mid X", "Mid Y", "Layer", "Rotation"])
    for r, x, y, l, w, _ in rows: c.writerow([r, f"{x:.3f}mm", f"{y:.3f}mm", l, w])
with open(os.path.join(out, "bascule-bom.csv"), "w", newline="") as h:
    c = csv.writer(h); c.writerow(["Comment", "Designator", "Footprint", "JLCPCB Part #", "Manufacturer Part Number"])
    for (l, v, f, m), r in bom.items(): c.writerow([v, ",".join(r), f, l, m])
for r in rows:
    if r[0][0] in "UJD" or r[4] is None or "Abw" in r[5] and float(r[5].split()[-2]) > 0.3: print(r[0], f"{r[1] - 100:.2f} {r[2] + 100:.2f}", r[3], r[4], r[5])
print("Bauteile", len(rows), "Positionen", len(bom), "unklar", schlecht); sys.exit(bool(schlecht))
