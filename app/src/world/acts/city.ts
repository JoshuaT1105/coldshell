/** One year in one city, for a dark roof and for this paint: 365 days along, 24 hours across. It starts as a flat printed picture,
 *  seen straight on, and then tilts back while every hour rises or sinks by as much as the roof is hotter or colder than the air.
 *  Until the solver has answered, the same picture shows the sunshine of that year, which the numbers then sweep over.
 *  Page time 7 to 8. Units: a tenth is one day; 7 up is 50 degrees. */
import { BufferAttribute, BufferGeometry, type Color, DataTexture, FloatType, LinearFilter, Mesh, NearestFilter, PerspectiveCamera, PlaneGeometry, RedFormat, RGBAFormat, Scene, UnsignedByteType, Vector3 } from 'three';
import { STOPS } from '../../sections/city-map.ts';
import { DAYS, MONTH_START } from '../../sections/city-model.ts';
import { feeds, type CityPicture, type Year } from '../feeds.ts';
import { clamp, dome, dress, env, glide, lin, lit, mix, seeded } from '../kit.ts';
import { shoot, type Act, type Stage } from '../stage.ts';
import { WHITE } from './world.ts';

const ROWS = 47, DX = .1, LONG = DX * (DAYS - 1), X0 = -LONG / 2, UP = .14, DROP = -2.1, FOV = 28, TAN = Math.tan(FOV * Math.PI / 360);
/** Kinds of roof in the mesh: 0 is this paint, 1 is the dark roof. The dark one lies behind, so that its peaks hide nothing. */
const MINE = 0, DARK = 1;
const at = (y: Float32Array, d: number, r: number) => { const q = r / (ROWS - 1) * 23, i = Math.min(22, Math.floor(q)), f = q - i, v = (k: number) => y[24 * d + clamp(k, 0, 23)]; return v(i) + .5 * f * (v(i + 1) - v(i - 1) + f * (2 * v(i - 1) - 5 * v(i) + 4 * v(i + 1) - v(i + 2) + f * (3 * (v(i) - v(i + 1)) + v(i + 2) - v(i - 1)))); };

export async function city(stage: Stage): Promise<Act> {
  const e = env(), u = e.uniforms, scene = new Scene(), camera = new PerspectiveCamera(FOV, 1, 1, 900);
  for (const k of ['uZenith', 'uMid', 'uHorizon', 'uGroundCol']) (u[k].value as Color).copy(WHITE);
  (u.uSun.value as Vector3).set(-.62, .52, .42).normalize(); (u.uSunCol.value as Color).setRGB(1.7, 1.6, 1.42); u.uAmb.value = .135; scene.add(dome(e, { uDisc: { value: 0 } }));
  // ---------- both roofs, for the city shown and the one it turns into, and the year's sunshine
  const px = new Float32Array(4 * DAYS * ROWS), to = new Float32Array(px.length), tex = new DataTexture(px, DAYS, ROWS, RGBAFormat, FloatType); tex.minFilter = tex.magFilter = NearestFilter; tex.needsUpdate = true;
  const rays = new Uint8Array(DAYS * 24), sunTex = new DataTexture(rays, DAYS, 24, RedFormat, UnsignedByteType); sunTex.minFilter = sunTex.magFilter = LinearFilter; sunTex.unpackAlignment = 1; sunTex.needsUpdate = true;
  const uMix = { value: 0 }, uGrow = { value: 0 }, uRise = { value: 0 }, uBase = { value: 0 }, uSwept = { value: 0 }, uYear = { value: tex }, uRays = { value: sunTex }, /** where each roof begins, and how deep they are */ uLay = { value: new Vector3(1, -10, 9) };
  const pos: number[] = [], idx: number[] = [], seed: number[] = [], w = DAYS + 2, rows = ROWS + 2; // one more ring all round, which drops to the foot of the block
  for (const kind of [MINE, DARK]) { const base = pos.length / 3; for (let r = 0; r < rows; r++) for (let d = 0; d < w; d++) { const edge = r === 0 || d === 0 || r === rows - 1 || d === w - 1; pos.push(clamp(d - 1, 0, DAYS - 1), +edge, clamp(r - 1, 0, ROWS - 1)); seed.push(kind, 0, 0, 0); } for (let r = 0; r + 1 < rows; r++) for (let d = 0; d + 1 < w; d++) { const a = base + r * w + d; idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); } }
  const geo = new BufferGeometry(); geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); geo.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length).fill(1), 3)); geo.setAttribute('aSeed', new BufferAttribute(new Float32Array(seed), 4)); geo.setIndex(idx);
  const f = (n: number) => n.toFixed(4), cl = (s: number[]) => { const c = lin(`rgb(${s[1]},${s[2]},${s[3]})`); return `vec3(${f(c.r)},${f(c.g)},${f(c.b)})`; };
  const land = lit(e, { double: true, vars: 'uniform highp sampler2D uYear; uniform float uMix, uGrow, uBase; uniform vec3 uLay; out float vT, vSkirt; out vec2 vDay;', uniforms: { uYear, uMix, uGrow, uRise, uBase, uSwept, uRays, uLay },
    decl: `in float vT, vSkirt; in vec2 vDay; uniform float uRise, uSwept, uBase; uniform sampler2D uRays; vec3 heat(float d){ vec3 c=${cl(STOPS[0])}; ${STOPS.slice(1).map((s, i) => `c=mix(c,${cl(s)},clamp((d-(${f(STOPS[i][0])}))/${f(s[0] - STOPS[i][0])},0.,1.));`).join(' ')} return c; }`,
    shape: /* glsl */`#define AT(D,R) hgt(texelFetch(uYear,ivec2(clamp(int(D),0,${DAYS - 1}),clamp(int(R),0,${ROWS - 1})),0))
      #define hgt(q) (aSeed.x<.5?mix((q).r,(q).b,uMix):mix((q).g,(q).a,uMix))
      float D=o.x, R=o.z, dz=uLay.z/${f(ROWS - 1)}; vDay=vec2(D/${f(DAYS - 1)},R/${f(ROWS - 1)}); vT=AT(D,R); float k=${UP}*uGrow; vSkirt=o.y; float y=vT*k; p=vec3((${f(X0)})+D*${DX},o.y>.5?uBase:y,(aSeed.x<.5?uLay.x:uLay.y)+R*dz);
      float a1=AT(D-1.,R), a2=AT(D+1.,R), b1=AT(D,R-1.), b2=AT(D,R+1.); n=normalize(vec3((a1-a2)*k/${f(2 * DX)}*.45,1.,(b1-b2)*k/(2.*dz))); if(o.y>.5) n=vec3(0.,1.,0.);`,
    // flat, the colours are printed exactly as in the key; as the hours rise they take the light
    surface: /* glsl */`vec3 tint=heat(vT); float w0=fwidth(vT)+1e-4; tint=mix(tint,vec3(1.),(1.-smoothstep(.0,1.6*w0,abs(vT)))*.7*uRise);
      float ray=texture(uRays,vec2(vDay.x,(vDay.y*23.+.5)/24.)).r; vec3 day=mix(${`vec3(${lin('#e4ebf6').toArray().map(f).join(',')})`},${`vec3(${lin('#ffb800').toArray().map(f).join(',')})`},pow(ray,.8))*1.14; float front=uSwept*1.12-.06, new_=1.-smoothstep(front-.03,front,vDay.x); tint=mix(day,tint,new_); tint=mix(tint,vec3(1.),.55*exp(-pow((vDay.x-front+.012)*70.,2.))*step(.001,uSwept)*step(uSwept,.999));
      vec3 fl=normalize(cross(dFdx(vP),dFdy(vP))); if(dot(fl,v)<0.) fl=-fl; float side=smoothstep(.001,.02,vSkirt); s.n=normalize(mix(s.n,fl,side)); float deep=clamp((vP.y-uBase)/2.2,0.,1.);
      vec3 body=mix(tint,vec3(.80,.86,.93),.35)*(.55+.45*deep); vec3 lit_=mix(tint,body,side); s.albedo=lit_*.80*uRise; s.gloss=.10*smoothstep(1.,-2.,vT)*(1.-side)*uRise; s.wrap=.3; s.emit=tint*mix(1.,.24*(1.-side),uRise);` });
  const terrain = new Mesh(geo); terrain.frustumCulled = false; scene.add(dress(terrain, land));
  const floor = lit(e, { cast: false, blend: true, uniforms: { uRise }, decl: 'uniform float uRise;', surface: 'float l=shadowAt(vP,vec3(0.,1.,0.)); s.albedo=vec3(0.); s.emit=vec3(.10,.17,.34); s.alpha=(1.-l)*.20*uRise;' }), ground = new Mesh(seeded(new PlaneGeometry(160, 160))); ground.rotation.x = -Math.PI / 2; ground.renderOrder = 1; scene.add(dress(ground, floor));

  // ---------- data
  let pic: CityPicture | null = null, easing = 0, sweep = 0, shownAt = -1e9, lastAt = 0, /** nothing stands here until the weather has arrived */ drawn = false; const none = new Float32Array(DAYS * 24), seen = () => performance.now() - shownAt < 700;
  const peak = (y: Year | null) => { let b = 0, v = -1e9; if (y) for (let i = 0; i < y.dark.length; i++) { const d = Math.floor(i / 24); if (d > 60 && d < 250 && y.dark[i] > v) { v = y.dark[i]; b = i; } } return { d: Math.floor(b / 24), h: b % 24, v }; };
  let tops = [peak(null), peak(null)];
  feeds.city.on(p => { pic = p; const src = [p.a?.mine, p.a?.dark, p.b?.mine ?? p.a?.mine, p.b?.dark ?? p.a?.dark].map(y => y ?? none); for (let r = 0; r < ROWS; r++) for (let d = 0; d < DAYS; d++) for (let k = 0; k < 4; k++) to[4 * (r * DAYS + d) + k] = at(src[k], d, r);
    if (!easing || sweep < .05 || stage.manual || !seen()) px.set(to); if (!feeds.cityBusy && !seen()) sweep = 1; easing = 1; tex.needsUpdate = true; tops = [peak(p.a), peak(p.b ?? p.a)]; e.sun.dirty = true; stage.wake(); });
  feeds.rays.on(r => { rays.set(r); drawn = true; sunTex.needsUpdate = true; stage.wake(); });

  const names = ['n1', 'n0', 'c1', 'c0', 'dark', 'mine', 'h12', 'h0', 'h24', 'g12', 'g0', 'g24', ...MONTH_START.slice(0, 12).map((_, i) => `m${i}`)], labels = names.map(name => ({ name, at: new Vector3(), on: false })), tag = Object.fromEntries(labels.map(l => [l.name, l]));
  const put = (n: string, x: number, y: number, z: number, on: boolean) => { tag[n].at.set(x, y, z); tag[n].on = on; }, A = new Vector3(), B = new Vector3(), P = new Vector3(), Q = new Vector3(); let was = -1, dip = 0;
  const height = (kind: number, x: number, z: number) => { const L = uLay.value, d = Math.round((x - X0) / DX), r = Math.round((z - (kind ? L.y : L.x)) / L.z * (ROWS - 1)); if (d < 0 || d >= DAYS || r < 0 || r >= ROWS) return null; const i = 4 * (r * DAYS + d) + kind; return { d, r, y: mix(px[i], px[i + 2], uMix.value) * UP * uGrow.value }; };
  return { scene, camera, env: e, labels, alive: () => true,
    update(m, L) {
      const t = m.T, tall = m.tall, clock = performance.now(), dt = clamp((clock - lastAt) / 1000, .001, .2), now = stage.manual || m.still; lastAt = clock; if (t >= 7) shownAt = clock; // real time, so that a slow machine sees the same sweep in fewer steps
      if (easing && easing < 9) { let big = 0; const k = 1 - Math.exp(-dt * 5); for (let i = 0; i < px.length; i++) { const d = to[i] - px[i]; if (d) { px[i] += d * k; if (Math.abs(d) > big) big = Math.abs(d); } } if (big > .02) { tex.needsUpdate = true; e.sun.dirty = true; stage.wake(); } else if (big) { px.set(to); tex.needsUpdate = true; } }
      // the sunshine stands until the numbers are there, and then they sweep over it from January to December
      const ready = !!pic?.a && !feeds.cityBusy, aim = +ready; if (now) sweep = aim; else if (sweep !== aim) { sweep = clamp(sweep + (ready ? dt / 1.3 : -dt * 5)); stage.wake(); } uSwept.value = sweep;
      const tilt = glide(7.17, 7.36, t), rise = glide(7.20, 7.37, t), asked = +(sweep < 1 && t < 7.46); dip = now ? asked : dip + (asked - dip) * (1 - Math.exp(-dt * 5)); if (Math.abs(asked - dip) > .002) stage.wake();
      const say = !ready || sweep < .5 ? 'sun' : tilt > .55 ? 'high' : 'flat'; if (say !== feeds.yearView.value && t >= 7) feeds.yearView.set(say);
      uGrow.value = rise * (1 - .94 * dip) * (tall ? 1.4 : 1); uRise.value = rise; uBase.value = mix(-.01, DROP, rise); ground.position.y = uBase.value; uMix.value = glide(7.49, 7.58, t);
      // flat: laid out like a printed chart, in pixels, whatever the window
      const room = stage.room(t), wide = m.w * (1 - Math.abs(m.side)), pad = clamp(.05 * m.w, 20, 72), hours = tall ? 66 : 78, unit = Math.min(1120, wide - 2 * pad - (tall ? hours : 2 * hours)) / LONG, free = (room[1] - room[0]) * m.h, head = 46, between = 44, foot = mix(42, 50, tilt), bar = clamp((free - head - between - foot) / 2, 40, tall ? 150 : 176);
      const dF = bar / unit, zF = -(bar + between / 2) / unit, d3 = tall ? 13 : 9, gap3 = 2.2, lay = uLay.value, tp = tops[uMix.value > .5 ? 1 : 0]; lay.z = mix(dF, d3, tilt); lay.y = mix(zF, -d3 - gap3 / 2, tilt); lay.x = mix(between / 2 / unit, gap3 / 2, tilt);
      const key = uGrow.value * 10 + uMix.value + tilt * 3; if (Math.abs(key - was) > 1e-5) { was = key; e.sun.dirty = true; }
      const squat = tall ? 0 : clamp((wide / free - 2.9) / 2.6), drift = clamp((t - 7.36) / .5), yaw = mix(0, tall ? mix(.90, .78, drift) : mix(.30, .20, drift) * (1 - .5 * squat), tilt) + (m.mx * .035 + Math.sin(m.clock * .1) * .012) * tilt, pitch = mix(Math.PI / 2 - .0015, tall ? .60 : .36 - .13 * squat, tilt) - m.my * .02 * tilt;
      // the camera stands where both roofs just fill the space under the words, with room for the hours on the left and the months below
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), left = pad + mix(hours, tall ? 14 : hours, tilt), side = tall ? pad : mix(left, pad, tilt), top = room[0] * m.h + mix(head, tall ? 10 : 24, tilt), base = room[1] * m.h - foot, W = Math.min(mix(1120, 1180, tilt), wide - left - side), H = Math.max(60, base - top), px1 = m.h / (2 * TAN);
      const crest = mix(tops[0].v, tops[1].v, uMix.value) * UP * uGrow.value, C = [[lay.x, uBase.value], [lay.x + lay.z, uBase.value], [lay.y, 0], [lay.y + lay.z, uBase.value], [lay.x, 0], [lay.x + lay.z, 0], [lay.y + lay.z / 2, Math.max(0, crest)]];
      let dist = px1 / unit, x0 = 0, x1 = 0, y0 = 0, y1 = 0; for (let i = 0; i < 5; i++) { x0 = y0 = 1e9; x1 = y1 = -1e9; for (const [z, y] of C) for (const x of [X0, X0 + LONG]) { const k = px1 / (dist - (x * sy * cp + y * sp + z * cy * cp)), X = (x * cy - z * sy) * k, Y = (-x * sy * sp + y * cp - z * cy * sp) * k; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); } if (i < 4) dist *= Math.max((x1 - x0) / W, (y1 - y0) / H); }
      const here = px1 / dist; B.set(0, 0, 0); A.set(sy * cp, sp, cy * cp).multiplyScalar(dist); camera.near = Math.max(1, dist * .1); shoot(camera, m, A, B, FOV, ((left - side) / 2 - (x0 + x1) / 2) / (m.w / 2) / (1 - Math.abs(m.side)), (m.h / 2 - (top + base) / 2 - (y0 + y1) / 2) / (m.h / 2)); e.sun.aimIfNeeded([0, 1, 0, tall ? 25 : 21.5], u.uSun.value);

      // ---------- names: everything the reader needs to read the picture, held on to its edges
      const flat = tilt < .06, up = rise > .7 && dip < .3 && ready, k = 1 / here, low = uBase.value, right = X0 + LONG;
      for (const kind of [MINE, DARK]) { const z = kind ? lay.y : lay.x; put(`n${kind}`, X0 - (tall ? hours * k : 0), 0, z - 19 * k, flat); put(`c${kind}`, right, 0, z - 19 * k, flat && ready && sweep > .9); }
      for (const [p, z0, on] of [['h', lay.x, true], ['g', lay.y, flat]] as const) { put(`${p}0`, X0 - 10 * k, 0, z0 + mix(9 * k, 0, tilt), on); put(`${p}12`, X0 - 10 * k, 0, z0 + lay.z / 2, on); put(`${p}24`, X0 - 10 * k, 0, z0 + lay.z - mix(9 * k, 0, tilt), on && !(tall && tilt > .1)); }
      const every = tall ? 3 : Math.ceil(34 / (LONG / 12 * here * cy)); for (let i = 0; i < 12; i++) put(`m${i}`, X0 + (MONTH_START[i] + MONTH_START[i + 1]) / 2 * DX, low, lay.x + lay.z + mix(20 * k, 22 * k / Math.sin(Math.max(.3, pitch)), tilt), i % every === 0);
      put('dark', X0 + (tp.d + 20) * DX, tp.v * UP * rise * .5, lay.y + (tp.h / 23) * lay.z + 1, up); put('mine', X0 + 214 * DX, 0, lay.x + lay.z * .5, up);
      terrain.visible = ground.visible = drawn || !!pic?.a; if (!terrain.visible) for (const l of labels) l.on = false;
      L.glow = 0; L.vignette = 0; L.veil.copy(WHITE); L.veilBy = .3 * (1 - glide(7.0, 7.07, t));
    },
    hover(x, y) {
      if (!pic || sweep < 1) return null; const m = stage.moment; P.set(x / m.w * 2 - 1, 1 - y / m.h * 2, .5).unproject(camera).sub(camera.position).normalize(); Q.copy(camera.position); const s0 = (8 - Q.y) / P.y; if (s0 > 0) Q.addScaledVector(P, s0);
      for (let i = 0; i < 520 && Q.y > DROP; i++, Q.addScaledVector(P, .1)) for (const kind of [MINE, DARK]) { const q = height(kind, Q.x, Q.z); if (q && Q.y <= q.y) { const h = Math.min(23, Math.round(q.r / (ROWS - 1) * 23)), text = pic.describe(uMix.value > .5 ? 'b' : 'a', 24 * q.d + h); return { text, x, y: y - 14 }; } }
      return null; } };
}
