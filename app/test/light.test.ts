import test from 'node:test';
import assert from 'node:assert/strict';
import { hundred, settle } from '../src/sections/light-photons.ts';
import type { Film } from '../src/core/types.ts';

test('the light profile rises to one peak and falls after it, whatever the noise', () => {
  const d = Float32Array.from({ length: 32 }, (_, i) => 1 + .3 * Math.sin(i * 2.4) + (i === 9 ? 1 : 0)); settle(d);
  const top = d.indexOf(Math.max(...d));
  for (let i = 1; i < 32; i++) assert.ok(i <= top ? d[i] >= d[i - 1] - 1e-6 : d[i] <= d[i - 1] + 1e-6, `bin ${i}`);
});
test('the ray counts always add up to 100', () => {
  for (const [rSolar, toRoof] of [[.967, .019], [.127, .853], [.005, .995], [1, 0], [.743, .235], [.913, .083], [.9649, .0151]]) {
    const n = hundred({ rSolar, toRoof } as Film); assert.equal(n.leave + n.absorbed + n.roof, 100); assert.equal(n.leave, Math.round(100 * rSolar)); assert.ok(n.leave >= 0 && n.absorbed >= 0);
  }
});
