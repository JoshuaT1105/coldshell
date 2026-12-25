/** Small names that hold on to things in the scene. */
import { Vector3, type PerspectiveCamera } from 'three';
import type { Store } from '../store.ts';
import { h } from '../ui/dom.ts';
import { clamp } from '../world/kit.ts';

interface Anchor { name: string; at: Vector3 }
interface Tag { act: number; name: string; el: HTMLElement; from: number; to: number; text: () => string; side: 'left' | 'right'; on: boolean; w: number }
export function labels(st: Store) {
  const box = (id: string) => document.querySelector<HTMLElement>(`#${id} .labels`)!, mm = () => `${+(st.recipe.thickness / 1000).toFixed(2)} mm`, tags: Tag[] = [], P = new Vector3();
  const tag = (id: string, act: number, name: string, from: number, to: number, side: Tag['side'], text: () => string, cls = '') => { const el = h('span', { class: `tag ${side} ${cls}` }, text()); box(id).append(el); tags.push({ act, name, el, from, to, text, side, on: false, w: 0 }); };
  tag('spectrum', 1, 'sky', 1.2, 1.76, 'right', () => 'Clear sky', 'wide'); tag('spectrum', 1, 'paint', 1.08, 1.76, 'right', () => innerWidth < 700 ? 'Paint' : `Paint, ${mm()}`); tag('spectrum', 1, 'clay', 1.08, 1.76, 'right', () => 'Clay tiles'); tag('spectrum', 1, 'deck', 1.08, 1.76, 'right', () => 'Roof boards'); tag('spectrum', 1, 'gap', 1.5, 1.74, 'left', () => 'The gap');
  tag('coat', 2, 'paint', 2.2, 2.7, 'left', () => `Paint, ${mm()} thick`); tag('coat', 2, 'tile', 2.2, 2.7, 'left', () => 'Clay tile');
  const measure = () => tags.forEach(t => { t.w = t.el.offsetWidth; }); void document.fonts.ready.then(measure);
  st.on('recipe', () => { tags.forEach(t => { t.el.textContent = t.text(); }); measure(); });
  return (T: number, w: number, hgt: number, camera: PerspectiveCamera, anchors?: Anchor[]) => { const act = Math.floor(T); for (const t of tags) {
    const a = t.act === act && T > t.from && T < t.to ? anchors?.find(q => q.name === t.name) : undefined; let on = !!a, x = 0, y = 0;
    if (a) { P.copy(a.at).project(camera); x = (P.x * .5 + .5) * w; y = (.5 - P.y * .5) * hgt; on = P.z < 1 && x > (w < 700 ? 4 : w * .3) && x > (t.side === 'left' ? t.w : 0) && x < w - 30 && y > 70 && y < hgt - 60; }
    if (t.side === 'right') x = Math.min(x, w - t.w - 8); if (on !== t.on) { t.on = on; t.el.classList.toggle('on', on); } if (on) t.el.style.transform = `translate(${clamp(x, 0, w).toFixed(1)}px,${y.toFixed(1)}px)`; } };
}
