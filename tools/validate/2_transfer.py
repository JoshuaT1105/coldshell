"""Adding-doubling solver against (a) exact and published values, (b) our own Python Monte Carlo, (c) energy conservation."""
from common import *
import mc
from scipy.optimize import fsolve

out = {}
# (a1) van de Hulst 1980, table 35: Henyey-Greenstein g = 0.75, albedo 0.9, optical thickness 2, no index step.
#      Values as printed in Wang, Jacques & Zheng 1995 (MCML), table 1.
r = probe(["slab 0.75 0.9 0.1 1 2 0"])[0]
m = mc.run(mc.cdf_hg(.75), .9, .1, 1.0, 2.0, 0.0, 4_000_000, 1, False)
out["van_de_hulst_table_35"] = dict(published=dict(R=.09739, T=.66096), coldshell=dict(R=r[0], T=r[1]), our_monte_carlo=dict(R=m[0], T=m[1], se=m[3]))


# (a2) Chandrasekhar's exact result for a half space of isotropic scatterers: R(mu0) = 1 - sqrt(1-a) H(mu0)
def H(a, mu0, n=200):
    x, w = np.polynomial.legendre.leggauss(n); x = (x + 1) / 2; w = w / 2; h = np.ones(n); s = math.sqrt(1 - a)
    for _ in range(4000):
        k = 1 / (s + a / 2 * (w * x * h / (x + x[:, None])).sum(1)); d = np.abs(k - h).max(); h = (h + k) / 2
        if d < 1e-13: break
    f = lambda u: 1 / (s + a / 2 * (w * x * h / (x + u)).sum()); return f(mu0), 2 * (w * x * h).sum()


rows = []
for a in (.2, .5, .8, .9, .99, .999, .9999):
    hn, hh = H(a, 1.0); ex = (1 - math.sqrt(1 - a) * hn, 1 - math.sqrt(1 - a) * hh); g = probe([f"slab 0 {a} {1 - a} 1 {60 / math.sqrt(1 - a)} 0"])[0]
    rows.append(dict(albedo=a, exact_normal=ex[0], coldshell_normal=g[0], exact_diffuse=ex[1], coldshell_diffuse=g[2]))
out["chandrasekhar_half_space"] = dict(rows=rows, max_abs_error=max(max(abs(q["exact_normal"] - q["coldshell_normal"]), abs(q["exact_diffuse"] - q["coldshell_diffuse"])) for q in rows))

# (a3) conservative isotropic half space loses nothing; two-stream limit of a thick white slab: T -> (4/3)/(tau + 2*0.7104)
q = [(t, probe([f"slab 0 1 0 1 {t} 0"])[0]) for t in (20, 100, 1000)]
out["milne_thick_slab_diffuse_transmission"] = [dict(tau=t, asymptotic=4 / 3 / (t + 2 * .710446), coldshell=v[3]) for t, v in q]

# (b) random slabs, Monte Carlo written in Python
rng = np.random.default_rng(3); rows = []
for i in range(60):
    g = float(rng.uniform(-.2, .92)); n = float(rng.choice([1.0, rng.uniform(1.05, 1.9)])); tp = 10 ** rng.uniform(-1, 1.9); tau = min(tp / (1 - g), 200.0); a1 = float(rng.choice([0, 10 ** rng.uniform(-4.5, 0)])); rho = float(rng.choice([0, rng.uniform(0, .9)]))
    v = probe([f"slab {g} {1 - a1} {a1} {n} {tau} {rho}"])[0]; N = 200_000
    x = mc.run(mc.cdf_hg(g), 1 - a1, a1, n, tau, rho, N, i, False); y = mc.run(mc.cdf_hg(g), 1 - a1, a1, n, tau, rho, N, i + 500, True)
    rows.append(dict(g=g, n=n, tau=tau, absorption=a1, rho=rho, solver=v, mc=[x[0], x[1], y[0], y[1]], se=[x[3], x[4], y[3], y[4]]))
d = np.array([np.array(q["solver"]) - q["mc"] for q in rows]); se = np.array([q["se"] for q in rows])
out["random_slabs_vs_python_monte_carlo"] = dict(cases=len(rows), rms_error=rms(d), max_abs_error=np.abs(d).max(), max_normal=np.abs(d[:, :2]).max(), max_hemispheric=np.abs(d[:, 2:]).max(), typical_mc_standard_error=np.median(se), worst=rows[int(np.abs(d).max(1).argmax())], rows=rows)

# (c) energy: no absorption means reflected + reaching the substrate = 1
e = []
for i in range(400):
    g = float(rng.uniform(-.3, .95)); v = probe([f"slab {g} 1 0 {float(rng.uniform(1, 2.6))} {float(10 ** rng.uniform(-3, 4))} {float(rng.uniform(0, .99))}"])[0]; e += [abs(v[0] + v[1] - 1), abs(v[2] + v[3] - 1)]
out["energy_conservation_400_random_slabs_max_error"] = max(e)
for k, v in out.items(): print(k, {a: b for a, b in v.items() if a != "rows"} if isinstance(v, dict) else v)
print(json.dumps(out["chandrasekhar_half_space"]["rows"], indent=0, default=float)); save("transfer", out)
