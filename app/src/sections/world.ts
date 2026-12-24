import './world.css';
import type { Recipe } from '../core/types.ts';
import { NOON_GAP, encode, type Store } from '../store.ts';
import { h, segmented, slider, whenVisible } from '../ui/dom.ts';
import { PRESETS, coats, fromPreset } from '../ui/recipe.ts';
import { bandChart, dayChart } from './world-charts.ts';
import { Filler, MONTHS, NGRID, TEST_HOUR, WATER, atHour, bandOf, decode, distanceKm, hotRows, mean, monthRows, share, shareAllDay, solarOf, subsolar, utcOf, wrap, type Clim } from './world-data.ts';
import { COLD, HOT, RANGE, flatMap, loadCoast, pause, type Frame, type MapView } from './world-map.ts';

type View = 'hottest' | 'hours';
type Which = 'mine' | 'other';
/** Solver output for one paint. `day[m]` holds 8 values per cell for month m once it is needed. */
interface Run { recipe: Recipe; step: number; hot?: Float32Array; hotPower?: Float32Array; day: (Float32Array | undefined)[]; power: (Float32Array | undefined)[] }
interface City { name: string; country: string; lat: number; lon: number }
interface Place { lat: number; lon: number; cell: number; city?: City }

const preset = (id: string) => { const p = PRESETS.find(q => q.id === id)!; return { name: p.name, recipe: fromPreset(p.r) }; };
/** One decimal near the ends, and never rounded up to "all" or down to "none". */
const pct = (v: number) => { const p = v * 100; return p > 99 && p < 99.99999 ? `${Math.min(99.9, p).toFixed(1)}%` : p < 1 && p > 0 ? `${Math.max(.1, p).toFixed(1)}%` : `${Math.round(p)}%`; };
const nb = (t: string) => t.replace(/ (?=°|W\/)/g, '\u00a0');
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
const sign = (v: number) => v < 0 ? 'colder' : 'hotter';

/** Longitude in the middle of the opening view. */
const HOME = 38;
/** The page is laid out at once, so nothing moves later. Data, globe and solver start when the section comes near the screen. */
export function mount(el: HTMLElement, st: Store) {
  const w = layout(el, st);
  whenVisible(el, () => { void w.load().catch(e => { console.error('world', e); el.replaceChildren(h('h2', {}, 'The world map could not load'), h('p', { class: 'error' }, 'The climate data did not arrive. Check your connection and reload the page.')); }); }, on => w.near(on), '1000px');
}

function layout(el: HTMLElement, st: Store) {
  let clim!: Clim, fill!: Filler, cities: City[] = [], rowsHot!: Float64Array; const rowsMonth: (Float64Array | undefined)[] = [], valid = new Uint8Array(NGRID);
  const region = new Intl.DisplayNames(['en'], { type: 'region' });

  let view: View = 'hottest', which: Which = 'mine', low = false, month = 6, utc = 12, playing = false, spinning = !reduced(), visible = false, near = true, lastTouch = 0;
  let place: Place | null = null;
  const run: Record<Which, Run> = { mine: fresh(st.recipe, st.coarse ? 4 : 1), other: fresh(preset('white').recipe, 1) };
  let otherName = 'ordinary white paint';
  function fresh(recipe: Recipe, step: number): Run { return { recipe, step, day: [], power: [] }; }

  // ---------- page ----------
  const title = h('h2', {}, 'Where in the world could this paint beat the heat?'), lede = h('p', { class: 'lede' }, 'Loading 20 years of NASA weather, then solving the paint for every square of land.');
  const viewSeg = segmented<View>('What the globe shows', [{ id: 'hottest', name: 'Hottest hours' }, { id: 'hours', name: 'Hour by hour' }], view, v => setView(v));
  const pick = (w: Which) => { const b = h('b', { class: 'num' }, '\u2026'), s = h('span', {}, w === 'mine' ? 'This recipe' : 'Ordinary white paint'), l = h('small', {}, '\u00a0'), i = h('i'); return { el: h('button', { type: 'button', 'aria-pressed': String(w === which), onclick: () => setPaint(w) }, b, h('span', {}, s, l), i), b, s, l, i }; };
  const pMine = pick('mine'), pOther = pick('other'), shareNote = h('p', { class: 'cap' }, 'Share of land where the roof is colder than the air.');
  const caseSeg = segmented<'model' | 'low'>('Case shown on the globe', [{ id: 'model', name: 'As modelled' }, { id: 'low', name: 'Low case' }], 'model', v => { low = v === 'low'; refresh(); });
  const playBtn = h('button', { type: 'button', class: 'btn', onclick: () => play(!playing) }, 'Play the day');
  const mSlider = slider({ id: 'world-month', label: 'Month', min: 0, max: 11, step: 1, value: month, fmt: v => MONTHS[Math.round(v)], color: '#3a8dfb', on: v => setTime(Math.round(v), utc) });
  const uSlider = slider({ id: 'world-hour', label: 'Hour', min: 0, max: 24, step: .25, value: utc, fmt: clock, color: '#ffb800', on: v => { play(false); setTime(month, v); } });
  const hourNote = h('p', { class: 'cap' }), time = h('div', { class: 'time' }, mSlider.el, uSlider.el, h('div', { class: 'playrow' }, playBtn, hourNote));
  time.hidden = true;
  const legendTicks = h('div', { class: 'ticks' }), legendNight = h('li', { class: 'l-night', hidden: true }, 'Yellow line: sunrise and sunset. Dim side: night');
  const legend = h('div', { class: 'legend' }, h('div', { class: 'bar', 'aria-hidden': 'true', style: `background:linear-gradient(90deg,${[...COLD].reverse().join(',')},${HOT.slice(1).join(',')})` }), legendTicks,
    h('ul', {}, h('li', { class: 'l-hot' }, 'Striped: hotter than the air'), h('li', { class: 'l-none' }, 'Grey: no data'), legendNight));
  const spinBtn = h('button', { type: 'button', class: 'btn', onclick: () => { spinning = !spinning; lastTouch = 0; spinText(); wake(); } });
  const citySel = h('select', { 'aria-label': 'Go to a city', onchange: () => { const c = cities[+citySel.value]; if (c) { select(c.lat, c.lon, c); spinTo(c.lat, c.lon); } } }, h('option', { value: '' }, 'Go to a city'));
  let canvas = h('canvas', { tabindex: 0, role: 'application', 'aria-roledescription': 'globe', 'aria-label': 'Globe coloured by roof temperature against air temperature. Arrow keys turn it, Enter picks the place in the middle.' });
  const pin = h('div', { class: 'pin', 'aria-hidden': 'true' }, h('i'), h('span')), sunMark = h('div', { class: 'sun', 'aria-hidden': 'true' }, h('i'), h('span', {}, 'Sun overhead')), cross = h('div', { class: 'cross', 'aria-hidden': 'true' });
  const box = h('div', { class: 'box' }, canvas, sunMark, cross, pin);
  const fig = h('div', { class: 'fig' }, box, h('div', { class: 'tools' }, citySel, spinBtn));
  const placeName = h('h3'), placeSub = h('p', { class: 'cap' }), placeVerdict = h('p', { class: 'verdict' }), placeRead = h('dl'), placeChart = h('div', { class: 'chart' }), placeCap = h('p', { class: 'cap' });
  const placeEl = h('div', { class: 'place' }, h('div', { 'aria-live': 'polite' }, placeName, placeSub, placeVerdict), placeRead, placeChart, placeCap);
  const wetTitle = h('h3'), wetText = h('p'), wetChart = h('div', { class: 'chart' }), wetEl = h('div', { class: 'wet' }, wetTitle, wetText, wetChart);
  const globeEl = h('div', { class: 'globe', inert: true, 'aria-busy': 'true' }, h('div', { class: 'side' }, lede, viewSeg.el, h('div', { class: 'picks', role: 'group', 'aria-label': 'Paint shown on the globe' }, pMine.el, pOther.el), shareNote, caseSeg.el, time, legend), fig);
  el.append(title, globeEl, h('div', { class: 'more' }, placeEl, wetEl),
    h('p', { class: 'note' }, 'Weather: ', h('a', { href: 'https://power.larc.nasa.gov/' }, 'NASA POWER'), ' averages for 2001 to 2020 (MERRA-2 weather, CERES sunlight and sky heat), in squares 2.5 degrees wide. Cloud is read from the measured heat coming down from the sky. Afternoon means noon to 3 pm by the sun. These are average days: a single humid or windless day can be worse, and cities run warmer than their surroundings. The roof is insulated and the paint is fresh. Dirt outdoors makes any white roof warmer, and the City section shows by how much. Antarctica is left out. Coastline: ', h('a', { href: 'https://www.naturalearthdata.com/' }, 'Natural Earth'), '.'));

  // ---------- map ----------
  let map: MapView | null = null, coast!: Awaited<ReturnType<typeof loadCoast>>, lost = false;
  function goFlat() {
    const c = h('canvas', { tabindex: 0, role: 'application', 'aria-label': 'World map coloured by roof temperature against air temperature. Use the city list to pick a place.' });
    canvas.replaceWith(c); canvas = c; lost = false; frame.shown = +ready; spinBtn.hidden = true; box.classList.add('flat'); map = flatMap(c, coast, valid); wire(c); size();
  }
  async function makeMap() {
    try {
      if (!document.createElement('canvas').getContext('webgl2')) throw new Error('no WebGL 2');
      map = await (await import('./world-globe.ts')).globe(canvas, coast, valid); wire(canvas); size();
      // Phones can take the graphics context away. Nothing may be drawn until it is back, and the flat map steps in if it stays away.
      const c = canvas, still = () => { if (!lost || c !== canvas) return; if (document.hidden) setTimeout(still, 5000); else goFlat(); };
      c.addEventListener('webglcontextlost', () => { lost = true; setTimeout(still, 5000); });
      c.addEventListener('webglcontextrestored', () => { if (c !== canvas) return; lost = false; moving = Math.max(moving, 1); size(); });
    } catch (e) { console.info('world: flat map,', e instanceof Error ? e.message : e); goFlat(); }
  }
  const frame: Frame = { field: new Float32Array(NGRID), lat: 16, lon: reduced() ? HOME : HOME - 80, sun: subsolar(month, utc), night: 0, shown: 0 };
  const target = new Float32Array(NGRID), cellNow = new Float32Array(4000);
  let ready = false, seen = false, moving = 0, raf = 0, last = 0, vLon = 0, vLat = 0, dragging = false, fly: { a: number; b: number; da: number; db: number; t: number; s: number } | null = null, scale = Math.min(2, devicePixelRatio || 1), slow = 0;

  /** surface minus air per cell for what is on screen */
  function current(w: Which = which): Float32Array | null {
    if (view === 'hottest') { const d = run[w].hot; if (!d || !low) return d ?? null; for (let c = 0; c < clim.n; c++) cellNow[c] = d[c] + NOON_GAP; return cellNow; }
    const d = run[w].day[month]; if (!d) return null;
    for (let c = 0; c < clim.n; c++) cellNow[c] = atHour(d, c * 8, utc);
    return cellNow;
  }
  function paint(jump = false) {
    const v = current(); if (!v) return;
    fill.spread(v, target); if (!ready || jump) { frame.field.set(target); ready = true; moving = 1; } else moving = 30; wake();
  }
  const wake = () => { if (!raf && map && visible && !document.hidden) { last = 0; raf = requestAnimationFrame(tick); } };
  function tick(now: number) {
    raf = 0; if (!map) return; const dt = last ? Math.min(.1, (now - last) / 1000) : .016; last = now; let more = false;
    if (playing) { utc = (utc + dt * 24 / 16) % 24; frame.sun = subsolar(month, utc); uSlider.set(utc); const v = current(); if (v) fill.spread(v, target); moving = 30; more = true; hourText(); }
    const n = +(view === 'hours'); if (Math.abs(n - frame.night) > .004) { frame.night += (n - frame.night) * (1 - Math.exp(-dt * 6)); more = true; } else if (frame.night !== n) { frame.night = n; more = true; }
    if (ready && seen && frame.shown < 1) { // the first view: colours spread out while the globe swings round
      if (reduced() || !map.turn) frame.shown = 1; else { if (!frame.shown && !lastTouch && !dragging) fly = { a: frame.lat, b: frame.lon, da: 0, db: wrap(HOME - frame.lon), t: 0, s: 1.8 }; frame.shown = Math.min(1, frame.shown + dt / 1.5); } more = true;
    }
    if (moving > 0) { const k = 1 - Math.exp(-dt * 11); let big = 0; for (let i = 0; i < NGRID; i++) { const d = target[i] - frame.field[i]; frame.field[i] += d * k; if (d > big) big = d; else if (-d > big) big = -d; } moving = big < .02 ? 0 : 30; more = true; }
    if (fly) { fly.t = Math.min(1, fly.t + dt / fly.s); const e = 1 - (1 - fly.t) ** 3; frame.lat = fly.a + fly.da * e; frame.lon = wrap(fly.b + fly.db * e); if (fly.t === 1) fly = null; more = true; }
    else if (!dragging && map.turn) {
      if (Math.hypot(vLon, vLat) > 1) { frame.lon = wrap(frame.lon + vLon * dt); frame.lat = Math.max(-75, Math.min(75, frame.lat + vLat * dt)); const k = Math.exp(-dt * 3.2); vLon *= k; vLat *= k; more = true; }
      else if (spinning && !playing) { if (now - lastTouch > 7000) frame.lon = wrap(frame.lon + 3.5 * dt); more = true; }
    } else if (dragging) more = true;
    const t0 = performance.now(); if (!lost) map.draw(frame); overlay();
    // Slow graphics chips get fewer pixels instead of a jerky globe.
    if (more && dt > .07 || performance.now() - t0 > 60) { if (++slow > 12 && scale > 1) { scale = 1; slow = 0; size(); } } else slow = Math.max(0, slow - 1);
    if (more) { if (visible && !document.hidden) raf = requestAnimationFrame(tick); }
  }
  function overlay() {
    if (!map) return;
    const put = (e: HTMLElement, p: { x: number; y: number; front: boolean }) => { e.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`; e.classList.toggle('on', p.front); e.classList.toggle('flip', p.x > box.clientWidth * (box.clientWidth < 500 ? .47 : .62)); };
    const a = place && map.project(place.lat, place.lon, frame), b = map.project(frame.sun.lat, frame.sun.lon, frame);
    if (a && pin.textContent) put(pin, a); put(sunMark, b); const by = a?.front ? b.y - a.y : 99; sunMark.classList.toggle('low', by >= 0 && by < 36); sunMark.classList.toggle('high', by < 0 && by > -36); sunMark.style.opacity = frame.night > .5 ? '' : '0';
  }
  function size() { const w = box.clientWidth, hh = box.clientHeight; if (map && w && hh) { map.resize(w, hh, scale); moving = Math.max(moving, 1); wake(); } }

  // ---------- solving ----------
  let seq = 0, busy = false, again = false, stale = false;
  async function solveHot(r: Run) {
    const o = await st.engine.weatherRaw(r.recipe, rowsHot, 0, 23, r.step, visible), d = new Float32Array(clim.n), p = new Float32Array(clim.n);
    for (let i = 0; i < clim.n; i++) { d[i] = o[2 * i] - rowsHot[5 * i]; p[i] = o[2 * i + 1]; }
    r.hot = d; r.hotPower = p;
  }
  async function solveMonth(r: Run, m: number, now = visible && m === month) {
    const rows = rowsMonth[m] ??= monthRows(clim, m), o = await st.engine.weatherRaw(r.recipe, rows, 0, 23, r.step, now), n = clim.n * 8, d = new Float32Array(n), p = new Float32Array(n);
    for (let i = 0; i < n; i++) { d[i] = o[2 * i] - rows[5 * i]; p[i] = o[2 * i + 1]; }
    r.day[m] = d; r.power[m] = p;
  }
  /** Solves what is on screen now. The rest follows in the background, two jobs at a time, and stops if the recipe changes or the reader leaves. */
  async function solve() {
    if (!near || document.hidden) { stale = true; return; }
    if (busy) { again = true; return; } busy = true; stale = false;
    const wait = setTimeout(() => { if (ready) shareNote.textContent = 'Working out the new recipe for every square of land.'; }, 700);
    do {
      again = false; const id = ++seq, r = fresh(st.recipe, st.coarse ? 4 : 1), want = month, hours = view === 'hours';
      const same = encode(r.recipe) === encode(preset('white').recipe), other = same ? preset('egg') : preset('white');
      try {
        if (!ready) { await solveHot(r); run.mine = r; refresh(); }
        if (encode(other.recipe) !== encode(run.other.recipe)) run.other = fresh(other.recipe, 1);
        const o = run.other;
        await Promise.all([r.hot ? null : solveHot(r), hours ? solveMonth(r, want) : null, o.hot ? null : solveHot(o), hours && !o.day[want] ? solveMonth(o, want) : null]);
      } catch (e) { console.error('world', e); if (!ready) lede.textContent = 'The map could not be worked out. Change the recipe or reload the page to try again.'; else refresh(); break; }
      otherName = same ? 'the eggshell recipe' : 'ordinary white paint'; run.mine = r; refresh();
      if (r.step === 1 && !again && id === seq) void rest(id);
    } while (again && near);
    clearTimeout(wait); busy = false; if (again) { again = false; stale = true; }
    if (view === 'hours' && !run.mine.day[month]) void needMonth();
  }
  async function rest(id: number) {
    const order = MONTHS.map((_, i) => (month + i) % 12), jobs = order.flatMap(m => [[run.mine, m], [run.other, m]] as [Run, number][]).filter(([r, m]) => !r.day[m]);
    const lane = async () => { for (let j = jobs.shift(); j; j = jobs.shift()) { await new Promise(ok => setTimeout(ok, 30)); if (id !== seq || busy) return; const [r, m] = j; if (!r.day[m]) await solveMonth(r, m, false); if (id === seq && m === month && view === 'hours') refresh(); } };
    await Promise.all([lane(), lane()]).catch(e => console.error('world', e));
  }
  async function needMonth() { const m = month, a = run.mine, b = run.other; if (!a.day[m] || !b.day[m]) { await Promise.all([a.day[m] ? null : solveMonth(a, m), b.day[m] ? null : solveMonth(b, m)]); } refresh(); }
  /** Back near the screen: catch up with a changed recipe, or finish the months left over. */
  function resume() { if (!clim || !near || document.hidden) return; if (stale) void solve(); else if (!busy && ready && run.mine.step === 1) void rest(++seq); }

  // ---------- words ----------
  function clock(v: number) { const q = Math.round((v % 24) * 60), hh = Math.floor(q / 60) % 24, mm = q % 60; return `${String(hh).padStart(2, '0')}:${String(mm - mm % 15).padStart(2, '0')} UTC`; }
  const area = (s: number) => s >= .995 ? 'almost everywhere on land' : s <= .005 ? 'almost nowhere on land' : `over ${pct(s)} of the world\u2019s land`;
  function hourText() {
    const v = current(); if (!v) return; hourNote.textContent = `At this hour the modelled roof is colder than the air over ${pct(share(clim, c => v[c] < 0))} of land.`;
  }
  /** Shares of land for one paint: as modelled, and if real roofs ran NOON_GAP warmer around noon. */
  function shares(r: Run): [number, number] {
    if (view === 'hottest') return r.hot ? [share(clim, c => r.hot![c] < 0), share(clim, c => r.hot![c] < -NOON_GAP)] : [NaN, NaN];
    const d = r.day[month]; return d ? [shareAllDay(clim, d), shareAllDay(clim, d, NOON_GAP)] : [NaN, NaN];
  }
  function refresh() {
    paint(); const a = run.mine, b = run.other; if (!a.hot) return;
    globeEl.inert = false; globeEl.removeAttribute('aria-busy');
    const hotView = view === 'hottest', [sa, la] = shares(a), sb = shares(b), gap = st.delta(NOON_GAP), m = mean(clim, c => a.hot![c]);
    const text = hotView && !low && sa - la > .15 ? `This paint could beat the average hot afternoon on ${pct(la)} to ${pct(sa)} of the world\u2019s land.` : hotView ? `In the ${low ? 'low case' : 'model'}, this paint beats the average hot afternoon ${area(low ? la : sa)}.` : `In the model, this paint stays colder than the air day and night in ${MONTHS[month]}${/^al/.test(area(sa)) ? ',' : ''} ${area(sa)}.`;
    if (title.textContent !== text && !Number.isNaN(sa)) title.textContent = text;
    const fall = sa <= .005 ? '' : hotView ? ` A real cooling film ran about ${gap} warmer than this model at peak sun. ${low ? `With that gap added, the share falls to ${pct(la)}.` : `In that low case the share falls to ${pct(la)}.`}` : ` If real roofs ran ${gap} warmer from 9 am to 3 pm, our low case, the share would fall to ${pct(la)}.`;
    if (!Number.isNaN(sa)) lede.textContent = (hotView ? `Each place is tested in its own hottest month, from noon to 3 pm. The roof averages ${st.delta(Math.abs(m))} ${sign(m)} than the air.` : 'Watch one average day go round. The hard part is the early afternoon.') + fall;
    for (const [p, r, [s, l], name] of [[pMine, a, [sa, la], 'This recipe'], [pOther, b, sb, cap(otherName)]] as const) {
      const n = coats(r.recipe.thickness), none = Number.isNaN(s); p.b.textContent = none ? '\u2026' : pct(s); p.s.textContent = `${name}, ${n} ${n === 1 ? 'coat' : 'coats'}`; p.l.textContent = none ? '\u00a0' : `${pct(l)} in the low case`;
      p.i.style.setProperty('--w', `${100 * (s || 0)}%`); p.i.style.setProperty('--l', `${100 * (l || 0)}%`);
    }
    shareNote.textContent = hotView ? 'Share of land where the roof is colder than the air. Choose a paint to put it on the globe.' : `Share of land colder than the air at every hour of an average ${MONTHS[month]} day. Choose a paint to put it on the globe.`;
    caseSeg.el.hidden = !hotView;
    time.hidden = hotView; legendNight.hidden = hotView; if (!hotView) hourText();
    ticks(); showPlace(); showWet();
  }
  function ticks() { legendTicks.replaceChildren(h('span', {}, `${st.delta(RANGE, 0)} colder or more`), h('span', {}, 'same as air'), h('span', {}, `${st.delta(RANGE, 0)} hotter or more`)); }
  const width = (e: HTMLElement) => Math.floor(e.clientWidth);
  function showWet() {
    const a = run.mine.hot, b = run.other.hot; if (!a || !b) return;
    const k = st.unit === 'F' ? 1.8 : 1, inBand = (i: number) => (c: number) => bandOf(rowsHot[c * 5 + 2]) === i;
    const names = [`Dry air, under ${WATER[0]} mm`, `${WATER[0]} to ${WATER[1]} mm`, `${WATER[1]} to ${WATER[2]} mm`, `Humid air, over ${WATER[2]} mm`];
    const cloud = (c: number) => atHour(clim.cloud, (c * 12 + clim.hotMonth[c]) * 8, utcOf(TEST_HOUR, clim.lon[c]));
    const bands = names.map((name, i) => ({ name, sub: `${Math.round(mean(clim, cloud, inBand(i)))}% cloud`, mine: k * mean(clim, c => a[c], inBand(i)), other: k * mean(clim, c => b[c], inBand(i)) }));
    const dry = bands[0].mine / k, wet = bands[3].mine / k, sWet = share(clim, c => inBand(3)(c) && b[c] < 0) / share(clim, inBand(3));
    wetTitle.textContent = wet > dry + .2 ? 'Humid, cloudy places are the hard case' : 'Humidity makes little difference to this recipe';
    wetText.textContent = nb(`Water vapour and cloud send heat back down, so a roof sheds less. In the model\u2019s hottest hours this recipe runs ${st.delta(Math.abs(wet))} ${sign(wet)} than the air over the most humid land, and ${st.delta(Math.abs(dry))} ${sign(dry)} where air is dry. Over the most humid land, ${otherName} beats the air in ${pct(sWet)} of the area.`);
    if (width(wetChart)) wetChart.replaceChildren(bandChart({ width: width(wetChart), bands, mine: 'This recipe', other: cap(otherName), label: `Average difference from air temperature in the hottest hours, by water vapour. ${bands.map(q => `${q.name}: this recipe ${q.mine.toFixed(1)}, ${otherName} ${q.other.toFixed(1)} degrees`).join('. ')}.` }));
  }
  let placeSeq = 0;
  /** Values at the chosen place, for the hour or test on screen. */
  function readPlace(w: Which = which) {
    if (!place) return null; const c = place.cell, hot = view === 'hottest', m = hot ? clim.hotMonth[c] : month, u = hot ? utcOf(TEST_HOUR, clim.lon[c]) : utc, o = (c * 12 + m) * 8, r = run[w];
    const dT = hot ? r.hot?.[c] : r.day[m] && atHour(r.day[m]!, c * 8, u), power = hot ? r.hotPower?.[c] : r.power[m] && atHour(r.power[m]!, c * 8, u);
    if (dT === undefined || power === undefined) return null;
    const air = atHour(clim.t, o, u); return { month: m, utc: u, air, dT, surface: air + dT, power, sun: Math.max(0, atHour(clim.sun, o, u)), water: clim.water[c * 12 + m], cloud: Math.min(100, Math.max(0, atHour(clim.cloud, o, u))) };
  }
  function showPlace() {
    const v = readPlace(); if (!place || !v) return; const c = place.cell, p = place;
    const near = cities.map(q => ({ q, d: distanceKm(p.lat, p.lon, q.lat, q.lon) })).sort((a, b) => a.d - b.d)[0], ll = `${Math.abs(p.lat).toFixed(1)}° ${p.lat < 0 ? 'S' : 'N'}, ${Math.abs(p.lon).toFixed(1)}° ${p.lon < 0 ? 'W' : 'E'}`;
    placeName.textContent = p.city ? `${p.city.name}, ${region.of(p.city.country)}` : near.d < 120 ? `Near ${near.q.name}` : ll;
    const sun = solarOf(v.utc, clim.lon[c]), when = view === 'hottest' ? `noon to 3 pm in ${MONTHS[v.month]}, its hottest month` : `${MONTHS[v.month]}, ${clock(v.utc)}, about ${sunClock(sun)} by the sun`;
    placeSub.textContent = `${p.city || near.d < 120 ? `${ll}. ` : `Nearest listed city: ${near.q.name}, ${Math.round(near.d / 10) * 10} km away. `}Average ${when}.`;
    const row = (k: string, t: string) => h('div', {}, h('dt', {}, k), h('dd', {}, t));
    placeRead.replaceChildren(row('Cooling at air temperature', `${Math.round(v.power)} W/m²`.replace('-', '\u2212')), row('Sunlight', `${Math.round(v.sun)} W/m²`), row('Cloud', `${Math.round(v.cloud)}%`), row('Water vapour', `${Math.round(v.water)} mm`));
    const hot = view === 'hottest', dLow = v.dT + NOON_GAP, dPin = hot && low ? dLow : v.dT;
    placeVerdict.textContent = nb(`In the model, a roof with ${which === 'mine' ? 'this recipe' : otherName} sits at ${st.temp(v.surface)}, ${st.delta(Math.abs(v.dT))} ${sign(v.dT)} than the ${st.temp(v.air)} air.${hot ? ` In the low case it is ${st.delta(Math.abs(dLow))} ${sign(dLow)} than the air.` : ''}`);
    pin.lastElementChild!.textContent = `${p.city?.name ?? (near.d < 120 ? near.q.name : 'Here')} ${dPin < 0 ? '\u2212' : '+'}${st.delta(Math.abs(dPin))}`; overlay();
    if (!playing && run.mine.step === 1) void placeDay(v.month, sun);
  }
  function sunClock(v: number) { const t = Math.round(v * 4) / 4 % 24, hh = Math.floor(t), m = Math.round((t - hh) * 60); return `${hh % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${hh < 12 ? 'am' : 'pm'}`; }
  async function placeDay(m: number, mark: number) {
    const id = ++placeSeq, c = place!.cell, o = (c * 12 + m) * 8, rows = new Float64Array(40);
    for (let b = 0; b < 8; b++) rows.set([clim.t[o + b] + 273.15, clim.sun[o + b], clim.water[c * 12 + m], clim.wind[o + b], clim.lw[o + b]], b * 5);
    const day = async (r: Run) => { const d = r.day[m]; if (d) return Array.from({ length: 8 }, (_, b) => clim.t[o + b] + d[c * 8 + b]); const q = await st.engine.weatherRaw(r.recipe, rows, 0, 23, r.step); return Array.from({ length: 8 }, (_, b) => q[2 * b] - 273.15); };
    const [mine, other] = await Promise.all([day(run.mine), day(run.other)]); if (id !== placeSeq || !width(placeChart)) return;
    const air = Array.from(clim.t.subarray(o, o + 8));
    const short = otherName === 'ordinary white paint' ? 'White paint' : 'Eggshell';
    placeChart.replaceChildren(dayChart({ width: width(placeChart), lon: clim.lon[c], mark, f: st.unit === 'F', lines: [{ name: 'Air', v: air, kind: 'air' }, { name: 'This recipe', v: mine, kind: 'paint' }, { name: short, v: other, kind: 'other' }],
      label: `Average ${MONTHS[m]} day. Air peaks near ${st.temp(Math.max(...air), 0)}, this recipe near ${st.temp(Math.max(...mine), 0)}, ${otherName} near ${st.temp(Math.max(...other), 0)}.` }));
    placeCap.textContent = `An average ${MONTHS[m]} day by the sun\u2019s clock. Dots are 3-hour averages; the yellow line marks the time on the globe.`;
  }

  // ---------- actions ----------
  const spinText = () => { spinBtn.textContent = spinning ? 'Stop turning' : 'Keep turning'; };
  function setView(v: View) { if (v === view) return; view = v; viewSeg.set(v); if (v === 'hottest') play(false); frame.sun = subsolar(month, utc); if (v === 'hours') void needMonth(); else refresh(); wake(); }
  function setPaint(w: Which) { which = w; pMine.el.setAttribute('aria-pressed', String(w === 'mine')); pOther.el.setAttribute('aria-pressed', String(w === 'other')); refresh(); }
  let timer = 0;
  function setTime(m: number, u: number) {
    const changed = m !== month; month = m; utc = ((u % 24) + 24) % 24; mSlider.set(m); uSlider.set(u); frame.sun = subsolar(m, utc);
    if (changed) void needMonth(); else { paint(); hourText(); clearTimeout(timer); timer = window.setTimeout(showPlace, 60); }
  }
  function play(on = true) { if (on === playing) return; if (on) setView('hours'); playing = on; playBtn.textContent = on ? 'Pause' : 'Play the day'; if (!on) { utc = Math.round(utc * 4) / 4 % 24; uSlider.set(utc); showPlace(); } wake(); }
  function spinTo(lat: number, lon: number) { if (!map?.turn) return; vLon = vLat = 0; lastTouch = performance.now(); const a = Math.max(-75, Math.min(75, lat)); if (reduced()) { frame.lat = a; frame.lon = wrap(lon); moving = 1; } else fly = { a: frame.lat, b: frame.lon, da: a - frame.lat, db: wrap(lon - frame.lon), t: 0, s: 1.3 }; wake(); }
  function select(lat: number, lon: number, city?: City) {
    let best = -1, d = Infinity; for (let c = 0; c < clim.n; c++) { if (Math.abs(clim.lat[c] - lat) > 6) continue; const q = distanceKm(lat, lon, clim.lat[c], clim.lon[c]); if (q < d) { d = q; best = c; } }
    if (best < 0 || d > 450) return false;
    place = { lat, lon, cell: best, city }; if (!city) citySel.value = ''; showPlace(); wake(); return true;
  }

  // ---------- pointer and keys ----------
  function wire(c: HTMLCanvasElement) {
    let x0 = 0, y0 = 0, px = 0, py = 0, pt = 0, far = false;
    c.addEventListener('pointerdown', e => { if (e.button) return; dragging = true; far = false; fly = null; vLon = vLat = 0; x0 = px = e.clientX; y0 = py = e.clientY; pt = e.timeStamp; c.setPointerCapture(e.pointerId); wake(); });
    c.addEventListener('pointermove', e => {
      if (!dragging) return; const ax = Math.abs(e.clientX - x0), ay = Math.abs(e.clientY - y0);
      if (!far && ax + ay > 6) { far = true; if (e.pointerType === 'touch' && ay > ax) { dragging = false; return; } } // an upward swipe belongs to the page
      if (!far) return;
      const dx = e.clientX - px, dy = e.clientY - py, dt = Math.max(.004, (e.timeStamp - pt) / 1000), turn = map!.turn, a = -dx * turn / Math.max(.35, Math.cos(frame.lat * Math.PI / 180)), b = dy * turn;
      frame.lon = wrap(frame.lon + a); frame.lat = Math.max(-75, Math.min(75, frame.lat + b)); vLon = .6 * vLon + .4 * a / dt; vLat = .6 * vLat + .4 * b / dt; px = e.clientX; py = e.clientY; pt = e.timeStamp;
    });
    const end = (e: PointerEvent) => {
      if (!dragging) return; dragging = false; lastTouch = performance.now(); if (e.timeStamp - pt > 90 || reduced()) vLon = vLat = 0;
      if (!far && e.type === 'pointerup') { const r = c.getBoundingClientRect(), p = map!.pick(e.clientX - r.left, e.clientY - r.top, frame); vLon = vLat = 0; if (p) select(p.lat, p.lon); } wake();
    };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
    c.addEventListener('keydown', e => {
      const k = { ArrowLeft: [0, -8], ArrowRight: [0, 8], ArrowUp: [6, 0], ArrowDown: [-6, 0] }[e.key];
      if (k && map!.turn) { e.preventDefault(); const f = fly; spinTo((f ? f.a + f.da : frame.lat) + k[0], (f ? f.b + f.db : frame.lon) + k[1]); }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(frame.lat, frame.lon); }
    });
  }

  // ---------- start ----------
  async function load() {
    const get = async (u: string) => { const r = await fetch(new URL(u, document.baseURI)); if (!r.ok) throw new Error(`Could not load ${u}`); return r; };
    const data = Promise.all([get('data/climate/land_clim.json').then(r => r.json()), get('data/climate/land_clim.bin').then(r => r.arrayBuffer()), get('data/climate/cities.json').then(r => r.json())]);
    const drawn = loadCoast().then(c => { coast = c; return makeMap(); }); // the bare globe is up before the climate data is
    drawn.catch(() => {}); const [meta, buf, cityFile] = await data;
    await pause(); clim = decode(meta, buf); rowsHot = hotRows(clim); await pause(); fill = await Filler.make(clim, pause); valid.set(fill.valid); await drawn;
    cities = cityFile.cities; citySel.append(...cities.map((c, i) => ({ c, i })).sort((a, b) => a.c.name.localeCompare(b.c.name)).map(({ c, i }) => h('option', { value: i }, c.name)));
    const start = cities.find(c => c.name === 'Ahmedabad')!; select(start.lat, start.lon, start);
    new ResizeObserver(() => { size(); if (ready) { showPlace(); showWet(); } }).observe(box);
    st.on('film', () => void solve()); st.on('unit', () => refresh());
    await solve();
    (window as unknown as { coldshellWorld: unknown }).coldshellWorld = { play: () => play(true), pause: () => play(false), setView, setPaint, setTime, spinTo, setLow: (v: boolean) => { low = v; caseSeg.set(v ? 'low' : 'model'); refresh(); }, select: (lat: number, lon: number) => { select(lat, lon); return readPlace(); }, view: () => ({ view, which, low, month, utc, lat: frame.lat, lon: frame.lon, sun: frame.sun, shares: [run.mine, run.other].map(shares), mean: run.mine.hot && mean(clim, c => run.mine.hot![c]) }) };
  }
  spinText(); ticks();
  new IntersectionObserver(es => { const e = es[es.length - 1]; visible = e.isIntersecting; seen ||= e.intersectionRatio > .25; if (visible) { moving = Math.max(moving, 1); wake(); } }, { threshold: [0, .3] }).observe(box);
  document.addEventListener('visibilitychange', () => { wake(); resume(); });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', e => { if (e.matches) { spinning = false; fly = null; vLon = vLat = 0; spinText(); } });
  return { load, near(on: boolean) { near = on; if (on) resume(); else { seq++; play(false); } } };
}
