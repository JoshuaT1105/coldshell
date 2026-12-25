/** Small names that hold on to things in the scene. */
import { Vector3, type PerspectiveCamera } from 'three';
import type { Store } from '../store.ts';
import { h } from '../ui/dom.ts';
import { feeds, type Feed } from '../world/feeds.ts';
import { clamp } from '../world/kit.ts';
import type { Band } from './zones.ts';

interface Anchor { name: string; at: Vector3; on?: boolean }
interface Def { id: string; act: number; name: string; /** page time it is shown */ from: number; to: number; side: 'left' | 'right' | 'mid'; text: () => string; cls: string }
interface Tag extends Def { el: HTMLElement; on: boolean; w: number }
type Box = [number, number, number, number];
/** which panel of a section is up, for the sections that have two */
export const panelAt = (T: number) => { const cut: Record<number, number> = { 3: 3.43, 5: 5.555, 7: 7.565, 9: 9.55 }, i = Math.floor(T); return i in cut ? +(T > cut[i]) : 0; };
const small = () => innerWidth < 700, tiny = () => innerWidth < 480;
/** `Ordinary terracotta, 45 °C hotter than the air` in the space of a small phone. */
const brief = (t: string, head: string) => tiny() && t ? `${head}\n${t.split('\n')[1].replace(/ than the air$/, '')}` : t;
/** Every name on the page. `time` says which half of a section is on screen. */
function names(st: Store, time: () => number) {
  const defs: Def[] = [], mm = () => `${+(st.recipe.thickness / 1000).toFixed(2)} mm`, tag = (id: string, act: number, name: string, from: number, to: number, side: Def['side'], text: () => string, cls = '') => { defs.push({ id, act, name, from, to, side, text, cls }); };
  tag('spectrum', 1, 'sky', 1.2, 1.84, 'right', () => 'The air above', 'wide'); tag('spectrum', 1, 'paint', 1.08, 1.84, 'right', () => small() ? 'Paint' : `Paint, ${mm()}`); tag('spectrum', 1, 'clay', 1.08, 1.84, 'right', () => 'Clay tiles'); tag('spectrum', 1, 'deck', 1.08, 1.84, 'right', () => 'Roof boards'); tag('spectrum', 1, 'gap', 1.5, 1.82, 'left', () => 'The gap');
  tag('coat', 2, 'paint', 2.2, 2.78, 'left', () => `Paint, ${mm()} thick`); tag('coat', 2, 'tile', 2.2, 2.78, 'left', () => 'Clay tile');
  tag('search', 5, 'tin', 5.16, 5.88, 'mid', () => 'Ordinary white paint'); tag('search', 5, 'match', 5.6, 5.88, 'mid', () => feeds.search.value?.match?.name ?? 'Eggshell paint', 'strong'); tag('search', 5, 'mine', 5.6, 5.88, 'mid', () => 'Your paint'); tag('search', 5, 'save', 5.68, 5.88, 'mid', () => feeds.search.value?.match?.text ?? '', 'strong');
  tag('search', 5, 'less', 5.2, 5.88, 'right', () => feeds.search.value?.axis === 'mass' ? 'Lighter' : 'Less carbon', 'bare'); tag('search', 5, 'more', 5.2, 5.88, 'left', () => feeds.search.value?.axis === 'mass' ? 'Heavier' : 'More carbon', 'bare'); tag('search', 5, 'cool', 5.16, 5.88, 'right', () => 'More cooling', 'bare'); tag('search', 5, 'round', 5.16, 5.5, 'left', () => `Round ${feeds.search.value?.round ?? 1}`, 'bare');
  const yr = (k: 0 | 1) => { const c = feeds.city.value, y = time() > 7.565 ? c?.b ?? c?.a : c?.a, n = y ? y.cold[k].toLocaleString('en-US') : ''; return small() ? `${k ? 'Dark roof' : 'This paint'}` : k ? `Dark roof, colder than the air for ${n} hours` : `This paint, colder than the air for ${n} of 8,760 hours`; };
  tag('city', 7, 'dark', 7.24, 7.87, 'mid', () => yr(1), 'strong pill'); tag('city', 7, 'mine', 7.24, 7.87, 'mid', () => yr(0), 'strong pill'); tag('city', 7, 'air', 7.24, 7.87, 'right', () => 'Air temperature', 'bare'); (['January', 'April', 'July', 'October'] as const).forEach((q, i) => tag('city', 7, `m${3 * i}`, 7.2, 7.87, 'mid', () => q, 'bare'));
  tag('colour', 8, 'w0', 8.2, 8.68, 'mid', () => brief(feeds.colour.value?.plainText ?? '', 'Ordinary'), 'two'); tag('colour', 8, 'w1', 8.2, 8.68, 'mid', () => brief(feeds.colour.value?.smartText ?? '', 'Coolest possible'), 'two');
  tag('proof', 9, 'measured', 9.1, 9.5, 'right', () => 'Measured'); tag('proof', 9, 'ours', 9.1, 9.5, 'right', () => 'Our model', 'blue'); tag('proof', 9, 'textbook', 9.1, 9.5, 'right', () => 'Textbook'); tag('proof', 9, 'calcite', 9.1, 9.5, 'mid', () => small() ? 'Calcite' : 'Calcite, the mineral in shell'); tag('proof', 9, 'barite', 9.1, 9.5, 'mid', () => 'Barite');
  return defs;
}
const P = new Vector3();
/** Puts a name at its thing. Returns false when it would not fit in the picture. */
function put(t: { el: HTMLElement; side: Def['side']; act: number; w: number; cls: string }, a: Anchor, w: number, hgt: number, camera: PerspectiveCamera, taken: Box[], band?: Band) {
  P.copy(a.at).project(camera); let x = (P.x * .5 + .5) * w; const y = (.5 - P.y * .5) * hgt; if (a.on === false || P.z >= 1 || x <= (w / hgt < .8 ? 4 : w * (t.act < 5 ? .3 : .36)) || x <= (t.side === 'left' ? t.w : 0) || x >= w - 30 || y <= 70 || y >= hgt - 60) return false;
  if (t.side === 'right') x = Math.min(x, w - t.w - 8); if (t.side === 'mid') x = clamp(x - t.w / 2, 8, w - t.w - 8); // a name steps aside for the names before it, and for the words of the page
  const two = t.cls.includes('two'), pad = t.cls.includes('pill') || t.cls.includes('strong') ? 17 : 7, L = t.side === 'left' ? x - t.w : x, box: Box = [L, y - (two ? 2 : pad), L + t.w, y + (two ? 46 : pad)];
  if (band && w / hgt < .8 && t.act > 4 && (box[1] < band[0] * hgt - 6 || box[3] > band[1] * hgt + 2)) return false; if (taken.some(q => q[0] < box[2] + 3 && q[2] + 3 > box[0] && q[1] < box[3] && q[3] > box[1])) return false; taken.push(box); t.el.style.transform = `translate(${clamp(x, 0, w).toFixed(1)}px,${y.toFixed(1)}px)`; return true;
}
/** Names over one still picture. */
export function stillLabels(st: Store) {
  let now = 0; const defs = names(st, () => now);
  return (box: HTMLElement, T: number, w: number, hgt: number, camera: PerspectiveCamera, anchors?: Anchor[], band?: Band) => { now = T; const taken: Box[] = []; box.replaceChildren(); for (const d of defs) { const a = d.act === Math.floor(T) && T > d.from && T < d.to ? anchors?.find(q => q.name === d.name) : undefined; if (!a || !d.text()) continue; const el = h('span', { class: `tag on ${d.side} ${d.cls}` }, d.text()); box.append(el); if (!put({ ...d, el, w: el.offsetWidth }, a, w, hgt, camera, taken, band)) el.remove(); } };
}
export function labels(st: Store) {
  let now = 0; const tags: Tag[] = names(st, () => now).map(d => { const el = h('span', { class: `tag ${d.side} ${d.cls}` }, d.text()); document.querySelector<HTMLElement>(`#${d.id} .labels`)!.append(el); return { ...d, el, on: false, w: 0 }; });
  const measure = () => tags.forEach(t => { t.w = t.el.offsetWidth; }); void document.fonts.ready.then(measure); addEventListener('resize', () => { retell(); measure(); });
  const retell = () => { let any = false; tags.forEach(t => { const s = t.text(); if (s !== t.el.textContent) { t.el.textContent = s; any = true; } }); if (any) measure(); };
  st.on('recipe', retell); st.on('unit', retell); for (const f of [feeds.search, feeds.city, feeds.colour, feeds.proof]) (f as Feed<unknown>).on(retell);
  return (T: number, w: number, hgt: number, camera: PerspectiveCamera, anchors?: Anchor[], band?: Band) => { const taken: Box[] = [], act = Math.floor(T), turn = (now > 7.565) !== (T > 7.565); now = T; if (turn) retell();
    for (const t of tags) { const a = t.act === act && T > t.from && T < t.to ? anchors?.find(q => q.name === t.name) : undefined, on = !!a && !!t.text() && put(t, a, w, hgt, camera, taken, band); if (on !== t.on) { t.on = on; t.el.classList.toggle('on', on); } } };
}
