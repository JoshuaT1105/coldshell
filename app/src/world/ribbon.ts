/** Glowing lines through space: sunlight, heat and traced light paths. Each piece of a line is one camera-facing strip. */
import { AdditiveBlending, Color, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, BufferAttribute, Mesh, ShaderMaterial, Vector2, type IUniform } from 'three';

export interface Line { /** x, y, z triplets */ pts: ArrayLike<number>; color: Color; /** random number of the line, 0 to 1 */ id: number; /** free to use: fate, kind */ tag: number; /** where along the line drawing begins, for lines that follow one another in time */ start?: number }
export class Ribbons {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>; readonly uniforms: Record<string, IUniform>;
  /** `light` is GLSL returning brightness from `s` (distance along), `len`, `id`, `tag`, `uTime`, `P` (world position) */
  constructor(o: { light: string; shared?: Record<string, IUniform>; uniforms?: Record<string, IUniform>; decl?: string; /** 'depth' = drawn over the headline, tested against the scene by hand */ over?: Record<string, IUniform>; additive?: boolean; /** GLSL colour that the line is multiplied by, from the same names as `light` */ tint?: string }) {
    this.uniforms = { uTime: { value: 0 }, ...o.shared, uWidth: { value: .01 }, uMinPx: { value: 1.4 }, uGain: { value: 1 }, /** 1 = pieces overlap where they meet, which marks every turn with a brighter spot */ uCap: { value: 0 }, uView: { value: new Vector2(1440, 900) }, ...o.uniforms, ...o.over };
    const g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const m = new ShaderMaterial({ glslVersion: GLSL3, transparent: true, depthWrite: false, depthTest: !o.over, uniforms: this.uniforms,
      vertexShader: /* glsl */`in vec3 aA, aB, aCol; in vec4 aS; in float aLen; uniform float uWidth, uMinPx, uCap; uniform vec2 uView; out vec3 vCol, P; out vec2 q; out float s, len, id, tag, half_, dist, L_;
        void main(){ vec4 a=viewMatrix*modelMatrix*vec4(aA,1.), b=viewMatrix*modelMatrix*vec4(aB,1.); float near=projectionMatrix[3][2]/(projectionMatrix[2][2]-1.)*1.02;
          if(a.z>-near&&b.z>-near){ gl_Position=vec4(2.,2.,2.,1.); return; } if(a.z>-near) a=mix(b,a,(-near-b.z)/(a.z-b.z)); if(b.z>-near) b=mix(a,b,(-near-a.z)/(b.z-a.z));
          vec4 e=position.x<.5?a:b; vec3 d=b.xyz-a.xyz; float L=max(length(d),1e-9); d/=L; vec3 side=normalize(cross(d,normalize(e.xyz))+vec3(1e-7,0.,0.)); float px=-e.z*2./(projectionMatrix[1][1]*uView.y); float w=max(uWidth,px*uMinPx); half_=w;
          vec3 c=e.xyz+side*position.y*w+d*(position.x<.5?-w*(uCap+(1.-uCap)*step(aS.x,1e-5)):w*(uCap+(1.-uCap)*step(aLen-1e-4,aS.y))); q=vec2(dot(c-a.xyz,d),position.y*w); s=mix(aS.x,aS.y,position.x); len=aLen; id=aS.z; tag=aS.w; vCol=aCol*min(1.,uWidth/(px*uMinPx)*.6+.55); P=mix(aA,aB,position.x); P=(modelMatrix*vec4(P,1.)).xyz; L_=L; dist=-c.z; gl_Position=projectionMatrix*vec4(c,1.); }`,
      fragmentShader: /* glsl */`in vec3 vCol, P; in vec2 q; in float s, len, id, tag, half_, dist, L_; out vec4 frag; uniform float uTime, uGain; ${o.over ? 'uniform highp sampler2D uDepth; uniform vec2 uNF, uTexel; uniform vec2 uRes; uniform float uNear; float distAt(vec2 k){ float z=texture(uDepth,k).r*2.-1.; return 2.*uNF.x*uNF.y/(uNF.y+uNF.x-z*(uNF.y-uNF.x)); }' : ''} ${o.decl ?? ''}
        float light(){ ${o.light} }
        void main(){ float along=clamp(q.x,0.,L_), r=length(vec2(q.x-along,q.y))/half_; if(r>1.) discard; float b=light(); ${o.over ? 'float sc=distAt(gl_FragCoord.xy/uRes); b*=smoothstep(dist*.995,dist*1.005,sc)*smoothstep(uNear,uNear*.97,dist);' : ''} if(b<=.002) discard; vec3 tone=${o.tint ?? 'vec3(1.)'}; float k=exp(-r*r*5.)-.0067; ${o.additive === false ? 'float k2=smoothstep(0.,.55,k); frag=vec4(vCol*tone*uGain*max(1.,b),clamp(b,0.,1.)*k2);' : 'frag=vec4(vCol*tone*b*uGain*k,1.);'} }` });
    if (o.additive !== false) m.blending = AdditiveBlending;
    this.mesh = new Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; g.instanceCount = 0;
  }
  set(lines: Line[]) {
    let n = 0; for (const l of lines) n += Math.max(0, l.pts.length / 3 - 1); const A = new Float32Array(3 * n), B = new Float32Array(3 * n), C = new Float32Array(3 * n), S = new Float32Array(4 * n), K = new Float32Array(n); let i = 0;
    for (const l of lines) { const p = l.pts, m = p.length / 3, first = i; let s = l.start ?? 0; for (let j = 0; j + 1 < m; j++, i++) { for (let d = 0; d < 3; d++) { A[3 * i + d] = p[3 * j + d]; B[3 * i + d] = p[3 * j + 3 + d]; } const q = Math.hypot(p[3 * j + 3] - p[3 * j], p[3 * j + 4] - p[3 * j + 1], p[3 * j + 5] - p[3 * j + 2]); S.set([s, s + q, l.id, l.tag], 4 * i); s += q; C.set([l.color.r, l.color.g, l.color.b], 3 * i); } K.fill(s, first, i); }
    const g = this.mesh.geometry, put = (name: string, a: Float32Array, k: number) => g.setAttribute(name, new InstancedBufferAttribute(a, k)); put('aA', A, 3); put('aB', B, 3); put('aCol', C, 3); put('aS', S, 4); put('aLen', K, 1); g.instanceCount = n;
    delete (g as { _maxInstanceCount?: number })._maxInstanceCount; // three.js keeps the size of the first set it draws, so an empty first set would hide every later line
  }
}
