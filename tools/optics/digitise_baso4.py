"""Digitise the blue BaSO4 n and kappa curves (IR panel) of Fig. 3 in arXiv:2101.05053v3 (Tong et al. 2021).

usage: python3 -I digitise_baso4.py page3_crop.png out.csv
Crop made with: pdftoppm -r 930 -f 3 -l 3 -x 3600 -y 2750 -W 5000 -H 4500 -png 2101.05053v3.pdf figw
Axis calibration uses the printed ticks (pixel positions of tick centres in that crop).
"""
import sys, numpy as np
from PIL import Image
src, out = sys.argv[1:3]
im = np.array(Image.open(src).convert("RGB")).astype(int)
blue = (im[..., 2] > 200) & (im[..., 0] < 90) & (im[..., 1] < 90)
# x: IR panel log axis, ticks 8,13,20,30 um ; left panel log axis, 0.25, 1, 3 um
px = np.array([2496., 2894., 3248., 3581.]); lam = np.array([8., 13., 20., 30.])
cx = np.polyfit(px, np.log(lam), 1)
print("IR axis tick residual (um):", np.exp(np.polyval(cx, px)) - lam)
pl = np.array([1025., 1708., 2249.]); ll = np.array([.25, 1., 3.]); cl = np.polyfit(pl, np.log(ll), 1)
print("solar axis tick residual (um):", np.exp(np.polyval(cl, pl)) - ll)
yn = lambda y: (1718. - y) / (1718. - 460.) * 12.0          # n: 0..12
yk = lambda y: 10 ** (2.0 - (y - 1718.) / (2975. - 1718.) * 10.0)   # kappa: 1e2..1e-8

def trace(y0, y1, x0, x1):
    xs, top, bot = [], [], []
    for x in range(x0, x1):
        r = np.where(blue[y0:y1, x])[0]
        if len(r): xs.append(x); top.append(r[0] + y0); bot.append(r[-1] + y0)
    xs, top, bot = map(np.array, (xs, top, bot))
    lw = 9; hw = lw / 2                              # stroke width measured on flat parts of the curve
    ok = bot - top + 1 >= 0.85 * lw                # drop columns where a data marker hides part of the stroke
    print("columns with full stroke", ok.sum(), "of", x1 - x0)
    xs, top, bot = xs[ok], top[ok], bot[ok]
    y = (top + bot) / 2.
    for i in range(len(xs)):                       # keep peak / dip extrema of the stroke
        a, b = max(0, i - 6), min(len(xs), i + 7)
        if bot[i] - top[i] > 2 * lw:
            if top[i] == top[a:b].min() : y[i] = top[i] + hw
            elif bot[i] == bot[a:b].max(): y[i] = bot[i] - hw
    return xs, y
X0, X1 = 2326, 3577
xn, y1 = trace(470, 1712, X0, X1)
xk, y2 = trace(1724, 2420, X0, X1)
x = np.arange(X0 + 4, X1, 3)
L = np.exp(np.polyval(cx, x)); n = yn(np.interp(x, xn, y1)); k = yk(np.interp(x, xk, y2, right=np.nan))
print("kappa hidden by markers beyond %.2f um -> blank" % np.exp(np.polyval(cx, xk[-1])))
hid = np.diff(xk); print("largest hidden kappa stretches (um):", [tuple(np.round(np.exp(np.polyval(cx, xk[[i, i+1]])), 2)) for i in np.where(hid > 12)[0]])
np.savetxt(out, np.c_[L, n, k], fmt="%.5g", delimiter=",", header="wavelength_um,n,k", comments="")
# solar panel: black data markers hide the lower edge of the stroke, so use its upper edge minus half a width
for l in (.26, .3, .5, 1, 2, 3):
    p = int(round((np.log(l) - cl[1]) / cl[0])); t = np.where(blue[1450:1712, p])[0]
    print("solar-panel n(%.2f um) = %.3f" % (l, yn(t[0] + 1450 + 4.5)))
