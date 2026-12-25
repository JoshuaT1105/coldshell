/** The Earth: a ball whose shader reads the coastline and the solver's own map, inside a thin shell of air.
 *  Two scenes use it at the same place on screen, so the cut between them cannot be seen. Units: globe radii. */
import { AdditiveBlending, BackSide, DataTexture, Euler, FloatType, GLSL3, Group, LinearFilter, Matrix4, Mesh, NearestFilter, PerspectiveCamera, RedFormat, RepeatWrapping, RGFormat, ShaderMaterial, SphereGeometry, UnsignedByteType, Vector3, type IUniform } from 'three';
import { NGRID, NLAT, NLON, vec, wrap } from '../sections/world-data.ts';
import { COLD, HOT, NODATA, OCEAN, RANGE, type Frame, type MapView } from '../sections/world-map.ts';
import { feeds } from './feeds.ts';
import { clamp, glide, lin, mix, NOISE } from './kit.ts';
import { type Moment, type Stage } from './stage.ts';

const col = (hex: string) => { const c = lin(hex); return `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`; };
const ramp = (name: string, s: string[]) => `vec3 ${name}(float x){ x=clamp(x,0.,1.)*4.; vec3 c=${col(s[0])}; ${s.slice(1).map((q, i) => `c=mix(c,${col(q)},clamp(x-${i}.,0.,1.));`).join(' ')} return c; }`;
const RAD = Math.PI / 180;
/** Shared by every globe on the page: the coastline and the map. */
const shared = { uCoast: { value: null as DataTexture | null }, uField: { value: null as DataTexture | null }, uShown: { value: 0 } };
let px: Float32Array | null = null;
feeds.world.on(w => {
  if (!shared.uCoast.value) { const t = new DataTexture(w.coast.d, w.coast.w, w.coast.h, RedFormat, UnsignedByteType); t.minFilter = t.magFilter = LinearFilter; t.wrapS = RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; shared.uCoast.value = t; px = new Float32Array(2 * NGRID); const f = new DataTexture(px, NLON, NLAT, RGFormat, FloatType); f.minFilter = f.magFilter = NearestFilter; f.needsUpdate = true; shared.uField.value = f; }
  put(w.frame);
});
function put(f: Frame) { const w = feeds.world.value; if (!px || !w) return; for (let i = 0; i < NGRID; i++) { px[2 * i] = f.field[i]; px[2 * i + 1] = w.valid[i]; } shared.uField.value!.needsUpdate = true; shared.uShown.value = f.shown; }
/** All colours at once, for a still picture. */
export const fullMap = () => { shared.uShown.value = 1; };

const FRAG = /* glsl */`in vec3 vO, vP, vN; out vec4 frag; uniform sampler2D uCoast; uniform highp sampler2D uField; uniform float uShown, uSpread, uTime; uniform vec3 uEye, uKey, uFace;
${NOISE}${ramp('cold', COLD)}${ramp('hot', HOT)}
vec4 cub(float f){ return vec4(f*(-.5+f*(1.-.5*f)),1.+f*f*(1.5*f-2.5),f*(.5+f*(2.-1.5*f)),f*f*(.5*f-.5)); }
vec2 field(vec2 deg){ vec2 g=(deg+vec2(178.75,88.75))/2.5, b=floor(g), f=g-b; vec4 wx=cub(f.x), wy=cub(f.y); vec2 s=vec2(0.);
  for(int j=0;j<4;j++) for(int i=0;i<4;i++){ ivec2 p=ivec2(b)+ivec2(i-1,j-1); p.x=(p.x+${NLON * 2})%${NLON}; p.y=clamp(p.y,0,${NLAT - 1}); s+=texelFetch(uField,p,0).rg*wx[i]*wy[j]; } return s; }
float coast(vec3 e){ float la=asin(clamp(e.y,-1.,1.)), lo=atan(e.x,e.z); return (texture(uCoast,vec2(lo/6.2831853+.5,.5-la/3.14159265)).r*255.-128.)/5.; }
float line(float x, float w){ float d=fwidth(x); return 1.-smoothstep(w-.6,w+.6,abs(x)/max(d,1e-5)); }
void main(){
  vec3 e=normalize(vO), n=normalize(vN), v=normalize(uEye-vP); float lat=asin(clamp(e.y,-1.,1.)), lon=atan(e.x,e.z); vec2 deg=vec2(lon,lat)*57.29578;
  float sd=coast(e), aa=clamp(length(fwidth(e))*100.,.02,6.), land=smoothstep(-.6*aa,.6*aa,sd);
  vec3 sea=${col(OCEAN)}*1.25+vec3(.010,.035,.095)*smoothstep(-15.,0.,sd);
  float ln=deg.x/30., la=deg.y/30.; vec2 w2=vec2(length(fwidth(e))*57.3/30.); sea+=vec3(.010,.022,.055)*max((1.-smoothstep(.2,1.4,abs(fract(ln+.5)-.5)/max(w2.x/max(cos(lat),.05),1e-5)))*step(abs(deg.y),75.),1.-smoothstep(.2,1.4,abs(fract(la+.5)-.5)/max(w2.y,1e-5)));
  // land is a sheet laid on the sea: it throws a small shadow away from the light
  float shade=smoothstep(-1.4,1.6,coast(normalize(e+uKey*.017))); sea*=1.-.62*shade*(1.-land);
  float lead=smoothstep(.0,1.,sd/1.5), edge=(1.-lead)*land;
  vec2 q=field(deg); float x=q.x; vec3 c=x<0.?cold(-x/${RANGE.toFixed(1)}):hot(x/${RANGE.toFixed(1)});
  float st=(deg.x*cos(lat)+deg.y)/1.7, ds=max(length(fwidth(e))*34.,1e-4), stripe=1.-smoothstep(.16-ds,.16+ds,abs(fract(st)-.5)); c=mix(c,vec3(.15,.002,.025),stripe*.5*step(1e-4,x)*clamp(1.6-2.*ds,0.,1.));
  float far=acos(clamp(dot(e,uFace),-1.,1.)), ok=smoothstep(.35,.6,q.y)*step(-60.,deg.y)*smoothstep(0.,.3,uShown*uSpread*2.6-far); vec3 bare=${col(NODATA)}*.62;
  float front=smoothstep(.22,0.,abs(uShown*uSpread*2.6-far-.10))*step(uSpread,.999);
  c=mix(bare,c,ok)+vec3(.5,.7,1.)*front*.8; c*=1.+edge*.20; c=mix(sea,c,land);
  float cell=length(fwidth(e))*57.3/2.5; vec2 cq=abs(fract(vec2(deg.x,deg.y)/2.5)-.5); c+=vec3(.16,.22,.34)*(1.-smoothstep(.6,1.6,(.5-max(cq.x,cq.y))/max(cell,1e-5)))*smoothstep(.05,.012,cell)*(.35+.65*land);
  float k=max(dot(n,uKey),0.), rim=pow(clamp(1.-dot(n,v),0.,1.),3.2);
  c*=mix(.70,1.06,smoothstep(-.25,.85,dot(n,normalize(uKey)))); vec3 h=normalize(v+uKey); c+=vec3(.55,.75,1.)*pow(max(dot(n,h),0.),300.)*.05*(1.-land);
  c=c*(1.-.30*rim)+vec3(.12,.34,.95)*rim*(.35+.75*k); frag=vec4(c+.02,1.);
}`;
const AIR = /* glsl */`in vec3 vP; out vec4 frag; uniform vec3 uEye, uKey, uMid_; uniform float uR, uAir; void main(){ vec3 d=normalize(vP-uEye), o=uMid_-uEye; float t=dot(o,d), b=length(o-d*t)/uR, h=max(b-1.,0.); vec3 n=normalize(uEye+d*t-uMid_); float side=.30+.70*smoothstep(-.55,.75,dot(n,uKey));
  float g=(.95*exp(-h*34.)+.26*exp(-h*10.))*smoothstep(.26,.02,h)*side; frag=vec4(vec3(.16,.42,1.)*g*uAir,1.); }`;

export class Globe {
  readonly group = new Group(); readonly ball: Mesh<SphereGeometry, ShaderMaterial>; readonly spread: IUniform<number>; readonly air: IUniform<number>; private readonly halo: Mesh; private readonly u; lat = 16; lon = 38;
  constructor(uEye: IUniform<Vector3>, uTime: IUniform<number>, full: boolean) {
    this.spread = { value: 1 }; this.air = { value: 1 }; this.u = { ...shared, uSpread: this.spread, uTime, uEye, uKey: { value: new Vector3(-.55, .55, .62).normalize() }, uFace: { value: new Vector3() }, uMid_: { value: new Vector3() }, uR: { value: 1 }, uAir: this.air };
    this.ball = new Mesh(new SphereGeometry(1, full ? 160 : 96, full ? 110 : 64), new ShaderMaterial({ glslVersion: GLSL3, uniforms: this.u, vertexShader: 'out vec3 vO, vP, vN; void main(){ vO=position; vec4 p=modelMatrix*vec4(position,1.); vP=p.xyz; vN=normalize(mat3(modelMatrix)*position); gl_Position=projectionMatrix*viewMatrix*p; }', fragmentShader: FRAG }));
    this.halo = new Mesh(new SphereGeometry(1.27, 48, 32), new ShaderMaterial({ glslVersion: GLSL3, uniforms: this.u, side: BackSide, transparent: true, depthWrite: false, blending: AdditiveBlending, vertexShader: 'out vec3 vP; void main(){ vec4 p=modelMatrix*vec4(position,1.); vP=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }', fragmentShader: AIR }));
    this.ball.frustumCulled = this.halo.frustumCulled = false; this.halo.renderOrder = 2; this.group.add(this.ball, this.halo);
  }
  /** Turns the place at (lat, lon) towards +z. */
  face(lat: number, lon: number) { this.lat = lat; this.lon = lon; this.ball.rotation.set(lat * RAD, -lon * RAD, 0, 'XYZ'); this.group.updateMatrixWorld(); this.u.uMid_.value.setFromMatrixPosition(this.group.matrixWorld); this.u.uR.value = this.group.matrixWorld.getMaxScaleOnAxis(); const f = vec(lat, lon); this.u.uFace.value.set(f[0], f[1], f[2]); }
}
/** Which way the globe is turned, whoever turned it. */
export const turned = (still = false) => (still ? null : feeds.world.value?.frame) ?? { lat: 16, lon: 38 };
export const way = (a: number, b: number) => wrap(b - a);

export interface GlobeShot { /** camera distance, radii */ far: number; sx: number; sy: number }
const FOV = 26; export const GLOBE_FOV = FOV;
/** Where the globe stands: in the middle, filling the band under the words. At the very end the camera dives to the ground. Page time 6 to 7. */
export function globeShot(stage: Stage, m: Moment, t: number): GlobeShot {
  const room = stage.room(t), tan = Math.tan(FOV * RAD / 2), size = (r: number) => 1 / Math.sin(Math.atan(tan * r)); // distance at which the ball's radius is `r` half-heights
  const wide = m.w * (1 - Math.abs(m.side)), beside = wide - 2 * Math.min(72, Math.max(20, .05 * m.w)) >= 960 ? wide - 580 : wide * .90; // beside the globe stand the two answers, where there is room (see world.css)
  const dive = glide(6.87, 6.97, t), r = Math.min((room[1] - room[0]) * .90, beside / m.h), k = 1 - dive;
  return { far: Math.exp(mix(Math.log(size(r)), Math.log(1.85), dive)), sx: 0, sy: (.985 - room[0] - room[1]) * k };
}
const E = new Euler(), M = new Matrix4(), V = new Vector3(), W = new Vector3();
/** Lets the page's own controls press and turn a globe drawn by the stage. */
export function handle(stage: Stage, g: Globe, camera: PerspectiveCamera): MapView {
  const back = () => M.makeRotationFromEuler(E.set(g.lat * RAD, -g.lon * RAD, 0, 'XYZ')).invert();
  return {
    get turn() { V.set(1, 0, 0).project(camera); const a = V.x; V.set(-1, 0, 0).project(camera); return 1 / Math.max(40, Math.abs(a - V.x) * stage.moment.w / 4) / RAD; },
    resize() {}, draw(f) { put(f); stage.wake(); },
    pick(x, y) { V.set(x / stage.moment.w * 2 - 1, 1 - y / stage.moment.h * 2, .5).unproject(camera).sub(camera.position).normalize(); const o = camera.position, b = o.dot(V), d = b * b - o.lengthSq() + 1; if (d < 0) return null; W.copy(o).addScaledVector(V, -b - Math.sqrt(d)).applyMatrix4(back()); return { lat: Math.asin(clamp(W.y, -1, 1)) / RAD, lon: Math.atan2(W.x, W.z) / RAD }; },
    project(lat, lon) { const e = vec(lat, lon); W.set(e[0], e[1], e[2]).applyEuler(E.set(g.lat * RAD, -g.lon * RAD, 0, 'XYZ')); const t = stage.moment.T, front = W.dot(camera.position) > 1 && t > 6.46 && t < 6.88; W.project(camera); return { x: (W.x * .5 + .5) * stage.moment.w, y: (.5 - W.y * .5) * stage.moment.h, front }; },
  };
}
