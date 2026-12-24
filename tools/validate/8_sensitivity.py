"""Which uncertain input moves the answer most? Default eggshell recipe on the page, one input changed at a time.
Weather: the page's "summer noon" (30 C, 1000 W/m2, 20 mm water, 2 m/s). Effects on solar reflectance, roof temperature and cooling power."""
from common import *
import tempfile
G = ("calcite", .6, .7, 1.6); BASE = dict(fillers=[G], thickness=400, air=.4362, substrate=.2, impurity=1e-7); WX = dict(T=303.15, sun=1000, pw=20, wind=2, extra=0)


def changed_model(name, lo, hi, factor):
    d = os.path.join(ROOT, "app/public/data"); meta = json.load(open(os.path.join(d, "model.json"))); a = np.fromfile(os.path.join(d, "model.bin"), "<f8"); p, n = meta["layout"]["solar_um"]; q, m = meta["layout"]["thermal_um"]; lam = np.r_[a[p:p + n], a[q:q + m]]
    for mat in name: i, k = meta["layout"]["k_" + mat]; s = a[i:i + k]; w = (lam >= lo) & (lam <= hi); s[w] *= factor
    f = tempfile.NamedTemporaryFile(suffix=".bin", delete=False); a.astype("<f8").tofile(f.name); return f.name


def run(rec=None, wx=None, mod=None):
    r = {**BASE, **(rec or {})}; w = {**WX, **(wx or {})}; lw = "nan"
    if mod: os.environ["MODEL_BIN"] = mod
    try:
        if w["extra"]: lw = repr(probe(["plain 0 1", f"heat {w['T']} 0 {w['pw']} 0 nan 0 0"])[1][3] + w["extra"])
        f, h = probe(["film " + recipe(**r), f"heat {w['T']} {w['sun']} {w['pw']} {w['wind']} {lw} 0 0"])
    finally: os.environ.pop("MODEL_BIN", None)
    return dict(R=f["r_paper"], window=f["window"], dT=h[0] - w["T"], power=h[1])


g = lambda **k: dict(fillers=[(G[0], k.get("share", G[1]), k.get("d", G[2]), k.get("s", G[3]))])
ITEMS = [  # name, low text, high text, low case, high case, group
    ("Grain crowding (order 0 to 1)", "clustered", "evenly spread", dict(rec=dict(order=0)), dict(rec=dict(order=1)), "paint"),
    ("Air voids", "34%", "54%", dict(rec=dict(air=.3362)), dict(rec=dict(air=.5362)), "paint"),
    ("Grain size", "0.35 um", "1.4 um", dict(rec=g(d=.35)), dict(rec=g(d=1.4)), "paint"),
    ("Spread of grain sizes", "narrow (1.3)", "wide (2.0)", dict(rec=g(s=1.3)), dict(rec=g(s=2.0)), "paint"),
    ("Shell residue", "none", "light tint", dict(rec=dict(impurity=0)), dict(rec=dict(impurity=3e-6)), "paint"),
    ("Dry thickness", "200 um", "600 um", dict(rec=dict(thickness=200)), dict(rec=dict(thickness=600)), "paint"),
    ("Eggshell share of solids", "50%", "70%", dict(rec=g(share=.5)), dict(rec=g(share=.7)), "paint"),
    ("Binder absorption, 0.3 to 1.1 um", "none", "doubled", dict(mod=(["acrylic"], .3, 1.1, 0)), dict(mod=(["acrylic"], .3, 1.1, 2)), "data"),
    ("Calcite absorption, 0.38 to 1.5 um", "none", "ten times", dict(mod=(["calcite_o", "calcite_e"], .38, 1.5, 0)), dict(mod=(["calcite_o", "calcite_e"], .38, 1.5, 10)), "data"),
    ("Roof under the paint", "dark (5%)", "bright (80%)", dict(rec=dict(substrate=.05)), dict(rec=dict(substrate=.8)), "paint"),
    ("Sky heat flux", "as tabulated", "+20 W/m2", dict(), dict(wx=dict(extra=20)), "weather"),
    ("Water vapour", "10 mm", "40 mm", dict(wx=dict(pw=10)), dict(wx=dict(pw=40)), "weather"),
    ("Wind", "0.5 m/s", "5 m/s", dict(wx=dict(wind=.5)), dict(wx=dict(wind=5)), "weather")]
base = run(); rows = []; print(base)
for n, lt, ht, lo, hi, grp in ITEMS:
    r = []
    for c in (lo, hi):
        c = dict(c)
        if "mod" in c: f = changed_model(*c["mod"]); r.append(run(mod=f)); os.unlink(f)
        else: r.append(run(**c))
    rows.append(dict(input=n, group=grp, low=lt, high=ht, at_low=r[0], at_high=r[1], swing_power=abs(r[1]["power"] - r[0]["power"]), swing_dT=abs(r[1]["dT"] - r[0]["dT"]), swing_R=abs(r[1]["R"] - r[0]["R"])))
rows.sort(key=lambda q: -max(abs(q["at_low"]["dT"] - base["dT"]), abs(q["at_high"]["dT"] - base["dT"])))
for q in rows: print(f"{q['input']:38s} {q['low']:>14s} -> {q['high']:<18s} dT {q['at_low']['dT']:6.2f} {q['at_high']['dT']:6.2f}   P {q['at_low']['power']:6.1f} {q['at_high']['power']:6.1f}   R {q['at_low']['R']:.4f} {q['at_high']['R']:.4f}")
k = json.load(open(os.path.join(OUT, "papers.json")))["other"]["oyster_shell_1000um"]; print(k)
dark = {str(v): run(dict(impurity=v)) for v in (1e-5, 1e-4, 4.5e-4)}      # 4.5e-4 is what the oyster-shell film would need in this model
for v, q in dark.items(): print("shell residue", v, q)
save("sensitivity", dict(base=base, rows=rows, dark_shell=dark, note=__doc__))
