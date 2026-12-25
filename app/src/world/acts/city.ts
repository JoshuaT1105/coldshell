/** One year in one city as a landscape: 365 days along, 24 hours across, height and colour are how much hotter or colder than the air
 *  each roof is. The dark roof is a mountain range. Ours lies as a basin under a sheet of glass that marks the air's own temperature.
 *  Page time 7 to 8. Units: a tenth is one day; 7 up is 50 degrees. */
import { BufferAttribute, BufferGeometry, Color, DataTexture, FloatType, Mesh, NearestFilter, PerspectiveCamera, PlaneGeometry, RGBAFormat, Scene, Vector3, type Vector4 } from 'three';
import { STOPS } from '../../sections/city-map.ts';
import { DAYS, MONTH_START } from '../../sections/city-model.ts';
import { feeds, type CityPicture, type Year } from '../feeds.ts';
import { clamp, dome, dress, env, glide, lin, lit, mix, PAPER, seeded } from '../kit.ts';
import { Ribbons, type Line } from '../ribbon.ts';
import { shoot, type Act, type Stage } from '../stage.ts';
import { HAZE } from './world.ts';

const ROWS = 47, DX = .1, DZ = 9 / (ROWS - 1), UP = .14, BASE = -2.1, X0 = -DX * (DAYS - 1) / 2, FRONT = [1.0, -10.4];
const at = (y: Float32Array, d: number, r: number) => { const q = r / (ROWS - 1) * 23, i = Math.min(22, Math.floor(q)), f = q - i, v = (k: number) => y[24 * d + clamp(k, 0, 23)]; return v(i) + .5 * f * (v(i + 1) - v(i - 1) + f * (2 * v(i - 1) - 5 * v(i) + 4 * v(i + 1) - v(i + 2) + f * (3 * (v(i) - v(i + 1)) + v(i + 2) - v(i - 1)))); };

export async function city(stage: Stage): Promise<Act> {
  const e = env(), u = e.uniforms, scene = new Scene(), camera = new PerspectiveCamera(28, 1, .5, 200);
  for (const [k, v] of [['uZenith', '#6fa6e6'], ['uMid', '#a9cbee'], ['uHorizon', '#dbe8f4'], ['uGroundCol', '#cfe0f2']]) (u[k].value as Color).set(v);
  (u.uSun.value as Vector3).set(-.62, .52, .42).normalize(); (u.uSunCol.value as Color).setRGB(2.0, 1.85, 1.6); u.uAmb.value = .62; u.uFog.value = .0012; (u.uFlat.value as Vector4).set(HAZE.r, HAZE.g, HAZE.b, .85); scene.add(dome(e, { uDisc: { value: 0 } }));
  // ---------- both roofs, for the city shown and the one it turns into
  const px = new Float32Array(4 * DAYS * ROWS), to = new Float32Array(px.length), tex = new DataTexture(px, DAYS, ROWS, RGBAFormat, FloatType); tex.minFilter = tex.magFilter = NearestFilter; tex.needsUpdate = true;
  const uMix = { value: 0 }, uGrow = { value: 0 }, uFade = { value: 0 }, uYear = { value: tex };
  const pos: number[] = [], idx: number[] = [], seed: number[] = [], w = DAYS + 2, rows = ROWS + 2; // one more ring all round, which drops to the foot of the block
  for (const kind of [0, 1]) { const base = pos.length / 3; for (let r = 0; r < rows; r++) for (let d = 0; d < w; d++) { const edge = r === 0 || d === 0 || r === rows - 1 || d === w - 1; pos.push(clamp(d - 1, 0, DAYS - 1), +edge, clamp(r - 1, 0, ROWS - 1)); seed.push(kind, 0, 0, 0); } for (let r = 0; r + 1 < rows; r++) for (let d = 0; d + 1 < w; d++) { const a = base + r * w + d; idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); } }
  const geo = new BufferGeometry(); geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); geo.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length).fill(1), 3)); geo.setAttribute('aSeed', new BufferAttribute(new Float32Array(seed), 4)); geo.setIndex(idx);
  const f = (n: number) => n.toFixed(4), cl = (s: number[]) => { const c = lin(`rgb(${s[1]},${s[2]},${s[3]})`); return `vec3(${f(c.r)},${f(c.g)},${f(c.b)})`; };
  const land = lit(e, { double: true, vars: 'uniform highp sampler2D uYear; uniform float uMix, uGrow; out float vT, vSkirt;', decl: `in float vT, vSkirt; uniform float uFade; vec3 heat(float d){ vec3 c=${cl(STOPS[0])}; ${STOPS.slice(1).map((s, i) => `c=mix(c,${cl(s)},clamp((d-(${f(STOPS[i][0])}))/${f(s[0] - STOPS[i][0])},0.,1.));`).join(' ')} return c; }`, uniforms: { uYear, uMix, uGrow, uFade },
    shape: /* glsl */`#define AT(D,R) hgt(texelFetch(uYear,ivec2(clamp(int(D),0,${DAYS - 1}),clamp(int(R),0,${ROWS - 1})),0))
      #define hgt(q) (aSeed.x<.5?mix((q).r,(q).b,uMix):mix((q).g,(q).a,uMix))
      float D=o.x, R=o.z; vT=AT(D,R); float k=${UP}*uGrow; vSkirt=o.y; float y=vT*k; p=vec3((${f(X0)})+D*${DX},o.y>.5?${BASE.toFixed(2)}:y,(aSeed.x<.5?${f(FRONT[0])}:${f(FRONT[1])})+R*${f(DZ)});
      float a1=AT(D-1.,R), a2=AT(D+1.,R), b1=AT(D,R-1.), b2=AT(D,R+1.); n=normalize(vec3((a1-a2)*k/${f(2 * DX)}*.45,1.,(b1-b2)*k/${f(2 * DZ)})); if(o.y>.5) n=vec3(0.,1.,0.);`,
    surface: /* glsl */`vec3 tint=heat(vT); vec3 fl=normalize(cross(dFdx(vP),dFdy(vP))); if(dot(fl,v)<0.) fl=-fl; float side=smoothstep(.001,.02,vSkirt); s.n=normalize(mix(s.n,fl,side)); float deep=clamp((vP.y-(${BASE.toFixed(2)}))/2.2,0.,1.);
      s.albedo=mix(tint*.96,mix(tint,vec3(.80,.86,.93),.35)*(.55+.45*deep),side); s.gloss=.35*smoothstep(1.,-2.,vT)*(1.-side); s.wrap=.25; s.emit=tint*.10;
      float w0=fwidth(vT)+1e-4; s.albedo=mix(s.albedo,vec3(1.),(1.-smoothstep(.0,1.6*w0,abs(vT)))*.75*(1.-side)*step(.02,abs(uFade-2.)));` });
  const terrain = new Mesh(geo); terrain.frustumCulled = false; scene.add(dress(terrain, land));
  const floor = lit(e, { cast: false, blend: true, uniforms: { uFade }, decl: 'uniform float uFade;', surface: 'float l=shadowAt(vP,vec3(0.,1.,0.)); s.albedo=vec3(0.); s.emit=vec3(.16,.24,.40); s.alpha=(1.-l)*.30*(1.-uFade);' }), ground = new Mesh(seeded(new PlaneGeometry(140, 140))); ground.rotation.x = -Math.PI / 2; ground.position.y = BASE; ground.renderOrder = 1; scene.add(dress(ground, floor));
  // the glass at the air's temperature
  const glass = lit(e, { cast: false, blend: true, double: true, uniforms: { uFade }, decl: 'uniform float uFade;', surface: 's.albedo=vec3(.9,.95,1.); s.emit=vec3(.25,.32,.42); s.gloss=1.; float g=pow(1.-abs(dot(s.n,v)),3.); s.alpha=(.10+.42*g)*uFade;' }), GX = 18.9, pane = new Mesh(seeded(new PlaneGeometry(2 * GX, 9.9))); pane.rotation.x = -Math.PI / 2; pane.position.set(0, .0, FRONT[0] + 4.5); pane.renderOrder = 3; scene.add(dress(pane, glass));
  const lines = new Ribbons({ additive: false, decl: 'uniform float uFade;', uniforms: { uFade }, light: 'return uFade*(tag>.5?.95:.42);' }), WHITE = new Color(1.1, 1.1, 1.1), INK = new Color(.10, .18, .36); lines.uniforms.uWidth.value = .035; lines.uniforms.uMinPx.value = 1.1; scene.add(lines.mesh);
  { const z0 = FRONT[0] - .45, z1 = FRONT[0] + 9.45, L: Line[] = [{ id: 0, tag: 1, color: WHITE, pts: [-GX, 0, z0, GX, 0, z0, GX, 0, z1, -GX, 0, z1, -GX, 0, z0] }]; for (const d of MONTH_START) { const x = X0 + d * DX; L.push({ id: 0, tag: 0, color: INK, pts: [x, BASE + .01, z1 + .15, x, BASE + .01, z1 + 1.0] }); } lines.set(L); }

  // ---------- data
  let pic: CityPicture | null = null, easing = 0; const flat = new Float32Array(DAYS * 24), top = [new Vector3(), new Vector3()];
  const peak = (y: Year | null) => { let b = 0, v = -1e9; if (y) for (let i = 0; i < y.dark.length; i++) { const d = Math.floor(i / 24); if (d > 60 && d < 250 && y.dark[i] > v) { v = y.dark[i]; b = i; } } return { d: Math.floor(b / 24), h: b % 24, v }; };
  let tops = [peak(null), peak(null)];
  feeds.city.on(p => { pic = p; const src = [p.a?.mine, p.a?.dark, p.b?.mine ?? p.a?.mine, p.b?.dark ?? p.a?.dark].map(y => y ?? flat); for (let r = 0; r < ROWS; r++) for (let d = 0; d < DAYS; d++) for (let k = 0; k < 4; k++) to[4 * (r * DAYS + d) + k] = at(src[k], d, r); if (!easing || stage.manual || stage.moment.still) px.set(to); easing = 1; tex.needsUpdate = true; tops = [peak(p.a), peak(p.b ?? p.a)]; e.sun.dirty = true; stage.wake(); }); let dip = 0;

  const names = ['dark', 'mine', 'air', 'm0', 'm3', 'm6', 'm9'], labels = names.map(name => ({ name, at: new Vector3(), on: false })), tag = (n: string) => labels.find(l => l.name === n)!, A = new Vector3(), B = new Vector3(), P = new Vector3(), Q = new Vector3(); let was = -1;
  const height = (kind: number, x: number, z: number) => { const d = Math.round((x - X0) / DX), r = Math.round((z - FRONT[kind]) / DZ); if (d < 0 || d >= DAYS || r < 0 || r >= ROWS) return null; const i = 4 * (r * DAYS + d) + kind; return { d, r, y: mix(px[i], px[i + 2], uMix.value) * UP * uGrow.value }; };
  return { scene, camera, env: e, labels, alive: () => true, resize: m => lines.uniforms.uView.value.set(m.w, m.h),
    update(m, L) {
      const t = m.T, tall = m.tall, band = stage.zone(7);
      if (easing && easing < 9) { let big = 0; const k = 1 - Math.exp(-(m.dt || .016) * 5); for (let i = 0; i < px.length; i++) { const d = to[i] - px[i]; if (d) { px[i] += d * k; if (Math.abs(d) > big) big = Math.abs(d); } } if (big > .02) { tex.needsUpdate = true; e.sun.dirty = true; stage.wake(); } else if (big) { px.set(to); tex.needsUpdate = true; } }
      const land_ = glide(7.0, 7.2, t), end = glide(7.88, 7.99, t), rise = glide(7.12, 7.28, t) * (1 - glide(7.88, 7.97, t)); { const w = feeds.cityBusy && t < 7.5 ? 1 : 0; dip += stage.manual || m.still ? w - dip : (w - dip) * (1 - Math.exp(-(m.dt || .016) * 4)); if (Math.abs(w - dip) > .002) stage.wake(); L.saturate = 1 - .55 * dip; } uGrow.value = Math.max(.012, rise * (1 - .82 * dip)); uMix.value = glide(7.50, 7.62, t); uFade.value = glide(7.16, 7.28, t) * (1 - glide(7.88, 7.94, t)); const key = uGrow.value * 10 + uMix.value; if (Math.abs(key - was) > 1e-5) { was = key; e.sun.dirty = true; }
      const drift = clamp((t - 7.2) / .70), yaw = mix(tall ? 1.02 : .86, tall ? .90 : .72, drift) + m.mx * .035 + Math.sin(m.clock * .1) * .012, pitch = mix(1.45, mix(tall ? .56 : .33, tall ? .50 : .28, drift), land_) - m.my * .02, fov = 28;
      const need = tall ? 96 : 53 * Math.max(1, 1.5 / m.aspect), far = mix(mix(90, need, land_), 60, end) * (1 + m.side * 1.5);
      B.set(mix(0, tall ? 1.5 : 1.5, land_), mix(0, .8, land_), tall ? -.2 : -1.2); A.set(Math.sin(yaw * land_) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw * land_) * Math.cos(pitch)).multiplyScalar(far).add(B);
      shoot(camera, m, A, B, fov, tall ? 0 : .42 * land_, tall ? (.94 - band[0] - band[1]) * land_ : -.30 * land_); e.sun.aimIfNeeded([0, 1, -.5, 21], u.uSun.value);
      const b = t > 7.565 ? 1 : 0, tp = tops[b], show = rise > .7 && dip < .3; top[0].set(X0 + (tall ? 230 : tp.d + 20) * DX, tp.v * UP * rise * .42, FRONT[1] + tp.h / 23 * 9 + 1); const set = (n: string, x: number, y: number, z: number, on = show) => { const q = tag(n); q.at.set(x, y, z); q.on = on; };
      set('dark', top[0].x, top[0].y, top[0].z, show && !!pic?.a); set('mine', X0 + 214 * DX, .3, FRONT[0] + 4.6, show && !!pic?.a); set('air', -GX, 0, FRONT[0] + 9.45, show && !tall); for (const [n, d] of [['m0', 0], ['m3', 90], ['m6', 181], ['m9', 273]] as const) set(n, X0 + (d + 15) * DX, BASE, FRONT[0] + 10.4, show && !tall);
      L.glow = .14; L.vignette = .05; L.wordAt = tall ? 1 : far; L.metres = 2e4; L.veil.copy(HAZE); L.veilBy = .3 * (1 - glide(7.0, 7.09, t)); if (t > 7.5) { L.veil.copy(PAPER); L.veilBy = .6 * glide(7.90, 7.99, t); }
    },
    hover(x, y) {
      if (!pic || uGrow.value < .9) return null; const m = stage.moment; P.set(x / m.w * 2 - 1, 1 - y / m.h * 2, .5).unproject(camera).sub(camera.position).normalize(); Q.copy(camera.position); const s0 = (8 - Q.y) / P.y; if (s0 > 0) Q.addScaledVector(P, s0);
      for (let i = 0; i < 420 && Q.y > BASE; i++, Q.addScaledVector(P, .1)) for (const kind of [0, 1]) { const q = height(kind, Q.x, Q.z); if (q && Q.y <= q.y) { const h = Math.min(23, Math.round(q.r / (ROWS - 1) * 23)), text = pic.describe(uMix.value > .5 ? 'b' : 'a', 24 * q.d + h); return { text, x, y: y - 14 }; } }
      return null; } };
}
