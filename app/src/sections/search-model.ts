/** What a square metre of paint weighs and costs the climate, and how the search writes a recipe as numbers. No DOM.
 *  Densities and footprint factors come from core/footprint.ts, so every section counts the same way. */
import { DENSITY, FACTORS as FACTOR, dryMass, type Factor, type Ingredient } from '../core/footprint.ts';
import { airOf, pvcOf, type Recipe } from '../core/types.ts';
import { DEFAULT } from '../store.ts';

export { DENSITY, FACTOR };
export type PartId = Ingredient;
/** Each factor in plain words, and how sure we are of it (data/literature/facts.json). */
export const BASIS: Record<'calcite' | 'glass' | 'rutile' | 'acrylic', string> = {
  calcite: 'about 0.07 for grinding to below 63 µm, without washing, drying or finer milling. A second-hand estimate; we have not opened the paper',
  glass: 'about 0.06 for ground bottle glass, coarser than the grains here',
  rutile: 'about 4.93, an industry average quoted second-hand; older reports go up to 9.34',
  acrylic: 'we use 2.15, the middle of about 1.5 to 2.8. Some of those figures are for wet resin, so dry binder is probably higher',
};

export interface Part { id: PartId; /** share of dry solids by volume */ share: number; /** g per m2 of roof */ grams: number; d50?: number }
/** Dry solids on one square metre, fillers first, binder last. */
export const parts = (r: Recipe): Part[] => dryMass(r).map(({ id, kg }) => { const f = r.fillers.find(q => q.id === id); return { id, share: f ? f.share : 1 - pvcOf(r), grams: kg * 1000, d50: f?.d50 }; });
/** Dry solids, litres per m2. */
export const solids = (r: Recipe) => r.thickness * 1e-3 * (1 - airOf(r));
/** Film mass, kg per m2. */
export const mass = (r: Recipe) => parts(r).reduce((s, p) => s + p.grams, 0) / 1000;
/** kg CO2e per m2, or null if any ingredient has no figure. `f` overrides which end of each range is used. */
export function footprint(r: Recipe, f: (q: Factor, id: PartId) => number = q => q.mid): number | null {
  let s = 0;
  for (const p of parts(r)) { const q = FACTOR[p.id]; if (!q) return null; s += p.grams / 1000 * f(q, p.id); }
  return s;
}
/** Smallest and largest saving of `a` against `b` when each range of figures is moved to either end, for both paints together. */
export function savingRange(a: Recipe, b: Recipe): [number, number] {
  const v: number[] = [];
  for (const ti of ['lo', 'hi'] as const) for (const ac of ['lo', 'hi'] as const) {
    const k = (q: Factor, id: PartId) => id === 'rutile' ? q[ti] : id === 'acrylic' ? q[ac] : q.mid;
    v.push(1 - footprint(a, k)! / footprint(b, k)!);
  }
  return [Math.min(...v), Math.max(...v)];
}
/** Footprint per kg of eggshell powder at which `a` would lose its advantage over `b`. */
export function breakEven(a: Recipe, b: Recipe): number | null {
  const kg = (parts(a).find(p => p.id === 'calcite')?.grams ?? 0) / 1000; if (!kg) return null;
  return (footprint(b)! - footprint(a)!) / kg + FACTOR.calcite!.mid;
}

/** How much less binder `a` holds than `b`, 0-1. A floor for the saving if the true binder figure is far above ours. */
export function lessBinder(a: Recipe, b: Recipe): number { const g = (r: Recipe) => parts(r).find(p => p.id === 'acrylic')!.grams; return 1 - g(a) / g(b); }

/** Search space. Genes, each 0-1: total filler, titanium dioxide's part of it, glass's part of the rest,
 *  three grain sizes (log scale), thickness (log scale). Every point in the box is a legal recipe. The outer 15% of
 *  each mixing gene means exactly none or all, so the search can leave an ingredient out instead of only shrinking it. */
export const SIZES = { calcite: [0.3, 5], glass: [0.3, 5], rutile: [0.15, 0.6] } as const;
export const THICK = [50, 600] as const;
/** Air voids were measured from 20% filler upwards, so the search does not go below that. */
export const MIN_FILL = 0.2;
export const VARS = 7;
/** Genes to a recipe rounded to steps a person could weigh out. Roof, shell residue and clustering come from `like`. */
export function toRecipe(x: number[], cap: number, like: Recipe): Recipe {
  const r: Recipe = { ...structuredClone(DEFAULT), substrate: like.substrate, impurityK: like.impurityK, order: like.order, air: null, thickness: 5 * Math.round((THICK[0] * (THICK[1] / THICK[0]) ** x[6]) / 5) };
  const log = (id: keyof typeof SIZES, u: number) => +(SIZES[id][0] * (SIZES[id][1] / SIZES[id][0]) ** u).toPrecision(2);
  const pct = (v: number) => Math.round(v * 200 + 1e-6) / 200, small = (v: number) => v < 0.01 ? 0 : v;
  const edge = (u: number) => Math.min(1, Math.max(0, (u - 0.15) / 0.7));
  const total = pct(MIN_FILL + edge(x[0]) * (cap - MIN_FILL)), ti = small(pct(total * edge(x[1]))), glass = small(pct((total - ti) * edge(x[2])));
  const mix = { calcite: [small(+(total - ti - glass).toFixed(3)), log('calcite', x[3]), 1.6], glass: [glass, log('glass', x[4]), 1.6], rutile: [ti, log('rutile', x[5]), 1.4] };
  r.fillers.forEach(f => { const m = mix[f.id as keyof typeof mix]; f.share = 0; if (m) [f.share, f.d50, f.sigma] = m; });
  return r;
}
