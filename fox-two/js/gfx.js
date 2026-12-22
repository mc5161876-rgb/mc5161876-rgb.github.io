// Rendering pipeline: physically based sky, volumetric clouds, HDR bloom and filmic grading.
import * as THREE from 'three';
import { SUN, noise, rng } from './world.js';

export const CLOUD_BASE = 1700, CLOUD_TOP = 4100;
export const U = { // uniforms shared by every material
  uTime: { value: 0 }, uSun: { value: new THREE.Vector3(...SUN) }, uSunCol: { value: new THREE.Vector3(17, 14.6, 11.6) },
  tSky: { value: null }, tWeather: { value: null }, tDetail: { value: null }, uCam: { value: new THREE.Vector3() },
  tDepth: { value: null }, tCloudD: { value: null }, tCloud: { value: null }, uRes: { value: new THREE.Vector2() }, uNF: { value: new THREE.Vector2(1, 90000) }, uClouds: { value: 1 },
};
export const pick = (...k) => Object.fromEntries(k.map(n => [n, U[n]]));

export const COMMON = /* glsl */`
precision highp float; precision highp sampler3D;
uniform float uTime; uniform vec3 uSun, uSunCol, uCam; uniform sampler2D tSky, tWeather;
#define PI 3.14159265
vec2 skyUV(vec3 d){ float e=asin(clamp(d.y,-1.,1.))/(PI*.5); return vec2(atan(d.z,d.x)/(2.*PI)+.5, .5+.5*sign(e)*sqrt(abs(e))); }
vec3 skyAt(vec3 d){ return textureLod(tSky, skyUV(d), 0.).rgb; }
// aerial perspective: Rayleigh + haze between the camera and p
vec3 aerial(vec3 c, vec3 p){
  vec3 v=p-uCam; float d=length(v); v/=max(d,1.);
  float y0=max(uCam.y,0.), y1=max(p.y,0.), dy=y1-y0; if(abs(dy)<1.) dy=1.;
  float r=8000.*(exp(-y0/8000.)-exp(-(y0+dy)/8000.))/dy, m=1100.*(exp(-y0/1100.)-exp(-(y0+dy)/1100.))/dy;
  vec3 T=exp(-d*(vec3(5.8,13.5,33.1)*1e-6*r*1.1+vec3(1.5e-5)*m));
  vec3 f=normalize(vec3(v.x,max(v.y,.0)+.035,v.z));
  return c*T+skyAt(f)*(1.-T)*.92;
}
float weather(vec2 p){ return textureLod(tWeather,(p+vec2(uTime*9.,uTime*4.))/42000.,0.).r; }
float cloudShade(vec3 p){ vec2 q=p.xz+uSun.xz*(${CLOUD_BASE + 500}.-p.y)/uSun.y; return 1.-.72*smoothstep(.50,.72,weather(q))*step(p.y,${CLOUD_BASE + 500}.); }
`;
const FSV = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;

function periodicFbm(size, base, oct, seed) { // tiling value from periodic gradient noise
  const r = rng(seed), out = new Float32Array(size * size);
  let amp = 0.5, f = base;
  for (let o = 0; o < oct && f <= size / 2; o++, f *= 2, amp *= 0.5) {
    const g = new Float32Array(f * f * 2); for (let i = 0; i < f * f; i++) { const a = r() * 6.2831853; g[i * 2] = Math.cos(a); g[i * 2 + 1] = Math.sin(a); }
    for (let y = 0; y < size; y++) { const v = y * f / size, yi = v | 0, fy = v - yi, sy = fy * fy * (3 - 2 * fy);
      for (let x = 0; x < size; x++) { const u = x * f / size, xi = u | 0, fx = u - xi, sx = fx * fx * (3 - 2 * fx);
        const D = (i, j, a, b) => { const k = (((yi + j) % f) * f + (xi + i) % f) * 2; return g[k] * a + g[k + 1] * b; };
        const a = D(0, 0, fx, fy), b = D(1, 0, fx - 1, fy), c = D(0, 1, fx, fy - 1), d = D(1, 1, fx - 1, fy - 1);
        out[y * size + x] += amp * 1.5 * (a + (b - a) * sx + (c + (d - c) * sx - a - (b - a) * sx) * sy); } }
  }
  return out;
}
export function makeDetail() { // r: height, g/b: slope, a: second noise
  const S = 512, a = periodicFbm(S, 6, 7, 11), b = periodicFbm(S, 9, 6, 77), d = new Uint8Array(S * S * 4), c = v => Math.max(0, Math.min(255, v * 255));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const k = y * S + x, dx = a[y * S + (x + 1) % S] - a[y * S + (x + S - 1) % S], dy = a[((y + 1) % S) * S + x] - a[((y + S - 1) % S) * S + x];
    d[k * 4] = c(a[k] * 0.9 + 0.5); d[k * 4 + 1] = c(dx * 5 + 0.5); d[k * 4 + 2] = c(dy * 5 + 0.5); d[k * 4 + 3] = c(b[k] * 0.9 + 0.5); }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
function makeWeather() {
  const S = 256, a = periodicFbm(S, 5, 5, 5), b = periodicFbm(S, 2, 2, 8), d = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) { d[i * 4] = Math.max(0, Math.min(255, (0.47 + a[i] * 0.95 + b[i] * 0.45) * 255)); d[i * 4 + 1] = Math.max(0, Math.min(255, (0.5 + b[i]) * 255)); d[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
function makeCloudNoise() {
  const S = 64, d = new Uint8Array(S * S * S * 2), layers = [4, 8, 16].map((f, l) => { const r = rng(300 + l), p = new Float32Array(f * f * f * 3); for (let i = 0; i < p.length; i++) p[i] = r(); return { f, p }; });
  const worley = ({ f, p }, x, y, z) => { const X = x * f / S, Y = y * f / S, Z = z * f / S, xi = X | 0, yi = Y | 0, zi = Z | 0; let m = 9;
    for (let c = -1; c < 2; c++) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const k = ((((zi + c + f) % f) * f + (yi + b + f) % f) * f + (xi + a + f) % f) * 3, dx = xi + a + p[k] - X, dy = yi + b + p[k + 1] - Y, dz = zi + c + p[k + 2] - Z, q = dx * dx + dy * dy + dz * dz; if (q < m) m = q; }
    return 1 - Math.min(1, Math.sqrt(m)); };
  for (let z = 0, k = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++, k += 2) { const a = worley(layers[0], x, y, z), b = worley(layers[1], x, y, z), c = worley(layers[2], x, y, z);
    d[k] = Math.min(255, (a * 0.6 + b * 0.27 + c * 0.13) * 290); d[k + 1] = Math.min(255, (b * 0.6 + c * 0.4) * 290); }
  const t = new THREE.Data3DTexture(d, S, S, S); t.format = THREE.RGFormat; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}

const SKY_FRAG = /* glsl */`
precision highp float; varying vec2 vUv; uniform vec3 uSun;
#define PI 3.14159265
const vec3 bR=vec3(5.8,13.5,33.1)*1e-6; const float bM=5e-6, R0=6360e3, R1=6420e3; const vec3 oz=vec3(.65,1.88,.085)*1e-6;
float hit(vec3 o,vec3 d,float r){ float b=dot(o,d),c=dot(o,o)-r*r; return -b+sqrt(max(b*b-c,0.)); }
void main(){
  float e=vUv.y*2.-1.; float el=sign(e)*e*e*PI*.5, az=(vUv.x-.5)*2.*PI; float below=max(0.,-el); el=max(el,.002);
  vec3 d=vec3(cos(el)*cos(az),sin(el),cos(el)*sin(az)), o=vec3(0,R0+1200.,0);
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
uniform sampler3D tNoise; uniform sampler2D tDepth; uniform vec2 uNF; uniform mat4 uInvPV; uniform vec3 uFwd; uniform float uFrame; uniform vec2 uCRes;
varying vec2 vUv;
const float B=${CLOUD_BASE}., T=${CLOUD_TOP}.;
float dens(vec3 p, bool fine){
  float h=(p.y-B)/(T-B); if(h<0.||h>1.) return 0.;
  float w=weather(p.xz); float cov=smoothstep(.45,.80,w); if(cov<=0.) return 0.;
  float top=mix(.28,1.,cov); float prof=smoothstep(0.,.07,h)*(1.-smoothstep(top*.45,top,h));
  vec3 q=p+vec3(uTime*9.,0.,uTime*4.);
  float s=textureLod(tNoise,q/3900.,0.).r; float d=clamp((s*prof-(1.-cov*.92)*.72)/.3,0.,1.); if(d<=0.) return 0.;
  if(fine){ float e=textureLod(tNoise,q/610.+vec3(0.,-uTime*.004,0.),0.).g; d=clamp(d-e*.62*(1.-d*.55),0.,1.); }
  return d;
}
float hg(float m,float g){ return (1.-g*g)/(4.*PI*pow(1.+g*g-2.*g*m,1.5)); }
void main(){
  vec4 w=uInvPV*vec4(vUv*2.-1.,1.,1.); vec3 rd=normalize(w.xyz/w.w-uCam);
  float z=texture2D(tDepth,vUv).r, vz=uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)), sd=vz/dot(rd,uFwd); if(z>=.99999) sd=1e6;
  float t0=0.,t1=1e6; if(abs(rd.y)>1e-4){ float a=(B-uCam.y)/rd.y,b=(T-uCam.y)/rd.y; t0=max(0.,min(a,b)); t1=max(a,b); } else if(uCam.y<B||uCam.y>T) t1=-1.;
  t1=min(t1,min(sd,45000.)); vec3 col=vec3(0); float tr=1., md=0., ws=0.;
  if(t1>t0){
    float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uFrame*.61803399);
    float mu=dot(rd,uSun), ph=mix(hg(mu,.72),hg(mu,-.18),.45)+.035; vec3 up=skyAt(vec3(0,1,0)), hz=skyAt(normalize(vec3(-uSun.x,.25,-uSun.z)));
    float t=t0, st=SMIN+t*SGROW; t+=st*j;
    for(int i=0;i<STEPS;i++){
      if(t>t1||tr<.015) break; vec3 p=uCam+rd*t; st=SMIN+t*SGROW; float d=dens(p,t<16000.);
      if(d>.004){
        float od=0., ls=55.; vec3 lp=p; for(int k=0;k<5;k++){ lp+=uSun*ls; od+=dens(lp,false)*ls; ls*=1.65; }
        float h=(p.y-B)/(T-B), ex=d*.030; float be=exp(-od*.030), ms=exp(-od*.0065)*.34;
        vec3 L=uSunCol*(be*ph*2.2+ms*.20)*(1.-exp(-d*9.)*.45)+mix(vec3(dot(hz+up,vec3(.33))),mix(hz,up,.5),.55)*(.55+.45*h);
        float a=1.-exp(-ex*st); vec3 S=L*a; 
        S=aerial(S/max(a,1e-4),p)*a; col+=tr*S; md+=t*tr*a; ws+=tr*a; tr*=1.-a;
      }
      t+=st;
    }
  }
  gl_FragColor=vec4(col,tr); oDist=vec4(ws>.001?md/ws:min(t1>0.?t1:3e4,3e4),sd,0.,1.);
}`;
const TEMPORAL_FRAG = /* glsl */`
precision highp float; layout(location=1) out highp vec4 oDist; varying vec2 vUv;
uniform sampler2D tCur,tCurD,tHist; uniform mat4 uInvPV,uPrevPV; uniform vec3 uCam; uniform vec2 uCRes; uniform float uReset;
void main(){
  vec4 c=texture2D(tCur,vUv), D=texture2D(tCurD,vUv), lo=c, hi=c; vec2 e=1./uCRes;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec4 s=texture2D(tCur,vUv+vec2(x,y)*e); lo=min(lo,s); hi=max(hi,s); }
  vec4 w=uInvPV*vec4(vUv*2.-1.,1.,1.); vec3 p=uCam+normalize(w.xyz/w.w-uCam)*D.x; vec4 q=uPrevPV*vec4(p,1.); vec2 h=q.xy/q.w*.5+.5;
  vec4 o=c; if(uReset<.5&&q.w>0.&&all(greaterThan(h,vec2(0)))&&all(lessThan(h,vec2(1)))){ vec4 g=(hi-lo)*.25; o=mix(clamp(texture2D(tHist,h),lo-g,hi+g),c,.12); }
  gl_FragColor=o; oDist=D;
}`;
const COMPOSITE_FRAG = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D tScene,tDepth,tCloud,tCloudD; uniform vec2 uNF,uCRes; uniform float uClouds;
void main(){
  vec3 c=texture2D(tScene,vUv).rgb;
  if(uClouds>.5){ float z=texture2D(tDepth,vUv).r, vz=z>=.99999?1e6:uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x));
    vec2 p=vUv*uCRes-.5, f=fract(p); vec2 b=(floor(p)+.5)/uCRes, e=1./uCRes; vec4 s=vec4(0); float W=0.;
    for(int y=0;y<2;y++)for(int x=0;x<2;x++){ vec2 o=vec2(x,y), u=b+o*e; float d=texture2D(tCloudD,u).g; vec2 g=mix(1.-f,f,o); float w=(g.x*g.y+.002)/(.02+abs(min(d,6e4)-min(vz,6e4))/min(vz,6e4)); s+=texture2D(tCloud,u)*w; W+=w; }
    s/=W; c=c*s.a+s.rgb; }
  gl_FragColor=vec4(min(c,vec3(400.)),1.);
}`;
const DOWN_FRAG = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first;
vec3 s(vec2 o){ vec3 c=texture2D(t,vUv+o*px).rgb; return c; }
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
const FINAL_FRAG = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D t,tBloom; uniform vec2 uRes; uniform float uTime,uG,uRed,uHit,uExp,uSpeed; uniform vec3 uSunS;
vec3 aces(vec3 v){ v=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v; vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.4329510)+.238081; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.); }
void main(){
  vec2 p=vUv*2.-1.; float r=dot(p,p); vec3 c;
  float ca=(.0006+uHit*.006)*r; c=vec3(texture2D(t,vUv+p*ca).r,texture2D(t,vUv).g,texture2D(t,vUv-p*ca).b);
  if(uSpeed>.01){ vec3 b=vec3(0); for(int i=1;i<6;i++) b+=texture2D(t,vUv-p*float(i)*.0045*uSpeed*r).rgb; c=(c+b)/6.; }
  c+=texture2D(tBloom,vUv).rgb*.022;
  c*=uExp; c=aces(c); c=pow(c,vec3(1./2.2));
  float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,1.10-.9*clamp(uG*1.4,0.,1.)); c=mix(c,c*c*(3.-2.*c),.22);
  c*=1.-.17*r; float R=length(p*vec2(1.,.85)); c*=1.-smoothstep(1.35-uG*1.45,1.75-uG*1.45,R)*min(1.,uG*3.); c*=1.-smoothstep(.85,1.,uG);
  c=mix(c,vec3(.55,.02,.0)*(.3+l),uRed*(.35+.4*r)); c+=vec3(.5,.06,.02)*uHit*r*.35;
  c+=(fract(sin(dot(gl_FragCoord.xy+fract(uTime)*91.,vec2(12.9898,78.233)))*43758.5453)-.5)*.018;
  gl_FragColor=vec4(c,1.);
}`;

export class Gfx {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false });
    if (!r.capabilities.isWebGL2) throw new Error('WebGL 2 is required');
    r.getContext().getExtension('EXT_color_buffer_float'); r.getContext().getExtension('OES_texture_float_linear');
    r.autoClear = false; r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.info.autoReset = false;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene(); this.fx = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(62, 1, 1, 90000);
    this.camera.rotation.order = 'YXZ';
    this.qs = new THREE.Scene(); this.qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.qs.add(this.quad);
    U.tWeather.value = makeWeather(); U.tDetail.value = makeDetail();
    this.noise3 = makeCloudNoise();
    this.scale = 1; this.frame = 0; this.prevPV = new THREE.Matrix4(); this.pv = new THREE.Matrix4(); this.ipv = new THREE.Matrix4();
    const mat = (f, u, x = {}) => new THREE.ShaderMaterial({ vertexShader: FSV, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false, ...x });
    this.skyRT = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, depthBuffer: false }); this.skyRT.texture.wrapS = THREE.RepeatWrapping;
    this.pass(mat(SKY_FRAG, pick('uSun')), this.skyRT); U.tSky.value = this.skyRT.texture;
    this.cloudU = { ...pick('uTime', 'uSun', 'uSunCol', 'uCam', 'tSky', 'tWeather', 'tDepth', 'uNF'), tNoise: { value: this.noise3 }, uInvPV: { value: this.ipv }, uFwd: { value: new THREE.Vector3() }, uFrame: { value: 0 }, uCRes: { value: new THREE.Vector2() } };
    this.cloudM = mat(COMMON + CLOUD_FRAG, this.cloudU, { defines: { STEPS: 80, SMIN: '45.', SGROW: '.034' } });
    this.tempM = mat(TEMPORAL_FRAG, { tCur: { value: null }, tCurD: { value: null }, tHist: { value: null }, uInvPV: { value: this.ipv }, uPrevPV: { value: this.prevPV }, uCam: U.uCam, uCRes: this.cloudU.uCRes, uReset: { value: 1 } });
    this.compM = mat(COMPOSITE_FRAG, { tScene: { value: null }, ...pick('tDepth', 'tCloud', 'tCloudD', 'uNF', 'uClouds'), uCRes: this.cloudU.uCRes });
    this.downM = mat(DOWN_FRAG, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.upM = mat(UP_FRAG, { t: { value: null }, px: { value: new THREE.Vector2() } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true });
    this.finalU = { t: { value: null }, tBloom: { value: null }, uRes: U.uRes, uTime: U.uTime, uG: { value: 0 }, uRed: { value: 0 }, uHit: { value: 0 }, uExp: { value: 0.80 }, uSpeed: { value: 0 }, uSunS: { value: new THREE.Vector3() } };
    this.finalM = mat(FINAL_FRAG, this.finalU); this.fxaaM = mat(FXAA_FRAG, { t: { value: null }, uRes: U.uRes });
    // visible sky dome with sun disc and high cirrus
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthWrite: false, depthFunc: THREE.LessEqualDepth, uniforms: { ...pick('uTime', 'uSun', 'uSunCol', 'uCam', 'tSky', 'tWeather', 'tDetail'), uInvPV: { value: this.ipv } },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,1.,1.); }`,
      fragmentShader: COMMON + /* glsl */`varying vec2 vUv; uniform mat4 uInvPV; uniform sampler2D tDetail;
      void main(){ vec4 w=uInvPV*vec4(vUv*2.-1.,1.,1.); vec3 d=normalize(w.xyz/w.w-uCam); vec3 c=skyAt(d); float mu=dot(d,uSun);
        if(d.y>.01){ vec2 q=(uCam.xz+d.xz/d.y*(9500.-uCam.y))/52000.; vec2 s=vec2(q.x*.8+q.y*.6,q.y*.8-q.x*.6); float n=texture2D(tDetail,s*vec2(.55,2.2)).r*texture2D(tDetail,s*vec2(1.7,5.)+.3).a; float a=smoothstep(.24,.52,n)*smoothstep(.02,.22,d.y)*.42; c=mix(c,vec3(1.05,1.0,.95)*(.9+2.6*pow(max(mu,0.),12.)),a); }
        c+=uSunCol*(smoothstep(.99990,.99996,mu)*22.+pow(max(mu,0.),900.)*.35); gl_FragColor=vec4(c,1.); }` }));
    sky.frustumCulled = false; sky.renderOrder = 10; this.scene.add(sky);
    // image-based lighting for metal and glass, captured from the same sky
    const env = new THREE.Scene(), dome = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { ...pick('uTime', 'uSun', 'uSunCol', 'uCam', 'tSky', 'tWeather') }, vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: COMMON + `varying vec3 d; void main(){ vec3 v=normalize(d); vec3 c=skyAt(v); float cl=smoothstep(.02,.1,v.y)*smoothstep(.42,.7,texture2D(tWeather,v.xz/(abs(v.y)+.25)*.35).r); c=mix(c,vec3(2.2,2.,1.85),cl*.55); c=mix(c,vec3(.17,.20,.17)+skyAt(vec3(v.x,.05,v.z))*.16,smoothstep(.02,-.12,v.y)); gl_FragColor=vec4(c,1.); }` }));
    env.add(dome); const pm = new THREE.PMREMGenerator(r); this.scene.environment = pm.fromScene(env, 0, 0.1, 100).texture; pm.dispose();
    const sun = this.sun = new THREE.DirectionalLight(new THREE.Color(1, 0.86, 0.68), 15); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = sc.bottom = -14; sc.right = sc.top = 14; sc.near = 1; sc.far = 120; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
    this.scene.add(sun, sun.target);
    this.setQuality('high');
  }
  setQuality(q) {
    this.q = q; const o = { low: { px: 1, msaa: 0, cs: 0.33, st: 40, sm: '80.', sg: '.075' }, medium: { px: 1, msaa: 2, cs: 0.42, st: 60, sm: '58.', sg: '.048' }, high: { px: 1.25, msaa: 4, cs: 0.5, st: 84, sm: '45.', sg: '.034' }, ultra: { px: 2, msaa: 4, cs: 0.5, st: 128, sm: '32.', sg: '.022' } }[q];
    this.o = o; Object.assign(this.cloudM.defines, { STEPS: o.st, SMIN: o.sm, SGROW: o.sg }); this.cloudM.needsUpdate = true; this.w = 0;
  }
  resize() {
    const cw = innerWidth, ch = innerHeight, pr = Math.min(devicePixelRatio || 1, this.o.px) * this.scale, w = Math.max(2, Math.round(cw * pr)), h = Math.max(2, Math.round(ch * pr));
    if (w === this.w && h === this.h) return; this.w = w; this.h = h; this.r.setPixelRatio(1); this.r.setSize(w, h, false);
    for (const t of [this.rt, this.comp, this.ldr, this.cl, this.h0, this.h1, ...(this.bl || [])]) t?.dispose();
    const HF = { type: THREE.HalfFloatType, depthBuffer: false };
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.o.msaa }); this.rt.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.comp = new THREE.WebGLRenderTarget(w, h, HF); this.ldr = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false });
    const cw2 = Math.round(w * this.o.cs), ch2 = Math.round(h * this.o.cs), M = { ...HF, count: 2 };
    this.cl = new THREE.WebGLRenderTarget(cw2, ch2, M); this.h0 = new THREE.WebGLRenderTarget(cw2, ch2, M); this.h1 = new THREE.WebGLRenderTarget(cw2, ch2, M);
    for (const t of [this.cl, this.h0, this.h1]) { t.textures[1].type = THREE.FloatType; t.textures[1].minFilter = t.textures[1].magFilter = THREE.NearestFilter; }
    this.bl = []; for (let i = 1, a = w >> 1, b = h >> 1; i <= 6 && b > 4; i++, a >>= 1, b >>= 1) this.bl.push(new THREE.WebGLRenderTarget(a, b, HF));
    this.cloudU.uCRes.value.set(cw2, ch2); U.uRes.value.set(w, h); this.tempM.uniforms.uReset.value = 1; this.camera.aspect = w / h;
  }
  pass(m, target) { this.quad.material = m; this.r.setRenderTarget(target); this.r.render(this.qs, this.qc); }
  render() {
    const r = this.r, c = this.camera; this.resize(); this.frame++;
    c.updateProjectionMatrix(); c.updateMatrixWorld(); U.uCam.value.copy(c.position); U.uNF.value.set(c.near, c.far);
    this.pv.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); this.ipv.copy(this.pv).invert();
    r.info.reset(); r.setRenderTarget(this.rt); r.clear(); r.render(this.scene, c);
    U.tDepth.value = this.rt.depthTexture; U.uClouds.value = this.noClouds ? 0 : 1;
    if (!this.noClouds) {
      c.getWorldDirection(this.cloudU.uFwd.value); this.cloudU.uFrame.value = this.frame % 64; this.pass(this.cloudM, this.cl);
      const t = this.tempM.uniforms; t.tCur.value = this.cl.textures[0]; t.tCurD.value = this.cl.textures[1]; t.tHist.value = this.h0.textures[0]; this.pass(this.tempM, this.h1); t.uReset.value = 0; [this.h0, this.h1] = [this.h1, this.h0];
      U.tCloud.value = this.h0.textures[0]; U.tCloudD.value = this.h0.textures[1];
    }
    this.compM.uniforms.tScene.value = this.rt.texture; this.pass(this.compM, this.comp);
    r.setRenderTarget(this.comp); r.shadowMap.autoUpdate = false; r.render(this.fx, c); r.shadowMap.autoUpdate = true;
    let src = this.comp; const d = this.downM.uniforms, u = this.upM.uniforms;
    this.bl.forEach((b, i) => { d.t.value = src.texture; d.px.value.set(1 / src.width, 1 / src.height); d.first.value = i ? 0 : 1; this.pass(this.downM, b); src = b; });
    for (let i = this.bl.length - 1; i > 0; i--) { u.t.value = this.bl[i].texture; u.px.value.set(1 / this.bl[i].width, 1 / this.bl[i].height); this.pass(this.upM, this.bl[i - 1]); }
    this.finalU.t.value = this.comp.texture; this.finalU.tBloom.value = this.bl[0].texture; this.pass(this.finalM, this.ldr); this.fxaaM.uniforms.t.value = this.ldr.texture; this.pass(this.fxaaM, null);
    this.prevPV.copy(this.pv);
  }
}
