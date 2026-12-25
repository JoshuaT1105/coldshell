/** Tiny DOM helpers. Text always goes in as text, never as markup. */
type Kid = Node | string | number | null | undefined | false;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'style') e.style.cssText = String(v);
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  e.append(...kids.filter((k): k is Node | string | number => k !== null && k !== undefined && k !== false).map(k => typeof k === 'number' ? String(k) : k));
  return e;
}
export function s(tag: string, props: Record<string, unknown> = {}, ...kids: (Node | string)[]): SVGElement {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(props)) if (v !== undefined && v !== null) e.setAttribute(k, String(v));
  e.append(...kids); return e;
}
/** Labelled slider with a live value. `log` gives a logarithmic scale. */
export function slider(o: { id: string; label: string; min: number; max: number; value: number; step?: number; log?: boolean; fmt: (v: number) => string; hint?: string; color?: string; on: (v: number, live: boolean) => void }) {
  const f = (v: number) => o.log ? Math.log(v) : v, g = (v: number) => o.log ? Math.exp(v) : v;
  const lo = f(o.min), hi = f(o.max);
  const inp = h('input', { type: 'range', id: o.id, min: lo, max: hi, step: o.log ? (hi - lo) / 200 : o.step ?? 'any', style: o.color ? `--c:${o.color}` : undefined });
  const out = h('output', { for: o.id, 'aria-live': 'off' });
  const small = o.hint ? h('small', {}, o.hint) : null;
  const paint = (v: number) => { const t = o.fmt(v); if (out.textContent !== t) out.textContent = t; inp.style.setProperty('--p', `${(100 * (f(v) - lo)) / (hi - lo)}%`); if (inp.getAttribute('aria-valuetext') !== t) inp.setAttribute('aria-valuetext', t); };
  const set = (v: number) => { inp.value = String(f(v)); paint(v); };
  inp.addEventListener('input', () => { const v = g(+inp.value); paint(v); o.on(v, true); });
  inp.addEventListener('change', () => o.on(g(+inp.value), false));
  set(o.value);
  return { el: h('div', { class: 'field' }, h('label', { for: o.id }, o.label), out, inp, small), set, input: inp, hint: small };
}
export function segmented<T extends string>(label: string, items: { id: T; name: string }[], value: T, on: (v: T) => void) {
  const btns = items.map(i => h('button', { type: 'button', 'aria-pressed': i.id === value, onclick: () => { set(i.id); on(i.id); } }, i.name));
  const set = (v: T) => btns.forEach((b, i) => b.setAttribute('aria-pressed', String(items[i].id === v)));
  set(value);
  return { el: h('div', { class: 'seg', role: 'group', 'aria-label': label }, ...btns), set };
}
/** The second layer of the page. The story stays short; the working, tables and sources open in a sheet over it. */
export function closer(title: string, kids: Kid[], label = 'Look closer') {
  const shut = h('button', { type: 'button', class: 'shut', 'aria-label': 'Close', onclick: () => sheet.close() }, s('svg', { viewBox: '0 0 20 20', width: 20, height: 20, 'aria-hidden': 'true' }, s('path', { d: 'M4 4l12 12M16 4L4 16', stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linecap': 'round' })));
  const sheet = h('dialog', { class: 'closer', 'aria-label': title }, shut, h('div', { class: 'inside' }, h('h2', {}, title), ...kids));
  // a press that starts and ends on the backdrop closes it; one that drags out of a slider does not
  let out = false; sheet.addEventListener('pointerdown', e => { out = e.target === sheet; }); sheet.addEventListener('click', e => { if (out && e.target === sheet) sheet.close(); });
  sheet.addEventListener('close', () => document.body.classList.toggle('sheet-over', !!document.querySelector('dialog[open]')));
  const button = h('button', { type: 'button', class: 'more', 'aria-haspopup': 'dialog', onclick: () => { document.body.classList.add('sheet-over'); sheet.showModal(); sheet.scrollTop = 0; } }, label, s('svg', { viewBox: '0 0 20 20', width: 22, height: 22, 'aria-hidden': 'true' }, s('circle', { cx: 10, cy: 10, r: 10, fill: 'currentColor' }), s('path', { d: 'M10 5.5v9M5.5 10h9', stroke: '#fff', 'stroke-width': 1.8, 'stroke-linecap': 'round' })));
  return { button, sheet };
}
/** Calls back once the element first comes near the screen, and reports visibility after that. */
export function whenVisible(el: Element, first: () => void, change?: (on: boolean) => void, margin = '300px', /** a page event that starts it earlier */ early = '') {
  let done = false; if (early) addEventListener(early, () => { if (!done) { done = true; first(); change?.(true); } }, { once: true });
  new IntersectionObserver(es => { const on = es.some(e => e.isIntersecting); if (on && !done) { done = true; first(); } if (done) change?.(on); }, { rootMargin: margin }).observe(el);
}
/** Saves a file. Falls back to the clipboard where a host page refuses downloads. */
export async function saveFile(name: string, text: string, type = 'text/plain') {
  const host = (globalThis as { claude?: { use(n: string): Promise<{ save(f: { filename: string; data: string }): Promise<unknown> } | null> } }).claude;
  if (host) { try { const d = await host.use('downloads'); if (d) { await d.save({ filename: name, data: text }); return 'saved'; } } catch { /* use the clipboard */ } await navigator.clipboard.writeText(text); return 'copied'; }
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); return 'saved';
}
