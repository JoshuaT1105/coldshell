/** A small pool of solver workers. Every call returns a promise; calls queue when all workers are busy. */
import SolverWorker from './worker.ts?worker';
import { NS, NT, type Film, type ModelInfo, type Photons, type Recipe, type Surface, type Weather } from './types.ts';

type Job = { op: string; args: unknown[]; ok: (v: any) => void; no: (e: Error) => void };
export class Engine {
  readonly size: number;
  info!: ModelInfo;
  private idle: Worker[] = [];
  private queue: Job[] = [];
  private live = new Map<number, { job: Job; w: Worker }>();
  private n = 0;
  private constructor(size: number) { this.size = size; }

  static async start(size = Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 4) - 1))): Promise<Engine> {
    const get = async (u: string) => { const r = await fetch(new URL(u, document.baseURI)); if (!r.ok) throw new Error(`Could not load ${u}`); return r; };
    const [wasm, model, meta] = await Promise.all([get('data/core.wasm').then(r => r.arrayBuffer()), get('data/model.bin').then(r => r.arrayBuffer()), get('data/model.json').then(r => r.json())]);
    const e = new Engine(size);
    const a = new Float64Array(model);
    e.info = { lam: Float64Array.from([...a.slice(0, NS), ...a.slice(2 * NS, 2 * NS + NT)]), sun: a.slice(NS, 2 * NS), xyz: a.slice(2 * NS + 2 * NT, 5 * NS + 2 * NT), notes: meta.notes };
    await Promise.all(Array.from({ length: size }, () => new Promise<void>((ok, no) => {
      const w = new SolverWorker();
      w.onmessage = m => {
        if (m.data.id === -1) { if (m.data.err) no(new Error(m.data.err)); else { w.onmessage = ev => e.done(ev); e.idle.push(w); ok(); } }
      };
      w.onerror = () => no(new Error('The solver could not start in this browser.'));
      w.postMessage({ id: -1, op: 'load', args: [wasm, model] });
    })));
    return e;
  }
  private done(ev: MessageEvent) {
    const { id, v, err } = ev.data, l = this.live.get(id);
    if (!l) return;
    this.live.delete(id); this.idle.push(l.w);
    if (err) l.job.no(new Error(err)); else l.job.ok(v);
    this.pump();
  }
  private pump() {
    while (this.idle.length && this.queue.length) {
      const w = this.idle.pop()!, job = this.queue.shift()!, id = this.n++;
      this.live.set(id, { job, w });
      w.postMessage({ id, op: job.op, args: job.args });
    }
  }
  private call<T>(op: string, args: unknown[], urgent = false): Promise<T> {
    return new Promise((ok, no) => { const j = { op, args, ok, no }; if (urgent) this.queue.unshift(j); else this.queue.push(j); this.pump(); });
  }
  /** step 1 = every wavelength (about 50 ms); 4 = about 13 ms, within 0.5 points. */
  solve(r: Recipe, step = 1, urgent = false) { return this.call<Film>('solve', [r, step], urgent); }
  /** Surface temperature (degC) and cooling power at air temperature (W/m2) for each weather row.
   *  u couples the roof to a room (W/m2K); 0 = insulated test panel. */
  async weather(s: Surface, rows: Weather[], u = 0, roomC = 23, step = 1, urgent = false): Promise<{ surfaceC: number; power: number }[]> {
    const o = await this.weatherRaw(s, Float64Array.from(rows.flatMap(w => [w.airC + 273.15, w.sun, w.waterMm, w.wind, w.lw ?? NaN])), u, roomC, step, urgent);
    return rows.map((_, i) => ({ surfaceC: o[2 * i] - 273.15, power: o[2 * i + 1] }));
  }
  /** Bulk version for maps and whole years: rows of (air K, sun, water mm, wind, long-wave); returns (surface K, power) pairs. */
  weatherRaw(s: Surface, rows: Float64Array, u = 0, roomC = 23, step = 1, urgent = false) { return this.call<Float64Array>('weather', [s, rows, u, roomC + 273.15, step], urgent); }
  photons(r: Recipe, lamIndex: number, n: number, seed = 1, maxPts = 60) { return this.call<Photons>('photons', [r, lamIndex, n, seed, maxPts], true); }
}
