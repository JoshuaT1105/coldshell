/** Two year-at-a-glance maps with one shared cursor: 365 days by 24 hours, wide on desktop, tall and side by side on phones.
 *  The calm pair on the page carries months and noon only; the full pair in the sheet adds the clock, month lines, and sunrise and sunset. */
import { h, s } from '../ui/dom.ts';
import { DAYS, HOURS, MONTH_START, monthOf } from './city-model.ts';

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Surface minus air in degC. Blue and rose darken evenly around white up to 10; past +10 the rose keeps darkening so that a hot dark roof stays readable. */
export const STOPS: [number, number, number, number][] = [[-15, 4, 28, 84], [-10, 7, 50, 138], [-5, 42, 112, 224], [0, 255, 255, 255], [5, 244, 128, 166], [10, 216, 30, 91], [30, 140, 14, 60], [60, 48, 4, 22]];
export function colour(d: number): [number, number, number] {
  const v = Math.min(60, Math.max(-15, d)); let i = 0; while (i < STOPS.length - 2 && v > STOPS[i + 1][0]) i++;
  const a = STOPS[i], b = STOPS[i + 1], t = (v - a[0]) / (b[0] - a[0]);
  return [a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2]), a[3] + t * (b[3] - a[3])];
}
export const css = (d: number) => `rgb(${colour(d).map(Math.round).join(' ')})`;
export const clock = (hour: number, half: boolean) => { const x = ((hour % 24) + 24) % 24; return !half && x === 0 ? 'midnight' : !half && x === 12 ? 'noon' : `${x % 12 || 12}${half ? ':30' : ''} ${x < 12 ? 'am' : 'pm'}`; };
export const dayName = (d: number) => { const m = monthOf(d); return `${d - MONTH_START[m] + 1} ${MONTHS[m]}`; };

export class YearMaps {
  readonly el: HTMLElement;
  private maps: { cap: HTMLElement; plot: HTMLElement; cv: HTMLCanvasElement; svg: SVGElement; img: HTMLCanvasElement }[];
  private sun: [number, number][] = [];
  private cur = -1;
  private tall = false;
  private onPick: (cell: number) => void;
  private calm: boolean;
  constructor(onPick: (cell: number) => void, calm = false) {
    this.onPick = onPick; this.calm = calm;
    this.maps = [0, 1].map(() => {
      const img = h('canvas', { width: DAYS, height: 24 }), cv = h('canvas', { 'aria-hidden': 'true' }), svg = s('svg', { 'aria-hidden': 'true' }), plot = h('div', { class: 'plot' });
      plot.append(cv, svg);
      return { cap: h('p', { class: 'cap' }), plot, cv, svg, img };
    });
    this.el = h('div', { class: calm ? 'maps calm' : 'maps', tabindex: '0', role: 'group', 'aria-label': 'Every hour of the year. Arrow keys left and right change the day, up and down the hour, Page Up and Page Down the month.' }, ...this.maps.map(m => h('div', { class: 'map' }, m.cap, m.plot)));
    this.maps.forEach(m => {
      const move = (e: PointerEvent) => { const c = this.at(m.cv, e); if (c >= 0) this.onPick(c); };
      m.plot.addEventListener('pointermove', move); m.plot.addEventListener('pointerdown', move);
    });
    this.el.addEventListener('keydown', e => {
      const left = this.tall ? ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'] : ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
      const step: Record<string, number> = { [left[0]]: -24, [left[1]]: 24, [left[2]]: -1, [left[3]]: 1, PageUp: -24 * 30, PageDown: 24 * 30 };
      const v = step[e.key]; if (v === undefined) return;
      e.preventDefault(); this.onPick(this.cur < 0 ? 0 : ((this.cur + v) % HOURS + HOURS) % HOURS);
    });
    new ResizeObserver(() => this.layout()).observe(this.el);
  }
  private at(cv: HTMLCanvasElement, e: PointerEvent) {
    const b = cv.getBoundingClientRect(), x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height;
    if (x < 0 || y < 0 || x >= 1 || y >= 1) return -1;
    return this.tall ? Math.floor(y * DAYS) * 24 + Math.floor(x * 24) : Math.floor(x * DAYS) * 24 + Math.floor(y * 24);
  }
  /** `data` holds surface minus air by map cell. */
  set(i: 0 | 1, data: Float32Array, caption: (Node | string)[]) {
    const m = this.maps[i], g = m.img.getContext('2d')!, px = g.createImageData(DAYS, 24);
    for (let c = 0; c < HOURS; c++) { const p = 4 * ((c % 24) * DAYS + Math.floor(c / 24)); const [r, gg, b] = colour(data[c]); px.data[p] = r; px.data[p + 1] = gg; px.data[p + 2] = b; px.data[p + 3] = 255; }
    g.putImageData(px, 0, 0); m.cap.replaceChildren(...caption); this.paint(i);
  }
  setSun(t: [number, number][]) { this.sun = t; this.layout(); }
  private box() {
    const w = this.maps[0].plot.clientWidth;
    if (this.calm) return this.tall ? { l: 0, t: 26, w, h: Math.round(DAYS * 1.45), b: 0 } : { l: 56, t: 0, w: w - 56, h: Math.round(Math.max(130, (w - 56) * .147)), b: 0 };
    return this.tall ? { l: 0, t: 24, w, h: Math.round(DAYS * 1.72), b: 4 } : { l: 68, t: 2, w: w - 68, h: 24 * (w > 700 ? 7.5 : 7), b: 26 };
  }
  private paint(i: number) {
    const m = this.maps[i], b = this.box(), r = devicePixelRatio || 1; if (b.w < 10) return;
    const W = Math.round(b.w * r), H = Math.round(b.h * r);
    if (m.cv.width !== W || m.cv.height !== H) { m.cv.width = W; m.cv.height = H; }
    m.cv.style.cssText = `left:${b.l}px;top:${b.t}px;width:${b.w}px;height:${b.h}px`;
    const g = m.cv.getContext('2d')!; g.imageSmoothingEnabled = this.calm; g.imageSmoothingQuality = 'high'; g.setTransform(1, 0, 0, 1, 0, 0);
    if (this.tall) { g.setTransform(0, H / DAYS, W / 24, 0, 0, 0); g.drawImage(m.img, 0, 0); } else g.drawImage(m.img, 0, 0, W, H);
  }
  layout() {
    const w = this.el.clientWidth; if (!w) return;
    const tall = w < 600; this.tall = tall; this.el.classList.toggle('tall', tall);
    this.maps.forEach((m, i) => {
      const calm = this.calm, b = this.box(), months = tall ? i === 0 : !calm || i === 1; if (calm && months && !tall) b.b = 34;
      const W = b.l + b.w, H = b.t + b.h + b.b;
      m.plot.style.height = `${H}px`; this.paint(i);
      const kids: Node[] = [], day = (d: number) => tall ? b.t + d / DAYS * b.h : b.l + d / DAYS * b.w, hr = (x: number) => tall ? b.l + x / 24 * b.w : b.t + x / 24 * b.h;
      for (let k = 0; k < 12; k++) {
        const a = day(MONTH_START[k]), mid = day((MONTH_START[k] + MONTH_START[k + 1]) / 2), name = MONTHS[k].slice(0, 3);
        if (!calm) kids.push(tall ? s('line', { x1: 0, x2: W, y1: a, y2: a, class: 'mon' }) : s('line', { x1: a, x2: a, y1: b.t, y2: b.t + b.h, class: 'mon' }));
        if (!months) continue;
        if (tall) kids.push(s('text', { x: -8, y: mid + 5, 'text-anchor': 'end' }, name)); else if (b.w > 520 || k % 2 === 0) kids.push(s('text', { x: mid, y: b.t + b.h + (calm ? 27 : 19), 'text-anchor': 'middle' }, name));
      }
      for (const [x, t] of (calm ? tall ? [[12, 'Noon']] : [[0, 'Midnight'], [12, 'Noon'], [24, 'Midnight']] : [[0, tall ? '' : 'midnight'], [6, '6 am'], [12, 'noon'], [18, '6 pm']]) as [number, string][]) {
        const p = hr(x);
        if (tall) { if (t) kids.push(s('text', { x: p, y: 16, 'text-anchor': 'middle' }, t)); } else kids.push(s('text', { x: b.l - (calm ? 14 : 8), y: Math.max(p + 5, b.t + 12), 'text-anchor': 'end' }, t));
      }
      if (!calm) for (const k of [0, 1]) {
        const pts = this.sun.map((q, d) => tall ? `${hr(q[k])},${day(d + .5)}` : `${day(d + .5)},${hr(q[k])}`).join(' ');
        kids.push(s('polyline', { points: pts, class: 'sun-under' }), s('polyline', { points: pts, class: 'sun' }));
      }
      kids.push(s('g', { class: 'cross' }));
      m.svg.setAttribute('width', String(W)); m.svg.setAttribute('height', String(H)); m.svg.replaceChildren(...kids);
    });
    this.cursor(this.cur);
  }
  /** Where a cell sits inside the element, for a label beside it. */
  spot(cell: number): [number, number] {
    const b = this.box(), o = this.el.getBoundingClientRect(), m = this.maps[0].plot.getBoundingClientRect(), d = Math.floor(cell / 24) + .5, x = cell % 24 + .5;
    return [m.left - o.left + (this.tall ? b.l + x / 24 * b.w : b.l + d / DAYS * b.w), m.top - o.top + (this.tall ? b.t + d / DAYS * b.h : b.t + x / 24 * b.h)];
  }
  cursor(cell: number) {
    this.cur = cell; if (cell < 0) { this.maps.forEach(m => m.svg.querySelector('.cross')?.replaceChildren()); return; }
    const b = this.box(), d = Math.floor(cell / 24) + .5, x = cell % 24 + .5;
    this.maps.forEach(m => {
      const X = this.tall ? b.l + x / 24 * b.w : b.l + d / DAYS * b.w, Y = this.tall ? b.t + d / DAYS * b.h : b.t + x / 24 * b.h;
      m.svg.querySelector('.cross')?.replaceChildren(s('circle', { cx: X, cy: Y, r: 8, class: 'ring-under' }), s('circle', { cx: X, cy: Y, r: 8, class: 'ring' }));
    });
  }
}
