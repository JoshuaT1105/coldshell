"""Hourly reanalysis weather for the places and dates of six published outdoor tests -> data/validation/field_weather.json
Source: NASA POWER public bucket (MERRA-2 meteorology, CERES SYN1deg radiation). Needs numcodecs, requests."""
import datetime as D, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../climate"))
os.environ.setdefault("CLIMATE_CACHE", "/tmp/climate-cache")
import common as K                    # tools/climate/common.py
import json, numpy as np
from concurrent.futures import ThreadPoolExecutor
OUT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../data/validation/field_weather.json"))
SITES = {  # first local day, days, UTC offset (daylight time where in force)
    "west_lafayette_baso4": ("West Lafayette, Indiana", 40.4259, -86.9081, "2018-03-14", 3, -4),
    "west_lafayette_caco3": ("West Lafayette, Indiana", 40.4259, -86.9081, "2018-03-21", 3, -4),
    "west_lafayette_baso4_paint": ("West Lafayette, Indiana", 40.4259, -86.9081, "2019-02-08", 2, -5),
    "reno_baso4": ("Reno, Nevada", 39.5296, -119.8138, "2018-07-28", 2, -7),
    "reno_caco3": ("Reno, Nevada", 39.5296, -119.8138, "2018-08-01", 2, -7),
    "richardson_eggshell": ("Richardson, Texas", 32.9483, -96.7299, "2023-07-17", 2, -5)}
MET = ["T2M", "RH2M", "WS10M", "WS2M", "TQV", "PS"]; RAD = ["ALLSKY_SFC_SW_DWN", "CLRSKY_SFC_SW_DWN", "ALLSKY_SFC_LW_DWN", "CLRSKY_SFC_LW_DWN", "CLOUD_AMT", "PW"]
zm, zr = K.Zarr(K.HOUR_M), K.Zarr(K.HOUR_S)
print(zm.m["time/.zattrs"], zr.m["time/.zattrs"])


def series(z, v, t0, n, j, i):
    if v + "/.zarray" not in z.m: return None
    ct, cy, cx = z.info(v)["chunks"]; k0 = t0 // ct
    x = np.concatenate([z.chunk(v, (k, j // cy, i // cx))[:, j % cy, i % cx] for k in range(k0, (t0 + n - 1) // ct + 1)]); return x[t0 - k0 * ct:][:n]


def job(a):
    key, v, kind = a; name, la, lo, day, days, off = SITES[key]; z = zm if kind == "m" else zr
    t = D.datetime.fromisoformat(day) - D.timedelta(hours=off); t0 = int((t - D.datetime(1980 if kind == "m" else 2000, 12, 31)).total_seconds() // 3600)
    j, i = (round((la + 90) / .5), round((lo + 180) / .625)) if kind == "m" else (int(np.floor(la + 90)), int(np.floor(lo + 180)))
    return key, v, series(z, v, t0, 24 * days, int(j), int(i))


jobs = [(k, v, "m") for k in SITES for v in MET] + [(k, v, "s") for k in SITES for v in RAD]
with ThreadPoolExecutor(12) as ex: res = list(ex.map(job, jobs))
out = {"source": "NASA POWER hourly: MERRA-2 (0.5 x 0.625 deg) for T2M, RH2M, WS10M, WS2M, TQV, PS; CERES SYN1deg for radiation, cloud and PW. Index 0 = 00:00 local daylight time.", "sites": {}}
for k, (name, la, lo, day, days, off) in SITES.items(): out["sites"][k] = dict(name=name, lat=la, lon=lo, first_day=day, hours=24 * days, utc_offset=off)
for k, v, x in res: out["sites"][k][v] = None if x is None else [None if not np.isfinite(q) else round(float(q), 3) for q in x]
json.dump(out, open(OUT, "w"), indent=0); print("MB", K.nbytes[0] / 1e6, "missing", len(K.missing))
for k, s in out["sites"].items():
    print("\n", k, {v: s[v] is not None for v in MET + RAD})
    for h in range(0, s["hours"], 2): print(s["first_day"], h // 24, h % 24, *[f"{v}={s[v][h]}" for v in ("T2M", "RH2M", "WS10M", "TQV", "ALLSKY_SFC_SW_DWN", "CLRSKY_SFC_SW_DWN", "ALLSKY_SFC_LW_DWN", "CLRSKY_SFC_LW_DWN", "CLOUD_AMT") if s[v]])
