import { Engine } from './core/engine.ts';
import { NOON_GAP, Store } from './store.ts';
import { h } from './ui/dom.ts';
import { mountRecipe } from './ui/recipe.ts';

const $ = (id: string) => document.getElementById(id)!;
/** A section that fails says so in place and leaves the rest of the lab working. */
async function section(id: string, load: () => Promise<{ mount(el: HTMLElement, st: Store): void | Promise<void> }>, st: Store) {
  const el = $(id);
  try { await (await load()).mount(el, st); } catch (e) { console.error(id, e); el.append(h('p', { class: 'error' }, 'This part could not load in your browser. The rest of the lab still works; reloading may help.')); }
}
/** The headline is a prediction, so in sun it is a range: the model's figure, and that figure less the gap measured on real paint at noon. */
function verdict(st: Store) {
  const { w } = st.scene, d = st.result.surfaceC - w.airC, sun = w.sun > 0, r = st.recipe, n = (c: number) => +(st.unit === 'F' ? c * 1.8 : c).toFixed(0), exact = st.delta(Math.abs(d));
  const main = [...r.fillers].sort((a, b) => b.share - a.share)[0], name = main.id === 'calcite' && main.share > 0 ? 'Eggshell paint' : 'This paint';
  const low = n(-d - NOON_GAP), high = n(-d), where = sun ? '' : ' tonight', u = `\u00a0°${st.unit}`;
  $('verdict').textContent = d >= 1 ? `${name} would run ${n(d)}${u} hotter than the air${where}.`
    : d > (sun ? -2 : -.5) ? `${name} would sit close to the air temperature${where}.`
    : sun ? `${name} could stay ${low >= 1 ? `${low}\u00a0to\u00a0${high}` : `up to ${high}`}${u} colder than the air${where}.` : `${name} could get ${high}${u} colder than the air${where}.`;
  const flip = d + NOON_GAP;
  $('verdict-note').textContent = `A prediction. We have not made this paint yet. The model says ${+exact.replace(/[^\d.]/g, '') === 0 ? 'the same as the air' : `${exact} ${d < 0 ? 'colder' : 'hotter'}`} on a clear ${sun ? 'noon' : 'night'} at ${st.temp(w.airC, 0)}.${!sun || d >= 0 ? '' : ` A real cooling film ran about ${n(NOON_GAP)}${u} warmer than that${n(flip) >= 1 ? `, which would put this roof about ${n(flip)}${u} hotter than the air` : ''}.`}`;
  if (!st.film) return;
  const { toRoof, solarAbs } = st.film, p = (v: number) => `${Math.round(v * 100)}%`;
  $('verdict-sub').textContent = d <= (sun ? -2 : -.5) ? sun ? 'In full noon sun. Made from waste shell, and tested in a simulator that runs right here.' : 'Heat escapes through a clear, dry sky. Made from waste shell, and tested in a simulator that runs right here.'
    : !sun ? 'Heat escapes only through a clear, dry sky. Try the summer noon weather to test the paint in sunlight.'
    : r.air === 0 && toRoof > .08 ? 'With no air pockets, light slips between the grains. Try putting the air back.'
    : toRoof > .08 && toRoof > solarAbs / 2 ? `It lets ${p(toRoof)} of sunlight through to the roof. Try more filler or a thicker coat.`
    : w.waterMm > 40 && solarAbs < .08 ? 'Moist air blocks the heat on its way to space. Try drier weather.'
    : r.fillers.some(f => (f.id === 'iron' || f.id === 'rutile') && f.share > 0) ? `It keeps ${p(1 - st.film.rSolar)} of the sunlight. Try less pigment and more eggshell.` : `It keeps ${p(1 - st.film.rSolar)} of the sunlight. Try cleaner shell or a thicker coat.`;
}
/** Sections above a link's target grow while they load. Stay on the target until the page settles or the reader moves. */
function hold(id: string) {
  const go = () => $(id).scrollIntoView({ behavior: 'instant' as ScrollBehavior }), ro = new ResizeObserver(go), stop = new AbortController();
  const end = () => { ro.disconnect(); stop.abort(); };
  document.querySelectorAll('main > section').forEach(s => ro.observe(s)); setTimeout(end, 8000);
  for (const e of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(e, end, { signal: stop.signal, passive: true });
}
async function start() {
  const st = new Store(await Engine.start());
  st.on('result', () => verdict(st)); st.on('unit', () => verdict(st));
  const openRecipe = mountRecipe($('recipe'), st);
  await st.full();
  void section('stage', () => import('./sections/light.ts'), st);
  const parts = { shell: () => import('./sections/shell.ts'), spectrum: () => import('./sections/spectrum.ts'), search: () => import('./sections/search.ts'), world: () => import('./sections/world.ts'), city: () => import('./sections/city.ts'), colour: () => import('./sections/colour.ts'), proof: () => import('./sections/proof.ts') };
  const target = location.hash.slice(1);
  for (const [id, load] of Object.entries(parts)) void section(id, load, st);
  if (target in parts) hold(target);
  $('footer').append(h('div', { class: 'last' }, h('h2', {}, 'Now make your own.'), h('p', { class: 'lede' }, 'Change the shell, the grains and the thickness. Everything on this page answers.'), h('button', { type: 'button', class: 'btn solid', 'data-design': true }, 'Design your paint')), h('p', {}, 'Coldshell is a simulation built for the Future Materials Innovation Challenge 2026. No paint was made or tested. Built with AI assistance, disclosed in the repository. ', h('a', { href: 'https://github.com/JoshuaT1105/coldshell' }, 'Code, sources and checks on GitHub')));
  addEventListener('hashchange', () => st.followLink());
  document.addEventListener('click', e => { if ((e.target as Element).closest?.('[data-design]')) { openRecipe(); return; } const id = (e.target as Element).closest?.<HTMLAnchorElement>('a[href^="#"]')?.hash.slice(1); if (id && (id === 'light' || id in parts)) { document.querySelectorAll('dialog').forEach(d => d.close()); hold(id); } });
  const links = [...document.querySelectorAll<HTMLAnchorElement>('.top nav a')];
  const mid = new Set<Element>();
  const seen = new IntersectionObserver(es => {
    es.forEach(e => e.isIntersecting ? mid.add(e.target) : mid.delete(e.target)); const now = [...document.querySelectorAll('main > section')].filter(s => mid.has(s)).pop(); if (!now) return;
    links.forEach(a => { if (a.hash !== `#${now.id}`) a.removeAttribute('aria-current'); else if (!a.hasAttribute('aria-current')) { a.setAttribute('aria-current', 'true'); a.parentElement!.scrollTo({ left: a.offsetLeft - a.parentElement!.offsetLeft - 60 }); } });
  }, { rootMargin: '-45% 0px -50%' });
  document.querySelectorAll('main > section').forEach(s => seen.observe(s));
  (window as unknown as { coldshell: Store }).coldshell = st; // handy for demos and tests
}
start().catch(e => { console.error(e); document.body.classList.add('failed'); $('verdict').textContent = 'The solver could not start.'; $('verdict-sub').textContent = e instanceof TypeError || /^Could not load/.test(e?.message) ? 'A data file did not load. Check your connection and reload the page.' : 'Coldshell needs WebAssembly and web workers. Try a recent version of Chrome, Edge, Firefox or Safari.'; });
