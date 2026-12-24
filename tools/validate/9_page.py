"""Collects the results the web page shows into app/public/data/validation.json. Copies numbers and averages them.
The one new calculation is shell_case(): how the default roof would do if its shell were as dark as published shell coatings."""
from common import *

L = lambda n: json.load(open(os.path.join(OUT, n + ".json")))
P, F, SE, MI, TR, ST, FI, HE = map(L, ("papers", "field", "sensitivity", "mie", "transfer", "structure", "film", "heat")); r4 = lambda v: round(v, 5)
s = P["reflectance"]["summary"]; sc = P["scattering"]; o = P["other"]
LIT = {q["id"]: q for q in json.load(open(os.path.join(ROOT, "data/literature/validation_targets.json")))["targets"]}


def shell_case(target):
    """Default recipe (as in 8_sensitivity.py) with the residue raised until it reflects `target`, at the page's summer noon."""
    run = lambda k: probe(["film " + recipe([("calcite", .6, .7, 1.6)], 400, .4362, .2, k), "heat 303.15 1000 20 2 nan 0 0"])
    lo, hi = np.log(1e-7), np.log(1e-3)
    for _ in range(30): mid = (lo + hi) / 2; lo, hi = (mid, hi) if run(np.exp(mid))[0]["r_paper"] > target else (lo, mid)
    f, h = run(np.exp(lo)); return dict(residue=float(f"{np.exp(lo):.2g}"), dT=r4(h[0] - 303.15))


shell = [dict(id=i, measured=LIT[t]["reflectance_vs_thickness"][0]["solar_reflectance"], opened=LIT[t]["reflectance_vs_thickness"][0]["how_seen"] != "search_snippet") for i, t in (("wu", "wu2023_eggshell_tpx"), ("song", "song2025_starch_eggshell"), ("oyster", "oyster2025_pu"))]
for q in shell: q.update(shell_case(q["measured"]))
own = LIT["li2020_caco3_acrylic"]["authors_model"]
page = {
    "created_by": "tools/validate/9_page.py from data/validation/*.json; method and caveats in docs/VALIDATION.md",
    "reflectance": [dict(paint="calcite" if "caco3" in p["paint"] else "barite", thickness=p["thickness_um"], substrate=p["substrate"], measured=p["measured"], predicted=r4(p["predicted"]), low=r4(p["low"]), high=r4(p["high"]), textbook=r4(p["two_phase_independent"])) for p in P["reflectance"]["points"]],
    "summary": {k: r4(s[k]) for k in ("rms_model", "max_model", "rms_two_phase_independent", "rms_order_0", "rms_order_1", "rms_if_you_just_guess_the_average")} | {"inside_range": s["inside_range"], "best_order_caco3": round(s["order_cross_check"]["best_order_caco3_only"], 2), "best_order_baso4": round(s["order_cross_check"]["best_order_baso4_only"], 2), "rms_cross": [r4(s["order_cross_check"]["rms_on_baso4_with_it"]), r4(s["order_cross_check"]["rms_on_caco3_with_it"])]},
    "scattering": {"coatings": [dict(name=c["name"], air=c["air"], thickness=c["thickness_um"], model=round(c["model"]["typical_ratio"], 3), textbook=round(c["two_phase"]["typical_ratio"], 3), dR=round(c["model"]["mean_dR"], 3)) for c in sc["coatings"]],
                   "typical_factor": {k: round(10 ** v, 2) for k, v in sc["mean_abs_log10"].items()}, "baso4_model": round(sc["typical_ratio"]["baso4_model"], 2), "tio2_model": round(sc["typical_ratio"]["tio2_model"], 2)},
    "field": [dict(label=t["label"], quantity=t["quantity"], when=t["when"], measured=t["measured"], atLeast=t["at_least"], predicted=round(t["predicted"], 1), low=round(t["low"], 1), high=round(t["high"], 1), consistent=t["consistent"], day=t["weather"]["ALLSKY_SFC_SW_DWN"] > 400, black=None if t["black_surface_no_sun"] is None else round(t["black_surface_no_sun"])) for t in F["tests"]],
    "shell": shell,
    "published": dict(li2020=dict(model=own["with_size_distribution"], measured=next(p["measured"] for p in P["reflectance"]["points"] if "caco3" in p["paint"] and p["thickness_um"] == own["thickness_um"])), fos=dict(model=o["fos_two_phase_200um"]["fos"], measured=next(p["measured"] for p in P["reflectance"]["points"] if "baso4" in p["paint"] and p["thickness_um"] == 200))),
    "sensitivity": dict(base={k: r4(v) for k, v in SE["base"].items()}, rows=[dict(input=q["input"], group=q["group"], low=q["low"].replace("um", "µm").replace("W/m2", "W/m²"), high=q["high"].replace("um", "µm").replace("W/m2", "W/m²"), dT=[round(q["at_low"]["dT"], 2), round(q["at_high"]["dT"], 2)], power=[round(q["at_low"]["power"], 1), round(q["at_high"]["power"], 1)]) for q in SE["rows"]]),
    "code": dict(mie_cases=MI["grid"]["cases"], mie_small=MI["by_size_parameter"][0]["max"], mie_large=MI["by_size_parameter"][3]["max"], hulst=TR["van_de_hulst_table_35"], half_space=TR["chandrasekhar_half_space"]["max_abs_error"], mc_cases=TR["random_slabs_vs_python_monte_carlo"]["cases"], mc_rms=TR["random_slabs_vs_python_monte_carlo"]["rms_error"], energy=TR["energy_conservation_400_random_slabs_max_error"],
                 baxter=ST["closed_form_vs_baxter_max_relative"], spheres=ST["hard_sphere_simulation"], film_cases=FI["cases"], film_rms=FI["rms_error"], film_max=FI["max_abs_error"], crash=FI["crash_test"]["recipes"], crash_failures=FI["crash_test"]["failures"], fos=o["fos_two_phase_200um"], sky_cases=HE["sky_flux_vs_direct_lowtran"]["cases"], sky_rms=HE["sky_flux_vs_direct_lowtran"]["rms"], sky_max=HE["sky_flux_vs_direct_lowtran"]["max"], heat_cases=HE["heat_balance_vs_python"]["cases"], heat_dT=HE["heat_balance_vs_python"]["max_dT_K"], heat_dP=HE["heat_balance_vs_python"]["max_dP_W"]),
    "window": [dict(paint=k, measured=o["window_" + i]["measured"], predicted=round(o["window_" + i]["predicted"], 3)) for k, i in (("CaCO3 paint", "li2020_caco3_acrylic"), ("BaSO4 paint", "li2021_baso4_acrylic"))],
    "oyster": dict(measured=.77, predicted=r4(o["oyster_shell_1000um"]["predicted_clean"])),
}
with open(os.path.join(ROOT, "app/public/data/validation.json"), "w") as f: json.dump(page, f, ensure_ascii=False, separators=(",", ":"))
print(os.path.getsize(os.path.join(ROOT, "app/public/data/validation.json")), "bytes"); print(json.dumps(page["scattering"]), json.dumps(page["summary"]))
