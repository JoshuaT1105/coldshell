"""Reference reader for data/sky/sky_table.json (numpy only).

    sky = Sky(); eps = sky.eps_hem(pw_mm); E = sky.flux(T_air_K, pw_mm)
PW outside the 2-60 mm table raises an error instead of extrapolating."""
import json, os
import numpy as np
C1, C2 = 1.191042972e8, 1.438776877e4          # W um4 m-2 sr-1 ; um K


def planck_um(lam, T):
    """W m-2 sr-1 um-1"""
    return C1 / lam**5 / np.expm1(C2 / (lam * T))


class Sky:
    def __init__(self, path=None):
        d = json.load(open(path or os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../data/sky/sky_table.json')))
        self.lam = np.array(d['wavelength_um']); self.pw = np.array(d['pw_mm'], float); self.d = d

    def _at(self, key, pw):
        if not self.pw[0] <= pw <= self.pw[-1]: raise ValueError('PW outside table range')
        A = np.array(self.d[key]); i = min(np.searchsorted(self.pw, pw, 'right') - 1, len(self.pw) - 2)
        f = (pw - self.pw[i]) / (self.pw[i + 1] - self.pw[i])
        return (1 - f) * A[i] + f * A[i + 1]

    def tau_zenith(self, pw): return self._at('tau_zenith', pw)
    def eps_hem(self, pw): return self._at('eps_hem', pw)
    def eps_dir(self, pw, theta_deg):
        return 1 - (1 - self._at('eps_zenith', pw))**((1 / np.cos(np.radians(theta_deg)))**self._at('angular_exponent_b', pw))

    def flux(self, T, pw, emittance=1.0):
        """Absorbed downwelling thermal flux, W m-2, for a spectral hemispherical emittance on self.lam
        (its last value is used beyond 50 um)."""
        em = np.broadcast_to(np.asarray(emittance, float), self.lam.shape)
        inside = np.pi * np.trapezoid(em * self.eps_hem(pw) * planck_um(self.lam, T), self.lam)
        far = 5.670374419e-8 * T**4 - np.pi * np.trapezoid(planck_um(g := np.geomspace(.5, 50, 20001), T), g)
        return float(inside + em[-1] * self._at('eps_far_gt50um', pw) * far)


if __name__ == '__main__':
    s = Sky()
    for a in s.d['atmospheres']: print(a['pw_mm'], 'table JSON DLR %.1f  LOWTRAN %.1f' % (s.flux(303.15, a['pw_mm']), a['dlr_W_m2']))
