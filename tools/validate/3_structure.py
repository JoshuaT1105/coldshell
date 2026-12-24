"""Percus-Yevick structure factor: the closed form in the core against (a) Baxter's factorised solution, a separate derivation,
(b) a computer experiment: thousands of hard spheres shaken by Metropolis Monte Carlo in a periodic box.
Then the wider question: how good is the core's shortcut for mixed grain sizes, S(q d) grain by grain? Also answered by experiment."""
from common import *
import numba as nb

out = {}


GL = np.polynomial.legendre.leggauss(400)


def baxter(y, f):
    a, b = (1 + 2 * f) / (1 - f) ** 2, -3 * f / (2 * (1 - f) ** 2)
    r, w = (GL[0] + 1) / 2, GL[1] / 2; q = a * (r * r - 1) / 2 + b * (r - 1)
    return 1 / abs(1 - 12 * f * np.sum(w * q * np.exp(1j * y * r))) ** 2


ys = np.r_[np.linspace(.05, 40, 200), 60, 100]; worst = 0
for f in (.05, .1, .2, .3, .337, .4, .5, .6):
    g = np.array(probe([f"sf {float(y)!r} {f}" for y in ys]))[:, 0]; b = np.array([baxter(y, f) for y in ys]); worst = max(worst, np.max(np.abs(g - b) / b))
out["closed_form_vs_baxter_max_relative"] = worst; print("Baxter", worst)


@nb.njit
def shake(p, r, L, sweeps, step, seed):
    np.random.seed(seed); n = len(p); acc = 0
    for s in range(sweeps * n):
        i = np.random.randint(n)
        x = (p[i, 0] + step * (np.random.random() - .5)) % L; y = (p[i, 1] + step * (np.random.random() - .5)) % L; z = (p[i, 2] + step * (np.random.random() - .5)) % L
        ok = True
        for j in range(n):
            if j == i: continue
            dx = abs(x - p[j, 0]); dy = abs(y - p[j, 1]); dz = abs(z - p[j, 2]); dx = min(dx, L - dx); dy = min(dy, L - dy); dz = min(dz, L - dz)
            if dx * dx + dy * dy + dz * dz < (r[i] + r[j]) ** 2: ok = False; break
        if ok: p[i, 0] = x; p[i, 1] = y; p[i, 2] = z; acc += 1
    return acc / (sweeps * n)


@nb.njit
def insert(r, L, seed, tries=3_000_000):
    """Random insertion, largest first; the shaking afterwards removes the memory of it."""
    np.random.seed(seed); o = np.argsort(-r); p = np.zeros((len(r), 3)); t = 0
    for a in range(len(o)):
        i = o[a]
        while True:
            t += 1
            if t > tries: return p, False
            q = np.random.random(3) * L; ok = True
            for b in range(a):
                j = o[b]; d2 = 0.0
                for k in range(3):
                    d = q[k] - p[j, k]; d -= L * np.round(d / L); d2 += d * d
                if d2 < (r[i] + r[j]) ** 2: ok = False; break
            if ok: p[i] = q; break
    return p, True


def pack(r, f, seed):
    n = len(r); L = (4 / 3 * np.pi * np.sum(r ** 3) / f) ** (1 / 3)
    if r.std() < 1e-9:      # equal spheres: a cubic lattice fits, then melts
        m = int(np.ceil(n ** (1 / 3))); return (np.stack(np.meshgrid(*[np.arange(m)] * 3), -1).reshape(-1, 3)[:n] + .5) * L / m, L
    p, ok = insert(r, L, seed)
    if not ok: raise RuntimeError("no room")
    return p, L


def modes(L, qmax, rng, per=60):
    m = int(qmax * L / 2 / np.pi) + 1; g = np.stack(np.meshgrid(*[np.arange(-m, m + 1)] * 3), -1).reshape(-1, 3); g = g[(g[:, 2] > 0)]; q = np.linalg.norm(g, axis=1) * 2 * np.pi / L
    keep = q <= qmax; g, q = g[keep], q[keep]; edges = np.linspace(q.min() * .999, qmax, 45); idx = np.digitize(q, edges) - 1; sel = []
    for b in range(44):
        w = np.where(idx == b)[0]
        if len(w): sel.append(rng.choice(w, min(per, len(w)), replace=False))
    sel = np.concatenate(sel); return g[sel] * 2 * np.pi / L, q[sel], idx[sel]


rng = np.random.default_rng(5); rows = []
for f in (.2, .337, .45):
    r = np.full(729, .5); p, L = pack(r, f, 1); step = .35 if f < .3 else .16 if f < .4 else .1; shake(p, r, L, 600, step, 7); K, q, idx = modes(L, 14, rng); S = np.zeros(len(q)); n = 40
    for c in range(n): shake(p, r, L, 40, step, 100 + c); S += np.abs(np.exp(1j * p @ K.T).sum(0)) ** 2 / len(r) / n
    for b in np.unique(idx): rows.append([f, q[idx == b].mean(), S[idx == b].mean(), probe([f"sf {q[idx == b].mean()} {f}"])[0][0]])
    a = np.array([x for x in rows if x[0] == f]); print(f, "rms S difference", rms(a[:, 2] - a[:, 3]), "peak", a[:, 2].max(), a[:, 3].max())
out["hard_sphere_simulation"] = [dict(fraction=f, rms_difference=rms([x[2] - x[3] for x in rows if x[0] == f]), simulated_peak=max(x[2] for x in rows if x[0] == f), model_peak=max(x[3] for x in rows if x[0] == f)) for f in (.2, .337, .45)]

# Mixed sizes with real Mie amplitudes: which `order` value reproduces a genuinely random, touching-but-not-overlapping packing?
import miepython as mp
M = json.load(open(os.path.join(ROOT, "app/public/data/model.json"))); md = model(); lam_all = np.r_[md["solar_um"], md["thermal_um"]]
eff = []
for name, fid, d50, gsd in (("barite", "barite", .513, 1.375), ("calcite", "calcite", .675, 1.25), ("eggshell default", "calcite", .7, 1.6)):
    air = .438; f = .6 * (1 - air); sg = math.log(gsd); num50 = d50 * math.exp(-3 * sg * sg); N = 900      # number median from volume median
    r = .5 * num50 * np.exp(sg * np.clip(rng.standard_normal(N), -2.6, 2.6)); p, L = pack(r, f, 11); step = .3 * r.mean(); shake(p, r, L, 400, step, 3)
    confs = []
    for c in range(24): shake(p, r, L, 30, step, 50 + c); confs.append(p.copy())
    for lam in (.45, .7, 1.2):
        i = int(np.argmin(abs(lam_all - lam))); lam = lam_all[i]; g = lambda k: md[k][i]
        n = g("n_barite") if fid == "barite" else (2 * g("n_calcite_o") + g("n_calcite_e")) / 3
        nb_ = complex(*probe([f"mix {g('n_acrylic')} 0 1 0 {.4 * (1 - air) / (1 - f)}"])[0]).real; k = 2 * np.pi * nb_ / lam
        K, q, idx = modes(L, 2 * k * .999, rng, 40); mu = 1 - q ** 2 / (2 * k * k); order_ = np.argsort(mu)
        amp = np.zeros((2, N, len(q)), complex)
        for j in range(N):
            s1, s2 = mp.S1_S2(complex(n / nb_, 0), k * 2 * r[j] / 2, mu[order_], norm="bohren"); amp[0, j, order_], amp[1, j, order_] = s1, s2
        I0 = (np.abs(amp) ** 2).sum((0, 1)) / 2; I = np.zeros(len(q))
        for c in confs: ph = np.exp(1j * c @ K.T); I += (np.abs((amp * ph[None]).sum(1)) ** 2).sum(0) / 2 / len(confs)
        # transport-weighted scattering: integral over q of I(q) q (1 - mu) dq, by shells
        def transport(v):
            c = np.array([[q[idx == b].mean(), v[idx == b].mean()] for b in np.unique(idx)]); x = np.r_[0, c[:, 0]]; y = np.r_[c[0, 1], c[:, 1]]; return np.trapezoid(y * x ** 3, x)
        Sy = np.linspace(0, 80, 3000); St = np.array([1 / ((1 + 2 * f) ** 2 / (1 - f) ** 4)] + [baxter(y, f) for y in Sy[1:]])
        one = np.zeros(len(q))
        for j in range(N): one += (np.abs(amp[:, j]) ** 2).sum(0) / 2 * np.interp(q * 2 * r[j], Sy, St)
        t, t0, t1 = transport(I), transport(I0), transport(one); eff.append(dict(paint=name, wavelength_um=lam, real_packing_over_independent=t / t0, model_order1_over_independent=t1 / t0, equivalent_order=(t0 - t) / (t0 - t1)))
        print(eff[-1])
out["random_packing_of_mixed_sizes"] = eff
save("structure", out)
