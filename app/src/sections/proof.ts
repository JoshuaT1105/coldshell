import './proof.css';
import type { Store } from '../store.ts';
import type { Recipe } from '../core/types.ts';
import { airOf, pvcOf } from '../core/types.ts';
import { closer, h, segmented, slider, whenVisible } from '../ui/dom.ts';
import { FILLERS, mm } from '../ui/recipe.ts';
import { eight, field, key, reflectance, responsive, scattering, tornado, eggs, pores, tiles, type Coating, type FieldTest, type Knob, type Sample } from './proof-charts.ts';

interface Data {
  reflectance: Sample[]; field: FieldTest[];
  summary: { rms_model: number; max_model: number; rms_two_phase_independent: number; rms_order_0: number; rms_order_1: number; rms_if_you_just_guess_the_average: number; inside_range: number; best_order_caco3: number; best_order_baso4: number; rms_cross: [number, number] };
  scattering: { coatings: Coating[]; typical_factor: { model: number; two_phase: number; paper_three_phase: number; paper_two_phase: number }; baso4_model: number; tio2_model: number };
  sensitivity: { base: { R: number; dT: number }; rows: Knob[] };
  code: { mie_cases: number; mie_small: number; mie_large: number; half_space: number; mc_cases: number; mc_rms: number; film_cases: number; film_rms: number; film_max: number; crash: number; crash_failures: number; sky_cases: number; sky_rms: number; sky_max: number; heat_cases: number; heat_dT: number; heat_dP: number; fos: { fos: number; solar_R_from_their_coefficients_with_our_solver: number; reduced_scattering_ratio: { max_deviation: number } } };
  shell: { id: 'wu' | 'song' | 'oyster'; measured: number; opened: boolean; residue: number; dT: number }[];
  published: Record<'li2020' | 'fos', { model: number; measured: number }>;
  window: { paint: string; measured: number; predicted: number }[]; oyster: { measured: number; predicted: number };
}
const AIR = .438, ORDER = .5;
const rms = (a: number[]) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);
const points = (v: number, d = 1) => (v * 100).toFixed(d), pts = (v: number, d = 1) => `${points(v, d)} ${points(v, d) === '1' ? 'point' : 'points'}`;
const ext = (url: string, t: string) => h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, t);
/** The same recipe the core test and tools/validate/5_papers.py use. */
const paper = (p: Sample, air: number, order: number): Recipe => ({
  fillers: [p.paint === 'calcite' ? { id: 'calcite', share: .6, d50: .675, sigma: 1.25 } : { id: 'barite', share: .6, d50: .513, sigma: 1.375 }],
  thickness: p.thickness, air, substrate: p.substrate, impurityK: 0, order,
});
const LINKS = {
  li2020: ['https://doi.org/10.1016/j.xcrp.2020.100221', 'Li et al. 2020, Cell Reports Physical Science 1, 100221'], li2021: ['https://doi.org/10.1021/acsami.1c02368', 'Li et al. 2021, ACS Applied Materials & Interfaces'],
  alh: ['https://arxiv.org/abs/2609.34870', 'Alhammadi, Carne and Ruan 2026, arXiv:2609.34870, preprint'], wu: ['https://doi.org/10.1021/acsami.3c06296', 'Wu et al. 2023, ACS Applied Materials & Interfaces 15, 44820'],
  song: ['https://doi.org/10.1002/adfm.202513897', 'Song et al. 2025, Advanced Functional Materials, abstract only'],
  fos: ['https://doi.org/10.1016/j.cpc.2024.109393', 'Carne et al. 2024, FOS, Computer Physics Communications'], oyster: ['https://doi.org/10.3390/polym17030275', 'Oyster-shell cooling film 2025, Polymers 17, 275'],
  power: ['https://power.larc.nasa.gov/', 'NASA POWER: MERRA-2 weather and CERES sky radiation'],
} as const;
const cite = (k: keyof typeof LINKS, t: string) => ext(LINKS[k][0], t);

export async function mount(el: HTMLElement, st: Store) {
  const res = await fetch(new URL('data/validation.json', document.baseURI)); if (!res.ok) throw new Error('validation data missing');
  const D = await res.json() as Data, S = D.summary, C = D.code;

  // ---- eight paints, live
  let now = D.reflectance.map(p => p.predicted), checked = false, close = false, air = AIR, order = ORDER, seq = 0, timer = 0;
  const chart = responsive('', reflectance(D.reflectance, () => now, () => close));
  const fitN = h('b', { class: 'num' }), fitT = h('span'), live = h('p', { class: 'note', 'aria-live': 'polite' }, 'Your browser is solving the eight paints again.');
  const miss = () => rms(now.map((v, i) => v - D.reflectance[i].measured));
  const show = () => {
    fitN.textContent = points(miss());
    fitT.textContent = `points off, typically, ${air < .005 ? `with no air in the paint. The textbook model leaves the air out too, and misses by ${points(S.rms_two_phase_independent, 0)}` : Math.abs(air - AIR) < .003 && Math.abs(order - ORDER) < .003 ? 'with the setting used everywhere on this page' : 'with your setting'}.`;
    chart.label(`Sunlight reflected by eight paints, measured and modelled. ${D.reflectance.map((p, i) => `${p.paint} ${mm(p.thickness)}: measured ${points(p.measured)}%, model ${points(now[i])}%, textbook ${points(p.textbook)}%`).join('; ')}.`); chart.redraw();
  };
  const solve = async (step: number) => { const id = ++seq; const r = await Promise.all(D.reflectance.map(p => st.engine.solve(paper(p, air, order), step))); if (id !== seq) return false; now = r.map(f => f.rSolar); show(); return true; };
  let busy = false, dirty = false;
  const drag = async () => { if (busy) { dirty = true; return; } busy = true; do { dirty = false; await solve(4); } while (dirty); busy = false; };
  const changed = (isLive: boolean) => { checked = true; void drag(); clearTimeout(timer); timer = window.setTimeout(async () => { dirty = false; /* or a queued preview would replace this full solve */ if (await solve(1)) live.textContent = `With ${(air * 100).toFixed(1)}% air and a spread of ${order.toFixed(2)}, the model is typically off by ${pts(miss())}.`; }, isLive ? 200 : 0); };
  const airS = slider({ id: 'proof-air', label: 'Trapped air in all eight paints', min: 0, max: .6, step: .002, value: AIR, fmt: v => `${(v * 100).toFixed(1)}%`, hint: '43.8% was measured on a similar coating, not on these', on: (v, l) => { air = v; changed(l); } });
  const ordS = slider({ id: 'proof-order', label: 'How evenly grains spread', min: 0, max: 1, step: .01, value: ORDER, fmt: v => v < .02 ? 'clustered' : v > .98 ? 'evenly spread' : v.toFixed(2), hint: '0 is clustered, 1 is perfectly spread', on: (v, l) => { order = v; changed(l); } });
  const back = h('button', { type: 'button', class: 'btn', onclick: () => { air = AIR; order = ORDER; airS.set(AIR); ordS.set(ORDER); changed(false); } }, 'Back to the shared setting');
  const zoom = segmented('Chart scale', [{ id: 'full', name: 'Full scale' }, { id: 'close', name: 'Close up' }], 'full', v => { close = v === 'close'; chart.redraw(); });

  // ---- does this carry over to the recipe on screen?
  const carryH = h('strong'), carryT = h('span'), ours = h('p', { class: 'lede' });
  const carry = () => {
    const r = st.recipe, on = r.fillers.filter(f => f.share > .001), pvc = pvcOf(r), why: string[] = [];
    if (!on.length) why.push('it has no powder in it at all');
    const none = on.filter(f => f.id === 'glass' || f.id === 'iron').map(f => FILLERS[f.id].name.toLowerCase()); if (none.length) why.push(`no measured paint with ${none.join(' or ')} was available to compare with`);
    if (on.some(f => f.id === 'rutile')) why.push(`the model makes titanium dioxide scatter light about ${D.scattering.tio2_model.toFixed(1)} times too strongly`);
    if (on.length && (pvc < .5 || pvc > .7)) why.push(pvc < .5 ? 'its share of powder is well below the 60% that was tested, where the model runs too low' : 'its share of powder is above the 60% that was tested');
    if (r.thickness < 95 || r.thickness > 405) why.push('its thickness is outside the tested 0.098 to 0.4 mm');
    if (on.some(f => f.d50 < .35 || f.d50 > 1)) why.push('its grains are far from the tested sizes of 0.5 to 0.7 µm');
    if (on.some(f => f.id === 'calcite') && r.impurityK > 1e-6) why.push('real shell colour has not been measured for this model');
    if (Math.abs(airOf(r) - AIR) > .1) why.push('its air content is far from the one measured value used here');
    ours.textContent = why.length ? 'These are the main ways our predictions could turn out wrong. Your recipe also goes beyond the paints we checked, so read its numbers as a rough guide.' : 'These are the main ways our predictions could turn out wrong.';
    carryH.textContent = why.length ? 'Your recipe goes beyond these checks: ' : 'Your recipe sits inside the tested range. ';
    carryT.textContent = why.length ? `${why.slice(0, 3).join('; ')}. Read its numbers as a rough guide.` : on.some(f => f.id === 'calcite') ? 'Those tests used clean mineral calcium carbonate, though, not eggshell.' : 'Expect errors like the ones above.';
  };
  st.on('recipe', carry); carry();
  const shellP = h('p'), others = D.shell.map(q => q.measured);
  const bright = () => { const lead = [...st.recipe.fillers].sort((a, b) => b.share - a.share)[0]; shellP.textContent = `Shell coatings from other labs sent back ${points(Math.min(...others), 0)} to ${points(Math.max(...others), 0)}% of sunlight.${lead.id === 'calcite' && lead.share > 0 ? ` The model says ${points(st.film.rSolar, 0)}% for ours.` : ''}`; };
  st.on('film', bright); bright();

  // ---- outdoors
  const drops = D.field.filter(f => f.quantity === 'drop'), pw = D.field.filter(f => f.quantity === 'power'), ok = (a: FieldTest[]) => a.filter(f => f.consistent).length, high = (a: FieldTest[]) => a.filter(f => !f.consistent && f.low > f.measured).length, num = ['none', 'one', 'two', 'three', 'four', 'five', 'six'];
  const say = (a: FieldTest[], u: string) => a.map(f => `${f.label}, ${f.when}: measured ${f.atLeast ? 'at least ' : ''}${f.measured}${u}, predicted ${f.low} to ${f.high}${u}, ${f.consistent ? 'fits' : 'misses'}`).join('; ');
  const dropC = responsive(say(drops, ' degrees C below air'), field(D.field, 'drop', v => st.delta(v), () => st.unit === 'C' ? [0, 4, 8, 12].map(v => ({ v, t: `${v}°` })) : [0, 5, 10, 15, 20, 25].map(v => ({ v: v / 1.8, t: `${v}°` })), () => `Degrees ${st.unit === 'C' ? 'Celsius' : 'Fahrenheit'} below the air`));
  const powC = responsive(say(pw, ' watts per square metre'), field(D.field, 'power', v => `${Math.round(v)} W/m²`, () => [0, 40, 80, 120].map(v => ({ v, t: String(v) })), wide => wide ? 'Cooling power with the surface held at air temperature, W/m²' : 'Cooling power at air temperature, W/m²'));
  const night = pw.find(f => f.label.startsWith('Eggshell') && !f.day)!, noonGap = drops.filter(f => f.day && !f.label.startsWith('Eggshell')), gapP = h('span'), reno = [pw.find(f => f.when.startsWith('24 h'))!, pw.find(f => f.when === 'nights')!];
  const scat = responsive(`Scattering strength, model divided by measurement. ${D.scattering.coatings.map(c => `${c.name}: model ${c.model}, textbook ${c.textbook}`).join('; ')}.`, scattering(D.scattering.coatings));
  const torn = responsive(`How far each uncertain input moves the default recipe at summer noon. ${D.sensitivity.rows.map(r => `${r.input}, ${r.low} to ${r.high}: ${-r.dT[0]} to ${-r.dT[1]} degrees C below air`).join('; ')}.`, tornado(D.sensitivity.rows, D.sensitivity.base.dT, () => st.unit === 'C' ? [8, 6, 4, 2].map(v => ({ v, t: `${v} °C` })) : [14, 11, 8, 5].map(v => ({ v: v / 1.8, t: `${v} °F` }))));
  const maths = h('td'), shellT = h('tbody'), dark = h('p'), side = (d: number) => `${deg(Math.abs(d))} ${d > 0 ? 'hotter' : 'colder'}`;
  const deg = (v: number, d = 1) => st.delta(v, d);
  const base = D.sensitivity.base, egg = Object.fromEntries(D.shell.map(q => [q.id, q])) as Record<Data['shell'][number]['id'], Data['shell'][number]>;
  const shellRow = (a: (string | Node)[], R: number, dT: number) => h('tr', {}, h('th', { scope: 'row' }, ...a), h('td', { class: 'num' }, `${points(R, R === base.R ? 1 : 0)}%`), h('td', { class: 'num' }, side(dT)));
  const units = () => {
    const [film, paint] = noonGap.map(f => f.predicted - f.measured), eggDay = drops.find(f => f.day && f.label.startsWith('Eggshell'))!;
    gapP.textContent = `At peak sun in Indiana our main estimate was colder than measured both times: by ${deg(film, 0)} for one film, and by up to ${deg(paint, 0)} for the other, whose reading is a lower limit. The Texas eggshell film came out right at midday, ${deg(eggDay.predicted)} predicted and ${deg(eggDay.measured)} measured. Read our daytime temperatures as close to a best case.`;
    maths.textContent = `${deg(C.heat_dT, 2)} at most`;
    shellT.replaceChildren(shellRow(['Our paint in the model'], base.R, base.dT), shellRow(['Porous eggshell film, ', cite('wu', 'Wu 2023')], egg.wu.measured, egg.wu.dT), shellRow(['Starch and eggshell coating, ', cite('song', 'Song 2025')], egg.song.measured, egg.song.dT), shellRow(['Oyster-shell film, ', cite('oyster', 'Polymers 2025')], egg.oyster.measured, egg.oyster.dT));
    dark.textContent = `The bar for shell colour covers a light tint only. Shell as dark as the oyster film would move the roof from ${side(base.dT)} than the air to ${side(egg.oyster.dT)}.`;
    dropC.redraw(); torn.redraw();
  };
  st.on('unit', units); units();

  const row = (a: string, b: string | Node, c: string | Node) => h('tr', {}, h('th', { scope: 'row' }, a), h('td', {}, b), typeof c === 'string' ? h('td', {}, c) : c);
  const wrong = (a: string, b: string | Node, pic?: Node) => h('li', {}, pic, h('h3', {}, a), typeof b === 'string' ? h('p', {}, b) : b);
  const f3 = D.scattering.typical_factor, pub = D.published;

  // ---- the picture on the page: the stored results at the shared setting, whatever the sliders in the sheet say
  const pic = responsive(`Sunlight sent back by eight paints. ${D.reflectance.map(p => `${p.paint === 'calcite' ? 'Calcium carbonate' : 'Barium sulfate'}, ${mm(p.thickness)} thick: measured ${points(p.measured)}%, our model ${points(p.predicted)}%, textbook model ${points(p.textbook)}%`).join('; ')}.`, eight(D.reflectance));
  whenVisible(pic.el, () => pic.el.classList.add('seen'), undefined, '-22% 0px');

  const test = closer('Test the model with your own settings', [
    h('p', {}, 'Change the air or the packing and all eight paints are solved again, here in your browser.'),
    h('div', { class: 'try' }, h('p', { class: 'fit' }, fitN, ' ', fitT), h('div', { class: 'knobs' }, airS.el, ordS.el)),
    h('div', { class: 'bar' }, zoom.el, back), chart.el,
    key(['ring', 'measured in a lab'], ['dot', 'our model'], ['range', 'our range if air and packing are uncertain'], ['cross', 'textbook model, no air']), live,

    h('h3', {}, 'How far can we trust this result?'),
    h('p', {}, 'The two papers did not report how much air their paint held, so this shows that the model can match them. It does not prove that the model is right. All eight share one air value, ', cite('alh', 'measured on a similar coating'), '. We picked the middle packing setting after seeing that the two extremes bracket most of the data.'),
    h('p', {}, `Tuned on one paper and tried on the other, the model misses by ${points(S.rms_cross[0])} and ${points(S.rms_cross[1])} points. Guessing the average of all eight would miss by ${points(S.rms_if_you_just_guess_the_average)}, so the strongest evidence is the gap to the model without air. “Typically” means the root mean square, an average that counts big misses more.`),
    h('p', {}, carryH, carryT),
    h('p', { class: 'note' }, 'Measurements: ', cite('li2020', 'Li et al. 2020'), ' and ', cite('li2021', 'Li et al. 2021'), ', each about ±0.5 points. Published programs add an empirical correction and beat the textbook model: ', cite('fos', 'FOS'), ` gives ${points(pub.fos.model)}% for a similar barium sulfate paint, 0.2 mm thick and measured at ${points(pub.fos.measured)}%, and the calcium carbonate paint’s authors got ${points(pub.li2020.model)}% against ${points(pub.li2020.measured)}%.`),

    h('h3', {}, `In a harder test, our answers were typically ${f3.model.toFixed(1)} times too high or too low`),
    h('p', {}, `For six other coatings, one lab measured both the air and how strongly the paint scatters light. The textbook model is off by ${f3.two_phase.toFixed(1)} times on average, and the lab’s own model, which adds air, by ${f3.paper_three_phase.toFixed(1)}. Ours also counts how closely the grains crowd together, which `, cite('alh', 'their preprint'), ' suggests as future work.'),
    key(['dot', 'our model'], ['cross', 'textbook model']), scat.el,
    h('p', {}, `We are ${D.scattering.tio2_model.toFixed(1)} times too strong for titanium dioxide, the pigment in white paint, and too weak for barium sulfate. So our comparisons lean in favour of ordinary white paint.`),
    h('p', { class: 'note' }, 'Averaged over 0.45 to 2.45 µm. Labels give the filler and its share of the solids. We read the measured curves off the preprint’s figures.'),

    h('h3', {}, `Outdoors, ${num[ok(drops)]} of ${num[drops.length]} temperatures fell inside our predicted ranges, but only ${num[ok(pw)]} of ${num[pw.length]} cooling powers did`),
    h('p', {}, 'Other groups put films outside. We looked up the weather for those hours and predicted what their instruments should have read, with no tuning. The ranges are wide because wind losses were not reported.'),
    key(['ring', 'measured outdoors'], ['range', 'predicted range, with a line at our main estimate']), dropC.el, h('p', {}, gapP),
    h('h4', {}, `Of the ${num[pw.length]} cooling powers, ${num[ok(pw)]} fell inside our range, ${num[high(pw)]} were lower than we predicted and ${num[pw.length - ok(pw) - high(pw)]} were higher`), powC.el,
    h('p', {}, `At night the eggshell film’s heater read ${Math.round(night.measured)} W/m². Even a perfectly black surface could lose only about ${night.black} W/m² under the sky in the weather record. Its test date was not given, so the real sky may have been drier.`),
    h('p', {}, `In Reno the same lab measured ${reno[0].measured} W/m² over a day for one film and ${reno[1].measured} W/m² at night for another, days apart, though their reported heat emission differs by only 0.02. The model expects about ${Math.round(reno[0].predicted)} and ${Math.round(reno[1].predicted)}.`),
    h('p', { class: 'note' }, 'Measurements: ', cite('li2020', 'Li et al. 2020'), ', ', cite('li2021', 'Li et al. 2021'), ', ', cite('wu', 'Wu et al. 2023'), '. Weather: ', cite('power', 'NASA POWER'), '. Each film sat under a plastic wind cover, so the range covers wind losses from 3 to 10 W/m²K. It also allows up to 20 W/m² more heat from the sky.'),

    h('h3', {}, 'Does the code solve the equations correctly?'), h('p', {}, `A second film model, written separately, agrees within ${points(C.film_max)} points at worst. These checks test the equations. They say nothing about real paint.`),
    h('div', { class: 'scroll' }, h('table', { class: 'code' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Part'), h('th', { scope: 'col' }, 'Compared with'), h('th', { scope: 'col' }, 'Difference'))), h('tbody', {},
      row('Light hitting one grain', `miepython, ${C.mie_cases.toLocaleString('en')} cases`, `Within ${Math.max(C.mie_small, C.mie_large) < 1e-5 ? '0.001%' : (Math.max(C.mie_small, C.mie_large) * 100).toFixed(1) + '%'} at every grain size tested`),
      row('Light crossing a layer', 'Exact half-space solution', `${points(C.half_space, 2)} points at most`),
      row('Light crossing a layer', `Our own photon counting in Python, ${C.mc_cases} random layers`, `${points(C.mc_rms, 2)} points typical, about the size of the counting noise`),
      row('Whole film', `A second film model written in Python, ${C.film_cases} cases`, `${points(C.film_rms, 2)} points typical, ${points(C.film_max, 1)} at most`),
      row('Whole film, textbook physics', h('span', {}, cite('fos', 'FOS, a published program'), ', starting from its scattering values'), `${points(C.fos.solar_R_from_their_coefficients_with_our_solver)}% against ${points(C.fos.fos)}% of sunlight reflected`),
      row('Heat from the sky', `LOWTRAN7, the code our sky table comes from, ${C.sky_cases} fresh runs`, `${C.sky_rms.toFixed(1)} W/m² typical, ${C.sky_max.toFixed(1)} at most`),
      row('Roof temperature', `Second heat balance in Python, ${C.heat_cases} cases`, maths),
      row('Extreme recipes', `${C.crash.toLocaleString('en')} random ones`, C.crash_failures ? `${C.crash_failures} failed` : 'None gave an impossible answer')))),
  ], 'Test the model yourself');

  const limits = closer('Limits and sources', [
    h('p', {}, 'Here are eight ways our numbers can be wrong, and what would settle it.'),
    h('ol', { class: 'wrong' },
      wrong('We have not made this paint', 'Every number for our eggshell paint is a prediction, and it assumes shell washed clean and ground fine.'),
      wrong('Real shell may be darker', 'Other groups have measured shell coatings, and none was as bright as our prediction. The table below shows them.'),
      wrong('The amount of trapped air is a guess', 'We could check it for only six coatings, all from one lab. A water-based eggshell paint may dry denser, and denser is worse.'),
      wrong('Our model treats grains as smooth balls', 'Ground shell is jagged, and the calcium carbonate that was tested came as rods. We used balls with the same volume per surface.'),
      wrong('Our model leaves out light that bounces off the air pockets themselves', 'Air only thins out the binder in this model. That is likely why paints with little powder come out too weak.'),
      wrong('In our model, the paint gives off slightly too much heat', `At the wavelengths that escape to space, a perfect surface scores 1. We predict ${D.window.map(q => `${q.predicted.toFixed(2)} for ${q.paint.startsWith('CaCO3') ? 'the calcium carbonate' : 'the barium sulfate'} paint, measured at ${q.measured.toFixed(2)}`).join(', and ')}.`),
      wrong('The sky may send down more heat than we assumed', 'Published formulas give up to 20 W/m² more heat from a clear sky than our table.'),
      wrong('Roofs get dirty', 'Dirt, algae, rain and chalking are left out of these comparisons.')),
    h('h3', {}, 'How bright other shell coatings were'),
    h('p', {}, 'The last column is what the model gives for the default roof at summer noon if our paint reflected only as much as theirs.'),
    h('table', { class: 'shells' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Coating'), h('th', { scope: 'col' }, 'Sunlight sent back'), h('th', { scope: 'col' }, 'Our roof, against the air'))), shellT),
    h('p', { class: 'note' }, 'Their binders, air content and thickness differ from ours, so this is a guide. For the 91% we have read only the abstract.'),
    h('h3', {}, 'What changes the result most'),
    h('p', {}, 'Humidity and wind matter most, unless the shell is dark. Each bar changes one input of the default eggshell recipe and keeps the rest. The line marks the default result.'),
    key(['g-weather', 'weather'], ['g-paint', 'paint'], ['g-data', 'optical data']), torn.el, dark,
    h('h3', {}, 'What a real test should measure first'),
    h('ol', {}, h('li', {}, 'Our own recipe’s reflectance, with white and brown shell, from ultraviolet to infrared.'), h('li', {}, 'The air in the dried paint, by weighing and measuring a peeled film.'), h('li', {}, 'Reflectance at two thicknesses, which separates scattering from absorption.')),
    h('h3', {}, 'Sources'), h('ul', { class: 'refs' }, ...Object.values(LINKS).map(([u, t]) => h('li', {}, ext(u, t)))),
    h('p', { class: 'note' }, 'Every script, input and result is in the repository: docs/VALIDATION.md and tools/validate.'),
  ], 'Limits and sources');

  el.append(
    h('h2', {}, 'We checked our model against eight real coats of paint.'),
    h('p', { class: 'lede' }, `We predicted how much sunlight each one sends back. We were typically off by ${points(S.rms_model)} points out of 100. The plain textbook model was off by ${points(S.rms_two_phase_independent, 0)}, because it leaves out the air trapped in dry paint.`),
    h('div', { class: 'show' }, h('div', { class: 'legend' }, key(['ring', 'Measured in a lab'], ['dot', 'Our model'], ['cross', 'Textbook model'])), pic.el),
    h('p', { class: 'fine' }, `None of the eight used eggshell, and nobody reported the air inside them, so we had to assume it. We also compared with tests that others ran outdoors. ${num[ok(drops)][0].toUpperCase()}${num[ok(drops)].slice(1)} of ${num[drops.length]} temperatures fell inside our predicted ranges, but those ranges are wide. Only ${num[ok(pw)]} of ${num[pw.length]} readings of cooling power did.`),
    test.button, test.sheet,
    h('div', { class: 'honest' }, h('h2', {}, 'Three things could make a real roof warmer than we predict.'), ours,
      h('ul', {}, wrong('Real shell may be darker than we assumed.', shellP, eggs()), wrong('The dried paint may hold less air than we assumed.', 'Light would bounce less, and more of it would turn into heat.', pores()), wrong('Dirt will darken the roof over the years.', 'The checks above leave out dirt, algae and rain. In the model, a few years of dirt cost our five-coat paint about a third of its saving in Phoenix.', tiles()))),
    limits.button, limits.sheet);
  show();

  whenVisible(chart.el, async () => { // once, and only at the shared setting the stored results were made with
    if (checked) return; checked = true;
    const t0 = performance.now(), done = await solve(1); if (!done) return;
    const worst = Math.max(...now.map((v, i) => Math.abs(v - D.reflectance[i].predicted)));
    live.textContent = `Your browser just solved these eight paints again in ${((performance.now() - t0) / 1000).toFixed(1)} s. Largest difference from our stored results: ${points(worst, 2)} points.`;
  }, undefined, '0px');
}
