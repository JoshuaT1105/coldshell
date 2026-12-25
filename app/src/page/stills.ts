/** The page without motion. Each panel gets one full picture of its own scene, drawn from the live recipe where 3D is available and
 *  taken from a finished picture where it is not. */
import { h } from '../ui/dom.ts';
import { DEFAULT, encode, type Store } from '../store.ts';
import { feeds, type Feed } from '../world/feeds.ts';
import type { Stage } from '../world/stage.ts';
import { zones } from './zones.ts';

export function stills(sections: HTMLElement[], stage: Stage | null, st: Store) {
  document.body.classList.add('still'); if (!stage) document.body.classList.add('plates'); const seen = new Set<HTMLCanvasElement>(), at = new Map<HTMLCanvasElement, number>(), names = new Map<HTMLCanvasElement, HTMLElement>(); let pick: typeof import('./labels.ts').panelAt = () => 0, name: ReturnType<typeof import('./labels.ts').stillLabels> | null = null; if (stage) void import('./labels.ts').then(q => { pick = q.panelAt; name = q.stillLabels(st); void draw(); }); let busy = false, again = false;
  sections.forEach((s, i) => s.querySelectorAll<HTMLElement>('.panel').forEach((p, k) => { const file = `${import.meta.env.BASE_URL}stills/${s.id}${k ? `-${k + 1}` : ''}`; p.prepend(h('picture', {}, h('source', { media: '(max-aspect-ratio: 4/5)', srcset: `${file}-tall.webp` }), h('img', { class: 'plate', alt: '', loading: i ? 'lazy' : 'eager', src: `${file}.webp` }))); if (!stage) return; const c = h('canvas', { class: 'plate', 'aria-hidden': 'true' }); p.querySelector('picture')!.after(c); at.set(c, i + +p.dataset.at!); const box = h('div', { class: 'labels', 'aria-hidden': 'true' }); c.after(box); names.set(c, box); }));
  if (!stage) owned(sections, st);
  const draw = async () => {
    if (!stage) return; if (busy) { again = true; return; } busy = true;
    do { again = false; stage.zones = zones(sections); for (const c of [...seen]) { const T = at.get(c)!; try { await stage.ready(T); } catch { continue; } stage.moment.T = T; stage.step(0); stage.step(0); if (T > 3 && T < 3.43) { const p = c.closest<HTMLElement>('.panel')!; if (stage.floodedBy > .5) delete p.dataset.tone; else p.dataset.tone = 'ink'; } const src = stage.renderer.domElement; c.width = src.width; c.height = src.height; c.getContext('2d')!.drawImage(src, 0, 0); c.classList.add('on'); name?.(names.get(c)!, T, stage.moment.w, stage.moment.h, stage.act!.camera, stage.act!.labels, stage.zone(Math.floor(T), pick(T))); } } while (again); busy = false;
  };
  const io = new IntersectionObserver(es => { for (const e of es) { const c = e.target as HTMLCanvasElement; if (e.isIntersecting) seen.add(c); else seen.delete(c); } void draw(); }, { rootMargin: '30%' }); at.forEach((_, c) => io.observe(c));
  let timer = 0; const redraw = () => { clearTimeout(timer); timer = window.setTimeout(() => void draw(), 260); };
  let round = -1; feeds.search.on(p => { if (!p.running || p.round !== round) redraw(); round = p.round; }); for (const f of [feeds.world, feeds.city, feeds.colour, feeds.proof]) (f as Feed<unknown>).on(redraw); return { redraw };
}
/** A finished picture cannot follow the reader's changes, so it says what it shows as soon as the two differ. */
function owned(sections: HTMLElement[], st: Store) {
  const first = encode(DEFAULT), notes = new Map<string, HTMLElement[]>();
  for (const s of sections) notes.set(s.id, [...s.querySelectorAll<HTMLElement>('.panel')].map(p => { const n = h('p', { class: 'shows', hidden: true }); (p.querySelector('.copy') ?? p).append(n); if (s.id === 'light') p.querySelector('.fine')!.after(n); return n; }));
  const put = (id: string, k: number, on: boolean, text: string) => { const n = notes.get(id)?.[k]; if (!n) return; n.hidden = !on; n.textContent = on ? text : ''; };
  const tell = () => {
    const other = encode(st.recipe) !== first, noon = st.scene.id === 'noon', c = feeds.colour.value, y = feeds.city.value, q = feeds.search.value;
    for (const id of ['light', 'spectrum', 'coat', 'air']) for (const k of [0, 1]) put(id, k, other || !noon, 'The picture shows our starting paint at summer noon.');
    put('shell', 0, other, 'The picture shows our starting paint.');
    for (const k of [0, 1]) put('search', k, other || !q || q.running, 'The picture shows a finished search.');
    put('city', 0, other || (!!y?.a && y.a.name !== 'Phoenix'), 'The picture shows our starting paint in Phoenix.'); put('city', 1, other || (!!y?.b && y.b.name !== 'London'), 'The picture shows our starting paint in London.');
    put('colour', 0, other || !noon || (!!c && c.hex !== '#b85c3c'), 'The picture shows terracotta on our starting paint at summer noon.');
  };
  tell(); for (const e of ['recipe', 'scene'] as const) st.on(e, tell); for (const f of [feeds.search, feeds.city, feeds.colour]) (f as Feed<unknown>).on(tell);
}
