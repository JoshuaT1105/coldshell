/** Searchable list of cities grouped by region (ARIA combobox with a listbox popup). */
import { h } from '../ui/dom.ts';

export interface City { id: string; name: string; country: string; lat: number; lon: number; file: string; utc_offset_h: { jan: number; jul: number } }
const REGIONS: [string, string][] = [['North America', 'US MX'], ['South America', 'CO PE BR AR'], ['Europe', 'GB FR ES DE GR TR RU'], ['Middle East and Africa', 'EG NG KE ZA SA AE'], ['South Asia', 'PK IN BD'], ['East and Southeast Asia', 'TH ID SG PH VN HK CN JP KR'], ['Australia', 'AU']];
export const regionOf = (c: City) => REGIONS.find(r => r[1].split(' ').includes(c.country))?.[0] ?? 'Other';
const plain = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function picker(cities: City[], countryName: (c: City) => string, value: string, on: (id: string) => void) {
  const list = h('div', { class: 'list', role: 'listbox', id: 'city-list', 'aria-label': 'Cities', hidden: true });
  const inp = h('input', { type: 'text', id: 'city-input', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'city-list', 'aria-autocomplete': 'list', autocomplete: 'off', spellcheck: 'false' });
  const el = h('div', { class: 'pick' }, h('label', { class: 'vh', for: 'city-input' }, 'City'), inp, list);
  let shown: HTMLElement[] = [], act = -1;
  const name = () => cities.find(c => c.id === value)!.name;
  const mark = (i: number) => { shown[act]?.classList.remove('on'); act = i; const o = shown[i]; if (o) { o.classList.add('on'); inp.setAttribute('aria-activedescendant', o.id); const a = o.offsetTop, b = a + o.offsetHeight; if (a < list.scrollTop + 34) list.scrollTop = a - 34; else if (b > list.scrollTop + list.clientHeight) list.scrollTop = b - list.clientHeight; } else inp.removeAttribute('aria-activedescendant'); };
  const close = () => { list.hidden = true; inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant'); inp.value = name(); };
  const choose = (id: string) => { value = id; close(); on(id); };
  const open = (q = '') => {
    const k = plain(q.trim()); shown = []; const kids: Node[] = [];
    for (const [r] of REGIONS) {
      const hit = cities.filter(c => regionOf(c) === r && (!k || plain(`${c.name} ${countryName(c)} ${r}`).split(/\s+/).some((_, i, a) => a.slice(i).join(' ').startsWith(k)))).sort((a, b) => a.name.localeCompare(b.name));
      if (!hit.length) continue;
      const opts = hit.map(c => { const o = h('div', { class: 'opt', role: 'option', id: `city-opt-${c.id}`, 'aria-label': `${c.name}, ${countryName(c)}`, 'aria-selected': String(c.id === value) }, h('span', {}, c.name), h('small', {}, countryName(c))); o.addEventListener('pointerdown', e => e.preventDefault()); o.addEventListener('click', () => choose(c.id)); return o; });
      shown.push(...opts); kids.push(h('div', { role: 'group', 'aria-label': r }, h('p', { class: 'reg', 'aria-hidden': 'true' }, r), ...opts));
    }
    list.replaceChildren(...(kids.length ? kids : [h('p', { class: 'none' }, 'No city by that name here. There are 45 to choose from.')]));
    list.hidden = false; inp.setAttribute('aria-expanded', 'true'); act = -1; mark(k ? 0 : shown.findIndex(o => o.id === `city-opt-${value}`));
  };
  inp.addEventListener('focus', () => inp.select());
  inp.addEventListener('click', () => { if (list.hidden) { inp.select(); open(); } });
  inp.addEventListener('input', () => open(inp.value));
  inp.addEventListener('blur', close);
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (list.hidden) open(); else mark((act + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % (shown.length || 1)); }
    else if (e.key === 'Enter' && !list.hidden && shown[act]) { e.preventDefault(); choose(shown[act].id.slice(9)); }
    else if (e.key === 'Escape' && !list.hidden) { e.preventDefault(); close(); }
  });
  close();
  return { el, set: (id: string) => { value = id; close(); } };
}
