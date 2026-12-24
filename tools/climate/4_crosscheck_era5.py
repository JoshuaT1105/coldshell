"""Independent check of the 2025 city series against ERA5 (0.25 deg, nearest point): 15th of each month, 8 times/day, 96 h (~2.3 GB traffic).
ERA5 mean fluxes stamped t are means over the hour ending t, so POWER hour h is compared with ERA5 stamp h+1; T is the mean of h and h+1."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import datetime as D
cs = json.load(open(CACHE + "/cities.json")); a = Zarr(ARCO); S = [D.datetime(2025, m, 15, h) for m in range(1, 13) for h in range(0, 24, 3)]
ms = "mean_surface_downward_"; V = dict(t0=("2m_temperature", 0), t1=("2m_temperature", 1), td=("2m_dewpoint_temperature", 1), tcwv=("total_column_water_vapour", 1), lw=(ms + "long_wave_radiation_flux", 1), sw=(ms + "short_wave_radiation_flux", 1), cloud=("total_cloud_cover", 1), u=("10m_u_component_of_wind", 1), v=("10m_v_component_of_wind", 1))
jj = [int(round((90 - c["lat"]) / .25)) for c in cs]; ii = [int(round((c["lon"] % 360) / .25)) % 1440 for c in cs]
w = np.cos(np.radians(90 - .25 * np.arange(721)))[:, None]; w = w / w.sum() / 1440; E = {k: np.zeros((len(cs), 96)) for k in V}; G = {k: np.zeros(96) for k in V}
def f(q):
    k, n = q; x = a.chunk(V[k][0], (int((S[n] - D.datetime(1900, 1, 1)).total_seconds() // 3600) + V[k][1], 0, 0))[0]; E[k][:, n] = x[jj, ii]; G[k][n] = (x * w).sum()
with ThreadPoolExecutor(24) as ex: list(ex.map(f, [(k, n) for k in V for n in range(96)]))
R = np.load(CACHE + "/cities.npz"); ix = [int((s - D.datetime(2025, 1, 1)).total_seconds() // 3600) for s in S]
P = {k: R[v][:, ix] for k, v in dict(t="T2M", td="T2MDEW", tcwv="TQV", lw="ALLSKY_SFC_LW_DWN", sw="ALLSKY_SFC_SW_DWN", cloud="CLOUD_AMT", ws="WS10M").items()}
O = dict(t=(E["t0"] + E["t1"]) / 2 - 273.15, td=E["td"] - 273.15, tcwv=E["tcwv"], lw=E["lw"], sw=E["sw"], cloud=E["cloud"] * 100, ws=np.hypot(E["u"], E["v"]))
print(round(nbytes[0] / 1e9, 2), "GB; ERA5 global means over sample:", {k: round(float(v.mean()), 2) for k, v in G.items()})
out = {"what": "NASA POWER city series minus ERA5 nearest 0.25-deg point; 45 cities x 96 sampled hours of 2025 (15th of each month, 3-hourly)", "overall": {}, "city_mean_difference": {}}
for k in P: d = P[k] - O[k]; out["overall"][k] = dict(bias=round(float(d.mean()), 2), rmse=round(float((d ** 2).mean() ** .5), 2), r=round(float(np.corrcoef(P[k].ravel(), O[k].ravel())[0, 1]), 3)); print(k, out["overall"][k])
for n, c in enumerate(cs): out["city_mean_difference"][c["name"]] = {k: round(float((P[k] - O[k])[n].mean()), 1) for k in P}
json.dump(out, open(OUT + "/crosscheck_era5.json", "w"), indent=1, ensure_ascii=False)
for v in ("lw", "sw", "t"): print(v, sorted(((x[v], c) for c, x in out["city_mean_difference"].items()), key=lambda q: -abs(q[0]))[:7])
