"""Minimal reader for refractiveindex.info database YAML pages (CC0)."""
import numpy as np, yaml

def formula(num, c, l):
    """Dispersion formulas 1-5 as defined in database/doc/'Dispersion formulas.pdf'. l in um."""
    c = list(c) + [0.0] * 20
    if num == 1:   # Sellmeier, squared resonance
        return np.sqrt(1 + c[0] + sum(c[i] * l**2 / (l**2 - c[i+1]**2) for i in range(1, 17, 2)))
    if num == 2:   # Sellmeier-2
        return np.sqrt(1 + c[0] + sum(c[i] * l**2 / (l**2 - c[i+1]) for i in range(1, 17, 2)))
    if num == 3:   # polynomial in n^2
        return np.sqrt(c[0] + sum(c[i] * l**c[i+1] for i in range(1, 17, 2) if c[i]))
    if num == 4:   # RefractiveIndex.INFO formula
        n2 = c[0] + sum(c[i] * l**c[i+1] / (l**2 - c[i+2]**c[i+3]) for i in (1, 5) if c[i])
        n2 = n2 + sum(c[i] * l**c[i+1] for i in range(9, 17, 2) if c[i])
        return np.sqrt(n2)
    if num == 5:   # Cauchy
        return c[0] + sum(c[i] * l**c[i+1] for i in range(1, 11, 2) if c[i])
    raise ValueError(num)

def load(path):
    """Return dict with 'n': (lam, n) or callable+range, 'k': (lam, k) or None, plus references/comments."""
    d = yaml.safe_load(open(path, encoding="utf-8"))
    out = dict(n=None, k=None, nf=None, ref=d.get("REFERENCES", ""), com=d.get("COMMENTS", ""))
    for e in d["DATA"]:
        t = e["type"].split()
        if t[0] == "tabulated":
            a = np.array([[float(x) for x in r.split()] for r in e["data"].strip().splitlines()])
            a = a[np.argsort(a[:, 0], kind="stable")]
            if t[1] == "nk": out["n"], out["k"] = (a[:, 0], a[:, 1]), (a[:, 0], a[:, 2])
            else: out[t[1]] = (a[:, 0], a[:, 1])
        else:
            c = [float(x) for x in str(e["coefficients"]).split()]
            r = [float(x) for x in str(e["wavelength_range"]).split()]
            out["nf"] = (lambda l, m=int(t[1]), c=c: formula(m, c, np.asarray(l, float)), r)
    return out
