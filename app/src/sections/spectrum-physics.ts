/** Pieces of core/src/heat.rs needed to draw the energy balance. No DOM, so Node can test it. */
import { NPW, NS, NT, T0, DT, type Film, type Weather } from '../core/types.ts';

export interface SkyTable { /** trapezoid weights of the long-wave grid, um */ wt: Float64Array; pw: Float64Array; /** sky emissivity straight up, [water][wavelength] */ zenith: Float64Array }
export function readSky(model: Float64Array, layout: Record<string, [number, number]>): SkyTable {
  const g = (k: string) => model.slice(layout[k][0], layout[k][0] + layout[k][1]);
  return { wt: g('thermal_w'), pw: g('pw_mm'), zenith: g('sky_zenith') };
}
/** 1 minus the clear sky's emissivity straight up, on the long-wave grid: how much of a hole the sky has there. */
export function openness(s: SkyTable, waterMm: number): Float64Array {
  const q = Math.min(s.pw[NPW - 1], Math.max(s.pw[0], waterMm)); let i = 0; while (i < NPW - 2 && s.pw[i + 1] <= q) i++;
  const f = (q - s.pw[i]) / (s.pw[i + 1] - s.pw[i]);
  return Float64Array.from({ length: NT }, (_, k) => 1 - (s.zenith[i * NT + k] * (1 - f) + s.zenith[(i + 1) * NT + k] * f));
}
/** Black-body glow, W/m2 per um into the half-space above. */
export const glow = (um: number, k: number) => Math.PI * 1.191042972e8 / um ** 5 / (Math.exp(1.438776877e4 / (um * k)) - 1);
function emitExact(f: Film, s: SkyTable, lam: ArrayLike<number>, k: number) {
  let e = 0, all = 0;
  for (let i = 0; i < NT; i++) { const b = glow(lam[NS + i], k) * s.wt[i]; all += b; e += b * (1 - f.rHemi[NS + i]); }
  return e + Math.max(0, 5.670374419e-8 * k ** 4 - all) * (1 - f.rHemi[NS + NT - 1]); // beyond 50 um: held at the last value
}
/** Heat the film radiates at k kelvin, W/m2. Tabulated every 4 K like the solver, so that both agree. */
export function emitted(f: Film, s: SkyTable, lam: ArrayLike<number>, k: number) {
  const x = (k - T0) / DT, i = Math.floor(x), g = (j: number) => { const t = T0 + DT * j; return emitExact(f, s, lam, t) / t ** 4; };
  return (g(i) + (g(i + 1) - g(i)) * (x - i)) * k ** 4;
}
export const convection = (wind10: number) => 2.8 + 3 * wind10 * 0.2 ** 0.2;
export interface Balance { sun: number; bounced: number; sky: number; /** positive = air warms the paint */ air: number; own: number; /** in minus out, should be 0 */ left: number }
export function balance(f: Film, s: SkyTable, lam: ArrayLike<number>, w: Weather, r: { surfaceC: number; power: number }): Balance {
  const sun = f.solarAbs * w.sun, sky = emitted(f, s, lam, w.airC + 273.15) - sun - r.power; // cooling power = own heat - sky - sun, at air temperature
  const air = convection(w.wind) * (w.airC - r.surfaceC), own = emitted(f, s, lam, r.surfaceC + 273.15);
  return { sun, bounced: w.sun - sun, sky, air, own, left: sun + sky + air - own };
}
/** Sunlight turned into heat, split by kind of light: W out of every 1000 W that land. Uses the same average over angles as the heat balance. */
export function soaked(lam: ArrayLike<number>, sun: ArrayLike<number>, f: Film): Record<string, number> {
  const out: Record<string, number> = { 'ultraviolet and violet light': 0, 'the light we see': 0, 'the near infrared': 0 }; let all = 0;
  for (let i = 0; i < NS; i++) { all += sun[i]; out[lam[i] < 0.45 ? 'ultraviolet and violet light' : lam[i] < 0.76 ? 'the light we see' : 'the near infrared'] += sun[i] * (1 - (f.rNormal[i] + f.rHemi[i]) / 2); }
  for (const k in out) out[k] *= 1000 / all;
  return out;
}
/** Screen colour of one wavelength from its CIE values. Pure spectral light lies outside every screen's range, so it is clipped to the nearest edge. */
export function spectralColour(nm: number, x: number, y: number, z: number): string {
  const l = [3.2406 * x - 1.5372 * y - 0.4986 * z, -0.9689 * x + 1.8758 * y + 0.0415 * z, 0.0557 * x - 0.204 * y + 1.057 * z].map(v => Math.max(0, v));
  const top = Math.max(...l) || 1, fade = Math.min(1, 0.25 + Math.max(0, nm - 380) / 50, 0.25 + Math.max(0, 780 - nm) / 90);
  return `rgb(${l.map(v => Math.round(255 * (v / top * fade) ** (1 / 2.2))).join(' ')})`;
}
