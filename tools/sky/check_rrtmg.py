"""Independent check of LOWTRAN7 downwelling longwave with RRTMG_LW (AER correlated-k code, via
the climt wheel, Python 3.12).   usage: check_rrtmg.py profiles.json   (written by validate_sky.py; run after it)"""
import sys, json, os
import numpy as np, climt
BAND = [10, 350, 500, 630, 700, 820, 980, 1080, 1180, 1390, 1480, 1800, 2080, 2250, 2380, 2600, 3250]   # rrtmg_lw_init.f90
P = json.load(open(sys.argv[1])); out = []
for q in P:
    z, p, T, rho = (np.array(q[k]) for k in ('z', 'p', 'T', 'rho'))
    zi = np.unique(np.concatenate([np.linspace(0, 2, 41), np.linspace(2, 20, 73), np.linspace(20, 60, 41)]))
    pi = np.exp(np.interp(zi, z, np.log(p))); Ti = np.interp(zi, z, T)
    zm = .5 * (zi[1:] + zi[:-1]); pm = np.exp(np.interp(zm, z, np.log(p))); Tm = np.interp(zm, z, T)
    rm = np.exp(np.interp(zm, z, np.log(rho)))
    rad = climt.RRTMGLongwave(calculate_interface_temperature=False)
    st = climt.get_default_state([rad], grid_state=climt.get_grid(nx=1, ny=1, nz=len(zm)))
    def put(k, v): st[k].values[:] = np.asarray(v).reshape([-1] + [1] * (st[k].ndim - 1)) if np.ndim(v) else v
    put('air_pressure', pm * (100 if st['air_pressure'].units == 'Pa' else 1))
    put('air_pressure_on_interface_levels', pi * (100 if st['air_pressure_on_interface_levels'].units == 'Pa' else 1))
    put('air_temperature', Tm); put('air_temperature_on_interface_levels', Ti); put('surface_temperature', T[0])
    rhoair = pm * 100 * 28.964e-3 / (8.314462618 * Tm) * 1e3                    # g m-3
    assert st['specific_humidity'].units in ('kg/kg', 'g/g')
    put('specific_humidity', rm / rhoair)
    zz = np.array(q['gz'])
    for k, n in (('o3', 'ozone'), ('ch4', 'methane'), ('n2o', 'nitrous_oxide')):
        put(f'mole_fraction_of_{n}_in_air', np.interp(zm, zz, q[k]) * 1e-6)
    put('mole_fraction_of_carbon_dioxide_in_air', q['co2'] * 1e-6)
    for c in ('cfc11', 'cfc12', 'cfc22', 'carbon_tetrachloride'): put(f'mole_fraction_of_{c}_in_air', 0.)
    put('mole_fraction_of_oxygen_in_air', .209)
    down = lambda: float(rad(st)[1]['downwelling_longwave_flux_in_air_assuming_clear_sky'].values.squeeze()[0])
    d = [down()]
    # flux by RRTMG band: make the lowest 50 m opaque in one band only -> the band flux becomes pi B(T0)
    key = 'longwave_optical_thickness_due_to_aerosol'; bands = []
    for ib in range(16):
        st[key].values[:] = 0; st[key].values[ib, 0] = 1e3
        nu = np.linspace(BAND[ib], BAND[ib + 1], 2001)
        BB = np.pi * np.trapezoid(1.191042972e-8 * nu**3 / np.expm1(1.438776877 * nu / T[0]), nu)
        f_r = BB - (down() - d[0])
        n, H = np.array(q['nu']), np.array(q['H']); nf = np.linspace(BAND[ib], min(BAND[ib + 1], 4000), 2001)
        f_l = np.pi * np.trapezoid(np.interp(nf, n, H), nf)
        bands.append([round(float(f_l), 2), round(float(f_r), 2)])
    st[key].values[:] = 0
    out.append(dict(name=q['name'], pw=q['pw'], Ts=T[0], lowtran=q['dlr'], rrtmg=float(d[0]), bands_lowtran_rrtmg=bands))
    print('   window 820-980 %s  980-1080(O3) %s  1080-1180 %s  1180-1390 %s | 700-820 %s 500-630 %s' % tuple(bands[i] for i in (5, 6, 7, 8, 4, 2)))
    print('%-34s PW %5.1f Ts %.1f  LOWTRAN7 %.1f  RRTMG_LW %.1f  diff %+.1f W/m2' %
          (q['name'], q['pw'], T[0], q['dlr'], d[0], q['dlr'] - d[0]))
q = np.array([o['lowtran'] - o['rrtmg'] for o in out])
b = np.array([o['bands_lowtran_rrtmg'] for o in out])[:, 5:8].sum(1); b = b[:, 0] - b[:, 1]
f = lambda x: dict(mean=round(float(x.mean()), 2), rms=round(float((x**2).mean()**.5), 2), min=round(float(x.min()), 2), max=round(float(x.max()), 2))
path = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../data/sky/validation.json')
V = json.load(open(path))
V['rrtmg_lw_check'] = dict(source='RRTMG_LW in the climt 0.31.0 wheel, same T/H2O/CO2/O3/CH4/N2O profiles',
    lowtran_minus_rrtmg_total=f(q), lowtran_minus_rrtmg_820_1180cm1=f(b), band_edges_cm1=BAND, cases=out)
json.dump(V, open(path, 'w'), indent=1); print(f(q), f(b))
