"""Vias und kurze Anschlussbahnen an freie Plätze setzen."""
import math, pcbnew
from pcbnew import VECTOR2I, FromMM
OX = OY = 100.0; mm = 1e6; R = 0.25; CL = 0.2
AUFLAGEN = [(-17, 11.5), (-17, -11.5), (9, 11.5), (9, -11.5), (20, -11.5)]
def dist(px, py, x0, y0, x1, y1):
    dx, dy = x1 - x0, y1 - y0; l = dx * dx + dy * dy; t = 0 if l == 0 else max(0, min(1, ((px - x0) * dx + (py - y0) * dy) / l))
    return math.hypot(px - x0 - t * dx, py - y0 - t * dy)
class Setzer:
    def __init__(self, b, fest=False):
        self.b, self.fest, self.m = b, fest, 0; self.names = b.GetNetsByName()
        self.segs = [(t.GetStart().x / mm, t.GetStart().y / mm, t.GetEnd().x / mm, t.GetEnd().y / mm, (t.GetWidth(pcbnew.F_Cu) if t.Type() == pcbnew.PCB_VIA_T else t.GetWidth()) / mm / 2) for t in b.GetTracks()]
        self.pads = [q for f in b.GetFootprints() for q in f.Pads()]
        self.edges = [(s.GetStart().x / mm, s.GetStart().y / mm, s.GetEnd().x / mm, s.GetEnd().y / mm) for s in b.GetDrawings() if s.GetLayer() == pcbnew.Edge_Cuts]
        # Nur Regelflächen, in denen Vias verboten sind
        self.tabu = [z.Outline() for z in b.Zones() if z.GetIsRuleArea() and z.GetDoNotAllowVias()]
    def frei(self, x, y):
        X, Y = OX + x, OY - y
        if not ((abs(x) < 24.2 and abs(y) < 14.6 or abs(x) < 29.6 and abs(y) < 8.8) and x > -24.2) or any(dist(X, Y, *e) < R + 0.42 for e in self.edges): return False
        if any(math.hypot(x - u, y - v) < 1.7 + R for u, v in AUFLAGEN) or abs(y) > 13.5 and any(abs(x - t) < 2.6 for t in (-14.5, 4, -9, 4.5)): return False
        if any(o.Collide(VECTOR2I(FromMM(X), FromMM(Y)), FromMM(R)) for o in self.tabu): return False
        if any(dist(X, Y, *s[:4]) < s[4] + R + CL for s in self.segs): return False
        for q in self.pads:
            bb = q.GetBoundingBox()
            if bb.GetLeft() / mm - R - CL < X < bb.GetRight() / mm + R + CL and bb.GetTop() / mm - R - CL < Y < bb.GetBottom() / mm + R + CL: return False
        return True
    def setz(self, x, y, name="GND"):
        v = pcbnew.PCB_VIA(self.b); v.SetPosition(VECTOR2I(FromMM(OX + x), FromMM(OY - y))); v.SetWidth(FromMM(0.5)); v.SetDrill(FromMM(0.3)); v.SetNet(self.names[name]); v.SetLocked(self.fest); self.b.Add(v); self.m += 1
        self.segs.append((OX + x, OY - y, OX + x, OY - y, R))
    def anbinden(self, q, breite, weit=2.0):
        """Kurze Bahn vom Pad zu einem neuen Via auf die Fläche."""
        b = self.b; lay = q.GetLayerSet().Seq()[0]; px, py = q.GetPosition().x / mm, q.GetPosition().y / mm; name = q.GetNetname()
        def bahn_frei(x, y):
            for i in range(11):
                X, Y = px + (x - px) * i / 10, py + (y - py) * i / 10
                for t in b.GetTracks():
                    if t.GetNetname() == name or (t.Type() != pcbnew.PCB_VIA_T and t.GetLayer() != lay): continue
                    w = t.GetWidth(lay) if t.Type() == pcbnew.PCB_VIA_T else t.GetWidth()
                    if dist(X, Y, t.GetStart().x / mm, t.GetStart().y / mm, t.GetEnd().x / mm, t.GetEnd().y / mm) < w / mm / 2 + breite / 2 + 0.16: return False
                k = breite / 2 + 0.16
                for o in self.pads:
                    if o.GetNetname() == name or not o.IsOnLayer(lay): continue
                    bb = o.GetBoundingBox()
                    if bb.GetLeft() / mm - k < X < bb.GetRight() / mm + k and bb.GetTop() / mm - k < Y < bb.GetBottom() / mm + k: return False
            return True
        for r in [0.6 + 0.1 * i for i in range(int((weit - 0.6) / 0.1) + 1)]:
            for w in range(0, 360, 15):
                x, y = px + r * math.cos(math.radians(w)), py + r * math.sin(math.radians(w))
                if self.frei(x - OX, OY - y) and bahn_frei(x, y):
                    self.setz(x - OX, OY - y, name)
                    t = pcbnew.PCB_TRACK(b); t.SetStart(q.GetPosition()); t.SetEnd(VECTOR2I(FromMM(x), FromMM(y))); t.SetLayer(lay); t.SetWidth(FromMM(breite)); t.SetNet(self.names[name]); t.SetLocked(self.fest); b.Add(t)
                    self.segs.append((px, py, x, y, breite / 2)); return True
        print("kein Platz für Via an", q.GetParentFootprint().GetReference(), q.GetNumber()); return False
