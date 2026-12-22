// Smoke, fire, sparks, flares, tracers and vapour. Particles are stateless: spawned once, animated on the GPU.
import * as THREE from 'three';
import { COMMON, U, pick } from './gfx.js';
const SHARED = () => pick('uTime', 'uSun', 'uSunCol', 'uCam', 'tSky', 'tWeather', 'tDetail', 'tDepth', 'uNF', 'uRes', 'tCloud', 'tCloudD', 'uClouds');
const OCC = /* glsl */`uniform sampler2D tDetail,tDepth,tCloud,tCloudD; uniform vec2 uNF,uRes; uniform float uClouds;
float vis(float soft,vec3 p){ vec2 u=gl_FragCoord.xy/uRes; float z=texture2D(tDepth,u).r, a=uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)), b=uNF.x*uNF.y/(uNF.y-gl_FragCoord.z*(uNF.y-uNF.x)); float v=clamp((a-b)/soft,0.,1.);
  if(uClouds>.5){ float d=distance(p,uCam); v*=mix(1.,texture2D(tCloud,u).a,smoothstep(.75,1.15,d/max(texture2D(tCloudD,u).x,1.))); } return v; }
vec3 fire(float t){ return vec3(1.,.0,.0)*smoothstep(0.,.45,t)+vec3(0.,.62,0.)*smoothstep(.2,1.1,t)*1.1+vec3(0.,0.,.8)*smoothstep(.7,1.5,t); }`;
const BLEND = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation };
const v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Vector3();
export const SMOKE = 0, FIRE = 1, GLOW = 2, SPARK = 3, VAPOR = 4;

export class Fx {
  constructor(scene) {
    this.scene = scene; const M = this.M = 9000, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = {}; for (const [k, n] of [['p0', 4], ['v0', 4], ['sz', 4], ['cl', 4]]) { const a = new THREE.InstancedBufferAttribute(new Float32Array(M * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); this.a[k] = a; }
    this.a.p0.array.fill(-1e6); this.i = 0; this.lo = M; this.hi = -1; g.instanceCount = M;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...BLEND, uniforms: SHARED(), vertexShader: /* glsl */`
      attribute vec4 p0,v0,sz,cl; uniform float uTime; uniform vec3 uCam; varying vec2 vQ; varying float vT,vS,vSz; varying vec3 vP; varying vec4 vC; varying vec3 vR,vU; flat varying int vK;
      void main(){ float age=uTime-p0.w, t=age/v0.w; vT=t; vK=int(sz.z+.5); if(t<0.||t>1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
        float dr=vK==${SPARK}?.5:1.6; vec3 p=p0.xyz+v0.xyz*(1.-exp(-dr*age))/dr; if(vK==${SPARK}) p.y-=4.9*age*age*.7; if(vK==${SMOKE}) p+=vec3(9.,1.2,4.)*age*.25;
        float s=mix(sz.x,sz.y,vK==${GLOW}?t:1.-(1.-t)*(1.-t)); vSz=s; vS=sz.w; vC=cl; vQ=position.xy; vec3 f=normalize(p-uCam); vec3 r=normalize(cross(f,vec3(0.,1.,0.01))), u=cross(r,f);
        if(vK==${SPARK}){ vec3 V=v0.xyz*exp(-dr*age)-vec3(0.,6.9*age,0.); vec3 a=V-f*dot(V,f); float L=length(a); a=L>.01?a/L:u; r=normalize(cross(f,a)); p+=r*position.x*s+a*position.y*(s+L*.022); }
        else { float a=sz.w*6.28+(sz.w-.5)*age*.7; vec2 c=vec2(cos(a),sin(a)); vec2 o=mat2(c.x,c.y,-c.y,c.x)*position.xy; p+=(r*o.x+u*o.y)*s; vec3 r2=r*c.x+u*c.y; u=u*c.x-r*c.y; r=r2; }
        vR=r; vU=u; vP=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: COMMON + OCC + /* glsl */`varying vec2 vQ; varying float vT,vS,vSz; varying vec3 vP; varying vec4 vC; varying vec3 vR,vU; flat varying int vK;
      void main(){ float r=length(vQ); if(r>1.) discard; float o=vis(vK==${SPARK}?.5:max(.6,vSz*.6),vP); if(o<=0.) discard;
        if(vK==${GLOW}){ float a=exp(-r*r*7.)*(1.-r)*(1.-vT); gl_FragColor=vec4(vC.rgb*a*vC.a*o,0.); return; }
        if(vK==${SPARK}){ float a=pow(1.-r,1.5)*(1.-vT*vT); gl_FragColor=vec4(vC.rgb*a*vC.a*o,0.); return; }
        vec4 n=texture2D(tDetail,vQ*.16+vS*7.+vT*.02), n2=texture2D(tDetail,vQ*.37-vS*3.-vT*.05); float d=clamp((1.-r)*1.9-(1.-n.r)*1.0-(1.-n2.a)*.45+.28,0.,1.);
        vec3 N=normalize(vR*(vQ.x*.75+(n.g-.5)*1.4)+vU*(vQ.y*.75+(n.b-.5)*1.4)+normalize(uCam-vP)*.65); float l=clamp(dot(N,uSun)*.6+.45,0.,1.); 
        vec3 L=uSunCol*l*.30+skyAt(vec3(0,1,0))*.9; float fade=pow(1.-vT,vK==${VAPOR}?1.:1.5)*smoothstep(0.,.03,vT);
        if(vK==${FIRE}){ float h=(1.-vT*1.25)*(.55+d*1.1)-(1.-n2.r)*.35; vec3 e=fire(h*1.5)*max(h,0.)*vC.a*26.; float a=d*fade; gl_FragColor=vec4(aerial(vC.rgb*L,vP)*a*.9+e*d*(1.-vT),a*.9)*o; return; }
        float a=d*vC.a*fade; gl_FragColor=vec4(aerial(vC.rgb*L,vP)*a,a)*o; }` })); m.frustumCulled = false; m.renderOrder = 2; scene.add(m);
    // tracers
    const TN = this.TN = 700, tg = new THREE.InstancedBufferGeometry(); tg.setAttribute('position', g.attributes.position); tg.setIndex(g.index); this.tp = new THREE.InstancedBufferAttribute(new Float32Array(TN * 3), 3); this.tv = new THREE.InstancedBufferAttribute(new Float32Array(TN * 3), 3); tg.setAttribute('p', this.tp); tg.setAttribute('v', this.tv); this.tg = tg; tg.instanceCount = 0;
    const tm = new THREE.Mesh(tg, new THREE.ShaderMaterial({ ...BLEND, uniforms: SHARED(), vertexShader: `attribute vec3 p,v; uniform vec3 uCam; varying vec2 vQ; varying vec3 vP; void main(){ vQ=position.xy; vec3 c=p+v*position.y; vec3 f=c-uCam; float d=length(f); vec3 s=normalize(cross(f,v)); c+=s*position.x*(.13+d*.0015); vP=c; gl_Position=projectionMatrix*viewMatrix*vec4(c,1.); }`,
      fragmentShader: COMMON + OCC + `varying vec2 vQ; varying vec3 vP; void main(){ float a=exp(-vQ.x*vQ.x*5.)*smoothstep(-1.,.7,vQ.y)*(1.-smoothstep(.85,1.,vQ.y)); gl_FragColor=vec4(vec3(30.,12.,3.)*a*vis(.5,vP),0.); }` })); tm.frustumCulled = false; tm.renderOrder = 3; scene.add(tm);
  }
  put(k, p, vel, life, s0, s1, r, g, b, a = 1) {
    const i = this.i, A = this.a; this.i = (i + 1) % this.M; this.lo = Math.min(this.lo, i); this.hi = Math.max(this.hi, i);
    A.p0.setXYZW(i, p.x, p.y, p.z, U.uTime.value); A.v0.setXYZW(i, vel.x, vel.y, vel.z, life); A.sz.setXYZW(i, s0, s1, k, Math.random()); A.cl.setXYZW(i, r, g, b, a);
  }
  update(tracers) {
    if (this.hi >= 0) { for (const k in this.a) { const a = this.a[k]; a.clearUpdateRanges(); a.addUpdateRange(this.lo * 4, (this.hi - this.lo + 1) * 4); a.needsUpdate = true; } this.lo = this.M; this.hi = -1; }
    let n = 0; for (const b of tracers) if (b.tr && n < this.TN) { this.tp.setXYZ(n, b.p.x, b.p.y, b.p.z); this.tv.setXYZ(n, b.v.x * .014, b.v.y * .014, b.v.z * .014); n++; } this.tg.instanceCount = n; this.tp.needsUpdate = this.tv.needsUpdate = true;
  }
  rand(s) { return q.set(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(2 * s); }
  explode(p, vel, k = 1) {
    w.copy(vel).multiplyScalar(.45); this.put(GLOW, p, w, .22, 30 * k, 110 * k, 60, 36, 18); this.put(GLOW, p, w, .9, 60 * k, 26 * k, 14, 5, 1.5);
    for (let i = 0; i < 22 * k; i++) this.put(FIRE, v.copy(p).add(this.rand(2.5 * k)), this.rand(26 * k).add(w), .9 + Math.random() * 1.1, 3 * k, (9 + Math.random() * 9) * k, .10, .09, .085, .9 + Math.random());
    for (let i = 0; i < 18 * k; i++) this.put(SMOKE, v.copy(p).add(this.rand(5 * k)), this.rand(17 * k).add(w), 4 + Math.random() * 6, 5 * k, (15 + Math.random() * 14) * k, .13, .125, .12, .75);
    for (let i = 0; i < 46 * k; i++) this.put(SPARK, p, this.rand(120).add(w), .6 + Math.random() * 1.9, .12, .05, 40, 19, 6);
    for (let i = 0; i < 7 * k; i++) { const d = this.rand(75).clone().add(w); for (let j = 0; j < 9; j++) this.put(SMOKE, v.copy(p).addScaledVector(d, j * .035), d.clone().multiplyScalar(1 - j * .02), 1.6 + j * .15, 1.1 * k, 3.4 * k, .16, .15, .14, .5); }
  }
  hit(p, vel) { this.put(GLOW, p, vel, .09, 3, 7, 40, 26, 12); for (let i = 0; i < 6; i++) this.put(SPARK, p, this.rand(45).add(vel), .25 + Math.random() * .4, .07, .03, 36, 20, 8); this.put(SMOKE, p, w.copy(vel).multiplyScalar(.8), .8, .5, 2.6, .25, .25, .25, .5); }
  splash(p, water) { const z = q.set(0, 0, 0).clone(); for (let i = 0; i < 14; i++) this.put(water ? VAPOR : SMOKE, p, this.rand(16).setY(12 + Math.random() * 40), 1.8 + Math.random() * 1.4, 2, 11, water ? .8 : .3, water ? .85 : .26, water ? .9 : .2, .7); this.put(GLOW, p, z, .15, 8, 16, 20, 12, 6); }
}
export class Ribbon { // vapour trail behind wingtips
  constructor(scene, n = 72) {
    this.n = n; const g = this.g = new THREE.BufferGeometry(); this.p = new THREE.BufferAttribute(new Float32Array(n * 6), 3); this.t = new THREE.BufferAttribute(new Float32Array(n * 6), 3); this.s = new THREE.BufferAttribute(new Float32Array(n * 6), 3); const ix = []; for (let i = 0; i < n - 1; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    g.setAttribute('position', this.p); g.setAttribute('tan', this.t); g.setAttribute('sa', this.s); g.setIndex(ix); this.pts = [];
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...BLEND, side: THREE.DoubleSide, uniforms: SHARED(), vertexShader: `attribute vec3 tan,sa; uniform vec3 uCam; varying vec2 vQ; varying vec3 vP; void main(){ vec3 s=normalize(cross(position-uCam,tan)+1e-5); vP=position+s*sa.x*sa.z; vQ=vec2(sa.x,sa.y); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: COMMON + OCC + `varying vec2 vQ; varying vec3 vP; void main(){ float a=(1.-vQ.x*vQ.x)*vQ.y; a*=vis(.5,vP); gl_FragColor=vec4(aerial(uSunCol*.17+.45,vP)*a,a); }` })); this.m.frustumCulled = false; this.m.renderOrder = 1; scene.add(this.m);
  }
  push(p, a) { const l = this.pts; if (l.length && l[0].p.distanceToSquared(p) > 250000) l.length = 0; if (!l.length || l[0].p.distanceToSquared(p) > 36) { l.unshift({ p: p.clone(), a, t: U.uTime.value }); if (l.length > this.n) l.pop(); } this.head = p; this.ha = a; }
  update() { const l = this.pts, N = this.n; this.m.visible = l.some(e => e.a > .01); if (!this.m.visible) return; for (let i = 0; i < N; i++) { const e = l[Math.min(i, l.length - 1)], f = l[Math.min(i + 1, l.length - 1)], P = i ? e.p : this.head, age = U.uTime.value - e.t, al = i < l.length - 1 ? e.a * Math.max(0, 1 - age / 1.5) * Math.min(1, (i + 1) * .4) : 0; v.subVectors(P, f.p); for (let k = 0; k < 2; k++) { const j = i * 2 + k; this.p.setXYZ(j, P.x, P.y, P.z); this.t.setXYZ(j, v.x, v.y, v.z); this.s.setXYZ(j, k * 2 - 1, al, .10 + age * .5); } } this.p.needsUpdate = this.t.needsUpdate = this.s.needsUpdate = true; }
  dispose() { this.m.removeFromParent(); this.g.dispose(); this.m.material.dispose(); }
}
