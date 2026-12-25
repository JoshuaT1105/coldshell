/** Where the words leave room for the picture. */
/** The free band of each section: below its lowest headline, above its highest text. The first section keeps both at the top. */
export function zones(sections: HTMLElement[]) {
  return sections.map((s, i): [number, number] => { let a = 0, b = 1; s.querySelectorAll<HTMLElement>('.panel').forEach(p => { const r = p.getBoundingClientRect(), H = Math.max(1, r.height), head = p.querySelector('.sky-type')!.getBoundingClientRect(), copy = p.querySelector('.copy')!.getBoundingClientRect(); a = Math.max(a, ((i ? head : copy).bottom - r.top) / H); if (i) b = Math.min(b, (copy.top - r.top) / H); }); return [a, b]; });
}
