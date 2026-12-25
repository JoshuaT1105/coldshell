/** Worker: fills a small block of paint with grains of the recipe's own sizes, each wearing its share of binder, so that solid and
 *  air take up their true volumes. Then follows light through the gaps. All lengths in micrometres, y up. */
import type { Recipe } from '../core/types.ts';
import { FILLER_IDS } from '../core/types.ts';
export interface PackJob { id: number; recipe: Recipe; air: number; /** share of the full crowd, for small devices */ part: number }
export interface Packed { id: number; count: number; /** x, y, z, radius, kind, random, random, open share */ inst: Float32Array; /** direction towards the nearest open space */ open: Float32Array; dry: Float32Array[]; wet: Float32Array[]; scale: number }
/** Half sizes of the block. The camera's tunnel runs along z, and one place is kept free for the grain that turns into an egg. */
export const BOX = { x: 7.2, y0: -5.2, y1: 4.6, z0: -10, z1: 5.5 }, HERO = [0, -.1, -4.6, .92] as const;
/** Everything is drawn larger for finer grains, so that the picture reads the same for any recipe. */
export const scaleFor = (r: Recipe) => { let v = 0, s = 0; for (const f of r.fillers) { v += f.share; s += f.share * Math.log(f.d50); } return ((v > 0 ? Math.exp(s / v) : .7) / .7) ** .7; };
export const tunnel = (z: number): [number, number, number] => [Math.sin(z * .42) * .8, .1 + Math.cos(z * .31) * .35, z];

function build(job: PackJob): Packed {
  let seed = 90210; const rnd = () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.2831853 * rnd()), S = scaleFor(job.recipe), pvc = job.recipe.fillers.reduce((s, f) => s + f.share, 0);
  const vol = 2 * BOX.x * (BOX.y1 - BOX.y0) * (BOX.z1 - BOX.z0) * S ** 3, solid = 1 - job.air, coat = (1 / Math.max(.2, pvc)) ** (1 / 3), g: { r: number; k: number }[] = [];
  for (const f of job.recipe.fillers) { if (f.share <= 0) continue; const s = Math.max(.02, Math.log(f.sigma)), m = f.d50 * Math.exp(-3 * s * s), mean = Math.PI / 6 * m ** 3 * Math.exp(4.5 * s * s), n = Math.min(15000, Math.round(vol * solid * f.share / mean * job.part)); for (let i = 0; i < n; i++) { const r = m * Math.exp(s * gauss()) / 2 * coat / S; if (r > .05) g.push({ r: Math.min(r, 1.3), k: FILLER_IDS.indexOf(f.id) }); } }
  g.sort((a, b) => b.r - a.r);
  const cell = .62, nx = Math.ceil(2 * BOX.x / cell) + 1, ny = Math.ceil((BOX.y1 - BOX.y0) / cell) + 1, nz = Math.ceil((BOX.z1 - BOX.z0) / cell) + 1, grid: number[][] = Array.from({ length: nx * ny * nz }, () => []), P: number[] = [], K: number[] = [];
  const span = (v: number, r: number, o: number, m: number) => [Math.max(0, Math.floor((v - r - o) / cell)), Math.min(m - 1, Math.floor((v + r - o) / cell))];
  const hits = (x: number, y: number, z: number, r: number, stop: number) => { const [a, b] = span(x, r, -BOX.x, nx), [c, d] = span(y, r, BOX.y0, ny), [e, f] = span(z, r, BOX.z0, nz); let o = 0; for (let i = a; i <= b && o < stop; i++) for (let j = c; j <= d; j++) for (let k = e; k <= f; k++) for (const q of grid[(k * ny + j) * nx + i]) o = Math.max(o, r + P[4 * q + 3] - Math.hypot(x - P[4 * q], y - P[4 * q + 1], z - P[4 * q + 2])); return o; };
  const free = (x: number, y: number, z: number, r: number) => { const t = tunnel(z), wide = z > -3 ? .72 : .5; return Math.hypot(x - t[0], y - t[1]) - r > wide || z < -4.2 ? Math.hypot(x - HERO[0], y - HERO[1], z - HERO[2]) - r > HERO[3] + .25 && !(z > HERO[2] && z < 0 && Math.hypot(x, y) - r < .75) : false; };
  for (const { r, k } of g) {
    let best = Infinity, bx = 0, by = 0, bz = 0;
    for (let t = 0; t < 18 && best > .06 * r; t++) { const x = (rnd() * 2 - 1) * BOX.x, y = BOX.y0 + rnd() * (BOX.y1 - BOX.y0), z = BOX.z0 + rnd() * (BOX.z1 - BOX.z0); if (!free(x, y, z, r)) continue; const o = hits(x, y, z, r, best); if (o < best) { best = o; bx = x; by = y; bz = z; } }
    if (best > .5 * r) continue; const n = K.length; P.push(bx, by, bz, r); K.push(k); const [a, b] = span(bx, r, -BOX.x, nx), [c, d] = span(by, r, BOX.y0, ny), [e, f] = span(bz, r, BOX.z0, nz); for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) for (let l = e; l <= f; l++) grid[(l * ny + j) * nx + i].push(n);
  }
  const n = K.length, inst = new Float32Array(8 * n), open = new Float32Array(3 * n);
  // which way each grain looks out, and how much of its surroundings is open: a cheap, soft stand-in for real occlusion
  const DIR = Array.from({ length: 14 }, (_, i) => { const y = 1 - (i + .5) / 7, a = i * 2.39996, q = Math.sqrt(1 - y * y); return [Math.cos(a) * q, y, Math.sin(a) * q]; });
  for (let i = 0; i < n; i++) { const [x, y, z, r] = [P[4 * i], P[4 * i + 1], P[4 * i + 2], P[4 * i + 3]]; let ox = 0, oy = 0, oz = 0, o = 0; for (const d of DIR) { const l = r + .26, w = hits(x + d[0] * l, y + d[1] * l, z + d[2] * l, .1, 9) > 0 ? 0 : 1; o += w; ox += d[0] * w; oy += d[1] * w; oz += d[2] * w; } inst.set([x, y, z, r, K[i], rnd(), rnd(), o / 14], 8 * i); open.set([ox / 7, oy / 7, oz / 7], 3 * i); }
  /** Follows one ray. `turn` is how far it may fly before the medium itself bends it, for paint without air. */
  const cast = (px: number, py: number, pz: number, dx: number, dy: number, dz: number) => { let t = 0; while (t < 16) { const x = px + dx * t, y = py + dy * t, z = pz + dz * t; if (y > BOX.y1 || y < BOX.y0 || Math.abs(x) > BOX.x || z < BOX.z0 || z > BOX.z1) return { t, q: -1 }; const i = Math.floor((x + BOX.x) / cell), j = Math.floor((y - BOX.y0) / cell), k = Math.floor((z - BOX.z0) / cell); for (const q of grid[(k * ny + j) * nx + i] ?? []) if (Math.hypot(x - P[4 * q], y - P[4 * q + 1], z - P[4 * q + 2]) < P[4 * q + 3] * .92) return { t, q }; t += .05; } return { t, q: -1 }; };
  const dry: Float32Array[] = [], wet: Float32Array[] = [];
  const walk = (p: number[], d: number[], most: number) => { const pts = [...p]; for (let k = 0; k < most; k++) { const h = cast(p[0], p[1], p[2], d[0], d[1], d[2]); p = p.map((v, a) => v + d[a] * (h.t - .03)); pts.push(...p); if (h.q < 0) break; const c = [0, 1, 2].map(a => (p[a] - P[4 * h.q + a]) / P[4 * h.q + 3]); let v = [0, 0, 0]; do v = [rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1]; while (Math.hypot(v[0], v[1], v[2]) > 1); v = v.map((q, a) => q * .95 + c[a]); const m = Math.hypot(v[0], v[1], v[2]) || 1; d = v.map(q => q / m); } return pts; };
  // a path is followed both ways from a point in the open, so that every one shown crosses the gap the camera is in
  for (let i = 0; i < 300 && dry.length < 30; i++) { const z = -6.5 + 9 * ((i * .618) % 1), t = tunnel(z), p = [t[0] + (rnd() - .5) * .9, t[1] + (rnd() - .5) * .9, z]; if (hits(p[0], p[1], p[2], .03, 1) > 0) continue; const a = rnd() * 6.283, y = .35 + rnd() * .6, q = Math.sqrt(1 - y * y), d = [Math.cos(a) * q, y, Math.sin(a) * q], up = walk(p, d, 9), down = walk(p, d.map(v => -v), 9), back: number[] = []; for (let k = up.length - 3; k >= 3; k -= 3) back.push(up[k], up[k + 1], up[k + 2]); const all = [...back, ...down]; if (all.length > 15) dry.push(Float32Array.from(all)); }
  for (let i = 0; i < 26; i++) { const z0 = -8 + rnd() * 9; let p = [(rnd() - .5) * (4 + Math.abs(z0) * .7), BOX.y1, z0], d = [.12, -1, -.06]; const pts = [...p]; for (let k = 0; k < 3; k++) { const L = 2.4 + rnd() * 6; p = p.map((v, a) => v + d[a] * L); pts.push(...p); if (p[1] < BOX.y0) break; const b = .42; d = d.map(v => v + (rnd() - .5) * b); const m = Math.hypot(d[0], d[1], d[2]); d = d.map(v => v / m); } wet.push(Float32Array.from(pts)); }
  return { id: job.id, count: n, inst, open, dry, wet, scale: S };
}
if (typeof document === 'undefined' && typeof self !== 'undefined') self.onmessage = (e: MessageEvent<PackJob>) => { const b = build(e.data); self.postMessage(b, { transfer: [b.inst.buffer, b.open.buffer] }); };
export { build };
