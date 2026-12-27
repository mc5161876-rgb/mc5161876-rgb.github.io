// Terrain and fjords: nested grids follow the camera and read the real heightmap on the GPU, coloured by satellite imagery.
import * as THREE from 'three';
import { HALF, SIZE, useWorld, elevationBox } from './world.js';
import { COMMON, U, pick, loadTexture } from './gfx.js';


export function loadLand(fine = false, renderer) {
  const file = fine ? 'land.webp' : 'approach.webp';
  return loadTexture(new URL('../assets/' + file, import.meta.url), {
    colorSpace: THREE.SRGBColorSpace, wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.MirroredRepeatWrapping
  }, renderer);
}
// A cubic B-spline is four bilinear samples. Both the survey and the 16 m grid use this path.
const GET = /* glsl */`
  precision highp float; precision highp int; uniform highp sampler2D tH;
  float hf(ivec2 c){ int m=textureSize(tH,0).x*2-1; c&=m; return texelFetch(tH,min(c,m-c),0).r; }
  vec4 smp(highp sampler2D t,vec2 uv){ float n=float(textureSize(t,0).x); vec2 u=uv*n-.5,f=fract(u); u-=f; vec2 w0=1.-f; vec2 a=w0*w0*w0/6.,b=(4.-6.*f*f+3.*f*f*f)/6.,d=f*f*f/6.,c=1.-a-b-d; vec2 s0=a+b,s1=c+d,o0=u-.5+b/s0,o1=u+1.5+d/s1; o0/=n;o1/=n;
      return mix(mix(texture2D(t,o1),texture2D(t,vec2(o0.x,o1.y)),s0.x),mix(texture2D(t,vec2(o1.x,o0.y)),texture2D(t,o0),s0.x),s0.y); }

  float H(vec2 p){ return smp(tH,(p+${HALF}.)/${SIZE}.).r; }
  float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
  float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y)-.5; }`;
const ROCK = /* glsl */`precision highp float; precision highp int; varying vec2 vUv;
  vec2 h2(vec2 p,float f){ uvec2 q=uvec2(ivec2(mod(p,f)))*uvec2(1597334673U,3812015801U); uvec2 n=(q.x^q.y)*uvec2(1597334673U,3812015801U); n^=n>>15; n*=2246822519U; return vec2(n)*(1./4294967295.); }
  float per(vec2 p,float f){ p*=f; vec2 i=floor(p),u=p-i,w=u*u*u*(u*(u*6.-15.)+10.); float s=0.; for(int k=0;k<4;k++){ vec2 o=vec2(k&1,k>>1); float t=h2(i+o,f).x*6.2832; vec2 a=mix(1.-w,w,o); s+=dot(vec2(cos(t),sin(t)),u-o)*a.x*a.y; } return s*1.4; }
  float cr(vec2 p,float f){ vec2 q=p*f; vec2 i=floor(q),u=q-i; float m=-9.; for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec2 o=vec2(x,y),r=h2(i+o,f),t=h2(i+o+.5*f+17.,f)*2.-1.; vec2 d=u-o-r; m=max(m,r.x*.7+dot(d,t)*.75-dot(d,d)*.42); } return m; } // broken rock: overlapping tilted slabs
  float ht(vec2 p){ vec2 q=p+vec2(per(p,5.),per(p+.37,5.))*.045+vec2(per(p,21.),per(p+.71,21.))*.008; float r=0.,a=.5,w=1.; for(float f=3.;f<100.;f*=2.){ float n=1.-abs(per(q+f*.013,f)); n*=n; r+=n*a*w; w=clamp(n*1.4,0.,1.); a*=.5; } return r*.42+cr(q,6.)*.30+cr(q+.31,14.)*.17+cr(q+.77,33.)*.085+cr(q+.13,79.)*.045; }`;


function red(data) {
  const n = Math.sqrt(data.length);
  const t = new THREE.DataTexture(data, n, n, THREE.RedFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.needsUpdate = true;
  return t;
}

export async function prepareTerrain(gfx, map, stagger = false) {
  const shadow = new Uint16Array(map.lit.length);
  if (typeof Float16Array !== 'undefined') new Float16Array(shadow.buffer).set(map.lit);
  else for (let i = 0; i < shadow.length; i++) shadow[i] = THREE.DataUtils.toHalfFloat(map.lit[i]);
  const hT = red(map.gpu), light = red(shadow);
  const n = Math.min(Math.sqrt(map.height.length), gfx.software ? 1024 : gfx.compact ? 2048 : Infinity);
  const bk = new THREE.WebGLRenderTarget(n, n, { depthBuffer: false, generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.MirroredRepeatWrapping, anisotropy: 8 });
  const bake = GET + /* glsl */`varying vec2 vUv; uniform sampler2D tS; uniform float cell;
    vec3 gul(vec2 p,vec2 dir){ vec2 i=floor(p),f=p-i; float W=0.; vec3 s=vec3(0); for(int y=-1;y<=2;y++)for(int x=-1;x<=2;x++){ vec2 o=vec2(x,y),c=i+o; vec2 r=vec2(hash(c),hash(c+57.3))-.5; vec2 d=f-o-r*.8; float w=max(0.,1.-dot(d,d)*.36); w*=w*w; float a=dot(d,dir)*6.2832; s+=vec3(cos(a),-sin(a)*dir*6.2832)*w; W+=w; } return s/max(W,.001); } // erosion channels running straight downhill
    void main(){ ivec2 c=ivec2(gl_FragCoord.xy); float h=hf(c); float sh=smoothstep(-12.,14.,max(h,0.)-texture2D(tS,vUv).r+3.); if(h<0.){ gl_FragColor=vec4(.5,.5,sh,1.); return; } vec2 d=vec2(hf(c-ivec2(1,0))-hf(c+ivec2(1,0)),hf(c-ivec2(0,1))-hf(c+ivec2(0,1)))/(2.*cell); float gv=0.; { vec2 x=vec2(c)*cell; vec2 g=d; float amp=1.,fr=1./290.,sl0=length(d); float k=smoothstep(.22,.75,sl0)*step(0.,h); if(k>0.) for(int o=0;o<5;o++){ vec2 sd=normalize(vec2(-g.y,g.x)+1e-4); vec3 e=gul(x*fr+float(o)*7.7,sd); float A=34.*amp*k; g-=e.yz*fr*A*(.55+.45*hash(floor(x/900.))); gv+=e.x*amp*k; amp*=.50; fr*=1.93; } d=g; } vec2 n=d/sqrt(1.+dot(d,d));
    float oc=0.; for(int k=0;k<8;k++){ float an=(float(k)+hash(vec2(c&3)))*.7854; vec2 q=vec2(cos(an),sin(an)); float m=0.; for(int j=0;j<7;j++){ float t=1.5*pow(1.85,float(j)); m=max(m,(hf(c+ivec2(q*t))-h)/(t*cell)); } oc+=m/sqrt(1.+m*m); } float dz=(hash(vec2(c))-.5)/255.; gl_FragColor=vec4(n*.5+.5+dz,sh,clamp((1.-oc/8.)*(1.+.16*min(gv,.6)),0.,1.)); }`;

  // Cap the time spent preparing a strip of detailed normals during a dogfight.
  const simple = GET + `varying vec2 vUv; uniform sampler2D tS; uniform float cell;
    void main(){
      vec2 d=vec2(cell/${SIZE}.,0.);
      vec2 slope=vec2(texture2D(tH,vUv-d).r-texture2D(tH,vUv+d).r,texture2D(tH,vUv-d.yx).r-texture2D(tH,vUv+d.yx).r);
      float sh=smoothstep(-12.,14.,max(0.,texture2D(tH,vUv).r)-texture2D(tS,vUv).r+3.);
      gl_FragColor=vec4(normalize(vec3(slope,2.*cell)).xy*.5+.5,sh,1.);
    }`;
  const mat = gfx.mat(gfx.compact ? simple : bake, { tH: { value: hT }, tS: { value: light }, cell: { value: SIZE / n } });
  const strips = n > 1024 ? stagger ? 64 : 16 : 1;
  bk.scissorTest = strips > 1;
  for (let i = 0; i < strips; i++) {
    if (stagger && i && (i % 4 === 0 || stagger())) await new Promise(requestAnimationFrame);
    bk.texture.mipmapsAutoUpdate = i === strips - 1;
    bk.scissor.set(0, i * n / strips, n, n / strips);
    gfx.pass(mat, bk);
    gfx.r.setRenderTarget(null);
  }
  mat.dispose();
  // Both immutable textures have uploaded. Keep only the CPU collision and lighting grids.
  map.gpu = hT.image.data = light.image.data = null;
  return { map, hT, light, bk };
}

export function makeTerrain(gfx, relief, albedo) {
  const g = new THREE.Group(), F = { type: THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false };
  const run = (frag, u, to) => { const m = gfx.mat(frag, u); gfx.pass(m, to); m.dispose(); };
  const detail = gfx.software ? 256 : 1024;
  const rh = new THREE.WebGLRenderTarget(detail, detail, { ...F, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), rk = new THREE.WebGLRenderTarget(detail, detail, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 });
  run(ROCK + `void main(){ gl_FragColor=vec4(ht(vUv),0.,0.,1.); }`, {}, rh);
  run(`precision highp float; varying vec2 vUv; uniform sampler2D t; float h(vec2 o){ return texture2D(t,vUv+o/${detail}.).r; } void main(){ float c=h(vec2(0)); vec2 d=vec2(h(vec2(-1,0))-h(vec2(1,0)),h(vec2(0,-1))-h(vec2(0,1))); float m=0.; for(int i=0;i<16;i++){ float a=float(i)*.3927; m+=h(vec2(cos(a),sin(a))*(i%2==0?6.:13.)); } gl_FragColor=vec4(clamp(c*.9,0.,1.),clamp(d*7.+.5,0.,1.),clamp(.62+(c-m/16.)*2.6,0.,1.)); }`, { t: { value: rh.texture } }, rk); rh.dispose();
  const shared = { ...pick('uTime', 'uSun', 'uSunCol', 'uCam', 'tSky', 'tWeather', 'tDetail'), tH: { value: null }, tB: { value: null }, tA: { value: albedo }, tR: { value: rk.texture }, uJ: { value: new THREE.Matrix4() }, uJs: { value: new THREE.Vector4() } };

  let current;
  g.install = data => {
    useWorld(data.map);
    shared.tH.value = data.hT; shared.tB.value = data.bk.texture; U.tLit.value = data.light;
    if (current) { current.hT.dispose(); current.bk.dispose(); current.light.dispose(); }
    current = data;
    gfx.reset();
  };
  g.color = tex => {
    const old = shared.tA.value;
    shared.tA.value = tex;
    old.dispose(); old.image.close();
  };
  g.install(relief);
  const vert = GET + /* glsl */`uniform vec2 uOrg; uniform float uS; uniform vec3 uCam; varying vec3 vP;
    void main(){ vec2 g=position.xz; vec2 w=g*uS+uOrg; vec2 r=abs(w-uCam.xz)/(uS*GM); float a=smoothstep(.72,.90,max(r.x,r.y));
      vec2 id=floor(w/uS+.5); vec2 od=mod(id,2.); w-=od*uS*a; float h=H(w);
      float dc=length(w-uCam.xz); if(uS<100.&&h>1.&&dc<7000.){ float sl=length(vec2(H(w+vec2(24,0))-h,H(w+vec2(0,24))-h))/24.; h+=(vn(w/41.)*11.+vn(w/17.)*5.)*smoothstep(.45,1.1,sl)*(1.-smoothstep(2500.,7000.,dc)); }
      vec3 p=vec3(w.x,max(h,0.),w.y); vP=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
  const frag = GET + COMMON.replace(/precision .*\n/, 'precision highp sampler3D;\n') + /* glsl */`
    uniform sampler2D tB,tA,tR,tDetail; uniform mat4 uJ; uniform vec4 uJs; varying vec3 vP;
    float jetShade(){ if(uJs.w<.5) return 1.; vec3 p=(uJ*vec4(vP,1.)).xyz; if(dot(p,p)>4e5) return 1.; vec3 s=mat3(uJ)*uSun; float t=-p.y/(abs(s.y)<.05?.05:s.y); if(t<0.) return 1.; vec2 q=p.xz+s.xz*t; float k=.35+t*.006, L=uJs.x,W=uJs.y; float f=(1.-smoothstep(-k,k,abs(q.x)-1.1))*(1.-smoothstep(-k,k,abs(q.y)-L)); float z=(q.y+L*.25)/(L*.75); float g=(1.-smoothstep(-k,k,abs(q.x)-W*clamp(z*1.35,0.,1.)))*smoothstep(-k,k,q.y+L*.25)*(1.-smoothstep(-k,k,q.y-L*.52)); return 1.-max(f,g)*exp(-t*.004); }
    float D(float r,float n){ float a=r*r,d=n*n*(a*a-1.)+1.; return a*a/(PI*d*d); }
    void main(){
      vec2 uv=(vP.xz+${HALF}.)/${SIZE}.; float dist=distance(vP,uCam); vec3 V=(uCam-vP)/dist; vec2 X=vP.xz;
      vec2 mg=1.-step(1.,mod(uv,2.)); mg=mg*2.-1.; vec4 bk=dist<9000.?smp(tB,uv):texture2D(tB,uv); vec2 nx=(bk.xy*2.-1.)*mg; vec3 n=normalize(vec3(nx.x,sqrt(max(.02,1.-dot(nx,nx))),nx.y));
      float h=vP.y>15.?vP.y:H(X); float cs=cloudShade(vP), sh=bk.z*cs*jetShade(); vec3 col; vec3 zen=skyAt(vec3(0,1,0)), amb=zen*1.25+skyAt(normalize(vec3(uSun.x,.3,uSun.z)))*.62+uSunCol*.050;
      if(h<.25){
        float depth=max(-h,0.), near=exp(-dist/1800.), mid=exp(-dist/12000.);
        vec2 w=(texture2D(tDetail,X/310.+uTime*vec2(.011,.006)).gb-.5)*.9*mid+(texture2D(tDetail,X/97.-uTime*vec2(.017,.021)).gb-.5)*1.0*near+(texture2D(tDetail,X/1900.+uTime*.002).gb-.5)*.45+(texture2D(tDetail,X/23.+uTime*vec2(.05,-.03)).gb-.5)*.8*exp(-dist/450.);
        float calm=smoothstep(.40,.62,texture2D(tDetail,X/5200.+uTime*.0006).a); w*=mix(.45,1.15,calm);
        vec3 N=normalize(vec3(w.x*.40,1.,w.y*.40)), R=reflect(-V,N); R.y=abs(R.y)+.012; R=normalize(R); float nv=max(dot(N,V),.02), F=.02+.98*pow(1.-nv,5.)*.82;
        vec3 rf=skyAt(R); { float t=90.,mo=-1.; vec3 hq=vP; for(int i=0;i<12;i++){ vec3 q=vP+R*t; float o=(textureLod(tH,(q.xz+${HALF}.)/${SIZE}.,0.).r-q.y)/t; if(o>mo){ mo=o; hq=q; } t*=1.55; } float oc=smoothstep(-.035-.03*nv,.05,mo)*(1.-smoothstep(9000.,15000.,distance(hq,vP))); if(oc>.01){ vec2 hu=(hq.xz+${HALF}.)/${SIZE}.; vec3 al=textureLod(tA,hu,2.5).rgb*.8; vec4 b2=textureLod(tB,hu,2.5); rf=mix(rf,airR(al*(uSunCol*b2.z*.13*cloudShade(hq)+amb*.30*b2.w),hq),oc); } } // mountains mirrored in the fjord
        rf*=mix(1.,.72+.28*cs,.6); vec3 deep=vec3(.006,.021,.028), sha=vec3(.045,.13,.12); vec3 body=mix(sha,deep,1.-exp(-depth*.10))*(amb*.42+uSunCol*sh*.16);
        vec3 Hh=normalize(V+uSun); float ro=mix(.10,.26,1.-exp(-dist/9000.))*mix(.7,1.15,calm); float sp=D(ro,max(dot(N,Hh),0.))*.25;
        col=body*(1.-F)+rf*F+uSunCol*sh*sp*(.02+.98*pow(1.-max(dot(V,Hh),0.),5.))*.8;
        float foam=(1.-smoothstep(.0,2.6,depth))*smoothstep(.42,.70,texture2D(tDetail,X/61.).r*.6+texture2D(tDetail,X/13.+uTime*.01).a*.45+.08*sin(depth*3.-uTime*.9)); foam+=smoothstep(.66,.80,texture2D(tDetail,X/71.).r*.45+texture2D(tDetail,X/29.+uTime*.012).a*.35+calm*.2)*.35*near;
        col=mix(col,vec3(.72)*(amb*.32+uSunCol*sh*.22),clamp(foam,0.,1.)*.55*exp(-dist/2600.));
      } else {
        vec4 d1=texture2D(tDetail,X/2300.),d2=texture2D(tDetail,X/370.+.37),d3=texture2D(tDetail,X/63.),d4=texture2D(tDetail,X/11.);
        float f1=exp(-dist/14000.), fa=exp(-dist/4200.), fb=exp(-dist/750.), sl=1.-n.y;
        vec3 wn=pow(abs(n),vec3(4.)); wn/=wn.x+wn.y+wn.z; vec2 qa=wn.y>.62?X:(wn.x>wn.z?vP.zy:vP.xy)*vec2(1.,.62); float vy=wn.y>.5?1.:0.;   // project rock from the side it faces
        vec4 r1=texture2D(tR,qa/520.),r2=texture2D(tR,qa/97.+.3),r3=texture2D(tR,qa/19.+.6);
        vec3 a=texture2D(tA,uv).rgb; float la=dot(a,vec3(.3,.59,.11)); float veg=smoothstep(.0,.030,a.g-max(a.r,a.b)*.96)*(1.-smoothstep(.16,.30,la))*(1.-smoothstep(420.,900.,h));
        float edge=(d3.r-.5)*.22+(r2.r-.5)*.55+(r3.r-.5)*.70*fa+(d4.r-.5)*.45*fb+(d2.r-.5)*.24; float snow=smoothstep(.43,.57,la+edge*(1.-smoothstep(.62,.85,la))*1.1); snow*=1.-smoothstep(.30,.50,sl+(r1.r-.5)*.35+(d2.a-.5)*.25)*.92;
        float rock=max(smoothstep(.10,.30,sl+(d2.r-.5)*.22+(r2.r-.5)*.12),(1.-veg)*smoothstep(260.,620.,h+(d2.a-.5)*500.)*.85)*(1.-snow); veg*=1.-smoothstep(.22,.42,sl);
        vec3 gc=a; float over=smoothstep(.36,.55,la); gc=mix(gc,vec3(.155,.145,.135)*mix(.7,1.3,d2.a),over*(1.-snow));             // bare ground seen between the satellite's snow patches
        float st=texture2D(tDetail,vec2(vP.y/150.+d1.r*.4,(X.x+X.y)/7000.)).r; vec3 rc=mix(vec3(.034,.035,.039),vec3(.150,.140,.128),clamp(st*.55+r1.r*.8-.30+(r2.r-.5)*.9+(r3.r-.5)*1.1*fa+(d4.r-.5)*.6*fb,0.,1.)); gc=mix(gc,mix(rc,gc*.62,.40),rock);
        gc*=mix(1.,mix(.58,1.42,d2.a*.5+d3.r*.5),.65)*mix(1.,.55+.9*r2.a,rock*.8*f1)*mix(1.,.5+r3.a,rock*fa); gc*=mix(1.,mix(.35,1.5,d3.a*.55+d4.r*.45*fb+.225*(1.-fb)),veg*.85);
        vec2 wx=vec2(X.x*.81+X.y*.59,X.y*.81-X.x*.59); vec4 ws=texture2D(tDetail,wx/vec2(58.,210.)),wf=texture2D(tDetail,wx/vec2(13.,41.)); vec3 al=mix(gc,vec3(.50,.535,.585)*mix(.84,1.08,d2.r)*mix(.86,1.08,ws.a),snow); // snow carved by the wind
        vec2 dr=((r1.gb-.5)*.8+(r2.gb-.5)*1.5*f1+(r3.gb-.5)*1.7*fa)*rock, dg=((d2.gb-.5)*.75*f1+(d3.gb-.5)*1.05*fa+(d4.gb-.5)*.9*fb)*(1.-rock)*mix(.55,.16,snow)+snow*((ws.gb-.5)*.55*f1+(wf.gb-.5)*.42*fa)+(d3.gb-.5)*veg*1.6*fa+(d2.gb-.5)*veg*.8; dg+=(d1.gb-.5)*.35;
        vec3 T=wn.y>.62?vec3(dr.x,0.,dr.y):(wn.x>wn.z?vec3(0.,dr.y,dr.x):vec3(dr.x,dr.y,0.)); vec3 N=normalize(n+T*1.15-vec3(dg.x,0.,dg.y)*1.2);
        float ao=bk.w*bk.w*mix(1.,.45+.62*r1.a,rock*.8)*mix(1.,.4+.75*r2.a,rock*.7*f1)*mix(1.,clamp(d2.r*1.3+.25,.5,1.1),veg*.7+.15);
        float wrap=veg*.22+snow*.10, nl=max((dot(N,uSun)+wrap)/(1.+wrap),0.); nl*=smoothstep(-.05,.12,dot(n,uSun)+.04);
        vec3 bounce=mix(vec3(.10,.09,.075),vec3(.46,.48,.52),smoothstep(.2,.6,la))*uSunCol*.055*(1.-N.y*.35)*mix(.45,1.,cs);
        col=al/PI*(uSunCol*nl*sh+(amb*(.5+.5*N.y)*mix(.75,1.,cs)+bounce)*ao); vec3 Hh=normalize(V+uSun); float nh=max(dot(N,Hh),0.),fr=pow(1.-max(dot(V,Hh),0.),5.);
        col+=uSunCol*sh*nl*D(mix(.52,.42,snow),nh)*(.04+.96*fr)*.25*(snow*1.0+rock*.7); col+=uSunCol*sh*nl*smoothstep(.988,1.,nh)*step(.80,d4.a)*snow*fb*1.2;                                         // sun on wet rock, glitter on snow
      }
      gl_FragColor=vec4(airR(col,vP),1.);
    }`;
  const lv = []; let GM = 0; const tmp = new THREE.Box3(), fr = new THREE.Frustum(), pv = new THREE.Matrix4(), mats = [];
  g.detail = tier => { // rebuild the grids at the chosen density
    const M = gfx.software && tier === 0 ? 48 : [96, 128, 192][tier]; if (GM === M) return; GM = M; const old = new Set();
    for (const l of lv) for (const q of l.q) { g.remove(q.m); old.add(q.m.geometry); }
    for (const b of old) b.dispose();
    lv.length = 0; for (const m of mats) m.dispose(); mats.length = 0;
    const p = new Float32Array((M + 1) ** 2 * 3); for (let j = 0, k = 0; j <= M; j++) for (let i = 0; i <= M; i++) { p[k++] = i - M / 2; p[k++] = 0; p[k++] = j - M / 2; } const pa = new THREE.BufferAttribute(p, 3), hh = M / 4 - 2, s0 = 1152 / M, C = 4, cw = M / C;
    const patch = (cx, cy, hole) => { const ix = []; for (let j = cy * cw; j < (cy + 1) * cw; j++) for (let i = cx * cw; i < (cx + 1) * cw; i++) { if (hole && i >= M / 2 - hh && i < M / 2 + hh && j >= M / 2 - hh && j < M / 2 + hh) continue; const a = j * (M + 1) + i; ix.push(a, a + M + 1, a + 1, a + 1, a + M + 1, a + M + 2); } if (!ix.length) return null; const b = new THREE.BufferGeometry(); b.setAttribute('position', pa); b.setIndex(ix); return b; };
    const full = [], ring = []; for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) { full.push([x, y, patch(x, y, false)]); ring.push([x, y, patch(x, y, true)]); }
    for (let l = 0; l < 8; l++) { const s = s0 * 2 ** l, m = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, defines: { GM: (M / 2).toFixed(1) }, uniforms: { ...shared, uOrg: { value: new THREE.Vector2() }, uS: { value: s } } }), q = []; mats.push(m); for (const [x, y, b] of l ? ring : full) if (b) { const o = new THREE.Mesh(b, m); o.frustumCulled = false; o.renderOrder = 1 + l * .1; g.add(o); q.push({ m: o, box: new THREE.Box3(), x: x * cw - M / 2, y: y * cw - M / 2 }); } lv.push({ m, s, q, w: cw }); }
  };
  g.detail(gfx.o.grid); const sj = new THREE.Vector3(); g.shadow = j => { const s = shared.uJs.value; s.w = 0; if (!j) return; const b = j.userData.info.box; s.set((b[1][2] - b[0][2]) / 2, b[1][0], 0, 1); shared.uJ.value.compose(j.position, j.quaternion, sj.set(1, 1, 1)).invert(); };
  // trees around the camera, placed entirely in the vertex shader wherever the satellite sees woodland
  const TN = 240, sp = 15, tg = new THREE.InstancedBufferGeometry(), tp = [], ti = []; for (let k = 0; k < 3; k++) { const an = k * Math.PI / 3, c = Math.cos(an), s = Math.sin(an), b = tp.length / 3; tp.push(-c, 0, -s, c, 0, s, -c * .55, .55, -s * .55, c * .55, .55, s * .55, 0, 1, 0); ti.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4); }
  tg.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); tg.setIndex(ti);
  const treeMaterial = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: shared, vertexShader: GET + /* glsl */`uniform sampler2D tB,tA; uniform vec3 uCam; varying vec3 vP; attribute float iid; varying float vA,vR;
    void main(){ vec2 c=vec2(mod(iid,${TN}.),floor(iid/${TN}.))-${TN / 2}.; vec2 b=floor(uCam.xz/${sp}.)+c; vec2 w=(b+vec2(hash(b),hash(b+71.)))*${sp}.; vec2 uv=(w+${HALF}.)/${SIZE}.; vec3 a=textureLod(tA,uv,0.).rgb; float f=smoothstep(.002,.020,a.g-max(a.r,a.b)*.97)*(1.-smoothstep(.10,.2,a.g)); float r=hash(b+13.); vR=r; vA=position.y;
      float d=length(w-uCam.xz)/${TN * sp / 2}.; float k=step(r*.75+.15,f)*(1.-smoothstep(.72,1.,d)); if(k<=0.||uCam.y>3000.){ gl_Position=vec4(2.,2.,2.,1.); return; }
      float h=H(w); if(h<2.||h>620.){ gl_Position=vec4(2.,2.,2.,1.); return; } float s=mix(6.,15.,hash(b+5.))*k; vec3 p=vec3(w.x,h-.6,w.y)+position*vec3(s*.22,s,s*.22); vP=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: COMMON + `uniform sampler2D tB,tDetail; varying vec3 vP; varying float vA,vR; void main(){ if(texture2D(tDetail,vP.xy*.21+vP.zz*.13).r+.24-vA*.18<.42) discard; float sh=texture2D(tB,(vP.xz+${HALF}.)/${SIZE}.).z*cloudShade(vP); vec3 a=mix(vec3(.018,.030,.012),vec3(.050,.066,.022),vR)*(.30+1.15*vA); vec3 c=a/PI*(uSunCol*sh*.62+skyAt(vec3(0,1,0))*1.8); gl_FragColor=vec4(airR(c,vP),1.); }` });
  const forest = [], patch = TN / 4, w = sp * patch;
  for (let z = 0; z < TN; z += patch) for (let x = 0; x < TN; x += patch) {
    const b = new THREE.InstancedBufferGeometry(), id = new Float32Array(patch * patch);
    for (let i = 0; i < id.length; i++) id[i] = (z + Math.floor(i / patch)) * TN + x + i % patch;
    b.setAttribute('position', tg.attributes.position); b.setIndex(tg.index);
    b.setAttribute('iid', new THREE.InstancedBufferAttribute(id, 1)); b.instanceCount = id.length;
    const mesh = new THREE.Mesh(b, treeMaterial);
    mesh.frustumCulled = false; g.add(mesh);
    forest.push({ mesh, x: (x - TN / 2) * sp, z: (z - TN / 2) * sp });
  }
  g.update = cam => {
    const p = cam.position;
    cam.updateMatrixWorld(); fr.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (const tile of forest) {
      const x = p.x + tile.x, z = p.z + tile.z;
      tmp.min.set(x - sp - 5, 0, z - sp - 5); tmp.max.set(x + w + 5, 640, z + w + 5);
      tile.mesh.visible = p.y < 3000 && !gfx.fast && fr.intersectsBox(tmp);
    }
    for (const l of lv) {
      const { m, s, q, w } = l, o = m.uniforms.uOrg.value;
      const x = Math.round(p.x / (2 * s)) * 2 * s, z = Math.round(p.z / (2 * s)) * 2 * s;
      if (x !== o.x || z !== o.y || l.grid !== current.map.box) {
        o.set(x, z); l.grid = current.map.box;
        for (const k of q) {
          k.box.min.set(x + (k.x - 2) * s, -20, z + (k.y - 2) * s);
          k.box.max.set(x + (k.x + w + 2) * s, 2600, z + (k.y + w + 2) * s);
          if (w * s <= 4608) elevationBox(k.box, current.map);
        }
      }
      for (const k of q) k.m.visible = fr.intersectsBox(k.box);
    }
  };
  return g;
}
