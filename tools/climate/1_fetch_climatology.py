"""NASA POWER 2001-2020 month x UTC-hour climatologies + ERA5 land-sea mask -> $CLIMATE_CACHE/clim.npz (~0.35 GB traffic)."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import datetime as D
with ThreadPoolExecutor(64) as ex:
    m, s = Zarr(CLIM_M), Zarr(CLIM_S); o = {}
    for z in (m, s):
        at = z.m[".zattrs"]; assert at["time_coverage_start"][:10] == "2001-01-01" and at["time_coverage_end"][:10] == "2020-12-31"
    for z, vs in ((m, ["T2M", "T2MDEW", "WS10M"]), (s, ["ALLSKY_SFC_SW_DWN", "ALLSKY_SFC_LW_DWN", "CLOUD_AMT"])):
        for v in vs:
            o[v] = np.array([z.full(f"{v}_{h:02d}", ex)[:12] for h in range(24)], "f4")  # hour, month, lat, lon
            o[v + "_mean"] = z.full(v, ex); print(v, "NaN", int(np.isnan(o[v]).sum()), round(nbytes[0] / 1e6), "MB", flush=True)
    for v in ("TQV", "PS", "SLP"): o[v + "_mean"] = m.full(v, ex)
    o["PW_mean"] = s.full("PW", ex)
    e = Zarr(ARCO); t = int((D.datetime(2025, 7, 1) - D.datetime(1900, 1, 1)).total_seconds() // 3600)
    assert e.full("time", ex)[t] == t
    o["lsm"] = e.chunk("land_sea_mask", (t, 0, 0))[0]
np.savez(CACHE + "/clim.npz", **o); print("missing chunks", len(missing))
