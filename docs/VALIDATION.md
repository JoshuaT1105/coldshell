# Validation

What was checked, how, what passed, and what did not. The scripts are in `tools/validate`, the raw results in `data/validation`, and the web page reads a short copy from `app/public/data/validation.json`.

## In short

| Question | Answer |
|---|---|
| Are the equations solved correctly? | Yes, within the small limits listed in part 1. The checks found two flaws in the solver, both fixed. A later review found four in the page, also fixed (part 6). |
| Does the model describe real paint? | Eight published paints: typical miss 1.2 points of solar reflectance, worst 2.7. The plain textbook model, with no air and no correction factor, misses by 24. Published programs add an empirical factor and come closer (part 2). This is a consistency check, not a blind test. |
| Does it hold for other coatings? | Partly. For six coatings with measured air content, all from one lab, scattering strength is off by a factor of 1.8 on average. The model published with those measurements is off by 2.4 and the plain textbook one by 4.9. Ours runs about 1.9 times too strong for titanium dioxide and at about 0.6 times the measured strength for barium sulfate. |
| Does it predict outdoor results? | Five of six temperature drops fall in the predicted range, but the ranges are wide. Only two of six cooling powers do. |
| Has eggshell paint been tested? | Not this paint. Every number for it is a prediction from clean calcite plus an assumed residue. Other groups have measured related eggshell coatings: 96% of sunlight reflected by a porous film and 91% by a starch coating, against our 96.7% (part 2). |

"Points" are percentage points of solar reflectance. "Typical" always means root mean square.

## 1. Is the code right?

These checks say nothing about paint. They test whether the program solves its own equations.

| Part | Checked against | Result | Script |
|---|---|---|---|
| Mie scattering | miepython, 4,200 cases: size parameter 0.001 to 400, index 0.55 to 4, absorption 0 to 3 | Median difference 1.4e-11 in efficiency, 1e-5 at most, and there a 40-digit series sides with Coldshell. Reduced scattering agrees within 1e-7 at every size | `1_mie.py` |
| Mie scattering | 40-digit series, 60 cases | 1e-7 at most | `1_mie.py` |
| Layer solver | van de Hulst's published slab, as quoted with MCML | R 0.09736 against 0.09739, T 0.66097 against 0.66096 | `2_transfer.py` |
| Layer solver | Chandrasekhar's exact half-space, 7 albedos | 0.0004 at most | `2_transfer.py` |
| Layer solver | A Monte Carlo program written separately in Python (`mc.py`), 60 random slabs | 0.0007 typical, 0.0022 at most. The counting noise alone is about 0.0006 | `2_transfer.py` |
| Energy conservation | 400 random slabs | 2e-9 at most | `2_transfer.py` |
| Structure factor formula | Baxter's factorised solution | 1e-8 | `3_structure.py` |
| Structure factor physics | Simulated hard spheres at 20, 33.7 and 45% packing | Typical difference 0.02, 0.03 and 0.07. The model's peak is 8% too high at 45% | `3_structure.py` |
| Whole film | A second film model in Python: miepython, own mixing rules, own Monte Carlo. 7 recipes at 11 wavelengths | 0.14 points typical, 0.5 at most | `4_film.py` |
| Extreme recipes | 1,500 random recipes | No crash, no value outside 0 to 1 | `4_film.py` |
| Sky heat | 24 direct LOWTRAN7 runs. The table was built from this code, so this tests the table, not LOWTRAN7 | 1.6 W/m2 typical, 3.8 at most | `6_heat.py` |
| Heat balance | A second solver in Python, 32 cases | 0.11 K and 1.9 W/m2 at most | `6_heat.py` |
| Film without voids | FOS (Carne et al. 2024), 200 um barium sulfate | Same scattering within 0.4% once two differences in definition are removed. Solar reflectance 0.8436 against their 0.8442 from the same coefficients | `5_papers.py` |

About FOS: it multiplies scattering by an empirical factor (1.63 at 60% filler) that Coldshell does not use. With our own optical constants and no such factor, the same film gives 0.739, not 0.844. Only outputs were compared. No FOS code or data is in this repository.

The coarse 5 um recipe showed absorption differing by up to 54% at one wavelength, where a sharp resonance is sampled by few grain sizes. Absorption there is tiny and reflectance moved by 0.5 points.

## 2. Eight published paints

Sources: calcium carbonate acrylic paint, [Li et al. 2020](https://doi.org/10.1016/j.xcrp.2020.100221); barium sulfate acrylic paint, [Li et al. 2021](https://doi.org/10.1021/acsami.1c02368). Reported uncertainty is about 0.5 points.

Low and high cover spread order 0 to 1 combined with air content of 43.8% plus or minus 5 points. "No air" is the textbook two-phase model in its kinder form, with every grain scattering independently.

| Paint | Thickness | Measured | Model | Low to high | No air |
|---|---|---|---|---|---|
| CaCO3 | 98 um | 0.889 | 0.916 | 0.880 to 0.933 | 0.536 |
| CaCO3 | 131 um | 0.934 | 0.934 | 0.904 to 0.947 | 0.603 |
| CaCO3 | 177 um | 0.951 | 0.947 | 0.923 to 0.958 | 0.669 |
| CaCO3 | 400 um | 0.955 | 0.969 | 0.955 to 0.975 | 0.806 |
| BaSO4 | 200 um | 0.958 | 0.953 | 0.921 to 0.964 | 0.740 |
| BaSO4 | 224 um | 0.962 | 0.956 | 0.927 to 0.967 | 0.759 |
| BaSO4 | 280 um | 0.968 | 0.962 | 0.938 to 0.971 | 0.794 |
| BaSO4 | 400 um | 0.981 | 0.970 | 0.950 to 0.977 | 0.839 |

Typical miss 1.2 points, worst 2.7, average bias +0.1. Seven of eight lie in the range. The 400 um barium sulfate paint is brighter than the model can reach.

"No air" is a bare textbook model, and it is not the best that others have done without air. Published programs multiply scattering by an empirical correction factor and come closer. FOS gives 84.4% for a similar 200 um barium sulfate paint measured at 95.8%, a miss of 11 points. The calcium carbonate paint's own authors got 97.3% against 95.5% at 400 um, a miss of 1.8. On the six coatings in part 3, though, the preprint reports that the same kind of correction did not reduce the average error at all (0.667 in log units with and without it).

**Why this is not a blind test**

- The papers do not report air content. The 43.8% was measured on a different, similar barium sulfate coating by [Alhammadi et al. 2026](https://arxiv.org/abs/2609.34870), a preprint.
- The order of 0.5 is a midpoint picked after seeing that 0 and 1 bracket most of the data. It is used everywhere and was not fitted, but it was not chosen blind.
- Tuning order on one paper and testing on the other: tuned on CaCO3 (0.82) it misses BaSO4 by 1.6 points, tuned on BaSO4 (0.13) it misses CaCO3 by 2.1. The two papers prefer different values.
- Guessing the average of all eight would miss by 2.6 points, so the thickness trend carries less information than the small error suggests. The strong evidence is the gap to the model without air.
- The CaCO3 grains are rods. They are treated as balls with the same volume per surface.
- Simulated random packing of the real size mix acts like an order of 0.8 to 0.96 for the two tested powders, and 0.56 to 0.86 for the default eggshell recipe. So 0.5 is not derived from packing physics. It may be absorbing other errors.

**Other targets**

| Target | Measured | Model | Verdict |
|---|---|---|---|
| Emissivity in the sky window, CaCO3 paint | 0.94 ± 0.02 | 0.976 | Fails, too high |
| Emissivity in the sky window, BaSO4 paint | 0.95 ± 0.02 | 0.986 | Fails, too high |
| BaSO4 film without binder, 150 um, reflectance | 0.976 | 0.974 to 0.977 for 40 to 60% air | Agrees, but packing was not reported |
| Same film, window emissivity | 0.96 | 0.988 | Too high |
| Commercial white paint, 400 um | 0.872 | 0.887 to 0.905 for a generic TiO2 paint | Plausible only, formula unknown |
| [Porous eggshell film](https://doi.org/10.1021/acsami.3c06296), Wu 2023 | 0.96 | 0.967 for our default paint | Not like for like, see below |
| [Starch and eggshell coating](https://doi.org/10.1002/adfm.202513897), Song 2025 | 0.91, abstract only | 0.967 for our default paint | Not like for like, see below |
| [Oyster-shell film](https://doi.org/10.3390/polym17030275), 60% powder, 1 mm | 0.77 | 0.975 with clean calcite | Fails badly, see below |

**What real shell has measured**

Neither eggshell coating is a test of our recipe. Their binders differ from ours, their air content is not known to us, and we do not have a final thickness for the film or a confirmed one for the starch coating. The film is freeze-dried and very porous, so it is not a paint you could brush on. What they do give is a guide to how much light real shell absorbs. The table raises the shell residue in our default recipe until it reflects as much as each coating, then asks what the roof would do at the summer noon of part 5 (`shell_case` in `9_page.py`).

| If our paint reflected only as much as | Reflectance | Residue needed | Roof against the air |
|---|---|---|---|
| our own prediction | 0.967 | 1e-7, the default | 5.4 K below |
| the porous eggshell film | 0.96 | 1.9e-6 | 4.9 K below |
| the starch and eggshell coating | 0.91 | 3.9e-5 | 1.2 K below |
| the oyster-shell film | 0.77 | 4.5e-4 | 8.9 K above |

With 4.5e-4 of residue the model gives 77% both for the oyster film's own recipe and for our default one. In every row the outdoor tests in part 4 suggest the real roof would run warmer than this at peak sun.

## 3. Six coatings with measured air content

Alhammadi et al. measured air content and scattering strength for titanium dioxide and barium sulfate coatings at 20, 40 and 60% filler. The curves were read off their figures (`digitise_alhammadi.py`). Running the textbook model through the same comparison reproduces their published error for it (0.69 against 0.67 in log units), which supports the reading.

| Coating | Air | Model / measured | No air / measured |
|---|---|---|---|
| TiO2 20% | 28.4% | 2.3 | 3.4 |
| TiO2 40% | 37.3% | 1.8 | 3.4 |
| TiO2 60% | 62.5% | 1.7 | 5.6 |
| BaSO4 20% | 27.2% | 0.49 | 0.17 |
| BaSO4 40% | 34.8% | 0.54 | 0.15 |
| BaSO4 60% | 43.8% | 0.74 | 0.18 |

Average factor: this model 1.8, their three-phase model 2.4, textbook 4.9. The three-phase model adds air to filler and binder. Coldshell also counts how grains crowd together, with a static structure factor, which the preprint's authors suggest as future work. This is one lab's data from a preprint, read off its figures, so the lead over their model is a promising sign and no more. Reflectance is off by +3 to +8 points for titanium dioxide, and -14, -3 and 0 points for barium sulfate from 20 to 60%.

Consequences: a comparison with titanium dioxide on the page flatters titanium dioxide. Recipes with little filler and much air come out too dark, probably because pores in this model only thin the binder and do not scatter light themselves.

## 4. Outdoor tests

Measured results from three papers were predicted from their reported reflectance and emissivity and from [NASA POWER](https://power.larc.nasa.gov/) weather for the place and hours. This tests the heat balance and sky, not the optics of the paint.

Stated beforehand: wind loss of 3 to 10 W/m2K with 6 as the main value, since all rigs had a plastic wind cover and none reported its losses; sky from the table, the table plus 20 W/m2, or CERES satellite data.

| Test | Measured | Main estimate | Range | Fits |
|---|---|---|---|---|
| BaSO4 film, West Lafayette, peak sun, 15 March 2018 | 4.5 K below air | 7.8 | 4.4 to 11.0 | yes |
| Same, night of 14 to 15 March | 10.5 | 8.4 | 4.7 to 12.0 | yes |
| CaCO3 paint, West Lafayette, peak sun, 22 March 2018 | at least 1.7 | 5.8 | 2.9 to 8.1 | yes |
| Same, night of 21 to 22 March | 10.0 | 8.4 | 4.6 to 12.2 | yes |
| Eggshell film, Richardson, 12:00 to 14:00, 18 July 2023 | 4.1 | 4.0 | 1.9 to 5.3 | yes |
| Same, night of 17 to 18 July | 11.0 | 6.0 | 3.3 to 8.1 | **no** |
| Eggshell film, midday heater test | 66 W/m2 | 52 | 33 to 52 | **no** |
| Eggshell film, night heater test | 117 W/m2 | 72 | 53 to 72 | **no** |
| BaSO4 film, Reno, 28 July 2018, 24 h | 117 W/m2 | 120 | 101 to 120 | yes |
| CaCO3 paint, Reno, 1 to 2 August 2018, 10:00 to 14:00 | 37 W/m2 | 91 | 72 to 91 | **no** |
| Same, nights | 56 W/m2 | 102 | 83 to 102 | **no** |
| BaSO4 paint, West Lafayette, night of 8 to 9 February 2019 | over 80 W/m2 | 83 | 64 to 83 | yes |

Eggshell film: [Wu et al. 2023](https://doi.org/10.1021/acsami.3c06296). The others: Li et al. 2020 and 2021.

What to make of it:

- Our model is kind to ordinary white paint. It puts white paint within 1 K of the air at noon. In the same tests commercial white paint ran 6.8 K hotter than the air in Indiana, and white paint rose 21 K above it in Texas.
- The temperature ranges are wide because wind loss is unknown. Landing inside them is a weak test. The main estimates miss by about 3 K.
- At peak sun both Indiana estimates were colder than measured, by 3.3 K for the film and by up to 4.1 K for the paint, whose reading is a lower limit. The Texas eggshell film came out right at midday. Treat daytime temperatures on the page as close to a best case.
- The eggshell night reading of 117 W/m2 exceeds what a perfectly black surface could lose under the sky in the weather record, about 76 W/m2. The test date is not stated, so we assumed the same days as the temperature test. Drier air would allow more.
- In Reno the same lab reports 117 W/m2 over a day for one film and 56 W/m2 at night for another a few days later, with emissivities of 0.96 and 0.94. The model expects 120 and 102. We do not know why the readings differ so much.
- Reanalysis weather is an average over tens of kilometres, not the roof. Reno lies at about 1.4 km, while the sky table is for sea level. The plastic cover's own heat was not modelled.

Two edits followed the first run, both to match what the papers say. The BaSO4 film night was moved from 15 to 16 March to 14 to 15 March; it fitted either way. Results given as "at least" now count as consistent when the range reaches them, which turned one formal miss, the 1.7 K reading, into a fit. The February 2019 test was added at that point too, so without these edits the count would be four of six temperatures and one of five cooling powers. No model constant was changed.

## 5. What moves the answer most

Default eggshell recipe at summer noon (30 C, 1000 W/m2, 20 mm of water vapour, 2 m/s): predicted reflectance 0.967, 5.4 K below air, 70 W/m2. One input is changed at a time.

| Input | From | To | K below air | Cooling power, W/m2 |
|---|---|---|---|---|
| Water vapour | 10 mm | 40 mm | 7.3 to 2.3 | 93 to 30 |
| Wind | 0.5 m/s | 5 m/s | 7.3 to 3.6 | 70 to 70 |
| Sky heat | as tabulated | +20 W/m2 | 5.4 to 4.0 | 70 to 51 |
| Dry thickness | 200 um | 600 um | 4.1 to 5.8 | 53 to 74 |
| Grain size | 0.35 um | 1.4 um | 4.4 to 5.1 | 57 to 64 |
| Shell residue | none | 3e-6, light tint | 5.5 to 4.7 | 70 to 60 |
| Air voids | 34% | 54% | 4.8 to 5.8 | 61 to 75 |
| Spread order | 0 | 1 | 5.8 to 4.8 | 74 to 62 |
| Eggshell share | 50% | 70% | 4.8 to 5.9 | 62 to 75 |
| Calcite absorption | none | ten times | 5.5 to 5.0 | 70 to 64 |
| Width of grain sizes | 1.3 | 2.0 | 5.5 to 5.3 | 71 to 67 |
| Roof under the paint | 5% | 80% | 5.4 to 5.5 | 70 to 70 |
| Binder absorption, 0.3 to 1.1 um | none | doubled | 5.5 to 5.4 | 70 to 69 |

The ranges are our judgement, and the order of the table depends on them. The shell residue row is the clearest case: at 1e-5 the roof is 3.6 K below air, at 1e-4 it is 1.6 K above, and at the oyster-shell value of 4.5e-4 it is about 9 K above. That unknown outweighs everything else in the table.

## 6. Flaws found, now fixed

Two in the solver, found by the checks above:

1. **The no-air option did nothing.** `Voids::Ignore` in `core/src/optics.rs` took the same path as the normal model, so asking for the textbook result returned 0.953 for 200 um BaSO4 instead of 0.653. It now sets the air to zero, with a unit test. No published figure here used the faulty option.
2. **Large, weakly absorbing grains.** In `core/src/mie.rs` the downward recurrence started too low for size parameters above about 100, giving isolated errors of up to 4.7% in scattering. It now starts `8 * |mx|^(1/3)` higher and the largest error is below 0.00001%. The page's recipes hardly reached that size, and the paint comparison did not change.

Four in the page, found by a later review. Each could leave a wrong number on screen:

1. **Stuck on the quick preview.** Pressing an arrow key on a slider could leave every section on the coarse solve, which is up to 0.5 points off. `app/test/store.test.ts` now covers this.
2. **Old weather on screen.** Changing the weather just after the recipe could show the previous weather's temperature. The same test file covers it.
3. **Uneven comparison.** The City section compared our paint at full resolution with white paint at the preview resolution, which understated our paint's saving by about 7% in Phoenix. Both now use the same resolution.
4. **Old city ranking.** The list of 45 cities could keep the previous recipe's results. It is now worked out again.

One optical-data check still fails and is kept visible: `tools/optics/check.py` flags the acrylic's absorption band near 2.3 um, where the open binder data are noisy (2.2 to 3.2 um, about 1.6% of the sun's energy).
