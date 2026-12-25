import './style.css';
import { Engine } from './core/engine.ts';
import { Store } from './store.ts';
import { places } from './page/places.ts';
import { stills } from './page/stills.ts';
import { lightWords, verdict } from './page/words.ts';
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
  try { await (await load()).mount(el, st); } catch (e) { console.error(id, e); (el.querySelector('.copy') ?? el).append(h('p', { class: 'error' }, 'This part could not load in your browser. The rest of the page still works, and reloading may help.')); }
}
/** The scenes, by page time. A scene that covers two sections carries the camera across the join. */
const SCENES = (stage: Stage, st: Store): Slot[] => [
  { from: 0, to: 2, make: async () => (await import('./world/acts/roof.ts')).roof(stage, st) },
  { from: 2, to: 3, melt: .07, dive: .8, make: async () => (await import('./world/acts/coat.ts')).coat(stage, st) },
  { from: 3, to: 4, melt: .06, dive: .9, make: async () => (await import('./world/acts/grains.ts')).grains(stage, st) },
  { from: 4, to: 6, make: async () => (await import('./world/acts/eggs.ts')).eggWall(stage, st) },
  { from: 6, to: 7, make: async () => (await import('./world/acts/world.ts')).world(stage) },
  { from: 7, to: 8, melt: .07, dive: .7, make: async () => (await import('./world/acts/city.ts')).city(stage) },
  { from: 8, to: 11, melt: .09, dive: .12, make: async () => (await import('./world/acts/studio.ts')).studio(stage) },
];
/** Dark words on light scenes. */
const inked = (T: number, flood = 0) => T > 1.965 && T < 2.03 || T > 2.93 && T < 4.8 && (T > 4 || flood < .55) || T >= 6.985;

async function makeStage(still: boolean): Promise<Stage | null> {
  if (query.has('flat') || !document.createElement('canvas').getContext('webgl2')) return null;
  const small = Math.min(innerWidth, innerHeight) < 600 || matchMedia('(pointer: coarse)').matches, tier = (query.get('q') ?? (small ? 'light' : 'full')) as 'full' | 'light';
  try { const { Stage } = await import('./world/stage.ts'), c = $('world-canvas') as HTMLCanvasElement, stage = new Stage(c, tier, still); stage.manual = still || query.has('shot'); stage.resize(innerWidth, c.clientHeight || innerHeight); return stage; } catch (e) { console.info('No 3D here, showing pictures instead.', e); return null; }
}
async function start() {
  const st = new Store(await Engine.start()), nav = places(); Object.assign(window, { coldshell: st }); // handy for demos and tests
  st.on('result', () => verdict(st)); st.on('unit', () => verdict(st)); const openRecipe = mountRecipe($('recipe'), st);
  const still = calm.matches, first = makeStage(still); await st.full(); const restoreAir = lightWords(st), stage = await first; feeds.live = !!stage && !still; if (stage) stage.add(...SCENES(stage, st));
  addEventListener('hashchange', () => st.followLink());

  const target = location.hash.slice(1); let tl: Timeline | null = null;
  const parts = { shell: () => import('./sections/shell.ts'), spectrum: () => import('./sections/spectrum.ts'), search: () => import('./sections/search.ts'), world: () => import('./sections/world.ts'), city: () => import('./sections/city.ts'), colour: () => import('./sections/colour.ts'), proof: () => import('./sections/proof.ts') };
  const loaded = Promise.all(Object.entries(parts).map(([id, load]) => section(id, load, st)));
  /** Goes to the moment in a section where its first words stand. */
  const go = (id: string, instant = false) => { const i = index(id), at = +(sections[i].querySelector<HTMLElement>('.panel')?.dataset.at ?? 0); if (tl) tl.go(i, id === 'light' ? 0 : at, instant || Math.abs(tl.T - i) > 1.5); else sections[i].scrollIntoView(); };
  document.addEventListener('click', e => {
    if ((e.target as Element).closest?.('[data-design]')) { openRecipe(); return; }
    const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[href^="#"]'), id = a?.hash.slice(1); if (!id || index(id) < 0) return;
    e.preventDefault(); document.querySelectorAll('dialog').forEach(d => d.close()); history.replaceState(null, '', a!.hash); go(id); if (!a!.closest('.top, #index, #ruler')) return; sections[index(id)].tabIndex = -1; sections[index(id)].focus({ preventScroll: true });
  });
  const tone = (ink: boolean) => document.body.classList.toggle('tone-ink', ink);

  if (!stage || still) {
    tone(true); const pics = stills(sections, stage, st); if (stage) { const fit = () => { stage.resize(innerWidth, innerHeight); pics.redraw(); }; addEventListener('resize', fit); for (const e of ['film', 'scene', 'result'] as const) st.on(e, pics.redraw); fit(); }
    const watch = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { const i = sections.indexOf(e.target as HTMLElement); nav.current(sections[i].id); if (i > 3) restoreAir(); } }), { rootMargin: '-45% 0px -50%' }); sections.forEach(q => watch.observe(q));
    if (index(target) > 0) go(target); return;
  }

  // ---------- the moving page
  let opened = false, idle = false; const makeRoom = () => { const sheet = document.body.classList.contains('sheet-open'), on = innerWidth > 1020 && sheet; if (sheet !== opened) { opened = sheet; later(); if (idle) warm(); } stage.side = on ? Math.min(.32, 350 / innerWidth) : 0; stage.under = sheet && innerWidth < 700 ? 1 : 0; stage.wake(); };
  /** The slow sections start early, in story order, but never while the reader is mixing a paint: that needs the solver first. */
  const warm = () => { const at = sections.findIndex(q => q.id === document.body.dataset.at); dispatchEvent(new CustomEvent('coldshell-warm', { detail: at > 0 && at < 6 && !opened })); };  new MutationObserver(makeRoom).observe(document.body, { attributeFilter: ['class'] });
  const [{ Timeline }, { labels, panelAt }] = await Promise.all([import('./world/timeline.ts'), import('./page/labels.ts')]);
  tl = new Timeline(stage, sections, () => false); const time = tl, name = labels(st), pin = () => time.words(); let wide = innerWidth;
  const resize = () => { const h2 = $('backdrop').clientHeight; if (innerWidth === wide && Math.abs(h2 - stage.moment.h) < 2) return; const T = time.T; wide = innerWidth; stage.resize(innerWidth, h2); time.hold(T); }; addEventListener('resize', resize);
  let due = 0; const later = () => { due ||= requestAnimationFrame(() => { due = 0; pin(); }); }; for (const q of document.querySelectorAll('main .sky-type, main .copy')) new MutationObserver(later).observe(q, { subtree: true, childList: true, characterData: true });
  const airy = document.querySelector<HTMLElement>('#air .panel')!;
  stage.onframe = (m, L, act) => { time.place(L.wordAt); if (m.T > 3 && m.T < 4) { tone(inked(m.T, stage.floodedBy)); time.drown(airy, stage.floodedBy >= .55); } name(m.T, m.w, m.h, act.camera, act.labels, stage.zone(Math.floor(m.T), panelAt(m.T))); nav.metres(m.T >= 4.9 && m.T < 5.99 || m.T >= 7.1 ? null : L.metres); if (!document.body.classList.contains('drawn')) document.body.classList.add('drawn'); };
  time.ontime = T => tone(inked(T, stage.floodedBy)); time.onsection = i => { document.body.dataset.at = sections[i].id; idle = true; warm(); document.body.classList.toggle('covered', i > 9); nav.current(sections[i].id); if (i > 3) restoreAir(); };
  window.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; aimX = e.clientX / innerWidth * 2 - 1; aimY = e.clientY / innerHeight * 2 - 1; if (!drift) drift = requestAnimationFrame(follow); }, { passive: true }); let aimX = 0, aimY = 0, drift = 0;
  const follow = () => { const m = stage.moment; m.mx += (aimX - m.mx) * .06; m.my += (aimY - m.my) * .06; stage.wake(); drift = Math.abs(aimX - m.mx) + Math.abs(aimY - m.my) > .002 ? requestAnimationFrame(follow) : 0; };
  // a press or a pointer over an egg or an hour of the year says what it is
  const tip = h('div', { id: 'hover', role: 'status' }); document.body.append(tip); let tipping = 0, last: PointerEvent | null = null;
  const point = () => { tipping = 0; const e = last!, over = (e.target as Element)?.closest?.('button, a, input, label, aside, dialog, .top, .list'), q = over ? null : stage.act?.hover?.(e.clientX, e.clientY); tip.classList.toggle('on', !!q); if (!q) return;
    tip.replaceChildren(...q.text.map((t, i) => i || q.text.length < 2 ? h('div', {}, t) : h('b', {}, t))); const w = tip.offsetWidth, k = tip.offsetHeight; tip.style.transform = `translate(${Math.max(8, Math.min(innerWidth - w - 8, q.x - w / 2)).toFixed(0)}px,${Math.max(70, q.y - k).toFixed(0)}px)`; };
  for (const n of ['pointermove', 'pointerup'] as const) window.addEventListener(n, (e: PointerEvent) => { if (n === 'pointermove' && e.pointerType !== 'mouse') return; last = e; tipping ||= requestAnimationFrame(point); }, { passive: true }); addEventListener('scroll', () => tip.classList.remove('on'), { passive: true });
  document.addEventListener('visibilitychange', () => { stage.hidden = document.hidden; if (!document.hidden) stage.wake(); });

  const pause = $('pause') as HTMLButtonElement, bars = s('path', { fill: 'currentColor' }); pause.append(s('svg', { viewBox: '0 0 20 20', width: 18, height: 18, 'aria-hidden': 'true' }, bars)); pause.hidden = false;
  const hush = (on: boolean) => { stage.paused = feeds.paused = on; bars.setAttribute('d', on ? 'M5 2.5v15l13-7.5z' : 'M4 3h4.5v14H4zM11.5 3H16v14h-4.5z'); pause.setAttribute('aria-label', on ? 'Play the background motion' : 'Pause the background motion'); stage.wake(); }; hush(false); pause.addEventListener('click', () => hush(!stage.paused));
  calm.addEventListener('change', () => location.reload());

  if (index(target) > 0) go(target, true); // sections above a link's target grow while they load, so stay on it until the reader moves
  if (index(target) > 4) { const keep = new ResizeObserver(() => { time.layout(); go(target, true); }), free = () => { keep.disconnect(); clearTimeout(end); for (const e of ['wheel', 'touchstart', 'keydown', 'pointerdown']) removeEventListener(e, free); }, end = setTimeout(free, 15000); keep.observe(document.body); for (const e of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(e, free, { passive: true }); }
  await document.fonts.ready; time.layout(); await stage.ready(time.T); stage.wake();
  Object.assign(window, { coldshellStage: { stage, tl: time, ready: (T: number) => stage.ready(T), seek(T: number, clock = 3) { const i = Math.floor(T); scrollTo({ top: time.yAt(i, T - i), behavior: 'instant' }); time.settle(); stage.moment.clock = clock; stage.step(0); stage.step(0); return time.T; } }, ready: true });
  if (!query.has('shot')) void stage.warmUp(); await loaded;
}
start().catch(e => { console.error(e); document.body.classList.add('failed'); $('verdict').textContent = 'The solver could not start.'; $('verdict-sub').textContent = e instanceof TypeError || /^Could not load/.test(e?.message) ? 'A data file did not load. Check your connection and reload the page.' : 'Coldshell needs WebAssembly and web workers. Try a recent version of Chrome, Edge, Firefox or Safari.'; });
