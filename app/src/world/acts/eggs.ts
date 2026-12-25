/** The grain is an egg. The egg sits in a tray, the tray in a wall, and the wall is every egg one roof would take, next to a person
 *  at the same scale. Page time 4 to 5. Metres. */
import { Color, Group, Matrix4, Mesh, PerspectiveCamera, PlaneGeometry, Quaternion, Scene, Vector3, type InstancedMesh, type Vector4 } from 'three';
import type { Store } from '../../store.ts';
import { DEFAULT } from '../../store.ts';
import { EGG, eggs as count, fitWall, TRAY } from '../../sections/shell-model.ts';
import { clamp, dress, env, glide, lit, mix, rng, seeded, track, v3, WHITE } from '../kit.ts';
import { figure } from '../figure.ts';
import { crowd, egg, EGGSHELL } from '../shapes.ts';
import { eggLens, fit, shoot, type Act, type Stage } from '../stage.ts';

const H = EGG.h;
export async function eggWall(stage: Stage, st: Store): Promise<Act & { labels: { name: string; at: Vector3 }[] }> {
  const e = env(), u = e.uniforms, scene = new Scene(), camera = new PerspectiveCamera(30, 1, .02, 80), full = stage.tier === 'full'; scene.background = WHITE.clone();
  (u.uSun.value as Vector3).set(-.42, .72, .62).normalize(); (u.uSunCol.value as Color).setRGB(1.5, 1.38, 1.2); for (const [k, v] of [['uZenith', '#e6eefa'], ['uMid', '#ecf2fb'], ['uHorizon', '#f1f5fc'], ['uGroundCol', '#dbe4f2']]) (u[k].value as Color).set(v); u.uAmb.value = .74;

  const uFill = { value: 1 }, uBare = { value: 0 };
  /** Every egg and tray flies in from the front, the ones near the first egg first. */
  const MOVE = /* glsl */`vec3 c=(M*vec4(0.,0.,0.,1.)).xyz; float r1=fract(aSeed.x*17.31+aSeed.w*3.7), r2=fract(aSeed.x*71.7);
    float a=clamp(uFill*3.4-aSeed.w*2.3-r1*.1,0.,1.); a=a*a*(3.-2.*a); vec3 to=c; to.z+=(1.-a)*(1.-a)*(.35+.8*r1); to.y+=(1.-a)*(1.-a)*(.5+.5*r2); p=to+(p-c)*smoothstep(0.,.5,a);`;
  const shell = lit(e, { vars: 'uniform float uFill;', decl: 'uniform float uBare;', uniforms: { uFill, uBare }, shape: MOVE, surface: `${EGGSHELL} s.ao=mix(mix(.20,.55,smoothstep(3.5,8.,distance(vP,uEye))),1.,smoothstep(-.10,.30,vO.z));` });
  const uBareHero = { value: 1 }, heroShell = lit(e, { decl: 'uniform float uBare;', uniforms: { uBare: uBareHero }, surface: `${EGGSHELL} s.ao=mix(mix(.30,1.,smoothstep(-.10,.30,vO.z)),.72+.28*smoothstep(-.5,.4,vO.y),uBare);` });
  // moulded grey pulp: cups between raised pegs
  const pulp = lit(e, { vars: 'uniform float uFill;', uniforms: { uFill }, double: true,
    shape: `vec2 g=vec2(o.x/${EGG.dx}, o.y/${EGG.dy})*3.14159; float peg=pow(abs(sin(g.x))*abs(${TRAY.rows % 2 ? 'cos' : 'sin'}(g.y)),1.4); p.z+=.030*peg-.016; { float h=.0015; vec2 a=vec2(o.x+h,o.y+h)/vec2(${EGG.dx},${EGG.dy})*3.14159; float px=pow(abs(sin(a.x))*abs(${TRAY.rows % 2 ? 'cos' : 'sin'}(g.y)),1.4), py=pow(abs(sin(g.x))*abs(${TRAY.rows % 2 ? 'cos' : 'sin'}(a.y)),1.4); n=normalize(vec3(-(px-peg)*.030/h,-(py-peg)*.030/h,1.)); } vO=vec3(o.xy,peg); ${MOVE}`,
    surface: `float far=smoothstep(1.,5.,distance(vP,uEye)); s.n=normalize(mix(s.n,vec3(0.,0.,1.),far)); float f=vn3(vP*900.); float small=smoothstep(3.5,8.,distance(vP,uEye)); s.albedo=mix(vec3(.80,.80,.79)*(.88+.2*f*(1.-far)),vec3(.80,.68,.56),small*.8); s.ao=mix(mix(.18,1.,smoothstep(-.1,1.,vO.z)),.62,small); s.wrap=.2;` });
  const cloth = lit(e, { surface: `// a visitor in a blue top and navy trousers
    vec3 skin=vec3(.62,.36,.24), hair=vec3(.045,.028,.022), top=vec3(.10,.30,.78), legs=vec3(.035,.055,.14); float arm=step(.150,abs(vO.x))*step(vO.y,1.30)+step(.10,vO.z)*step(1.05,vO.y)*step(vO.y,1.40), hand=step(.3,vO.y)*step(vO.y,.885)*step(.150,abs(vO.x))+step(.27,vO.z)*step(1.05,vO.y)*step(vO.y,1.42);
    s.albedo=vO.y>1.455?(vO.z<.022-(1.64-vO.y)*.22||vO.y>1.665-max(0.,vO.z)*.25?hair:skin):vO.y>.95||arm>.5?top:vO.y<.085?vec3(.9):legs; if(hand>.5) s.albedo=skin; s.wrap=.3; s.gloss=.05; s.ao=.6+.4*smoothstep(0.,.5,vP.y);` });
  const floor = lit(e, { decl: 'uniform float uFill; uniform vec4 uWall;', uniforms: { uFill, uWall: { value: null } }, cast: false, blend: true, surface: `float lit_=shadowAt(vP,vec3(0.,1.,0.)); float dz=max(vP.z-.02,0.), dx=max(abs(vP.x-uWall.x)-uWall.y,0.); float con=exp(-dz*5.-dx*5.)*step(-.02,vP.z)*uFill+.55*exp(-length((vP.xz-uWall.zw)*vec2(1.,.8))*7.); s.albedo=vec3(0.); s.emit=vec3(.20,.23,.32); s.alpha=clamp((1.-lit_)*.52+con*.62,0.,.86);` });
  const uWall = floor.material.uniforms.uWall as { value: number[] | Vector4 }; uWall.value = [0, 1, 0, 0];

  const ground = new Mesh(seeded(new PlaneGeometry(60, 40))); ground.rotation.x = -Math.PI / 2; scene.add(dress(ground, floor)); ground.renderOrder = 1;
  const person = new Mesh(seeded(figure(full ? .017 : .025))); scene.add(dress(person, cloth));
  const hero = new Mesh(seeded(egg(56, 72), .37)); hero.scale.setScalar(H); scene.add(dress(hero, heroShell));
  { const s = hero.geometry.getAttribute('aSeed'); for (let i = 0; i < s.count; i++) s.setXYZW(i, .37, .30, 0, 0); }

  // ---------- the wall
  const wall = new Group(); scene.add(wall); let W = 1, T = 1, n = 0, shape = ''; const M = new Matrix4(), Q = new Quaternion(), S = new Vector3(), Z = v3(0, 0, 1), heroAt = new Vector3();
  const low = egg(7, 8, Math.PI * 1.16, -Math.PI * .58), fine = egg(30, 30, Math.PI * 1.3, -Math.PI * .65), board = new PlaneGeometry(TRAY.w - .004, TRAY.h - .004, full ? 36 : 18, full ? 30 : 15);
  const build = () => {
    const total = count(st.recipe), tall = stage.moment.tall, f = fitWall(Math.max(1, total), count(DEFAULT), tall ? 1.02 : 2.3, 1), key = `${total}|${f.rows}|${f.cols}`; if (key === shape) return; shape = key; n = total; for (const c of [...wall.children]) { wall.remove(c); (c as InstancedMesh).geometry.dispose(); (c as InstancedMesh).dispose?.(); }
    W = f.cols * TRAY.w; T = f.rows * TRAY.h; const r = rng(12), trays = Math.ceil(total / TRAY.n), hc = f.cols - 1, hr = Math.min(f.rows - 1, Math.floor(1.12 / TRAY.h)), far: { m: Matrix4; seed: [number, number, number, number] }[] = [], near: typeof far = [], boards: typeof far = []; let put = 0;
    for (let c = 0; c < f.cols; c++) for (let j = 0; j < f.rows; j++) { const t = c * f.rows + j; if (t >= trays) break; const x0 = -W / 2 + c * TRAY.w, y0 = j * TRAY.h + .008, close = Math.hypot(c - hc, j - hr), order = clamp(close / Math.hypot(f.cols, f.rows * .7)); boards.push({ m: new Matrix4().makeTranslation(x0 + TRAY.w / 2, y0 + TRAY.h / 2 - .004, -.004), seed: [r(), 0, 0, order] });
      for (let i = 0; i < TRAY.n && put < total; i++, put++) { const x = x0 + .008 + EGG.dx * (i % TRAY.cols + .5), y = y0 + EGG.dy * (Math.floor(i / TRAY.cols) + .5), k = .96 + r() * .07, seed: [number, number, number, number] = [r(), r() ** .8, 0, order]; Q.setFromAxisAngle(Z, (r() - .5) * .16); if (c === hc && j === hr && i === 14) { heroAt.set(x, y, .004); continue; } (close < 1.6 ? near : far).push({ m: M.compose(v3(x, y, .004), Q, S.setScalar(H * k)).clone(), seed }); } }
    if (total) { if (far.length) wall.add(dress(crowd(low, shell.material, far), shell)); if (near.length) wall.add(dress(crowd(fine, shell.material, near), shell)); wall.add(dress(crowd(board, pulp.material, boards), pulp)); }
    if (total && heroAt.lengthSq() === 0) heroAt.set(0, 1, .004); hero.position.copy(heroAt); hero.visible = total > 0; wall.children.forEach(c => { c.renderOrder = 0; }); person.position.set(W / 2 + .62, 0, .55); person.rotation.y = -1.0; uWall.value = [0, W / 2, W / 2 + .62, .55]; e.sun.dirty = true; stage.wake();
  };
  st.on('recipe', build); build();
  // ---------- the shot, page time 4 to 5: from one egg back to the whole wall, which then stands still under its words
  const back = track([[4, Math.log(H * 3)], [4.02, Math.log(H * 3)], [4.13, Math.log(.75)]]), out: number[] = [], A = new Vector3(), B = new Vector3(), mid = new Vector3(), FOV = 30; const labels = [{ name: 'wall', at: new Vector3() }]; let was = -1;
  return { scene, camera, env: e, labels, alive: () => true, resize: build,
    update(m, L) {
      const t = m.T, near = Math.exp(back(Math.min(t, 4.13), out)[0]), bare = n === 0, wide = bare ? 1 : glide(4.05, 4.28, t), high = Math.max(T, 1.75) + .12, broad = W + 1.9, room = stage.room(t), q = fit(m, [room[0], room[1] - (m.tall ? .085 : .02)], broad, high, FOV, m.tall ? .96 : .90);
      const dist = Math.exp(mix(Math.log(near), Math.log(q.dist), wide)) * (bare ? 1 + .5 * (1 - glide(4, 4.28, t)) : 1); mid.set(.42, high / 2 - .02, 0); B.lerpVectors(heroAt, mid, bare ? 1 : glide(4.08, 4.28, t)); const drop = (.02 / 1.858) * H * (1 - glide(4.03, 4.13, t));
      const yaw = -.42 * glide(4.03, 4.15, t) * (1 - glide(4.15, 4.33, t)) - .05 * glide(4.05, 4.18, t) + m.mx * .03 * wide, pitch = .02 * wide - m.my * .012 * wide; A.set(Math.sin(yaw) * dist, drop + Math.sin(pitch) * dist, Math.cos(yaw) * dist).add(B); A.y = Math.max(A.y, .25);
      camera.near = Math.max(.02, dist * .08); camera.far = 60; shoot(camera, m, A, B, mix(eggLens(m), FOV, wide), 0, q.sy * wide);
      uFill.value = lin2(3.985, 4.24, t); uBareHero.value = 1 - glide(4.0, 4.05, t); hero.visible = n > 0; person.visible = ground.visible = bare || t > 4.06; // without eggs only the person stands there, from the start
      e.sun.aimIfNeeded(t < 4.06 && !bare ? [heroAt.x, heroAt.y, 0, .2] : [.4, T / 2, 0, Math.hypot(W + 2.4, T + 1) / 2 + .3], u.uSun.value); if (uFill.value !== was) { was = uFill.value; e.sun.dirty = true; }
      labels[0].at.set(0, T, 0); L.exposure = 1; L.glow = 0; L.vignette = .05; L.veil.copy(WHITE); L.veilBy = bare ? 1 - glide(4, 4.05, t) : 0;
    } };
}
const lin2 = (a: number, b: number, t: number) => clamp((t - a) / (b - a));
