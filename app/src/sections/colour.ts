import './colour.css';
import { NS, type Film } from '../core/types.ts';
import { NOON_GAP, type Store } from '../store.ts';
import { closer, h, s, whenVisible } from '../ui/dom.ts';
import { coolest, ordinary, resample, sunlight, toXYZ, type Table } from './colour-solver.ts';
import { spectralColour } from './spectrum-physics.ts';

/** The fan, left to right. */
const DECK: [string, string][] = [['Charcoal', '#33363a'], ['Slate', '#56616b'], ['Pewter', '#9a9ea0'], ['Sea blue', '#2f6c8f'], ['Forest green', '#2f4f3a'], ['Olive', '#77773f'], ['Sage', '#9dae92'],
  ['Cream', '#efe3c8'], ['Sand', '#d8c29a'], ['Ochre', '#c98a2b'], ['Clay pink', '#c99383'], ['Terracotta', '#b85c3c'], ['Brick', '#8e3b2e'], ['Plum', '#5b3a4c']];
interface Answer { exact: boolean; scale: number; ideal: Float64Array; plain: Float64Array; /** share of sunlight absorbed */ aIdeal: number; aPlain: number; /** degrees against the air */ dIdeal: number; dPlain: number }
/** Light we cannot see is drawn in grey. */
const INVISIBLE = '#c5cddd';
const pct = (v: number, d = 0) => `${(v * 100).toFixed(d)}%`;
const dimmed = (hex: string, k: number) => '#' + [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255, l = (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) * k; return Math.round(255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0'); }).join('');

export async function mount(el: HTMLElement, st: Store) {
  const res = await fetch(new URL('data/colour.json', document.baseURI)); if (!res.ok) throw new Error('Could not load the colour table');
  const t = await res.json() as Table, n = t.nm.length, total = sunlight(t, new Float64Array(n).fill(1));
  const seen = t.sun.reduce((a, v, i) => t.nm[i] >= 380 && t.nm[i] <= 780 ? a + v : a, 0) / total;
  let hex = '#b85c3c', name: string | null = 'Terracotta', cap = new Float64Array(n), done = new Map<string, Answer>(), job = 0;

  const title = h('h2', {}, 'The paint could come in colours, but the roof would get hotter.'), lede = h('p', { class: 'lede' }, 'A colour soaks up part of the sunlight. A smart colour would soak up as little as it can.'), fine = h('p', { class: 'fine' });
  const radios = new Map<string, HTMLInputElement>(), says = new Map<string, HTMLElement>(), cells = new Map<string, [HTMLElement, HTMLElement]>();
  const blades = DECK.map(([label, c], i) => {
    const input = h('input', { type: 'radio', name: 'roof-colour', value: c, class: 'vh', onchange: () => pick(c, label) }), say = h('span', { class: 'vh' }), rgb = [1, 3, 5].map(k => (parseInt(c.slice(k, k + 2), 16) / 255) ** 2.2), dark = rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722 < .2;
    radios.set(c, input); says.set(c, say);
    return h('label', { class: 'blade', title: label, style: `--c:${c};--i:${i};--on:${dark ? '#fff' : 'var(--ink)'}` }, input, h('span', { class: 'name' }, label, say));
  }), deck = h('div', { class: 'deck shut', role: 'radiogroup', 'aria-label': 'Roof colour' }, ...blades, h('i', { class: 'rivet' }));
  const figure = () => { const f = { big: h('b', { class: 'big' }, '\u2007'), name: h('span'), note: h('span') }; return { ...f, el: h('p', {}, f.big, f.note, f.name) }; };
  const plain = figure(), smart = figure(), bare = h('p', { class: 'bare' });

  const own = h('input', { type: 'color', id: 'own-colour', value: hex, oninput: () => pick(own.value, null) }), code = h('output', { for: 'own-colour', class: 'num' });
  const status = h('p', { class: 'status', hidden: true }), limits = h('p'), when = h('p');
  type Row = { el: HTMLElement; name: HTMLElement; say: HTMLElement; deg: HTMLElement; note: HTMLElement; strip: SVGElement };
  const row = (): Row => {
    const r = { name: h('b'), say: h('span'), deg: h('b', { class: 'num' }), note: h('span'), strip: s('svg', { class: 'strip', height: 48, role: 'img' }) } as unknown as Row;
    r.el = h('div', { class: 'row' }, h('p', { class: 'cap' }, r.name, r.say), h('div', { class: 'film' }, r.strip), h('p', { class: 'deg' }, r.deg, r.note));
    return r;
  };
  const best = row(), usual = row(), white = row(), rows = [best, usual, white], axis = s('svg', { class: 'axis', height: 46, 'aria-hidden': 'true' });
  white.strip.after(axis);
  const { button, sheet } = closer('How a smart colour stays cooler', [
    h('h3', {}, 'Where the sunlight goes'),
    h('p', {}, `Each strip is all the sunlight that lands on the roof. The lit part is sent back and the dark part turns into heat. Light we cannot see is drawn in grey, and it carries ${pct(1 - seen)} of the energy.`),
    h('div', { class: 'own' }, h('label', { for: 'own-colour' }, 'Try any colour'), own, code), status,
    h('div', { class: 'rows' }, best.el, usual.el, white.el),
    h('h3', {}, 'All the colours compared'), when,
    h('table', {}, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Colour'), h('th', { class: 'n', scope: 'col' }, 'Smart paint'), h('th', { class: 'n', scope: 'col' }, 'Ordinary paint'))),
      h('tbody', {}, ...DECK.map(([label, c]) => { const pair: [HTMLElement, HTMLElement] = [h('td', { class: 'n' }), h('td', { class: 'n' })]; cells.set(c, pair); return h('tr', {}, h('th', { scope: 'row' }, h('i', { style: `background:${c}` }), label), ...pair); }))),
    h('h3', {}, 'No pigment we know of is as good as the smart paint'), limits,
    h('p', {}, 'Some real pigments already beat the ordinary version. Iron oxide is one: add it to the recipe and watch its line climb past red in the chart called How a roof can be colder than the air.'),
    h('h3', {}, 'How we worked it out'),
    h('p', {}, 'Two paints look the same when three numbers match: the X, Y and Z of the CIE 1931 standard observer in average daylight (D65). We ask for the most reflected AM1.5 sunlight that keeps those three fixed, with reflectance between zero and your paint’s own at every 2\u00a0nm. This is a linear programme, so the answer is exact for that question, and its dual proves that nothing better exists.'),
    h('p', {}, 'The ordinary version is the smoothest visible spectrum with your colour, with its average carried on, flat, through the ultraviolet and near infrared.'),
    h('p', {}, 'Equal widths of a strip carry equal energy. The percentages average light from straight above and from all angles, so they differ slightly from the recipe panel, which counts only light from straight above. All three paints share your recipe’s heat glow and the weather you chose.'),
    h('p', {}, 'Fluorescent paints, which turn one colour of light into another, are left out. Your screen may show the colour slightly differently. Colour tables come from ', h('a', { href: 'https://github.com/colour-science/colour', target: '_blank', rel: 'noopener' }, 'colour-science'), '.'),
  ], 'See how a smart colour works');
  sheet.classList.add('colour-sheet');
  el.append(title, lede, h('div', { class: 'show' }, deck, h('div', { class: 'pair' }, plain.el, h('p', { class: 'hint' }, 'Choose a colour'), smart.el), bare), fine, button, sheet);

  // strips: x runs with accumulated sunlight energy, so lit area is reflected energy
  const edge = new Float64Array(n + 1); for (let i = 0; i < n; i++) edge[i + 1] = edge[i] + t.sun[i] / total;
  const stops = (id: string) => { // one stop every 4 nm in the visible, flat white outside it
    const g = s('linearGradient', { id, gradientUnits: 'objectBoundingBox' }), stop = (x: number, c: string) => g.append(s('stop', { offset: x.toFixed(4), 'stop-color': c }));
    const a = t.nm.indexOf(380), b = t.nm.indexOf(780); stop(0, INVISIBLE); stop(edge[a], INVISIBLE);
    for (let i = a; i <= b; i += 2) stop((edge[i] + edge[i + 1]) / 2, spectralColour(t.nm[i], t.x[i], t.y[i], t.z[i]));
    stop(edge[b + 1], INVISIBLE); stop(1, INVISIBLE); return g;
  };
  const at = (nm: number) => { let i = 0; while (i < n - 1 && t.nm[i + 1] <= nm) i++; const f = i < n - 1 ? (nm - t.nm[i]) / (t.nm[i + 1] - t.nm[i]) : 0, mid = (k: number) => (edge[k] + edge[k + 1]) / 2; return mid(i) + (i < n - 1 ? (mid(i + 1) - mid(i)) * f : 0); };
  function strip(r: Row, v: ArrayLike<number>, label: string) {
    const W = Math.floor(r.strip.parentElement!.clientWidth), H = 48; if (!W) return;
    r.strip.setAttribute('width', String(W)); r.strip.setAttribute('viewBox', `0 0 ${W} ${H}`); r.strip.setAttribute('aria-label', label);
    const id = `lit-${rows.indexOf(r)}`; let d = `M0 ${H}`;
    for (let i = 0; i < n; i++) { const y = (H * (1 - v[i])).toFixed(2); d += `L${(edge[i] * W).toFixed(2)} ${y}L${(edge[i + 1] * W).toFixed(2)} ${y}`; }
    // the first rectangle pins the gradient box to the full strip, whatever the height of the lit part
    r.strip.replaceChildren(s('defs', {}, stops(id), s('clipPath', { id: `${id}-c` }, s('path', { d: `${d}L${W} ${H}Z` }))), s('rect', { width: W, height: H, fill: '#08090d' }), s('rect', { width: W, height: H, fill: `url(#${id})`, 'clip-path': `url(#${id}-c)` }));
  }
  function ticks() {
    const W = Math.floor(axis.parentElement!.clientWidth), small = W < 480; axis.setAttribute('width', String(W)); axis.setAttribute('viewBox', `0 0 ${W} 46`); axis.replaceChildren();
    const put = (x: number, y: number, a: string, v: string) => axis.append(s('text', { x, y, 'text-anchor': a }, v));
    for (const nm of small ? [500, 700, 1000, 1600] : [400, 500, 600, 700, 800, 1000, 1200, 1600]) { const x = at(nm) * W; axis.append(s('path', { d: `M${x} 0v6` })); put(x, 21, 'middle', nm === 1600 ? '1.6 µm' : `${nm / 1000}`); }
    const a = at(380) * W, b = at(780) * W; axis.append(s('path', { d: `M${a} 28H${b - 3}M${b + 3} 28H${W}` })); put((a + b) / 2, 44, 'middle', small ? 'visible' : 'light we can see'); put((b + W) / 2, 44, 'middle', small ? 'near infrared' : 'near infrared, invisible');
  }

  const ceiling = (f: Film) => resample(t.nm, st.engine.info.lam, f.rNormal.map((v, i) => (v + f.rHemi[i]) / 2), NS) as Float64Array<ArrayBuffer>;
  function solve(c: string, f: Film, top: Float64Array): Answer {
    const a = coolest(t, top, toXYZ(c, t)), o = ordinary(t, top, a.xyz, a.r), full = sunlight(t, top), lost = (r: Float64Array) => Math.min(1, f.solarAbs + Math.max(0, full - sunlight(t, r)) / total);
    return { exact: a.exact, scale: a.scale, ideal: a.r, plain: o.r, aIdeal: lost(a.r), aPlain: lost(o.r), dIdeal: NaN, dPlain: NaN };
  }
  /** The recipe the current film belongs to. A new recipe arrives before its film does, and the two must not be mixed. */
  let made = st.recipe; st.on('film', () => { made = st.recipe; });
  /** Only absorbed sunlight differs between these paints, so the paint's own long-wave spectrum is kept and the sun is scaled to match. */
  async function heat(list: Answer[], f: Film, r = made) {
    const w = st.scene.w, rows = await st.engine.weather(r, list.flatMap(a => [a.aIdeal, a.aPlain]).map(a => ({ ...w, sun: w.sun * a / f.solarAbs })), 0, 23, 1, true);
    list.forEach((a, i) => { a.dIdeal = rows[2 * i].surfaceC - w.airC; a.dPlain = rows[2 * i + 1].surfaceC - w.airC; });
  }
  let ready = false, near = false, stale = true;
  async function refresh() {
    if (!ready || st.coarse) return;
    if (!near) { stale = true; return; } stale = false; // nothing is worked out while the section is far off screen
    const id = ++job, f = st.film, rec = made; cap = ceiling(f); const mine = new Map<string, Answer>();
    const first = solve(hex, f, cap); mine.set(hex, first); await heat([first], f, rec); if (id !== job) return;
    done = mine; show();
    for (const [, c] of DECK) if (!mine.has(c)) { mine.set(c, solve(c, f, cap)); await new Promise(r => setTimeout(r)); if (id !== job) return; }
    await heat([...mine.values()], f, rec); if (id !== job) return; if (mine.has(hex)) show(); else pick(hex, name); // the colour changed meanwhile
  }
  let picking = 0;
  function pick(c: string, label: string | null) {
    hex = c; name = label; paint(); if (!done.has(c)) { cancelAnimationFrame(picking); picking = requestAnimationFrame(async () => { const f = st.film, into = done, a = solve(c, f, cap); await heat([a], f); into.set(c, a); if (hex === c) show(); }); } else show();
  }
  function paint() {
    const on = name === null ? -1 : DECK.findIndex(d => d[1] === hex); blades.forEach((b, i) => b.style.setProperty('--part', String(on < 0 ? 0 : Math.sign(i - on)))); // the fan parts around the chosen blade
    own.value = hex; code.textContent = hex; radios.forEach((r, c) => { r.checked = name !== null && c === hex; });
  }
  const deg = (d: number, k = 0) => st.delta(Math.abs(d), k);
  const sign = (d: number, k = 0) => { const v = deg(d, k); return `${parseFloat(v) === 0 ? '' : d > 0 ? '+' : '\u2212'}${v}`; };
  const flat = (d: number) => Math.abs(st.unit === 'F' ? d * 1.8 : d) < 0.5;
  function show() {
    const a = done.get(hex); if (!a || !Number.isFinite(a.dIdeal)) return;
    const w = st.scene.w, d0 = st.result.surfaceC - w.airC, sun = w.sun > 0, noun = name?.toLowerCase() ?? 'matching', gain = a.dPlain - a.dIdeal;
    const than = (d: number) => flat(d) ? 'level with the air' : d > 0 ? 'hotter than the air' : 'colder than the air', where = (d: number) => flat(d) ? than(d) : `${deg(d)} ${than(d)}`;
    const kind = name ? `${noun} paint` : 'paint in your colour', same = flat(a.dIdeal - d0), cooler = `the roof could be up to ${deg(gain)} cooler`;
    title.textContent = !sun ? 'At night, every colour keeps a roof just as cool.' : !a.exact ? `This paint is too dark to be made in ${name ? noun : 'that colour'}.` : same ? `Smart ${kind} could stay as cool as paint with no colour.` : 'The paint could come in colours, but the roof would get hotter.';
    lede.textContent = !sun ? `Colour only matters while the sun is up. In the model, every one of these roofs is ${where(a.dIdeal)} tonight.`
      : !a.exact ? `It sends back too little light. The closest shade it can reach is ${Math.floor(a.scale * 100)}% as bright. ${flat(gain) ? 'In that shade, a smart paint would keep the roof no cooler than an ordinary one.' : `In that shade, ${cooler} with a smart paint than with an ordinary one.`}`
      : flat(gain) ? `Colour soaks up sunlight. With this recipe, even smart ${kind} would keep the roof no cooler than the ordinary kind.`
      : `Almost half of sunlight is light that we cannot see. Smart ${kind} would look the same but send that part back, so ${cooler} than with ordinary ${kind}.`;
    fine.hidden = !sun; fine.textContent = `The smart paint shown here is the best that physics allows in our model. No pigment we know of gets that far, and a real roof could be ${st.delta(NOON_GAP)} warmer.`;
    bare.hidden = !sun; bare.textContent = `With no colour added, the roof would be ${where(d0)}.`;
    limits.textContent = `The smart paint here sends back each wavelength fully or not at all. No pigment we know of does that, so this is the limit on top of your paint. A better recipe moves that limit.${sun ? ` Real roofs could also run warmer than these figures: a cooling film tested outdoors at peak sun was ${st.delta(NOON_GAP)} warmer than this model.` : ''}`;
    when.textContent = `How much hotter (+) or colder (\u2212) than the air each roof would be, with the weather set to ${st.scene.name.toLowerCase()}.`;
    const best1 = !a.exact ? `Smart ${noun}, closest shade` : `Smart ${noun} paint`, usual1 = !a.exact ? `Ordinary ${noun}, closest shade` : `Ordinary ${noun} paint`;
    const tell = (f: typeof smart, head: string, d: number, cls: string) => { f.big.textContent = flat(d) ? 'Same' : deg(d); f.name.textContent = `with ${head[0].toLowerCase()}${head.slice(1)}`; f.note.textContent = `${flat(d) ? 'temperature as the air' : than(d)}${sun ? '' : ' tonight'}`; f.big.className = `big ${flat(d) ? '' : d < 0 ? 'cold' : cls}`; };
    tell(plain, usual1, a.dPlain, 'hot'); tell(smart, best1, a.dIdeal, '');
    status.hidden = a.exact;
    if (!a.exact) status.replaceChildren(h('i', { style: `background:${dimmed(hex, a.scale)}` }), h('span', {}, `Your paint does not reflect enough light to be this colour. Keeping the hue, it can send back ${Math.floor(a.scale * 100)}% as much light, which looks like this. The results are for that shade.`));
    const fill = (r: Row, head: string, share: number, d: number, v: ArrayLike<number>) => {
      r.name.textContent = head; r.say.textContent = `sends back ${pct(1 - share, 1)} of sunlight`; r.deg.textContent = deg(d, 1); r.note.textContent = than(d);
      strip(r, v, `${head} ${r.say.textContent}. Lit wavelengths: ${bands(v)}.`);
    };
    fill(best, best1, a.aIdeal, a.dIdeal, a.ideal); fill(usual, usual1, a.aPlain, a.dPlain, a.plain); fill(white, 'Your paint without colour', st.film.solarAbs, d0, cap);
    done.forEach((q, c) => {
      const cell = cells.get(c); if (!cell || !Number.isFinite(q.dIdeal)) return;
      says.get(c)!.textContent = q.exact ? `, at best ${where(q.dIdeal)}` : ', too bright for this paint'; cell[0].textContent = q.exact ? sign(q.dIdeal) : `too bright, closest ${sign(q.dIdeal)}`; cell[1].textContent = sign(q.dPlain);
    });
  }
  /** Plain-text version of a strip for screen readers. */
  function bands(v: ArrayLike<number>) {
    const out: string[] = []; let from = -1;
    for (let i = 0; i <= n; i++) { const on = i < n && v[i] > 0.5; if (on && from < 0) from = i; if (!on && from >= 0) { out.push(`${t.nm[from]} to ${t.nm[i - 1]} nanometres`); from = -1; } }
    return out.join(', ') || 'none above half';
  }
  paint();
  whenVisible(deck, () => deck.classList.remove('shut'), undefined, '-12%'); // the fan opens once
  whenVisible(el, () => {
    ready = true; void refresh();
    // the strips have no width until the sheet opens
    let w = 0, wait = 0; new ResizeObserver(() => { const now = axis.parentElement!.clientWidth; if (!now || now === w) return; w = now; ticks(); show(); }).observe(axis.parentElement!);
    const soon = () => { clearTimeout(wait); wait = window.setTimeout(() => void refresh(), 120); };
    st.on('film', soon); st.on('scene', () => { job++; soon(); }); st.on('result', soon); st.on('unit', show);
  }, on => { near = on; if (on && stale) void refresh(); }, '900px');
}
