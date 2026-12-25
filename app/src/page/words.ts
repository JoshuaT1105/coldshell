/** The words of the first half, written from the solver's own results, so a bad recipe, a night sky or Fahrenheit all read true. */
import { airOf } from '../core/types.ts';
import { encode, NOON_GAP, type Store } from '../store.ts';
import { closer, h, segmented } from '../ui/dom.ts';
import { heat, hundred } from '../sections/light-photons.ts';

export const slot = (section: string, name: string) => document.querySelector<HTMLElement>(`#${section} [data-slot="${name}"]`)!;
const put = (e: HTMLElement, t: string) => { if (e.textContent !== t) e.textContent = t; };

/** The headline is a prediction, so in sun it is a range: the model's figure, and that figure less the gap measured on real paint at noon. */
export function verdict(st: Store) {
  const $ = (id: string) => document.getElementById(id)!;
  const { w } = st.scene, d = st.result.surfaceC - w.airC, sun = w.sun > 0, r = st.recipe, n = (c: number) => +(st.unit === 'F' ? c * 1.8 : c).toFixed(0), exact = st.delta(Math.abs(d));
  const main = [...r.fillers].sort((a, b) => b.share - a.share)[0], name = main.id === 'calcite' && main.share > 0 ? 'Eggshell paint' : 'This paint';
  const low = n(-d - NOON_GAP), high = n(-d), where = sun ? '' : ' tonight', u = `\u00a0°${st.unit}`;
  put($('verdict'), d >= 1 ? `${name} would run ${n(d)}${u} hotter than the air${where}.`
    : d > (sun ? -2 : -.5) ? `${name} would sit close to the air temperature${where}.`
    : sun ? `${name} could stay ${low >= 1 ? `${low}\u00a0to\u00a0${high}` : `up to ${high}`}${u} colder than the air${where}.` : `${name} could get ${high}${u} colder than the air${where}.`);
  const flip = d + NOON_GAP;
  put($('verdict-note'), `A prediction for an insulated roof${main.id === 'calcite' && main.share > 0 ? ' and clean, white shell' : ''}. We have not made this paint. The model says ${+exact.replace(/[^\d.]/g, '') === 0 ? 'the same as the air' : `${exact} ${d < 0 ? 'colder' : 'hotter'}`} on a clear ${sun ? 'noon' : 'night'} at ${st.temp(w.airC, 0)}.${!sun || d >= 0 ? '' : ` A real cooling film ran about ${n(NOON_GAP)}${u} warmer than that${n(flip) >= 1 ? `, which would put this roof about ${n(flip)}${u} hotter than the air` : ''}.`}`);
  if (!st.film) return;
  const { toRoof, solarAbs } = st.film, p = (v: number) => `${Math.round(v * 100)}%`;
  put($('verdict-sub'), d <= (sun ? -2 : -.5) ? sun ? `In full noon sun${main.id === 'calcite' && main.share > 0 ? ', painted with waste eggshell' : ''}. So says a simulator that runs right here.` : 'Heat escapes through a clear, dry sky. So says a simulator that runs right here.'
    : !sun ? 'Heat escapes only through a clear, dry sky. Try the summer noon weather to test the paint in sunlight.'
    : r.air === 0 && toRoof > .08 ? 'With no air pockets, light slips between the grains. Try putting the air back.'
    : toRoof > .08 && toRoof > solarAbs / 2 ? `It lets ${p(toRoof)} of sunlight through to the roof. Try more filler or a thicker coat.`
    : w.waterMm > 40 && solarAbs < .08 ? 'Moist air blocks the heat on its way to space. Try drier weather.'
    : r.fillers.some(f => (f.id === 'iron' || f.id === 'rutile') && f.share > 0) ? `It keeps ${p(1 - st.film.rSolar)} of the sunlight. Try less pigment and more eggshell.` : `It keeps ${p(1 - st.film.rSolar)} of the sunlight. Try cleaner shell or a thicker coat.`);
}

/** The coat and the air inside it. Returns a function that puts the air back once the reader has moved on. */
export function lightWords(st: Store) {
  const how = closer('How these pictures are made', [
    h('p', {}, 'Every scene on this page is drawn live in your browser from the same recipe. Change the recipe and the pictures change with it.'),
    h('p', {}, 'In the block of paint, each gold thread is one ray of sunlight followed through the paint by our solver. A hundred rays stand for all sunlight, from violet to the invisible infrared. The fainter threads are extra rays. Paint is drawn darker where less sunlight reaches.'),
    h('p', {}, 'Inside the paint, the grains follow the recipe’s size range in simplified shapes, packed so that solid and air fill their true shares. The gold lines there are an illustration: they bounce off the grains you see. The count of 100 rays always comes from the solver.'),
    h('p', {}, 'The egg on the first roof is drawn larger than life, and the floating pieces of roof are not to scale. The paint and the sky are drawn far thicker and closer than they are. The pink lines are heat, one line for about 11 W/m², and they pass where the real sky lets heat through.'),
  ], 'How these pictures are made');
  slot('coat', 'acts').append(how.button); document.body.append(how.sheet);
  let kept: number | null = null, taken = false, other = { key: '', n: 0, d: 0 }, wait = 0; const mark = () => `${encode(st.recipe)}|${st.scene.id}`;
  const noAir = () => airOf(st.recipe) < .005;
  const air = (v: 'in' | 'out') => { const r = structuredClone(st.recipe); if (v === 'out') { kept = r.air === 0 ? null : r.air; r.air = 0; taken = true; } else { r.air = kept; taken = false; } st.setRecipe(r); };
  const seg = segmented('Air pockets', [{ id: 'in', name: 'Air in' }, { id: 'out', name: 'Air out' }], 'in', v => air(v as 'in' | 'out')); slot('air', 'acts').append(seg.el);
  const words = () => {
    const hq = heat(st), day = hq.sun > 0, n = hundred(st.film).leave, d = st.result.surfaceC - st.scene.w.airC, out = noAir(), known = other.key === mark() && !st.coarse, dry = st.recipe.fillers.some(f => f.id === 'calcite' && f.share > 0) ? 'a grain of shell' : 'a grain', small = known && Math.abs(other.n - n) < 2;
    put(slot('coat', 'title'), day ? `${n} of 100 rays bounce back out.` : 'At night, it only loses heat.');
    put(slot('coat', 'lede'), day ? `This is the coat cut open, on its clay tile. The gold threads are sunlight, traced through the paint by our solver.${100 - n > 0 ? ` The other ${100 - n} ${100 - n === 1 ? 'ends' : 'end'} as heat.` : ''}` : `The paint sends out ${Math.round(hq.up)} W/m² of heat, and the sky sends ${Math.round(hq.down)} back.`);
    put(slot('air', 'title'), !day ? 'Trapped air works by day.' : small ? 'Air matters little here.' : out ? 'This paint holds no air.' : 'The secret is trapped air.');
    put(slot('air', 'lede'), !day ? 'Air pockets send sunlight back. Try the summer noon weather.' : small ? `About ${n} of 100 rays leave this recipe either way.`
      : out ? `Clear binder fills every gap between the grains. Put the air back and light bounces again${known ? `, ${other.n} rays in 100` : ''}.` : `You are inside the paint. Light bounces wherever ${dry} meets a pocket of air.`);
    // the second beat: the same paint with its pockets filled, whoever filled them
    const bare = out ? { n, d } : known ? other : null, side = (v: number) => `${st.delta(Math.abs(v))} ${v > 0 ? 'hotter' : 'colder'} than the air`;
    put(slot('air', 'without'), !day ? bare && Math.abs(bare.d - (out && known ? other.d : d)) < 1 ? 'At night, air hardly matters.' : 'Trapped air helps by day.' : small ? 'Without air, little changes.' : !bare || bare.d > 0 ? 'Without air, it fails.' : 'Without air, less light bounces.');
    put(slot('air', 'without-text'), !bare ? 'Fill the pockets with clear binder and light slips straight through.' : !day ? `With the pockets filled, the model puts this roof ${side(bare.d)}.` : small ? `With the pockets filled, about ${bare.n} of 100 rays still bounce back.` : `Fill the pockets with clear binder and light slips straight through. Only ${bare.n} of 100 rays bounce back, and the model puts the roof ${side(bare.d)}.`);
  };
  // what the same recipe does with its air pockets, and without them
  const compare = () => { clearTimeout(wait); words(); if (st.coarse || other.key === mark()) return; wait = window.setTimeout(async () => {
    const r = structuredClone(st.recipe), key = mark(), w = st.scene.w; r.air = noAir() ? null : 0;
    try { const [f, [t]] = await Promise.all([st.engine.solve(r), st.engine.weather(r, [w])]); if (key === mark()) { other = { key, n: hundred(f).leave, d: t.surfaceC - w.airC }; words(); } } catch (e) { console.error('light', e); }
  }, 250); };
  st.on('recipe', () => seg.set(noAir() ? 'out' : 'in')); st.on('film', compare); st.on('scene', compare); for (const e of ['result', 'unit'] as const) st.on(e, words); seg.set(noAir() ? 'out' : 'in'); compare();
  return () => { if (taken) air('in'); };
}
