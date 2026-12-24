"""Sky radiation and roof heat balance, written again in Python from the sky table itself (native 0.05 um grid, own angle integral,
SciPy constants, Brent root finder) and compared with the Rust core. Also: the core against direct LOWTRAN7 runs for other atmospheres."""
from common import *
from scipy.constants import h as hP, c as c0, k as kB, sigma
from scipy.optimize import brentq

SKY = json.load(open(os.path.join(ROOT, "data/sky/sky_table.json"))); W = np.array(SKY["wavelength_um"]); PW = np.array(SKY["pw_mm"], float); EZ, BB, EH, FAR = (np.array(SKY[k], float) for k in ("eps_zenith", "angular_exponent_b", "eps_hem", "eps_far_gt50um"))
MD = model(); LT = MD["thermal_um"]
B = lambda lam, t: 2 * hP * c0 ** 2 / (lam * 1e-6) ** 5 / np.expm1(hP * c0 / (lam * 1e-6 * kB * t)) * 1e-6
X, V = np.polynomial.legendre.leggauss(24); X = (X + 1) / 2; V = V / 2
def interp_pw(a, pw): i = int(np.clip(np.searchsorted(PW, pw, "right") - 1, 0, len(PW) - 2)); f = (pw - PW[i]) / (PW[i + 1] - PW[i]); return (1 - f) * a[i] + f * a[i + 1]
def sky_hemi(pw):
    ez, b = interp_pw(EZ, pw), interp_pw(BB, pw); return sum(2 * x * v * (1 - (1 - np.clip(ez, 0, 1)) ** (x ** -b)) for x, v in zip(X, V))
def flux(eps, t, spec=None):
    """pi * integral of eps * spec * Planck from 4 um, with the part beyond 50 um as one block; eps on W."""
    s = np.ones_like(W) if spec is None else spec; f = np.pi * np.trapezoid(eps * s * B(W, t), W); full = sigma * t ** 4 - np.pi * np.trapezoid(B(np.linspace(.8, W[0], 4000), t), np.linspace(.8, W[0], 4000)) - np.pi * np.trapezoid(B(W, t), W); return f, max(full, 0)


out = {}
# (a) downwelling flux on a black surface: core against direct LOWTRAN7 runs (six standard atmospheres and shifted ones)
val = json.load(open(os.path.join(ROOT, "data/sky/validation.json"))); key = next(k for k in val if k.startswith("cases")); rows = []
cases = [c for c in val[key] if "pw" in c and "Ts" in c and 2 <= c["pw"] <= 60]
r = probe(["plain 0 1"] + [f"heat {c['Ts']} 0 {c['pw']} 0 nan 0 0" for c in cases])[1:]
for c, v in zip(cases, r): rows.append(dict(case=c["case"], pw_mm=c["pw"], air_K=c["Ts"], lowtran_direct=c["direct"][0], coldshell=v[3]))
d = np.array([q["coldshell"] - q["lowtran_direct"] for q in rows]); out["sky_flux_vs_direct_lowtran"] = dict(cases=len(rows), mean=d.mean(), rms=rms(d), max=np.abs(d).max(), rows=rows); print("sky flux", len(rows), d.mean(), rms(d), np.abs(d).max())

# (b) heat balance
S0 = {"Eggshell default": ("film " + recipe([("calcite", .6, .7, 1.6)], 400, .4362, .2, 1e-7)), "BaSO4 paint": "film " + recipe([("barite", .6, .513, 1.375)], 400, .438), "Black": "plain 1 1", "Grey, 5 % sun absorbed, emissivity 0.95": "plain 0.05 0.95"}
WX = [(303.15, 1000, 20, 2), (313.15, 1000, 12, 3), (305.15, 900, 50, 2), (295.15, 0, 20, 1), (268.15, 0, 4, 4), (283.15, 700, 8, 0), (318.15, 1050, 35, 6), (299.0, 0, 58, .5)]; rows = []
for name, cmd in S0.items():
    v = probe([cmd] + [f"heat {t} {g} {p} {w} nan 0 0" for t, g, p, w in WX])
    if cmd.startswith("film"): eh = np.interp(W, LT, 1 - np.array(v[0]["r_hemi"])[len(MD["solar_um"]):]); al = v[0]["solar_abs"]; far = eh[-1]
    else: al, e = map(float, cmd.split()[1:]); eh = np.full_like(W, e); far = e
    for (t, g, p, w), q in zip(WX, v[1:]):
        a, ft = flux(eh, t, sky_hemi(p)); down = a + ft * far * interp_pw(FAR, p); h = 2.8 + 3.0 * w * (2 / 10) ** .2
        em = lambda x: (lambda z: z[0] + z[1] * far)(flux(eh, x)); ts = brentq(lambda x: em(x) - down - al * g + h * (x - t), 200, 420, xtol=1e-6); rows.append(dict(surface=name, air_K=t, sun=g, pw_mm=p, wind=w, coldshell_K=q[0], python_K=ts, coldshell_W=q[1], python_W=em(t) - down - al * g))
dT = np.array([q["coldshell_K"] - q["python_K"] for q in rows]); dP = np.array([q["coldshell_W"] - q["python_W"] for q in rows])
out["heat_balance_vs_python"] = dict(cases=len(rows), max_dT_K=np.abs(dT).max(), rms_dT_K=rms(dT), max_dP_W=np.abs(dP).max(), rms_dP_W=rms(dP), rows=rows); print("heat", np.abs(dT).max(), rms(dT), np.abs(dP).max(), rms(dP)); [print(q["surface"], round(q["air_K"]), {k: round(q[k], 2) for k in ("coldshell_K", "python_K", "coldshell_W", "python_W")}) for q in rows]

# (c) a measured long-wave flux must come back out exactly for a black surface
r = probe(["plain 0 1"] + [f"heat 300 0 20 2 {L} 0 0" for L in (360, 390, 420, 450)])[1:]; out["cloud_rule_returns_measured_flux_max_error"] = max(abs(q[3] - L) for q, L in zip(r, (360, 390, 420, 450))); print(out["cloud_rule_returns_measured_flux_max_error"]); save("heat", out)
