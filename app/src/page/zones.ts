/** Where the words leave room for the picture. */
export type Band = [number, number];
export interface Zone { /** free in every panel of the section */ all: Band; /** free in each panel */ each: Band[]; /** the last line of the first headline: right end, foot and height, as shares of the window */ last?: [number, number, number]; /** the text under it: right end, top and foot */ quiet?: [number, number, number] }
/** The free band of each section: below its lowest headline, above its highest text. The first section keeps both at the top. */
export function zones(sections: HTMLElement[]): Zone[] {
  return sections.map((s, i) => {
    const each = [...s.querySelectorAll<HTMLElement>('.panel')].map((p): Band => { const r = p.getBoundingClientRect(), H = Math.max(1, r.height), head = p.querySelector('.sky-type')!.getBoundingClientRect(), copy = p.querySelector('.copy')!.getBoundingClientRect(); return [((i ? head : copy).bottom - r.top) / H, i ? (copy.top - r.top) / H : 1]; });
    let last: Zone['last'], quiet: Zone['quiet']; if (!i) { const p = s.querySelector('.panel')!.getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(s.querySelector('.sky-type')!); const q = [...r.getClientRects()].filter(b => b.width > 2).pop(), c = [...s.querySelectorAll('.copy .lede, .copy .fine, .copy .acts')].map(b => { r.selectNodeContents(b); return r.getBoundingClientRect(); }).filter(b => b.width); if (q) last = [(q.right - p.left) / p.width, (q.bottom - p.top) / p.height, q.height / p.height]; if (c.length) quiet = [(Math.max(...c.map(b => b.right)) - p.left) / p.width, (Math.min(...c.map(b => b.top)) - p.top) / p.height, (Math.max(...c.map(b => b.bottom)) - p.top) / p.height]; }
    return { each, last, quiet, all: [Math.max(0, ...each.map(b => b[0])), Math.min(1, ...each.map(b => b[1]))] };
  });
}
