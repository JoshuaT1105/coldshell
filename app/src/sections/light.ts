import './light.css';
import { airOf, pvcOf, type FillerId, type Film, type Recipe } from '../core/types.ts';
import { encode, type Store } from '../store.ts';
import { closer, h, s, segmented, whenVisible } from '../ui/dom.ts';
import { FILLERS } from '../ui/recipe.ts';
import GrainWorker from './light-grains.ts?worker';
import { frameFor, type GrainBlock, type GrainJob } from './light-grains.ts';
import { grainKey, heat, hundred, trace, type Heat, type LightData } from './light-photons.ts';
import { drawFlat, flatFrame } from './light-flat.ts';
import type { Frame, Stage, ViewName } from './light-scene.ts';

const VIEWS: ViewName[] = ['roof', 'coat', 'grains'];
/** Lengths from nanometres to metres, in one or two digits. */
const length = (um: number) => um >= 1e6 ? `${+(um / 1e6).toPrecision(2)} m` : um >= 1e4 ? `${+(um / 1e4).toPrecision(2)} cm` : um >= 1000 ? `${+(um / 1000).toPrecision(2)} mm` : um >= .1 ? `${+um.toPrecision(um < 10 ? 2 : 3)} µm` : `${Math.round(um * 1000)} nm`;

export function mount(el: HTMLElement, st: Store) {
  const calmer = matchMedia('(prefers-reduced-motion: reduce)'); let still = calmer.matches;
  const stars = s('svg', { viewBox: '0 0 1000 400', preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true' }, ...Array.from({ length: 90 }, (_, i) => s('circle', { cx: (i * 618.03) % 1000, cy: ((i * 247.13) % 400) * ((i * 37) % 10 / 14 + .3), r: .5 + (i * 7 % 5) / 5, fill: '#fff', opacity: .35 + (i % 4) * .15 })));
  const sky = h('div', { class: 'sky' }, h('div', { class: 'sun' }), h('div', { class: 'dark' }, stars));
  const canvas = h('canvas', { role: 'img', tabindex: 0, 'aria-label': 'Cross-section of the paint on a clay roof tile, with sunlight scattering inside it and heat rising from it. Arrow keys turn the view.' });
  const tags = h('div', { class: 'tags', 'aria-hidden': 'true' }), scaleText = h('span'), scaleBar = h('i'), scale = h('div', { class: 'scale' }, scaleText, scaleBar);
  const bars = s('path', { fill: 'currentColor' }), pause = h('button', { type: 'button', class: 'pause', onclick: () => calm(!still) }, s('svg', { viewBox: '0 0 20 20', width: 20, height: 20, 'aria-hidden': 'true' }, bars));
  const view = h('div', { class: 'view' }, canvas, tags, scale, pause);
  // one step of the story per screen of scrolling: the house, then its paint, then single grains
  const how = closer('How this picture is made', [h('p', {}, 'The house, the paint and the grains are one scene at true scale. In the close view of the paint, each bright line is 10 W/m² of sunlight or heat, and darker paint means less sunlight gets that deep.'), h('p', {}, 'Grains are drawn from the recipe’s size range, in simplified shapes. Light paths are statistical traces from the model, not hits on the drawn grains.'), h('p', {}, 'Yellow and orange lines are sunlight. Pink lines are heat: strong pink leaves the paint and pale pink comes down from the sky.')], 'How this picture is made');
  const raysHead = h('h2'), raysText = h('p'), airHead = h('h2', { 'aria-live': 'polite' }), airText = h('p');
  let kept: number | null = null, taken = false; // the air this recipe had before it was taken out here
  const air = (v: 'in' | 'out') => { const r = structuredClone(st.recipe); if (v === 'out') { kept = r.air === 0 ? null : r.air; r.air = 0; taken = true; } else { r.air = kept; taken = false; } st.setRecipe(r); go(v === 'out' ? 'coat' : 'grains'); };
  const airSeg = segmented('Air pockets', [{ id: 'in', name: 'Air in' }, { id: 'out', name: 'Air out' }], 'in', v => air(v as 'in' | 'out'));
  const hero = el.closest<HTMLElement>('.hero')!, lead = hero.querySelector<HTMLElement>('.lead')!;
  lead.append(h('div', { class: 'step', inert: true }, raysHead, raysText, h('div', { class: 'acts' }, how.button)), h('div', { class: 'step', inert: true }, airHead, airText, h('div', { class: 'acts' }, airSeg.el)));
  const steps = [...lead.querySelectorAll<HTMLElement>('.step')]; let step = 0;
  el.append(sky, view); hero.append(how.sheet);

  let stage: Stage | null = null, flat: HTMLCanvasElement | null = null, light: LightData | null = null, hq: Heat = heat(st), block: GrainBlock | null = null, visible = false, wanted: ViewName = 'roof';
  const run = () => stage?.run(visible && !document.hidden);
  document.addEventListener('visibilitychange', run);

  // ---- words
  const leaves = (f: Film) => hundred(f).leave, noAir = () => airOf(st.recipe) < .005;
  const put = (e: HTMLElement, t: string) => { if (e.textContent !== t) e.textContent = t; };
  const words = () => {
    const day = hq.sun > 0, n = leaves(st.film), d = st.result.surfaceC - st.scene.w.airC, out = noAir();
    el.classList.toggle('night', !day);
    put(raysHead, day ? `${n} of 100 rays bounce back out.` : 'At night, it only loses heat.');
    put(raysText, day ? 'Yellow lines are sunlight, traced through the paint by our solver. Pink lines are heat leaving the roof.' : `The paint sends out ${Math.round(hq.up)} W/m² of heat, and the sky sends ${Math.round(hq.down)} back.`);
    const known = other.key === encode(st.recipe) && !st.coarse, small = known && Math.abs(other.n - n) < 2;
    put(airHead, !day ? 'Trapped air works by day.' : small ? 'Air matters little here.' : out ? 'Without air, it fails.' : 'The secret is trapped air.');
    put(airText, !day ? 'Air pockets send sunlight back. Try the summer noon weather.' : small ? `About ${n} of 100 rays leave this recipe either way.`
      : out ? `Now ${n} of 100 rays bounce back, and the model puts the roof ${st.delta(Math.abs(d))} ${d > 0 ? 'hotter' : 'colder'} than the air.` : 'Light bounces wherever a grain of shell meets a pocket of air. Take the air out and see.');
  };
  // what the same recipe does with its air pockets, and without them
  let other = { key: '', n: 0 }, airWait = 0;
  const compare = () => { clearTimeout(airWait); if (st.coarse || !visible || other.key === encode(st.recipe)) { words(); return; } airWait = window.setTimeout(async () => {
    const r = structuredClone(st.recipe), key = encode(r); r.air = noAir() ? null : 0;
    try { const f = await st.engine.solve(r); if (key === encode(st.recipe)) { other = { key, n: leaves(f) }; words(); } } catch (e) { console.error('light', e); }
  }, 250); };

  // ---- labels that follow the scene
  const tag = (cls = '') => { const e = h('span', { class: `tag ${cls}` }); tags.append(e); return { e, w: 0, text(t: string) { if (e.textContent !== t) { e.textContent = t; this.w = e.offsetWidth; } }, at(x: number, y: number, on: boolean) { e.classList.toggle('on', on); if (on) e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; } }; };
  const rule = h('i', { class: 'rule' }); tags.append(rule);
  const tPaint = tag(), tClay = tag(), tSun = tag('sunny'), tUp = tag('hot'), tDown = tag('sky-heat'), tSkin = tag(), tNext = tag();
  const gTags = [0, 1, 2, 3, 4].map(() => { const l = h('i', { class: 'dot' }); tags.append(l); return { l, t: tag(), p: null as [number, number, number] | null, air: false }; });
  let vw = 1, vh = 1, leadBottom = 200, leadRight = 300, shown = -1, haze = 0;
  /** Whatever the camera does, the scene stays out from under the headline. While it dives through the roof the edge is one straight haze line. */
  const mask = () => { const x = leadRight + Math.max(0, vw - leadRight) * haze; canvas.style.maskImage = `linear-gradient(90deg, transparent ${x.toFixed(0)}px, #000 ${(x + 70).toFixed(0)}px), linear-gradient(transparent ${(leadBottom - 4).toFixed(0)}px, #000 ${(leadBottom + 24).toFixed(0)}px)`; };
  /** Screen height at which a horizontal edge of the front cut passes screen column `sx`. */
  const edgeAt = (y: number, sx: number, umPerPx: number) => { const S = stage!, dx = vw * .25 * umPerPx / 100, a = S.project(0, y, 0)[0], k = dx / (S.project(dx, y, 0)[0] - a); let x = (sx - a) * k; x += (sx - S.project(x, y, 0)[0]) * k; return S.project(x, y, 0)[1]; };
  const pickGrains = () => {
    gTags.forEach(q => { q.p = null; }); if (!block) return; const b = block, H = b.frame, list = st.recipe.fillers.filter(f => f.share > 0).sort((x, y) => y.share - x.share).slice(0, 3), ids: FillerId[] = ['calcite', 'barite', 'rutile', 'glass', 'iron'];
    const spots = vw < 600 ? [-.12, .10, .02] : [-.36, .34, .10];
    list.forEach((f, n) => { let best = -1, val = -9; for (let i = 0; i < b.count; i++) { if (b.inst[8 * i + 4] !== ids.indexOf(f.id)) continue; const [x, y, z, r] = b.inst.subarray(8 * i, 8 * i + 4); if (z < -.12 * H) continue; const v = Math.min(r / H, .07) * 24 + z / H * 3 - Math.abs(x / H - spots[n] * Math.min(1.2, vw / vh)) * 2 - Math.abs(y / H + .20 + .07 * n) * 2.5; if (v > val) { val = v; best = i; } }
      if (best >= 0) { const q = gTags[n], o = b.inst.subarray(8 * best, 8 * best + 4); q.p = [o[0] / 100, o[1] / 100, (o[2] + o[3] * .8) / 100]; q.t.text(`${FILLERS[f.id].name} grain, ${length(2 * o[3])}`); } });
    // a column of the block that is open to the front shows air; one that meets binder far from any grain shows binder
    const [X, Y, Z] = b.dim, half = Math.min(1.05, vw / vh * .5) * .8 * H, air = { v: 0, p: null as [number, number, number] | null }, glue = { v: 0, p: null as [number, number, number] | null };
    for (let n = 0; n < 900; n++) {
      const x = ((n * .61803) % 1 * 2 - 1) * half, y = -(.12 + .34 * ((n * .75488) % 1)) * H, i = Math.floor((x - b.lo[0]) / (b.hi[0] - b.lo[0]) * X), j = Math.floor((y - b.lo[1]) / (b.hi[1] - b.lo[1]) * Y); let l = Z - 1, open = 0;
      for (; l > 0; l--) { const q = b.field[(l * Y + j) * X + i]; if (q < 128) break; open += Math.min(60, q - 128); }
      const z = b.lo[2] + (l + .5) * (b.hi[2] - b.lo[2]) / Z; if (gTags.some(q => q.p && Math.hypot(q.p[0] * 100 - x, q.p[1] * 100 - y) < .17 * H)) continue;
      const side = 1 - Math.abs(x / half - (n % 2 ? .55 : -.45)); if (z < -.14 * H && open * side > air.v) { air.v = open * side; air.p = [x / 100, y / 100, (z + .05 * H) / 100]; }
      if (z > -.12 * H) { let d = H; for (let g = 0; g < b.count; g++) { const e = Math.hypot(x - b.inst[8 * g], y - b.inst[8 * g + 1], z - b.inst[8 * g + 2]) - b.inst[8 * g + 3]; if (e < d) { d = e; if (d < glue.v) break; } } if (d > glue.v) { glue.v = d; glue.p = [x / 100, y / 100, z / 100]; } }
    }
    if (air.p) { gTags[3].p = air.p; gTags[3].t.text('Air gap'); } if (glue.p && glue.v > .004 * H) { gTags[4].p = glue.p; gTags[4].t.text('Acrylic binder'); }
  };
  function labels(f: Frame) {
    const calm = !f.moving, sun = hq.sun > 0, T = st.recipe.thickness / 100, S = stage!;
    const coat = calm && f.near.coat > .95, roof = calm && f.near.roof > .95, grains = calm && f.near.grains > .95;
    const want = f.moving && f.umPerPx > 12 ? 1 : 0; if (haze !== want) { haze = Math.min(1, Math.max(0, haze + (want ? .09 : -.05))); if (still) haze = want; mask(); }
    // scale bar: the largest round length that fits
    const max = f.umPerPx * (vw < 600 ? 76 : 118), p10 = 10 ** Math.floor(Math.log10(max)), v = max / p10 >= 5 ? 5 * p10 : max / p10 >= 2 ? 2 * p10 : p10;
    scaleText.textContent = length(v); scaleBar.style.width = `${(v / f.umPerPx).toFixed(1)}px`;
    if (coat) {
      const x = 16, a = edgeAt(0, x, f.umPerPx), b = edgeAt(-T, x, f.umPerPx), m = (a + b) / 2 - 14; rule.style.transform = `translate(${x}px, ${a.toFixed(1)}px)`; rule.style.height = `${Math.max(4, b - a).toFixed(1)}px`;
      tPaint.at(x + 18, m, m > leadBottom + 8); tClay.at(b + 14 > vh - 96 ? 172 : x, Math.min(vh - 40, b + 14), vh - b > 44); rule.classList.toggle('on', a > leadBottom);
      const y = Math.max(leadBottom + 8, a - vh * .30); tSun.at(vw - tSun.w - 14, leadRight > vw - tSun.w - 40 ? y : Math.max(150, y - 60), sun && vw >= 600);
      tUp.at(vw * (vw < 600 ? .04 : .30), y, vw >= 600); tDown.at(0, 0, false);
    } else { tPaint.at(0, 0, false); tClay.at(0, 0, false); tSun.at(0, 0, false); tUp.at(0, 0, false); tDown.at(0, 0, false); }
    if (!coat) rule.classList.remove('on');
    if (roof) { const [x, y] = S.project(0, 0, 0); tSkin.at(Math.min(vw - tSkin.w - 10, x - tSkin.w * .3), y + 16, true); } else tSkin.at(0, 0, false);
    tNext.at(0, 0, false);
    // grain labels hang below their grains, in the first row with room
    const taken: [number, number, number][] = [0, 1].map(r => [vw - (vw < 600 ? 160 : 200), vw, r]), base = vh - 40;
    gTags.map(q => ({ q, s: grains && q.p ? S.project(...q.p) : null })).sort((a, b) => (a.s?.[0] ?? 0) - (b.s?.[0] ?? 0)).forEach(({ q, s: c }) => {
      q.l.classList.toggle('on', !!c); if (!c) { q.t.at(0, 0, false); return; }
      const lx = Math.min(vw - q.t.w - 8, Math.max(8, c[0] - q.t.w / 2)); let row = 0; while (row < 4 && taken.some(([a, b, r]) => r === row && lx < b + 6 && lx + q.t.w > a - 6)) row++;
      taken.push([lx, lx + q.t.w, row]); const ly = base - row * 34, mx = lx + q.t.w / 2, up = ly > c[1]; if (ly < leadBottom + 6 && lx < leadRight) { q.t.at(0, 0, false); q.l.classList.remove('on'); return; } q.t.at(lx, ly, true);
      const ey = up ? ly : ly + 26; q.l.style.transform = `translate(${c[0].toFixed(1)}px, ${c[1].toFixed(1)}px) rotate(${Math.atan2(c[0] - mx, ey - c[1]).toFixed(4)}rad)`; q.l.style.height = `${Math.hypot(mx - c[0], ey - c[1]).toFixed(1)}px`;
    });
    shown = f.umPerPx;
  }
  const texts = () => { tPaint.text(`Paint, ${Math.round(st.recipe.thickness)} µm`); tClay.text('Clay roof tile'); tSun.text('Sunlight in, sunlight out'); tUp.text('Heat leaving'); tDown.text('Heat from the sky'); tSkin.text(`Paint coat, ${(st.recipe.thickness / 1000).toFixed(2).replace(/0$/, '')} mm thick`); };

  // ---- layout
  const layout = () => {
    const a = view.getBoundingClientRect(); vw = a.width; vh = a.height; leadBottom = 0; leadRight = 0;
    steps[step].querySelectorAll('h1, h2, p, .acts').forEach(n => { const r = document.createRange(); r.selectNodeContents(n); const b = r.getBoundingClientRect(); leadBottom = Math.max(leadBottom, b.bottom - a.top); leadRight = Math.max(leadRight, b.right - a.left); });
    view.style.setProperty('--lead', `${Math.ceil(leadBottom)}px`); mask();
    stage?.layout([-400, -400, leadRight + 6, leadBottom + 4], Math.min(.66, Math.max(document.body.classList.contains('sheet-open') && vw <= 620 ? .2 : .34, (leadBottom + 26) / vh))); redrawFlat();
  };
  const redrawFlat = () => {
    if (!flat || !light) return; drawFlat(flat, light, hq, Math.min(.6, (leadBottom + 30) / vh), [0, 0, leadRight, leadBottom], tint(), clear()); flat.classList.add('on');
    const per = flatFrame(st.recipe.thickness) / vh; scaleText.textContent = length(100); scaleBar.style.width = `${(100 / per).toFixed(1)}px`;
    const y0 = (Math.min(.6, (leadBottom + 30) / vh) + .07) * vh, y1 = y0 + st.recipe.thickness / per; tPaint.at(14, (y0 + y1) / 2 - 14, true); tClay.at(14, Math.min(vh - 40, y1 + 12), true);
  };
  const tint = () => { const { lam } = st.engine.info; return [[.58, .68], [.51, .57], [.43, .49]].map(([a, b]) => { let t = 0, n = 0; for (let i = 0; i < 145; i++) if (lam[i] >= a && lam[i] <= b) { t += st.film.rNormal[i]; n++; } return Math.min(1, Math.max(0, t / n + st.film.toRoof)) ** (1 / 2.2); }); }; // light that passes through is no pigment
  const clear = () => { const t = Math.min(1, Math.max(0, (st.film.toRoof - .1) / .7)); return t * t * (3 - 2 * t); };
  const look = () => { const k = Math.min(1, Math.max(0, (Math.log10(st.recipe.impurityK) + 6.2) / 2)), f = st.recipe.fillers.filter(q => q.share > 0), v = pvcOf(st.recipe) || 1; stage?.look({ tint: tint(), clear: clear(), shell: [1, 1 - .20 * k, 1 - .38 * k], grainUm: Math.exp(f.reduce((a, q) => a + q.share / v * Math.log(q.d50), 0)) }); };

  // ---- light paths: one trace at a time, always finishing with the newest recipe
  let tracing = false, wait = 0, again = false;
  const retrace = async () => {
    if (tracing) { again = true; return; } tracing = true;
    do { again = false; try { const film = st.film, d = await trace(st, st.recipe, film, st.coarse || !light, () => again); if (!d) continue; light = d; stage?.light(d); if (d.draft && !st.coarse) again = true; words(); redrawFlat(); } catch (e) { console.error('light', e); } } while (again);
    tracing = false;
  };
  const refresh = () => { clearTimeout(wait); wait = window.setTimeout(() => void retrace(), st.coarse ? 0 : 140); };

  // ---- grains: built in their own worker, newest recipe wins
  let maker: Worker | null = null, making = false, key = '', job = 0;
  const makeGrains = () => {
    const r: Recipe = st.recipe, k = grainKey(r); if (!stage || making || k === key) return; key = k; making = true;
    if (!maker) { maker = new GrainWorker(); maker.onmessage = (e: MessageEvent<GrainBlock>) => { making = false; block = e.data; stage?.grains(block); pickGrains(); makeGrains(); }; maker.onerror = () => { making = false; }; }
    maker.postMessage({ id: ++job, recipe: r, air: airOf(r), frame: frameFor(r) } satisfies GrainJob);
  };

  function go(v: ViewName, instant = false) { wanted = v; stage?.view(v, instant); }
  /** The picture is pinned while the section scrolls. Each screen of scrolling is one step. */
  const scroll = () => {
    const r = hero.getBoundingClientRect(), n = Math.min(steps.length - 1, Math.max(0, Math.floor(-r.top / innerHeight + .55))); if (r.bottom < innerHeight * .6 && taken) air('in'); // the rest of the page is about the paint as designed
    if (n === step) return; step = n; steps.forEach((q, i) => { q.classList.toggle('on', i === n); q.inert = i !== n; });
    go(n === 2 && noAir() ? 'coat' : VIEWS[n]); layout();
  };
  addEventListener('scroll', scroll, { passive: true });

  /** One switch for the pause button and the system setting: a still picture that keeps answering every change. */
  function calm(on: boolean) { still = on; bars.setAttribute('d', on ? 'M5 2.5v15l13-7.5z' : 'M4 3h4.5v14H4zM11.5 3H16v14h-4.5z'); pause.setAttribute('aria-label', on ? 'Play the animation' : 'Pause the animation'); pause.title = on ? 'Play' : 'Pause'; stage?.calm(on); }
  calm(still); calmer.addEventListener('change', () => calm(calmer.matches));

  // ---- gentle turning; vertical swipes keep scrolling the page
  let held: { x: number; y: number; mouse: boolean } | null = null;
  canvas.addEventListener('pointerdown', e => { held = { x: e.clientX, y: e.clientY, mouse: e.pointerType === 'mouse' }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (!held) return; stage?.orbit(-(e.clientX - held.x) * .09, held.mouse ? (e.clientY - held.y) * .06 : 0); held.x = e.clientX; held.y = e.clientY; });
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { held = null; });
  canvas.addEventListener('keydown', e => { const d = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, 3], ArrowDown: [0, -3] }[e.key]; if (d && stage) { stage.orbit(d[0], d[1]); e.preventDefault(); } });

  st.on('recipe', () => { airSeg.set(noAir() ? 'out' : 'in'); texts(); stage?.thickness(st.recipe.thickness); setTimeout(makeGrains, 60); });
  st.on('film', () => { look(); refresh(); words(); compare(); });
  const onHeat = () => { hq = heat(st); stage?.heat(hq); words(); redrawFlat(); }; st.on('result', onHeat); st.on('scene', words);

  airSeg.set(noAir() ? 'out' : 'in'); texts(); words(); refresh(); scroll(); layout();
  new ResizeObserver(() => { stage?.resize(); layout(); pickGrains(); }).observe(view);
  const fit = new ResizeObserver(layout); steps.forEach(q => fit.observe(q));
  void document.fonts?.ready.then(() => { layout(); [tPaint, tClay, tSun, tUp, tDown, tSkin].forEach(t => { t.w = t.e.offsetWidth; }); });

  whenVisible(el, () => {
    const boot = /[?&]flat\b/.test(location.search) ? Promise.reject(new Error('flat view asked for')) : import('./light-scene.ts').then(m => m.createStage(canvas, still, labels));
    boot.then(t => {
      stage = t; t.calm(still); t.view(wanted, true); t.resize(); layout(); look(); onHeat(); if (light) t.light(light); makeGrains(); run();
      canvas.classList.add('on');
    }).catch(e => { if (!/[?&]flat\b/.test(location.search)) console.warn('3D view unavailable, drawing the flat one.', e); pause.remove();
      flat = h('canvas', { role: 'img', 'aria-label': 'Cross-section of the paint on a clay roof tile, with sunlight scattering inside it and heat rising from it.' }); canvas.replaceWith(flat); layout(); redrawFlat(); });
  }, on => { visible = on; run(); if (on) compare(); }, '80px');

  (window as unknown as { coldshellStage: unknown }).coldshellStage = {
    view: (name: ViewName, instant = false) => { if (VIEWS.includes(name)) go(name, instant); },
    orbit: (dx: number, dy = 0) => stage?.orbit(dx, dy), quality: (q: number) => stage?.quality(q), pause: (on: boolean) => calm(on),
    info: () => ({ view: stage?.current, triangles: stage?.triangles, drawCalls: stage?.drawCalls, frameMs: stage?.frameMs, grains: stage?.grainCount, umPerPx: shown, light: light && { leave: light.leave, absorbed: light.absorbed, roof: light.roof, share: light.share, rays: light.rays.length, ghosts: light.ghosts.length, draft: light.draft }, heat: hq, flat: !!flat }),
  };
}
