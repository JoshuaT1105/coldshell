/** Climate grid behind the globe: decoding, time interpolation, sun position and area-weighted sums. No DOM here, so it can be tested in Node. */
export const NLAT = 72, NLON = 144, NGRID = NLAT * NLON;
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Upper edges of the humidity groups, mm of water in the air column. */
export const WATER = [15, 30, 45, Infinity];
const RAD = Math.PI / 180;

interface Var { dtype: 'int16' | 'uint8'; offset: number; scale: number; byte_offset: number; shape: number[] }
export interface Clim {
  n: number; lat: Float32Array; lon: Float32Array;
  /** land area of the cell, any unit */ area: Float32Array; total: number;
  /** [(cell * 12 + month) * 8 + bin]; bin b is the mean of UTC hours 3b to 3b+3 */
  t: Float32Array; sun: Float32Array; wind: Float32Array; lw: Float32Array; cloud: Float32Array;
  /** [cell * 12 + month] */ water: Float32Array;
  /** month with the highest mean air temperature, per cell */ hotMonth: Uint8Array;
  /** grid position -> cell, or -1 */ at: Int16Array;
}
export function decode(meta: { ncell: number; variables: Record<string, Var> }, buf: ArrayBuffer): Clim {
  const get = (name: string) => {
    const v = meta.variables[name], len = v.shape.reduce((a, b) => a * b, 1);
    const raw = v.dtype === 'int16' ? new Int16Array(buf, v.byte_offset, len) : new Uint8Array(buf, v.byte_offset, len), out = new Float32Array(len);
    for (let i = 0; i < len; i++) out[i] = v.offset + v.scale * raw[i];
    return out;
  };
  const n = meta.ncell, k = get('cell_index'), frac = get('land_fraction'), t = get('t2m');
  const lat = k.map(q => -88.75 + 2.5 * Math.floor(q / NLON)), lon = k.map(q => -178.75 + 2.5 * (q % NLON));
  const area = frac.map((f, i) => f * Math.cos(lat[i] * RAD)), at = new Int16Array(NGRID).fill(-1), hotMonth = new Uint8Array(n);
  for (let c = 0; c < n; c++) {
    at[k[c]] = c;
    let best = -Infinity;
    for (let m = 0; m < 12; m++) { let s = 0; for (let b = 0; b < 8; b++) s += t[(c * 12 + m) * 8 + b]; if (s > best) { best = s; hotMonth[c] = m; } }
  }
  return { n, lat, lon, area, total: area.reduce((a, b) => a + b, 0), t, sun: get('sw'), wind: get('ws10'), lw: get('lw'), cloud: get('cloud'), water: get('tcwv'), hotMonth, at };
}

/** Value at any UTC hour from eight 3-hour means that start at `off`: a periodic cubic through the bin centres. */
export function atHour(v: ArrayLike<number>, off: number, utc: number, stride = 1) {
  const x = (((utc - 1.5) / 3) % 8 + 8) % 8, b = Math.floor(x), f = x - b;
  const p = v[off + ((b + 7) % 8) * stride], q = v[off + b * stride], r = v[off + ((b + 1) % 8) * stride], s = v[off + ((b + 2) % 8) * stride];
  return q + 0.5 * f * (r - p + f * (2 * p - 5 * q + 4 * r - s + f * (3 * (q - r) + s - p)));
}
/** UTC hour at which the sun clock at this longitude reads `solar`. */
export const utcOf = (solar: number, lon: number) => ((solar - lon / 15) % 24 + 24) % 24;
export const solarOf = (utc: number, lon: number) => ((utc + lon / 15) % 24 + 24) % 24;
/** Middle of the noon-to-3-pm average used for the "hottest hours" test. */
export const TEST_HOUR = 13.5;

/** Solver rows (air K, sun, water mm, wind, long-wave) for one month: cell by cell, eight bins each. */
export function monthRows(c: Clim, m: number) {
  const r = new Float64Array(c.n * 8 * 5);
  for (let i = 0, k = 0; i < c.n; i++) for (let b = 0; b < 8; b++, k += 5) {
    const j = (i * 12 + m) * 8 + b;
    r[k] = c.t[j] + 273.15; r[k + 1] = c.sun[j]; r[k + 2] = c.water[i * 12 + m]; r[k + 3] = c.wind[j]; r[k + 4] = c.lw[j];
  }
  return r;
}
/** One row per cell: noon to 3 pm by the sun in the cell's own hottest month. */
export function hotRows(c: Clim) {
  const r = new Float64Array(c.n * 5);
  for (let i = 0; i < c.n; i++) {
    const m = c.hotMonth[i], o = (i * 12 + m) * 8, u = utcOf(TEST_HOUR, c.lon[i]);
    r.set([atHour(c.t, o, u) + 273.15, Math.max(0, atHour(c.sun, o, u)), c.water[i * 12 + m], Math.max(0, atHour(c.wind, o, u)), atHour(c.lw, o, u)], i * 5);
  }
  return r;
}

/** Where the sun stands overhead, for the middle of a month. Declination and equation of time after Spencer (1971). */
export function subsolar(month: number, utc: number) {
  const day = [15, 46, 74, 105, 135, 166, 196, 227, 258, 288, 319, 349][month], g = 2 * Math.PI * (day - 1 + (utc - 12) / 24) / 365;
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const eot = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  return { lat: decl / RAD, lon: wrap(-15 * (utc + eot / 60 - 12)) };
}
export const wrap = (lon: number) => ((lon + 180) % 360 + 360) % 360 - 180;
/** Unit vector: x towards 0N 90E, y north, z towards 0N 0E. */
export const vec = (lat: number, lon: number): [number, number, number] => [Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD)];
export function distanceKm(a1: number, o1: number, a2: number, o2: number) {
  const a = vec(a1, o1), b = vec(a2, o2);
  return 6371 * Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
}

/** Spreads cell values over the coastal grid squares that have no data of their own, so colours reach the shore.
 *  Squares further than about 9 degrees from any data stay marked as "no data". */
export class Filler {
  private idx!: Int32Array; private from!: Int16Array; private w!: Float32Array; readonly valid = new Uint8Array(NGRID);
  private readonly at: Int16Array;
  private constructor(at: Int16Array) { this.at = at; }
  /** Takes about 50 ms, so it steps aside every few rows. */
  static async make(c: Clim, pause: () => Promise<void> = async () => {}) { const f = new Filler(c.at); await f.build(c, pause); return f; }
  private async build(c: Clim, pause: () => Promise<void>) {
    const idx: number[] = [], from: number[] = [], w: number[] = [];
    for (let k = 0; k < NGRID; k++) {
      if (k % (12 * NLON) === 0) await pause();
      const la = Math.floor(k / NLON), lo = k % NLON, lat = -88.75 + 2.5 * la, cos = Math.max(0.1, Math.cos(lat * RAD));
      if (c.at[k] >= 0) { this.valid[k] = 1; idx.push(k); continue; }
      const near: [number, number][] = [], span = Math.min(NLON / 2, Math.ceil(3.6 / cos));
      if (lat > -60) for (let y = Math.max(0, la - 3); y <= Math.min(NLAT - 1, la + 3); y++) for (let x = -span; x <= span; x++) {
        const q = c.at[y * NLON + (lo + x + NLON) % NLON], d = (y - la) ** 2 + (x * cos) ** 2;
        if (q >= 0 && d < 13) near.push([d, q]);
      }
      if (near.length) {
        near.sort((a, b) => a[0] - b[0]); near.length = Math.min(5, near.length);
        const s = near.reduce((a, q) => a + 1 / q[0], 0);
        for (let j = 0; j < 5; j++) { from.push(near[j]?.[1] ?? -1); w.push(near[j] ? 1 / near[j][0] / s : 0); }
        this.valid[k] = 1;
      } else for (let j = 0; j < 5; j++) { from.push(-1); w.push(0); }
      idx.push(k);
    }
    this.idx = Int32Array.from(idx); this.from = Int16Array.from(from); this.w = Float32Array.from(w);
  }
  /** cell values -> full grid */
  spread(v: ArrayLike<number>, out: Float32Array) {
    for (let i = 0, p = 0; i < this.idx.length; i++) {
      const k = this.idx[i], c = this.at[k];
      if (c >= 0) { out[k] = v[c]; continue; }
      let s = 0;
      for (const e = p + 5; p < e; p++) if (this.from[p] >= 0) s += this.w[p] * v[this.from[p]];
      out[k] = s;
    }
  }
}

/** Share of land (Antarctica left out) where the test holds, 0 to 1. */
export function share(c: Clim, ok: (cell: number) => boolean) { let s = 0; for (let i = 0; i < c.n; i++) if (ok(i)) s += c.area[i]; return s / c.total; }
export function mean(c: Clim, v: (cell: number) => number, pick: (cell: number) => boolean = () => true) {
  let s = 0, w = 0; for (let i = 0; i < c.n; i++) if (pick(i)) { s += c.area[i] * v(i); w += c.area[i]; } return s / w;
}
/** Share of land where the eight 3-hour means in `d` (surface minus air) all stay below zero, with every mean between 9 am and 3 pm by the sun raised by `gap`. */
export function shareAllDay(c: Clim, d: ArrayLike<number>, gap = 0) {
  return share(c, i => { for (let b = 0; b < 8; b++) if (d[i * 8 + b] + (Math.abs(solarOf(3 * b + 1.5, c.lon[i]) - 12) < 3 ? gap : 0) >= 0) return false; return true; });
}
export const bandOf = (mm: number) => WATER.findIndex(q => mm < q);
