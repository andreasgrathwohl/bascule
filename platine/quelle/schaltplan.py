"""Erzeugt bascule.kicad_sch und die Symbolbibliothek aus design.py."""
import os, uuid
from design import PARTS, SYM, L, pinnets
K = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "kicad"); os.makedirs(K, exist_ok=True)
uid = lambda s: str(uuid.uuid5(uuid.NAMESPACE_URL, "bascule/" + s))
ROOT = uid("blatt")
ART = dict(i="input", o="output", b="bidirectional", p="power_in", w="power_out", x="passive", c="open_collector")
G = 2.54
eff = lambda s=1.27, j="": f'(effects (font (size {s} {s})){f" (justify {j})" if j else ""})'
hide = lambda: '(effects (font (size 1.27 1.27)) (hide yes))'
def layout(sym):
    """Zeilen je Seite; mehrere Nummern eines Pins liegen übereinander."""
    l = [p for p in SYM[sym] if p[3] == "L"]; r = [p for p in SYM[sym] if p[3] == "R"]
    n = max(len(l), len(r)); w = 7.62 if sym in ("R", "C", "NTC", "LED", "PAD") else 20.32 if len(SYM[sym]) < 14 else 25.4
    w = round(w / 2 / G) * G * 2 if w != 7.62 else 5.08
    pos = {}
    for side, ps in (("L", l), ("R", r)):
        for i, (nums, name, art, _) in enumerate(ps):
            pos[name] = ((-w / 2 - G) if side == "L" else w / 2 + G, -(i * G), 0 if side == "L" else 180, nums.split(","), art)
    return w, n, pos
def symbol(sym, lib=True):
    w, n, pos = layout(sym); name = (L + ":" if lib else "") + sym
    small = sym in ("R", "C", "NTC", "LED", "PAD")
    s = f'(symbol "{name}" (pin_numbers (hide {"yes" if small else "no"})) (pin_names (offset 0.5){" (hide yes)" if small else ""}) (exclude_from_sim no) (in_bom yes) (on_board yes)\n'
    s += f'(property "Reference" "{ {"R":"R","C":"C","NTC":"RT","LED":"D","PAD":"TP"}.get(sym,"U")}" (at 0 3.81 0) {eff()})(property "Value" "{sym}" (at 0 {-n * G - 1.27} 0) {eff()})(property "Footprint" "" (at 0 0 0) {hide()})(property "Datasheet" "" (at 0 0 0) {hide()})\n'
    s += f'(symbol "{sym}_0_1" (rectangle (start {-w / 2} 1.27) (end {w / 2} {-(n - 1) * G - 1.27}) (stroke (width 0.254) (type default)) (fill (type background)))\n'
    if small:
        z = {"C": "| |", "LED": ">|", "NTC": "t", "R": "R", "PAD": "o"}[sym]
        s += f'(text "{z}" (at 0 0 0) {eff(1.0)})\n'
    s += f') (symbol "{sym}_1_1"\n'
    for pname, (x, y, a, nums, art) in pos.items():
        for k, num in enumerate(nums):
            s += f'(pin {ART[art] if k == 0 or art != "w" else "passive"} line (at {x} {y} {a}) (length {G}){" (hide yes)" if k else ""} (name "{pname}" {eff()}) (number "{num}" {eff(1.0)}))\n'
    return s + "))\n"
def flag(lib=True):
    n = (L + ":" if lib else "") + "PWR_FLAG"
    return f'(symbol "{n}" (power) (pin_names (hide yes)) (pin_numbers (hide yes)) (exclude_from_sim no) (in_bom no) (on_board no) (property "Reference" "#FLG" (at 0 2 0) {hide()})(property "Value" "PWR_FLAG" (at 0 3 0) {eff(0.9)})(property "Footprint" "" (at 0 0 0) {hide()})(property "Datasheet" "" (at 0 0 0) {hide()})(symbol "PWR_FLAG_1_1" (pin power_out line (at 0 0 90) (length 1.27) (name "pwr" {eff()}) (number "1" {eff()}))))\n'
open(os.path.join(K, "bascule.kicad_sym"), "w").write('(kicad_symbol_lib (version 20241209) (generator "bascule")\n' + "".join(symbol(s, False) for s in SYM) + flag(False) + ")\n")

out = f'(kicad_sch (version 20250114) (generator "bascule") (uuid "{ROOT}") (paper "A2")\n(title_block (title "Bascule – Sensor am Sattelgurt") (date "2026-12-29") (rev "1") (comment 1 "Erzeugt aus platine/quelle/design.py"))\n(lib_symbols {"".join(symbol(s) for s in SYM)}{flag()})\n'
def prop(k, v, x, y, vis=True): return f'(property "{k}" "{v}" (at {x:.2f} {y:.2f} 0) {eff(1.27) if vis else hide()})'
def label(net, x, y, a): return f'(global_label "{net}" (shape passive) (at {x:.2f} {y:.2f} {a}) (fields_autoplaced yes) {eff(1.1, "right" if a == 180 else "left")} (uuid "{uid(f"{net}{x}{y}")}"))\n'
def put(p, x, y):
    global out
    w, n, pos = layout(p["sym"]); nets = pinnets(p); virtual = p["sym"] == "PAD"
    s = f'(symbol (lib_id "{L}:{p["sym"]}") (at {x:.2f} {y:.2f} 0) (unit 1) (exclude_from_sim no) (in_bom {"no" if virtual else "yes"}) (on_board yes) (dnp no) (uuid "{uid(p["ref"])}")\n'
    s += prop("Reference", p["ref"], x, y - 3.4) + prop("Value", p["val"], x, y + n * G + 0.6) + prop("Footprint", p["fp"], x, y, False) + prop("Datasheet", "", x, y, False)
    s += prop("LCSC", p["lcsc"], x, y, False) + prop("MPN", p["mpn"], x, y, False)
    for nums in pos.values():
        for k in nums[3]: s += f'(pin "{k}" (uuid "{uid(p["ref"] + "." + k)}"))'
    out += s + f'(instances (project "bascule" (path "/{ROOT}" (reference "{p["ref"]}") (unit 1)))))\n'
    for name, (px, py, a, nums, _) in pos.items():
        net = nets[nums[0]]; X, Y = x + px, y - py
        out += label(net, X, Y, 180 if a == 0 else 0) if net else f'(no_connect (at {X:.2f} {Y:.2f}) (uuid "{uid(f"nc{X}{Y}")}"))\n'
snap = lambda v: round(v / G) * G
cols = [["Rechner"], ["Bewegungssensor", "Speicher", "3,3 V"], ["GPS", "Anzeige"], ["USB und Laden"]]
for ci, blocks in enumerate(cols):
    y = 35.0
    for b in blocks:
        x0 = 30 + ci * 138
        out += f'(text "{b}" (exclude_from_sim no) (at {x0:.2f} {y - 10:.2f} 0) (effects (font (size 3 3) (bold yes)) (justify left)) (uuid "{uid("t" + b)}"))\n'
        ps = [p for p in PARTS if p["block"] == b]; big = [p for p in ps if len(SYM[p["sym"]]) > 2]; small = [p for p in ps if len(SYM[p["sym"]]) <= 2]
        yy = y
        for p in big: put(p, snap(x0 + 30), snap(yy)); yy += layout(p["sym"])[1] * G + 14
        ys = y
        for p in small: put(p, snap(x0 + 90), snap(ys)); ys += 12.7
        y = max(yy, ys) + 18
for i, net in enumerate(["GND", "VBUS", "VBAT"]):
    x, y = snap(320 + i * 30), snap(385)
    out += f'(symbol (lib_id "{L}:PWR_FLAG") (at {x:.2f} {y:.2f} 0) (unit 1) (exclude_from_sim no) (in_bom no) (on_board no) (dnp no) (uuid "{uid("flg" + net)}") {prop("Reference", f"#FLG{i + 1}", x, y, False)}{prop("Value", "PWR_FLAG", x, y - 3)}{prop("Footprint", "", x, y, False)}{prop("Datasheet", "", x, y, False)}(pin "1" (uuid "{uid("flgp" + net)}")) (instances (project "bascule" (path "/{ROOT}" (reference "#FLG{i + 1}") (unit 1)))))\n' + label(net, x, y, 0)
out += '(sheet_instances (path "/" (page "1"))))\n'
open(os.path.join(K, "bascule.kicad_sch"), "w").write(out)
for t, k in (("sym", "kicad_sym"), ("fp", "pretty")):
    typ = "KiCad"; extra = "".join(f'(lib (name "{n}")(type "KiCad")(uri "${{KICAD9_FOOTPRINT_DIR}}/{n}.pretty")(options "")(descr ""))' for n in sorted({p["fp"].split(":")[0] for p in PARTS} - {L})) if t == "fp" else ""
    open(os.path.join(K, f"{t}-lib-table"), "w").write(f'({t}_lib_table (version 7) (lib (name "bascule")(type "KiCad")(uri "${{KIPRJMOD}}/bascule.{k}")(options "")(descr "")){extra})\n')
