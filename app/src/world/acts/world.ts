/** The whole Earth, coloured by the solver, and then a dive to one city. Page time 6 to 7. Units: globe radii. */
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { feeds } from '../feeds.ts';
import { fullMap, Globe, globeShot, GLOBE_FOV, handle, turned, way } from '../globe.ts';
import { dome, env, glide, lin, mix } from '../kit.ts';
import { shoot, type Act, type Stage } from '../stage.ts';

/** The haze the camera falls through on its way to the ground. The next act starts inside it. */
export const HAZE = lin('#cfe0f2');
export async function world(stage: Stage): Promise<Act> {
  const e = env(), u = e.uniforms, scene = new Scene(), camera = new PerspectiveCamera(GLOBE_FOV, 1, .02, 60), stars = { value: 1 }, globe = new Globe(u.uEye, u.uTime, stage.tier === 'full');
  scene.add(dome(e, { uDisc: { value: 0 }, uStars: stars }), globe.group); u.uSpace.value = .985; u.uVoid.value = 1; u.uShadowOn.value = 0; feeds.globe = handle(stage, globe, camera);
  const wake = () => stage.wake(); feeds.world.on(wake); feeds.city.on(wake); const A = new Vector3(), B = new Vector3();
  return { scene, camera, env: e, alive: () => true, update(m, L) {
    if (m.still) fullMap(); const t = m.T, s = globeShot(stage, m, t), f = turned(m.still), city = feeds.city.value?.a ?? { lat: 33.45, lon: -112.07 }, k = glide(6.70, 6.90, t);
    globe.face(mix(f.lat, city.lat, k), f.lon + way(f.lon, city.lon) * k); globe.spread.value = m.still ? 1 : glide(6.03, 6.30, t); globe.air.value = 1;
    A.set(m.mx * .10 * (1 - k), -m.my * .06 * (1 - k), s.far); B.set(0, 0, 0); camera.near = Math.max(.004, (s.far - 1) * .3); camera.far = 40; shoot(camera, m, A, B, GLOBE_FOV, s.sx, s.sy);
    stars.value = 1 - glide(6.8, 6.9, t); L.glow = .45; L.vignette = .15 * (1 - k); L.wordAt = m.tall ? .05 : s.far - .35; L.metres = 10 ** mix(7.1, 4.6, glide(6.76, 7, t)); L.veil.copy(HAZE); L.veilBy = .30 * glide(6.90, 7, t);
  } };
}
