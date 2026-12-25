/** The words of the first part of the page, written from the solver's own results, so a bad recipe, a night sky or Fahrenheit all read true. */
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
  const main = [...r.fillers].sort((a, b) => b.share - a.share)[0], egg = main.id === 'calcite' && main.share > 0, name = egg ? 'Eggshell paint' : 'This paint';
  const low = n(-d - NOON_GAP), high = n(-d), where = sun ? '' : ' tonight', u = `\u00a0°${st.unit}`;
  put($('verdict'), d >= 1 ? `${name} would make a roof ${n(d)}${u} hotter than the air${where}.`
    : d > (sun ? -2 : -.5) ? `${name} would keep a roof about as warm as the air${where}.` : `${name} could keep a roof colder than the air${where}.`);
  const flip = d + NOON_GAP;
  put($('verdict-note'), `This is a prediction for an insulated roof${egg ? ` and ${r.impurityK < 5e-7 ? 'clean, white' : r.impurityK < 8e-6 ? 'lightly tinted' : 'brown'} shell` : ''}. We have not made this paint yet. The model says ${+exact.replace(/[^\d.]/g, '') === 0 ? 'the roof matches the air' : `${exact} ${d < 0 ? 'colder' : 'hotter'}`} on a clear ${sun ? 'noon' : 'night'} at ${st.temp(w.airC, 0)}.${!sun || d >= 0 ? '' : ` When another lab tested a different white coating outdoors, it was about ${n(NOON_GAP)}${u} warmer than our model says.${n(flip) >= 1 ? ` The same gap would put this roof about ${n(flip)}${u} hotter than the air.` : ''}`}`);
  if (!st.film) return;
  const { toRoof, solarAbs } = st.film, p = (v: number) => `${Math.round(v * 100)}%`;
  put($('verdict-sub'), d <= (sun ? -2 : -.5) ? sun ? `By ${low >= 1 ? `${low}\u00a0to\u00a0${high}` : `up to ${high}`}${u} in full noon sun, according to a computer model that runs in your browser.` : `By about ${high}${u}, because heat escapes through a clear, dry sky. The number comes from a computer model that runs in your browser.`
    : !sun ? 'At night a roof cools by losing heat to a clear, dry sky. Pick the summer noon weather to test the paint in sunlight.'
    : r.air === 0 && toRoof > .08 ? 'This recipe has no air pockets, so light slips between the grains. Try putting the air back.'
    : toRoof > .08 && toRoof > solarAbs / 2 ? `It lets ${p(toRoof)} of sunlight through to the roof. Try more filler or a thicker coat.`
    : w.waterMm > 40 && solarAbs < .08 ? 'Moist air blocks the heat on its way to space. Try drier weather.'
    : r.fillers.some(f => (f.id === 'iron' || f.id === 'rutile') && f.share > 0) ? `It soaks up ${p(1 - st.film.rSolar)} of the sunlight. Try less pigment and more eggshell.` : `It soaks up ${p(1 - st.film.rSolar)} of the sunlight. Try cleaner shell or a thicker coat.`);
}

/** The coat and the air inside it. Returns a function that puts the air back once the reader has moved on. */
export function lightWords(st: Store) {
  const how = closer('How we drew these pictures', [
    h('p', {}, 'Your browser draws every picture on this page from the same recipe. Change the recipe and the pictures change with it.'),
    h('h3', {}, 'The paint, cut open'),
    h('p', {}, 'Each gold line is one ray of sunlight, followed through the paint by the model. A hundred rays stand for all sunlight, from violet to the infrared that we cannot see. On a phone we draw half of them. The paint is drawn darker where less sunlight reaches it.'),
    h('h3', {}, 'Inside the paint'),
    h('p', {}, 'The grains follow the size range in the recipe. We drew them in simple shapes and packed them so that solid and air fill their true shares. The gold lines here only illustrate the idea: they bounce off the grains you see. In the picture without air we drew the warm roof tile much closer than it is. The count of 100 rays always comes from the model.'),
    h('h3', {}, 'The roof and the sky'),
    h('p', {}, 'The pieces of roof are not to scale. We drew the paint far thicker than it is and the sky far closer. The pink lines are heat, one line for about 11 W/m², and they pass where the real sky lets heat through.'),
  ], 'How we drew these pictures');
  slot('coat', 'acts').append(how.button); document.body.append(how.sheet);
  let kept: number | null = null, /** the recipe without its air, as this switch made it: any other change since then is the reader's own and stays */ taken = '', other = { key: '', n: 0, d: 0 }, wait = 0; const mark = () => `${encode(st.recipe)}|${st.scene.id}`;
  const noAir = () => airOf(st.recipe) < .005;
  const air = (v: 'in' | 'out') => { const r = structuredClone(st.recipe); if (v === 'out') { kept = r.air === 0 ? null : r.air; r.air = 0; taken = encode(r); } else { r.air = kept; taken = ''; } st.setRecipe(r); };
  const seg = segmented('Air pockets', [{ id: 'in', name: 'With air' }, { id: 'out', name: 'Without air' }], 'in', v => air(v as 'in' | 'out')); slot('air', 'acts').append(seg.el);
  const words = () => {
    const hq = heat(st), day = hq.sun > 0, n = hundred(st.film).leave, d = st.result.surfaceC - st.scene.w.airC, out = noAir(), known = other.key === mark() && !st.coarse, dry = st.recipe.fillers.some(f => f.id === 'calcite' && f.share > 0) ? 'a grain of shell' : 'a grain', small = known && Math.abs(other.n - n) < 2, lost = 100 - n;
    put(slot('coat', 'title'), !day ? 'At night, the paint gives off more heat than the sky sends back.' : n >= 50 && n < 90 ? 'Some of the sunlight never comes back out of this paint.' : n >= 50 ? 'Sunlight bounces around inside the paint and comes back out.' : 'Most of the sunlight never comes back out of this paint.');
    put(slot('coat', 'lede'), day ? `This is the paint, cut open. The gold lines are rays of light, traced by the model. ${n} of 100 come back out${lost ? `, and the other ${lost} ${lost === 1 ? 'turns' : 'turn'} into heat` : ''}.` : `This is the paint, cut open. It gives off ${Math.round(hq.up)} W/m² of heat, and the sky sends ${Math.round(hq.down)} back.`);
    put(slot('air', 'title'), !day ? 'By day, pockets of trapped air help the paint send sunlight back.' : small ? 'Trapped air makes little difference in this paint.' : out ? 'This paint has no pockets of air.' : 'Tiny pockets of trapped air make the light bounce.');
    put(slot('air', 'lede'), !day ? 'We are now inside the paint. Light bounces wherever a grain meets a pocket of air. Pick the summer noon weather to see it.' : small ? `We are now inside the paint. With or without air, about ${n} of 100 rays come back out.`
      : out ? `We are now inside the paint. Binder, the clear glue that holds paint together, fills every gap between the grains.${known ? ` Put the air back and ${other.n} of 100 rays would come back out.` : ''}` : `We are now inside the paint. Light bounces wherever ${dry} meets a pocket of air.`);
    // the second beat: the same paint with its pockets filled, whoever filled them
    const bare = out ? { n, d } : known ? other : null, side = (v: number) => `${st.delta(Math.abs(v))} ${v > 0 ? 'hotter' : 'colder'} than the air`, same = !!bare && Math.abs(bare.d - (out && known ? other.d : d)) < 1;
    put(slot('air', 'without'), !day ? !bare || same ? 'At night, the trapped air hardly matters.' : `Without the trapped air, the roof would be ${bare.d > (out && known ? other.d : d) ? 'warmer' : 'colder'} tonight.` : small ? 'Without the trapped air, little would change.' : !bare || bare.d > 3 ? out ? 'Without the trapped air, the roof gets hot.' : 'Without the trapped air, the roof would get hot.' : bare.d > 0 ? 'Without the trapped air, the roof would be hotter than the air.' : 'Without the trapped air, less light would bounce back.');
    put(slot('air', 'without-text'), !bare ? 'Fill the pockets with binder, the clear glue that holds paint together, and light slips through.' : !day ? `Fill the pockets with clear binder and the model puts this roof ${side(bare.d)} tonight.` : small ? `Fill the pockets with clear binder and about ${bare.n} of 100 rays still come back.` : `${out ? 'Light slips through the clear glue between the grains.' : 'Fill the pockets with binder, the clear glue that holds paint together, and light slips through.'} ${bare.n < 90 ? 'Only' : 'About'} ${bare.n} of 100 rays come back, and the model puts the roof ${side(bare.d)}.`);
  };
  // what the same recipe does with its air pockets, and without them
  const compare = () => { clearTimeout(wait); words(); if (st.coarse || other.key === mark()) return; wait = window.setTimeout(async () => {
    const r = structuredClone(st.recipe), key = mark(), w = st.scene.w; r.air = noAir() ? null : 0;
    try { const [f, [t]] = await Promise.all([st.engine.solve(r), st.engine.weather(r, [w])]); if (key === mark()) { other = { key, n: hundred(f).leave, d: t.surfaceC - w.airC }; words(); } } catch (e) { console.error('light', e); }
  }, 250); };
  st.on('recipe', () => { if (taken !== encode(st.recipe)) taken = ''; seg.set(noAir() ? 'out' : 'in'); }); st.on('film', compare); st.on('scene', compare); for (const e of ['result', 'unit'] as const) st.on(e, words); seg.set(noAir() ? 'out' : 'in'); compare();
  return () => { if (taken) air('in'); };
}
