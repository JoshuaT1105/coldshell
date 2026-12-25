/** The clear sky as a floating slab. Across it runs wavelength, from 4 to 25 micrometres, and its thickness is how much of the
 *  heat at that wavelength the real sky holds back. Where it thins out, heat gets through: the gap. */
import { BackSide, BoxGeometry, DataTexture, FloatType, GLSL3, LinearFilter, Mesh, RedFormat, ShaderMaterial, Vector3 } from 'three';
import { glow } from '../../sections/spectrum-physics.ts';
import { clamp, NOISE, type Env } from '../kit.ts';

const N = 128, LO = 4, HI = 25, TALL = .62;
/** `grid` is the solver's own list of heat wavelengths, um. */
export function skySlab(e: Env, w: number, d: number, grid: ArrayLike<number>) {
  const data = new Float32Array(N), tex = new DataTexture(data, N, 1, RedFormat, FloatType); tex.minFilter = tex.magFilter = LinearFilter; const uShow = { value: 0 };
  const m = new ShaderMaterial({ glslVersion: GLSL3, transparent: true, depthWrite: false, side: BackSide, uniforms: { ...e.uniforms, uThick: { value: tex }, uHalf: { value: new Vector3(w / 2, TALL / 2 + .06, d / 2) }, uShow },
    vertexShader: `out vec3 vL; uniform vec3 uEye; out vec3 vE; void main(){ vL=position; vE=(inverse(modelMatrix)*vec4(uEye,1.)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: /* glsl */`in vec3 vL, vE; out vec4 frag; uniform sampler2D uThick; uniform vec3 uHalf, uSun; uniform float uShow, uTime; ${NOISE}
      float thick(float x){ return texture(uThick,vec2(x/uHalf.x*.5+.5,.5)).r*${(TALL / 2).toFixed(3)}; }
      void main(){ vec3 d=normalize(vL-vE), a=(-uHalf-vE)/d, b=(uHalf-vE)/d, lo=min(a,b); float t0=max(max(lo.x,lo.y),max(lo.z,0.)), t1=length(vL-vE), h=(t1-t0)/26.; if(h<=0.) discard;
        float j=ign(gl_FragCoord.xy); vec3 c=vec3(0.); float T=1.; vec3 q0=vE+d*t0;
        for(int i=0;i<26;i++){ vec3 p=vE+d*(t0+h*(float(i)+j)); float k=thick(p.x), e=k-abs(p.y); float n=fbm3(p*vec3(5.,9.,5.)+vec3(uTime*.03,0.,0.)); vec2 side=uHalf.xz-abs(p.xz); e-=(.42-n)*.10*smoothstep(.0,.10,k); float body=smoothstep(-.004,.05,e)*step(.004,k)*smoothstep(.02,.20,side.x-n*.10)*smoothstep(.02,.16,side.y-n*.08); if(body<=0.) continue; float rim=exp(-max(e,0.)*34.); float o=body*(.7+4.2*n*n+rim*2.6)*h*1.7; float up=clamp(p.y/k*.5+.5,0.,1.);
          vec3 col=mix(vec3(.07,.24,.62),vec3(.62,.86,1.15),up*up)*(.55+.9*n)+vec3(.45,.6,.8)*rim*up*.6; float s=1.-exp(-o); c+=T*s*col; T*=1.-s; }
        // thin edges of the block of air this was cut from
        vec3 q=abs(vL)/uHalf; float A=(1.-T)*uShow; frag=vec4(c*uShow,A); }` });
  m.premultipliedAlpha = true; m.blending = 5; m.blendSrc = 201; m.blendDst = 205; const mesh = new Mesh(new BoxGeometry(w, TALL + .12, d), m); mesh.frustumCulled = false; mesh.renderOrder = 4;
  // share of a warm roof's heat below each wavelength, so lines can be dealt out evenly by energy
  const cdf: [number, number][] = []; let sum = 0; for (let u = LO; u < HI; u *= 1.01) { sum += glow(u, 303) * u; cdf.push([u, sum]); }
  let gap = 0; const hole = (open: ArrayLike<number>, um: number) => { let j = 0; while (j < grid.length - 2 && grid[j + 1] < um) j++; return open[j] + (open[j + 1] - open[j]) * clamp((um - grid[j]) / (grid[j + 1] - grid[j])); };
  return { mesh, uShow, w, pick: (f: number) => cdf.find(q => q[1] >= f * sum)?.[0] ?? HI, /** where a wavelength sits across the slab */ at: (um: number) => (Math.log(um / LO) / Math.log(HI / LO) - .5) * w, hole, half: (open: ArrayLike<number>, um: number) => (1 - hole(open, um)) * TALL / 2, gap: () => gap,
    set(open: ArrayLike<number>) { let a = 0, b = 0; for (let i = 0; i < N; i++) { const o = hole(open, LO * (HI / LO) ** ((i + .5) / N)); data[i] = clamp(1 - o); if (o > .5) { a += ((i + .5) / N - .5) * w * o; b += o; } } gap = b ? a / b : 0; tex.needsUpdate = true; } };
}
