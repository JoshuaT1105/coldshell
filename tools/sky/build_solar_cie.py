"""Write AM1.5 and CIE tables to data/sky from the pvlib and colour-science wheels."""
import os, csv, numpy as np, pvlib, colour
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../data/sky')
s = pvlib.spectrum.get_reference_spectra(); w = s.index.values
with open(f'{OUT}/am15_astm_g173.csv', 'w', newline='') as f:
    c = csv.writer(f); c.writerow(['wavelength_nm', 'global_tilt37_W_m-2_nm-1', 'direct_circumsolar_W_m-2_nm-1', 'extraterrestrial_W_m-2_nm-1'])
    for i, r in s.iterrows(): c.writerow(['%g' % i] + ['%.6g' % r[k] for k in ('global', 'direct', 'extraterrestrial')])
print('AM1.5 rows', len(w), w[0], w[-1], 'steps', sorted(set(np.round(np.diff(w), 3))), 'nan', int(s.isna().sum().sum()))
for k in s: print(k, 'integral %.2f W/m2' % np.trapezoid(s[k], w))
g = s['global'].values
for a, b in ((280, 400), (400, 700), (700, 2500), (2500, 4000)):
    m = (w >= a) & (w <= b); print(f'  global {a}-{b} nm: {np.trapezoid(g[m], w[m]):.1f}')
x = colour.MSDS_CMFS['CIE 1931 2 Degree Standard Observer']; d = colour.SDS_ILLUMINANTS['D65']
print(x.shape, d.shape)
assert d.wavelengths[-1] == 780                                      # package D65 ends at 780 nm: do not extrapolate
k = x.wavelengths <= 780; xw = x.wavelengths[k]; xv = x.values[k]
print('share of the CMF sums beyond 780 nm (omitted):', (x.values[~k].sum(0) / x.values.sum(0)))
dv = np.interp(xw, d.wavelengths, d.values, left=np.nan, right=np.nan)   # 5 nm -> 1 nm, linear
assert np.isfinite(dv).all()
with open(f'{OUT}/cie1931_2deg_d65.csv', 'w', newline='') as f:
    c = csv.writer(f); c.writerow(['wavelength_nm', 'xbar', 'ybar', 'zbar', 'D65_relative_power'])
    for i, l in enumerate(xw): c.writerow(['%g' % l] + ['%.10g' % v for v in xv[i]] + ['%.6f' % dv[i]])
XYZ = (xv * dv[:, None]).sum(0); XYZ = 100 * XYZ / XYZ[1]
print('D65 white XYZ', XYZ.round(3), 'xy', (XYZ[:2] / XYZ.sum()).round(5), 'published by package', colour.CCS_ILLUMINANTS['CIE 1931 2 Degree Standard Observer']['D65'])
