"""Decode ONLY the shipped files and print climate sanity numbers."""
import json, os, datetime as D, numpy as np
O = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../data/climate")) + "/"
def load(f, vs): b = open(f, "rb").read(); return {n: v["offset"] + v["scale"] * np.frombuffer(b, np.dtype(v["dtype"]).newbyteorder("<"), int(np.prod(v["shape"])), v["byte_offset"]).reshape(v["shape"]).astype("f8") for n, v in vs.items()}
H = json.load(open(O + "global_monthly.json")); G = load(O + H["file"], H["variables"]); w = np.cos(np.radians(-88.75 + 2.5 * np.arange(72))); dm = np.array([31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]); dm /= dm.sum()
print("GLOBAL annual means", {n: round(float((np.tensordot(dm, a, 1).mean(1) * w).sum() / w.sum()), 2) for n, a in G.items() if a.ndim == 3}, "land frac", round(float((G["land_fraction"].mean(1) * w).sum() / w.sum()), 2))
H = json.load(open(O + "land_clim.json")); L = load(O + H["file"], H["variables"]); k = L["cell_index"].astype(int)
print("land_clim ranges", {n: (round(float(a.min()), 2), round(float(a.max()), 2)) for n, a in L.items()})
def cell(la, lo): return int(np.where(k == int((la + 90) // 2.5) * 144 + int((lo + 180) // 2.5))[0][0])
for n, la, lo in (("Phoenix", 33.45, -112.07), ("Singapore", 1.29, 103.85), ("Sahara 23N 10E", 23, 10)):
    c = cell(la, lo); print(n, "Jul 3-h bins UTC: T", L["t2m"][c, 6].round(1), "SW", L["sw"][c, 6].round(), "LW", L["lw"][c, 6], "TCWV Jul", L["tcwv"][c, 6].round(1))
i = [np.where(k == a * 144 + b)[0] for a in range(72) for b in range(144)]
aw = w[k // 144] * L["land_fraction"]; m = lambda v: float((np.tensordot(v.mean(2), dm, 1) * aw).sum() / aw.sum()); print("LAND (no Antarctica) annual SW %.1f LW %.1f T %.2f" % (m(L["sw"]), m(L["lw"]), m(L["t2m"])))
H = json.load(open(O + "cities.json")); t = np.array([D.datetime(2025, 1, 1) + D.timedelta(hours=h) for h in range(8760)])
for c in H["cities"]:
    if c["name"] in ("Phoenix", "Singapore", "Delhi", "London", "Cairo", "Moscow", "Sydney"):
        r = load(O + c["file"], H["variables"]); lt = t + D.timedelta(hours=c["utc_offset_h"]["jul"]); j = np.array([x.month == 7 for x in lt]); d = np.array([x.day for x in lt]); T = r["t2m"]
        f = lambda h: np.mean([h(T[j & (d == q)]) for q in range(1, 32)]); sh = np.array([r["sw"][np.arange(8760) % 24 == h].mean() for h in range(24)]); a = 2 * np.pi * (np.arange(24) + .5) / 24
        noon = (np.angle((sh * np.exp(1j * a)).sum()) % (2 * np.pi)) * 12 / np.pi
        print(f"{c['name']:10s} Jul mean daily max {f(np.max):.1f} min {f(np.min):.1f} C | TCWV yr {r['tcwv'].mean():.1f} Jul {r['tcwv'][j].mean():.1f} mm | SW yr {r['sw'].mean():.0f} max {r['sw'].max():.0f} | LW yr {r['lw'].mean():.0f} | SW centroid {noon:.2f} UTC vs solar noon {(12 - c['rad']['lon'] / 15) % 24:.2f}")
