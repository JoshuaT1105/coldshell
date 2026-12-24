"""How much does k in 0.3-2.5 um matter? Diffusion estimate for a THICK (semi-infinite) white paint.
A(l) = 1 - exp(-4 q sqrt(l_tr*mu_a/3)), q = 1 (diffuse reflectance of a semi-infinite medium, weak absorption),
mu_a = sum(phi_i * 4 pi k_i / l). ASSUMPTIONS (not data): l_tr = 5 and 10 um at all wavelengths, no
field enhancement in the particles. A real film of finite thickness absorbs less. Order of magnitude only."""
import os, sys, json, numpy as np
O = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../data/optics"))
am = np.loadtxt(sys.argv[1]); am = am[(am[:, 0] >= .3) & (am[:, 0] <= 2.5)]; l, I = am[:, 0], am[:, 1]
tot = np.trapezoid(I, l); print("AM1.5 file 0.3-2.5 um integral", tot)
def K(f, fill):
    a = np.genfromtxt(f"{O}/{f}.csv", delimiter=",", skip_header=1); q = ~np.isnan(a[:, 2]); g = json.load(open(O + "/coverage.json"))[f]["k_gaps_um"]
    k = np.exp(np.interp(l, a[q, 0], np.log(a[q, 2])))
    for lo, hi in g: k[(l > lo) & (l < hi)] = fill
    return k
def A(mu, lt): return np.trapezoid((1 - np.exp(-4 * np.sqrt(lt * mu / 3))) * I, l) / tot * 100
res = {}
for lt in (5., 10.):
    P = lambda k, phi: phi * 4 * np.pi * k / l
    pm = K("pmma", 0.); pf = np.where((l >= .4) & (l < 1.1), 0., pm); ca = K("calcite_o", 0.)
    r = {"PMMA 40 vol% as tabulated": P(pm, .4), "PMMA 40 vol%, k=0 at 0.4-1.1 um": P(pf, .4), "PMMA 40 vol%, only 0.4-1.1 um": P(pm - pf, .4), "PMMA 40 vol%, only 1.1-2.2 um": P(np.where((l >= 1.1) & (l < 2.2), pm, 0), .4), "PMMA 40 vol%, only 2.2-2.5 um": P(np.where(l >= 2.2, pm, 0), .4),
         "calcite 60 vol%, gap k = 0": P(ca, .6)}
    for f in (1e-9, 1e-8, 1e-7, 1e-6): r[f"calcite 60 vol%, gap (0.379-1.5 um) k = {f:g}"] = P(K("calcite_o", f), .6)
    r["PMMA 40 + calcite 60, low (all gaps/floors 0)"] = P(pf, .4) + P(ca, .6); r["PMMA 40 + calcite 60, high (PMMA as tabulated, calcite gap 1e-7)"] = P(pm, .4) + P(K("calcite_o", 1e-7), .6)
    print(f"--- l_tr = {lt} um: solar absorptance, %"); 
    for n, m in r.items(): print(f"{A(m, lt):6.2f}  {n}")
for a, b in ((.3, .4), (.4, 1.1), (1.1, 1.5), (1.5, 2.2), (2.2, 2.5)):
    q = (l >= a) & (l <= b); print(f"solar fraction {a}-{b} um: {np.trapezoid(I[q], l[q]) / tot * 100:.1f} %")
