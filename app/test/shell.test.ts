import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Kernel } from '../src/core/kernel.ts';
import type { FillerId, Recipe } from '../src/core/types.ts';
import { DEFAULT, NOON_GAP, SCENES } from '../src/store.ts';
import { about, between, bill, COATS, COAT_UM, coatsNeeded, DARKNESS, eggs, fitWall, LIME_CO2, LIME_USD, matchShade, PERSON, plan, roofsPerYear, SHELL_G, shellKg, TIO2_USD, TRAY, WASTE_KG } from '../src/sections/shell-model.ts';

const file = (p: string) => readFileSync(new URL(p, import.meta.url));
const buf = (p: string) => { const b = file(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const k = await Kernel.load(buf('../public/data/core.wasm'), buf('../public/data/model.bin'));
const one = (id: FillerId, share: number, d50: number, sigma: number, thickness: number): Recipe => ({ ...DEFAULT, fillers: [{ id, share, d50, sigma }], thickness });
const WHITE = one('rutile', .2, .25, 1.4, 200), w = SCENES[0].w, noon = Float64Array.from([w.airC + 273.15, w.sun, w.waterMm, w.wind, NaN]);
const roof = (r: Recipe) => k.weather(r, noon)[0] - 273.15 - w.airC;
const near = (a: number, b: number, tol: number, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} is not within ${tol} of ${b}`);

test('constants match the literature file', () => {
  const found = new Map<string, any>(), walk = (o: any) => { if (o && typeof o === 'object') { if (o.id) found.set(o.id, o); Object.values(o).forEach(walk); } };
  walk(JSON.parse(file('../../data/literature/facts.json').toString()));
  assert.equal(found.get('eggshell_waste_industrial').value * 1e9, WASTE_KG);
  assert.equal(found.get('price_tio2').value / 1000, TIO2_USD);
  assert.equal(found.get('price_caco3').value, LIME_USD.map(v => v * 1000).join('-'));
  assert.equal(found.get('co2_gcc_ultrafine').value, LIME_CO2);
  near(SHELL_G, 60 * found.get('eggshell_mass_share').value / 100, 1e-9);
});
test('eggs, roofs and the bill for the starting recipe', () => {
  // by hand: 400 um x (1 - 0.4362 air) x 0.6 x 2.71 g/cm3 = 0.3667 kg/m2
  near(shellKg(DEFAULT), 36.67, .01); near(eggs(DEFAULT), 6112, 1); near(roofsPerYear(DEFAULT) / 1e6, 62.7, .1);
  const b = bill(DEFAULT, WHITE);
  near(b.tio2.kg, 12.36, .01); near(b.tio2.usd, 39.6, .1); near(b.lime.usd[0], 7.33, .01); near(b.lime.usd[1], 12.83, .01);
  assert.ok(b.shell.co2 > b.lime.co2, 'shell is not sold as lower carbon than limestone'); assert.ok(b.coat.ours < b.coat.white);
  assert.equal(eggs(WHITE), 0); assert.equal(about(6112), '6,100'); assert.equal(about(0), '0');
  assert.ok(Number.isNaN(bill(one('barite', .6, .5, 1.4, 400), WHITE).coat.ours), 'no invented carbon figure');
});
test('coats: thicker is colder, and the noon gap costs a coat', () => {
  const d = COATS.map(n => roof({ ...DEFAULT, thickness: n * COAT_UM })), white = COATS.map(n => roof({ ...WHITE, thickness: n * COAT_UM }));
  assert.ok(d.every((v, i) => !i || v < d[i - 1])); assert.deepEqual(coatsNeeded(d, NOON_GAP), { model: 2, safe: 3 }); assert.equal(coatsNeeded(white, NOON_GAP).safe, 0);
  for (const um of [90, 110, 190, 400, 700]) near(between(d, um), roof({ ...DEFAULT, thickness: um }), um < 150 ? .35 : .1, `${um} um`);
  for (const n of [1, 5, 10]) near(between(d, n * COAT_UM), d[n - 1], 1e-9);
});
test('darkened shell lands on the measured reflectance', () => {
  const at = (logK: number, r = DEFAULT) => { const q = { ...r, impurityK: 10 ** logK }; return { logK, r: k.solve(q).rSolar, d: roof(q) }; }, sweep = DARKNESS.map(v => at(v));
  // roof against air found by halving the residue range until the solver itself gives each reflectance
  for (const [r, d] of [[.96, -4.92], [.91, -1.22], [.77, 8.88]]) { const m = matchShade(sweep, r)!; near(k.solve({ ...DEFAULT, impurityK: 10 ** m.logK }).rSolar, r, .012, 'reflectance'); near(m.d, d, .1, 'temperature'); }
  assert.equal(matchShade(DARKNESS.map(v => at(v, { ...DEFAULT, thickness: 75 })), .96), null);
});
test('the wall holds every egg and stays inside its frame', () => {
  for (const [W, H] of [[1092, 414], [390, 400], [320, 400]]) for (const n of [0, 1, 30, 306, 6112, 22000]) {
    const f = fitWall(n, 6112, W, H);
    assert.ok(f.rows * f.cols * TRAY.n >= n); assert.ok((f.cols * TRAY.w + PERSON.room) * f.scale <= W + 1 && f.rows * TRAY.h * f.scale <= H + 1 && PERSON.h * f.scale <= H, `${W}x${H} ${n}`);
  }
});
test('axis limits take in the data and zero', () => {
  for (const [lo, hi] of [[-5.9, 6], [2, 31], [-9, -4], [-.4, .3]]) { const p = plan(lo, hi); assert.ok(p.lo <= Math.min(lo, 0) && p.hi >= Math.max(hi, 0) && (p.hi - p.lo) / p.step <= 8); }
});
