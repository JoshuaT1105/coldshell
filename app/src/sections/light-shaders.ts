/** GLSL for the stage. 1 world unit = 100 um; the origin is the front edge of the paint surface; y up, z towards the viewer. */
const COMMON = `
precision highp float;
uniform vec4 uPatch;   // half width, depth, back of the grain block, block visibility
uniform float uFade;   // distance (along -z) where the surface melts into haze
uniform float uNight;
float h21(vec2 p){ p=fract(p*vec2(234.34,435.345)); p+=dot(p,p+34.23); return fract(p.x*p.y); }
vec2 h22(vec2 p){ float n=h21(p); return vec2(n,h21(p+n+3.7)); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
// tinted paint: cool shadows turn neutral before they take the pigment colour
vec3 stain(vec3 c,vec3 t){ float k=1.-min(t.r,min(t.g,t.b)); return mix(c,vec3(dot(c,vec3(.36,.34,.30))),min(1.,k*1.5))*t*(1.+.25*k); }
vec3 dusk(vec3 c){ return mix(c, c*vec3(.31,.39,.64)+vec3(.0,.01,.04), uNight); }
// white paint stays white by moonlight: dimmer, and only a little cooler
vec3 moonlit(vec3 c){ return mix(c, c*vec3(.63,.655,.74)+vec3(.0,.006,.02), uNight); }
`;

export const roofVS = `
attribute vec3 aPosition; attribute vec3 aNormal; attribute vec4 aData; // data: stays at the paint surface (1) or drops by the coat (0), kind
uniform mat4 matrix_model, matrix_viewProjection; uniform float uT;
varying vec3 vP; varying vec3 vN; varying vec4 vD;
void main(void){ vec3 p=aPosition; p.y+=(aData.x-1.)*uT; vP=p; vN=aNormal; vD=aData; gl_Position=matrix_viewProjection*matrix_model*vec4(p,1.); }`;
export const roofFS = COMMON + `
uniform float uT; uniform float uFlu[32]; uniform float uRoofHeat; uniform float uGrainD; uniform vec3 uPaintTint, uEye; uniform float uFrame, uClear; // uClear: 0 = the coat hides the tile, 1 = clear varnish
varying vec3 vP; varying vec3 vN; varying vec4 vD;
float flu(float t){ float x=clamp(t,0.,.9999)*32.-.5; int i=int(max(x,0.)); int j=min(i+1,31); return mix(uFlu[i],uFlu[j],clamp(x-float(i),0.,1.)); }
// speckle that always has detail near the size of a few pixels, whatever the zoom
float speck(vec2 p,float px){ float s=0.,w=0.; float c=.007; for(int i=0;i<9;i++){ float k=smoothstep(1.6,4.,c/px)*(1.-smoothstep(28.,110.,c/px)); if(k>0.){ s+=k*(vn(p/c+float(i)*17.)-.5); w+=k; } c*=2.7; } return w>0.?s/max(w,.6):0.; }
// packed-grain look for the parts of the cut that are close but outside the grain block
vec2 cells(vec2 p){ vec2 i=floor(p),f=fract(p); float d=9.,id=0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)); vec2 o=h22(i+g); float r=.32+.35*h21(i+g+9.); float q=length(g+o-f)-r; if(q<d){ d=q; id=h21(i+g+5.); } } return vec2(d,id); }
vec3 clay(vec2 p,float px){
  vec3 c=vec3(.76,.355,.20)+speck(p,px)*vec3(.30,.20,.15); float grit=1.-smoothstep(.10,.5,px); if(grit<=0.) return c;
  vec2 d1=cells(p/.95+3.), d2=cells(p/.46+40.);
  c=mix(c,mix(vec3(.60,.24,.13),vec3(.93,.62,.42),step(.62,d1.y)),(1.-smoothstep(-.04,.04,d1.x+.30))*.62*grit); return mix(c,vec3(.97,.78,.60),(1.-smoothstep(-.05,.05,d2.x+.44))*.7*grit);
}
void main(void){
  float kind=vD.y; vec3 c; float a=1.;
  float px=max(length(dFdx(vP.xy)),length(dFdy(vP.xy)))+1e-6;
  float hole=uPatch.w>0. && abs(vP.x)<uPatch.x && vP.y>-uPatch.y && vP.z>-uPatch.z ? uPatch.w : 0.;
  if(hole>0. && kind<1.5 && ign(gl_FragCoord.xy)<hole) discard;
  if(kind<.5){ // painted top
    vec3 n=normalize(vN); float pz=max(length(dFdx(vP.xz)),length(dFdy(vP.xz)))+1e-6;
    float g=speck(vP.xz,pz), sun=clamp(dot(n,normalize(vec3(.34,.86,.38))),0.,1.);
    c=vec3(.70,.74,.82)*.62+vec3(1.,.95,.87)*.62*smoothstep(.15,.95,sun)+g*.08; // sky in the shadows, sun on the crests
    c*=mix(1.,.80+.2*smoothstep(-420.,-60.,vP.y),smoothstep(3e3,3e4,uFrame));
    if(uFrame<3e3) c=vec3(.985,.978,.955)+g*.05+speck(vP.xz*3.,pz*3.)*.06;
    c=stain(mix(c,vec3(1.),.10),uPaintTint);
    if(uClear>.003){ // look down through the varnish to the tile, with some sky mirrored on top
      vec3 rd=normalize(vP-uEye), r=refract(rd,n,.67); float fr=.04+.96*pow(1.-clamp(dot(-rd,n),0.,1.),5.);
      vec3 k=clay(vP.xz+r.xz*uT/max(-r.y,.2),pz)*(.62+.42*smoothstep(.15,.95,sun));
      k=mix(k,vec3(.80,.90,1.),min(fr,.5)); k+=.35*pow(clamp(dot(reflect(rd,n),normalize(vec3(.34,.86,-.38))),0.,1.),24.); c=mix(c,k,uClear);
    }
    a=1.-smoothstep(uFade-pz*2.,uFade,-vP.z);
    if(uFrame<3e3) c=mix(c,vec3(.86,.92,1.),.45*smoothstep(uFade*.3,uFade,-vP.z)); // slab ends in a clean back edge
    c=moonlit(c);
  } else if(kind<1.5){ // cut face of the paint: white, and darker only where less of the traced light arrives
    float t=1.-vD.x; vec2 q=vP.xy;
    float b=mix(1.-exp(-1.05*flu(t)),.62,uNight);
    c=mix(vec3(.80,.782,.765),vec3(1.,.985,.955),b*b*(3.-2.*b)*.4+b*.6);
    float g=speck(q,px); c+=g*mix(.13,.10,b);
    float near=smoothstep(3.,9.,uGrainD/px);
    if(near>0.){ float d=cells(q/(uGrainD*1.35)).x; c=mix(c,mix(c*1.08,vec3(.55,.53,.54),smoothstep(-.05,.2,d)),near*.85); }
    c=stain(c,uPaintTint);
    if(uClear>.003){ // the same tile seen through the side of the varnish, running back into haze
      vec3 r=refract(normalize(vP-uEye),vec3(0.,0.,1.),.67); float s=max(0.,(uT+vP.y)/max(-r.y,.02));
      vec3 k=clay(vP.xz+r.xz*s,px/max(-r.y,.05)); k=mix(k,vec3(.95,.76,.62),1.-exp(-s/(uFrame*.9))); k*=1.-.30*exp(-(vP.y+uT)/(5.*px)); c=mix(c,k,uClear);
    }
    c+=vec3(.16,.02,-.02)*smoothstep(.82,1.,t)*(1.-near)*.7*(1.-uClear); // light bounced off the clay
    c=mix(c,vec3(1.),(1.-smoothstep(0.,4.*px,-q.y))*step(abs(q.x),4e2)*.9);
    c=moonlit(c);
  } else if(kind<2.5){ // cut face of the clay tile
    float d=-(vP.y+uT); c=clay(vP.xy,px);
    c*=1.-.35*smoothstep(0.,140.,d);
    c=mix(c,vec3(.93,.16,.34),uRoofHeat*exp(-max(d,0.)/clamp(uFrame*.13,.3,2.6))); c=dusk(c);
  } else { c=dusk(vec3(.16,.09,.09)); }
  gl_FragColor=vec4(clamp(c,0.,1.)*a,a);
}`;

export const houseVS = `
attribute vec3 aPosition; attribute vec3 aNormal; attribute vec4 aColor;
uniform mat4 matrix_model, matrix_viewProjection; varying vec3 vP; varying vec3 vN; varying vec4 vC;
void main(void){ vP=aPosition; vN=aNormal; vC=aColor; gl_Position=matrix_viewProjection*matrix_model*vec4(aPosition,1.); }`;
export const houseFS = COMMON + `
varying vec3 vP; varying vec3 vN; varying vec4 vC; // alpha of colour = kind: 1 wall under the eave, .5 ground, .25 plain, .75 clay roof
void main(void){
  vec3 n=normalize(vN), c=vC.rgb; float sun=clamp(dot(n,normalize(vec3(.52,.66,.54))),0.,1.), a=1.;
  float px=length(fwidth(vP))+1.;
  if(vC.a>.9){ // walls: midday shadow of the overhang, chalky plaster
    float edge=n.z>.5?6200.:n.x>.5?2600.:9000.; float sh=smoothstep(-edge-150.,-edge+150.,vP.y);
    vec2 q=n.z>.5?vP.xy:vP.zy; sun*=1.-sh*.92; c*=.97+.04*vn(q/2600.)+.02*vn(q/300.);
  } else if(vC.a>.7){ float w=abs(fract(vP.x/2600.)-.5)*2.; float row=fract(length(vP.yz)/3600.); float k=1.-smoothstep(300.,1300.,px); c*=1.-k*(.34*smoothstep(.55,1.,w)+.18*smoothstep(.85,1.,row)); c*=.9+.2*h21(floor(vec2(vP.x/2600.+.5,length(vP.yz)/3600.))); }
  else if(vC.a>.4){ float r=length(vP.xz-vec2(-12000.,-40000.)); a=1.-smoothstep(9.0e5,1.7e6,r); float gp=length(vec2(length(dFdx(vP.xz)),length(dFdy(vP.xz)))); c*=.965+.05*vn(vP.xz/30000.)+.05*vn(vP.xz/2600.)*(1.-smoothstep(600.,2600.,gp));
    vec2 d=max(abs(vP.xz-vec2(-16500.,-41500.))-vec2(41500.,38000.),0.); c*=1.-.42*exp(-length(d)/5200.);
    c=mix(c,vec3(.80,.84,.88),smoothstep(1.2e5,1.0e6,r)*.75); }
  c*=vec3(.54,.58,.74)+vec3(.68,.60,.46)*sun;
  if(vC.a<=.4||vC.a>.7) c=mix(c,vec3(.72,.83,.95),smoothstep(2e5,1.6e6,-vP.z)*.6);
  gl_FragColor=vec4(clamp(dusk(c),0.,1.)*a,a);
}`;

/** Grains: one quad each, the solid shape is solved per pixel, so they stay perfectly round or sharp at any zoom. */
export const grainVS = `
attribute vec3 aPosition; attribute vec4 aA; attribute vec4 aB;
uniform mat4 matrix_viewProjection; uniform vec3 uEye, uRight, uUp;
varying vec3 vW; varying vec4 vG; varying vec4 vK;
void main(void){ vec3 c=aA.xyz*.01; float r=aA.w*.0103; vG=vec4(c,r); vK=aB; vec3 w=c+(uRight*aPosition.x+uUp*aPosition.y)*r*1.16; vW=w; gl_Position=matrix_viewProjection*vec4(w,1.); }`;
export const grainFS = COMMON + `
uniform mat4 matrix_viewProjection; uniform vec3 uEye; uniform highp sampler3D uField; uniform vec3 uLo, uHi; uniform float uRange, uSun, uDepthScale; uniform vec3 uShellTint;
varying vec3 vW; varying vec4 vG; varying vec4 vK;
float field(vec3 p){ return (textureLod(uField,(p-uLo)/(uHi-uLo),0.).r*2.-1.)*uRange; }
vec3 rv(float s){ float z=fract(s*7.137)*2.-1., f=fract(s*113.71)*6.2832; return vec3(sqrt(1.-z*z)*vec2(cos(f),sin(f)),z); }
void main(void){
  if(ign(gl_FragCoord.xy)>uPatch.w) discard;
  float R=vG.w, kind=vK.x, sd=vK.y; vec3 ro=(uEye-vG.xyz)/R, rd=normalize(vW-uEye);
  // closest approach first: the eye is hundreds of radii away and a direct solve would lose precision
  float tm=-dot(ro,rd); vec3 q=ro+rd*tm; float cr=1.10; float hh=cr*cr-dot(q,q); if(hh<0.) discard; hh=sqrt(hh);
  float t0=-hh,t1=hh; vec3 n=normalize(q+rd*t0), s0=n;
  int np=kind<.5?6:kind<1.5?4:kind<2.5?0:kind<3.5?7:0;
  vec3 a=rv(sd+.13), b=normalize(cross(a,rv(sd+.57))), e=cross(a,b);
  for(int i=0;i<7;i++){ if(i>=np) break; float fi=float(i); vec3 m; float o;
    if(kind<.5){ // calcite splits along three slanted planes (rhombs)
      float g=i<2?0.:i<4?1.:2.; vec3 u=g<.5?a:g<1.5?normalize(b+a*.26):normalize(e+a*.26+b*.2); m=(i==0||i==2||i==4)?u:-u; o=.70+.34*fract(sd*91.7+fi*.381);
    } else { m=rv(sd*3.1+fi*.271); o=(kind<1.5?.80:.60)+.32*fract(sd*57.3+fi*.617); }
    float dn=dot(rd,m), t=(o-dot(q,m))/dn; if(dn<0.){ if(t>t0){ t0=t; n=m; } } else t1=min(t1,t);
  }
  if(t0>t1) discard;
  vec3 lp=q+rd*t0; n=normalize(mix(n,normalize(lp),kind>2.5&&kind<3.5?.12:.34));
  vec3 p=vG.xyz+lp*R; if(p.y>uHi.y) discard;
  float ao=clamp(field(p+n*uRange*.55)/(uRange*.55)*.75+.42,0.,1.)*mix(.55,1.,clamp(field(p+n*uRange*1.4)/(uRange*1.1)+.35,0.,1.));
  vec3 L=normalize(vec3(.42,.80,.52)), v=-rd; float wrap=clamp(dot(n,L)*.62+.38,0.,1.), rim=pow(1.-clamp(dot(n,v),0.,1.),2.6);
  float sp=pow(clamp(dot(reflect(-L,n),v),0.,1.),kind>2.5&&kind<3.5?70.:26.);
  vec3 sky=mix(vec3(.52,.53,.62),vec3(.93,.96,1.),n.y*.5+.5), key=vec3(1.14,1.05,.90)*mix(.70,1.,uSun), c;
  if(kind<.5){ vec3 alb=mix(vec3(1.,.965,.91),vec3(1.,.915,.83),fract(sd*17.))*uShellTint; float vv=vn(lp.xy*3.+sd*40.)*.5+vn(lp.yz*7.+sd*20.)*.3; alb*=.93+.12*vv; c=alb*(sky*.50*ao+key*wrap*.78*mix(.5,1.,ao))+vec3(1.,.78,.55)*rim*.14*ao+sp*.16*ao; }
  else if(kind<1.5){ vec3 alb=vec3(.60,.68,.94); c=alb*(sky*.55*ao+key*wrap*.75*mix(.45,1.,ao))+rim*.22*ao*vec3(.8,.9,1.)+sp*.35*ao; }
  else if(kind<2.5){ c=vec3(1.)*(sky*.5*ao+key*wrap*.8*mix(.5,1.,ao)); c=mix(c,vec3(.05,.11,.26),smoothstep(.42,.86,1.-dot(n,v))*.92); c+=sp*.5; }
  else if(kind<3.5){ // glass: bright where light leaves, on the side away from the sun
    float thick=clamp((t1-t0)*.55,0.,1.); vec3 back=refract(rd,n,.66); float thru=clamp(dot(back,-L)*.5+.62,0.,1.);
    c=mix(vec3(.80,1.,.93),vec3(.13,.52,.44),thick)*(.38+.75*thru)*mix(.55,1.,ao)+rim*.45*vec3(.75,1.,.95)*ao+sp*1.1; }
  else { vec3 alb=vec3(.72,.22,.11); c=alb*(sky*.5*ao+key*wrap*.95*mix(.4,1.,ao))+sp*.2; }
  c=mix(c,c*vec3(.50,.50,.60),clamp((-p.z)/uDepthScale,0.,1.)*.62*(1.-smoothstep(-.35,-.05,p.y/uDepthScale)*.7));
  vec4 cp=matrix_viewProjection*vec4(p,1.); gl_FragDepth=clamp(cp.z/cp.w*.5+.5,0.,1.);
  gl_FragColor=vec4(clamp(moonlit(c),0.,1.),1.);
}`;
export const binderVS = `
attribute vec3 aPosition; uniform mat4 matrix_viewProjection; uniform vec3 uLo, uHi; varying vec3 vW;
void main(void){ vW=mix(uLo,uHi,aPosition); gl_Position=matrix_viewProjection*vec4(vW,1.); }`;
export const binderFS = COMMON + `
uniform mat4 matrix_viewProjection; uniform vec3 uEye; uniform highp sampler3D uField; uniform vec3 uLo, uHi; uniform float uRange, uSun, uDepthScale;
varying vec3 vW;
float field(vec3 p){ return (textureLod(uField,(p-uLo)/(uHi-uLo),0.).r*2.-1.)*uRange; }
void main(void){
  if(ign(gl_FragCoord.xy)>uPatch.w) discard;
  vec3 rd=normalize(vW-uEye), iv=1./rd, p=vW+rd*uRange*.02, f=max((uLo-p)*iv,(uHi-p)*iv); float T=min(f.x,min(f.y,f.z)), t=0., d=0.; bool hit=false;
  for(int i=0;i<72;i++){ d=field(p+rd*t); if(d<uRange*.02){ hit=true; break; } t+=max(d*.85,uRange*.05); if(t>T) break; }
  if(!hit) discard; p+=rd*t;
  vec2 e=vec2(uRange*.22,0.); vec3 n=normalize(vec3(field(p+e.xyy)-field(p-e.xyy),field(p+e.yxy)-field(p-e.yxy),field(p+e.yyx)-field(p-e.yyx))+1e-9);
  float ao=clamp(field(p+n*uRange*.8)/(uRange*.8)*.8+.22,0.,1.);
  vec3 L=normalize(vec3(.42,.80,.52)); float wrap=clamp(dot(n,L)*.6+.4,0.,1.), sp=pow(clamp(dot(reflect(-L,n),-rd),0.,1.),18.);
  vec3 c=vec3(.88,.92,.97)*(mix(vec3(.55,.58,.70),vec3(.90,.95,1.),n.y*.5+.5)*.60*ao+vec3(1.,.95,.86)*mix(.70,1.,uSun)*wrap*.60*mix(.30,1.,ao))+sp*.12*ao;
  c=mix(c,c*vec3(.50,.51,.62),clamp((-p.z)/uDepthScale,0.,1.)*.62*(1.-smoothstep(-.35,-.05,p.y/uDepthScale)*.7));
  float a=1.;
  vec4 cp=matrix_viewProjection*vec4(p+rd*uRange*.16,1.); gl_FragDepth=clamp(cp.z/cp.w*.5+.5,0.,1.); // pushed back a touch, so grains win where binder only skims them
  gl_FragColor=vec4(clamp(moonlit(c),0.,1.)*a,a);
}`;

/** Light paths: one screen-space ribbon per straight piece. a.w and b.w are the times (s) at which the ray passes. */
const MASK = `
uniform vec4 uMask; uniform float uAlpha;
float keep(){ vec2 q=max(uMask.xy-gl_FragCoord.xy,gl_FragCoord.xy-uMask.zw); return mix(.0,1.,smoothstep(0.,70.,max(q.x,q.y))); }`;
export const rayVS = `
attribute vec3 aPosition; attribute vec4 aA, aB, aC, aD;
uniform mat4 matrix_viewProjection; uniform vec4 screen_size; uniform float uWidth,uTime,uPeriod,uStill;
varying vec3 vCol; varying vec2 vS; varying vec2 vA;
void main(void){ // inside the white coat the lines are a deeper amber, so they read
  vec4 a=matrix_viewProjection*vec4(aA.xyz,1.), b=matrix_viewProjection*vec4(aB.xyz,1.);
  vec2 d=(b.xy/b.w-a.xy/a.w)*screen_size.xy; float l=length(d); vec2 u=l>1e-4?d/l:vec2(1.,0.), n=vec2(-u.y,u.x);
  float s=aPosition.x, t=mix(aA.w,aB.w,s), age=mod(uTime-aC.w,uPeriod)-t; if(uStill>.5) age=.9;
  float w=uWidth*(1.+.7*exp(-max(age,0.)*16.))*aD.z; vec4 p=mix(a,b,s);
  p.xy+=(n*aPosition.y*w+u*(s*2.-1.)*min(w*.22,l*.5))/screen_size.xy*p.w;
  vCol=aC.rgb*mix(vec3(1.),vec3(.95,.66,.34),step(aA.y+aB.y,-.002)); vS=vec2(aPosition.y,mix(aD.x,aD.y,s)); vA=vec2(age,aD.w); gl_Position=p;
}`;
export const rayFS = `precision highp float;` + MASK + `
uniform float uStill,uGhost; varying vec3 vCol; varying vec2 vS; varying vec2 vA;
void main(void){
  float age=vA.x; if(age<0.) discard;
  float s=abs(vS.x), core=1.-smoothstep(.16,.42,s), halo=pow(1.-s,2.2);
  float tr=uStill>.5?.72:mix(.10,.95,exp(-age/2.1))*(1.-smoothstep(6.5,9.,age)), head=uStill>.5?0.:exp(-age*24.);
  float k=vS.y*uAlpha*keep(); if(uGhost>0.){ tr=uGhost; head=0.; }
  float a=(core*.95+halo*.30)*tr*k; vec3 c=mix(vCol*vec3(1.,.82,.55),vec3(1.,1.,.94),core*(.12*vS.y+.8*head));
  gl_FragColor=vec4(c*a+(vCol*halo*.8+core*.5)*head*k,min(1.,a+head*core*k));
}`;
/** Heat: one soft waving band per 10 W/m2. dir +1 leaves, -1 arrives. */
export const heatVS = `
attribute vec3 aPosition; attribute vec4 aA, aB; // x, z, phase, dir | amplitude, waves, speed, height
uniform mat4 matrix_viewProjection; uniform vec4 screen_size; uniform float uTime,uS,uHeatW; uniform vec2 uHeatX; varying vec4 vH; // uHeatX: middle and width of the strip that glows
vec3 at(float s){ float up=s*aB.w; float grow=smoothstep(0.,.25,s); return vec3(uHeatX.x/uS+aA.x*uHeatX.y/uS+aB.x*grow*sin(6.2832*(aB.y*s+aA.z)-aA.w*uTime*aB.z)+aB.x*.6*grow*sin(6.2832*(aB.y*.43*s+aA.z*3.)+uTime*.3), up, aA.y)*uS; }
void main(void){ float s=aPosition.x; vec4 a=matrix_viewProjection*vec4(at(s),1.), b=matrix_viewProjection*vec4(at(s+.012),1.); vec2 d=(b.xy/b.w-a.xy/a.w)*screen_size.xy; d=normalize(d+vec2(1e-5,0.));
  a.xy+=vec2(-d.y,d.x)*aPosition.y*uHeatW/screen_size.xy*a.w; vH=vec4(s,aPosition.y,aA.z,aA.w); gl_Position=a; }`;
export const heatFS = `precision highp float;` + MASK + `
uniform float uTime,uStill; varying vec4 vH;
void main(void){ float s=vH.x, e=1.-abs(vH.y); e=e*e*(3.-2.*e); float a;
  float t=uStill>.5?.3:uTime;
  if(vH.w>0.){ float p=fract(s*.9-t*.16+vH.z); a=(.26+.60*smoothstep(0.,.75,p)*(1.-smoothstep(.86,1.,p)))*(1.-smoothstep(.35,1.,s)); }
  else { float p=fract(s*4.+t*.4+vH.z); a=.62*smoothstep(.0,.12,p)*(1.-smoothstep(.46,.58,p))*(1.-smoothstep(.55,1.,s))*smoothstep(.0,.04,s); }
  a*=e*uAlpha*keep(); vec3 c=vH.w>0.?vec3(.90,.13,.38):vec3(1.,.60,.74); gl_FragColor=vec4(c*a,a); }`;
/** Where a ray ends: a short rose flash. */
export const flashVS = `
attribute vec3 aPosition; attribute vec4 aA, aB; // position, time | start, kind
uniform mat4 matrix_viewProjection; uniform vec4 screen_size; uniform float uTime,uPeriod,uStill,uFlashW; varying vec3 vF;
void main(void){ float age=mod(uTime-aB.x,uPeriod)-aA.w; if(uStill>.5) age=.55; vec4 p=matrix_viewProjection*vec4(aA.xyz,1.); float g=age<0.?0.:uFlashW*(.55+.75*(1.-exp(-age*5.)));
  p.xy+=aPosition.xy*vec2(aB.y>.5?1.9:1.,aB.y>.5?.8:1.)*g/screen_size.xy*p.w; vF=vec3(aPosition.xy,age); gl_Position=p; }`;
export const flashFS = `precision highp float;` + MASK + `
varying vec3 vF;
void main(void){ if(vF.z<0.) discard; float r=length(vF.xy), f=exp(-vF.z*.9)*(1.-smoothstep(5.,8.,vF.z)); float ring=exp(-pow((r-.72)/.10,2.))*exp(-vF.z*2.2), dot_=1.-smoothstep(.16,.26,r), glow=pow(max(0.,1.-r),2.);
  float a=(dot_*.95+glow*.55*f+ring*.8)*max(f,.7*dot_)*uAlpha*keep(); vec3 c=mix(vec3(.90,.10,.36),vec3(1.,.86,.90),dot_*f*.7); gl_FragColor=vec4(c*a,a); }`;
