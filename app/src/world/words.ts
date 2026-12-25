/** Headlines that stand inside the scene. The real heading stays in the page, for reading, selecting and searching; its picture is
 *  drawn here at the screen's own sharpness, and is hidden wherever something in the scene is nearer than the words. */
import { CanvasTexture, Color, GLSL3, LinearFilter, Mesh, PlaneGeometry, ShaderMaterial, SRGBColorSpace, Vector2, Vector4 } from 'three';
import { DEPTH, type Stage } from './stage.ts';

const plane = new PlaneGeometry(1, 1);
export class Word {
  readonly el: HTMLElement; private readonly stage: Stage; private readonly tex: CanvasTexture; private readonly cv = document.createElement('canvas'); readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>; /** distance as a share of the one the act asks for */ rel = 1;
  /** place inside the pinned stage, px */ private box = { x: 0, y: 0, w: 1, h: 1 }; private key = '';
  constructor(stage: Stage, el: HTMLElement) {
    this.stage = stage; this.el = el; this.tex = new CanvasTexture(this.cv); this.tex.colorSpace = SRGBColorSpace; this.tex.generateMipmaps = false; this.tex.minFilter = LinearFilter; this.tex.premultiplyAlpha = true;
    this.mesh = new Mesh(plane, new ShaderMaterial({ glslVersion: GLSL3, transparent: true, depthTest: false, depthWrite: false, premultipliedAlpha: true,
      uniforms: { ...stage.shared, uMap: { value: this.tex }, uBox: { value: new Vector4() }, uInk: { value: new Color() }, uAlpha: { value: 0 }, uAt: { value: 10 }, uSoft: { value: .02 }, uOver: { value: 0 }, uT: { value: new Vector2() } },
      vertexShader: `uniform vec4 uBox; out vec2 uv0; out vec2 scr; void main(){ uv0=position.xy+.5; vec2 q=uBox.xy+position.xy*uBox.zw; scr=q*.5+.5; gl_Position=vec4(q,0.,1.); }`,
      fragmentShader: `in vec2 uv0; in vec2 scr; out vec4 frag; uniform sampler2D uMap; uniform vec3 uInk; uniform float uAlpha, uAt, uSoft, uOver; uniform vec2 uTexel; ${DEPTH}
        float open(vec2 q){ return smoothstep(uAt*(1.-uSoft),uAt,distAt(q)); }
        void main(){ float a=texture(uMap,uv0).a*uAlpha; if(a<.003) discard; float o=0.; for(int i=0;i<4;i++){ vec2 k=vec2(i%2==0?-1.:1.,i<2?-1.:1.); o+=open(scr+k*uTexel*.75); } a*=max(o*.25,uOver); frag=vec4(uInk*a,a); }` }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; stage.words.add(this.mesh);
  }
  /** Redraws the words from the page's own layout. Reads layout, so it runs on resize and on new text, never while scrolling. */
  measure(pin: DOMRect) {
    const dpr = Math.min(devicePixelRatio || 1, 2), cs = getComputedStyle(this.el), size = parseFloat(cs.fontSize), b = this.el.getBoundingClientRect(), pad = Math.ceil(size * .3); if (!b.width) return;
    const x = b.left - pin.left - pad, y = b.top - pin.top - pad, w = b.width + 2 * pad, h = b.height + 2 * pad; this.box = { x, y, w, h };
    const lines: { t: string; x: number; y: number; w: number; h: number }[] = [], walk = document.createTreeWalker(this.el, NodeFilter.SHOW_TEXT), r = document.createRange();
    for (let n = walk.nextNode(); n; n = walk.nextNode()) { const text = n.textContent!; let run = '', at: DOMRect | null = null, right = 0;
      const put = () => { if (at && run.trim()) lines.push({ t: run.replace(/\s+$/, ''), x: at.left - b.left + pad, y: at.top - b.top + pad, w: right - at.left, h: at.height }); };
      for (let i = 0; i < text.length; i++) { r.setStart(n, i); r.setEnd(n, i + 1); const q = r.getClientRects()[0]; if (!q || (!q.width && /\s/.test(text[i]))) { run += run ? ' ' : ''; continue; } if (!at || q.top > at.top + at.height * .5) { put(); run = ''; at = q; } run += text[i]; if (text[i].trim()) right = q.right; }
      put(); }
    const key = JSON.stringify([lines, w, h, dpr, cs.font]); if (key === this.key) return; this.key = key;
    this.cv.width = Math.ceil(w * dpr); this.cv.height = Math.ceil(h * dpr); const g = this.cv.getContext('2d')!; g.scale(dpr, dpr); g.fillStyle = '#fff'; g.textBaseline = 'alphabetic'; g.fontKerning = 'normal';
    const wide = [[62.5, 'extra-condensed'], [75, 'condensed'], [87.5, 'semi-condensed'], [100, 'normal'], [112.5, 'semi-expanded'], [125, 'expanded'], [150, 'extra-expanded']] as const, st = parseFloat(cs.fontStretch) || 100, name = wide.reduce((a, q) => Math.abs(q[0] - st) < Math.abs(a[0] - st) ? q : a)[1];
    g.font = `${cs.fontWeight} ${name} ${size}px ${cs.fontFamily}`; if ('letterSpacing' in g) g.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
    for (const l of lines) { const m = g.measureText(l.t), up = m.fontBoundingBoxAscent, down = m.fontBoundingBoxDescent, k = l.w / m.width; g.save(); g.translate(l.x, l.y + (l.h - up - down) / 2 + up); if (k > .8 && k < 1.25) g.scale(k, 1); g.fillText(l.t, 0, 0); g.restore(); }
    this.tex.dispose(); this.tex.needsUpdate = true;
  }
  /** `alpha` and `scale` follow the panel; `rel` moves the words nearer or further than the act's own distance for them. */
  set(alpha: number, scale: number, dy: number, ink: string, rel: number, over: number, ox = .5, oy = .5) {
    const u = this.mesh.material.uniforms, { w: W, h: H } = this.stage.moment, b = this.box; this.mesh.visible = alpha > .003; if (!this.mesh.visible) return;
    const cx = ox * W + (b.x + b.w / 2 - ox * W) * scale, cy = oy * H + (b.y + b.h / 2 - oy * H) * scale + dy;
    u.uBox.value.set(cx / W * 2 - 1, 1 - cy / H * 2, b.w * scale / W * 2, b.h * scale / H * 2); (u.uInk.value as Color).setStyle(ink, 'srgb-linear'); u.uAlpha.value = alpha; this.rel = rel; u.uOver.value = over;
  }
  place(at: number) { this.mesh.material.uniforms.uAt.value = at * this.rel; }
}
