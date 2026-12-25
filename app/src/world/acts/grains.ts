/** Inside the paint. The camera flies through the pockets of air between grains of eggshell. Taking the air out floods the pockets
 *  with clear binder from below: the white turns to glass and the light falls through. Units are micrometres. */
import { Color, DynamicDrawUsage, GLSL3, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, PerspectiveCamera, PlaneGeometry, Quaternion, Scene, ShaderMaterial, Vector3, Vector4, type BufferGeometry } from 'three';
import type { Store } from '../../store.ts';
import { airOf } from '../../core/types.ts';
import { grainKey } from '../../sections/light-photons.ts';
import { clamp, dress, env, glide, lin, lit, mix, NOISE, rng, seeded, track, PAPER, WHITE } from '../kit.ts';
import { BOX, HERO, tunnel, type PackJob, type Packed } from '../pack.ts';
import PackWorker from '../pack.ts?worker';
import { Ribbons } from '../ribbon.ts';
import { egg, EGGSHELL } from '../shapes.ts';
import { eggLens, shoot, type Act, type Stage } from '../stage.ts';

const TINTS = ['#f8f5ef', '#eeeef1', '#ffffff', '#cfe6dd', '#a8371c'].map(lin); // by filler id: calcite, barite, rutile, glass, iron
export async function grains(stage: Stage, st: Store): Promise<Act & { labels: { name: string; at: Vector3 }[] }> {
  const e = env(), u = e.uniforms, scene = new Scene(), camera = new PerspectiveCamera(52, 1, .04, 40), full = stage.tier === 'full', flat = u.uFlat.value as Vector4;
  (u.uSun.value as Vector3).set(-.12, .97, .2).normalize(); (u.uSunCol.value as Color).setRGB(3.05, 2.92, 2.66); for (const [k, v] of [['uZenith', '#eef1f8'], ['uMid', '#dfe5f2'], ['uHorizon', '#cfdaf0'], ['uGroundCol', '#cfdbf0']]) (u[k].value as Color).set(v); u.uAmb.value = .84;
  const uFront = { value: -9 }, uWet = { value: 0 }, uShell = { value: new Color(1, 1, 1) }, /** the pocket of air that carries the name */ uGap = { value: new Vector4(0, 0, 0, 0) };
  /** Clear binder and the grains in it, as glass: you look straight through to the roof tile below, warm where the light lands on it. */
  const FLOOR = -1.7, LAND = 10, uLand = { value: Array.from({ length: LAND }, () => new Vector3(0, 0, 0)) }, /** 0 at night, when no light lands */ uNoon = { value: 1 };
  const THROUGH = /* glsl */`uniform vec3 uLand[${LAND}]; uniform float uNoon;
    vec3 through(vec3 p, vec3 d){ vec3 c=mix(vec3(.56,.76,1.02),vec3(.98,1.05,1.12),smoothstep(-.35,.5,d.y)); if(d.y>-.02) return c; float t=max(0.,(${FLOOR.toFixed(1)}-p.y)/d.y); vec2 q=p.xz+d.xz*t; float far=1.-smoothstep(5.5,10.5,length(q-uEye.xz));
      float g=fbm3(vec3(q.x*1.4,0.,q.y*1.4)), h=vn2(q*9.); vec3 clay=mix(vec3(.60,.21,.09),vec3(.86,.41,.22),clamp(g*1.6-.25,0.,1.))*(.90+.18*h); float hot=0.; for(int i=0;i<${LAND};i++){ vec2 e=q-uLand[i].xy; hot+=uLand[i].z*exp(-dot(e,e)*5.5); } clay=mix(clay,vec3(1.42,.20,.42),min(hot,1.)*.82*uNoon); return mix(c,clay,far); }`;
  const GLASS = /* glsl */`float edge=.10*sin(vP.x*1.7+uTime*.6)+.08*sin(vP.z*2.3-uTime*.5), wet=1.-smoothstep(uFront+edge-.05,uFront+edge+.05,vP.y);
    if(wet>0.){ vec3 b=normalize(vN); vec3 r=refract(-v,b,.965); float rim=pow(1.-max(dot(b,v),0.),5.); vec3 glass=through(vP,r)*mix(vec3(1.),s.albedo,.15); glass=mix(glass,vec3(1.04,1.10,1.18),rim*.30); glass+=vec3(.12)*pow(max(dot(reflect(-v,b),uSun),0.),60.); s.albedo=mix(s.albedo,vec3(0.),wet); s.emit=mix(s.emit,glass,wet); s.gloss*=1.-wet; }
    s.emit+=vec3(.35,.62,1.)*exp(-abs(vP.y-uFront-edge)*24.)*step(.001,uWet)*step(uWet,.999)*.8;`;
  const grain = lit(e, { vars: 'uniform float uWet; in vec4 aOpen; in vec4 aKind; out vec4 vOpen; out vec3 vKind; out float vR;', decl: `uniform vec4 uGap; in vec4 vOpen; in vec3 vKind; in float vR; uniform float uFront, uWet; uniform vec3 uShell; ${THROUGH}`, uniforms: { uFront, uWet, uShell, uLand, uNoon, uGap },
    // chips of a broken crystal: a ball with a few flat cuts
    shape: /* glsl */`vOpen=aOpen; vKind=aKind.rgb; vec3 c=(M*vec4(0.,0.,0.,1.)).xyz; float R=length(p-c); vR=R; vec3 d=(p-c)/R; float cut=1.; for(int i=0;i<9;i++){ vec3 k=normalize(h33(vec3(aSeed.x*91.+float(i)*7.3,aSeed.y*57.,float(i)*3.1))*2.-1.); float q=dot(d,k); if(q>0.) cut=min(cut,(.58+.30*h11(aSeed.x*33.+float(i)*5.))/q); } cut*=.97+.06*vn3(d*3.+aSeed.x*30.); p=c+d*R*cut; { float low=(1.-smoothstep(${(FLOOR + .25).toFixed(2)},${(FLOOR + .85).toFixed(2)},c.y-R*.6))*uWet; p=mix(p,c,low); } vO=d;`,
    surface: /* glsl */`vec3 fl=normalize(cross(dFdx(vP),dFdy(vP))); if(dot(fl,v)<0.) fl=-fl; float near=smoothstep(6.,1.2,distance(vP,uEye)); s.n=normalize(mix(s.n,fl,.86));
      float g=fbm3(vO*5.+vSeed.x*30.), f=vn3(vO*19.+vSeed.y*9.); if(near>0.) s.n=bump(s.n,vP,(g*.10+f*.016)*near*vR,.8); s.albedo=vKind*uShell*(.90+.14*g+.05*f); float o=clamp(vOpen.w*.75+dot(vOpen.xyz,normalize(vN))*.62+.10,0.,1.); s.ao=mix(.10,1.,o*o*(3.-2.*o)); s.wrap=.45; s.gloss=.08; { float sh=1.-s.ao; s.albedo*=mix(vec3(1.),vec3(.42,.62,1.),sh*.8); s.emit=vec3(.05,.25,.86)*sh*sh*.62; vec3 gp=vP-uGap.xyz; float nearGap=exp(-dot(gp,gp)*uGap.w); s.emit+=vec3(.05,.42,1.15)*nearGap*(.35+.65*sh)*step(.01,uGap.w); s.albedo*=1.-.55*nearGap*step(.01,uGap.w); } ${GLASS}` });
  let meshes: InstancedMesh[] = []; const make = (g: BufferGeometry, n: number) => { const m = new InstancedMesh(g, grain.material, n); m.instanceMatrix.setUsage(DynamicDrawUsage); for (const [k, d] of [['aSeed', 4], ['aOpen', 4], ['aKind', 4]] as const) g.setAttribute(k, new InstancedBufferAttribute(new Float32Array(n * d), d)); m.frustumCulled = false; dress(m, grain); return m; };

  // the one grain that will turn into an egg
  const uMorph = { value: 0 }, heroFog = { value: 0 }, hero = new Mesh(seeded(egg(56, 72), .37)), heroLook = lit(e, { decl: `uniform float uFront, uWet, uMorph, uBare; uniform vec3 uShell; ${THROUGH}`, vars: 'uniform float uMorph;', uniforms: { uFront, uWet, uShell, uMorph, uBare: { value: 0 }, uLand, uNoon, uFog: heroFog, uShadowOn: { value: 0 } },
    shape: `vec3 c=(M*vec4(0.,0.,0.,1.)).xyz; vec3 d=normalize(o); float cut=1.; for(int i=0;i<6;i++){ vec3 k=normalize(h33(vec3(float(i)*7.3+2.,11.,float(i)*3.1))*2.-1.); float q=dot(d,k); if(q>0.) cut=min(cut,(.74+.16*h11(float(i)*5.))/q); } p=c+(p-c)*mix(cut,1.,uMorph); vO=o;`,
    surface: `vec3 fl=normalize(cross(dFdx(vP),dFdy(vP))); if(dot(fl,v)<0.) fl=-fl; s.n=normalize(mix(mix(s.n,fl,.5),s.n,uMorph)); float g=fbm3(vO*5.), f=vn3(vO*23.); s.n=bump(s.n,vP,(g*.05+f*.008)*(1.-uMorph*.9),.8); s.albedo=vec3(.80,.78,.74)*uShell*(.92+.12*g); s.ao=.80+.20*smoothstep(-.5,.4,vO.y); s.wrap=.2; s.emit=vec3(.10,.10,.11); s.gloss=.12; if(uMorph>0.){ vec3 plain=s.albedo; ${EGGSHELL} s.albedo=mix(plain,s.albedo,uMorph); s.emit*=1.-uMorph; s.wrap=mix(.2,.75,uMorph); s.ao=mix(s.ao,.72+.28*smoothstep(-.5,.4,vO.y),uMorph); } ${GLASS}` });
  hero.position.set(HERO[0], HERO[1], HERO[2]); hero.scale.setScalar(HERO[3] * 2.02); dress(hero, heroLook); scene.add(hero);

  // the resin as it rises
  const film = new Mesh(new PlaneGeometry(2 * BOX.x + 6, 24), new ShaderMaterial({ glslVersion: GLSL3, transparent: true, depthWrite: false, side: 2, uniforms: { ...u, uWet }, vertexShader: 'out vec3 vP; void main(){ vec4 p=modelMatrix*vec4(position,1.); vP=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }', fragmentShader: `in vec3 vP; out vec4 frag; uniform vec3 uEye; uniform float uTime, uWet; ${NOISE} void main(){ vec3 v=normalize(uEye-vP); float w=vn2(vP.xz*3.+uTime*.4); vec3 n=normalize(vec3(.12*(w-.5),1.,.12*(vn2(vP.zx*3.-uTime*.3)-.5))); float f=pow(1.-abs(dot(v,n)),3.); float a=(.16+.5*f)*smoothstep(0.,.04,uWet)*smoothstep(1.,.93,uWet)*exp(-distance(vP,uEye)*.10); frag=vec4(mix(vec3(.45,.70,1.),vec3(1.1,1.15,1.2),f),a); }` })); film.rotation.x = -Math.PI / 2; film.position.z = -4; film.renderOrder = 6; scene.add(film);

  // the roof tile under the paint: seen only when the paint is clear, warm where the light lands
  const tileLook = lit(e, { cast: false, decl: THROUGH, uniforms: { uLand, uNoon }, surface: 's.albedo=vec3(0.); s.emit=through(vP+v*.01,-v);' });
  const tile = new Mesh(seeded(new PlaneGeometry(2 * BOX.x + 10, 26))); tile.rotation.x = -Math.PI / 2; tile.position.set(0, FLOOR, -5); dress(tile, tileLook); scene.add(tile);

  // ---------- light
  const LIGHT = (dry: boolean, star = false) => `float wet=1.-smoothstep(uFront-.1,uFront+.1,P.y); float on=${dry ? '1.-wet' : 'wet'}; if(on<=0.) return 0.; float a=fract((s-uTime*1.7+id*31.)/7.5), ed=distance(P,uEye), far=${star ? '1.' : 'exp(-ed*.14)'}*smoothstep(.55,1.7,ed); return uShow*on*far*smoothstep(uQuiet+.02,uQuiet-.09,gl_FragCoord.y/uTall)*(${star ? '1.' : (dry ? '.30' : '.80') + '+1.6*pow(a,9.)*smoothstep(1.,.97,a)'})*smoothstep(0.,.8,s)*smoothstep(len,len-${dry ? '1.2' : '.1'},s);`;
  const uShow = { value: 1 }, uQuiet = { value: 1 }, uTall = { value: 1 }, GOLD = new Color(1.5, .78, .03), DEEP = new Color(1.12, .46, 0), rays = [[true, .010], [false, .026], [true, .036]].map(([dry, wide], n) => { const r = new Ribbons({ additive: false, decl: 'uniform float uFront, uShow, uQuiet, uTall; uniform vec3 uEye;', shared: { uTime: u.uTime, uEye: u.uEye }, uniforms: { uFront, uShow, uQuiet, uTall }, light: LIGHT(!!dry, n === 2) }); r.uniforms.uWidth.value = +wide * (n === 2 && stage.moment.tall ? .62 : 1); r.uniforms.uGain.value = 1.; r.uniforms.uCap.value = 1; if (!dry) r.mesh.material.depthTest = false; /* seen through the clear grains in front */ scene.add(r.mesh); return r; });

  // ---------- packing, in a worker; the newest recipe wins
  const worker = new PackWorker(); let key = '', busy = false, first: (() => void) | null = null; const ready = new Promise<void>(ok => { first = ok; });
  /** While the air is out the grains stay where they were: only the air has gone. */
  const wanted = () => { const r = st.recipe, air = airOf(r); return { r: air < .02 ? { ...r, air: null } : r, k: grainKey(air < .02 ? { ...r, air: null } : r) }; };
  const ask = () => { const w = wanted(); if (busy || w.k === key) return; key = w.k; busy = true; worker.postMessage({ id: 1, recipe: w.r, air: airOf(w.r), part: full ? 1 : .55 } satisfies PackJob); };
  worker.onmessage = (m: MessageEvent<Packed>) => void place(m.data).then(() => { busy = false; first?.(); first = null; stage.wake(); ask(); }); worker.onerror = () => { busy = false; first?.(); };
  /** Light in clear binder: most of it falls straight to the tile and warms it, and some of it turns back on the way. */
  const falls = () => { const r = rng(11), out: Float32Array[] = []; let land = 0; for (let i = 0; i < 15; i++) { const x = ((i * .618) % 1 - .5) * (stage.moment.tall ? 3.6 : 8), z = -4.4 + 3.2 * ((i * .382) % 1), back = i % 3 === 2, foot = back ? mix(-1, .6, r()) : FLOOR, p = [x - .10 * (BOX.y1 - foot), BOX.y1, z]; for (let y = 2.4; y > foot + .8; y -= 1.8) p.push(x - .10 * (y - foot) + (r() - .5) * .10, y, z + (r() - .5) * .10); p.push(x, foot, z); if (back) p.push(x + (r() - .5) * 2.6, BOX.y1, z + .4); else if (land < LAND) uLand.value[land++].set(x, z, 1); out.push(Float32Array.from(p)); } return out; };
  const M = new Matrix4(), Q = new Quaternion(), P = new Vector3(), Z = new Vector3(), AX = new Vector3();
  let packed: Packed | null = null, named = false; const pause = () => new Promise<void>(ok => setTimeout(ok));
  /** Builds the meshes a few hundred grains at a time, so that the page keeps scrolling, and then swaps them in at once. */
  const place = async (b: Packed) => {
    const near: number[] = [], big: number[] = [], small: number[] = [], dust: number[] = [], r = rng(3); for (let i = 0; i < b.count; i++) { const s = b.inst[8 * i + 3], off = Math.hypot(b.inst[8 * i], b.inst[8 * i + 1]); (s > .24 ? off - s < 1.1 ? near : off < 4.5 ? big : small : off > 2.2 || s < .08 ? dust : small).push(i); } // the camera flies down the middle, so only the grains beside its path need a fine surface
    const sets = ([[near, full ? 5 : 4], [big, 2], [small, 1], [dust, full ? 1 : 0]] as [number[], number][]).filter(q => q[0].length), fresh: InstancedMesh[] = [];
    for (const [ids, detail] of sets) { const m = make(new IcosahedronGeometry(1, detail), ids.length), S = m.geometry.getAttribute('aSeed') as InstancedBufferAttribute, O = m.geometry.getAttribute('aOpen') as InstancedBufferAttribute, K = m.geometry.getAttribute('aKind') as InstancedBufferAttribute;
      for (let j = 0; j < ids.length; j++) { if (j % 1500 === 1499) await pause(); const i = ids[j], q = b.inst.subarray(8 * i, 8 * i + 8); AX.set(r() - .5, r() - .5, r() - .5).normalize(); Q.setFromAxisAngle(AX, r() * 6.28); m.setMatrixAt(j, M.compose(P.set(q[0], q[1], q[2]), Q, Z.setScalar(q[3]))); S.setXYZW(j, q[5], q[6], 0, 0); O.setXYZW(j, b.open[3 * i], b.open[3 * i + 1], b.open[3 * i + 2], q[7]); const c = TINTS[q[4]] ?? TINTS[0], v = .93 + .12 * q[6]; K.setXYZW(j, c.r * v, c.g * v, c.b * v, 1); }
      fresh.push(m); await pause(); }
    for (const m of meshes) { scene.remove(m); m.geometry.dispose(); m.dispose(); } meshes = fresh; for (const m of fresh) scene.add(m); packed = b; named = false;
    [b.dry.slice(0, 17), falls(), []].forEach((l, i) => lines(i, l)); e.sun.dirty = true; };
  const lines = (i: number, l: Float32Array[]) => rays[i].set(l.map((pts, k) => ({ pts, color: i === 2 ? DEEP : GOLD, id: (k * .618) % 1, tag: 0 })));
  st.on('recipe', () => window.setTimeout(ask, 60)); ask(); await ready;
  const stain = () => { const k = clamp((Math.log10(st.recipe.impurityK) + 6.2) / 2); uShell.value.setRGB(1, 1 - .20 * k, 1 - .38 * k); stage.wake(); }; st.on('recipe', stain); stain(); st.on('film', () => stage.wake());

  // ---------- the shot, page time 3 to 4
  let wet = airOf(st.recipe) < .02 ? 1 : 0; const fly = track([[3, 5.6], [3.14, 3.7], [3.38, 3.05], [3.60, 1.6], [3.76, 1.3], [4, 1.0]]), out: number[] = [], A = new Vector3(), B = new Vector3(), D = new Vector3(), labels = ['grain', 'air', 'binder', 'warm'].map(name => ({ name, at: new Vector3(), on: true })), night = () => st.scene.w.sun <= 0;
  /** Picks one clear grain and one open gap near the middle of the first view, for the two names. */
  const name = (m: { aspect: number; tall: boolean; h: number }) => {
    named = true; const c = new PerspectiveCamera(m.tall ? 68 : 52, m.aspect, .04, 40), z = fly(3.27, [])[0], q = tunnel(z), a = tunnel(z - 2.6), I = packed!.inst, top = 1 - 2 * stage.room(3.27)[0]; shoot(c, stage.moment, new Vector3(...q), new Vector3(...a), c.fov, 0, (m.tall ? .06 : 0) + 1 - stage.room(3.27)[1], Math.sin(z * .3) * .08);
    const eye_ = c.position, seen: { i: number; d: number; r: number; x: number; y: number }[] = []; for (let i = 0; i < packed!.count; i++) { P.set(I[8 * i], I[8 * i + 1], I[8 * i + 2]); const d = P.distanceTo(eye_); P.project(c); if (P.z < 1 && d < 7) seen.push({ i, d, r: I[8 * i + 3], x: P.x, y: P.y }); }
    const hides = (x: number, y: number, d: number, skip = -1) => { let n = 0; D.set(x, y, .5).unproject(c).sub(eye_).normalize(); for (const g of seen) { if (g.i === skip || g.d > d) continue; A.set(I[8 * g.i], I[8 * g.i + 1], I[8 * g.i + 2]).sub(eye_); const k = A.dot(D); if (Math.sqrt(Math.max(0, A.lengthSq() - k * k)) < g.r) n++; } return n; };
    let best = 0; for (const g of seen) { const size = g.r / g.d; if (g.x > (m.tall ? .1 : -.1) || g.x < -.62 || g.y > top - .35 || g.y < -.72 || size < best || size > .32 || g.d < 1 || hides(g.x, g.y, g.d - g.r, g.i)) continue; best = size; labels[0].at.set(I[8 * g.i], I[8 * g.i + 1], I[8 * g.i + 2]); }
    // one path of light stands out: one that turns in full view. The pocket of air is the open space in its bend
    let score = 0, star = -1; const seg = (p: Float32Array, j: number, k: number) => { P.set(p[3 * j], p[3 * j + 1], p[3 * j + 2]).project(c); const x = P.x, y = P.y; P.set(p[3 * k], p[3 * k + 1], p[3 * k + 2]).project(c); return P.z < 1 ? Math.min(.9, Math.hypot((x - P.x) * m.aspect, y - P.y)) : 0; };
    packed!.dry.forEach((p, l) => { for (let j = 1; j + 1 < p.length / 3; j++) { D.set(p[3 * j], p[3 * j + 1], p[3 * j + 2]); A.set(p[3 * j - 3], p[3 * j - 2], p[3 * j - 1]).sub(D).normalize(); B.set(p[3 * j + 3], p[3 * j + 4], p[3 * j + 5]).sub(D).normalize(); if (A.dot(B) < -.9) continue; const d = D.distanceTo(eye_); P.copy(D).project(c); if (P.z >= 1 || d < 1.6 || d > 5.5 || P.x < -.3 || P.x > (m.tall ? .25 : .45) || P.y > top - .3 || P.y < -.66) continue; const x = P.x, y = P.y, v = 3 / (1 + d) * (Math.min(.5, seg(p, j, j - 1)) + Math.min(.5, seg(p, j, j + 1))) * (1.3 - Math.abs(x)); if (v <= score || hides(x, y, d - .12)) continue; const V = D.clone(), clear = [j - 1, j + 1].flatMap(o => [.25, .5].map(k => { P.set(p[3 * o], p[3 * o + 1], p[3 * o + 2]).lerp(V, 1 - k); const far = P.distanceTo(eye_); P.project(c); return P.z < 1 && Math.abs(P.x) < .9 && P.y > -.9 && P.y < top && !hides(P.x, P.y, far - .1); })).filter(Boolean).length; if (v * (.15 + clear * .25) > score) { score = v * (.15 + clear * .25); star = l; labels[1].at.copy(V).lerp(P.set(p[3 * j - 3] + p[3 * j + 3], p[3 * j - 2] + p[3 * j + 4], p[3 * j - 1] + p[3 * j + 5]).multiplyScalar(.5), .3); } } });
    if (star >= 0) { lines(2, [packed!.dry[star]]); lines(0, packed!.dry.filter((_, l) => l !== star).slice(0, 12)); const q = labels[1].at; uGap.value.set(q.x, q.y, q.z, 5.5); }
    // without air: a spot of warm tile, and the clear binder above it, as the camera sees them then
    { const z2 = fly(3.66, [])[0], q2 = tunnel(z2), a2 = tunnel(z2 - 2.6); shoot(c, stage.moment, A.set(q2[0], q2[1], q2[2]), B.set(a2[0], a2[1], a2[2]), c.fov, 0, (m.tall ? .06 : 0) + 1 - stage.room(3.66)[1], Math.sin(z2 * .3) * .08); let far = 9; for (const l of uLand.value) { P.set(l.x, FLOOR, l.y).project(c); const off = Math.abs(P.x + .15); if (l.z < 9 && P.z < 1 && P.y > -.9 && P.x < .3 && off < far) { far = off; labels[3].at.set(l.x, FLOOR, l.y); } } labels[2].at.set(m.tall ? 0 : .30, -.12, .5).unproject(c).sub(c.position).normalize().multiplyScalar(4).add(c.position); }
  };
  scene.background = PAPER.clone(); const clear = lin('#cfe3fa'), paper = PAPER;
  return { scene, camera, env: e, labels, alive: () => true,
    resize(m) { for (const r of rays) r.uniforms.uView.value.set(m.w, m.h); },
    update(m, L) {
      const goal = airOf(st.recipe) < .02 ? 1 : 0, step = m.dt / 2.4; wet = stage.manual || m.still ? goal : wet < goal ? Math.min(goal, wet + step) : Math.max(goal, wet - step); const poured = glide(3.40, 3.56, m.T) * (1 - glide(3.72, 3.82, m.T)), w = Math.max(glide(0, 1, wet), poured); uWet.value = w; uFront.value = mix(BOX.y0 - .3, BOX.y1 + .4, w); film.position.y = uFront.value; film.visible = w > 0 && w < 1; stage.floodedBy = w;
      flat.set(mix(paper.r, clear.r, w), mix(paper.g, clear.g, w), mix(paper.b, clear.b, w), 1); u.uFog.value = mix(.088, .045, w);
      const t = m.T, z = fly(t, out)[0], q = tunnel(z), a = tunnel(z - 2.6), late = glide(3.80, 3.985, t); A.set(q[0], q[1], q[2]); B.set(a[0], a[1], a[2]); A.x += (m.mx * .16 + Math.sin(m.clock * .23) * .05) * (1 - late); A.y += (-m.my * .10 + Math.sin(m.clock * .19) * .04) * (1 - late); D.set(HERO[0], HERO[1], HERO[2]); B.lerp(D, late); A.lerp(P.set(0, .02, HERO[2] + 5.6), late);
      shoot(camera, m, A, B, mix(m.tall ? 68 : 52, eggLens(m), late), 0, ((m.tall ? .06 : 0) + 1 - stage.room(t)[1]) * (1 - late), Math.sin(z * .3) * .08 * (1 - late)); const shell = st.recipe.fillers.some(f => f.id === 'calcite' && f.share > 0); uMorph.value = shell ? glide(3.875, 3.985, t) : 0; hero.rotation.set(0, 0, mix(.5, 0, uMorph.value));
      // the last grain stays while all the others melt into the white of the page
      heroFog.value = shell ? mix(u.uFog.value, 0, late) : mix(u.uFog.value, 4, glide(3.93, 4, t) ** 3); if (late > 0) { const lone = glide(3.86, 3.985, t); u.uFog.value = mix(u.uFog.value, 4, lone * lone * lone); flat.x = mix(flat.x, WHITE.r, late); flat.y = mix(flat.y, WHITE.g, late); flat.z = mix(flat.z, WHITE.b, late); } for (const g of meshes) g.visible = t < 3.984 || !shell;
      (scene.background as Color).setRGB(flat.x, flat.y, flat.z);
      uQuiet.value = 1 - stage.room(t)[0]; uTall.value = stage.pixels.y; // no ray crosses the words
      uNoon.value = night() ? 0 : 1; uShow.value = night() ? 0 : (1 - glide(3.80, 3.86, t)); e.sun.aimIfNeeded([0, 0, -2.5, 8.6], u.uSun.value); if (wet !== goal) stage.wake();
      if (!named && packed && t > 3.02 && t < 3.8) name(m); labels[0].on = labels[1].on = named && w < .02; labels[2].on = labels[3].on = named && w > .95; if (night()) labels[3].on = false; tile.visible = w > .02; if (w > .02 && w < 1) e.sun.dirty = true;
      L.exposure = (night() ? .72 : 1) * mix(mix(full ? 1.13 : 1.04, 1, w), 1, late); L.glow = .4 * (1 - glide(3.70, 3.80, t)); L.focus = late > 0 ? mix(2.6, 3.4, late) : 2.6; L.blur = full ? .55 * (1 - late) : 0; L.vignette = 0; L.veil.copy(PAPER); L.veilBy = .12 * (1 - glide(3, 3.06, t));
    } };
}
