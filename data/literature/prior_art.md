# Prior art and what Coldshell can honestly claim

"Opened" = full text read. "Snippet" = seen only in a search summary; check before printing.

## Short answer

Eggshell radiative cooling is **not new**. At least two peer-reviewed papers did it before us, and one is a paint-like coating. Mie plus Monte Carlo software for cooling paints is also **not new**: Purdue publishes an open-source program. What we did not find is a tool that joins the two.

## Closest material work

| Work | What they did | Gap left | Seen |
|---|---|---|---|
| Wu et al. 2023, ACS Appl. Mater. Interfaces 15, 44820 ([doi](https://doi.org/10.1021/acsami.3c06296)) | Eggshell powder in a porous TPX film. Solar reflectance 0.96, emissivity 0.95, 4.1 °C below ambient at midday, 66.3 W/m² by day. Simulated single eggshell particles and pores with FDTD | Freeze-dried film, not brush-on paint. No full-coating optimisation reported in the main text | Opened |
| Song et al. 2025, "Cool Kitchen", Adv. Funct. Mater. ([doi](https://doi.org/10.1002/adfm.202513897)) | Starch + >80 wt% ground eggshell, paint-like, on brick, wood and metal. Reflectance 0.91 above 1.2 mm | Very thick. We found no measured daytime sub-ambient value | Snippet |
| Letran Research Center, *The Horizon* (high-school journal) ([link](https://research-manila.letran.edu.ph/article/281)) | Eggshell reflective roof paint at 15, 30 and 50% | Small student test | Snippet |
| Oyster-shell CaCO3 in polyurethane 2025, Polymers 17, 275 ([doi](https://doi.org/10.3390/polym17030275)) | 60 vol%, 1 mm film | Average solar reflectance only 0.77; the 95% headline is a spectral maximum | Opened |
| Calcined shell-powder wall coatings 2019, Materials 12, 2213 ([doi](https://doi.org/10.3390/ma12142213)) | Raw shell powder 0.848 vs pure CaCO3 0.926; 400 °C calcining gave 0.956 | Heat-reflective, not sub-ambient | Opened |
| Li et al. 2020, CaCO3-acrylic paint ([doi](https://doi.org/10.1016/j.xcrp.2020.100221)) | Mineral CaCO3 paint, 0.955, patent application WO2020072818 | Not waste-derived | Opened (preprint) |
| University of South Florida, US20260159702A1 | Cooling paint claims naming BaSO4 and/or CaCO3 | Not checked for shell-derived filler | Snippet |

## Closest software

| Tool | Does | Does not |
|---|---|---|
| [FOS](https://github.com/FastOpticalSpectrum/FOS) (Purdue, GPL-3.0, Python/Windows exe) | Mie, Monte Carlo, neural-network surrogate, multilayer, size distributions | Model air voids explicitly; its paper describes an empirical density correction, not a structure factor. We saw no roof energy balance |
| [Three-phase model](https://arxiv.org/abs/2609.34870) (Purdue 2026 preprint) | Pigment + binder + air, compared with six coatings | Dependent scattering (authors suggest a static structure factor as future work) |
| [PyDRC](https://github.com/igresh/PyDRC) | Thermal balance, humidity, dew | README describes measured spectra or a step emissivity as input, not paint optics |
| [ViBA Rad](https://www.sciencedirect.com/science/article/pii/S2352711023002583) | Cooling power, climate maps from given spectra | Paint optics (snippet) |
| [ColorRCMC](https://github.com/refetaliyalcin/ColorRCMC) | MATLAB Monte Carlo for coloured coatings | Web use, waste fillers |
| [saudi-radiative-cooling](https://github.com/Mn003/saudi-radiative-cooling) | Streamlit PDRC simulator for Saudi climates | No README found; capability not checked (snippet) |

## Claim we can defend

> Coldshell is, as far as we could find, the first browser tool that goes from a waste-filler recipe (eggshell, glass) to predicted reflectance, roof temperature and material footprint in one place, checked against published paint measurements.

Keep "as far as we could find". The search was one day long and US-weighted, and non-English work and most patents were not covered. Drop "checked against" if the comparison is not shown.

## Claims to avoid

- "First eggshell cooling paint", or "nobody has used eggshell".
- "Eggshell filler has a lower carbon footprint than limestone." Mined ground CaCO3 is about 0.03-0.05 kg CO2e/kg. One estimate for eggshell grinding alone is 0.07. The case for eggshell is diverting waste and replacing **TiO2** (about 5 kg CO2e/kg), not replacing limestone.
- "The EU classifies TiO2 as a carcinogen." That was annulled, and the annulment was upheld on 1 August 2025.
- "PVDF is banned." The EU PFAS restriction is still a proposal.
- "Our paint stays X °C below ambient." We have simulated it, not made it.

## Three findings that should shape the model

1. **Air voids decide the result.** At 60% pigment in solids, a dry BaSO4 coating was only 33.7% pigment and 43.8% air. FOS, without voids, gives 0.844 for a 200 µm BaSO4 paint; the measured value for a similar nominal recipe is 0.958. Show porosity as a visible input with its uncertainty.
2. **Real eggshell is not pure calcite.** It holds about 3.5% organic matter, and brown shells contain a visible-light absorber. Shell-powder data show organics costing about 8 points of reflectance. Add an impurity-absorption case.
3. **Dirt can erase the benefit.** Ordinary white paint went from 0.832 to 0.725 in six months outdoors. Offer an "aged" view.
