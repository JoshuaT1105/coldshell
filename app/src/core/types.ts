/** Sizes fixed by core/src/film.rs. */
export const NS = 145, NT = 111, NW = NS + NT, NTEMP = 41, NPW = 11, T0 = 220, DT = 4;

export type FillerId = 'calcite' | 'barite' | 'rutile' | 'glass' | 'iron';
/** Index = filler id in the Rust core. */
export const FILLER_IDS: FillerId[] = ['calcite', 'barite', 'rutile', 'glass', 'iron'];

export interface FillerAmount { id: FillerId; /** share of dry solids by volume, 0-1 */ share: number; /** median diameter by volume, um */ d50: number; /** geometric std */ sigma: number }
export interface Recipe {
  fillers: FillerAmount[];
  /** dry-film thickness, um */ thickness: number;
  /** void fraction; null = measured trend for lab paints, see defaultAir() */ air: number | null;
  /** solar reflectance of the roof underneath */ substrate: number;
  /** extra absorption index from shell organics at 0.4 um */ impurityK: number;
  /** 0 = clustered grains, 1 = perfectly dispersed; 0.5 is the setting used for validation */ order: number;
  /** textbook two-phase model, only for comparison */ ignoreVoids?: boolean;
}
export interface Film {
  /** solar reflectance as papers report it (0.28-2.5 um, normal incidence) */ rSolar: number;
  /** what the roof heat balance uses: 1 - mean of normal and hemispheric reflectance over 0.28-4 um */ solarAbs: number;
  /** 8-13 um normal emissivity */ window: number;
  /** sunlight passing through to the roof */ toRoof: number;
  /** spectra on Model.lam */ rNormal: Float64Array; rHemi: Float64Array;
  /** reduced scattering and absorption, 1/um (zeros if step > 1) */ musp: Float64Array; mua: Float64Array; nSurf: Float64Array;
}
/** One row per case; lw = measured downwelling long-wave W/m2, NaN = clear sky. */
export interface Weather { airC: number; sun: number; waterMm: number; wind: number; lw?: number }
/** Either a paint recipe or a plain opaque surface such as dark roofing. */
export type Surface = Recipe | { absorptance: number; emissivity: number };
export interface PhotonPath { fate: 'out' | 'absorbed' | 'roof'; /** x,y,z triplets in um, z grows downwards from the paint surface */ pts: Float64Array }
export interface Photons { reflected: number; absorbed: number; toRoof: number; paths: PhotonPath[] }
export interface ModelInfo { lam: Float64Array; sun: Float64Array; xyz: Float64Array; notes: Record<string, string> }

/** Void fraction measured on dry BaSO4-acrylic coatings (Alhammadi et al. 2026, arXiv:2609.34870): 0.272, 0.348, 0.438
 *  at 20, 40, 60 % pigment in solids. Linear fit, held inside the measured range of behaviour. */
export const defaultAir = (pvc: number) => Math.min(0.5, 0.186 + 0.417 * Math.max(0, pvc));
export const pvcOf = (r: Recipe) => r.fillers.reduce((s, f) => s + f.share, 0);
export const airOf = (r: Recipe) => r.air ?? defaultAir(pvcOf(r));
