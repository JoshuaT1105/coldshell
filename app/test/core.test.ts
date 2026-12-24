import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Kernel } from '../src/core/kernel.ts';
import type { Recipe } from '../src/core/types.ts';

const buf = (p: string) => { const b = readFileSync(new URL(p, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const k = await Kernel.load(buf('../public/data/core.wasm'), buf('../public/data/model.bin'));
const egg = (o: Partial<Recipe> = {}): Recipe => ({ fillers: [{ id: 'calcite', share: 0.6, d50: 0.7, sigma: 1.6 }], thickness: 400, air: null, substrate: 0.2, impurityK: 1e-7, order: 0.5, ...o });
const row = (c: number, sun: number, w: number, v: number, lw = NaN) => Float64Array.from([c + 273.15, sun, w, v, lw]);

test('the WebAssembly build reproduces the published 200 um BaSO4 paint', () => {
  const f = k.solve({ fillers: [{ id: 'barite', share: 0.6, d50: 0.513, sigma: 1.375 }], thickness: 200, air: 0.438, substrate: 0.1, impurityK: 0, order: 0.5 });
  assert.ok(Math.abs(f.rSolar - 0.958) < 0.015, String(f.rSolar));
});
test('thicker paint reflects more; dirtier shell reflects less', () => {
  const r = (o: Partial<Recipe>) => k.solve(egg(o), 4).rSolar;
  assert.ok(r({ thickness: 100 }) < r({ thickness: 200 }) && r({ thickness: 200 }) < r({ thickness: 400 }));
  assert.ok(r({ impurityK: 1e-5 }) < r({ impurityK: 1e-7 }));
});
test('photon tracer and the deterministic solver agree', () => {
  const f = k.solve(egg()), p = k.photons(egg(), 30, 40000, 3, 10);
  assert.ok(Math.abs(p.reflected - f.rNormal[30]) < 0.008, `${p.reflected} ${f.rNormal[30]}`);
  assert.ok(Math.abs(p.reflected + p.absorbed + p.toRoof - 1) < 1e-9);
});
test('humid air weakens the cooling, sunlight warms the surface', () => {
  const t = (...a: Parameters<typeof row>) => k.weather(egg(), row(...a))[0];
  assert.ok(t(30, 0, 10, 2) < t(30, 0, 50, 2));
  assert.ok(t(30, 0, 10, 2) < t(30, 1000, 10, 2));
});
if (process.env.PRINT) for (const [n, r] of Object.entries({ egg: egg(), egg300: egg({ thickness: 300 }), eggfine: egg({ fillers: [{ id: 'calcite', share: .6, d50: .5, sigma: 1.6 }] }), eggcoarse: egg({ fillers: [{ id: 'calcite', share: .6, d50: 2, sigma: 1.6 }] }), dirty: egg({ impurityK: 1e-5 }), tio2: egg({ fillers: [{ id: 'rutile', share: .2, d50: .25, sigma: 1.4 }], thickness: 200 }), glass: egg({ fillers: [{ id: 'glass', share: .6, d50: .7, sigma: 1.6 }] }) })) {
  const t0 = performance.now(), f = k.solve(r), dt = performance.now() - t0; const t1 = performance.now(); k.solve(r, 4); const dc = performance.now() - t1;
  console.log(n, 'R', f.rSolar.toFixed(3), 'abs', f.solarAbs.toFixed(3), 'eps', f.window.toFixed(3), 'ms', dt.toFixed(0), dc.toFixed(0), [[30, 1000, 20, 2], [38, 1000, 15, 3], [30, 900, 50, 2], [25, 0, 15, 1]].map(w => { const o = k.weather(r, row(...w as [number, number, number, number])); return `${(o[0] - 273.15 - w[0]).toFixed(1)}C/${o[1].toFixed(0)}W`; }).join('  '));
}
