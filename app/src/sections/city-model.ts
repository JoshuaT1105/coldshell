/** One city, one year: decoding, local time, and a deliberately simple roof model. No DOM, so Node can test it. */
import type { Surface } from '../core/types.ts';

export const HOURS = 8760, DAYS = 365, AREA = 100;
export interface Series { /** degC */ air: Float64Array; /** W/m2 */ sun: Float64Array; lw: Float64Array; /** m/s at 10 m */ wind: Float64Array; /** mm */ water: Float64Array }
/** Layout of data/climate/cities/<id>.bin, described in cities.json: planar, little-endian, index = UTC hour of 2025. */
export function decodeCity(buf: ArrayBuffer): Series {
  if (buf.byteLength !== HOURS * 10) throw new Error('Unexpected size of a city file');
  const v = new DataView(buf);
  const i16 = (at: number, k: number) => Float64Array.from({ length: HOURS }, (_, h) => v.getInt16(at + 2 * h, true) * k);
  const u8 = (at: number, k: number) => Float64Array.from({ length: HOURS }, (_, h) => v.getUint8(at + h) * k);
  return { air: i16(0, .01), sun: i16(17520, .1), lw: i16(35040, .1), wind: u8(61320, .1), water: u8(70080, .4) };
}

/** Local standard time all year. Summer time would tear a gap into the map each spring; the smaller of the two offsets is the standard one on both hemispheres. */
export const stdOffset = (jan: number, jul: number) => Math.min(jan, jul);
/** Map cell (24 x day + hour) of a UTC hour. The year is closed into a loop: the few local hours of 31 December 2024 fill the same clock hours of 31 December 2025. */
export const cellOf = (h: number, offset: number) => ((h + Math.floor(offset)) % HOURS + HOURS) % HOURS;
export const hourOfCell = (cell: number, offset: number) => cellOf(cell, -Math.floor(offset));
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** First day of each month, plus 365 */
export const MONTH_START = MONTH_DAYS.reduce((a, n) => [...a, a[a.length - 1] + n], [0]);
export const monthOf = (day: number) => MONTH_START.findIndex((s, i) => day >= s && day < MONTH_START[i + 1]);

/** Sunrise and sunset in local standard hours (Cooper 1969 declination, Spencer 1971 equation of time), good to a few minutes. */
export function sunTimes(lat: number, lon: number, offset: number, day: number): [number, number] {
  const r = Math.PI / 180, b = 2 * Math.PI * day / 365;
  const dec = 23.45 * r * Math.sin(2 * Math.PI * (285 + day) / 365);
  const eot = 229.18 * (.000075 + .001868 * Math.cos(b) - .032077 * Math.sin(b) - .014615 * Math.cos(2 * b) - .040849 * Math.sin(2 * b)) / 60;
  const x = Math.min(1, Math.max(-1, (Math.sin(-.833 * r) - Math.sin(lat * r) * Math.sin(dec)) / (Math.cos(lat * r) * Math.cos(dec))));
  const half = Math.acos(x) / r / 15, noon = 12 - eot - lon / 15 + offset;
  return [noon - half, noon + half];
}

/** California Title 24 estimate for field-applied coatings after about three years outdoors. */
export const agedReflectance = (r: number) => .2 + .65 * (r - .2);

/** A roof surface. `sunScale` multiplies the sunlight: soiling changes how much sun is absorbed but not how the paint radiates heat,
 *  so scaling the sun by (aged absorptance / fresh absorptance) gives exactly the aged roof while keeping its infrared spectrum. */
export interface Skin { key: string; surface: Surface; sunScale: number; step: number }
export const agedScale = (solarAbs: number) => (1 - agedReflectance(1 - solarAbs)) / solarAbs;
/** The skin of any painted roof. Every paint goes through here, so two paints in one comparison always share a solver step: a coarse solve makes white paint look 0.4 points too bright. */
export const skinOf = (id: string, surface: Surface, solarAbs: number, aged: boolean, step: number): Skin => ({ key: `${id}/${step}/${aged ? 'aged' : 'new'}`, surface, sunScale: aged ? agedScale(solarAbs) : 1, step });

/** Layers between paint and room as thermal resistance, m2K/W, before adding the still air under the ceiling. */
export const BUILDS = [
  { id: 'metal', name: 'Bare metal sheet', r: 0, why: 'Steel resists almost nothing' },
  { id: 'slab', name: 'Bare concrete slab, 15 cm', r: .15 / 1.7, why: '0.15 m of concrete at 1.7 W/mK' },
  { id: 'thin', name: 'Slab with 5 cm of insulation', r: .15 / 1.7 + .05 / .04, why: 'the slab plus 0.05 m at 0.04 W/mK' },
  { id: 'thick', name: 'Slab with 25 cm of insulation', r: .15 / 1.7 + .25 / .04, why: 'the slab plus 0.25 m at 0.04 W/mK' },
] as const;
export type BuildId = (typeof BUILDS)[number]['id'];
export const build = (id: BuildId) => BUILDS.find(b => b.id === id)!;
/** Still-air resistance at the ceiling (ISO 6946): warm air pools under a hot roof, so heat moves down less easily than up. */
export const FILM_DOWN = .17, FILM_UP = .10;
export const uDown = (id: BuildId) => 1 / (FILM_DOWN + build(id).r), uUp = (id: BuildId) => 1 / (FILM_UP + build(id).r);

/** Everything assumed about the building. Shown to the reader in the note under the charts. */
export const RULES = { coolDay: 24, heatDay: 15, coolRoom: 24, heatRoom: 20, /** W per m2 of floor from people and appliances */ gains: 5, /** W/K per m2 of floor lost through walls, windows and air leaks */ leak: 2.5, copCool: 3, copHeat: 3, gasEff: .9, /** kg CO2 per kWh of gas, IPCC 56.1 kg/GJ */ gasCo2: .0561 * 3.6 };

export interface Plan { /** per local day: 1 cooling, -1 heating, 0 windows open */ kind: Int8Array; /** mean air of each local day, degC */ mean: Float64Array; /** UTC hour indices */ cool: Int32Array; heat: Int32Array; hot: Int32Array; hotMonth: number }
/** Splits the year by the mean air temperature of each local day, and finds the hottest month. */
export function plan(s: Series, offset: number): Plan {
  const mean = new Float64Array(DAYS), kind = new Int8Array(DAYS);
  for (let h = 0; h < HOURS; h++) mean[Math.floor(cellOf(h, offset) / 24)] += s.air[h] / 24;
  mean.forEach((t, d) => { kind[d] = t >= RULES.coolDay ? 1 : t <= RULES.heatDay ? -1 : 0; });
  const months = MONTH_DAYS.map((n, m) => mean.slice(MONTH_START[m], MONTH_START[m + 1]).reduce((a, b) => a + b, 0) / n), hotMonth = months.indexOf(Math.max(...months));
  const pick = (ok: (d: number) => boolean) => Int32Array.from({ length: HOURS }, (_, c) => c).filter(c => ok(Math.floor(c / 24))).map(c => hourOfCell(c, offset));
  return { kind, mean, cool: pick(d => kind[d] === 1), heat: pick(d => kind[d] === -1), hot: pick(d => monthOf(d) === hotMonth), hotMonth };
}
/** Solver rows for the chosen hours. `extraWind`: see roomAtAir. */
export function rows(s: Series, hours: Int32Array | null, sunScale: number, extraWind = 0): Float64Array {
  const n = hours ? hours.length : HOURS, o = new Float64Array(5 * n);
  for (let i = 0; i < n; i++) { const h = hours ? hours[i] : i; o[5 * i] = s.air[h] + 273.15; o[5 * i + 1] = s.sun[h] * sunScale; o[5 * i + 2] = s.water[h]; o[5 * i + 3] = s.wind[h] + extraWind; o[5 * i + 4] = s.lw[h]; }
  return o;
}
/** A room that follows the outside air pulls on the roof exactly like more wind does: both add (W/m2K) x (air - roof).
 *  The core uses h = 2.8 + 3 x wind x 0.2^0.2, so this much extra wind stands in for a roof of transmittance u. */
export const roomAtAir = (u: number) => u / (3 * .2 ** .2);

/** Under full cloud at night a roof sits at air temperature to the last digit, so only a visible difference counts as colder. Same limit as the page headline. */
export const isColder = (d: number) => d < -.05;

export type Run = (surface: Surface, rows: Float64Array, u: number, roomC: number, step: number) => Promise<Float64Array> | Float64Array;
/** Surface minus air, by UTC hour, for an insulated roof: the number the rest of the lab shows. */
export async function skinYear(run: Run, s: Series, k: Skin): Promise<Float32Array> {
  const o = await run(k.surface, rows(s, null, k.sunScale), 0, 20, k.step);
  return Float32Array.from({ length: HOURS }, (_, h) => o[2 * h] - 273.15 - s.air[h]);
}
/** Heat into the room through each m2 of roof, summed per local day, Wh/m2. Days without heating or cooling stay 0. */
export async function roofDays(run: Run, s: Series, p: Plan, k: Skin, b: BuildId, offset: number): Promise<Float64Array> {
  const out = new Float64Array(DAYS);
  const part = async (hours: Int32Array, u: number, room: number) => {
    if (!hours.length) return;
    const o = await run(k.surface, rows(s, hours, k.sunScale), u, room, k.step);
    hours.forEach((h, i) => { out[Math.floor(cellOf(h, offset) / 24)] += u * (o[2 * i] - 273.15 - room); });
  };
  await Promise.all([part(p.cool, uDown(b), RULES.coolRoom), part(p.heat, uUp(b), RULES.heatRoom)]);
  return out;
}
/** Low case: the paint runs `gap` degC warmer than the model at 1000 W/m2 of sun, and in proportion below that. */
export const lowYear = (d: Float32Array, s: Series, gap: number) => d.map((v, h) => v + gap * s.sun[h] / 1000);
/** The same for the heat through the roof. Slightly harsh, because the room would hold a warmer roof back a little. */
export function lowDays(q: Float64Array, s: Series, p: Plan, b: BuildId, offset: number, gap: number) {
  const o = q.slice();
  for (const [hours, u] of [[p.cool, uDown(b)], [p.heat, uUp(b)]] as const) for (const h of hours) o[Math.floor(cellOf(h, offset) / 24)] += u * gap * s.sun[h] / 1000;
  return o;
}
export interface Season { /** kWh of electricity per month for AREA m2 */ saved: Float64Array; extra: Float64Array; savedYear: number; extraYear: number; net: number; coolDays: number; heatDays: number }
/** What the air conditioner or heater must move on one day, Wh per m2 of floor, when the roof lets in q. Never below zero: a roof cannot save cooling or heating that was not needed. */
export function need(kind: number, mean: number, q: number): number {
  const { gains, leak, coolRoom, heatRoom } = RULES;
  return kind === 1 ? Math.max(0, 24 * (leak * (mean - coolRoom) + gains) + q) : kind === -1 ? Math.max(0, 24 * (leak * (heatRoom - mean) - gains) - q) : 0;
}
/** Paint against reference on a one-storey home, so roof area equals floor area. */
export function season(p: Plan, paint: Float64Array, ref: Float64Array): Season {
  const saved = new Float64Array(12), extra = new Float64Array(12);
  for (let d = 0; d < DAYS; d++) {
    const m = monthOf(d), k = p.kind[d], diff = (need(k, p.mean[d], ref[d]) - need(k, p.mean[d], paint[d])) * AREA / 1000;
    if (k === 1) saved[m] += diff / RULES.copCool;
    if (k === -1) extra[m] -= diff / RULES.copHeat;
  }
  const sum = (a: Float64Array) => a.reduce((x, y) => x + y, 0), a = sum(saved), b = sum(extra);
  return { saved, extra, savedYear: a, extraYear: b, net: a - b, coolDays: p.kind.filter(x => x === 1).length, heatDays: p.kind.filter(x => x === -1).length };
}
/** kg CO2e a year: net with a heat pump, and with a gas boiler doing the heating. */
export const carbon = (q: Season, gPerKwh: number) => ({ pump: q.net * gPerKwh / 1000, gas: q.savedYear * gPerKwh / 1000 - q.extraYear * RULES.copHeat / RULES.gasEff * RULES.gasCo2 });

export interface Under { /** mean day of the hottest month, 24 local hours, degC */ day: Float64Array; air: Float64Array; mean: number; peak: number }
/** Underside of the roof in a home without air conditioning, hottest month, room kept at outside air temperature by open windows. */
export async function underside(run: Run, s: Series, p: Plan, k: Skin, b: BuildId, offset: number): Promise<Under> {
  const u = uDown(b), o = await run(k.surface, rows(s, p.hot, k.sunScale, roomAtAir(u)), 0, 20, k.step);
  const day = new Float64Array(24), air = new Float64Array(24), n = p.hot.length / 24; let peak = -99, mean = 0;
  p.hot.forEach((h, i) => {
    const t = s.air[h] + u * FILM_DOWN * (o[2 * i] - 273.15 - s.air[h]), c = cellOf(h, offset) % 24;
    day[c] += t / n; air[c] += s.air[h] / n; mean += t / p.hot.length; peak = Math.max(peak, t);
  });
  return { day, air, mean, peak };
}

/** Carbon of choosing this paint: `making` = kg to make it, less what the alternative takes (0 for a roof left dark), `yearly` = kg avoided a year. Months until the balance changes sign, or null if it never does. */
export function balance(making: number, yearly: number): { ahead: boolean; months: number | null } {
  const ahead = making <= 0, months = making / yearly * 12;
  return { ahead, months: ahead === yearly < 0 && making !== 0 && Number.isFinite(months) ? months : null };
}

/* Ten years of upkeep. Published data give two states, fresh and "after about three years", so reflectance is drawn as a straight line between them and flat after that. */
export const YEARS = 10, AGE_YEARS = 3;
/** Share of the lost reflectance that one wash brought back in Chengdu after six months: 0.832 fresh, 0.725 dirty, 0.769 washed (Nat. Commun. 13:4805). */
export const WASH = (.769 - .725) / (.832 - .725);
export interface Care { mode: 'none' | 'wash' | 'coat'; /** years between */ every: number }
export interface Decade { /** [year, reflectance] corners */ pts: [number, number][]; /** mean reflectance */ mean: number; /** coats added after the first job */ coats: number }
/** `coat(r)` = reflectance of one new coat over a surface that reflects r. */
export function decade(fresh: number, care: Care, coat: (under: number) => number): Decade {
  let r = fresh, top = fresh, sum = 0, coats = 0; const pts: [number, number][] = [[0, r]], n = 12 * YEARS;
  for (let m = 1; m <= n; m++) {
    const end = agedReflectance(top), step = (top - end) / (12 * AGE_YEARS), next = step >= 0 ? Math.max(end, r - step) : Math.min(end, r - step);
    sum += (r + next) / 2; r = next; pts.push([m / 12, r]);
    if (care.mode === 'none' || m === n || m % (12 * care.every)) continue;
    if (care.mode === 'wash') r += WASH * (top - r); else { r = top = coat(r); coats++; }
    pts.push([m / 12, r]);
  }
  return { pts, mean: sum / n, coats };
}
/** Roofs that one new coat may land on. Reflectance in between is read off a straight line. */
export const UNDER = [0, .3, .5, .6, .7, .8, .9, 1];
export const between = (xs: readonly number[], ys: readonly number[]) => (x: number) => { let i = 0; while (i < xs.length - 2 && x > xs[i + 1]) i++; return ys[i] + (ys[i + 1] - ys[i]) * (x - xs[i]) / (xs[i + 1] - xs[i]); };
/** kWh a year at mean reflectance r. The year is solved fresh and aged; in between it is a straight line, which the tests hold to 1%. */
export const kwhAt = (r: number, fresh: number, atFresh: number, atAged: number) => { const old = agedReflectance(fresh), d = fresh - old; return Math.abs(d) < 1e-9 ? atFresh : atAged + (atFresh - atAged) * (r - old) / d; };
