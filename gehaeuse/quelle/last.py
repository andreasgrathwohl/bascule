"""Näherung: Druck von außen auf die Gurtrinne über dem Akku (150 N), linear-elastisch, 10-Knoten-Tetraeder.

Aufruf: python last.py Schale.step [Netzweite mm] [E in MPa] [stelle] [alt]   (braucht gmsh, scikit-fem, pypardiso)
Annahmen: Schale allein, ohne Boden, Schrauben und Kleber; unterer Rand liegt auf und kann rutschen; Last gleichmäßig auf der Rinne,
mit "stelle" nur auf 10 x 10 mm in ihrer Mitte. Kurzzeitig, isotrop, ohne Kerben aus dem Druck.
"""
import sys
import gmsh, numpy as np
from skfem import *
from skfem.helpers import *
from skfem.models.elasticity import lame_parameters
import pypardiso
datei = sys.argv[1]; h = float(sys.argv[2]) if len(sys.argv) > 2 else 1.0; E = float(sys.argv[3]) if len(sys.argv) > 3 else 1250.; stelle = "stelle" in sys.argv
NU, F, GX = .39, 150., -5.5
OBEN, INNEN = (13.6, 11.3) if "alt" in sys.argv else (14.2, 11.6)     # Grund der Gurtrinne; "alt" = Schale bis Rev. 1
gmsh.initialize(); gmsh.option.setNumber("General.Terminal", 0)
gmsh.model.occ.importShapes(datei); gmsh.model.occ.synchronize()
gmsh.option.setNumber("Mesh.MeshSizeMax", h); gmsh.option.setNumber("Mesh.MeshSizeMin", .3); gmsh.option.setNumber("Mesh.MeshSizeFromCurvature", 8); gmsh.option.setNumber("Mesh.Algorithm3D", 10)
gmsh.model.mesh.generate(3)
nr, xyz, _ = gmsh.model.mesh.getNodes(); _, _, tet = gmsh.model.mesh.getElements(3)
um = np.zeros(int(nr.max()) + 1, int); um[nr.astype(int)] = np.arange(len(nr))
t = um[tet[0].astype(int)].reshape(-1, 4); p = xyz.reshape(-1, 3); gmsh.finalize()
u_ = np.unique(t); neu = np.full(len(p), -1); neu[u_] = np.arange(len(u_)); m = MeshTet(p[u_].T.copy(), neu[t].T.copy())
e = ElementVector(ElementTetP2()); ib = Basis(m, e, intorder=2)
lam, mu = lame_parameters(E, NU)
A = BilinearForm(lambda u, v, w: lam * trace(sym_grad(u)) * trace(sym_grad(v)) + 2 * mu * ddot(sym_grad(u), sym_grad(v))).assemble(ib)
last = lambda x: (abs(x[2] - OBEN) < .01) & (abs(x[0] - GX) < (5 if stelle else 11.01)) & (abs(x[1]) < (5 if stelle else 30))
fl = m.facets_satisfying(last, boundaries_only=True); fb = FacetBasis(m, e, facets=fl)
flaeche = Functional(lambda w: 1 + 0 * w.x[0]).assemble(fb)
b = LinearForm(lambda v, w: -F / flaeche * v[2]).assemble(fb)
unten = m.facets_satisfying(lambda x: abs(x[2]) < .01, boundaries_only=True)
D = list(ib.get_dofs(unten).all(["u^3"])); X = ib.doflocs
# Starrkörper quer sperren: am Rand x und y an den Symmetriepunkten festhalten
rand = ib.get_dofs(unten); ux, uy = rand.all(["u^1"]), rand.all(["u^2"])
a1 = ux[np.argmin(abs(X[0, ux] - 32) + abs(X[1, ux]))]; D += [a1, uy[np.argmin(abs(X[0, uy] - 32) + abs(X[1, uy]))], uy[np.argmin(abs(X[0, uy] + 32) + abs(X[1, uy]))]]
A_, b_, x, I = condense(A, b, D=np.unique(D)); x[I] = pypardiso.spsolve(A_.tocsr(), b_)
du = ib.interpolate(x); g = du.grad; eps = .5 * (g + np.swapaxes(g, 0, 1)); tr_ = eps[0, 0] + eps[1, 1] + eps[2, 2]
sig = 2 * mu * eps + lam * tr_ * np.eye(3)[:, :, None, None]
s = sig - (sig[0, 0] + sig[1, 1] + sig[2, 2]) / 3 * np.eye(3)[:, :, None, None]
vm = np.sqrt(1.5 * (s ** 2).sum(axis=(0, 1))).mean(axis=1)
c = p[u_][m.t.T].mean(axis=1); vol = ib.dx.sum(axis=1); o = np.argsort(-vm); kum = np.cumsum(vol[o])
uz = ib.get_dofs(m.facets_satisfying(lambda x: (abs(x[2] - INNEN) < .01) & (abs(x[0] + 5.5) < 18) & (abs(x[1]) < 12.5), boundaries_only=True)).all(["u^3"])
print(f"{datei}: {m.t.shape[1]} Elemente, {len(x)} Unbekannte, Lastfläche {flaeche:.0f} mm2, E {E:.0f} MPa")
print(f"  Decke senkt sich zum Akku um {-x[uz].min():.3f} mm")
print(f"  Vergleichsspannung MPa: Spitze {vm[o[0]]:.1f} bei {np.round(c[o[0]], 1)}, ohne die höchsten 1 mm3: {vm[o[np.searchsorted(kum, 1)]]:.1f}, ohne die höchsten 10 mm3: {vm[o[np.searchsorted(kum, 10)]]:.1f}")
