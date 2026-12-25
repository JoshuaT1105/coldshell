/** Finding your way: the list of sections, and the ruler that says how big the picture is, from the whole Earth down to one grain. */
import { h } from '../ui/dom.ts';

export const SECTIONS: [id: string, name: string][] = [['light', 'The roof'], ['spectrum', 'Sun and sky'], ['coat', 'The coat'], ['air', 'Trapped air'], ['shell', 'The eggs'], ['search', 'Better recipes'], ['world', 'The world'], ['city', 'A year in a city'], ['colour', 'Colour'], ['proof', 'Proof'], ['end', 'What is missing']];
const TOP = 7.4, BOTTOM = -6.4, at = (exp: number) => Math.min(1, Math.max(0, (TOP - exp) / (TOP - BOTTOM))) * 100;
const STOPS: [id: string, name: string, metres: number][] = [['world', 'Earth', 1.27e7], ['city', 'City', 2e4], ['light', 'Roof', 5], ['shell', 'Egg', .057], ['coat', 'Coat', 5e-4], ['air', 'Grain', 1e-6]];
export const size = (m: number) => { const f = (v: number) => (v >= 100 ? Math.round(+v.toPrecision(2)) : +v.toPrecision(2)).toLocaleString('en-US'); return m >= 1000 ? `${f(m / 1000)} km` : m >= 1 ? `${f(m)} m` : m >= .01 ? `${f(m * 100)} cm` : m >= .001 ? `${f(m * 1000)} mm` : `${f(m * 1e6)} µm`; };

export function places() {
  const button = document.getElementById('contents')!, index = document.getElementById('index')!, ruler = document.getElementById('ruler')!;
  const links = SECTIONS.map(([id, name]) => h('a', { href: `#${id}` }, name)); index.append(h('ul', {}, ...links.map(a => h('li', {}, a))));
  const open = (on: boolean) => { index.hidden = !on; button.setAttribute('aria-expanded', String(on)); if (on) (links.find(a => a.hasAttribute('aria-current')) ?? links[0]).focus({ preventScroll: true }); };
  button.addEventListener('click', () => open(!!index.hidden)); window.addEventListener('keydown', e => { if (e.key === 'Escape' && !index.hidden) { open(false); button.focus(); } });
  document.addEventListener('pointerdown', e => { if (!index.hidden && !index.contains(e.target as Node) && e.target !== button) open(false); }); index.addEventListener('click', e => { if ((e.target as Element).closest('a')) open(false); });
  const value = h('b', { class: 'num' }), mark = h('div', { class: 'mark', 'aria-hidden': 'true' }, value), stops = STOPS.map(([id, name, m]) => h('a', { href: `#${id}`, style: `top:${at(Math.log10(m)).toFixed(2)}%` }, h('span', {}, name))), ticks = Array.from({ length: 14 }, (_, i) => h('i', { style: `top:${at(7 - i).toFixed(2)}%` }));
  ruler.append(h('div', { class: 'scale' }, ...ticks, ...stops, mark)); let text = '';
  return {
    current(id: string) { for (const a of [...links, ...stops]) { if (a.hash === `#${id}`) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); } },
    /** Height of the picture in metres. Null where the picture has no size of its own. */
    metres(m: number | null) { ruler.classList.toggle('off', m === null); if (m === null) return; mark.style.transform = `translateY(calc(var(--long) * ${(at(Math.log10(m)) / 100).toFixed(4)}))`; const here = at(Math.log10(m)); stops.forEach((a, i) => a.classList.toggle('near', Math.abs(at(Math.log10(STOPS[i][2])) - here) < 5)); const t = size(m); if (t !== text) { text = t; value.textContent = t; } },
  };
}
