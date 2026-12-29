"""Schaltung und Bauteilplätze der Bascule-Platine. Einzige Quelle für Schaltplan, Layout und Stückliste.

Koordinaten wie im Gehäuse: Mitte = 0, x nach rechts, y nach oben, Blick von oben. Seite T = oben, B = unten.
"""
L = "bascule"
# Symbol: Name -> [(Nummern, Pin, Art, Seite)]; Art: i Eingang, o Ausgang, b beides, p Versorgung ein, w Versorgung aus, x passiv, c offener Kollektor
SYM = {
    "ESP32-S3-MINI-1": [("3", "3V3", "p", "L"), ("45", "EN", "i", "L"), ("4", "IO0", "b", "L"), ("39", "TXD0", "o", "L"), ("40", "RXD0", "i", "L"),
        ("23", "USB_D-", "b", "L"), ("24", "USB_D+", "b", "L"), ("8", "IO4", "b", "L"), ("9", "IO5", "b", "L"), ("10", "IO6", "b", "L"), ("11", "IO7", "b", "L"),
        ("12", "IO8", "b", "L"), ("14", "IO10", "b", "L"), ("15", "IO11", "b", "L"), ("16", "IO12", "b", "L"), ("17", "IO13", "b", "L"), ("21", "IO17", "b", "L"), ("22", "IO18", "b", "L"), ("25", "IO21", "b", "L"),
        ("28", "IO33", "b", "R"), ("29", "IO34", "b", "R"), ("31", "IO35", "b", "R"), ("32", "IO36", "b", "R"), ("33", "IO37", "b", "R"), ("34", "IO38", "b", "R")]
        + [(str(n), f"IO{i}", "b", "R") for n, i in [(5, 1), (6, 2), (7, 3), (13, 9), (18, 14), (19, 15), (20, 16), (26, 26), (27, 47), (30, 48), (35, 39), (36, 40), (37, 41), (38, 42), (41, 45), (44, 46)]]
        + [(",".join(["1", "2", "42", "43"] + [str(n) for n in range(46, 66)]), "GND", "p", "L")],
    "LSM6DSV16X": [("8", "VDD", "p", "L"), ("5", "VDDIO", "p", "L"), ("2", "SDx", "x", "L"), ("3", "SCx", "x", "L"), ("6,7", "GND", "p", "L"),
        ("12", "CS", "i", "R"), ("13", "SCL", "i", "R"), ("14", "SDA", "b", "R"), ("1", "SDO", "o", "R"), ("4", "INT1", "o", "R"), ("9", "INT2", "o", "R"), ("10", "OCS", "x", "R"), ("11", "OSDO", "x", "R")],
    "SAM-M10Q": [("17", "VCC", "p", "L"), ("2", "V_IO", "p", "L"), ("3", "V_BCKP", "p", "L"), ("1,4,5,6,10,11,15,16,20", "GND", "p", "L"),
        ("14", "RXD", "i", "R"), ("13", "TXD", "o", "R"), ("7", "TIMEPULSE", "o", "R"), ("8", "SAFEBOOT_N", "x", "R"), ("9", "SDA", "b", "R"), ("12", "SCL", "x", "R"), ("18", "RESET_N", "x", "R"), ("19", "EXTINT", "x", "R")],
    "W25N04KV": [("8", "VCC", "p", "L"), ("4,9", "GND", "p", "L"), ("1", "CS", "i", "R"), ("6", "CLK", "i", "R"), ("5", "DI", "b", "R"), ("2", "DO", "b", "R"), ("3", "WP", "b", "R"), ("7", "HOLD", "b", "R")],
    "BQ25185": [("10", "IN", "p", "L"), ("4", "CE", "i", "L"), ("7", "ILIM/VSET", "x", "L"), ("8", "ISET", "x", "L"), ("5,11", "GND", "p", "L"),
        ("1", "SYS", "w", "R"), ("2", "BAT", "x", "R"), ("6", "TS/MR", "x", "R"), ("9", "STAT1", "c", "R"), ("3", "STAT2", "c", "R")],
    "RT9080-33": [("1", "VIN", "p", "L"), ("3", "EN", "i", "L"), ("2", "GND", "p", "L"), ("5", "VOUT", "w", "R"), ("4", "NC", "x", "R")],
    "TPS22917": [("1", "VIN", "p", "L"), ("3", "ON", "i", "L"), ("2", "GND", "p", "L"), ("6", "VOUT", "w", "R"), ("5", "QOD", "x", "R"), ("4", "CT", "x", "R")],
    "USBLC6-2SC6": [("1", "IO1", "x", "L"), ("3", "IO2", "x", "L"), ("2", "GND", "x", "L"), ("6", "IO1b", "x", "R"), ("4", "IO2b", "x", "R"), ("5", "VBUS", "x", "R")],
    "USB-C-16P": [("A4,A9,B4,B9", "VBUS", "x", "R"), ("A5", "CC1", "x", "R"), ("B5", "CC2", "x", "R"), ("A6", "D+A", "x", "R"), ("B6", "D+B", "x", "R"), ("A7", "D-A", "x", "R"), ("B7", "D-B", "x", "R"),
        ("A8", "SBU1", "x", "R"), ("B8", "SBU2", "x", "R"), ("A1,A12,B1,B12", "GND", "x", "R"), ("SH", "SHIELD", "x", "R")],
    "R": [("1", "1", "x", "L"), ("2", "2", "x", "R")], "C": [("1", "1", "x", "L"), ("2", "2", "x", "R")], "NTC": [("1", "1", "x", "L"), ("2", "2", "x", "R")],
    "LED": [("2", "A", "x", "L"), ("1", "K", "x", "R")], "PAD": [("1", "1", "x", "R")],
}
R04, C04, C06 = "Resistor_SMD:R_0402_1005Metric", "Capacitor_SMD:C_0402_1005Metric", "Capacitor_SMD:C_0603_1608Metric"
PARTS = []  # Kennung, Symbol, Wert, Gehäuse, LCSC, Hersteller-Nr., Seite, x, y, Drehung, {Pinname oder -nummer: Netz}
def part(ref, sym, val, fp, lcsc, mpn, side, x, y, rot, nets, block):
    PARTS.append(dict(ref=ref, sym=sym, val=val, fp=fp, lcsc=lcsc, mpn=mpn, side=side, x=x, y=y, rot=rot, nets=nets, block=block))
def res(ref, val, x, y, rot, a, b, block, side="B"):
    c = {"1k": ("C11702", "0402WGF1001TCE"), "1.5k": ("C25867", "0402WGF1501TCE"), "5.1k": ("C25905", "0402WGF5101TCE"), "10k": ("C25744", "0402WGF1002TCE"), "15k": ("C25756", "0402WGF1502TCE"),
         "18k": ("C25762", "0402WGF1802TCE"), "100k": ("C25741", "0402WGF1003TCE"), "1M": ("C26083", "0402WGF1004TCE"), "22R": ("C25092", "0402WGF220JTCE")}[val]
    part(ref, "R", val, R04, *c, side, x, y, rot, {"1": a, "2": b}, block)
def cap(ref, val, x, y, rot, a, block, side="B", b="GND"):
    fp, *c = {"1n": (C04, "C1523", "0402B102K500NT"), "100n": (C04, "C1525", "CL05B104KO5NNNC"), "1u": (C04, "C52923", "CL05A105KA5NQNC"), "1u/50V": (C06, "C15849", "CL10A105KB8NNNC"), "4.7u/25V": (C06, "C69335", "CL10A475KA8NQNC"), "10u": (C06, "C19702", "CL10A106KP8NNNC"),
              "22u": ("Capacitor_SMD:C_0805_2012Metric", "C45783", "CL21A226MAQNNNE")}[val]
    part(ref, "C", val, fp, *c, side, x, y, rot, {"1": a, "2": b}, block)

# --- Rechner. Die Antenne liegt am linken Rand, dort ist auf allen Lagen kein Kupfer.
part("U1", "ESP32-S3-MINI-1", "ESP32-S3-MINI-1-N8", "RF_Module:ESP32-S2-MINI-1", "C2913206", "ESP32-S3-MINI-1-N8", "B", -19.75, 0, 270, {
    "3V3": "+3V3", "GND": "GND", "EN": "EN", "IO0": "BOOT", "TXD0": "TXD0", "RXD0": "RXD0", "USB_D-": "USB_N", "USB_D+": "USB_P", "IO4": "BAT_ADC", "IO5": "USB_SENSE", "IO6": "LED",
    "IO7": "IMU_INT1", "IO8": "GNSS_PPS", "IO1": "BAT_TEMP", "IO9": "CHG_OFF", "IO10": "IMU_CS", "IO11": "IMU_MOSI", "IO12": "IMU_SCK", "IO13": "IMU_MISO", "IO17": "GNSS_RXD_R", "IO18": "GNSS_TXD", "IO21": "GNSS_EN",
    "IO33": "NAND_WP", "IO34": "NAND_CS", "IO35": "NAND_MOSI", "IO36": "NAND_SCK", "IO37": "NAND_MISO", "IO38": "NAND_HOLD"}, "Rechner")
cap("C1", "10u", -20.5, 10.6, 0, "+3V3", "Rechner"); cap("C2", "100n", -20.5, 9.2, 0, "+3V3", "Rechner")
res("R1", "10k", -20.4, -9.5, 180, "+3V3", "EN", "Rechner"); cap("C3", "1u", -22.8, -9.5, 180, "EN", "Rechner")
for i, (n, net) in enumerate([("TP1", "EN"), ("TP2", "BOOT"), ("TP3", "TXD0"), ("TP4", "RXD0"), ("TP5", "+3V3"), ("TP6", "GND")]):
    part(n, "PAD", net.replace("+", ""), "TestPoint:TestPoint_Pad_D1.5mm", "", "", "B", -12.5 + i * 2.6, -13.2, 0, {"1": net}, "Rechner")
# --- Bewegungssensor in der Mitte
part("U2", "LSM6DSV16X", "LSM6DSV16X", "bascule:LGA-14_3x2.5", "C5267406", "LSM6DSV16XTR", "B", 0, 0, 0, {
    "VDD": "+3V3", "VDDIO": "+3V3", "SDx": "GND", "SCx": "GND", "GND": "GND", "CS": "IMU_CS", "SCL": "IMU_SCK", "SDA": "IMU_MOSI", "SDO": "IMU_MISO", "INT1": "IMU_INT1"}, "Bewegungssensor")
cap("C4", "100n", -0.5, 2.6, 0, "+3V3", "Bewegungssensor"); cap("C5", "100n", 3.0, 0.9, 0, "+3V3", "Bewegungssensor")
# --- Speicher
part("U3", "W25N04KV", "W25N04KVZEIR", "bascule:WSON-8_8x6", "C6750381", "W25N04KVZEIR", "B", 1.0, 7.6, 180, {
    "VCC": "+3V3", "GND": "GND", "CS": "NAND_CS", "CLK": "NAND_SCK", "DI": "NAND_MOSI", "DO": "NAND_MISO", "WP": "NAND_WP", "HOLD": "NAND_HOLD"}, "Speicher")
cap("C6", "100n", -4.8, 9.2, 270, "+3V3", "Speicher")
res("R2", "10k", -6.2, 5.2, 270, "+3V3", "NAND_CS", "Speicher"); res("R3", "10k", -6.2, 9.2, 270, "+3V3", "NAND_WP", "Speicher"); res("R4", "10k", -6.2, 12.2, 270, "+3V3", "NAND_HOLD", "Speicher")
# --- GPS mit Lastschalter
part("U4", "SAM-M10Q", "SAM-M10Q-00B", "RF_GPS:ublox_SAM-M8Q", "C5443880", "SAM-M10Q-00B", "T", 21.4, 0.98, 0, {
    "VCC": "+3V3_GNSS", "V_IO": "+3V3_GNSS", "V_BCKP": "+3V3", "GND": "GND", "RXD": "GNSS_RXD", "TXD": "GNSS_TXD", "TIMEPULSE": "GNSS_PPS"}, "GPS")
part("U5", "TPS22917", "TPS22917DBVR", "Package_TO_SOT_SMD:SOT-23-6", "C2681320", "TPS22917DBVR", "B", 13.6, 8.2, 0, {
    "VIN": "+3V3", "ON": "GNSS_EN", "GND": "GND", "VOUT": "+3V3_GNSS", "QOD": "+3V3_GNSS", "CT": "GNSS_CT"}, "GPS")
cap("C7", "1u", 13.6, 5.7, 0, "+3V3", "GPS"); cap("C8", "10u", 17.4, 9.4, 90, "+3V3_GNSS", "GPS"); cap("C9", "100n", 22.6, 9.2, 180, "+3V3_GNSS", "GPS")
cap("C10", "100n", 10.0, 1.6, 180, "+3V3", "GPS"); cap("C11", "1n", 13.6, 10.7, 0, "+3V3", "GPS", b="GNSS_CT")
res("R5", "100k", 10.0, 8.2, 90, "GNSS_EN", "GND", "GPS"); res("R6", "1k", 25.8, 2.6, 90, "GNSS_RXD_R", "GNSS_RXD", "GPS")
# --- USB-C, wasserdicht. Kante bei y = -14,6.
part("J1", "USB-C-16P", "HX-TYPE-C 16P IPX7-B-L8.15", "bascule:USB-C_HX-16P-IPX7-B", "C55381810", "HX-TYPE-C 16P IPX7-B-L8.15", "T", 18.5, -14.6, 0, {
    "VBUS": "VBUS", "CC1": "CC1", "CC2": "CC2", "D+A": "USB_CP", "D+B": "USB_CP", "D-A": "USB_CN", "D-B": "USB_CN", "GND": "GND", "SHIELD": "GND"}, "USB und Laden")
part("U6", "USBLC6-2SC6", "USBLC6-2SC6", "Package_TO_SOT_SMD:SOT-23-6", "C7519", "USBLC6-2SC6", "B", 18.5, -4.6, 270, {
    "IO1": "USB_CP", "IO1b": "USB_CP", "IO2": "USB_CN", "IO2b": "USB_CN", "GND": "GND", "VBUS": "+3V3"}, "USB und Laden")   # nicht an VBUS: Sonst speist der D+-Widerstand des ESP im Akkubetrieb die USB-Erkennung
res("R7", "22R", 13.9, -3.4, 0, "USB_P", "USB_CP", "USB und Laden"); res("R8", "22R", 13.9, -4.8, 0, "USB_N", "USB_CN", "USB und Laden")
res("R9", "5.1k", 17.2, -10.2, 180, "CC1", "GND", "USB und Laden"); res("R10", "5.1k", 19.6, -8.9, 180, "CC2", "GND", "USB und Laden")
res("R11", "10k", 11.6, -7.6, 180, "VBUS", "USB_SENSE", "USB und Laden"); res("R12", "15k", 9.0, -7.6, 180, "USB_SENSE", "GND", "USB und Laden")
# --- Laden 200 mA bis 4,2 V, Eingang höchstens 500 mA
part("U7", "BQ25185", "BQ25185DLHR", "bascule:DLH0010A", "C19725033", "BQ25185DLHR", "B", 24.8, -2.6, 180, {
    "IN": "VBUS", "CE": "CHG_OFF", "ILIM/VSET": "ILIM", "ISET": "ISET", "GND": "GND", "SYS": "VSYS", "BAT": "VBAT", "TS/MR": "TS"}, "USB und Laden")
cap("C12", "4.7u/25V", 24.6, -0.1, 0, "VBUS", "USB und Laden"); cap("C13", "10u", 28.2, -1.0, 90, "VSYS", "USB und Laden"); cap("C14", "10u", 28.2, -4.4, 270, "VBAT", "USB und Laden")
res("R13", "18k", 21.9, -3.1, 180, "ILIM", "GND", "USB und Laden"); res("R14", "1.5k", 21.9, -2.0, 180, "ISET", "GND", "USB und Laden")
part("RT1", "NTC", "10k B3435", R04, "C77131", "NCP15XH103F03RC", "B", 4.6, -4.6, 180, {"1": "TS", "2": "GND"}, "USB und Laden")
# Der BQ25185 stoppt bei Hitze erst um 60 °C. Die Firmware misst mit und schaltet früher ab; ohne sie lädt er wie bisher.
res("R18", "100k", 24.9, -5.3, 180, "CHG_OFF", "GND", "USB und Laden")
res("R19", "10k", 4.6, -6.0, 180, "TS", "BAT_TEMP", "USB und Laden"); cap("C19", "100n", -17.8, 8.9, 0, "BAT_TEMP", "USB und Laden")
part("BT1", "PAD", "AKKU +", "bascule:Loetpad_2.2x3.2", "", "", "T", 20.4, 12.2, 0, {"1": "VBAT"}, "USB und Laden")
part("BT2", "PAD", "AKKU -", "bascule:Loetpad_2.2x3.2", "", "", "T", 15.6, 12.2, 0, {"1": "GND"}, "USB und Laden")
res("R15", "1M", 5.6, -10.4, 180, "VBAT", "BAT_ADC", "USB und Laden"); res("R16", "1M", 3.0, -10.4, 0, "BAT_ADC", "GND", "USB und Laden"); cap("C15", "100n", 0.4, -10.4, 180, "BAT_ADC", "USB und Laden")
# --- 3,3 V
part("U8", "RT9080-33", "RT9080-33GJ5", "Package_TO_SOT_SMD:TSOT-23-5", "C841192", "RT9080-33GJ5", "B", 21.4, 4.6, 180, {
    "VIN": "VSYS", "EN": "VSYS", "GND": "GND", "VOUT": "+3V3"}, "3,3 V")
cap("C16", "1u", 24.0, 5.6, 90, "VSYS", "3,3 V"); cap("C17", "10u", 18.4, 5.6, 90, "+3V3", "3,3 V"); cap("C18", "22u", 8.0, 4.4, 270, "+3V3", "3,3 V")
# --- Anzeige
part("D1", "LED", "gruen", "LED_SMD:LED_0603_1608Metric", "C2986030", "19-217/G7C-AN1P2/6T", "T", 26.6, -8.05, 0, {"A": "LED_A", "K": "GND"}, "Anzeige")
res("R17", "1k", 26.6, -8.05, 0, "LED", "LED_A", "Anzeige")

def pinnets(p):
    """Pinnummer -> Netz (None = bewusst offen)"""
    out = {}
    for nums, name, _, _ in SYM[p["sym"]]:
        for n in nums.split(","):
            out[n] = p["nets"].get(name)
    unknown = set(p["nets"]) - {n for _, n, _, _ in SYM[p["sym"]]}
    assert not unknown, (p["ref"], unknown)
    return out
assert len({p["ref"] for p in PARTS}) == len(PARTS)
