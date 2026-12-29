"""Eigene Prüfungen der Schaltung, die ERC und DRC nicht leisten. Liest die Netzliste des Schaltplans."""
import json, os, re, sys
from design import PARTS, SYM
H = os.path.dirname(os.path.abspath(__file__)); nl = re.sub(r"\s+", " ", open(sys.argv[1]).read())
net = {}
for m in re.finditer(r'\(net \(code "\d+"\) \(name "([^"]*)"\).*?(?=\(net \(code|\Z)', nl):
    for r, p in re.findall(r'\(node \(ref "([^"]+)"\) \(pin "([^"]+)"\)', m.group(0)): net[r, p] = m.group(1)
fehler = []; n = 0
def soll(b, t):
    global n; n += 1
    if not b: fehler.append(t)
# 1. Pinnamen unserer Symbole gegen die Symbole von LCSC (unabhängige Quelle)
norm = lambda s: re.sub(r"[^A-Z0-9]", "", re.sub(r"\(.*?\)", "", s.upper()))
GLEICH = {"USB_D-": "IO19", "USB_D+": "IO20", "OSDO": "SDO_Aux"}
E = json.load(open(os.path.join(H, "lcsc", "pins.json")))
for p in PARTS:
    e = E.get(p["lcsc"])
    if not e or p["sym"] in ("LED", "USBLC6-2SC6"): continue   # dort stehen nur Nummern bzw. andere Zählung
    for nums, name, _, _ in SYM[p["sym"]]:
        for k in nums.split(","):
            if k not in e: soll(p["ref"] == "U1" and name == "GND", f"{p['ref']}.{k} fehlt bei LCSC"); continue
            a, c = norm(GLEICH.get(name, name)), norm(e[k]); soll(c.startswith(a) or a.startswith(c) or (name == "GND" and c == "EP"), f"{p['ref']}.{k}: {name} / LCSC {e[k]}")
# 2. GPIO der Firmware gegen den Schaltplan
bh = open(os.path.join(H, "..", "..", "firmware", "main", "board.h")).read(); bh = re.sub(r"#if CONFIG_BSC_DEVBOARD\n.*?#else\n(.*?)#endif", r"\1", bh, flags=re.S)
io = {19: "23", 20: "24"}
for nums, name, _, _ in SYM["ESP32-S3-MINI-1"]:
    if name.startswith("IO"): io[int(name[2:])] = nums
FW = {"IMU_SCK": "IMU_SCK", "IMU_MOSI": "IMU_MOSI", "IMU_MISO": "IMU_MISO", "IMU_CS": "IMU_CS", "IMU_INT1": "IMU_INT1", "NAND_SCK": "NAND_SCK", "NAND_MOSI": "NAND_MOSI", "NAND_MISO": "NAND_MISO", "NAND_CS": "NAND_CS", "NAND_WP": "NAND_WP",
      "NAND_HOLD": "NAND_HOLD", "GNSS_TX": "GNSS_RXD_R", "GNSS_RX": "GNSS_TXD", "GNSS_PPS": "GNSS_PPS", "GNSS_EN": "GNSS_EN", "BATTERY": "BAT_ADC", "USB_SENSE": "USB_SENSE", "LED": "LED", "CHARGE_OFF": "CHG_OFF", "BATTERY_TEMP": "BAT_TEMP"}
pins = dict(re.findall(r"#define PIN_(\w+) (\d+)", bh)); soll(set(pins) == set(FW), f"Pins in board.h: {set(pins) ^ set(FW)}")
for k, v in pins.items(): soll(net.get(("U1", io[int(v)])) == FW.get(k), f"GPIO{v} {k}: {net.get(('U1', io[int(v)]))}")
# 3. Gegenstellen
P = lambda r, k: net.get((r, k))
for a, b in [(("U2", "13"), "IMU_SCK"), (("U2", "14"), "IMU_MOSI"), (("U2", "1"), "IMU_MISO"), (("U2", "12"), "IMU_CS"), (("U2", "4"), "IMU_INT1"), (("U3", "6"), "NAND_SCK"), (("U3", "5"), "NAND_MOSI"), (("U3", "2"), "NAND_MISO"), (("U3", "1"), "NAND_CS"),
             (("U4", "13"), "GNSS_TXD"), (("U4", "14"), "GNSS_RXD"), (("U4", "7"), "GNSS_PPS"), (("U1", "23"), "USB_N"), (("U1", "24"), "USB_P"), (("J1", "A6"), "USB_CP"), (("J1", "B6"), "USB_CP"), (("J1", "A7"), "USB_CN"), (("J1", "B7"), "USB_CN"),
             (("U7", "10"), "VBUS"), (("U7", "2"), "VBAT"), (("BT1", "1"), "VBAT"), (("BT2", "1"), "GND"), (("U7", "4"), "CHG_OFF"), (("U6", "5"), "+3V3"), (("U8", "5"), "+3V3"), (("U8", "1"), "VSYS")]: soll(P(*a) == b, f"{a}: {P(*a)} statt {b}")
soll(P("J1", "A5") != P("J1", "B5"), "CC1 und CC2 verbunden")
# 4. Rechenwerte
W = {p["ref"]: p["val"] for p in PARTS}; ohm = lambda s: float(s.rstrip("kMR")) * {"k": 1e3, "M": 1e6, "R": 1}[s[-1]]
werte = {"Ladestrom mA (<= 500)": 300 / ohm(W["R14"]) * 1e3, "USB-Pegel V bei 4,5 V (> 2,48)": 4.5 * ohm(W["R12"]) / (ohm(W["R11"]) + ohm(W["R12"])), "USB-Pegel V bei 5,5 V (<= 3,3)": 5.5 * ohm(W["R12"]) / (ohm(W["R11"]) + ohm(W["R12"])),
         "Akkuteiler V bei 4,2 V (< 2,9)": 4.2 * ohm(W["R16"]) / (ohm(W["R15"]) + ohm(W["R16"])), "Akkuteiler Strom uA": 4.2 / (ohm(W["R15"]) + ohm(W["R16"])) * 1e6}
g = list(werte.values()); soll(g[0] <= 500, "Ladestrom"); soll(g[1] > 2.48, "USB low"); soll(g[2] <= 3.3, "USB high"); soll(g[3] < 2.9, "ADC")
for k, v in werte.items(): print(f"  {k}: {v:.2f}")
# 5. Jeder Versorgungspin hat einen Kondensator am selben Netz; kein Netz mit nur einem Pin
caps = {a["nets"]["1"] for a in PARTS if a["sym"] == "C"}
for p in PARTS:
    for nums, name, art, _ in SYM[p["sym"]]:
        if art in "pw" and name != "GND" and p["nets"].get(name): soll(p["nets"][name] in caps, f"{p['ref']} {name} ohne Kondensator")
z = {}
for (r, k), v in net.items(): z.setdefault(v, []).append(r)
for v, r in z.items(): soll(v.startswith("unconnected-") or len(r) > 1, f"Netz {v} endet bei {r}")
print(f"Schaltung: {n} Prüfungen, {len(fehler)} Fehler"); print("\n".join(fehler)); sys.exit(bool(fehler))
