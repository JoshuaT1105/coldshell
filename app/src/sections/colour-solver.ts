/** How little sunlight can a surface of a given colour absorb? No DOM here, so Node can test it.
 *
 *  Unknown: reflectance r(i) at each wavelength node, 0 <= r <= cap. Wanted: the colour seen under daylight (three
 *  weighted sums of r equal X, Y, Z) with as much sunlight reflected as possible. This is a linear programme with three
 *  equality rows. Its dual has three unknowns p, one per row: minimise p.t + sum cap * max(0, sun - p.c). We walk between
 *  vertices of that dual with a bounded simplex method, so the optimum is exact, not approximate, and the spectrum is
 *  "bang-bang": at its cap where sun > p.c, at zero where sun < p.c, and in between at no more than three nodes. */
export interface Table { nm: number[]; /** W/m2 of sunlight per node */ sun: number[]; /** daylight x eye response per node, perfect white has Y = 1 */ x: number[]; y: number[]; z: number[] }
export type V3 = [number, number, number];
export interface Coolest {
  /** false = no spectrum under the cap has this colour */ exact: boolean;
  /** largest share of the requested brightness that can be reached with the same hue */ scale: number;
  xyz: V3; r: Float64Array; /** dual prices */ price: V3; /** dual value minus reflected sunlight, 0 at the optimum */ gap: number;
}
const EPS = 1e-10;

export function lineariseHex(hex: string): V3 {
  const n = parseInt(hex.slice(1), 16), f = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return [f(n >> 16 & 255), f(n >> 8 & 255), f(n & 255)];
}
export const luminance = (hex: string) => { const [r, g, b] = lineariseHex(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** X,Y,Z of a screen colour, scaled so that #ffffff is exactly the table's perfect white. */
export function toXYZ(hex: string, t: Table): V3 {
  const sum = (a: number[]) => a.reduce((p, q) => p + q, 0), white: V3 = [sum(t.x), sum(t.y), sum(t.z)];
  const prim = [[0.64, 0.33], [0.30, 0.60], [0.15, 0.06]].map(([x, y]): V3 => [x / y, 1, (1 - x - y) / y]); // sRGB primaries
  const s = solve3(prim as [V3, V3, V3], white), rgb = lineariseHex(hex);
  return [0, 1, 2].map(k => prim.reduce((a, p, j) => a + p[k] * s[j] * rgb[j], 0)) as V3;
}
export function xyzOf(t: Table, r: ArrayLike<number>): V3 {
  const o: V3 = [0, 0, 0];
  for (let i = 0; i < t.nm.length; i++) { o[0] += t.x[i] * r[i]; o[1] += t.y[i] * r[i]; o[2] += t.z[i] * r[i]; }
  return o;
}
export function sunlight(t: Table, r: ArrayLike<number>) { let s = 0; for (let i = 0; i < t.nm.length; i++) s += t.sun[i] * r[i]; return s; }

/** Solves a u + b v + c w = t for columns [a, b, c]. */
function solve3([a, b, c]: [V3, V3, V3], t: V3): V3 {
  const x = (p: V3, q: V3): V3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], d = (p: V3, q: V3) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const bc = x(b, c), D = d(a, bc);
  return [d(t, bc) / D, d(a, x(t, c)) / D, d(a, x(b, t)) / D];
}
/** Row prices p with p.col = value for each of the three basis columns. */
function prices([a, b, c]: [V3, V3, V3], v: V3): V3 { return solve3([[a[0], b[0], c[0]], [a[1], b[1], c[1]], [a[2], b[2], c[2]]], v); }

export function coolest(t: Table, cap: ArrayLike<number>, target: V3): Coolest {
  const n = t.nm.length, S = n, M = n + 4; // nodes, then the brightness share S, then three artificial columns
  const col: V3[] = [], hi = new Float64Array(M), x = new Float64Array(M), where = new Int8Array(M);
  for (let i = 0; i < n; i++) { col.push([t.x[i], t.y[i], t.z[i]]); hi[i] = Math.max(0, cap[i]); if (!t.x[i] && !t.y[i] && !t.z[i]) { x[i] = hi[i]; where[i] = 1; } } // the eye sees nothing here: free to reflect
  col.push([-target[0], -target[1], -target[2]], [1, 0, 0], [0, 1, 0], [0, 0, 1]); hi[S] = 1;
  const basis = [S + 1, S + 2, S + 3]; let p: V3 = [0, 0, 0];
  const run = (value: (j: number) => number) => {
    for (let it = 0; it < 4000; it++) {
      const B = basis.map(j => col[j]) as [V3, V3, V3], v = basis.map(value) as V3; p = prices(B, v);
      // after many steps fall back to the lowest-index rule, which cannot cycle
      let best = EPS, enter = -1;
      for (let j = 0; j <= S; j++) {
        if (basis.includes(j) || hi[j] <= 0) continue;
        const g = value(j) - p[0] * col[j][0] - p[1] * col[j][1] - p[2] * col[j][2], gain = where[j] ? -g : g;
        if (gain > best) { enter = j; if (it > 1500) break; best = gain; }
      }
      if (enter < 0) return;
      const dir = where[enter] ? -1 : 1, d = solve3(B, col[enter]);
      let step = hi[enter], leave = -1;
      for (let k = 0; k < 3; k++) {
        const move = -dir * d[k], j = basis[k];
        if (Math.abs(move) < 1e-12) continue;
        const room = Math.max(0, (move > 0 ? hi[j] - x[j] : x[j]) / Math.abs(move));
        if (room < step - 1e-15 || (room <= step && leave >= 0 && Math.abs(d[k]) > Math.abs(d[leave]))) { step = room; leave = k; }
      }
      for (let k = 0; k < 3; k++) x[basis[k]] -= dir * d[k] * step;
      x[enter] += dir * step;
      if (leave < 0) { where[enter] = where[enter] ? 0 : 1; x[enter] = where[enter] ? hi[enter] : 0; continue; }
      const out = basis[leave]; where[out] = hi[out] > 0 && x[out] > hi[out] / 2 ? 1 : 0; x[out] = where[out] ? hi[out] : 0;
      basis[leave] = enter;
    }
    throw new Error('The colour search did not settle.');
  };
  run(j => j === S ? 1 : 0); // how bright can this hue get under the cap?
  const reach = Math.min(1, x[S]);
  // At the very edge of what the cap allows only one spectrum is left and the arithmetic is delicate; step 0.05% inside.
  if (basis.includes(S) || reach < 1) { const inside = 0.9995 * reach, o = coolest(t, cap, target.map(v => v * inside) as V3); return { ...o, exact: reach > 1 - 1e-6, scale: reach }; }
  hi[S] = 0; let sun = 0; for (const v of t.sun) sun += v; // brightness is settled; now reflect as much sunlight as possible
  run(j => j < n ? t.sun[j] / sun : 0);
  const r = x.slice(0, n), q = p.map(v => v * sun) as V3; for (let i = 0; i < n; i++) r[i] = Math.min(hi[i], Math.max(0, r[i]));
  let dual = q[0] * target[0] + q[1] * target[1] + q[2] * target[2];
  for (let i = 0; i < n; i++) dual += hi[i] * Math.max(0, t.sun[i] - q[0] * t.x[i] - q[1] * t.y[i] - q[2] * t.z[i]);
  return { exact: true, scale: 1, xyz: target, r, price: q, gap: dual - sunlight(t, r) };
}

/** Stand-in for an ordinary paint of the same colour: the smoothest visible spectrum that has it (least slope squared,
 *  clipped to 0..cap), then the same average reflectance carried flat through the ultraviolet and near infrared.
 *  `fallback` is used where the colour is so extreme that hardly any choice of spectrum is left. */
export function ordinary(t: Table, cap: ArrayLike<number>, target: V3, fallback: ArrayLike<number>): { r: Float64Array; visible: number; smooth: boolean } {
  const n = t.nm.length, lo = t.nm.indexOf(380), hi = t.nm.indexOf(780), step = 5, m = (hi - lo) / step + 1; // 10 nm knots on the 2 nm grid
  const C = [new Float64Array(m), new Float64Array(m), new Float64Array(m)], top = new Float64Array(m);
  for (let i = lo; i <= hi; i++) { const u = (i - lo) / step, a = Math.min(m - 2, Math.floor(u)), f = u - a; [t.x, t.y, t.z].forEach((c, k) => { C[k][a] += c[i] * (1 - f); C[k][a + 1] += c[i] * f; }); }
  for (let j = 0; j < m; j++) top[j] = cap[lo + j * step];
  const fixed = new Float64Array(m).fill(NaN); let knots: Float64Array | null = null;
  for (let tries = 0; tries < 30; tries++) {
    const N = m + 3, A = Array.from({ length: N }, () => new Float64Array(N + 1));
    for (let j = 0; j < m; j++) {
      if (!Number.isNaN(fixed[j])) { A[j][j] = 1; A[j][N] = fixed[j]; }
      else { if (j) { A[j][j] += 1; A[j][j - 1] -= 1; } if (j < m - 1) { A[j][j] += 1; A[j][j + 1] -= 1; } for (let k = 0; k < 3; k++) A[j][m + k] = C[k][j]; }
      for (let k = 0; k < 3; k++) A[m + k][j] = C[k][j];
    }
    for (let k = 0; k < 3; k++) A[m + k][N] = target[k];
    const s = gauss(A); if (!s) break;
    let bad = false;
    for (let j = 0; j < m; j++) if (Number.isNaN(fixed[j]) && (s[j] < -1e-9 || s[j] > top[j] + 1e-9)) { fixed[j] = s[j] < 0 ? 0 : top[j]; bad = true; }
    if (!bad) { knots = s.slice(0, m); break; }
  }
  const r = new Float64Array(n);
  for (let i = lo; i <= hi; i++) { if (!knots) { r[i] = fallback[i]; continue; } const u = (i - lo) / step, a = Math.min(m - 2, Math.floor(u)); r[i] = knots[a] + (knots[a + 1] - knots[a]) * (u - a); }
  if (knots) { const got = xyzOf(t, r); if (got.some((v, k) => Math.abs(v - target[k]) > 1e-4)) { knots = null; for (let i = lo; i <= hi; i++) r[i] = fallback[i]; } }
  let a = 0, b = 0; for (let i = lo; i <= hi; i++) { a += t.sun[i] * r[i]; b += t.sun[i]; }
  const visible = a / b;
  for (let i = 0; i < n; i++) if (i < lo || i > hi) r[i] = Math.min(visible, cap[i]);
  return { r, visible, smooth: !!knots };
}
/** Plain elimination with row pivoting; rows are [coefficients..., right-hand side]. */
function gauss(A: Float64Array[]): Float64Array | null {
  const n = A.length;
  for (let c = 0; c < n; c++) {
    let p = c; for (let i = c + 1; i < n; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
    if (Math.abs(A[p][c]) < 1e-13) return null;
    [A[c], A[p]] = [A[p], A[c]];
    for (let i = c + 1; i < n; i++) { const f = A[i][c] / A[c][c]; if (f) for (let j = c; j <= n; j++) A[i][j] -= f * A[c][j]; }
  }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) { let s = A[i][n]; for (let j = i + 1; j < n; j++) s -= A[i][j] * x[j]; x[i] = s / A[i][i]; }
  return x;
}
/** Linear interpolation of a film spectrum (um grid) onto the table's nodes; ends held. */
export function resample(nm: number[], lam: ArrayLike<number>, v: ArrayLike<number>, n: number): Float64Array {
  let k = 0;
  return Float64Array.from(nm, w => { const u = w / 1000; while (k < n - 2 && lam[k + 1] < u) k++; const f = Math.min(1, Math.max(0, (u - lam[k]) / (lam[k + 1] - lam[k]))); return v[k] + (v[k + 1] - v[k]) * f; });
}
