// Terrain and ocean: nested grids follow the camera and read the heightmap on the GPU.
import * as THREE from 'three';
import { N, CELL, HALF, SIZE, height, bake } from './world.js';
import { COMMON, U, pick } from './gfx.js';

export function makeTerrain() {
  const g = new THREE.Group(), hT = new THREE.DataTexture(height, N, N, THREE.RedFormat, THREE.FloatType); hT.needsUpdate = true;
  const nd = new Uint16Array(N * N * 4), hf = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, l = height[k - (i > 0 ? 1 : 0)], r = height[k + (i < N - 1 ? 1 : 0)], u = height[k - (j > 0 ? N : 0)], d = height[k + (j < N - 1 ? N : 0)]; let x = (l - r) / (2 * CELL), z = (u - d) / (2 * CELL); const q = 1 / Math.sqrt(x * x + z * z + 1); nd[k * 4] = hf(x * q); nd[k * 4 + 1] = hf(z * q); nd[k * 4 + 2] = hf(height[k]); }
  const nT = new THREE.DataTexture(nd, N, N, THREE.RGBAFormat, THREE.HalfFloatType), bT = new THREE.DataTexture(bake, N, N);
  for (const t of [nT, bT]) { t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; }
  const shared = { ...pick('uTime', 'uSun', 'uSunCol', 'uCam', 'tSky', 'tWeather', 'tDetail'), tH: { value: hT }, tN: { value: nT }, tB: { value: bT } };
  const vs = /* glsl */`
    precision highp float; precision highp sampler2D; uniform sampler2D tH; uniform vec2 uOrg; uniform float uS; uniform vec3 uCam; varying vec3 vP;
    float hf(ivec2 c){ return texelFetch(tH,clamp(c,ivec2(0),ivec2(${N - 1})),0).r; }
    vec4 bs(float t){ float t2=t*t,t3=t2*t; return vec4(1.-3.*t+3.*t2-t3,4.-6.*t2+3.*t3,1.+3.*t+3.*t2-3.*t3,t3)/6.; }
    float H(vec2 p){ vec2 u=(p+${HALF}.)/${CELL}.-.5; ivec2 i=ivec2(floor(u)); vec2 f=u-vec2(i); vec4 a=bs(f.x),b=bs(f.y); float s=0.;
      for(int y=0;y<4;y++){ float r=0.; for(int x=0;x<4;x++) r+=hf(i+ivec2(x-1,y-1))*a[x]; s+=r*b[y]; }
      vec2 e=abs(p)-${HALF - 400}.; float o=clamp(max(e.x,e.y)/400.,0.,1.); return mix(s,-240.,o); }
    float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
    float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y)-.5; }`;
  const vert = vs + /* glsl */`
    void main(){ vec2 g=position.xz; vec2 w=g*uS+uOrg; vec2 r=abs(w-uCam.xz)/(uS*64.); float a=smoothstep(.72,.90,max(r.x,r.y));
      vec2 id=floor(w/uS+.5); vec2 od=mod(id,2.); w-=od*uS*a; float h=H(w);
      if(uS<130.){ float e=.8*uS; float sl=length(vec2(H(w+vec2(64,0))-h,H(w+vec2(0,64))-h))/64.; h+=(vn(w/37.)*9.+vn(w/15.)*4.)*smoothstep(.25,.9,sl)*(1.-smoothstep(1500.,6000.,length(w-uCam.xz))); }
      vec3 p=vec3(w.x,max(h,0.),w.y); vP=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
  const frag = COMMON + /* glsl */`
    uniform sampler2D tN,tB,tDetail; varying vec3 vP;
    vec4 smp(sampler2D t,vec2 uv){ vec2 u=uv*${N}.-.5,f=fract(u); u-=f; vec2 w0=1.-f; vec2 a=w0*w0*w0/6.,b=(4.-6.*f*f+3.*f*f*f)/6.,d=f*f*f/6.,c=1.-a-b-d; vec2 s0=a+b,s1=c+d,o0=u-.5+b/s0,o1=u+1.5+d/s1; o0/=${N}.;o1/=${N}.;
      return mix(mix(texture2D(t,o1),texture2D(t,vec2(o0.x,o1.y)),s0.x),mix(texture2D(t,vec2(o1.x,o0.y)),texture2D(t,o0),s0.x),s0.y); }
    float D(float r,float n){ float a=r*r,d=n*n*(a*a-1.)+1.; return a*a/(PI*d*d); }
    void main(){
      vec2 uv=(vP.xz+${HALF}.)/${SIZE}.; float dist=distance(vP,uCam); vec3 V=(uCam-vP)/dist;
      vec4 nh=smp(tN,uv+.5/${N}.), bk=texture2D(tB,uv); vec2 e=abs(vP.xz)-${HALF - 500}.; float off=clamp(max(e.x,e.y)/400.,0.,1.); nh=mix(nh,vec4(0,0,-240,0),off); bk=mix(bk,vec4(1,1,0,0),off);
      float h=nh.z; vec3 n=normalize(vec3(nh.x,sqrt(max(.02,1.-dot(nh.xy,nh.xy))),nh.y));
      vec4 d1=texture2D(tDetail,vP.xz/2700.),d2=texture2D(tDetail,vP.xz/430.+.37),d3=texture2D(tDetail,vP.xz/71.),d4=texture2D(tDetail,vP.xz/13.);
      float cs=cloudShade(vP), sh=bk.r*cs; vec3 col;
      vec3 amb=skyAt(vec3(0,1,0))*1.5+skyAt(normalize(vec3(uSun.x,.3,uSun.z)))*.7; 
      if(h<.6){
        float depth=max(-h,0.); float near=exp(-dist/2600.), mid=exp(-dist/14000.);
        vec2 w=(texture2D(tDetail,vP.xz/310.+uTime*vec2(.011,.006)).gb-.5)*1.0*mid+(texture2D(tDetail,vP.xz/97.-uTime*vec2(.017,.021)).gb-.5)*1.1*near+(texture2D(tDetail,vP.xz/1300.+uTime*.003).gb-.5)*.55+(texture2D(tDetail,vP.xz/23.+uTime*vec2(.05,-.03)).gb-.5)*.8*exp(-dist/500.);
        vec3 N=normalize(vec3(w.x*.42,1.,w.y*.42)); vec3 R=reflect(-V,N); R.y=abs(R.y)+.02; float nv=max(dot(N,V),.02), F=.02+.98*pow(1.-nv,5.)*.78;
        vec3 deep=vec3(.004,.022,.036), sha=vec3(.035,.17,.16); vec3 body=mix(sha,deep,1.-exp(-depth*.055)); body*=(amb*.55+uSunCol*sh*.22);
        vec3 Hh=normalize(V+uSun); float r=mix(.13,.30,1.-exp(-dist/9000.)); float sp=D(r,max(dot(N,Hh),0.))*.25; 
        col=body*(1.-F)+skyAt(normalize(R))*F+uSunCol*sh*sp*(.02+.98*pow(1.-max(dot(V,Hh),0.),5.))*.9;
        float foam=smoothstep(.0,1.,1.-depth/3.2)*smoothstep(.40,.75,d3.r*.6+d2.r*.4+.1*sin(depth*2.-uTime*.8)); foam+=smoothstep(.66,.80,d3.r*.45+texture2D(tDetail,vP.xz/29.+uTime*.012).a*.35+d1.r*.2)*.5*near;
        col=mix(col,vec3(.75)*(amb*.4+uSunCol*sh*.28),clamp(foam,0.,1.)*.5);
      } else {
        float fa=exp(-dist/5200.),fb=exp(-dist/900.); float sl0=1.-n.y; 
        float rock=smoothstep(.13,.30,sl0+(d2.r-.5)*.16+(d1.r-.5)*.14); float forest=smoothstep(.30,.62,bk.a+(d2.r-.5)*.5+(d3.r-.5)*.35)*(1.-rock);
        float amp=mix(.35,1.25,rock)+forest*.9; vec2 dn=(d1.gb-.5)*.7+(d2.gb-.5)*1.15*exp(-dist/26000.)+(d3.gb-.5)*1.15*fa+(d4.gb-.5)*.9*fb; vec3 N=normalize(n-vec3(dn.x,0.,dn.y)*amp*.72);
        float sl=1.-N.y; float st=texture2D(tDetail,vec2(vP.y/190.+d1.r*.5,(vP.x+vP.z)/9000.)).r;
        vec3 rk=mix(vec3(.12,.108,.098),vec3(.30,.262,.222),clamp(st*.9+d3.r*.35-.15,0.,1.))*mix(.75,1.2,d2.a);
        vec3 gr=mix(vec3(.050,.066,.020),vec3(.155,.138,.058),clamp(d1.a*1.3-.2+(d2.a-.5)*.7+h/2600.,0.,1.))*mix(.78,1.22,d3.r); gr=mix(gr,vec3(.045,.075,.02),bk.b*.5);
        vec3 fo=mix(vec3(.010,.021,.008),vec3(.030,.047,.017),d3.a*.8+d2.r*.3-.1)*mix(.55,1.3,d4.r*fb+.5*(1.-fb));
        vec3 a=mix(gr,fo,forest); float scree=smoothstep(900.,1700.,h+(d1.r-.5)*900.); a=mix(a,rk*vec3(1.05,1.,.92)*.9,scree*.75); a=mix(a,rk,rock);
        float sand=(1.-smoothstep(4.,16.,h+(d2.r-.5)*14.))*(1.-rock); a=mix(a,mix(vec3(.36,.30,.20),vec3(.50,.43,.31),d3.r),sand); a*=mix(.55,1.,smoothstep(.6,3.,h));
        float snow=smoothstep(1650.,2150.,h+(d1.r-.5)*750.+(d2.r-.5)*260.+n.x*uSun.x*-250.)*(1.-smoothstep(.22,.46,sl0+(d3.r-.5)*.22)); a=mix(a,vec3(.80,.83,.87),snow);
        float ao=bk.g*mix(1.,clamp(d2.r*1.5,.45,1.15),.5)*mix(1.,clamp(d3.r*1.7,.4,1.2),fa*.5); float nl=max(dot(N,uSun),0.);
        float wrap=forest*.18; nl=max((dot(N,uSun)+wrap)/(1.+wrap),0.);
        vec3 bounce=vec3(.10,.085,.06)*uSunCol*.10*(1.-N.y*.5);
        col=a/PI*(uSunCol*nl*sh+(amb*(.5+.5*N.y)+bounce)*ao);
        vec3 Hh=normalize(V+uSun); col+=uSunCol*sh*nl*D(.55,max(dot(N,Hh),0.))*.012*(snow*2.+rock*.6);
      }
      gl_FragColor=vec4(aerial(col,vP),1.);
    }`;
  const grid = hole => { const M = 128, p = [], ix = []; for (let j = 0; j <= M; j++) for (let i = 0; i <= M; i++) p.push(i - M / 2, 0, j - M / 2); for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { if (hole && i >= M / 2 - 30 && i < M / 2 + 30 && j >= M / 2 - 30 && j < M / 2 + 30) continue; const a = j * (M + 1) + i; ix.push(a, a + M + 1, a + 1, a + 1, a + M + 1, a + M + 2); } const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); b.setIndex(ix); return b; };
  const full = grid(false), ring = grid(true), L = 8, lv = [];
  for (let l = 0; l < L; l++) { const s = 9 * 2 ** l, m = new THREE.Mesh(l ? ring : full, new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: { ...shared, uOrg: { value: new THREE.Vector2() }, uS: { value: s } } })); m.frustumCulled = false; m.renderOrder = 1 + l * 0.1; g.add(m); lv.push({ m, s }); }
  // Conifers around the camera, placed entirely in the vertex shader
  const T = 200, sp = 19, tg = new THREE.InstancedBufferGeometry(), tp = [], ti = []; for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3, c = Math.cos(a), s = Math.sin(a), b = tp.length / 3; tp.push(-c, 0, -s, c, 0, s, 0, 1, 0); ti.push(b, b + 1, b + 2); }
  tg.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); tg.setIndex(ti); const id = new Float32Array(T * T); for (let i = 0; i < id.length; i++) id[i] = i; tg.setAttribute('iid', new THREE.InstancedBufferAttribute(id, 1)); tg.instanceCount = T * T;
  const trees = new THREE.Mesh(tg, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: shared, vertexShader: vs.replace('uniform vec2 uOrg; uniform float uS;', 'uniform sampler2D tB,tN; attribute float iid; varying float vA,vR;') + /* glsl */`
    void main(){ vec2 c=vec2(mod(iid,${T}.),floor(iid/${T}.))-${T / 2}.; vec2 b=floor(uCam.xz/${sp}.)+c; vec2 w=(b+vec2(hash(b),hash(b+71.)))*${sp}.; vec2 uv=(w+${HALF}.)/${SIZE}.; float f=texture2D(tB,uv).a; float r=hash(b+13.); vR=r; vA=position.y;
      float d=length(w-uCam.xz)/${T * sp / 2}.; float k=step(r*.8+.1,f)*(1.-smoothstep(.7,1.,d)); if(k<=0.||uCam.y>4500.){ gl_Position=vec4(2.,2.,2.,1.); return; }
      float h=H(w), s=mix(9.,19.,hash(b+5.))*k; vec3 p=vec3(w.x,h-1.,w.y)+position*vec3(s*.24,s,s*.24); vP=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: COMMON + `uniform sampler2D tB,tDetail; varying vec3 vP; varying float vA,vR; void main(){ if(texture2D(tDetail,vP.xy*.21+vP.zz*.13).r+.24-vA*.18<.42) discard; float sh=texture2D(tB,(vP.xz+${HALF}.)/${SIZE}.).r*cloudShade(vP); vec3 a=mix(vec3(.012,.026,.010),vec3(.036,.056,.018),vR)*(.35+1.1*vA); vec3 c=a/PI*(uSunCol*sh*.62+skyAt(vec3(0,1,0))*1.8); gl_FragColor=vec4(aerial(c,vP),1.); }` }));
  trees.frustumCulled = false; g.add(trees); g.trees = trees;
  g.update = cam => { for (const { m, s } of lv) m.material.uniforms.uOrg.value.set(Math.round(cam.x / (2 * s)) * 2 * s, Math.round(cam.z / (2 * s)) * 2 * s); };
  return g;
}
