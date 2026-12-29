"""Bodenteil mit angeformter USB-Wand und die Keile, die die Platine gegen die Dichtung halten.

boden_alt() ist der Boden bis Rev. 1 (vorher nur base.part.txt), damit sich die Übertragung nach cadquery nachprüfen lässt:
    git show 68b58c6:gehaeuse/bascule-base.step > /tmp/alt.step; python boden.py /tmp/alt.step
"""
import sys
import cadquery as cq
from schale import *

def schraubloch(s, dx, dy, hoch, d=2.3, kopf=3.8):
    for x in (dx, -dx):
        for y in (dy, -dy):
            s = s.cut(cq.Workplane("XY", origin=(x, y, -1)).circle(d / 2).extrude(hoch + 2))
            s = s.cut(cq.Workplane("XY", origin=(x, y, 0)).circle(kopf / 2).workplane(offset=(kopf - d) / 2).circle(d / 2).loft())
    return s
def pfosten(s, h, punkte=PFOSTEN):
    for x, y in punkte: s = s.union(cq.Workplane("XY", origin=(x, y, BODEN - .1)).circle(1.5).extrude(h - BODEN + .1))
    return s

def boden_alt():
    s = platte(60.6, 30.6, 4.8, 0, 1.6).faces("<Z").edges().chamfer(.5)
    return schraubloch(pfosten(s, 4.4), 26.7, 11.7, 1.6)

def boden():
    s = platte(IL - 2 * SPALT, IB - 2 * SPALT, 4.8, 0, BODEN).faces("<Z").edges().chamfer(.5)
    # Vier Säulen für die Schrauben; die hinteren sind zur Platine hin abgeflacht und sind der Anschlag in y
    for mx in (1, -1):
        for my in (1, -1): s = s.union(dom(mx, my, BODEN - .1, SAEULE).intersect(platte(IL - 2 * SPALT, IB - 2 * SPALT, 4.8, 0, 20)))
    for mx in (1, -1):
        s = s.cut(quader(*sorted((mx * 23, mx * 31)), 9, KEIL_Y, BODEN, 20))
        s = s.union(quader(*sorted((mx * 25.3, mx * 28.5)), KEIL_Y, DY, BODEN - .1, SAEULE))
        s = s.union(quader(*sorted((mx * 25.6, mx * 28.2)), -DY, -9.25, BODEN - .1, SAEULE))   # Anschlag beim Ziehen am Stecker
    s = pfosten(s, PLATINE_Z).cut(quader(-19, -15, 9.9, 10.5, BODEN, 5))     # Platz für C19 beim Einschieben
    # USB-Wand: nach oben schmaler, damit die Schale den Kleber beim Aufsetzen anpresst statt abstreift
    s = s.union(usb_wand(0)).union(quader(TAB_L, 24.4, -IB / 2 - .1, -13.8, BODEN - .1, PLATINE_Z - .05))
    # Rippen neben der Buchse gegen den Druck des Dichtrings: rechts durchgehend neben der Platine, links greift eine über die Platinenkante
    s = s.union(quader(24.3, 25.4, -IB / 2 - .1, -14.2, BODEN - .1, TAB_OBEN - .3))
    s = s.union(quader(TAB_L, 12.85, -IB / 2 - .1, -15.05, BODEN - .1, 11.1)).union(quader(TAB_L, 12.85, -IB / 2 - .1, -14.2, PLATINE_Z + 1.1, 11.1))
    # Zunge oben: greift in die Nut der Schale, außen mit Einführschräge
    s = s.union(cq.Workplane("YZ", origin=(10, 0, 0)).polyline([(-15.95, 11.8), (-15.6, 11), (-15.3, 11), (-15.3, 12.75), (-15.55, 12.75), (-15.95, 12.35)]).close().extrude(14.8))
    s = s.cut(langloch(USB_X, USB_Z, 9.4, 3.6, -B / 2 - 1, -B / 2 + 3)).cut(mulde())
    return schraubloch(s, DX, DY, SAEULE)

def keil(dicke, x=0, y=0):
    """Steht zwischen Säule und Platinenkante. Dicker = Dichtring stärker gepresst."""
    return quader(x - 1.6, x + 1.6, y, y + dicke, BODEN + .05, SAEULE - .1)
def keile():
    return [keil(KEIL, m * 26.9, KEIL_Y - KEIL) for m in (1, -1)]
def keilsatz():
    """Druckteil: je zwei Keile in fünf Dicken an einem Steg, zum Abbrechen; Kerben am Steg zählen die Dicke."""
    s = quader(0, 32, 0, 2, 0, 1.2)
    for i in range(5):
        d = KEIL + .1 * (i - 2)
        for k in (0, 1):
            x = 1.6 + 6.3 * i + 3 * k
            s = s.union(quader(x - .15, x + .15 + d - .3, 1.5, 2.4, 0, .6)).union(quader(x - .15, x - .15 + d, 2.3, 2.3 + SAEULE - .1 - BODEN - .05, 0, 3.2))
        for n in range(i + 1): s = s.cut(quader(1.2 + 6.3 * i + .8 * n, 1.6 + 6.3 * i + .8 * n, -.1, .6, -1, 2))
    return s

if __name__ == "__main__":
    a, n = cq.importers.importStep(sys.argv[1]).val(), boden_alt().val()
    ab = a.cut(n).Volume() + n.cut(a).Volume()
    print(f"alt {a.Volume():.3f} mm3, übertragen {n.Volume():.3f} mm3, Unterschied der Körper {ab:.4f} mm3")
    sys.exit(ab > .01)
