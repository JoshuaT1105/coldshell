/** Where the words leave room for the picture. Every moving part of the page has its words at the top, in the middle, and its
 *  picture below them. `--foot` on the panel tells the style sheet where the words end. Each panel is measured when its words or the window change, never while scrolling. */
export type Band = [top: number, foot: number];
export interface Zone { /** page time from which the words stand still, and until when */ from: number; to: number; /** the free band under them, as shares of the picture's height */ band: Band }

/** A phone on its side: too low for words above a picture, so the words take the left half and the picture the right (see `beside` in src/style.css). */
export const beside = () => innerHeight <= 480 && innerWidth > innerHeight * 1.2;

/** Foot of `e` inside its panel, without the small rise that the words make as they come in. */
const foot = (e: HTMLElement) => e.offsetTop + e.offsetHeight;
export function zones(sections: HTMLElement[], height: number, free = false): Zone[] {
  return sections.flatMap((s, i) => [...s.querySelectorAll<HTMLElement>('.panel')].map((p): Zone => {
    const [, b, c] = p.dataset.span!.split(' ').map(Number), copy = p.querySelector<HTMLElement>('.copy')!, base = p.querySelector<HTMLElement>('.base'), low = Math.max(foot(p.querySelector<HTMLElement>('h1, h2')!), copy.offsetHeight ? foot(copy) : 0), end = base?.offsetHeight ? base.offsetTop : p.offsetHeight; p.style.setProperty('--foot', `${low}px`);
    return { from: i + b, to: i + Math.min(.999, c), band: free ? [56 / height, 1] : [low / height, Math.min(1, end / height)] };
  }));
}
