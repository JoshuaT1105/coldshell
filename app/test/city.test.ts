import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DENSITY, dryMass, footprint } from '../src/core/footprint.ts';
import { Kernel } from '../src/core/kernel.ts';
import type { Recipe } from '../src/core/types.ts';
import { agedReflectance, agedScale, balance, between, build, carbon, cellOf, DAYS, decade, decodeCity, FILM_DOWN, hourOfCell, HOURS, isColder, kwhAt, lowDays, lowYear, MONTH_START, monthOf, need, plan, roofDays, roomAtAir, rows, RULES, season, skinOf, skinYear, stdOffset, sunTimes, uDown, uUp, UNDER, underside, WASH, YEARS, type Plan, type Run, type Skin } from '../src/sections/city-model.ts';

const buf = (p: string) => { const b = readFileSync(new URL(p, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const json = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const k = await Kernel.load(buf('../public/data/core.wasm'), buf('../public/data/model.bin'));
const run: Run = (s, r, u, room, step) => k.weather(s, r, u, room + 273.15, step);
const meta = json('../public/data/climate/cities.json'), grid = json('../public/data/city-grid.json');
type C = { id: string; file: string; lat: number; lon: number; utc_offset_h: { jan: number; jul: number }; summary_2025: Record<string, number> };
const city = (id: string) => { const c: C = meta.cities.find((q: C) => q.id === id), s = decodeCity(buf(`../public/data/climate/${c.file}`)), offset = stdOffset(c.utc_offset_h.jan, c.utc_offset_h.jul); return { c, s, offset, p: plan(s, offset) }; };
const mean = (a: ArrayLike<number>) => Array.from(a).reduce((x, y) => x + y, 0) / a.length;
const egg: Recipe = { fillers: [{ id: 'calcite', share: .6, d50: .7, sigma: 1.6 }], thickness: 400, air: null, substrate: .2, impurityK: 1e-7, order: .5 };
const PAINT: Skin = { key: 'egg', surface: egg, sunScale: 1, step: 4 }, DARK: Skin = { key: 'dark', surface: { absorptance: .9, emissivity: .9 }, sunScale: 1, step: 1 };

test('every city file decodes to the averages its index states, and every city has a grid figure', () => {
  assert.equal(meta.cities.length, 45);
  for (const c of meta.cities as C[]) {
    const { s } = city(c.id), m = c.summary_2025;
    assert.ok(Math.abs(mean(s.air) - m.t2m_mean) < .06 && Math.abs(mean(s.sun) - m.sw_mean) < .1 && Math.abs(mean(s.lw) - m.lw_mean) < .1 && Math.abs(mean(s.water) - m.tcwv_mean) < .15 && Math.abs(mean(s.wind) - m.ws10_mean) < .03, c.id);
    assert.ok(grid.cities[c.id].g > 20 && grid.cities[c.id].g < 1000 && grid.cities[c.id].year >= 2024, c.id);
  }
  assert.throws(() => decodeCity(new ArrayBuffer(12)));
});
test('UTC hours map one to one onto local cells, on both sides of Greenwich and for half-hour zones', () => {
  assert.equal(cellOf(7, -7), 0); // Phoenix midnight on 1 January
  assert.equal(cellOf(0, -7), HOURS - 7); // still 31 December there
  assert.equal(cellOf(0, 9), 9);
  assert.equal(stdOffset(11, 10), 10); assert.equal(stdOffset(-6, -5), -6); // Sydney, Chicago
  for (const o of [-8, -3, 0, 5.5, 10]) { assert.equal(new Set(Array.from({ length: HOURS }, (_, h) => cellOf(h, o))).size, HOURS); assert.equal(hourOfCell(cellOf(4321, o), o), 4321); }
  assert.equal(MONTH_START[12], DAYS); assert.equal(monthOf(0), 0); assert.equal(monthOf(58), 1); assert.equal(monthOf(59), 2); assert.equal(monthOf(364), 11);
});
test('measured sunlight falls between the computed sunrise and sunset', () => {
  for (const id of ['phoenix', 'moscow', 'delhi', 'sydney', 'nairobi']) {
    const { c, s, offset } = city(id); let out = 0, total = 0;
    for (let h = 0; h < HOURS; h++) { const cell = cellOf(h, offset), [a, b] = sunTimes(c.lat, c.lon, offset, Math.floor(cell / 24)), t = cell % 24 + offset % 1; total += s.sun[h]; if (t + 1 < a - .1 || t > b + .1) out += s.sun[h]; }
    assert.ok(out / total < .002, `${id} ${out / total}`);
  }
});
test('scaling the sunlight reproduces an aged surface', async () => {
  const { s } = city('phoenix'), a = .1, aged = 1 - agedReflectance(1 - a);
  assert.ok(Math.abs(agedReflectance(.8) - .59) < 1e-9);
  const x = await skinYear(run, s, { key: '', surface: { absorptance: a, emissivity: .95 }, sunScale: agedScale(a), step: 1 }), y = await skinYear(run, s, { key: '', surface: { absorptance: aged, emissivity: .95 }, sunScale: 1, step: 1 });
  assert.ok(x.every((v, i) => Math.abs(v - y[i]) < 1e-3));
});
test('extra wind stands in exactly for a room at outside air temperature', () => {
  const u = 4, one = Float64Array.from([303.15, 900, 20, 2, 420]), a = k.weather(DARK.surface, one, u, 303.15)[0], b = k.weather(DARK.surface, Float64Array.from([303.15, 900, 20, 2 + roomAtAir(u), 420]))[0];
  assert.ok(Math.abs(a - b) < 1e-3, `${a} ${b}`);
});
test('roof build: more insulation passes less heat; heat rises more easily than it sinks', () => {
  const ids = ['metal', 'slab', 'thin', 'thick'] as const;
  ids.forEach((b, i) => { assert.ok(uUp(b) > uDown(b)); if (i) assert.ok(uDown(b) < uDown(ids[i - 1])); });
  assert.ok(Math.abs(uDown('metal') * FILM_DOWN - 1) < 1e-9); assert.equal(build('metal').r, 0);
});
test('a roof saves only cooling or heating that was needed', () => {
  assert.equal(need(1, 24, -24 * RULES.gains - 500), 0); // roof already removes more than the home gains
  assert.equal(need(1, 24, 0), 24 * RULES.gains);
  assert.equal(need(-1, 10, 1e6), 0); assert.ok(need(-1, 0, 0) > need(-1, 10, 0)); assert.equal(need(0, 20, 1000), 0);
});
test('building model limits: same roof, no days, energy balance of one day', () => {
  const kind = new Int8Array(DAYS); kind[0] = 1; kind[1] = -1;
  const p: Plan = { kind, mean: new Float64Array(DAYS).fill(24), cool: new Int32Array(), heat: new Int32Array(), hot: new Int32Array(), hotMonth: 0 }; p.mean[1] = 0;
  const q = new Float64Array(DAYS).fill(100); assert.equal(season(p, q, q).net, 0);
  const ref = q.slice(); ref[0] = 400; ref[1] = 130; const z = season(p, q, ref);
  assert.ok(Math.abs(z.savedYear - 300 * 100 / 1000 / RULES.copCool) < 1e-9 && Math.abs(z.extraYear - 30 * 100 / 1000 / RULES.copHeat) < 1e-9);
  assert.equal(season({ ...p, kind: new Int8Array(DAYS) }, q, ref).net, 0);
  assert.ok(Math.abs(carbon(z, 500).pump - z.net / 2) < 1e-9 && carbon(z, 500).gas < z.savedYear / 2);
});
test('a full year: gains in the heat, a loss in the cold, and less of both with insulation', async () => {
  const net = async (id: string, b: 'slab' | 'thin' | 'thick') => { const { s, p, offset } = city(id); return season(p, await roofDays(run, s, p, PAINT, b, offset), await roofDays(run, s, p, DARK, b, offset)); };
  const sing = await net('singapore', 'thin'), mosc = await net('moscow', 'thin'), phx = await net('phoenix', 'thin'), slab = await net('phoenix', 'slab'), thick = await net('phoenix', 'thick');
  assert.ok(sing.net > 1000 && sing.extraYear === 0 && sing.coolDays === DAYS);
  assert.ok(mosc.net < -300 && mosc.savedYear < 50);
  assert.ok(slab.net > phx.net && phx.net > thick.net && thick.net > 0);
});
test('without air conditioning a metal roof is as hot underneath as on top, and insulation evens out the difference', async () => {
  const { s, p, offset } = city('delhi'), m = [await underside(run, s, p, PAINT, 'metal', offset), await underside(run, s, p, DARK, 'metal', offset)], t = [await underside(run, s, p, PAINT, 'thick', offset), await underside(run, s, p, DARK, 'thick', offset)];
  assert.ok(m[1].peak - m[0].peak > 15 && m[0].mean < mean(m[0].air) && m[1].day[2] < m[1].air[2]);
  assert.ok(t[1].peak - t[0].peak < 2 && t[1].peak > t[0].peak);
});
test('cloudy nights at air temperature are not counted as colder', () => { assert.ok(!isColder(-1e-13) && !isColder(0) && isColder(-.1)); });
test('solver rows carry kelvin, scaled sun and all hours', () => {
  const { s } = city('lima'), r = rows(s, null, .5); assert.equal(r.length, 5 * HOURS); assert.ok(Math.abs(r[5 * 15] - s.air[15] - 273.15) < 1e-9 && Math.abs(r[5 * 15 + 1] - s.sun[15] / 2) < 1e-9);
});
test('paint footprint: mass adds up, air weighs nothing, unknown factors stay unknown', () => {
  const f = footprint({ ...egg, air: .5 }), m = 400 * .5 * 1e-3 * (.6 * DENSITY.calcite + .4 * DENSITY.acrylic);
  assert.ok(Math.abs(f.mass - m) < 1e-9 && f.lo! < f.mid! && f.mid! < f.hi!);
  assert.equal(dryMass(egg).length, 2);
  const b = footprint({ ...egg, fillers: [{ id: 'barite', share: .1, d50: .5, sigma: 1.4 }] }); assert.equal(b.mid, null); assert.deepEqual(b.missing, ['barite']);
});

const WHITE: Recipe = { ...egg, fillers: [{ id: 'rutile', share: .2, d50: .25, sigma: 1.4 }], thickness: 200 };
test('both paints share a solver step, so white paint against itself saves nothing', async () => {
  const { s, p, offset } = city('phoenix');
  for (const step of [1, 4]) {
    const abs = k.solve(WHITE, step).solarAbs, a = skinOf('mine', WHITE, abs, true, step), b = skinOf('white', WHITE, abs, true, step);
    assert.equal(a.step, step); assert.notEqual(a.key, b.key); assert.notEqual(a.key, skinOf('mine', WHITE, abs, false, step).key);
    assert.ok(Math.abs(season(p, await roofDays(run, s, p, a, 'thin', offset), await roofDays(run, s, p, b, 'thin', offset)).net) < 1e-6);
  }
  assert.ok(Math.abs(k.solve(WHITE, 4).solarAbs - k.solve(WHITE, 1).solarAbs) > .002); // why a mixed pair would be unfair
});
test('the low case warms the roof with the sun and never helps the paint in summer', () => {
  const { s, p, offset } = city('phoenix'), d = lowYear(new Float32Array(HOURS), s, 3.3), top = s.sun.indexOf(Math.max(...s.sun)), night = s.sun.indexOf(0);
  assert.ok(Math.abs(d[top] - 3.3 * s.sun[top] / 1000) < 1e-5 && d[night] === 0);
  const q = lowDays(new Float64Array(DAYS), s, p, 'thin', offset, 3.3);
  q.forEach((v, i) => assert.ok(p.kind[i] ? v > 0 : v === 0));
});
test('carbon balance: ahead stays ahead, behind catches up only if something is saved', () => {
  assert.deepEqual(balance(-66, 30), { ahead: true, months: null });
  assert.deepEqual(balance(-60, -30), { ahead: true, months: 24 });
  assert.deepEqual(balance(60, 30), { ahead: false, months: 24 });
  assert.deepEqual(balance(60, -30), { ahead: false, months: null });
  assert.equal(balance(60, 0).months, null);
});
test('ten years of upkeep: a straight line to the aged value, then flat; washing and coats lift it', () => {
  const old = agedReflectance(.96), same = () => .96, none = decade(.96, { mode: 'none', every: 1 }, same);
  const at = (d: typeof none, t: number) => d.pts.filter(p => Math.abs(p[0] - t) < 1e-9).map(p => p[1]);
  assert.ok(Math.abs(at(none, 1.5)[0] - (.96 + old) / 2) < 1e-9 && Math.abs(at(none, 3)[0] - old) < 1e-9 && Math.abs(at(none, YEARS)[0] - old) < 1e-9);
  assert.ok(Math.abs(none.mean - (1.5 * (.96 + old) + 7 * old) / 10) < 1e-9 && none.coats === 0);
  const wash = decade(.96, { mode: 'wash', every: 3 }, same), [before, after] = at(wash, 3);
  assert.ok(Math.abs(after - before - WASH * (.96 - before)) < 1e-9 && wash.coats === 0 && Math.abs(WASH - .411) < .001);
  const c3 = decade(.96, { mode: 'coat', every: 3 }, same), c1 = decade(.96, { mode: 'coat', every: 1 }, same);
  assert.equal(c3.coats, 3); assert.equal(c1.coats, 9); // no coat on the last day
  assert.ok(c1.mean > c3.mean && c3.mean > wash.mean && wash.mean > none.mean);
});
test('energy between fresh and aged is close to a straight line in reflectance', async () => {
  const { s, p, offset } = city('phoenix'), abs = k.solve(egg, 4).solarAbs, fresh = 1 - abs, old = agedReflectance(fresh);
  const ref = await roofDays(run, s, p, DARK, 'thin', offset), net = async (r: number) => season(p, await roofDays(run, s, p, { key: '', surface: egg, sunScale: (1 - r) / abs, step: 4 }, 'thin', offset), ref).net;
  const a = await net(fresh), b = await net(old);
  for (const r of [.25, .5, .75].map(t => old + t * (fresh - old))) { const x = await net(r), y = kwhAt(r, fresh, a, b); assert.ok(Math.abs(x - y) < .01 * x, `${r} ${x} ${y}`); }
  assert.equal(kwhAt(fresh, fresh, a, b), a); assert.ok(Math.abs(kwhAt(old, fresh, a, b) - b) < 1e-9);
});
test('one new coat over a dirty roof: read between eight solved roofs, close to a direct solve', () => {
  const coat = { ...egg, thickness: 80 }, ys = UNDER.map(u => k.solve({ ...coat, substrate: u }, 4).rSolar), f = between(UNDER, ys);
  ys.forEach((y, i) => { assert.ok(Math.abs(f(UNDER[i]) - y) < 1e-9); if (i) assert.ok(y > ys[i - 1]); });
  for (const u of [.65, .75, .85]) assert.ok(Math.abs(f(u) - k.solve({ ...coat, substrate: u }, 4).rSolar) < .005, String(u));
});
