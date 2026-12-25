/** The Earth. The eggs of the roof gather into a ball, the ball becomes the globe, coloured by the solver, and at the end the camera
 *  dives to one city. Page time 6 to 7. Units: globe radii. */
import { Color, Matrix4, PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three';
import { feeds } from '../feeds.ts';
import { fullMap, Globe, globeShot, GLOBE_FOV, handle, turned, way } from '../globe.ts';
import { dome, dress, env, glide, lit, mix, rng } from '../kit.ts';
import { crowd, egg, EGGSHELL } from '../shapes.ts';
import { shoot, type Act, type Stage } from '../stage.ts';

/** The page's plain white, as light: far over 1, because the film curve in stage.ts brings it down to that. The camera falls into it at the end, and the year lies on it. */
export const WHITE = new Color(4, 4, 4);

export async function world(stage: Stage): Promise<Act> {
  const e = env(), u = e.uniforms, scene = new Scene(), camera = new PerspectiveCamera(GLOBE_FOV, 1, .02, 60), full = stage.tier === 'full', stars = { value: 1 }, globe = new Globe(u.uEye, u.uTime, full);
  scene.add(dome(e, { uDisc: { value: 0 }, uStars: stars }), globe.group); u.uSpace.value = .985; u.uVoid.value = 1; u.uShadowOn.value = 0; u.uAmb.value = 1.2; (u.uSun.value as Vector3).set(-.55, .55, .62).normalize(); feeds.globe = handle(stage, globe, camera);
  // ---------- the eggs: scattered in the dark when the page first uncovers them, then drawn onto a ball
  const uGather = { value: 0 }, uAway = { value: 0 }, uBare = { value: 0 }, shell = lit(e, { vars: 'uniform float uGather, uAway;', decl: 'uniform float uBare;', uniforms: { uGather, uAway, uBare },
    shape: /* glsl */`vec3 c=(M*vec4(0.,0.,0.,1.)).xyz; float r1=fract(aSeed.x*17.31), r2=fract(aSeed.x*71.7), r3=fract(aSeed.x*133.1); float k=clamp(uGather*1.5-r3*.5,0.,1.); k=k*k*(3.-2.*k);
      vec3 cloud=vec3(mix(-4.2,4.2,r1),mix(-2.4,2.2,r2),mix(-3.,1.6,r3))+vec3(sin(uTime*.12+r2*40.),cos(uTime*.10+r1*40.),sin(uTime*.09+r3*40.))*.10; vec3 sw=c-cloud; vec3 to=mix(cloud,c,k)+vec3(sw.z,0.,-sw.x)*.30*k*(1.-k);
      float g=(1.-k)*(r2*6.+uTime*.12*(r1-.5)); mat2 R=mat2(cos(g),sin(g),-sin(g),cos(g)); vec3 l=p-c; l.xy=R*l.xy; n.xy=R*n.xy; p=to+l*mix(1.,1.15,k)*(1.-smoothstep(r3*.5,.5+r3*.5,uAway));`,
    surface: `${EGGSHELL} s.ao=1.;` });
  { const r = rng(5), n = full ? 1500 : 700, M = new Matrix4(), Q = new Quaternion(), S = new Vector3(), Y = new Vector3(0, 1, 0), at = Array.from({ length: n }, (_, i) => { const z = 1 - 2 * (i + .5) / n, a = i * 2.3999632, p = new Vector3(Math.sqrt(1 - z * z) * Math.cos(a), z, Math.sqrt(1 - z * z) * Math.sin(a)), k = (full ? .078 : .112) * (.94 + r() * .12); return { m: M.compose(p, Q.setFromUnitVectors(Y, p), S.setScalar(k)).clone(), seed: [r(), r() ** .8, 0, 0] as [number, number, number, number] }; });
    const eggs = crowd(egg(full ? 14 : 9, full ? 18 : 12), shell.material, at); eggs.frustumCulled = false; eggs.name = 'eggs'; scene.add(dress(eggs, shell)); }
  const eggs = scene.getObjectByName('eggs')!, wake = () => stage.wake(); feeds.world.on(wake); feeds.city.on(wake); const A = new Vector3(), B = new Vector3();
  const place = { name: 'place', at: new Vector3(0, 0, 1) }; // the city that the next section is about, straight ahead at the end of the dive
  return { scene, camera, env: e, labels: [place], alive: () => true, update(m, L) {
    if (m.still) fullMap(); const t = m.T, s = globeShot(stage, m, t), f = turned(m.still), city = feeds.city.value?.a ?? { lat: 33.45, lon: -112.07 }, k = glide(6.80, 6.94, t), born = glide(6.35, 6.43, t);
    uGather.value = glide(6.08, 6.36, t); uAway.value = glide(6.37, 6.48, t); eggs.visible = uAway.value < 1; globe.group.visible = born > 0; globe.group.scale.setScalar(mix(.80, 1, born));
    globe.face(mix(f.lat, city.lat, k), f.lon + way(f.lon, city.lon) * k); globe.spread.value = m.still ? 1 : glide(6.40, 6.56, t); globe.air.value = born;
    A.set(m.mx * .10 * (1 - k), -m.my * .06 * (1 - k), s.far); B.set(0, 0, 0); camera.near = Math.max(.004, (s.far - 1) * .3); camera.far = 40; shoot(camera, m, A, B, GLOBE_FOV, s.sx, s.sy);
    stars.value = 1 - glide(6.92, 6.97, t); L.glow = .45; L.vignette = .15 * (1 - k); L.veil.copy(WHITE); L.veilBy = 0;
  } };
}
