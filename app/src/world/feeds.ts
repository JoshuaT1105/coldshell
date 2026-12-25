/** What the sections work out and the scenes draw. A section sets its feed; the scene listens. Neither knows the other. */
import type { Frame, MapView } from '../sections/world-map.ts';

export class Feed<T> {
  value: T | null = null; private subs = new Set<(v: T) => void>();
  set(v: T) { this.value = v; this.touch(); }
  /** The value changed inside. */
  touch() { if (this.value) for (const f of this.subs) f(this.value); }
  /** Also called at once with what is already there. */
  on(f: (v: T) => void) { this.subs.add(f); if (this.value) f(this.value); }
}
export interface WorldPicture { frame: Frame; coast: { w: number; h: number; d: Uint8Array }; valid: Uint8Array }
/** Surface minus air for every hour of the year, by map cell (24 x day + hour). */
export interface Year { name: string; lat: number; lon: number; mine: Float32Array; dark: Float32Array; /** hours colder than the air */ cold: [number, number] }
export interface CityPicture { a: Year | null; /** the city that the second half of the section turns to */ b: Year | null; describe(which: 'a' | 'b', cell: number): string[] }
export const feeds = {
  /** the 3D page is running, so World and City leave their pictures to it */ live: false,
  world: new Feed<WorldPicture>(), city: new Feed<CityPicture>(),
  /** another city is being worked out, so the old landscape sinks */ cityBusy: false,
  /** sunlight on the ground for every hour of that city's year, by map cell, 255 = 1000 W/m2: there long before the answer is */ rays: new Feed<Uint8Array>(),
  /** what the year's picture shows at the moment, for the line under it */ yearView: new Feed<'sun' | 'flat' | 'high'>(),
  /** the reader pressed Pause */ paused: false,
  /** set by the globe in the page's own scene */ globe: null as MapView | null,
};
