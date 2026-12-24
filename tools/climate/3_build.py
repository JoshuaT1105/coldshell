"""Quantise to compact binaries + JSON headers in data/climate."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import datetime as D, gzip, glob
from zoneinfo import ZoneInfo
C = np.load(CACHE + "/clim.npz"); lsm = C["lsm"]
SRC = {"power": {"name": "NASA POWER v10.0.0 (Analysis Ready Data, s3://nasa-power)", "license": "CC BY 4.0 (LICENSE.txt and CITATION.cff in the bucket)",
  "meteorology": "MERRA-2 (NASA GMAO) 0.5 x 0.625 deg: T2M, T2MDEW, WS10M, TQV, PS", "radiation": "CERES SYN1deg (NASA LaRC) 1 x 1 deg: ALLSKY_SFC_SW_DWN, ALLSKY_SFC_LW_DWN, CLOUD_AMT",
  "attribution": "Data: NASA Prediction Of Worldwide Energy Resources (POWER) Project, NASA Langley Research Center, funded through the NASA Applied Sciences Program within the Earth Science Division of the Science Mission Directorate. https://power.larc.nasa.gov/"},
 "era5_land_sea_mask": {"name": "ERA5 land-sea mask 0.25 deg via ARCO-ERA5 (gs://gcp-public-data-arco-era5), regridded",
  "attribution": "The results contain modified Copernicus Climate Change Service information 2025. Neither the European Commission nor ECMWF is responsible for any use that may be made of the Copernicus information or data it contains."}}
NOTE = "value = offset + scale * stored. Little-endian. Reanalysis/satellite-model grid-cell averages, not station measurements; no urban heat island."

def pack(x, q):
    dt, off, sc = q; lo, hi = np.iinfo(dt).min, np.iinfo(dt).max; r = np.rint((np.asarray(x, "f8") - off) / sc)
    assert np.isfinite(r).all() and r.min() >= lo and r.max() <= hi, (q, r.min(), r.max()); return r.astype(np.dtype(dt).newbyteorder("<")).tobytes()

def write(path, fields, head):
    """fields: (name, units, array, (dtype,offset,scale), dims, description); concatenated planar arrays, int16 first."""
    buf = b""; vs = {}
    for n, u, a, q, dims, desc in sorted(fields, key=lambda f: -np.dtype(f[3][0]).itemsize):
        vs[n] = dict(units=u, dtype=q[0], offset=q[1], scale=q[2], byte_offset=len(buf), shape=list(a.shape), dims=dims, description=desc); buf += pack(a, q)
    if path: open(OUT + "/" + path, "wb").write(buf); head.update(file=path, bytes=len(buf), variables=vs)
    return buf, vs

T, SW = ("int16", 0, .01), ("int16", 0, .1)
Q = dict(t2m=T, td2m=("uint8", -80, .5), ws10=("uint8", 0, .1), tcwv=("uint8", 0, .3), sw=SW, lw=("uint8", 50, 2), cloud=("uint8", 0, .5))
DESC = dict(t2m=("T2M", "degC", "2 m air temperature"), td2m=("T2MDEW", "degC", "2 m dew/frost point"), ws10=("WS10M", "m/s", "10 m wind speed (mean of speed, not of vector)"),
            tcwv=("TQV", "mm", "total column water vapour (kg m-2 = mm)"), sw=("ALLSKY_SFC_SW_DWN", "W/m2", "all-sky surface downwelling shortwave, horizontal"),
            lw=("ALLSKY_SFC_LW_DWN", "W/m2", "all-sky surface downwelling longwave"), cloud=("CLOUD_AMT", "%", "total cloud amount"))
g = lambda n: "merra" if n in ("t2m", "td2m", "ws10", "tcwv") else "syn"
frac = regrid(lsm, "out", "era"); lfg = {k: regrid(lsm, k, "era") for k in ("merra", "syn")}; ylat, _, xlon, _ = GRID["out"]
os.makedirs(OUT + "/cities", exist_ok=True)
grid = dict(nlat=72, nlon=144, dlat=2.5, dlon=2.5, lat0=-88.75, lon0=-178.75, order="cell k = ilat*144 + ilon; lat = lat0 + ilat*2.5 (south to north), lon = lon0 + ilon*2.5 (west to east); centres")
period = "2001-01-01 to 2020-12-31 mean (as published by NASA POWER; full 20-year climatology, no subsampling)"

# --- A1: land cells, 12 months x 8 three-hour bins
sel = np.argwhere((frac >= .10) & (ylat[:, None] > -60)); land = lambda a: np.moveaxis(a[..., sel[:, 0], sel[:, 1]], -1, 0); F = []
for n, (v, u, d) in DESC.items():
    if n == "tcwv": a = land(regrid(C[v + "_mean"][:12], "out", "merra", lfg["merra"])); dims = ["cell", "month"]; d += "; monthly mean only (source publishes no hourly climatology of TQV)"
    else: h = C[v]; h = h.reshape(8, 3, *h.shape[1:]).mean(1); a = land(np.swapaxes(regrid(h, "out", g(n), lfg[g(n)]), 0, 1)); dims = ["cell", "month", "bin"]
    F.append((n, u, a, Q[n], dims, d)); globals()["A_" + n] = a
F.append(("ps", "hPa", land(regrid(C["PS_mean"][12], "out", "merra", lfg["merra"])), ("int16", 0, .1), ["cell"], "annual-mean surface pressure (indicates cell altitude)"))
F.append(("cell_index", "", sel[:, 0] * 144 + sel[:, 1], ("int16", 0, 1), ["cell"], "k = ilat*144 + ilon in the 72x144 grid"))
F.append(("land_fraction", "%", land(frac * 100), ("uint8", 0, .5), ["cell"], "land fraction (ERA5 land-sea mask)"))
H = dict(title="Land climatology, month x 3-hour UTC bin, 2.5 deg", period=period, ncell=len(sel), nmonth=12, nbin=8, grid=grid,
         time_bins="bin b = mean of UTC hours 3b, 3b+1, 3b+2, i.e. interval [3b:00, 3b+3:00) UTC, centre 3b+1.5 h; local solar time = UTC + lon/15",
         layout="flat planar arrays, C order (last dim fastest): index = (cell*12 + month)*8 + bin", note=NOTE,
         regridding="area-weighted mean over LAND part of each 2.5 deg cell (weights = overlap area x ERA5 land fraction); cells with land fraction >= 10% and lat > -60 (Antarctica excluded)",
         caveat="Long-term mean conditions. Cooling power is non-linear in humidity/cloud, so power at mean conditions is not the mean of hourly power; use hourly city files for energy totals.", sources=SRC)
b1, _ = write("land_clim.bin", F, H); json.dump(H, open(OUT + "/land_clim.json", "w"), indent=1)

# --- A2: every cell, monthly means
Q2 = dict(Q, t2m=("uint8", -72, .5), sw=("uint8", 0, 2)); F2 = []
for n, (v, u, d) in DESC.items():
    a = regrid(C[v + "_mean"][:12], "out", g(n)); F2.append((n, u, a, Q2[n], ["month", "ilat", "ilon"], d + "; 24-h monthly mean"))
F2.append(("land_fraction", "%", frac * 100, ("uint8", 0, .5), ["ilat", "ilon"], "land fraction (ERA5 land-sea mask)"))
H2 = dict(title="Global (land+ocean) monthly means, 2.5 deg", period=period, grid=grid, layout="flat planar arrays, C order: index = (month*72 + ilat)*144 + ilon", note=NOTE, regridding="area-weighted mean over the whole cell (land and sea)", sources=SRC)
b2, _ = write("global_monthly.bin", F2, H2); json.dump(H2, open(OUT + "/global_monthly.json", "w"), indent=1)
H3 = dict(title="Land fraction, 1 deg", grid=dict(nlat=180, nlon=360, lat0=-89.5, lon0=-179.5, dlat=1, dlon=1), note=NOTE, sources={"era5_land_sea_mask": SRC["era5_land_sea_mask"]})
write("landmask_1deg.bin", [("land_fraction", "%", lfg["syn"] * 100, ("uint8", 0, .5), ["ilat", "ilon"], "land fraction")], H3); json.dump(H3, open(OUT + "/landmask_1deg.json", "w"), indent=1)

# --- B: cities
R = np.load(CACHE + "/cities.npz"); cs = json.load(open(CACHE + "/cities.json")); QC = dict(t2m=T, sw=SW, lw=SW, td2m=("uint8", -32, .25), ws10=("uint8", 0, .1), tcwv=("uint8", 0, .4), cloud=("uint8", 0, .5))
sig = 5.670374419e-8; L = []
for p in glob.glob(OUT + "/cities/*.bin"): os.remove(p)
for k, c in enumerate(cs):
    slug = "".join(ch for ch in c["name"].lower().translate(str.maketrans("áãõ ", "aao_")) if ch.isalnum() or ch == "_")
    buf, vs = write(f"cities/{slug}.bin", [(n, DESC[n][1], R[DESC[n][0]][k], QC[n], ["hour"], DESC[n][2]) for n in DESC], {})
    r = {n: R[DESC[n][0]][k] for n in DESC}; of = [D.datetime(2025, m, 1, tzinfo=ZoneInfo(c["tz"])).utcoffset().total_seconds() / 3600 for m in (1, 7)]
    c.update(id=slug, file=f"cities/{slug}.bin", elev_m=round(c.pop("elev")), utc_offset_h={"jan": of[0], "jul": of[1]}, ps_mean_hPa=round(float(R["PS"][k].mean()), 1),
             summary_2025=dict(t2m_mean=round(float(r["t2m"].mean()), 1), t2m_min=round(float(r["t2m"].min()), 1), t2m_max=round(float(r["t2m"].max()), 1), sw_mean=round(float(r["sw"].mean()), 1), lw_mean=round(float(r["lw"].mean()), 1), tcwv_mean=round(float(r["tcwv"].mean()), 1), cloud_mean=round(float(r["cloud"].mean()), 1), ws10_mean=round(float(r["ws10"].mean()), 2)),
             pct_hours_lw_exceeds_blackbody_at_t2m=round(float(100 * (r["lw"] > sig * (r["t2m"] + 273.15) ** 4).mean()), 1)); L.append(c)
HC = dict(title="Hourly city series, 2025", period="2025-01-01T00 to 2025-12-31T23 UTC, 8760 hours, no gaps", nhour=8760, bytes_per_city=len(buf), variables=vs, layout="one file per city; planar arrays, index = hour of year", note=NOTE,
          time="index h = hours since 2025-01-01T00:00Z. Radiation values are means over [h, h+1): take solar position at h+0.5. Local time: use the IANA tz (offsets given for 1 Jan and 1 Jul).",
          cell_choice="met (MERRA-2): among the 3x3 nearest cells with land fraction >= 0.3, minimum of distance_km + 0.1*|elevation difference m| + 50*(1-land fraction). rad (CERES): 1-deg cell containing the city, except Bogota (adjacent cell, see tools/climate/2_fetch_cities.py). No lapse-rate or other correction applied.",
          sources=dict(SRC, city_coordinates={"name": "GeoNames via geonamescache 3.0.2 (PyPI)", "attribution": "GeoNames, http://www.geonames.org/"},
                       city_elevation={"name": "Terrain Tiles (s3://elevation-tiles-prod), median within ~1.5 km", "attribution": "https://github.com/tilezen/joerd/blob/master/docs/attribution.md"}), cities=L)
json.dump(HC, open(OUT + "/cities.json", "w"), indent=1, ensure_ascii=False)
tot = sum(os.path.getsize(OUT + "/" + c["file"]) for c in L); gz = sum(len(gzip.compress(open(OUT + "/" + c["file"], "rb").read())) for c in L)
print("land cells", len(sel), "land_clim", len(b1), "gz", len(gzip.compress(b1)), "| global_monthly", len(b2), "gz", len(gzip.compress(b2)), "| cities", tot, "gz", gz, "n", len(L))
