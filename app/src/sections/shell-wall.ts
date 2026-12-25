/** The wall of eggs: every egg one roof needs, in trays of 30, drawn to the same scale as a person. */
import { EGG, fitWall, PERSON, TRAY } from './shell-model.ts';

/** Shell colours from cream to brown, around --shell-deep; pale grey pulp keeps the trays quiet. */
const TINTS = ['#ecd2b9', '#e8c9ac', '#e2bd9c', '#d9ab85', '#f3e1d0'], SHADE = 'rgb(116 66 28 / .2)', GLOW = 'rgb(255 255 255 / .4)', PULP = '#eceef2', PIT = '#d9dee8';
/** Height of the ground in front of the wall, the same as --floor in shell.css. */
const FLOOR = 72;
const TAU = Math.PI * 2;
/** Repeatable scatter, so the same egg always looks the same. */
const rnd = (i: number) => { let v = Math.imul(i + 1, 0x9e3779b1); v = Math.imul(v ^ v >>> 15, 0x85ebca6b); v = Math.imul(v ^ v >>> 13, 0xc2b2ae35); return ((v ^ v >>> 16) >>> 0) / 2 ** 32; };

function eggPath(g: CanvasRenderingContext2D, w: number, h: number) {
  const a = w / 2, t = -h / 2, b = h / 2, m = h * .1;
  g.beginPath(); g.moveTo(0, t); g.bezierCurveTo(a * .72, t, a, m - h * .22, a, m); g.bezierCurveTo(a, m + h * .24, a * .56, b, 0, b); g.bezierCurveTo(-a * .56, b, -a, m + h * .24, -a, m); g.bezierCurveTo(-a, m - h * .22, -a * .72, t, 0, t); g.closePath();
}
function egg(g: CanvasRenderingContext2D, x: number, y: number, k: number, i: number, color?: string) {
  g.save(); g.translate(x, y); g.rotate((rnd(i) - .5) * .3);
  const s = .96 + rnd(i + 5e5) * .07, w = EGG.w * k * s, h = EGG.h * k * s, tint = rnd(i + 9e5);
  eggPath(g, w, h); g.fillStyle = color ?? TINTS[tint < .32 ? 0 : tint < .64 ? 1 : tint < .86 ? 2 : tint < .91 ? 3 : 4]; g.fill();
  g.clip(); g.fillStyle = SHADE; g.beginPath(); g.rect(-w, -h, 2 * w, 2 * h); g.ellipse(-w * .13, -h * .1, w * .54, h * .53, 0, 0, TAU); g.fill('evenodd');
  g.fillStyle = GLOW; g.beginPath(); g.ellipse(-w * .16, -h * .16, w * .16, h * .17, 0, 0, TAU); g.fill();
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
  const INK = '#0d1b3d', SHIRT = '#8492ad', FAR = '#6a7894', SKIN = '#9a6240';
  g.save(); g.translate(x, y); g.lineCap = g.lineJoin = 'round';
  limb(FAR, .085, .04, 1.32, .15, 1.09, .12, .9); limb(SKIN, .065, .12, .87, .115, .83);
  limb(INK, .125, .05, .86, .1, .48, .13, .1); limb(INK, .07, .13, .036, .04, .036);
  limb(INK, .135, .0, .86, -.03, .48, -.03, .1); limb(INK, .07, -.03, .036, -.13, .036);
  limb(SHIRT, .24, .02, .98, .02, 1.27);
  limb(SKIN, .085, .02, 1.42, .01, 1.5);
  g.fillStyle = SKIN; g.beginPath(); g.ellipse(-.01 * k, -1.57 * k, .092 * k, .112 * k, 0, 0, TAU); g.fill();
  g.fillStyle = INK; g.beginPath(); g.ellipse(.022 * k, -1.605 * k, .1 * k, .098 * k, .3, Math.PI * .98, Math.PI * 2.42); g.fill();
  limb(SHIRT, .09, -.01, 1.32, -.13, 1.12, -.27, 1.21); limb(SKIN, .062, -.29, 1.225, -.36, 1.28);
  egg(g, -.385 * k, -1.335 * k, k, 5, TINTS[3]);
  g.restore();
}

/** The soft dark patch on the ground under something that stands from x0 to x1. It fades out over `deep`, forwards and to the sides. */
function contact(g: CanvasRenderingContext2D, x0: number, x1: number, y: number, deep: number) {
  const fade = (c: CanvasGradient) => { [.17, .1, .045, .012, 0].forEach((v, i) => c.addColorStop(i / 4, `rgb(13 27 61 / ${v})`)); return c; };
  g.fillStyle = fade(g.createLinearGradient(0, y, 0, y + deep)); g.fillRect(x0, y, x1 - x0, deep);
  for (const [x, left] of [[x0, x0 - deep], [x1, x1]]) { g.fillStyle = fade(g.createRadialGradient(x, y, 0, x, y, deep)); g.fillRect(left, y, deep, deep); }
}

export class EggWall {
  readonly canvas = document.createElement('canvas');
  private g = this.canvas.getContext('2d')!;
  private shown = 0; private goal = 0; /** eggs to leave room for while the trays first fill */ private room = 0; private raf = 0; private W = 0; private H = 0; private on = false; private told = false;
  private sprites: HTMLCanvasElement[] = []; private spriteScale = 0;
  private readonly ref: number;
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');
  constructor(ref: number) {
    this.ref = ref; this.canvas.setAttribute('role', 'img');
    new ResizeObserver(e => { const { width, height } = e[0].contentRect; if (width === this.W && height === this.H) return; this.W = width; this.H = height; this.spriteScale = 0; this.draw(); }).observe(this.canvas);
  }
  /** Off screen the wall only remembers its size. */
  awake(on: boolean) { if (on === this.on) return; this.on = on; if (on) { this.shown = this.told ? this.goal : 0; this.draw(); } else { cancelAnimationFrame(this.raf); this.raf = 0; } }
  /** The trays fill once, the first time the wall is properly in view. */
  reveal() { if (this.told) return; this.told = true; this.on = true; if (this.still.matches) { this.shown = this.goal; this.draw(); } else { this.shown = 0; this.room = this.goal; this.run(320); } }
  set(n: number) {
    if (n === this.goal && this.shown === n) return; this.goal = n; this.room = 0;
    if (!this.on || !this.told) return;
    if (this.still.matches) { this.shown = n; this.draw(); } else this.run(90);
  }
  private run(ease: number) {
    if (this.raf) return; let t = performance.now();
    const step = (now: number) => {
      const k = 1 - Math.exp(-(now - t) / ease); t = now; this.shown += (this.goal - this.shown) * k;
      if (Math.abs(this.goal - this.shown) < 1) { this.shown = this.goal; this.room = 0; }
      this.draw(); this.raf = this.shown === this.goal ? 0 : requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
  private draw() {
    if (!this.on || this.W < 40 || this.H < 40) return;
    const dpr = Math.min(3, devicePixelRatio || 1), c = this.canvas, g = this.g, w = Math.round(this.W * dpr), hh = Math.round(this.H * dpr);
    if (c.width !== w || c.height !== hh) { c.width = w; c.height = hh; this.spriteScale = 0; } else g.clearRect(0, 0, w, hh);
    const n = Math.round(this.shown), plan = this.told ? Math.max(n, this.room) : this.goal, f = fitWall(plan, this.ref, Math.min(1360, this.W - 2 * Math.max(20, Math.min(72, this.W * .05))), this.H - FLOOR), k = f.scale * dpr;
    const ground = hh - FLOOR * dpr, wide = (f.cols * TRAY.w + PERSON.room) * k, x0 = Math.round((w - wide) / 2), feet = x0 + (f.cols * TRAY.w + PERSON.room * .62) * k;
    if (n) contact(g, x0, Math.round(x0 + Math.ceil(Math.ceil(n / TRAY.n) / f.rows) * TRAY.w * k), ground, .12 * k);
    contact(g, Math.round(feet - .15 * k), Math.round(feet + .13 * k), ground, .09 * k);
    if (k !== this.spriteScale) { this.spriteScale = k; this.sprites = Array.from({ length: 12 }, (_, i) => i).map(i => { const q = document.createElement('canvas'); q.width = Math.ceil(TRAY.w * k) + 1; q.height = Math.ceil(TRAY.h * k) + 1; tray(q.getContext('2d')!, 0, 0, k, TRAY.n, i + 1); return q; }); }
    const trays = Math.ceil(n / TRAY.n);
    for (let i = 0; i < trays; i++) {
      const x = Math.round(x0 + Math.floor(i / f.rows) * TRAY.w * k), y = Math.round(ground - (i % f.rows + 1) * TRAY.h * k), left = n - i * TRAY.n;
      if (left < TRAY.n) tray(g, x, y, k, left, 9); else g.drawImage(this.sprites[Math.floor(rnd(i) * 12)], x, y);
    }
    person(g, feet, ground, k);
  }
}
