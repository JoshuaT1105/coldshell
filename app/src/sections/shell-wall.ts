/** The wall of eggs: every egg one roof needs, in trays of 30, drawn to the same scale as a person. */
import { EGG, fitWall, PERSON, TRAY } from './shell-model.ts';

const TINTS = ['#fffdf9', '#fffaf2', '#fdf3e6', '#f8e6d2', '#efd0b0'], SHADE = 'rgb(122 75 32 / .3)', PULP = '#a9764c', PIT = '#8b5c37';
const TAU = Math.PI * 2;
/** Repeatable scatter, so the same egg always looks the same. */
const rnd = (i: number) => { const v = Math.sin(i * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };

function eggPath(g: CanvasRenderingContext2D, w: number, h: number) {
  const a = w / 2, t = -h / 2, b = h / 2, m = h * .1;
  g.beginPath(); g.moveTo(0, t); g.bezierCurveTo(a * .72, t, a, m - h * .22, a, m); g.bezierCurveTo(a, m + h * .24, a * .56, b, 0, b); g.bezierCurveTo(-a * .56, b, -a, m + h * .24, -a, m); g.bezierCurveTo(-a, m - h * .22, -a * .72, t, 0, t); g.closePath();
}
function egg(g: CanvasRenderingContext2D, x: number, y: number, k: number, i: number) {
  g.save(); g.translate(x, y); g.rotate((rnd(i) - .5) * .3);
  const s = .96 + rnd(i + 7) * .07, w = EGG.w * k * s, h = EGG.h * k * s, tint = rnd(i + 3);
  eggPath(g, w, h); g.fillStyle = TINTS[tint < .45 ? 0 : tint < .72 ? 1 : tint < .88 ? 2 : tint < .96 ? 3 : 4]; g.fill();
  g.clip(); g.fillStyle = SHADE; g.beginPath(); g.rect(-w, -h, 2 * w, 2 * h); g.ellipse(-w * .13, -h * .1, w * .54, h * .53, 0, 0, TAU); g.fill('evenodd');
  g.restore();
}
/** Eggs fill a tray from the bottom row up. */
function tray(g: CanvasRenderingContext2D, x: number, y: number, k: number, n: number, seed: number) {
  const pad = .003 * k; g.fillStyle = PULP; g.fillRect(x + pad, y + pad, TRAY.w * k - 2 * pad, TRAY.h * k - 2 * pad);
  for (let i = 0; i < TRAY.n; i++) {
    const cx = x + (.008 + EGG.dx * (i % TRAY.cols + .5)) * k, cy = y + (TRAY.h - .008 - EGG.dy * (Math.floor(i / TRAY.cols) + .5)) * k;
    if (i < n) egg(g, cx, cy, k, seed * 31 + i); else { eggPath(g, 0, 0); g.fillStyle = PIT; g.beginPath(); g.ellipse(cx, cy, EGG.w * .4 * k, EGG.h * .4 * k, 0, 0, TAU); g.fill(); }
  }
}
/** A person 1.7 m tall, feet at (x, y), looking at the wall and holding up one egg. */
function person(g: CanvasRenderingContext2D, x: number, y: number, k: number) {
  const limb = (c: string, w: number, ...p: number[]) => { g.strokeStyle = c; g.lineWidth = w * k; g.beginPath(); g.moveTo(p[0] * k, -p[1] * k); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i] * k, -p[i + 1] * k); g.stroke(); };
  const INK = '#0d1b3d', SHIRT = '#0b57d0', FAR = '#07328a', SKIN = '#9a6240';
  g.save(); g.translate(x, y); g.lineCap = g.lineJoin = 'round';
  limb(FAR, .085, .04, 1.32, .15, 1.09, .12, .9); limb(SKIN, .065, .12, .87, .115, .83);
  limb(INK, .125, .05, .86, .1, .48, .13, .1); limb(INK, .07, .13, .036, .04, .036);
  limb(INK, .135, .0, .86, -.03, .48, -.03, .1); limb(INK, .07, -.03, .036, -.13, .036);
  limb(SHIRT, .24, .02, .98, .02, 1.27);
  limb(SKIN, .085, .02, 1.42, .01, 1.5);
  g.fillStyle = SKIN; g.beginPath(); g.ellipse(-.01 * k, -1.57 * k, .092 * k, .112 * k, 0, 0, TAU); g.fill();
  g.fillStyle = INK; g.beginPath(); g.ellipse(.022 * k, -1.605 * k, .1 * k, .098 * k, .3, Math.PI * .98, Math.PI * 2.42); g.fill();
  limb(SHIRT, .09, -.01, 1.32, -.13, 1.12, -.27, 1.21); limb(SKIN, .062, -.29, 1.225, -.36, 1.28);
  egg(g, -.385 * k, -1.335 * k, k * 1, 5);
  g.restore();
}

export class EggWall {
  readonly canvas = document.createElement('canvas');
  private g = this.canvas.getContext('2d')!;
  private shown = -1; private goal = 0; private raf = 0; private W = 0; private H = 0; private on = false;
  private sprites: HTMLCanvasElement[] = []; private spriteScale = 0;
  private readonly ref: number;
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');
  constructor(ref: number) {
    this.ref = ref; this.canvas.setAttribute('role', 'img');
    new ResizeObserver(e => { const { width, height } = e[0].contentRect; if (width === this.W && height === this.H) return; this.W = width; this.H = height; this.spriteScale = 0; this.draw(); }).observe(this.canvas);
  }
  /** Off screen the wall only remembers its size. */
  awake(on: boolean) { if (on === this.on) return; this.on = on; if (on) { this.shown = this.goal; this.draw(); } else { cancelAnimationFrame(this.raf); this.raf = 0; } }
  set(n: number) {
    if (n === this.goal && this.shown === n) return; this.goal = n;
    if (!this.on) return;
    if (this.shown < 0 || this.still.matches) { this.shown = n; this.draw(); return; }
    if (!this.raf) { let t = performance.now(); const step = (now: number) => { const k = 1 - Math.exp(-(now - t) / 90); t = now; this.shown += (this.goal - this.shown) * k; if (Math.abs(this.goal - this.shown) < 1) this.shown = this.goal; this.draw(); this.raf = this.shown === this.goal ? 0 : requestAnimationFrame(step); }; this.raf = requestAnimationFrame(step); }
  }
  private draw() {
    if (!this.on || this.W < 40 || this.H < 40) return;
    const dpr = Math.min(3, devicePixelRatio || 1), c = this.canvas, g = this.g, w = Math.round(this.W * dpr), hh = Math.round(this.H * dpr);
    if (c.width !== w || c.height !== hh) { c.width = w; c.height = hh; this.spriteScale = 0; } else g.clearRect(0, 0, w, hh);
    const n = Math.round(this.shown), f = fitWall(n, this.ref, this.W, this.H), k = f.scale * dpr;
    if (k !== this.spriteScale) { this.spriteScale = k; this.sprites = [0, 1, 2, 3].map(i => { const q = document.createElement('canvas'); q.width = Math.ceil(TRAY.w * k) + 1; q.height = Math.ceil(TRAY.h * k) + 1; tray(q.getContext('2d')!, 0, 0, k, TRAY.n, i + 1); return q; }); }
    const trays = Math.ceil(n / TRAY.n);
    for (let i = 0; i < trays; i++) {
      const x = Math.floor(i / f.rows) * TRAY.w * k, y = hh - (i % f.rows + 1) * TRAY.h * k, left = n - i * TRAY.n;
      if (left < TRAY.n) tray(g, x, y, k, left, 9); else g.drawImage(this.sprites[Math.floor(rnd(i) * 4)], x, y);
    }
    person(g, (f.cols * TRAY.w + PERSON.room * .62) * k, hh, k);
  }
}
