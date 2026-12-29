"""Prüft den ganzen Weg des Zusammenbaus, nicht nur die Endlage. Endet mit Fehler, wenn etwas anstößt oder zu eng wird.

Alle Teile haben Größtmaße (TEILE in schale.py). Jeder Schritt läuft über dichte Zwischenlagen; gemessen wird der kleinste Abstand
der echten Körper. Die Schrittweite ist kleiner als das dünnste Teil im Weg.
Aufruf: python pruefen_montage.py [Ordner der STEP-Dateien]   Ohne Ordner wird die Quelle geprüft.
"""
import sys
import cadquery as cq
from OCP.BRepExtrema import BRepExtrema_DistShapeShape
from schale import *
from boden import boden, keil, keile
if len(sys.argv) > 1:
    S, U = (cq.importers.importStep(f"{sys.argv[1]}/bascule-{n}.step").val() for n in ("shell", "base"))
else: S, U = schale().val(), boden().val()
fehler = []
def bb(k): b = k.BoundingBox(); return b.xmin, b.xmax, b.ymin, b.ymax, b.zmin, b.zmax
def kastenabstand(a, b): return max(0, *(max(a[i] - b[i + 1], b[i] - a[i + 1]) for i in (0, 2, 4)))
def abstand(a, b, genug=.8):
    """Abstand zweier Körper, höchstens genug; 0 bei Berührung oder Überschneidung"""
    if kastenabstand(bb(a), bb(b)) > genug: return genug
    d = BRepExtrema_DistShapeShape(a.wrapped, b.wrapped)
    return 0 if d.InnerSolution() else min(genug, d.Value())
def ausschnitt(g, k, lagen, rand=.9):
    """Nur der Teil von g, an dem k auf seinem Weg vorbeikommt; macht die Messung schnell, ohne sie zu ändern"""
    if len(g.Faces()) < 30: return g
    b = bb(k); m = [(min(l[i] for l in lagen), max(l[i] for l in lagen)) for i in range(3)]
    v = g.intersect(quader(b[0] + m[0][0] - rand, b[1] + m[0][1] + rand, b[2] + m[1][0] - rand, b[3] + m[1][1] + rand, b[4] + m[2][0] - rand, b[5] + m[2][1] + rand).val())
    return v if v.Solids() else None
def weg(name, beweglich, fest, lagen, soll, erwartet_frei=True):
    """beweglich, fest: [(Name, Körper)]; lagen: [(dx, dy, dz)]. Meldet je Schritt den engsten Punkt."""
    eng = (9, ""); r = None
    for n, k in beweglich:
        for f, g in fest:
            g = ausschnitt(g, k, lagen)
            for l in lagen if g else ():
                d = abstand(k.moved(cq.Location(cq.Vector(*l))), g)
                if d < eng[0]: eng = (d, f"{n} / {f} bei Versatz {tuple(round(v, 2) for v in l)}")
                if abs(l[2]) > .1 and (r is None or d < r[0]): r = (d, n)
    ok = (eng[0] >= soll - 1e-6) == erwartet_frei
    if not ok: fehler.append(name)
    unterwegs = f"; unterwegs {'' if r[0] < .8 else 'über '}{r[0]:.2f} ({r[1]})" if r else ""
    print(f"{'ok    ' if ok else 'FEHLER'} {name}: engste Stelle {eng[0]:.2f} mm ({eng[1]}){unterwegs}, verlangt {'>= %.2f' % soll if erwartet_frei else 'Anstoß'}", flush=True)
def strecke(a, b, schritt):
    n = max(1, math.ceil(max(abs(p - q) for p, q in zip(a, b)) / schritt - 1e-9))
    return [tuple(p + (q - p) * i / n for p, q in zip(a, b)) for i in range(n + 1)]
P = [(n, teil(n, *m).val()) for n, *m in TEILE]
platine = [p for p in P if p[0].startswith("Platine")]
rest = [p for p in P if not p[0].startswith("Platine")]
ring_lose, ring_fest = [("Dichtring lose", dichtring(1.5).val())], [("Dichtring", dichtring(.9).val())]
boden_ = [("Boden", U)]
VOR = 1.0    # so weit hinten wird die Platine abgesenkt, damit Nase und ungepresster Ring vor der Wand bleiben
AUFLAGE = .02

# 0. Stimmen Umriss und große Bauteile noch mit der Platine überein?
import re
from design import PARTS     # Pfad setzt schale.py
pcb = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "platine", "kicad", "bascule.kicad_pcb")).read()
ecken = {(round(float(x) - 100, 2), round(100 - float(y), 2)) for z in re.findall(r"\(gr_line(.*?)\(uuid", pcb, re.S) if "Edge.Cuts" in z for x, y in re.findall(r"\((?:start|end) ([\d.]+) ([\d.]+)\)", z)}
soll = {(x, y) for x in (-30, 30) for y in (-9, 9)} | {(-24, 9), (-24, 15), (24, 15), (24, 9), (24.2, -9), (24.2, -14.6), (12.9, -14.6), (12.9, -15), (-24, -15), (-24, -9)}
lage = {"U4": "GPS", "D1": "LED", "U1": "ESP32", "U3": "Speicher", "U2": "Bewegungssensor", "U5": "U5", "U6": "U6", "U7": "U7", "U8": "U8", "C18": "C18"}
falsch = [f"Ecke {e}" for e in soll - ecken] + [r for p in PARTS for r in [p["ref"]] if r in lage and not any(n == lage[r] and all(abs((a + b) / 2 - m) < .1 for a, b, m in ((q[0], q[1], p["x"]), (q[2], q[3], p["y"]))) for n, *q in TEILE)]
bekannt = set(lage) | {"J1", "BT1", "BT2"} | {n for n, *_ in TEILE}
falsch += [p["ref"] for p in PARTS if p["ref"] not in bekannt and not p["ref"].startswith("TP")]
j1 = next(p for p in PARTS if p["ref"] == "J1"); falsch += [] if (j1["x"], j1["y"]) == (USB_X, -14.6) else ["J1"]
if falsch: fehler.append("Platine geändert")
print(f"{'FEHLER' if falsch else 'ok    '} 0 Umriss und {len(PARTS)} Bauteile wie in platine/ {falsch or ''}")
# 1. Platine mit Akku, Drähten und losem Ring auf den Boden. Sie liegt am Ende auf den Pfosten, deshalb .02 Restabstand als Sollwert.
sink = strecke((0, VOR, 14), (0, VOR, AUFLAGE), .4)
weg("1 Platine absenken", P + ring_lose, boden_, sink, AUFLAGE)
for x in (-.15, .15): weg(f"1 dasselbe, Platine {x:+} mm längs", platine + rest, boden_, [(x + l[0], *l[1:]) for l in sink[::4] + sink[-1:]], AUFLAGE)
weg("1 Gegenprobe: ohne Versatz nach hinten", P, boden_, strecke((0, 0, 14), (0, 0, AUFLAGE), .4), AUFLAGE, erwartet_frei=False)
# 2. nach vorn schieben: Nase in die Wand
weg("2 Platine nach vorn schieben", P, boden_, strecke((0, VOR, AUFLAGE), (0, 0, AUFLAGE), .1), AUFLAGE)
innen = -IB / 2
# Ring: muss ganz auf der ebenen Innenfläche der Wand aufliegen, und der Spalt muss im Fenster des Herstellers liegen
spur = langloch(USB_X, USB_Z, *RING[:2], innen - .05, innen).cut(langloch(USB_X, USB_Z, 9.4, 3.6, -20, 0)).val()
anteil = U.intersect(spur).Volume() / spur.Volume(); 
if anteil < .999: fehler.append("Ringfläche")
print(f"{'ok    ' if anteil >= .999 else 'FEHLER'} 2 Dichtring liegt zu {anteil * 100:.1f} % auf der USB-Wand des Bodens (Fläche {spur.Volume() / .05:.1f} mm2)")
for d in (KEIL - .1, KEIL, KEIL + .1):
    spalt = -14.6 - innen + (9.0 - (KEIL_Y - d)) * -1
    im = .8 - 1e-9 <= spalt <= 1.0 + 1e-9
    if not im: fehler.append("Ringspalt")
    print(f"{'ok    ' if im else 'FEHLER'} 2 Keil {d:.1f} mm: Ring auf {spalt:.2f} mm gepresst (Hersteller 0,8 bis 1,0)")
# 3. Keile von oben zwischen Säule und Platinenkante; seitliches Spiel gibt der Druck des Rings vor, geprüft mit einem 0,05 dünneren Keil
K = [("Keil", keil(KEIL - .05, m * 26.9, KEIL_Y - KEIL + .025).val()) for m in (1, -1)]
weg("3 Keile einstecken", K, boden_ + P, strecke((0, 0, 9), (0, 0, 0), .8), .02)
# 4. Schale senkrecht darüber
KF = [("Keil", k.val()) for k in keile()]
hoch = strecke((0, 0, -14), (0, 0, -AUFLAGE), .4)     # gerechnet als Heben der Platine in die Schale, das ist dasselbe
weg("4 Schale über Boden", boden_, [("Schale", S)], hoch, AUFLAGE)
weg("4 Schale über Platine, Ring, Keile", P + ring_fest + KF, [("Schale", S)], hoch, .05)
weg("4 Akku nach dem Schließen", [("Akku", dict(P)["Akku"])], [("Schale", S), ("Boden", U)], [(0, 0, 0)], .69)
weg("4 GPS nach dem Schließen", [("GPS", dict(P)["GPS"])], [("Schale", S), ("Boden", U)], [(0, 0, 0)], .3)
# 5. Schrauben von unten; in der Schale schneiden sie das Gewinde, dort zählt nur die Tiefe
for i, (x, y) in enumerate((x, y) for x in (DX, -DX) for y in (DY, -DY)):
    schaft = cq.Workplane("XY", origin=(x, y, 0)).circle(1.0).extrude(10).val()
    weg(f"5 Schraube {i + 1}", [("Schraube", schaft)], boden_ + P + KF, strecke((0, 0, -11), (0, 0, 0), .5), .1)
    kern = cq.Workplane("XY", origin=(x, y, SAEULE + .01)).circle(.84).extrude(10.05 - SAEULE).val()
    if S.intersect(kern).Volume() > .01: fehler.append("Kernloch"); print("FEHLER 5 Kernloch zu kurz oder versetzt")
# 6. Größter USB-C-Stecker: Griff 12,35 x 6,5, Blech 8,34 x 2,56, 6,65 mm lang, Ecken fast scharf; Griff bis 0,05 vor den Muldenboden
griff = cq.Workplane("XZ", origin=(USB_X, -16.45, USB_Z)).rect(12.35, 6.5).extrude(20).edges("|Y").fillet(.3).val()
blech = langloch(USB_X, USB_Z, 8.34, 2.56, -16.45, -16.45 + 6.65).val()
weg("6 Stecker einstecken", [("Griff", griff), ("Blech", blech)], [("Schale", S), ("Boden", U)], strecke((0, -8, 0), (0, 0, 0), .5), .05)
print(f"       Griff endet {-16.1 + 16.45:.2f} mm vor der Buchse; ganz gesteckt wären es 0")
# 7. Klebefuge: Boden und Schale berühren sich nur über die Auflage der Säulen; Fuge messen
fugen = [("Fuge USB-Wand", quader(9, 28, -17.05, -15.55, 1.7, 12.3).val())]
w1, w2 = U.intersect(fugen[0][1]), S.intersect(quader(9, 28, -17.05, -15.55, 0, 14).val())
d = abstand(w1, w2)
print(f"{'ok    ' if .15 <= d <= .35 else 'FEHLER'} 7 Klebefuge an der USB-Wand {d:.2f} mm")
if not .15 <= d <= .35: fehler.append("Fuge")
print("Weg frei" if not fehler else f"NICHT MONTIERBAR: {', '.join(fehler)}"); sys.exit(bool(fehler))
