/** One canvas behind the whole page. It draws the act that owns the current moment into a half-float picture and grades that
 *  picture (depth of field, glow, film curve). The words are ordinary page text above it; `room` says where they leave space. */
import type { Band, Zone } from '../page/zones.ts';
import { BufferAttribute, BufferGeometry, Color, DepthTexture, GLSL3, HalfFloatType, LinearFilter, Matrix4, Mesh, NoToneMapping, OrthographicCamera, PerspectiveCamera, Scene, ShaderMaterial, UnsignedIntType, Vector2, Vector3, WebGLRenderTarget, WebGLRenderer, type IUniform, type Texture } from 'three';
import { clamp, NOISE, smooth, type Env } from './kit.ts';

export type Tier = 'full' | 'light';
export interface Moment { /** how far the picture moves left to make room for the recipe, in half-pictures; also the share of the width the recipe takes */ side: number; /** page time: whole part = act, fraction = how far through it */ T: number; /** progress inside the act that is drawing */ p: number; /** seconds of idle motion; stands still while paused */ clock: number; dt: number; w: number; h: number; aspect: number; /** narrow and tall, as on a phone */ tall: boolean; tier: Tier; /** pointer, -1 to 1, eased */ mx: number; my: number; still: boolean }
/** What an act asks of the grading. */
export interface Look { exposure: number; glow: number; /** distance in focus and strength of the blur, 0 = everything sharp */ focus: number; blur: number; vignette: number; /** colour the whole picture sinks into, and how far */ veil: Color; veilBy: number; saturate: number }
export interface Act {
  scene: Scene; camera: PerspectiveCamera; env: Env; update(m: Moment, look: Look): void; /** idle motion is running, so keep drawing */ alive?(): boolean; resize?(m: Moment): void; dispose?(): void;
  /** what stands under the pointer, with where to say it */ hover?(x: number, y: number): { text: string[]; x: number; y: number } | null; /** names for things in the scene */ labels?: { name: string; at: Vector3; on?: boolean }[];
}
export interface Slot { /** page time this act draws */ from: number; to: number; /** page time over which the last picture of the act before melts into this one, and how far the camera seems to travel into it meanwhile */ melt?: number; dive?: number; make(): Promise<Act>; act?: Act; busy?: Promise<void>; /** how often it failed to load, and when to ask again */ failed?: number; later?: number }

const quad = () => { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); return g; };
const VS = `out vec2 st; void main(){ st=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;
const pass = (fragmentShader: string, uniforms: Record<string, IUniform>) => new ShaderMaterial({ glslVersion: GLSL3, depthTest: false, depthWrite: false, uniforms, vertexShader: VS, fragmentShader: `in vec2 st; out vec4 frag; ${fragmentShader}` });
/** View distance from the depth picture. */
export const DEPTH = `uniform highp sampler2D uDepth; uniform vec2 uNF; float distAt(vec2 q){ float z=texture(uDepth,q).r*2.-1.; return 2.*uNF.x*uNF.y/(uNF.y+uNF.x-z*(uNF.y-uNF.x)); }`;

export class Stage {
  readonly renderer: WebGLRenderer; readonly look: Look; readonly moment: Moment;
  readonly shared: { uDepth: IUniform<Texture | null>; uNF: IUniform<Vector2>; uTexel: IUniform<Vector2> } = { uDepth: { value: null }, uNF: { value: new Vector2(.1, 100) }, uTexel: { value: new Vector2() } };
  onframe: (m: Moment, look: Look, act: Act) => void = () => {};
  /** called while the act that should draw is still being built */ onwait: (waiting: boolean) => void = () => {};
  private main!: WebGLRenderTarget; private half!: WebGLRenderTarget; /** the last picture of the act before, kept while it melts away */ private kept!: WebGLRenderTarget; private keptFor: Slot | null = null; private chain: WebGLRenderTarget[] = [];
  private flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1); private sheet = new Mesh(quad()); private board = new Scene();
  private mDown; private mUp; private mBlur; private mOut; private slots: Slot[] = []; private current: Slot | null = null;
  private raf = 0; private drawing = false; private last = 0; private scale = 1; private slow = 0; private shown = 0; private dirty = true; private warm = false;
  /** the free band under each block of words, in page order; set by the timeline */ free: Zone[] = []; private eased: Band[] = []; private rest = 1; /** where `moment.side` is heading: above 0 the picture moves left of the recipe, below 0 it moves right of the words */ side = 0; /** share of the window that the recipe covers from below, on a phone */ under = 0; /** how far clear binder fills the paint: the words turn pale over it */ floodedBy = 0;
  private judged = false; paused = false; hidden = false; tier: Tier; /** drawing waits for step() */ manual = false; /** a flat part of the page hides the whole picture */ covered = false; private nap = 0; frames = 0; ms = 0;

  constructor(canvas: HTMLCanvasElement, tier: Tier, still: boolean) {
    this.tier = tier; this.renderer = new WebGLRenderer({ canvas, antialias: false, alpha: true /* opaque canvases lose a strip in Chromium where the page covers them; every pixel is still drawn solid */, depth: false, stencil: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = NoToneMapping; this.renderer.autoClear = false; this.renderer.info.autoReset = false;
    this.look = { exposure: 1, glow: .5, focus: 10, blur: 0, vignette: .25, veil: new Color(1, 1, 1), veilBy: 0, saturate: 1 };
    this.moment = { side: 0, T: 0, p: 0, clock: 0, dt: 0, w: 1, h: 1, aspect: 1, tall: false, tier, mx: 0, my: 0, still };
    this.board.add(this.sheet); this.sheet.frustumCulled = false;
    const u = (v: unknown) => ({ value: v });
    this.mDown = pass(`uniform sampler2D uA; uniform vec2 uT; uniform float uFirst; void main(){ vec3 c=texture(uA,st).rgb*4.; c+=texture(uA,st+uT*vec2(1,1)).rgb+texture(uA,st+uT*vec2(-1,1)).rgb+texture(uA,st+uT*vec2(1,-1)).rgb+texture(uA,st+uT*vec2(-1,-1)).rgb; c/=8.; if(uFirst>.5){ float l=max(c.r,max(c.g,c.b)); c*=clamp((l-1.15)/max(l,1e-4),0.,1.); c=min(c,vec3(14.)); } frag=vec4(c,1.); }`, { uA: u(null), uT: u(new Vector2()), uFirst: u(0) });
    this.mUp = pass(`uniform sampler2D uA; uniform vec2 uT; void main(){ vec3 c=vec3(0.); for(int i=0;i<8;i++){ float a=float(i)*.785398; c+=texture(uA,st+uT*vec2(cos(a),sin(a))*1.4).rgb*(i%2==0?1.:.7); } frag=vec4(c/6.8*.62,1.); }`, { uA: u(null), uT: u(new Vector2()) }); (this.mUp as ShaderMaterial).blending = 2; (this.mUp as ShaderMaterial).transparent = true;
    this.mBlur = pass(`uniform sampler2D uA; uniform vec2 uT; uniform vec2 uFocus; ${DEPTH} ${NOISE.split('\n').filter(l => /ign/.test(l)).join('')}
      float coc(vec2 q){ float d=distAt(q); float k=(d-uFocus.x)/d*uFocus.y; return clamp(k>0.?min(k*.45,.16):k,-1.,1.); }
      void main(){ float c0=coc(st), r0=abs(c0), a=0.; vec4 s=vec4(texture(uA,st).rgb,1.); float big=max(r0,.0); 
        for(int i=0;i<34;i++){ float r=sqrt((float(i)+.5)/34.), t=a+2.3999632*float(i); vec2 q=st+vec2(cos(t),sin(t))*r*uT*13.; float c=coc(q), w=smoothstep(r-.18,r+.06,c<c0?abs(c):min(abs(c),r0)); s+=vec4(min(texture(uA,q).rgb,vec3(6.)),1.)*w; big=max(big,c<c0-.02?abs(c)*w:0.); }
        frag=vec4(s.rgb/s.a,big); }`, { uA: u(null), uT: u(new Vector2()), uFocus: u(new Vector2(1, 0)), ...this.shared });
    this.mOut = pass(`uniform sampler2D uA, uB, uG; uniform sampler2D uP; uniform float uGlow, uExp, uVig, uVeilBy, uSat, uBlur, uGrain, uAspect, uPBy, uPIn, uRaw; uniform vec3 uVeil; uniform vec2 uT; ${NOISE.split('\n').filter(l => /ign|h21/.test(l)).join('\n')}
      vec3 film(vec3 x){ // keeps colours true up to white, then rolls off softly
        float m=min(x.r,min(x.g,x.b)), o=m<.08?m-6.25*m*m:.04; x-=o; float p=max(x.r,max(x.g,x.b)), s=.72; if(p<s) return x; float d=1.-s, q=1.-d*d/(p+d-s); x*=q/p; float g=1.-1./(.12*(p-q)+1.); return mix(x,vec3(q),g); }
      void main(){ vec3 c=texture(uA,st).rgb; if(uBlur>0.){ vec4 b=texture(uB,st); c=mix(c,b.rgb,smoothstep(.04,.22,b.a)); }
        c+=texture(uG,st).rgb*uGlow; vec2 q=(st-.5)*vec2(min(uAspect,1.6),1.); c*=1.-uVig*smoothstep(.25,1.05,length(q)); c*=uExp; c=mix(c,uVeil,uVeilBy); if(uRaw>.5){ frag=vec4(c,1.); return; }
        if(uPBy>0.) c=mix(c,texture(uP,(st-.5)/(1.+uPIn)+.5).rgb,uPBy);
        c=film(c); c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,uSat); c=mix(c*12.92,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c));
        float l=dot(c,vec3(.3,.6,.1)); c+=(h21(gl_FragCoord.xy+uGrain*57.)-.5)*(.012+.022*l*(1.-l)*2.); frag=vec4(c,1.); }`,
      { uA: u(null), uB: u(null), uG: u(null), uP: u(null), uPBy: u(0), uPIn: u(0), uRaw: u(0), uGlow: u(0), uExp: u(1), uVig: u(0), uVeil: u(new Color(1, 1, 1)), uVeilBy: u(0), uSat: u(1), uBlur: u(0), uGrain: u(0), uAspect: u(1), uT: u(new Vector2()) });
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.hidden = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.hidden = false; this.resize(this.moment.w, this.moment.h); this.wake(); });
  }
  /** the scene on screen */ get act() { return this.current?.act ?? null; }
  /** Pixels of the picture before it is scaled to the screen. */
  get pixels() { return { x: this.main.width, y: this.main.height }; }
  /** The band of the picture that the words leave free at page time `T`, as shares of its height. Between two blocks of words it slides from one to the other, and it eases when the words themselves change. */
  room(T = this.moment.T): Band {
    const z = this.free, e = this.eased, cap = this.rest; if (!z.length) return [.36, 1]; while (e.length < z.length) e.push([...z[e.length].band]); let k = 0; while (k + 1 < z.length && T >= z[k + 1].from) k++;
    const a = e[k], b = e[k + 1], q = b && T > z[k].to ? smooth(z[k].to, z[k + 1].from, T) : 0; return q ? [a[0] + (b[0] - a[0]) * q, Math.min(cap, a[1] + (b[1] - a[1]) * q)] : [a[0], Math.min(cap, a[1])];
  }
  /** Moves the eased bands towards the measured ones. */
  private ease(dt: number) { const k = this.manual || this.moment.still || this.covered ? 1 : 1 - Math.exp(-dt * 7), foot = 1 - this.under - this.rest; this.rest += foot * k; if (k < 1 && Math.abs(foot) > .001) this.dirty = true; this.free.forEach((z, i) => { const e = this.eased[i] ??= [...z.band]; for (const j of [0, 1] as const) { const d = z.band[j] - e[j]; if (Math.abs(d) < 5e-4) e[j] = z.band[j]; else { e[j] += d * k; if (k < 1) this.dirty = true; } } }); }
  add(...s: Slot[]) { this.slots.push(...s); }
  /** Rebuilds the pictures for a window size. Type is always drawn at the screen's own sharpness; only the scene behind it gives way on slow machines. */
  resize(w: number, h: number) {
    const m = this.moment; m.w = w; m.h = h; m.aspect = w / h; m.tall = w / h < .8; const dpr = Math.min(devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false);
    const cap = (this.tier === 'full' ? 2.3e6 : .95e6) * this.scale, k = Math.min(dpr, this.tier === 'full' ? 1.75 : 1.5, Math.sqrt(cap / (w * h))), W = Math.max(2, Math.round(w * k)), H = Math.max(2, Math.round(h * k));
    for (const t of [this.main, this.half, this.kept, ...this.chain]) t?.dispose(); this.keptFor = null;
    const o = { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false };
    this.main = new WebGLRenderTarget(W, H, { ...o, depthBuffer: true, samples: this.tier === 'full' ? 4 : 2, depthTexture: new DepthTexture(W, H, UnsignedIntType) });
    this.half = new WebGLRenderTarget(W >> 1, H >> 1, o); this.kept = new WebGLRenderTarget(W, H, o); this.chain = [1, 2, 3, 4, 5].map(i => new WebGLRenderTarget(Math.max(2, W >> i), Math.max(2, H >> i), o));
    this.shared.uDepth.value = this.main.depthTexture; this.shared.uTexel.value.set(1 / W, 1 / H);
    for (const s of this.slots) s.act?.resize?.(m);
    this.wake();
  }
  /** Asks for a frame. Without idle motion the canvas rests until something changes. Safe to call while a frame is being drawn: only one loop may ever run. */
  wake() {
    if (this.covered && !this.manual) { if (!this.nap && !this.drawing) this.nap = window.setTimeout(() => { this.nap = 0; if (this.covered && !this.hidden) { this.drawing = true; try { this.step(0); } finally { this.drawing = false; } } }, 260); return; } // one quiet picture, so that what gets uncovered is up to date
    this.dirty = true; if (!this.raf && !this.drawing && !this.manual && !this.hidden) { this.last = 0; this.raf = requestAnimationFrame(this.tick); }
  }
  /** The picture for page time `T`, with nothing over it. */
  show(T: number) { this.moment.T = T; this.covered = false; clearTimeout(this.nap); this.nap = 0; this.wake(); }
  /** A flat part of the page hides the picture. It rests at `T`, drawn once, ready to be uncovered. */
  cover(T: number) { const was = this.moment.T, again = this.covered; this.moment.T = T; this.covered = true; if (!again || was !== T) { void this.ready(T).then(() => this.wake(), () => {}); } }
  private tick = (t: number) => {
    this.raf = 0; if (this.hidden || this.manual || this.covered) return;
    const dt = this.last ? Math.min(.05, (t - this.last) / 1000) : 1 / 60, real = this.last ? t - this.last : 16; this.last = t; this.dirty = false;
    this.drawing = true; try { this.step(dt); this.pace(real); } finally { this.drawing = false; }
    if (this.dirty || this.alive()) this.raf = requestAnimationFrame(this.tick); else this.last = 0;
  };
  alive() { return !this.covered && !this.paused && !this.moment.still && !!this.current?.act?.alive?.(); }
  /** Lowers the scene's sharpness when frames keep running late, a step at a time. */
  private pace(ms: number) { if (ms > 200) return; this.ms += (ms - this.ms) * .05; if (this.frames < 40) return; if (!this.judged) { this.judged = true; if (this.ms > 25 && this.tier === 'full') { this.tier = this.moment.tier = 'light'; this.resize(this.moment.w, this.moment.h); } } // a slow start: every scene still to come is built from lighter shapes
    if (this.ms > 25) this.slow++; else this.slow = Math.max(0, this.slow - 2); if (this.slow > 70 && this.scale > .3) { this.slow = 0; this.scale *= .66; this.ms = 16; this.resize(this.moment.w, this.moment.h); } }
  private slotAt(T: number): Slot | undefined { return this.slots.findLast(s => T >= s.from) ?? this.slots[0]; }
  load(s: Slot): Promise<void> {
    return s.busy ??= s.make().then(async a => { a.resize?.(this.moment); try { await this.renderer.compileAsync(a.scene, a.camera); } catch { /* the first draw compiles it instead */ } s.act = a; this.wake(); }).catch(e => { // a picture that did not arrive is asked for again, less and less often
      const n = s.failed = (s.failed ?? 0) + 1, rest = [2, 8, 30][Math.min(n, 3) - 1] * 1000; if (n === 1) console.error('scene', e); s.busy = undefined; s.later = performance.now() + rest; setTimeout(() => this.wake(), rest + 50); throw e; });
  }
  /** Resolves once the scene for page time `T` can be drawn. */
  ready(T: number) { const s = this.slotAt(T); if (s) s.later = 0; return s ? this.load(s) : Promise.resolve(); }
  /** Builds the scenes that come within `ahead` sections of this moment, one after the other, while the page is idle. */
  async warmUp(ahead = 1.3) {
    if (this.warm) return; this.warm = true; try {
      const left = () => this.slots.filter(s => !s.act && !s.busy && !s.later && s.from < this.moment.T + ahead && s.to > this.moment.T - .5).sort((a, b) => a.from - b.from)[0];
      for (let s = left(); s; s = left()) { await new Promise<void>(ok => 'requestIdleCallback' in window ? requestIdleCallback(() => ok(), { timeout: 1200 }) : setTimeout(ok, 200)); await this.load(s).catch(() => {}); }
    } finally { this.warm = false; }
  }
  step(dt: number) {
    const m = this.moment, L = this.look, want = this.slotAt(m.T); if (!want) return; if (!want.act) { if (!want.later || performance.now() >= want.later) void this.load(want).catch(() => {}); }
    this.onwait(!want.act); const s = want.act ? want : this.current; if (!s?.act) return; this.current = s; const r = this.renderer;
    if (!this.paused && !m.still) m.clock += dt; m.dt = dt;
    this.ease(dt);
    const push = this.side - m.side; m.side += this.manual || m.still ? push : push * (1 - Math.exp(-dt * 7)); if (Math.abs(push) > .001) this.dirty = true;
    // near a join, the act before is drawn once more at its very end, and that picture melts into this act
    const before = s.melt && m.T < s.from + s.melt ? this.slots[this.slots.indexOf(s) - 1] : undefined, by = before?.act ? 1 - smooth(0, s.melt!, m.T - s.from) : 0; r.info.reset();
    if (!by) this.keptFor = null; else if (this.keptFor !== s) { this.keptFor = s; this.mOut.uniforms.uP.value = null; const T = m.T; m.T = s.from - 1e-4; m.dt = 0; this.shot(before!, L, this.kept); m.T = T; m.dt = dt; }
    const o = this.mOut.uniforms; o.uPBy.value = by; o.uPIn.value = (s.dive ?? .5) * (1 - by); o.uP.value = this.kept.texture; this.shot(s, L, null);
    this.frames++;
  }
  /** One act at the current moment, graded: to the screen, or as light into a picture. */
  private shot(s: Slot, L: Look, to: WebGLRenderTarget | null) {
    const act = s.act!, m = this.moment, r = this.renderer; m.p = clamp(m.T, s.from, s.to); L.exposure = 1; L.glow = .5; L.blur = 0; L.vignette = .25; L.veilBy = 0; L.saturate = 1;
    act.update(m, L); if (!to) this.onframe(m, L, act);
    const c = act.camera, e = act.env.uniforms; e.uTime.value = m.clock; (e.uEye.value as Vector3).setFromMatrixPosition(c.matrixWorld); this.shared.uNF.value.set(c.near, c.far);
    act.env.sun.draw(r, act.scene);
    r.setRenderTarget(this.main); r.clear(true, true, false); r.render(act.scene, c);
    if (L.blur > 0 && this.tier === 'full') { const u = this.mBlur.uniforms; u.uA.value = this.main.texture; u.uT.value.set(1 / this.half.width, 1 / this.half.height).multiplyScalar(this.half.height / 450); u.uFocus.value.set(L.focus, L.blur); this.draw(this.mBlur, this.half); }
    const d = this.mDown.uniforms; let from: WebGLRenderTarget = this.main;
    this.chain.forEach((t, i) => { d.uA.value = from.texture; d.uT.value.set(1 / from.width, 1 / from.height); d.uFirst.value = i ? 0 : 1; this.draw(this.mDown, t); from = t; });
    const q = this.mUp.uniforms; for (let i = this.chain.length - 1; i > 0; i--) { q.uA.value = this.chain[i].texture; q.uT.value.set(1 / this.chain[i].width, 1 / this.chain[i].height); this.draw(this.mUp, this.chain[i - 1], false); }
    const o = this.mOut.uniforms; o.uRaw.value = to ? 1 : 0; if (to) o.uPBy.value = 0; o.uA.value = this.main.texture; o.uB.value = this.half.texture; o.uG.value = this.chain[0].texture; o.uGlow.value = L.glow; o.uExp.value = L.exposure; o.uVig.value = L.vignette; o.uVeil.value.copy(L.veil); o.uVeilBy.value = L.veilBy; o.uSat.value = L.saturate; o.uBlur.value = this.tier === 'full' ? L.blur : 0; o.uGrain.value = m.still ? 0 : (this.shown++ % 7); o.uAspect.value = m.aspect;
    this.draw(this.mOut, to);
  }
  private draw(m: ShaderMaterial, to: WebGLRenderTarget | null, clear = true) { this.sheet.material = m; this.renderer.setRenderTarget(to); if (clear) this.renderer.clear(true, false, false); this.renderer.render(this.board, this.flat); }
}

/** The lens for one egg alone in the picture, wide enough that a narrow window holds all of it. The paint ends with this view and the eggs begin with it. */
export const eggLens = (m: Moment) => 2 * Math.atan(.268 * Math.max(1, .70 / (m.aspect * (1 - Math.abs(m.side))))) * 180 / Math.PI;
const _m = new Matrix4();
/** Points a camera and moves the middle of the picture by `sx` (right) and `sy` (up), in half-pictures, without turning it. The open recipe moves it left by itself. */
export function shoot(c: PerspectiveCamera, m: Moment, eye: Vector3, at: Vector3, fov: number, sx = 0, sy = 0, roll = 0) {
  c.fov = fov; c.aspect = m.aspect; c.up.set(Math.sin(roll), Math.cos(roll), 0); c.position.copy(eye); c.lookAt(at); c.updateProjectionMatrix(); c.projectionMatrix.elements[8] = -sx * (1 - Math.abs(m.side)) + m.side; c.projectionMatrix.elements[9] = -sy; c.projectionMatrixInverse.copy(_m.copy(c.projectionMatrix).invert()); c.updateMatrixWorld();
}
/** Where a camera must stand so that something `w` wide and `h` high (in the scene's own units, seen square on) fills the free band under the words, and how far to lift the picture so that it sits in the middle of that band.
 *  `fill` is the share of the band and of the width that it may take. Pass `sy` on to `shoot`. */
export function fit(m: Moment, room: Band, w: number, h: number, fov: number, fill = .92): { dist: number; sy: number } {
  const tan = Math.tan(fov * Math.PI / 360), high = Math.max(.12, room[1] - room[0]) * fill, wide = (1 - Math.abs(m.side)) * fill; return { dist: Math.max(h / (2 * tan * high), w / (2 * tan * m.aspect * wide)), sy: 1 - (room[0] + room[1]) };
}
