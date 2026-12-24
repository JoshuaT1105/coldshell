/** What a square metre of dry paint weighs and what making it emits. No DOM, so sections, workers and tests can share it.
 *  Factors match data/literature/facts.json. null = no trustworthy published figure: show "no data", never a default. */
import { airOf, pvcOf, type FillerId, type Recipe } from './types.ts';

export type Ingredient = FillerId | 'acrylic';
/** g/cm3 */
export const DENSITY: Record<Ingredient, number> = { calcite: 2.71, glass: 2.5, rutile: 4.23, barite: 4.48, iron: 5.25, acrylic: 1.18 };

export interface Factor { /** kg CO2e per kg: central, low, high */ mid: number; lo: number; hi: number; source: string; url: string; note: string }
export const FACTORS: Record<Ingredient, Factor | null> = {
  calcite: { mid: 0.07, lo: 0.07, hi: 0.07, source: 'Eggshell and Portland cement study', url: 'https://doi.org/10.1617/s11527-024-02478-9', note: 'Grinding only: washing, drying and very fine milling are not included. A second-hand estimate; we have not opened the paper. Its abstract puts shell slightly below limestone.' },
  glass: { mid: 0.06, lo: 0.06, hi: 0.06, source: 'Urban Mining CT Pozzotive EPD', url: 'https://www.astm.org/v3/assets/blt5eb0a2cb04534832/blt9ad41c6d438612e3/697b25c96d3eff9bd0feb2ab/1048.Urban_Mining_Pozzotive_EPD.pdf', note: 'Coarser grind than a paint filler needs.' },
  rutile: { mid: 4.93, lo: 4.93, hi: 9.34, source: 'TDMA industry average, quoted second-hand', url: 'https://lightsource.ai/m/categories/pigments-and-tio2', note: 'About 5; older reports go up to about 9.' },
  barite: null,
  iron: null,
  acrylic: { mid: 2.15, lo: 1.5, hi: 2.8, source: 'BASF and trade summaries', url: 'https://www.octima.it/wp-content/uploads/2025/06/8_Basf-MorselliKappen.pdf', note: 'Middle of a range of about 1.5 to 2.8. Some figures are for wet resin, so dry binder is probably higher.' },
};

/** Dry mass in kg per m2 of each ingredient. The film holds air, which weighs nothing here. */
export function dryMass(r: Recipe): { id: Ingredient; kg: number }[] {
  const solid = r.thickness * (1 - airOf(r)) * 1e-3; // um x g/cm3 -> kg/m2
  return [...r.fillers.filter(f => f.share > 0).map(f => ({ id: f.id as Ingredient, kg: solid * f.share * DENSITY[f.id] })), { id: 'acrylic' as const, kg: solid * (1 - pvcOf(r)) * DENSITY.acrylic }];
}
export interface Footprint { /** kg CO2e per m2, null if any ingredient has no figure */ mid: number | null; lo: number | null; hi: number | null; /** kg of dry paint per m2 */ mass: number; parts: { id: Ingredient; kg: number; co2: number | null }[]; missing: Ingredient[] }
export function footprint(r: Recipe): Footprint {
  const parts = dryMass(r).map(p => ({ ...p, co2: FACTORS[p.id] ? p.kg * FACTORS[p.id]!.mid : null }));
  const missing = parts.filter(p => !FACTORS[p.id]).map(p => p.id);
  const sum = (k: 'mid' | 'lo' | 'hi') => missing.length ? null : parts.reduce((s, p) => s + p.kg * FACTORS[p.id]![k], 0);
  return { mid: sum('mid'), lo: sum('lo'), hi: sum('hi'), mass: parts.reduce((s, p) => s + p.kg, 0), parts, missing };
}
