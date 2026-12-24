/** Plain-text design sheet for one recipe. No DOM. */
import { airOf, pvcOf, type Film, type Recipe } from '../core/types.ts';
import { BASIS, DENSITY, FACTOR, footprint, mass, parts, solids, type PartId } from './search-model.ts';

export const NAMES: Record<PartId, string> = { calcite: 'Eggshell (calcite)', glass: 'Waste glass', rutile: 'Titanium dioxide', barite: 'Barium sulfate', iron: 'Iron oxide', acrylic: 'Acrylic binder' };
export interface SpecInput {
  recipe: Recipe; version: string; link: string;
  /** how much warmer than the model a real cooling film ran at peak sun, in the reader's unit */ noonGap: string;
  /** solved with the validation setting, with fully clustered grains and with perfectly dispersed grains */
  film: [Film, Film, Film];
  scenes: { name: string; air: string; sun: number; water: number; wind: number; /** already in the reader's unit */ temps: [string, string, string]; gaps: [string, string, string]; power: [number, number, number] }[];
}
const pad = (s: string, n: number) => s.padEnd(n), num = (s: string, n: number) => s.padStart(n);
function wrap(t: string, n = 76, indent = '') { const out: string[] = []; let l = indent; for (const w of t.split(' ')) { if ((l + w).length > n && l.trim()) { out.push(l.trimEnd()); l = indent; } l += `${w} `; } out.push(l.trimEnd()); return out.join('\n'); }

export function specSheet(q: SpecInput): string {
  const r = q.recipe, air = airOf(r), ps = parts(r), foot = footprint(r), lo = footprint(r, f => f.lo), hi = footprint(r, f => f.hi), o: string[] = [];
  const h = (t: string) => o.push('', t, '-'.repeat(t.length)), pc = (v: number) => `${(100 * v).toFixed(1)}%`, w = (v: number) => v.toFixed(0);
  const total = ps.reduce((s, p) => s + p.grams, 0);
  o.push('COLDSHELL PAINT DESIGN SHEET', '============================', '',
    wrap('This is a simulated design, not a tested product. No paint was made or measured. It lists what the dry film would hold and what the model predicts. It is not a method for making paint.'));
  h('Dry film');
  o.push(`${pad('Thickness', 34)}${r.thickness} µm`, `${pad('Air voids in the film', 34)}${pc(air)}${r.air === null ? ' (trend measured on barium sulfate paint)' : ' (set by hand)'}`,
    `${pad('Filler share of solids by volume', 34)}${pc(pvcOf(r))}`, `${pad('Dry solids per m2', 34)}${(solids(r) * 1000).toFixed(0)} ml`, `${pad('Dry weight per m2', 34)}${mass(r).toFixed(3)} kg`,
    `${pad('Roof underneath reflects', 34)}${pc(r.substrate)} of sunlight`);
  if (r.fillers.some(f => f.id === 'calcite' && f.share > 0)) o.push(`${pad('Extra absorption, shell residue', 34)}k = ${r.impurityK.toExponential(1)} at 0.4 µm`);
  h('What it is made of');
  o.push(`${pad('Material', 21)}${num('of solids', 10)}${num('of film', 9)}${num('of weight', 11)}${num('g per m2', 10)}  grain size`, `${pad('', 21)}${num('by volume', 10)}${num('by vol.', 9)}`);
  for (const p of ps) o.push(`${pad(NAMES[p.id], 21)}${num(pc(p.share), 10)}${num(pc(p.share * (1 - air)), 9)}${num(pc(p.grams / total), 11)}${num(p.grams.toFixed(1), 10)}  ${p.d50 ? `${p.d50} µm median, spread ${r.fillers.find(f => f.id === p.id)!.sigma}` : ''}`);
  o.push('', wrap(`Densities used, g/cm3 (standard handbook values): ${ps.map(p => `${NAMES[p.id].toLowerCase()} ${DENSITY[p.id]}`).join(', ')}.`), wrap('Grain spread is the geometric standard deviation; median is by volume.'));
  h('Predicted optics');
  const [f, a, b] = q.film, rng = (g: (x: Film) => number) => { const v = [g(a), g(b), g(f)]; return `(${pc(Math.min(...v))} to ${pc(Math.max(...v))})`; };
  o.push(`${pad('Sunlight reflected (0.28-2.5 µm)', 34)}${pc(f.rSolar)} ${rng(x => x.rSolar)}`, `${pad('Sunlight absorbed or let through', 34)}${pc(f.solarAbs)} ${rng(x => x.solarAbs)}`,
    `${pad('Emissivity, 8-13 µm sky window', 34)}${pc(f.window)} ${rng(x => x.window)}`, `${pad('Sunlight reaching the roof', 34)}${pc(f.toRoof)} ${rng(x => x.toRoof)}`);
  o.push('', wrap('The first line is for light from straight above. The second averages light from every direction, so the two can add up to slightly more than 100%.'));
  h('Predicted temperature on an insulated roof, clear sky');
  o.push(`${pad('Weather', 16)}${num('air', 9)}${num('surface', 10)}${num('against air', 13)}  cooling power at air temperature`);
  for (const s of q.scenes) o.push(`${pad(s.name, 16)}${num(s.air, 9)}${num(s.temps[0], 10)}${num(s.gaps[0], 13)}  ${w(s.power[0])} W/m2 (${w(Math.min(...s.power))} to ${w(Math.max(...s.power))})`, `${pad('', 11)}${pad(`sun ${s.sun} W/m2, water vapour ${s.water} mm, wind ${s.wind} m/s`, 50)}`);
  h('Uncertainty');
  o.push(wrap('Ranges in brackets come from solving the same recipe twice more: once with grains fully clustered (order 0) and once with grains perfectly dispersed (order 1). The main figure uses order 0.5, the setting used to check the model. The brackets do not cover other unknowns: the amount of air in the film, grain shape, dirt, ageing or cloudy weather.'), '', wrap(`Outdoors at peak sun, a real cooling film ran about ${q.noonGap} warmer than this model. The worst miss on a published paint was 2.7 points of reflectance.`));
  if (pvcOf(r) > 0.46 || r.fillers.some(f => f.id === 'rutile' && f.share > 0.35)) o.push('', wrap(`Durability: filler is ${pc(pvcOf(r))} of the solids. Paints made with calcium carbonate run short of binder at about 46 to 53%, and titanium dioxide paints at about 35 to 40%. Past that point paint scrubs off more easily. Test this first.`));
  if (r.fillers.some(f => f.id === 'rutile' && f.share > 0.3)) o.push('', wrap('Air content: the same study that gave the air trend found 62.5% air in paint with 60% titanium dioxide, more than the trend assumes. Treat this recipe as less certain.'));
  h('Material footprint');
  if (foot === null) o.push(wrap('Not shown. We found no footprint figure for at least one ingredient, and we do not guess.'));
  else {
    o.push(`${foot.toFixed(3)} kg CO2e per m2 (${lo!.toFixed(3)} to ${hi!.toFixed(3)} across the figures we found)`, '', 'Factors, kg CO2e per kg of material:');
    for (const p of ps) o.push(wrap(`${NAMES[p.id]}: ${BASIS[p.id as keyof typeof BASIS]}. Source: ${FACTOR[p.id]!.source}, ${FACTOR[p.id]!.url}`, 76, '  '));
    o.push('', wrap('Raw materials only. Water, additives, mixing, transport, application and end of life are left out. Finer milling of the shell would add to this.'));
  }
  h('Model');
  o.push(`Coldshell ${q.version}`, wrap('Mie scattering with a Percus-Yevick structure factor, binder and air blended as a host, adding-doubling through the film, a LOWTRAN7 clear sky and a steady heat balance.'), wrap('Checked against eight published reflectance values for barium sulfate and calcium carbonate acrylic paints; typical error below 1.5 points of solar reflectance.'));
  h('Sources');
  o.push(...['Li et al. 2020, calcium carbonate paint, https://arxiv.org/abs/2008.03372', 'Li et al. 2021, barium sulfate paint, https://arxiv.org/abs/2011.01161', 'Alhammadi et al. 2026, air voids in dry paint, https://arxiv.org/abs/2609.34870', 'Prog. Org. Coat. 2017, critical pigment volume, https://www.sciencedirect.com/science/article/abs/pii/S0300944017304174'].map(t => wrap(t, 76)));
  o.push('', `Open this recipe in the lab: ${q.link}`, '');
  return o.map(l => l.trimEnd()).join('\n');
}
