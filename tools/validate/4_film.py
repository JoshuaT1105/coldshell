"""A second, separately written film model in Python, compared with the Rust core wavelength by wavelength.
Same optical constants and the same stated physics (Bruggeman host, hard-sphere crowding by grain, order = midpoint), but different code and
different numerics: miepython for the grains, polynomial roots for the host, Baxter's solution for crowding, 61 grain sizes instead of 11,
and Monte Carlo photons with the full phase function instead of a 16-stream solver. Then a crash test with random recipes."""
from common import *
import mc, miepython as mp

M = model(); LAM = np.r_[M["solar_um"], M["thermal_um"]]; NS = len(M["solar_um"])
MAT = dict(calcite=[("calcite_o", 2 / 3), ("calcite_e", 1 / 3)], barite=[("barite", 1)], rutile=[("rutile_o", 2 / 3), ("rutile_e", 1 / 3)], glass=[("glass", 1)], iron=[("hematite_o", 2 / 3), ("hematite_e", 1 / 3)])
nk = lambda m, i: complex(M["n_" + m][i], M["k_" + m][i])


def baxter_table(f):
    a, b = (1 + 2 * f) / (1 - f) ** 2, -3 * f / (2 * (1 - f) ** 2); r, w = np.polynomial.legendre.leggauss(300); r = (r + 1) / 2; w = w / 2; q = a * (r * r - 1) / 2 + b * (r - 1)
    y = np.linspace(0, 120, 6001); return y, 1 / np.abs(1 - 12 * f * np.exp(1j * np.outer(y, r)) @ (w * q)) ** 2


def python_film(i, fillers, thick, air, rho, impurity, order, ignore=False, photons=100_000, full_sizes=False, seed=1):
    lam = LAM[i]; pvc = sum(f[1] for f in fillers); a = 0.0 if ignore == "solid" else air
    phi_p, phi_b = pvc * (1 - a), (1 - pvc) * (1 - a); b = nk("acrylic", i)
    host = b
    if a > 0 and not ignore:
        f1 = phi_b / (phi_b + a); e1, e2 = b * b, 1.0     # f1 (e1-e)/(e1+2e) + (1-f1)(e2-e)/(e2+2e) = 0
        rt = np.roots([-2, f1 * (2 * e1 - e2) + (1 - f1) * (2 * e2 - e1), e1 * e2]); host = np.sqrt(rt[np.argmax(rt.real)])
    nh = host.real; k = 2 * np.pi * nh / lam
    mu = np.unique(np.r_[-1, 1 - 2 * np.linspace(0, 1, 1200) ** 3 * 1.0, np.cos(np.linspace(0, np.pi, 700))]); mu = np.clip(mu, -1, 1)
    p = np.zeros(len(mu)); mua = 4 * np.pi * b.imag / lam * phi_b; ll = lambda e: ((e - 1) / (e + 2)).real; L = ll(complex(nh ** 2)) * (phi_b + a); y, sy = baxter_table(min(phi_p, .72))
    for name, share, d50, gsd in fillers:
        z = np.linspace(-4, 4, 61) if full_sizes else np.linspace(-2.5, 2.5, 61); wt = np.exp(-z * z / 2); wt[[0, -1]] *= .5; wt /= wt.sum()
        for m, wm in MAT[name]:
            n = nk(m, i)
            if name == "calcite" and lam < 2.6: n += 1j * impurity * min(3, math.exp(-(lam - .4) / .25))
            L += phi_p * share / pvc * wm * min(.9, max(-.3, ll(n * n)))
            for zz, w in zip(z, wt):
                d = d50 * math.exp(math.log(gsd) * zz); dens = phi_p * share / pvc * wm * w / (np.pi * d ** 3 / 6); x = k * d / 2; mm = complex(n.real / nh, -n.imag / nh)
                qe, qs, _, g = np.array(mp.efficiencies_mx(mm, x)); s1, s2 = mp.S1_S2(mm, x, mu, norm="one"); area = np.pi * d * d / 4; mua += dens * area * max(0, qe - qs)
                p += dens * area * qs * (np.abs(s1) ** 2 + np.abs(s2) ** 2) / 2 * 2 * np.pi * (1 - order + order * np.interp(2 * k * d * np.sqrt((1 - mu) / 2), y, sy))
    mus = np.trapezoid(p, mu); g = np.trapezoid(p * mu, mu) / mus; L = min(.8, max(0, L)); ns = math.sqrt((1 + 2 * L) / (1 - L))
    r = mc.run(mc.cdf_table(mu, p), mus, mua, max(1.0, ns), thick, rho, photons, seed, False)
    return dict(mus=mus, mua=mua, g=g, n=ns, r=r[0], sub=r[1], se=r[3])


if __name__ == "__main__":
    A = .438
    CASES = {"BaSO4 paint, 200 um": ([("barite", .6, .513, 1.375)], 200, A, .1, 0), "CaCO3 paint, 98 um": ([("calcite", .6, .675, 1.25)], 98, A, .1, 0), "Eggshell default, 400 um": ([("calcite", .6, .7, 1.6)], 400, .4362, .2, 1e-7),
             "Eggshell and glass": ([("calcite", .35, .6, 1.6), ("glass", .25, 1.2, 1.6)], 400, .4362, .2, 1e-7), "Titanium dioxide, 100 um": ([("rutile", .2, .25, 1.4)], 100, .27, .2, 0), "Red, iron oxide": ([("calcite", .5, .7, 1.6), ("iron", .02, .3, 1.4)], 200, .4, .2, 1e-6),
             "Coarse eggshell, 5 um grains": ([("calcite", .5, 5, 1.6)], 300, .39, .2, 1e-6)}
    want = [.35, .45, .6, .9, 1.3, 1.7, 2.2, 7.0, 9.0, 11.0, 20.0]; idx = [int(np.argmin(abs(LAM - w))) for w in want]; rows = []
    for name, (fl, t, air, rho, imp) in CASES.items():
        for i in idx:
            b = probe([f"bulk {i} " + recipe(fl, t, air, rho, imp)])[0]; q = python_film(i, fl, t, air, rho if i < NS else .1, imp, .5, photons=60_000)
            rows.append(dict(case=name, wavelength_um=LAM[i], coldshell_R=b["slab"][0], python_R=q["r"], mc_se=q["se"], musp_ratio=b["mus"] * (1 - b["g"]) / (q["mus"] * (1 - q["g"])), mua_ratio=b["mua"] / q["mua"] if q["mua"] > 0 else 1, dn=b["n"] - q["n"]))
        e = [r["coldshell_R"] - r["python_R"] for r in rows if r["case"] == name]; print(name, "max |dR|", round(max(map(abs, e)), 4), [round(x, 4) for x in e], flush=True)
    d = np.array([r["coldshell_R"] - r["python_R"] for r in rows]); sol = np.array([r["wavelength_um"] < 4 for r in rows])
    out = dict(cases=len(rows), rms_error=rms(d), max_abs_error=np.abs(d).max(), rms_solar=rms(d[sol]), rms_infrared=rms(d[~sol]), reduced_scattering_ratio=[min(r["musp_ratio"] for r in rows), max(r["musp_ratio"] for r in rows)], absorption_ratio=[min(r["mua_ratio"] for r in rows), max(r["mua_ratio"] for r in rows)], max_index_difference=max(abs(r["dn"]) for r in rows), rows=rows)
    print({k: v for k, v in out.items() if k != "rows"}, flush=True)
    # crash test
    rng = np.random.default_rng(9); cmds, bad = [], []; ids = list(FILLER)
    for _ in range(1500):
        k = rng.integers(1, 6); names = rng.permutation(ids)[:k]; sh = rng.dirichlet(np.ones(k)) * rng.uniform(.001, .95)
        fl = [(str(n), float(s), float(10 ** rng.uniform(-1.6, 1.3)), float(rng.uniform(1, 3))) for n, s in zip(names, sh)]
        cmds.append(f"bulk {rng.integers(0, len(LAM))} " + recipe(fl, float(10 ** rng.uniform(0, 3.7)), float(rng.uniform(0, .8)), float(rng.uniform(0, 1)), float(10 ** rng.uniform(-9, -1)), float(rng.uniform(0, 1)), str(rng.choice(["blend", "ignore"]))))
    for c, b in zip(cmds, probe(cmds)):
        s = b["slab"]; ok = all(v is not None and -1e-6 <= v <= 1 + 1e-6 for v in s) and s[0] + s[1] <= 1 + 1e-6 and s[2] + s[3] <= 1 + 1e-6 and b["mus"] >= 0 and b["mua"] >= 0 and abs(b["g"]) <= 1 and min(b["phase"]) >= 0
        if not ok: bad.append(dict(command=c, slab=s, mus=b["mus"], mua=b["mua"], g=b["g"], n=b["n"]))
    out["crash_test"] = dict(recipes=len(cmds), failures=len(bad), examples=bad[:5]); print("crash test", len(bad), bad[:5]); save("film", out)
