/** Turns solver output into what the stage draws: 100 traced rays, faint extra paths, light against depth, heat lines. */
import type { Store } from '../store.ts';
import { NS, NT, airOf, type Film, type PhotonPath, type Recipe } from '../core/types.ts';

export type Fate = PhotonPath['fate'];
export interface Ray {
  band: number; fate: Fate;
  /** um, z down; thinned for drawing */ pts: Float32Array;
  /** first steps at full detail, for the closest view */ near: Float32Array;
  /** true when `near` holds the whole path */ whole: boolean; /** path longer than the tracer stores, so it has no ending to show */ cut: boolean;
  /** unit direction after leaving the paint (x, y, z down); null when the ray does not leave */ exit: [number, number, number] | null;
}
export interface LightData { rays: Ray[]; ghosts: Ray[]; leave: number; absorbed: number; roof: number; /** exact shares */ share: { absorbed: number; roof: number }; /** light level at FLUX_BINS depths, 1 = incoming beam */ depth: Float32Array; thickness: number; draft: boolean }
export const FLUX_BINS = 32;

/** Band edges in um. Rays per band follow the energy in the band. */
const EDGES = [0.28, 0.4, 0.5, 0.6, 0.7, 0.9, 1.2, 1.8, 2.501];
/** ultraviolet (violet-white), visible (white to yolk), near infrared (orange). */
export const BAND_RGB: [number, number, number][] = [[0.80, 0.72, 1], [1, 0.95, 0.72], [1, 0.88, 0.42], [1, 0.79, 0.16], [1, 0.70, 0.05], [1, 0.58, 0.04], [0.97, 0.45, 0.06], [0.90, 0.34, 0.08]];

interface Band { i: number; w: number }
/** One wavelength stands for each band: the one whose solved reflectance is closest to the band average,
 *  so that eight wavelengths reproduce the full solve. */
function bands(st: Store, film: Film): Band[] {
  const { lam, sun } = st.engine.info; const out: Band[] = []; let total = 0;
  for (let b = 0; b + 1 < EDGES.length; b++) {
    let e = 0, r = 0; const ids: number[] = [];
    for (let i = 0; i < NS; i++) if (lam[i] >= EDGES[b] && lam[i] < EDGES[b + 1]) { e += sun[i]; r += sun[i] * film.rNormal[i]; ids.push(i); }
    r /= e; total += e;
    out.push({ i: ids.reduce((a, c) => Math.abs(film.rNormal[c] - r) < Math.abs(film.rNormal[a] - r) ? c : a), w: e });
  }
  out.forEach(b => { b.w /= total; }); return out;
}
/** Whole numbers with a fixed sum (largest remainder). */
function share(v: number[], sum: number) {
  const t = v.reduce((a, b) => a + b, 0) || 1, x = v.map(q => q / t * sum), n = x.map(Math.floor);
  let left = sum - n.reduce((a, b) => a + b, 0);
  for (const i of x.map((q, k) => [q - n[k], k]).sort((a, b) => b[0] - a[0]).map(q => q[1])) { if (left-- <= 0) break; n[i]++; }
  return n;
}
/** Drops points closer together than a step that grows until the path fits in `max` points. */
function thin(p: Float64Array, max: number) {
  const n = p.length / 3;
  for (let eps = 1.2; ; eps *= 1.5) {
    const o = [p[0], p[1], p[2]]; let k = 0;
    for (let i = 1; i < n; i++) if (i === n - 1 || Math.hypot(p[3 * i] - p[3 * k], p[3 * i + 1] - p[3 * k + 1], p[3 * i + 2] - p[3 * k + 2]) > eps) { o.push(p[3 * i], p[3 * i + 1], p[3 * i + 2]); k = i; if (o.length > 3 * max) break; }
    if (o.length <= 3 * max) return Float32Array.from(o);
  }
}
function toRay(p: PhotonPath, band: number, n: number, max: number, cut = false, near = 700): Ray {
  const q = p.pts, m = q.length; let exit: Ray['exit'] = null;
  if (p.fate === 'out' && !cut) {
    if (m < 6) exit = [0, 0, -1]; // reflected by the front surface at normal incidence
    else { // Snell: the sideways part of the direction grows by the refractive index
      const d = [q[m - 3] - q[m - 6], q[m - 2] - q[m - 5], q[m - 1] - q[m - 4]], l = Math.hypot(...d) || 1, x = n * d[0] / l, y = n * d[1] / l;
      exit = [x, y, -Math.sqrt(Math.max(0.0004, 1 - x * x - y * y))];
    }
  }
  return { band, fate: p.fate, pts: thin(q, max), near: Float32Array.from(q.subarray(0, 3 * near)), whole: m <= 3 * near, cut, exit };
}

/** A few hundred paths give a noisy profile. Light rises to one peak near the surface and only gets weaker below it, so noise that says
 *  otherwise is averaged out on both sides of the peak. */
export function settle(d: Float32Array) {
  const top = d.indexOf(Math.max(...d));
  for (const step of [1, -1]) {
    const runs: [number, number][] = [];
    for (let i = top; i >= 0 && i < d.length; i += step) { let r: [number, number] = [d[i], 1]; while (runs.length && runs[runs.length - 1][0] < r[0]) { const q = runs.pop()!; r = [(q[0] * q[1] + r[0] * r[1]) / (q[1] + r[1]), q[1] + r[1]]; } runs.push(r); }
    let i = top; for (const [v, n] of runs) for (let k = 0; k < n; k++, i += step) d[i] = v;
  }
  for (let k = 0; k < 6; k++) for (let q = 1, a = d[0]; q < d.length; q++) { const c = d[q]; d[q] = (a + 2 * c + (d[q + 1] ?? c)) / 4; a = c; }
}
/** Thins paths in short slices so that scrolling stays smooth. */
async function gently(jobs: (() => Ray)[]) {
  const o: Ray[] = []; let t = performance.now();
  for (const j of jobs) { o.push(j()); if (performance.now() - t > 8) { await new Promise(r => setTimeout(r)); t = performance.now(); } }
  return o;
}
/** Well-separated random streams. */
const seed = (a: number, b: number) => (Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca77)) >>> 0;
const PATHS = 60, MAX_PTS = 2100; // keeps one call inside the solver's output buffer
/** The full solve as whole rays out of 100. The picture hands out exactly these, so its counts match every other number on the page. */
export function hundred(f: Film) { const absorbed = Math.max(0, 1 - f.rSolar - f.toRoof), leave = Math.min(100, Math.max(0, Math.round(100 * f.rSolar))), lost = 100 - leave, roof = Math.round(lost * f.toRoof / (absorbed + f.toRoof || 1)); return { leave, absorbed: lost - roof, roof, share: { absorbed, roof: f.toRoof } }; }
/** `draft` is the quick version used while a slider moves. Resolves to null once `stale` says a newer recipe is waiting. */
export async function trace(st: Store, r: Recipe, film: Film, draft: boolean, stale = () => false): Promise<LightData | null> {
  const bs = bands(st, film), eng = st.engine;
  const depth = new Float32Array(FLUX_BINS), dz = r.thickness / FLUX_BINS;
  const pool: { ray: () => Ray; fate: Fate; full: boolean }[][] = [];
  const tally = bs.map(() => [0, 0, 0]);
  await Promise.all(bs.map(async (b, k) => {
    const a = await eng.photons(r, b.i, draft ? 24 : PATHS, seed(k, 0), MAX_PTS); tally[k] = [a.reflected, a.absorbed, a.toRoof];
    if (!draft) { // the counting runs in short batches, so that a new recipe never waits long for a free worker
      const t = [0, 0, 0]; for (let j = 0; j < 5 && !stale(); j++) { const s = await eng.photons(r, b.i, 320, seed(k, j + 1), 1); t[0] += s.reflected / 5; t[1] += s.absorbed / 5; t[2] += s.toRoof / 5; }
      tally[k] = t;
    }
    const f = b.w / a.paths.length / dz;
    for (const p of a.paths) for (let i = 3, q = p.pts; i < q.length; i += 3) {
      depth[Math.min(FLUX_BINS - 1, Math.max(0, (q[i + 2] + q[i - 1]) / 2 / dz | 0))] += f * Math.hypot(q[i] - q[i - 3], q[i + 1] - q[i - 2], q[i + 2] - q[i - 1]);
    }
    const n = film.nSurf[b.i] || 1.35;
    pool[k] = a.paths.map(p => { const full = p.pts.length < 3 * MAX_PTS; return { ray: () => toRay(p, k, n, 90, !full), fate: p.fate, full }; });
  }));
  if (stale()) return null;
  settle(depth);
  const { leave, absorbed, roof, share: exact } = hundred(film);
  // rays that end inside are rare: keep tracing where they are likeliest until every one shown is a real, complete path
  const whole = (f: Fate) => pool.reduce((a, p) => a + p.filter(q => q.fate === f && q.full).length, 0);
  if (!draft) for (const [f, j, n] of [['absorbed', 1, absorbed], ['roof', 2, roof]] as [Fate, number, number][]) {
    const order = bs.map((b, k) => [b.w * tally[k][j], k]).sort((a, b) => b[0] - a[0]).filter(q => q[0] > 0).slice(0, 3);
    for (let t = 0; t < 7 && whole(f) < n && order.length; t++) {
      if (stale()) return null;
      const k = order[t % order.length][1], more = await eng.photons(r, bs[k].i, 220, seed(k, 50 + t), 6000), nn = film.nSurf[bs[k].i] || 1.35;
      for (const p of more.paths) if (p.fate !== 'out') pool[k].push({ ray: () => toRay(p, k, nn, 110), fate: p.fate, full: p.pts.length < 18000 });
    }
  }
  const FATES: Fate[] = ['out', 'absorbed', 'roof'];
  // hand out the fates: each absorbed or roof-bound ray goes to the band where it is most likely
  const per = share(bs.map(b => b.w), 100), want = per.map(n => [n, 0, 0]);
  for (const [f, n] of [[1, absorbed], [2, roof]] as const) {
    const some = whole(FATES[f]) > 0, e = bs.map((b, k) => some && !pool[k].some(p => p.full && p.fate === FATES[f]) ? -9 : 100 * b.w * tally[k][f]);
    for (let i = 0; i < n; i++) { const k = e.map((v, q) => want[q][0] > 0 ? v : -99).reduce((a, v, q, l) => v > l[a] ? q : a, 0); want[k][0]--; want[k][f]++; e[k] -= 1; }
  }
  const picks: (() => Ray)[] = [], used = new Set<unknown>();
  want.forEach((w, k) => w.forEach((n, f) => {
    // a path cut short by the point limit has no ending to draw, so whole ones come first
    const c = pool[k].filter(p => p.fate === FATES[f]).sort((a, b) => +b.full - +a.full);
    for (let i = 0; i < n; i++) { const p = c.length ? c[i % c.length] : pool[k][i % pool[k].length]; used.add(p); picks.push(p.ray); }
  }));
  const rays = await gently(picks.map((_, i) => picks[(i * 37) % picks.length])); // mixes the bands, so neighbours on screen differ
  const ghosts = draft ? [] : await gently(pool.flatMap((p, k) => p.filter(q => !used.has(q)).slice(0, Math.round(bs[k].w * 260)).map(q => q.ray)));
  return { rays, ghosts, leave, absorbed, roof, share: exact, depth, thickness: r.thickness, draft };
}

export interface Heat { /** W/m2 leaving as thermal radiation */ up: number; /** W/m2 absorbed from the sky */ down: number; sun: number }
/** The engine reports net cooling at air temperature. Emission follows from the solved spectrum, and the sky term from the difference. */
export function heat(st: Store): Heat {
  const lam = st.engine.info.lam, e = (tK: number) => {
    let s = 0, bb = 0;
    const f = (i: number) => { const l = lam[i], b = Math.PI * 1.191042972e8 / l ** 5 / (Math.exp(1.438776877e4 / (l * tK)) - 1); return [b, b * (1 - st.film.rHemi[i])]; };
    for (let i = NS + 1; i < NS + NT; i++) { const a = f(i - 1), b = f(i), d = (lam[i] - lam[i - 1]) / 2; bb += d * (a[0] + b[0]); s += d * (a[1] + b[1]); }
    return s + Math.max(0, 5.670374419e-8 * tK ** 4 - bb) * (1 - st.film.rHemi[NS + NT - 1]);
  };
  const w = st.scene.w;
  return { up: e(st.result.surfaceC + 273.15), down: e(w.airC + 273.15) - st.film.solarAbs * w.sun - st.result.power, sun: w.sun };
}
/** Changes to the recipe that alter the drawn grains. */
export const grainKey = (r: Recipe) => JSON.stringify([airOf(r), r.fillers.filter(f => f.share > 0)]);
