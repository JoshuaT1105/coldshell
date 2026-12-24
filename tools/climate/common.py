"""Shared helpers: minimal zarr-v2 reader over plain HTTPS (public buckets, no credentials) and grids."""
import json, os, threading, time
from concurrent.futures import ThreadPoolExecutor
import numpy as np, numcodecs, requests

CACHE = os.environ.get("CLIMATE_CACHE") or "/tmp/climate-cache"; os.makedirs(CACHE, exist_ok=True)
OUT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../data/climate"))
POWER = "https://nasa-power.s3.amazonaws.com/"
ARCO = "https://storage.googleapis.com/gcp-public-data-arco-era5/ar/full_37-1h-0p25deg-chunk-1.zarr-v3"
CLIM_M = POWER + "merra2/temporal/power_merra2_climatology_temporal_utc.zarr"
CLIM_S = POWER + "syn1deg/temporal/power_syn1deg_climatology_temporal_utc.zarr"
HOUR_M = POWER + "merra2/temporal/power_merra2_hourly_temporal_utc.zarr"
HOUR_S = POWER + "syn1deg/temporal/power_syn1deg_hourly_temporal_utc.zarr"
_tl = threading.local(); nbytes = [0]; missing = []

def get(url):
    if not hasattr(_tl, "s"): _tl.s = requests.Session()
    for i in range(6):
        try:
            r = _tl.s.get(url, timeout=60)
            if r.status_code == 200: nbytes[0] += len(r.content); return r.content
            if r.status_code == 404: missing.append(url); return None
        except requests.RequestException: pass
        time.sleep(1.5 * 2 ** i)
    raise RuntimeError("failed: " + url)

class Zarr:
    def __init__(s, url): s.url = url; s.m = json.loads(get(url + "/.zmetadata"))["metadata"]
    def info(s, v): return s.m[v + "/.zarray"]
    def chunk(s, v, idx):
        a = s.info(v); assert a["order"] == "C"; fl = a.get("filters") or []
        raw = get(f"{s.url}/{v}/{a.get('dimension_separator', '.').join(map(str, idx))}")
        if raw is None: return np.full(a["chunks"], np.nan, a["dtype"])
        d = np.frombuffer(numcodecs.get_codec(a["compressor"]).decode(raw), fl[-1]["astype"] if fl else a["dtype"])
        for f in reversed(fl):
            assert f["id"] == "fixedscaleoffset"; d = d.astype("f8") / f["scale"] + f["offset"]
        return d.astype(a["dtype"]).reshape(a["chunks"])
    def full(s, v, ex):
        a = s.info(v); out = np.empty(a["shape"], a["dtype"])
        def f(i):
            sl = tuple(slice(k * c, min((k + 1) * c, n)) for k, c, n in zip(i, a["chunks"], a["shape"]))
            out[sl] = s.chunk(v, i)[tuple(slice(0, x.stop - x.start) for x in sl)]
        list(ex.map(f, np.ndindex(*[-(-n // c) for n, c in zip(a["shape"], a["chunks"])]))); return out

# cell centres and half-widths (deg): MERRA-2 0.5x0.625 (pole points), CERES 1x1, ERA5 0.25, target 2.5
GRID = {"merra": (-90 + .5 * np.arange(361), .25, -180 + .625 * np.arange(576), .3125),
        "syn": (-89.5 + np.arange(180), .5, -179.5 + np.arange(360), .5),
        "era": (90 - .25 * np.arange(721), .125, .25 * np.arange(1440), .125),
        "out": (-88.75 + 2.5 * np.arange(72), 1.25, -178.75 + 2.5 * np.arange(144), 1.25)}

def overlap(dst, src):
    """Exact area-overlap weights (sin-lat, lon) from grid src to grid dst: returns Wy, Wx (unnormalised)."""
    (dy, hy, dx, hx), (sy, ty, sx, tx) = GRID[dst], GRID[src]
    sn = lambda d: np.sin(np.radians(np.clip(d, -90, 90)))
    ov = lambda a0, a1, b0, b1: np.clip(np.minimum(a1[:, None], b1[None]) - np.maximum(a0[:, None], b0[None]), 0, None)
    return (ov(sn(dy - hy), sn(dy + hy), sn(sy - ty), sn(sy + ty)),
            sum(ov(dx - hx, dx + hx, sx - tx + k, sx + tx + k) for k in (-360, 0, 360)))

def regrid(f, dst, src, w=None):
    """Area-weighted mean of f[...,lat,lon]; optional extra weight w (e.g. land fraction)."""
    Wy, Wx = overlap(dst, src); w = np.ones(f.shape[-2:]) if w is None else w
    with np.errstate(invalid="ignore", divide="ignore"):
        return (Wy @ (f * w) @ Wx.T) / (Wy @ w @ Wx.T)

def km(a, b, c, d):
    a, b, c, d = map(np.radians, (a, b, c, d))
    return 6371 * np.arccos(np.clip(np.sin(a) * np.sin(c) + np.cos(a) * np.cos(c) * np.cos(b - d), -1, 1))
