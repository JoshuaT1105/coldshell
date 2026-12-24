"""Monte Carlo photon transport written for these checks, from the physics only (no code shared with the Rust core).
Slab with a refracting top surface, Lambertian bottom of reflectance rho, any phase function given as a table of cumulative probability."""
import numpy as np, numba as nb


def cdf_hg(g, n=40001):
    """Exact inverse for Henyey-Greenstein, tabulated: mu at equally spaced probability."""
    u = np.linspace(0, 1, n)
    if abs(g) < 1e-3: return 2 * u - 1
    s = (1 - g * g) / (1 - g + 2 * g * u); return np.clip((1 + g * g - s * s) / (2 * g), -1, 1)


def cdf_table(mu, p, n=200001):
    """mu ascending from -1 to 1, p any scale."""
    c = np.concatenate([[0], np.cumsum(.5 * (p[1:] + p[:-1]) * np.diff(mu))]); return np.interp(np.linspace(0, 1, n), c / c[-1], mu)


@nb.njit(parallel=True, fastmath=False, cache=False)
def run(inv, mus, mua, n, thick, rho, photons, seed, hemi):
    """Weighted photons with roulette. Returns reflected, absorbed by the substrate, absorbed in the film (fractions)."""
    chunks = 64; R = np.zeros(chunks); T = np.zeros(chunks); A = np.zeros(chunks); per = photons // chunks; nt = len(inv) - 1
    ext = mus + mua; alb = mus / ext if ext > 0 else 0.0
    for c in nb.prange(chunks):
        np.random.seed(seed * 1000 + c); r = t = a = 0.0
        for _ in range(per):
            mu0 = np.sqrt(np.random.random()) if hemi else 1.0     # cosine-weighted outside directions, or normal incidence
            muz = np.sqrt(1 - (1 - mu0 * mu0) / (n * n))
            rs = ((mu0 - n * muz) / (mu0 + n * muz)) ** 2; rp = ((muz - n * mu0) / (muz + n * mu0)) ** 2
            f0 = .5 * (rs + rp); r += f0; w = 1 - f0; z = 0.0; tau = -np.log(1 - np.random.random())
            while True:
                room = (thick - z) / muz if muz > 0 else (-z / muz if muz < 0 else 1e300)
                if tau > room * ext:
                    tau -= room * ext
                    if muz > 0:
                        t += w * (1 - rho); w *= rho; z = thick; muz = -np.sqrt(np.random.random())
                        if w <= 0: break
                    else:
                        z = 0.0; ui = -muz; so = n * n * (1 - ui * ui); F = 1.0
                        if so < 1:
                            uo = np.sqrt(1 - so); F = .5 * (((n * ui - uo) / (n * ui + uo)) ** 2 + ((ui - n * uo) / (ui + n * uo)) ** 2)
                        r += w * (1 - F); w *= F; muz = ui
                        if w <= 0: break
                else:
                    z += muz * tau / ext; a += w * (1 - alb); w *= alb
                    x = np.random.random() * nt; i = int(x); ct = inv[i] + (inv[min(i + 1, nt)] - inv[i]) * (x - i)
                    muz = ct * muz + np.sqrt(max(0., 1 - ct * ct)) * np.sqrt(max(0., 1 - muz * muz)) * np.cos(2 * np.pi * np.random.random())
                    muz = min(1., max(-1., muz)); tau = -np.log(1 - np.random.random())
                if w < 1e-3:
                    if np.random.random() < .1: w *= 10
                    else: break
        R[c] = r / per; T[c] = t / per; A[c] = a / per
    return R.mean(), T.mean(), A.mean(), R.std() / np.sqrt(chunks), T.std() / np.sqrt(chunks)
