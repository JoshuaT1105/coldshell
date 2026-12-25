/** The one picture of this section: sunlight, escaping heat, the paint as a line, and the gap in the sky. No numbers of its own; it draws what it is given. */
import { NS, NT, type Film } from '../core/types.ts';
import { s } from '../ui/dom.ts';
import { glow } from './spectrum-physics.ts';

const LO = 0.3, HI = 20, N = 260;
/** Position along the picture, 0 to 1. Logarithmic, with the empty stretch between sunlight and heat squeezed; the sheet has the even scale. */
const KNOTS: [number, number][] = [[LO, 0], [2.4, 0.43], [6.2, 0.55], [HI, 1]];
function bent(um: number) {
  const j = um < KNOTS[1][0] ? 0 : um < KNOTS[2][0] ? 1 : 2, [a, p] = KNOTS[j], [b, q] = KNOTS[j + 1];
  return p + (q - p) * Math.log(um / a) / Math.log(b / a);
}
/** The same with its two bends rounded, so that the paint's line has no corners of the axis's making. */
export function along(um: number) {
  const half = Math.min(0.4, Math.log(um / LO), Math.log(HI / um)); let a = 0; for (let j = -10; j <= 10; j++) a += bent(um * Math.exp(half * j / 10)); return a / 21;
}
/** Gaussian average over ln(wavelength), so that the shapes read as shapes. */
export function smooth(lam: ArrayLike<number>, v: ArrayLike<number>, from: number, to: number, um: number, width: number) {
  let a = 0, w = 0;
  for (let i = from; i < to; i++) {
    const d = Math.log(lam[i] / um) / width; if (Math.abs(d) > 4) continue;
    const g = Math.exp(-d * d / 2) * Math.log(lam[Math.min(to - 1, i + 1)] / lam[Math.max(from, i - 1)]); a += g * v[i]; w += g;
  }
  return w ? a / w : 0;
}
const round = (v: number) => v.toFixed(1), ease = (a: number, b: number, v: number) => { const x = Math.min(1, Math.max(0, (v - a) / (b - a))); return x * x * (3 - 2 * x); };

/** A last light rounding, by neighbours. */
const blur = (v: number[], k = 7) => v.map((_, i) => { const n = Math.min(k, i, v.length - 1 - i); let a = 0, w = 0; for (let j = -n; j <= n; j++) { const g = 1 + Math.cos(Math.PI * j / (n + 1)); a += g * v[i + j]; w += g; } return a / w; });

export interface Words { sun: string; heat: string; gap: string; alt: string; night: boolean }
export function picture(box: HTMLElement, lam: Float64Array, sun: Float64Array, roofK: number) {
  const us = Array.from({ length: N }, (_, i) => LO * (HI / LO) ** (i / (N - 1))), sunU = us.filter(u => u < 2.7), heatU = us.filter(u => u >= 5.4);
  const dens = Float64Array.from({ length: NS }, (_, i) => i && i < NS - 1 ? sun[i] / ((lam[i + 1] - lam[i - 1]) / 2) * lam[i] : 0); // times wavelength, so that area on a log scale is energy
  const hill = blur(sunU.map(u => smooth(lam, dens, 0, NS, u, 0.13) * ease(0.29, 0.44, u) * ease(2.7, 1.9, u)), 9), hillTop = Math.max(...hill);
  const warm = heatU.map(u => glow(u, roofK) * u * ease(5.4, 7.5, u) * ease(HI, 15, u)), warmTop = Math.max(...heatU.map(u => glow(u, roofK) * u));
  let parts: { svg: SVGElement; you: SVGElement; escape: SVGElement; bounce: SVGElement; rise: SVGElement; name: SVGElement; texts: SVGElement[] } | null = null;
  let X = (_: number) => 0, Y = (_: number) => 0, W = 0, small = false, head = 0, clear: number[] = [], soft: number[] = [], bottom = 0;
  /** An arrow through the given points, with a solid head, as one filled shape per leg. */
  const arrow = (x0: number, y0: number, x1: number, y1: number, w: number, tip: boolean) => {
    const n = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / n, uy = (y1 - y0) / n, L = tip ? (small ? 13 : 22) : 0, q = (x: number, y: number, k: number) => `${round(x - uy * k)} ${round(y + ux * k)}`, bx = x1 - ux * L, by = y1 - uy * L;
    return `M${q(x0, y0, w / 2)}L${q(bx, by, w / 2)}${tip ? `L${q(bx, by, L * 0.72)}L${round(x1)} ${round(y1)}L${q(bx, by, -L * 0.72)}` : ''}L${q(bx, by, -w / 2)}L${q(x0, y0, -w / 2)}Z`;
  };
  const shape = (us: number[], y: (i: number) => number) => `M${round(X(us[0]))} ${bottom}${us.map((u, i) => `L${round(X(u))} ${round(y(i))}`).join('')}L${round(X(us[us.length - 1]))} ${bottom}Z`;

  function build(open: Float64Array) {
    W = Math.floor(box.clientWidth); if (W < 200) return;
    small = W < 620; const H = small ? 420 : Math.round(Math.min(530, W * 0.52)), lid = small ? 30 : 48;
    head = small ? 48 : 64; bottom = H - (small ? 62 : 82); const PH = bottom - head - lid - (small ? 28 : 34);
    X = u => along(u) * W; Y = v => bottom - v * PH;
    const svg = s('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img' }), mid = X(10.6), left = X(heatU[0]);
    const text = (x: number, y: number, cls: string, t = '', anchor = 'middle') => { const e = s('text', { x: round(x), y, class: cls, 'text-anchor': anchor }, t); svg.append(e); return e; };
    clear = heatU.map(u => smooth(lam.subarray(NS), open, 0, NT, u, 0.06)); soft = heatU.map(u => smooth(lam.subarray(NS), open, 0, NT, u, 0.1));
    // the sky as a lid over the heat: as solid as the air is closed to it
    const fade = s('linearGradient', { id: 'sky-lid', gradientUnits: 'userSpaceOnUse', x1: left, x2: W, y1: 0, y2: 0 }, ...heatU.filter((_, i) => i % 3 === 0).map(u => s('stop', { offset: ((X(u) - left) / (W - left)).toFixed(4), 'stop-color': '#a9d4ff', 'stop-opacity': (1 - ease(0.05, 0.8, clear[heatU.indexOf(u)])).toFixed(3) })));
    const you = s('path', { class: 'you', pathLength: 1 }), escape = s('path', { class: 'escape' }), bounce = s('path', { class: 'sun bounce' }), rise = s('path', { class: 'escape rise' });
    svg.append(s('defs', {}, fade), s('rect', { x: left, y: head, width: W - left, height: lid, rx: small ? 8 : 12, fill: 'url(#sky-lid)' }),
      s('path', { class: 'sun', d: shape(sunU, i => Y(hill[i] / hillTop * 0.74)) }), escape, s('path', { class: 'axis', d: `M0 ${bottom}H${W}` }), bounce, rise, you);
    const xs = Math.max(W * 0.2, small ? 60 : 0), y1 = bottom + (small ? 30 : 40), y2 = bottom + (small ? 52 : 68);
    parts = { svg, you, escape, bounce, rise, name: text(0, 0, 'youT', small ? 'Sent back' : 'Light sent back', 'start'), texts: [text(xs, y1, 'what', 'Sunlight'), text(xs, y2, 'does'), text(mid, y1, 'what', 'Heat'), text(mid, y2, 'does'), text(mid, small ? 16 : 20, 'gap')] };
    box.replaceChildren(svg as unknown as Node);
  }
  function draw(film: Film['rNormal'], sentBack: number) {
    if (!parts) return;
    const v = blur(us.map(u => smooth(lam, film, 0, lam.length, u, 0.05 + 0.13 * ease(1, 2.6, u) * ease(8, 6, u))));
    parts.you.setAttribute('d', us.map((u, i) => `${i ? 'L' : 'M'}${round(X(u))} ${round(Y(v[i]))}`).join(''));
    const skip = us.length - heatU.length, out = (i: number) => warm[i] / warmTop * soft[i] * (1 - v[skip + i]) * 0.86;
    parts.escape.setAttribute('d', shape(heatU, i => Y(out(i))));
    // sunlight comes down, meets the paint and leaves again, thinner by what the paint kept; heat goes up through the gap
    const at = us.findIndex(u => X(u) >= (small ? Math.max(W * 0.31, 98) : W * 0.2)), x = X(us[at]), y = Y(Math.max(...v.filter((_, i) => Math.abs(X(us[i]) - x) < 9))) - (small ? 5 : 8), dx = W * (small ? 0.065 : 0.05), w = small ? 7 : 11, sky = small ? head - 8 : head;
    parts.bounce.setAttribute('d', arrow(x - dx, sky, x - w / 2, y, w, false) + arrow(x + w / 2, y, x + dx, sky, Math.max(1.5, w * sentBack), true));
    const mid = X(10.6), k = heatU.findIndex(u => u >= 10.6); parts.rise.setAttribute('d', arrow(mid, Y(out(k)) + 4, mid, head - (small ? 12 : 14), w, true));
    parts.name.setAttribute('y', round(Y(Math.max(...v.filter((_, i) => X(us[i]) < (small ? 84 : 110)))) - (small ? 12 : 16)));
  }
  function say(w: Words) { if (!parts) return; const { svg, texts } = parts; svg.setAttribute('aria-label', w.alt); svg.classList.toggle('night', w.night); texts[1].textContent = w.sun; texts[3].textContent = small ? w.heat.replace(' to space', '') : w.heat; texts[4].textContent = w.gap;
    for (const i of [1, 3, 4]) { const e = texts[i], half = (e as SVGTextElement).getComputedTextLength() / 2, c = i === 1 ? Math.max(W * 0.2, small ? 60 : 0) : X(10.6); e.setAttribute('x', round(Math.min(W - half, Math.max(half, c)))); } // nothing runs off a narrow screen
  }
  return { build, draw, say };
}
