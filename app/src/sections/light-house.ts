/** Static geometry of the tiled roof and the small house, in stage units (1 unit = 100 um, so 1 mm = 10 and 1 m = 10 000). */
export interface Geo { pos: number[]; nor: number[]; dat: number[]; idx: number[] }
const MM = 10, M = 10000, TAU = Math.PI * 2;
export const PITCH = 25, X0 = -5.8 * M, X1 = 2.5 * M, SLOPE = 4.5 * M;
const WAVE = 220 * MM, HIGH = 46 * MM, CLAY = 14 * MM, ROW = 360 * MM;

/** Height of the tile top across the roof, crest at x = 0. */
const wave = (x: number) => -HIGH * (1 - (0.5 + 0.5 * Math.cos(TAU * x / WAVE)) ** 0.8);
/** One mesh from the whole roof down to the first micrometres: points crowd together towards the origin. */
export function roof(): Geo {
  const g: Geo = { pos: [], nor: [], dat: [], idx: [] };
  const xs = new Set<number>(); for (let x = Math.ceil(X0 / WAVE * 10); x <= X1 / WAVE * 10; x++) xs.add(x * WAVE / 10);
  for (const v of [0.25, 0.5, 1, 2, 4, 7, 11, 16, 30, 38, 54, 62]) { xs.add(v * MM); xs.add(-v * MM); }
  const X = [...xs].sort((a, b) => a - b);
  const slope = (x: number) => (wave(x + 1) - wave(x - 1)) / 2;
  const row = (y: (x: number) => number, z: number, n: (x: number) => [number, number, number], flag: number, kind: number) => { const s = g.pos.length / 3; for (const x of X) { g.pos.push(x, y(x), z); g.nor.push(...n(x)); g.dat.push(flag, kind, 0, 0); } return s; };
  const join = (a: number, b: number) => { for (let i = 0; i + 1 < X.length; i++) g.idx.push(a + i, a + i + 1, b + i, a + i + 1, b + i + 1, b + i); };
  const up = (x: number): [number, number, number] => { const s = slope(x), l = Math.hypot(s, 1); return [-s / l, 1 / l, 0]; }, fwd = (): [number, number, number] => [0, 0, 1];
  // painted top, course by course; each course tucks under the next one
  for (let c = 0; c * ROW < SLOPE; c++) {
    const z0 = -c * ROW, zs = c === 0 ? [0, -0.25, -0.5, -1, -2, -4, -8, -16, -32, -64, -128, -360].map(v => v * MM) : [z0, z0 - ROW];
    if (c > 0) join(row(x => wave(x) - CLAY, z0, fwd, 1, 0), row(wave, z0, fwd, 1, 0));
    let last = -1; for (const z of zs) { const f = (z - z0) / ROW, r = row(x => wave(x) + f * CLAY, z, up, 1, 0); if (last >= 0) join(last, r); last = r; }
  }
  join(row(wave, 0, fwd, 0, 1), row(wave, 0, fwd, 1, 1));                 // cut edge of the paint
  join(row(x => wave(x) - CLAY, 0, fwd, 1, 2), row(wave, 0, fwd, 0, 2));   // cut edge of the clay
  join(row(() => -HIGH - 60 * MM, -30 * MM, fwd, 1, 3), row(x => wave(x) - CLAY * 0.9, -30 * MM, fwd, 1, 3)); // dark gap behind the arches
  return g;
}

type RGB = [number, number, number];
/** The house, neighbours and ground; y up, origin at the eave. Colour alpha carries the kind of surface. */
export function house(): { home: Geo; village: Geo } {
  const home: Geo = { pos: [], nor: [], dat: [], idx: [] }, village: Geo = { pos: [], nor: [], dat: [], idx: [] }; let g = home;
  const quad = (p: number[][], c: RGB, k: number) => {
    const s = g.pos.length / 3, [a, b, , d] = p, u = b.map((v, i) => v - a[i]), w = d.map((v, i) => v - a[i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1;
    for (const q of p) { g.pos.push(...q); g.nor.push(n[0] / l, n[1] / l, n[2] / l); g.dat.push(...c, k); }
    g.idx.push(s, s + 1, s + 2, s, s + 2, s + 3);
  };
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: RGB, k = 0.25) => {
    quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], c, k); quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], c, k);
    quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], c, k); quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], c, k); quad([[x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]], c, k);
  };
  const p = PITCH * Math.PI / 180, rise = SLOPE * Math.sin(p), run = SLOPE * Math.cos(p), G = -3.1 * M;
  const wall: RGB = [1, .83, .62], trim: RGB = [1, .95, .87], blue: RGB = [.07, .30, .72], glass: RGB = [.16, .25, .42], clay: RGB = [.80, .37, .21], dark: RGB = [.30, .16, .12];
  quad([[-3e6, G, 1.2e6], [3e6, G, 1.2e6], [3e6, G, -3e6], [-3e6, G, -3e6]], [.93, .74, .53], 0.5);
  const wx0 = X0 + .35 * M, wx1 = X1 - .35 * M, wz1 = -.38 * M, wz0 = -2 * run + .38 * M, yw = -.10 * M;
  box(wx0, wx1, G, yw, wz0, wz1, wall, 1);
  // gable end: wall up to the ridge, and the board that closes the roof edge
  quad([[wx1, yw, wz1], [wx1, yw, wz0], [wx1, rise - .2 * M, -run], [wx1, rise - .2 * M, -run]], wall, 1);
  for (const x of [X1 - 200, X0]) { quad([[x + 200, -1700, 0], [x + 200, rise - 1700, -run], [x + 200, rise - 150, -run], [x + 200, -150, 0]], trim, 0.25); quad([[x + 200, rise - 1700, -run], [x + 200, -1700, -2 * run], [x + 200, -150, -2 * run], [x + 200, rise - 150, -run]], trim, 0.25); }
  quad([[X0, -900, -300], [X0, -900, -.38 * M], [X1, -900, -.38 * M], [X1, -900, -300]], dark, 0.25); // underside of the overhang
  box(X0 + 300, X1 - 300, -1900, -780, -.04 * M, -300, dark);
  box(wx0 - 300, wx1 + 300, G, G + .32 * M, wz0 - 300, wz1 + 300, [.74, .40, .28]);
  const front = (x: number, w: number, y0: number, y1: number, c: RGB, d: number) => box(x - w / 2, x + w / 2, G + y0, G + y1, wz1 - 100, wz1 + d, c);
  front(-.75 * M, 1.22 * M, .1 * M, 2.28 * M, trim, 260); front(-.75 * M, .96 * M, .1 * M, 2.14 * M, blue, 330); front(-.75 * M, .035 * M, .2 * M, 2.1 * M, [.04, .18, .5], 380); front(-.42 * M, .07 * M, 1.02 * M, 1.12 * M, [1, .72, .1], 520);
  for (const x of [-3.9 * M, -2.45 * M, .95 * M]) {
    front(x, 1.0 * M, .86 * M, 2.18 * M, trim, 240); front(x, .8 * M, .97 * M, 2.06 * M, glass, 300); front(x, .05 * M, .97 * M, 2.06 * M, trim, 360); front(x, .8 * M, 1.50 * M, 1.55 * M, trim, 360);
    front(x - .68 * M, .34 * M, .92 * M, 2.12 * M, blue, 340); front(x + .68 * M, .34 * M, .92 * M, 2.12 * M, blue, 340); front(x, 1.1 * M, .78 * M, .87 * M, trim, 700);
  }
  box(wx1 + 10, wx1 + 260, G + 1.0 * M, G + 2.1 * M, -run - .45 * M, -run + .45 * M, trim); box(wx1 + 20, wx1 + 330, G + 1.08 * M, G + 2.02 * M, -run - .37 * M, -run + .37 * M, glass);
  // neighbours keep their bare clay roofs
  const other = (x: number, z: number, w: number, d: number, h: number, c: RGB) => {
    const y = G + h, r = d * .22; box(x, x + w, G, y, z - d, z, c, 0.25); const o = 2600;
    quad([[x - o, y - 900, z + o], [x + w + o, y - 900, z + o], [x + w + o, y + r, z - d / 2], [x - o, y + r, z - d / 2]], clay, 0.75);
    quad([[x + w + o, y - 900, z - d - o], [x - o, y - 900, z - d - o], [x - o, y + r, z - d / 2], [x + w + o, y + r, z - d / 2]], clay, 0.75);
    for (const q of [x, x + w]) { const t = [[q, y, z], [q, y, z - d], [q, y + r, z - d / 2], [q, y + r, z - d / 2]]; quad(q === x ? [t[1], t[0], t[2], t[3]] : t, c, 0.25); }
    for (let i = .18; i < .95; i += .3) box(x + w * i, x + w * i + 9000, G + 9000, G + 21000, z, z + 300, blue);
  };
  g = village; for (const [x, z, w, h, c] of [[-48, -92, 11, 3.0, [.93, .76, .62]], [-35, -104, 12, 3.4, [.96, .88, .72]], [-22, -90, 10, 3.0, [.95, .80, .66]], [-9, -100, 12, 3.3, [.95, .88, .78]], [6, -94, 11, 3.0, [.90, .74, .66]]] as [number, number, number, number, RGB][]) other(x * M, z * M, w * M, 9 * M, h * M, c); g = home;
  // cypress trees: slim cones
  const tree = (x: number, z: number, h: number, w: number) => { const c: RGB = [.16, .36, .24]; box(x - 700, x + 700, G, G + 6000, z - 700, z + 700, dark); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU, b = (i + 1) / 10 * TAU, P = (t: number, r: number, y: number) => [x + Math.cos(t) * r, y, z - Math.sin(t) * r]; quad([P(a, w * .55, G + 5000), P(b, w * .55, G + 5000), P(b, w, G + h * .3), P(a, w, G + h * .3)], c, 0.25); quad([P(a, w, G + h * .3), P(b, w, G + h * .3), P(b, 60, G + h), P(a, 60, G + h)], c, 0.25); } };
  tree(4.9 * M, -8.5 * M, 5.4 * M, .72 * M); tree(6.3 * M, -10 * M, 4.6 * M, .62 * M); tree(-9.4 * M, -14 * M, 3.9 * M, .6 * M); tree(-11 * M, -15 * M, 3.4 * M, .55 * M);
  // garden: a path to the door, a low wall and clipped bushes
  quad([[-1.45 * M, G + 40, 6 * M], [-.05 * M, G + 40, 6 * M], [-.05 * M, G + 40, wz1], [-1.45 * M, G + 40, wz1]], [.98, .88, .74], 0.25);
  box(-60 * M, wx0, G, G + .75 * M, -5.2 * M, -4.9 * M, [1, .90, .76]); box(-60 * M, wx0, G + .75 * M, G + .85 * M, -5.28 * M, -4.82 * M, clay);
  const bush = (x: number, z: number, r: number) => { const N = 9; for (let i = 0; i < N; i++) for (let j = 0; j < 4; j++) { const P = (a: number, b: number) => { const t = a / N * TAU, f = b / 4 * Math.PI / 2; return [x + Math.cos(t) * Math.cos(f) * r, G + Math.sin(f) * r * 1.15 + .1 * M, z - Math.sin(t) * Math.cos(f) * r]; }; quad([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], (j + i) % 2 ? [.25, .47, .27] : [.29, .52, .30], 0.25); } };
  for (const [x, r] of [[-7.4, .55], [-8.9, .7], [-10.8, .5], [-13.6, .75], [-15.4, .55], [-19, .8]]) bush(x * M, -4.2 * M, r * M);
  return { home, village };
}
