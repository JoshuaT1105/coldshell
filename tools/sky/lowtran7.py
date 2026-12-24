"""Thin driver for the original AFGL LOWTRAN7 (rev 4.2, 1 Feb 1992) FORTRAN code.

The code is run as a stand-alone program through its own card deck (TAPE5), with a user
atmosphere (MODEL=7): 34 levels, refined near the ground because LOWTRAN emits each layer
at one mean temperature.  See build_lowtran7.sh for how the executable is made.

Units: altitude km, pressure hPa, temperature K, water-vapour density g m-3,
precipitable water (PW) mm, wavenumber cm-1, radiance W m-2 sr-1 (cm-1)-1.
"""
import os, re, subprocess, tempfile
import numpy as np

C1, C2 = 1.191042972e-8, 1.438776877          # W m-2 sr-1 (cm-1)-4 ; cm K  (CODATA 2018, exact h,c,k)
SIGMA = 5.670374419e-8
MW, R = 18.015e-3, 8.314462618
LEV = np.array([0, .02, .05, .1, .2, .35, .5, .75, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 9, 10,
                11, 12, 14, 16, 18, 20, 22, 25, 30, 40, 50, 70, 100.])
assert len(LEV) == 34
MODELS = {1: 'Tropical', 2: 'Midlatitude summer', 3: 'Midlatitude winter',
          4: 'Subarctic summer', 5: 'Subarctic winter', 6: 'US Standard 1976'}


def planck(nu, T):
    """Planck radiance, W m-2 sr-1 (cm-1)-1."""
    nu = np.asarray(nu, float)
    return C1 * nu**3 / np.expm1(C2 * nu / T)


def rho_sat(T):
    """Saturation vapour density over liquid water, g m-3 (the F(A) function inside LOWTRAN7)."""
    a = 273.15 / np.asarray(T, float)
    return np.exp(18.9766 - 14.9595 * a - 2.43882 * a * a) * a


def read_models(src):
    """Read the six AFGL model atmospheres from BLOCK DATA MLATMB of the LOWTRAN7 source."""
    txt = [l[:72] for l in open(src, errors='replace').read().split('\n')]
    i0 = next(i for i, l in enumerate(txt) if l.startswith('      BLOCK DATA MLATMB'))
    i1 = next(i for i in range(i0, len(txt)) if txt[i].startswith('      END'))
    body = ''.join(l[6:].rstrip() if l[5:6].strip() else '\n' + l
                   for l in txt[i0:i1] if not l.startswith('C'))
    raw = {}
    for name, data in re.findall(r'DATA\s+(\w+)\s*/([^/]*)/', body):
        raw[name] = np.array([float(x) for x in data.split(',')])
    out = {}
    for m in range(1, 7):
        out[m] = dict(z=raw['ALT'], p=raw[f'P{m}'], T=raw[f'T{m}'], h2o=raw[f'AMOL{m}1'],
                      co2=raw[f'AMOL{m}2'], o3=raw[f'AMOL{m}3'], n2o=raw[f'AMOL{m}4'],
                      co=raw[f'AMOL{m}5'], ch4=raw[f'AMOL{m}6'])
    return out


def pw_mm(z, rho):
    """Column water (mm) of a density profile (g m-3), exponential between levels."""
    a, b, dz = rho[:-1], rho[1:], np.diff(z) * 1e3
    with np.errstate(all='ignore'):
        r = np.where(np.abs(a / b - 1) < 1e-6, .5 * (a + b), (a - b) / np.log(a / b))
    return float(np.sum(r * dz) * 1e-3)           # g m-2 -> kg m-2 = mm


def atmosphere(model, base, pw=None, Tsurf=None, co2=None, z=LEV):
    """User atmosphere built from AFGL model `base`.

    pw    : scale the vapour density profile by one factor to this column (mm)
    Tsurf : shift the temperature profile by a constant below 10 km, tapering to zero at 16 km
            (keeps the model's lapse rate); pressure is re-integrated hydrostatically
    """
    b = model[base]
    T = np.interp(z, b['z'], b['T'])
    p = np.exp(np.interp(z, b['z'], np.log(b['p'])))
    vmr = np.exp(np.interp(z, b['z'], np.log(b['h2o']))) * 1e-6
    rho = vmr * p * 100 / (R * T) * MW * 1e3
    if Tsurf is not None:
        dT = Tsurf - T[0]
        T2 = T + dT * np.clip((16 - z) / 6, 0, 1)
        zf = np.linspace(0, 100, 20001)
        f = lambda t: np.concatenate([[0], np.cumsum(.5 * (1 / np.interp(zf[1:], z, t) +
                                      1 / np.interp(zf[:-1], z, t)) * np.diff(zf))]) * 9.80665 * 28.964 / R
        p = p * np.exp(np.interp(z, zf, f(T) - f(T2)))
        T = T2
    if pw is not None:
        rho = rho * pw / pw_mm(z, rho)
    rh = rho / rho_sat(T)
    return dict(z=z, p=p, T=T, rho=rho, base=base, pw=pw_mm(z, rho), co2=co2,
                rhmax=float(rh[z <= 10].max()), rh0=float(rh[0]))


def deck(atm, theta, v1=200., v2=4000., dv=5., ihaze=0, radiance=True, imult=0):
    """LOWTRAN7 card deck, one case per zenith angle (deg)."""
    b = atm['base']
    c = []
    for k, th in enumerate(theta):
        c.append('%5d%5d%5d%5d%5d%5d%5d%5d%5d%5d%5d%5d%5d%8.3f%7.2f' %
                 (7, 3, int(radiance), imult, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0))
        c.append('%5d%5d%5d%5d%5d%5d%10.3f%10.3f%10.3f%10.3f%10.3f' % (ihaze, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0))
        c.append('%5d%5d%5dUSER' % (len(atm['z']), 0, 0))
        for i in range(len(atm['z'])):
            co2 = atm['co2']
            jc = 'AAD' + ('A' if co2 else str(b)) + str(b) * 11
            c.append('%10.3f%10.4f%10.4f%10.3E%10.3f%10.3f%s' %
                     (atm['z'][i], atm['p'][i], atm['T'][i], atm['rho'][i], co2 or 0, 0, jc))
        c.append('%10.3f%10.3f%10.3f%10.3f%10.3f%10.3f%5d' % (0, 0, th, 0, 0, 0, 0))
        c.append('%10.3f%10.3f%10.3f' % (v1, v2, dv))
        c.append('%5d' % (1 if k < len(theta) - 1 else 0))
    return '\n'.join(c) + '\n'


def run(exe, atm, theta, **kw):
    """Run LOWTRAN7. Returns nu (cm-1), tau[angle,nu], L[angle,nu] (W m-2 sr-1 (cm-1)-1)."""
    theta = np.atleast_1d(theta)
    with tempfile.TemporaryDirectory() as d:
        open(os.path.join(d, 'TAPE5'), 'w').write(deck(atm, theta, **kw))
        r = subprocess.run([os.path.abspath(exe)], cwd=d, capture_output=True, text=True, timeout=120)
        t6 = open(os.path.join(d, 'TAPE6'), errors='replace').read()
        t7 = open(os.path.join(d, 'TAPE7'), errors='replace').read().split('\n')
    cases, cur = [], None
    for l in t7:
        if l.startswith('  FREQ'):
            cur = []
            cases.append(cur)
        elif l.startswith(' -9999.'):
            cur = None
        elif cur is not None:
            cur.append((float(l[:7]), float(l[7:17]), float(l[17:31]) if kw.get('radiance', True) else 0.))
    if len(cases) != len(theta):
        raise RuntimeError('LOWTRAN7 failed: ' + r.stderr[-500:] + t6[-1500:])
    a = np.array(cases)
    return a[0, :, 0], a[:, :, 1], a[:, :, 2] * 1e4


# hemispheric quadrature: Gauss-Legendre in mu = cos(theta), flux = 2 pi sum w mu L
NQ = 10
_x, _w = np.polynomial.legendre.leggauss(NQ)
MU, WMU = .5 * (_x + 1), .5 * _w                    # largest zenith angle 89.25 deg
QTHETA = np.degrees(np.arccos(MU))


def hemi(L):
    """2 * integral(mu f dmu): flux/pi of L, or hemispherical mean of a directional emissivity."""
    return 2 * np.tensordot(WMU * MU, L, axes=(0, 0))


def dlr(nu, L_or_flux_over_pi, lo=None, hi=None):
    """pi * integral over wavenumber (trapezoid), W m-2."""
    m = np.ones(len(nu), bool)
    if lo is not None: m &= nu >= lo
    if hi is not None: m &= nu <= hi
    return np.pi * np.trapezoid(L_or_flux_over_pi[..., m], nu[m])
