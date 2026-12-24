/** The search picture: every tested paint is an egg, footprint or weight across, cooling up. Canvas, no state of its own
 *  beyond the animation of the front line. */
import type { Recipe } from '../core/types.ts';

export interface Cand { r: Recipe; foot: number | null; mass: number; /** W/m2 at air temperature in each daytime scene */ p: number[]; round: number; /** birth, ms */ t: number; alive: boolean }
export type Axis = 'foot' | 'mass';
export const xOf = (c: Cand, a: Axis) => a === 'foot' ? c.foot! : c.mass;
export interface Mark { c: Cand; label: string; kind: 'white' | 'lab' | 'mine' }
export interface View {
  axis: Axis; scene: number; xMax: number; yMin: number; yMax: number; cands: Cand[]; front: Cand[]; marks: Mark[];
  shown: Cand | null; /** model range of the shown paint, W/m2 */ band: [number, number] | null; match: { from: Cand; to: Cand; text: string } | null; running: boolean;
}
const INK = '#0d1b3d', SHELL = '#f6e4d3', YOLK = '#ffb800', SKY = '#ffc941', CRUMB = 'rgb(122 75 0 / .42)', FONT = 'Atkinson, Verdana, sans-serif';
/** Egg 1 unit tall, centred on the origin, pointed end up. */
const EGG = new Path2D('M0-.5C.24-.5.39-.12.39.11A.39.39 0 0 1-.39.11C-.39-.12-.24-.5 0-.5Z');
const still = matchMedia('(prefers-reduced-motion: reduce)');

export class Chart {
  readonly el: HTMLCanvasElement;
  view!: View;
  private g: CanvasRenderingContext2D; private w = 0; private h = 0; private raf = 0; private on = true;
  private line: number[] = []; private old: number[] = []; private ghosts: { round: number; y: number[] }[] = []; private t0 = 0;
  private hover: Cand | null = null;
  private pad = { l: 46, r: 14, t: 34, b: 52 };
  private tip: HTMLElement;
  constructor(box: HTMLElement, tip: HTMLElement, private readonly o: { pick: (c: Cand) => void; describe: (c: Cand) => string }) {
    this.el = document.createElement('canvas'); this.el.setAttribute('role', 'img'); this.g = this.el.getContext('2d')!; this.tip = tip;
    box.append(this.el, tip);
    new ResizeObserver(() => this.size(box.clientWidth)).observe(box);
    this.el.addEventListener('pointermove', e => { if (e.pointerType !== 'touch') this.point(this.near(e)); });
    this.el.addEventListener('pointerleave', () => this.point(null));
    this.el.addEventListener('click', e => { const c = this.near(e, 26); if (c) o.pick(c); });
    void document.fonts.ready.then(() => this.draw());
  }
  private size(w: number) {
    if (!w) return;
    const dpr = Math.min(3, devicePixelRatio || 1); this.w = w; this.h = w < 560 ? 430 : Math.round(Math.max(420, Math.min(560, w * 0.54, innerHeight - 250)));
    this.el.width = Math.round(w * dpr); this.el.height = Math.round(this.h * dpr); this.el.style.height = `${this.h}px`;
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0); this.line = this.old = this.sample(this.view?.front ?? []); this.ghosts = []; this.draw();
  }
  /** Off-screen: no frames at all. */
  visible(on: boolean) { this.on = on; if (on) this.draw(); }
  clear() { this.ghosts = []; this.line = []; this.old = []; }
  private X = (v: number) => this.pad.l + (v / this.view.xMax) * (this.w - this.pad.l - this.pad.r);
  private Y = (v: number) => this.pad.t + ((this.view.yMax - v) / (this.view.yMax - this.view.yMin)) * (this.h - this.pad.t - this.pad.b);
  private y = (c: Cand) => c.p[this.view.scene];
  private inside = (c: Cand) => xOf(c, this.view.axis) <= this.view.xMax && this.y(c) >= this.view.yMin;
  /** Height of the front (px) at every second pixel column; NaN left of its first egg. */
  private sample(front: Cand[]): number[] {
    if (!this.view || !front.length) return [];
    const p = front.map(c => [this.X(xOf(c, this.view.axis)), this.Y(this.y(c))]), out: number[] = [];
    for (let x = this.pad.l, i = 0; x <= this.w - this.pad.r; x += 2) {
      while (i < p.length - 1 && p[i + 1][0] <= x) i++;
      const [a, b] = [p[i], p[i + 1]];
      out.push(x < p[0][0] - 1 || (!b && x > a[0] + 2) ? NaN : !b ? a[1] : a[1] + (b[1] - a[1]) * Math.max(0, (x - a[0]) / Math.max(1e-6, b[0] - a[0])));
    }
    return out;
  }
  /** Moves the front line to the current front, leaving a ghost of where it was. */
  advance(round: number) {
    if ([0, 2, 5].includes(round - 1) && this.line.length) this.ghosts.push({ round: round - 1, y: this.line });
    this.old = this.now(); this.line = this.sample(this.view.front); this.t0 = performance.now(); this.draw();
  }
  private now(): number[] {
    const t = still.matches ? 1 : Math.min(1, (performance.now() - this.t0) / 420), e = 1 - (1 - t) ** 3, base = this.h - this.pad.b;
    return this.line.map((v, i) => { const o = this.old[i]; return Number.isNaN(v) || v === undefined ? NaN : (o === undefined || Number.isNaN(o) ? (this.old.length ? v : base) : o) * (1 - e) + v * e; });
  }
  private near(e: MouseEvent, reach = 18): Cand | null {
    const b = this.el.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; let best: Cand | null = null, d = reach;
    const v = this.view, seen = new Set(v.front);
    for (const c of [...v.front, ...v.cands]) {
      if (!this.inside(c)) continue;
      // eggs on the front win near ties, since they are what people aim for
      const q = Math.hypot(this.X(xOf(c, v.axis)) - x, this.Y(this.y(c)) - y) + (seen.has(c) ? 0 : 6); if (q < d) { d = q; best = c; }
    }
    return best;
  }
  private point(c: Cand | null) {
    this.el.style.cursor = c ? 'pointer' : ''; if (c === this.hover) return;
    this.hover = c; this.tip.classList.toggle('on', !!c); this.draw(); if (!c) return;
    this.tip.textContent = this.o.describe(c);
    const x = this.X(xOf(c, this.view.axis)), y = this.Y(this.y(c)), w = this.tip.offsetWidth;
    this.tip.style.left = `${Math.max(0, Math.min(this.w - w, x < this.w / 2 ? x + 18 : x - w - 18))}px`; this.tip.style.top = `${Math.max(0, y - this.tip.offsetHeight / 2)}px`;
  }
  draw() { if (!this.raf && this.on) this.raf = requestAnimationFrame(() => { this.raf = 0; if (this.paint() && this.on && !document.hidden) this.draw(); }); }

  private egg(x: number, y: number, size: number, fill: string, stroke = INK, lw = 1.4) {
    const g = this.g; g.save(); g.translate(x, y); g.scale(size, size); g.fillStyle = fill; g.fill(EGG); if (lw) { g.strokeStyle = stroke; g.lineWidth = lw / size; g.stroke(EGG); } g.restore();
  }
  private text(t: string, x: number, y: number, align: CanvasTextAlign = 'left', weight = 400, size = 15) {
    const g = this.g; g.font = `${weight} ${size}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = this.ground(y); g.strokeText(t, x, y); g.fillStyle = INK; g.fillText(t, x, y);
  }
  /** Background colour at a height, so that text halos disappear into it. */
  private ground = (y: number) => this.view.yMin < 0 && y > this.pad.t && y < this.Y(0) - 4 ? SKY : YOLK;
  /** Returns true while something still moves. */
  private paint(): boolean {
    const { g, w, h, pad, view: v } = this; if (!w || !v) return false;
    const now = performance.now(), calm = still.matches, small = w < 560; let busy = now - this.t0 < 430 && !calm;
    const x0 = pad.l, x1 = w - pad.r, y1 = h - pad.b, roomy = y1 - this.Y(0) > 40;
    g.clearRect(0, 0, w, h); g.lineCap = 'round';
    if (v.yMin < 0) { g.fillStyle = SKY; g.fillRect(x0, pad.t, x1 - x0, this.Y(0) - pad.t); }
    // grid and axes
    const step = v.yMax - v.yMin > 110 ? 25 : 20;
    for (let t = Math.ceil(v.yMin / step) * step; t <= v.yMax; t += step) {
      const y = this.Y(t); g.strokeStyle = t === 0 ? INK : 'rgb(122 75 0 / .3)'; g.lineWidth = t === 0 ? 1.5 : 1; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
      this.text(String(t).replace('-', '\u2212'), x0 - 9, y, 'right', 400, 15);
    }
    const xs = v.xMax > 0.9 ? 0.2 : v.xMax > 0.5 ? (small ? 0.2 : 0.1) : 0.1;
    for (let t = 0; t <= v.xMax + 1e-9; t += xs) { const x = this.X(t); g.strokeStyle = INK; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y1); g.lineTo(x, y1 + 6); g.stroke(); this.text(t.toFixed(1), x, y1 + 18, t === 0 ? 'left' : 'center'); }
    g.strokeStyle = INK; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, y1); g.lineTo(x1, y1); g.stroke();
    this.text(small ? 'Cooling at air temperature, W/m²' : 'Cooling power at air temperature, W per m²', 2, 12, 'left', 600);
    this.text(v.axis === 'foot' ? (small ? 'Raw-material carbon, kg CO₂e per m²' : 'Raw-material carbon of the dry paint, kg CO₂e per m² of roof') : (small ? 'Dry paint, kg per m²' : 'Weight of the dry paint, kg per m² of roof'), x1, y1 + 41, 'right', 600);
    if (v.yMin < 0) { if (w > 340) this.text('Colder than the air', v.axis === 'foot' ? x1 - 10 : x0 + 10, pad.t + 16, v.axis === 'foot' ? 'right' : 'left', 400, 16); if (roomy) this.text('Warmer than the air', x1 - 10, y1 - 16, 'right', 400, 16); }

    // everything tested: crumbs first, then the eggs still in the game
    const front = new Set(v.front);
    for (const pass of [0, 1]) for (const c of v.cands) {
      const live = c.alive && !front.has(c); if (front.has(c) || !this.inside(c) || (pass === 1) !== (live || now - c.t < 700)) continue;
      const x = this.X(xOf(c, v.axis)), y = this.Y(this.y(c)), a = calm ? 1 : Math.min(1, (now - c.t) / 260); if (a < 1 || (now - c.t < 700 && !calm)) busy = true;
      if (pass === 0) this.egg(x, y, 9, CRUMB, '', 0); else this.egg(x, y, 13 * (1 - (1 - a) ** 3) * (1 + 0.5 * Math.sin(Math.PI * a)) + 0.01, SHELL, INK, 1.1);
    }
    // where the front was, then where it is
    const stroke = (ys: number[], col: string, lw: number) => { g.strokeStyle = col; g.lineWidth = lw; g.lineJoin = 'round'; g.beginPath(); let pen = false; ys.forEach((y, i) => { if (Number.isNaN(y) || y > y1) { pen = false; return; } const x = x0 + 2 * i; if (pen) g.lineTo(x, y); else g.moveTo(x, y); pen = true; }); g.stroke(); };
    for (const o of this.ghosts) stroke(o.y, 'rgb(122 75 0 / .6)', 1.4);
    stroke(this.now(), INK, 2.5);
    for (const c of v.front) if (this.inside(c)) { const a = calm ? 1 : Math.min(1, (now - c.t) / 260); if (a < 1) busy = true; this.egg(this.X(xOf(c, v.axis)), this.Y(this.y(c)), (small ? 13 : 16) * a + 0.01, '#fff', INK, 1.6); }

    const boxes: [number, number, number, number][] = v.front.filter(this.inside).map(c => { const x = this.X(xOf(c, v.axis)), y = this.Y(this.y(c)); return [x - 5, y - 7, x + 5, y + 7]; });
    if (v.yMin < 0) boxes.push(v.axis === 'foot' ? [x1 - 152, pad.t + 4, x1, pad.t + 25] : [x0, pad.t + 4, x0 + 152, pad.t + 25], [x1 - 158, roomy ? y1 - 28 : y1, x1, y1]);
    const hit = (b: [number, number, number, number]) => boxes.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);
    const fit = (x: number, tw: number) => Math.max(x0 + 4, Math.min(x1 - tw, x));
    const label = (t: string, x: number, y: number, off: number, order: string, weight = 600, must = true) => {
      g.font = `${weight} 15px ${FONT}`; const tw = g.measureText(t).width;
      const spots = { r: [x + off, y], l: [x - off - tw, y], a: [fit(x - tw / 2, tw), y - off - 7], b: [fit(x - tw / 2, tw), y + off + 8], d: [x + off - 4, y + 22], e: [x - 10, y - off - 7] } as Record<string, number[]>;
      for (const k of [...order, order[0]]) { const [q, z] = spots[k]; const b: [number, number, number, number] = [q - 3, z - 11, q + tw + 3, z + 11]; if (b[0] < x0 || b[2] > x1 + 6 || b[1] < 22 || b[3] > y1 || hit(b)) continue; boxes.push(b); this.text(t, q, z, 'left', weight); return; }
      if (!must) return;
      const q = fit(x - tw / 2, tw); this.text(t, q, y - off - 7, 'left', weight);
    };
    // the finding, drawn: how far left of ordinary white paint the matching egg sits
    if (v.match) {
      const a = v.match.from, b = v.match.to, xa = this.X(xOf(a, v.axis)) - 17, xb = this.X(xOf(b, v.axis)), y = this.Y(this.y(a)), yb = this.Y(this.y(b));
      if (xa - xb > 40) {
        const tip = xb + (Math.abs(yb - y) < 24 ? 20 : 2); // stop short of the egg, or right below it
        g.strokeStyle = g.fillStyle = INK; g.lineWidth = 5; g.beginPath(); g.moveTo(xa, y); g.lineTo(tip + 12, y); g.stroke(); g.beginPath(); g.moveTo(tip, y); g.lineTo(tip + 17, y - 10); g.lineTo(tip + 17, y + 10); g.fill();
        g.font = `700 ${small ? 24 : 32}px Gabarito, sans-serif`; const tw = g.measureText(v.match.text).width, mx = Math.max(xb + tw / 2 + 26, (xa + xb) / 2), my = y + (small ? 27 : 28);
        g.textAlign = 'center'; g.lineWidth = 13; g.strokeStyle = this.ground(my); g.strokeText(v.match.text, mx, my); g.fillStyle = INK; g.fillText(v.match.text, mx, my); boxes.push([mx - tw / 2, my - (small ? 11 : 17), mx + tw / 2, my + 18], [tip, y - 7, xa, y + 7]);
      }
    }
    if (v.shown && this.inside(v.shown)) { const x = this.X(xOf(v.shown, v.axis)), y = this.Y(this.y(v.shown)); boxes.push([x - 14, y - 17, x + 14, y + 17]); }
    for (const m of v.marks) {
      if (!this.inside(m.c)) continue; const x = this.X(xOf(m.c, v.axis)), y = this.Y(this.y(m.c));
      if (m.kind === 'mine') this.egg(x, y, 22, '#0b57d0', '#fff', 2); else can(g, x, y, m.kind === 'white' ? '#fff' : '#8d9bc4');
      boxes.push([x - 12, y - 13, x + 12, y + 13]);
    }
    for (const m of v.marks) if (this.inside(m.c)) label(m.label, this.X(xOf(m.c, v.axis)), this.Y(this.y(m.c)), 17, m.kind === 'mine' ? 'rdbal' : 'aelrb');
    for (const o of this.ghosts) { let i = o.y.length - 1; while (i > 0 && !(o.y[i] <= y1)) i--; if (i > 0) label(o.round ? `Round ${o.round}` : 'Random start', x0 + 2 * i, o.y[i], 8, 'rbal', 400, false); }
    const s = v.shown;
    if (s && this.inside(s)) {
      const x = this.X(xOf(s, v.axis)), y = this.Y(this.y(s));
      if (v.band) { const [a, b] = v.band.map(q => Math.min(y1, this.Y(q))); g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(x, a); g.lineTo(x, b); g.moveTo(x - 7, a); g.lineTo(x + 7, a); g.moveTo(x - 7, b); g.lineTo(x + 7, b); g.stroke(); }
      this.egg(x, y, 32, '#fff', INK, 2.4); g.fillStyle = YOLK; g.beginPath(); g.arc(x, y + 3.5, 6, 0, 7); g.fill(); g.lineWidth = 1.2; g.strokeStyle = INK; g.stroke();
    }
    if (this.hover && this.inside(this.hover) && this.hover !== s) this.egg(this.X(xOf(this.hover, v.axis)), this.Y(this.y(this.hover)), 23, '#fff', INK, 2.2);
    return busy;
  }
}
/** A small paint tin, the mark for paints that already exist. */
function can(g: CanvasRenderingContext2D, x: number, y: number, fill: string) {
  g.save(); g.translate(x, y); g.strokeStyle = INK; g.lineWidth = 2; g.fillStyle = fill;
  g.beginPath(); g.arc(0, -4, 9.5, Math.PI, 0); g.stroke();
  g.beginPath(); g.rect(-10, -5, 20, 16); g.fill(); g.stroke(); g.fillStyle = INK; g.fillRect(-10, 1, 20, 4); g.restore();
}
