"""Reads the measured reduced scattering coefficient (Fig. 4a, 4c) and reflectance (Fig. 6, blue curves) of six dry coatings off the
raster figures of Alhammadi, Carne & Ruan, arXiv:2609.34870. The authors' own data file (Harvard Dataverse doi:10.7910/DVN/VJEWXE)
could not be reached from here; replace this with it when possible. One pixel is 1.8 % in scattering and 0.003 in reflectance.
Usage: python digitise_alhammadi.py FIG4.jpg FIG6.jpg   (pdfimages -j -f 9 -l 9 / -f 13 -l 13 paper.pdf)   ->  data/validation/alhammadi2026_digitised.json"""
from common import *
from PIL import Image

f4, f6 = (np.asarray(Image.open(p).convert("RGB")).astype(int) for p in sys.argv[1:3])


def col(a, rgb, tol): return (np.abs(a - np.array(rgb)).sum(-1) < tol)


def trace(mask, x0, x1, y0, y1, xs, block=(), side="mid"):
    """Median row of the matching pixels in a 3-pixel wide column, following the curve from the previous point."""
    out = []; last = None; miss = 0
    for x in xs:
        r = np.where(mask[y0:y1, int(x) - 1:int(x) + 2].any(1))[0] + y0
        for a, b, c, d in block:
            if a <= x <= b: r = r[(r < c) | (r > d)]
        if len(r) == 0: out.append(np.nan); miss += 1; continue
        g = np.split(r, np.where(np.diff(r) > 2)[0] + 1); m = [q.mean() for q in g]; k = int(np.argmin([abs(v - last) for v in m])) if last is not None else int(np.argmax([len(q) for q in g]))
        if last is not None and abs(m[k] - last) > 25 + 10 * miss: out.append(np.nan); miss += 1; continue
        last = m[k]; miss = 0; out.append(m[k])
    return np.array(out)


wl = np.round(np.arange(.45, 2.451, .05), 3); out = {"source": "Alhammadi, Carne, Ruan 2026, arXiv:2609.34870, Figures 4 and 6, digitised", "wavelength_um": wl, "coatings": {}}
K, R, B = (0, 0, 0), (225, 15, 25), (15, 15, 215)
X4 = lambda l: 292 + (l - 1.0) * (676 - 292) / 1.5
for tag, pig, y10, y1, box in (("a", "BaSO4", 88, 219, (52, 348)), ("c", "TiO2", 489, 620, (452, 749))):
    for c, share in ((K, 20), (R, 40), (B, 60)):
        m = col(f4, c, 200 if c == K else 230)
        if c == K: m &= f4.max(-1) < 110
        # legend swatches and lettering sit inside the axes: rows below the curves at x < 420
        leg = [(140, 420, 250, 348)] if tag == "a" else [(140, 420, 640, 749)]
        leg += [(255, 380, 60, 95)] if tag == "a" else [(255, 380, 462, 495)]
        y = trace(m, 0, 0, *box, X4(wl), leg); out["coatings"][f"{pig} {share}%"] = {"musp_per_um": .1 * 10 ** (1 + (y10 - y) / (y1 - y10))}
# panels of Fig. 6: x of 0.4 and 2.5 um, y of 1.0 and 0.0; words written in blue are masked
for name, xa, xb, yt, yb, lab in (("BaSO4 20%", 96, 527, 27, 375, [(200, 400, 60, 122)]), ("BaSO4 40%", 540, 971, 27, 375, []), ("BaSO4 60%", 984, 1415, 27, 375, []),
                                  ("TiO2 20%", 95, 526, 475, 821, [(155, 265, 520, 580)]), ("TiO2 40%", 540, 971, 475, 821, []), ("TiO2 60%", 985, 1414, 475, 821, [])):
    m = (f6[..., 2] - f6[..., :2].max(-1) > 55); r = trace(m, 0, 0, yt + 2, int(yb - .22 * (yb - yt)), xa + (wl - .4) * (xb - xa) / 2.1, lab); out["coatings"][name]["reflectance"] = (yb - r) / (yb - yt)
for k, v in out["coatings"].items(): print(k, "musp", np.round(v["musp_per_um"][[1, 3, 7, 11, 15, 21, 31]], 3), "R", np.round(v["reflectance"][[1, 3, 7, 11, 15, 21, 31]], 3), "gaps", int(np.isnan(v["musp_per_um"]).sum()), int(np.isnan(v["reflectance"]).sum()))
save("alhammadi2026_digitised", out)
