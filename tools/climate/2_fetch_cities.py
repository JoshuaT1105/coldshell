"""45 cities: coordinates (GeoNames), grid-cell choice, hourly 2025 series from NASA POWER -> cities.npz/json (~0.5 GB traffic)."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import datetime as D, io, math, geonamescache
from PIL import Image
YEAR, N = 2025, 8760
WANT = [("Phoenix","US"),("Houston","US"),("Chicago","US"),("New York City","US"),("Los Angeles","US"),("Dallas","US"),("Miami","US"),("Mexico City","MX"),("Bogotá","CO"),("Lima","PE"),("São Paulo","BR"),("Rio de Janeiro","BR"),("Buenos Aires","AR"),("London","GB"),("Paris","FR"),("Madrid","ES"),("Berlin","DE"),("Athens","GR"),("Istanbul","TR"),("Moscow","RU"),("Cairo","EG"),("Lagos","NG"),("Nairobi","KE"),("Johannesburg","ZA"),("Riyadh","SA"),("Dubai","AE"),("Karachi","PK"),("Lahore","PK"),("Delhi","IN"),("Ahmedabad","IN"),("Mumbai","IN"),("Chennai","IN"),("Dhaka","BD"),("Bangkok","TH"),("Jakarta","ID"),("Singapore","SG"),("Manila","PH"),("Ho Chi Minh City","VN"),("Hong Kong","HK"),("Beijing","CN"),("Shanghai","CN"),("Tokyo","JP"),("Seoul","KR"),("Sydney","AU"),("Melbourne","AU")]
# Containing 1-deg CERES cell sits ~1180 m below Bogota (LW would exceed sigma*T^4 58% of hours); use the adjacent
# cell whose precipitable water (23.3 mm) matches the MERRA-2 cell used (23.4 mm).
SYN_OVERRIDE = {"Bogotá": (5.5, -73.5)}
C = np.load(CACHE + "/clim.npz"); lsm = C["lsm"]
lf, lfs = regrid(lsm, "merra", "era"), regrid(lsm, "syn", "era")
ze = 287.05 * (C["T2M_mean"][12] + 273.15) / 9.80665 * np.log(C["SLP_mean"][12] / C["PS_mean"][12])  # hypsometric cell elevation, m
zs = regrid(ze, "syn", "merra"); my, _, mx, _ = GRID["merra"]; sy, _, sx, _ = GRID["syn"]

def dem(la, lo, Z=10):
    """Median elevation in a ~3 km box around the point (Terrain Tiles, terrarium PNG)."""
    n = 2 ** Z; x = (lo + 180) / 360 * n; y = (1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * n
    im = np.asarray(Image.open(io.BytesIO(get(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{int(x)}/{int(y)}.png"))).convert("RGB")).astype(float)
    e = im[..., 0] * 256 + im[..., 1] + im[..., 2] / 256 - 32768; i, j = int(y % 1 * 256), int(x % 1 * 256)
    return float(np.median(e[max(0, i - 10):i + 11, max(0, j - 10):j + 11]))

db = list(geonamescache.GeonamesCache().get_cities().values()); cs = []
for n, cc in WANT:
    x = sorted((x for x in db if x["countrycode"] == cc and (x["name"] == n or n in x["alternatenames"])), key=lambda x: (x["name"] != n, -x["population"]))[0]
    la, lo = x["latitude"], x["longitude"]; c = dict(name=n, country=cc, geonameid=x["geonameid"], lat=la, lon=lo, tz=x["timezone"], population=x["population"], elev=dem(la, lo))
    j, i = int(round((la + 90) / .5)), int(round((lo + 180) / .625)); near = None; cand = []
    for a in range(j - 1, j + 2):
        for b in range(i - 1, i + 2):
            b %= 576; d = float(km(la, lo, my[a], mx[b])); dz = float(ze[a, b] - c["elev"])
            cand.append((d + .1 * abs(dz) + 50 * (1 - lf[a, b]), d, dz, a, b))
    q = min([q for q in cand if lf[q[3], q[4]] >= .3] or cand); nn = min(cand, key=lambda q: q[1])
    c["met"] = dict(j=q[3], i=q[4], lat=float(my[q[3]]), lon=float(mx[q[4]]), dist_km=round(q[1]), cell_minus_city_elev_m=round(q[2]), land_fraction=round(float(lf[q[3], q[4]]), 2), nearest_cell=q[3:] == nn[3:])
    j, i = int(np.floor(la + 90)), int(np.floor(lo + 180)); own = n not in SYN_OVERRIDE
    if not own: j, i = int(SYN_OVERRIDE[n][0] + 89.5), int(SYN_OVERRIDE[n][1] + 179.5)
    c["rad"] = dict(j=j, i=i, lat=float(sy[j]), lon=float(sx[i]), dist_km=round(float(km(la, lo, sy[j], sx[i]))), cell_minus_city_elev_m=round(float(zs[j, i] - c["elev"])), land_fraction=round(float(lfs[j, i]), 2), containing_cell=own)
    cs.append(c)

def series(z, v, t0, j, i):
    ct, cy, cx = z.info(v)["chunks"]; k0 = t0 // ct
    x = np.concatenate([z.chunk(v, (k, j // cy, i // cx))[:, j % cy, i % cx] for k in range(k0, (t0 + N - 1) // ct + 1)])
    return x[t0 - k0 * ct:][:N].copy()
zm, zr = Zarr(HOUR_M), Zarr(HOUR_S); off = lambda y: int((D.datetime(YEAR, 1, 1) - D.datetime(y, 12, 31)).total_seconds() // 3600)
assert "1980-12-31" in zm.m["time/.zattrs"]["units"] and "2000-12-31" in zr.m["time/.zattrs"]["units"]
jobs = [(z, v, t, k, c[g]) for k, c in enumerate(cs) for z, g, t, V in ((zm, "met", off(1980), ["T2M", "T2MDEW", "WS10M", "TQV", "PS"]), (zr, "rad", off(2000), ["ALLSKY_SFC_SW_DWN", "ALLSKY_SFC_LW_DWN", "CLOUD_AMT", "PW"])) for v in V]
R = {q[1]: np.full((len(cs), N), np.nan, "f4") for q in jobs}
def f(q): R[q[1]][q[3]] = series(q[0], q[1], q[2], q[4]["j"], q[4]["i"])
with ThreadPoolExecutor(12) as ex: list(ex.map(f, jobs))
np.savez(CACHE + "/cities.npz", **R); json.dump(cs, open(CACHE + "/cities.json", "w"), ensure_ascii=False)
print(round(nbytes[0] / 1e6), "MB; missing chunks", len(missing), "NaN", {v: int(np.isnan(a).sum()) for v, a in R.items()})
