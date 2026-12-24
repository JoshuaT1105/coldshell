import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Kernel } from '../src/core/kernel.ts';
import { NS, NT, type Recipe } from '../src/core/types.ts';
import { balance, openness, readSky, soaked } from '../src/sections/spectrum-physics.ts';

const file = (p: string) => readFileSync(new URL(p, import.meta.url));
const buf = (p: string) => { const b = file(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const k = await Kernel.load(buf('../public/data/core.wasm'), buf('../public/data/model.bin'));
const model = new Float64Array(buf('../public/data/model.bin')), layout = JSON.parse(file('../public/data/model.json').toString()).layout;
const lam = [...model.slice(...span('solar_um')), ...model.slice(...span('thermal_um'))], sky = readSky(model, layout);
function span(n: string): [number, number] { return [layout[n][0], layout[n][0] + layout[n][1]]; }

test('energy in equals energy out at the surface temperature', () => {
  const mix: Recipe[] = [['calcite', .6, .7, 400], ['rutile', .2, .25, 200], ['iron', .1, .3, 60], ['glass', .5, 1.2, 150]].map(([id, share, d50, thickness]) => ({ fillers: [{ id, share, d50, sigma: 1.5 }], thickness, air: null, substrate: .2, impurityK: 1e-7, order: .5 }) as Recipe);
  for (const r of mix) for (const w of [{ airC: 30, sun: 1000, waterMm: 20, wind: 2 }, { airC: 40, sun: 1000, waterMm: 12, wind: 3 }, { airC: 32, sun: 900, waterMm: 50, wind: 2 }, { airC: 22, sun: 0, waterMm: 20, wind: 1 }]) {
    const f = k.solve(r), o = k.weather(r, Float64Array.from([w.airC + 273.15, w.sun, w.waterMm, w.wind, NaN]));
    const b = balance(f, sky, lam, w, { surfaceC: o[0] - 273.15, power: o[1] });
    assert.ok(Math.abs(b.left) < 0.05, `${r.fillers[0].id} ${w.airC}: ${JSON.stringify(b)}`);
    assert.ok(b.sky > 200 && b.sky < 500 && b.own > b.sky, JSON.stringify(b));
  }
});
test('the clear sky opens at 8-13 um and closes with humidity', () => {
  const mean = (mm: number, lo: number, hi: number) => { const o = openness(sky, mm); let s = 0, n = 0; for (let i = 0; i < NT; i++) if (lam[NS + i] >= lo && lam[NS + i] <= hi) { s += o[i]; n++; } return s / n; };
  assert.ok(mean(20, 8, 13) > 0.6 && mean(20, 5.5, 7) < 0.05 && mean(20, 16, 25) < 0.15);
  assert.ok(mean(50, 8, 13) < mean(20, 8, 13));
});
test('sunlight soaked up by kind adds up to what the heat balance uses', () => {
  const sun = model.slice(...span('solar_w')), mk = (id: string, share: number, d50: number, sigma: number, thickness: number) => k.solve({ fillers: [{ id, share, d50, sigma }], thickness, air: null, substrate: .2, impurityK: 1e-7, order: .5 } as Recipe);
  const egg = mk('calcite', .6, .7, 1.6, 400), white = mk('rutile', .2, .25, 1.4, 200), all = (b: Record<string, number>) => Object.values(b).reduce((a, v) => a + v, 0);
  for (const f of [egg, white]) assert.ok(Math.abs(all(soaked(lam, sun, f)) / 1000 - f.solarAbs) < 1e-6, `${all(soaked(lam, sun, f))} ${f.solarAbs}`);
  assert.ok(soaked(lam, sun, white)['ultraviolet and violet light'] > 5 * soaked(lam, sun, egg)['ultraviolet and violet light']);
});
