import './spectrum.css';
import { NS, NT, NW, type Film } from '../core/types.ts';
import { encode, NOON_GAP, SCENES, type Store } from '../store.ts';
import { closer, h, s, segmented, whenVisible } from '../ui/dom.ts';
import { fromPreset, PRESETS } from '../ui/recipe.ts';
import { slot } from '../page/words.ts';
import { balance, glow, openness, readSky, soaked, spectralColour, type SkyTable } from './spectrum-physics.ts';

const LO = 0.3, HI = 25, ROOF_K = 303.15; // the rose area is always drawn for a 30 degC surface, as the note under the chart says
const pct = (v: number) => `${Math.round(v * 100)}%`;
const link = (text: string, href: string) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
function kind(um: number, open: number) {
  if (um < 0.38) return 'Ultraviolet sunlight, invisible';
  const c = [[0.45, 'Violet'], [0.495, 'Blue'], [0.57, 'Green'], [0.59, 'Yellow'], [0.62, 'Orange'], [0.76, 'Red']].find(q => um < (q[0] as number));
  if (c) return `${c[1]} light, part of what we see`;
  if (um < 2.5) return 'Near infrared, the invisible half of sunlight';
  if (um < 4) return 'The faint end of sunlight';
  if (um >= 8 && um <= 13 && open > 0.4) return 'Heat that slips out through the gap in the sky';
  return open > 0.4 ? 'Heat, with the sky partly open' : 'Heat that the air mostly blocks and sends back';
}

export async function mount(el: HTMLElement, st: Store) {
  const { lam, sun, xyz } = st.engine.info;
  const get = async (u: string) => { const r = await fetch(new URL(u, document.baseURI)); if (!r.ok) throw new Error(`Could not load ${u}`); return r; };
  const [bin, meta] = await Promise.all([get('data/model.bin').then(r => r.arrayBuffer()), get('data/model.json').then(r => r.json())]);
  const sky: SkyTable = readSky(new Float64Array(bin), meta.layout);

  const light = slot('spectrum', 'light'), lightText = slot('spectrum', 'light-text'), heat_ = slot('spectrum', 'heat'), heatText = slot('spectrum', 'heat-text');
  const box = h('div', { class: 'plot' });
  const rWave = h('b', { class: 'num' }), rKind = h('span'), vYou = h('b', { class: 'num' }), vWhite = h('b', { class: 'num' }), vSky = h('b', { class: 'num' }), skyRow = h('div', {}, h('i', { class: 'hole' }), h('span', {}, 'A clear sky'), vSky);
  const key = (cls: string) => { const k = s('svg', { width: 34, height: 12, 'aria-hidden': 'true' }); k.append(s('path', { d: 'M1 6H33', class: cls })); return k; };
  const whiteRow = h('div', {}, key('white'), h('span', {}, 'Ordinary white paint'), vWhite);
  const readout = h('div', { class: 'readout' }, h('p', { class: 'wave' }, rWave, rKind), h('div', { class: 'vals' }, h('div', {}, key('you'), h('span', {}, 'Your paint'), vYou), whiteRow, skyRow));
  const hint = h('p', { class: 'note' }, 'Slide along the chart, or use the arrow keys, to read any point. The sideways scale is the wavelength, which is the length of the light or heat wave.');
  const whitePreset = fromPreset(PRESETS.find(p => p.id === 'white')!.r), compareText = h('p'), compare = h('div', { hidden: true }, h('h3', {}, 'How ordinary white paint compares'), compareText);
  const weather = segmented('Weather', SCENES.map(q => ({ id: q.id, name: q.name })), st.scene.id, id => st.setScene(SCENES.find(q => q.id === id)!));
  const bTitle = h('h3'), bText = h('p'), bBox = h('div', { class: 'bars' });
  const { button, sheet } = closer('How a roof can be colder than the air', [
    h('p', {}, 'Every roof soaks up some sunlight and gives off invisible heat of its own. Sunlight comes in short waves and this heat leaves in long ones, so one paint can send sunlight back and still give off heat well.'),
    h('p', {}, 'Water vapour and carbon dioxide in the air catch most of that heat and send it back down. Waves about 8 to 13 µm long slip through dry air, all the way to space. (1 µm is a thousandth of a millimetre.) Humid air narrows that gap.'),
    h('h3', {}, 'What the paint does to each kind of light and heat'),
    weather.el, box, readout, hint,
    compare, bTitle, bBox, bText,
    h('h3', {}, 'How to read the charts'),
    h('p', {}, 'Sunlight and heat are drawn to separate scales, so compare where they sit and ignore their sizes. The heat is drawn for a roof at 30\u00a0°C (86\u00a0°F). The floating slab of sky on the page is the same sky data: the more heat it stops at a wavelength, the thicker the slab.'),
    h('p', {}, `Ordinary white paint here is ${pct(whitePreset.fillers.find(f => f.id === 'rutile')!.share)} titanium dioxide in a ${whitePreset.thickness / 1000}\u00a0mm coat. Both paint curves are predictions, and `, h('a', { href: '#proof' }, 'Proof'), ' shows how far off the model tends to be.'),
    h('p', {}, 'Sunlight is ', link('ASTM G173 AM1.5', 'https://doi.org/10.1520/G0173-03R20'), '. The sky is a cloudless ', link('LOWTRAN7', 'https://github.com/space-physics/lowtran'), ' atmosphere, looking straight up.'),
  ], 'See how a roof can be colder than the air');
  slot('spectrum', 'acts').append(button); el.append(sheet);

  let shown = Float64Array.from(st.film.rNormal), white: Film | null = null, open = openness(sky, st.scene.w.waterMm), at = lam.findIndex(l => l >= 0.4), raf = 0, visible = false;
  let place: (() => void) | null = null, redraw: (() => void) | null = null;

  const heatNodes: number[] = []; for (let i = 0; i < NT; i++) if (lam[NS + i] <= HI) heatNodes.push(i);
  function build() {
    const W = Math.floor(box.clientWidth); if (W < 200) return;
    const small = W < 560, tight = W < 760, H = small ? 430 : Math.round(Math.min(560, Math.max(460, W * 0.5)));
    const L = small ? 40 : 52, R = 6, ceil = 78, top = ceil + 34, strip = 14, bottom = H - (small ? 62 : 56), PH = bottom - top;
    const X = (u: number) => L + Math.log(u / LO) / Math.log(HI / LO) * (W - L - R), Y = (v: number) => bottom - v * PH;
    const svg = s('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'slider', tabindex: 0, 'aria-label': 'Wavelength along the reflectance chart', 'aria-valuemin': 0, 'aria-valuemax': NS + heatNodes[heatNodes.length - 1], 'aria-orientation': 'horizontal' });
    const text = (x: number, y: number, t: string, o: Record<string, unknown> = {}) => { const e = s('text', { x, y, ...o }, t); svg.append(e); return e; };
    const area = (pts: [number, number][], cls: string, base = bottom) => s('path', { class: cls, d: `M${pts[0][0].toFixed(1)} ${base}${pts.map(p => `L${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('')}L${pts[pts.length - 1][0].toFixed(1)} ${base}Z` });

    // incoming sunlight and outgoing glow; multiplied by wavelength so that area on this log axis is energy
    const sp: [number, number][] = []; let peak = 0;
    for (let i = 1; i < NS - 1; i++) sp.push([lam[i], sun[i] / ((lam[i + 1] - lam[i - 1]) / 2) * lam[i]]);
    sp.unshift([lam[0], 0]); for (const p of sp) peak = Math.max(peak, p[1]);
    svg.append(area(sp.map(p => [X(p[0]), Y(p[1] / peak * 0.72)]), 'sun'));
    const gl: [number, number][] = [], es: [number, number][] = []; let gp = 0;
    for (let u = 2.6; u <= HI + 0.01; u *= 1.02) gp = Math.max(gp, glow(u, ROOF_K) * u);
    for (let u = 2.6; u < HI; u *= 1.02) gl.push([X(u), Y(glow(u, ROOF_K) * u / gp * 0.72)]); gl.push([X(HI), Y(glow(HI, ROOF_K) * HI / gp * 0.72)]);
    for (const i of heatNodes) { const u = lam[NS + i]; es.push([X(u), Y(glow(u, ROOF_K) * u / gp * 0.72 * open[i])]); }
    svg.append(area(gl, 'glow'), area(es, 'escape'));

    // the sky as a ceiling: solid where it is opaque to heat, a hole where heat gets out
    const cTop = 0, cH = ceil - 14, x4 = X(lam[NS]);
    svg.append(area(heatNodes.map(i => [X(lam[NS + i]), cTop + cH * (1 - open[i])] as [number, number]), 'ceiling', cTop));
    let rays = ''; for (let x = X(4.4); x < W - R; x += small ? 6 : 9) { const u = LO * (HI / LO) ** ((x - L) / (W - L - R)), i = heatNodes.find(j => lam[NS + j] >= u); if (i !== undefined && open[i] > 0.35) rays += `M${x.toFixed(1)} ${(Y(glow(u, ROOF_K) * u / gp * 0.72 * open[i]) - 7).toFixed(1)}V${(cTop + cH * (1 - open[i]) + 5).toFixed(1)}`; }
    svg.append(s('path', { class: 'rays', d: rays }));
    text(x4 - 10, cTop + (small ? 18 : 26), 'White gaps in the sky', { 'text-anchor': 'end' }); text(x4 - 10, cTop + (small ? 36 : 46), 'let heat out', { 'text-anchor': 'end' });

    for (const v of [0, 0.25, 0.5, 0.75, 1]) { svg.append(s('path', { class: v ? 'grid' : 'axis', d: `M${L} ${Y(v)}H${W - R}` })); text(L - 7, Y(v) + 5, pct(v), { 'text-anchor': 'end' }); }
    for (let i = 0; i < NS - 1; i++) if (lam[i] >= 0.38 && lam[i] < 0.77) svg.append(s('rect', { x: X(lam[i]), y: bottom + 1, width: X(lam[i + 1]) - X(lam[i]) + 0.6, height: strip, fill: spectralColour(lam[i] * 1000, xyz[i], xyz[NS + i], xyz[2 * NS + i]) }));
    for (const u of small ? [0.3, 1, 2, 4, 10, 25] : [0.3, 0.5, 1, 2, 3, 5, 8, 13, 25]) { svg.append(s('path', { class: 'axis', d: `M${X(u)} ${bottom}v${strip + 5}` })); text(X(u), bottom + strip + 20, `${u}`, { 'text-anchor': u === LO ? 'start' : u === HI ? 'end' : 'middle' }); }
    text(W - R, bottom + strip + 38, small ? 'wavelength, µm' : 'wavelength in µm, thousandths of a millimetre', { 'text-anchor': 'end', class: 'soft' });
    text(X(0.38), bottom + strip + 38, small ? 'light we see' : 'the light we can see', { class: 'soft' });
    text(L, top - (small ? 14 : 12), 'Share sent back', { class: 'soft' });

    const midSun = X(0.66), sunY = Y(0.26), hx = X(tight ? 10.5 : 17.4), hy = tight ? Y(0.8) : Y(0.42);
    const sunT = [text(midSun, sunY, 'Sunlight', { class: 'big sunt', 'text-anchor': 'middle' }), text(midSun, sunY + 19, 'coming in', { class: 'sunt', 'text-anchor': 'middle' })];
    text(hx, hy, 'Heat glow', { class: 'big heatt', 'text-anchor': 'middle' }); text(hx, hy + 18, 'of a warm roof', { class: 'heatt', 'text-anchor': 'middle' });
    if (!small) {
      text(X(10.3), Y(0.24), 'escapes', { class: 'esc', 'text-anchor': 'middle' }); text(X(10.3), Y(0.24) + 18, 'to space', { class: 'esc', 'text-anchor': 'middle' });
      text(X(10.2), cTop + 45, 'open', { class: 'skyt', 'text-anchor': 'middle' }); text(X(18), cTop + 42, 'closed', { class: 'lidt', 'text-anchor': 'middle' });
    }

    const wl = s('path', { class: 'white' }), halo = s('path', { class: 'halo' }), yl = s('path', { class: 'you' });
    const ideal = s('path', { class: 'ideal', d: `M${X(LO)} ${Y(1)}H${X(4)}V${Y(0)}H${W - R}` });
    const cursor = s('path', { class: 'cursor' }), dw = s('circle', { r: 5, class: 'dw' }), dy = s('circle', { r: 6.5, class: 'dy' });
    svg.append(ideal, wl, halo, yl);
    (tight ? ['Perfect'] : ['Perfect', 'paint']).forEach((t, i) => text(X(4) + 8, Y(0.92) + 18 * i, t, { class: 'soft idealt' }));
    const youT = text(0, 0, 'Your paint', { class: 'youT' }), whiteT = text(0, 0, 'Ordinary white paint', { class: 'whiteT' });
    svg.append(...sunT, cursor, dw, dy); // names stay readable where a line runs through them
    const line = (v: ArrayLike<number>) => { let d = ''; for (let i = 0; i < NW && lam[i] <= HI; i++) d += `${i ? 'L' : 'M'}${X(lam[i]).toFixed(1)} ${Y(v[i]).toFixed(1)}`; return d; };
    const near = (v: ArrayLike<number>, u: number) => v[lam.findIndex(l => l >= u)];
    redraw = () => {
      const d = line(shown); yl.setAttribute('d', d); halo.setAttribute('d', d);
      const same = !white || isWhite(); wl.setAttribute('d', same ? '' : line(white!.rNormal)); whiteT.style.display = same || tight ? 'none' : ''; // narrow charts leave the name to the key below
      // names sit beside their own line, on the side facing away from the other one
      const bright = near(shown, 0.68) > 0.86, ux = bright ? 0.68 : small ? 1.5 : 1.15, a = near(shown, ux);
      youT.setAttribute('x', String(X(ux))); youT.setAttribute('y', String(bright ? Y(a) + 27 : Y(Math.max(a, near(shown, 1), near(shown, 1.25), near(shown, 1.4))) - 13)); youT.setAttribute('text-anchor', 'middle');
      if (!same) {
        const v = white!.rNormal, above = near(shown, 1.6) >= near(v, 1.6), low = Math.min(...[1.2, 1.4, 1.62, 1.75, 1.9].map(u => near(v, u)));
        whiteT.setAttribute('x', String(X(above ? 1.93 : 1.72))); whiteT.setAttribute('y', String(above ? Y(low) + 24 : Y(Math.max(...[1.72, 1.8, 1.86, 1.92, 2].map(u => near(v, u)))) - 9)); whiteT.setAttribute('text-anchor', above ? 'end' : 'start');
      }
      const m = near(shown, 0.66), up = m > 0.08 && m < 0.44 ? Y(0.55) - Y(0.26) : 0; sunT.forEach(t => t.setAttribute('transform', `translate(0 ${up})`));
      place!();
    };
    place = () => {
      const u = lam[at], x = X(u), v = st.film.rNormal[at], o = at >= NS ? open[at - NS] : -1;
      cursor.setAttribute('d', `M${x} ${top - 6}V${bottom + strip}`); dy.setAttribute('cx', String(x)); dy.setAttribute('cy', String(Y(shown[at])));
      const w = white && !isWhite() ? white.rNormal[at] : null; dw.style.display = w === null ? 'none' : ''; if (w !== null) { dw.setAttribute('cx', String(x)); dw.setAttribute('cy', String(Y(w))); }
      const wave = `${u < 10 ? u.toFixed(2) : u.toFixed(1)} µm`, what = kind(u, o);
      rWave.textContent = wave; rKind.textContent = what; vYou.textContent = `sends back ${pct(v)}`; whiteRow.hidden = w === null; if (w !== null) vWhite.textContent = `sends back ${pct(w)}`;
      skyRow.hidden = o < 0; vSky.textContent = `lets ${pct(o)} out`;
      svg.setAttribute('aria-valuenow', String(at)); svg.setAttribute('aria-valuetext', `${wave}. ${what}. Your paint sends back ${pct(v)}.${w === null ? '' : ` Ordinary white paint sends back ${pct(w)}.`}${o < 0 ? '' : ` The sky lets through ${pct(o)}.`}`);
    };
    const last = NS + heatNodes[heatNodes.length - 1];
    const move = (e: PointerEvent) => {
      const u = LO * (HI / LO) ** Math.min(1, Math.max(0, (e.clientX - svg.getBoundingClientRect().left - L) / (W - L - R)));
      let b = 0; for (let i = 0; i <= last; i++) if (Math.abs(Math.log(lam[i] / u)) < Math.abs(Math.log(lam[b] / u))) b = i;
      if (b !== at) { at = b; place!(); }
    };
    svg.addEventListener('pointermove', e => move(e as PointerEvent)); svg.addEventListener('pointerdown', e => move(e as PointerEvent));
    svg.addEventListener('keydown', ev => {
      const e = ev as KeyboardEvent, j = e.shiftKey ? 10 : 1, to: Record<string, number> = { ArrowRight: at + j, ArrowUp: at + j, ArrowLeft: at - j, ArrowDown: at - j, PageUp: at + 10, PageDown: at - 10, Home: 0, End: last };
      if (!(e.key in to)) return; e.preventDefault(); at = Math.min(last, Math.max(0, to[e.key])); place!();
    });
    const had = box.contains(document.activeElement); box.replaceChildren(svg as unknown as Node); if (had) (svg as unknown as HTMLElement).focus(); redraw();
  }
  const whiteKey = encode(whitePreset), isWhite = () => encode(st.recipe) === whiteKey;

  function words() {
    const f = st.film, r = f.rSolar, humid = st.scene.w.waterMm > 35, black = f.window >= 0.8, night = st.scene.w.sun === 0;
    light.textContent = `${night ? 'By day, the paint' : 'The paint'} sends back ${r < 0.8 ? 'only ' : ''}${pct(r)} of the sunlight.`;
    lightText.textContent = r >= 0.9 ? night ? 'That is how it stays cool in the sun. The little sunlight it soaks up turns into heat.' : st.result.surfaceC - st.scene.w.airC <= -2 ? 'That is why the roof stays cool. The little sunlight the paint soaks up turns into heat.' : 'The sunlight it soaks up turns into heat, so a brighter paint would stay cooler.' : `The sunlight it soaks up turns into heat${r < 0.8 ? ', and that is far too much for a cool roof' : ', so a brighter paint would stay cooler'}.`;
    heat_.textContent = !black ? 'The paint sends only some of its heat up into the sky.' : night ? 'At night, the paint still sends heat up into the sky.' : 'The paint also sends heat up into the sky.';
    heatText.textContent = humid ? 'The pink lines are heat, which we cannot see. The air blocks most kinds of it. Some kinds can reach space, but humid air lets less through and cloud can block it.' : 'The pink lines are heat, which we cannot see. The air blocks most kinds of it, but a clear, dry sky lets some kinds through to space. Humid air lets less through, and cloud can block it.';
    compare.hidden = !white || isWhite(); if (!white || compare.hidden) return;
    const mine = soaked(lam, sun, f), other = soaked(lam, sun, white), sum = (b: Record<string, number>) => Object.values(b).reduce((a, v) => a + v, 0), w = (v: number) => `${Math.round(v)}\u00a0W`;
    const [band, theirs] = Object.entries(other).sort((a, b) => Math.abs(b[1] - mine[b[0]]) - Math.abs(a[1] - mine[a[0]]))[0];
    compareText.textContent = `Out of every 1,000 W of sunlight, ordinary white paint would soak up ${w(sum(other))} and your paint ${w(sum(mine))}. The biggest difference is in ${band}: ${w(theirs)} against ${w(mine[band])}. This counts light from every direction, so it is slightly more than the recipe panel suggests.`;
  }
  function bars() {
    if (!Number.isFinite(st.result.surfaceC)) return;
    const b = balance(st.film, sky, lam, st.scene.w, st.result), hot = b.air < 0;
    const d = st.result.surfaceC - st.scene.w.airC;
    bTitle.textContent = `The roof settles at ${st.temp(st.result.surfaceC)}, where heat in equals heat out`;
    bText.textContent = `${b.bounced > 0.5 ? `Another ${Math.round(b.bounced)} W/m² of sunlight bounces off, so it is left out of the bars. ` : ''}${d < -0.05 ? `The paint settles ${st.delta(-d)} below the air, so the air keeps warming it.` : d > 0.05 ? `The paint settles ${st.delta(d)} above the air, so the wind carries heat away.` : 'The paint settles at the temperature of the air.'} Other published formulas for the heat of a clear sky run up to about 20 W/m² higher, which would leave it a little warmer.${st.scene.w.sun > 0 ? ` In an outdoor test at peak sun, a real cooling film ran ${st.delta(NOON_GAP)} warmer than this model.` : ''}`;
    type Part = { name: string; w: number; cls: string };
    const into: Part[] = [{ name: 'Heat from the sky', w: b.sky, cls: 'c-sky' }, { name: 'Warmth from the air', w: Math.max(0, b.air), cls: 'c-air' }, { name: 'Soaked-up sunlight', w: b.sun, cls: 'c-sun' }].filter(p => p.w >= 0.5);
    const out: Part[] = [{ name: 'Heat the roof gives off', w: b.own, cls: 'c-own' }, { name: 'Heat carried off by the air', w: hot ? -b.air : 0, cls: 'c-air' }].filter(p => p.w >= 0.5);
    const total = (p: Part[]) => p.reduce((a, q) => a + q.w, 0), W = Math.floor(bBox.clientWidth), H = 330, base = H - 30, max = Math.max(total(into), total(out)), k = (base - 8) / max, bw = Math.min(88, W * (W < 320 ? 0.12 : 0.17)), mid = W / 2, gap = 5;
    const room = mid - gap - bw - 24, fit = (n: string) => { if (n.length * 7.9 <= room) return [n]; const w = n.split(' '), c = Math.ceil(w.length / 2); return [w.slice(0, c).join(' '), w.slice(c).join(' ')]; }, tall = [...into, ...out].some(p => fit(p.name).length > 1) ? 60 : 44;
    if (W < 200) return;
    const svg = s('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Coming in: ${into.map(p => `${p.name} ${Math.round(p.w)}`).join(', ')}. Going out: ${out.map(p => `${p.name} ${Math.round(p.w)}`).join(', ')}. All in watts per square metre.` });
    const pile = (ps: Part[], side: -1 | 1) => {
      const x = side < 0 ? mid - gap - bw : mid + gap, edge = side < 0 ? x - 10 : x + bw + 10; let y = base; const tags: { p: Part; y: number; c: number }[] = [];
      for (const p of ps) { const q = p.w * k; y -= q; svg.append(s('rect', { x, y, width: bw, height: Math.max(1.5, q - 1.5), class: p.cls })); tags.push({ p, y: y + q / 2, c: y + q / 2 }); }
      tags.sort((a, c) => c.c - a.c); for (let i = 0, floor = base - tall + 24; i < tags.length; i++) { tags[i].y = Math.min(tags[i].y, floor); floor = tags[i].y - tall; }
      const need = 20 - tags[tags.length - 1].y; if (need > 0) for (let i = tags.length - 1, lim = 20; i >= 0; i--) { tags[i].y = Math.max(tags[i].y, lim); lim = tags[i].y + tall; }
      for (const g of tags) {
        const a = side < 0 ? 'end' : 'start', tx = edge + side * 12;
        svg.append(s('path', { class: 'lead', d: `M${edge - side * 8} ${g.c}L${edge + side * 8} ${g.y}` }), s('text', { x: tx, y: g.y - 1, 'text-anchor': a, class: 'val' }, `${Math.round(g.p.w)} W/m²`), ...fit(g.p.name).map((t, i) => s('text', { x: tx, y: g.y + 17 + 17 * i, 'text-anchor': a }, t)));
      }
      svg.append(s('text', { x: x + bw / 2, y: base + 22, 'text-anchor': 'middle', class: 'val' }, side < 0 ? 'In' : 'Out'));
    };
    pile(into, -1); pile(out, 1); svg.append(s('path', { class: 'axis', d: `M${mid - gap - bw - 6} ${base}H${mid + gap + bw + 6}` })); bBox.replaceChildren(svg as unknown as Node);
  }
  const paint = () => { if (box.clientWidth) redraw?.(); };
  function film() {
    words(); bars(); cancelAnimationFrame(raf);
    const to = st.film.rNormal, from = shown;
    if (st.coarse || !visible || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) { shown = Float64Array.from(to); paint(); return; }
    const t0 = performance.now(), step = (t: number) => {
      const f = Math.min(1, Math.max(0, (t - t0) / 360)), e = 1 - (1 - f) ** 3; shown = from.map((v, i) => v + (to[i] - v) * e); paint(); if (f < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }
  words();
  whenVisible(el, () => {
    void st.engine.solve(whitePreset, 1, true).then(f => { white = f; if (box.clientWidth) redraw?.(); words(); });
    // the page's picture and the sheet's charts each follow their own width; the sheet has none until it opens
    const follow = (node: HTMLElement, fn: () => void) => { let w = 0, id = 0; new ResizeObserver(() => { if (node.clientWidth === w) return; w = node.clientWidth; cancelAnimationFrame(id); id = requestAnimationFrame(fn); }).observe(node); };
    follow(box, () => { build(); bars(); });
    st.on('film', film); st.on('result', bars); st.on('unit', bars);
    st.on('scene', () => { weather.set(st.scene.id); open = openness(sky, st.scene.w.waterMm); words(); build(); });
  }, on => { visible = on; });
  st.on('film', words); st.on('result', words);
}
