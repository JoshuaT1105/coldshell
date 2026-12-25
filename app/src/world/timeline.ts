/** Native scrolling, turned into one number. Page time T is the index of the section at the top of the window plus how far it has
 *  scrolled past. Every picture is a function of T, so scrolling back retraces the shot exactly.
 *  Sections come in two kinds. A `deep` one keeps its words still while the picture behind the page moves. A `flat` one is an
 *  ordinary part of the page that slides over the picture. While a flat part covers the whole window the picture sleeps, with the
 *  next one already drawn (see `cover`). Layout is read on resize only. Scrolling reads `scrollY` and nothing else. */
import { clamp, glide } from './kit.ts';
import type { Stage } from './stage.ts';
import { beside, zones } from '../page/zones.ts';

interface Panel { el: HTMLElement; section: number; /** in, full, out, gone: progress inside the section */ span: [number, number, number, number]; on: boolean }
/** A run of flat sections: page times, and the scroll positions between which nothing of the picture shows. */
interface Cover { from: number; to: number; y0: number; y1: number }
export class Timeline {
  readonly sections: HTMLElement[]; private tops: number[] = []; private lens: number[] = []; private panels: Panel[] = []; private covers: Cover[] = [];
  private y = 0; private v = 0; private target = 0; T = 0; private raf = 0; private last = 0; private snap = false; /** when the page last scrolled: a slow machine is never more than a second behind */ private moved = 0; private readonly stage: Stage;
  /** section on screen changed */ onsection: (i: number) => void = () => {}; private at = -1; ontime: (T: number) => void = () => {}; /** the section that fills the middle of the window, which the top bar marks */ onmiddle: (i: number) => void = () => {}; private mid = -1; /** a flat part of the page lies over the lower corner of the window */ low = false;
  constructor(stage: Stage, sections: HTMLElement[]) {
    this.stage = stage; this.sections = sections;
    sections.forEach((s, i) => s.querySelectorAll<HTMLElement>('.panel').forEach(el => {
      const p: Panel = { el, section: i, span: el.dataset.span!.split(' ').map(Number) as Panel['span'], on: false }; el.classList.add('placed'); this.panels.push(p);
      // tabbing to something in a panel that is not on screen scrolls to the moment that shows it
      el.addEventListener('focusin', () => { if (!p.on) this.go(i, +(el.dataset.at ?? p.span[1]), true); });
    }));
    sections.forEach((s, i) => s.querySelector('.reach')?.addEventListener('focusin', () => { const p = this.panels.find(q => q.section === i)!; if (!p.on) this.go(i, +(p.el.dataset.at ?? .5), true); }));
    addEventListener('scroll', () => { this.target = scrollY; this.moved = performance.now(); this.run(); }, { passive: true });
    new ResizeObserver(() => this.layout()).observe(document.body); document.fonts?.addEventListener('loadingdone', () => this.layout());
    this.target = this.y = scrollY; this.snap = true; this.layout();
  }
  layout() {
    const y = scrollY, flat = (i: number) => this.sections[i]?.classList.contains('flat'), foot = (i: number) => this.sections[i].getBoundingClientRect().bottom + y;
    this.sections.forEach((s, i) => { const r = s.getBoundingClientRect(); this.tops[i] = r.top + y; this.lens[i] = Math.max(1, r.height); });
    for (let i = 0; i + 1 < this.tops.length; i++) this.lens[i] = Math.max(1, this.tops[i + 1] - this.tops[i]); // a deep section lies under its neighbours, so its time ends where the next one starts
    this.covers = []; for (let i = 0; i < this.sections.length; i++) if (flat(i)) { let j = i; while (flat(j + 1)) j++; this.covers.push({ from: i, to: j + 1, y0: this.tops[i], y1: j + 1 < this.sections.length ? foot(j) - innerHeight : Infinity }); i = j; }
    this.words(); this.run(); if (this.snap) this.y = this.target;
  }
  /** Call after a heading or a sentence changes: the picture moves to make room. */
  words() { this.stage.free = zones(this.sections, this.stage.moment.h, beside()); this.stage.wake(); }
  timeAt(y: number) { let i = this.tops.length - 1; while (i > 0 && y < this.tops[i]) i--; return i + clamp((y - this.tops[i]) / this.lens[i], 0, .99999); }
  yAt(section: number, p: number) { return this.tops[section] + p * this.lens[section]; }
  go(section: number, p = 0, instant = false) { scrollTo({ top: Math.ceil(this.yAt(section, p)), behavior: instant ? 'instant' : 'smooth' }); if (instant) { this.snap = true; this.target = scrollY; this.run(); } }
  private run() { if (!this.raf) { this.last = 0; this.raf = requestAnimationFrame(this.tick); } }
  private tick = (t: number) => {
    const dt = this.last ? Math.min(.25, (t - this.last) / 1000) : 1 / 60; this.last = t; this.raf = 0;
    // a critically damped spring: wheel steps melt into one movement, with no bounce
    const w = 9.5, d = this.y - this.target, far = Math.abs(d) > innerHeight * 6, hidden = this.cover(this.target);
    if (this.snap || far || hidden || t - this.moved > 1000) { this.y = this.target; this.v = 0; this.snap = false; } else { const e = Math.exp(-w * dt), k = (this.v + w * d) * dt; this.y = this.target + (d + k) * e; this.v = (this.v - w * k) * e; }
    this.apply(); if (Math.abs(this.y - this.target) > .15 || Math.abs(this.v) > 2) this.raf = requestAnimationFrame(this.tick);
  };
  /** A new window size gives every section a new height. This stays at the same moment of the shot. */
  hold(T: number) { this.layout(); const i = Math.floor(T); scrollTo({ top: this.yAt(i, T - i), behavior: 'instant' }); this.settle(); }
  /** Jump for tests and links: exact, with no easing left over. */
  settle() { cancelAnimationFrame(this.raf); this.raf = 0; this.target = this.y = scrollY; this.v = 0; this.apply(); }
  private cover(y: number) { return this.covers.find(c => y >= c.y0 - .5 && y <= c.y1 + .5); }
  private apply() {
    this.T = this.timeAt(this.y); const c = this.cover(this.y), n = this.sections.length;
    // under a flat part the picture waits at the end of the scene before it or, past the middle, at the start of the next one, so whichever is uncovered is already drawn
    if (c) { const next = c.to < n && this.y > (c.y0 + c.y1) / 2; this.stage.cover(next ? c.to : c.from - 1e-4); } else { const q = this.covers.find(k => this.T > k.from && this.T < k.to); this.stage.show(q ? (this.y > q.y1 ? q.to : q.from - 1e-4) : this.T); }
    this.lay(); this.low = this.covers.some(k => this.y > k.y0 - innerHeight + 76 && this.y <= k.y1); this.ontime(this.T); const mid = this.middle(); if (mid !== this.mid) { this.mid = mid; this.onmiddle(mid); } const now = clamp(Math.floor(this.T + .02), 0, n - 1); if (now !== this.at) { this.at = now; this.onsection(now); }
  }
  /** Which section the middle of the window shows. A flat one slides in from below; a deep one after it comes into view from under its foot. */
  private middle() { const flat = (i: number) => !!this.sections[i]?.classList.contains('flat'), half = innerHeight / 2; let i = this.tops.length - 1; while (i > 0 && this.y < this.tops[i] + (flat(i) ? -half : flat(i - 1) ? half : 0)) i--; return i; }
  /** Puts every panel where the current moment wants it. */
  private lay() {
    const i = Math.floor(this.T), p = this.T - i;
    for (const q of this.panels) {
      const local = q.section === i ? p : q.section < i ? 9 : -9, end = q.span[2] > 1 && q.section === i - 1 && this.sections[i].classList.contains('flat'), [a, b, c, d] = q.span, at = end ? 1 : local, on = at >= a && at < d; // words that last to the end of a section stay while the flat page slides over them
      if (on !== q.on) { q.on = on; q.el.classList.toggle('on', on); } if (!on) continue;
      const inn = b > a ? glide(a, b, at) : 1, out = d > c ? glide(c, d, at) : 0; q.el.style.setProperty('--a', (inn * (1 - out)).toFixed(3)); q.el.style.setProperty('--dy', `${((1 - inn) * 34 - out * 26).toFixed(1)}px`);
    }
  }
}
