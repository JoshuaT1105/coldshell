"""Outdoor tests by other groups, predicted from their reported optical values and reanalysis weather for the real place and hours.
No constant was adjusted after seeing the results. Two edits were made after the first run, both to match the papers' text:
the BaSO4 film night was moved from 15-16 to 14-15 March 2018 (it fitted either way), and results reported as "at least" count as consistent when the range reaches them. Ranges, fixed beforehand:
  convection h = 3 to 10 W/m2K (all set-ups had a polyethylene wind cover over a foam box; none reported h), middle 6
  sky flux     = LOWTRAN table, or the satellite-based CERES flux for that hour, whichever is used is named; plus the table's known 0 to +20 W/m2 doubt
  optics       = grey surface with the reported solar reflectance and window emissivity."""
from common import *

WX = json.load(open(os.path.join(OUT, "field_weather.json")))["sites"]; HS = (3, 6, 10); wind = lambda h: (h - 2.8) / (3 * .2 ** .2)      # inverse of the core's wind law
TESTS = [  # key, label, site, reported R, reported emissivity, [(quantity, measured, hours from first local midnight, note)]
    ("baso4_wl", "BaSO4 film, West Lafayette, March 2018", "west_lafayette_baso4", .976, .96, [
        ("drop", 4.5, [37, 38], "at peak sun, clear 15 March"), ("drop", 10.5, list(range(21, 31)), "night of 14 to 15 March")], 907),
    ("caco3_wl", "CaCO3 paint, West Lafayette, March 2018", "west_lafayette_caco3", .955, .94, [
        ("drop", 1.7, [37, 38], "at peak sun, clear 22 March"), ("drop", 10.0, list(range(22, 31)), "night of 21 to 22 March")], 963),
    ("egg_tx", "Eggshell film, Richardson, July 2023", "richardson_eggshell", .96, .95, [
        ("drop", 4.1, [36, 37], "mean of 12:00 to 14:00 on 18 July"), ("drop", 11.0, list(range(22, 30)), "night of 17 to 18 July"),
        ("power", 66.3, [35, 36, 37, 38], "midday heater test; date not stated, same days assumed"), ("power", 117.4, list(range(22, 30)), "night heater test; date not stated, same days assumed")], 983.7),
    ("baso4_reno", "BaSO4 film, Reno, 28 July 2018", "reno_baso4", .976, .96, [("power", 117, list(range(0, 24)), "24 h average")], None),
    ("caco3_reno", "CaCO3 paint, Reno, 1 to 2 August 2018", "reno_caco3", .955, .94, [("power", 37, [10, 11, 12, 13, 34, 35, 36, 37], "10:00 to 14:00"), ("power", 56, list(range(21, 29)), "nights")], None),
    ("baso4_winter", "BaSO4 paint, West Lafayette, February 2019", "west_lafayette_baso4_paint", .981, .95, [("power", 80, list(range(18, 31)), "clear night of 8 to 9 February")], None)]
AT_LEAST = {("caco3_wl", 1.7), ("baso4_winter", 80)}      # the papers say "at least 1.7 C" and "over 80 W/m2"
rows = []
for key, label, site, R, E, qs, peak in TESTS:
    s = WX[site]; g = lambda v, t: s[v][t]
    # daylight-time index t covers t:00 to t+1:00 in both products (hourly means)
    for what, measured, hours, note in qs:
        res = {}
        for src in ("table", "table+20", "satellite"):
            for h in HS if what == "drop" else (6,):
                cmds = [f"plain {1 - R} {E}"]
                for t in hours:
                    T = g("T2M", t) + 273.15; lw = "nan"
                    if src == "satellite": lw = repr(g("ALLSKY_SFC_LW_DWN", t))
                    cmds.append(f"heat {T} {g('ALLSKY_SFC_SW_DWN', t)} {max(2, g('TQV', t))} {wind(h)} {lw} 0 0")
                v = np.array(probe(cmds)[1:], float); air = np.array([g("T2M", t) + 273.15 for t in hours])
                if src == "table+20":      # extra downwelling flux, absorbed with emissivity E
                    lwb = np.array(probe(["plain 0 1"] + cmds[1:])[1:])[:, 3] + 20; cmds = [cmds[0]] + [" ".join(c.split()[:5] + [repr(float(l))] + c.split()[6:]) for c, l in zip(cmds[1:], lwb)]; v = np.array(probe(cmds)[1:], float)
                res[src, h] = float(np.mean(air - v[:, 0]) if what == "drop" else np.mean(v[:, 1]))
        lo, hi, mid = min(res.values()), max(res.values()), res["table", 6]; al = (key, measured) in AT_LEAST; ok = hi >= measured if al else lo - .05 <= measured <= hi + .05
        black = np.array(probe(["plain 0 1"] + [f"heat {g('T2M', t) + 273.15} 0 {max(2, g('TQV', t))} 0 nan 0 0" for t in hours])[1:], float)[:, 1].mean() if what == "power" else None
        met = {v: float(np.mean([g(v, t) for t in hours])) for v in ("T2M", "RH2M", "TQV", "ALLSKY_SFC_SW_DWN", "ALLSKY_SFC_LW_DWN", "CLOUD_AMT", "WS10M")}
        rows.append(dict(test=key, label=label, quantity=what, unit="K below air" if what == "drop" else "W/m2", when=note, measured=measured, at_least=al, black_surface_no_sun=black, predicted=mid, low=lo, high=hi, consistent=bool(ok), all={f"{a}, h={b}": x for (a, b), x in res.items()}, R=R, emissivity=E, weather=met, reported_peak_sun=peak))
        print(f"{label:45s} {what:5s} {note[:34]:34s} measured {measured:6.1f}  predicted {mid:6.1f} [{lo:6.1f} .. {hi:6.1f}] {'in' if ok else 'OUT'} black {black or 0:.0f}  T {met['T2M']:.1f} PW {met['TQV']:.0f} sun {met['ALLSKY_SFC_SW_DWN']:.0f} LW {met['ALLSKY_SFC_LW_DWN']:.0f} cloud {met['CLOUD_AMT']:.0f}%")
for q in ("drop", "power"):
    r = [x for x in rows if x["quantity"] == q]; print(q, "consistent", sum(x["consistent"] for x in r), "of", len(r), "bias", np.mean([x["predicted"] - x["measured"] for x in r]), "rms", rms([x["predicted"] - x["measured"] for x in r]))
save("field", dict(tests=rows, ranges=__doc__))
