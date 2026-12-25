/** What the sections work out and the scenes draw. A section sets its feed; the scene listens. Neither knows the other. */
import type { Cand, View } from '../sections/search-chart.ts';
import type { Frame, MapView } from '../sections/world-map.ts';
import type { Sample } from '../sections/proof-charts.ts';

export class Feed<T> {
  value: T | null = null; private subs = new Set<(v: T) => void>();
  set(v: T) { this.value = v; this.touch(); }
  /** The value changed inside. */
  touch() { if (this.value) for (const f of this.subs) f(this.value); }
  /** Also called at once with what is already there. */
  on(f: (v: T) => void) { this.subs.add(f); if (this.value) f(this.value); }
}
export interface SearchPicture extends View { /** the front after each round, as [x, cooling] */ fronts: { round: number; pts: [number, number][] }[]; /** words for one paint */ describe(c: Cand): string; round: number }
export interface WorldPicture { frame: Frame; coast: { w: number; h: number; d: Uint8Array }; valid: Uint8Array }
/** Surface minus air for every hour of the year, by map cell (24 x day + hour). */
export interface Year { name: string; lat: number; lon: number; mine: Float32Array; dark: Float32Array; /** hours colder than the air */ cold: [number, number] }
export interface CityPicture { a: Year | null; /** the city that the second half of the section turns to */ b: Year | null; describe(which: 'a' | 'b', cell: number): string[] }
export interface ColourPicture { /** sRGB */ hex: string; /** the shade the paint can really reach, 0 to 1 */ scale: number; /** share of sunlight absorbed */ plain: number; smart: number; plainText: string; smartText: string; sun: boolean }
export const feeds = {
  /** the 3D page is running, so sections leave their pictures to it */ live: false,
  search: new Feed<SearchPicture>(), world: new Feed<WorldPicture>(), city: new Feed<CityPicture>(), colour: new Feed<ColourPicture>(), proof: new Feed<Sample[]>(),
  /** another city is being worked out, so the old landscape sinks */ cityBusy: false,
  /** the reader pressed Pause */ paused: false,
  /** set by the globe in the page's own scene */ globe: null as MapView | null,
};
