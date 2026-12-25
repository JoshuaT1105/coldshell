/** The globe: one full-canvas quad whose shader traces a ray to the sphere for every pixel, so the edge, the coast and the
 *  day line stay sharp at any size. Frames are drawn only when something changes. */
import { NGRID, NLAT, NLON, vec, wrap } from './world-data.ts';
import { COLD, GROUND, HOT, NODATA, OCEAN, RANGE, rgb, type MapView } from './world-map.ts';

/** Camera distance in globe radii. */
const D = 5, /** half the picture in globe radii: the rest is room for the glow */ MARGIN = 1.16, K = 1 / Math.sqrt(D * D - 1), RAD = Math.PI / 180;
const v3 = (h: string) => `vec3(${rgb(h).map(c => (c / 255).toFixed(4)).join(',')})`;
const ramp = (name: string, s: string[]) => `vec3 ${name}(float x){ x = clamp(x, 0.0, 1.0) * 4.0; vec3 c = ${v3(s[0])}; ${s.slice(1).map((q, i) => `c = mix(c, ${v3(q)}, clamp(x - ${i}.0, 0.0, 1.0));`).join(' ')} return c; }`;
const VERT = `#version 300 es\nvoid main(void) { gl_Position = vec4(vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0), 0.0, 1.0); }`;
const FRAG = `#version 300 es
precision highp float; precision highp int; out vec4 frag;
uniform highp sampler2D uCoast; uniform highp sampler2D uField;
uniform vec4 uGlobe; // centre x, y (from the bottom) and radius in device pixels, pixel ratio
uniform vec4 uTurn;  // cos lat, sin lat, lon (radians), night strength
uniform vec3 uSun;   // earth frame
uniform vec3 uSunView;
uniform float uShown; // 0 to 1: how far the colours have spread from the middle of the view
const float PI = 3.14159265;
${ramp('cold', COLD)}
${ramp('hot', HOT)}
vec4 cub(float f){ return vec4(f*(-0.5+f*(1.0-0.5*f)), 1.0+f*f*(1.5*f-2.5), f*(0.5+f*(2.0-1.5*f)), f*f*(0.5*f-0.5)); }
vec2 field(vec2 deg){ // x: value, y: data mask
  vec2 g = (deg + vec2(178.75, 88.75)) / 2.5, b = floor(g), f = g - b; vec4 wx = cub(f.x), wy = cub(f.y); vec2 s = vec2(0.0);
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
    ivec2 p = ivec2(b) + ivec2(i - 1, j - 1);
    p = ivec2((p.x + 288) % ${NLON}, clamp(p.y, 0, ${NLAT - 1}));
    s += texelFetch(uField, p, 0).xy * wx[i] * wy[j];
  }
  return s;
}
float line(float x, float w){ float d = fwidth(x); return 1.0 - smoothstep(w - 0.6, w + 0.6, abs(x) / max(d, 1e-5)); }
void main(void) {
  vec2 q = (gl_FragCoord.xy - uGlobe.xy) / uGlobe.z; float r = length(q), px = 1.0 / uGlobe.z;
  vec3 ground = ${v3(GROUND)};
  vec2 qs = r > 0.9995 ? q * (0.9995 / r) : q;
  vec3 dir = normalize(vec3(qs * ${K.toFixed(6)}, -1.0));
  float b = -${D.toFixed(1)} * dir.z, disc = b * b - ${(D * D - 1).toFixed(1)};
  vec3 n = vec3(0.0, 0.0, ${D.toFixed(1)}) + dir * (b - sqrt(max(disc, 0.0)));
  float y = n.y * uTurn.x + n.z * uTurn.y, z = n.z * uTurn.x - n.y * uTurn.y;
  float lat = asin(clamp(y, -1.0, 1.0)), rel = atan(n.x, z), lon = rel + uTurn.z;
  vec2 deg = vec2(lon, lat) * 180.0 / PI; deg.x = mod(deg.x + 180.0, 360.0) - 180.0;
  vec3 e = vec3(cos(lat) * sin(lon), y, cos(lat) * cos(lon));

  float sd = (texture(uCoast, vec2(deg.x / 360.0 + 0.5, 0.5 - deg.y / 180.0)).r * 255.0 - 128.0) / 5.0;
  float aa = clamp(fwidth(sd), 0.02, 6.0), land = smoothstep(-0.6 * aa, 0.6 * aa, sd);
  vec3 sea = ${v3(OCEAN)} + vec3(0.05, 0.12, 0.22) * smoothstep(-13.0, 0.0, sd);
  float ln = deg.x / 30.0, la = deg.y / 30.0, seam = mod(ln + 6.5, 12.0);
  float dl = min(fwidth(ln), fwidth(seam)), gl = 1.0 - smoothstep(0.2, 1.4, abs(fract(ln + 0.5) - 0.5) / max(dl, 1e-5));
  sea += vec3(0.035, 0.06, 0.11) * max(gl * step(abs(deg.y), 75.0), 1.0 - smoothstep(0.2, 1.4, abs(fract(la + 0.5) - 0.5) / max(fwidth(la), 1e-5)));

  vec2 v = field(deg);
  vec3 c = v.x < 0.0 ? cold(-v.x / ${RANGE.toFixed(1)}) : hot(v.x / ${RANGE.toFixed(1)});
  // stripes and an outline mark hotter-than-air land without relying on colour
  float st = (deg.x * cos(lat) + deg.y) / 1.7, ds = max(fwidth(st), 1e-4), stripe = 1.0 - smoothstep(0.16 - ds, 0.16 + ds, abs(fract(st) - 0.5));
  c = mix(c, vec3(0.42, 0.02, 0.17), stripe * 0.5 * step(1e-4, v.x) * clamp(1.6 - 2.0 * ds, 0.0, 1.0));
  c = mix(c, vec3(0.05, 0.1, 0.24), 0.85 * line(v.x, 0.6 * uGlobe.w) * step(0.0005, fwidth(v.x)));
  float ok = smoothstep(0.35, 0.6, v.y) * step(-60.0, deg.y) * smoothstep(0.0, 0.3, uShown * 1.75 - acos(clamp(n.z, 0.0, 1.0)));
  c = mix(${v3(NODATA)}, c, ok);
  c = mix(sea, c, land);

  float up = dot(e, uSun);
  c *= mix(1.0, mix(0.46, 1.0, smoothstep(-0.14, 0.03, up)), uTurn.w);
  c = mix(c, vec3(1.0, 0.722, 0.0), uTurn.w * line(up + 0.0145, 0.75 * uGlobe.w));
  float rim = pow(1.0 - n.z, 3.0), lit = mix(1.0, 0.25 + 0.75 * smoothstep(-0.3, 0.5, dot(n, uSunView)), uTurn.w);
  c = c * (1.0 - 0.28 * rim) + vec3(0.36, 0.62, 1.0) * rim * 0.34 * lit;

  float h = max(r - 1.0, 0.0), sky = (0.5 * exp(-h * 30.0) + 0.3 * exp(-h * 11.0)) * smoothstep(${(MARGIN - 1).toFixed(3)}, 0.0, h);
  float side = mix(1.0, 0.2 + 0.8 * smoothstep(-0.35, 0.5, dot(normalize(vec3(q, 0.05)), uSunView)), uTurn.w);
  vec3 air = ground + vec3(0.3, 0.58, 1.0) * sky * side;
  air += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0 * step(0.002, sky); // hides the steps in the glow
  frag = vec4(mix(c, air, smoothstep(1.0 - px, 1.0 + px, r)), 1.0);
}`;

export async function globe(canvas: HTMLCanvasElement, coast: { w: number; h: number; d: Uint8Array }, valid: Uint8Array): Promise<MapView> {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true /* an opaque canvas makes Chromium cull the wrong strip of the page canvas behind it */, depth: false, stencil: false }); if (!gl) throw new Error('WebGL 2 is not available');
  const part = (type: number, code: string) => { const q = gl.createShader(type)!; gl.shaderSource(q, code); gl.compileShader(q); return q; }, prog = gl.createProgram()!;
  gl.attachShader(prog, part(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, part(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'globe'); gl.useProgram(prog);
  const texture = (unit: number, w: number, h: number, inner: number, format: number, type: number, filter: number, wrapS: number, d: ArrayBufferView | null) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, d); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, wrapS], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); };
  const px = new Float32Array(2 * NGRID); texture(0, coast.w, coast.h, gl.R8, gl.RED, gl.UNSIGNED_BYTE, gl.LINEAR, gl.REPEAT, coast.d); texture(1, NLON, NLAT, gl.RG32F, gl.RG, gl.FLOAT, gl.NEAREST, gl.CLAMP_TO_EDGE, px);
  const at = (n: string) => gl.getUniformLocation(prog, n); gl.uniform1i(at('uCoast'), 0); gl.uniform1i(at('uField'), 1); const L = { globe: at('uGlobe'), turn: at('uTurn'), shown: at('uShown'), sun: at('uSun'), view: at('uSunView') };
  let cx = 0, cy = 0, R = 1, W = 1, H = 1, ratio = 1;
  const view: MapView = {
    turn: 0,
    resize(w, h, dpr) { W = w; H = h; ratio = dpr; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); gl.viewport(0, 0, canvas.width, canvas.height); R = Math.min(w, h) / 2 / MARGIN; cx = w / 2; cy = h / 2; view.turn = 1 / R / RAD; },
    draw(f) {
      for (let i = 0; i < NGRID; i++) { px[2 * i] = f.field[i]; px[2 * i + 1] = valid[i]; } gl.activeTexture(gl.TEXTURE1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NLON, NLAT, gl.RG, gl.FLOAT, px);
      const s = vec(f.sun.lat, f.sun.lon), a = f.lat * RAD, b = wrap(f.lon) * RAD, x = s[0] * Math.cos(b) - s[2] * Math.sin(b), z = s[0] * Math.sin(b) + s[2] * Math.cos(b);
      gl.uniform4f(L.globe, cx * ratio, (H - cy) * ratio, R * ratio, ratio); gl.uniform4f(L.turn, Math.cos(a), Math.sin(a), b, f.night); gl.uniform1f(L.shown, f.shown); gl.uniform3f(L.sun, s[0], s[1], s[2]); gl.uniform3f(L.view, x, s[1] * Math.cos(a) - z * Math.sin(a), z * Math.cos(a) + s[1] * Math.sin(a));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    pick(x, y, f) {
      const qx = (x - cx) / R, qy = (cy - y) / R; if (Math.hypot(qx, qy) > 1 || W < 2) return null;
      const l = 1 / Math.hypot(qx * K, qy * K, 1), dx = qx * K * l, dy = qy * K * l, dz = -l, b = -D * dz, t = b - Math.sqrt(Math.max(0, b * b - (D * D - 1)));
      const nx = dx * t, ny = dy * t, nz = D + dz * t, a = f.lat * RAD;
      return { lat: Math.asin(Math.max(-1, Math.min(1, ny * Math.cos(a) + nz * Math.sin(a)))) / RAD, lon: wrap(f.lon + Math.atan2(nx, nz * Math.cos(a) - ny * Math.sin(a)) / RAD) };
    },
    project(lat, lon, f) {
      const e = vec(lat, lon - f.lon), a = f.lat * RAD, ny = e[1] * Math.cos(a) - e[2] * Math.sin(a), nz = e[2] * Math.cos(a) + e[1] * Math.sin(a), k = 1 / (K * (D - nz));
      return { x: cx + R * e[0] * k, y: cy - R * ny * k, front: nz > 1 / D };
    },
  };
  return view;
}
