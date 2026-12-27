// The aircraft: real airframes (FlightGear models, see assets/CREDITS.md) with a layered paint shader, moving
// control surfaces, petal nozzles and visible weapons. Forward is -Z, up is +Y, units are metres.
import * as THREE from 'three';
import { COMMON, pick, loadTexture } from './gfx.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), C3 = h => new THREE.Color(h);
const SHADE = COMMON.replace(/#define PI.*\n/, '').replace(/precision .*\n/, '');
// paint: scheme 0 blotch, 1 two-tone, 2 livery greys, 3 ghost grey, 4 digital. Colours are linear-looking sRGB greys, darkest first.
const LOOK = {
  raptor: { scheme: 0, col: ['#4c5965', '#657380', '#85919c'], metal: .36, rough: .47, glass: '#4a3a1c', gold: .5 },
  falcon: { scheme: 1, col: ['#3e4c58', '#697783', '#838d96'], metal: .42, rough: .42, glass: '#2a2a26', gold: .25 },
  tomcat: { scheme: 2, col: ['#15181b', '#59626a', '#8b949a'], metal: .22, rough: .50, glass: '#20262a', gold: .05 },
  warthog: { scheme: 3, col: ['#4c565c', '#69747a', '#8d989d'], metal: .15, rough: .58, glass: '#20282a', gold: .0 },
  felon: { scheme: 4, col: ['#394858', '#596c81', '#98abba'], metal: .40, rough: .44, glass: '#3a3222', gold: .35 },
};
// visible weapons: [x, y, z] of each missile's centre, heat seekers then radar missiles
const ARMS = {
  raptor: { IR: [], RDR: [] }, felon: { IR: [], RDR: [] },
  falcon: { IR: [[-4.86, .02, 1.7], [4.86, .02, 1.7], [-3.45, -.36, 1.2, .36], [3.45, -.36, 1.2, .36]], RDR: [[2.35, -.46, .7, .44]] },
  tomcat: { IR: [[-2.95, -.62, -.9, .55], [2.95, -.62, -.9, .55], [-2.45, -.95, -.7, .8]], RDR: [[0, -.62, -2.2, .2], [0, -.62, 2.2, .3], [-.42, -.60, -.1, .2], [2.45, -.95, -.7, .8]] },
  warthog: { IR: [[-5.72, -.84, -1.0, .34], [5.72, -.84, -1.0, .34], [4.85, -.98, -1.0, .34]], RDR: [] },
};
const MODELS = {}, atlas = {}, pending = new Map();
const at = path => new URL('../assets/jets/' + path, import.meta.url).href;
const plain = new THREE.DataTexture(new Uint8Array([128,128,128,255]), 1, 1);
plain.needsUpdate = true;
let distant, tPanel, tShark, tFlag, tTrim;
export const jetInfo = t => MODELS[t]?.info;

async function read(name) {
  const r = await fetch(at(name + '.bin'));
  if (!r.ok) throw Error(name + '.bin ' + r.status);
  const u = await new Response(r.body.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
  const hl = new DataView(u).getUint32(0, true), I = JSON.parse(new TextDecoder().decode(new Uint8Array(u, 4, hl)));
  const D = new Uint8Array(u, 4 + hl), n = I.nv, m = I.ni;
  if (D.length !== n * 15 + m * 3 || (name === 'lod' ? !I.fleet : I.name !== name)) throw Error('Invalid airframe: ' + name);
  // Undo the converter's byte-plane deltas directly into normalized GPU attributes.
  let o = 0, hw = 0;
  const attr = (Type, k) => {
    const a = new Type(k * n), wide = a.BYTES_PER_ELEMENT === 2;
    for (let j = 0; j < k; j++, o += wide ? n*2 : n) {
      for (let i = 0, s = 0; i < n; i++) a[i*k+j] = s += D[o+i] | (wide ? D[o+n+i] << 8 : 0);
    }
    return new THREE.BufferAttribute(a, k, true);
  };
  const attrs = { position: attr(Int16Array, 3), uv: attr(Uint16Array, 2), normal: attr(Int8Array, 3), ex: attr(Uint8Array, 2) };
  const ix = n < 65535 ? new Uint16Array(m) : new Uint32Array(m), ib = new THREE.BufferAttribute(ix, 1), geo = {};
  for (let i = 0; i < m; i++) {
    const v = hw - (D[o+i] | D[o+m+i] << 8 | D[o+2*m+i] << 16);
    if (v < 0 || v >= n) throw Error('Invalid airframe index: ' + name);
    ix[i] = v; if (v === hw) hw++;
  }
  for (const [mat, , , i0, count] of I.groups) {
    const g = geo[mat] = new THREE.BufferGeometry();
    for (const k in attrs) g.setAttribute(k, attrs[k]);
    g.setIndex(ib); g.setDrawRange(i0, count); g.boundingSphere = new THREE.Sphere(V(), 13);
  }
  return { info: I, geo };
}

function once(key, task) {
  if (!pending.has(key)) pending.set(key, task().catch(e => { pending.delete(key); throw e; }));
  return pending.get(key);
}
// Geometry first for the selected jet. The atlas uniform is shared by existing and future aircraft.
export async function loadJets(types, detail = true, renderer) {
  const files = types.map(t => once(t, async () => { MODELS[t] = await read(t); }));
  files.push(once('lod', async () => { distant = await read('lod'); }));
  for (const t of types) {
    atlas[t] ||= { value: plain };
    if (detail) files.push(once(t + '.webp', async () => {
      atlas[t].value = await loadTexture(at(t + '.webp'), {}, renderer);
    }));
  }
  await Promise.all(files);
  tPanel ||= panels(); tTrim ||= trimSheet();
}

// Leading edges, flap hinges, stabilizers and service paths traced on the unswept airframes.
// Coordinates are [span from centre, aft], in metres. Tail numbers sit on the blank fins.
const TRIM = [
  { sweep: .37, edge: [1.93,-.85, 6.38,3.52], flap: [2.36,5.14, 5.72,4.56], stab: [1.48,5.29, 4.34,8.03], walk: [.88,-2.31, 1.46,-1.76, 1.46,4.4, 1.17,4.69], fin: [5.58,1.86,'022'] },
  { sweep: .25, edge: [1.38,-.15, 4.58,2.12], flap: [1.19,2.56, 4.43,3.06], stab: [1.04,4.55, 2.87,5.81], walk: [.58,-1.67, .99,-.3, .99,2.55, .67,3.06], fin: [5.72,2.1,'016'] },
  { sweep: .29, edge: [3.44,.91, 9.43,3.14], flap: [3.64,3.2, 9.32,3.81], stab: [2.32,5.25, 5.07,8.32], walk: [1.18,-2.34, 1.56,-1.84, 1.56,2.51, 1.3,2.87] },
  { sweep: .07, edge: [2.96,-1.74, 8.52,-1.1], flap: [3,.29, 8.62,.31], stab: [.56,5.45, 2.77,5.44], walk: [.9,-1.54, 1.54,-1.54, 1.54,-.09, .9,-.09] },
  { sweep: .38, edge: [3.56,.59, 7.14,4.61], flap: [3.99,5.59, 6.94,5.47], stab: [3.66,6.68, 5.29,8.29], walk: [.82,-3.14, 1.86,-2.01, 1.86,3.33, 1.42,3.81], fin: [6.5,1.56,'057'] },
];
function trimSheet() {
  // Five top projections share one mipmapped texture. The sixth cell holds the fin stencils.
  const c = document.createElement('canvas'); c.width = c.height = 1536; const x = c.getContext('2d');
  const line = (points, width, ink) => {
    x.beginPath(); for (let i = 0; i < points.length; i += 2) x.lineTo(points[i], points[i + 1]);
    x.strokeStyle = ink; x.lineWidth = width; x.stroke();
  };
  const pale = '#bcc3c8', dark = '#19232b';
  for (const [i, { edge, flap, stab, walk, fin }] of TRIM.entries()) {
    x.save(); x.translate((i % 3) * 512, Math.floor(i / 3) * 768 + 288); x.scale(48,48);
    for (const path of [edge, stab]) {
      line(path, .36, '#202a3588'); line(path, .31, i === 3 ? '#68717cbb' : '#abb5bd99');
    }
    line(flap, .086, '#c1cbd04d'); line(flap, .036, '#11181fcc');
    for (const t of [.06, .32, .73, .95]) {
      const u = flap[0] + (flap[2]-flap[0])*t, v = flap[1] + (flap[3]-flap[1])*t;
      line([u,v-.05,u,v+.12], .115, '#18232dbb'); line([u,v-.03,u,v+.06], .068, '#a6afb7cc');
    }
    line(walk, .070, '#111b24bb'); line(walk, .029, '#b6bec3dd');
    x.setLineDash([.15,.07]); line(walk.map((p,k) => k % 2 ? p : p+.104), .034, '#19232bb3'); x.setLineDash([]);
    x.restore();
    if (!fin) continue;
    x.save(); x.translate(1280, 844 + i*152); x.textAlign = 'center';
    x.font = '900 52px Arial';
    x.strokeStyle = '#acb6c1a8'; x.lineWidth = 3; x.strokeText('FT',0,8);
    x.fillStyle = dark; x.fillText('FT',0,8); x.font = 'bold 27px monospace'; x.strokeText(fin[2],0,41); x.fillText(fin[2],0,41);
    x.fillStyle = dark; x.fillRect(-30,49,60,8); x.fillStyle = pale; x.fillRect(-27,51,54,4); x.restore();
  }
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

function rnd(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
function panels() { // tiling sheet of riveted panels, 5.12 m across. r: seams, g: rivets and fasteners, b: panel tone, a: grime
  const S = 1024, canvas = document.createElement('canvas'), r = rnd(4242), M = Math;
  canvas.width = canvas.height = S;
  const L = canvas.getContext('2d', { willReadFrequently: true });
  const boxes = []; const cut = (x, y, w, h, d) => { if (d > 0 && (w > 260 || h > 260 || r() < .62) && w > 90 && h > 90) { const k = .3 + r() * .4; if (w > h * (.7 + r() * .5)) { const a = M.round(w * k / 8) * 8; cut(x, y, a, h, d - 1); cut(x + a, y, w - a, h, d - 1); } else { const a = M.round(h * k / 8) * 8; cut(x, y, w, a, d - 1); cut(x, y + a, w, h - a, d - 1); } } else boxes.push([x, y, w, h]); };
  cut(0, 0, S, S, 6);
  L.globalCompositeOperation = 'lighter'; L.strokeStyle = '#f00';
  for (const [x, y, w, h] of boxes) { const t = 96 + r() * 64 | 0; L.fillStyle = `rgb(0,0,${t})`; L.fillRect(x, y, w, h);
    L.lineWidth = 1.65; L.strokeRect(x, y, w, h);
    L.fillStyle = 'rgba(0,255,0,.75)'; const st = 9; for (let i = 9; i < w - 5; i += st) { L.fillRect(x + i, y + 6, 2, 2); L.fillRect(x + i, y + h - 8, 2, 2); } for (let i = 9; i < h - 5; i += st) { L.fillRect(x + 6, y + i, 2, 2); L.fillRect(x + w - 8, y + i, 2, 2); }
    if (r() < .3 && w > 70 && h > 70) { const a = x + w * (.3 + r() * .3), b = y + h * (.3 + r() * .3), q = 10 + r() * 16; L.lineWidth = 2; L.beginPath(); if (r() < .5) L.arc(a, b, q, 0, 7); else L.roundRect(a - q, b - q * .6, q * 2, q * 1.2, 5); L.stroke(); for (let i = 0; i < 8; i++) L.fillRect(a + M.cos(i * .785) * (q - 4), b + M.sin(i * .785) * (q - 4), 2, 2); } }
  // Alpha carries the softened seams and oil streaks. Draw it directly, without extra canvases.
  const o = L.getImageData(0, 0, S, S).data;
  const fade = Uint8ClampedArray.from({ length: 18 }, (_, d) => 68 * Math.exp(-(d+.5)*(d+.5)/66));
  for (const [x,y,w,h] of boxes) for (let j = 0; j < h; j++) {
    const a = ((y+j)*S+x)*4 + 3, d = Math.min(j, h-1-j, fade.length-1);
    for (let i = 0; i < w; i++) o[a+i*4] = fade[Math.min(d,i,w-1-i)];
  }
  for (let i = 0; i < 1500; i++) {
    const x = Math.round(r()*S), y = Math.round(r()*S), w = Math.min(S-x, Math.round(1+r()*5)), h = 30+r()*190, k = 8+r()*33;
    for (let j = 0; j < h; j++) {
      const off = (((y+j)%S)*S+x)*4+3, v = k*(1-j/h);
      for (let a = off; a < off+4*w; a+=4) o[a] += v;
    }
  }
  const t = new THREE.DataTexture(new Uint8Array(o.buffer), S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
function shark() { // the A-10's nose art, projected from the side: 3.6 m by 1.8 m
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d'); x.clearRect(0, 0, 1024, 512);
  const up = t => 262 - 70 * Math.sin(t * 2.5) + t * 40, lo = t => 330 + 74 * Math.sin(Math.min(1, t * 1.15) * 2.7) - t * 66, X = t => 60 + t * 640;
  x.beginPath(); for (let i = 0; i <= 40; i++) x.lineTo(X(i / 40), up(i / 40)); for (let i = 40; i >= 0; i--) x.lineTo(X(i / 40), lo(i / 40)); x.closePath(); x.fillStyle = '#5a0d0a'; x.fill(); x.lineWidth = 16; x.strokeStyle = '#0b0c0d'; x.stroke(); x.save(); x.clip();
  x.fillStyle = '#e6e4da'; for (const [f, s, n] of [[up, 1, 11], [lo, -1, 12]]) for (let i = 0; i < n; i++) { const a = (i + .1) / n, b = (i + .95) / n, m = (a + b) / 2; x.beginPath(); x.moveTo(X(a), f(a) - s * 8); x.lineTo(X(b), f(b) - s * 8); x.lineTo(X(m), f(m) + s * (46 - 22 * Math.abs(m - .45))); x.fill(); } x.restore();
  x.fillStyle = '#0b0c0d'; x.beginPath(); x.ellipse(430, 96, 62, 30, .16, 0, 7); x.fill(); x.fillStyle = '#e6e4da'; x.beginPath(); x.ellipse(432, 98, 46, 20, .16, 0, 7); x.fill(); x.fillStyle = '#0b0c0d'; x.beginPath(); x.arc(420, 98, 15, 0, 7); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function flag() { // the American flag on the F-14's tail fins, in its official proportions, on a see-through edge so it stays smooth from far away
  const c = document.createElement('canvas'), W = 1216, H = 640, m = 8; c.width = W + 2 * m; c.height = H + 2 * m; const x = c.getContext('2d'); x.translate(m, m);
  for (let i = 0; i < 13; i++) { x.fillStyle = i % 2 ? '#eceae4' : '#b3202f'; x.fillRect(0, i * H / 13, W, H / 13 + (i < 12)); } const w = W * .4, h = H * 7 / 13; x.fillStyle = '#23386f'; x.fillRect(0, 0, w, h); x.fillStyle = '#eceae4';
  for (let r = 0; r < 9; r++) for (let k = r % 2; k < 11; k += 2) { const a = w * (k + 1) / 12, b = h * (r + 1) / 10; x.beginPath(); for (let i = 0; i < 10; i++) { const q = H * .0308 * (i % 2 ? .382 : 1), t = i * Math.PI / 5; x.lineTo(a + Math.sin(t) * q, b - Math.cos(t) * q); } x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

const VERT = /* glsl */`attribute vec2 ex; uniform int uNozAt; uniform mat4 uParts[12]; uniform vec4 uNoz[2]; uniform vec2 uOpen;
vec3 bend(vec3 p,int k){ p*=16.; if(k>=uNozAt){ vec4 c=uNoz[k-uNozAt]; float t=clamp((p.z-c.z)/c.w,0.,1.); p.xy=c.xy+(p.xy-c.xy)*(1.+uOpen.x*t); } return (uParts[k]*vec4(p,1.)).xyz; }`;
function paint(scheme) {
  const fin = TRIM[scheme].fin, x = (scheme % 3) * 512, y = Math.floor(scheme / 3) * 768 + 288;
  // Use rest positions so the markings follow the Tomcat's sweep and the moving control surfaces.
  const trim = `vec2 uvTrim=vec2(${x}.,${y}.)+48.*vec2(ax,P.z);
  float coverage=smoothstep(.35,.72,n0.y)*smoothstep(-5.8,-5.4,P.z)*(1.-smoothstep(9.55,9.9,P.z));
  ${fin ? `if(abs(n0.x)>.65 && P.y>.7){
    vec2 st=vec2((${fin[0]}-P.z)*sign(n0.x),${fin[1]}-P.y);
    uvTrim=vec2(1280.,${844+scheme*152}.)+112.*st;
    coverage=step(abs(st.x),.55)*step(abs(st.y),.6);
  }` : ''}
  vec4 ink=texture2D(tTrim,uvTrim/1536.);
  col=mix(col,ink.rgb,ink.a*coverage*(1.-.85*mark));`;
  return /* glsl */`
  float ax=abs(P.x); vec4 at=texture2D(tAtlas,vUv0); float plain=step(.9999,vUv0.x);  at=mix(at,vec4(.5,.5,.5,1.),plain);
  bool top=abs(n0.y)>.5; vec2 q=top?vec2(ax,P.z):vec2(P.y+3.1,P.z+1.7); float px=length(fwidth(P)); float fine=1.-smoothstep(.035,.115,px);
  // A shorter service-panel pitch on the fuselage, angled by the sweep outboard.
  vec2 sheets=q; if(top) sheets.y-=max(0.,ax-1.85)*${TRIM[scheme].sweep}; else sheets.y-=P.y*.44;
  vec4 pn=texture2D(tPanel,sheets*vec2(.25,.19)); vec4 nz=texture2D(tDetail,q*vec2(.067,.049)), n2=texture2D(tDetail,q*vec2(.9,.055)+.31), n3=texture2D(tDetail,q*.62);
  float up=smoothstep(-.35,.35,n0.y), hgt=smoothstep(-.9,.9,P.y);
  vec3 col;
#if SCHEME==0
  float k=smoothstep(.35,.66,at.g*.68+(nz.r-.5)*.83+.16); col=mix(uC0,uC1,k); col=mix(uC2,col,smoothstep(.0,.9,up*.8+hgt*.3)); col*=mix(.88,1.10,n3.a);
#elif SCHEME==1
  float k=smoothstep(.42,.58,(nz.r-.5)*.75+.50+(P.z+1.)*.04-ax*.038); col=mix(uC0,uC1,k); col=mix(uC2,col,smoothstep(.15,.75,up+(nz.a-.5)*.5)); col=mix(col,uC1*.62,(1.-smoothstep(-5.75,-5.6,P.z))*.8);
#elif SCHEME==2
  float k=smoothstep(.10,.62,at.b); col=mix(uC0,mix(uC1,uC2,.35+.65*(1.-up)),mix(k,.72,plain)); col*=mix(.80,1.12,n3.a*.6+nz.r*.4);
#elif SCHEME==3
  float k=smoothstep(.38,.62,nz.r*.9+n3.r*.12); col=mix(uC1,mix(uC1,uC2,.75),k); col=mix(uC2,col,smoothstep(.2,.8,up)); col*=mix(.55,1.,smoothstep(.12,.45,at.b+plain));
#else
  vec3 cq=floor(vec3(P.x,P.y,P.z)/.23)*.23; vec2 cc=top?cq.xz:cq.zy+7.3; vec2 cw=cc*vec2(.105,.085); float f=texture2D(tDetail,cw).r+(texture2D(tDetail,cw*3.7+.4).a-.5)*.34+(fract(sin(dot(cc,vec2(12.9898,78.233)))*43758.5453)-.5)*.10;
  f+=(up-.55)*-.16+smoothstep(4.5,9.5,-P.z)*-.12; col=f<.43?uC0:f<.52?uC1:f<.60?mix(uC1,uC2,.5):uC2; col*=mix(.92,1.06,n3.a);
#endif
  float det=clamp(at.r*2.,.12,1.7); float mark=smoothstep(.18,.5,abs(at.r-.5)); col*=mix(1.,det,.92);
  col*=1.+(pn.b-.5)*.30*(1.-mark);                                                   // every panel weathers a little differently
#if SCHEME==3
  { vec2 u=vec2((P.z+8.75)/3.6,.5+(P.y+.28)/1.8); if(u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.&&abs(n0.y)<.93){ vec4 s=texture2D(tArt,u); col=mix(col,s.rgb,s.a*.93); } }
#endif
#if SCHEME==2
  { vec2 u=vec2((P.z-7.03)/1.44,(P.y-1.14)/.766); vec4 s=texture2D(tArt,u); if(ax>1.2&&n0.x*P.x>0.&&u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.) col=mix(col,s.rgb,s.a*.95); } // stars towards the nose on both outer sides
#endif
  ${trim}
  // Keep the team band readable against both white paint and dark camouflage.
  float fin=abs(uBox.y-P.y-.37)-.106, tip=abs(uBox.x-ax-.51)-.094;
  float stripe=min(fin,max(tip,abs(P.y)-1.6));
  float aa=clamp(fwidth(stripe)*.55,.006,.09);
  col=mix(col,vec3(.025,.035,.046),1.-smoothstep(.058-aa,.058+aa,stripe));
  col=mix(col,vec3(.52,.55,.55),1.-smoothstep(.038-aa,.038+aa,stripe));
  float band=1.-smoothstep(-aa,aa,stripe);
  col=mix(col,uTeam*mix(.51,.76,n3.r),band*.96);
  float ao=vAO, crease=1.-ao, seam=pn.r*fine, riv=pn.g*fine;
  float grime=clamp(pn.a*.86+crease*.62+n2.r*.48-.36,0.,1.)*uGrime; grime=clamp(grime+seam*.25,0.,1.);
  col*=mix(1.,.55,grime); col*=1.-seam*.4; col*=1.-riv*.08; col=mix(col,col*1.13+.01,smoothstep(.62,.80,n3.r*.5+n2.a*.5)*.4);      // stains, then rubbed and faded spots
  float soot=0.; for(int i=0;i<2;i++){ vec4 e=uExit[i]; float r=length((P.xy-e.xy)*vec2(1.,1.1)); soot=max(soot,(1.-smoothstep(e.w*1.05,e.w*2.6,r))*smoothstep(e.z-3.4,e.z-.5,P.z)); } soot*=.55+.45*n2.r; col=mix(col,vec3(.030,.026,.023),soot*.62);
  float lead=smoothstep(.55,.92,-n0.z)*smoothstep(.45,.62,n3.a*.6+n2.g*.5); col=mix(col,vec3(.34,.35,.36),lead*.35);
  diffuseColor.rgb=col; float rough=clamp(uRough+(pn.b-.5)*.22+(n3.r-.5)*.18+grime*.22+soot*.25+mark*.08-lead*.12,.16,.95), met=uMetal*(1.-grime*.5)*(1.-soot*.7)*(1.-band*.7)+lead*.3;
  float bh=(at.r-.5)*.012*(1.-mark)-seam*.004-riv*.0022+(n3.r-.5)*.005;`;
}
const nozzle = `vec4 e=uExit[0]; if(distance(P.xy,uExit[1].xy)<distance(P.xy,e.xy)) e=uExit[1];`;
const STEEL = /* glsl */`
  vec4 n3=texture2D(tDetail,vec2(atan(n0.y,n0.x)*.9,P.z*.35)), n2=texture2D(tDetail,P.zx*.8+P.y); float ao=vAO; ${nozzle} float ze=e.z-P.z;
  float h=clamp(1.-ze/1.25,0.,1.)+(n3.r-.5)*.35; vec3 col=mix(vec3(.27,.265,.26),vec3(.31,.25,.18),smoothstep(.05,.45,h)); col=mix(col,vec3(.19,.155,.19),smoothstep(.42,.72,h)); col=mix(col,vec3(.12,.145,.18),smoothstep(.70,.98,h));
  // The inner faces catch the hot exhaust even when the turbine itself is hidden in chase view.
  float inner=1.-smoothstep(-.22,.02,dot(n0.xy,P.xy-e.xy));
  float lip=1.-smoothstep(.02,.23,abs(ze));
  col=mix(col,vec3(.36,.35,.33),lip*.44);
  totalEmissiveRadiance+=vec3(1.,.24,.038)*(.08*lip+inner*.35)*(.75*uFire.y*uFire.y+2.4*uFire.x);
  col*=mix(.55,1.1,n2.a)*mix(.45,1.,ao); diffuseColor.rgb=col; float rough=clamp(.36+(n3.a-.5)*.35+(1.-ao)*.3,.2,.9), met=.92; float bh=(n2.r-.5)*.006;`;
const BURNT = /* glsl */`
  float ao=mix(.35,1.,vAO); ${nozzle} float an=atan(P.y-e.y,P.x-e.x); vec4 n3=texture2D(tDetail,vec2(an*.75,P.z*.12)); float dp=clamp((e.z-P.z)/2.4,0.,1.);
  vec3 col=mix(vec3(.045,.041,.038),vec3(.15,.138,.125),n3.r*n3.r*1.4)*mix(1.,.6,dp); diffuseColor.rgb=col*ao; float rough=.72, met=.25, bh=(n3.r-.5)*.01;
  totalEmissiveRadiance+=vec3(1.,.30,.07)*(pow(dp,1.6)*(9.*uFire.x+mix(.18,.55,uCore)*uFire.y)+uFire.x*.55)*(.6+.8*n3.r);`;
const GLOW = /* glsl */`
  float ao=1., rough=.8, met=.1, bh=0.; diffuseColor.rgb=vec3(.05); ${nozzle} float r=length(P.xy-e.xy)/e.w;
  float fl=.85+.15*sin(uTime*97.+r*9.); totalEmissiveRadiance+=vec3(1.,.42,.12)*(uFire.x*16.*fl+uFire.y*mix(.75,1.86,uCore))*mix(1.25,.55,smoothstep(.1,1.,r))+vec3(.2,.3,1.)*uFire.x*5.;
  float ring=1.-smoothstep(.045,.16,abs(r-.65));
  totalEmissiveRadiance+=vec3(1.,.23,.035)*uFire.y*ring*1.7*uCore;`;
const SOLID = c => /* glsl */`float ao=vAO, rough=${c[1]}, met=${c[2]}, bh=0.; diffuseColor.rgb=vec3(${c[0]})*mix(.4,1.,ao);`;
const PARS = /* glsl */`varying vec3 vO,vN0,vW; varying float vAO; varying vec2 vUv0; uniform sampler2D tAtlas,tPanel,tDetail,tArt,tTrim; uniform vec3 uC0,uC1,uC2,uTeam,uBox; uniform vec4 uExit[2]; uniform vec2 uFire; uniform float uRough,uMetal,uGrime,uVis,uHotK,uCut,uCore; uniform vec4 uGlass;
vec3 bump(vec3 p,vec3 N,float h){ vec3 sx=dFdx(p), sy=dFdy(p); vec3 a=cross(sy,N), b=cross(N,sx); float d=dot(sx,a); vec3 g=sign(d)*(dFdx(h)*a+dFdy(h)*b); vec3 v=max(abs(d),1e-12)*N-g; float l=dot(v,v); return l>1e-30?v/sqrt(l):N; }`;

function inject(m, body, u, defs) {
  Object.assign(m.defines, defs);
  m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT}\nvarying vec3 vO,vN0,vW; varying float vAO; varying vec2 vUv0;`)
      .replace('#include <beginnormal_vertex>', 'int pk=int(ex.y*255.+.5); vec3 objectNormal=mat3(uParts[pk])*normal; vN0=normal; vAO=ex.x; vUv0=uv;')
      .replace('#include <begin_vertex>', 'vO=position*16.; vec3 transformed=bend(position,pk);')
      .replace('#include <project_vertex>', '#include <project_vertex>\n vW=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${SHADE}\n${PARS}`)
      .replace('#include <map_fragment>', 'if(vO.z<uCut) discard; vec3 P=vO, n0=normalize(vN0);' + body).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=met;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal=bump(-vViewPosition,normal,bh); roughnessFactor=min(1.,sqrt(roughnessFactor*roughnessFactor+min(.12,2.*dot(fwidth(normal),fwidth(normal))*.25)));')
      .replace('#include <aomap_fragment>', /* glsl */`float cs=cloudShade(vW)*uVis; reflectedLight.directDiffuse*=cs*mix(.45,1.,smoothstep(0.,.5,ao)); reflectedLight.directSpecular*=cs*smoothstep(0.,.45,ao);
#ifdef SCHEME
        reflectedLight.directDiffuse*=1.-.30*smoothstep(.45,1.,dot(normal,directionalLights[0].direction)); reflectedLight.directSpecular*=.64; // flat matt paint does not flare when the sun hits it square on
#endif
        reflectedLight.indirectDiffuse*=ao; { float nv=saturate(dot(normal,normalize(vViewPosition))); reflectedLight.indirectSpecular*=saturate(pow(nv+ao,exp2(-16.*roughnessFactor-1.))-1.+ao)*mix(.7,1.,cs); }
        for(int i=0;i<2;i++){ vec3 L=uExit[i].xyz+vec3(0.,0.,1.6)-vO; float d2=max(1.e-5,dot(L,L)); if(gl_FrontFacing) totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.42,.13)*uFire.x*uHotK*max(0.,dot(n0,L)/sqrt(d2)+.15)/(d2+1.2)*smoothstep(0.,.4,ao); }`)
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.rgb=airR(gl_FragColor.rgb,vW);'); };
  // Three includes KIND and SCHEME in its program key. Per-jet tints and nozzle indices are uniforms.
  m.customProgramCacheKey = () => 'airframe'; return m;
}
function combine(parts) {
  const g = new THREE.BufferGeometry();
  const n = parts.reduce((sum, p) => sum + p.attributes.position.count, 0);
  for (const k of ['position', 'normal']) {
    const a = new Float32Array(n * 3);
    let i = 0;
    for (const p of parts) { const x = p.attributes[k].array; a.set(x, i); i += x.length; }
    g.setAttribute(k, new THREE.BufferAttribute(a, 3));
  }
  return g;
}
const seatG = () => { // pilot and ejection seat, seen through tinted glass
  const g = []; const add = (geo, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0) => { geo.scale(sx, sy, sz); geo.rotateX(rx); geo.translate(x, y, z); g.push(geo.toNonIndexed()); };
  add(new THREE.SphereGeometry(.150, 20, 14), 0, .02, 0, .92, 1.02, 1.12); add(new THREE.SphereGeometry(.2, 16, 12), 0, -.34, .02, 1.05, 1.15, .62); add(new THREE.CapsuleGeometry(.06, .26, 4, 10), -.24, -.38, -.10, 1, 1, 1, .7); add(new THREE.CapsuleGeometry(.06, .26, 4, 10), .24, -.38, -.10, 1, 1, 1, .7);
  add(new THREE.BoxGeometry(.34, .22, .10), 0, .06, .24); add(new THREE.BoxGeometry(.46, .75, .14), 0, -.42, .25, 1, 1, 1, .12); add(new THREE.BoxGeometry(.10, .10, .12), 0, -.05, -.16);
  const o = combine(g), n = o.attributes.position.count;
  const c = new Float32Array(n * 3), p = o.attributes.position; for (let i = 0; i < n; i++) { const y = p.getY(i), z = p.getZ(i), h = z < .18 && y > -.14, v = h && z < -.02 && y > -.05 && y < .09; const q = v ? [.01, .012, .015] : h ? [.42, .43, .42] : z > .17 ? [.03, .03, .032] : [.075, .085, .055]; c.set(q, i * 3); } o.setAttribute('color', new THREE.BufferAttribute(c, 3)); return o;
};
let seat, pylon, crew;
const pylonG = () => { const h = new THREE.Shape([[0, -1.05], [.055, -.8], [.065, .4], [.02, .95], [-.02, .95], [-.065, .4], [-.055, -.8]].map(a => new THREE.Vector2(...a))), g = new THREE.ExtrudeGeometry(h, { depth: 1, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, .5, 0), n = g.attributes.position.count, c = new Float32Array(n * 3).fill(.12); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
export function makeJet(team = '#c8452f', fxScene = null, type = 'raptor') {
  const M = MODELS[type], I = M?.info || distant.info.fleet[type], L = LOOK[type], g = new THREE.Group();
  const ni = I.parts.findIndex(p => p.name.startsWith('noz')), exits = I.exits.length > 1 ? I.exits : [I.exits[0], I.exits[0]];
  const tip = V(...distant.info.fleet[type].tip);
  const parts = Array.from({ length: 12 }, () => new THREE.Matrix4()), u = { ...pick('uTime', 'uSun', 'uSunCol', 'uCam', 'tSky', 'tWeather', 'tDetail'), uParts: { value: parts }, uNoz: { value: [0, 1].map(i => new THREE.Vector4(...(I.noz[i] ? [I.noz[i][0], I.noz[i][1], I.noz[i][2], I.noz[i][4]] : [0, 0, 0, 1]))) }, uOpen: { value: new THREE.Vector2() }, uNozAt: { value: ni < 0 ? 99 : ni }, uCore: { value: type === 'warthog' ? 0 : 1 }, tAtlas: atlas[type], tPanel: { value: tPanel }, tTrim: { value: tTrim }, tArt: { value: type === 'tomcat' ? tFlag ||= flag() : type === 'warthog' ? tShark ||= shark() : null },
    uC0: { value: C3(L.col[0]) }, uC1: { value: C3(L.col[1]) }, uC2: { value: C3(L.col[2]) }, uTeam: { value: C3(team) }, uGlass: { value: new THREE.Vector4(...C3(L.glass).multiplyScalar(1.2).toArray(), L.gold) }, uBox: { value: V(...I.box[1]) }, uExit: { value: exits.map(e => new THREE.Vector4(e[0], e[1], e[2], Math.max(e[3], e[4]))) }, uFire: { value: new THREE.Vector2() }, uRough: { value: L.rough }, uMetal: { value: L.metal }, uGrime: { value: type === 'tomcat' || type === 'warthog' ? 1 : .8 }, uVis: { value: 1 }, uHotK: { value: type === 'warthog' ? 2 : 18 }, uCut: { value: -99 } };
  const material = (kind, body, extra = {}) => inject(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...extra }), body, u, kind);
  const depth = new THREE.MeshDepthMaterial();
  depth.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT}`).replace('#include <begin_vertex>', 'vec3 transformed=bend(position,int(ex.y*255.+.5));'); };
  const far = new THREE.Mesh(distant.geo[type], material({ KIND: 7 }, `float ao=vAO, rough=.56, met=.22, bh=0.;
    diffuseColor.rgb=mix(uC1,uC2,.27)*mix(.45,1.,ao);
    if(vO.y>uBox.y-.7) diffuseColor.rgb=mix(diffuseColor.rgb,uTeam,.55);`, { flatShading: true }));
  const body = new THREE.Group(), glass = [], arms = { IR: [], RDR: [] };
  g.add(far, body); far.visible = !M;
  const mats = { far: far.material };
  if (M) {
    mats.paint = material({ SCHEME: L.scheme }, paint(L.scheme));
    mats.metal = material({ KIND: 1 }, STEEL);
    mats.burnt = material({ KIND: 2 }, BURNT);
    mats.glow = material({ KIND: 3 }, GLOW);
    mats.dark = material({ KIND: 4 }, SOLID(['.018', '.7', '.3']));
    mats.frame = material({ KIND: 5 }, SOLID(['.03', '.6', '.2']));
    mats.glass = material({ KIND: 6 }, `float ao=1.,rough=.05,met=.55*uGlass.a+.1,bh=0.; diffuseColor=vec4(uGlass.rgb,1.);`, { transparent: true, forceSinglePass: true, envMapIntensity: 1.2 });
    const tint = mats.glass.onBeforeCompile;
    mats.glass.onBeforeCompile = s => { tint(s); s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `float fr=pow(1.-saturate(dot(normal,normalize(vViewPosition))),3.); diffuseColor.a=mix(.50+uGlass.a*.25,.98,fr); float hl=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b)); diffuseColor.a=clamp(max(diffuseColor.a,hl*.25),0.,1.);\n#include <opaque_fragment>`); };
    for (const [k] of I.groups) { const m = new THREE.Mesh(M.geo[k], mats[k]); m.name = k; if (k === 'glass') glass.push(m); else { m.castShadow = k === 'paint' || k === 'metal'; m.customDepthMaterial = depth; } m.receiveShadow = k !== 'glow'; body.add(m); }
    seat ||= seatG(); crew ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55 });
    for (const p of I.pilot) { const m = new THREE.Mesh(seat, crew); m.position.set(...p); m.receiveShadow = true; body.add(m); glass.push(m); }
    for (const k in arms) for (const p of ARMS[type][k]) {
      const m = makeMissile(k); m.position.set(p[0], p[1], p[2]); m.castShadow = m.receiveShadow = true;
      if (p[3]) { const y = new THREE.Mesh(pylon ||= pylonG(), crew); y.position.set(p[0], p[1] + p[3] / 2 + .05, p[2] + .1); y.scale.set(1, p[3], 1); y.castShadow = y.receiveShadow = true; body.add(y); }
      body.add(m); arms[k].push(m);
    }
  }
  g.traverse(o => { if (o !== g) { o.updateMatrix(); o.matrixAutoUpdate = false; } });
  const ix = Object.fromEntries(I.parts.map((p, i) => [p.name, i])), piv = I.parts.map(p => V(...p.pivot)), axs = I.parts.map(p => V(...p.axis)), pivot = V(), rot = (n, a) => { const i = ix[n]; if (i === undefined) return; parts[i].makeRotationAxis(axs[i], a); const p = piv[i], v = pivot.copy(p).applyMatrix4(parts[i]); parts[i].setPosition(p.x - v.x, p.y - v.y, p.z - v.z); };
  const plume = M && fxScene && I.name !== 'warthog' ? new Plume(fxScene, I.exits) : null, s = { p: 0, r: 0, y: 0, ab: 0, t: 0, sw: 0 };
  g.userData = { type, placeholder: !M, info: I, exits: I.exits, uniforms: u, tip: (i, o) => { o.copy(tip); if (ix.wingR !== undefined) o.applyMatrix4(parts[ix.wingR]); if (i) o.x *= -1; return o; }, inside: on => { for (const m of glass) m.visible = !on; u.uCut.value = on ? I.pilot[0][2] + 1.3 : -99; }, armed: (ir, rdr) => { for (let i = 0; i < arms.IR.length; i++) arms.IR[i].visible = i < ir; for (let i = 0; i < arms.RDR.length; i++) arms.RDR[i].visible = i < rdr; } };
  g.anim = (o, dt, distance = 0) => { // o: pitch, roll, yaw stick -1..1, ab 0..1, thr 0..1, sweep 0..1
    far.visible = !M || distance > (far.visible ? 475 : 550); body.visible = !far.visible;
    const k = Math.min(1, dt * 13); s.p += (o.pitch - s.p) * k; s.r += (o.roll - s.r) * k; s.y += (o.yaw - s.y) * k; s.ab += (o.ab - s.ab) * Math.min(1, dt * 7); s.t += (o.thr - s.t) * Math.min(1, dt * 4); s.sw += ((o.sweep || 0) - s.sw) * Math.min(1, dt * 1.6);
    const { p, r, y } = s;
    if (body.visible) { rot('flapR', -r * .38 + p * .14); rot('flapL', r * .38 + p * .14); rot('stabR', -p * .30 - r * .13); rot('stabL', -p * .30 + r * .13); rot('rudR', y * .4); rot('rudL', y * .4); rot('rud', y * .4); rot('vecU', -p * .26); rot('vecD', -p * .26); }
    if (ix.wingR !== undefined) { rot('wingR', -s.sw * .80); rot('wingL', s.sw * .80); }
    u.uFire.value.set(s.ab, s.t); u.uOpen.value.x = s.ab * .24 + (1 - s.t) * .10 - .03; plume?.set(g, body.visible ? s.ab : 0);
  };
  g.dispose = () => { g.removeFromParent(); plume?.dispose(); for (const k in mats) mats[k].dispose(); depth.dispose(); };
  return g;
}

// ---------- afterburner: emission integrated through the exhaust, so it holds up from straight behind
const PV = `uniform vec3 uE,uD; varying vec3 vL; void main(){ vL=vec3(uE.xy+position.xy*uD.xy,uE.z+position.z*uD.z); gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(vL,1.); }`;
const PF = COMMON + /* glsl */`uniform sampler2D tDepth,tDetail; uniform vec2 uNF,uRes; uniform vec3 uE,uD,uO,uR; uniform float uP; varying vec3 vL; uniform mat4 modelMatrix;
  void main(){ vec3 rd=normalize(vL-uO), lo=vec3(uE.xy-uD.xy,uE.z), hi=vec3(uE.xy+uD.xy,uE.z+uD.z); vec3 a=(lo-uO)/rd,b=(hi-uO)/rd; vec3 mn=min(a,b),mx=max(a,b); float t0=max(0.,max(mn.x,max(mn.y,mn.z))), t1=min(mx.x,min(mx.y,mx.z));
    float z=texture2D(tDepth,gl_FragCoord.xy/uRes).r, vz=uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)); vec3 W=(modelMatrix*vec4(vL,1.)).xyz-uCam; float ca=(uNF.x*uNF.y/(uNF.y-gl_FragCoord.z*(uNF.y-uNF.x)))/length(W); t1=min(t1,vz/ca); if(t1<=t0) discard;
    float st=(t1-t0)/float(NS), j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); vec3 c=vec3(0); float od=0.;
    for(int i=0;i<NS;i++){ vec3 p=uO+rd*(t0+st*(float(i)+j)); float x=(p.z-uE.z)/uD.z; vec2 q=(p.xy-uE.xy)/uR.xy; x=clamp(x,0.,1.); float w=mix(.94,.30,pow(x,.75)); float n=texture2D(tDetail,vec2(p.z*.085-uTime*6.3,atan(q.y,q.x)*.32)).r; float r=length(q)/(w*(1.+(n-.5)*.75*x));
      float core=exp(-r*r*3.4), dm=pow(.5+.5*cos((p.z-uE.z)/uR.x*2.7-.4),6.)*exp(-x*6.5)*exp(-r*r*7.), f=pow(max(0.,1.-x),1.35)*smoothstep(0.,.02,x);
      float h=exp(-x*6.5); vec3 e=mix(vec3(1.,.27,.045),vec3(1.,.56,.21),h*core)*core*f*(.55+n*1.0+h*2.6)+vec3(.30,.40,1.)*exp(-(r-.85)*(r-.85)*11.)*exp(-x*9.)*.40+vec3(1.,.66,.34)*dm*3.6; c+=e*st; od+=core*f*st*(1.-.7*h); }
    gl_FragColor=vec4(c*uP,(1.-exp(-od*.95))*min(1.,uP)*.8); }`;
class Plume {
  constructor(scene, exits) {
    this.g = new THREE.Group(); this.g.matrixAutoUpdate = false; scene.add(this.g); const box = Plume.b ||= new THREE.BoxGeometry(2, 2, 1).translate(0, 0, .5); this.o = V(0, 0, 0); this.i = new THREE.Matrix4();
    this.m = exits.map(e => { const m = new THREE.Mesh(box, new THREE.ShaderMaterial({ vertexShader: PV, fragmentShader: PF, defines: { NS: 26 }, side: THREE.BackSide, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
      uniforms: { ...pick('uTime', 'uSun', 'uSunCol', 'uCam', 'tSky', 'tWeather', 'tDepth', 'tDetail', 'uNF', 'uRes'), uE: { value: V(e[0], e[1], e[2] - .25) }, uD: { value: V(e[3] * 1.9, e[4] * 1.9, 6) }, uR: { value: V(e[3], e[4], 1) }, uO: { value: this.o }, uP: { value: 0 } } })); m.frustumCulled = false; m.renderOrder = 4; m.layers.set(1); m.onBeforeRender = (r, s, c) => { this.o.copy(c.position).applyMatrix4(this.i); }; this.g.add(m); return m; });
  }
  set(j, ab) { this.g.visible = j.visible && ab > .02; if (!this.g.visible) return; j.updateMatrix(); this.g.matrix.copy(j.matrix); this.i.copy(j.matrix).invert(); const f = .94 + Math.random() * .12; for (const m of this.m) { const u = m.material.uniforms; u.uP.value = ab * 5.6 * f; u.uD.value.z = 3.4 + ab * 8.6 * f; } }
  dispose() { this.g.removeFromParent(); for (const m of this.m) m.material.dispose(); }
}

// One mesh per missile, including bands and fins. The spare UV channel holds surface finish.
const missiles = {}, missileMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide });
missileMat.onBeforeCompile = s => {
  const decl = 'varying vec2 vFinish;\n';
  s.vertexShader = decl + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish=uv;');
  s.fragmentShader = decl + s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vFinish.x;')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vFinish.y;');
};
function missileGeometry(ir) {
  const parts = [], colors = [], finish = [], body = ir ? 0xa9b0b4 : 0xc7cbcc;
  function add(g, color, rough = .45, metal = .25) {
    const rgb = C3(color).toArray();
    if (g.index) g = g.toNonIndexed();
    parts.push(g);
    for (let i = 0; i < g.attributes.position.count; i++) { colors.push(...rgb); finish.push(rough, metal); }
  }
  const lathe = p => new THREE.LatheGeometry(p.map(([z,r]) => new THREE.Vector2(r,z)), 20).rotateX(-Math.PI/2);
  add(lathe(ir ? [[-1.45,.064],[1.30,.064],[1.36,.062]] : [[-1.80,.088],[1.30,.088]]), body);
  if (ir) add(lathe([[1.36,.062],[1.46,.042],[1.51,.02],[1.52,.0001]]), 0x0c0a10, .08, .6);
  else add(lathe([[1.30,.088],[1.42,.078],[1.60,.052],[1.80,.018],[1.86,.0001]]), 0xb9b5a6, .5, .05);
  const r = ir ? .0655 : .0895;
  const band = new THREE.CylinderGeometry(r, r, .05, 20, 1, true).rotateX(Math.PI/2);
  add(band.clone().translate(0, 0, ir ? -.62 : -.95), 0xb48a2a);
  add(band.translate(0, 0, ir ? .18 : .35), 0x5b3a22);
  const fins = ir ? [[1.02,.42,.30,.20,.10],[-1.12,.16,.08,.10,.07]] : [[1.35,.40,.14,.24,.20],[-.30,.34,.06,.20,.20]];
  for (const [z, root, tip, span, sweep] of fins) {
    const shape = new THREE.Shape([[.06,0],[.06+span,sweep],[.06+span,sweep+tip],[.06,root]].map(a => new THREE.Vector2(...a)));
    const fin = new THREE.ExtrudeGeometry(shape, { depth: .01, bevelEnabled: false }).translate(0, 0, -.005).rotateX(Math.PI/2).translate(0, 0, z);
    for (let i = 0; i < 4; i++) add(fin.clone().rotateZ(Math.PI/4 + i*Math.PI/2), body);
  }
  add(lathe(ir ? [[-1.46,.03],[-1.45,.062]] : [[-1.81,.04],[-1.80,.086]]), 0x22262a, .5, .5);
  const g = combine(parts);
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(finish, 2));
  return g;
}
export function makeMissile(kind = 'IR') {
  return new THREE.Mesh(missiles[kind] ||= missileGeometry(kind !== 'RDR'), missileMat);
}
