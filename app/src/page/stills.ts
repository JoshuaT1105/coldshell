/** The page without motion. Where 3D is available, each block of words of the moving parts stands over one still picture of its own
 *  scene, drawn from the live recipe. Where it is not, a finished picture follows the words. World and City bring a live flat
 *  picture of their own (see sections/world.ts and city.ts), and the flat sections are the same as on the moving page. */
import { h } from '../ui/dom.ts';
import { DEFAULT, encode, type Store } from '../store.ts';
import type { Stage } from '../world/stage.ts';
import { zones } from './zones.ts';

/** The sections whose pictures come from the 3D scenes. */
const DRAWN = ['light', 'spectrum', 'coat', 'air', 'shell'];
export function stills(sections: HTMLElement[], stage: Stage | null, st: Store) {
  document.body.classList.add('still'); if (!stage) { document.body.classList.add('plates'); plates(sections, st); return { redraw() {} }; }
  const seen = new Set<HTMLCanvasElement>(), at = new Map<HTMLCanvasElement, number>(), names = new Map<HTMLCanvasElement, HTMLElement>(); let name: ReturnType<typeof import('./labels.ts').stillLabels> | null = null, busy = false, again = false;
  sections.forEach((s, i) => { if (DRAWN.includes(s.id)) s.querySelectorAll<HTMLElement>('.panel').forEach(p => { const c = h('canvas', { class: 'plate', 'aria-hidden': 'true' }), box = h('div', { class: 'labels', 'aria-hidden': 'true' }); p.prepend(c, box); at.set(c, i + +p.dataset.at!); names.set(c, box); }); });
  const draw = async () => {
    if (busy) { again = true; return; } busy = true;
    do { again = false; stage.free = zones(sections, stage.moment.h); for (const c of [...seen]) { const T = at.get(c)!, p = c.closest<HTMLElement>('.panel')!; try { await stage.ready(T); } catch { continue; } stage.moment.T = T; stage.step(0); stage.step(0);
      if (T > 3 && T < 3.45) p.toggleAttribute('data-wet', stage.floodedBy > .5); const src = stage.renderer.domElement; c.width = src.width; c.height = src.height; c.getContext('2d')!.drawImage(src, 0, 0); c.classList.add('on'); name?.(names.get(c)!, T, stage.moment.w, stage.moment.h, stage.act!.camera, stage.act!.labels); } } while (again); busy = false;
  };
  void import('./labels.ts').then(q => { name = q.stillLabels(st); void draw(); });
  const io = new IntersectionObserver(es => { for (const e of es) { const c = e.target as HTMLCanvasElement; if (e.isIntersecting) seen.add(c); else seen.delete(c); } void draw(); }, { rootMargin: '30%' }); at.forEach((_, c) => io.observe(c));
  let timer = 0; return { redraw() { clearTimeout(timer); timer = window.setTimeout(() => void draw(), 260); } };
}
/** Finished pictures, from public/stills. They cannot follow the reader's changes, so each says what it shows as soon as the two differ. */
function plates(sections: HTMLElement[], st: Store) {
  const notes: [id: string, note: HTMLElement][] = [];
  for (const s of sections) if (DRAWN.includes(s.id)) s.querySelectorAll<HTMLElement>('.panel').forEach((p, k) => { const file = `${import.meta.env.BASE_URL}stills/${s.id}${k ? `-${k + 1}` : ''}`, note = h('p', { class: 'fine shows', hidden: true });
    p.querySelector('.copy')!.append(note); notes.push([s.id, note]); p.append(h('picture', {}, h('source', { media: '(max-aspect-ratio: 4/5)', srcset: `${file}-tall.webp` }), h('img', { class: 'plate', alt: '', loading: s.id === 'light' ? 'eager' : 'lazy', src: `${file}.webp` }))); });
  const first = encode(DEFAULT), tell = () => { const other = encode(st.recipe) !== first, noon = st.scene.id === 'noon'; for (const [id, n] of notes) { const on = other || !noon && id !== 'shell'; n.hidden = !on; n.textContent = on ? id === 'shell' ? 'The picture shows our starting paint.' : 'The picture shows our starting paint at summer noon.' : ''; } };
  tell(); for (const e of ['recipe', 'scene'] as const) st.on(e, tell);
}
