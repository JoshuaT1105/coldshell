"""Resamples every measured spectrum onto one wavelength grid for the solver.

  python3 tools/build_model.py   ->  app/public/data/model.bin (little-endian f64) + model.json (layout, notes)

Each gap-fill below is a modelling choice and is repeated in model.json, so nothing is hidden.
No GPL-licensed numbers are used: optics/raw/fos stays out of the shipped data (see CREDITS.md).
"""
import csv, json, os
import numpy as np

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
OPT = os.path.join(ROOT, "data/optics")
OUT = os.path.join(ROOT, "app/public/data")
os.makedirs(OUT, exist_ok=True)

solar = np.r_[0.30:0.38:4j, 0.38:0.78:41j, 0.80:2.50:86j, 2.6:4.0:15j]
solar = np.unique(np.round(solar, 4))
thermal = np.r_[np.arange(4.25, 7.5, .25), np.arange(7.5, 14, .1), np.arange(14, 25, .5), np.arange(25, 50.1, 2.5)]
NS, NT = len(solar), len(thermal)
grid = np.r_[solar, thermal]
notes = {}


def load(name):
    rows = list(csv.reader(open(os.path.join(OPT, name + ".csv"))))[1:]
    f = lambda s: float(s) if s.strip() else np.nan
    a = np.array([[f(x) for x in r[:3]] for r in rows])
    return a[np.argsort(a[:, 0], kind="stable")]


def series(l, v, x, log=False):
    ok = ~np.isnan(v)
    y = np.interp(x, l[ok], np.log(v[ok]) if log else v[ok])
    return np.exp(y) if log else y


def simple(name, lo=None, extra_k=()):
    """n linear, k log-linear between measured points; ends held; `extra_k` = [(um, k)] documented anchors."""
    a = load(name)
    if lo: a = a[a[:, 0] >= lo]
    n = series(a[:, 0], a[:, 1], grid)
    kl, kv = a[~np.isnan(a[:, 2])][:, [0, 2]].T
    for l, k in extra_k:
        i = np.searchsorted(kl, l); kl = np.insert(kl, i, l); kv = np.insert(kv, i, k)
    return n, np.exp(np.interp(grid, kl, np.log(np.maximum(kv, 1e-12))))


mats = {}
# --- acrylic binder: CC0 data only
z = load("pmma_zhang_tomson"); full = load("pmma")
m = full[(full[:, 0] >= .4) & (full[:, 0] <= 2.197)]; t = z[(z[:, 0] > 2.2) & (z[:, 0] <= 2.5)]; ir = full[full[:, 0] > 2.505]
a = np.vstack([m, t, ir])
fit = (a[:, 0] >= .4) & (a[:, 0] <= .8)
B, A0 = np.polyfit(1 / a[fit, 0] ** 2, a[fit, 1], 1)
n = np.where(grid < .4, A0 + B / grid ** 2, series(a[:, 0], a[:, 1], grid))
mats["acrylic"] = (n, series(a[:, 0], a[:, 2], grid, True))
notes["acrylic"] = "PMMA. 0.4-2.2 um Zhang (Mitsubishi) 2020; 2.2-2.5 um Zhang (Tomson); 2.5-18.2 um Tsuda 2018. Below 0.4 um: n from a Cauchy fit to 0.4-0.8 um, k held at its 0.4 um value (no data). Beyond 19.9 um held constant. Visible k (1e-7 to 9e-7) is probably an instrument floor, so absorption is an upper bound."
# --- calcite
for r in "oe":
    mats["calcite_" + r] = simple("calcite_" + r)
notes["calcite"] = "n Ghosh 1999, IR Posch 2007 oscillator fit. k is unmeasured at 0.38-1.5 um and is interpolated on a log scale between 1.5e-8 and 2e-6. n interpolated across 2.2-5 um. IR k between bands is an upper estimate."
# --- barite: Cauchy form anchored on the measured mean index, with first-principles dispersion
b = load("baso4"); b = b[b[:, 0] > 6.6]
n = np.where(grid < 2.6, 1.640 + .00242 * (1 / grid ** 2 - 1 / .589 ** 2), np.interp(grid, np.r_[2.6, b[:, 0]], np.r_[1.634, b[:, 1]]))
kl, kv = b[~np.isnan(b[:, 2])][:, [0, 2]].T
k = np.exp(np.interp(grid, np.r_[2.5, 6.0, kl], np.log(np.r_[1e-8, 1e-4, kv])))
mats["barite"] = (n, k)
notes["barite"] = "BaSO4. Mean index 1.640 at 0.589 um (barite), dispersion 0.00242/um^2 read from Tong et al. arXiv:2101.05053 Fig. 3. Solar k set to 1e-8 (wide-gap insulator, no measurement). 6.6-26.6 um digitised from the same first-principles figure."
# --- rutile
for r in "oe":
    a = load("tio2_rutile_" + r); uv = load("tio2_rutile_e"); uv = uv[uv[:, 0] <= .37]
    vis = a[(a[:, 0] >= .43) & (a[:, 0] <= 2.4)]; ir = a[a[:, 0] > 2.44]
    c = np.vstack([uv, vis, ir])
    n = series(c[:, 0], c[:, 1], grid)
    ku = uv[~np.isnan(uv[:, 2])]; ki = ir[~np.isnan(ir[:, 2])]
    k = np.exp(np.interp(grid, np.r_[ku[:, 0], .413, .45, 2.4, ki[:, 0]], np.log(np.maximum(np.r_[ku[:, 2], 2e-3, 1e-6, 1e-6, ki[:, 2]], 1e-9))))
    mats["rutile_" + r] = (n, k)
notes["rutile"] = "TiO2. n DeVore 1951, Bond 1965; UV SOPRA (used for both rays). Absorption edge closed with k = 2e-3 at 0.413 um (3.0 eV gap) falling to 1e-6 at 0.45 um. IR from sputtered and ALD films (Kischkat 2012, Siefke 2016)."
mats["silica"] = simple("fused_silica", extra_k=[(.3, 1e-9), (1.3, 1e-9), (1.5, 1e-8)])
notes["silica"] = "Fused SiO2, Franta 2016. k set to 1e-9 where the source has none (0.3-1.3 um)."
mats["glass"] = simple("sodalime_clear")
notes["glass"] = "Clear soda-lime window glass, Rubin 1985, standing in for container glass."
for r in "oe":
    mats["hematite_" + r] = simple("hematite_" + r)
notes["hematite"] = "Fe2O3, Querry 1985. k of 0.01-0.05 beyond 0.7 um is near the instrument floor, so near-infrared absorption is overestimated."


def hat(x, src_l, src_v):
    """Integral of a spectrum against each grid node's triangular (trapezoid-rule) weight."""
    fine = np.unique(np.r_[src_l[(src_l >= x[0]) & (src_l <= x[-1])], x])
    v = np.interp(fine, src_l, src_v); out = np.zeros(len(x))
    for i in range(len(x)):
        y = np.interp(fine, x, np.eye(len(x))[i]) * v
        out[i] = np.trapezoid(y, fine)
    return out


am = np.genfromtxt(os.path.join(ROOT, "data/sky/am15_astm_g173.csv"), delimiter=",", skip_header=1)
sun = hat(solar, am[:, 0] / 1000, am[:, 1] * 1000)
low = np.trapezoid(am[am[:, 0] <= 300, 1], am[am[:, 0] <= 300, 0])
sun[0] += low
wt = np.zeros(NT); d = np.diff(thermal); wt[:-1] += d / 2; wt[1:] += d / 2
wt[0] += thermal[0] - 4.0

sky = json.load(open(os.path.join(ROOT, "data/sky/sky_table.json")))
sl = np.array(sky["wavelength_um"]); unit = hat(thermal, sl, np.ones_like(sl))
rs = lambda key: np.array([hat(thermal, sl, np.array(v)) / unit for v in sky[key]])
ez, bb, eh = rs("eps_zenith"), rs("angular_exponent_b"), rs("eps_hem")

cie = np.genfromtxt(os.path.join(ROOT, "data/sky/cie1931_2deg_d65.csv"), delimiter=",", skip_header=1)
xyz = np.array([hat(solar, cie[:, 0] / 1000, cie[:, i] * cie[:, 4]) for i in (1, 2, 3)]); xyz /= xyz[1].sum()

parts, layout, pos = [], {}, 0
def put(name, arr):
    global pos
    arr = np.asarray(arr, float).ravel(); assert np.isfinite(arr).all(), name
    layout[name] = [pos, len(arr)]; parts.append(arr); pos += len(arr)
put("solar_um", solar); put("solar_w", sun); put("thermal_um", thermal); put("thermal_w", wt)
put("xyz", xyz); put("pw_mm", sky["pw_mm"]); put("sky_zenith", ez); put("sky_b", bb); put("sky_far", sky["eps_far_gt50um"]); put("sky_hem", eh)
for k_, (n, k) in mats.items():
    assert (n > 0).all() and (k >= 0).all(), k_
    put("n_" + k_, n); put("k_" + k_, k)
np.concatenate(parts).astype("<f8").tofile(os.path.join(OUT, "model.bin"))
json.dump({"ns": NS, "nt": NT, "npw": len(sky["pw_mm"]), "materials": list(mats), "layout": layout, "notes": notes}, open(os.path.join(OUT, "model.json"), "w"), indent=1)
print("grid", NS, NT, "solar total %.1f W/m2" % sun.sum(), "size", pos * 8)
i = np.argmin(abs(grid - .59))
for k_, (n, k) in mats.items(): print("%-11s n(.59)=%.3f k(.59)=%.1e k(.35)=%.1e k(1.7)=%.1e k(10)=%.2f" % (k_, n[i], k[i], k[np.argmin(abs(grid-.35))], k[np.argmin(abs(grid-1.7))], k[np.argmin(abs(grid-10))]))
