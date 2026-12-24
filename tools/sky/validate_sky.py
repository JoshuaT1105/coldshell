"""Checks of the sky tables; writes data/sky/validation.json.   usage: validate_sky.py LT7DIR"""
import sys, json, os
import numpy as np
from lowtran7 import *

LT = sys.argv[1]; EXE = LT + '/lt7'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../data/sky')
M = read_models(LT + '/src/lowtran-main/archive/TAPE1')
D = np.load(LT + '/tables.npz'); PW = D['PW']; NU = D['nu']
CO2 = 427.35
WIN = (1e4 / 13, 1e4 / 8)
V = {}
SEC = 1 / MU[:, None]


def direct(a, **kw):
    nu, t, L = run(EXE, a, np.r_[0, QTHETA], v1=5, v2=4000, **kw)
    return nu, t, L


def rec(nu, H):
    return [round(float(dlr(nu, H)), 1), round(float(dlr(nu, H, *WIN)), 1)]


def table(pw, T, key='ehem'):
    A = D[key]
    return np.array([np.interp(pw, PW, A[:, j]) for j in range(A.shape[1])])


# ---- published broadband formulas: e in hPa, T in K, Td in deg C
def e_hPa(rho, T): return rho * 1e-3 / MW * R * T / 100
def dewpoint_C(e):
    T = np.linspace(200, 330, 13001); return float(np.interp(e, e_hPa(rho_sat(T), T), T) - 273.15)
def formulas(e, T):
    td = dewpoint_C(e) / 100; w = 46.5 * e / T
    return {'Brutsaert1975': 1.24 * (e / T)**(1 / 7), 'Prata1996': 1 - (1 + w) * np.exp(-np.sqrt(1.2 + 3 * w)),
            'BerdahlMartin1984': .711 + .56 * td + .73 * td**2,
            'BerdahlMartin_Li2017recal': .758 + .521 * td + .625 * td**2, 'Brunt_Li2017recal': .618 + .056 * np.sqrt(e)}


rows, prof = [], []
cases = [(MODELS[m], atmosphere(M, m, co2=CO2), m) for m in (5, 3, 6, 4, 2, 1)]
cases += [(f'Ts=303.15K PW={p}', atmosphere(M, 1, pw=p, Tsurf=303.15, co2=CO2), 1) for p in (2, 5, 10, 20, 30, 40, 50, 60)]
cases += [(f'Ts={T}K PW={p} (off-table)', atmosphere(M, 1, pw=p, Tsurf=T, co2=CO2), 1)
          for T, p in ((283.15, 5), (283.15, 12), (293.15, 5), (293.15, 12), (293.15, 27), (298.15, 45), (308.15, 7), (313.15, 7), (313.15, 25), (313.15, 55))]
print('%-34s %5s %6s | DLR [total, 8-13um]: LOWTRAN direct | table | (1-tau^sec)B(Ta) | (1-tau_theta)B(Ta)' % ('case', 'PW', 'Ts'))
for name, a, g in cases:
    nu, t, L = direct(a); T = a['T'][0]; B = planck(nu, T)
    H = hemi(L[1:])
    d = dict(case=name, pw=round(a['pw'], 2), Ts=round(float(T), 2), rh0=round(a['rh0'], 3), direct=rec(nu, H), table=rec(nu, table(a['pw'], T) * B),
             one_minus_tau_seclaw=rec(nu, hemi(1 - t[0]**SEC) * B), one_minus_tau_exact=rec(nu, hemi(1 - t[1:]) * B))
    e = e_hPa(a['rho'][0], T); bb = SIGMA * T**4
    d['formulas'] = {k: round(float(v * bb), 1) for k, v in formulas(e, T).items()}
    d['eps_direct'] = round(d['direct'][0] / bb, 4)
    rows.append(d)
    prof.append(dict(name=name, z=list(a['z']), p=list(a['p']), T=list(a['T']), rho=list(a['rho']), pw=a['pw'], co2=CO2, gz=list(M[g]['z']),
                     o3=list(M[g]['o3']), ch4=list(M[g]['ch4']), n2o=list(M[g]['n2o']), dlr=float(dlr(nu, H)), nu=list(nu), H=list(H)))
    print('%-34s %5.1f %6.1f |' % (name, a['pw'], T), d['direct'], d['table'], d['one_minus_tau_seclaw'], d['one_minus_tau_exact'], d['formulas'])
V['cases_DLR_W_m2_[total,8-13um]'] = rows
json.dump(prof, open(LT + '/profiles.json', 'w'))

arr = lambda f: np.array([f(r) for r in rows])
std = slice(0, 6); off = slice(14, None)
for nm, sl in (('six_standard_atmospheres', std), ('off_table_temperatures', off)):
    q = arr(lambda r: r['table'])[sl] - arr(lambda r: r['direct'])[sl]
    V[f'table_minus_direct_{nm}'] = dict(mean=q.mean(0).round(2).tolist(), max_abs=np.abs(q).max(0).round(2).tolist())
for k in ('one_minus_tau_seclaw', 'one_minus_tau_exact'):
    q = arr(lambda r: r[k]) - arr(lambda r: r['direct'])
    V['bias_' + k] = dict(mean=q.mean(0).round(1).tolist(), min=q.min(0).round(1).tolist(), max=q.max(0).round(1).tolist())
V['formula_minus_direct'] = {k: dict(mean=round(float(np.mean([r['formulas'][k] - r['direct'][0] for r in rows])), 1),
    rms=round(float(np.sqrt(np.mean([(r['formulas'][k] - r['direct'][0])**2 for r in rows]))), 1)) for k in rows[0]['formulas']}
V['formula_minus_one_minus_tau_seclaw_mean'] = {k: round(float(np.mean([r['formulas'][k] - r['one_minus_tau_seclaw'][0] for r in rows])), 1) for k in rows[0]['formulas']}

# ---- interpolation in PW, water profile shape, CO2, level grid, aerosol
S = {}
for p in (3.5, 7.5, 12.5, 45, 55):
    a = atmosphere(M, 1, pw=p, Tsurf=303.15, co2=CO2); nu, t, L = direct(a)
    S[f'PW interpolation error at {p} mm'] = (np.array(rec(nu, table(p, 303.15) * planck(nu, 303.15))) - rec(nu, hemi(L[1:]))).round(2).tolist()
def dif(a, b, ka={}, kb={}):
    n, _, L1 = direct(a, **ka); n, _, L2 = direct(b, **kb)
    return (np.array(rec(n, hemi(L1[1:]))) - rec(n, hemi(L2[1:]))).round(2).tolist()
ref = lambda p: atmosphere(M, 1, pw=p, Tsurf=303.15, co2=CO2)
for g in (2, 6):
    for p in (10, 30): S[f'{MODELS[g]} profile shape instead of Tropical, PW={p}'] = dif(atmosphere(M, g, pw=p, Tsurf=303.15, co2=CO2), ref(p))
for p in (5, 30): S[f'CO2 427.35 vs 330 ppm, PW={p}'] = dif(ref(p), atmosphere(M, 1, pw=p, Tsurf=303.15))
z33 = np.array(list(range(26)) + [30, 35, 40, 45, 50, 70, 100.])
S['LOWTRAN 1-km levels instead of fine near-surface levels, PW=20'] = dif(atmosphere(M, 1, pw=20, Tsurf=303.15, co2=CO2, z=z33), ref(20))
# (LOWTRAN7's multiple-scattering option returns NaN with 20-50 m layers, so aerosol runs use 1-km levels on both sides)
r33 = lambda p: atmosphere(M, 1, pw=p, Tsurf=303.15, co2=CO2, z=z33)
for h, n in ((1, 'rural 23 km visibility'), (4, 'maritime 23 km visibility'), (5, 'urban 5 km visibility')):
    for p in (10, 40): S[f'aerosol {n} (multiple scattering) vs none, PW={p}'] = dif(r33(p), r33(p), dict(ihaze=h, imult=1), {})
S['multiple-scattering switch alone, no aerosol, PW=10'] = dif(r33(10), r33(10), dict(imult=1), {})
V['sensitivities_W_m2_[total,8-13um]'] = S
for k, v in S.items(): print('%-75s' % k, v)

# ---- angular law
A = {}
for p in (2, 10, 20, 40, 60):
    i = list(PW).index(p); th = list(D['ANG']); e = D['eang'][i]; e0 = D['eps0'][i]; B = planck(NU, 303.15)
    nu, t, L = run(EXE, ref(p), [0, 30, 60, 75, 80], v1=200, v2=4000)
    w = (nu >= WIN[0]) & (nu <= WIN[1])
    f = lambda q: np.round([dlr(NU, q), dlr(NU, q, *WIN)], 1).tolist()
    A[f'PW={p}'] = dict(tau_8_13_mean_direct_0_30_60_75_80=t[:, w].mean(1).round(4).tolist(),
        tau_8_13_mean_tau0_pow_sec=[round(float((t[0][w]**(1 / np.cos(np.radians(x)))).mean()), 4) for x in (0, 30, 60, 75, 80)],
        max_abs_dtau_at_60_all_wavelengths=round(float(np.abs(t[2] - t[0]**2).max()), 3),
        DLR_direct=f(D['ehem'][i] * B), DLR_sec_law=f(hemi(1 - (1 - e0)**SEC) * B), DLR_sec_pow_b=f(hemi(1 - (1 - e0)**(SEC**D['b'][i])) * B),
        b_window_mean=round(float(np.average(D['b'][i][(NU >= WIN[0]) & (NU <= WIN[1])])), 3))
    print(p, A[f'PW={p}'])
V['angular'] = A

# ---- effective radiating temperature by band: (1-tau_theta) B(T_air - dT) = L, hemispheric
bands = [(2.5, 5), (5, 8), (8, 9.3), (9.3, 10), (10, 13), (13, 17), (17, 25), (25, 50)]
TE = {}
for p in (2, 5, 10, 20, 30, 40, 50, 60):
    nu, t, L = direct(ref(p)); H = hemi(L[1:]); E1 = hemi(1 - t[1:]); r = []
    for l0, l1 in bands:
        lo, hi = 1e4 / l1, 1e4 / l0; T = np.linspace(200, 310, 1101)
        F = np.array([dlr(nu, E1 * planck(nu, x), lo, hi) for x in T]); r.append(round(float(303.15 - np.interp(dlr(nu, H, lo, hi), F, T)), 1))
    TE[f'PW={p}'] = r
V['effective_radiating_temperature_deficit_K'] = dict(bands_um=bands, Ts=303.15, dT=TE)
print(TE)
json.dump(V, open(f'{OUT}/validation.json', 'w'), indent=1)
