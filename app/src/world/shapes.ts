/** Geometry built by hand: roof tiles, planks and eggs. Metres. */
import { BoxGeometry, BufferAttribute, BufferGeometry, InstancedBufferAttribute, InstancedMesh, LatheGeometry, Material, Matrix4, Vector2 } from 'three';

type Point = { p: [number, number, number]; n: [number, number, number] };
/** Grid of points joined into triangles. */
function grid(rows: Point[][], out: { pos: number[]; nor: number[]; idx: number[] }, flip = false) {
  const base = out.pos.length / 3, w = rows[0].length; for (const r of rows) for (const q of r) { out.pos.push(...q.p); out.nor.push(...q.n); }
  for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < w; i++) { const a = base + j * w + i, b = a + 1, c = a + w, d = c + 1; if (flip) out.idx.push(a, c, b, b, c, d); else out.idx.push(a, b, c, b, d, c); }
}
const pack = (o: { pos: number[]; nor: number[]; idx: number[] }) => { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(o.pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(o.nor), 3)); g.setIndex(o.idx); return g; };
export const TILE = { len: .43, show: .345, r0: .098, r1: .082, thick: .013, pitch: 24 * Math.PI / 180, step: .212 };
/** One barrel tile along z, its lower and wider end at +z, arched up. `skin` gives only the outside, for the coat of paint. */
export function barrel(seg: number, r0 = TILE.r0, r1 = TILE.r1, len = TILE.len, thick = TILE.thick, skin = false, arc = Math.PI * .96) {
  const o = { pos: [] as number[], nor: [] as number[], idx: [] as number[] }, bev = thick * .42;
  const ring = (z: number, r: number, nz: number, inward = false): Point[] => Array.from({ length: seg + 1 }, (_, i) => { const a = -arc / 2 + arc * i / seg, s = Math.sin(a), c = Math.cos(a), k = Math.sqrt(1 - nz * nz) * (inward ? -1 : 1); return { p: [s * r, c * r * .92, z], n: [s * k, c * k, nz] }; });
  const at = (z: number) => r1 + (r0 - r1) * (z / len + .5), z0 = len / 2, z1 = -len / 2;
  const zs = skin ? [z0 - bev, .06, -.06, z1] : [z0 - bev, 0, z1];
  grid([ring(z0, r0 - thick * .55, 1), ring(z0, r0 - bev, .92), ring(z0 - bev * .3, r0 - bev * .3, .66), ...zs.map((z, i) => ring(z, at(z), i ? .04 : .16))], o, false);
  if (!skin) { grid([ring(z0, r0 - thick * .55, 1), ring(z0, r0 - thick, .8), ring(z0 - bev, at(z0) - thick, .1, true), ring(z1, r1 - thick, 0, true)], o, true);
    for (const side of [0, 1]) { const a = (side ? 1 : -1) * arc / 2, s = Math.sin(a), c = Math.cos(a), n: [number, number, number] = [side ? c : -c, side ? -s : s, 0]; grid([[z0, z1].map(z => ({ p: [s * at(z), c * at(z) * .92, z], n })), [z0, z1].map(z => ({ p: [s * (at(z) - thick), c * (at(z) - thick) * .92, z], n }))] as Point[][], o, side === 1); } }
  return pack(o);
}
/** Outline of a hen's egg, 1 tall, blunt end down: radius against height. */
export function eggOutline(n: number) {
  return Array.from({ length: n + 1 }, (_, i) => { const t = i / n * Math.PI, y = -Math.cos(t) * .5, x = Math.sin(t) * .386 * (1 - .22 * y - .10 * y * y); return new Vector2(Math.max(0, x), y); });
}
export function egg(up: number, around: number, arc = Math.PI * 2, from = 0) { const g = new LatheGeometry(eggOutline(up), around, from, arc); g.deleteAttribute('uv'); return g; }
/** Instances with four random or meaningful numbers each. */
export function crowd(g: BufferGeometry, m: Material, list: { m: Matrix4; seed: [number, number, number, number] }[]) {
  const geo = g.clone(), mesh = new InstancedMesh(geo, m, list.length), s = new Float32Array(4 * list.length);
  list.forEach((q, i) => { mesh.setMatrixAt(i, q.m); s.set(q.seed, 4 * i); }); geo.setAttribute('aSeed', new InstancedBufferAttribute(s, 4)); mesh.frustumCulled = false; return mesh;
}
/** A gabled roof, 1 by 1 at its foot and 1 high, ridge along x. */
export function gable() {
  const v = [[-.5, 0, .5], [.5, 0, .5], [.5, 1, 0], [-.5, 1, 0], [.5, 0, -.5], [-.5, 0, -.5]], f = [[0, 1, 2], [0, 2, 3], [4, 5, 3], [4, 3, 2], [1, 4, 2], [5, 0, 3]], pos: number[] = []; for (const t of f) for (const i of t) pos.push(...v[i]);
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.computeVertexNormals(); return g;
}
/** A box with soft edges, centred. */
export function rounded(w: number, h: number, d: number, seg: number, r: number) {
  const n = 2 * seg + 1, g = new BoxGeometry(1, 1, 1, n, n, n), p = g.getAttribute('position'), q = g.getAttribute('normal'), half = [w / 2 - r, h / 2 - r, d / 2 - r];
  for (let i = 0; i < p.count; i++) { const v = [p.getX(i), p.getY(i), p.getZ(i)], at = v.map((x, k) => Math.sign(x) * half[k]), a = v.map(x => { const j = (Math.abs(x) - .5 / n) / (.5 - .5 / n); return Math.sign(x) * Math.tan(Math.max(0, j) * Math.PI / 4); }), l = Math.hypot(...a) || 1; q.setXYZ(i, a[0] / l, a[1] / l, a[2] / l); p.setXYZ(i, at[0] + a[0] / l * r, at[1] + a[1] / l * r, at[2] + a[2] / l * r); }
  g.deleteAttribute('uv'); return g;
}
/** A hen's egg: cream to brown, mottled, speckled, finely pitted. Seed: x pattern, y colour. */
export const EGGSHELL = /* glsl */`vec3 q=vO; float mot=fbm3(q*6.+vSeed.x*37.), pit=vn3(q*120.), n1=vn3(q*21.+vSeed.x*53.), n2=vn3(q*52.+vSeed.y*41.); vec3 cream=vec3(.87,.76,.62), buff=vec3(.80,.60,.42), brown=vec3(.62,.37,.22); float tone=vSeed.y; vec3 base=tone<.6?mix(cream,buff,tone/.6):mix(buff,brown,(tone-.6)/.4);
  s.albedo=base*(.90+.18*mot); float sp=smoothstep(.79,.86,n1)*.45+smoothstep(.83,.90,n2)*.55; s.albedo=mix(s.albedo,base*vec3(.46,.34,.27),clamp(sp,0.,1.)*.75); s.albedo=mix(s.albedo,vec3(.90,.84,.75)*(.93+.07*mot),uBare); s.wrap=.35; s.gloss=.20*(1.-uBare);
  float near=smoothstep(.9,.1,distance(vP,uEye)); if(near>0.) s.n=bump(s.n,vP,(pit*.00007+mot*.0002)*near,1.);`;
