"""Gehäuseschale, passend zur Platine Rev. 1. Quelle der Dateien bascule-shell.* und bascule-komplett.step.
shell.part.txt ist der ältere Stand mit Platzhaltern für Buchse und LED.

Koordinaten: Mitte = 0, x längs, y quer, z nach oben ab Unterseite der Bodenplatte. Platine z 4,4-5,4.
Aufruf: python schale.py [Zielordner]   (braucht cadquery)
"""
import sys
import cadquery as cq
L, B, H, WAND, DECKE, GURT, GX = 65, 35, 14.4, 2, 2.4, 22, -5.5
IL, IB = L - 2 * WAND, B - 2 * WAND
DX, DY = IL / 2 - 3.8, IB / 2 - 3.8
USB_X, USB_Z = 18.5, 7.65       # Mitte der Buchse
LED = (26.6, -8.05)
GPS = (21.4, 0.98)
def quader(x0, x1, y0, y1, z0, z1): return cq.Workplane("XY").box(x1 - x0, y1 - y0, z1 - z0, centered=False).translate((x0, y0, z0))
def platte(l, b, r, z0, z1): return cq.Workplane("XY", origin=(0, 0, z0)).rect(l, b).extrude(z1 - z0).edges("|Z").fillet(r)
def langloch(cx, cz, w, h, y0, y1):
    return cq.Workplane("XZ", origin=(cx, y1, cz)).slot2D(w, h).extrude(y1 - y0)
def schale(alt=False):
    s = platte(L, B, 7, 0, H).faces(">Z").edges().chamfer(1.999)
    s = s.cut(platte(IL, IB, 5, -1, H - DECKE - 0.7))
    s = s.cut(platte(IL, IB, 5, H - DECKE - 2, H - DECKE).cut(quader(GX - GURT / 2 - 1.5, GX + GURT / 2 + 1.5, -30, 30, 0, 30)))
    y, z = IB / 2, H - DECKE
    for m in (1, -1):
        p = [(y + .3, z + .5), (y + .3, z - 3.2), (y - 2.2, z - .7), (y - 2.2, z + .5)]
        s = s.union(cq.Workplane("YZ", origin=(-27, 0, 0)).polyline([(m * a, b) for a, b in p]).close().extrude(40 if alt else 39))
    s = s.cut(quader(GX - GURT / 2, GX + GURT / 2, -30, 30, H - .8, H + 1))
    for mx in (1, -1):
        for my in (1, -1):
            d = cq.Workplane("XY", origin=(mx * (DX + .85), my * (DY + .85), 1.6)).transformed(rotate=(0, 0, 45 * mx * my)).slot2D(1.7 * 2 ** .5 + 4.8, 4.8).extrude(H - DECKE - 1.4)
            s = s.union(d).cut(cq.Workplane("XY", origin=(mx * DX, my * DY, .6)).circle(.85).extrude(8))
    s = s.union(quader(-IL / 2 - .4, -IL / 2 + 1.6, -8, 8, 5.5, H - DECKE + .1))
    fx = 19 if alt else 6                       # vorderer Anschlag: jetzt neben der Buchse
    s = s.union(quader(fx - 5, fx + 5, -IB / 2 - .4, -IB / 2 + 1.6, 5.5, H - DECKE + .1))
    if alt:
        return s.cut(langloch(18, 7.1, 5.6 + 3.6, 3.6, -B / 2 - 4, -B / 2 + 4)).cut(langloch(18, 7.1, 13, 7, -B / 2 - 2, -B / 2 + 2)).cut(cq.Workplane("XY", origin=(24.3, 8.2, H - 3.6)).circle(1.3).extrude(3))
    # Durchbruch für die Nase der Buchse; die Dichtung liegt innen an der Wand an
    s = s.cut(langloch(USB_X, USB_Z, 9.4, 3.6, -B / 2 - 1, -B / 2 + 3))
    # Mulde für den Griff des Steckers, 0,9 mm Wand bleiben
    s = s.cut(langloch(USB_X, USB_Z, 14.0, 7.4, -B / 2 - 1, -16.4))
    # Luft über dem GPS: Das Modul ist bis 6,8 mm hoch
    s = s.cut(quader(GPS[0] - 8.4, GPS[0] + 8.4, GPS[1] - 8.4, GPS[1] + 8.4, H - DECKE - .5, H - DECKE + .5))
    return s.cut(cq.Workplane("XY", origin=(*LED, H - 3.6)).circle(1.2).extrude(3))
# Bauteile mit Größtmaßen: Name, x0, x1, y0, y1, z0, z1
TEILE = [("Platine", -30, 24.2, -9.2, 9.2, 4.4, 5.4), ("Platine Mitte", -24.2, 24.2, -14.6, 15, 4.4, 5.4), ("Platine rechts", 24, 30, -9.2, 9.2, 4.4, 5.4), ("Platine vorn", -24.2, 12.9, -15, -14, 4.4, 5.4),
    ("Akku", -23.5, 12.5, -12.5, 12.5, 5.6, 10.6), ("GPS", 13.45, 29.35, -6.97, 8.93, 5.4, 12.25), ("USB-Buchse", 13.5, 23.5, -14.6, -7.6, 5.4, 10.2), ("USB-Nase", 14.05, 22.95, -16.1, -14.6, 6.07, 9.23),
    ("LED", 25.8, 27.4, -8.5, -7.6, 5.4, 6.3), ("Akkudraehte", 14.4, 21.6, 10.4, 14, 5.4, 7.5), ("ESP32", -30, -9.5, -7.8, 7.8, 1.9, 4.4), ("Speicher", -3.2, 5.2, 4.5, 10.7, 3.5, 4.4)]
TEILE += [("USB-Fuss", x - .45, x + .45, y - .75, y + .75, 3.0, 4.4) for x in (13.6, 23.4) for y in (-9.7, -12.7)] + [("USB-Zapfen", x - .5, x + .5, -10.3, -9.3, 3.0, 4.4) for x in (15.25, 21.75)]
if __name__ == "__main__":
    ziel = sys.argv[1] if len(sys.argv) > 1 else "."
    s = schale(); k = s.val()
    assert k.isValid() and len(s.solids().vals()) == 1, "kein einzelner gültiger Körper"
    boden = cq.importers.importStep(f"{ziel}/bascule-base.step")
    schlecht = False; bau = cq.Assembly().add(s, name="Schale").add(boden, name="Boden")
    for n, *m in TEILE:
        q = langloch(USB_X, USB_Z, 8.9, 3.16, m[2], m[3]) if n == "USB-Nase" else quader(*m)
        bau.add(q, name=f"{n} {m[0]} {m[2]}")
        for wo, was in (("Schale", s), ("Boden", boden)):
            v = was.intersect(q).val().Volume() if was.intersect(q).vals() else 0
            if v > 0.01: print(f"Kollision {n} / {wo}: {v:.2f} mm3"); schlecht = True
    cq.exporters.export(s, f"{ziel}/bascule-shell.step"); cq.exporters.export(s, f"{ziel}/bascule-shell.stl", tolerance=0.02, angularTolerance=0.1); cq.exporters.export(s, f"{ziel}/bascule-shell.3mf", tolerance=0.02, angularTolerance=0.1)
    bau.export(f"{ziel}/bascule-komplett.step")
    print(f"Volumen {k.Volume() / 1000:.2f} cm3, Masse PA12 {k.Volume() * 1.01e-3:.1f} g", "KOLLISION" if schlecht else "keine Kollision")
