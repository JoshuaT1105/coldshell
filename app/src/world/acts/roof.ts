/** The roof under a clear blue sky, and then a square of it coming apart: boards, clay, paint, and the sky with its gap, each floating
 *  free of the next. One scene in metres. The square in the middle is the same tiles as everywhere else, lifted out. */
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, Group, Matrix4, Mesh, PerspectiveCamera, Quaternion, Scene, Vector3, Vector4, type InstancedMesh } from 'three';
import type { Store } from '../../store.ts';
import { heat, hundred, type Heat } from '../../sections/light-photons.ts';
import { openness, readSky, type SkyTable } from '../../sections/spectrum-physics.ts';
import { NS } from '../../core/types.ts';
import { backdrop, clamp, dome, dress, env, glide, lin, lit, mix, rng, seeded, track, v3, PAPER } from '../kit.ts';
import { Ribbons, type Line } from '../ribbon.ts';
import { barrel, crowd, gable, TILE } from '../shapes.ts';
import { fit as stand, shoot, type Act, type Stage } from '../stage.ts';
import { skySlab } from './sky-slab.ts';

const ROWS = 14, DECK = .062;
export async function roof(stage: Stage, st: Store): Promise<Act & { labels: { name: string; at: Vector3 }[] }> {
  const e = env(), scene = new Scene(), camera = new PerspectiveCamera(34, 1, .05, 120), full = stage.tier === 'full', rand = rng(7);
  const COLS = stage.moment.tall ? 15 : 34, W = COLS * TILE.step; // a narrow window gets a narrower house, so that both edges of the roof show
  /** Where tile (c, r) lies on the slope: x across, y off the boards, z down the slope from the ridge. */
  const place = (c: number, r: number, pan: boolean) => ({ x: (c - (COLS - 1) / 2) * TILE.step + (pan ? TILE.step / 2 : 0), y: pan ? .1 : .072, z: .16 + r * TILE.show });
  // the square that lifts out is wide on a wide window and nearer to square on a phone
  const SAMPLE = { cols: stage.moment.tall ? 9 : 14, rows: 5, row0: 5 }, inSample = (c: number, r: number) => { const a = Math.floor((COLS - SAMPLE.cols) / 2); return c >= a && c < a + SAMPLE.cols && r >= SAMPLE.row0 && r < SAMPLE.row0 + SAMPLE.rows; };
  const u = e.uniforms, sun = (u.uSun.value as Vector3).set(.58, .70, .42).normalize(), noon = sun.clone(), front_ = v3(.34, .80, .50).normalize();
  for (const [k, v] of [['uZenith', '#a3bde4'], ['uMid', '#b9cdec'], ['uHorizon', '#f3f7fd'], ['uGroundCol', '#b9c4d6']]) (u[k].value as Color).set(v);
  const slope = new Group(); slope.rotation.x = TILE.pitch; scene.add(slope); slope.updateMatrixWorld();
  const uStars = { value: 0 }, uDisc = { value: 0 }, uGlare = { value: new Vector4(0, 1, 0, 0) }; scene.add(dome(e, { uStars, uDisc, uGlare }));

  // ---------- materials
  const uTint = { value: new Color(1, 1, 1) }, uWarm = { value: 0 }, /** 1 while the piece still lies in the roof, painted edges and all */ uCoat = { value: 1 }; let warmTo = 0; // rose as the roof runs hotter than the air, blue as it runs colder
  const PAINT = /* glsl */`float g=fbm3(vO*vec3(190.,190.,120.)+vSeed.x*40.), br=vn2(vec2(vO.x*420.,vO.z*14.)+vSeed.x*9.); s.albedo=vec3(.93,.93,.925)*uTint*(1.-.035*vSeed.y); s.albedo*=.97+.06*g; float near=smoothstep(3.2,.5,distance(vP,uEye)); if(near>0.) s.n=bump(s.n,vP,(g*.00018+br*.00003)*near,1.); s.wrap=.1; { float low=smoothstep(.06,-.02,vO.y)*.75+.25; s.emit+=(uWarm>0.?vec3(1.,.07,.26)*uWarm*.62:vec3(.03,.24,1.)*-uWarm*.02)*low; }`;
  const CLAY = /* glsl */`float g=fbm3(vO*85.+vSeed.x*31.), f=vn3(vO*520.); s.albedo=mix(vec3(.46,.165,.075),vec3(.62,.27,.13),clamp(g*1.5-.25+vSeed.y*.35,0.,1.)); s.albedo*=.88+.2*f; s.n=bump(s.n,vP,g*.0016+f*.0002,1.);`;
  // corners between tiles see less sky
  const AO = /* glsl */`float hh=clamp(vO.y/.09,0.,1.); s.ao=mix(.34,1.,smoothstep(0.,.75,hh)); s.ao*=mix(.55,1.,smoothstep(-.215,-.12,vO.z));`;
  const PANAO = /* glsl */`float hh=clamp((.09-vO.y)/.09,0.,1.); s.ao=mix(1.,.42,smoothstep(.25,.0,hh))*.8; s.ao*=mix(.6,1.,smoothstep(-.215,-.1,vO.z));`;
  const decl = 'uniform vec3 uTint; uniform float uWarm, uCoat;', uniforms = { uTint, uWarm, uCoat };
  const painted = lit(e, { decl, uniforms, double: true, surface: `if(vSeed.w<.5||gl_FrontFacing){ ${PAINT} } else { ${CLAY} } if(vSeed.z<.5){${AO}} else {${PANAO}}` });
  const clay = lit(e, { decl, uniforms, double: true, surface: `${CLAY} s.albedo=mix(s.albedo,vec3(.90,.90,.89)*uTint,uCoat); if(vSeed.z<.5){${AO}} else {${PANAO}} s.gloss=.12*(1.-uCoat);` });
  const skin = lit(e, { decl, uniforms, double: true, surface: `${PAINT} if(vSeed.z<.5){${AO}} else {${PANAO}} s.ao=mix(s.ao,1.,.5); s.wrap=.45; s.gloss=.15;` });

  // ---------- tiles
  type Item = { m: Matrix4; seed: [number, number, number, number] };
  const cover: Item[] = [], pan: Item[] = [], sCover: Item[] = [], sPan: Item[] = [], q = new Quaternion(), one = new Vector3(1, 1, 1);
  const fit = (x: number, y: number, z: number, isPan: boolean, rx: number, ry: number) => { q.setFromAxisAngle(v3(1, 0, 0), rx).multiply(new Quaternion().setFromAxisAngle(v3(0, 1, 0), ry)); const m = new Matrix4().compose(v3(x, y, z), q, one); if (isPan) m.multiply(new Matrix4().makeRotationZ(Math.PI)); return m; };
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) for (const p of [true, false]) {
    const at = place(c, r, p), loose = (rand() - .5), item: Item = { m: fit(at.x + (rand() - .5) * .004, at.y + (p ? -.001 : 0), at.z + loose * .008, p, -.036 + (rand() - .5) * .014, (rand() - .5) * .022), seed: [rand(), rand(), p ? 1 : 0, 1] };
    (inSample(c, r) ? p ? sPan : sCover : p ? pan : cover).push(item);
  }
  const g1 = barrel(full ? 14 : 9), g2 = barrel(full ? 12 : 8, .1, .09);
  const back = new Group(); back.rotation.set(TILE.pitch, Math.PI, 0, 'YXZ'); scene.add(back); // the far side of the roof, seen from above
  const bCover: Item[] = [], bPan: Item[] = []; for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) for (const p of [true, false]) { const at = place(c, r, p); (p ? bPan : bCover).push({ m: fit(at.x, at.y, at.z, p, -.036, 0), seed: [rand(), rand(), p ? 1 : 0, 1] }); }
  const low = barrel(6), low2 = barrel(5, .1, .09);
  slope.add(dress(crowd(g1, painted.material, cover), painted), dress(crowd(g2, painted.material, pan), painted)); back.add(dress(crowd(low, painted.material, bCover), painted), dress(crowd(low2, painted.material, bPan), painted));
  // ridge caps, end to end along the top
  const caps: Item[] = []; for (let x = -W / 2 - .1; x < W / 2 + .3; x += .37) caps.push({ m: new Matrix4().compose(v3(x, .075, 0), new Quaternion().setFromAxisAngle(v3(0, 1, 0), Math.PI / 2 + (rand() - .5) * .02).multiply(new Quaternion().setFromAxisAngle(v3(1, 0, 0), .03)), one), seed: [rand(), rand(), 0, 1] });
  const ridge = dress(crowd(barrel(full ? 18 : 10, .135, .118, .44, .016), painted.material, caps), painted); scene.add(ridge);

  // ---------- the house below: boards, walls and ground, only ever glimpsed
  const wood = lit(e, { surface: `float g=vn2(vec2(vO.x*3.+vSeed.x*50.,vO.z*90.+3.*vn2(vec2(vO.x*4.,vO.z*9.)))); float l=vn2(vec2(vO.x*.8+vSeed.x*9.,vO.z*26.)); s.albedo=mix(vec3(.42,.25,.13),vec3(.66,.45,.27),g*.55+l*.45)*(.8+.3*vSeed.y); s.n=bump(s.n,vP,g*.0006,1.);` });
  const plaster = lit(e, { surface: `float g=fbm3(vP*3.); s.albedo=vec3(.88,.86,.82)*(.94+.10*g); s.n=bump(s.n,vP,fbm3(vP*26.)*.004,1.); s.ao=smoothstep(-6.,-2.2,vP.y)*.6+.4;` });
  const slab = (w: number, h: number, d: number) => seeded(new BoxGeometry(w, h, d));
  const run = ROWS * TILE.show * Math.cos(TILE.pitch), under = new Mesh(slab(W + .1, .03, ROWS * TILE.show + .1)); under.position.set(0, -.02, ROWS * TILE.show / 2 + .05); slope.add(dress(under, wood)); const under2 = new Mesh(under.geometry); under2.position.copy(under.position); back.add(dress(under2, wood));
  const house: Mesh[] = [], walls = new Mesh(slab(W - .5, 3, run * 2 - .7)); walls.position.set(0, -1.93 - 1.62, 0); scene.add(dress(walls, plaster));
  { const g = new Mesh(gable()); seeded(g.geometry); g.scale.set(W - .5, 2.02 * (run * 2 - .7) / (run * 2), run * 2 - .7); g.position.set(0, -2.05, 0); scene.add(dress(g, plaster)); house.push(g, walls); }
  // a chimney on the ridge, beside the words
  const pot = new Mesh(slab(.62, 1.0, .5)), lip = new Mesh(slab(.74, .08, .62)), potX = stage.moment.tall ? -W * .30 : -3.05; if (stage.moment.tall) { pot.scale.set(.6, .5, .62); lip.scale.set(.6, .8, .62); } scene.add(dress(pot, plaster), dress(lip, plaster)); 

  // ---------- the piece that lifts out
  const lift = new Group(), layers = { deck: new Group(), clay: new Group(), paint: new Group(), sky: new Group() }; lift.add(...Object.values(layers)); scene.add(lift);
  const mid = place((COLS - 1) / 2, SAMPLE.row0 + (SAMPLE.rows - 1) / 2, false), inv = new Matrix4().makeTranslation(-mid.x, 0, -mid.z), move = (l: Item[]): Item[] => l.map(i => ({ m: inv.clone().multiply(i.m), seed: [i.seed[0], i.seed[1], i.seed[2], 1] }));
  const SW = SAMPLE.cols * TILE.step, SD = SAMPLE.rows * TILE.show + .09;
  for (const [l, g] of [[sCover, g1], [sPan, g2]] as [Item[], BufferGeometry][]) layers.clay.add(dress(crowd(g, clay.material, move(l)), clay));
  const skins: InstancedMesh[] = []; for (const [l, g] of [[sCover, barrel(full ? 18 : 10, TILE.r0 + .0016, TILE.r1 + .0016, TILE.len, TILE.thick, true)], [sPan, null]] as [Item[], BufferGeometry | null][]) if (g) skins.push(dress(crowd(g, skin.material, move(l)), skin));
  { // pans take their paint on the inside of the curve
    const g = barrel(full ? 14 : 8, .1 - TILE.thick - .0014, .09 - TILE.thick - .0014, TILE.len, TILE.thick, true); const n = g.getAttribute('normal') as BufferAttribute; for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), n.getZ(i)); const ix = g.index!; for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a); } skins.push(dress(crowd(g, skin.material, move(sPan)), skin)); }
  layers.paint.add(...skins);
  const planks: Item[] = []; for (let i = 0; i < 12; i++) planks.push({ m: new Matrix4().makeTranslation(0, 0, (i - 5.5) * SD / 12), seed: [rand(), rand(), 0, 1] }); layers.deck.add(dress(crowd(new BoxGeometry(SW + .06, .026, SD / 12 - .008), wood.material, planks), wood));
  for (const x of [-1, 0, 1]) { const b = new Mesh(seeded(new BoxGeometry(.07, .11, SD), .3 + x * .2)); b.position.set(x * SW * .38, -.07, 0); layers.deck.add(dress(b, wood)); }

  // ---------- light and heat
  const { lam } = st.engine.info; let sky: SkyTable | null = null; const slabSky = skySlab(e, SW * 1.16, SD * 1.12, Array.from(lam).slice(NS)); layers.sky.add(slabSky.mesh);
  const GOLD = lin('#ffc21a'), ROSE = lin('#ff2f6e');
  const QUIET = 'uniform vec4 uQuiet; uniform vec2 uFull; float calmed(){ vec2 k=gl_FragCoord.xy/uFull; vec2 o=max(max(uQuiet.xy-k,k-uQuiet.zw),0.); return smoothstep(0.,.05,length(o*vec2(1.6,1.))); }', uQuiet = { value: new Vector4(-2, -2, -1, -1) }, uFull = { value: { x: 1, y: 1 } };
  const streak = `float t=uTime*uSpeed+id*17.31; float a=fract((s-t)/6.8); float head=smoothstep(1.,.985,a)*pow(a,9.); return calmed()*(.34+head)*uShow*smoothstep(0.,1.6,s)*(tag>.5?smoothstep(len,len-1.2,s):1.);`;
  const rays = new Ribbons({ additive: false, tint: 'mix(vec3(1.,1.75,60.),vec3(1.),smoothstep(.15,.75,b))', light: streak, decl: `uniform float uSpeed, uShow; ${QUIET}`, shared: { uTime: u.uTime }, uniforms: { uQuiet, uFull, uSpeed: { value: 1.5 }, uShow: { value: 1 } } });
  rays.uniforms.uWidth.value = .013; rays.uniforms.uGain.value = 1.3; scene.add(rays.mesh);
  const beams = new Ribbons({ additive: false, tint: 'mix(vec3(1.,1.75,60.),vec3(1.),smoothstep(.15,.75,b))', light: `float t=uTime*.8+id*5.; float a=fract((s-t)/1.7); float gone=smoothstep(len-1.7,len-1.69,s)*step(.5,tag); return calmed()*uShow*(.62+.38*pow(a,4.)*smoothstep(1.,.95,a))*mix(1.,.85,gone)*(tag>.5?smoothstep(len,len-1.2,s):1.);`, decl: `uniform float uShow; ${QUIET}`, shared: { uTime: u.uTime }, uniforms: { uQuiet, uFull, uShow: { value: 0 } } }); beams.uniforms.uWidth.value = .0065; beams.uniforms.uGain.value = 1.2; beams.uniforms.uCap.value = 1; lift.add(beams.mesh);
  const warm = new Ribbons({ additive: false, light: `float t=uTime*.34+id*9.; float a=fract((s-t)/1.1); return calmed()*uShow*(.74+.26*smoothstep(0.,.3,a)*smoothstep(1.,.5,a))*smoothstep(0.,.12,s)*smoothstep(len,len-(tag>.5?.5:.22),s);`, decl: `uniform float uShow; ${QUIET}`, shared: { uTime: u.uTime }, uniforms: { uQuiet, uFull, uShow: { value: 0 } } }); warm.uniforms.uWidth.value = .0095; warm.uniforms.uGain.value = 1.35; lift.add(warm.mesh);

  /** Sunlight on the tiles of the roof: every ray lands on a real tile and leaves by the paint's own rule, spread over all directions. */
  const aimRays = () => {
    const n = hundred(st.film), r = rng(31), out: Line[] = [], day = st.scene.w.sun > 0; if (!day) { rays.set([]); return; }
    const M = new Matrix4(), P = new Vector3(), N = new Vector3(), D = new Vector3(), near = cover.filter(t => { const e = t.m.elements; return e[14] > .9 && e[14] < 2.6 && Math.abs(e[12]) < Math.min(3, W * .42); });
    for (let i = 0; i < 100; i += 9) { const t = near[Math.floor(r() * near.length)], a = r() * 1.2 - .1, z = (r() - .1) * .3; M.multiplyMatrices(slope.matrixWorld, t.m); P.set(Math.sin(a) * TILE.r0, Math.cos(a) * TILE.r0 * .92, z).applyMatrix4(M); N.set(Math.sin(a), Math.cos(a), 0).transformDirection(M);
      const start = P.clone().addScaledVector(noon, 5); if (i < n.leave) { do { D.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1); } while (D.lengthSq() > 1 || D.lengthSq() < .01); D.normalize().add(N).normalize(); const L = 1.1 + r() * 1.3, end = P.clone().addScaledVector(D, L); out.push({ pts: [...start.toArray(), ...P.toArray(), ...end.toArray()], color: GOLD, id: r(), tag: 1 }); } else out.push({ pts: [...start.toArray(), ...P.toArray()], color: GOLD, id: r(), tag: 0 }); }
    rays.set(out);
  };
  /** The same light and heat on the piece that floats: heat leaves in proportion to the paint's own spectrum, and gets through where the real sky is open. */
  const aimStack = () => {
    if (!sky) return; const n = hundred(st.film), r = rng(5), sunny = st.scene.w.sun > 0, hq: Heat = heat(st), open = openness(sky, st.scene.w.waterMm), beam: Line[] = [], hot: Line[] = [], y0 = Y.paint + .19, yS = Y.sky, s2 = v3(.34, .90, .22).normalize(), TOP = yS + .75;
    if (sunny) for (let i = 0; i < 34; i++) { const x = (r() - .5) * SW * .9, z = (r() - .5) * SD * .9, p = v3(x, y0 - .02, z), a = p.clone().addScaledVector(s2, 6.5), leaves = i / 34 < n.leave / 100; if (!leaves) { beam.push({ pts: [...a.toArray(), ...p.toArray()], color: GOLD, id: r(), tag: 0 }); continue; } const d = v3((r() - .5) * 1.5, 1, (r() - .5) * 1.5).normalize(), b = p.clone().addScaledVector(d, 1.7); beam.push({ pts: [...a.toArray(), ...p.toArray(), ...b.toArray()], color: GOLD, id: r(), tag: 1 }); }
    beams.set(beam);
    const count = Math.round(hq.up / 11), holes = Array.from({ length: count }, (_, i) => slabSky.hole(open, slabSky.pick((i + .5) / count))), least = [...holes].sort((a, b) => b - a)[Math.round(holes.reduce((a, v) => a + v, 0)) - 1] ?? 9; // as many lines get out as the sky lets through, by the clearest way
    for (let i = 0; i < count; i++) { // one line for about 11 W/m2, spread over wavelength as a warm roof glows
      const um = slabSky.pick((i + .5) / count), x = clamp(slabSky.at(um), -SW * .49, SW * .49), z = (((i * .618) % 1) - .5) * SD * .92, out = holes[i] >= least, top = out ? TOP + r() * .6 : yS - .06 - r() * .05, pts: number[] = [], f = r() * 6, m = Math.ceil((top - y0) / .09);
      for (let j = 0; j <= m; j++) { const y = y0 + (top - y0) * j / m, w = Math.min(1, j / 5) * .03; pts.push(x + Math.sin(y * 7 + f) * w, y, z + Math.cos(y * 6.1 + f * 2) * w); } hot.push({ pts, color: ROSE, id: r(), tag: out ? 1 : 0 }); }
    warm.set(hot); slabSky.set(open);
  };
  /** Heights of the pieces. On a phone there is room to float further apart. */
  const Y = { deck: -.32, clay: 0, paint: .38, sky: 1.24 }, spread = (tall: boolean) => { Object.assign(Y, tall ? { deck: -.46, paint: .56, sky: 2.15 } : { deck: -.32, paint: .38, sky: 1.24 }); };
  const tint = () => { const l = st.engine.info.lam, c = [[.58, .68], [.51, .57], [.43, .49]].map(([a, b]) => { let t = 0, n = 0; for (let i = 0; i < NS; i++) if (l[i] >= a && l[i] <= b) { t += st.film.rNormal[i]; n++; } return clamp((t / n + st.film.toRoof) / .97); }); uTint.value.setRGB(c[0], c[1], c[2]); };
  const refresh = () => { tint(); aimRays(); aimStack(); e.sun.dirty = true; stage.wake(); };
  st.on('film', refresh); st.on('scene', refresh); const feel = () => { const d = st.result.surfaceC - st.scene.w.airC; if (Number.isFinite(d)) warmTo = d > 0 ? clamp(d / 28) : -clamp(-d / 8); }; feel(); st.on('result', () => { feel(); aimStack(); stage.wake(); });
  void Promise.all([fetch(new URL('data/model.bin', document.baseURI)).then(r => r.arrayBuffer()), fetch(new URL('data/model.json', document.baseURI)).then(r => r.json())]).then(([b, m]) => { sky = readSky(new Float64Array(b), m.layout); aimStack(); stage.wake(); });

  // ---------- the shot. Page time: 0 to 1 is the roof, 1 to 2 the pieces. The camera circles a point that moves from the roof to the pieces and then into the paint.
  const turn = track([[0, -.20, .085], [.28, -.17, .09], [.72, .50, .56], [1.02, .40, .33], [1.2, .34, .34], [1.42, .16, .30], [1.6, -.18, .17], [1.85, -.30, .19], [2, 0, .62]]);
  const tmp: number[] = [], A = new Vector3(), B = new Vector3(), C = new Vector3(), home = new Vector3(), quat = new Quaternion(), flatQ = new Quaternion(), up = new Vector3(0, 2.4, .3);
  slope.localToWorld(home.set(mid.x, 0, mid.z)); const slopeQ = slope.quaternion.clone(); const labels = [{ name: 'deck', at: new Vector3() }, { name: 'clay', at: new Vector3() }, { name: 'paint', at: new Vector3() }, { name: 'sky', at: new Vector3() }, { name: 'gap', at: new Vector3() }];
  let was = -1, dark = st.scene.w.sun > 0 ? 0 : 1; const hero = v3(0, -.98, 2.2);
  await Promise.resolve(); tint(); aimRays();
  return {
    scene, camera, env: e, labels,
    alive: () => true,
    resize(m) { const y = Y.sky; spread(m.tall); if (y !== Y.sky) aimStack(); e.sun.dirty = true; for (const r of [rays, beams, warm]) (r.uniforms.uView.value as { set(x: number, y: number): void }).set(m.w, m.h); },
    update(m, L) {
      const t = m.T, open = glide(.42, 1.0, t), apart = glide(.66, 1.12, t), tall = m.tall, room = stage.room(t), foot = 1 - 2 * room[0];
      // the piece rises out of the roof, levels off and opens
      lift.position.lerpVectors(home, up, open); quat.slerpQuaternions(slopeQ, flatQ, glide(.5, 1.05, t)); lift.quaternion.copy(quat);
      layers.deck.position.y = mix(-.02, Y.deck, glide(.86, 1.14, t)); layers.clay.position.y = mix(DECK - .062, Y.clay, apart); layers.paint.position.y = mix(DECK - .062, Y.paint, glide(.70, 1.0, t)); layers.sky.position.y = Y.sky + .5 * (1 - glide(1.42, 1.62, t)); layers.deck.visible = apart > 0;
      if (Math.abs(t - was) > 1e-5 && (t > .38 || was > .38)) e.sun.dirty = true; was = t;
      e.sun.aimIfNeeded(t < .42 ? [0, -.8, 1.8, 4.9] : t < 1 ? [lift.position.x, mix(-.8, lift.position.y, open), lift.position.z, 4.2] : [lift.position.x, lift.position.y - .1, lift.position.z, 2.4], sun);
      // four stations: the whole roof, the piece lifting, the pieces, the pieces with the sky above them; and the dive
      const lens = 34, low = Y.deck - .16, k1 = glide(.26, .74, t), k2 = glide(.68, 1.06, t), k3 = glide(1.42, 1.60, t), k4 = glide(1.85, 2, t), y1 = Y.paint + (tall ? .95 : .62), y2 = Y.sky + .54;
      const h0 = stand(m, room, .1, 2.45, lens, .96), h2 = stand(m, room, SW * (tall ? 1.44 : 1.22), y1 - low + SD * .36, lens, .93), h3 = stand(m, room, SW * (tall ? 1.46 : 1.2), y2 - low + SD * .26, lens, .95);
      const far = Math.exp(mix(mix(mix(mix(Math.log(h0.dist + 1.2), Math.log(tall ? 7.4 : 5.6), k1), Math.log(h2.dist), k2), Math.log(h3.dist), k3), Math.log(.42), k4));
      B.copy(hero).lerp(C.copy(lift.position).lerp(home, .35), k1).lerp(C.copy(lift.position).setY(lift.position.y + (y1 + low) / 2 - SD * .10), k2).lerp(C.copy(lift.position).setY(lift.position.y + (y2 + low) / 2 - SD * .06), k3).lerp(C.set(lift.position.x + (SAMPLE.cols % 2 ? 0 : TILE.step / 2), lift.position.y + Y.paint + .19, lift.position.z + .05), k4);
      turn(t, tmp); const sway = 1 - k4, yaw = tmp[0] + (m.mx * .05 + Math.sin(m.clock * .13) * .012) * sway, pitch = tmp[1] - m.my * .02 * sway;
      A.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(far).add(B); shoot(camera, m, A, B, lens, 0, mix(mix(mix(h0.sy, 0, k1), h2.sy, k2), h3.sy, k3) * (1 - k4));
      uCoat.value = 1 - glide(.44, .62, t);
      const goal = st.scene.w.sun > 0 ? 0 : 1; if (dark !== goal) { dark = stage.manual || m.still || Math.abs(goal - dark) < .01 ? goal : dark + (goal - dark) * (1 - Math.exp(-m.dt * 3)); stage.wake(); }
      backdrop(e, m.side < 0 ? .9 : room[0], stage.pixels.y, dark); uStars.value = dark;
      sun.copy(noon).lerp(front_, glide(.6, .95, t)).normalize(); u.uAmb.value = mix(.70, .30, dark); (u.uSunCol.value as Color).setRGB(mix(1.62, .30, dark), mix(1.50, .42, dark), mix(1.30, .74, dark));
      // the house sinks into the pale foot of the sky and is gone before the pieces stand still
      const mist = u.uMist.value as Vector3, old = t < 1.0; mist.set(lift.position.y - .75, .7 + 2.6 * (1 - glide(.62, .92, t)), old ? glide(.52, .84, t) : 0); slope.visible = back.visible = ridge.visible = old; for (const q of house) q.visible = old; { const sink = 1.5 * glide(.44, .66, t); pot.position.set(potX, .28 - (tall ? .16 : 0) - sink, -.42); lip.position.set(potX, (tall ? .38 : .80) - sink, -.42); } pot.visible = lip.visible = old && t < .67 && (tall || m.h >= 790 && m.aspect >= 1.3 && !stage.side); // the chimney goes down with the house
      rays.uniforms.uShow.value = (1 - glide(.40, .62, t)) * (1 - dark);
      const fade = 1 - glide(1.83, 1.91, t); beams.uniforms.uShow.value = glide(1.0, 1.2, t) * (1 - glide(1.40, 1.52, t)); warm.uniforms.uShow.value = glide(1.46, 1.62, t) * fade; slabSky.uShow.value = glide(1.50, 1.62, t) * fade;
      const at = (i: number, x: number, y: number, z: number) => lift.localToWorld(labels[i].at.set(x, y, z)); at(0, SW / 2, Y.deck, SD / 2); at(1, SW / 2, Y.clay + .1, SD / 2); at(2, SW / 2, Y.paint + .1, SD / 2); at(3, SW * .47, Y.sky, SD * .3); at(4, slabSky.gap(), Y.sky + (tall ? .34 : .5), 0);
      L.exposure = 1; L.glow = .30; L.focus = far; L.blur = .35 * k4; L.vignette = .04; uFull.value = stage.pixels;
      if (m.side < 0) uQuiet.value.set(-1, -1, -m.side, 2); else uQuiet.value.set(-1, (foot + 1) / 2 - .02, 2, 2); // no ray crosses the words
      { const { x: w, y: h } = stage.pixels, up_ = glide(.24, .5, t), px = h / m.h, R = tall ? (m.h <= 660 ? 0 : 25 * px) : .062 * h, open_ = clamp(1 - Math.max(0, m.side) * 8); uGlare.value.set(tall ? w - 34 * px : .915 * w, h - (tall ? 90 * px : m.side < 0 ? 100 * px : .155 * h) + up_ * .2 * h, R, (1 - dark) * (1 - up_) * open_); }
      { const w = warmTo * (1 - glide(1.8, 1.95, t)); uWarm.value += stage.manual || m.still ? w - uWarm.value : (w - uWarm.value) * (1 - Math.exp(-(m.dt || .016) * 4)); if (Math.abs(w - uWarm.value) > .004) stage.wake(); }
      L.veil.copy(PAPER); L.veilBy = .35 * glide(1.95, 1.995, t);
    },
  };
}
