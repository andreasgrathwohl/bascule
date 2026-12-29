"""Schreibt die eigenen Gehäuse nach bascule.pretty. Maße aus den Datenblättern (Quellen siehe README)."""
import os
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "kicad", "bascule.pretty"); os.makedirs(D, exist_ok=True)
def pad(n, x, y, w, h, kind="smd", extra="", rr=True, layers='"F.Cu" "F.Mask" "F.Paste"'):
    shape = "roundrect" if rr else "rect"
    return f'  (pad "{n}" {kind} {shape} (at {x:.3f} {y:.3f}) (size {w} {h}) (layers {layers}){" (roundrect_rratio 0.2)" if rr else ""}{extra})\n'
def box(x0, y0, x1, y1, layer, w):
    return f'  (fp_rect (start {x0} {y0}) (end {x1} {y1}) (stroke (width {w}) (type solid)) (fill none) (layer "{layer}"))\n'
def dot(x, y, r=0.15):
    return f'  (fp_circle (center {x} {y}) (end {x + r} {y}) (stroke (width 0.1) (type solid)) (fill solid) (layer "F.SilkS"))\n'
def write(name, body, bb, court, attr="smd", refy=None):
    s = f'(footprint "{name}" (version 20240108) (generator "bascule") (layer "F.Cu")\n  (attr {attr})\n'
    s += f'  (property "Reference" "REF**" (at 0 {refy if refy is not None else court[1] - 0.8} 0) (layer "F.SilkS") (effects (font (size 0.8 0.8) (thickness 0.12))))\n'
    s += f'  (property "Value" "{name}" (at 0 {court[3] + 1} 0) (layer "F.Fab") (effects (font (size 0.8 0.8) (thickness 0.12))))\n'
    s += box(*bb, "F.Fab", 0.1) + box(*court, "F.CrtYd", 0.05) + body + ")\n"
    open(os.path.join(D, name + ".kicad_mod"), "w").write(s)

# LSM6DSV16X/80X: Pads des Bauteils 0,25 x 0,475 mm, Raster 0,5
b = "".join(pad(i + 1, -1.17, -0.75 + 0.5 * i, 0.6, 0.27) for i in range(4))
b += "".join(pad(i + 5, -0.5 + 0.5 * i, 0.92, 0.27, 0.6) for i in range(3))
b += "".join(pad(i + 8, 1.17, 0.75 - 0.5 * i, 0.6, 0.27) for i in range(4))
b += "".join(pad(i + 12, 0.5 - 0.5 * i, -0.92, 0.27, 0.6) for i in range(3))
write("LGA-14_3x2.5", b + dot(-1.75, -0.75), (-1.5, -1.25, 1.5, 1.25), (-1.72, -1.47, 1.72, 1.47))

# W25N04KV: 8 x 6 mm, Raster 1,27, Mittelfläche 3,4 x 4,3; Paste auf der Mittelfläche geteilt
b = "".join(pad(i + 1, -3.9, -1.905 + 1.27 * i, 1.0, 0.6) + pad(8 - i, 3.9, -1.905 + 1.27 * i, 1.0, 0.6) for i in range(4))
b += pad(9, 0, 0, 3.4, 4.3, rr=False, layers='"F.Cu" "F.Mask"')
b += "".join(pad("", x, y, 1.3, 1.7, layers='"F.Paste"') for x in (-0.8, 0.8) for y in (-1.05, 1.05))
write("WSON-8_8x6", b + dot(-4.1, -2.7), (-4, -3, 4, 3), (-4.65, -3.25, 4.65, 3.25))

# BQ25185: TI-Zeichnung DLH0010A, 4226298
b = "".join(pad(i + 1, -1.05, -0.8 + 0.4 * i, 0.5, 0.2) + pad(10 - i, 1.05, -0.8 + 0.4 * i, 0.5, 0.2) for i in range(5))
b += pad(11, 0, 0, 0.9, 1.5, rr=False, layers='"F.Cu" "F.Mask"') + "".join(pad("", 0, y, 0.8, 0.6, layers='"F.Paste"') for y in (-0.38, 0.38))
write("DLH0010A", b + dot(-1.5, -1.15, 0.12), (-1.1, -1, 1.1, 1), (-1.55, -1.25, 1.55, 1.25))

# USB-C HX-TYPE-C 16P IPX7-B-L8.15. Ursprung: Platinenkante, Mitte. Nach -y ins Platineninnere.
P = [("A1", -3.2, .55), ("B12", -3.2, .55), ("A4", -2.4, .55), ("B9", -2.4, .55), ("B8", -1.75, .3), ("A5", -1.25, .3), ("B7", -.75, .3), ("A6", -.25, .3), ("A7", .25, .3), ("B6", .75, .3), ("A8", 1.25, .3), ("B5", 1.75, .3),
     ("B4", 2.4, .55), ("A9", 2.4, .55), ("B1", 3.2, .55), ("A12", 3.2, .55)]
b = "".join(pad(n, x, -6.7, w, 1.2, rr=False) for n, x, w in P)
b += "".join(f'  (pad "SH" thru_hole oval (at {x} {y}) (size 0.9 1.5) (drill oval 0.5 1.1) (layers "*.Cu" "*.Mask"))\n' for x in (-4.9, 4.9) for y in (-1.9, -4.9))
b += "".join(f'  (pad "" np_thru_hole circle (at {x} -4.8) (size 1 1) (drill 1) (layers "*.Cu" "*.Mask"))\n' for x in (-3.25, 3.25))
# Paste über die vier Beine der Hülle: Sie tragen Stecker- und Dichtungskraft
b += "".join(f'  (pad "" smd rect (at {x} {y}) (size 1.2 2.0) (layers "F.Paste"))\n' for x in (-4.9, 4.9) for y in (-1.9, -4.9))
write("USB-C_HX-16P-IPX7-B", b, (-5, -7.0, 5, 0), (-5.5, -7.42, 5.5, 0.0), refy=-3)

write("Loetpad_2.2x3.2", pad(1, 0, 0, 2.2, 3.2, layers='"F.Cu" "F.Mask"'), (-1.1, -1.6, 1.1, 1.6), (-1.4, -1.9, 1.4, 1.9), attr="exclude_from_pos_files exclude_from_bom")
