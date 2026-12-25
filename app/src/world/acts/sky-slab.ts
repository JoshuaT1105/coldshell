/** The clear sky as a thin layer of haze. Across it runs wavelength, from 4 to 25 micrometres, and it is as dense as the real sky is
 *  to heat of that wavelength. Where it is clear, heat gets through. */
import { BackSide, BoxGeometry, DataTexture, FloatType, GLSL3, LinearFilter, Mesh, RedFormat, ShaderMaterial, Vector3 } from 'three';
import { glow } from '../../sections/spectrum-physics.ts';
import { clamp, NOISE, type Env } from '../kit.ts';

const N = 128, LO = 4, HI = 25, TALL = .5;
/** `grid` is the solver's own list of heat wavelengths, um. */
export function skySlab(e: Env, w: number, d: number, grid: ArrayLike<number>) {
  const data = new Float32Array(N), tex = new DataTexture(data, N, 1, RedFormat, FloatType); tex.minFilter = tex.magFilter = LinearFilter; const uShow = { value: 0 };
  const m = new ShaderMaterial({ glslVersion: GLSL3, transparent: true, depthWrite: false, side: BackSide, uniforms: { ...e.uniforms, uThick: { value: tex }, uHalf: { value: new Vector3(w / 2, TALL / 2, d / 2) }, uShow },
    vertexShader: `out vec3 vL; uniform vec3 uEye; out vec3 vE; void main(){ vL=position; vE=(inverse(modelMatrix)*vec4(uEye,1.)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: /* glsl */`in vec3 vL, vE; out vec4 frag; uniform sampler2D uThick; uniform vec3 uHalf; uniform float uShow, uTime; ${NOISE}
      void main(){ vec3 d=normalize(vL-vE), a=(-uHalf-vE)/d, b=(uHalf-vE)/d, lo=min(a,b); float t0=max(max(lo.x,lo.y),max(lo.z,0.)), t1=length(vL-vE), h=(t1-t0)/20.; if(h<=0.) discard;
        float j=ign(gl_FragCoord.xy), T=1.; vec3 q0=vE+d*t0;
        for(int i=0;i<20;i++){ vec3 p=q0+d*(h*(float(i)+j)); float k=smoothstep(.30,.80,texture(uThick,vec2(p.x/uHalf.x*.5+.5,.5)).r); vec2 side=(uHalf.xz-abs(p.xz))/uHalf.xz; float n=fbm3(p*vec3(2.2,5.,2.2)+vec3(uTime*.03,0.,0.)), y=p.y/.105;
          T*=exp(-h*3.4*k*(.55+.9*n)*exp(-y*y)*smoothstep(0.,.34,side.x)*smoothstep(0.,.55,side.y)); }
        float A=(1.-T)*uShow; frag=vec4(vec3(.92,1.0,1.10)*A,A); }` });
  m.premultipliedAlpha = true; m.blending = 5; m.blendSrc = 201; m.blendDst = 205; const mesh = new Mesh(new BoxGeometry(w, TALL, d), m); mesh.frustumCulled = false; mesh.renderOrder = 4;
  // share of a warm roof's heat below each wavelength, so lines can be dealt out evenly by energy
  const cdf: [number, number][] = []; let sum = 0; for (let u = LO; u < HI; u *= 1.01) { sum += glow(u, 303) * u; cdf.push([u, sum]); }
  let gap = 0; const hole = (open: ArrayLike<number>, um: number) => { let j = 0; while (j < grid.length - 2 && grid[j + 1] < um) j++; return open[j] + (open[j + 1] - open[j]) * clamp((um - grid[j]) / (grid[j + 1] - grid[j])); };
  return { mesh, uShow, w, pick: (f: number) => cdf.find(q => q[1] >= f * sum)?.[0] ?? HI, /** where a wavelength sits across the layer */ at: (um: number) => (Math.log(um / LO) / Math.log(HI / LO) - .5) * w, hole, gap: () => gap,
    set(open: ArrayLike<number>) {
      let a = 0, b = 0; const raw = Array.from({ length: N }, (_, i) => clamp(1 - hole(open, LO * (HI / LO) ** ((i + .5) / N)))); for (let i = 0; i < N; i++) { const o = 1 - raw[i]; if (o > .5) { a += ((i + .5) / N - .5) * w * o; b += o; } }
      for (let i = 0; i < N; i++) { let s = 0, n = 0; for (let j = Math.max(0, i - 7); j <= Math.min(N - 1, i + 7); j++) { s += raw[j]; n++; } data[i] = s / n; } // the finer lines of the spectrum are smoothed away
      gap = b ? a / b : 0; tex.needsUpdate = true; } };
}
