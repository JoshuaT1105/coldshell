/** Light, sky, fog and shadow shared by every scene, and one factory that turns a short surface function into a lit material.
 *  Everything is worked out in linear light and written to a half-float picture; the stage grades it for the screen. */
import { BufferAttribute, BufferGeometry, Color, DepthTexture, DoubleSide, FrontSide, GLSL3, Matrix4, Mesh, NearestFilter, OrthographicCamera, ShaderMaterial, UnsignedIntType, Vector3, Vector4, WebGLRenderTarget, type IUniform, type Object3D, type Scene, type WebGLRenderer } from 'three';

export const lin = (hex: string) => new Color(hex);
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** 0 to 1 with zero speed and zero acceleration at both ends. */
export const glide = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10); };
/** Repeatable random numbers. */
export const rng = (seed: number) => () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

/** A smooth path through timed values. It never overshoots, and it stands still between two equal values. */
export function track(keys: [number, ...number[]][]) {
  const n = keys.length, dim = keys[0].length - 1, m = keys.map(() => new Array<number>(dim).fill(0));
  for (let d = 0; d < dim; d++) for (let i = 1; i < n - 1; i++) {
    const h0 = keys[i][0] - keys[i - 1][0], h1 = keys[i + 1][0] - keys[i][0], a = (keys[i][d + 1] - keys[i - 1][d + 1]) / h0, b = (keys[i + 1][d + 1] - keys[i][d + 1]) / h1;
    if (a * b > 0) m[i][d] = 3 * (h0 + h1) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b);
  }
  return (t: number, out: number[] = []) => {
    let i = 0; while (i < n - 2 && t > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0], u = clamp((t - keys[i][0]) / h), u2 = u * u, u3 = u2 * u;
    for (let d = 0; d < dim; d++) out[d] = (2 * u3 - 3 * u2 + 1) * keys[i][d + 1] + (u3 - 2 * u2 + u) * h * m[i][d] + (3 * u2 - 2 * u3) * keys[i + 1][d + 1] + (u3 - u2) * h * m[i + 1][d];
    return out;
  };
}

export const NOISE = /* glsl */`
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
vec3 h33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
float vn2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float vn3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm3(vec3 p){ return .5*vn3(p)+.25*vn3(p*2.03+7.1)+.125*vn3(p*4.1+3.7)+.0625*vn3(p*8.2+1.3); }
/** tilts a normal by the slope of a height field given as a macro-free difference */
vec3 bump(vec3 n, vec3 p, float hgt, float k){ vec3 dx=dFdx(p),dy=dFdy(p); vec3 r1=cross(dy,n),r2=cross(n,dx); float d=dot(dx,r1); vec3 g=sign(d)*(dFdx(hgt)*r1+dFdy(hgt)*r2); return normalize(max(abs(d),1e-12)*n-k*g); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
`;
/** Sky by direction, fog, sun and shadow. */
const LIGHT = /* glsl */`
uniform vec3 uSun, uSunCol, uZenith, uMid, uHorizon, uGroundCol, uEye;
uniform float uVoid, uSpace, uFog, uFogLow, uTime, uShadowOn, uShadowTexel, uShadowWorld, uAmb;
uniform highp sampler2D uShadow; uniform mat4 uShadowMat; uniform vec3 uMist; /* below this height, over this depth, things sink this far into the sky behind them */ uniform vec4 uFlat; // rgb + amount: one even fog colour instead of the sky
uniform vec3 uBack, uBackTop, uBackFoot, uBackLow; // a sky fixed to the window: deep and even behind the words, light below them. x: where the words end, from the top; y: height of the picture in px; z: amount
vec3 backAt(float y){ float a=clamp(y/uBack.x,0.,1.), b=clamp((y-uBack.x)/(1.-uBack.x+1e-3),0.,1.); return mix(mix(uBackTop,uBackFoot,a*a),uBackLow,b*(1.6-.6*b)); }
vec3 skyAt(vec3 d){
  if(uBack.z>=1.) return backAt(1.-gl_FragCoord.y/uBack.y);
  float y=max(d.y,0.); vec3 c=mix(uMid,uZenith,1.-exp(-3.1*y)); c=mix(c,uHorizon,exp(-6.*y));
  c=mix(c,uGroundCol,smoothstep(0.,-.16,d.y));
  float s=max(dot(d,uSun),0.); c+=uSunCol*(.03*pow(s,6.)+.05*pow(s,48.));
  // from high up the horizon sinks and glows: a thin bright shell of air over cloud, and deep blue going black above it
  float z=d.y+.20, a=max(z,0.); vec3 hi=vec3(.36,.64,1.)*exp(-a*17.)*.85+vec3(.045,.17,.52)*exp(-a*3.6)*.62+vec3(.0022,.006,.022); hi=mix(hi,vec3(.20,.40,.72),smoothstep(0.,-.03,z)); hi=mix(hi,vec3(.06,.17,.42),smoothstep(-.02,-.42,z));
  hi=mix(hi,vec3(.0030,.0085,.030)+vec3(.006,.020,.066)*exp(-pow((d.y-.02)*1.5,2.)),uVoid); // out in space there is no horizon left
  return mix(c,hi,uSpace);
}
float shadowAt(vec3 p, vec3 n){
  if(uShadowOn<.5) return 1.;
  float gz=1.-clamp(dot(n,uSun),0.,1.); vec4 q=uShadowMat*vec4(p+n*uShadowWorld*(1.6+6.*gz),1.); vec3 s=q.xyz; if(any(lessThan(s,vec3(0.)))||any(greaterThan(s,vec3(1.)))) return 1.;
  vec2 g=s.xy/uShadowTexel-2., f=fract(g); ivec2 k=ivec2(floor(g)); float z=s.z-.0005-.0012*gz, l=0.; // a square four texels wide
  for(int j=0;j<5;j++) for(int i=0;i<5;i++) l+=(i==0?1.-f.x:i==4?f.x:1.)*(j==0?1.-f.y:j==4?f.y:1.)*step(z,texelFetch(uShadow,k+ivec2(i,j),0).r);
  return l*.0625;
}
vec3 fogged(vec3 c, vec3 p){ vec3 v=p-uEye; float d=length(v), f=1.-exp(-uFog*d); vec3 dir=v/d; dir.y=max(dir.y,uFogLow); c=mix(c, mix(skyAt(normalize(dir)),uFlat.rgb,uFlat.a), f); if(uMist.z>0.){ float k=uMist.z*(1.-smoothstep(uMist.x-uMist.y,uMist.x,p.y)); c=mix(c,skyAt(v/d),k); } return c; }
`;
export interface Env { uniforms: Record<string, IUniform>; sun: Shadow }
export function env(): Env {
  const sun = new Shadow();
  return { sun, uniforms: {
    uSun: { value: new Vector3(.4, .8, .35).normalize() }, uSunCol: { value: new Color(3.2, 2.95, 2.55) }, uZenith: { value: lin('#0b2f78') }, uMid: { value: lin('#2f74c4') }, uHorizon: { value: lin('#bcd9ee') }, uGroundCol: { value: lin('#b9a68d') },
    uEye: { value: new Vector3() }, uVoid: { value: 0 }, uSpace: { value: 0 }, uFog: { value: 0 }, uFogLow: { value: .02 }, uTime: { value: 0 }, uAmb: { value: 1 }, uFlat: { value: new Vector4(1, 1, 1, 0) }, uBack: { value: new Vector3(.45, 900, 0) }, uBackTop: { value: lin('#0a45b0') }, uBackFoot: { value: lin('#1b64da') }, uBackLow: { value: lin('#a6d1fb') }, uMist: { value: new Vector3(0, 1, 0) },
    uShadow: { value: sun.target.depthTexture }, uShadowMat: { value: sun.matrix }, uShadowOn: { value: 1 }, uShadowTexel: { value: 1 / sun.size }, uShadowWorld: sun.world,
  } };
}

/** A sun shadow map that is drawn again only when something moved. */
export class Shadow {
  readonly size = 2048; readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1); readonly matrix = new Matrix4(); readonly world = { value: .01 };
  readonly target: WebGLRenderTarget; dirty = true;
  constructor() { this.target = new WebGLRenderTarget(this.size, this.size, { minFilter: NearestFilter, magFilter: NearestFilter, depthTexture: new DepthTexture(this.size, this.size, UnsignedIntType) }); }
  /** Covers a ball around `c`. */
  aim(c: Vector3, dir: Vector3, r: number) {
    const k = this.camera; k.left = k.bottom = -r; k.right = k.top = r; k.near = 0; k.far = 4 * r; k.position.copy(c).addScaledVector(dir, 2 * r); k.up.set(0, 1, 0); if (Math.abs(dir.y) > .98) k.up.set(0, 0, 1); k.lookAt(c); k.updateMatrixWorld(); k.updateProjectionMatrix();
    this.world.value = 2 * r / this.size; this.matrix.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(k.projectionMatrix).multiply(k.matrixWorldInverse); this.dirty = true;
  }
  private key = '';
  /** The same, but only when the ball or the sun has moved. */
  aimIfNeeded(b: [number, number, number, number], dir: Vector3) { const k = `${b.map(v => v.toFixed(3))}|${dir.x.toFixed(4)},${dir.y.toFixed(4)}`; if (k !== this.key) { this.key = k; this.aim(new Vector3(b[0], b[1], b[2]), dir, b[3]); } }
  draw(r: WebGLRenderer, scene: Scene) {
    if (!this.dirty) return; this.dirty = false; const back: (() => void)[] = [];
    scene.traverse((o: Object3D) => { const m = o as Mesh; if (!m.isMesh) return; const cast = m.userData.cast as ShaderMaterial | undefined, keep = m.material, vis = m.visible; if (cast) { m.material = cast; back.push(() => { m.material = keep; }); } else { m.visible = false; back.push(() => { m.visible = vis; }); } });
    r.setRenderTarget(this.target); r.clear(true, true, false); r.render(scene, this.camera); back.forEach(f => f());
  }
}

export interface Lit { /** extra declarations for the vertex stage */ vars?: string; /** GLSL body changing `p` (world), `n` (world) with `o` (object position) and `seed` at hand */ shape?: string; /** extra declarations for the fragment stage */ decl?: string; /** GLSL body filling the surface `s` */ surface: string; uniforms?: Record<string, IUniform>; double?: boolean; blend?: boolean; cast?: boolean }
export const SURF = `struct Surf { vec3 albedo; vec3 n; float ao; float gloss; vec3 emit; float alpha; float wrap; };`;
export function lit(e: Env, o: Lit) {
  const vertexShader = /* glsl */`
in vec4 aSeed; out vec3 vP, vN, vO; out vec4 vSeed; ${o.vars ?? ''}
uniform float uTime;
${NOISE.replace(/vec3 bump[^\n]*\n/, '')}
void main(){
  vec3 o=position; vec4 seed=aSeed; vSeed=aSeed; vO=position;
  #ifdef USE_INSTANCING
  mat4 M=modelMatrix*instanceMatrix;
  #else
  mat4 M=modelMatrix;
  #endif
  vec3 p=(M*vec4(position,1.)).xyz, n=normalize(mat3(M)*normal);
  ${o.shape ?? ''}
  vP=p; vN=n; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
  const uniforms = { ...e.uniforms, ...o.uniforms };
  const material = new ShaderMaterial({ glslVersion: GLSL3, uniforms, vertexShader, side: o.double ? DoubleSide : FrontSide, transparent: !!o.blend, depthWrite: !o.blend, fragmentShader: /* glsl */`
in vec3 vP, vN, vO; in vec4 vSeed; out vec4 frag; ${NOISE}${LIGHT}${SURF}${o.decl ?? ''}
void main(){
  Surf s; s.albedo=vec3(.8); s.n=normalize(vN)*(gl_FrontFacing?1.:-1.); s.ao=1.; s.gloss=0.; s.emit=vec3(0.); s.alpha=1.; s.wrap=0.;
  vec3 v=normalize(uEye-vP);
  ${o.surface}
  float d=dot(s.n,uSun), sh=d>-.2?shadowAt(vP,normalize(vN)*(gl_FrontFacing?1.:-1.)):0., k=max(0.,(d+s.wrap)/(1.+s.wrap))*mix(sh,1.,s.wrap*.35);
  vec3 up=mix(uMid,uZenith,.35)*1.25+uHorizon*.25; vec3 amb=mix(uGroundCol*.8,up,s.n.y*.5+.5)*(1.-.55*uSpace)*uAmb;
  vec3 ao=vec3(s.ao); ao=ao/(ao+(1.-ao)*(1.-s.albedo*.82)); // light that bounces between pale surfaces fills their corners
  vec3 c=s.albedo*(uSunCol*k*mix(1.,s.ao,.25)*.62+amb*ao);
  if(s.gloss>0.){ vec3 h=normalize(v+uSun), r=reflect(-v,s.n); float f=.04+.96*pow(1.-max(dot(s.n,v),0.),5.); c+=s.gloss*(uSunCol*k*pow(max(dot(s.n,h),0.),90.)*.7+skyAt(r)*f*s.ao); }
  c+=s.emit;
  frag=vec4(fogged(c,vP),s.alpha);
}` });
  const cast = o.cast === false ? null : new ShaderMaterial({ glslVersion: GLSL3, uniforms, vertexShader, side: DoubleSide, colorWrite: false, fragmentShader: `out vec4 frag; void main(){ frag=vec4(1.); }` });
  return { material, cast };
}
/** Adds a mesh that both shows and throws a shadow. */
export function dress<T extends Mesh>(mesh: T, m: ReturnType<typeof lit>) { mesh.material = m.material; if (m.cast) mesh.userData.cast = m.cast; return mesh; }
/** Every lit geometry needs a seed; single meshes share one value. */
export function seeded(g: BufferGeometry, v = .5) { if (!g.getAttribute('aSeed')) { const n = g.getAttribute('position').count, a = new Float32Array(4 * n).fill(v); g.setAttribute('aSeed', new BufferAttribute(a, 4)); } return g; }

/** The dome behind everything: sky, sun disc and, higher up, stars. */
export function dome(e: Env, extra: { uStars?: IUniform; uDisc?: IUniform; /** the sun as a round disc on the window: middle and radius in px, and how strong */ uGlare?: IUniform } = {}) {
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const m = new Mesh(g, new ShaderMaterial({ glslVersion: GLSL3, depthWrite: false, depthTest: false, uniforms: { ...e.uniforms, uStars: extra.uStars ?? { value: 0 }, uDisc: extra.uDisc ?? { value: 1 }, uGlare: extra.uGlare ?? { value: new Vector4(0, 1, 0, 0) }, uInv: { value: new Matrix4() } },
    vertexShader: `uniform mat4 uInv; out vec3 vD; void main(){ vec4 f=uInv*vec4(position.xy,1.,1.); vec4 k=uInv*vec4(position.xy,-1.,1.); vD=f.xyz/f.w-k.xyz/k.w; gl_Position=vec4(position.xy,1.,1.); }`,
    fragmentShader: /* glsl */`in vec3 vD; out vec4 frag; uniform float uStars, uDisc; uniform vec4 uGlare; ${NOISE}${LIGHT}
void main(){ vec3 d=normalize(vD); vec3 c=skyAt(d); float s=dot(d,uSun);
  float px=fwidth(s)+1e-7; c+=uSunCol*uDisc*(26.*smoothstep(.99990-px,.99990+px,s)+.55*pow(max(s,0.),900.)+.05*pow(max(s,0.),60.)*uSpace); if(uGlare.w>0.){ float q=length(gl_FragCoord.xy-uGlare.xy)/uGlare.z; c+=uGlare.w*(vec3(.40,.62,.60)*.62*exp(-max(q-1.,0.)*1.1)+vec3(.30,.42,.50)*.20*exp(-max(q-1.,0.)*.34)); c=mix(c,mix(vec3(1.5,1.32,.72),vec3(1.10,.66,.03),smoothstep(.0,.92,q)),uGlare.w*smoothstep(1.+1.4/uGlare.z,1.-1.4/uGlare.z,q)); }
  if(uStars>0.){ vec3 q=d*190., i=floor(q); vec3 r=h33(i); float k=length(fract(q)-.2-.6*r), w=max(length(fwidth(q))*.55,.05); c+=uStars*step(.985,h31(i+4.))*smoothstep(w,0.,k)*(.25+1.5*r.x*r.x)*mix(vec3(.75,.85,1.),vec3(1.,.93,.82),r.y); }
  c=mix(c,uFlat.rgb,uFlat.a*(1.-exp(-uFog*1e4)));
  frag=vec4(c,1.); }` }));
  m.frustumCulled = false; m.renderOrder = -10; const inv = (m.material as ShaderMaterial).uniforms.uInv.value as Matrix4;
  m.onBeforeRender = (_r, _s, cam) => { inv.copy(cam.projectionMatrix).invert(); inv.premultiply(cam.matrixWorld); };
  return m;
}
export const v3 = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** The page's own white with a breath of blue (near #f1f5fb), as light: slightly over 1, because the film curve in stage.ts brings it down to that. */
export const PAPER = new Color(1.02, 1.08, 1.16);

const DAYSKY = ['#0a45b0', '#1b64da', '#a6d1fb'].map(lin), NIGHTSKY = ['#040b24', '#0a1d4c', '#2b5296'].map(lin);
/** The sky behind the opening shot, fixed to the window. It is the same in the roof and the coat, so one runs into the other. `foot` is where the words end, as a share of the height, and `dark` is 1 at night. */
export function backdrop(e: Env, foot: number, px: number, dark: number) {
  const u = e.uniforms; (u.uBack.value as Vector3).set(clamp(foot, .05, .9), px, 1); ['uBackTop', 'uBackFoot', 'uBackLow'].forEach((k, i) => (u[k].value as Color).copy(DAYSKY[i]).lerp(NIGHTSKY[i], dark));
}
/** The white of the page as a lit ground, for pictures that stand on it: bright enough to come out of the film curve as #f3f6fb. Use it without glow. */
export const WHITE = new Color(2.49, 2.58, 2.73);
