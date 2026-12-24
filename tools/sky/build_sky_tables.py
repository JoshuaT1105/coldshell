"""Build the clear-sky tables in data/sky from LOWTRAN7.   usage: build_sky_tables.py LT7DIR"""
import sys, json, csv, os
import numpy as np
from lowtran7 import *

LT = sys.argv[1]; EXE = LT + '/lt7'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../data/sky')
M = read_models(LT + '/src/lowtran-main/archive/TAPE1')
PW = [2, 5, 10, 15, 20, 25, 30, 35, 40, 50, 60]
TREF, CO2 = 303.15, 427.35                    # K ; ppm (NOAA Mauna Loa annual mean 2025)
ANG = [0, 15, 30, 45, 55, 60, 65, 70, 75, 80, 85]

tau0, eps0, ehem, eang, info = [], [], [], [], []
for pw in PW:
    a = atmosphere(M, 1, pw=pw, Tsurf=TREF, co2=CO2)
    nu, t, L = run(EXE, a, np.r_[ANG, QTHETA], v1=5, v2=4000)
    e = L / planck(nu, TREF)
    H = hemi(e[len(ANG):])
    tau0.append(t[0]); eps0.append(e[0]); ehem.append(H); eang.append(e[:len(ANG)])
    info.append(dict(pw_mm=pw, rh_surface=round(a['rh0'], 3), rh_max=round(a['rhmax'], 3),
                     dlr_W_m2=round(float(dlr(nu, H * planck(nu, TREF))), 1)))
    print(info[-1])
tau0, eps0, ehem, eang = map(np.array, (tau0, eps0, ehem, eang))
m = nu >= 200
lam = 1e4 / nu
# exponent b of  1 - eps(theta) = (1 - eps0)^(sec(theta)^b), least squares over 30-80 deg
s = 1 / np.cos(np.radians(ANG)); k = [i for i, t in enumerate(ANG) if 30 <= t <= 80]
x = np.log(s[k])

def lsq(e0, ea):                               # through the origin in log-log
    y = np.log(np.log(np.clip(1 - ea[k], 1e-9, 1)) / np.log(np.clip(1 - e0, 1e-9, 1 - 1e-9)))
    return (x[:, None] * y).sum(0) / (x**2).sum()
b = np.array([lsq(eps0[i], eang[i]) for i in range(len(PW))])

hdr = ['wavenumber_cm-1', 'wavelength_um']
order = np.argsort(lam)
for name, arr in (('tau_zenith', tau0), ('eps_zenith', eps0), ('eps_hemispheric', ehem)):
    with open(f'{OUT}/sky_{name}_native.csv', 'w', newline='') as f:
        w = csv.writer(f); w.writerow(hdr + [f'PW{p}mm' for p in PW])
        for j in order:
            if m[j]: w.writerow(['%.0f' % nu[j], '%.4f' % lam[j]] + ['%.5f' % v for v in arr[:, j]])
with open(f'{OUT}/sky_eps_angular_native.csv', 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['PW_mm'] + hdr + [f'theta{t}deg' for t in ANG])
    for i, p in enumerate(PW):
        for j in order:
            if m[j]: w.writerow([p, '%.0f' % nu[j], '%.4f' % lam[j]] + ['%.4f' % v for v in eang[i, :, j]])

# compact app table: linear interpolation (in wavenumber) onto a wavelength grid
g = np.round(np.r_[np.arange(2.5, 25, .05), np.arange(25, 50.01, .25)], 4)
ip = lambda A: np.array([np.interp(1e4 / g, nu, r) for r in A])
B = planck(nu, TREF)
far = nu <= 200
rj = lambda A, n=4: [[round(float(v), n) for v in r] for r in A]
eps_far = [float(np.trapezoid(ehem[i][far] * B[far], nu[far]) / np.trapezoid(B[far], nu[far])) for i in range(len(PW))]
json.dump(dict(
    description='Clear-sky (aerosol-free) atmosphere seen from sea level, LOWTRAN7 rev 4.2, 20 cm-1 native resolution. '
                'eps = L_sky/B(T_air): downwelling thermal radiance over Planck radiance at near-surface air temperature.',
    usage='flux: E_sky = integral[ eps_hem(lambda;PW) * pi*B(lambda,T_air) ]; beyond 50 um use eps_far; interpolate linearly in PW',
    T_ref_K=TREF, co2_ppm=CO2, pw_mm=PW, wavelength_um=[float(v) for v in g],
    tau_zenith=rj(ip(tau0)), eps_zenith=rj(ip(eps0)), eps_hem=rj(ip(ehem)),
    eps_far_gt50um=[round(v, 4) for v in eps_far], angular_exponent_b=rj(ip(b), 3),
    atmospheres=info), open(f'{OUT}/sky_table.json', 'w'), separators=(',', ':'))
np.savez(LT + '/tables.npz', nu=nu, tau0=tau0, eps0=eps0, ehem=ehem, eang=eang, b=b, PW=PW, ANG=ANG)
