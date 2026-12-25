/** Small names that hold on to things in the scene. */
import { Vector3, type PerspectiveCamera } from 'three';
import type { Store } from '../store.ts';
import { h } from '../ui/dom.ts';
import { feeds, type Feed } from '../world/feeds.ts';
import { clamp } from '../world/kit.ts';

interface Anchor { name: string; at: Vector3; on?: boolean }
interface Tag { act: number; name: string; el: HTMLElement; from: number; to: number; text: () => string; side: 'left' | 'right' | 'mid'; on: boolean; w: number }
export function labels(st: Store) {
  let now = 0;
  const box = (id: string) => document.querySelector<HTMLElement>(`#${id} .labels`)!, mm = () => `${+(st.recipe.thickness / 1000).toFixed(2)} mm`, tags: Tag[] = [], P = new Vector3();
  const tag = (id: string, act: number, name: string, from: number, to: number, side: Tag['side'], text: () => string, cls = '') => { const el = h('span', { class: `tag ${side} ${cls}` }, text()); box(id).append(el); tags.push({ act, name, el, from, to, text, side, on: false, w: 0 }); };
  tag('spectrum', 1, 'sky', 1.2, 1.76, 'right', () => 'Clear sky', 'wide'); tag('spectrum', 1, 'paint', 1.08, 1.76, 'right', () => innerWidth < 700 ? 'Paint' : `Paint, ${mm()}`); tag('spectrum', 1, 'clay', 1.08, 1.76, 'right', () => 'Clay tiles'); tag('spectrum', 1, 'deck', 1.08, 1.76, 'right', () => 'Roof boards'); tag('spectrum', 1, 'gap', 1.5, 1.74, 'left', () => 'The gap');
  tag('coat', 2, 'paint', 2.2, 2.7, 'left', () => `Paint, ${mm()} thick`); tag('coat', 2, 'tile', 2.2, 2.7, 'left', () => 'Clay tile');
  tag('search', 5, 'tin', 5.16, 5.83, 'mid', () => 'Ordinary white paint'); tag('search', 5, 'match', 5.6, 5.83, 'mid', () => feeds.search.value?.match?.name ?? 'Eggshell paint', 'strong'); tag('search', 5, 'mine', 5.6, 5.83, 'mid', () => 'Your paint'); tag('search', 5, 'save', 5.68, 5.83, 'mid', () => feeds.search.value?.match?.text ?? '', 'strong');
  tag('search', 5, 'less', 5.2, 5.83, 'right', () => feeds.search.value?.axis === 'mass' ? 'Lighter' : 'Less carbon', 'bare'); tag('search', 5, 'more', 5.2, 5.83, 'left', () => feeds.search.value?.axis === 'mass' ? 'Heavier' : 'More carbon', 'bare'); tag('search', 5, 'cool', 5.16, 5.83, 'right', () => 'More cooling', 'bare'); tag('search', 5, 'round', 5.16, 5.5, 'left', () => `Round ${feeds.search.value?.round ?? 1}`, 'bare');
  const yr = (k: 0 | 1) => { const c = feeds.city.value, y = now > 7.58 ? c?.b ?? c?.a : c?.a, n = y ? y.cold[k].toLocaleString('en-US') : ''; return innerWidth < 700 ? `${k ? 'Dark roof' : 'This paint'}` : k ? `Dark roof, colder than the air for ${n} hours` : `This paint, colder than the air for ${n} of 8,760 hours`; };
  tag('city', 7, 'dark', 7.24, 7.84, 'mid', () => yr(1), 'strong'); tag('city', 7, 'mine', 7.24, 7.84, 'mid', () => yr(0), 'strong pill'); tag('city', 7, 'air', 7.24, 7.84, 'right', () => 'Air temperature', 'bare'); (['January', 'April', 'July', 'October'] as const).forEach((q, i) => tag('city', 7, `m${3 * i}`, 7.2, 7.84, 'mid', () => q, 'bare'));
  tag('colour', 8, 'w0', 8.2, 8.66, 'mid', () => feeds.colour.value?.plainText ?? '', 'two'); tag('colour', 8, 'w1', 8.2, 8.66, 'mid', () => feeds.colour.value?.smartText ?? '', 'two');
  tag('proof', 9, 'measured', 9.1, 9.5, 'right', () => 'Measured'); tag('proof', 9, 'ours', 9.1, 9.5, 'right', () => 'Our model', 'blue'); tag('proof', 9, 'textbook', 9.1, 9.5, 'right', () => 'Textbook'); tag('proof', 9, 'calcite', 9.1, 9.5, 'mid', () => innerWidth < 700 ? 'Calcite' : 'Calcite, the mineral in shell'); tag('proof', 9, 'barite', 9.1, 9.5, 'mid', () => 'Barite');
  const measure = () => tags.forEach(t => { t.w = t.el.offsetWidth; }); void document.fonts.ready.then(measure);
  const retell = () => { let any = false; tags.forEach(t => { const s = t.text(); if (s !== t.el.textContent) { t.el.textContent = s; any = true; } }); if (any) measure(); };
  st.on('recipe', retell); st.on('unit', retell); for (const f of [feeds.search, feeds.city, feeds.colour, feeds.proof]) (f as Feed<unknown>).on(retell);
  return (T: number, w: number, hgt: number, camera: PerspectiveCamera, anchors?: Anchor[]) => { const act = Math.floor(T); if ((now > 7.58) !== (T > 7.58)) { now = T; retell(); } now = T; for (const t of tags) {
    const a = t.act === act && T > t.from && T < t.to ? anchors?.find(q => q.name === t.name) : undefined; let on = !!a, x = 0, y = 0;
    if (a) { P.copy(a.at).project(camera); x = (P.x * .5 + .5) * w; y = (.5 - P.y * .5) * hgt; on = a.on !== false && P.z < 1 && x > (w < 700 ? 4 : w * (act < 5 ? .3 : .36)) && x > (t.side === 'left' ? t.w : 0) && x < w - 30 && y > 70 && y < hgt - 60; }
    if (t.side === 'right') x = Math.min(x, w - t.w - 8); if (t.side === 'mid') x = clamp(x - t.w / 2, 8, w - t.w - 8); if (on !== t.on) { t.on = on; t.el.classList.toggle('on', on); } if (on) t.el.style.transform = `translate(${clamp(x, 0, w).toFixed(1)}px,${y.toFixed(1)}px)`; } };
}
