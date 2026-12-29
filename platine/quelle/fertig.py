"""Leiterbahnen des Autorouters in den Nutzen übernehmen, Massevias setzen, Flächen füllen."""
import sys, pcbnew
from pcbnew import FromMM
from vias import Setzer
one, ses, panel, out = sys.argv[1:5]
a = pcbnew.LoadBoard(one); assert pcbnew.ImportSpecctraSES(a, ses)
b = pcbnew.LoadBoard(panel); names = b.GetNetsByName(); n = 0
key = lambda t: (t.GetNetname(), t.Type() == pcbnew.PCB_VIA_T, *sorted([(round(p.x / 2e3), round(p.y / 2e3)) for p in (t.GetStart(), t.GetEnd())]))
da = {key(t) for t in b.GetTracks()}          # vorab gesetzte Anschlüsse aus layout.py
for t in a.GetTracks():
    if key(t) in da: continue
    via = t.Type() == pcbnew.PCB_VIA_T
    c = pcbnew.PCB_VIA(b) if via else pcbnew.PCB_TRACK(b)
    if via: c.SetPosition(t.GetPosition()); c.SetDrill(t.GetDrillValue()); c.SetWidth(t.GetWidth(pcbnew.F_Cu))
    else: c.SetStart(t.GetStart()); c.SetEnd(t.GetEnd()); c.SetLayer(t.GetLayer()); c.SetWidth(max(t.GetWidth(), FromMM(0.1)))
    c.SetNet(names[t.GetNetname()]); b.Add(c); n += 1
s = Setzer(b)
for x, y in [(24.8, -2.2), (24.8, -3.0)] + [(1, 6.1), (1, 7.6), (1, 9.1), (0, 7.6), (2, 7.6)]: s.setz(x, y)   # Wärmevias; bei U3 zwischen den Pastenfeldern
y = -14.0                                     # Massevias im Raster, wo auf allen Lagen Platz ist
while y < 14.3:
    x = -24.0
    while x < 29.5:
        for dx, dy in [(0, 0), (.4, 0), (-.4, 0), (0, .4), (0, -.4), (.7, .7), (-.7, -.7), (.7, -.7), (-.7, .7)]:
            if s.frei(x + dx, y + dy): s.setz(x + dx, y + dy); break
        x += 2.5
    y += 2.4
pcbnew.ZONE_FILLER(b).Fill(b.Zones())
# Unter der Metallhülle der USB-Buchse trennt nur der Lötstopplack. Dort dürfen nur Netze liegen, denen ein
# Masseschluss nicht schadet: LED dunkel, Laden wie ohne Firmware, eine Steckrichtung lädt nicht.
o = b.FindFootprintByReference("J1").GetPosition(); u = set()
for t in b.GetTracks():
    if t.Type() != pcbnew.PCB_VIA_T and t.GetLayer() != pcbnew.F_Cu: continue
    for p in (t.GetStart(), t.GetEnd(), (t.GetStart() + t.GetEnd()) / 2):
        dx, dy = (p.x - o.x) / 1e6, (o.y - p.y) / 1e6
        if abs(dx) < 5.5 and dy < 5.1: u.add(t.GetNetname())
print("Unter der USB-Buchse:", *sorted(u)); assert u <= {"GND", "LED", "CHG_OFF", "CC1", "CC2"}, u
pcbnew.SaveBoard(out, b); print("Bahnen und Vias", len(da), "vorab,", n, "verlegt,", s.m, "Masse")
