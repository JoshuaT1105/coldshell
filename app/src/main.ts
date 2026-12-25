import './style.css';
import { Engine } from './core/engine.ts';
import { Store } from './store.ts';
import { stills } from './page/stills.ts';
import { lightWords, verdict } from './page/words.ts';
import { beside as lowWindow } from './page/zones.ts';
import { h, s } from './ui/dom.ts';
import { feeds } from './world/feeds.ts';
import { mountRecipe } from './ui/recipe.ts';
import type { Slot, Stage } from './world/stage.ts';
import type { Timeline } from './world/timeline.ts';

const $ = (id: string) => document.getElementById(id)!, query = new URLSearchParams(location.search), calm = matchMedia('(prefers-reduced-motion: reduce)');
const sections = [...document.querySelectorAll<HTMLElement>('main > section')], index = (id: string) => sections.findIndex(q => q.id === id);
/** A section that fails says so in place and leaves the rest of the page working. */
async function section(id: string, load: () => Promise<{ mount(el: HTMLElement, st: Store): void | Promise<void> }>, st: Store) {
  const el = $(id);
  try { await (await load()).mount(el, st); } catch (e) { console.error(id, e); const t = el.querySelector('h2'); if (t && !t.textContent) t.textContent = 'This part of the page could not load.'; (el.querySelector('.copy') ?? el).append(h('p', { class: 'error' }, 'The rest of the page still works, and reloading may help.')); }
}
/** The three moving parts of the page, by page time: into the paint (0 to 5), the Earth (6 to 7) and the year (7 to 8). Search (5), Colour, Proof and the end (8 to 11) are flat and have no scene. */
const SCENES = (stage: Stage, st: Store): Slot[] => [
  { from: 0, to: 2, make: async () => (await import('./world/acts/roof.ts')).roof(stage, st) },
  { from: 2, to: 3, melt: .07, dive: .8, make: async () => (await import('./world/acts/coat.ts')).coat(stage, st) },
  { from: 3, to: 4, melt: .06, dive: .9, make: async () => (await import('./world/acts/grains.ts')).grains(stage, st) },
  { from: 4, to: 5, make: async () => (await import('./world/acts/eggs.ts')).eggWall(stage, st) },
  { from: 6, to: 7, make: async () => (await import('./world/acts/world.ts')).world(stage) },
  { from: 7, to: 8, melt: .07, dive: .7, make: async () => (await import('./world/acts/city.ts')).city(stage) },
];
/** Which link of the top bar a section belongs to. */
const LINK: Record<string, string> = { light: 'light', spectrum: 'light', coat: 'light', air: 'light', shell: 'shell', search: 'search', world: 'world', city: 'city', colour: '', proof: 'proof', end: 'proof' };

async function makeStage(still: boolean): Promise<Stage | null> {
  if (query.has('flat') || !document.createElement('canvas').getContext('webgl2')) return null;
  const small = Math.min(innerWidth, innerHeight) < 600 || matchMedia('(pointer: coarse)').matches, tier = (query.get('q') ?? (small ? 'light' : 'full')) as 'full' | 'light';
  try { const { Stage } = await import('./world/stage.ts'), c = $('world-canvas') as HTMLCanvasElement, stage = new Stage(c, tier, still); stage.manual = still || query.has('shot'); stage.resize(innerWidth, c.clientHeight || innerHeight); return stage; } catch (e) { console.info('No 3D here, showing pictures instead.', e); return null; }
}
async function start() {
  const st = new Store(await Engine.start()); Object.assign(window, { coldshell: st }); // handy for demos and tests
  st.on('result', () => verdict(st)); st.on('unit', () => verdict(st)); const openRecipe = mountRecipe($('recipe'), st);
  const still = calm.matches, first = makeStage(still); await st.full(); const restoreAir = lightWords(st), stage = await first; feeds.live = !!stage && !still; if (stage) stage.add(...SCENES(stage, st));

  const links = [...document.querySelectorAll<HTMLAnchorElement>('.top nav a')], here = (id: string) => links.forEach(a => { if (a.hash !== `#${LINK[id]}`) a.removeAttribute('aria-current'); else if (!a.hasAttribute('aria-current')) { a.setAttribute('aria-current', 'true'); a.parentElement!.scrollTo({ left: a.offsetLeft - a.parentElement!.offsetLeft - 60 }); } });
  const target = location.hash.slice(1); let tl: Timeline | null = null;
  const parts = { shell: () => import('./sections/shell.ts'), spectrum: () => import('./sections/spectrum.ts'), search: () => import('./sections/search.ts'), world: () => import('./sections/world.ts'), city: () => import('./sections/city.ts'), colour: () => import('./sections/colour.ts'), proof: () => import('./sections/proof.ts') };
  const loaded = Promise.all(Object.entries(parts).map(([id, load]) => section(id, load, st)));
  /** Goes to the moment in a section where its first words stand. */
  const go = (id: string, instant = false) => { const i = index(id), at = +(sections[i].querySelector<HTMLElement>('.panel')?.dataset.at ?? 0); if (tl) tl.go(i, at, instant || Math.abs(tl.T - i) > 1.5); else sections[i].scrollIntoView(); };
  addEventListener('hashchange', () => { const id = location.hash.slice(1); if (index(id) >= 0) go(id); else if (st.followLink()) openRecipe(); });
  document.addEventListener('click', e => {
    if ((e.target as Element).closest?.('[data-design]')) { openRecipe(); return; }
    const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[href^="#"]'), id = a?.hash.slice(1); if (!id || index(id) < 0) return;
    e.preventDefault(); document.querySelectorAll('dialog').forEach(d => d.close()); history.replaceState(null, '', a!.hash); go(id); sections[index(id)].tabIndex = -1; sections[index(id)].focus({ preventScroll: true });
  });

  if (!stage || still) {
    const pics = stills(sections, stage, st); if (stage) { const fit = () => { stage.resize(innerWidth, innerHeight); pics.redraw(); }; addEventListener('resize', fit); for (const e of ['film', 'scene', 'result'] as const) st.on(e, pics.redraw); fit(); }
    const watch = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { const i = sections.indexOf(e.target as HTMLElement); here(sections[i].id); if (i > 3) restoreAir(); } }), { rootMargin: '-45% 0px -50%' }); sections.forEach(q => watch.observe(q));
    if (index(target) > 0) go(target); calm.addEventListener('change', () => location.reload()); return;
  }

  // ---------- the moving page
  let opened = false, idle = false;
  /** The open recipe takes a strip on the right, or the lower half of a phone. The words and the picture move out of its way. */
  const makeRoom = () => { const sheet = document.body.classList.contains('sheet-open'), beside = innerWidth > 1020 && sheet; if (sheet !== opened) { opened = sheet; if (idle) warm(); } later(); stage.side = beside ? 404 / innerWidth : lowWindow() ? -.5 : 0; stage.under = sheet && innerWidth < 621 ? .54 : 0; stage.wake(); };
  /** The slow sections start early, in story order, but never while the reader is mixing a paint: that needs the solver first. */
  const warm = () => { const at = index(document.body.dataset.at ?? ''); dispatchEvent(new CustomEvent('coldshell-warm', { detail: at > 3 && at < 6 && !opened })); };
  const [{ Timeline }, { labels }] = await Promise.all([import('./world/timeline.ts'), import('./page/labels.ts')]);
  tl = new Timeline(stage, sections); const time = tl, name = labels(st, sections); let wide = innerWidth, due = 0; const later = () => { due ||= requestAnimationFrame(() => { due = 0; time.words(); }); };
  let sheet = false; new MutationObserver(() => { const now = document.body.classList.contains('sheet-open'); if (now !== sheet) { sheet = now; makeRoom(); } }).observe(document.body, { attributeFilter: ['class'] });
  const resize = () => { const high = $('backdrop').clientHeight; if (innerWidth === wide && Math.abs(high - stage.moment.h) < 2) return; const T = time.T; wide = innerWidth; stage.resize(innerWidth, high); makeRoom(); time.hold(T); }; addEventListener('resize', resize); makeRoom();
  const grown = new ResizeObserver(later); document.querySelectorAll('.panel > *').forEach(q => grown.observe(q));

  // dark words on pale pictures, pale words on dark ones; without its air the paint turns dark under the first words of that section too
  const airy = document.querySelector<HTMLElement>('#air .panel')!;
  stage.onframe = (m, _, act) => { if (m.T > 3 && m.T < 4) airy.toggleAttribute('data-wet', stage.floodedBy > .5); name(m.T, m.w, m.h, act.camera, act.labels); if (!document.body.classList.contains('drawn')) document.body.classList.add('drawn'); };
  stage.onwait = on => document.body.classList.toggle('waiting', on);
  time.ontime = () => { document.body.classList.toggle('covered', stage.covered); document.body.classList.toggle('under', time.low); }; time.onmiddle = i => here(sections[i].id);
  time.onsection = i => { document.body.dataset.at = sections[i].id; idle = true; warm(); void stage.warmUp(); if (i > 3) restoreAir(); };
  window.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || stage.covered) return; aimX = e.clientX / innerWidth * 2 - 1; aimY = e.clientY / innerHeight * 2 - 1; if (!drift) drift = requestAnimationFrame(follow); }, { passive: true }); let aimX = 0, aimY = 0, drift = 0;
  const follow = () => { const m = stage.moment; m.mx += (aimX - m.mx) * .06; m.my += (aimY - m.my) * .06; if (!stage.covered) stage.wake(); drift = Math.abs(aimX - m.mx) + Math.abs(aimY - m.my) > .002 ? requestAnimationFrame(follow) : 0; };
  // a press or a pointer over something in the picture says what it is
  const tip = h('div', { id: 'hover', role: 'status' }); document.body.append(tip); let tipping = 0, last: PointerEvent | null = null;
  const point = () => { tipping = 0; const e = last!, over = stage.covered || (e.target as Element)?.closest?.('button, a, input, label, aside, dialog, .top, .list, .flat'), q = over ? null : stage.act?.hover?.(e.clientX, e.clientY); tip.classList.toggle('on', !!q); if (!q) return;
    tip.replaceChildren(...q.text.map((t, i) => i || q.text.length < 2 ? h('div', {}, t) : h('b', {}, t))); const w = tip.offsetWidth, k = tip.offsetHeight; tip.style.transform = `translate(${Math.max(8, Math.min(innerWidth - w - 8, q.x - w / 2)).toFixed(0)}px,${Math.max(70, q.y - k).toFixed(0)}px)`; };
  for (const n of ['pointermove', 'pointerup'] as const) window.addEventListener(n, (e: PointerEvent) => { if (n === 'pointermove' && e.pointerType !== 'mouse') return; last = e; tipping ||= requestAnimationFrame(point); }, { passive: true }); addEventListener('scroll', () => tip.classList.remove('on'), { passive: true });
  document.addEventListener('visibilitychange', () => { stage.hidden = document.hidden; if (!document.hidden) stage.wake(); });

  const pause = $('pause') as HTMLButtonElement, bars = s('path', { fill: 'currentColor' }); pause.append(s('svg', { viewBox: '0 0 20 20', width: 18, height: 18, 'aria-hidden': 'true' }, bars)); pause.hidden = false;
  const hush = (on: boolean) => { stage.paused = feeds.paused = on; bars.setAttribute('d', on ? 'M5 2.5v15l13-7.5z' : 'M4 3h4.5v14H4zM11.5 3H16v14h-4.5z'); pause.setAttribute('aria-label', on ? 'Play the background motion' : 'Pause the background motion'); stage.wake(); }; hush(false); pause.addEventListener('click', () => hush(!stage.paused));
  calm.addEventListener('change', () => location.reload());

  if (index(target) > 0) go(target, true);
  if (index(target) > 0) { // sections above a link's target grow while they load, so stay on it until the reader moves
    const keep = new ResizeObserver(() => { time.layout(); go(target, true); }), free = () => { keep.disconnect(); clearTimeout(end); for (const e of ['wheel', 'touchstart', 'keydown', 'pointerdown']) removeEventListener(e, free); }, end = setTimeout(free, 15000); keep.observe(document.body); for (const e of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(e, free, { passive: true }); }
  await document.fonts.ready; time.layout(); await stage.ready(stage.moment.T); stage.wake();
  Object.assign(window, { coldshellStage: { stage, tl: time, ready: (T: number) => stage.ready(T), seek(T: number, clock = 3) { const i = Math.floor(T); scrollTo({ top: Math.ceil(time.yAt(i, T - i)), behavior: 'instant' }); time.settle(); stage.moment.clock = clock; stage.step(0); stage.step(0); return time.T; } }, ready: true });
  await loaded;
}
start().catch(e => { console.error(e); document.body.classList.add('failed'); $('verdict').textContent = 'The solver could not start.'; $('verdict-sub').textContent = e instanceof TypeError || /^Could not load/.test(e?.message) ? 'A data file did not load. Check your connection and reload the page.' : 'Coldshell needs WebAssembly and web workers. Try a recent version of Chrome, Edge, Firefox or Safari.'; });
