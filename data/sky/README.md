# Sky and solar data

## Files
| file | content |
|---|---|
| `am15_astm_g173.csv` | ASTM G173-03, 280-4000 nm, native steps (0.5/1/2/3/5 nm), W m-2 nm-1: global on 37 deg tilt, direct + circumsolar, extraterrestrial |
| `cie1931_2deg_d65.csv` | CIE 1931 2-deg colour matching functions, 360-780 nm, 1 nm; D65 relative power (package 5 nm values, linearly interpolated) |
| `sky_table.json` | **use this in the app**: `tau_zenith`, `eps_zenith`, `eps_hem`, `angular_exponent_b` as [PW][wavelength]; PW = 2,5,10,15,20,25,30,35,40,50,60 mm; 0.05 um grid to 25 um, 0.25 um to 50 um; `eps_far_gt50um` |
| `sky_tau_zenith_native.csv`, `sky_eps_zenith_native.csv`, `sky_eps_hemispheric_native.csv` | the same on LOWTRAN's own 5 cm-1 grid (200-4000 cm-1); one column per PW |
| `sky_eps_angular_native.csv` | eps at zenith angles 0-85 deg |
| `validation.json` | every number quoted below, per case |

Reader and flux integral: `tools/sky/sky_model.py` (raises an error outside 2-60 mm PW).

## Definition
`eps(lambda, theta; PW) = L_sky(lambda, theta) / B(lambda, T_air)`: thermal radiance computed by LOWTRAN7 divided by the Planck
radiance at near-surface air temperature. Absorbed sky flux of a surface at any temperature:
`integral eps_surface(lambda) * eps_hem(lambda;PW) * pi*B(lambda,T_air) dlambda`. `tau` is the plain transmittance.
Direction: `eps(theta) = 1-(1-eps_zenith)^(sec(theta)^b)` with the tabulated b.

## Method
Original AFGL LOWTRAN7 rev 4.2 source, run through its own card deck. Atmosphere: AFGL Tropical profile shifted to 303.15 K at
the surface, water profile multiplied by one factor to reach the PW, CO2 427.35 ppm (Mauna Loa 2025 mean), other gases LOWTRAN
defaults, no aerosol, no cloud, sea level. 34 levels with 20-250 m spacing in the first km; hemispheric mean from 10 Gauss angles.

## Checks (W m-2 of downwelling flux)
- Code build: the two radiance cases of the AFGL reference deck reproduce the archived AFGL output to print rounding (0.17 %).
- Independent code RRTMG_LW, 24 atmospheres: LOWTRAN minus RRTMG mean +1.5, rms 2.3, max 5.3; 820-1180 cm-1 part: mean +0.7, rms 1.4.
- Table (one temperature profile) against direct runs: six standard atmospheres mean -1.7, max 4.4; ten other cases at 283-313 K: max 3.3.
- Linear PW interpolation: at most 2.4 (at 3.5 mm), 1.0 at 7.5 mm, 0.5 or less elsewhere tested.
- Water profile shape: -4.1 to +2.6. Aerosol, 23 km visibility: +1.2 to +2.5; urban 5 km: +6 to +14 (not in the tables).

## `(1-tau) * B(T_air)` is biased high
With tau^sec(theta) it gives 8 to 29 (mean 18.5) more than the full calculation, 6-18 of it in 8-13 um. Two causes: emission comes from
colder air aloft (4-19, mean 13.5; ozone at 9.3-10 um radiates 10-41 K below T_air, the 10-13 um window 4-14 K), and the band-averaged
transmittance does not follow tau^sec. At 60 deg the 8-13 um mean tau is 0.684 (law 0.632) at 10 mm; at 80 deg 0.479 (law 0.328).
The `eps` tables contain both corrections.

## Unresolved: published broadband formulas disagree with each other
Formula minus LOWTRAN over the same 24 cases (mean / rms): Berdahl-Martin 1984 +0.7 / 7.3; Brutsaert 1975 -0.6 / 11.6; Prata 1996 +8.9 / 12.1;
but the Li et al. 2017 recalibrations to US SURFRAD stations +18.9 / 20.9 (Berdahl-Martin form) and +19.4 / 21.5 (Brunt form).
So the biased `(1-tau)B(T_air)` happens to agree with the recalibrated formulas (+0.4 and +0.9 mean). Two radiative transfer codes
agree with the lower values; the cause of the ~19 W m-2 gap was not established here. **Quote cooling power with a sky-flux range of
about +20 W m-2 (less cooling) from the table value.**

## Limits
- LOWTRAN resolution is 20 cm-1, sampled at 5 cm-1 (0.2 um and 0.05 um at 10 um; 1.25 um and 0.31 um at 25 um). The 0.05 um grid in the JSON is
  interpolation, not extra resolution, beyond 10 um.
- Clear, aerosol-free, sea level; no near-surface temperature inversion or superadiabatic layer. No measured sky data were compared directly.
- AM1.5 stops at 4 um and holds 1000.37 W m-2 (global), 900.14 (direct); it is one fixed atmosphere, not linked to the PW here.
- D65 in the package ends at 780 nm; the colour matching functions beyond that (5e-6 of the total) were cut rather than extrapolating D65.

## Sources
- LOWTRAN7: github.com/space-physics/lowtran, `archive/TAPE1` (repository MIT; the AFGL source itself carries no licence text that a search found).
- AM1.5: pvlib 0.16.2 (BSD-3-Clause), whose file is copied from the NLR (formerly NREL) spreadsheet.
- CIE/D65: colour-science 0.4.7 (BSD-3-Clause), citing CVRL and CIE tables. CIE's own terms for the tables were not checked.
- CO2: github.com/datasets/co2-ppm (NOAA GML; public domain, acknowledge NOAA).
- RRTMG_LW: climt 0.31.0 (BSD). Used for checking only.
- Formulas read in secondary sources, not the papers: Berdahl-Martin 1984 and Li 2017 forms in the EnergyPlus repository (design/FY2020 and
  WeatherManager.cc); Prata in openAMUNDSEN; Brutsaert in pyTSEB. The w = 46.5 e/T used for Prata is also from openAMUNDSEN.

## Rebuild
`build_lowtran7.sh W`, `build_sky_tables.py W`, `validate_sky.py W`, then `check_rrtmg.py W/profiles.json` (Python 3.12 + climt), `build_solar_cie.py`.
