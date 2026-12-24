import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Kernel } from '../src/core/kernel.ts';
import type { Recipe } from '../src/core/types.ts';
import { DEFAULT, decode, encode } from '../src/store.ts';
import { Nsga2, crowding, dominates, hypervolume, mutate, rng, sbx, sortFronts, spread } from '../src/sections/search-nsga2.ts';
import { DENSITY, FACTOR, VARS, breakEven, footprint, mass, parts, savingRange, toRecipe } from '../src/sections/search-model.ts';
import { specSheet } from '../src/sections/search-spec.ts';

const paint = (mix: Partial<Record<string, number>>, thickness: number, air: number | null = null): Recipe => ({ ...structuredClone(DEFAULT), thickness, air, fillers: DEFAULT.fillers.map(f => ({ ...f, share: mix[f.id] ?? 0 })) });
const evolve = (vars: number, f: (x: number[]) => number[], rounds: number, seed: number, bad?: (x: number[]) => number) => {
  const ga = new Nsga2({ vars, size: 100, seed }); for (let i = 0; i < rounds; i++) { const x = ga.ask(); ga.tell(x.map(f), bad && x.map(bad)); } return ga;
};

test('non-dominated sorting puts each point in the right front', () => {
  const f = [[1, 5], [2, 3], [4, 1], [3, 4], [5, 5], [2, 3]];
  assert.deepEqual(sortFronts(f).map(q => q.sort()), [[0, 1, 2, 5], [3], [4]]);
  assert.ok(dominates([1, 1], [1, 2]) && !dominates([1, 1], [1, 1]) && !dominates([0, 3], [1, 1]));
  // an illegal point loses to every legal one, however good it looks
  assert.deepEqual(sortFronts([[0, 0], [9, 9], [1, 1]], [2, 0, 1]), [[1], [2], [0]]);
});
test('sorting agrees with the definition on random points', () => {
  const r = rng(5), f = Array.from({ length: 80 }, () => [r(), r()]);
  assert.deepEqual(sortFronts(f)[0].sort((a, b) => a - b), f.flatMap((p, i) => f.some(q => dominates(q, p)) ? [] : [i]));
});
test('crowding distance matches a hand calculation and protects the ends', () => {
  const f = [[0, 10], [2, 4], [4, 2], [10, 0]], d = crowding(f, [0, 1, 2, 3]);
  assert.equal(d[0], Infinity); assert.equal(d[3], Infinity);
  assert.ok(Math.abs(d[1] - (4 / 10 + 8 / 10)) < 1e-12 && Math.abs(d[2] - (8 / 10 + 4 / 10)) < 1e-12);
});
test('crossover and mutation stay in bounds; crossover keeps the parents\' mean away from the walls', () => {
  const r = rng(2); let gap = 0;
  for (let i = 0; i < 4000; i++) {
    const a = [r(), 0.45], b = [r(), 0.55], [c, d] = sbx(a, b, 5, r); mutate(c, 10, 0.5, r);
    assert.ok([...c, ...d].every(v => v >= 0 && v <= 1)); const [p, q] = sbx([0.45], [0.55], 20, r); gap = Math.max(gap, Math.abs(p[0] + q[0] - 1));
  }
  assert.ok(gap < 1e-6);
});
test('the opening batch covers every slice of every variable', () => {
  const x = spread(50, 3, rng(1)); for (let v = 0; v < 3; v++) assert.equal(new Set(x.map(p => Math.floor(p[v] * 50))).size, 50);
});
test('hypervolume of a staircase', () => assert.equal(hypervolume([[1, 3], [2, 2], [3, 1], [2.5, 2.5], [9, 9]], [4, 4]), 6));

test('ZDT1: finds the known front', () => {
  const zdt1 = (x: number[]) => { const g = 1 + 9 * x.slice(1).reduce((s, v) => s + v, 0) / (x.length - 1); return [x[0], g * (1 - Math.sqrt(x[0] / g))]; };
  const ga = evolve(10, zdt1, 150, 4), miss = ga.f.map(([a, b]) => b - (1 - Math.sqrt(a)));
  assert.ok(miss.reduce((s, v) => s + v, 0) / miss.length < 0.02, 'distance to the true front');
  // exact area under the reference corner (1.1, 1.1) is 1.1 * 1.1 - 1/3 = 0.8767
  const hv = hypervolume(ga.f, [1.1, 1.1]); assert.ok(hv > 0.855 && hv < 0.877, String(hv));
  const x = ga.f.map(f => f[0]).sort((a, b) => a - b); assert.ok(x[0] < 0.02 && x[99] > 0.97 && Math.max(...x.slice(1).map((v, i) => v - x[i])) < 0.08, 'even spread');
});
test('Schaffer: every survivor lies between the two optima', () => {
  const ga = evolve(1, ([u]) => { const x = -100 + 200 * u; return [x * x, (x - 2) ** 2]; }, 60, 7);
  assert.ok(ga.x.every(([u]) => { const x = -100 + 200 * u; return x > -0.05 && x < 2.05; }));
});
test('constraints are respected', () => {
  const ga = evolve(2, x => [x[0], x[1]], 80, 3, x => Math.max(0, 1 - x[0] - x[1])); // legal side of x + y = 1
  assert.ok(ga.bad.every(b => b === 0) && ga.f.every(f => Math.abs(f[0] + f[1] - 1) < 0.02));
});
test('the same seed repeats the same search', () => {
  const go = (s: number) => evolve(4, x => [x[0], 1 - x[0] + x[1] + x[2] * x[3]], 12, s).x;
  assert.deepEqual(go(9), go(9)); assert.notDeepEqual(go(9), go(10));
});

test('weight and footprint match a hand calculation', () => {
  const r = paint({ rutile: 0.2 }, 200, 0.25), l = 0.2 * 0.75; // litres of solids per m2
  assert.ok(Math.abs(mass(r) - l * (0.2 * 4.23 + 0.8 * 1.18)) < 1e-12);
  assert.ok(Math.abs(footprint(r)! - l * (0.2 * 4.23 * 4.93 + 0.8 * 1.18 * 2.15)) < 1e-12);
  assert.equal(footprint(paint({ barite: 0.6 }, 400)), null, 'no figure, no guess');
});
test('factors and densities are the sourced ones', () => {
  const facts = JSON.parse(readFileSync(new URL('../../data/literature/facts.json', import.meta.url), 'utf8')).facts as { id: string; value: unknown; url: string; note: string }[], get = (id: string) => facts.find(f => f.id === id)!;
  for (const [id, k] of [['co2_eggshell_powder', 'calcite'], ['co2_glass_powder', 'glass'], ['co2_tio2', 'rutile']] as const) { assert.equal(FACTOR[k]!.mid, get(id).value); assert.equal(FACTOR[k]!.url, get(id).url); }
  assert.equal(`${FACTOR.acrylic!.lo}-${FACTOR.acrylic!.hi}`, get('co2_acrylic').value); assert.ok(Math.abs(FACTOR.acrylic!.mid - (1.5 + 2.8) / 2) < 1e-12);
  assert.ok(get('co2_tio2').note.includes(String(FACTOR.rutile!.hi))); assert.equal(get('co2_baso4').value, null); assert.equal(FACTOR.barite, null);
  assert.deepEqual([DENSITY.calcite, DENSITY.glass, DENSITY.rutile, DENSITY.acrylic, DENSITY.barite], [2.71, 2.5, 4.23, 1.18, 4.48]);
});
test('every point of the search space is a legal recipe that survives a share link', () => {
  const r = rng(11);
  for (let i = 0; i < 3000; i++) {
    const cap = 0.3 + 0.45 * r(), q = toRecipe(Array.from({ length: VARS }, () => i < 200 ? Math.round(r()) : r()), cap, DEFAULT), sum = q.fillers.reduce((s, f) => s + f.share, 0);
    assert.ok(sum <= cap + 0.0051 && sum >= 0.18, `${sum} ${cap}`); assert.ok(q.thickness >= 50 && q.thickness <= 600);
    assert.ok(q.fillers.every(f => f.share === 0 || (f.share >= 0.01 && f.d50 >= 0.15 && f.d50 <= 5))); assert.equal(encode(decode(encode(q))!), encode(q));
    assert.ok(q.fillers.every(f => f.share === 0 || ['calcite', 'glass', 'rutile'].includes(f.id)));
  }
});
test('savings and break-even are consistent', () => {
  const egg = paint({ calcite: 0.6 }, 100), white = paint({ rutile: 0.2 }, 200), [a, b] = savingRange(egg, white), mid = 1 - footprint(egg)! / footprint(white)!;
  assert.ok(a <= mid && mid <= b && b < 1);
  const k = breakEven(egg, white)!; assert.ok(Math.abs(footprint(egg, (q, id) => id === 'calcite' ? k : q.mid)! - footprint(white)!) < 1e-9);
});

const buf = (p: string) => { const b = readFileSync(new URL(p, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const kernel = await Kernel.load(buf('../public/data/core.wasm'), buf('../public/data/model.bin'));
test('a short search on the real solver beats ordinary white paint on footprint', () => {
  const noon = Float64Array.from([303.15, 1000, 20, 2, NaN]), cool = (r: Recipe) => kernel.weather(r, noon, 0, 296.15, 4)[1], white = paint({ rutile: 0.2 }, 200), w = cool(white);
  const ga = new Nsga2({ vars: VARS, size: 24, first: 60, seed: 1 });
  for (let i = 0; i < 6; i++) { const r = ga.ask().map(x => toRecipe(x, 0.5, DEFAULT)), p = r.map(cool); ga.tell(r.map((q, j) => [footprint(q)!, -p[j]]), p.map(v => Math.max(0, w - 50 - v))); }
  assert.ok(ga.f.some(f => -f[1] >= w && f[0] < 0.25 * footprint(white)!));
});
test('the spec sheet adds up and says what it is', () => {
  const r = paint({ calcite: 0.6 }, 100), f = kernel.solve(r, 4), t = specSheet({ recipe: r, version: '1.0.0', link: 'x', noonGap: '3.3 °C', film: [f, f, f], scenes: [{ name: 'Summer noon', air: '30 °C', sun: 1000, water: 20, wind: 2, temps: ['29.0 °C', '28.0 °C', '30.0 °C'], gaps: ['-1.0 °C', '-2.0 °C', '+0.0 °C'], power: [10, 20, -3] }] });
  assert.match(t, /simulated design, not a tested product/); assert.match(t, /10 W\/m2 \(-3 to 20\)/); assert.match(t.replace(/\s+/g, ' '), /ran about 3\.3 °C warmer than this model/); assert.match(t, /Durability:/); assert.ok(t.split('\n').every(l => l.length <= 100 || l.includes('https')));
  assert.ok(Math.abs(parts(r).reduce((s, p) => s + p.grams, 0) - mass(r) * 1000) < 1e-9);
  assert.match(specSheet({ recipe: paint({ barite: 0.6 }, 400), version: '1', link: 'x', noonGap: '3.3 °C', film: [f, f, f], scenes: [] }), /We found no footprint figure for at least one ingredient/);
});
