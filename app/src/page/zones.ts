/** Where the words leave room for the picture. */
export type Band = [number, number];
export interface Zone { /** free in every panel of the section */ all: Band; /** free in each panel */ each: Band[] }
/** The free band of each section: below its lowest headline, above its highest text. The first section keeps both at the top. */
export function zones(sections: HTMLElement[]): Zone[] {
  return sections.map((s, i) => {
    const each = [...s.querySelectorAll<HTMLElement>('.panel')].map((p): Band => { const r = p.getBoundingClientRect(), H = Math.max(1, r.height), head = p.querySelector('.sky-type')!.getBoundingClientRect(), copy = p.querySelector('.copy')!.getBoundingClientRect(); return [((i ? head : copy).bottom - r.top) / H, i ? (copy.top - r.top) / H : 1]; });
    return { each, all: [Math.max(0, ...each.map(b => b[0])), Math.min(1, ...each.map(b => b[1]))] };
  });
}
