/** What the globe and its flat stand-in have in common: colours, frame description, and a flat canvas map. */
import { NLAT, NLON, vec } from './world-data.ts';

/** Colours reach full strength at this many degrees C from the air temperature. */
export const RANGE = 5;
/** Colder than air: white to deep blue. Hotter: white to rose. Evenly spaced from 0 to RANGE. */
export const COLD = ['#ffffff', '#c3e0ff', '#7fbbff', '#3d8fff', '#0f5cf0'], HOT = ['#ffffff', '#ffc9d8', '#fb87a8', '#e43c71', '#b30f49'];
export const GROUND = '#07163d', OCEAN = '#0b1f50', NODATA = '#7f8aa8';
export const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
const STOPS = { c: COLD.map(rgb), h: HOT.map(rgb) };
export function colour(d: number): [number, number, number] {
  const s = d < 0 ? STOPS.c : STOPS.h, x = Math.min(0.99999, Math.abs(d) / RANGE) * 4, i = Math.floor(x), f = x - i;
  return [0, 1, 2].map(j => s[i][j] + (s[i + 1][j] - s[i][j]) * f) as [number, number, number];
}

export interface Frame {
  /** surface minus air, degC, on the 72 x 144 grid */ field: Float32Array;
  /** centre of the view */ lat: number; lon: number;
  /** sun overhead here */ sun: { lat: number; lon: number };
  /** 0 = no day and night, 1 = night side dimmed */ night: number;
  /** 0 = land is plain grey while the solver works, 1 = colours cover the whole view */ shown: number;
}
export interface MapView {
  draw(f: Frame): void;
  resize(w: number, h: number, dpr: number): void;
  /** CSS pixels -> place, or null off the map */ pick(x: number, y: number, f: Frame): { lat: number; lon: number } | null;
  /** place -> CSS pixels; `front` is false behind the globe */ project(lat: number, lon: number, f: Frame): { x: number; y: number; front: boolean };
  /** degrees of rotation per CSS pixel dragged; 0 = the map does not turn */ turn: number;
}
/** Lets the page breathe between two heavy steps. */
export const pause = () => new Promise<void>(ok => setTimeout(ok));
/** coast.png as bytes: 128 at the shore, higher on land, 5 levels per texel. */
export async function loadCoast(): Promise<{ w: number; h: number; d: Uint8Array }> {
  const r = await fetch(new URL('data/climate/coast.png', document.baseURI)); if (!r.ok) throw new Error('coastline missing');
  const im = await createImageBitmap(await r.blob()), cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height;
  const g = cv.getContext('2d', { willReadFrequently: true })!; g.drawImage(im, 0, 0);
  const px = g.getImageData(0, 0, im.width, im.height).data, d = new Uint8Array(im.width * im.height);
  await pause();
  for (let i = 0; i < d.length; i++) d[i] = px[4 * i];
  return { w: im.width, h: im.height, d };
}

/** Flat map for browsers without WebGL 2. `valid` marks the grid squares that have data. */
export function flatMap(canvas: HTMLCanvasElement, coast: { w: number; h: number; d: Uint8Array }, valid: Uint8Array): MapView {
  const g = canvas.getContext('2d')!, O = rgb(OCEAN), N = rgb(NODATA), STRIPE = [107, 5, 43], YOLK = [255, 184, 0];
  let W = 1, H = 1, box = { x: 0, y: 0, w: 1, h: 1 }, img: ImageData | null = null, land = new Float32Array(0);
  return {
    turn: 0,
    resize(w, h, dpr) {
      W = w; H = h; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const mw = Math.min(w, h * 2); box = { x: (w - mw) / 2, y: (h - mw / 2) / 2, w: mw, h: mw / 2 };
      const iw = Math.round(Math.min(900, mw * dpr)), ih = Math.round(iw / 2); img = new ImageData(iw, ih); land = new Float32Array(iw * ih);
      for (let y = 0; y < ih; y++) for (let x = 0; x < iw; x++) { const c = coast.d[Math.floor((y + .5) / ih * coast.h) * coast.w + Math.floor((x + .5) / iw * coast.w)]; land[y * iw + x] = Math.min(1, Math.max(0, (c - 128) / 5 * iw / coast.w + .5)); }
    },
    draw(f) {
      if (!img) return;
      const { width: iw, height: ih, data } = img, s = vec(f.sun.lat, f.sun.lon);
      for (let y = 0; y < ih; y++) {
        const lat = 90 - 180 * (y + .5) / ih, gy = Math.min(NLAT - 1.001, Math.max(0, (lat + 88.75) / 2.5)), y0 = Math.floor(gy), fy = gy - y0;
        const cl = Math.cos(lat * Math.PI / 180), sl = Math.sin(lat * Math.PI / 180);
        for (let x = 0; x < iw; x++) {
          const p = y * iw + x, a = land[p]; let c: number[] = O;
          if (a > 0) {
            const gx = (x + .5) / iw * NLON - .5 + NLON, x0 = Math.floor(gx), fx = gx - x0, i = x0 % NLON, j = (x0 + 1) % NLON;
            const v = (f.field[y0 * NLON + i] * (1 - fx) + f.field[y0 * NLON + j] * fx) * (1 - fy) + (f.field[(y0 + 1) * NLON + i] * (1 - fx) + f.field[(y0 + 1) * NLON + j] * fx) * fy;
            const none = !f.shown || lat < -60 || !valid[Math.round(gy) * NLON + Math.round(gx) % NLON]; let q: number[] = none ? N : colour(v);
            if (!none && v > 0 && (x + y) % 7 < 2) q = q.map((k, n) => k * .6 + STRIPE[n] * .4);
            c = a >= 1 ? q : [0, 1, 2].map(k => O[k] + (q[k] - O[k]) * a);
          }
          let k = 1;
          if (f.night) { const lon = (360 * (x + .5) / iw - 180) * Math.PI / 180, z = cl * Math.sin(lon) * s[0] + sl * s[1] + cl * Math.cos(lon) * s[2]; k = 1 - .45 * f.night * Math.min(1, Math.max(0, .5 - z * 8)); if (f.night > .5 && Math.abs(z + .0145) < 2.6 / ih) { c = YOLK; k = 1; } }
          data[4 * p] = c[0] * k; data[4 * p + 1] = c[1] * k; data[4 * p + 2] = c[2] * k; data[4 * p + 3] = 255;
        }
      }
      const tmp = document.createElement('canvas'); tmp.width = iw; tmp.height = ih; tmp.getContext('2d')!.putImageData(img, 0, 0);
      g.fillStyle = GROUND; g.fillRect(0, 0, W, H); g.drawImage(tmp, box.x, box.y, box.w, box.h);
    },
    pick(x, y) { const u = (x - box.x) / box.w, v = (y - box.y) / box.h; return u < 0 || u > 1 || v < 0 || v > 1 ? null : { lat: 90 - 180 * v, lon: 360 * u - 180 }; },
    project(lat, lon) { return { x: box.x + box.w * (lon + 180) / 360, y: box.y + box.h * (90 - lat) / 180, front: true }; },
  };
}
