/** Charts for the proof section. Every chart is drawn at its real pixel width and redrawn when that changes. */
import { h, s } from '../ui/dom.ts';
import { mm } from '../ui/recipe.ts';

export interface Sample { paint: 'calcite' | 'barite'; thickness: number; substrate: number; measured: number; predicted: number; low: number; high: number; textbook: number }
export interface Coating { name: string; air: number; thickness: number; model: number; textbook: number }
export interface FieldTest { label: string; quantity: 'drop' | 'power'; when: string; measured: number; atLeast: boolean; predicted: number; low: number; high: number; consistent: boolean; day: boolean; black: number | null }
export interface Knob { input: string; group: 'paint' | 'data' | 'weather'; low: string; high: string; dT: [number, number]; power: [number, number] }

const LABEL = 208;
const line = (x1: number, y1: number, x2: number, y2: number, c: string) => s('line', { x1, y1, x2, y2, class: c });
const text = (x: number, y: number, t: string, c = '', anchor = 'start') => s('text', { x, y, class: c, 'text-anchor': anchor }, t);
/** Measured value: an open ring. Model: a dot that fills the ring when the two agree. Textbook: a cross. */
export const ring = (x: number, y: number) => s('circle', { cx: x, cy: y, r: 8.5, class: 'm-ring' });
export const dot = (x: number, y: number) => s('circle', { cx: x, cy: y, r: 5, class: 'm-dot' });
export const cross = (x: number, y: number) => s('path', { d: `M${x - 5} ${y - 5}l10 10m0 -10l-10 10`, class: 'm-cross' });
export function key(...items: [('ring' | 'dot' | 'cross' | 'range' | 'g-paint' | 'g-data' | 'g-weather'), string][]) {
  const mark = { ring: () => ring(12, 11), dot: () => dot(12, 11), cross: () => cross(12, 11), range: () => s('rect', { x: 0, y: 6, width: 24, height: 10, rx: 5, class: 'm-range' }) } as Record<string, () => SVGElement>;
  return h('ul', { class: 'key' }, ...items.map(([m, t]) => h('li', {}, s('svg', { width: 24, height: 22, 'aria-hidden': 'true' }, mark[m] ? mark[m]() : s('rect', { x: 0, y: 5, width: 24, height: 12, rx: 3, class: m })), t)));
}
/** Calls draw(width) now and whenever the box changes width. */
export function responsive(label: string, draw: (w: number) => { height: number; nodes: SVGElement[] }) {
  const box = h('div', { class: 'chart' }); let w = 0;
  const redraw = () => { if (w < 60) return; const { height, nodes } = draw(w); const svg = s('svg', { width: w, height, viewBox: `0 0 ${w} ${height}`, role: 'img', 'aria-label': label }, ...nodes); box.replaceChildren(svg); };
  new ResizeObserver(e => { const n = Math.floor(e[0].contentRect.width); if (n !== w) { w = n; redraw(); } }).observe(box);
  return { el: box, redraw, label: (t: string) => { label = t; } };
}
const axis = (ticks: number[], X: (v: number) => number, y0: number, y1: number, f: (v: number) => string) => ticks.flatMap(t => [line(X(t), y0, X(t), y1, 'grid'), text(X(t), y1 + 18, f(t), 'tick', 'middle')]);
const pc = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;

/** The picture on the page: eight rows, thin coats to thick. A pale line runs from each ring to its cross, so a miss is a length. The dots start where the textbook model puts them and slide to ours once. */
export function eight(rows: Sample[]) {
  return (w: number) => {
    const wide = w >= 620, left = wide ? 150 : 8, right = wide ? 90 : 14, rh = wide ? 42 : 48, a = .5, b = 1, out: SVGElement[] = [], marks: SVGElement[] = []; let n1 = 0;
    const X = (v: number) => left + (v - a) / (b - a) * (w - left - right); let y = 0, n = 0;
    (['calcite', 'barite'] as const).forEach((p, g) => {
      y += g ? 40 : 0; const name = p === 'calcite' ? 'Calcium carbonate paint' : 'Barium sulfate paint', what = p === 'calcite' ? 'the same mineral as eggshell' : 'a white powder used in lab paints'; y += 20; marks.push(text(0, y, name, 'group'), ...(wide ? [] : [text(0, y + 21, what, 'coat')])); if (wide) marks[marks.length - 1].append(s('tspan', { dx: 12, class: 'coat' }, what)); y += wide ? 12 : 26;
      if (!g && wide) y += 16;
      for (const r of rows.filter(q => q.paint === p)) {
        y += rh; const c = wide ? y - 12 : y - 4, x = X(r.predicted), d = dot(x, c), m = ring(X(r.measured), c); d.setAttribute('r', wide ? '7' : '6'); if (wide) m.setAttribute('r', '11'); d.setAttribute('style', `--from:${(X(r.textbook) - x).toFixed(1)}px;--n:${n++}`);
        if (wide && !n1++) marks.push(text(X(r.textbook), c - 20, 'Textbook model', 'name', 'middle'), text(X(r.measured) + 6, c - 20, 'Measured', 'name', 'end'), text(x - 8, c - 20, 'Our model', 'name ours'));
        marks.push(text(0, wide ? c + 5 : c - 16, `${(r.thickness / 1000).toFixed(2)} mm thick`, 'coat'), line(left, c, w - right, c, 'rail'), line(X(r.textbook), c, X(r.measured), c, 'gap'), cross(X(r.textbook), c), m, d);
      }
    });
    const end = y + 14, ticks = wide ? [.5, .6, .7, .8, .9, 1] : [.5, .75, 1];
    out.push(...ticks.map(t => text(X(t), end + 20, `${Math.round(t * 100)}%`, 'tick', t === 1 && !wide ? 'end' : t === .5 && !wide ? 'start' : 'middle')), text((left + w - right) / 2, end + 50, 'Share of sunlight sent back', 'name', 'middle'));
    return { height: end + 58, nodes: [...marks, ...out] };
  };
}

export function reflectance(rows: Sample[], live: () => number[], close: () => boolean) {
  return (w: number) => {
    const wide = w >= 620, left = wide ? 122 : 10, right = wide ? 170 : 12, rh = wide ? 31 : 50, [a, b] = close() ? [.86, 1] : [.4, 1];
    const X = (v: number) => left + (Math.max(a, Math.min(b, v)) - a) / (b - a) * (w - left - right), out: SVGElement[] = [], now = live(); let y = 24;
    const top = y;
    const marks: SVGElement[] = [], c1 = w - 92, c2 = w - 12;
    (['calcite', 'barite'] as const).forEach((p, g) => {
      y += g ? 46 : 0;
      marks.push(text(0, y, (p === 'calcite' ? 'Calcium carbonate paint, Li 2020' : 'Barium sulfate paint, Li 2021').replace(wide ? '' : ' paint', ''), 'group'));
      if (wide) { if (!g) marks.push(text(c1, y, 'measured', 'tick', 'end'), text(c2, y, 'model', 'tick', 'end')); } else if (!g) { if (w < 330) y += 22; marks.push(text(w - 2, y, 'measured, model', 'tick', 'end')); }
      y += wide ? 12 : 8;
      rows.forEach((r, i) => {
        if (r.paint !== p) return;
        y += rh; const c = wide ? y - 8 : y - 2, m = now[i], name = `${mm(r.thickness)} thick`;
        if (wide) marks.push(text(0, c + 5, name, 'lab'), text(c1, c + 5, pc(r.measured), 'val', 'end'), text(c2, c + 5, pc(m), 'val model', 'end'));
        else marks.push(text(0, c - 15, name, 'lab'), text(w - 2, c - 15, `${pc(r.measured)}, ${pc(m)}`, 'val', 'end'));
        marks.push(line(left, c, w - right, c, 'row'), s('rect', { x: X(r.low) - 5, y: c - 5, width: X(r.high) - X(r.low) + 10, height: 10, rx: 5, class: 'm-range' }));
        if (r.textbook >= a) marks.push(cross(X(r.textbook), c));
        marks.push(ring(X(r.measured), c), m >= a ? dot(X(m), c) : s('path', { d: `M${left + 9} ${c - 6}l-9 6l9 6z`, class: 'm-dot' }));
      });
    });
    const end = y + 14; out.push(...axis(close() ? [.88, .92, .96, 1] : [.4, .5, .6, .7, .8, .9, 1], X, top + 6, end, v => `${Math.round(v * 100)}%`), ...marks, text(left, end + 40, close() ? 'Share of sunlight sent back. The textbook values are off to the left.' : 'Share of sunlight sent back', 'tick'));
    return { height: end + 48, nodes: out };
  };
}

export function scattering(rows: Coating[]) {
  return (w: number) => {
    const wide = w >= 620, left = wide ? LABEL : 8, right = wide ? 20 : 12, rh = wide ? 36 : 52, X = (v: number) => left + (Math.log10(v) + 1) / 2 * (w - left - right), out: SVGElement[] = []; let y = 26;
    const marks: SVGElement[] = []; const words = (n: string) => n.replace('BaSO4', 'Barium sulfate').replace('TiO2', 'Titanium dioxide').replace(/ (\d+%)/, ', $1');
    for (const r of [...rows].sort((a, b) => a.model - b.model)) {
      y += rh; const c = y - 10; marks.push(line(left, c, w - right, c, 'row'), line(X(1), c, X(r.model), c, 'stem'), cross(X(r.textbook), c), dot(X(r.model), c));
      marks.push(text(0, wide ? c + 5 : c - 16, words(r.name), 'lab'));
      const side = r.model < 1 ? -1 : 1; marks.push(wide ? text(X(r.model) + side * 12, c - 9, `×${r.model.toFixed(1)}`, 'val', side < 0 ? 'end' : 'start') : text(w - 2, c - 16, `×${r.model.toFixed(1)}`, 'val', 'end'));
    }
    const end = y + 8, f = (v: number) => v === 1 ? 'exact' : v < 1 ? `÷${Math.round(1 / v)}` : `×${v}`;
    out.push(...axis([.1, .2, .5, 1, 2, 5, 10], X, 30, end, f), line(X(1), 24, X(1), end, 'zero'), text(X(1) - 10, 16, 'model too weak', 'tick', 'end'), text(X(1) + 10, 16, 'model too strong', 'tick'), ...marks);
    return { height: end + 28, nodes: out };
  };
}

export function field(rows: FieldTest[], quantity: 'drop' | 'power', fmt: (v: number) => string, ticks: () => { v: number; t: string }[], unit: (wide: boolean) => string) {
  return (w: number) => {
    const wide = w >= 620, tiny = w < 330, left = wide ? 320 : 8, right = wide ? 200 : 12, rh = wide ? 45 : tiny ? 92 : 74, max = quantity === 'drop' ? 14 : 140, X = (v: number) => left + v / max * (w - left - right), marks: SVGElement[] = []; let y = 0;
    for (const r of rows.filter(q => q.quantity === quantity)) {
      y += rh; const c = wide ? y - 20 : y - 14, said = `${r.atLeast ? 'at least ' : ''}${fmt(r.measured)}`, v = r.consistent ? 'fits' : 'misses', [what, rest] = r.label.replace('BaSO4', 'Barium sulfate').replace('CaCO3', 'Calcium carbonate').split(/, (.*)/s), where = rest.split(',')[0], when = r.when.split(';')[0];
      if (wide) marks.push(text(0, c - 2, what, 'lab'), text(0, c + 17, `${where}: ${when}`, 'tick'), text(w - right + 14, c + 5, said, 'val'), text(w, c + 5, v, r.consistent ? 'fit' : 'miss', 'end'));
      else marks.push(text(0, c - (tiny ? 54 : 36), `${what}, ${where}`, 'lab'), text(0, c - (tiny ? 35 : 17), when, 'tick'), text(tiny ? 0 : w - 2, c - 17, `${said}, ${v}`, r.consistent ? 'fit' : 'miss', tiny ? 'start' : 'end'));
      marks.push(line(left, c, w - right, c, 'row'), s('rect', { x: X(r.low), y: c - 6, width: Math.max(3, X(r.high) - X(r.low)), height: 12, rx: 6, class: 'm-range' }), line(X(r.predicted), c - 9, X(r.predicted), c + 9, 'mid'), ring(X(r.measured), c));
      if (r.atLeast) marks.push(s('path', { d: `M${X(r.measured) + 9} ${c}h14m-5 -5l5 5l-5 5`, class: 'm-more' }));
    }
    const end = y + 4; return { height: end + 44, nodes: [...ticks().flatMap(t => [line(X(t.v), 8, X(t.v), end, 'grid'), text(X(t.v), end + 18, t.t, 'tick', 'middle')]), ...marks, text(left, end + 38, unit(wide), 'tick')] };
  };
}

export function tornado(rows: Knob[], base: number, ticks: () => { v: number; t: string }[]) {
  return (w: number) => {
    const plain = (t: string) => t.replace('Shell residue', 'Shell colour').replace('none', 'pure white'), size = (t: string) => t.replace(/^(\d+) µm$/, (_, v) => mm(+v));
    const wide = w >= 620, left = wide ? LABEL + 128 : 74, right = wide ? 128 : 92, rh = wide ? 32 : 50, lo = -8, hi = -2, X = (v: number) => left + (v - lo) / (hi - lo) * (w - left - right), marks: SVGElement[] = []; let y = 14;
    for (const r of rows) {
      y += rh; const c = y - 9, a = X(r.dT[0]), b = X(r.dT[1]), L = Math.min(a, b), R = Math.max(a, b), ends = [r.low, r.high].map(r.input === 'Shell residue' ? plain : size), [lt, rt] = a <= b ? ends : [ends[1], ends[0]];
      marks.push(text(0, wide ? c + 5 : c - 15, plain(r.input).replace(' um', ' µm').replace(/ \(order.*\)/, '').replace('Air voids', 'Trapped air').replace('Sky heat flux', 'Heat from the sky').replace('Dry thickness', 'Thickness when dry').replace('Calcite absorption', 'Light soaked up by shell').replace('Binder absorption', 'Light soaked up by binder').replace('Eggshell share of solids', 'Share of eggshell'), 'lab'), s('rect', { x: L, y: c - 8, width: Math.max(2, R - L), height: 16, rx: 2, class: `g-${r.group}` }), text(L - 7, c + 5, lt, 'tick', 'end'), text(R + 7, c + 5, rt, 'tick'));
    }
    const end = y + 6; return { height: end + 48, nodes: [...ticks().flatMap(t => [line(X(-t.v), 16, X(-t.v), end, 'grid'), text(X(-t.v), end + 18, t.t, 'tick', 'middle')]), line(X(base), 10, X(base), end, 'zero'), ...marks, text(wide ? X(-8) : 0, end + 40, 'colder than the air at summer noon', 'tick')] };
  };
}

/** Three small pictures for the limits: what we assumed in front, what a real roof might bring behind it. */
const pic = (...kids: SVGElement[]) => s('svg', { viewBox: '0 0 168 96', 'aria-hidden': 'true' }, ...kids);
const EGG = 'M0-46C22-46 36-11 36 10A36 36 0 0 1-36 10C-36-11-22-46 0-46Z';
export const eggs = () => pic(s('path', { d: EGG, transform: 'translate(106 48)', fill: '#c48f63' }), s('path', { d: EGG, transform: 'translate(62 48)', fill: '#fff', stroke: 'var(--ink)', 'stroke-width': 2.5 }));
/** Two pieces of the coat cut open, one full of air pockets and one with few. */
export const pores = () => {
  const many = [[14, 16, 7], [33, 12, 5], [52, 18, 8], [23, 33, 6], [42, 36, 7], [61, 38, 5], [13, 50, 6], [31, 54, 8], [53, 57, 7], [19, 69, 5], [41, 71, 5], [62, 71, 5]], few = [[20, 20, 5], [50, 34, 6], [27, 58, 5]];
  const block = (x: number, y: number, holes: number[][], solid: string, air: string, line = 'none') => s('g', { transform: `translate(${x} ${y})` }, s('rect', { width: 74, height: 82, rx: 10, fill: solid, stroke: line, 'stroke-width': 2.5 }), ...holes.map(([cx, cy, r]) => s('circle', { cx, cy, r, fill: air })));
  return pic(block(86, 12, few, '#c3cbdb', '#fff'), block(16, 2, many, '#fff', 'var(--horizon)', 'var(--ink)'));
};
/** A clean piece of tiled roof in front of a dirty one. */
export const tiles = () => {
  const rows = (line: string) => s('path', { d: [0, 1, 2].map(r => { const y = 20 + r * 24, x = r % 2 ? -12.3 : 0; return `M${x} ${y}` + 'a12.3 12.3 0 0 0 24.6 0'.repeat(r % 2 ? 4 : 3); }).join(''), fill: 'none', stroke: line, 'stroke-width': 2.2 });
  const roof = (x: number, y: number, id: string, fill: string, line: string, edge: string, ...dirt: SVGElement[]) => s('g', { transform: `translate(${x} ${y})` }, s('clipPath', { id }, s('rect', { width: 74, height: 82, rx: 10 })), s('rect', { width: 74, height: 82, rx: 10, fill }), s('g', { 'clip-path': `url(#${id})` }, ...dirt, rows(line)), s('rect', { width: 74, height: 82, rx: 10, fill: 'none', stroke: edge, 'stroke-width': 2.5 }));
  const dirt = [[30, 2, 15], [58, 30, 17], [26, 52, 12], [66, 74, 14], [36, 84, 11]].map(([cx, cy, r]) => s('circle', { cx, cy, r, fill: '#a09b7e' }));
  return pic(roof(86, 12, 'tile-old', '#cdc9b4', '#8b8668', 'none', ...dirt), roof(16, 2, 'tile-new', '#fff', '#b9c4d6', 'var(--ink)'));
};
