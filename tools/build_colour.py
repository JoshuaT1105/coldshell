"""Compact sunlight and colour-matching table for the colour section.

  python3 tools/build_colour.py   ->  app/public/data/colour.json

Every value is the integral of the source table against the node's triangular weight, so plain sums over the
nodes give W/m2 of AM1.5 sunlight and CIE 1931 tristimulus values under D65 (perfect white has Y = 1).
2 nm steps where the eye sees, coarser elsewhere.
"""
import json, os
import numpy as np

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
read = lambda n: np.genfromtxt(os.path.join(ROOT, "data/sky", n), delimiter=",", skip_header=1)
grid = np.unique(np.r_[np.arange(280, 360, 5), np.arange(360, 782, 2), np.arange(800, 2501, 20), np.arange(2600, 4001, 100)]).astype(float)


def hat(src_l, src_v):
    fine = np.unique(np.r_[src_l, grid[(grid >= src_l[0]) & (grid <= src_l[-1])]])
    v = np.interp(fine, src_l, src_v)
    eye = np.eye(len(grid))
    return np.array([np.trapezoid(np.interp(fine, grid, eye[i]) * v, fine) for i in range(len(grid))])


am, cie = read("am15_astm_g173.csv"), read("cie1931_2deg_d65.csv")
sun = hat(am[:, 0], am[:, 1])
xyz = [hat(cie[:, 0], cie[:, i] * cie[:, 4]) for i in (1, 2, 3)]
y = xyz[1].sum()
r = lambda a: [float("%.6g" % v) for v in a]
json.dump({"about": "ASTM G173-03 global sunlight (W/m2 per node) and CIE 1931 2-degree x D65 weights; see tools/build_colour.py",
           "nm": [int(v) for v in grid], "sun": r(sun), "x": r(xyz[0] / y), "y": r(xyz[1] / y), "z": r(xyz[2] / y)},
          open(os.path.join(ROOT, "app/public/data/colour.json"), "w"), separators=(",", ":"))
print(len(grid), "nodes, sun %.2f W/m2" % sun.sum(), "white", [round(float(a.sum() / y), 5) for a in xyz], "above 780 nm %.3f" % (sun[grid > 780].sum() / sun.sum()))
