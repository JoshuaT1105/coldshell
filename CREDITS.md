# Credits

Coldshell's own code is MIT licensed. It stands on the work below.

## Software in the app
| What | Licence | Used for |
|---|---|---|
| [PlayCanvas engine](https://github.com/playcanvas/engine) 2.25 | MIT | 3D paint view and globe |
| [Gabarito](https://fontsource.org/fonts/gabarito), [Atkinson Hyperlegible Next](https://fontsource.org/fonts/atkinson-hyperlegible-next) via Fontsource | SIL OFL 1.1 | Type |

The physics core (`core/`) has no dependencies. It implements published methods: Lorenz-Mie scattering (Bohren & Huffman 1983),
the Percus-Yevick hard-sphere structure factor, Bruggeman mixing, delta-M scaling (Wiscombe 1977), adding-doubling
(van de Hulst; Prahl 1995) and Monte Carlo photon transport.

## Software used to build and check it
Rust, TypeScript, Vite, Python with NumPy, SciPy and miepython, Playwright, FFmpeg, and LOWTRAN7 (AFGL, compiled from
[space-physics/lowtran](https://github.com/space-physics/lowtran)) for the sky tables.

The demo video's voice is [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0), run with [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) (MIT). Neither is included here.

## Data
| Data | Source and licence |
|---|---|
| Refractive indices | [refractiveindex.info database](https://github.com/polyanskiy/refractiveindex.info-database), CC0. Each original paper is listed in `data/optics/sources.json` |
| Calcite infrared | Posch et al. 2007, oscillator parameters |
| Barium sulfate infrared | Digitised from Tong et al., arXiv:2101.05053, Fig. 3 |
| Rutile ultraviolet | SOPRA database, as distributed with [solcore](https://github.com/qpv-research-group/solcore5) |
| Sunlight | ASTM G173-03, via [pvlib](https://github.com/pvlib/pvlib-python) (BSD-3) |
| Colour matching functions, D65 | CIE 1931, via [colour-science](https://github.com/colour-science/colour) (BSD-3) |
| Climate and city weather | NASA Prediction Of Worldwide Energy Resources (POWER) Project, NASA Langley Research Center, funded through the NASA Applied Sciences Program within the Earth Science Division of the Science Mission Directorate. CC BY 4.0. MERRA-2 meteorology and CERES radiation |
| Land mask and cross-check | ERA5 via ARCO-ERA5. The results contain modified Copernicus Climate Change Service information 2025. Neither the European Commission nor ECMWF is responsible for any use that may be made of the Copernicus information or data it contains |
| Coastlines | [Natural Earth](https://www.naturalearthdata.com/) 1:50m land and lakes, public domain, via world-atlas and nvkelso/natural-earth-vector |
| Electricity carbon intensity | [Our World in Data energy data](https://github.com/owid/energy-data), from Ember. CC BY 4.0 |
| Heating and cooling day limits, surface resistances, gas carbon factor | [Eurostat](https://ec.europa.eu/eurostat/cache/metadata/en/nrg_chdd_esms.htm), [ISO 6946](https://www.iso.org/standard/65708.html) and [IPCC 2006, as given in EU law](https://legislation.gov.uk/eur/2018/2066/annex/VI/2020-12-31/data.xht). Seen through search summaries |
| Carbon factors for making the paint | [Eggshell powder, grinding only](https://doi.org/10.1617/s11527-024-02478-9), [ground glass](https://www.astm.org/v3/assets/blt5eb0a2cb04534832/blt9ad41c6d438612e3/697b25c96d3eff9bd0feb2ab/1048.Urban_Mining_Pozzotive_EPD.pdf), [titanium dioxide, third-hand](https://lightsource.ai/m/categories/pigments-and-tio2) and [acrylic binder](https://www.octima.it/wp-content/uploads/2025/06/8_Basf-MorselliKappen.pdf). Seen through a search summary. We found no figure for barium sulfate |
| How paint ages outdoors | [California Title 24 fact sheet](https://www.stancounty.com/planning/guidelines/nonresidentia-reroof.pdf), seen through a search summary. [Six-month outdoor test of white paint](https://pmc.ncbi.nlm.nih.gov/articles/PMC9381728/), read in full |
| Indoor temperatures without air conditioning | [US EPA](https://www.epa.gov/heatislands/using-cool-roofs-reduce-heat-islands), seen through a search summary |
| Shell supply, prices and limestone carbon | [Ahmed et al. 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC8291997/), read in full, for eggshell facts, 2.3 million tonnes of shell in 2018 and limestone prices from 2005. [USGS titanium summary 2026](https://pubs.usgs.gov/periodicals/mcs2026/mcs2026-titanium-minerals.pdf) and [CCA-Europe limestone data sheet](https://calcium-carbonate.org.uk/media/v2ppjdv5/epd-ultra-fine-gcc-dry.pdf), seen through a search summary |
| How much filler a paint can hold | [Coatings study, 2017](https://www.sciencedirect.com/science/article/abs/pii/S0300944017304174) and [US patent 7041727](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/7041727), and Journal of Coatings Technology 67 (850), 1995, for titanium dioxide, seen through a search summary |
| City coordinates | GeoNames, via geonamescache |

`data/literature/facts.json` lists the figures we collected from papers and reports, each with its link and how we saw it: read in full, or
only in a search summary. No licence is claimed for these. Single figures are quoted with a link to their source.

## Papers the model is tested against
Listed with DOIs in [docs/VALIDATION.md](docs/VALIDATION.md) and `data/literature/`. The idea of cooling paint from eggshell
is **not** ours: [Wu et al. 2023](https://doi.org/10.1021/acsami.3c06296) made a porous eggshell film that reflected 96% of sunlight, and
[Song et al. 2025](https://doi.org/10.1002/adfm.202513897) a starch and eggshell coating that reflected 91% (we have read only the abstract).
More in [data/literature/prior_art.md](data/literature/prior_art.md).

Purdue's open-source program [FOS](https://github.com/FastOpticalSpectrum/FOS) (GPL-3.0) was used only as a published
result to compare against. No FOS code or data is included.

## AI
See [DISCLOSURE.md](DISCLOSURE.md).
