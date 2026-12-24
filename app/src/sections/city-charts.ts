/** The two charts about the building: twelve months of saved cooling against extra heating, and one hot day under the roof. */
import { h, s } from '../ui/dom.ts';
import { MONTHS } from './city-map.ts';

const nice = (v: number) => { const p = 10 ** Math.floor(Math.log10(v)), q = v / p; return (q <= 1 ? 1 : q <= 2 ? 2 : q <= 5 ? 5 : 10) * p; };
const round = (v: number) => (Math.round(v) || 0).toLocaleString('en-US').replace('-', '\u2212');
/** Shared shell: an SVG redrawn at its real width, plus a readout line that pointer and arrow keys move through. */
function chart(label: string, n: number, draw: (w: number, sel: number) => { svg: Node[]; height: number; x0: number; step: number }, say: (i: number) => string) {
  const svg = s('svg', { 'aria-hidden': 'true' }), out = h('p', { class: 'say', 'aria-live': 'polite' }), box = h('div', { class: 'chart', tabindex: '0', role: 'group', 'aria-label': `${label} Arrow keys left and right step through it.` }, svg);
  let sel = 0, geo = { x0: 0, step: 1 }, ready = false;
  const render = () => { const w = box.clientWidth; if (!w || !ready) return; const d = draw(w, sel); geo = d; svg.setAttribute('width', String(w)); svg.setAttribute('height', String(d.height)); svg.replaceChildren(...d.svg); out.textContent = say(sel); };
  const pick = (e: PointerEvent) => { const i = Math.min(n - 1, Math.max(0, Math.floor((e.clientX - box.getBoundingClientRect().left - geo.x0) / geo.step))); if (i !== sel) { sel = i; render(); } };
  box.addEventListener('pointermove', pick); box.addEventListener('pointerdown', pick);
  box.addEventListener('keydown', e => { const v = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (v) { e.preventDefault(); sel = (sel + v + n) % n; render(); } });
  new ResizeObserver(render).observe(box);
  return { el: h('div', {}, box, out), update: (at?: number) => { ready = true; if (at !== undefined) sel = at; render(); } };
}
export function monthChart() {
  let up = new Float64Array(12), down = new Float64Array(12);
  const c = chart('Electricity per month.', 12, (w, sel) => {
    const H = 270, x0 = 44, top = 26, bot = 28, step = (w - x0) / 12, hi = Math.max(1, ...up, ...down.map(v => -v)), lo = Math.max(0, ...down, ...up.map(v => -v)), tick = nice((hi + lo) / 3.2);
    const y = (v: number) => top + (hi - v) / (hi + lo || 1) * (H - top - bot), k: Node[] = [];
    k.push(s('rect', { x: x0 + sel * step, y: top - 6, width: step, height: H - top - bot + 12, class: 'hit' }));
    for (let v = -Math.floor(lo / tick) * tick; v <= hi + 1e-6; v += tick) k.push(s('line', { x1: x0, x2: w, y1: y(v), y2: y(v), class: Math.abs(v) < 1e-6 ? 'zero' : 'grid' }), s('text', { x: x0 - 8, y: y(v) + 5, 'text-anchor': 'end' }, round(v)));
    const bw = Math.min(26, step - 4);
    for (let m = 0; m < 12; m++) {
      const x = x0 + (m + .5) * step - bw / 2;
      for (const [v, cl] of [[up[m], 'save'], [-down[m], 'cost']] as [number, string][]) if (Math.abs(v) > (hi + lo) / 400) k.push(s('rect', { x, y: Math.min(y(0), y(v)), width: bw, height: Math.max(1, Math.abs(y(v) - y(0))), class: cl }));
      k.push(s('text', { x: x + bw / 2, y: H - 6, 'text-anchor': 'middle', class: m === sel ? 'sel' : '' }, step > 34 ? MONTHS[m].slice(0, 3) : MONTHS[m][0]));
    }
    return { svg: k, height: H, x0, step };
  }, m => `${MONTHS[m]}: ${up[m] < -.5 ? `${round(-up[m])} kWh more cooling` : `${round(up[m])} kWh of cooling saved`}, ${down[m] < -.5 ? `${round(-down[m])} kWh less heating` : `${round(down[m])} kWh of extra heating`}.`);
  return { el: c.el, set: (a: Float64Array, b: Float64Array) => { up = a as Float64Array<ArrayBuffer>; down = b as Float64Array<ArrayBuffer>; const net = Array.from(a, (v, i) => Math.abs(v - b[i])); c.update(net.indexOf(Math.max(...net))); } };
}
export interface Line { name: string; cls: string; v: Float64Array }
export function dayChart(temp: (c: number, d?: number) => string, tick: (c: number) => string, clock: (h: number) => string) {
  let lines: Line[] = [];
  const c = chart('Average day under the roof.', 24, (w, sel) => {
    const H = 270, x0 = 44, top = 26, bot = 28, step = (w - x0) / 24, all = lines.flatMap(l => Array.from(l.v)), lo = Math.floor(Math.min(...all) / 5) * 5, hi = Math.ceil(Math.max(...all) / 5) * 5, by = hi - lo > 45 ? 20 : hi - lo > 22 ? 10 : 5;
    const y = (v: number) => top + (hi - v) / (hi - lo || 1) * (H - top - bot), x = (i: number) => x0 + (i + .5) * step, k: Node[] = [];
    for (let v = Math.ceil(lo / by) * by; v <= hi; v += by) k.push(s('line', { x1: x0, x2: w, y1: y(v), y2: y(v), class: 'grid' }), s('text', { x: x0 - 8, y: y(v) + 5, 'text-anchor': 'end' }, tick(v)));
    k.push(s('line', { x1: x(sel), x2: x(sel), y1: top, y2: H - bot, class: 'hair' }));
    for (const l of lines) k.push(s('polyline', { points: Array.from(l.v, (v, i) => `${x(i)},${y(v)}`).join(' '), class: `ln ${l.cls}` }), s('circle', { cx: x(sel), cy: y(l.v[sel]), r: 5, class: `pt ${l.cls}` }));
    // names sit at the lines' early afternoon, pushed apart so that they never touch
    const at = 13, tags = lines.map(l => ({ l, y: y(l.v[at]) - 10 })).sort((a, b) => a.y - b.y); tags.forEach((t, i) => { if (i) t.y = Math.max(t.y, tags[i - 1].y + 19); });
    const last = tags[tags.length - 1]; if (last && last.y > y(last.l.v[at]) - 10) last.y = Math.max(last.y, y(last.l.v[at]) + 20);
    for (const t of tags) k.push(s('text', { x: x(at), y: t.y, 'text-anchor': 'middle', class: 'name' }, t.l.name));
    for (const t of [0, 6, 12, 18]) k.push(s('text', { x: t ? x(t) : x0, y: H - 6, 'text-anchor': t ? 'middle' : 'start' }, clock(t)));
    return { svg: k, height: H, x0, step };
  }, i => `${clock(i)}: ${lines.map(l => `${l.name.toLowerCase()} ${temp(l.v[i], 0)}`).join(', ')}.`.replace(/^./, q => q.toUpperCase()));
  return { el: c.el, set: (l: Line[]) => { lines = l; const g = Array.from(l[0].v, (v, i) => Math.abs(v - l[1].v[i])); c.update(g.indexOf(Math.max(...g))); }, redraw: () => { if (lines.length) c.update(); } };
}
export interface Path { name: string; cls: string; pts: [number, number][] }
/** Reflectance over ten years of upkeep. The readout gives each paint's average for one year. */
export function decadeChart() {
  let lines: Path[] = [];
  const mean = (p: [number, number][], y: number) => { let sum = 0; for (let i = 1; i < p.length; i++) if (p[i - 1][0] >= y - 1e-9 && p[i][0] <= y + 1 + 1e-9) sum += (p[i][0] - p[i - 1][0]) * (p[i][1] + p[i - 1][1]) / 2; return sum; };
  const c = chart('Sunlight reflected over ten years.', 10, (w, sel) => {
    const H = 270, x0 = 48, top = 18, bot = 28, step = (w - x0 - 8) / 10, all = lines.flatMap(l => l.pts.map(p => p[1])), lo = Math.floor(Math.min(...all) * 10 - 1e-9) / 10, hi = Math.min(1, Math.ceil(Math.max(...all) * 10) / 10);
    const y = (v: number) => top + (hi - v) / (hi - lo || 1) * (H - top - bot), x = (t: number) => x0 + t * step, k: Node[] = [s('rect', { x: x(sel), y: top, width: step, height: H - top - bot, class: 'hit' })];
    for (let v = Math.round(lo * 10); v <= Math.round(hi * 10); v++) k.push(s('line', { x1: x0, x2: x(10), y1: y(v / 10), y2: y(v / 10), class: 'grid' }), s('text', { x: x0 - 8, y: y(v / 10) + 5, 'text-anchor': 'end' }, `${v * 10}%`));
    for (const l of [...lines].reverse()) k.push(s('polyline', { points: l.pts.map(p => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' '), class: `ln ${l.cls}` }));
    for (const t of [0, 2, 4, 6, 8, 10]) k.push(s('text', { x: x(t), y: H - 6, 'text-anchor': t === 10 ? 'end' : t ? 'middle' : 'start' }, t ? String(t) : 'Year 0'));
    return { svg: k, height: H, x0, step };
  }, i => `Average sunlight reflected in year ${i + 1}: ${lines.map(l => `${l.name} ${Math.round(mean(l.pts, i) * 100)}%`).join(', ')}.`);
  return { el: c.el, set: (l: Path[]) => { lines = l; c.update(); } };
}
