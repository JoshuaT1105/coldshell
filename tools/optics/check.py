"""Sanity checks for data/optics. Run: python3 check.py ; writes data/optics/checks.json"""
import json, os, numpy as np
O = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../data/optics"))
T = {f[:-4]: np.genfromtxt(f"{O}/{f}", delimiter=",", skip_header=1) for f in sorted(os.listdir(O)) if f.endswith(".csv") and f != "coverage.csv"}
R = []
def v(m, l, j=1):
    a = T[m]; q = ~np.isnan(a[:, j]); return float(np.interp(l, a[q, 0], a[q, j]))
MB = json.load(open(O + "/../../app/public/data/model.json")); MD = np.fromfile(O + "/../../app/public/data/model.bin")
def shipped(m, l, j=1):
    """value on the solver's own grid (app/public/data/model.bin)"""
    g = lambda k: MD[MB["layout"][k][0]:sum(MB["layout"][k])]
    y = g(("n_" if j == 1 else "k_") + m); x = np.r_[g("solar_um"), g("thermal_um")]
    return float(np.interp(l, x, y) if j == 1 else np.exp(np.interp(l, x, np.log(y))))
def pk(m, a, b, j=2):
    t = T[m]; t = t[(t[:, 0] > a) & (t[:, 0] < b) & ~np.isnan(t[:, j])]; i = t[:, j].argmax(); return round(float(t[i, 0]), 3), round(float(t[i, j]), 4)
def chk(name, val, lo, hi): R.append(dict(check=name, value=val if not isinstance(val, tuple) else val[0], expected=[lo, hi], extra=val[1] if isinstance(val, tuple) else None, ok=bool(lo <= (val[0] if isinstance(val, tuple) else val) <= hi)))
chk("calcite n_o 0.589", v("calcite_o", .5893), 1.657, 1.659); chk("calcite n_e 0.589", v("calcite_e", .5893), 1.485, 1.487)
chk("calcite o nu3 k-peak um (1407 cm-1 = 7.11)", pk("calcite_o", 6, 8), 7.0, 7.2); chk("calcite e nu2 k-peak (872 cm-1 = 11.47)", pk("calcite_e", 10, 13), 11.35, 11.55)
chk("calcite o nu4 k-peak (712 cm-1 = 14.04)", pk("calcite_o", 13.5, 15), 13.9, 14.1); chk("calcite overtone k-peak near 2.34", pk("calcite_o", 2.25, 2.4), 2.32, 2.36); chk("calcite overtone k-peak near 2.53", pk("calcite_o", 2.45, 2.6), 2.5, 2.56)
chk("rutile n_o 0.589", v("tio2_rutile_o", .589), 2.60, 2.63); chk("rutile n_e 0.589", v("tio2_rutile_e", .589), 2.88, 2.92)
chk("rutile o k 0.36", shipped("rutile_o", .36, 2), .05, .5); chk("rutile o k 0.412", shipped("rutile_o", .412, 2), .001, .02)  # order of magnitude: the edge is a stated closure, not a measurement
chk("silica n 0.589", v("fused_silica", .589), 1.457, 1.460); chk("silica k-peak", pk("fused_silica", 8, 11), 8.9, 9.4); chk("silica k-peak Kitamura", pk("fused_silica_kitamura", 8, 11), 8.9, 9.4); chk("silica k-peak 21-22", pk("fused_silica", 18, 25), 20.5, 23)
chk("PMMA n 0.589", v("pmma", .589), 1.488, 1.496); chk("PMMA C=O", pk("pmma", 5.4, 6.2), 5.7, 5.85); chk("PMMA C-O", pk("pmma", 8, 9.5), 8.55, 8.8); chk("PMMA CH overtone 1.7", pk("pmma", 1.6, 1.8), 1.66, 1.73)
# KNOWN FAILURE: this source is noisy at 2.2-3.2 um (1.6 % of solar energy); see docs/VALIDATION.md
chk("PMMA CH combination 2.3", pk("pmma_zhang_tomson", 2.21, 2.4), 2.25, 2.33)
chk("PDMS Si-O-Si", pk("pdms", 8.5, 10.2), 9.0, 10.0); chk("PDMS Si-C 12.5", pk("pdms", 12, 13.2), 12.3, 12.7)
chk("soda-lime n 0.589", v("sodalime_clear", .589), 1.51, 1.53); chk("ZnO n_o 0.589", v("zno_o", .589), 1.99, 2.01); chk("sapphire n_o 0.589", v("al2o3_sapphire_o", .5893), 1.767, 1.769)
chk("water n 0.589", v("water", .589), 1.331, 1.334); chk("water k-peak 2.9", pk("water", 2.7, 3.3), 2.9, 3.0)
chk("BaSO4 n 0.589 vs measured mean 1.640 (search result)", shipped("barite", .589), 1.63, 1.66); chk("BaSO4 S-O stretch k-peak", pk("baso4", 8, 11), 8.5, 9.6)
for m, a in T.items():
    l = a[:, 0]; k = a[:, 2]; n = a[:, 1]
    chk(f"{m}: sorted, n>0, k>0", float((np.diff(l) > 0).all() and (n[~np.isnan(n)] > 0).all() and (k[~np.isnan(k)] > 0).all()), 1, 1)
json.dump(R, open(O + "/checks.json", "w"), indent=1)
for r in R: print("ok " if r["ok"] else "BAD", r["check"], r["value"], r["extra"] or "", r["expected"])
