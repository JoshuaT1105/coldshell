/** Typed wrapper around core.wasm. Runs in a worker, or directly in Node for tests. */
import { airOf, FILLER_IDS, NW, NTEMP, NPW, NS, type Film, type Photons, type PhotonPath, type Recipe, type Surface } from './types.ts';

interface Exports {
  memory: WebAssembly.Memory;
  inp(): number; out(): number; init(n: number): number;
  solve_film(step: number): number; use_plain(a: number, e: number): number;
  weather(n: number, u: number, room: number): number;
  photons(i: number, n: number, seed: number, max: number): number;
}
export class Kernel {
  private x: Exports;
  private current = '';
  constructor(x: Exports) { this.x = x; }
  static async load(wasm: ArrayBuffer, model: ArrayBuffer): Promise<Kernel> {
    const { instance } = await WebAssembly.instantiate(wasm, {});
    const k = new Kernel(instance.exports as unknown as Exports);
    const p = k.x.inp();
    const m = new Float64Array(model);
    new Float64Array(k.x.memory.buffer, p, m.length).set(m);
    if (k.x.init(m.length) !== 0) throw new Error('The solver could not read its data file.');
    return k;
  }
  private input(n: number) { return new Float64Array(this.x.memory.buffer, this.x.inp(), n); }
  private output(n: number, from = 0) { return new Float64Array(this.x.memory.buffer, this.x.out() + from * 8, n).slice(); }
  private write(r: Recipe) {
    const f = r.fillers.filter(q => q.share > 0);
    this.input(7 + 4 * f.length).set([r.thickness, airOf(r), r.substrate, r.impurityK, r.order, r.ignoreVoids ? 1 : 0, f.length,
      ...f.flatMap(q => [FILLER_IDS.indexOf(q.id), q.share, q.d50, q.sigma])]);
  }
  solve(r: Recipe, step = 1): Film {
    this.write(r);
    if (this.x.solve_film(step) !== 0) throw new Error('This recipe is outside what the solver accepts.');
    this.current = JSON.stringify([r, step]);
    const o = this.output(8 + 5 * NW + NTEMP * (1 + NPW));
    const s = (i: number) => o.slice(8 + i * NW, 8 + (i + 1) * NW);
    if (step > 1) { o.fill(0, 8 + 2 * NW, 8 + 5 * NW); }
    return { rSolar: o[0], solarAbs: 1 - 0.5 * (o[1] + o[2]), window: o[3], toRoof: o[4], rNormal: s(0), rHemi: s(1), musp: s(2), mua: s(3), nSurf: s(4) };
  }
  /** rows: air K, sun, water mm, wind, long-wave (NaN = clear). Returns [surface K, cooling power at air temperature] per row. */
  weather(surface: Surface, rows: Float64Array, u = 0, roomK = 296.15, step = 1): Float64Array {
    if ('absorptance' in surface) { this.x.use_plain(surface.absorptance, surface.emissivity); this.current = ''; }
    else if (this.current !== JSON.stringify([surface, step])) this.solve(surface, step);
    const n = rows.length / 5, out = new Float64Array(2 * n), chunk = 30000;
    for (let i = 0; i < n; i += chunk) {
      const c = Math.min(chunk, n - i);
      this.input(5 * c).set(rows.subarray(5 * i, 5 * (i + c)));
      if (this.x.weather(c, u, roomK) !== 0) throw new Error('The heat balance failed.');
      out.set(this.output(2 * c), 2 * i);
    }
    return out;
  }
  photons(r: Recipe, lamIndex: number, n: number, seed: number, maxPts: number): Photons {
    this.write(r);
    const len = this.x.photons(lamIndex, n, seed, maxPts);
    if (len < 0) throw new Error('The photon tracer failed.');
    const o = this.output(len), paths: PhotonPath[] = [];
    for (let p = 4, i = 0; i < o[3]; i++) {
      const k = o[p + 1];
      paths.push({ fate: (['out', 'absorbed', 'roof'] as const)[o[p]], pts: o.slice(p + 2, p + 2 + 3 * k) });
      p += 2 + 3 * k;
    }
    return { reflected: o[0], absorbed: o[1], toRoof: o[2], paths };
  }
}
export const SOLAR = NS;
