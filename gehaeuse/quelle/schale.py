"""Gehäuse zur Platine Rev. 1: Maße, Schale und Ausgabe aller Dateien. Der Boden steht in boden.py.
Die *.part.txt sind der ältere Entwurf, bei dem sich die Platine nicht einsetzen ließ.

Koordinaten: Mitte = 0, x längs, y quer, z nach oben ab Unterseite des Bodens. Platine z 4,4-5,4.
Aufruf: python schale.py [Zielordner]   (braucht cadquery)
"""
import math
import os
import sys
import cadquery as cq
WAND, H, DECKE, GURT, GX = 1.6, 14.7, 1.8, 22, -5.5
IL, IB = 61, 31                 # Innenraum
L, B = IL + 2 * WAND, IB + 2 * WAND
AKKUDECKE = 11.6                # Unterseite der Decke über dem Akku (Akku bis 10,6): 1 mm, damit auch ein Stoß auf 1 cm² ihn nicht erreicht
FASE, RINNE, BALKEN = 1.4, .5, 4     # Rinnentiefe; so weit reicht die dicke Decke neben der Rinne: beides aus last.py
BODEN, SPALT, PLATINE_Z, SAEULE = 1.6, .2, 4.4, 5.6
DX, DY = 26.9, 11.9             # Schrauben
KEIL_Y, KEIL = 10.2, 1.2        # Anschlagfläche der Säulen, Dicke des Keils: Platinenkante bei y = 9,0
PFOSTEN = [(-17, 11.5), (-17, -11.5), (9, 11.5), (9, -11.5), (20, -11.5)]
USB_X, USB_Z = 18.5, 7.65       # Mitte der Buchse
TAB_OBEN, TAB_L, TAB_R, TAB_ZUG = 12.2, 8.6, 26.1, .6    # USB-Wand: Höhe, Kanten oben, unten je Seite so viel breiter
FUGE = .25                      # Klebefuge zwischen USB-Wand und Schale
RING = (10.64, 4.86, 1.5)       # Dichtring der Buchse: außen, Dicke ungepresst
LED = (26.6, -8.05)
def quader(x0, x1, y0, y1, z0, z1): return cq.Workplane("XY").box(x1 - x0, y1 - y0, z1 - z0, centered=False).translate((x0, y0, z0))
def platte(l, b, r, z0, z1): return cq.Workplane("XY", origin=(0, 0, z0)).rect(l, b).extrude(z1 - z0).edges("|Z").fillet(r)
def langloch(cx, cz, w, h, y0, y1):
    return cq.Workplane("XZ", origin=(cx, y1, cz)).slot2D(w, h).extrude(y1 - y0)
def dom(mx, my, z0, z1):
    return cq.Workplane("XY", origin=(mx * (DX + .75), my * (DY + .75), z0)).transformed(rotate=(0, 0, 45 * mx * my)).slot2D(1.5 * 2 ** .5 + 4.8, 4.8).extrude(z1 - z0).intersect(platte(IL + .8, IB + .8, 5.4, z0, z1))
def mulde():
    """Platz für den Griff des Steckers (USB-C: höchstens 12,35 x 6,5), 0,9 mm Wand bleiben"""
    return cq.Workplane("XZ", origin=(USB_X, -16.4, USB_Z)).rect(13.4, 7.6).extrude(5).edges("|Y").fillet(1.5)
def usb_wand(plus):
    """Trapez in der vorderen Wand; plus = Fuge für den Ausschnitt der Schale. Außenkanten gefast als Rinne für Silikon."""
    zug = lambda e, y0, y1, z0=-2: cq.Workplane("XZ", origin=(0, y1, 0)).polyline(ecken(e, z0)).close().extrude(y1 - y0)
    def ecken(e, z0=-2):
        u = TAB_ZUG * (1 - z0 / TAB_OBEN)
        return [(TAB_L - u - e, z0), (TAB_R + u + e, z0), (TAB_R + e, TAB_OBEN + e), (TAB_L - e, TAB_OBEN + e)]
    if plus: return zug(plus, -B / 2 - 1, -IB / 2 + .3).union(zug(plus + .4, -B / 2 - 1, -B / 2 + .4))     # .3: bis hinter die Rundung der Innenecke
    fase = cq.Workplane("XZ", origin=(0, -B / 2, 0)).polyline(ecken(-.4)).close().workplane(offset=-.4).polyline(ecken(0)).close().loft()
    return zug(0, -B / 2 - 1, -IB / 2).intersect(platte(L, B, 7, 0, H)).intersect(fase.union(zug(0, -B / 2 + .399, -IB / 2)))
def schale():
    s = platte(L, B, 7, 0, H).faces(">Z").edges().chamfer(FASE)
    s = s.cut(platte(IL, IB, 5, -1, AKKUDECKE))
    s = s.cut(platte(IL, IB, 5, AKKUDECKE - 1, H - DECKE).cut(quader(GX - GURT / 2 - BALKEN, GX + GURT / 2 + BALKEN, -30, 30, 0, 30)))
    # Verstärkung zwischen Decke und Seitenwand, neben dem Akku
    y, z = IB / 2, H - 2.4
    for m in (1, -1):
        p = [(y + .3, z + .8), (y + .3, z - 3.2), (y - 2.2, z - .7), (y - 2.2, z + .8)]
        s = s.union(cq.Workplane("YZ", origin=(-24, 0, 0)).polyline([(m * a, b) for a, b in p]).close().extrude(30.5 if m < 0 else 36))
    s = s.cut(quader(GX - GURT / 2, GX + GURT / 2, -30, 30, H - RINNE, H + 1))
    for mx in (1, -1):
        for my in (1, -1): s = s.union(dom(mx, my, SAEULE, H - DECKE + .1)).cut(cq.Workplane("XY", origin=(mx * DX, my * DY, SAEULE - 1)).circle(.85).extrude(5.9))
    # Anschläge halten die Platine unten, neben den Bauteilen
    s = s.union(quader(-IL / 2 - .4, -IL / 2 + 1.6, -8, 8, 5.5, H - DECKE + .1))
    s = s.union(quader(-4, 6, -IB / 2 - .4, -IB / 2 + 1.6, 5.5, AKKUDECKE + .1))
    # Ausschnitt für die USB-Wand des Bodens, unten offen
    s = s.cut(usb_wand(FUGE))
    # Nut für die Zunge oben an der USB-Wand: Die Schale hält die Wand gegen den Druck des Dichtrings
    s = s.cut(quader(9.6, 25.2, -16.05, -15, 11.9, 12.95))
    return s.cut(cq.Workplane("XY", origin=(*LED, H - 3.6)).circle(1.2).extrude(3))

# Bauteile mit Größtmaßen: Name, x0, x1, y0, y1, z0, z1
TEILE = [("Platine Arme", -30, 30, -9, 9, 4.4, 5.4), ("Platine Mitte", -24, 24, -14.6, 15, 4.4, 5.4), ("Platine neben USB", 12.9, 24.2, -14.6, -8, 4.4, 5.4), ("Platine vorn", -24, 12.9, -15, -14, 4.4, 5.4),
    ("Akku", -23.5, 12.5, -12.5, 12.5, 5.6, 10.6), ("Akkudraehte", 14.4, 21.6, 10.4, 14, 5.4, 7.5), ("Akkudraehte am Akku", 12.5, 15, 9.2, 13.2, 5.6, 9), ("GPS", 13.45, 29.35, -6.97, 8.93, 5.4, 12.25),
    ("USB-Buchse", 13.375, 23.625, -14.6, -7.6, 5.4, 10.21), ("USB-Nase", 14.05, 22.95, -16.1, -14.6, 6.07, 9.23), ("LED", 25.8, 27.4, -8.5, -7.6, 5.4, 6.3),
    ("ESP32", -30, -9.5, -7.8, 7.8, 1.9, 4.4), ("Speicher", -3.2, 5.2, 4.5, 10.7, 3.5, 4.4), ("Bewegungssensor", -1.6, 1.6, -1.35, 1.35, 3.45, 4.4),
    ("U5", 11.8, 15.4, 6.65, 9.75, 2.9, 4.4), ("U6", 16.95, 20.05, -6.4, -2.8, 2.9, 4.4), ("U8", 19.6, 23.2, 3.05, 6.15, 3.3, 4.4), ("U7", 23.6, 26, -3.75, -1.45, 3.5, 4.4), ("C18", 7.3, 8.7, 3.3, 5.5, 2.9, 4.4)]
TEILE += [("USB-Fuss", x - .45, x + .45, y - .75, y + .75, 3.0, 4.4) for x in (13.6, 23.4) for y in (-9.7, -12.7)] + [("USB-Zapfen", x - .5, x + .5, -10.3, -9.3, 3.0, 4.4) for x in (15.25, 21.75)]
# Kleinteile unten kommen direkt aus der Platine; Körper mit Lot: Länge, Breite, Höhe
def kleinteile():
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "platine", "quelle")); sys.dont_write_bytecode = True
    from design import PARTS
    for p in PARTS:
        m = next((m for k, m in {"_0402_": (1.5, .75, .6), "_0603_": (2.5, 1.1, 1.0)}.items() if k in p["fp"]), None)
        if not m or p["side"] == "T": continue
        u, v = (m[1] / 2, m[0] / 2) if p["rot"] % 180 else (m[0] / 2, m[1] / 2)
        yield p["ref"], p["x"] - u, p["x"] + u, p["y"] - v, p["y"] + v, PLATINE_Z - m[2], PLATINE_Z
TEILE += kleinteile()
def teil(n, *m):
    return langloch(USB_X, USB_Z, 8.9, 3.16, m[2], m[3]) if n == "USB-Nase" else quader(*m)
def dichtring(dicke):
    return langloch(USB_X, USB_Z, *RING[:2], -14.6 - dicke, -14.6).cut(langloch(USB_X, USB_Z, 8.9, 3.16, -20, -10))
def schraube(x, y):
    """Senkkopf 2 x 10, Kern"""
    s = cq.Workplane("XY", origin=(x, y, 0)).circle(1.85).workplane(offset=1.01).circle(.84).loft()
    return s.union(cq.Workplane("XY", origin=(x, y, 1)).circle(.84).extrude(9))

if __name__ == "__main__":
    from boden import boden, keile, keilsatz
    ziel = sys.argv[1] if len(sys.argv) > 1 else "."
    s, b, k = schale(), boden(), keilsatz()
    for n, w in (("Schale", s), ("Boden", b)): assert w.val().isValid() and len(w.solids().vals()) == 1, f"{n}: kein einzelner gültiger Körper"
    for n, w in (("shell", s), ("base", b), ("keile", k)):
        for art in ("step", "stl", "3mf"): cq.exporters.export(w, f"{ziel}/bascule-{n}.{art}", **({} if art == "step" else dict(tolerance=.02, angularTolerance=.1)))
    bau = cq.Assembly().add(s, name="Schale", color=cq.Color(.18, .42, .37)).add(b, name="Boden", color=cq.Color(.79, .72, .61))
    for i, w in enumerate(keile()): bau.add(w, name=f"Keil {i + 1}", color=cq.Color(.9, .5, .1))
    for i, (x, y) in enumerate((x, y) for x in (DX, -DX) for y in (DY, -DY)): bau.add(schraube(x, y), name=f"Schraube {i + 1}", color=cq.Color(.7, .7, .7))
    bau.add(dichtring(.9), name="Dichtring", color=cq.Color(.1, .1, .1))
    for i, (n, *m) in enumerate(TEILE): bau.add(teil(n, *m), name=f"{n} {i}", color=cq.Color(.12, .35, .23) if "Platine" in n else cq.Color(.55, .6, .65))
    bau.export(f"{ziel}/bascule-komplett.step")
    vs, vb = s.val().Volume() / 1000, b.val().Volume() / 1000
    print(f"Außen {L:.1f} x {B:.1f} x {H} mm; Schale {vs:.2f} cm3, Boden {vb:.2f} cm3; PA12 (1,01 g/cm3) {(vs + vb) * 1.01:.1f} g, PETG (1,27) {(vs + vb) * 1.27:.1f} g")
