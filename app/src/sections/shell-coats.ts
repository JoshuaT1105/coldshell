/** Roof against air for 1 to 10 brushed coats, this recipe and ordinary white paint. Works as a slider for the thickness. */
import { NOON_GAP, type Store } from '../store.ts';
import { h, s } from '../ui/dom.ts';
import { between, COAT_UM, coatsNeeded, COATS, plan } from './shell-model.ts';

const TALL = 340, MAX = COATS.length, WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const many = (n: number) => `${WORDS[n]} brushed ${n === 1 ? 'coat' : 'coats'}`;

export class CoatChart {
  readonly title = h('h3');
  readonly read = h('p', { class: 'read-coats num' });
  readonly svg = s('svg', { role: 'slider', tabindex: 0, 'aria-label': 'Paint thickness in brushed coats', 'aria-valuemin': 1, 'aria-valuemax': MAX, height: TALL });
  private ours: number[] | null = null; private white: number[] | null = null; private W = 0; private down = false;
  private readonly st: Store;
  constructor(st: Store) {
    this.st = st;
    const at = (e: PointerEvent) => { const { l, w } = this.box(); return Math.max(1, Math.min(MAX, Math.round(1 + (e.clientX - this.svg.getBoundingClientRect().left - l) / w * (MAX - 1)))); };
    this.svg.addEventListener('pointerdown', e => { if (e.button) return; this.down = true; this.svg.setPointerCapture(e.pointerId); this.pick(at(e), true); });
    this.svg.addEventListener('pointermove', e => { if (this.down) this.pick(at(e), true); });
    this.svg.addEventListener('pointerup', e => { if (this.down) { this.down = false; this.pick(at(e), false); } });
    this.svg.addEventListener('pointercancel', () => { if (this.down) { this.down = false; void this.st.full(); } });
    this.svg.addEventListener('keydown', e => {
      const t = this.st.recipe.thickness / COAT_UM, up = Math.floor(t + 1.001), lo = Math.ceil(t - 1.001);
      const n = { ArrowRight: up, ArrowUp: up, ArrowLeft: lo, ArrowDown: lo, Home: 1, End: MAX }[e.key]; if (n === undefined) return;
      e.preventDefault(); this.pick(Math.max(1, Math.min(MAX, n)), false);
    });
    new ResizeObserver(e => { const w = e[0].contentRect.width; if (Math.abs(w - this.W) > .5) { this.W = w; this.draw(); } }).observe(this.svg);
  }
  private pick(n: number, live: boolean) {
    const t = n * COAT_UM; if (live && t === this.st.recipe.thickness) return;
    this.st.setRecipe({ ...structuredClone(this.st.recipe), thickness: t }, live);
  }
  set(ours: number[], white: number[]) { this.ours = ours; this.white = white; this.draw(); }
  private box() { const wide = this.W > 620; return { l: wide ? 104 : 46, t: 34, w: this.W - (wide ? 104 + 118 : 46 + 14), h: TALL - 34 - 52, wide }; }
  private side(d: number) { const v = this.st.delta(Math.abs(d)); return parseFloat(v) === 0 ? 'level with the air' : `${v} ${d < 0 ? 'colder' : 'hotter'}`; }
  /** The one finding: how many coats it takes, by the model and with its known error added. */
  private words() {
    const need = coatsNeeded(this.ours!, NOON_GAP), t = this.st.recipe.thickness, um = Math.round(t), n = Math.max(1, Math.round(t / COAT_UM));
    this.title.textContent = !need.model ? 'No number of coats gets this recipe colder than the air at noon.' : !need.safe ? `It takes ${many(need.model)} to get colder than the air, with nothing to spare for the model’s error.`
      : need.safe === need.model ? `${many(need.safe)[0].toUpperCase()}${many(need.safe).slice(1)} could get colder than the air at noon.` : `The model needs ${many(need.model)} to get colder than the air at noon. Plan on ${WORDS[need.safe]}.`;
    const inside = t >= COAT_UM && t <= MAX * COAT_UM, a = between(this.ours!, t), b = between(this.white!, t);
    const now = inside ? `At ${um}\u00a0µm, about ${n === 1 ? 'one coat' : `${n} coats`}, the model puts this recipe ${this.side(a)} and ordinary white paint just as thick ${this.side(b)}.` : t < COAT_UM ? `Your coat is ${um}\u00a0µm, thinner than one brushed coat, so it is off this chart.` : `Your coat is ${um}\u00a0µm, more than ten brushed coats, so it is off this chart.`;
    this.read.textContent = now;
    this.svg.setAttribute('aria-valuenow', String(Math.min(MAX, n))); this.svg.setAttribute('aria-valuetext', now);
    return { inside, a, b };
  }
  draw() {
    if (!this.ours || !this.white) return;
    const st = this.st, now = this.words(); if (this.W < 100) return;
    const { l, t, w, h: H, wide } = this.box(), k = st.unit === 'F' ? 1.8 : 1, all = [...this.ours, ...this.white], { lo, hi, step } = plan(Math.min(...all) * k, (Math.max(...all) + NOON_GAP) * k);
    const X = (n: number) => l + w * (n - 1) / (MAX - 1), Y = (c: number) => t + H * (hi - c * k) / (hi - lo), p = (v: number) => v.toFixed(1);
    const line = (d: number[], up = 0) => d.map((v, i) => `${p(X(i + 1))},${p(Y(v + up))}`), area = (d: number[]) => `M${line(d).join('L')}L${line(d, NOON_GAP).reverse().join('L')}Z`;
    const out: SVGElement[] = [s('defs', {}, s('pattern', { id: 'shell-hatch', width: 7, height: 7, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, s('path', { d: 'M0 0V7', class: 'hatch' }))),
      s('rect', { x: l, y: t, width: w, height: Math.max(0, Y(0) - t), class: 'hot' })];
    for (let v = lo; v <= hi + 1e-9; v += step) {
      const y = Y(v / k); if (Math.abs(v) > 1e-9) out.push(s('path', { d: `M${l} ${p(y)}H${p(l + w)}`, class: 'grid' }));
      const side = v < 0 ? 'colder' : 'hotter', num = `${Math.abs(v)}°`;
      out.push(s('text', { x: l - 10, y: y + 5, 'text-anchor': 'end' }, Math.abs(v) < 1e-9 ? wide ? 'Same as air' : 'Air' : wide ? `${num} ${side}` : `${v < 0 ? '−' : '+'}${num}`));
    }
    out.push(s('path', { d: area(this.white), class: 'white-gap' }), s('path', { d: area(this.ours), class: 'our-gap' }), s('path', { d: `M${l} ${p(Y(0))}H${p(l + w)}`, class: 'air' }));
    COATS.forEach(n => out.push(s('text', { x: X(n), y: t + H + 23, 'text-anchor': 'middle' }, String(n))));
    out.push(s('text', { x: l + w / 2, y: t + H + 45, 'text-anchor': 'middle' }, `Brushed coats, ${COAT_UM} µm each`));
    if (now.inside) { const x = p(X(st.recipe.thickness / COAT_UM)); out.push(s('path', { d: `M${x} ${t - 6}V${t + H}`, class: 'now' })); }
    out.push(s('polyline', { points: line(this.white).join(' '), class: 'white' }), s('polyline', { points: line(this.ours).join(' '), class: 'ours' }));
    COATS.forEach(n => out.push(s('circle', { cx: X(n), cy: Y(this.ours![n - 1]), r: 3.5, class: 'stop' })));
    let ya = Y(this.ours[MAX - 1]), yb = Y(this.white[MAX - 1]); if (Math.abs(ya - yb) < 22) { const m = (ya + yb) / 2, q = ya >= yb ? 11 : -11; ya = m + q; yb = m - q; }
    if (wide) out.push(s('text', { x: l + w + 14, y: ya + 6, class: 'name' }, 'This recipe'), s('text', { x: l + w + 14, y: yb + 6, class: 'name' }, 'White paint'));
    else { // between the two lines where there is room, outside them where there is not
      const apart = Math.abs(ya - yb) > 56, under = (y: number, other: number) => Math.min(t + H - 6, (y < other) === apart ? y + 21 : y - 11), end = { x: l + w - 4, 'text-anchor': 'end', class: 'name' };
      out.push(s('text', { ...end, y: under(ya, yb) }, 'This recipe'), s('text', { ...end, y: under(yb, ya) }, 'White paint'));
    }
    if (now.inside) {
      const n = st.recipe.thickness / COAT_UM, x = X(n), a = x < l + 50 ? 'start' : x > l + w - 50 ? 'end' : 'middle';
      out.push(s('circle', { cx: x, cy: Y(now.b), r: 5, class: 'dw' }), s('circle', { cx: x, cy: Y(now.a), r: 8, class: 'dy' }), s('text', { x, y: t - 13, 'text-anchor': a, class: 'name' }, 'Your coat'));
    }
    this.svg.setAttribute('viewBox', `0 0 ${this.W} ${TALL}`); this.svg.replaceChildren(...out);
  }
}
