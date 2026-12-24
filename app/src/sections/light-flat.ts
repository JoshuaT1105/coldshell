/** Two-dimensional view of the coat, for browsers without WebGL2. Same data, same scale, drawn once per change. */
import { BAND_RGB, FLUX_BINS, type Heat, type LightData, type Ray } from './light-photons.ts';

const frac = (v: number) => v - Math.floor(v);
export function flatFrame(t: number) { return 1320 * Math.sqrt(t / 400); }
export function drawFlat(cv: HTMLCanvasElement, L: LightData, heat: Heat, top: number, mask: number[], tint: number[], clear: number) {
  const b = cv.getBoundingClientRect(), k = Math.min(2, devicePixelRatio || 1), W = b.width, H = b.height, g = cv.getContext('2d')!;
  cv.width = Math.round(W * k); cv.height = Math.round(H * k); g.setTransform(k, 0, 0, k, 0, 0);
  const s = H / flatFrame(L.thickness), y0 = (top + .07) * H, yb = y0 + L.thickness * s, night = heat.sun <= 0;
  const mix = (a: number[], c: number[], t: number) => a.map((v, i) => v + (c[i] - v) * t), rgb = (c: number[], a = 1) => `rgb(${c.map((v, i) => Math.round(255 * Math.min(1, v) * (night ? [.63, .655, .74][i] : 1) * (tint[i] ?? 1))).join(' ')} / ${a})`;
  const face = g.createLinearGradient(0, y0, 0, yb);
  for (let i = 0; i < FLUX_BINS; i++) { const v = 1 - Math.exp(-1.05 * L.depth[i]); face.addColorStop((i + .5) / FLUX_BINS, rgb(mix([.80, .782, .765], [1, .985, .955], night ? .62 : v))); }
  const tile = night ? '#4d1f12' : '#c25a33';
  g.fillStyle = tile; g.fillRect(0, y0, W, H - y0); // a clear coat lets the tile show through
  g.globalAlpha = 1 - clear * .62; g.fillStyle = face; g.fillRect(0, y0, W, yb - y0); g.globalAlpha = 1;
  for (let i = 0; i < 2600; i++) { const x = frac(i * .61803) * W, y = y0 + frac(i * .75488 + frac(i * .137) * .1) * (H - y0), clay = y > yb; g.fillStyle = clay ? (i % 3 ? 'rgb(90 30 14 / .28)' : 'rgb(255 205 165 / .3)') : i % 2 ? 'rgb(255 255 255 / .22)' : 'rgb(70 60 60 / .12)'; const r = .6 + 1.7 * frac(i * .377); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  g.fillStyle = night ? '#c3cade' : '#fff'; g.fillRect(0, y0 - 5, W, 6);
  const line = (n: number, dir: number, color: string, dash: number[]) => { g.strokeStyle = color; g.lineWidth = 2.2; g.setLineDash(dash); for (let i = 0; i < n; i++) { const x = (i + (dir > 0 ? .5 : 1)) / n * W, h = H * (.17 + .12 * frac(i * .29)); g.beginPath(); for (let q = 0; q <= 30; q++) { const t = q / 30, px = x + 7 * Math.sin(t * 13 + i * 2.4) * Math.min(1, t * 4), py = y0 - 4 - t * h; if (q) g.lineTo(px, py); else g.moveTo(px, py); } g.stroke(); } g.setLineDash([]); };
  line(Math.round(heat.up / 10), 1, 'rgb(216 30 91 / .62)', []); line(Math.round(heat.down / 10), -1, 'rgb(255 160 190 / .8)', [9, 9]);
  if (!night) {
    const path = (r: Ray, i: number, w: number, a: number) => { const x = frac(i * .61803 + .21) * W, c = BAND_RGB[r.band]; g.strokeStyle = `rgb(${c.map(v => Math.round(v * 255)).join(' ')} / ${a})`; g.lineWidth = w; g.lineJoin = 'round'; g.beginPath(); if (a > .4) { g.moveTo(x, 0); g.lineTo(x, y0); } else g.moveTo(x, y0); let X = x, Y = y0; for (let q = 0; q < r.pts.length; q += 3) { X = x + r.pts[q] * s; Y = y0 + r.pts[q + 2] * s; g.lineTo(X, Y); } if (r.exit && a > .4) g.lineTo(X + r.exit[0] * H * .3, Y + r.exit[2] * H * .3); g.stroke(); if (!r.exit && !r.cut && a > .4) { g.fillStyle = '#d81e5b'; g.beginPath(); g.arc(X, Y, 5, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); } };
    L.ghosts.forEach((r, i) => path(r, i + .4, .8, .3)); L.rays.forEach((r, i) => path(r, i, 1.5, .8));
  }
  // keep the headline readable
  g.globalCompositeOperation = 'destination-out'; const fade = g.createLinearGradient(0, mask[3] - 10, 0, mask[3] + 40); fade.addColorStop(0, '#000'); fade.addColorStop(1, 'transparent'); g.fillStyle = fade; g.filter = 'blur(12px)'; g.fillRect(-60, -60, mask[2] + 90, mask[3] + 90); g.filter = 'none'; g.globalCompositeOperation = 'source-over';
}
