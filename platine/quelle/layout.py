"""Baut bascule.kicad_pcb aus design.py und der Netzliste des Schaltplans; ohne Leiterbahnen. Läuft im KiCad-9-Container."""
import math, os, re, sys, uuid
import pcbnew
from pcbnew import VECTOR2I, FromMM
from design import PARTS, pinnets
H = os.path.dirname(os.path.abspath(__file__)); K = os.path.join(H, "..", "kicad"); S = "/usr/share/kicad/footprints"
OX, OY = 100.0, 100.0
P = lambda x, y: VECTOR2I(FromMM(OX + x), FromMM(OY - y))
ROOT = str(uuid.uuid5(uuid.NAMESPACE_URL, "bascule/blatt")); uid = lambda s: str(uuid.uuid5(uuid.NAMESPACE_URL, "bascule/" + s))
out = sys.argv[1]
b = pcbnew.NewBoard(out)
b.SetCopperLayerCount(4)
ds = b.GetDesignSettings(); ds.SetBoardThickness(FromMM(1.0))
ds.m_TrackMinWidth = FromMM(0.1); ds.m_MinResolvedSpokes = 1; ds.m_ViasMinSize = FromMM(0.45); ds.m_MinThroughDrill = FromMM(0.2); ds.m_MinClearance = FromMM(0.13); ds.m_CopperEdgeClearance = FromMM(0.3); ds.m_HoleClearance = FromMM(0.2); ds.m_HoleToHoleMin = FromMM(0.25)
b.SetLayerType(pcbnew.In1_Cu, pcbnew.LT_POWER); b.SetLayerType(pcbnew.In2_Cu, pcbnew.LT_POWER)
nc = ds.m_NetSettings.GetDefaultNetclass(); nc.SetClearance(FromMM(0.15)); nc.SetTrackWidth(FromMM(0.15)); nc.SetViaDiameter(FromMM(0.5)); nc.SetViaDrill(FromMM(0.3))

# Netznamen genau wie im Schaltplan
nets = {}
def net(n):
    if n not in nets:
        o = pcbnew.NETINFO_ITEM(b, n); b.Add(o); nets[n] = o
    return nets[n]
nl = open(sys.argv[2]).read()
sch = {}
for m in re.finditer(r'\(net \(code "\d+"\) \(name "([^"]*)"\).*?(?=\(net \(code|\Z)', re.sub(r"\s+", " ", nl)):
    for r, p in re.findall(r'\(node \(ref "([^"]+)"\) \(pin "([^"]+)"\)', m.group(0)): sch[r, p] = m.group(1)
for p in PARTS:
    lib, name = p["fp"].split(":")
    f = pcbnew.FootprintLoad(os.path.join(K, "bascule.pretty") if lib == "bascule" else f"{S}/{lib}.pretty", name)
    f.SetFPID(pcbnew.LIB_ID(lib, name)); f.SetReference(p["ref"]); f.SetValue(p["val"]); b.Add(f)
    f.SetPosition(P(p["x"], p["y"]))
    if p["side"] == "B": f.Flip(f.GetPosition(), pcbnew.FLIP_DIRECTION_LEFT_RIGHT)
    f.SetOrientationDegrees(p["rot"])
    f.SetPath(pcbnew.KIID_PATH("/" + uid(p["ref"])))
    for k in ("LCSC", "MPN"): f.SetField(k, p[k.lower()]); f.GetFieldByName(k).SetVisible(False) if hasattr(f, "GetFieldByName") else None
    if p["sym"] == "PAD": f.SetExcludedFromBOM(True); f.SetExcludedFromPosFiles(True)
    f.Value().SetVisible(False); f.Reference().SetLayer(pcbnew.B_Fab if p["side"] == "B" else pcbnew.F_Fab)
    f.Reference().SetTextSize(VECTOR2I(FromMM(0.7), FromMM(0.7))); f.Reference().SetTextThickness(FromMM(0.12))
    pn = pinnets(p)
    for q in f.Pads():
        n = q.GetNumber()
        if n:
            want = pn[n]; got = sch.get((p["ref"], n))
            assert want is None or got == want, (p["ref"], n, want, got)
            if got: q.SetNet(net(got))
# --- Umriss mit Nutzen-Rahmen
B = pcbnew.Edge_Cuts
def line(x0, y0, x1, y1, layer=B, w=0.1):
    s = pcbnew.PCB_SHAPE(b); s.SetShape(pcbnew.SHAPE_T_SEGMENT); s.SetStart(P(x0, y0)); s.SetEnd(P(x1, y1)); s.SetLayer(layer); s.SetWidth(FromMM(w)); b.Add(s)
def poly(pts, closed=True):
    for a, c in zip(pts, pts[1:] + (pts[:1] if closed else [])): line(*a, *c)
C = 24.2; CO = 24.0; Y = 9.0; X = 30.0; W = 15.0   # Aussparungen 5,8 mm für die Schraubdome
UX0, UX1, UY = 12.9, 24.1, -14.6          # Stufe für die Buchse
FX, FY = 38.0, 35.5                        # halber Rahmen: 76 x 71 mm
TABS = [(-14.5, 1), (4.0, 1), (-9.0, -1), (4.5, -1)]; TW = 1.6   # halbe Stegbreite
frame = "--rahmen" in sys.argv
core = [(-X, -Y), (-X, Y), (-CO, Y), (-CO, W), (CO, W), (CO, Y), (X, Y), (X, -Y), (C, -Y), (C, UY), (UX0, UY), (UX0, -W), (-CO, -W), (-CO, -Y)]
if not frame: poly(core)
else:
    GX, GY = 33.0, 19.0                    # Innenkante des Rahmens; Spalt 3-4 mm, unten ragt die Buchse 1,5 mm heraus
    poly([(-FX, -FY), (-FX, FY), (FX, FY), (FX, -FY)])
    top = sorted(t for t, s in TABS if s > 0); bot = sorted((t for t, s in TABS if s < 0), reverse=True)
    # Vier getrennte Fräsflächen zwischen den Stegen, je ein geschlossener Zug
    poly([(top[-1] + TW, W), (CO, W), (CO, Y), (X, Y), (X, -Y), (C, -Y), (C, UY), (UX0, UY), (UX0, -W), (bot[0] + TW, -W), (bot[0] + TW, -GY), (GX, -GY), (GX, GY), (top[-1] + TW, GY)])
    poly([(bot[0] - TW, -W), (bot[1] + TW, -W), (bot[1] + TW, -GY), (bot[0] - TW, -GY)])
    poly([(bot[1] - TW, -W), (-CO, -W), (-CO, -Y), (-X, -Y), (-X, Y), (-CO, Y), (-CO, W), (top[0] - TW, W), (top[0] - TW, GY), (-GX, GY), (-GX, -GY), (bot[1] - TW, -GY)])
    poly([(top[0] + TW, W), (top[1] - TW, W), (top[1] - TW, GY), (top[0] + TW, GY)])
    def npth(x, y, d, ref, size=None, mask=0):
        f = pcbnew.FOOTPRINT(b); f.SetReference(ref); f.Reference().SetVisible(False); f.Value().SetVisible(False); f.SetPosition(P(x, y)); f.SetAttributes(pcbnew.FP_EXCLUDE_FROM_BOM | pcbnew.FP_EXCLUDE_FROM_POS_FILES | pcbnew.FP_BOARD_ONLY)
        q = pcbnew.PAD(f)
        if size: q.SetAttribute(pcbnew.PAD_ATTRIB_SMD); q.SetShape(pcbnew.PAD_SHAPE_CIRCLE); q.SetSize(VECTOR2I(FromMM(d), FromMM(d))); ls = pcbnew.LSET(); [ls.AddLayer(l) for l in size]; q.SetLayerSet(ls); q.SetLocalSolderMaskMargin(FromMM(mask)); q.SetLocalClearance(FromMM(mask))
        else: q.SetAttribute(pcbnew.PAD_ATTRIB_NPTH); q.SetShape(pcbnew.PAD_SHAPE_CIRCLE); q.SetSize(VECTOR2I(FromMM(d), FromMM(d))); q.SetDrillSize(VECTOR2I(FromMM(d), FromMM(d))); q.SetLayerSet(pcbnew.PAD.UnplatedHoleMask())
        f.Add(q); q.SetPosition(P(x, y)); b.Add(f)
    n = 0
    for t, s in TABS:                      # Mausbisse knapp innerhalb der Kante, damit kein Grat übersteht
        for i in range(4):
            n += 1; npth(t - 1.2 + 0.8 * i, s * (W - 0.05), 0.5, f"MB{n}")
    for i, (x, y) in enumerate([(-34.5, 32), (34.5, 32), (34.5, -32), (-34.5, -32)]):
        npth(x, y, 2.0, f"H{i + 1}")
    for i, (x, y) in enumerate([(-28, 31.5), (28, 31.5), (24, -31.5)]):
        npth(x, y, 1.0, f"FID{i + 1}", (pcbnew.F_Cu, pcbnew.F_Mask), 0.5); npth(x, y, 1.0, f"FID{i + 4}", (pcbnew.B_Cu, pcbnew.B_Mask), 0.5)
# --- Flächen
def zone(layer, n, pts, prio=0, clr=0.2, name=""):
    z = pcbnew.ZONE(b); z.SetLayer(layer); z.SetNet(net(n)); z.SetAssignedPriority(prio); z.SetLocalClearance(FromMM(clr)); z.SetMinThickness(FromMM(0.2)); z.SetPadConnection(pcbnew.ZONE_CONNECTION_THERMAL); z.SetThermalReliefGap(FromMM(0.2)); z.SetThermalReliefSpokeWidth(FromMM(0.25)); z.SetZoneName(name)
    z.SetIslandRemovalMode(pcbnew.ISLAND_REMOVAL_MODE_ALWAYS)
    o = z.Outline(); o.NewOutline()
    for x, y in pts: o.Append(P(x, y))
    b.Add(z)
def keep(pts, layers, tracks=True, vias=True, name="", pour=False):
    z = pcbnew.ZONE(b); z.SetIsRuleArea(True); ls = pcbnew.LSET(); [ls.AddLayer(l) for l in layers]; z.SetLayerSet(ls); z.SetDoNotAllowCopperPour(not pour); z.SetDoNotAllowTracks(tracks); z.SetDoNotAllowVias(vias); z.SetDoNotAllowPads(False); z.SetDoNotAllowFootprints(False); z.SetZoneName(name)
    o = z.Outline(); o.NewOutline()
    for x, y in pts: o.Append(P(x, y))
    b.Add(z)
I = 0.35
full = [(-24.6, -Y + I), (-24.6, Y - I), (-CO + I, Y - I), (-CO + I, W - I), (CO - I, W - I), (CO - I, Y - I), (X - I, Y - I), (X - I, -Y + I), (C - I, -Y + I), (C - I, UY + I), (UX0 - I, UY + I), (UX0 - I, -W + I), (-CO + I, -W + I), (-CO + I, -Y + I)]
for l in (pcbnew.F_Cu, pcbnew.In1_Cu, pcbnew.B_Cu): zone(l, "GND", full, name="GND")
zone(pcbnew.In2_Cu, "+3V3", full, name="+3V3")
CU = (pcbnew.F_Cu, pcbnew.In1_Cu, pcbnew.In2_Cu, pcbnew.B_Cu)
keep([(-30.2, -9.4), (-30.2, 9.4), (-24.75, 9.4), (-24.75, -9.4)], CU, name="Antenne")
# Unter dem GPS-Modul oben nur Masse, keine Bahnen
keep([(16.2, -4.2), (16.2, 6.2), (26.6, 6.2), (26.6, -4.2)], (pcbnew.F_Cu,), vias=False, pour=True, name="GPS")
# Unter dem Bewegungssensor kein Kupfer auf seiner Seite (ST TN0018)
keep([(-0.8, -0.55), (-0.8, 0.55), (0.8, 0.55), (0.8, -0.55)], (pcbnew.B_Cu,), name="Bewegungssensor")
# Gegenseite der Mittelflächen freihalten: Dort sitzen die Wärmevias (fertig.py)
for x, y, w, h in [(24.8, -2.6, 0.5, 0.75), (1.0, 7.6, 1.4, 1.8)]:
    keep([(x - w, y - h), (x - w, y + h), (x + w, y + h), (x + w, y - h)], (pcbnew.F_Cu,), vias=False, pour=True, name="Waermevias")
# Rand: 0,4 mm ohne Bahnen, an den Bruchstellen 1,1 mm
RAND = 0.4
for (x0, y0), (x1, y1) in zip(core, core[1:] + core[:1]):
    keep([(min(x0, x1) - RAND, min(y0, y1) - RAND), (min(x0, x1) - RAND, max(y0, y1) + RAND), (max(x0, x1) + RAND, max(y0, y1) + RAND), (max(x0, x1) + RAND, min(y0, y1) - RAND)], CU, pour=True, name="Rand")
for t, v in TABS: keep([(t - 2.2, v * 13.9), (t - 2.2, v * 15.1), (t + 2.2, v * 15.1), (t + 2.2, v * 13.9)], CU, name="Bruchstelle")
# Auflagen der Bodenplatte: unten keine Bahnen
for x, y in [(-17, 11.5), (-17, -11.5), (9, 11.5), (9, -11.5), (20, -11.5)]:
    keep([(x + 1.7 * math.cos(a * math.pi / 8), y + 1.7 * math.sin(a * math.pi / 8)) for a in range(16)], (pcbnew.B_Cu,), name="Auflage")
def text(t, x, y, layer, size=1.0, mirror=False):
    o = pcbnew.PCB_TEXT(b); o.SetText(t); o.SetPosition(P(x, y)); o.SetLayer(layer); o.SetTextSize(VECTOR2I(FromMM(size), FromMM(size))); o.SetTextThickness(FromMM(size * 0.15)); o.SetMirrored(mirror); b.Add(o)
F, Bk = pcbnew.F_SilkS, pcbnew.B_SilkS
text("-", 13.5, 12.2, F, 1.8); text("+", 22.6, 12.2, F, 1.8); text("BASCULE 1", -6, 0, F, 2.0); text("AKKU LiPo 1S", 7.2, 12.6, F)
for i, t in enumerate(["EN", "BOOT", "TX", "RX", "3V3", "GND"]): text(t, -12.5 + i * 2.6, -11.7, Bk, 0.7, True)
if frame: text("JLCJLCJLCJLC", 0, 27, Bk, 1.0, True); text("BASCULE REV 1  2026-12", 0, 27, F, 1.5)
b.GetTitleBlock().SetTitle("Bascule"); b.GetTitleBlock().SetRevision("1")
# Masse und 3,3 V der kleinen Teile gleich mit eigenem Via anbinden, bevor Bahnen den Platz belegen
def bahn(n, pts, layer, w):
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        t = pcbnew.PCB_TRACK(b); t.SetStart(P(x0, y0)); t.SetEnd(P(x1, y1)); t.SetLayer(layer); t.SetWidth(FromMM(w)); t.SetNet(net(n)); t.SetLocked(True); b.Add(t)
def via(n, x, y):
    v = pcbnew.PCB_VIA(b); v.SetPosition(P(x, y)); v.SetWidth(FromMM(0.5)); v.SetDrill(FromMM(0.3)); v.SetNet(net(n)); v.SetLocked(True); b.Add(v)
FC, BC = pcbnew.F_Cu, pcbnew.B_Cu
# USB und Ladestrom von Hand: Der Autorouter führt sie sonst weit außen herum
bahn("USB_CP", [(18.25, -7.9), (18.25, -9.15)], FC, 0.15); bahn("USB_CP", [(18.25, -8.85), (19.25, -8.85), (19.25, -7.9)], FC, 0.15); via("USB_CP", 18.25, -9.15)
bahn("USB_CP", [(18.25, -9.15), (17.55, -8.45), (17.55, -3.46)], BC, 0.2)
bahn("USB_CN", [(17.75, -7.9), (17.75, -7.05), (18.7, -7.05)], FC, 0.15); bahn("USB_CN", [(18.75, -7.9), (18.75, -7.0)], FC, 0.15); via("USB_CN", 18.75, -7.0)
bahn("USB_CN", [(18.75, -7.0), (19.45, -6.3), (19.45, -3.46)], BC, 0.2)
bahn("VBUS", [(20.9, -7.9), (20.9, -7.0)], FC, 0.3); via("VBUS", 20.9, -7.0)
bahn("VBUS", [(20.9, -7.0), (20.45, -6.55), (20.45, -1.35), (20.9, -0.9), (23.6, -0.9), (23.83, -0.67)], BC, 0.3); bahn("VBUS", [(23.83, -0.1), (23.83, -1.8)], BC, 0.2)
from vias import Setzer
s = Setzer(b, fest=True); ok = True
zuerst = ["U2", "C4", "C5", "U7", "R13", "R14", "C12", "C13", "C14", "C16", "C17"]
for f in sorted(b.GetFootprints(), key=lambda f: (zuerst.index(f.GetReference()) if f.GetReference() in zuerst else 99, f.GetReference())):
    r = f.GetReference()
    if r in ("U1", "U4", "J1", "BT2", "TP5", "TP6"): continue      # große Pads: die Fläche genügt
    for q in f.Pads():
        if q.GetAttribute() != pcbnew.PAD_ATTRIB_SMD or (r, q.GetNumber()) in (("U3", "9"), ("U7", "11"), ("U7", "4"), ("U2", "3")): continue
        if q.GetNetname() == "GND" or q.GetNetname() == "+3V3": ok &= s.anbinden(q, 0.3 if min(q.GetSize().x, q.GetSize().y) > FromMM(0.31) else 0.2)
print("vorab angebunden", s.m, "" if ok else "UNVOLLSTÄNDIG")
pcbnew.SaveBoard(out, b)
