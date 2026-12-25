/** The few small names that hold on to things in the 3D pictures. A name shows only where it fits and never over the words. */
import { Vector3, type PerspectiveCamera } from 'three';
import type { Store } from '../store.ts';
import { h } from '../ui/dom.ts';
import { feeds } from '../world/feeds.ts';
import { clamp } from '../world/kit.ts';

interface Anchor { name: string; at: Vector3; on?: boolean }
interface Def { /** section it belongs to, by id and by number */ id: string; act: number; /** the anchor in that scene's `labels` */ name: string; /** page time it is shown */ from: number; to: number; /** side of the anchor on which it stands */ side: 'left' | 'right' | 'mid'; text: () => string; cls: string }
interface Tag extends Def { el: HTMLElement; on: boolean; w: number }
type Box = [number, number, number, number];
/** The half of the City section where the second city takes over. */
export const TURN = 7.44;
/** Every name on the page. `time` says which half of a section is on screen. */
function names(st: Store, time: () => number) {
  const defs: Def[] = [], mm = () => `${+(st.recipe.thickness / 1000).toFixed(2)} mm`, tag = (id: string, act: number, name: string, from: number, to: number, side: Def['side'], text: () => string, cls = '') => { defs.push({ id, act, name, from, to, side, text, cls }); };
  tag('spectrum', 1, 'paint', 1.12, 1.88, 'right', () => 'Paint'); tag('spectrum', 1, 'clay', 1.12, 1.88, 'right', () => 'Roof tile'); tag('spectrum', 1, 'sky', 1.5, 1.88, 'right', () => 'Sky');
  tag('coat', 2, 'paint', 2.24, 2.8, 'left', () => `Paint, ${mm()} thick`); tag('coat', 2, 'tile', 2.24, 2.8, 'left', () => 'Roof tile');
  const cold = (k: 0 | 1) => { const c = feeds.city.value, y = time() > TURN ? c?.b ?? c?.a : c?.a; return y ? `${k ? 'Dark roof' : 'This paint'}` : ''; };
  tag('city', 7, 'dark', 7.2, 7.99, 'mid', () => cold(1), 'pill'); tag('city', 7, 'mine', 7.2, 7.99, 'mid', () => cold(0), 'pill');
  return defs;
}
const P = new Vector3();
/** Puts a name at its thing. Returns false when it would not fit in the picture. */
function put(t: { el: HTMLElement; side: Def['side']; w: number; cls: string }, a: Anchor, w: number, hgt: number, camera: PerspectiveCamera, taken: Box[]) {
  P.copy(a.at).project(camera); let x = (P.x * .5 + .5) * w; const y = (.5 - P.y * .5) * hgt; if (a.on === false || P.z >= 1 || x <= (t.side === 'left' ? t.w : 4) || x >= w - 30 || y <= 70 || y >= hgt - 24) return false;
  if (t.side === 'right') x = Math.min(x, w - t.w - 8); if (t.side === 'mid') x = clamp(x - t.w / 2, 8, w - t.w - 8);
  const L = t.side === 'left' ? x - t.w : x, box: Box = [L, y - 17, L + t.w, y + 17]; if (taken.some(q => q[0] < box[2] + 3 && q[2] + 3 > box[0] && q[1] < box[3] && q[3] > box[1])) return false; // a name steps aside for the names before it, and for the words of the page
  taken.push(box); t.el.style.transform = `translate(${clamp(x, 0, w).toFixed(1)}px,${y.toFixed(1)}px)`; return true;
}
/** Where the words stand inside their panel. */
const wordsOf = (panel: HTMLElement): Box[] => { const o = panel.getBoundingClientRect(); return [...panel.querySelectorAll<HTMLElement>('h1, h2, .copy > *, .base')].map(c => { const r = c.getBoundingClientRect(); return [r.left - o.left - 6, r.top - o.top - 8, r.right - o.left + 6, r.bottom - o.top + 8] as Box; }).filter(b => b[2] - b[0] > 12 && b[3] - b[1] > 16); };

/** Names over one still picture. */
export function stillLabels(st: Store) {
  let now = 0; const defs = names(st, () => now);
  return (box: HTMLElement, T: number, w: number, hgt: number, camera: PerspectiveCamera, anchors?: Anchor[]) => { now = T; const taken = wordsOf(box.closest<HTMLElement>('.panel')!); box.replaceChildren(); for (const d of defs) { const a = d.act === Math.floor(T) && T > d.from && T < d.to ? anchors?.find(q => q.name === d.name) : undefined; if (!a || !d.text()) continue; const el = h('span', { class: `tag on ${d.side} ${d.cls}` }, d.text()); box.append(el); if (!put({ ...d, el, w: el.offsetWidth }, a, w, hgt, camera, taken)) el.remove(); } };
}
/** Names over the moving picture. Returns the function that places them for one frame. */
export function labels(st: Store, sections: HTMLElement[]) {
  let now = 0; const tags: Tag[] = names(st, () => now).map(d => { const el = h('span', { class: `tag ${d.side} ${d.cls}` }, d.text()); document.querySelector<HTMLElement>(`#${d.id} .labels`)!.append(el); return { ...d, el, on: false, w: 0 }; });
  const measure = () => tags.forEach(t => { t.w = t.el.offsetWidth + Math.abs(parseFloat(getComputedStyle(t.el).marginLeft) || 0); }); void document.fonts.ready.then(measure); addEventListener('resize', measure);
  const retell = () => { let any = false; tags.forEach(t => { const s = t.text(); if (s !== t.el.textContent) { t.el.textContent = s; any = true; } }); if (any) measure(); }; st.on('recipe', retell); feeds.city.on(retell);
  // where the words of each panel are, measured when they change and never while scrolling
  const words = sections.map(s => [...s.querySelectorAll<HTMLElement>('.panel')].map(el => ({ el, box: [] as Box[] })));
  let due = 0; const clear = () => { due ||= requestAnimationFrame(() => { due = 0; for (const list of words) for (const q of list) q.box = wordsOf(q.el); }); };
  const eyes = new ResizeObserver(clear); document.querySelectorAll('.panel h1, .panel h2, .panel .copy').forEach(q => eyes.observe(q)); addEventListener('resize', clear);
  return (T: number, w: number, hgt: number, camera: PerspectiveCamera, anchors?: Anchor[]) => { const act = Math.floor(T), taken = (words[act] ?? []).flatMap(q => q.el.classList.contains('on') ? q.box : []), turn = (now > TURN) !== (T > TURN); now = T; if (turn) retell();
    for (const t of tags) { const a = t.act === act && T > t.from && T < t.to ? anchors?.find(q => q.name === t.name) : undefined, on = !!a && !!t.text() && put(t, a, w, hgt, camera, taken); if (on !== t.on) { t.on = on; t.el.classList.toggle('on', on); } } };
}
