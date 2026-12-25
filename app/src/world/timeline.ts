/** Native scrolling, turned into one number. Page time T is the index of the section at the top of the window plus how far it has
 *  scrolled past. Everything on screen is a function of T, so scrolling back retraces the shot exactly.
 *  Layout is read on resize only. Scrolling reads `scrollY` and nothing else. */
import { clamp, glide } from './kit.ts';
import type { Stage } from './stage.ts';
import { Word } from './words.ts';
import { zones } from '../page/zones.ts';

interface Panel { el: HTMLElement; section: number; /** in, full, out, gone: progress inside the section */ span: [number, number, number, number]; word: Word | null; head: HTMLElement | null; ink: string; over: number; on: boolean; seen: boolean }
export class Timeline {
  readonly sections: HTMLElement[]; private tops: number[] = []; private lens: number[] = []; private panels: Panel[] = [];
  private y = 0; private v = 0; private target = 0; T = 0; private raf = 0; private last = 0; private snap = false; private readonly stage: Stage | null; private readonly still: () => boolean;
  /** section on screen changed */ onsection: (i: number) => void = () => {}; private at = -1; ontime: (T: number) => void = () => {};
  constructor(stage: Stage | null, sections: HTMLElement[], still: () => boolean) {
    this.stage = stage; this.sections = sections; this.still = still;
    sections.forEach((s, i) => s.querySelectorAll<HTMLElement>('.panel').forEach(el => {
      el.classList.add('placed'); const span = el.dataset.span!.split(' ').map(Number) as Panel['span'], head = el.querySelector<HTMLElement>('.sky-type');
      this.panels.push({ el, section: i, span, head, word: stage && head ? new Word(stage, head) : null, ink: el.dataset.tone === 'ink' ? '#14213f' : '#fff', over: +(el.dataset.over ?? 0), on: false, seen: false });
      // tabbing to something in a panel that is not on screen scrolls to the moment that shows it
      el.addEventListener('focusin', () => { const p = this.panels.find(q => q.el === el)!; if (!p.on) this.go(i, (p.span[1] + p.span[2]) / 2, true); });
    }));
    sections.forEach((s, i) => s.querySelector('.reach')?.addEventListener('focusin', () => { const at = this.panels.find(q => q.section === i)!; if (!at.on) this.go(i, +(at.el.dataset.at ?? .5), true); }));
    addEventListener('scroll', () => { this.target = scrollY; this.run(); }, { passive: true });
    new ResizeObserver(() => this.layout()).observe(document.body); document.fonts?.addEventListener('loadingdone', () => this.layout());
    this.target = this.y = scrollY; this.snap = true; this.layout();
  }
  layout() {
    const y = scrollY; this.sections.forEach((s, i) => { const r = s.getBoundingClientRect(); this.tops[i] = r.top + y; this.lens[i] = Math.max(1, r.height); });
    for (let i = 0; i + 1 < this.tops.length; i++) this.lens[i] = Math.max(1, this.tops[i + 1] - this.tops[i]); // a section lies under the end of the one before it, so words never have to leave early
    this.words(); this.run(); if (this.snap || this.still()) this.y = this.target;
  }
  /** Call after a heading's text changes. */
  words() { if (this.stage) this.stage.zones = zones(this.sections); for (const p of this.panels) if (p.word) p.word.measure(p.el.closest('.pin')!.getBoundingClientRect()); this.lay(); this.stage?.wake(); }
  /** Words over clear binder turn pale, and get the dark ground that goes with it. */
  drown(el: HTMLElement, wet: boolean) { if (wet === !el.dataset.tone) return; if (wet) delete el.dataset.tone; else el.dataset.tone = 'ink'; const p = this.panels.find(q => q.el === el); if (p) p.ink = wet ? '#fff' : '#14213f'; this.lay(); }
  place(at: number) { for (const p of this.panels) if (p.on) p.word?.place(at); }
  timeAt(y: number) { let i = this.tops.length - 1; while (i > 0 && y < this.tops[i]) i--; return i + clamp((y - this.tops[i]) / this.lens[i], 0, .99999); }
  yAt(section: number, p: number) { return this.tops[section] + p * this.lens[section]; }
  go(section: number, p = 0, instant = false) { scrollTo({ top: this.yAt(section, p), behavior: instant || this.still() ? 'instant' : 'smooth' }); if (instant) { this.snap = true; this.target = scrollY; this.run(); } }
  private run() { if (!this.raf) { this.last = 0; this.raf = requestAnimationFrame(this.tick); } }
  private tick = (t: number) => {
    const dt = this.last ? Math.min(.05, (t - this.last) / 1000) : 1 / 60; this.last = t; this.raf = 0;
    // a critically damped spring: wheel steps melt into one movement, with no bounce
    const w = 9.5, d = this.y - this.target, far = Math.abs(d) > innerHeight * 6;
    if (this.snap || this.still() || far) { this.y = this.target; this.v = 0; this.snap = false; } else { const e = Math.exp(-w * dt), k = (this.v + w * d) * dt; this.y = this.target + (d + k) * e; this.v = (this.v - w * k) * e; }
    this.apply(); if (Math.abs(this.y - this.target) > .15 || Math.abs(this.v) > 2) this.raf = requestAnimationFrame(this.tick);
  };
  /** A new window size gives every section a new height. This stays at the same moment of the shot. */
  hold(T: number) { this.layout(); const i = Math.floor(T); scrollTo({ top: this.yAt(i, T - i), behavior: 'instant' }); this.settle(); }
  /** Jump for tests and links: exact, with no easing left over. */
  settle() { cancelAnimationFrame(this.raf); this.raf = 0; this.target = this.y = scrollY; this.v = 0; this.apply(); }
  private apply() {
    this.T = this.timeAt(this.y); if (this.stage) { const n = this.tops.length - 1; this.stage.moment.T = this.T; this.stage.moment.over = clamp((this.y - this.tops[n] - this.lens[n]) / innerHeight + 1); this.stage.wake(); }
    this.lay(); this.ontime(this.T); const now = clamp(Math.floor(this.T + .02), 0, this.sections.length - 1); if (now !== this.at) { this.at = now; this.onsection(now); }
  }
  /** Puts every panel, and its headline in the picture, where the current moment wants it. Also needed when only the words changed. */
  private lay() {
    const i = Math.floor(this.T), p = this.T - i;
    for (const q of this.panels) {
      const local = q.section === i ? p : q.section < i ? 9 : -9, [a, b, c, d] = q.span, inn = b > a ? glide(a, b, local) : 1, out = d > c ? glide(c, d, local) : 0, on = local >= a && local < d;
      const alpha = on ? inn * (1 - out) ** 2 : 0; if (on !== q.on) { q.on = on; q.el.classList.toggle('on', on); }
      if (!on) { q.word?.set(0, 1, 0, q.ink, 1, 0); continue; }
      const s = this.still() ? 1 : .9 + .1 * inn + .34 * out * out, dy = this.still() ? 0 : (1 - inn) * 46 - out * 44;
      q.el.style.setProperty('--a', alpha.toFixed(3)); q.el.style.setProperty('--dy', `${(dy * .55).toFixed(1)}px`);
      if (q.word && this.stage) q.word.set(Math.min(1, alpha * 1.25) * (this.stage.moment.tall ? 1 - glide(.02, .12, this.stage.moment.over) : 1), s, dy - (this.stage.moment.tall ? this.stage.moment.over * innerHeight : 0), q.ink, 1.12 - .12 * inn - .5 * out, q.over);
      else if (q.head) q.head.style.transform = `translateY(${dy.toFixed(1)}px) scale(${s.toFixed(3)})`;
    }
  }
}
