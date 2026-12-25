/** The search picture: every tested paint is an egg, footprint or weight across, cooling up. Canvas, no state of its own
 *  beyond its animations. The page shows a quiet version with one finding on it; the sheet shows the same data with
 *  numbers on the axes, every round and the chosen paint. */
import type { Recipe } from '../core/types.ts';

export interface Cand { r: Recipe; foot: number | null; mass: number; /** W/m2 at air temperature in each daytime scene */ p: number[]; round: number; /** birth, ms */ t: number; alive: boolean }
export type Axis = 'foot' | 'mass';
export const xOf = (c: Cand, a: Axis) => a === 'foot' ? c.foot! : c.mass;
export interface Mark { c: Cand; label: string; kind: 'white' | 'lab' | 'mine' }
export interface View {
  axis: Axis; scene: number; xMax: number; yMin: number; yMax: number; cands: Cand[]; front: Cand[]; marks: Mark[];
  weather: string; shown: Cand | null; /** model range of the shown paint, W/m2 */ band: [number, number] | null; match: { from: Cand; to: Cand; text: string; /** what the arrow leaves unchanged */ also: string } | null; running: boolean;
}
const INK = '#0d1b3d', SOFT = '#55627f', LINE = '#dbe2ee', FAINT = '#b9c4d6', SHELL = '#d9ab85', FONT = 'Atkinson, Verdana, sans-serif', DISPLAY = 'Gabarito, sans-serif';
/** Egg 1 unit tall, centred on the origin, pointed end up. */
const EGG = new Path2D('M0-.5C.24-.5.39-.12.39.11A.39.39 0 0 1-.39.11C-.39-.12-.24-.5 0-.5Z');
const still = matchMedia('(prefers-reduced-motion: reduce)');

export class Chart {
  readonly el: HTMLCanvasElement;
  view!: View;
  private g: CanvasRenderingContext2D; private w = 0; private h = 0; private raf = 0; private on = true;
  private line: number[] = []; private old: number[] = []; private ghosts: { round: number; front: Cand[] }[] = []; private t0 = 0;
  private hover: Cand | null = null;
  /** the match being pointed out, and when that began */
  private star: Cand | null = null; private starAt = 0;
  private pad = { l: 46, r: 14, t: 34, b: 52 };
  constructor(box: HTMLElement, private readonly tip: HTMLElement, private readonly o: { detail: boolean; pick?: (c: Cand) => void; describe: (c: Cand) => string }) {
    this.el = document.createElement('canvas'); this.el.setAttribute('role', 'img'); this.g = this.el.getContext('2d')!;
    box.append(this.el, tip);
    new ResizeObserver(() => this.size(box.clientWidth)).observe(box);
    this.el.addEventListener('pointermove', e => { if (e.pointerType !== 'touch') this.point(this.near(e)); });
    this.el.addEventListener('pointerleave', () => this.point(null));
    if (o.pick) this.el.addEventListener('click', e => { const c = this.near(e, 26); if (c) o.pick!(c); });
    void document.fonts.ready.then(() => this.draw());
  }
  /** No width means it sits in a closed sheet: nothing is drawn until it opens. */
  private size(w: number) {
    this.w = w; if (!w) return;
    const dpr = Math.min(3, devicePixelRatio || 1), small = w < 560, d = this.o.detail;
    this.h = small ? (d ? 420 : 450) : Math.round(Math.max(420, Math.min(476, w * 0.54)));
    this.pad = d ? { l: 46, r: 14, t: 34, b: 52 } : small ? { l: 58, r: 12, t: 48, b: 64 } : { l: 72, r: 72, t: 44, b: 66 };
    this.el.width = Math.round(w * dpr); this.el.height = Math.round(this.h * dpr); this.el.style.height = `${this.h}px`;
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0); this.line = this.old = this.sample(this.view?.front ?? []); this.draw();
  }
  /** Off-screen: no frames at all. */
  visible(on: boolean) { this.on = on; if (on) this.draw(); }
  clear() { this.ghosts = []; this.line = []; this.old = []; this.last = []; this.star = null; }
  private last: Cand[] = [];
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
    if ([0, 2, 5].includes(round - 1) && this.last.length) this.ghosts.push({ round: round - 1, front: this.last });
    this.last = this.view.front.map(c => ({ ...c })); // a copy, since the final solve replaces the cooling figures
    if (!this.w) return; this.old = this.now(); this.line = this.sample(this.view.front); this.t0 = performance.now(); this.draw();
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
    this.el.style.cursor = c && this.o.pick ? 'pointer' : ''; if (c === this.hover) return;
    this.hover = c; this.tip.classList.toggle('on', !!c); this.draw(); if (!c) return;
    this.tip.textContent = this.o.describe(c);
    const x = this.X(xOf(c, this.view.axis)), y = this.Y(this.y(c)), w = this.tip.offsetWidth;
    this.tip.style.left = `${Math.max(0, Math.min(this.w - w, x < this.w / 2 ? x + 18 : x - w - 18))}px`; this.tip.style.top = `${Math.max(0, y - this.tip.offsetHeight / 2)}px`;
  }
  draw() { if (!this.raf && this.on && this.w) this.raf = requestAnimationFrame(() => { this.raf = 0; if (this.paint() && this.on && !document.hidden) this.draw(); }); }

  private egg(x: number, y: number, size: number, fill: string, lw = 1.4, stroke = INK) {
    const g = this.g; g.save(); g.translate(x, y); g.scale(size, size); g.fillStyle = fill; g.fill(EGG); if (lw) { g.strokeStyle = stroke; g.lineWidth = lw / size; g.stroke(EGG); } g.restore();
  }
  private text(t: string, x: number, y: number, align: CanvasTextAlign = 'left', weight = 400, color = INK, size = this.w < 560 ? 14 : 16) {
    const g = this.g; g.font = `${weight} ${size}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = '#fff'; g.strokeText(t, x, y); g.fillStyle = color; g.fillText(t, x, y);
  }
  private rule(x0: number, y0: number, x1: number, y1: number, color: string, lw = 1) { const g = this.g; g.strokeStyle = color; g.lineWidth = lw; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
  /** Axes with numbers, for the sheet. */
  private detailFrame() {
    const { w, h, pad, view: v } = this, small = w < 560, x0 = pad.l, x1 = w - pad.r, y1 = h - pad.b, step = v.yMax - v.yMin > 110 ? 25 : 20;
    for (let t = Math.ceil(v.yMin / step) * step; t <= v.yMax; t += step) { const y = this.Y(t); this.rule(x0, y, x1, y, t === 0 ? SOFT : LINE); this.text(String(t).replace('-', '\u2212'), x0 - 9, y, 'right', 400, SOFT, 14); }
    const xs = v.xMax > 0.9 ? 0.2 : v.xMax > 0.5 ? (small ? 0.2 : 0.1) : 0.1;
    for (let t = 0; t <= v.xMax + 1e-9; t += xs) this.text(t.toFixed(1), this.X(t), y1 + 17, t === 0 ? 'left' : 'center', 400, SOFT, 14);
    this.rule(x0, y1, x1, y1, SOFT);
    this.text(small ? 'Cooling power, W per m²' : 'Cooling power when the roof is as warm as the air, W per m²', 2, 12, 'left', 600, INK, 14);
    this.text(v.axis === 'foot' ? (small ? 'Carbon footprint, kg CO₂e per m²' : 'Carbon footprint of the raw materials, kg CO₂e per m² of roof') : (small ? 'Dry paint, kg per m²' : 'Weight of the dry paint, kg per m² of roof'), x1, y1 + 40, 'right', 600, INK, 14);
    if (v.yMin < 0) { const foot = v.axis === 'foot'; this.text('Colder than the air', foot ? x1 - 6 : x0 + 8, pad.t + 14, foot ? 'right' : 'left', 400, SOFT, 14); if (y1 - this.Y(0) > 40) this.text('Warmer than the air', x1 - 6, y1 - 14, 'right', 400, SOFT, 14); }
  }
  /** One base line, and which way is good, in words. */
  private quietFrame() {
    const { w, h, pad, view: v } = this, small = w < 560, x0 = pad.l, x1 = w - pad.r, y1 = h - pad.b, xs = v.xMax > 0.8 ? 0.5 : v.xMax > 0.4 ? 0.2 : 0.1;
    if (v.running) for (let i = 1; i < 5; i++) { const y = y1 - (y1 - pad.t) * i / 4.6; this.rule(x0, y, x1, y, '#eaeff6'); } // an empty chart still looks like a chart while the first recipes are worked out
    this.rule(x0, y1, x1, y1, FAINT);
    for (let t = 0; t <= v.xMax + 1e-9; t += xs) this.text(t ? `${+t.toFixed(1)} kg` : '0', this.X(t), y1 + 18, 'center', 400, SOFT);
    this.text(v.axis === 'foot' ? (small ? 'Carbon footprint of the paint, per m² of roof' : 'Carbon footprint of the paint’s raw materials, for each m² of roof') : (small ? 'Weight of dry paint, per m² of roof' : 'Weight of the dry paint, for each m² of roof'), small ? w / 2 : (x0 + x1) / 2, y1 + 47, 'center', 600);
    const g = this.g, x = small ? 8 : x0; g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(x, 20); g.lineTo(x, 5); g.moveTo(x - 5, 10); g.lineTo(x, 5); g.lineTo(x + 5, 10); g.stroke();
    this.text(`Cooler roof ${v.weather}`, x + 14, 13, 'left', 600);
  }
  /** Returns true while something still moves. */
  private paint(): boolean {
    const { g, w, h, pad, view: v } = this; if (!w || !v) return false;
    const now = performance.now(), calm = still.matches, small = w < 560, detail = this.o.detail; let busy = now - this.t0 < 430 && !calm;
    const x0 = pad.l, x1 = w - pad.r, y1 = h - pad.b;
    if (this.star !== (v.match?.to ?? null)) { this.star = v.match?.to ?? null; this.starAt = now; }
    const k = !this.star ? 0 : calm || detail ? 1 : Math.min(1, (now - this.starAt) / 1100), grow = 1 - (1 - k) ** 3; if (this.star && k < 1) busy = true;
    g.clearRect(0, 0, w, h); g.lineCap = 'round';
    if (detail) this.detailFrame(); else this.quietFrame();

    // everything tested: beaten paints faint, then the eggs still in the game
    const front = new Set(v.front);
    for (const pass of [0, 1]) for (const c of v.cands) {
      const live = c.alive && !front.has(c); if (front.has(c) || !this.inside(c) || (pass === 1) !== (live || now - c.t < 700)) continue;
      const x = this.X(xOf(c, v.axis)), y = this.Y(this.y(c)), a = calm ? 1 : Math.min(1, (now - c.t) / 260); if (a < 1 || (now - c.t < 700 && !calm)) busy = true;
      if (pass === 0) { g.globalAlpha = 0.42 - 0.14 * grow; this.egg(x, y, 9, SHELL, 0); g.globalAlpha = 1; } else this.egg(x, y, 14 * (1 - (1 - a) ** 3) * (1 + 0.5 * Math.sin(Math.PI * a)) + 0.01, SHELL, 0);
    }
    // where the front was, then where it is
    const stroke = (ys: number[], col: string, lw: number) => { g.strokeStyle = col; g.lineWidth = lw; g.lineJoin = 'round'; g.beginPath(); let pen = false; ys.forEach((y, i) => { if (Number.isNaN(y) || y > y1) { pen = false; return; } const x = x0 + 2 * i; if (pen) g.lineTo(x, y); else g.moveTo(x, y); pen = true; }); g.stroke(); };
    const ghosts = this.ghosts.map(o => ({ round: o.round, y: this.sample(o.front) }));
    const done = !detail && !v.running; // the finished picture keeps only the line and the finding
    if (!done) for (const o of ghosts) stroke(o.y, FAINT, 1.5);
    stroke(this.now(), INK, detail ? 2.5 : small ? 3 : 4);
    let px0 = -99, py0 = -99;
    for (const c of v.front) if (this.inside(c)) { const qx = this.X(xOf(c, v.axis)), qy = this.Y(this.y(c)); if (done && Math.hypot(qx - px0, qy - py0) < (small ? 22 : 34)) continue; px0 = qx; py0 = qy; const a = calm ? 1 : Math.min(1, (now - c.t) / 260); if (a < 1) busy = true; this.egg(qx, qy, (small ? 12 : 15) * a + 0.01, '#fff', 1.6); }

    const boxes: [number, number, number, number][] = v.front.filter(this.inside).map(c => { const x = this.X(xOf(c, v.axis)), y = this.Y(this.y(c)); return [x - 5, y - 7, x + 5, y + 7]; });
    if (detail && v.yMin < 0) boxes.push(v.axis === 'foot' ? [x1 - 140, pad.t + 4, x1, pad.t + 24] : [x0, pad.t + 4, x0 + 140, pad.t + 24], [x1 - 146, y1 - 26, x1, y1]);
    const hit = (b: [number, number, number, number]) => boxes.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);
    const fit = (x: number, tw: number) => Math.max(x0 + 4, Math.min((detail ? x1 : w) - tw, x)), px = detail || small ? 14 : 16;
    const label = (t: string, x: number, y: number, off: number, order: string, weight = 600, must = true, color = INK) => {
      g.font = `${weight} ${px}px ${FONT}`; const tw = g.measureText(t).width;
      const spots = { r: [x + off, y], l: [x - off - tw, y], a: [fit(x - tw / 2, tw), y - off - 9], b: [fit(x - tw / 2, tw), y + off + 10], d: [x + off - 4, y + 22], e: [x - 10, y - off - 9] } as Record<string, number[]>;
      for (const s of [...order, order[0]]) { const [q, z] = spots[s]; const b: [number, number, number, number] = [q - 3, z - 11, q + tw + 3, z + 11]; if (b[0] < (detail ? x0 : 0) || b[2] > (detail ? x1 + 6 : w + 3) || b[1] < 22 || b[3] > y1 || hit(b)) continue; boxes.push(b); if (!detail) { g.fillStyle = 'rgb(255 255 255 / .86)'; g.beginPath(); g.roundRect(q - 6, z - 10, tw + 12, 18, 8); g.fill(); } this.text(t, q, z, 'left', weight, color, px); return; }
      if (!must) return;
      const q = fit(x - tw / 2, tw); this.text(t, q, y - off - 9, 'left', weight, color, px);
    };
    // the finding, drawn: how far left of ordinary white paint the matching egg sits
    const tin = detail ? 1 : small ? 1.35 : 2, yolk = detail ? 30 : small ? 34 : 46;
    if (v.match) {
      const a = v.match.from, b = v.match.to, xa = this.X(xOf(a, v.axis)) - 11 * tin - 8, xb = this.X(xOf(b, v.axis)), y = this.Y(this.y(a)), yb = this.Y(this.y(b)), lw = detail ? 4 : small ? 5 : 8;
      const end = xb + (Math.abs(yb - y) < yolk * 0.72 ? yolk * 0.5 + 8 : 2), tip = xa + (end - xa) * grow, head = lw * 2.6; // stop short of the egg, or right below it
      if (xa - end > head + 6) {
        if (xa - tip > head) { this.rule(xa, y, tip + head * 0.8, y, INK, lw); g.fillStyle = INK; g.beginPath(); g.moveTo(tip, y); g.lineTo(tip + head, y - head * 0.62); g.lineTo(tip + head, y + head * 0.62); g.fill(); }
        let size = detail ? 24 : small ? 34 : 64; g.font = `650 ${size}px ${DISPLAY}`; g.letterSpacing = detail ? '0px' : '-0.02em';
        size = Math.max(detail ? 24 : small ? 24 : 36, Math.min(size, size * (xa - end) / g.measureText(v.match.text).width)); g.font = `650 ${size}px ${DISPLAY}`;
        const tw = g.measureText(v.match.text).width, mx = Math.max(end + tw / 2, (xa + end) / 2), my = y + (tw > xa - end + 2 ? 11 * tin : lw) + 8 + size * 0.52; // wider than the arrow: sits below the tin
        // on the page the eggs under the words step back, so the finding reads as one clean line
        const sub = detail ? 0 : small ? 15 : 18; g.font = `400 ${sub || 14}px ${FONT}`; const sw = sub ? g.measureText(v.match.also).width : 0; g.font = `650 ${size}px ${DISPLAY}`;
        g.globalAlpha = detail ? 1 : Math.max(0, k * 2 - 1); if (sub) { const a = g.globalAlpha, pw = Math.max(tw, sw) / 2 + 12; g.globalAlpha = a * .86; g.fillStyle = '#fff'; g.beginPath(); g.roundRect(mx - pw, y + lw / 2 + 3, pw * 2, my + size * .5 + sub + 14 - y - lw / 2, 14); g.fill(); g.globalAlpha = a; }
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = size * 0.22; g.strokeStyle = '#fff'; if (detail) g.strokeText(v.match.text, mx, my); g.fillStyle = INK; g.fillText(v.match.text, mx, my); g.letterSpacing = '0px';
        if (sub) { this.text(v.match.also, mx, my + size * .5 + sub * .62, 'center', 400, SOFT, sub); boxes.push([mx - sw / 2, my, mx + sw / 2, my + size * .5 + sub * 1.3]); } g.globalAlpha = 1;
        boxes.push([mx - tw / 2, my - size * 0.5, mx + tw / 2, my + size * 0.5], [end, y - head, xa, y + head]);
      }
    }
    const s = detail ? v.shown : this.star;
    if (s && this.inside(s)) { const x = this.X(xOf(s, v.axis)), y = this.Y(this.y(s)), q = yolk / 2; boxes.push([x - q, y - q, x + q, y + q]); }
    // a recipe that sits under the match would only repeat it
    const marks = v.marks.filter(m => this.inside(m.c) && !(!detail && s && m.kind === 'mine' && Math.hypot(this.X(xOf(m.c, v.axis)) - this.X(xOf(s, v.axis)), this.Y(this.y(m.c)) - this.Y(this.y(s))) < yolk));
    for (const m of marks) {
      const x = this.X(xOf(m.c, v.axis)), y = this.Y(this.y(m.c)), q = m.kind === 'mine' ? 12 : 12 * tin;
      if (m.kind === 'mine') this.egg(x, y, small || detail ? 22 : 28, INK, 2, '#fff'); else can(g, x, y, m.kind === 'white' ? '#fff' : FAINT, tin);
      boxes.push([x - q, y - q, x + q, y + q]);
    }
    for (const m of marks) label(m.label, this.X(xOf(m.c, v.axis)), this.Y(this.y(m.c)), m.kind === 'mine' ? 19 : 9 + 9 * tin, m.kind === 'mine' ? 'ralbd' : detail ? 'aelrb' : 'abelr');
    const right = (ys: number[]) => { let i = ys.length - 1; while (i > 0 && !(ys[i] <= y1)) i--; return i; };
    for (const o of detail ? ghosts : []) { const i = right(o.y); if (i > 0) label(o.round ? `Round ${o.round}` : 'First round', x0 + 2 * i, o.y[i], 8, 'arbl', 400, false, SOFT); }
    if (s && this.inside(s)) {
      const x = this.X(xOf(s, v.axis)), y = this.Y(this.y(s));
      if (detail && v.band) { const [a, b] = v.band.map(q => Math.min(y1, this.Y(q))); this.rule(x, a, x, b, INK, 2); this.rule(x - 7, a, x + 7, a, INK, 2); this.rule(x - 7, b, x + 7, b, INK, 2); }
      this.egg(x, y, yolk * (detail ? 1 : 0.4 + 0.6 * grow), SHELL, detail ? 2.4 : 3);
      if (!detail && v.match) { const lines = small ? ['New', 'recipe'] : ['New recipe']; lines.forEach((t, i) => this.text(t, x - yolk / 2 - (small ? 4 : 10), y + (i - (lines.length - 1) / 2) * 18, 'right', 600)); }
    }
    if (this.hover && this.inside(this.hover) && this.hover !== s) this.egg(this.X(xOf(this.hover, v.axis)), this.Y(this.y(this.hover)), 23, '#fff', 2.2);
    return busy;
  }
}
/** A small paint tin, the mark for paints that already exist. */
function can(g: CanvasRenderingContext2D, x: number, y: number, fill: string, size: number) {
  g.save(); g.translate(x, y); g.scale(size, size); g.strokeStyle = INK; g.lineWidth = 3 / (size + 0.5); g.fillStyle = fill; g.lineJoin = 'round';
  g.beginPath(); g.arc(0, -4, 9.5, Math.PI, 0); g.stroke();
  g.beginPath(); g.rect(-10, -5, 20, 16); g.fill(); g.stroke(); g.fillStyle = INK; g.fillRect(-10, 1, 20, 4); g.restore();
}
