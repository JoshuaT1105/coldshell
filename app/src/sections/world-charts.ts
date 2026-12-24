/** Two small SVG charts under the globe. Each is redrawn at the width it is given. */
import { h, s } from '../ui/dom.ts';
import { solarOf, atHour } from './world-data.ts';

const SKY = '#8cc4ff', SHELL = '#f6e4d3', ROSE = '#ff9dbb', FAINT = 'rgb(255 255 255 / .22)';
export interface DayLine { name: string; /** eight 3-hour means, degC */ v: number[]; kind: 'air' | 'paint' | 'other' }
/** One average day at one place, against the local sun clock. */
export function dayChart(o: { width: number; lon: number; lines: DayLine[]; f: boolean; /** sun hour to mark */ mark: number; label: string }) {
  const W = Math.max(280, o.width), H = 250, L = 38, R = W < 460 ? 98 : 128, T = 12, B = 34, w = W - L - R, hh = H - T - B;
  const u = (c: number) => o.f ? c * 1.8 + 32 : c, at = (l: DayLine, sun: number) => u(atHour(l.v, 0, (sun - o.lon / 15 + 48) % 24));
  const N = 96, xs = Array.from({ length: N + 1 }, (_, i) => 24 * i / N), ys = o.lines.map(l => xs.map(x => at(l, x)));
  let lo = Math.min(...ys.flat()), hi = Math.max(...ys.flat()); const raw = Math.max(hi - lo, o.f ? 9 : 5) / 4, step = [1, 2, 5, 10, 20, 50].find(q => q >= raw) ?? 50;
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const X = (x: number) => L + w * x / 24, Y = (y: number) => T + hh * (hi - y) / (hi - lo);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': o.label });
  for (let y = lo; y <= hi + 1e-6; y += step) svg.append(s('line', { x1: L, x2: L + w, y1: Y(y), y2: Y(y), stroke: FAINT }), s('text', { x: L - 8, y: Y(y) + 5, 'text-anchor': 'end' }, `${Math.round(y)}°`.replace('-', '\u2212')));
  (w < 290 ? [0, 12, 24] : [0, 6, 12, 18, 24]).forEach(x => svg.append(s('text', { x: X(x), y: H - 10, 'text-anchor': x === 0 ? 'start' : x === 24 ? 'end' : 'middle' }, x === 12 ? 'noon' : x === 6 ? '6 am' : x === 18 ? '6 pm' : 'midnight')));
  const air = ys[o.lines.findIndex(l => l.kind === 'air')], paint = ys[o.lines.findIndex(l => l.kind === 'paint')];
  for (let i = 0; i < N;) { // one shape per stretch of the day that is all colder or all hotter
    const hotter = (k: number) => paint[k] + paint[k + 1] > air[k] + air[k + 1], a = i, hot = hotter(i); while (i < N && hotter(i) === hot) i++;
    const pt = (v: number[], k: number) => `${X(xs[k]).toFixed(1)} ${Y(v[k]).toFixed(1)}`, ks = Array.from({ length: i - a + 1 }, (_, k) => a + k);
    svg.append(s('path', { d: `M${ks.map(k => pt(air, k)).join('L')}L${ks.reverse().map(k => pt(paint, k)).join('L')}Z`, fill: hot ? '#d81e5b' : '#0b57d0', 'fill-opacity': hot ? .55 : .7 }));
  }
  svg.append(s('line', { x1: X(o.mark), x2: X(o.mark), y1: T, y2: T + hh, stroke: '#ffb800', 'stroke-width': 1.5 }));
  const ends: { y: number; name: string; c: string; k: string }[] = [];
  o.lines.forEach((l, j) => {
    const c = l.kind === 'air' ? '#fff' : l.kind === 'paint' ? SKY : SHELL;
    svg.append(s('path', { d: ys[j].map((y, i) => `${i ? 'L' : 'M'}${X(xs[i]).toFixed(1)} ${Y(y).toFixed(1)}`).join(''), fill: 'none', stroke: c, 'stroke-width': l.kind === 'other' ? 2 : 2.8, 'stroke-dasharray': l.kind === 'other' ? '5 4' : undefined, 'stroke-linejoin': 'round' }));
    if (l.kind !== 'other') l.v.forEach((v, b) => svg.append(s('circle', { cx: X(solarOf(3 * b + 1.5, o.lon)), cy: Y(u(v)), r: 3, fill: c })));
    ends.push({ y: Y(ys[j][N]), name: l.name, c, k: l.kind });
  });
  ends.sort((a, b) => a.y - b.y); const pos = ends.map(e => e.y);
  for (let r = 0; r < 20; r++) for (let i = 1; i < pos.length; i++) { const g = 19 - (pos[i] - pos[i - 1]); if (g > 0) { pos[i] += g / 2; pos[i - 1] -= g / 2; } }
  const shift = Math.min(0, T + hh - Math.max(...pos)); // keep the lowest label above the axis
  ends.forEach((e, i) => svg.append(s('path', { d: `M${L + w + 2} ${e.y}L${L + w + 12} ${pos[i] + shift}`, stroke: e.c, 'stroke-dasharray': e.k === 'other' ? '3 2' : undefined }), s('text', { x: L + w + 16, y: pos[i] + shift + 5, fill: e.c, 'font-weight': 600 }, e.name)));
  return svg;
}

export interface Band { name: string; sub: string; mine: number; other: number }
/** Average margin against the air for four humidity groups. Values in display units. */
export function bandChart(o: { width: number; bands: Band[]; mine: string; other: string; label: string }) {
  const W = Math.max(280, o.width), row = 58, T = 34, B = 6, H = T + row * o.bands.length + B, P = 52;
  const all = o.bands.flatMap(b => [b.mine, b.other]), lo = Math.min(-1, ...all), hi = Math.max(1, ...all), X = (v: number) => P + (W - 2 * P) * (v - lo) / (hi - lo);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': o.label });
  const cold = X(0) > 130, hot = W - X(0) > 130;
  svg.append(s('rect', { x: X(0), y: T - 6, width: W - X(0), height: H - T, fill: '#d81e5b', 'fill-opacity': .2 }), s('line', { x1: X(0), x2: X(0), y1: T - 6, y2: H - B, stroke: '#fff', 'stroke-width': 1.5 }));
  if (cold) svg.append(s('text', { x: X(0) - 8, y: 18, 'text-anchor': 'end', fill: SKY, 'font-weight': 600 }, 'Colder than the air'));
  if (hot) svg.append(s('text', { x: X(0) + 8, y: 18, fill: ROSE, 'font-weight': 600 }, 'Hotter')); else svg.append(s('text', { x: W - 2, y: 18, 'text-anchor': 'end', fill: ROSE, 'font-weight': 600 }, 'Hotter'));
  const t = (v: number) => `${v < 0 ? '\u2212' : '+'}${Math.abs(v).toFixed(1)}°`;
  o.bands.forEach((b, i) => {
    const y = T + row * i + 40, mineLeft = b.mine <= b.other;
    svg.append(s('text', { x: 0, y: y - 20, class: 'halo', fill: '#fff' }, `${b.name}, `, s('tspan', { fill: '#c9d6f2' }, b.sub)), s('line', { x1: X(b.mine), x2: X(b.other), y1: y, y2: y, stroke: '#7f93c8', 'stroke-width': 3 }),
      s('circle', { cx: X(b.mine), cy: y, r: 7, fill: SKY }), s('rect', { x: X(b.other) - 6, y: y - 6, width: 12, height: 12, fill: '#07163d', stroke: SHELL, 'stroke-width': 2.5 }),
      s('text', { x: X(b.mine) + (mineLeft ? -12 : 12), y: y + 5, 'text-anchor': mineLeft ? 'end' : 'start', class: 'halo', fill: SKY, 'font-weight': 600 }, t(b.mine)),
      s('text', { x: X(b.other) + (mineLeft ? 12 : -12), y: y + 5, 'text-anchor': mineLeft ? 'start' : 'end', class: 'halo', fill: SHELL, 'font-weight': 600 }, t(b.other)));
  });
  return h('div', {}, h('p', { class: 'key' }, h('span', {}, h('i', { class: 'dot' }), o.mine), h('span', {}, h('i', { class: 'sq' }), o.other)), svg);
}
