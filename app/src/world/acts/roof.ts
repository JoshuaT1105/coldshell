/** Noon on the roof, and then the roof coming apart: planks, clay, paint, light and heat, and the sky with its gap, each floating
 *  free of the next. One scene in metres. The square of roof in the middle is the same tiles as everywhere else, lifted out. */
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, Group, Matrix4, Mesh, PerspectiveCamera, PlaneGeometry, Quaternion, Scene, Vector3, Vector4, type InstancedMesh } from 'three';
import type { Store } from '../../store.ts';
import { heat, hundred, type Heat } from '../../sections/light-photons.ts';
import { openness, readSky, type SkyTable } from '../../sections/spectrum-physics.ts';
import { NS } from '../../core/types.ts';
import { clamp, dome, dress, env, glide, lin, lit, mix, rng, seeded, track, v3, PAPER } from '../kit.ts';
import { Ribbons, type Line } from '../ribbon.ts';
import { barrel, crowd, egg, gable, TILE } from '../shapes.ts';
import { shoot, type Act, type Stage } from '../stage.ts';
import { skySlab } from './sky-slab.ts';

const EGG_AT = [.625, .150, 1.86], EGG_TALL = .135;
const HAZY = lin('#9fbbdc'), SAMPLE = { cols: 8, rows: 5, row0: 5 }, COLS = 34, ROWS = 14, W = COLS * TILE.step, DECK = .062, GROUND = -5;
/** Where tile (c, r) lies on the slope: x across, y off the boards, z down the slope from the ridge. */
const place = (c: number, r: number, pan: boolean) => ({ x: (c - (COLS - 1) / 2) * TILE.step + (pan ? TILE.step / 2 : 0), y: pan ? .1 : .072, z: .16 + r * TILE.show });
const inSample = (c: number, r: number) => { const a = Math.floor((COLS - SAMPLE.cols) / 2); return c >= a && c < a + SAMPLE.cols && r >= SAMPLE.row0 && r < SAMPLE.row0 + SAMPLE.rows; };

export async function roof(stage: Stage, st: Store): Promise<Act & { labels: { name: string; at: Vector3 }[] }> {
  const e = env(), scene = new Scene(), camera = new PerspectiveCamera(40, 1, .05, 120), full = stage.tier === 'full', rand = rng(7);
  const u = e.uniforms, sun = (u.uSun.value as Vector3).set(.66, .70, .16).normalize(); const noon = sun.clone(), front_ = v3(-.30, .74, .60).normalize(); u.uFog.value = .012; (u.uSunCol.value as Color).setRGB(1.62, 1.50, 1.30); (u.uHorizon.value as Color).set('#dcebf6');
  const slope = new Group(); slope.rotation.x = TILE.pitch; scene.add(slope); slope.updateMatrixWorld();
  const uStars = { value: 0 }, uDisc = { value: 1 }, uGlare = { value: new Vector4(0, 1, 0, 0) }; scene.add(dome(e, { uStars, uDisc, uGlare }));

  // ---------- materials
  const uTint = { value: new Color(1, 1, 1) }, uWarm = { value: 0 }; let warmTo = 0; // rose as the roof runs hotter than the air, blue as it runs colder
  const PAINT = /* glsl */`float g=fbm3(vO*vec3(190.,190.,120.)+vSeed.x*40.), br=vn2(vec2(vO.x*420.,vO.z*14.)+vSeed.x*9.); s.albedo=vec3(.905,.895,.872)*uTint*(1.-.035*vSeed.y); s.albedo*=.97+.06*g; float near=smoothstep(3.2,.5,distance(vP,uEye)); if(near>0.) s.n=bump(s.n,vP,(g*.00018+br*.00003)*near,1.); s.wrap=.1; { float low=smoothstep(.06,-.02,vO.y)*.75+.25; s.emit+=(uWarm>0.?vec3(1.,.07,.26)*uWarm*.62:vec3(.03,.22,1.)*-uWarm*.14)*low; }`;
  const CLAY = /* glsl */`float g=fbm3(vO*85.+vSeed.x*31.), f=vn3(vO*520.); s.albedo=mix(vec3(.46,.165,.075),vec3(.62,.27,.13),clamp(g*1.5-.25+vSeed.y*.35,0.,1.)); s.albedo*=.88+.2*f; s.n=bump(s.n,vP,g*.0016+f*.0002,1.);`;
  // corners between tiles see less sky
  const AO = /* glsl */`float hh=clamp(vO.y/.09,0.,1.); s.ao=mix(.34,1.,smoothstep(0.,.75,hh)); s.ao*=mix(.55,1.,smoothstep(-.215,-.12,vO.z));`;
  const PANAO = /* glsl */`float hh=clamp((.09-vO.y)/.09,0.,1.); s.ao=mix(1.,.42,smoothstep(.25,.0,hh))*.8; s.ao*=mix(.6,1.,smoothstep(-.215,-.1,vO.z));`;
  const decl = 'uniform vec3 uTint; uniform float uWarm;', uniforms = { uTint, uWarm };
  const painted = lit(e, { decl, uniforms, double: true, surface: `if(vSeed.w<.5||gl_FrontFacing){ ${PAINT} } else { ${CLAY} } if(vSeed.z<.5){${AO}} else {${PANAO}}` });
  const clay = lit(e, { decl, uniforms, double: true, surface: `${CLAY} if(vSeed.z<.5){${AO}} else {${PANAO}} s.gloss=.12;` });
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
  scene.add(dress(crowd(barrel(full ? 18 : 10, .135, .118, .44, .016), painted.material, caps), painted));

  // ---------- the house below: boards, walls and ground, only ever glimpsed
  const wood = lit(e, { surface: `float g=vn2(vec2(vO.x*3.+vSeed.x*50.,vO.z*90.+3.*vn2(vec2(vO.x*4.,vO.z*9.)))); float l=vn2(vec2(vO.x*.8+vSeed.x*9.,vO.z*26.)); s.albedo=mix(vec3(.42,.25,.13),vec3(.66,.45,.27),g*.55+l*.45)*(.8+.3*vSeed.y); s.n=bump(s.n,vP,g*.0006,1.);` });
  const plaster = lit(e, { surface: `float g=fbm3(vP*3.); s.albedo=vec3(.86,.80,.70)*(.92+.14*g); s.n=bump(s.n,vP,fbm3(vP*26.)*.004,1.); s.ao=smoothstep(-6.,-2.2,vP.y)*.6+.4;` });
  const ground = lit(e, { cast: false, surface: `float g=fbm3(vP*vec3(.12,1.,.12)); s.albedo=mix(vec3(.50,.45,.36),vec3(.36,.38,.24),smoothstep(.3,.6,g)); s.ao=.8;` });
  const roofs = lit(e, { surface: `float ro=sin(vO.x*180.)*.5+.5; s.albedo=mix(vec3(.50,.20,.11),vec3(.15,.14,.15),step(.62,vSeed.x))*(.75+.35*ro)*(.8+.4*vSeed.y); s.ao=.9;` }), leaf = lit(e, { surface: `float g=fbm3(vO*9.+vSeed.x*9.); s.albedo=mix(vec3(.06,.13,.05),vec3(.17,.25,.09),g); s.n=bump(s.n,vP,g*.25,1.); s.ao=.5+.5*smoothstep(-.4,.4,vO.y); s.wrap=.3;` });
  const slab = (w: number, h: number, d: number) => seeded(new BoxGeometry(w, h, d));
  const run = ROWS * TILE.show * Math.cos(TILE.pitch), under = new Mesh(slab(W + .1, .03, ROWS * TILE.show + .1)); under.position.set(0, -.02, ROWS * TILE.show / 2 + .05); slope.add(dress(under, wood)); const under2 = new Mesh(under.geometry); under2.position.copy(under.position); back.add(dress(under2, wood));
  const walls = new Mesh(slab(W - .5, 3, run * 2 - .7)); walls.position.set(0, -1.93 - 1.62, 0); scene.add(dress(walls, plaster));
  const field = new Mesh(seeded(new PlaneGeometry(300, 300))); field.rotation.x = -Math.PI / 2; field.position.y = GROUND; scene.add(dress(field, ground));
  // the town around it, under ordinary dark and clay roofs, sinking into the haze
  const homes: Item[] = [], tops: Item[] = [], trees: Item[] = [], turn = new Quaternion(), prism = gable(); for (let i = 0; i < 90; i++) {
    const a = rand() * 6.283, d = 13 + rand() ** .8 * 62, x = Math.cos(a) * d * 1.25, z = Math.sin(a) * d - 6, w = 6 + rand() * 5, l = 5 + rand() * 5, h = 2.6 + (rand() < .25 ? 2.6 : 0) + rand() * .5; if (z > 2 && Math.abs(x) < 15) continue; turn.setFromAxisAngle(v3(0, 1, 0), Math.round(rand() * 2) * .785 + (rand() - .5) * .16); const seed = [rand(), rand(), 0, 1] as Item['seed'];
    homes.push({ m: new Matrix4().compose(v3(x, GROUND + h / 2, z), turn, v3(w, h, l)), seed }); tops.push({ m: new Matrix4().compose(v3(x, GROUND + h, z), turn, v3(w + .7, l * .24, l + .8)), seed });
    if (i % 2) for (let k = 0; k < 3; k++) { const th = 2.5 + rand() * 4.5; trees.push({ m: new Matrix4().compose(v3(x + (rand() - .5) * 15, GROUND + th * .46, z + (rand() - .5) * 15), turn, v3(th * (.32 + rand() * .3), th, th * .4)), seed: [rand(), 0, 0, 1] }); } }
  const town = new Group(); scene.add(town); town.add(dress(crowd(new BoxGeometry(1, 1, 1), plaster.material, homes), plaster), dress(crowd(prism, roofs.material, tops), roofs), dress(crowd(egg(8, 9), leaf.material, trees), leaf)); town.children.forEach(c => { delete c.userData.cast; });
  const pot = new Mesh(slab(.72, 1.1, .56)); pot.position.set(-2.45, .28, -.55); const lip = new Mesh(slab(.84, .09, .68)); lip.position.set(-2.45, .86, -.55);
  // on a wide screen a slim chimney stands on the ridge and reaches just over the last word of the headline
  const stack = new Group(), shaft = new Mesh(slab(.36, 1, .34)), brim = new Mesh(slab(.45, .055, .43)), mouth = new Mesh(slab(.30, .10, .28)); shaft.position.y = -.5; brim.position.y = -.10; mouth.position.y = .0; { const wash = lit(e, { surface: 'float g=fbm3(vP*26.); s.albedo=vec3(.90,.885,.85)*(.95+.08*g); s.n=bump(s.n,vP,g*.0016,1.); s.wrap=.25;' }); stack.add(dress(shaft, wash), dress(brim, wash), dress(mouth, clay)); } mouth.position.y = -.03; stack.visible = false; scene.add(stack); scene.add(dress(pot, plaster), dress(lip, plaster));

  // ---------- one egg, resting between two tiles
  const shell = lit(e, { surface: SHELL('vO', 'vec3(.93,.80,.66)').replace('*.55; s.n','*.22; s.n').replace('.00022', '.00006') }); const eg = new Mesh(seeded(egg(full ? 48 : 24, full ? 64 : 32), .37)); eg.scale.setScalar(EGG_TALL); dress(eg, shell);
  { eg.position.set(EGG_AT[0], EGG_AT[1], EGG_AT[2]); eg.rotation.set(-TILE.pitch + .06, .35, -.13); slope.add(eg); }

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
  const QUIET = 'uniform vec4 uQuiet; uniform vec2 uFull; float calmed(){ vec2 k=gl_FragCoord.xy/uFull; vec2 o=max(max(uQuiet.xy-k,k-uQuiet.zw),0.); return smoothstep(0.,.05,length(o*vec2(1.6,1.))); }', uQuiet = { value: new Vector4(-2, -2, -1, -1) }, uFull = { value: { x: 1, y: 1 } }, uScreen = { value: { x: 1, y: 1 } };
  const streak = `float t=uTime*uSpeed+id*17.31; float a=fract((s-t)/6.8); float head=smoothstep(1.,.985,a)*pow(a,16.); return calmed()*2.4*head*uShow*smoothstep(0.,1.6,s)*(tag>.5?smoothstep(len,len-1.2,s):1.);`;
  const rays = new Ribbons({ light: streak, decl: `uniform float uSpeed, uShow; ${QUIET}`, shared: { uTime: u.uTime }, uniforms: { uQuiet, uFull, uSpeed: { value: 1.5 }, uShow: { value: 1 } } }), front = new Scene();
  const raysFront = new Ribbons({ light: streak, decl: `uniform float uSpeed, uShow; ${QUIET}`, shared: { uTime: u.uTime }, uniforms: { uQuiet, uFull: uScreen }, over: { ...stage.shared, uRes: { value: { x: 1, y: 1 } }, uNear: { value: 10 } } }); raysFront.uniforms.uSpeed = rays.uniforms.uSpeed; raysFront.uniforms.uShow = rays.uniforms.uShow; raysFront.mesh.material.uniforms = raysFront.uniforms;
  rays.uniforms.uWidth.value = .0035; raysFront.uniforms.uWidth.value = .0035; rays.uniforms.uGain.value = 1.5; raysFront.uniforms.uGain.value = .8; scene.add(rays.mesh); front.add(raysFront.mesh);
  const beams = new Ribbons({ light: `float t=uTime*.8+id*5.; float a=fract((s-t)/1.7); float gone=smoothstep(len-2.6,len-2.59,s)*step(.5,tag); return uShow*(.22+1.6*pow(a,6.)*smoothstep(1.,.96,a))*mix(1.,.62,gone)*smoothstep(0.,1.5,s)*(tag>.5?smoothstep(len,len-1.9,s):1.);`, decl: 'uniform float uShow;', shared: { uTime: u.uTime }, uniforms: { uShow: { value: 0 } } }); beams.uniforms.uWidth.value = .011; beams.uniforms.uGain.value = 1.5; beams.uniforms.uCap.value = 1; lift.add(beams.mesh);
  const warm = new Ribbons({ light: `float t=uTime*.34+id*9.; float a=fract((s-t)/1.1); return uShow*(.34+.9*smoothstep(0.,.3,a)*smoothstep(1.,.5,a))*smoothstep(0.,.12,s)*smoothstep(len,len-(tag>.5?.5:.28),s);`, decl: 'uniform float uShow;', shared: { uTime: u.uTime }, uniforms: { uShow: { value: 0 } } }); warm.uniforms.uWidth.value = .013; lift.add(warm.mesh);

  /** Sunlight on the tiles of the roof: every ray lands on a real tile and leaves by the paint's own rule, spread over all directions. */
  const aimRays = () => {
    const n = hundred(st.film), r = rng(31), out: Line[] = [], day = st.scene.w.sun > 0; if (!day) { rays.set([]); raysFront.set([]); return; }
    const M = new Matrix4(), P = new Vector3(), N = new Vector3(), D = new Vector3(), near = cover.filter(t => { const e = t.m.elements; return e[14] < 2.6 && Math.abs(e[12]) < 2.4; });
    for (let i = 0; i < 100; i++) { const t = near[Math.floor(r() * near.length)], a = r() * 1.2 - .1, z = (r() - .1) * .3; M.multiplyMatrices(slope.matrixWorld, t.m); P.set(Math.sin(a) * TILE.r0, Math.cos(a) * TILE.r0 * .92, z).applyMatrix4(M); N.set(Math.sin(a), Math.cos(a), 0).transformDirection(M);
      const start = P.clone().addScaledVector(noon, 5); if (i < n.leave) { do { D.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1); } while (D.lengthSq() > 1 || D.lengthSq() < .01); D.normalize().add(N).normalize(); const L = .7 + r() * 1.5, end = P.clone().addScaledVector(D, L); out.push({ pts: [...start.toArray(), ...P.toArray(), ...end.toArray()], color: GOLD, id: r(), tag: 1 }); } else out.push({ pts: [...start.toArray(), ...P.toArray()], color: GOLD, id: r(), tag: 0 }); }
    rays.set(out); raysFront.set(out);
  };
  const TOP = 3.5;
  /** The same light and heat on the piece that floats: heat leaves in proportion to the paint's own spectrum, and gets through where the real sky is open. */
  const aimStack = () => {
    if (!sky) return; const n = hundred(st.film), r = rng(5), sunny = st.scene.w.sun > 0, hq: Heat = heat(st), open = openness(sky, st.scene.w.waterMm), beam: Line[] = [], hot: Line[] = [], y0 = Y.paint + .19, yS = Y.sky, s2 = v3(.30, .95, .1).normalize();
    if (sunny) for (let i = 0; i < 34; i++) { const x = (r() - .5) * SW * .9, z = (r() - .5) * SD * .9, p = v3(x, y0 - .02, z), a = p.clone().addScaledVector(s2, 6.5), leaves = i / 34 < n.leave / 100; if (!leaves) { beam.push({ pts: [...a.toArray(), ...p.toArray()], color: GOLD, id: r(), tag: 0 }); continue; } const d = v3((r() - .5) * 1.5, 1, (r() - .5) * 1.5).normalize(), b = p.clone().addScaledVector(d, 2.6); beam.push({ pts: [...a.toArray(), ...p.toArray(), ...b.toArray()], color: GOLD, id: r(), tag: 1 }); }
    beams.set(beam);
    const count = Math.round(hq.up / 11); for (let i = 0; i < count; i++) { // one line for about 11 W/m2, spread over wavelength as a warm roof glows
      const um = slabSky.pick((i + .5) / count), x = clamp(slabSky.at(um), -SW * .49, SW * .49), z = (((i * .618) % 1) - .5) * SD * .92, out = ((i * .7549) % 1) < slabSky.hole(open, um), top = out ? TOP + r() * 1.1 : yS - slabSky.half(open, um) * .55, pts: number[] = [], f = r() * 6, m = Math.ceil((top - y0) / .09);
      for (let j = 0; j <= m; j++) { const y = y0 + (top - y0) * j / m, w = Math.min(1, j / 5) * .03; pts.push(x + Math.sin(y * 7 + f) * w, y, z + Math.cos(y * 6.1 + f * 2) * w); } hot.push({ pts, color: ROSE, id: r(), tag: out ? 1 : 0 }); }
    warm.set(hot); slabSky.set(open);
  };
  const Y = { deck: -.44, clay: 0, paint: .52, sky: 2.12 };
  const tint = () => { const l = st.engine.info.lam, c = [[.58, .68], [.51, .57], [.43, .49]].map(([a, b]) => { let t = 0, n = 0; for (let i = 0; i < NS; i++) if (l[i] >= a && l[i] <= b) { t += st.film.rNormal[i]; n++; } return clamp((t / n + st.film.toRoof) / .97); }); uTint.value.setRGB(c[0], c[1], c[2]); };
  const refresh = () => { tint(); aimRays(); aimStack(); e.sun.dirty = true; stage.wake(); };
  st.on('film', refresh); st.on('scene', refresh); const feel = () => { const d = st.result.surfaceC - st.scene.w.airC; if (Number.isFinite(d)) warmTo = d > 0 ? clamp(d / 28) : -clamp(-d / 8); }; feel(); st.on('result', () => { feel(); aimStack(); stage.wake(); });
  void Promise.all([fetch(new URL('data/model.bin', document.baseURI)).then(r => r.arrayBuffer()), fetch(new URL('data/model.json', document.baseURI)).then(r => r.json())]).then(([b, m]) => { sky = readSky(new Float64Array(b), m.layout); aimStack(); stage.wake(); });

  // ---------- the shot. Page time: 0 to 1 is the roof, 1 to 2 the pieces.
  const eye = track([[0, .42, -.80, 2.98], [.3, .40, -.76, 2.94], [.72, 2.5, 1.5, 5.3], [1.0, 3.4, 2.05, 5.9], [1.18, 3.2, 3.3, 6.5], [1.42, .9, 4.3, 7.0], [1.5, .5, 4.3, 6.9], [1.74, -2.7, 4.3, 5.4], [1.82, -2.8, 4.3, 5.3], [1.96, -.5, 3.42, 1.9], [2, 0, 3.03, .52]]);
  const look = track([[0, .10, .45, 0], [.3, .08, .48, 0], [.72, 0, -.2, .9], [1.0, 0, 3.0, .4], [1.18, 0, 3.35, .4], [1.42, 0, 3.42, .3], [1.5, 0, 3.42, .3], [1.74, 0, 3.55, .3], [1.82, 0, 3.55, .3], [1.96, 0, 3.05, .3], [2, 0, 2.85, .3]]);
  const tmp: number[] = [], A = new Vector3(), B = new Vector3(), home = new Vector3(), quat = new Quaternion(), flatQ = new Quaternion(), up = new Vector3(0, 2.4, .3);
  slope.localToWorld(home.set(mid.x, 0, mid.z)); const slopeQ = slope.quaternion.clone(); const labels = [{ name: 'deck', at: new Vector3() }, { name: 'clay', at: new Vector3() }, { name: 'paint', at: new Vector3() }, { name: 'sky', at: new Vector3() }, { name: 'gap', at: new Vector3() }];
  let glare = false; const P0 = new Vector3(), glareAt = new Vector3(0, 1, 0);
  let was = -1, dark = st.scene.w.sun > 0 ? 0 : 1; const DAY = ['uZenith', 'uMid', 'uHorizon', 'uGroundCol'].map((k, i) => ({ c: u[k].value as Color, day: (u[k].value as Color).clone(), night: lin(['#030a22', '#0a1c48', '#23417c', '#0c1836'][i]) }));
  await Promise.resolve(); tint(); aimRays();
  return {
    scene, camera, env: e, front, labels,
    alive: () => true,
    resize(m) { eg.position.x = EGG_AT[0] - (m.tall ? 2 * TILE.step : 0); eg.position.z = EGG_AT[2] - (m.tall ? .10 : 0); e.sun.dirty = true; for (const r of [rays, raysFront, beams, warm]) (r.uniforms.uView.value as { set(x: number, y: number): void }).set(m.w, m.h); const k = stage.renderer.getPixelRatio(); raysFront.uniforms.uRes.value = uScreen.value = { x: m.w * k, y: m.h * k }; },
    update(m, L) {
      const t = m.T, open = glide(.52, 1.05, t), apart = glide(.8, 1.2, t), space = glide(.80, 1.02, t), tall = m.tall;
      // the piece rises out of the roof, levels off and opens
      lift.position.lerpVectors(home, up, open); quat.slerpQuaternions(slopeQ, flatQ, glide(.6, 1.1, t)); lift.quaternion.copy(quat);
      layers.deck.position.y = mix(-.02, Y.deck, apart); layers.clay.position.y = mix(DECK - .062, Y.clay, apart); layers.paint.position.y = mix(DECK - .062, Y.paint, glide(.86, 1.26, t)); layers.sky.position.y = Y.sky; layers.deck.visible = apart > 0;
      if (Math.abs(t - was) > 1e-5 && (t > .5 || was > .5)) e.sun.dirty = true; was = t;
      e.sun.aimIfNeeded(t < .55 ? [0, -.6, 1.4, 3.2] : [lift.position.x, lift.position.y - .6, lift.position.z, 4.4], sun);
      eye(t, tmp); A.set(tmp[0], tmp[1], tmp[2]); look(t, tmp); B.set(tmp[0], tmp[1], tmp[2]);
      if (tall) { const c = glide(.5, 1.1, t); A.sub(B).multiplyScalar(mix(1, 1.78, c)).add(B); }
      const sway = 1 - glide(1.8, 2, t); A.x += (m.mx * .10 + Math.sin(m.clock * .11) * .03) * sway; A.y += (m.my * -.05) * sway;
      const foot = stage.zone(0)[0], brow = stage.zones[0]?.last?.[1] ?? foot, low = 2 * clamp(mix(foot, brow, m.under) + .035 - (tall ? .565 : .605), -.45 * m.under, .4) * (1 - glide(.2, .6, t)); // the ridge stays below the words of the first screen
      const side = glide(.9, 1.2, t) * (1 - glide(1.82, 2, t)); shoot(camera, m, A, B, tall ? mix(52, 40, glide(.4, 1, t)) : 34, tall ? 0 : side * .30, tall ? side * (.16 + 2 * Math.max(0, .71 - stage.zone(1)[1])) - low : -low);
      const goal = st.scene.w.sun > 0 ? 0 : 1; if (dark !== goal) { dark = stage.manual || m.still || Math.abs(goal - dark) < .01 ? goal : dark + (goal - dark) * (1 - Math.exp(-m.dt * 3)); stage.wake(); } const nf = dark * (1 - glide(.85, .95, t)); for (const q of DAY) q.c.copy(q.day).lerp(q.night, nf);
      sun.copy(noon).lerp(front_, glide(.86, .98, t)).normalize(); u.uSpace.value = space * .985; uStars.value = Math.max(nf, glide(.8, 1.4, t)); uDisc.value = 1 - dark; u.uFog.value = mix(.02, .05, glide(.7, .9, t)) * (1 - glide(.95, 1.0, t)); (u.uMist.value as Vector3).set(lift.position.y - .55, .45 + 1.05 * (1 - glide(.88, .97, t)) + 3 * (1 - glide(.72, .9, t)), t < .985 ? glide(.70, .90, t) : 0); (u.uGroundCol.value as Color).lerp(HAZY, glide(.66, .86, t)); u.uAmb.value = mix(.85, 1.9, space); (u.uSunCol.value as Color).setRGB(mix(1.62, .34, dark), mix(1.50, .46, dark), mix(1.30, .78, dark)).multiplyScalar(mix(1, 1.25, space));
      const old = t < .985 ? 1 : 0; slope.visible = back.visible = walls.visible = town.visible = field.visible = pot.visible = lip.visible = old > .01; scene.children.forEach(c => { if ((c as InstancedMesh).isInstancedMesh) c.visible = old > .01; });
      rays.uniforms.uShow.value = (1 - glide(.55, .85, t)) * (st.scene.w.sun > 0 ? 1 : 0); front.visible = rays.uniforms.uShow.value > .01 && stage.words.children.some(c => c.visible); raysFront.uniforms.uNear.value = 3;
      const fade = 1 - glide(1.84, 1.95, t); beams.uniforms.uShow.value = glide(1.1, 1.3, t) * fade * mix(1, .16, glide(1.40, 1.54, t)); warm.uniforms.uShow.value = glide(1.42, 1.6, t) * fade * 1.3 + glide(1.1, 1.3, t) * fade * .12; slabSky.uShow.value = glide(1.12, 1.36, t) * fade;
      const at = (i: number, x: number, y: number, z: number) => lift.localToWorld(labels[i].at.set(x, y, z)); at(0, SW / 2, Y.deck, SD / 2); at(1, SW / 2, Y.clay + .1, SD / 2); at(2, SW / 2, Y.paint + .1, SD / 2); at(3, SW * .56, Y.sky, SD / 2); at(4, slabSky.gap(), Y.sky + .05, SD * .56);
      L.exposure = mix(1.0, 1.0, space); L.glow = mix(.35, .75, space); L.focus = mix(1.3, A.distanceTo(B), open); L.blur = mix(.55, .0, glide(.1, .7, t)); L.wordAt = t < .6 ? 5.4 : 30; { const c = stage.renderer.domElement; uScreen.value.x = c.width; uScreen.value.y = c.height; uFull.value = stage.pixels; }
      { const z = stage.zones[0], q = z?.quiet, away = 1 - glide(.45, .62, t); if (q && t < .54) uQuiet.value.set(-1, 1 - q[2] - .01, q[0] + .01, 1 - q[1] + .01); else uQuiet.value.set(-2, -2, -1, -1);
        P0.set(tall ? .95 : .98, tall ? 1.02 : 1.10, .5).unproject(camera).sub(camera.position).normalize(); if (t < .02 || !glare) { glareAt.copy(P0); glare = true; } uGlare.value.set(glareAt.x, glareAt.y, glareAt.z, (1 - dark) * (1 - glide(.7, .9, t)) * (tall ? .7 : 1));
        const last = z?.last, show = !tall && !!last && !!q && t < .7 && last[0] > q[0] + .14; if (show && t < .02) { // where the chimney has to stand to overlap the end of the last line
          const x = clamp(last![0] - .030, q![0] + .12, .93) * 2 - 1, y = 1 - 2 * (last![1] - last![2] * .05); P0.set(x, y, .5).unproject(camera).sub(camera.position); const k = (-.42 - camera.position.z) / P0.z; P0.multiplyScalar(k).add(camera.position); const tallness = P0.y - .05; stack.visible = tallness > .15 && tallness < 2.2; if (Math.abs(P0.y - stack.position.y) + Math.abs(P0.x - stack.position.x) > .002) { stack.position.set(P0.x, P0.y, -.42); shaft.scale.y = tallness + .4; shaft.position.y = -(tallness + .4) / 2; e.sun.dirty = true; } }
        else if (!show && t < .02) stack.visible = false; else if (t >= .985) stack.visible = false; void away; } L.metres = 10 ** scaleAt(t, tmp)[0]; L.vignette = .22;
      { const w = warmTo * (1 - glide(1.8, 1.95, t)); uWarm.value += stage.manual || m.still ? w - uWarm.value : (w - uWarm.value) * (1 - Math.exp(-(m.dt || .016) * 4)); if (Math.abs(w - uWarm.value) > .004) stage.wake(); }
      L.veil.copy(PAPER); L.veilBy = .35 * glide(1.94, 1.992, t);
    },
  };
}
/** Picture height in metres, as a power of ten. */
const scaleAt = track([[0, .75], [.4, .78], [1, .85], [1.8, .8], [2, -.5]]);
/** Eggshell: matt, faintly pitted, speckled, a little translucent. */
export function SHELL(o: string, base: string) {
  return /* glsl */`vec3 q=${o}; float pit=vn3(q*150.), mot=fbm3(q*7.+vSeed.x*20.), sp=smoothstep(.80,.86,vn3(q*26.+vSeed.x*11.))*.55+smoothstep(.84,.88,vn3(q*61.+vSeed.x*5.))*.5;
  s.albedo=mix(${base},vec3(.89,.74,.58),clamp(mot*1.4-.2,0.,1.)*.7); s.albedo=mix(s.albedo,vec3(.35,.17,.09),clamp(sp,0.,1.)*.55); s.n=bump(s.n,vP,pit*.00022,1.); s.wrap=.3; s.gloss=.22;`;
}
