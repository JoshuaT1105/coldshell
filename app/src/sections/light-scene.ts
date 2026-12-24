/** The 3D stage. One continuous scene at true scale: a house, its tiles, the paint and single grains share one coordinate
 *  system, and the camera simply moves in along a logarithmic path. */
import {
  AppBase, AppOptions, BLEND_PREMULTIPLIED, BoundingBox, BUFFER_STATIC, CameraComponentSystem, Color, createGraphicsDevice, CULLFACE_BACK, CULLFACE_NONE,
  Entity, FILLMODE_NONE, FILTER_LINEAR, FUNC_ALWAYS, FUNC_LESSEQUAL, ADDRESS_CLAMP_TO_EDGE, Mesh, MeshInstance, PIXELFORMAT_R8, PRIMITIVE_TRIANGLES, PRIMITIVE_TRISTRIP, RenderComponentSystem, RESOLUTION_FIXED,
  SEMANTIC_ATTR10, SEMANTIC_ATTR11, SEMANTIC_ATTR12, SEMANTIC_ATTR13, SEMANTIC_NORMAL, SEMANTIC_POSITION, ShaderMaterial, SORTMODE_MANUAL, Texture, TYPE_FLOAT32, Vec3, VertexBuffer, VertexFormat,
} from 'playcanvas';
import type { GrainBlock } from './light-grains.ts';
import { BAND_RGB, type Heat, type LightData, type Ray } from './light-photons.ts';
import { house, PITCH, roof, SLOPE, X0, X1, type Geo } from './light-house.ts';
import * as S from './light-shaders.ts';

export type ViewName = 'roof' | 'coat' | 'grains';
export interface Frame { /** um per CSS pixel at the paint edge */ umPerPx: number; /** 0..1 closeness to each view */ near: Record<ViewName, number>; moving: boolean }
interface Cam { h: number; u: number; v: number; yaw: number; pitch: number; tilt: number }
const FOV = 26, TAN = Math.tan(FOV / 2 * Math.PI / 180), PERIOD = 11, RAD = Math.PI / 180;
const ease = (t: number) => t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
const frac = (v: number) => v - Math.floor(v), lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export async function createStage(canvas: HTMLCanvasElement, still: boolean, onFrame: (f: Frame) => void) {
  const device = await createGraphicsDevice(canvas, { deviceTypes: ['webgl2'], antialias: true, alpha: true });
  if (!device.isWebGL2) throw new Error('WebGL2 is not available');
  const opts = new AppOptions(); opts.graphicsDevice = device; opts.componentSystems = [RenderComponentSystem, CameraComponentSystem];
  const app = new AppBase(canvas); app.init(opts); app.setCanvasFillMode(FILLMODE_NONE); app.setCanvasResolution(RESOLUTION_FIXED, 2, 2);
  app.requestAnimationFrame = () => {}; // this module owns the loop, so that it can stop completely
  app.scene.layers.getLayerByName('World')!.transparentSortMode = SORTMODE_MANUAL;
  const cam = new Entity('camera'); cam.addComponent('camera', { clearColor: new Color(0, 0, 0, 0), fov: FOV }); app.root.addChild(cam);
  app.start();

  // materials share uniforms by name through the device scope
  const uni = (n: string, v: number | number[] | Float32Array | Texture) => device.scope.resolve(n).setValue(v as never);
  // the engine removes repeated uniforms line by line, so each needs a declaration of its own
  const split = (glsl: string) => glsl.replace(/uniform\s+((?:highp\s+)?\w+)\s+([^;]+);/g, (_, type: string, names: string) => names.split(',').map(n => `uniform ${type} ${n.trim()};\n`).join(''));
  const mat = (name: string, vs: string, fs: string, attributes: Record<string, string>, o: { depthTest?: boolean; write?: boolean; cull?: number; bias?: boolean } = {}) => {
    const m = new ShaderMaterial({ uniqueName: `cs-${name}`, attributes, vertexGLSL: split(vs), fragmentGLSL: split(fs) });
    m.blendType = BLEND_PREMULTIPLIED; m.cull = o.cull ?? CULLFACE_NONE; m.depthWrite = o.write ?? false; m.depthFunc = o.depthTest === false ? FUNC_ALWAYS : FUNC_LESSEQUAL; m.update(); return m;
  };
  const huge = new BoundingBox(new Vec3(), new Vec3(1e7, 1e7, 1e7));
  const add = (name: string, mi: MeshInstance, order: number) => { mi.cull = false; mi.drawOrder = order; const e = new Entity(name); e.addComponent('render', { meshInstances: [mi], customAabb: huge, castShadows: false, receiveShadows: false }); app.root.addChild(e); return e; };
  const fromGeo = (g: Geo) => {
    const n = g.pos.length / 3, d = new Float32Array(n * 10);
    for (let i = 0; i < n; i++) { d.set(g.pos.slice(3 * i, 3 * i + 3), 10 * i); d.set(g.nor.slice(3 * i, 3 * i + 3), 10 * i + 3); d.set(g.dat.slice(4 * i, 4 * i + 4), 10 * i + 6); }
    const m = new Mesh(device), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), dat = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { pos.set(d.subarray(10 * i, 10 * i + 3), 3 * i); nor.set(d.subarray(10 * i + 3, 10 * i + 6), 3 * i); dat.set(d.subarray(10 * i + 6, 10 * i + 10), 4 * i); }
    m.setPositions(pos); m.setNormals(nor); m.setVertexStream(SEMANTIC_ATTR10, dat, 4); m.setIndices(g.idx); m.update(PRIMITIVE_TRIANGLES); return m;
  };
  const geoAttr = (c: string) => ({ aPosition: SEMANTIC_POSITION, aNormal: SEMANTIC_NORMAL, [c]: SEMANTIC_ATTR10 });
  const homes = house(), wallMat = mat('house', S.houseVS, S.houseFS, geoAttr('aColor'), { write: true }), houseE = add('house', new MeshInstance(fromGeo(homes.home), wallMat), 1), villageE = add('village', new MeshInstance(fromGeo(homes.village), wallMat), 1);
  houseE.setLocalEulerAngles(-PITCH, 0, 0); villageE.setLocalEulerAngles(-PITCH, 0, 0);
  const tiles = roof(), roofTris = tiles.idx.length / 3; add('roof', new MeshInstance(fromGeo(tiles), mat('roof', S.roofVS, S.roofFS, geoAttr('aData'), { write: true })), 2);

  const strip = (p: number[]) => { const m = new Mesh(device); m.setPositions(p); m.update(PRIMITIVE_TRISTRIP); return m; };
  const quad = strip([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), seg = strip([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0]);
  const wavy = strip(Array.from({ length: 49 }, (_, i) => [i / 48, -1, 0, i / 48, 1, 0]).flat());
  const SEM = [SEMANTIC_ATTR10, SEMANTIC_ATTR11, SEMANTIC_ATTR12, SEMANTIC_ATTR13], NAMES = ['aA', 'aB', 'aC', 'aD'];
  const attrs = (n: number) => Object.fromEntries([['aPosition', SEMANTIC_POSITION], ...NAMES.slice(0, n).map((k, i) => [k, SEM[i]])]) as Record<string, string>;
  /** Instanced draw whose buffer can be replaced. */
  const layer = (name: string, mesh: Mesh, m: ShaderMaterial, vec4s: number, order: number) => {
    const mi = new MeshInstance(mesh, m), e = add(name, mi, order), fmt = new VertexFormat(device, SEM.slice(0, vec4s).map(semantic => ({ semantic, components: 4, type: TYPE_FLOAT32 }))); let vb: VertexBuffer | null = null; e.enabled = false;
    return { mi, m, tris: () => e.enabled && vb ? vb.numVertices * (mesh === wavy ? 96 : 2) : 0, show(on: boolean) { const v = on && !!vb; if (e.enabled !== v) e.enabled = v; }, set(d: Float32Array) { const old = vb, n = d.length / (4 * vec4s); vb = n ? new VertexBuffer(device, fmt, n, { usage: BUFFER_STATIC, data: d.buffer as ArrayBuffer }) : null; if (vb) mi.setInstancing(vb); else e.enabled = false; old?.destroy(); } };
  };
  const rayLayer = (name: string, order: number, depthTest: boolean) => layer(name, seg, mat(name, S.rayVS, S.rayFS, attrs(4), { depthTest }), 4, order);
  const flashLayer = (name: string, order: number) => layer(name, quad, mat(name, S.flashVS, S.flashFS, attrs(2), { depthTest: false }), 2, order);
  const grains = layer('grains', quad, mat('grain', S.grainVS, S.grainFS, attrs(2), { write: true }), 2, 3);
  const box = new Mesh(device); box.setPositions([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1]);
  box.setIndices([4, 5, 6, 4, 6, 7, 1, 0, 3, 1, 3, 2, 0, 4, 7, 0, 7, 3, 5, 1, 2, 5, 2, 6, 7, 6, 2, 7, 2, 3, 0, 1, 5, 0, 5, 4]); box.update(PRIMITIVE_TRIANGLES);
  const binderE = add('binder', new MeshInstance(box, mat('binder', S.binderVS, S.binderFS, { aPosition: SEMANTIC_POSITION }, { write: true, cull: CULLFACE_BACK })), 4); binderE.enabled = false;
  const heatL = layer('heat', wavy, mat('heat', S.heatVS, S.heatFS, attrs(2), { depthTest: false }), 2, 5);
  const ghosts = rayLayer('ghosts', 6, false), rays = { roof: rayLayer('rays-roof', 9, true), coat: rayLayer('rays-coat', 7, false), grains: rayLayer('rays-grains', 8, false) };
  const flash = { roof: flashLayer('flash-roof', 12), coat: flashLayer('flash-coat', 10), grains: flashLayer('flash-grains', 11) };
  const VIEWS: ViewName[] = ['roof', 'coat', 'grains'];

  // state
  let jsMs = 0, sunW = 1000, W = 2, H = 2, dpr = 1, top = 0.45, maskPx = [0, 0, 0, 0], coatUm = 400, coatTarget = 400, block: GrainBlock | null = null, field: Texture | null = null, light: LightData | null = null, night = 0, nightTo = 0;
  let view: ViewName = 'coat', t0 = 0, dur = 0, time = 3, dirty = 3, running = false, raf = 0, last = 0, quality = Math.min(2, Math.max(1.5, devicePixelRatio || 1)), slow = 0, frames = 0, fixedQ = false;
  const orbit = { yaw: 0, pitch: 0, ty: 0, tp: 0 };
  const at = (rise: number) => Math.max(-0.56, 1 - 2 * top - rise); // paint edge sits just under the headline
  /** Picture height for a coat: thicker coats look thicker, and some clay always shows below. */
  const coatHeight = (um: number) => Math.max(13.2 * Math.sqrt(um / 400), um / 100 * 1.24 / ((1 + at(.22)) / 2));
  const grainHeight = () => (block?.frame ?? 8.5) / 100 * Math.min(1, 1.68 / (W / H)); // very wide screens move in, so the block still fills them
  const cams = (): Record<ViewName, Cam> => {
    const portrait = W / H < 0.95;
    return {
      roof: { h: portrait ? 98000 : Math.max(94000, 112000 / Math.min(1.25, W / H)), u: portrait ? 0.34 : 0.40, v: Math.max(-.64, 1 - 2 * top - (portrait ? .60 : .62)), yaw: 27, pitch: -1.5, tilt: 1 },
      coat: { h: coatHeight(coatUm), u: 0, v: at(.22), yaw: -7, pitch: 10, tilt: 0 },
      grains: { h: grainHeight(), u: 0, v: at(.27), yaw: 9, pitch: 11, tilt: 0 },
    };
  };
  const now: Cam = { ...cams().coat }; let from: Cam = { ...now };
  const kickOff = () => { dirty = Math.max(dirty, 2); if (running && !raf) { last = 0; raf = requestAnimationFrame(loop); } };

  // ---- buffers
  const inX = (i: number, span: number) => (frac(i * 0.61803 + 0.21) - 0.5) * span;
  /** Rays that end inside are placed so that their last point sits close behind the cut, where it can be seen.
   *  Tracer depth coordinate folded back behind the cut, which changes nothing statistically: the film is the same everywhere. */
  const fold = (z0: number, y: number) => -Math.abs(z0 + y);
  function buildRays() {
    if (!light) return; const L = light, n = L.rays.length, lit = sunW / 10,  aspect = W / H, s0 = grainHeight(), put: number[][] = [[], [], [], []], fl: number[][] = [[], [], []];
    const piece = (o: number[], a: number[], ta: number, b: number[], tb: number, c: number[], start: number, fa: number, fb: number, w = 1) => { o.push(a[0], a[1], a[2], ta, b[0], b[1], b[2], tb, c[0], c[1], c[2], start, fa, fb, w, 0); };
    const chain = (o: number[], q: number[][], ts: number, te: number, c: number[], start: number, a: number, w = 1) => { let len = 0; const l = q.map((p, i) => i ? len += Math.hypot(p[0] - q[i - 1][0], p[1] - q[i - 1][1], p[2] - q[i - 1][2]) : 0); const dim = (z: number, s: number) => a * (0.35 + 0.65 * Math.exp(z / s)); for (let i = 1; i < q.length; i++) piece(o, q[i - 1], ts + (te - ts) * l[i - 1] / (len || 1), q[i], ts + (te - ts) * l[i] / (len || 1), c, start, dim(q[i - 1][2], 3), dim(q[i][2], 3), w); return len; };
    const coatH = coatHeight(L.thickness), xspan = coatH * Math.max(aspect, .6) * 1.02;
    const toCoat = (r: Ray, i: number, span: number) => { const x = inX(i, span), deep = frac(i * 0.7548 + .1) * coatH * .12, z0 = r.exit ? deep : .04 * coatH - r.pts[r.pts.length - 2] / 100, q: number[][] = []; for (let k = 0; k < r.pts.length; k += 3) q.push([x + r.pts[k] / 100, -r.pts[k + 2] / 100, fold(z0, r.pts[k + 1] / 100)]); return q; };
    L.rays.forEach((r, i) => {
      if (i >= lit) return; // one ray per 10 W/m2
      const c = BAND_RGB[r.band], start = i / n * PERIOD, len = r.pts.reduce((s, _, k, p) => k >= 3 && k % 3 === 0 ? s + Math.hypot(p[k] - p[k - 3], p[k + 1] - p[k - 2], p[k + 2] - p[k - 1]) : s, 0);
      const inside = r.pts.length < 6 ? 0 : Math.min(3.2, .12 + .075 * Math.sqrt(len));
      // coat
      { const q = toCoat(r, i, xspan), a = q[0], h0 = coatH * 1.0; piece(put[1], [a[0], h0, a[2]], 0, a, .55, c, start, .85, .95); chain(put[1], q, .55, .55 + inside, c, start, .95);
        const e = q[q.length - 1]; if (r.exit) { const o = coatH * .62; piece(put[1], e, .55 + inside, [e[0] + r.exit[0] * o, e[1] - r.exit[2] * o, e[2] - Math.abs(r.exit[1]) * o], 1.15 + inside, c, start, .9, 0); } else if (!r.cut) fl[1].push(e[0], e[1], e[2], .55 + inside, start, r.fate === 'roof' ? 1 : 0, 0, 0); }
      // roof: same rays, landing across the whole slope
      { const x = lerp(X0 + 3000, X1 - 3000, frac(i * .61803 + .4)), z = -lerp(1500, SLOPE - 2000, frac(i * .7548 + .3)), a = [x, 250, z], hi = 7.5e4; piece(put[0], [x, hi, z], 0, a, .9, c, start, .75, .95, .8); if (r.exit) { const o = 3.4e4; piece(put[0], a, 1, [x + r.exit[0] * o, 250 - r.exit[2] * o, z + r.exit[1] * o], 2, c, start, .95, 0, .8); } else if (!r.cut) fl[0].push(x, 250, z, .95, start, 0, 0, 0); }
      // grains: only the part of the path inside the picture, at full detail
      if (i % 5 < 2) { const s = s0, x = inX(i, s * Math.max(aspect, .6) * .96), z0 = frac(i * .7548) * s * .05, p = r.near, qs: number[][][] = [[]]; let steps = 0, end = 0;
        for (let k = 0; k < p.length && steps < 260; k += 3, steps++) { const q = [x + p[k] / 100, -p[k + 2] / 100, fold(z0, p[k + 1] / 100) + s * .012]; const inside_ = q[1] > -s * .9 && Math.abs(q[0]) < s * aspect * .7; if (inside_) qs[qs.length - 1].push(q); else if (qs[qs.length - 1].length) { qs[qs.length - 1].push(q); qs.push([]); } end = k; }
        const ended = r.whole && end >= p.length - 3; const a = qs[0][0]; piece(put[2], [a[0], s, a[2]], 0, a, .5, c, start, .9, 1, 1.25); let t = .5;
        for (const q of qs) if (q.length > 1) { const d = Math.min(3.4, .16 + .16 * Math.sqrt(q.length)); chain(put[2], q, t, t + d, c, start, 1, 1.25); t += d + .15; }
        const e = [x + p[end] / 100, -p[end + 2] / 100, fold(z0, p[end + 1] / 100) + s * .012];
        if (ended && r.exit) piece(put[2], e, t - .15, [e[0] + r.exit[0] * s * .7, e[1] - r.exit[2] * s * .7, e[2] + r.exit[1] * s * .2], t + .4, c, start, 1, 0, 1.25); else if (ended && !r.exit && !r.cut) fl[2].push(e[0], e[1], e[2], t - .15, start, 0, 0, 0); }
    });
    L.ghosts.forEach((r, i) => { const q = toCoat(r, i + .37, xspan); if (q.length > 1) chain(put[3], q, 0, 1, BAND_RGB[r.band], 0, 1, .62); });
    rays.roof.set(Float32Array.from(put[0])); rays.coat.set(Float32Array.from(put[1])); rays.grains.set(Float32Array.from(put[2])); ghosts.set(Float32Array.from(put[3]));
    flash.roof.set(Float32Array.from(fl[0])); flash.coat.set(Float32Array.from(fl[1])); flash.grains.set(Float32Array.from(fl[2]));
    builtAspect = aspect; builtFrame = s0; kickOff();
  }
  let builtAspect = 0, builtFrame = 0;

  // ---- frame
  const d0 = new Vec3(), up = new Vec3(), right = new Vec3(), eye = new Vec3(), tgt = new Vec3();
  function place() {
    const a = PITCH * RAD * now.tilt, y = (now.yaw + orbit.yaw) * RAD, p = (now.pitch + orbit.pitch) * RAD, rot = (v: Vec3) => v.set(v.x, v.y * Math.cos(a) + v.z * Math.sin(a), v.z * Math.cos(a) - v.y * Math.sin(a));
    rot(d0.set(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p))); rot(up.set(-Math.sin(y) * Math.sin(p), Math.cos(p), -Math.cos(y) * Math.sin(p))); right.cross(up, d0);
    const half = now.h / 2, dist = half / TAN; tgt.set(0, 0, 0).sub(right.clone().mulScalar(now.u * half * W / H)).sub(up.clone().mulScalar(now.v * half)); eye.copy(d0).mulScalar(dist).add(tgt);
    cam.setPosition(eye); cam.lookAt(tgt, up); cam.camera!.nearClip = dist * (now.h > 1000 ? .1 : .25); cam.camera!.farClip = now.h > 1000 ? 4e6 : dist * 14;
  }
  const project = (() => { const o = new Vec3(); return (x: number, y: number, z: number) => { cam.camera!.worldToScreen(new Vec3(x, y, z), o); return [o.x, o.y] as [number, number]; }; })();
  function draw(ts: number, dt: number) {
    const c = cams(); let moving = false;
    if (dur > 0) {
      const t = Math.min(1, (t0 += dt) / dur), e = ease(t), b = c[view]; moving = t < 1;
      now.h = Math.exp(lerp(Math.log(from.h), Math.log(b.h), e)); for (const k of ['u', 'v'] as const) now[k] = lerp(from[k], b[k], e);
      const far = Math.min(1, Math.max(0, (Math.log(now.h) - Math.log(c.coat.h)) / (Math.log(c.roof.h) - Math.log(c.coat.h)))), s = from.tilt !== b.tilt ? far * far * (3 - 2 * far) : e;
      const mixT = from.tilt !== b.tilt ? (b.tilt ? s : 1 - s) : e; for (const k of ['yaw', 'pitch', 'tilt'] as const) now[k] = lerp(from[k], b[k], mixT);
      if (!moving) dur = 0;
    } else Object.assign(now, c[view]);
    const k = 1 - Math.exp(-dt * 7); orbit.yaw += (orbit.ty - orbit.yaw) * k; orbit.pitch += (orbit.tp - orbit.pitch) * k; coatUm += (coatTarget - coatUm) * (still ? 1 : 1 - Math.exp(-dt * 9)); night += (nightTo - night) * (still ? 1 : 1 - Math.exp(-dt * 3));
    if (Math.abs(coatTarget - coatUm) < .05) coatUm = coatTarget;
    place();
    const lh = Math.log(now.h), cl = (v: ViewName, w: number) => { const d = Math.abs(lh - Math.log(c[v].h)) / w; return d >= 1 ? 0 : 1 - d * d * (3 - 2 * d); };
    const near = { roof: cl('roof', 2.6), coat: cl('coat', 1.7), grains: cl('grains', 1.7) }, px = dpr;
    const gv = block ? Math.min(1, Math.max(0, 1 - (lh - Math.log(c.grains.h * 2.2)) / .8)) : 0;
    uni('uT', coatUm / 100); uni('uFrame', now.h); uni('uNight', night); uni('uFade', now.h > 3000 ? now.h * lerp(1, 40, Math.min(1, (lh - 8) / 2)) : now.h * .8); uni('uPatch', block ? [1.23 * block.frame / 100, .78 * block.frame / 100, .93 * block.frame / 100, gv] : [0, 0, 0, 0]);
    uni('uTime', time); uni('uPeriod', PERIOD); uni('uStill', still ? 1 : 0); uni('uMask', [maskPx[0], H - maskPx[3], maskPx[2], H - maskPx[1]].map(v => v * dpr)); uni('uEye', [eye.x, eye.y, eye.z]); uni('uRight', [right.x, right.y, right.z]); uni('uUp', [up.x, up.y, up.z]); uni('uSun', 1 - night);
    grains.show(gv > 0); binderE.enabled = gv > 0; houseE.enabled = now.h > 300; villageE.enabled = now.h > 3000 && maskPx[2] < W * .72; // neighbours would sit behind a full-width headline
    const sun = 1 - night; ghosts.show(near.coat > .01 && sun > .02); ghosts.m.setParameter('uAlpha', near.coat * sun * .8); ghosts.m.setParameter('uWidth', 5.5 * px); ghosts.m.setParameter('uGhost', .30);
    for (const v of VIEWS) { rays[v].show(near[v] > .01 && sun > .02); flash[v].show(near[v] > .01 && sun > .02); rays[v].m.setParameter('uAlpha', near[v] * sun); rays[v].m.setParameter('uWidth', (v === 'roof' ? 5.5 : 7) * px); rays[v].m.setParameter('uGhost', 0); flash[v].m.setParameter('uAlpha', near[v] * sun); flash[v].m.setParameter('uFlashW', (v === 'roof' ? 15 : 30) * px); }
    const hv = VIEWS.reduce((a, b) => near[b] > near[a] ? b : a); heatL.show(near[hv] > .02); heatL.m.setParameter('uAlpha', near[hv] ** 2 * .9); heatL.m.setParameter('uS', c[hv].h * (hv === 'roof' ? .8 : 1)); heatL.m.setParameter('uHeatW', (hv === 'roof' ? 6 : 7) * px); heatL.m.setParameter('uHeatX', hv === 'roof' ? [(X0 + X1) / 2, (X1 - X0) * .92] : [0, c[hv].h * W / H * 1.05]);
    app.tick(ts);
    onFrame({ umPerPx: now.h * 100 / H, near, moving }); return moving || Math.abs(orbit.ty - orbit.yaw) + Math.abs(orbit.tp - orbit.pitch) > .02 || coatUm !== coatTarget || Math.abs(night - nightTo) > .005;
  }
  function loop(ts: number) {
    raf = 0; if (!running) return; const real = last ? (ts - last) / 1000 : 1 / 60, dt = Math.min(.05, real); last = ts;
    if (!still) time += dt;
    const t1 = performance.now(), busy = draw(ts, still ? 1 : dt); jsMs += (performance.now() - t1 - jsMs) * .05;
    // keep it smooth on weak graphics chips: lower the resolution, never the frame rate
    if (!fixedQ && !still && real < .5 && ++frames > 25) { slow = slow * .93 + real * .07; if (frames % 45 === 0 && slow > .027 && quality > .75) { quality = Math.max(.75, quality * .8); resize(); } }
    if (dirty > 0) dirty--;
    if (!still || busy || dirty > 0) raf = requestAnimationFrame(loop);
  }
  function resize() { const b = canvas.getBoundingClientRect(); W = Math.max(2, b.width); H = Math.max(2, b.height); dpr = quality; app.setCanvasResolution(RESOLUTION_FIXED, Math.round(W * dpr), Math.round(H * dpr)); canvas.style.width = ''; canvas.style.height = ''; if (light && Math.abs(W / H - builtAspect) > .06) buildRays(); kickOff(); }
  uni('uFlu[0]', new Float32Array(32)); uni('uPaintTint', [1, 1, 1]); uni('uShellTint', [1, 1, 1]); uni('uRoofHeat', 0); uni('uClear', 0); uni('uGrainD', .007);
  Object.assign(now, cams().coat);

  return {
    canvas, project, resize,
    /** triangles in the last frame */ get triangles() { return (houseE.enabled ? homes.home.idx.length / 3 : 0) + (villageE.enabled ? homes.village.idx.length / 3 : 0) + roofTris + (binderE.enabled ? 12 : 0) + [grains, heatL, ghosts, ...Object.values(rays), ...Object.values(flash)].reduce((a, l) => a + l.tris(), 0); },
    /** main-thread time per frame, ms (running mean) */ get frameMs() { return jsMs; }, get drawCalls() { return app.stats.drawCalls.total; }, get grainCount() { return block?.count ?? 0; },
    /** Headline box in stage pixels, and where the paint may start (0-1 of the height). */
    layout(box: [number, number, number, number], from_: number) { maskPx = box; top = from_; kickOff(); },
    light(d: LightData) { light = d; coatTarget = d.thickness; uni('uFlu[0]', d.depth); uni('uRoofHeat', Math.min(.85, Math.sqrt(d.share.roof) * 1.35)); buildRays(); },
    thickness(um: number) { coatTarget = um; kickOff(); },
    look(o: { tint: number[]; shell: number[]; grainUm: number; clear: number }) { uni('uPaintTint', o.tint); uni('uClear', o.clear); uni('uShellTint', o.shell); uni('uGrainD', o.grainUm / 100); kickOff(); },
    grains(b: GrainBlock) {
      block = b; const t = new Texture(device, { name: 'binder', width: b.dim[0], height: b.dim[1], depth: b.dim[2], volume: true, format: PIXELFORMAT_R8, mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE, addressW: ADDRESS_CLAMP_TO_EDGE, levels: [b.field] });
      uni('uField', t); uni('uLo', b.lo.map(v => v / 100)); uni('uHi', b.hi.map(v => v / 100)); uni('uRange', b.range / 100); uni('uDepthScale', .34 * b.frame / 100); field?.destroy(); field = t; grains.set(b.inst);
      if (light && Math.abs(grainHeight() / builtFrame - 1) > .02) buildRays(); kickOff();
    },
    heat(h: Heat) {
      nightTo = h.sun > 0 ? 0 : 1; if (h.sun > 0 && h.sun !== sunW) { sunW = h.sun; buildRays(); } const o: number[] = [], line = (i: number, n: number, dir: number) => { const j = dir > 0 ? i : i + .5; o.push(((j + .5) / n - .5) * 1.06, -.04 - .55 * frac(i * .7548 + (dir > 0 ? 0 : .4)), frac(i * .61803), dir, .006 + .005 * frac(i * .37), 1.7 + .9 * frac(i * .53), .8, .24 + .16 * frac(i * .29)); };
      const u = Math.max(0, Math.round(h.up / 10)), d = Math.max(0, Math.round(h.down / 10)); for (let i = 0; i < u; i++) line(i, u, 1); for (let i = 0; i < d; i++) line(i, d, -1);
      heatL.set(Float32Array.from(o)); kickOff();
    },
    view(v: ViewName, instant = false) {
      if (v === view && !dur) return; from = { ...now }; const far = Math.abs(Math.log(cams()[v].h) - Math.log(now.h)); view = v; t0 = 0; dur = instant || still ? 0 : Math.min(4.2, 1.2 + far * .32); orbit.ty = orbit.tp = 0; if (still) { orbit.yaw = orbit.pitch = 0; } kickOff();
    },
    get current() { return view; },
    orbit(dx: number, dy: number) { const r = view === 'roof', y = r ? 24 : 15; orbit.ty = Math.max(-y, Math.min(y, orbit.ty + dx)); orbit.tp = Math.max(r ? -1.5 : -7, Math.min(r ? 2.5 : 9, orbit.tp + dy)); kickOff(); },
    run(on: boolean) { running = on; if (on) { if (!raf) { last = 0; raf = requestAnimationFrame(loop); } } else if (raf) { cancelAnimationFrame(raf); raf = 0; } },
    /** Still picture on or off. A still stage keeps answering every change, it only stops moving by itself. */
    calm(on: boolean) { still = on; kickOff(); },
    quality(q: number) { fixedQ = true; quality = q; resize(); },
  };
}
export type Stage = Awaited<ReturnType<typeof createStage>>;
