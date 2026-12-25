import { airOf, pvcOf, type FillerId, type Recipe } from '../core/types.ts';
import { DEFAULT, SCENES, encode, type Store } from '../store.ts';
import { h, segmented, slider } from './dom.ts';

export const FILLERS: Record<FillerId, { name: string; color: string; hint: string }> = {
  calcite: { name: 'Eggshell', color: '#d9ab85', hint: 'Shell that has been washed and ground to a powder' },
  glass: { name: 'Waste glass', color: '#5fae9b', hint: 'Ground window or bottle glass' },
  barite: { name: 'Barium sulfate', color: '#8d9bc4', hint: 'A white powder used in record-setting lab paints' },
  rutile: { name: 'Titanium dioxide', color: '#0d1b3d', hint: 'The pigment in ordinary white paint' },
  iron: { name: 'Iron oxide', color: '#b23a1d', hint: 'Rust red. It soaks up blue light' },
};
export const MAX_PVC = 0.8;
export const PRESETS: { id: string; name: string; r: Partial<Recipe> & { mix: Partial<Record<FillerId, [number, number, number]>> } }[] = [
  { id: 'egg', name: 'Eggshell', r: { mix: { calcite: [.6, .7, 1.6] }, thickness: 400 } },
  { id: 'white', name: 'Ordinary white paint', r: { mix: { rutile: [.2, .25, 1.4] }, thickness: 200 } },
  { id: 'lab', name: 'Barium sulfate lab paint', r: { mix: { barite: [.6, .513, 1.375] }, thickness: 400, air: .438, impurityK: 1e-9 } },
  { id: 'glass', name: 'Eggshell and glass', r: { mix: { calcite: [.35, .6, 1.6], glass: [.25, 1.2, 1.6] }, thickness: 400 } },
];
export function fromPreset(p: (typeof PRESETS)[number]['r']): Recipe {
  const { mix, ...rest } = p, r = { ...structuredClone(DEFAULT), ...rest };
  r.fillers.forEach(f => { const m = mix[f.id]; f.share = m ? m[0] : 0; if (m) { f.d50 = m[1]; f.sigma = m[2]; } });
  return r;
}
/** A brushed coat dries to roughly 50 to 100 µm. */
export const coats = (um: number) => Math.max(1, Math.round(um / 75));
const coatsText = (t: number) => { const n = coats(t); return `About ${n} brushed ${n === 1 ? 'coat' : 'coats'}`; };
/** A thickness in millimetres, without trailing noughts. */
export const mm = (um: number) => `${+(um / 1000).toFixed(3)} mm`;
const pct = (v: number) => `${Math.round(v * 100)}%`, um = (v: number) => v < 10 ? `${v.toFixed(2)} µm` : `${Math.round(v)} µm`;

export function mountRecipe(el: HTMLElement, st: Store) {
  const edit = (fn: (r: Recipe) => void, live: boolean) => { const r = structuredClone(st.recipe); fn(r); st.setRecipe(r, live); };
  const get = (id: FillerId, r = st.recipe) => r.fillers.find(f => f.id === id)!;
  const sync: (() => void)[] = [];

  // the drawer is not modal: the page behind it stays live, so each change can be watched
  let opener: HTMLElement | null = null;
  const open = (o: boolean) => { el.classList.toggle('open', o); document.body.classList.toggle('sheet-open', o); el.inert = !o; openers(); if (!o) { opener?.focus({ preventScroll: true }); opener = null; } };
  const now = h('b', { class: 'now num' }), done = h('button', { type: 'button', class: 'btn solid small', onclick: () => open(false) }, 'Done');
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.defaultPrevented && el.classList.contains('open') && !document.querySelector('dialog[open]')) open(false); });
  const openers = () => document.querySelectorAll<HTMLElement>('[data-design]').forEach(b => { b.setAttribute('aria-controls', el.id); b.setAttribute('aria-expanded', String(el.classList.contains('open'))); });

  const preset = h('select', { id: 'preset', 'aria-label': 'Start from a recipe', onchange: () => { const p = PRESETS.find(q => q.id === preset.value); if (p) st.setRecipe(fromPreset(p.r)); } }, h('option', { value: '' }, 'Your own recipe'), ...PRESETS.map(p => h('option', { value: p.id }, p.name)));
  sync.push(() => { const k = encode(st.recipe); preset.value = PRESETS.find(p => encode(fromPreset(p.r)) === k)?.id ?? ''; });

  const val = { d: h('dd'), r: h('dd'), p: h('dd'), e: h('dd') };
  const powerName = h('dt'), side = h('dt');
  const read = h('dl', { class: 'read' }, h('div', {}, val.d, side), h('div', {}, val.r, h('dt', {}, 'of sunlight sent back')), h('div', {}, val.e, h('dt', {}, 'heat given off, where 100% is perfect')), h('div', {}, val.p, powerName));
  const scene = segmented('Weather', SCENES.map(q => ({ id: q.id, name: q.name })), st.scene.id, id => st.setScene(SCENES.find(q => q.id === id)!));
  const unit = segmented('Temperature unit', [{ id: 'C', name: '°C' }, { id: 'F', name: '°F' }], st.unit, u => st.setUnit(u as 'C' | 'F'));

  const share = (id: FillerId) => {
    const s = slider({ id: `share-${id}`, label: FILLERS[id].name, min: 0, max: MAX_PVC, step: .01, value: get(id).share, fmt: pct, color: FILLERS[id].color, hint: FILLERS[id].hint,
      on: (v, live) => { const rest = pvcOf(st.recipe) - get(id).share; const c = Math.min(v, MAX_PVC - rest); edit(r => { get(id, r).share = c; }, live); if (c < v) s.set(c); if (s.hint) s.hint.textContent = c < v ? `All the powders together stop at ${pct(MAX_PVC)}. Lower another one first.` : FILLERS[id].hint; } });
    sync.push(() => s.set(get(id).share)); return s.el;
  };
  const size = (id: FillerId) => {
    const s = slider({ id: `size-${id}`, label: `${FILLERS[id].name} grain size`, min: .1, max: 8, log: true, value: get(id).d50, fmt: um, hint: '1 µm is a thousandth of a millimetre', color: FILLERS[id].color, on: (v, live) => edit(r => { get(id, r).d50 = v; }, live) });
    sync.push(() => { s.set(get(id).d50); s.el.hidden = get(id).share <= 0; }); return s.el;
  };
  const thick = slider({ id: 'thickness', label: 'Thickness when dry', min: 50, max: 800, step: 5, value: st.recipe.thickness, fmt: mm, hint: ' ', on: (v, live) => edit(r => { r.thickness = v; }, live) });
  sync.push(() => { thick.set(st.recipe.thickness); thick.hint!.textContent = coatsText(st.recipe.thickness); });
  const binder = h('p', { class: 'note' }); sync.push(() => { binder.textContent = `The other ${pct(1 - pvcOf(st.recipe))} of the solid paint is acrylic binder, the glue that holds it together. The dried paint also holds ${pct(airOf(st.recipe))} air.${pvcOf(st.recipe) > .53 ? ' With more than about half powder, paint scrubs off more easily.' : ''}`; });
  const air = slider({ id: 'air', label: 'Trapped air', min: 0, max: .6, step: .01, value: airOf(st.recipe), fmt: pct, hint: 'Set from a trend measured on dry lab paints', on: (v, live) => edit(r => { r.air = v; }, live) });
  sync.push(() => air.set(airOf(st.recipe)));
  const imp = slider({ id: 'impurity', label: 'Shell colour', min: 1e-9, max: 1e-4, log: true, value: st.recipe.impurityK, fmt: v => v < 3e-9 ? 'pure white' : v < 5e-7 ? 'clean white' : v < 8e-6 ? 'lightly tinted' : 'brown', hint: 'Protein and pigment left in the shell soak up light', on: (v, live) => edit(r => { r.impurityK = v; }, live) });
  sync.push(() => { imp.set(Math.max(1e-9, st.recipe.impurityK)); });
  const roof = slider({ id: 'substrate', label: 'Sunlight the bare roof sends back', min: 0, max: .9, step: .01, value: st.recipe.substrate, fmt: pct, on: (v, live) => edit(r => { r.substrate = v; }, live) });
  sync.push(() => roof.set(st.recipe.substrate));
  const badLink = h('p', { class: 'error', role: 'status', hidden: true }); let first = true;
  sync.push(() => { badLink.hidden = !st.badLink; badLink.textContent = st.badLink ? 'That recipe link is damaged, so it was not used.' : ''; if (!first) st.badLink = false; first = false; });
  const share_ = h('button', { type: 'button', class: 'btn', onclick: async () => { const u = `${location.href.split('#')[0]}#r-${encode(st.recipe)}`; try { await navigator.clipboard.writeText(u); share_.textContent = 'Link copied'; } catch { history.replaceState(null, '', u); share_.textContent = 'Link is in the address bar'; } setTimeout(() => { share_.textContent = 'Copy link to this recipe'; }, 2500); } }, 'Copy link to this recipe');

  el.append(h('div', { class: 'head' }, h('h2', {}, 'Your paint'), now, done), badLink, preset, read, share('calcite'), size('calcite'), thick.el, h('div', { class: 'weather' }, h('b', { 'aria-hidden': 'true' }, 'Weather'), scene.el),
    h('details', {}, h('summary', {}, 'Mix in something else'), share('glass'), size('glass'), share('barite'), size('barite'), share('rutile'), size('rutile'), share('iron'), size('iron'), binder),
    h('details', {}, h('summary', {}, 'Air, shell colour and roof'), air.el, imp.el, roof.el),
    h('div', { class: 'ends' }, unit.el, share_));
  open(false); if (st.badLink) open(true);
  const show = () => {
    const d = st.result.surfaceC - st.scene.w.airC, z = +(Math.abs(d) * (st.unit === 'F' ? 1.8 : 1)).toFixed(1) === 0, n = st.delta(Math.abs(d)), t = z ? 'as warm as the air' : `${n} ${d > 0 ? 'hotter' : 'colder'}`;
    val.d.textContent = n; side.textContent = `${z ? 'difference from the air' : d > 0 ? 'hotter than the air' : 'colder than the air'}, in the model`; const w = Math.round(st.result.power); val.p.textContent = `${Math.abs(w)}\u00a0W/m²`; powerName.textContent = `${w < 0 ? 'heating' : 'cooling'} power, when the roof is as warm as the air`;
    if (st.film) { val.r.textContent = `${(st.film.rSolar * 100).toFixed(1)}%`; val.e.textContent = pct(st.film.window); }
    now.textContent = z ? 'As warm as the air' : `${t} than the air`; openers();
    // once the recipe has been changed, the button in the top bar carries its result
    const top = document.querySelector<HTMLElement>('.top [data-design]'); if (top) top.replaceChildren(...(encode(st.recipe) === encode(DEFAULT) ? ['Design your paint'] : [h('span', { class: 'yours' }, 'Your paint: '), t]));
  };
  const all = () => sync.forEach(f => f());
  st.on('recipe', all); st.on('result', show); st.on('film', show); st.on('unit', () => { unit.set(st.unit); show(); }); st.on('scene', () => scene.set(st.scene.id)); all();
  return () => { if (el.classList.contains('open')) { open(false); return; } opener = document.activeElement as HTMLElement; open(true); requestAnimationFrame(() => { preset.focus({ preventScroll: true }); if (document.activeElement !== preset) requestAnimationFrame(() => preset.focus({ preventScroll: true })); }); };
}
