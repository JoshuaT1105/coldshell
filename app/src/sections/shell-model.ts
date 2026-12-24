/** Sums for the shell section: eggs per roof, what the filler costs, how many coats. No DOM, so tests can use it. */
import { dryMass, FACTORS } from '../core/footprint.ts';
import type { FillerId, Recipe } from '../core/types.ts';

/** data/literature/facts.json: eggshell_mass_share, eggshell_waste_industrial, price_tio2, price_caco3, co2_gcc_ultrafine. */
export const EGG_G = 60, SHELL_SHARE = .1, SHELL_G = EGG_G * SHELL_SHARE, ROOF_M2 = 100, WASTE_KG = 2.3e9;
export const TIO2_USD = 3.2, LIME_USD: [number, number] = [.2, .35], LIME_CO2 = .054;
export const COAT_UM = 75, COATS = Array.from({ length: 10 }, (_, i) => i + 1);

const kgOf = (r: Recipe, id: FillerId) => (dryMass(r).find(p => p.id === id)?.kg ?? 0) * ROOF_M2;
export const shellKg = (r: Recipe) => kgOf(r, 'calcite');
export const eggs = (r: Recipe) => Math.round(shellKg(r) * 1000 / SHELL_G);
export const roofsPerYear = (r: Recipe) => WASTE_KG / shellKg(r);
/** Rounded to a number of figures, with thousands commas. */
export const about = (v: number, figures = 2) => v > 0 ? Number(v.toPrecision(figures)).toLocaleString('en-US') : '0';

/** Weight, cost and carbon of the filler in one roof: our shell, the same coat in limestone, and ordinary white paint. */
export function bill(r: Recipe, white: Recipe) {
  const shell = shellKg(r), ti = kgOf(white, 'rutile'), co2 = (q: Recipe) => dryMass(q).reduce((s, p) => s + p.kg * (FACTORS[p.id]?.mid ?? NaN), 0) * ROOF_M2;
  return {
    shell: { kg: shell, co2: shell * FACTORS.calcite!.mid },
    lime: { kg: shell, co2: shell * LIME_CO2, usd: LIME_USD.map(p => p * shell) as [number, number] },
    tio2: { kg: ti, co2: ti * FACTORS.rutile!.mid, co2High: ti * FACTORS.rutile!.hi, usd: ti * TIO2_USD },
    /** whole dry coat, binder included; NaN when an ingredient has no published figure */
    coat: { ours: co2(r), white: co2(white) },
  };
}

/** First number of coats that ends up colder than the air, by the model and with `gap` degC added. 0 = none of the ten. */
export const coatsNeeded = (d: number[], gap: number) => ({ model: d.findIndex(v => v < 0) + 1, safe: d.findIndex(v => v + gap < 0) + 1 });
/** Roof against air for a thickness between two whole coats. The curve is close to a straight line in 1/thickness. */
export function between(d: number[], um: number) {
  const n = Math.max(1, Math.min(d.length, um / COAT_UM)), i = Math.min(d.length - 1, Math.floor(n)), a = 1 / i, b = 1 / (i + 1);
  return d[i - 1] + (d[i] - d[i - 1]) * (1 / n - a) / (b - a);
}

/** Shell residue levels to try, as log10 of the absorption index. */
export const DARKNESS = [-9, -6.2, -5.4, -4.8, -4.3, -3.8, -3.4, -3];
export interface Shade { logK: number; r: number; d: number }
/** The shell residue, and roof against air, at which a coat reflects `r`. null = even the cleanest shell falls short. */
export function matchShade(sweep: Shade[], r: number): Shade | null {
  for (let i = 1; i < sweep.length; i++) {
    const a = sweep[i - 1], b = sweep[i]; if (r > a.r) return null;
    if (r >= b.r) { const t = (a.r - r) / (a.r - b.r || 1); return { logK: a.logK + t * (b.logK - a.logK), r, d: a.d + t * (b.d - a.d) }; }
  }
  return null;
}

/** Real sizes in metres. 30 eggs to a tray, 6 across and 5 up. A 57 x 44 mm egg weighs about 60 g. */
export const EGG = { w: .044, h: .057, dx: .047, dy: .06 }, TRAY = { cols: 6, rows: 5, n: 30, w: 6 * .047 + .016, h: 5 * .06 + .016 }, PERSON = { h: 1.7, room: 1.15 };
export interface Wall { /** px per metre */ scale: number; rows: number; cols: number }
const wall = (trays: number, rows: number, W: number, H: number): Wall => { const cols = Math.ceil(trays / rows); return { rows, cols, scale: Math.min(W / (cols * TRAY.w + PERSON.room), H / Math.max(rows * TRAY.h, PERSON.h + .06)) }; };
const best = (trays: number, W: number, H: number) => { let b = wall(trays, 1, W, H); for (let r = 2; r <= 60; r++) { const c = wall(trays, r, W, H); if (c.scale > b.scale) b = c; } return b; };
/** The wall is drawn at one scale up to `ref` eggs and shrinks to fit beyond that; the person shrinks with it. */
export function fitWall(n: number, ref: number, W: number, H: number): Wall {
  const home = best(Math.ceil(ref / TRAY.n), W, H), trays = Math.ceil(n / TRAY.n);
  if (trays <= home.rows * home.cols) return { ...home, cols: Math.ceil(trays / home.rows) };
  return best(trays, W, H);
}
/** Round axis limits and step that take in lo, hi and zero. */
export function plan(lo: number, hi: number) {
  const span = Math.max(hi, 0) - Math.min(lo, 0), step = [1, 2, 5, 10, 20, 50].find(q => span / q <= 6) ?? 100;
  return { step, lo: Math.floor(Math.min(lo, 0) / step + 1e-9) * step, hi: Math.ceil(Math.max(hi, 0) / step - 1e-9) * step };
}
