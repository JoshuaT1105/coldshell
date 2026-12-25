import type { Engine } from './core/engine.ts';
import { FILLER_IDS, type Film, type Recipe, type Weather } from './core/types.ts';

export const DEFAULT: Recipe = {
  fillers: [{ id: 'calcite', share: 0.6, d50: 0.7, sigma: 1.6 }, { id: 'glass', share: 0, d50: 1, sigma: 1.6 }, { id: 'barite', share: 0, d50: 0.5, sigma: 1.4 }, { id: 'rutile', share: 0, d50: 0.25, sigma: 1.4 }, { id: 'iron', share: 0, d50: 0.3, sigma: 1.4 }],
  thickness: 400, air: null, substrate: 0.2, impurityK: 1e-7, order: 0.5,
};
export interface Scene { id: string; name: string; w: Weather }
export const SCENES: Scene[] = [
  { id: 'noon', name: 'Summer noon', w: { airC: 30, sun: 1000, waterMm: 20, wind: 2 } },
  { id: 'desert', name: 'Desert noon', w: { airC: 40, sun: 1000, waterMm: 12, wind: 3 } },
  { id: 'tropics', name: 'Humid tropics', w: { airC: 32, sun: 900, waterMm: 50, wind: 2 } },
  { id: 'night', name: 'Clear night', w: { airC: 22, sun: 0, waterMm: 20, wind: 1 } },
];
export interface Result { /** degC */ surfaceC: number; /** W/m2 at air temperature */ power: number }
/** How much warmer than the model a real cooling film ran at peak sun, degC: a barium sulfate film measured 4.5 below the air where the model says 7.8 (docs/VALIDATION.md, part 4). */
export const NOON_GAP = 3.3;
const HASH = /^#r-(.*)$/, SIGMAS = [1.6, 1.4, 1.38];
type Ev = 'recipe' | 'film' | 'scene' | 'result' | 'unit';

/** One shared state. Sections read it, subscribe to it, and change it only through the setters. */
export class Store {
  recipe: Recipe = structuredClone(DEFAULT);
  film!: Film;
  /** true while `film` is the quick preview of a drag */
  coarse = false;
  scene: Scene = SCENES[0];
  result: Result = { surfaceC: NaN, power: NaN };
  unit: 'C' | 'F' = 'C';
  private subs = new Map<Ev, Set<() => void>>();
  /** true when the page was opened with a recipe link that could not be read */
  badLink = false;
  private seq = 0; private lastHash = ''; private busy = false; private dirty = false; private timer = 0;
  readonly engine: Engine;
  constructor(engine: Engine) {
    this.engine = engine;
    try { if (localStorage.getItem('coldshell.unit') === 'F') this.unit = 'F'; } catch { /* storage can be blocked */ }
    const r = this.fromHash(); if (r) this.recipe = r;
  }
  /** Reads a recipe link once. Going back to a link already used must not undo later edits. */
  private fromHash() {
    const m = HASH.exec(location.hash); if (!m || location.hash === this.lastHash) return null;
    this.lastHash = location.hash; const r = decode(m[1]); this.badLink = !r; return r;
  }
  /** Follows a recipe link in the address bar. Returns true when the link is damaged. */
  followLink() { const r = this.fromHash(), bad = this.badLink; if (r) this.apply(r, false); else if (bad) this.emit('recipe'); return bad; }
  on(ev: Ev, fn: () => void) { if (!this.subs.has(ev)) this.subs.set(ev, new Set()); this.subs.get(ev)!.add(fn); return () => this.subs.get(ev)!.delete(fn); }
  private emit(ev: Ev) { this.subs.get(ev)?.forEach(f => { try { f(); } catch (e) { console.error(e); } }); }
  /** `live` = still dragging: shows a quick solve now, the full one after 160 ms of rest. */
  setRecipe(r: Recipe, live = false) {
    // once edited, the address no longer describes this paint, and opening the same link again should work
    if (this.lastHash && location.hash === this.lastHash) { this.lastHash = ''; history.replaceState(null, '', location.pathname + location.search); }
    this.apply(r, live);
  }
  private apply(r: Recipe, live: boolean) {
    this.recipe = r; this.emit('recipe'); this.dirty = true; void this.run(); clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.full(), live ? 160 : 0);
  }
  setScene(s: Scene) { this.scene = s; this.emit('scene'); void this.heat(); }
  setUnit(u: 'C' | 'F') { this.unit = u; try { localStorage.setItem('coldshell.unit', u); } catch { /* fine */ } this.emit('unit'); }
  private async run() {
    if (this.busy) return; this.busy = true;
    while (this.dirty) { this.dirty = false; const id = ++this.seq, r = this.recipe; await this.update(r, 4, id); }
    this.busy = false;
  }
  async full() { this.dirty = false; const id = ++this.seq; await this.update(this.recipe, 1, id); }
  private async update(r: Recipe, step: number, id: number) {
    let sc = this.scene; const heat = () => this.engine.weather(r, [sc.w], 0, 23, step, true);
    let [film, res] = await Promise.all([this.engine.solve(r, step, true), heat()]);
    while (id === this.seq && sc !== this.scene) { sc = this.scene; res = await heat(); } // the weather changed meanwhile
    if (id !== this.seq) return;
    this.film = film; this.coarse = step > 1; this.result = res[0]; this.emit('film'); this.emit('result');
  }
  private async heat() { const s = this.scene, q = this.recipe, r = await this.engine.weather(q, [s.w], 0, 23, 1, true); if (s === this.scene && q === this.recipe) { this.result = r[0]; this.emit('result'); } }
  /** Temperature and temperature-difference text in the chosen unit. */
  temp(c: number, d = 1) { return this.unit === 'C' ? `${c.toFixed(d)}\u00a0°C` : `${(c * 1.8 + 32).toFixed(d)}\u00a0°F`; }
  delta(c: number, d = 1) { return `${(this.unit === 'C' ? c : c * 1.8).toFixed(d)}\u00a0°${this.unit}`; }
}

/** Recipe <-> short text for share links (#r-...). Everything read from a link is range-checked. */
export function encode(r: Recipe) {
  return [r.thickness, r.air === null ? 'a' : Math.round(r.air * 100), Math.round(r.substrate * 100), Math.round(-Math.log10(Math.max(r.impurityK, 1e-9)) * 10), Math.round(r.order * 100),
    ...r.fillers.filter(f => f.share > 0).flatMap(f => [FILLER_IDS.indexOf(f.id), Math.round(f.share * 1000), Math.round(f.d50 * 1000), Math.round(f.sigma * 100)])].join('.');
}
export function decode(s: string): Recipe | null {
  const p = s.split('.'), n = p.map(Number), r = structuredClone(DEFAULT);
  if (p.length < 5 || (p.length - 5) % 4 || p.length > 25) return null;
  const c = (v: number, lo: number, hi: number) => { if (!Number.isFinite(v)) throw 0; return Math.min(hi, Math.max(lo, v)); };
  try {
    r.thickness = c(n[0], 20, 1000); r.air = p[1] === 'a' ? null : c(n[1] / 100, 0, .6); r.substrate = c(n[2] / 100, 0, 1); r.impurityK = 10 ** -c(n[3] / 10, 4, 9); c(n[4], 0, 100); // the packing setting has no control on the page, so a link may not change it
    r.fillers.forEach(f => { f.share = 0; }); let sum = 0; const seen = new Set<number>();
    for (let i = 5; i < n.length; i += 4) { const f = r.fillers.find(q => q.id === FILLER_IDS[n[i]]); if (!f || seen.has(n[i])) return null; seen.add(n[i]); f.share = c(n[i + 1] / 1000, 0, .8); f.d50 = c(n[i + 2] / 1000, .05, 10); const w = c(n[i + 3] / 100, 1, 2.5); if (SIGMAS.includes(w)) f.sigma = w; sum += f.share; }
    if (sum > .85) return null;
  } catch { return null; }
  return r;
}
