/** Simple backdrops for the second half: eggs adrift above the Earth, then one egg at rest. Each is meant to be replaced by a full act. */
import { Color, Mesh, PerspectiveCamera, PlaneGeometry, Scene, Vector3, Matrix4, Quaternion, type Vector4 } from 'three';
import { EGG } from '../../sections/shell-model.ts';
import { dome, dress, env, glide, lit, mix, rng, seeded, v3, PAPER } from '../kit.ts';
import { crowd, egg } from '../shapes.ts';
import { shoot, type Act } from '../stage.ts';
import { EGGSHELL } from './eggs.ts';

export async function adrift(): Promise<Act> {
  const e = env(), u = e.uniforms, scene = new Scene(), camera = new PerspectiveCamera(30, 1, .1, 80), r = rng(8); scene.add(dome(e, { uDisc: { value: 0 }, uStars: { value: 1 } })); u.uSpace.value = .985; u.uAmb.value = 1.3; u.uFog.value = .03; (u.uSun.value as Vector3).set(-.42, .72, .62).normalize();
  const look = lit(e, { decl: 'uniform float uBare;', uniforms: { uBare: { value: 0 } }, shape: `vec3 c=(M*vec4(0.,0.,0.,1.)).xyz; float a=aSeed.x*6.28+uTime*.1*(aSeed.x-.5); mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a)); vec3 l=p-c; l.xy=R*l.xy; n.xy=R*n.xy; p=c+l+vec3(sin(uTime*.12+aSeed.x*40.),cos(uTime*.1+aSeed.y*40.),0.)*.2;`, surface: EGGSHELL });
  const Q = new Quaternion(), items = Array.from({ length: 260 }, () => ({ m: new Matrix4().compose(v3((r() - .5) * 18, (r() - .5) * 26, -r() * 14), Q.setFromAxisAngle(v3(1, 0, 0), (r() - .5)), v3(1, 1, 1).multiplyScalar(EGG.h * (1.6 + r() * 2))), seed: [r(), r() ** .8, 0, 0] as [number, number, number, number] })); scene.add(dress(crowd(egg(20, 22), look.material, items), look));
  const A = new Vector3(), B = new Vector3(); let seen = true; // the paper sections cover the picture
  return { scene, camera, env: e, alive: () => seen, update(m, L) { seen = m.T < 8.05 || m.T > 9.9; const y = mix(2, -7, (m.T - 6) / 4); A.set(m.mx * .3, y, 9); B.set(0, y, 0); shoot(camera, m, A, B, 30); e.sun.aimIfNeeded([0, 0, 0, 14], u.uSun.value); L.glow = .4; L.vignette = .2; L.wordAt = 50; L.metres = m.T < 7 ? 1.27e7 : 2e4; } };
}
export async function rest(): Promise<Act> {
  const e = env(), u = e.uniforms, scene = new Scene(), camera = new PerspectiveCamera(24, 1, .02, 20), paper = PAPER; scene.background = new Color(paper); (u.uFlat.value as Vector4).set(paper.r, paper.g, paper.b, 1); u.uFog.value = .0; u.uAmb.value = .62; (u.uSun.value as Vector3).set(-.55, .62, .5).normalize(); (u.uSunCol.value as Color).setRGB(1.5, 1.38, 1.2);
  for (const [k, v] of [['uZenith', '#dfe7f2'], ['uMid', '#e6eaf0'], ['uHorizon', '#efece6'], ['uGroundCol', '#d9c8b4']]) (u[k].value as Color).set(v);
  const H = EGG.h, one = new Mesh(seeded(egg(64, 80), .37)), shell = lit(e, { decl: 'uniform float uBare;', uniforms: { uBare: { value: 0 } }, surface: `${EGGSHELL} s.ao=.45+.55*smoothstep(-.05,.02,vP.y-.004)*smoothstep(-.6,.5,s.n.y+.3);` }); one.scale.setScalar(H); one.rotation.set(0, .5, 1.42); one.position.y = EGG.w / 2; scene.add(dress(one, shell)); { const s = one.geometry.getAttribute('aSeed'); for (let i = 0; i < s.count; i++) s.setXYZW(i, .37, .42, 0, 0); }
  const table = lit(e, { cast: false, blend: true, surface: `float l=shadowAt(vP,vec3(0.,1.,0.)); float con=exp(-dot(vP.xz,vP.xz)/(.017*.017)); s.albedo=vec3(0.); s.emit=vec3(.10,.065,.045); s.alpha=clamp((1.-l)*.30+con*.55,0.,.75);` }), floor = new Mesh(seeded(new PlaneGeometry(3, 3))); floor.rotation.x = -Math.PI / 2; scene.add(dress(floor, table)); floor.renderOrder = 1;
  const A = new Vector3(), B = new Vector3(0, .02, 0);
  return { scene, camera, env: e, alive: () => false, update(m, L) { const k = glide(10, 10.5, m.T), a = mix(-.5, .12, k) + m.mx * .06; A.set(Math.sin(a) * .42, mix(.16, .11, k), Math.cos(a) * .42).multiplyScalar(m.tall ? 1.5 : 1); B.y = .022; shoot(camera, m, A, B, 24, m.tall ? 0 : .34, m.tall ? .02 : -.06); e.sun.aimIfNeeded([0, .02, 0, .09], u.uSun.value); L.glow = .1; L.vignette = .06; L.wordAt = 10; L.metres = .12; } };
}
