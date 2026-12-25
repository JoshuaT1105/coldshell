import './city.css';
import { footprint } from '../core/footprint.ts';
import type { Recipe } from '../core/types.ts';
import { encode, NOON_GAP, type Store } from '../store.ts';
import { slot } from '../page/words.ts';
import { feeds, type Year } from '../world/feeds.ts';
import { closer, h, segmented, slider, whenVisible } from '../ui/dom.ts';
import { coats, fromPreset, PRESETS } from '../ui/recipe.ts';
import { dayChart, decadeChart, monthChart } from './city-charts.ts';
import { clock, css, dayName, MONTHS, STOPS, YearMaps } from './city-map.ts';
import { picker, type City } from './city-picker.ts';
import { AGE_YEARS, agedReflectance, AREA, balance, between, BUILDS, build, carbon, cellOf, decade, decodeCity, hourOfCell, HOURS, isColder, kwhAt, lowDays, lowYear, plan, roofDays, RULES, season, skinOf, skinYear, stdOffset, sunTimes, uDown, UNDER, underside, uUp, WASH, YEARS, type BuildId, type Care, type Plan, type Run, type Season, type Series, type Skin } from './city-model.ts';

interface Grid { cities: Record<string, { country: string; year: number; g: number }> }
interface Place { c: City; s: Series; p: Plan; offset: number }
type Ref = 'dark' | 'white';
const n0 = (v: number) => (Math.round(v) || 0).toLocaleString('en-US').replace('-', '\u2212');
const data = async (u: string) => { const r = await fetch(new URL(`data/${u}`, document.baseURI)); if (!r.ok) throw new Error(`Could not load ${u}`); return r; };
const link = (t: string, u: string) => h('a', { href: u, target: '_blank', rel: 'noopener' }, t);
const DARK = { absorptance: .9, emissivity: .9 }, WHITE = fromPreset(PRESETS.find(p => p.id === 'white')!.r);
const SUN_UP = 20, WORKING = 'The model is working through all 8,760 hours of 2025.';
/** One line on how to read the picture, for each thing it can show. */
const HOW = { sun: 'This is the year\u2019s sunshine. Yellow is strong sun. Next, the model works out how warm each roof gets.', flat: 'Each column is one day, from midnight at the top to midnight at the bottom.', high: 'Every point is one hour of the year. Red peaks are hours when the roof is hotter than the air. Blue dips are hours when it is colder.' };

/** The page holds one answer and one picture, a year above the same year on a dark roof. Everything else is in the sheet. */
export function mount(el: HTMLElement, st: Store) {
  const at = (n: string) => slot('city', n), title = at('title'), lede = at('lede'); title.id = 'city-title'; title.setAttribute('aria-live', 'polite'); title.textContent = 'How much energy could the paint save in Phoenix?'; lede.textContent = WORKING; at('other').textContent = 'In some cities, the paint could cost energy.'; at('other-text').textContent = 'A dark roof soaks up free warmth from the sun, and that helps on cool days.';
  const tip = h('p', { class: 'tip', 'aria-live': 'polite' }), maps = new YearMaps(c => hover(c), true), where = at('acts'), fine = h('p');
  const how = h('p', { class: 'how-to' }, HOW.flat), high = h('p', { class: 'how-to' }, HOW.high); feeds.yearView.on(v => { how.textContent = HOW[v]; el.toggleAttribute('data-sun', v === 'sun'); });
  const blend = (line: HTMLElement) => h('div', { class: 'read-it' }, line, h('div', { class: 'blend', 'aria-hidden': 'true' }, h('span', {}, 'Colder', h('span', { class: 'small' }, ' than the air')), h('i', { style: `background:linear-gradient(90deg,${[-10, -5, 0, 5, 10, 30].map(css).join(',')})` }), h('span', {}, 'Hotter', h('span', { class: 'wide' }, ' than the air')))), show = h('div', { class: 'show figure' }, maps.el, tip); at('base').append(blend(how));
  let hover: (cell: number) => void = () => {}, near = false, wake = () => {};
  const page: Page = { title, lede, where, show, maps, tip, fine, onHover: f => { hover = f; } };
  el.setAttribute('aria-labelledby', 'city-title'); if (feeds.live) at('other-base').append(blend(high)); else { // without motion: the flat pictures, one for each city. On a phone they stand on end
    const second = new YearMaps(() => {}, true); second.el.removeAttribute('tabindex'); second.el.setAttribute('aria-label', 'Every hour of the year for this paint and for a dark roof.'); page.second = second; at('base').before(show); at('other-base').before(h('div', { class: 'show figure' }, second.el));
    new ResizeObserver(() => { how.textContent = maps.el.classList.contains('tall') ? 'Each row is one day, from midnight on the left to midnight on the right.' : HOW.flat; }).observe(maps.el);
  }
  startEarly(); whenVisible(el, () => { void setup(el, st, page, () => near).then(f => { wake = f; f(); }).catch(e => { console.error('city', e); el.classList.add('failed'); where.remove(); show.remove(); title.textContent = 'The city data could not load.'; lede.textContent = 'Check your connection and reload the page.'; }); }, on => { near = on; if (on) wake(); }, '1800px', 'coldshell-next');
  addEventListener('coldshell-next', () => { near = el.getBoundingClientRect().top < innerHeight + 1800; }, { once: true }); // begun early, it answers once and then rests until the reader is near
}
/** The year is worked out while the reader is still in the first sections, before the search needs the solver, so that it is there when they arrive. */
function startEarly() {
  const go = () => { if (scrollY < innerHeight / 2) return; removeEventListener('coldshell-warm', go); removeEventListener('scroll', go); if (!document.body.classList.contains('sheet-open')) dispatchEvent(new Event('coldshell-next')); };
  addEventListener('coldshell-warm', go); addEventListener('scroll', go, { passive: true });
}
interface Page { title: HTMLElement; lede: HTMLElement; where: HTMLElement; show: HTMLElement; maps: YearMaps; second?: YearMaps; tip: HTMLElement; fine: HTMLElement; onHover: (f: (cell: number) => void) => void }

async function setup(el: HTMLElement, st: Store, page: Page, isNear: () => boolean) {
  const [meta, grid] = await Promise.all([data('climate/cities.json').then(r => r.json()) as Promise<{ cities: City[] }>, data('city-grid.json').then(r => r.json()) as Promise<Grid>]);
  const cities = meta.cities, white1 = await st.engine.solve(WHITE, 1), whiteAbs: Record<number, number> = { 1: white1.solarAbs, 4: (await st.engine.solve(WHITE, 4)).solarAbs };
  const S = { city: 'phoenix', ref: 'dark' as Ref, aged: false, ac: 'thin' as BuildId, open: 'metal' as BuildId, care: { mode: 'coat', every: 3 } as Care };

  /* data and solver results, remembered by what they depend on */
  const places = new Map<string, Promise<Place>>(), memo = new Map<string, Promise<unknown>>();
  const place = (id: string) => {
    let p = places.get(id);
    if (!p) { const c = cities.find(q => q.id === id)!; p = data(`climate/${c.file}`).then(r => r.arrayBuffer()).then(b => { const s = decodeCity(b), offset = stdOffset(c.utc_offset_h.jan, c.utc_offset_h.jul); return { c, s, offset, p: plan(s, offset) }; }); p.catch(() => places.delete(id)); places.set(id, p); }
    return p;
  };
  const keep = <T>(key: string, make: () => Promise<T>): Promise<T> => {
    let v = memo.get(key) as Promise<T> | undefined;
    if (!v) { v = make(); v.catch(() => memo.delete(key)); memo.set(key, v); if (memo.size > 500) memo.delete(memo.keys().next().value!); }
    return v;
  };
  /* both paints are always solved at the same step, so neither gets a head start */
  const paint = (aged = S.aged): Skin => skinOf(encode(st.recipe), st.recipe, st.film.solarAbs, aged, st.coarse ? 4 : 1);
  const white = (aged = S.aged): Skin => { const step = st.coarse ? 4 : 1; return skinOf(encode(WHITE), WHITE, whiteAbs[step], aged, step); };
  const dark: Skin = { key: 'dark', surface: DARK, sunScale: 1, step: 1 };
  const other = () => S.ref === 'dark' ? dark : white();
  const run: Run = (s, r, u, t, step) => st.engine.weatherRaw(s, r, u, t, step);
  const year = (q: Place, k: Skin) => keep(`y|${q.c.id}|${k.key}`, () => skinYear(run, q.s, k));
  const days = (q: Place, k: Skin, b: BuildId) => keep(`d|${q.c.id}|${k.key}|${b}`, () => roofDays(run, q.s, q.p, k, b, q.offset));
  const under = (q: Place, k: Skin, b: BuildId) => keep(`u|${q.c.id}|${k.key}|${b}`, () => underside(run, q.s, q.p, k, b, q.offset));
  const refName = () => S.ref === 'dark' ? 'Dark roof' : 'Ordinary white paint', refThe = () => S.ref === 'dark' ? 'a dark roof' : 'ordinary white paint';

  /* controls */
  const go = (id: string) => { S.city = id; leave(); page.title.textContent = `How much energy could the paint save in ${cities.find(c => c.id === id)!.name}?`; page.lede.textContent = WORKING; feeds.cityBusy = true; feeds.city.touch(); pick.set(id); markRank(); void refresh(); };
  /** The city the second half turns to: one that loses where the first gains, and the other way round. */
  const across = () => last && last.q.c.id === S.city && last.paint[0] < 5 ? 'phoenix' : S.city === 'london' ? 'phoenix' : 'london';
  const pick = picker(cities, c => grid.cities[c.id].country, S.city, go);
  const ref = segmented('Compare with', [{ id: 'dark', name: 'Dark roof' }, { id: 'white', name: 'White paint' }], S.ref, v => { S.ref = v; void refresh(); if (ranked) void rank(); });
  const age = segmented('Age of the paint', [{ id: 'new', name: 'Fresh' }, { id: 'old', name: 'A few years old' }], 'new', v => { S.aged = v === 'old'; void refresh(); if (ranked) void rank(); });
  const warn = h('p', { class: 'error', role: 'alert', hidden: true }), say = (t: string) => { warn.textContent = t; warn.hidden = !t; };
  const lab = (t: string, e: HTMLElement) => h('div', { class: 'ctl' }, h('span', { 'aria-hidden': 'true' }, t), e);
  const choose = (id: string, label: string, v: BuildId, on: (b: BuildId) => void) => { const q = h('select', { id, onchange: () => { on(q.value as BuildId); void refresh(); } }, ...BUILDS.map(b => h('option', { value: b.id }, b.name))); q.value = v; return h('div', { class: 'ctl' }, h('label', { for: id }, label), q); };

  /* the answer first: fresh and aged, against both roofs */
  const about = h('p'), rowsEl = h('tbody'), start = h('p'), lowNote = h('p', { class: 'note' });
  const facts = h('table', { class: 'facts' }, h('caption', { class: 'vh' }, 'One year in the model, fresh and after a few years outdoors'), h('thead', {}, h('tr', {}, h('td'), h('th', { scope: 'col' }, 'Fresh'), h('th', { scope: 'col' }, 'After a few years outdoors'))), rowsEl);

  /* the picture: what this paint and a dark roof do in the hour under the pointer */
  let shown: { q: Place; a: Float32Array; b: Float32Array } | null = null;
  const leave = () => { page.tip.classList.remove('on'); page.maps.cursor(-1); };
  page.onHover(c => {
    if (!shown) return; const { q, a, b } = shown, [x, y] = page.maps.spot(c), wide = page.maps.el.clientWidth;
    page.maps.cursor(c); page.tip.classList.add('on');
    page.tip.replaceChildren(h('b', {}, `${dayName(Math.floor(c / 24))}, ${clock(c % 24, q.offset % 1 !== 0)}`), `This paint: ${signed(a[c])}`, h('br'), `Dark roof: ${signed(b[c])}`);
    const w = page.tip.offsetWidth; page.tip.style.left = `${page.maps.el.offsetLeft + Math.min(wide - w, Math.max(0, x - w / 2))}px`; page.tip.style.top = `${page.maps.el.offsetTop + y - page.tip.offsetHeight - 18}px`;
  });
  page.maps.el.addEventListener('pointerleave', leave); page.maps.el.addEventListener('blur', leave);

  /* year maps */
  const mapP = h('p');
  const readAt = h('p', { class: 'when' }), read = h('dl', {}), readout = h('div', { class: 'readout', role: 'status' }, readAt, read);
  const maps = new YearMaps(c => { pinned = false; cell = c; showCell(); });
  let cell = 0, pinned = true, cur: { q: Place; a: Float32Array; b: Float32Array } | null = null;
  const signed = (d: number) => Math.abs(d) < .05 ? 'same as the air' : `${st.delta(Math.abs(d))} ${d < 0 ? 'colder' : 'hotter'}`;
  function showCell() {
    if (!cur) return; const { q, a, b } = cur, hr = hourOfCell(cell, q.offset), half = q.offset % 1 !== 0;
    maps.cursor(cell);
    readAt.textContent = `${dayName(Math.floor(cell / 24))}, ${clock(cell % 24, half)}${pinned ? ', hottest hour of 2025' : ''}`;
    const item = (n: string, v: string, sub: string, sw?: string) => h('div', {}, h('dt', {}, sw ? h('i', { style: `background:${sw}` }) : null, n), h('dd', {}, v), h('small', {}, sub));
    read.replaceChildren(item('This paint', st.temp(q.s.air[hr] + a[cell]), signed(a[cell]), css(a[cell])), item(refName(), st.temp(q.s.air[hr] + b[cell]), signed(b[cell]), css(b[cell])), item('Air', st.temp(q.s.air[hr]), q.s.sun[hr] > 1 ? `${n0(q.s.sun[hr])} W/m² of sun` : 'no sun'));
  }
  const legend = h('div', { class: 'legend' });
  const drawLegend = () => {
    // the scale is stretched near zero, so its marks are spaced evenly and labelled one by one
    const T = STOPS.map(q => q[0]), at = (i: number) => 100 * i / (T.length - 1), stops = T.map((v, i) => `${css(v)} ${at(i).toFixed(1)}%`).join(',');
    legend.replaceChildren(h('div', { class: 'scale', 'aria-hidden': 'true' }, h('b', { class: 'cold' }, 'Colder than the air'), h('b', { class: 'hot' }, 'Hotter than the air'), h('div', { class: 'ramp', style: `background:linear-gradient(90deg,${stops})` }), ...T.map((v, i) => h('span', { style: `left:${at(i)}%` }, v === 0 ? '0' : `${v > 0 ? '+' : '\u2212'}${st.unit === 'C' ? Math.abs(v) : Math.round(Math.abs(v) * 1.8)}°`))), h('p', { class: 'sunkey' }, h('i', { 'aria-hidden': 'true' }), 'Sunrise and sunset'));
  };

  /* the building */
  const acH = h('p'), acP = h('p', { class: 'note' }), acChart = monthChart(), ledger = h('dl', { class: 'ledger' }), gas = h('p', { class: 'note' });
  const opH = h('p'), opP = h('p', { class: 'note' }), opChart = dayChart((c, d) => st.temp(c, d), c => `${Math.round(st.unit === 'C' ? c : c * 1.8 + 32)}°`, x => clock(x, false)), opFig = h('dl', { class: 'ledger' }), opN = h('p', { class: 'note' });
  const key = h('p', { class: 'key' }, h('span', {}, h('i', { class: 'k-save' }), 'Cooling electricity saved'), h('span', {}, h('i', { class: 'k-cost' }), 'Extra electricity for heating'));

  /* ten years of upkeep */
  const careH = h('p', { 'aria-live': 'polite' }), careP = h('p', { class: 'note' }), careChart = decadeChart(), careT = h('tbody'), careN = h('p', { class: 'note' });
  const every = slider({ id: 'city-every', label: 'How often', min: 1, max: 5, step: 1, value: S.care.every, fmt: v => v === 1 ? 'every year' : `every ${v} years`, on: v => { S.care.every = Math.round(v); drawCare(); } });
  const mode = segmented('Looking after the roof', [{ id: 'none', name: 'Leave it' }, { id: 'wash', name: 'Wash it' }, { id: 'coat', name: 'Add one coat' }], S.care.mode, v => { S.care.mode = v; every.el.hidden = v === 'none'; drawCare(); });
  const careKey = h('p', { class: 'key' }, h('span', {}, h('i', { class: 'k-me' }), 'This paint'), h('span', {}, h('i', { class: 'k-ref' }), 'White paint'), h('span', {}, h('i', { class: 'k-air' }), 'This paint, left alone'));
  const careTable = h('table', { class: 'care' }, h('caption', {}, 'After ten years, per 100 m² of roof. Minus means it uses or emits more.'), h('thead', {}, h('tr', {}, h('td'), h('th', { scope: 'col', class: 'n' }, 'Against a dark roof'), h('th', { scope: 'col', class: 'n' }, 'Against white paint'))), careT);

  /* all cities */
  const rankH = h('p', { class: 'say', role: 'status', tabindex: -1 }), rankL = h('ol', { class: 'rank' }), markRank = () => rankL.querySelectorAll<HTMLElement>('button').forEach(b => { if (b.dataset.id === S.city) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }), rankN = h('p', { class: 'note' }, 'Cool, sunny, high cities such as Bogotá and Mexico City lose most against a dark roof, because there the sun on the roof is free heating. This assumes that every home is heated on cold days. Without heating, the loss is a cooler room.');
  let ranked = false, tally: { key: string; win: number; loss: number } | null = null;
  const rankGo = h('button', { type: 'button', class: 'btn', onclick: () => { ranked = true; rankGo.hidden = true; rankBox.hidden = false; rankH.focus({ preventScroll: true }); void rank(); } }, 'Rank all 45 cities'), rankBox = h('div', { hidden: true }, rankH, rankL, rankN);

  let how = notes(st);
  const { button, sheet } = closer('What the paint does over a whole year', [about, choose('city-ac', 'Roof build', S.ac, b => { S.ac = b; if (ranked) void rank(); }),
    h('h3', {}, 'What the paint saves when fresh and when dirty'), facts, lowNote,
    h('h3', {}, 'How warm the roof is in every hour'), h('p', {}, 'These two switches also change the air conditioning, the carbon and the city list below.'), h('div', { class: 'controls' }, lab('Compare with', ref.el), lab('This paint', age.el)), h('div', { class: 'year' }, readout, maps.el, legend), mapP,
    h('h3', {}, 'Homes with air conditioning'), acH, key, acChart.el, acP,
    h('h3', {}, 'Homes without air conditioning'), opH, choose('city-open', 'Roof with no air conditioning', S.open, b => { S.open = b; }), opChart.el, opFig, opP, opN,
    h('details', {}, h('summary', {}, 'The carbon it saves and costs'), start, ledger, gas),
    h('details', { ontoggle: () => drawCare() }, h('summary', {}, 'Ten years of looking after the roof'), careH, h('div', { class: 'controls' }, lab('Looking after the roof', mode.el), every.el), careKey, careChart.el, careTable, careP, careN),
    h('h3', {}, 'All 45 cities compared'), page.fine, rankGo, rankBox,
    h('h3', {}, 'How we worked this out'), how], 'See the year in detail');
  const again_ = h('button', { type: 'button', class: 'more' }, ...Array.from(button.childNodes, n => n.cloneNode(true)) as Node[]); again_.addEventListener('click', () => button.click()); again_.setAttribute('aria-haspopup', 'dialog');
  page.where.append(pick.el, button); page.lede.before(warn); slot('city', 'other-acts').append(again_); el.append(sheet);
  button.addEventListener('click', () => { if (stale) void refresh(); rankAgain(); });

  let sunOf = '', raysOf = '';
  const byCell = (v: Float32Array, q: Place) => { const o = new Float32Array(HOURS); for (let i = 0; i < HOURS; i++) o[cellOf(i, q.offset)] = v[i]; return o; };
  async function draw() {
    const q = await place(S.city); if (raysOf !== q.c.id) { raysOf = q.c.id; const v = new Uint8Array(HOURS), by = byCell(Float32Array.from(q.s.sun), q); for (let c = 0; c < HOURS; c++) v[(c % 24) * 365 + Math.floor(c / 24)] = Math.min(255, by[c] * .255); feeds.rays.set(v); }
    const k = paint(), r = other(), k0 = paint(false), k1 = paint(true), wish = () => [S.city, paint().key, other().key, S.ac, S.open].join(), me = wish();
    const count = (v: Float32Array) => { let n = 0, sunny = 0; for (let i = 0; i < HOURS; i++) if (isColder(v[i])) { n++; if (q.s.sun[i] >= SUN_UP) sunny++; } return { n, sunny }; };

    /* the page */
    const [y0, yd, dk, ...pq] = await Promise.all([year(q, k0), year(q, dark), days(q, dark, S.ac), days(q, k0, S.ac), days(q, k1, S.ac), days(q, white(false), S.ac), days(q, white(true), S.ac)]);
    if (me !== wish()) return; // superseded while solving
    const c0 = count(y0), cd = count(yd);
    answer(q, dk, pq); shown = { q, a: byCell(y0, q), b: byCell(yd, q) };
    const both = (m: YearMaps, a: Float32Array, b: Float32Array, na: number, nb: number) => { m.set(0, a, [h('b', {}, 'This paint'), h('span', {}, `Colder than the air for up to ${n0(na)} of 8,760 hours`)]); m.set(1, b, [h('b', {}, 'Dark roof'), h('span', {}, `Colder than the air for ${n0(nb)} hours`)]); m.el.classList.add('ready'); };
    both(page.maps, shown.a, shown.b, c0.n, cd.n);
    const yearOf = (p: Place, a: Float32Array, b: Float32Array): Year => ({ name: p.c.name, lat: p.c.lat, lon: p.c.lon, mine: byCell(a, p), dark: byCell(b, p), cold: [count(a).n, count(b).n] }), first = yearOf(q, y0, yd), had = feeds.city.value;
    const tell = (b: Year | null, off: number) => feeds.city.set({ a: first, b, describe: (w, c) => { const y = w === 'a' || !b ? first : b, o = w === 'a' || !b ? q.offset : off; return [`${y.name}, ${dayName(Math.floor(c / 24))}, ${clock(c % 24, o % 1 !== 0)}`, `This paint: ${signed(y.mine[c])}`, `Dark roof: ${signed(y.dark[c])}`]; } });
    feeds.cityBusy = false; tell(had?.b && had.b.name !== first.name ? had.b : null, 0);
    if (st.coarse && had?.b) return; // the other city waits for the full solve
    { const o = await place(across()), [z0, zd, ok, ...oq] = await Promise.all([year(o, k0), year(o, dark), days(o, dark, S.ac), days(o, k0, S.ac), days(o, k1, S.ac), days(o, white(false), S.ac), days(o, white(true), S.ac)]); if (me !== wish()) return;
      const p = phrase(o, ok, oq); slot('city', 'other').textContent = p.title; slot('city', 'other-text').replaceChildren(p.lede, ...aside(p.more)); const y = yearOf(o, z0, zd); tell(y, o.offset); if (page.second) both(page.second, y.mine, y.dark, y.cold[0], y.cold[1]); }
    if (st.coarse) return; // the sheet cannot be open during a drag, and the full solve follows

    /* the sheet */
    const [y1, ya, yb, da, db, ua, ub] = await Promise.all([year(q, k1), year(q, k), year(q, r), days(q, k, S.ac), days(q, r, S.ac), under(q, k, S.open), under(q, r, S.open)]);
    if (me !== wish()) return;
    const a = count(ya), b = count(yb), up = q.s.sun.reduce((x, v) => x + +(v >= SUN_UP), 0);
    if (!cur || cur.q !== q || pinned) { let top = 0; q.s.air.forEach((t, i) => { if (t > q.s.air[top]) top = i; }); cell = cellOf(top, q.offset); pinned = true; }
    cur = { q, a: byCell(ya, q), b: byCell(yb, q) };
    table(q, [y0, y1], dk, pq, count, up);
    const name = refName();
    mapP.textContent = `With the sun up, this paint could be colder than the air for ${n0(a.sunny)} of ${n0(up)} hours. ${S.ref === 'dark' ? 'The dark roof' : S.aged ? 'White paint of the same age' : 'Fresh white paint'} manages ${n0(b.sunny)}.`;
    maps.set(0, cur.a, [h('b', {}, S.aged ? 'This paint, a few years old' : 'This paint'), h('span', {}, `up to ${n0(a.n)} hours colder than the air`)]);
    maps.set(1, cur.b, [h('b', {}, S.aged && S.ref === 'white' ? `${name}, a few years old` : name), h('span', {}, `${n0(b.n)} hours`)]);
    if (sunOf !== q.c.id) { sunOf = q.c.id; maps.setSun(Array.from({ length: 365 }, (_, d) => sunTimes(q.c.lat, q.c.lon, q.offset, d))); }
    showCell(); drawLegend();

    const z = season(q.p, da, db), hot = MONTHS[q.p.hotMonth]; building(q, z);
    const d1 = ub.mean - ua.mean, d2 = ub.peak - ua.peak;
    opH.textContent = d2 > .05 ? `The underside of the roof could peak ${st.delta(d2, 0)} cooler.` : d2 < -.05 ? `The underside of the roof could peak ${st.delta(-d2, 0)} hotter.` : 'The underside of the roof stays the same.';
    opP.textContent = `The chart is an average day in ${hot}, the hottest month in ${q.c.name}. People below feel a hot roof as radiant heat, even with every window open.`;
    opChart.set([{ name, cls: 'ref', v: ub.day }, { name: 'This paint', cls: 'me', v: ua.day }, { name: 'Outside air', cls: 'air', v: ub.air }]);
    const row = (t: string, v: string, c = '') => h('div', { class: c }, h('dt', {}, t), h('dd', {}, v));
    opFig.replaceChildren(row(`${name}, hottest hour`, st.temp(ub.peak)), row('This paint, hottest hour', st.temp(ua.peak)), row(`Average over ${hot}, day and night`, `${st.delta(Math.abs(d1))} ${d1 >= 0 ? 'cooler' : 'hotter'}`, 'sum'));
    opN.replaceChildren('The room changes far less than the roof. For ordinary cool roofs, the ', link('US EPA', 'https://www.epa.gov/heatislands/using-cool-roofs-reduce-heat-islands'), ` gives about ${st.delta(1.2)} to ${st.delta(3.3)} off the highest indoor temperature in homes without air conditioning.`);
  }
  const months = (m: number) => m < 1 ? 'under a month' : m < 1.5 ? 'about a month' : m < 23.5 ? `about ${Math.round(m)} months` : m < 360 ? `about ${Math.round(m / 12)} years` : 'over 30 years';
  const near0 = (v: number) => Math.abs(v) < 5;

  /** Heading, lede and the line of caution. `dq` = daily roof heat of this paint fresh, aged, then white paint fresh, aged. */
  let last: { q: Place; paint: [number, number]; white: [number, number] } | null = null;
  function answer(q: Place, dk: Float64Array, dq: Float64Array[]) { const p = phrase(q, dk, dq); last = { q, paint: p.paint, white: p.white }; page.title.textContent = p.title; page.lede.replaceChildren(p.lede, ...aside(p.more)); caution(p.paint[0] < 5); }
  /** A third sentence, for windows with room for it. The sheet has the same numbers in its table. */
  const aside = (more: string) => more ? [h('span', { class: 'more-room' }, ` ${more}`)] : [];
  /** The answer for one city in two sentences. */
  function phrase(q: Place, dk: Float64Array, dq: Float64Array[]) {
    const net = (x: Float64Array, y: Float64Array) => season(q.p, x, y).net, [p0, p1, w0, w1] = dq, D = [net(p0, dk), net(p1, dk)], W = [net(p0, w0), net(p1, w1)], low = net(lowDays(p0, q.s, q.p, S.ac, q.offset, NOON_GAP), w0);
    const kwh = (v: number) => `${n0(v)}\u00a0kWh`, less = (v: number[]) => near0(v[0]) || Math.abs(v[1]) < Math.abs(v[0]);
    const roof = S.ac === 'thin' ? '' : `, ${build(S.ac).name.toLowerCase()}`, w = W[0], cut = !near0(D[0]) && less(D) && less(W);
    const heat = near0(season(q.p, p0, dk).savedYear); const title = near0(D[0]) ? `In ${q.c.name}, the paint would change almost nothing.` : D[0] > 0 ? `In ${q.c.name}, the paint could save up\u00a0to ${kwh(D[0])} of energy a year.` : `In ${q.c.name}, the paint could cost ${kwh(-D[0])} ${heat ? 'a year in extra heating' : 'of energy a year'}.`;
    const less_ = near0(w) ? '' : w < 0 ? kwh(-w) : low < .5 ? `up\u00a0to ${kwh(w)}` : n0(low) === n0(w) ? kwh(w) : `${n0(low)} to ${kwh(w)}`;
    const white = near0(w) ? 'Ordinary white paint would save about the same.' : D[0] - w < 5 ? `Compared with ordinary white paint, it saves ${less_} ${w < 0 ? 'less' : 'more'}.` : `Ordinary white paint would save ${less_} ${w < 0 ? 'more' : 'less'}.`;
    const lede = D[0] < -5 ? `On cool days, a dark roof of 100\u00a0m²${roof ? `${roof},` : ''} soaks up free warmth from the sun. This paint sends that warmth away, so a house with electric heating would use more electricity.`
      : near0(D[0]) ? `That is electricity for cooling and heating a house over a year, compared with a dark roof of 100\u00a0m²${roof}. What the paint saves on hot days it loses on cool ones.`
      : `That is electricity for cooling and heating a house, compared with a dark roof of 100\u00a0m²${roof}.${cut ? D[1] < 0 ? ` After a few years of dirt, it could cost ${kwh(-D[1])} instead.` : ` Dirt could cut the saving to ${kwh(D[1])} in a few years.` : ''}`;
    return { title, lede, more: D[0] > 5 ? white : '', paint: [D[0], D[1]] as [number, number], white: [net(w0, dk), net(w1, dk)] as [number, number] };
  }
  function caution(loses = !!last && last.paint[0] < 5) {
    const t = tally?.key === [paint(false).key, S.ac].join() ? tally : null;
    page.fine.replaceChildren(S.ac === 'thin' ? '' : `Roof: ${build(S.ac).name.toLowerCase()}. `, t ? `In the model, ${t.win} of ${cities.length} cities save energy and ${t.loss} use more.` : loses ? 'Hot, sunny cities gain more.' : 'Some cities lose. Where days are often cool, losing the sun’s warmth can cost energy.');
  }
  /** Fresh and aged, against both roofs, each with its low case. */
  function table(q: Place, ys: Float32Array[], dk: Float64Array, dq: Float64Array[], count: (v: Float32Array) => { n: number; sunny: number }, up: number) {
    const net = (x: Float64Array, y: Float64Array) => season(q.p, x, y).net, low = (x: Float64Array) => lowDays(x, q.s, q.p, S.ac, q.offset, NOON_GAP), [, , w0, w1] = dq;
    const D = [net(dq[0], dk), net(dq[1], dk)], W = [net(dq[0], w0), net(dq[1], w1)], g = grid.cities[q.c.id];
    about.textContent = `${q.c.name}, 2025, in the model: 100 m² of roof on a home with electric cooling and heating.`;
    const cell = (v: string, lo?: string) => h('td', {}, v, lo ? h('small', {}, `low case ${lo}`) : null);
    const row = (t: string, sub: string, c: HTMLElement[]) => h('tr', {}, h('th', { scope: 'row' }, t, h('small', {}, sub)), ...c);
    const kwh = (v: number, lo: number) => cell(`${near0(v) ? '0' : n0(v)} kWh`, lo < v - .5 ? n0(lo) : undefined), R0 = st.film.rSolar;
    const hrs = ys.map(count), lows = ys.map(y => count(lowYear(y, q.s, NOON_GAP)));
    rowsEl.replaceChildren(
      row('Sunlight sent back', '', [R0, agedReflectance(R0)].map(v => cell(`${Math.round(v * 100)}%`))),
      row('Hours colder than the air', 'of 8,760', [0, 1].map(i => cell(n0(hrs[i].n), n0(lows[i].n)))),
      row('Hours colder with the sun up', `of ${n0(up)}`, [0, 1].map(i => cell(n0(hrs[i].sunny), n0(lows[i].sunny)))),
      row('Electricity saved, against a dark roof', D[0] < -5 ? 'minus means it uses more' : '', [0, 1].map(i => kwh(D[i], net(low(dq[i]), dk)))),
      row('Electricity saved, against white paint', 'of the same age', [0, 1].map(i => kwh(W[i], net(low(dq[i]), dq[i + 2])))));
    lowNote.textContent = `${D[0] > 5 && hrs[1].sunny < up / 2 ? 'After a few years, the roof may be hotter than the air in most sunny hours. ' : ''}The low case makes our roof ${st.delta(NOON_GAP)} warmer in full sun and less in weak sun, because a real barium sulfate film ran that much warmer than this model. White paint is left as it is, so the last row is hard on ours.`;
    const f = footprint(st.recipe).mid, w = footprint(WHITE).mid!;
    if (f === null) start.textContent = 'We found no trustworthy footprint for one of these pigments, so we cannot say how the paint’s own carbon compares with white paint.';
    else {
      const d = (f - w) * AREA, yr = W[0] * g.g / 1000, b = balance(d, yr), far = Math.abs(d) < .5;
      start.replaceChildren(far ? 'Level with white paint on day one.' : `About ${n0(Math.abs(d))} kg of CO₂ ${b.ahead ? 'ahead of' : 'behind'} white paint on day one.`,
        ` Making ours takes about ${n0(f * AREA)} kg at ${Math.round(st.recipe.thickness)} µm thick, and the white paint ${n0(w * AREA)} kg at ${WHITE.thickness} µm. ${Math.abs(yr) < 1 ? 'The electricity changes little after that.' : b.ahead && yr > 0 ? `Fresh paint would add about ${n0(yr)} kg a year to that lead here.` : b.ahead ? `Here the extra electricity would use up that lead in ${months(b.months!)}.` : b.months !== null ? `It would catch up in ${months(b.months)}.` : 'Here it would never catch up.'}`);
    }
  }
  function building(q: Place, z: Season) {
    const g = grid.cities[q.c.id], co = carbon(z, g.g), f = footprint(st.recipe), alt = footprint(WHITE), part = (what: string, v: number) => `${what} ${near0(v) ? 'stays the same' : `could ${v > 0 ? 'grow' : 'fall'} by ${n0(Math.abs(v))} kWh a year`}`;
    acH.textContent = z.coolDays + z.heatDays === 0 ? `${q.c.name} is mild enough that the roof hardly changes the electricity bill.` : `${part('Cooling', -z.savedYear)} and ${part('winter heating', z.extraYear)}. ${near0(z.net) ? 'The two nearly cancel out.' : `That leaves a net ${z.net > 0 ? 'saving' : 'cost'} of ${n0(Math.abs(z.net))} kWh.`}`.replace(' a year and winter heating could', ' and winter heating could');
    acP.textContent = `Per 100 m² of roof, ${S.aged ? 'a few years old' : 'fresh'}, against ${refThe()}. ${q.c.name} had ${z.coolDays} ${z.coolDays === 1 ? 'day' : 'days'} warm enough to cool and ${z.heatDays} cold enough to heat. Figures are rounded, so sums can be off by one.`;
    acChart.set(z.saved, z.extra);
    const row = (t: string, v: string, c = '') => h('div', { class: c }, h('dt', {}, t), h('dd', {}, v));
    const kg = f.lo === null || f.hi === null ? null : [f.lo * AREA, f.hi * AREA];
    ledger.replaceChildren(
      row(`${co.pump >= 0 ? 'Carbon avoided' : 'Carbon added'} a year (CO₂e) against ${refThe()}, ${g.country} grid at ${g.g} g/kWh in ${g.year}`, `${n0(Math.abs(co.pump))} kg`),
      row('Making this paint', kg ? `${n0(kg[0])} to ${n0(kg[1])} kg` : 'no data'),
      ...(S.ref === 'white' ? [row('Making white paint instead', `${n0(alt.lo! * AREA)} to ${n0(alt.hi! * AREA)} kg`)] : [row('Carbon paid back in', !kg ? 'unknown' : co.pump <= 0 ? 'never here' : months(kg[1] / co.pump * 12), 'sum')]));
    gas.textContent = `${kg ? '' : `We found no trustworthy footprint for ${f.missing.map(m => m === 'barite' ? 'barium sulfate' : 'iron oxide').join(' or ')}. `}${z.extraYear > 5 ? `If the home burns gas for heat instead of using a heat pump, the paint ${co.gas >= 0 ? 'avoids' : 'adds'} ${n0(Math.abs(co.gas))} kg a year.` : ''}`;
    gas.hidden = !gas.textContent;
  }

  /* upkeep: reflectance over ten years, the energy that follows, and the carbon of every coat */
  const topCoat = (r: Recipe) => keep(`top|${encode(r)}`, async () => { const t = r.thickness / coats(r.thickness), y = await Promise.all(UNDER.map(u => st.engine.solve({ ...r, thickness: t, substrate: u }, 1))); return between(UNDER, y.map(f => f.rSolar)); });
  let coat: { key: string; own: (u: number) => number; white: (u: number) => number } | null = null;
  async function care() {
    if (st.coarse) return;
    const key = encode(st.recipe), [own, wh] = await Promise.all([topCoat(st.recipe), topCoat(WHITE)]);
    if (key === encode(st.recipe) && !st.coarse) { coat = { key, own, white: wh }; drawCare(); }
  }
  function drawCare() {
    if (!last || !coat) return;
    const { q } = last, g = grid.cities[q.c.id].g / 1000, R0 = st.film.rSolar, W0 = white1.rSolar, f = footprint(st.recipe).mid, w = footprint(WHITE).mid!, n = coats(st.recipe.thickness), c = coat, l = last;
    const at = (k: Care) => {
      const a = decade(R0, k, c.own), b = decade(W0, k, c.white), kwh = [YEARS * kwhAt(a.mean, R0, ...l.paint), YEARS * kwhAt(b.mean, W0, ...l.white)];
      const made = f === null ? null : f * AREA * (1 + a.coats / n), madeW = w * AREA * (1 + b.coats / coats(WHITE.thickness));
      return { a, b, kwh: [kwh[0], kwh[0] - kwh[1]], make: made === null ? null : [made, made - madeW] };
    };
    const now = at(S.care), alone = at({ mode: 'none', every: 1 }), { mode: m, every: N } = S.care, fresh = YEARS * l.paint[0], often = N === 1 ? 'every year' : `every ${N} years`;
    const share = (v: number) => `${Math.round(100 * v / fresh)}%`, what = m === 'wash' ? `A wash ${often}` : `One new coat ${often}`;
    careH.textContent = l.paint[0] < 5 ? `In ${q.c.name}, looking after the roof does not turn the loss into a saving.` : m === 'none' ? `Left alone for ten years, the paint could keep ${share(alone.kwh[0])} of its fresh saving.` : `${what} could keep ${share(now.kwh[0])} of the fresh saving. Left alone, it is ${share(alone.kwh[0])}.`;
    careChart.set([{ name: 'this paint', cls: 'me', pts: now.a.pts }, { name: 'white paint', cls: 'ref', pts: now.b.pts }, ...(m === 'none' ? [] : [{ name: 'left alone', cls: 'air', pts: alone.a.pts }])]);
    const sg = (v: number, u: string) => `${n0(v)}\u00a0${u}`, row = (t: string, v: string[], cl = '') => h('tr', { class: cl }, h('th', { scope: 'row' }, t), ...v.map(x => h('td', { class: 'n' }, x)));
    const saved = now.kwh.map(v => v * g);
    careT.replaceChildren(row('Electricity saved', now.kwh.map(v => sg(v, 'kWh'))), row('Carbon saved by that', saved.map(v => sg(v, 'kg'))), row('Carbon saved in making the paint', now.make ? now.make.map(v => sg(-v, 'kg')) : ['no data', 'no data']),
      row('Carbon saved in total', now.make ? saved.map((v, i) => sg(v - now.make![i], 'kg')) : ['unknown', 'unknown'], 'sum'));
    const plans: { t: string; k: Care }[] = [{ t: 'leaving it alone', k: { mode: 'none', every: 1 } }, ...[1, 2, 3, 4, 5].map(e => ({ t: `one coat ${e === 1 ? 'every year' : `every ${e} years`}`, k: { mode: 'coat', every: e } as Care }))];
    const best = f === null ? null : plans.map(p => { const x = at(p.k); return { t: p.t, v: x.kwh[0] * g - x.make![0] }; }).sort((x, y) => y.v - x.v)[0];
    careP.textContent = `Here a new coat is one brushed layer, ${Math.round(st.recipe.thickness / n)} µm, put on over the dirt. The solver works out how much sunlight that layer sends back. White paint gets the same care.${best ? ` Counting the carbon of every coat against a dark roof, the best choice here is ${best.t}.` : ''}`;
    careN.textContent = `Assumption: we have two states, fresh and aged about ${AGE_YEARS} years, so we draw a straight line between them and keep it flat after that. A wash brings back ${Math.round(WASH * 100)}% of what dirt took, as in one six-month test on white paint in Chengdu. The work, water and power for washing and painting are not counted, and the electricity grid stays as it is today. These figures leave out the low case, which would shrink any saving, above all against white paint.`;
  }

  /* one refresh at a time; the latest wish wins */
  let busy = false, again = false, stale = true;
  async function refresh() {
    if (!isNear() && shown || document.hidden || !st.film) { stale = true; return; }
    if (busy) { again = true; return; }
    busy = true; stale = false;
    let lost = false;
    do {
      again = false; const id = S.city;
      try { await draw(); el.classList.remove('nodata'); if (!lost) say(''); lost = false; void care().catch(e => console.error('city care', e)); } catch (e) {
        console.error('city', e); const seen = shown?.q.c, name = cities.find(c => c.id === id)!.name;
        if (!seen) { el.classList.add('nodata'); page.lede.textContent = ''; say(`${name} could not load. Check your connection and pick it again.`); }
        else if (seen.id === id) say('These numbers could not be updated, so they may belong to an earlier recipe. Reload the page if this message stays.');
        else { say(`${name} could not load, so this is still ${seen.name}. Check your connection and pick it again.`); if (S.city === id) { S.city = seen.id; pick.set(seen.id); markRank(); lost = true; } again = true; }
      }
    } while (again);
    busy = false;
  }

  let turn = 0, rankStale = false;
  /** An old list never stands under a new recipe: it is worked out again when the sheet opens. */
  const rankOld = () => { if (!ranked) return; turn++; rankStale = true; rankL.replaceChildren(); rankH.textContent = 'The recipe changed, so this list is being worked out again.'; };
  const rankAgain = () => { if (sheet.open && rankStale && !st.coarse && !document.hidden) void rank(); };
  async function rank() {
    rankStale = false;
    const my = ++turn, done: { c: City; z: Season }[] = [], k = paint(), r = other(), b = S.ac, bad: string[] = [];
    const todo = [...cities];
    const render = () => {
      done.sort((x, y) => y.z.net - x.z.net);
      const lo = Math.min(0, ...done.map(d => d.z.net)), hi = Math.max(0, ...done.map(d => d.z.net)), span = hi - lo || 1, zero = -100 * lo / span;
      rankL.replaceChildren(...done.map(d => {
        const v = d.z.net, w = 100 * Math.abs(v) / span;
        return h('li', {}, h('button', { type: 'button', 'aria-current': d.c.id === S.city ? 'true' : undefined, 'data-id': d.c.id, onclick: () => { sheet.close(); go(d.c.id); document.querySelector<HTMLElement>('.top nav a[href="#city"]')?.click(); } },
          h('span', { class: 'who' }, d.c.name), h('span', { class: 'track' }, h('i', { class: v >= 0 ? 'save' : 'cost', style: `left:${v >= 0 ? zero : zero - w}%;width:${w}%` }), h('i', { class: 'nil', style: `left:${zero}%` })), h('span', { class: 'val' }, `${v > 0 ? '+' : ''}${n0(v)}`)));
      }));
      const win = done.filter(d => d.z.net > 5).length, loss = done.filter(d => d.z.net < -5).length;
      rankH.textContent = todo.length || done.length + bad.length < cities.length ? `Solving ${done.length} of ${cities.length} cities.` : `In the model, the paint could save energy in ${win} ${win === 1 ? 'city' : 'cities'} and cost energy in ${loss}. Net kWh of electricity a year per 100 m², ${build(b).name.toLowerCase()}, against ${refThe()}${S.aged ? ', a few years old' : ''}. Pick a city to see its year.${bad.length ? ` ${bad.length} could not load.` : ''}`;
    };
    rankH.textContent = 'Loading weather for 45 cities, about 4 MB.';
    let shown = performance.now();
    await Promise.all([0, 1, 2].map(async () => {
      while (todo.length && my === turn) {
        const c = todo.shift()!;
        try { const q = await place(c.id), [x, y] = await Promise.all([days(q, k, b), days(q, r, b)]); if (my !== turn) return; done.push({ c, z: season(q.p, x, y) }); } catch { bad.push(c.name); }
        if (performance.now() - shown > 250) { shown = performance.now(); render(); }
      }
    }));
    if (my !== turn) return;
    render(); rankStale = bad.length > 0;
    if (!bad.length && S.ref === 'dark' && !S.aged) { tally = { key: [k.key, b].join(), win: done.filter(d => d.z.net > 5).length, loss: done.filter(d => d.z.net < -5).length }; caution(); }
  }

  st.on('film', () => { void refresh(); rankOld(); });
  st.on('unit', () => { const now = notes(st); how.replaceWith(now); how = now; leave(); drawLegend(); void refresh(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (stale) void refresh(); rankAgain(); });
  drawLegend();
  return () => { if (stale) void refresh(); rankAgain(); };
}

function notes(st: Store) {
  const R = RULES, pr = (id: BuildId) => `${uDown(id).toFixed(uDown(id) < 1 ? 2 : 1)} down, ${uUp(id).toFixed(uUp(id) < 1 ? 2 : 1)} up`;
  return h('div', { class: 'how' },
    h('details', {}, h('summary', {}, 'The year'),
      h('p', {}, 'Weather is hourly 2025 data for a grid cell of about 50 km around each city: sunlight, heat from the sky, air temperature, wind and water vapour. City streets run warmer than that. The maps show a flat roof with perfect insulation below it, in local standard time, with no summer-time shift.'),
      h('p', {}, `The sun counts as up when it delivers at least ${SUN_UP} W/m². “Colder” means by at least ${st.delta(.05, 2)}. Rain, dew, frost and snow on the roof are left out.`),
      h('p', {}, 'The dark roof absorbs 90% of sunlight. Aged paint uses California’s rule for painted roofs: aged reflectance = 0.2 + 0.65 × (new − 0.2). It is a planning estimate, built on ordinary cool roofs, and real dirt varies by city.')),
    h('details', {}, h('summary', {}, 'The air-conditioned home'),
      h('p', {}, `One storey, so 100 m² of roof covers 100 m² of floor. The home cools to ${st.temp(R.coolRoom, 0)} on days averaging ${st.temp(R.coolDay, 0)} or more, and heats to ${st.temp(R.heatRoom, 0)} on days averaging ${st.temp(R.heatDay, 0)} or less. Those day limits come from Eurostat’s degree-day method. In between, windows are open and the roof does not matter.`),
      h('p', {}, `People and appliances add ${R.gains} W per m² of floor, and walls, windows and air leaks pass ${R.leak} W per m² for each degree of difference. A roof can only save cooling or heating that was needed. Heat is added up over each whole day, so a cool night offsets a hot afternoon.`),
      h('p', {}, `One electric unit does both jobs and moves ${R.copCool} kWh of heat per kWh of electricity. The gas figure uses a ${R.gasEff * 100}% efficient boiler and 56.1 kg of CO₂ per GJ of gas. In places where homes have no heating, the winter loss is a cooler room, not a bill. Leaving out snow makes the winter loss look worse than it would be in snowy cities.`)),
    h('details', {}, h('summary', {}, 'The roof'),
      h('p', {}, 'Heat passed per m² and degree, in W/m²K. It is a little lower when heat moves down, because warm air rests under the ceiling (0.17 down and 0.10 up, in m²K/W, from ', link('ISO 6946', 'https://www.iso.org/standard/65708.html'), ').'),
      h('ul', {}, ...BUILDS.map(b => h('li', {}, `${b.name}: ${pr(b.id)}. ${b.why.replace(/^./, c => c.toUpperCase())}.`))),
      h('p', {}, 'Without air conditioning, the room is kept at outside air temperature. A real slab stores heat, so its peak comes later and lower than shown.')),
    h('details', {}, h('summary', {}, 'The paint’s own carbon'),
      h('p', {}, 'Dry mass of each ingredient times the figures we found, in kg CO₂e per kg: ground eggshell about 0.07 (', link('coarse grinding only', 'https://doi.org/10.1617/s11527-024-02478-9'), ', a second-hand estimate from a paper we have not opened, whose abstract puts shell slightly below limestone), glass powder ', link('0.06', 'https://www.astm.org/v3/assets/blt5eb0a2cb04534832/blt9ad41c6d438612e3/697b25c96d3eff9bd0feb2ab/1048.Urban_Mining_Pozzotive_EPD.pdf'), ', titanium dioxide ', link('4.9 to 9.3', 'https://lightsource.ai/m/categories/pigments-and-tio2'), ', acrylic ', link('1.5 to 2.8', 'https://www.octima.it/wp-content/uploads/2025/06/8_Basf-MorselliKappen.pdf'), '. Some acrylic figures are for wet resin, so dry binder is probably higher. Washing and drying shells, very fine milling, transport and painting are left out, so the true figure is higher. Payback uses the top of the range; every other comparison uses the middle.')),
    h('details', {}, h('summary', {}, 'Sources'), h('p', {}, link('NASA POWER', 'https://power.larc.nasa.gov/'), ' (CC BY 4.0) for weather, ', link('Our World in Data', 'https://github.com/owid/energy-data'), ' from Ember (CC BY 4.0) for grids, ', link('Title 24 summary', 'https://www.stancounty.com/planning/guidelines/nonresidentia-reroof.pdf'), ' for ageing, ', link('a 2022 field test', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9381728/'), ' (CC BY) for washing, ', link('Eurostat', 'https://ec.europa.eu/eurostat/cache/metadata/en/nrg_chdd_esms.htm'), ' for degree days, ', link('EU annex quoting IPCC 2006', 'https://legislation.gov.uk/eur/2018/2066/annex/VI/2020-12-31/data.xht'), ' for gas.')));
}
