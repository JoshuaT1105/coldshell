"""Predicted against published measurements. Nothing here is fitted per sample; every assumption is written into the output.
Two-phase ("textbook") means air = 0: pigment and binder only."""
from common import *
from scipy.optimize import minimize_scalar

D = json.load(open(os.path.join(ROOT, "data/literature/validation_targets.json")))["targets"]; T = {t["id"]: t for t in D}
MD = model(); LAM = np.r_[MD["solar_um"], MD["thermal_um"]]; out = {}
AIR = .438      # measured on another 60 % BaSO4-acrylic coating of the same laboratory (Alhammadi et al. 2026, coating 6)
PAINT = {"li2020_caco3_acrylic": [("calcite", .6, .675, 1.25)],      # rods 517 x 1744 nm -> sphere of equal volume/surface: 6V/S = 676 nm; spread from the reported standard deviations
         "li2021_baso4_acrylic": [("barite", .6, .513, 1.375)]}      # 398 +/- 130 nm by number, lognormal -> volume median 513 nm, geometric std 1.375


def R(fl, t, a, sub=0.0, **k): return probe(["film " + recipe(fl, t, a, sub, **k)])[0]


# ---------- eight reflectance points
pts = []
for pid, fl in PAINT.items():
    for q in T[pid]["reflectance_vs_thickness"]:
        sub = .1 if "PET" in q["substrate"] else 0.0; t = q["thickness_um"]
        corner = {(o, a): R(fl, t, a, sub, order=o)["r_paper"] for o in (0, .5, 1) for a in (AIR - .05, AIR, AIR + .05)}
        mid = corner[.5, AIR]; pts.append(dict(paint=pid, thickness_um=t, substrate=sub, measured=q["solar_reflectance"], measured_uncertainty=.005, predicted=mid, low=min(corner.values()), high=max(corner.values()),
            by_order={"0": corner[0, AIR], "1": corner[1, AIR]}, by_air={"0.388": corner[.5, AIR - .05], "0.488": corner[.5, AIR + .05]},
            two_phase=R(fl, t, 0, sub, order=.5)["r_paper"], two_phase_independent=R(fl, t, 0, sub, order=0)["r_paper"]))
m = np.array([p["measured"] for p in pts]); e = lambda k: rms([p[k] - p["measured"] for p in pts])
summ = dict(rms_model=e("predicted"), max_model=max(abs(p["predicted"] - p["measured"]) for p in pts), mean_bias=np.mean([p["predicted"] - p["measured"] for p in pts]), rms_two_phase=e("two_phase"), rms_two_phase_independent=e("two_phase_independent"),
            rms_order_0=rms([p["by_order"]["0"] - p["measured"] for p in pts]), rms_order_1=rms([p["by_order"]["1"] - p["measured"] for p in pts]), rms_if_you_just_guess_the_average=float(m.std()), inside_range=int(sum(p["low"] <= p["measured"] <= p["high"] for p in pts)),
            by_paint={k: rms([p["predicted"] - p["measured"] for p in pts if p["paint"] == k]) for k in PAINT})


# How much did choosing order = 0.5 after the fact help? Fit it on one paper, predict the other.
def err(o, only): return rms([R(PAINT[p["paint"]], p["thickness_um"], AIR, p["substrate"], order=o)["r_paper"] - p["measured"] for p in pts if p["paint"] in only])
fit = lambda only: float(minimize_scalar(lambda o: err(o, only), bounds=(0, 1), method="bounded", options=dict(xatol=.01)).x)
a, b = PAINT; fa, fb, fall = fit([a]), fit([b]), fit([a, b])
summ["order_cross_check"] = dict(best_order_caco3_only=fa, rms_on_baso4_with_it=err(fa, [b]), best_order_baso4_only=fb, rms_on_caco3_with_it=err(fb, [a]), best_order_all_eight=fall, rms_all_eight_at_best=err(fall, [a, b]))
out["reflectance"] = dict(points=pts, summary=summ, assumptions=dict(air_voids=AIR, order=.5, impurity=0, PET_support_reflectance=.1, note="Porosity was not measured on these samples. It is the value measured on a different, similar coating. The order value 0.5 was picked as the midpoint after seeing that 0 and 1 bracket most of the data, so this is a consistency test, not a blind prediction."))
print(json.dumps(summ, indent=1, default=float)); [print(p["paint"][:6], p["thickness_um"], p["measured"], *(round(p[k], 4) for k in ("predicted", "low", "high", "two_phase", "two_phase_independent"))) for p in pts]

# ---------- six coatings with measured porosity: scattering strength itself. Not used when the model settings were chosen, except the porosity of coating 6
dg = json.load(open(os.path.join(OUT, "alhammadi2026_digitised.json"))); wl = np.array(dg["wavelength_um"]); six = []
PAPER = dict(two_phase=[.435, .437, .655, .813, .861, .800], three_phase=[.494, .452, .479, .315, .292, .241])      # their Table 2
for c in T["alhammadi2026_six_coatings"]["coatings"]:
    name = f"{c['pigment']} {round(c['solid_pigment'] * 100)}%"; fl = [("rutile", c["solid_pigment"], .3, 1.4)] if c["pigment"] == "TiO2" else [("barite", c["solid_pigment"], .513, 1.375)]
    want = np.array(dg["coatings"][name]["musp_per_um"], float); wr = np.array(dg["coatings"][name]["reflectance"], float); row = dict(name=name, thickness_um=c["thickness_um"], air=c["dry_air"], measured_musp=want, measured_R=wr)
    for lab, o, air in (("model", .5, c["dry_air"]), ("order0", 0, c["dry_air"]), ("order1", 1, c["dry_air"]), ("two_phase", 0, 0.0)):
        f = R(fl, c["thickness_um"], air, .04, order=o); ms = np.array(f["mus"]) * (1 - np.array(f["g"])); p = np.interp(wl, LAM[:145], ms[:145]); r = np.interp(wl, LAM[:145], f["r"][:145]); q = np.log10(p / want)
        row[lab] = dict(musp=p, mean_abs_log10=np.nanmean(abs(q)), typical_ratio=10 ** np.nanmean(q), mean_dR=np.nanmean(r - wr), R=r)
    row["paper_two_phase"], row["paper_three_phase"] = PAPER["two_phase"][c["n"] - 1], PAPER["three_phase"][c["n"] - 1]; six.append(row)
    print(name, {k: (round(row[k]["mean_abs_log10"], 3), "x%.2f" % row[k]["typical_ratio"], "dR %.3f" % row[k]["mean_dR"]) for k in ("model", "order0", "order1", "two_phase")}, "paper", row["paper_two_phase"], row["paper_three_phase"])
av = lambda k: float(np.mean([r[k]["mean_abs_log10"] for r in six])); g = lambda k, p: float(10 ** np.mean([np.log10(r[k]["typical_ratio"]) for r in six if p in r["name"]]))
out["scattering"] = dict(wavelength_um=wl, coatings=six, mean_abs_log10=dict(model=av("model"), two_phase=av("two_phase"), paper_three_phase=float(np.mean(PAPER["three_phase"])), paper_two_phase=float(np.mean(PAPER["two_phase"]))),
    typical_ratio=dict(baso4_model=g("model", "BaSO4"), tio2_model=g("model", "TiO2"), baso4_two_phase=g("two_phase", "BaSO4"), tio2_two_phase=g("two_phase", "TiO2")), assumptions="Nominal grain sizes 0.4 um (BaSO4; spread as measured by Li 2021 for the same nominal size) and 0.3 um (TiO2; spread assumed, geometric std 1.4). Glass slide taken as 4 % reflecting. Curves digitised from Figures 4 and 6.")
print(out["scattering"]["mean_abs_log10"], out["scattering"]["typical_ratio"])

# ---------- other targets
o = {}
for pid, w in (("li2020_caco3_acrylic", .94), ("li2021_baso4_acrylic", .95)): o["window_" + pid] = dict(measured=w, uncertainty=.02, predicted=R(PAINT[pid], 400, AIR)["window"])
B = [("barite", 1.0, .513, 1.375)]; o["baso4_film_no_binder_150um"] = dict(measured=.976, predicted={str(a): R(B, 150, a, .3)["r_paper"] for a in (.4, .5, .6)}, window_measured=.96, window_predicted=R(B, 150, .5, .3)["window"], assumed="packing not reported; 40 to 60 % air tried; silicon wafer reflects about 30 %")
o["commercial_white_400um"] = dict(measured=.872, predicted={f"{s:.0%} rutile, {a:.0%} air": R([("rutile", s, .25, 1.4)], 400, a, 0.0)["r_paper"] for s in (.1, .2) for a in (0, .27)}, note="formula unknown, so this only shows that a generic TiO2 paint lands in the right region")
sh = lambda k: R([("calcite", .6, .7, 1.6)], 1000, .4362, 0.0, impurity=k)["r_paper"]
ks = np.geomspace(1e-8, 1e-3, 26); rs = np.array([sh(k) for k in ks]); o["oyster_shell_1000um"] = dict(measured=.77, predicted_clean=sh(1e-7), impurity_needed=float(np.exp(np.interp(-.77, -rs, np.log(ks)))), note="Grain size, air content and impurities of that film are not known to us. The model with clean calcite is far too bright; the measured value needs this much extra absorption.")
o["powder_raw_vs_pure"] = dict(measured_raw=.848, measured_pure=.926)
# FOS, another group's published program: two-phase, no crowding. Their optical constants are read from their repository when it is present; nothing of theirs is stored here.
fos = os.environ.get("FOS_EXAMPLE")
f = R([("barite", .6, .4, 1.28)], 200, 0, 0, order=0); o["fos_two_phase_200um"] = dict(fos=.8442, coldshell_two_phase_our_constants=f["r_paper"], note="FOS multiplies scattering by 1 + 1.5 f - 0.75 f^2 = 1.63 at f = 0.6 (an empirical correction). Coldshell does not.")
if fos:
    rd = lambda n: np.array([[float(x) for x in l.split()[:3]] for l in open(os.path.join(fos, n)) if len(l.split()) >= 3 and l.split()[0][0].isdigit()])
    ref = np.array([[float(x) for x in l.split()[:8]] for l in open(os.path.join(fos, "out11.txt")) if len(l.split()) >= 8 and l.split()[0][0].isdigit()]); Bn, Ac = rd("BaSO4.txt"), rd("Acr.txt"); q = []; z = np.linspace(-3, 3, 101); d = .4 + .1 * z; w = np.exp(-z * z / 2); w /= w.sum(); rr = []
    for lam, r_, a_, t_, n_, ma, ms, g_ in ref:      # normal spread by volume, as FOS reads its input
        nb, ns = np.interp(lam, Ac[:, 0], Ac[:, 1]), np.interp(lam, Bn[:, 0], Bn[:, 1]); Q = np.array(probe([f"mie {float(np.pi * x * nb / lam)!r} {float(ns / nb)!r} 0" for x in d]))
        q.append((lam, 1.63 * .6 * 1.5 * np.sum(w * Q[:, 1] * (1 - Q[:, 2]) / d), ms * (1 - g_))); rr.append(probe([f"slab {g_} {ms} {ma} {n_} 200 0"])[0][0])
    q = np.array(q); k = (q[:, 0] >= .3) & (q[:, 0] <= 2.4); am = np.genfromtxt(os.path.join(ROOT, "data/sky/am15_astm_g173.csv"), delimiter=",", skip_header=1); ws = np.interp(ref[:, 0], am[:, 0] / 1000, am[:, 1])
    o["fos_two_phase_200um"].update(reduced_scattering_ratio=dict(mean=float(np.mean(q[k, 1] / q[k, 2])), max_deviation=float(np.max(np.abs(q[k, 1] / q[k, 2] - 1)))), solar_R_from_their_coefficients_with_our_solver=float(np.sum(ws * rr) / ws.sum()), solar_R_from_their_photons=float(np.sum(ws * ref[:, 1]) / ws.sum()), spectral_R_rms=rms(np.array(rr) - ref[:, 1]))
out["other"] = o; print(json.dumps(o, indent=1, default=float)); save("papers", out)
