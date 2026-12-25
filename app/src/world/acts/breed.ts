/** The search, standing in space: carbon across, cooling up, and every round of recipes a new layer in front of the last. Turned to
 *  face the reader, the layers fall into one chart with the finding on it. Metres; an egg is life size, the chosen one larger. */
import { Color, ConeGeometry, CylinderGeometry, Group, InstancedBufferAttribute, InstancedBufferGeometry, LatheGeometry, Mesh, TorusGeometry, Vector2, Vector3, type PerspectiveCamera } from 'three';
import { xOf, type Cand } from '../../sections/search-chart.ts';
import { EGG } from '../../sections/shell-model.ts';
import { feeds, type SearchPicture } from '../feeds.ts';
import { dress, glide, lit, mix, seeded, type Env } from '../kit.ts';
import { Ribbons, type Line } from '../ribbon.ts';
import { egg } from '../shapes.ts';
import type { Stage } from '../stage.ts';
import { EGGSHELL } from './eggs.ts';

export let CW = 4.7; const CH = 2.7; export const DEEP = 3.6;
const MAX = 1100;
export function breed(stage: Stage, e: Env, uGather: { value: number }, uBall: { value: Vector3 }, ballR: number) {
  const group = new Group(), uGap = { value: 1 }, uNow = { value: 0 }, uAll = { value: 1 }, calm = () => stage.manual || stage.moment.still;
  // ---------- eggs
  const g = new InstancedBufferGeometry(), base = egg(12, 13); g.index = base.index; g.setAttribute('position', base.getAttribute('position')); g.setAttribute('normal', base.getAttribute('normal'));
  const put = (name: string) => { const a = new InstancedBufferAttribute(new Float32Array(4 * MAX), 4); g.setAttribute(name, a); return a; }, aSeed = put('aSeed'), aAt = put('aAt'), aLook = put('aLook'), aWas = put('aWas'); g.instanceCount = 0;
  const look = lit(e, { vars: 'in vec4 aAt, aLook, aWas; out vec4 vLook; uniform float uGap, uNow, uAll, uGather; uniform vec3 uBall;', decl: 'in vec4 vLook;', uniforms: { uGap, uNow, uAll, uGather, uBall },
    // aAt: x, y, layer, birth. aLook and aWas: size, pale, dim, time of the change
    shape: /* glsl */`float k=clamp((uNow-aLook.w)*1.8,0.,1.); k=k*k*(3.-2.*k); vec3 lk=mix(aWas.xyz,aLook.xyz,k); vLook=vec4(lk,1.); float b=clamp((uNow-aAt.w)*2.4,0.,1.), pop=1.-pow(1.-b,3.); pop*=1.+.35*sin(3.1416*b);
      vec3 at=vec3(aAt.xy,aAt.z*uGap); at.y-=(1.-b)*(1.-b)*.35; float a=.25*sin(aSeed.x*40.); mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a)); vec3 l=o*lk.x*pop*uAll; l.xy=R*l.xy; n.xy=R*n.xy;
      float gt=clamp(uGather*1.5-aSeed.x*.5,0.,1.); gt=gt*gt*(3.-2.*gt); vec3 w=(modelMatrix*vec4(at,1.)).xyz; float ph=aSeed.y*6.28, zz=aSeed.x*2.-1.; vec3 on=uBall+${ballR.toFixed(2)}*vec3(sqrt(1.-zz*zz)*cos(ph),zz,sqrt(1.-zz*zz)*sin(ph)); p=mix(w,on,gt)+l*(1.-gt*.6);`,
    surface: `${EGGSHELL.replace('uBare', '0.').replace('uBare', '0.')} s.albedo=mix(s.albedo,vec3(.93,.92,.90),vLook.y); s.albedo=mix(s.albedo,s.albedo*.5+vec3(.45,.40,.34),.6); s.emit=mix(vec3(.10,.075,.05),vec3(.42,.52,.72),vLook.y)*(1.-vLook.z); s.albedo*=mix(1.,.40,vLook.z); s.ao=.55+.45*smoothstep(-.5,.4,vO.y);` });
  const eggs = new Mesh(g, look.material); eggs.frustumCulled = false; group.add(eggs);
  // ---------- lines: the front after every round, and the floor they stand on
  const uShow = { value: 1 }, fronts = new Ribbons({ additive: false, decl: 'uniform float uShow;', uniforms: { uShow }, light: 'return (tag>.5?1.:mix(.16,.50,id))*uShow;' }), frame = new Ribbons({ additive: false, decl: 'uniform float uShow;', uniforms: { uShow }, light: 'return mix(.12,.75,tag)*uShow;' });
  fronts.uniforms.uWidth.value = .017; frame.uniforms.uWidth.value = .006; group.add(fronts.mesh, frame.mesh);
  // ---------- a tin of ordinary white paint, and the arrow from it to the match
  const metal = lit(e, { surface: 's.albedo=mix(vec3(.62,.66,.72),vec3(.10,.20,.48),step(.30,vSeed.x)*step(vSeed.x,.7)); s.albedo=mix(s.albedo,vec3(.95),step(.7,vSeed.x)); s.gloss=.7; s.wrap=.2; s.emit=vec3(.05,.07,.11);' }), tin = new Group(), part = (geo: Parameters<typeof seeded>[0], seed: number, y = 0) => { const q = new Mesh(seeded(geo, seed)); q.position.y = y; tin.add(dress(q, metal)); return q; };
  part(new CylinderGeometry(.115, .115, .22, 40, 1, true), .1); part(new CylinderGeometry(.1165, .1165, .11, 40, 1, true), .5, -.02); part(new TorusGeometry(.115, .008, 10, 44), .1, .11).rotation.x = Math.PI / 2; part(new TorusGeometry(.115, .006, 10, 44), .1, -.11).rotation.x = Math.PI / 2;
  part(new LatheGeometry([[0, 0], [.108, 0]].map(q => new Vector2(q[0], q[1])), 40), .9, .092); { const q = part(new TorusGeometry(.13, .005, 8, 30, Math.PI), .1, .06); q.rotation.y = .5; } group.add(tin);
  const pale = lit(e, { cast: false, surface: 's.albedo=vec3(0.); s.emit=vec3(1.06);' }), arrow = new Group(), shaft = dress(new Mesh(seeded(new CylinderGeometry(.021, .021, 1, 14))), pale), tip = dress(new Mesh(seeded(new ConeGeometry(.07, .15, 22))), pale); shaft.rotation.z = Math.PI / 2; tip.rotation.z = Math.PI / 2; arrow.add(shaft, tip); group.add(arrow);

  // ---------- data
  let pic: SearchPicture | null = null, rounds = 1, items: Cand[] = [], placed: [number, number, number][] = []; const states = new Map<Cand, { now: [number, number, number]; was: [number, number, number]; at: number; born: number }>();
  const X = (v: number) => (v / pic!.xMax - .5) * CW, Y = (v: number) => (v - low()) / (pic!.yMax - low()) * CH - CH / 2, low = () => pic!.yMin - 30, val = (c: Cand) => c.p[pic!.scene], layer = (r: number) => (r - rounds) / Math.max(12, rounds) * DEEP;
  const at = { tin: new Vector3(), match: new Vector3(), mine: new Vector3(), a: new Vector3(), b: new Vector3() }; let has = { match: false, mine: false };
  const refresh = () => { const p = pic; if (!p) return; const now = performance.now() / 1000, H = EGG.h; rounds = Math.max(1, p.round);
    const front = new Set(p.front), star = p.match?.to ?? null, mine = p.marks.find(q => q.kind === 'mine')?.c ?? null; items = []; placed = []; let n = 0;
    const list: (Cand | null)[] = [...p.cands, ...p.front.filter(c => !p.cands.includes(c)), mine]; if (star && !list.includes(star)) list.push(star);
    for (const c of list) { if (!c || n >= MAX) continue; const x = X(xOf(c, p.axis)), yv = val(c), y = Y(yv); if (x > CW / 2 + .05 || yv < low()) continue;
      const own = c === mine, done = !p.running, want: [number, number, number] = c === star ? [H * 5.2, 0, 0] : own ? [H * 2.6, 0, .0] : front.has(c) ? [H * (done ? 1.5 : 1.7), 1, 0] : c.alive ? [H * 1.55, 0, 0] : [H * (done ? 1.05 : 1.15), 0, done ? .62 : .45];
      let s = states.get(c); if (!s) { s = { now: want, was: want, at: -9, born: c.round < 0 || own ? now : c.t / 1000 }; states.set(c, s); } else if (s.now.some((v, i) => v !== want[i])) { s.was = s.now; s.now = want; s.at = now; }
      const z = c === star || own || c.round < 0 ? .02 : layer(c.round), i = n++; items.push(c); placed.push([x, y, z]);
      aAt.setXYZW(i, x, y, z, s.born); aLook.setXYZW(i, ...s.now, s.at); aWas.setXYZW(i, ...s.was, 0); const h = Math.abs(Math.sin(xOf(c, p.axis) * 917.3 + yv * 12.99)) * 43758.5 % 1; aSeed.setXYZW(i, h, (h * 97.3) % 1 * (own ? 1 : .8), 0, 0); }
    for (const a of [aAt, aLook, aWas, aSeed]) a.needsUpdate = true; g.instanceCount = n;
    const ICE = new Color(.42, .68, 1.15), WHITE = new Color(1.05, 1.05, 1.08), lines: Line[] = p.fronts.map((f, i) => ({ id: i / Math.max(1, p.fronts.length), tag: 0, color: ICE, pts: f.pts.filter(q => X(q[0]) <= CW / 2 && q[1] > low()).flatMap(([a, b]) => [X(a), Y(b), layer(f.round)]) }));
    if (p.front.length) lines.push({ id: 1, tag: 1, color: WHITE, pts: p.front.filter(c => X(xOf(c, p.axis)) <= CW / 2 && val(c) > low()).flatMap(c => [X(xOf(c, p.axis)), Y(val(c)), .01]) }); fronts.set(lines);
    const y0 = -CH / 2 - .10, bars: Line[] = [{ id: 0, tag: 1, color: ICE, pts: [-CW / 2, y0, 0, CW / 2, y0, 0] }, { id: 0, tag: 1, color: ICE, pts: [-CW / 2, y0, 0, -CW / 2, CH / 2 + .15, 0] }]; for (let r = 0; r <= 12; r++) bars.push({ id: 0, tag: .22, color: ICE, pts: [-CW / 2, y0, -DEEP * r / 12, CW / 2, y0, -DEEP * r / 12] }); for (let i = 0; i <= 6; i++) bars.push({ id: 0, tag: .22, color: ICE, pts: [CW * (i / 6 - .5), y0, 0, CW * (i / 6 - .5), y0, -DEEP] }); for (const s of [-1, 1]) bars.push({ id: 0, tag: .22, color: ICE, pts: [CW / 2 * s, y0, -DEEP, CW / 2 * s, CH / 2 + .15, -DEEP] }); bars.push({ id: 0, tag: .22, color: ICE, pts: [-CW / 2, CH / 2 + .15, -DEEP, CW / 2, CH / 2 + .15, -DEEP] }); frame.set(bars);
    const w = p.marks.find(q => q.kind === 'white')?.c; if (w) at.tin.set(X(xOf(w, p.axis)), Y(val(w)), .02); tin.visible = !!w; has = { match: !!star, mine: !!mine && X(xOf(mine, p.axis)) < CW / 2 && Y(val(mine)) > -CH / 2 }; if (star) at.match.set(X(xOf(star, p.axis)), Y(val(star)), .02); if (mine) at.mine.set(X(xOf(mine, p.axis)), Y(val(mine)), .02);
    stage.wake(); };
  feeds.search.on(p => { if (stage.moment.still && p.running && pic?.round === p.round) return; if (p.cands.length < 2) states.clear(); pic = p; refresh(); });

  const P = new Vector3(), names = ['tin', 'match', 'mine', 'save', 'less', 'more', 'cool', 'round'], labels = names.map(name => ({ name, at: new Vector3(), on: false }));
  let still = 0; const shape = () => { const w = stage.moment.tall ? 2.55 : 4.7; if (w !== CW) { CW = w; refresh(); } };
  return { group, labels,
    /** `flat` 0 = layers in depth, 1 = one chart; `find` = the finding is told; `out` = everything leaves */
    update(flat: number, find: number, out: number) {
      uNow.value = calm() ? 1e6 : performance.now() / 1000; uGap.value = mix(1, .004, flat); fronts.mesh.scale.z = mix(1, .004, flat); frame.mesh.scale.z = mix(1, .004, flat); uShow.value = 1 - glide(0, .35, out); uAll.value = 1;
      const ok = !!pic?.match, k = ok ? find : 0, gone = 1 - glide(0, .3, out); tin.position.copy(at.tin); tin.scale.setScalar(Math.max(.001, mix(1, 1.25, find) * gone)); tin.rotation.y = .4 - flat * .3;
      arrow.visible = k > .01 && gone > .02; at.a.copy(at.tin).add(P.set(-.24, 0, .06)); at.b.copy(at.match).add(P.set(.24, 0, .06)); at.b.y = at.match.y; { const dx = at.match.x - at.tin.x, dy = at.match.y - at.tin.y, d = Math.hypot(dx, dy) || 1; at.a.copy(at.tin).add(P.set(dx / d * .26, dy / d * .26, .06)); at.b.copy(at.match).add(P.set(-dx / d * .24, -dy / d * .24, .06)); } const span = at.a.x > at.b.x ? at.a.distanceTo(at.b) : 0, len = span * k * gone; arrow.position.copy(at.a); arrow.rotation.z = Math.atan2(at.a.y - at.b.y, at.a.x - at.b.x); shaft.scale.y = Math.max(.001, len - .14); shaft.position.set(-Math.max(0, len - .14) / 2, 0, 0); tip.position.set(-len + .07, 0, 0); if (span < .3) arrow.visible = false;
      const set = (name: string, on: boolean, x: number, y: number, z = 0) => { const q = labels.find(l => l.name === name)!; q.on = on && gone > .5; group.localToWorld(q.at.set(x, y, z)); }, deep = pic && flat < .3, front = flat > .85, y0 = -CH / 2 - .10;
      set('tin', !!pic && tin.visible && (front || !!deep), at.tin.x, at.tin.y + .33); set('match', k > .6, at.match.x, at.match.y + .27); set('mine', front && has.mine, at.mine.x, at.mine.y - .17); set('save', k > .8, (at.a.x + at.b.x) / 2, (at.a.y + at.b.y) / 2 - .20); set('less', front || !!deep, -CW / 2, y0 - .13); set('more', front || !!deep, CW / 2, y0 - .13); set('cool', !!pic && (front || !!deep), mix(-CW / 2, -CW / 2 + .07, flat), mix(CH / 2 + .30, CH / 2 - .02, flat)); set('round', !!deep && !!pic?.running && pic.round > 0, CW / 2, y0 - .02);
      if (pic?.running || performance.now() - still < 900) { if (pic?.running) still = performance.now(); return true; } return false; },
    hover(x: number, y: number, camera: PerspectiveCamera) { if (!pic) return null; const m = stage.moment; let best = -1, d = 22; for (let i = 0; i < placed.length; i++) { group.localToWorld(P.set(placed[i][0], placed[i][1], placed[i][2] * uGap.value)).project(camera); const q = Math.hypot((P.x * .5 + .5) * m.w - x, (.5 - P.y * .5) * m.h - y); if (q < d) { d = q; best = i; } }
      if (best < 0) return null; group.localToWorld(P.set(placed[best][0], placed[best][1], placed[best][2] * uGap.value)).project(camera); return { text: [pic.describe(items[best])], x: (P.x * .5 + .5) * m.w, y: (.5 - P.y * .5) * m.h - 12 }; },
    resize(w: number, h: number) { shape(); fronts.uniforms.uView.value.set(w, h); frame.uniforms.uView.value.set(w, h); } };
}
