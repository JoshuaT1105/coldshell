import './colour.css';
import { NS, type Film } from '../core/types.ts';
import { NOON_GAP, type Store } from '../store.ts';
import { h, s, whenVisible } from '../ui/dom.ts';
import { coolest, luminance, ordinary, resample, sunlight, toXYZ, type Table } from './colour-solver.ts';
import { spectralColour } from './spectrum-physics.ts';

const DECK: [string, string][] = [['Cream', '#efe3c8'], ['Sand', '#d8c29a'], ['Ochre', '#c98a2b'], ['Clay pink', '#c99383'], ['Terracotta', '#b85c3c'], ['Brick', '#8e3b2e'], ['Plum', '#5b3a4c'],
  ['Sea blue', '#2f6c8f'], ['Slate', '#56616b'], ['Pewter', '#9a9ea0'], ['Sage', '#9dae92'], ['Olive', '#77773f'], ['Forest', '#2f4f3a'], ['Charcoal', '#33363a']];
interface Answer { exact: boolean; scale: number; ideal: Float64Array; plain: Float64Array; /** share of sunlight absorbed */ aIdeal: number; aPlain: number; /** degrees against the air */ dIdeal: number; dPlain: number }
const INVISIBLE = '#e9edf5';
const pct = (v: number, d = 0) => `${(v * 100).toFixed(d)}%`;
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
/** Ink where it is readable, otherwise plain black or white: one of the two always reaches 4.5 to 1. */
function textOn(hex: string) { const l = luminance(hex); return contrast(l, luminance('#0d1b3d')) >= 4.5 ? '#0d1b3d' : contrast(l, 1) >= 4.5 ? '#ffffff' : '#000000'; }
const dimmed = (hex: string, k: number) => '#' + [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255, l = (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) * k; return Math.round(255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0'); }).join('');

export async function mount(el: HTMLElement, st: Store) {
  const res = await fetch(new URL('data/colour.json', document.baseURI)); if (!res.ok) throw new Error('Could not load the colour table');
  const t = await res.json() as Table, n = t.nm.length, total = sunlight(t, new Float64Array(n).fill(1));
  const seen = t.sun.reduce((a, v, i) => t.nm[i] >= 380 && t.nm[i] <= 780 ? a + v : a, 0) / total;
  let hex = '#b85c3c', name: string | null = 'Terracotta', cap = new Float64Array(n), done = new Map<string, Answer>(), job = 0;

  const title = h('h2'), lede = h('p', { class: 'lede' }), limits = h('p', { class: 'limits' }), status = h('p', { class: 'status', hidden: true });
  const radios = new Map<string, HTMLInputElement>(), marks = new Map<string, HTMLElement>();
  const chips = DECK.map(([label, c], i) => {
    const input = h('input', { type: 'radio', name: 'roof-colour', value: c, class: 'vh', onchange: () => pick(c, label) }), mark = h('b', { class: 'num' }, '\u2007');
    radios.set(c, input); marks.set(c, mark);
    return h('label', { class: 'chip', style: `--c:${c};--i:${i - (DECK.length - 1) / 2}` }, input, h('span', { class: 'tag' }, h('span', {}, label), mark));
  });
  const own = h('input', { type: 'color', id: 'own-colour', value: hex, oninput: () => pick(own.value, null) }), code = h('output', { for: 'own-colour', class: 'num' });
  const deck = h('div', { class: 'deck' }, ...chips, h('i', { class: 'rivet' }), h('div', { class: 'own' }, h('label', { for: 'own-colour' }, 'Or pick any colour'), own, code));
  type Row = { el: HTMLElement; name: HTMLElement; say: HTMLElement; deg: HTMLElement; note: HTMLElement; bar: HTMLElement; strip: SVGElement };
  const row = (): Row => {
    const r = { name: h('h3'), say: h('p'), deg: h('b', { class: 'num' }), note: h('span'), bar: h('i'), strip: s('svg', { class: 'strip', height: 48, role: 'img' }) } as unknown as Row;
    r.el = h('div', { class: 'row' }, h('div', { class: 'cap' }, r.name, r.say), h('div', { class: 'film' }, r.strip), h('div', { class: 'deg' }, h('div', { class: 'track' }, r.bar), h('p', {}, r.deg, r.note)));
    return r;
  };
  const best = row(), usual = row(), white = row(), rows = [best, usual, white], axis = s('svg', { class: 'axis', height: 46, 'aria-hidden': 'true' });
  white.strip.after(axis);
  el.append(title, lede,
    h('fieldset', {}, h('legend', {}, 'Choose a roof colour. Each number is the coolest it could be when built on your paint, against the air.'), deck), status,
    h('div', { class: 'rows' }, best.el, usual.el, white.el),
    h('p', { class: 'read-me' }, 'Each strip is all the sunlight that lands on the roof. The lit part is sent back, the dark part turns into heat, and invisible light is drawn in white. The percentages average light from straight above and from all angles, so they differ slightly from the recipe panel, which counts only light from straight above.'),
    limits,
    h('details', { class: 'read-me' }, h('summary', {}, 'How this is worked out'),
      h('p', {}, 'Two paints look the same when three numbers match: the X, Y and Z of the CIE 1931 standard observer in average daylight (D65). We ask for the most reflected AM1.5 sunlight that keeps those three fixed, with reflectance between zero and your paint’s own at every 2 nm. This is a linear programme, so the answer is exact for that question, and its dual proves that nothing better exists. Colour tables come from ', h('a', { href: 'https://github.com/colour-science/colour', target: '_blank', rel: 'noopener' }, 'colour-science'), '. Fluorescent paints, which turn one colour of light into another, are left out.'),
      h('p', {}, 'The ordinary version is the smoothest visible spectrum with your colour, with its average carried on, flat, through the ultraviolet and near infrared. Some real pigments already do better. Iron oxide is one: add it to the recipe and watch its curve climb past red in the spectrum chart.'),
      h('p', {}, 'The strips are laid out so that equal widths carry equal energy. All three paints share your recipe’s heat glow and the weather you chose. Your screen may show the colour slightly differently.')));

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
  /** Only absorbed sunlight differs between these paints, so the paint's own long-wave spectrum is kept and the sun is scaled to match. */
  async function heat(list: Answer[], f: Film) {
    const w = st.scene.w, rows = await st.engine.weather(st.recipe, list.flatMap(a => [a.aIdeal, a.aPlain]).map(a => ({ ...w, sun: w.sun * a / f.solarAbs })), 0, 23, 1, true);
    list.forEach((a, i) => { a.dIdeal = rows[2 * i].surfaceC - w.airC; a.dPlain = rows[2 * i + 1].surfaceC - w.airC; });
  }
  let ready = false, near = false, stale = true;
  async function refresh() {
    if (!ready || st.coarse) return;
    if (!near) { stale = true; return; } stale = false; // nothing is worked out while the section is far off screen
    const id = ++job, f = st.film; cap = ceiling(f); const mine = new Map<string, Answer>();
    const first = solve(hex, f, cap); mine.set(hex, first); await heat([first], f); if (id !== job) return;
    done = mine; show();
    for (const [, c] of DECK) if (!mine.has(c)) { mine.set(c, solve(c, f, cap)); await new Promise(r => setTimeout(r)); if (id !== job) return; }
    await heat([...mine.values()], f); if (id !== job) return; if (mine.has(hex)) show(); else pick(hex, name); // the colour changed meanwhile
  }
  let picking = 0;
  function pick(c: string, label: string | null) {
    hex = c; name = label; paint(); if (!done.has(c)) { cancelAnimationFrame(picking); picking = requestAnimationFrame(async () => { const f = st.film, into = done, a = solve(c, f, cap); await heat([a], f); into.set(c, a); if (hex === c) show(); }); } else show();
  }
  function paint() {
    const fg = textOn(hex); el.style.setProperty('--bg', hex); el.style.setProperty('--fg', fg); own.value = hex; code.textContent = hex; radios.forEach((r, c) => { r.checked = name !== null && c === hex; });
  }
  const deg = (d: number, k = 0) => st.delta(Math.abs(d), k);
  const sign = (d: number, k = 0) => { const v = deg(d, k); return `${parseFloat(v) === 0 ? '' : d > 0 ? '+' : '\u2212'}${v}`; };
  const flat = (d: number) => Math.abs(st.unit === 'F' ? d * 1.8 : d) < 0.5;
  function show() {
    const a = done.get(hex); if (!a || !Number.isFinite(a.dIdeal)) return;
    const d0 = st.result.surfaceC - st.scene.w.airC, sun = st.scene.w.sun > 0, noun = (name ?? 'match').toLowerCase();
    const where = (d: number) => flat(d) ? 'level with the air' : `${deg(d)} ${d > 0 ? 'hotter' : 'colder'} than the air`;
    title.textContent = sun ? `Want a roof painted ${name ? noun : 'this colour'}? ${a.exact ? `Built on this paint, the coolest it could be is ${where(a.dIdeal)}.` : `This paint is too dark for it. The closest shade could at best be ${where(a.dIdeal)}.`}`
      : `At night a roof can be any colour. In the model, every one of these sits ${where(a.dIdeal)}.`;
    lede.textContent = sun ? `Not everyone wants a white roof, but colour soaks up sunlight. An ordinary paint in this ${a.exact ? 'colour' : 'shade'} would be ${where(a.dPlain)}. There is room to do better: ${pct(1 - seen)} of sunlight is invisible, so a paint could send that part back and still look the same.`
      : 'Not everyone wants a white roof, and colour only costs cooling while the sun is up. Switch the weather to summer noon to see what each one costs.';
    limits.textContent = `${a.exact ? 'The coolest version switches each wavelength fully on or off. No pigment we know of does that, so read it as the limit on top of your paint.' : 'The coolest version is the limit on top of your paint.'} A better recipe moves that limit.${sun ? ` Real roofs could also run warmer than these figures: a cooling film tested outdoors at peak sun was ${st.delta(NOON_GAP)} warmer than this model.` : ''}`;
    status.hidden = a.exact;
    if (!a.exact) status.replaceChildren(h('i', { style: `background:${dimmed(hex, a.scale)}` }), h('span', {}, `Your paint does not reflect enough light to be this colour. Keeping the hue, it can send back ${Math.floor(a.scale * 100)}% as much light, which looks like this. The results below are for that shade.`));
    const max = Math.max(a.dPlain, a.dIdeal, d0, 5), min = Math.min(a.dIdeal, d0, a.dPlain, 0), span = max - min;
    const fill = (r: Row, head: string, share: number, d: number, v: ArrayLike<number>) => {
      r.name.textContent = head; r.say.textContent = `sends back ${pct(1 - share, 1)} of sunlight`; r.deg.textContent = sign(d, 1); r.note.textContent = flat(d) ? 'level with the air' : d > 0 ? 'hotter than the air' : 'colder than the air';
      r.bar.style.cssText = `left:${100 * (Math.min(0, d) - min) / span}%;width:${100 * Math.abs(d) / span}%`; (r.bar.parentElement as HTMLElement).style.setProperty('--zero', `${100 * -min / span}%`); strip(r, v, `${head} ${r.say.textContent}. Lit wavelengths: ${bands(v)}.`);
    };
    fill(best, a.exact ? `Coolest possible ${noun}` : `Closest ${noun}, coolest possible`, a.aIdeal, a.dIdeal, a.ideal); fill(usual, a.exact ? `Ordinary ${noun}` : `Closest ${noun}, ordinary`, a.aPlain, a.dPlain, a.plain); fill(white, 'Your paint as it is', st.film.solarAbs, d0, cap);
    done.forEach((q, c) => { const m = marks.get(c); if (m && Number.isFinite(q.dIdeal)) { m.textContent = q.exact ? sign(q.dIdeal) : 'too bright'; m.classList.toggle('word', !q.exact); } });
  }
  /** Plain-text version of a strip for screen readers. */
  function bands(v: ArrayLike<number>) {
    const out: string[] = []; let from = -1;
    for (let i = 0; i <= n; i++) { const on = i < n && v[i] > 0.5; if (on && from < 0) from = i; if (!on && from >= 0) { out.push(`${t.nm[from]} to ${t.nm[i - 1]} nanometres`); from = -1; } }
    return out.join(', ') || 'none above half';
  }
  function layout() { deck.classList.toggle('flat', deck.parentElement!.clientWidth < 940); deck.style.setProperty('--r', `${Math.min(480, (deck.parentElement!.clientWidth - 50) / 2)}px`); ticks(); }

  paint(); title.textContent = 'How cool could a coloured roof be?';
  whenVisible(el, () => {
    ready = true; layout(); void refresh();
    let w = 0, wait = 0; new ResizeObserver(() => { if (el.clientWidth === w) return; w = el.clientWidth; layout(); show(); }).observe(el);
    const soon = () => { clearTimeout(wait); wait = window.setTimeout(() => void refresh(), 120); };
    st.on('film', soon); st.on('scene', () => { job++; soon(); }); st.on('result', soon); st.on('unit', show);
  }, on => { near = on; if (on && stale) void refresh(); }, '900px');
}
