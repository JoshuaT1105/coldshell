"""Loader that refuses to hide missing data.
nk("calcite_o", wl, k_fill=1e-8) -> complex m = n + i k at wavelengths wl (um), plus a mask of filled k points.
n: linear in wavelength, k: log-linear, only between native points. Outside the data range of n: ValueError.
Where k is missing (coverage.json k_gaps_um or beyond the k range) k_fill is used and flagged; with k_fill=None it raises.
Crossing an n gap (coverage.json n_gaps_um) needs allow_n_gap=True."""
import json, os, numpy as np
O = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../data/optics"))
COV = json.load(open(os.path.join(O, "coverage.json")))
def nk(name, wl, k_fill=None, allow_n_gap=False):
    a = np.genfromtxt(os.path.join(O, name + ".csv"), delimiter=",", skip_header=1); wl = np.atleast_1d(np.asarray(wl, float)); c = COV[name]
    q = ~np.isnan(a[:, 1]); l = a[q, 0]
    if wl.min() < l[0] or wl.max() > l[-1]: raise ValueError(f"{name}: n covers {l[0]}-{l[-1]} um")
    if not allow_n_gap and any(((wl > x) & (wl < y)).any() for x, y in c["n_gaps_um"]): raise ValueError(f"{name}: n gap {c['n_gaps_um']}")
    n = np.interp(wl, l, a[q, 1]); q = ~np.isnan(a[:, 2]); miss = np.ones(len(wl), bool); k = np.zeros(len(wl))
    if q.any():
        l = a[q, 0]; miss = (wl < l[0]) | (wl > l[-1])
        for x, y in c["k_gaps_um"]: miss |= (wl > x) & (wl < y)
        k = np.exp(np.interp(wl, l, np.log(a[q, 2])))
    if miss.any():
        if k_fill is None: raise ValueError(f"{name}: k missing at {wl[miss][:5]} um, pass k_fill and run a sensitivity case")
        k[miss] = k_fill
    return n + 1j * k, miss
