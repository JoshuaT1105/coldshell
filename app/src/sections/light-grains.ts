/** Worker: packs real-size grains from the recipe into a small block of paint and works out where binder sits and where air is.
 *  Grain sizes follow the recipe's lognormal distribution (median by volume); binder fills the places closest to grains until the
 *  solid share matches the recipe, so grain, binder and air volumes are true to the recipe. */
import { FILLER_IDS, type Recipe } from '../core/types.ts';
export interface GrainJob { id: number; recipe: Recipe; air: number; /** height of the picture, um */ frame: number }
export interface GrainBlock {
  id: number; frame: number; count: number;
  /** per grain: x, y, z, radius, kind, seed, shade, 0 (um; y up from the paint surface, z towards the viewer) */ inst: Float32Array;
  /** distance to binder, bytes; +-range um */ field: Uint8Array; dim: [number, number, number]; lo: [number, number, number]; hi: [number, number, number]; range: number;
}
/** Picture height that keeps fine and coarse grains readable while still showing the difference. */
export function frameFor(r: Recipe) {
  let v = 0, s = 0; for (const f of r.fillers) { v += f.share; s += f.share * Math.log(f.d50); }
  return 8.5 * ((v > 0 ? Math.exp(s / v) : 0.7) / 0.7) ** 0.62;
}
function build(job: GrainJob): GrainBlock {
  let seed = 20261 >>> 0;
  const rnd = () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.2831853 * rnd());
  const H = job.frame, hw = 1.25 * H, dn = 0.8 * H, face = 0.34 * H, back = 0.95 * H, crust = 0.3 * H;
  const noise = (x: number, y: number) => Math.sin(x * 2.1 + Math.sin(y * 1.7)) * 0.5 + Math.sin(y * 2.9 + 1.3 + Math.sin(x * 3.3)) * 0.35 + Math.sin(x * 6.1 + y * 5.3) * 0.15;
  const front = (x: number, y: number) => (-0.035 + 0.03 * noise(x * 5 / H, y * 5 / H)) * H;
  const top = (x: number, z: number) => (-0.014 + 0.012 * noise(x * 6 / H + 9, z * 6 / H)) * H;

  // sizes: number-weighted lognormal with the same width as the volume-weighted one (Hatch-Choate)
  const vol = 2 * hw * (dn * face + crust * (back - face)), solids = 1 - job.air, tiny = H / 900, big = H * 0.17;
  const g: { r: number; k: number }[] = [];
  for (const f of job.recipe.fillers) {
    if (f.share <= 0) continue;
    const s = Math.max(0.02, Math.log(f.sigma)), m = f.d50 * Math.exp(-3 * s * s), mean = Math.PI / 6 * m ** 3 * Math.exp(4.5 * s * s);
    const n = Math.min(26000, Math.round(vol * solids * f.share / mean));
    for (let i = 0; i < n; i++) { const r = m * Math.exp(s * gauss()) / 2; if (r > tiny) g.push({ r: Math.min(r, big), k: FILLER_IDS.indexOf(f.id) }); }
  }
  g.sort((a, b) => b.r - a.r);
  // random sequential packing, largest first
  const cell = H / 22, nx = Math.ceil(2 * hw / cell) + 2, ny = Math.ceil(dn / cell) + 2, nz = Math.ceil(back / cell) + 2, grid: number[][] = Array.from({ length: nx * ny * nz }, () => []);
  const P = new Float32Array(g.length * 4); let n = 0; const kind: number[] = [];
  const span = (v: number, r: number, m: number) => [Math.max(0, Math.floor((v - r) / cell)), Math.min(m - 1, Math.floor((v + r) / cell))];
  for (const { r, k } of g) {
    let best = Infinity, bx = 0, by = 0, bz = 0;
    for (let t = 0; t < 28 && best > 0; t++) {
      const x = (rnd() * 2 - 1) * hw, inCrust = rnd() < crust * (back - face) / (dn * face + crust * (back - face));
      const y = inCrust ? -rnd() * crust : -rnd() * dn, z = inCrust ? -face - rnd() * (back - face) : -rnd() * face;
      if (y > top(x, z) - 0.7 * r || z > front(x, y) + 0.15 * r) continue;
      const [x0, x1] = span(x + hw, r, nx), [y0, y1] = span(y + dn, r, ny), [z0, z1] = span(z + back, r, nz); let o = 0;
      for (let i = x0; i <= x1 && o < best; i++) for (let j = y0; j <= y1; j++) for (let l = z0; l <= z1; l++) for (const q of grid[(l * ny + j) * nx + i])
        o = Math.max(o, r + P[4 * q + 3] - Math.hypot(x - P[4 * q], y - P[4 * q + 1], z - P[4 * q + 2]));
      if (o < best) { best = o; bx = x; by = y; bz = z; }
    }
    if (best > 0.35 * r) continue;
    P.set([bx, by, bz, r], 4 * n); kind.push(k);
    const [x0, x1] = span(bx + hw, r, nx), [y0, y1] = span(by + dn, r, ny), [z0, z1] = span(bz + back, r, nz);
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) for (let l = z0; l <= z1; l++) grid[(l * ny + j) * nx + i].push(n);
    n++;
  }
  // smooth distance to the grains on a voxel grid
  const pad = 0.1 * H, lo: [number, number, number] = [-hw, -dn, -back], hi: [number, number, number] = [hw, pad, pad], h = H / 76;
  const dim = [0, 1, 2].map(a => Math.ceil((hi[a] - lo[a]) / h)) as [number, number, number], [X, Y, Z] = dim, R = H / 17, kk = R / 5;
  const st = dim.map((d, a) => (hi[a] - lo[a]) / d), sum = new Float32Array(X * Y * Z);
  for (let q = 0; q < n; q++) {
    const x = P[4 * q], y = P[4 * q + 1], z = P[4 * q + 2], r = P[4 * q + 3], reach = r + R;
    const a = [x, y, z].map((v, i) => [Math.max(0, Math.ceil((v - reach - lo[i]) / st[i] - 0.5)), Math.min(dim[i] - 1, Math.floor((v + reach - lo[i]) / st[i] - 0.5))]);
    for (let l = a[2][0]; l <= a[2][1]; l++) { const dz = lo[2] + (l + 0.5) * st[2] - z; for (let j = a[1][0]; j <= a[1][1]; j++) { const dy = lo[1] + (j + 0.5) * st[1] - y, e = dz * dz + dy * dy; if (e > reach * reach) continue; const o = (l * Y + j) * X;
      for (let i = a[0][0]; i <= a[0][1]; i++) { const dx = lo[0] + (i + 0.5) * st[0] - x, d = Math.sqrt(e + dx * dx) - r; if (d < R) sum[o + i] += Math.exp(-Math.max(d, -r) / kk); } } }
  }
  const far = Math.exp(-R / kk);
  for (let i = 0; i < sum.length; i++) sum[i] = -kk * Math.log(sum[i] + far);
  // threshold that leaves the recipe's share of air, measured in the well-filled part of the block
  const hist = new Uint32Array(512); let total = 0;
  const bin = (v: number) => Math.min(511, Math.max(0, Math.floor((v / R + 1) * 256)));
  for (let l = 0; l < Z; l++) for (let j = 0; j < Y; j++) { const y = lo[1] + (j + 0.5) * st[1], z = lo[2] + (l + 0.5) * st[2]; if (y > -0.06 * H || z > -0.08 * H || (z < -face * 0.9 && y < -crust * 0.8)) continue; for (let i = 0; i < X; i += 2) { hist[bin(sum[(l * Y + j) * X + i])]++; total++; } }
  let cut = 0; for (let a = 0; cut < 511 && a < total * solids; cut++) a += hist[cut];
  const c = job.air <= 0.002 || !n ? 9 * R : (cut / 256 - 1) * R, range = H / 14, field = new Uint8Array(sum.length);
  for (let l = 0; l < Z; l++) { const z = lo[2] + (l + 0.5) * st[2]; for (let j = 0; j < Y; j++) { const y = lo[1] + (j + 0.5) * st[1]; for (let i = 0; i < X; i++) {
    const x = lo[0] + (i + 0.5) * st[0], o = (l * Y + j) * X + i, deep = z < -face && y < -crust;
    const f = Math.max(deep ? -range : sum[o] - c, z - front(x, y), y - top(x, z)); // cut face and top surface trim the binder
    field[o] = Math.min(255, Math.max(0, Math.round((f / range * 0.5 + 0.5) * 255)));
  } } }
  const inst = new Float32Array(n * 8);
  for (let q = 0; q < n; q++) { inst.set(P.subarray(4 * q, 4 * q + 4), 8 * q); inst[8 * q + 4] = kind[q]; inst[8 * q + 5] = rnd(); inst[8 * q + 6] = rnd(); }
  return { id: job.id, frame: H, count: n, inst, field, dim, lo, hi, range };
}
if (typeof document === 'undefined' && typeof self !== 'undefined') self.onmessage = (e: MessageEvent<GrainJob>) => { const b = build(e.data); self.postMessage(b, { transfer: [b.inst.buffer, b.field.buffer] }); };
export { build };
