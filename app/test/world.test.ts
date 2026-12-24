import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Kernel } from '../src/core/kernel.ts';
import { DEFAULT, NOON_GAP } from '../src/store.ts';
import { Filler, atHour, decode, distanceKm, hotRows, share, shareAllDay, subsolar, utcOf, vec } from '../src/sections/world-data.ts';

const dir = new URL('../public/data/climate/', import.meta.url), bin = readFileSync(new URL('land_clim.bin', dir));
const clim = decode(JSON.parse(readFileSync(new URL('land_clim.json', dir), 'utf8')), bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length) as ArrayBuffer);
const nearest = (lat: number, lon: number) => { let b = 0; for (let c = 0; c < clim.n; c++) if (distanceKm(lat, lon, clim.lat[c], clim.lon[c]) < distanceKm(lat, lon, clim.lat[b], clim.lon[b])) b = c; return b; };

test('longitudes run east: measured sunlight peaks at solar noon in every cell', () => {
  for (let c = 0; c < clim.n; c++) {
    if (Math.abs(clim.lat[c]) > 50) continue;
    let x = 0, y = 0; for (let b = 0; b < 8; b++) { const a = 2 * Math.PI * (3 * b + 1.5) / 24, v = clim.sun[(c * 12 + 2) * 8 + b]; x += v * Math.cos(a); y += v * Math.sin(a); }
    const d = ((Math.atan2(y, x) * 12 / Math.PI - utcOf(12, clim.lon[c]) + 36) % 24 + 24) % 24 - 12; assert.ok(Math.abs(d) < 0.6, `${clim.lat[c]} ${clim.lon[c]} off by ${d} h`);
  }
});
test('day line follows the sun', () => {
  assert.ok(Math.abs(subsolar(5, 12).lat - 23.3) < 0.2); assert.ok(Math.abs(subsolar(11, 12).lat + 23.2) < 0.2);
  assert.ok(Math.abs(subsolar(3, 18).lon + 90) < 1); assert.ok(Math.abs(subsolar(10, 12).lon + 3.8) < 0.3); // equation of time, mid-November
  assert.deepEqual(vec(0, 90).map(q => Math.round(q)), [1, 0, 0]);
  let wrong = 0;
  for (let c = 0; c < clim.n; c++) for (let m = 0; m < 12; m++) for (let b = 0; b < 8; b++) {
    const p = vec(clim.lat[c], clim.lon[c]), up = Math.max(...[0, 1, 2, 3].map(q => { const s = subsolar(m, 3 * b + q), v = vec(s.lat, s.lon); return p[0] * v[0] + p[1] * v[1] + p[2] * v[2]; }));
    const w = clim.sun[(c * 12 + m) * 8 + b]; if ((up > 0.15 && w <= 0) || (up < -0.15 && w > 1)) wrong++;
  }
  assert.equal(wrong, 0);
});
test('places have their own climate', () => {
  const riyadh = nearest(24.7, 46.7), rows = hotRows(clim);
  assert.ok(rows[riyadh * 5] - 273.15 > 38 && rows[riyadh * 5 + 1] > 800); assert.ok(clim.hotMonth[nearest(-33.9, 151.2)] <= 1);
  assert.ok(rows[nearest(1.35, 103.8) * 5 + 2] > 45); assert.equal(Math.round(share(clim, () => true)), 1);
});
test('interpolation keeps the data and fills only near the coast', async () => {
  for (let b = 0; b < 8; b++) assert.ok(Math.abs(atHour(clim.t, 8 * 500, 3 * b + 1.5) - clim.t[8 * 500 + b]) < 1e-9);
  const f = await Filler.make(clim), g = new Float32Array(72 * 144); f.spread(clim.lat, g);
  clim.at.forEach((c, k) => { if (c >= 0) assert.equal(g[k], clim.lat[c]); else if (f.valid[k]) assert.ok(Math.abs(g[k] - (-88.75 + 2.5 * Math.floor(k / 144))) < 9); });
  assert.equal(f.valid[5 * 144], 0); // Antarctica stays "no data"
});
test('the default eggshell paint: share of land as modelled and in the low case', async () => {
  const buf = (p: string) => { const b = readFileSync(new URL(p, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
  const k = await Kernel.load(buf('../public/data/core.wasm'), buf('../public/data/model.bin')), rows = hotRows(clim), o = k.weather(DEFAULT, rows);
  const cold = (gap: number) => share(clim, c => o[2 * c] - rows[5 * c] + gap < 0);
  assert.ok(cold(0) > 0.995 && cold(0) < 1, String(cold(0))); assert.ok(Math.abs(cold(NOON_GAP) - 0.285) < 0.02, String(cold(NOON_GAP)));
});
test('the low case warms the middle of the day only', () => {
  const noonOnly = new Float32Array(clim.n * 8).fill(-2), night = new Float32Array(clim.n * 8).fill(-9);
  for (let c = 0; c < clim.n; c++) for (let b = 0; b < 8; b++) if (clim.lon[c] > -20 && clim.lon[c] < 20 && (b < 2 || b > 5)) night[c * 8 + b] = -1;
  assert.ok(Math.abs(shareAllDay(clim, noonOnly) - 1) < 1e-9); assert.equal(shareAllDay(clim, noonOnly, 3), 0); assert.ok(Math.abs(shareAllDay(clim, night, 3) - 1) < 1e-9);
});
