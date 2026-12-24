/** NSGA-II (Deb et al. 2002), two or more objectives, all minimised. No DOM, no solver: the caller asks for
 *  a batch of points, evaluates them wherever it likes and tells the results back. Same seed, same run. */
export type Rng = () => number;
export function rng(seed: number): Rng { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const dominates = (a: number[], b: number[]) => { let better = false; for (let i = 0; i < a.length; i++) { if (a[i] > b[i]) return false; if (a[i] < b[i]) better = true; } return better; };

/** Fast non-dominated sort: index lists, best front first. With `bad` (constraint violation, 0 = legal) a legal
 *  point beats an illegal one and a smaller violation beats a larger one (Deb's constrained domination). */
export function sortFronts(f: number[][], bad?: number[]): number[][] {
  const n = f.length, count = new Array<number>(n).fill(0), beats: number[][] = f.map(() => []);
  const wins = (a: number, b: number) => bad && (bad[a] > 0 || bad[b] > 0) ? bad[a] < bad[b] : dominates(f[a], f[b]);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (wins(i, j)) { beats[i].push(j); count[j]++; } else if (wins(j, i)) { beats[j].push(i); count[i]++; }
  }
  const out: number[][] = [];
  let cur = count.flatMap((c, i) => c === 0 ? [i] : []);
  while (cur.length) {
    out.push(cur); const next: number[] = [];
    for (const i of cur) for (const j of beats[i]) if (--count[j] === 0) next.push(j);
    cur = next;
  }
  return out;
}
/** Crowding distance of each member of one front, in the order given. Ends of the front get Infinity. */
export function crowding(f: number[][], front: number[]): number[] {
  const d = new Array<number>(front.length).fill(0);
  if (front.length < 3) return d.fill(Infinity);
  for (let m = 0; m < f[front[0]].length; m++) {
    const o = front.map((_, i) => i).sort((a, b) => f[front[a]][m] - f[front[b]][m]), v = (k: number) => f[front[o[k]]][m];
    const span = v(o.length - 1) - v(0);
    d[o[0]] = d[o[o.length - 1]] = Infinity;
    if (span > 0) for (let k = 1; k < o.length - 1; k++) d[o[k]] += (v(k + 1) - v(k - 1)) / span;
  }
  return d;
}
/** Simulated binary crossover on [0,1], bounded form. */
export function sbx(a: number[], b: number[], eta: number, r: Rng): [number[], number[]] {
  const c = a.slice(), d = b.slice();
  for (let i = 0; i < a.length; i++) {
    if (r() > 0.5 || Math.abs(a[i] - b[i]) < 1e-12) continue;
    const lo = Math.min(a[i], b[i]), hi = Math.max(a[i], b[i]), u = r();
    const spread = (room: number) => { const al = 2 - (1 + (2 * room) / (hi - lo)) ** -(eta + 1); return u <= 1 / al ? (u * al) ** (1 / (eta + 1)) : (1 / (2 - u * al)) ** (1 / (eta + 1)); };
    const p = clamp(0.5 * (lo + hi - spread(lo) * (hi - lo))), q = clamp(0.5 * (lo + hi + spread(1 - hi) * (hi - lo)));
    [c[i], d[i]] = r() < 0.5 ? [p, q] : [q, p];
  }
  return [c, d];
}
/** Polynomial mutation on [0,1], bounded form. Changes x in place. */
export function mutate(x: number[], eta: number, rate: number, r: Rng) {
  for (let i = 0; i < x.length; i++) {
    if (r() >= rate) continue;
    const u = r(), k = 1 / (eta + 1);
    x[i] = clamp(x[i] + (u < 0.5 ? (2 * u + (1 - 2 * u) * (1 - x[i]) ** (eta + 1)) ** k - 1 : 1 - (2 * (1 - u) + (2 * u - 1) * x[i] ** (eta + 1)) ** k));
  }
}
/** Latin hypercube: random points that cover every slice of every variable once. */
export function spread(n: number, vars: number, r: Rng): number[][] {
  const out = Array.from({ length: n }, () => new Array<number>(vars));
  for (let v = 0; v < vars; v++) {
    const o = out.map((_, i) => i);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
    out.forEach((x, i) => { x[v] = (o[i] + r()) / n; });
  }
  return out;
}
const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** Area dominated by a two-objective set, up to the reference corner. Grows as a front improves. */
export function hypervolume(f: number[][], ref: [number, number]): number {
  let area = 0, y = ref[1];
  for (const [a, b] of f.filter(p => p[0] < ref[0] && p[1] < ref[1]).sort((p, q) => p[0] - q[0] || p[1] - q[1])) if (b < y) { area += (ref[0] - a) * (y - b); y = b; }
  return area;
}

export interface Options { vars: number; size: number; seed: number; /** size of the opening random batch, default `size` */ first?: number; etaC?: number; etaM?: number }
export class Nsga2 {
  x: number[][] = []; f: number[][] = []; rank: number[] = []; crowd: number[] = []; bad: number[] = [];
  private r: Rng; private asked: number[][] = [];
  private o: Options;
  constructor(o: Options) { this.o = o; this.r = rng(o.seed); }
  /** Next batch of points to evaluate: evenly spread at random first, then children of the current population. */
  ask(): number[][] {
    const { vars, size, first = size, etaC = 5, etaM = 10 } = this.o, kids: number[][] = [];
    if (!this.x.length) kids.push(...spread(first, vars, this.r));
    else while (kids.length < size) for (const k of sbx(this.pick(), this.pick(), etaC, this.r)) { mutate(k, etaM, 1 / vars, this.r); if (kids.length < size) kids.push(k); }
    return this.asked = kids;
  }
  /** Objectives of the last batch, in order. Parents and children then compete for the places. */
  tell(f: number[][], bad = f.map(() => 0)) {
    if (f.length !== this.asked.length) throw new Error('One result per asked point is needed.');
    const x = [...this.x, ...this.asked], g = [...this.f, ...f], v = [...this.bad, ...bad], keep: number[] = [], rank: number[] = [], crowd: number[] = [];
    sortFronts(g, v).forEach((front, k) => {
      const room = this.o.size - keep.length; if (room <= 0) return;
      const d = crowding(g, front), seen = new Set<string>(), o = front.map((_, i) => i);
      front.forEach((p, i) => { const k = g[p].join(); if (seen.has(k)) d[i] = -1; else seen.add(k); }); // copies go last
      if (front.length > room) o.sort((a, b) => d[b] - d[a]);
      for (const i of o.slice(0, room)) { keep.push(front[i]); rank.push(k); crowd.push(d[i]); }
    });
    this.x = keep.map(i => x[i]); this.f = keep.map(i => g[i]); this.bad = keep.map(i => v[i]); this.rank = rank; this.crowd = crowd; this.asked = [];
  }
  private pick() { const n = this.x.length, a = Math.floor(this.r() * n), b = Math.floor(this.r() * n); return this.x[this.rank[a] < this.rank[b] || (this.rank[a] === this.rank[b] && this.crowd[a] > this.crowd[b]) ? a : b]; }
}
