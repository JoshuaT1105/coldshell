import './search.css';
import { version } from '../../package.json';
import { pvcOf, type Recipe } from '../core/types.ts';
import { NOON_GAP, SCENES, encode, type Store } from '../store.ts';
import { closer, h, saveFile, segmented, slider, whenVisible } from '../ui/dom.ts';
import { PRESETS, coats, fromPreset } from '../ui/recipe.ts';
import { Chart, xOf, type Axis, type Cand, type Mark } from './search-chart.ts';
import { BASIS, DENSITY, FACTOR, VARS, breakEven, footprint, lessBinder, mass, parts, savingRange, toRecipe } from './search-model.ts';
import { Nsga2, sortFronts } from './search-nsga2.ts';
import { specSheet } from './search-spec.ts';
import { tins, type Column } from './search-tin.ts';
import { slot } from '../page/words.ts';
import { feeds, type SearchPicture } from '../world/feeds.ts';

/** The search needs sunlight: at night nearly every coat cools the same. */
const DAY = SCENES.filter(q => q.w.sun > 0);
const ROWS = Float64Array.from(DAY.flatMap(q => [q.w.airC + 273.15, q.w.sun, q.w.waterMm, q.w.wind, NaN]));
/** Paints more than this many W/m2 worse than ordinary white paint are not worth keeping. */
const SLACK = 50, HEADROOM = 80;
/** The model's worst miss on a published paint, as a share of sunlight (docs/VALIDATION.md, part 2: calcium carbonate, 98 µm). */
const WORST = 0.027;
const QUICK = { first: 96, size: 36, rounds: 12 }, LONG = { first: 120, size: 40, rounds: 18 };
const minus = (v: number, d = 0) => { const t = v.toFixed(d); return (Number(t) === 0 ? t.replace('-', '') : t).replace('-', '\u2212'); };
const signed = (v: number) => `${v < 0 ? '\u2212' : '+'}${Math.abs(Math.round(v))}`;
const upper = (t: string) => t[0].toUpperCase() + t.slice(1);
const COATS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const less = (v: number) => `${Math.floor(v * 100)}%`;

export function mount(el: HTMLElement, st: Store) {
  const eng = st.engine, reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let axis: Axis = 'foot', scene = Math.max(0, DAY.findIndex(q => q.id === st.scene.id)), cap = 0.5, seed = 1;
  let cands: Cand[] = [], front: Cand[] = [], shown: Cand | null = null, match: Cand | null = null, like: Recipe = st.recipe;
  /** how much warmer than the air a roof under the match runs in each daytime scene, degC */
  let roof: number[] | null = null;
  /** footprint of the last low-carbon match, to compare with */
  let thrift: number | null = null;
  let token = 0, state = 'idle' as 'idle' | 'run' | 'pause' | 'done', wake: (() => void) | null = null, seen = false;
  /** the weather or the recipe changed while nobody was looking, or while the search was paused */
  let rerun = false, sorting = false, stale = false;
  let ahead = false, begun = false; /* `ahead`: working before anyone looks, so the finding is ready when they arrive */
  const looking = () => (seen || ahead) && !document.hidden;
  /** last recipe that did not come from this section, so a pick can be undone */
  let before: Recipe = st.recipe, fromHere = '';

  // ---- solving -------------------------------------------------------------------------------------------------
  const memo = new Map<string, Promise<number[]>>();
  /** Cooling power at air temperature in the three daytime scenes. */
  const power = (r: Recipe, step: number, order = r.order) => {
    const q = order === r.order ? r : { ...r, order }, key = `${step}:${encode(q)}:${q.air}`; let p = memo.get(key);
    if (!p) { p = eng.weatherRaw(q, ROWS, 0, 23, step).then(o => DAY.map((_, i) => o[2 * i + 1]), () => DAY.map(() => -999)); memo.set(key, p); if (memo.size > 9000) memo.delete(memo.keys().next().value!); }
    return p;
  };
  const cand = (r: Recipe, p: number[], round = -1): Cand => ({ r, p, round, foot: footprint(r), mass: mass(r), t: performance.now(), alive: true });
  const solved = async (r: Recipe) => cand(r, await power(r, 1));
  const reach = async (r: Recipe) => { const v = await Promise.all([r.order, 0, 1].map(o => power(r, 1, o))); return DAY.map((_, i) => v.map(p => p[i])); };
  const preset = (id: string): Recipe => ({ ...fromPreset(PRESETS.find(p => p.id === id)!.r), substrate: st.recipe.substrate });
  let white!: Cand, lab!: Cand, mine!: Cand;

  // ---- page ----------------------------------------------------------------------------------------------------
  const at = (n: string) => slot('search', n), head = at('title'), intro = at('lede'), title = at('found'), lede = at('found-text'), fine = at('fine');
  const goal = segmented<Axis>('What to keep low', [{ id: 'foot', name: 'Low carbon' }, { id: 'mass', name: 'Low weight' }], axis, a => { axis = a; void run(LONG); });
  let quiet = false;
  const weather = segmented('Weather for the search', DAY.map(q => ({ id: q.id, name: q.name })), DAY[scene].id, id => { const q = DAY.findIndex(d => d.id === id); if (st.scene.id !== id) { quiet = true; st.setScene(DAY[q]); quiet = false; } scene = q; void run(LONG); });
  const fill = slider({ id: 'search-cap', label: 'Most filler allowed', min: 0.3, max: 0.75, step: 0.01, value: cap, fmt: v => `${Math.round(v * 100)}% of solids`, color: 'var(--ink)', on: (v, live) => { cap = Math.round(v * 100) / 100; if (!live) void run(LONG); } });
  const seedIn = h('input', { type: 'number', id: 'search-seed', min: 1, max: 9999, value: 1, inputmode: 'numeric' });
  const nextSeed = () => { if (+seedIn.value === seed) seedIn.value = String(seed % 9999 + 1); };
  const press = () => { if (state === 'run') hold(true); else if (state === 'pause') hold(false); else { if (state === 'done') nextSeed(); void run(LONG); } };
  /** The run button, the progress line and its words, once on the page and once in the sheet. */
  const runner = () => ({ go: h('button', { type: 'button', class: 'btn', onclick: press }, 'Start the search'), bar: h('progress', { max: 1, value: 0, 'aria-label': 'Search progress' }), status: h('p', { class: 'status num' }) });
  const page = runner(), inner = runner(), both = [page, inner];
  const again = h('button', { type: 'button', class: 'btn', hidden: true, onclick: () => { void run(LONG); } }, 'Start over');
  let said = '';
  const tell = (text: string) => { said = text; for (const q of both) q.status.textContent = text; };
  const progress = (v: number) => { for (const q of both) q.bar.value = v; };
  tell('Not started yet.');
  const live = h('p', { class: 'vh', 'aria-live': 'polite' });
  const describe = (c: Cand) => `${mix(c.r)}. ${Math.round(c.r.thickness)} µm thick, ${signed(c.p[scene])} W/m², ${c.foot === null ? 'no footprint figure' : `${c.foot.toFixed(2)} kg CO₂e`}, ${Math.round(c.mass * 1000)} g per m²${c.round >= 0 ? `. Born in round ${c.round}` : ''}`;
  const tipFor = () => h('div', { class: 'tip', role: 'presentation' });
  const show = h('div', { class: 'show plot' }), box = h('div', { class: 'plot' }); let fronts: SearchPicture['fronts'] = [];
  const chart = new Chart(show, tipFor(), { detail: false, describe }), map = new Chart(box, tipFor(), { detail: true, describe, pick: c => pick(c, false) }), charts = [chart, map];
  const walk = h('input', { type: 'range', id: 'search-walk', min: 0, max: 0, step: 1, value: 0, style: '--c:var(--ink)', oninput: () => pick(front[+walk.value], true), onchange: () => pick(front[+walk.value], false) });
  const walkEnd = h('span'), walkBox = h('div', { class: 'walk', hidden: true }, h('label', { for: 'search-walk' }, 'Walk along the best paints'), walk, h('div', { class: 'ends' }, walkEnd, h('span', {}, 'Most cooling')));
  const pickTitle = h('h3'), pickText = h('p'), tinBox = h('div', { class: 'compare' });
  const undo = h('button', { type: 'button', class: 'btn', onclick: () => { const r = before; fromHere = ''; st.setRecipe(r); shown = match; void refresh(); } }, 'Put my recipe back');
  const load = h('button', { type: 'button', class: 'btn solid', onclick: () => { if (shown) pick(shown, false); } }, 'Use this recipe in the lab');
  const spec = h('button', { type: 'button', class: 'btn', onclick: () => void download() }, 'Download spec sheet'), specNote = h('p', { class: 'note' }, 'The spec sheet describes the recipe now in the lab.');
  const picked = h('div', { class: 'picked', hidden: true }, pickTitle, pickText, tinBox, h('div', { class: 'acts' }, load, undo, spec), specNote);
  const list = h('div', { class: 'scroll' }), listBox = h('details', { hidden: true }, h('summary', {}, 'The best paints as a table'), list);
  const src = (id: 'calcite' | 'glass' | 'rutile' | 'acrylic', name: string) => h('li', {}, `${name}: ${BASIS[id]}. `, h('a', { href: FACTOR[id]!.url, target: '_blank', rel: 'noopener' }, FACTOR[id]!.source));
  const sure = h('div', { class: 'sure' }), gapNote = h('p'), sayGap = () => { gapNote.textContent = `All cooling figures are predictions. Outdoors at peak sun, a real cooling film ran about ${st.delta(NOON_GAP)} warmer than this model.`; }; sayGap();
  const link = (t: string, u: string) => h('a', { href: u, target: '_blank', rel: 'noopener' }, t), rule = (name: string, control: Node) => h('div', {}, h('span', { class: 'cap' }, name), control);

  const more = closer('Try the search', [
    h('div', { class: 'rules' }, rule('Find strong cooling with', goal.el), rule('Weather', weather.el), fill.el,
      h('div', { class: 'seed' }, h('label', { for: 'search-seed' }, 'Seed'), seedIn, h('span', { class: 'note' }, 'The same seed repeats the same search.'))),
    h('div', { class: 'runbar' }, inner.go, again, h('div', { class: 'prog' }, inner.bar, inner.status)),
    box, h('p', { class: 'note' }, 'Each egg is one paint. White eggs are unbeaten: nothing else tested cools more for less. The dark line joins them, and pale lines show earlier rounds. Press an egg to load it in the lab.'),
    walkBox, listBox, picked,
    h('h3', {}, 'How sure is this?'), sure, gapNote,
    h('h3', {}, 'How the search works'),
    h('p', {}, 'The method is NSGA-II, a standard evolutionary search. It scores every paint on two goals at once, keeps the ones no other paint beats on both, and mixes and mutates those to make the next round. Each paint gets a full light and heat calculation at every fourth wavelength; the final line is solved again at every wavelength.'),
    h('p', {}, 'It can change the shares and grain sizes of eggshell, waste glass and titanium dioxide, and the thickness from 50 to 600 µm. The roof, the shell residue and the grain packing come from the recipe in the lab. Barium sulfate is left out because we found no footprint figure for it. Paints more than 50 W/m² worse than ordinary white paint are dropped.'),
    h('p', {}, 'Paint scrubs off more easily once filler passes about 46 to 53%, because the binder no longer fills the gaps. We start at 50%, inside that range, so a scrub test would still matter. Titanium dioxide gets there sooner, at about 35 to 40% in a 1995 paper in the Journal of Coatings Technology (all seen second-hand: ', link('coatings study', 'https://www.sciencedirect.com/science/article/abs/pii/S0300944017304174'), ', ', link('patent', 'https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/7041727'), ').'),
    h('h3', {}, 'Where the carbon figures come from'),
    h('p', {}, 'Raw materials only, in kg CO₂e per kg:'),
    h('ul', {}, src('calcite', 'Eggshell'), src('glass', 'Waste glass'), src('rutile', 'Titanium dioxide'), src('acrylic', 'Acrylic')),
    h('p', {}, 'The saving comes from leaving out titanium dioxide and using less binder. Mined limestone powder has a figure as low as eggshell or lower, so carbon is no reason to pick shell over limestone; using up waste is. Milling shell to under a micron takes more energy than the figure above covers.'),
    h('p', {}, `Weights use handbook densities in g/cm³: calcite ${DENSITY.calcite}, glass ${DENSITY.glass}, titanium dioxide ${DENSITY.rutile}, barium sulfate ${DENSITY.barite}, acrylic ${DENSITY.acrylic}. Air in the film follows a trend measured on `, link('barium sulfate paint', 'https://arxiv.org/abs/2609.34870'), '. The same study found more air, 62.5%, in paint with 60% titanium dioxide, so thin titanium-rich results here are less certain. The thin bar on the chosen egg shows how its cooling moves between fully clustered and perfectly dispersed grains.'),
  ], 'Try the search yourself');
  at('prog').append(page.bar, page.status); at('acts').append(page.go); at('found-acts').append(more.button); el.append(live, more.sheet);
  const figure = feeds.live ? null : h('div', { class: 'figure', hidden: true }, show); if (figure) el.append(figure);

  // ---- words ---------------------------------------------------------------------------------------------------
  const short: Record<string, string> = { calcite: 'eggshell', glass: 'waste glass', rutile: 'titanium dioxide', barite: 'barium sulfate', iron: 'iron oxide' };
  const mix = (r: Recipe) => r.fillers.filter(f => f.share > 0).sort((a, b) => b.share - a.share).map(f => `${+(f.share * 100).toFixed(1)}% ${short[f.id]}`).join(', ') || 'No filler';
  const grains = (r: Recipe) => r.fillers.filter(f => f.share > 0).sort((a, b) => b.share - a.share).map(f => `${+(f.share * 100).toFixed(1)}% ${short[f.id]} in ${f.d50.toFixed(2)} µm grains`).join(', ');
  const place = () => DAY[scene].id === 'tropics' ? 'in the humid tropics' : `at ${DAY[scene].name.toLowerCase()}`;
  let cut = 0; // rounds done when a slow device stopped early
  /** The cheapest paint so far that cools at least as well as white paint, before the careful check at the end. */
  const soFar = () => white ? front.find(c => c.p[scene] >= white.p[scene] && xOf(c, axis) < xOf(white, axis)) : undefined;
  const named = (r: Recipe) => upper(r.fillers.some(f => f.id === 'rutile' && f.share > pvcOf(r) * 0.2) ? 'a new mix' : makers(r));
  function headline() {
    if (figure) figure.hidden = state !== 'done';
    head.textContent = state === 'done' ? match ? 'A computer bred a better paint.' : 'A computer looked for a better paint.' : state === 'idle' ? 'Let a computer breed a better paint.' : 'A computer is breeding a better paint.';
    intro.textContent = `Each egg is one recipe, tested in the model. Every layer is a new round, bred from the best of the last. The goal is strong cooling for less ${axis === 'foot' ? 'carbon' : 'weight'}.`;
    sure.replaceChildren(); const limit = pvcOf(st.recipe) > cap + .005 ? ` The search stops at ${Math.round(cap * 100)}% filler, because paint with more scrubs off more easily. This paint has ${Math.round(pvcOf(st.recipe) * 100)}%.` : '';
    if (state !== 'done') {
      const lead = state === 'idle' ? undefined : soFar(), kind = axis === 'foot' ? 'carbon' : 'weight', many = cands.length;
      title.textContent = state === 'idle' ? 'The finding appears here.' : lead ? `So far, ${less(1 - xOf(lead, axis) / xOf(white, axis))} less ${kind} than white paint.` : many ? `${many} paints tested so far.` : 'The search is starting.';
      lede.textContent = state === 'idle' ? 'Start the search to see what a computer can find.' : `${lead ? `${named(lead.r)} could match its cooling, in the best of ${many} recipes so far.` : many ? 'None matches white paint for less yet.' : 'The first paints are being tested.'} ${state === 'pause' ? 'The search is paused, so this number may still change.' : 'The search is still running, so this number may change.'}`;
      fine.textContent = 'Every result is a prediction from the model, not a measurement.' + limit; return;
    }
    const what = axis === 'foot' ? 'carbon' : 'weight';
    if (!match) { title.textContent = 'This search found nothing better than white paint.'; lede.textContent = `No recipe matched its cooling ${place()} with less ${what}. Search again, or change the rules.`; fine.textContent = 'Every result is a prediction from the model, not a measurement.'; return; }
    const r = match.r, lead = match.p[scene] - white.p[scene], miss = DAY[scene].w.sun * WORST, close = lead < miss, n = coats(r.thickness), mineNow = encode(st.recipe) === encode(r), dt = r.thickness - st.recipe.thickness, warm = roof?.[scene] ?? 0;
    title.textContent = `${named(r)} could match white paint with ${less(1 - xOf(match, axis) / xOf(white, axis))} less ${what}.`;
    // a real film ran up to NOON_GAP warmer than the model, so only a clear margin counts as colder than the air
    lede.textContent = `A computer bred ${cands.length >= 200 ? 'hundreds of' : cands.length} recipes to find this ${COATS[n] ?? n}-\u2060coat paint. ${mineNow ? 'It is now the paint in your lab' : `It is ${Math.abs(dt) < 5 ? 'a different mix from' : dt < 0 ? 'a thinner coat than' : 'a thicker coat than'} the paint on this page`}, and in the model its roof ${warm > 2 ? 'runs warmer than the air' : warm < -NOON_GAP - 1 ? 'stays colder than the air' : 'stays near air temperature'}.`;
    const [a, b] = savingRange(r, white.r).map(v => Math.floor(v * 100));
    fine.textContent = `${axis === 'foot' ? `Raw materials only${a === b ? '' : `: ${a}% to ${b}% less, depending on the figures used`}.` : 'A prediction for dry paint, not a measurement.'}${close ? ' Cooling this close needs a real test.' : ''}${cut ? ` This device stopped the search early, after ${cut} rounds. A full search may find a better match.` : ''}${limit}`;
    sure.replaceChildren(...[`${upper(place())} the match leads ordinary white paint by ${lead < 1 ? 'under 1' : Math.round(lead)}\u00a0W/m², and it stays ahead at all three grain-packing settings when both paints use the same one. Our model\u2019s worst miss on a published paint${r.thickness <= 150 ? ', also a thin coat,' : ''} was about ${Math.round(miss)}\u00a0W/m²${close ? ', so treat this as a recipe to test' : ''}.${match.p[scene] < 0 && white.p[scene] < 0 ? ' In this weather both would run warmer than the air.' : ''}`, ...meaning()].map(q => h('p', {}, q)));
  }
  /** The fillers that make up most of a paint. */
  const makers = (r: Recipe) => { const all = pvcOf(r); return r.fillers.filter(f => f.share > all * 0.2).sort((a, b) => b.share - a.share).map(f => short[f.id]).join(' and '); };
  /** What the match means, for the sheet. */
  function meaning(): string[] {
    const r = match!.r;
    if (axis === 'foot') {
      const [a, b] = savingRange(r, white.r), be = breakEven(r, white.r), bind = lessBinder(r, white.r), ti = r.fillers.some(f => f.id === 'rutile' && f.share > 0);
      return [`${Math.floor(a * 100) === Math.floor(b * 100) ? `The saving stays near ${less(a)}` : `The carbon saving runs from ${less(a)} to ${less(b)}`} across the figures we found.${bind > 0.05 ? ` Dry binder may cost more than those figures say, which would shrink the saving. This coat needs ${less(bind)} less binder, so most of it would remain.` : ''}`,
        be ? `Washing and fine milling of the shell are not counted. They would have to lift eggshell to ${be.toFixed(1)} kg CO₂e per kg, from the roughly 0.07 we found for coarse grinding, before white paint drew level.` : '',
        ti ? '' : 'The model probably flatters white paint. Against one lab\u2019s titanium dioxide coatings it came out 3 to 8 points too bright.'].filter(Boolean);
    }
    const ti = parts(r).find(p => p.id === 'rutile')?.share ?? 0, f = match!.foot!, gap = f >= white.foot! ? `${Math.round((f / white.foot! - 1) * 100)}% higher than` : `${less(1 - f / white.foot!)} lower than`;
    return [[ti > 0.05 ? 'To save weight the search went for a very thin coat rich in titanium dioxide.' : '', `Its raw-material carbon is ${gap} white paint's.`, thrift !== null && f > thrift * 1.3 ? `The low-carbon search got down to ${thrift.toFixed(2)} kg CO₂e, against ${f.toFixed(2)} here.` : '',
      ti > 0.35 ? 'It may scrub off easily, since titanium dioxide paint runs short of binder at about 35 to 40%.' : '', ti > 0.3 ? 'Trust this one less: in the one study that measured it, titanium-rich paint held more air than our model assumes, and the model makes titanium dioxide scatter too strongly.' : ''].filter(Boolean).join(' ')];
  }
  const changes = (a: Recipe, b: Recipe) => {
    const out: string[] = [], dt = Math.round(a.thickness - b.thickness); if (Math.abs(dt) >= 5) out.push(`${Math.abs(dt)} µm ${dt < 0 ? 'thinner' : 'thicker'}`);
    const dp = Math.round((pvcOf(a) - pvcOf(b)) * 100); if (Math.abs(dp) > 1) out.push(`${Math.abs(dp)} points ${dp < 0 ? 'less' : 'more'} filler`);
    for (const f of a.fillers) { const g = b.fillers.find(q => q.id === f.id)!; if (f.share > 0 && g.share <= 0) out.push(`${short[f.id]} added`); else if (f.share <= 0 && g.share > 0) out.push(`no ${short[f.id]}`); else if (f.share > 0.05 && Math.abs(f.d50 / g.d50 - 1) > 0.05) out.push(`${f.d50 < g.d50 ? 'finer' : 'coarser'} ${short[f.id]}`); }
    const dm = Math.round((mass(a) / mass(b) - 1) * 100); if (dm) out.push(`${Math.abs(dm)}% ${dm < 0 ? 'lighter' : 'heavier'}`);
    return out;
  };

  // ---- drawing -------------------------------------------------------------------------------------------------
  const view = () => {
    if (!white) return;
    const floor = white.p[scene] - SLACK, at = (c: Cand) => xOf(c, axis), save = match && state === 'done' ? 1 - at(match) / at(white) : 0;
    const own = axis === 'mass' || mine.foot !== null, tin: Mark = { c: white, label: 'Ordinary white paint', kind: 'white' }, all: Mark[] = [tin], few: Mark[] = [tin];
    if (axis === 'mass') all.push({ c: lab, label: 'Lab barium paint', kind: 'lab' });
    if (own && !(shown && encode(mine.r) === encode(shown.r))) all.push({ c: mine, label: 'Your recipe', kind: 'mine' });
    if (own && !(match && encode(mine.r) === encode(match.r))) few.push({ c: mine, label: 'This paint', kind: 'mine' });
    const found = match && save > 0.03 ? { from: white, to: match, text: `${less(save)} less ${axis === 'foot' ? 'carbon' : 'weight'}`, name: makers(match.r) === 'eggshell' ? 'Eggshell paint' : 'The match' } : null;
    const base = { axis, scene, weather: place(), yMax: white.p[scene] + HEADROOM, cands, front, match: found, running: state !== 'done' };
    chart.view = { ...base, xMax: at(white) * 1.12, yMin: white.p[scene] - 42, marks: few, shown: null, band: null };
    map.view = { ...base, xMax: axis === 'foot' ? at(white) * 1.12 : Math.max(at(lab) * 1.06, 0.8), yMin: floor, marks: all, shown, band };
    const about = `Scatter chart of ${cands.length} tested paints: ${axis === 'foot' ? 'carbon footprint' : 'dry weight'} across, cooling power at air temperature up. Weather: ${DAY[scene].name.toLowerCase()}. ${title.textContent}`;
    chart.el.setAttribute('aria-label', about); map.el.setAttribute('aria-label', `${about} The table below lists the best paints.`);
    feeds.search.set({ ...chart.view, fronts, describe, round: cands.length ? cands[cands.length - 1].round : 0 });
    if (state === 'done' || !reduced) for (const c of charts) c.draw();
  };
  let band: [number, number] | null = null, turn = 0;
  /** Updates the tins, the words and the chart for whatever is shown now. */
  async function refresh() {
    if (sorting) return; const id = ++turn, s = shown; headline(); view();
    walkBox.hidden = listBox.hidden = state !== 'done' || front.length < 2;
    picked.hidden = !s; if (!s) { band = null; return; }
    const i = front.indexOf(s); if (i >= 0) { walk.value = String(i); } walk.style.setProperty('--p', `${100 * +walk.value / Math.max(1, front.length - 1)}%`);
    walk.setAttribute('aria-valuetext', `${mix(s.r)}, ${s.r.thickness} micrometres, ${Math.round(s.p[scene])} watts per square metre`);
    const loaded = encode(st.recipe) === encode(s.r), yours = loaded ? before : st.recipe;
    pickTitle.textContent = s === match ? (loaded ? 'The match, now in the lab' : 'What the match is made of') : loaded ? 'Your pick, now in the lab' : 'Your pick';
    const d = changes(s.r, yours); pickText.textContent = `${s.r.thickness} µm thick when dry, about ${coats(s.r.thickness)} brushed ${coats(s.r.thickness) === 1 ? 'coat' : 'coats'}, with ${mix(s.r)}. ${d.length ? `Against ${loaded ? 'the recipe you had' : 'the recipe in the lab'}: ${d.join(', ')}.` : 'It is the same as the recipe in the lab.'}`;
    load.hidden = loaded; undo.hidden = !loaded || encode(before) === encode(s.r);
    const [a, b, c] = await Promise.all([reach(s.r), reach(yours), reach(white.r)]); if (id !== turn) return;
    const col = (t: string, r: Recipe, v: number[][], main = false): Column => ({ title: t, r, main, power: `${minus(v[scene][0])} W/m²`, range: `${minus(Math.min(...v[scene]))} to ${minus(Math.max(...v[scene]))}` });
    tinBox.replaceChildren(tins([col(s === match ? 'The match' : 'Your pick', s.r, a, true), col(loaded ? 'You had' : 'In the lab', yours, b), col('White paint', white.r, c)]));
    band = [Math.min(...a[scene]), Math.max(...a[scene])]; view();
  }
  function pick(c: Cand | undefined, live: boolean) {
    if (!c) return;
    if (encode(st.recipe) !== fromHere) before = st.recipe;
    fromHere = encode(c.r); shown = c; band = null; st.setRecipe(structuredClone(c.r), live); void refresh();
  }
  function table() {
    const n = Math.min(12, front.length), rows = Array.from({ length: n }, (_, i) => front[Math.round(i * (front.length - 1) / Math.max(1, n - 1))]);
    list.replaceChildren(h('table', {}, h('thead', {}, h('tr', {}, ...['Load', 'Paint', 'Thickness', 'Carbon, kg CO₂e', 'Weight', 'Cooling'].map((t, i) => h('th', { scope: 'col', class: i > 1 ? 'n' : '' }, t)))),
      h('tbody', {}, ...rows.map(c => h('tr', {}, h('td', {}, h('button', { type: 'button', class: 'btn small', 'aria-label': `Use ${mix(c.r)}, ${c.r.thickness} µm`, onclick: () => pick(c, false) }, 'Use')), h('td', {}, grains(c.r)), h('td', { class: 'n' }, `${c.r.thickness} µm`), h('td', { class: 'n' }, c.foot!.toFixed(3)), h('td', { class: 'n' }, `${Math.round(c.mass * 1000)} g`), h('td', { class: 'n' }, `${minus(c.p[scene])} W/m²`))))));
  }

  // ---- the search ----------------------------------------------------------------------------------------------
  /** Unbeaten paints among everything given, cheapest first. */
  const unbeaten = (cs: Cand[]) => {
    const ok = cs.filter(c => c.p[scene] >= white.p[scene] - SLACK), out: Cand[] = []; let best = -Infinity;
    for (const c of ok.sort((a, b) => xOf(a, axis) - xOf(b, axis) || b.p[scene] - a.p[scene])) if (c.p[scene] > best) { best = c.p[scene]; out.push(c); }
    return out;
  };
  /** Lowest unbeaten paint that cools at least as well as white paint at all three packing settings. */
  async function findMatch(t: number) {
    const w = (await reach(white.r))[scene];
    for (const c of front) { if (xOf(c, axis) >= xOf(white, axis)) break; if (c.p[scene] < w[0]) continue; const v = (await reach(c.r))[scene]; if (t !== token) return null; if (v.every((q, i) => q >= w[i])) { const o = await eng.weatherRaw(c.r, ROWS, 0, 23, 1); if (t === token) roof = DAY.map((d, i) => o[2 * i] - 273.15 - d.w.airC); return c; } }
    return null;
  }
  const hold = (on: boolean) => { if (on && state === 'run') state = 'pause'; else if (!on && state === 'pause') { if (rerun) { void run(LONG); return; } state = 'run'; wake?.(); wake = null; } buttons(); headline(); };
  const buttons = () => {
    for (const q of both) { q.go.textContent = state === 'run' ? 'Pause' : state === 'pause' ? 'Carry on' : state === 'done' ? 'Search again' : 'Start the search'; q.bar.classList.toggle('over', state === 'done' || state === 'idle'); }
    again.hidden = state !== 'pause'; if (state === 'pause') tell(`Paused. ${said.replace(/^Paused\. /, '')}`);
  };
  let auto = false; // paused by us because nobody is looking
  const awake = (on: boolean) => {
    seen = on; for (const c of charts) c.visible(seen && !document.hidden);
    if (!looking()) { if (state === 'run') { auto = true; hold(true); } return; }
    if (stale) { stale = false; void mineNow(); }
    if (auto) { auto = false; hold(false); } else if (rerun && state === 'done') void resort(); // a pause made by hand stays a pause
  };

  const refs = async () => { const v = await Promise.all([solved(preset('white')), solved(preset('lab')), solved(st.recipe)]); return () => { [white, lab, mine] = v; }; };
  async function run(size: typeof LONG) {
    const t = ++token; wake?.(); wake = null; auto = rerun = sorting = false;
    seed = Math.min(9999, Math.max(1, Math.round(+seedIn.value) || 1)); seedIn.value = String(seed);
    like = st.recipe; cut = 0; cands = []; front = []; fronts = []; match = null; shown = null; band = null; for (const c of charts) c.clear(); state = 'run'; buttons(); progress(0); tell('Mixing the first random paints.');
    const top = cap, sc = scene, ax = axis;
    const set = await refs(); if (t !== token) return; set();
    void refresh();
    const ga = new Nsga2({ vars: VARS, size: size.size, first: size.first, seed }), total = size.first + size.size * size.rounds, floor = white.p[sc] - SLACK;
    let spent = 0, clock = performance.now(), round = 0;
    const say = () => { progress(Math.min(1, cands.length / total)); tell(`${(state as string) === 'pause' ? 'Paused. ' : ''}Round ${round} of ${size.rounds}. ${cands.length} paints tested in ${Math.round((spent + performance.now() - clock) / 1000)} s.`); };
    for (; round <= size.rounds; round++) {
      if ((state as string) === 'pause') { spent += performance.now() - clock; await new Promise<void>(ok => { wake = ok; }); clock = performance.now(); if (t !== token) return; }
      const batch = await Promise.all(ga.ask().map(async x => { const r = toRecipe(x, top, like), c = cand(r, await power(r, 4), round); if (t === token) { c.t = performance.now(); cands.push(c); if (!reduced) { for (const q of charts) q.draw(); feeds.search.touch(); } } return c; }));
      if (t !== token) return;
      ga.tell(batch.map(c => [xOf(c, ax), -c.p[sc]]), batch.map(c => Math.max(0, floor - c.p[sc])));
      const live = new Set(ga.f.map(f => f.join())); for (const c of cands) c.alive = live.has([xOf(c, ax), -c.p[sc]].join());
      front = unbeaten(cands); fronts.push({ round, pts: front.map(q => [xOf(q, ax), q.p[sc]]) }); say(); headline(); view(); if (!reduced) advance(round);
      if (round < size.rounds && spent + performance.now() - clock > 90000) break; // slow devices: stop with what we have
    }
    tell('Solving the best ones again at every wavelength.');
    const keep = sortFronts(front.map(c => [xOf(c, ax), -c.p[sc]]))[0].map(i => front[i]), n = Math.min(40, keep.length), thin = Array.from({ length: n }, (_, i) => keep[Math.round(i * (keep.length - 1) / Math.max(1, n - 1))]);
    await Promise.all(thin.map(async c => { c.p = await power(c.r, 1); })); if (t !== token) return;
    front = unbeaten(thin); const secs = (spent + performance.now() - clock) / 1000;
    match = await findMatch(t); if (t !== token) return;
    if (ax === 'foot') thrift = match?.foot ?? null;
    cut = round <= size.rounds ? round : 0; await finish(); progress(1); dispatchEvent(new Event('coldshell-next')); tell(`Done: ${cands.length} paints tested in ${secs.toFixed(0)} s.${round <= size.rounds ? ' Stopped early on this device.' : ''}`); live.textContent = title.textContent;
  }
  const advance = (round: number) => { for (const c of charts) c.advance(round); };
  async function finish() {
    state = 'done'; sorting = false; buttons(); for (const c of cands) c.alive = false; walk.max = String(Math.max(0, front.length - 1)); walkEnd.textContent = axis === 'foot' ? 'Least carbon' : 'Least weight';
    if (!shown || !front.includes(shown)) shown = match ?? front[Math.floor(front.length / 2)] ?? null;
    headline(); view(); advance(99); table(); await refresh();
  }
  /** Weather changed elsewhere: the paints tested so far already know their cooling in every scene, so just sort them again. */
  async function resort() {
    if (state === 'idle') { void refresh(); return; }
    if (state === 'pause' && !auto) { // show what is known, and let the reader decide when to go on
      rerun = true; front = unbeaten(cands); fronts = []; for (const c of charts) c.clear(); void refresh(); advance(99); tell(`Paused. The weather changed, so carrying on starts again for ${DAY[scene].name.toLowerCase()}.`); return;
    }
    if (state === 'done') sorting = true; // the finding on the page belongs to the old weather until this is through
    if (!looking()) { rerun = true; return; }
    if (state !== 'done') { void run(LONG); return; }
    rerun = false; const t = ++token, was = said.replace(/^Sorting .*?\. /, ''); tell(`Sorting the same paints for ${DAY[scene].name.toLowerCase()}. ${was}`); const f = unbeaten([...cands]); await Promise.all(f.map(async c => { c.p = await power(c.r, 1); })); if (t !== token) return;
    front = unbeaten(f); fronts = []; for (const c of charts) c.clear(); match = await findMatch(t); if (t !== token) return; if (shown && !cands.includes(shown)) shown = null; tell(was); await finish(); live.textContent = title.textContent;
  }

  // ---- spec sheet ----------------------------------------------------------------------------------------------
  async function download() {
    const r = structuredClone(st.recipe); spec.disabled = true; specNote.textContent = 'Solving all weathers with three packing settings.';
    try {
      const rows = Float64Array.from(SCENES.flatMap(q => [q.w.airC + 273.15, q.w.sun, q.w.waterMm, q.w.wind, NaN]));
      const sets = await Promise.all([r.order, 0, 1].map(async order => { const q = { ...r, order }; return { film: await eng.solve(q, 1), out: await eng.weatherRaw(q, rows, 0, 23, 1) }; }));
      const three = <T>(f: (q: typeof sets[number]) => T) => sets.map(f) as [T, T, T], gap = (d: number) => `${d < 0 ? '-' : '+'}${st.delta(Math.abs(d))}`;
      const text = specSheet({ recipe: r, version, noonGap: st.delta(NOON_GAP), link: `${location.href.split('#')[0]}#r-${encode(r)}`, film: three(q => q.film), scenes: SCENES.map((q, i) => ({ name: q.name, air: st.temp(q.w.airC, 0), sun: q.w.sun, water: q.w.waterMm, wind: q.w.wind, temps: three(z => st.temp(z.out[2 * i] - 273.15)), gaps: three(z => gap(z.out[2 * i] - 273.15 - q.w.airC)), power: three(z => z.out[2 * i + 1]) })) });
      specNote.textContent = await saveFile('coldshell-spec-sheet.txt', text) === 'saved' ? 'Saved as coldshell-spec-sheet.txt.' : 'Downloads are blocked here, so the sheet was copied to your clipboard.';
    } catch { specNote.textContent = 'The sheet could not be made. Try again.'; } finally { spec.disabled = false; }
  }

  // ---- wiring --------------------------------------------------------------------------------------------------
  let timer = 0;
  async function mineNow() {
    if (!white) return; const r = st.recipe, c = await solved(r); if (r !== st.recipe) return; mine = c;
    const set = r.substrate !== like.substrate || r.impurityK !== like.impurityK || r.order !== like.order;
    if (state === 'done' && set) tell('The roof or shell setting in the lab has changed. Search again to use it.');
    void refresh();
  }
  st.on('recipe', () => {
    clearTimeout(timer); timer = window.setTimeout(() => { if (looking()) void mineNow(); else stale = true; }, 260);
  });
  st.on('unit', sayGap);
  st.on('scene', () => { const i = DAY.findIndex(q => q.id === st.scene.id); if (quiet || i < 0 || i === scene) return; scene = i; weather.set(DAY[i].id); void resort(); });
  headline(); buttons();
  document.addEventListener('visibilitychange', () => awake(seen));
  const begin = () => { if (!begun) { begun = true; void run(QUICK); } };
  whenVisible(el, begin, awake, '-80px');
  addEventListener('coldshell-warm', e => { const on = (e as CustomEvent<boolean>).detail && state !== 'done'; if (on === ahead) return; ahead = on; if (on && !begun) begin(); else awake(seen); });
}
