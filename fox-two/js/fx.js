// Smoke, fire, sparks, flares, tracers, trails and vapour. Particles are stateless: spawned once, animated on the GPU.
import * as THREE from 'three';
import { COMMON, U, pick, loadTexture } from './gfx.js';
const SHARED = { ...pick('uTime', 'uSun', 'uSunCol', 'uCam', 'tSky', 'tWeather', 'tDetail', 'tDepth', 'uNF', 'uRes', 'tCloud', 'tCloudD', 'uClouds'), tPuff: { value: null } };
export async function loadFx() { // smoke puffs lit from six sides ahead of time, blended here by where the sun really is
  const puffs = await loadTexture(new URL('../assets/puffs.webp', import.meta.url), {
    anisotropy: 2, minFilter: THREE.LinearFilter, generateMipmaps: false
  });
  SHARED.tPuff.value = puffs;
}
const OCC = /* glsl */`uniform sampler2D tDetail,tDepth,tCloud,tCloudD; uniform vec2 uNF,uRes; uniform float uClouds;
float vis(float soft,vec3 p){ vec2 u=gl_FragCoord.xy/uRes; float z=texture2D(tDepth,u).r, a=uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)), b=uNF.x*uNF.y/(uNF.y-gl_FragCoord.z*(uNF.y-uNF.x)); float v=clamp((a-b)/soft,0.,1.);
  if(uClouds>.5){ float d=distance(p,uCam); v*=mix(1.,texture2D(tCloud,u).a,smoothstep(.75,1.15,d/max(texture2D(tCloudD,u).x,1.))); } return v; }
`;
const BLEND = { uniforms: SHARED, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation };
const v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Vector3(), o = new THREE.Vector3(), Z = new THREE.Vector3(), rnd = Math.random;
export const SMOKE = 0, FIRE = 1, GLOW = 2, SPARK = 3, VAPOR = 4, TRAIL = 5, WISP = 6;

const PARTICLE_DRAG = 1.6, SPARK_FALL = 3.43;
const PV = /* glsl */`
  attribute vec4 p0,v0,sz,cl; uniform float uTime; uniform vec3 uCam; varying vec2 vQ; varying float vT,vS,vSz,vD; varying vec3 vP; varying vec4 vC; varying vec3 vR,vU; flat varying int vK;
  void main(){ float age=uTime-p0.w, t=age/v0.w; vT=t; vK=int(sz.z+.5); if(t<0.||t>1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
    float dr=${PARTICLE_DRAG}; vec3 p=p0.xyz+v0.xyz*(1.-exp(-dr*age))/dr; if(vK==${SPARK}) p.y-=${SPARK_FALL}*age*age; if(vK==${SMOKE}||vK==${TRAIL}) p+=vec3(9.,1.2,4.)*age*.25;
    float g=1.-t, s=mix(sz.x,sz.y,vK==${GLOW}?t:vK==${TRAIL}?pow(t,.42):1.-g*g*g); vSz=s; vS=sz.w; vC=cl; vQ=position.xy; vec3 f=p-uCam; vD=length(f); f/=vD; vec3 r=normalize(cross(f,vec3(0.,1.,0.01))), u=cross(r,f);
    if(vK==${SPARK}){ vec3 V=v0.xyz*exp(-dr*age)-vec3(0.,${2 * SPARK_FALL}*age,0.); vec3 a=V-f*dot(V,f); float L=length(a); a=L>.01?a/L:u; r=normalize(cross(f,a)); s=max(s,vD*.00125); p+=r*position.x*s+a*position.y*(s+L*.016); }
    else if(vK==${TRAIL}){ float L=length(cl.rgb); vec3 a=cl.rgb/L; vec3 c=cross(f,a); float cc=length(c); r=cc>.02?c/cc:r; u=a; vS=dot(p0.xyz,a); float hl=L*.5+s*.55; vC=vec4(s,hl,L*.5,cl.a); vQ=vec2(position.x,position.y*hl); p+=r*position.x*s+a*position.y*hl; vU=normalize(cross(r,a)); vR=r; if(dot(vU,f)>0.) vU=-vU; vP=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); return; }
    else { float a=sz.w*6.28+(sz.w-.5)*age*.55; vec2 c=vec2(cos(a),sin(a)); vec2 o=mat2(c.x,c.y,-c.y,c.x)*position.xy; p+=(r*o.x+u*o.y)*s; vec3 r2=r*c.x+u*c.y; u=u*c.x-r*c.y; r=r2; }
    vR=r; vU=u; vP=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const PF = COMMON + OCC + /* glsl */`uniform sampler2D tPuff; varying vec2 vQ; varying float vT,vS,vSz,vD; varying vec3 vP; varying vec4 vC; varying vec3 vR,vU; flat varying int vK;
  void main(){ vec2 qq=vK==${TRAIL}?vec2(vQ.x,0.):vQ; float r=length(qq); if(r>1.) discard; float o=vis(vK==${SPARK}?.5:max(.6,vSz*.6),vP); if(o<=0.) discard;
    if(vK==${GLOW}){ float a=exp(-r*r*7.)*(1.-r)*(1.-vT); gl_FragColor=vec4(vC.rgb*a*vC.a*o,0.); return; }
    if(vK==${SPARK}){ float a=pow(1.-r,1.35)*(1.-vT*vT)*vC.a*o;
      vec3 col=vC.rgb*mix(vec3(1.),vec3(.66,.21,.035),smoothstep(.04,.86,vT));
      gl_FragColor=vec4(col*a,a*.78);  return; }
    vec3 f=normalize(vP-uCam), zen=skyAt(vec3(0,1,0)); float mu=dot(f,uSun), cs=cloudShade(vP); vec3 amb=zen*.95+uSunCol*.030; float ph=.75+hgp(mu,.62)*3.2;
    if(vK==${TRAIL}){ // a length of smoke trail: a noisy cylinder that frays as it ages
      float al=vS+vQ.y, w=vC.x; vec2 q=vec2(al,vQ.x*w); float n=texture2D(tDetail,q/vec2(19.,13.)+vT*.03).r, n2=texture2D(tDetail,q/5.3+vec2(.3,-vT*.12)).a, n3=texture2D(tDetail,vec2(al/61.,.4+vT*.1)).r, n4=texture2D(tDetail,q/1.9).r;
      float x=vQ.x*1.12+(n3-.5)*1.5*sqrt(vT)*(1.-vQ.x*vQ.x), h=max(0.,1.-x*x); float d=h*h*(1.9-vT*.5)-((1.-n)*1.15+(1.-n2)*.75+(1.-n4)*.3-.62)*mix(.75,1.35,vT); d=1.-exp(-max(d,0.)*mix(3.2,1.7,vT));
      float e=clamp((vC.y-abs(vQ.y))/max(.01,2.*(vC.y-vC.z)),0.,1.); vec3 N=normalize(vR*(x*1.1+(n2-.5)*1.7+(n4-.5)*.6)+vU*(h*.8+.1+(n-.5))); float l=clamp(dot(N,uSun)*.6+.42,0.,1.); bool dk=vC.a<0.; float a=1.-pow(1.-min(.985,d*abs(vC.a)*pow(1.-vT,1.2)*smoothstep(0.,.012,vT)),e); // neighbours add up to one even trail
      vec3 al3=dk?vec3(.024,.023,.026):vec3(.80,.80,.81); vec3 L=uSunCol*cs*(l*l*.21*ph+.020)+amb; gl_FragColor=vec4(aerial(al3*L,vP)*a,a)*o; return; }
    if(vK==${WISP}){ float n=texture2D(tDetail,vQ*.21+vS*9.).r, n2=texture2D(tDetail,vQ*.55-vS*4.).a; float a=pow(1.-r,1.6)*clamp(.2+(n-.42)*3.2+(n2-.5)*1.4,0.,1.)*vC.a*(1.-vT)*smoothstep(0.,.15,vT); gl_FragColor=vec4((uSunCol*cs*(.055+hgp(mu,.6)*.42)+amb*.95)*a,a)*o; return; } // thin condensation
    vec2 c=vec2(mod(floor(vS*8.),4.),floor(vS*2.)), uv=(vQ*vec2(.5,-.5)+.5)*.984+.008; vec2 b=vec2((c.x+uv.x)*.25,(c.y+uv.y)/6.), dy=vec2(0.,1./3.); vec3 A=texture2D(tPuff,b).rgb, B=texture2D(tPuff,b+dy).rgb, D=texture2D(tPuff,b+2.*dy).rgb; // Three binds a 1px blank until the atlas arrives. Keep hits and explosions visible.
    if(textureSize(tPuff,0).y<6){ A=B=vec3(.64); D=vec3(1.-r*r,.58,0.); }
    A=pow(A,vec3(1.333)); B=pow(B,vec3(1.333)); D=pow(D,vec3(1.333));
    vec3 S=vec3(dot(uSun,vR),dot(uSun,vU),mu), W=S*S; float lit=(S.x>0.?A.r:A.g)*W.x+(S.y>0.?A.b:B.r)*W.y+(S.z>0.?B.b*(.75+hgp(mu,.7)*2.4):B.g)*W.z;
    float up=vU.y; float sk=mix(B.g,up>0.?A.b:B.r,abs(up)*.8); float fray=texture2D(tDetail,vQ*.33+vS*5.+vT*.03).r-.5; float a0=smoothstep(vT*.42,vT*.42+.62,D.r+fray*.6*vT)*(1.-smoothstep(.86,1.,r));
    vec3 L=uSunCol*cs*lit*.36+amb*(.35+sk*.95); float fade=pow(1.-vT,vK==${VAPOR}?1.:1.25)*smoothstep(0.,.03,vT);
    if(vK==${FIRE}){
      // Bright fuel pockets cool to orange and then soot. Keep detail in the flame after bloom.
      float T=max(0.,(D.g*1.28+.29+fray*.68)*(1.-vT)*vC.a-vT*.28);
      float a=min(1.,a0*1.25)*pow(1.-vT,.7);
      vec3 e=vec3(1.,.032+.145*T,.005+.017*T*T*T)*min(30.,T*T*5.6);
      gl_FragColor=vec4((aerial(vC.rgb*L,vP)*(1.-.7*smoothstep(.15,.7,T))+e)*a,a)*o; return; }
    float a=a0*vC.a*fade; gl_FragColor=vec4(aerial(vC.rgb*L,vP)*a,a)*o; }`;

const dynamic = (n, size) => new THREE.InstancedBufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage);
function upload(a, start, end) {
  a.clearUpdateRanges(); a.addUpdateRange(start * a.itemSize, (end - start) * a.itemSize); a.needsUpdate = true;
}
// Keep live sprites in spawn order. The GPU still animates and expires them between compactions.
function compact(P, now) {
  let to = 0, from = 0;
  const p = P.A.p0.array, v = P.A.v0.array;
  for (let i = 0; i <= P.count; i++) {
    if (i < P.count && p[i*4+3] + v[i*4+3] > now) continue;
    if (from > to && i > from) for (const k in P.A) P.A[k].array.copyWithin(to*4, from*4, i*4);
    to += i - from; from = i + 1;
  }
  if (to < P.count) { P.count = P.i = to; P.lo = 0; }
  P.next = now + .4;
}

export class Fx {
  constructor(scene) {
    const position = new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0], 3);
    const index = new THREE.BufferAttribute(new Uint16Array([0,1,2,0,2,3]), 1);
    const quad = () => new THREE.InstancedBufferGeometry().setAttribute('position', position).setIndex(index);
    const particles = new THREE.ShaderMaterial({ ...BLEND, vertexShader: PV, fragmentShader: PF });
    // two pools: smoke is blurred with the view, light sources stay crisp on top
    this.pool = [0, 1].map(k => { const n = k ? 5000 : 12000, h = quad(), A = {}; for (const c of ['p0', 'v0', 'sz', 'cl']) { h.setAttribute(c, A[c] = dynamic(n, 4)); }
      const m = new THREE.Mesh(h, particles); m.frustumCulled = false; m.renderOrder = 2 + k; m.layers.set(k); scene.add(m); return { A, n, m }; });
    // tracers
    const TN = this.TN = 700, tg = quad(); this.tp = dynamic(TN, 3); this.tv = dynamic(TN, 3); tg.setAttribute('p', this.tp); tg.setAttribute('v', this.tv);
    const tm = this.tracer = new THREE.Mesh(tg, new THREE.ShaderMaterial({ ...BLEND, vertexShader: `attribute vec3 p,v; uniform vec3 uCam; varying vec2 vQ; varying vec3 vP; void main(){ vQ=position.xy; vec3 c=p+v*position.y; vec3 f=c-uCam; float d=length(f); vec3 s=normalize(cross(f,v)); c+=s*position.x*(.16+d*.0017); vP=c; gl_Position=projectionMatrix*viewMatrix*vec4(c,1.); }`,
      fragmentShader: COMMON + OCC + `varying vec2 vQ; varying vec3 vP; void main(){ float l=smoothstep(-1.,.75,vQ.y)*(1.-smoothstep(.88,1.,vQ.y)), x=vQ.x*vQ.x; vec3 c=vec3(1.,.30,.06)*exp(-x*4.)*(1.-x)*22.+vec3(1.,.80,.45)*exp(-x*30.)*46.; gl_FragColor=vec4(c*l*l*vis(.5,vP),0.); }` })); tm.frustumCulled = false; tm.renderOrder = 3; tm.layers.set(1); scene.add(tm);
    // specks of ice and mist streaming past, so speed can be felt
    const DN = 260, dg = quad(); dg.setAttribute('s', new THREE.InstancedBufferAttribute(Float32Array.from({ length: DN * 3 }, rnd), 3)); dg.instanceCount = DN; this.vel = { value: new THREE.Vector3() }; this.dustK = { value: 0 };
    const dm = this.dust = new THREE.Mesh(dg, new THREE.ShaderMaterial({ ...BLEND, uniforms: { ...SHARED, uV: this.vel, uK: this.dustK }, vertexShader: `attribute vec3 s; uniform vec3 uCam,uV; varying vec2 vQ; varying vec3 vP; varying float vA; void main(){ const float B=90.; vec3 p=uCam+(fract(s-uCam/B)-.5)*B; vec3 f=p-uCam; float d=length(f); vA=smoothstep(3.,14.,d)*(1.-smoothstep(28.,44.,d)); vec3 a=uV*.0065, r=normalize(cross(f,a)+1e-5); vQ=position.xy; p+=r*position.x*(.010+d*.0006)+a*position.y; vP=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: COMMON + OCC + `uniform float uK; varying vec2 vQ; varying vec3 vP; varying float vA; void main(){ float a=(1.-vQ.x*vQ.x)*(1.-vQ.y*vQ.y)*vA*uK*vis(1.,vP); vec3 f=normalize(vP-uCam); gl_FragColor=vec4((uSunCol*(.05+hgp(dot(f,uSun),.6)*.5)*cloudShade(vP)+skyAt(vec3(0,1,0)))*a,a*.4); }` })); dm.frustumCulled = false; dm.renderOrder = 5; dm.layers.set(1); scene.add(dm);
    this.clear();
  }
  clear() {
    for (const P of this.pool) {
      P.m.visible = false; P.count = P.i = P.lo = P.next = P.m.geometry.instanceCount = 0;
    }
    this.tracer.visible = this.dust.visible = false;
    this.tracer.geometry.instanceCount = this.dustK.value = 0;
    this.vel.value.set(0, 0, 0);
  }
  put(k, p, vel, life, s0, s1, r, g, b, a = 1, delay = 0) {
    const P = this.pool[k === GLOW || k === SPARK ? 1 : 0], i = P.i, A = P.A; P.i = (i + 1) % P.n; P.lo = Math.min(P.lo, i); P.count = Math.max(P.count, i + 1);
    A.p0.setXYZW(i, p.x, p.y, p.z, U.uTime.value + delay); A.v0.setXYZW(i, vel.x, vel.y, vel.z, life); A.sz.setXYZW(i, s0, s1, k, rnd() * .9999); A.cl.setXYZW(i, r, g, b, a);
  }
  trail(p, seg, vel, life, s0, s1, a, delay = 0) { this.put(TRAIL, p, vel, life, s0, s1, seg.x, seg.y, seg.z, a, delay); } // seg: direction and length of this piece; a below zero means black smoke
  // lay trail pieces from the last point to p; s keeps the state between calls
  lay(s, p, step, vel, life, s0, s1, a) { if (!s.lp || s.lp.distanceToSquared(p) > 4e6) { s.lp = (s.lp || new THREE.Vector3()).copy(p); return; } let D = s.lp.distanceTo(p); while (D >= step) { o.subVectors(p, s.lp).multiplyScalar(step / D); s.lp.addScaledVector(o, .5); this.trail(s.lp, o, vel, life * (.8 + rnd() * .4), s0, s1 * (.8 + rnd() * .4), a); s.lp.addScaledVector(o, .5); D -= step; } }
  update(tracers) {
    for (const P of this.pool) {
      if (P.count && U.uTime.value >= P.next) compact(P, U.uTime.value);
      P.m.visible = P.count > 0; P.m.geometry.instanceCount = P.count;
      if (P.lo < P.count) for (const k in P.A) upload(P.A[k], P.lo, P.count);
      P.lo = P.count;
    }
    let n = 0;
    for (const b of tracers) if (b.tr && n < this.TN) {
      this.tp.setXYZ(n, b.p.x, b.p.y, b.p.z); this.tv.setXYZ(n++, b.v.x * .016, b.v.y * .016, b.v.z * .016);
    }
    this.dust.visible = this.dustK.value > 0;
    this.tracer.visible = n > 0; this.tracer.geometry.instanceCount = n;
    if (n) { upload(this.tp, 0, n); upload(this.tv, 0, n); }
  }
  rand(s) { do q.set(rnd() - .5, rnd() - .5, rnd() - .5); while (q.lengthSq() > .25); return q.multiplyScalar(2 * s); }
  explode(p, vel, k = 1) {
    // A compact flash, followed by a second, slower ignition in the slipstream.
    w.copy(vel).multiplyScalar(.45);
    this.put(GLOW, p, w, .095, 10 * k, 27 * k, 48, 22, 6);
    this.put(GLOW, p, w, .30, 20 * k, 42 * k, 6, 1.15, .12);
    for (let i = 0; i < 18 * k; i++) {
      const d = this.rand(28 * k).add(w); d.y += 9;
      this.put(SMOKE, v.copy(p).addScaledVector(d, .075), d, 4.5 + rnd() * 5, 3 * k, (13 + rnd() * 13) * k, .036, .033, .035, .98);
    }

    // Sample the spark shader's trajectory. The GPU reveals each section as the fragment passes it.
    const d = new THREE.Vector3(), tip = new THREE.Vector3(), seg = new THREE.Vector3();
    for (let i = 0; i < Math.round(7 * k); i++) {
      d.copy(this.rand(1)).normalize().multiplyScalar((68 + rnd() * 107) * k);
      const span = .39 + rnd() * .65, n = 10;
      this.put(SPARK, p, o.copy(d).add(w), span + .24, .46 * k, .15 * k, 21, 4, .36);
      tip.copy(p);
      for (let j = 1; j <= n; j++) {
        const t = span * j / n, drag = Math.exp(-PARTICLE_DRAG * t), flight = (1 - drag) / PARTICLE_DRAG;
        v.copy(p).addScaledVector(d, flight); v.y -= SPARK_FALL * t * t;
        seg.subVectors(v, tip);
        // Drift each piece with the fireball, so fast jets leave a continuous plume.
        o.copy(w).multiplyScalar(drag);
        tip.addScaledVector(seg, .5).addScaledVector(w, flight);
        this.trail(tip, seg, o, 2.5 - t, .43 * k, (6.5 - 4.5 * j / n) * k, -.66, t);
        tip.copy(v);
        v.addScaledVector(w, flight);
        if (j % 2 === 0) {
          this.put(SMOKE, v, o, 2 + rnd() * 1.65, 1.6 * k, (5 + rnd() * 6) * k, .027, .026, .03, .74, t);
          this.put(FIRE, v, o, .26 + rnd() * .20, .85 * k, 2.3 * k, .04, .035, .033, 1.25, t);
          this.put(SPARK, v, this.rand(33).addScaledVector(d, drag).add(o), .48, .19 * k, .05, 20, 4.2, .35, 1, t);
        }
      }
    }
    for (let i = 0; i < 22 * k; i++) {
      const delay = rnd() * .20;
      v.copy(p).addScaledVector(w, delay).add(this.rand(4 * k));
      this.put(FIRE, v, this.rand(45 * k).add(w), 1.1 + rnd() * 1.2, 2.4 * k, (8 + rnd() * 9) * k, .04, .034, .031, .95 + rnd() * .48, delay);
    }
    for (let i = 0; i < 8 * k; i++) {
      const delay = i < 3 ? 0 : .18 + rnd() * .15;
      v.copy(p).addScaledVector(w, delay).add(this.rand(3 * k));
      this.put(FIRE, v, this.rand(19 * k).add(w), .75 + rnd() * .65, 4 * k, (11 + rnd() * 7) * k, .045, .037, .034, 1.65, delay);
    }
    for (let i = 0; i < 36 * k; i++) this.put(SPARK, p, this.rand(157 * k).add(w), .35 + rnd() * 1.15, .24 * k, .065, 29, 6, .57);
  }
  hit(p, vel) {
    this.put(GLOW, p, vel, .075, 2.2, 5.5, 44, 20, 5);
    for (let i = 0; i < 8; i++) this.put(SPARK, p, this.rand(52).add(vel), .14 + rnd() * .34, .105, .035, 37, 11, 1.6);
    this.put(SMOKE, p, w.copy(vel).multiplyScalar(.8), .8, .6, 2.7, .075, .067, .063, .67);
  }
  splash(p, water) {
    if (water) for (let i = 0; i < 22; i++) this.put(VAPOR, v.copy(p).add(this.rand(3).setY(0)), this.rand(14).setY(14 + rnd() * 52), 1.7 + rnd() * 1.6, 2, 11 + rnd() * 6, .92, .95, .97, .85); else for (let i = 0; i < 18; i++) this.put(SMOKE, v.copy(p).add(this.rand(3).setY(0)), this.rand(22).setY(8 + rnd() * 34), 3 + rnd() * 4, 3, 17 + rnd() * 8, .20, .18, .15, .85);
    this.put(GLOW, p, Z, .15, 8, 18, 40, 24, 11);
  }
}
let ribbonMat;
export class Ribbon { // vapour streaming off the wingtips
  constructor(scene, n = 72) {
    const attr = () => new THREE.BufferAttribute(new Float32Array(n * 6), 3).setUsage(THREE.DynamicDrawUsage);
    this.n = n; const g = this.g = new THREE.BufferGeometry(); this.p = attr(); this.t = attr(); this.s = attr(); const ix = []; for (let i = 0; i < n - 1; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    g.setAttribute('position', this.p); g.setAttribute('tan', this.t); g.setAttribute('sa', this.s); g.setIndex(ix); this.pts = []; this.head = new THREE.Vector3(); this.until = 0;
    this.m = new THREE.Mesh(g, ribbonMat ||= new THREE.ShaderMaterial({ ...BLEND, side: THREE.DoubleSide, vertexShader: `attribute vec3 tan,sa; uniform vec3 uCam; varying vec2 vQ; varying vec3 vP; void main(){ vec3 s=normalize(cross(position-uCam,tan)+1e-5); vP=position+s*sa.x*max(sa.z,distance(position,uCam)*.0007); vQ=vec2(sa.x,sa.y); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: COMMON + OCC + `varying vec2 vQ; varying vec3 vP; void main(){ float x=vQ.x*vQ.x, a=(1.-x)*exp(-x*1.5)*vQ.y; a*=vis(.5,vP)*(.75+.5*texture2D(tDetail,vP.xz*.09+vP.y*.13).r); vec3 f=normalize(vP-uCam); gl_FragColor=vec4(aerial(uSunCol*cloudShade(vP)*(.075+hgp(dot(f,uSun),.6)*.45)+skyAt(vec3(0,1,0))*1.1,vP)*a,a); }` })); this.m.visible = this.m.frustumCulled = false; this.m.renderOrder = 1; scene.add(this.m);
  }
  push(p, a) {
    const l = this.pts, t = U.uTime.value, d = l.length ? l[0].p.distanceToSquared(p) : Infinity;
    if (d > 250000) { l.length = 0; this.until = 0; }
    if (d > 36) {
      const e = l.length === this.n ? l.pop() : { p: new THREE.Vector3() };
      e.p.copy(p); e.a = a; e.t = t; l.unshift(e);
    }
    if (a > .01) this.until = t + 1.9;
    this.head.copy(p); this.ha = a;
  }
  update() {
    const l = this.pts, n = l.length;
    this.m.visible = n > 1 && U.uTime.value < this.until;
    if (!this.m.visible) return;
    this.g.setDrawRange(0, (n-1) * 6);
    for (let i = 0; i < n; i++) {
      const e = l[i], P = i ? e.p : this.head, age = U.uTime.value - e.t;
      const al = i < n - 1 ? (i ? e.a : this.ha) * Math.max(0, 1 - age / 1.9) ** 1.4 : 0;
      v.subVectors(P, (l[i+1] || e).p);
      for (let k = 0; k < 2; k++) {
        const j = i * 2 + k; this.p.setXYZ(j, P.x, P.y, P.z); this.t.setXYZ(j, v.x, v.y, v.z); this.s.setXYZ(j, k * 2 - 1, al, .055 + age * .42);
      }
    }
    this.p.needsUpdate = this.t.needsUpdate = this.s.needsUpdate = true;
  }
  dispose() { this.m.removeFromParent(); this.g.dispose(); }
}
