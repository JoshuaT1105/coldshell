import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coolest, ordinary, resample, sunlight, toXYZ, xyzOf, type Table, type V3 } from '../src/sections/colour-solver.ts';
import { Kernel } from '../src/core/kernel.ts';
import { NS } from '../src/core/types.ts';

const file = (p: string) => readFileSync(new URL(p, import.meta.url));
const buf = (p: string) => { const b = file(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const t: Table = JSON.parse(file('../public/data/colour.json').toString());
const n = t.nm.length, flat = (v: number) => new Float64Array(n).fill(v), total = sunlight(t, flat(1));
const close = (a: V3, b: V3, e = 1e-9) => a.every((v, k) => Math.abs(v - b[k]) < e);
/** Small seeded generator, so that a failure can be repeated. */
let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const within = (r: Float64Array, cap: Float64Array) => r.every((v, i) => v >= -1e-9 && v <= cap[i] + 1e-9);

test('the table is AM1.5 sunlight and the daylight white point', () => {
  assert.ok(Math.abs(total - 1000.4) < 0.3, String(total));
  assert.ok(close(xyzOf(t, flat(1)), [0.9505, 1, 1.0888], 5e-4), String(xyzOf(t, flat(1))));
});
test('terracotta: right colour, dual proves the optimum, on-off spectrum', () => {
  const cap = flat(0.95), want = toXYZ('#b85c3c', t), s = coolest(t, cap, want);
  assert.ok(s.exact && within(s.r, cap));
  assert.ok(close(xyzOf(t, s.r), want), String(xyzOf(t, s.r)));
  assert.ok(Math.abs(s.gap) < 1e-6, `gap ${s.gap} W/m2`);
  assert.ok(s.r.filter((v, i) => v > 1e-7 && v < cap[i] - 1e-7).length <= 3);
});
test('beats 200 random spectra of the same colour', () => {
  const cap = flat(0.95), want = toXYZ('#b85c3c', t), best = sunlight(t, coolest(t, cap, want).r);
  // the best answer to a random question is still a spectrum of this colour; mixing two of them gives in-between ones
  const corner = () => { const w = t.sun.map(() => rnd() - 0.5); return coolest({ ...t, sun: w }, cap, want).r; };
  const spread: number[] = [];
  for (let k = 0; k < 200; k++) {
    const a = corner(), b = corner(), f = rnd(), r = a.map((v, i) => v * f + b[i] * (1 - f));
    assert.ok(within(r, cap) && close(xyzOf(t, r), want, 1e-8), 'the rival must be a true metamer');
    const s = sunlight(t, r); spread.push(s); assert.ok(s < best, `${s} vs ${best}`);
  }
  assert.ok(Math.max(...spread) - Math.min(...spread) > 5, 'the rivals should differ from one another');
});
test('matches a brute-force search of the dual', () => {
  const cap = flat(0.9), want = toXYZ('#5e6f3a', t), s = coolest(t, cap, want), p = s.price;
  const dual = (q: V3) => { let v = q[0] * want[0] + q[1] * want[1] + q[2] * want[2]; for (let i = 0; i < n; i++) v += cap[i] * Math.max(0, t.sun[i] - q[0] * t.x[i] - q[1] * t.y[i] - q[2] * t.z[i]); return v; };
  const at = dual(p); for (let k = 0; k < 500; k++) assert.ok(dual(p.map(v => v + (rnd() - 0.5) * 200) as V3) >= at - 1e-7);
});
test('white, black and strong colours', () => {
  const cap = flat(0.95);
  const white = coolest(t, flat(1), toXYZ('#ffffff', t)); assert.ok(white.scale > 1 - 1e-6 && sunlight(t, white.r) > total - 1);
  const dim = coolest(t, cap, toXYZ('#ffffff', t)); assert.ok(!dim.exact && Math.abs(dim.scale - 0.95) < 1e-4, String(dim.scale));
  const black = coolest(t, cap, toXYZ('#000000', t)); assert.ok(black.exact && xyzOf(t, black.r).every(v => Math.abs(v) < 1e-9));
  assert.ok(sunlight(t, black.r) > 0.4 * total && sunlight(t, black.r) < 0.6 * total, 'black can still reflect the invisible half');
  for (const hex of ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#00ffff', '#ff00ff', '#ffb800', '#0b57d0']) {
    const s = coolest(t, cap, toXYZ(hex, t)), want = toXYZ(hex, t).map(v => v * s.scale) as V3;
    assert.ok(within(s.r, cap) && close(xyzOf(t, s.r), s.xyz, 1e-7) && close(s.xyz, want, 1e-3) && Math.abs(s.gap) < 1e-4, `${hex} scale ${s.scale} gap ${s.gap}`);
    if (!s.exact) assert.ok(s.scale > 0.3 && s.scale < 1, hex);
  }
});
test('ordinary paint has the same colour and never beats the ideal, on real film ceilings', async () => {
  const k = await Kernel.load(buf('../public/data/core.wasm'), buf('../public/data/model.bin'));
  const lam = new Float64Array(buf('../public/data/model.bin')).slice(0, NS);
  for (const thickness of [60, 400]) {
    const f = k.solve({ fillers: [{ id: 'calcite', share: .6, d50: .7, sigma: 1.6 }], thickness, air: null, substrate: .2, impurityK: 1e-7, order: .5 });
    const cap = resample(t.nm, lam, f.rNormal.map((v, i) => (v + f.rHemi[i]) / 2), NS);
    assert.ok(Math.abs(1 - sunlight(t, cap) / total - f.solarAbs) < 2e-3, 'both wavelength grids agree on absorbed sunlight');
    for (let i = 0; i < 60; i++) {
      const hex = '#' + [0, 1, 2].map(() => Math.floor(rnd() * 256).toString(16).padStart(2, '0')).join('');
      const s = coolest(t, cap, toXYZ(hex, t)), o = ordinary(t, cap, s.xyz, s.r);
      assert.ok(close(xyzOf(t, s.r), s.xyz, 1e-7) && within(s.r, cap), hex);
      assert.ok(close(xyzOf(t, o.r), s.xyz, 2e-4), `${hex} ${xyzOf(t, o.r)} ${s.xyz}`);
      assert.ok(sunlight(t, o.r) <= sunlight(t, s.r) + 1e-3, hex);
    }
  }
});
