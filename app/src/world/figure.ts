/** A person 1.7 m tall, as an architect would model one: smooth, single-coloured, no face. Built from rounded limbs melted
 *  together, then turned into a mesh by surface nets. */
import { BufferAttribute, BufferGeometry } from 'three';

type P = [number, number, number]; type Limb = [P, P, number, number, number?];
const LIMBS: Limb[] = [ // from, to, radius at each end, softness of the join
  [[-.085, .90, 0], [-.095, .49, .012], .082, .056], [[-.095, .49, .012], [-.10, .095, -.018], .055, .037], [[-.10, .045, -.02], [-.125, .032, .135], .040, .030],
  [[.085, .90, 0], [.075, .49, .05], .082, .056], [[.075, .49, .05], [.10, .095, -.005], .055, .037], [[.10, .045, -.005], [.13, .032, .15], .040, .030],
  [[-.055, .93, 0], [.055, .93, 0], .108, .108], [[0, 1.0, 0], [0, 1.24, -.012], .112, .126], [[-.075, 1.30, -.015], [.075, 1.30, -.015], .098, .098], [[-.12, 1.385, -.015], [.12, 1.385, -.015], .052, .052], [[0, 1.40, -.012], [0, 1.50, .008], .047, .044],
  [[-.165, 1.375, -.015], [-.225, 1.10, -.03], .052, .039], [[-.225, 1.10, -.03], [-.215, .86, .045], .038, .028], [[-.215, .86, .045], [-.205, .77, .065], .030, .020],
  [[.165, 1.375, -.015], [.235, 1.12, .035], .052, .039], [[.235, 1.12, .035], [.165, 1.24, .255], .038, .027], [[.165, 1.24, .255], [.145, 1.29, .33], .029, .018],
  [[0, 1.575, .012], [0, 1.625, .006], .073, .080], [[0, 1.63, -.035], [0, 1.60, -.055], .072, .052],
];
function field(x: number, y: number, z: number) {
  let e = 0; for (const [a, b, r0, r1] of LIMBS) { const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], t = Math.min(1, Math.max(0, ((x - a[0]) * bx + (y - a[1]) * by + (z - a[2]) * bz) / (bx * bx + by * by + bz * bz))); const flat = y > .98 && y < 1.44 && Math.abs(a[0]) < .13 ? .80 : 1, d = Math.hypot(x - a[0] - bx * t, y - a[1] - by * t, (z - a[2] - bz * t) / flat) - (r0 + (r1 - r0) * t); e += Math.exp(-d * 62); }
  return -Math.log(e) / 62;
}
export function figure(h = .021) {
  const lo: P = [-.32, -.02, -.20], n = [Math.ceil(.64 / h), Math.ceil(1.76 / h), Math.ceil(.60 / h)], [X, Y, Z] = n, f = new Float32Array(X * Y * Z), at = (i: number, j: number, k: number) => (k * Y + j) * X + i;
  for (let k = 0; k < Z; k++) for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) f[at(i, j, k)] = field(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const id = new Int32Array(X * Y * Z).fill(-1), pos: number[] = [], nor: number[] = [], idx: number[] = [];
  for (let k = 0; k < Z - 1; k++) for (let j = 0; j < Y - 1; j++) for (let i = 0; i < X - 1; i++) {
    let sx = 0, sy = 0, sz = 0, m = 0; const v = (a: number, b: number, c: number) => f[at(i + a, j + b, k + c)];
    for (const [a, b] of EDGES) { const p = v(a[0], a[1], a[2]), q = v(b[0], b[1], b[2]); if (p < 0 === q < 0) continue; const t = p / (p - q); sx += a[0] + (b[0] - a[0]) * t; sy += a[1] + (b[1] - a[1]) * t; sz += a[2] + (b[2] - a[2]) * t; m++; }
    if (!m) continue; const x = lo[0] + (i + sx / m) * h, y = lo[1] + (j + sy / m) * h, z = lo[2] + (k + sz / m) * h, e = .006, g = [field(x + e, y, z) - field(x - e, y, z), field(x, y + e, z) - field(x, y - e, z), field(x, y, z + e) - field(x, y, z - e)], l = Math.hypot(g[0], g[1], g[2]) || 1; id[at(i, j, k)] = pos.length / 3; pos.push(x, y, z); nor.push(g[0] / l, g[1] / l, g[2] / l);
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < Z - 1; k++) for (let j = 1; j < Y - 1; j++) for (let i = 1; i < X - 1; i++) { const s = f[at(i, j, k)] < 0;
    if (s !== f[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !s);
    if (s !== f[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !s);
    if (s !== f[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !s); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setIndex(idx); return g;
}
const EDGES: [P, P][] = []; for (let a = 0; a < 3; a++) for (let u = 0; u < 2; u++) for (let v = 0; v < 2; v++) { const p: P = [0, 0, 0]; p[(a + 1) % 3] = u; p[(a + 2) % 3] = v; const q: P = [...p]; q[a] = 1; EDGES.push([p, q]); }
