"""Build data/optics/*.csv, sources.json, coverage.json from data/optics/raw. Run: python3 build.py [RII_DATA_DIR]
If RII_DATA_DIR is given, the YAML pages used are first copied into raw/refractiveindex.info.
Blank cell = no usable value. Nothing is extrapolated or silently set to zero."""
import json, os, sys, shutil
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rii
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../data/optics"); OUT = os.path.normpath(OUT)
RAW = OUT + "/raw/"
SRC = sys.argv[1] if len(sys.argv) > 1 else None
COMMIT = "polyanskiy/refractiveindex.info-database branch main, archive downloaded 2026-12-24 (changelog head 2026-05-24)"
KMIN = 1e-9      # model k below this is an extrapolated band tail, not a measurement -> blank
nan = np.nan
used = {}

def page(p):
    dst = RAW + "refractiveindex.info/" + p.replace("/", "__") + ".yml"
    if SRC: shutil.copy(f"{SRC}/{p}.yml", dst)
    d = rii.load(dst); used[p] = d; return d

def seg(p, lo, hi, what="nk", kmin=KMIN, dl=None, note=""):
    """rows from an RII page in [lo,hi); returns (array, source-dict)"""
    d = page(p)
    if d["nf"]:
        f, r = d["nf"]; assert lo >= r[0] - 1e-9 and hi <= r[1] + 1e-9, (p, r)
        l = np.round(np.geomspace(lo, hi, max(3, int(np.log(hi / lo) / np.log(1.01)) + 1)), 5) if "k" not in what or not d["k"] else d["k"][0]
        l = l[(l >= lo) & (l <= hi)]; n = f(l) if "n" in what else l * nan
        k = np.interp(l, *d["k"]) if d["k"] and "k" in what else l * nan
    else:
        q = d["n"] if ("n" in what and d["n"]) else d["k"]; l = q[0]; m = (l >= lo) & (l <= hi); l = l[m]
        n = d["n"][1][m] if "n" in what and d["n"] else l * nan
        k = d["k"][1][m] if "k" in what and d["k"] else l * nan
    k = np.where(k >= kmin, k, nan)
    s = dict(range_um=[float(l[0]), float(l[-1])], provides=what, origin="refractiveindex.info", page=p,
             reference=" ".join(rii_strip(d["ref"]).split()), sample=" ".join(rii_strip(d["com"]).split()),
             licence="CC0-1.0 (database)", note=note)
    return np.c_[l, n, k], s

def rii_strip(t):
    import re
    return re.sub(r"<[^>]+>", "", t or "")

def ext(a, lo, hi, what, origin, ref, lic, note="", sample=""):
    a = np.array(a, float); a = a[(a[:, 0] >= lo) & (a[:, 0] <= hi)].copy()
    if "n" not in what: a[:, 1] = nan
    if "k" not in what: a[:, 2] = nan
    a[~(a[:, 2] >= KMIN), 2] = nan
    return a, dict(range_um=[float(a[0, 0]), float(a[-1, 0])], provides=what, origin=origin, reference=ref, licence=lic, sample=sample, note=note)

OSC = {"o": (2.6, [(1407.4, 1039.6, 14.8), (712.0, 71.4, 4.0), (297.0, 377.7, 15.7), (222.8, 206.1, 11.0), (104.7, 148.1, 6.00)]),
       "e": (2.3, [(872.0, 250.8, 2.09), (306.7, 368.0, 16.9), (94.3, 200.6, 7.10)])}
def lorentz(l, r):
    e, o = OSC[r]; v = 1e4 / l
    m = np.sqrt(e + sum(W * W / (T * T - v * v - 1j * g * v) for T, W, g in o) + 0j); return np.c_[l, m.real, m.imag]
def posch(r, lo, hi, what, note=""):
    g = [np.geomspace(lo, hi, 500)]
    for T, W, y in OSC[r][1]:              # fine grid across each narrow phonon
        c = 1e4 / T; g.append(1e4 / np.linspace(T - 12 * y, T + 12 * y, 81))
    l = np.unique(np.round(np.concatenate(g), 5))
    return ext(lorentz(l, r), lo, hi, what, "computed here from published oscillator parameters (Table 1, 300 K)",
        "Th. Posch et al., Carbonates in space, arXiv:0706.3963v2 (2007), Lorentz fit to polarized reflectance 5-120 um", "parameters are published facts; paper under arXiv terms",
        note, "calcite single crystal, 300 K, " + ("E perp c" if r == "o" else "E par c"))

M = {}
def add(name, segs, desc, gaps, warn=()):
    a = np.vstack([s[0] for s in segs]); a = a[np.argsort(a[:, 0], kind="stable")]
    # merge duplicate wavelengths (n from one source, k from another)
    o = []
    for r in a:
        if o and abs(o[-1][0] - r[0]) < 1e-7:
            for j in (1, 2):
                if np.isnan(o[-1][j]): o[-1][j] = r[j]
        else: o.append(list(r))
    a = np.array(o); a = a[~(np.isnan(a[:, 1]) & np.isnan(a[:, 2]))]
    M[name] = dict(a=a, segs=[s[1] for s in segs], desc=desc, gaps=gaps, warn=list(warn))

CR = "specs/crystran/optical/CaCO3-o"
for r in "oe":
    add(f"calcite_{r}", [
        seg(f"main/CaCO3/nk/Ghosh-{r}", .28, 2.172, "n"),
        seg(CR, .28, 5.5, "k", note="k = 0 rows of the source (0.380-1.10 um) are below its detection limit and are BLANK here" + ("" if r == "o" else ". SURROGATE: the page is for the ordinary ray; no k page exists for the extraordinary ray")),
        posch(r, 5.0, 5.999, "n"),
        posch(r, 6.0, 50, "nk", "k between the phonon bands (about 7.6-11, 12-13.8, 14.3-28 um) is the wing of a constant-damping Lorentzian, not a measurement; at 5-5.5 um the same wing is about 10x above the measured Crystran k, so treat it as an upper estimate")],
        f"calcite CaCO3, {'ordinary' if r=='o' else 'extraordinary'} ray",
        dict(n=[[2.172, 5.0]], k=[[.379, 1.5], [5.5, 6.0]]),
        ["k 0.38-1.1 um: Crystran gives 0 (below its detection limit; not zero, unknown). 1.1-1.5 um: the source has no points. Run a sensitivity case.",
         "Crystran is optical-grade natural calcite. Eggshell holds organic matrix and pigments, so its k is higher; no eggshell k data were found."]
        + ([] if r == "o" else ["k 0.28-5.5 um is copied from the ordinary ray."]))
DIG = "digitised here from Fig. 3 (930 dpi raster tiles) with tools/optics/digitise_baso4.py"
# the solar part of baso4 is a two-term Cauchy form set in tools/build_model.py
add("baso4", [ext(np.genfromtxt(RAW + "digitised/BaSO4_Tong2021_arXiv2101.05053v3_fig3_IR.csv", delimiter=",", skip_header=1), 6.6, 30, "nk", DIG,
        "Z. Tong et al., arXiv:2101.05053v3 (2021), first-principles; published as Mater. Today Phys. 2022", "digitised facts from an arXiv figure",
        "n about +/-0.03, k about +/-5 % on flat parts; peak heights less certain; k hidden by plot markers beyond 26.6 um")],
    "barite BaSO4, orientation-averaged, FIRST-PRINCIPLES (not measured)", dict(n=[[.28, 6.6]], k=[[.28, 6.6], [26.6, 30]]),
    ["k 11.2-16.4 um is a broad plateau (0.2-2) with a kink at 11.2 um. It looks like one polarization with a very wide TO-LO gap in the model; no measurement was found to confirm it. Emissivity at 11-13 um from this file is uncertain."])
DEV, BON, KIS, SIE = [f"main/TiO2/nk/{x}" for x in ("Devore-", "Bond-", "Kischkat", "Siefke")]
FILM = "SURROGATE: sputtered/ALD thin film, not a rutile crystal; o and e are the same here"
SOP = np.array([[float(x) for x in l.strip().split("*")[2:5]] for l in open(RAW + "sopra/TIO2.MAT") if l.startswith("DATA1")]); SOP[:, 0] /= 1000
film = lambda: [seg(KIS, 2.45, 14.28571, "nk", note=FILM), seg(SIE, 14.3, 50, "nk", note=FILM)]
add("tio2_rutile_o", [seg(DEV + "o", .43, 1.53, "n"), seg(BON + "o", 1.6, 2.4, "n")] + film(),
    "rutile TiO2, ordinary ray", dict(n=[[.28, .43]], k=[[.28, 2.45]]), ["No ordinary-ray UV data; tools/build_model.py uses the SOPRA UV values for both rays."])
add("tio2_rutile_e", [ext(SOP, .27, .425, "nk", "SOPRA database file TIO2.MAT, from the solcore 5.10.1 sdist on PyPI", "SOPRA list says 'Titanium Dioxide (probably crystal)'. Assigned to the e ray here because n matches DeVore (e) within 0.03 at 0.45 um", "SOPRA data described as freely available; solcore is LGPL-3.0", "k = 0 rows (>=0.38 um) blank"),
     seg(DEV + "e", .43, 1.53, "n"), seg(BON + "e", 1.6, 2.4, "n")] + film(),
    "rutile TiO2, extraordinary ray", dict(n=[], k=[[.37, 2.45]]), ["Assignment of the UV part to the e ray is our inference.", "k is missing across the 0.38-0.42 um band edge."])
add("tio2_anatase_film", [seg("main/TiO2/nk/Jolivet-anatase", .27, .8266)], "anatase TiO2 thin film", dict(n=[[.8266, 50]], k=[[.37, 50]]), ["Model k is clipped to 0 just below the gap; blank here. No data beyond 0.827 um."])
add("fused_silica", [seg("main/SiO2/nk/Franta", .27, 50)], "fused silica SiO2 (0.405 mm plate)", dict(n=[], k=[[.28, 1.33], [1.42, 1.88]]),
    ["k below 1e-9 in the dispersion model is blank: transparent, not measured."])
add("fused_silica_kitamura", [seg("main/SiO2/nk/Popova", 7, 50)], "silica glass, Kitamura 2007 model of Popova 1972 data (IR cross-check)", dict(n=[[.28, 7]], k=[[.28, 7]]))
SL = "glass/misc/soda-lime/nk/Rubin-"
for t in ("clear", "green", "lowiron"):
    lo = .31 if t != "green" else .32
    add(f"sodalime_{t}", [seg(SL + t, lo, 4.6), seg(SL + "IR", 5, 50, note="same IR data for all tints")], f"soda-lime window glass, {t}", dict(n=[[.28, lo], [4.6, 5]], k=[[.28, lo], [4.6, 5]]),
        ["Window glass, not container glass: iron and chromium in waste bottles differ."])
for r in "oe":
    add(f"zno_{r}", [seg(f"main/ZnO/nk/Bond-{r}", .45, 4.0, "n")], f"ZnO crystal, {r} ray", dict(n=[[.28, .45], [4, 50]], k=[[.28, 50]]), ["No crystal k in the database: the 0.37-0.39 um band edge and the IR phonon are missing."])
add("zno_film_aguilar", [seg("main/ZnO/nk/Aguilar", .30, 3.2)], "ZnO thin film", dict(n=[[3.2, 50]], k=[[3.2, 50]]), ["n = 1.78 at 0.589 um against 2.00 for the crystal and k = 0.02-0.05 in the visible: porous/lossy film or model artefact. NOT suitable for ZnO pigment."])
add("zno_pellet_querry", [seg("main/ZnO/nk/Querry", 2.5, 50)], "ZnO pressed pellet", dict(n=[[.28, 2.5]], k=[[.28, 2.5]]), ["Porous pellet (n = 1.58 at 0.589 um against 2.00): use band positions only. Solar part of the page dropped."])
QN = "negative k values in the source are blank; k near 0.02-0.03 is the noise floor of the method"
for r in "oe":
    add(f"al2o3_sapphire_{r}", [seg(f"main/Al2O3/nk/Malitson-{r}", .28, 5.0, "n"), seg(f"main/Al2O3/nk/Querry-{r}", 5.05, 50, "nk", note=QN)], f"sapphire Al2O3, {r} ray", dict(n=[], k=[[.28, 5.05]]),
        ["Querry gives k = 0.02 through the visible, where sapphire is clear: artefact of the method, dropped. The same floor affects 5-8 um."])
add("al2o3_film_franta", [seg("main/Al2O3/nk/Franta", .27, 50)], "alumina thin film (amorphous)", dict(n=[], k=[[.385, 6.4]]), ["Amorphous film: n = 1.65, lower than corundum 1.77. k below 1e-9 blank."])
for r in "oe":
    add(f"hematite_{r}", [seg(f"main/Fe2O3/nk/Querry-{r}", .27, 50, note=QN)], f"hematite Fe2O3, {r} ray", dict(n=[], k=[] if r == "e" else [[45.46, 50]]),
        ["k = 0.01-0.05 at 0.7-8 um is at the level of Querry's false k for clear sapphire (0.02): treat as an upper bound. NIR absorption of a red paint is overestimated with it."])
add("magnetite", [seg("main/Fe3O4/nk/Querry", .27, 50)], "magnetite Fe3O4 (black pigment)", dict(n=[], k=[]))
for r in "oe":
    add(f"dolomite_{r}", [seg(f"main/CaMg(CO3)2/nk/Querry-{r}", 2.5, 50, note=QN)], f"dolomite CaMg(CO3)2, {r} ray, IR only", dict(n=[[.28, 2.5]], k=[[.28, 2.55]]))
P = "organic/(C5H8O2)n - poly(methyl methacrylate)/nk/"; D = "organic/(C2H6OSi)n - polydimethylsiloxane/nk/"; C = "organic/(C6H10O5)n - cellulose/nk/"
add("pmma", [seg(P + "Zhang-Mitsubishi", .40, 2.2, "nk", note="k = 1e-7 to 3e-7 at 0.4-1.05 um is probably a noise floor, not absorption: treat as an upper bound"),
     seg(P + "Tsuda-BB", 2.505, 18.18), seg(P + "Zhang-Tomson", 18.2, 19.942)],
    "PMMA / acrylic", dict(n=[[.28, .4], [2.2, 2.5], [19.942, 50]], k=[[.28, .4], [2.2, 2.5], [19.942, 50]]),
    ["Pure PMMA. Real paint binders are acrylic copolymers with additives and retained water; their UV and NIR k can be higher.", "No data beyond 19.94 um."])
add("pmma_zhang_tomson", [seg(P + "Zhang-Tomson", .40, 19.942)], "PMMA, one laboratory, CC0 only (cross-check)", dict(n=[[.28, .4], [19.942, 50]], k=[[.28, .4], [19.942, 50]]), ["k at 2.2-3.2 um is noise-dominated (factor of 10 scatter)."])
add("pdms", [seg(D + "Gupta", .30, .395, "n", note="n is 0.017 above Zhang at 0.40 um: step at the join"), seg(D + "Zhang-10-1", .40, 19.942), seg(D + "Querry-IR", 20, 50, note="silicone fluid SF-96")],
    "PDMS (Sylgard-type 10:1)", dict(n=[[.28, .3]], k=[[.28, .4]]), ["n steps by about +0.02 at 2.0 um where the two Zhang papers join.", "k = 1.4e-6 at 0.4-0.8 um is flat, so probably a noise floor or scatter: upper bound."])
add("cellulose", [seg(C + "Sultanova", .4368, 1.052, "n"), seg(C + "Juntunen", 1.10, 1.65, "n")], "cellulose, n only", dict(n=[[.28, .4368], [1.65, 50]], k=[[.28, 50]]), ["No k at all in the database: cannot model absorption or IR emission."])
add("water", [seg("main/H2O/nk/Hale", .27, 50)], "liquid water 25 C", dict(n=[], k=[]))

# isotropic average for uniaxial crystals: eps = (2 eps_o + eps_e)/3
def iso(name, base):
    o, e = M[base + "_o"]["a"], M[base + "_e"]["a"]; gaps = {}
    l = np.unique(np.r_[o[:, 0], e[:, 0]])
    def at(a, j, x, g):
        m = ~np.isnan(a[:, j])
        if not m.any(): return x * nan
        y = a[m, j] if j == 1 else np.log(a[m, j])       # n linear, k log-linear between native points
        v = np.interp(x, a[m, 0], y, left=nan, right=nan)
        if j == 2: v = np.exp(v)
        for lo, hi in g: v[(x > lo + 1e-6) & (x < hi - 1e-6)] = nan
        return v
    c = {}
    for r, a in (("o", o), ("e", e)):
        g = M[f"{base}_{r}"]["gaps"]; c[r] = (at(a, 1, l, g["n"]), at(a, 2, l, g["k"]))
    ko, ke = c["o"][1], c["e"][1]
    if base == "tio2_rutile":                            # e-ray edge missing: use o ray
        ke = np.where(np.isnan(ke), ko, ke)
    eps = (2 * (c["o"][0] + 1j * np.nan_to_num(ko)) ** 2 + (c["e"][0] + 1j * np.nan_to_num(ke)) ** 2) / 3
    m = np.sqrt(eps); k = np.where(np.isnan(ko) | np.isnan(ke), nan, m.imag); n = m.real
    bothn = np.isnan(n); k = np.where(bothn, (2 * ko + ke) / 3, k)
    a = np.c_[l, n, k]; a = a[~(np.isnan(n) & np.isnan(k))]
    g = {q: sorted({tuple(x) for r in "oe" for x in M[f"{base}_{r}"]["gaps"][q]}) for q in "nk"}
    if base == "tio2_rutile": g["k"] = [(.48, 2.45)]
    M[name] = dict(a=a, segs=[dict(origin="computed here", method="eps_iso = (2*eps_o + eps_e)/3, n + ik = sqrt(eps_iso); where n is missing k = (2*k_o + k_e)/3", inputs=[base + "_o.csv", base + "_e.csv"])],
        desc=base + ", isotropic average", gaps=dict(n=[list(x) for x in g["n"]], k=[list(x) for x in g["k"]]),
        warn=["Fine for the solar range. In the phonon bands do NOT use it: run Mie for o and e separately and average the cross sections (2/3 o + 1/3 e)."] + M[base + "_o"]["warn"])
for n_, b in (("calcite_iso", "calcite"), ("tio2_rutile_iso", "tio2_rutile"), ("zno_iso", "zno"), ("al2o3_sapphire_iso", "al2o3_sapphire"), ("hematite_iso", "hematite"), ("dolomite_iso", "dolomite")): iso(n_, b)

def joins(m):
    out = []; S_ = sorted([x for x in m["segs"] if "range_um" in x and "n" in x["provides"]], key=lambda x: x["range_um"][0]); a = m["a"]; q = a[~np.isnan(a[:, 1])]
    for A, B_ in zip(S_, S_[1:]):
        l1, l2 = A["range_um"][1], B_["range_um"][0]
        out.append(dict(between_um=[l1, l2], n_before=round(float(np.interp(l1, q[:, 0], q[:, 1])), 4), n_after=round(float(np.interp(l2, q[:, 0], q[:, 1])), 4)))
    return out
fmt = lambda v: "" if np.isnan(v) else f"{v:.6g}"
src, cov = {}, {}
def stretches(name, j, gaps):
    a = M[name]["a"]; l = a[~np.isnan(a[:, j]), 0]
    if not len(l): return []
    g = sorted(x for x in gaps if x[1] > l[0] and x[0] < l[-1]); out, s = [], l[0]
    for lo, hi in g:
        p = l[l <= lo + 1e-6]; q = l[l >= hi - 1e-6]
        if len(p) and p[-1] >= s: out.append([float(s), float(p[-1])])
        if len(q): s = q[0]
    out.append([float(s), float(l[-1])]); return [[round(x, 4) for x in y] for y in out]
for name, m in M.items():
    with open(f"{OUT}/{name}.csv", "w") as f:
        f.write("wavelength_um,n,k\n"); f.writelines(f"{fmt(l) if l<10 else f'{l:.7g}'},{fmt(n)},{fmt(k)}\n" for l, n, k in m["a"])
    a = m["a"]; blank = a[np.isnan(a[:, 2]) & ~np.isnan(a[:, 1]), 0]
    cov[name] = dict(file=name + ".csv", rows=len(a), n_covered_um=stretches(name, 1, m["gaps"]["n"]), k_covered_um=stretches(name, 2, m["gaps"]["k"]), n_gaps_um=m["gaps"]["n"], k_gaps_um=m["gaps"]["k"])
    src[name] = dict(description=m["desc"], segments=m["segs"], joins_in_n=joins(m), n_missing_um=m["gaps"]["n"], k_missing_um=m["gaps"]["k"], warnings=m["warn"])
meta = dict(generated="2026-12-24", convention="m = n + i k, k >= 0, wavelength in vacuum/air as given by each source (difference < 3e-4 relative)", blank_cell="no usable value in that source; NOT zero",
    rii_database=COMMIT, model_k_floor=f"model k below {KMIN:g} is written as blank",
    not_found=dict(PVDF="no page in refractiveindex.info", CaSO4="Querry gypsum pages exist, not extracted", Cr2O3="no page", eggshell="no optical constants found", cellulose_k="no k page",
        calcite_measured_IR="Lane 1999, Long 1993, Thompson 1998 and Querry not reachable from this environment", BaSO4_measured="no measured n,k table found"),
    licences={"refractiveindex.info": "CC0-1.0", "SOPRA": "freely available per solcore docs", "arXiv": "values taken from a table (calcite) and a figure (BaSO4)"}, materials=src)
json.dump(meta, open(OUT + "/sources.json", "w"), indent=1, ensure_ascii=False); json.dump(cov, open(OUT + "/coverage.json", "w"), indent=1)
with open(OUT + "/coverage.csv", "w") as f:
    f.write("material,rows,n_covered_um,k_covered_um,n_gaps_um,k_gaps_um\n"); j = lambda v: ";".join(f"{a:g}-{b:g}" for a, b in v)
    for n_, c in cov.items(): f.write(f"{n_},{c['rows']},{j(c['n_covered_um'])},{j(c['k_covered_um'])},{j(c['n_gaps_um'])},{j(c['k_gaps_um'])}\n")
print(open(OUT + "/coverage.csv").read())
