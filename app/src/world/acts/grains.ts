/** Inside the paint. The camera flies through the pockets of air between grains of eggshell. Taking the air out floods the pockets
 *  with clear binder from below: the white turns to glass and the light falls through. Units are micrometres. */
import { Color, DynamicDrawUsage, GLSL3, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, PerspectiveCamera, PlaneGeometry, Quaternion, Scene, ShaderMaterial, Vector3, Vector4, type BufferGeometry } from 'three';
import type { Store } from '../../store.ts';
import { airOf } from '../../core/types.ts';
import { grainKey } from '../../sections/light-photons.ts';
import { clamp, dress, env, glide, lin, lit, mix, NOISE, rng, seeded, track, PAPER } from '../kit.ts';
import { BOX, HERO, tunnel, type PackJob, type Packed } from '../pack.ts';
import PackWorker from '../pack.ts?worker';
import { Ribbons } from '../ribbon.ts';
import { egg } from '../shapes.ts';
import { shoot, type Act, type Stage } from '../stage.ts';

const TINTS = ['#f3ede2', '#e9e9ec', '#ffffff', '#cfe6dd', '#a8371c'].map(lin); // by filler id: calcite, barite, rutile, glass, iron
export async function grains(stage: Stage, st: Store): Promise<Act & { labels: { name: string; at: Vector3 }[] }> {
  const e = env(), u = e.uniforms, scene = new Scene(), camera = new PerspectiveCamera(52, 1, .04, 40), full = stage.tier === 'full', flat = u.uFlat.value as Vector4;
  (u.uSun.value as Vector3).set(-.12, .97, .2).normalize(); (u.uSunCol.value as Color).setRGB(3.3, 2.95, 2.4); for (const [k, v] of [['uZenith', '#eef1f8'], ['uMid', '#dfe5f2'], ['uHorizon', '#d5dcec'], ['uGroundCol', '#c4c6d6']]) (u[k].value as Color).set(v); u.uAmb.value = .78;
  const uFront = { value: -9 }, uWet = { value: 0 }, uShell = { value: new Color(1, 1, 1) };
  const GLASS = /* glsl */`float edge=.10*sin(vP.x*1.7+uTime*.6)+.08*sin(vP.z*2.3-uTime*.5), wet=1.-smoothstep(uFront+edge-.05,uFront+edge+.05,vP.y);
    if(wet>0.){ vec3 r=refract(-v,s.n,.93), m=reflect(-v,s.n); float f=.03+.97*pow(1.-max(dot(s.n,v),0.),4.); vec3 below=vec3(.60,.20,.085), above=vec3(1.05,.83,.55); vec3 through=mix(below,above,smoothstep(-.75,.65,r.y+vP.y*.05))*(.72+.28*s.ao); through*=mix(vec3(1.),s.albedo,.55); vec3 glass=mix(through,vec3(1.1,.95,.75)*(.35+.65*smoothstep(-.2,.9,m.y)),f)+vec3(1.6,1.2,.7)*pow(max(dot(reflect(-v,normalize(vN)),uSun),0.),60.); s.albedo=mix(s.albedo,vec3(.02),wet); s.emit+=glass*wet*.92; s.gloss*=1.-wet; }
    s.emit+=vec3(1.4,.95,.5)*exp(-abs(vP.y-uFront-edge)*24.)*step(.001,uWet)*step(uWet,.999)*.9;`;
  const grain = lit(e, { vars: 'in vec4 aOpen; in vec4 aKind; out vec4 vOpen; out vec3 vKind; out float vR;', decl: 'in vec4 vOpen; in vec3 vKind; in float vR; uniform float uFront, uWet; uniform vec3 uShell;', uniforms: { uFront, uWet, uShell },
    // chips of a broken crystal: a ball with a few flat cuts
    shape: /* glsl */`vOpen=aOpen; vKind=aKind.rgb; vec3 c=(M*vec4(0.,0.,0.,1.)).xyz; float R=length(p-c); vR=R; vec3 d=(p-c)/R; float cut=1.; for(int i=0;i<9;i++){ vec3 k=normalize(h33(vec3(aSeed.x*91.+float(i)*7.3,aSeed.y*57.,float(i)*3.1))*2.-1.); float q=dot(d,k); if(q>0.) cut=min(cut,(.58+.30*h11(aSeed.x*33.+float(i)*5.))/q); } cut*=.97+.06*vn3(d*3.+aSeed.x*30.); p=c+d*R*cut; vO=d;`,
    surface: /* glsl */`vec3 fl=normalize(cross(dFdx(vP),dFdy(vP))); if(dot(fl,v)<0.) fl=-fl; float near=smoothstep(6.,1.2,distance(vP,uEye)); s.n=normalize(mix(s.n,fl,.86));
      float g=fbm3(vO*5.+vSeed.x*30.), f=vn3(vO*19.+vSeed.y*9.); if(near>0.) s.n=bump(s.n,vP,(g*.10+f*.016)*near*vR,.8); s.albedo=vKind*uShell*(.90+.14*g+.05*f); float o=clamp(vOpen.w*.75+dot(vOpen.xyz,normalize(vN))*.62+.10,0.,1.); s.ao=mix(.05,1.,o*o*(3.-2.*o)); s.wrap=.35; s.gloss=.10; s.emit=vec3(.12,.12,.16)*(1.-s.ao)*.5; ${GLASS}` });
  let meshes: InstancedMesh[] = []; const make = (g: BufferGeometry, n: number) => { const m = new InstancedMesh(g, grain.material, n); m.instanceMatrix.setUsage(DynamicDrawUsage); for (const [k, d] of [['aSeed', 4], ['aOpen', 4], ['aKind', 4]] as const) g.setAttribute(k, new InstancedBufferAttribute(new Float32Array(n * d), d)); m.frustumCulled = false; dress(m, grain); scene.add(m); return m; };

  // the one grain that will turn into an egg
  const uMorph = { value: 0 }, hero = new Mesh(seeded(egg(56, 72), .37)), heroLook = lit(e, { decl: 'uniform float uFront, uWet, uMorph; uniform vec3 uShell;', vars: 'uniform float uMorph;', uniforms: { uFront, uWet, uShell, uMorph },
    shape: `vec3 c=(M*vec4(0.,0.,0.,1.)).xyz; vec3 d=normalize(o); float cut=1.; for(int i=0;i<6;i++){ vec3 k=normalize(h33(vec3(float(i)*7.3+2.,11.,float(i)*3.1))*2.-1.); float q=dot(d,k); if(q>0.) cut=min(cut,(.74+.16*h11(float(i)*5.))/q); } p=c+(p-c)*mix(cut,1.,uMorph); vO=o;`,
    surface: `vec3 fl=normalize(cross(dFdx(vP),dFdy(vP))); if(dot(fl,v)<0.) fl=-fl; s.n=normalize(mix(mix(s.n,fl,.5),s.n,uMorph)); float g=fbm3(vO*5.), f=vn3(vO*23.); s.n=bump(s.n,vP,(g*.05+f*.008)*(1.-uMorph*.9),.8); s.albedo=mix(vec3(.90,.84,.75)*uShell*(.9+.14*g),vec3(.80,.58,.40),uMorph*.0); s.ao=.72+.28*smoothstep(-.5,.4,vO.y); s.wrap=.35; s.gloss=.12; ${GLASS}` });
  hero.position.set(HERO[0], HERO[1], HERO[2]); hero.scale.setScalar(HERO[3] * 2.02); dress(hero, heroLook); scene.add(hero);

  // the resin as it rises
  const film = new Mesh(new PlaneGeometry(2 * BOX.x + 6, 24), new ShaderMaterial({ glslVersion: GLSL3, transparent: true, depthWrite: false, side: 2, uniforms: { ...u, uWet }, vertexShader: 'out vec3 vP; void main(){ vec4 p=modelMatrix*vec4(position,1.); vP=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }', fragmentShader: `in vec3 vP; out vec4 frag; uniform vec3 uEye; uniform float uTime, uWet; ${NOISE} void main(){ vec3 v=normalize(uEye-vP); float w=vn2(vP.xz*3.+uTime*.4); vec3 n=normalize(vec3(.12*(w-.5),1.,.12*(vn2(vP.zx*3.-uTime*.3)-.5))); float f=pow(1.-abs(dot(v,n)),3.); float a=(.16+.5*f)*smoothstep(0.,.04,uWet)*smoothstep(1.,.93,uWet)*exp(-distance(vP,uEye)*.10); frag=vec4(mix(vec3(.85,.42,.18),vec3(1.2,1.,.75),f),a); }` })); film.rotation.x = -Math.PI / 2; film.position.z = -4; film.renderOrder = 6; scene.add(film);

  // ---------- light
  const LIGHT = (dry: boolean) => `float wet=1.-smoothstep(uFront-.1,uFront+.1,P.y); float on=${dry ? '1.-wet' : 'wet'}; if(on<=0.) return 0.; float a=fract((s-uTime*1.7+id*31.)/7.5), ed=distance(P,uEye), far=exp(-ed*.14)*smoothstep(.55,1.7,ed); return uShow*on*far*(${dry ? '.42' : '.5'}+1.6*pow(a,9.)*smoothstep(1.,.97,a))*smoothstep(0.,.8,s)*smoothstep(len,len-1.2,s);`;
  const uShow = { value: 1 }, GOLD = new Color(1.5, .78, .03), rays = [true, false].map(dry => { const r = new Ribbons({ additive: false, decl: 'uniform float uFront, uShow; uniform vec3 uEye;', shared: { uTime: u.uTime, uEye: u.uEye }, uniforms: { uFront, uShow }, light: LIGHT(dry) }); r.uniforms.uWidth.value = dry ? .0085 : .012; r.uniforms.uGain.value = 1.; r.uniforms.uCap.value = 1; scene.add(r.mesh); return r; });

  // ---------- packing, in a worker; the newest recipe wins
  const worker = new PackWorker(); let key = '', busy = false, first: (() => void) | null = null; const ready = new Promise<void>(ok => { first = ok; });
  /** While the air is out the grains stay where they were: only the air has gone. */
  const wanted = () => { const r = st.recipe, air = airOf(r); return { r: air < .02 ? { ...r, air: null } : r, k: grainKey(air < .02 ? { ...r, air: null } : r) }; };
  const ask = () => { const w = wanted(); if (busy || w.k === key) return; key = w.k; busy = true; worker.postMessage({ id: 1, recipe: w.r, air: airOf(w.r), part: full ? 1 : .55 } satisfies PackJob); };
  worker.onmessage = (m: MessageEvent<Packed>) => { busy = false; place(m.data); first?.(); first = null; stage.wake(); ask(); }; worker.onerror = () => { busy = false; first?.(); };
  const M = new Matrix4(), Q = new Quaternion(), P = new Vector3(), Z = new Vector3(), AX = new Vector3();
  const place = (b: Packed) => { for (const m of meshes) { scene.remove(m); m.geometry.dispose(); m.dispose(); } const near: number[] = [], big: number[] = [], small: number[] = [], dust: number[] = [], r = rng(3); for (let i = 0; i < b.count; i++) { const s = b.inst[8 * i + 3], off = Math.hypot(b.inst[8 * i], b.inst[8 * i + 1]); (s > .24 ? off - s < 1.1 ? near : off < 4.5 ? big : small : off > 2.2 || s < .08 ? dust : small).push(i); } // the camera flies down the middle, so only the grains beside its path need a fine surface
    const sets = ([[near, full ? 7 : 4], [big, full ? 3 : 2], [small, full ? 2 : 1], [dust, 1]] as [number[], number][]).filter(q => q[0].length); meshes = sets.map(([ids, detail]) => { const m = make(new IcosahedronGeometry(1, detail), ids.length), S = m.geometry.getAttribute('aSeed') as InstancedBufferAttribute, O = m.geometry.getAttribute('aOpen') as InstancedBufferAttribute, K = m.geometry.getAttribute('aKind') as InstancedBufferAttribute; ids.forEach((i, j) => { const q = b.inst.subarray(8 * i, 8 * i + 8); AX.set(r() - .5, r() - .5, r() - .5).normalize(); Q.setFromAxisAngle(AX, r() * 6.28); m.setMatrixAt(j, M.compose(P.set(q[0], q[1], q[2]), Q, Z.setScalar(q[3]))); S.setXYZW(j, q[5], q[6], 0, 0); O.setXYZW(j, b.open[3 * i], b.open[3 * i + 1], b.open[3 * i + 2], q[7]); const c = TINTS[q[4]] ?? TINTS[0], v = .93 + .12 * q[6]; K.setXYZW(j, c.r * v, c.g * v, c.b * v, 1); }); return m; });
    [b.dry.slice(0, 17), b.wet].forEach((l, i) => rays[i].set(l.map((pts, k) => ({ pts, color: GOLD, id: (k * .618) % 1, tag: 0 })))); e.sun.dirty = true; };
  st.on('recipe', () => window.setTimeout(ask, 60)); ask(); await ready;
  const stain = () => { const k = clamp((Math.log10(st.recipe.impurityK) + 6.2) / 2); uShell.value.setRGB(1, 1 - .20 * k, 1 - .38 * k); stage.wake(); }; st.on('recipe', stain); stain(); st.on('film', () => stage.wake());

  // ---------- the shot, page time 3 to 4
  let wet = airOf(st.recipe) < .02 ? 1 : 0; const fly = track([[3, 5.6], [3.12, 3.9], [3.62, 1.55], [3.76, 1.2], [3.92, -1.9], [4, -1.9]]), out: number[] = [], A = new Vector3(), B = new Vector3(), D = new Vector3(), labels = ['grain', 'air'].map(name => ({ name, at: new Vector3() })), night = () => st.scene.w.sun <= 0;
  scene.background = PAPER.clone(); const amber = lin('#a5532a'), paper = PAPER;
  return { scene, camera, env: e, labels, alive: () => true,
    resize(m) { for (const r of rays) r.uniforms.uView.value.set(m.w, m.h); },
    update(m, L) {
      const goal = airOf(st.recipe) < .02 ? 1 : 0, step = m.dt / 2.4; wet = stage.manual || m.still ? goal : wet < goal ? Math.min(goal, wet + step) : Math.max(goal, wet - step); const poured = glide(3.40, 3.56, m.T) * (1 - glide(3.72, 3.82, m.T)), w = Math.max(glide(0, 1, wet), poured); uWet.value = w; uFront.value = mix(BOX.y0 - .3, BOX.y1 + .4, w); film.position.y = uFront.value; film.visible = w > 0 && w < 1; stage.floodedBy = w;
      flat.set(mix(paper.r, amber.r, w), mix(paper.g, amber.g, w), mix(paper.b, amber.b, w), 1); u.uFog.value = mix(.088, .07, w);
      const t = m.T, z = fly(t, out)[0], q = tunnel(z), a = tunnel(z - 2.6), late = glide(3.76, 3.94, t); A.set(q[0], q[1], q[2]); B.set(a[0], a[1], a[2]); A.x += (m.mx * .16 + Math.sin(m.clock * .23) * .05) * (1 - late); A.y += (-m.my * .10 + Math.sin(m.clock * .19) * .04) * (1 - late); D.set(HERO[0], HERO[1], HERO[2]); B.lerp(D, late); A.lerp(P.set(0, .02, HERO[2] + 3.6), late);
      shoot(camera, m, A, B, mix(m.tall ? 68 : 52, 30, late), 0, m.tall ? .06 * (1 - late) : 0, Math.sin(z * .3) * .08 * (1 - late)); uMorph.value = glide(3.84, 3.98, t); hero.rotation.set(0, 0, mix(.5, 0, uMorph.value));
      u.uFog.value *= mix(1, 1.0, late); if (late > 0) { flat.x = mix(flat.x, paper.r, glide(3.84, 3.97, t)); flat.y = mix(flat.y, paper.g, glide(3.84, 3.97, t)); flat.z = mix(flat.z, paper.b, glide(3.84, 3.97, t)); u.uFog.value = mix(u.uFog.value, .0, glide(3.93, 4, t)); const lone = 1 - glide(3.86, 3.98, t); for (const g of meshes) g.visible = lone > .02; }  else for (const g of meshes) g.visible = true;
      (scene.background as Color).setRGB(flat.x, flat.y, flat.z);
      uShow.value = night() ? 0 : (1 - glide(3.82, 3.90, t)); e.sun.aimIfNeeded([0, 0, -2.5, 8.6], u.uSun.value); if (wet !== goal) stage.wake();
      labels[0].at.set(HERO[0] + .6, HERO[1] - .5, HERO[2]); labels[1].at.set(B.x, B.y, B.z);
      L.exposure = (night() ? .72 : 1) * mix(mix(full ? 1.13 : 1.02, .66, w), 1, late); L.glow = .45; L.focus = late > 0 ? mix(2.6, 3.4, late) : 2.6; L.blur = full ? .55 * (1 - late) : 0; L.vignette = mix(.12, .32, w) * (1 - late); L.wordAt = .8; L.metres = 10 ** mix(mix(-4.6, mix(-5.3, -5.7, late), glide(2.98, 3.08, t)), -1.07, glide(3.88, 4, t)); L.veil.copy(PAPER); L.veilBy = .12 * (1 - glide(3, 3.06, t));
    } };
}
