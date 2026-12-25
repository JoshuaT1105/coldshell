/** Paint tins cut open: the dry contents for one square metre of roof, all tins to one scale, with the numbers underneath. */
import { type Recipe } from '../core/types.ts';
import { h, s } from '../ui/dom.ts';
import { FILLERS, mm } from '../ui/recipe.ts';
import { footprint, mass, parts, solids, type PartId } from './search-model.ts';

const COLOR: Record<PartId, string> = { calcite: FILLERS.calcite.color, glass: FILLERS.glass.color, rutile: FILLERS.rutile.color, barite: FILLERS.barite.color, iron: FILLERS.iron.color, acrylic: '#fff' };
const LABEL: Record<PartId, string> = { calcite: 'Eggshell', glass: 'Waste glass', rutile: 'Titanium dioxide', barite: 'Barium sulfate', iron: 'Iron oxide', acrylic: 'Acrylic binder' };
const ORDER: PartId[] = ['rutile', 'barite', 'iron', 'glass', 'calcite', 'acrylic'];
export interface Column { title: string; r: Recipe; /** cooling power text, with its range */ power: string; range: string; main?: boolean }

/** One tin, `full` litres tall. */
function tin(r: Recipe, full: number, name: string) {
  const W = 116, H = 142, x0 = 8, x1 = W - 8, top = 30, base = H - 12, ry = 8, scale = (base - top - 10) / full, ps = parts(r), kids: SVGElement[] = [];
  let y = base;
  kids.push(s('path', { d: `M${x0 + 2} ${top}C${x0 + 6} -6 ${x1 - 6} -6 ${x1 - 2} ${top}`, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2 }));
  kids.push(s('path', { d: `M${x0} ${top}V${base}A${(x1 - x0) / 2} ${ry} 0 0 0 ${x1} ${base}V${top}Z`, fill: '#f3f6fb' }));
  for (const id of ORDER) {
    const p = ps.find(q => q.id === id); if (!p || p.share <= 0) continue;
    const d = p.share * solids(r) * scale, t = y - d, rx = (x1 - x0) / 2;
    kids.push(s('path', { d: `M${x0} ${t}V${y}A${rx} ${ry} 0 0 0 ${x1} ${y}V${t}A${rx} ${ry} 0 0 1 ${x0} ${t}Z`, fill: COLOR[id], stroke: 'var(--ink)', 'stroke-width': 1 }));
    y = t;
  }
  kids.push(s('ellipse', { cx: W / 2, cy: y, rx: (x1 - x0) / 2, ry, fill: '#fff', stroke: 'var(--ink)', 'stroke-width': 1 }));
  kids.push(s('path', { d: `M${x0} ${top}V${base}A${(x1 - x0) / 2} ${ry} 0 0 0 ${x1} ${base}V${top}`, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2.5 }), s('ellipse', { cx: W / 2, cy: top, rx: (x1 - x0) / 2 + 2, ry: ry + 1, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2.5 }));
  return s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${name}: ${ps.map(p => `${Math.round(p.share * 100)}% ${LABEL[p.id].toLowerCase()}`).join(', ')}, ${Math.round(solids(r) * 1000)} millilitres of dry solids per square metre` }, ...kids);
}
const g = (v: number) => v < 0.05 ? '0' : v < 10 ? v.toFixed(1) : String(Math.round(v));
export function tins(cols: Column[]): HTMLElement {
  const full = Math.max(0.3, ...cols.map(c => solids(c.r))), ps = cols.map(c => parts(c.r)), used = [...ORDER].reverse().filter(id => ps.some(p => p.some(q => q.id === id && q.share > 0)));
  const row = (name: Node | string, cells: (string | Node)[], cls = '') => h('tr', { class: cls }, h('th', { scope: 'row' }, name), ...cells.map((c, i) => h('td', { class: `n${cols[i].main ? ' main' : ''}` }, c)));
  return h('table', { class: 'tins' },
    h('caption', { class: 'vh' }, 'Dry contents of one square metre of paint, compared'),
    h('thead', {}, h('tr', {}, h('td', {}), ...cols.map(c => h('th', { scope: 'col', class: c.main ? 'main' : '' }, tin(c.r, full, c.title), h('span', {}, c.title))))),
    h('tbody', {},
      ...used.map(id => {
        const size = cols.map((_, i) => ps[i].find(p => p.id === id));
        return row(h('span', { class: 'mat' }, h('i', { style: `background:${COLOR[id]}` }), h('span', {}, LABEL[id], h('small', {}, size.some(p => p?.d50) ? 'share, grain size' : 'share'))), size.map(p => p && p.share > 0 ? h('span', {}, `${g(p.grams)} g`, h('small', {}, `${+(p.share * 100).toFixed(1)}%${p.d50 ? ', ' : ''}`, p.d50 ? h('span', { class: 'nb' }, `${p.d50.toFixed(2)}\u00a0µm`) : '')) : 'none'));
      }),
      row('Thickness when dry', cols.map(c => mm(Math.round(c.r.thickness)))),
      row('Dry weight', cols.map(c => `${Math.round(mass(c.r) * 1000)} g`), 'sum'),
      row('Carbon footprint, kg CO₂e', cols.map(c => { const f = footprint(c.r); return f === null ? 'no figure' : f.toFixed(2); }), 'sum'),
      row('Cooling power, when as warm as the air', cols.map(c => h('span', {}, c.power, h('small', {}, c.range))), 'sum')));
}
