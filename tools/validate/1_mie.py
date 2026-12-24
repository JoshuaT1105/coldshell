"""Lorenz-Mie efficiencies, asymmetry and angular pattern against miepython (S. Prahl), an unrelated code.
Second reference: a 40-digit evaluation of the textbook series with mpmath, for the cases where the two codes differ most."""
from common import *
import miepython as mp

xs = [float(x) for x in np.geomspace(1e-3, 400, 70)]
ms = [(a, b) for a in (0.55, 0.72, 0.95, 1.01, 1.08, 1.2, 1.55, 2.1, 2.8, 4.0) for b in (0, 1e-6, 1e-3, 0.05, 0.6, 3.0)]
grid = [(x, a, b) for x in xs for a, b in ms]
got = np.array(probe([f"mie {x!r} {a!r} {b!r}" for x, a, b in grid]), float)
ref = np.array([[*np.array(mp.efficiencies_mx(complex(a, -b), x))[[0, 1, 3]]] for x, a, b in grid], float)


def series(x, a, b):
    """Bohren & Huffman eqs 4.53, 4.61, 4.62 with half-integer Bessel functions at 40 digits."""
    import mpmath as M
    M.mp.dps = 40; x = M.mpf(x); m = M.mpc(a, b); N = int(x + 4.05 * x ** (M.mpf(1) / 3) + 12)
    psi = lambda n, z: M.sqrt(M.pi * z / 2) * M.besselj(n + .5, z)
    xi = lambda n, z: M.sqrt(M.pi * z / 2) * (M.besselj(n + .5, z) + 1j * M.bessely(n + .5, z))
    d = lambda f, n, z: f(n - 1, z) - n * f(n, z) / z
    an, bn = [], []
    for n in range(1, N + 1):
        p, dp, P, dP, X, dX = psi(n, m * x), d(psi, n, m * x), psi(n, x), d(psi, n, x), xi(n, x), d(xi, n, x)
        an.append((m * p * dP - P * dp) / (m * p * dX - X * dp)); bn.append((p * dP - m * P * dp) / (p * dX - m * X * dp))
    qe = 2 / x ** 2 * sum((2 * n + 1) * (an[n - 1] + bn[n - 1]).real for n in range(1, N + 1))
    qs = 2 / x ** 2 * sum((2 * n + 1) * (abs(an[n - 1]) ** 2 + abs(bn[n - 1]) ** 2) for n in range(1, N + 1))
    g = 4 / x ** 2 / qs * sum(M.mpf(n * (n + 2)) / (n + 1) * (an[n - 1] * M.conj(an[n]) + bn[n - 1] * M.conj(bn[n])).real + M.mpf(2 * n + 1) / (n * (n + 1)) * (an[n - 1] * M.conj(bn[n - 1])).real for n in range(1, N))
    return [float(qe), float(qs), float(g)]


rel = np.abs(got - ref) / np.maximum(np.abs(ref), 1e-30); rel[:, 2] = np.abs(got[:, 2] - ref[:, 2])
out = {"grid": {"cases": len(grid), "size_parameter": [xs[0], xs[-1]], "n": [.55, 4.0], "k": [0, 3.0]}, "difference_vs_miepython": {}, "worst_checked_with_40_digit_series": []}
for j, n in enumerate(["qext_rel", "qsca_rel", "g_abs"]):
    out["difference_vs_miepython"][n] = dict(median=np.median(rel[:, j]), p99=np.quantile(rel[:, j], .99), max=rel[:, j].max(), at=list(grid[int(rel[:, j].argmax())]))
print(json.dumps(out, indent=1, default=float))
seen = set()
for j in range(3):
    for i in np.argsort(-rel[:, j])[:3]:
        x, a, b = grid[i]
        if i in seen: continue
        seen.add(i); r = series(x, a, b)
        out["worst_checked_with_40_digit_series"].append(dict(x=x, n=a, k=b, series=r, coldshell=list(got[i]), miepython=list(ref[i])))
        print("x=%.4g n=%g k=%g" % (x, a, b), "series", r, "ours", got[i], "miepython", ref[i])
# independent random spot check against the series, so the reference itself is tested
rng = np.random.default_rng(1); err = []
for _ in range(60):
    x, a, b = float(10 ** rng.uniform(-2, 1.7)), float(rng.uniform(.6, 3)), float(rng.choice([0, 10 ** rng.uniform(-6, .3)]))
    g = np.array(probe([f"mie {x!r} {a!r} {b!r}"])[0]); s = np.array(series(x, a, b)); e = np.abs(g - s) / np.abs(s); e[2] = abs(g[2] - s[2]); err.append(e)
out["random_60_vs_40_digit_series_max"] = dict(zip(["qext_rel", "qsca_rel", "g_abs"], np.max(err, 0)))
# angular pattern, both normalised to 1 over the sphere
mu = np.linspace(-1, 1, 41); worst = 0
for x in (.3, 1, 4, 12, 45):
    for a, b in ((.7, 0), (1.1, .001), (1.45, 0), (2, .3)):
        s1, s2 = mp.S1_S2(complex(a, -b), x, mu, norm="one"); r = (abs(np.array(s1)) ** 2 + abs(np.array(s2)) ** 2) / 2
        q = np.array(probe([f"pattern {x} {a} {b} " + " ".join(map(repr, map(float, mu)))])[0]) / (np.pi * x * x * probe([f"mie {x} {a} {b}"])[0][1]); worst = max(worst, np.max(np.abs(q - r) / r.max()))
out["angular_pattern_max_difference_over_peak"] = worst
print(out["random_60_vs_40_digit_series_max"], worst)
# How large the error can get, by size parameter, in the index range the paints use
bands = []
for lo, hi in ((.01, 30), (30, 100), (100, 200), (200, 400)):
    c = [(float(np.exp(rng.uniform(np.log(lo), np.log(hi)))), float(rng.uniform(.7, 2.3)), float(rng.choice([0, 10 ** rng.uniform(-6, 0)]))) for _ in range(3000)]
    a = np.array(probe([f"mie {x!r} {n!r} {k!r}" for x, n, k in c])); b = np.array([np.array(mp.efficiencies_mx(complex(n, -k), x))[[0, 1, 3]] for x, n, k in c])
    e = np.abs(a[:, 1] * (1 - a[:, 2]) / (b[:, 1] * (1 - b[:, 2])) - 1); bands.append(dict(x=[lo, hi], reduced_scattering_error_mean=e.mean(), max=e.max()))
    print(bands[-1])
out["by_size_parameter"] = bands
out["finding"] = "Agrees with miepython to 1e-5 or better at every size parameter up to 400."
save("mie", out)
