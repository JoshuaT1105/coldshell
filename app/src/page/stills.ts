/** The page without motion. Each panel gets one full picture of its own scene, drawn from the live recipe where 3D is available and
 *  taken from a finished picture where it is not. */
import { h } from '../ui/dom.ts';
import type { Stage } from '../world/stage.ts';
import { zones } from './zones.ts';

export function stills(sections: HTMLElement[], stage: Stage | null) {
  document.body.classList.add('still'); if (!stage) document.body.classList.add('plates'); const seen = new Set<HTMLCanvasElement>(), at = new Map<HTMLCanvasElement, number>(); let busy = false, again = false;
  sections.forEach((s, i) => s.querySelectorAll<HTMLElement>('.panel').forEach((p, k) => { const file = `${import.meta.env.BASE_URL}stills/${s.id}${k ? `-${k + 1}` : ''}`; p.prepend(h('picture', {}, h('source', { media: '(max-aspect-ratio: 4/5)', srcset: `${file}-tall.webp` }), h('img', { class: 'plate', alt: '', loading: i ? 'lazy' : 'eager', src: `${file}.webp` }))); if (!stage) return; const c = h('canvas', { class: 'plate', 'aria-hidden': 'true' }); p.querySelector('picture')!.after(c); at.set(c, i + +p.dataset.at!); }));
  const draw = async () => {
    if (!stage) return; if (busy) { again = true; return; } busy = true;
    do { again = false; stage.zones = zones(sections); for (const c of [...seen]) { const T = at.get(c)!; try { await stage.ready(T); } catch { continue; } stage.moment.T = T; stage.step(0); stage.step(0); const src = stage.renderer.domElement; c.width = src.width; c.height = src.height; c.getContext('2d')!.drawImage(src, 0, 0); c.classList.add('on'); } } while (again); busy = false;
  };
  const io = new IntersectionObserver(es => { for (const e of es) { const c = e.target as HTMLCanvasElement; if (e.isIntersecting) seen.add(c); else seen.delete(c); } void draw(); }, { rootMargin: '30%' }); at.forEach((_, c) => io.observe(c));
  let timer = 0; return { redraw: () => { clearTimeout(timer); timer = window.setTimeout(() => void draw(), 260); } };
}
