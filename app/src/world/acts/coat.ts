/** The coat of paint in cross-section, on a clay tile, high above the ground. The gold threads are the solver's own light paths:
 *  a hundred rays, each drawn from the sky, through the paint, to wherever it really ended up. 1 unit = 100 micrometres. */
import { BackSide, BoxGeometry, Color, DataTexture, FloatType, FrontSide, GLSL3, LinearFilter, Mesh, PerspectiveCamera, RedFormat, Scene, ShaderMaterial, Vector2, Vector3, Vector4, type IUniform } from 'three';
import type { Store } from '../../store.ts';
import { FLUX_BINS, trace, type LightData } from '../../sections/light-photons.ts';
import { backdrop, clamp, dome, dress, env, glide, lin, lit, mix, NOISE, seeded, smooth, track, v3, PAPER } from '../kit.ts';
import { Ribbons, type Line } from '../ribbon.ts';
import { fit, shoot, type Act, type Stage } from '../stage.ts';

/** Sunlight by wavelength, short to long, all in yellows. */
const SUN = ['#fff0a8', '#ffe988', '#ffe068', '#ffd84c', '#ffcf34', '#ffc722', '#ffbf14', '#ffb70a'].map(lin);
const HZ = 3.6, CLAY = 1.9, frac = (v: number) => v - Math.floor(v);
export async function coat(stage: Stage, st: Store): Promise<Act & { labels: { name: string; at: Vector3 }[]; light(): LightData | null }> {
  const HX = stage.moment.tall ? 4.6 : 8.2; // the block is long on a wide window and short on a phone
  const e = env(), u = e.uniforms, scene = new Scene(), camera = new PerspectiveCamera(30, 1, .05, 200); (u.uSun.value as Vector3).set(.34, .80, .50).normalize(); for (const [k, v] of [['uZenith', '#a3bde4'], ['uMid', '#b9cdec'], ['uHorizon', '#f3f7fd'], ['uGroundCol', '#b9c4d6']]) (u[k].value as Color).set(v);
  const uStars = { value: 0 }; scene.add(dome(e, { uStars, uDisc: { value: 0 } }));
  const uT = { value: st.recipe.thickness / 100 }, uClear = { value: 0 }, uTint = { value: new Color(1, 1, 1) }, uWarm = { value: 0 }, flux = new Float32Array(FLUX_BINS).fill(1), tex = new DataTexture(flux, FLUX_BINS, 1, RedFormat, FloatType); tex.minFilter = tex.magFilter = LinearFilter; const uDepthLight = { value: tex }, uDay = { value: 1 };
  const clay = lit(e, { decl: 'uniform float uT, uWarm; uniform vec3 uTint;', uniforms: { uT, uWarm, uTint }, surface: `float g=fbm3(vP*vec3(1.3,2.2,1.3)), f=vn3(vP*9.), hole=smoothstep(.74,.92,vn3(vP*3.4+9.))*.45; s.albedo=mix(vec3(.40,.125,.055),vec3(.64,.27,.125),clamp(g*1.5-.2,0.,1.))*(.82+.3*f); s.albedo*=1.-.55*hole; s.n=bump(s.n,vP,g*.10+f*.012,1.); s.ao=mix(.55,1.,smoothstep(0.,1.2,-uT-vP.y)*.6+.4); s.emit=vec3(.9,.16,.12)*uWarm*exp(-max(0.,-uT-vP.y)*1.6)*.55;` });
  const base = new Mesh(seeded(new BoxGeometry(2 * HX, CLAY, 2 * HZ, 1, 1, 1))); dress(base, clay); scene.add(base);
  const box = new BoxGeometry(2 * HX, 1, 2 * HZ);
  /** Paint as frosted glass lit from above: as bright at each depth as the solver says, and as clear as the solver says. */
  const face = (side: typeof BackSide | typeof FrontSide, front: number) => { const m = new Mesh(box, new ShaderMaterial({ glslVersion: GLSL3, transparent: true, depthWrite: false, side, uniforms: { ...u, uT, uClear, uTint, uDay, uDepthLight } as Record<string, IUniform>,
    vertexShader: `out vec3 vP, vN; void main(){ vec4 p=modelMatrix*vec4(position,1.); vP=p.xyz; vN=normal; gl_Position=projectionMatrix*viewMatrix*p; }`,
    fragmentShader: /* glsl */`in vec3 vP, vN; out vec4 frag; uniform vec3 uEye, uSun, uTint; uniform float uT, uClear, uDay; uniform sampler2D uDepthLight; ${NOISE}
      void main(){ if(vN.y<-.5) discard; vec3 v=normalize(uEye-vP); float z=clamp(-vP.y/uT,0.,1.), lv=texture(uDepthLight,vec2(mix(.016,.984,z),.5)).r, top=step(.5,vN.y); float fr=pow(1.-abs(dot(v,vN)),3.);
        float px=length(fwidth(vP)); float g=mix(fbm3(vP*6.),.47,smoothstep(.06,.4,px)), f=mix(vn3(vP*26.),.5,smoothstep(.02,.09,px)), ff=mix(vn3(vP*110.),.5,smoothstep(.004,.02,px));
        float l=mix(.30,1.-exp(-1.25*lv),uDay); vec3 deep=mix(vec3(.24,.32,.50),vec3(.80,.87,.97),uDay), body=mix(deep,vec3(1.,1.,.99),l); body=mix(body,vec3(.62,.70,.80),uClear*.6); body*=uTint*(.70+.30*g+.24*f+.10*ff);
        float a=${front > 0 ? '.93' : '.95'}*(1.-.84*uClear)+fr*.10; if(top>.5){ body=vec3(1.05,1.05,1.05)*uTint*(.70+.30*g+.22*f+.16*ff)*mix(.35,1.05,uDay); a=mix(.97,.22,uClear)+fr*.3*uClear;
          float close=smoothstep(6.5,2.4,distance(vP,uEye)); if(close>0.){ float lit=0., gap=1.; for(int k=0;k<2;k++){ vec2 w=vP.xz*(k==0?19.:43.)+float(k)*7.3, c=floor(w); for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 h=c+vec2(i,j), o=vec2(h21(h),h21(h+37.7)), q=w-h-o; float R=.42+.34*h21(h+11.3), d=length(q)/R; if(d<1.){ float z=sqrt(1.-d*d), l=.50+.50*dot(vec3(q/R,z),normalize(vec3(-.45,-.5,.75))); lit=max(lit,l*(.80+.20*h21(h+3.1))); gap=min(gap,d); } } } body=mix(body,vec3(1.08,1.08,1.09)*uTint*mix(.34,1.04,lit)*mix(.35,1.05,uDay),close*.85); } }
        vec2 q=abs(vec2(vP.x/${HX.toFixed(1)},vP.z/${HZ.toFixed(1)})); float rim=smoothstep(.05*1.,0.,-vP.y)*(1.-top); body+=vec3(.22)*rim*uDay; a=max(a,rim*.9*(1.-uClear*.6));
        frag=vec4(body,clamp(a,0.,1.)); }` })); m.renderOrder = front > 0 ? 3 : 2; scene.add(m); return m; };
  const inner = face(BackSide, 0), outer = face(FrontSide, 1);

  // ---------- the light paths
  const uGrow = { value: 1 }, uShow = { value: 1 }, uQuiet = { value: new Vector4(1, 0, 0, 0) }, uFull = { value: new Vector2(1, 1) }, CORE = `float inside=step(P.y,0.)*step(-uT-.02,P.y);`;
  const threads = new Ribbons({ additive: false, tint: 'P.y<-.01?vec3(.90,.62,.30):mix(vec3(1.,1.2,3.),vec3(1.,.96,.9),smoothstep(.1,.6,b))', decl: `uniform float uGrow, uShow, uT, uClear; uniform vec3 uEye; uniform vec4 uQuiet; uniform vec2 uFull; float calmed(){ return smoothstep(uQuiet.x,uQuiet.x-.05,gl_FragCoord.y/uFull.y); }`, shared: { uTime: u.uTime, uEye: u.uEye }, uniforms: { uGrow, uShow, uT, uClear, uQuiet, uFull },
    light: `${CORE} vec3 q=abs(P); if(P.y<0.&&(q.x>${HX.toFixed(1)}||q.z>${HZ.toFixed(1)})) return 0.; vec3 d=normalize(uEye-P), t=(vec3(sign(d.x)*${HX.toFixed(1)},0.,sign(d.z)*${HZ.toFixed(1)})-P)/d; float w=max(0.,min(min(t.x,t.z),d.y>0.?t.y:1e5)); float roof_=step(t.y,min(t.x,t.z))*step(0.,d.y); float haze=mix(1.,exp(-w*.075)*mix(1.,.22,roof_*(1.-uClear)),inside);
      float g=uGrow*(26.+id*22.); float lead=smoothstep(g,g-.6,s); if(lead<=0.) return 0.; float ghost=step(9.,tag), fate=mod(tag,10.); float a=fract((s-uTime*2.1+id*40.)/22.), pulse=pow(a,26.)*2.6*(1.-ghost); float b=mix(.60,.16,ghost)+pulse+exp(-abs(s-g)*1.4)*2.*(1.-step(1.,uGrow)); b*=P.y>0.?smoothstep(2.5,8.,distance(P,uEye))*(s>7.9?.62:.95)*smoothstep(0.,2.,s)*(s>7.9?smoothstep(len,len-4.,s):1.):smoothstep(1.5,5.,distance(P,uEye)); float star=step(4.5,tag)*step(tag,9.); b*=mix(.62,1.9,star); haze=mix(haze,1.,star); return calmed()*b*haze*lead*uShow; ` });
  threads.uniforms.uWidth.value = .022; threads.uniforms.uGain.value = 1.35; threads.mesh.renderOrder = 4; scene.add(threads.mesh);
  const ends = new Ribbons({ additive: false, decl: 'uniform float uGrow, uShow;', shared: { uTime: u.uTime }, uniforms: { uGrow, uShow }, light: 'return uShow*smoothstep(.45,1.,uGrow)*(1.6+.5*sin(uTime*2.+id*30.));' }); ends.uniforms.uWidth.value = .20; ends.uniforms.uCap.value = 1; ends.uniforms.uMinPx.value = 6; ends.mesh.renderOrder = 7; scene.add(ends.mesh);
  let light: LightData | null = null, grow = 1; const spot = v3(0, 0, 0); let spotted = false; const ROSE = lin('#ff2f6e');
  const draw = (d: LightData) => {
    const lines: Line[] = [], dots: Line[] = []; let star = -1; { let best = 0; d.rays.forEach((r, i) => { const deep = Math.max(...r.pts.filter((_, k) => k % 3 === 2)), z = frac(Math.sin(i * 12.9898 + 4.1) * 43758.5453), x = Math.abs(frac(i * .7548777 + .17) - .5); if (r.exit && r.pts.length > 18 && (!stage.moment.tall || i % 2)) { const v = deep / d.thickness + z * .8 - x; if (v > best) { best = v; star = i; } } }); } /* one path stands out, so the eye can follow it all the way */ const put = (r: LightData['rays'][number], i: number, ghost = false) => {
      const x = (frac(i * .7548777 + .17) * 2 - 1) * HX * .86, z = (frac(Math.sin(i * 12.9898 + 4.1) * 43758.5453) * 2 - 1) * HZ * .86, col = SUN[r.band], p: number[] = ghost ? [] : [x + 2.2, 7.4, z + 1.1]; for (let k = 0; k < r.pts.length; k += 3) p.push(x + r.pts[k] / 100, -r.pts[k + 2] / 100, z + r.pts[k + 1] / 100);
      const m = p.length; if (r.exit && !ghost) { const far = 3.6 + 3.6 * frac(i * .7071 + .3); p.push(p[m - 3] + r.exit[0] * far, p[m - 2] + Math.abs(r.exit[2]) * far, p[m - 1] + r.exit[1] * far); } else if (!r.exit && !r.cut && !ghost && Math.abs(p[m - 3]) < HX && Math.abs(p[m - 1]) < HZ) dots.push({ pts: [p[m - 3], p[m - 2], p[m - 1], p[m - 3] + .001, p[m - 2], p[m - 1]], color: ROSE, id: frac(i * .31), tag: 0 });
      lines.push({ pts: p, color: col, id: frac(i * .618), tag: ({ absorbed: 0, out: 1, roof: 2 })[r.fate] + (ghost ? 10 : i === star ? 5 : 0) }); };
    d.rays.forEach((r, i) => { if (!stage.moment.tall || i % 2) put(r, i); /* half of them on a phone, where a hundred would blur into one */ }); threads.set(lines); ends.set(dots); spotted = dots.length > 0; if (spotted) { const best = dots.map(q => q.pts).sort((a, b) => (b[2] + b[0] * .4 + b[1]) - (a[2] + a[0] * .4 + a[1]))[0]; spot.set(best[0], best[1], best[2]); }
    const top = Math.max(...d.depth, .01); flux.set(d.depth.map(v => v / Math.max(1, top) * Math.min(top, 3.2))); tex.needsUpdate = true;
  };
  // one trace at a time, always ending with the newest recipe
  let busy = false, again = false; const retrace = async () => { if (busy) { again = true; return; } busy = true; do { again = false; try { const d = await trace(st, st.recipe, st.film, st.coarse || !light, () => again); if (!d) continue; const fresh = !light || light.draft !== d.draft || d.thickness !== light.thickness || light.roof !== d.roof; light = d; draw(d); if (fresh && !st.coarse && !stage.moment.still) grow = 0; if (d.draft && !st.coarse) again = true; stage.wake(); } catch (x) { console.error('light', x); } } while (again); busy = false; };
  const look_ = () => { const lam = st.engine.info.lam, c = [[.58, .68], [.51, .57], [.43, .49]].map(([a, b]) => { let t = 0, n = 0; for (let i = 0; i < 145; i++) if (lam[i] >= a && lam[i] <= b) { t += st.film.rNormal[i]; n++; } return clamp((t / n + st.film.toRoof) / .97); }); uTint.value.setRGB(c[0], c[1], c[2]); };
  let wait = 0; const onFilm = () => { look_(); clearTimeout(wait); wait = window.setTimeout(() => void retrace(), st.coarse ? 0 : 140); stage.wake(); }; st.on('film', onFilm); look_(); await retrace();
  const day = () => { uDay.value = st.scene.w.sun > 0 ? 1 : 0; stage.wake(); }; st.on('scene', day); day();

  // ---------- the shot, page time 2 to 3: out of the white surface to the whole block, slowly round it, and back down into it
  const turn = track([[2, 0, 1.25], [2.10, .30, .62], [2.24, .42, .30], [2.72, -.16, .24], [2.86, -.10, .55], [3, 0, 1.2]]), tmp: number[] = [], A = new Vector3(), B = new Vector3();
  let clearNow = clamp((st.film.toRoof - .06) / .5), tNow = uT.value; const labels = ['paint', 'tile', 'heat'].map(name => ({ name, at: v3(0, 0, 0), on: true }));
  return { scene, camera, env: e, labels, light: () => light, alive: () => true,
    resize(m) { for (const r of [threads, ends]) r.uniforms.uView.value.set(m.w, m.h); },
    update(m, L) {
      const k = m.still ? 1 : 1 - Math.exp(-m.dt * 5); grow = Math.min(1, grow + m.dt / 2.2); if (m.still || stage.manual) grow = 1; uGrow.value = grow * (2 - grow); clearNow += (clamp((st.film.toRoof - .06) / .5) - clearNow) * (stage.manual ? 1 : k); tNow += (st.recipe.thickness / 100 - tNow) * (stage.manual ? 1 : k); uClear.value = smooth(0, 1, clearNow); uWarm.value = clamp(st.film.toRoof * 3) * uDay.value; uT.value = tNow;
      for (const f of [inner, outer]) { f.scale.y = tNow; f.position.y = -tNow / 2; } base.position.y = -tNow - CLAY / 2; e.sun.aimIfNeeded([0, -tNow, 0, 11], u.uSun.value);
      const t = m.T, room = stage.room(t), foot = 1 - room[0], wide = glide(2, 2.22, t) * (1 - glide(2.76, 3, t)), low = tNow + CLAY, q = fit(m, room, 2 * HX * (m.tall ? 1.42 : 1.16), low + 3.3 + HZ * .72, 30, .95);
      turn(t, tmp); const yaw = tmp[0] + (m.mx * .05 + Math.sin(m.clock * .13) * .012) * wide, pitch = tmp[1] - m.my * .02 * wide, far = Math.exp(mix(Math.log(1.5), Math.log(q.dist), wide)); B.set(0, mix(0, (3.3 - low) / 2 - HZ * .16, wide), 0);
      A.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(far).add(B); shoot(camera, m, A, B, 30, 0, q.sy * wide);
      const night = 1 - uDay.value; backdrop(e, m.side < 0 ? .9 : room[0], stage.pixels.y, night); uStars.value = night; u.uAmb.value = mix(.70, .30, night); (u.uSunCol.value as Color).setRGB(mix(1.62, .30, night), mix(1.50, .42, night), mix(1.30, .74, night));
      uQuiet.value.x = mix(1.1, foot - .01, glide(2.06, 2.2, t) * (1 - glide(2.8, 2.92, t))); uFull.value.copy(stage.pixels as Vector2); uShow.value = uDay.value * (1 - glide(2.93, 3, t) * .5);
      labels[0].at.set(-HX, -tNow / 2, HZ); labels[1].at.set(-HX, -tNow - 1.2, HZ); labels[2].at.copy(spot); labels[2].on = spotted && uDay.value > 0 && uGrow.value > .9;
      L.exposure = 1; L.glow = .3; L.vignette = .04; L.veil.copy(PAPER); L.veilBy = .35 * (1 - glide(2, 2.08, m.T));
    } };
}
