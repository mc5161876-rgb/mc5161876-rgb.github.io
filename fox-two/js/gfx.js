// Rendering pipeline: physically based sky, volumetric clouds, HDR bloom and filmic grading.
import * as THREE from 'three';
import { SUN, HALF, readAsset } from './world.js';

export const CLOUD_BASE = 2750, CLOUD_TOP = 5000;
export const U = { // uniforms shared by every material
  uTime: { value: 0 }, uWind: { value: new THREE.Vector2() }, uSun: { value: new THREE.Vector3(...SUN) }, uSunCol: { value: new THREE.Vector3(17.5, 14.4, 10.9) },
  tSky: { value: null }, tWeather: { value: null }, tDetail: { value: null }, tLit: { value: null }, uCam: { value: new THREE.Vector3() },
  tDepth: { value: null }, tCloudD: { value: null }, tCloud: { value: null }, uRes: { value: new THREE.Vector2() }, uNF: { value: new THREE.Vector2(1, 120000) }, uClouds: { value: 1 },
};
export const pick = (...k) => Object.fromEntries((k.includes('uTime') ? [...k, 'uWind'] : k).map(n => [n, U[n]]));

export const COMMON = /* glsl */`
precision highp float; precision highp sampler3D;
uniform float uTime; uniform vec2 uWind; uniform vec3 uSun, uSunCol, uCam; uniform sampler2D tSky, tWeather;
#define PI 3.14159265
vec2 skyUV(vec3 d){ float e=asin(clamp(d.y,-1.,1.))/(PI*.5); return vec2(atan(d.z,d.x)/(2.*PI)+.5, .5+.5*sign(e)*sqrt(abs(e))); }
vec3 skyAt(vec3 d){ return textureLod(tSky, skyUV(d), 0.).rgb; }
float hgp(float m,float g){ return (1.-g*g)/(4.*PI*pow(1.+g*g-2.*g*m,1.5)); }
#define HAZE_H 1500.
#define HAZE vec3(2.6e-5,2.75e-5,2.9e-5)
vec3 hazeLight(vec3 v,float sun){ float m=dot(v,uSun); return uSunCol*(hgp(m,.80)*.40+hgp(m,.25)*.36)*sun+skyAt(vec3(v.x*.2,.55,v.z*.2))*.34; }
float slab(float y0,float dy,float H){ return abs(dy)<1.?exp(-y0/H):H*(exp(-y0/H)-exp(-(y0+dy)/H))/dy; }
// clear air between the camera and p. Haze is added by the volumetric pass for solid things and analytically for particles.
vec3 airR(vec3 c, vec3 p){
  vec3 v=p-uCam; float d=length(v); v/=max(d,1.); float y0=max(uCam.y,0.), dy=max(p.y,0.)-y0;
  vec3 T=exp(-d*vec3(5.8,13.5,33.1)*1.15e-6*slab(y0,dy,8000.)); return c*T+skyAt(normalize(vec3(v.x,max(v.y,.0)+.06,v.z)))*(1.-T)*.80;
}
vec3 aerial(vec3 c, vec3 p){
  vec3 v=p-uCam; float d=length(v); v/=max(d,1.); float y0=max(uCam.y,0.), dy=max(p.y,0.)-y0;
  vec3 T=exp(-d*HAZE*slab(y0,dy,HAZE_H)); return airR(c,p)*T+hazeLight(v,.8)*(1.-T);
}
vec4 weather4(vec2 p){ return textureLod(tWeather,(p+uWind)/46000.,0.); }
float cover(vec2 p){ return smoothstep(.44,.68,weather4(p).r); }
float cloudShade(vec3 p){ vec2 q=p.xz+uSun.xz*(${CLOUD_BASE + 300}.-p.y)/uSun.y; return 1.-.86*smoothstep(.10,.62,cover(q))*step(p.y,${CLOUD_BASE + 300}.); }
`;
const FSV = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;

export let weather;
function makeDetail(d) {
  const S = 512;
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
function makeWeather(d) {
  weather = d;
  const S = 512;
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
const NOISE3 = /* glsl */`precision highp float; precision highp int; varying vec2 vUv; uniform float uZ;
vec3 h3(vec3 p,float f){ uvec3 q=uvec3(ivec3(mod(p,f)))*uvec3(1597334673U,3812015801U,2798796415U); uvec3 n=(q.x^q.y^q.z)*uvec3(1597334673U,3812015801U,2798796415U); return vec3(n)*(1./4294967295.); }
float wor(vec3 p,float f){ p*=f; vec3 i=floor(p),u=p-i; float m=1.; for(int z=-1;z<2;z++)for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec3 o=vec3(x,y,z); vec3 d=o+h3(i+o,f)-u; m=min(m,dot(d,d)); } return 1.-sqrt(m); }
float per(vec3 p,float f){ p*=f; vec3 i=floor(p),u=p-i,w=u*u*u*(u*(u*6.-15.)+10.); float s=0.; for(int k=0;k<8;k++){ vec3 o=vec3(k&1,(k>>1)&1,(k>>2)&1); vec3 g=h3(i+o,f)*2.-1.; vec3 a=mix(1.-w,w,o); s+=dot(g,u-o)*a.x*a.y*a.z; } return s; }
void main(){ vec3 p=vec3(vUv,uZ); float a=0.,q=1.; for(float f=4.;f<65.;f*=2.){ a+=per(p,f)*q; q*=.55; } a=clamp(a*.62+.5,0.,1.);
  float w4=wor(p,4.),w8=wor(p,8.),w16=wor(p,16.),w32=wor(p,32.); float A=w4*.625+w8*.25+w16*.125,B=w8*.625+w16*.25+w32*.125,C=w16*.7+w32*.3; gl_FragColor=vec4(clamp((a-(A-1.))/(2.-A)*1.0,0.,1.)*mix(.75,1.,A),A,B,C); }`;

const SKY_FRAG = /* glsl */`
precision highp float; varying vec2 vUv; uniform vec3 uSun;
#define PI 3.14159265
const vec3 bR=vec3(5.8,13.5,33.1)*1e-6; const float bM=5e-6, R0=6360e3, R1=6420e3; const vec3 oz=vec3(.65,1.88,.085)*1e-6;
float hit(vec3 o,vec3 d,float r){ float b=dot(o,d),c=dot(o,o)-r*r; return -b+sqrt(max(b*b-c,0.)); }
void main(){
  float e=vUv.y*2.-1.; float el=sign(e)*e*e*PI*.5, az=(vUv.x-.5)*2.*PI; float below=max(0.,-el); el=max(el,.002);
  vec3 d=vec3(cos(el)*cos(az),sin(el),cos(el)*sin(az)), o=vec3(0.,R0+1200.,0.);
  float L=hit(o,d,R1), dt=L/40.; vec3 sR=vec3(0),sM=vec3(0),ms=vec3(0); float oR=0.,oM=0.,oO=0.;
  for(int i=0;i<40;i++){ float a=(float(i)+.5)/40.; float t=a*a*L, w=2.*a*dt; vec3 p=o+d*t; float h=length(p)-R0, r=exp(-h/8e3)*w, m=exp(-h/1200.)*w, q=max(0.,1.-abs(h-25e3)/15e3)*w; oR+=r;oM+=m;oO+=q;
    float l=hit(p,uSun,R1)/8.; float lR=0.,lM=0.,lO=0.; for(int j=0;j<8;j++){ float g=length(p+uSun*l*(float(j)+.5))-R0; lR+=exp(-g/8e3)*l; lM+=exp(-g/1200.)*l; lO+=max(0.,1.-abs(g-25e3)/15e3)*l; }
    vec3 T=exp(-(bR*(oR+lR)+bM*1.1*(oM+lM)+oz*(oO+lO))); sR+=T*r; sM+=T*m; ms+=exp(-(bR*oR+bM*oM)*.6)*r*exp(-bR*lR*.5); }
  float mu=dot(d,uSun), g=.78; float pR=3./(16.*PI)*(1.+mu*mu), pM=3./(8.*PI)*((1.-g*g)*(1.+mu*mu))/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5));
  vec3 c=20.*(sR*bR*pR+sM*bM*pM+ms*bR*.030);
  c=mix(c,c*vec3(.32,.36,.40),smoothstep(0.,.5,below));
  gl_FragColor=vec4(c,1.);
}`;

const CLOUD_FRAG = /* glsl */`
layout(location=1) out highp vec4 oDist;
uniform sampler3D tNoise; uniform sampler2D tDepth,tLit,tDetail; uniform vec2 uNF; uniform mat4 uInvPV; uniform vec3 uFwd; uniform float uFrame; uniform vec2 uCRes;
varying vec2 vUv;
const float B=${CLOUD_BASE}., T=${CLOUD_TOP}.;
float re(float v,float a,float b){ return clamp((v-a)/(b-a),0.,1.); }
float dens(vec3 p, bool fine){
  float h=(p.y-B)/(T-B); if(h<=0.||h>=1.) return 0.;
  vec4 w=weather4(p.xz); float cov=smoothstep(.44,.68,w.r); if(cov<=.01) return 0.;
  float top=mix(.26,.98,clamp(w.g*1.5-.35,0.,1.)*cov); float prof=smoothstep(0.,.10,h)*(1.-smoothstep(top*.35,top,h)); if(prof<=0.) return 0.;
  vec3 q=p+vec3(uWind.x,0.,uWind.y); vec4 n=textureLod(tNoise,q/5600.,0.); 
  float d=re(n.r*mix(.55,1.,prof),1.-cov*.68*prof,1.); if(d<=0.) return 0.;
  if(fine){ vec4 e=textureLod(tNoise,q/930.+vec3(0.,-uTime*.0022,0.),0.); float f=e.g*.45+e.b*.35+e.a*.2; f=mix(1.-f,f,clamp(h*5.,0.,1.)); d=re(d,f*.34*(1.-d*.6),1.); }
  return d;
}
float mist(vec3 p,vec4 w){ float top=mix(160.,620.,w.b), k=smoothstep(.40,.72,w.b+(texture2D(tDetail,p.xz/6100.+uTime*.0011).r-.5)*.5); return k*(1.-smoothstep(top*.35,top,p.y+(texture2D(tDetail,p.xz/1700.-uTime*.002).a-.5)*240.)); }
void main(){
  vec4 w=uInvPV*vec4(vUv*2.-1.,1.,1.); vec3 rd=normalize(w.xyz/w.w-uCam);
  float z=texture2D(tDepth,vUv).r, vz=uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)), sd=vz/dot(rd,uFwd); if(z>=.99999) sd=1e6;
  float t0=0.,t1=1e6; if(abs(rd.y)>1e-4){ float a=(B-uCam.y)/rd.y,b=(T-uCam.y)/rd.y; t0=max(0.,min(a,b)); t1=max(a,b); } else if(uCam.y<B||uCam.y>T) t1=-1.;
  t1=min(t1,min(sd,52000.)); vec3 col=vec3(0); float tr=1., md=0., ws=0., mu=dot(rd,uSun);
  float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uFrame*.61803399);
  if(t1>t0){
    vec3 up=skyAt(vec3(0,1,0)), hz=skyAt(normalize(vec3(-uSun.x,.25,-uSun.z)));
    float p0=mix(hgp(mu,.78),hgp(mu,-.15),.35),p1=mix(hgp(mu,.42),hgp(mu,-.1),.4),p2=.08;
    float t=t0, st=SMIN+t*SGROW; t+=st*j; int miss=0;
    for(int i=0;i<STEPS;i++){
      if(t>t1||tr<.012) break; vec3 p=uCam+rd*t; st=SMIN+t*SGROW; float d=dens(p,t<22000.);
      if(d>.003){
        float od=0., ls=38.; vec3 lp=p; for(int k=0;k<6;k++){ lp+=uSun*ls*.5; od+=dens(lp,k<2)*ls; lp+=uSun*ls*.5; ls*=1.75; }
        float h=(p.y-B)/(T-B), ex=d*.036; float o=od*.036;
        vec3 L=uSunCol*(exp(-o)*p0*2.1+exp(-o*.28)*p1*1.15+exp(-o*.07)*p2*.95)*(1.-exp(-d*7.-h*2.)*.55)+mix(vec3(dot(hz+up,vec3(.30))),mix(hz,up,.5),.6)*(.28+.62*h);
        float a=1.-exp(-ex*st); vec3 S=airR(L,p)*a; col+=tr*S; md+=t*tr*a; ws+=tr*a; tr*=1.-a;
      }
      t+=st;
    }
  }
  float cd=ws>.001?md/ws:1e6; 
  // haze and valley mist lit by the sun, so ridges and cloud gaps throw shafts
  { float far=min(sd,42000.), Tm=1., Tc=1.; vec3 F=vec3(0); float pr=0.; bool past=false; float ph=hgp(mu,.80)*.40+hgp(mu,.25)*.36, pm=hgp(mu,.62)*.9+.050; vec3 amb=skyAt(vec3(rd.x*.2,.55,rd.z*.2))*.34; 
    if(rd.y>0.) far=min(far,max(0.,(7000.-uCam.y))/max(rd.y,.0001));
    for(int i=0;i<FSTEPS;i++){ float a=(float(i)+j)/float(FSTEPS), e=(float(i)+1.)/float(FSTEPS), t=far*a*a, n=far*e*e; float dt=n-pr; pr=n; vec3 p=uCam+rd*t; vec4 wt=weather4(p.xz*1.7+9000.); float y=max(p.y,0.);
      float hz=2.75e-5*exp(-y/HAZE_H)*(.7+wt.b*.6), ms=p.y<760.?mist(p,wt)*MISTK:0.; float s=smoothstep(-70.,70.,p.y-textureLod(tLit,(p.xz+HALFW)/(2.*HALFW),0.).r)*cloudShade(p);
      if(!past&&t>cd){ Tc=Tm; past=true; } float x=(hz+ms)*dt, q=1.-exp(-x); vec3 L=(uSunCol*(ph*hz+pm*ms*1.5)*s+amb*(hz+ms*1.9))/max(hz+ms,1e-9); F+=L*q*Tm*(past?tr:1.); Tm*=1.-q; }
    if(!past) Tc=Tm; col=col*Tc+F; tr*=Tm; }
  gl_FragColor=vec4(col,tr); oDist=vec4(ws>.02?cd:min(min(sd,24000.),t1>0.?max(t0,9000.):24000.),sd,0.,1.);
}`;
const TEMPORAL_FRAG = /* glsl */`
precision highp float; varying vec2 vUv;
uniform sampler2D tCur,tCurD,tHist; uniform mat4 uInvPV,uPrevPV; uniform vec3 uCam; uniform vec2 uCRes; uniform float uReset;
void main(){
  vec4 c=texture2D(tCur,vUv), D=texture2D(tCurD,vUv), lo=c, hi=c; vec2 e=1./uCRes;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec4 s=texture2D(tCur,vUv+vec2(x,y)*e); lo=min(lo,s); hi=max(hi,s); }
  vec4 w=uInvPV*vec4(vUv*2.-1.,1.,1.); vec3 p=uCam+normalize(w.xyz/w.w-uCam)*D.x; vec4 q=uPrevPV*vec4(p,1.); vec2 h=q.xy/q.w*.5+.5;
  vec4 o=c; if(uReset<.5&&q.w>0.&&all(greaterThan(h,vec2(0)))&&all(lessThan(h,vec2(1)))){ vec4 g=(hi-lo)*.25; o=mix(clamp(texture2D(tHist,h),lo-g,hi+g),c,.12); }
  gl_FragColor=o;
}`;
const SAFE = /* glsl */`precision highp float; vec3 safe(vec3 c){ uvec3 b=floatBitsToUint(c)&uvec3(0x7f800000u); return b.x==0x7f800000u||b.y==0x7f800000u||b.z==0x7f800000u?vec3(0.):clamp(c,0.,400.); } // one broken pixel must never spread
`;
const COMPOSITE_FRAG = SAFE + /* glsl */` varying vec2 vUv; uniform sampler2D tScene,tDepth,tCloud,tCloudD; uniform vec2 uNF,uCRes; uniform float uClouds;
void main(){
  vec3 c=texture2D(tScene,vUv).rgb;
  if(uClouds>.5){ float z=texture2D(tDepth,vUv).r, vz=z>=.99999?1e6:uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x));
    vec2 p=vUv*uCRes-.5, f=fract(p); vec2 b=(floor(p)+.5)/uCRes, e=1./uCRes; vec4 s=vec4(0); float W=0.;
    for(int y=0;y<2;y++)for(int x=0;x<2;x++){ vec2 o=vec2(x,y), u=b+o*e; float d=texture2D(tCloudD,u).g; vec2 g=mix(1.-f,f,o); float w=(g.x*g.y+.002)/(.02+abs(min(d,6e4)-min(vz,6e4))/min(vz,6e4)); s+=texture2D(tCloud,u)*w; W+=w; }
    s/=W; c=c*s.a+s.rgb; }
  gl_FragColor=vec4(safe(c),1.);
}`;
const DOWN_FRAG = SAFE + /* glsl */` varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first;
vec3 s(vec2 o){ return first>.5?safe(texture2D(t,vUv+o*px).rgb):texture2D(t,vUv+o*px).rgb; }
void main(){ vec3 a=s(vec2(-1,-1)),b=s(vec2(1,-1)),c=s(vec2(-1,1)),d=s(vec2(1,1)),e=s(vec2(0));
  if(first>.5){ a/=1.+max(a.r,max(a.g,a.b))*.06; b/=1.+max(b.r,max(b.g,b.b))*.06; c/=1.+max(c.r,max(c.g,c.b))*.06; d/=1.+max(d.r,max(d.g,d.b))*.06; e/=1.+max(e.r,max(e.g,e.b))*.06; }
  gl_FragColor=vec4((a+b+c+d)*.125+e*.5,1.); }`;
const UP_FRAG = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D t; uniform vec2 px;
void main(){ vec3 c=vec3(0); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++) c+=texture2D(t,vUv+vec2(x,y)*px).rgb*float((2-abs(x))*(2-abs(y))); gl_FragColor=vec4(c/16.,1.); }`;
const FXAA_FRAG = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D t; uniform vec2 uRes;
float L(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
void main(){ vec2 p=1./uRes; vec3 m=texture2D(t,vUv).rgb; float a=L(texture2D(t,vUv+vec2(-1,-1)*p).rgb),b=L(texture2D(t,vUv+vec2(1,-1)*p).rgb),c=L(texture2D(t,vUv+vec2(-1,1)*p).rgb),d=L(texture2D(t,vUv+vec2(1,1)*p).rgb),e=L(m); float lo=min(e,min(min(a,b),min(c,d))),hi=max(e,max(max(a,b),max(c,d)));
  vec2 g=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); float r=max((a+b+c+d)*.03125,.0078); g=clamp(g/(min(abs(g.x),abs(g.y))+r),-8.,8.)*p; vec3 A=.5*(texture2D(t,vUv-g/6.).rgb+texture2D(t,vUv+g/6.).rgb),B=A*.5+.25*(texture2D(t,vUv-g*.5).rgb+texture2D(t,vUv+g*.5).rgb); float l=L(B); gl_FragColor=vec4(hi-lo<.04?m:(l<lo||l>hi)?A:B,1.); }`;
const LUM_FRAG = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D t,tPrev; uniform float uK;
void main(){ float s=0.,w=0.; for(int y=0;y<8;y++)for(int x=0;x<12;x++){ vec2 u=(vec2(x,y)+.5)/vec2(12.,8.); vec3 c=texture2D(t,u).rgb; float l=log2(max(dot(c,vec3(.3,.59,.11)),.02)); float k=1.-.75*length(u-vec2(.5,.45)); s+=l*k; w+=k; } gl_FragColor=vec4(mix(texture2D(tPrev,vec2(.5)).r,s/w,uK),0.,0.,1.); }`;
const BLUR_FRAG = SAFE + /* glsl */` varying vec2 vUv; uniform sampler2D t,tDepth; uniform mat4 uInvPV,uPrevPV; uniform vec3 uCam; uniform vec2 uNF; uniform float uNear,uShut;
float vz(vec2 u){ float z=texture2D(tDepth,u).r; return uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)); }
void main(){ vec3 c=texture2D(t,vUv).rgb; float d=vz(vUv); if(d<uNear){ gl_FragColor=vec4(c,1.); return; } // the player's own jet stays sharp
  vec4 w=uInvPV*vec4(vUv*2.-1.,1.,1.); vec3 rd=w.xyz/w.w-uCam; vec4 h=uInvPV*vec4(vUv*2.-1.,texture2D(tDepth,vUv).r*2.-1.,1.); vec3 p=d>60000.?uCam+normalize(rd)*60000.:h.xyz/h.w; vec4 q=uPrevPV*vec4(p,1.); vec2 v=(vUv-(q.xy/q.w*.5+.5))*uShut; if(q.w<=0.) v=vec2(0); float l=length(v); if(l>.045) v*=.045/l;
  if(l<.0004){ gl_FragColor=vec4(c,1.); return; } float W=1.; float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5; for(int i=0;i<9;i++){ vec2 u=vUv+v*((float(i)+j)/8.-.5); if(vz(u)<uNear) continue; c+=min(safe(texture2D(t,u).rgb),vec3(60.)); W++; } gl_FragColor=vec4(c/W,1.); }`;
const FINAL_FRAG = SAFE + /* glsl */` varying vec2 vUv; uniform sampler2D t,tBloom,tStreak,tLum; uniform vec2 uRes; uniform float uTime,uG,uRed,uHit,uExp,uSpeed; uniform vec4 uHeat[2];
vec3 aces(vec3 v){ v=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v; vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.4329510)+.238081; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.); }
void main(){
  vec2 p=vUv*2.-1., u=vUv; float r=dot(p,p); vec3 c; float asp=uRes.x/uRes.y;
  for(int i=0;i<2;i++){ vec4 h=uHeat[i]; if(h.w>.001){ vec2 q=(vUv-h.xy)*vec2(asp,1.)/h.z; float k=exp(-dot(q,q)*1.6)*h.w; u+=k*h.z*.020*vec2(sin(q.y*19.-uTime*47.)+sin(q.x*31.+uTime*39.),cos(q.x*23.-uTime*43.)+sin(q.y*29.+uTime*51.)); } } // hot air behind the nozzles
  float ca=(.0005+uHit*.006)*r; c=safe(vec3(texture2D(t,u+p*ca).r,texture2D(t,u).g,texture2D(t,u-p*ca).b));
  vec2 e=1./uRes; vec3 n=(texture2D(t,u+vec2(e.x,0.)).rgb+texture2D(t,u-vec2(e.x,0.)).rgb+texture2D(t,u+vec2(0.,e.y)).rgb+texture2D(t,u-vec2(0.,e.y)).rgb)*.25; n=safe(n); vec3 sh=c/(1.+c),sn=n/(1.+n); sh=clamp(sh+(sh-sn)*.32,0.,.995); c=sh/(1.-sh);
  if(uSpeed>.01){ vec3 b=vec3(0); for(int i=1;i<6;i++) b+=texture2D(t,vUv-p*float(i)*.004*uSpeed*r).rgb; c=mix(c,b/5.,smoothstep(.25,1.4,r)*.8); }
  c+=texture2D(tBloom,vUv).rgb*.017+texture2D(tStreak,vUv).rgb*vec3(.55,.75,1.25)*.020;
  float ev=clamp(-(texture2D(tLum,vec2(.5)).r)-.05,-1.1,1.0); c*=uExp*exp2(ev*.78);
  c=aces(max(c-.010,0.)*1.02); c=pow(c,vec3(1./2.2)); float l=dot(c,vec3(.3,.59,.11));
  c=mix(c,c*c*(3.-2.*c),.72); c+=(vec3(-.012,.002,.020)*(1.-l)+vec3(.010,.004,-.006)*l)*smoothstep(0.,.25,l);            // cool shadows, warm highlights
  c=mix(vec3(l),c,.87-.8*clamp(uG*1.4,0.,1.)); 
  c*=1.-.055*r*r-.05*r; float R=length(p*vec2(1.,.85)); c*=1.-smoothstep(1.35-uG*1.45,1.75-uG*1.45,R)*min(1.,uG*3.); c*=1.-smoothstep(.85,1.,uG);
  c=mix(c,vec3(.55,.02,.0)*(.3+l),uRed*(.35+.4*r)); c+=vec3(.5,.06,.02)*uHit*r*.35;
  c+=(fract(sin(dot(gl_FragCoord.xy+fract(uTime)*91.,vec2(12.9898,78.233)))*43758.5453)-.5)*.020;
  gl_FragColor=vec4(c,1.);
}`;
const STREAK_FRAG = /* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D t; uniform float px,first; void main(){ vec3 c=vec3(0); float W=0.; for(int i=-7;i<=7;i++){ float w=exp(-float(i*i)*.045); vec3 s=texture2D(t,vUv+vec2(float(i)*px,0.)).rgb; if(first>.5) s=max(s-vec3(9.),0.)*min(1.,60./(1.+dot(s,vec3(.33)))); c+=s*w; W+=w; } gl_FragColor=vec4(c/W,1.); }`;

// All game WebPs are opaque and upright. For optional detail, split the large
// transfer across frames and expose the texture only after the last mip is ready.
export async function loadTexture(url, settings, renderer) {
  // Chrome can reject blob() on a preloaded image despite a complete HTTP 200.
  const blob = new Blob([await readAsset(url)], { type: 'image/webp' });
  const image = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const tex = Object.assign(new THREE.Texture(image), { flipY: false, anisotropy: 8, ...settings });
  tex.needsUpdate = true;
  const { width, height } = image, rows = 128;
  if (!renderer || width * height < 2e6 || height % rows || typeof OffscreenCanvas === 'undefined') return tex;
  const strip = new OffscreenCanvas(width, rows).getContext('2d', { alpha: false, willReadFrequently: true });
  if (!strip) return tex;
  const source = new THREE.DataTexture(null, width, rows), pos = new THREE.Vector2();
  tex.source.dataReady = tex.mipmapsAutoUpdate = false;
  renderer.initTexture(tex);
  tex.source.dataReady = true;
  for (let y = 0; y < height; y += rows) {
    await new Promise(requestAnimationFrame);
    strip.drawImage(image, 0, y, width, rows, 0, 0, width, rows);
    source.image.data = new Uint8Array(strip.getImageData(0, 0, width, rows).data.buffer);
    tex.mipmapsAutoUpdate = y + rows === height;
    renderer.copyTextureToTexture(source, tex, null, pos.set(0, y));
  }
  image.close();
  return tex;
}

export class Gfx {
  constructor(canvas, fields) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false });
    if (!r.capabilities.isWebGL2) throw new Error('WebGL 2 is required');
    const gl = r.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (!gl.getExtension('EXT_color_buffer_float')) throw Error('WebGL float buffers are required');
    gl.getExtension('OES_texture_float_linear');
    // Rasterisers without a GPU can spend seconds building a single volume texture.
    this.software = /swiftshader|llvmpipe|softpipe|software rasterizer|\bwarp\b|microsoft basic (render|display)/i.test(dbg && gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL));
    this.compact = this.software || navigator.deviceMemory <= 4 || r.capabilities.maxTextureSize < 8192;
    const samples = format => gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES);
    const color = samples(gl.RGBA16F), depth = samples(gl.DEPTH_COMPONENT24);
    this.msaa = Array.from(color).filter(n => depth.includes(n));
    const noise = this.software ? 40 : 128, skySize = this.software ? 128 : 512;
    r.autoClear = false; r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.info.autoReset = false;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene(); this.fx = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(62, 1, 1, 120000);
    this.camera.rotation.order = 'YXZ'; this.near = 0;
    this.qs = new THREE.Scene(); this.qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.qs.add(this.quad);
    const mat = (f, u, x = {}) => new THREE.ShaderMaterial({ vertexShader: FSV, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false, ...x }); this.mat = mat;
    U.tWeather.value = makeWeather(fields.weather); U.tDetail.value = makeDetail(fields.detail);
    const n3 = this.n3 = new THREE.WebGL3DRenderTarget(noise, noise, noise, { depthBuffer: false }); n3.texture.wrapS = n3.texture.wrapT = n3.texture.wrapR = THREE.RepeatWrapping; n3.texture.magFilter = n3.texture.minFilter = THREE.LinearFilter;
    { const m = mat(NOISE3, { uZ: { value: 0 } }); this.quad.material = m; for (let i = 0; i < noise; i++) { m.uniforms.uZ.value = (i + .5) / noise; r.setRenderTarget(n3, i); r.render(this.qs, this.qc); } r.setRenderTarget(null); m.dispose(); }
    this.scale = 1; this.frame = 0; this.prevPV = new THREE.Matrix4(); this.pv = new THREE.Matrix4(); this.ipv = new THREE.Matrix4();
    this.skyRT = new THREE.WebGLRenderTarget(skySize, skySize, { type: THREE.HalfFloatType, depthBuffer: false }); this.skyRT.texture.wrapS = THREE.RepeatWrapping;
    const skyMat = mat(SKY_FRAG, pick('uSun')); this.pass(skyMat, this.skyRT); skyMat.dispose(); U.tSky.value = this.skyRT.texture;
    this.cloudU = { ...pick('uTime', 'uSun', 'uSunCol', 'uCam', 'tSky', 'tWeather', 'tDepth', 'tLit', 'tDetail', 'uNF'), tNoise: { value: n3.texture }, uInvPV: { value: this.ipv }, uFwd: { value: new THREE.Vector3() }, uFrame: { value: 0 }, uCRes: { value: new THREE.Vector2() } };
    this.cloudM = mat(COMMON + CLOUD_FRAG, this.cloudU, { defines: { STEPS: 80, SMIN: '45.', SGROW: '.034', FSTEPS: 20, HALFW: HALF + '.', MISTK: '4.2e-4' } });
    this.tempM = mat(TEMPORAL_FRAG, { tCur: { value: null }, tCurD: { value: null }, tHist: { value: null }, uInvPV: { value: this.ipv }, uPrevPV: { value: this.prevPV }, uCam: U.uCam, uCRes: this.cloudU.uCRes, uReset: { value: 1 } });
    this.compM = mat(COMPOSITE_FRAG, { tScene: { value: null }, ...pick('tDepth', 'tCloud', 'tCloudD', 'uNF', 'uClouds'), uCRes: this.cloudU.uCRes });
    this.downM = mat(DOWN_FRAG, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.upM = mat(UP_FRAG, { t: { value: null }, px: { value: new THREE.Vector2() } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true });
    this.blurM = mat(BLUR_FRAG, { t: { value: null }, ...pick('tDepth', 'uCam', 'uNF'), uInvPV: { value: this.ipv }, uPrevPV: { value: this.prevPV }, uNear: { value: 0 }, uShut: { value: .5 } });
    this.lumM = mat(LUM_FRAG, { t: { value: null }, tPrev: { value: null }, uK: { value: 1 } }); this.strM = mat(STREAK_FRAG, { t: { value: null }, px: { value: 0 }, first: { value: 0 } });
    this.lum = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter }));
    this.finalU = { t: { value: null }, tBloom: { value: null }, tStreak: { value: null }, tLum: { value: null }, uRes: U.uRes, uTime: U.uTime, uG: { value: 0 }, uRed: { value: 0 }, uHit: { value: 0 }, uExp: { value: 0.55 }, uSpeed: { value: 0 }, uHeat: { value: [new THREE.Vector4(0, 0, 1, 0), new THREE.Vector4(0, 0, 1, 0)] } };
    this.finalM = mat(FINAL_FRAG, this.finalU); this.fxaaM = mat(FXAA_FRAG, { t: { value: null }, uRes: U.uRes });
    // visible sky dome: sun, thin high cloud and a broken overcast far above the fight
    const HIGH = /* glsl */`vec4 high(vec3 d,vec3 o){ if(d.y<.012) return vec4(0,0,0,1); vec2 q=o.xz+d.xz/d.y*(9200.-o.y); float w=weather4(q*.42+vec2(5e4,2e4)).a, m=texture2D(tDetail,q/21000.).r, f=texture2D(tDetail,vec2(q.x*.8+q.y*.6,q.y*.8-q.x*.6)*vec2(1.,2.4)/30000.).a, g=texture2D(tDetail,q/5200.).r; float s=w+(m-.5)*.42+(f-.5)*.25+(g-.5)*.10; float a=smoothstep(.40,.62,s), th=smoothstep(.46,.92,s); float mu=max(dot(d,uSun),0.); 
        vec3 c=uSunCol*(hgp(mu,.72)*.95*exp(-th*3.4)+.030*exp(-th*1.8)+.012)+skyAt(vec3(0,1,0))*.36*(1.-th*.55); float fade=smoothstep(.012,.11,d.y); c=mix(skyAt(vec3(d.x,max(d.y,.05),d.z)),c,fade); a*=mix(.55,1.,th)*fade; return vec4(c*a,1.-a*.96); }`;
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthWrite: false, depthFunc: THREE.LessEqualDepth, uniforms: { ...pick('uTime', 'uSun', 'uSunCol', 'uCam', 'tSky', 'tWeather', 'tDetail'), uInvPV: { value: this.ipv } },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,1.,1.); }`,
      fragmentShader: COMMON + `varying vec2 vUv; uniform mat4 uInvPV; uniform sampler2D tDetail; ${HIGH}
      void main(){ vec4 w=uInvPV*vec4(vUv*2.-1.,1.,1.); vec3 d=normalize(w.xyz/w.w-uCam); vec3 c=skyAt(d); float mu=dot(d,uSun); c+=uSunCol*(smoothstep(.99990,.99996,mu)*26.+pow(max(mu,0.),1400.)*.5); vec4 h=high(d,uCam); c=c*h.a+h.rgb; gl_FragColor=vec4(c,1.); }` }));
    sky.frustumCulled = false; sky.renderOrder = 10; this.scene.add(sky);
    // image-based lighting for metal and glass: the same sky and overcast over dark ridges and snow
    const env = new THREE.Scene(), dome = new THREE.Mesh(new THREE.SphereGeometry(10, 64, 40), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: pick('uTime', 'uSun', 'uSunCol', 'uCam', 'tSky', 'tWeather', 'tDetail'), vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: COMMON + `varying vec3 d; uniform sampler2D tDetail; ${HIGH} void main(){ vec3 v=normalize(d); vec3 c=skyAt(vec3(v.x,max(v.y,.01),v.z)); vec4 h=high(vec3(v.x,max(v.y,.02),v.z),vec3(0.,1800.,0.)); c=c*h.a+h.rgb; float cu=smoothstep(.03,.12,v.y)*smoothstep(.52,.66,texture2D(tWeather,v.xz/(abs(v.y)+.3)*.16+.2).r); c=mix(c,uSunCol*.085+skyAt(vec3(0,1,0))*.3,cu*.8);
        float az=atan(v.z,v.x), rg=.02+.075*texture2D(tDetail,vec2(az*.35,.2)).r+.05*texture2D(tDetail,vec2(az*1.4,.7)).r-.03; float g=1.-smoothstep(rg-.012,rg+.012,v.y); vec2 q=v.xz/(abs(v.y)+.06); float sn=smoothstep(.45,.62,texture2D(tDetail,q*.21).r); vec3 gr=mix(vec3(.045,.05,.045),vec3(.62,.66,.72),sn*.75)*(uSunCol*.10+skyAt(vec3(0,1,0))*.7); gr=mix(skyAt(vec3(v.x,.05,v.z))*.75,gr,smoothstep(.0,.35,-v.y)*.8+.2); c=mix(c,gr,g); gl_FragColor=vec4(c,1.); }` }));
    env.add(dome); U.uTime.value = 1; const pm = new THREE.PMREMGenerator(r); this.scene.environment = pm.fromScene(env, 0, 0.1, 100, { size: this.software ? 64 : 256 }).texture; pm.dispose(); dome.geometry.dispose(); dome.material.dispose();
    const sun = this.sun = new THREE.DirectionalLight(new THREE.Color(1, 0.84, 0.66), 14.5); sun.castShadow = true; sun.shadow.mapSize.setScalar(this.software ? 512 : 2048); const sc = sun.shadow.camera; sc.left = sc.bottom = -13; sc.right = sc.top = 13; sc.near = 1; sc.far = 120; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.022; sun.shadow.radius = 1.6;
    this.scene.add(sun, sun.target);

  }
  setQuality(q) {
    this.q = q; const o = { low: { px: 1, msaa: 0, cs: 0.33, st: 44, sm: '90.', sg: '.070', fs: 12, grid: 0 }, medium: { px: 1, msaa: 2, cs: 0.42, st: 64, sm: '62.', sg: '.046', fs: 16, grid: 1 }, high: { px: 1.5, msaa: 4, cs: 0.5, st: 96, sm: '42.', sg: '.030', fs: 22, grid: 2 }, ultra: { px: 2, msaa: 4, cs: 0.5, st: 140, sm: '30.', sg: '.020', fs: 32, grid: 2 } }[q];
    this.fast = this.software && q === 'low';
    this.r.shadowMap.enabled = !this.fast;
    if (this.fast) Object.assign(o, { cs: .25, st: 18, sm: '180.', sg: '.15', fs: 6 });
    // Request only a supported sample count. Some drivers round 2 up to 4.
    o.msaa = Math.max(0, ...this.msaa.filter(n => n <= o.msaa));
    this.o = o; Object.assign(this.cloudM.defines, { STEPS: o.st, SMIN: o.sm, SGROW: o.sg, FSTEPS: o.fs }); this.cloudM.needsUpdate = true; this.w = 0;
  }
  resize() {
    const cw = Math.max(innerWidth, 1), ch = Math.max(innerHeight, 1);
    // Cap automatic resolution before allocating the HDR and history buffers on HiDPI screens.
    const cap = this.fast ? 175000 : this.software ? 1048576 : this.compact ? 1500000
      : this.auto ? 2304000 : this.q === 'ultra' ? 8388608 : 4194304;
    const pr = Math.min(devicePixelRatio || 1, this.o.px, Math.sqrt(cap / (cw * ch)), this.r.capabilities.maxTextureSize / Math.max(cw, ch)) * this.scale;
    const w = Math.max(32, Math.round(cw * pr)), h = Math.max(32, Math.round(ch * pr));
    if (w === this.w && h === this.h) return; this.w = w; this.h = h; this.r.setSize(w, h, false);
    for (const t of [this.rt, this.comp, this.mb, this.ldr, this.cl, this.h0, this.h1, this.s0, this.s1, ...(this.bl || [])]) t?.dispose();
    const HF = { type: THREE.HalfFloatType, depthBuffer: false }, RT = (w, h, o = HF) => new THREE.WebGLRenderTarget(w, h, o);
    this.rt = RT(w, h, { type: THREE.HalfFloatType, samples: this.o.msaa }); this.rt.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.comp = RT(w, h); this.mb = RT(w, h); this.ldr = RT(w, h, { depthBuffer: false });
    const cw2 = Math.round(w * this.o.cs), ch2 = Math.round(h * this.o.cs), M = { ...HF, count: 2 };
    // Only cloud colour has a history. Read distances from this frame's two-channel target.
    this.cl = RT(cw2, ch2, M); this.h0 = RT(cw2, ch2); this.h1 = RT(cw2, ch2);
    Object.assign(this.cl.textures[1], { format: THREE.RGFormat, type: THREE.FloatType,
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.bl = []; for (let i = 1, a = w >> 1, b = h >> 1; i <= 7 && b > 4; i++, a >>= 1, b >>= 1) this.bl.push(RT(a, b)); this.s0 = RT(w >> 3, h >> 3); this.s1 = RT(w >> 3, h >> 3);
    this.cloudU.uCRes.value.set(cw2, ch2); U.uRes.value.set(w, h); this.tempM.uniforms.uReset.value = 1; this.camera.aspect = cw / ch; this.cut = 2;
  }
  pass(m, target) { this.quad.material = m; this.r.setRenderTarget(target); this.r.render(this.qs, this.qc); }
  reset() { this.tempM.uniforms.uReset.value = 1; this.cut = Math.max(this.cut || 0, 1); } // the view jumped, so forget the last frame
  render(dt = 1 / 60) {
    const r = this.r, c = this.camera; this.frame++;
    U.uCam.value.copy(c.position); U.uNF.value.set(c.near, c.far);
    this.pv.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); this.ipv.copy(this.pv).invert();
    c.layers.set(0); r.info.reset(); r.setRenderTarget(this.rt); r.clear(); r.render(this.scene, c);
    U.tDepth.value = this.rt.depthTexture; U.uClouds.value = this.noClouds ? 0 : 1;
    if (!this.noClouds) {
      c.getWorldDirection(this.cloudU.uFwd.value); this.cloudU.uFrame.value = this.frame % 64; this.pass(this.cloudM, this.cl);
      const t = this.tempM.uniforms; t.tCur.value = this.cl.textures[0]; t.tCurD.value = this.cl.textures[1]; t.tHist.value = this.h0.texture; this.pass(this.tempM, this.h1); t.uReset.value = 0; [this.h0, this.h1] = [this.h1, this.h0];
      U.tCloud.value = this.h0.texture; U.tCloudD.value = this.cl.textures[1];
    }
    this.compM.uniforms.tScene.value = this.rt.texture; this.pass(this.compM, this.comp);
    const fx = (layer, to) => { c.layers.set(layer); r.setRenderTarget(to); r.shadowMap.autoUpdate = false; r.render(this.fx, c); r.shadowMap.autoUpdate = true; }; fx(0, this.comp);
    let hdr = this.comp; if (!this.cut && this.o.msaa) { const b = this.blurM.uniforms; b.t.value = hdr.texture; b.uNear.value = this.near; b.uShut.value = Math.min(1, .5 * (1 / 60) / Math.max(dt, 1 / 240)); this.pass(this.blurM, this.mb); hdr = this.mb; } fx(1, hdr); c.layers.set(0);
    let src = hdr; const d = this.downM.uniforms, u = this.upM.uniforms, s = this.strM.uniforms;
    this.bl.forEach((b, i) => { d.t.value = src.texture; d.px.value.set(1 / src.width, 1 / src.height); d.first.value = i ? 0 : 1; this.pass(this.downM, b); src = b; });
    s.t.value = this.bl[1].texture; s.px.value = 1 / this.s0.width; s.first.value = 1; this.pass(this.strM, this.s0); s.first.value = 0; s.t.value = this.s0.texture; s.px.value = 5 / this.s0.width; this.pass(this.strM, this.s1); s.t.value = this.s1.texture; s.px.value = 13 / this.s0.width; this.pass(this.strM, this.s0);
    const l = this.lumM.uniforms; l.t.value = this.bl[Math.min(4, this.bl.length - 1)].texture; l.tPrev.value = this.lum[0].texture; l.uK.value = this.cut ? 1 : 1 - Math.exp(-dt * 1.6); this.pass(this.lumM, this.lum[1]); this.lum.reverse();
    for (let i = this.bl.length - 1; i > 0; i--) { u.t.value = this.bl[i].texture; u.px.value.set(1 / this.bl[i].width, 1 / this.bl[i].height); this.pass(this.upM, this.bl[i - 1]); }
    const F = this.finalU; F.t.value = hdr.texture; F.tBloom.value = this.bl[0].texture; F.tStreak.value = this.s0.texture; F.tLum.value = this.lum[0].texture; this.pass(this.finalM, this.ldr); this.fxaaM.uniforms.t.value = this.ldr.texture; this.pass(this.fxaaM, null);
    this.prevPV.copy(this.pv); if (this.cut) this.cut--;
  }
}
