/** Why eggshell, how much, at what cost, how many coats, and is real shell white enough? */
import { DEFAULT, NOON_GAP, SCENES, type Store } from '../store.ts';
import type { Recipe } from '../core/types.ts';
import { closer, h, whenVisible } from '../ui/dom.ts';
import { fromPreset, PRESETS } from '../ui/recipe.ts';
import { CoatChart } from './shell-coats.ts';
import { about, bill, COATS, COAT_UM, DARKNESS, eggs, matchShade, roofsPerYear, shellKg, type Shade } from './shell-model.ts';
import { EggWall } from './shell-wall.ts';
import './shell.css';

const NOON = SCENES[0].w, WHITE = fromPreset(PRESETS.find(p => p.id === 'white')!.r);
const REAL = [
  { r: .96, what: 'Eggshell in a plastic film', who: 'Wu and others, 2023', url: 'https://doi.org/10.1021/acsami.3c06296', more: '' },
  { r: .91, what: 'Eggshell and starch coating', who: 'Song and others, 2025', url: 'https://doi.org/10.1002/adfm.202513897', more: 'We have read only the abstract.' },
  { r: .77, what: 'Oyster shell in a plastic film', who: 'Polymers journal, 2025', url: 'https://doi.org/10.3390/polym17030275', more: '1 mm thick. Shell alone does not guarantee a bright coat.' },
];
const pct = (v: number) => `${Math.round(v * 100)}%`, LOW = Math.min(...REAL.map(q => q.r)), HIGH = Math.max(...REAL.map(q => q.r));
const usd = (v: number) => `$${v < 10 ? Math.max(1, Math.round(v)) : about(v)}`, kg = (v: number) => v > 0 && v < .05 ? 'under 0.1\u00a0kg' : `${v < 10 ? v.toFixed(1) : about(v)}\u00a0kg`;
const a = (t: string, href: string) => h('a', { href, rel: 'noopener' }, t);
const million = (v: number) => v >= 1e9 ? `${about(v / 1e9)} billion` : v >= 1e6 ? `${about(v / 1e6)} million` : about(v);

export function mount(el: HTMLElement, st: Store) {
  const wall = new EggWall(eggs(DEFAULT)), chart = new CoatChart(st);
  const title = h('h2'), sum = h('p', { class: 'lede' }), risk = h('p', { class: 'fine' }), sums = h('p'), carbon = h('p'), rows = h('tbody'), realIntro = h('p'), tail = h('p', { class: 'note' });
  const real = REAL.map(q => {
    const out = h('p', { class: 'would num' }), more = h('span', {}, q.more);
    return { q, out, more, el: h('li', {}, h('b', { class: 'big' }, pct(q.r)), h('h4', {}, q.what), out, h('p', { class: 'note' }, a(q.who, q.url), '. ', more)) };
  });
  const whiteness = h('div', { class: 'part real' }, h('h3', {}, 'Is real shell white enough?'), realIntro, h('ul', { class: 'cases' }, ...real.map(r => r.el)));
  const coats = h('div', { class: 'part coats' }, chart.title, chart.read, chart.svg, tail);
  const more = closer('Can waste shell make good paint?', [whiteness, coats,
    h('div', { class: 'part' }, h('h3', {}, 'Why shell, if limestone would do?'),
      h('p', {}, 'Both are mostly calcium carbonate, so mined limestone would work about as well. Shell uses up a waste, and grinding it makes about as much carbon. The big saving is leaving out titanium dioxide, the white pigment in ordinary paint.'),
      h('table', {}, h('caption', {}, 'White powder for one 100 m² roof'), h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Powder'), h('th', { scope: 'col' }, 'Cost'), h('th', { scope: 'col' }, 'Carbon (CO₂e)'))), rows), carbon,
      h('p', { class: 'note' }, 'Rough guides only. ', a('Limestone prices', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8291997/'), ' are from 2005. The ', a('titanium dioxide price', 'https://pubs.usgs.gov/periodicals/mcs2026/mcs2026-titanium-minerals.pdf'), ' is a 2025 US import estimate, and that and the ', a('limestone carbon figure', 'https://calcium-carbonate.org.uk/media/v2ppjdv5/epd-ultra-fine-gcc-dry.pdf'), ' were seen second-hand. Carbon for shell counts grinding, but no washing, drying or extra-fine milling.')),
    h('div', { class: 'part' }, h('h3', {}, 'How we counted the eggs'), sums)], 'Whiteness, coats and cost');
  el.append(title, sum, h('div', { class: 'show wall' }, wall.canvas), risk, more.button, more.sheet);

  /** Everything that is plain arithmetic, so it follows a drag without waiting for the solver. */
  const count = () => {
    const r = st.recipe, n = eggs(r), b = bill(r, WHITE), shell = shellKg(r);
    title.textContent = n ? `One roof. ${about(n)} ${n === 1 ? 'egg' : 'eggs'}.` : 'This recipe has no eggshell in it.';
    sum.textContent = n ? `The paint would use the shells, which are waste. Egg\u2011processing plants threw out about 2.3 million tonnes in 2018. All of it could cover about ${million(roofsPerYear(r))} roofs of 100\u00a0m².` : 'Add some in the recipe and the trays fill up. One egg gives about 6\u00a0g of shell.';
    risk.hidden = !n; risk.textContent = `The biggest risk is dull shell. Egg and oyster shell coatings reflected ${Math.round(LOW * 100)} to ${pct(HIGH)} of sunlight. At ${pct(LOW)}, the model’s roof is hotter than noon air.`;
    wall.canvas.setAttribute('aria-label', n ? `A wall of egg trays beside a person, drawn to scale: about ${about(n)} eggs.` : 'A person beside an empty space, holding one egg.');
    wall.set(n);
    sums.replaceChildren(n ? `A 100 m² roof would take about ${about(shell, 3)}\u00a0kg of ground shell. ` : '', 'An egg weighs about 60 g and a tenth of that is shell, so each one gives 6\u00a0g. The picture shows every egg, 30 to a tray, at the same scale as the person. Egg-processing plants threw out about ', a('2.3 million tonnes of shell', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8291997/'), ' in 2018.', n ? ` Collected and cleaned, all of it would cover about ${million(roofsPerYear(r))} roofs like this one.` : '');
    const known = Number.isFinite(b.coat.ours);
    carbon.textContent = known ? `With the acrylic binder counted too, this whole dry coat comes to about ${kg(b.coat.ours)} of CO₂e, against ${kg(b.coat.white)} for ordinary white paint 200\u00a0µm thick.` : 'We found no trustworthy carbon figure for one of the powders in this recipe, so we give no total for the coat.';
    const row = (name: string, cost: string, co2: number) => h('tr', {}, h('th', { scope: 'row' }, name), h('td', {}, cost), h('td', { class: 'num' }, kg(co2), h('i', { style: `width:${(100 * co2 / Math.max(b.tio2.co2, b.lime.co2, b.shell.co2)).toFixed(1)}%` })));
    rows.replaceChildren(...(n ? [row(`${kg(shell)} of eggshell, this recipe`, 'No price found', b.shell.co2), row(`${kg(shell)} of limestone instead`, `${usd(b.lime.usd[0])} to ${usd(b.lime.usd[1])}`, b.lime.co2)] : []), row(`${kg(b.tio2.kg)} of titanium dioxide, in ordinary white paint`, usd(b.tio2.usd), b.tio2.co2));
  };
  const span = (d: number) => { // the model's figure, and that figure with the noon gap added
    const w = d + NOON_GAP, f = (v: number) => st.delta(Math.abs(v)), bare = (v: number) => f(v).split('\u00a0')[0];
    return w < 0 ? `${bare(w)} to ${f(d)} colder than the air` : d >= 0 ? `${bare(d)} to ${f(w)} hotter than the air` : `anywhere from ${f(d)} colder than the air to ${f(w)} hotter`;
  };
  let shades: Shade[] | null = null;
  const words = () => {
    tail.textContent = `The shaded bands add ${st.delta(NOON_GAP)}, which is how much warmer a real barium sulfate film ran than this model at noon. The weather here is always a clear summer noon with ${st.temp(NOON.airC, 0)} air. Click, drag or use the arrow keys to set your thickness.`;
    real[0].more.textContent = `Outdoors in Texas it ran ${st.delta(4.1)} colder than the air around midday, under a clear plastic cover.`;
    const none = !shellKg(st.recipe);
    real.forEach(({ q, out }) => { const m = shades && matchShade(shades, q.r); out.textContent = none ? 'No shell in this recipe to darken.' : !shades ? 'Working it out' : m ? `Our roof would be ${span(m.d)}.` : 'This recipe cannot reach that, however clean the shell.'; });
    realIntro.textContent = `Others have measured how much sunlight real shell coatings reflect, and our idea builds on their work. Theirs are different materials from our paint. So we darkened the shell in our model until this recipe reflected the same share, then worked out the roof at summer noon. The warmer figure in each range adds the ${st.delta(NOON_GAP)} that a real film ran warmer than this model at noon.`;
  };

  /** Results of the last recipe stay in view, faded, until the new ones are ready. */
  const fade = (e: HTMLElement, on: boolean) => { e.classList.toggle('old', on); e.setAttribute('aria-busy', String(on)); };
  let open = false, near = false, white: number[] | null = null, ours: number[] | null = null, keyC = '', keyS = '', timer = 0, seq = 0;
  const roof = async (rs: Recipe[]) => (await Promise.all(rs.map(r => st.engine.weather(r, [NOON])))).map(o => o[0].surfaceC - NOON.airC);
  /** Worked out once as the section comes near, then again only while the sheet is open. The curve does not depend on the current thickness, so dragging along it needs no new solve. */
  const solve = async () => {
    if (!(open || near && !keyS) || st.coarse) return;
    const r = st.recipe, id = ++seq, { thickness, ...rest } = r, kC = JSON.stringify(rest), kS = kC + thickness;
    white ??= await roof(COATS.map(n => ({ ...WHITE, thickness: n * COAT_UM })));
    if (kC !== keyC) { const d = await roof(COATS.map(n => ({ ...r, thickness: n * COAT_UM }))); if (id !== seq) return; keyC = kC; ours = d; }
    if (id !== seq) return;
    fade(coats, false); chart.set(ours!, white);
    if (kS === keyS) { fade(whiteness, false); words(); return; }
    if (shellKg(r)) {
      const dark = DARKNESS.map(k => ({ ...r, impurityK: 10 ** k })), [d, f] = await Promise.all([roof(dark), Promise.all(dark.map(q => st.engine.solve(q)))]);
      if (id !== seq) return; shades = DARKNESS.map((logK, i) => ({ logK, r: f[i].rSolar, d: d[i] }));
    }
    keyS = kS; fade(whiteness, false); words();
  };
  const later = () => { clearTimeout(timer); timer = window.setTimeout(() => void solve().catch(e => console.error('shell', e)), 200); };
  st.on('recipe', () => { count(); const { thickness: _, ...rest } = st.recipe, same = JSON.stringify(rest) === keyC; fade(whiteness, true); fade(coats, !same); if (same) chart.draw(); });
  st.on('film', later);
  st.on('unit', () => { chart.draw(); words(); });
  count(); words();
  whenVisible(wall.canvas, () => {}, on => wall.awake(on), '100px');
  whenVisible(wall.canvas, () => wall.reveal(), undefined, '-12%');
  whenVisible(more.sheet, () => {}, on => { open = on; if (on) later(); });
  whenVisible(el, () => {}, on => { near = on; if (on) later(); });
}
