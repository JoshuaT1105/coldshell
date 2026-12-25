/** The grain is an egg. The egg sits in a tray, the tray in a wall, and the wall is every egg one roof would take, next to a person
 *  at the same scale. Then the eggs lift off into the dark. Metres. */
import { Color, Group, Matrix4, Mesh, PerspectiveCamera, PlaneGeometry, Quaternion, Scene, Vector3, type InstancedMesh, type Vector4 } from 'three';
import type { Store } from '../../store.ts';
import { DEFAULT } from '../../store.ts';
import { EGG, eggs as count, fitWall, TRAY } from '../../sections/shell-model.ts';
import { clamp, dome, dress, env, glide, lit, mix, rng, seeded, track, v3, PAPER } from '../kit.ts';
import { figure } from '../figure.ts';
import { crowd, egg } from '../shapes.ts';
import { shoot, type Act, type Stage } from '../stage.ts';
import { Globe, globeShot, GLOBE_FOV, turned } from '../globe.ts';
import { breed } from './breed.ts';

const H = EGG.h;
/** A hen's egg: cream to brown, mottled, speckled, finely pitted. Seed: x pattern, y colour. */
export const EGGSHELL = /* glsl */`vec3 q=vO; float mot=fbm3(q*6.+vSeed.x*37.), pit=vn3(q*120.), n1=vn3(q*21.+vSeed.x*53.), n2=vn3(q*52.+vSeed.y*41.); vec3 cream=vec3(.87,.76,.62), buff=vec3(.80,.60,.42), brown=vec3(.62,.37,.22); float tone=vSeed.y; vec3 base=tone<.6?mix(cream,buff,tone/.6):mix(buff,brown,(tone-.6)/.4);
  s.albedo=base*(.90+.18*mot); float sp=smoothstep(.79,.86,n1)*.45+smoothstep(.83,.90,n2)*.55; s.albedo=mix(s.albedo,base*vec3(.46,.34,.27),clamp(sp,0.,1.)*.75); s.albedo=mix(s.albedo,vec3(.90,.84,.75)*(.93+.07*mot),uBare); s.wrap=.35; s.gloss=.20*(1.-uBare);
  float near=smoothstep(.9,.1,distance(vP,uEye)); if(near>0.) s.n=bump(s.n,vP,(pit*.00007+mot*.0002)*near,1.);`;
export async function eggWall(stage: Stage, st: Store): Promise<Act & { labels: { name: string; at: Vector3 }[] }> {
  const e = env(), u = e.uniforms, scene = new Scene(), camera = new PerspectiveCamera(30, 1, .02, 80), full = stage.tier === 'full'; const sky = dome(e, { uDisc: { value: 0 }, uStars: { value: 0 } }), flat = u.uFlat.value as Vector4, paper = PAPER; scene.add(sky);
  (u.uSun.value as Vector3).set(-.42, .72, .62).normalize(); (u.uSunCol.value as Color).setRGB(1.5, 1.38, 1.2); for (const [k, v] of [['uZenith', '#dfe7f2'], ['uMid', '#e6eaf0'], ['uHorizon', '#efece6'], ['uGroundCol', '#d9c8b4']]) (u[k].value as Color).set(v); u.uAmb.value = .62;

  const uFill = { value: 1 }, uLift = { value: 0 }, uNight = { value: 0 }, uBare = { value: 0 }, uMid2 = { value: new Vector3() }, uGather = { value: 0 }, uBall = { value: new Vector3() }, uDim = { value: 0 }, uClear = { value: 0 }, BALL = 1.2;
  const MOVE = /* glsl */`vec3 c=(M*vec4(0.,0.,0.,1.)).xyz; float r1=fract(aSeed.x*17.31+aSeed.w*3.7), r2=fract(aSeed.x*71.7), r3=fract(aSeed.x*133.1+aSeed.y);
    float a=clamp(uFill*3.4-aSeed.w*2.3-r1*.1,0.,1.); a=a*a*(3.-2.*a); vec3 to=c; to.z+=(1.-a)*(1.-a)*(.35+.8*r1); to.y+=(1.-a)*(1.-a)*(.5+.5*r2); float size=smoothstep(0.,.5,a);
    if(uLift>0.){ float b=clamp(uLift*1.7-r1*.7,0.,1.); b=b*b*(3.-2.*b); vec3 cloud=uMidst+vec3(mix(-7.,7.,r1),mix(-3.6,4.2,r2),mix(-6.,4.,r3))+vec3(sin(uTime*.12+r2*40.),cos(uTime*.10+r1*40.),sin(uTime*.09+r3*40.))*.22; to=mix(to,cloud,b); size*=mix(1.,.8+1.1*r3,b); float g=b*(r2*6.+uTime*.12*(r1-.5)); mat2 R=mat2(cos(g),sin(g),-sin(g),cos(g)); cloud.xy=uMidst.xy+(cloud.xy-uMidst.xy)*(1.+uDim*1.1); cloud.z-=uDim*13.; size*=1.-uDim*smoothstep(.30,.34,fract(r2*7.7+r1)); size*=mix(1.,.0,uClear*(1.-clamp(uGather*4.,0.,1.))); float w=b*(r3-.5)*.9; mat2 Y=mat2(cos(w),sin(w),-sin(w),cos(w)); vec3 l=p-c; l.xz=Y*l.xz; l.xy=R*l.xy; n.xz=Y*n.xz; n.xy=R*n.xy; p=c+l; if(uGather>0.){ float gt=clamp(uGather*1.5-r3*.5,0.,1.); gt=gt*gt*(3.-2.*gt); float z1=r2*2.-1., ph=r1*6.28318; vec3 on=uBall+BALL*vec3(sqrt(1.-z1*z1)*cos(ph),z1,sqrt(1.-z1*z1)*sin(ph)); vec3 sw=on-to; to=mix(to,on,gt)+vec3(sw.z,0.,-sw.x)*.30*gt*(1.-gt); size=mix(size,1.15,gt); } }
    p=to+(p-c)*size;`.replace('BALL', BALL.toFixed(2));
  const shell = lit(e, { vars: 'uniform float uFill, uLift, uGather, uDim, uClear; uniform vec3 uMidst, uBall;', decl: 'uniform float uBare, uLift, uDim, uGather;', uniforms: { uClear, uFill, uLift, uMidst: uMid2, uBare, uGather, uBall, uDim }, shape: MOVE, surface: `${EGGSHELL} { float q=uDim*(1.-uGather); s.albedo=mix(s.albedo,vec3(dot(s.albedo,vec3(.33)))*vec3(.10,.17,.34),q*.92); } s.ao=mix(mix(.20,1.,smoothstep(-.10,.30,vO.z)),1.,uLift);` });
  const uBareHero = { value: 1 }, heroShell = lit(e, { vars: 'uniform float uLift;', decl: 'uniform float uBare;', uniforms: { uBare: uBareHero, uLift }, surface: `${EGGSHELL} s.ao=mix(mix(.30,1.,smoothstep(-.10,.30,vO.z)),.72+.28*smoothstep(-.5,.4,vO.y),uBare);` });
  // moulded grey pulp: cups between raised pegs
  const pulp = lit(e, { vars: 'uniform float uFill, uLift, uGather, uDim, uClear; uniform vec3 uMidst, uBall;', uniforms: { uClear, uFill, uLift, uMidst: uMid2, uGather, uBall, uDim }, double: true,
    shape: `vec2 g=vec2(o.x/${EGG.dx}, o.y/${EGG.dy})*3.14159; float peg=pow(abs(sin(g.x))*abs(${TRAY.rows % 2 ? 'cos' : 'sin'}(g.y)),1.4); p.z+=.030*peg-.016; vO=vec3(o.xy,peg); ${MOVE.replace('if(uLift>0.){', 'if(uLift>0.){ size*=1.-smoothstep(0.,.4,uLift);').replace('size=mix(size,1.15,gt);', '')}`,
    surface: `vec3 fl=normalize(cross(dFdx(vP),dFdy(vP))); if(dot(fl,v)<0.) fl=-fl; float far=smoothstep(1.,5.,distance(vP,uEye)); s.n=normalize(mix(fl,vec3(0.,0.,1.),far)); float f=vn3(vP*900.); s.albedo=vec3(.66,.645,.62)*(.88+.2*f*(1.-far)); s.ao=mix(.18,1.,smoothstep(-.1,1.,vO.z)); s.wrap=.2;` });
  const cloth = lit(e, { surface: `s.albedo=vec3(.055,.15,.42); s.wrap=.25; s.gloss=.10; s.ao=.55+.45*smoothstep(0.,.5,vP.y);` });
  const floor = lit(e, { decl: 'uniform float uNight, uFill, uLift; uniform vec4 uWall;', uniforms: { uNight, uLift, uFill, uWall: { value: null } }, cast: false, blend: true, surface: `float lit_=shadowAt(vP,vec3(0.,1.,0.)); float dz=max(vP.z-.02,0.), dx=max(abs(vP.x-uWall.x)-uWall.y,0.); float con=exp(-dz*5.-dx*5.)*step(-.02,vP.z)*uFill+.55*exp(-length((vP.xz-uWall.zw)*vec2(1.,.8))*7.); s.albedo=vec3(0.); s.emit=vec3(.42,.30,.22)*.18; s.alpha=clamp((1.-lit_)*.26+con*.42,0.,.7)*(1.-smoothstep(0.,.25,uLift));` });
  const uWall = floor.material.uniforms.uWall as { value: number[] | Vector4 }; uWall.value = [0, 1, 0, 0];

  const ground = new Mesh(seeded(new PlaneGeometry(60, 40))); ground.rotation.x = -Math.PI / 2; scene.add(dress(ground, floor)); ground.renderOrder = 1;
  const person = new Mesh(seeded(figure(full ? .017 : .025))); scene.add(dress(person, cloth));
  const hero = new Mesh(seeded(egg(56, 72), .37)); hero.scale.setScalar(H); scene.add(dress(hero, heroShell));
  { const s = hero.geometry.getAttribute('aSeed'); for (let i = 0; i < s.count; i++) s.setXYZW(i, .37, .30, 0, 0); }

  // ---------- the wall
  const wall = new Group(); scene.add(wall); let W = 1, T = 1, n = 0, shape = ''; const M = new Matrix4(), Q = new Quaternion(), S = new Vector3(), Z = v3(0, 0, 1), heroAt = new Vector3();
  const low = egg(7, 8, Math.PI * 1.16, -Math.PI * .58), fine = egg(30, 30, Math.PI * 1.3, -Math.PI * .65), board = new PlaneGeometry(TRAY.w - .004, TRAY.h - .004, full ? 30 : 12, full ? 25 : 10);
  const build = () => {
    const total = count(st.recipe), tall = stage.moment.tall, f = fitWall(Math.max(1, total), count(DEFAULT), tall ? 1.02 : 1.72, 1), key = `${total}|${f.rows}|${f.cols}`; if (key === shape) return; shape = key; n = total; for (const c of [...wall.children]) { wall.remove(c); (c as InstancedMesh).geometry.dispose(); (c as InstancedMesh).dispose?.(); }
    W = f.cols * TRAY.w; T = f.rows * TRAY.h; const r = rng(12), trays = Math.ceil(total / TRAY.n), hc = f.cols - 1, hr = Math.min(f.rows - 1, Math.floor(1.12 / TRAY.h)), far: { m: Matrix4; seed: [number, number, number, number] }[] = [], near: typeof far = [], boards: typeof far = []; let put = 0;
    for (let c = 0; c < f.cols; c++) for (let j = 0; j < f.rows; j++) { const t = c * f.rows + j; if (t >= trays) break; const x0 = -W / 2 + c * TRAY.w, y0 = j * TRAY.h + .008, close = Math.hypot(c - hc, j - hr), order = clamp(close / Math.hypot(f.cols, f.rows * .7)); boards.push({ m: new Matrix4().makeTranslation(x0 + TRAY.w / 2, y0 + TRAY.h / 2 - .004, -.004), seed: [r(), 0, 0, order] });
      for (let i = 0; i < TRAY.n && put < total; i++, put++) { const x = x0 + .008 + EGG.dx * (i % TRAY.cols + .5), y = y0 + EGG.dy * (Math.floor(i / TRAY.cols) + .5), k = .96 + r() * .07, seed: [number, number, number, number] = [r(), r() ** .8, 0, order]; Q.setFromAxisAngle(Z, (r() - .5) * .16); if (c === hc && j === hr && i === 14) { heroAt.set(x, y, .004); continue; } (close < 1.6 ? near : far).push({ m: M.compose(v3(x, y, .004), Q, S.setScalar(H * k)).clone(), seed }); } }
    if (total) { if (far.length) wall.add(dress(crowd(low, shell.material, far), shell)); if (near.length) wall.add(dress(crowd(fine, shell.material, near), shell)); wall.add(dress(crowd(board, pulp.material, boards), pulp)); }
    if (total && heroAt.lengthSq() === 0) heroAt.set(0, 1, .004); hero.position.copy(heroAt); hero.visible = total > 0; wall.children.forEach(c => { c.renderOrder = 0; }); person.position.set(W / 2 + .62, 0, .55); person.rotation.y = -1.0; uWall.value = [0, W / 2, W / 2 + .62, .55]; uMid2.value.set(0, T / 2, 1); e.sun.dirty = true; stage.wake();
  };
  st.on('recipe', build); build();
  // ---------- the search stands in the middle of the lifted eggs; at the end everything gathers into the Earth
  const hunt = breed(stage, e, uGather, uBall, BALL), earth = new Globe(u.uEye, u.uTime, full); scene.add(hunt.group, earth.group); earth.spread.value = 0; earth.group.visible = false; const heart = new Vector3(0, 1.6, 0), C = new Vector3(), D = new Vector3();

  // ---------- the shot, page time 4 to 6
  const back = track([[4, Math.log(H * 1.9375)], [4.05, Math.log(H * 1.9375)], [4.2, Math.log(.52)], [4.5, 0], [4.7, .06], [5, .02], [6, -.16]]), out: number[] = [], A = new Vector3(), B = new Vector3(), mid = new Vector3(); const labels = [{ name: 'wall', at: new Vector3() }, ...hunt.labels];
  return { scene, camera, env: e, labels, hover: (x: number, y: number) => stage.moment.T > 5.1 && stage.moment.T < 5.86 ? hunt.hover(x, y, camera) : null, alive: () => true, resize: m => { build(); hunt.resize(m.w, m.h); },
    update(m, L) {
      const t = m.T, tall = m.tall, near = Math.exp(back(Math.min(t, 4.2), out)[0]), wide = glide(4.12, 4.5, t), fov = 30, room = W + 1.5, band = stage.zone(4), fit = Math.max((tall ? Math.max(T, 1.75) / Math.max(.2, band[1] - band[0] - .05) : T + 1.75) / (2 * Math.tan(fov * Math.PI / 360)), room / (2 * Math.tan(fov * Math.PI / 360) * m.aspect) * (tall ? 1.02 : 1.86)), lift = glide(4.70, 5.06, t);
      const dist = Math.exp(mix(Math.log(near), Math.log(fit), wide)) * (1 - lift * .16) * (1 + m.side * 1.3 * wide); mid.set(.5, T * .5 + (tall ? 0 : .50), 0); B.lerpVectors(heroAt, mid, glide(4.16, 4.5, t)); const drop = (.02 / 1.858) * H * (1 - glide(4.05, 4.2, t)); if (t < 4.2) B.y += 0;
      const yaw = -.42 * glide(4.06, 4.26, t) * (1 - glide(4.26, 4.6, t)) + .10 * glide(4.4, 5, t) - .10 + .10 * (1 - glide(4.05, 4.2, t)) + m.mx * .03 * wide + lift * .2, pitch = .02 * wide - m.my * .012 * wide; A.set(Math.sin(yaw) * dist, drop + Math.sin(pitch) * dist, Math.cos(yaw) * dist).add(B); A.y = Math.max(A.y, .25);
      camera.near = Math.max(.02, dist * .08); camera.far = 60; let sx = tall ? 0 : .33 * wide * (1 - lift), sy = tall ? (1 - band[0] - band[1]) * wide : 0, see = dist, lens = fov;
      const into = glide(4.86, 5.16, t), turn = glide(5.46, 5.62, t), out_ = glide(5.86, 5.99, t); heart.set(0, T / 2 + .1, 0); uBall.value.copy(heart); hunt.group.position.copy(heart); hunt.group.visible = t > 4.9; uDim.value = into; uClear.value = glide(5.06, 5.24, t); wall.visible = uClear.value < .999 || t > 5.86; uGather.value = lin2(5.87, 5.975, t);
      if (into > 0) { const z0 = stage.zone(5, 0), z1 = stage.zone(5, 1), b5 = [mix(tall ? z0[0] : Math.min(z0[0], .25), z1[0], turn), mix(z0[1], z1[1], turn)], tn = Math.tan(fov * Math.PI / 360), cw = tall ? 2.55 : 4.7, room5 = tall ? Math.min(.86, (b5[1] - b5[0]) * 1.05)  : .57, d5 = Math.max(cw / (2 * tn * m.aspect * (tall ? .84 : room5)), 3.6 / (2 * tn * (tall ? Math.max(.28, b5[1] - b5[0] - .02) : Math.min(.86, 1 - b5[0])))) * (1 + m.side * 1.6), y5 = mix(tall ? -.42 : -.56, 0, turn) + m.mx * .06 + Math.sin(m.clock * .13) * .035 * (1 - turn), p5 = mix(.24, 0, turn) - m.my * .03;
        C.set(0, 0, mix(-1.2, 0, turn)).add(heart); D.set(Math.sin(y5) * Math.cos(p5), Math.sin(p5), Math.cos(y5) * Math.cos(p5)).multiplyScalar(d5).add(C); let x5 = tall ? 0 : .355, y6 = tall ? 1 - b5[0] - b5[1] : -b5[0] + .07;
        const g = globeShot(stage, m, t), d6 = g.far * BALL; C.lerp(heart, out_); D.sub(C).normalize().lerp(Z, out_).normalize(); const far5 = mix(d5, d6, out_); D.multiplyScalar(far5).add(C); x5 = mix(x5, g.sx, out_); y6 = mix(y6, g.sy, out_);
        A.lerp(D, into); B.lerp(C, into); sx = mix(sx, x5, into); sy = mix(sy, y6, into); lens = mix(fov, GLOBE_FOV, out_); see = mix(dist, far5, into); camera.near = Math.max(.05, see * .04); }
      shoot(camera, m, A, B, lens, sx, sy); hunt.update(turn, glide(5.64, 5.75, t), out_); { const k = glide(5.915, 5.985, t); earth.group.visible = k > 0; earth.group.position.copy(heart); earth.group.scale.setScalar(BALL * mix(.72, 1.0, k)); const f = turned(); earth.face(f.lat, f.lon); earth.air.value = k; }
      uFill.value = lin2(4.05, 4.5, t); uLift.value = lift; uBareHero.value = 1 - glide(4.02, 4.14, t); hero.visible = n > 0 && lift < .02; person.visible = t > 4.12 && lift < .35; person.position.y = -lift * 6; ground.visible = t > 4.12;
      const dark = glide(4.70, 4.85, t); uNight.value = dark; u.uSpace.value = dark * .985; const blue = glide(4.68, 4.79, t); flat.set(mix(paper.r, .12, blue), mix(paper.g, .33, blue), mix(paper.b, .86, blue), 1 - dark); u.uVoid.value = glide(4.86, 5.12, t); u.uFog.value = mix(.0001, .030, dark); (u.uFog as { value: number }).value = Math.max(u.uFog.value, .004); u.uAmb.value = mix(.62, 1.3, dark);
      e.sun.aimIfNeeded(t < 4.12 ? [heroAt.x, heroAt.y, 0, .2] : [.4, T / 2, 0, Math.hypot(W + 2.4, T + 1) / 2 + .3], u.uSun.value); if (t > 4.08 && t < 5.2) e.sun.dirty = e.sun.dirty || Math.abs(t - was) > 1e-5; was = t; void mix;
      labels[0].at.set(0, T, 0); L.exposure = 1; L.glow = mix(.12, .5, dark); L.focus = Math.max(dist, .08); L.blur = 0; L.vignette = mix(.05, .25, dark); L.wordAt = mix(fit + 1.2, see * .55, into); L.metres = 2 * see * Math.tan(fov * Math.PI / 360);
    } };
}
let was = 0; const lin2 = (a: number, b: number, t: number) => clamp((t - a) / (b - a));
